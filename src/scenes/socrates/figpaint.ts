import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { fillPolygon } from '../../atelier/raster';
import { EYE, PITCH } from './camera';

/**
 * David's paint on the modelled figures.
 *
 * A surface point carries the original's pixel exactly where the painter saw it:
 *  - it is the first surface on the painter's ray (a depth buffer of every figure, portrait
 *    heads included, rendered once from his eye on the CPU),
 *  - it faces him well enough that the pixel is not smeared along it,
 *  - and the pixel belongs to that figure's own painted region (the traced outlines, nearer
 *    ones first), so no neighbour's paint is carried on it.
 * That weight is baked per vertex (`aVis`), so it is a property of the surface and moves with
 * nothing. Everywhere else, and blended in smoothly at the edges, the figure shows its own
 * local paint: the garment's or skin's colour measured from its painted pixels, darkened in
 * the folds' hollows (`aCav`) and on the inside of the cloth, lit by the room.
 */

const DEG = Math.PI / 180;
const ZW = 840;
/** chromaticity (r, g share of the sum) of an sRGB colour */
function chroma(r: number, g: number, b: number): [number, number] {
  const t = r + g + b + 1e-3;
  return [r / t, g / t];
}

/** owner-map value of a painted head kept for its portrait */
const HEAD = 255;

export interface Region {
  /** owner id written to the map (1..255) */
  id: number;
  outline: [number, number][];
  /** forward depth: nearer regions own shared pixels */
  depth: number;
}

/** vertex normals averaged over the mesh `it` times: the shape without its folds */
function smoothNormals(geo: THREE.BufferGeometry, it: number): Float32Array {
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const n = nrm.count;
  let a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = nrm.getX(i);
    a[i * 3 + 1] = nrm.getY(i);
    a[i * 3 + 2] = nrm.getZ(i);
  }
  const idx = geo.index;
  if (!idx) return a;
  for (let k = 0; k < it; k++) {
    const b = new Float32Array(a);
    for (let t = 0; t < idx.count; t += 3) {
      const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
      for (let e = 0; e < 3; e++) {
        const p = v[e];
        const q = v[(e + 1) % 3];
        for (let j = 0; j < 3; j++) {
          b[p * 3 + j] += a[q * 3 + j];
          b[q * 3 + j] += a[p * 3 + j];
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]) || 1;
      b[i * 3] /= l;
      b[i * 3 + 1] /= l;
      b[i * 3 + 2] /= l;
    }
    a = b;
  }
  return a;
}

/**
 * The cloth-detail atlas (public/art/socrates/figure-cloth.webp, baked by
 * tools/socrates_cloth_asset.py from references/figure-reconstruction/socrates-cloth.webp):
 * four seamless tiles of the study's fixed brush marks and weave, its broad fold shading divided
 * out, stored as ratios round 1 (code 128 + (ratio - 1) * 400) in 288 px cells of a 576 px atlas.
 */
/** the swatches' mean pigment (sRGB, measured by the bake): ivory linen, red wool, teal, terracotta */
const SWATCHES: Array<[number, number, number]> = [
  [0.5485, 0.4741, 0.3587],
  [0.5303, 0.1765, 0.0761],
  [0.1276, 0.1783, 0.173],
  [0.5258, 0.253, 0.1392],
];

/**
 * The swatch a cloth of this (authored, sRGB) colour wears: the nearest in chromaticity, with its
 * own pigment variation when it is a true match; otherwise that swatch's brush and weave only,
 * neutral, so it takes the cloth's measured local pigment.
 */
export function clothSwatch(hex: string): { swatch: number; neutral: boolean } {
  const ch = (r: number, g: number, b: number) => {
    const t = Math.max(1e-4, r + g + b);
    return [r / t, g / t];
  };
  const c = new THREE.Color(hex).convertLinearToSRGB();
  const [x, y] = ch(c.r, c.g, c.b);
  let best = 0;
  let bd = Infinity;
  SWATCHES.forEach(([r, g, b], i) => {
    const [sx, sy] = ch(r, g, b);
    const d = Math.hypot(x - sx, y - sy);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return { swatch: best, neutral: bd > 0.06 };
}

/** the atlas as a fixed (linear, mipmapped) data texture, or null if it cannot be had */
export async function loadClothDetail(): Promise<THREE.Texture | null> {
  try {
    const tex = await new THREE.TextureLoader().loadAsync(artUrl('socrates', 'figure-cloth.webp'));
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = false;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  } catch (e) {
    console.warn('socrates: cloth detail unavailable, cloth keeps its plain local colour', e);
    return null;
  }
}

export class FigurePaint {
  private readonly cosP = Math.cos(PITCH * DEG);
  private readonly sinP = Math.sin(PITCH * DEG);
  private readonly tanX: number;
  private readonly tanY: number;
  readonly W: number;
  readonly H: number;
  /** owner map at depth-buffer resolution */
  readonly owner: Uint8Array;
  /** original pixels (sRGB bytes) at depth-buffer resolution */
  private readonly img: Uint8ClampedArray;
  private z: Float32Array;
  private readonly uniforms: Record<string, THREE.IUniform>;
  readonly materials: THREE.Material[] = [];

  constructor(private readonly a: AtelierContext, regions: Region[]) {
    this.W = ZW;
    this.H = Math.round(ZW / a.size.aspect);
    const c = this.toCam(a.pixel(1, 0, 10));
    this.tanX = c.x / c.z;
    this.tanY = c.y / c.z;
    this.owner = new Uint8Array(this.W * this.H);
    for (const r of regions.slice().sort((p, q) => q.depth - p.depth)) fillPolygon(this.owner, this.W, this.H, r.outline, r.id);
    const cv = document.createElement('canvas');
    cv.width = this.W;
    cv.height = this.H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('figpaint: 2D canvas unavailable');
    g.drawImage(a.original.image as CanvasImageSource, 0, 0, this.W, this.H);
    this.img = g.getImageData(0, 0, this.W, this.H).data;
    this.z = new Float32Array(this.W * this.H).fill(Infinity);
    this.uniforms = {
      fOrig: { value: a.original },
      // QA only: 1 shows the paint weight (yellow = David's pixel, blue = local paint), 2 hides David's paint
      fDebug: { value: 0 },
      fEye: { value: new THREE.Vector3(0, EYE, 0) },
      fPitch: { value: new THREE.Vector2(this.cosP, this.sinP) },
      fTan: { value: new THREE.Vector2(this.tanX, this.tanY) },
      fClothTex: { value: null as THREE.Texture | null },
      fClothOn: { value: 0 },
    };
  }

  /** the cloth-detail atlas for every cloth material (see loadClothDetail) */
  setClothDetail(tex: THREE.Texture | null): void {
    this.uniforms.fClothTex.value = tex;
    this.uniforms.fClothOn.value = tex ? 1 : 0;
  }

  /** painter camera coordinates (x right, y up, z forward distance) */
  toCam(p: THREE.Vector3): THREE.Vector3 {
    const dx = p.x;
    const dy = p.y - EYE;
    const dz = p.z;
    return new THREE.Vector3(dx, dy * this.cosP + dz * this.sinP, dy * this.sinP - dz * this.cosP);
  }

  /** depth-buffer pixel (float) and forward depth of a world point */
  private proj(x: number, y: number, z: number, out: Float32Array, o: number): void {
    const dy = y - EYE;
    const cy = dy * this.cosP + z * this.sinP;
    const cz = dy * this.sinP - z * this.cosP;
    const u = 0.5 + (x / (cz * this.tanX)) * 0.5;
    const v = 0.5 - (cy / (cz * this.tanY)) * 0.5;
    out[o] = u * this.W;
    out[o + 1] = v * this.H;
    out[o + 2] = cz;
  }

  /** rasterises world-space triangles into the depth buffer */
  occlude(geo: THREE.BufferGeometry, matrix?: THREE.Matrix4): void {
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const n = pos.count;
    const P = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i);
      if (matrix) v.applyMatrix4(matrix);
      this.proj(v.x, v.y, v.z, P, i * 3);
    }
    const idx = geo.index;
    const tri = idx ? idx.count / 3 : n / 3;
    const W = this.W;
    const H = this.H;
    const Z = this.z;
    for (let t = 0; t < tri; t++) {
      const a = (idx ? idx.getX(t * 3) : t * 3) * 3;
      const b = (idx ? idx.getX(t * 3 + 1) : t * 3 + 1) * 3;
      const c = (idx ? idx.getX(t * 3 + 2) : t * 3 + 2) * 3;
      if (P[a + 2] < 0.1 || P[b + 2] < 0.1 || P[c + 2] < 0.1) continue;
      const x0 = P[a], y0 = P[a + 1], x1 = P[b], y1 = P[b + 1], x2 = P[c], y2 = P[c + 1];
      const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
      const miny = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxy = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (minx > maxx || miny > maxy) continue;
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(area) < 1e-9) continue;
      for (let py = miny; py <= maxy; py++) {
        for (let px = minx; px <= maxx; px++) {
          const sx = px + 0.5;
          const sy = py + 0.5;
          let w0 = ((x1 - sx) * (y2 - sy) - (x2 - sx) * (y1 - sy)) / area;
          let w1 = ((x2 - sx) * (y0 - sy) - (x0 - sx) * (y2 - sy)) / area;
          let w2 = 1 - w0 - w1;
          // conservative by a hair so thin limbs and fingers occlude
          if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
          w0 = Math.max(0, w0);
          w1 = Math.max(0, w1);
          w2 = Math.max(0, w2);
          const d = (w0 * P[a + 2] + w1 * P[b + 2] + w2 * P[c + 2]) / (w0 + w1 + w2);
          const k = py * W + px;
          if (d < Z[k]) Z[k] = d;
        }
      }
    }
  }

  /** a round occluder (a portrait head) splatted as a sphere */
  occludeSphere(c: THREE.Vector3, r: number): void {
    const P = new Float32Array(3);
    this.proj(c.x, c.y, c.z, P, 0);
    if (P[2] < 0.2) return;
    const rp = (r / (P[2] * this.tanX)) * 0.5 * this.W;
    for (let py = Math.max(0, Math.floor(P[1] - rp)); py <= Math.min(this.H - 1, Math.ceil(P[1] + rp)); py++) {
      for (let px = Math.max(0, Math.floor(P[0] - rp)); px <= Math.min(this.W - 1, Math.ceil(P[0] + rp)); px++) {
        const q = ((px + 0.5 - P[0]) ** 2 + (py + 0.5 - P[1]) ** 2) / (rp * rp);
        if (q > 1) continue;
        const d = P[2] - r * Math.sqrt(1 - q);
        const k = py * this.W + px;
        if (d < this.Z(k)) this.z[k] = d;
      }
    }
  }

  /**
   * Gives a painted head's pixels to nobody: the portrait carries that face, so a mantle,
   * shoulder or hand in front of it must not pick the face up as a ghost.
   */
  reserveHead(c: THREE.Vector3, r: number): void {
    const P = new Float32Array(3);
    this.proj(c.x, c.y, c.z, P, 0);
    if (P[2] < 0.2) return;
    const rp = (r / (P[2] * this.tanX)) * 0.5 * this.W;
    for (let py = Math.max(0, Math.floor(P[1] - rp)); py <= Math.min(this.H - 1, Math.ceil(P[1] + rp)); py++) {
      for (let px = Math.max(0, Math.floor(P[0] - rp)); px <= Math.min(this.W - 1, Math.ceil(P[0] + rp)); px++) {
        if ((px + 0.5 - P[0]) ** 2 + (py + 0.5 - P[1]) ** 2 <= rp * rp) this.owner[py * this.W + px] = HEAD;
      }
    }
  }

  private Z(k: number): number {
    return this.z[k];
  }

  /**
   * Bakes `aVis` for a world-space geometry owned by region `owner`, and returns the mean
   * painted colour (linear) over its well-seen vertices, or null when it shows too little.
   */
  bake(geo: THREE.BufferGeometry, owner: number[], soften = 1, twoSided = false, expect?: THREE.Color): { mean: THREE.Color | null; seen: number } {
    // the material this surface is (skin, linen, the red wool...): a pixel of another material
    // inside the same figure's outline (a bare arm painted where the model has a sleeve, cloth
    // where it has skin) is not carried. Judged on chromaticity, so light and shadow both pass.
    const ex0 = expect ? chroma(expect.r, expect.g, expect.b) : null;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
    const n = pos.count;
    const vis = new Float32Array(n);
    const sn = smoothNormals(geo, 6);
    const cavA = geo.getAttribute('aCav') as THREE.BufferAttribute | undefined;
    const P = new Float32Array(3);
    const acc = [0, 0, 0, 0];
    const W = this.W;
    const H = this.H;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      this.proj(x, y, z, P, 0);
      const px = Math.floor(P[0]);
      const py = Math.floor(P[1]);
      if (P[2] < 0.2 || px < 1 || py < 1 || px >= W - 1 || py >= H - 1) continue;
      // first surface: compare against the nearest depth in a 2x2 footprint
      let zb = Infinity;
      for (let j = 0; j <= 1; j++) for (let k = 0; k <= 1; k++) zb = Math.min(zb, this.z[(py + j) * W + px + k]);
      const tol = 0.015 + 0.002 * P[2];
      const seen = 1 - THREE.MathUtils.smoothstep(P[2] - zb, tol, tol * 2.5);
      if (seen <= 0) continue;
      // facing the painter
      const ex = -x;
      const ey = EYE - y;
      const ez = -z;
      const el = Math.hypot(ex, ey, ez);
      // judged on the surface's large-scale shape, so a fold's flank does not lose the paint
      const f = (sn[i * 3] * ex + sn[i * 3 + 1] * ey + sn[i * 3 + 2] * ez) / el;
      const fa = twoSided ? Math.abs(f) : f;
      const hem = cavA ? cavA.getX(i) < 0 : false;
      const face = hem ? 1 : fa > 0 ? THREE.MathUtils.smoothstep(fa, 0.34, 0.58) : 0;
      // the pixel belongs to this figure's painted region (3x3 share)
      let own = 0;
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (owner.includes(this.owner[(py + j) * W + px + k])) own++;
      let same = 1;
      let hued = true;
      if (ex0) {
        const q = (py * W + px) * 4;
        const r = this.img[q] / 255, g = this.img[q + 1] / 255, bl = this.img[q + 2] / 255;
        const lum = 0.3 * r + 0.59 * g + 0.11 * bl;
        const c = chroma(r, g, bl);
        const d = Math.hypot(c[0] - ex0[0], c[1] - ex0[1]);
        // the darkest paint has no reliable hue: it passes
        same = lum < 0.07 ? 1 : 1 - THREE.MathUtils.smoothstep(d, 0.05, 0.1);
        hued = lum >= 0.07;
      }
      const w = seen * face * same * THREE.MathUtils.smoothstep(own / 9, 0.3, 0.9);
      vis[i] = w;
      // (the local colour is measured only from paint whose hue can be read)
      if (w > 0.7 && hued) {
        const q = (py * W + px) * 4;
        acc[0] += this.img[q];
        acc[1] += this.img[q + 1];
        acc[2] += this.img[q + 2];
        acc[3]++;
      }
    }
    // soften the weights over the mesh so the switch to local paint is gradual
    if (soften > 0 && geo.index) {
      const idx = geo.index;
      for (let it = 0; it < soften; it++) {
        const sum = new Float32Array(n);
        const cnt = new Float32Array(n);
        for (let t = 0; t < idx.count; t += 3) {
          const a = idx.getX(t);
          const b = idx.getX(t + 1);
          const c = idx.getX(t + 2);
          sum[a] += vis[b] + vis[c];
          sum[b] += vis[a] + vis[c];
          sum[c] += vis[a] + vis[b];
          cnt[a] += 2;
          cnt[b] += 2;
          cnt[c] += 2;
        }
        for (let i = 0; i < n; i++) if (cnt[i]) vis[i] = Math.min(vis[i], 0.5 * vis[i] + 0.5 * (sum[i] / cnt[i]));
      }
    }
    geo.setAttribute('aVis', new THREE.BufferAttribute(vis, 1));
    const mean = acc[3] > 30 ? new THREE.Color().setRGB(acc[0] / acc[3] / 255, acc[1] / acc[3] / 255, acc[2] / acc[3] / 255, THREE.SRGBColorSpace) : null;
    return { mean, seen: acc[3] };
  }

  /** mean painted colour (linear) inside a painted region near (u, v) (radius in uv) */
  sample(u: number, v: number, r: number, owner: number[]): THREE.Color | null {
    const acc = [0, 0, 0, 0];
    const x0 = Math.floor((u - r) * this.W);
    const x1 = Math.ceil((u + r) * this.W);
    const y0 = Math.floor((v - r * this.a.size.aspect) * this.H);
    const y1 = Math.ceil((v + r * this.a.size.aspect) * this.H);
    for (let y = Math.max(0, y0); y < Math.min(this.H, y1); y++)
      for (let x = Math.max(0, x0); x < Math.min(this.W, x1); x++) {
        if (!owner.includes(this.owner[y * this.W + x])) continue;
        const q = (y * this.W + x) * 4;
        acc[0] += this.img[q];
        acc[1] += this.img[q + 1];
        acc[2] += this.img[q + 2];
        acc[3]++;
      }
    if (acc[3] < 4) return null;
    return new THREE.Color().setRGB(acc[0] / acc[3] / 255, acc[1] / acc[3] / 255, acc[2] / acc[3] / 255, THREE.SRGBColorSpace);
  }

  /**
   * The figure material: local paint `base` (lit), its hollows toward `shade`, the inside of
   * the cloth darker; David's pixel where `aVis` says the painter saw this surface.
   */
  material(base: THREE.Color, shade: THREE.Color, o: { cloth?: boolean; closed?: boolean; rough?: number; grain?: number; swatch?: { swatch: number; neutral: boolean }; skin?: boolean; fade?: { axis: THREE.Vector3; at: THREE.Vector3; span: number } } = {}): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: o.rough ?? 0.88, metalness: 0, side: o.cloth ? THREE.DoubleSide : THREE.FrontSide });
    // a closed robe shadows from its far side only, so its lit face does not shadow itself
    // (a double-sided surface drawn into the shadow map streaks itself at grazing light)
    if (o.closed) m.shadowSide = THREE.BackSide;
    const own = {
      fBase: { value: base.clone() },
      fShade: { value: shade.clone() },
      fGrain: { value: o.grain ?? (o.cloth ? 0.16 : 0.08) },
      // 2: a closed robe, whose back faces are its inside; 1: an open sheet, both faces outside
      fCloth: { value: o.cloth ? (o.closed ? 2 : 1) : 0 },
      fSwatch: { value: o.swatch?.swatch ?? 0 },
      fNeutral: { value: o.swatch?.neutral ? 1 : 0 },
      fSkin: { value: o.skin ? 1 : 0 },
      // skin that becomes a portrait's own at a plane (a neck bridge at its ring): the room's
      // reflected fill and shadow floor ease out over `span` below it, so it shades as the head does
      fFade: { value: o.fade ? new THREE.Vector4(o.fade.axis.x, o.fade.axis.y, o.fade.axis.z, o.fade.axis.dot(o.fade.at)) : new THREE.Vector4() },
      fFadeSpan: { value: o.fade?.span ?? 0 },
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aVis;\nattribute float aCav;\nvarying float vVis;\nvarying float vCav;\nvarying vec3 vFW;\nvarying vec3 vFN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvVis = aVis;\nvCav = aCav;\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFN = normalize(mat3(modelMatrix) * objectNormal);');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D fOrig;
uniform vec3 fEye;
uniform vec2 fPitch;
uniform vec2 fTan;
uniform vec3 fBase;
uniform vec3 fShade;
uniform float fGrain;
uniform float fCloth;
uniform float fDebug;
uniform sampler2D fClothTex;
uniform float fClothOn;
uniform float fSwatch;
uniform float fNeutral;
uniform float fSkin;
uniform vec4 fFade;
uniform float fFadeSpan;
varying float vVis;
varying float vCav;
varying vec3 vFW;
varying vec3 vFN;
// one tile of the cloth atlas at continuous tile coordinates p (fixed to the world: no swimming);
// the gradients are those of p itself, so the mip level stays right across the tile's wrap
vec3 fClothTap(vec2 p, vec2 gx, vec2 gy, float blur) {
  vec2 cell = vec2(mod(fSwatch, 2.0), floor(fSwatch / 2.0));
  float k = 256.0 / 576.0;
  vec2 uv = (cell * 288.0 + 16.0) / 576.0 + fract(p) * k;
  vec3 c = textureGrad(fClothTex, uv, gx * k * blur, gy * k * blur).rgb;
  return 1.0 + (c - 128.0 / 255.0) * (255.0 / 400.0);
}
// triplanar in the world: the side planes keep y as their vertical, so threads and strokes hang
vec3 fClothAt(vec3 P, vec3 w, float blur) {
  vec2 a = P.zy;
  vec2 b = P.xz;
  vec2 c = P.xy;
  return w.x * fClothTap(a, dFdx(a), dFdy(a), blur) + w.y * fClothTap(b, dFdx(b), dFdy(b), blur) + w.z * fClothTap(c, dFdx(c), dFdy(c), blur);
}
float fHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float fNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fHash(i), fHash(i + vec3(1,0,0)), f.x), mix(fHash(i + vec3(0,1,0)), fHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(fHash(i + vec3(0,0,1)), fHash(i + vec3(1,0,1)), f.x), mix(fHash(i + vec3(0,1,1)), fHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  float fN = 0.6 * fNoise(vFW * 23.0) + 0.4 * fNoise(vFW * 71.0);
  float fG = fGrain;
  vec3 fLocal = mix(fBase, fShade, clamp(vCav, 0.0, 1.0));
  // cloth (not its rolled hems and borders, vCav < 0): the study's brush and weave on a fixed
  // 40 cm tile, and the same marks five times larger and softened for gentle changes of pigment
  // and value across a garment; the procedural grain is then only a trace
  // (sampled under a uniform condition only: the derivatives need every pixel of the quad)
  if (fCloth > 0.5 && fClothOn > 0.5) {
    vec3 n = abs(normalize(vFN));
    vec3 w = n * n * n * n;
    w /= max(1e-4, w.x + w.y + w.z);
    vec3 fine = fClothAt(vFW / 0.4, w, 1.0);
    vec3 broad = fClothAt(vFW / 1.9 + 0.37, w, 3.0);
    vec3 d = (1.0 + (fine - 1.0) * 1.45) * (1.0 + (broad - 1.0) * 2.0);
    if (fNeutral > 0.5) d = vec3(dot(d, vec3(0.2126, 0.7152, 0.0722)));
    float on = step(0.0, vCav);
    fLocal *= mix(vec3(1.0), d, on);
    fG *= mix(1.0, 0.3, on);
  }
  fLocal *= 1.0 - fG * 0.5 + fG * fN;
  if (fCloth > 1.5 && !gl_FrontFacing) fLocal *= 0.5;
#ifdef USE_COLOR
  fLocal *= vColor.rgb;
#endif
  diffuseColor.rgb = fLocal;
  vec3 fPaint = vec3(0.0);
  float fW = 0.0;
  vec3 fD = vFW - fEye;
  vec3 fC = vec3(fD.x, fD.y * fPitch.x + fD.z * fPitch.y, fD.y * fPitch.y - fD.z * fPitch.x);
  if (vVis > 0.002 && fC.z > 0.1) {
    vec2 fUv = vec2(0.5 + fC.x / (fC.z * fTan.x) * 0.5, 0.5 - fC.y / (fC.z * fTan.y) * 0.5);
    float fE = min(min(fUv.x, 1.0 - fUv.x), min(fUv.y, 1.0 - fUv.y));
    fW = clamp(vVis, 0.0, 1.0) * smoothstep(0.0, 0.004, fE);
    fPaint = texture2D(fOrig, vec2(fUv.x, 1.0 - fUv.y)).rgb;
  }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `if (fDebug > 1.5) fW = 0.0;
  if (fSkin > 0.5) {
    // skin turned from the window takes the light thrown back by what the window lights: the
    // floor below and the back and right-hand walls (fixed world directions, warm stone). It rolls
    // with the surface's own turn, so wrist, knuckles and a raised finger keep their modelling
    // and their edge against the unlit plaster, where a flat floor would leave one brown shape;
    // only the deepest creases fall back to a low floor
    vec3 fN = normalize(vFN);
    float fB = clamp((dot(fN, normalize(vec3(0.5, -0.55, -0.6))) + 0.35) / 1.35, 0.0, 1.0);
    // ...and the window's own pool on the floor in front of the group
    float fF = clamp((dot(fN, normalize(vec3(-0.2, -0.45, 0.87))) + 0.35) / 1.35, 0.0, 1.0);
    float fU = clamp(0.5 - 0.5 * fN.y, 0.0, 1.0);
    // skin the painter saw (aVis, fixed per vertex) is carried by David's paint and keeps its
    // former half-light, so the museum view is unchanged; the unseen sides get the bounce
    // (as is skin turned toward the painter's fixed eye, which the key light also reaches)
    float fV = max(smoothstep(0.0, 0.6, vVis), smoothstep(-0.05, 0.25, dot(fN, normalize(fEye - vFW))));
    float fH = fFadeSpan > 0.0 ? 1.0 - smoothstep(-fFadeSpan, 0.0, dot(vFW, fFade.xyz) - fFade.w) : 1.0;
    outgoingLight += fH * (1.0 - fV) * diffuseColor.rgb * vec3(1.0, 0.88, 0.74) * (0.05 + 0.34 * fB * fB + 0.09 * fF * fF + 0.05 * fU);
    outgoingLight = max(outgoingLight, diffuseColor.rgb * mix(0.14, 0.26, fV) * fH);
  } else {
    // the turned and shadowed sides keep some of their own colour, as in the painter's half-lights:
    // white linen in shade goes grey, not charcoal
    outgoingLight = max(outgoingLight, diffuseColor.rgb * 0.26);
  }
  outgoingLight = mix(outgoingLight, fPaint, fW);
  if (fDebug > 0.5 && fDebug < 1.5) outgoingLight = mix(vec3(0.0, 0.1, 0.6), vec3(1.0, 0.85, 0.2), fW);
  #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'socrates-figure-paint';
    m.userData.figurePaint = this.uniforms;
    m.userData.figureOwn = own;
    this.materials.push(m);
    return m;
  }

  /** frees the CPU buffers once every figure is baked */
  release(): void {
    this.z = new Float32Array(0);
  }
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { CAM } from './plan';

/**
 * Cézanne's canvas laid onto real geometry.
 *
 * Every surface of this world carries the same material family: seen from the painter's eye it
 * shows the original exactly (so the opening is the canvas), and as the walker leaves that line of
 * sight it gives way to the surface's own paint, the colour Cézanne gave that object, lit by the
 * room. Three maps, all made from the built geometry and the traced contours, decide what may keep
 * the canvas once the walker has moved:
 *  - depth: a z-buffer of every painted mesh from the painter's eye (a shadow map from the painter):
 *    a coat behind a hand never carries the hand, a wall behind a figure never carries the figure;
 *  - owner: which figure or object each painted pixel belongs to (traced contours, nearest first):
 *    a skull or a hat crown that reaches past its figure's painted edge does not take the wall's
 *    paint along when seen from the side;
 *  - plate: the canvas with every built object removed and the gap filled from its surroundings
 *    (push-pull), so the wall, floor and curtain behind a figure carry the room's own paint and tone.
 * Off the canvas, walls and floor take Cézanne's wall touch scattered from clean patches of the
 * canvas itself (no mirrored tiling) and the terracotta tiles of the studies.
 */

export type UV = [number, number];

/** Map resolution (image columns); rows follow the canvas aspect. */
const MAP_W = 1100;

interface Registered {
  mesh: THREE.Mesh;
  object: boolean;
}

interface SlabRecord {
  geo: THREE.BufferGeometry;
  /** per vertex: source (u, v), front forward depth, 1 for the front sheet */
  uv: Float32Array;
  front: Float32Array;
  isFront: Uint8Array;
  base: THREE.Color;
  back: number;
  box: [number, number, number, number];
}

interface Claim {
  owner: number;
  depth: number;
  outline: UV[];
}

export interface Surface {
  /** substitute texture for the surface off the canvas (repeating) */
  tex: THREE.Texture;
  /** mean colour of `tex` (linear), so its brushwork can ride on the inpainted plate */
  mean: THREE.Color;
  /** world axes: world vector dotted gives texture units */
  au: THREE.Vector3;
  av: THREE.Vector3;
  tint?: string;
  /** how much of the room light the substitute takes (0 flat paint, 1 fully lit) */
  lit?: number;
}

const VERT_HEAD = /* glsl */ `
attribute float aPaint;
varying float vPaint;
varying vec3 vCW;
varying vec3 vCN;
`;

const VERT_BODY = /* glsl */ `
{
  vec4 cw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    cw = instanceMatrix * cw;
  #endif
  vCW = (modelMatrix * cw).xyz;
  vCN = normalize(mat3(modelMatrix) * objectNormal);
  vPaint = aPaint;
}
`;

const FRAG_HEAD = /* glsl */ `
uniform sampler2D uOrig;
uniform sampler2D uOcc;
uniform sampler2D uPlate;
uniform float uOccOn;
uniform vec3 uEye;
uniform vec2 uPitch;
uniform vec2 uTan;
uniform float uSurface;
uniform float uOwner;
uniform sampler2D uSub;
uniform vec3 uSubMean;
uniform vec3 uSubU;
uniform vec3 uSubV;
uniform vec3 uSubTint;
uniform float uSubLit;
uniform float uOwnLit;
varying float vPaint;
varying vec3 vCW;
varying vec3 vCN;
float cpHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float cpNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(cpHash(i), cpHash(i + vec3(1, 0, 0)), f.x), mix(cpHash(i + vec3(0, 1, 0)), cpHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(cpHash(i + vec3(0, 0, 1)), cpHash(i + vec3(1, 0, 1)), f.x), mix(cpHash(i + vec3(0, 1, 1)), cpHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
// Cezanne's constructive stroke: short parallel slanted hatching, in patches of a few tones
vec3 cpStroke(vec3 p, vec3 n) {
  vec3 a = abs(n);
  vec2 q = a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? p.zy : p.xy);
  vec2 r = vec2(q.x * 0.82 + q.y * 0.57, -q.x * 0.57 + q.y * 0.82) * 24.0;
  vec2 cell = floor(r * vec2(0.16, 0.45));
  float patchN = cpNoise(vec3(cell, 1.7));
  float s = cpNoise(vec3(r.x * 0.35, r.y * 2.6, patchN * 9.0));
  float big = cpNoise(p * 3.1);
  float l = 1.0 + (s - 0.5) * 0.2 + (big - 0.5) * 0.22 + (patchN - 0.5) * 0.16;
  // each patch leans a little warm or cool, as his facets do
  float h = cpNoise(vec3(cell * 1.7, 4.2)) - 0.5;
  return vec3(l) * vec3(1.0 + h * 0.12, 1.0, 1.0 - h * 0.14);
}
`;

const FRAG_COLOR = /* glsl */ `
float cpPaint = 0.0;
vec3 cpOrig = vec3(0.0);
float cpHole = 0.0;
float cpNear = 0.0;
vec3 cpPlate = vec3(0.0);
vec3 cpC;
{
  vec3 d = vCW - uEye;
  cpC = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
}
vec3 cpToEye = normalize(uEye - vCW);
float cpCos = dot(normalize(cameraPosition - vCW), cpToEye);
// 0 at the painter's eye, 1 once well off his line of sight
float cpOff = smoothstep(0.003, 0.04, 1.0 - cpCos);
float cpOffOcc = smoothstep(0.0004, 0.005, 1.0 - cpCos);
if (cpC.z > 0.05) {
  vec2 cpUv = vec2(0.5 + cpC.x / (cpC.z * uTan.x) * 0.5, 0.5 - cpC.y / (cpC.z * uTan.y) * 0.5);
  float edge = min(min(cpUv.x, 1.0 - cpUv.x), min(cpUv.y, 1.0 - cpUv.y));
  float inF = smoothstep(0.0, 0.002, edge);
  // surfaces just outside the frame continue the plate's tone, fading to their own paint
  cpNear = 1.0 - smoothstep(0.0, 0.16, -edge);
  vec2 cl = clamp(cpUv, 0.002, 0.998);
  if (uSurface > 0.5) cpPlate = texture2D(uPlate, vec2(cl.x, 1.0 - cl.y)).rgb;
  if (inF > 0.0) {
    vec4 occ = texture2D(uOcc, cpUv);
    float hidden = uOccOn * (1.0 - step(cpC.z, occ.r + 0.025 + 0.006 * cpC.z));
    if (uSurface > 0.5) hidden = max(hidden, uOccOn * occ.g);
    cpOrig = texture2D(uOrig, vec2(cpUv.x, 1.0 - cpUv.y)).rgb;
    vec3 fn = normalize(cross(dFdx(vCW), dFdy(vCW)));
    fn *= dot(fn, vCN) < 0.0 ? -1.0 : 1.0;
    float face = smoothstep(0.1, 0.38, dot(fn, cpToEye));
    float own = (uOwner > 0.5 && abs(occ.b - uOwner) > 0.5) ? 0.0 : 1.0;
    cpPaint = inF * vPaint * (1.0 - hidden * cpOffOcc) * mix(1.0, face * own, cpOff);
    cpHole = inF * hidden;
  }
}
vec3 cpOwn = diffuseColor.rgb * cpStroke(vCW, vCN);
if (uSurface > 0.5) {
  vec2 s = vec2(dot(vCW, uSubU), dot(vCW, uSubV));
  vec3 sub = texture2D(uSub, fract(s)).rgb;
  vec3 detail = clamp(sub / max(uSubMean, vec3(0.02)), 0.4, 1.8);
  vec3 onPlate = cpPlate * detail;
  vec3 off = mix(sub * uSubTint, onPlate, cpNear * 0.85);
  cpOwn = mix(off, onPlate, max(cpHole, 0.0)) * diffuseColor.rgb;
}
diffuseColor.rgb = mix(cpOwn, cpOrig, cpPaint);
`;

const FRAG_OUT = /* glsl */ `
{
  // the canvas already holds Cezanne's light: keep painted fragments as painted
  float keep = uSurface > 0.5 ? uSubLit * (1.0 - 0.85 * cpHole) : uOwnLit;
  vec3 cpFlat = diffuseColor.rgb * 0.92;
  outgoingLight = mix(cpFlat, outgoingLight, keep);
  outgoingLight = mix(outgoingLight, cpOrig, cpPaint * 0.94);
}
`;

export class Paint {
  readonly a: AtelierContext;
  private readonly shared: Record<string, THREE.IUniform>;
  private readonly registered: Registered[] = [];
  private readonly slabs: SlabRecord[] = [];
  private readonly claims: Claim[] = [];
  private readonly px: Uint8ClampedArray;
  private readonly pw: number;
  private readonly ph: number;
  readonly tanV: number;
  readonly tanH: number;
  readonly cosP: number;
  readonly sinP: number;
  private occ: Float32Array | null = null;
  private readonly mw: number;
  private readonly mh: number;
  private readonly img: HTMLImageElement;

  constructor(a: AtelierContext) {
    this.a = a;
    this.tanV = Math.tan((CAM.fov * Math.PI) / 360);
    this.tanH = this.tanV * a.size.aspect;
    this.cosP = Math.cos((CAM.pitch * Math.PI) / 180);
    this.sinP = Math.sin((CAM.pitch * Math.PI) / 180);
    this.mw = MAP_W;
    this.mh = Math.round(MAP_W / a.size.aspect);
    const occTex = new THREE.DataTexture(new Float32Array(this.mw * this.mh * 4).fill(1e4), this.mw, this.mh, THREE.RGBAFormat, THREE.FloatType);
    occTex.magFilter = THREE.NearestFilter;
    occTex.minFilter = THREE.NearestFilter;
    occTex.colorSpace = THREE.NoColorSpace;
    occTex.flipY = false;
    occTex.needsUpdate = true;
    this.shared = {
      uOrig: { value: a.original },
      uOcc: { value: occTex },
      uPlate: { value: a.original },
      uOccOn: { value: 0 },
      uEye: { value: a.eye.clone() },
      uPitch: { value: new THREE.Vector2(this.cosP, this.sinP) },
      uTan: { value: new THREE.Vector2(this.tanH, this.tanV) },
    };
    this.img = a.original.image as HTMLImageElement;
    // a small copy of the canvas for sampling colours on the CPU
    this.pw = 560;
    this.ph = Math.round(560 / a.size.aspect);
    this.px = this.pixels(this.pw, this.ph);
  }

  private pixels(w: number, h: number): Uint8ClampedArray {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g || !this.img) return new Uint8ClampedArray(w * h * 4).fill(128);
    g.drawImage(this.img, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  }

  /* ------------------------------------------------------------ camera */

  /** painter-camera coordinates of a world point: x right, y up, z forward along the axis */
  cam(p: THREE.Vector3): [number, number, number] {
    const e = this.a.eye;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dz = p.z - e.z;
    return [dx, dy * this.cosP + dz * this.sinP, dy * this.sinP - dz * this.cosP];
  }

  /** point on the painter's ray through (u, v) at forward depth `depth` (along -Z) */
  at(u: number, v: number, depth: number): THREE.Vector3 {
    return this.a.pixel(u, v, depth);
  }

  /** forward depth at which the painter's ray through (u, v) reaches height y */
  depthAtHeight(u: number, v: number, y: number): number {
    const d = this.a.pixel(u, v, 1).sub(this.a.eye);
    return d.y < -1e-6 ? (y - this.a.eye.y) / d.y : 20;
  }

  /** world point where the ray through (u, v) meets the horizontal plane y */
  onPlaneY(u: number, v: number, y: number): THREE.Vector3 {
    return this.a.pixel(u, v, this.depthAtHeight(u, v, y));
  }

  /* ------------------------------------------------------------ colour */

  /** mean canvas colour (linear) in a small window around (u, v) */
  sample(u: number, v: number, r = 2): THREE.Color {
    const cx = Math.round(u * (this.pw - 1));
    const cy = Math.round(v * (this.ph - 1));
    let R = 0;
    let G = 0;
    let B = 0;
    let n = 0;
    for (let y = cy - r; y <= cy + r; y++) {
      if (y < 0 || y >= this.ph) continue;
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || x >= this.pw) continue;
        const i = (y * this.pw + x) * 4;
        R += this.px[i];
        G += this.px[i + 1];
        B += this.px[i + 2];
        n++;
      }
    }
    if (!n) return new THREE.Color(0.5, 0.5, 0.5);
    return new THREE.Color().setRGB(R / n / 255, G / n / 255, B / n / 255, THREE.SRGBColorSpace);
  }

  /**
   * A repeating texture of Cézanne's own touch: many small crops of clean painted regions of the
   * canvas, scattered, overlapped and flipped at random onto the regions' mean colour, wrapped so it
   * tiles without a seam and without the mirror symmetry of a folded patch.
   */
  splat(regions: Array<[number, number, number, number]>, o: { size?: number; count?: number; crop?: [number, number]; seed?: number; alpha?: number } = {}): { tex: THREE.CanvasTexture; mean: THREE.Color } {
    const N = o.size ?? 1024;
    const c = document.createElement('canvas');
    c.width = N;
    c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    const W = this.img.naturalWidth || this.a.size.width;
    const H = this.img.naturalHeight || this.a.size.height;
    // base: mean of the regions
    let R = 0;
    let G = 0;
    let B = 0;
    let n = 0;
    for (const [u0, v0, u1, v1] of regions) {
      for (let v = v0; v <= v1; v += 0.01) for (let u = u0; u <= u1; u += 0.01) {
        const col = this.sample(u, v, 1).convertLinearToSRGB();
        R += col.r;
        G += col.g;
        B += col.b;
        n++;
      }
    }
    g.fillStyle = `rgb(${((R / n) * 255) | 0},${((G / n) * 255) | 0},${((B / n) * 255) | 0})`;
    g.fillRect(0, 0, N, N);
    let s = o.seed ?? 11;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const count = o.count ?? 1400;
    const dab = document.createElement('canvas');
    const dg = dab.getContext('2d')!;
    const [cmin, cmax] = o.crop ?? [50, 150];
    for (let k = 0; k < count; k++) {
      const [u0, v0, u1, v1] = regions[Math.floor(rnd() * regions.length) % regions.length];
      const cw = cmin + rnd() * (cmax - cmin);
      const ch = cw * (0.45 + rnd() * 0.5);
      const sx = u0 * W + rnd() * Math.max(1, (u1 - u0) * W - cw);
      const sy = v0 * H + rnd() * Math.max(1, (v1 - v0) * H - ch);
      const dx = rnd() * N;
      const dy = rnd() * N;
      const flip = rnd() < 0.5 ? -1 : 1;
      // each crop is a soft-edged dab, not a rectangle
      const bw = Math.ceil(cw);
      const bh = Math.ceil(ch);
      dab.width = bw;
      dab.height = bh;
      dg.globalCompositeOperation = 'source-over';
      dg.drawImage(this.img, sx, sy, cw, ch, 0, 0, bw, bh);
      dg.globalCompositeOperation = 'destination-in';
      dg.save();
      dg.translate(bw / 2, bh / 2);
      dg.scale(bw / 2, bh / 2);
      const grad = dg.createRadialGradient(0, 0, 0, 0, 0, 1);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0.85)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      dg.fillStyle = grad;
      dg.fillRect(-1, -1, 2, 2);
      dg.restore();
      g.globalAlpha = (o.alpha ?? 0.55) + rnd() * 0.35;
      const rot = (rnd() - 0.5) * 0.5;
      for (const ox of [-N, 0, N]) {
        for (const oy of [-N, 0, N]) {
          const x = dx + ox;
          const y = dy + oy;
          if (x + cw < 0 || x - cw > N || y + ch < 0 || y - ch > N) continue;
          g.save();
          g.translate(x, y);
          g.rotate(rot);
          g.scale(flip, 1);
          g.drawImage(dab, -cw / 2, -ch / 2, cw, ch);
          g.restore();
        }
      }
    }
    g.globalAlpha = 1;
    const d = g.getImageData(0, 0, N, N).data;
    let r2 = 0;
    let g2 = 0;
    let b2 = 0;
    const step = 16;
    let m = 0;
    for (let i = 0; i < d.length; i += 4 * step) {
      r2 += d[i];
      g2 += d[i + 1];
      b2 += d[i + 2];
      m++;
    }
    const mean = new THREE.Color().setRGB(r2 / m / 255, g2 / m / 255, b2 / m / 255, THREE.SRGBColorSpace);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    return { tex, mean };
  }

  /* ------------------------------------------------------------ materials */

  /** object paint: the canvas where the painter saw it, `color` (own paint, lit) elsewhere */
  object(color: string | THREE.Color, ownLit = 0.8, owner = 0): THREE.MeshStandardMaterial {
    return this.make(new THREE.Color(color), null, ownLit, owner);
  }

  /** surface paint: the canvas where the painter saw bare surface, the plate behind objects, own texture off the canvas */
  surface(s: Surface, color = '#ffffff'): THREE.MeshStandardMaterial {
    return this.make(new THREE.Color(color), s, 0.8, 0);
  }

  private make(color: THREE.Color, s: Surface | null, ownLit: number, owner: number): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0, vertexColors: true });
    m.userData.cpBase = color.clone();
    const local: Record<string, THREE.IUniform> = {
      uSurface: { value: s ? 1 : 0 },
      uOwner: { value: owner },
      uSub: { value: s?.tex ?? this.a.original },
      uSubMean: { value: s?.mean.clone() ?? new THREE.Color(0.5, 0.5, 0.5) },
      uSubU: { value: s?.au.clone() ?? new THREE.Vector3(1, 0, 0) },
      uSubV: { value: s?.av.clone() ?? new THREE.Vector3(0, 1, 0) },
      uSubTint: { value: new THREE.Color(s?.tint ?? '#ffffff') },
      uSubLit: { value: s?.lit ?? 0.55 },
      uOwnLit: { value: ownLit },
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.shared, local);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
        .replace('#include <opaque_fragment>', FRAG_OUT + '\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'card-players-paint';
    return m;
  }

  /** a traced contour belongs to `owner` (1..250) at forward depth `depth` (nearest wins) */
  claim(owner: number, outline: UV[], depth: number): void {
    this.claims.push({ owner, outline, depth });
  }

  /* ------------------------------------------------------------ meshes */

  /**
   * Adds a mesh carrying painted material. `paint` = 0 keeps a part out of the canvas entirely.
   * Colours: base colour of the material with a little per-vertex variation, unless the geometry
   * already has colours.
   */
  mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial, parent: THREE.Object3D, opts: { paint?: number; object?: boolean; shadow?: boolean } = {}): THREE.Mesh {
    const n = geo.getAttribute('position').count;
    if (!geo.getAttribute('aPaint')) geo.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Float32Array(n).fill(opts.paint ?? 1), 1));
    if (!geo.getAttribute('color')) {
      const base = (mat.userData.cpBase as THREE.Color) ?? new THREE.Color(1, 1, 1);
      const col = new Float32Array(n * 3);
      const p = geo.getAttribute('position');
      for (let i = 0; i < n; i++) {
        const k = 0.94 + 0.12 * hash3(p.getX(i), p.getY(i), p.getZ(i));
        col[i * 3] = base.r * k;
        col[i * 3 + 1] = base.g * k;
        col[i * 3 + 2] = base.b * k;
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    }
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = opts.shadow ?? (opts.object ?? true);
    m.receiveShadow = true;
    parent.add(m);
    this.registered.push({ mesh: m, object: opts.object ?? true });
    return m;
  }

  /** box, centre and size in parent coordinates */
  box(name: string, c: [number, number, number], s: [number, number, number], mat: THREE.MeshStandardMaterial, parent: THREE.Object3D, rotY = 0): THREE.Mesh {
    const g = new THREE.BoxGeometry(s[0], s[1], s[2], Math.max(1, Math.round(s[0] / 0.12)), Math.max(1, Math.round(s[1] / 0.12)), Math.max(1, Math.round(s[2] / 0.12)));
    if (rotY) g.rotateY(rotY);
    g.translate(c[0], c[1], c[2]);
    return this.mesh(name, g, mat, parent);
  }

  /** tapered round limb between two points (parent coordinates) with round ends */
  limb(name: string, a: THREE.Vector3 | [number, number, number], b: THREE.Vector3 | [number, number, number], r0: number, r1: number, mat: THREE.MeshStandardMaterial, parent: THREE.Object3D, radial = 10): THREE.Mesh {
    return this.chain(name, [a, b], [r0, r1], mat, parent, radial);
  }

  /** a chain of limbs through points (a bent arm, leg or chair post), round at every joint */
  chain(name: string, pts: Array<THREE.Vector3 | [number, number, number]>, radii: number[], mat: THREE.MeshStandardMaterial, parent: THREE.Object3D, radial = 10): THREE.Mesh {
    const parts: THREE.BufferGeometry[] = [];
    const P = pts.map((p) => (Array.isArray(p) ? new THREE.Vector3(...p) : p.clone()));
    for (let i = 0; i + 1 < P.length; i++) {
      const A = P[i];
      const B = P[i + 1];
      const dir = B.clone().sub(A);
      const len = Math.max(1e-4, dir.length());
      const r0 = Math.max(0.002, radii[Math.min(i, radii.length - 1)]);
      const r1 = Math.max(0.002, radii[Math.min(i + 1, radii.length - 1)]);
      const g = new THREE.CylinderGeometry(r1, r0, len, radial, Math.max(1, Math.round(len / 0.08)), true);
      g.translate(0, len / 2, 0);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len)));
      g.translate(A.x, A.y, A.z);
      parts.push(g);
    }
    P.forEach((p, i) => {
      const s = new THREE.SphereGeometry(Math.max(0.002, radii[Math.min(i, radii.length - 1)]), radial, 6);
      s.translate(p.x, p.y, p.z);
      parts.push(s);
    });
    return this.mesh(name, merge(parts), mat, parent);
  }

  ellipsoid(name: string, c: [number, number, number] | THREE.Vector3, r: [number, number, number], mat: THREE.MeshStandardMaterial, parent: THREE.Object3D, rot?: THREE.Euler): THREE.Mesh {
    const g = new THREE.SphereGeometry(1, 22, 16);
    g.scale(r[0], r[1], r[2]);
    if (rot) g.applyQuaternion(new THREE.Quaternion().setFromEuler(rot));
    const C = Array.isArray(c) ? c : [c.x, c.y, c.z];
    g.translate(C[0], C[1], C[2]);
    return this.mesh(name, g, mat, parent);
  }

  /* ------------------------------------------------------------ traced solids */

  /**
   * A traced form made solid. The outline (canvas u, v) lies on a free depth field along the
   * painter's rays; the front sheet bulges toward the painter, the back away from him, rounded to
   * `round` metres from the contour, so the silhouette from his eye is exactly the traced one while
   * the form has its own body from every other side. `depth` may vary across the form.
   */
  slab(
    name: string,
    o: {
      outline: UV[];
      depth: number | ((u: number, v: number) => number);
      thick: number | ((u: number, v: number) => number);
      front?: number;
      round?: number;
      cell?: number;
      folds?: number;
      color: string;
      owner?: number;
      /** paint of the back relative to the seen front (0..1) */
      back?: number;
      ownLit?: number;
    },
    parent: THREE.Object3D,
  ): THREE.Mesh {
    const depthF = typeof o.depth === 'number' ? (() => o.depth as number) : o.depth;
    const thickF = typeof o.thick === 'number' ? (() => o.thick as number) : o.thick;
    const f = o.front ?? 0.5;
    const round = o.round ?? 0.1;
    const aspect = this.a.size.aspect;
    const cu = o.cell ?? 0.006;
    const cv = cu * aspect;
    const ring = o.outline;
    let u0 = Infinity;
    let v0 = Infinity;
    let u1 = -Infinity;
    let v1 = -Infinity;
    for (const [u, v] of ring) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const verts: UV[] = [];
    const key = new Map<string, number>();
    const vid = (p: UV): number => {
      const k = `${Math.round(p[0] * 2e6)},${Math.round(p[1] * 2e6)}`;
      let i = key.get(k);
      if (i === undefined) {
        i = verts.length;
        verts.push([p[0], p[1]]);
        key.set(k, i);
      }
      return i;
    };
    const tris: Array<[number, number, number]> = [];
    const nx = Math.max(1, Math.ceil((u1 - u0) / cu));
    const ny = Math.max(1, Math.ceil((v1 - v0) / cv));
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x0 = u0 + i * cu;
        const y0 = v0 + j * cv;
        const poly = clipCell(ring, x0, y0, x0 + cu, y0 + cv);
        if (poly.length < 3 || Math.abs(area2(poly)) < 1e-12) continue;
        const ids = poly.map(vid);
        const t = THREE.ShapeUtils.triangulateShape(
          poly.map(([u, v]) => new THREE.Vector2(u, -v)),
          [],
        );
        for (const [a, b, c] of t) {
          const A = poly[a];
          const B = poly[b];
          const C = poly[c];
          // counter-clockwise on the canvas seen from the painter (v down)
          const s = (B[0] - A[0]) * (-C[1] + A[1]) - (-B[1] + A[1]) * (C[0] - A[0]);
          if (Math.abs(s) < 1e-14) continue;
          tris.push(s > 0 ? [ids[a], ids[b], ids[c]] : [ids[a], ids[c], ids[b]]);
        }
      }
    }
    const n = verts.length;
    const rim = new Uint8Array(n);
    const prof = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const [u, v] = verts[i];
      const d = depthF(u, v);
      const sx = 2 * this.tanH * d;
      const sy = 2 * this.tanV * d;
      const dist = edgeDist(ring, u, v, sx, sy);
      if (dist < 1e-5) {
        rim[i] = 1;
        prof[i] = 0;
        continue;
      }
      const t = Math.min(1, dist / round);
      let p = Math.sqrt(1 - (1 - t) * (1 - t));
      if (o.folds) p *= 1 + o.folds * (0.6 * Math.sin(u * 61 + 2.3 * Math.sin(v * 23)) + 0.4 * Math.sin(v * 37 - u * 17));
      prof[i] = p;
    }
    // vertex layout: all front vertices, then back vertices for non-rim ones
    const backOf = new Int32Array(n).fill(-1);
    let nb = n;
    for (let i = 0; i < n; i++) if (!rim[i]) backOf[i] = nb++;
    const pos = new Float32Array(nb * 3);
    const paint = new Float32Array(nb);
    const uvA = new Float32Array(nb * 2);
    const frontD = new Float32Array(nb);
    const isFront = new Uint8Array(nb);
    for (let i = 0; i < n; i++) {
      const [u, v] = verts[i];
      const d = depthF(u, v);
      const th = thickF(u, v);
      const df = d - th * f * prof[i];
      const pf = this.a.pixel(u, v, df);
      pos.set([pf.x, pf.y, pf.z], i * 3);
      paint[i] = 1;
      uvA.set([u, v], i * 2);
      frontD[i] = df;
      isFront[i] = 1;
      const k = backOf[i];
      if (k >= 0) {
        const pb = this.a.pixel(u, v, d + th * (1 - f) * prof[i]);
        pos.set([pb.x, pb.y, pb.z], k * 3);
        paint[k] = 0;
        uvA.set([u, v], k * 2);
        frontD[k] = df;
        isFront[k] = 0;
      }
    }
    const index: number[] = [];
    const bi = (i: number) => (backOf[i] >= 0 ? backOf[i] : i);
    for (const [a, b, c] of tris) {
      index.push(a, b, c);
      index.push(bi(a), bi(c), bi(b));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPaint', new THREE.BufferAttribute(paint, 1));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nb * 3).fill(1), 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mat = this.object(o.color, o.ownLit ?? 0.75, o.owner ?? 0);
    const mesh = this.mesh(name, geo, mat, parent);
    this.slabs.push({ geo, uv: uvA, front: frontD, isFront, base: new THREE.Color(o.color), back: o.back ?? 0.78, box: [u0, v0, u1, v1] });
    if (o.owner) this.claim(o.owner, ring, Math.min(depthF((u0 + u1) / 2, (v0 + v1) / 2), depthF(u0, v0), depthF(u1, v1)));
    this.a.erase(ring);
    return mesh;
  }

  /* ------------------------------------------------------------ finish */

  /**
   * Rasterises every painted mesh from the painter's eye, builds the owner map from the claimed
   * contours and the inpainted plate, and gives traced solids their own colours: the canvas where
   * their front was seen, their seen paint carried across where a nearer form hid them, a darker
   * turn of the same paint on the back.
   */
  finish(): void {
    this.a.scene.updateMatrixWorld(true);
    const W = this.mw;
    const H = this.mh;
    const depth = new Float32Array(W * H).fill(1e4);
    const obj = new Uint8Array(W * H);
    const v = new THREE.Vector3();
    const P: number[] = [];
    for (const r of this.registered) {
      const g = r.mesh.geometry;
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const m = r.mesh.matrixWorld;
      P.length = 0;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        const [cx, cy, cz] = this.cam(v);
        if (cz < 0.05) {
          P.push(NaN, NaN, NaN);
          continue;
        }
        P.push((0.5 + cx / (cz * this.tanH) / 2) * W, (0.5 - cy / (cz * this.tanV) / 2) * H, cz);
      }
      const idx = g.getIndex();
      const count = idx ? idx.count : pos.count;
      const ob = r.object ? 1 : 0;
      for (let t = 0; t + 2 < count; t += 3) {
        const i0 = idx ? idx.getX(t) : t;
        const i1 = idx ? idx.getX(t + 1) : t + 1;
        const i2 = idx ? idx.getX(t + 2) : t + 2;
        rasterTri(P, i0, i1, i2, W, H, depth, obj, ob);
      }
    }
    const rimMask = dilate(obj, W, H, 1);
    // owners: claimed contours, farthest first so the nearest wins
    const owner = new Uint8Array(W * H);
    for (const c of this.claims.slice().sort((p, q) => q.depth - p.depth)) fillPolygon(owner, W, H, c.outline, c.owner);
    const tex = this.shared.uOcc.value as THREE.DataTexture;
    const data = tex.image.data as Float32Array;
    for (let i = 0; i < W * H; i++) {
      data[i * 4] = depth[i];
      data[i * 4 + 1] = rimMask[i];
      data[i * 4 + 2] = owner[i];
      data[i * 4 + 3] = obj[i];
    }
    tex.needsUpdate = true;
    this.shared.uOccOn.value = 1;
    this.occ = depth;

    // the plate: the canvas with every built object lifted out and filled from around it
    const hole = dilate(obj, W, H, 3);
    const src = this.pixels(W, H);
    const rgb = new Float32Array(W * H * 3);
    const known = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      rgb[i * 3] = src[i * 4];
      rgb[i * 3 + 1] = src[i * 4 + 1];
      rgb[i * 3 + 2] = src[i * 4 + 2];
      known[i] = hole[i] ? 0 : 1;
    }
    pushPull(rgb, known, W, H);
    const pc = document.createElement('canvas');
    pc.width = W;
    pc.height = H;
    const pg = pc.getContext('2d');
    if (pg) {
      const im = pg.createImageData(W, H);
      for (let i = 0; i < W * H; i++) {
        im.data[i * 4] = rgb[i * 3];
        im.data[i * 4 + 1] = rgb[i * 3 + 1];
        im.data[i * 4 + 2] = rgb[i * 3 + 2];
        im.data[i * 4 + 3] = 255;
      }
      pg.putImageData(im, 0, 0);
      const plate = new THREE.CanvasTexture(pc);
      plate.colorSpace = THREE.SRGBColorSpace;
      plate.wrapS = plate.wrapT = THREE.ClampToEdgeWrapping;
      this.shared.uPlate.value = plate;
    }

    // colours of the traced solids
    for (const s of this.slabs) this.colourSlab(s, depth);
  }

  private colourSlab(s: SlabRecord, depth: Float32Array): void {
    const W = this.mw;
    const H = this.mh;
    const n = s.isFront.length;
    const col = s.geo.getAttribute('color') as THREE.BufferAttribute;
    const seen = new Uint8Array(n);
    const cache: THREE.Color[] = new Array(n);
    // a coarse grid over the form's box: seen colours averaged, then pushed into the hidden cells
    const G = 40;
    const [u0, v0, u1, v1] = s.box;
    const gi = (u: number, vv: number) => {
      const x = Math.min(G - 1, Math.max(0, Math.floor(((u - u0) / Math.max(1e-6, u1 - u0)) * G)));
      const y = Math.min(G - 1, Math.max(0, Math.floor(((vv - v0) / Math.max(1e-6, v1 - v0)) * G)));
      return y * G + x;
    };
    const grid = new Float32Array(G * G * 3);
    const gk = new Float32Array(G * G);
    for (let i = 0; i < n; i++) {
      const u = s.uv[i * 2];
      const vv = s.uv[i * 2 + 1];
      if (u < 0 || u > 1 || vv < 0 || vv > 1) continue;
      const p = this.a.pixel(u, vv, s.front[i]);
      const cz = this.cam(p)[2];
      const mx = Math.min(W - 1, Math.max(0, Math.floor(u * W)));
      const my = Math.min(H - 1, Math.max(0, Math.floor(vv * H)));
      let near = 1e4;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = Math.min(W - 1, Math.max(0, mx + dx));
        const yy = Math.min(H - 1, Math.max(0, my + dy));
        near = Math.min(near, depth[yy * W + xx]);
      }
      if (near > cz - 0.03) {
        seen[i] = 1;
        const c = this.sample(u, vv, 3);
        cache[i] = c;
        if (s.isFront[i]) {
          const k = gi(u, vv);
          grid[k * 3] += c.r;
          grid[k * 3 + 1] += c.g;
          grid[k * 3 + 2] += c.b;
          gk[k] += 1;
        }
      }
    }
    const filled = new Float32Array(G * G * 3);
    const known = new Uint8Array(G * G);
    let anyKnown = false;
    for (let k = 0; k < G * G; k++) {
      if (gk[k] > 0) {
        filled[k * 3] = grid[k * 3] / gk[k];
        filled[k * 3 + 1] = grid[k * 3 + 1] / gk[k];
        filled[k * 3 + 2] = grid[k * 3 + 2] / gk[k];
        known[k] = 1;
        anyKnown = true;
      }
    }
    if (anyKnown) pushPull(filled, known, G, G);
    for (let i = 0; i < n; i++) {
      const u = s.uv[i * 2];
      const vv = s.uv[i * 2 + 1];
      let c: THREE.Color;
      if (seen[i]) c = cache[i].clone();
      else if (anyKnown) {
        const k = gi(u, vv);
        c = new THREE.Color(filled[k * 3], filled[k * 3 + 1], filled[k * 3 + 2]).lerp(s.base, 0.25);
      } else c = s.base.clone();
      // Cezanne's light is already in the samples; lift them a little so room light does not darken them twice
      c.multiplyScalar(1.12);
      if (!s.isFront[i]) c.lerp(s.base, 0.3).multiplyScalar(s.back);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  }

  /** forward camera depth of the nearest built surface at (u, v), after finish() */
  nearest(u: number, v: number): number {
    if (!this.occ) return 1e4;
    const x = Math.min(this.mw - 1, Math.max(0, Math.floor(u * this.mw)));
    const y = Math.min(this.mh - 1, Math.max(0, Math.floor(v * this.mh)));
    return this.occ[y * this.mw + x];
  }
}

/* ------------------------------------------------------------------ helpers */

export function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** merges geometries into one indexed geometry with positions and normals */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const index: number[] = [];
  let base = 0;
  for (const g of parts) {
    const p = g.getAttribute('position');
    const nn = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (nn) nor.push(nn.getX(i), nn.getY(i), nn.getZ(i));
      else nor.push(0, 1, 0);
    }
    const idx = g.getIndex();
    if (idx) for (let i = 0; i < idx.count; i++) index.push(base + idx.getX(i));
    else for (let i = 0; i < p.count; i++) index.push(base + i);
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}

type P2 = [number, number];

function area2(p: P2[]): number {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return s / 2;
}

/** Sutherland-Hodgman clip of a closed ring to an axis-aligned cell */
function clipCell(poly: ReadonlyArray<P2>, x0: number, y0: number, x1: number, y1: number): P2[] {
  const cut = (pts: P2[], axis: 0 | 1, bound: number, keepLess: boolean): P2[] => {
    const out: P2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const pin = keepLess ? p[axis] <= bound : p[axis] >= bound;
      const qin = keepLess ? q[axis] <= bound : q[axis] >= bound;
      if (pin) out.push(p);
      if (pin !== qin) {
        const t = (bound - p[axis]) / (q[axis] - p[axis]);
        const r: P2 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        r[axis] = bound;
        out.push(r);
      }
    }
    return out;
  };
  let p = cut(poly as P2[], 0, x0, false);
  if (p.length) p = cut(p, 0, x1, true);
  if (p.length) p = cut(p, 1, y0, false);
  if (p.length) p = cut(p, 1, y1, true);
  return p;
}

/** distance (metres, given metres per unit u and v) from (u, v) to the ring */
function edgeDist(ring: ReadonlyArray<P2>, u: number, v: number, sx: number, sy: number): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] * sx;
    const ay = ring[j][1] * sy;
    const bx = ring[i][0] * sx;
    const by = ring[i][1] * sy;
    const px = u * sx;
    const py = v * sy;
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    const ex = ax + dx * t - px;
    const ey = ay + dy * t - py;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
}

/** z-buffer one projected triangle (perspective-correct depth) */
function rasterTri(P: number[], i0: number, i1: number, i2: number, W: number, H: number, depth: Float32Array, obj: Uint8Array, ob: number): void {
  const x0 = P[i0 * 3];
  const y0 = P[i0 * 3 + 1];
  const z0 = P[i0 * 3 + 2];
  const x1 = P[i1 * 3];
  const y1 = P[i1 * 3 + 1];
  const z1 = P[i1 * 3 + 2];
  const x2 = P[i2 * 3];
  const y2 = P[i2 * 3 + 1];
  const z2 = P[i2 * 3 + 2];
  if (!(z0 > 0 && z1 > 0 && z2 > 0)) return;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  if (minX > maxX || minY > maxY) return;
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-9) return;
  const iz0 = 1 / z0;
  const iz1 = 1 / z1;
  const iz2 = 1 / z2;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
      const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
      const z = 1 / (w0 * iz0 + w1 * iz1 + w2 * iz2);
      const k = y * W + x;
      if (z < depth[k]) {
        depth[k] = z;
        obj[k] = ob;
      }
    }
  }
}

/** square dilation of a 0/1 mask */
function dilate(m: Uint8Array, W: number, H: number, r: number): Uint8Array {
  const tmp = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let d = -r; d <= r && !v; d++) {
        const xx = x + d;
        if (xx >= 0 && xx < W && m[y * W + xx]) v = 1;
      }
      tmp[y * W + x] = v;
    }
  }
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0;
      for (let d = -r; d <= r && !v; d++) {
        const yy = y + d;
        if (yy >= 0 && yy < H && tmp[yy * W + x]) v = 1;
      }
      out[y * W + x] = v;
    }
  }
  return out;
}

/** even-odd scanline fill of a (u, v) ring into a W × H byte map */
function fillPolygon(m: Uint8Array, W: number, H: number, ring: ReadonlyArray<P2>, value: number): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, v] of ring) {
    minY = Math.min(minY, v * H);
    maxY = Math.max(maxY, v * H);
  }
  const xs: number[] = [];
  for (let y = Math.max(0, Math.floor(minY)); y <= Math.min(H - 1, Math.ceil(maxY)); y++) {
    const py = y + 0.5;
    xs.length = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const ay = ring[j][1] * H;
      const by = ring[i][1] * H;
      if (ay > py !== by > py) {
        const ax = ring[j][0] * W;
        const bx = ring[i][0] * W;
        xs.push(ax + ((py - ay) * (bx - ax)) / (by - ay));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const x0 = Math.max(0, Math.ceil(xs[k] - 0.5));
      const x1 = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
      for (let x = x0; x <= x1; x++) m[y * W + x] = value;
    }
  }
}

/**
 * Push-pull hole filling: known pixels are averaged up a pyramid, then each level's gaps take the
 * (bilinear) coarser level, so a hole fills smoothly with the colours around it.
 */
export function pushPull(rgb: Float32Array, known: Uint8Array, W: number, H: number): void {
  const levels: Array<{ w: number; h: number; c: Float32Array; k: Float32Array }> = [];
  let w = W;
  let h = H;
  let c = new Float32Array(W * H * 3);
  let k = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (known[i]) {
      k[i] = 1;
      c[i * 3] = rgb[i * 3];
      c[i * 3 + 1] = rgb[i * 3 + 1];
      c[i * 3 + 2] = rgb[i * 3 + 2];
    }
  }
  levels.push({ w, h, c, k });
  while (w > 1 || h > 1) {
    const w2 = Math.max(1, Math.ceil(w / 2));
    const h2 = Math.max(1, Math.ceil(h / 2));
    const c2 = new Float32Array(w2 * h2 * 3);
    const k2 = new Float32Array(w2 * h2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (!k[i]) continue;
        const j = (y >> 1) * w2 + (x >> 1);
        c2[j * 3] += c[i * 3] * k[i];
        c2[j * 3 + 1] += c[i * 3 + 1] * k[i];
        c2[j * 3 + 2] += c[i * 3 + 2] * k[i];
        k2[j] += k[i];
      }
    }
    for (let j = 0; j < w2 * h2; j++) {
      if (k2[j] > 0) {
        c2[j * 3] /= k2[j];
        c2[j * 3 + 1] /= k2[j];
        c2[j * 3 + 2] /= k2[j];
        k2[j] = Math.min(1, k2[j]);
      }
    }
    w = w2;
    h = h2;
    c = c2;
    k = k2;
    levels.push({ w, h, c, k });
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const L = levels[l];
    const U = levels[l + 1];
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        if (L.k[i] >= 1) continue;
        // bilinear sample of the coarser level at this pixel's centre
        const fx = Math.min(U.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
        const fy = Math.min(U.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const x1 = Math.min(U.w - 1, x0 + 1);
        const y1 = Math.min(U.h - 1, y0 + 1);
        const tx = fx - x0;
        const ty = fy - y0;
        const a = (y0 * U.w + x0) * 3;
        const b = (y0 * U.w + x1) * 3;
        const cc = (y1 * U.w + x0) * 3;
        const d = (y1 * U.w + x1) * 3;
        const kk = L.k[i];
        for (let ch = 0; ch < 3; ch++) {
          const up = (U.c[a + ch] * (1 - tx) + U.c[b + ch] * tx) * (1 - ty) + (U.c[cc + ch] * (1 - tx) + U.c[d + ch] * tx) * ty;
          L.c[i * 3 + ch] = L.c[i * 3 + ch] * kk + up * (1 - kk);
        }
        L.k[i] = 1;
      }
    }
  }
  const top = levels[0];
  for (let i = 0; i < W * H; i++) {
    if (known[i]) continue;
    rgb[i * 3] = top.c[i * 3];
    rgb[i * 3 + 1] = top.c[i * 3 + 1];
    rgb[i * 3 + 2] = top.c[i * 3 + 2];
  }
}

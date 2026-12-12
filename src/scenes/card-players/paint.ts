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
  /** owner id for meshes whose material is shared or foreign (read by finish before the material) */
  owner?: number;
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
uniform float uDebugOwn;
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
uniform float uFig;
uniform float uStrokeScale;
uniform vec2 uFace;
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
// Cezanne's constructive stroke: short parallel slanted hatching laid in patches. On the figures
// each patch also turns its local colour a little toward one of his constants (cobalt, ochre,
// umber, a green-grey), keeping its value, so cloth and skin read as modulated colour rather than
// as a shaded plastic tone.
vec3 cpStroke(vec3 p, vec3 n, vec3 base) {
  vec3 a = abs(n);
  vec2 q = a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? p.zy : p.xy);
  vec2 r = vec2(q.x * 0.82 + q.y * 0.57, -q.x * 0.57 + q.y * 0.82) * uStrokeScale;
  // irregular patches: warped noise stepped softly into a few planes of colour
  vec2 w = r * vec2(0.16, 0.42);
  w += 0.7 * vec2(cpNoise(vec3(w * 0.6, 3.1)), cpNoise(vec3(w * 0.6, 8.4)));
  float pn = cpNoise(vec3(w, 1.7)) * 4.0;
  float plane = floor(pn) + smoothstep(0.82, 1.0, fract(pn));
  float pv = plane / 4.0;
  // within a plane, the parallel hatching of the brush
  float s = cpNoise(vec3(r.x * 0.35, r.y * 2.6, floor(pn) * 3.7));
  float big = cpNoise(p * 3.1);
  float l = 1.0 + (s - 0.5) * 0.16 + (big - 0.5) * 0.16 + (pv - 0.4) * mix(0.16, 0.12, uFig);
  float h = cpNoise(vec3(w * 0.9, 4.2)) - 0.5;
  vec3 c = base * vec3(l) * vec3(1.0 + h * 0.1, 1.0, 1.0 - h * 0.12);
  if (uFig > 0.5) {
    float lum = max(dot(c, vec3(0.299, 0.587, 0.114)), 1e-4);
    float pick = fract(floor(pn) * 0.618 + cpNoise(vec3(w * 0.35, 5.0)) * 0.9);
    vec3 tint = pick < 0.34 ? vec3(0.16, 0.27, 0.62)   // cobalt
              : pick < 0.6 ? vec3(0.66, 0.46, 0.18)    // yellow ochre
              : pick < 0.8 ? vec3(0.42, 0.22, 0.12)    // burnt umber
              : vec3(0.33, 0.42, 0.36);                // green earth
    tint *= lum / max(dot(tint, vec3(0.299, 0.587, 0.114)), 1e-4);
    c = mix(c, tint, (0.08 + 0.12 * s) * uFig);
  }
  return c;
}
`;

const FRAG_COLOR = /* glsl */ `
float cpPaint = 0.0;
vec3 cpOrig = vec3(0.0);
float cpHole = 0.0;
float cpNear = 0.0;
vec3 cpWhy = vec3(0.0);
vec3 cpPlate = vec3(0.0);
vec3 cpEdge = vec3(0.0);
vec3 cpC;
{
  vec3 d = vCW - uEye;
  cpC = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
}
vec3 cpToEye = normalize(uEye - vCW);
// The paint a fragment shows is fixed on the surface: it never depends on where the walker
// stands. A fragment carries the canvas only where the painter saw it (his depth map), where the
// traced part it belongs to was painted (owner map), and where it faced him well enough not to
// stretch his touch (normal confidence); everything else is its own paint. From the painter's eye
// the opening is therefore exactly as faithful as the forms are fitted, and no more.
if (cpC.z > 0.05) {
  vec2 cpUv = vec2(0.5 + cpC.x / (cpC.z * uTan.x) * 0.5, 0.5 - cpC.y / (cpC.z * uTan.y) * 0.5);
  float edge = min(min(cpUv.x, 1.0 - cpUv.x), min(cpUv.y, 1.0 - cpUv.y));
  // The room's surfaces (walls, floor, curtain, the bare top) let the canvas go over its last strip
  // inside the edge, and past the edge keep the painting's local colour, the plate softened and
  // sampled from a safe margin inside the frame rim, under their own touch; it fades into the
  // surface's own paint and the room's light over a wide band, so the canvas rectangle never shows
  // as a cut. Figures and furniture keep a sharp frame: they are modelled all round.
  float inF = uSurface > 0.5 ? smoothstep(0.0, 0.045, edge) : smoothstep(0.0, 0.002, edge);
  cpNear = 1.0 - smoothstep(0.0, 0.3, -edge);
  // sampled clear of the canvas's own darker rim, and broad: the wall's, floor's or curtain's local
  // colour at that height, not the stroke or the frame shadow at the very edge
  vec2 cl = clamp(cpUv, 0.035, 0.965);
  if (uSurface > 0.5) {
    cpPlate = texture2D(uPlate, vec2(clamp(cpUv.x, 0.002, 0.998), 1.0 - clamp(cpUv.y, 0.002, 0.998))).rgb;
    cpEdge = textureLod(uPlate, vec2(cl.x, 1.0 - cl.y), 5.0).rgb;
  }
  if (inF > 0.0) {
    vec4 occ = texture2D(uOcc, cpUv);
    float hidden = uOccOn * (1.0 - step(cpC.z, occ.r + 0.012 + 0.004 * cpC.z));
    // the room's surfaces where the painter saw a man or an object take the plate, never the man
    if (uSurface > 0.5) hidden = max(hidden, uOccOn * occ.g);
    cpOrig = texture2D(uOrig, vec2(cpUv.x, 1.0 - cpUv.y)).rgb;
    vec3 fn = normalize(cross(dFdx(vCW), dFdy(vCW)));
    fn *= dot(fn, vCN) < 0.0 ? -1.0 : 1.0;
    // smooth shading normal where the mesh has one: no facet steps in the hand-over
    fn = normalize(mix(fn, vCN, 0.75));
    float face = smoothstep(uFace.x, uFace.y, dot(fn, cpToEye));
    float own = (uOwner > 0.5 && abs(occ.b - uOwner) > 0.5) ? 0.0 : 1.0;
    cpPaint = inF * vPaint * (1.0 - hidden) * face * own;
    cpWhy = vec3(face, own, 1.0 - hidden);
    cpHole = inF * hidden;
  }
}
cpPaint *= 1.0 - min(uDebugOwn, 1.0);
vec3 cpOwn = cpStroke(vCW, vCN, diffuseColor.rgb);
if (uSurface > 0.5) {
  vec2 s = vec2(dot(vCW, uSubU), dot(vCW, uSubV));
  // the substitutes repeat by wrapping, not fract(): no mip seam where the touch tiles
  vec3 sub = texture2D(uSub, s).rgb;
  vec3 detail = clamp(sub / max(uSubMean, vec3(0.02)), 0.4, 1.8);
  vec3 onPlate = cpPlate * detail;
  // next to the canvas the surface's own touch is quieted (no tile grout or plaster mottle as a
  // pattern the canvas lacks), rising to its full strength across the band
  vec3 quiet = mix(detail, vec3(1.0), 0.6 * cpNear);
  vec3 off = mix(sub * uSubTint, cpEdge * quiet, cpNear);
  cpOwn = mix(off, onPlate, max(cpHole, 0.0)) * diffuseColor.rgb;
}
diffuseColor.rgb = mix(cpOwn, cpOrig, cpPaint);
`;

const FRAG_OUT = /* glsl */ `
{
  // the canvas already holds Cezanne's light: keep painted fragments as painted
  // (the room's surfaces near the canvas keep its flat light too, handing over to the room's light
  // across the same band as their colour)
  float keep = uSurface > 0.5 ? uSubLit * (1.0 - 0.85 * max(cpHole, cpNear)) : uOwnLit;
  vec3 cpFlat = diffuseColor.rgb * 0.92;
  outgoingLight = mix(cpFlat, outgoingLight, keep);
  outgoingLight = mix(outgoingLight, cpOrig, cpPaint * 0.94);
  // review: why a fragment does or does not carry the canvas (r face, g owner, b seen)
  if (uDebugOwn > 1.5) outgoingLight = cpWhy;
}
`;

/** options of a figure material */
export interface ObjectOpts {
  /** modulate the own paint with Cézanne's cobalt / ochre / umber patches */
  fig?: boolean;
  /** stroke frequency (patches per metre scale; 24 for walls and furniture) */
  stroke?: number;
  /** dot(normal, toward the painter) range over which his paint gives way off-axis */
  face?: [number, number];
}

/** a sculpted figure mesh waiting for its colours (they need the painter's depth and owner maps) */
interface SculptRecord {
  mesh: THREE.Mesh;
  owner: number;
  region: Uint8Array;
  ao: Float32Array;
  weights: Array<Map<number, number>>;
  colors: Map<number, THREE.Color>;
  /** regions that never take the canvas (hidden linings, the far side of the head) */
  blind: Set<number>;
  /** false: the canvas is never projected onto this form (hands): it takes only its measured colour */
  project: boolean;
}

export class Paint {
  readonly a: AtelierContext;
  private readonly shared: Record<string, THREE.IUniform>;
  private readonly registered: Registered[] = [];
  private readonly sculpts: SculptRecord[] = [];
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
      uDebugOwn: { value: 0 },
      uEye: { value: a.eye.clone() },
      uPitch: { value: new THREE.Vector2(this.cosP, this.sinP) },
      uTan: { value: new THREE.Vector2(this.tanH, this.tanV) },
    };
    this.img = a.original.image as HTMLImageElement;
    // review hook: the private harness can switch the canvas off to judge the forms alone
    a.scene.userData.cpShared = this.shared;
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
  object(color: string | THREE.Color, ownLit = 0.8, owner = 0, o: ObjectOpts = {}): THREE.MeshStandardMaterial {
    return this.make(new THREE.Color(color), null, ownLit, owner, o);
  }

  /** surface paint: the canvas where the painter saw bare surface, the plate behind objects, own texture off the canvas */
  surface(s: Surface, color = '#ffffff'): THREE.MeshStandardMaterial {
    return this.make(new THREE.Color(color), s, 0.8, 0, {});
  }

  private localUniforms(s: Surface | null, ownLit: number, owner: number, o: ObjectOpts): Record<string, THREE.IUniform> {
    return {
      uSurface: { value: s ? 1 : 0 },
      uOwner: { value: owner },
      uSub: { value: s?.tex ?? this.a.original },
      uSubMean: { value: s?.mean.clone() ?? new THREE.Color(0.5, 0.5, 0.5) },
      uSubU: { value: s?.au.clone() ?? new THREE.Vector3(1, 0, 0) },
      uSubV: { value: s?.av.clone() ?? new THREE.Vector3(0, 1, 0) },
      uSubTint: { value: new THREE.Color(s?.tint ?? '#ffffff') },
      uSubLit: { value: s?.lit ?? 0.55 },
      uOwnLit: { value: ownLit },
      uFig: { value: o.fig ? 1 : 0 },
      uStrokeScale: { value: o.stroke ?? 24 },
      uFace: { value: new THREE.Vector2(...(o.face ?? [0.1, 0.38])) },
    };
  }

  private make(color: THREE.Color, s: Surface | null, ownLit: number, owner: number, o: ObjectOpts): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.93, metalness: 0, vertexColors: true });
    m.userData.cpBase = color.clone();
    m.userData.cpOwner = owner;
    const local = this.localUniforms(s, ownLit, owner, o);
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

  /**
   * Registers meshes this scene did not make (the shared portrait heads) as occluders in the
   * painter's depth and owner maps, so nothing behind a head takes the face. Their materials are
   * left untouched: the portraits carry their own authored, baked texture from every viewpoint.
   */
  adopt(root: THREE.Object3D, owner: number): void {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      this.registered.push({ mesh, object: true, owner });
    });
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

  /* ------------------------------------------------------------ sculpted figures */

  /**
   * A sculpted body (see sculpt.ts). Its own colours are decided in finish(): every vertex the
   * painter saw on this figure takes the canvas there, the rest take the cloth's colour as Cézanne
   * mixed it (the mean of the cloth's seen paint, leaning to the authored local colour) and soften
   * into the seen paint across the turn of the form.
   */
  sculpt(
    name: string,
    m: { geo: THREE.BufferGeometry; region: Uint8Array; weights: Array<Map<number, number>>; ao: Float32Array },
    o: { owner: number; colors: Record<number, string>; blind?: number[]; project?: boolean; ownLit?: number; stroke?: number; face?: [number, number] },
    parent: THREE.Object3D,
  ): THREE.Mesh {
    const n = m.geo.getAttribute('position').count;
    m.geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(0.5), 3));
    const mat = this.object('#ffffff', o.ownLit ?? 0.72, o.owner, { fig: true, stroke: o.stroke ?? 62, face: o.face ?? [0.3, 0.62] });
    const mesh = this.mesh(name, m.geo, mat, parent);
    const colors = new Map<number, THREE.Color>();
    for (const [k, c] of Object.entries(o.colors)) colors.set(Number(k), new THREE.Color(c));
    this.sculpts.push({ mesh, owner: o.owner, region: m.region, ao: m.ao, weights: m.weights, colors, blind: new Set(o.blind ?? []), project: o.project ?? true });
    return mesh;
  }

  /* ------------------------------------------------------------ finish */

  /**
   * Rasterises every painted mesh from the painter's eye, builds the owner map from the claimed
   * contours and the inpainted plate, and gives the sculpted figures their own colours.
   */
  finish(): void {
    this.a.scene.updateMatrixWorld(true);
    const W = this.mw;
    const H = this.mh;
    const depth = new Float32Array(W * H).fill(1e4);
    const obj = new Uint8Array(W * H);
    // which part's surface the painter sees at each pixel (its owner id; 0 for the room)
    const who = new Uint8Array(W * H);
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
      const mats = Array.isArray(r.mesh.material) ? r.mesh.material : [r.mesh.material];
      const id = r.owner ?? (mats[0]?.userData.cpOwner as number | undefined) ?? 0;
      for (let t = 0; t + 2 < count; t += 3) {
        const i0 = idx ? idx.getX(t) : t;
        const i1 = idx ? idx.getX(t + 1) : t + 1;
        const i2 = idx ? idx.getX(t + 2) : t + 2;
        rasterTri(P, i0, i1, i2, W, H, depth, obj, ob, who, id);
      }
    }
    // owners: claimed contours, farthest first so the nearest wins
    const owner = new Uint8Array(W * H);
    for (const c of this.claims.slice().sort((p, q) => q.depth - p.depth)) fillPolygon(owner, W, H, c.outline, c.owner);
    // where the canvas shows a man, the room's surfaces have nothing of their own to show off-axis:
    // they take the plate there whether or not the built figure covers every painted pixel
    const fig = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const o = owner[i] % 10; // bodies 1-4, their hats 11-14 and heads 21-24
      // the painted cards, paper and pipe on the top (8) too: bare surfaces never carry them
      fig[i] = (owner[i] && owner[i] !== 5 && owner[i] !== 6 && o >= 1 && o <= 4) || owner[i] === 8 ? 1 : 0;
    }
    const figRim = dilate(fig, W, H, 8);
    const rimMask = dilate(obj, W, H, 1);
    for (let i = 0; i < W * H; i++) rimMask[i] = rimMask[i] | figRim[i];
    // A part carries the canvas only well inside its painted outline: a band along every border
    // between two parts belongs to neither, so the few painted pixels of a jacket, a face or the wall
    // beside a hat (or across a lapel) can never be stretched over it when it is seen from the side.
    // Hats, faces, hands and held things, small and seen all round, keep a wider band.
    const inner = innerOwners(owner, W, H);
    const tex = this.shared.uOcc.value as THREE.DataTexture;
    const data = tex.image.data as Float32Array;
    for (let i = 0; i < W * H; i++) {
      data[i * 4] = depth[i];
      data[i * 4 + 1] = rimMask[i];
      data[i * 4 + 2] = inner[i];
      data[i * 4 + 3] = obj[i];
    }
    tex.needsUpdate = true;
    this.shared.uOccOn.value = 1;
    this.occ = depth;

    // the plate: the canvas with every built object lifted out and filled from around it
    const hole = dilate(obj, W, H, 3);
    // generous: Cezanne's dark contour strokes run just outside the traced forms
    const figHole = dilate(fig, W, H, 9);
    const src = this.pixels(W, H);
    const rgb = new Float32Array(W * H * 3);
    const known = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      rgb[i * 3] = src[i * 4];
      rgb[i * 3 + 1] = src[i * 4 + 1];
      rgb[i * 3 + 2] = src[i * 4 + 2];
      known[i] = hole[i] || figHole[i] ? 0 : 1;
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

    for (const s of this.sculpts) this.colourSculpt(s, depth, inner);
    // review hook: the painter's maps, for checking ownership and fit against the canvas
    this.a.scene.userData.cpMaps = { owner, inner, depth, who, W, H };
  }

  /**
   * Own colours of a sculpted figure. A vertex the painter saw, on this man and facing him, takes
   * the canvas there; each cloth's unseen remainder takes that cloth's colour (its seen paint's mean
   * leaning to the authored local colour), and the two are relaxed into each other across the mesh
   * so the turn from painted front to own back is a gradual one.
   */
  private colourSculpt(s: SculptRecord, depth: Float32Array, owner: Uint8Array): void {
    const W = this.mw;
    const H = this.mh;
    const geo = s.mesh.geometry;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute;
    const n = pos.count;
    const m = s.mesh.matrixWorld;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const seen = new Uint8Array(n);
    const rgb = new Float32Array(n * 3);
    const sums = new Map<number, [number, number, number, number]>();
    for (let i = 0; i < n; i++) {
      if (s.blind.has(s.region[i])) continue;
      p.fromBufferAttribute(pos, i).applyMatrix4(m);
      q.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      const toEye = this.a.eye.clone().sub(p).normalize();
      // only where the painter saw the form face-on: a grazing sample would smear along the side
      if (q.dot(toEye) < 0.38) continue;
      const [cx, cy, cz] = this.cam(p);
      if (cz < 0.05) continue;
      const u = 0.5 + cx / (cz * this.tanH) / 2;
      const vv = 0.5 - cy / (cz * this.tanV) / 2;
      if (u < 0.002 || u > 0.998 || vv < 0.002 || vv > 0.998) continue;
      const mx = Math.floor(u * W);
      const my = Math.floor(vv * H);
      if (owner[my * W + mx] !== s.owner) continue;
      let near = 1e4;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = Math.min(W - 1, Math.max(0, mx + dx));
        const yy = Math.min(H - 1, Math.max(0, my + dy));
        near = Math.min(near, depth[yy * W + xx]);
      }
      if (near < cz - 0.02) continue;
      const c = this.sample(u, vv, 2);
      // a form that takes no projection learns only its local colour, from its clean flesh: the dark
      // contour strokes and the neighbouring sleeve inside a hand's outline are left out
      if (!s.project) {
        const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
        if (lum < 0.22 || lum > 0.92 || c.b > c.r) continue;
      }
      seen[i] = 1;
      rgb.set([c.r, c.g, c.b], i * 3);
      const r = s.region[i];
      const acc = sums.get(r) ?? [0, 0, 0, 0];
      acc[0] += c.r;
      acc[1] += c.g;
      acc[2] += c.b;
      acc[3] += 1;
      sums.set(r, acc);
    }
    // where the GPU may lay the canvas on this form: only well inside what the painter saw of it
    // (one ring in from any unseen neighbour, never on a blind region), the weight then relaxed over a
    // few rings so the hand-over from his touch to the cloth's own colour is a feathered seam, not
    // the ragged step of the depth and owner maps
    const idx0 = geo.getIndex();
    const nbs: number[][] = Array.from({ length: n }, () => []);
    if (idx0) {
      for (let t = 0; t + 2 < idx0.count; t += 3) {
        const a0 = idx0.getX(t);
        const b0 = idx0.getX(t + 1);
        const c0 = idx0.getX(t + 2);
        nbs[a0].push(b0, c0);
        nbs[b0].push(a0, c0);
        nbs[c0].push(a0, b0);
      }
    }
    const wgt = new Float32Array(n);
    if (s.project) {
      for (let i = 0; i < n; i++) {
        if (!seen[i]) continue;
        let inner = 1;
        for (const j of nbs[i]) if (!seen[j]) inner = 0;
        wgt[i] = inner;
      }
      const tw = new Float32Array(n);
      for (let it = 0; it < 4; it++) {
        tw.set(wgt);
        for (let i = 0; i < n; i++) {
          if (!nbs[i].length) continue;
          let acc = 0;
          for (const j of nbs[i]) acc += tw[j];
          wgt[i] = Math.min(tw[i], 0.5 * tw[i] + 0.5 * (acc / nbs[i].length));
        }
      }
      for (let i = 0; i < n; i++) if (s.blind.has(s.region[i])) wgt[i] = 0;
    }
    const aPaint = geo.getAttribute('aPaint') as THREE.BufferAttribute;
    for (let i = 0; i < n; i++) aPaint.setX(i, wgt[i]);
    aPaint.needsUpdate = true;
    // each cloth's own colour
    const own = new Map<number, THREE.Color>();
    for (const [r, base] of s.colors) {
      const acc = sums.get(r);
      const c = base.clone();
      if (acc && acc[3] > 24) c.lerp(new THREE.Color(acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3]), 0.5);
      own.set(r, c);
    }
    const grey = new THREE.Color(0.4, 0.4, 0.4);
    // a form without projection keeps only a soft memory of his touch: each sample half its cloth's
    // own colour, then relaxed with the rest of the form below, so his warm light and cool turn
    // survive on the flesh but no stroke, contour or neighbouring sleeve does
    if (!s.project) {
      for (let i = 0; i < n; i++) {
        if (!seen[i]) continue;
        const c = own.get(s.region[i]) ?? grey;
        rgb[i * 3] = 0.5 * rgb[i * 3] + 0.5 * c.r;
        rgb[i * 3 + 1] = 0.5 * rgb[i * 3 + 1] + 0.5 * c.g;
        rgb[i * 3 + 2] = 0.5 * rgb[i * 3 + 2] + 0.5 * c.b;
      }
    }
    const fixed = s.project ? seen : new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (seen[i]) continue;
      // blend the colours of the cloths meeting at this vertex (a cuff into a hand, a lapel into a coat)
      let r = 0;
      let g = 0;
      let b = 0;
      for (const [reg, w] of s.weights[i]) {
        const c = own.get(reg) ?? grey;
        r += c.r * w;
        g += c.g * w;
        b += c.b * w;
      }
      rgb.set([r, g, b], i * 3);
    }
    // relax the unseen into the seen across the mesh (seen paint stays as sampled)
    const idx = geo.getIndex();
    if (idx) {
      const nb: number[][] = Array.from({ length: n }, () => []);
      for (let t = 0; t + 2 < idx.count; t += 3) {
        const a = idx.getX(t);
        const b = idx.getX(t + 1);
        const c = idx.getX(t + 2);
        nb[a].push(b, c);
        nb[b].push(a, c);
        nb[c].push(a, b);
      }
      const tmp = new Float32Array(n * 3);
      for (let it = 0; it < (s.project ? 6 : 10); it++) {
        tmp.set(rgb);
        for (let i = 0; i < n; i++) {
          if (fixed[i] || !nb[i].length) continue;
          // only within one cloth: a sleeve does not soak up the hand's paint
          let r = 0;
          let g = 0;
          let b = 0;
          let k = 0;
          for (const j of nb[i]) {
            if (s.region[j] !== s.region[i]) continue;
            r += tmp[j * 3];
            g += tmp[j * 3 + 1];
            b += tmp[j * 3 + 2];
            k++;
          }
          if (!k) continue;
          rgb[i * 3] = (tmp[i * 3] + r / k) / 2;
          rgb[i * 3 + 1] = (tmp[i * 3 + 1] + g / k) / 2;
          rgb[i * 3 + 2] = (tmp[i * 3 + 2] + b / k) / 2;
        }
      }
    }
    const warm = new THREE.Color('#b0452c');
    for (let i = 0; i < n; i++) {
      // Cezanne's light is already in the seen samples; lift them a little so room light does not
      // darken them twice. The unseen take the creases' shadow, cooled, from the form's own field.
      const ao = s.ao[i] ?? 1;
      if (fixed[i]) {
        col.setXYZ(i, rgb[i * 3] * 1.1, rgb[i * 3 + 1] * 1.1, rgb[i * 3 + 2] * 1.1);
        continue;
      }
      const k = 0.55 + 0.45 * ao;
      let r = rgb[i * 3] * k;
      let g = rgb[i * 3 + 1] * k;
      let b = rgb[i * 3 + 2] * (k + (1 - k) * 0.35);
      // skin flushes red over the knuckles and ridges and cools in the creases
      if (s.region[i] === 7) {
        const flush = Math.max(0, ao - 0.85) * 2.2;
        r += (warm.r - r) * flush * 0.35;
        g += (warm.g - g) * flush * 0.35;
        b += (warm.b - b) * flush * 0.35;
      }
      col.setXYZ(i, r, g, b);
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
  const uv: number[] = [];
  const index: number[] = [];
  // texture coordinates survive only if every part has them (the painted cards carry their faces)
  const withUv = parts.every((g) => !!g.getAttribute('uv'));
  let base = 0;
  for (const g of parts) {
    const p = g.getAttribute('position');
    const nn = g.getAttribute('normal');
    const tt = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (nn) nor.push(nn.getX(i), nn.getY(i), nn.getZ(i));
      else nor.push(0, 1, 0);
      if (withUv) uv.push(tt.getX(i), tt.getY(i));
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
  if (withUv) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(index);
  out.computeBoundingSphere();
  return out;
}

type P2 = [number, number];

/** z-buffer one projected triangle (perspective-correct depth) */
function rasterTri(P: number[], i0: number, i1: number, i2: number, W: number, H: number, depth: Float32Array, obj: Uint8Array, ob: number, who: Uint8Array, id: number): void {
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
        who[k] = id;
      }
    }
  }
}

/** square dilation of a 0/1 mask */
/** no part owns this pixel (it lies on a border between two painted parts) */
const NO_OWNER = 255;

/**
 * The owner map with every border band handed to nobody: a pixel keeps its owner only if all pixels
 * within r of it have the same owner: r 2 for bodies, 3 for faces, hands and held things, 5 for
 * hats (their painted outlines are Cézanne's dark contour strokes, which belong to his view only).
 * The table (5) and the curtain (6) are broad flat surfaces and keep their borders.
 */
function innerOwners(owner: Uint8Array, W: number, H: number): Uint8Array {
  const uniform = (R: number): Uint8Array => {
    // separable min and max of the owner ids over a (2R+1) square
    const mnX = new Uint8Array(W * H);
    const mxX = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let mn = 255;
        let mx = 0;
        for (let d = -R; d <= R; d++) {
          const v = owner[y * W + Math.min(W - 1, Math.max(0, x + d))];
          if (v < mn) mn = v;
          if (v > mx) mx = v;
        }
        mnX[y * W + x] = mn;
        mxX[y * W + x] = mx;
      }
    }
    const out = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let mn = 255;
        let mx = 0;
        for (let d = -R; d <= R; d++) {
          const k = Math.min(H - 1, Math.max(0, y + d)) * W + x;
          if (mnX[k] < mn) mn = mnX[k];
          if (mxX[k] > mx) mx = mxX[k];
        }
        out[y * W + x] = mn === mx ? 1 : 0;
      }
    }
    return out;
  };
  const u2 = uniform(2);
  const u3 = uniform(3);
  const u5 = uniform(5);
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const o = owner[i];
    const keep = o >= 11 && o <= 14 ? u5[i] : o >= 10 ? u3[i] : u2[i];
    out[i] = o === 0 || o === 5 || o === 6 || keep ? o : NO_OWNER;
  }
  return out;
}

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

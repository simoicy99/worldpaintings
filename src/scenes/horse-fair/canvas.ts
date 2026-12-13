import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Field, Prim } from './field';

/**
 * The canvas laid on sculpted bodies.
 *
 * A painted figure here is a closed sculpt (field.ts) carved to the painter's visual hull of its
 * traced outline, so from the painter's eye its silhouette is the painted one. Its surface wears
 * the canvas in two ways:
 *  - projected: wherever the painter could see that very surface (a CPU depth map of every
 *    sculpt and relief from his eye decides it), the original is sampled through his camera.
 *    At the eye this is the canvas exactly; off his line of sight it stays only on faces that
 *    turned toward him and that lie inside the figure's own outline, so it never spreads sky,
 *    ground or a neighbour's paint across a flank;
 *  - baked: every vertex carries a colour taken from the canvas where the painter saw it, and
 *    carried over the surface (geodesically, within its region: coat, mane, hoof, cloth, skin)
 *    to where he could not, settling toward the region's own mean. Seen from behind or the side,
 *    a white horse stays Bonheur's white, a black horse her black, the shirt its painted linen.
 * Fixed regions (eyes, hooves underneath, the soles) never take the canvas.
 */

export type UV = [number, number];
export type Ring = UV[];

/* ------------------------------------------------------------------ painter's camera */

export class PainterView {
  readonly eye: THREE.Vector3;
  readonly axis: THREE.Vector3;
  readonly right: THREE.Vector3;
  readonly up: THREE.Vector3;
  readonly tanV: number;
  readonly tanH: number;
  readonly W: number;
  readonly H: number;
  readonly a: AtelierContext;

  constructor(a: AtelierContext) {
    this.a = a;
    this.eye = a.eye.clone();
    this.W = a.size.width;
    this.H = a.size.height;
    const c = a.pixel(0.5, 0.5, 1).sub(this.eye);
    this.axis = c.clone().normalize();
    const r = a.pixel(1, 0.5, 1).sub(this.eye);
    const t = a.pixel(0.5, 0, 1).sub(this.eye);
    const cl = c.length();
    this.right = r.clone().sub(c).normalize();
    this.up = t.clone().sub(c).normalize();
    this.tanH = r.clone().sub(c).length() / cl;
    this.tanV = t.clone().sub(c).length() / cl;
  }

  /** camera coordinates: x right, y up, z forward along the optical axis */
  cam(x: number, y: number, z: number): [number, number, number] {
    const dx = x - this.eye.x;
    const dy = y - this.eye.y;
    const dz = z - this.eye.z;
    const A = this.axis;
    const R = this.right;
    const U = this.up;
    return [dx * R.x + dy * R.y + dz * R.z, dx * U.x + dy * U.y + dz * U.z, dx * A.x + dy * A.y + dz * A.z];
  }

  /** image point (top-left origin) and camera depth */
  uvz(x: number, y: number, z: number): [number, number, number] {
    const [cx, cy, cz] = this.cam(x, y, z);
    const zz = Math.max(1e-4, cz);
    return [0.5 + cx / (zz * this.tanH) / 2, 0.5 - cy / (zz * this.tanV) / 2, cz];
  }

  /** metres per source pixel at camera depth z */
  mpp(z: number): number {
    return (2 * this.tanV * Math.max(1e-3, z)) / this.H;
  }

  /** point on the ray through (u, v) at forward (world -Z) depth */
  at(u: number, v: number, depth: number): THREE.Vector3 {
    return this.a.pixel(u, v, depth);
  }
}

/* ------------------------------------------------------------------ outlines */

/** Signed distance (source pixels, negative inside) to the union of some traced rings, rasterised. */
export class Outline {
  readonly rings: Ring[];
  private readonly x0: number;
  private readonly y0: number;
  private readonly w: number;
  private readonly h: number;
  private readonly sd: Float32Array;
  private readonly view: PainterView;
  private readonly margin: number;

  constructor(view: PainterView, rings: Ring[], margin = 48) {
    this.view = view;
    this.rings = rings;
    this.margin = margin;
    const W = view.W;
    const H = view.H;
    let u0 = Infinity;
    let v0 = Infinity;
    let u1 = -Infinity;
    let v1 = -Infinity;
    for (const r of rings)
      for (const [u, v] of r) {
        u0 = Math.min(u0, u * W);
        u1 = Math.max(u1, u * W);
        v0 = Math.min(v0, v * H);
        v1 = Math.max(v1, v * H);
      }
    this.x0 = Math.floor(u0 - margin);
    this.y0 = Math.floor(v0 - margin);
    this.w = Math.ceil(u1 + margin) - this.x0 + 1;
    this.h = Math.ceil(v1 + margin) - this.y0 + 1;
    this.sd = new Float32Array(this.w * this.h);
    const segs: number[] = [];
    for (const r of rings)
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) segs.push(r[j][0] * W, r[j][1] * H, r[i][0] * W, r[i][1] * H);
    const ns = segs.length / 4;
    for (let yy = 0; yy < this.h; yy++) {
      const py = this.y0 + yy;
      for (let xx = 0; xx < this.w; xx++) {
        const px = this.x0 + xx;
        let best = Infinity;
        for (let s = 0; s < ns; s++) {
          const ax = segs[s * 4];
          const ay = segs[s * 4 + 1];
          const ex = segs[s * 4 + 2] - ax;
          const ey = segs[s * 4 + 3] - ay;
          const l2 = ex * ex + ey * ey || 1;
          let t = ((px - ax) * ex + (py - ay) * ey) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const dx = ax + ex * t - px;
          const dy = ay + ey * t - py;
          const d = dx * dx + dy * dy;
          if (d < best) best = d;
        }
        let inside = false;
        for (const r of rings) if (inRing(r, px / W, py / H)) inside = true;
        this.sd[yy * this.w + xx] = inside ? -Math.sqrt(best) : Math.sqrt(best);
      }
    }
  }

  view_(): PainterView {
    return this.view;
  }

  /** signed distance in source pixels at image point (u, v) */
  dist(u: number, v: number): number {
    const fx = u * this.view.W - this.x0;
    const fy = v * this.view.H - this.y0;
    if (fx < 0 || fy < 0 || fx > this.w - 1 || fy > this.h - 1) {
      const ox = Math.max(0, -fx, fx - (this.w - 1));
      const oy = Math.max(0, -fy, fy - (this.h - 1));
      return this.margin + Math.hypot(ox, oy);
    }
    const ix = Math.min(this.w - 2, Math.floor(fx));
    const iy = Math.min(this.h - 2, Math.floor(fy));
    const tx = fx - ix;
    const ty = fy - iy;
    const s = this.sd;
    const i = iy * this.w + ix;
    return (s[i] * (1 - tx) + s[i + 1] * tx) * (1 - ty) + (s[i + this.w] * (1 - tx) + s[i + this.w + 1] * tx) * ty;
  }

  private rad: Float32Array | null = null;

  /**
   * Local medial radius (source pixels): the largest inscribed disc covering (u, v). A limb's
   * radius along its whole width, the barrel's half height across the flank.
   */
  radius(u: number, v: number): number {
    if (!this.rad) {
      const w = this.w;
      const h = this.h;
      const s = this.sd;
      const R = new Float32Array(w * h);
      for (let y = 1; y < h - 1; y++)
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          const d = -s[i];
          if (d <= 0.5) continue;
          // ridge: no neighbour lies clearly deeper inside
          let ridge = true;
          for (const o of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1])
            if (-s[i + o] > d + 0.7) {
              ridge = false;
              break;
            }
          if (!ridge) continue;
          const r = Math.ceil(d);
          for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++)
            for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) {
              if ((xx - x) * (xx - x) + (yy - y) * (yy - y) > d * d) continue;
              const k = yy * w + xx;
              if (R[k] < d) R[k] = d;
            }
        }
      this.rad = R;
    }
    const fx = u * this.view.W - this.x0;
    const fy = v * this.view.H - this.y0;
    if (fx < 0 || fy < 0 || fx > this.w - 2 || fy > this.h - 2) return 0;
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const R = this.rad;
    const i = iy * this.w + ix;
    return (R[i] * (1 - tx) + R[i + 1] * tx) * (1 - ty) + (R[i + this.w] * (1 - tx) + R[i + this.w + 1] * tx) * ty;
  }

  /** visual hull of the outline grown by `pad` pixels, as a signed distance in metres */
  hull(pad = 0): (x: number, y: number, z: number) => number {
    const view = this.view;
    return (x, y, z) => {
      const [u, v, cz] = view.uvz(x, y, z);
      if (cz < 0.2) return 1;
      return (this.dist(u, v) - pad) * view.mpp(cz);
    };
  }
}

export interface InflateOpts {
  /** forward (world -Z) depth of the figure's middle plane; a function of the image point for figures that turn in depth */
  depth: number | ((u: number, v: number) => number);
  /** depth half-thickness as a fraction of the painted half-width (1: round limbs and barrel); per image point for thin heads and necks */
  k?: number | ((u: number, v: number) => number);
  /** grow the silhouette by this many source pixels (covers the erased margin at the eye) */
  pad?: number;
  region?: number;
  /** smooth-union radius with the rest of the figure */
  blend?: number;
  /** cap on the half-thickness, metres */
  maxT?: number;
}

/**
 * A traced figure given round volume: every limb as thick in depth as it is painted wide (its
 * local medial radius), with a circular section, at its own depth. The silhouette from the
 * painter's eye is the traced one; from the side, legs are legs and a barrel is a barrel.
 */
export function inflate(o: Outline, opt: InflateOpts): Prim {
  const v = o.view_();
  const kk = opt.k ?? 0.9;
  const pad = opt.pad ?? 2.5;
  const maxT = opt.maxT ?? 2;
  const R = v.right;
  const U = v.up;
  const A = v.axis;
  const dep = opt.depth;
  // camera depth of the figure's plane at (u, v): forward depth over the ray's forward reach
  const camZ = (u: number, vv: number): number => {
    const X = (2 * u - 1) * v.tanH;
    const Y = (1 - 2 * vv) * v.tanV;
    const fwd = -(X * R.z + Y * U.z + A.z);
    const d = typeof dep === 'number' ? dep : dep(u, vv);
    return d / Math.max(1e-3, fwd);
  };
  const d = (x: number, y: number, z: number): number => {
    const [u, vv, cz] = v.uvz(x, y, z);
    if (cz < 0.2) return 1;
    const mpp = v.mpp(cz);
    const sd = o.dist(u, vv) - pad;
    if (sd > 0) return sd * mpp;
    const D = -sd;
    const Rr = Math.max(D, o.radius(u, vv) + pad);
    const k = typeof kk === 'number' ? kk : kk(u, vv);
    const T = Math.min(maxT, k * Math.sqrt(Math.max(0, D * (2 * Rr - D))) * mpp);
    return Math.max(sd * mpp, Math.abs(cz - camZ(u, vv)) - T);
  };
  // bounds: the outline's corners at the near and far extent
  let u0 = 1;
  let u1 = 0;
  let v0 = 1;
  let v1 = 0;
  for (const r of o.rings)
    for (const [u, vv] of r) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, vv);
      v1 = Math.max(v1, vv);
    }
  const mid = typeof dep === 'number' ? dep : dep((u0 + u1) / 2, (v0 + v1) / 2);
  const halfH = ((v1 - v0) * v.H * v.mpp(mid)) / 2;
  const span = Math.min(maxT, halfH) + 0.3;
  const lo: [number, number, number] = [Infinity, Infinity, Infinity];
  const hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const uu of [u0 - 0.01, u1 + 0.01])
    for (const vv of [v0 - 0.01, v1 + 0.01])
      for (const dd of [mid - span, mid + span]) {
        const p = v.at(uu, vv, dd);
        lo[0] = Math.min(lo[0], p.x);
        lo[1] = Math.min(lo[1], p.y);
        lo[2] = Math.min(lo[2], p.z);
        hi[0] = Math.max(hi[0], p.x);
        hi[1] = Math.max(hi[1], p.y);
        hi[2] = Math.max(hi[2], p.z);
      }
  return { d, min: lo, max: hi, k: opt.blend ?? 0.03, region: opt.region ?? 0 };
}

/** Walk blocks under a sculpt: every 0.35 m cell its lower body stands in. */
export function blockFootprint(a: AtelierContext, mesh: THREE.Mesh, below = 1.4, r = 0.2): void {
  mesh.updateWorldMatrix(true, false);
  const pa = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const cells = new Set<string>();
  const c = 0.35;
  for (let i = 0; i < pa.count; i += 3) {
    p.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld);
    if (p.y > a.ground(p.x, p.z) + below) continue;
    cells.add(`${Math.round(p.x / c)},${Math.round(p.z / c)}`);
  }
  for (const s of cells) {
    const [i, j] = s.split(',').map(Number);
    a.block(i * c, j * c, r);
  }
}

export function inRing(r: ReadonlyArray<UV>, u: number, v: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ui, vi] = r[i];
    const [uj, vj] = r[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c;
  }
  return c;
}

/* ------------------------------------------------------------------ material */

const VERT_HEAD = /* glsl */ `
attribute float aOwn;
attribute float aProj;
varying vec3 vSW;
varying vec3 vSN;
varying float vOwn;
varying float vProj;
`;
const VERT_BODY = /* glsl */ `
{
  vec4 sw = vec4(transformed, 1.0);
  vSW = (modelMatrix * sw).xyz;
  vSN = normalize(mat3(modelMatrix) * objectNormal);
  vOwn = aOwn;
  vProj = aProj;
}
`;
const FRAG_HEAD = /* glsl */ `
uniform sampler2D uOrig;
uniform sampler2D uDepth;
uniform vec3 uEyeP;
uniform vec3 uAxis;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec2 uTan;
uniform vec2 uEps;
uniform float uCanvasOn;
varying vec3 vSW;
varying vec3 vSN;
varying float vOwn;
varying float vProj;
float scHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float scNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(scHash(i), scHash(i + vec3(1,0,0)), f.x), mix(scHash(i + vec3(0,1,0)), scHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(scHash(i + vec3(0,0,1)), scHash(i + vec3(1,0,1)), f.x), mix(scHash(i + vec3(0,1,1)), scHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;
const FRAG_COLOR = /* glsl */ `
vec3 scD = vSW - uEyeP;
vec3 scC = vec3(dot(scD, uRight), dot(scD, uUp), dot(scD, uAxis));
float scZ = max(scC.z, 1e-3);
vec2 scUv = vec2(0.5 + scC.x / (scZ * uTan.x) * 0.5, 0.5 - scC.y / (scZ * uTan.y) * 0.5);
float scIn = step(1e-3, scC.z) * smoothstep(0.0, 0.003, min(min(scUv.x, 1.0 - scUv.x), min(scUv.y, 1.0 - scUv.y)));
vec2 scT = vec2(clamp(scUv.x, 0.0, 1.0), 1.0 - clamp(scUv.y, 0.0, 1.0));
float scDm = texture2D(uDepth, scT).r;
float scE = uEps.x + uEps.y * scZ;
float scVis = 1.0 - smoothstep(scE, 3.0 * scE, scZ - scDm);
vec3 scToEye = normalize(uEyeP - vSW);
// smooth interpolated normal: triangle derivatives zigzag along source-projection edges
vec3 scFn = normalize(vSN);
float scFace = smoothstep(0.0, 0.45, dot(scFn, scToEye));
// the canvas is abandoned earlier on approach: fully baked by ~2.4 m, starting at ~4 m
float scNear = 1.0 - smoothstep(2.4, 4.0, length(cameraPosition - vSW));
float scOff = max(smoothstep(0.0004, 0.008, 1.0 - dot(normalize(cameraPosition - vSW), scToEye)), scNear);
float scOwn = smoothstep(0.3, 0.9, vOwn);
float scAng = 1.0 - dot(normalize(cameraPosition - vSW), scToEye);
// well off the painter's line the canvas would smear across the form: its colours are baked into the surface instead
float scFar = 1.0 - smoothstep(0.035, 0.13, scAng);
// baked chest and skull masks (aProj = 1 + mask): the source projection fades off there as the visitor moves, kept at the starting view
float scMk = clamp(vProj - 1.0, 0.0, 1.0);
float scFront = uCanvasOn * scIn * scVis * clamp(vProj, 0.0, 1.0) * mix(1.0, scFace * scOwn * scFar, scOff) * (1.0 - scMk * scOff);
vec3 scPaint = texture2D(uOrig, scT).rgb;
// brush grain on the baked colour: soft strokes in world space
float scG = scNoise(vSW * vec3(9.0, 23.0, 9.0)) * 0.6 + scNoise(vSW * 41.0) * 0.4;
vec3 scBaked = diffuseColor.rgb * (0.9 + 0.2 * scG);
diffuseColor.rgb = mix(scBaked, scPaint, scFront);
`;
const FRAG_OUT = /* glsl */ `
float scLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(scPaint, vec3(0.333))), 0.35, 1.3);
outgoingLight = mix(outgoingLight, scPaint * mix(1.0, scLit, 0.3 * scOff), scFront * mix(1.0, 0.85, scOff));
`;

/* ------------------------------------------------------------------ the canvas on sculpts */

export interface RegionPaint {
  /** base colour (the region's own paint off the canvas; also the fallback) */
  color: string;
  /** never sample the canvas into this region (eyes, hoof soles, hidden linings) */
  fixed?: boolean;
  /** how far (0..1) the region's baked colour leans to `color` rather than the canvas samples */
  lean?: number;
  /** never project the canvas on this region (default false) */
  noProject?: boolean;
}

export interface SculptSpec {
  name: string;
  field: Field;
  /** grid spacing, metres */
  h: number;
  regions: Record<number, RegionPaint>;
  /** the outlines whose canvas pixels belong to this figure */
  own?: Outline | null;
  /** forward depth of the figure's painted plane: where traced outlines overlap the nearest owns the paint */
  depth?: number;
  parent?: THREE.Object3D;
  /** keep crease darkening light (0) or strong (1) */
  ao?: number;
  /** re-assigns a vertex's region from its world position (hooves by height, soles...) */
  regionOf?: (p: THREE.Vector3, region: number) => number;
}

/** First point where the painter's ray through (u, v) enters the field's body, searching forward depths near..far. */
export function surfaceOnRay(f: Field, view: PainterView, u: number, v: number, near: number, far: number): THREE.Vector3 | null {
  let prev = view.at(u, v, near);
  if (f.body(prev.x, prev.y, prev.z) < 0) return prev;
  for (let d = near + 0.01; d <= far; d += 0.01) {
    const p = view.at(u, v, d);
    if (f.body(p.x, p.y, p.z) < 0) {
      let lo = d - 0.01;
      let hi = d;
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        const q = view.at(u, v, m);
        if (f.body(q.x, q.y, q.z) < 0) hi = m;
        else lo = m;
      }
      return view.at(u, v, hi);
    }
    prev = p;
  }
  return null;
}

interface Rec {
  mesh: THREE.Mesh;
  spec: SculptSpec;
  region: Uint8Array;
  ao: Float32Array;
}

export class Canvas {
  readonly a: AtelierContext;
  readonly view: PainterView;
  readonly material: THREE.MeshStandardMaterial;
  private readonly recs: Rec[] = [];
  private readonly occluders: THREE.Object3D[] = [];
  private readonly uniforms: Record<string, THREE.IUniform>;
  private readonly mw: number;
  private readonly mh: number;
  private depth: Float32Array;
  private readonly px: Uint8ClampedArray;
  private readonly pw: number;
  private readonly ph: number;

  constructor(a: AtelierContext, mapW = 1280) {
    this.a = a;
    this.view = new PainterView(a);
    this.mw = mapW;
    this.mh = Math.round(mapW / a.size.aspect);
    this.depth = new Float32Array(this.mw * this.mh).fill(1e5);
    const tex = new THREE.DataTexture(this.depth, this.mw, this.mh, THREE.RedFormat, THREE.FloatType);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = false;
    tex.needsUpdate = true;
    const v = this.view;
    this.uniforms = {
      uOrig: { value: a.original },
      uDepth: { value: tex },
      uEyeP: { value: v.eye.clone() },
      uAxis: { value: v.axis.clone() },
      uRight: { value: v.right.clone() },
      uUp: { value: v.up.clone() },
      uTan: { value: new THREE.Vector2(v.tanH, v.tanV) },
      uEps: { value: new THREE.Vector2(0.03, 0.0035) },
      uCanvasOn: { value: 1 },
    };
    // review hook: switch the canvas off to judge the forms and their baked paint alone
    a.scene.userData.sculptCanvas = this.uniforms;
    const m = a.material('#ffffff');
    m.vertexColors = true;
    m.roughness = 0.86;
    m.fog = false;
    const U = this.uniforms;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, U);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + VERT_HEAD).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERT_BODY);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_COLOR)
        .replace('#include <opaque_fragment>', FRAG_OUT + '\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'sculpt-canvas';
    this.material = m;
    // a small copy of the canvas for sampling colours on the CPU
    const img = a.original.image as HTMLImageElement;
    this.pw = Math.min(1100, a.size.width);
    this.ph = Math.round(this.pw / a.size.aspect);
    this.px = pixels(img, this.pw, this.ph);
  }

  /** meshes a sculpt now (its paint is settled in finish) */
  /** milliseconds spent meshing, for the load report */
  meshMs = 0;

  sculpt(spec: SculptSpec): THREE.Mesh {
    const tm = performance.now();
    const { geo, region, ao } = spec.field.mesh(spec.h);
    this.meshMs += performance.now() - tm;
    const n = geo.getAttribute('position').count;
    if (spec.regionOf) {
      const pa = geo.getAttribute('position') as THREE.BufferAttribute;
      const p = new THREE.Vector3();
      for (let i = 0; i < n; i++) region[i] = spec.regionOf(p.fromBufferAttribute(pa, i), region[i]);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.5), 3));
    geo.setAttribute('aOwn', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setAttribute('aProj', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = spec.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    (spec.parent ?? this.a.scene).add(mesh);
    this.recs.push({ mesh, spec, region, ao });
    return mesh;
  }

  /** something else painted (a relief, a kit part) that hides sculpts from the painter */
  occluder(o: THREE.Object3D): void {
    this.occluders.push(o);
  }

  /** depth map from the painter's eye, then every sculpt's colours */
  finish(): void {
    const t0 = performance.now();
    this.a.scene.updateMatrixWorld(true);
    this.depth.fill(1e5);
    let tris = 0;
    for (const r of this.recs) {
      this.raster(r.mesh);
      tris += (r.mesh.geometry.getIndex()?.count ?? 0) / 3;
    }
    const t1 = performance.now();
    for (const o of this.occluders)
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && m.visible) this.raster(m);
      });
    (this.uniforms.uDepth.value as THREE.DataTexture).needsUpdate = true;
    this.owners();
    const t2 = performance.now();
    for (const [i, r] of this.recs.entries()) this.bake(r, i);
    console.debug(`sculpt canvas: ${this.recs.length} sculpts, ${tris} triangles; meshed ${this.meshMs.toFixed(0)} ms, depth ${(t1 - t0).toFixed(0)}, owners ${(t2 - t1).toFixed(0)}, bake ${(performance.now() - t2).toFixed(0)} ms`);
  }

  /** depth seen by the painter at image point (u, v) (camera z) */
  depthAt(u: number, v: number): number {
    const x = Math.min(this.mw - 1, Math.max(0, Math.floor(u * this.mw)));
    const y = Math.min(this.mh - 1, Math.max(0, Math.floor((1 - v) * this.mh)));
    return this.depth[y * this.mw + x];
  }

  private owner: Int16Array | null = null;

  /** which figure's traced outline is frontmost at each map pixel */
  private owners(): void {
    const mw = this.mw;
    const mh = this.mh;
    const own = new Int16Array(mw * mh).fill(-1);
    const best = new Float32Array(mw * mh).fill(Infinity);
    for (const [i, r] of this.recs.entries()) {
      const o = r.spec.own;
      if (!o) continue;
      const dep = r.spec.depth ?? 0;
      let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
      for (const ring of o.rings)
        for (const [u, v] of ring) {
          u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
        }
      const x0 = Math.max(0, Math.floor(u0 * mw) - 1);
      const x1 = Math.min(mw - 1, Math.ceil(u1 * mw) + 1);
      const y0 = Math.max(0, Math.floor((1 - v1) * mh) - 1);
      const y1 = Math.min(mh - 1, Math.ceil((1 - v0) * mh) + 1);
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const k = y * mw + x;
          if (dep >= best[k]) continue;
          if (o.dist((x + 0.5) / mw, 1 - (y + 0.5) / mh) > 0.5) continue;
          best[k] = dep;
          own[k] = i;
        }
    }
    this.owner = own;
  }

  /** 1 where figure i owns the canvas around (u, v), soft over a pixel or two */
  private owns(i: number, u: number, v: number): number {
    if (!this.owner) return 0;
    const mw = this.mw;
    const mh = this.mh;
    const cx = Math.floor(u * mw);
    const cy = Math.floor((1 - v) * mh);
    let n = 0;
    let k = 0;
    for (let y = cy - 1; y <= cy + 1; y++)
      for (let x = cx - 1; x <= cx + 1; x++) {
        if (x < 0 || y < 0 || x >= mw || y >= mh) continue;
        n++;
        if (this.owner[y * mw + x] === i) k++;
      }
    return n ? k / n : 0;
  }

  private raster(m: THREE.Mesh): void {
    const g = m.geometry;
    const pa = g.getAttribute('position') as THREE.BufferAttribute;
    if (!pa) return;
    const mw = this.mw;
    const mh = this.mh;
    const n = pa.count;
    const sx = new Float32Array(n);
    const sy = new Float32Array(n);
    const sz = new Float32Array(n);
    const p = new THREE.Vector3();
    const v = this.view;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld);
      const [u, vv, z] = v.uvz(p.x, p.y, p.z);
      sx[i] = u * mw;
      sy[i] = (1 - vv) * mh;
      sz[i] = z;
    }
    const idx = g.getIndex();
    const tri = idx ? idx.count / 3 : n / 3;
    const D = this.depth;
    for (let t = 0; t < tri; t++) {
      const i0 = idx ? idx.getX(t * 3) : t * 3;
      const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      if (sz[i0] < 0.2 || sz[i1] < 0.2 || sz[i2] < 0.2) continue;
      const x0 = sx[i0], y0 = sy[i0], x1 = sx[i1], y1 = sy[i1], x2 = sx[i2], y2 = sy[i2];
      const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
      const maxX = Math.min(mw - 1, Math.ceil(Math.max(x0, x1, x2)));
      const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
      const maxY = Math.min(mh - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (minX > maxX || minY > maxY) continue;
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(area) < 1e-9) continue;
      const iz0 = 1 / sz[i0], iz1 = 1 / sz[i1], iz2 = 1 / sz[i2];
      for (let y = minY; y <= maxY; y++) {
        const py = y + 0.5;
        for (let x = minX; x <= maxX; x++) {
          const pxx = x + 0.5;
          const w0 = ((x1 - pxx) * (y2 - py) - (x2 - pxx) * (y1 - py)) / area;
          const w1 = ((x2 - pxx) * (y0 - py) - (x0 - pxx) * (y2 - py)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
          const z = 1 / (w0 * iz0 + w1 * iz1 + w2 * iz2);
          const k = y * mw + x;
          if (z < D[k]) D[k] = z;
        }
      }
    }
  }

  private sample(u: number, v: number, r: number): [number, number, number] {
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
    if (!n) return [0.5, 0.5, 0.5];
    const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));
    return [lin(R / n / 255), lin(G / n / 255), lin(B / n / 255)];
  }

  private bake(r: Rec, ri: number): void {
    const g = r.mesh.geometry;
    const pa = g.getAttribute('position') as THREE.BufferAttribute;
    const na = g.getAttribute('normal') as THREE.BufferAttribute;
    const col = g.getAttribute('color') as THREE.BufferAttribute;
    const own = g.getAttribute('aOwn') as THREE.BufferAttribute;
    const proj = g.getAttribute('aProj') as THREE.BufferAttribute;
    const n = pa.count;
    const v = this.view;
    const M = r.mesh.matrixWorld;
    const N3 = new THREE.Matrix3().getNormalMatrix(M);
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const known = new Uint8Array(n);
    const rgb = new Float32Array(n * 3);
    // white-rearing only: a pearl-grey chest and a warm dark skull behind the muzzle, feathered, past depth 9.70 so the real head stays clear
    const white = r.spec.name === 'white-rearing:sculpt';
    const mask = new Float32Array(n);
    const tone = new Uint8Array(n);
    const sm = (a: number, b: number, t: number): number => {
      const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    const fract = (x: number): number => x - Math.floor(x);
    const grain = new Float32Array(n);
    const PEARL = new THREE.Color(0.9, 0.84, 0.72), WARM = new THREE.Color(0.36, 0.25, 0.16);
    const regs = r.spec.regions;
    const base = new Map<number, THREE.Color>();
    for (const [k, rp] of Object.entries(regs)) base.set(Number(k), new THREE.Color(rp.color));
    const sum = new Map<number, [number, number, number, number]>();
    const W = v.W;
    const rad = Math.max(1, Math.round((2.5 * this.pw) / W));
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pa, i).applyMatrix4(M);
      q.fromBufferAttribute(na, i).applyMatrix3(N3).normalize();
      const [u, vv, z] = v.uvz(p.x, p.y, p.z);
      if (white) {
        const dk = sm(9.695, 9.733, z);
        // an oval falloff: full inside the inner ellipse, fading smoothly out to the outer one, with a little irregular jitter
        const ex = (u - 0.498) / 0.019, ey = (vv - 0.477) / 0.021;
        const jig = 1 + 0.08 * (fract(Math.sin(u * 431.7 + vv * 267.1) * 43758.5453) - 0.5);
        const chest = 1 - sm(1.0, 2.6, Math.hypot(ex, ey) * jig);
        const mane = sm(0.446, 0.46, u) * (1 - sm(0.508, 0.522, u)) * (1 - sm(0.376, 0.39, vv));
        mask[i] = dk * Math.max(chest, mane);
        tone[i] = mane > chest ? 1 : 0;
        // irregular coat grain, a few percent either way
        grain[i] = 1 + 0.05 * (fract(Math.sin(p.x * 613.1 + p.y * 287.7 + p.z * 91.3) * 43758.5453) - 0.5);
      }
      const reg = r.region[i];
      const rp = regs[reg];
      const ownK = r.spec.own ? this.owns(ri, u, vv) : 0;
      own.setX(i, ownK);
      if (rp?.noProject) proj.setX(i, 0);
      if (!rp || rp.fixed || !r.spec.own) continue;
      if (u < 0.002 || u > 0.998 || vv < 0.002 || vv > 0.998 || z < 0.2) continue;
      const ex0 = v.eye.x - p.x;
      const ey0 = v.eye.y - p.y;
      const ez0 = v.eye.z - p.z;
      if ((q.x * ex0 + q.y * ey0 + q.z * ez0) / Math.hypot(ex0, ey0, ez0) < 0.12) continue;
      if (ownK < 0.99) continue;
      const seen = this.depthAt(u, vv);
      if (z > seen + 0.03 + 0.0035 * z) continue;
      const s = this.sample(u, vv, rad);
      rgb[i * 3] = s[0];
      rgb[i * 3 + 1] = s[1];
      rgb[i * 3 + 2] = s[2];
      known[i] = 1;
      const acc = sum.get(reg) ?? [0, 0, 0, 0];
      acc[0] += s[0];
      acc[1] += s[1];
      acc[2] += s[2];
      acc[3]++;
      sum.set(reg, acc);
    }
    // region means: the canvas samples, leaning toward the region's own colour as asked
    const mean = new Map<number, THREE.Color>();
    for (const [k, rp] of Object.entries(regs)) {
      const reg = Number(k);
      const b = base.get(reg)!;
      const acc = sum.get(reg);
      if (!acc || acc[3] < 6 || rp.fixed) {
        mean.set(reg, b.clone());
        continue;
      }
      const m = new THREE.Color(acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3]);
      mean.set(reg, m.lerp(b, rp.lean ?? 0.25));
    }
    // geodesic spread of the samples over the surface, within each region
    const idx = g.getIndex()!;
    const deg = new Int32Array(n + 1);
    const ix = idx.array as ArrayLike<number>;
    for (let t = 0; t < idx.count; t++) deg[ix[t] + 1] += 2;
    for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
    const nb = new Int32Array(deg[n]);
    const fill = deg.slice(0, n);
    for (let t = 0; t < idx.count; t += 3) {
      const a0 = ix[t];
      const a1 = ix[t + 1];
      const a2 = ix[t + 2];
      nb[fill[a0]++] = a1;
      nb[fill[a0]++] = a2;
      nb[fill[a1]++] = a0;
      nb[fill[a1]++] = a2;
      nb[fill[a2]++] = a0;
      nb[fill[a2]++] = a1;
    }
    const dist = new Float32Array(n).fill(Infinity);
    const src = new Int32Array(n).fill(-1);
    // bucketed Dijkstra (Dial) on edge lengths quantised to millimetres
    const buckets: number[][] = [];
    for (let i = 0; i < n; i++)
      if (known[i]) {
        dist[i] = 0;
        src[i] = i;
        (buckets[0] ??= []).push(i);
      }
    const P = pa.array as Float32Array;
    for (let b = 0; b < buckets.length; b++) {
      const list = buckets[b];
      if (!list) continue;
      for (const i of list) {
        if (Math.round(dist[i] * 200) !== b) continue;
        for (let e = deg[i]; e < deg[i + 1]; e++) {
          const j = nb[e];
          const ex = P[i * 3] - P[j * 3];
          const ey = P[i * 3 + 1] - P[j * 3 + 1];
          const ez = P[i * 3 + 2] - P[j * 3 + 2];
          const cross = r.region[j] !== r.region[src[i]] ? 0.25 : 0;
          const d = dist[i] + Math.sqrt(ex * ex + ey * ey + ez * ez) + cross;
          if (d < dist[j]) {
            dist[j] = d;
            src[j] = src[i];
            const bk = Math.round(d * 200);
            if (bk < 800) (buckets[bk] ??= []).push(j);
          }
        }
      }
    }
    const strength = r.spec.ao ?? 0.6;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const reg = r.region[i];
      const rp = regs[reg];
      const m = mean.get(reg) ?? new THREE.Color(0.5, 0.5, 0.5);
      if (rp?.fixed) c.copy(base.get(reg)!);
      else if (known[i]) c.setRGB(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]).lerp(m, (rp?.lean ?? 0.25) * 0.5);
      else if (src[i] >= 0 && r.region[src[i]] === reg) {
        const s = src[i];
        c.setRGB(rgb[s * 3], rgb[s * 3 + 1], rgb[s * 3 + 2]);
        const w = Math.min(1, dist[i] / 0.35);
        c.lerp(m, 0.3 + 0.6 * w);
      } else c.copy(m);
      if (white && mask[i] > 0) {
        // shaded by the surface normal and AO, so no hard edge; the source projection fades off here when the visitor moves
        q.fromBufferAttribute(na, i).applyMatrix3(N3).normalize();
        const lit = 0.8 + 0.2 * (0.5 + 0.5 * q.y) - 0.15 * (1 - r.ao[i]);
        c.lerp(tone[i] ? WARM : PEARL, mask[i]).multiplyScalar(lit * grain[i]);
        proj.setX(i, 1 + mask[i]);
      }
      const k = 1 - strength * (1 - r.ao[i]) * 0.6;
      col.setXYZ(i, c.r * k, c.g * k, c.b * k);
    }
    col.needsUpdate = true;
    own.needsUpdate = true;
    proj.needsUpdate = true;
  }
}

function pixels(img: HTMLImageElement, w: number, h: number): Uint8ClampedArray {
  if (typeof document === 'undefined' || !img) return new Uint8ClampedArray(w * h * 4).fill(128);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return new Uint8ClampedArray(w * h * 4).fill(128);
  g.drawImage(img, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

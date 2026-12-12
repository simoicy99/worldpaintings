import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import { CAM, DEG } from './plan';

export type UV = [number, number];
export type V3 = [number, number, number];
export type Rect = [number, number, number, number];

/** A clean rectangle of the canvas used as the paint of a material, and the metres one copy spans. */
export interface Fill {
  rect: Rect;
  w: number;
  h: number;
  tint?: V3;
}

/* ------------------------------------------------------------------ implicit solids */

/** Negative inside. Only the sign and rough magnitude are used. */
export type Sdf = (x: number, y: number, z: number) => number;

/** Ellipsoid; `yaw` turns its local x axis from +x toward +z. */
export function ball(c: V3, r: V3, yaw = 0): Sdf {
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  const m = Math.min(r[0], r[1], r[2]);
  return (x, y, z) => {
    const dx = x - c[0];
    const dy = y - c[1];
    const dz = z - c[2];
    const lx = dx * cs + dz * sn;
    const lz = -dx * sn + dz * cs;
    return (Math.hypot(lx / r[0], dy / r[1], lz / r[2]) - 1) * m;
  };
}

/** Round-ended tapered limb from a to b. */
export function rod(a: V3, b: V3, ra: number, rb: number): Sdf {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const l2 = Math.max(1e-9, bx * bx + by * by + bz * bz);
  return (x, y, z) => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const t = Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l2));
    return Math.hypot(px - bx * t, py - by * t, pz - bz * t) - (ra + (rb - ra) * t);
  };
}

/** Union with a blend radius k (0 = hard). */
export function join(k: number, ...s: Sdf[]): Sdf {
  return (x, y, z) => {
    let d = s[0](x, y, z);
    for (let i = 1; i < s.length; i++) {
      const e = s[i](x, y, z);
      if (k <= 0) d = Math.min(d, e);
      else {
        const h = Math.max(0, k - Math.abs(d - e)) / k;
        d = Math.min(d, e) - h * h * k * 0.25;
      }
    }
    return d;
  };
}

export const above = (s: Sdf, y0: number): Sdf => (x, y, z) => Math.max(s(x, y, z), y0 - y);

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise in 0..1. */
export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  let fx = x - ix;
  let fy = y - iy;
  let fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx), fy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx), fy),
    fz,
  );
}

/** Roughens a solid: lumps of size `scale` metres and depth `amp` metres. */
export const rough = (s: Sdf, amp: number, scale: number): Sdf => (x, y, z) =>
  s(x, y, z) - amp * (noise3(x / scale, y / scale, z / scale) + 0.5 * noise3((2.3 * x) / scale + 7, (2.3 * y) / scale, (2.3 * z) / scale) - 0.75);

/** Deterministic random numbers from a string. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let s = h >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ geometry builders */

const UP = new THREE.Vector3(0, 1, 0);

export interface SweepOptions {
  radial?: number;
  /** spacing of rings along the path, metres */
  step?: number;
  closed?: boolean;
  caps?: boolean;
  /** cross-section scale along the two frame axes */
  flat?: [number, number];
}

/**
 * Tube along a smooth curve through `path`; `radius(t, s)` takes the 0..1
 * position and the distance in metres, so cane wrapping and tapers are modelled.
 */
export function sweep(path: THREE.Vector3[], radius: number | ((t: number, s: number) => number), o: SweepOptions = {}): THREE.BufferGeometry {
  const radial = o.radial ?? 8;
  const closed = o.closed ?? false;
  const curve = new THREE.CatmullRomCurve3(path, closed, 'centripetal');
  const len = curve.getLength();
  const n = Math.max(2, Math.ceil(len / (o.step ?? 0.012)));
  const pts = curve.getSpacedPoints(n);
  const rings = closed ? n : n + 1;
  const rf = typeof radius === 'number' ? () => radius : radius;
  const pos: number[] = [];
  const idx: number[] = [];
  const tan = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const bin = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const q = new THREE.Quaternion();
  for (let i = 0; i < rings; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    if (closed) tan.copy(pts[(i + 1) % n]).sub(pts[(i - 1 + n) % n]).normalize();
    else tan.copy(b).sub(a).normalize();
    if (i === 0) {
      nrm.copy(Math.abs(tan.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).cross(tan).normalize();
    } else {
      q.setFromUnitVectors(prev, tan);
      nrm.applyQuaternion(q).normalize();
    }
    prev.copy(tan);
    bin.crossVectors(tan, nrm).normalize();
    const r = rf(i / (rings - 1), (i / n) * len);
    const fa = o.flat?.[0] ?? 1;
    const fb = o.flat?.[1] ?? 1;
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const ca = Math.cos(ang) * r * fa;
      const sa = Math.sin(ang) * r * fb;
      pos.push(pts[i].x + nrm.x * ca + bin.x * sa, pts[i].y + nrm.y * ca + bin.y * sa, pts[i].z + nrm.z * ca + bin.z * sa);
    }
  }
  const segs = closed ? rings : rings - 1;
  for (let i = 0; i < segs; i++) {
    const i1 = (i + 1) % rings;
    for (let k = 0; k < radial; k++) {
      const k1 = (k + 1) % radial;
      const a = i * radial + k;
      const b = i * radial + k1;
      const c = i1 * radial + k;
      const d = i1 * radial + k1;
      idx.push(a, c, b, b, c, d);
    }
  }
  if (!closed && o.caps !== false) {
    for (const end of [0, rings - 1]) {
      const centre = pos.length / 3;
      pos.push(pts[end].x, pts[end].y, pts[end].z);
      for (let k = 0; k < radial; k++) {
        const a = end * radial + k;
        const b = end * radial + ((k + 1) % radial);
        if (end === 0) idx.push(centre, a, b);
        else idx.push(centre, b, a);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Lumpy ellipsoid: a subdivided icosahedron pushed in and out by noise. */
export function lump(c: V3, r: V3, o: { detail?: number; amp?: number; scale?: number; seed?: number; yaw?: number } = {}): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(1, o.detail ?? 2);
  ico.deleteAttribute('uv');
  ico.deleteAttribute('normal');
  const g = mergeVertices(ico, 1e-4);
  ico.dispose();
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const amp = o.amp ?? 0.18;
  const sc = o.scale ?? 0.6;
  const seed = o.seed ?? 0;
  const cs = Math.cos(o.yaw ?? 0);
  const sn = Math.sin(o.yaw ?? 0);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = 1 + amp * (noise3(x / sc + seed, y / sc + seed * 1.7, z / sc - seed) * 2 - 1);
    const lx = x * k * r[0];
    const lz = z * k * r[2];
    p.setXYZ(i, c[0] + lx * cs - lz * sn, c[1] + y * k * r[1], c[2] + lx * sn + lz * cs);
  }
  g.computeVertexNormals();
  return g;
}

/** Smooth ellipsoid. */
export function orb(c: V3, r: V3, yaw = 0, seg = 16): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.7)));
  g.scale(r[0], r[1], r[2]);
  if (yaw) g.rotateY(-yaw);
  g.translate(c[0], c[1], c[2]);
  g.deleteAttribute('uv');
  return g;
}

/** Box with its own centre, size and yaw. */
export function slab(c: V3, size: V3, yaw = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  if (yaw) g.rotateY(-yaw);
  g.translate(c[0], c[1], c[2]);
  g.deleteAttribute('uv');
  return g;
}

/** Geometry from a parametric surface p(s, t), s and t in 0..1; optionally a slab `thick` metres deep. */
export function sheet(p: (s: number, t: number, out: THREE.Vector3) => void, ns: number, nt: number, thick = 0): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const v = new THREE.Vector3();
  for (let j = 0; j <= nt; j++) {
    for (let i = 0; i <= ns; i++) {
      p(i / ns, j / nt, v);
      pos.push(v.x, v.y, v.z);
    }
  }
  const w = ns + 1;
  for (let j = 0; j < nt; j++) {
    for (let i = 0; i < ns; i++) {
      const a = j * w + i;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (thick <= 0) return g;
  // second skin pushed along the normals, and a wall round the border
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  const n = pos.length / 3;
  for (let i = 0; i < n; i++) pos.push(pos[i * 3] - nrm.getX(i) * thick, pos[i * 3 + 1] - nrm.getY(i) * thick, pos[i * 3 + 2] - nrm.getZ(i) * thick);
  const m = idx.length;
  for (let i = 0; i < m; i += 3) idx.push(n + idx[i], n + idx[i + 2], n + idx[i + 1]);
  const wall = (a: number, b: number) => idx.push(a, n + a, b, b, n + a, n + b);
  for (let i = 0; i < ns; i++) {
    wall(i + 1, i);
    wall(nt * w + i, nt * w + i + 1);
  }
  for (let j = 0; j < nt; j++) {
    wall(j * w, (j + 1) * w);
    wall((j + 1) * w + ns, j * w + ns);
  }
  const g2 = new THREE.BufferGeometry();
  g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g2.setIndex(idx);
  g2.computeVertexNormals();
  return g2;
}

/** Merges geometries that carry positions (and normals). */
export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = parts.map((g) => {
    const h = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(h.attributes)) if (k !== 'position' && k !== 'normal') h.deleteAttribute(k);
    if (!h.getAttribute('normal')) h.computeVertexNormals();
    return h;
  });
  return mergeGeometries(clean, false) ?? new THREE.BufferGeometry();
}

/* ------------------------------------------------------------------ the studio */

export interface MeshOptions {
  /** false: never carries the canvas seen from the painter, only its own fill paint */
  project?: boolean;
  /** the canvas is used only where the painter saw it inside one of these contours */
  within?: UV[][];
  /** darkest shade on faces turned from the light (0..1) */
  shade?: number;
  cast?: boolean;
  /** least cosine between a face and the painter's ray for the face to carry the canvas (default 0.2) */
  graze?: number;
}

export interface PieceOptions extends MeshOptions {
  name: string;
  /** closed contour traced on the canvas (u, v), top-left origin */
  outline: UV[];
  /** the body under the contour, in world coordinates */
  solid: Sdf;
  /** forward depths between which the body lies */
  z: [number, number];
  fill: Fill;
  /** width of the rounded rim, in image widths */
  round?: number;
  /** least thickness, metres */
  min?: number;
  /** mesh cell in image widths */
  cell?: number;
  /** outside the frame the body ends where the solid ends */
  trim?: boolean;
  parent?: THREE.Object3D;
  erase?: boolean;
  /** forward depth taken where a ray inside the contour misses the solid (default: its closest approach) */
  rest?: number;
  /** how far the contour is let out, in image widths */
  grow?: number;
}

export interface Built {
  mesh: THREE.Mesh;
  /** world point of the front surface the painter saw at (u, v) */
  at(u: number, v: number): THREE.Vector3;
}

/** Soft paint for a modelled closed volume (see Studio.soft). */
export interface SoftOptions {
  /** which material a point of the volume is (index into `fills`) */
  label: (x: number, y: number, z: number) => number;
  /** each material's paint where no painted neighbour is near: the mean of its canvas rectangle */
  fills: Fill[];
  /** the canvas is laid only where the painter's ray lands inside these traced contours */
  inside?: (u: number, v: number) => boolean;
  /** whether the canvas at (u, v) is a fair sample of material `label`, to be carried round the form */
  source?: (label: number, u: number, v: number) => boolean;
  /** canvas rectangle whose strokes texture the unseen paint, the metres one copy spans, and how strongly */
  brush: { rect: Rect; size: number; strength: number };
  /** darkest shade on faces turned from the light (0..1) */
  shade?: number;
  cast?: boolean;
  /** how far (metres) painted colour is carried round a form */
  reach?: number;
}

interface Item {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  fill: Fill;
  o: MeshOptions;
  seed: number;
  soft?: SoftOptions;
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const toLinear = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/**
 * Canvas where the painter saw the surface, the neighbouring painted colour
 * carried round where he did not, blended by the per-vertex weight in
 * `paint.a`; the carried colour is textured by the luminance of a patch of
 * the canvas's own strokes, laid triplanar in world space.
 */
function softMaterial(map: THREE.Texture, brush: SoftOptions['brush'], invMean: number): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map, side: THREE.FrontSide, toneMapped: false });
  m.name = 'seashore:soft-paint';
  const [r0, r1, r2, r3] = brush.rect;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRect = { value: new THREE.Vector4(r0, r1, r2, r3) };
    sh.uniforms.uSize = { value: brush.size };
    sh.uniforms.uStrength = { value: brush.strength };
    sh.uniforms.uInvMean = { value: invMean };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 paint;\nvarying vec4 vPaint;\nvarying vec3 vWPos;\nvarying vec3 vWNrm;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvPaint = paint;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;\nvWNrm = normalize(mat3(modelMatrix) * normal);',
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <map_pars_fragment>',
        `#include <map_pars_fragment>
varying vec4 vPaint;
varying vec3 vWPos;
varying vec3 vWNrm;
uniform vec4 uRect;
uniform float uSize;
uniform float uStrength;
uniform float uInvMean;
float brushAt(vec2 st) {
  vec2 f = abs(fract(st / uSize * 0.5) * 2.0 - 1.0);
  vec2 uv = mix(uRect.xy, uRect.zw, f);
  return dot(texture2D(map, vec2(uv.x, 1.0 - uv.y)).rgb, vec3(0.2126, 0.7152, 0.0722)) * uInvMean;
}`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 canvasPaint = texture2D(map, vMapUv).rgb;
vec3 an = pow(abs(normalize(vWNrm)), vec3(4.0));
an /= (an.x + an.y + an.z + 1e-5);
float stroke = an.x * brushAt(vWPos.zy + vec2(0.37, 0.11)) + an.y * brushAt(vWPos.xz + vec2(0.13, 0.61)) + an.z * brushAt(vWPos.xy);
vec3 carried = vPaint.rgb * clamp(mix(1.0, stroke, uStrength), 0.55, 1.45);
diffuseColor.rgb = mix(carried, canvasPaint, vPaint.a);`,
      );
  };
  m.customProgramCacheKey = () => `seashore-soft:${brush.rect.join(',')}:${brush.size}:${brush.strength}:${invMean.toFixed(4)}`;
  return m;
}

type P2 = [number, number];

function insideRing(o: ReadonlyArray<Readonly<UV>>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i];
    const [xj, yj] = o[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function clipCell(poly: P2[], x0: number, y0: number, x1: number, y1: number): P2[] {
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
  let p = cut(poly, 0, x0, false);
  if (p.length) p = cut(p, 0, x1, true);
  if (p.length) p = cut(p, 1, y0, false);
  if (p.length) p = cut(p, 1, y1, true);
  return p;
}

const outOfFrame = (u: number, v: number) => u <= 0.0005 || u >= 0.9995 || v <= 0.0005 || v >= 0.9995;

const paints = new WeakMap<THREE.Texture, THREE.MeshBasicMaterial>();

/**
 * Builds the world's own volumes and paints them with the canvas.
 *
 * Every face the painter saw carries the canvas exactly as the painter saw it;
 * every other face (sides, backs, parts another object hid) carries a clean
 * sample of the same material's paint laid in world space and shaded by the
 * key light. Which faces the painter saw is settled once, at the end, with a
 * depth image of everything built, taken from the painter's eye.
 */
export class Studio {
  private readonly items: Item[] = [];
  private readonly light: THREE.Vector3;
  private readonly sinP = Math.sin(CAM.pitch * DEG);
  private readonly cosP = Math.cos(CAM.pitch * DEG);
  private readonly tanH: number;
  readonly material: THREE.MeshBasicMaterial;

  constructor(
    readonly a: AtelierContext,
    light: V3,
  ) {
    this.light = new THREE.Vector3(...light).normalize();
    this.tanH = Math.tan((CAM.fov * DEG) / 2) * a.size.aspect;
    let m = paints.get(a.original);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ map: a.original, vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
      m.name = 'seashore:paint';
      paints.set(a.original, m);
    }
    this.material = m;
  }

  /** forward distance along the painter's optical axis */
  camZ(p: THREE.Vector3): number {
    return (p.y - this.a.eye.y) * this.sinP - (p.z - this.a.eye.z) * this.cosP;
  }

  /** Point where the painter's ray through (u, v) meets the plane through `p` with normal `n`. */
  onPlane(u: number, v: number, p: THREE.Vector3, n: THREE.Vector3): THREE.Vector3 {
    const e = this.a.eye;
    const d = this.a.pixel(u, v, 1).sub(e);
    const k = (p.x - e.x) * n.x + (p.y - e.y) * n.y + (p.z - e.z) * n.z;
    return d.multiplyScalar(k / (d.x * n.x + d.y * n.y + d.z * n.z)).add(e);
  }

  /** Adds a mesh whose paint is settled by finish(). Geometry is in the parent's coordinates. */
  mesh(name: string, geo: THREE.BufferGeometry, fill: Fill, parent: THREE.Object3D, o: MeshOptions = {}): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.name = name;
    mesh.castShadow = o.cast ?? true;
    parent.add(mesh);
    let seed = 0;
    for (let i = 0; i < name.length; i++) seed = (seed * 31 + name.charCodeAt(i)) % 9973;
    this.items.push({ mesh, geo, fill, o, seed });
    return mesh;
  }

  private pixels: { data: Uint8ClampedArray; w: number; h: number } | null = null;

  /** Linear RGB of the canvas around (u, v), averaged over about 1/150 of its width. */
  canvasAt(u: number, v: number, out: V3 = [0, 0, 0]): V3 {
    if (!this.pixels) {
      const img = this.a.original.image as CanvasImageSource & { width: number; height: number };
      const w = 360;
      const h = Math.max(1, Math.round(w / this.a.size.aspect));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      if (g) g.drawImage(img, 0, 0, w, h);
      this.pixels = { data: g ? g.getImageData(0, 0, w, h).data : new Uint8ClampedArray(w * h * 4).fill(128), w, h };
    }
    const { data, w, h } = this.pixels;
    const x = Math.min(w - 1, Math.max(0, Math.round(u * w - 0.5)));
    const y = Math.min(h - 1, Math.max(0, Math.round(v * h - 0.5)));
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const xx = Math.min(w - 1, Math.max(0, x + dx));
        const yy = Math.min(h - 1, Math.max(0, y + dy));
        const k = (yy * w + xx) * 4;
        r += toLinear(data[k] / 255);
        g += toLinear(data[k + 1] / 255);
        b += toLinear(data[k + 2] / 255);
        n++;
      }
    }
    out[0] = r / n;
    out[1] = g / n;
    out[2] = b / n;
    return out;
  }

  /** Mean linear colour of a canvas rectangle. */
  rectMean(rect: Rect): V3 {
    const acc: V3 = [0, 0, 0];
    const c: V3 = [0, 0, 0];
    let n = 0;
    for (let j = 0; j <= 8; j++) {
      for (let i = 0; i <= 8; i++) {
        this.canvasAt(rect[0] + ((rect[2] - rect[0]) * i) / 8, rect[1] + ((rect[3] - rect[1]) * j) / 8, c);
        acc[0] += c[0];
        acc[1] += c[1];
        acc[2] += c[2];
        n++;
      }
    }
    return [acc[0] / n, acc[1] / n, acc[2] / n];
  }

  /**
   * A modelled closed volume (an indexed mesh in the parent's coordinates).
   * Where the painter saw it, it carries the canvas; elsewhere the colour
   * painted on the same material nearby is carried round the form, shaded by
   * the key light and textured with the canvas's own strokes. The two meet in
   * a soft band, never at a seam.
   */
  soft(name: string, geo: THREE.BufferGeometry, parent: THREE.Object3D, o: SoftOptions): THREE.Mesh {
    const lum = (c: V3) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const invMean = 1 / Math.max(0.02, lum(this.rectMean(o.brush.rect)));
    const mesh = new THREE.Mesh(geo, softMaterial(this.a.original, o.brush, invMean));
    mesh.name = name;
    mesh.castShadow = o.cast ?? true;
    parent.add(mesh);
    this.items.push({ mesh, geo, fill: o.fills[0], o: {}, seed: 0, soft: o });
    return mesh;
  }

  /** Paint of a soft volume: canvas weight, carried colour and canvas coordinates per vertex. */
  private paintSoft(item: Item, visible: (u: number, v: number, z: number) => boolean): void {
    const o = item.soft as SoftOptions;
    const geo = item.geo;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const pa = geo.getAttribute('position') as THREE.BufferAttribute;
    const na = geo.getAttribute('normal') as THREE.BufferAttribute;
    const index = geo.index;
    const n = pa.count;
    const m = item.mesh.matrixWorld;
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const eye = this.a.eye;
    const P = new Float32Array(n * 3);
    const N = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const w0 = new Float32Array(n);
    const lab = new Int32Array(n);
    const seenCol = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    const c: V3 = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pa, i).applyMatrix4(m);
      P.set([v.x, v.y, v.z], i * 3);
      const q = this.a.project(v);
      const z = q ? this.camZ(v) : -1;
      lab[i] = o.label(v.x, v.y, v.z);
      const ex = eye.x - v.x;
      const ey = eye.y - v.y;
      const ez = eye.z - v.z;
      const el = Math.hypot(ex, ey, ez) || 1;
      v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize();
      N.set([v.x, v.y, v.z], i * 3);
      if (!q) {
        uv[i * 2] = 0.5;
        uv[i * 2 + 1] = 0.5;
        continue;
      }
      uv[i * 2] = Math.min(0.998, Math.max(0.002, q.u));
      uv[i * 2 + 1] = 1 - Math.min(0.998, Math.max(0.002, q.v));
      const facing = (v.x * ex + v.y * ey + v.z * ez) / el;
      if (z > 0.05 && facing > 0 && (!o.inside || o.inside(q.u, q.v))) {
        // visibility averaged over a few depth-image pixels, so its edge is soft
        let vis = 0;
        for (const [du, dv] of [[0, 0], [0.002, 0], [-0.002, 0], [0, 0.002], [0, -0.002]]) vis += visible(q.u + du, q.v + dv, z) ? 0.2 : 0;
        w0[i] = smoothstep(0.16, 0.5, facing) * smoothstep(0.3, 0.9, vis);
        this.canvasAt(q.u, q.v, c);
        seenCol.set(c, i * 3);
      }
    }
    // neighbours, for a soft band between canvas and carried paint
    const nb: number[][] = Array.from({ length: n }, () => []);
    if (index) {
      for (let t = 0; t < index.count; t += 3) {
        const a0 = index.getX(t);
        const a1 = index.getX(t + 1);
        const a2 = index.getX(t + 2);
        nb[a0].push(a1, a2);
        nb[a1].push(a0, a2);
        nb[a2].push(a0, a1);
      }
    }
    let w = w0.slice();
    for (let it = 0; it < 6; it++) {
      const next = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = w[i];
        for (const j of nb[i]) s += w[j];
        next[i] = s / (1 + nb[i].length);
      }
      w = next;
    }
    // seen colours by material in a hash of cells half the carrying reach, a dozen samples kept per cell
    const reach = o.reach ?? 0.14;
    const cell = reach / 2;
    const hk = (a: number, b: number, c: number) => ((a + 4096) * 8192 + (b + 4096)) * 8192 + (c + 4096);
    const grids = new Map<number, Map<number, number[]>>();
    for (let i = 0; i < n; i++) {
      if (w0[i] < 0.5) continue;
      if (o.source && !o.source(lab[i], uv[i * 2], 1 - uv[i * 2 + 1])) continue;
      let g = grids.get(lab[i]);
      if (!g) grids.set(lab[i], (g = new Map()));
      const k = hk(Math.floor(P[i * 3] / cell), Math.floor(P[i * 3 + 1] / cell), Math.floor(P[i * 3 + 2] / cell));
      let list = g.get(k);
      if (!list) g.set(k, (list = []));
      // reservoir of 12 per cell
      if (list.length < 12) list.push(i);
      else {
        const r = Math.floor(((i * 2654435761) >>> 0) / 4294967296 * (list.length + 1));
        if (r < 12) list[r] = i;
      }
    }
    const lo = o.shade ?? 0.62;
    const L = this.light;
    const shadeOf = (i: number) => lo + (1 - lo) * Math.min(1, Math.max(0, 0.5 + 0.5 * (N[i * 3] * L.x + N[i * 3 + 1] * L.y + N[i * 3 + 2] * L.z)));
    const paint = new Float32Array(n * 4);
    const fallback = o.fills.map((f) => {
      const mean = this.rectMean(f.rect);
      const t = f.tint ?? [1, 1, 1];
      return [mean[0] * t[0], mean[1] * t[1], mean[2] * t[2]] as V3;
    });
    for (let i = 0; i < n; i++) {
      const x = P[i * 3];
      const y = P[i * 3 + 1];
      const zz = P[i * 3 + 2];
      const g = grids.get(lab[i]);
      let r = 0;
      let gg = 0;
      let b = 0;
      let sw = 0;
      let srcShade = 0;
      if (g) {
        const cx = Math.floor(x / cell);
        const cy = Math.floor(y / cell);
        const cz = Math.floor(zz / cell);
        for (let dx = -2; dx <= 2; dx++) {
          for (let dy = -2; dy <= 2; dy++) {
            for (let dz = -2; dz <= 2; dz++) {
              const list = g.get(hk(cx + dx, cy + dy, cz + dz));
              if (!list) continue;
              for (const j of list) {
                const d = Math.hypot(P[j * 3] - x, P[j * 3 + 1] - y, P[j * 3 + 2] - zz);
                if (d > reach) continue;
                const k = 1 / (d + 0.012) ** 2;
                r += seenCol[j * 3] * k;
                gg += seenCol[j * 3 + 1] * k;
                b += seenCol[j * 3 + 2] * k;
                srcShade += shadeOf(j) * k;
                sw += k;
              }
            }
          }
        }
      }
      let col: V3;
      let ratio = 1;
      if (sw > 0) {
        col = [r / sw, gg / sw, b / sw];
        ratio = shadeOf(i) / (srcShade / sw);
      } else {
        // far from anything painted on this material: its own clean paint from the canvas
        col = fallback[Math.min(fallback.length - 1, Math.max(0, lab[i]))];
        ratio = shadeOf(i) / 0.92;
      }
      ratio = Math.min(1.1, Math.max(0.68, ratio));
      // shadows lean to blue, as painted
      const cool = (1 - Math.min(1, ratio)) * 0.18;
      paint[i * 4] = col[0] * ratio;
      paint[i * 4 + 1] = col[1] * ratio;
      paint[i * 4 + 2] = Math.min(1, col[2] * ratio + cool * 0.25);
      paint[i * 4 + 3] = w[i];
    }
    const local = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) local.set([pa.getX(i), pa.getY(i), pa.getZ(i)], i * 3);
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(local, 3));
    out.setAttribute('normal', na.clone());
    out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    out.setAttribute('paint', new THREE.BufferAttribute(paint, 4));
    if (index) out.setIndex(index.clone());
    out.computeBoundingBox();
    out.computeBoundingSphere();
    geo.dispose();
    item.mesh.geometry = out;
  }

  /** Removes the image of a modelled rod from the distant paint. */
  eraseRod(a: THREE.Vector3, b: THREE.Vector3, radius: number): void {
    const pa = this.a.project(a);
    const pb = this.a.project(b);
    if (!pa || !pb) return;
    if (Math.min(pa.u, pb.u) > 1.05 || Math.max(pa.u, pb.u) < -0.05 || Math.min(pa.v, pb.v) > 1.05 || Math.max(pa.v, pb.v) < -0.05) return;
    const k = this.a.size.aspect;
    const za = Math.max(0.2, this.camZ(a));
    const zb = Math.max(0.2, this.camZ(b));
    const ra = (radius / (2 * za * this.tanH)) * 1.25 + 0.0015;
    const rb = (radius / (2 * zb * this.tanH)) * 1.25 + 0.0015;
    let dx = pb.u - pa.u;
    let dy = (pb.v - pa.v) / k;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const q = (p: { u: number; v: number }, r: number, s: number, t: number): UV => [
      Math.min(1, Math.max(0, p.u + (-dy * s + dx * t) * r)),
      Math.min(1, Math.max(0, p.v + (dx * s + dy * t) * r * k)),
    ];
    this.a.erase([q(pa, ra, 1, -1), q(pb, rb, 1, 1), q(pb, rb, -1, 1), q(pa, ra, -1, -1)], 2);
  }

  /** A swept cane or rod through world/parent points, removed from the distant paint where the painter saw it. */
  tube(name: string, pts: THREE.Vector3[], radius: number | ((t: number, s: number) => number), fill: Fill, parent: THREE.Object3D, o: MeshOptions & SweepOptions & { erase?: boolean } = {}): THREE.Mesh {
    const m = this.mesh(name, sweep(pts, radius, o), fill, parent, o);
    if (o.erase !== false && o.project !== false) {
      parent.updateWorldMatrix(true, false);
      const curve = new THREE.CatmullRomCurve3(pts, o.closed ?? false, 'centripetal');
      const n = Math.max(2, Math.ceil(curve.getLength() / 0.03));
      const s = curve.getSpacedPoints(n).map((p) => p.applyMatrix4(parent.matrixWorld));
      const r = typeof radius === 'number' ? radius : radius(0.5, 0);
      for (let i = 0; i + 1 < s.length; i++) this.eraseRod(s[i], s[i + 1], r);
    }
    return m;
  }

  /**
   * A traced form as a closed volume. The contour is meshed in the image and
   * every vertex is set on its painter ray where that ray enters (front skin)
   * and leaves (back skin) the solid; a narrow rim rounds the two skins
   * together on the traced contour, so the silhouette from the painter's eye
   * is the painted one and the body behind it is the modelled one.
   */
  piece(o: PieceOptions): Built {
    const a = this.a;
    const aspect = a.size.aspect;
    const round = o.round ?? 0.012;
    // the contour is let out by a hair, so neighbouring forms overlap instead of leaving cracks
    const grow = o.grow ?? 0.0016;
    let twice = 0;
    for (let i = 0, j = o.outline.length - 1; i < o.outline.length; j = i++) twice += o.outline[j][0] * o.outline[i][1] - o.outline[i][0] * o.outline[j][1];
    const turn = twice > 0 ? 1 : -1;
    const ring: UV[] = o.outline.map(([u, v], i, all) => {
      if (outOfFrame(u, v)) return [u, v];
      const p = all[(i + all.length - 1) % all.length];
      const q = all[(i + 1) % all.length];
      const nx = (q[1] - p[1]) / aspect;
      const ny = -(q[0] - p[0]);
      const l = Math.hypot(nx, ny) || 1;
      return [u + (turn * grow * nx) / l, v + ((turn * grow * ny) / l) * aspect];
    });
    const minHalf = (o.min ?? 0.02) / 2;
    const e = a.eye;
    const [z0, z1] = o.z;
    const steps = Math.min(200, Math.max(24, Math.ceil((z1 - z0) / 0.004)));
    const dz = (z1 - z0) / steps;
    const dir = new THREE.Vector3();

    /** [hit, front, back] forward depths of the solid along the ray through (u, v) */
    const cast = (u: number, v: number): [boolean, number, number] => {
      dir.copy(a.pixel(u, v, 1)).sub(e);
      const f = (t: number) => o.solid(e.x + dir.x * t, e.y + dir.y * t, e.z + dir.z * t);
      let first = -1;
      let last = -1;
      let best = z0;
      let bestD = Infinity;
      for (let i = 0; i <= steps; i++) {
        const t = z0 + dz * i;
        const d = f(t);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
        if (d < 0) {
          if (first < 0) first = i;
          last = i;
        }
      }
      if (first < 0) return [false, o.rest ?? best, o.rest ?? best];
      const edge = (inT: number, outT: number): number => {
        for (let k = 0; k < 12; k++) {
          const m = (inT + outT) / 2;
          if (f(m) < 0) inT = m;
          else outT = m;
        }
        return inT;
      };
      const tf = z0 + first * dz;
      const tb = z0 + last * dz;
      return [true, first === 0 ? tf : edge(tf, tf - dz), last === steps ? tb : edge(tb, tb + dz)];
    };

    // rim distance in image widths; edges outside the frame do not round the body
    const edges: Array<[number, number, number, number]> = [];
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      if (outOfFrame(ring[j][0], ring[j][1]) && outOfFrame(ring[i][0], ring[i][1])) continue;
      edges.push([ring[j][0], ring[j][1] / aspect, ring[i][0], ring[i][1] / aspect]);
    }
    const profile = (u: number, v: number): number => {
      const y = v / aspect;
      let best = Infinity;
      for (const [ax, ay, bx, by] of edges) {
        const ex = bx - ax;
        const ey = by - ay;
        const l2 = ex * ex + ey * ey;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * ex + (y - ay) * ey) / l2)) : 0;
        best = Math.min(best, Math.hypot(ax + ex * t - u, ay + ey * t - y));
      }
      const t = Math.min(1, best / round);
      return Math.sqrt(1 - (1 - t) * (1 - t));
    };
    const depths = (u: number, v: number): [boolean, number, number] => {
      const [hit, f, b] = cast(u, v);
      const p = profile(u, v);
      const mid = (f + b) / 2;
      const half = Math.max((b - f) / 2, minHalf) * p;
      return [hit, mid - half, mid + half];
    };

    // ----- mesh in the image: grid cells clipped to the contour -----
    const s = o.cell ?? 0.009;
    const sv = s * aspect;
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const [u, v] of ring) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const poly = ring.map(([u, v]) => [u, v] as P2);
    const ids = new Map<string, number>();
    const pts: P2[] = [];
    const id = (p: P2): number => {
      const key = `${Math.round(p[0] * 2e5)},${Math.round(p[1] * 2e5)}`;
      let n = ids.get(key);
      if (n === undefined) {
        n = pts.length;
        pts.push(p);
        ids.set(key, n);
      }
      return n;
    };
    const tris: number[] = [];
    for (let j = Math.floor(v0 / sv); j * sv < v1; j++) {
      for (let i = Math.floor(u0 / s); i * s < u1; i++) {
        const c = clipCell(poly, i * s, j * sv, (i + 1) * s, (j + 1) * sv);
        if (c.length < 3) continue;
        const cellRing: P2[] = [];
        for (const p of c) {
          const q = cellRing[cellRing.length - 1];
          if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7) cellRing.push(p);
        }
        if (cellRing.length > 1 && Math.hypot(cellRing[0][0] - cellRing[cellRing.length - 1][0], cellRing[0][1] - cellRing[cellRing.length - 1][1]) < 1e-7) cellRing.pop();
        if (cellRing.length < 3) continue;
        let area = 0;
        for (let k = 0, m = cellRing.length - 1; k < cellRing.length; m = k++) area += cellRing[m][0] * cellRing[k][1] - cellRing[k][0] * cellRing[m][1];
        if (Math.abs(area) < s * sv * 2e-4) continue;
        const faces = THREE.ShapeUtils.triangulateShape(cellRing.map((p) => new THREE.Vector2(p[0], p[1])), []);
        for (const f of faces) {
          const t = [id(cellRing[f[0]]), id(cellRing[f[1]]), id(cellRing[f[2]])];
          if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(t[0], t[1], t[2]);
        }
      }
    }

    // ----- the two skins -----
    const n = pts.length;
    const pos = new Float32Array(n * 6);
    const hit = new Uint8Array(n);
    const w = new THREE.Vector3();
    const place = (i: number): void => {
      const [u, v] = pts[i];
      const [h, f, b] = depths(u, v);
      hit[i] = h ? 1 : 0;
      w.copy(a.pixel(u, v, f));
      pos.set([w.x, w.y, w.z], i * 3);
      w.copy(a.pixel(u, v, b));
      pos.set([w.x, w.y, w.z], (n + i) * 3);
    };
    for (let i = 0; i < n; i++) place(i);
    if (o.trim) {
      // beyond the frame the form ends on the solid's own edge: vertices just outside it are drawn in onto that edge
      const near: number[][] = Array.from({ length: n }, () => []);
      for (let t = 0; t < tris.length; t += 3) {
        for (let k = 0; k < 3; k++) near[tris[t + k]].push(tris[t + ((k + 1) % 3)], tris[t + ((k + 2) % 3)]);
      }
      const was = hit.slice();
      for (let i = 0; i < n; i++) {
        if (was[i] || !outOfFrame(pts[i][0], pts[i][1])) continue;
        const j = near[i].find((k) => was[k]);
        if (j === undefined) continue;
        const [au, av] = pts[j];
        const [bu, bv] = pts[i];
        let lo = 0;
        let hi = 1;
        for (let k = 0; k < 7; k++) {
          const m = (lo + hi) / 2;
          if (cast(au + (bu - au) * m, av + (bv - av) * m)[0]) lo = m;
          else hi = m;
        }
        pts[i] = [au + (bu - au) * lo, av + (bv - av) * lo];
        place(i);
        hit[i] = 1;
      }
    }
    const index: number[] = [];
    const rim = new Map<string, [number, number, number]>();
    for (let t = 0; t < tris.length; t += 3) {
      const i0 = tris[t];
      let i1 = tris[t + 1];
      let i2 = tris[t + 2];
      if (o.trim) {
        const out = outOfFrame(pts[i0][0], pts[i0][1]) || outOfFrame(pts[i1][0], pts[i1][1]) || outOfFrame(pts[i2][0], pts[i2][1]);
        if (out && !(hit[i0] && hit[i1] && hit[i2])) continue;
      }
      // front skin faces the painter: counter-clockwise seen from the eye (image v runs down)
      const cross = (pts[i1][0] - pts[i0][0]) * (pts[i2][1] - pts[i0][1]) - (pts[i1][1] - pts[i0][1]) * (pts[i2][0] - pts[i0][0]);
      if (cross > 0) [i1, i2] = [i2, i1];
      index.push(i0, i1, i2, n + i0, n + i2, n + i1);
      for (const [p, q] of [[i0, i1], [i1, i2], [i2, i0]] as Array<[number, number]>) {
        const key = p < q ? `${p},${q}` : `${q},${p}`;
        const r = rim.get(key);
        if (r) r[2]++;
        else rim.set(key, [p, q, 1]);
      }
    }
    for (const [p, q, count] of rim.values()) if (count === 1) index.push(p, n + p, q, q, n + p, n + q);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const mesh = this.mesh(o.name, geo, o.fill, o.parent ?? a.scene, { ...o, graze: o.graze ?? 0.001 });
    if (o.erase !== false) a.erase(ring.map(([u, v]) => [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))] as UV), 3);
    return { mesh, at: (u, v) => a.pixel(u, v, depths(u, v)[1]) };
  }

  /** Settles the paint of everything built. Call once, last. */
  finish(): void {
    const a = this.a;
    const BW = Math.max(64, Math.round(a.size.width * 0.5));
    const BH = Math.max(64, Math.round(a.size.height * 0.5));
    const buf = new Float32Array(BW * BH).fill(Infinity);
    const eye = a.eye;
    a.scene.updateWorldMatrix(true, true);

    interface Ready {
      item: Item;
      p: Float32Array;
      nrm: Float32Array;
      uv: Float32Array;
      z: Float32Array;
    }
    const ready: Ready[] = [];
    const v = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    for (const item of this.items) {
      const src = item.geo.index ? item.geo.toNonIndexed() : item.geo;
      if (!src.getAttribute('normal')) src.computeVertexNormals();
      const sp = src.getAttribute('position') as THREE.BufferAttribute;
      const sn = src.getAttribute('normal') as THREE.BufferAttribute;
      const count = sp.count - (sp.count % 3);
      const p = new Float32Array(count * 3);
      const nrm = new Float32Array(count * 3);
      const uv = new Float32Array(count * 2);
      const z = new Float32Array(count);
      nm.getNormalMatrix(item.mesh.matrixWorld);
      for (let i = 0; i < count; i++) {
        v.fromBufferAttribute(sp, i).applyMatrix4(item.mesh.matrixWorld);
        p.set([v.x, v.y, v.z], i * 3);
        const q = a.project(v);
        z[i] = q ? this.camZ(v) : -1;
        uv[i * 2] = q ? q.u : -9;
        uv[i * 2 + 1] = q ? q.v : -9;
        v.fromBufferAttribute(sn, i).applyMatrix3(nm).normalize();
        nrm.set([v.x, v.y, v.z], i * 3);
      }
      if (src !== item.geo) src.dispose();
      ready.push({ item, p, nrm, uv, z });
    }

    // ----- depth image from the painter's eye -----
    for (const r of ready) {
      for (let t = 0; t < r.z.length; t += 3) {
        const za = r.z[t];
        const zb = r.z[t + 1];
        const zc = r.z[t + 2];
        if (za < 0.05 || zb < 0.05 || zc < 0.05) continue;
        const ax = r.uv[t * 2] * BW;
        const ay = r.uv[t * 2 + 1] * BH;
        const bx = r.uv[t * 2 + 2] * BW;
        const by = r.uv[t * 2 + 3] * BH;
        const cx = r.uv[t * 2 + 4] * BW;
        const cy = r.uv[t * 2 + 5] * BH;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        const x1 = Math.min(BW - 1, Math.ceil(Math.max(ax, bx, cx)));
        const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
        const y1 = Math.min(BH - 1, Math.ceil(Math.max(ay, by, cy)));
        if (x0 > x1 || y0 > y1) continue;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) continue;
        const ia = 1 / za;
        const ib = 1 / zb;
        const ic = 1 / zc;
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
            const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
            const w2 = 1 - w0 - w1;
            if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
            const zz = 1 / (w0 * ia + w1 * ib + w2 * ic);
            const k = y * BW + x;
            if (zz < buf[k]) buf[k] = zz;
          }
        }
      }
    }
    const visible = (u: number, vv: number, z: number): boolean => {
      if (u < 0.003 || u > 0.997 || vv < 0.003 || vv > 0.997) return false;
      const k = Math.min(BH - 1, Math.floor(vv * BH)) * BW + Math.min(BW - 1, Math.floor(u * BW));
      return z <= buf[k] + 0.012 + 0.006 * z;
    };

    // ----- paint -----
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const gn = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (const r of ready) {
      if (r.item.soft) {
        this.paintSoft(r.item, visible);
        continue;
      }
      const { item, p, nrm, uv, z } = r;
      const count = z.length;
      const outUv = new Float32Array(count * 2);
      const col = new Float32Array(count * 3);
      const fill = item.fill;
      const tint = fill.tint ?? [1, 1, 1];
      const lo = item.o.shade ?? 0.6;
      const [r0, r1, r2, r3] = fill.rect;
      const inv = new THREE.Matrix4().copy(item.mesh.matrixWorld).invert();
      const local = new Float32Array(count * 3);
      const o1 = (item.seed % 17) / 17;
      const o2 = (item.seed % 29) / 29;
      for (let t = 0; t < count; t += 3) {
        const i = t * 3;
        e1.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]);
        e2.set(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]);
        gn.crossVectors(e1, e2);
        const gl = gn.length();
        if (gl > 0) gn.divideScalar(gl);
        c.set((p[i] + p[i + 3] + p[i + 6]) / 3, (p[i + 1] + p[i + 4] + p[i + 7]) / 3, (p[i + 2] + p[i + 5] + p[i + 8]) / 3);
        let seen = item.o.project !== false && z[t] > 0.05 && z[t + 1] > 0.05 && z[t + 2] > 0.05;
        if (seen) {
          const toEye = e1.copy(eye).sub(c).normalize();
          seen = gn.dot(toEye) > (item.o.graze ?? 0.2);
        }
        if (seen) {
          const cu = (uv[t * 2] + uv[t * 2 + 2] + uv[t * 2 + 4]) / 3;
          const cv = (uv[t * 2 + 1] + uv[t * 2 + 3] + uv[t * 2 + 5]) / 3;
          // a face crossing the frame edge keeps the canvas; its part beyond the frame repeats the edge paint
          seen =
            cu > 0.003 &&
            cu < 0.997 &&
            cv > 0.003 &&
            cv < 0.997 &&
            (visible(uv[t * 2], uv[t * 2 + 1], z[t]) ||
              visible(uv[t * 2 + 2], uv[t * 2 + 3], z[t + 1]) ||
              visible(uv[t * 2 + 4], uv[t * 2 + 5], z[t + 2]) ||
              visible(cu, cv, (z[t] + z[t + 1] + z[t + 2]) / 3));
          if (seen && item.o.within) seen = item.o.within.some((ring) => insideRing(ring, cu, cv));
        }
        if (seen) {
          for (let k = 0; k < 3; k++) {
            outUv[(t + k) * 2] = Math.min(0.998, Math.max(0.002, uv[(t + k) * 2]));
            outUv[(t + k) * 2 + 1] = 1 - Math.min(0.998, Math.max(0.002, uv[(t + k) * 2 + 1]));
            col.set([1, 1, 1], (t + k) * 3);
          }
        } else {
          // own paint, laid flat on the dominant plane of the face and mirrored from copy to copy
          const ax = Math.abs(gn.x);
          const ay = Math.abs(gn.y);
          const az = Math.abs(gn.z);
          const plane = ay >= ax && ay >= az ? 0 : ax >= az ? 1 : 2;
          const st = (k: number): [number, number] => {
            const x = p[(t + k) * 3];
            const y = p[(t + k) * 3 + 1];
            const zz = p[(t + k) * 3 + 2];
            return plane === 0 ? [x / fill.w + o1, zz / fill.h + o2] : plane === 1 ? [zz / fill.w + o1, y / fill.h + o2] : [x / fill.w + o1, y / fill.h + o2];
          };
          const q = [st(0), st(1), st(2)];
          const bs = Math.floor((q[0][0] + q[1][0] + q[2][0]) / 3);
          const bt = Math.floor((q[0][1] + q[1][1] + q[2][1]) / 3);
          for (let k = 0; k < 3; k++) {
            let fs = Math.min(1, Math.max(0, q[k][0] - bs));
            let ft = Math.min(1, Math.max(0, q[k][1] - bt));
            if (bs & 1) fs = 1 - fs;
            if (bt & 1) ft = 1 - ft;
            outUv[(t + k) * 2] = r0 + (r2 - r0) * fs;
            outUv[(t + k) * 2 + 1] = 1 - (r1 + (r3 - r1) * ft);
            const j = (t + k) * 3;
            const d = nrm[j] * this.light.x + nrm[j + 1] * this.light.y + nrm[j + 2] * this.light.z;
            const sh = lo + (1 - lo) * Math.min(1, Math.max(0, 0.5 + 0.5 * d));
            // shadows lean to blue, as painted
            col.set([sh * tint[0], sh * tint[1], Math.min(1.3, (sh + (1 - sh) * 0.12) * tint[2])], j);
          }
        }
      }
      for (let i = 0; i < count; i++) {
        v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(inv);
        local.set([v.x, v.y, v.z], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(local, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      item.geo.dispose();
      item.mesh.geometry = g;
    }
    this.items.length = 0;
  }
}

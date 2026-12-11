import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';

/** Shared modelling tools for the horse fair: lofts, painted coats, cover checks. */

export type V3 = [number, number, number];

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

const hash3 = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Value noise in 0..1. */
export function vnoise(x: number, y: number, z = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - ix);
  const fy = f(y - iy);
  const fz = f(z - iz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz);
  return l(
    l(l(at(0, 0, 0), at(1, 0, 0), fx), l(at(0, 1, 0), at(1, 1, 0), fx), fy),
    l(l(at(0, 0, 1), at(1, 0, 1), fx), l(at(0, 1, 1), at(1, 1, 1), fx), fy),
    fz,
  );
}

export function fbm(x: number, y: number, z = 0): number {
  return 0.55 * vnoise(x, y, z) + 0.3 * vnoise(x * 2.03 + 7.1, y * 2.03 + 3.3, z * 2.03) + 0.15 * vnoise(x * 4.11 + 3.7, y * 4.11, z * 4.11 + 5.9);
}

/** Deterministic generator. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** One cross-section of a loft: centre, half-height (in the plane of the path and up) and half-width (across). */
export interface Station {
  c: THREE.Vector3;
  ry: number;
  rz: number;
}

export type Paint = (p: THREE.Vector3, up: number) => THREE.Color;

/**
 * Closed loft through stations with elliptical sections. The cross axis starts
 * along local +Z and is kept perpendicular to the path, so paths lying in the
 * XY plane (a body, a neck, a head) get an upright section. `paint` colours each
 * vertex from its position and how much its normal faces up (-1..1).
 */
export function loft(st: Station[], paint: Paint, seg = 16): THREE.BufferGeometry {
  const n = st.length;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const b = new THREE.Vector3();
  const nn = new THREE.Vector3();
  const p = new THREE.Vector3();
  const dir = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = st[Math.max(0, i - 1)].c;
    const c = st[Math.min(n - 1, i + 1)].c;
    t.subVectors(c, a).normalize();
    b.set(0, 0, 1).addScaledVector(t, -t.z);
    if (b.lengthSq() < 1e-6) b.set(1, 0, 0).addScaledVector(t, -t.x);
    b.normalize();
    nn.crossVectors(b, t).normalize();
    if (nn.y < 0 && Math.abs(t.y) < 0.95) {
      nn.negate();
      b.negate();
    }
    for (let k = 0; k < seg; k++) {
      const th = (k / seg) * Math.PI * 2;
      const cs = Math.cos(th);
      const sn = Math.sin(th);
      p.copy(st[i].c).addScaledVector(nn, st[i].ry * cs).addScaledVector(b, st[i].rz * sn);
      pos.push(p.x, p.y, p.z);
      dir.copy(nn).multiplyScalar(cs).addScaledVector(b, sn);
      const cl = paint(p, dir.y);
      col.push(cl.r, cl.g, cl.b);
    }
  }
  for (let i = 0; i + 1 < n; i++) {
    for (let k = 0; k < seg; k++) {
      const a0 = i * seg + k;
      const a1 = i * seg + ((k + 1) % seg);
      const b0 = a0 + seg;
      const b1 = a1 + seg;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
  }
  // caps
  for (const [ring, sign] of [
    [0, -1],
    [n - 1, 1],
  ] as const) {
    const c = st[ring].c;
    const ci = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    const cl = paint(c, 0);
    col.push(cl.r, cl.g, cl.b);
    for (let k = 0; k < seg; k++) {
      const a0 = ring * seg + k;
      const a1 = ring * seg + ((k + 1) % seg);
      if (sign < 0) idx.push(ci, a1, a0);
      else idx.push(ci, a0, a1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** A vertex-coloured kit material (one per caller). */
export function vcMaterial(a: AtelierContext): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  return m;
}

export function addMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Coat painter: base colour with broken tone, dapples for greys, lighter on top. */
export function coat(base: string, opts: { dapple?: string; dark?: string; seed?: number } = {}): Paint {
  const c0 = new THREE.Color(base);
  const dap = opts.dapple ? new THREE.Color(opts.dapple) : null;
  const dark = opts.dark ? new THREE.Color(opts.dark) : null;
  const s = opts.seed ?? 0;
  const out = new THREE.Color();
  return (p, up) => {
    out.copy(c0);
    const v = fbm(p.x * 3.1 + s, p.y * 3.1, p.z * 3.1);
    out.multiplyScalar(0.86 + 0.28 * v);
    if (dap) {
      // ring dapples: dark lace between rounded pale cells
      const cell = vnoise(p.x * 9 + s, p.y * 9, p.z * 9);
      const lace = smooth(0.32, 0.45, cell) * (1 - smooth(0.5, 0.62, cell));
      out.lerp(dap, 0.55 * lace);
    }
    if (dark) out.lerp(dark, 0.6 * smooth(0.95, 0.55, p.y));
    out.multiplyScalar(0.84 + 0.22 * clamp01(up * 0.5 + 0.5));
    return out.clone();
  };
}

/* ------------------------------------------------------------------ cover checks */

export function insideRing(ring: ReadonlyArray<[number, number]>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Fraction of an object's vertices (sampled) that the painter would see outside the covering outlines. */
export function exposed(a: AtelierContext, obj: THREE.Object3D, cover: Ring[]): number {
  obj.updateWorldMatrix(true, true);
  const p = new THREE.Vector3();
  let n = 0;
  let out = 0;
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position');
    const step = Math.max(1, Math.floor(pos.count / 120));
    for (let i = 0; i < pos.count; i += step) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const q = a.project(p);
      n++;
      if (!q) continue;
      if (q.u < 0 || q.u > 1 || q.v < 0 || q.v > 1) continue;
      if (!cover.some((r) => insideRing(r, q.u, q.v))) out++;
    }
  });
  return n ? out / n : 0;
}

/**
 * Shrinks an object about a pivot until the painter sees it only inside the
 * covering outlines (so modelled continuations stay hidden in the opening).
 */
export function fitBehind(a: AtelierContext, obj: THREE.Object3D, pivot: THREE.Vector3, cover: Ring[], minScale = 0.55): number {
  let e = exposed(a, obj, cover);
  for (let i = 0; i < 14 && e > 0.0 && obj.scale.x > minScale; i++) {
    const k = 0.94;
    obj.position.sub(pivot).multiplyScalar(k).add(pivot);
    obj.scale.multiplyScalar(k);
    e = exposed(a, obj, cover);
  }
  return e;
}

/** Point on the painter's ray at forward depth, set onto the ground. */
export function onGround(a: AtelierContext, u: number, v: number, depth: number): THREE.Vector3 {
  const p = a.pixel(u, v, depth);
  p.y = a.ground(p.x, p.z);
  return p;
}

/* ------------------------------------------------------------------ light primitives */

/**
 * Lean stand-ins for the kit's ellipsoid and limb: the kit sphere is 1000
 * triangles and every horse, person and bark plate carries dozens, so the
 * fair's small parts use shared 12x8 spheres (or 18x12 for the big masses) and
 * 8-sided tapered limbs with the same colour materials.
 */
const liteCache = new WeakMap<AtelierContext, { mats: Map<string, THREE.MeshStandardMaterial>; geos: Map<string, THREE.BufferGeometry> }>();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

function lite(a: AtelierContext) {
  let c = liteCache.get(a);
  if (!c) {
    c = { mats: new Map(), geos: new Map() };
    liteCache.set(a, c);
  }
  return c;
}

function liteMat(a: AtelierContext, color: string): THREE.MeshStandardMaterial {
  const c = lite(a);
  let m = c.mats.get(color);
  if (!m) {
    m = a.material(color);
    c.mats.set(color, m);
  }
  return m;
}

function liteMesh(a: AtelierContext, name: string, geo: THREE.BufferGeometry, color: string, parent?: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo, liteMat(a, color));
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  (parent ?? a.scene).add(m);
  return m;
}

export function ell(a: AtelierContext, name: string, center: V3, radii: V3, color: string, parent?: THREE.Object3D, mid = false): THREE.Mesh {
  const key = mid ? 'sphere-mid' : 'sphere-low';
  const c = lite(a);
  let geo = c.geos.get(key);
  if (!geo) {
    geo = mid ? new THREE.SphereGeometry(1, 18, 12) : new THREE.SphereGeometry(1, 12, 8);
    c.geos.set(key, geo);
  }
  const m = liteMesh(a, name, geo, color, parent);
  m.position.set(...center);
  m.scale.set(Math.max(1e-4, radii[0]), Math.max(1e-4, radii[1]), Math.max(1e-4, radii[2]));
  return m;
}

export function lmb(a: AtelierContext, name: string, start: V3, end: V3, rStart: number, rEnd: number, color: string, parent?: THREE.Object3D): THREE.Mesh {
  const p0 = new THREE.Vector3(...start);
  const dir = new THREE.Vector3(...end).sub(p0);
  const len = Math.max(1e-4, dir.length());
  const r0 = Math.max(1e-4, rStart);
  const ratio = Math.round((Math.max(0, rEnd) / r0) * 10) / 10;
  const key = `limb${ratio.toFixed(1)}`;
  const c = lite(a);
  let geo = c.geos.get(key);
  if (!geo) {
    geo = new THREE.CylinderGeometry(Math.max(0.01, ratio), 1, 1, 8, 1, false);
    geo.translate(0, 0.5, 0);
    c.geos.set(key, geo);
  }
  const m = liteMesh(a, name, geo, color, parent);
  m.position.copy(p0);
  m.quaternion.setFromUnitVectors(Y_AXIS, dir.divideScalar(len));
  m.scale.set(r0, len, r0);
  return m;
}

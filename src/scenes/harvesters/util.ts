import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/** Small modelling toolkit for The Harvesters (own geometry, painted or vertex-coloured). */

export type V3 = [number, number, number];
export type P2 = [number, number];
export type Ring = [number, number][];

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const ss = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Deterministic generator. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const hash = (x: number, y: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** 2D value noise, 0..1. */
export function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * sx;
  const b = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * sx;
  return a + (b - a) * sy;
}

export function insideRing(ring: ReadonlyArray<P2>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Distance from (x, y) to an open polyline. */
export function distPolyline(pts: ReadonlyArray<P2>, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? clamp(((x - ax) * ex + (y - ay) * ey) / l2, 0, 1) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, ay + ey * t - y));
  }
  return best;
}

/** Linear interpolation along a polyline given as (key, value) pairs sorted by key. */
export function along(pts: ReadonlyArray<P2>, k: number): number {
  if (k <= pts[0][0]) return pts[0][1];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, av] = pts[i];
    const [b, bv] = pts[i + 1];
    if (k <= b) return av + ((k - a) / Math.max(1e-9, b - a)) * (bv - av);
  }
  return pts[pts.length - 1][1];
}

/** Resamples a polyline (any 2D space) at roughly even spacing. */
export function resample(pts: ReadonlyArray<P2>, step: number): P2[] {
  const out: P2[] = [[pts[0][0], pts[0][1]]];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return out;
}

/* ------------------------------------------------------------------ painted materials */

/**
 * Registers a traced outline with the atelier (erased from the distant paint and
 * ranked for occlusion) and returns its painter-projected material for our own
 * geometry; the kit's thin slab itself is hidden. Geometry using it must carry
 * `aPaint` (see paintToward) and, since vertex colours are switched on, `color`.
 */
export function paintOf(a: AtelierContext, name: string, outline: Ring, depth: number, color: string): THREE.MeshStandardMaterial {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  let found: THREE.MeshStandardMaterial | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    m.castShadow = false;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat && !found) found = mat as THREE.MeshStandardMaterial;
  });
  const mat: THREE.MeshStandardMaterial = found ?? a.material(color);
  mat.vertexColors = true;
  return mat;
}

/** Flags vertices whose normal faces the painter (they carry the original). */
export function paintToward(geo: THREE.BufferGeometry, eye: THREE.Vector3, all = false): void {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const flags = new Float32Array(pos.count);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (all || !nor) {
      flags[i] = 1;
      continue;
    }
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    flags[i] = n.dot(p.sub(eye).negate()) > 0 ? 1 : 0;
  }
  geo.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
}

export function addMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Vertex-coloured kit material (lit, brush grain). */
export function vcMaterial(a: AtelierContext, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.side = side;
  return m;
}

/** Samples the original at (u, v) (top-left origin) as a linear colour. */
export function makeSampler(a: AtelierContext, w = 840): (u: number, v: number, out?: THREE.Color) => THREE.Color {
  const h = Math.max(1, Math.round(w / a.size.aspect));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  let data: Uint8ClampedArray | null = null;
  if (g) {
    g.drawImage(a.original.image as CanvasImageSource, 0, 0, w, h);
    data = g.getImageData(0, 0, w, h).data;
  }
  return (u, v, out = new THREE.Color()) => {
    if (!data) return out.set('#c9a24e');
    const x = clamp(Math.round(u * (w - 1)), 0, w - 1);
    const y = clamp(Math.round(v * (h - 1)), 0, h - 1);
    const i = (y * w + x) * 4;
    return out.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
  };
}

/** True when the painter sees p inside the canvas (with a margin in uv). */
export function inFrame(a: AtelierContext, p: THREE.Vector3, margin = 0): boolean {
  const q = a.project(p);
  return !!q && q.u > -margin && q.u < 1 + margin && q.v > -margin && q.v < 1 + margin;
}

/* ------------------------------------------------------------------ geometry builders */

/** Accumulates triangles with per-vertex colour (non-indexed). */
export class Builder {
  pos: number[] = [];
  col: number[] = [];

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, ca: THREE.Color, cb = ca, cc = ca): void {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ca: THREE.Color, cb = ca, cc = ca, cd = ca): void {
    this.tri(a, b, c, ca, cb, cc);
    this.tri(a, c, d, ca, cc, cd);
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/** One loft section: centre, radius across (r) and radius up/out of plane (r2). */
export interface Station {
  c: THREE.Vector3;
  r: number;
  r2?: number;
}

/**
 * Closed tube through stations (elliptical sections), coloured per vertex by
 * `paint(point, t along, outward)`. Indexed; caps at both ends.
 */
export function loft(st: Station[], paint: (p: THREE.Vector3, t: number, n: THREE.Vector3) => THREE.Color, seg = 12, wobble?: (t: number, ang: number) => number): THREE.BufferGeometry {
  const n = st.length;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const t = new THREE.Vector3();
  const b = new THREE.Vector3();
  const nn = new THREE.Vector3();
  const p = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const ref = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const a0 = st[Math.max(0, i - 1)].c;
    const a1 = st[Math.min(n - 1, i + 1)].c;
    t.subVectors(a1, a0).normalize();
    ref.set(0, 1, 0);
    if (Math.abs(t.dot(ref)) > 0.92) ref.set(1, 0, 0);
    b.crossVectors(t, ref).normalize();
    nn.crossVectors(b, t).normalize();
    const r1 = st[i].r;
    const r2 = st[i].r2 ?? st[i].r;
    for (let k = 0; k < seg; k++) {
      const ang = (k / seg) * Math.PI * 2;
      const w = wobble ? wobble(i / Math.max(1, n - 1), ang) : 1;
      const cs = Math.cos(ang);
      const sn = Math.sin(ang);
      p.copy(st[i].c).addScaledVector(b, r1 * cs * w).addScaledVector(nn, r2 * sn * w);
      pos.push(p.x, p.y, p.z);
      dir.copy(b).multiplyScalar(cs).addScaledVector(nn, sn);
      const cl = paint(p, i / Math.max(1, n - 1), dir);
      col.push(cl.r, cl.g, cl.b);
    }
  }
  for (let i = 0; i + 1 < n; i++) {
    for (let k = 0; k < seg; k++) {
      const a0 = i * seg + k;
      const a1 = i * seg + ((k + 1) % seg);
      idx.push(a0, a0 + seg, a1, a1, a0 + seg, a1 + seg);
    }
  }
  for (const [ring, end] of [
    [0, false],
    [n - 1, true],
  ] as const) {
    const c = st[ring].c;
    const ci = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    const cl = paint(c, end ? 1 : 0, dir.set(0, 1, 0));
    col.push(cl.r, cl.g, cl.b);
    for (let k = 0; k < seg; k++) {
      const a0 = ring * seg + k;
      const a1 = ring * seg + ((k + 1) % seg);
      if (end) idx.push(ci, a0, a1);
      else idx.push(ci, a1, a0);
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

/** Flat colour paint function with light up-facing lift and a little noise. */
export function tone(color: string | THREE.Color, vary = 0.12, seed = 0): (p: THREE.Vector3, t: number, n: THREE.Vector3) => THREE.Color {
  const base = new THREE.Color(color);
  return (p, _t, n) => {
    const k = 1 - vary / 2 + vary * vnoise(p.x * 9 + seed, p.y * 9 + p.z * 7);
    const lift = 0.9 + 0.14 * clamp(n.y * 0.5 + 0.5, 0, 1);
    return base.clone().multiplyScalar(k * lift);
  };
}

/** Merges geometries that all carry position + color (+ optional aPaint), indexed or not. */
export function merge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const pnt: number[] = [];
  const nor: number[] = [];
  for (const g0 of geos) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const p = g.getAttribute('position');
    const c = g.getAttribute('color');
    const n = g.getAttribute('normal');
    const f = g.getAttribute('aPaint');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (c) col.push(c.getX(i), c.getY(i), c.getZ(i));
      else col.push(1, 1, 1);
      pnt.push(f ? f.getX(i) : 0);
    }
    if (g !== g0) g.dispose();
    g0.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setAttribute('aPaint', new THREE.Float32BufferAttribute(pnt, 1));
  out.computeBoundingSphere();
  return out;
}

export const vec = (p: V3): THREE.Vector3 => new THREE.Vector3(p[0], p[1], p[2]);
export const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

/** The (u) span of a traced ring across image row v. */
export function scanRing(ring: Ring, v: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [u0, v0] = ring[j];
    const [u1, v1] = ring[i];
    if ((v0 <= v && v1 > v) || (v1 <= v && v0 > v)) {
      const u = u0 + ((v - v0) / (v1 - v0)) * (u1 - u0);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  return hi > lo ? [lo, hi] : null;
}

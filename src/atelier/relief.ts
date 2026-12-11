import * as THREE from 'three';
import type { Painter } from './painter';
import type { Outline } from './raster';

export type ReliefShape = 'rounded' | 'hard' | 'cloth' | 'foliage';

export interface ReliefGeometryInput {
  outline: Outline;
  depth: number;
  thickness: number;
  shape: ReliefShape;
  /** fraction of the thickness in front of the painted plane (toward the painter), 0..1 */
  front: number;
}

/**
 * Closed volume from a painted silhouette.
 *
 * The outline is laid on the plane at forward `depth`, filled with an even
 * Delaunay mesh, and inflated along each point's painter ray: the front sheet
 * toward the painter, the back sheet away, meeting at the silhouette rim. Since
 * every vertex moves along its own ray the silhouette is exact from the
 * painter's eye, while from anywhere else the object has real, stable volume.
 * The front sheet carries `aPaint` = 1.
 */
export function reliefGeometry(painter: Painter, input: ReliefGeometryInput): THREE.BufferGeometry | null {
  const { depth, thickness, shape } = input;
  const pts = input.outline.map(([u, v]) => painter.pixel(u, v, depth));
  let ring = pts.map((p) => [p.x, p.y] as [number, number]);
  ring = dedupe(ring);
  if (ring.length < 3) return null;
  if (signedArea(ring) < 0) ring.reverse();
  const area = Math.abs(signedArea(ring));
  const perim = perimeter(ring);
  if (area < 1e-6) return null;

  let s = Math.max(Math.sqrt(area / 260), perim / 520, 0.004);
  const sb = Math.max(s * 0.75, perim / 420);
  s = Math.max(s, sb / 0.9);
  const boundary = resample(ring, sb);
  const nb = boundary.length;

  // interior hex grid, kept clear of the rim
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [x, y] of boundary) {
    xs.push(x);
    ys.push(y);
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const rowH = s * 0.866;
  let row = 0;
  for (let y = minY + rowH * 0.5; y < maxY; y += rowH, row++) {
    for (let x = minX + (row % 2 ? s * 0.5 : s * 0.25); x < maxX; x += s) {
      const jx = x + (hash2(x, y) - 0.5) * s * 0.08;
      const jy = y + (hash2(y, x) - 0.5) * s * 0.08;
      if (!inside(ring, jx, jy)) continue;
      if (edgeDistance(boundary, jx, jy) < s * 0.45) continue;
      xs.push(jx);
      ys.push(jy);
    }
  }
  const n = xs.length;
  let tris = delaunay(xs, ys).filter((t) => {
    const cx = (xs[t[0]] + xs[t[1]] + xs[t[2]]) / 3;
    const cy = (ys[t[0]] + ys[t[1]] + ys[t[2]]) / 3;
    return inside(ring, cx, cy);
  });
  if (tris.length === 0) {
    const flat = THREE.ShapeUtils.triangulateShape(
      boundary.map(([x, y]) => new THREE.Vector2(x, y)),
      [],
    );
    tris = flat.map((t) => [t[0], t[1], t[2]] as [number, number, number]);
  }

  // distance to the rim and inflation profile
  const dist = new Float64Array(n);
  let dmax = 0;
  for (let i = nb; i < n; i++) {
    dist[i] = edgeDistance(boundary, xs[i], ys[i]);
    dmax = Math.max(dmax, dist[i]);
  }
  dmax = Math.max(dmax, s * 0.5);
  const R0 =
    shape === 'hard'
      ? Math.min(dmax * 0.5, Math.max(0.01, thickness * 0.12))
      : Math.min(dmax, thickness * (shape === 'cloth' ? 0.8 : shape === 'foliage' ? 0.7 : 0.6));
  const fold = (2 * Math.PI) / (thickness * 2.2 + 0.15);
  const lump = 1 / Math.max(s * 3, thickness * 0.6);
  const profile = (i: number, back: boolean): number => {
    if (i < nb) return 0;
    const t = Math.min(1, dist[i] / Math.max(1e-6, R0));
    let p = shape === 'hard' ? 1 - (1 - t) * (1 - t) : Math.sqrt(1 - (1 - t) * (1 - t));
    if (shape === 'cloth') {
      p *= 1 + (back ? 0.28 : 0.18) * Math.sin(xs[i] * fold + 0.7 * Math.sin(ys[i] * 1.3 * fold) + (back ? 1.7 : 0));
    } else if (shape === 'foliage') {
      p *= 0.68 + 0.64 * vnoise(xs[i] * lump + (back ? 5.3 : 0), ys[i] * lump);
    }
    return p;
  };

  const f = Math.min(1, Math.max(0, input.front));
  const nBack = n - nb;
  const pos = new Float32Array((n + nBack) * 3);
  const paint = new Float32Array(n + nBack);
  const p = new THREE.Vector3();
  const base = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    base.set(xs[i], ys[i], -depth);
    painter.alongRay(base, depth - thickness * f * profile(i, false), p);
    pos.set([p.x, p.y, p.z], i * 3);
    paint[i] = 1;
  }
  for (let i = nb; i < n; i++) {
    base.set(xs[i], ys[i], -depth);
    painter.alongRay(base, depth + thickness * (1 - f) * profile(i, true), p);
    const k = n + (i - nb);
    pos.set([p.x, p.y, p.z], k * 3);
    paint[k] = 0;
  }
  const backIndex = (i: number) => (i < nb ? i : n + (i - nb));
  const index: number[] = [];
  for (const [a, b, c] of tris) {
    const ccw = (xs[b] - xs[a]) * (ys[c] - ys[a]) - (ys[b] - ys[a]) * (xs[c] - xs[a]) > 0;
    const [i0, i1, i2] = ccw ? [a, b, c] : [a, c, b];
    index.push(i0, i1, i2);
    index.push(backIndex(i0), backIndex(i2), backIndex(i1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

/* ------------------------------------------------------------------ 2D helpers */

type P2 = [number, number];

function dedupe(ring: P2[]): P2[] {
  const out: P2[] = [];
  for (const q of ring) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-7) out.push(q);
  }
  if (out.length > 1) {
    const a = out[0];
    const b = out[out.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7) out.pop();
  }
  return out;
}

export function signedArea(ring: ReadonlyArray<P2>): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return a / 2;
}

function perimeter(ring: ReadonlyArray<P2>): number {
  let l = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    l += Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
  }
  return l;
}

/** Resamples a closed ring at roughly uniform spacing, always keeping the original corners. */
function resample(ring: ReadonlyArray<P2>, step: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const k = Math.max(1, Math.round(len / step));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function inside(ring: ReadonlyArray<P2>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function edgeDistance(ring: ReadonlyArray<P2>, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    const ex = ax + dx * t - x;
    const ey = ay + dy * t - y;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function vnoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let fx = x - ix;
  let fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
}

/** Bowyer-Watson Delaunay triangulation; returns vertex index triples. */
export function delaunay(xs: ReadonlyArray<number>, ys: ReadonlyArray<number>): Array<[number, number, number]> {
  const n = xs.length;
  if (n < 3) return [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, xs[i]);
    maxX = Math.max(maxX, xs[i]);
    minY = Math.min(minY, ys[i]);
    maxY = Math.max(maxY, ys[i]);
  }
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const X = xs.slice();
  const Y = ys.slice();
  X.push(midX - 20 * span, midX, midX + 20 * span);
  Y.push(midY - span, midY + 20 * span, midY - span);

  interface Tri {
    a: number;
    b: number;
    c: number;
    cx: number;
    cy: number;
    r2: number;
  }
  const make = (a: number, b: number, c: number): Tri => {
    const ax = X[a];
    const ay = Y[a];
    const bx = X[b];
    const by = Y[b];
    const cx = X[c];
    const cy = Y[c];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    if (Math.abs(d) < 1e-18) return { a, b, c, cx: 0, cy: 0, r2: Infinity };
    const a2 = ax * ax + ay * ay;
    const b2 = bx * bx + by * by;
    const c2 = cx * cx + cy * cy;
    const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    return { a, b, c, cx: ux, cy: uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2 };
  };
  let tris: Tri[] = [make(n, n + 1, n + 2)];
  const edgeCount = new Map<number, number>();
  const key = (i: number, j: number) => (i < j ? i * (n + 3) + j : j * (n + 3) + i);
  for (let p = 0; p < n; p++) {
    const px = X[p];
    const py = Y[p];
    const keep: Tri[] = [];
    const bad: Tri[] = [];
    for (const t of tris) {
      const dx = px - t.cx;
      const dy = py - t.cy;
      if (dx * dx + dy * dy <= t.r2 * (1 + 1e-12)) bad.push(t);
      else keep.push(t);
    }
    edgeCount.clear();
    for (const t of bad) {
      for (const [i, j] of [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ]) {
        const k = key(i, j);
        edgeCount.set(k, (edgeCount.get(k) ?? 0) + 1);
      }
    }
    for (const t of bad) {
      for (const [i, j] of [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ]) {
        if (edgeCount.get(key(i, j)) === 1) keep.push(make(i, j, p));
      }
    }
    tris = keep;
  }
  const out: Array<[number, number, number]> = [];
  for (const t of tris) if (t.a < n && t.b < n && t.c < n) out.push([t.a, t.b, t.c]);
  return out;
}

/** Convex hull (monotone chain) of x/z points, counter-clockwise. */
export function convexHull(points: ReadonlyArray<P2>): P2[] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p.slice();
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: P2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: P2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

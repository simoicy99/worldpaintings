import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { delaunay } from '../../atelier/relief';
import { CAM, SRC } from './plan';
import type { PX } from './traces';

/**
 * A painted form carved as a closed solid between two depth fields along the painter's rays.
 *
 * The traced contour is filled with an even Delaunay mesh in source pixels. Every point keeps its
 * own ray, so seen from the painter the silhouette is exactly the traced one; its front lies at
 * mid - front * p and its back at mid + back * p, where p rounds from 0 on the contour to 1 at
 * `round` metres inside it (a circular section where the form is narrow). `mid`, `front`, `back`
 * and `round` vary over the image, which is how an arm reaches back to the table, a chin is thin
 * and a skirt is deep. With `floorY` no point goes below that height: the hem and the hand rest.
 */
export interface CarveSpec {
  name: string;
  outline: ReadonlyArray<PX>;
  /** mesh spacing in source pixels */
  cell: number;
  mid(u: number, v: number): number;
  front(u: number, v: number): number;
  back(u: number, v: number): number;
  round(u: number, v: number): number;
  /**
   * rounds over at least this fraction of the row's own half width (its deepest inscribed point),
   * so a broad form (a back, a skirt) is an elliptic section rather than a slab with rounded rims
   */
  rowRound?: number;
  floorY?: number;
  /** fill index (FILL_ORDER) for a point of the front (back = false) or back sheet */
  fill(u: number, v: number, back: boolean): number;
}

export interface Carved {
  geometry: THREE.BufferGeometry;
  /** world point on the front (painter-facing) surface through source pixel (x, y) */
  front(x: number, y: number): THREE.Vector3;
  /** world point on the back surface through source pixel (x, y) */
  back(x: number, y: number): THREE.Vector3;
}

type P2 = [number, number];

function area(r: ReadonlyArray<P2>): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}

function inside(r: ReadonlyArray<P2>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function edgeDistance(r: ReadonlyArray<P2>, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, ay] = r[j];
    const [bx, by] = r[i];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
    const ex = ax + dx * t - x;
    const ey = ay + dy * t - y;
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
}

function resample(r: ReadonlyArray<P2>, step: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < r.length; i++) {
    const a = r[i];
    const b = r[(i + 1) % r.length];
    const k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let j = 0; j < k; j++) out.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]);
  }
  return out;
}

/** metres per source pixel at forward depth d (near the frame centre) */
export const metresPerPx = (d: number): number => (2 * Math.tan((CAM.fov * Math.PI) / 360) * d) / SRC.h;

/** forward depth at which the painter's ray through source pixel (x, y) reaches height y0 */
export function depthAtHeight(a: AtelierContext, x: number, y: number, y0: number): number {
  const d = a.pixel(x / SRC.w, y / SRC.h, 1).sub(a.eye);
  return d.y < -1e-6 ? (y0 - a.eye.y) / d.y : Infinity;
}

export function carve(a: AtelierContext, s: CarveSpec): Carved {
  let ring: P2[] = s.outline.map(([x, y]) => [x, y]);
  if (area(ring) < 0) ring = ring.slice().reverse();
  const boundary = resample(ring, s.cell * 0.8);
  const nb = boundary.length;
  const xs: number[] = boundary.map((p) => p[0]);
  const ys: number[] = boundary.map((p) => p[1]);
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
  const rowH = s.cell * 0.866;
  let row = 0;
  for (let y = minY + rowH * 0.5; y < maxY; y += rowH, row++) {
    for (let x = minX + (row % 2 ? s.cell * 0.5 : s.cell * 0.25); x < maxX; x += s.cell) {
      if (!inside(ring, x, y) || edgeDistance(boundary, x, y) < s.cell * 0.45) continue;
      xs.push(x);
      ys.push(y);
    }
  }
  const n = xs.length;
  // the deepest inscribed distance of each row (source pixels), smoothed over neighbouring rows
  const rowHalf: number[] = new Array(row).fill(0);
  for (let i = nb; i < n; i++) {
    const r = Math.min(row - 1, Math.max(0, Math.round((ys[i] - minY - rowH * 0.5) / rowH)));
    rowHalf[r] = Math.max(rowHalf[r], edgeDistance(boundary, xs[i], ys[i]));
  }
  const rowSm = rowHalf.map((_, r) => {
    let acc = 0;
    let w = 0;
    for (let k = -3; k <= 3; k++) {
      const q = rowHalf[r + k];
      if (q === undefined || q <= 0) continue;
      const g = Math.exp(-(k * k) / 4);
      acc += q * g;
      w += g;
    }
    return w > 0 ? acc / w : s.cell;
  });
  const halfAt = (y: number): number => {
    const f = (y - minY - rowH * 0.5) / rowH;
    const r0 = Math.min(row - 1, Math.max(0, Math.floor(f)));
    const r1 = Math.min(row - 1, r0 + 1);
    const t = Math.min(1, Math.max(0, f - r0));
    return (rowSm[r0] ?? s.cell) * (1 - t) + (rowSm[r1] ?? s.cell) * t;
  };
  // keep the triangles inside the contour, all wound the same way in the image
  const tris = delaunay(xs, ys)
    .filter((t) => inside(ring, (xs[t[0]] + xs[t[1]] + xs[t[2]]) / 3, (ys[t[0]] + ys[t[1]] + ys[t[2]]) / 3))
    .map(([i0, i1, i2]): [number, number, number] =>
      (xs[i1] - xs[i0]) * (ys[i2] - ys[i0]) - (ys[i1] - ys[i0]) * (xs[i2] - xs[i0]) < 0 ? [i0, i2, i1] : [i0, i1, i2],
    );

  const depths = (x: number, y: number, dist: number): [number, number, number] => {
    const u = x / SRC.w;
    const v = y / SRC.h;
    const m = s.mid(u, v);
    const g = s.floorY === undefined ? Infinity : depthAtHeight(a, x, y, s.floorY);
    const R = Math.max(1e-3, s.round(u, v), s.rowRound ? s.rowRound * halfAt(y) * metresPerPx(m) : 0);
    const t = Math.min(1, (dist * metresPerPx(m)) / R);
    const p = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
    const f = Math.min(m - s.front(u, v) * p, g);
    const b = Math.min(m + s.back(u, v) * p, g);
    return [Math.min(m, g), f, Math.max(f + 1e-4, b)];
  };

  const nBack = n - nb;
  const pos = new Float32Array((n + nBack) * 3);
  const fill = new Float32Array(n + nBack);
  const v3 = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const dist = i < nb ? 0 : edgeDistance(boundary, xs[i], ys[i]);
    const [rim, f, b] = depths(xs[i], ys[i], dist);
    const u = xs[i] / SRC.w;
    const v = ys[i] / SRC.h;
    a.pixel(u, v, i < nb ? rim : f).toArray(pos, i * 3);
    fill[i] = s.fill(u, v, false);
    if (i >= nb) {
      const k = n + (i - nb);
      v3.copy(a.pixel(u, v, b)).toArray(pos, k * 3);
      fill[k] = s.fill(u, v, true);
    }
  }
  const backIndex = (i: number): number => (i < nb ? i : n + (i - nb));
  // orient the front toward the painter
  let flip = false;
  if (tris.length) {
    const [i0, i1, i2] = tris[Math.floor(tris.length / 2)];
    const p0 = new THREE.Vector3().fromArray(pos, i0 * 3);
    const e1 = new THREE.Vector3().fromArray(pos, i1 * 3).sub(p0);
    const e2 = new THREE.Vector3().fromArray(pos, i2 * 3).sub(p0);
    flip = e1.cross(e2).dot(a.eye.clone().sub(p0)) < 0;
  }
  const idx: number[] = [];
  for (const [i0, i1, i2] of tris) {
    if (flip) idx.push(i0, i2, i1, backIndex(i0), backIndex(i1), backIndex(i2));
    else idx.push(i0, i1, i2, backIndex(i0), backIndex(i2), backIndex(i1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('aFill', new THREE.BufferAttribute(fill, 1));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.name = s.name;

  const at = (x: number, y: number, which: 1 | 2): THREE.Vector3 => {
    const dist = inside(boundary, x, y) ? edgeDistance(boundary, x, y) : 0;
    return a.pixel(x / SRC.w, y / SRC.h, depths(x, y, dist)[which]);
  };
  return { geometry, front: (x, y) => at(x, y, 1), back: (x, y) => at(x, y, 2) };
}

/** piecewise-linear lookup through [x, y] knots (clamped) */
export function lin(x: number, k: ReadonlyArray<readonly [number, number]>): number {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][0]) {
      const t = (x - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
      return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * t;
    }
  }
  return k[k.length - 1][1];
}

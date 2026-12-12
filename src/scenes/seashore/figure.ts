import * as THREE from 'three';
import type { Sdf, UV, V3 } from './studio';

/* ------------------------------------------------------------------ closed surfaces from solids */

/**
 * Surface nets: a closed, smooth, indexed mesh of the zero set of `sdf` inside
 * the box [lo, hi], sampled every `cell` metres. One vertex per crossed cell,
 * placed at the mean of its edge crossings and then pulled onto the surface
 * along the gradient, so curls, frills and fingers keep their own shape.
 */
export function surfaceNets(sdf: Sdf, lo: V3, hi: V3, cell: number): THREE.BufferGeometry {
  const nx = Math.max(2, Math.ceil((hi[0] - lo[0]) / cell));
  const ny = Math.max(2, Math.ceil((hi[1] - lo[1]) / cell));
  const nz = Math.max(2, Math.ceil((hi[2] - lo[2]) / cell));
  const sx = nx + 1;
  const sxy = sx * (ny + 1);
  const field = new Float32Array(sxy * (nz + 1));
  // a coarse pass first: far from the surface the coarse value stands in for the fine one
  const C4 = 4;
  const cx = Math.ceil(nx / C4) + 1;
  const cy = Math.ceil(ny / C4) + 1;
  const cz = Math.ceil(nz / C4) + 1;
  const coarse = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) coarse[(k * cy + j) * cx + i] = sdf(lo[0] + i * C4 * cell, lo[1] + j * C4 * cell, lo[2] + k * C4 * cell);
  const far = C4 * cell * 1.8;
  for (let k = 0; k <= nz; k++) {
    const z = lo[2] + k * cell;
    const kc = Math.round(k / C4);
    for (let j = 0; j <= ny; j++) {
      const y = lo[1] + j * cell;
      const jc = Math.round(j / C4);
      for (let i = 0; i <= nx; i++) {
        const onBorder = i === 0 || j === 0 || k === 0 || i === nx || j === ny || k === nz;
        const near = coarse[(kc * cy + jc) * cx + Math.round(i / C4)];
        const f = Math.abs(near) > far ? near : sdf(lo[0] + i * cell, y, z);
        // the box border is always outside, so every surface closes
        field[k * sxy + j * sx + i] = onBorder ? Math.max(cell, f) : f;
      }
    }
  }
  const cid = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const corner = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
    [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const d = new Float32Array(8);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [a, b, e] = corner[c];
          d[c] = field[(k + e) * sxy + (j + b) * sx + i + a];
          if (d[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let ax = 0;
        let ay = 0;
        let az = 0;
        let n = 0;
        for (const [p, q] of edges) {
          if (d[p] < 0 === d[q] < 0) continue;
          const t = d[p] / (d[p] - d[q]);
          const [pa, pb, pe] = corner[p];
          const [qa, qb, qe] = corner[q];
          ax += pa + (qa - pa) * t;
          ay += pb + (qb - pb) * t;
          az += pe + (qe - pe) * t;
          n++;
        }
        cid[(k * ny + j) * nx + i] = pos.length / 3;
        pos.push(lo[0] + (i + ax / n) * cell, lo[1] + (j + ay / n) * cell, lo[2] + (k + az / n) * cell);
      }
    }
  }
  // pull each vertex onto the zero set (two Newton steps on a central-difference gradient)
  const h = cell * 0.25;
  for (let v = 0; v < pos.length; v += 3) {
    let x = pos[v];
    let y = pos[v + 1];
    let z = pos[v + 2];
    for (let it = 0; it < 2; it++) {
      const f = sdf(x, y, z);
      const gx = (sdf(x + h, y, z) - sdf(x - h, y, z)) / (2 * h);
      const gy = (sdf(x, y + h, z) - sdf(x, y - h, z)) / (2 * h);
      const gz = (sdf(x, y, z + h) - sdf(x, y, z - h)) / (2 * h);
      const g2 = gx * gx + gy * gy + gz * gz;
      if (g2 < 1e-8) break;
      let sx2 = (f * gx) / g2;
      let sy2 = (f * gy) / g2;
      let sz2 = (f * gz) / g2;
      const l = Math.hypot(sx2, sy2, sz2);
      // never leave the neighbourhood of the cell
      if (l > cell * 0.6) {
        sx2 *= (cell * 0.6) / l;
        sy2 *= (cell * 0.6) / l;
        sz2 *= (cell * 0.6) / l;
      }
      x -= sx2;
      y -= sy2;
      z -= sz2;
    }
    pos[v] = x;
    pos[v + 1] = y;
    pos[v + 2] = z;
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, e: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || e < 0) return;
    // outward winding: counter-clockwise seen from outside
    if (flip) idx.push(a, b, c, b, e, c);
    else idx.push(a, c, b, b, c, e);
  };
  const C = (i: number, j: number, k: number) => (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : cid[(k * ny + j) * nx + i]);
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const f0 = field[(k + 1) * sxy + (j + 1) * sx + i + 1];
        const inside0 = f0 < 0;
        // edge along x from grid point (i, j+1, k+1) to (i+1, j+1, k+1) is shared by cells (i, j..j+1, k..k+1)
        if (i + 2 <= nx) {
          const f1 = field[(k + 1) * sxy + (j + 1) * sx + i + 2];
          if (inside0 !== f1 < 0) quad(C(i + 1, j, k), C(i + 1, j + 1, k), C(i + 1, j, k + 1), C(i + 1, j + 1, k + 1), inside0);
        }
        if (j + 2 <= ny) {
          const f1 = field[(k + 1) * sxy + (j + 2) * sx + i + 1];
          if (inside0 !== f1 < 0) quad(C(i, j + 1, k), C(i, j + 1, k + 1), C(i + 1, j + 1, k), C(i + 1, j + 1, k + 1), inside0);
        }
        if (k + 2 <= nz) {
          const f1 = field[(k + 2) * sxy + (j + 1) * sx + i + 1];
          if (inside0 !== f1 < 0) quad(C(i, j, k + 1), C(i + 1, j, k + 1), C(i, j + 1, k + 1), C(i + 1, j + 1, k + 1), inside0);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ the painted silhouette as a cone */

/** Signed distance (pixels of the mask, negative inside) to a set of traced contours. */
export class OutlineField {
  readonly w: number;
  readonly h: number;
  readonly dist: Float32Array;

  constructor(rings: UV[][], w: number, h: number) {
    this.w = w;
    this.h = h;
    const inside = new Uint8Array(w * h);
    for (const ring of rings) {
      // scanline fill of each ring (even-odd per ring, rings united)
      for (let y = 0; y < h; y++) {
        const v = (y + 0.5) / h;
        const xs: number[] = [];
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [ui, vi] = ring[i];
          const [uj, vj] = ring[j];
          if (vi > v !== vj > v) xs.push(((uj - ui) * (v - vi)) / (vj - vi) + ui);
        }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          const x0 = Math.max(0, Math.ceil(xs[k] * w - 0.5));
          const x1 = Math.min(w - 1, Math.floor(xs[k + 1] * w - 0.5));
          for (let x = x0; x <= x1; x++) inside[y * w + x] = 1;
        }
      }
    }
    const din = chamfer(inside, w, h, 1);
    const dout = chamfer(inside, w, h, 0);
    this.dist = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) this.dist[i] = inside[i] ? -din[i] + 0.5 : dout[i] - 0.5;
  }

  /** bilinear signed distance at image point (u, v), in mask pixels */
  at(u: number, v: number): number {
    const x = Math.min(this.w - 1.001, Math.max(0, u * this.w - 0.5));
    const y = Math.min(this.h - 1.001, Math.max(0, v * this.h - 0.5));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const i = y0 * this.w + x0;
    const d = this.dist;
    return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + this.w] * (1 - fx) + d[i + this.w + 1] * fx) * fy;
  }
}

/** Two-pass 3-4 chamfer distance (in pixels) to the nearest pixel whose value differs from `of`. */
function chamfer(inside: Uint8Array, w: number, h: number, of: number): Float32Array {
  const big = 1e6;
  const d = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) d[i] = inside[i] === of ? big : 0;
  const a = 1;
  const b = Math.SQRT2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      let m = d[i];
      if (x > 0) m = Math.min(m, d[i - 1] + a);
      if (y > 0) {
        m = Math.min(m, d[i - w] + a);
        if (x > 0) m = Math.min(m, d[i - w - 1] + b);
        if (x < w - 1) m = Math.min(m, d[i - w + 1] + b);
      }
      d[i] = m;
    }
  }
  for (let y = h - 1; y >= 0; y--) {
    for (let x = w - 1; x >= 0; x--) {
      const i = y * w + x;
      if (d[i] === 0) continue;
      let m = d[i];
      if (x < w - 1) m = Math.min(m, d[i + 1] + a);
      if (y < h - 1) {
        m = Math.min(m, d[i + w] + a);
        if (x < w - 1) m = Math.min(m, d[i + w + 1] + b);
        if (x > 0) m = Math.min(m, d[i + w - 1] + b);
      }
      d[i] = m;
    }
  }
  return d;
}

export interface PainterView {
  eye: THREE.Vector3;
  project(p: THREE.Vector3): { u: number; v: number } | null;
  size: { width: number; height: number; aspect: number };
}

/**
 * A solid kept inside the painted silhouette: what lies on a painter ray
 * outside the traced contours (let out by `grow` mask pixels) is cut away, so
 * from the painter's eye the volume never shows beyond what was painted.
 * Beyond the frame nothing is cut.
 */
export function withinSilhouette(solid: Sdf, field: OutlineField, view: PainterView, tanH: number, grow: number): Sdf {
  const p = new THREE.Vector3();
  const eye = view.eye;
  return (x, y, z) => {
    const s = solid(x, y, z);
    if (s > 0.03) return s;
    p.set(x, y, z);
    const q = view.project(p);
    if (!q || q.u < 0.002 || q.u > 0.998 || q.v < 0.002 || q.v > 0.998) return s;
    // metres per mask pixel at this distance from the painter
    const dist = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
    const mpp = (2 * tanH * dist) / field.w;
    const c = (field.at(q.u, q.v) - grow) * mpp;
    return Math.max(s, c);
  };
}

/** First point where the painter ray through (u, v) enters `solid`, searched between two forward depths. */
export function firstHit(solid: Sdf, pixel: (u: number, v: number, d: number) => THREE.Vector3, u: number, v: number, near: number, far: number, step = 0.002): THREE.Vector3 | null {
  let prev = near;
  for (let t = near; t <= far; t += step) {
    const p = pixel(u, v, t);
    if (solid(p.x, p.y, p.z) < 0) {
      let lo = prev;
      let hi = t;
      for (let k = 0; k < 14; k++) {
        const m = (lo + hi) / 2;
        const q = pixel(u, v, m);
        if (solid(q.x, q.y, q.z) < 0) hi = m;
        else lo = m;
      }
      return pixel(u, v, hi);
    }
    prev = t;
  }
  return null;
}

/**
 * Solid figures from smooth implicit primitives, meshed with surface nets.
 *
 * A figure is a list of primitives (ellipsoids, tapered limbs, bell skirts),
 * each tagged with the paint it wears. They are joined with a smooth minimum,
 * so a wrist runs into its hand and a neck into its head without a crease or
 * a gap, and the joined body is meshed once as one closed surface.
 */

export type V3 = [number, number, number];

export interface Prim {
  /** distance estimate (negative inside) */
  d(x: number, y: number, z: number): number;
  part: number;
  /** blend radius with what was joined before */
  k: number;
  min: V3;
  max: V3;
}

/* ------------------------------------------------------------------ primitives */

/** Ellipsoid with its own axes (unit vectors ax, ay, az) and radii. */
export function ellipsoid(c: V3, r: V3, part: number, k = 0.02, axes?: [V3, V3, V3]): Prim {
  const [ax, ay, az] = axes ?? [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const m = Math.min(r[0], r[1], r[2]);
  const R = Math.max(r[0], r[1], r[2]);
  return {
    d(x, y, z) {
      const dx = x - c[0];
      const dy = y - c[1];
      const dz = z - c[2];
      const lx = (dx * ax[0] + dy * ax[1] + dz * ax[2]) / r[0];
      const ly = (dx * ay[0] + dy * ay[1] + dz * ay[2]) / r[1];
      const lz = (dx * az[0] + dy * az[1] + dz * az[2]) / r[2];
      return (Math.sqrt(lx * lx + ly * ly + lz * lz) - 1) * m;
    },
    part,
    k,
    min: [c[0] - R, c[1] - R, c[2] - R],
    max: [c[0] + R, c[1] + R, c[2] + R],
  };
}

/** Tapered round limb from a (radius ra) to b (radius rb). */
export function limb(a: V3, b: V3, ra: number, rb: number, part: number, k = 0.02): Prim {
  const bx = b[0] - a[0];
  const by = b[1] - a[1];
  const bz = b[2] - a[2];
  const l2 = Math.max(1e-9, bx * bx + by * by + bz * bz);
  const R = Math.max(ra, rb);
  return {
    d(x, y, z) {
      const px = x - a[0];
      const py = y - a[1];
      const pz = z - a[2];
      let t = (px * bx + py * by + pz * bz) / l2;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = px - bx * t;
      const qy = py - by * t;
      const qz = pz - bz * t;
      return Math.sqrt(qx * qx + qy * qy + qz * qz) - (ra + (rb - ra) * t);
    },
    part,
    k,
    min: [Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R],
    max: [Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R],
  };
}

/** A limb through several joints, each with its own radius. */
export function chain(pts: V3[], radii: number[], part: number, k = 0.02): Prim[] {
  const out: Prim[] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push(limb(pts[i], pts[i + 1], radii[i], radii[i + 1], part, k));
  return out;
}

/**
 * Bell skirt (the practice tutu): a solid of revolution about `axis` (unit,
 * pointing down from the waist), radius growing from `rTop` at the waist to
 * `rHem` at `drop`, its hem frothed by `froth` metres of ruffle, and lifted on
 * the side `lift` points to (tutus ride up behind when a dancer bends).
 */
export function bell(waist: V3, axis: V3, rTop: number, rHem: number, drop: number, part: number, o: { k?: number; froth?: number; seed?: number; lift?: V3; flare?: number } = {}): Prim {
  const froth = o.froth ?? 0.03;
  const seed = o.seed ?? 0;
  const flare = o.flare ?? 0.62;
  // frame: axis down, two perpendiculars
  const ay = axis;
  const tmp: V3 = Math.abs(ay[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const ax = norm(cross(tmp, ay));
  const az = cross(ay, ax);
  const lift = o.lift ? norm(o.lift) : null;
  const R = rHem * 1.25 + froth;
  return {
    d(x, y, z) {
      const dx = x - waist[0];
      const dy = y - waist[1];
      const dz = z - waist[2];
      const h = dx * ay[0] + dy * ay[1] + dz * ay[2]; // down the axis
      const lx = dx * ax[0] + dy * ax[1] + dz * ax[2];
      const lz = dx * az[0] + dy * az[1] + dz * az[2];
      const rho = Math.sqrt(lx * lx + lz * lz);
      const ang = Math.atan2(lz, lx);
      let hemAt = drop;
      if (lift && rho > 1e-4) {
        const ux = (lx * (lift[0] * ax[0] + lift[1] * ax[1] + lift[2] * ax[2]) + lz * (lift[0] * az[0] + lift[1] * az[1] + lift[2] * az[2])) / rho;
        hemAt = drop * (1 - 0.28 * Math.max(0, ux));
      }
      const f = Math.min(1, Math.max(0, h / hemAt));
      const ruffle = 1 + 0.08 * Math.sin(ang * 9 + seed) + 0.05 * Math.sin(ang * 17 + seed * 2.3) + 0.03 * Math.sin(ang * 29 + seed);
      const r = (rTop + (rHem - rTop) * Math.pow(f, flare)) * (f > 0.2 ? ruffle : 1 + (ruffle - 1) * f * 5);
      // hem undercut: the tulle is a shell, hollow underneath up to the legs
      const hem = hemAt * (1 + 0.04 * Math.sin(ang * 7 + seed * 1.3));
      const under = hem * 0.55 + (hem * 0.45) * Math.min(1, rho / Math.max(1e-3, r));
      const side = (rho - r) * 0.85;
      const top = -h - 0.01;
      const bottom = h - under;
      return Math.max(side, top, bottom);
    },
    part,
    k: o.k ?? 0.03,
    min: [waist[0] - R - drop, waist[1] - R - drop, waist[2] - R - drop],
    max: [waist[0] + R + drop, waist[1] + R + drop, waist[2] + R + drop],
  };
}

/* ------------------------------------------------------------------ vector helpers */

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const len = (a: V3): number => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* ------------------------------------------------------------------ noise */

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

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

/* ------------------------------------------------------------------ the joined field */

export class Field {
  readonly min: V3 = [Infinity, Infinity, Infinity];
  readonly max: V3 = [-Infinity, -Infinity, -Infinity];
  /** surface roughness per part: [amplitude m, lump size m] */
  rough: Record<number, [number, number]> = {};
  part = -1;
  readonly prims: Prim[];

  constructor(prims: Prim[]) {
    this.prims = prims;
    for (const p of prims) {
      for (let i = 0; i < 3; i++) {
        this.min[i] = Math.min(this.min[i], p.min[i]);
        this.max[i] = Math.max(this.max[i], p.max[i]);
      }
    }
  }

  /** joined distance; sets `part` to the nearest primitive's part */
  d(x: number, y: number, z: number): number {
    let d = Infinity;
    let best = Infinity;
    let part = -1;
    let outside = Infinity;
    const prims = this.prims;
    for (let i = 0; i < prims.length; i++) {
      const p = prims[i];
      const m = p.k + 0.02;
      const ox = Math.max(p.min[0] - m - x, 0, x - p.max[0] - m);
      const oy = Math.max(p.min[1] - m - y, 0, y - p.max[1] - m);
      const oz = Math.max(p.min[2] - m - z, 0, z - p.max[2] - m);
      if (ox > 0 || oy > 0 || oz > 0) {
        const o = Math.sqrt(ox * ox + oy * oy + oz * oz) + m;
        if (o < outside) outside = o;
        continue;
      }
      const e = p.d(x, y, z);
      if (e < best) {
        best = e;
        part = p.part;
      }
      if (d === Infinity) d = e;
      else {
        const k = p.k;
        if (k <= 0) d = Math.min(d, e);
        else {
          const h = Math.max(0, k - Math.abs(d - e)) / k;
          d = Math.min(d, e) - h * h * k * 0.25;
        }
      }
    }
    this.part = part;
    if (d === Infinity) return outside;
    const r = this.rough[part];
    if (r && d < r[0] * 3 + 0.02) {
      const s = r[1];
      d -= r[0] * (noise3(x / s, y / s, z / s) + 0.5 * noise3((2.3 * x) / s + 7, (2.3 * y) / s, (2.3 * z) / s) - 0.75);
    }
    return Math.min(d, outside);
  }
}

export interface Meshed {
  /** non-indexed triangles */
  pos: Float32Array;
  nrm: Float32Array;
  part: Uint8Array;
}

/**
 * Surface nets over a grid of cell `h`: one vertex per cell the surface
 * crosses (at the mean of its edge crossings), one quad per crossed edge.
 * Blocks far from the surface are skipped with a single sample.
 */
export function surfaceNets(f: Field, h: number): Meshed {
  const pad = 2 * h;
  const o: V3 = [f.min[0] - pad, f.min[1] - pad, f.min[2] - pad];
  const nx = Math.ceil((f.max[0] - f.min[0] + 2 * pad) / h) + 1;
  const ny = Math.ceil((f.max[1] - f.min[1] + 2 * pad) / h) + 1;
  const nz = Math.ceil((f.max[2] - f.min[2] + 2 * pad) / h) + 1;
  const idx = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const val = new Float32Array(nx * ny * nz);
  const B = 6;
  const reach = Math.sqrt(3) * (B / 2) * h * 1.5 + h;
  for (let k0 = 0; k0 < nz; k0 += B) {
    for (let j0 = 0; j0 < ny; j0 += B) {
      for (let i0 = 0; i0 < nx; i0 += B) {
        const c = f.d(o[0] + (i0 + (B - 1) / 2) * h, o[1] + (j0 + (B - 1) / 2) * h, o[2] + (k0 + (B - 1) / 2) * h);
        const far = Math.abs(c) > reach;
        const k1 = Math.min(nz, k0 + B);
        const j1 = Math.min(ny, j0 + B);
        const i1 = Math.min(nx, i0 + B);
        for (let k = k0; k < k1; k++) {
          for (let j = j0; j < j1; j++) {
            for (let i = i0; i < i1; i++) {
              const n = idx(i, j, k);
              if (far) val[n] = c;
              else val[n] = f.d(o[0] + i * h, o[1] + j * h, o[2] + k * h);
            }
          }
        }
      }
    }
  }
  // vertices
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const vp: number[] = [];
  const corner = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const v = val[idx(i + corner[c][0], j + corner[c][1], k + corner[c][2])];
          cv[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of edges) {
          const va = cv[a];
          const vb = cv[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          sx += corner[a][0] + (corner[b][0] - corner[a][0]) * t;
          sy += corner[a][1] + (corner[b][1] - corner[a][1]) * t;
          sz += corner[a][2] + (corner[b][2] - corner[a][2]) * t;
          n++;
        }
        vid[idx(i, j, k)] = vp.length / 3;
        vp.push(o[0] + (i + sx / n) * h, o[1] + (j + sy / n) * h, o[2] + (k + sz / n) * h);
      }
    }
  }
  // quads across crossed edges
  const tris: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) tris.push(a, c, b, a, d, c);
    else tris.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const v0 = val[idx(i, j, k)];
        const in0 = v0 < 0;
        // x edge
        if (in0 !== val[idx(i + 1, j, k)] < 0) quad(vid[idx(i, j - 1, k - 1)], vid[idx(i, j, k - 1)], vid[idx(i, j, k)], vid[idx(i, j - 1, k)], !in0);
        if (in0 !== val[idx(i, j + 1, k)] < 0) quad(vid[idx(i - 1, j, k - 1)], vid[idx(i - 1, j, k)], vid[idx(i, j, k)], vid[idx(i, j, k - 1)], !in0);
        if (in0 !== val[idx(i, j, k + 1)] < 0) quad(vid[idx(i - 1, j - 1, k)], vid[idx(i, j - 1, k)], vid[idx(i, j, k)], vid[idx(i - 1, j, k)], !in0);
      }
    }
  }
  // per-vertex normal (field gradient) and part
  const nv = vp.length / 3;
  const vn = new Float32Array(nv * 3);
  const e = h * 0.5;
  for (let v = 0; v < nv; v++) {
    const x = vp[v * 3];
    const y = vp[v * 3 + 1];
    const z = vp[v * 3 + 2];
    const gx = f.d(x + e, y, z) - f.d(x - e, y, z);
    const gy = f.d(x, y + e, z) - f.d(x, y - e, z);
    const gz = f.d(x, y, z + e) - f.d(x, y, z - e);
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    vn.set([gx / l, gy / l, gz / l], v * 3);
  }
  const pos = new Float32Array(tris.length * 3);
  const nrm = new Float32Array(tris.length * 3);
  const part = new Uint8Array(tris.length);
  for (let t = 0; t < tris.length; t += 3) {
    // a face takes the part nearest its centre, so a hairline or a ribbon edge runs clean
    const i0 = tris[t] * 3;
    const i1 = tris[t + 1] * 3;
    const i2 = tris[t + 2] * 3;
    f.d((vp[i0] + vp[i1] + vp[i2]) / 3, (vp[i0 + 1] + vp[i1 + 1] + vp[i2 + 1]) / 3, (vp[i0 + 2] + vp[i1 + 2] + vp[i2 + 2]) / 3);
    const p = Math.max(0, f.part);
    for (let q = 0; q < 3; q++) {
      const v = tris[t + q];
      pos.set([vp[v * 3], vp[v * 3 + 1], vp[v * 3 + 2]], (t + q) * 3);
      nrm.set([vn[v * 3], vn[v * 3 + 1], vn[v * 3 + 2]], (t + q) * 3);
      part[t + q] = p;
    }
  }
  return { pos, nrm, part };
}

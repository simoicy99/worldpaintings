import * as THREE from 'three';

/**
 * Continuous sculpted volumes for the card players.
 *
 * A figure is a signed distance field: tapered limbs, ellipsoids and rounded blocks melted
 * together with a smooth minimum (shoulder into sleeve, thigh into seat, hem into skirt), cut
 * where they must not pass (the table) and meshed once by surface nets, every vertex settled onto
 * the true surface with a Newton step and given the field's gradient as its normal. Each primitive
 * carries a region (garment, skin, hair) so the mesh knows which cloth every vertex belongs to.
 */

export type V3 = THREE.Vector3 | readonly [number, number, number];

const v = (p: V3): [number, number, number] => (Array.isArray(p) ? [p[0], p[1], p[2]] : [(p as THREE.Vector3).x, (p as THREE.Vector3).y, (p as THREE.Vector3).z]);

export interface Prim {
  /** signed distance (metres), negative inside */
  d(x: number, y: number, z: number): number;
  /** axis-aligned bounds of the primitive's surface */
  min: [number, number, number];
  max: [number, number, number];
  /** smooth-union radius with what was added before it */
  k: number;
  region: number;
  /** subtracts instead of adding */
  cut?: boolean;
}

/** fold / drape relief added to a primitive's distance (metres; keep it small) */
export type Disp = (x: number, y: number, z: number) => number;

interface Opt {
  k?: number;
  region?: number;
  disp?: Disp;
  cut?: boolean;
}

function finish(d: Prim['d'], min: [number, number, number], max: [number, number, number], o: Opt, pad = 0): Prim {
  const g = pad + (o.disp ? 0.02 : 0);
  const dd = o.disp ? ((x: number, y: number, z: number) => d(x, y, z) + o.disp!(x, y, z)) : d;
  return { d: dd, min: [min[0] - g, min[1] - g, min[2] - g], max: [max[0] + g, max[1] + g, max[2] + g], k: o.k ?? 0.03, region: o.region ?? 0, cut: o.cut };
}

/** tapered round limb from a (radius ra) to b (radius rb): exact round-cone distance */
export function cone(A: V3, B: V3, ra: number, rb: number, o: Opt = {}): Prim {
  const [ax, ay, az] = v(A);
  const [bx, by, bz] = v(B);
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const l2 = Math.max(1e-10, bax * bax + bay * bay + baz * baz);
  const len = Math.sqrt(l2);
  // the round cone needs |ra - rb| < length
  if (Math.abs(ra - rb) > len * 0.98) {
    if (ra > rb) rb = ra - len * 0.98;
    else ra = rb - len * 0.98;
  }
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const d = (x: number, y: number, z: number): number => {
    const pax = x - ax;
    const pay = y - ay;
    const paz = z - az;
    const yy = pax * bax + pay * bay + paz * baz;
    const zz = yy - l2;
    const qx = pax * l2 - bax * yy;
    const qy = pay * l2 - bay * yy;
    const qz = paz * l2 - baz * yy;
    const x2 = qx * qx + qy * qy + qz * qz;
    const y2 = yy * yy * l2;
    const z2 = zz * zz * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - ra;
  };
  const r = Math.max(ra, rb);
  return finish(d, [Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.min(az, bz) - r], [Math.max(ax, bx) + r, Math.max(ay, by) + r, Math.max(az, bz) + r], o);
}

/** a chain of round cones through joints (arm, leg, spine), each joint melted into the next */
export function chain(pts: V3[], radii: number[], o: Opt = {}): Prim[] {
  const out: Prim[] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push(cone(pts[i], pts[i + 1], radii[Math.min(i, radii.length - 1)], radii[Math.min(i + 1, radii.length - 1)], { ...o, k: i === 0 ? o.k : Math.min(o.k ?? 0.03, 0.02) }));
  return out;
}

/** orthonormal frame from a forward direction and an up hint */
export function frame(fwd: V3, up: V3 = [0, 1, 0]): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const f = new THREE.Vector3(...v(fwd)).normalize();
  const u0 = new THREE.Vector3(...v(up));
  const s = new THREE.Vector3().crossVectors(f, u0).normalize();
  const u = new THREE.Vector3().crossVectors(s, f).normalize();
  return [s, u, f];
}

/**
 * Ellipsoid with semi-axes r along the frame axes [side, up, fwd] (default world x, y, z).
 * Inigo Quilez's bound: exact on the surface, good enough off it for meshing.
 */
export function ellipsoid(C: V3, r: [number, number, number], o: Opt & { axes?: [THREE.Vector3, THREE.Vector3, THREE.Vector3] } = {}): Prim {
  const [cx, cy, cz] = v(C);
  const ax = o.axes ?? [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const m = ax.flatMap((a) => [a.x, a.y, a.z]);
  const [r0, r1, r2] = r;
  const d = (x: number, y: number, z: number): number => {
    const px = x - cx;
    const py = y - cy;
    const pz = z - cz;
    const lx = px * m[0] + py * m[1] + pz * m[2];
    const ly = px * m[3] + py * m[4] + pz * m[5];
    const lz = px * m[6] + py * m[7] + pz * m[8];
    const k0 = Math.hypot(lx / r0, ly / r1, lz / r2);
    const k1 = Math.hypot(lx / (r0 * r0), ly / (r1 * r1), lz / (r2 * r2));
    return k1 < 1e-9 ? -Math.min(r0, r1, r2) : (k0 * (k0 - 1)) / k1;
  };
  const R = Math.max(r0, r1, r2);
  return finish(d, [cx - R, cy - R, cz - R], [cx + R, cy + R, cz + R], o);
}

/** rounded block: half sizes h along the frame axes [side, up, fwd], corner radius `round` */
export function block(C: V3, h: [number, number, number], round: number, o: Opt & { axes?: [THREE.Vector3, THREE.Vector3, THREE.Vector3] } = {}): Prim {
  const [cx, cy, cz] = v(C);
  const ax = o.axes ?? [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
  const m = ax.flatMap((a) => [a.x, a.y, a.z]);
  const bx = Math.max(0, h[0] - round);
  const by = Math.max(0, h[1] - round);
  const bz = Math.max(0, h[2] - round);
  const d = (x: number, y: number, z: number): number => {
    const px = x - cx;
    const py = y - cy;
    const pz = z - cz;
    const qx = Math.abs(px * m[0] + py * m[1] + pz * m[2]) - bx;
    const qy = Math.abs(px * m[3] + py * m[4] + pz * m[5]) - by;
    const qz = Math.abs(px * m[6] + py * m[7] + pz * m[8]) - bz;
    const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
    return out + Math.min(Math.max(qx, qy, qz), 0) - round;
  };
  const R = Math.hypot(h[0], h[1], h[2]);
  return finish(d, [cx - R, cy - R, cz - R], [cx + R, cy + R, cz + R], o);
}

/**
 * A primitive scaled about C by s per world axis (an elliptical bell from a round cone): the
 * distance is scaled by the smallest factor, a bound that meshes cleanly.
 */
export function stretch(p: Prim, C: V3, s: [number, number, number]): Prim {
  const [cx, cy, cz] = v(C);
  const m = Math.min(s[0], s[1], s[2]);
  return {
    d: (x, y, z) => p.d(cx + (x - cx) / s[0], cy + (y - cy) / s[1], cz + (z - cz) / s[2]) * m,
    min: [cx + (p.min[0] - cx) * s[0], cy + (p.min[1] - cy) * s[1], cz + (p.min[2] - cz) * s[2]],
    max: [cx + (p.max[0] - cx) * s[0], cy + (p.max[1] - cy) * s[1], cz + (p.max[2] - cz) * s[2]],
    k: p.k,
    region: p.region,
    cut: p.cut,
  };
}

/** horizontal half-space y > y0 clipped to a footprint (for cutting things off at a plane) */
export function slabCut(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: Opt = {}): Prim {
  return block([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], 0.002, { ...o, cut: true, k: o.k ?? 0.004 });
}

/* ------------------------------------------------------------------ field */

const smin = (a: number, b: number, k: number): number => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

export class Field {
  readonly prims: Prim[] = [];
  /** values beyond this are clamped: only the surface's neighbourhood is ever evaluated exactly */
  readonly cap: number;
  /** bins of the primitives near each cell of a coarse grid, so a point only visits its neighbours */
  private bins: { lo: number[]; n: number[]; cell: number; adds: Prim[][]; cuts: Prim[][] } | null = null;

  constructor(cap = 0.06) {
    this.cap = cap;
  }

  add(...p: Array<Prim | Prim[]>): this {
    for (const q of p) for (const r of Array.isArray(q) ? q : [q]) this.prims.push(r);
    this.bins = null;
    return this;
  }

  private near(x: number, y: number, z: number): [Prim[], Prim[]] | null {
    if (!this.bins) {
      const c = this.cap;
      const cell = 0.06;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (const p of this.prims) for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], p.min[i] - c);
        hi[i] = Math.max(hi[i], p.max[i] + c);
      }
      const n = [0, 1, 2].map((i) => Math.max(1, Math.ceil((hi[i] - lo[i]) / cell)));
      const adds: Prim[][] = Array.from({ length: n[0] * n[1] * n[2] }, () => []);
      const cuts: Prim[][] = Array.from({ length: n[0] * n[1] * n[2] }, () => []);
      for (const p of this.prims) {
        const a = [0, 1, 2].map((i) => Math.max(0, Math.floor((p.min[i] - c - lo[i]) / cell)));
        const b = [0, 1, 2].map((i) => Math.min(n[i] - 1, Math.floor((p.max[i] + c - lo[i]) / cell)));
        for (let k = a[2]; k <= b[2]; k++) for (let j = a[1]; j <= b[1]; j++) for (let i = a[0]; i <= b[0]; i++) (p.cut ? cuts : adds)[(k * n[1] + j) * n[0] + i].push(p);
      }
      this.bins = { lo, n, cell, adds, cuts };
    }
    const B = this.bins;
    const i = Math.floor((x - B.lo[0]) / B.cell);
    const j = Math.floor((y - B.lo[1]) / B.cell);
    const k = Math.floor((z - B.lo[2]) / B.cell);
    if (i < 0 || j < 0 || k < 0 || i >= B.n[0] || j >= B.n[1] || k >= B.n[2]) return null;
    const q = (k * B.n[1] + j) * B.n[0] + i;
    return [B.adds[q], B.cuts[q]];
  }

  /** exact field at a point */
  at(x: number, y: number, z: number): number {
    const c = this.cap;
    let f = c;
    const nb = this.near(x, y, z);
    if (!nb) return f;
    for (const p of nb[0]) {
      if (x < p.min[0] - c || x > p.max[0] + c || y < p.min[1] - c || y > p.max[1] + c || z < p.min[2] - c || z > p.max[2] + c) continue;
      f = smin(f, p.d(x, y, z), p.k);
    }
    for (const p of nb[1]) {
      if (x < p.min[0] - c || x > p.max[0] + c || y < p.min[1] - c || y > p.max[1] + c || z < p.min[2] - c || z > p.max[2] + c) continue;
      f = smax(f, -p.d(x, y, z), p.k);
    }
    return f;
  }

  /** region weights at a point: nearest primitives win, blended over a few millimetres */
  regions(x: number, y: number, z: number, soft = 0.008): Map<number, number> {
    const c = this.cap;
    const ds: Array<[number, number]> = [];
    let best = Infinity;
    for (const p of this.near(x, y, z)?.[0] ?? []) {
      if (x < p.min[0] - c || x > p.max[0] + c || y < p.min[1] - c || y > p.max[1] + c || z < p.min[2] - c || z > p.max[2] + c) continue;
      const d = p.d(x, y, z);
      ds.push([d, p.region]);
      best = Math.min(best, d);
    }
    const w = new Map<number, number>();
    let sum = 0;
    for (const [d, r] of ds) {
      const k = Math.max(0, 1 - (d - best) / soft);
      if (k <= 0) continue;
      w.set(r, Math.max(w.get(r) ?? 0, k));
    }
    for (const k of w.values()) sum += k;
    for (const [r, k] of w) w.set(r, k / sum);
    if (!w.size) w.set(0, 1);
    return w;
  }

  /**
   * Surface-nets mesh of the zero set at grid spacing h, vertices projected onto the surface.
   * Returns positions, normals and the region weights of every vertex.
   */
  mesh(h: number): { geo: THREE.BufferGeometry; region: Uint8Array; weights: Array<Map<number, number>>; ao: Float32Array } {
    const add = this.prims.filter((p) => !p.cut);
    if (!add.length) return { geo: new THREE.BufferGeometry(), region: new Uint8Array(0), weights: [], ao: new Float32Array(0) };
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of add) for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i], p.min[i]);
      hi[i] = Math.max(hi[i], p.max[i]);
    }
    for (let i = 0; i < 3; i++) {
      lo[i] -= 3 * h;
      hi[i] += 3 * h;
    }
    const nx = Math.ceil((hi[0] - lo[0]) / h) + 1;
    const ny = Math.ceil((hi[1] - lo[1]) / h) + 1;
    const nz = Math.ceil((hi[2] - lo[2]) / h) + 1;
    const c = this.cap;
    const F = new Float32Array(nx * ny * nz).fill(c);
    const id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
    // coarse-to-fine: sample every fourth node, then evaluate exactly only the coarse cells the
    // surface can pass through; the rest is solidly inside or outside
    const S = 4;
    const cx = Math.ceil((nx - 1) / S) + 1;
    const cy = Math.ceil((ny - 1) / S) + 1;
    const cz = Math.ceil((nz - 1) / S) + 1;
    const C = new Float32Array(cx * cy * cz);
    for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
      C[(k * cy + j) * cx + i] = this.at(lo[0] + i * S * h, lo[1] + j * S * h, lo[2] + k * S * h);
    }
    const safe = Math.min(c * 0.98, S * h * 0.87 * 1.6);
    for (let k = 0; k < cz - 1; k++) for (let j = 0; j < cy - 1; j++) for (let i = 0; i < cx - 1; i++) {
      let mn = Infinity;
      let mx = -Infinity;
      for (let q = 0; q < 8; q++) {
        const v = C[((k + (q >> 2)) * cy + j + ((q >> 1) & 1)) * cx + i + (q & 1)];
        mn = Math.min(mn, v);
        mx = Math.max(mx, v);
      }
      const i0 = i * S;
      const j0 = j * S;
      const k0 = k * S;
      const i1 = Math.min(nx - 1, i0 + S);
      const j1 = Math.min(ny - 1, j0 + S);
      const k1 = Math.min(nz - 1, k0 + S);
      if (mn > safe) continue; // outside: already the cap
      const inside = mx < -safe;
      for (let kk = k0; kk <= k1; kk++) for (let jj = j0; jj <= j1; jj++) {
        let n = id(i0, jj, kk);
        for (let ii = i0; ii <= i1; ii++, n++) F[n] = inside ? -c : this.at(lo[0] + ii * h, lo[1] + jj * h, lo[2] + kk * h);
      }
    }
    // one vertex per cell the surface crosses
    const cell = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
    const cid = (i: number, j: number, k: number) => (k * (ny - 1) + j) * (nx - 1) + i;
    const pos: number[] = [];
    const corner = [
      [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
    ];
    const edges = [
      [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const val = new Float32Array(8);
    const off = corner.map(([a, b, cc]) => (cc * ny + b) * nx + a);
    for (let k = 0; k < nz - 1; k++) {
      for (let j = 0; j < ny - 1; j++) {
        let base = id(0, j, k);
        for (let i = 0; i < nx - 1; i++, base++) {
          // far from the surface on both sides of the cap: nothing to mesh here
          const v0 = F[base];
          if (v0 >= c || v0 <= -c) continue;
          let mask = 0;
          for (let q = 0; q < 8; q++) {
            const v = F[base + off[q]];
            val[q] = v;
            if (v < 0) mask |= 1 << q;
          }
          if (mask === 0 || mask === 255) continue;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let n = 0;
          for (const [a, b] of edges) {
            const va = val[a];
            const vb = val[b];
            if (va < 0 === vb < 0) continue;
            const t = va / (va - vb);
            const A = corner[a];
            const B = corner[b];
            sx += A[0] + (B[0] - A[0]) * t;
            sy += A[1] + (B[1] - A[1]) * t;
            sz += A[2] + (B[2] - A[2]) * t;
            n++;
          }
          cell[cid(i, j, k)] = pos.length / 3;
          pos.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
        }
      }
    }
    // a quad around every grid edge the surface crosses
    const index: number[] = [];
    const quad = (a: number, b: number, c2: number, d: number, flip: boolean) => {
      if (a < 0 || b < 0 || c2 < 0 || d < 0) return;
      if (flip) index.push(a, c2, b, a, d, c2);
      else index.push(a, b, c2, a, c2, d);
    };
    for (let k = 1; k < nz - 1; k++) {
      for (let j = 1; j < ny - 1; j++) {
        for (let i = 1; i < nx - 1; i++) {
          const f0 = F[id(i, j, k)] < 0;
          if (i < nx - 1 && f0 !== F[id(i + 1, j, k)] < 0) quad(cell[cid(i, j - 1, k - 1)], cell[cid(i, j, k - 1)], cell[cid(i, j, k)], cell[cid(i, j - 1, k)], !f0);
          if (j < ny - 1 && f0 !== F[id(i, j + 1, k)] < 0) quad(cell[cid(i - 1, j, k - 1)], cell[cid(i - 1, j, k)], cell[cid(i, j, k)], cell[cid(i, j, k - 1)], !f0);
          if (k < nz - 1 && f0 !== F[id(i, j, k + 1)] < 0) quad(cell[cid(i - 1, j - 1, k)], cell[cid(i, j - 1, k)], cell[cid(i, j, k)], cell[cid(i - 1, j, k)], !f0);
        }
      }
    }
    // settle onto the true surface and take the gradient as the normal
    const nv = pos.length / 3;
    const nor = new Float32Array(nv * 3);
    const e = h * 0.25;
    for (let q = 0; q < nv; q++) {
      let x = pos[q * 3];
      let y = pos[q * 3 + 1];
      let z = pos[q * 3 + 2];
      let gx = 0;
      let gy = 1;
      let gz = 0;
      for (let it = 0; it < 2; it++) {
        // tetrahedral gradient: four evaluations instead of six
        const a = this.at(x + e, y - e, z - e);
        const b = this.at(x - e, y - e, z + e);
        const cc = this.at(x - e, y + e, z - e);
        const dd = this.at(x + e, y + e, z + e);
        const f = this.at(x, y, z);
        gx = (a - b - cc + dd) / 2;
        gy = (-a - b + cc + dd) / 2;
        gz = (-a + b - cc + dd) / 2;
        const g2 = (gx * gx + gy * gy + gz * gz) / (4 * e * e);
        if (g2 < 1e-6) break;
        const s = f / g2 / (2 * e);
        const mx = Math.max(-h, Math.min(h, s * gx));
        const my = Math.max(-h, Math.min(h, s * gy));
        const mz = Math.max(-h, Math.min(h, s * gz));
        x -= mx;
        y -= my;
        z -= mz;
      }
      pos[q * 3] = x;
      pos[q * 3 + 1] = y;
      pos[q * 3 + 2] = z;
      const gl = Math.hypot(gx, gy, gz) || 1;
      nor.set([gx / gl, gy / gl, gz / gl], q * 3);
    }
    const weights: Array<Map<number, number>> = new Array(nv);
    const region = new Uint8Array(nv);
    for (let q = 0; q < nv; q++) {
      const w = this.regions(pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]);
      weights[q] = w;
      let best = 0;
      let bw = -1;
      for (const [r, k] of w) if (k > bw) {
        bw = k;
        best = r;
      }
      region[q] = best;
    }
    // occlusion read off the field itself: a step out along the normal that stays close to some
    // other surface is in a crease (between fingers, under an arm, in a fold)
    const ao = new Float32Array(nv);
    const steps = [1.5 * h, 3 * h, 6 * h];
    for (let q = 0; q < nv; q++) {
      let acc = 0;
      for (const d of steps) {
        const f = this.at(pos[q * 3] + nor[q * 3] * d, pos[q * 3 + 1] + nor[q * 3 + 1] * d, pos[q * 3 + 2] + nor[q * 3 + 2] * d);
        acc += Math.max(0, Math.min(1, f / d));
      }
      ao[q] = acc / steps.length;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    return { geo, region, weights, ao };
  }
}

/* ------------------------------------------------------------------ cloth relief */

/** soft ridges around a limb's axis (bunching at elbows and knees): amplitude decays away from `at` */
export function bunch(A: V3, B: V3, at: number, amp: number, freq = 55, spread = 0.12): Disp {
  const [ax, ay, az] = v(A);
  const [bx, by, bz] = v(B);
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const L = Math.hypot(dx, dy, dz) || 1;
  return (x, y, z) => {
    const s = ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / L;
    const t = s - at * L;
    const env = Math.exp(-(t * t) / (spread * spread));
    // slanted rings, as cloth folds spiral round a bent limb
    const px = x - ax - (dx / L) * s;
    const pz = z - az - (dz / L) * s;
    const ang = Math.atan2(pz, px);
    return -amp * env * Math.sin(s * freq + 1.3 * Math.sin(ang * 2.0));
  };
}

/** hanging folds: vertical channels whose depth grows toward the hem (below y1, strongest at y0) */
export function drape(cx: number, cz: number, y0: number, y1: number, amp: number, count = 9, phase = 0): Disp {
  return (x, y, z) => {
    const t = Math.min(1, Math.max(0, (y1 - y) / Math.max(1e-3, y1 - y0)));
    if (t <= 0) return 0;
    const ang = Math.atan2(z - cz, x - cx);
    const wav = Math.sin(ang * count + phase + 0.6 * Math.sin(ang * 3 + y * 5));
    return -amp * t * (0.5 + 0.5 * wav) ** 1.5;
  };
}

export function sumDisp(...ds: Array<Disp | undefined>): Disp {
  const list = ds.filter(Boolean) as Disp[];
  return (x, y, z) => {
    let s = 0;
    for (const d of list) s += d(x, y, z);
    return s;
  };
}

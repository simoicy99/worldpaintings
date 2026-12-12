import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';

/**
 * Solid painted figures for this world.
 *
 * A figure is one or more closed bodies meshed from smooth implicit primitives (so a sleeve runs into
 * its cuff and a neck into its collar without a crack), plus real heads: the CC0 MakeHuman head with
 * eyeballs, lids, nose, lips and ears (geometry only, read from the shared neutral `center-player` head
 * in public/art/portrait/card-players; none of that pack's painted faces is used). Every vertex carries
 * this figure's own pigment, chosen here by region (skin, lips, brows, iris, hair, cloth).
 *
 * The painter's paint is laid on only where he saw the surface: a software depth buffer is rendered
 * from his eye over every figure and the scene around them, and a vertex takes the projected original
 * only when it is the nearest surface along his ray, faces him and lies inside the figure's traced
 * contour. So from his eye the canvas is unchanged, while walking round the paint stays fixed to the
 * features it was painted on and everything he could not see shows the sculpted, pigmented form.
 * Each figure also claims its contour in the atelier's relief order (a relief with no volume), so the
 * plate is cleaned under it and farther reliefs never repeat its paint.
 *
 * (A twin of this file lives in src/scenes/dutch-arbor; scenes stay self-contained.)
 */

export type UV = [number, number];
type V3 = [number, number, number];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export type Paint = string | THREE.Color | ((p: THREE.Vector3) => THREE.Color);
const paintFn = (p: Paint): ((q: THREE.Vector3) => THREE.Color) => {
  if (typeof p === 'function') return p;
  const c = typeof p === 'string' ? new THREE.Color(p) : p;
  return () => c;
};

/* ------------------------------------------------------------------ small noise for brushed pigment */

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - xi);
  const fy = f(y - yi);
  const fz = f(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const h = (i: number, j: number, k: number) => hash3(xi + i, yi + j, zi + k);
  return l(l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy), l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
/** a pigment with brush variation in world space: base lerped toward `alt` by noise at `freq` per metre */
export function brushed(base: string, alt: string, freq = 18, amt = 0.6, stretch: V3 = [1, 1, 1]): (p: THREE.Vector3) => THREE.Color {
  const a = new THREE.Color(base);
  const b = new THREE.Color(alt);
  return (p) => a.clone().lerp(b, amt * noise3(p.x * freq * stretch[0], p.y * freq * stretch[1], p.z * freq * stretch[2]));
}
/** horizontal stripes (a striped doublet): `period` metres along world y, tilted by `tilt` */
export function striped(base: string, line: string, period: number, tilt = 0, width = 0.28): (p: THREE.Vector3) => THREE.Color {
  const a = new THREE.Color(base);
  const b = new THREE.Color(line);
  return (p) => {
    const s = (p.y + p.x * tilt + 0.004 * Math.sin(p.z * 60)) / period;
    const f = s - Math.floor(s);
    const k = f < width ? 0.75 : 0;
    return a.clone().lerp(b, k * (0.75 + 0.25 * noise3(p.x * 30, p.y * 30, p.z * 30)));
  };
}

/* ------------------------------------------------------------------ implicit primitives */

export interface Prim {
  d(p: THREE.Vector3): number;
  /** blend radius with the body built so far (0: hard union); negative-k prims carve */
  k: number;
  carve?: boolean;
  lo: THREE.Vector3;
  hi: THREE.Vector3;
  paint: (p: THREE.Vector3) => THREE.Color;
  /** colour priority when prims overlap (higher wins inside the blend) */
  rank: number;
}

const tmpA = V();
const tmpB = V();

/** ellipsoid with optional axes (unit vectors); distance is a bound, good for meshing */
export function ellipsoid(c: THREE.Vector3, r: V3, paint: Paint, k = 0.015, axes?: [THREE.Vector3, THREE.Vector3, THREE.Vector3], rank = 0): Prim {
  const [ax, ay, az] = axes ?? [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
  const m = Math.min(...r);
  const R = Math.max(...r);
  return {
    d(p) {
      tmpA.subVectors(p, c);
      const lx = tmpA.dot(ax) / r[0];
      const ly = tmpA.dot(ay) / r[1];
      const lz = tmpA.dot(az) / r[2];
      const l = Math.sqrt(lx * lx + ly * ly + lz * lz);
      return (l - 1) * (l > 1 ? m : m);
    },
    k,
    lo: c.clone().subScalar(R + k),
    hi: c.clone().addScalar(R + k),
    paint: paintFn(paint),
    rank,
  };
}

export interface LimbOptions {
  k?: number;
  rank?: number;
  /** squash the section across `axis` by `factor` (an oval sleeve, a flat forearm) */
  flat?: { axis: THREE.Vector3; factor: number };
  /** soft folds round the axis: count, depth at the far end (m) */
  folds?: { n: number; amp: number; phase?: number };
  carve?: boolean;
}

/** tapered capsule from a (radius r0) to b (radius r1) */
export function limb(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, paint: Paint, o: LimbOptions = {}): Prim {
  const ab = b.clone().sub(a);
  const L2 = Math.max(1e-9, ab.lengthSq());
  const axis = ab.clone().normalize();
  const ref = Math.abs(axis.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0);
  const s1 = ref.clone().cross(axis).normalize();
  const s2 = axis.clone().cross(s1);
  const R = Math.max(r0, r1) + (o.folds?.amp ?? 0);
  const k = o.k ?? 0.015;
  const flat = o.flat ? { axis: o.flat.axis.clone().sub(axis.clone().multiplyScalar(o.flat.axis.dot(axis))).normalize(), f: o.flat.factor } : null;
  return {
    d(p) {
      tmpA.subVectors(p, a);
      const t = Math.min(1, Math.max(0, tmpA.dot(ab) / L2));
      tmpB.copy(tmpA).addScaledVector(ab, -t);
      let r = r0 + (r1 - r0) * t;
      if (flat) {
        const q = tmpB.dot(flat.axis);
        tmpB.addScaledVector(flat.axis, q / flat.f - q);
      }
      if (o.folds) {
        const ang = Math.atan2(tmpB.dot(s2), tmpB.dot(s1));
        r += o.folds.amp * t * Math.sin(ang * o.folds.n + (o.folds.phase ?? 0) + t * 2.1);
      }
      const d = tmpB.length() - r;
      return flat ? d * Math.min(1, flat.f) : d;
    },
    k,
    carve: o.carve,
    lo: V(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.min(a.z, b.z)).subScalar(R + k),
    hi: V(Math.max(a.x, b.x), Math.max(a.y, b.y), Math.max(a.z, b.z)).addScalar(R + k),
    paint: paintFn(paint),
    rank: o.rank ?? 0,
  };
}

/** capped cylinder from a to b, radius r, edges rounded by `round` */
export function cylinder(a: THREE.Vector3, b: THREE.Vector3, r: number, paint: Paint, round = 0.004, k = 0, rank = 0): Prim {
  const ab = b.clone().sub(a);
  const L = ab.length();
  const axis = ab.clone().divideScalar(L);
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const R = Math.max(r, L / 2) + k;
  return {
    d(p) {
      tmpA.subVectors(p, mid);
      const y = tmpA.dot(axis);
      const x = Math.sqrt(Math.max(0, tmpA.lengthSq() - y * y));
      const dx = x - (r - round);
      const dy = Math.abs(y) - (L / 2 - round);
      return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - round;
    },
    k,
    lo: mid.clone().subScalar(R),
    hi: mid.clone().addScalar(R),
    paint: paintFn(paint),
    rank,
  };
}

/** one horizontal section of a column: centre, half width across x, depth toward (+z) and away (-z) */
export interface Section {
  y: number;
  x: number;
  z: number;
  w: number;
  front: number;
  back: number;
}

/**
 * A body column lofted through horizontal sections (a torso, a skirt): each section an oval with its
 * own front and back depth, linearly blended between rows, rounded off at both ends. `folds` ripples
 * the outline (more toward the bottom), `turn` rotates the sections about y (radians) round their centre.
 */
export function column(rows: Section[], paint: Paint, o: { k?: number; rank?: number; folds?: { n: number; amp: number }; turn?: number; round?: number } = {}): Prim {
  const rs = rows.slice().sort((p, q) => p.y - q.y);
  const k = o.k ?? 0.015;
  const round = o.round ?? 0.03;
  const c = Math.cos(o.turn ?? 0);
  const s = Math.sin(o.turn ?? 0);
  let lo = V(Infinity, Infinity, Infinity);
  let hi = V(-Infinity, -Infinity, -Infinity);
  for (const r of rs) {
    const R = Math.max(r.w, r.front, r.back) + (o.folds?.amp ?? 0) + k + round;
    lo = lo.min(V(r.x - R, r.y - round - k, r.z - R));
    hi = hi.max(V(r.x + R, r.y + round + k, r.z + R));
  }
  const y0 = rs[0].y;
  const y1 = rs[rs.length - 1].y;
  const at = (y: number): Section => {
    if (y <= y0) return rs[0];
    if (y >= y1) return rs[rs.length - 1];
    let i = 0;
    while (rs[i + 1].y < y) i++;
    const A = rs[i];
    const B = rs[i + 1];
    const t = (y - A.y) / Math.max(1e-6, B.y - A.y);
    return { y, x: A.x + (B.x - A.x) * t, z: A.z + (B.z - A.z) * t, w: A.w + (B.w - A.w) * t, front: A.front + (B.front - A.front) * t, back: A.back + (B.back - A.back) * t };
  };
  return {
    d(p) {
      const S = at(p.y);
      const dx0 = p.x - S.x;
      const dz0 = p.z - S.z;
      const dx = dx0 * c + dz0 * s;
      const dz = -dx0 * s + dz0 * c;
      const rz = dz > 0 ? S.front : S.back;
      let w = S.w;
      if (o.folds) {
        const ang = Math.atan2(dz / Math.max(1e-3, rz), dx / Math.max(1e-3, w));
        const down = Math.min(1, Math.max(0, (y1 - p.y) / Math.max(1e-3, y1 - y0)));
        w += o.folds.amp * down * Math.sin(ang * o.folds.n + p.y * 3);
      }
      const l = Math.hypot(dx / w, dz / rz);
      const dr = (l - 1) * Math.min(w, rz);
      const dy = Math.max(y0 - p.y, p.y - y1);
      if (dy <= 0) return dr;
      return Math.hypot(Math.max(dr, 0), dy) + Math.min(0, Math.max(dr, dy)) - 0 * round;
    },
    k,
    lo,
    hi,
    paint: paintFn(paint),
    rank: o.rank ?? 0,
  };
}

/** a carved prim: removes material (smooth max) instead of adding it */
export function carve(p: Prim): Prim {
  return { ...p, carve: true };
}

/* ------------------------------------------------------------------ surface nets */

function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k);
}

interface Raw {
  pos: number[];
  col: number[];
  idx: number[];
}

/** mesh the smooth union of `prims` at cell size h; above `floor` only */
export function meshPrims(prims: Prim[], h: number, floor = -Infinity): Raw {
  let lo = V(Infinity, Infinity, Infinity);
  let hi = V(-Infinity, -Infinity, -Infinity);
  for (const p of prims) {
    if (p.carve) continue;
    lo = lo.min(p.lo);
    hi = hi.max(p.hi);
  }
  lo.subScalar(2 * h);
  hi.addScalar(2 * h);
  lo.y = Math.max(lo.y, floor - 2 * h);
  const nx = Math.ceil((hi.x - lo.x) / h) + 1;
  const ny = Math.ceil((hi.y - lo.y) / h) + 1;
  const nz = Math.ceil((hi.z - lo.z) / h) + 1;
  const P = V();
  const field = (q: THREE.Vector3): number => {
    let d = 1e9;
    let first = true;
    for (const pr of prims) {
      if (q.x < pr.lo.x || q.y < pr.lo.y || q.z < pr.lo.z || q.x > pr.hi.x || q.y > pr.hi.y || q.z > pr.hi.z) continue;
      const e = pr.d(q);
      if (pr.carve) d = smax(d, -e, pr.k);
      else if (first) d = e;
      else d = smin(d, e, pr.k);
      if (!pr.carve) first = false;
    }
    if (first) d = Math.max(d, 4 * h);
    return Math.max(d, floor - q.y);
  };
  const F = new Float32Array(nx * ny * nz);
  const id = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  // narrow band: a coarse pass every 4 cells, then exact values only near the surface
  const S = 4;
  const mx = Math.ceil((nx - 1) / S) + 1;
  const my = Math.ceil((ny - 1) / S) + 1;
  const mz = Math.ceil((nz - 1) / S) + 1;
  const G = new Float32Array(mx * my * mz);
  for (let k = 0; k < mz; k++) for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) {
    P.set(lo.x + i * S * h, lo.y + j * S * h, lo.z + k * S * h);
    G[(k * my + j) * mx + i] = field(P);
  }
  const band = 8 * h;
  for (let k = 0; k < nz; k++) {
    const kc = Math.min(mz - 1, Math.round(k / S));
    for (let j = 0; j < ny; j++) {
      const jc = Math.min(my - 1, Math.round(j / S));
      for (let i = 0; i < nx; i++) {
        const g = G[(kc * my + jc) * mx + Math.min(mx - 1, Math.round(i / S))];
        if (Math.abs(g) > band) {
          F[id(i, j, k)] = g;
          continue;
        }
        P.set(lo.x + i * h, lo.y + j * h, lo.z + k * h);
        F[id(i, j, k)] = field(P);
      }
    }
  }
  const vix = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i: number, j: number, k: number) => (k * (ny - 1) + j) * (nx - 1) + i;
  const pos: number[] = [];
  // corner offsets (x, y, z per corner) and the 12 cube edges as corner pairs, flat for speed
  const CX = [0, 1, 0, 1, 0, 1, 0, 1];
  const CY = [0, 0, 1, 1, 0, 0, 1, 1];
  const CZ = [0, 0, 0, 0, 1, 1, 1, 1];
  const EA = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3];
  const EB = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];
  const off = CX.map((_, c) => (CZ[c] * ny + CY[c]) * nx + CX[c]);
  const val = new Float64Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) {
    const row = (k * ny + j) * nx;
    for (let i = 0; i < nx - 1; i++) {
      const o = row + i;
      let neg = 0;
      for (let c = 0; c < 8; c++) {
        const f = F[o + off[c]];
        val[c] = f;
        if (f < 0) neg++;
      }
      if (neg === 0 || neg === 8) continue;
      let sx = 0, sy = 0, sz = 0, n = 0;
      for (let e = 0; e < 12; e++) {
        const e0 = EA[e];
        const e1 = EB[e];
        const va = val[e0];
        const vb = val[e1];
        if (va < 0 === vb < 0) continue;
        const t = va / (va - vb);
        sx += CX[e0] + (CX[e1] - CX[e0]) * t;
        sy += CY[e0] + (CY[e1] - CY[e0]) * t;
        sz += CZ[e0] + (CZ[e1] - CZ[e0]) * t;
        n++;
      }
      vix[cid(i, j, k)] = pos.length / 3;
      pos.push(lo.x + (i + sx / n) * h, lo.y + (j + sy / n) * h, lo.z + (k + sz / n) * h);
    }
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = F[id(i, j, k)] < 0;
    if (a === F[id(i + 1, j, k)] < 0) continue;
    quad(vix[cid(i, j - 1, k - 1)], vix[cid(i, j, k - 1)], vix[cid(i, j, k)], vix[cid(i, j - 1, k)], !a);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[id(i, j, k)] < 0;
    if (a === F[id(i, j + 1, k)] < 0) continue;
    quad(vix[cid(i - 1, j, k - 1)], vix[cid(i - 1, j, k)], vix[cid(i, j, k)], vix[cid(i, j, k - 1)], !a);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = F[id(i, j, k)] < 0;
    if (a === F[id(i, j, k + 1)] < 0) continue;
    quad(vix[cid(i - 1, j - 1, k)], vix[cid(i, j - 1, k)], vix[cid(i, j, k)], vix[cid(i - 1, j, k)], !a);
  }
  // colour: the solid prim nearest the vertex (rank breaks near-ties), with its brushed pigment
  const col: number[] = [];
  for (let v = 0; v < pos.length; v += 3) {
    P.set(pos[v], pos[v + 1], pos[v + 2]);
    let best: Prim | null = null;
    let bd = Infinity;
    for (const pr of prims) {
      if (pr.carve) continue;
      if (P.x < pr.lo.x - h || P.y < pr.lo.y - h || P.z < pr.lo.z - h || P.x > pr.hi.x + h || P.y > pr.hi.y + h || P.z > pr.hi.z + h) continue;
      const e = pr.d(P) - pr.rank * 0.004;
      if (e < bd) {
        bd = e;
        best = pr;
      }
    }
    const c = best ? best.paint(P) : new THREE.Color('#444');
    col.push(c.r, c.g, c.b);
  }
  return { pos, col, idx };
}

/* ------------------------------------------------------------------ heads */

export interface HeadData {
  pos: Float32Array;
  nrm: Float32Array;
  index: Uint32Array;
  /** 0 skin mesh, 1 the sitter's right eyeball (-x), 2 the left */
  eye: Uint8Array;
}

/** head-unit landmarks of the neutral head (crown to chin = 1, +z the nose, +x the sitter's left) */
export const HEAD_MARKS = {
  eyeR: V(-0.126, -0.023, 0.33),
  eyeL: V(0.126, -0.023, 0.33),
  nose: V(0, -0.167, 0.467),
  mouth: V(0, -0.29, 0.42),
  chin: V(0, -0.47, 0.36),
  crown: V(0, 0.5, 0.04),
  earR: V(-0.37, -0.04, -0.1),
  earL: V(0.37, -0.04, -0.1),
  back: V(0, 0.13, -0.43),
};
const EYE_C = [V(-0.126, -0.024, 0.267), V(0.126, -0.024, 0.267)];

let headPromise: Promise<HeadData | null> | null = null;

/** the neutral head's geometry (no paint), or null when the shared pack cannot be read */
export function loadHead(): Promise<HeadData | null> {
  if (!headPromise) {
    headPromise = (async () => {
      try {
        const [m, bin] = await Promise.all([
          fetch(artUrl('portrait', 'card-players/heads.json')).then((r) => (r.ok ? r.json() : Promise.reject(r.status))),
          fetch(artUrl('portrait', 'card-players/heads.bin')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))),
        ]);
        const S = m.sections;
        const sec = <T>(n: string, C: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }) => new C(bin, S[n].offset, S[n].length / C.BYTES_PER_ELEMENT);
        const index = sec('index', Uint16Array);
        const weld = sec('weld', Uint16Array);
        const pq = sec('center-player.position', Int16Array);
        const sc = m.variants['center-player'].positionScale / 32767;
        const n = m.counts.positions as number;
        const pos = new Float32Array(n * 3);
        for (let i = 0; i < n * 3; i++) pos[i] = pq[i] * sc;
        const tri = new Uint32Array(index.length);
        for (let i = 0; i < index.length; i++) tri[i] = weld[index[i]];
        // eyeballs: the two small connected parts
        const par = new Int32Array(n).map((_, i) => i);
        const find = (x: number): number => {
          while (par[x] !== x) x = par[x] = par[par[x]];
          return x;
        };
        for (let t = 0; t < tri.length; t += 3) {
          for (const [u, v] of [[tri[t], tri[t + 1]], [tri[t + 1], tri[t + 2]]]) {
            const a = find(u);
            const b = find(v);
            if (a !== b) par[a] = b;
          }
        }
        const size = new Map<number, number>();
        for (let i = 0; i < n; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
        const eye = new Uint8Array(n);
        for (let i = 0; i < n; i++) if ((size.get(find(i)) ?? 0) < 200) eye[i] = pos[i * 3] < 0 ? 1 : 2;
        const nrm = new Float32Array(n * 3);
        const A = V(), B = V(), C = V();
        for (let t = 0; t < tri.length; t += 3) {
          A.fromArray(pos, tri[t] * 3);
          B.fromArray(pos, tri[t + 1] * 3).sub(A);
          C.fromArray(pos, tri[t + 2] * 3).sub(A);
          B.cross(C);
          for (const i of [tri[t], tri[t + 1], tri[t + 2]]) {
            nrm[i * 3] += B.x;
            nrm[i * 3 + 1] += B.y;
            nrm[i * 3 + 2] += B.z;
          }
        }
        // outward: the head mesh winds consistently; check against the radial direction once
        let s = 0;
        for (let i = 0; i < n; i++) if (!eye[i]) s += nrm[i * 3] * pos[i * 3] + nrm[i * 3 + 1] * (pos[i * 3 + 1] + 0.1) + nrm[i * 3 + 2] * pos[i * 3 + 2];
        for (let i = 0; i < n; i++) {
          const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1;
          for (let c = 0; c < 3; c++) nrm[i * 3 + c] *= (s < 0 ? -1 : 1) / l;
        }
        return { pos, nrm, index: tri, eye };
      } catch (e) {
        console.warn('figure: neutral head geometry unavailable, using sculpted placeholders', e);
        return null;
      }
    })();
  }
  return headPromise;
}

const sm = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface HeadPaint {
  skin: string;
  /** turned-away / under-plane flesh (the painter's shadow colour) */
  shade: string;
  lip: string;
  brow: string;
  iris: string;
  white?: string;
  cheek?: string;
  /** hair: colour, thickness (head units), front hairline height, nape height */
  hair?: { color: string; alt?: string; thick: number; line?: number; nape?: number };
  beard?: { color: string; alt?: string; thick: number; top?: number; moustache?: boolean; chin?: number };
}

export interface HeadSpec {
  center: THREE.Vector3;
  /** world direction from the ears to the nose (horizontal part used) */
  facing: THREE.Vector3;
  bow?: number;
  roll?: number;
  height: number;
  /** stretch across, up, and front-to-back (head units) */
  scale?: V3;
  /** move head-local points (after scale), e.g. a longer nose or fuller jaw */
  morph?: (p: THREE.Vector3) => void;
  paint: HeadPaint;
  /** light direction for baked modelling of the designed flesh (world, toward the light) */
}

/** head-local -> world transform for a spec */
export function headMatrix(s: HeadSpec): THREE.Matrix4 {
  const f = V(s.facing.x, 0, s.facing.z).normalize();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.bow ?? 0, Math.atan2(f.x, f.z), s.roll ?? 0, 'YXZ'));
  return new THREE.Matrix4().compose(s.center, q, V(s.height, s.height, s.height));
}

/** world point of a head-unit landmark under spec s */
export function headPoint(s: HeadSpec, local: THREE.Vector3): THREE.Vector3 {
  const p = local.clone();
  if (s.scale) p.multiply(V(...s.scale));
  return p.applyMatrix4(headMatrix(s));
}

/** pigment of a head-local point (after scale/morph); `e` the eyeball flag */
function headColour(P: HeadPaint, p: THREE.Vector3, e: number, out: THREE.Color): { hair: number; beard: number } {
  const skin = new THREE.Color(P.skin);
  const shade = new THREE.Color(P.shade);
  const ax = Math.abs(p.x);
  if (e) {
    const c = EYE_C[e - 1];
    const d = p.clone().sub(c).normalize();
    const fwd = V(Math.sign(c.x) * 0.12, 0.02, 1).normalize();
    const a = Math.acos(Math.min(1, d.dot(fwd)));
    if (a < 0.17) out.set('#120d0a');
    else if (a < 0.4) out.set(P.iris).lerp(new THREE.Color('#1a1410'), sm(0.3, 0.4, a) * 0.6);
    else out.set(P.white ?? '#cfc6b4');
    return { hair: 0, beard: 0 };
  }
  out.copy(skin);
  // modelling: flesh cools toward the shade colour round the sides, under the jaw and at the back
  const turn = sm(0.25, -0.1, p.z) * 0.55 + sm(-0.38, -0.55, p.y) * 0.35;
  out.lerp(shade, Math.min(0.7, turn));
  if (P.cheek) out.lerp(new THREE.Color(P.cheek), 0.45 * Math.exp(-(((ax - 0.19) / 0.08) ** 2 + ((p.y + 0.15) / 0.08) ** 2)) * sm(0.1, 0.3, p.z));
  // ears a little redder, deeper in the bowl
  if (ax > 0.31 && p.y > -0.2 && p.y < 0.12 && p.z < 0.08 && p.z > -0.25) out.lerp(new THREE.Color(P.cheek ?? P.skin).multiplyScalar(0.85), 0.4);
  // lash lines, lid creases, sockets
  for (const c of EYE_C) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    const r = Math.hypot(dx / 0.085, dy / 0.06);
    if (p.z > 0.22) {
      out.lerp(shade, 0.35 * Math.exp(-((r - 1.25) ** 2) / 0.12) * sm(-0.01, 0.04, dy));
      const rim = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
      if (rim < 0.083 && p.z > 0.3) out.lerp(new THREE.Color(P.brow).multiplyScalar(0.6), 0.75 * sm(0.083, 0.072, rim) * (dy > -0.01 ? 1 : 0.5));
    }
  }
  // brows
  const by = 0.075 + 0.025 * Math.cos((ax - 0.13) * 9);
  if (p.z > 0.24 && ax > 0.04 && ax < 0.24) out.lerp(new THREE.Color(P.brow), 0.85 * sm(0.022, 0.01, Math.abs(p.y - by)) * sm(0.04, 0.07, ax) * sm(0.24, 0.2, ax));
  // nostrils and the shadow under the nose
  if (p.z > 0.36) out.lerp(new THREE.Color('#2a1a14'), 0.8 * Math.exp(-(((ax - 0.035) / 0.018) ** 2 + ((p.y + 0.195) / 0.014) ** 2)));
  // lips with a darker parting
  const lr = Math.hypot(p.x / 0.085, (p.y + 0.29) / 0.036);
  if (p.z > 0.3) {
    out.lerp(new THREE.Color(P.lip), 0.8 * sm(1.15, 0.8, lr));
    out.lerp(new THREE.Color(P.lip).multiplyScalar(0.45), 0.7 * sm(0.008, 0.002, Math.abs(p.y + 0.29 + 0.01 * Math.cos(p.x * 20))) * sm(0.09, 0.06, ax));
  }
  let hair = 0;
  if (P.hair) {
    const line = P.hair.line ?? 0.3;
    const nape = P.hair.nape ?? -0.42;
    // front: above the hairline (lower at the temples); sides above the ears; back down to the nape
    const front = sm(line - 0.04, line + 0.03, p.y + 0.09 * sm(0.12, 0.3, ax));
    const side = sm(0.02, 0.1, p.y) * sm(0.2, 0.05, p.z) * sm(0.24, 0.3, ax);
    const back = sm(0.02, -0.12, p.z) * sm(nape - 0.04, nape + 0.04, p.y);
    const behindEar = sm(-0.08, -0.16, p.z) * sm(-0.2, -0.1, p.y);
    hair = Math.min(1, Math.max(front, side, back, behindEar));
    if (ax > 0.31 && p.y > -0.18 && p.y < 0.1 && p.z > -0.2 && p.z < 0.06) hair *= 0.2; // ears show through
    const hc = new THREE.Color(P.hair.color);
    if (P.hair.alt) hc.lerp(new THREE.Color(P.hair.alt), noise3(p.x * 22, p.y * 9, p.z * 22));
    out.lerp(hc, hair);
  }
  let beard = 0;
  if (P.beard) {
    const top = P.beard.top ?? -0.2;
    const cheekLine = sm(top + 0.04, top - 0.04, p.y + 0.12 * sm(0.05, 0.25, ax) - 0.1 * sm(0.25, 0.33, ax));
    const lipClear = sm(0.95, 1.25, lr);
    beard = cheekLine * lipClear * sm(-0.15, 0.05, p.z) * sm(-0.6, -0.5, p.y + 0.2 * sm(0.3, -0.2, p.z));
    if (P.beard.moustache) beard = Math.max(beard, sm(0.03, 0.012, Math.abs(p.y + 0.235)) * sm(0.13, 0.08, ax) * sm(0.32, 0.38, p.z));
    const bc = new THREE.Color(P.beard.color);
    if (P.beard.alt) bc.lerp(new THREE.Color(P.beard.alt), noise3(p.x * 30, p.y * 30, p.z * 30));
    out.lerp(bc, Math.min(1, beard));
  }
  return { hair, beard };
}

/** the neutral head placed and painted for one sitter, in world coordinates */
export function headRaw(H: HeadData | null, s: HeadSpec): Raw {
  const M = headMatrix(s);
  const out: Raw = { pos: [], col: [], idx: [] };
  const c = new THREE.Color();
  if (!H) {
    // placeholder: a sculpted ovoid with a nose ridge, painted the same way
    const g = new THREE.SphereGeometry(0.5, 40, 30);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const q = V(p.getX(i) * 0.78, p.getY(i), p.getZ(i) * 0.9);
      if (q.z > 0) q.z += 0.08 * Math.exp(-((q.x / 0.06) ** 2 + ((q.y + 0.1) / 0.1) ** 2));
      if (s.scale) q.multiply(V(...s.scale));
      s.morph?.(q);
      headColour(s.paint, q, 0, c);
      q.applyMatrix4(M);
      out.pos.push(q.x, q.y, q.z);
      out.col.push(c.r, c.g, c.b);
    }
    out.idx.push(...Array.from(g.index!.array as ArrayLike<number>));
    g.dispose();
    return out;
  }
  const n = H.pos.length / 3;
  const q = V();
  const nn = V();
  for (let i = 0; i < n; i++) {
    q.fromArray(H.pos, i * 3);
    nn.fromArray(H.nrm, i * 3);
    if (s.scale) q.multiply(V(...s.scale));
    s.morph?.(q);
    const { hair, beard } = headColour(s.paint, q, H.eye[i], c);
    // hair and beard grown out along the surface
    const t = (s.paint.hair ? hair * s.paint.hair.thick : 0) + (s.paint.beard ? beard * s.paint.beard.thick * (s.paint.beard.chin ? 1 + s.paint.beard.chin * sm(-0.3, -0.5, q.y) : 1) : 0);
    if (t > 0 && !H.eye[i]) q.addScaledVector(nn, t * (0.85 + 0.3 * noise3(q.x * 25, q.y * 25, q.z * 25)));
    q.applyMatrix4(M);
    out.pos.push(q.x, q.y, q.z);
    out.col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < H.index.length; i++) out.idx.push(H.index[i]);
  return out;
}

/* ------------------------------------------------------------------ fitting a head to the painted face */

export type Marks = Partial<Record<keyof typeof HEAD_MARKS, UV>>;

/**
 * Places a head so its eyes, nose, mouth, chin (whatever is given) project onto the painted ones:
 * forward depth fixed, solving for image position, turn, bow, roll and size from a first guess.
 */
export function fitHead(a: AtelierContext, marks: Marks, depth: number, guess: { yaw: number; bow?: number; roll?: number; height: number; scale?: V3; stiff?: number }): { center: THREE.Vector3; facing: THREE.Vector3; bow: number; roll: number; height: number; error: number } {
  const keys = Object.keys(marks) as (keyof typeof HEAD_MARKS)[];
  const us = keys.map((k) => marks[k]![0]);
  const vs = keys.map((k) => marks[k]![1]);
  const mu = us.reduce((t, x) => t + x, 0) / us.length;
  const mv = vs.reduce((t, x) => t + x, 0) / vs.length;
  // x: yaw, bow, roll, height, du, dv
  let x = [guess.yaw, guess.bow ?? 0, guess.roll ?? 0, guess.height, mu, mv];
  const build = (x: number[]): HeadSpec => {
    const c = a.pixel(x[4], x[5], depth);
    return { center: c, facing: V(Math.sin(x[0]), 0, Math.cos(x[0])), bow: x[1], roll: x[2], height: x[3], scale: guess.scale, paint: { skin: '#000', shade: '#000', lip: '#000', brow: '#000', iris: '#000' } };
  };
  const err = (x: number[]): number => {
    const s = build(x);
    let e = 0;
    keys.forEach((k, i) => {
      const q = a.project(headPoint(s, HEAD_MARKS[k]));
      if (!q) e += 1;
      else e += ((q.u - us[i]) * a.size.aspect) ** 2 + (q.v - vs[i]) ** 2;
    });
    // keep the size near the guess (marks alone cannot tell size from depth on a turned head)
    e += 0.02 * ((x[3] - guess.height) / guess.height) ** 2 * 1e-3;
    // optional pull toward the guessed turn and roll (a profile shows one eye: the turn is weakly fixed)
    if (guess.stiff) e += guess.stiff * ((x[0] - guess.yaw) ** 2 + (x[2] - (guess.roll ?? 0)) ** 2) * keys.length;
    return e;
  };
  const step = [0.3, 0.2, 0.15, guess.height * 0.15, 0.01, 0.01];
  let best = err(x);
  for (let it = 0; it < 60; it++) {
    let improved = false;
    for (let d = 0; d < x.length; d++) {
      for (const sgn of [1, -1]) {
        const y = x.slice();
        y[d] += sgn * step[d];
        const e = err(y);
        if (e < best) {
          best = e;
          x = y;
          improved = true;
        }
      }
    }
    if (!improved) for (let d = 0; d < step.length; d++) step[d] *= 0.6;
  }
  const s = build(x);
  return { center: s.center, facing: s.facing, bow: x[1], roll: x[2], height: x[3], error: Math.sqrt(best / keys.length) };
}

/* ------------------------------------------------------------------ the studio: figures, visibility, paint */

export interface FigureOptions {
  /** traced contours that carry this figure's paint (normalised u, v) */
  outlines: UV[][];
  /** painted depth used for its place in the atelier's relief order */
  depth: number;
  /** contour margin, in u, for paint at the rim */
  margin?: number;
  parent?: THREE.Object3D;
}

export class Figure {
  readonly group: THREE.Group;
  readonly parts: Raw[] = [];
  readonly name: string;
  readonly o: FigureOptions;
  constructor(name: string, o: FigureOptions, group: THREE.Group) {
    this.name = name;
    this.o = o;
    this.group = group;
  }
  /** mesh a body of smooth primitives at cell size h (above the floor) */
  body(prims: Prim[], h = 0.012, floor = 0.002): this {
    this.parts.push(meshPrims(prims, h, floor));
    return this;
  }
  head(H: HeadData | null, s: HeadSpec): this {
    this.parts.push(headRaw(H, s));
    return this;
  }
}

export interface StudioCamera {
  fov: number;
  pitch: number;
}

export class Studio {
  private readonly figures: Figure[] = [];
  private readonly flat: Array<{ outline: UV[]; depth: number }> = [];
  private readonly cosP: number;
  private readonly sinP: number;
  private readonly tanV: number;
  private readonly tanH: number;
  private readonly a: AtelierContext;
  constructor(a: AtelierContext, cam: StudioCamera) {
    this.a = a;
    this.cosP = Math.cos((cam.pitch * Math.PI) / 180);
    this.sinP = Math.sin((cam.pitch * Math.PI) / 180);
    this.tanV = Math.tan((cam.fov * Math.PI) / 360);
    this.tanH = this.tanV * a.size.aspect;
  }

  figure(name: string, o: FigureOptions): Figure {
    const g = new THREE.Group();
    g.name = name;
    (o.parent ?? this.a.scene).add(g);
    const f = new Figure(name, o, g);
    this.figures.push(f);
    return f;
  }

  /** a flat painted occluder (a traced thing nearer than a figure that is not a mesh) */
  occluder(outline: UV[], depth: number): void {
    this.flat.push({ outline, depth });
  }

  private cam(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const e = this.a.eye;
    const dx = p.x - e.x;
    const dy = p.y - e.y;
    const dz = p.z - e.z;
    return out.set(dx, dy * this.cosP + dz * this.sinP, dy * this.sinP - dz * this.cosP);
  }

  /** builds every figure's mesh; call once, after the rest of the scene is in place */
  finish(): void {
    const a = this.a;
    a.scene.updateMatrixWorld(true);
    const ZW = 1200;
    const ZH = Math.round(ZW / a.size.aspect);
    // nearest surface along each painter ray (camera z) and which figure (index + 1) it belongs to
    const Z = new Float32Array(ZW * ZH).fill(1e6);
    const owner = new Uint8Array(ZW * ZH);
    const C = V();
    const sx = (c: THREE.Vector3) => (0.5 + c.x / (c.z * this.tanH) / 2) * ZW;
    const sy = (c: THREE.Vector3) => (0.5 - c.y / (c.z * this.tanV) / 2) * ZH;
    const xs = [0, 0, 0];
    const ys = [0, 0, 0];
    const zs = [0, 0, 0];
    let maxDepth = 0;
    for (const f of this.figures) maxDepth = Math.max(maxDepth, f.o.depth + 1.5);
    const raster = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, id: number) => {
      let k = 0;
      for (const p of [p0, p1, p2]) {
        this.cam(p, C);
        if (C.z < 0.05) return;
        xs[k] = sx(C);
        ys[k] = sy(C);
        zs[k] = C.z;
        k++;
      }
      const x0 = Math.max(0, Math.floor(Math.min(xs[0], xs[1], xs[2])));
      const x1 = Math.min(ZW - 1, Math.ceil(Math.max(xs[0], xs[1], xs[2])));
      const y0 = Math.max(0, Math.floor(Math.min(ys[0], ys[1], ys[2])));
      const y1 = Math.min(ZH - 1, Math.ceil(Math.max(ys[0], ys[1], ys[2])));
      if (x1 < x0 || y1 < y0 || (x1 - x0) * (y1 - y0) > ZW * ZH * 0.5) return;
      const d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2]);
      if (Math.abs(d) < 1e-9) return;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5;
          const py = y + 0.5;
          const l0 = ((ys[1] - ys[2]) * (px - xs[2]) + (xs[2] - xs[1]) * (py - ys[2])) / d;
          const l1 = ((ys[2] - ys[0]) * (px - xs[2]) + (xs[0] - xs[2]) * (py - ys[2])) / d;
          const l2 = 1 - l0 - l1;
          if (l0 < -1e-4 || l1 < -1e-4 || l2 < -1e-4) continue;
          const z = 1 / (l0 / zs[0] + l1 / zs[1] + l2 / zs[2]);
          const i = y * ZW + x;
          if (z < Z[i]) {
            Z[i] = z;
            owner[i] = id;
          }
        }
      }
    };
    // the rest of the scene that can stand in front of a figure
    const P0 = V(), P1 = V(), P2 = V();
    const sphere = new THREE.Sphere();
    a.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      if (mats.some((x) => x.transparent || x.depthWrite === false)) return;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      sphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);
      if (-sphere.center.z - sphere.radius > maxDepth) return;
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const idx = g.index;
      const n = idx ? idx.count : pos.count;
      for (let t = 0; t + 2 < n; t += 3) {
        P0.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(m.matrixWorld);
        P1.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(m.matrixWorld);
        P2.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(m.matrixWorld);
        raster(P0, P1, P2, 0);
      }
    });
    this.figures.forEach((f, fi) => {
      for (const r of f.parts) {
        for (let t = 0; t < r.idx.length; t += 3) {
          P0.fromArray(r.pos, r.idx[t] * 3);
          P1.fromArray(r.pos, r.idx[t + 1] * 3);
          P2.fromArray(r.pos, r.idx[t + 2] * 3);
          raster(P0, P1, P2, fi + 1);
        }
      }
    });
    for (const fl of this.flat) {
      let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
      for (const [u, v] of fl.outline) {
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        v0 = Math.min(v0, v);
        v1 = Math.max(v1, v);
      }
      for (let y = Math.max(0, Math.floor(v0 * ZH)); y <= Math.min(ZH - 1, Math.ceil(v1 * ZH)); y++) {
        for (let x = Math.max(0, Math.floor(u0 * ZW)); x <= Math.min(ZW - 1, Math.ceil(u1 * ZW)); x++) {
          if (!insideOutline(fl.outline, (x + 0.5) / ZW, (y + 0.5) / ZH)) continue;
          this.cam(a.pixel((x + 0.5) / ZW, (y + 0.5) / ZH, fl.depth), C);
          const i = y * ZW + x;
          if (C.z < Z[i]) {
            Z[i] = C.z;
            owner[i] = 0;
          }
        }
      }
    }
    // a figure owns a pixel's paint only inside its traced contour (grown by its margin)
    this.figures.forEach((f, fi) => {
      const r = Math.max(0, Math.round((f.o.margin ?? 0.003) * ZW));
      let u0 = 1, u1 = 0, v0 = 1, v1 = 0;
      for (const o of f.o.outlines) for (const [u, v] of o) {
        u0 = Math.min(u0, u);
        u1 = Math.max(u1, u);
        v0 = Math.min(v0, v);
        v1 = Math.max(v1, v);
      }
      const X0 = Math.max(0, Math.floor(u0 * ZW) - r - 1);
      const X1 = Math.min(ZW - 1, Math.ceil(u1 * ZW) + r + 1);
      const Y0 = Math.max(0, Math.floor(v0 * ZH) - r - 1);
      const Y1 = Math.min(ZH - 1, Math.ceil(v1 * ZH) + r + 1);
      const w = X1 - X0 + 1;
      const hgt = Y1 - Y0 + 1;
      if (w <= 0 || hgt <= 0) return;
      const inM = new Uint8Array(w * hgt);
      for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
        const u = (X0 + x + 0.5) / ZW;
        const v = (Y0 + y + 0.5) / ZH;
        if (f.o.outlines.some((o) => insideOutline(o, u, v))) inM[y * w + x] = 1;
      }
      // square dilation by r (rows then columns)
      const tmp = new Uint8Array(w * hgt);
      for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
        let m = 0;
        for (let d = -r; d <= r && !m; d++) { const xx = x + d; if (xx >= 0 && xx < w && inM[y * w + xx]) m = 1; }
        tmp[y * w + x] = m;
      }
      for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
        let m = 0;
        for (let d = -r; d <= r && !m; d++) { const yy = y + d; if (yy >= 0 && yy < hgt && tmp[yy * w + x]) m = 1; }
        const i = (Y0 + y) * ZW + X0 + x;
        if (owner[i] === fi + 1 && !m) owner[i] = 0;
      }
      // and nowhere outside its box
      for (let y = 0; y < ZH; y++) for (let x = 0; x < ZW; x++) {
        if (x >= X0 && x <= X1 && y >= Y0 && y <= Y1) continue;
        const i = y * ZW + x;
        if (owner[i] === fi + 1) owner[i] = 0;
      }
    });

    const zTex = new THREE.DataTexture(Z, ZW, ZH, THREE.RedFormat, THREE.FloatType);
    const oTex = new THREE.DataTexture(owner, ZW, ZH, THREE.RedFormat, THREE.UnsignedByteType);
    for (const t of [zTex, oTex]) {
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.unpackAlignment = 1;
      t.colorSpace = THREE.NoColorSpace;
      t.needsUpdate = true;
    }
    let users = this.figures.length;
    const release = () => {
      if (--users === 0) {
        zTex.dispose();
        oTex.dispose();
      }
    };

    this.figures.forEach((f, fi) => {
      const pos: number[] = [];
      const col: number[] = [];
      const idx: number[] = [];
      for (const r of f.parts) {
        const base = pos.length / 3;
        for (const x of r.pos) pos.push(x);
        for (const x of r.col) col.push(x);
        for (const i of r.idx) idx.push(i + base);
      }
      const mat = figureMaterial(a, this.cosP, this.sinP, this.tanH, this.tanV, zTex, oTex, fi + 1);
      mat.addEventListener('dispose', release);
      if (!idx.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = `${f.name}:figure`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      f.group.add(mesh);
      // claim the contour: clean plate under it, and the relief order for farther reliefs
      for (const [k, o] of f.o.outlines.entries()) {
        const r = a.relief({ name: `${f.name}:claim-${k}`, outline: o, depth: f.o.depth, thickness: 0.006, color: '#000000', base: false });
        for (const c of r.children.slice()) {
          const cm = c as THREE.Mesh;
          r.remove(cm);
          cm.geometry?.dispose();
          (cm.material as THREE.Material | undefined)?.dispose?.();
        }
        r.parent?.remove(r);
      }
    });
  }
}

export function insideOutline(o: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i];
    const [xj, yj] = o[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function nearOutline(o: ReadonlyArray<readonly [number, number]>, u: number, v: number, m: number, aspect: number): boolean {
  if (m <= 0) return false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const ex = (o[i][0] - o[j][0]) * aspect;
    const ey = o[i][1] - o[j][1];
    const px = (u - o[j][0]) * aspect;
    const py = v - o[j][1];
    const t = Math.min(1, Math.max(0, (px * ex + py * ey) / (ex * ex + ey * ey || 1)));
    if (Math.hypot(px - ex * t, py - ey * t) < m * aspect) return true;
  }
  return false;
}

/**
 * The figures' material: the kit's lit, grained, vertex-coloured pigment, with the original projected
 * from the painter's eye on the fragments he saw (depth and ownership maps, per fragment). At his eye the flagged surface is exactly the
 * canvas; seen from elsewhere the paint stays on the surface it was laid on, fading to the pigment only
 * where that surface turns edge-on to his eye (where projected paint would streak).
 */
function figureMaterial(a: AtelierContext, cosP: number, sinP: number, tanH: number, tanV: number, zTex: THREE.Texture, oTex: THREE.Texture, id: number): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.side = THREE.DoubleSide;
  const base = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    base(shader, renderer);
    shader.uniforms.uFigOrig = { value: a.original };
    shader.uniforms.uFigEye = { value: a.eye.clone() };
    shader.uniforms.uFigCam = { value: new THREE.Vector4(cosP, sinP, tanH, tanV) };
    shader.uniforms.uFigZ = { value: zTex };
    shader.uniforms.uFigOwner = { value: oTex };
    shader.uniforms.uFigId = { value: id };
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uFigOrig;
        uniform sampler2D uFigZ;
        uniform sampler2D uFigOwner;
        uniform float uFigId;
        uniform vec3 uFigEye;
        uniform vec4 uFigCam;`,
      )
      .replace(
        'diffuseColor.rgb *= atGrain();',
        `diffuseColor.rgb *= atGrain();
        vec3 fgD = vAtW - uFigEye;
        vec3 fgC = vec3(fgD.x, fgD.y * uFigCam.x + fgD.z * uFigCam.y, fgD.y * uFigCam.y - fgD.z * uFigCam.x);
        float fgZ = max(fgC.z, 1e-3);
        vec2 fgUv = vec2(0.5 + fgC.x / (fgZ * uFigCam.z) * 0.5, 0.5 + fgC.y / (fgZ * uFigCam.w) * 0.5);
        vec2 fgSt = vec2(fgUv.x, 1.0 - fgUv.y);
        float fgIn = step(0.0, fgUv.x) * step(fgUv.x, 1.0) * step(0.0, fgUv.y) * step(fgUv.y, 1.0) * step(1e-3, fgC.z);
        // seen by the painter: nearest along his ray, and his paint there belongs to this figure
        float fgNear = texture2D(uFigZ, fgSt).r;
        float fgOwner = texture2D(uFigOwner, fgSt).r * 255.0;
        float fgNearest = fgIn * step(fgC.z, fgNear + 0.01 + 0.004 * fgC.z);
        float fgSeen = fgNearest * step(abs(fgOwner - uFigId), 0.5);
        // nearest but outside the traced contour: a solid rim the painter saw as background
        float fgRim = fgNearest * step(fgOwner, 0.5);
        vec3 fgPaint = texture2D(uFigOrig, clamp(fgUv, 0.0, 1.0)).rgb;
        vec3 fgToEye = normalize(uFigEye - vAtW);
        vec3 fgFn = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
        fgFn *= dot(fgFn, vAtN) < 0.0 ? -1.0 : 1.0;
        float fgFace = smoothstep(0.05, 0.3, dot(fgFn, fgToEye));
        float fgOff = smoothstep(0.003, 0.04, 1.0 - dot(normalize(cameraPosition - vAtW), fgToEye));
        float fgCos = 1.0 - dot(normalize(cameraPosition - vAtW), fgToEye);
        float fgW = fgSeen * mix(1.0, fgFace, fgOff) + fgRim * (1.0 - smoothstep(0.0004, 0.005, fgCos));
        diffuseColor.rgb = mix(diffuseColor.rgb, fgPaint, fgW);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float fgLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(fgPaint, vec3(0.333))), 0.35, 1.3);
        outgoingLight = mix(outgoingLight, fgPaint * mix(1.0, fgLit, 0.25), fgW * 0.9);
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'atelier-kit+figure3';
  return m;
}

/**
 * Long hair falling from round the skull: `n` strands from a ring at head-local height `y` spanning
 * `arc` degrees either side of the back (180 = all round to the face), dropping `length` metres with a
 * slight outward flare and wave, blended into one grooved mass.
 */
export function hairFall(s: HeadSpec, o: { arc: number; n: number; y?: number; length: number; r: number; paint: Paint; flare?: number; skip?: (deg: number) => boolean }): Prim[] {
  const out: Prim[] = [];
  const y0 = o.y ?? 0.08;
  for (let i = 0; i < o.n; i++) {
    const deg = -o.arc + (2 * o.arc * i) / Math.max(1, o.n - 1);
    if (o.skip?.(deg)) continue;
    const t = (deg * Math.PI) / 180;
    // ring on the skull: x across, z front-back (back is -z)
    const lx = Math.sin(t) * 0.37;
    const lz = -Math.cos(t) * 0.4 - 0.02;
    const top = headPoint(s, V(lx, y0, lz));
    const out1 = headPoint(s, V(lx * 1.25, y0, lz * 1.2)).sub(headPoint(s, V(0, y0, 0))).setY(0).normalize();
    const L = o.length * (0.85 + 0.3 * hash3(i, 3, 7));
    const mid = top.clone().addScaledVector(out1, (o.flare ?? 0.02) * 0.6).add(V(0, -L * 0.5, 0)).addScaledVector(out1, 0.008 * Math.sin(i * 2.3));
    const end = top.clone().addScaledVector(out1, o.flare ?? 0.02).add(V(0, -L, 0));
    out.push(limb(top, mid, o.r, o.r * 1.05, o.paint, { k: o.r * 0.9 }), limb(mid, end, o.r * 1.05, o.r * 0.7, o.paint, { k: o.r * 0.9 }));
  }
  return out;
}

export { V };

/* ------------------------------------------------------------------ hands */

export interface HandSpec {
  wrist: THREE.Vector3;
  /** toward the finger tips */
  dir: THREE.Vector3;
  /** out of the back of the hand */
  back: THREE.Vector3;
  /** 1 = an adult man's hand (about 0.18 m wrist to finger tip) */
  size?: number;
  /** 0 open, 1 a closed grip */
  curl?: number;
  /** +1 when the thumb lies on the dir x back side, -1 on the other */
  thumb?: 1 | -1;
  skin: Paint;
  nail?: string;
}

/** palm, four jointed fingers and a thumb as smooth primitives (mesh them finely: h ~ 0.004) */
export function handPrims(s: HandSpec): Prim[] {
  const D = s.dir.clone().normalize();
  const N = s.back.clone().sub(D.clone().multiplyScalar(s.back.dot(D))).normalize();
  const S = D.clone().cross(N).normalize();
  const k = s.size ?? 1;
  const curl = s.curl ?? 0.4;
  const th = s.thumb ?? 1;
  const out: Prim[] = [];
  const W = s.wrist;
  out.push(ellipsoid(W.clone().addScaledVector(D, 0.045 * k), [0.037 * k, 0.014 * k, 0.047 * k], s.skin, 0.008, [S, N, D]));
  out.push(limb(W.clone().addScaledVector(D, -0.03 * k), W.clone().addScaledVector(D, 0.01 * k), 0.024 * k, 0.026 * k, s.skin, { k: 0.01, flat: { axis: N, factor: 0.65 } }));
  const lens = [0.072, 0.082, 0.077, 0.062];
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 0.0185 * k * th;
    let p = W.clone().addScaledVector(D, 0.083 * k - Math.abs(i - 1.3) * 0.004 * k).addScaledVector(S, off);
    let ang = curl * 1.0;
    const segs = [0.45, 0.32, 0.23];
    for (let j = 0; j < 3; j++) {
      const dir = D.clone().multiplyScalar(Math.cos(ang)).addScaledVector(N, -Math.sin(ang));
      const q = p.clone().addScaledVector(dir, lens[i] * segs[j] * k);
      const r0 = (0.0088 - j * 0.0011) * k;
      out.push(limb(p, q, r0, r0 * 0.88, s.skin, { k: 0.004 }));
      p = q;
      ang += curl * 0.85;
    }
  }
  // thumb from the heel of the hand, across toward the fingers
  const tb = W.clone().addScaledVector(D, 0.02 * k).addScaledVector(S, -0.03 * k * th).addScaledVector(N, -0.006 * k);
  const td = D.clone().multiplyScalar(0.75).addScaledVector(S, -0.45 * th).addScaledVector(N, -0.35 - curl * 0.3).normalize();
  const tm = tb.clone().addScaledVector(td, 0.035 * k);
  const td2 = td.clone().addScaledVector(S, 0.5 * th * curl).addScaledVector(N, -0.2).normalize();
  out.push(limb(tb, tm, 0.012 * k, 0.0105 * k, s.skin, { k: 0.008 }));
  out.push(limb(tm, tm.clone().addScaledVector(td2, 0.03 * k), 0.0105 * k, 0.0085 * k, s.skin, { k: 0.004 }));
  return out;
}

/**
 * Sections for a column read off a traced contour: at each row v the outermost crossings (clamped to
 * [uMin, uMax]) at forward depth `depth`, with the given front and back depth per row.
 */
export function rowsFromOutline(a: AtelierContext, o: UV[], rows: Array<[number, number, number]>, depth: number, clamp: [number, number] = [-1, 2], shrink = 0.97): Section[] {
  const out: Section[] = [];
  for (const [v, front, back] of rows) {
    const xs: number[] = [];
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const [ui, vi] = o[i];
      const [uj, vj] = o[j];
      if (vi > v !== vj > v) xs.push(ui + ((v - vi) * (uj - ui)) / (vj - vi));
    }
    if (xs.length < 2) continue;
    const uL = Math.max(clamp[0], Math.min(...xs));
    const uR = Math.min(clamp[1], Math.max(...xs));
    const l = a.pixel(uL, v, depth);
    const r = a.pixel(uR, v, depth);
    out.push({ y: (l.y + r.y) / 2, x: (l.x + r.x) / 2, z: (l.z + r.z) / 2 - (back - front) / 2, w: (Math.hypot(r.x - l.x, r.z - l.z) / 2) * shrink, front: (front + back) / 2, back: (front + back) / 2 });
  }
  return out;
}

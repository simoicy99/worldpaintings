import * as THREE from 'three';

/**
 * Drapery built on the posed bodies, three ways:
 *
 *  - robe(): a garment hanging from the body under gravity. Ring by ring from its top down to
 *    its hem, the cloth is the convex hull of everything it has passed over (shoulders, chest,
 *    thighs, knees): where the hull is the body at that height the cloth lies on it, where it
 *    was carried from above it hangs free, and its vertical folds deepen with the free fall;
 *  - sheet(): a mantle or loose fall lofted through authored cross-sections from its support
 *    (a shoulder, a lap) to its free end, its folds running along the pull, deepening away
 *    from the support;
 *  - shell(): close cloth on a region of the body (sleeves, bodice), lifted off the skin.
 *
 * All are thin open surfaces (drawn double-sided, the inside shaded dark) with a rolled hem
 * along every free edge, pushed outside the body that wears them.
 *
 * Every geometry carries `aCav` (0 ridge .. 1 deepest hollow) for the local paint.
 */

const UP = new THREE.Vector3(0, 1, 0);

export function hash(i: number, s: number): number {
  const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function noise1(x: number, s: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return hash(i, s) * (1 - u) + hash(i + 1, s) * u;
}

/** posed body surface for collision: a spatial hash of its vertices and normals */
export class Field {
  private readonly cells = new Map<string, number[]>();
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  constructor(private readonly cell = 0.06) {}

  add(pos: ArrayLike<number>, nrm: ArrayLike<number>, keep?: (i: number) => boolean): this {
    const n = pos.length / 3;
    for (let i = 0; i < n; i++) {
      if (keep && !keep(i)) continue;
      const k = this.pos.length / 3;
      this.pos.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      this.nrm.push(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]);
      const key = this.key(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      let c = this.cells.get(key);
      if (!c) this.cells.set(key, (c = []));
      c.push(k);
    }
    return this;
  }

  private key(x: number, y: number, z: number): string {
    return `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)},${Math.floor(z / this.cell)}`;
  }

  /** nearest body vertex within one cell ring: index or -1 */
  nearest(p: THREE.Vector3): number {
    const cx = Math.floor(p.x / this.cell);
    const cy = Math.floor(p.y / this.cell);
    const cz = Math.floor(p.z / this.cell);
    let best = -1;
    let bd = Infinity;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const c = this.cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
          if (!c) continue;
          for (const k of c) {
            const d = (this.pos[k * 3] - p.x) ** 2 + (this.pos[k * 3 + 1] - p.y) ** 2 + (this.pos[k * 3 + 2] - p.z) ** 2;
            if (d < bd) {
              bd = d;
              best = k;
            }
          }
        }
    return best;
  }

  /** pushes p out of the body so it lies at least `ease` outside its surface; returns the lift */
  push(p: THREE.Vector3, ease: number): number {
    const k = this.nearest(p);
    if (k < 0) return 0;
    const nx = this.nrm[k * 3];
    const ny = this.nrm[k * 3 + 1];
    const nz = this.nrm[k * 3 + 2];
    const d = (p.x - this.pos[k * 3]) * nx + (p.y - this.pos[k * 3 + 1]) * ny + (p.z - this.pos[k * 3 + 2]) * nz;
    if (d >= ease) return 0;
    const lift = ease - d;
    p.x += nx * lift;
    p.y += ny * lift;
    p.z += nz * lift;
    return lift;
  }
}

/* ---------------- geometry helpers ---------------- */

interface Grid {
  pos: Float32Array;
  cav: Float32Array;
  cols: number;
  rows: number;
  /** close the columns into a tube */
  wrap: boolean;
}

function gridGeometry(g: Grid): THREE.BufferGeometry {
  const idx: number[] = [];
  const C = g.cols;
  const cw = g.wrap ? C : C - 1;
  for (let r = 0; r + 1 < g.rows; r++) {
    for (let c = 0; c < cw; c++) {
      const c1 = (c + 1) % C;
      const a = r * C + c;
      const b = r * C + c1;
      const d = (r + 1) * C + c;
      const e = (r + 1) * C + c1;
      idx.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(g.pos, 3));
  geo.setAttribute('aCav', new THREE.BufferAttribute(g.cav, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Laplacian smoothing of a grid's interior (rows/cols neighbours), `it` iterations */
function smoothGrid(g: Grid, it: number, keepRows: number[] = [], k = 0.5): void {
  const C = g.cols;
  const tmp = new Float32Array(g.pos.length);
  for (let n = 0; n < it; n++) {
    tmp.set(g.pos);
    for (let r = 1; r + 1 < g.rows; r++) {
      if (keepRows.includes(r)) continue;
      for (let c = 0; c < C; c++) {
        if (!g.wrap && (c === 0 || c === C - 1)) continue;
        const cl = (c - 1 + C) % C;
        const cr = (c + 1) % C;
        for (let j = 0; j < 3; j++) {
          const i0 = (r * C + c) * 3 + j;
          const avg = (tmp[(r * C + cl) * 3 + j] + tmp[(r * C + cr) * 3 + j] + tmp[((r - 1) * C + c) * 3 + j] + tmp[((r + 1) * C + c) * 3 + j]) / 4;
          g.pos[i0] = tmp[i0] + (avg - tmp[i0]) * k;
        }
      }
    }
  }
}

/** a round tube through a polyline (closed or open): the rolled hem that gives cloth its thickness */
export function roll(points: THREE.Vector3[], radius: number, closed: boolean, cav = 0.3): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const R = 5;
  const n = points.length;
  const pos = new Float32Array(n * R * 3);
  // negative: marks a hem (figpaint.ts lets it carry the paint without a facing test; the shader clamps it)
  const cv = new Float32Array(n * R).fill(-0.01 - cav);
  let prevN = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const b = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const t = b.clone().sub(a).normalize();
    let nn = i === 0 ? (Math.abs(t.y) < 0.9 ? UP.clone() : new THREE.Vector3(1, 0, 0)) : prevN.clone();
    nn.addScaledVector(t, -nn.dot(t));
    if (nn.lengthSq() < 1e-8) nn = Math.abs(t.y) < 0.9 ? UP.clone() : new THREE.Vector3(1, 0, 0);
    nn.normalize();
    prevN = nn;
    const bb = new THREE.Vector3().crossVectors(t, nn);
    for (let k = 0; k < R; k++) {
      const th = (k / R) * Math.PI * 2;
      const p = points[i].clone().addScaledVector(nn, Math.cos(th) * radius).addScaledVector(bb, Math.sin(th) * radius);
      p.toArray(pos, (i * R + k) * 3);
    }
  }
  return gridGeometry({ pos, cav: cv, cols: R, rows: n, wrap: true });
  void closed;
}

/* ---------------- robe ---------------- */

export interface RobeOptions {
  /** posed body points the robe passes over (its wearer's covered region) */
  points: THREE.Vector3[];
  /** top of the robe (world y) and its hem (world y, or per angle from the body's front) */
  top: number;
  hem: number | ((angle: number) => number);
  /** the wearer's facing (angle 0 of the hem function) */
  facing: THREE.Vector3;
  ease?: number;
  folds?: number;
  depth?: number;
  seed?: number;
  /** a girdle at this height pulls the cloth in and blouses it above */
  belt?: number;
  /** spread of the hem where it reaches the floor */
  pool?: number;
  /** outward swing below the girdle, metres per metre of fall */
  flare?: number;
  /** a sloping upper edge (world y per angle from the front): above it the column ends */
  neckline?: (angle: number) => number;
  /** relaxation passes over the finished cloth (default 2); more for a leaning body, whose
   * ring-to-ring hull steps otherwise show as terraces */
  smooth?: number;
  field?: Field;
  /** height of whatever the cloth comes to rest on (floor, bed, block) */
  ground?: (x: number, z: number) => number;
  cols?: number;
  dy?: number;
}

interface HP {
  x: number;
  z: number;
  y: number;
}

function cross2(o: HP, a: HP, b: HP): number {
  return (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
}

function hull(pts: HP[]): HP[] {
  if (pts.length < 3) return pts.slice();
  const p = pts.slice().sort((a, b) => a.x - b.x || a.z - b.z);
  const lo: HP[] = [];
  for (const q of p) {
    while (lo.length >= 2 && cross2(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const up: HP[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (up.length >= 2 && cross2(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop();
    up.push(q);
  }
  up.pop();
  lo.pop();
  return lo.concat(up);
}

/** ray from c along (dx, dz) to the hull boundary: distance and the boundary's source height */
function rayHull(h: HP[], cx: number, cz: number, dx: number, dz: number): { r: number; y: number } {
  let best = { r: 0, y: 0 };
  for (let i = 0; i < h.length; i++) {
    const a = h[i];
    const b = h[(i + 1) % h.length];
    const ex = b.x - a.x;
    const ez = b.z - a.z;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const ax = a.x - cx;
    const az = a.z - cz;
    const t = (ax * ez - az * ex) / den;
    const s = (ax * dz - az * dx) / den;
    if (t > 0 && s >= -1e-6 && s <= 1 + 1e-6 && t > best.r) best = { r: t, y: a.y + (b.y - a.y) * s };
  }
  return best;
}

export function robe(o: RobeOptions): THREE.BufferGeometry {
  const ease = o.ease ?? 0.025;
  const folds = o.folds ?? 9;
  const depth = o.depth ?? 0.05;
  const seed = o.seed ?? 1;
  const C = o.cols ?? 72;
  const dy = o.dy ?? 0.025;
  const f = o.facing.clone().setY(0).normalize();
  const base0 = Math.atan2(f.z, f.x);
  const hemAt = (th: number) => (typeof o.hem === 'number' ? o.hem : o.hem(th - base0));
  let hemMin = Infinity;
  for (let c = 0; c < C; c++) hemMin = Math.min(hemMin, hemAt((c / C) * Math.PI * 2 + base0));
  const pts = o.points.filter((p) => p.y <= o.top).map((p) => ({ x: p.x, z: p.z, y: p.y })).sort((a, b) => b.y - a.y);
  const R = Math.max(2, Math.ceil((o.top - hemMin) / dy) + 1);
  const pos = new Float32Array(R * C * 3);
  const cav = new Float32Array(R * C);
  let h: HP[] = [];
  let next = 0;
  let cx = 0;
  let cz = 0;
  const free = new Float32Array(C);
  const lastR = new Float32Array(C);
  const tCol = new Float32Array(C);
  let girdled = false;
  for (let r = 0; r < R; r++) {
    const y = o.top - (r * (o.top - hemMin)) / (R - 1);
    const add: HP[] = [];
    while (next < pts.length && pts[next].y >= y) add.push(pts[next++]);
    // below a girdle the skirt hangs from the hips: what lay above the girdle no longer holds it out
    let reset = false;
    if (o.belt !== undefined && !girdled && y < o.belt) {
      girdled = true;
      reset = true;
      h = hull(pts.filter((p) => p.y <= o.belt! + 0.015 && p.y >= y));
    }
    if (add.length) h = hull(h.concat(add));
    if (h.length < 3) {
      // nothing above yet: a small ring round the first points
      const p0 = pts[0] ?? { x: 0, z: 0, y };
      h = [0, 1, 2, 3].map((k) => ({ x: p0.x + Math.cos(k * 1.57) * 0.05, z: p0.z + Math.sin(k * 1.57) * 0.05, y: p0.y }));
    }
    // area centroid of the hull, followed smoothly ring to ring
    let A = 0;
    let gx = 0;
    let gz = 0;
    for (let i = 0; i < h.length; i++) {
      const a = h[i];
      const b = h[(i + 1) % h.length];
      const w = a.x * b.z - b.x * a.z;
      A += w;
      gx += (a.x + b.x) * w;
      gz += (a.z + b.z) * w;
    }
    if (Math.abs(A) > 1e-9) {
      gx /= 3 * A;
      gz /= 3 * A;
    } else {
      gx = h[0].x;
      gz = h[0].z;
    }
    if (r === 0) {
      cx = gx;
      cz = gz;
    } else {
      cx += (gx - cx) * 0.35;
      cz += (gz - cz) * 0.35;
    }
    const belt = o.belt !== undefined ? Math.exp(-(((y - o.belt) / 0.03) ** 2)) : 0;
    const blouse = o.belt !== undefined ? Math.exp(-(((y - o.belt - 0.06) / 0.05) ** 2)) : 0;
    for (let c = 0; c < C; c++) {
      const th = (c / C) * Math.PI * 2 + base0;
      const dx = Math.cos(th);
      const dz = Math.sin(th);
      const hit = rayHull(h, cx, cz, dx, dz);
      const hem = hemAt(th);
      const fr = Math.max(0, hit.y - y);
      free[c] = fr;
      // how freely the cloth hangs here, eased down each column: the hull's boundary point (and
      // so its height) changes from ring to ring, and a raw measure would step the cloth outward
      // ring by ring into terraces
      const tRaw = THREE.MathUtils.smoothstep(fr, 0.0, 0.35);
      const tFree = r === 0 || reset ? tRaw : tCol[c] + (tRaw - tCol[c]) * 0.15;
      tCol[c] = tFree;
      // folds: pipes round the hem, a slow drift so they run a little diagonal
      const w = th * folds + 0.8 * Math.sin(th * 2 + seed) + 0.6 * noise1(y * 3 + c * 0.0, seed) + seed;
      const fold = Math.sin(w) + 0.4 * Math.sin(2.1 * w + seed * 1.7) + 0.5 * (noise1(th * folds * 0.7 + y * 2, seed + 3) - 0.5);
      const amp = depth * (0.2 + 0.8 * tFree) * (1 - 0.8 * belt) + depth * 0.6 * blouse;
      let rr = hit.r + ease * (1 - 0.6 * belt) + amp * fold * 0.5 + amp * 0.5;
      if (y < 0.08 && o.pool) rr += o.pool * (1 - y / 0.08);
      // a skirt swings out below its girdle: more cloth than hips, the folds opening as they fall
      if (o.flare && o.belt !== undefined && y < o.belt) rr += o.flare * (o.belt - y) * (0.75 + 0.5 * (0.5 + 0.5 * fold));
      // never draw in where the cloth above already hung out (gravity keeps the fall)
      // (tension lets it come back in at most ~50 degrees from the vertical)
      if (r > 0 && !reset && belt < 0.3) rr = Math.max(rr, lastR[c] - dy * (0.25 + 1.0 * (1 - tFree)));
      lastR[c] = rr;
      const p = new THREE.Vector3(cx + dx * rr, Math.max(r === R - 1 ? Math.max(0.006, hem + 0.015 * (noise1(c * 0.6, seed + 9) - 0.5)) : y, Math.max(y, hem)), cz + dz * rr);
      if (o.field) {
        // out of the body sideways only: a ring keeps its height, or on a leaning chest the
        // rings would ride up over each other into terraces
        const y0 = p.y;
        o.field.push(p, ease * 0.6);
        p.y = y0;
      }
      if (o.ground) p.y = Math.max(p.y, o.ground(p.x, p.z) + 0.006);
      p.toArray(pos, (r * C + c) * 3);
      cav[r * C + c] = THREE.MathUtils.clamp(0.5 - 0.5 * fold, 0, 1) * (0.3 + 0.7 * tFree);
    }
  }
  // rows below a column's own hem collapse onto it (and those above its neckline onto that)
  for (let c = 0; c < C; c++) {
    const th = (c / C) * Math.PI * 2 + base0;
    if (o.neckline) {
      const ny = o.neckline(th - base0);
      let k = 0;
      while (k < R - 1 && pos[(k * C + c) * 3 + 1] > ny) k++;
      if (k > 0) {
        // the edge itself lies exactly on the neckline, between the two rows it falls between
        const a = (k - 1) * C + c;
        const b = k * C + c;
        const ya = pos[a * 3 + 1];
        const yb = pos[b * 3 + 1];
        const t = ya > yb ? THREE.MathUtils.clamp((ya - ny) / (ya - yb), 0, 1) : 1;
        for (let j = 0; j < 3; j++) pos[a * 3 + j] += (pos[b * 3 + j] - pos[a * 3 + j]) * t;
        for (let r = 0; r < k - 1; r++) for (let j = 0; j < 3; j++) pos[(r * C + c) * 3 + j] = pos[a * 3 + j];
      }
    }
    const hem = Math.max(0.006, hemAt(th));
    for (let r = 0; r < R; r++) {
      const i = (r * C + c) * 3 + 1;
      if (pos[i] < hem) pos[i] = hem;
      if (o.ground) pos[i] = Math.max(pos[i], o.ground(pos[i - 1], pos[i + 1]) + 0.006);
    }
  }
  const g: Grid = { pos, cav, cols: C, rows: R, wrap: true };
  smoothGrid(g, o.smooth ?? 2, [0, R - 1], 0.35);
  // the hollows' shade follows the folds, not the hull's slices: the free-fall measure steps from
  // ring to ring where the body above changes, which would draw contour lines across the cloth
  const tmp = new Float32Array(cav.length);
  for (let it = 0; it < 6; it++) {
    tmp.set(cav);
    for (let r = 0; r < R; r++)
      for (let c = 0; c < C; c++) {
        const up = Math.max(0, r - 1);
        const dn = Math.min(R - 1, r + 1);
        cav[r * C + c] = 0.4 * tmp[r * C + c] + 0.2 * (tmp[up * C + c] + tmp[dn * C + c]) + 0.1 * (tmp[r * C + ((c + 1) % C)] + tmp[r * C + ((c + C - 1) % C)]);
      }
  }
  const geo = gridGeometry(g);
  geo.userData.hem = Array.from({ length: C }, (_, c) => new THREE.Vector3().fromArray(pos, ((R - 1) * C + c) * 3));
  geo.userData.top = Array.from({ length: C }, (_, c) => new THREE.Vector3().fromArray(pos, c * 3));
  void free;
  return geo;
}

/* ---------------- sheet ---------------- */

export interface SheetOptions {
  /** cross-sections from the support (first) to the free end (last), each across the cloth's width */
  rows: THREE.Vector3[][];
  ease?: number;
  folds?: number;
  depth?: number;
  seed?: number;
  /** samples across and along */
  cols?: number;
  len?: number;
  field?: Field;
  /** how far from the support the folds reach full depth (0..1 of the length) */
  reach?: number;
  /** fraction of the length that lies flat on its support before folds begin (default 0) */
  still?: number;
  /** height of whatever the cloth comes to rest on */
  ground?: (x: number, z: number) => number;
}

function resample(pts: THREE.Vector3[], n: number): THREE.Vector3[] {
  if (pts.length === 1) return Array.from({ length: n }, () => pts[0].clone());
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  return Array.from({ length: n }, (_, i) => c.getPoint(i / (n - 1)));
}

export function sheet(o: SheetOptions): THREE.BufferGeometry {
  const C = o.cols ?? 28;
  const L = o.len ?? 40;
  const ease = o.ease ?? 0.02;
  const folds = o.folds ?? 4;
  const depth = o.depth ?? 0.04;
  const seed = o.seed ?? 2;
  const reach = o.reach ?? 0.6;
  const across = o.rows.map((r) => resample(r, C));
  const pos = new Float32Array(C * L * 3);
  const cav = new Float32Array(C * L);
  for (let c = 0; c < C; c++) {
    const col = resample(across.map((r) => r[c]), L);
    for (let r = 0; r < L; r++) col[r].toArray(pos, (r * C + c) * 3);
  }
  // folds along the pull: displacement along the surface normal, growing away from the support
  const g: Grid = { pos, cav, cols: C, rows: L, wrap: false };
  const geo0 = gridGeometry(g);
  const nrm = geo0.getAttribute('normal') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let r = 0; r < L; r++) {
    const v = r / (L - 1);
    const t = THREE.MathUtils.smoothstep(v, o.still ?? 0, reach);
    for (let c = 0; c < C; c++) {
      const u = c / (C - 1);
      const w = u * folds * Math.PI * 2 + 0.7 * Math.sin(v * 3 + seed) + 1.2 * noise1(u * 3 + v * 1.5, seed) + seed;
      const fold = Math.sin(w) + 0.35 * Math.sin(2.3 * w + seed) + 0.4 * (noise1(u * folds * 1.3 + v * 4, seed + 5) - 0.5);
      const edge = Math.min(1, Math.min(u, 1 - u) * 8);
      const amp = depth * (0.15 + 0.85 * t) * (0.4 + 0.6 * edge);
      const i = r * C + c;
      p.fromArray(pos, i * 3);
      p.x += nrm.getX(i) * amp * fold;
      p.y += nrm.getY(i) * amp * fold;
      p.z += nrm.getZ(i) * amp * fold;
      if (o.field) o.field.push(p, ease);
      if (o.ground) p.y = Math.max(p.y, o.ground(p.x, p.z) + 0.006);
      p.toArray(pos, i * 3);
      cav[i] = THREE.MathUtils.clamp(0.5 - 0.5 * fold, 0, 1) * (0.3 + 0.7 * t);
    }
  }
  geo0.dispose();
  smoothGrid(g, 1, [0], 0.3);
  if (o.field) {
    for (let i = 0; i < C * L; i++) {
      p.fromArray(pos, i * 3);
      o.field.push(p, ease * 0.8);
      if (o.ground) p.y = Math.max(p.y, o.ground(p.x, p.z) + 0.006);
      p.toArray(pos, i * 3);
    }
  }
  const geo = gridGeometry(g);
  const edge = (r0: number, c0: number, dr: number, dc: number, n: number) =>
    Array.from({ length: n }, (_, k) => new THREE.Vector3().fromArray(pos, ((r0 + dr * k) * C + c0 + dc * k) * 3));
  geo.userData.edges = [edge(L - 1, 0, 0, 1, C), edge(0, 0, 1, 0, L), edge(0, C - 1, 1, 0, L), edge(0, 0, 0, 1, C)];
  return geo;
}

/* ---------------- shell ---------------- */

export interface ShellOptions {
  pos: Float32Array;
  nrm: Float32Array;
  index: ArrayLike<number>;
  /** triangle count of `index` to consider */
  triangles: number;
  /** coverage 0..1 per body vertex; faces whose vertices are all >= 0.5 are kept */
  cover: (i: number) => number;
  /** lift off the skin, metres (scaled down where coverage fades) */
  offset: number;
  /** wrinkle depth, metres */
  wrinkle?: number;
  seed?: number;
}

export function shell(o: ShellOptions): THREE.BufferGeometry {
  const n = o.pos.length / 3;
  const cov = new Float32Array(n);
  for (let i = 0; i < n; i++) cov[i] = o.cover(i);
  const map = new Int32Array(n).fill(-1);
  const out: number[] = [];
  const cv: number[] = [];
  const idx: number[] = [];
  const seed = o.seed ?? 4;
  const wr = o.wrinkle ?? 0.006;
  const edgeCount = new Map<string, number>();
  for (let t = 0; t < o.triangles; t++) {
    const a = o.index[t * 3];
    const b = o.index[t * 3 + 1];
    const c = o.index[t * 3 + 2];
    if (cov[a] < 0.5 || cov[b] < 0.5 || cov[c] < 0.5) continue;
    const tri = [a, b, c].map((v) => {
      if (map[v] < 0) {
        map[v] = out.length / 3;
        const x = o.pos[v * 3];
        const y = o.pos[v * 3 + 1];
        const z = o.pos[v * 3 + 2];
        const w = (noise1(x * 22 + y * 9, seed) - 0.5) + 0.6 * (noise1(y * 31 - z * 13, seed + 2) - 0.5);
        const d = o.offset * (0.6 + 0.4 * Math.min(1, cov[v])) + wr * w;
        out.push(x + o.nrm[v * 3] * d, y + o.nrm[v * 3 + 1] * d, z + o.nrm[v * 3 + 2] * d);
        cv.push(THREE.MathUtils.clamp(0.4 - w, 0, 1));
      }
      return map[v];
    });
    idx.push(tri[0], tri[1], tri[2]);
    for (let k = 0; k < 3; k++) {
      const u = tri[k];
      const v = tri[(k + 1) % 3];
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      edgeCount.set(key, (edgeCount.get(key) ?? 0) + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.setAttribute('aCav', new THREE.Float32BufferAttribute(cv, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // free edges, chained into loops for the rolled hems
  const adj = new Map<number, number[]>();
  for (const [key, cnt] of edgeCount) {
    if (cnt !== 1) continue;
    const [u, v] = key.split(',').map(Number);
    (adj.get(u) ?? adj.set(u, []).get(u)!).push(v);
    (adj.get(v) ?? adj.set(v, []).get(v)!).push(u);
  }
  const seen = new Set<number>();
  const loops: THREE.Vector3[][] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop: number[] = [start];
    seen.add(start);
    let cur = start;
    for (;;) {
      const nx = (adj.get(cur) ?? []).find((v) => !seen.has(v));
      if (nx === undefined) break;
      seen.add(nx);
      loop.push(nx);
      cur = nx;
    }
    if (loop.length > 4) loops.push(loop.map((v) => new THREE.Vector3(out[v * 3], out[v * 3 + 1], out[v * 3 + 2])));
  }
  geo.userData.loops = loops;
  return geo;
}

/** merges geometries that share the same attribute set (position, normal, aCav) */
export function merge(geos: Array<THREE.BufferGeometry | null>): THREE.BufferGeometry {
  const list = geos.filter((g): g is THREE.BufferGeometry => !!g).map((g) => (g.index ? g : g));
  let nv = 0;
  let ni = 0;
  for (const g of list) {
    nv += g.getAttribute('position').count;
    ni += g.index ? g.index.count : g.getAttribute('position').count;
  }
  const pos = new Float32Array(nv * 3);
  const nrm = new Float32Array(nv * 3);
  const cav = new Float32Array(nv);
  const idx = new Uint32Array(ni);
  let ov = 0;
  let oi = 0;
  for (const g of list) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const q = g.getAttribute('normal') as THREE.BufferAttribute;
    const c = g.getAttribute('aCav') as THREE.BufferAttribute | undefined;
    for (let i = 0; i < p.count; i++) {
      pos[(ov + i) * 3] = p.getX(i);
      pos[(ov + i) * 3 + 1] = p.getY(i);
      pos[(ov + i) * 3 + 2] = p.getZ(i);
      nrm[(ov + i) * 3] = q.getX(i);
      nrm[(ov + i) * 3 + 1] = q.getY(i);
      nrm[(ov + i) * 3 + 2] = q.getZ(i);
      cav[ov + i] = c ? c.getX(i) : 0.3;
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[oi + i] = g.index.getX(i) + ov;
    else for (let i = 0; i < p.count; i++) idx[oi + i] = ov + i;
    ov += p.count;
    oi += g.index ? g.index.count : p.count;
    g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  return geo;
}

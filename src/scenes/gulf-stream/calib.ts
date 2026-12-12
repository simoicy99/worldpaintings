import * as THREE from 'three';

/**
 * Winslow Homer, The Gulf Stream: the painter's camera and the sea, solved from the source.
 *
 * Horizon at v = 0.226 under a 36 degree vertical field. The sloop's traced near gunwale, far rail
 * and transom outline were fitted (curve distance, 6.0 m hull, 2.28 m beam) for the eye height and the
 * hull's pose: the eye is 2.757 m above the mean sea at the boat, the hull centre 9.7 m ahead, bow
 * away to the left (55.2 degrees), heeled 15 degrees toward the painter and 4 degrees down by the head.
 * The painter stands on the broad crest of the swell behind the sloop.
 */

export const DEG = Math.PI / 180;
export const FOV = 36;
export const HORIZON = 0.226;
export const PITCH = Math.atan(-(1 - 2 * HORIZON) * Math.tan((FOV * DEG) / 2)) / DEG;

/** eye above the mean sea level of the sloop's trough (y = 0) */
export const EYE_Y = 2.757;
/** standing eye height above the crest under the painter */
export const EYE = 1.6;
/** the crest's top under the painter (his floor) */
export const RAFT_Y = EYE_Y - EYE;

/** fitted pose of the sloop (model space: s along, bow +, t across, port/near +, y up from waterline) */
export const BOAT = {
  cx: -0.4986,
  cz: -9.7307,
  yaw: 0.96401,
  heel: 15 * DEG,
  trim: -0.071054,
};

export type V3 = [number, number, number];
export type UV = [number, number];

/* ------------------------------------------------------------------ sea */

const SWELL_L = 30;
/** the open sea's height: a long swell whose crest carries the painter's raft, plus wind chop */
export function sea(x: number, z: number): number {
  const swell = 0.23 + 0.52 * Math.cos((2 * Math.PI * z) / SWELL_L + 0.06 * Math.sin(x * 0.21));
  const chop =
    0.07 * Math.sin(0.83 * x + 0.31 * z + 0.4) +
    0.05 * Math.sin(-0.47 * x + 1.13 * z + 2.1) +
    0.035 * Math.sin(1.9 * x + 1.4 * z) +
    0.02 * Math.sin(-2.7 * x + 2.2 * z + 0.7);
  return swell + chop;
}

/* ------------------------------------------------------------------ sloop model space */

const FWD = new THREE.Vector2(-Math.cos(BOAT.yaw), -Math.sin(BOAT.yaw));
const PORT = new THREE.Vector2(FWD.y, -FWD.x);

/** model point (s, t, y) of the hull to the unwarped world */
export function boatWorld(s: number, t: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
  const ch = Math.cos(BOAT.heel);
  const sh = Math.sin(BOAT.heel);
  const y1 = y * ch - t * sh;
  const t1 = y * sh + t * ch;
  const ct = Math.cos(BOAT.trim);
  const st = Math.sin(BOAT.trim);
  const s2 = s * ct - y1 * st;
  const y2 = s * st + y1 * ct;
  return out.set(BOAT.cx + s2 * FWD.x + t1 * PORT.x, y2, BOAT.cz + s2 * FWD.y + t1 * PORT.y);
}

/** world direction of the bow and of the near (port) side, horizontal */
export const BOW_DIR = FWD.clone();
export const PORT_DIR = PORT.clone();

/* ------------------------------------------------------------------ the painter's camera (same model as the atelier) */

export class Cam {
  readonly tanV = Math.tan((FOV * DEG) / 2);
  readonly tanH: number;
  readonly cp = Math.cos(PITCH * DEG);
  readonly sp = Math.sin(PITCH * DEG);
  readonly eye: THREE.Vector3;
  constructor(aspect: number, eyeY = EYE_Y) {
    this.tanH = this.tanV * aspect;
    this.eye = new THREE.Vector3(0, eyeY, 0);
  }
  ray(u: number, v: number, out = new THREE.Vector3()): THREE.Vector3 {
    const X = (2 * u - 1) * this.tanH;
    const Y = (1 - 2 * v) * this.tanV;
    return out.set(X, Y * this.cp + this.sp, Y * this.sp - this.cp);
  }
  pixel(u: number, v: number, depth: number, out = new THREE.Vector3()): THREE.Vector3 {
    const d = this.ray(u, v, out);
    return d.multiplyScalar(depth / Math.max(1e-4, -d.z)).add(this.eye);
  }
  project(p: THREE.Vector3): UV {
    const dx = p.x - this.eye.x;
    const dy = p.y - this.eye.y;
    const dz = p.z - this.eye.z;
    const cx = dx;
    const cy = dy * this.cp + dz * this.sp;
    const cz = Math.max(1e-6, dy * this.sp - dz * this.cp);
    return [0.5 + cx / (cz * this.tanH) / 2, 0.5 - cy / (cz * this.tanV) / 2];
  }
  /** where the ray through (u, v) meets the open sea (lifted by `lift`) */
  onSea(u: number, v: number, lift = 0): THREE.Vector3 {
    const d = this.ray(u, v).normalize();
    let t0 = 0.5;
    let t = 0.5;
    const at = (k: number) => this.eye.clone().addScaledVector(d, k);
    const below = (k: number) => {
      const p = at(k);
      return p.y <= sea(p.x, p.z) + lift;
    };
    while (t < 400 && !below(t)) {
      t0 = t;
      t += Math.max(0.05, t * 0.02);
    }
    let lo = t0;
    let hi = t;
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2;
      if (below(m)) hi = m;
      else lo = m;
    }
    return at(hi);
  }
}

/* ------------------------------------------------------------------ image-space thin-plate warp at constant depth */

/**
 * Moves geometry sideways on the painter's rays so a model meets the painted outline: every vertex
 * keeps its forward depth (and so its place in the walk), only its image position is displaced by a
 * thin-plate spline through the control pairs (model point -> traced image point).
 */
export class Warp {
  private readonly cu: number[] = [];
  private readonly cv: number[] = [];
  private wu: number[] = [];
  private wv: number[] = [];
  private au: number[] = [0, 0, 0];
  private av: number[] = [0, 0, 0];
  constructor(
    readonly cam: Cam,
    pairs: Array<{ p: THREE.Vector3; uv: UV }>,
    smooth = 2e-4,
  ) {
    const n = pairs.length;
    const du: number[] = [];
    const dv: number[] = [];
    for (const { p, uv } of pairs) {
      const [u, v] = cam.project(p);
      this.cu.push(u);
      this.cv.push(v);
      du.push(uv[0] - u);
      dv.push(uv[1] - v);
    }
    if (n < 3) {
      this.wu = new Array(n).fill(0);
      this.wv = new Array(n).fill(0);
      return;
    }
    const N = n + 3;
    const A: number[][] = Array.from({ length: N }, () => new Array(N).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] = i === j ? smooth : kernel(this.cu[i] - this.cu[j], this.cv[i] - this.cv[j]);
      A[i][n] = A[n][i] = 1;
      A[i][n + 1] = A[n + 1][i] = this.cu[i];
      A[i][n + 2] = A[n + 2][i] = this.cv[i];
    }
    const su = solve(A, [...du, 0, 0, 0]);
    const sv = solve(A, [...dv, 0, 0, 0]);
    this.wu = su.slice(0, n);
    this.au = su.slice(n);
    this.wv = sv.slice(0, n);
    this.av = sv.slice(n);
  }
  /** image displacement at (u, v) */
  shift(u: number, v: number): UV {
    let x = this.au[0] + this.au[1] * u + this.au[2] * v;
    let y = this.av[0] + this.av[1] * u + this.av[2] * v;
    for (let i = 0; i < this.cu.length; i++) {
      const k = kernel(u - this.cu[i], v - this.cv[i]);
      x += this.wu[i] * k;
      y += this.wv[i] * k;
    }
    return [x, y];
  }
  apply(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    const depth = -(p.z - this.cam.eye.z);
    if (depth < 0.3) return out.copy(p);
    const [u, v] = this.cam.project(p);
    const [du, dv] = this.shift(u, v);
    return this.cam.pixel(u + du, v + dv, depth, out);
  }
  geometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      this.apply(p.fromBufferAttribute(pos, i), p);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function kernel(dx: number, dy: number): number {
  const r2 = dx * dx + dy * dy;
  return r2 < 1e-12 ? 0 : 0.5 * r2 * Math.log(r2);
}

function solve(A0: number[][], b0: number[]): number[] {
  const n = b0.length;
  const A = A0.map((r) => r.slice());
  const b = b0.slice();
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]];
    [b[c], b[piv]] = [b[piv], b[c]];
    const d = A[c][c] || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / d;
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / (A[r][r] || 1e-12);
  }
  return x;
}

/** closest point on a traced polyline */
export function closestOn(poly: UV[], q: UV): UV {
  let best: UV = poly[0];
  let bd = Infinity;
  for (let i = 0; i + 1 < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[i + 1];
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey || 1e-12;
    const t = Math.max(0, Math.min(1, ((q[0] - ax) * ex + (q[1] - ay) * ey) / l2));
    const x = ax + ex * t;
    const y = ay + ey * t;
    const d = (x - q[0]) ** 2 + (y - q[1]) ** 2;
    if (d < bd) {
      bd = d;
      best = [x, y];
    }
  }
  return best;
}

/** deterministic generator */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

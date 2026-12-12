import * as THREE from 'three';

/**
 * The biscuit stack as rigid bodies: every biscuit is a flat oblong slab with
 * rounded ends and rounded edges, and every one is set down on what lies under it
 * (the plate's well and rising rim, or the biscuits of the course below) by
 * searching its tilt for the lowest resting pose that does not cut into anything.
 * The two that rise from the top have their feet on the lower course, inside the
 * gap of the top course, and lie back against the rear biscuit of that course.
 *
 * Pure geometry (three only), so the layout can be checked offline.
 */

export interface Slab {
  /** centre of the slab's mid-plane */
  c: THREE.Vector3;
  /** along its length, across its width, out of its top face */
  f: THREE.Vector3;
  s: THREE.Vector3;
  u: THREE.Vector3;
  L: number;
  W: number;
  T: number;
  seed: number;
}

/** plan superellipse exponent (rectangle with well-rounded ends), edge radius as a fraction of T, top dome */
export const SLAB = { n: 3.2, edge: 0.42, dome: 0.01 };

const Y = new THREE.Vector3(0, 1, 0);

/** basis from a heading (0 = running away from the painter, +pi/2 = running right), end lift and roll */
export function basis(yaw: number, pitch = 0, roll = 0): { f: THREE.Vector3; s: THREE.Vector3; u: THREE.Vector3 } {
  const f0 = new THREE.Vector3(Math.sin(yaw), 0, -Math.cos(yaw));
  const s0 = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
  const u0 = Y.clone();
  const f = f0.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(u0, Math.sin(pitch));
  const u1 = u0.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(f0, -Math.sin(pitch));
  const s = s0.clone().multiplyScalar(Math.cos(roll)).addScaledVector(u1, Math.sin(roll));
  const u = u1.clone().multiplyScalar(Math.cos(roll)).addScaledVector(s0, -Math.sin(roll));
  return { f, s, u };
}

/** superellipse level of a plan point: 1 on the outline */
export function level(L: number, W: number, lx: number, ly: number): number {
  const a = Math.abs(lx) / (L / 2);
  const b = Math.abs(ly) / (W / 2);
  return Math.pow(Math.pow(a, SLAB.n) + Math.pow(b, SLAB.n), 1 / SLAB.n);
}

/** distance (plan) from a point inside the outline to the outline, from the level's gradient */
export function edgeDistance(L: number, W: number, lx: number, ly: number): number {
  const a = L / 2;
  const b = W / 2;
  const A = Math.abs(lx) / a;
  const B = Math.abs(ly) / b;
  const n = SLAB.n;
  const k = Math.max(1e-6, Math.pow(Math.pow(A, n) + Math.pow(B, n), 1 / n));
  const g = Math.pow(k, 1 - n);
  const gx = (g * Math.pow(A, n - 1)) / a;
  const gy = (g * Math.pow(B, n - 1)) / b;
  return Math.max(0, (1 - k) / Math.max(1e-6, Math.hypot(gx, gy)));
}

/** how far the rounded edge draws the face in (towards the mid-plane) at plan distance d from the outline */
export function edgeDrop(T: number, d: number): number {
  const e = T * SLAB.edge;
  if (d >= e) return 0;
  return e - Math.sqrt(Math.max(0, e * e - (e - d) * (e - d)));
}

/** local height of the top (+1) or bottom (-1) face over plan point (lx, ly) inside the outline */
export function faceZ(L: number, W: number, T: number, lx: number, ly: number, side: 1 | -1): number {
  const d = edgeDistance(L, W, lx, ly);
  const k = level(L, W, lx, ly);
  const dome = side > 0 ? SLAB.dome * Math.max(0, 1 - k * k) : 0;
  return side * (T / 2 - edgeDrop(T, d)) + dome;
}

/** a point of the outline at parameter t (radians), local plan coordinates */
export function outline(L: number, W: number, t: number): [number, number] {
  const c = Math.cos(t);
  const s = Math.sin(t);
  const e = 2 / SLAB.n;
  return [(L / 2) * Math.sign(c) * Math.pow(Math.abs(c), e), (W / 2) * Math.sign(s) * Math.pow(Math.abs(s), e)];
}

/** height of the top face at (x, z), or -Infinity off the slab */
export function topAt(b: Slab, x: number, z: number): number {
  const p0 = b.c.clone().addScaledVector(b.u, b.T / 2);
  if (b.u.y < 0.2) return -Infinity;
  const y = p0.y - (b.u.x * (x - p0.x) + b.u.z * (z - p0.z)) / b.u.y;
  const d = new THREE.Vector3(x - b.c.x, y - b.c.y, z - b.c.z);
  const lx = d.dot(b.f);
  const ly = d.dot(b.s);
  if (level(b.L, b.W, lx, ly) > 1) return -Infinity;
  const lift = faceZ(b.L, b.W, b.T, lx, ly, 1) - b.T / 2;
  return y + lift / b.u.y;
}

/** local bottom-face points (lx, ly, lz) used for contacts */
function bottomSamples(L: number, W: number, T: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = -6; i <= 6; i++) {
    for (let j = -3; j <= 3; j++) {
      const lx = (i / 6) * (L / 2) * 0.995;
      const ly = (j / 3) * (W / 2) * 0.995;
      if (level(L, W, lx, ly) > 1) continue;
      out.push(new THREE.Vector3(lx, ly, faceZ(L, W, T, lx, ly, -1)));
    }
  }
  // round the outline, at a few distances into the rounded edge
  for (let q = 0; q < 48; q++) {
    const [ox, oy] = outline(L, W, (q / 48) * Math.PI * 2);
    for (const f of [0.995, 0.975, 0.95]) out.push(new THREE.Vector3(ox * f, oy * f, faceZ(L, W, T, ox * f, oy * f, -1)));
  }
  return out;
}

export type Support = (x: number, z: number) => number;

/** surface points of a slab (top, bottom and round the edge) */
export function slabPoints(b: Slab, around = 64, rings = 8): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < around; i++) {
    const [ox, oy] = outline(b.L, b.W, (i / around) * Math.PI * 2);
    for (let r = 0; r <= rings; r++) {
      const k = 1 - Math.pow(1 - r / rings, 1.6);
      const lx = ox * k * 0.999;
      const ly = oy * k * 0.999;
      for (const sd of [1, -1] as const) {
        out.push(b.c.clone().addScaledVector(b.f, lx).addScaledVector(b.s, ly).addScaledVector(b.u, faceZ(b.L, b.W, b.T, lx, ly, sd)));
      }
    }
  }
  return out;
}

/** how deep any of `pts` lies inside slab b */
export function depthIn(b: Slab, pts: THREE.Vector3[]): number {
  let worst = 0;
  const d = new THREE.Vector3();
  for (const p of pts) {
    d.copy(p).sub(b.c);
    const lx = d.dot(b.f);
    const ly = d.dot(b.s);
    if (level(b.L, b.W, lx, ly) >= 1) continue;
    const lz = d.dot(b.u);
    const top = faceZ(b.L, b.W, b.T, lx, ly, 1);
    const bot = faceZ(b.L, b.W, b.T, lx, ly, -1);
    if (lz <= bot || lz >= top) continue;
    worst = Math.max(worst, Math.min(lz - bot, top - lz, edgeDistance(b.L, b.W, lx, ly)));
  }
  return worst;
}

export interface Placement {
  x: number;
  z: number;
  yaw: number;
  L: number;
  W: number;
  T: number;
  seed: number;
}

/**
 * Sets a slab down on the support: over a grid of end lifts and rolls, the lowest
 * centre that clears every contact point; ties go to the more level pose.
 */
export function rest(p: Placement, support: Support): Slab {
  const pts = bottomSamples(p.L, p.W, p.T);
  let best: Slab | null = null;
  let bestScore = Infinity;
  for (let i = -12; i <= 12; i++) {
    const pitch = (i / 12) * 0.22;
    for (let j = -8; j <= 8; j++) {
      const roll = (j / 8) * 0.18;
      const { f, s, u } = basis(p.yaw, pitch, roll);
      let cy = -Infinity;
      for (const q of pts) {
        const ox = f.x * q.x + s.x * q.y + u.x * q.z;
        const oy = f.y * q.x + s.y * q.y + u.y * q.z;
        const oz = f.z * q.x + s.z * q.y + u.z * q.z;
        cy = Math.max(cy, support(p.x + ox, p.z + oz) - oy);
      }
      const score = cy + 0.004 * (Math.abs(pitch) + Math.abs(roll));
      if (score < bestScore) {
        bestScore = score;
        best = { c: new THREE.Vector3(p.x, cy, p.z), f, s, u, L: p.L, W: p.W, T: p.T, seed: p.seed };
      }
    }
  }
  return best as Slab;
}

/**
 * A slab whose lower end stands at `foot` (x, z of its lower end's tip) heading `yaw`:
 * lowered about its foot until its underside meets the support (two contacts: the foot
 * and the rest it leans on).
 */
export function lean(
  foot: { x: number; z: number },
  yaw: number,
  roll: number,
  dims: { L: number; W: number; T: number; seed: number },
  support: Support,
  others: Slab[] = [],
): { slab: Slab; pitch: number } {
  const otherPts = others.map((o) => slabPoints(o, 48, 5));
  const clear = (sl: Slab) => {
    for (const pts of otherPts) if (depthIn(sl, pts) > 0.004) return false;
    return true;
  };
  const pts = bottomSamples(dims.L, dims.W, dims.T);
  const footPts = pts.filter((q) => q.x < -dims.L * 0.38);
  const solve = (pitch: number, set: THREE.Vector3[]) => {
    const { f, s, u } = basis(yaw, pitch, roll);
    // centre so the lower end's tip sits over the foot point
    const cx = foot.x + f.x * (dims.L / 2);
    const cz = foot.z + f.z * (dims.L / 2);
    let cy = -Infinity;
    for (const q of set) {
      const ox = f.x * q.x + s.x * q.y + u.x * q.z;
      const oy = f.y * q.x + s.y * q.y + u.y * q.z;
      const oz = f.z * q.x + s.z * q.y + u.z * q.z;
      cy = Math.max(cy, support(cx + ox, cz + oz) - oy);
    }
    return { c: new THREE.Vector3(cx, cy, cz), f, s, u };
  };
  let pitch = 0.9;
  for (let k = 0; k < 300; k++) {
    const next = pitch - 0.003;
    if (next < 0) break;
    const all = solve(next, pts);
    const footOnly = solve(next, footPts).c.y;
    if (all.c.y > footOnly + 1e-4) break;
    if (!clear({ ...all, L: dims.L, W: dims.W, T: dims.T, seed: dims.seed })) break;
    pitch = next;
  }
  const r = solve(pitch, pts);
  return { slab: { ...r, L: dims.L, W: dims.W, T: dims.T, seed: dims.seed }, pitch };
}

/** surface height of the plate's top (well, rising rim) */
export function plateTop(c: { x: number; y: number; z: number }, rx: number, rz: number, profile: Array<[number, number]>): Support {
  return (x, z) => {
    const rr = Math.hypot((x - c.x) / rx, (z - c.z) / rz);
    if (rr > profile[profile.length - 1][0]) return c.y;
    for (let i = 0; i + 1 < profile.length; i++) {
      const [a, av] = profile[i];
      const [b, bv] = profile[i + 1];
      if (rr <= b) return c.y + av + ((rr - a) / Math.max(1e-9, b - a)) * (bv - av);
    }
    return c.y + profile[profile.length - 1][1];
  };
}

/** top surface of the plate, radius fraction -> height above the table */
export const PLATE_TOP: Array<[number, number]> = [
  [0, 0.085], [0.3, 0.085], [0.6, 0.088], [0.66, 0.096], [0.72, 0.112], [0.8, 0.142], [0.88, 0.154], [0.97, 0.16], [1.0, 0.152],
];

export interface StackInput {
  plate: { c: THREE.Vector3; rx: number; rz: number };
  eye: THREE.Vector3;
  /** painter ray through (u, v) */
  dir: (u: number, v: number) => THREE.Vector3;
}

/** where the painter's ray through (u, v) reaches height y */
function rayAtY(inp: StackInput, u: number, v: number, y: number): THREE.Vector3 {
  const d = inp.dir(u, v);
  return inp.eye.clone().addScaledVector(d, (y - inp.eye.y) / d.y);
}

/** stack centre on the plan, measured on the canvas: the foot of the stack's front at (0.69, 0.43) */
export const STACK = {
  T: 0.09,
  W: 0.26,
};

/** the two that rise from the top: painted foot and tip, length, how far the hidden foot sits behind the painted one */
const LEANERS = [
  { foot: [0.648, 0.34] as [number, number], tip: [0.678, 0.266] as [number, number], L: 0.74, rise: 0.2, back: 0.06, roll: 0.05, seed: 9 },
  { foot: [0.722, 0.345] as [number, number], tip: [0.757, 0.262] as [number, number], L: 0.82, rise: 0.2, back: 0, roll: -0.04, seed: 10 },
];

/**
 * Courses from the plate up, as painted: two biscuits running away from the
 * painter, a long one across (with its twin behind), two running away again (the
 * short left end and the long right one), the long top one across with its twin
 * at the back, and the two leaning on that rear one.
 */
export function layStack(inp: StackInput): Slab[] {
  const { c, rx, rz } = inp.plate;
  const plate = plateTop(c, rx, rz, PLATE_TOP);
  const placed: Slab[] = [];
  const support: Support = (x, z) => {
    let y = plate(x, z);
    for (const b of placed) y = Math.max(y, topAt(b, x, z));
    return y;
  };
  const { T, W } = STACK;
  // the stack's front foot as painted, on the well
  const front = rayAtY(inp, 0.69, 0.437, c.y + 0.085);
  const ox = front.x;
  const oz = front.z - 0.3;
  const put = (dx: number, dz: number, yaw: number, L: number, seed: number, w = W) => {
    const b = rest({ x: ox + dx, z: oz + dz, yaw, L, W: w, T, seed }, support);
    placed.push(b);
    return b;
  };
  const H = Math.PI / 2;
  // course 0: two running back
  put(-0.15, 0.0, 0.07, 0.78, 1);
  put(0.17, -0.03, -0.05, 0.76, 2);
  // course 1: across, front and back
  put(0.02, 0.24, H + 0.04, 0.9, 3);
  put(0.0, -0.24, H - 0.03, 0.86, 4);
  // course 2: running back, under the two leaning ones
  put(-0.3, -0.04, 0.3, 0.84, 5);
  put(0.26, -0.06, 0.45, 0.86, 6);
  // course 3: across, front (its right end lower, as painted) and the rear one they lean on
  put(0.0, 0.27, H + 0.05, 0.92, 7);
  put(0.08, -0.26, H - 0.04, 0.84, 8);
  // the two leaning biscuits, feet on course 2 between the front and rear biscuits of course 3
  const frontTop = placed[6];
  LEANERS.forEach((lb) => {
    // the hidden foot: just behind the top front biscuit, on the painted foot's ray
    const footZ = frontTop.c.z - W / 2 - 0.03 - lb.back;
    const d = inp.dir(lb.foot[0], lb.foot[1]);
    const fp = inp.eye.clone().addScaledVector(d, (footZ - inp.eye.z) / d.z);
    fp.y = support(fp.x, fp.z);
    // heading: toward the painted tip, taken where its ray is a little above the foot
    const tp = rayAtY(inp, lb.tip[0], lb.tip[1], fp.y + lb.rise);
    const yaw = Math.atan2(tp.x - fp.x, -(tp.z - fp.z));
    const foot = { x: fp.x, z: fp.z };
    placed.push(lean(foot, yaw, lb.roll, { L: lb.L, W, T, seed: lb.seed }, support, placed.slice()).slab);
  });
  return placed;
}

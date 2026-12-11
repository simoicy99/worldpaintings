import * as THREE from 'three';
import { Mesher, type V3 } from './mesh';

/**
 * Kakitsubata as Kōrin paints them: upright sword leaves in flat fans, a few
 * bent over at a third of their height, flower stalks as tall as the leaves,
 * each head three broad falls hanging out and down and three narrow standards
 * rising, in two blues; some buds still furled.
 */

const GREENS = ['#145a3c', '#1b6b46', '#217a50', '#2a8a5c', '#1d7048'].map((c) => new THREE.Color(c));
const LEAF_TIP = new THREE.Color('#4a9a68');
const LEAF_BASE = new THREE.Color('#2e5a3a');
const FALL_DARK = new THREE.Color('#1a2552');
const FALL_MID = new THREE.Color('#2a4596');
const FALL_LIGHT = new THREE.Color('#4f72c2');
const STANDARD = new THREE.Color('#2f4ea0');
const BUD = new THREE.Color('#222a5e');
const STALK = new THREE.Color('#2b6b45');

export interface PlantOptions {
  /** leaf length range (m) */
  height: [number, number];
  leaves: [number, number];
  /** chance of a flower stalk (and of a second one) */
  flower: number;
  /** chance a leaf bends over */
  droop: number;
  /** scale of the flower head */
  head?: number;
  /** blade width scale (grass is far narrower than an iris sword) */
  width?: number;
}

/** rejects points the painter would see where no painted object covers them */
export type Visible = (p: V3) => boolean;

const add = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const crossV = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** quadratic Bézier sampled n+1 times */
function bez(p0: V3, p1: V3, p2: V3, n: number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = (1 - t) * (1 - t);
    const b = 2 * (1 - t) * t;
    const c = t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1], a * p0[2] + b * p1[2] + c * p2[2]]);
  }
  return out;
}

/**
 * One fan (a rhizome's leaves) plus its stalks, rooted at `base`. Every leaf and
 * flower is tested with `visible` at several points and dropped if the painter
 * would see it outside the paint. Returns the number of leaves and flowers kept.
 */
export function plant(m: Mesher, base: V3, o: PlantOptions, rnd: () => number, visible: Visible): { leaves: number; flowers: number } {
  const fanAz = rnd() * Math.PI;
  const fanDir: V3 = [Math.cos(fanAz), 0, Math.sin(fanAz)];
  const fanN: V3 = [-fanDir[2], 0, fanDir[0]];
  const n = Math.round(o.leaves[0] + rnd() * (o.leaves[1] - o.leaves[0]));
  let leaves = 0;
  let flowers = 0;
  const green = GREENS[Math.floor(rnd() * GREENS.length)];
  for (let i = 0; i < n; i++) {
    const spread = (i / Math.max(1, n - 1) - 0.5) * 2; // −1 … 1 across the fan
    const L = o.height[0] + (o.height[1] - o.height[0]) * (0.55 + 0.45 * (1 - Math.abs(spread)) * rnd() + 0.2 * rnd());
    const lean = spread * (0.12 + rnd() * 0.22) + (rnd() - 0.5) * 0.08;
    const outLean = (rnd() - 0.5) * 0.18;
    const droop = rnd() < o.droop;
    const dir = norm(add(add([0, 1, 0], fanDir, lean), fanN, outLean));
    const root = add(base, fanDir, spread * 0.03);
    let pts: V3[];
    if (droop) {
      // rises, then folds over at about a third to half of its length
      const k = 0.35 + rnd() * 0.2;
      const bendTo = norm(add(add([0, -0.35, 0], fanDir, Math.sign(spread || 1) * 0.9), fanN, outLean * 2));
      const knee = add(root, dir, L * k);
      const a = bez(root, add(root, dir, L * k * 0.5), knee, 4);
      const b = bez(knee, add(knee, add(dir, bendTo), L * (1 - k) * 0.35), add(knee, bendTo, L * (1 - k)), 5);
      pts = [...a, ...b.slice(1)];
    } else {
      const tip = add(add(root, dir, L * 0.97), fanDir, lean * L * 0.25);
      pts = bez(root, add(root, [0, 1, 0], L * 0.55), tip, 8);
    }
    const w0 = (0.022 + rnd() * 0.02) * (o.width ?? 1);
    const side: V3[] = [];
    const half: number[] = [];
    const nrm: V3[] = [];
    const cols: THREE.Color[] = [];
    for (let j = 0; j < pts.length; j++) {
      const t = j / (pts.length - 1);
      const tan = norm(j + 1 < pts.length ? [pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1], pts[j + 1][2] - pts[j][2]] : [pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]]);
      const s = norm(crossV(tan, fanN));
      side.push(s);
      nrm.push(norm(crossV(s, tan)));
      const taper = t < 0.08 ? 0.7 + t * 3.75 : 1;
      const tip = Math.pow(Math.min(1, (1 - t) / 0.3), 0.8);
      half.push(w0 * taper * tip);
      cols.push(LEAF_BASE.clone().lerp(green, Math.min(1, t * 4)).lerp(LEAF_TIP, Math.max(0, t - 0.6) * 0.6));
    }
    if (!edgesClear(pts, side, half, visible)) continue;
    m.ribbon(pts, side, half, nrm, cols);
    leaves++;
  }
  // flower stalks
  const stalks = rnd() < o.flower ? (rnd() < o.flower * 0.5 ? 2 : 1) : 0;
  for (let k = 0; k < stalks; k++) {
    const Hs = o.height[0] + (o.height[1] - o.height[0]) * (0.7 + rnd() * 0.35);
    const lean: V3 = [(rnd() - 0.5) * 0.16, 1, (rnd() - 0.5) * 0.16];
    const root = add(base, fanN, (rnd() - 0.5) * 0.05);
    const top = add(root, norm(lean), Hs);
    const head = o.head ?? 1;
    const bud = rnd() < 0.18;
    const probe: V3[] = [];
    for (let q = 0; q <= 8; q++) probe.push(add(root, norm(lean), (Hs * q) / 8));
    const ring: V3[] = [];
    for (let q = 0; q < 8; q++) {
      const a = (q / 8) * Math.PI * 2;
      ring.push(add(top, [Math.cos(a) * 0.11 * head, -0.06 * head, Math.sin(a) * 0.11 * head]), add(top, [Math.cos(a) * 0.05 * head, 0.03 * head, Math.sin(a) * 0.05 * head]));
    }
    ring.push(add(top, [0, 0.1 * head, 0]), add(top, [0, -0.1 * head, 0]));
    if (!visibleAll(probe, visible) || !ring.every((p) => visible(p))) continue;
    stalk(m, root, top);
    if (bud) budHead(m, top, head, rnd);
    else flowerHead(m, top, head, rnd);
    flowers++;
  }
  return { leaves, flowers };
}

function visibleAll(pts: V3[], visible: Visible): boolean {
  for (let i = 0; i < pts.length; i++) {
    if (!visible(pts[i])) return false;
    if (i > 0 && !visible([(pts[i][0] + pts[i - 1][0]) / 2, (pts[i][1] + pts[i - 1][1]) / 2, (pts[i][2] + pts[i - 1][2]) / 2])) return false;
  }
  return true;
}

/** every spine point and midpoint, at both edges of the blade */
function edgesClear(pts: V3[], side: V3[], half: number[], visible: Visible): boolean {
  const edge: V3[] = [];
  for (let i = 0; i < pts.length; i++) {
    for (const sg of [-1.15, 1.15]) edge.push(add(pts[i], side[i], half[i] * sg));
  }
  if (!visibleAll(pts, visible)) return false;
  for (const p of edge) if (!visible(p)) return false;
  return true;
}

function stalk(m: Mesher, root: V3, top: V3): void {
  const pts = bez(root, add(root, [0, 1, 0], (top[1] - root[1]) * 0.5), top, 5);
  const side: V3[] = [];
  const nrm: V3[] = [];
  const half: number[] = [];
  const cols: THREE.Color[] = [];
  for (let j = 0; j < pts.length; j++) {
    side.push([1, 0, 0], [0, 0, 1]);
    nrm.push([0, 0, 1], [1, 0, 0]);
    half.push(0.006, 0.006);
    cols.push(STALK, STALK);
  }
  // two crossed narrow strips read as a round stem from any side
  m.ribbon(pts, side.filter((_, i) => i % 2 === 0), half.filter((_, i) => i % 2 === 0), nrm.filter((_, i) => i % 2 === 0), cols.filter((_, i) => i % 2 === 0));
  m.ribbon(pts, side.filter((_, i) => i % 2 === 1), half.filter((_, i) => i % 2 === 1), nrm.filter((_, i) => i % 2 === 1), cols.filter((_, i) => i % 2 === 1));
  // the spathe at the top
  const sp = bez(add(top, [0, -0.09, 0]), add(top, [0.015, -0.04, 0.01]), add(top, [0.03, 0.02, 0.02]), 3);
  m.ribbon(
    sp,
    sp.map(() => [0.7, 0, -0.7] as V3),
    [0.008, 0.012, 0.01, 0.002],
    sp.map(() => [0.7, 0, 0.7] as V3),
    sp.map(() => STALK),
  );
}

/** a petal: spine from the heart outward, broad blade, slightly cupped by colour */
function petal(m: Mesher, c: V3, out: V3, up: number, len: number, width: number, cBase: THREE.Color, cTip: THREE.Color, cEdge: THREE.Color): void {
  const p1 = add(add(c, out, len * 0.45), [0, 1, 0], up > 0 ? len * 0.55 : len * 0.12);
  const p2 = add(add(c, out, up > 0 ? len * 0.35 : len), [0, 1, 0], up > 0 ? len * 0.95 : -len * 0.6);
  const pts = bez(c, p1, p2, 6);
  const sideDir = norm(crossV(out, [0, 1, 0]));
  const side: V3[] = [];
  const half: number[] = [];
  const nrm: V3[] = [];
  const cols: THREE.Color[] = [];
  for (let j = 0; j < pts.length; j++) {
    const t = j / (pts.length - 1);
    const tan = norm(j + 1 < pts.length ? [pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1], pts[j + 1][2] - pts[j][2]] : [pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1], pts[j][2] - pts[j - 1][2]]);
    side.push(sideDir);
    nrm.push(norm(crossV(sideDir, tan)));
    // narrow claw, broad blade, rounded end
    const w = t < 0.3 ? 0.25 + t * 1.8 : Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.62) / 0.4, 2)));
    half.push(width * Math.max(0.12, w));
    cols.push(cBase.clone().lerp(cTip, t).lerp(cEdge, Math.max(0, t - 0.75) * 1.5));
  }
  m.ribbon(pts, side, half, nrm, cols);
}

function flowerHead(m: Mesher, c: V3, s: number, rnd: () => number): void {
  const az = rnd() * Math.PI * 2;
  const tilt = 0.85 + rnd() * 0.3;
  for (let k = 0; k < 3; k++) {
    const a = az + (k * Math.PI * 2) / 3;
    const out: V3 = [Math.cos(a), 0, Math.sin(a)];
    petal(m, c, out, -1, 0.085 * s * tilt, 0.034 * s, FALL_MID, FALL_LIGHT, FALL_DARK);
    const b = a + Math.PI / 3;
    petal(m, add(c, [0, 0.006, 0]), [Math.cos(b), 0, Math.sin(b)], 1, 0.06 * s, 0.017 * s, STANDARD, FALL_MID, FALL_DARK);
  }
}

function budHead(m: Mesher, c: V3, s: number, rnd: () => number): void {
  const L = 0.09 * s;
  const lean: V3 = [(rnd() - 0.5) * 0.3, 1, (rnd() - 0.5) * 0.3];
  const pts = bez(c, add(c, norm(lean), L * 0.5), add(c, norm(lean), L), 5);
  for (const sd of [
    [1, 0, 0],
    [0, 0, 1],
  ] as V3[]) {
    const half = pts.map((_, j) => {
      const t = j / (pts.length - 1);
      return 0.014 * s * Math.sin(Math.PI * Math.min(1, t * 1.1));
    });
    m.ribbon(
      pts,
      pts.map(() => sd),
      half,
      pts.map(() => [sd[2], 0, sd[0]] as V3),
      pts.map(() => BUD),
    );
  }
}

/* ------------------------------------------------------------------ reeds */

/** face normals of a flat ribbon with a fixed side direction, facing up where it can */
function ribbonNormals(pts: V3[], side: V3): V3[] {
  return pts.map((p, j) => {
    const q = pts[Math.min(pts.length - 1, j + 1)];
    const o = pts[Math.max(0, j - 1)];
    const n = norm(crossV(side, norm([q[0] - o[0], q[1] - o[1], q[2] - o[2]])));
    return n[1] < 0 ? ([-n[0], -n[1], -n[2]] as V3) : n;
  });
}

const REED_GREENS = ['#4f7a45', '#5d8649', '#6b8a4c', '#46703f'].map((c) => new THREE.Color(c));
const REED_DRY = new THREE.Color('#a08a58');
const PLUME = ['#a8906a', '#b39c74', '#9c8466'].map((c) => new THREE.Color(c));

/**
 * A clump of reeds at the back of a bank: tall culms in the same flat strokes as
 * the iris swords, narrow leaves arching off them, and a soft brown plume at the
 * top of most. They carry the bank's silhouette up to eye level against the gold.
 */
export function reedClump(m: Mesher, base: V3, r: number, culms: number, height: [number, number], rnd: () => number, visible: Visible): number {
  let kept = 0;
  for (let i = 0; i < culms; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r;
    const root: V3 = [base[0] + Math.cos(a) * d, base[1] - 0.02, base[2] + Math.sin(a) * d];
    const H = height[0] + (height[1] - height[0]) * rnd();
    const lean: V3 = norm([(rnd() - 0.5) * 0.22, 1, (rnd() - 0.5) * 0.22]);
    const tip = add(root, lean, H);
    const pts = bez(root, add(root, [0, 1, 0], H * 0.5), tip, 8);
    const g = REED_GREENS[Math.floor(rnd() * REED_GREENS.length)];
    const fanAz = rnd() * Math.PI;
    const sideDir: V3 = [Math.cos(fanAz), 0, Math.sin(fanAz)];
    const side = pts.map(() => sideDir);
    const nrm = pts.map(() => [-sideDir[2], 0, sideDir[0]] as V3);
    const half = pts.map((_, j) => 0.011 * (1 - (j / (pts.length - 1)) * 0.6));
    const cols = pts.map((_, j) => g.clone().lerp(REED_DRY, (j / (pts.length - 1)) * 0.45));
    if (!edgesClear(pts, side, half, visible)) continue;
    m.ribbon(pts, side, half, nrm, cols);
    kept++;
    // leaves arching off the culm
    const nl = 2 + Math.floor(rnd() * 3);
    for (let k = 0; k < nl; k++) {
      const t = 0.25 + (k / nl) * 0.5 + rnd() * 0.08;
      const at = add(root, lean, H * t);
      const az = rnd() * Math.PI * 2;
      const out: V3 = [Math.cos(az), 0, Math.sin(az)];
      const L = 0.35 + rnd() * 0.3;
      const lp = bez(at, add(add(at, out, L * 0.5), [0, 1, 0], L * 0.35), add(add(at, out, L), [0, 1, 0], L * (rnd() * 0.3 - 0.15)), 5);
      const ls = norm(crossV(out, [0, 1, 0]));
      const lh = lp.map((_, j) => 0.016 * Math.pow(1 - j / (lp.length - 1), 0.7) + 0.001);
      if (!edgesClear(lp, lp.map(() => ls), lh, visible)) continue;
      m.ribbon(
        lp,
        lp.map(() => ls),
        lh,
        ribbonNormals(lp, ls),
        lp.map((_, j) => g.clone().lerp(REED_DRY, (j / (lp.length - 1)) * 0.3)),
      );
    }
    // the plume: a few soft strokes hanging from the top
    if (rnd() < 0.8) {
      const pc = PLUME[Math.floor(rnd() * PLUME.length)];
      const droopAz = rnd() * Math.PI * 2;
      const dd: V3 = [Math.cos(droopAz), 0, Math.sin(droopAz)];
      for (let k = 0; k < 4; k++) {
        const L = 0.22 + rnd() * 0.12;
        const o: V3 = norm(add(dd, [(rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8]));
        const s0 = add(tip, [0, -0.03 * k, 0]);
        const pp = bez(s0, add(add(s0, o, L * 0.4), [0, 1, 0], L * 0.2), add(add(s0, o, L * 0.7), [0, -1, 0], L * 0.5), 4);
        const ps = norm(crossV(o, [0, 1, 0]));
        const ph = pp.map((_, j) => 0.018 * Math.sin(Math.PI * Math.min(1, 0.15 + j / (pp.length - 1))) + 0.002);
        if (!edgesClear(pp, pp.map(() => ps), ph, visible)) continue;
        m.ribbon(
          pp,
          pp.map(() => ps),
          ph,
          ribbonNormals(pp, ps),
          pp.map((_, j) => pc.clone().lerp(REED_DRY, j / (pp.length - 1) * 0.4)),
        );
      }
    }
  }
  return kept;
}

/** a bed: plants scattered over an ellipse footprint (x, z centre, radii, rotation) */
export interface Bed {
  c: [number, number];
  r: [number, number];
  rot?: number;
  plants: number;
  o: PlantOptions;
}

export function plantBed(m: Mesher, bed: Bed, ground: (x: number, z: number) => number, allowed: (x: number, z: number) => boolean, rnd: () => number, visible: Visible): { leaves: number; flowers: number; plants: number } {
  let leaves = 0;
  let flowers = 0;
  let plants = 0;
  const rot = bed.rot ?? 0;
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let i = 0, tries = 0; i < bed.plants && tries < bed.plants * 4; tries++) {
    // denser toward the middle, ragged at the rim
    const a = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * (0.75 + 0.25 * Math.sin(a * 3 + bed.c[0]));
    const lx = Math.cos(a) * rr * bed.r[0];
    const lz = Math.sin(a) * rr * bed.r[1];
    const x = bed.c[0] + lx * cr - lz * sr;
    const z = bed.c[1] + lx * sr + lz * cr;
    if (!allowed(x, z)) continue;
    const y = ground(x, z);
    const r = plant(m, [x, y, z], bed.o, rnd, visible);
    if (r.leaves + r.flowers > 0) {
      i++;
      plants++;
    }
    leaves += r.leaves;
    flowers += r.flowers;
  }
  return { leaves, flowers, plants };
}

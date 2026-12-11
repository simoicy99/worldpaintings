/**
 * Giverny plan, navigation and camera numbers. Pure numbers, no three.js, so the
 * overhead tool and the route simulator read exactly what the scene builds.
 * Metres; +X right, -Z forward from the painter at (0, 0); bank level y = 0.
 */
export const IMG_W = 1600;
export const IMG_H = 1290;
/** Focal length in source pixels and the painted horizon row (derivation in references/giverny/overhead.txt). */
export const FOCAL = 2090;
export const HORIZON = 250;
export const PITCH_RAD = -Math.atan((IMG_H / 2 - HORIZON) / FOCAL);
export const FOV_DEG = (2 * Math.atan(IMG_H / 2 / FOCAL) * 180) / Math.PI;
export const EYE = 1.5;
export const WATER = -0.3;

export const BRIDGE = {
  r: 12.95, // arc radius fitted through the two post anchors and the painted crown
  y0: 1.277, // deck top at the crown
  railH: 1.095,
  midH: 0.49,
  zFront: -10,
  zBack: -11.8,
  zMid: -10.9,
  half: 5.2,
  walkHalf: 0.68,
  posts: [-5.1, -3.104, -1.36, 0.62, 2.428, 3.95, 5.1],
};
export function deckY(x: number): number {
  return BRIDGE.y0 - (x * x) / (2 * BRIDGE.r);
}

export const BOUNDS = { x0: -10.4, x1: 10.4, z0: -17.6, z1: 8.8 };

const smooth = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

// ---- pond outline: left and right water edge for each depth ---------------------------
const EDGE: [number, number, number][] = [
  [-1.75, -0.6, 0.6],
  [-2.0, -3.0, 3.0],
  [-2.6, -4.8, 4.7],
  [-3.7, -5.5, 5.4],
  [-4.7, -5.4, 5.3],
  [-5.6, -4.6, 4.7],
  [-6.6, -2.8, 2.7],
  [-7.6, -2.7, 2.2],
  [-9.0, -2.95, 3.2],
  [-10.9, -2.85, 3.4],
  [-12.4, -2.5, 3.3],
  [-13.1, -1.5, 2.2],
  [-13.5, -0.3, 0.5],
];
function edgeAt(t: number, col: 1 | 2): [number, number] {
  const n = EDGE.length - 1;
  const i = Math.min(n - 1, Math.floor(t));
  const f = t - i;
  const p = (k: number): [number, number, number] => EDGE[Math.min(n, Math.max(0, k))];
  const cr = (a: number, b: number, c: number, d: number): number =>
    0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
  return [cr(p(i - 1)[col], p(i)[col], p(i + 1)[col], p(i + 2)[col]), cr(p(i - 1)[0], p(i)[0], p(i + 1)[0], p(i + 2)[0])];
}
/** Closed pond polygon [x, z], left edge going away, right edge coming back. */
export const POND: [number, number][] = (() => {
  const out: [number, number][] = [];
  const n = EDGE.length - 1;
  const steps = n * 8;
  for (let k = 0; k <= steps; k += 1) out.push(edgeAt((k / steps) * n, 1));
  for (let k = steps; k >= 0; k -= 1) out.push(edgeAt((k / steps) * n, 2));
  return out;
})();

function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
/** Signed distance to the water edge: negative in the pond. */
export function pondDist(x: number, z: number): number {
  if (x < -7 || x > 7 || z > -0.5 || z < -15.5) {
    // far away: a cheap lower bound keeps canStand fast on the garden paths
    const dx = Math.max(-5.5 - x, x - 5.4, 0);
    const dz = Math.max(-13.5 - z, z + 1.75, 0);
    return Math.max(1.5, Math.hypot(dx, dz));
  }
  let best = Infinity;
  let inside = false;
  for (let i = 0, j = POND.length - 1; i < POND.length; j = i, i += 1) {
    const [ax, az] = POND[j];
    const [bx, bz] = POND[i];
    best = Math.min(best, segDist(x, z, ax, az, bx, bz));
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside ? -best : best;
}

// ---- paths -------------------------------------------------------------------------------
export const PATHS: { id: string; pts: [number, number][] }[] = [
  {
    id: 'pond-ring',
    pts: [[0, 0.1], [5.8, 0.1], [6.8, -0.9], [6.8, -13.6], [5.2, -16.2], [-5.2, -16.2], [-6.8, -13.6], [-6.8, -0.9], [-5.8, 0.1], [0, 0.1]],
  },
  { id: 'east-bridgehead', pts: [[6.8, -10.9], [5.2, -10.9]] },
  { id: 'west-bridgehead', pts: [[-6.8, -10.9], [-5.2, -10.9]] },
  { id: 'inland-path', pts: [[0, 0.1], [0.6, 3], [-0.5, 6], [0.5, 9.2]] },
];
export const PATH_HALF = 1.1;
export function pathDist(x: number, z: number): number {
  let best = Infinity;
  for (const p of PATHS) {
    for (let i = 1; i < p.pts.length; i += 1) {
      best = Math.min(best, segDist(x, z, p.pts[i - 1][0], p.pts[i - 1][1], p.pts[i][0], p.pts[i][1]));
    }
  }
  return best;
}

// ---- solid things ------------------------------------------------------------------------
export interface Tree { id: string; x: number; z: number; kind: 'willow' | 'broadleaf'; r: number; crown: number; top: number }
export const TREES: Tree[] = [
  { id: 'willow-far-left', x: -8.9, z: -15.4, kind: 'willow', r: 0.34, crown: 6.2, top: 8.6 },
  { id: 'willow-far-right', x: 9.0, z: -14.2, kind: 'willow', r: 0.36, crown: 6.4, top: 8.9 },
  { id: 'willow-beyond', x: 0.8, z: -20.6, kind: 'willow', r: 0.4, crown: 6.6, top: 9.4 },
  { id: 'willow-west-bank', x: -9.3, z: -5.8, kind: 'willow', r: 0.33, crown: 6.0, top: 8.4 },
  { id: 'willow-inland', x: -4.6, z: 4.6, kind: 'willow', r: 0.36, crown: 6.3, top: 8.8 },
  { id: 'lime-inland', x: 3.9, z: 5.4, kind: 'broadleaf', r: 0.38, crown: 5.6, top: 9.2 },
  { id: 'poplar-east-a', x: 9.1, z: -4.4, kind: 'broadleaf', r: 0.3, crown: 5.8, top: 9.6 },
  { id: 'poplar-east-b', x: 9.4, z: -0.6, kind: 'broadleaf', r: 0.26, crown: 5.9, top: 9.0 },
  { id: 'poplar-east-c', x: 8.9, z: -8.6, kind: 'broadleaf', r: 0.24, crown: 6.0, top: 9.3 },
];
export const SHRUBS: [number, number, number][] = [
  // x, z, radius: pink and white flowering masses outside the paths
  [-9.0, -1.6, 1.1], [-8.9, 1.4, 1.0], [-2.6, 3.2, 0.9], [-2.4, 7.4, 1.1], [3.0, 8.2, 1.0], [6.4, 3.0, 1.2],
  [8.8, 3.6, 1.0], [-7.4, 6.6, 1.2], [9.2, -11.4, 1.0], [-9.2, -11.0, 1.0],
  [8.6, -17.0, 1.1], [-8.4, -17.6, 0.9], [6.6, 7.0, 1.1], [-9.3, -8.8, 0.9],
];
export const BENCH = { x: 3.05, z: 1.85, hx: 0.85, hz: 0.42 };
export const BOAT = { x: -4.15, z: -3.75, yaw: 0.5, len: 3.1 };
export const ARCHES: { id: string; x: number; z: number; yaw: number }[] = [
  { id: 'rose-arch-west', x: -6.8, z: -3.4, yaw: 0 },
  { id: 'rose-arch-gate', x: 0.5, z: 9.0, yaw: 0 },
];
export const GATE_Z = 9.0;
/** Openings in the canopy: over the water, and a smaller one up to the painter's left. */
export const SKY_GAPS = [
  { x: 0.4, z: -6.2, r: 2.5 },
  { x: -5.0, z: -1.4, r: 2.1 },
];

// ---- ground ------------------------------------------------------------------------------
function mound(x: number, z: number): number {
  const ax = Math.abs(x);
  const fx = ax < 4.5 ? smooth((ax - 3.5) / 1.0) : 1 - smooth((ax - 5.4) / 2.6);
  const fz = 1 - smooth((Math.abs(z - BRIDGE.zMid) - 1.0) / 2.4);
  return deckY(BRIDGE.half) * fx * fz;
}
/** Earth surface, including the pond bed and the low rise at each bridgehead. */
/**
 * 0 where the painter's frame holds the shore (it keeps the line the canvas was fitted to),
 * rising to 1 on the near bank below the frame and on the banks to either side of it.
 */
export function offCanvas(x: number, z: number): number {
  return Math.max(smooth((z + 3.7) / 0.7), smooth((Math.abs(x) - 0.4 * -z - 0.15) / 0.8));
}
/**
 * The bank's slow in-and-out, in metres: small bays and tongues of earth a stride or two long.
 * Applied only below standing clearance (pondDist < 0.55), so no walkable height changes.
 */
export function shoreDrift(x: number, z: number): number {
  const w = 0.17 * Math.sin(x * 1.9 + z * 0.7 + 0.4) + 0.12 * Math.sin(z * 2.7 - x * 1.2 + 2.0) + 0.07 * Math.sin(x * 4.3 + z * 3.1 + 5.1);
  return w * offCanvas(x, z);
}
export function terrainY(x: number, z: number): number {
  const base = mound(x, z) + 0.018 * Math.sin(x * 1.7 + z * 0.6) * Math.cos(z * 1.3 - x * 0.4);
  const d0 = pondDist(x, z);
  if (d0 > 0.6) return base;
  const d = d0 + shoreDrift(x, z) * (1 - smooth((d0 - 0.18) / 0.37));
  const t = smooth((d + 0.5) / 1.1);
  return -0.8 + (base + 0.8) * t;
}
export function onDeck(x: number, z: number): boolean {
  return Math.abs(x) <= BRIDGE.half && Math.abs(z - BRIDGE.zMid) <= BRIDGE.walkHalf;
}
export function groundY(x: number, z: number): number {
  if (Math.abs(x) <= BRIDGE.half && Math.abs(z - BRIDGE.zMid) <= 0.9) return deckY(x);
  return terrainY(x, z);
}
/**
 * Paths with their verges, the painter's landing and the bridge deck between its rails.
 * Water, the reed margin, planting, trunks, the bench and the gate are closed.
 */
export function canStand(x: number, z: number): boolean {
  if (!(x > BOUNDS.x0 && x < BOUNDS.x1 && z > BOUNDS.z0 && z < BOUNDS.z1)) return false;
  if (Math.abs(x) <= BRIDGE.half && Math.abs(z - BRIDGE.zMid) < 1.7) return onDeck(x, z);
  if (pathDist(x, z) > PATH_HALF) return false;
  if (pondDist(x, z) < 0.55) return false;
  if (Math.abs(x - BENCH.x) < BENCH.hx + 0.25 && Math.abs(z - BENCH.z) < BENCH.hz + 0.25) return false;
  for (const t of TREES) if (Math.hypot(x - t.x, z - t.z) < t.r + 0.3) return false;
  for (const a of ARCHES) {
    // the two uprights of each rose arch
    for (const s of [-1, 1]) if (Math.hypot(x - (a.x + s * 1.05), z - a.z) < 0.28) return false;
  }
  return true;
}

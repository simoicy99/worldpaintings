/**
 * The Bedroom: painter's camera, measured canvas pixels and the plan they give.
 * Pure maths (no three.js) so the same module drives the scene, the walk mask
 * and tools/dump-layout.ts (overhead plan, floor texture bounds).
 *
 * Camera: symmetric pinhole at the eye, pitched down so the canvas horizon row
 * YH sits where the floor contacts of bed, chairs and table agree on metric
 * sizes.  Every piece is then back-projected from its own measured pixels:
 * feet on the floor, tops at the depth of their foot.  That keeps Van Gogh's
 * per-object perspective (the room narrows upward, the bed widens to its head).
 */
export type V3 = [number, number, number];
export type P2 = [number, number]; // plan [x, z]
export type Px = [number, number]; // canvas pixel, origin top left

export const CAL = { W: 1686, H: 1320, F: 1150, YH: 300, EYE: 1.25 };
export const PITCH = -Math.atan((CAL.H / 2 - CAL.YH) / CAL.F);
export const FOV_DEG = (2 * Math.atan(CAL.H / 2 / CAL.F) * 180) / Math.PI;
export const PITCH_DEG = (PITCH * 180) / Math.PI;
export const ASPECT = CAL.W / CAL.H;
const SP = Math.sin(PITCH);
const CP = Math.cos(PITCH);

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => mul(a, 1 / (len(a) || 1));
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mixPx = (a: Px, b: Px, t: number): Px => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** World direction of the painter's ray through a canvas pixel. */
export function dir(p: Px): V3 {
  const xn = (p[0] - CAL.W / 2) / CAL.F;
  const yn = -(p[1] - CAL.H / 2) / CAL.F;
  return [xn, yn * CP + SP, yn * SP - CP];
}
/** Ray ∩ horizontal plane at height y. */
export function onLevel(p: Px, y = 0): V3 {
  const d = dir(p);
  const t = (y - CAL.EYE) / d[1];
  return [t * d[0], y, t * d[2]];
}
/** Ray ∩ the frontal plane z (the depth of a piece's foot). */
export function atZ(p: Px, z: number): V3 {
  const d = dir(p);
  const t = z / d[2];
  return [t * d[0], CAL.EYE + t * d[1], z];
}
export interface Plane { n: V3; d: number } // n·p = d
export function rayPlane(p: Px, pl: Plane): V3 {
  const d = dir(p);
  const t = (pl.d - pl.n[1] * CAL.EYE) / dot(pl.n, d);
  return [t * d[0], CAL.EYE + t * d[1], t * d[2]];
}
export function project(p: V3): Px {
  const x = p[0];
  const y = p[1] - CAL.EYE;
  const z = p[2];
  const yc = y * CP + z * SP;
  const zc = -y * SP + z * CP; // negative in front
  return [CAL.W / 2 + (CAL.F * x) / -zc, CAL.H / 2 - (CAL.F * yc) / -zc];
}
export function offsetPlane(pl: Plane, by: number): Plane {
  return { n: pl.n, d: pl.d + by };
}
function solve3(a: Plane, b: Plane, c: Plane): V3 {
  const det = dot(a.n, cross(b.n, c.n));
  const r = add(add(mul(cross(b.n, c.n), a.d), mul(cross(c.n, a.n), b.d)), mul(cross(a.n, b.n), c.d));
  return mul(r, 1 / det);
}
function lineHit(a: V3, b: V3, c: V3, d: V3): V3 {
  // plan intersection of line ab with line cd
  const r: P2 = [b[0] - a[0], b[2] - a[2]];
  const s: P2 = [d[0] - c[0], d[2] - c[2]];
  const t = ((c[0] - a[0]) * s[1] - (c[2] - a[2]) * s[0]) / (r[0] * s[1] - r[1] * s[0]);
  return [a[0] + r[0] * t, 0, a[2] + r[1] * t];
}

// ---------------------------------------------------------------- measured pixels
export const PX = {
  bed: {
    footL: [1043, 1114] as Px, footLTop: [1025, 433] as Px,
    footR: [1540, 1028] as Px, footRTop: [1515, 405] as Px,
    headL: [828, 640] as Px, headLTop: [825, 346] as Px,
    headRTopX: 1133, headRTopY: 338,
    // footboard panel between the posts (top corners sit under the arch ends)
    panelTL: [1048, 470] as Px, panelTR: [1490, 447] as Px, panelBL: [1056, 1000] as Px, panelBR: [1494, 955] as Px,
    arch: 66,
    // visible outer face of the left side rail: foot-bottom, head-bottom, head-top, foot-top
    rail: [[1006, 928], [832, 650], [842, 612], [1003, 770]] as Px[],
    red: [890, 560, 994, 732], sheet: [862, 455, 940, 525], pillowA: [868, 396, 984, 454], pillowB: [1008, 390, 1134, 448],
  },
  nearChair: {
    feet: [[42, 1071], [111, 1018], [269, 1021], [231, 1129]] as Px[], // back-near, back-far, front-far, front-near
    seat: [[36, 852], [112, 737], [270, 752], [215, 868]] as Px[],
    tops: [[15, 530], [112, 514]] as Px[],
  },
  farChair: {
    feet: [[636, 706], [694, 690], [788, 683], [729, 762]] as Px[], // back-left, back-right, front-far, front-near
    seat: [[630, 548], [697, 530], [796, 560], [727, 588]] as Px[],
    tops: [[613, 412], [695, 398]] as Px[], // second is the measured crest anchor
  },
  table: {
    feet: [[362, 810], [546, 774], [483, 706], [292, 729]] as Px[], // front-left, front-right, back-right, back-left
    legTopFL: [355, 540] as Px, legTopFR: [548, 528] as Px,
    top: [[254, 465], [308, 504], [593, 514], [550, 469]] as Px[], // left tip, front corner, right tip (anchor), far right
    apron: [[357, 604], [552, 596], [554, 532], [351, 541]] as Px[],
  },
  wallLeft: [[-12, 985], [124, 715]] as Px[], // painted junction moved 0.1 m out so the towel hangs clear of the corner
  wallBack: [[560, 633], [800, 625]] as Px[],
  wallRight: [[1686, 1010], [1560, 900]] as Px[],
  rightEdgeFoot: [1550, 891] as Px,
};

// ---------------------------------------------------------------- room
const leftA = onLevel(PX.wallLeft[0]);
const leftB = onLevel(PX.wallLeft[1]);
const backA = onLevel(PX.wallBack[0]);
const backB = onLevel(PX.wallBack[1]);
const cornerA = lineHit(leftA, leftB, backA, backB); // back-left
const kink = onLevel(PX.rightEdgeFoot); // foot of the painted edge beside the right door

export const BED = (() => {
  const b = PX.bed;
  const fl = onLevel(b.footL);
  const fr = onLevel(b.footR);
  const hl = onLevel(b.headL);
  const along = norm(sub(backB, backA));
  // head-right post: on the line parallel to the back wall, where the painted post top column falls
  let w = 1.0;
  for (let i = 0; i < 40; i += 1) {
    const hr = add(hl, mul(along, w));
    const px = project([hr[0], 1.05, hr[2]])[0];
    w += (b.headRTopX - px) * 0.004;
  }
  const hr = add(hl, mul(along, w));
  return { fl, fr, hl, hr, headWidth: w };
})();

const REAR_Z = 1.75;
const cornerR: V3 = [kink[0] + 0.03, 0, REAR_Z];
// one right wall: the painted edge beside the right door is that door's frame
const cornerB = lineHit(backA, backB, kink, cornerR);
const cornerL: V3 = [-1.4, 0, REAR_Z];
const kinkJ = lineHit(leftA, leftB, [-9, 0, -0.9], [9, 0, -0.9]);

export interface Wall { name: string; a: V3; b: V3; lean: number; inward: V3; plane: Plane; top: [V3, V3]; length: number; along: V3; up: V3 }
/** Ceiling: slightly lower over the bed corner, rising toward the entrance. */
export const CEILING: Plane = { n: norm([0.05, 1, -0.035]), d: 0 };
CEILING.d = dot(CEILING.n, [1.2, 2.2, -4.3]);
export const ceilingY = (x: number, z: number): number => (CEILING.d - CEILING.n[0] * x - CEILING.n[2] * z) / CEILING.n[1];

const WALL_DEFS: Array<[string, V3, V3, number]> = [
  ['back', cornerA, cornerB, 0],
  ['right', cornerB, cornerR, 7],
  ['rear', cornerR, cornerL, 0],
  ['leftNear', cornerL, kinkJ, 5],
  ['left', kinkJ, cornerA, 5],
];
export const ROOM: P2[] = WALL_DEFS.map((w) => [w[1][0], w[1][2]]);
const centroid: V3 = [0, 0, -1.5];
export const WALLS: Wall[] = (() => {
  const partial = WALL_DEFS.map(([name, a, b, lean]) => {
    const along = norm(sub(b, a));
    let inward: V3 = [-along[2], 0, along[0]];
    if (dot(inward, sub(centroid, a)) < 0) inward = mul(inward, -1);
    const r = (lean * Math.PI) / 180;
    const n: V3 = [inward[0] * Math.cos(r), -Math.sin(r), inward[2] * Math.cos(r)];
    const up = norm([inward[0] * Math.sin(r), Math.cos(r), inward[2] * Math.sin(r)]);
    return { name, a, b, lean, inward, plane: { n, d: dot(n, a) }, length: len(sub(b, a)), along, up };
  });
  return partial.map((w, i) => {
    const prev = partial[(i + partial.length - 1) % partial.length];
    const next = partial[(i + 1) % partial.length];
    return { ...w, top: [solve3(prev.plane, w.plane, CEILING), solve3(w.plane, next.plane, CEILING)] as [V3, V3] };
  });
})();
export const wall = (name: string): Wall => WALLS.find((w) => w.name === name)!;
/** Point on a wall: s metres from its first corner along the floor, t metres up the lean, o metres into the room. */
export function onWall(w: Wall, s: number, t: number, o = 0): V3 {
  return add(add(add(w.a, mul(w.along, s)), mul(w.up, t)), mul(w.plane.n, o));
}

// ---------------------------------------------------------------- furniture footprints
const feet = (list: Px[]): V3[] => list.map((p) => onLevel(p));
export const NEAR_CHAIR = feet(PX.nearChair.feet);
// The two back feet are painted and keep onLevel.  The front feet are set in
// plan by hand: interpolating all four projected painting feet independently
// put the front pair ~70 cm apart on a skew diagonal, which drew the seat as a
// triangle.
export const FAR_CHAIR: V3[] = [
  onLevel(PX.farChair.feet[0]),
  onLevel(PX.farChair.feet[1]),
  [-0.155, 0, -3.41],
  [-0.414, 0, -3.12],
];
export const TABLE = (() => {
  const f = feet(PX.table.feet);
  const t = PX.table.top;
  // each tabletop corner at the depth of the leg beneath it: the top tips toward the painter as painted
  const top: V3[] = [atZ(t[0], f[3][2]), atZ(t[1], f[0][2]), atZ(t[2], f[1][2]), atZ(t[3], f[2][2])];
  return { feet: f, top };
})();
/** Entrance-wall stool (imagined, from the rear study). */
export const STOOL: { c: V3; r: number } = { c: [1.13, 0, 1.28], r: 0.17 };

export interface Collider { name: string; poly: P2[]; margin: number }
const plan = (v: V3[]): P2[] => v.map((p) => [p[0], p[2]]);
export const COLLIDERS: Collider[] = [
  { name: 'bed', poly: plan([BED.fl, BED.fr, BED.hr, BED.hl]), margin: 0.2 },
  { name: 'near chair', poly: plan(NEAR_CHAIR), margin: 0.14 },
  { name: 'far chair', poly: plan(FAR_CHAIR), margin: 0.14 },
  { name: 'washstand', poly: plan(TABLE.top), margin: 0.15 },
  { name: 'stool', poly: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => [STOOL.c[0] + x * STOOL.r, STOOL.c[2] + z * STOOL.r] as P2), margin: 0.14 },
];

function segDist(p: P2, a: P2, b: P2): number {
  const vx = b[0] - a[0];
  const vz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vz * t);
}
function inside(p: P2, poly: P2[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const a = poly[i];
    const b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}
/** Body clearance from a wall foot; leaning walls come closer at eye height. */
export const WALL_CLEAR = 0.2;
/** Extra clearance under the hung wardrobes and pegs: the wall, the axis the span runs along (0 = x, 2 = z), its metres, and the clearance inside it. */
const HUNG_CLEAR: Array<{ wall: string; axis: 0 | 2; lo: number; hi: number; clear: number }> = [
  { wall: 'back', axis: 0, lo: -1.77, hi: 0.63, clear: 0.55 },
  { wall: 'rear', axis: 0, lo: 0.36, hi: 1.24, clear: 0.42 },
  { wall: 'leftNear', axis: 2, lo: -0.98, hi: 0.42, clear: 0.42 },
];
/** Metres over which the hung clearance eases back to WALL_CLEAR at each end of a span. */
const HUNG_FEATHER = 0.14;
/** Wall clearance for a point: WALL_CLEAR, raised under hung wardrobes, plus the lean allowance. */
function wallClearAt(w: Wall, p: P2): number {
  let base = WALL_CLEAR;
  for (const h of HUNG_CLEAR) {
    if (h.wall !== w.name) continue;
    const v = p[h.axis === 0 ? 0 : 1];
    const inward = Math.min((v - (h.lo - HUNG_FEATHER)) / HUNG_FEATHER, (h.hi + HUNG_FEATHER - v) / HUNG_FEATHER);
    const f = Math.min(1, Math.max(0, inward));
    base = Math.max(base, WALL_CLEAR + (h.clear - WALL_CLEAR) * f);
  }
  return base + CAL.EYE * Math.tan((w.lean * Math.PI) / 180);
}
export function canStand(x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const p: P2 = [x, z];
  if (!inside(p, ROOM)) return false;
  for (const w of WALLS) {
    const clear = wallClearAt(w, p);
    if (segDist(p, [w.a[0], w.a[2]], [w.b[0], w.b[2]]) < clear) return false;
  }
  for (const c of COLLIDERS) {
    if (inside(p, c.poly)) return false;
    for (let i = 0; i < c.poly.length; i += 1) {
      if (segDist(p, c.poly[i], c.poly[(i + 1) % c.poly.length]) < c.margin) return false;
    }
  }
  return true;
}
export const groundY = (): number => 0;

/** Extent of the floor texture in plan metres: [x0, z0, x1, z1]. */
export const FLOOR_BOUNDS: [number, number, number, number] = [-2.9, -5.1, 2.0, 2.0];

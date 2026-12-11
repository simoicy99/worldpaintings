/**
 * Heart of the Andes: camera constants, terrain and walkable area.
 *
 * The terrain is a fan of ground profiles, one per image column. Every knot is
 * a measured image row v and the forward distance D of the ground seen there,
 * so the paint draped on the terrain lands at its designed distance: the path
 * at 26 to 60 m, the level pool at -15 m, the cascade step at 87 m.
 * Nearer than the bottom edge of the frame each profile eases up to the
 * painter's ledge. Behind the painter the hillside climbs.
 *
 * No imports: this file is also read by a plain Node check while authoring.
 */

export const EYE = 1.6;
export const FOV = 36;
export const PITCH = 2;
export const ASPECT = 1680 / 916;

const RAD = Math.PI / 180;
const TANV = Math.tan((FOV * RAD) / 2);
export const TANH = TANV * ASPECT;
const COSP = Math.cos(PITCH * RAD);
const SINP = Math.sin(PITCH * RAD);

/** Metres the painter's ray through image row v falls per metre of forward distance. */
export function drop(v: number): number {
  const Y = (1 - 2 * v) * TANV;
  return -(Y * COSP + SINP) / (COSP - Y * SINP);
}

/** level of the pool below the ledge */
export const WATER = -15;
/** forward distance at which the level pool is seen at image row v */
const pool = (v: number): number => (EYE - WATER) / drop(v);

type Knot = [v: number, depth: number];
const W = (...rows: number[]): Knot[] => rows.map((v) => [v, pool(v)]);
const FAR: Knot = [0.555, 1100];

/** [u, knots from the bottom edge upward]. Depth never decreases as v decreases. */
const COLUMNS: Array<[number, Knot[]]> = [
  [0.0, [[1, 15], [0.95, 17], [0.9, 20], [0.86, 23], [0.82, 26], [0.78, 29], [0.74, 33], [0.7, 40], [0.66, 50], [0.62, 70], [0.58, 150], FAR]],
  [0.07, [[1, 15.5], [0.95, 17.5], [0.935, 18], [0.9, 20.5], [0.86, 24], [0.82, 27], [0.78, 30], [0.74, 34], [0.7, 42], [0.66, 54], [0.62, 80], [0.58, 170], FAR]],
  [0.14, [[1, 20], [0.95, 24], [0.9, 28], [0.86, 31], [0.82, 35], [0.78, 40], [0.74, 46], [0.7, 55], [0.66, 70], [0.62, 95], [0.58, 190], FAR]],
  [0.2, [[1, 23], [0.95, 28], [0.9, 33], [0.86, 38], [0.82, 45], [0.78, 55], [0.74, 68], [0.7, 82], [0.68, 93], [0.66, 112], [0.62, 150], [0.58, 260], FAR]],
  [0.26, [[1, 26], [0.95, 33], [0.92, 38], [0.9, 42], [0.86, 52], [0.84, 58], [0.82, 64], [0.78, 74], [0.765, 103], [0.74, 107], [0.7, 113], [0.66, 132], [0.62, 175], [0.58, 300], FAR]],
  [0.31, [[1, 40], [0.95, 46], [0.9, 52], [0.86, 57], [0.835, 60], [0.82, 63], [0.78, 75], [0.765, 103], [0.74, 107], [0.7, 113], [0.66, 135], [0.62, 180], [0.58, 320], FAR]],
  [0.36, [[1, 46], [0.95, 49.5], [0.9, 54.5], [0.86, 57.5], [0.82, 62], [0.78, 72], [0.74, 90], [0.7, 115], [0.66, 180], [0.62, 300], [0.58, 500], FAR]],
  [0.41, [[1, 50], [0.95, 53.5], [0.9, 57.5], [0.88, 60], [0.87, 83.5], [0.82, 84.2], [0.78, 84.8], [0.74, 85.5], [0.7, 120], [0.66, 300], [0.62, 420], [0.58, 650], FAR]],
  [0.46, [...W(1, 0.95, 0.9, 0.875), [0.865, 83.6], [0.82, 84.3], [0.78, 84.9], [0.74, 85.6], [0.72, 86.2], [0.7, 125], [0.66, 300], [0.62, 420], [0.58, 650], FAR]],
  [0.52, [...W(1, 0.95, 0.9, 0.875), [0.865, 83.6], [0.82, 84.3], [0.78, 84.9], [0.74, 85.6], [0.715, 86.5], [0.7, 125], [0.66, 250], [0.62, 400], [0.58, 650], FAR]],
  [0.56, [...W(1, 0.95, 0.9, 0.875), [0.862, 85.6], [0.82, 86.2], [0.78, 86.8], [0.75, 87.4], [0.72, 100], [0.7, 118], [0.66, 200], [0.62, 340], [0.58, 620], FAR]],
  [0.6, [...W(1, 0.95, 0.9, 0.87), [0.856, 87.6], [0.754, 88.6], [0.72, 101], [0.7, 113], [0.68, 127], [0.66, 150], [0.62, 280], [0.58, 600], FAR]],
  [0.64, [...W(1, 0.95, 0.9, 0.87), [0.856, 87.6], [0.76, 88.6], [0.72, 101], [0.7, 113], [0.68, 127], [0.66, 150], [0.62, 280], [0.58, 600], FAR]],
  [0.67, [...W(1, 0.95, 0.9, 0.87, 0.852), [0.82, 87.8], [0.78, 88.3], [0.74, 88.8], [0.7, 89.3], [0.66, 90.2], [0.64, 91.2], [0.62, 110], [0.58, 250], FAR]],
  [0.715, [...W(1, 0.95, 0.9, 0.87, 0.852), [0.82, 87.8], [0.78, 88.3], [0.74, 88.8], [0.7, 89.3], [0.66, 90.2], [0.64, 91.2], [0.62, 110], [0.58, 250], FAR]],
  [0.74, [...W(1, 0.95, 0.9), [0.885, 77], [0.86, 77.2], [0.82, 77.5], [0.78, 77.8], [0.765, 78.2], [0.74, 86], [0.7, 96], [0.66, 110], [0.62, 135], [0.58, 250], FAR]],
  [0.79, [[1, 52], [0.95, 62], [0.9, 74], [0.885, 77], [0.86, 77.2], [0.82, 77.5], [0.78, 77.8], [0.765, 78.2], [0.74, 86], [0.7, 96], [0.66, 110], [0.62, 135], [0.58, 250], FAR]],
  [0.82, [[1, 30], [0.95, 36], [0.9, 44], [0.86, 52], [0.82, 60], [0.78, 68], [0.74, 77], [0.7, 88], [0.66, 102], [0.62, 125], [0.58, 250], FAR]],
  [0.87, [[1, 20], [0.95, 23.5], [0.9, 27.5], [0.86, 32], [0.82, 38], [0.78, 44], [0.74, 52], [0.7, 62], [0.685, 68], [0.672, 84.5], [0.66, 86.5], [0.62, 96], [0.58, 200], FAR]],
  [0.94, [[1, 14.5], [0.95, 16.5], [0.9, 19], [0.86, 22], [0.84, 24], [0.82, 26.5], [0.78, 31], [0.74, 37], [0.7, 44], [0.66, 55], [0.62, 75], [0.58, 170], FAR]],
  [1.0, [[1, 13], [0.95, 15], [0.9, 17.5], [0.86, 20.5], [0.82, 24.5], [0.78, 28], [0.74, 33], [0.7, 40], [0.66, 50], [0.62, 70], [0.58, 160], FAR]],
];

interface Profile {
  u: number;
  d: number[];
  h: number[];
}

const PROFILES: Profile[] = COLUMNS.map(([u, knots]) => ({
  u,
  d: knots.map((k) => k[1]),
  h: knots.map((k) => EYE - drop(k[0]) * k[1]),
}));

/** the ledge is level out to this forward distance */
const LEDGE = 3;

const sstep = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

function profileHeight(p: Profile, D: number): number {
  const d = p.d;
  if (D <= d[0]) {
    // under the bottom edge of the frame: a steady fall from the ledge that stays below the painter's lowest ray
    const t = Math.max(0, (D - LEDGE) / (d[0] - LEDGE));
    const round = Math.min(1, (D - LEDGE) / 1.2);
    return p.h[0] * Math.pow(t, 0.85) * (round * (2 - round));
  }
  for (let i = 1; i < d.length; i++) {
    if (D <= d[i]) {
      const t = (D - d[i - 1]) / Math.max(1e-6, d[i] - d[i - 1]);
      return p.h[i - 1] + (p.h[i] - p.h[i - 1]) * t;
    }
  }
  return p.h[d.length - 1];
}

function frontHeight(x: number, D: number): number {
  if (D <= LEDGE) return 0;
  const u = Math.min(1, Math.max(0, 0.5 + x / (2 * TANH * D)));
  let k = 1;
  while (k < PROFILES.length - 1 && PROFILES[k].u < u) k++;
  const a = PROFILES[k - 1];
  const b = PROFILES[k];
  const t = sstep((u - a.u) / (b.u - a.u));
  return profileHeight(a, D) * (1 - t) + profileHeight(b, D) * t;
}

/* ----- the rock lookout on the right of the ledge ----- */

export const LOOKOUT = {
  /** centre of the standing platform */
  x: 10.2,
  z: -2.4,
  radius: 1.9,
  top: 2.3,
  /** foot and head of the stair */
  foot: [5.0, 0.9] as [number, number],
  head: [8.5, -1.5] as [number, number],
  steps: 9,
  halfWidth: 0.8,
  /** rock footprint: centre and radii of the blocked ellipse */
  rock: [8.6, -1.4, 4.6, 3.4] as [number, number, number, number],
};

const sdx = LOOKOUT.head[0] - LOOKOUT.foot[0];
const sdz = LOOKOUT.head[1] - LOOKOUT.foot[1];
export const STAIR_LENGTH = Math.hypot(sdx, sdz);
export const STAIR_DIR: [number, number] = [sdx / STAIR_LENGTH, sdz / STAIR_LENGTH];

/** along and across distances of (x, z) on the stair axis */
function stair(x: number, z: number): [number, number] {
  const px = x - LOOKOUT.foot[0];
  const pz = z - LOOKOUT.foot[1];
  return [px * STAIR_DIR[0] + pz * STAIR_DIR[1], -px * STAIR_DIR[1] + pz * STAIR_DIR[0]];
}

function lookoutHeight(x: number, z: number): number {
  if (Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) <= LOOKOUT.radius) return LOOKOUT.top;
  const [t, s] = stair(x, z);
  if (Math.abs(s) <= LOOKOUT.halfWidth && t > 0 && t <= STAIR_LENGTH + 0.3) {
    // an even climb under the treads: the modelled steps sit just above this line, so the
    // terrain never shows through them and the eye rises steadily
    return LOOKOUT.top * Math.min(1, t / STAIR_LENGTH);
  }
  return -Infinity;
}

/** the uphill track behind the painter: x of its centre line at z */
export function trackBack(z: number): number {
  return 0.9 * Math.sin(z * 0.16) - 0.035 * z;
}

export function height(x: number, z: number): number {
  let h: number;
  if (z <= 0) {
    h = frontHeight(x, -z);
  } else {
    // hillside behind the painter, with the track worn a little into it
    h = 0.22 * (z - 3 * (1 - Math.exp(-z / 3)));
    const off = Math.abs(x - trackBack(z));
    h += 0.18 * sstep((off - 0.8) / 2.5) * sstep(z / 6);
    h += 0.25 * Math.sin(x * 0.45 + 1.3) * Math.sin(z * 0.31) * sstep((off - 2) / 4) * sstep(z / 8);
  }
  return Math.max(h, lookoutHeight(x, z));
}

/** right-hand limit of the open slope in front of the ledge */
const rim = (z: number): number => 2 + 0.3 * z;

export function bounded(x: number, z: number): boolean {
  // the lookout rock: only its stair and platform can be walked
  const [cx, cz, rx, rz] = LOOKOUT.rock;
  const ex = (x - cx) / rx;
  const ez = (z - cz) / rz;
  if (ex * ex + ez * ez < 1) {
    if (Math.hypot(x - LOOKOUT.x, z - LOOKOUT.z) <= LOOKOUT.radius - 0.25) return true;
    const [t, s] = stair(x, z);
    return Math.abs(s) <= LOOKOUT.halfWidth - 0.2 && t > -0.5 && t <= STAIR_LENGTH + 0.4;
  }
  if (z >= -6) return true;
  // the slope under the ledge: open on the left along the track, closed over the gorge
  if (x <= rim(z)) return true;
  // the right spur toward the broad-leaved plants
  return x >= 3 && z >= -6 - (x - 3) * 1.2 && z >= -17;
}

/** forward distance of the ground seen at image point (u, v); used by the authoring check */
export function seenDepth(u: number, v: number): number {
  const k = drop(v);
  const X = (2 * u - 1) * TANH;
  let prev = 0.5;
  for (let D = 0.5; D < 1100; D += Math.max(0.05, D * 0.004)) {
    if (EYE - k * D <= height((X * D) / (COSP - (1 - 2 * v) * TANV * SINP), -D)) return prev;
    prev = D;
  }
  return 1100;
}

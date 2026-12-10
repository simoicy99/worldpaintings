import { CAL, ROAD_Y, onGround, ray } from './calib';

/**
 * Plan of the block, in metres, camera-relative (+X right, -Z forward).
 * Everything the canvas shows is placed by casting the painter's rays through
 * measured pixels; everything else is an imagined continuation (see scene-notes).
 */
export type P2 = [number, number]; // [x, z]

export const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
export const add = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]];
export const mul = (a: P2, s: number): P2 => [a[0] * s, a[1] * s];
export const len = (a: P2): number => Math.hypot(a[0], a[1]);
export const norm = (a: P2): P2 => mul(a, 1 / (len(a) || 1));
export const along = (a: P2, d: P2, t: number): P2 => [a[0] + d[0] * t, a[1] + d[1] * t];
const dirDeg = (deg: number): P2 => [Math.sin((deg * Math.PI) / 180), -Math.cos((deg * Math.PI) / 180)]; // 0 = -Z, + = right

// ---- registered lines -------------------------------------------------------
/**
 * Shop wall.  It meets the pavement on the line through canvas (1555,1204) that vanishes at x=872;
 * the pale line above it, (1428,1030)-(1552,1128), is the top of a 20 cm stone base course.
 */
export const WALL_DIR: P2 = norm([(872 - CAL.cx) / CAL.f, -1]);
const wallNear = onGround(1555, 1204);
export const wallX = (z: number): number => wallNear.x + (WALL_DIR[0] / -WALL_DIR[1]) * (wallNear.z - z);
/** North corner of the shop, canvas x = 1387. */
export const SHOP_CORNER: P2 = (() => {
  // intersect ray x/d = k with the wall line
  const k = (1387 - CAL.cx) / CAL.f;
  const s = WALL_DIR[0] / -WALL_DIR[1];
  const d = (wallNear.x + s * wallNear.z) / (k - s) ;
  return [k * d, -d] as P2;
})();
/** Cross street runs 20 degrees south of east (matches the bent curb in the drawing). */
export const NORTH_DIR: P2 = norm([Math.cos((20 * Math.PI) / 180), Math.sin((20 * Math.PI) / 180)]);
const NORTH_N: P2 = [NORTH_DIR[1], -NORTH_DIR[0]]; // outward (north-east) normal of the shop's north face

// curb: street-side edge through canvas (657,1308) and (779,950)
const curbA = onGround(657, 1308);
const curbB = onGround(779, 950);
const CURB_SLOPE = (curbB.x - curbA.x) / (curbA.z - curbB.z); // dx per metre forward
export const curbX = (z: number): number => {
  if (z > 6) {
    const x6 = curbA.x + CURB_SLOPE * (curbA.z - 6);
    return x6 - (WALL_DIR[0] / -WALL_DIR[1]) * (z - 6); // south of the painter the sidewalk keeps a constant width
  }
  return curbA.x + CURB_SLOPE * (curbA.z - z);
};

// ---- wedge -----------------------------------------------------------------
export const WEDGE_D = 55;
export const WEDGE_NL: P2 = [ray(452, 0, WEDGE_D).x, -WEDGE_D];
export const WEDGE_NR: P2 = [ray(569, 0, WEDGE_D).x, -WEDGE_D];
const WEDGE_LDIR = norm([(57 - CAL.cx) / CAL.f, -1]); // left face vanishes at canvas x = 57
const WEDGE_RDIR = norm([(855 - CAL.cx) / CAL.f, -1]); // right face vanishes at x = 855

export interface Seg {
  kind: 'pier' | 'glass' | 'door';
  len: number;
  style: number;
  /** explicit raised panels on a pier, as [from, to] along the segment */
  panels?: [number, number][];
}
export interface FaceOpt {
  detail?: 'full' | 'lite' | 'flat';
  /** explicit ground-floor run measured from the face start (or its end when fromEnd) */
  ground?: Seg[];
  fromEnd?: boolean;
  /** leave the first metres of upper wall blank (painted masonry registers there) */
  blankStart?: number;
}
export interface Block {
  id: string;
  poly: P2[];
  floors: number[]; // floor lines above the shop storey; last one is the cornice
  balconies: number[];
  bay: number;
  mansard: number;
  win: [number, number, number, number]; // canvas window in which this block may take paint
  paint: number;
  faces: Record<number, FaceOpt>;
  seed: number;
  shopStyles: number[];
  stone: [number, number, number];
  walk: number; // sidewalk width
}

const A = SHOP_CORNER;
const SHOP_E: P2 = along(A, NORTH_DIR, 46);
const shopSouth = 170;
const SHOP_BLOCK: Block = {
  id: 'shop',
  // A -> south along the registered wall -> east -> north -> back along the cross street
  poly: [A, [wallX(shopSouth), shopSouth], [SHOP_E[0], shopSouth], SHOP_E],
  floors: [4.5, 7.8, 11.0, 14.2, 17.2, 19.8],
  balconies: [7.8, 17.2],
  bay: 2.7,
  mansard: 2.8,
  win: [1383, 0, 1700, 1320],
  paint: 1,
  faces: {
    0: {
      detail: 'full',
      ground: [
        // measured on the canvas: corner pilaster, panel, divider, panel (canvas x 1415-1500, 1510-1600)
        { kind: 'pier', len: 1.34, style: 0, panels: [[0.23, 0.8], [0.855, 1.3]] },
        { kind: 'door', len: 1.3, style: 0 },
        { kind: 'pier', len: 0.25, style: 0 },
        { kind: 'glass', len: 3.6, style: 0 },
        { kind: 'pier', len: 1.2, style: 0 },
      ],
    },
    1: { detail: 'flat' },
    2: { detail: 'flat' },
    3: {
      detail: 'full',
      fromEnd: true,
      ground: [
        { kind: 'pier', len: 1.3, style: 0 },
        { kind: 'glass', len: 3.0, style: 0 },
        { kind: 'pier', len: 0.9, style: 0 },
        { kind: 'door', len: 1.3, style: 0 },
        { kind: 'pier', len: 0.6, style: 0 },
      ],
    },
  },
  seed: 3,
  shopStyles: [1, 2, 3, 1, 4, 2],
  stone: [170, 161, 144],
  walk: 3,
};

const wedgeLen = 190;
const WEDGE_BLOCK: Block = {
  id: 'wedge',
  poly: [WEDGE_NL, along(WEDGE_NL, WEDGE_LDIR, wedgeLen), along(WEDGE_NR, WEDGE_RDIR, wedgeLen + 30), WEDGE_NR],
  // floor lines measured on the nose: canvas rows 500, 425, 350, 280, 212, 152
  floors: [4.54, 7.83, 11.1, 14.2, 17.1, 19.77],
  balconies: [7.83, 17.1],
  bay: 2.75,
  mansard: 1.7,
  win: [150, 60, 852, 625],
  paint: 0.82,
  faces: { 0: { detail: 'full' }, 1: { detail: 'flat' }, 2: { detail: 'full' },
    3: {
      detail: 'full',
      // the nose (NR -> NL) is 5.119 m: explicit run so no generic shop substitutes a blank pier
      ground: [
        { kind: 'pier', len: 0.55, style: 5 },
        { kind: 'glass', len: 1.45, style: 5 },
        { kind: 'pier', len: 0.24, style: 5 },
        { kind: 'door', len: 1.1, style: 5 },
        { kind: 'pier', len: 0.24, style: 5 },
        { kind: 'glass', len: 1.0, style: 5 },
        { kind: 'pier', len: 0.539, style: 5 },
      ],
    },
  },
  seed: 11,
  shopStyles: [5, 5, 6, 5],
  stone: [156, 155, 146],
  walk: 2.6,
};

// west block: corner at canvas x=135, 28 m out; east face recedes toward a vanishing point right of centre
const WEST_C: P2 = [ray(135, 0, 28).x, -28];
const WEST_SDIR = norm([-0.208, 0.978]);
const WEST_BLOCK: Block = {
  id: 'west',
  poly: [WEST_C, along(WEST_C, WEDGE_LDIR, 170), [-150, -175], [-150, 150], along(WEST_C, WEST_SDIR, 180)],
  // balconies sit on canvas rows 410 and 120
  floors: [5.15, 8.4, 11.6, 14.8, 18.0],
  balconies: [5.15, 11.6],
  bay: 2.3,
  mansard: 3.0,
  win: [0, 0, 170, 660],
  paint: 0.85,
  faces: { 0: { detail: 'full' }, 1: { detail: 'flat' }, 2: { detail: 'flat' }, 3: { detail: 'flat' }, 4: { detail: 'full', blankStart: 0 } },
  seed: 21,
  shopStyles: [6, 5, 6, 2, 5, 7],
  stone: [168, 160, 143],
  walk: 3,
};

// north-east block: low corner pavilion at canvas x 1160-1228, 35 m out, long face coming toward the painter
const R1: P2 = [ray(1160, 0, 35.2).x, -35.2];
const R2: P2 = [ray(1228, 0, 34.6).x, -34.6];
const R_SE = norm([0.5, 0.866]);
const R3 = along(R2, R_SE, 26);
const RIGHT_BLOCK: Block = {
  id: 'right',
  poly: [R1, along(R1, norm([0.3, -0.954]), 70), [100, -60], along(R3, NORTH_DIR, 72), R3, R2],
  floors: [4.9, 8.44, 11.9, 14.7, 17.8, 20.5],
  balconies: [8.44, 17.8],
  bay: 2.6,
  mansard: 2.8,
  win: [1148, 0, 1393, 630],
  paint: 0.85,
  faces: { 0: { detail: 'lite' }, 1: { detail: 'flat' }, 2: { detail: 'flat' }, 3: { detail: 'full' }, 4: { detail: 'full' }, 5: { detail: 'full' } },
  seed: 31,
  shopStyles: [8, 2, 5, 3, 1],
  stone: [164, 156, 141],
  walk: 2.6,
};

// far pavilion on the east side of the street ahead (canvas x 872-990, about 98 m)
const M0: P2 = [ray(872, 0, 98).x, -98];
const MID_BLOCK: Block = {
  id: 'mid',
  poly: [M0, [M0[0] + 2.4, -260], [36, -260], [17, -98]],
  floors: [5.2, 8.6, 12.0, 15.2, 18.4, 21.4],
  balconies: [8.6, 18.4],
  bay: 2.7,
  mansard: 2.9,
  win: [860, 200, 1160, 615],
  paint: 0.85,
  faces: { 0: { detail: 'lite' }, 1: { detail: 'flat' }, 2: { detail: 'flat' }, 3: { detail: 'lite' } },
  seed: 41,
  shopStyles: [5, 2, 6],
  stone: [172, 166, 152],
  walk: 2.6,
};

// imagined closures: far east of the cross street, south end of the avenue, west end of the diagonal
const EAST_BLOCK: Block = {
  id: 'east',
  poly: [[118, 6], [118, -70], [170, -70], [170, 80], [118, 80]],
  floors: [4.6, 7.9, 11.1, 14.3, 17.3, 19.9],
  balconies: [7.9, 17.3],
  bay: 2.7,
  mansard: 2.8,
  win: [0, 0, 0, 0],
  paint: 0,
  faces: { 0: { detail: 'lite' }, 1: { detail: 'flat' }, 2: { detail: 'flat' }, 3: { detail: 'flat' }, 4: { detail: 'lite' } },
  seed: 51,
  shopStyles: [2, 5, 3],
  stone: [168, 160, 144],
  walk: 3,
};
const SOUTH_BLOCK: Block = {
  id: 'south',
  poly: [[-52, 196], [44, 196], [44, 240], [-52, 240]],
  floors: [4.6, 7.9, 11.1, 14.3, 17.3, 19.9],
  balconies: [7.9, 17.3],
  bay: 2.7,
  mansard: 2.8,
  win: [0, 0, 0, 0],
  paint: 0,
  faces: { 0: { detail: 'lite' }, 1: { detail: 'flat' }, 2: { detail: 'flat' }, 3: { detail: 'flat' } },
  seed: 61,
  shopStyles: [3, 5, 2],
  stone: [168, 160, 144],
  walk: 3,
};

export const BLOCKS: Block[] = [SHOP_BLOCK, WEDGE_BLOCK, WEST_BLOCK, RIGHT_BLOCK, MID_BLOCK, EAST_BLOCK, SOUTH_BLOCK];

// ---- polygon helpers ---------------------------------------------------------
export function area(poly: P2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}
export function centroid(poly: P2[]): P2 {
  let x = 0;
  let z = 0;
  for (const p of poly) {
    x += p[0];
    z += p[1];
  }
  return [x / poly.length, z / poly.length];
}
/** Outward unit normal of edge i of a convex polygon. */
export function edgeNormal(poly: P2[], i: number): P2 {
  const a = poly[i];
  const b = poly[(i + 1) % poly.length];
  const t = norm(sub(b, a));
  let n: P2 = [t[1], -t[0]];
  const c = centroid(poly);
  const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if ((m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] < 0) n = [-n[0], -n[1]];
  return n;
}
/** Offset a convex polygon outward (d > 0) or inward (d < 0) with mitred corners. */
export function offsetPoly(poly: P2[], d: number): P2[] {
  const n = poly.length;
  const out: P2[] = [];
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const n0 = edgeNormal(poly, (i + n - 1) % n);
    const n1 = edgeNormal(poly, i);
    const k = 1 + n0[0] * n1[0] + n0[1] * n1[1];
    const s = d / Math.max(k, 0.35);
    out.push([p[0] + (n0[0] + n1[0]) * s, p[1] + (n0[1] + n1[1]) * s]);
  }
  return out;
}
export function inside(poly: P2[], x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
export function distToPoly(poly: P2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    const ex = b[0] - a[0];
    const ez = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
    best = Math.min(best, Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t));
  }
  return best;
}

// ---- sidewalks ----------------------------------------------------------------
/** The painter's own sidewalk: registered curb, rounded corner, then along the cross street. */
function shopSidewalk(): P2[] {
  const pts: P2[] = [];
  const cornerZ = -6.3;
  // north curb, parallel to the shop's north face
  const northPt = along(A, NORTH_N, 1.6);
  // intersection of the west curb with the north curb
  const wz0 = cornerZ;
  const w0: P2 = [curbX(wz0), wz0];
  const wd = norm([CURB_SLOPE, -1]);
  // solve w0 + wd*s = northPt + NORTH_DIR*t
  const det = wd[0] * -NORTH_DIR[1] - wd[1] * -NORTH_DIR[0];
  const rx = northPt[0] - w0[0];
  const rz = northPt[1] - w0[1];
  const s = (rx * -NORTH_DIR[1] - rz * -NORTH_DIR[0]) / det;
  const apex = along(w0, wd, s);
  const t1 = along(apex, wd, -1.25);
  const t2 = along(apex, NORTH_DIR, 1.25);
  // south end first, walking north along the curb
  for (const z of [shopSouth + 3, 60, 20, 6, 2, -2.876, t1[1]]) pts.push([curbX(z), z]);
  for (let i = 1; i <= 7; i++) {
    const u = i / 8;
    const q0 = along(t1, sub(apex, t1), u);
    const q1 = along(apex, sub(t2, apex), u);
    pts.push(along(q0, sub(q1, q0), u));
  }
  pts.push(t2);
  const eastX = SHOP_E[0] + 3;
  const te = (eastX - northPt[0]) / NORTH_DIR[0];
  pts.push(along(northPt, NORTH_DIR, te));
  pts.push([eastX, shopSouth + 3]);
  return pts;
}

/** Small refuge island that carries the secondary lamp seen at canvas x=1150. */
export const ISLAND: { c: P2; r: number } = { c: [6.4, -26], r: 1.5 };
function circle(c: P2, r: number, n = 14): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < n; i++) out.push([c[0] + Math.cos((i / n) * Math.PI * 2) * r, c[1] + Math.sin((i / n) * Math.PI * 2) * r]);
  return out;
}

export const SIDEWALKS: P2[][] = [
  shopSidewalk(),
  ...BLOCKS.slice(1).map((b) => offsetPoly(b.poly, b.walk)),
  circle(ISLAND.c, ISLAND.r),
];

// ---- things you cannot walk through --------------------------------------------
export interface Obstacle {
  x: number;
  z: number;
  r: number;
}
/** Per-world obstacle list and walk test: every createParisWorld owns one, so reloads start clean. */
export interface Navigation {
  readonly obstacles: Obstacle[];
  addObstacle(x: number, z: number, r: number): void;
  canStand(x: number, z: number): boolean;
}

export const BOUNDS = { x0: -95, x1: 105, z0: -180, z1: 160 };
const WALL_MARGIN = 0.35;

export function createNavigation(): Navigation {
  const obstacles: Obstacle[] = [];
  return {
    obstacles,
    addObstacle(x: number, z: number, r: number): void {
      obstacles.push({ x, z, r });
    },
    canStand(x: number, z: number): boolean {
      if (!(x > BOUNDS.x0 && x < BOUNDS.x1 && z > BOUNDS.z0 && z < BOUNDS.z1)) return false;
      for (const b of BLOCKS) {
        if (inside(b.poly, x, z)) return false;
        if (distToPoly(b.poly, x, z) < WALL_MARGIN) return false;
      }
      for (const o of obstacles) {
        const dx = x - o.x;
        const dz = z - o.z;
        if (dx * dx + dz * dz < o.r * o.r) return false;
      }
      return true;
    },
  };
}

const RAMP = 0.3;
/** Sidewalk at 0, road 12 cm lower, with a short ramp so the eye does not snap at the curb. */
export function groundY(x: number, z: number): number {
  let best = Infinity; // distance outside the nearest sidewalk
  for (const s of SIDEWALKS) {
    if (inside(s, x, z)) return 0;
    const d = distToPoly(s, x, z);
    if (d < best) best = d;
  }
  if (best >= RAMP) return ROAD_Y;
  const t = best / RAMP;
  return ROAD_Y * (t * t * (3 - 2 * t));
}

export const dirFromDeg = dirDeg;

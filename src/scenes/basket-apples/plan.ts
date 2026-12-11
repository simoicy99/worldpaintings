/**
 * The Basket of Apples: camera, levels and the walkable plan.
 *
 * The tabletop is the visitor's ground. The painter's eye is 2.15 m above it
 * (about 45 cm in life, so the world is roughly 4.8 times life size): he stands
 * on a raised plank ledge 0.55 m above the table and looks down 24 degrees.
 * Between ledge and table runs a lower step (the trough at -1.0, seen bottom
 * right in the canvas) into which the cloth falls. Sloping boards at both ends
 * of the ledge lead down onto the table.
 *
 * Metres; +X right, -Z ahead, painter at the origin standing on the ledge (y 0).
 */

export const CAM = { eye: 1.6, fov: 44, pitch: -24 };

export const ROOM = {
  /** back wall, forward distance (the right-hand table/wall junction, canvas row 0.357) */
  back: 6.87,
  halfWidth: 3.6,
  /** ceiling above the ledge */
  ceiling: 5.2,
  range: 7.6,
};

export const LEVEL = { ledge: 0, table: -0.55, trough: -1.0 };

/**
 * Edges. "raw" values are where the walking height (and so the room's floor mesh,
 * a 0.25 m grid) changes level; the visible faces are modelled solids placed so the
 * floor's one-cell slope always lies inside them.
 */
export const EDGE = {
  /** ledge level for z above this */
  ledgeRaw: -1.25,
  /** visible front face of the ledge board (hidden below the canvas: row 1.0 meets y 0 at 1.55 m) */
  ledgeFace: -1.4,
  /** left table front face (canvas row 0.89) and right (row 0.755): Cezanne's broken edge */
  leftFace: -2.43,
  rightFace: -3.0,
  leftRaw: -2.75,
  rightRaw: -3.25,
  /** the jog between the two front faces, hidden behind the hanging cloth */
  splitRaw: 0.25,
  splitFace: 0.38,
  /** the trough between ledge and table runs |x| < troughX; ramps beyond */
  troughX: 2.25,
  /** ramps leave the ledge here */
  rampTop: -0.3,
};

/* ------------------------------------------------------------------ cloth lift (filled at build) */

type P2 = [number, number];

/** Gentle part of the cloth's folds that the visitor walks on (set by the cloth builder). */
export const clothGround: { poly: P2[] | null; lift: ((x: number, z: number) => number) | null } = { poly: null, lift: null };

function baseHeight(x: number, z: number): number {
  const ax = Math.abs(x);
  if (ax >= EDGE.troughX) {
    const zEnd = x < 0 ? EDGE.leftRaw : EDGE.rightRaw;
    if (z >= EDGE.rampTop) return LEVEL.ledge;
    if (z <= zEnd) return LEVEL.table;
    return (LEVEL.table * (EDGE.rampTop - z)) / (EDGE.rampTop - zEnd);
  }
  if (z > EDGE.ledgeRaw) return LEVEL.ledge;
  const zEnd = x < EDGE.splitRaw ? EDGE.leftRaw : EDGE.rightRaw;
  return z > zEnd ? LEVEL.trough : LEVEL.table;
}

export function height(x: number, z: number): number {
  const b = baseHeight(x, z);
  if (b === LEVEL.table && clothGround.lift && clothGround.poly && insidePoly(clothGround.poly, x, z)) return b + clothGround.lift(x, z);
  return b;
}

/* ------------------------------------------------------------------ obstacles (filled at build) */

const BODY = 0.25;

interface Circle {
  x: number;
  z: number;
  r: number;
}

export const obstacles: { circles: Circle[]; polys: P2[][] } = { circles: [], polys: [] };

export function resetPlan(): void {
  obstacles.circles.length = 0;
  obstacles.polys.length = 0;
  clothGround.poly = null;
  clothGround.lift = null;
}

export function blockCircle(x: number, z: number, r: number): void {
  obstacles.circles.push({ x, z, r });
}

export function blockPoly(poly: P2[]): void {
  if (poly.length >= 3) obstacles.polys.push(poly);
}

export function insidePoly(ring: ReadonlyArray<P2>, x: number, z: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i];
    const [xj, zj] = ring[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function polyDistance(ring: ReadonlyArray<P2>, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return best;
}

/**
 * Where the visitor may stand: the ledge, the two ramps and the tabletop (with
 * the cloth), never the trough, the ramp rails or inside a solid. The atelier adds
 * the room walls and the range.
 */
export function bounded(x: number, z: number): boolean {
  const ax = Math.abs(x);
  // the stringer rails between each ramp and the trough
  if (z < EDGE.rampTop && ax > 1.95 && ax < 2.55 && z > (x < 0 ? EDGE.leftRaw : EDGE.rightRaw) - 0.2) return false;
  // in front of the ledge, between the ramps: only the table itself
  if (ax < 2.55 && z < -1.12) {
    const onTable = (x < EDGE.splitFace - 0.25 && z < EDGE.leftRaw - 0.05) || z < EDGE.rightRaw - 0.05;
    if (!onTable) return false;
  }
  for (const c of obstacles.circles) {
    const r = c.r + BODY;
    if ((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z) < r * r) return false;
  }
  for (const p of obstacles.polys) {
    if (insidePoly(p, x, z) || polyDistance(p, x, z) < BODY) return false;
  }
  return true;
}

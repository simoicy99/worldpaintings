/**
 * Floor plan of the corner of the Moulin Rouge that Toulouse-Lautrec painted.
 *
 * Camera: both edges of the polished rail (lower left) are straight in the
 * painting and meet the eye line at v 0.11, left of the frame. Laid out from a
 * 1.6 m eye with a 50° vertical field pitched 20° down they are two parallel
 * lines 0.2 m apart, 1.0 m above the boards, running 44° to the left of the
 * painter's axis. The painter stands 0.55 m from the far edge of that rail.
 *
 * Rail frame: s metres along the rail (positive toward the painter's back
 * right), o metres across it (positive toward the painter's aisle). o = 0 is
 * the rail's far top edge, the line the painting draws above the tablecloth.
 */

export const EYE = 1.6;
export const FOV = 50;
export const PITCH = -20;

/** far top edge of the rail at s = 0, and the rail's two unit axes */
export const RC: [number, number] = [-0.374, -1.185];
export const RD: [number, number] = [0.6943, 0.7197];
export const RN: [number, number] = [-0.7197, 0.6943];

export const RAIL = {
  top: 1.0,
  /** cap from the far edge (o = 0) to the near edge */
  cap: 0.215,
  /** panel faces under the cap */
  panelFar: 0.035,
  panelNear: 0.185,
  /** walked rail runs: far-left newel to the gap, gap to the back newel */
  runs: [
    [-6.0, 1.75],
    [2.85, 6.6],
  ] as Array<[number, number]>,
};

export function railWorld(s: number, o: number): [number, number] {
  return [RC[0] + s * RD[0] + o * RN[0], RC[1] + s * RD[1] + o * RN[1]];
}

export function railLocal(x: number, z: number): [number, number] {
  const dx = x - RC[0];
  const dz = z - RC[1];
  return [dx * RD[0] + dz * RD[1], dx * RN[0] + dz * RN[1]];
}

/** the hall: mirror wall ahead, side walls, the wall behind the painter's aisle */
export const HALL = { back: 11.5, halfWidth: 7.0, front: 6.9, ceiling: 6.2 };

/** the café table the group sits at, in rail coordinates (s0..s1 along, o0..o1 across) */
export const TABLE = { s0: -0.88, s1: -0.36, o0: -0.74, o1: -0.2, top: 0.745 };

/** slender cast-iron column at the left edge of the painting */
export const COLUMN: [number, number] = [-2.07, -4.0];
export const COLUMN_R = 0.13;

/** zinc counter with bottles at the back of the painter's aisle (x0, z0, x1, z1) */
export const COUNTER = { x0: -6.55, z0: 1.4, x1: -5.85, z1: 5.6, top: 1.08 };

const EDGE = 0.25;

/**
 * Walkable area apart from the authored obstacles: the rail is solid except at
 * its gap (s 1.75..2.85), and the kit keeps the walls and the walk radius.
 */
export function bounded(x: number, z: number): boolean {
  if (Math.abs(x) > HALL.halfWidth - EDGE || z < -HALL.back + EDGE || z > HALL.front - EDGE) return false;
  const [s, o] = railLocal(x, z);
  const half = (RAIL.cap + 0.04) / 2 + EDGE;
  const mid = RAIL.cap / 2;
  if (Math.abs(o - mid) < half) {
    for (const [s0, s1] of RAIL.runs) if (s > s0 - 0.35 && s < s1 + 0.35) return false;
  }
  return true;
}

/**
 * Floor plan of the rehearsal hall.
 *
 * The painting looks obliquely down a long room: its wall lines (cornice,
 * mirror top, dado rail, poster) meet near u 1.2 on the eye line v 0.31, so the
 * green wall runs 31° to the right of the painter's axis. The hall is therefore
 * one rectangle turned by that angle. Room coordinates:
 *   s  metres across the room from the green (mirror) wall,
 *   t  metres out from the tribune wall toward the entrance.
 * The far left corner seen in the painting (u 0.745, v 0.125) is s = t = 0.
 */

export const THETA = (31 * Math.PI) / 180;
export const SIN = Math.sin(THETA);
export const COS = Math.cos(THETA);
/** world x/z of the far corner where the green wall meets the tribune wall */
export const CX = 2.5;
export const CZ = -11.5;

export const ROOM = { W: 7.4, L: 15.6, H: 3.9 };

/** stepped tribune along the far wall: [front edge t, top height] */
export const TOP = { t: 1.7, y: 1.38 };
export const MID = { t: 2.3, y: 0.9 };
export const LOW = { t: 2.9, y: 0.45 };
/** stair against the window wall */
export const STAIR = { s0: 5.9, foot: 4.9, risers: 10 };

export function toRoom(x: number, z: number): [number, number] {
  const dx = x - CX;
  const dz = z - CZ;
  return [dx * COS + dz * SIN, -dx * SIN + dz * COS];
}

export function toWorld(s: number, t: number): [number, number] {
  return [CX + s * COS - t * SIN, CZ + s * SIN + t * COS];
}

/**
 * Walking height. The top row of the tribune and the stair are walkable; the
 * stair is a ramp under modelled steps. The slope below the top row and beside
 * the stair lies inside solid joinery and only keeps the floor mesh under it.
 */
export function height(x: number, z: number): number {
  const [s, t] = toRoom(x, z);
  if (s >= STAIR.s0 + 0.35) {
    return TOP.y * Math.min(1, Math.max(0, (STAIR.foot - t) / (STAIR.foot - TOP.t)));
  }
  if (t <= 1.25) return TOP.y;
  if (t >= 2.2) return 0;
  return TOP.y * (1 - (t - 1.25) / 0.95);
}

const EDGE = 0.25;

export function bounded(x: number, z: number): boolean {
  const [s, t] = toRoom(x, z);
  if (s < EDGE || s > ROOM.W - EDGE || t < EDGE + 0.05 || t > ROOM.L - EDGE) return false;
  if (s >= STAIR.s0 + 0.4) return true; // stair, landing and the floor along the window wall
  if (t <= 1.2) return s >= 3.3; // top row, clear of the painted crowd
  if (s >= STAIR.s0 - 0.25) return t > STAIR.foot + 0.3; // balustrade and newel
  return t >= LOW.t + 0.3; // open floor in front of the tribune
}

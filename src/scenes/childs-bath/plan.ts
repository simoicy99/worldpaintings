/**
 * Plan of the bathing room in metres. Painter at the origin, -Z ahead, +X right.
 *
 * The camera is fitted to the basin (rim ellipse 0.517 high per width, 0.44 m
 * across) and to the image row where the rug meets the skirting (v = 0.324).
 */
export const CAM = { eye: 1.45, fov: 30, pitch: -23.5 } as const;

/** main room */
export const ROOM = {
  x0: -2.5,
  x1: 2.5,
  /** wall behind the chest */
  back: -4.43,
  /** room face of the door wall behind the painter */
  door: 1.9,
  ceiling: 2.7,
  /** violet-grey skirting, as painted at the left of the canvas */
  skirting: 0.28,
  rail: 0.92,
} as const;

/** door wall and the opening in it */
export const DOOR = { x0: 0.25, x1: 1.15, head: 2.05, thick: 0.14 } as const;

/** hall behind the door wall */
export const HALL = { x0: -1.2, x1: 2.5, z0: ROOM.door + DOOR.thick, z1: 3.3 } as const;

/** casement in the left wall, beside and behind the painter */
export const WINDOW = { z0: -0.75, z1: 0.55, sill: 0.72, head: 2.28, reveal: 0.2 } as const;

/** painted green chest against the back wall; its front plane and left edge are read off the canvas */
export const CHEST = { x0: -0.282, x1: 1.15, front: -4.0, foot: 0.186, top: 1.0 } as const;

export const RUG = { x0: -1.75, x1: 1.75, z0: -4.12, z1: 1.3 } as const;

/** wash basin: a solid of revolution */
export const BASIN = { x: -0.092, z: -2.14, rim: 0.219, height: 0.14 } as const;
/** floral pitcher: a solid of revolution with a traced spout and handle */
export const PITCHER = { x: 0.22, z: -1.8, height: 0.36 } as const;

const BODY = 0.25;

/** Walkable floor: the room, the door opening and the hall, each inset by a body radius. */
export function bounded(x: number, z: number): boolean {
  if (x > ROOM.x0 + BODY && x < ROOM.x1 - BODY && z > ROOM.back + BODY && z < ROOM.door - BODY) return true;
  if (x > DOOR.x0 + 0.2 && x < DOOR.x1 - 0.2 && z >= ROOM.door - BODY - 0.01 && z <= HALL.z0 + BODY + 0.01) return true;
  return x > HALL.x0 + BODY && x < HALL.x1 - BODY && z > HALL.z0 + BODY && z < HALL.z1 - BODY;
}

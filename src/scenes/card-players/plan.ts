/**
 * Plan of the card room in metres. Painter at the origin, -Z ahead, +X right.
 *
 * Camera fitted before modelling (see references/card-players/component-inventory.md): the
 * tabletop's front edge, 0.84 m between u 0.247 and 0.713 on image row 0.712, at 0.74 m; the cards
 * on the same top; the middle player's eyes at 1.17 m and the observer's at 1.64 m.
 */
export const CAM = { eye: 1.58, fov: 26.2, pitch: -10.2 } as const;

/** room: back wall behind the group, left wall with a door, right wall with the window, rear wall behind the painter */
export const ROOM = {
  x0: -2.4,
  x1: 2.3,
  back: -4.8,
  rear: 2.2,
  ceiling: 3.0,
  skirting: 0.13,
} as const;

/** door in the left wall (left study), z range along the wall */
export const LEFT_DOOR = { z0: -2.75, z1: -1.85, head: 2.08, depth: 1.25 } as const;
/** casement in the right wall (right and rear studies) */
export const WINDOW = { z0: -0.4, z1: 1.0, sill: 0.86, head: 2.24, reveal: 0.36 } as const;
/** doorway in the rear wall (rear study) with a short closed hall beyond */
export const REAR_DOOR = { x0: -1.78, x1: -0.92, head: 2.08, hall: 1.9 } as const;

/** the card table: modelled to the painted front legs and top edge */
export const TABLE = {
  x0: -0.452,
  x1: 0.38,
  front: -2.965,
  back: -3.79,
  top: 0.74,
  slab: 0.042,
  apron: 0.1,
  leg: 0.075,
  /** painted leg columns at the front (x) */
  legFront: [-0.408, 0.279] as const,
  /** back legs, a little inside: Cezanne narrows the far side */
  legBack: [-0.35, 0.235] as const,
} as const;

/** seated players and the observer: seat centres and facing (radians, 0 = facing the painter) */
export const LEFT_PLAYER = { x: -0.76, z: -3.42, seat: 0.47 } as const;
export const CENTER_PLAYER = { x: 0.07, z: -4.08, seat: 0.46 } as const;
export const RIGHT_PLAYER = { x: 0.8, z: -3.4, seat: 0.46 } as const;
export const OBSERVER = { x: -0.42, z: -4.36 } as const;

/** curtain across the back-right corner */
export const CURTAIN = { x0: 0.64, x1: 2.26, z: -4.62, rod: 2.62 } as const;

/** sideboard against the rear wall */
export const SIDEBOARD = { x0: -0.25, x1: 1.05, z0: 1.72, top: 0.96 } as const;

const BODY = 0.25;

/** walkable floor: the room inset by a body radius (furniture and figures add their own blocks) */
export function bounded(x: number, z: number): boolean {
  return x > ROOM.x0 + BODY && x < ROOM.x1 - BODY && z > ROOM.back + BODY && z < ROOM.rear - BODY;
}

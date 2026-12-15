/**
 * Plan of the parade booth (metres; +X right, -Z toward the booth, painter at 0, 0).
 *
 * The camera is read from the canvas: the eye line falls at v 0.85, among the
 * spectators' hats, so a 1.62 m eye looks 7.75° up at a stage. The figure sizes
 * fix the depths (see component-inventory.md): trombonist 7.4 m, band 8.15 m,
 * booth front 8.9 m, bowler spectator 5.5 m.
 */

export const EYE = 1.62;
export const FOV = 22;
export const PITCH = 7.75;
export const HORIZON = 0.85;

/** forward depths of the painted planes */
export const D = {
  facade: 8.9,
  cornice: 8.6,
  flames: 8.5,
  globes: 8.62,
  band: 8.15,
  parapet: 7.72,
  rail: 7.62,
  trombonist: 7.4,
  boy: 7.8,
  ringmaster: 8.1,
  clown: 8.35,
  tree: 6.6,
} as const;

/** the raised stage the parade stands on, running the length of the booth */
export const STAGE = { x0: -13, x1: 4.9, front: -7.1, back: -8.9, top: 1.3 } as const;
/** the shallow pedestal under the trombonist, on the stage front */
export const PEDESTAL = { x0: -0.48, x1: 0.59, z0: -7.62, z1: -7.1, top: 1.55 } as const;
/** band parapet: its panelled face and the dark rail on top */
export const PARAPET = { x0: -9.2, x1: -0.22 } as const;
/** six-step stair beside the ticket wing, from the crowd up to the stage */
export const STAIR = { x0: 3.2, x1: 4.4, foot: -4.9, top: -7.1, risers: 6 } as const;
/** ticket wing projecting from the booth toward the crowd on the right */
export const WING = { x0: 4.9, x1: 7.4, z0: -8.9, z1: -4.6, h: 3.5 } as const;
export const WING_STEP = { x0: 5.0, x1: 7.3, z0: -4.6, z1: -4.22, h: 0.16 } as const;
/**
 * Staff door cut through the wing's right wall (x 6.95 to 7.4), behind the ticket counter. The jambs
 * are the opening's edges in z, `jamb` thick; the head sits at `top`. Walkers pass between the jambs.
 */
export const OFFICE_DOOR = { x0: 6.95, x1: 7.4, z0: -6.85, z1: -5.52, jamb: 0.06, top: 2.62 } as const;
/**
 * The strip inside the office a walker can stand on: behind the counter and stool (0.25 m clear of the
 * stool's seat), in front of the shelves, and 0.25 m off the side wall.
 */
export const OFFICE_STRIP = { x0: 5.84, x1: 6.68, z0: -6.68, z1: -5.64 } as const;
/** the walk from the strip through the staff door, 0.25 m clear of both jambs */
export const OFFICE_PASS = { x0: 6.68, z0: -6.54, z1: -5.83 } as const;
/** iron railing along the promenade behind the crowd, open in the middle */
export const RAILING = { z: 7.4, gap: 1.6, reach: 11.5 } as const;

const inStairX = (x: number) => x >= STAIR.x0 && x <= STAIR.x1;
const inStageX = (x: number) => x >= STAGE.x0 && x <= STAGE.x1;

/**
 * Walking (and terrain) height. The stage deck is 1.30 m up; its edge slope lies
 * inside the stage front wall, and the stair is a ramp under its modelled steps.
 */
export function height(x: number, z: number): number {
  if (inStairX(x) && z > STAIR.top && z <= STAIR.foot) {
    return STAGE.top * Math.min(1, Math.max(0, (STAIR.foot - z) / (STAIR.foot - STAIR.top)));
  }
  if (inStageX(x) && z >= STAGE.back - 0.4) {
    if (z <= -7.3 || (inStairX(x) && z <= STAIR.top)) return STAGE.top;
    if (z < -7.12) return (STAGE.top * (-7.12 - z)) / (7.3 - 7.12);
  }
  if (x >= WING_STEP.x0 && x <= WING_STEP.x1 && z >= WING_STEP.z0 && z <= WING_STEP.z1) return WING_STEP.h;
  return 0;
}

/** Walkable floor: the crowd ground, the stair lane and the open right half of the stage. */
export function bounded(x: number, z: number): boolean {
  // stage deck right of the boy, behind the front edge, before the booth wall
  if (x >= 0.95 && x <= 4.6 && z <= -7.35 && z >= -8.6) return true;
  // the stair lane between its handrails
  if (x >= 3.45 && x <= 4.15 && z <= -4.6 && z >= -7.4) return true;
  // stage front wall and plinth
  if (z < -6.85) return false;
  // stair stringers and the space under the steps
  if (x >= 2.95 && x <= 4.65 && z < -4.65) return false;
  // staff door: the walk through the gap between the jambs, from the approach outside into the office
  if (x >= OFFICE_PASS.x0 && x <= WING.x1 + 0.25 && z >= OFFICE_PASS.z0 && z <= OFFICE_PASS.z1) return true;
  // the office strip, behind the counter and stool, in front of the shelves
  if (x >= OFFICE_STRIP.x0 && x <= OFFICE_STRIP.x1 && z >= OFFICE_STRIP.z0 && z <= OFFICE_STRIP.z1) return true;
  // ticket wing
  if (x >= 4.65 && x <= 7.65 && z < -4.4) return false;
  return true;
}

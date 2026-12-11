/**
 * Plan of Sargent's studio for Madame X, in metres. Painter at the origin, -Z ahead, +X right.
 *
 * The camera is fitted to the painting: the oval of the tabletop (minor/major ~0.22) puts the eye
 * about 12-13 degrees above a 0.775 m top, the hem's front meets the floor at v 0.94 and the hair
 * top sits at v 0.117, which together give a 1.60 m eye pitched 8.6 degrees down with a 28 degree
 * vertical field. The canvas is life size at the sitter (1.24 mm per source pixel at 4.1 m).
 */
export const CAM = { eye: 1.6, fov: 28, pitch: -8.6 } as const;

/** source crop size (public/art/madame-x/original.jpg) */
export const SRC = { w: 861, h: 1650 } as const;

export const ROOM = {
  /** back (plaster) wall: far enough to hold the train and a walk behind the sitter */
  back: 6.4,
  /** wall behind the painter (atelier: min(range, 0.6 * back)) */
  front: 3.84,
  halfWidth: 3.4,
  ceiling: 4.3,
  /** floor line row of the back wall, top-left v */
  horizon: 0.691,
} as const;

/** the sitter's body mid-plane (her silhouette lies on it) */
export const SITTER = { depth: 4.3, x: 0.03 } as const;

/** gueridon: circle fitted to seven points of the painted rim at 0.775 m */
export const TABLE = {
  x: -0.593,
  z: -4.328,
  r: 0.491,
  top: 0.775,
  /** painted feet of the two visible legs, on the floor */
  front: [-0.433, -3.913] as [number, number],
  back: [-0.319, -4.648] as [number, number],
  /** third leg (outside the frame, at 120 degrees) */
  third: [-1.018, -4.395] as [number, number],
  ring: { y: 0.124, r: 0.435 },
  drum: { r: 0.38, h: 0.11 },
} as const;

/** key light: from the skylight at the upper left, a little in front of the sitter */
export const KEY: [number, number, number] = [-0.45, 0.8, 0.42];
/**
 * the shadow-casting sun of the atelier: the same skylight seen from behind the painter's head,
 * so the sitter's and table's cast shadows fall behind them, where the painter could not see the
 * floor, and never double the shadows already painted into the canvas
 */
export const SHADOW: [number, number, number] = [0.0, 0.6, 0.8];

// Each fixed horizontal view is a narrow cone (28 deg vertical, ~14.8 deg horizontal at the
// museum's 861:1650 aspect) from the painter's eye at yaw 0 / pitch -8.6. To frame a single
// distinct item, its focal mass must sit on that cone's centerline: z~0 for the left (-X) and
// right (+X) views, x~0 for the rear (+Z) view.
// left cone: the low stool with a folded cloth, square to the left wall on the painter's x-axis
export const STOOL = { x: -2.9, z: 0.0 } as const;
// rear cone: the low bench centred under the high window behind the painter
export const BENCH = { x0: -0.7, x1: 0.7, z: 3.58, depth: 0.32, h: 0.45 } as const;
export const WINDOW = { x0: -0.375, x1: 0.375, sill: 0.95, head: 3.6 } as const;
export const EASEL = { x: 1.25, z: 0.65 } as const;
export const TABORET = { x: 0.7, z: 1.08 } as const;
export const SCREEN = { x: -2.5, z: -5.9 } as const;
// right cone: the panelled door in the right wall, slid onto the painter's x-axis
export const DOOR = { z: 0.0 } as const;

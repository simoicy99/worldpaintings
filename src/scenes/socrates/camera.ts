import * as THREE from 'three';

/**
 * The painter's camera and the room's measured planes.
 *
 * Solved from the painting itself:
 *  - the two arches seen one through the other (the prison door and the far
 *    arch over the stair) are the same opening at twice the distance: their
 *    crowns and thresholds converge on the eye line at v 0.42, a little above
 *    the canvas centre (pitch -2.63 deg, the verticals stay vertical);
 *  - the same pair puts the vanishing point of the passage at u 0.27, left of
 *    centre, while the back wall's courses stay level: the passage behind the
 *    door is skewed 11.2 deg to the left (a biais passé), which is also why its
 *    right reveal is lit and visible and its left reveal is not;
 *  - with a 1.55 m eye the standing boy measures 1.7 m and the masonry courses
 *    of the back wall are 0.314 m, exactly five courses to the eye; a 32 deg
 *    vertical field makes the bed 0.95 m deep and leaves the 0.6 m strip
 *    between bed and wall that the lamp stand and the man at the door need.
 *
 * Ground contacts (from the painting's feet, block and leg bases):
 *  boy's feet 5.5 m, bed legs 5.9 m, Crito's block 5.2 m, Plato's block
 *  6.1 m, painted back wall 7.55 m (built 9.35 m back, see WALL_Z), far arch 15 m.
 */
export const EYE = 1.55;
export const FOV = 32;
export const EYE_LINE = 0.42;
const TAN_V = Math.tan(((FOV / 2) * Math.PI) / 180);
export const PITCH = (Math.atan((EYE_LINE - 0.5) * 2 * TAN_V) * 180) / Math.PI;

/** the painted back wall, forward distance as measured from the eye */
export const WALL_PAINT_Z = -7.55;
/**
 * the built back wall, moved back from the painted plane to leave a walkable aisle behind the
 * cast. Its door is the painted one scaled about the eye, so the image is unchanged.
 */
export const WALL_Z = -9.35;
/** scale from the painted wall to the built one: a homothety about the eye keeps every ray */
const HOMO = WALL_Z / WALL_PAINT_Z;
/** wall thickness at the prison door */
export const WALL_T = 0.6;
/** far end of the passage behind the door (the painted far arch) */
export const FAR_Z = -15;
/** skew of the passage: x shift per metre of depth (toward -x as z falls) */
export const SKEW = 0.198;
/**
 * prison door: jambs on the wall plane, springing and crown heights. The right jamb and its
 * arch follow the painted edge where the lit reveal meets the wall face (traced row by row on
 * the original: x -0.88 at the foot, 2.58 m at x -0.95, 3.18 m at x -1.46); the left jamb lies
 * in shadow and keeps its first measure.
 */
export const DOOR_PAINT = { x0: -2.895, x1: -0.88, spring: 2.16, crown: 3.28 };
/** the prison door on the built wall: the painted opening scaled about the eye in x and y */
export const DOOR = {
  x0: DOOR_PAINT.x0 * HOMO,
  x1: DOOR_PAINT.x1 * HOMO,
  spring: EYE + (DOOR_PAINT.spring - EYE) * HOMO,
  crown: EYE + (DOOR_PAINT.crown - EYE) * HOMO,
};
/** the far arch keeps its measured place: the painted passage carried on by the skew to the far end */
const FAR_SHIFT = SKEW * (FAR_Z - WALL_PAINT_Z);
export const FAR_ARCH = { x0: DOOR_PAINT.x0 + FAR_SHIFT, x1: DOOR_PAINT.x1 + FAR_SHIFT };

/** the room the painter stands in */
export const ROOM = { x0: -4.8, x1: 4.8, back: WALL_Z, front: 4.8, ceiling: 4.45 };

/** masonry course height of the painted wall (five courses to the eye) */
export const COURSE = 0.3136;

/** left door into the transverse corridor of the left study */
export const SIDE_DOOR = { z0: -0.2, z1: 1.7, spring: 1.9, crown: 2.75, depth: 1.15 };

/** x of the passage's left and right walls at depth z: straight from the door to the far arch */
export function passage(z: number): [number, number] {
  const t = (z - WALL_Z) / (FAR_Z - WALL_Z);
  return [DOOR.x0 + (FAR_ARCH.x0 - DOOR.x0) * t, DOOR.x1 + (FAR_ARCH.x1 - DOOR.x1) * t];
}

/** height of the door's opening above x (0 outside the opening) */
export function doorHeight(x: number): number {
  const c = (DOOR.x0 + DOOR.x1) / 2;
  const hw = (DOOR.x1 - DOOR.x0) / 2;
  const t = (x - c) / hw;
  if (Math.abs(t) > 1) return 0;
  return DOOR.spring + (DOOR.crown - DOOR.spring) * Math.sqrt(1 - t * t);
}

/**
 * The barred window high in the reverse wall (back study), the painting's own
 * light: it falls from high on the left and a little in front of the group.
 * `dir` is the direction the daylight travels; the key light points back along it.
 */
export const WINDOW = {
  x0: -1.05,
  x1: 0.45,
  y0: 2.6,
  y1: 3.55,
  z: ROOM.front + 0.75,
  dir: new THREE.Vector3(0.52, -0.76, -0.4).normalize(),
};
/** the lit lamp on its stand behind the bed (furniture.ts): its glow keeps the dark vault legible */
export const LAMP_FLAME = new THREE.Vector3(-0.14, 2.28, -7.2);

export const CAST: [number, number, number] = [-WINDOW.dir.x, -WINDOW.dir.y, -WINDOW.dir.z];

/** grows a traced outline by `px` source pixels (1680 x 1118), so a nearer figure covers the id map's steps */
export function grow(outline: [number, number][], px = 5): [number, number][] {
  const W = 1680;
  const H = 1118;
  const pts = outline.map(([u, v]) => [u * W, v * H] as [number, number]);
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  const sgn = area > 0 ? 1 : -1;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length];
    const b = pts[(i + 1) % pts.length];
    const tx = b[0] - a[0];
    const ty = b[1] - a[1];
    const l = Math.hypot(tx, ty) || 1;
    // outward normal for this winding (y down)
    const nx = (sgn * ty) / l;
    const ny = (-sgn * tx) / l;
    return [Math.min(1, Math.max(0, (p[0] + nx * px) / W)), Math.min(1, Math.max(0, (p[1] + ny * px) / H))] as [number, number];
  });
}

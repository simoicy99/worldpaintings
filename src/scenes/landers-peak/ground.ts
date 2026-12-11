/**
 * The ground of the valley floor.
 *
 * +X right, -Z ahead of the painter, metres. The painter stands on a rocky
 * knoll 3.6 m above the camp meadow (the figures' size and the eye-level row
 * of the canvas fix the eye 5.2 m above the camp ground). The knoll falls
 * away ahead and to the right, throws a stony spur forward on the left (the
 * slabs in the canvas's lower left corner) and rises behind the painter's
 * left shoulder to a crag, the lookout. The lake lies 90 m ahead and sends an
 * arm round the left side of the knoll, behind the cottonwoods.
 */

const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const bump = (x: number, z: number, cx: number, cz: number, rx: number, rz: number): number =>
  Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));

/** Meadow level relative to the painter's feet. */
export const MEADOW = -3.6;
/** Top of the crag behind the painter's left shoulder (route 2 ends here). */
export const LOOKOUT: [number, number] = [-7, 7.5];
export const LOOKOUT_RISE = 2.6;
/** Water level of the lake and its western arm. */
export const WATER = MEADOW - 0.55;
/** The western arm of the lake begins about here (x). */
export const SHORE_X = -40;

function raw(x: number, z: number): number {
  // meadow with slow swells
  let y = MEADOW + 0.1 * Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09) + 0.05 * Math.sin(x * 0.31 + z * 0.23);
  // the knoll
  const d = Math.hypot((x + 3) / 17, (z - 4) / 24);
  y += 3.6 * (1 - ss(0.35, 1, d));
  // the stony bank that runs on from the knoll's foot, forward and to the left
  // (the slabs and scree in the canvas's lower left corner); `s` is the
  // distance uphill from its foot line
  const s = (x + 8.5) * -0.762 + (z + 18.6) * 0.648 + 4;
  const bank = 1.9 * ss(-1, 10, s) * ss(6, 14, -z) * (1 - 0.35 * ss(40, 70, -z));
  y = Math.max(y, MEADOW + bank) + 0.25 * Math.min(1, Math.max(0, Math.min(y - MEADOW, bank)));
  // the crag: a ramp on the painter's side, steep elsewhere
  const dl = Math.hypot((x - LOOKOUT[0]) / (x > LOOKOUT[0] ? 7 : 3.2), (z - LOOKOUT[1]) / 3.4);
  y += LOOKOUT_RISE * (1 - ss(0.22, 1, dl));
  // slope rising to the right, outside the canvas
  y += 3.2 * ss(36, 60, x) * ss(-34, -18, z);
  // lake bed ahead and the western arm
  y -= 1.3 * ss(86, 100, -z);
  const shore = -SHORE_X + 2.5 * Math.sin(z * 0.17) + 1.5 * Math.sin(z * 0.41 + 1);
  y -= 1.3 * ss(shore - 1, shore + 8, -x) * ss(-46, -34, z - 0.2 * x - 8);
  // broken ground on the knoll only
  y += 0.05 * Math.sin(x * 1.9 + z * 0.7) * Math.cos(z * 1.4 - x * 0.5) * (1 - ss(0.5, 1, d));
  return y;
}

const ORIGIN = raw(0, 0);

/** Ground height, zero under the painter. */
export function height(x: number, z: number): number {
  return raw(x, z) - ORIGIN;
}

/** Walking stops at the water. */
export function bounded(x: number, z: number): boolean {
  if (-z > 84) return false;
  if (x < SHORE_X - 3.5 && z > -40) return false;
  return true;
}

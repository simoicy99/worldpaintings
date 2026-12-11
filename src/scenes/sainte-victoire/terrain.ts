/**
 * Ground of the Sainte-Victoire world.
 *
 * The painter stands on the lip of a pine bank (height 0 at x = z = 0). Ahead
 * (-Z) the bank falls to the valley floor 22 m below: gently on the left where
 * the pines stand, steeply on the right where the painting looks straight down
 * onto the track. Behind (+Z) the scrubby hill rises a few metres. A walled
 * stone belvedere sits right and behind the painter, reached by a stepped ramp.
 */

export const EYE = 1.6;
export const FOV = 40;
/** image row of the painter's eye level */
export const EYE_LEVEL = 0.44;
export const PITCH = (-Math.atan((1 - 2 * EYE_LEVEL) * Math.tan((FOV * Math.PI) / 360)) * 180) / Math.PI;
export const VALLEY_DROP = 22;

/** Belvedere platform (x0, z0, x1, z1), its floor height, and the stair run on its west side. */
export const TERRACE = { x0: 5, z0: 5.4, x1: 10, z1: 9.6, y: 2.25 };
export const STAIR = { x0: 2.5, x1: 5, z0: 6.5, z1: 8.5, steps: 8 };

const ramp = (q: number, w: number) => (Math.sqrt(q * q + w * w) + q) / 2;
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function raw(x: number, z: number): number {
  const s = -z;
  const k = 0.26 + 0.24 * sstep(-7, 3, x);
  const q = s - 2;
  let drop = k * ramp(q, 1.5) + (0.56 - k) * ramp(q - 13, 3);
  drop -= ramp(drop - VALLEY_DROP, 3);
  const rise = 6.5 * (1 - Math.exp(-ramp(z - 2, 2) / 40));
  return rise - drop;
}

const H0 = raw(0, 0);

/** The hillside without the built terrace. */
export function slope(x: number, z: number): number {
  return raw(x, z) - H0;
}

/** 1 inside the rectangle, falling to 0 over `edge` metres outside it. */
function inside(x: number, z: number, x0: number, z0: number, x1: number, z1: number, edge: number): number {
  const dx = Math.max(x0 - x, 0, x - x1);
  const dz = Math.max(z0 - z, 0, z - z1);
  return 1 - sstep(0, edge, Math.hypot(dx, dz));
}

/** Walking surface: hillside, stair ramp and terrace floor. */
export function terrain(x: number, z: number): number {
  let y = slope(x, z);
  const st = inside(x, z, STAIR.x0, STAIR.z0, STAIR.x1 + 0.3, STAIR.z1, 0.3);
  if (st > 0) {
    const t = Math.min(1, Math.max(0, (x - STAIR.x0) / (STAIR.x1 - STAIR.x0)));
    const foot = slope(STAIR.x0, z);
    y += (foot + (TERRACE.y - foot) * t - y) * st;
  }
  const tr = inside(x, z, TERRACE.x0, TERRACE.z0, TERRACE.x1, TERRACE.z1, 0.45);
  if (tr > 0) y += (TERRACE.y - y) * tr;
  return y;
}

/** Keeps walkers off the terrace walls and stair cheeks; everything else is open hillside. */
export function walkable(x: number, z: number): boolean {
  const T = TERRACE;
  const onFloor = x > T.x0 + 0.35 && x < T.x1 - 0.45 && z > T.z0 + 0.45 && z < T.z1 - 0.4;
  const onStair = x > STAIR.x0 - 0.3 && x <= T.x0 + 0.4 && z > STAIR.z0 + 0.12 && z < STAIR.z1 - 0.12;
  if (onFloor || onStair) return true;
  // band around the platform and beside the stair that the masonry occupies
  if (x > T.x0 - 0.75 && x < T.x1 + 0.75 && z > T.z0 - 0.75 && z < T.z1 + 0.75) return false;
  if (x > STAIR.x0 && x <= T.x0 && z > STAIR.z0 - 0.35 && z < STAIR.z1 + 0.35) return false;
  return true;
}

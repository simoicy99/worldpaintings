/**
 * The shoulder of Mount Holyoke as built for The Oxbow.
 *
 * +X right, -Z ahead of the painter, metres; f = -z is the forward distance.
 * The painter stands on a level shoulder. Ahead the ground falls 2 m to a
 * bench (the storm tree stands 11 m out), keeps falling past the great
 * boulder, steeper beyond the crest at 15 m (that slope is hidden from the
 * painter's eye), and breaks off 27.5 m out. The rim itself comes in diagonally
 * from the painter's right, exactly along the edge of what the canvas shows
 * as near ground. Behind, the forest floor climbs 2.6 m to a lookout slab,
 * with thirteen stone treads laid up the climb (the walking line is the smooth
 * climb itself; each tread stands proud of it at its front edge). The valley floor lies 85 m
 * down (scaled so that the whole bend fits the built terrain).
 */

const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

export const VALLEY = 85;
/** forward distance where the bench breaks off */
export const CLIFF = 27.5;
/** forward distance of the crest of the bench: beyond it the slope is hidden from the painter */
export const CREST = 15;

/** foot and head of the stair line, and the lookout it reaches */
export const STAIR_A: [number, number] = [-0.2, 3.2];
export const STAIR_B: [number, number] = [-2.8, 11.2];
export const STEPS = 13;
export const LOOKOUT: [number, number] = [-3.2, 13.4];
export const LOOKOUT_Y = 2.6;
const STAIR_LEN = Math.hypot(STAIR_B[0] - STAIR_A[0], STAIR_B[1] - STAIR_A[1]);
export const TREAD = STAIR_LEN / STEPS;
const SDX = (STAIR_B[0] - STAIR_A[0]) / STAIR_LEN;
const SDZ = (STAIR_B[1] - STAIR_A[1]) / STAIR_LEN;

/** world point at s along and l across the stair line */
export function stairPoint(s: number, l: number): [number, number] {
  return [STAIR_A[0] + SDX * s + SDZ * l, STAIR_A[1] + SDZ * s - SDX * l];
}

/** x of the valley rim at forward distance f */
export function rim(f: number): number {
  return Math.min(8.5, Math.max(0.272 * f, 5.4 - 0.22 * f));
}

/** the bench profile along the painter's axis */
export function bench(f: number): number {
  return -2.05 * ss(2, 11, f) - 0.2 * clamp(f - 11, 0, CREST - 11) - 0.36 * clamp(f - CREST, 0, CLIFF - CREST);
}

function raw(x: number, z: number): number {
  const f = -z;
  let y = bench(f);
  // forest floor climbing behind the painter
  let up = LOOKOUT_Y * ss(3.2, 11.2, z) + 0.1 * Math.max(0, z - 15);
  // broken ground
  up += 0.05 * Math.sin(x * 1.7 + z * 0.6) * Math.cos(z * 1.3 - x * 0.4) * ss(1.5, 4, Math.hypot(x, z));
  // the lookout slab
  const ld = Math.hypot(x - LOOKOUT[0], z - LOOKOUT[1]);
  up += (LOOKOUT_Y - up) * ss(3.3, 2.4, ld);
  y += up;
  // the rim on the right and the break ahead, then the flank down to the valley
  const e = Math.max(f - CLIFF, 1.3 * (x - rim(f)));
  if (e > 0) {
    y -= 25 * ss(0, 4, e);
    // wooded spur under the painted hill of trees
    const spur = 14 * Math.exp(-(((x + 30) / 45) ** 2) - ((f - 135) / 32) ** 2);
    y += (-VALLEY + spur - y) * ss(4, 300, e);
  }
  return y;
}

const ORIGIN = raw(0, 0);

export function height(x: number, z: number): number {
  return raw(x, z) - ORIGIN;
}

/** Walking stops short of the rim, the break and the forest edges. */
export function bounded(x: number, z: number): boolean {
  const f = -z;
  if (f > CLIFF - 1.1) return false;
  if (x > rim(f) - 0.55) return false;
  if (x < -15 || z > 16.5) return false;
  return true;
}

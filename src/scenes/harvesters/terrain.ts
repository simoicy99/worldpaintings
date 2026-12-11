import { along, clamp, insideRing, ss, type P2 } from './util';

/**
 * The hillside of The Harvesters as built.
 *
 * +X right, -Z ahead, metres; f = -z is the forward distance. The painter
 * stands on a stubble shoulder; ahead the ground falls 2.2 m (hidden below the
 * bottom of the canvas, which first meets the stubble 6.3 m out) to the bench
 * under the pear tree, then on down the field to a near-level plateau of
 * standing wheat and the brow, a line from the left (9.5 m out) through 24.5 m
 * straight ahead to the right (46 m out), beyond which the land drops into the
 * valley with the village and the harbour; its far side rises to the spire. The cut field on the right
 * stays high. Behind, the stubble climbs 1.3 m to a hedgerow on an earth bank
 * with a gate onto the farm lane.
 */

export const EYE = 1.6;
export const FOV = 46;
export const HORIZON = 0.33;
const DEG = Math.PI / 180;
export const PITCH = Math.atan((2 * HORIZON - 1) * Math.tan((FOV * DEG) / 2)) / DEG;

/** the brow: forward distance f at which the ground starts to fall into the valley, by x */
export const BROW: P2[] = [
  [-40, 2],
  [-24, 6],
  [-12, 9.5],
  [-6, 19],
  [-4.5, 22],
  [-2.4, 22],
  [0, 24.5],
  [1.7, 28.5],
  [3.7, 32.5],
  [6.5, 46],
  [14, 62],
  [40, 90],
];

/** the hedgerow behind the painter: centre line z, and the gate gap in x */
export const HEDGE = { z: 12.2, half: 0.55, x0: -16, x1: 16, gate0: 1.75, gate1: 3.05, bank: 0.45 };
/** the farm lane beyond the hedge */
export const LANE_Z = 13.7;

/** bench under the pear tree */
const BENCH = { x: 1.6, f: 7.6, sx: 1.5 };

/** distant spire (anchor `church`) stands on the hillside across the valley */
export const SPIRE_HILL = { x: -21.3, f: 222, r: 48, top: -7.7 };
export const SPIRE_DEPTH = 222;

function raw(x: number, z: number): number {
  const f = -z;
  // past 14 m the standing wheat lies on a near-level plateau up to its crest
  const plateau = (1 - ss(3.7, 7.5, x)) * ss(-8, -5, x);
  let y = -2.3 * ss(-1, 6.5, f) - 0.19 * clamp(f - 6.5, 0, 7.5) - (0.1 - 0.08 * plateau) * Math.max(0, f - 14);
  // the cut field on the right stays high, the left falls toward the road
  y += 0.06 * Math.max(0, x) * ss(8, 16, f);
  y -= 0.1 * Math.max(0, -x - 1) * ss(6, 14, f);
  // the bench under the pear tree, rising a little onto its roots
  // (it ends steeply on the valley side, so the wheat beyond keeps falling)
  const bf = f > BENCH.f ? (f - BENCH.f) / 0.6 : f - BENCH.f;
  const bd = Math.hypot((x - BENCH.x) / BENCH.sx, bf);
  const benchY = -2.2 + 0.1 * ss(7.0, 8.8, f);
  y += (benchY - y) * (1 - ss(2.0, 3.2, bd));
  // behind: rising stubble to the hedge bank, the lane beyond a little lower
  y += 1.25 * ss(0.8, 11.6, z);
  const hb = Math.abs(z - HEDGE.z);
  y += HEDGE.bank * (1 - ss(HEDGE.half, HEDGE.half + 0.9, hb));
  y += 0.12 * ss(HEDGE.z + 0.6, HEDGE.z + 1.6, z) + 0.04 * Math.max(0, z - 15);
  // beyond the brow the hillside drops into the valley
  const b = f - along(BROW, x);
  if (b > 0) y -= (0.42 * b * b) / (b + 3);
  // valley floor
  const floor = -46;
  y = floor + softplus(y - floor, 4);
  // the far side of the valley rises gently to the distant spire's hillside
  const bank = -46 + (SPIRE_HILL.top + 46) * ss(SPIRE_HILL.f - 75, SPIRE_HILL.f, f) - 0.02 * Math.abs(x - SPIRE_HILL.x) * ss(SPIRE_HILL.f - 75, SPIRE_HILL.f, f);
  y = Math.max(y, bank);
  return y;
}

function softplus(x: number, k: number): number {
  return x > 6 * k ? x : k * Math.log1p(Math.exp(x / k));
}

const ORIGIN = raw(0, 0);

export function height(x: number, z: number): number {
  return raw(x, z) - ORIGIN;
}

/** how far (m) a point lies beyond the brow (negative on the near side) */
export function beyondBrow(x: number, z: number): number {
  return -z - along(BROW, x);
}

/* ------------------------------------------------------------------ walking */

/** Standing wheat in plan, set once the field has been built from the canvas. */
export const field: { poly: P2[] | null; lane: P2[] | null } = { poly: null, lane: null };

export function inWheat(x: number, z: number): boolean {
  if (!field.poly) return false;
  if (field.lane && insideRing(field.lane, x, z)) return false;
  return insideRing(field.poly, x, z);
}

/** Navigation refinement: no walking into the standing wheat, over the brow or through the hedge. */
export function bounded(x: number, z: number): boolean {
  if (beyondBrow(x, z) > -0.8) return false;
  if (inWheat(x, z)) return false;
  // the hedge, except the gate gap; the lane beyond it is not part of the walk
  if (z > HEDGE.z - HEDGE.half - 0.15) {
    if (x > HEDGE.gate0 + 0.2 && x < HEDGE.gate1 - 0.2 && z < HEDGE.z + 0.35) return true;
    return false;
  }
  return true;
}

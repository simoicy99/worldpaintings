/**
 * The gathered relief of the Bedroom's cover and sheet: a few curved, tapering folds of heavy wool over the
 * made bed.  One field gives both the height the mesh is pressed to and the light and shade the tint is
 * painted with, so the two always agree and run on across the band boundaries.
 *
 * Coordinates are bed coordinates, the same as the bed's patches: u across 0..1, v from the footboard toward
 * the head 0..1.  Heights are in metres.  The folds are not mirrored or repeated; each is an ordinary curve.
 */

export interface FoldSample {
  /** Height of the cloth above its relaxed surface, metres (negative in a trough). */
  h: number;
  /** 0..1: how squarely a fold's face turns toward the light (the warm, lifted crests). */
  lit: number;
  /** 0..1: how far a fold's face turns away from the light (its shaded lip). */
  lip: number;
  /** 0..1: how deep into a trough the point lies (where the carmine-violet collects). */
  hollow: number;
  /** A slow, irregular multiplier on the paint: a subtle value wash. */
  wash: number;
}
export type FoldField = (u: number, v: number) => FoldSample;

/** Lengthways scale: one unit of v is this many units across, as in the pressed creases of the pillows. */
const K = 2.6;

/**
 * A gathered fold: a curved axis from a to b (bed coordinates), bowed sideways by `bow` (across units) at its
 * middle.  The crest rises `amp` metres, `off` widths to one side of the axis (so the trough sits beside it,
 * and the crest is never centred), `w` is its half-width in across units.  It tapers to nothing at both ends.
 */
interface Fold { a: [number, number]; b: [number, number]; bow: number; amp: number; off: number; w: number }

const FOLDS: Fold[] = [
  // three broad, asymmetric undulations sweeping diagonally across the red, none parallel
  { a: [0.04, 0.1], b: [0.9, 0.62], bow: 0.07, amp: 0.026, off: 0.35, w: 0.09 },
  { a: [1.0, 0.22], b: [0.3, 0.68], bow: -0.06, amp: 0.022, off: -0.3, w: 0.1 },
  { a: [0.6, 0.32], b: [0.9, 0.5], bow: -0.04, amp: 0.016, off: 0.25, w: 0.05 },
  // shorter gathers at the footboard
  { a: [0.18, 0.02], b: [0.34, 0.14], bow: 0.02, amp: 0.012, off: 0.3, w: 0.03 },
  { a: [0.62, 0.0], b: [0.74, 0.12], bow: -0.02, amp: 0.011, off: -0.3, w: 0.03 },
  // rolling over the edge into the side drape; each starts and ends exactly on the boundary (u = 0 or 1)
  { a: [0.0, 0.2], b: [0.13, 0.45], bow: 0.03, amp: 0.014, off: 0.2, w: 0.03 },
  { a: [1.0, 0.56], b: [0.86, 0.8], bow: -0.03, amp: 0.012, off: -0.2, w: 0.03 },
  // gathers where the cover meets the turned-down sheet
  { a: [0.28, 0.6], b: [0.42, 0.72], bow: 0.02, amp: 0.01, off: 0.3, w: 0.028 },
  { a: [0.7, 0.66], b: [0.82, 0.74], bow: 0.0, amp: 0.009, off: -0.25, w: 0.026 },
];

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
const smooth = (x: number): number => {
  const s = clamp01(x);
  return s * s * (3 - 2 * s);
};

/** Height of one fold at a point; x across and y lengthways, both in common units (v scaled by K). */
function ridge(R: Fold, x: number, y: number): number {
  const ax = R.a[0];
  const ay = R.a[1] * K;
  const vx = R.b[0] - R.a[0];
  const vy = (R.b[1] - R.a[1]) * K;
  const len2 = vx * vx + vy * vy;
  const len = Math.sqrt(len2);
  const t = clamp01(((x - ax) * vx + (y - ay) * vy) / len2);
  const bow = R.bow * Math.sin(Math.PI * t);
  const nx = -vy / len;
  const ny = vx / len;
  const d = (x - ax - vx * t) * nx + (y - ay - vy * t) * ny - bow; // signed distance from the curved axis
  const taper = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.9)), 0.7); // zero at both ends, fuller toward the start
  const s = (d - R.off * R.w) / R.w;
  const q = (s - 1.8) / 1.1;
  const profile = Math.exp(-s * s) - 0.45 * Math.exp(-q * q); // a crest, and a trough beside it
  return R.amp * taper * profile;
}

/**
 * The field over the bed.  `turn` is the painted line where the cover meets the sheet (across u): the sheet
 * is smoother linen, so its folds run at half strength, eased in across the turn so nothing cracks there.
 * The returned sampler caches its last point, so the shape and the tint of one vertex share one evaluation.
 */
export function makeFolds(turn: (u: number) => number): FoldField {
  const height = (u: number, v: number): number => {
    let h = 0;
    for (const R of FOLDS) h += ridge(R, u, v * K);
    return h * (1 - 0.5 * smooth((v - turn(u) + 0.02) / 0.12));
  };
  let lastU = NaN;
  let lastV = NaN;
  let last: FoldSample = { h: 0, lit: 0, lip: 0, hollow: 0, wash: 1 };
  return (u: number, v: number): FoldSample => {
    if (u === lastU && v === lastV) return last;
    const h = height(u, v);
    const e = 0.004;
    // slope across and lengthways, in metres per common unit (lengthways divided back by K)
    const gx = (height(u + e, v) - h) / e;
    const gy = (height(u, v + e) - h) / (e * K);
    const slope = 0.55 * gx + 0.83 * gy; // rising toward the aisle side faces the light, falling away does not
    last = {
      h,
      lit: clamp01(slope * 2.5),
      lip: clamp01(-slope * 2.5),
      hollow: clamp01(-h / 0.01),
      wash: 1 + 0.035 * Math.sin(2 * Math.PI * (0.9 * u + 0.35 * v) + 0.8) + 0.025 * Math.sin(2 * Math.PI * (2.7 * u - 1.1 * v) + 2.1),
    };
    lastU = u;
    lastV = v;
    return last;
  };
}

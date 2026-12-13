import { Builder, rectTex, type Rect } from './geo';
import { add, cross, mix, mul, norm, sub, type V3 } from './layout';

const UP: V3 = [0, 1, 0];
/** Light comes from the window side, so each member's lit edge turns warm yellow. */
const LIGHT: V3 = norm([0.7, 0.45, 0.55]);
const BASE: V3 = [1.0, 0.9, 0.66];
const YELLOW: V3 = [1.12, 1.04, 0.64];
const OLIVE: V3 = [0.6, 0.6, 0.34];
const INDIGO: V3 = [0.34, 0.32, 0.46];
const JOINT: V3 = [1.06, 0.88, 0.62];
const RING = 12;
/** Each leg's knee steps a little off the straight line, so no two legs run alike. */
const WOBBLE: V3[] = [
  [0.006, 0, -0.004],
  [-0.005, 0, 0.005],
  [0.004, 0, 0.006],
  [-0.004, 0, -0.005],
];
const CREST_APEX = 0.025; // the crown's top edge rises this far above the chord between the two tops
const CREST_DEPTH = 0.08; // the crown's silhouette, measured down from its top edge
const POST_BOW = 0.003;
/** Lower rungs: [height along the post, bow, tilt, section height]. Heights are the previous rung positions. */
const RAILS: Array<[number, number, number, number]> = [
  [0.3, 0.006, 0.004, 0.035],
  [0.64, -0.005, -0.006, 0.044],
];

/** Section size for station k of n: [width across the bend, depth]. */
type Size = (k: number, n: number) => [number, number];

const len = (v: V3): number => Math.hypot(v[0], v[1], v[2]);
const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Point on a quadratic Bezier from a through control c to b. */
const bez = (a: V3, c: V3, b: V3, t: number): V3 =>
  add(add(mul(a, (1 - t) * (1 - t)), mul(c, 2 * (1 - t) * t)), mul(b, t * t));
/** Control point whose quadratic curve passes through m at its midpoint. */
const through = (a: V3, m: V3, b: V3): V3 => sub(mul(m, 2), mul(add(a, b), 0.5));
/** n points along the curve from its start up to parameter tEnd. */
function sample(a: V3, c: V3, b: V3, n: number, tEnd = 1): V3[] {
  const out: V3[] = [];
  for (let k = 0; k < n; k += 1) out.push(bez(a, c, b, (tEnd * k) / (n - 1)));
  return out;
}
/** Gentle taper from w0 to w1, with small turned collars at the last two stations. */
const taper = (w0: number, w1: number): Size => (k, n) => {
  const t = k / (n - 1);
  const collar = k === n - 1 ? 1.2 : k === n - 2 ? 1.07 : 1;
  const w = (w0 + (w1 - w0) * t) * collar;
  return [w, w * 0.9];
};
/** Lower rung: thicker at its tenons, thinner through the middle. */
const railSize = (h: number): Size => (k, n) => {
  const e = 1 + 0.12 * (1 - Math.sin((Math.PI * k) / (n - 1)));
  return [h * e, 0.022 * e];
};

/** Vertex colour for a surface facing n, at angle th round the section and fraction t along the member. */
const AMBER: V3 = [1.1, 0.86, 0.5];
const GREY: V3 = [0.92, 0.92, 0.9];
const STRAW_HI: V3 = [1.18, 1.12, 0.72];
/** Highlight direction: the window side, so the bright straw catches there. */
const HILITE: V3 = norm([-0.5, 0.8, -0.5]);

/** Vertex colour: shadowed faces go olive, broken indigo-brown seams run round the edges and joints, grain marks in the wood. */
function shade(n: V3, th: number, t: number, seed: number): V3 {
  const lit = Math.max(0, dot3(n, LIGHT));
  const shadow = Math.max(0, -dot3(n, LIGHT));
  let c = mix(BASE, YELLOW, Math.min(1, lit * 0.8));
  c = mix(c, OLIVE, Math.min(0.85, shadow * 0.9));
  // lower faces turn olive, with thin broken indigo-brown seams on the underside
  const down = -dot3(n, UP);
  if (down > 0.3) c = mix(c, OLIVE, 0.3 * down);
  if (down > 0.5 && Math.sin(7 * th + seed) > 0.1) c = mix(c, INDIGO, 0.45 * down);
  // broken seam where the surface turns past the light, around the perimeter of each member
  if (Math.abs(dot3(n, LIGHT)) < 0.15 && Math.sin(19 * th + 9 * t + seed) > 0.2) c = mix(c, INDIGO, 0.5);
  // bright straw catch on the window side
  const hl = Math.max(0, dot3(n, HILITE));
  if (hl > 0.8) c = mix(c, STRAW_HI, Math.min(1, (hl - 0.8) * 5));
  // slight amber and grey variation by member
  const hue = seed % 2 === 0 ? AMBER : GREY;
  c = [c[0] * hue[0], c[1] * hue[1], c[2] * hue[2]];
  // fine uneven grain marks along the member
  if (Math.sin(31 * t + 5 * th + seed * 1.7) * Math.sin(3 * th + seed * 0.6) > 0.82) c = mix(c, OLIVE, 0.25);
  // warm glue-ish joints at both ends
  const joint = Math.max(0, 1 - Math.min(t, 1 - t) / 0.06);
  return mix(c, JOINT, 0.6 * joint);
}

/**
 * Continuous sweep of rounded rectangular sections along the polyline pts, joined ring to ring by triangles,
 * with closed ends.  Section width runs along `hint`'s perpendicular (so `hint` is the plane the bend lies in).
 * Stations with less than `dark` metres of run from the start are darkened (the shoe).
 */
function sweep(b: Builder, pts: V3[], size: Size, strip: Rect, hint: V3, seed: number, dark = 0): void {
  const n = pts.length;
  const sv = seed % 3;
  const uvOf = rectTex([strip[0], strip[1] + 6 * sv, strip[2], strip[3] - 4 * sv]);
  const cum: number[] = [0];
  for (let k = 1; k < n; k += 1) cum.push(cum[k - 1] + len(sub(pts[k], pts[k - 1])));
  const total = cum[n - 1];
  const rings: number[][] = [];
  for (let k = 0; k < n; k += 1) {
    const t = cum[k] / total;
    const T = norm(sub(pts[Math.min(k + 1, n - 1)], pts[Math.max(k - 1, 0)]));
    const side = norm(cross(T, hint));
    const nrm = norm(cross(side, T));
    const [w0, d0] = size(k, n);
    const wob = 1 + 0.03 * Math.sin(4.3 * k + 2.1 * seed); // hand-made irregularity
    const w = w0 * wob;
    const d = d0 * (2 - wob);
    const darken = cum[k] < dark ? 0.8 : 1;
    const ring: number[] = [];
    for (let j = 0; j < RING; j += 1) {
      const th = (2 * Math.PI * j) / RING;
      const cx = Math.cos(th);
      const sy = Math.sin(th);
      // superellipse section: rounded corners on a w by d rectangle
      const px = Math.sign(cx) * Math.pow(Math.abs(cx), 0.4);
      const py = Math.sign(sy) * Math.pow(Math.abs(sy), 0.4);
      const p = add(pts[k], add(mul(side, 0.5 * w * px), mul(nrm, 0.5 * d * py)));
      const normal = norm(add(mul(side, cx), mul(nrm, sy)));
      ring.push(b.vert(p, uvOf(p, j / RING, t), mul(shade(normal, th, t, seed), darken)));
    }
    rings.push(ring);
  }
  for (let k = 0; k + 1 < n; k += 1) {
    for (let j = 0; j < RING; j += 1) {
      const a = rings[k][j];
      const bb = rings[k][(j + 1) % RING];
      const c = rings[k + 1][j];
      const d = rings[k + 1][(j + 1) % RING];
      b.tri(a, bb, d);
      b.tri(a, d, c);
    }
  }
  // closed ends: a centre vertex fans each end ring
  const T0 = norm(sub(pts[1], pts[0]));
  const TN = norm(sub(pts[n - 1], pts[n - 2]));
  const c0 = b.vert(pts[0], uvOf(pts[0], 0.5, 0), mul(shade(mul(T0, -1), 0, 0, seed), dark > 0 ? 0.8 : 1));
  const cN = b.vert(pts[n - 1], uvOf(pts[n - 1], 0.5, 1), shade(TN, 0, 1, seed));
  for (let j = 0; j < RING; j += 1) {
    b.tri(c0, rings[0][(j + 1) % RING], rings[0][j]);
    b.tri(cN, rings[n - 1][j], rings[n - 1][(j + 1) % RING]);
  }
}

/** One leg from foot a up to seat corner s: a wobbling knee halfway, tapering from w0 at the foot to w1 at the seat. */
function leg(b: Builder, a: V3, s: V3, wood: Rect, w0: number, w1: number, wobble: V3, hint: V3, seed: number): void {
  const c = through(a, add(mix(a, s, 0.5), wobble), s);
  sweep(b, sample(a, c, s, 9), taper(w0, w1), wood, hint, seed);
  // gold-wood foot over the last 2 cm at the floor, toned darker only near the floor by the sweep's dark argument
  const tf = Math.min(1, 0.02 / len(sub(s, a)));
  sweep(b, sample(a, c, s, 4, tf), () => [w0 * 1.06, w0 * 1.04], wood, hint, seed, 0.02);
}

/** Cross stretchers: [leg i, heights along legs i and i+1]. Each height gives one stretcher from leg i to leg (i+1)%4. */
const STRETCHERS: Array<[number, number[]]> = [
  [0, [0.47]],
  [1, [0.34, 0.63]],
  [2, [0.31, 0.59]],
  [3, [0.4, 0.68]],
];
/** Mid-span bow of each of the seven stretchers, in metres: uneven on purpose. */
const STRETCH_BOW: number[] = [0.004, 0.006, 0.003, 0.005, 0.0035, 0.0055, 0.0045];
/** Wood interior of the grain strip, so no ink-black edge reads on the posts and rungs. */
const INNER: Rect = [218, 924, 232, 1060];

/**
 * Frame of one ladder-back chair: four legs bent into the seat corners S, the back posts carried up to the
 * tops T, an arched cap rail across the tops, and two unequal lower rails.  Every member ends on a shared
 * joint point, so no piece floats.
 */
export function chairFrame(b: Builder, F: V3[], S: V3[], T: V3[], _wood: Rect, _ink: Rect): void {
  const wood = INNER;
  const flat = norm(cross(norm(sub(T[1], T[0])), UP));
  for (let i = 0; i < 4; i += 1) leg(b, F[i], S[i], wood, i >= 2 ? 0.05 : 0.046, 0.04, WOBBLE[i], flat, i);

  // cross stretchers between consecutive feet, each bowed upward a little at its middle, as leg() does for legs
  const legCurve = (i: number) => through(F[i], add(mix(F[i], S[i], 0.5), WOBBLE[i]), S[i]);
  let k = 0;
  for (const [i, heights] of STRETCHERS) {
    const j = (i + 1) % 4;
    for (let h = 0; h < heights.length; h += 1) {
      const P = bez(F[i], legCurve(i), S[i], heights[h]);
      const Q = bez(F[j], legCurve(j), S[j], heights[h]);
      const bowed = add(mix(P, Q, 0.5), mul(UP, STRETCH_BOW[k]));
      const size: Size = h === 0 ? taper(0.024, 0.03) : taper(0.021, 0.026);
      sweep(b, sample(P, through(P, bowed, Q), Q, 7), size, wood, UP, 8 + k);
      k += 1;
    }
  }

  // round caps on the front posts: each sweeps through its seat corner and ends 2 cm above it
  for (const i of [2, 3]) {
    const bot = sub(S[i], mul(UP, 0.02));
    const top = add(S[i], mul(UP, 0.02));
    sweep(b, sample(bot, mix(bot, top, 0.5), top, 4), taper(0.045, 0.036), wood, flat, 12 + i);
  }

  // back posts run on from the seat corners to the tops, each bowed a touch in opposite directions
  const postC = [0, 1].map((i) =>
    through(S[i], add(mix(S[i], T[i], 0.5), mul(flat, i === 0 ? POST_BOW : -POST_BOW)), T[i]),
  );
  for (let i = 0; i < 2; i += 1) sweep(b, sample(S[i], postC[i], T[i], 7), taper(0.04, 0.034), wood, flat, 2 + i);

  // hand-bent arched crown between the two tops: its top edge rises CREST_APEX at the middle
  const crown: V3[] = [];
  for (let k = 0; k <= 8; k += 1) {
    const t = k / 8;
    const arch = Math.sin(Math.PI * t);
    const top = add(mix(T[0], T[1], t), add(mul(UP, CREST_APEX * arch), mul(flat, 0.004 * arch)));
    crown.push(sub(top, mul(UP, CREST_DEPTH / 2)));
  }
  sweep(b, crown, (k, n) => [CREST_DEPTH, 0.026 + 0.003 * Math.sin((Math.PI * k) / (n - 1))], wood, flat, 7);

  // two lower rungs at unequal heights, each angled and bowed on its own, ending on the posts
  RAILS.forEach(([t, bow, tilt, h], r) => {
    const L = bez(S[0], postC[0], T[0], t);
    const R = add(bez(S[1], postC[1], T[1], t), mul(UP, tilt));
    const m = add(mix(L, R, 0.5), mul(UP, bow));
    sweep(b, sample(L, through(L, m, R), R, 7), railSize(h), wood, flat, 4 + r);
  });
}

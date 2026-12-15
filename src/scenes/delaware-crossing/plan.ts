import { clamp01, inPoly, lerp, polyDist, smooth, type P2 } from './util';

/**
 * The as-built plan of the crossing: camera, hull lines, the ice pans you can stand on and the
 * boat's walking surfaces. +X right, -Z ahead toward the boat, water at y = 0.
 *
 * Camera (solved from the canvas): the far ice meets the haze at v 0.46; Washington, hat (v 0.30)
 * to boot (v 0.725), is a 1.95 m standing figure, which puts the near waterline amidships
 * (v 0.825) 9.8 m out and the eye 1.62 m above the water. The painter therefore stands on a
 * 0.12 m ice pan with a 1.5 m eye; a 25.5 degree vertical field gives the hull its painted
 * 5.9 m between the stern (u 0.203) and the upturned bow (u 0.914).
 */

export const FOV = 25.5;
export const HORIZON = 0.46;
export const PITCH = (Math.atan((2 * HORIZON - 1) * Math.tan((FOV * Math.PI) / 360)) * 180) / Math.PI;
export const EYE = 1.5;
export const RANGE = 17;
export const DEPTH = 320;

/* ------------------------------------------------------------------ hull lines */

/** Stern and bow ends of the hull on the plan (x), its length. */
export const XS = -2.55;
export const XB = 3.42;
export const HULL_L = XB - XS;
/** floorboards inside the hull */
export const FLOOR = -0.12;
/** the terrain under the floorboards (never walked: only decks, the running board and planks are) */
const SUMP = -0.9;

export const tOf = (x: number): number => (x - XS) / HULL_L;
export const xOf = (t: number): number => XS + t * HULL_L;

/** Half beam at station t (0 stern transom, 1 bow stem). Broadside 2.4 m amidships. */
export function half(t: number): number {
  if (t < 0 || t > 1) return 0;
  if (t < 0.35) return 0.55 + 0.65 * Math.sin((t / 0.35) * (Math.PI / 2));
  if (t < 0.6) return 1.2;
  return 1.2 * Math.pow(Math.max(0, Math.cos(((t - 0.6) / 0.4) * (Math.PI / 2))), 0.8);
}

/** Centre line z: the bow lies a little nearer the painter than the stern. */
export const centre = (t: number): number => -10.95 + 0.4 * smooth(0.6, 1, t);
export const nearSide = (t: number): number => centre(t) + half(t);
export const farSide = (t: number): number => centre(t) - half(t);

/** Distance inside the hull's waterline plan (positive inside). */
export function hullInside(x: number, z: number): number {
  const t = tOf(x);
  if (t < 0 || t > 1) return -1;
  const ends = Math.min(x - XS, XB - x);
  return Math.min(half(t) - Math.abs(z - centre(t)), ends);
}

/* ------------------------------------------------------------------ ice pans */

export interface Pan {
  id: string;
  label: string;
  poly: P2[];
  /** walking surface above the water */
  top: number;
  /** keeps the walking eye this far in from the edge */
  margin: number;
  /** the pan is painted where the canvas shows it */
  painted?: boolean;
}

/** Ice you can stand on. Out-of-frame pans are checked against the frame (none shows in the opening unpainted). */
export const PANS: Pan[] = [
  {
    id: 'painter-pan',
    label: "Painter's ice pan",
    top: 0.12,
    margin: 0.3,
    poly: [[-2.7, 2.8], [-0.8, 3.6], [1.5, 3.1], [2.7, 1.0], [3.0, -1.8], [2.5, -4.3], [1.0, -5.5], [-0.8, -5.75], [-2.2, -5.3], [-3.1, -3.2], [-3.2, -0.6]],
  },
  {
    id: 'near-pan',
    label: 'Broken pan at the bottom left of the canvas',
    top: 0.1,
    margin: 0.3,
    painted: true,
    poly: [[-4.6, -3.6], [-2.0, -3.4], [-0.7, -4.4], [-0.72, -6.4], [-0.82, -7.25], [-1.45, -7.5], [-2.4, -7.55], [-3.3, -7.35], [-4.3, -7.0], [-4.7, -6.0]],
  },
  {
    id: 'ice-bridge',
    label: 'Slabs joining the near pan to the pile at the hull',
    top: 0.08,
    margin: 0.25,
    painted: true,
    poly: [[-1.75, -6.75], [-0.72, -6.8], [-0.58, -8.85], [-1.42, -8.95], [-1.85, -7.9]],
  },
  {
    id: 'hull-pile',
    label: 'Ice pile against the hull below Washington (anchor ice)',
    top: 0.18,
    margin: 0.28,
    painted: true,
    poly: [[-1.5, -8.22], [-0.9, -8.12], [-0.3, -8.1], [0.2, -8.25], [0.5, -8.3], [0.42, -8.6], [0.3, -8.85], [0.18, -9.1], [0.05, -9.35], [-0.25, -9.45], [-0.6, -9.62], [-1.2, -9.68], [-1.5, -9.4], [-1.55, -8.8]],
  },
  {
    id: 'left-pan',
    label: 'Pan beyond the left edge of the canvas',
    top: 0.12,
    margin: 0.3,
    poly: [[-4.9, -5.55], [-3.6, -5.85], [-3.25, -6.8], [-3.5, -8.0], [-4.0, -9.3], [-4.55, -10.15], [-5.5, -10.0], [-5.95, -8.2], [-5.6, -6.4]],
  },
  {
    id: 'stern-shelf',
    label: 'Shelf behind the stern pressure ridge',
    top: 0.15,
    margin: 0.28,
    poly: [[-5.85, -9.2], [-4.75, -9.35], [-4.4, -10.72], [-3.1, -10.82], [-3.05, -11.7], [-3.4, -12.0], [-4.6, -11.8], [-5.8, -10.9]],
  },
  {
    id: 'right-pan',
    label: 'Pan beyond the right edge of the canvas',
    top: 0.1,
    margin: 0.3,
    poly: [[1.8, -1.4], [3.9, -2.5], [4.7, -4.4], [4.5, -6.3], [3.3, -6.5], [2.4, -5.6], [1.6, -4.0]],
  },
  {
    id: 'right-floe',
    label: 'Long floe on the right, beyond the frame',
    top: 0.12,
    margin: 0.3,
    poly: [[3.15, -5.2], [4.6, -5.0], [6.0, -7.5], [6.3, -10.0], [6.7, -12.6], [6.8, -14.3], [5.7, -14.4], [5.05, -12.7], [4.6, -11.0], [4.25, -9.0], [3.65, -7.5]],
  },
  {
    id: 'bow-slush',
    label: 'Low slush pan behind the bow',
    top: 0.05,
    margin: 0.25,
    painted: true,
    poly: [[3.55, -11.5], [3.85, -12.4], [4.1, -13.3], [4.4, -14.4], [4.2, -15.0], [3.2, -15.0], [2.6, -12.45], [2.25, -11.85], [2.9, -11.55]],
  },
  {
    id: 'bow-floe',
    label: 'Bright floe beyond the bow',
    top: 0.22,
    margin: 0.3,
    painted: true,
    poly: [[3.4, -13.9], [4.55, -13.8], [4.8, -13.25], [5.6, -13.3], [6.3, -12.8], [7.7, -13.5], [8.0, -15.3], [6.8, -16.5], [5.2, -16.3], [3.9, -15.6], [3.1, -14.7]],
  },
  {
    id: 'wake-pan',
    label: 'Pan in the wake behind the painter',
    top: 0.14,
    margin: 0.3,
    poly: [[-3.0, 2.6], [0.2, 3.2], [1.9, 4.6], [1.7, 7.3], [-0.6, 8.0], [-2.8, 7.1], [-3.6, 4.8]],
  },
  {
    id: 'stake-pan',
    label: 'Grounded pan with the mooring stake',
    top: 0.18,
    margin: 0.3,
    poly: [[-1.1, 7.3], [1.6, 6.9], [3.7, 8.2], [3.9, 10.9], [2.1, 12.1], [-0.6, 11.7], [-1.6, 9.6]],
  },
  {
    id: 'ridge-pan',
    label: 'Ridged pan to the left behind the painter, with a lost oar',
    top: 0.15,
    margin: 0.3,
    poly: [[-6.0, 0.6], [-2.95, 0.3], [-2.6, 3.2], [-3.3, 6.2], [-5.6, 6.8], [-6.9, 4.2]],
  },
  {
    // walkable ice behind the far gunwale: joins the stern shelf (overlap near (-3.5, -11.6)) and
    // gives the rear view of Washington, around x -0.7 to -1 and z -14 to -16, clear of the hull
    id: 'far-ice',
    label: 'Ice behind the far gunwale, for the view of Washington from behind',
    top: 0.12,
    margin: 0.3,
    poly: [[-4.0, -10.9], [-3.9, -12.4], [-2.6, -12.6], [-1.2, -12.6], [0.8, -12.9], [2.4, -12.8], [3.4, -12.9], [3.4, -14.4], [2.2, -15.6], [0.2, -16.8], [-1.6, -17.0], [-3.0, -16.2], [-4.1, -13.6], [-4.1, -12.0]],
  },
];

/* ------------------------------------------------------------------ boat walking surfaces */

export const STERN_DECK = { t0: 0.0, t1: 0.14, top: 0.25 };
export const FORE_DECK = { t0: 0.8, t1: 0.97, top: 0.26 };
/** Durham boats were poled from walking boards along each side: the far one, inboard of the gunwale */
export const RUNNING_BOARD = { t0: 0.08, t1: 0.9, inner: 0.56, top: 0.2 };

/** Planks laid across the gunwale where you board: a to b, width, heights at a, the gunwale and b. */
export interface Plank {
  id: string;
  a: P2;
  b: P2;
  width: number;
  ya: number;
  yMid: number;
  yb: number;
  mid: number;
}
export const PLANKS: Plank[] = [
  // from the shelf over the notched transom to the stern sheets
  { id: 'stern-plank', a: [-3.6, -11.25], b: [-2.05, -11.25], width: 0.6, ya: 0.15, yMid: 0.37, yb: 0.27, mid: 0.62 },
  // from the slush pan over the far gunwale to the foredeck
  { id: 'bow-plank', a: [3.2, -12.5], b: [2.6, -11.1], width: 0.6, ya: 0.05, yMid: 0.44, yb: 0.28, mid: 0.8 },
];

function plankAt(p: Plank, x: number, z: number): { s: number; d: number } {
  const ex = p.b[0] - p.a[0];
  const ez = p.b[1] - p.a[1];
  const l2 = ex * ex + ez * ez;
  const s = ((x - p.a[0]) * ex + (z - p.a[1]) * ez) / l2;
  const px = p.a[0] + ex * s;
  const pz = p.a[1] + ez * s;
  return { s, d: Math.hypot(x - px, z - pz) };
}

export function plankHeight(p: Plank, s: number): number {
  return s < p.mid ? lerp(p.ya, p.yMid, smooth(0, p.mid, s)) : lerp(p.yMid, p.yb, smooth(p.mid, 1, s));
}

/* ------------------------------------------------------------------ height and walkability */

const PAN_RAMP = 0.32;

/** Height of the walking surface (and of the terrain under the modelled ice and boat). */
export function heightAt(x: number, z: number): number {
  let h = 0;
  for (const p of PANS) {
    const d = polyDist(x, z, p.poly);
    if (d > 0) h = Math.max(h, p.top * smooth(0, PAN_RAMP, d));
  }
  const inside = hullInside(x, z);
  if (inside > 0) {
    const t = tOf(x);
    // under the floorboards the ground drops well away: the terrain is sampled about every half
    // metre, and a hold that rose between its samples to the decks would show through the boards
    let hb = SUMP * smooth(0, 0.22, inside);
    const ramp = smooth(0.02, 0.12, inside);
    if (t >= STERN_DECK.t0 && t <= STERN_DECK.t1 + 0.02) hb = lerp(hb, STERN_DECK.top * ramp, smooth(STERN_DECK.t1 + 0.02, STERN_DECK.t1 - 0.01, t));
    if (t >= FORE_DECK.t0 - 0.02) hb = lerp(hb, FORE_DECK.top * ramp, smooth(FORE_DECK.t0 - 0.02, FORE_DECK.t0 + 0.01, t));
    if (t >= RUNNING_BOARD.t0 && t <= RUNNING_BOARD.t1) {
      const fromFar = z - farSide(t);
      const w = smooth(RUNNING_BOARD.inner + 0.04, RUNNING_BOARD.inner - 0.02, fromFar) * smooth(RUNNING_BOARD.t0, RUNNING_BOARD.t0 + 0.02, t) * smooth(RUNNING_BOARD.t1, RUNNING_BOARD.t1 - 0.02, t);
      hb = Math.max(hb, lerp(hb, RUNNING_BOARD.top * ramp, w));
    }
    h = hb;
  }
  for (const p of PLANKS) {
    const { s, d } = plankAt(p, x, z);
    if (s >= 0 && s <= 1 && d < p.width / 2) h = Math.max(h, plankHeight(p, s));
  }
  return h;
}

/** Where the walking eye may stand: ice pans, the boat's decks and running board, the planks. */
export function walkable(x: number, z: number): boolean {
  for (const p of PANS) if (polyDist(x, z, p.poly) >= p.margin) return true;
  for (const p of PLANKS) {
    const { s, d } = plankAt(p, x, z);
    if (s >= -0.02 && s <= 1.02 && d < p.width / 2 - 0.12) return true;
  }
  const inside = hullInside(x, z);
  if (inside <= 0) return false;
  const t = tOf(x);
  // (decks end a little short of where their height gives way to the sump)
  if (t >= 0.02 && t <= STERN_DECK.t1 - 0.015 && inside >= 0.16) return true;
  if (t >= FORE_DECK.t0 + 0.012 && t <= 0.95 && inside >= 0.13) return true;
  if (t >= RUNNING_BOARD.t0 && t <= RUNNING_BOARD.t1) {
    const fromFar = z - farSide(t);
    if (fromFar >= 0.16 && fromFar <= RUNNING_BOARD.inner - 0.12) return true;
  }
  return false;
}

/** True when a plan point is a pan, a deck or a plank (used to keep decorative ice off them). */
export function occupied(x: number, z: number, pad = 0.3): boolean {
  for (const p of PANS) if (polyDist(x, z, p.poly) > -pad) return true;
  if (hullInside(x, z) > -pad - 0.3) return true;
  for (const p of PLANKS) {
    const { s, d } = plankAt(p, x, z);
    if (s >= -0.1 && s <= 1.1 && d < p.width / 2 + pad) return true;
  }
  return false;
}

export const inside01 = (u: number, v: number): boolean => u > -0.002 && u < 1.002 && v > -0.002 && v < 1.002;
export { clamp01, inPoly };

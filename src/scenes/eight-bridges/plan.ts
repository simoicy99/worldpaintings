/**
 * Plan of the Yatsuhashi marsh: the painter's camera, the eight plank spans,
 * the banks and the walkable surface. No three.js here, so the numbers can be
 * checked on their own.
 *
 * Camera solved from the screen (see references/eight-bridges/component-inventory.md):
 * Kōrin draws every plank of the zig-zag with the same band height, which a
 * pinhole camera only reproduces from above. Standing on a 2.0 m viewing knoll
 * (eye 3.6 m over the water), 20° vertical field, pitched 24° down, the painted
 * band edges give single planks 0.36–0.55 m wide (one Yatsuhashi board), a
 * 1.2 m landing at the upper turn, and irises 1.4–1.6 m tall where their stems
 * meet the water.
 *
 * World: +X right, −Z ahead, Y up, metres; water (the gold) at y = 0.
 */

export const DEG = Math.PI / 180;
export const W = 1680;
export const H = 768;
export const ASPECT = W / H;
export const FOV = 20;
export const PITCH = -24;
export const EYE = 1.6;
/** top of the viewing knoll the painter stands on */
export const KNOLL = 2.0;
export const EYE_Y = KNOLL + EYE;
/** plank deck top above the water, and the plank's own edge thickness */
export const DECK = 0.4;
export const PLANK = 0.06;
/** the gold floor under the shallow water; the water surface itself is y = 0 */
export const BED = -0.4;

const tanV = Math.tan((FOV * DEG) / 2);
const tanH = tanV * ASPECT;
const cosP = Math.cos(PITCH * DEG);
const sinP = Math.sin(PITCH * DEG);

export type P2 = [number, number];
export type P3 = [number, number, number];

/** direction of the painter ray through image point (u, v) (top-left origin) — identical to atelier Painter.ray */
export function ray(u: number, v: number): P3 {
  const X = (2 * u - 1) * tanH;
  const Y = (1 - 2 * v) * tanV;
  return [X, Y * cosP + sinP, Y * sinP - cosP];
}

/** where the ray through source pixel (px, py) meets the horizontal plane y; returns world [x, z] */
export function onPlane(px: number, py: number, y: number): P2 {
  const d = ray(px / W, py / H);
  const t = (y - EYE_Y) / d[1];
  return [d[0] * t, d[2] * t];
}

/** world point on the ray through source pixel (px, py) at forward depth (−z) */
export function atDepth(px: number, py: number, depth: number): P3 {
  const d = ray(px / W, py / H);
  const t = depth / -d[2];
  return [d[0] * t, EYE_Y + d[1] * t, d[2] * t];
}

/** world point on the ray through (px, py) whose x equals `x` */
export function atX(px: number, py: number, x: number): P3 {
  const d = ray(px / W, py / H);
  const t = x / d[0];
  return [x, EYE_Y + d[1] * t, d[2] * t];
}

/** image (u, v) of a world point, or null behind the painter */
export function project(x: number, y: number, z: number): P2 | null {
  const dy = y - EYE_Y;
  const cx = x;
  const cy = dy * cosP + z * sinP;
  const cz = dy * sinP - z * cosP;
  if (cz <= 1e-6) return null;
  return [0.5 + cx / (cz * tanH) / 2, 0.5 - cy / (cz * tanV) / 2];
}

/* ------------------------------------------------------------------ the bridge */

/**
 * The painted band of the zig-zag (source pixels, 1680 × 768). Upper/left
 * edges are the far edges of the deck top; lower/right edges are the bottom
 * of the plank's front or right side face.
 */
export const BAND_PX = {
  aFar: 454, // lower span, far edge row
  aNear: 547, // lower span, bottom of its front face
  j1o: [213, 454] as P2, // elbow, outer corner (deck top)
  j1i: [258, 547] as P2, // elbow, inner corner (face bottom)
  j2o: [555, 103] as P2, // upper turn, outer
  j2i: [595, 190] as P2, // upper turn, inner
  j3o: [957, 103] as P2, // far turn, outer
  j3i: [995, 190] as P2, // far turn, inner
  k1o: [1058, 0] as P2, // exit diagonal at the top edge, left
  k1i: [1176, 0] as P2, // exit diagonal at the top edge, right
};

export interface Span {
  id: string;
  label: string;
  /** deck-top corners in plan, counter-clockwise seen from above */
  quad: [P2, P2, P2, P2];
  /** walking axis (start → end) */
  axis: [P2, P2];
  top: number;
}

const top = (p: P2): P2 => onPlane(p[0], p[1], DECK);
const face = (p: P2): P2 => onPlane(p[0], p[1], DECK - PLANK);

/* in-frame corners from the painted band */
const J1o = top(BAND_PX.j1o);
const J1i = face(BAND_PX.j1i);
const J2o = top(BAND_PX.j2o);
const J2i = face(BAND_PX.j2i);
const J3o = top(BAND_PX.j3o);
const J3i = face(BAND_PX.j3i);
const K1o = top(BAND_PX.k1o);
const K1i = face(BAND_PX.k1i);
const zAFar = onPlane(0, BAND_PX.aFar, DECK)[1];
const zANear = onPlane(0, BAND_PX.aNear, DECK - PLANK)[1];

/** where the lower span meets the low bank (out of frame, left) */
export const A_START_X = -3.55;

const add = (a: P2, b: P2, s = 1): P2 => [a[0] + b[0] * s, a[1] + b[1] * s];
const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: P2): number => Math.hypot(a[0], a[1]);
const unit = (a: P2): P2 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l];
};
const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/* exit diagonal: continue both painted edges beyond the top of the frame to the far bend */
const dOut = unit(sub(mid(K1o, K1i), mid(J3o, J3i)));
const D_END = 3.2; // metres past the frame line
const K2o = add(K1o, dOut, D_END);
const K2i = add(K1i, dOut, D_END);
/* far span E runs right along x to the far island, one board wide */
const E_W = 0.55;
const eZ = (K2o[1] + K2i[1]) / 2 - 0.1;
const E0o: P2 = [K2o[0] - 0.05, eZ - E_W / 2];
const E0i: P2 = [K2i[0] + 0.02, eZ + E_W / 2];
export const E_END_X = 5.0;

/* back spans: from the rear landing behind the knoll, away (+Z) between banks */
export const BACK_W = 0.6;
const backLine: P2[] = [
  [-1.25, 6.4],
  [-1.0, 10.4],
  [1.9, 11.6],
  [2.3, 15.2],
];

function bandSpan(id: string, label: string, a: P2, b: P2, w: number): Span {
  const t = unit(sub(b, a));
  const n: P2 = [-t[1], t[0]];
  return {
    id,
    label,
    quad: [add(a, n, -w / 2), add(b, n, -w / 2), add(b, n, w / 2), add(a, n, w / 2)],
    axis: [a, b],
    top: DECK,
  };
}

export const SPANS: Span[] = [
  {
    id: 'A',
    label: 'lower span',
    quad: [[A_START_X, zAFar], [J1o[0], J1o[1]], J1i, [A_START_X, zANear]],
    axis: [[A_START_X, (zAFar + zANear) / 2], mid(J1o, J1i)],
    top: DECK,
  },
  { id: 'B', label: 'rising diagonal', quad: [J1o, J2o, J2i, J1i], axis: [mid(J1o, J1i), mid(J2o, J2i)], top: DECK },
  { id: 'C', label: 'upper landing', quad: [J2o, J3o, J3i, J2i], axis: [mid(J2o, J2i), mid(J3o, J3i)], top: DECK },
  { id: 'D', label: 'exit diagonal', quad: [J3o, K2o, K2i, J3i], axis: [mid(J3o, J3i), mid(K2o, K2i)], top: DECK },
  {
    id: 'E',
    label: 'far span',
    quad: [E0o, [E_END_X, eZ - E_W / 2], [E_END_X, eZ + E_W / 2], E0i],
    axis: [[(E0o[0] + E0i[0]) / 2, eZ], [E_END_X, eZ]],
    top: DECK,
  },
  bandSpan('F', 'first back span', backLine[0], backLine[1], BACK_W),
  bandSpan('G', 'back diagonal', backLine[1], backLine[2], BACK_W),
  bandSpan('H', 'last back span', backLine[2], backLine[3], BACK_W),
];
/* back spans meet without gaps: extend each a little into the next */
for (const id of ['F', 'G', 'H']) {
  const s = SPANS.find((q) => q.id === id)!;
  const t = unit(sub(s.axis[1], s.axis[0]));
  const ext = BACK_W * 0.5;
  s.quad = [add(s.quad[0], t, id === 'F' ? 0 : -ext), add(s.quad[1], t, id === 'H' ? 0 : ext), add(s.quad[2], t, id === 'H' ? 0 : ext), add(s.quad[3], t, id === 'F' ? 0 : -ext)];
}

export const JOINTS = { J1o, J1i, J2o, J2i, J3o, J3i, K1o, K1i, K2o, K2i, E0o, E0i };

/** signed side of p against edge a→b (positive left) */
const cross = (a: P2, b: P2, p: P2) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

/** true when (x, z) lies inside the convex quad, shrunk by `inset` metres */
export function inQuad(q: P2[], x: number, z: number, inset = 0): boolean {
  let s = 0;
  for (let i = 0; i < q.length; i++) {
    const a = q[i];
    const b = q[(i + 1) % q.length];
    const c = cross(a, b, [x, z]) / (len(sub(b, a)) || 1);
    if (s === 0) s = Math.sign(c) || 1;
    if (c * s < inset) return false;
  }
  return true;
}

/** the deck top at (x, z), or null off the planks; the drawn boards use this same function */
export function deckTop(x: number, z: number, inset = 0): number | null {
  for (const s of SPANS) if (inQuad(s.quad, x, z, inset)) return s.top;
  return null;
}

/* ------------------------------------------------------------------ banks */

export const KNOLL_C: P2 = [0.15, 0.55];
export const KNOLL_R = 1.75;

/** raised walk from the knoll down to the low bank entry (front) and to the rear landing */
export const FRONT_DIKE: Array<[number, number, number]> = [
  [-0.7, -0.35, KNOLL],
  [-2.45, -1.35, 1.58],
  [-3.55, -3.4, 1.0],
  [-3.75, -5.55, 0.58],
  [-4.0, -6.45, DECK],
];
export const REAR_DIKE: Array<[number, number, number]> = [
  [0.0, 1.9, KNOLL],
  [-0.55, 3.7, 1.25],
  [-1.15, 5.6, DECK],
];
const DIKE_HALF = 0.62;

export interface Isle {
  id: string;
  c: P2;
  r: P2;
  h: number;
  walk: boolean;
}
export const ISLES: Isle[] = [
  { id: 'low-bank', c: [-4.15, -6.75], r: [0.85, 1.25], h: DECK, walk: true },
  { id: 'rear-landing', c: [-1.35, 6.05], r: [0.9, 0.75], h: DECK, walk: true },
  { id: 'far-island', c: [6.0, eZ], r: [1.35, 1.2], h: DECK, walk: true },
  { id: 'rear-islet', c: [2.45, 16.2], r: [1.3, 1.1], h: DECK, walk: true },
  { id: 'right-bank', c: [5.6, -6.2], r: [1.9, 3.6], h: 0.16, walk: false },
  { id: 'left-shoal', c: [-6.4, -10.0], r: [1.8, 2.6], h: 0.12, walk: false },
];

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function segDist(p: P2, a: P2, b: P2): { d: number; t: number } {
  const ab = sub(b, a);
  const l2 = ab[0] * ab[0] + ab[1] * ab[1] || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1]) / l2));
  return { d: Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t), t };
}

/** distance to a dike's centreline and the crest height there */
export function dike(line: Array<[number, number, number]>, x: number, z: number): { d: number; h: number } {
  let best = { d: Infinity, h: 0 };
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i];
    const b = line[i + 1];
    const r = segDist([x, z], [a[0], a[1]], [b[0], b[1]]);
    if (r.d < best.d) best = { d: r.d, h: a[2] + (b[2] - a[2]) * r.t };
  }
  return best;
}

function isleD(s: Isle, x: number, z: number): number {
  return Math.hypot((x - s.c[0]) / s.r[0], (z - s.c[1]) / s.r[1]);
}

/** banks and water: the terrain the atelier lays (the decks are drawn, not terrain) */
export function land(x: number, z: number): number {
  // beyond the walk the gold bed falls away under the mist, so the studies' far banks stand clear on every side
  const far = Math.hypot(x, z);
  let h = BED - 6.5 * smooth(21, 38, far);
  const rise = (top: number, f: number) => BED + (top - BED) * f;
  const k = Math.hypot(x - KNOLL_C[0], z - KNOLL_C[1]);
  h = Math.max(h, rise(KNOLL, 1 - smooth(KNOLL_R, KNOLL_R + 3.6, k)));
  for (const line of [FRONT_DIKE, REAR_DIKE]) {
    const r = dike(line, x, z);
    h = Math.max(h, rise(r.h, 1 - smooth(DIKE_HALF, DIKE_HALF + 0.7 + r.h * 0.6, r.d)));
  }
  for (const s of ISLES) {
    const e = isleD(s, x, z);
    h = Math.max(h, rise(s.h, 1 - smooth(1, 1.45, e)));
  }
  return h;
}

/** walkable: knoll top, dike crests, low banks and islands, and the planks */
export function walkable(x: number, z: number): boolean {
  if (Math.hypot(x - KNOLL_C[0], z - KNOLL_C[1]) < KNOLL_R) return true;
  for (const line of [FRONT_DIKE, REAR_DIKE]) if (dike(line, x, z).d < DIKE_HALF - 0.05) return true;
  for (const s of ISLES) if (s.walk && isleD(s, x, z) < 0.92) return true;
  return deckTop(x, z) !== null;
}

/** the walking surface: planks where there are planks, the banks elsewhere */
export function walkHeight(x: number, z: number): number {
  const d = deckTop(x, z);
  const g = land(x, z);
  return d === null ? g : Math.max(d, g);
}

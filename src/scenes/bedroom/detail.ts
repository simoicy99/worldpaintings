/**
 * Room detail for The Bedroom: the made bed with its two raised pillows, and
 * the panelled doors.  Geometry only; build.ts decides where each piece goes.
 */
import { Builder, type Rect, type UV, type UVFn } from './geo';
import * as L from './layout';
import { add, cross, dot, mix, mul, norm, sub, type Px, type V3 } from './layout';
import { makeFolds } from './folds';

const pxUV = (x: number, y: number): UV => [x / L.CAL.W, 1 - y / L.CAL.H];
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

// ------------------------------------------------------------------ bed
/** Clean fields of the painted bedding (canvas pixels), clear of rail, post and outline. */
const RED: Rect = [911, 563, 985, 693];
/** Clean yellow-white impasto of the near pillow's interior, laid once over the sheet (not mirrored). */
const SHEET: Rect = [887, 405, 930, 440];
/** Where the turned-down sheet meets the red cover on the canvas: near the footboard post, and at the left edge. */
const TURN: [Px, Px] = [[990, 505], [884, 572]];
/** Pillow outlines traced just outside their painted contours (canvas pixels). */
const PILLOW_A: Px[] = [[852, 394], [900, 389], [950, 381], [976, 384], [990, 400], [997, 420], [997, 479], [935, 481], [860, 473], [846, 440]];
const PILLOW_B: Px[] = [[1003, 386], [1014, 376], [1060, 383], [1110, 380], [1141, 391], [1158, 411], [1163, 430], [1152, 478], [1032, 482], [1017, 440]];
/**
 * Paint each pillow from its own interior: the traced outline is warped affinely into the painted box that
 * lies wholly inside the pillow (no sample reaches the ochre beyond the silhouette, the foot or the headboard),
 * with the bottom edge following the footboard.  No mirroring, so no brown is dragged into the crease.
 */
const shownA = (p: Px): Px => {
  const u = clamp01((p[0] - 846) / 151);
  const v = clamp01((p[1] - 381) / 100);
  const x = 879 + 88 * u;
  const bottom = 462 - (22 * (x - 879)) / 88; // the painted bottom falls toward the right
  return [x, 403 + (bottom - 403) * v];
};
const shownB = (p: Px): Px => {
  const u = clamp01((p[0] - 1003) / 160);
  const v = clamp01((p[1] - 376) / 106);
  const x = 1024 + 93 * u;
  const bottom = 435 - (15 * (x - 1024)) / 93; // 435 at the left, 420 at the right, under the footboard slope
  return [x, 391 + (bottom - 391) * v];
};

/** A soft crease from a to b: how deep it presses (metres) and how wide it is (in the units of a and b). */
interface Crease { a: [number, number]; b: [number, number]; deep: number; wide: number }
/**
 * Creases of the pillows, laid along the grey-lilac strokes Van Gogh drew on them (canvas pixels).
 * The cover and sheet have their own gathered relief, in folds.ts.
 */
const FOLDS_A: Crease[] = [
  { a: [866, 406], b: [884, 446], deep: 0.02, wide: 7 }, { a: [884, 446], b: [906, 470], deep: 0.017, wide: 7 },
  { a: [918, 394], b: [946, 442], deep: 0.012, wide: 9 }, { a: [957, 402], b: [986, 432], deep: 0.009, wide: 8 },
  { a: [896, 456], b: [920, 470], deep: 0.01, wide: 5 }, // short tuck where the pillow presses into the sheet
];
const FOLDS_B: Crease[] = [
  { a: [1014, 392], b: [1030, 432], deep: 0.017, wide: 7 }, { a: [1052, 396], b: [1092, 421], deep: 0.012, wide: 10 },
  { a: [1102, 392], b: [1142, 426], deep: 0.009, wide: 8 },
  { a: [1060, 428], b: [1084, 440], deep: 0.01, wide: 5 }, // short tuck where the pillow presses into the sheet
];
/** Depth of the creases at a point and how strongly their shaded line shows there (0..1); sx, sy scale to common units. */
function pressed(list: Crease[], x: number, y: number, sx = 1, sy = 1): { drop: number; ink: number } {
  let drop = 0;
  let ink = 0;
  for (const c of list) {
    const px = (x - c.a[0]) * sx;
    const py = (y - c.a[1]) * sy;
    const vx = (c.b[0] - c.a[0]) * sx;
    const vy = (c.b[1] - c.a[1]) * sy;
    const t = clamp01((px * vx + py * vy) / Math.max(1e-9, vx * vx + vy * vy));
    const d2 = (px - vx * t) ** 2 + (py - vy * t) ** 2;
    // a crease dies away at both ends, faster at the start than the end (asymmetric, as cloth drags)
    const fade = Math.pow(Math.sin(Math.PI * (0.1 + 0.8 * t)), 0.7) * (0.7 + 0.3 * t);
    drop += c.deep * fade * Math.exp(-d2 / (c.wide * c.wide));
    ink = Math.max(ink, fade * Math.exp(-d2 / (0.3 * c.wide * c.wide)));
  }
  return { drop, ink };
}
const toneTo = (c: V3, t: number): V3 => [1 + (c[0] - 1) * t, 1 + (c[1] - 1) * t, 1 + (c[2] - 1) * t];
/** Closed Catmull-Rom through a traced outline, n points a side, so a cushion has no corners of its own. */
function roundLoop(pts: Px[], n: number): Px[] {
  const out: Px[] = [];
  const m = pts.length;
  for (let i = 0; i < m; i += 1) {
    const p0 = pts[(i + m - 1) % m];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % m];
    const p3 = pts[(i + 2) % m];
    for (let k = 0; k < n; k += 1) {
      const t = k / n;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

export interface BedFrame {
  /** Top of the left side rail at the foot and at the head, and the same on the wall side. */
  railL: [V3, V3];
  railR: [V3, V3];
  /** Unit vectors foot to head and left to right. */
  lengthways: V3;
  across: V3;
  /** A point on the headboard face near its top, between the posts. */
  headTop: V3;
  /** Height of the mattress edge. */
  top: number;
}

/**
 * The made bed.  A level mattress at the height the painted sheet and pillows
 * imply, crowned across, with the cover lapping over both rails (the painted
 * sheet hides the left rail toward the head); the sheet turned down along the
 * painted line with a rolled edge; two pillows propped against the headboard,
 * each a closed cushion whose face keeps its own painted contour from the easel.
 * The cover and sheet carry gathered folds (folds.ts), pressed into the surface and toned in the vertex
 * colour; the pillows carry their own creases.  `b` must be a vertex-coloured Builder.
 */
export function makeBed(b: Builder, f: BedFrame): void {
  const lift = (p: V3, y: number): V3 => [p[0], y, p[2]];
  // The hem follows each rail's own sloping top edge (the painted rail drops toward the head), stopping
  // short of the posts, and laps a finger's width down its outer face so no gap opens above the rail.
  const span = (r: [V3, V3]): number => dot(sub(r[1], r[0]), f.lengthways);
  const rl0 = mix(f.railL[0], f.railL[1], 0.05 / span(f.railL));
  const rl1 = mix(f.railL[1], f.railL[0], 0.045 / span(f.railL));
  const rr0 = mix(f.railR[0], f.railR[1], 0.05 / span(f.railR));
  const rr1 = mix(f.railR[1], f.railR[0], 0.045 / span(f.railR));
  const LAP: V3 = [0, -0.014, 0];
  const tl0 = lift(rl0, f.top);
  const tl1 = lift(rl1, f.top);
  const tr0 = lift(rr0, f.top);
  const tr1 = lift(rr1, f.top);
  const SIDE = 0.13; // share of the patch that hangs over each rail
  const surf = (u: number, v: number, raise = 0): V3 => {
    const TL = mix(tl0, tl1, v);
    const TR = mix(tr0, tr1, v);
    const h = field(u, v).h;
    const side = u < SIDE ? -1 : u > 1 - SIDE ? 1 : 0;
    if (side !== 0) {
      const k = side < 0 ? u / SIDE : (1 - u) / SIDE;
      const rail = add(add(side < 0 ? mix(rl0, rl1, v) : mix(rr0, rr1, v), LAP), mul(f.across, side * 0.004));
      const edge = side < 0 ? TL : TR;
      const drop = Math.min(1, Math.max(0, edge[1] - rail[1]) / 0.16);
      const round = Math.sin((Math.PI / 2) * k);
      const p = mix(rail, edge, round);
      const q = add(p, mul(f.across, side * 0.075 * drop * Math.sin(Math.PI * Math.pow(k, 0.8))));
      return [q[0], q[1] + (raise + h) * round, q[2]];
    }
    const w = (u - SIDE) / (1 - 2 * SIDE);
    const p = mix(TL, TR, w);
    const ends = 0.55 + 0.45 * Math.pow(Math.sin(Math.PI * clamp01(0.04 + v * 0.92)), 0.4);
    const crown = 0.1 * Math.pow(Math.sin(Math.PI * w), 0.5) * ends;
    return [p[0], p[1] + crown + raise + h, p[2]];
  };
  // the painted turn-down line, carried onto the mattress
  const bedUV = (px: Px, y: number): [number, number] => {
    const p = L.onLevel(px, y);
    const v = dot(sub(p, tl0), f.lengthways) / dot(sub(tl1, tl0), f.lengthways);
    const row = mix(tl0, tl1, v);
    const w = dot(sub(p, row), f.across) / dot(sub(mix(tr0, tr1, v), row), f.across);
    return [SIDE + clamp01(w) * (1 - 2 * SIDE), v];
  };
  const [u1, v1] = bedUV(TURN[0], f.top + 0.09);
  const [u2, v2] = bedUV(TURN[1], f.top + 0.02);
  // The hem: symmetric about the bed's middle and smooth there (no kink), eased into its range without hard
  // clamps, with a gentle low wobble of about a centimetre or two so it flows and gathers rather than running straight.
  const turn = (u: number): number => {
    const g = (x: number): number => 0.25 * (1 - Math.cos(2 * Math.PI * x)); // g(x) = g(1 - x): the same fold on the wall side
    const k = clamp01((g(u) - g(u2)) / Math.max(1e-3, g(u1) - g(u2)));
    const base = v2 + (v1 - v2) * k * k * (3 - 2 * k);
    const eased = 0.68 + 0.18 * Math.tanh((base - 0.68) / 0.18);
    const wob = 0.007 * Math.sin(2 * Math.PI * 1.3 * u + 0.7) + 0.004 * Math.sin(2 * Math.PI * 3.1 * u + 2.0);
    return eased + wob;
  };
  const field = makeFolds(turn);
  // The painted cloth is laid once across the bed and never repeated: global u across, and s down the bed
  // (0 at the footboard, 1 at the head of its field), wandering a few pixels inside the clean rectangle.
  // The warp vanishes at both edges (u(1-u), s(1-s) factors) and stays well under 1, so the Jacobian is
  // strictly positive: no clamping, no folded or degenerate triangles.
  const cloth = (r: Rect, u: number, s: number): UV => {
    const su = u + 0.08 * u * (1 - u) * Math.sin(2 * Math.PI * (1.3 * s + 0.6 * u) + 0.5);
    const sv = s + 0.08 * s * (1 - s) * Math.sin(2 * Math.PI * (1.1 * u - 0.4 * s) + 1.1);
    return pxUV(r[0] + su * (r[2] - r[0]), r[3] - sv * (r[3] - r[1]));
  };
  const ROLL = 0.035; // width of the sheet's rolled edge, in bed lengths
  // toned lines: the shaded bottom of each crease, the hem where the cover meets the rail, the shadow under the roll
  const DEEP: Record<'red' | 'sheet', V3> = { red: [0.46, 0.37, 0.58], sheet: [0.5, 0.51, 0.68] };
  // dark lilac-ochre ambient shadow under the pillows, multiplied into the sheet's vertex colour
  const AMBIENT: V3 = [0.45, 0.40, 0.60];
  const smooth01 = (x: number): number => {
    const s = clamp01(x);
    return s * s * (3 - 2 * s);
  };
  // an irregular, elongated contact lobe: a plateau over a pillow footprint (u0..u1) tapering smoothly at its ends,
  // a concentrated core at the contact line vc, and a soft penumbra tailing forward onto the sheet to v .79
  const contactLobe = (u: number, v: number, u0: number, u1: number, vc: number, sw: number): number => {
    const across = smooth01((u - (u0 - 0.03)) / 0.05) * smooth01((u1 + 0.03 - u) / 0.05);
    const sweep = 1 + 0.12 * Math.sin(2 * Math.PI * 1.7 * u + sw) + 0.07 * Math.sin(2 * Math.PI * 4.3 * u + 2 * sw);
    const along = v < vc ? smooth01((v - 0.79) / (vc - 0.79)) : smooth01((0.91 - v) / (0.91 - vc));
    return Math.min(1, across * sweep * (0.58 * along + 0.36 * along ** 4));
  };
  // the warm, lifted crests of the folds: vermilion-warm on the wool, cream on the linen
  const WARM: Record<'red' | 'sheet', V3> = { red: [1.26, 1.14, 1.04], sheet: [1.14, 1.1, 0.99] };
  // the hem's carmine line: about 1.5 cm in bed lengths (the bed's length is the projection onto lengthways)
  const BED_LEN = Math.max(1e-6, Math.abs(dot(sub(tl1, tl0), f.lengthways)));
  const HEM_LINE = 0.015 / BED_LEN;
  const toned = (kind: 'red' | 'sheet') => (u: number, v: number): V3 => {
    const f = field(u, v);
    const amt = kind === 'sheet' ? 0.8 : 1; // the linen is smoother than the wool
    const k = Math.min(u, 1 - u) / SIDE;
    // troughs and the shaded lip of each fold sink toward carmine-violet
    let t = amt * Math.min(1, 0.5 * f.hollow + 0.55 * f.lip);
    if (k < 0.34) t = Math.max(t, 0.62 * (1 - k / 0.34));
    if (kind === 'red') {
      // narrow, uneven carmine line under the hem where the cover turns over; deepest where it meets the rails
      const d = Math.max(0, turn(u) - v); // distance up the cover from the hem edge
      const w = HEM_LINE * (1 + 0.2 * Math.sin(2 * Math.PI * 6.1 * u + 0.9) + 0.1 * Math.sin(2 * Math.PI * 11.3 * u + 2.4));
      const rails = 1 + 0.6 * clamp01(1 - k / 0.5);
      t = Math.max(t, Math.min(1, 0.9 * rails) * clamp01(1 - d / w));
    }
    // the sheet at the head end lies under the raised pillows: a slight shadow
    if (kind === 'sheet') t = Math.max(t, 0.22 * clamp01((v - 0.7) / 0.25));
    const deep = toneTo(DEEP[kind], t);
    const lit = toneTo(WARM[kind], amt * f.lit);
    const base: V3 = [deep[0] * lit[0] * f.wash, deep[1] * lit[1] * f.wash, deep[2] * lit[2] * f.wash];
    if (kind !== 'sheet') return base;
    // two soft, slightly uneven contact lobes where each pillow foot rests on the turned-down sheet
    const c = Math.max(contactLobe(u, v, 0.215, 0.5, 0.844, 0.3), contactLobe(u, v, 0.56, 0.83, 0.837, 1.9));
    return [base[0] * (1 + (AMBIENT[0] - 1) * c), base[1] * (1 + (AMBIENT[1] - 1) * c), base[2] * (1 + (AMBIENT[2] - 1) * c)];
  };
  const band = (
    lo: (u: number) => number, hi: (u: number) => number, nv: number, r: Rect, kind: 'red' | 'sheet', raise = 0,
  ): void => {
    const at = (u: number, v: number): number => lo(u) + (hi(u) - lo(u)) * v;
    // the cover runs over its whole band (v 0 at the footboard to 1 at the turn); the sheet from the turn (0) to the head (1)
    const tex: UVFn = (_p, u, v) =>
      kind === 'red' ? cloth(r, u, v) : cloth(r, u, (at(u, v) - turn(u)) / Math.max(0.05, 1 - turn(u)));
    const tint = toned(kind);
    b.patch(
      tl0, tr0, tr1, tl1, 80, nv, tex, (_p, u, v) => surf(u, at(u, v), raise * Math.sin(Math.PI * v)),
      (_p, u, v) => tint(u, at(u, v)),
    );
  };
  band(() => 0, turn, 50, RED, 'red');
  // the folded edge of the sheet rolls a little proud of the cover
  band(turn, (u) => turn(u) + ROLL, 6, SHEET, 'sheet', 0.022);
  band((u) => turn(u) + ROLL, () => 1, 26, SHEET, 'sheet');
  // narrow piping (about 6 mm) along the hem: indigo-lilac in shade, wheat where it catches the light;
  // it sits on the roll's own surface plus a small lift, so it is continuous with the roll at both ends
  const PIPE = 0.006 / Math.max(1e-6, Math.abs(dot(sub(tl1, tl0), f.lengthways)));
  const CORD_LO: V3 = [0.7, 0.64, 0.84];
  const CORD_HI: V3 = [1.0, 0.92, 0.66];
  b.patch(
    tl0, tr0, tr1, tl1, 80, 3,
    (_p, u, v) => cloth(SHEET, u, (PIPE * v) / Math.max(0.05, 1 - turn(u))),
    (_p, u, v) => {
      const s = v; // 0 at the hem, 1 at the cord's outer edge
      const at = turn(u) + PIPE * s;
      const rollRaise = 0.022 * Math.sin((Math.PI * PIPE * s) / ROLL);
      return surf(u, at, rollRaise + 0.005 * Math.sin(Math.PI * s));
    },
    (_p, u, v) => mix(CORD_LO, CORD_HI, clamp01((v - 0.35) / 0.5)),
  );

  // pillows: bottom edge on the mattress a forearm in front of the headboard, top edge resting on it
  const baseL = add(sub(tl1, mul(f.lengthways, 0.36)), [0, 0.03, 0]);
  const baseR = add(sub(tr1, mul(f.lengthways, 0.36)), [0, 0.03, 0]);
  const rest = sub(f.headTop, mul(f.lengthways, 0.075));
  let n = norm(cross(sub(baseR, baseL), sub(rest, baseL)));
  if (dot(n, f.lengthways) > 0) n = mul(n, -1); // toward the foot of the bed
  const plane: L.Plane = { n, d: dot(n, baseL) };
  const SEAM: V3 = [0.56, 0.5, 0.7]; // darker violet at the outer seam, the linen's own shade
  const HILITE: V3 = [1.14, 1.12, 1.18]; // a fine lit line just inside the seam
  const cushion = (traced: Px[], shown: (p: Px) => Px, folds: Crease[]): void => {
    const outline = roundLoop(traced, 5);
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const ext = Math.max(...outline.map((p) => Math.abs(p[1] - cy)));
    const at =(q: Px, off: number): V3 => add(L.rayPlane(q, plane), mul(n, off));
    const paint = (q: Px): UV => {
      const s = shown(q);
      return pxUV(s[0], s[1]);
    };
    const count = outline.length;
    const sides: Array<[number[], number, boolean]> = [[[1, 0.97, 0.93, 0.9, 0.84, 0.79, 0.7, 0.64, 0.55, 0.46, 0.25], 0.12, true], [[1, 0.9, 0.7, 0.4], -0.055, false]];
    for (const [rings, depth, face] of sides) {
      const start: number[] = [];
      rings.forEach((r, i) => {
        const swell = Math.sqrt(1 - r * r) * (i === rings.length - 1 ? 0.97 : 1);
        start.push(-1);
        outline.forEach((o, j) => {
          const q: Px = [cx + (o[0] - cx) * r, cy + (o[1] - cy) * r];
          const press = face ? pressed(folds, q[0], q[1]) : { drop: 0, ink: 0 };
          // the seam all round, then the shaded bottom of each crease
          // the lower half of a face sits in its own shade (softly, ramping toward the lower edge)
          const low = face ? 0.32 * clamp01((q[1] - cy) / ext) : 0;
          // the pinch: a ~5 mm welt caught on the edge (r .97) with a shaded crease just inside it (r ~.91)
          const pinchR = face ? Math.exp(-(((r - 0.91) / 0.05) ** 2)) : 0;
          const edgeFade = Math.min(1, swell * 2);
          const t = Math.max(r >= 1 ? 1 : r > 0.95 ? 0.6 : 0, 0.9 * press.ink * edgeFade, low, 0.8 * pinchR * edgeFade);
          // underside: darkest where the cushion rests on the sheet (the rim), lighter toward the middle
          const ang = (j / count) * 2 * Math.PI;
          // the welt's light breaks up irregularly and is strongest on the -u, -v side (canvas left and up, the window's side)
          const glint = clamp01(0.3 + 0.8 * Math.sin(3 * ang + 1.5 * Math.sin(7 * ang) + 1));
          const sideLit = 0.45 + 0.55 * clamp01(((cx - q[0]) / ext + (cy - q[1]) / ext) / 2 + 0.5);
          const tone: V3 = !face ? toneTo(SEAM, 0.25 + 0.2 * (1 - r))
            : r === 0.97 ? mix(toneTo(SEAM, 0.35), HILITE, glint * sideLit) : toneTo(SEAM, t);
          const dip = face ? 0.005 * pinchR * edgeFade : 0;
          const id = b.vert(at(q, depth * swell - press.drop * Math.min(1, swell * 2.5) - dip), paint(q), tone);
          if (j === 0) start[i] = id;
        });
      });
      const centre = b.vert(at([cx, cy], depth), paint([cx, cy]), face ? undefined : toneTo(SEAM, 0.5));
      for (let i = 0; i < rings.length - 1; i += 1) {
        for (let j = 0; j < count; j += 1) {
          const a = start[i] + j;
          const c = start[i] + ((j + 1) % count);
          b.tri(a, c, c - start[i] + start[i + 1]);
          b.tri(a, c - start[i] + start[i + 1], a - start[i] + start[i + 1]);
        }
      }
      const last = start[rings.length - 1];
      for (let j = 0; j < count; j += 1) b.tri(last + j, last + ((j + 1) % count), centre);
    }
  };
  cushion(PILLOW_A, shownA, FOLDS_A);
  cushion(PILLOW_B, shownB, FOLDS_B);
}

/** Paint of a bed post (canvas strips): its ochre faces, the olive face turned from the light, the drawn contour. */
export interface PostPaint { face: Rect; shaded: Rect; ink: Rect }
/**
 * A bed post as the painter drew the near one: three ochre faces and one olive face turned to the aisle
 * (`shadedSide` -1) or to the wall (+1), a crowned top instead of a sawn square, a dark line of uneven
 * weight down the back edge of the olive face and round the shoulder under the crown.
 */
export function bedPost(b: Builder, foot: V3, top: V3, size: number, lengthways: V3, across: V3, shadedSide: -1 | 1, paint: PostPaint): void {
  const S: Array<[number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const ring = (o: V3, k: number): V3[] => S.map(([a, l]) => add(add(o, mul(across, (a * k * size) / 2)), mul(lengthways, (l * k * size) / 2)));
  const r0 = ring(foot, 1);
  const r1 = ring(top, 1);
  const strip = (r: Rect, flip: boolean): UVFn => (_p, u, v) =>
    pxUV(r[0] + (r[2] - r[0]) * (flip ? 1 - u : u), r[3] + (r[1] - r[3]) * v);
  const shadedFace = shadedSide < 0 ? 3 : 1;
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    b.patch(r0[i], r0[j], r1[j], r1[i], 1, 6, strip(i === shadedFace ? paint.shaded : paint.face, i % 2 === 1));
  }
  // crown
  const crown = ring(add(top, [0, size * 0.17, 0]), 0.66);
  const fr = paint.face;
  const end: UVFn = (_p, u, v) => pxUV(fr[0] + (fr[2] - fr[0]) * (0.15 + 0.7 * u), fr[1] + (fr[2] - fr[0]) * (0.3 + 0.7 * v));
  for (let i = 0; i < 4; i += 1) b.patch(r1[i], r1[(i + 1) % 4], crown[(i + 1) % 4], crown[i], 1, 1, end);
  b.patch(crown[0], crown[1], crown[2], crown[3], 1, 1, end);
  // drawn lines
  const out = mul(across, shadedSide);
  const back = shadedSide < 0 ? 3 : 2;
  const along = (t: number, shift: number): V3 =>
    add(add(mix(r0[back], r1[back], t), mul(lengthways, -0.009 + shift)), mul(out, 0.002));
  b.line([along(0.02, 0), along(0.27, 0.003), along(0.55, -0.002), along(0.8, 0.002), along(0.985, 0)], [0.013, 0.017, 0.011, 0.015], paint.ink, out, 0.005);
  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    const nrm = norm(cross(sub(r1[j], r1[i]), [0, 1, 0]));
    const drop: V3 = [0, -0.008 - 0.003 * (i % 2), 0];
    b.line([add(r1[i], drop), add(mix(r1[i], r1[j], 0.5), [0, drop[1] + 0.002, 0]), add(r1[j], drop)], [0.009 + 0.003 * (i % 2), 0.012], paint.ink, nrm, 0.005);
  }
}

// ------------------------------------------------------------------ doors
export interface DoorSpec {
  wall: L.Wall;
  /** Leaf from s0 to s1 metres along the wall foot, h metres tall. */
  s0: number;
  s1: number;
  h: number;
  /** Rows of sunk panels: heights on the leaf and how many panels side by side. */
  rows: Array<{ t0: number; t1: number; cols: number }>;
  /** Vertex tint of the painted wood (multiplies the neutral brush tile). */
  tint: V3;
  /** Knob position across the leaf, 0 at s0. */
  knob: number;
  /** Painted strip for the casing, strips for the dark drawn lines, strip for the knob. */
  casing: Rect;
  lines: Rect[];
  knobPaint: Rect;
  seed: number;
}

/**
 * A framed and panelled door standing 3 cm off its wall: stiles and rails with
 * the brushwork running along each member, sunk panels with chamfered edges,
 * a casing in the canvas's own jamb paint, hand-drawn dark lines of uneven
 * weight round every panel, and a knob on a plate.
 */
export function panelDoor(wood: Builder, ink: Builder, d: DoorSpec): void {
  const w = d.wall;
  const FACE = 0.034;
  const SUNK = 0.013;
  const CHAMFER = 0.024;
  const STILE = 0.125;
  const MUNTIN = 0.085;
  const c = (s: number, t: number, o: number): V3 => L.onWall(w, s, t, o);
  const st = (p: V3): [number, number] => {
    const r = sub(p, w.a);
    return [dot(r, w.along), dot(r, w.up)];
  };
  const upright: UVFn = (p) => {
    const [s, t] = st(p);
    return [s / 1.4 + d.seed * 0.37, t / 2.8 + d.seed * 0.21];
  };
  const level: UVFn = (p) => {
    const [s, t] = st(p);
    return [t / 1.4 + d.seed * 0.13, s / 2.8 + d.seed * 0.29];
  };
  const shade = (k: number) => (p: V3): V3 => mul(d.tint, k * (0.96 + 0.05 * Math.min(1, p[1] / 2)));
  const slab = (sa: number, sb: number, ta: number, tb: number, o: number, uv: UVFn, k: number): void => {
    if (sb - sa < 1e-4 || tb - ta < 1e-4) return;
    wood.patch(c(sa, ta, o), c(sb, ta, o), c(sb, tb, o), c(sa, tb, o), 2, 2, uv, undefined, shade(k));
  };
  let tick = 0;
  const rnd = (): number => {
    tick += 1;
    const x = Math.sin(d.seed * 12.9898 + tick * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  /** One drawn line: never quite straight to the corner, never the same weight twice. */
  const stroke = (sa: number, ta: number, sb: number, tb: number, o: number, weight = 1): void => {
    const len = Math.hypot(sb - sa, tb - ta);
    const ds = (sb - sa) / len;
    const dt = (tb - ta) / len;
    const a0 = (rnd() - 0.35) * 0.045;
    const a1 = (rnd() - 0.35) * 0.045;
    const skew = (rnd() - 0.5) * 0.012;
    const wide = (0.011 + 0.013 * rnd()) * weight;
    const strip = d.lines[Math.floor(rnd() * d.lines.length) % d.lines.length];
    ink.bar(
      c(sa - ds * a0 - dt * skew, ta - dt * a0 + ds * skew, o), c(sb + ds * a1 + dt * skew, tb + dt * a1 - ds * skew, o),
      wide, 0.006, strip, w.plane.n,
    );
  };

  // leaf: stiles full height, rails between them, muntins between panels of a row
  const lo = 0.015;
  const a = d.s0 + 0.012;
  const z = d.s1 - 0.012;
  slab(a, a + STILE, lo, d.h, FACE, upright, 1.0);
  slab(z - STILE, z, lo, d.h, FACE, upright, 0.985);
  let below = lo;
  d.rows.forEach((row, i) => {
    slab(a + STILE, z - STILE, below, row.t0, FACE, level, i === 0 ? 0.95 : 1.02);
    below = row.t1;
    const span = z - a - 2 * STILE;
    const each = (span - MUNTIN * (row.cols - 1)) / row.cols;
    for (let k = 0; k < row.cols; k += 1) {
      const p0 = a + STILE + k * (each + MUNTIN);
      const p1 = p0 + each;
      if (k > 0) slab(p0 - MUNTIN, p0, row.t0, row.t1, FACE, upright, 1.01);
      const i0 = p0 + CHAMFER;
      const i1 = p1 - CHAMFER;
      const j0 = row.t0 + CHAMFER;
      const j1 = row.t1 - CHAMFER;
      // chamfers: lit from above, so the upper one is in shadow and the sill catches light
      const cham = (q: Array<[number, number, number]>, uv: UVFn, k2: number): void =>
        wood.patch(c(...q[0]), c(...q[1]), c(...q[2]), c(...q[3]), 1, 1, uv, undefined, shade(k2));
      cham([[p0, row.t0, FACE], [p1, row.t0, FACE], [i1, j0, SUNK], [i0, j0, SUNK]], level, 1.1);
      cham([[i0, j1, SUNK], [i1, j1, SUNK], [p1, row.t1, FACE], [p0, row.t1, FACE]], level, 0.74);
      cham([[p0, row.t0, FACE], [i0, j0, SUNK], [i0, j1, SUNK], [p0, row.t1, FACE]], upright, 0.84);
      cham([[i1, j0, SUNK], [p1, row.t0, FACE], [p1, row.t1, FACE], [i1, j1, SUNK]], upright, 0.92);
      slab(i0, i1, j0, j1, SUNK, upright, 0.93 + 0.03 * (k % 2));
      // drawn lines: the frame edge all round, a second lighter pass inside along two sides
      const o = FACE + 0.003;
      stroke(p0, row.t0, p1, row.t0, o);
      stroke(p1, row.t0, p1, row.t1, o);
      stroke(p1, row.t1, p0, row.t1, o, 1.15);
      stroke(p0, row.t1, p0, row.t0, o);
      stroke(i0 + 0.012, j0 + 0.01, i0 + 0.012, j1 - 0.03, SUNK + 0.003, 0.7);
      stroke(i0 + 0.02, j0 + 0.012, i1 - 0.04, j0 + 0.012, SUNK + 0.003, 0.7);
    }
  });
  slab(a + STILE, z - STILE, below, d.h, FACE, level, 0.98);
  // the leaf's own thickness, so it reads as a board from the side
  for (const [s, dir] of [[a, -1], [z, 1]] as Array<[number, number]>) {
    wood.patch(c(s, lo, 0), c(s, lo, FACE), c(s, d.h, FACE), c(s, d.h, 0), 1, 2, upright, undefined, shade(dir < 0 ? 0.8 : 0.86));
  }

  // casing in the painted jamb, and the dark line the painter runs down the gap
  const out = 0.02;
  ink.bar(c(d.s0 - 0.03, 0, out), c(d.s0 - 0.03, d.h + 0.05, out), 0.085, 0.05, d.casing, w.plane.n);
  ink.bar(c(d.s1 + 0.03, 0, out), c(d.s1 + 0.03, d.h + 0.05, out), 0.085, 0.05, d.casing, w.plane.n);
  ink.bar(c(d.s0 - 0.07, d.h + 0.05, out), c(d.s1 + 0.07, d.h + 0.05, out), 0.085, 0.05, d.casing, w.plane.n);
  stroke(a, lo + 0.02, a, d.h - 0.02, FACE + 0.003, 0.8);
  stroke(z, d.h - 0.02, z, lo + 0.02, FACE + 0.003, 0.8);

  // knob: plate, stem and a turned ball that stands 8 cm off the leaf
  const ks = d.s0 + (d.s1 - d.s0) * d.knob;
  const kt = 1.0;
  ink.bar(c(ks, kt - 0.075, FACE + 0.004), c(ks, kt + 0.075, FACE + 0.004), 0.04, 0.008, d.lines[0], w.plane.n);
  ink.bar(c(ks, kt, FACE), c(ks, kt, FACE + 0.055), 0.016, 0.016, d.knobPaint, [0, 1, 0]);
  const r = 0.03;
  const ball = add(c(ks, kt, FACE + 0.062), [0, -r, 0]);
  const mid: UVFn = (_p, u, v) => pxUV(d.knobPaint[0] + (d.knobPaint[2] - d.knobPaint[0]) * u, d.knobPaint[3] + (d.knobPaint[1] - d.knobPaint[3]) * v);
  ink.lathe(ball, [[0, 0], [0.62 * r, 0.22 * r], [0.95 * r, 0.7 * r], [r, r], [0.95 * r, 1.3 * r], [0.62 * r, 1.78 * r], [0, 2 * r]], 10, mid);
}

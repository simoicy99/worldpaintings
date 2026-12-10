/**
 * Room detail for The Bedroom: the made bed with its two raised pillows, and
 * the panelled doors.  Geometry only; build.ts decides where each piece goes.
 */
import { Builder, type Rect, type UV, type UVFn } from './geo';
import * as L from './layout';
import { add, cross, dot, mix, mul, norm, sub, type Px, type V3 } from './layout';

const pxUV = (x: number, y: number): UV => [x / L.CAL.W, 1 - y / L.CAL.H];
const fold = (t: number, a: number, c: number): number => {
  const l = c - a;
  let m = (t - a) % (2 * l);
  if (m < 0) m += 2 * l;
  return a + (m <= l ? m : 2 * l - m);
};
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

// ------------------------------------------------------------------ bed
/** Clean fields of the painted bedding (canvas pixels), clear of rail, post and outline. */
const RED: Rect = [912, 560, 994, 700];
const SHEET: Rect = [850, 484, 940, 522];
/** Where the turned-down sheet meets the red cover on the canvas: near the footboard post, and at the left edge. */
const TURN: [Px, Px] = [[990, 505], [884, 572]];
/** Pillow outlines traced just outside their painted contours (canvas pixels). */
const PILLOW_A: Px[] = [[852, 394], [900, 389], [950, 381], [976, 384], [990, 400], [997, 420], [997, 479], [935, 481], [860, 473], [846, 440]];
const PILLOW_B: Px[] = [[1003, 386], [1014, 376], [1060, 383], [1110, 380], [1141, 391], [1158, 411], [1163, 430], [1152, 478], [1032, 482], [1017, 440]];
/** The canvas rows of each pillow that the footboard does not cover; paint below is folded back above the line. */
const shownA = (p: Px): Px => [Math.min(p[0], 996), Math.min(p[1], 480)];
const shownB = (p: Px): Px => {
  const x = Math.max(p[0], 1004);
  const limit = x < 1050 ? 424 : 458 - ((x - 1050) / 110) * 36;
  return [x, p[1] <= limit ? p[1] : Math.max(380, 2 * limit - p[1])];
};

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
 * painted line; two pillows propped against the headboard, each a closed
 * cushion whose face keeps its own painted contour from the easel.
 */
export function makeBed(b: Builder, f: BedFrame): void {
  const lift = (p: V3, y: number): V3 => [p[0], y, p[2]];
  const rl0 = add(f.railL[0], mul(f.lengthways, 0.05));
  const rl1 = sub(f.railL[1], mul(f.lengthways, 0.045));
  const rr0 = add(f.railR[0], mul(f.lengthways, 0.05));
  const rr1 = sub(f.railR[1], mul(f.lengthways, 0.045));
  const tl0 = lift(rl0, f.top);
  const tl1 = lift(rl1, f.top);
  const tr0 = lift(rr0, f.top);
  const tr1 = lift(rr1, f.top);
  const SIDE = 0.13; // share of the patch that hangs over each rail
  const surf = (u: number, v: number): V3 => {
    const TL = mix(tl0, tl1, v);
    const TR = mix(tr0, tr1, v);
    const side = u < SIDE ? -1 : u > 1 - SIDE ? 1 : 0;
    if (side !== 0) {
      const k = side < 0 ? u / SIDE : (1 - u) / SIDE;
      const rail = side < 0 ? mix(rl0, rl1, v) : mix(rr0, rr1, v);
      const edge = side < 0 ? TL : TR;
      const drop = Math.min(1, Math.max(0, edge[1] - rail[1]) / 0.16);
      const round = Math.sin((Math.PI / 2) * k);
      const p = mix(rail, edge, round);
      return add(p, mul(f.across, side * 0.075 * drop * Math.sin(Math.PI * Math.pow(k, 0.8))));
    }
    const w = (u - SIDE) / (1 - 2 * SIDE);
    const p = mix(TL, TR, w);
    const ends = 0.55 + 0.45 * Math.pow(Math.sin(Math.PI * clamp01(0.04 + v * 0.92)), 0.4);
    const crown = 0.1 * Math.pow(Math.sin(Math.PI * w), 0.5) * ends;
    return [p[0], p[1] + crown + 0.012 * Math.sin(v * 19 + w * 4) * Math.sin(Math.PI * w), p[2]];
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
  const turn = (u: number): number => {
    const m = u > 0.5 ? 1 - u : u; // the same fold on the wall side
    const k = clamp01((m - u2) / Math.max(1e-3, u1 - u2));
    return Math.max(0.5, Math.min(0.86, v2 + (v1 - v2) * k * k * (3 - 2 * k)));
  };
  const band = (lo: (u: number) => number, hi: (u: number) => number, nv: number, r: Rect, spansU: number, spansV: number): void => {
    const tex: UVFn = (_p, u, v) => {
      const vv = lo(u) + (hi(u) - lo(u)) * v;
      return pxUV(fold(r[0] + u * spansU * (r[2] - r[0]), r[0], r[2]), fold(r[3] - vv * spansV * (r[3] - r[1]), r[1], r[3]));
    };
    b.patch(tl0, tr0, tr1, tl1, 22, nv, tex, (_p, u, v) => surf(u, lo(u) + (hi(u) - lo(u)) * v));
  };
  band(() => 0, turn, 14, RED, 3, 4);
  // the folded edge of the sheet stands a little proud of the cover
  band(turn, (u) => turn(u) + 0.035, 2, SHEET, 1, 2);
  band((u) => turn(u) + 0.035, () => 1, 6, SHEET, 1, 1);

  // pillows: bottom edge on the mattress a forearm in front of the headboard, top edge resting on it
  const baseL = add(sub(tl1, mul(f.lengthways, 0.36)), [0, 0.05, 0]);
  const baseR = add(sub(tr1, mul(f.lengthways, 0.36)), [0, 0.05, 0]);
  const rest = sub(f.headTop, mul(f.lengthways, 0.075));
  let n = norm(cross(sub(baseR, baseL), sub(rest, baseL)));
  if (dot(n, f.lengthways) > 0) n = mul(n, -1); // toward the foot of the bed
  const plane: L.Plane = { n, d: dot(n, baseL) };
  const cushion = (outline: Px[], shown: (p: Px) => Px): void => {
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const at = (q: Px, off: number): V3 => add(L.rayPlane(q, plane), mul(n, off));
    const paint = (q: Px): UV => {
      const s = shown(q);
      return pxUV(s[0], s[1]);
    };
    const count = outline.length;
    for (const [rings, depth] of [[[1, 0.86, 0.62, 0.3], 0.12], [[1, 0.8, 0.4], -0.055]] as Array<[number[], number]>) {
      const start: number[] = [];
      rings.forEach((r, i) => {
        const swell = Math.sqrt(1 - r * r) * (i === rings.length - 1 ? 0.97 : 1);
        start.push(-1);
        outline.forEach((o, j) => {
          const q: Px = [cx + (o[0] - cx) * r, cy + (o[1] - cy) * r];
          const id = b.vert(at(q, depth * swell), paint(q));
          if (j === 0) start[i] = id;
        });
      });
      const centre = b.vert(at([cx, cy], depth), paint([cx, cy]));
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
  cushion(PILLOW_A, shownA);
  cushion(PILLOW_B, shownB);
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

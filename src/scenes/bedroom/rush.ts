import { quadTex, rectTex, type Builder, type Rect } from './geo';
import type { V3 } from './layout';

type Pt = [number, number];

// Each lobe is painted from its own quad of the near chair's rush (canvas pixels), so no lobe repeats another.
// RIM[i] runs along the seat rim from corner i to corner j; INNER[i] = [inner end at j, inner end at i].
const RIM: [Pt, Pt][] = [
  [[63, 855], [216, 862]],
  [[238, 859], [251, 767]],
  [[224, 751], [90, 743]],
  [[68, 769], [58, 822]],
];
const INNER: [Pt, Pt][] = [
  [[166, 815], [139, 814]],
  [[166, 801], [168, 810]],
  [[140, 789], [162, 791]],
  [[134, 807], [131, 794]],
];
const KNOT_RECT: Rect = [143, 793, 161, 810]; // small knot where the four lobes meet
const SEAM_SAMPLE: Rect = [80, 858, 130, 866]; // dark ochre seam sample from the painting
const BUNDLES = 12; // thin rounded bundles across each lobe
const ACROSS = 6; // grid cells along each lobe edge
const KNOT = 0.28; // inner knot square, as a fraction of the seat radius
const SEAM_W = 0.00225; // half-width of each dark seam
const RIDGE_MAX = 0.0018; // strand crest height above the dish, in metres

/**
 * Woven rush seat on the four corners E and their centre `mid`.
 * Four triangular lobes meet at a slightly depressed knot; the lobes are quads
 * spanning corner to inner square, so the rim, seams and knot share vertices
 * exactly and nothing degenerates.  Each lobe carries bundles parallel to its
 * rail, and the dark ochre seams run corner to knot.
 */
export function rushWeave(b: Builder, E: V3[], mid: V3, _ink: Rect): void {
  // Each rim chord gets its outward normal and distance from the centre, so r = 1 exactly along all four
  // chords (a flat-edged outline) and r falls to 0 at the centre.
  const chord = E.map((e, k) => {
    const f = E[(k + 1) % 4];
    const dx = f[0] - e[0];
    const dz = f[2] - e[2];
    const l = Math.hypot(dx, dz) || 1;
    let nx = dz / l;
    let nz = -dx / l;
    let h = (e[0] - mid[0]) * nx + (e[2] - mid[2]) * nz;
    if (h < 0) {
      nx = -nx;
      nz = -nz;
      h = -h;
    }
    return { nx, nz, h: h || 1 };
  });
  const rOf = (q: V3): number => {
    let r = 0;
    for (const c of chord) r = Math.max(r, ((q[0] - mid[0]) * c.nx + (q[2] - mid[2]) * c.nz) / c.h);
    return Math.min(1, r);
  };
  // convex dish: 2.2 cm at the centre, flat on the rim, knot pressed in slightly
  const lift = (q: V3, extra = 0): V3 => {
    const r = rOf(q);
    const knot = Math.max(0, 1 - r / KNOT);
    return [q[0], q[1] + 0.022 * (1 - r * r) - 0.004 * knot + extra, q[2]];
  };
  const I = E.map((e) => [mid[0] + (e[0] - mid[0]) * KNOT, mid[1] + (e[1] - mid[1]) * KNOT, mid[2] + (e[2] - mid[2]) * KNOT] as V3);
  // bent bundles: a rounded crest every 1/12 of each lobe, bending across it; zero on the rim, seams and knot edge
  const bundles = (q: V3, u: number, v: number): V3 => {
    const bend = 0.45 * Math.sin(Math.PI * v) * Math.sin(Math.PI * 2 * u);
    const crest = Math.sqrt(Math.abs(Math.sin(Math.PI * BUNDLES * v + bend)));
    const ridge = crest * (0.75 + 0.25 * Math.sin(Math.PI * 3 * u));
    const edge = Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
    return lift(q, RIDGE_MAX * ridge * edge);
  };

  for (let i = 0; i < 4; i += 1) {
    const j = (i + 1) % 4;
    // quad order matches the patch: rim i, rim j (v = 0), inner j, inner i (v = 1)
    const tex = quadTex([RIM[i][0], RIM[i][1], INNER[i][0], INNER[i][1]]);
    b.patch(E[i], E[j], I[j], I[i], ACROSS, BUNDLES * 2, tex, bundles);
  }
  b.patch(I[0], I[1], I[2], I[3], 4, 4, rectTex(KNOT_RECT), (q) => lift(q));
  // dark ochre seams, corner to knot: a thin line just proud of the weave, lifted to nothing at the rim,
  // with a faint broken variation along its length
  for (let k = 0; k < 4; k += 1) {
    const d: V3 = [I[k][0] - E[k][0], 0, I[k][2] - E[k][2]];
    const l = Math.hypot(d[0], d[2]) || 1;
    const n: V3 = [(-d[2] / l) * SEAM_W, 0, (d[0] / l) * SEAM_W];
    const a: V3 = [E[k][0] - n[0], E[k][1], E[k][2] - n[2]];
    const c: V3 = [E[k][0] + n[0], E[k][1], E[k][2] + n[2]];
    const bq: V3 = [I[k][0] + n[0], I[k][1], I[k][2] + n[2]];
    const dq: V3 = [I[k][0] - n[0], I[k][1], I[k][2] - n[2]];
    const broken = (v: number): number => 0.7 + 0.3 * Math.sqrt(Math.abs(Math.sin(Math.PI * 5 * v + 1.7 * k)));
    b.patch(a, c, bq, dq, 1, 6, rectTex(SEAM_SAMPLE), (q, _u, v) => lift(q, 0.002 * (1 - rOf(q)) * broken(v)));
  }
}

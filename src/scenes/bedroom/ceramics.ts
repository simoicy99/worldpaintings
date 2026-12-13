/**
 * The washstand's toilet things as thrown and blown vessels: a foot, a wall of
 * real thickness with a rounded lip, a shaded well inside, and on the pitcher a
 * pouring lip and a strap handle.  Geometry only; build.ts says where each
 * stands and which patch of the canvas it is painted with.
 *
 * Paint: every vertex keeps the canvas row it projects to from the easel, so
 * the painted rim ellipses and openings stay where Van Gogh put them.  Across,
 * the patch is carried a little way round the body instead of being projected
 * flat, so the flanks seen from beside the table hold brushwork, not a smear.
 * The far half mirrors the near half.  Needs a vertex-coloured Builder.
 */
import { Builder, type Rect, type UV } from './geo';
import * as L from './layout';
import { add, mul, type V3 } from './layout';

export interface PotSpec {
  /** Centre of the foot on the tabletop and metres per canvas pixel across. */
  base: V3;
  k: number;
  /**
   * One canvas pixel of height, in metres.  Not quite plumb: like every piece in this room the vessel is
   * calibrated to stand upright on the canvas, which under the painter's downward look is a slight lean.
   * Rims and foot stay level.
   */
  axis: V3;
  /** Outer wall from the centre of the foot to the lip, canvas pixels [radius, height]. */
  profile: Array<[number, number]>;
  /** The vessel's own paint on the canvas; anything outside folds back into it. */
  valid: Rect;
  /** Open vessel: wall thickness and the height of the floor inside, canvas pixels. */
  well?: { wall: number; floor: number };
  /** Pouring lip toward the painter's right: reach and lift in pixels, half-width in radians. */
  spout?: { reach: number; lift: number; spread: number };
  /** Strap handle in the plane to the painter's left: [out from the axis, height] pixels, band width and thickness. */
  handle?: { path: Array<[number, number]>; wide: number; thick: number; valid: Rect };
  /** Vertex tints: the lip, and the bottom of the well. */
  lip?: V3;
  shade?: V3;
  seg?: number;
}

const pxUV = (x: number, y: number): UV => [x / L.CAL.W, 1 - y / L.CAL.H];
const fold = (t: number, a: number, b: number): number => {
  const l = b - a;
  let m = (t - a) % (2 * l);
  if (m < 0) m += 2 * l;
  return a + (m <= l ? m : 2 * l - m);
};
const smooth = (t: number): number => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
const tone = (c: V3, t: number): V3 => [1 + (c[0] - 1) * t, 1 + (c[1] - 1) * t, 1 + (c[2] - 1) * t];
/** Delft ink band and the broken lilac window reflection, as vertex tints. */
const DELFT: V3 = [0.34, 0.42, 0.72];
const LILAC: V3 = [1.74, 1.73, 1.65];
/** Canvas rectangles of each vessel's own body, keyed by the vessel's s.valid[0]; anything else keeps s.valid. */
const BODY: Record<number, Rect> = {
  279: [300, 393, 323, 432],
  364: [385, 404, 418, 442],
  301: [310, 472, 329, 490],
  336: [375, 471, 427, 484],
};
const scale = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

/** Catmull-Rom through the points, `n` steps a span; the first span (the flat foot) stays straight. */
function rounded(pts: Array<[number, number]>, n: number): Array<[number, number]> {
  const out: Array<[number, number]> = [pts[0], pts[1]];
  for (let i = 1; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(1, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 1; s <= n; s += 1) {
      const t = s / n;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push([Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/** How far the patch is carried round the body: 1 is a flat projection, 0 an even wrap. */
const FLAT = 0.55;

export function vessel(b: Builder, s: PotSpec): void {
  const seg = s.seg ?? 24;
  const len = Math.hypot(s.base[0], s.base[2]) || 1;
  const toward: V3 = [-s.base[0] / len, 0, -s.base[2] / len]; // level, to the easel
  const right: V3 = [toward[2], 0, -toward[0]]; // the painter's right
  const lipTint = s.lip ?? [0.9, 0.93, 1.0];
  const shade = s.shade ?? [0.36, 0.42, 0.62];
  const body: Rect = BODY[s.valid[0]] ?? s.valid;
  const strong = s.valid[0] === 279 || s.valid[0] === 364; // green vase and pitcher carry the broken reflection
  const bcx = (body[0] + body[2]) / 2;
  const bcy = (body[1] + body[3]) / 2;
  const bw = body[2] - body[0];
  const bh = body[3] - body[1];

  const centre = (h: number): V3 => add(s.base, mul(s.axis, h));
  const paint = (p: V3, valid: Rect): UV => {
    const c = centre((p[1] - s.base[1]) / s.axis[1]);
    const rel: V3 = [p[0] - c[0], 0, p[2] - c[2]];
    const a = rel[0] * toward[0] + rel[2] * toward[2];
    const side = rel[0] * right[0] + rel[2] * right[2];
    const r = Math.hypot(a, side);
    let x = L.project(p)[0];
    if (r > 1e-6) {
      const th = Math.atan2(side, Math.abs(a));
      const round = r * (FLAT * Math.sin(th) + (1 - FLAT) * (th / (Math.PI / 2)));
      x = L.project(add(add(c, mul(right, round)), mul(toward, a)))[0];
    }
    return pxUV(fold(x, valid[0], valid[2]), fold(L.project(p)[1], valid[1], valid[3]));
  };

  const prof = rounded(s.profile, 2);
  const top = prof[prof.length - 1];
  const height = top[1];
  const maxR = Math.max(...prof.map((q) => q[0]));
  const narrow = height > 2.6 * maxR; // tall vessels and narrow bottles carry the window reflection
  // per-vertex: a faint wheel-thrown wobble, and a broken lilac glint on the window side
  const sheen = (c: V3, h: number, i: number): V3 => {
    const a = (i / seg) * Math.PI * 2;
    const wobble = 1 + 0.03 * Math.sin(a * 3 + h * 0.9);
    const mouth = strong ? 0.6 + 0.4 * smooth((h / height - 0.5) / 0.5) : 1;
    const g =
      narrow || strong
        ? Math.pow(Math.max(0, Math.cos(a - 1.1)), 10) * (0.55 + 0.45 * Math.sin(a * 7 + h * 2.3)) * (strong ? 0.9 : 0.4) * mouth
        : 0;
    return [
      c[0] * wobble * (1 - g) + LILAC[0] * g,
      c[1] * wobble * (1 - g) + LILAC[1] * g,
      c[2] * wobble * (1 - g) + LILAC[2] * g,
    ];
  };
  // the pouring lip: the rim drawn out and up on one side, fading down the neck
  const at = (r: number, h: number, i: number): V3 => {
    const ang = (i / seg) * Math.PI * 2;
    let rr = r;
    let hh = h;
    if (s.spout && r > 0) {
      const near = Math.max(0, Math.cos(ang - Math.PI * 0.56));
      const up = smooth((h / height - 0.72) / 0.28);
      const pull = Math.pow(near, 1 / Math.max(0.05, s.spout.spread)) * up;
      rr += s.spout.reach * pull;
      hh += s.spout.lift * pull;
    }
    return add(centre(hh), add(mul(toward, Math.cos(ang) * rr * s.k), mul(right, Math.sin(ang) * rr * s.k)));
  };

  // rings from the foot up the outside, over the lip and down the well
  const rings: Array<{ r: number; h: number; c: V3 }> = [];
  for (let j = 1; j < prof.length; j += 1) {
    const foot = 1 - smooth(prof[j][1] / (0.18 * height)); // dusk where it meets the table, anchoring the foot
    // open vessels rebuild the last 2.5px below the mouth explicitly, so the profile's own lip rings are dropped
    if (s.well && prof[j][1] >= height - 2.5) continue;
    // thin Delft ink band just below the mouth, carried round the spout too
    const isBand = prof[j][1] > height - 2.2 && prof[j][1] < height - 0.6;
    rings.push({ r: prof[j][0], h: prof[j][1], c: isBand ? DELFT : tone([0.8, 0.8, 0.86], foot * 0.9) });
  }
  let inner: { h: number; c: V3 } | null = null;
  let innerStart = rings.length;
  if (s.well) {
    const w = s.well;
    // support ring, dark Delft band, then a light glinting ridge at the mouth: monotone in h up to the lip
    rings.push({ r: top[0] - 0.9, h: height - 2.5, c: tone([0.8, 0.8, 0.86], 0.9) });
    rings.push({ r: top[0] - 0.25, h: height - 1.4, c: DELFT });
    rings.push({ r: top[0], h: height, c: [1.5, 1.45, 1.32] });
    innerStart = rings.length;
    rings.push({ r: top[0] - w.wall * 0.5, h: height + w.wall * 0.3, c: lipTint });
    // the painter sees only the first few pixels down the far wall; below that the well falls into deep shade,
    // darkest against the foot where the contact is thickest
    const depth = (h: number): V3 => {
      const dark = 0.4 + 0.6 * smooth((h - w.floor) / (height - w.floor));
      return scale(tone(shade, smooth(((height - h) / (height - w.floor) - 0.05) / 0.5)), dark);
    };
    let last = top[0] - w.wall;
    for (let j = prof.length - 1; j >= 1 && prof[j][1] > w.floor; j -= 1) {
      last = Math.max(0.5, prof[j][0] - w.wall);
      rings.push({ r: last, h: prof[j][1], c: j === prof.length - 1 ? tone(lipTint, 0.7) : depth(prof[j][1]) });
    }
    rings.push({ r: last * 0.86, h: w.floor, c: scale(tone(shade, 0.92), 0.45) });
    inner = { h: w.floor, c: scale(shade, 0.5) };
  }
  // inner rings lie on a flat disk in the canvas, centred on the body, so the well never reads the outer paint
  const disk = (r: number, i: number): UV => {
    const a = (i / seg) * Math.PI * 2;
    const f = (r / maxR) * 0.42;
    return pxUV(bcx + Math.cos(a) * f * bw, bcy + Math.sin(a) * f * bh);
  };

  const id: number[][] = rings.map((ring, j) => {
    const row: number[] = [];
    for (let i = 0; i < seg; i += 1) {
      const p = at(ring.r, ring.h, i);
      const uv = j >= innerStart && s.well ? disk(ring.r, i) : paint(p, body);
      row.push(b.vert(p, uv, sheen(ring.c, ring.h, i)));
    }
    return row;
  });
  for (let j = 0; j < rings.length - 1; j += 1) {
    for (let i = 0; i < seg; i += 1) {
      const n = (i + 1) % seg;
      b.tri(id[j][i], id[j][n], id[j + 1][i]);
      b.tri(id[j][n], id[j + 1][n], id[j + 1][i]);
    }
  }
  // underside, and the floor of the well or the closed top
  const under = centre(0);
  const u0 = b.vert(under, paint(under, body), [0.7, 0.7, 0.76]);
  for (let i = 0; i < seg; i += 1) b.tri(u0, id[0][(i + 1) % seg], id[0][i]);
  const endH = inner ? inner.h : height;
  const endP = centre(endH);
  const endUV: UV = inner ? pxUV(bcx, bcy) : paint(endP, body);
  const e0 = b.vert(endP, endUV, inner ? inner.c : rings[rings.length - 1].c);
  const lastRow = id[id.length - 1];
  for (let i = 0; i < seg; i += 1) b.tri(e0, lastRow[i], lastRow[(i + 1) % seg]);

  if (s.handle) {
    const hd = s.handle;
    const path = rounded([hd.path[0], ...hd.path], 4).slice(1);
    const out = mul(right, -1);
    const across: V3 = [toward[0], 0, toward[2]]; // the band's width runs toward the easel
    const pt = (q: [number, number]): V3 => add(centre(q[1]), mul(out, q[0] * s.k));
    const N = 8;
    const rows: number[][] = [];
    path.forEach((q, j) => {
      const a = path[Math.max(0, j - 1)];
      const c = path[Math.min(path.length - 1, j + 1)];
      // tangent and normal of the strap within its own plane
      let tx = (c[0] - a[0]) * s.k;
      let ty = (c[1] - a[1]) * s.axis[1];
      const tl = Math.hypot(tx, ty) || 1;
      tx /= tl;
      ty /= tl;
      const nrm: V3 = [out[0] * ty, -tx, out[2] * ty];
      const o = pt(q);
      const row: number[] = [];
      for (let i = 0; i < N; i += 1) {
        const ang = (i / N) * Math.PI * 2;
        const p = add(add(o, mul(across, Math.cos(ang) * hd.wide * 0.5 * s.k)), mul(nrm, Math.sin(ang) * hd.thick * 0.5 * s.k));
        // the inside of the loop sits in its own shadow
        row.push(b.vert(p, paint(p, hd.valid), tone([0.74, 0.78, 0.9], 0.5 - 0.5 * Math.sin(ang))));
      }
      rows.push(row);
    });
    for (let j = 0; j < rows.length - 1; j += 1) {
      for (let i = 0; i < N; i += 1) {
        const n = (i + 1) % N;
        b.tri(rows[j][i], rows[j][n], rows[j + 1][i]);
        b.tri(rows[j][n], rows[j + 1][n], rows[j + 1][i]);
      }
    }
  }
}

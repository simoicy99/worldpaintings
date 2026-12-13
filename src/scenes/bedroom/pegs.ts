import { Builder, rectTex, type Rect } from './geo';
import { mix, type V3 } from './layout';

/** Clean canvas texels for the hung cloth and straw. Nothing is painted new. */
export const CLOTH = {
  teal: [750, 347, 793, 429] as Rect,
  navy: [854, 308, 886, 339] as Rect,
  ink: [905, 292, 917, 335] as Rect,
  straw: [1018, 525, 1040, 715] as Rect,
};

/** A hanging point in metres: `at` on the wall, `ax` across it, `up` up it, `n` out from it. */
export interface Frame { at: V3; ax: V3; up: V3; n: V3 }

export interface Garment {
  len: number; wTop: number; wFull: number; wHem: number;
  z: number; fold: number; sleeve: number; collar: number; hem: number;
}

/** Work shirt: gathered at the hook, dropped shoulders, long sleeves, a heavy rounded hem. */
export const SHIRT: Garment = { len: 0.72, wTop: 0.11, wFull: 0.26, wHem: 0.22, z: 0.035, fold: 0.012, sleeve: 0.035, collar: 0, hem: 0.05 };
/** Dark jacket: folded back collar stands forward at the top, split placket, shorter skirt. */
export const JACKET: Garment = { len: 0.53, wTop: 0.2, wFull: 0.3, wHem: 0.27, z: 0.02, fold: 0.012, sleeve: 0.02, collar: 0.025, hem: 0.08 };

// vertex-colour multipliers on the painted cloth texture
const TEAL: V3 = [0.97, 1.13, 1.12];
const NAVY: V3 = [0.77, 0.86, 1.14];
const OCHRE: V3 = [1.33, 1.18, 0.86];
/** Half thickness of a cloth slab, in metres. */
const SLAB = 0.011;

export const frame = (at: V3, along: V3, up: V3, n: V3): Frame => ({ at, ax: unit(along), up: unit(up), n: unit(n) });

const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
};

const place = (f: Frame, x: number, y: number, z: number): V3 => [
  f.at[0] + f.ax[0] * x + f.up[0] * y + f.n[0] * z,
  f.at[1] + f.ax[1] * x + f.up[1] * y + f.n[1] * z,
  f.at[2] + f.ax[2] * x + f.up[2] * y + f.n[2] * z,
];

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const smooth = (x: number): number => {
  const s = clamp(x, 0, 1);
  return s * s * (3 - 2 * s);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * A closed, slabbed cloth hanging from its hook: front and back sheets, with a rim
 * around the sides, hem and top. `k` runs -1..1 across, `t` from the hook (0) to the hem (1),
 * `s` through the slab (-1 back, +1 front).
 */
export function garment(b: Builder, f: Frame, rect: Rect, g: Garment): void {
  const NK = 20;
  const NT = 28;
  const base: V3 = rect === CLOTH.navy ? NAVY : TEAL;
  const back: Rect = [rect[0] + (rect[2] - rect[0]) / 2, rect[1], rect[2], rect[3]];
  const wTop = 0.05; // the body is pinched to 5cm at the peg
  const width = (t: number): number =>
    wTop + (g.wFull - wTop) * smooth(t / 0.3) - (g.wFull - g.wHem) * smooth((t - 0.3) / 0.7);
  // sleeve drop: strongest near the shoulder, tapering to a cuff at t = 0.6
  const drop = (t: number): number => (t < 0.6 ? Math.sin((Math.PI * t) / 0.6) : 0);
  // sweeping folds: troughs and ridges share this one curve
  const fold = (k: number, t: number): number =>
    g.fold * (0.25 + 0.75 * t) * (Math.sin(6.5 * k + 4 * t) + 0.45 * Math.sin(13 * k - 3 * t + 1));
  // the placket split opens down the centre of the jacket
  const gapAt = (k: number, t: number): number =>
    g.collar > 0 ? Math.exp(-((k / 0.035) ** 2)) * smooth(t / 0.2) : 0;
  const pt = (k: number, t: number, s: number): V3 => {
    const lenK = g.len * (1 - 0.5 * g.hem * k * k); // heavy rounded hem: full at the centre, shorter at the sides
    const side = k < 0 ? 1 : 0.8; // the left sleeve hangs a little longer
    const gather = 0.8 + 0.2 * smooth(t / 0.25); // light gather toward the peg
    const x = (k * width(t) * gather) / 2 + k * k * k * g.sleeve * drop(t) * side;
    const loop = Math.max(0, 1 - t / 0.12) * 0.02 * Math.exp(-((k / 0.2) ** 2)); // collar loop seated on the hook
    const y = -t * lenK + loop;
    const h = SLAB * (0.7 + 0.3 * (1 - k * k)) * (1 - 0.3 * t);
    const z = g.z + fold(k, t) + g.collar * Math.max(0, 1 - t / 0.18) - 0.01 * gapAt(k, t) + s * h;
    return place(f, x, y, z);
  };
  // colour from the same fold curve: darker troughs, lighter ridges, sparse ochre lit strokes
  const paint = (k: number, t: number, lit = 1): V3 => {
    const crest = Math.sin(6.5 * k + 4 * t);
    const sh = clamp(0.8 + 0.2 * crest + 0.1 * Math.sin(13 * k - 3 * t + 1) + 0.05 * Math.sin(29 * k + 17 * t), 0.42, 1.12);
    const ochre = smooth((crest - 0.95) / 0.05) * (1 - smooth((t - 0.85) / 0.1));
    const dark = 1 - 0.6 * gapAt(k, t);
    const m = (i: 0 | 1 | 2): number => (base[i] * (1 - ochre) + OCHRE[i] * ochre) * sh * dark * lit;
    return [m(0), m(1), m(2)];
  };
  const rimUV = (_p: V3, _u: number, _v: number) => rectTex(rect)(_p, 0.5, 0.5);
  const c = place(f, 0, 0, 0);
  // front sheet, back sheet (reversed winding, its own half of the canvas, so nothing mirrors)
  b.patch(c, c, c, c, NK, NT, (p, u, v) => rectTex(rect)(p, u, 1 - v), (_p, u, v) => pt(2 * u - 1, v, 1), (_p, u, v) => paint(2 * u - 1, v));
  b.patch(c, c, c, c, NK, NT, (p, u, v) => rectTex(back)(p, 1 - u, 1 - v), (_p, u, v) => pt(1 - 2 * u, v, -1), (_p, u, v) => paint(1 - 2 * u, v, 0.85));
  // rim: sides, hem and hook edge close the slab
  b.patch(c, c, c, c, 6, NT, rimUV, (_p, u, v) => pt(-1, v, 2 * u - 1), (_p, u, v) => paint(-1, v, 0.7));
  b.patch(c, c, c, c, 6, NT, rimUV, (_p, u, v) => pt(1, v, 2 * u - 1), (_p, u, v) => paint(1, v, 0.7));
  b.patch(c, c, c, c, NK, 6, rimUV, (_p, u, v) => pt(2 * u - 1, 1, 2 * v - 1), (_p, u, v) => paint(2 * u - 1, 1, 0.7));
  b.patch(c, c, c, c, NK, 6, rimUV, (_p, u, v) => pt(2 * u - 1, 0, 2 * v - 1), (_p, u, v) => paint(2 * u - 1, 0, 0.7));

  // swept tubular sleeve: 12 round the tube, 15 rings down it. It starts inside the body at |k| = .65, t = .18
  // and hangs with gravity to a turned cuff. sg = -1 left, +1 right; `front` drapes the left sleeve over the body.
  type Ring = { c: V3; T: V3; N: V3; B: V3 };
  const tubeSleeve = (sg: number, front: boolean): void => {
    const tEnd = front ? 0.82 : 0.72;
    const lenS = g.len * (1 - 0.5 * g.hem * 0.4225); // hem length at |k| = .65
    const yS = -0.092 * lenS; // the tube starts embedded in the body at t = .092
    const yE = -tEnd * lenS;
    const xE = front ? 0.125 : 0.13;
    const zF = g.z + (front ? 0.044 : 0.024); // front of the torso the sleeve rises to
    const zE = g.z + (front ? 0.02 : 0.012);
    const RS = 0.0325; // about 65mm thick at the shoulder
    const NA = 12;
    const NR = 15;
    const centre = (tau: number): V3 => {
      const s = smooth(tau);
      const rise = smooth(tau / 0.26);
      const elbow = 0.02 * Math.sin(Math.PI * clamp(tau / 0.6, 0, 1)); // sweeps outward toward the elbow
      const crumple = 0.004 * Math.sin(7 * Math.PI * tau) * Math.sin(Math.PI * tau);
      const x = lerp(0.032, xE, s) + elbow * (1 - s) + 0.005 * Math.sin(2.5 * Math.PI * tau) * Math.sin(Math.PI * tau) + crumple;
      const y = lerp(yS, yE, tau) - 0.01 * Math.sin(Math.PI * tau); // shoulder drop
      const z = g.z + (zF - g.z) * rise + (zE - zF) * s + 0.004 * Math.sin(1.5 * Math.PI * tau);
      return [sg * x, y, z];
    };
    // starts as a tiny point in the body, grows to full shoulder thickness by tau = .18,
    // then tapers toward the cuff, with a turned ring just above the opening
    const radius = (tau: number): number =>
      RS * (1 - 0.22 * tau) * lerp(0.1, 1, smooth(tau / 0.18)) * (1 + 0.22 * Math.exp(-(((tau - 0.95) / 0.035) ** 2)));
    // stable frame: the sleeve's own tangent, with the wall-normal z as the reference so nothing twists
    const ringAt = (tau: number): Ring => {
      const a = centre(clamp(tau - 0.01, 0, 1));
      const d = centre(clamp(tau + 0.01, 0, 1));
      const T = unit([d[0] - a[0], d[1] - a[1], d[2] - a[2]]);
      const w = T[2];
      const N = unit([-w * T[0], -w * T[1], 1 - w * T[2]]);
      const B: V3 = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
      return { c: centre(tau), T, N, B };
    };
    // angular harmonics give the creases; the wall frame places each point
    const surf = (tau: number, th: number): V3 => {
      const fr = ringAt(tau);
      const r = radius(tau) * (1 + 0.05 * Math.sin(3 * th + 4 * tau) + 0.03 * Math.sin(5 * th - 2 * tau));
      const cs = Math.cos(th) * r;
      const sn = Math.sin(th) * r;
      return place(f, fr.c[0] + fr.N[0] * cs + fr.B[0] * sn, fr.c[1] + fr.N[1] * cs + fr.B[1] * sn, fr.c[2] + fr.N[2] * cs + fr.B[2] * sn);
    };
    // multiplier around 1: shadows fall to .3 in the deep creases, ridges catch 1.45 highlights
    const tint = (th: number, tau: number): V3 => {
      const light = 0.5 + 0.5 * Math.cos(th - 0.9 + 0.3 * Math.sin(6 * tau));
      const crease = Math.sin(3 * th + 4 * tau) + 0.4 * Math.sin(5 * th - 2 * tau);
      const ridge = smooth((crease - 0.9) / 0.2);
      const shadow = smooth((0.4 - light) / 0.4);
      // three shadowed compression rings sit near the cuff
      const band = (c: number): number => Math.exp(-(((tau - c) / 0.014) ** 2));
      const ring = Math.max(band(0.8), band(0.865), band(0.93));
      const m = (1 - 0.7 * shadow) * lerp(1, 1.45, ridge) * (1 - 0.4 * ring);
      return [m, m, m];
    };
    const c0 = place(f, 0, 0, 0);
    b.patch(c0, c0, c0, c0, NA, NR, (p, u, v) => rectTex(rect)(p, u, v), (_p, u, v) => surf(v, 2 * Math.PI * u), (_p, u, v) => tint(2 * Math.PI * u, v));
    // recessed dark oval closure, sitting inside the cuff opening
    // its edge is the same harmonic ring as surf(1, th), so the cap closes the tube with no gap
    const end = ringAt(1);
    const rimR = (th: number): number => radius(1) * (1 + 0.05 * Math.sin(3 * th + 4) + 0.03 * Math.sin(5 * th - 2));
    b.patch(c0, c0, c0, c0, NA, 2, rectTex(CLOTH.ink), (_p, u, v) => {
      const th = 2 * Math.PI * u;
      const ax = lerp(-0.004, 0, v);
      const cs = Math.cos(th) * rimR(th) * v;
      const sn = Math.sin(th) * rimR(th) * v;
      const q = [0, 1, 2].map((i) => end.c[i] + end.T[i] * ax + end.N[i] * cs + end.B[i] * sn);
      return place(f, q[0], q[1], q[2]);
    }, () => [0.3, 0.3, 0.3]);
  };
  tubeSleeve(-1, true);
  tubeSleeve(1, false);

  // folded lapels: two small raised flaps in the contrasting blue, the right one lower, seated on the front sheet
  const raise = (q: V3, d: number): V3 => [q[0] + f.n[0] * d, q[1] + f.n[1] * d, q[2] + f.n[2] * d];
  const alt: Rect = rect === CLOTH.navy ? CLOTH.teal : CLOTH.navy;
  // k runs from the outer edge (u = 0, meets the cloth) to the folded inner edge (u = 1, lifted)
  const flap = (k0: number, k1: number, tb: number, lift: number, tilt: number): void => {
    b.patch(c, c, c, c, 8, 6, rectTex(alt), (_p, u, v) => {
      const q = pt(lerp(k0, k1, u), tb * v + tilt * Math.sin(Math.PI * u) * v, 1);
      return raise(q, lift * smooth(u) * (1 - 0.4 * v));
    }, (_p, u, v) => {
      const m = 0.9 + 0.55 * smooth((u - 0.6) / 0.25) * (1 - v);
      return [m, m, m];
    });
  };
  // lit stitched edge along the folded inner edge
  const stitch = (kEdge: number, dk: number, tb: number, lift: number): void => {
    b.patch(c, c, c, c, 1, 10, rectTex(alt), (_p, u, v) => raise(pt(kEdge + dk * u, tb * 0.9 * v, 1), lift), () => [1.45, 1.45, 1.45]);
  };
  flap(-0.42, -0.03, 0.13, 0.008, 0.015);
  flap(0.36, 0.03, 0.17, 0.011, -0.02);
  stitch(-0.03, -0.006, 0.13, 0.011);
  stitch(0.03, 0.006, 0.17, 0.014);
  // dark slit between the lapels
  b.patch(c, c, c, c, 2, 8, rectTex(CLOTH.ink), (_p, u, v) => raise(pt(0.03 * (2 * u - 1), 0.02 + 0.2 * v, 1), 0.003), () => [0.3, 0.3, 0.3]);
}

/**
 * A straw hat hung by its crown apex: a rounded closed crown, a dark band fixed on its surface,
 * and a thin oval brim that is pitched toward the viewer and slanted in the wall plane.
 */
export function hat(b: Builder, f: Frame): void {
  const R = 0.145;  // brim radius across
  const RZ = 0.11;  // brim radius in depth
  const H = 0.085;  // crown height
  const RC = 0.07;  // crown base radius
  const T = 0.003;  // half thickness of the brim
  const OVER = 0.003; // the brim's inner edge runs 3mm under the crown, so the seam closes
  const SLANT = -0.24;
  const PITCH = -0.68; // negative pitch turns the crown toward the viewer, so the straw reads as a hat, not a disc
  const ZSHIFT = 0.075; // pushes the hat out from the wall so the rear of the brim clears it (peg is 10cm out)
  const cp = Math.cos(PITCH);
  const sp = Math.sin(PITCH);
  const cs = Math.cos(SLANT);
  const ss = Math.sin(SLANT);
  // hat space: apex at the origin, y up, x across, z out from the wall
  const at = (p: V3): V3 => {
    const y1 = p[1] * cp + p[2] * sp; // pitch: lower parts swing toward the viewer
    const z1 = -p[1] * sp + p[2] * cp + ZSHIFT;
    const x2 = p[0] * cs - y1 * ss;
    const y2 = p[0] * ss + y1 * cs;
    return place(f, x2, y2, z1);
  };
  const crown = (th: number, v: number, grow = 1): V3 => {
    const phi = (v * Math.PI) / 2;
    // the harmonic fades to nothing at v = 1, so the rim sits at exactly RC
    const r = RC * grow * Math.sin(phi) * (1 + 0.04 * Math.sin(3 * th) * (1 - Math.sin(phi)));
    return [r * Math.cos(th), -H * (1 - Math.cos(phi)), r * Math.sin(th)];
  };
  // brim: v = 0 at the crown base, v = 1 at the oval edge; side = +1 top face, -1 underside
  const brim = (th: number, v: number, side: number): V3 => {
    const x = lerp((RC - OVER) * Math.cos(th), R * Math.cos(th), v);
    const z = lerp((RC - OVER) * Math.sin(th), RZ * Math.sin(th) * (1 + 0.05 * Math.sin(2 * th)), v);
    return [x, -H + 0.012 * v * Math.sin(3 * th) + side * T, z];
  };
  const c = at([0, 0, 0]);
  const TAU = 2 * Math.PI;
  const OCHRE: V3 = [1.12, 0.98, 0.66]; // straw highlight on the window-facing side
  const STRAW_DARK: V3 = [0.78, 0.68, 0.46]; // darker rim and underside
  const NAVY: V3 = [0.3, 0.32, 0.5]; // dark navy band, tinted over the ink texture
  // straw crown: ochre where it turns toward the window light, darker toward the rim
  const crownTint = (_p: V3, u: number, v: number): V3 => {
    const facing = Math.max(0, Math.cos(TAU * u - 0.9) * (1 - v));
    return mix(mix(STRAW_DARK, [1, 1, 1], 1 - v), OCHRE, Math.min(1, facing * 0.9));
  };
  b.patch(c, c, c, c, 24, 10, rectTex(CLOTH.straw, true), (_p, u, v) => at(crown(TAU * u, v)), crownTint);
  // dark band across the lower third of the crown
  b.patch(c, c, c, c, 24, 2, rectTex(CLOTH.ink), (_p, u, v) => at(crown(TAU * u, 0.68 + 0.2 * v, 1.03)), (_p, u) =>
    mix(NAVY, [1, 1, 1], 0.2 + 0.3 * Math.abs(Math.sin(TAU * u * 3))));
  b.patch(c, c, c, c, 24, 4, rectTex(CLOTH.straw), (_p, u, v) => at(brim(TAU * u, v, 1)), (_p, u, v) =>
    mix(OCHRE, STRAW_DARK, v * 0.6));
  b.patch(c, c, c, c, 24, 4, rectTex(CLOTH.straw), (_p, u, v) => at(brim(TAU * (1 - u), v, -1)), (_p, u, v) =>
    mix(STRAW_DARK, [1, 1, 1], 0.2 + 0.6 * v));
  b.patch(c, c, c, c, 24, 2, rectTex(CLOTH.straw), (_p, u, v) => at(brim(TAU * u, 1, -1 + 2 * v)), () => STRAW_DARK);
  b.patch(c, c, c, c, 24, 2, rectTex(CLOTH.straw), (_p, u, v) => at([RC * v * Math.cos(TAU * u), -H, RC * v * Math.sin(TAU * u)]), (_p, u, v) =>
    mix(STRAW_DARK, OCHRE, v));
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { UV } from './traces';
import { fbm, paintSampler, refine, ring, sstep, vnoise, type Fit, type Ring, type Sculpt, type Tint } from './sculpt';

/**
 * Cattle anatomy for the unseen sides: a trunk with withers, ribcage, loin and hip profiles,
 * shoulder blades and thighs laid over it, jointed legs standing on cloven hooves, neck, head
 * with muzzle, eyes and ears, and a tapering tail. Each animal carries its own broken coat.
 */

const UP = new THREE.Vector3(0, 1, 0);
/** The kit's sky fill is strong: colours are laid in darker so they settle at the painted values. */
const GAIN = 0.58;

export interface CoatSpec {
  base: string;
  dark: string;
  light: string;
  belly: string;
  sock: string;
  cool: string;
  seed: number;
  /** how much of the painter's own colour is taken where the form lies under its painted silhouette */
  paint?: number;
  /**
   * A patch of this animal's own painted hide (source u,v box) and its size in metres: its
   * brushwork is carried round, mirrored and repeated, onto the sides the painter never saw.
   */
  swatch?: { box: [number, number, number, number]; w: number; h: number; mix?: number };
}

export interface Coat {
  hide: Tint;
  /** leg hide, paling to the sock colour below the knee; `ground` is the height the hoof stands at */
  leg(ground: number, s: number): Tint;
  flat(color: string, vary?: number): Tint;
}

export function makeCoat(a: AtelierContext, spec: CoatSpec): Coat {
  const sample = paintSampler(a);
  if (!sample) console.warn('[calves] original not readable: coats fall back to mixed pigment only');
  const base = new THREE.Color(spec.base);
  const dark = new THREE.Color(spec.dark);
  const light = new THREE.Color(spec.light);
  const belly = new THREE.Color(spec.belly);
  const sock = new THREE.Color(spec.sock);
  const cool = new THREE.Color(spec.cool);
  const sd = spec.seed * 3.71;
  const mixPaint = spec.paint ?? 0.55;
  const out = new THREE.Color();
  const tmp = new THREE.Color();
  const broken = (p: THREE.Vector3, c: THREE.Color, upness: number): void => {
    // large patches of deeper and warmer hide, then hair strokes running down the form
    const n1 = (fbm(p.x * 2.3 + sd, p.y * 2.3, p.z * 2.3 + sd * 0.7) - 0.5) * 2.4 + 0.5;
    const n2 = (fbm(p.x * 5.3 - sd, p.y * 4.6 + 3.1, p.z * 5.3) - 0.5) * 2.4 + 0.5;
    const hair = vnoise(p.x * 30 + sd, p.y * 6, p.z * 30);
    const fine = vnoise(p.x * 64, p.y * 20 + sd, p.z * 64);
    c.lerp(dark, sstep(0.4, 0.68, n1) * 0.78);
    c.lerp(light, sstep(0.48, 0.74, n2) * (0.3 + 0.24 * Math.max(0, upness)));
    c.lerp(cool, sstep(0.45, 0.72, 1 - n2) * 0.45 * (0.55 - 0.45 * upness));
    c.multiplyScalar(0.8 + 0.26 * hair + 0.14 * fine);
  };
  const mirror = (x: number): number => {
    const m = ((x % 2) + 2) % 2;
    return m > 1 ? 2 - m : m;
  };
  const sw = spec.swatch;
  const paint = (c: THREE.Color, p: THREE.Vector3, k: { uv: { u: number; v: number } | null; own: boolean }, amount: number): void => {
    if (!sample) return;
    if (k.own && k.uv) {
      const s = sample(k.uv.u, k.uv.v);
      tmp.setRGB(s[0], s[1], s[2], THREE.SRGBColorSpace);
      c.lerp(tmp, amount);
    } else if (sw) {
      const wob = 0.08 * vnoise(p.x * 3 + sd, p.y * 3, p.z * 3);
      const su = mirror((p.x * 0.8 + p.z * 0.6) / sw.w + sd + wob);
      const sv = mirror(p.y / sw.h + 0.37 * sd + wob);
      const s = sample(sw.box[0] + (sw.box[2] - sw.box[0]) * su, sw.box[1] + (sw.box[3] - sw.box[1]) * (1 - sv));
      tmp.setRGB(s[0], s[1], s[2], THREE.SRGBColorSpace);
      c.lerp(tmp, sw.mix ?? 0.5);
    }
  };
  /** Bonheur's hides run from cream tufts to umber hollows: the mixed colour is pushed away from the mean. */
  const lum = (c: THREE.Color): number => 0.3 * c.r + 0.55 * c.g + 0.15 * c.b;
  const punch = (c: THREE.Color, k = 1.75): void => {
    const l = lum(c);
    const l0 = lum(base);
    c.multiplyScalar(Math.min(2.6, Math.max(0.16, (l0 + (l - l0) * k) / Math.max(1e-4, l))));
  };
  return {
    hide: (p, k) => {
      out.copy(base);
      // paler, cooler hair under the belly; light settling along the back
      out.lerp(belly, sstep(0.45, 0.95, -k.cos) * 0.6);
      broken(p, out, k.cos);
      out.lerp(light, sstep(0.75, 1, k.cos) * 0.1);
      paint(out, p, k, mixPaint);
      punch(out);
      return out.multiplyScalar(GAIN);
    },
    leg: (ground, s) => (p, k) => {
      const h = (p.y - ground) / s;
      out.copy(base).lerp(sock, sstep(0.36, 0.2, h) * 0.75);
      broken(p, out, 0);
      // worn dark at the fetlock and coronet
      out.lerp(dark, sstep(0.09, 0.04, h) * 0.6);
      paint(out, p, k, mixPaint);
      punch(out, 1.6);
      return out.multiplyScalar(GAIN);
    },
    flat: (color, vary = 0.12) => {
      const c0 = new THREE.Color(color);
      return (p) => out.copy(c0).multiplyScalar((1 - vary + 2 * vary * vnoise(p.x * 40, p.y * 40, p.z * 40)) * GAIN);
    },
  };
}

/* ------------------------------------------------------------------ parts */

/** Two toes of a cloven hoof with dewclaws, standing at `foot` and pointing along `f`. */
export function hoof(sc: Sculpt, foot: THREE.Vector3, f: THREE.Vector3, s: number, coat: Coat, fit?: Fit): void {
  const l = new THREE.Vector3().crossVectors(UP, f).normalize();
  const horn = coat.flat('#2c2018', 0.2);
  const at = (df: number, dy: number, dl: number): THREE.Vector3 => foot.clone().addScaledVector(f, df * s).addScaledVector(l, dl * s).addScaledVector(UP, dy * s);
  for (const d of [-1, 1]) {
    const rings: Ring[] = [
      ring(at(-0.036, 0.02, d * 0.016), 0.018 * s, 0.012 * s, 0.02 * s),
      ring(at(-0.012, 0.028, d * 0.019), 0.03 * s, 0.018 * s, 0.028 * s),
      ring(at(0.016, 0.022, d * 0.02), 0.026 * s, 0.017 * s, 0.022 * s),
      ring(at(0.042, 0.013, d * 0.017), 0.014 * s, 0.011 * s, 0.013 * s),
      ring(at(0.056, 0.007, d * 0.013), 0.006 * s, 0.005 * s, 0.007 * s),
    ];
    sc.tube(rings, 7, UP, horn, { fit });
    sc.blob(at(-0.034, 0.088, d * 0.015), UP, f, [0.016 * s, 0.011 * s, 0.01 * s], horn, fit, 5);
  }
}

type LegRow = [h: number, off: number, front: number, back: number, w: number];
/** hoof to elbow: coronet, pastern, fetlock, cannon, knee, forearm, elbow */
const FORE: LegRow[] = [
  [0.055, 0.004, 0.03, 0.032, 0.03],
  [0.1, 0.0, 0.023, 0.024, 0.023],
  [0.15, -0.004, 0.03, 0.036, 0.03],
  [0.21, 0.0, 0.022, 0.024, 0.021],
  [0.4, 0.002, 0.023, 0.025, 0.023],
  [0.47, 0.01, 0.04, 0.03, 0.035],
  [0.54, 0.004, 0.03, 0.03, 0.028],
  [0.72, -0.006, 0.046, 0.05, 0.038],
  [0.88, -0.018, 0.064, 0.07, 0.05],
  [1.0, -0.03, 0.075, 0.085, 0.055],
];
/** hoof to hip: coronet, pastern, fetlock, cannon, point of hock, gaskin, stifle, thigh */
const HIND: LegRow[] = [
  [0.05, 0.004, 0.03, 0.032, 0.03],
  [0.09, 0.0, 0.023, 0.024, 0.023],
  [0.135, -0.006, 0.03, 0.037, 0.03],
  [0.19, -0.014, 0.023, 0.025, 0.022],
  [0.36, -0.034, 0.026, 0.028, 0.024],
  [0.44, -0.05, 0.034, 0.05, 0.032],
  [0.5, -0.042, 0.034, 0.04, 0.03],
  [0.62, -0.014, 0.05, 0.052, 0.04],
  [0.78, 0.022, 0.085, 0.07, 0.056],
  [0.9, 0.028, 0.11, 0.1, 0.07],
  [1.0, 0.01, 0.1, 0.11, 0.07],
];

/** A wholly modelled leg from its hoof on the ground up into the shoulder or thigh. */
export function modelledLeg(sc: Sculpt, a: AtelierContext, foot: THREE.Vector3, top: THREE.Vector3, f: THREE.Vector3, hind: boolean, s: number, coat: Coat, fit?: Fit): void {
  const g = a.ground(foot.x, foot.z);
  const base = new THREE.Vector3(foot.x, g, foot.z);
  const rows = hind ? HIND : FORE;
  const rings = rows.map(([h, off, fr, bk, w]) => ring(base.clone().lerp(top, h).addScaledVector(f, off * s), fr * s, w * s, bk * s));
  sc.tube(refine(rings, 2), 10, f, coat.leg(g, s), { fit });
  hoof(sc, base, f, s, coat, fit);
}

/** [uMin, uMax] of an outline along the image row v, or null. */
function scan(outline: UV[], v: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [u0, v0] = outline[j];
    const [u1, v1] = outline[i];
    if (v0 > v === v1 > v) continue;
    const u = u0 + ((v - v0) / (v1 - v0)) * (u1 - u0);
    lo = Math.min(lo, u);
    hi = Math.max(hi, u);
  }
  return hi > lo ? [lo, hi] : null;
}

/**
 * The round back of a traced leg: its painted contour is read row by row for the centre line
 * and the widths of thigh, hock, cannon and fetlock, and the limb is closed behind the paint.
 */
export function tracedLeg(sc: Sculpt, a: AtelierContext, outline: UV[], depth: number, f: THREE.Vector3, s: number, coat: Coat): THREE.Vector3 {
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const p of outline) {
    v0 = Math.min(v0, p[1]);
    v1 = Math.max(v1, p[1]);
  }
  const perV = a.pixel(0.5, 0.5, depth).distanceTo(a.pixel(0.5, 0.6, depth)) * 10;
  const perU = a.pixel(0.5, 0.5, depth).distanceTo(a.pixel(0.6, 0.5, depth)) * 10;
  const band = (0.05 * s) / perV;
  const fit: Fit = { allow: [outline], minDepth: depth };
  const rings: Ring[] = [];
  const N = 13;
  let footU = 0;
  for (let i = 0; i <= N; i++) {
    const v = v1 - band - ((v1 - band - v0 - 0.003) * i) / N;
    const sp = scan(outline, v);
    if (!sp) continue;
    const half = ((sp[1] - sp[0]) / 2) * perU;
    const um = (sp[0] + sp[1]) / 2;
    if (i === 0) footU = um;
    const w = Math.min(0.085, Math.max(0.02, half * 0.85));
    rings.push(ring(a.pixel(um, v, depth + w * 0.35), half, w));
  }
  const g = a.pixel(footU, v1, depth);
  const ground = a.ground(g.x, g.z);
  if (rings.length > 2) sc.tube(refine(rings, 1), 10, new THREE.Vector3(1, 0, 0), coat.leg(ground, s), { fit });
  const foot = new THREE.Vector3(g.x, ground, g.z).addScaledVector(f, -0.01 * s);
  hoof(sc, foot, f, s, coat, fit);
  return foot;
}

/* ------------------------------------------------------------------ the animal */

export interface HeadSpec {
  poll: THREE.Vector3;
  muzzle: THREE.Vector3;
  fit?: Fit;
  muzzleColor?: string;
}

export interface BovineSpec {
  /** ground point midway between the hind feet, and between the fore feet */
  hind: THREE.Vector3;
  fore: THREE.Vector3;
  /** height of the withers, metres */
  height: number;
  /** breadth relative to a lean calf */
  girth?: number;
  coat: Coat;
  fit?: Fit;
  cow?: boolean;
  head?: HeadSpec;
  /** legs to model outright (the rest are traced): fore/hind, left/right of the animal */
  legs?: Array<{ hind: boolean; side: 1 | -1; fit?: Fit; step?: number }>;
  tail?: { fit?: Fit; swing?: number } | false;
}

type TrunkRow = [t: number, yc: number, up: number, down: number, w: number];
/** tailhead, pins, hooks, loin, ribcage, girth, withers, point of shoulder, base of neck */
const TRUNK: TrunkRow[] = [
  [-0.24, 0.85, 0.05, 0.1, 0.07],
  [-0.17, 0.81, 0.115, 0.21, 0.15],
  [-0.02, 0.785, 0.17, 0.25, 0.2],
  [0.16, 0.77, 0.178, 0.235, 0.185],
  [0.4, 0.75, 0.195, 0.265, 0.21],
  [0.66, 0.745, 0.21, 0.28, 0.222],
  [0.86, 0.755, 0.225, 0.275, 0.205],
  [1.0, 0.775, 0.225, 0.265, 0.185],
  [1.12, 0.77, 0.17, 0.22, 0.14],
  [1.21, 0.79, 0.105, 0.14, 0.085],
];

export interface Built {
  f: THREE.Vector3;
  l: THREE.Vector3;
  s: number;
  at(t: number, y: number, lat: number): THREE.Vector3;
}

export function bovine(sc: Sculpt, a: AtelierContext, o: BovineSpec): Built {
  const s = o.height;
  const girth = (o.girth ?? 1) * s;
  const hind = new THREE.Vector3(o.hind.x, 0, o.hind.z);
  const fore = new THREE.Vector3(o.fore.x, 0, o.fore.z);
  const f = fore.clone().sub(hind);
  const L = f.length();
  f.normalize();
  const l = new THREE.Vector3().crossVectors(UP, f).normalize();
  const g = (a.ground(hind.x, hind.z) + a.ground(fore.x, fore.z)) / 2;
  const at = (t: number, y: number, lat: number): THREE.Vector3 =>
    hind.clone().addScaledVector(f, t * L).addScaledVector(l, lat * girth).setY(g + y * s);
  const coat = o.coat;
  const cow = !!o.cow;

  // trunk: sloping rump, dipped loin, sprung ribs, raised withers
  const rows = TRUNK.map(([t, yc, up, down, w]) => {
    // a cow carries a deep belly behind the ribs, tucked up into the flank before the thigh
    const deep = cow ? 1 + 0.3 * sstep(0.05, 0.45, t) * sstep(1.05, 0.6, t) : 1;
    return ring(at(t, yc, 0), up * s, w * girth * (cow ? 1.06 : 1), down * s * deep);
  });
  sc.tube(refine(rows, 5), 36, UP, coat.hide, { fit: o.fit, sq: 0.86, ridge: 0.016 * s });

  const fwdUp = (k: number): THREE.Vector3 => UP.clone().addScaledVector(f, k).normalize();
  // pelvis: one bar across the rump whose ends stand out as the hook bones, and the pin bones by the tail
  sc.blob(at(0.0, 0.852, 0), l, UP, [0.207 * girth * (cow ? 1.06 : 1), 0.068 * s, 0.11 * s], coat.hide, o.fit, 12);
  sc.blob(at(-0.19, 0.835, 0), l, UP, [0.12 * girth, 0.06 * s, 0.07 * s], coat.hide, o.fit, 10);
  for (const d of [-1, 1]) {
    // shoulder blade and upper arm lying over the ribs
    sc.blob(at(0.98, 0.76, d * 0.12), fwdUp(-0.35), f, [0.22 * s, 0.12 * s, 0.095 * s], coat.hide, o.fit, 14);
    sc.blob(at(1.06, 0.6, d * 0.11), fwdUp(0.55), f, [0.13 * s, 0.08 * s, 0.085 * s], coat.hide, o.fit, 10);
    // thigh overlapping the flank, down to the stifle
    sc.blob(at(-0.05, 0.67, d * 0.11), fwdUp(-0.28), f, [0.23 * s, 0.15 * s, 0.118 * s], coat.hide, o.fit, 14);
    sc.blob(at(0.09, 0.54, d * 0.11), fwdUp(0.2), f, [0.1 * s, 0.075 * s, 0.075 * s], coat.hide, o.fit, 10);
  }
  if (cow) {
    const pink = coat.flat('#b08872', 0.1);
    sc.blob(at(0.14, 0.455, 0), f, UP, [0.17 * s, 0.085 * s, 0.1 * girth], pink, o.fit, 10);
    for (const [dt, dl] of [
      [0.07, 0.05],
      [0.07, -0.05],
      [0.2, 0.05],
      [0.2, -0.05],
    ]) {
      sc.blob(at(dt, 0.375, dl), UP, f, [0.035 * s, 0.013 * s, 0.013 * s], pink, o.fit, 5);
    }
  }

  for (const leg of o.legs ?? []) {
    const t = leg.hind ? 0 : 1;
    const foot = at(t + (leg.step ?? 0), 0, leg.side * 0.13);
    const top = at((leg.hind ? -0.02 : 1.0) + (leg.step ?? 0) * 0.5, leg.hind ? 0.68 : 0.58, leg.side * 0.135);
    modelledLeg(sc, a, foot, top, f, leg.hind, s, coat, leg.fit ?? o.fit);
  }

  if (o.tail !== false) {
    const sw = o.tail?.swing ?? 0;
    const pts: Array<[number, number, number, number]> = [
      [-0.235, 0.885, 0, 0.03],
      [-0.285, 0.85, sw * 0.2, 0.026],
      [-0.31, 0.72, sw * 0.5, 0.02],
      [-0.305, 0.55, sw * 0.8, 0.015],
      [-0.3, 0.4, sw, 0.013],
      [-0.305, 0.31, sw * 1.05, 0.026],
      [-0.31, 0.22, sw * 1.1, 0.03],
      [-0.3, 0.14, sw * 1.1, 0.008],
    ];
    const tf = o.tail?.fit ?? o.fit;
    const dk = coat.flat(cow ? '#5a361a' : '#6a4420', 0.25);
    sc.tube(
      refine(
        pts.map(([t, y, lat, r]) => ring(hind.clone().addScaledVector(f, t * s).addScaledVector(l, lat * s).setY(g + y * s), r * s, r * s)),
        2,
      ),
      8,
      f.clone().negate(),
      (p, k) => (k.t > 0.62 ? dk(p, k) : coat.hide(p, { ...k, cos: 0.2 })),
      { fit: tf },
    );
  }

  if (o.head) {
    const h = o.head;
    const hfit = h.fit ?? o.fit;
    const axis = h.muzzle.clone().sub(h.poll);
    const hl = axis.length();
    axis.normalize();
    let top = UP.clone().addScaledVector(axis, -axis.y);
    if (top.lengthSq() < 0.05) top = f.clone().negate().addScaledVector(axis, axis.dot(f));
    top.normalize();
    const side = new THREE.Vector3().crossVectors(axis, top).normalize();
    const hp = (k: number, t: number, sd: number): THREE.Vector3 => h.poll.clone().addScaledVector(axis, k * hl).addScaledVector(top, t * hl).addScaledVector(side, sd * hl);
    // neck from the withers to the poll, deeper at the brisket
    const n0 = at(1.14, 0.79, 0);
    const n2 = hp(-0.06, -0.06, 0);
    const n1 = n0.clone().lerp(n2, 0.5).addScaledVector(UP, -0.02 * s);
    sc.tube(
      refine([ring(n0, 0.13 * s, 0.1 * girth, (cow ? 0.21 : 0.17) * s), ring(n1, 0.095 * s, 0.075 * girth, (cow ? 0.17 : 0.125) * s), ring(n2, 0.2 * hl, 0.2 * hl, 0.27 * hl)], 3),
      14,
      UP,
      coat.hide,
      { fit: hfit, sq: 0.9 },
    );
    // skull: poll, brow, tapering nose, flared muzzle
    const skull: Array<[number, number, number, number]> = [
      [-0.1, 0.11, 0.15, 0.13],
      [0.04, 0.2, 0.26, 0.25],
      [0.24, 0.2, 0.3, 0.275],
      [0.48, 0.155, 0.27, 0.2],
      [0.72, 0.13, 0.21, 0.155],
      [0.9, 0.13, 0.18, 0.17],
      [1.0, 0.07, 0.1, 0.11],
    ];
    const nose = new THREE.Color(h.muzzleColor ?? '#7a5a4e').multiplyScalar(GAIN);
    const col = new THREE.Color();
    sc.tube(
      refine(
        skull.map(([k, p, q, w]) => ring(hp(k, 0, 0), p * hl, w * hl, q * hl)),
        2,
      ),
      14,
      top,
      (p, k) => col.copy(coat.hide(p, k)).lerp(nose, sstep(0.8, 0.93, k.t) * 0.85),
      { fit: hfit, sq: 0.9 },
    );
    const eye = coat.flat('#140d08', 0.05);
    const nostril = coat.flat('#2a1a14', 0.05);
    const earIn = new THREE.Color('#a8705a').multiplyScalar(GAIN);
    for (const d of [-1, 1]) {
      sc.blob(hp(0.28, 0.1, d * 0.245), axis, top, [0.05 * hl, 0.04 * hl, 0.03 * hl], eye, hfit, 6);
      sc.blob(hp(0.26, 0.17, d * 0.2), axis, top, [0.09 * hl, 0.035 * hl, 0.05 * hl], coat.hide, hfit, 6); // brow ridge
      sc.blob(hp(0.97, 0.01, d * 0.055), axis, top, [0.03 * hl, 0.022 * hl, 0.022 * hl], nostril, hfit, 5);
      // ear: a hairy leaf carried out and a little back
      const dir = side.clone().multiplyScalar(d).addScaledVector(top, 0.22).addScaledVector(axis, -0.25).normalize();
      const root = hp(0.02, 0.1, d * 0.2);
      const ear: Array<[number, number, number]> = [
        [0, 0.04, 0.035],
        [0.3, 0.085, 0.028],
        [0.65, 0.075, 0.02],
        [0.9, 0.04, 0.012],
        [1.0, 0.01, 0.005],
      ];
      sc.tube(
        refine(
          ear.map(([k, p, w]) => ring(root.clone().addScaledVector(dir, k * 0.44 * hl), p * hl, w * hl)),
          1,
        ),
        8,
        top,
        (p, k) => col.copy(coat.hide(p, { ...k, cos: 0.3 })).lerp(earIn, sstep(0.3, 0.9, -k.sin * d) * 0.6),
        { fit: hfit },
      );
    }
  }
  return { f, l, s, at };
}

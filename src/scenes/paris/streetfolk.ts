import * as THREE from 'three';
import { CAL, PAL, rgb } from './calib';
import { Geo } from './geo';
import { BLOCKS, distToPoly, groundY, inside } from './layout';
import type { GroundBuild } from './ground';

/**
 * The far street life, modelled.
 *
 * The canvas shows these people as a few strokes each, 24-72 m from the painter.
 * Lofting those strokes gave one blurred lump per figure, which is all right from
 * the painter's spot and wrong as soon as the visitor walks up to the wedge.  Here
 * every one of them is built as a person: shoes, legs or skirt, a coat with arms
 * that end in hands, a head with hair and a hat that sits on it, and an umbrella
 * with gores, ribs, stretchers, a stick and a crook in the hand where the painter
 * gave them one.  Each stands on the painter's ray through the centre of its
 * strokes at the baked depth, so the home view keeps its small peripheral figures.
 * Colours are authored and mixed toward the painter's haze with distance.
 */
type C = THREE.Color;
type V3 = THREE.Vector3;
type L3 = [number, number, number]; // body frame: right, up, forward (metres at scale 1)

/** Names of the baked far masks this module replaces (figures.ts must not loft them). */
export const STREETFOLK = ['ff1', 'ff2', 'ff3', 'ff4', 'ff5', 'ff6', 'ff7', 'ff8', 'ff9', 'women', 'horse', 'driver'] as const;

const hazeCol = rgb(PAL.haze);
/** Authored colour as the painter would have greyed it at depth d. */
function tint(c: readonly number[], d: number, gain = 1): C {
  const k = Math.min(0.4, Math.max(0, (d - 10) / 140));
  return rgb(c, gain).lerp(hazeCol, k);
}

/** Painter's ray through canvas column px, at forward depth d. */
const colX = (px: number, d: number): number => ((px - CAL.cx) / CAL.f) * d;

/** Keep a figure out of walls: slide it toward the painter along its own ray (canvas x is unchanged). */
function clear(x: number, z: number): [number, number] {
  for (let i = 0; i < 40; i++) {
    let hit = false;
    for (const b of BLOCKS) if (inside(b.poly, x, z) || distToPoly(b.poly, x, z) < 0.6) hit = true;
    if (!hit) break;
    x *= 0.985;
    z *= 0.985;
  }
  return [x, z];
}

/** Tube along a path with a radius per point and a colour run from c0 to c1 (same frame rule as Geo.tube). */
function tubeC(g: Geo, path: V3[], radii: number[] | number, c0: C, c1: C = c0, segs = 8, flat = 1, up?: V3, capStart = true, capEnd = true): void {
  const n = path.length;
  const rings: V3[][] = [];
  const cols: C[] = [];
  let u = new THREE.Vector3();
  const t = new THREE.Vector3();
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    t.subVectors(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]).normalize();
    if (i === 0) {
      const ref = up ?? (Math.abs(t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
      u = new THREE.Vector3().crossVectors(ref, t).normalize();
    } else {
      u.addScaledVector(t, -u.dot(t)).normalize();
    }
    v.crossVectors(t, u).normalize();
    const r = typeof radii === 'number' ? radii : radii[i];
    const ring: V3[] = [];
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      ring.push(new THREE.Vector3().copy(path[i]).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r * flat));
    }
    rings.push(ring);
    cols.push(c0.clone().lerp(c1, n > 1 ? i / (n - 1) : 0));
  }
  g.rings(rings, c0, capStart, capEnd, cols);
}

/** One person's frame: origin under the feet, heading in degrees (0 = -Z, + = toward +X), uniform scale. */
class Body {
  readonly fwd: V3;
  readonly right: V3;
  readonly q: THREE.Quaternion;
  constructor(
    readonly g: Geo,
    readonly o: V3,
    heading: number,
    readonly s = 1,
    /** forward lean: metres of forward shift per metre above the hips */
    readonly lean = 0,
    readonly hip = 0.9,
  ) {
    const h = THREE.MathUtils.degToRad(heading);
    this.fwd = new THREE.Vector3(Math.sin(h), 0, -Math.cos(h));
    this.right = new THREE.Vector3(Math.cos(h), 0, Math.sin(h));
    this.q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -h);
  }
  P(r: number, y: number, f: number): V3 {
    const ff = f + (y > this.hip ? this.lean * (y - this.hip) : 0);
    return this.o
      .clone()
      .addScaledVector(this.right, r * this.s)
      .addScaledVector(this.fwd, ff * this.s)
      .add(new THREE.Vector3(0, y * this.s, 0));
  }
  /** direction (no lean, no scale) */
  D(r: number, y: number, f: number): V3 {
    return new THREE.Vector3().addScaledVector(this.right, r).addScaledVector(this.fwd, f).add(new THREE.Vector3(0, y, 0)).normalize();
  }
  tube(path: L3[], radii: number[] | number, c0: C, c1: C = c0, segs = 8, flat = 1, up?: V3): void {
    const rr = typeof radii === 'number' ? radii * this.s : radii.map((r) => r * this.s);
    tubeC(this.g, path.map((p) => this.P(p[0], p[1], p[2])), rr, c0, c1, segs, flat, up);
  }
  /** Stack of horizontal ellipses, listed top to bottom: [y, half width, half depth, forward offset]. */
  shell(rows: number[][], c0: C, c1: C = c0, segs = 12, capTop = true, capBottom = true): void {
    const rings: V3[][] = [];
    const cols: C[] = [];
    rows.forEach(([y, a, b, f = 0], k) => {
      const ring: V3[] = [];
      for (let j = 0; j < segs; j++) {
        const t = (j / segs) * Math.PI * 2;
        ring.push(this.P(a * Math.cos(t), y, f - b * Math.sin(t)));
      }
      rings.push(ring);
      cols.push(c0.clone().lerp(c1, k / (rows.length - 1)));
    });
    this.g.rings(rings, c0, capTop, capBottom, cols);
  }
  ball(c: L3, rx: number, ry: number, rz: number, col: C, segs = 8, stacks = 5): void {
    this.g.blobby(this.P(c[0], c[1], c[2]), rx * this.s, ry * this.s, rz * this.s, col, segs, stacks, this.q);
  }
  shoe(r: number, y: number, f: number, col: C): void {
    const prof: [number, number, number][] = [
      [-0.085, 0.05, 0.034],
      [-0.05, 0.05, 0.048],
      [0.03, 0.042, 0.048],
      [0.1, 0.034, 0.044],
      [0.155, 0.026, 0.034],
      [0.18, 0.02, 0.017],
    ];
    this.tube(prof.map(([t, h]) => [r, y + h, f + t] as L3), prof.map((p) => p[2]), col, col, 7, 0.8, new THREE.Vector3(0, 1, 0));
  }
}

// ---- heads and hats ---------------------------------------------------------------
interface HeadOpt {
  skin: C;
  hair: C;
  moustache?: boolean;
  bun?: boolean;
}
/** Head, neck, nose, hair.  hc is the height of the centre of the skull. */
function head(b: Body, hc: number, o: HeadOpt): void {
  b.tube([[0, hc - 0.19, 0], [0, hc - 0.06, 0.005]], [0.052, 0.046], o.skin, o.skin, 7);
  b.ball([0, hc, 0.01], 0.075, 0.105, 0.09, o.skin, 10, 7);
  b.ball([0, hc - 0.012, 0.094], 0.013, 0.022, 0.017, o.skin.clone().multiplyScalar(0.93), 5, 3);
  b.ball([0, hc + 0.014, -0.024], 0.08, 0.104, 0.085, o.hair, 9, 6);
  const dark = o.hair.clone().multiplyScalar(0.6);
  for (const sd of [-1, 1]) {
    b.ball([sd * 0.03, hc + 0.012, 0.087], 0.0115, 0.008, 0.008, dark, 5, 3); // eyes under the brow
    b.ball([sd * 0.03, hc + 0.03, 0.084], 0.019, 0.006, 0.008, o.hair, 5, 3); // brows
    b.ball([sd * 0.075, hc - 0.008, 0.004], 0.011, 0.026, 0.017, o.skin.clone().multiplyScalar(0.95), 5, 3); // ears
  }
  b.ball([0, hc - 0.058, 0.078], 0.022, 0.006, 0.01, o.skin.clone().lerp(new THREE.Color(0.45, 0.2, 0.18), 0.45), 5, 3); // mouth
  if (o.moustache) b.ball([0, hc - 0.043, 0.082], 0.036, 0.011, 0.016, o.hair, 6, 3);
  if (o.bun) b.ball([0, hc + 0.02, -0.105], 0.05, 0.05, 0.045, o.hair, 7, 5);
}
function topHat(b: Body, hc: number, col: C, band: C): void {
  const y = hc + 0.062;
  b.shell(
    [
      [y + 0.172, 0.084, 0.09],
      [y + 0.09, 0.077, 0.083],
      [y + 0.03, 0.079, 0.086],
    ],
    col,
    col.clone().multiplyScalar(0.9),
    12,
    true,
    false,
  );
  b.shell(
    [
      [y + 0.03, 0.08, 0.087],
      [y + 0.012, 0.081, 0.088],
    ],
    band,
    band,
    12,
    false,
    false,
  );
  b.shell(
    [
      [y + 0.014, 0.081, 0.088],
      [y + 0.016, 0.122, 0.14],
      [y + 0.002, 0.126, 0.144],
      [y - 0.008, 0.08, 0.088],
    ],
    col,
    col.clone().multiplyScalar(0.8),
    12,
    false,
    true,
  );
}
function bowler(b: Body, hc: number, col: C): void {
  const y = hc + 0.055;
  b.shell(
    [
      [y + 0.118, 0.03, 0.033],
      [y + 0.1, 0.064, 0.07],
      [y + 0.06, 0.082, 0.089],
      [y + 0.014, 0.084, 0.092],
      [y + 0.014, 0.118, 0.13],
      [y, 0.12, 0.132],
      [y - 0.008, 0.08, 0.088],
    ],
    col,
    col.clone().multiplyScalar(0.82),
    12,
  );
}
/** Workman's cap with a short peak. */
function cap(b: Body, hc: number, col: C): void {
  const y = hc + 0.05;
  b.shell(
    [
      [y + 0.07, 0.04, 0.045, -0.01],
      [y + 0.055, 0.086, 0.094, -0.008],
      [y + 0.02, 0.09, 0.098, -0.004],
      [y - 0.004, 0.08, 0.09, 0],
    ],
    col,
    col.clone().multiplyScalar(0.85),
    10,
  );
  b.ball([0, y + 0.002, 0.105], 0.062, 0.008, 0.045, col.clone().multiplyScalar(0.75), 7, 3);
}
/** Small trimmed hat worn forward on pinned-up hair. */
function toque(b: Body, hc: number, col: C, trim: C): void {
  const y = hc + 0.07;
  b.shell(
    [
      [y + 0.075, 0.035, 0.04, 0.0],
      [y + 0.06, 0.07, 0.078, 0.0],
      [y + 0.022, 0.078, 0.088, 0.005],
      [y + 0.02, 0.1, 0.112, 0.01],
      [y + 0.008, 0.102, 0.114, 0.01],
      [y, 0.07, 0.08, 0.005],
    ],
    col,
    col.clone().multiplyScalar(0.85),
    10,
  );
  b.ball([0.03, y + 0.05, -0.07], 0.035, 0.03, 0.03, trim, 6, 4);
}

// ---- umbrella ----------------------------------------------------------------------
interface Umb {
  /** tilt of the stick: metres right / forward per metre up */
  tilt: [number, number];
  R?: number;
  top: C;
  rim: C;
  under: C;
}
/** Eight-gore umbrella whose stick passes through `hand`. */
function umbrella(b: Body, hand: L3, u: Umb): void {
  const g = b.g;
  const s = b.s;
  const A = b.D(u.tilt[0], 1, u.tilt[1]);
  const H = b.P(hand[0], hand[1], hand[2]);
  const R = (u.R ?? 0.5) * s;
  const sag = R * 0.46;
  const hub = H.clone().addScaledVector(A, 0.8 * s);
  const e1 = b.right.clone().addScaledVector(A, -b.right.dot(A)).normalize();
  const e2 = new THREE.Vector3().crossVectors(e1, A);
  const n = 8;
  const alpha = 1.15;
  const step = (Math.PI * 2) / n;
  const point = (ang: number, t: number, lift = 0): V3 => {
    const k = Math.floor(ang / step + 1e-6);
    const w = ang / step - k;
    const flat = Math.cos(Math.PI / n) / Math.cos((w - 0.5) * step);
    const q = (1 - t * t + t * t * flat) * (1 - 0.07 * t * t * 4 * w * (1 - w));
    const r = ((R * Math.sin(t * alpha)) / Math.sin(alpha)) * q;
    const h = (sag * (1 - Math.cos(t * alpha))) / (1 - Math.cos(alpha)) + lift;
    return hub
      .clone()
      .addScaledVector(A, -h)
      .addScaledVector(e1, Math.cos(ang) * r)
      .addScaledVector(e2, Math.sin(ang) * r);
  };
  // cloth: flat-shaded facets, so every gore catches the sky differently, with a matching underside
  const sub = 2;
  const ts = [0.0, 0.3, 0.58, 0.82, 1.0];
  const core = hub.clone().addScaledVector(A, -sag * 2.2);
  const c0 = new THREE.Color();
  const c1 = new THREE.Color();
  for (let k = 0; k < n; k++) {
    // the gores toward the sky side read paler, alternate gores a touch darker
    const gore = 0.92 + 0.1 * (k % 2) + 0.06 * Math.sin(k * step + 0.6);
    for (let i = 0; i < sub; i++) {
      const a0 = (k + i / sub) * step + 1e-4;
      const a1 = (k + (i + 1) / sub) * step - 1e-4;
      for (let j = 0; j < ts.length - 1; j++) {
        const pa = point(a0, ts[j + 1]);
        const pb = point(a1, ts[j + 1]);
        const pc = point(a1, ts[j]);
        const pd = point(a0, ts[j]);
        const out = pa.clone().add(pc).multiplyScalar(0.5).sub(core);
        c0.copy(u.top).lerp(u.rim, ts[j + 1] * ts[j + 1]).multiplyScalar(gore);
        c1.copy(u.top).lerp(u.rim, ts[j] * ts[j]).multiplyScalar(gore);
        g.quad(pa, pb, pc, pd, c0.clone(), out, undefined, c1.clone());
        c0.copy(u.under).multiplyScalar(0.8 + 0.2 * ts[j + 1]);
        c1.copy(u.under).multiplyScalar(0.8 + 0.2 * ts[j]);
        g.quad(pa, pb, pc, pd, c0.clone(), out.clone().negate(), undefined, c1.clone());
      }
    }
  }
  // ribs under the cloth, stretchers to the runner, tips
  const steel = u.under.clone().multiplyScalar(0.55);
  const runner = hub.clone().addScaledVector(A, -sag * 0.92);
  const rr = 0.0055 * s;
  for (let k = 0; k < n; k++) {
    const a = k * step + 1e-5;
    g.tube([point(a, 0.04, 0.012 * s), point(a, 0.35, 0.012 * s), point(a, 0.7, 0.01 * s), point(a, 1.0, 0.004 * s)], rr, steel, 4, false, true);
    g.tube([runner, point(a, 0.5, 0.014 * s)], rr * 0.85, steel, 4, false, false);
  }
  // stick: crook below the hand, runner, ferrule above the cloth
  const wood = u.under.clone().lerp(new THREE.Color(0.24, 0.17, 0.11), 0.6);
  const hook = e1.clone().multiplyScalar(-Math.sign(hand[0] || 1));
  g.tube(
    [
      H.clone().addScaledVector(A, -0.1 * s).addScaledVector(hook, 0.06 * s),
      H.clone().addScaledVector(A, -0.14 * s).addScaledVector(hook, 0.05 * s),
      H.clone().addScaledVector(A, -0.155 * s).addScaledVector(hook, 0.02 * s),
      H.clone().addScaledVector(A, -0.13 * s),
      H.clone().addScaledVector(A, -0.04 * s),
      H.clone().addScaledVector(A, 0.1 * s),
      hub.clone(),
    ],
    [0.011 * s, 0.013 * s, 0.013 * s, 0.013 * s, 0.012 * s, 0.01 * s, 0.01 * s],
    wood,
    6,
  );
  g.tube([runner.clone().addScaledVector(A, -0.02 * s), runner.clone().addScaledVector(A, 0.02 * s)], 0.018 * s, steel, 6);
  g.tube([hub.clone().addScaledVector(A, -0.015 * s), hub.clone().addScaledVector(A, 0.03 * s), hub.clone().addScaledVector(A, 0.1 * s)], [0.022 * s, 0.01 * s, 0.004 * s], steel, 6);
}

/** Sleeve from shoulder through elbow to wrist, cuff and hand. */
function arm(b: Body, sh: L3, el: L3, wr: L3, sleeve: C, hand: C, thick = 1): void {
  b.tube([sh, el, wr], [0.064 * thick, 0.054 * thick, 0.043 * thick], sleeve, sleeve.clone().multiplyScalar(0.9), 8);
  const dx = wr[0] - el[0];
  const dy = wr[1] - el[1];
  const dz = wr[2] - el[2];
  const l = Math.hypot(dx, dy, dz) || 1;
  b.ball([wr[0] + (dx / l) * 0.045, wr[1] + (dy / l) * 0.045, wr[2] + (dz / l) * 0.045], 0.034, 0.045, 0.036, hand, 7, 4);
}

// ---- gentlemen and workmen -----------------------------------------------------------
interface Gent {
  coat: C;
  trouser: C;
  hat: 'top' | 'bowler' | 'cap';
  hatCol: C;
  skin: C;
  hair: C;
  glove?: C;
  /** hem of the coat above the ground (overcoat 0.55, blouse 0.78) */
  hem?: number;
  /** half stride: + puts the right foot forward */
  stride?: number;
  umbrella?: Umb;
  ladder?: C;
  cane?: C;
}
function gent(b: Body, o: Gent): void {
  const hem = o.hem ?? 0.55;
  const st = o.stride ?? 0.2;
  const shoeCol = rgb([30, 31, 36]).lerp(o.trouser, 0.15);
  const hand = o.glove ?? o.skin;
  // legs and shoes
  for (const sd of [-1, 1]) {
    const f = sd * st;
    const lift = f < 0 ? 0.035 : 0; // the trailing heel is coming off the ground
    b.tube(
      [
        [sd * 0.09, 0.93, 0],
        [sd * 0.095, 0.5, f * 0.55 + 0.035],
        [sd * 0.09, 0.1 + lift, f],
      ],
      [0.088, 0.068, 0.054],
      o.trouser,
      o.trouser.clone().multiplyScalar(0.86),
      8,
    );
    b.shoe(sd * 0.09, lift, f + 0.02, shoeCol);
  }
  // coat: collar, shoulders, chest, waist, skirt
  const low = o.coat.clone().multiplyScalar(0.84);
  b.shell(
    [
      [1.515, 0.062, 0.062, 0],
      [1.475, 0.16, 0.09, 0],
      [1.42, 0.212, 0.112, 0],
      [1.28, 0.204, 0.13, 0.005],
      [1.08, 0.18, 0.122, 0.005],
      [0.9, 0.198, 0.136, 0],
      [hem + 0.08, 0.214, 0.15, 0],
      [hem, 0.218, 0.154, 0],
    ],
    o.coat,
    low,
    14,
  );
  // linen at the throat
  b.ball([0, 1.47, 0.06], 0.04, 0.035, 0.03, rgb([214, 214, 208]).lerp(o.coat, 0.2), 6, 3);
  const hc = 1.635;
  head(b, hc, { skin: o.skin, hair: o.hair, moustache: o.hat !== 'cap' });
  if (o.hat === 'top') topHat(b, hc, o.hatCol, o.hatCol.clone().multiplyScalar(1.5));
  else if (o.hat === 'bowler') bowler(b, hc, o.hatCol);
  else cap(b, hc, o.hatCol);

  // arms: the left swings with the stride; the right carries whatever he has
  arm(b, [-0.205, 1.43, 0], [-0.24, 1.15, st * 0.25], [-0.225, 0.9, st * 0.6 + 0.02], o.coat, hand);
  if (o.umbrella) {
    const h: L3 = [0.1, 1.3, 0.23];
    arm(b, [0.205, 1.43, 0], [0.235, 1.17, 0.1], [0.125, 1.275, 0.2], o.coat, hand);
    umbrella(b, h, o.umbrella);
  } else if (o.ladder) {
    // a ladder on the right shoulder, steadied by the raised hand
    arm(b, [0.205, 1.43, 0], [0.275, 1.3, 0.16], [0.238, 1.585, 0.3], o.coat, hand);
    const wood = o.ladder;
    const dir: L3 = [0, Math.sin(0.42), Math.cos(0.42)];
    const at = (t: number, upShift: number): L3 => [0.235, 1.5 + dir[1] * t + upShift, dir[2] * t];
    for (const up of [0, 0.36]) b.tube([at(-1.15, up), at(1.55, up)], 0.021, wood, wood.clone().multiplyScalar(1.12), 5, 0.7);
    for (let t = -1.0; t <= 1.45; t += 0.3) b.tube([at(t, 0.0), at(t, 0.36)], 0.013, wood.clone().multiplyScalar(0.92), wood, 4);
  } else {
    arm(b, [0.205, 1.43, 0], [0.24, 1.15, -st * 0.25], [0.225, 0.9, -st * 0.6 + 0.02], o.coat, hand);
    if (o.cane) {
      // a furled umbrella carried as a stick
      const f = -st * 0.6 + 0.06;
      b.tube(
        [
          [0.235, 0.9, f - 0.03],
          [0.235, 0.84, f],
          [0.25, 0.45, f + 0.12],
          [0.262, 0.03, f + 0.24],
        ],
        [0.012, 0.03, 0.024, 0.006],
        o.cane,
        o.cane.clone().multiplyScalar(0.8),
        6,
      );
    }
  }
}

// ---- ladies ----------------------------------------------------------------------------
interface Lady {
  dress: C;
  bodice?: C;
  hat?: C;
  trim?: C;
  skin: C;
  hair: C;
  scarf?: C;
  shawl?: C;
  apron?: C;
  whiteCap?: C;
  basket?: C;
  umbrella?: Umb;
  /** which hand holds the umbrella: +1 right, -1 left */
  side?: number;
}
function lady(b: Body, o: Lady): void {
  const bod = o.bodice ?? o.dress;
  const low = o.dress.clone().multiplyScalar(0.8);
  const shoeCol = rgb([34, 33, 38]).lerp(o.dress, 0.2);
  // boots showing under the hem
  b.shoe(0.075, 0, 0.13, shoeCol);
  b.shoe(-0.08, 0, 0.02, shoeCol);
  // skirt gathered behind over a bustle
  b.shell(
    [
      [1.04, 0.125, 0.098, 0],
      [0.97, 0.185, 0.16, -0.04],
      [0.82, 0.245, 0.23, -0.085],
      [0.52, 0.3, 0.275, -0.08],
      [0.2, 0.345, 0.31, -0.07],
      [0.045, 0.36, 0.325, -0.07],
    ],
    o.dress,
    low,
    14,
  );
  // fitted bodice
  b.shell(
    [
      [1.41, 0.056, 0.055, 0],
      [1.375, 0.15, 0.082, 0],
      [1.32, 0.184, 0.102, 0],
      [1.2, 0.172, 0.118, 0.008],
      [1.03, 0.128, 0.1, 0],
    ],
    bod,
    bod.clone().multiplyScalar(0.88),
    12,
  );
  if (o.shawl) {
    b.shell(
      [
        [1.4, 0.075, 0.07, 0],
        [1.36, 0.185, 0.105, 0],
        [1.24, 0.215, 0.135, -0.005],
        [1.1, 0.225, 0.15, -0.015],
      ],
      o.shawl,
      o.shawl.clone().multiplyScalar(0.85),
      12,
    );
  }
  if (o.apron) {
    // bib and skirt of a linen apron: it stands proud of the dress only in front
    b.shell(
      [
        [1.26, 0.085, 0.05, 0.075],
        [1.04, 0.1, 0.05, 0.062],
        [0.8, 0.17, 0.11, 0.05],
        [0.4, 0.21, 0.14, 0.08],
        [0.16, 0.22, 0.145, 0.1],
      ],
      o.apron,
      o.apron.clone().multiplyScalar(0.88),
      10,
    );
  }
  const hc = 1.515;
  head(b, hc, { skin: o.skin, hair: o.hair, bun: true });
  if (o.scarf) {
    b.shell(
      [
        [hc - 0.09, 0.066, 0.066, 0],
        [hc - 0.125, 0.088, 0.084, 0.004],
        [hc - 0.155, 0.074, 0.074, 0.004],
      ],
      o.scarf,
      o.scarf.clone().multiplyScalar(0.85),
      8,
    );
  }
  if (o.whiteCap) {
    b.shell(
      [
        [hc + 0.135, 0.04, 0.045, -0.02],
        [hc + 0.115, 0.08, 0.088, -0.02],
        [hc + 0.07, 0.086, 0.096, -0.015],
        [hc + 0.045, 0.078, 0.088, -0.012],
      ],
      o.whiteCap,
      o.whiteCap.clone().multiplyScalar(0.9),
      10,
    );
  } else if (o.hat) {
    toque(b, hc, o.hat, o.trim ?? o.hat);
  }
  const side = o.side ?? 1;
  const hand = o.skin;
  if (o.umbrella) {
    const h: L3 = [side * 0.085, 1.2, 0.2];
    arm(b, [side * 0.18, 1.335, 0], [side * 0.2, 1.1, 0.09], [side * 0.105, 1.175, 0.175], bod, hand, 0.82);
    umbrella(b, h, o.umbrella);
  } else {
    arm(b, [side * 0.18, 1.335, 0], [side * 0.215, 1.09, -0.02], [side * 0.15, 0.99, 0.14], bod, hand, 0.82);
  }
  // the other arm is bent across the waist (it holds the skirt clear of the wet, or a basket)
  arm(b, [-side * 0.18, 1.335, 0], [-side * 0.215, 1.09, -0.02], [-side * 0.15, 0.99, 0.14], bod, hand, 0.82);
  if (o.basket) {
    const x = -side * 0.2;
    b.shell(
      [
        [0.93, 0.15, 0.11, 0.2],
        [0.8, 0.13, 0.095, 0.2],
        [0.78, 0.1, 0.07, 0.2],
      ],
      o.basket,
      o.basket.clone().multiplyScalar(0.75),
      8,
    );
    b.tube(
      [
        [x * 0.2 - 0.12, 0.93, 0.2],
        [x * 0.2 - 0.07, 1.02, 0.2],
        [x * 0.2 + 0.07, 1.02, 0.2],
        [x * 0.2 + 0.12, 0.93, 0.2],
      ],
      0.01,
      o.basket.clone().multiplyScalar(0.8),
      o.basket,
      4,
    );
  }
}

// ---- the coachman --------------------------------------------------------------------------
/**
 * Seated on the box of the cab in extras.ts (seat top y 1.42 at x -9.55..-8.85, the cab is 1.05 m wide from
 * z -16.25, the horse stands at x -11.85).  The canvas shows his hat and shoulders over the pair's umbrella
 * at (96, 516): that is where the head sits.  Reins run to the horse's collar.
 */
function coachman(g: Geo): void {
  const d = 15.6;
  const b = new Body(g, new THREE.Vector3(-9.23, 1.42, -15.725), -90, 1, 0.06, 0.1);
  const coat = tint([44, 54, 66], d);
  const trouser = tint([60, 66, 74], d);
  const skin = tint([178, 142, 122], d);
  const hair = tint([52, 42, 38], d);
  const hat = tint([26, 32, 42], d);
  const black = tint([30, 32, 38], d);
  // cushion, thighs along the seat, shins down to the footboard
  b.ball([0, 0.03, 0.0], 0.27, 0.045, 0.2, black, 10, 4);
  for (const sd of [-1, 1]) {
    b.tube(
      [
        [sd * 0.1, 0.13, -0.02],
        [sd * 0.115, 0.16, 0.36],
        [sd * 0.115, -0.07, 0.42],
      ],
      [0.092, 0.072, 0.056],
      trouser,
      trouser.clone().multiplyScalar(0.85),
      8,
    );
    b.shoe(sd * 0.115, -0.15, 0.4, black);
  }
  // caped driving coat spreading over the seat
  b.shell(
    [
      [0.71, 0.062, 0.062, 0],
      [0.67, 0.165, 0.092, 0],
      [0.61, 0.222, 0.118, 0],
      [0.46, 0.215, 0.135, 0.005],
      [0.26, 0.2, 0.135, 0.005],
      [0.1, 0.235, 0.175, 0.02],
      [0.04, 0.245, 0.185, 0.03],
    ],
    coat,
    coat.clone().multiplyScalar(0.82),
    14,
  );
  b.shell(
    [
      [0.7, 0.075, 0.072, 0],
      [0.66, 0.19, 0.11, 0],
      [0.53, 0.245, 0.15, 0],
      [0.47, 0.25, 0.155, 0],
    ],
    coat.clone().multiplyScalar(1.12),
    coat,
    14,
  );
  const hc = 0.83;
  head(b, hc, { skin, hair, moustache: true });
  topHat(b, hc, hat, hat.clone().multiplyScalar(1.6));
  // both hands forward on the reins
  const rein = tint([58, 46, 40], d);
  for (const sd of [-1, 1]) {
    arm(b, [sd * 0.215, 0.62, 0], [sd * 0.24, 0.36, 0.12], [sd * 0.11, 0.36, 0.38], coat, tint([70, 58, 50], d));
    b.tube(
      [
        [sd * 0.11, 0.38, 0.43],
        [sd * 0.12, 0.1, 1.9],
        [sd * 0.13, 0.03, 3.36],
      ],
      0.008,
      rein,
      rein,
      4,
    );
  }
}

// ---- placement ----------------------------------------------------------------------------
interface Placed {
  name: string;
  /** canvas column of the figure's middle and its baked depth */
  px: number;
  d: number;
  heading: number;
  scale?: number;
  lean?: number;
  make: (b: Body, d: number) => void;
  /** ground shadow half width */
  blob?: number;
}

const SKIN = [182, 148, 128];
const umb = (d: number, tilt: [number, number], R = 0.5, top: readonly number[] = PAL.umbTop, gain = 1): Umb => ({
  tilt,
  R,
  top: tint(top, d, 1.12 * gain),
  rim: tint(top, d, 0.9 * gain),
  under: tint(PAL.umbUnder, d),
});

/** Who the strokes are, read from the canvas at 4x (left to right). */
const PEOPLE: Record<string, Placed[]> = {
  // small figure in a blue blouse and pale cap far down the left street
  ff4: [
    {
      name: 'workman',
      px: 226,
      d: 71.49,
      heading: 95,
      scale: 0.95,
      make: (b, d) =>
        gent(b, { coat: tint([74, 96, 132], d), trouser: tint([70, 84, 112], d), hat: 'cap', hatCol: tint([176, 180, 178], d), skin: tint(SKIN, d), hair: tint([60, 50, 44], d), hem: 0.8, stride: 0.18 }),
    },
  ],
  // gentleman in a top hat and dark overcoat striding across toward the right, no umbrella
  ff1: [
    {
      name: 'gentleman',
      px: 258,
      d: 38.78,
      heading: 100,
      lean: 0.05,
      make: (b, d) =>
        gent(b, {
          coat: tint([50, 58, 62], d),
          trouser: tint([104, 106, 106], d),
          hat: 'top',
          hatCol: tint([24, 30, 40], d),
          skin: tint(SKIN, d),
          hair: tint([46, 40, 38], d),
          glove: tint([58, 52, 48], d),
          stride: 0.24,
        }),
    },
  ],
  // two people passing each other under umbrellas against the wedge's shops
  ff2: [
    {
      name: 'lady',
      px: 288,
      d: 61.83,
      heading: 75,
      make: (b, d) =>
        lady(b, {
          dress: tint([60, 74, 104], d),
          hat: tint([40, 46, 60], d),
          trim: tint([120, 130, 150], d),
          skin: tint(SKIN, d),
          hair: tint([54, 44, 40], d),
          umbrella: umb(d, [0.05, -0.12], 0.47),
        }),
    },
    {
      name: 'man',
      px: 313,
      d: 61.83,
      heading: -98,
      lean: 0.1,
      make: (b, d) =>
        gent(b, {
          coat: tint([62, 78, 84], d),
          trouser: tint([62, 82, 122], d),
          hat: 'bowler',
          hatCol: tint([34, 40, 48], d),
          skin: tint(SKIN, d),
          hair: tint([50, 42, 38], d),
          hem: 0.7,
          stride: 0.22,
          umbrella: umb(d, [0, 0.42], 0.5, [112, 132, 128]),
        }),
    },
  ],
  // woman in a long dark dress leaning into the rain behind her umbrella
  ff3: [
    {
      name: 'lady',
      px: 372,
      d: 58.66,
      heading: -82,
      lean: 0.06,
      make: (b, d) =>
        lady(b, {
          dress: tint([44, 50, 66], d),
          shawl: tint([52, 60, 78], d),
          hat: tint([34, 38, 50], d),
          trim: tint([96, 100, 120], d),
          skin: tint(SKIN, d),
          hair: tint([48, 40, 38], d),
          umbrella: umb(d, [0, 0.36], 0.46, [150, 160, 172]),
        }),
    },
  ],
  // man in a grey-green coat walking past the waiting cab, umbrella held low against the weather
  ff5: [
    {
      name: 'man',
      px: 547,
      d: 48.68,
      heading: -88,
      lean: 0.09,
      make: (b, d) =>
        gent(b, {
          coat: tint([58, 68, 64], d),
          trouser: tint([54, 60, 70], d),
          hat: 'bowler',
          hatCol: tint([32, 36, 40], d),
          skin: tint(SKIN, d),
          hair: tint([60, 46, 38], d),
          glove: tint([70, 58, 46], d),
          stride: 0.24,
          umbrella: umb(d, [0, 0.4], 0.5, [176, 150, 128]),
        }),
    },
  ],
  // two women seen from behind, walking away side by side, each under a pale umbrella
  women: [
    {
      name: 'left',
      px: 881,
      d: 24.08,
      heading: -6,
      scale: 1.03,
      make: (b, d) =>
        lady(b, {
          dress: tint([52, 60, 72], d),
          bodice: tint([56, 64, 74], d),
          scarf: tint([168, 78, 62], d),
          hat: tint([36, 40, 50], d),
          trim: tint([70, 76, 96], d),
          skin: tint(SKIN, d),
          hair: tint([52, 40, 34], d),
          umbrella: umb(d, [0.06, -0.1], 0.42, [176, 182, 196]),
          side: -1,
        }),
    },
    {
      name: 'right',
      px: 915,
      d: 24.08,
      heading: -2,
      scale: 1.05,
      make: (b, d) =>
        lady(b, {
          dress: tint([44, 56, 78], d),
          hat: tint([30, 34, 44], d),
          trim: tint([84, 92, 116], d),
          skin: tint(SKIN, d),
          hair: tint([40, 34, 34], d),
          umbrella: umb(d, [-0.04, -0.1], 0.5, [184, 190, 200]),
          side: 1,
        }),
    },
  ],
  // small man in blue far up the middle street, furled umbrella in hand
  ff6: [
    {
      name: 'man',
      px: 945,
      d: 60.2,
      heading: 88,
      make: (b, d) =>
        gent(b, {
          coat: tint([58, 76, 110], d),
          trouser: tint([64, 78, 104], d),
          hat: 'bowler',
          hatCol: tint([36, 42, 56], d),
          skin: tint(SKIN, d),
          hair: tint([50, 42, 40], d),
          stride: 0.2,
          cane: tint([40, 44, 52], d),
        }),
    },
  ],
  // house painter in a white blouse carrying a ladder across the square
  ff7: [
    {
      name: 'painter',
      px: 1087,
      d: 30.5,
      heading: -78,
      lean: 0.04,
      make: (b, d) =>
        gent(b, {
          coat: tint([206, 206, 198], d),
          trouser: tint([186, 188, 186], d),
          hat: 'cap',
          hatCol: tint([196, 196, 190], d),
          skin: tint(SKIN, d),
          hair: tint([70, 56, 46], d),
          hem: 0.74,
          stride: 0.22,
          ladder: tint([156, 120, 100], d),
        }),
    },
  ],
  // woman in a dark dress crossing to the right, umbrella tipped back over her shoulder
  ff8: [
    {
      name: 'lady',
      px: 1123,
      d: 24.08,
      heading: 82,
      scale: 1.03,
      make: (b, d) =>
        lady(b, {
          dress: tint([46, 52, 62], d),
          shawl: tint([40, 46, 56], d),
          hat: tint([30, 34, 42], d),
          trim: tint([110, 104, 112], d),
          skin: tint(SKIN, d),
          hair: tint([44, 36, 34], d),
          umbrella: umb(d, [0.04, -0.28], 0.5, [132, 140, 158]),
        }),
    },
  ],
  // maid in a white cap and apron by the far corner, basket on her arm
  ff9: [
    {
      name: 'maid',
      px: 1346,
      d: 38.78,
      heading: -72,
      make: (b, d) =>
        lady(b, {
          dress: tint([62, 72, 88], d),
          apron: tint([212, 212, 204], d),
          whiteCap: tint([216, 216, 210], d),
          skin: tint(SKIN, d),
          hair: tint([58, 46, 40], d),
          basket: tint([132, 110, 84], d),
        }),
    },
  ],
};

/**
 * Builds one group per replaced mask, named as before ('ff1' ... 'women', 'driver').
 * 'horse' gets no group: that stroke is the horse of the cab that waits in front of
 * the wedge, which extras.ts already models with its cab, so a second one would double it.
 */
export function buildStreetfolk(mat: THREE.Material, ground: GroundBuild): Record<string, THREE.Group> {
  const out: Record<string, THREE.Group> = {};
  const finish = (name: string, g: Geo, meshName: string): THREE.Group => {
    const G = new THREE.Group();
    G.name = name;
    const m = new THREE.Mesh(g.build(), mat);
    m.name = meshName;
    m.castShadow = false;
    m.matrixAutoUpdate = false;
    G.add(m);
    out[name] = G;
    return G;
  };
  for (const [name, list] of Object.entries(PEOPLE)) {
    const g = new Geo();
    for (const p of list) {
      const [x, z] = clear(colX(p.px, p.d), -p.d);
      const gy = groundY(x, z);
      const b = new Body(g, new THREE.Vector3(x, gy, z), p.heading, p.scale ?? 1, p.lean ?? 0);
      p.make(b, p.d);
      const w = p.blob ?? 0.42;
      ground.blob(x, z, w, w * 0.7, 0.3, gy);
    }
    finish(name, g, name + ':body');
  }
  {
    // named 'cab:…' so the copy of the cab that extras.ts parks by the wedge takes its coachman along
    const g = new Geo();
    coachman(g);
    finish('driver', g, 'cab:driver');
  }
  return out;
}

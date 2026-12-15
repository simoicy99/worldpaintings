import { add, bell, cross, dot, ellipsoid, len, lerp, limb, mul, norm, sub, type Prim, type V3 } from './sculpt';

/** Paint (part) ids shared by every sculpted figure; each figure maps them to its own pigments. */
export const PART = {
  skin: 0,
  tulle: 1,
  bodice: 2,
  hair: 3,
  tights: 4,
  shoe: 5,
  sash: 6,
  ribbon: 7,
  coat: 8,
  trousers: 9,
  scarf: 10,
  dark: 11,
  flower: 12,
} as const;

export interface TutuSpec {
  waist: V3;
  /** downward axis (need not be unit) */
  axis?: V3;
  rTop: number;
  rHem: number;
  drop: number;
  /** side toward which the hem rides up */
  lift?: V3;
  seed?: number;
  flare?: number;
  /** paint of the skirt (default tulle) */
  part?: number;
}

export interface DancerJoints {
  /** head centre and the direction the face looks */
  head: V3;
  face: V3;
  /** crown-to-chin height, metres (default 0.2) */
  headH?: number;
  /** base of the neck, between the shoulders */
  neck: V3;
  chest: V3;
  waist: V3;
  pelvis: V3;
  /** [her right, her left] */
  shoulders: [V3, V3];
  elbows: [V3, V3];
  wrists: [V3, V3];
  /** finger tips */
  tips: [V3, V3];
  hips: [V3, V3];
  knees: [V3, V3];
  ankles: [V3, V3];
  toes: [V3, V3];
  tutu?: TutuSpec;
  /** hair: knot at the back, loose down the back, or a braid; with the colour part */
  hair?: { style: 'knot' | 'loose' | 'braid' | 'short'; part?: number; knot?: V3 };
  /** sash round the waist with a bow at the back */
  sash?: boolean;
  /** flower or bow in the hair (world point) */
  flower?: V3[];
  /** body girth scale */
  girth?: number;
  /** chemise sleeves / bodice reach over the upper arm */
  sleeves?: boolean;
  /** clothed to the wrists (the master's coat): no bare shoulders or arms */
  dressed?: boolean;
}

function frame(up: V3, front: V3): [V3, V3, V3] {
  const y = norm(up);
  const z0 = sub(front, mul(y, dot(front, y)));
  const z = norm(len(z0) > 1e-4 ? z0 : [0, 0, 1]);
  const x = cross(y, z);
  return [x, y, z];
}

/**
 * One closed, joined body: head and neck, shoulders, torso and bodice, arms
 * running into their hands, legs into their satin shoes, and the bell of tulle.
 */
export function dancer(j: DancerJoints): Prim[] {
  const g = j.girth ?? 1;
  const out: Prim[] = [];
  const hh = j.headH ?? 0.2;
  const s = hh / 0.2;
  const P = PART;

  /* ----- torso ----- */
  const up = norm(sub(j.neck, j.waist));
  const side = sub(j.shoulders[1], j.shoulders[0]);
  // front: from the side and up axes (her left × up gives back, so up × left... see frame)
  let front = cross(side, up);
  front = norm(front);
  const T = frame(up, front);
  const axes = (y: V3, z: V3): [V3, V3, V3] => frame(y, z);
  out.push(ellipsoid(j.chest, [0.115 * g, 0.12 * g, 0.08 * g], P.bodice, 0.03, T));
  const cloth = j.dressed ? P.bodice : P.skin;
  out.push(ellipsoid(lerp(j.chest, j.neck, 0.55), [0.125 * g, 0.055 * g, 0.068 * g], cloth, 0.04, T));
  out.push(ellipsoid(j.waist, [0.085 * g, 0.085 * g, 0.068 * g], P.bodice, 0.04, frame(sub(j.chest, j.pelvis), front)));
  out.push(ellipsoid(j.pelvis, [0.115 * g, 0.085 * g, 0.085 * g], P.bodice, 0.04, frame(sub(j.waist, j.pelvis), front)));
  for (const sh of j.shoulders) out.push(ellipsoid(sh, [0.042 * g, 0.042 * g, 0.042 * g], cloth, 0.035));
  // ruffled neckline of the bodice
  out.push(ellipsoid(lerp(j.chest, j.neck, 0.18), [0.122 * g, 0.022, 0.084 * g], P.bodice, 0.015, T));
  if (j.dressed) {
    // the coat's back: a yoke over the shoulder blades that bridges the shoulders to the spine
    const back = mul(T[2], -1);
    out.push(ellipsoid(add(lerp(j.chest, j.neck, 0.4), mul(back, 0.045 * g)), [0.15 * g, 0.07 * g, 0.06 * g], P.bodice, 0.03, T));
    // two soft folds falling from the yoke over the back of the coat
    for (const sd of [-1, 1]) {
      const at = add(add(lerp(j.chest, j.waist, 0.5), mul(back, 0.07 * g)), mul(T[0], sd * 0.04 * g));
      out.push(limb(at, add(at, mul(up, -0.2 * g)), 0.02 * g, 0.026 * g, P.bodice, 0.015));
    }
    // the stand-up collar at the back of the neck, a band a little wider than the neck
    out.push(limb(add(j.neck, mul(back, 0.035 * g)), add(lerp(j.neck, j.chest, 0.12), mul(back, 0.045 * g)), 0.058 * g, 0.06 * g, P.bodice, 0.012));
  }
  if (j.sash) {
    out.push(ellipsoid(lerp(j.waist, j.pelvis, 0.25), [0.095 * g, 0.03, 0.078 * g], P.sash, 0.01, T));
    const back = mul(T[2], -1);
    const knot = add(lerp(j.waist, j.pelvis, 0.25), mul(back, 0.08 * g));
    out.push(ellipsoid(add(knot, mul(T[0], 0.045)), [0.045, 0.03, 0.022], P.sash, 0.012, T));
    out.push(ellipsoid(add(knot, mul(T[0], -0.045)), [0.045, 0.03, 0.022], P.sash, 0.012, T));
    out.push(limb(knot, add(add(knot, mul(up, -0.2)), mul(back, 0.05)), 0.018, 0.024, P.sash, 0.01));
  }

  /* ----- neck and head ----- */
  const F = norm(j.face);
  const hUp0 = sub(up, mul(F, dot(up, F)));
  const H = frame(len(hUp0) > 1e-3 ? hUp0 : [0, 1, 0], F);
  const chin = add(add(j.head, mul(H[1], -0.07 * s)), mul(H[2], 0.03 * s));
  const nape = add(j.head, add(mul(H[1], -0.045 * s), mul(H[2], -0.03 * s)));
  const neckTop = lerp(chin, nape, 0.6);
  out.push(limb(j.neck, neckTop, 0.05 * g, 0.046 * s, P.skin, 0.03));
  if (j.dressed) out.push(limb(j.neck, lerp(j.neck, neckTop, 0.45), 0.05 * g, 0.042 * s, P.scarf, 0.01));
  else out.push(limb(lerp(j.neck, neckTop, 0.36), lerp(j.neck, neckTop, 0.56), 0.04 * g, 0.037 * s, P.ribbon, 0.004));
  out.push(ellipsoid(j.head, [0.074 * s, 0.096 * s, 0.088 * s], P.skin, 0.02, H));
  // the back of the skull and the jaw's angle, so the head has its width and depth from every side
  out.push(ellipsoid(add(j.head, add(mul(H[2], -0.03 * s), mul(H[1], 0.012 * s))), [0.076 * s, 0.085 * s, 0.078 * s], P.skin, 0.03, H));
  for (const sx of [-1, 1]) out.push(ellipsoid(add(j.head, add(add(mul(H[2], 0.01 * s), mul(H[0], sx * 0.045 * s)), mul(H[1], -0.055 * s))), [0.026 * s, 0.034 * s, 0.04 * s], P.skin, 0.03, H));
  out.push(ellipsoid(chin, [0.048 * s, 0.042 * s, 0.048 * s], P.skin, 0.03, H));
  // brow, nose and cheeks give the face its relief
  out.push(limb(add(j.head, add(mul(H[2], 0.07 * s), mul(H[1], 0.01 * s))), add(j.head, add(mul(H[2], 0.088 * s), mul(H[1], -0.03 * s))), 0.009 * s, 0.012 * s, P.skin, 0.012));
  for (const sx of [-1, 1]) out.push(ellipsoid(add(j.head, add(add(mul(H[2], 0.045 * s), mul(H[0], sx * 0.035 * s)), mul(H[1], -0.03 * s))), [0.03 * s, 0.028 * s, 0.03 * s], P.skin, 0.02, H));
  // the brow ridge and the eye hollows under it, so a face walked round still has its planes
  out.push(ellipsoid(add(j.head, add(mul(H[2], 0.058 * s), mul(H[1], 0.03 * s))), [0.06 * s, 0.016 * s, 0.03 * s], P.skin, 0.02, H));
  const hairPart = j.hair?.part ?? P.hair;
  // hair: over the crown and back, leaving the face; a ridge round the hairline
  out.push(ellipsoid(add(j.head, add(mul(H[2], -0.024 * s), mul(H[1], 0.02 * s))), [0.083 * s, 0.097 * s, 0.09 * s], hairPart, 0.015, H));
  // hair gathered over the nape and down into the neck
  out.push(ellipsoid(add(j.head, add(mul(H[2], -0.07 * s), mul(H[1], -0.045 * s))), [0.062 * s, 0.05 * s, 0.042 * s], hairPart, 0.03, H));
  if (j.hair?.style !== 'loose' && j.hair?.style !== 'short') {
    const knot = j.hair?.knot ?? add(j.head, add(mul(H[2], -0.085 * s), mul(H[1], 0.03 * s)));
    out.push(ellipsoid(knot, [0.048 * s, 0.042 * s, 0.045 * s], hairPart, 0.025));
  }
  if (j.hair?.style === 'loose') {
    const back = add(j.head, mul(H[2], -0.06 * s));
    out.push(limb(back, add(add(j.neck, mul(T[2], -0.055 * g)), mul(up, -0.13)), 0.06 * s, 0.04 * s, hairPart, 0.03));
  }
  if (j.hair?.style === 'braid') {
    const back = add(j.head, add(mul(H[2], -0.07 * s), mul(H[1], -0.03 * s)));
    out.push(limb(back, add(add(j.neck, mul(T[2], -0.06 * g)), mul(up, -0.12)), 0.022 * s, 0.014 * s, hairPart, 0.015));
  }
  for (const f of j.flower ?? []) out.push(ellipsoid(f, [0.032 * s, 0.028 * s, 0.032 * s], P.flower, 0.01));

  /* ----- arms into hands ----- */
  for (const i of [0, 1] as const) {
    const sh = j.shoulders[i];
    const el = j.elbows[i];
    const wr = j.wrists[i];
    const tp = j.tips[i];
    out.push(limb(sh, el, 0.037 * g, 0.03 * g, cloth, 0.03));
    if (j.sleeves) out.push(limb(sh, lerp(sh, el, 0.3), 0.045 * g, 0.04 * g, P.bodice, 0.015));
    out.push(limb(el, wr, 0.028 * g, 0.02 * g, cloth, 0.022));
    const dir = sub(tp, wr);
    const L = Math.max(0.05, len(dir));
    const d = norm(dir);
    // palm plane: across the forearm's bend
    let across = cross(d, sub(el, sh));
    if (len(across) < 1e-4) across = cross(d, [0, 1, 0]);
    const ha = frame(norm(cross(across, d)), d);
    out.push(ellipsoid(add(wr, mul(d, L * 0.42)), [0.014, 0.036, L * 0.5], P.skin, 0.022, [ha[0], ha[1], ha[2]]));
    const thumb = add(add(wr, mul(d, L * 0.3)), mul(ha[1], 0.028));
    out.push(limb(add(wr, mul(d, L * 0.12)), thumb, 0.012, 0.009, P.skin, 0.012));
  }

  /* ----- legs into shoes ----- */
  for (const i of [0, 1] as const) {
    const hip = j.hips[i];
    const kn = j.knees[i];
    const an = j.ankles[i];
    const to = j.toes[i];
    out.push(limb(hip, kn, 0.072 * g, 0.046 * g, P.tights, 0.03));
    out.push(ellipsoid(lerp(kn, an, 0.3), [0.042 * g, 0.075, 0.045 * g], P.tights, 0.03, axes(sub(kn, an), sub(to, an))));
    out.push(limb(kn, an, 0.04 * g, 0.022, P.tights, 0.03));
    const fd = sub(to, an);
    out.push(limb(add(an, mul(norm(fd), -0.03)), an, 0.026, 0.026, P.shoe, 0.012));
    out.push(limb(an, to, 0.028, 0.018, P.shoe, 0.02));
    // satin ribbon crossed at the ankle
    out.push(limb(add(an, [0, 0.03, 0]), add(an, [0, 0.055, 0]), 0.025, 0.023, P.shoe, 0.006));
  }

  /* ----- tulle ----- */
  if (j.tutu) {
    const t = j.tutu;
    out.push(
      bell(t.waist, norm(t.axis ?? [0, -1, 0]), t.rTop, t.rHem, t.drop, t.part ?? P.tulle, { k: 0.04, froth: 0.03, seed: t.seed ?? 0, lift: t.lift, flare: t.flare }),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ posing helpers */

/**
 * A standing pose in a local frame (feet on y = 0, facing +z, her left +x),
 * scaled to `height`; returned in world coordinates by `to`.
 */
export interface StandOptions {
  height?: number;
  /** [right, left] hands: 'hips' | 'down' | 'front' | 'up' | 'chin' | 'back' | V3 local tip */
  hands?: [Arm, Arm];
  /** weight leg and the free foot: 'parallel' | 'fourth' | 'pointe-back' */
  feet?: 'parallel' | 'fourth' | 'point-side' | 'point-back';
  /** head turn (rad, left positive) and bow (rad, down positive) */
  turn?: number;
  bow?: number;
  /** forward lean of the torso, rad */
  lean?: number;
  tutu?: Partial<TutuSpec>;
  hair?: DancerJoints['hair'];
  sash?: boolean;
  flower?: V3[];
  girth?: number;
}

export type Arm = 'hips' | 'down' | 'front' | 'up' | 'chin' | 'back' | 'barre' | 'shoe' | { elbow: V3; tip: V3 };

export function stand(to: (p: V3) => V3, toDir: (d: V3) => V3, o: StandOptions = {}): DancerJoints {
  const k = (o.height ?? 1.52) / 1.52;
  const S = (p: V3): V3 => to(mul(p, k));
  const lean = o.lean ?? 0;
  const cl = Math.cos(lean);
  const sl = Math.sin(lean);
  // torso points rotate about the waist for the lean (toward +z)
  const W: V3 = [0, 0.96, 0];
  const T = (p: V3): V3 => {
    const y = p[1] - W[1];
    const z = p[2] - W[2];
    return [p[0], W[1] + y * cl - z * sl, W[2] + y * sl + z * cl];
  };
  const neck = T([0, 1.27, -0.005]);
  const chest = T([0, 1.15, 0.005]);
  const shR = T([-0.145, 1.245, -0.01]);
  const shL = T([0.145, 1.245, -0.01]);
  const turn = o.turn ?? 0;
  const bow = o.bow ?? 0;
  const faceL: V3 = [Math.sin(turn) * Math.cos(bow), -Math.sin(bow + lean * 0.6), Math.cos(turn) * Math.cos(bow)];
  const headC: V3 = T([0, 1.385, 0.015]);
  const arm = (i: 0 | 1, a: Arm): V3[] => {
    const sx = i === 0 ? -1 : 1;
    const sh = i === 0 ? shR : shL;
    let el: V3;
    let tp: V3;
    switch (typeof a === 'string' ? a : 'custom') {
      case 'hips':
        el = T([sx * 0.27, 1.06, -0.07]);
        tp = T([sx * 0.07, 0.95, 0.06]);
        break;
      case 'front':
        el = T([sx * 0.2, 1.0, 0.1]);
        tp = T([sx * 0.04, 0.9, 0.24]);
        break;
      case 'up':
        el = [sx * 0.24, 1.5, 0.02];
        tp = [sx * 0.08, 1.74, 0.06];
        break;
      case 'chin':
        el = T([sx * 0.14, 1.05, 0.12]);
        tp = T([sx * 0.01, 1.33, 0.1]);
        break;
      case 'back':
        el = T([sx * 0.22, 1.03, -0.1]);
        tp = T([sx * 0.02, 0.92, -0.14]);
        break;
      case 'barre':
        el = [sx * 0.22, 1.08, 0.2];
        tp = [sx * 0.13, 1.06, 0.42];
        break;
      case 'shoe':
        el = [sx * 0.16, 0.6, 0.3];
        tp = [sx * 0.12, 0.2, 0.52];
        break;
      case 'down':
        el = T([sx * 0.2, 0.98, -0.02]);
        tp = T([sx * 0.2, 0.66, 0.03]);
        break;
      default: {
        const c = a as { elbow: V3; tip: V3 };
        el = c.elbow;
        tp = c.tip;
      }
    }
    const wr = lerp(el, tp, 0.6);
    return [sh, el, wr, tp].map((p) => S(p));
  };
  const hands = o.hands ?? ['hips', 'hips'];
  const aR = arm(0, hands[0]);
  const aL = arm(1, hands[1]);
  const feet = o.feet ?? 'fourth';
  let fR: [V3, V3, V3]; // knee, ankle, toe
  let fL: [V3, V3, V3];
  if (feet === 'parallel') {
    fR = [[-0.085, 0.47, 0.02], [-0.09, 0.075, 0], [-0.13, 0.02, 0.15]];
    fL = [[0.085, 0.47, 0.02], [0.09, 0.075, 0], [0.13, 0.02, 0.15]];
  } else if (feet === 'point-side') {
    fR = [[-0.08, 0.47, 0.01], [-0.08, 0.075, 0], [-0.17, 0.02, 0.12]];
    fL = [[0.2, 0.46, 0.0], [0.38, 0.09, 0.0], [0.52, 0.015, 0.02]];
  } else if (feet === 'point-back') {
    fR = [[-0.07, 0.47, 0.02], [-0.07, 0.075, 0], [-0.15, 0.02, 0.13]];
    fL = [[0.08, 0.45, -0.12], [0.1, 0.11, -0.32], [0.11, 0.015, -0.44]];
  } else {
    fR = [[-0.08, 0.47, 0.03], [-0.07, 0.075, 0.02], [-0.18, 0.02, 0.14]];
    fL = [[0.09, 0.47, -0.02], [0.08, 0.075, -0.1], [0.2, 0.02, 0.0]];
  }
  const tutu = o.tutu ?? {};
  return {
    head: S(headC),
    face: toDir(faceL),
    headH: 0.2 * k,
    neck: S(neck),
    chest: S(chest),
    waist: S(W),
    pelvis: S([0, 0.86, -0.01]),
    shoulders: [S(shR), S(shL)],
    elbows: [aR[1], aL[1]],
    wrists: [aR[2], aL[2]],
    tips: [aR[3], aL[3]],
    hips: [S([-0.075, 0.84, 0]), S([0.075, 0.84, 0])],
    knees: [S(fR[0]), S(fL[0])],
    ankles: [S(fR[1]), S(fL[1])],
    toes: [S(fR[2]), S(fL[2])],
    tutu: {
      waist: S([0, 0.95, 0]),
      axis: toDir([0, -1, 0]),
      rTop: 0.11 * k,
      rHem: (tutu.rHem ?? 0.38) * k,
      drop: (tutu.drop ?? 0.37) * k,
      lift: tutu.lift,
      seed: tutu.seed ?? 0,
    },
    hair: o.hair ?? { style: 'knot' },
    sash: o.sash ?? true,
    flower: o.flower,
    girth: o.girth,
  };
}

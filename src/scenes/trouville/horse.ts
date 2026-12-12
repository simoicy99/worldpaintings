import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { fbm, frames, ringPoint, Sculpt, smoothstep, vnoise, type Station } from './sculpt';

/**
 * The harnessed horse and its rider, sculpted as closed lofts in the painter's
 * calibrated plane: barrel from breast to dock, neck and lowered head, four
 * jointed legs in different poses, tail, mane, ears, bridle, harness, and the
 * rider astride. Nothing is projected onto them — Boudin's bay, rust lights
 * and blue smock are brushed into the forms, so no second silhouette of a leg,
 * strap or coat can slide across them as the walker moves.
 */
export const HORSE_DEPTH = 17.5;

type V3 = [number, number, number];

/** [u, v, half-height in v, half-width in metres] from breast to dock */
const BODY: Array<[number, number, number, number]> = [
  [0.5165, 0.722, 0.016, 0.09],
  [0.522, 0.708, 0.036, 0.17],
  [0.529, 0.702, 0.046, 0.22],
  [0.538, 0.705, 0.047, 0.26],
  [0.548, 0.709, 0.047, 0.29],
  [0.56, 0.714, 0.045, 0.31],
  [0.575, 0.717, 0.044, 0.31],
  [0.588, 0.7185, 0.0415, 0.3],
  [0.597, 0.7225, 0.0375, 0.28],
  [0.604, 0.729, 0.03, 0.22],
  [0.608, 0.736, 0.018, 0.13],
  [0.6098, 0.74, 0.006, 0.04],
];

/** [u, v, half-thickness in v, half-width in metres] from shoulder to muzzle */
const NECK: Array<[number, number, number, number]> = [
  [0.54, 0.7, 0.04, 0.22],
  [0.531, 0.686, 0.036, 0.19],
  [0.521, 0.673, 0.029, 0.145],
  [0.51, 0.664, 0.023, 0.11],
  [0.5, 0.659, 0.018, 0.095],
  [0.4915, 0.662, 0.0155, 0.09],
  [0.4865, 0.672, 0.014, 0.088],
  [0.4855, 0.688, 0.0122, 0.074],
  [0.4865, 0.704, 0.0105, 0.06],
  [0.489, 0.717, 0.009, 0.052],
  [0.4915, 0.7255, 0.006, 0.04],
  [0.4925, 0.7285, 0.002, 0.02],
];

/**
 * Legs from the hoof up: [toward the rump, height, toward the midline, fore-aft radius, lateral radius].
 * Each stands differently: the near fore bears weight, the far fore is a little
 * over at the knee, the near hind is square and the far hind rests on its toe.
 */
type LegStation = [number, number, number, number, number];
const NEAR_FORE: LegStation[] = [
  [-0.025, 0.0, 0.0, 0.064, 0.056],
  [-0.015, 0.05, 0.0, 0.055, 0.049],
  [0.0, 0.09, 0.0, 0.046, 0.042],
  [0.02, 0.14, 0.005, 0.034, 0.03],
  [0.028, 0.2, 0.01, 0.044, 0.038],
  [0.022, 0.31, 0.014, 0.03, 0.026],
  [0.012, 0.4, 0.018, 0.032, 0.028],
  [0.0, 0.47, 0.022, 0.048, 0.041],
  [-0.005, 0.56, 0.028, 0.047, 0.04],
  [-0.015, 0.68, 0.036, 0.066, 0.05],
  [-0.03, 0.82, 0.045, 0.094, 0.064],
  [-0.02, 0.98, 0.055, 0.11, 0.07],
];
const FAR_FORE: LegStation[] = [
  [-0.03, 0.0, 0.0, 0.064, 0.056],
  [-0.02, 0.05, 0.0, 0.055, 0.049],
  [-0.008, 0.09, 0.0, 0.046, 0.042],
  [0.0, 0.145, 0.005, 0.034, 0.03],
  [-0.005, 0.205, 0.01, 0.044, 0.038],
  [-0.03, 0.31, 0.014, 0.03, 0.026],
  [-0.055, 0.4, 0.018, 0.032, 0.028],
  [-0.075, 0.465, 0.022, 0.049, 0.041],
  [-0.06, 0.56, 0.028, 0.047, 0.04],
  [-0.04, 0.68, 0.036, 0.066, 0.05],
  [-0.03, 0.82, 0.045, 0.094, 0.064],
  [-0.01, 0.98, 0.055, 0.11, 0.07],
];
const NEAR_HIND: LegStation[] = [
  [-0.03, 0.0, 0.0, 0.066, 0.056],
  [-0.02, 0.05, 0.0, 0.056, 0.049],
  [-0.005, 0.09, 0.0, 0.047, 0.042],
  [0.02, 0.145, 0.004, 0.035, 0.031],
  [0.03, 0.21, 0.008, 0.046, 0.039],
  [0.04, 0.34, 0.012, 0.033, 0.028],
  [0.055, 0.46, 0.016, 0.037, 0.03],
  [0.075, 0.57, 0.02, 0.058, 0.04],
  [0.04, 0.66, 0.026, 0.06, 0.045],
  [-0.02, 0.78, 0.034, 0.082, 0.058],
  [-0.09, 0.92, 0.044, 0.125, 0.078],
  [-0.06, 1.08, 0.06, 0.15, 0.09],
];
const FAR_HIND: LegStation[] = [
  [-0.035, 0.012, 0.0, 0.03, 0.05],
  [-0.01, 0.045, 0.0, 0.05, 0.052],
  [0.03, 0.085, 0.0, 0.05, 0.045],
  [0.06, 0.125, 0.004, 0.038, 0.033],
  [0.088, 0.185, 0.008, 0.046, 0.039],
  [0.1, 0.31, 0.012, 0.033, 0.028],
  [0.108, 0.45, 0.016, 0.037, 0.03],
  [0.115, 0.575, 0.02, 0.058, 0.04],
  [0.07, 0.67, 0.026, 0.06, 0.045],
  [0.0, 0.79, 0.034, 0.082, 0.058],
  [-0.075, 0.93, 0.044, 0.125, 0.078],
  [-0.05, 1.08, 0.06, 0.15, 0.09],
];

const lin = (hex: string) => new THREE.Color(hex);
const BAY = lin('#3e2819');
const DARK = lin('#150e0b');
const RED = lin('#5a341d');
const POINT = lin('#15100d');
const HOOF = lin('#100d0b');
const CORONET = lin('#2b241d');
const LEATHER = lin('#120e0b');
const BRASS = lin('#5d4a26');

export interface HorseParts {
  group: THREE.Group;
  /** where each shaft passes the flank, and its end beside the collar: near side, far side */
  hip: [THREE.Vector3, THREE.Vector3];
  tip: [THREE.Vector3, THREE.Vector3];
  /** collar and saddle points the straps are made fast to */
  collar: [THREE.Vector3, THREE.Vector3];
  /** the four hooves on the sand */
  hooves: THREE.Vector3[];
}

/** half the distance between the shafts, metres: clear of the barrel */
const SHAFT_Z = 0.37;

export function buildHorseBody(a: AtelierContext): HorseParts {
  const D = HORSE_DEPTH;
  const group = a.group('horse');
  const mPerV = a.pixel(0.55, 0.7, D).distanceTo(a.pixel(0.55, 0.701, D)) * 1000;
  const station = ([u, v, r, w]: [number, number, number, number]): Station => ({ c: a.pixel(u, v, D), rn: r * mPerV, rz: w });
  const body = BODY.map(station);
  const neck = NECK.map(station);

  const tmp = new THREE.Color();
  const LIGHT = lin('#7a4a26');
  /** Bay coat in strokes that follow the hair: dark saddle and points, rust lights along the quarters and crest. */
  const coat = (p: THREE.Vector3): THREE.Color => {
    const blotch = fbm(p.x * 2.6, p.y * 3.4, p.z * 2.6);
    const dab = vnoise(p.x * 7 + p.y * 4, p.y * 15, p.z * 7);
    tmp.copy(BAY).lerp(DARK, smoothstep(0.42, 0.68, blotch));
    tmp.lerp(RED, 0.85 * smoothstep(0.45, 0.7, vnoise(p.x * 2 + 11, p.y * 3, p.z * 2 + 4)));
    tmp.lerp(LIGHT, 0.6 * smoothstep(0.62, 0.85, dab) * smoothstep(0.9, 1.25, p.y));
    tmp.lerp(POINT, smoothstep(0.74, 0.48, p.y));
    return tmp.multiplyScalar(0.7 + 0.6 * vnoise(p.x * 13 + p.y * 9, p.y * 26, p.z * 13)).clone();
  };
  const flat = (c: THREE.Color) => () => c;
  const hair = (p: THREE.Vector3): THREE.Color => tmp.copy(POINT).lerp(BAY, 0.8 * smoothstep(0.55, 0.85, vnoise(p.x * 22, p.y * 7, p.z * 22))).clone();

  const s = new Sculpt();
  s.tube(body, 30, coat);
  s.tube(neck, 24, (p, i) => (i >= 9 ? coat(p).lerp(POINT, 0.6) : coat(p)));

  // legs: hoof wall, coronet, black points rising into the coat
  const legTint = (p: THREE.Vector3, i: number): THREE.Color => {
    if (i <= 1) return HOOF;
    if (i === 2) return CORONET;
    return coat(p);
  };
  const hooves: THREE.Vector3[] = [];
  const leg = (u: number, side: 1 | -1, off: number, spec: LegStation[]): void => {
    const g = a.pixel(u, 0.82, D - side * off);
    g.y = a.ground(g.x, g.z);
    hooves.push(g.clone());
    s.tube(
      spec.map(([dx, y, dz, rn, rz]) => ({ c: new THREE.Vector3(g.x + dx, g.y + y, g.z - side * dz), rn, rz })),
      14,
      legTint,
    );
  };
  leg(0.5313, 1, 0.2, NEAR_FORE);
  leg(0.5445, -1, 0.2, FAR_FORE);
  leg(0.5877, 1, 0.22, NEAR_HIND);
  leg(0.5994, -1, 0.22, FAR_HIND);

  // tail falling from the dock, a little to the far side
  const tail: Array<[number, number, number, number]> = [
    [0.6072, 0.703, 0.05, 0.0],
    [0.6092, 0.714, 0.058, 0.01],
    [0.611, 0.733, 0.062, 0.03],
    [0.6122, 0.757, 0.055, 0.045],
    [0.6126, 0.781, 0.038, 0.05],
    [0.612, 0.799, 0.012, 0.045],
  ];
  s.tube(
    tail.map(([u, v, r, dz]) => ({ c: a.pixel(u, v, D + dz), rn: r, rz: r * 0.8 })),
    12,
    hair,
  );
  for (let i = 0; i < 9; i++) {
    const [u, v, r, dz] = tail[2 + (i % 2)];
    const root = a.pixel(u - 0.002, v - 0.012, D + dz);
    const th = (i / 9) * Math.PI * 2;
    s.tube(
      [
        { c: root, rn: 0.028, rz: 0.028 },
        { c: a.pixel(u + 0.001, v + 0.022, D + dz).add(new THREE.Vector3(Math.cos(th) * r, 0, Math.sin(th) * r)), rn: 0.02, rz: 0.02 },
        { c: a.pixel(u + 0.0012 * (i % 3), v + 0.05 + 0.006 * (i % 4), D + dz).add(new THREE.Vector3(Math.cos(th) * r * 0.6, 0, Math.sin(th) * r * 0.6)), rn: 0.002, rz: 0.002 },
      ],
      5,
      hair,
    );
  }

  // mane along the crest, forelock, ears
  const nf = frames(neck);
  const crest = (i: number, lift: number): THREE.Vector3 => {
    const up = ringPoint(neck[i], nf[i], 0, 1);
    const dn = ringPoint(neck[i], nf[i], Math.PI, 1);
    const top = up.y > dn.y ? up : dn;
    return top.add(new THREE.Vector3(0, lift, 0));
  };
  s.tube(
    [1, 2, 3, 4].map((i) => ({ c: crest(i, -0.01).add(new THREE.Vector3(0, 0, -0.02)), rn: 0.07 - i * 0.005, rz: 0.055 })),
    10,
    hair,
  );
  // locks falling from the crest down both sides of the neck, heavier on the painter's side
  for (let i = 0; i < 26; i++) {
    const t = 0.6 + (i / 25) * 4.4;
    const i0 = Math.floor(t);
    const root = crest(i0, 0).lerp(crest(Math.min(neck.length - 1, i0 + 1), 0), t - i0);
    const side = i % 4 === 3 ? -1 : 1;
    const w = (neck[i0].rz + (neck[i0 + 1].rz - neck[i0].rz) * (t - i0)) * side;
    const fall = 0.14 + 0.14 * vnoise(i * 1.7, 3.1);
    s.tube(
      [
        { c: root.clone().add(new THREE.Vector3(0, 0.02, side * 0.02)), rn: 0.035, rz: 0.028 },
        { c: root.clone().add(new THREE.Vector3(0.03, -fall * 0.45, w * 0.95)), rn: 0.038, rz: 0.022 },
        { c: root.clone().add(new THREE.Vector3(0.05 + 0.03 * vnoise(i, 9), -fall, w * 1.05)), rn: 0.004, rz: 0.004 },
      ],
      6,
      hair,
    );
  }
  const poll = crest(4, 0);
  const browA = ringPoint(neck[6], nf[6], 0, 1);
  const browB = ringPoint(neck[6], nf[6], Math.PI, 1);
  const brow = browA.x < browB.x ? browA : browB; // the face looks toward -X
  s.tube(
    [
      { c: poll.clone().add(new THREE.Vector3(0.01, -0.01, 0)), rn: 0.035, rz: 0.04 },
      { c: poll.clone().lerp(brow, 0.6).add(new THREE.Vector3(-0.01, 0.0, 0)), rn: 0.03, rz: 0.035 },
      { c: brow.clone().add(new THREE.Vector3(-0.012, -0.02, 0)), rn: 0.012, rz: 0.02 },
    ],
    6,
    flat(POINT),
  );
  for (const side of [1, -1]) {
    const base = poll.clone().add(new THREE.Vector3(0.015, -0.02, side * 0.055));
    const tipE = base.clone().add(new THREE.Vector3(-0.035, 0.16, side * 0.035));
    s.tube(
      [
        { c: base, rn: 0.036, rz: 0.028 },
        { c: base.clone().lerp(tipE, 0.45), rn: 0.034, rz: 0.022 },
        { c: base.clone().lerp(tipE, 0.85), rn: 0.016, rz: 0.012 },
        { c: tipE, rn: 0.003, rz: 0.003 },
      ],
      6,
      (p) => coat(p).lerp(POINT, 0.5),
    );
  }

  // bridle: noseband, browband and crownpiece, cheek straps, blinkers, bit rings
  const ring = (st: Station[], fr: ReturnType<typeof frames>, i: number, scale: number, n = 14): THREE.Vector3[] =>
    Array.from({ length: n }, (_, k) => ringPoint(st[i], fr[i], (k / n) * Math.PI * 2, scale));
  s.cord(ring(neck, nf, 8, 1.1), 0.012, LEATHER, true);
  s.cord(ring(neck, nf, 5, 1.07), 0.012, LEATHER, true);
  for (const th of [Math.PI / 2, -Math.PI / 2]) {
    const top = ringPoint(neck[5], nf[5], th, 1.07);
    const eye = ringPoint(neck[6], nf[6], th, 1.06);
    const low = ringPoint(neck[8], nf[8], th, 1.1);
    const bit = ringPoint(neck[9], nf[9], th, 1.12);
    s.cord([top, eye, ringPoint(neck[7], nf[7], th, 1.07), low, bit], 0.01, LEATHER);
    // blinker: a leather cup beside the eye
    const out = nf[6].b.clone().multiplyScalar(Math.sign(Math.sin(th)));
    s.tube(
      [
        { c: eye.clone().addScaledVector(out, 0.002), rn: 0.052, rz: 0.045 },
        { c: eye.clone().addScaledVector(out, 0.022), rn: 0.05, rz: 0.043 },
      ],
      8,
      flat(LEATHER),
    );
    s.tube(
      [
        { c: bit.clone().addScaledVector(out, 0.004), rn: 0.024, rz: 0.024 },
        { c: bit.clone().addScaledVector(out, 0.016), rn: 0.024, rz: 0.024 },
      ],
      8,
      flat(BRASS),
    );
  }

  // harness: padded collar, girth, hip strap, breeching round the quarters
  const bf = frames(body);
  s.cord(ring(neck, nf, 1, 1.09, 18), 0.05, LEATHER, true, 8);
  s.cord(ring(body, bf, 5, 1.0, 18), 0.022, LEATHER, true);
  s.cord(ring(body, bf, 8, 1.0, 18), 0.016, LEATHER, true);
  const breech: THREE.Vector3[] = [];
  for (const i of [6, 7, 8, 9, 10]) breech.push(ringPoint(body[i], bf[i], Math.PI / 2 - 0.25, 1.02));
  for (const i of [10, 9, 8, 7, 6]) breech.push(ringPoint(body[i], bf[i], -Math.PI / 2 + 0.25, 1.02));
  s.cord(breech, 0.02, LEATHER);

  // saddle cloth over the back, girth under the belly
  const cloth = lin('#1d242b');
  s.tube(
    [3, 4, 5, 6].map((i) => ({ c: body[i].c.clone(), rn: body[i].rn * 1.035, rz: body[i].rz * 1.035 })),
    30,
    (p) => (p.y > body[5].c.y - 0.02 ? tmp.copy(cloth).multiplyScalar(0.75 + 0.6 * vnoise(p.x * 11, p.y * 11, p.z * 11)).clone() : coat(p)),
    { caps: false },
  );

  // the rider in the blue smock, astride, hands on the reins
  const smock = (p: THREE.Vector3): THREE.Color =>
    tmp.copy(lin('#1f3140')).lerp(lin('#3a5566'), smoothstep(0.45, 0.8, vnoise(p.x * 6, p.y * 9, p.z * 6))).multiplyScalar(0.75 + 0.5 * vnoise(p.x * 17, p.y * 24, p.z * 17)).clone();
  const trousers = lin('#1c1f23');
  const skinTone = lin('#8c654c');
  const straw = (p: THREE.Vector3): THREE.Color => tmp.copy(lin('#8a6c3a')).multiplyScalar(0.65 + 0.7 * vnoise(p.x * 30, p.y * 30, p.z * 30)).clone();
  const P = (u: number, v: number, z = 0): THREE.Vector3 => a.pixel(u, v, D - z);
  s.tube(
    [
      { c: P(0.565, 0.68), rn: 0.23, rz: 0.29 },
      { c: P(0.5655, 0.665), rn: 0.25, rz: 0.3 },
      { c: P(0.5645, 0.648), rn: 0.23, rz: 0.27 },
      { c: P(0.5615, 0.633), rn: 0.19, rz: 0.24 },
      { c: P(0.5605, 0.6235), rn: 0.1, rz: 0.13 },
    ],
    20,
    smock,
  );
  s.tube([{ c: P(0.5605, 0.626), rn: 0.055, rz: 0.055 }, { c: P(0.5605, 0.616), rn: 0.05, rz: 0.05 }], 8, flat(skinTone));
  s.tube(
    [
      { c: P(0.5602, 0.62), rn: 0.05, rz: 0.06 },
      { c: P(0.5605, 0.612), rn: 0.1, rz: 0.095 },
      { c: P(0.561, 0.603), rn: 0.085, rz: 0.08 },
    ],
    12,
    (p) => (p.x < P(0.5605, 0.61).x ? skinTone : lin('#33251b')),
  );
  s.tube(
    [
      { c: P(0.5608, 0.6035), rn: 0.16, rz: 0.17 },
      { c: P(0.5609, 0.6005), rn: 0.155, rz: 0.165 },
      { c: P(0.561, 0.5985), rn: 0.09, rz: 0.095 },
      { c: P(0.5612, 0.592), rn: 0.078, rz: 0.082 },
      { c: P(0.5612, 0.5885), rn: 0.02, rz: 0.02 },
    ],
    14,
    straw,
  );
  const hands: THREE.Vector3[] = [];
  for (const sgn of [1, -1]) {
    const hand = P(0.547, 0.668, sgn * 0.12);
    hands.push(hand);
    s.tube([{ c: P(0.561, 0.637, sgn * 0.22), rn: 0.085, rz: 0.085 }, { c: P(0.5585, 0.664, sgn * 0.33), rn: 0.06, rz: 0.06 }, { c: hand, rn: 0.042, rz: 0.042 }], 8, smock);
    s.tube([{ c: hand, rn: 0.042, rz: 0.04 }, { c: P(0.5445, 0.6695, sgn * 0.11), rn: 0.025, rz: 0.025 }], 8, flat(skinTone));
    s.tube([{ c: P(0.5665, 0.675, sgn * 0.17), rn: 0.12, rz: 0.11 }, { c: P(0.5505, 0.694, sgn * 0.36), rn: 0.095, rz: 0.08 }], 10, flat(trousers));
    s.tube([{ c: P(0.5505, 0.694, sgn * 0.36), rn: 0.09, rz: 0.076 }, { c: P(0.5635, 0.748, sgn * 0.36), rn: 0.055, rz: 0.05 }], 10, flat(trousers));
    s.tube([{ c: P(0.5655, 0.748, sgn * 0.36), rn: 0.05, rz: 0.05 }, { c: P(0.5625, 0.757, sgn * 0.36), rn: 0.055, rz: 0.05 }, { c: P(0.5575, 0.759, sgn * 0.36), rn: 0.03, rz: 0.035 }], 8, flat(POINT));
  }

  // reins from each bit ring, along the neck, into the rider's hands
  [1, -1].forEach((sgn, i) => {
    const th = (sgn * Math.PI) / 2;
    s.cord([ringPoint(neck[9], nf[9], th, 1.14), ringPoint(neck[4], nf[4], th, 1.5).add(new THREE.Vector3(0, -0.06, 0)), ringPoint(neck[1], nf[1], th, 1.2).add(new THREE.Vector3(0, 0.08, 0)), hands[i]], 0.011, LEATHER);
  });

  const coatMat = a.material('#ffffff');
  coatMat.vertexColors = true;
  coatMat.roughness = 1;
  const sculpted = new THREE.Mesh(s.geometry(), coatMat);
  sculpted.name = 'horse:sculpted body, legs, rider and tack';
  sculpted.castShadow = true;
  sculpted.receiveShadow = true;
  sculpted.userData.paint = true; // keep the vertex colours: not merged with plain parts
  group.add(sculpted);

  const side = (u: number, v: number, sgn: number): THREE.Vector3 => a.pixel(u, v, D - sgn * SHAFT_Z);
  return {
    group,
    hip: [side(0.598, 0.713, 1), side(0.598, 0.713, -1)],
    tip: [side(0.527, 0.709, 1), side(0.527, 0.709, -1)],
    collar: [ringPoint(neck[1], nf[1], Math.PI / 2, 1.14), ringPoint(neck[1], nf[1], -Math.PI / 2, 1.14)],
    hooves,
  };
}

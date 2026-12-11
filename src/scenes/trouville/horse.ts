import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { fbm, frames, ringPoint, Sculpt, skin, smoothstep, vnoise, type Station } from './sculpt';

/**
 * The harnessed horse, sculpted as closed lofts in the painter's calibrated
 * plane: barrel from breast to dock, neck and lowered head, four jointed legs
 * in different poses, tail, mane, ears, bridle and harness. The painter's side
 * of the body carries the original; everything else is a variegated bay coat.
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
  /** attach points of the shafts at the flanks: near side, far side */
  hip: [THREE.Vector3, THREE.Vector3];
  tip: [THREE.Vector3, THREE.Vector3];
}

export function buildHorseBody(a: AtelierContext, paint: THREE.Material): HorseParts {
  const D = HORSE_DEPTH;
  const group = a.group('horse');
  const mPerV = a.pixel(0.55, 0.7, D).distanceTo(a.pixel(0.55, 0.701, D)) * 1000;
  const station = ([u, v, r, w]: [number, number, number, number]): Station => ({ c: a.pixel(u, v, D), rn: r * mPerV, rz: w });
  const body = BODY.map(station);
  const neck = NECK.map(station);

  const tmp = new THREE.Color();
  /** Bay coat broken at about hand scale: darker saddle and points, redder patches on the barrel, fine brush noise. */
  const coat = (p: THREE.Vector3): THREE.Color => {
    const blotch = fbm(p.x * 2.3, p.y * 2.3, p.z * 2.3);
    const patch = vnoise(p.x * 1.2 + 11, p.y * 1.2, p.z * 1.2 + 4);
    tmp.copy(BAY).lerp(DARK, smoothstep(0.36, 0.62, blotch));
    tmp.lerp(RED, 0.7 * smoothstep(0.5, 0.78, patch));
    tmp.lerp(DARK, 0.5 * smoothstep(1.3, 1.6, p.y));
    tmp.lerp(POINT, smoothstep(0.78, 0.5, p.y));
    return tmp.multiplyScalar(0.72 + 0.56 * vnoise(p.x * 9, p.y * 9, p.z * 9)).clone();
  };
  const flat = (c: THREE.Color) => () => c;

  const s = new Sculpt();
  s.tube(body, 16, coat, { scale: 0.975 });
  s.tube(neck, 14, (p, i) => (i >= 9 ? coat(p).lerp(POINT, 0.6) : coat(p)), { scale: 0.975 });

  // legs: hoof wall, coronet, black points rising into the coat
  const legTint = (p: THREE.Vector3, i: number): THREE.Color => {
    if (i <= 1) return HOOF;
    if (i === 2) return CORONET;
    return coat(p);
  };
  const leg = (u: number, side: 1 | -1, off: number, spec: LegStation[]): void => {
    const g = a.pixel(u, 0.82, D - side * off);
    g.y = a.ground(g.x, g.z);
    s.tube(
      spec.map(([dx, y, dz, rn, rz]) => ({ c: new THREE.Vector3(g.x + dx, g.y + y, g.z - side * dz), rn, rz })),
      10,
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
    8,
    (p) => tmp.copy(POINT).multiplyScalar(0.8 + 0.5 * vnoise(p.x * 14, p.y * 5, p.z * 14)).clone(),
  );

  // mane along the crest, forelock, ears
  const nf = frames(neck);
  const crest = (i: number, lift: number): THREE.Vector3 => {
    const up = ringPoint(neck[i], nf[i], 0, 1);
    const dn = ringPoint(neck[i], nf[i], Math.PI, 1);
    const top = up.y > dn.y ? up : dn;
    return top.add(new THREE.Vector3(0, lift, 0));
  };
  s.tube(
    [1, 2, 3, 4].map((i) => ({ c: crest(i, -0.01).add(new THREE.Vector3(0, 0, -0.03)), rn: 0.05 - i * 0.004, rz: 0.035 })),
    7,
    (p) => tmp.copy(POINT).multiplyScalar(0.8 + 0.5 * vnoise(p.x * 16, p.y * 16, p.z * 6)).clone(),
  );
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

  const coatMat = a.material('#ffffff');
  coatMat.vertexColors = true;
  const sculpted = new THREE.Mesh(s.geometry(), coatMat);
  sculpted.name = 'horse:sculpted body, legs and tack';
  sculpted.castShadow = true;
  sculpted.receiveShadow = true;
  sculpted.userData.paint = true; // keep the vertex colours: not merged with plain parts
  group.add(sculpted);

  // the painter's side of barrel, neck and head carries the original
  for (const [name, st] of [['barrel', body], ['neck and head', neck]] as Array<[string, Station[]]>) {
    const m = new THREE.Mesh(skin(st, 12, -0.5, Math.PI + 0.5, a.eye), paint);
    m.name = `horse:painted ${name}`;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  const side = (u: number, v: number, sgn: number): THREE.Vector3 => a.pixel(u, v, D - sgn * 0.35);
  const hip: [THREE.Vector3, THREE.Vector3] = [side(0.604, 0.712, 1), side(0.604, 0.712, -1)];
  const tip: [THREE.Vector3, THREE.Vector3] = [side(0.528, 0.705, 1), side(0.528, 0.705, -1)];
  return { group, hip, tip };
}

export const v3 = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

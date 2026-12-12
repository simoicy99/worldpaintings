import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { P1, R1, floorAt, hitCylinder, px } from './calib';
import { near, solidMesh, type Paints } from './paint';

type UV = Array<[number, number]>;

/* Hand-traced contours in source (u, v), top-left origin, measured on 0.01 grids. */

/** left boy: wide dark hat, brown coat, papers under one arm, the other hand raised to his face */
export const BOY_L: UV = [
  [0.392, 0.757], [0.405, 0.755], [0.418, 0.759], [0.426, 0.768], [0.437, 0.776], [0.447, 0.771],
  [0.455, 0.772], [0.462, 0.778], [0.467, 0.788], [0.468, 0.804], [0.461, 0.81], [0.448, 0.816],
  [0.447, 0.838], [0.45, 0.864], [0.458, 0.89], [0.452, 0.905], [0.436, 0.912], [0.432, 0.925],
  [0.434, 0.935], [0.418, 0.938], [0.412, 0.928], [0.408, 0.912], [0.4, 0.912], [0.398, 0.932],
  [0.386, 0.937], [0.38, 0.933], [0.388, 0.925], [0.388, 0.905], [0.379, 0.898], [0.381, 0.876],
  [0.366, 0.879], [0.352, 0.852], [0.36, 0.846], [0.373, 0.85], [0.365, 0.837], [0.378, 0.81],
  [0.385, 0.8], [0.383, 0.79], [0.381, 0.775], [0.386, 0.765],
];

/** right boy: brown hat, white collar, dark cloak, one hand reaching out, the other on a small case */
export const BOY_R: UV = [
  [0.467, 0.771], [0.492, 0.762], [0.508, 0.765], [0.512, 0.777], [0.522, 0.784], [0.523, 0.792],
  [0.512, 0.798], [0.513, 0.809], [0.522, 0.816], [0.535, 0.837], [0.546, 0.861], [0.552, 0.884],
  [0.536, 0.894], [0.513, 0.898], [0.513, 0.921], [0.515, 0.929], [0.491, 0.932], [0.485, 0.921],
  [0.482, 0.898], [0.482, 0.876], [0.478, 0.86], [0.462, 0.859], [0.46, 0.852], [0.469, 0.846],
  [0.477, 0.837], [0.482, 0.832], [0.482, 0.805], [0.484, 0.802], [0.482, 0.799], [0.471, 0.792],
  [0.468, 0.784], [0.467, 0.776],
];

/** the pale spaniel at P2: head left, plumed tail curled up over its back */
export const DOG: UV = [
  [0.75, 0.817], [0.756, 0.81], [0.764, 0.805], [0.775, 0.803], [0.786, 0.807], [0.805, 0.808],
  [0.822, 0.812], [0.832, 0.817], [0.84, 0.813], [0.852, 0.814], [0.862, 0.818], [0.86, 0.826],
  [0.852, 0.83], [0.86, 0.836], [0.858, 0.845], [0.846, 0.85], [0.842, 0.862], [0.836, 0.868],
  [0.83, 0.866], [0.832, 0.85], [0.818, 0.848], [0.805, 0.85], [0.806, 0.865], [0.8, 0.868],
  [0.794, 0.866], [0.792, 0.85], [0.785, 0.838], [0.778, 0.828], [0.766, 0.824], [0.757, 0.822],
];

/** the small brown dog running across the paving */
export const SMALL_DOG: UV = [
  [0.602, 0.795], [0.608, 0.788], [0.616, 0.786], [0.622, 0.791], [0.64, 0.792], [0.66, 0.795],
  [0.672, 0.798], [0.683, 0.803], [0.684, 0.812], [0.676, 0.817], [0.672, 0.81], [0.662, 0.806],
  [0.645, 0.806], [0.628, 0.806], [0.616, 0.81], [0.606, 0.808], [0.61, 0.802],
];

/** man in black with a tall hat */
export const MAN_A: UV = [
  [0.698, 0.695], [0.704, 0.684], [0.716, 0.681], [0.728, 0.683], [0.735, 0.69], [0.737, 0.698],
  [0.744, 0.703], [0.75, 0.712], [0.752, 0.74], [0.75, 0.77], [0.745, 0.782], [0.742, 0.8],
  [0.735, 0.805], [0.725, 0.8], [0.715, 0.806], [0.708, 0.803], [0.712, 0.785], [0.705, 0.775],
  [0.702, 0.74], [0.698, 0.72], [0.7, 0.705],
];

/** grey-bearded man in a brown coat */
export const MAN_B: UV = [
  [0.742, 0.695], [0.746, 0.686], [0.756, 0.683], [0.768, 0.685], [0.772, 0.694], [0.765, 0.698],
  [0.768, 0.705], [0.782, 0.71], [0.789, 0.725], [0.79, 0.75], [0.785, 0.775], [0.782, 0.79],
  [0.78, 0.8], [0.77, 0.801], [0.762, 0.8], [0.756, 0.79], [0.752, 0.78], [0.75, 0.75],
  [0.748, 0.71], [0.752, 0.7],
];

/** far left: a man in a red-brown coat */
export const LEFT_MAN: UV = [
  [0.012, 0.7], [0.022, 0.688], [0.036, 0.69], [0.042, 0.705], [0.048, 0.725], [0.046, 0.75],
  [0.04, 0.772], [0.03, 0.776], [0.02, 0.775], [0.01, 0.77], [0.004, 0.745], [0.004, 0.72],
];

/** far left: a woman in black with a child at her side */
export const LEFT_WOMAN: UV = [
  [0.066, 0.705], [0.072, 0.696], [0.082, 0.697], [0.086, 0.708], [0.094, 0.72], [0.1, 0.733],
  [0.108, 0.738], [0.112, 0.755], [0.11, 0.776], [0.095, 0.778], [0.075, 0.78], [0.062, 0.776],
  [0.06, 0.75], [0.062, 0.722],
];

/** the hatchment on P1 (black-framed lozenge) */
export const HATCH: UV = [
  [0.544, 0.277], [0.606, 0.348], [0.537, 0.407], [0.475, 0.337],
];

/** armorial pennant hanging in the left nave */
export const PENNANT: UV = [
  [0.195, 0.157], [0.249, 0.145], [0.248, 0.17], [0.245, 0.2], [0.239, 0.232], [0.229, 0.25],
  [0.222, 0.252], [0.212, 0.232], [0.203, 0.2], [0.197, 0.175],
];

export interface Figures {
  boyL: THREE.Group;
  boyR: THREE.Group;
  dog: THREE.Group;
  hatch: THREE.Group;
  depths: { boyL: number; dog: number; hatch: number };
}

/** depth (forward distance) of the floor under a source point */
const footDepth = (u: number, v: number) => -floorAt(u, v).z;

/** a hat brim as a thin flattened disc, centred on a source point at a depth */
function brim(a: AtelierContext, parent: THREE.Group, name: string, u: number, v: number, d: number, r: number, color: string, tilt = 0): void {
  const p = px(u, v, d);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.96, 0.018, 24), a.material(color));
  m.name = name;
  m.position.copy(p);
  m.rotation.z = tilt;
  m.castShadow = true;
  parent.add(m);
}

export function buildFigures(a: AtelierContext, paints: Paints): Figures {
  // ---- the two boys, at the foot of P1 (their feet at v 0.935 / 0.929)
  const dL = footDepth(0.41, 0.937) - 0.12;
  const dR = footDepth(0.497, 0.929) - 0.12;
  const boyL = a.relief({ name: 'boy-left', outline: BOY_L, depth: dL, thickness: 0.34, color: '#4a3b2b', shape: 'cloth' });
  const boyR = a.relief({ name: 'boy-right', outline: BOY_R, depth: dR, thickness: 0.32, color: '#3d2c22', shape: 'cloth' });
  // brims kept inside the painted hats, in the figure's own plane (its paint covers them at the opening)
  brim(a, boyL, 'boy-left:brim', 0.41, 0.783, dL, 0.125, '#1f1c1a', 0.12);
  brim(a, boyR, 'boy-right:brim', 0.495, 0.788, dR, 0.115, '#4a3426', -0.18);
  // their shoes, set on the paving, and the far legs behind the coats
  for (const [g, u, d, col] of [
    [boyL, 0.392, dL, '#1d1a17'],
    [boyL, 0.425, dL, '#1d1a17'],
    [boyR, 0.5, dR, '#211d19'],
  ] as Array<[THREE.Group, number, number, string]>) {
    const f = floorAt(u, 0.934);
    const s = f.clone().multiplyScalar(d / -f.z);
    a.ellipsoid(`${g.name}:shoe`, [s.x, 0.04, s.z - 0.04], [0.05, 0.04, 0.1], col, g);
    a.limb(`${g.name}:far-leg`, [s.x + 0.02, 0.06, s.z - 0.12], [s.x + 0.02, 0.42, s.z - 0.1], 0.05, 0.06, '#3a3128', g);
  }
  // the paper the left boy holds out
  const paper = px(0.362, 0.862, dL - 0.08);
  a.box('boy-left:paper', [paper.x, paper.y, paper.z], [0.08, 0.11, 0.006], '#d9d3c5', boyL).rotation.set(0.2, 0.5, -0.6);

  // ---- the pale spaniel at P2's plinth
  const dDog = footDepth(0.8, 0.866) - 0.04;
  const dog = a.relief({ name: 'dog', outline: DOG, depth: dDog, thickness: 0.3, color: '#cfc5b3', shape: 'rounded' });
  // the far pair of legs, behind the painted near pair (round from the side, hidden at the opening)
  for (const [u, v0, off] of [
    [0.803, 0.846, 0.09],
    [0.842, 0.85, 0.09],
  ] as Array<[number, number, number]>) {
    const top = px(u, v0, dDog + off);
    const foot = px(u, 0.866, dDog + off);
    a.limb('dog:leg', [top.x, top.y, top.z], [foot.x, 0.01, foot.z], 0.032, 0.022, '#d6cdbc', dog);
  }
  const tail = new THREE.CatmullRomCurve3([px(0.838, 0.82, dDog + 0.05), px(0.85, 0.814, dDog + 0.06), px(0.862, 0.818, dDog + 0.04), px(0.858, 0.83, dDog)]);
  const tailMesh = new THREE.Mesh(new THREE.TubeGeometry(tail, 12, 0.035, 6, false), a.material('#bfa98a'));
  tailMesh.name = 'dog:tail';
  tailMesh.castShadow = true;
  dog.add(tailMesh);
  const ear = px(0.77, 0.815, dDog - 0.06);
  a.ellipsoid('dog:ear', [ear.x, ear.y, ear.z], [0.04, 0.07, 0.025], '#7a5235', dog);

  // ---- the small dog, the two men, the far group
  const dSmall = footDepth(0.64, 0.814) - 0.05;
  const sd = a.relief({ name: 'small-dog', outline: SMALL_DOG, depth: dSmall, thickness: 0.22, color: '#6b3f25', shape: 'rounded' });
  for (const [u, off] of [
    [0.618, 0.06],
    [0.682, 0.06],
  ] as Array<[number, number]>) {
    const top = px(u, 0.806, dSmall + off);
    const foot = px(u + (u > 0.65 ? 0.004 : -0.004), 0.814, dSmall + off);
    a.limb('small-dog:leg', [top.x, top.y, top.z], [foot.x, 0.01, foot.z], 0.022, 0.016, '#5a3420', sd);
  }
  const dA = footDepth(0.725, 0.805) - 0.1;
  const dB = footDepth(0.77, 0.801) - 0.1;
  buildManInBlack(a, paints, dA);
  const manB = a.relief({ name: 'man-in-brown', outline: MAN_B, depth: dB, thickness: 0.4, color: '#4a3223', shape: 'cloth' });
  brim(a, manB, 'man-in-brown:brim', 0.757, 0.694, dB, 0.17, '#161412');
  const dLM = footDepth(0.03, 0.775) - 0.08;
  const dLW = footDepth(0.08, 0.778) - 0.08;
  a.relief({ name: 'far-man', outline: LEFT_MAN, depth: dLM, thickness: 0.38, color: '#5a2e22', shape: 'cloth' });
  a.relief({ name: 'far-woman-and-child', outline: LEFT_WOMAN, depth: dLW, thickness: 0.42, color: '#1d1b19', shape: 'cloth' });

  // ---- the hatchment, hung flat on P1 by a cord from a hook
  const front = hitCylinder(0.54, 0.342, P1, R1);
  const dH = -front.z - 0.05;
  const hatch = a.relief({ name: 'hatchment', outline: HATCH, depth: dH, thickness: 0.07, color: '#141210', shape: 'hard', relief: 0.5, base: false });
  const corner = px(0.544, 0.277, dH);
  const hook = hitCylinder(0.545, 0.262, P1, R1);
  a.limb('hatchment:cord-l', [corner.x - 0.02, corner.y, corner.z], [hook.x, hook.y, hook.z], 0.008, 0.008, '#2a2420', hatch);
  a.ellipsoid('hatchment:hook', [hook.x, hook.y, hook.z], [0.025, 0.025, 0.025], '#3a3430', hatch);

  return { boyL, boyR, dog, hatch, depths: { boyL: dL, dog: dDog, hatch: dH } };
}

/**
 * The man in black before the screen, modelled whole: legs in dark hose and shoes, a long black
 * cloak over his shoulders, white falling collar, his head turned toward the portal under a
 * broad-brimmed hat. From the painter's eye every part carries his own paint (traced outline),
 * from anywhere else its own cloth, skin and felt, lit by the windows.
 */
function buildManInBlack(a: AtelierContext, paints: Paints, d: number): THREE.Group {
  const g = a.group('man-in-black');
  a.erase(MAN_A, 3);
  const own = near(MAN_A, 0.004);
  // painted centre line: hat over u 0.716, feet at u 0.725 (v 0.805), the cloak's body u 0.70..0.75
  const foot = px(0.722, 0.805, d);
  const cx = foot.x;
  const cz = foot.z - 0.06;
  const P = (x: number, y: number, z: number) => new THREE.Vector3(cx + x, y, cz + z);
  const lathe = (pts: Array<[number, number]>, sx = 1, sz = 1, seg = 28, at = P(0, 0, 0)) => {
    const curve = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y)));
    const geo = new THREE.LatheGeometry(curve.getSpacedPoints(48).map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y)), seg);
    geo.scale(sx, 1, sz);
    geo.translate(at.x, 0, at.z);
    return geo;
  };
  const limb = (p: THREE.Vector3, q: THREE.Vector3, r0: number, r1: number) => {
    const len = p.distanceTo(q);
    const geo = new THREE.CylinderGeometry(r1, r0, len, 14, 1, false);
    geo.translate(0, len / 2, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
    geo.translate(p.x, p.y, p.z);
    return geo;
  };
  const ball = (c: THREE.Vector3, r: [number, number, number]) => {
    const geo = new THREE.SphereGeometry(1, 24, 16);
    geo.scale(...r);
    geo.translate(c.x, c.y, c.z);
    return geo;
  };
  const cloak: THREE.BufferGeometry[] = [];
  const hose: THREE.BufferGeometry[] = [];
  const skin: THREE.BufferGeometry[] = [];
  const linen: THREE.BufferGeometry[] = [];
  const felt: THREE.BufferGeometry[] = [];
  // legs and shoes
  for (const s of [-1, 1]) {
    hose.push(limb(P(s * 0.075, 0.07, 0), P(s * 0.08, 0.56, 0.01), 0.045, 0.06));
    hose.push(ball(P(s * 0.08, 0.045, -0.04), [0.048, 0.045, 0.11]));
    hose.push(ball(P(s * 0.077, 0.56, 0.01), [0.075, 0.08, 0.075]));
  }
  // the long cloak: a hanging bell from the knees to the shoulders, a little deeper behind
  cloak.push(lathe([
    [0.001, 0.47], [0.2, 0.47], [0.245, 0.5], [0.25, 0.7], [0.235, 0.95], [0.215, 1.15], [0.225, 1.32], [0.2, 1.43], [0.13, 1.49], [0.07, 1.5], [0.001, 1.5],
  ], 1, 0.72, 36));
  // a fold of the cloak thrown over the right shoulder, falling down his back
  cloak.push(lathe([[0.001, 0.62], [0.09, 0.64], [0.12, 0.9], [0.12, 1.2], [0.09, 1.42], [0.001, 1.46]], 1, 0.55, 20, P(0.1, 0, -0.07)));
  // arms in the sleeves, hands joined before him
  for (const s of [-1, 1]) {
    cloak.push(limb(P(s * 0.2, 1.4, 0), P(s * 0.24, 1.08, -0.04), 0.065, 0.06));
    cloak.push(limb(P(s * 0.24, 1.08, -0.04), P(s * 0.1, 0.98, -0.2), 0.06, 0.05));
    skin.push(ball(P(s * 0.07, 0.97, -0.23), [0.04, 0.05, 0.035]));
  }
  // falling collar, neck, head turned to the left toward the portal, hair to the collar
  linen.push(lathe([[0.001, 1.47], [0.13, 1.48], [0.15, 1.5], [0.08, 1.53], [0.001, 1.535]], 1, 0.85, 28));
  skin.push(limb(P(-0.02, 1.5, 0), P(-0.045, 1.6, -0.01), 0.05, 0.048));
  const head = P(-0.05, 1.66, -0.02);
  skin.push(ball(head.clone().add(new THREE.Vector3(-0.02, 0, -0.03)), [0.082, 0.105, 0.095]));
  skin.push(ball(head.clone().add(new THREE.Vector3(-0.06, -0.01, -0.09)), [0.018, 0.03, 0.02]));
  // dark hair over the crown, back and sides of the skull, falling to the collar behind
  hose.push(ball(head.clone().add(new THREE.Vector3(-0.005, -0.005, 0.025)), [0.1, 0.112, 0.1]));
  hose.push(ball(head.clone().add(new THREE.Vector3(0.01, -0.09, 0.035)), [0.1, 0.075, 0.075]));
  // the broad-brimmed hat: rounded crown and a brim tipped down at the back
  felt.push(lathe([[0.001, 1.885], [0.07, 1.88], [0.095, 1.85], [0.1, 1.79], [0.105, 1.74], [0.11, 1.73]], 1, 1, 32, head));
  const brimGeo = new THREE.CylinderGeometry(0.19, 0.2, 0.016, 36);
  brimGeo.rotateX(-0.12);
  brimGeo.rotateZ(0.08);
  brimGeo.translate(head.x, 1.735, head.z);
  felt.push(brimGeo);
  const o = { source: 'orig' as const, paint: own, fade: [0.001, 0.012] as [number, number] };
  solidMesh(paints, cloak, { ...o, color: '#1d1b1a', grain: 'cloth', light: 0.95 }, g, 'man-in-black:cloak');
  solidMesh(paints, hose, { ...o, color: '#2a2520', grain: 'cloth' }, g, 'man-in-black:hose-and-hair');
  solidMesh(paints, skin, { ...o, color: '#b48a6c', grain: 'skin' }, g, 'man-in-black:skin');
  solidMesh(paints, linen, { ...o, color: '#dcd6c8', grain: 'cloth' }, g, 'man-in-black:collar');
  solidMesh(paints, felt, { ...o, color: '#151413', grain: 'cloth' }, g, 'man-in-black:hat');
  a.block(cx, cz, 0.3);
  return g;
}

/** armorial pennant on its pole, high in the left nave */
export function buildPennant(a: AtelierContext, ceiling: number): THREE.Group {
  const d = 14;
  const g = a.relief({ name: 'pennant', outline: PENNANT, depth: d, thickness: 0.07, color: '#cfc8b8', shape: 'cloth', base: false });
  const p0 = px(0.187, 0.158, d);
  const p1 = px(0.27, 0.139, d);
  a.limb('pennant:pole', [p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z], 0.03, 0.025, '#2b2420', g);
  // a single fine iron rod from the pole's middle up into the vault
  const m = p0.clone().lerp(p1, 0.5);
  a.limb('pennant:rod', [m.x, m.y, m.z], [m.x, ceiling, m.z], 0.005, 0.005, '#2b2420', g);
  return g;
}

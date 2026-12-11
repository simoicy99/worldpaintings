import * as THREE from 'three';
import type { AtelierContext, ReliefShape } from '../../atelier';
import { clampToOutline, materialOf, paintOf, relief } from './paint';
import { FLOOR, RUNNING_BOARD, XB, XS, farSide } from './plan';
import * as T from './traces';
import { fbm, limbGeometry, paintAll, paintToward, paintedMesh, seeded } from './util';

/**
 * The twelve men and the colours, stern to bow. Each is a hand-traced relief at the depth its
 * place in the hull gives it (near-side oarsmen 9.95 m, Washington 10.3 m on the supply chest,
 * the officer and the colours 10.8 to 11 m, the far-side crew behind), with a modelled head and
 * hat that round it out from behind, modelled arms on the oars and the staff, legs where they
 * show, and nav blocks on the boat floor. Oars, poles and muskets are modelled cylinders wearing
 * their own strip of the canvas.
 */

type Hat = 'tricorne' | 'fur' | 'helmet' | 'slouch' | 'bicorne' | 'round';
type UVD = [number, number, number];

interface Figure {
  name: string;
  outline: T.Ring;
  depth: number;
  thick: number;
  color: string;
  shape: ReliefShape;
  front?: number;
  head?: { u: number; v: number; r: number };
  hat?: { kind: Hat; u: number; v: number; r: number; yaw?: number; tilt?: number; color: string };
  limbs?: Array<{ a: UVD; b: UVD; r0: number; r1: number }>;
  block?: { at: [number, number]; r: number };
}

const FIGS: Figure[] = [
  {
    name: 'crew: stern poleman',
    outline: T.POLEMAN,
    depth: 10.45,
    thick: 0.5,
    color: '#3f3d2b',
    shape: 'cloth',
    head: { u: 0.262, v: 0.49, r: 0.11 },
    hat: { kind: 'fur', u: 0.258, v: 0.474, r: 0.11, color: '#6a4a2c', tilt: 0.2 },
    limbs: [
      { a: [0.292, 0.478, 10.5], b: [0.29, 0.402, 10.38], r0: 0.06, r1: 0.05 },
      { a: [0.24, 0.535, 10.45], b: [0.214, 0.524, 10.38], r0: 0.06, r1: 0.05 },
      // seated on the stern sheets, one leg over the side, boot on the ridge
      { a: [0.235, 0.615, 10.5], b: [0.205, 0.625, 10.35], r0: 0.085, r1: 0.075 },
      { a: [0.205, 0.625, 10.35], b: [0.153, 0.742, 10.22], r0: 0.07, r1: 0.06 },
      { a: [0.25, 0.625, 10.6], b: [0.255, 0.66, 10.75], r0: 0.08, r1: 0.07 },
    ],
    block: { at: [-1.95, -10.55], r: 0.28 },
  },
  {
    name: 'crew: stern oarsman',
    outline: T.STERN_OARSMAN,
    // just inboard of the near skin, which runs 9.98 m out at his station
    depth: 10.22,
    thick: 0.45,
    color: '#3a2e24',
    shape: 'cloth',
    head: { u: 0.286, v: 0.612, r: 0.105 },
    hat: { kind: 'round', u: 0.286, v: 0.585, r: 0.1, color: '#2a2622' },
    limbs: [
      { a: [0.272, 0.665, 10.25], b: [0.268, 0.73, 10.12], r0: 0.055, r1: 0.045 },
      { a: [0.315, 0.66, 10.25], b: [0.31, 0.605, 10.1], r0: 0.055, r1: 0.045 },
    ],
    block: { at: [-1.56, -10.3], r: 0.24 },
  },
  {
    name: 'crew: men behind the oarsman',
    outline: T.STERN_PAIR,
    depth: 10.6,
    thick: 0.4,
    color: '#2f2924',
    shape: 'cloth',
    head: { u: 0.322, v: 0.545, r: 0.1 },
    hat: { kind: 'round', u: 0.322, v: 0.528, r: 0.1, color: '#1f1c1a' },
    limbs: [{ a: [0.35, 0.58, 10.65], b: [0.342, 0.525, 10.5], r0: 0.05, r1: 0.045 }],
    block: { at: [-1.3, -10.65], r: 0.25 },
  },
  {
    name: 'crew: George Washington',
    outline: T.WASHINGTON,
    depth: 10.3,
    thick: 0.55,
    color: '#4a3d33',
    shape: 'cloth',
    head: { u: 0.421, v: 0.352, r: 0.112 },
    hat: { kind: 'tricorne', u: 0.427, v: 0.324, r: 0.11, color: '#1d1b1a', yaw: 0.35 },
    limbs: [
      // raised left knee and boot on the chest, the other leg behind
      { a: [0.378, 0.548, 10.32], b: [0.366, 0.585, 10.12], r0: 0.09, r1: 0.075 },
      { a: [0.366, 0.585, 10.12], b: [0.369, 0.715, 10.2], r0: 0.07, r1: 0.06 },
      { a: [0.415, 0.56, 10.42], b: [0.418, 0.722, 10.45], r0: 0.09, r1: 0.065 },
      // arm folded across the coat
      { a: [0.398, 0.405, 10.32], b: [0.392, 0.47, 10.15], r0: 0.06, r1: 0.05 },
      // sword hanging at his side
      { a: [0.447, 0.48, 10.28], b: [0.452, 0.64, 10.22], r0: 0.018, r1: 0.014 },
    ],
    block: { at: [-0.82, -10.32], r: 0.3 },
  },
  {
    name: 'crew: officer with the colours',
    outline: T.OFFICER,
    depth: 10.8,
    thick: 0.42,
    color: '#2c2a31',
    shape: 'cloth',
    head: { u: 0.497, v: 0.388, r: 0.105 },
    hat: { kind: 'tricorne', u: 0.508, v: 0.363, r: 0.105, color: '#1c1a1a', yaw: -0.3 },
    limbs: [
      { a: [0.52, 0.415, 10.82], b: [0.536, 0.432, 10.92], r0: 0.055, r1: 0.045 },
      { a: [0.49, 0.42, 10.8], b: [0.52, 0.47, 10.9], r0: 0.055, r1: 0.045 },
    ],
    block: { at: [0.05, -10.85], r: 0.24 },
  },
  {
    name: 'crew: buckskin man at the staff',
    outline: T.BUCKSKIN,
    depth: 10.5,
    thick: 0.5,
    color: '#6b5a40',
    shape: 'cloth',
    head: { u: 0.545, v: 0.47, r: 0.105 },
    hat: { kind: 'fur', u: 0.546, v: 0.456, r: 0.1, color: '#4a3826' },
    limbs: [
      { a: [0.53, 0.495, 10.5], b: [0.497, 0.512, 10.38], r0: 0.065, r1: 0.05 },
      { a: [0.57, 0.5, 10.55], b: [0.58, 0.54, 10.7], r0: 0.065, r1: 0.05 },
    ],
    block: { at: [0.42, -10.55], r: 0.3 },
  },
  {
    name: 'crew: helmeted oarsman',
    outline: T.HELMET,
    depth: 9.97,
    thick: 0.45,
    color: '#29231f',
    shape: 'cloth',
    head: { u: 0.503, v: 0.612, r: 0.105 },
    hat: { kind: 'helmet', u: 0.505, v: 0.592, r: 0.11, color: '#202022' },
    limbs: [
      { a: [0.52, 0.64, 10.02], b: [0.594, 0.705, 9.88], r0: 0.06, r1: 0.045 },
      { a: [0.5, 0.66, 10.0], b: [0.56, 0.715, 9.88], r0: 0.06, r1: 0.045 },
    ],
    block: { at: [0.12, -10.05], r: 0.3 },
  },
  {
    name: 'crew: red-coated oarsman',
    outline: T.RED_OARSMAN,
    depth: 9.97,
    thick: 0.45,
    color: '#4d2a22',
    shape: 'cloth',
    head: { u: 0.632, v: 0.585, r: 0.105 },
    limbs: [
      { a: [0.66, 0.625, 10.02], b: [0.734, 0.668, 9.9], r0: 0.06, r1: 0.045 },
      { a: [0.65, 0.66, 10.02], b: [0.719, 0.728, 9.88], r0: 0.06, r1: 0.045 },
    ],
    block: { at: [1.3, -10.05], r: 0.3 },
  },
  {
    name: 'crew: man holding his hat',
    outline: T.HAT_MAN,
    depth: 10.85,
    thick: 0.4,
    color: '#3d2a24',
    shape: 'cloth',
    head: { u: 0.663, v: 0.55, r: 0.1 },
    hat: { kind: 'tricorne', u: 0.663, v: 0.518, r: 0.105, color: '#1b1b1d', tilt: 0.45 },
    limbs: [{ a: [0.672, 0.58, 10.88], b: [0.668, 0.515, 10.78], r0: 0.055, r1: 0.045 }],
    block: { at: [1.36, -10.88], r: 0.22 },
  },
  {
    name: 'crew: man in the slouch hat',
    outline: T.SLOUCH,
    depth: 10.65,
    thick: 0.42,
    color: '#4a3e2e',
    shape: 'cloth',
    head: { u: 0.716, v: 0.566, r: 0.1 },
    hat: { kind: 'slouch', u: 0.718, v: 0.537, r: 0.1, color: '#8a7656' },
    block: { at: [1.82, -10.7], r: 0.24 },
  },
  {
    name: 'crew: bandaged man in a bicorne',
    outline: T.BICORNE,
    depth: 10.45,
    thick: 0.45,
    color: '#4a3527',
    shape: 'cloth',
    head: { u: 0.772, v: 0.572, r: 0.1 },
    hat: { kind: 'bicorne', u: 0.775, v: 0.535, r: 0.1, color: '#1b1a1a' },
    limbs: [{ a: [0.79, 0.64, 10.45], b: [0.78, 0.72, 10.3], r0: 0.08, r1: 0.065 }],
    block: { at: [2.3, -10.42], r: 0.24 },
  },
  {
    name: 'crew: bowman',
    outline: T.BOWMAN,
    depth: 10.35,
    thick: 0.5,
    color: '#383626',
    shape: 'cloth',
    head: { u: 0.874, v: 0.53, r: 0.11 },
    hat: { kind: 'fur', u: 0.885, v: 0.494, r: 0.12, color: '#6b4d2e', tilt: -0.15 },
    limbs: [
      { a: [0.892, 0.57, 10.38], b: [0.913, 0.527, 10.25], r0: 0.065, r1: 0.05 },
      { a: [0.885, 0.6, 10.4], b: [0.921, 0.665, 10.22], r0: 0.065, r1: 0.05 },
      // kneeling: thigh forward, shin back along the foredeck
      { a: [0.86, 0.69, 10.45], b: [0.9, 0.73, 10.25], r0: 0.085, r1: 0.075 },
      { a: [0.9, 0.73, 10.25], b: [0.86, 0.745, 10.55], r0: 0.07, r1: 0.06 },
    ],
    block: { at: [2.92, -10.35], r: 0.28 },
  },
];

export interface Crew {
  washington: THREE.Group;
  rower: THREE.Group;
  flag: THREE.Group;
  hatMesh: THREE.Mesh | null;
  crowdMat: THREE.Material;
}

export function buildCrew(a: AtelierContext): Crew {
  const eye = a.eye;
  const root = a.group('crew');
  const rnd = seeded(1776);

  // everything inside the gunwale no single figure claims: far-side men, packs, stocks. Rounded as a
  // soft cloth mass (not a hard flat card) and wearing the hull's warm shadow on its back and base,
  // so from off the painter's axis it reads as a huddled mass of men, not a flat black rectangle with
  // a straight cut base standing behind the rowers.
  const crowd = relief(a, 'crew: far-side crowd', T.CROWD, 10.9, 0.45, '#39312a', 'cloth', 0.32);
  const crowdMat = materialOf(crowd) ?? a.material('#39312a');

  const groups: Record<string, THREE.Group> = {};
  let hatMesh: THREE.Mesh | null = null;
  for (const f of FIGS) {
    const g = relief(a, f.name, f.outline, f.depth, f.thick, f.color, f.shape, f.front);
    groups[f.name] = g;
    const mat = materialOf(g) ?? a.material(f.color);
    const add = (name: string, geo: THREE.BufferGeometry) => {
      clampToOutline(a, geo, f.outline);
      const m = paintedMesh(`${f.name}: ${name}`, geo, mat, g);
      paintToward(m, eye);
      return m;
    };
    if (f.head) {
      const c = a.pixel(f.head.u, f.head.v, f.depth + 0.03);
      const geo = new THREE.SphereGeometry(f.head.r, 18, 14);
      geo.scale(0.95, 1.15, 1.05);
      geo.translate(c.x, c.y, c.z);
      add('head', geo);
      // neck down into the coat
      add('neck', limbGeometry(c.clone().add(new THREE.Vector3(0, -0.06, 0.01)), c.clone().add(new THREE.Vector3(0, -0.22, 0.03)), f.head.r * 0.55, f.head.r * 0.7, 10));
    }
    if (f.hat) {
      const c = a.pixel(f.hat.u, f.hat.v, f.depth + 0.03);
      const geo = hatGeometry(f.hat.kind, f.hat.r, rnd);
      geo.rotateZ(f.hat.tilt ?? 0);
      geo.rotateY(f.hat.yaw ?? 0);
      geo.translate(c.x, c.y, c.z);
      const m = add('hat', geo);
      if (f.name === 'crew: George Washington') hatMesh = m;
    }
    for (const [k, l] of (f.limbs ?? []).entries()) {
      add(`limb ${k}`, limbGeometry(a.pixel(l.a[0], l.a[1], l.a[2]), a.pixel(l.b[0], l.b[1], l.b[2]), l.r0, l.r1, 10));
    }
    if (f.block) a.block(f.block.at[0], f.block.at[1], f.block.r);
    root.add(g);
  }
  const W = groups['crew: George Washington'];
  const washMat = materialOf(W) ?? a.material('#4a3d33');

  /* ---------------- Washington's supply chest (he stands on it, his boot on its lid) */
  {
    const c = new THREE.Vector3(-0.86, 0, -10.36);
    const top = 0.38;
    const geo = new THREE.BoxGeometry(0.62, top - FLOOR, 0.44);
    geo.translate(c.x, (top + FLOOR) / 2, c.z);
    const m = paintedMesh('crew: supply chest under Washington', geo, washMat, W);
    paintToward(m, eye);
    const lid = new THREE.BoxGeometry(0.66, 0.04, 0.48);
    lid.translate(c.x, top, c.z);
    paintToward(paintedMesh('crew: chest lid', lid, washMat, W), eye);
  }

  /* ---------------- poles, oars and muskets, each wearing its own strip of the canvas */
  const sticks = a.group('crew: oars and poles');
  const stick = (name: string, A: THREE.Vector3, B: THREE.Vector3, r: number, mat: THREE.Material) => {
    paintAll(paintedMesh(name, limbGeometry(A, B, r, r * 0.92, 8), mat, sticks));
  };
  /** a traced centre line made solid: each point on its painter's ray at the given depth, joints rounded */
  const stickLine = (name: string, line: T.Ring, depths: number[], r: number, mat: THREE.Material): THREE.Vector3[] => {
    const pts = line.map(([u, v], i) => a.pixel(u, v, depths[i]));
    for (let i = 0; i < pts.length - 1; i++) stick(`${name} ${i}`, pts[i], pts[i + 1], r, mat);
    for (let i = 1; i < pts.length - 1; i++) {
      const j = new THREE.SphereGeometry(r * 0.98, 8, 6);
      j.translate(pts[i].x, pts[i].y, pts[i].z);
      paintAll(paintedMesh(`${name} joint ${i}`, j, mat, sticks));
    }
    return pts;
  };
  /** a flat blade from p to q, its broad face square to the painter's eye */
  const blade = (name: string, p: THREE.Vector3, q: THREE.Vector3, w: number, mat: THREE.Material) => {
    const z = q.clone().sub(p);
    const len = z.length();
    z.normalize();
    const x = new THREE.Vector3().crossVectors(z, eye.clone().sub(p)).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    const geo = new THREE.BoxGeometry(w, 0.025, len);
    // taper toward the loom
    const pa = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) if (pa.getZ(i) < 0) pa.setX(i, pa.getX(i) * 0.45);
    geo.computeVertexNormals();
    geo.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z));
    const c = p.clone().add(q).multiplyScalar(0.5);
    geo.translate(c.x, c.y, c.z);
    paintToward(paintedMesh(name, geo, mat, sticks), eye);
  };
  /** forward depth where the painter's ray through (u, v) meets the water or ice */
  const groundDepth = (u: number, v: number): number => -a.fromGround(u, v).z;
  {
    // the poleman's long pole, painted with a slight bow, held out in front of him, its foot on
    // the stern ridge (in front of every surface it crosses, and ranked so)
    const mat = paintOf(a, 'crew: setting pole', T.stripLine(T.POLE, 0.0055), 9.7, '#6a4c2e');
    stickLine('crew: setting pole', T.POLE, [10.2, 10.12, 9.95, 9.74], 0.034, mat);
  }
  {
    // the stern oarsman's oar, its blade in the water toward us (ranked before the near pan it crosses)
    const mat = paintOf(a, 'crew: stern oar', [...T.stripLine(T.STERN_OAR, 0.004)], 7.0, '#6a4c2e');
    const dT = groundDepth(T.STERN_OAR[3][0], T.STERN_OAR[3][1]);
    const dG = 9.85;
    const depths = T.STERN_OAR.map(([, v], i) => (i === 0 ? dG : i === 3 ? dT : dG + (dT - dG) * ((v - 0.6) / (0.965 - 0.6))));
    stickLine('crew: stern oar', T.STERN_OAR, depths, 0.028, mat);
    const bmat = paintOf(a, 'crew: stern oar blade', T.stripLine(T.STERN_BLADE, 0.009), 6.95, '#6a4c2e');
    const b0 = T.STERN_BLADE[0];
    const b1 = T.STERN_BLADE[1];
    blade('crew: stern oar blade', a.pixel(b0[0], b0[1], dG + (dT - dG) * ((b0[1] - 0.6) / 0.365)), a.pixel(b1[0], b1[1], dT), 0.15, bmat);
  }
  {
    // the red-coated oarsman's oar, entering the water below the hull
    const mat = paintOf(a, 'crew: red oarsman oar', T.stripLine(T.RED_OAR, 0.0035), 8.6, '#6a4c2e');
    const dG = 9.72;
    const dT = groundDepth(T.RED_OAR[3][0], T.RED_OAR[3][1]);
    const depths = T.RED_OAR.map(([, v]) => dG + (dT - dG) * ((v - 0.67) / (0.93 - 0.67)));
    const pts = stickLine('crew: red oarsman oar', T.RED_OAR, depths, 0.026, mat);
    // the loom carries on under the water to its blade
    const n = pts.length;
    const dir = pts[n - 1].clone().sub(pts[n - 2]).normalize();
    const under = pts[n - 1].clone().addScaledVector(dir, 0.9);
    stick('crew: red oarsman oar under water', pts[n - 1], under, 0.026, mat);
    blade('crew: red oarsman oar blade', pts[n - 1].clone().addScaledVector(dir, 0.3), under, 0.15, mat);
  }
  {
    // the bowman's pole, driven into the water off the bow
    const mat = paintOf(a, 'crew: bow pole', T.strip(T.BOW_POLE.grip, T.BOW_POLE.tip, 0.0045), 9.8, '#3b2e22');
    const grip = a.pixel(T.BOW_POLE.grip[0], T.BOW_POLE.grip[1], 10.1);
    const entry = a.fromGround(T.BOW_POLE.tip[0], T.BOW_POLE.tip[1] - 0.02);
    const tip = entry.clone().add(entry.clone().sub(grip).normalize().multiplyScalar(0.5));
    stick('crew: bow pole', grip, tip, 0.03, mat);
  }
  for (const [k, [top, foot]] of T.MUSKETS.entries()) {
    const mat = paintOf(a, `crew: musket ${k}`, T.strip(top, foot, 0.0025), 11.02, '#3a2e24');
    const A = a.pixel(top[0], top[1], 11.02 + k * 0.03);
    const B = a.pixel(foot[0], foot[1], 11.02 + k * 0.03);
    // carry the barrel down to the floor
    const dir = B.clone().sub(A).normalize();
    const s = (FLOOR + 0.02 - A.y) / dir.y;
    const foot3 = A.clone().addScaledVector(dir, s);
    stick(`crew: musket ${k}`, A, foot3, 0.016, mat);
    // stock: a flattened block at the foot
    const geo = new THREE.BoxGeometry(0.05, 0.42, 0.11);
    geo.translate(foot3.x, foot3.y + 0.22, foot3.z);
    paintToward(paintedMesh(`crew: musket stock ${k}`, geo, mat, sticks), eye);
  }

  /* ---------------- the colours: cloth relief on a staff with spear and tassels */
  const flag = relief(a, 'crew: the colours', T.FLAG, 10.95, 0.45, '#7a5f42', 'cloth', 0.35);
  {
    const fin = paintOf(a, 'crew: finial', T.FINIAL, 11.0, '#6b5a35');
    const top = a.pixel(0.667, 0.112, 11.0);
    // staff runs down behind the colours and the officer to the floor behind Washington
    const foot = a.pixel(0.4, 0.81, 10.78);
    foot.y = FLOOR;
    const staff = paintedMesh('crew: flag staff', limbGeometry(foot, top, 0.03, 0.025, 8), fin, flag);
    paintToward(staff, eye);
    const head = new THREE.ConeGeometry(0.035, 0.2, 8);
    const dir = top.clone().sub(foot).normalize();
    head.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    const hp = top.clone().addScaledVector(dir, 0.1);
    head.translate(hp.x, hp.y, hp.z);
    paintToward(paintedMesh('crew: spearhead', head, fin, flag), eye);
    for (const [u, v] of [[0.68, 0.152], [0.676, 0.165], [0.66, 0.168]] as Array<[number, number]>) {
      const t0 = a.pixel(0.662, 0.142, 11.0);
      const t1 = a.pixel(u, v, 11.05);
      paintToward(paintedMesh('crew: tassel', limbGeometry(t0, t1, 0.018, 0.03, 6), fin, flag), eye);
    }
  }

  /* ---------------- far side: two more men on the thwarts, packs and kegs (painted where seen) */
  {
    for (const [k, t] of [0.55, 0.7].entries()) {
      const x = XS + t * (XB - XS);
      const z = farSide(t) + RUNNING_BOARD.inner + 0.32;
      const seat = new THREE.Vector3(x, 0.14, z);
      const parts: THREE.BufferGeometry[] = [];
      const torso = new THREE.SphereGeometry(0.21, 16, 12);
      torso.scale(0.9, 1.45, 0.75);
      torso.rotateZ(-0.35);
      torso.translate(x + 0.05, 0.52, z);
      parts.push(torso);
      const head = new THREE.SphereGeometry(0.1, 14, 10);
      head.scale(0.95, 1.12, 1);
      head.translate(x + 0.17, 0.9, z);
      parts.push(head);
      const hat = hatGeometry(k ? 'tricorne' : 'round', 0.1, rnd);
      hat.translate(x + 0.17, 0.98, z);
      parts.push(hat);
      for (const s of [-1, 1]) {
        const knee = new THREE.Vector3(x + 0.38, 0.34, z + s * 0.1);
        parts.push(limbGeometry(seat.clone().add(new THREE.Vector3(0, 0, s * 0.1)), knee, 0.08, 0.07, 8));
        parts.push(limbGeometry(knee, new THREE.Vector3(x + 0.42, FLOOR + 0.03, z + s * 0.12), 0.065, 0.055, 8));
        const sh = new THREE.Vector3(x + 0.12, 0.72, z + s * 0.16);
        const hand = new THREE.Vector3(x + 0.42, 0.5, z + s * 0.08);
        parts.push(limbGeometry(sh, hand, 0.055, 0.045, 8));
      }
      const mat = crowdMat;
      for (const [j, geo] of parts.entries()) {
        const m = paintedMesh(`crew: far-side soldier ${k} part ${j}`, geo, mat, root);
        paintToward(m, eye);
      }
      // kept inboard of the running board, which stays clear to walk
      a.block(x + 0.12, z + 0.04, 0.08);
    }
    // kegs and bedrolls on the floor along the far side, under the running board's edge
    const kegMat = a.material('#5b4632');
    const hoopMat = a.material('#2a221b');
    for (const t of [0.24, 0.42, 0.8]) {
      const x = XS + t * (XB - XS);
      const z = farSide(t) + RUNNING_BOARD.inner + 0.2;
      const keg = new THREE.CylinderGeometry(0.16, 0.16, 0.42, 14, 4);
      const p = keg.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const bulge = 1 + 0.12 * (1 - (y / 0.21) ** 2);
        p.setX(i, p.getX(i) * bulge);
        p.setZ(i, p.getZ(i) * bulge);
      }
      keg.computeVertexNormals();
      keg.translate(x, FLOOR + 0.21, z);
      paintedMesh('crew: powder keg', keg, kegMat, root);
      for (const hy of [0.06, 0.36]) {
        const hoop = new THREE.TorusGeometry(0.168, 0.012, 5, 18);
        hoop.rotateX(Math.PI / 2);
        hoop.translate(x, FLOOR + hy, z);
        paintedMesh('crew: keg hoop', hoop, hoopMat, root);
      }
    }
    const rollMat = a.material('#6e6250');
    for (const t of [0.3, 0.6]) {
      const x = XS + t * (XB - XS);
      const z = farSide(t) + RUNNING_BOARD.inner + 0.35;
      const roll = new THREE.CylinderGeometry(0.13, 0.13, 0.75, 12);
      roll.rotateZ(Math.PI / 2);
      roll.translate(x, FLOOR + 0.15 + 0.13, z);
      paintedMesh('crew: bedroll', roll, rollMat, root);
    }
  }

  return { washington: W, rower: groups['crew: stern poleman'], flag, hatMesh, crowdMat };
}

/* ------------------------------------------------------------------ hats */

function hatGeometry(kind: Hat, r: number, rnd: () => number): THREE.BufferGeometry {
  switch (kind) {
    case 'tricorne': {
      // crown and a brim cocked up on three sides
      const segs = 36;
      const pos: number[] = [];
      const rIn = r * 0.85;
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const c3 = Math.cos(3 * th);
        const rOut = r * (1.55 + 0.3 * c3);
        const up = r * (0.45 + 0.35 * c3);
        pos.push(Math.cos(th) * rIn, 0, Math.sin(th) * rIn);
        pos.push(Math.cos(th) * rOut, up, Math.sin(th) * rOut);
      }
      // two skins a few millimetres apart, each wound to face away from the other
      const layer = (dy: number, up: boolean): THREE.BufferGeometry => {
        const p2 = pos.map((v, k) => (k % 3 === 1 ? v + dy : v));
        const idx: number[] = [];
        for (let i = 0; i < segs; i++) {
          const a = i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        const ny = (g.getAttribute('normal') as THREE.BufferAttribute).getY(0);
        if (ny > 0 !== up) {
          const ix = g.getIndex()!;
          for (let i = 0; i < ix.count; i += 3) {
            const t0 = ix.getX(i + 1);
            ix.setX(i + 1, ix.getX(i + 2));
            ix.setX(i + 2, t0);
          }
          g.computeVertexNormals();
        }
        return g;
      };
      const brimTop = layer(0, true);
      const brimUnder = layer(-0.008, false);
      const crown = new THREE.CylinderGeometry(r * 0.78, r * 0.9, r * 0.75, 16);
      crown.translate(0, r * 0.3, 0);
      return mergeSimple([brimTop, brimUnder, crown]);
    }
    case 'fur': {
      const g = new THREE.CylinderGeometry(r * 1.0, r * 1.15, r * 1.05, 18, 4);
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      const s = rnd() * 10;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const k = 1 + 0.12 * fbm(x * 30 + s, y * 30, z * 30, 2);
        p.setXYZ(i, x * k, y, z * k);
      }
      g.computeVertexNormals();
      return g;
    }
    case 'helmet': {
      const dome = new THREE.SphereGeometry(r * 1.08, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const crest = new THREE.TorusGeometry(r * 0.9, r * 0.12, 6, 16, Math.PI);
      crest.rotateY(Math.PI / 2);
      crest.translate(0, r * 0.15, 0);
      const rim = new THREE.CylinderGeometry(r * 1.25, r * 1.25, r * 0.08, 18);
      return mergeSimple([dome, crest, rim]);
    }
    case 'slouch': {
      const brim = new THREE.CylinderGeometry(r * 2.0, r * 2.05, r * 0.08, 22, 1);
      const p = brim.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const d = Math.hypot(x, z) / (r * 2);
        p.setY(i, p.getY(i) - 0.5 * r * d * d * (0.6 + 0.4 * Math.sin(Math.atan2(z, x) * 2)));
      }
      brim.computeVertexNormals();
      const crown = new THREE.CylinderGeometry(r * 0.75, r * 0.9, r * 0.9, 16);
      crown.translate(0, r * 0.4, 0);
      return mergeSimple([brim, crown]);
    }
    case 'bicorne': {
      const g = new THREE.CylinderGeometry(r * 1.9, r * 1.9, r * 0.35, 20, 1, false, 0, Math.PI);
      g.rotateX(Math.PI / 2);
      g.rotateZ(Math.PI);
      g.translate(0, -r * 0.2, 0);
      g.scale(1, 0.75, 1);
      g.rotateY(Math.PI / 2 - 0.3);
      return g;
    }
    case 'round':
    default: {
      const brim = new THREE.CylinderGeometry(r * 1.45, r * 1.5, r * 0.07, 18);
      const crown = new THREE.SphereGeometry(r * 0.92, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      crown.scale(1, 0.8, 1);
      return mergeSimple([brim, crown]);
    }
  }
}

/** Concatenates non-indexed copies of simple geometries (position + normal only). */
function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p0 of parts) {
    const p = p0.index ? p0.toNonIndexed() : p0;
    if (!p.getAttribute('normal')) p.computeVertexNormals();
    const a = p.getAttribute('position') as THREE.BufferAttribute;
    const n = p.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Dresser, FOREARM, HAND, SHIN, THIGH, TORSO, UPPER_ARM, any, side, type Fabric } from './dress';
import type { Build, Rig, Side } from './skeleton';

/**
 * The cast, posed from the painting and dressed.
 *
 * Every point is a painted position (u, v) taken at a world depth z (`at`: the painter's ray
 * through the pixel where it reaches that depth) or at a height y (`atY`: where it reaches
 * that height: soles on the floor, the step, the bed), so from the painter's eye each joint
 * lies on its painted place, and from anywhere else it is where a body in that pose would
 * put it. Bones keep their anatomical lengths; arms and legs reach by IK.
 *
 * Body convention (skeleton.ts): side 'L' is the figure's own left. A figure facing the
 * painter (+z) has its left on the painter's right.
 *
 * Owners are the painted regions (figures.ts REGIONS) whose pixels a figure may carry.
 */

export type Variant = 'socrates' | 'youth' | 'crito' | 'plato';

export interface Painted {
  at(u: number, v: number, z: number): THREE.Vector3;
  atY(u: number, v: number, y: number): THREE.Vector3;
}

export interface Person {
  name: string;
  variant: Variant;
  /** painted regions this figure owns */
  owner: number[];
  build: Build;
  /** crown-to-chin height of the painted head, metres (its projected span at its depth) */
  headH: number;
  skin: Fabric;
  pose(r: Rig, P: Painted): void;
  dress(d: Dresser, P: Painted): void;
}

export function painted(a: AtelierContext): Painted {
  const e = a.eye;
  return {
    at: (u, v, z) => a.pixel(u, v, -z),
    atY: (u, v, y) => {
      const p1 = a.pixel(u, v, 1);
      const t = (y - e.y) / (p1.y - e.y);
      return e.clone().add(p1.sub(e).multiplyScalar(t));
    },
  };
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const N = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize();

/* ---------------- the goblet and the two hands at it ---------------- */

/**
 * The goblet: its lip measured on the painting (anchors.json "cup": the lit-to-dark lip at its
 * centre) at the cup's depth, and a turned profile (radius, height below the lip) in metres
 * sized from the painted bowl (0.035 of the width across, a bowl 6 cm deep, the foot hidden in
 * the boy's hand).
 */
export const CUP = {
  u: 0.525595,
  v: 0.449911,
  depth: 5.9,
  lip: 0.089,
  profile: [
    [0.0, -0.13], [0.03, -0.13], [0.034, -0.125], [0.03, -0.119], [0.014, -0.111], [0.009, -0.095],
    [0.013, -0.083], [0.009, -0.071], [0.012, -0.061], [0.03, -0.056], [0.055, -0.047], [0.074, -0.034],
    [0.084, -0.02], [0.088, -0.006], [0.089, 0.0], [0.085, 0.001], [0.081, -0.012], [0.069, -0.029],
    [0.046, -0.043], [0.0, -0.048],
  ] as Array<[number, number]>,
};

/** the goblet's axis at lip height: its painted front lip pushed back by the lip radius */
export function cupAxis(P: Painted): THREE.Vector3 {
  const front = P.at(CUP.u, CUP.v, -CUP.depth);
  return front.clone().addScaledVector(front.clone().setY(0).normalize(), CUP.lip);
}

/** centre of a posed palm */
function palm(r: Rig, s: Side): THREE.Vector3 {
  return r.head(`wrist.${s}`).lerp(r.head(`finger3-1.${s}`), 0.55);
}

/**
 * Poses an arm (and its fingers) repeatedly, moving the wrist target until `probe` (a point of
 * the posed hand) lands on `want` of it: the hand itself, not its wrist, meets the painting.
 */
function reach(w0: THREE.Vector3, pose: (w: THREE.Vector3) => void, probe: () => THREE.Vector3, want: (p: THREE.Vector3) => THREE.Vector3, iters = 5): THREE.Vector3 {
  const w = w0.clone();
  for (let k = 0; k < iters; k++) {
    pose(w);
    const p = probe();
    w.add(want(p).sub(p));
  }
  pose(w);
  return w;
}

/** an elbow pole toward a painted elbow */
function poleTo(r: Rig, s: Side, wrist: THREE.Vector3, elbow: THREE.Vector3): THREE.Vector3 {
  return elbow.clone().sub(r.head(`upperarm01.${s}`).lerp(wrist, 0.5)).normalize();
}

/** the body's own axes after posing (left, up, front) through a bone */
function axes(r: Rig, bone: string): { l: THREE.Vector3; u: THREE.Vector3; f: THREE.Vector3 } {
  return { l: r.dir(bone, V(1, 0, 0)), u: r.dir(bone, V(0, 1, 0)), f: r.dir(bone, V(0, 0, 1)) };
}

/** offset helper: p + l*a + u*b + f*c */
function off(p: THREE.Vector3, ax: { l: THREE.Vector3; u: THREE.Vector3; f: THREE.Vector3 }, a: number, b: number, c: number): THREE.Vector3 {
  return p.clone().addScaledVector(ax.l, a).addScaledVector(ax.u, b).addScaledVector(ax.f, c);
}

/* ---------------- fabrics (local paint; measured from the painted spot when it shows) ---------------- */

const LINEN: Fabric = { lit: '#aaa48e', shade: '#4e4a3e' };
const BOY_RED: Fabric = { lit: '#82301b', shade: '#3a1309' };
const CRITO_RED: Fabric = { lit: '#94503a', shade: '#42200f' };
const PLATO_GREY: Fabric = { lit: '#76736a', shade: '#302d27' };
const DOOR_BLUE: Fabric = { lit: '#4a5a6e', shade: '#1f2530' };
const DOOR_CLOAK: Fabric = { lit: '#62452a', shade: '#2a1c10' };
const YELLOW: Fabric = { lit: '#9a843f', shade: '#433715' };
const BLUE: Fabric = { lit: '#2a5c72', shade: '#0f2630', border: '#a08038' };
const SLATE: Fabric = { lit: '#5e6266', shade: '#26282b' };
const MAUVE: Fabric = { lit: '#644a55', shade: '#291d22' };
const OCHRE: Fabric = { lit: '#82602a', shade: '#35260f' };
const RED: Fabric = { lit: '#802c19', shade: '#35110a' };
const DARK: Fabric = { lit: '#5a4430', shade: '#221810' };

const skin = (lit: string, shade: string, sample?: [number, number, number]): Fabric => ({ lit, shade, sample });

/* ---------------- Socrates ---------------- */

const socrates: Person = {
  name: 'socrates',
  variant: 'socrates',
  owner: [4, 5],
  headH: 0.235,
  build: { scale: 1.1, shoulders: 0.02, limbs: 1.08, torso: [1.06, 1.04], male: 1 },
  skin: skin('#c09a72', '#6e4c34', [0.64, 0.48, 0.015]),
  pose(r, P) {
    const hip = P.at(0.645, 0.6, -6.18);
    r.root(V(hip.x, 0.95, hip.z), N(0.08, 0, 1), N(0, 1, -0.06));
    const head = P.at(0.638, 0.37, -6.14);
    r.spine(N(-0.03, 1, -0.02), N(0.06, 0, 1), head.clone().add(V(0, -0.09, -0.02)), N(0.55, -0.1, 0.83), 0.12, 0.05);
    r.fitHead(head, 0.7);
    r.clavicle('L', 0.25);
    r.clavicle('R', 0.05, 0.1);
    // left arm raised: elbow out to the side, forearm up; only the index straight, its tip on the
    // painted fingertip (anchors.json "finger" lies just inside it)
    reach(
      P.at(0.7015, 0.345, -6.08),
      (w) => {
        r.arm('L', w, N(0.6, -0.4, -0.5), N(-0.15, 1, 0.1), N(-0.2, 0, 1));
        r.fingers('L', [0.0, 1.25, 1.35, 1.4], 1.0, 0.05);
      },
      () => r.tail('finger2-3.L'),
      (p) => P.at(0.6935, 0.2925, p.z),
    );
    // right arm out over the goblet, relaxed: palm down a hand's depth above the lip, the
    // fingers drooping past its near edge without touching it
    const lip = cupAxis(P);
    reach(
      P.at(0.542, 0.432, -5.95),
      (w) => {
        r.arm('R', w, N(0.1, -0.5, -1), N(-1, -0.22, 0.12), N(0.05, -1, 0.2));
        r.fingers('R', [0.32, 0.4, 0.46, 0.52], 0.3, 0.1);
      },
      () => palm(r, 'R'),
      (p) => P.at(0.521, 0.419, p.z).setZ(lip.z + 0.05),
      4,
    );
    // right leg along the bed (the foot by the boy's elbow), left leg down to the step
    r.leg('R', P.atY(0.49, 0.645, 0.87), N(0.1, 1, 0.3), N(-1, 0.1, 0.2));
    r.leg('L', P.atY(0.628, 0.805, 0.205), N(0, 0.3, 1), N(0.05, -0.05, 1));
  },
  dress(d) {
    const r = d.rig;
    const root = d.j('root');
    const ax = axes(r, 'spine01');
    // white linen: wrapped round the hips and girdled, settled flat on the mattress under him...
    d.robe('socrates:linen-wrap', LINEN, TORSO, {
      keep: (v) => v.y < root.y + 0.16 && v.y > root.y - 0.12,
      top: root.y + 0.16,
      hem: root.y - 0.1,
      facing: ax.f,
      ease: 0.02,
      folds: 9,
      depth: 0.03,
      seed: 3.1,
      belt: root.y + 0.1,
    });
    // ...and its free end thrown across the lap: over the right thigh and the raised left knee,
    // pulled into diagonal ridges from the knee, then hanging from it in front of the shin to an
    // uneven hem above the ankle; between the knees it sags toward the mattress
    const hR = d.j('upperleg01.R');
    const hL = d.j('upperleg01.L');
    const kR = d.j('lowerleg01.R');
    const kL = d.j('lowerleg01.L');
    const fr = ax.f.clone().setY(0).normalize();
    const lt = new THREE.Vector3(fr.z, 0, -fr.x);
    const o = (p: THREE.Vector3, l: number, y: number, f: number) => p.clone().addScaledVector(lt, l).addScaledVector(fr, f).add(V(0, y, 0));
    const mid = hR.clone().lerp(kR, 0.45);
    const thighL = hL.clone().lerp(kL, 0.55);
    d.sheet('socrates:linen-lap', LINEN, {
      rows: [
        [o(hR, -0.1, 0.1, 0.02), o(root, -0.05, 0.13, 0.12), o(root, 0.08, 0.13, 0.12), o(hL, 0.12, 0.09, 0.02)],
        [o(mid, -0.06, 0.06, 0.0), o(mid, 0.12, 0.02, 0.05), o(thighL, -0.06, 0.08, 0.02), o(thighL, 0.13, 0.0, 0.0)],
        [o(kL, -0.36, -0.06, 0.06), o(kL, -0.16, 0.0, 0.08), o(kL, -0.03, 0.08, 0.07), o(kL, 0.1, -0.02, 0.02)],
        [o(kL, -0.4, -0.3, 0.12), o(kL, -0.2, -0.27, 0.15), o(kL, -0.03, -0.2, 0.14), o(kL, 0.11, -0.25, 0.06)],
        [V(0, 0.36, 0).add(o(kL, -0.42, 0, 0.13).setY(0)), V(0, 0.3, 0).add(o(kL, -0.2, 0, 0.17).setY(0)), V(0, 0.28, 0).add(o(kL, -0.02, 0, 0.15).setY(0)), V(0, 0.33, 0).add(o(kL, 0.12, 0, 0.07).setY(0))],
      ],
      folds: 4.5,
      depth: 0.05,
      ease: 0.02,
      seed: 3.7,
      cols: 30,
      len: 44,
      reach: 0.45,
      hems: [0, 1, 2],
    });
    // the end of the linen thrown over the left shoulder: down the front of the arm to the lap...
    const sh = d.j('upperarm01.L');
    d.sheet('socrates:shoulder-fall', LINEN, {
      rows: [
        [off(sh, ax, -0.09, 0.07, 0.0), off(sh, ax, -0.01, 0.09, 0.02), off(sh, ax, 0.07, 0.04, 0.03)],
        [off(sh, ax, -0.07, -0.14, 0.11), off(sh, ax, 0.02, -0.14, 0.12), off(sh, ax, 0.09, -0.14, 0.08)],
        [off(sh, ax, -0.06, -0.38, 0.12), off(sh, ax, 0.03, -0.39, 0.13), off(sh, ax, 0.1, -0.38, 0.08)],
        [off(root, ax, 0.12, 0.08, 0.17), off(root, ax, 0.2, 0.07, 0.17), off(root, ax, 0.27, 0.05, 0.12)],
      ],
      folds: 2.5,
      depth: 0.035,
      ease: 0.018,
      seed: 1.3,
      cols: 18,
      len: 30,
    });
    // ...and down his back to the bed
    d.sheet('socrates:back-fall', LINEN, {
      rows: [
        [off(sh, ax, -0.09, 0.07, 0.0), off(sh, ax, -0.01, 0.09, -0.02), off(sh, ax, 0.07, 0.04, -0.04)],
        // spreading across the back as it falls, diagonally toward the far hip, the wide cloth
        // settling over the girdle and onto the mattress behind him
        [off(sh, ax, -0.16, -0.2, -0.1), off(sh, ax, -0.02, -0.21, -0.1), off(sh, ax, 0.09, -0.19, -0.07)],
        [off(root, ax, -0.2, 0.2, -0.11), off(root, ax, 0.0, 0.21, -0.12), off(root, ax, 0.2, 0.17, -0.1)],
        [off(root, ax, -0.3, -0.08, -0.2), off(root, ax, -0.04, -0.1, -0.22), off(root, ax, 0.22, -0.1, -0.17)],
      ],
      folds: 3.5,
      depth: 0.03,
      ease: 0.02,
      seed: 2.2,
      cols: 26,
      len: 26,
      hemRoll: 0.005,
    });
  },
};

/* ---------------- the boy with the cup ---------------- */

const boy: Person = {
  name: 'boy',
  variant: 'youth',
  owner: [2],
  headH: 0.22,
  build: { scale: 1.02, limbs: 0.98, male: 1, torso: [0.98, 0.98] },
  skin: skin('#b8916a', '#5e3e28', [0.41, 0.48, 0.015]),
  pose(r, P) {
    const hip = P.at(0.405, 0.62, -5.62);
    const f = N(-0.35, 0, -1);
    r.root(V(hip.x, 0.89, -5.62), f, N(0.03, 1, 0.02));
    const head = P.at(0.39, 0.402, -5.56);
    r.spine(N(-0.06, 1, 0.12), N(-0.45, -0.15, -1), head.clone().add(V(0.0, -0.08, 0.02)), N(-1, 0, 0.15), 0.55, -0.15);
    r.fitHead(head, 1);
    r.clavicle('L', 0.15, 0.1);
    r.clavicle('R', 0.0, 0.05);
    // his left hand over his eyes, the elbow down at his side
    r.arm('L', P.at(0.374, 0.445, -5.47), N(-0.5, -1, 0.35), N(0.1, 1, -0.15), N(0.9, 0, -0.2));
    r.fingers('L', [0.25, 0.3, 0.35, 0.45], 0.4);
    // right arm down from the shoulder to a bent elbow, the bare forearm rising to the goblet:
    // its foot on his upturned fingers, the stem between thumb and index just under the bowl
    const lip = cupAxis(P);
    const grip = lip.clone().add(V(0, -0.118, 0));
    const elbow = P.at(0.488, 0.523, -5.74);
    reach(
      P.at(0.51, 0.494, -5.86),
      (w) => {
        r.arm('R', w, poleTo(r, 'R', w, elbow), N(0.75, 0.3, -0.6), N(-0.2, 1, 0.1));
        r.fingers('R', [0.95, 1.05, 1.1, 1.15], 0.55, 0.06);
      },
      () => palm(r, 'R'),
      () => grip.clone().add(V(-0.012, -0.022, 0.0)),
    );
    // left foot forward and out to the left, right foot behind on its toes
    r.leg('L', P.atY(0.334, 0.882, 0.075), N(-0.4, 0, -1), N(-1, 0, 0.3));
    r.leg('R', P.atY(0.454, 0.872, 0.1), N(0, 0, -1), N(0.15, -0.45, -1));
  },
  dress(d, P) {
    const r = d.rig;
    const ax = axes(r, 'spine02');
    const belt = P.at(0.41, 0.555, -5.6).y;
    // the red chiton, girdled, hanging straight to the knee in long pipes; its upper edge
    // slopes from his right shoulder, which it still covers, down across the bare back to
    // under the left arm, the slack blousing over the girdle
    const sh = d.j('upperarm01.R');
    const right = ax.l.clone().negate().setY(0).normalize();
    const fh = ax.f.clone().setY(0).normalize();
    const base0 = Math.atan2(fh.z, fh.x);
    const low = belt + 0.13;
    const high = sh.y + 0.03;
    const neck = (a: number) => {
      const th = a + base0;
      const s = Math.cos(th) * right.x + Math.sin(th) * right.z;
      return low + (high - low) * THREE.MathUtils.smoothstep(s, 0.05, 0.85) + 0.02 * Math.sin(a * 3 + 1);
    };
    // the body above the neckline does not hold the cloth out (the bare back is not under it)
    const mid = d.j('spine03');
    d.robe('boy:chiton', BOY_RED, any(TORSO, THIGH), {
      keep: (v) => v.y < neck(Math.atan2(v.z - mid.z, v.x - mid.x) - base0) + 0.015,
      top: high,
      neckline: neck,
      hem: (th) => 0.52 + 0.03 * Math.sin(th + 2.4) + 0.018 * Math.sin(th * 5 + 1.3),
      facing: ax.f,
      ease: 0.02,
      folds: 11,
      depth: 0.05,
      seed: 4.7,
      belt,
      flare: 0.07,
      hemRoll: 0.007,
    });
  },
};

/* ---------------- Crito ---------------- */

const crito: Person = {
  name: 'crito',
  variant: 'crito',
  owner: [1],
  headH: 0.215,
  build: { scale: 1.05, limbs: 1.06, male: 1, torso: [1.04, 1.04], belly: 0.015 },
  skin: skin('#a87a56', '#553722', [0.74, 0.54, 0.008]),
  pose(r, P) {
    const f = N(-1, 0, 0.18);
    r.root(V(1.46, 0.68, -5.47), f, N(-0.12, 1, 0.02));
    const head = P.at(0.751, 0.489, -5.44);
    r.spine(N(-0.38, 1, 0.05), N(-1, -0.2, 0.25), head.clone().add(V(0.05, -0.09, 0)), N(-0.92, 0, 0.32), -0.3, 0.05);
    r.fitHead(head, 0.6);
    r.clavicle('R', 0.05, 0.15);
    r.clavicle('L', 0.08, 0.1);
    // left arm (near side) out of the mantle to Socrates' draped left knee, the hand laid on it,
    // fingers spread over the linen (as painted, u 0.63-0.66)
    reach(
      P.at(0.668, 0.612, -5.66),
      (w) => {
        r.arm('L', w, N(0.2, -1, 0.5), N(-1, -0.3, -0.12), N(0, -1, 0.05));
        r.fingers('L', [0.25, 0.3, 0.35, 0.4], 0.25, 0.12);
      },
      () => palm(r, 'L'),
      (p) => P.at(0.648, 0.611, p.z),
      3,
    );
    // right arm (far side): the forearm up before his chest, the knuckles under his chin
    r.arm('R', P.at(0.742, 0.585, -5.38), N(0.2, -1, -0.5), N(-0.25, 1, 0.1), N(-1, 0, 0.2));
    r.fingers('R', [1.3, 1.4, 1.5, 1.5], 0.9);
    // right foot drawn back on the block's step, left foot forward on the floor
    r.leg('R', P.atY(0.722, 0.865, 0.19), N(-1, 0.6, -0.1), N(-1, 0, 0.15));
    r.leg('L', P.atY(0.676, 0.886, 0.075), N(-1, 0.5, 0.2), N(-1, -0.05, 0.35));
  },
  dress(d) {
    const r = d.rig;
    const ax = axes(r, 'spine01');
    const neck = d.j('neck01');
    // the long tunic over the lap, hanging from the knees to the feet
    d.robe('crito:tunic', CRITO_RED, any(TORSO, THIGH, SHIN), {
      keep: (v) => v.y < neck.y + 0.02,
      top: neck.y + 0.02,
      hem: 0.07,
      facing: ax.f,
      ease: 0.02,
      folds: 7,
      depth: 0.03,
      seed: 7.3,
      belt: d.j('root').y + 0.02,
      layer: true,
    });
    d.shell('crito:sleeves', CRITO_RED, UPPER_ARM, 0.016);
    // the mantle as in David's study: laid over the near (left) shoulder and upper arm, its edge
    // falling down the near side; across the back, hugging it, to the seat; settled flat on the
    // block behind him and turning down over the block's edge
    const sh = d.j('upperarm01.L');
    const shR = d.j('upperarm01.R');
    const back3 = d.j('spine03');
    const root = d.j('root');
    const fr = ax.f.clone().setY(0).normalize();
    const lt = new THREE.Vector3(fr.z, 0, -fr.x);
    const flat = (p: THREE.Vector3, l: number, f: number, y: number) => p.clone().addScaledVector(lt, l).addScaledVector(fr, f).setY(y);
    const top = 0.585;
    d.sheet('crito:mantle', CRITO_RED, {
      rows: [
        [off(sh, ax, 0.05, -0.02, 0.08), off(sh, ax, 0.02, 0.07, 0.0), off(neck, ax, 0.0, 0.03, -0.08), off(shR, ax, -0.02, 0.05, -0.06)],
        [off(sh, ax, 0.1, -0.24, 0.04), off(sh, ax, 0.06, -0.22, -0.09), off(back3, ax, 0.0, 0.0, -0.14), off(shR, ax, -0.05, -0.22, -0.1)],
        [flat(root, 0.21, 0.06, root.y + 0.02), flat(root, 0.17, -0.09, top + 0.03), flat(root, 0.0, -0.14, top + 0.02), flat(root, -0.17, -0.1, top + 0.03)],
        [flat(root, 0.22, 0.05, top - 0.06), flat(root, 0.19, -0.15, top - 0.02), flat(root, 0.0, -0.21, top - 0.07), flat(root, -0.19, -0.16, top - 0.03)],
      ],
      folds: 5,
      depth: 0.04,
      ease: 0.028,
      seed: 3.9,
      cols: 28,
      len: 40,
      reach: 0.6,
      hems: [0, 1, 2],
    });
    // its other end brought round across the lap from the far hip, over both thighs, bunched at
    // the knees and falling in long folds in front of the shins to the floor round his feet
    const kL = d.j('lowerleg01.L');
    const kR = d.j('lowerleg01.R');
    const hL = d.j('upperleg01.L');
    const hR = d.j('upperleg01.R');
    const kn = kL.clone().lerp(kR, 0.5);
    const o = (p: THREE.Vector3, l: number, y: number, f: number) => p.clone().addScaledVector(lt, l).addScaledVector(fr, f).add(V(0, y, 0));
    d.sheet('crito:mantle-lap', CRITO_RED, {
      rows: [
        [o(hR, -0.1, 0.12, 0.02), o(root, -0.04, 0.16, 0.12), o(root, 0.1, 0.14, 0.12), o(hL, 0.12, 0.1, 0.03)],
        [o(hR.clone().lerp(kR, 0.55), -0.11, 0.04, 0), o(hR.clone().lerp(kR, 0.55), 0.02, 0.09, 0), o(hL.clone().lerp(kL, 0.55), -0.02, 0.1, 0), o(hL.clone().lerp(kL, 0.55), 0.12, 0.02, 0)],
        [o(kR, -0.12, -0.04, 0.03), o(kn, -0.07, 0.07, 0.06), o(kn, 0.07, 0.07, 0.06), o(kL, 0.12, -0.03, 0.04)],
        [o(kR, -0.14, -0.3, 0.1), o(kn, -0.08, -0.26, 0.14), o(kn, 0.08, -0.25, 0.14), o(kL, 0.15, -0.3, 0.1)],
        [flat(kR, -0.15, 0.13, 0.05), flat(kn, -0.09, 0.2, 0.03), flat(kn, 0.08, 0.2, 0.06), flat(kL, 0.17, 0.12, 0.09)],
      ],
      folds: 4,
      depth: 0.05,
      ease: 0.03,
      seed: 5.5,
      cols: 28,
      len: 44,
      reach: 0.4,
      hems: [0, 1, 2],
    });
  },
};

/* ---------------- Plato ---------------- */

const plato: Person = {
  name: 'plato',
  variant: 'plato',
  owner: [7],
  headH: 0.215,
  build: { scale: 1.0, limbs: 0.98, male: 1, torso: [1.03, 1.06], belly: 0.02 },
  skin: skin('#9a7a5c', '#4a3626', [0.205, 0.655, 0.008]),
  pose(r, P) {
    const f = N(-0.92, 0, 0.38);
    r.root(V(-1.3, 0.54, -6.36), f, N(-0.1, 1, 0.05));
    const head = P.at(0.262, 0.492, -6.3);
    r.spine(N(-0.32, 1, 0.2), N(-0.85, -0.4, 0.4), head.clone().add(V(0.06, -0.08, -0.02)), N(-0.9, 0, 0.45), 0.6, 0);
    r.fitHead(head, 1);
    r.clavicle('L', -0.05, 0.25);
    r.clavicle('R', -0.05, 0.25);
    // hands clasped on the knee
    const clasp = P.at(0.203, 0.655, -6.2);
    const lft = N(0.38, 0, 0.92);
    r.arm('L', clasp.clone().addScaledVector(lft, 0.05).addScaledVector(f, 0.06), N(0, -1, 0.4), N(-0.3, -0.6, -0.8), N(-0.3, -0.2, -0.9));
    r.arm('R', clasp.clone().addScaledVector(lft, -0.05).addScaledVector(f, 0.06), N(0, -1, -0.4), N(-0.3, -0.6, 0.8), N(-0.2, -0.2, 0.9));
    r.fingers('L', [0.9, 1.0, 1.0, 1.1], 0.4);
    r.fingers('R', [0.9, 1.0, 1.0, 1.1], 0.4);
    // feet out in front, bare under the hem
    r.leg('L', P.atY(0.125, 0.842, 0.075).add(V(0, 0, 0.12)), N(-0.5, 1, 0.3), N(-1, -0.05, 0.4));
    r.leg('R', P.atY(0.1, 0.846, 0.075).add(V(0, 0, -0.12)), N(-0.5, 1, 0.3), N(-1, -0.05, 0.25));
  },
  dress(d) {
    const r = d.rig;
    const ax = axes(r, 'spine02');
    const neck = d.j('neck01');
    // the grey mantle wrapped round him from the neck, pooled on the floor; the arms reach out
    // of it to the clasped hands in their own folds (a hull through them would make a slab)
    d.shell('plato:sleeves', PLATO_GREY, any(UPPER_ARM, FOREARM), 0.022, (_v, i) => 1 - d.w(i, HAND) * 2);
    // two hangs, not one hull from the chest to the feet: round the shoulders and body down to
    // the bench, and over the lap, falling from the knees to the floor
    const seat = d.j('root').y;
    d.robe('plato:mantle', PLATO_GREY, TORSO, {
      keep: (v) => v.y < neck.y + 0.04 && v.y > seat - 0.02,
      top: neck.y + 0.04,
      hem: seat - 0.06,
      facing: ax.f,
      ease: 0.035,
      folds: 8,
      depth: 0.045,
      seed: 2.3,
      smooth: 4,
    });
    d.robe('plato:lap', PLATO_GREY, any(THIGH, SHIN), {
      keep: (v) => v.y < seat + 0.1,
      top: seat + 0.1,
      hem: 0.01,
      facing: ax.f.clone().setY(0),
      ease: 0.03,
      folds: 10,
      depth: 0.07,
      seed: 4.1,
      pool: 0.06,
    });
    // its end thrown back over the bench, falling to the floor behind him
    const root = d.j('root');
    const back = ax.f.clone().setY(0).normalize().negate();
    const lt = ax.l.clone().setY(0).normalize();
    d.sheet('plato:mantle-fall', PLATO_GREY, {
      rows: [
        [root.clone().addScaledVector(lt, 0.2).add(V(0, 0.35, 0)).addScaledVector(back, 0.12), root.clone().addScaledVector(lt, -0.15).add(V(0, 0.38, 0)).addScaledVector(back, 0.16)],
        [root.clone().addScaledVector(lt, 0.22).add(V(0, 0.0, 0)).addScaledVector(back, 0.28), root.clone().addScaledVector(lt, -0.18).add(V(0, 0.0, 0)).addScaledVector(back, 0.3)],
        [root.clone().addScaledVector(lt, 0.26).setY(0.3).addScaledVector(back, 0.38), root.clone().addScaledVector(lt, -0.2).setY(0.3).addScaledVector(back, 0.4)],
        [root.clone().addScaledVector(lt, 0.32).setY(0.0).addScaledVector(back, 0.46), root.clone().addScaledVector(lt, -0.22).setY(0.0).addScaledVector(back, 0.5)],
      ],
      folds: 4,
      depth: 0.07,
      ease: 0.03,
      seed: 8.2,
      cols: 22,
      len: 30,
    });
  },
};

/* ---------------- the man at the prison door ---------------- */

const doorMan: Person = {
  name: 'door-man',
  variant: 'youth',
  owner: [9],
  headH: 0.215,
  build: { scale: 1.0, limbs: 1.0, male: 1 },
  skin: skin('#9a7050', '#4a3222', [0.345, 0.352, 0.005]),
  pose(r, P) {
    const f = N(0.72, 0, -0.69);
    const head = P.at(0.333, 0.405, -7.42);
    r.root(V(head.x - 0.12, 0.88, head.z + 0.12), f, N(0.04, 1, -0.04));
    r.spine(N(0.12, 1, -0.1), f.clone().add(V(0, -0.1, 0)), head.clone().add(V(0, -0.08, 0)), f, 0.5, -0.1);
    r.fitHead(head, 1);
    r.clavicle('L', 0.35, 0.1);
    r.clavicle('R', 0.35, 0.1);
    const lt = N(-0.69, 0, -0.72);
    r.arm('L', P.at(0.336, 0.345, -7.52), lt.clone().multiplyScalar(0.6).add(V(0, -1, 0)), N(0.2, 1, -0.4), N(0.69, 0, -0.72));
    r.arm('R', P.at(0.356, 0.348, -7.44), lt.clone().multiplyScalar(-0.6).add(V(0, -1, 0)), N(0.2, 1, -0.4), N(0.69, 0, -0.72));
    r.fingers('L', [0.15, 0.15, 0.2, 0.2], 0.2);
    r.fingers('R', [0.15, 0.15, 0.2, 0.2], 0.2);
    const r0 = d0(r);
    r.leg('L', V(r0.x, 0.08, r0.z).addScaledVector(lt, 0.11).addScaledVector(f, 0.02), f, f);
    r.leg('R', V(r0.x, 0.08, r0.z).addScaledVector(lt, -0.11).addScaledVector(f, -0.1), f, f);
  },
  dress(d) {
    const r = d.rig;
    const ax = axes(r, 'spine02');
    const neck = d.j('neck01');
    d.robe('door-man:tunic', DOOR_BLUE, any(TORSO, THIGH), {
      keep: (v) => v.y < neck.y,
      top: neck.y,
      hem: 0.52,
      facing: ax.f,
      ease: 0.025,
      folds: 9,
      depth: 0.05,
      seed: 1.7,
      belt: d.j('root').y + 0.14,
    });
    d.shell('door-man:sleeves', DOOR_BLUE, any(UPPER_ARM, FOREARM), 0.016, (_v, i) => 1 - d.w(i, HAND) * 2);
    const sL = d.j('upperarm01.L');
    const sR = d.j('upperarm01.R');
    const back = ax.f.clone().setY(0).normalize().negate();
    // the brown cloak (as painted): off his left shoulder, down the left of his back to the calves;
    // the blue tunic shows to its right
    const mid = sL.clone().lerp(sR, 0.45);
    d.sheet('door-man:cloak', DOOR_CLOAK, {
      rows: [
        [off(sL, ax, 0.04, 0.02, 0.05), off(sL, ax, -0.02, 0.07, -0.03), off(mid, ax, 0, 0.04, -0.08)],
        [off(sL, ax, 0.08, -0.22, -0.04), off(sL, ax, 0.02, -0.22, -0.12), off(mid, ax, 0, -0.26, -0.13)],
        [sL.clone().setY(0.75).addScaledVector(back, 0.08).addScaledVector(ax.l, 0.1), sL.clone().setY(0.75).addScaledVector(back, 0.16).addScaledVector(ax.l, 0.02), mid.clone().setY(0.75).addScaledVector(back, 0.16)],
        [sL.clone().setY(0.34).addScaledVector(back, 0.1).addScaledVector(ax.l, 0.12), sL.clone().setY(0.32).addScaledVector(back, 0.18).addScaledVector(ax.l, 0.03), mid.clone().setY(0.34).addScaledVector(back, 0.18)],
      ],
      folds: 5,
      depth: 0.06,
      ease: 0.03,
      seed: 6.6,
      cols: 26,
      len: 34,
    });
  },
};

/** the posed root, for feet placed under it */
function d0(r: Rig): THREE.Vector3 {
  return r.head('root');
}

/* ---------------- the mourners on the right ---------------- */

/** the man in yellow with the blue mantle, bent over with his face in his hands */
const yellow: Person = {
  name: 'mourner-yellow',
  variant: 'youth',
  owner: [6],
  headH: 0.215,
  build: { scale: 1.05, limbs: 1.04, male: 1 },
  skin: skin('#9a7050', '#4a3222', [0.785, 0.465, 0.005]),
  pose(r, P) {
    const f = N(-0.85, 0, 0.5);
    r.root(V(2.12, 0.86, -6.42), f, N(-0.25, 1, 0.12));
    const head = P.at(0.786, 0.443, -6.2);
    r.spine(N(-0.75, 0.65, 0.35), N(-0.55, -0.75, 0.3), head.clone().add(V(0.06, 0.02, -0.02)), N(-0.85, 0, 0.45), 1.0, 0.1);
    r.fitHead(head, 1);
    r.clavicle('L', 0.15, 0.2);
    r.clavicle('R', 0.15, 0.2);
    const lt = N(0.5, 0, 0.85);
    // both hands up over his face
    r.arm('L', P.at(0.776, 0.468, -6.06), N(0.2, -1, 0.3), N(-0.4, 0.8, -0.2), N(0.2, 0, -1));
    r.arm('R', P.at(0.79, 0.472, -6.3), N(0.2, -1, -0.3), N(-0.4, 0.8, 0.2), N(0.2, 0, 1));
    r.fingers('L', [0.3, 0.35, 0.4, 0.45], 0.3);
    r.fingers('R', [0.3, 0.35, 0.4, 0.45], 0.3);
    r.leg('L', P.atY(0.885, 0.85, 0.08).addScaledVector(lt, 0.05), N(-0.85, 0.1, 0.5), f);
    r.leg('R', P.atY(0.925, 0.845, 0.08).addScaledVector(lt, -0.1), N(-0.85, 0.1, 0.5), N(-0.6, 0, 0.2));
  },
  dress(d) {
    const r = d.rig;
    const ax = axes(r, 'spine02');
    const top = Math.max(...d.points(TORSO).map((p) => p.y));
    d.robe('mourner-yellow:tunic', YELLOW, any(TORSO, THIGH), {
      top: top + 0.02,
      hem: (th) => 0.5 + 0.04 * Math.sin(th * 2 + 0.7),
      facing: ax.f.clone().setY(0),
      ease: 0.025,
      folds: 10,
      depth: 0.05,
      seed: 9.1,
      // girdled: the bent chest does not tent the skirt out to the knee
      belt: d.j('root').y + 0.08,
      flare: 0.05,
      layer: true,
    });
    d.shell('mourner-yellow:sleeves', YELLOW, any(UPPER_ARM, FOREARM), 0.018, (_v, i) => 1 - d.w(i, HAND) * 2);
    // the blue mantle with its gold border: over the far shoulder, across the back, round the near hip
    const sR = d.j('upperarm01.R');
    const sL = d.j('upperarm01.L');
    const root = d.j('root');
    const lt = ax.l.clone().setY(0).normalize();
    const sp = d.j('spine03');
    const fh = ax.f.clone().setY(0).normalize();
    const q = (l: number, f: number, y: number) => root.clone().addScaledVector(lt, l).addScaledVector(fh, f).setY(y);
    d.sheet('mourner-yellow:mantle', BLUE, {
      rows: [
        [off(sR, ax, 0.06, 0.08, 0.06), off(sR, ax, -0.04, 0.1, -0.06), off(sL, ax, -0.1, 0.1, -0.08), off(sL, ax, 0.04, 0.08, -0.04)],
        // across the bent back, lying on it rather than tented over it
        [off(sR, ax, 0.1, -0.15, -0.1), off(sp, ax, -0.08, 0, -0.13), off(sp, ax, 0.1, -0.03, -0.12), off(sL, ax, 0.12, -0.18, -0.07)],
        // round the hips to his near (left) side, the side the painter sees, and from there
        // falling in long folds past the knee to the floor, his yellow showing only above it
        [q(0.0, -0.12, root.y + 0.02), q(0.2, 0.0, root.y + 0.04), q(0.24, 0.2, root.y), q(0.1, 0.38, root.y - 0.08)],
        [q(0.06, -0.15, 0.47), q(0.3, 0.02, 0.47), q(0.34, 0.24, 0.45), q(0.16, 0.45, 0.42)],
        [q(0.07, -0.18, 0.04), q(0.33, 0.0, 0.03), q(0.4, 0.26, 0.03), q(0.2, 0.5, 0.05)],
      ],
      folds: 4,
      depth: 0.06,
      ease: 0.035,
      seed: 4.4,
      cols: 26,
      len: 44,
      reach: 0.5,
      hems: [0, 1, 2, 3],
    });
  },
};

/** standing mourner behind: robe, sleeves and a mantle over one shoulder */
function mourner(o: {
  name: string;
  owner: number[];
  scale: number;
  facing: THREE.Vector3;
  head: [number, number, number];
  headH: number;
  face: THREE.Vector3;
  bow: number;
  arms: (r: Rig, P: Painted, f: THREE.Vector3, lt: THREE.Vector3) => void;
  robe: Fabric;
  mantle: Fabric;
  hem: number;
  skinTone: Fabric;
  variant: Variant;
  mantleSide: 'L' | 'R';
}): Person {
  return {
    name: o.name,
    variant: o.variant,
    owner: o.owner,
    headH: o.headH,
    build: { scale: o.scale, limbs: 1.0, male: 1 },
    skin: o.skinTone,
    pose(r, P) {
      const f = o.facing.clone().normalize();
      const lt = V(f.z, 0, -f.x);
      // standing behind the bed, hidden below the shoulders in the painting: the hips under the head
      const head = P.at(o.head[0], o.head[1], o.head[2]);
      const root = V(head.x, 0.94 * o.scale, head.z).addScaledVector(f, -0.06);
      r.root(root, f);
      r.spine(N(0, 1, 0).addScaledVector(head.clone().sub(root).setY(0), 0.4).normalize(), f, head.clone().add(V(0, -0.085, 0)).addScaledVector(o.face, -0.02), o.face, o.bow);
      r.fitHead(head, 1);
      o.arms(r, P, f, lt);
      r.leg('L', V(root.x, 0.08, root.z).addScaledVector(lt, 0.1).addScaledVector(f, 0.03), f, f.clone().addScaledVector(lt, 0.2));
      r.leg('R', V(root.x, 0.08, root.z).addScaledVector(lt, -0.1).addScaledVector(f, -0.05), f, f.clone().addScaledVector(lt, -0.2));
    },
    dress(d) {
      const r = d.rig;
      const ax = axes(r, 'spine02');
      const neck = d.j('neck01');
      d.robe(`${o.name}:tunic`, o.robe, any(TORSO, THIGH, SHIN), {
        keep: (v) => v.y < neck.y,
        top: neck.y,
        hem: o.hem,
        facing: ax.f,
        ease: 0.025,
        folds: 10,
        depth: 0.05,
        belt: d.j('root').y + 0.14,
        seed: o.name.length * 1.3,
        pool: o.hem < 0.05 ? 0.03 : 0,
      });
      d.shell(`${o.name}:sleeves`, o.robe, UPPER_ARM, 0.016);
      // a himation: over one shoulder, diagonally across the back to the other hip, down that side
      const s = d.j(`upperarm01.${o.mantleSide}`);
      const s2 = d.j(`upperarm01.${o.mantleSide === 'L' ? 'R' : 'L'}`);
      const root = d.j('root');
      const k = o.mantleSide === 'L' ? 1 : -1;
      const f = ax.f.clone().setY(0).normalize();
      const l2 = ax.l.clone().setY(0).normalize().multiplyScalar(-k);
      const knee = Math.max(o.hem + 0.08, 0.42);
      d.sheet(`${o.name}:mantle`, o.mantle, {
        rows: [
          [s.clone().addScaledVector(f, 0.07).add(V(0, 0.0, 0)), s.clone().add(V(0, 0.045, 0)), s.clone().addScaledVector(f, -0.09).add(V(0, 0.02, 0))],
          [s.clone().lerp(s2, 0.3).addScaledVector(f, -0.13).add(V(0, -0.18, 0)), s.clone().lerp(s2, 0.45).addScaledVector(f, -0.14).add(V(0, -0.3, 0)), s.clone().lerp(s2, 0.55).addScaledVector(f, -0.13).add(V(0, -0.42, 0))],
          [root.clone().addScaledVector(l2, 0.12).addScaledVector(f, -0.14).add(V(0, 0.12, 0)), root.clone().addScaledVector(l2, 0.22).addScaledVector(f, -0.06).add(V(0, 0.06, 0)), root.clone().addScaledVector(l2, 0.24).addScaledVector(f, 0.08).add(V(0, 0.02, 0))],
          [root.clone().addScaledVector(l2, 0.16).addScaledVector(f, -0.12).setY(knee), root.clone().addScaledVector(l2, 0.25).addScaledVector(f, -0.04).setY(knee - 0.04), root.clone().addScaledVector(l2, 0.27).addScaledVector(f, 0.1).setY(knee + 0.02)],
        ],
        folds: 3,
        depth: 0.045,
        ease: 0.03,
        seed: o.name.length * 0.7,
        cols: 20,
        len: 34,
        hems: [0, 1, 2, 3],
      });
    },
  };
}

const youthFair = mourner({
  name: 'mourner-fair',
  owner: [8],
  scale: 1.0,
  variant: 'youth',
  facing: N(-0.45, 0, 0.9),
  head: [0.755, 0.384, -6.9],
  headH: 0.2,
  face: N(-0.55, -0.1, 0.83),
  bow: 0.35,
  arms(r, P, f, lt) {
    const c = P.at(0.75, 0.52, -6.78);
    r.arm('L', c.clone().addScaledVector(lt, 0.03), N(0, -1, -0.2), f.clone().add(V(0, -0.6, 0)), lt.clone().negate());
    r.arm('R', c.clone().addScaledVector(lt, -0.04), N(0, -1, -0.2), f.clone().add(V(0, -0.6, 0)), lt);
    r.fingers('L', [0.8, 0.9, 1, 1], 0.4);
    r.fingers('R', [0.8, 0.9, 1, 1], 0.4);
  },
  robe: SLATE,
  mantle: SLATE,
  hem: 0.35,
  skinTone: skin('#a88262', '#4e3626', [0.755, 0.4, 0.004]),
  mantleSide: 'L',
});

const youthDark = mourner({
  name: 'mourner-dark',
  owner: [8],
  scale: 1.02,
  variant: 'youth',
  facing: N(-0.8, 0, 0.6),
  head: [0.78, 0.38, -7.02],
  headH: 0.215,
  face: N(-0.8, 0, 0.6),
  bow: 0.05,
  arms(r, P, f, lt) {
    r.arm('L', P.at(0.795, 0.43, -6.95), N(0.3, -1, -0.3), N(-0.3, 1, 0.1), N(-0.8, 0, 0.6));
    r.fingers('L', [0.9, 1.1, 1.3, 1.4], 0.6);
    r.arm('R', r.head('root').addScaledVector(lt, -0.2).add(V(0, -0.15, 0)).addScaledVector(f, 0.05), N(0, 0, -1), V(0, -1, 0), lt);
    r.fingers('R', [0.3, 0.35, 0.4, 0.4], 0.2);
  },
  robe: MAUVE,
  mantle: DARK,
  hem: 0.3,
  skinTone: skin('#9a7050', '#4a3222', [0.782, 0.39, 0.004]),
  mantleSide: 'L',
});

const oldMan = mourner({
  name: 'mourner-old',
  owner: [8],
  scale: 1.0,
  variant: 'plato',
  facing: N(-0.35, 0, 0.95),
  head: [0.861, 0.383, -6.96],
  headH: 0.215,
  face: N(-0.4, 0.15, 0.9),
  bow: -0.12,
  arms(r, P) {
    // both hands pressed to his temples
    r.arm('R', P.at(0.836, 0.395, -6.9), N(-0.6, -0.6, 0.2), N(0.2, 1, 0.3), N(1, 0, 0));
    r.arm('L', P.at(0.878, 0.398, -6.98), N(0.6, -0.6, 0.2), N(-0.2, 1, 0.3), N(-1, 0, 0));
    r.fingers('L', [0.4, 0.45, 0.5, 0.55], 0.3, 0.1);
    r.fingers('R', [0.4, 0.45, 0.5, 0.55], 0.3, 0.1);
  },
  robe: OCHRE,
  mantle: DARK,
  hem: 0.03,
  skinTone: skin('#a07a58', '#4e3424', [0.855, 0.4, 0.004]),
  mantleSide: 'R',
});

const redMan = mourner({
  name: 'mourner-red',
  owner: [8],
  scale: 1.04,
  variant: 'youth',
  facing: N(0.45, 0, -0.9),
  head: [0.91, 0.377, -7.06],
  headH: 0.215,
  face: N(0.2, 0, -1),
  bow: 0.2,
  arms(r, P) {
    // left hand on his head, right arm flung up toward the corner
    r.arm('L', P.at(0.897, 0.372, -7.0), N(-0.7, -0.4, 0.2), N(0.3, 0.5, -0.5), N(0.3, -0.5, -0.5));
    r.fingers('L', [0.4, 0.45, 0.5, 0.55], 0.3, 0.1);
    r.arm('R', P.at(0.982, 0.315, -7.05), N(0.6, -0.5, 0.4), N(0, 1, 0.1), N(0, 0, 1));
    r.fingers('R', [0.15, 0.2, 0.25, 0.3], 0.2, 0.2);
  },
  robe: RED,
  mantle: DARK,
  hem: 0.45,
  skinTone: skin('#9a7050', '#4a3222', [0.984, 0.31, 0.006]),
  mantleSide: 'L',
});

export const CAST: Person[] = [socrates, boy, crito, plato, doorMan, yellow, youthFair, youthDark, oldMan, redMan];

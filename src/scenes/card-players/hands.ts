import * as THREE from 'three';
import { block, chain, cone, ellipsoid, Field, type Prim } from './sculpt';

/**
 * A working man's hand: a thick palm with the heel and the thumb's ball, four jointed fingers and
 * an opposable thumb, each finger bent at its three knuckles by its own curl. Built as one smooth
 * volume (sculpt.ts) at a few millimetres so each finger reads on its own.
 */

export const SKIN = 7;
export const CUFF = 10;
export const NAIL = 11;

export interface HandPose {
  /** centre of the wrist */
  wrist: THREE.Vector3;
  /** from the wrist toward the knuckles */
  dir: THREE.Vector3;
  /** the way the palm faces (perpendicular-ised against dir) */
  palm: THREE.Vector3;
  side: 'right' | 'left';
  /** bend of index, middle, ring, little finger (radians at the first knuckle; later knuckles follow) */
  curl: [number, number, number, number];
  /** how far the fingers fan apart (radians across the four) */
  spread?: number;
  /** thumb: opposition (0 alongside the index, 1 across the palm) and bend */
  thumb?: { oppose: number; curl: number };
  scale?: number;
}

/** points of each finger's chain and the tips of the thumb, for gripping things placed afterwards */
export interface HandSolid {
  prims: Prim[];
  tips: THREE.Vector3[];
  frame: { f: THREE.Vector3; n: THREE.Vector3; t: THREE.Vector3 };
  /** lowest point of the hand's surface (world y) */
  low: number;
  /** where something held in the closed hand sits: inside the curl of the fingers */
  grip: THREE.Vector3;
}

const rot = (v: THREE.Vector3, axis: THREE.Vector3, a: number) => v.clone().applyAxisAngle(axis, a);

export function hand(p: HandPose): HandSolid {
  const s = p.scale ?? 1;
  const f = p.dir.clone().normalize();
  const n = p.palm.clone().addScaledVector(f, -p.palm.dot(f)).normalize();
  // toward the thumb: cross(f, n) for a right hand, the other way for a left
  const t = new THREE.Vector3().crossVectors(f, n).multiplyScalar(p.side === 'right' ? 1 : -1).normalize();
  const W = p.wrist;
  const at = (a: number, b: number, c: number) => W.clone().addScaledVector(f, a * s).addScaledVector(t, b * s).addScaledVector(n, c * s);
  const prims: Prim[] = [];
  const reg = { region: SKIN };
  let low = Infinity;
  const lowest = (q: THREE.Vector3, r: number) => (low = Math.min(low, q.y - r));
  // Measured on a large working hand: wrist crease to the middle knuckle 0.10 m, across the
  // knuckles 0.084 m, the palm 0.028 m thick; fingers 0.075-0.087 m from knuckle to tip and
  // 0.018 m wide at the base. Each finger is its own form, meeting its neighbours in a crease
  // rather than melting into a mitten.
  // wrist: wider than it is thick
  prims.push(block(at(-0.012, 0, -0.001), [0.03 * s, 0.0165 * s, 0.027 * s], 0.0155 * s, { ...reg, axes: [f, n, t], k: 0.012 }));
  // palm: a rounded slab, the heel and the two balls (thumb and little finger) under it
  const pc = at(0.052, 0.0, -0.001);
  const ph: [number, number, number] = [0.05 * s, 0.014 * s, 0.04 * s];
  prims.push(block(pc, ph, 0.012 * s, { ...reg, axes: [f, n, t], k: 0.012 }));
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) lowest(pc.clone().addScaledVector(f, a * ph[0]).addScaledVector(n, b * ph[1]).addScaledVector(t, c * ph[2]), -0.004 * s);
  const ball = at(0.034, 0.026, 0.007);
  prims.push(ellipsoid(ball, [0.028 * s, 0.014 * s, 0.014 * s], { ...reg, axes: [f, t, n], k: 0.012 }));
  lowest(ball, 0.014 * s);
  prims.push(ellipsoid(at(0.045, -0.029, 0.005), [0.03 * s, 0.01 * s, 0.01 * s], { ...reg, axes: [f, t, n], k: 0.01 }));
  // fingers: three phalanges each, tapering, the back of the last one carrying the nail
  const lens = [
    [0.038, 0.023, 0.018],
    [0.042, 0.026, 0.019],
    [0.04, 0.025, 0.019],
    [0.031, 0.019, 0.016],
  ];
  const rad = [0.009, 0.0094, 0.0089, 0.008];
  const across = [0.0285, 0.0095, -0.0095, -0.027];
  const reach = [0.094, 0.099, 0.096, 0.088];
  // closed fingers lie side by side; an open hand fans them a little
  const spread = p.spread ?? 0.12 * Math.max(0, 1 - Math.max(...p.curl) / 1.2);
  const tips: THREE.Vector3[] = [];
  // the middle joints of the four fingers (for packing a closed hand into one mass)
  const folds: THREE.Vector3[] = [];
  const nail = (q: THREE.Vector3, d: THREE.Vector3, back: THREE.Vector3, r: number) => {
    const sd = new THREE.Vector3().crossVectors(d, back).normalize();
    prims.push(ellipsoid(q.clone().addScaledVector(d, -0.007 * s).addScaledVector(back, r * 0.72), [0.0072 * s, 0.0026 * s, r * 0.78], { region: NAIL, axes: [d, back, sd], k: 0.002 }));
  };
  for (let i = 0; i < 4; i++) {
    const base = at(reach[i], across[i], -0.003 + 0.002 * Math.abs(i - 1.5));
    let d = rot(f, n, (1.5 - i) * (spread / 3) * (p.side === 'right' ? 1 : -1));
    const side = new THREE.Vector3().crossVectors(d, n).normalize();
    let back = n.clone().negate();
    const pts = [base.clone().addScaledVector(d, -0.014 * s), base];
    let q = base;
    // a finger closes once: the middle knuckle stops near a right angle and a half, the last one
    // short of a right angle, so a fist folds the tips into the palm instead of looping through it
    const bends = [p.curl[i], Math.min(p.curl[i] * 1.25, 1.62), Math.min(p.curl[i] * 0.8, 0.75)];
    for (let j = 0; j < 3; j++) {
      // each knuckle folds the finger toward the palm
      d = rot(d, side, bends[j]);
      back = rot(back, side, bends[j]);
      q = q.clone().addScaledVector(d, lens[i][j] * s);
      pts.push(q);
    }
    tips.push(q);
    folds.push(pts[2].clone().lerp(pts[3], 0.5));
    const r0 = rad[i] * s;
    const rr = [r0 * 1.02, r0, r0 * 0.9, r0 * 0.82, r0 * 0.72];
    pts.forEach((pt, j) => lowest(pt, rr[j]));
    // the root joins the palm softly; the phalanges keep their own edges against the neighbours
    prims.push(cone(pts[0], pts[1], rr[0], rr[1], { ...reg, k: 0.004 }));
    for (let j = 1; j + 1 < pts.length; j++) prims.push(cone(pts[j], pts[j + 1], rr[j], rr[j + 1], { ...reg, k: 0.0022 }));
    // the knuckle standing on the back of the hand
    prims.push(ellipsoid(base.clone().addScaledVector(n, -0.006 * s), [r0 * 0.9, r0 * 0.9, r0 * 0.9], { ...reg, k: 0.005 }));
    nail(q, d, back, rr[4]);
  }
  // A closed hand: the folded fingers press against each other into one block, only the creases
  // between them showing, instead of four separate hooks.
  const closed = (p.curl[0] + p.curl[1] + p.curl[2] + p.curl[3]) / 4;
  if (closed > 1.1) {
    const c = folds.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / 4);
    const across = folds[0].clone().sub(folds[3]).normalize();
    const out = c.clone().sub(at(0.07, 0, 0)).normalize();
    const third = new THREE.Vector3().crossVectors(across, out).normalize();
    const w = Math.min(1, (closed - 1.1) / 0.3);
    prims.push(ellipsoid(c.clone().addScaledVector(out, -0.003 * s), [0.034 * s, 0.012 * s * w + 0.004 * s, 0.018 * s], { ...reg, axes: [across, out, third], k: 0.005 }));
  }
  // thumb: from the ball of the palm out and round toward the fingers
  // A relaxed thumb lies some 35 degrees off the index and is never quite straight; its metacarpal
  // starts inside the ball of the thumb, so only about 6 cm of it stands free of the palm.
  const th0 = p.thumb ?? { oppose: 0.4, curl: 0.4 };
  const th = { oppose: th0.oppose, curl: Math.max(th0.curl, 0.35) };
  const t0 = at(0.018, 0.025, 0.008);
  // opposition swings it in across the palm (toward the little finger) as well as forward of it
  let d = f.clone().multiplyScalar(0.75).addScaledVector(t, 0.5 - 0.55 * th.oppose).addScaledVector(n, 0.2 + 0.35 * th.oppose).normalize();
  // and it flexes toward the middle of the palm, not straight down its face
  const flexTo = n.clone().addScaledVector(t, -0.7 * th.oppose).normalize();
  let back = new THREE.Vector3().crossVectors(d, n).multiplyScalar(p.side === 'right' ? -1 : 1).normalize();
  back.addScaledVector(n, -0.6).normalize();
  const tpts = [t0];
  let q = t0;
  const tl = [0.036, 0.027, 0.022];
  for (let j = 0; j < 3; j++) {
    q = q.clone().addScaledVector(d, tl[j] * s);
    tpts.push(q);
    // the thumb bends in over the palm
    const ax = new THREE.Vector3().crossVectors(d, flexTo).normalize();
    const a = th.curl * (j === 0 ? 0.6 : 1);
    d = rot(d, ax, a);
    back = rot(back, ax, a);
  }
  tips.push(q);
  const tr = [0.0135 * s, 0.011 * s, 0.0097 * s, 0.0085 * s];
  tpts.forEach((pt, j) => lowest(pt, tr[j]));
  prims.push(cone(tpts[0], tpts[1], tr[0], tr[1], { ...reg, k: 0.01 }));
  for (let j = 1; j < 3; j++) prims.push(cone(tpts[j], tpts[j + 1], tr[j], tr[j + 1], { ...reg, k: 0.003 }));
  nail(q, tpts[3].clone().sub(tpts[2]).normalize(), back, tr[3]);
  const grip = at(0.098, 0.004, 0.024);
  return { prims, tips, frame: { f, n, t }, low, grip };
}

/** the same hand laid on a surface at height y: lifted or lowered until its lowest point touches */
export function restOn(p: HandPose, y: number, onlyLift = false): HandSolid {
  const h = hand(p);
  const dy = y + 0.0015 - h.low;
  if (Math.abs(dy) < 1e-4 || (onlyLift && dy < 0)) return h;
  return hand({ ...p, wrist: p.wrist.clone().add(new THREE.Vector3(0, dy, 0)) });
}

/** a field holding one or more hands (meshed together when they are close) */
export function handField(...hs: HandSolid[]): Field {
  const fld = new Field(0.02);
  for (const h of hs) fld.add(h.prims);
  return fld;
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { addMesh, coat, loft, vcMaterial, type Station, type V3 } from './sculpt';

/**
 * A heavy Percheron-type horse sculpted in the round for the parts of the fair
 * outside the canvas. Local frame: +X toward the head, Y up from the hoof
 * soles, Z across the body. Barrel, neck and head are closed lofts with a
 * painted coat; legs are jointed (forearm/gaskin, knee/hock, cannon, fetlock
 * with feathering, hoof); mane, forelock, ears, tail and halter are separate.
 */

export interface HorseOptions {
  name: string;
  /** ground position (world x, z) of the middle of the barrel */
  at: [number, number];
  /** heading: world direction of the head, radians (0 = +X, PI/2 = -Z) */
  heading: number;
  /** withers height / 1.65 m */
  scale?: number;
  coat: string;
  /** dapple lace colour (greys) */
  dapple?: string;
  /** lower legs */
  points: string;
  mane: string;
  /** 0 = grazing, 0.5 = carried, 1 = high and tossed */
  neck?: number;
  /** turn of the head to the left (+) or right (-), radians */
  turn?: number;
  /** foot offsets along the body (m): near fore, far fore, near hind, far hind */
  stride?: [number, number, number, number];
  /** which leg (0..3) is lifted in the step, if any */
  lift?: number;
  tail?: 'hang' | 'knot' | 'swish' | 'none';
  /** false: no hind legs (a painted relief carries them) */
  hind?: boolean;
  /** long hair over the pasterns (default true) */
  feather?: boolean;
  halter?: string;
  seed?: number;
}

export interface Horse {
  group: THREE.Group;
  /** local points for riders and lead ropes */
  saddle: THREE.Vector3;
  muzzle: THREE.Vector3;
  poll: THREE.Vector3;
}

/** [x, y, half-height, half-width] from dock to breast */
const BARREL: Array<[number, number, number, number]> = [
  [-1.0, 1.33, 0.1, 0.12],
  [-0.93, 1.32, 0.26, 0.25],
  [-0.78, 1.3, 0.34, 0.32],
  [-0.55, 1.26, 0.38, 0.35],
  [-0.25, 1.2, 0.4, 0.37],
  [0.08, 1.18, 0.41, 0.38],
  [0.38, 1.21, 0.4, 0.35],
  [0.62, 1.26, 0.36, 0.3],
  [0.8, 1.21, 0.27, 0.23],
  [0.9, 1.14, 0.12, 0.13],
];

export function buildHorse(a: AtelierContext, o: HorseOptions): Horse {
  const s = o.scale ?? 1;
  const g = new THREE.Group();
  g.name = o.name;
  const gx = o.at[0];
  const gz = o.at[1];
  g.position.set(gx, a.ground(gx, gz), gz);
  g.rotation.y = o.heading;
  g.scale.setScalar(s);
  a.scene.add(g);

  const seed = o.seed ?? 1;
  const mat = vcMaterial(a);
  const paint = coat(o.coat, { dapple: o.dapple, dark: o.points, seed });
  const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

  // barrel
  const body: Station[] = BARREL.map(([x, y, ry, rz]) => ({ c: V(x, y), ry, rz }));
  addMesh(`${o.name}:barrel`, loft(body, paint, 18), mat, g);

  // neck: from the shoulder up to the poll, arched along the crest
  const nk = o.neck ?? 0.5;
  const turn = o.turn ?? 0;
  const ang = (12 + nk * 50) * (Math.PI / 180);
  const base = V(0.55, 1.38);
  const L = 0.86;
  const neckSt: Station[] = [];
  const NS = 7;
  let poll = V(0, 0);
  for (let i = 0; i <= NS; i++) {
    const t = i / NS;
    const tw = turn * t * t;
    const r = L * t;
    const arch = Math.sin(t * Math.PI) * 0.07;
    const fx = Math.cos(ang) * r - Math.sin(ang) * arch;
    const fy = Math.sin(ang) * r + Math.cos(ang) * arch;
    const c = V(base.x + fx * Math.cos(tw), base.y + fy, fx * Math.sin(tw));
    neckSt.push({ c, ry: 0.31 - 0.18 * t, rz: 0.21 - 0.11 * t });
    poll = c;
  }
  addMesh(`${o.name}:neck`, loft(neckSt, paint, 16), mat, g);

  // head: poll to muzzle, hanging down from the neck line
  const hang = ang - (118 * Math.PI) / 180;
  const hd = V(Math.cos(hang) * Math.cos(turn), Math.sin(hang), Math.cos(hang) * Math.sin(turn)).normalize();
  const side = V(-hd.z, 0, hd.x).normalize();
  const HL = 0.62;
  const headSt: Station[] = [
    { c: poll.clone().addScaledVector(hd, -0.03), ry: 0.1, rz: 0.09 },
    { c: poll.clone().addScaledVector(hd, 0.12).add(V(0, 0.02, 0)), ry: 0.15, rz: 0.11 },
    { c: poll.clone().addScaledVector(hd, 0.28), ry: 0.12, rz: 0.09 },
    { c: poll.clone().addScaledVector(hd, 0.45), ry: 0.1, rz: 0.075 },
    { c: poll.clone().addScaledVector(hd, HL - 0.04), ry: 0.085, rz: 0.075 },
    { c: poll.clone().addScaledVector(hd, HL), ry: 0.04, rz: 0.05 },
  ];
  addMesh(`${o.name}:head`, loft(headSt, paint, 14), mat, g);
  const muzzle = poll.clone().addScaledVector(hd, HL - 0.03);
  // ears, eyes, nostrils
  const up = V(0, 1, 0);
  for (const sgn of [-1, 1]) {
    const eb = poll.clone().addScaledVector(side, 0.055 * sgn).add(V(0, 0.07, 0));
    const tip = eb.clone().addScaledVector(up, 0.13).addScaledVector(hd, -0.05).addScaledVector(side, 0.03 * sgn);
    a.limb(`${o.name}:ear`, arr(eb), arr(tip), 0.032, 0.006, o.coat, g);
    const eye = poll.clone().addScaledVector(hd, 0.16).addScaledVector(side, 0.105 * sgn).add(V(0, 0.03, 0));
    a.ellipsoid(`${o.name}:eye`, arr(eye), [0.022, 0.018, 0.022], '#14100d', g);
    const nos = muzzle.clone().addScaledVector(side, 0.045 * sgn).addScaledVector(hd, 0.01);
    a.ellipsoid(`${o.name}:nostril`, arr(nos), [0.02, 0.025, 0.02], '#2b2420', g);
  }
  // halter: noseband ring and cheek straps
  if (o.halter) {
    const nb = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 18), a.material(o.halter));
    nb.name = `${o.name}:noseband`;
    nb.position.copy(poll.clone().addScaledVector(hd, 0.4));
    nb.quaternion.setFromUnitVectors(V(0, 0, 1), hd);
    nb.scale.set(0.95, 1.1, 1);
    nb.castShadow = true;
    g.add(nb);
    for (const sgn of [-1, 1]) {
      const p0 = poll.clone().addScaledVector(side, 0.1 * sgn).add(V(0, 0.04, 0));
      const p1 = poll.clone().addScaledVector(hd, 0.4).addScaledVector(side, 0.09 * sgn);
      a.limb(`${o.name}:cheekpiece`, arr(p0), arr(p1), 0.012, 0.012, o.halter, g);
    }
  }

  // mane along the crest and forelock
  for (let i = 1; i < neckSt.length; i++) {
    const c = neckSt[i].c;
    const top = c.clone().add(V(-Math.sin(ang) * neckSt[i].ry * 0.9, Math.cos(ang) * neckSt[i].ry * 0.9, 0));
    a.ellipsoid(`${o.name}:mane`, [top.x, top.y, top.z + 0.05], [0.12, 0.07, 0.05], o.mane, g);
    const lock = top.clone().add(V(-0.04, -0.12, 0.1));
    a.limb(`${o.name}:mane-lock`, arr(top), arr(lock), 0.04, 0.01, o.mane, g);
  }
  a.ellipsoid(`${o.name}:forelock`, arr(poll.clone().addScaledVector(hd, 0.1).add(V(0, 0.05, 0))), [0.07, 0.05, 0.05], o.mane, g);

  // legs
  const stride = o.stride ?? [0.08, -0.1, -0.06, 0.1];
  const legs: Array<{ fore: boolean; z: number; dx: number; i: number }> = [
    { fore: true, z: 0.19, dx: stride[0], i: 0 },
    { fore: true, z: -0.19, dx: stride[1], i: 1 },
    { fore: false, z: 0.2, dx: stride[2], i: 2 },
    { fore: false, z: -0.2, dx: stride[3], i: 3 },
  ];
  for (const l of legs) if (l.fore || o.hind !== false) leg(a, g, o, l.fore, l.z, l.dx, o.lift === l.i);

  // tail
  const dock = V(-1.02, 1.3, 0);
  const tailMode = o.tail ?? 'hang';
  if (tailMode === 'none') {
    // the painted quarters carry the tail
  } else if (tailMode === 'knot') {
    a.ellipsoid(`${o.name}:tail-knot`, [-1.1, 1.17, 0], [0.1, 0.13, 0.1], o.mane, g);
    a.limb(`${o.name}:tail-dock`, arr(dock), [-1.1, 1.17, 0], 0.08, 0.08, o.mane, g);
    for (let k = 0; k < 4; k++) a.limb(`${o.name}:tail-tuft`, [-1.1, 1.1, 0], [-1.16 - 0.03 * k, 0.86 + 0.04 * k, (k - 1.5) * 0.04], 0.05, 0.01, o.mane, g);
  } else {
    const sw = tailMode === 'swish' ? 0.22 : 0.04;
    let prev = dock;
    for (let k = 1; k <= 6; k++) {
      const t = k / 6;
      const p = V(-1.06 - 0.12 * Math.sin(t * 2.2), 1.3 - 0.82 * t, sw * Math.sin(t * 2.4));
      a.limb(`${o.name}:tail`, arr(prev), arr(p), 0.085 - 0.04 * t + 0.02 * Math.sin(t * 3), 0.07 - 0.04 * t, o.mane, g);
      prev = p;
    }
  }

  return { group: g, saddle: V(0.15, 1.6, 0), muzzle, poll };
}

function arr(p: THREE.Vector3): V3 {
  return [p.x, p.y, p.z];
}

function leg(a: AtelierContext, g: THREE.Group, o: HorseOptions, fore: boolean, z: number, dx: number, lifted: boolean): void {
  const n = `${o.name}:${fore ? 'fore' : 'hind'}`;
  const hx = fore ? 0.55 : -0.72;
  const top: V3 = [hx, fore ? 1.02 : 1.08, z * 0.9];
  let joint: V3;
  let fet: V3;
  let hoof: V3;
  if (!lifted) {
    joint = fore ? [hx + dx * 0.45 + 0.02, 0.55, z] : [hx + dx * 0.4 - 0.12, 0.62, z];
    fet = [hx + dx * 0.9, 0.19, z];
    hoof = [hx + dx, 0.05, z];
  } else if (fore) {
    joint = [hx + 0.16, 0.6, z];
    fet = [hx + 0.02, 0.36, z];
    hoof = [hx - 0.06, 0.27, z];
  } else {
    joint = [hx - 0.2, 0.66, z];
    fet = [hx - 0.12, 0.26, z];
    hoof = [hx - 0.08, 0.13, z];
  }
  // upper limb: forearm or gaskin, heavily muscled at the top
  a.limb(`${n}:upper`, top, joint, fore ? 0.14 : 0.16, 0.075, o.coat, g);
  a.ellipsoid(`${n}:joint`, joint, [0.075, 0.08, 0.07], o.points, g);
  a.limb(`${n}:cannon`, joint, fet, 0.06, 0.055, o.points, g);
  a.ellipsoid(`${n}:fetlock`, fet, [0.075, 0.07, 0.07], o.points, g);
  // feathering of a draught horse: long hair over the pastern
  if (o.feather !== false) a.limb(`${n}:feather`, [fet[0] - 0.04, fet[1] + 0.06, fet[2]], [hoof[0] - 0.03, hoof[1] + 0.01, hoof[2]], 0.06, 0.11, o.mane, g);
  a.limb(`${n}:hoof`, [hoof[0], hoof[1] - 0.05, hoof[2]], [hoof[0] + 0.01, hoof[1] + 0.06, hoof[2]], 0.085, 0.07, '#2b2520', g);
  // muscle mass where the leg meets the body
  if (fore) a.ellipsoid(`${n}:arm`, [hx + 0.04, 1.0, z * 0.85], [0.17, 0.2, 0.12], o.coat, g);
  else a.ellipsoid(`${n}:thigh`, [hx - 0.05, 1.08, z * 0.85], [0.24, 0.25, 0.14], o.coat, g);
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { addMesh, coat, loft, vcMaterial, type V3 } from './sculpt';

/**
 * Grooms, dealers and onlookers of the 1850s market, modelled in the round:
 * shoes, tapered trousers, a lofted torso in blouse, shirt or coat, sleeves
 * with bare forearms where rolled, hands, neck, head with hair, and a cap,
 * top hat or wide felt hat. Local frame: +X forward, Y up from the soles.
 */

export interface PersonOptions {
  name: string;
  at: [number, number];
  /** facing direction, radians (0 = +X, PI/2 = -Z) */
  heading: number;
  /** standing height without hat, metres */
  height?: number;
  pose?: 'stand' | 'walk' | 'sit' | 'lead' | 'ride';
  top: string;
  legs: string;
  /** long coat over the top */
  coat?: string;
  hat?: 'cap' | 'top' | 'wide' | 'none';
  hatColor?: string;
  skin?: string;
  hair?: string;
  /** seat height above the ground for 'sit' (bank edge) or the saddle for 'ride' */
  seat?: number;
  /** rolled sleeves show bare forearms */
  rolled?: boolean;
  /** full beard (the dealers); otherwise a moustache on some */
  beard?: boolean;
  /** world point the lead hand reaches toward (pose 'lead') */
  reach?: THREE.Vector3;
}

export function buildPerson(a: AtelierContext, o: PersonOptions, parent?: THREE.Object3D): THREE.Group {
  const H = o.height ?? 1.74;
  const k = H / 1.74;
  const g = new THREE.Group();
  g.name = o.name;
  const host = parent ?? a.scene;
  if (parent) g.position.set(o.at[0], 0, o.at[1]);
  else g.position.set(o.at[0], a.ground(o.at[0], o.at[1]), o.at[1]);
  g.rotation.y = o.heading;
  g.scale.setScalar(k);
  host.add(g);
  const pose = o.pose ?? 'stand';
  const skin = o.skin ?? '#b9825e';
  const hair = o.hair ?? '#2a1f18';
  const n = o.name;
  const sitting = pose === 'sit' || pose === 'ride';
  const hipY = pose === 'sit' ? (o.seat ?? 0.45) + 0.1 : pose === 'ride' ? (o.seat ?? 0) + 0.12 : 0.93;

  // legs
  for (const side of [-1, 1]) {
    const z = 0.1 * side;
    let knee: V3;
    let ankle: V3;
    if (pose === 'sit') {
      knee = [0.42, hipY + 0.02, z * 1.3];
      ankle = [0.5, Math.max(0.08, hipY - 0.42), z * 1.4];
    } else if (pose === 'ride') {
      knee = [0.2, hipY - 0.3, 0.44 * side];
      ankle = [0.12, hipY - 0.72, 0.4 * side];
    } else {
      const sw = pose === 'walk' || pose === 'lead' ? 0.2 * side : 0.03 * side;
      knee = [sw * 0.6 + 0.03, 0.5, z];
      ankle = [sw, 0.08, z];
    }
    a.limb(`${n}:thigh`, [0, hipY, z * 0.9], knee, 0.085, 0.063, o.legs, g);
    a.limb(`${n}:shin`, knee, ankle, 0.062, 0.045, o.legs, g);
    a.ellipsoid(`${n}:shoe`, [ankle[0] + 0.07, ankle[1] - 0.03, ankle[2]], [0.13, 0.05, 0.055], '#1f1914', g);
  }

  // torso: hips to shoulders, a little forward lean
  const lean = pose === 'lead' ? 0.1 : pose === 'walk' ? 0.05 : sitting ? 0.06 : 0.02;
  const torsoTop = hipY + 0.58;
  const paint = coat(o.coat ?? o.top, { seed: o.name.length });
  const st = [
    { c: new THREE.Vector3(0, hipY - 0.04, 0), ry: 0.12, rz: 0.17 },
    { c: new THREE.Vector3(lean * 0.2, hipY + 0.14, 0), ry: 0.12, rz: 0.165 },
    { c: new THREE.Vector3(lean * 0.5, hipY + 0.34, 0), ry: 0.13, rz: 0.19 },
    { c: new THREE.Vector3(lean * 0.8, hipY + 0.5, 0), ry: 0.12, rz: 0.2 },
    { c: new THREE.Vector3(lean, torsoTop, 0), ry: 0.08, rz: 0.15 },
  ];
  // a lofted torso stands upright: rotate stations so the path runs up Y with the section across X/Z
  const torsoGeo = loft(st.map((s) => ({ c: s.c, ry: s.ry, rz: s.rz })), paint, 14);
  addMesh(`${n}:torso`, torsoGeo, vcMaterial(a), g);
  if (o.coat && pose !== 'ride' && pose !== 'sit') {
    // coat skirts to the knee
    a.limb(`${n}:coat-skirt`, [lean * 0.1, hipY + 0.1, 0], [lean * 0.05 - 0.02, 0.5, 0], 0.18, 0.21, o.coat, g);
  }
  // shoulders, arms
  const shoulderY = torsoTop - 0.05;
  for (const side of [-1, 1]) {
    const sh: V3 = [lean, shoulderY, 0.19 * side];
    let elbow: V3;
    let hand: V3;
    if (pose === 'lead' && side === 1) {
      g.updateWorldMatrix(true, false);
      const r = o.reach ? g.worldToLocal(o.reach.clone()) : new THREE.Vector3(0.6, 1.3, 0.25);
      const dir = r.clone().sub(new THREE.Vector3(...sh));
      const len = Math.min(0.62, dir.length());
      dir.normalize().multiplyScalar(len);
      elbow = [sh[0] + dir.x * 0.5, sh[1] + dir.y * 0.5 - 0.05, sh[2] + dir.z * 0.5];
      hand = [sh[0] + dir.x, sh[1] + dir.y, sh[2] + dir.z];
    } else if (pose === 'ride') {
      elbow = [lean + 0.12, shoulderY - 0.25, 0.22 * side];
      hand = [lean + 0.38, shoulderY - 0.32, 0.1 * side];
    } else if (pose === 'sit') {
      elbow = [lean + 0.12, shoulderY - 0.27, 0.22 * side];
      hand = [0.36, hipY + 0.08, 0.14 * side];
    } else {
      const sw = pose === 'walk' ? -0.12 * side : 0.02;
      elbow = [lean + sw * 0.5, shoulderY - 0.29, 0.23 * side];
      hand = [lean + sw + 0.05, shoulderY - 0.56, 0.21 * side];
    }
    const sleeve = o.coat ?? o.top;
    a.limb(`${n}:upper-arm`, sh, elbow, 0.058, 0.048, sleeve, g);
    a.limb(`${n}:forearm`, elbow, hand, 0.046, 0.036, o.rolled ? skin : sleeve, g);
    a.ellipsoid(`${n}:hand`, hand, [0.045, 0.05, 0.035], skin, g);
    a.ellipsoid(`${n}:shoulder`, sh, [0.07, 0.065, 0.07], sleeve, g);
  }
  // neck and head
  const neckBase: V3 = [lean, torsoTop, 0];
  const headC: V3 = [lean + 0.02, torsoTop + 0.2, 0];
  a.limb(`${n}:neck`, neckBase, [headC[0], headC[1] - 0.08, 0], 0.05, 0.045, skin, g);
  a.ellipsoid(`${n}:head`, headC, [0.1, 0.12, 0.088], skin, g);
  a.ellipsoid(`${n}:hair`, [headC[0] - 0.025, headC[1] + 0.04, 0], [0.098, 0.1, 0.092], hair, g);
  a.ellipsoid(`${n}:nose`, [headC[0] + 0.095, headC[1] - 0.01, 0], [0.025, 0.03, 0.018], skin, g);
  for (const sgn of [-1, 1]) a.ellipsoid(`${n}:ear`, [headC[0] - 0.01, headC[1] - 0.005, 0.088 * sgn], [0.022, 0.035, 0.014], skin, g);
  if (o.beard) a.ellipsoid(`${n}:beard`, [headC[0] + 0.06, headC[1] - 0.075, 0], [0.05, 0.05, 0.065], hair, g);
  else if (o.name.length % 2) a.ellipsoid(`${n}:moustache`, [headC[0] + 0.094, headC[1] - 0.045, 0], [0.012, 0.012, 0.04], hair, g);
  const hc = o.hatColor ?? '#1e1b18';
  const hatY = headC[1] + 0.09;
  switch (o.hat ?? 'none') {
    case 'cap':
      a.ellipsoid(`${n}:cap`, [headC[0], hatY, 0], [0.105, 0.055, 0.1], hc, g);
      a.box(`${n}:peak`, [headC[0] + 0.1, hatY - 0.02, 0], [0.08, 0.012, 0.13], hc, g);
      break;
    case 'top':
      a.limb(`${n}:brim`, [headC[0], hatY - 0.01, 0], [headC[0], hatY + 0.005, 0], 0.16, 0.16, hc, g);
      a.limb(`${n}:crown`, [headC[0], hatY, 0], [headC[0], hatY + 0.19, 0], 0.095, 0.105, hc, g);
      break;
    case 'wide':
      a.limb(`${n}:brim`, [headC[0], hatY - 0.01, 0], [headC[0], hatY + 0.005, 0], 0.22, 0.22, hc, g);
      a.ellipsoid(`${n}:crown`, [headC[0], hatY + 0.04, 0], [0.11, 0.08, 0.11], hc, g);
      break;
    default:
      break;
  }
  return g;
}

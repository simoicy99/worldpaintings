import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { blob, drape, hand, head, limbJ } from './bodies';

/**
 * Plato and the man leaning at the prison door, modelled whole: these two are
 * the figures seen from behind and in profile from inside the door, so they get
 * bodies of their own instead of a relief back.
 *
 * Plato sits sideways on his bench facing left (-x, a little toward the
 * painter), hunched, head bowed, wrapped in the grey mantle that pools on the
 * floor, hands clasped on his knee. The man at the door stands facing the
 * corner of the right jamb, both forearms raised against the reveal, his head
 * bowed into them, in a brown cloak over a blue tunic.
 *
 * Positions are read from the painting: `at(u, v, d)` is the painter's ray
 * through the painted point at forward depth d.
 */

const SLATE = '#64635e';
const SLATE_SHADE = '#36302a';
/** the sleeves, in the mantle's shadow */
const SLEEVE = '#4e4c47';
const PLATO_SKIN = '#8f735a';
const PLATO_HAIR = '#b3ada2';
const PLATO_HAIR_SHADE = '#7c776d';

export function buildPlatoBody(a: AtelierContext, parent: THREE.Object3D, depth: number): void {
  const g = new THREE.Group();
  g.name = 'plato:body';
  parent.add(g);
  const at = (u: number, v: number, k = 0.08) => a.pixel(u, v, depth + k);
  const facing = new THREE.Vector3(-0.92, 0, 0.38).normalize();
  const right = new THREE.Vector3().crossVectors(facing, new THREE.Vector3(0, 1, 0)).normalize(); // toward the door (-z)

  // head bowed over the clasped hands, white hair and beard, the pale fillet
  head(a, 'plato:head', at(0.265, 0.492, 0.1), facing, {
    skin: PLATO_SKIN,
    hair: PLATO_HAIR,
    hairShade: PLATO_HAIR_SHADE,
    hair_style: 'locks',
    beard: '#a59f93',
    band: '#c9c3b4',
    bow: 0.55,
    size: 0.98,
  }, g);

  // the hunched back and shoulders under the mantle, down to the bench
  const rings = [
    { u: 0.276, v: 0.536, rf: 0.07, rs: 0.1 },
    { u: 0.279, v: 0.558, rf: 0.13, rs: 0.2 },
    { u: 0.281, v: 0.6, rf: 0.17, rs: 0.22 },
    { u: 0.284, v: 0.655, rf: 0.18, rs: 0.22 },
    { u: 0.286, v: 0.71, rf: 0.19, rs: 0.23 },
    { u: 0.287, v: 0.745, rf: 0.2, rs: 0.24 },
  ].map((q) => ({ c: at(q.u, q.v, 0.1), rf: q.rf, rs: q.rs }));
  drape(a, 'plato:mantle-back', rings, { facing, lit: SLATE, shade: SLATE_SHADE, folds: 7, depth: 0.16, seed: 2.3, near: 0.35 }, g);

  // the mantle's fall over the end of the bench, down to the floor behind him
  const fall = [
    { u: 0.3, v: 0.7, rf: 0.07, rs: 0.2 },
    { u: 0.305, v: 0.77, rf: 0.08, rs: 0.22 },
    { u: 0.302, v: 0.835, rf: 0.07, rs: 0.22 },
  ].map((q) => ({ c: at(q.u, q.v, 0.1), rf: q.rf, rs: q.rs }));
  fall[2].c.y = 0.02;
  drape(a, 'plato:mantle-fall', fall, { facing, lit: SLATE, shade: SLATE_SHADE, folds: 5, depth: 0.25, seed: 4.1, near: 0.3 }, g);

  // thighs forward over the bench, under the mantle; knees; shins down to the pooled hem
  const hip = at(0.268, 0.715, 0.1);
  const knee = at(0.172, 0.69, 0.1);
  for (const s of [-1, 1]) {
    const o = right.clone().multiplyScalar(s * 0.11);
    limbJ(a, `plato:thigh-${s}`, hip.clone().add(o), knee.clone().add(o), 0.11, 0.09, SLATE, g);
  }
  const shin = [
    { u: 0.168, v: 0.69, rf: 0.1, rs: 0.2 },
    { u: 0.15, v: 0.75, rf: 0.14, rs: 0.25 },
    { u: 0.13, v: 0.8, rf: 0.19, rs: 0.3 },
    { u: 0.12, v: 0.845, rf: 0.22, rs: 0.33 },
  ].map((q) => ({ c: at(q.u, q.v, 0.1), rf: q.rf, rs: q.rs }));
  shin[3].c.y = 0.015;
  drape(a, 'plato:mantle-lap', shin, { facing, lit: SLATE, shade: SLATE_SHADE, folds: 8, depth: 0.22, seed: 0.7, near: 0.3 }, g);
  // the bare feet showing under the hem
  for (const s of [-1, 1]) {
    const ft = at(0.072, 0.84, 0.1).add(right.clone().multiplyScalar(s * 0.08));
    ft.y = 0.035;
    blob(a, 'plato:foot', [ft.x, ft.y, ft.z], [0.11, 0.035, 0.045], PLATO_SKIN, g).rotation.y = Math.atan2(-facing.z, facing.x);
  }

  // arms in the mantle's sleeves: shoulder, elbow on the thigh, forearm to the clasped hands
  const sh = at(0.282, 0.565, 0.1);
  const clasp = at(0.2, 0.655, 0.08);
  for (const s of [-1, 1]) {
    const o = right.clone().multiplyScalar(s * 0.2);
    const shoulder = sh.clone().add(o);
    const elbow = at(0.245, 0.665, 0.1).add(right.clone().multiplyScalar(s * 0.17));
    // the mantle over the shoulder and upper arm, falling in a loose fold to the elbow
    drape(a, `plato:arm-fold-${s}`, [
      { c: shoulder.clone().addScaledVector(facing, 0.01), rf: 0.07, rs: 0.07 },
      { c: shoulder.clone().lerp(elbow, 0.5).addScaledVector(facing, -0.02), rf: 0.1, rs: 0.09 },
      { c: elbow.clone().add(new THREE.Vector3(0, -0.04, 0)).addScaledVector(facing, -0.03), rf: 0.11, rs: 0.1 },
    ], { facing, lit: SLATE, shade: SLATE_SHADE, folds: 4, depth: 0.25, seed: 3 + s, near: s > 0 ? 1 : 0.4 }, g);
    blob(a, `plato:shoulder-${s}`, [shoulder.x, shoulder.y, shoulder.z], [0.09, 0.08, 0.09], SLATE, g);
    const wrist = clasp.clone().add(right.clone().multiplyScalar(s * 0.04)).addScaledVector(facing, -0.05);
    limbJ(a, `plato:forearm-${s}`, elbow, wrist, 0.064, 0.05, SLEEVE, g);
    // the sleeve's loose cuff
    blob(a, `plato:cuff-${s}`, [wrist.x, wrist.y, wrist.z], [0.06, 0.055, 0.06], SLATE_SHADE, g);
    hand(a, `plato:hand-${s}`, wrist, facing.clone().addScaledVector(right, -s * 0.5).setY(-0.15), right.clone().multiplyScalar(-s), PLATO_SKIN, g, 0.95);
  }
}

const CLOAK = '#5e4630';
const CLOAK_SHADE = '#2e231a';
const BLUE = '#3c4a5e';
const DOOR_SKIN = '#8a6446';

export function buildDoorManBody(a: AtelierContext, parent: THREE.Object3D, depth: number): void {
  const g = new THREE.Group();
  g.name = 'door-man:body';
  parent.add(g);
  const at = (u: number, v: number, k = 0.12) => a.pixel(u, v, depth + k);
  // facing the corner of the right jamb, a little into the wall
  const facing = new THREE.Vector3(0.72, 0, -0.69).normalize();
  const right = new THREE.Vector3().crossVectors(facing, new THREE.Vector3(0, 1, 0)).normalize();

  head(a, 'door-man:head', at(0.333, 0.405, 0.12), facing, {
    skin: DOOR_SKIN,
    hair: '#5a3c1e',
    hairShade: '#3a2614',
    bow: 0.45,
    roll: -0.15,
    size: 0.97,
  }, g);

  // cloak from the shoulders to the calves, tunic hem and legs below
  const rings = [
    { u: 0.322, v: 0.445, rf: 0.08, rs: 0.12 },
    { u: 0.32, v: 0.465, rf: 0.13, rs: 0.21 },
    { u: 0.318, v: 0.52, rf: 0.14, rs: 0.21 },
    { u: 0.318, v: 0.6, rf: 0.14, rs: 0.2 },
    { u: 0.318, v: 0.68, rf: 0.16, rs: 0.22 },
    { u: 0.318, v: 0.73, rf: 0.17, rs: 0.23 },
  ].map((q) => ({ c: at(q.u, q.v), rf: q.rf, rs: q.rs }));
  drape(a, 'door-man:cloak', rings, { facing, lit: CLOAK, shade: CLOAK_SHADE, folds: 8, depth: 0.14, seed: 1.7, near: 0.45 }, g);
  for (const s of [-1, 1]) {
    const hipP = at(0.318, 0.72).add(right.clone().multiplyScalar(s * 0.09));
    const foot = at(0.318, 0.785).add(right.clone().multiplyScalar(s * 0.1));
    foot.y = 0.05;
    limbJ(a, `door-man:shin-${s}`, hipP, foot, 0.06, 0.045, '#4a3a2a', g);
    const toe = foot.clone().addScaledVector(facing, 0.13);
    a.limb(`door-man:foot-${s}`, [foot.x, 0.035, foot.z], [toe.x, 0.03, toe.z], 0.04, 0.03, DOOR_SKIN, g);
  }

  // both forearms raised against the reveal, blue sleeves, hands flat on the stone
  const sh = at(0.322, 0.462);
  const hands = at(0.35, 0.345, 0.18);
  for (const s of [-1, 1]) {
    const shoulder = sh.clone().add(right.clone().multiplyScalar(s * 0.19));
    blob(a, `door-man:shoulder-${s}`, [shoulder.x, shoulder.y, shoulder.z], [0.085, 0.08, 0.085], CLOAK, g);
    const elbow = at(0.338, 0.43).add(right.clone().multiplyScalar(s * 0.17)).addScaledVector(facing, 0.12);
    // the painted (painter-side) arm in its blue sleeve; the other under the cloak's edge
    limbJ(a, `door-man:upper-arm-${s}`, shoulder, elbow, 0.062, 0.05, s > 0 ? BLUE : CLOAK, g);
    const wrist = hands.clone().add(right.clone().multiplyScalar(s * 0.05)).addScaledVector(facing, -0.04);
    limbJ(a, `door-man:forearm-${s}`, elbow, wrist, 0.048, 0.034, s > 0 ? BLUE : DOOR_SKIN, g);
    hand(a, `door-man:hand-${s}`, wrist, new THREE.Vector3(0, 1, 0).addScaledVector(facing, 0.25), right.clone().multiplyScalar(-s), DOOR_SKIN, g, 0.95);
  }
}

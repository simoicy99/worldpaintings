import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BENTWOOD, IRON, glassMaterial, tube } from './furniture';
import { behindRail } from './hall';
import { band, hash, lathe, paintedShell, paintedSolid, type UV, type V3 } from './paint';
import { RD, TABLE, railWorld } from './plan';
import * as T from './traces';

const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

const TROUSERS = '#1e1712';
const SHOE = '#120e0b';

/*
 * Every sitter and stander is a relief cut on the traced contour (exact from the painter's eye) that
 * keeps most of its thickness in front of the painted plane; behind that plane the figure is modelled
 * - skull and hair, hat, shoulders, arms, skirt or legs, the seat under it - so that from the side and
 * from behind it has a head, a back and something to sit on. Every modelled part is set behind the
 * painted plane and inside the contour, so from the eye the painting is untouched.
 */

interface HatSpec {
  left: number;
  right: number;
  top: number;
  brim: number;
  brimL: number;
  brimR: number;
}

/** A silk top hat standing where the painted one is: crown, band and curled brim. */
function topHat(a: AtelierContext, name: string, h: HatSpec, depth: number, parent: THREE.Object3D): THREE.Mesh {
  const u = (h.left + h.right) / 2;
  const base = a.pixel(u, h.brim, depth);
  const top = a.pixel(u, h.top, depth);
  const r = Math.abs(a.pixel(h.right, (h.top + h.brim) / 2, depth).x - a.pixel(h.left, (h.top + h.brim) / 2, depth).x) / 2;
  const rb = Math.abs(a.pixel(h.brimR, h.brim, depth).x - a.pixel(h.brimL, h.brim, depth).x) / 2;
  // set back by its radius so the crown's front is the painted plane
  const back = new THREE.Vector3(base.x - a.eye.x, 0, base.z - a.eye.z).normalize().multiplyScalar(r * 0.9);
  const bx = base.x + back.x;
  const bz = base.z + back.z;
  const crown = a.limb(`${name}:crown`, [bx, base.y, bz], [bx, top.y - 0.005, bz], r * 0.9, r * 0.96, '#141110', parent);
  a.limb(`${name}:band`, [bx, base.y + 0.004, bz], [bx, base.y + 0.035, bz], r * 0.93, r * 0.94, '#0a0908', parent);
  a.ellipsoid(`${name}:brim`, [bx, base.y + 0.006, bz], [rb * 0.92, 0.011, rb * 0.92], '#121010', parent);
  return crown;
}

/** Backless round stool under a sitter (hidden from the painter by the figure or the rail). */
function stool(a: AtelierContext, name: string, x: number, z: number, parent: THREE.Object3D): void {
  a.ellipsoid(`${name}:seat`, [x, 0.45, z], [0.19, 0.025, 0.19], '#3a2414', parent);
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI * 2;
    a.limb(`${name}:leg`, [x + Math.cos(t) * 0.1, 0.44, z + Math.sin(t) * 0.1], [x + Math.cos(t) * 0.17, 0, z + Math.sin(t) * 0.17], 0.016, 0.012, BENTWOOD, parent);
  }
}

/** Seated legs: thighs from the hips toward `face` (xz unit), shins to the floor, shoes. */
function seatedLegs(a: AtelierContext, name: string, hip: THREE.Vector3, face: [number, number], parent: THREE.Object3D, color = TROUSERS, spread = 0.1): void {
  const side: [number, number] = [-face[1], face[0]];
  for (const k of [-1, 1]) {
    const hx = hip.x + side[0] * spread * k;
    const hz = hip.z + side[1] * spread * k;
    const kx = hx + face[0] * 0.42;
    const kz = hz + face[1] * 0.42;
    a.limb(`${name}:thigh`, [hx, hip.y, hz], [kx, 0.5, kz], 0.075, 0.058, color, parent);
    a.limb(`${name}:shin`, [kx, 0.5, kz], [kx + face[0] * 0.05, 0.06, kz + face[1] * 0.05], 0.055, 0.042, color, parent);
    a.ellipsoid(`${name}:shoe`, [kx + face[0] * 0.1, 0.04, kz + face[1] * 0.1], [0.05, 0.04, 0.05], SHOE, parent);
  }
}

/**
 * The modelled back of a seated guest, all behind the painted plane and inside the silhouette, so the
 * painter's view is untouched while from the other side the figure reads as a person: hair over the
 * back of the skull, a short nape tucked into a collar, a jaw caught on the turned side, small ears,
 * a yoke of sloping shoulders laid across the body, and a back that tapers to the waist. `face` is the
 * xz unit the sitter faces (toward the table); every colour is matte, keyed to that sitter's coat.
 */
interface BackSpec {
  head: THREE.Vector3;
  headR?: number;
  face: [number, number];
  coat: string;
  skin: string;
  hair?: string;
  collar?: string;
  shoulderW: number;
  shoulderDrop?: number;
  shoulderThick?: number;
  waistDrop?: number;
  waistW?: number;
  tilt?: number;
  /** a bent sleeve from the shoulder: [elbow, hand] in world, with the upper-arm radius */
  arm?: { elbow: THREE.Vector3; hand: THREE.Vector3; r: number; side: 1 | -1 };
}
function sitterBack(a: AtelierContext, name: string, parent: THREE.Object3D, s: BackSpec): void {
  const face = s.face;
  const side: [number, number] = [-face[1], face[0]];
  const r = s.headR ?? 0.09;
  const h = s.head;
  const tilt = s.tilt ?? 0;
  // hair over the back and crown of the head, nudged by the tilt
  if (s.hair) {
    const b: V3 = [h.x - face[0] * r * 0.42 + side[0] * tilt * r, h.y + r * 0.08, h.z - face[1] * r * 0.42 + side[1] * tilt * r];
    a.ellipsoid(`${name}:hair`, b, [r * 1.03, r * 1.02, r * 1.03], s.hair, parent);
  }
  // a jaw/cheek on the turned side and two small ears break the bare skull
  a.ellipsoid(`${name}:jaw`, [h.x + face[0] * r * 0.46 + side[0] * r * 0.5, h.y - r * 0.42, h.z + face[1] * r * 0.46 + side[1] * r * 0.5], [r * 0.3, r * 0.32, r * 0.3], s.skin, parent);
  for (const k of [-1, 1]) {
    a.ellipsoid(`${name}:ear`, [h.x + side[0] * r * 0.9 * k, h.y - r * 0.02, h.z + side[1] * r * 0.9 * k], [r * 0.18, r * 0.3, r * 0.22], s.skin, parent);
  }
  // nape: a short neck from the skull base down into the collar, set a touch back from the face
  const drop = s.shoulderDrop ?? 0.17;
  const shY = h.y - drop;
  const cx = h.x - face[0] * 0.03;
  const cz = h.z - face[1] * 0.03;
  a.limb(`${name}:nape`, [h.x - face[0] * r * 0.2, h.y - r * 0.66, h.z - face[1] * r * 0.2], [cx, shY + 0.05, cz], r * 0.5, r * 0.62, s.skin, parent);
  // collar / lapels tucked around the neck
  const collar = s.collar ?? s.coat;
  a.limb(`${name}:collar`, [cx + side[0] * r * 0.82, shY + 0.05, cz + side[1] * r * 0.82], [cx - side[0] * r * 0.82, shY + 0.05, cz - side[1] * r * 0.82], r * 0.5, r * 0.46, collar, parent);
  // shoulders: a yoke swept across the body
  const thick = s.shoulderThick ?? 0.095;
  a.limb(`${name}:shoulder`, [cx + side[0] * s.shoulderW, shY - 0.02, cz + side[1] * s.shoulderW], [cx - side[0] * s.shoulderW, shY - 0.02, cz - side[1] * s.shoulderW], thick, thick, s.coat, parent);
  // back tapering from the shoulders to the waist
  const wDrop = s.waistDrop ?? 0.27;
  const wW = s.waistW ?? s.shoulderW * 0.7;
  a.limb(`${name}:back`, [cx, shY, cz], [cx + face[0] * 0.015, shY - wDrop, cz + face[1] * 0.015], s.shoulderW * 0.86, wW, s.coat, parent);
  // a bent sleeve: upper arm from the shoulder point out to a dropped elbow, forearm toward the table
  if (s.arm) {
    const k = s.arm.side;
    const sp = new THREE.Vector3(cx + side[0] * s.shoulderW * 0.86 * k, shY, cz + side[1] * s.shoulderW * 0.86 * k);
    const r = s.arm.r;
    a.limb(`${name}:upper-arm`, arr(sp), arr(s.arm.elbow), r, r * 0.84, s.coat, parent);
    a.limb(`${name}:forearm`, arr(s.arm.elbow), arr(s.arm.hand), r * 0.84, r * 0.66, s.coat, parent);
    a.ellipsoid(`${name}:elbow`, arr(s.arm.elbow), [r * 0.88, r * 0.88, r * 0.88], s.coat, parent);
  }
}

/** Point behind the painted plane: the painted point pushed `d` metres further along the painter's line. */
function behind(a: AtelierContext, p: THREE.Vector3, d: number): THREE.Vector3 {
  const away = new THREE.Vector3(p.x - a.eye.x, 0, p.z - a.eye.z).normalize();
  return p.clone().addScaledVector(away, d);
}

/** A long skirt from the waist to the floor, set back by its hem radius so the painter never sees it. */
function skirt(a: AtelierContext, name: string, waist: THREE.Vector3, rTop: number, rHem: number, color: string, parent: THREE.Object3D): void {
  const hem = behind(a, new THREE.Vector3(waist.x, 0.02, waist.z), rHem * 1.25);
  const top = behind(a, waist, rTop * 1.2);
  a.limb(`${name}:skirt`, [hem.x, 0.02, hem.z], [top.x, waist.y, top.z], rHem, rTop, color, parent);
}

/** A round chair seat (cane in a bentwood rim) whose painter-facing faces carry the paint. */
function paintedDisc(a: AtelierContext, name: string, c: THREE.Vector3, r: number, h: number, color: string, parent: THREE.Object3D, occluded?: (p: THREE.Vector3) => boolean): void {
  const g = new THREE.CylinderGeometry(r, r * 0.96, h, 48, 2, true);
  // subdivide the top into rings so the projection stays true across it
  const pos: number[] = [];
  const rings = 8;
  const seg = 48;
  const at = (k: number, j: number, y: number): V3 => {
    const rr = (r * k) / rings;
    const t = (j / seg) * Math.PI * 2;
    return [c.x + Math.cos(t) * rr, y, c.z + Math.sin(t) * rr];
  };
  for (const y of [c.y + h / 2, c.y - h / 2]) {
    for (let k = 0; k < rings; k++) {
      for (let j = 0; j < seg; j++) pos.push(...at(k, j, y), ...at(k + 1, j + 1, y), ...at(k + 1, j, y), ...at(k, j, y), ...at(k, j + 1, y), ...at(k + 1, j + 1, y));
    }
  }
  g.translate(c.x, c.y, c.z);
  const side = g.toNonIndexed();
  const all = new Float32Array([...(side.getAttribute('position').array as Float32Array), ...pos]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(all, 3));
  g.dispose();
  side.dispose();
  paintedSolid(a, name, geo, { color, inside: () => c.clone(), occluded }, parent);
}

export function buildPeople(a: AtelierContext): void {
  const P = (u: number, v: number, d: number) => a.pixel(u, v, d);
  const asp = a.size.aspect;

  /* ----- May Milton: the cyan face painted onto a real head, ruff, black dress ----- */
  const may = a.relief({ name: 'may-milton', outline: T.GREEN_BODY, depth: 1.34, thickness: 0.34, color: '#2b2317', shape: 'cloth', relief: 0.48 });
  const mayHead = a.group('may-milton:head');
  {
    const c = P(0.952, 0.43, 1.225);
    const R = new THREE.Vector3(0.094, 0.122, 0.108);
    // her face and frizz along the painter's rays onto the skull; past the canvas edge the cheek continues
    paintedShell(a, 'may-milton:face', T.GREEN_HEAD, c, R, mayHead, 84, (u, v) => (u > 1 ? [1 - (u - 1) * 0.35, v] : [u, v]));
    a.ellipsoid('may-milton:skull', [c.x, c.y, c.z], [R.x * 0.97, R.y * 0.97, R.z * 0.97], '#7d6a36', mayHead);
    // her hair gathered behind, the back of the head and the neck going down into the ruff (all farther than the face)
    const bun = behind(a, c, 0.085);
    a.ellipsoid('may-milton:chignon', [bun.x, bun.y + 0.045, bun.z], [0.07, 0.065, 0.06], '#8a6c2e', mayHead);
    const nape = behind(a, c, 0.04);
    const neck = behind(a, P(0.95, 0.56, 1.34), 0.1);
    a.limb('may-milton:neck', [neck.x, neck.y - 0.08, neck.z], [nape.x, c.y - 0.06, nape.z], 0.042, 0.038, '#4b5a4a', mayHead);
    a.ellipsoid('may-milton:ruff', [neck.x, neck.y - 0.05, neck.z], [0.11, 0.05, 0.1], '#15110c', may);
    const torso = behind(a, P(0.9, 0.76, 1.34), 0.15);
    a.ellipsoid('may-milton:torso', [torso.x + 0.05, torso.y, torso.z], [0.2, 0.3, 0.15], '#221b12', may);
    const sl = behind(a, P(0.8, 0.7, 1.34), 0.2);
    a.ellipsoid('may-milton:sleeve', [sl.x, sl.y, sl.z], [0.1, 0.13, 0.1], '#261e14', may);
    const sr = new THREE.Vector3(torso.x + 0.26, sl.y, torso.z - 0.04);
    a.ellipsoid('may-milton:sleeve', [sr.x, sr.y, sr.z], [0.13, 0.15, 0.13], '#261e14', may);
    a.limb('may-milton:forearm', [sl.x, sl.y - 0.12, sl.z], [sl.x + 0.12, 0.85, sl.z - 0.05], 0.05, 0.04, '#221b12', may);
    a.limb('may-milton:forearm', [sr.x, sr.y - 0.12, sr.z], [sr.x - 0.08, 0.85, sr.z - 0.02], 0.05, 0.04, '#221b12', may);
    // waist, hips and a run of soft folds so the long dress reads as draped fabric, not a plain cone, from behind
    const away = new THREE.Vector3(torso.x + 0.05 - a.eye.x, 0, torso.z - a.eye.z).normalize();
    const sx = -away.z;
    const sz = away.x;
    const waistC = new THREE.Vector3(torso.x + 0.05, 0.66, torso.z);
    a.ellipsoid('may-milton:waist', [waistC.x, waistC.y, waistC.z], [0.17, 0.12, 0.15], '#221c12', may);
    const hipC = new THREE.Vector3(torso.x + 0.05, 0.52, torso.z);
    a.ellipsoid('may-milton:hips', [hipC.x, hipC.y, hipC.z], [0.25, 0.17, 0.2], '#201a11', may);
    for (let k = -2; k <= 2; k++) {
      const spread = 0.115 * k;
      const fx = hipC.x + sx * spread + away.x * 0.17;
      const fz = hipC.z + sz * spread + away.z * 0.17;
      const sag = 0.03 * (2 - Math.abs(k));
      a.limb('may-milton:fold', [fx, 0.56 - sag, fz], [fx + away.x * 0.05 + sx * spread * 0.4, 0.035, fz + away.z * 0.05 + sz * spread * 0.4], 0.05, 0.085, k % 2 ? '#171209' : '#221b12', may);
    }
    skirt(a, 'may-milton', new THREE.Vector3(torso.x + 0.05, 0.5, torso.z), 0.2, 0.4, '#1d1710', may);
    a.mark('green-face', mayHead, P(0.954762, 0.431199, 1.225 - R.z * 0.9));
  }

  /* ----- the empty bentwood chair: its bows traced from the canvas, the seat coming toward the rail ----- */
  const chair = a.relief({ name: 'chair:outer-bow', outline: band(T.CHAIR_OUTER, 0.0048, asp), depth: 1.61, thickness: 0.03, color: '#8a6416', shape: 'rounded', relief: 0.5, base: false });
  a.relief({ name: 'chair:inner-loop', outline: band(T.CHAIR_INNER, 0.0042, asp), depth: 1.62, thickness: 0.026, color: '#8a6416', shape: 'rounded', relief: 0.5, base: false });
  {
    const wood = a.material('#5d3b0c');
    const back = P(0.578, 0.83, 1.61);
    const seat = new THREE.Vector3(back.x, 0.45, back.z + 0.19);
    // the seat is inside the frame: from the eye it carries the painted floor and skirts it hides
    paintedDisc(a, 'chair:seat', seat, 0.19, 0.035, '#8c6a33', chair);
    for (const sx of [-1, 1]) a.limb('chair:front-leg', [seat.x + sx * 0.12, 0.45, seat.z + 0.12], [seat.x + sx * 0.16, 0, seat.z + 0.18], 0.016, 0.013, '#5d3b0c', chair);
    const lf = P(0.482, 0.85, 1.61);
    a.limb('chair:back-leg', [lf.x, lf.y, lf.z], [lf.x - 0.01, 0, lf.z - 0.04], 0.016, 0.013, '#5d3b0c', chair);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.009, 6, 30), wood);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(seat.x, 0.2, seat.z + 0.02);
    chair.add(ring);
    a.block(seat.x, seat.z - 0.05, 0.23);
  }

  /* ----- the red-haired woman, back to us at the table ----- */
  const redHead = a.relief({ name: 'red-hair:head', outline: T.RED_HEAD, depth: 1.98, thickness: 0.2, color: '#8a4a16', shape: 'rounded', relief: 0.44, base: false });
  const red = a.relief({ name: 'red-hair', outline: T.RED_BODY, depth: 2.02, thickness: 0.34, color: '#4a342c', shape: 'cloth', relief: 0.4 });
  {
    const sk = behind(a, P(0.44, 0.4, 1.98), 0.1);
    const face: [number, number] = [sk.x - a.eye.x, sk.z - a.eye.z];
    const fl = Math.hypot(face[0], face[1]) || 1;
    face[0] /= fl;
    face[1] /= fl;
    a.ellipsoid('red-hair:skull', [sk.x, sk.y, sk.z], [0.08, 0.095, 0.085], '#93501a', redHead);
    // the gathered red updo: a swept-up knot of two lobes, orange catching the light
    const c = behind(a, P(0.465, 0.38, 1.98), 0.07);
    a.ellipsoid('red-hair:chignon', [c.x, c.y + 0.03, c.z], [0.08, 0.075, 0.075], '#b5611f', redHead);
    a.ellipsoid('red-hair:chignon', [c.x - face[0] * 0.03, c.y - 0.03, c.z - face[1] * 0.03], [0.065, 0.055, 0.06], '#9a4e18', redHead);
    const pl = behind(a, P(0.375, 0.31, 1.98), 0.05);
    a.ellipsoid('red-hair:plume', [pl.x, pl.y, pl.z], [0.07, 0.05, 0.06], '#141110', redHead);
    // a seated back, grey-violet dress, with a fur collar in place of the painted boa
    sitterBack(a, 'red-hair', red, {
      head: sk,
      headR: 0.085,
      face,
      coat: '#423049',
      skin: '#c09060',
      collar: '#5a3524',
      shoulderW: 0.165,
      shoulderDrop: 0.14,
      shoulderThick: 0.085,
      waistDrop: 0.26,
      waistW: 0.12,
      tilt: 0.12,
    });
    // irregular fur collar/boa: a soft tube around the shoulders with a few clumps of fur
    const boa = behind(a, P(0.45, 0.47, 2.02), 0.08);
    const furMat = a.material('#5c3322');
    tube('red-hair:boa', [new THREE.Vector3(boa.x - 0.15, boa.y - 0.08, boa.z - 0.02), new THREE.Vector3(boa.x - 0.05, boa.y, boa.z + 0.07), new THREE.Vector3(boa.x + 0.1, boa.y - 0.01, boa.z + 0.06), new THREE.Vector3(boa.x + 0.16, boa.y - 0.12, boa.z - 0.01)], 0.045, furMat, red);
    for (let k = 0; k < 6; k++) {
      const t = k / 5;
      const bx = boa.x - 0.15 + 0.31 * t;
      const bz = boa.z - 0.02 + 0.09 * Math.sin(t * Math.PI);
      const by = boa.y - 0.04 + 0.05 * Math.sin(t * 5.1) - 0.05 * (t - 0.5) * (t - 0.5);
      const rr = 0.032 + 0.018 * hash(k, 3);
      a.ellipsoid('red-hair:fur', [bx, by, bz], [rr, rr * 0.85, rr], k % 2 ? '#6a3c28' : '#50301f', red);
    }
    const waist = P(0.44, 0.72, 2.02);
    skirt(a, 'red-hair', new THREE.Vector3(waist.x - 0.04, 0.55, waist.z), 0.16, 0.27, '#3b2c40', red);
    const st = behind(a, waist, 0.1);
    stool(a, 'red-hair:stool', st.x, st.z, red);
    a.mark('red-hair', redHead, P(0.447024, 0.378747, 1.98 - 0.12));
  }

  /* ----- Maurice Guibert, bearded, top hat ----- */
  const beardHead = a.relief({ name: 'bearded-diner:head', outline: T.BEARD_HEAD, depth: 2.3, thickness: 0.2, color: '#3a2a1e', shape: 'rounded', relief: 0.44, base: false });
  const beard = a.relief({ name: 'bearded-diner', outline: T.BEARD_BODY, depth: 2.38, thickness: 0.34, color: '#33221a', shape: 'cloth', relief: 0.4 });
  const guibertHat = topHat(a, 'bearded-diner:hat', T.BEARD_HAT, 2.3, beardHead);
  {
    const c = behind(a, P(0.632, 0.345, 2.3), 0.08);
    // Guibert sits in profile: his front, like his thighs, turns toward the table
    const face: [number, number] = [-0.92, -0.39];
    a.ellipsoid('bearded-diner:skull', [c.x, c.y, c.z], [0.08, 0.1, 0.09], '#2a1d14', beardHead);
    const sh = behind(a, P(0.665, 0.46, 2.38), 0.14);
    // his dark coat back, nape into a collar, shoulders, and a bent arm resting on the table
    sitterBack(a, 'bearded-diner', beard, {
      head: c,
      headR: 0.088,
      face,
      coat: '#2e1e16',
      skin: '#8a5a38',
      hair: '#221710',
      collar: '#3c2c1e',
      shoulderW: 0.195,
      shoulderDrop: 0.16,
      shoulderThick: 0.11,
      waistDrop: 0.24,
      waistW: 0.16,
      tilt: -0.1,
      arm: { elbow: new THREE.Vector3(sh.x + 0.12, 0.64, sh.z - 0.06), hand: new THREE.Vector3(sh.x + 0.0, 0.52, sh.z - 0.16), r: 0.055, side: 1 },
    });
    const hip = new THREE.Vector3(sh.x, 0.5, sh.z + 0.02);
    seatedLegs(a, 'bearded-diner', hip, [-0.92, -0.39], beard);
    const sb = behind(a, hip, 0.08);
    stool(a, 'bearded-diner:stool', sb.x, sb.z, beard);
  }
  a.mark('hat', guibertHat, P(0.625, 0.292916, 2.3));

  /* ----- Paul Sescau ----- */
  const sescau = a.relief({ name: 'sescau', outline: T.SESCAU, depth: 2.8, thickness: 0.3, color: '#261c14', shape: 'rounded', relief: 0.4 });
  topHat(a, 'sescau:hat', T.SESCAU_HAT, 2.8, sescau);
  {
    const c = behind(a, P(0.54, 0.3, 2.8), 0.08);
    // Sescau faces across the table, like his thighs
    const face: [number, number] = [-0.6, 0.8];
    a.ellipsoid('sescau:skull', [c.x, c.y, c.z], [0.08, 0.1, 0.09], '#1e1610', sescau);
    const sh = behind(a, P(0.535, 0.41, 2.8), 0.14);
    sitterBack(a, 'sescau', sescau, {
      head: c,
      headR: 0.086,
      face,
      coat: '#20170f',
      skin: '#7e5230',
      hair: '#150e07',
      collar: '#2b2015',
      shoulderW: 0.18,
      shoulderDrop: 0.17,
      shoulderThick: 0.1,
      waistDrop: 0.22,
      waistW: 0.14,
      tilt: 0.08,
    });
    seatedLegs(a, 'sescau', new THREE.Vector3(sh.x, 0.5, sh.z), [-0.6, 0.8], sescau);
    stool(a, 'sescau:stool', sh.x, sh.z + 0.05, sescau);
  }

  /* ----- La Macarona across the table ----- */
  const maca = a.relief({ name: 'la-macarona', outline: T.MACARONA, depth: 3.0, thickness: 0.3, color: '#6a5a44', shape: 'rounded', relief: 0.4 });
  {
    const h = behind(a, P(0.34, 0.214, 3.0), 0.06);
    a.ellipsoid('la-macarona:straw-hat', [h.x, h.y, h.z], [0.12, 0.016, 0.12], '#cfc4a2', maca);
    a.ellipsoid('la-macarona:bow', [h.x, h.y + 0.04, h.z + 0.03], [0.05, 0.04, 0.03], '#a24a26', maca);
    const c = behind(a, P(0.336, 0.26, 3.0), 0.08);
    // she sits across the table facing the group, so her front turns back toward the painter
    const face: [number, number] = [a.eye.x - c.x, a.eye.z - c.z];
    const fl = Math.hypot(face[0], face[1]) || 1;
    face[0] /= fl;
    face[1] /= fl;
    a.ellipsoid('la-macarona:hair', [c.x, c.y, c.z], [0.075, 0.09, 0.085], '#2c2016', maca);
    sitterBack(a, 'la-macarona', maca, {
      head: c,
      headR: 0.082,
      face,
      coat: '#6a5844',
      skin: '#c0905c',
      collar: '#7c6646',
      shoulderW: 0.145,
      shoulderDrop: 0.12,
      shoulderThick: 0.078,
      waistDrop: 0.2,
      waistW: 0.1,
      tilt: 0.1,
    });
    const waist = P(0.335, 0.43, 3.0);
    skirt(a, 'la-macarona', new THREE.Vector3(waist.x, 0.55, waist.z), 0.17, 0.33, '#5e4c3a', maca);
    const st = behind(a, waist, 0.12);
    stool(a, 'la-macarona:stool', st.x, st.z, maca);
  }

  /* ----- Édouard Dujardin, bowler and wine-red coat ----- */
  const duj = a.relief({ name: 'dujardin', outline: T.DUJARDIN, depth: 2.62, thickness: 0.36, color: '#45180f', shape: 'cloth', relief: 0.4 });
  {
    const crown = behind(a, P(0.27, 0.2, 2.62), 0.09);
    a.ellipsoid('dujardin:bowler', [crown.x, crown.y - 0.005, crown.z], [0.09, 0.065, 0.095], '#16110e', duj);
    a.ellipsoid('dujardin:brim', [crown.x, crown.y - 0.035, crown.z], [0.13, 0.011, 0.13], '#16110e', duj);
    const c = behind(a, P(0.27, 0.26, 2.62), 0.09);
    // his front turns across the table, like his thighs
    const face: [number, number] = [0.55, -0.83];
    a.ellipsoid('dujardin:head', [c.x, c.y, c.z], [0.08, 0.095, 0.09], '#7a4a28', duj);
    const sh = behind(a, P(0.21, 0.37, 2.62), 0.2);
    const hand = behind(a, P(0.325, 0.42, 2.62), 0.03);
    // wine-red coat back, nape into a collar, shoulders, a bent sleeve to the gloved hand on the cloth
    sitterBack(a, 'dujardin', duj, {
      head: c,
      headR: 0.088,
      face,
      coat: '#471810',
      skin: '#9a6038',
      collar: '#3a140c',
      shoulderW: 0.21,
      shoulderDrop: 0.2,
      shoulderThick: 0.11,
      waistDrop: 0.26,
      waistW: 0.17,
      tilt: -0.08,
      arm: { elbow: new THREE.Vector3(sh.x + 0.18, 0.66, sh.z + 0.02), hand, r: 0.06, side: 1 },
    });
    a.ellipsoid('dujardin:glove', [hand.x, hand.y, hand.z], [0.04, 0.032, 0.045], '#8a2a18', duj);
    seatedLegs(a, 'dujardin', new THREE.Vector3(sh.x, 0.5, sh.z), [0.55, -0.83], duj);
    stool(a, 'dujardin:stool', sh.x, sh.z + 0.05, duj);
  }

  /* ----- standing behind: La Goulue, the woman in black, the cousin and Lautrec ----- */
  const goulue = a.relief({ name: 'la-goulue', outline: T.GOULUE, depth: 5.5, thickness: 0.3, color: '#5e4a50', shape: 'cloth', relief: 0.6 });
  {
    for (const [i, arm] of T.GOULUE_ARMS.entries()) {
      const [sh, el, hd] = arm.map(([u, v]) => behind(a, P(u, v, 5.5), 0.05));
      a.limb(`la-goulue:upper-arm-${i}`, arr(sh), arr(el), 0.04, 0.034, '#7a5e66', goulue);
      a.limb(`la-goulue:forearm-${i}`, arr(el), arr(hd), 0.032, 0.026, '#7a5e66', goulue);
    }
    const hair = behind(a, P(0.65, 0.1, 5.5), 0.08);
    a.ellipsoid('la-goulue:head', [hair.x, hair.y, hair.z], [0.08, 0.095, 0.085], '#c08a3a', goulue);
    const back = behind(a, P(0.66, 0.2, 5.5), 0.12);
    a.ellipsoid('la-goulue:back', [back.x, back.y, back.z], [0.17, 0.2, 0.12], '#8a7070', goulue);
    const waist = P(0.67, 0.3, 5.5);
    skirt(a, 'la-goulue', new THREE.Vector3(waist.x, 0.95, waist.z), 0.16, 0.42, '#6a5458', goulue);
  }
  a.mark('dancer', goulue, P(0.654167, 0.134196, 5.5 - 0.1));

  const black = a.relief({ name: 'woman-in-black', outline: T.BLACK_WOMAN, depth: 4.4, thickness: 0.32, color: '#2c241a', shape: 'cloth', relief: 0.6 });
  {
    const sh = behind(a, P(0.79, 0.17, 4.4), 0.06);
    const el = behind(a, P(0.81, 0.235, 4.4), 0.06);
    const hip = behind(a, P(0.78, 0.27, 4.4), 0.06);
    a.limb('woman-in-black:upper-arm', arr(sh), arr(el), 0.045, 0.038, '#231c14', black);
    a.limb('woman-in-black:forearm', arr(el), arr(hip), 0.036, 0.03, '#231c14', black);
    const head = behind(a, P(0.757, 0.11, 4.4), 0.08);
    a.ellipsoid('woman-in-black:head', [head.x, head.y, head.z], [0.075, 0.09, 0.085], '#6a4a2a', black);
    const back = behind(a, P(0.77, 0.22, 4.4), 0.12);
    a.ellipsoid('woman-in-black:back', [back.x, back.y, back.z], [0.16, 0.22, 0.12], '#231c14', black);
    skirt(a, 'woman-in-black', new THREE.Vector3(back.x + 0.04, 0.95, back.z - 0.12), 0.13, 0.3, '#2a2219', black);
  }

  const tall = a.relief({ name: 'tall-cousin', outline: T.TALL_MAN, depth: 5.8, thickness: 0.28, color: '#1b1612', shape: 'rounded', relief: 0.65 });
  topHat(a, 'tall-cousin:hat', T.TALL_HAT, 5.8, tall);
  {
    const c = behind(a, P(0.418, 0.115, 5.8), 0.08);
    a.ellipsoid('tall-cousin:skull', [c.x, c.y, c.z], [0.08, 0.1, 0.09], '#2a1d14', tall);
    const sh = behind(a, P(0.44, 0.17, 5.8), 0.12);
    a.ellipsoid('tall-cousin:back', [sh.x, sh.y - 0.1, sh.z], [0.17, 0.28, 0.12], '#1b1612', tall);
    const hip = behind(a, P(0.445, 0.29, 5.8), 0.08);
    for (const k of [-1, 1]) a.limb('tall-cousin:leg', [hip.x + k * 0.09, hip.y, hip.z], [hip.x + k * 0.11, 0.05, hip.z + 0.05], 0.07, 0.05, TROUSERS, tall);
  }
  const lautrec = a.relief({ name: 'lautrec', outline: T.LAUTREC, depth: 5.6, thickness: 0.28, color: '#3a2a1c', shape: 'rounded', relief: 0.65 });
  {
    const b = behind(a, P(0.468, 0.17, 5.6), 0.08);
    a.ellipsoid('lautrec:bowler', [b.x, b.y, b.z], [0.08, 0.055, 0.085], '#15110d', lautrec);
    a.ellipsoid('lautrec:brim', [b.x, b.y - 0.035, b.z], [0.115, 0.01, 0.115], '#15110d', lautrec);
    const sh = behind(a, P(0.478, 0.25, 5.6), 0.16);
    a.ellipsoid('lautrec:back', [sh.x, sh.y, sh.z], [0.16, 0.2, 0.12], '#3a2a1c', lautrec);
    const hip = behind(a, P(0.48, 0.3, 5.6), 0.14);
    for (const k of [-1, 1]) a.limb('lautrec:leg', [hip.x + k * 0.08, hip.y, hip.z], [hip.x + k * 0.1, 0.05, hip.z + 0.04], 0.07, 0.05, TROUSERS, lautrec);
  }

  /* ----- red plush settee in the far corner, and the chair behind the rail at the left ----- */
  const settee = a.relief({ name: 'settee', outline: T.SETTEE, depth: 7.1, thickness: 0.5, color: '#4a2214', shape: 'hard', relief: 0.3 });
  {
    // we see the back of the settee: its seat lies on the far side, behind the painted back
    const s = a.fromGround(0.095, 0.364);
    a.box('settee:seat', [s.x, 0.22, s.z - 0.6], [0.78, 0.44, 0.55], '#4a2214', settee);
  }
  const leftChair = a.relief({ name: 'left-chair', outline: band(T.LEFT_CHAIR, 0.0042, asp), depth: 3.3, thickness: 0.028, color: '#8a6416', shape: 'rounded', relief: 0.5, base: false });
  {
    // it faces the painter: its seat comes forward and sinks below the rail's sight line
    const b = P(0.08, 0.55, 3.3);
    const seat = new THREE.Vector3(b.x + 0.03, 0.44, b.z + 0.36);
    paintedDisc(a, 'left-chair:seat', seat, 0.17, 0.03, '#8c6a33', leftChair, (p) => behindRail(a, p));
    for (const sx of [-1, 1]) {
      a.limb('left-chair:front-leg', [seat.x + sx * 0.11, 0.44, seat.z + 0.11], [seat.x + sx * 0.15, 0, seat.z + 0.16], 0.015, 0.012, '#6a4410', leftChair);
      const f = P(sx < 0 ? 0.098 : 0.11, 0.55, 3.3);
      a.limb('left-chair:back-leg', [f.x, f.y, f.z], [f.x, 0, f.z - 0.04], 0.015, 0.012, '#6a4410', leftChair);
    }
    a.block(seat.x, seat.z - 0.15, 0.25);
  }

  buildTable(a);
}

/* ------------------------------------------------------------------ the table, its cloth, carafe and glass */

/** White cloth over the table: flat top, then a skirt that falls in soft folds on all four sides. */
function clothGeometry(s0: number, s1: number, o0: number, o1: number, top: number, drop: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const P = (s: number, o: number, y: number): V3 => {
    const [x, z] = railWorld(s, o);
    return [x, y, z];
  };
  const quad = (p: V3, q: V3, r: V3, w: V3) => pos.push(...p, ...q, ...r, ...p, ...r, ...w);
  const ns = 24;
  const no = 24;
  // top (subdivided for the projected paint)
  for (let i = 0; i < ns; i++) {
    for (let j = 0; j < no; j++) {
      const sa = s0 + ((s1 - s0) * i) / ns;
      const sb = s0 + ((s1 - s0) * (i + 1)) / ns;
      const oa = o0 + ((o1 - o0) * j) / no;
      const ob = o0 + ((o1 - o0) * (j + 1)) / no;
      quad(P(sa, oa, top), P(sa, ob, top), P(sb, ob, top), P(sb, oa, top));
    }
  }
  // perimeter, walked once around; each side hangs in folds and flares a little at the hem
  const ring: Array<[number, number, number, number]> = []; // s, o, outward s, outward o
  const n = 40;
  for (let i = 0; i < n; i++) ring.push([s0 + ((s1 - s0) * i) / n, o0, 0, -1]);
  for (let i = 0; i < n; i++) ring.push([s1, o0 + ((o1 - o0) * i) / n, 1, 0]);
  for (let i = 0; i < n; i++) ring.push([s1 - ((s1 - s0) * i) / n, o1, 0, 1]);
  for (let i = 0; i < n; i++) ring.push([s0, o1 - ((o1 - o0) * i) / n, -1, 0]);
  const rows = 6;
  const pt = (k: number, r: number): V3 => {
    const [s, o, ds, dobj] = ring[k % ring.length];
    const t = r / rows;
    const wave = Math.sin(k * 0.9) * 0.012 + Math.sin(k * 0.37 + 1.3) * 0.008;
    const flare = (0.006 + Math.max(0, wave)) * t * t + 0.004 * t;
    const len = drop * (1 + 0.12 * Math.sin(k * 0.53 + 0.4)) * (0.97 + 0.03 * hash(k));
    return P(s + ds * flare, o + dobj * flare, top - len * t);
  };
  for (let k = 0; k < ring.length; k++) {
    for (let r = 0; r < rows; r++) quad(pt(k, r), pt(k + 1, r), pt(k + 1, r + 1), pt(k, r + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

function buildTable(a: AtelierContext): void {
  const g = a.group('table');
  const { s0, s1, o0, o1, top } = TABLE;
  const hang = 0.03;
  const [cx, cz] = railWorld((s0 + s1) / 2, (o0 + o1) / 2);
  const centre = new THREE.Vector3(cx, top - 0.12, cz);
  const clothMat = a.material('#c4b89c');
  clothMat.side = THREE.DoubleSide;
  paintedSolid(a, 'table:cloth', clothGeometry(s0 - hang, s1 + hang, o0 - hang, o1 + hang, top + 0.015, 0.25), {
    color: '#c4b89c',
    material: clothMat,
    inside: () => centre,
    occluded: (p) => behindRail(a, p),
  }, g);
  // marble top under the cloth, iron pedestal and feet
  const yaw = Math.atan2(-RD[1], RD[0]);
  const slab = a.box('table:marble', [cx, top - 0.005, cz], [s1 - s0, 0.03, o1 - o0], '#bdb5a2', g);
  slab.rotation.y = yaw;
  a.limb('table:pedestal', [cx, 0.05, cz], [cx, top - 0.03, cz], 0.04, 0.03, IRON, g);
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2 + 0.3;
    a.limb('table:foot', [cx, 0.07, cz], [cx + Math.cos(t) * 0.26, 0.015, cz + Math.sin(t) * 0.26], 0.028, 0.015, IRON, g);
  }
  for (const [s, o] of [[0.25, 0.25], [0.25, 0.75], [0.75, 0.25], [0.75, 0.75], [0.5, 0.5]]) {
    const [x, z] = railWorld(s0 + (s1 - s0) * s, o0 + (o1 - o0) * o);
    a.block(x, z, 0.16);
  }
  a.erase([[0.142, 0.565], [0.2, 0.52], [0.26, 0.5], [0.312, 0.494], [0.334, 0.52], [0.332, 0.6], [0.322, 0.66], [0.29, 0.678], [0.24, 0.66]], 5);

  /* carafe and glass: axis, base and rim read off the canvas; their lit fronts are the painted glass */
  const onCloth = (u: number, v: number): THREE.Vector3 => {
    const e = a.eye;
    const d = a.pixel(u, v, 1).sub(e);
    return e.clone().addScaledVector(d, (top + 0.015 - e.y) / d.y);
  };
  const heightAt = (base: THREE.Vector3, v: number): number => {
    let lo = 0;
    let hi = 0.6;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      const q = a.project(new THREE.Vector3(base.x, base.y + m, base.z));
      if (q && q.v > v) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  const widthAt = (p: THREE.Vector3, du: number): number => {
    const q = a.project(p)!;
    return a.pixel(q.u + du, q.v, -p.z).distanceTo(a.pixel(q.u - du, q.v, -p.z)) / 2;
  };
  const vessel = (name: string, u: number, vBase: number, vRim: number, half: number, shape: (rb: number, H: number) => Array<[number, number]>) => {
    const base = onCloth(u, vBase);
    const r0 = widthAt(base, half);
    base.add(new THREE.Vector3(base.x - a.eye.x, 0, base.z - a.eye.z).normalize().multiplyScalar(r0 * 0.5));
    const H = heightAt(base, vRim);
    const rb = widthAt(base, half);
    const grp = paintedSolid(a, name, lathe(shape(rb, H), base, 32), {
      color: '#a9bdae',
      material: glassMaterial(a),
      inside: (m) => new THREE.Vector3(base.x, m.y, base.z),
      castShadow: false,
    }, g);
    return { base, H, rb, grp };
  };
  const c = T.CARAFE;
  const carafe = vessel('table:carafe', c.u, c.base, c.rim, c.body, (rb, H) => {
    const rn = rb * (c.neck / c.body);
    return [[0.0, 0], [rb * 0.92, 0], [rb, H * 0.04], [rb, H * 0.46], [rb * 0.9, H * 0.58], [rb * 0.6, H * 0.68], [rn, H * 0.78], [rn, H * 0.94], [rn * 1.2, H], [0.0, H]];
  });
  const water = new THREE.Mesh(lathe([[0, 0.004], [carafe.rb * 0.9, 0.006], [carafe.rb * 0.9, carafe.H * 0.42], [0, carafe.H * 0.42]], carafe.base, 24), glassMaterial(a));
  carafe.grp.add(water);
  a.mark('table', carafe.grp, a.pixel(0.247024, 0.587193, -carafe.base.z - carafe.rb * 0.85));
  const gl = T.GLASS;
  const glass = vessel('table:glass', gl.u, gl.base, gl.rim, gl.half, (r, H) => [[0, 0], [r * 0.8, 0], [r * 0.85, H * 0.08], [r, H]]);
  const tip = a.pixel(gl.strawTop[0], gl.strawTop[1], -glass.base.z);
  a.limb('table:straw', [glass.base.x, glass.base.y + glass.H * 0.3, glass.base.z], arr(tip), 0.003, 0.003, '#d8cfa8', g);
  a.limb('table:straw', [glass.base.x + 0.004, glass.base.y + glass.H * 0.3, glass.base.z], [tip.x + 0.012, tip.y - 0.01, tip.z], 0.0025, 0.0025, '#d8cfa8', g);
}

export type { UV };

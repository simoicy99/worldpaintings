import * as THREE from 'three';
import { Batch, PAL, cylGeo, mix } from './kit';
import { BANK_Y, DECK_FIGURES, HUT, LAND_FIGURES, WATER_Y, hitY, toLocal, type DeckFigure } from './layout';
import type { Mats } from './structures';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

type Gear = 'parasol' | 'kasa' | 'cape' | 'umbrella' | 'none';
interface Body {
  dx?: number; // offset inside the group, metres before scaling (x forward, z to the walker's right)
  dz?: number;
  lean: number; // forward lean of the trunk, radians
  top: number;
  skirt: number;
  hem: number; // 0 short tunic .. 1 ankle length
  legs?: number;
  stride?: number;
  seated?: boolean;
  gear: Gear;
  gearColor?: number;
  brim?: number; // kasa radius, metres before scaling
  scale?: number;
}

/**
 * One walker modelled from closed parts: legs, hem, trunk, arms, head, hair and rain gear.
 * Built facing +x with the feet at y = 0; returns the highest point of the rain gear.
 */
function addBody(b: Batch, o: Body): THREE.Vector3 {
  const k = o.scale ?? 1;
  const ox = o.dx ?? 0;
  const oz = o.dz ?? 0;
  const P = (x: number, y: number, z: number): THREE.Vector3 => V(ox + x * k, y * k, oz + z * k);
  const legs = o.legs ?? PAL.skin;
  const hipY = o.seated ? 0.46 : 0.78;
  const stride = o.stride ?? 1;
  const hip = P(0, hipY, 0);
  // legs
  for (const side of [-1, 1]) {
    const z = side * 0.085;
    if (o.seated) {
      const knee = P(0.38, hipY + 0.02, z);
      b.rod(P(0, hipY, z), knee, 0.07 * k, 0.055 * k, o.skirt);
      b.rod(knee, P(0.42, 0.04, z), 0.05 * k, 0.04 * k, legs);
      b.ball(P(0.5, 0.03, z), 0.1 * k, 0.03 * k, 0.045 * k, legs);
    } else {
      const fwd = side * 0.2 * stride;
      const knee = P(fwd * 0.6 + 0.05, 0.42, z);
      const foot = P(fwd, 0.05 + (side < 0 ? 0.05 * stride : 0), z);
      b.rod(P(0, hipY, z), knee, 0.065 * k, 0.05 * k, legs);
      b.rod(knee, foot, 0.05 * k, 0.036 * k, legs);
      b.ball(V(foot.x + 0.06 * k, foot.y - 0.02 * k, foot.z), 0.1 * k, 0.03 * k, 0.045 * k, legs);
      b.box(foot.x + 0.05 * k, foot.y - 0.045 * k, foot.z, 0.2 * k, 0.02 * k, 0.09 * k, PAL.key, 0, false); // sandal
    }
  }
  // hem (lower robe) as a flared tube that follows the stride
  const hemY = hipY - 0.1 - o.hem * 0.5;
  if (!o.seated) b.rod(P(0.02, hemY, 0), P(0, hipY + 0.06, 0), 0.2 * k + o.hem * 0.03, 0.165 * k, o.skirt, 9);
  // trunk
  const sl = Math.sin(o.lean);
  const cl = Math.cos(o.lean);
  const neck = P(sl * 0.56, hipY + cl * 0.56, 0);
  b.rod(hip, neck, 0.17 * k, 0.15 * k, o.top, 9);
  b.rod(P(sl * 0.1, hipY + cl * 0.1 - 0.02, 0), P(sl * 0.1, hipY + cl * 0.1 + 0.06, 0), 0.178 * k, 0.176 * k, mix(o.top, PAL.key, 0.55), 9); // sash
  // head and hair
  const head = P(sl * 0.56 + sl * 0.12 + 0.03, hipY + cl * 0.56 + cl * 0.12 + 0.03, 0);
  b.ball(head, 0.095 * k, 0.105 * k, 0.09 * k, PAL.skin);
  b.ball(V(head.x - 0.025 * k, head.y + 0.035 * k, head.z), 0.092 * k, 0.085 * k, 0.092 * k, PAL.key, 1, 0.4);
  // arms
  const sh = P(sl * 0.5, hipY + cl * 0.5, 0);
  let apex = V(head.x, head.y + 0.11 * k, head.z);
  const gearColor = o.gearColor ?? PAL.parasol;
  const arm = (side: number, hand: THREE.Vector3): void => {
    const s = V(sh.x, sh.y, sh.z + side * 0.17 * k);
    const elbow = V((s.x + hand.x) / 2 - 0.02 * k, Math.min(s.y, hand.y) - 0.08 * k, (s.z + hand.z) / 2 + side * 0.03 * k);
    b.rod(s, elbow, 0.055 * k, 0.045 * k, o.top);
    b.rod(elbow, hand, 0.045 * k, 0.035 * k, o.top);
    b.ball(hand, 0.04 * k, 0.04 * k, 0.04 * k, PAL.skin);
  };
  if (o.gear === 'parasol' || o.gear === 'umbrella') {
    const big = o.gear === 'umbrella';
    const rad = (big ? 0.8 : 0.58) * k;
    const rise = (big ? 0.24 : 0.31) * k; // the small dark parasols are steep little peaks
    const grip = V(head.x + 0.2 * k, sh.y - 0.02 * k, head.z + 0.1 * k);
    arm(1, grip);
    arm(-1, V(grip.x - 0.02 * k, grip.y - 0.1 * k, grip.z - 0.05 * k));
    // canopy tipped into the rain; the shaft runs from the grip to the ferrule
    const tilt = big ? 0.12 : 0.3;
    const axis = V(Math.sin(tilt), Math.cos(tilt), 0);
    const shaftLen = (head.y + 0.36 * k - grip.y) / axis.y;
    apex = grip.clone().addScaledVector(axis, shaftLen);
    b.rod(V(grip.x - axis.x * 0.12 * k, grip.y - axis.y * 0.12 * k, grip.z), apex, 0.014 * k, 0.014 * k, PAL.key, 5);
    const q = new THREE.Quaternion().setFromUnitVectors(THREE.Object3D.DEFAULT_UP, axis);
    const centre = apex.clone().addScaledVector(axis, -rise / 2);
    const m = new THREE.Matrix4().compose(centre, q, V(1, rise, 1));
    b.add(cylGeo(0.02, rad, 16, true), m, gearColor, 0.9);
    // rim and ribs as key lines, seen from above and from beneath
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i += 1) {
      const a = (i / 16) * Math.PI * 2;
      rim.push(V(Math.cos(a) * rad, -0.5, Math.sin(a) * rad).applyMatrix4(new THREE.Matrix4().compose(centre, q, V(1, rise, 1))));
    }
    b.poly(rim);
    for (let i = 0; i < 16; i += 2) b.poly([apex, rim[i]]);
    if (!big) {
      // understated ribs: slightly paler slivers on the dark paper, as the print leaves them
      const pale = mix(gearColor, PAL.plaster, 0.3);
      const lift = axis.clone().multiplyScalar(0.012 * k);
      for (let i = 1; i < 16; i += 2) b.rod(rim[i].clone().add(lift), apex.clone().add(lift), 0.011 * k, 0.004 * k, pale, 4);
    }
    b.ball(apex, 0.03 * k, 0.03 * k, 0.03 * k, PAL.key);
  } else if (o.gear === 'kasa') {
    arm(1, P(sl * 0.4 + 0.2, hipY + 0.34, 0.12));
    arm(-1, P(sl * 0.4 + 0.16, hipY + 0.3, -0.1));
    const rise = (o.brim ? 0.19 : 0.15) * k;
    apex = V(head.x, head.y + 0.21 * k, head.z);
    const q = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -o.lean * 0.6);
    b.add(cylGeo(0.015, (o.brim ?? 0.31) * k, 14, true), new THREE.Matrix4().compose(V(apex.x, apex.y - rise / 2, apex.z), q, V(1, rise, 1)), gearColor, 0.9);
  } else if (o.gear === 'cape') {
    arm(1, V(head.x + 0.12 * k, head.y + 0.02 * k, head.z + 0.2 * k));
    arm(-1, V(head.x + 0.12 * k, head.y + 0.02 * k, head.z - 0.2 * k));
    // straw mat held over head and back
    const c = V((head.x + hip.x) / 2 - 0.04 * k, (head.y + hip.y) / 2 + 0.17 * k, hip.z);
    const q = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -(Math.PI / 2 - o.lean) * 0.55 - 0.2);
    const m = new THREE.Matrix4().compose(c, q, V(0.2 * k, 0.5 * k, 0.33 * k));
    b.add(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), m, gearColor, 0.9);
    const top = V(0, 1, 0).applyMatrix4(m);
    const hi = V(-0.7, 0.72, 0).applyMatrix4(m);
    apex = top.y > hi.y ? top : hi;
    for (const zz of [-0.6, -0.2, 0.2, 0.6]) b.poly([V(-0.6, 0.78, zz).applyMatrix4(m), V(-0.98, -0.1, zz).applyMatrix4(m)]);
  } else {
    arm(1, P(sl * 0.3 + 0.16, hipY + 0.22, 0.14));
    arm(-1, P(sl * 0.3 + 0.16, hipY + 0.22, -0.14));
  }
  return apex;
}

interface Built { group: THREE.Group; apexNode: THREE.Object3D }

/** Builds a group whose gear apex lands on `target` (group-parent coordinates) with total height h. */
function figure(mats: Mats, name: string, bodies: Body[], h: number, heading: number, target: THREE.Vector3 | null, at?: THREE.Vector3): Built {
  const b = new Batch();
  let apex = V(0, 0, 0);
  bodies.forEach((body, i) => {
    const a = addBody(b, body);
    if (i === 0) apex = a;
  });
  const group = b.group(mats.solid, mats.key, 'figure:' + name);
  const k = h / apex.y;
  group.scale.setScalar(k);
  group.rotation.y = heading;
  if (target) {
    const off = apex.clone().multiplyScalar(k).applyAxisAngle(THREE.Object3D.DEFAULT_UP, heading);
    group.position.set(target.x - off.x, target.y - h, target.z - off.z);
  } else if (at) group.position.copy(at);
  const apexNode = new THREE.Object3D();
  apexNode.name = 'apex:' + name;
  apexNode.position.copy(apex);
  group.add(apexNode);
  return { group, apexNode };
}

const DECK_LOOKS: Record<string, { bodies: Body[]; heading: number }> = {
  // the pair hurrying toward Edo under two dark parasols
  parasol: { heading: Math.PI + 0.12, bodies: [{ lean: 0.3, top: PAL.purple, skirt: PAL.red, hem: 0.75, gear: 'parasol', stride: 1.1 }] },
  'parasol-b': { heading: Math.PI + 0.12, bodies: [{ lean: 0.34, top: PAL.green, skirt: PAL.red, hem: 0.7, gear: 'parasol', stride: 1.2 }] },
  // bent man in a straw hat and short black coat
  kasa: { heading: Math.PI - 0.1, bodies: [{ lean: 0.62, top: PAL.black, skirt: PAL.black, hem: 0.12, gear: 'kasa', gearColor: PAL.straw, stride: 1.5 }] },
  // three sharing one large oiled-paper umbrella, walking toward Atake
  'umbrella-trio': {
    heading: 0.08,
    bodies: [
      { lean: 0.26, top: PAL.black, skirt: PAL.black, hem: 0.2, gear: 'umbrella', gearColor: PAL.straw, stride: 1.2, dz: 0.12 },
      { lean: 0.3, top: PAL.celadon, skirt: PAL.celadon, hem: 0.3, gear: 'none', stride: 1.3, dx: 0.16, dz: -0.36 },
      { lean: 0.22, top: 0x8f8f80, skirt: 0x77786c, hem: 0.2, gear: 'none', stride: 0.9, dx: -0.3, dz: -0.12, scale: 0.96 },
    ],
  },
  // runner under a straw mat
  'straw-cape': { heading: 0.05, bodies: [{ lean: 0.85, top: PAL.purple, skirt: PAL.purple, hem: 0.08, gear: 'cape', gearColor: PAL.straw, stride: 1.9 }] },
};

export interface People {
  group: THREE.Group; // local frame
  apex: Record<string, THREE.Object3D>;
  contacts: Array<[number, number, number, number]>; // s, y, w, radius of soft contact shadows
}

export function buildPeople(mats: Mats): People {
  const group = new THREE.Group();
  group.name = 'people';
  const apex: Record<string, THREE.Object3D> = {};
  const contacts: Array<[number, number, number, number]> = [];

  DECK_FIGURES.forEach((f: DeckFigure) => {
    const look = DECK_LOOKS[f.id];
    const built = figure(mats, f.id, look.bodies, f.h, look.heading, V(f.s, f.y + f.h, f.w));
    group.add(built.group);
    apex[f.id] = built.apexNode;
    contacts.push([built.group.position.x, f.y, built.group.position.z, f.radius * 1.15]);
  });

  // townspeople
  const looks: Record<string, Body[]> = {
    'bench-a': [{ lean: 0.1, top: 0x6c7f86, skirt: 0x58686e, hem: 0.5, gear: 'none', seated: true }],
    'bench-b': [{ lean: 0.18, top: 0x9a7f6c, skirt: 0x7d6656, hem: 0.5, gear: 'none', seated: true }],
    'walker-umbrella': [{ lean: 0.2, top: 0x55606a, skirt: 0x4c5560, hem: 0.5, gear: 'umbrella', gearColor: PAL.straw, stride: 1 }],
    'walker-parasol': [{ lean: 0.24, top: PAL.celadon, skirt: 0x6f8f8a, hem: 0.8, gear: 'parasol', stride: 0.9 }],
    'walker-kasa': [{ lean: 0.4, top: PAL.black, skirt: 0x5b6470, hem: 0.2, gear: 'kasa', gearColor: PAL.straw, stride: 1.3 }],
    'walker-street': [{ lean: 0.22, top: 0x7a5f66, skirt: PAL.red, hem: 0.8, gear: 'parasol', gearColor: 0x5c5350, stride: 1 }],
  };
  for (const f of LAND_FIGURES) {
    const h = f.seated ? 1.25 : looks[f.id][0].gear === 'kasa' ? 1.5 : 1.75;
    const built = figure(mats, f.id, looks[f.id], h, f.heading, null, V(f.s, BANK_Y, f.w));
    group.add(built.group);
    if (!f.seated) contacts.push([f.s, BANK_Y, f.w, 0.6]);
  }
  void HUT;
  return { group, apex, contacts };
}

/** The long timber raft and its poler. Local frame; the head of the poler carries the measured anchor. */
export function buildRaft(mats: Mats): { group: THREE.Group; head: THREE.Object3D } {
  const group = new THREE.Group();
  group.name = 'raft';
  const b = new Batch();
  const loc = (px: number, py: number, y: number): THREE.Vector3 => {
    const p = hitY(px, py, y);
    const l = toLocal(p[0], p[2]);
    return V(l[0], y, l[1]);
  };
  const a = loc(60, 862, WATER_Y);
  const z = loc(540, 897, WATER_Y);
  const dir = V(z.x - a.x, 0, z.z - a.z);
  const len = dir.length();
  dir.normalize();
  const side = V(-dir.z, 0, dir.x);
  // three lashed sections of floated logs, each slightly skewed as in the print
  const sections = 3;
  for (let k = 0; k < sections; k += 1) {
    const t0 = (k / sections) * len;
    const t1 = t0 + len / sections + 0.5;
    const skew = (k - 1) * 0.35;
    for (let i = -3; i <= 3; i += 1) {
      const off = i * 0.2 + skew;
      const p0 = a.clone().addScaledVector(dir, t0 + (i % 2) * 0.25).addScaledVector(side, off);
      const p1 = a.clone().addScaledVector(dir, t1 - (Math.abs(i) % 2) * 0.3).addScaledVector(side, off + 0.1);
      p0.y = p1.y = 0.07;
      b.beam(p0, p1, 0.19, 0.17, i % 2 === 0 ? PAL.raft : mix(PAL.raft, PAL.deck, 0.5));
    }
    for (const t of [t0 + 0.7, t1 - 0.8]) {
      const c = a.clone().addScaledVector(dir, t).addScaledVector(side, skew);
      b.beam(V(c.x - side.x * 0.75, 0.19, c.z - side.z * 0.75), V(c.x + side.x * 0.75, 0.19, c.z + side.z * 0.75), 0.09, 0.07, PAL.timber, false);
    }
  }
  group.add(b.group(mats.solid, mats.key, 'raft:logs'));

  // poler: straw cape and hat, feet on the logs under the measured head
  const headTarget = (() => {
    const h = hitY(178, 822, 0.17 + 1.45);
    const l = toLocal(h[0], h[2]);
    return V(l[0], 0.17 + 1.45, l[1]);
  })();
  const heading = Math.atan2(-(-dir.z), -dir.x); // faces back along the raft, pole trailing
  const man = figure(mats, 'raftsman', [{ lean: 0.42, top: PAL.straw, skirt: PAL.strawDark, hem: 0.25, gear: 'kasa', gearColor: PAL.straw, brim: 0.4, stride: 1.3 }], 1.45, heading, headTarget);
  group.add(man.group);
  const pb = new Batch();
  const hand = V(headTarget.x, 1.05, headTarget.z);
  pb.rod(V(hand.x + dir.x * 0.4 - side.x * 0.2, 1.35, hand.z + dir.z * 0.4 - side.z * 0.2), V(hand.x - dir.x * 3.4 + side.x * 1.2, -0.3, hand.z - dir.z * 3.4 + side.z * 1.2), 0.034, 0.03, PAL.key, 5);
  group.add(pb.mesh(mats.solid, 'raft:pole'));
  man.apexNode.name = 'landmark:raftsman';
  return { group, head: man.apexNode };
}

import * as THREE from 'three';
import { Batch, PAL, cylGeo, mix, rng } from './kit';
import { BANK_Y, DECK_FIGURES, HUT, LAND_FIGURES, POSTS, WATER_Y, addPost, deckY, hitY, toLocal, type DeckFigure } from './layout';
import type { Mats } from './structures';
import { buildPerson, hullMaterial, inkGroup, newInk, type InkMats, type PersonSpec } from './figures';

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

// ---- the parasol pair: the two walkers one meets first on the deck ---------------------------
interface Hero {
  top: number; // jacket (kimono hitched up through the sash)
  fold: number; // its fold and hem colour
  sleeve?: number;
  skirt: number;
  skirtFold: number;
  lean: number; // trunk pitched into the rain, radians
  hipY: number;
  lead: 1 | -1; // which leg is planted ahead (+1 = the walker's right)
  reach: number; // half stride, metres
  hem: number; // length of the under-robe below the hip
  grip: [number, number, number]; // lower hand on the shaft
  upper: 1 | -1; // which hand takes the shaft higher up
  gap: number; // distance between the hands along the shaft
  tilt: number; // parasol tipped forward
  roll: number; // and a little to one side
  rad: number;
  rise: number;
  pleats: number;
  shaft: number; // upper hand to ferrule
}
interface Ring { c: THREE.Vector3; u: THREE.Vector3; rx: number; rz: number; pleat?: number; drop?: (a: number) => number }
const TABI = 0xe9e1d0;
const GETA = 0x6b5a48;

/** Faceted cloth tube through elliptical rings: alternate facets take the fold colour, like a second block. */
function loft(b: Batch, rings: Ring[], n: number, colour: number, fold: number): THREE.Vector3[][] {
  const pts = rings.map((r) => {
    const row: THREE.Vector3[] = [];
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const m = 1 + (r.pleat ?? 0) * (i % 2 ? 1 : -1);
      row.push(V(r.c.x + r.u.x * r.rx * m * Math.cos(a), r.c.y + r.u.y * r.rx * m * Math.cos(a) - (r.drop ? r.drop(a) : 0), r.c.z + r.rz * m * Math.sin(a)));
    }
    return row;
  });
  for (let j = 0; j + 1 < pts.length; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const i1 = (i + 1) % n;
      b.quad(pts[j][i], pts[j][i1], pts[j + 1][i1], pts[j + 1][i], i % 2 ? fold : colour);
    }
  }
  return pts;
}
const closed = (row: THREE.Vector3[]): THREE.Vector3[] => [...row, row[0]];

/**
 * A walker braced against the rain: bent trunk, long bent-kneed stride with one clog planted and the
 * other pushing off its front tooth, both hands on the shaft of a steep pleated parasol carried low ahead.
 * Built facing +x with the deck at y = slope * x; returns the ferrule and where the two clogs bear.
 */
function addParasolWalker(b: Batch, o: Hero, slope: number): { apex: THREE.Vector3; feet: THREE.Vector3[] } {
  const gy = (x: number): number => slope * x;
  const sl = Math.sin(o.lean);
  const cl = Math.cos(o.lean);
  const fore = V(cl, -sl, 0); // forward, square to the trunk
  const along = (d: number, off = 0, z = 0): THREE.Vector3 => V(sl * d + cl * off, o.hipY + cl * d - sl * off, z);
  const feet: THREE.Vector3[] = [];

  // ---- legs, split-toe socks and two-toothed clogs
  for (const side of [-1, 1]) {
    const z = side * 0.085;
    const front = side === o.lead;
    const pitch = front ? 0 : 0.5; // the trailing clog rocks onto its front tooth
    const px = front ? o.reach + 0.115 : -o.reach * 0.92;
    const m = new THREE.Matrix4().makeRotationZ(-pitch).setPosition(px, gy(px), z + side * 0.012);
    const L = (x: number, y: number, zz = 0): THREE.Vector3 => V(x, y, zz).applyMatrix4(m);
    const part = (x: number, y: number, sx: number, sy: number, sz: number): void => {
      b.boxM(m.clone().multiply(new THREE.Matrix4().compose(V(x, y, 0), new THREE.Quaternion(), V(sx, sy, sz))), GETA);
    };
    part(-0.055, 0.056, 0.225, 0.02, 0.092); // sole board
    part(0, 0.023, 0.02, 0.046, 0.082); // front tooth
    part(-0.112, 0.023, 0.02, 0.046, 0.082); // back tooth
    b.poly([L(-0.03, 0.068, -0.03), L(-0.075, 0.11, 0), L(-0.03, 0.068, 0.03)]); // thong
    const ankle = L(-0.13, 0.135);
    b.rod(L(-0.15, 0.097), L(0.04, 0.09), 0.033, 0.026, TABI, 6); // foot
    b.ball(L(-0.148, 0.1), 0.035, 0.035, 0.035, TABI);
    const hipP = V(-0.02, o.hipY - 0.03, z);
    const knee = front ? V(ankle.x * 0.6 + 0.1, o.hipY * 0.565 + gy(ankle.x) * 0.5, z) : V(ankle.x * 0.2 + 0.03, o.hipY * 0.5, z);
    b.rod(hipP, knee, 0.066, 0.052, PAL.skin);
    b.rod(knee, ankle, 0.05, 0.036, PAL.skin);
    b.ball(knee, 0.052, 0.052, 0.052, PAL.skin);
    b.rod(ankle.clone().lerp(knee, 0.2), ankle, 0.044, 0.041, TABI, 6); // sock cuff
    feet.push(L(-0.055, 0));
  }

  // ---- under-robe: the hem rides up over the leading knee and trails behind the other
  const up = V(1, 0, 0);
  const lead = o.lead;
  const hemY = o.hipY - o.hem;
  const hemDrop = (a: number): number => -0.07 * Math.max(0, Math.cos(a - lead * 0.5)) + 0.05 * Math.max(0, -Math.cos(a + lead * 0.4)) + 0.018 * Math.sin(a * 3 + lead);
  const skirt = loft(b, [
    { c: V(0, o.hipY + 0.03, 0), u: up, rx: 0.15, rz: 0.168 },
    { c: V(0.035, o.hipY - o.hem * 0.45, 0), u: up, rx: 0.235, rz: 0.195, pleat: 0.035 },
    { c: V(0.05, hemY, 0), u: up, rx: 0.345, rz: 0.225, pleat: 0.075, drop: hemDrop },
  ], 12, o.skirt, o.skirtFold);
  b.poly(closed(skirt[2]));
  for (const i of [1, 5, 9]) b.poly([skirt[1][i], skirt[2][i]]);
  // the wrap opens at the front over the leading leg
  const open = lead > 0 ? 1 : 11;
  b.poly([skirt[0][open], skirt[1][open].clone().add(V(0.012, 0, 0)), skirt[2][open === 1 ? 0 : 11]]);

  // ---- jacket: bunched hem at the hips, sash, chest, shoulders
  const body = loft(b, [
    { c: along(-0.1, 0.0), u: fore, rx: 0.19, rz: 0.212, pleat: 0.07, drop: (a) => 0.025 * Math.sin(a * 2 + lead) + 0.02 * Math.max(0, -Math.cos(a)) },
    { c: along(0.04), u: fore, rx: 0.165, rz: 0.178 },
    { c: along(0.3, 0.01), u: fore, rx: 0.152, rz: 0.19, pleat: 0.03 },
    { c: along(0.47), u: fore, rx: 0.118, rz: 0.205 },
    { c: along(0.56, 0.02), u: fore, rx: 0.06, rz: 0.07 },
  ], 10, o.top, mix(o.top, o.fold, 0.55));
  b.poly(closed(body[0]));
  for (const i of [2, 7]) b.poly([body[0][i], body[1][i]]);
  b.poly([body[4][0], body[3][1], body[2][0], body[1][0]]); // collar crossing to the sash
  const sash = loft(b, [
    { c: along(0.035), u: fore, rx: 0.172, rz: 0.186 },
    { c: along(0.15), u: fore, rx: 0.166, rz: 0.19 },
  ], 10, o.fold, mix(o.fold, PAL.key, 0.3));
  b.poly(closed(sash[0]));
  b.poly(closed(sash[1]));
  b.boxM(new THREE.Matrix4().compose(along(0.095, -0.185), new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -o.lean), V(0.06, 0.13, 0.2)), o.fold); // knot at the back

  // ---- bowed head, hair and bun
  const head = along(0.665, 0.075);
  b.ball(head, 0.092, 0.1, 0.086, PAL.skin);
  b.ball(along(0.7, 0.03), 0.094, 0.09, 0.092, PAL.key, 1, 0.4);
  b.ball(along(0.8, -0.03), 0.045, 0.04, 0.045, PAL.key, 1, 0.4);
  // a few cut lines for the face: brows over lowered eyes, mouth
  const face = (d: number, z: number): THREE.Vector3 => head.clone().addScaledVector(fore, 0.088 - Math.abs(z) * 0.35).add(V(sl * d, cl * d, z));
  for (const side of [-1, 1]) {
    b.poly([face(0.022, side * 0.016), face(0.03, side * 0.045)]);
    b.poly([face(0.004, side * 0.02), face(0.001, side * 0.042)]);
  }
  b.poly([face(-0.048, -0.014), face(-0.05, 0.014)]);

  // ---- parasol: shaft through both fists, steep pleated cone tipped into the rain
  const axis = V(Math.sin(o.tilt) * Math.cos(o.roll), Math.cos(o.tilt) * Math.cos(o.roll), Math.sin(o.roll)).normalize();
  const lower = V(o.grip[0], o.grip[1], o.grip[2]);
  const upper = lower.clone().addScaledVector(axis, o.gap);
  const apex = upper.clone().addScaledVector(axis, o.shaft);
  b.rod(lower.clone().addScaledVector(axis, -0.13), apex, 0.013, 0.012, PAL.key, 5);
  const sleeve = o.sleeve ?? o.top;
  const sleeveFold = mix(sleeve, o.fold, 0.5);
  for (const side of [-1, 1]) {
    const hand = side === o.upper ? upper : lower;
    const s = along(0.45, 0.02, side * 0.18);
    const elbow = V((s.x + hand.x) / 2 - 0.05, Math.min(s.y, hand.y) - 0.11, (s.z + hand.z) / 2 + side * 0.1);
    const wrist = elbow.clone().lerp(hand, 0.82);
    b.rod(s, elbow, 0.062, 0.052, sleeve);
    b.rod(elbow, wrist, 0.052, 0.045, sleeve);
    b.rod(wrist, hand, 0.03, 0.028, PAL.skin, 6);
    // fist closed round the shaft, thumb side uppermost
    b.ball(hand, 0.043, 0.047, 0.043, PAL.skin);
    b.ball(hand.clone().addScaledVector(axis, 0.035).add(V(0.012, 0, side * -0.012)), 0.026, 0.026, 0.026, PAL.skin);
    // hanging sleeve: a narrow trough of cloth below the forearm, inked along its edge
    const e0 = elbow.clone().lerp(s, 0.25);
    const dropE = V(e0.x - 0.03, e0.y - 0.25, e0.z);
    const dropW = V(wrist.x - 0.02, wrist.y - 0.2, wrist.z);
    const out = V(0, 0, side * 0.04);
    b.quad(e0, wrist, dropW.clone().add(out), dropE.clone().add(out), sleeve);
    b.quad(e0, wrist, dropW.clone().sub(out), dropE.clone().sub(out), sleeveFold);
    b.quad(dropE.clone().add(out), dropW.clone().add(out), dropW.clone().sub(out), dropE.clone().sub(out), sleeveFold);
    b.poly([e0, dropE.clone().add(out), dropW.clone().add(out), wrist]);
  }
  // canopy
  const e1 = new THREE.Vector3().crossVectors(axis, V(0, 0, 1)).normalize();
  const e2 = new THREE.Vector3().crossVectors(axis, e1).normalize();
  const n = o.pleats * 2;
  const rim: THREE.Vector3[] = [];
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const ridge = i % 2 === 0;
    const rr = o.rad * (ridge ? 1 : 0.94);
    rim.push(apex.clone().addScaledVector(axis, -o.rise - (ridge ? 0 : 0.03)).addScaledVector(e1, Math.cos(a) * rr).addScaledVector(e2, Math.sin(a) * rr));
  }
  const paper = PAL.parasol;
  const tones = [paper, mix(paper, PAL.key, 0.4), mix(paper, PAL.plaster, 0.1), mix(paper, PAL.key, 0.25)];
  for (let i = 0; i < n; i += 1) b.quad(apex, rim[i], rim[(i + 1) % n], rim[(i + 1) % n], tones[i % 4]);
  b.poly(closed(rim));
  for (let i = 0; i < n; i += 4) b.poly([apex, rim[i]]);
  // runner and stretchers seen from beneath, ferrule cap above
  const hub = apex.clone().addScaledVector(axis, -o.rise * 0.72);
  b.rod(hub.clone().addScaledVector(axis, -0.03), hub.clone().addScaledVector(axis, 0.03), 0.028, 0.028, PAL.key, 6);
  for (let i = 0; i < n; i += 2) b.poly([hub, apex.clone().lerp(rim[i], 0.6)]);
  b.rod(apex.clone().addScaledVector(axis, -0.07), apex, 0.04, 0.022, PAL.key, 6);
  b.ball(apex, 0.026, 0.026, 0.026, PAL.key);
  return { apex, feet };
}

const INDIGO = 0x4b4f7c;
const HEROES: Record<string, { heading: number; look: Hero }> = {
  // taller walker in violet over red, right foot planted, parasol carried high and steep
  parasol: {
    heading: Math.PI + 0.1,
    look: {
      top: PAL.purple, fold: INDIGO, skirt: PAL.red, skirtFold: mix(PAL.red, INDIGO, 0.3), lean: 0.46, hipY: 0.74, lead: 1, reach: 0.3, hem: 0.4,
      grip: [0.43, 0.98, 0.03], upper: 1, gap: 0.17, tilt: 0.46, roll: -0.12, rad: 0.52, rise: 0.38, pleats: 11, shaft: 0.54,
    },
  },
  // smaller companion in green with a violet sleeve, bent lower, left foot planted, parasol dropped and canted
  'parasol-b': {
    heading: Math.PI + 0.34,
    look: {
      top: PAL.green, fold: 0x4f6a55, sleeve: PAL.purple, skirt: PAL.red, skirtFold: mix(PAL.red, PAL.key, 0.3), lean: 0.64, hipY: 0.7, lead: -1, reach: 0.34, hem: 0.34,
      grip: [0.5, 0.86, -0.02], upper: -1, gap: 0.24, tilt: 0.62, roll: 0.3, rad: 0.41, rise: 0.47, pleats: 9, shaft: 0.56,
    },
  },
};

/** Places a hero so its ferrule stays on the measured ray and both clogs stand on the cambered deck. */
function heroFigure(mats: Mats, f: DeckFigure, contacts: Array<[number, number, number, number]>): Built {
  const { heading, look } = HEROES[f.id];
  const probe = addParasolWalker(new Batch(), look, 0).apex;
  const target = V(f.s, f.y + f.h, f.w);
  let k = f.h / probe.y;
  let base = V(0, 0, 0);
  for (let i = 0; i < 8; i += 1) {
    const off = probe.clone().multiplyScalar(k).applyAxisAngle(THREE.Object3D.DEFAULT_UP, heading);
    base = V(target.x - off.x, 0, target.z - off.z);
    base.y = deckY(base.x);
    k = (target.y - base.y) / probe.y;
  }
  const slope = ((deckY(base.x + 0.25) - deckY(base.x - 0.25)) / 0.5) * Math.cos(heading);
  const b = new Batch();
  const made = addParasolWalker(b, look, slope);
  const group = b.group(mats.solid, mats.key, 'figure:' + f.id);
  group.scale.setScalar(k);
  group.rotation.y = heading;
  group.position.copy(base);
  const apexNode = new THREE.Object3D();
  apexNode.name = 'apex:' + f.id;
  apexNode.position.copy(made.apex);
  group.add(apexNode);
  // the collision disc from the plan sits under the ferrule; the body now stands behind it, so it gets its own
  if (!POSTS.some((q) => q[0] === base.x && q[1] === base.z)) addPost(base.x, base.z, 0.3);
  // one broad soft shade under the body and a close one under each clog
  contacts.push([base.x, base.y, base.z, 0.4]);
  for (const foot of made.feet) {
    const p = foot.clone().multiplyScalar(k).applyAxisAngle(THREE.Object3D.DEFAULT_UP, heading).add(base);
    contacts.push([p.x - 0.11, p.y, p.z - 0.09, 0.14], [p.x - 0.115, p.y, p.z - 0.095, 0.085]);
  }
  return { group, apexNode };
}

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
  // (the pair hurrying toward Edo under two dark parasols is built by addParasolWalker, see HEROES)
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

  const inkMats: InkMats = {
    solid: mats.solid,
    key: mats.key,
    hull: hullMaterial(),
    drip: new THREE.LineBasicMaterial({ color: PAL.key, transparent: true, opacity: 0.5 }),
  };
  const wash = new THREE.LineBasicMaterial({ color: 0x55667e, transparent: true, opacity: 0.3 });
  DECK_FIGURES.forEach((f: DeckFigure) => {
    if (WALKERS[f.id]) {
      const w = deckWalkers(inkMats, wash, f, contacts);
      group.add(w.group);
      apex[f.id] = w.apexNode;
      return;
    }
    if (HEROES[f.id]) {
      const hero = heroFigure(mats, f, contacts);
      group.add(hero.group);
      apex[f.id] = hero.apexNode;
      return;
    }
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

// ---- the walkers on the deck, jointed and dressed from the print (figures.ts) ----------------
const KIMONO_A = { kind: 'kimono' as const, top: PAL.purple, topFold: INDIGO, under: PAL.red, underHem: 0.3, sash: 0x3e3a52, hem: 0.2, legs: PAL.skin, longSleeve: true };
const KIMONO_B = { kind: 'kimono' as const, top: PAL.green, topFold: 0x4f6a55, sleeve: PAL.purple, under: PAL.red, underHem: 0.26, sash: 0x6b4f68, hem: 0.18, legs: PAL.skin, longSleeve: true };
const BLACK_COAT = { kind: 'coat' as const, top: PAL.black, topFold: 0x2f2b2a, sash: 0x5d564e, hem: 0.12, legs: PAL.skin, loin: true };

/**
 * Each walker group as printed, heading in the group's frame (0 = toward Atake). The first person
 * carries the measured apex (ferrule, hat crown or mat top); companions stand at body offsets from it.
 */
const WALKERS: Record<string, { heading: number; people: PersonSpec[] }> = {
  // the taller woman: violet over red, parasol steep and high in both fists, right foot planted
  parasol: {
    heading: Math.PI + 0.1,
    people: [{
      lean: 0.42, hunch: 0.16, head: 0.22, turn: -0.15, crouch: 0.04, plant: 1, reach: 0.24, back: 0.2, lift: 0.05, feet: 'geta', hair: 'woman', dress: KIMONO_A,
      umbrella: { apex: [0.44, 1.86, 0.02], tilt: 0.42, roll: -0.12, R: 0.5, depth: 0.34, ribs: 22, paper: PAL.parasol, length: 1.02, grips: { r: 0.6, l: 0.76 } },
    }],
  },
  // her companion: green with violet sleeves, bowed lower, left foot forward, parasol dropped and
  // canted against the gusts with one hand, the other clutching her sleeve to her chest
  'parasol-b': {
    heading: Math.PI + 0.34,
    people: [{
      lean: 0.6, hunch: 0.22, head: 0.3, turn: 0.2, crouch: 0.07, plant: -1, reach: 0.3, back: 0.24, lift: 0.09, feet: 'geta', hair: 'woman', dress: KIMONO_B,
      hands: { l: [0.3, 1.02, 0.0] },
      umbrella: { apex: [0.5, 1.6, 0.1], tilt: 0.66, roll: 0.3, R: 0.43, depth: 0.31, ribs: 18, paper: 0x5a5250, length: 0.96, grips: { r: 0.56 } },
    }],
  },
  // the bare-legged man in a short black coat, hat tipped into the rain, one hand at its brim
  kasa: {
    heading: Math.PI - 0.1,
    people: [{
      lean: 0.58, hunch: 0.26, head: 0.18, crouch: 0.08, plant: 1, reach: 0.34, back: 0.3, lift: 0.1, feet: 'bare', hair: 'man', dress: BLACK_COAT,
      kasa: { R: 0.3, rise: 0.15, col: PAL.straw, tip: 0.55 },
      hands: { l: [0.46, 1.4, -0.12], r: [0.08, 0.86, 0.2] },
    }],
  },
  // two men and a third behind them under one big oiled-paper umbrella, walking toward Atake
  'umbrella-trio': {
    heading: 0.08,
    people: [
      {
        lean: 0.24, hunch: 0.12, head: 0.12, crouch: 0.05, plant: -1, reach: 0.3, back: 0.26, lift: 0.06, feet: 'bare', hair: 'man', dress: BLACK_COAT, z: 0.14,
        umbrella: { apex: [0.1, 2.02, -0.26], tilt: 0.22, roll: -0.18, R: 0.66, depth: 0.25, ribs: 26, paper: 0xe2b24f, length: 1.12, grips: { r: 0.72 } },
        hands: { l: [0.2, 0.92, -0.2] },
      },
      {
        lean: 0.3, hunch: 0.16, head: 0.2, turn: 0.3, crouch: 0.06, plant: 1, reach: 0.28, back: 0.3, lift: 0.04, feet: 'bare', hair: 'man', x: 0.12, z: -0.38,
        dress: { kind: 'kimono', top: PAL.celadon, topFold: 0x7f9a95, sash: 0x5a6a68, hem: 0.3, legs: PAL.skin, loin: true },
        hands: { r: [0.3, 1.2, 0.12], l: [0.2, 0.95, -0.18] },
      },
      {
        lean: 0.2, hunch: 0.1, head: 0.14, crouch: 0.03, plant: 1, reach: 0.2, back: 0.22, lift: 0.03, feet: 'bare', hair: 'man', x: -0.36, z: -0.1, k: 0.95,
        dress: { kind: 'coat', top: 0x7d7f78, topFold: 0x5d6058, sash: 0x4c4a44, hem: 0.18, legs: PAL.skin, loin: true },
        hands: { r: [0.22, 1.0, 0.16], l: [0.15, 0.9, -0.18] },
      },
    ],
  },
  // the runner bent double under a straw mat, violet loincloth, bare legs mid-stride
  'straw-cape': {
    heading: 0.05,
    people: [{
      lean: 0.88, hunch: 0.24, head: 0.12, crouch: 0.12, plant: 1, reach: 0.4, back: 0.38, lift: 0.2, feet: 'bare', hair: 'man',
      dress: { kind: 'coat', top: PAL.purple, topFold: 0x6a5468, sash: 0x5a4458, hem: 0.06, legs: PAL.skin, loin: true },
      mat: { W: 0.62, col: PAL.straw },
    }],
  },
};

/**
 * Builds one walker group so the first person's apex lands on the print's measured ray, every foot
 * on the cambered deck; companions keep their offsets. Rain is drawn round the whole group, front,
 * back and sides, in the print's two pitches, ink and a few indigo-washed strokes.
 */
const RAIN_NEAR = new THREE.LineBasicMaterial({ color: PAL.key, transparent: true, opacity: 0.26 });

function deckWalkers(m: InkMats, wash: THREE.Material, f: DeckFigure, contacts: Array<[number, number, number, number]>): Built {
  const { heading, people } = WALKERS[f.id];
  const lead = people[0];
  const flat = (): number => 0;
  const probe = buildPerson(newInk(), { ...lead, x: 0, z: 0, yaw: heading, k: 1 }, flat).apex;
  const target = V(f.s, f.y + f.h, f.w);
  let k = f.h / probe.y;
  let base = V(0, 0, 0);
  for (let i = 0; i < 10; i += 1) {
    base = V(target.x - probe.x * k, 0, target.z - probe.z * k);
    base.y = deckY(base.x);
    k = (target.y - base.y) / probe.y;
  }
  const fwd = V(Math.cos(heading), 0, -Math.sin(heading));
  const right = V(Math.sin(heading), 0, Math.cos(heading));
  const ink = newInk();
  const gy = (x: number): number => deckY(x);
  let apexAt = target.clone();
  people.forEach((p, i) => {
    const at = base.clone().addScaledVector(fwd, (i ? p.x ?? 0 : 0) * k).addScaledVector(right, (i ? p.z ?? 0 : 0) * k);
    const made = buildPerson(ink, { ...p, x: at.x, z: at.z, yaw: heading, k: k * (p.k ?? 1) }, gy);
    if (i === 0) apexAt = made.apex;
    contacts.push([at.x, deckY(at.x), at.z, 0.36 * k]);
    for (const foot of made.feet) contacts.push([foot.x, foot.y, foot.z, 0.12 * k]);
  });
  // rain round the walkers: short sheaves at both pitches on every side, so it is with them from any view
  const r = rng(Math.floor(f.s * 97 + f.w * 13) & 0xffff);
  const colour: number[] = [];
  const rain: number[] = [];
  for (let i = 0; i < 34; i += 1) {
    const a = r() * Math.PI * 2;
    const d = (0.5 + Math.pow(r(), 0.6) * 1.4) * k;
    const x = base.x + Math.cos(a) * d;
    const z = base.z + Math.sin(a) * d;
    const steep = r() < 0.5;
    const t = Math.tan((steep ? 5.4 : 8.6) * (Math.PI / 180));
    const y0 = deckY(x) + r() * 0.3;
    const y1 = y0 + (0.7 + r() * 1.3) * k;
    const seg = [x, y0, z, x + t * (y1 - y0), y1, z + t * (y1 - y0) * 0.18];
    if (r() < 0.25) colour.push(...seg);
    else rain.push(...seg);
  }
  const group = inkGroup(ink, m, 'figure:' + f.id);
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rain, 3));
    const l = new THREE.LineSegments(g, RAIN_NEAR);
    l.name = 'figure:' + f.id + ':rain';
    group.add(l);
  }
  if (colour.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(colour, 3));
    const l = new THREE.LineSegments(g, wash);
    l.name = 'figure:' + f.id + ':wash';
    group.add(l);
  }
  const apexNode = new THREE.Object3D();
  apexNode.name = 'apex:' + f.id;
  apexNode.position.copy(apexAt);
  group.add(apexNode);
  if (!POSTS.some((q) => q[0] === base.x && q[1] === base.z)) addPost(base.x, base.z, 0.3);
  return { group, apexNode };
}

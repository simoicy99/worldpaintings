import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { addMesh, clamp, loft, merge, seeded, tone, vcMaterial, vnoise, type Station, type V3 } from './util';

/**
 * Harvest folk of 1565 in the round, and their tools. Each figure is one
 * vertex-coloured mesh of lofted parts: shoes, hose or a long skirt, the
 * shirt or bodice and apron, sleeves (rolled to bare forearms on the men),
 * hands, neck, head with hair, a wide straw hat, a cap or a white kerchief.
 * Local frame: +X forward, Y up from the soles, +Z to the figure's left.
 */

export type Pose = 'mow' | 'bind' | 'glean' | 'walk' | 'carry-sack' | 'carry-basket' | 'carry-sheaf' | 'stand';

export interface PeasantOptions {
  name: string;
  at: [number, number];
  /** facing direction: 0 faces +X, PI/2 faces -Z */
  heading: number;
  pose: Pose;
  woman?: boolean;
  shirt: string;
  /** hose (men) or skirt (women) */
  lower: string;
  bodice?: string;
  apron?: string;
  hat?: 'straw' | 'cap' | 'kerchief' | 'none';
  height?: number;
  seed?: number;
}

const SKIN = '#b98762';
const HAIR = '#4a3322';
const SHOE = '#2a211a';
const STRAW_HAT = '#c9a560';

type Paint = ReturnType<typeof tone>;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** two-bone reach: elbow/knee placed toward `pole` */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3): THREE.Vector3 {
  const d = b.clone().sub(a);
  const len = clamp(d.length(), 1e-3, l1 + l2 - 1e-3);
  const dir = d.normalize();
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize();
  return a.clone().addScaledVector(dir, x).addScaledVector(side, h);
}

function limbGeo(pts: THREE.Vector3[], radii: number[], paint: Paint, seg = 9): THREE.BufferGeometry {
  return loft(
    pts.map((c, i) => ({ c, r: radii[i] })),
    paint,
    seg,
  );
}

function ellipsoidGeo(c: THREE.Vector3, rx: number, ry: number, rz: number, paint: Paint, seg = 12): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.7)));
  g.scale(rx, ry, rz);
  g.translate(c.x, c.y, c.z);
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const cl = paint(p, 0, n);
    col.push(cl.r, cl.g, cl.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export interface Peasant {
  group: THREE.Group;
  /** local points of the hands, for tools */
  hands: [THREE.Vector3, THREE.Vector3];
}

export function buildPeasant(a: AtelierContext, o: PeasantOptions, parent?: THREE.Object3D): Peasant {
  const H = o.height ?? (o.woman ? 1.6 : 1.7);
  const k = H / 1.7;
  const g = new THREE.Group();
  g.name = o.name;
  g.position.set(o.at[0], a.ground(o.at[0], o.at[1]), o.at[1]);
  g.rotation.y = o.heading;
  g.scale.setScalar(k);
  (parent ?? a.scene).add(g);
  const r = seeded(o.seed ?? o.name.length * 31 + 7);
  const parts: THREE.BufferGeometry[] = [];
  const shirt = tone(o.shirt, 0.16, r() * 10);
  const lower = tone(o.lower, 0.14, r() * 10);
  const skin = tone(SKIN, 0.1, 2);
  const shoe = tone(SHOE, 0.1, 1);
  const pose = o.pose;

  /* ----- pose: bend of the back, stance, hands ----- */
  const bend = { mow: 0.55, bind: 1.15, glean: 1.2, walk: 0.06, 'carry-sack': 0.18, 'carry-basket': 0.05, 'carry-sheaf': 0.1, stand: 0.03 }[pose];
  const kneeBend = { mow: 0.12, bind: 0.1, glean: 0.16, walk: 0.02, 'carry-sack': 0.06, 'carry-basket': 0.02, 'carry-sheaf': 0.03, stand: 0 }[pose];
  const hipY = 0.92 - kneeBend;
  const hip = v(-Math.sin(bend) * 0.12, hipY, 0);
  const tdir = v(Math.sin(bend), Math.cos(bend), 0);
  const twist = pose === 'mow' ? 0.35 : 0;
  const across = v(Math.sin(twist) * 0.2, 0, Math.cos(twist)).normalize();
  const shoulderC = hip.clone().addScaledVector(tdir, 0.5);
  const neck = hip.clone().addScaledVector(tdir, 0.6);
  const head = hip.clone().addScaledVector(tdir, 0.73).add(v(0.03, 0, 0));
  const sh = [shoulderC.clone().addScaledVector(across, 0.19), shoulderC.clone().addScaledVector(across, -0.19)];

  // feet: stance
  const stride = pose === 'walk' || pose.startsWith('carry') ? 0.26 : pose === 'mow' ? 0.3 : 0.18;
  const feet = [v(stride * (pose === 'mow' ? 0.6 : 0.5), 0.07, 0.13 + (pose === 'mow' ? 0.12 : 0)), v(-stride * 0.5, 0.07, -0.13 - (pose === 'mow' ? 0.08 : 0))];
  // hands
  let hands: [THREE.Vector3, THREE.Vector3];
  switch (pose) {
    case 'mow':
      hands = [v(0.55, 0.62, 0.22), v(0.34, 0.98, -0.2)];
      break;
    case 'bind':
      hands = [v(0.62, 0.24, 0.14), v(0.6, 0.22, -0.14)];
      break;
    case 'glean':
      hands = [v(0.58, 0.09, 0.1), v(0.32, 0.55, -0.2)];
      break;
    case 'carry-sack':
      hands = [v(0.05, 0.86, 0.24), v(0.06, 1.48, -0.16)];
      break;
    case 'carry-basket':
      hands = [v(0.12, 0.9, 0.3), v(-0.12, 0.84, -0.26)];
      break;
    case 'carry-sheaf':
      hands = [v(0.2, 0.92, 0.22), v(0.25, 0.98, -0.27)];
      break;
    case 'walk':
      hands = [v(0.16, 0.85, 0.25), v(-0.14, 0.86, -0.25)];
      break;
    default:
      hands = [v(0.04, 0.84, 0.26), v(0.04, 0.84, -0.26)];
  }

  /* ----- legs ----- */
  for (let s = 0; s < 2; s++) {
    const hj = hip.clone().add(v(0, -0.04, s === 0 ? 0.1 : -0.1));
    const kn = joint(hj, feet[s], 0.47, 0.45, v(1, 0, 0));
    if (!o.woman) parts.push(limbGeo([hj, hj.clone().lerp(kn, 0.5), kn, kn.clone().lerp(feet[s], 0.5), feet[s]], [0.085, 0.075, 0.06, 0.055, 0.045], lower));
    else parts.push(limbGeo([kn, feet[s]], [0.05, 0.042], tone('#6a5a48', 0.1, s)));
    parts.push(ellipsoidGeo(feet[s].clone().add(v(0.07, -0.035, 0)), 0.13, 0.05, 0.055, shoe));
  }

  /* ----- torso ----- */
  const body = o.bodice ? tone(o.bodice, 0.16, 5) : shirt;
  const tor: Station[] = [
    { c: hip.clone().addScaledVector(tdir, -0.06), r: 0.165, r2: 0.12 },
    { c: hip.clone().addScaledVector(tdir, 0.12), r: 0.155, r2: 0.11 },
    { c: hip.clone().addScaledVector(tdir, 0.3), r: 0.175, r2: 0.12 },
    { c: hip.clone().addScaledVector(tdir, 0.46), r: 0.19, r2: 0.115 },
    { c: hip.clone().addScaledVector(tdir, 0.54), r: 0.12, r2: 0.09 },
  ];
  parts.push(loft(tor, body, 12));
  // shirt over a bodice: sleeves and the chemise at the neck
  if (o.woman) {
    // long skirt hanging from the waist, belled out over the knees
    const waist = hip.clone().addScaledVector(tdir, 0.12);
    const skirt: Station[] = [];
    const hem = 0.06;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const y = waist.y + (hem - waist.y) * t;
      const cx = waist.x + (pose === 'bind' || pose === 'glean' ? -0.12 * t : 0.03 * t);
      skirt.push({ c: v(cx, y, 0), r: 0.17 + 0.16 * Math.pow(t, 0.8), r2: 0.14 + 0.15 * Math.pow(t, 0.8) });
    }
    parts.push(loft(skirt, lower, 14, (t, ang) => 1 + 0.05 * Math.sin(ang * 7 + t * 3) * t));
    if (o.apron) {
      const ap = tone(o.apron, 0.1, 3);
      const apr: Station[] = skirt.map((s, i) => ({ c: s.c.clone().add(v(s.r2! * 0.55 + 0.01, 0, 0)), r: 0.13 + 0.03 * (i / 5), r2: 0.05 }));
      parts.push(loft(apr.slice(0, 5), ap, 8));
    }
  }

  /* ----- arms ----- */
  const rolled = !o.woman;
  const sleeve = o.woman ? tone('#d8d2c2', 0.1, 9) : shirt;
  for (let s = 0; s < 2; s++) {
    const pole = v(-0.3, -1, s === 0 ? 0.6 : -0.6);
    const el = joint(sh[s], hands[s], 0.29, 0.27, pole);
    parts.push(limbGeo([sh[s], sh[s].clone().lerp(el, 0.5), el], [0.07, 0.062, 0.052], sleeve));
    const wrist = el.clone().lerp(hands[s], 0.9);
    parts.push(limbGeo([el, el.clone().lerp(wrist, 0.5), wrist], [0.048, 0.042, 0.032], rolled ? skin : sleeve));
    parts.push(ellipsoidGeo(hands[s].clone(), 0.045, 0.035, 0.04, skin, 8));
  }

  /* ----- neck, head, hat ----- */
  parts.push(limbGeo([shoulderC.clone().addScaledVector(tdir, 0.02), neck, head.clone().addScaledVector(tdir, -0.06)], [0.055, 0.05, 0.05], skin, 8));
  parts.push(ellipsoidGeo(head, 0.095, 0.115, 0.088, skin));
  // hair at the back of the head
  parts.push(ellipsoidGeo(head.clone().add(v(-0.02, 0.025, 0)), 0.09, 0.1, 0.09, tone(HAIR, 0.15, 4)));
  const crown = head.clone().addScaledVector(tdir, 0.09);
  if (o.hat === 'straw') {
    const hp = tone(STRAW_HAT, 0.18, 8);
    const brim: Station[] = [
      { c: crown.clone().addScaledVector(tdir, -0.015), r: 0.25, r2: 0.25 },
      { c: crown.clone().addScaledVector(tdir, 0.005), r: 0.26, r2: 0.26 },
    ];
    parts.push(loft(brim, hp, 16));
    parts.push(limbGeo([crown, crown.clone().addScaledVector(tdir, 0.1)], [0.11, 0.07], hp, 12));
  } else if (o.hat === 'cap') {
    parts.push(ellipsoidGeo(crown.clone().addScaledVector(tdir, -0.01), 0.105, 0.06, 0.1, tone('#5b5040', 0.15, 6)));
  } else if (o.hat === 'kerchief') {
    const kp = tone('#e7e2d4', 0.08, 7);
    parts.push(ellipsoidGeo(head.clone().add(v(-0.025, 0.03, 0)), 0.11, 0.12, 0.1, kp));
    parts.push(limbGeo([head.clone().add(v(-0.07, 0.0, 0)), head.clone().add(v(-0.15, -0.14, 0))], [0.05, 0.03], kp, 8));
  }

  const geo = merge(parts);
  addMesh(`${o.name}:body`, geo, vcMaterial(a), g, true);
  a.block(o.at[0] + Math.cos(o.heading) * 0.15 * k, o.at[1] - Math.sin(o.heading) * 0.15 * k, 0.32 * k);
  return { group: g, hands };
}

/* ------------------------------------------------------------------ tools and the meal */

const WOOD = '#7a5b38';
const IRON = '#4b4843';

/** Scythe: curved snath with two grips, blade sweeping to the left along the ground. Local to a mower. */
export function scythe(a: AtelierContext, parent: THREE.Object3D, hands: [THREE.Vector3, THREE.Vector3]): void {
  const top = hands[1].clone().add(v(-0.18, 0.2, -0.08));
  const heel = v(0.78, 0.06, 0.32);
  const mid = top.clone().lerp(heel, 0.5).add(v(0.02, 0.05, -0.05));
  const parts: THREE.BufferGeometry[] = [];
  parts.push(loft([{ c: top, r: 0.02 }, { c: mid, r: 0.02 }, { c: heel, r: 0.022 }], tone(WOOD, 0.15, 1), 6));
  // the nibs (grips)
  for (const h of hands) parts.push(loft([{ c: h.clone().add(v(0, 0, 0.0)), r: 0.012 }, { c: h.clone().add(v(0.0, 0.02, 0.1)), r: 0.012 }], tone(WOOD, 0.1, 2), 5));
  // blade: a thin curved band from the heel to the point
  const blade: Station[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const ang = t * 1.3;
    blade.push({ c: heel.clone().add(v(0.1 * Math.sin(ang) - 0.05 * t, 0.0, 0.75 * t)).add(v(0.25 * t * t, 0, 0)), r: 0.05 * (1 - t * 0.85), r2: 0.006 });
  }
  parts.push(loft(blade, tone('#8c8a86', 0.12, 3), 6));
  addMesh('scythe', merge(parts), vcMaterial(a), parent, true);
}

/** Sickle lying on the stubble, at a world point. */
export function sickle(a: AtelierContext, p: THREE.Vector3, yaw: number, parent?: THREE.Object3D): void {
  const g = new THREE.Group();
  g.name = 'sickle';
  g.position.copy(p);
  g.rotation.y = yaw;
  (parent ?? a.scene).add(g);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(loft([{ c: v(-0.14, 0.02, 0), r: 0.016 }, { c: v(0, 0.02, 0), r: 0.018 }], tone(WOOD, 0.1, 4), 6));
  const blade: Station[] = [];
  for (let i = 0; i <= 10; i++) {
    const ang = (i / 10) * Math.PI * 1.15;
    blade.push({ c: v(0.17 - Math.cos(ang) * 0.17, 0.015, Math.sin(ang) * 0.19), r: 0.022 * (1 - i / 12), r2: 0.003 });
  }
  parts.push(loft(blade, tone(IRON, 0.1, 5), 5));
  addMesh('sickle:mesh', merge(parts), vcMaterial(a), g, true);
}

/** Rake lying on the stubble. */
export function rake(a: AtelierContext, x: number, z: number, yaw: number, parent?: THREE.Object3D): void {
  const g = new THREE.Group();
  g.name = 'rake';
  g.position.set(x, a.ground(x, z), z);
  g.rotation.y = yaw;
  (parent ?? a.scene).add(g);
  const parts: THREE.BufferGeometry[] = [];
  parts.push(loft([{ c: v(-0.9, 0.035, 0), r: 0.018 }, { c: v(0.75, 0.035, 0), r: 0.018 }], tone('#8a6c48', 0.12, 1), 6));
  parts.push(loft([{ c: v(0.78, 0.04, -0.3), r: 0.025 }, { c: v(0.78, 0.04, 0.3), r: 0.025 }], tone(WOOD, 0.12, 2), 6));
  for (let i = 0; i < 11; i++) {
    const zz = -0.27 + i * 0.054;
    parts.push(loft([{ c: v(0.78, 0.04, zz), r: 0.008 }, { c: v(0.86, 0.005, zz), r: 0.006 }], tone(WOOD, 0.1, i), 4));
  }
  addMesh('rake:mesh', merge(parts), vcMaterial(a), g, true);
}

/** Wicker basket (open bowl with a rim), optionally a cloth and loaves. Returns its group. */
export function basket(a: AtelierContext, p: THREE.Vector3, opts: { r?: number; h?: number; cloth?: boolean; loaves?: number; handle?: boolean; yaw?: number; parent?: THREE.Object3D; name?: string }): THREE.Group {
  const g = new THREE.Group();
  g.name = opts.name ?? 'basket';
  g.position.copy(p);
  g.rotation.y = opts.yaw ?? 0;
  (opts.parent ?? a.scene).add(g);
  const R = opts.r ?? 0.26;
  const Hh = opts.h ?? 0.2;
  const wick = (q: THREE.Vector3, _t: number, n: THREE.Vector3) => {
    const weave = 0.5 + 0.5 * Math.sin(Math.atan2(q.z, q.x) * 26 + Math.sin(q.y * 70) * 1.5);
    return new THREE.Color('#7c5a2e').lerp(new THREE.Color('#b08a4e'), 0.35 + 0.45 * weave).multiplyScalar(0.85 + 0.2 * clamp(n.y + 0.5, 0, 1));
  };
  // open bowl: lathe of a wall profile with thickness
  const prof = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(R * 0.7, 0.0),
    new THREE.Vector2(R * 0.95, Hh * 0.5),
    new THREE.Vector2(R, Hh),
    new THREE.Vector2(R * 0.93, Hh),
    new THREE.Vector2(R * 0.88, Hh * 0.5),
    new THREE.Vector2(R * 0.63, 0.03),
    new THREE.Vector2(0.001, 0.03),
  ];
  const bowl = new THREE.LatheGeometry(prof, 24);
  const pos = bowl.getAttribute('position');
  const nor = bowl.getAttribute('normal');
  const col: number[] = [];
  const q = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const c = wick(q.fromBufferAttribute(pos, i), 0, n.fromBufferAttribute(nor, i));
    col.push(c.r, c.g, c.b);
  }
  bowl.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const parts: THREE.BufferGeometry[] = [bowl];
  // rim
  const rim: Station[] = [];
  for (let i = 0; i <= 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    rim.push({ c: v(Math.cos(ang) * R * 0.97, Hh, Math.sin(ang) * R * 0.97), r: 0.018 });
  }
  parts.push(loft(rim, tone('#6d4f28', 0.1, 1), 5));
  if (opts.handle) {
    const hd: Station[] = [];
    for (let i = 0; i <= 10; i++) {
      const ang = (i / 10) * Math.PI;
      hd.push({ c: v(Math.cos(ang) * R * 0.9, Hh + Math.sin(ang) * R * 0.85, 0), r: 0.014 });
    }
    parts.push(loft(hd, tone('#6d4f28', 0.1, 2), 5));
  }
  if (opts.cloth) {
    const cloth = tone('#e3ddcc', 0.08, 3);
    const cl: Station[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      cl.push({ c: v(-R * 0.75 + t * R * 1.5, Hh + 0.03 + 0.05 * Math.sin(t * Math.PI), 0.05 * Math.sin(t * 5)), r: 0.05, r2: R * 0.75 });
    }
    parts.push(loft(cl, cloth, 10, (t, ang) => 1 + 0.12 * vnoise(t * 7, ang * 2)));
    // a fold hanging over the rim
    parts.push(loft([{ c: v(R * 0.75, Hh + 0.04, 0.1), r: 0.06, r2: 0.03 }, { c: v(R * 1.05, Hh - 0.08, 0.14), r: 0.05, r2: 0.02 }], cloth, 8));
  }
  const loafs = opts.loaves ?? 0;
  for (let i = 0; i < loafs; i++) {
    const ang = (i / Math.max(1, loafs)) * Math.PI * 2 + 0.4;
    const c = v(Math.cos(ang) * R * 0.4, Hh + 0.02, Math.sin(ang) * R * 0.4);
    parts.push(ellipsoidGeo(c, 0.1, 0.06, 0.08, tone('#b88a4e', 0.15, i)));
  }
  addMesh(`${g.name}:mesh`, merge(parts), vcMaterial(a), g, true);
  return g;
}

/** Stoneware jug with a handle. */
export function jug(a: AtelierContext, p: THREE.Vector3, opts: { h?: number; color?: string; yaw?: number; parent?: THREE.Object3D; name?: string } = {}): THREE.Group {
  const g = new THREE.Group();
  g.name = opts.name ?? 'jug';
  g.position.copy(p);
  g.rotation.y = opts.yaw ?? 0;
  (opts.parent ?? a.scene).add(g);
  const Hh = opts.h ?? 0.32;
  const prof = [
    [0.001, 0],
    [0.07, 0.0],
    [0.11, 0.25],
    [0.115, 0.5],
    [0.09, 0.75],
    [0.05, 0.86],
    [0.055, 1.0],
    [0.045, 1.0],
    [0.04, 0.9],
  ].map(([x, y]) => new THREE.Vector2(x * Hh * 3, y * Hh));
  const body = new THREE.LatheGeometry(prof, 18);
  const base = new THREE.Color(opts.color ?? '#9a6a3e');
  const pos = body.getAttribute('position');
  const col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / Hh;
    const c = base.clone().multiplyScalar(0.8 + 0.35 * Math.sin(y * 3.1) * 0.5 + 0.1 * vnoise(pos.getX(i) * 40, y * 10));
    col.push(c.r, c.g, c.b);
  }
  body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const hd: Station[] = [];
  for (let i = 0; i <= 8; i++) {
    const ang = -0.3 + (i / 8) * Math.PI * 0.9;
    hd.push({ c: v(-Hh * 0.28 - Math.sin(ang) * Hh * 0.18, Hh * (0.55 + 0.32 * Math.cos(ang - 0.6)), 0), r: Hh * 0.03 });
  }
  addMesh(`${g.name}:mesh`, merge([body, loft(hd, tone(base, 0.1, 1), 6)]), vcMaterial(a), g, true);
  return g;
}

/** Wooden bowl, open. */
export function bowl(a: AtelierContext, p: THREE.Vector3, r = 0.08, parent?: THREE.Object3D, porridge = true): void {
  const prof = [
    new THREE.Vector2(0.001, 0),
    new THREE.Vector2(r * 0.6, 0),
    new THREE.Vector2(r, r * 0.45),
    new THREE.Vector2(r * 0.9, r * 0.45),
    new THREE.Vector2(r * 0.55, r * 0.08),
    new THREE.Vector2(0.001, r * 0.08),
  ];
  const g = new THREE.LatheGeometry(prof, 16);
  const pos = g.getAttribute('position');
  const col: number[] = [];
  const wood = new THREE.Color('#8a6238');
  for (let i = 0; i < pos.count; i++) col.push(wood.r, wood.g, wood.b);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const parts: THREE.BufferGeometry[] = [g];
  if (porridge) parts.push(ellipsoidGeo(v(0, r * 0.32, 0), r * 0.85, r * 0.12, r * 0.85, tone('#e2dccb', 0.08, 1), 10));
  const m = addMesh('bowl', merge(parts), vcMaterial(a), parent ?? a.scene, true);
  m.position.copy(p);
}

/** Pitchfork leaning from a foot point to a rest point. */
export function pitchfork(a: AtelierContext, foot: THREE.Vector3, rest: THREE.Vector3, parent?: THREE.Object3D): void {
  const dir = rest.clone().sub(foot).normalize();
  const tineBase = rest.clone().addScaledVector(dir, 0.15);
  const parts: THREE.BufferGeometry[] = [loft([{ c: foot, r: 0.018 }, { c: tineBase, r: 0.018 }], tone(WOOD, 0.14, 2), 6)];
  const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize();
  for (const s of [-1, 0, 1]) {
    const p0 = tineBase.clone().addScaledVector(side, s * 0.05);
    const p1 = p0.clone().addScaledVector(dir, 0.3).addScaledVector(side, s * 0.03);
    parts.push(loft([{ c: tineBase, r: 0.01 }, { c: p0, r: 0.009 }, { c: p1, r: 0.006 }], tone('#5a5048', 0.1, s + 3), 5));
  }
  addMesh('pitchfork', merge(parts), vcMaterial(a), parent ?? a.scene, true);
}

/** A sheaf lying on the ground (bound bundle), local length along x. */
export function sheafGeometry(len = 1.0, seed = 1): THREE.BufferGeometry {
  const r = seeded(seed);
  const st: Station[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const w = t < 0.45 ? 0.13 - 0.04 * t : t < 0.55 ? 0.08 : 0.08 + 0.12 * (t - 0.55) / 0.45;
    st.push({ c: v((t - 0.5) * len, w * 0.8, (r() - 0.5) * 0.02), r: w, r2: w * 0.8 });
  }
  return loft(
    st,
    (_p, t, n) => new THREE.Color('#6a4a1e').lerp(new THREE.Color('#c99a40'), clamp(t * 1.6, 0, 1)).lerp(new THREE.Color('#e5c477'), clamp(t * 2 - 1.3, 0, 1)).multiplyScalar(0.85 + 0.2 * clamp(n.y + 0.4, 0, 1)),
    10,
    (t, ang) => 1 + 0.08 * Math.sin(ang * 9 + t * 20),
  );
}

export const P = (p: V3) => new THREE.Vector3(...p);

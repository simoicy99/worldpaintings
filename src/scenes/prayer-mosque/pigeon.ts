import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rand } from './calib';
import type { Builder } from './paint';

/**
 * Modelled rock pigeons for the mosque floor and air.
 *
 * Each bird is built in its own frame (+x forward, +y up, z across) from smooth parts: an
 * egg-shaped body, a lofted neck with its green/purple sheen, a head with eyes, cere and beak,
 * folded wings with two dark bars and dark primaries crossing over a folded tail, and coral
 * legs whose toes rest on the paving. Spread wings are built from an arm, a hand and fanned
 * primaries. Every vertex carries its own matte plumage colour; birds differ in tone, morph
 * (bar, chequer, pale, dark) and pose.
 */

export type Pose = 'peck' | 'walk' | 'crouch' | 'alert' | 'takeoff' | 'fly';

const hex = (h: string) => new THREE.Color(h);

interface Plumage {
  body: THREE.Color;
  head: THREE.Color;
  wing: THREE.Color;
  bar: THREE.Color;
  primary: THREE.Color;
  tail: THREE.Color;
  band: THREE.Color;
  rump: THREE.Color;
  green: THREE.Color;
  purple: THREE.Color;
  belly: THREE.Color;
  under: THREE.Color;
  foot: THREE.Color;
  beak: THREE.Color;
  cere: THREE.Color;
  eye: THREE.Color;
  pupil: THREE.Color;
  /** chequer density on the wing shield (0 plain bar) */
  chequer: number;
}

/** slate and pale greys after Gérôme's birds (warm-lit pale grey), with the rock pigeon's markings */
function plumage(seed: number): Plumage {
  const r = rand(seed * 7 + 3);
  const morph = r();
  // overall tone and a slight warm/cool drift per bird
  const tone = 0.86 + r() * 0.3;
  const warm = (r() - 0.5) * 0.08;
  const t = (h: string, k = tone) => {
    const c = hex(h).multiplyScalar(k);
    c.r *= 1 + warm;
    c.b *= 1 - warm;
    return c;
  };
  const p: Plumage = {
    body: t('#7f858f'),
    head: t('#6b717c'),
    wing: t('#a3a7ad'),
    bar: t('#26262b', 1),
    primary: t('#4d5058'),
    tail: t('#6d727b'),
    band: t('#232428', 1),
    rump: t('#b9bcc0'),
    green: t('#4d7d66'),
    purple: t('#7a5884'),
    belly: t('#8a8f97'),
    under: t('#c4c6c6'),
    foot: hex('#b2564a'),
    beak: hex('#3a3434'),
    cere: hex('#dedad2'),
    eye: hex('#c8661f'),
    pupil: hex('#140f0c'),
    chequer: 0,
  };
  if (morph < 0.2) {
    // chequer: darker shield speckled with dark tips
    p.chequer = 0.55;
    p.wing.multiplyScalar(0.78);
    p.body.multiplyScalar(0.92);
  } else if (morph < 0.32) {
    // pale (near white) bird, as Gérôme has a few
    for (const k of ['body', 'wing', 'tail', 'belly', 'rump'] as const) p[k].lerp(hex('#cfcdc6'), 0.55);
    p.head.lerp(hex('#b8b8b4'), 0.4);
    p.bar.lerp(hex('#6e6a66'), 0.4);
  } else if (morph < 0.42) {
    // dark slate
    for (const k of ['body', 'wing', 'head', 'tail', 'belly'] as const) p[k].multiplyScalar(0.68);
    p.chequer = 0.25;
  }
  return p;
}

/* ------------------------------------------------------------------ geometry parts */

type ColorFn = (u: THREE.Vector3) => THREE.Color;

/** smooth closed surface from a unit sphere: shaped, coloured by the unit direction, normals recomputed */
function blob(radii: [number, number, number], seg: number, color: ColorFn, shape?: (u: THREE.Vector3, p: THREE.Vector3) => void): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.65)));
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const u = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    u.fromBufferAttribute(pos, i);
    const c = color(u);
    col.set([c.r, c.g, c.b], i * 3);
    p.set(u.x * radii[0], u.y * radii[1], u.z * radii[2]);
    shape?.(u, p);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = mergeVertices(g, 1e-6);
  g.dispose();
  m.computeVertexNormals();
  return m;
}

/** tapered tube through points (radii per point), capped, coloured per (t, angle) */
function loft(pts: THREE.Vector3[], radii: Array<[number, number]>, color: (t: number, a: number) => THREE.Color, ring = 12): THREE.BufferGeometry {
  const n = pts.length;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  let ref = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < n; i++) {
    const tan = pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize();
    // keep the ring frame stable along the curve
    let side = ref.clone().sub(tan.clone().multiplyScalar(ref.dot(tan)));
    if (side.lengthSq() < 1e-6) side = new THREE.Vector3(0, 1, 0).cross(tan);
    side.normalize();
    ref = side;
    const up = new THREE.Vector3().crossVectors(side, tan).normalize();
    for (let k = 0; k < ring; k++) {
      const a = (k / ring) * Math.PI * 2;
      const q = pts[i].clone().addScaledVector(up, Math.cos(a) * radii[i][0]).addScaledVector(side, Math.sin(a) * radii[i][1]);
      pos.push(q.x, q.y, q.z);
      const c = color(i / (n - 1), a);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      idx.push(a, a + ring, b, b, a + ring, b + ring);
    }
  }
  // caps
  for (const [i, flip] of [[0, true], [n - 1, false]] as const) {
    const c = pts[i];
    const ci = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    const cc = color(i / (n - 1), 0);
    col.push(cc.r, cc.g, cc.b);
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k;
      const b = i * ring + ((k + 1) % ring);
      if (flip) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** append a coloured, transformed part to the builder (vertex normals kept smooth) */
function emit(b: Builder, g: THREE.BufferGeometry, m: THREE.Matrix4): void {
  g.applyMatrix4(m);
  const s = g.index ? g.toNonIndexed() : g;
  const p = s.getAttribute('position');
  const n = s.getAttribute('normal');
  const c = s.getAttribute('color');
  for (let i = 0; i < p.count; i++) {
    b.pos.push(p.getX(i), p.getY(i), p.getZ(i));
    b.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
    b.col.push(c.getX(i), c.getY(i), c.getZ(i));
  }
  if (s !== g) s.dispose();
  g.dispose();
}

const M = () => new THREE.Matrix4();
const T = (x: number, y: number, z: number) => M().makeTranslation(x, y, z);
const RX = (a: number) => M().makeRotationX(a);
const RY = (a: number) => M().makeRotationY(a);
const RZ = (a: number) => M().makeRotationZ(a);
const mul = (...ms: THREE.Matrix4[]) => ms.reduce((acc, m) => acc.multiply(m), M());

function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/* ------------------------------------------------------------------ poses */

interface PoseSpec {
  /** body centre height above the feet */
  y: number;
  /** body pitch, nose up positive */
  pitch: number;
  /** head centre in the yaw frame */
  head: [number, number];
  /** head direction (beak) in the yaw frame, x/y */
  look: [number, number];
  /** extra lift of the tail (rad) */
  tail: number;
  /** tail spread (1 folded) */
  fan: number;
  wings: 'folded' | 'raised' | 'spread';
  legs: 'stand' | 'hidden' | 'dangle' | 'tucked';
}

const POSES: Record<Pose, PoseSpec> = {
  peck: { y: 0.08, pitch: -0.42, head: [0.135, 0.052], look: [0.35, -0.94], tail: 0.18, fan: 1, wings: 'folded', legs: 'stand' },
  walk: { y: 0.088, pitch: -0.1, head: [0.118, 0.172], look: [1, -0.25], tail: 0.02, fan: 1, wings: 'folded', legs: 'stand' },
  alert: { y: 0.094, pitch: 0.28, head: [0.088, 0.222], look: [1, -0.05], tail: -0.12, fan: 1, wings: 'folded', legs: 'stand' },
  crouch: { y: 0.054, pitch: 0.02, head: [0.078, 0.122], look: [1, -0.15], tail: 0.0, fan: 1, wings: 'folded', legs: 'hidden' },
  takeoff: { y: 0.0, pitch: 0.75, head: [0.14, 0.06], look: [1, 0.35], tail: -0.25, fan: 1.9, wings: 'raised', legs: 'dangle' },
  fly: { y: 0.0, pitch: 0.08, head: [0.135, 0.025], look: [1, -0.08], tail: 0.0, fan: 1.5, wings: 'spread', legs: 'tucked' },
};

export interface PigeonOut {
  /** ground contact centre (x, z), radius and depth of the contact shade; null when airborne high */
  contact: THREE.Vector4 | null;
}

/**
 * One pigeon. `at` is the ground point under the body for birds on the floor, or the body
 * centre for birds in the air. `phase` (0..1) varies the wingbeat.
 */
export function pigeon(b: Builder, at: THREE.Vector3, heading: number, pose: Pose, seed: number, scale = 0.85, phase = 0.5): PigeonOut {
  const P = POSES[pose];
  const pl = plumage(seed);
  const r = rand(seed);
  const airborne = pose === 'takeoff' || pose === 'fly';
  // world from the yaw frame: scale about the ground point, turn, place
  const W = mul(T(at.x, at.y, at.z), RY(heading), M().makeScale(scale, scale, scale));
  // the body frame: pitched about the body centre
  const pitch = P.pitch + (r() - 0.5) * 0.08;
  const B = mul(W, T(0, P.y, 0), RZ(pitch));
  const bodyPt = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(mul(T(0, P.y, 0), RZ(pitch)));

  /* ----- body: an egg, fuller in the breast, tapering to the tail */
  const body = blob(
    [0.1, 0.056, 0.05],
    22,
    (u) => {
      const c = pl.body.clone();
      if (u.y < -0.25) c.lerp(pl.belly, Math.min(1, (-u.y - 0.25) * 2));
      if (u.x < -0.55 && u.y > 0.1) c.lerp(pl.rump, 0.6);
      if (u.x > 0.45 && u.y > -0.35) {
        // the iridescent collar spills onto the upper breast
        const k = Math.min(1, (u.x - 0.45) * 2.4);
        const sheen = pl.green.clone().lerp(pl.purple, 0.5 + 0.5 * Math.sin(u.z * 5 + u.y * 4));
        c.lerp(sheen, k * 0.75);
      }
      return c.multiplyScalar(0.96 + hash(u.x, u.y, u.z + seed) * 0.08);
    },
    (u, p) => {
      if (u.x < 0) {
        const t = -u.x;
        const k = 1 - 0.38 * t * t;
        p.y *= k;
        p.z *= k;
        p.y += 0.01 * t * t; // the rear line lifts into the tail
      } else {
        if (u.y < 0) p.y *= 1 + 0.12 * u.x; // full breast
        p.x *= 1 + 0.06 * u.x;
      }
    },
  );
  emit(b, body, B.clone());

  /* ----- tail: a folded fan of rectrices, dark terminal band */
  const tailLift = P.tail + (r() - 0.5) * 0.1;
  const tailRoot = new THREE.Vector3(-0.085, 0.012, 0);
  const fan = P.fan;
  const feathers = fan > 1.2 ? 7 : 3;
  for (let i = 0; i < feathers; i++) {
    const f = i / (feathers - 1) - 0.5;
    const spread = f * (fan > 1.2 ? 1.1 : 0.25) * fan * 0.6;
    const g = blob(
      [0.058, 0.005, fan > 1.2 ? 0.017 : 0.026],
      12,
      (u) => {
        const c = pl.tail.clone();
        if (u.x < -0.45) c.copy(pl.band);
        else if (u.x < -0.15) c.lerp(pl.rump, 0.18);
        if (u.y < 0) c.lerp(pl.under, 0.25);
        return c;
      },
      (u, p) => {
        // squared-off tip, tapered root
        if (u.x < 0) p.z *= 1 + 0.25 * -u.x;
        else p.z *= 1 - 0.45 * u.x;
      },
    );
    emit(b, g, mul(B, T(tailRoot.x, tailRoot.y + Math.abs(f) * -0.002 + i * 0.0006, 0), RZ(tailLift), RY(spread), T(-0.06, 0, 0)));
  }

  /* ----- neck and head */
  const neckBase = bodyPt(0.07, 0.03, 0);
  const head = new THREE.Vector3(P.head[0], P.y * 0 + P.head[1], 0);
  if (airborne) head.copy(bodyPt(0.135, 0.035, 0));
  const look = new THREE.Vector3(P.look[0], P.look[1], 0).normalize();
  if (airborne) look.set(Math.cos(pitch - 0.25), Math.sin(pitch - 0.25), 0);
  const back = head.clone().addScaledVector(look, -0.018).add(new THREE.Vector3(0, -0.004, 0));
  const ctrl = neckBase.clone().lerp(back, 0.5).add(new THREE.Vector3(0.012, pose === 'peck' ? 0.035 : 0.012, 0));
  const curve = new THREE.QuadraticBezierCurve3(neckBase, ctrl, back);
  const npts = curve.getPoints(7);
  const nr: Array<[number, number]> = npts.map((_, i) => {
    const t = i / 7;
    const rr = 0.036 * (1 - t) + 0.02 * t;
    return [rr, rr * 0.95];
  });
  const neck = loft(
    npts,
    nr,
    (t, a) => {
      const sheen = pl.green.clone().lerp(pl.purple, 0.5 + 0.5 * Math.sin(a * 2 + t * 5 + seed));
      const c = pl.body.clone().lerp(sheen, Math.min(1, 0.4 + t * 1.6) * (t > 0.85 ? 0.4 : 0.9));
      if (t > 0.8) c.lerp(pl.head, (t - 0.8) * 4);
      return c;
    },
    12,
  );
  emit(b, neck, W.clone());
  // head: oriented along the look direction
  const yawLook = Math.atan2(look.y, look.x);
  const H = mul(W, T(head.x, head.y, head.z), RZ(yawLook));
  emit(b, blob([0.03, 0.025, 0.023], 14, (u) => pl.head.clone().lerp(pl.green, u.x < -0.6 ? 0.25 : 0)), H.clone());
  // beak with its pale cere
  const beak = new THREE.ConeGeometry(0.0065, 0.024, 8, 1);
  beak.rotateZ(-Math.PI / 2);
  beak.translate(0.038, -0.006, 0);
  beak.deleteAttribute('uv');
  const bc = new Float32Array(beak.getAttribute('position').count * 3);
  for (let i = 0; i < bc.length; i += 3) bc.set([pl.beak.r, pl.beak.g, pl.beak.b], i);
  beak.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  emit(b, beak, H.clone());
  emit(b, blob([0.008, 0.005, 0.0065], 8, () => pl.cere), mul(H, T(0.026, 0.002, 0)));
  // eyes: orange iris, dark pupil
  for (const s of [-1, 1]) {
    emit(b, blob([0.0055, 0.0055, 0.003], 8, (u) => (u.z * s > 0.6 ? pl.pupil : pl.eye)), mul(H, T(0.012, 0.007, s * 0.0205)));
  }

  /* ----- wings */
  if (P.wings === 'folded') {
    for (const s of [-1, 1]) {
      const shield = blob(
        [0.088, 0.04, 0.011],
        18,
        (u) => {
          const c = pl.wing.clone();
          // two dark bars across the secondaries
          const bx = u.x + u.y * 0.25;
          if ((bx > -0.38 && bx < -0.22) || (bx > -0.02 && bx < 0.12)) c.copy(pl.bar);
          if (pl.chequer > 0 && hash(Math.round(u.x * 8), Math.round(u.y * 6), seed) < pl.chequer && bx > -0.15) c.lerp(pl.bar, 0.6);
          if (u.x < -0.55) c.lerp(pl.primary, 0.85);
          if (u.y > 0.75) c.lerp(pl.body, 0.5);
          return c;
        },
        (u, p) => {
          // the wing curves round the flank, deeper in front
          p.z += -0.006 * u.y * u.y;
          if (u.x < 0) p.y *= 1 - 0.35 * -u.x;
        },
      );
      emit(b, shield, mul(B, T(-0.022, 0.012, s * 0.04), RX(s * -0.22), RZ(-0.06)));
      // long primaries crossing over the tail, tips dark
      const prim = blob([0.075, 0.016, 0.006], 12, (u) => pl.primary.clone().lerp(pl.band, u.x < -0.3 ? 0.6 : 0));
      emit(b, prim, mul(B, T(-0.115, 0.02, s * 0.022), RY(s * 0.12), RX(s * -0.25), RZ(-0.05)));
    }
  } else {
    // spread or raised wings: arm, hand and fanned primaries, pale beneath
    const beat = P.wings === 'raised' ? 1.05 + (phase - 0.5) * 0.4 : (phase - 0.5) * 1.3;
    for (const s of [-1, 1]) {
      const wcol = (bars: boolean) => (u: THREE.Vector3) => {
        if (u.y < -0.2) return pl.under.clone().multiplyScalar(0.95 + hash(u.x, u.z, seed) * 0.1);
        const c = pl.wing.clone();
        if (bars && ((u.x > 0.0 && u.x < 0.25) || (u.x > -0.45 && u.x < -0.22)) && Math.abs(u.z) < 0.8) c.copy(pl.bar);
        if (pl.chequer > 0 && hash(Math.round(u.x * 6), Math.round(u.z * 6), seed) < pl.chequer) c.lerp(pl.bar, 0.5);
        if (u.x > 0.7) c.lerp(pl.body, 0.4);
        return c;
      };
      const root = mul(B, T(0.03, 0.025, s * 0.035), RX(-s * beat), RY(s * -0.12));
      emit(b, blob([0.045, 0.011, 0.065], 14, wcol(true)), mul(root, T(0, 0, s * 0.06)));
      const handDih = P.wings === 'raised' ? 0.35 : -0.25 * Math.sin((phase - 0.5) * 3);
      const hand = mul(root, T(-0.005, 0, s * 0.12), RX(-s * handDih), RY(s * 0.2));
      emit(b, blob([0.038, 0.008, 0.06], 12, wcol(false)), mul(hand, T(-0.005, 0, s * 0.05)));
      for (let k = 0; k < 6; k++) {
        const ang = s * (0.15 + k * 0.17);
        const f = blob([0.012, 0.0035, 0.055], 8, (u) => (u.y < -0.2 ? pl.under.clone().multiplyScalar(0.9) : pl.primary.clone().lerp(pl.band, 0.3)));
        emit(b, f, mul(hand, T(-0.01 - k * 0.008, 0, s * 0.085), RY(ang * 0.9), T(0, 0, s * 0.05)));
      }
    }
  }

  /* ----- legs and feet: coral, the toes on the paving */
  if (P.legs === 'stand' || P.legs === 'hidden') {
    for (const s of [-1, 1]) {
      const hip = bodyPt(-0.005, -0.03, s * 0.02);
      const ankle = new THREE.Vector3(0.008 + s * 0.004, 0.012, s * 0.024);
      if (P.legs === 'stand') {
        const leg = loft([hip, hip.clone().lerp(ankle, 0.5), ankle], [[0.0075, 0.0075], [0.0055, 0.0055], [0.005, 0.005]], (t) => (t < 0.3 ? pl.belly : pl.foot), 6);
        emit(b, leg, W.clone());
      }
      const toes: Array<[number, number]> = [[0.04, -0.4], [0.045, 0], [0.04, 0.4], [-0.022, 0]];
      for (const [len, spl] of toes) {
        const a0 = spl * s * 0.8;
        const tip = ankle.clone().add(new THREE.Vector3(Math.cos(a0) * len, 0, Math.sin(a0) * len)).setY(0.0032);
        const mid = ankle.clone().lerp(tip, 0.55).setY(0.0045);
        const toe = loft([ankle.clone().setY(0.006), mid, tip], [[0.0042, 0.0042], [0.0034, 0.0034], [0.0024, 0.0024]], () => pl.foot, 6);
        emit(b, toe, W.clone());
      }
    }
  } else if (P.legs === 'dangle') {
    for (const s of [-1, 1]) {
      const hip = bodyPt(-0.01, -0.035, s * 0.02);
      const foot = hip.clone().add(new THREE.Vector3(-0.01, -0.055, s * 0.006));
      emit(b, loft([hip, foot], [[0.006, 0.006], [0.005, 0.005]], (t) => (t < 0.25 ? pl.belly : pl.foot), 6), W.clone());
      for (const a0 of [-0.5, 0, 0.5]) {
        const tip = foot.clone().add(new THREE.Vector3(Math.cos(a0) * 0.02, -0.025, Math.sin(a0) * 0.02 * s));
        emit(b, loft([foot, tip], [[0.0035, 0.0035], [0.002, 0.002]], () => pl.foot, 5), W.clone());
      }
    }
  }

  if (airborne) {
    const h = at.y;
    return { contact: h < 0.9 ? new THREE.Vector4(at.x, at.z, 0.2 * scale, 0.18 * Math.max(0, 1 - h / 0.9)) : null };
  }
  const reach = pose === 'peck' ? 0.05 : 0.0;
  const cx = at.x + Math.cos(heading) * reach * scale;
  const cz = at.z - Math.sin(heading) * reach * scale;
  return { contact: new THREE.Vector4(cx, cz, (pose === 'crouch' ? 0.1 : 0.085) * scale, pose === 'crouch' ? 0.6 : 0.45) };
}

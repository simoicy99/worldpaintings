import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { carve } from './carve';
import type { Painting } from './paint';
import { SRC } from './plan';
import { FAN, LEFT_ARM, type PX } from './traces';

/**
 * Her left hand, softly closed on the black fan and a gather of the satin.
 *
 * Sargent painted it hanging beside her hip, the wrist relaxed and the back of the hand turned up
 * to the skylight: above the knuckles a broad lit dorsum, below them four curled fingers seen end on
 * (the index drawn out toward the thumb, the middle longest, a red shadow between ring and little
 * finger, a gold ring catching the light at [604, 934]), the thumb out to the left pinching black
 * cloth, and the closed fan leaving the fist under the little finger toward [657, 975].
 *
 * The forearm is carved from the traced contour down to the wrist (LEFT_FOREARM); the hand is built
 * here in the hand's own frame: wrist W on the forearm's mid-plane, A down the back of the hand
 * (tipped toward the painter, the wrist a little extended as in a grip), N the back of the hand's
 * normal, S toward the thumb (image left). Its parts keep the arm's painted id, so wherever they lie
 * on his rays through the painted hand and faced him they carry his paint; everything else (the
 * palm, the far sides of the fingers) is the chest's powdered skin under the studio's key.
 *
 * The fan's handle lies in the channel between the curled fingers and the palm, its rivet end
 * pinched by the thumb with the gathered satin, its closed leaves carved on his rays through the
 * painted fan so their tip stays where he put it.
 */

/** the traced arm cut across the wrist: the carved forearm ends here, inside the modelled hand */
export const LEFT_FOREARM: PX[] = (() => {
  const out: PX[] = [];
  let cut = false;
  for (const p of LEFT_ARM) {
    if (p[1] <= 880) out.push(p);
    else if (!cut) {
      out.push([608, 890], [596, 899], [583, 901], [570, 899], [559, 890]);
      cut = true;
    }
  }
  return out;
})();

/**
 * The thumb's painted tip and the pinched cloth round it, left of the traced arm: stamped as the
 * hand's own, so the skirt behind never carries a painted thumb and the modelled thumb carries it.
 */
export const THUMB_TIP: PX[] = [[551, 913], [543, 912], [535, 916], [531, 925], [534, 935], [544, 937], [551, 934]];

/**
 * The little finger's edge of the fist, painted in shadow but inside the traced fan (which overlaps
 * the traced arm there): stamped back as the hand's own, so the finger carries its paint.
 */
export const FIST_EDGE: PX[] = [[600, 934], [611, 932], [608, 950], [601, 964], [598, 958]];

const px = 1 / SRC.w;
const py = 1 / SRC.h;

/* the hand's frame from the painting: wrist centre, tilt of the back of the hand */
const WRIST: PX = [584, 884];
const PALM_TILT = (40 * Math.PI) / 180;
/** wrist centre to the knuckle line along A, m */
const PALM = 0.069;

interface Finger {
  name: string;
  /** knuckle across the hand (toward the thumb +), m */
  s: number;
  /** knuckle along A from the wrist, m */
  a: number;
  /** knuckle height above the hand's mid-plane, m */
  n: number;
  /** flexion at the knuckle, middle and end joints, degrees */
  flex: [number, number, number];
  /** turn of the curled finger about N (radians, + toward the little finger) */
  splay: number;
  len: [number, number, number];
  /** radius at the knuckle and the tip, m */
  r: [number, number];
}

// the index looser and drawn toward the thumb, the middle longest, ring and little curled tighter
const FINGERS: Finger[] = [
  { name: 'index', s: 0.0205, a: PALM - 0.003, n: -0.0015, flex: [70, 82, 44], splay: -0.27, len: [0.041, 0.024, 0.019], r: [0.0094, 0.0068] },
  { name: 'middle', s: 0.003, a: PALM + 0.002, n: 0.0005, flex: [64, 88, 48], splay: 0.05, len: [0.044, 0.027, 0.02], r: [0.0097, 0.0069] },
  { name: 'ring', s: -0.0145, a: PALM - 0.0005, n: -0.001, flex: [68, 90, 50], splay: -0.03, len: [0.041, 0.025, 0.019], r: [0.0091, 0.0066] },
  { name: 'little', s: -0.0285, a: PALM - 0.008, n: -0.0035, flex: [72, 92, 52], splay: -0.07, len: [0.032, 0.02, 0.017], r: [0.0079, 0.0059] },
];

export interface FanHand {
  group: THREE.Group;
  /** every skin mesh of the hand (dorsum and palm, fingers, thumb) */
  skin: THREE.Mesh[];
  /** the back of the hand: the measured hand landmark is bound on it */
  dorsum: THREE.Mesh;
  /** the closed leaves carved on the painted fan, and its handle and rivet in the fist */
  fan: THREE.Mesh[];
}

export interface FanHandIds {
  leftArm: number;
  fan: number;
  body: number;
}

export interface FanHandFills {
  skin: number;
  velvet: number;
  satin: number;
}

/**
 * @param mid the carved arm's mid-depth by image row (v), so the wrist sits in the forearm's end
 * @param skirtFront the carved gown's front surface through a source pixel (the satin falls into it)
 */
export function buildFanHand(
  a: AtelierContext,
  paint: Painting,
  ids: FanHandIds,
  fills: FanHandFills,
  mid: (v: number) => number,
  skirtFront: (x: number, y: number) => THREE.Vector3,
  parent: THREE.Object3D,
): FanHand {
  const group = new THREE.Group();
  group.name = 'madame-x:left-hand';
  parent.add(group);
  const P = (x: number, y: number, d: number) => a.pixel(x * px, y * py, d);

  /* ----- the frame ----- */
  const W = P(WRIST[0], WRIST[1], mid(WRIST[1] * py));
  // straight down the image at the wrist's ray, then tipped toward the painter
  const down = P(WRIST[0], WRIST[1] + 40, -W.z).sub(W).normalize();
  const toward = new THREE.Vector3(0, 0, 1);
  const S = new THREE.Vector3().crossVectors(down, toward).normalize();
  if (S.x > 0) S.negate();
  const A = down.clone().applyAxisAngle(S, -PALM_TILT);
  if (A.z < 0) A.applyAxisAngle(S, 2 * PALM_TILT);
  const N = new THREE.Vector3().crossVectors(S, A).normalize();
  if (N.z < 0) N.negate();
  // the forearm's own line through the wrist (it tips toward the painter less than the hand)
  const F = W.clone().sub(P(WRIST[0] - 1, WRIST[1] - 34, mid((WRIST[1] - 34) * py))).normalize();
  const L = (s: number, al: number, n: number) => W.clone().addScaledVector(S, s).addScaledVector(A, al).addScaledVector(N, n);
  /** direction flexed by phi (radians) from A toward the palm, turned about N by yaw toward the thumb */
  const flexDir = (phi: number, yaw = 0) => A.clone().multiplyScalar(Math.cos(phi)).addScaledVector(N, -Math.sin(phi)).applyAxisAngle(N, yaw);

  // lower than the carved forearm's: his paint holds to the turning edges, so the dark lines he drew round the
  // fingers stay where he drew them; the far sides are the powdered skin under the studio's key
  const skinMat = paint.material(ids.leftArm, { fill: fills.skin, facing: [0.06, 0.22], inset: 2 });
  const nailMat = paint.material(ids.leftArm, { fill: fills.skin, facing: [0.06, 0.22], inset: 2, gloss: 1 });
  const fanMat = paint.material(ids.fan, { fill: fills.velvet });
  // the cloth runs steeply back into the gown: his black holds on it even where it turns from him
  const satinMat = paint.material(ids.body, { fill: fills.satin, facing: [0.0, 0.08], inset: 1 });
  const gold = a.material('#c9a24a');
  gold.metalness = 0.85;
  gold.roughness = 0.28;
  gold.emissive = new THREE.Color('#3a2a0c');

  const skin: THREE.Mesh[] = [];
  const fan: THREE.Mesh[] = [];
  const add = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, into?: THREE.Mesh[]): THREE.Mesh => {
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.name = `madame-x:${name}`;
    const m = new THREE.Mesh(geo, mat);
    m.name = `madame-x:${name}`;
    m.castShadow = true;
    group.add(m);
    into?.push(m);
    return m;
  };

  /* ----- wrist, back of the hand and palm: a loft from inside the forearm to the knuckles ----- */
  // the back gently arched across the metacarpals, the palm deeper on the thumb's side (thenar) and
  // the little finger's (hypothenar), the knuckle line sloping toward the little finger
  const dorsum = (() => {
    const rows: Array<{ al: number; s0: number; n0: number; w: number; hb: number; hp: number; thenar: number; hypo: number }> = [
      { al: -0.058, s0: 0.0, n0: 0.0, w: 0.0255, hb: 0.0195, hp: 0.0195, thenar: 0, hypo: 0 },
      { al: -0.03, s0: 0.0, n0: 0.0, w: 0.026, hb: 0.019, hp: 0.019, thenar: 0, hypo: 0 },
      { al: -0.008, s0: 0.0, n0: 0.0, w: 0.0265, hb: 0.0165, hp: 0.017, thenar: 0, hypo: 0 },
      { al: 0.012, s0: 0.0005, n0: 0.0005, w: 0.0295, hb: 0.0135, hp: 0.017, thenar: 0.009, hypo: 0.004 },
      { al: 0.035, s0: 0.0005, n0: 0.001, w: 0.031, hb: 0.0115, hp: 0.0145, thenar: 0.011, hypo: 0.006 },
      { al: 0.055, s0: -0.0005, n0: 0.0005, w: 0.0322, hb: 0.0105, hp: 0.012, thenar: 0.004, hypo: 0.005 },
      { al: PALM - 0.004, s0: -0.002, n0: -0.001, w: 0.0322, hb: 0.0095, hp: 0.0098, thenar: 0, hypo: 0.002 },
      // rounding over the knuckles into the fingers' bases (no ledge at the knuckle line)
      { al: PALM + 0.006, s0: -0.003, n0: -0.004, w: 0.028, hb: 0.0055, hp: 0.0065, thenar: 0, hypo: 0 },
    ];
    // inside the forearm the loft runs down the forearm's line, then turns into the hand's
    const centres = rows.map((r) => (r.al < 0 ? W.clone().addScaledVector(F, r.al).addScaledVector(S, r.s0) : L(r.s0, r.al, r.n0)));
    const M = 32;
    return add('left-hand-back', loft(centres, S, (i, t) => {
      const r = rows[i];
      const c = Math.cos(t);
      const sn = Math.sin(t);
      const k = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
      // back (sn > 0) a flat arch, palm (sn < 0) fuller, pads swelling at either edge
      const back = sn > 0;
      const across = r.w * k(c, 0.78);
      let up = (back ? r.hb : r.hp) * k(sn, back ? 0.85 : 0.75);
      if (!back) up -= (c > 0 ? r.thenar : r.hypo) * Math.abs(c) ** 1.5 * -sn;
      // the metacarpal heads ridge the back near the knuckles; the extensor tendons faintly
      if (back) up += 0.0012 * Math.cos(c * 9.5) * (1 - Math.abs(c)) * (i >= 3 ? 1 : 0.4);
      // the knuckle line slopes back toward the little finger
      const slope = i === rows.length - 1 ? 0.006 * Math.min(0, c) : 0;
      return [across, up, slope];
    }, M, 7, N), skinMat, skin);
  })();

  /* ----- fingers: knuckle, two curled joints, the tip tucked toward the palm ----- */
  const jointsOf = new Map<string, THREE.Vector3[]>();
  for (const f of FINGERS) {
    const base = L(f.s * 0.9, f.a - 0.016, f.n - 0.002);
    const pts = [base, L(f.s, f.a, f.n)];
    let phi = 0;
    let p = pts[1].clone();
    for (let k = 0; k < 3; k++) {
      phi += (f.flex[k] * Math.PI) / 180;
      p = p.clone().addScaledVector(flexDir(phi, f.splay * Math.min(1, phi)), f.len[k]);
      pts.push(p);
    }
    jointsOf.set(f.name, pts);
    const total = f.len[0] + f.len[1] + f.len[2] + 0.016;
    const at = [0.016 / total, (0.016 + f.len[0]) / total, (0.016 + f.len[0] + f.len[1]) / total];
    const geo = tube(pts, S, (s) => {
      // knuckles at the three joints (the first the broadest: the metacarpal head), slender between
      const bump = (c: number, wdt: number, amp: number) => amp * Math.exp(-(((s - c) / wdt) ** 2));
      const taper = f.r[0] + (f.r[1] - f.r[0]) * Math.min(1, s / 0.95);
      return taper * (1 + bump(at[0], 0.07, 0.12) + bump(at[1], 0.05, 0.13) + bump(at[2], 0.045, 0.07) - 0.07 * Math.sin(Math.PI * s));
    }, f.r[1]);
    add(`left-hand-finger-${f.name}`, geo, skinMat, skin);
    // the nail on the back of the end phalanx (turned toward the palm, mostly hidden in the fist)
    const back = A.clone().multiplyScalar(Math.sin(phi)).addScaledVector(N, Math.cos(phi)).applyAxisAngle(N, f.splay);
    addNail(`left-hand-finger-${f.name}-nail`, pts[3], pts[4], back, f.r[1], nailMat, add, skin);
  }

  /* ----- the fingers pressed together: a shallower fill between each pair, leaving the creases ----- */
  for (let i = 0; i + 1 < FINGERS.length; i++) {
    const p = jointsOf.get(FINGERS[i].name)!;
    const q = jointsOf.get(FINGERS[i + 1].name)!;
    // from the knuckles to just past the middle joints
    const pts = [1, 2, 3].map((k) => p[k].clone().lerp(q[k], 0.5));
    pts.push(p[3].clone().lerp(p[4], 0.25).lerp(q[3].clone().lerp(q[4], 0.25), 0.5));
    const r = 0.72 * Math.min(FINGERS[i].r[0], FINGERS[i + 1].r[0]);
    add(`left-hand-web-${FINGERS[i].name}-${FINGERS[i + 1].name}`, tube(pts, S, () => r, r * 0.9), skinMat, skin);
  }

  /* ----- the ring: a thin gold band on the ring finger's first phalanx, the one Sargent lit ----- */
  {
    const [, k0, k1] = jointsOf.get('ring')!;
    const T = k1.clone().sub(k0).normalize();
    const c = k0.clone().lerp(k1, 0.3);
    const r = FINGERS[2].r[0] * 0.93 + 0.0008;
    const geo = new THREE.TorusGeometry(r, 0.0011, 8, 28);
    geo.applyMatrix4(new THREE.Matrix4().lookAt(new THREE.Vector3(), T, N));
    geo.translate(c.x, c.y, c.z);
    const m = add('left-hand-gold-ring', geo, gold);
    m.castShadow = false;
  }

  /* ----- the grip: the fan's handle in the channel under the curled fingers ----- */
  // channel centre between the palm and the middle phalanges, and where the leaves leave the fist
  const channel = L(0.0, PALM - 0.006, -0.031);
  const leafBase: PX = [606, 953];
  const leafTip: PX = [657, 975];
  const baseW = P(leafBase[0], leafBase[1], -channel.z + 0.004);
  const axis = baseW.clone().sub(channel).normalize();
  // the rivet end comes out between the thumb and the index, under the thumb's pad
  const rivet = channel.clone().addScaledVector(axis, -0.036);
  {
    const pts = [rivet, channel, baseW];
    // the closed sticks: narrow at the rivet, widening to the leaves; their broad face to the painter
    // like the carved leaves they run into
    const face = new THREE.Vector3(0, 0, 1).addScaledVector(axis, -axis.z).normalize();
    const across = new THREE.Vector3().crossVectors(axis, face).normalize();
    add('fan-handle', loft(pts, across, (i, t) => {
      const w = [0.0062, 0.0085, 0.0105][i];
      const h = [0.0045, 0.0052, 0.0058][i];
      const k = (v: number) => Math.sign(v) * Math.abs(v) ** 0.55;
      return [w * k(Math.cos(t)), h * k(Math.sin(t)), 0];
    }, 16, 6, face), fanMat, fan);
    // the rivet through the sticks
    const pin = new THREE.CylinderGeometry(0.0026, 0.0026, 0.0125, 12);
    pin.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), face));
    const pinAt = rivet.clone().addScaledVector(axis, 0.004);
    pin.translate(pinAt.x, pinAt.y, pinAt.z);
    add('fan-rivet', pin, gold, fan);
  }

  /* ----- the closed leaves: carved on the painted fan, along the handle's line to its tip ----- */
  {
    const dBase = -baseW.z;
    // the leaves run on from the handle, the tip a little behind (toward her thigh)
    const dTip = dBase + 0.03;
    const b2 = new THREE.Vector2(leafBase[0], leafBase[1]);
    const t2 = new THREE.Vector2(leafTip[0], leafTip[1]);
    const span = t2.clone().sub(b2);
    const L2 = span.lengthSq();
    const along = (u: number, v: number) => Math.min(1, Math.max(0, (u * SRC.w - b2.x) * span.x / L2 + (v * SRC.h - b2.y) * span.y / L2));
    const leaves = carve(a, {
      name: 'madame-x:fan',
      outline: FAN,
      cell: 2.5,
      mid: (u, v) => dBase + (dTip - dBase) * along(u, v),
      // folded leaves: flat faces with the pleats' ridges, thinning to the tip
      front: (u, v) => {
        const t = along(u, v);
        return (0.0062 - 0.0025 * t) * (1 + 0.14 * Math.sin((u * SRC.w * 0.55 + v * SRC.h * 0.9) * 1.3));
      },
      back: (u, v) => 0.0062 - 0.0025 * along(u, v),
      round: () => 0.0035,
      fill: () => fills.velvet,
    });
    add('fan', leaves.geometry, paint.material(ids.fan), fan);
  }

  /* ----- thumb: from the thenar out to the left, its pad pinching the satin on the rivet ----- */
  {
    // the base hidden behind the index's side, the thumb laid out under the black cloth to the left
    const cmc = L(0.016, 0.028, -0.014);
    // the painted tip: the pale stroke at [540, 927], a little behind the back of the hand
    const tipDepth = -L(0.05, 0.055, -0.016).z;
    const tip = P(540, 927, tipDepth);
    const span = tip.clone().sub(cmc);
    const mcp = cmc.clone().addScaledVector(span, 0.45).addScaledVector(N, 0.006).addScaledVector(A, -0.004);
    const ip = cmc.clone().addScaledVector(span, 0.76).addScaledVector(N, 0.004).addScaledVector(A, 0.002);
    const geo = tube([cmc, mcp, ip, tip], N, (s) => {
      const bump = (c: number, wdt: number, amp: number) => amp * Math.exp(-(((s - c) / wdt) ** 2));
      return 0.011 + (0.0074 - 0.011) * s + bump(0.45, 0.07, 0.0012) + bump(0.76, 0.05, 0.0008);
    }, 0.0074);
    add('left-hand-thumb', geo, skinMat, skin);
    addNail('left-hand-thumb-nail', ip, tip, N.clone().addScaledVector(A, -0.3), 0.0074, nailMat, add, skin);

    /* ----- the black cloth she pinches: a gathered fold wrapped over the thumb, both ends in the fist ----- */
    {
      // over the thumb between its knuckle and the painted tip, from inside the web of the thumb and
      // tucked under the fist: from his eye it lies on the black he painted round the thumb (the gown's
      // own black above it is the carved gown); walked round, no strap crosses the air to the gown
      const onThumb = cmc.clone().addScaledVector(span, 0.6);
      const dOver = -onThumb.z - 0.024;
      const from = L(0.024, 0.03, -0.004);
      const down = P(550, 907, dOver + 0.002);
      const over = P(554, 921, dOver);
      const under = P(553, 937, dOver + 0.01);
      const tuck = L(0.02, PALM - 0.008, -0.026);
      add('left-hand-fold', loft([from, down, over, under, tuck], S, (i, t) => {
        // gathered narrow over the thumb, in soft pleats
        const w = [0.007, 0.0085, 0.0068, 0.0075, 0.007][i];
        const h = [0.004, 0.0042, 0.0045, 0.0045, 0.004][i];
        return [w * Math.cos(t), h * Math.sin(t) * (1 + 0.3 * Math.cos(5 * t)), 0];
      }, 24, 8, toward), satinMat);
    }
  }

  /* ----- the gathered satin: from the grip straight back into the skirt behind the fist ----- */
  // on his rays behind the fist, so the opening keeps his skirt; walked round, the hand holds it
  {
    const grip = L(0.006, PALM - 0.012, -0.03);
    const back = skirtFront(570, 956).addScaledVector(toward, 0.008);
    const into = skirtFront(568, 962).addScaledVector(toward, -0.02);
    add('left-hand-satin', gather([grip, grip.clone().lerp(back, 0.5).addScaledVector(A, 0.006), back, into], toward, S), satinMat);
  }

  return { group, skin, dorsum, fan };
}

/** a nail on the back of the end phalanx, set into the skin so it never floats */
function addNail(
  name: string,
  from: THREE.Vector3,
  to: THREE.Vector3,
  out: THREE.Vector3,
  r: number,
  mat: THREE.Material,
  add: (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, into?: THREE.Mesh[]) => THREE.Mesh,
  into: THREE.Mesh[],
): void {
  const T = to.clone().sub(from).normalize();
  const U = out.clone().addScaledVector(T, -out.dot(T)).normalize();
  const Sd = new THREE.Vector3().crossVectors(U, T).normalize();
  const geo = new THREE.SphereGeometry(1, 14, 8);
  const m4 = new THREE.Matrix4().makeBasis(Sd.multiplyScalar(r * 0.76), U.clone().multiplyScalar(r * 0.2), T.clone().multiplyScalar(r * 1.1));
  m4.setPosition(from.clone().lerp(to, 0.68).addScaledVector(U, r * 0.86));
  geo.applyMatrix4(m4);
  add(name, geo, mat, into);
}

/**
 * The gathered satin: a flattened bundle of three or four folds from the pinch to the skirt, widening
 * as it falls, its section a run of soft pleats.
 */
function gather(pts: THREE.Vector3[], up: THREE.Vector3, side: THREE.Vector3): THREE.BufferGeometry {
  return loft(pts, side, (i, t) => {
    const f = i / (pts.length - 1);
    const w = 0.01 + 0.022 * f ** 1.2;
    const h = 0.0055 + 0.002 * f;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const pleats = 1 + 0.16 * Math.cos(t * 5 + f * 2) * (0.4 + 0.6 * f);
    return [w * c * pleats, h * s * pleats, 0];
  }, 36, 10, up);
}

/**
 * A tube along a smooth path through `pts`, radius `radius(s)` (s 0..1 along it), slightly wider
 * across the hand than deep, closed at the start and ending in a rounded pad of radius `tipR`.
 */
function tube(pts: THREE.Vector3[], sideHint: THREE.Vector3, radius: (s: number) => number, tipR: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const N = 36;
  const M = 16;
  const pos: number[] = [];
  const idx: number[] = [];
  const S0 = new THREE.Vector3();
  const ring = (c: THREE.Vector3, T: THREE.Vector3, rw: number, rh: number) => {
    // carry the side vector along the curve (no flips where the finger curls past the side hint)
    S0.addScaledVector(T, -S0.dot(T)).normalize();
    const U = new THREE.Vector3().crossVectors(T, S0).normalize();
    for (let j = 0; j < M; j++) {
      const t = (j / M) * Math.PI * 2;
      const p = c.clone().addScaledVector(S0, rw * Math.cos(t)).addScaledVector(U, rh * Math.sin(t));
      pos.push(p.x, p.y, p.z);
    }
  };
  {
    const T = curve.getTangentAt(0);
    S0.copy(sideHint).addScaledVector(T, -sideHint.dot(T)).normalize();
  }
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const r = radius(s);
    const flat = 1 - 0.1 * (1 - s);
    ring(curve.getPointAt(s), curve.getTangentAt(s), r / flat, r * flat);
  }
  const end = pts[pts.length - 1];
  const Tend = curve.getTangentAt(1);
  const D = 6;
  for (let k = 1; k <= D; k++) {
    const phi = (k / D) * (Math.PI / 2) * 0.97;
    ring(end.clone().addScaledVector(Tend, tipR * Math.sin(phi)), Tend, tipR * Math.cos(phi), tipR * Math.cos(phi));
  }
  const rings = N + 1 + D;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < M; j++) {
      const a0 = i * M + j;
      const a1 = i * M + ((j + 1) % M);
      idx.push(a0, a1, a0 + M, a1, a1 + M, a0 + M);
    }
  }
  const tipC = pos.length / 3;
  const tipP = end.clone().addScaledVector(Tend, tipR);
  pos.push(tipP.x, tipP.y, tipP.z);
  const last = (rings - 1) * M;
  for (let j = 0; j < M; j++) idx.push(last + j, last + ((j + 1) % M), tipC);
  const baseC = pos.length / 3;
  pos.push(pts[0].x, pts[0].y, pts[0].z);
  for (let j = 0; j < M; j++) idx.push(baseC, (j + 1) % M, j);
  return orient(pos, idx);
}

/**
 * A loft through ring centres: ring i's section at angle t is `section(i, t)` = [across, up, along]
 * in the frame square to the path (across follows `sideHint`, up toward `upHint`); closed at both ends.
 */
function loft(
  centres: THREE.Vector3[],
  sideHint: THREE.Vector3,
  section: (i: number, t: number) => [number, number, number],
  M: number,
  per: number,
  upHint: THREE.Vector3,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(centres, false, 'centripetal');
  const n = (centres.length - 1) * per;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const c = curve.getPoint(s);
    const T = curve.getTangent(s);
    const Sd = sideHint.clone().addScaledVector(T, -sideHint.dot(T)).normalize();
    const U = new THREE.Vector3().crossVectors(T, Sd).normalize();
    if (U.dot(upHint) < 0 && Math.abs(T.dot(upHint)) < 0.9) {
      U.negate();
    }
    const f = s * (centres.length - 1);
    const i0 = Math.min(centres.length - 2, Math.floor(f));
    const w = f - i0;
    const e = w * w * (3 - 2 * w);
    for (let j = 0; j < M; j++) {
      const t = (j / M) * Math.PI * 2;
      const [a0, b0, c0] = section(i0, t);
      const [a1, b1, c1] = section(i0 + 1, t);
      const p = c
        .clone()
        .addScaledVector(Sd, a0 + (a1 - a0) * e)
        .addScaledVector(U, b0 + (b1 - b0) * e)
        .addScaledVector(T, c0 + (c1 - c0) * e);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < M; j++) {
      const a0 = i * M + j;
      const a1 = i * M + ((j + 1) % M);
      idx.push(a0, a1, a0 + M, a1, a1 + M, a0 + M);
    }
  }
  for (const [ring, c] of [
    [0, centres[0]],
    [n, centres[centres.length - 1]],
  ] as const) {
    const k = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    for (let j = 0; j < M; j++) {
      if (ring === 0) idx.push(k, (j + 1) % M, j);
      else idx.push(k, ring * M + j, ring * M + ((j + 1) % M));
    }
  }
  return orient(pos, idx);
}

/** winds every triangle outward (away from the solid's centroid along its path), so FrontSide holds */
function orient(pos: number[], idx: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  // signed volume: negative means the whole solid is wound inward
  let vol = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3;
    const b = idx[i + 1] * 3;
    const c = idx[i + 2] * 3;
    vol +=
      pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) -
      pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) +
      pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  geo.setIndex(idx);
  return geo;
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { delaunay } from '../../atelier/relief';
import { carve, depthAtHeight, lin, type Carved } from './carve';
import { buildFanHand, FIST_EDGE, LEFT_FOREARM, THUMB_TIP } from './fan-hand';
import { buildRightHand, RIGHT_FOREARM } from './hand';
import { buildFrontStraps } from './jewels';
import { buildCrescent, buildSculptedHead, headFrame, loadPortraitHead } from './head';
import { bindLandmark, type BoundLandmark } from './landmarks';
import type { Painting } from './paint';
import { SITTER, SRC } from './plan';
import { joinThroat } from './throat';
import {
  ANCHORS, BODY, BODY_NECK, FAN, fillIndex, insidePx, LEFT_ARM, RIGHT_ARM, SKIN, TRAIN, type PX,
} from './traces';

/** source pixels erased round each traced contour (the carved forms match the contours exactly) */
export const ERASE_PAD = 4;

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export interface SitterIds {
  train: number;
  body: number;
  rightArm: number;
  leftArm: number;
  fan: number;
}

export interface Sitter {
  group: THREE.Group;
  body: Carved;
  leftArm: Carved;
  rightArm: Carved;
  /** world x/z footprint of the train on the floor */
  trainFoot: [number, number][];
  /** the measured landmarks as bound on her installed surfaces */
  landmarks: BoundLandmark[];
  /** releases what the sitter holds outside the scene graph (the shared portrait's assets) */
  dispose(): void;
}

/* half thickness toward / away from the painter, by image row (v), metres */
// the neck tapers inside the head above the jaw (v < 0.236), so no collar shows round it
const FRONT: ReadonlyArray<readonly [number, number]> = [
  [0.2, 0.026], [0.215, 0.034], [0.236, 0.05], [0.25, 0.053], [0.265, 0.07], [0.3, 0.1], [0.35, 0.12],
  [0.4, 0.1], [0.43, 0.085], [0.48, 0.12], [0.56, 0.15], [0.7, 0.17], [0.85, 0.19], [0.95, 0.2],
];
const BACK: ReadonlyArray<readonly [number, number]> = [
  [0.2, 0.026], [0.215, 0.034], [0.236, 0.052], [0.25, 0.057], [0.265, 0.08], [0.3, 0.1], [0.35, 0.1],
  [0.43, 0.09], [0.48, 0.14], [0.56, 0.2], [0.7, 0.27], [0.85, 0.31], [0.95, 0.33],
];
const ROUND: ReadonlyArray<readonly [number, number]> = [
  [0.2, 0.03], [0.236, 0.05], [0.245, 0.05], [0.27, 0.07], [0.43, 0.08], [0.6, 0.12], [0.95, 0.14],
];

/** half depth of her right arm by image row: upper arm, forearm, wrist */
const RIGHT_ARM_DEPTH: ReadonlyArray<readonly [number, number]> = [[0.3, 0.036], [0.42, 0.031], [0.48, 0.026], [0.515, 0.021]];

/** half depth of her left arm by image row: upper arm, forearm, wrist (the hand is fan-hand.ts) */
const LEFT_ARM_DEPTH: ReadonlyArray<readonly [number, number]> = [[0.3, 0.034], [0.42, 0.03], [0.5, 0.024], [0.53, 0.022], [0.555, 0.026], [0.6, 0.026]];

/** metres across the sitter's mid-plane from image u (0 on her spine) */
const across = (u: number): number => (u - 0.5) * 1.119 - SITTER.x;

/**
 * The satin's hanging folds, metres of depth: from the gathered hip down they open into long
 * troughs and ridges, deepest toward the hem and round the back where the train is drawn off.
 */
function skirtFolds(u: number, v: number): number {
  const A = 0.032 * smooth(0.5, 0.82, v);
  if (A <= 0) return 0;
  const x = across(u) + 0.035 * Math.sin(v * 7.5);
  return A * (0.55 * Math.sin(x * 57 + 0.8 + v * 4) + 0.3 * Math.sin(x * 97 + 2.1 - v * 6) + 0.15 * Math.sin(x * 151 + v * 11));
}

export async function buildSitter(a: AtelierContext, paint: Painting, ids: SitterIds): Promise<Sitter> {
  const group = a.group('madame-x:sitter');
  const D = SITTER.depth;
  const skin = fillIndex('skin');
  const velvet = fillIndex('velvet');
  const satin = fillIndex('satin');

  /* ----- body: throat and long neck, shoulders, bodice and skirt to the floor ----- */
  const body = carve(a, {
    name: 'madame-x:body',
    outline: BODY_NECK,
    cell: 5,
    mid: (u, v) => {
      // the skirt's right side flares back into the train
      const x = u * SRC.w;
      const y = v * SRC.h;
      return D + 0.28 * smooth(615, 662, x) * smooth(1270, 1420, y);
    },
    front: (u, v) => lin(v, FRONT) + 0.35 * skirtFolds(u, v),
    back: (u, v) => {
      // shoulder blades either side of the spine's groove, down the bare back to the bodice
      const x = across(u);
      const blades = smooth(0.26, 0.29, v) * (1 - smooth(0.36, 0.42, v));
      const spine = smooth(0.25, 0.27, v) * (1 - smooth(0.44, 0.48, v));
      const relief =
        blades * 0.015 * (Math.exp(-(((x - 0.072) / 0.045) ** 2)) + Math.exp(-(((x + 0.072) / 0.045) ** 2))) -
        spine * 0.011 * Math.exp(-((x / 0.016) ** 2));
      return lin(v, BACK) + relief + skirtFolds(u + 0.013, v);
    },
    round: (_u, v) => lin(v, ROUND),
    rowRound: 0.9,
    floorY: 0.004,
    fill: (u, v) => {
      const x = u * SRC.w;
      const y = v * SRC.h;
      if (insidePx(SKIN, x, y)) return skin;
      return y < 790 ? velvet : satin;
    },
  });
  const bodyMesh = addMesh(group, 'madame-x:body', body.geometry, paint.material(ids.body, { backNeck: -(D + 0.03), facing: [0.12, 0.3], inset: 2 }));

  /* ----- her head: the shared portrait renderer, or the sculpted head on the painted profile ----- */
  const frame = headFrame(a);
  const portrait = await loadPortraitHead(a, group);
  const sculpted = portrait ? null : await buildSculptedHead(a, paint, ids.body, group);
  const headObject: THREE.Object3D | null = portrait?.object ?? sculpted?.mesh ?? null;
  if (!portrait?.hasCrescent) buildCrescent(a, group, frame.facing);
  // the shared head on Sargent's nose ray, one neck from the clavicles into it (the torso's own neck
  // stub cut away) and the head's paint in the torso's skin light; the sculpted head keeps the stub
  const throat = portrait ? joinThroat(a, portrait.object, bodyMesh, skin, group) : null;

  /* ----- right arm: from the shoulder back and down to the wrist, and her hand on the tabletop ----- */
  const rightMid = (v: number): number => lin(v, [[0.27, D], [0.35, D + 0.01], [0.42, D + 0.04], [0.47, D + 0.08], [0.52, D + 0.13], [0.56, D + 0.17]]);
  const rightArm = carve(a, {
    name: 'madame-x:right-arm',
    outline: RIGHT_FOREARM,
    cell: 4,
    mid: (_u, v) => rightMid(v),
    // the arm slims from the shoulder to a wrist about four centimetres deep, where the hand begins
    front: (_u, v) => lin(v, RIGHT_ARM_DEPTH),
    back: (_u, v) => lin(v, RIGHT_ARM_DEPTH),
    round: (_u, v) => lin(v, RIGHT_ARM_DEPTH),
    floorY: 0.779,
    fill: () => skin,
  });
  addMesh(group, 'madame-x:right-arm', rightArm.geometry, paint.material(ids.rightArm, { facing: [0.12, 0.3], inset: 2 }));
  const hand = buildRightHand(a, paint, ids.rightArm, skin, rightMid, group);
  const seated = Object.entries(hand.seat).map(([k, v]) => `${k} ${(v * 1000).toFixed(1)}`).join(', ');
  console.info(`madame-x: right hand pads above the tabletop (mm): ${seated}`);

  /* ----- left arm: hanging forward of the hip to the wrist; the hand (fan-hand.ts) holds the fan and satin ----- */
  const leftMid = (v: number): number => lin(v, [[0.27, D], [0.35, D - 0.02], [0.42, D - 0.06], [0.5, D - 0.12], [0.56, D - 0.17], [0.6, D - 0.18]]);
  const leftArm = carve(a, {
    name: 'madame-x:left-arm',
    outline: LEFT_FOREARM,
    cell: 4,
    mid: (_u, v) => leftMid(v),
    // slimmer down the forearm to the wrist, where the modelled hand's loft runs on inside it
    front: (_u, v) => lin(v, LEFT_ARM_DEPTH),
    back: (_u, v) => lin(v, LEFT_ARM_DEPTH),
    round: (_u, v) => lin(v, LEFT_ARM_DEPTH),
    fill: () => skin,
  });
  addMesh(group, 'madame-x:left-arm', leftArm.geometry, paint.material(ids.leftArm, { facing: [0.12, 0.3], inset: 2 }));

  /* ----- her left hand closed on the fan and a gather of the satin ----- */
  // the painted thumb tip left of the traced arm and the fist's edge inside the traced fan are the
  // hand's own (stamped over the gown and the fan)
  paint.stamp(ids.leftArm, THUMB_TIP);
  paint.stamp(ids.leftArm, FIST_EDGE);
  const leftHand = buildFanHand(a, paint, { leftArm: ids.leftArm, fan: ids.fan, body: ids.body }, { skin, velvet, satin }, leftMid, body.front, group);

  /* ----- train: a draped heightfield on the floor, its visible edge traced, continued under the skirt ----- */
  const trainFoot = trainFootprint(a);
  addMesh(group, 'madame-x:train', trainGeometry(trainFoot), paint.material(ids.train, { fill: satin }));

  /* ----- the jewelled straps: from the painted strap over each shoulder and down the bare back ----- */
  const jewelMat = a.material('#e2d8bd');
  jewelMat.metalness = 0.45;
  jewelMat.roughness = 0.3;
  jewelMat.emissive = new THREE.Color('#2a261d');
  const jewel = new THREE.IcosahedronGeometry(1, 0);
  const chain = (from: PX, x1: number, name: string): void => {
    // from the shoulder's rim to the bodice's low back line (the back neckline of paint.ts)
    const pts: THREE.Vector3[] = [];
    for (let y = from[1]; y < from[1] + 240; y += 3) {
      const x = from[0] + ((x1 - from[0]) * (y - from[1])) / 120;
      const p = body.back(x, y);
      pts.push(p);
      if (p.y < 1.31 - 0.07 * Math.exp(-(((p.x - 0.03) / 0.07) ** 2)) - 0.004) break;
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const count = Math.max(8, Math.round(curve.getLength() / 0.0062));
    const axis = new THREE.Vector3();
    for (let i = 0; i <= count; i++) {
      const p = curve.getPointAt(i / count);
      // lift each stone off the skin, away from her body's axis
      const out = axis.set(p.x - SITTER.x, 0, p.z + D).normalize();
      const m = new THREE.Mesh(jewel, jewelMat);
      m.name = name;
      m.position.copy(p).addScaledVector(out, 0.0022);
      m.scale.setScalar(i % 2 ? 0.0026 : 0.0037);
      m.rotation.set(i * 0.7, i * 1.3, 0);
      group.add(m);
    }
  };
  chain([500, 437], 494, 'madame-x:strap-left');
  chain([306, 448], 302, 'madame-x:strap-right');
  // and over the front of each shoulder down to the bodice, on the painted line of stones
  const backFirst = (from: PX): THREE.Vector3 => {
    const p = body.back(from[0], from[1]).clone();
    return p.addScaledVector(new THREE.Vector3(p.x - SITTER.x, 0, p.z + D).normalize(), 0.0022);
  };
  const straps = buildFrontStraps(a, paint, ids.body, bodyMesh, [backFirst([500, 437]), backFirst([306, 448])], group);

  /* ----- landmarks on the actual surfaces the painter saw ----- */
  // each on the surface actually installed through its measured pixel (the head that is in place,
  // shared or sculpted; the front strap's stones; the hand; the hem)
  const landmarks = [
    headObject ? bindLandmark(a, 'profile', ANCHORS.profile, [headObject], group) : null,
    // the measured jewel is a stone of the strap over her left shoulder, standing off the skin
    bindLandmark(a, 'strap', ANCHORS.strap, [straps.left], group),
    // the measured hand pixel lies on the back of the modelled hand, at the ring finger's knuckle
    bindLandmark(a, 'hand', ANCHORS.hand, leftHand.skin, group),
    bindLandmark(a, 'hem', ANCHORS.hem, [bodyMesh], group),
  ];

  /* ----- seen-by-the-painter and erased from the plate ----- */
  for (const o of [BODY, RIGHT_ARM, LEFT_ARM, THUMB_TIP, FAN, TRAIN]) a.erase(o.map(([x, y]) => [x / SRC.w, y / SRC.h]), ERASE_PAD);

  let released = false;
  const dispose = (): void => {
    if (released) return;
    released = true;
    throat?.dispose();
    portrait?.dispose();
    sculpted?.dispose();
  };
  return { group, body, leftArm, rightArm, trainFoot, landmarks: landmarks.filter((l): l is BoundLandmark => !!l), dispose };
}

function addMesh(group: THREE.Group, name: string, g: THREE.BufferGeometry, m: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

/** The train's floor outline: the traced visible edge laid on the floor, closed behind the skirt. */
function trainFootprint(a: AtelierContext): [number, number][] {
  const onFloor = ([x, y]: PX): [number, number] => {
    const p = a.pixel(x / SRC.w, y / SRC.h, depthAtHeight(a, x, y, 0));
    return [p.x, p.z];
  };
  // visible: far edge, tip, near edge (the last three traced points run up the skirt's side)
  const seen = TRAIN.slice(0, 11).map(onFloor);
  // hidden behind the skirt: the train gathers from the back of the hem
  const hidden: [number, number][] = [[0.24, -4.6], [0.08, -4.58], [-0.02, -4.72], [0.06, -4.98], [0.2, -5.18]];
  return [...seen, ...hidden];
}

function trainGeometry(foot: [number, number][]): THREE.BufferGeometry {
  const inPoly = (x: number, z: number): boolean => {
    let c = false;
    for (let i = 0, j = foot.length - 1; i < foot.length; j = i++) {
      const [xi, zi] = foot[i];
      const [xj, zj] = foot[j];
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
    }
    return c;
  };
  const edge = (x: number, z: number): number => {
    let best = Infinity;
    for (let i = 0, j = foot.length - 1; i < foot.length; j = i++) {
      const [ax, az] = foot[j];
      const [bx, bz] = foot[i];
      const dx = bx - ax;
      const dz = bz - az;
      const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
      best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
    }
    return best;
  };
  const step = 0.025;
  const xs: number[] = [];
  const zs: number[] = [];
  for (let i = 0; i < foot.length; i++) {
    const [ax, az] = foot[i];
    const [bx, bz] = foot[(i + 1) % foot.length];
    const k = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let j = 0; j < k; j++) {
      xs.push(ax + ((bx - ax) * j) / k);
      zs.push(az + ((bz - az) * j) / k);
    }
  }
  const nb = xs.length;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of foot) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  let row = 0;
  for (let z = minZ + step / 2; z < maxZ; z += step * 0.866, row++) {
    for (let x = minX + (row % 2 ? step / 2 : 0); x < maxX; x += step) {
      if (inPoly(x, z) && edge(x, z) > step * 0.45) {
        xs.push(x);
        zs.push(z);
      }
    }
  }
  const tris = delaunay(xs, zs).filter((t) => inPoly((xs[t[0]] + xs[t[1]] + xs[t[2]]) / 3, (zs[t[0]] + zs[t[1]] + zs[t[2]]) / 3));
  const pos = new Float32Array(xs.length * 3);
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const z = zs[i];
    const d = i < nb ? 0 : edge(x, z);
    // long folds running out along the train, a heap where it leaves the skirt
    const along = Math.atan2(z + 4.7, x - 0.05);
    const folds = 0.72 + 0.28 * Math.sin(along * 9 + Math.hypot(x - 0.05, z + 4.7) * 6);
    const heap = 0.11 * Math.exp(-((x - 0.1) ** 2 + (z + 4.72) ** 2) / 0.03);
    const h = smooth(0, 0.26, d) * (0.05 * folds + heap) + 0.002;
    pos.set([x, h, z], i * 3);
  }
  const idx: number[] = [];
  for (const [i0, i1, i2] of tris) {
    // upward-facing triangles
    const ax = xs[i1] - xs[i0];
    const az = zs[i1] - zs[i0];
    const bx = xs[i2] - xs[i0];
    const bz = zs[i2] - zs[i0];
    if (ax * bz - az * bx > 0) idx.push(i0, i2, i1);
    else idx.push(i0, i1, i2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

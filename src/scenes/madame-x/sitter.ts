import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { delaunay } from '../../atelier/relief';
import { carve, depthAtHeight, lin, type Carved } from './carve';
import type { Painting } from './paint';
import { SITTER, SRC } from './plan';
import {
  ANCHORS, BODY, FAN, fillIndex, HAIR, insidePx, LEFT_ARM, RIGHT_ARM, SKIN, TRAIN, type PX,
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
}

/* half thickness toward / away from the painter, by image row (v), metres */
const FRONT: ReadonlyArray<readonly [number, number]> = [
  [0.115, 0.05], [0.14, 0.075], [0.2, 0.08], [0.23, 0.07], [0.245, 0.05], [0.265, 0.07], [0.3, 0.1], [0.35, 0.12],
  [0.4, 0.1], [0.43, 0.085], [0.48, 0.12], [0.56, 0.15], [0.7, 0.17], [0.85, 0.19], [0.95, 0.2],
];
const BACK: ReadonlyArray<readonly [number, number]> = [
  [0.115, 0.05], [0.14, 0.075], [0.2, 0.08], [0.23, 0.07], [0.245, 0.055], [0.265, 0.08], [0.3, 0.1], [0.35, 0.1],
  [0.43, 0.09], [0.48, 0.14], [0.56, 0.2], [0.7, 0.27], [0.85, 0.31], [0.95, 0.33],
];
const ROUND: ReadonlyArray<readonly [number, number]> = [
  [0.115, 0.06], [0.235, 0.07], [0.245, 0.035], [0.27, 0.07], [0.43, 0.08], [0.6, 0.12], [0.95, 0.14],
];

/** head: an ellipse in the image thins the forehead, chin, nose and the top of the chignon */
function headFactor(u: number, v: number): number {
  if (v > 0.245) return 1;
  const x = u * SRC.w;
  const y = v * SRC.h;
  const e = Math.sqrt(Math.max(0.25, 1 - ((x - 400) / 115) ** 2 - ((y - 290) / 110) ** 2));
  return 1 + (e - 1) * (1 - smooth(0.232, 0.245, v));
}

export function buildSitter(a: AtelierContext, paint: Painting, ids: SitterIds): Sitter {
  const group = a.group('madame-x:sitter');
  const D = SITTER.depth;
  const skin = fillIndex('skin');
  const hair = fillIndex('hair');
  const velvet = fillIndex('velvet');
  const satin = fillIndex('satin');

  /* ----- body: chignon, profile, throat, shoulders, bodice, skirt to the floor ----- */
  const body = carve(a, {
    name: 'madame-x:body',
    outline: BODY,
    cell: 5,
    mid: (u, v) => {
      // the skirt's right side flares back into the train
      const x = u * SRC.w;
      const y = v * SRC.h;
      return D + 0.28 * smooth(615, 662, x) * smooth(1270, 1420, y);
    },
    front: (u, v) => lin(v, FRONT) * headFactor(u, v),
    back: (u, v) => {
      // shoulder blades either side of the spine's groove, down the bare back to the bodice
      const x = (u - 0.5) * 1.119 - SITTER.x;
      const blades = smooth(0.26, 0.29, v) * (1 - smooth(0.36, 0.42, v));
      const relief = blades * (0.014 * (Math.exp(-(((x - 0.07) / 0.045) ** 2)) + Math.exp(-(((x + 0.07) / 0.045) ** 2))) - 0.012 * Math.exp(-((x / 0.018) ** 2)));
      return lin(v, BACK) * headFactor(u, v) + relief;
    },
    round: (_u, v) => lin(v, ROUND),
    floorY: 0.004,
    fill: (u, v) => {
      const x = u * SRC.w;
      const y = v * SRC.h;
      if (insidePx(HAIR, x, y)) return hair;
      if (insidePx(SKIN, x, y)) return skin;
      return y < 790 ? velvet : satin;
    },
  });
  addMesh(group, 'madame-x:body', body.geometry, paint.material(ids.body, { folds: 1.02, shade: [0.5, 0.55, 1.02], tint: '#e6d6cc', backNeck: -(D + 0.03) }));

  /* ----- right arm: from the shoulder back and down to the hand on the tabletop ----- */
  const rightArm = carve(a, {
    name: 'madame-x:right-arm',
    outline: RIGHT_ARM,
    cell: 4,
    mid: (_u, v) => lin(v, [[0.27, D], [0.35, D + 0.01], [0.42, D + 0.04], [0.47, D + 0.08], [0.52, D + 0.13], [0.56, D + 0.17]]),
    front: () => 0.036,
    back: () => 0.036,
    round: () => 0.036,
    floorY: 0.779,
    fill: () => skin,
  });
  addMesh(group, 'madame-x:right-arm', rightArm.geometry, paint.material(ids.rightArm, { shade: [0.5, 0.55, 1.02], tint: '#dcc6b8' }));

  /* ----- left arm: hanging forward of the hip to the hand gathering the satin ----- */
  const leftArm = carve(a, {
    name: 'madame-x:left-arm',
    outline: LEFT_ARM,
    cell: 4,
    mid: (_u, v) => lin(v, [[0.27, D], [0.35, D - 0.02], [0.42, D - 0.06], [0.5, D - 0.12], [0.56, D - 0.17], [0.6, D - 0.18]]),
    front: () => 0.034,
    back: () => 0.034,
    round: () => 0.034,
    fill: () => skin,
  });
  addMesh(group, 'madame-x:left-arm', leftArm.geometry, paint.material(ids.leftArm, { shade: [0.5, 0.55, 1.02], tint: '#dcc6b8' }));

  /* ----- closed fan ----- */
  const fan = carve(a, {
    name: 'madame-x:fan',
    outline: FAN,
    cell: 3,
    mid: () => D - 0.21,
    front: () => 0.01,
    back: () => 0.012,
    round: () => 0.012,
    fill: () => velvet,
  });
  addMesh(group, 'madame-x:fan', fan.geometry, paint.material(ids.fan));

  /* ----- train: a draped heightfield on the floor, its visible edge traced, continued under the skirt ----- */
  const trainFoot = trainFootprint(a);
  addMesh(group, 'madame-x:train', trainGeometry(trainFoot), paint.material(ids.train, { fill: satin, folds: 0.4, shade: [0.5, 0.55, 1.02] }));

  /* ----- seen only from behind and the sides: chignon coils, her left ear, strap chains ----- */
  const hairMat = paint.material(0, { fill: hair, shade: [0.62, 0.6, 1.1] });
  const skinMat = paint.material(0, { fill: skin, shade: [0.5, 0.55, 1.02], tint: '#dcc6b8' });
  const sphere = new THREE.SphereGeometry(1, 24, 16);
  const coil = (x: number, y: number, r: [number, number, number], sink: number, tilt: number): void => {
    const p = body.back(x, y);
    const dir = p.clone().sub(a.eye).normalize();
    const m = new THREE.Mesh(sphere, hairMat);
    m.name = 'madame-x:chignon-coil';
    m.position.copy(p).addScaledVector(dir, -sink);
    m.scale.set(...r);
    m.rotation.set(0.2, 0.3, tilt);
    m.castShadow = true;
    group.add(m);
  };
  // the swept-up knot behind the crown and the twists above the nape
  coil(372, 228, [0.026, 0.022, 0.04], 0.012, 0.5);
  coil(346, 252, [0.024, 0.03, 0.045], 0.014, -0.3);
  coil(338, 290, [0.022, 0.03, 0.042], 0.016, 0.2);
  coil(352, 326, [0.02, 0.022, 0.036], 0.014, -0.6);
  coil(395, 222, [0.022, 0.016, 0.03], 0.012, 0.9);
  // her left ear, on the far side of the head
  {
    const p = body.back(407, 312);
    const dir = p.clone().sub(a.eye).normalize();
    const ear = new THREE.Mesh(sphere, skinMat);
    ear.name = 'madame-x:left-ear';
    ear.position.copy(p).addScaledVector(dir, -0.002);
    ear.scale.set(0.012, 0.026, 0.01);
    ear.rotation.z = 0.25;
    group.add(ear);
  }
  // the far side of her face: brow, eye and lips where the painted ones sit on the near side
  const feature = (x: number, y: number, r: [number, number, number], color: string, name: string, rz = 0): void => {
    const p = body.back(x, y);
    const dir = p.clone().sub(a.eye).normalize();
    const m = a.ellipsoid(name, [0, 0, 0], r, color, group);
    m.position.copy(p).addScaledVector(dir, -0.0015);
    m.rotation.z = rz;
  };
  feature(468, 288, [0.012, 0.0022, 0.004], '#2a1c16', 'madame-x:far-brow', -0.15);
  feature(470, 299, [0.006, 0.0028, 0.004], '#3a2a25', 'madame-x:far-eye');
  feature(483, 349, [0.0055, 0.0045, 0.004], '#a8574d', 'madame-x:far-lips');
  // jewelled straps continue over each shoulder and down the bare back
  const beadMat = a.material('#d6cbad');
  beadMat.metalness = 0.35;
  beadMat.roughness = 0.45;
  const bead = new THREE.SphereGeometry(1, 10, 8);
  const chain = (from: PX, to: PX, count: number): void => {
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const p = body.back(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
      const dir = p.clone().sub(a.eye).normalize();
      const m = new THREE.Mesh(bead, beadMat);
      m.name = 'madame-x:strap-bead';
      m.position.copy(p).addScaledVector(dir, 0.003);
      m.scale.setScalar(i % 3 === 1 ? 0.0055 : 0.0042);
      group.add(m);
    }
  };
  chain([502, 446], [494, 566], 26);
  chain([304, 452], [300, 566], 24);

  /* ----- landmarks on the actual surfaces the painter saw ----- */
  a.mark('profile', group, body.front(...ANCHORS.profile));
  a.mark('strap', group, body.front(...ANCHORS.strap));
  a.mark('hand', group, leftArm.front(...ANCHORS.hand));
  a.mark('hem', group, body.front(...ANCHORS.hem));

  /* ----- seen-by-the-painter and erased from the plate ----- */
  for (const o of [BODY, RIGHT_ARM, LEFT_ARM, FAN, TRAIN]) a.erase(o.map(([x, y]) => [x / SRC.w, y / SRC.h]), ERASE_PAD);

  return { group, body, leftArm, rightArm, trainFoot };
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

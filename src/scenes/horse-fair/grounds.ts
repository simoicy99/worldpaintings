import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { clamp01, seeded, smooth, type V3 } from './sculpt';

/**
 * The sale ground around the painter: the avenue (flat dust, along ±X), the
 * spectators' bank on the right reached by timber steps, the grass verge with
 * its fence on the left, and the rutted carriage lane running away behind
 * between a paddock rail and a hay cart.
 */

export const BANK = {
  top: 1.3,
  /** foot and crest of the slope (x) */
  foot: 6.4,
  crest: 8.0,
  /** walkable crest strip, ending at the rail */
  walk0: 8.05,
  walk1: 9.2,
  rail: 9.45,
  /** bank runs from here back past the painter (z) */
  z0: -8.6,
  z1: 8.6,
  steps: { z: -3.0, half: 0.62, x0: 5.95, x1: 8.35 },
};

/** grass verge on the near side of the avenue, left of the lane (x < edgeX, z > edgeZ), fenced at z = fence */
export const VERGE = { top: 0.42, edgeX: -2.8, edgeZ: 2.0, fence: 4.7 };
/** paddock and tie rail along the lane, bank side */
export const PADDOCK = { x: 5.2, z0: 4.2, z1: 19.5 };

export function height(x: number, z: number): number {
  const bz = smooth(-12, -9, z) * (1 - smooth(11, 14, z));
  const bank = BANK.top * smooth(BANK.foot, BANK.crest, x) * bz;
  const S = BANK.steps;
  const ramp = BANK.top * clamp01((x - S.x0) / (S.x1 - S.x0));
  const k = 1 - smooth(S.half + 0.05, S.half + 0.4, Math.abs(z - S.z));
  let h = bank + (ramp - bank) * k * (x < S.x1 + 0.4 ? 1 : 0);
  // grass verge on the near side of the avenue, left of the lane
  h += VERGE.top * smooth(VERGE.edgeX + 0.4, VERGE.edgeX - 0.5, x) * smooth(VERGE.edgeZ - 0.4, VERGE.edgeZ + 0.5, z);
  // the lane behind dips into two ruts
  if (z > 1.5) {
    const lane = smooth(1.5, 3.5, z);
    const rut = Math.exp(-(((x - 0.75) / 0.18) ** 2)) + Math.exp(-(((x + 0.75) / 0.18) ** 2));
    h -= 0.06 * rut * lane;
  }
  return h;
}

export function bounded(x: number, z: number): boolean {
  const S = BANK.steps;
  if (x > S.x0 - 0.1 && z > -11.5 && z < 13) {
    if (Math.abs(z - S.z) < S.half - 0.12 && x < S.x1 + 0.1) return true;
    if (x >= BANK.walk0 && x <= BANK.walk1 && z > BANK.z0 && z < BANK.z1) return true;
    return false;
  }
  if (x < VERGE.edgeX + 0.2 && z > VERGE.fence - 0.3) return false;
  if (x > PADDOCK.x - 0.3 && z > PADDOCK.z0 - 0.2) return false;
  return true;
}

const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

/** Timber post-and-rail run between two points, posts every `gap` metres. */
export function rail(a: AtelierContext, name: string, p0: [number, number], p1: [number, number], gap: number, heights: number[], seed: number, parent: THREE.Object3D): void {
  const r = seeded(seed);
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const n = Math.max(1, Math.round(len / gap));
  const tops: THREE.Vector3[] = [];
  const posts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = p0[0] + (p1[0] - p0[0]) * t;
    const z = p0[1] + (p1[1] - p0[1]) * t;
    const y = a.ground(x, z);
    const lean = (r() - 0.5) * 0.08;
    const top = new THREE.Vector3(x + lean, y + Math.max(...heights) + 0.12 + r() * 0.06, z + (r() - 0.5) * 0.05);
    a.limb(`${name}:post`, [x, y - 0.1, z], arr(top), 0.075, 0.06, r() > 0.5 ? '#4a3b2b' : '#3e3125', parent);
    posts.push(new THREE.Vector3(x, y, z));
    tops.push(top);
  }
  for (const hgt of heights) {
    for (let i = 0; i < n; i++) {
      const a0 = posts[i].clone().setY(posts[i].y + hgt + (r() - 0.5) * 0.04);
      const a1 = posts[i + 1].clone().setY(posts[i + 1].y + hgt + (r() - 0.5) * 0.04);
      a.limb(`${name}:rail`, arr(a0), arr(a1), 0.05, 0.045, r() > 0.5 ? '#5a4836' : '#4f4030', parent);
    }
  }
}

/** Plane tree with its mottled bark: pale plates flaking from the olive trunk. */
export function planeTree(a: AtelierContext, name: string, x: number, z: number, h: number, leaf: string): THREE.Group {
  const t = a.tree(name, x, z, h, leaf, 'broadleaf');
  const tr = (t.userData.trunkRadius as number) ?? 0.4;
  const r = seeded(Math.round(x * 131 + z * 17 + h));
  const y0 = a.ground(x, z);
  for (let i = 0; i < 16; i++) {
    const ang = r() * Math.PI * 2;
    const y = 0.4 + r() * Math.min(3.6, h * 0.24);
    const rr = tr * (0.86 - 0.05 * (y / 4));
    const tone = ['#a9a385', '#b8b295', '#7d7a60', '#969073'][Math.floor(r() * 4)];
    const m = a.ellipsoid(`${name}:bark-plate`, [x + Math.cos(ang) * rr, y0 + y, z + Math.sin(ang) * rr], [0.08 + r() * 0.08, 0.12 + r() * 0.14, 0.018], tone);
    m.rotation.y = -ang + Math.PI / 2;
  }
  // root flare
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + r();
    a.limb(`${name}:root`, [x, y0 + 0.5, z], [x + Math.cos(ang) * tr * 2.4, y0 - 0.05, z + Math.sin(ang) * tr * 2.4], tr * 0.55, tr * 0.15, '#6d6650');
  }
  return t;
}

/** Spoked cart wheel standing in a vertical plane across `axis`. */
function wheel(a: AtelierContext, parent: THREE.Object3D, c: V3, R: number, axisZ: boolean): void {
  const g = new THREE.Group();
  g.name = 'cart:wheel';
  g.position.set(...c);
  if (!axisZ) g.rotation.y = Math.PI / 2;
  parent.add(g);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 0.035, 0.04, 7, 28), a.material('#3b3026'));
  rim.name = 'cart:felloe';
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(rim);
  a.limb('cart:hub', [0, 0, -0.12], [0, 0, 0.12], 0.08, 0.07, '#2c241c', g);
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2;
    a.limb('cart:spoke', [0, 0, 0], [Math.cos(t) * (R - 0.05), Math.sin(t) * (R - 0.05), 0], 0.025, 0.018, '#4a3c2e', g);
  }
}

/** Two-wheeled hay cart, tipped forward on its shafts, with a loose load of hay. */
export function hayCart(a: AtelierContext, x: number, z: number, heading: number): THREE.Group {
  const g = a.group('hay-cart');
  g.position.set(x, a.ground(x, z), z);
  g.rotation.y = heading;
  const R = 0.72;
  const tilt = new THREE.Group();
  tilt.name = 'hay-cart:bed';
  tilt.position.set(0, R, 0);
  tilt.rotation.z = -0.12;
  g.add(tilt);
  // bed: longitudinal planks, side boards with stakes
  for (let i = -3; i <= 3; i++) a.box('cart:floorboard', [0, 0.05, i * 0.17], [2.6, 0.05, 0.16], i % 2 ? '#5b4a37' : '#665340', tilt);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) a.box('cart:sideboard', [0, 0.22 + k * 0.24, s * 0.62], [2.6, 0.16, 0.05], '#57473a', tilt);
    for (let k = -2; k <= 2; k++) a.limb('cart:stake', [k * 0.6, 0.05, s * 0.64], [k * 0.6, 0.72, s * 0.66], 0.035, 0.03, '#4b3c2f', tilt);
    // shafts run forward past the front of the bed and rest on the ground
    a.limb('cart:shaft', [-0.8, -0.02, s * 0.5], [2.9, -0.55, s * 0.42], 0.05, 0.04, '#5a4836', tilt);
  }
  a.box('cart:tailboard', [-1.3, 0.3, 0], [0.05, 0.42, 1.24], '#4e3f31', tilt);
  a.limb('cart:axle', [0.1, -0.05, -0.85], [0.1, -0.05, 0.85], 0.05, 0.05, '#2d251d', tilt);
  // hay load: overlapping lumps of straw
  const r = seeded(77);
  for (let i = 0; i < 26; i++) {
    a.ellipsoid('cart:hay', [-1.1 + r() * 2.2, 0.55 + r() * 0.45, -0.45 + r() * 0.9], [0.3 + r() * 0.25, 0.22 + r() * 0.12, 0.25 + r() * 0.18], r() > 0.5 ? '#9c8550' : '#8a7444', tilt);
  }
  wheel(a, g, [0.1, R, 0.9], R, true);
  wheel(a, g, [0.1, R, -0.9], R, true);
  // fallen hay heap beside it
  for (let i = 0; i < 9; i++) a.ellipsoid('cart:heap', [-0.6 + r() * 1.4, 0.06, -1.5 - r() * 0.8], [0.3 + r() * 0.2, 0.14 + r() * 0.08, 0.26], r() > 0.5 ? '#8f7b4a' : '#7d6a40', g);
  // loose straws over load and heap
  for (let i = 0; i < 40; i++) {
    const sx = -1.2 + r() * 2.4;
    const sz = -0.6 + r() * 1.2;
    const sy = 0.75 + r() * 0.4;
    a.limb('cart:straw', [sx, sy, sz], [sx + (r() - 0.5) * 0.5, sy + (r() - 0.3) * 0.25, sz + (r() - 0.5) * 0.5], 0.008, 0.004, '#b8a066', tilt);
  }
  return g;
}

/** Instanced grass tufts on the bank and verge. */
export function tufts(a: AtelierContext, where: Array<[number, number, number, number]>, count: number, color: string): void {
  // a tuft: seven thin blades splaying from one root
  const blades: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 7; b++) {
    const bl = new THREE.ConeGeometry(0.011, 0.2 + (b % 3) * 0.05, 3);
    bl.translate(0, 0.1, 0);
    bl.rotateZ(0.35 * Math.cos(b * 2.4));
    bl.rotateX(0.35 * Math.sin(b * 2.4));
    bl.translate(0.03 * Math.cos(b * 2.4), 0, 0.03 * Math.sin(b * 2.4));
    blades.push(bl.toNonIndexed());
  }
  const geo = mergeSimple(blades);
  const mat = a.material(color);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'grass-tufts';
  mesh.receiveShadow = true;
  const r = seeded(4242);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const [x0, z0, x1, z1] = where[i % where.length];
    const x = x0 + r() * (x1 - x0);
    const z = z0 + r() * (z1 - z0);
    q.setFromEuler(new THREE.Euler((r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5));
    const k = 0.7 + r() * 0.8;
    s.set(k, k * (0.6 + r() * 0.7), k);
    m.compose(new THREE.Vector3(x, a.ground(x, z) - 0.02, z), q, s);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.set(color).multiplyScalar(0.75 + r() * 0.5));
  }
  a.scene.add(mesh);
}

/** Concatenates non-indexed geometries with position and normal only. */
function mergeSimple(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g of list) {
    g.computeVertexNormals();
    pos.push(...(g.getAttribute('position').array as Float32Array));
    nor.push(...(g.getAttribute('normal').array as Float32Array));
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

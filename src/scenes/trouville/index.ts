import * as THREE from 'three';
import { makeAtelier, type AtelierContext, type AtelierSpec } from '../../atelier';
import { buildHorseBody, HORSE_DEPTH } from './horse';
import { buildShore } from './shore';
import * as T from './traces';

/**
 * Eugène Boudin, On the Beach at Trouville (1863).
 *
 * Sea ahead (-Z), strand left/right (±X), dunes behind (+Z). The camera is
 * solved from the painting: sea horizon at v = 0.707, 31° vertical field, a
 * seated painter's eye at 1.08 m. Depths below come from where each object's
 * feet meet the sand in the source.
 */

type V3 = [number, number, number];
type Ring = [number, number][];

const DEG = Math.PI / 180;
const FOV = 31;
const HORIZON = 0.707;
const PITCH = Math.atan((2 * HORIZON - 1) * Math.tan((FOV * DEG) / 2)) / DEG;

/* ------------------------------------------------------------------ terrain */

const DUNE_TOP = 1.9;
const STAIR_X = 3;
const STAIR_Z0 = 8.2;
const STAIR_Z1 = 12.8;
const DECK_Z1 = 15.5;
const DECK_HALF = 2.5;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function height(x: number, z: number): number {
  if (z < 5.5) return 0;
  // sand bank with a wandering foot and a gently rolling crest
  const w = z + 0.7 * Math.sin(x * 0.31) + 0.35 * Math.sin(x * 0.83 + 1.3);
  const dune = DUNE_TOP * smooth(8, 13, w) + 0.3 * Math.sin(x * 0.42 + 0.6) * smooth(12.5, 17, z);
  // the stair runs up a straight ramp, the landing is level
  const ramp = DUNE_TOP * clamp01((z - STAIR_Z0) / (STAIR_Z1 - STAIR_Z0));
  const reach = 0.9 + 1.8 * smooth(12.2, 12.9, z);
  const k = (1 - smooth(reach, reach + 1.2, Math.abs(x - STAIR_X))) * (1 - smooth(DECK_Z1 + 0.4, DECK_Z1 + 2.2, z));
  return dune + (ramp - dune) * k;
}

function bounded(x: number, z: number): boolean {
  // the Channel: wading stops a little past the bathing machine
  if (z < -(26.5 - 0.4 * x)) return false;
  if (z > 7.7) {
    const dx = Math.abs(x - STAIR_X);
    if (z <= STAIR_Z1 - 0.1) return dx < 0.62;
    return dx < DECK_HALF - 0.3 && z < DECK_Z1 - 0.25;
  }
  return true;
}

/* ------------------------------------------------------------------ helpers */

const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

/** Seeded generator so the grasses and plank tones are the same on every visit. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Registers a traced outline with the kit (so the object is cleaned out of the
 * distant paint and ranked for occlusion) and returns its painter-projected
 * material for hand-built geometry. The kit's own thin slab is hidden.
 */
function paintOf(a: AtelierContext, name: string, outline: Ring, depth: number, color: string): THREE.Material {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  const found: THREE.Material[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat) found.push(mat);
  });
  return found[0] ?? a.material(color);
}

function paintedMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, at?: V3): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.paint = true;
  if (at) m.position.set(...at);
  parent.add(m);
  return m;
}

/** Faces turned toward the painter carry the original; the rest stay lit side paint. */
function paintToward(root: THREE.Object3D, eye: THREE.Vector3): void {
  root.updateWorldMatrix(true, true);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.userData.paint) return;
    const pos = m.geometry.getAttribute('position');
    const nor = m.geometry.getAttribute('normal');
    if (!pos || !nor) return;
    const flags = new Float32Array(pos.count);
    nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm);
      flags[i] = n.dot(p.subVectors(eye, p)) > 0 ? 1 : 0;
    }
    m.geometry.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
  });
}

/** Flat triangle visible from both sides, each side with its own normal. */
function triangle(p0: V3, p1: V3, p2: V3): THREE.BufferGeometry {
  const a = new THREE.Vector3(...p0);
  const b = new THREE.Vector3(...p1);
  const c = new THREE.Vector3(...p2);
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p0, ...p1, ...p2, ...p0, ...p2, ...p1], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z, -n.x, -n.y, -n.z, -n.x, -n.y, -n.z, -n.x, -n.y, -n.z], 3));
  return g;
}

/** Point on the painter's ray at `depth`, dropped onto the sand. */
function onSand(a: AtelierContext, u: number, v: number, depth: number, lift = 0): THREE.Vector3 {
  const p = a.pixel(u, v, depth);
  p.y = a.ground(p.x, p.z) + lift;
  return p;
}

/**
 * Merges the plain modelled parts under each top-level group into one mesh per
 * material, so several hundred limbs and boards cost a few dozen draw calls.
 * Relief volumes, painted faces, instanced grass and landmarks are left alone.
 */
function bake(root: THREE.Object3D): void {
  root.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4();
  const rel = new THREE.Matrix4();
  for (const top of [...root.children]) {
    if ((top as THREE.Mesh).isMesh || top.children.length === 0) continue;
    const byMat = new Map<THREE.Material, THREE.Mesh[]>();
    top.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || !m.visible) return;
      if (Array.isArray(m.material) || m.userData.paint || m.geometry.getAttribute('aPaint')) return;
      if (!m.geometry.getAttribute('normal') || m.children.length) return;
      const list = byMat.get(m.material) ?? [];
      list.push(m);
      byMat.set(m.material, list);
    });
    inv.copy(top.matrixWorld).invert();
    for (const [mat, meshes] of byMat) {
      if (meshes.length < 2) continue;
      const pos: number[] = [];
      const nor: number[] = [];
      for (const m of meshes) {
        rel.multiplyMatrices(inv, m.matrixWorld);
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        g.applyMatrix4(rel);
        const gp = g.getAttribute('position');
        const gn = g.getAttribute('normal');
        for (let i = 0; i < gp.count; i++) {
          pos.push(gp.getX(i), gp.getY(i), gp.getZ(i));
          nor.push(gn.getX(i), gn.getY(i), gn.getZ(i));
        }
        g.dispose();
        m.removeFromParent();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      merged.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${top.name}:modelled`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      top.add(mesh);
    }
  }
}

const mid = (ring: Ring, i: number, j: number): [number, number] => [(ring[i][0] + ring[j][0]) / 2, (ring[i][1] + ring[j][1]) / 2];

/* ------------------------------------------------------------------ bathing machines */

const CABIN = { L: 2.2, W: 1.6, FLOOR: 0.62, WALL: 1.72, ROOF: 0.83 };

let wheelRim: THREE.TorusGeometry | null = null;

function wheel(a: AtelierContext, parent: THREE.Object3D, x: number, z: number, rimMat: THREE.Material): void {
  const R = 0.3;
  const g = new THREE.Group();
  g.name = 'wheel';
  g.position.set(x, R, z);
  parent.add(g);
  wheelRim ??= new THREE.TorusGeometry(R - 0.04, 0.042, 7, 22);
  const rim = new THREE.Mesh(wheelRim, rimMat);
  rim.name = 'wheel:felloe';
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(rim);
  a.limb('wheel:hub', [0, 0, -0.07], [0, 0, 0.07], 0.06, 0.05, '#2a211a', g);
  for (let i = 0; i < 10; i++) {
    const t = (i / 10) * Math.PI * 2 + 0.2;
    a.limb('wheel:spoke', [0, 0, 0], [Math.cos(t) * (R - 0.04), Math.sin(t) * (R - 0.04), 0], 0.026, 0.02, i % 2 ? '#33281e' : '#2a2019', g);
  }
}

/**
 * A hollow bathing machine in its own frame: x along the body from the shore
 * end (0) to the sea door (L), z from the near side (0) to the far side (-W).
 */
function buildCabin(a: AtelierContext, g: THREE.Group, wallMat: THREE.Material): void {
  const { L, W, FLOOR, WALL, ROOF } = CABIN;
  const t = 0.04;
  const yMid = FLOOR + WALL / 2;
  const wall = (name: string, c: V3, s: V3) => paintedMesh(`${g.name}:${name}`, new THREE.BoxGeometry(...s), wallMat, g, c);
  wall('near side', [L / 2, yMid, -t / 2], [L, WALL, t]);
  wall('far side', [L / 2, yMid, -W + t / 2], [L, WALL, t]);
  wall('shore end', [t / 2, yMid, -W / 2], [t, WALL, W - 2 * t]);

  // sea end: two jambs and a lintel around an open doorway
  const DW = 0.72;
  const DH = 1.5;
  const zHinge = -W / 2 - DW / 2;
  const zLatch = -W / 2 + DW / 2;
  wall('door jamb', [L - t / 2, yMid, (-W + t + zHinge) / 2], [t, WALL, zHinge + W - t]);
  wall('door jamb', [L - t / 2, yMid, (zLatch - t) / 2], [t, WALL, -t - zLatch]);
  wall('door lintel', [L - t / 2, FLOOR + DH + (WALL - DH) / 2, -W / 2], [t, WALL - DH, DW]);
  const door = new THREE.Group();
  door.name = `${g.name}:door`;
  door.position.set(L, FLOOR, zHinge);
  door.rotation.y = 72 * DEG;
  g.add(door);
  a.box('door leaf', [0, DH / 2, DW / 2], [0.03, DH, DW], '#565b50', door);
  a.box('door ledge', [0.025, DH * 0.3, DW / 2], [0.02, 0.07, DW - 0.06], '#3f433c', door);
  a.box('door ledge', [0.025, DH * 0.78, DW / 2], [0.02, 0.07, DW - 0.06], '#3f433c', door);

  // roof: two boarded slopes, gables, ridge cap
  const ov = 0.07;
  const yEave = FLOOR + WALL;
  const yRidge = yEave + ROOF;
  const hw = W / 2 + ov;
  const drop = (ROOF * hw) / (W / 2);
  const alpha = Math.atan2(ROOF, W / 2);
  const slope = Math.hypot(hw, drop);
  const near = wall('roof near slope', [L / 2, yRidge - drop / 2, -W / 2 + hw / 2], [L + 2 * ov, 0.04, slope]);
  near.rotation.x = alpha;
  const far = wall('roof far slope', [L / 2, yRidge - drop / 2, -W / 2 - hw / 2], [L + 2 * ov, 0.04, slope]);
  far.rotation.x = -alpha;
  paintedMesh(`${g.name}:shore gable`, triangle([0, yEave, 0], [0, yRidge, -W / 2], [0, yEave, -W]), wallMat, g);
  paintedMesh(`${g.name}:sea gable`, triangle([L, yEave, 0], [L, yEave, -W], [L, yRidge, -W / 2]), wallMat, g);
  a.limb('ridge cap', [-ov, yRidge + 0.015, -W / 2], [L + ov, yRidge + 0.015, -W / 2], 0.028, 0.028, '#3d423b', g);

  // floor, bench, peg rail and towel inside
  a.box('floor', [L / 2, FLOOR - 0.03, -W / 2], [L, 0.06, W], '#4b4237', g);
  a.box('bench', [L * 0.45, FLOOR + 0.42, -W + 0.22], [1.25, 0.05, 0.32], '#6a5a45', g);
  a.limb('bench leg', [L * 0.2, FLOOR, -W + 0.3], [L * 0.2, FLOOR + 0.42, -W + 0.3], 0.03, 0.03, '#4b4237', g);
  a.limb('bench leg', [L * 0.7, FLOOR, -W + 0.3], [L * 0.7, FLOOR + 0.42, -W + 0.3], 0.03, 0.03, '#4b4237', g);
  a.box('peg rail', [L * 0.45, FLOOR + 1.45, -W + 0.06], [1.3, 0.06, 0.03], '#3f372d', g);
  a.box('towel', [L * 0.25, FLOOR + 1.12, -W + 0.09], [0.34, 0.62, 0.03], '#d6ceb9', g);
  a.box('bathing dress', [L * 0.62, FLOOR + 1.05, -W + 0.09], [0.3, 0.78, 0.04], '#39485a', g);

  // running gear
  for (const z of [-0.28, -W + 0.28]) a.box('sole beam', [L / 2 - 0.1, FLOOR - 0.11, z], [L + 0.5, 0.16, 0.1], '#2b241d', g);
  const rimMat = a.material('#2a2019');
  a.box('under floor', [L / 2, FLOOR - 0.1, -W / 2], [L - 0.1, 0.1, W - 0.7], '#241e18', g);
  for (const x of [0.36, L - 0.3]) {
    a.limb('axle', [x, 0.3, 0.16], [x, 0.3, -W - 0.16], 0.035, 0.035, '#2a211a', g);
    a.limb('axle hanger', [x, 0.3, -0.28], [x, FLOOR - 0.12, -0.28], 0.03, 0.03, '#2a211a', g);
    a.limb('axle hanger', [x, 0.3, -W + 0.28], [x, FLOOR - 0.12, -W + 0.28], 0.03, 0.03, '#2a211a', g);
    wheel(a, g, x, 0.1, rimMat);
    wheel(a, g, x, -W - 0.1, rimMat);
  }

  // steps down from the sea door
  for (let i = 0; i < 3; i++) {
    a.box('door step', [L + 0.16 + i * 0.24, FLOOR - 0.17 - i * 0.18, -W / 2], [0.24, 0.035, DW + 0.08], i % 2 ? '#5d5140' : '#6a5c48', g);
  }
  for (const z of [zHinge - 0.02, zLatch + 0.02]) a.limb('step string', [L, FLOOR - 0.06, z], [L + 0.78, 0.05, z], 0.025, 0.025, '#3a3128', g);
}

/* ------------------------------------------------------------------ people and furniture */

function chair(a: AtelierContext, g: THREE.Object3D, wood = '#7a6238'): void {
  a.box('chair seat', [0, 0.46, 0], [0.42, 0.03, 0.4], '#8f7a4a', g);
  for (const sx of [-1, 1]) {
    a.limb('chair leg', [sx * 0.18, 0, -0.17], [sx * 0.18, 0.46, -0.17], 0.018, 0.018, wood, g);
    a.limb('chair post', [sx * 0.18, 0, 0.19], [sx * 0.19, 0.98, 0.24], 0.018, 0.016, wood, g);
  }
  a.limb('chair slat', [-0.19, 0.72, 0.215], [0.19, 0.72, 0.215], 0.014, 0.014, wood, g);
  a.limb('chair slat', [-0.19, 0.93, 0.235], [0.19, 0.93, 0.235], 0.016, 0.016, wood, g);
  a.limb('chair rung', [-0.18, 0.2, -0.17], [0.18, 0.2, -0.17], 0.012, 0.012, wood, g);
}

interface Look {
  dress: string;
  top: string;
  hat: string;
  shawl?: string;
  man?: boolean;
}

/** A seated visitor on a ladder-back chair, facing local -Z. */
function sitter(a: AtelierContext, name: string, x: number, z: number, yaw: number, k: Look): THREE.Group {
  const g = a.group(name);
  g.position.set(x, a.ground(x, z), z);
  g.rotation.y = yaw;
  chair(a, g);
  const body = new THREE.Group();
  body.name = `${name}:figure`;
  body.rotation.x = k.man ? 0.06 : -0.05;
  g.add(body);
  const skin = '#a88768';
  if (k.man) {
    for (const sx of [-1, 1]) {
      a.limb('thigh', [sx * 0.09, 0.53, 0.04], [sx * 0.11, 0.53, -0.36], 0.08, 0.065, k.dress, body);
      a.limb('shin', [sx * 0.11, 0.53, -0.36], [sx * 0.11, 0.06, -0.4], 0.06, 0.045, k.dress, body);
      a.ellipsoid('shoe', [sx * 0.11, 0.04, -0.46], [0.05, 0.04, 0.11], '#14110f', body);
      a.limb('coat skirt', [sx * 0.13, 0.62, 0.08], [sx * 0.17, 0.3, 0.12], 0.07, 0.05, k.top, body);
    }
    a.limb('coat', [0, 0.5, 0.05], [0, 0.98, 0.03], 0.15, 0.17, k.top, body);
    a.ellipsoid('shoulders', [0, 0.98, 0.03], [0.22, 0.085, 0.13], k.top, body);
    a.ellipsoid('shirt front', [0, 0.92, -0.085], [0.05, 0.1, 0.03], '#b9b3a2', body);
    a.limb('top hat', [0, 1.26, 0.01], [0, 1.43, 0.01], 0.082, 0.088, k.hat, body);
    a.ellipsoid('hat brim', [0, 1.265, 0.01], [0.135, 0.014, 0.145], k.hat, body);
    a.ellipsoid('beard', [0, 1.1, -0.06], [0.06, 0.06, 0.05], '#3a2f26', body);
  } else {
    a.limb('skirt', [0, 0.02, -0.2], [0, 0.56, -0.02], 0.5, 0.21, k.dress, body);
    a.ellipsoid('lap', [0, 0.56, -0.12], [0.24, 0.09, 0.25], k.dress, body);
    a.limb('bodice', [0, 0.54, 0.04], [0, 0.96, 0.02], 0.12, 0.15, k.top, body);
    a.ellipsoid('shawl', [0, 0.95, 0.03], [0.21, 0.1, 0.14], k.shawl ?? k.top, body);
    a.limb('shawl fall', [0, 0.95, 0.1], [0, 0.58, 0.17], 0.17, 0.2, k.shawl ?? k.top, body);
    a.ellipsoid('hair', [0, 1.16, 0.05], [0.09, 0.09, 0.09], '#3a2c22', body);
    a.ellipsoid('bonnet', [0, 1.215, 0.035], [0.115, 0.075, 0.14], k.hat, body);
    a.ellipsoid('bonnet brim', [0, 1.21, -0.075], [0.14, 0.02, 0.09], k.hat, body);
    a.limb('bonnet ribbon', [0, 1.16, 0.14], [0.03, 0.9, 0.19], 0.02, 0.01, k.dress, body);
  }
  a.limb('neck', [0, 1.0, 0.02], [0, 1.1, 0.01], 0.045, 0.04, skin, body);
  a.ellipsoid('head', [0, 1.165, 0], [0.082, 0.1, 0.09], skin, body);
  for (const sx of [-1, 1]) {
    a.limb('upper arm', [sx * 0.19, 0.96, 0.03], [sx * 0.21, 0.7, 0.0], 0.05, 0.042, k.shawl ?? k.top, body);
    a.limb('forearm', [sx * 0.21, 0.7, 0.0], [sx * 0.09, 0.62, -0.22], 0.04, 0.032, k.top, body);
    a.ellipsoid('hand', [sx * 0.08, 0.625, -0.24], [0.035, 0.025, 0.04], skin, body);
  }
  a.block(x, z, 0.32);
  return g;
}

/* ------------------------------------------------------------------ the painted group */

function buildBathingMachine(a: AtelierContext): THREE.Group {
  const K = a.pixel(0.6574, 0.748, 19.8); // nearest lower corner of the cabin
  const g = a.group('bathing-machine');
  g.position.set(K.x, a.ground(K.x, K.z), K.z);
  g.rotation.y = 36 * DEG;
  const paint = paintOf(a, 'bathing-machine', T.CART, 20.6, '#4d5147');
  a.erase(T.CART_UNDER);
  buildCabin(a, g, paint);
  paintToward(g, a.eye);
  g.updateWorldMatrix(true, false);
  const ridge = g.localToWorld(new THREE.Vector3(0, CABIN.FLOOR + CABIN.WALL + CABIN.ROOF, -CABIN.W / 2));
  a.mark('hut', g, ridge);
  // footprint
  for (const x of [0.35, 1.1, 1.85]) {
    const c = g.localToWorld(new THREE.Vector3(x, 0, -CABIN.W / 2));
    a.block(c.x, c.z, 0.95);
  }
  return g;
}

function buildHorse(a: AtelierContext, cart: THREE.Group): void {
  const HD = HORSE_DEPTH;
  // the traced silhouette cleans the horse out of the background and lends its paint to the sculpted body
  const paint = paintOf(a, 'horse', T.HORSE, HD, '#160f0b');
  a.erase(T.HORSE_FORELEGS);
  a.erase(T.HORSE_HINDLEGS);
  const built = buildHorseBody(a, paint);
  const horse = built.group;

  // rider in blue, astride
  const rider = a.relief({ name: 'rider', outline: T.RIDER, depth: HD - 0.08, thickness: 0.38, color: '#27323d', shape: 'rounded', base: false });
  horse.add(rider);
  for (const d of [HD - 0.3, HD + 0.3]) {
    a.limb('rider:leg', arr(a.pixel(0.563, 0.695, d)), arr(a.pixel(0.5665, 0.752, d)), 0.062, 0.045, '#1f2428', rider);
    a.ellipsoid('rider:boot', arr(a.pixel(0.5655, 0.757, d)), [0.09, 0.04, 0.045], '#15100d', rider);
  }
  for (const sgn of [1, -1]) {
    a.limb('rider:rein', arr(a.pixel(0.548, 0.676, HD - sgn * 0.2)), arr(a.pixel(0.4895, 0.7165, HD - sgn * 0.075)), 0.008, 0.008, '#17120f', horse);
  }
  // the measured point sits on the rider's back, mounted on the horse
  a.mark('horse', horse, a.pixel(0.566071, 0.654877, HD - 0.2));

  // shafts: from the shore end of the cabin along both flanks to the collar, with tugs and traces
  cart.updateWorldMatrix(true, false);
  [-0.28, -CABIN.W + 0.28].forEach((z, i) => {
    const butt = cart.localToWorld(new THREE.Vector3(-0.05, CABIN.FLOOR - 0.06, z));
    const hip = built.hip[i];
    const tip = built.tip[i];
    a.limb('shaft', arr(butt), arr(hip), 0.03, 0.026, '#2a1e17', horse);
    a.limb('shaft', arr(hip), arr(tip), 0.026, 0.02, '#2a1e17', horse);
    a.ellipsoid('shaft tip', arr(tip), [0.035, 0.03, 0.03], '#4a3a20', horse);
    const sgn = i === 0 ? 1 : -1;
    a.limb('tug strap', arr(tip), arr(a.pixel(0.531, 0.672, HD - sgn * 0.2)), 0.012, 0.012, '#120e0b', horse);
    a.limb('back strap', [(hip.x + tip.x) / 2, hip.y, hip.z], arr(a.pixel(0.566, 0.676, HD - sgn * 0.24)), 0.012, 0.012, '#120e0b', horse);
  });
  for (const u of [0.5, 0.545, 0.59]) {
    const c = onSand(a, u, 0.8, HD);
    a.block(c.x, c.z, 0.5);
  }
}

function buildCouple(a: AtelierContext): void {
  const man = a.relief({ name: 'man in dark coat', outline: T.MAN, depth: 10.2, thickness: 0.42, color: '#211b18', shape: 'rounded' });
  a.limb('man:cane', arr(a.pixel(0.3395, 0.752, 10.04)), arr(onSand(a, 0.3408, 0.9, 10.04)), 0.012, 0.01, '#6b5433', man);

  const woman = a.relief({ name: 'woman in crinoline', outline: T.WOMAN, depth: 11.8, thickness: 1.0, color: '#484d49', shape: 'cloth' });
  for (const dz of [0.1, 0.22]) {
    a.limb('woman:bonnet ribbon', arr(a.pixel(0.2975, 0.614, 11.8 + dz)), arr(a.pixel(0.2745, 0.631, 11.9 + dz)), 0.022, 0.008, '#a23a2c', woman);
  }

  const parasol = a.relief({ name: 'parasol', outline: T.PARASOL, depth: 11.9, thickness: 0.3, color: '#6f6a58', shape: 'rounded', base: false });
  woman.add(parasol);
  const hub = a.pixel(0.2915, 0.592, 12.04);
  for (const [u, v] of [T.PARASOL[0], T.PARASOL[2], T.PARASOL[5], T.PARASOL[7], T.PARASOL[9], T.PARASOL[11], T.PARASOL[13]]) {
    a.limb('parasol:rib', arr(hub), arr(a.pixel(u, v, 11.93)), 0.006, 0.005, '#34302a', parasol);
  }
  a.limb('parasol:shaft', arr(hub), arr(a.pixel(0.3035, 0.662, 11.7)), 0.009, 0.009, '#3a2c20', parasol);
  a.limb('parasol:finial', arr(a.pixel(0.2735, 0.569, 11.9)), arr(a.pixel(0.2715, 0.562, 11.86)), 0.01, 0.004, '#34302a', parasol);
  a.mark('umbrella', parasol, a.pixel(0.295238, 0.575563, 11.8));
}

function buildDog(a: AtelierContext): void {
  const D = 11.2;
  const dog = a.relief({ name: 'dog', outline: T.DOG, depth: D, thickness: 0.26, color: '#1f1a17', shape: 'rounded', base: false });
  [T.DOG_LEG_1, T.DOG_LEG_2, T.DOG_LEG_3, T.DOG_LEG_4].forEach((ring, i) => {
    a.erase(ring, 3);
    const d = i % 2 ? D + 0.08 : D - 0.08;
    const [u0, v0] = mid(ring, 0, 1);
    const [u1] = mid(ring, 2, 3);
    const paw = onSand(a, u1, 0.885, d, 0.02);
    a.limb(`dog:leg ${i + 1}`, arr(a.pixel(u0, v0 - 0.006, d)), arr(paw), 0.025, 0.018, '#1a1512', dog);
    a.ellipsoid(`dog:paw ${i + 1}`, [paw.x - 0.015, paw.y, paw.z], [0.035, 0.02, 0.028], '#15110f', dog);
  });
  a.mark('dog', dog, a.pixel(0.420238, 0.80493, D - 0.07));
  const c = onSand(a, 0.435, 0.88, D);
  a.block(c.x, c.z, 0.3);
}

function buildCrowd(a: AtelierContext): void {
  a.relief({ name: 'seated visitors, front row', outline: T.CROWD_FRONT, depth: 13.9, thickness: 0.9, color: '#3a3327', shape: 'cloth' });
  a.relief({ name: 'woman in white', outline: T.WHITE_DRESS, depth: 14.6, thickness: 0.7, color: '#8e896a', shape: 'cloth' });
  a.relief({ name: 'seated visitors, back row', outline: T.CROWD_BACK, depth: 16.2, thickness: 1.0, color: '#2b2823', shape: 'cloth' });
  const dome = a.relief({ name: 'grey parasol', outline: T.GREY_PARASOL, depth: 15.8, thickness: 0.7, color: '#6d7168', shape: 'rounded', base: false });
  a.limb('grey parasol:shaft', arr(a.pixel(0.2135, 0.668, 15.85)), arr(a.pixel(0.2165, 0.79, 15.7)), 0.012, 0.012, '#3a2c20', dome);

  // the rows continue behind the painted ones, so the group has a far side to walk round
  const looks: Look[] = [
    { dress: '#8a8571', top: '#989380', hat: '#9a8c58', shawl: '#77735f' },
    { dress: '#211e1b', top: '#1f1c19', hat: '#161412', man: true },
    { dress: '#5f5236', top: '#4a4335', hat: '#a8a290', shawl: '#6e2f24' },
    { dress: '#33424e', top: '#2c3944', hat: '#8f8250' },
    { dress: '#6d6a5b', top: '#8f8a78', hat: '#1f1c19', shawl: '#2a2622' },
    { dress: '#292622', top: '#2c2925', hat: '#1b1917', man: true },
    { dress: '#7a7258', top: '#474d50', hat: '#a8a290' },
  ];
  const seats: Array<[number, number, number]> = [
    [-8.4, -17.6, 0.15],
    [-7.4, -17.9, -0.1],
    [-6.3, -17.5, 0.3],
    [-7.9, -19.2, 0.0],
    [-6.7, -19.3, -0.25],
    [-9.4, -18.6, 0.4],
    [-5.8, -18.9, 0.2],
  ];
  seats.forEach(([x, z, yaw], i) => sitter(a, `visitor behind the rows ${i + 1}`, x, z, yaw, looks[i]));

  // tent behind the crowd: traced roof over a canvas body
  const roof = a.relief({ name: 'beach tent roof', outline: T.TENT_ROOF, depth: 30, thickness: 3, color: '#616759', shape: 'hard', base: false });
  const c = onSand(a, 0.1185, 0.75, 31.4);
  const canvas = '#535850';
  a.box('beach tent:back wall', [c.x, 1.08, c.z - 1.33], [3.3, 2.16, 0.04], canvas, roof);
  a.box('beach tent:front wall', [c.x, 1.08, c.z + 1.33], [3.3, 2.16, 0.04], canvas, roof);
  a.box('beach tent:land wall', [c.x - 1.63, 1.08, c.z], [0.04, 2.16, 2.66], '#4b5049', roof);
  for (const [dz, w] of [[-0.95, 0.76], [0.98, 0.7]] as [number, number][]) {
    a.box('beach tent:curtain', [c.x + 1.63, 1.08, c.z + dz], [0.04, 2.16, w], '#676c62', roof);
  }
  a.box('beach tent:valance', [c.x + 1.66, 2.02, c.z], [0.03, 0.28, 2.66], '#74796e', roof);
  a.box('beach tent:floor boards', [c.x, 0.03, c.z], [3.2, 0.06, 2.6], '#4b4237', roof);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) a.limb('beach tent:post', [c.x + sx * 1.66, 0, c.z + sz * 1.36], [c.x + sx * 1.66, 2.22, c.z + sz * 1.36], 0.05, 0.045, '#4b4336', roof);
  }
  a.block(c.x, c.z, 2.2);

  // flag mast with its notice board
  a.erase(T.MAST);
  a.erase(T.FLAG);
  const MD = 24;
  const mast = a.group('flag mast');
  const foot = onSand(a, 0.1868, 0.79, MD);
  const top = a.pixel(0.177, 0.2, MD);
  a.limb('flag mast:pole', arr(foot), arr(top), 0.09, 0.045, '#7a6548', mast);
  a.limb('flag mast:halyard', [foot.x + 0.1, 1.0, foot.z - 0.06], [top.x + 0.05, top.y - 0.15, top.z - 0.05], 0.007, 0.007, '#4a4234', mast);
  a.limb('flag mast:cleat', [foot.x + 0.02, 1.0, foot.z - 0.12], [foot.x + 0.14, 1.05, foot.z - 0.02], 0.015, 0.015, '#3a3128', mast);
  const board = a.pixel(0.18, 0.465, MD - 0.08);
  a.box('flag mast:board', arr(board), [0.68, 0.46, 0.07], '#565f57', mast);
  const fl = a.pixel(0.167, 0.2095, MD);
  const flag = a.box('flag mast:flag', arr(fl), [0.5, 0.16, 0.02], '#8a5a45', mast);
  flag.rotation.y = 0.12;
  a.mark('flag', flag, a.pixel(0.169048, 0.209003, MD));
  a.block(foot.x, foot.z, 0.15);
}

function buildWaders(a: AtelierContext): void {
  a.relief({ name: 'fisherman in red', outline: T.FISHERMAN, depth: 17.3, thickness: 0.36, color: '#7a4a33', shape: 'rounded' });
  a.relief({ name: 'girl behind the cart', outline: T.GIRL, depth: 21.3, thickness: 0.3, color: '#3d5560', shape: 'rounded' });
}

function buildForeground(a: AtelierContext): void {
  // overturned straw chair
  a.erase(T.STRAW_CHAIR);
  const c = a.fromGround(0.108, 0.893);
  const ch = a.group('overturned straw chair');
  ch.position.copy(c);
  ch.rotation.y = 52 * DEG;
  const lying = new THREE.Group();
  lying.name = 'overturned straw chair:frame';
  lying.position.y = 0.2;
  lying.rotation.x = 1.22;
  ch.add(lying);
  chair(a, lying, '#5f4d2c');
  a.box('straw chair:rush seat', [0, 0.45, 0], [0.42, 0.07, 0.4], '#7d6838', lying);
  a.limb('straw chair:front rung', [-0.18, 0.3, -0.17], [0.18, 0.3, -0.17], 0.014, 0.014, '#5f4d2c', lying);
  a.block(c.x + 0.38, c.z + 0.3, 0.6);

  // blue bucket
  a.erase(T.BUCKET);
  const b = a.fromGround(0.2525, 0.93);
  const bucket = a.group('blue bucket');
  bucket.position.copy(b);
  const tin = a.material('#1f2a31');
  tin.side = THREE.DoubleSide;
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.115, 0.2, 18, 1, true), tin);
  shell.name = 'blue bucket:shell';
  shell.position.y = 0.1;
  shell.castShadow = true;
  shell.receiveShadow = true;
  bucket.add(shell);
  a.ellipsoid('blue bucket:bottom', [0, 0.012, 0], [0.115, 0.012, 0.115], '#4a2c20', bucket);
  const metal = a.material('#38444e');
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.01, 6, 22), metal);
  rim.name = 'blue bucket:rim';
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.2;
  bucket.add(rim);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.007, 5, 14, Math.PI), metal);
  handle.name = 'blue bucket:handle';
  handle.position.y = 0.2;
  handle.rotation.set(-1.42, 0.5, 0);
  bucket.add(handle);
  a.block(b.x, b.z, 0.15);

  // red cloth dropped on the sand: a low draped mound carrying the original
  const paint = paintOf(a, 'red cloth', T.RED_CLOTH, 9.6, '#8a3d22');
  const rim3 = T.RED_CLOTH.map(([u, v]) => a.fromGround(u, v));
  const centre = rim3.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / rim3.length);
  const n = rim3.length;
  const rings = [1, 0.62, 0.28];
  const lifts = [0.006, 0.05, 0.075];
  const pos: number[] = [];
  const rnd = seeded(63);
  rings.forEach((s, r) => {
    for (const p of rim3) {
      const x = centre.x + (p.x - centre.x) * s;
      const z = centre.z + (p.z - centre.z) * s;
      pos.push(x, a.ground(x, z) + lifts[r] * (r ? 0.6 + 0.8 * rnd() : 1), z);
    }
  });
  pos.push(centre.x, a.ground(centre.x, centre.z) + 0.07, centre.z);
  const idx: number[] = [];
  for (let r = 0; r + 1 < rings.length; r++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      idx.push(r * n + i, r * n + j, (r + 1) * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i);
    }
  }
  for (let i = 0; i < n; i++) idx.push(2 * n + i, 2 * n + ((i + 1) % n), 3 * n);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const normals = geo.getAttribute('normal');
  if (normals.getY(3 * n) < 0) {
    // traced clockwise on the sand: turn the faces upward
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  geo.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  const cloth = paintedMesh('red cloth', geo, paint, a.scene);
  cloth.userData.paint = false;
}

/* ------------------------------------------------------------------ beyond the frame */

function buildStrandLeft(a: AtelierContext): void {
  // striped awning with three visitors, along the upper beach to the left
  const aw = a.group('striped awning');
  const x0 = -14.2;
  const x1 = -10.8;
  const zSea = -8.2;
  const zLand = -4.8;
  const hSea = 1.95;
  const hLand = 2.4;
  for (const [x, z, h] of [[x0, zSea, hSea], [x1, zSea, hSea], [x0, zLand, hLand], [x1, zLand, hLand]] as V3[]) {
    a.limb('awning:post', [x, 0, z], [x, h, z], 0.045, 0.04, '#5a4a36', aw);
    a.block(x, z, 0.06);
  }
  const tilt = Math.atan2(hLand - hSea, zLand - zSea);
  const run = Math.hypot(hLand - hSea, zLand - zSea) + 0.5;
  const strips = 9;
  const sw = (x1 - x0 + 0.3) / strips;
  for (let i = 0; i < strips; i++) {
    const s = a.box('awning:canvas', [x0 - 0.15 + sw * (i + 0.5), (hSea + hLand) / 2 + 0.03, (zSea + zLand) / 2], [sw, 0.025, run], i % 2 ? '#a69d86' : '#7d3a2a', aw);
    s.rotation.x = -tilt;
    a.box('awning:valance', [x0 - 0.15 + sw * (i + 0.5), hSea - 0.14, zSea - 0.24], [sw, 0.22, 0.02], i % 2 ? '#9d947e' : '#753627', aw);
  }
  a.limb('awning:rail', [x0, hSea, zSea], [x1, hSea, zSea], 0.03, 0.03, '#5a4a36', aw);
  a.limb('awning:rail', [x0, hLand, zLand], [x1, hLand, zLand], 0.03, 0.03, '#5a4a36', aw);
  sitter(a, 'visitor under the awning 1', -13.4, -6.7, 0.25, { dress: '#8f8a76', top: '#9a9582', hat: '#9a8c58', shawl: '#3a4650' });
  sitter(a, 'visitor under the awning 2', -12.4, -6.4, 0.0, { dress: '#24211d', top: '#211e1b', hat: '#161412', man: true });
  sitter(a, 'visitor under the awning 3', -11.5, -6.9, -0.3, { dress: '#34444f', top: '#2e3b45', hat: '#a8a290', shawl: '#6e2f24' });
  // furled parasol leaning in the sand beside them
  a.limb('furled parasol:stick', [-10.2, 0, -6.2], [-10.05, 1.5, -6.05], 0.012, 0.01, '#3a2c20', aw);
  a.limb('furled parasol:canvas', [-10.16, 0.45, -6.16], [-10.06, 1.4, -6.06], 0.05, 0.015, '#77735f', aw);
}

function buildStrandRight(a: AtelierContext): void {
  // a second, smaller machine waiting on the dry sand
  const g = a.group('waiting bathing machine');
  g.position.set(16.5, a.ground(16.5, -2.5), -2.5);
  g.rotation.y = -24 * DEG;
  g.scale.setScalar(0.92);
  buildCabin(a, g, a.material('#5c6258'));
  for (const z of [-0.28, -CABIN.W + 0.28]) a.limb('resting shaft', [-0.05, CABIN.FLOOR - 0.06, z], [-2.3, 0.05, z * 0.8 - 0.1], 0.032, 0.024, '#2c2018', g);
  g.updateWorldMatrix(true, false);
  for (const x of [0.35, 1.1, 1.85]) {
    const c = g.localToWorld(new THREE.Vector3(x, 0, -CABIN.W / 2));
    a.block(c.x, c.z, 0.9);
  }
  // weathered groyne running down to the water
  const gr = a.group('timber groyne');
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const x = 10.6 + 2.8 * t;
    const z = -8.5 - 12 * t;
    const h = 0.95 - 0.45 * t + (i % 2 ? 0.08 : 0);
    a.limb('groyne:post', [x, -0.1, z], [x + 0.03, h, z + 0.02], 0.11, 0.095, i % 2 ? '#4b4336' : '#3f392f', gr);
    if (i < 6) a.box('groyne:plank', [x + 0.23, 0.22, z - 1.0], [0.05, 0.26, 2.05], '#544a3b', gr).rotation.y = Math.atan2(2.8 / 6, 12 / 6);
    a.block(x, z, 0.12);
  }
}

function buildDune(a: AtelierContext): void {
  const rnd = seeded(1863);
  const woods = ['#8a7557', '#7c694e', '#93805f', '#85704f'];

  // duckboards from the painter's stool to the stair foot
  const walk = a.group('duckboard walk');
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    const x = 0.5 + (STAIR_X - 0.5) * t;
    const z = 1.6 + (STAIR_Z0 - 0.5 - 1.6) * t;
    const b = a.box('duckboard', [x, a.ground(x, z) + 0.03, z], [1.15, 0.045, 0.5], woods[i % 4], walk);
    b.rotation.y = -Math.atan2(STAIR_X - 0.5, STAIR_Z0 - 2.1) + (rnd() - 0.5) * 0.08;
  }

  // stair: ten treads on log stringers with handrails
  const stair = a.group('dune stair');
  const steps = 10;
  const run = (STAIR_Z1 - STAIR_Z0) / steps;
  for (let i = 0; i < steps; i++) {
    const z = STAIR_Z0 + (i + 0.5) * run;
    const y = (DUNE_TOP * (i + 1)) / steps;
    a.box('stair:tread', [STAIR_X, y + 0.0, z], [1.5, 0.05, run + 0.05], woods[(i + 1) % 4], stair);
    a.box('stair:riser', [STAIR_X, y - 0.1, z - run / 2], [1.5, 0.2, 0.03], '#6b5a43', stair);
  }
  for (const sx of [-1, 1]) {
    const x = STAIR_X + sx * 0.8;
    a.limb('stair:stringer', [x, -0.05, STAIR_Z0 - 0.15], [x, DUNE_TOP - 0.02, STAIR_Z1 + 0.05], 0.075, 0.07, '#5f5140', stair);
    for (let i = 0; i <= 3; i++) {
      const t = i / 3;
      const z = STAIR_Z0 + (STAIR_Z1 - STAIR_Z0) * t;
      const y = DUNE_TOP * t;
      a.limb('stair:post', [x, y - 0.2, z], [x, y + 0.76, z], 0.045, 0.04, '#6b5a43', stair);
    }
    a.limb('stair:handrail', [x, 0.74, STAIR_Z0], [x, DUNE_TOP + 0.74, STAIR_Z1], 0.035, 0.035, '#7c694e', stair);
    a.limb('stair:mid rail', [x, 0.4, STAIR_Z0], [x, DUNE_TOP + 0.4, STAIR_Z1], 0.022, 0.022, '#7c694e', stair);
  }

  // landing: level deck with a rail toward the sea and a bench
  const deck = a.group('dune landing');
  const xa = STAIR_X - DECK_HALF;
  const xb = STAIR_X + DECK_HALF;
  const boards = 9;
  const bw = (DECK_Z1 - STAIR_Z1) / boards;
  for (let i = 0; i < boards; i++) {
    a.box('landing:board', [STAIR_X + (rnd() - 0.5) * 0.06, DUNE_TOP + 0.035, STAIR_Z1 + (i + 0.5) * bw], [2 * DECK_HALF, 0.05, bw - 0.02], woods[i % 4], deck);
  }
  const yr = DUNE_TOP + 0.74;
  const post = (x: number, z: number) => a.limb('landing:post', [x, DUNE_TOP - 0.3, z], [x, yr + 0.04, z], 0.05, 0.045, '#6b5a43', deck);
  const rail = (p: V3, q: V3) => {
    a.limb('landing:rail', p, q, 0.035, 0.035, '#7c694e', deck);
    a.limb('landing:mid rail', [p[0], p[1] - 0.36, p[2]], [q[0], q[1] - 0.36, q[2]], 0.022, 0.022, '#7c694e', deck);
  };
  const zs = STAIR_Z1 + 0.05;
  for (const x of [xa, STAIR_X - 0.8, STAIR_X + 0.8, xb]) post(x, zs);
  for (const z of [STAIR_Z1 + 1.35, DECK_Z1]) for (const x of [xa, xb]) post(x, z);
  rail([xa, yr, zs], [STAIR_X - 0.8, yr, zs]);
  rail([STAIR_X + 0.8, yr, zs], [xb, yr, zs]);
  rail([xa, yr, zs], [xa, yr, DECK_Z1]);
  rail([xb, yr, zs], [xb, yr, DECK_Z1]);
  a.box('landing:bench seat', [xb - 0.95, DUNE_TOP + 0.5, DECK_Z1 - 0.3], [1.5, 0.05, 0.36], '#85704f', deck);
  a.box('landing:bench back', [xb - 0.95, DUNE_TOP + 0.86, DECK_Z1 - 0.12], [1.5, 0.22, 0.04], '#7c694e', deck);
  for (const dx of [-0.65, 0.65]) a.limb('landing:bench leg', [xb - 0.95 + dx, DUNE_TOP + 0.05, DECK_Z1 - 0.18], [xb - 0.95 + dx, DUNE_TOP + 0.96, DECK_Z1 - 0.1], 0.03, 0.03, '#5f5140', deck);

  // beach chairs and a planted parasol at the dune foot
  const seats: Array<[number, number, number]> = [
    [-1.6, 6.2, 0.25],
    [-2.7, 6.45, -0.2],
    [6.4, 6.1, 0.1],
  ];
  seats.forEach(([x, z, yaw], i) => {
    const g = a.group(`beach chair ${i + 1}`);
    g.position.set(x, a.ground(x, z), z);
    g.rotation.y = yaw;
    chair(a, g, i === 2 ? '#6b5a43' : '#7a6238');
    a.block(x, z, 0.3);
  });
  const par = a.group('planted parasol');
  par.position.set(-3.7, a.ground(-3.7, 6.1), 6.1);
  par.rotation.z = 0.1;
  a.limb('planted parasol:pole', [0, -0.1, 0], [0, 2.05, 0], 0.02, 0.016, '#3a2c20', par);
  const canvas = a.material('#9a927c');
  canvas.side = THREE.DoubleSide;
  canvas.flatShading = true;
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.34, 10, 1, true), canvas);
  cone.name = 'planted parasol:canopy';
  cone.position.y = 1.9;
  cone.castShadow = true;
  par.add(cone);
  for (let i = 0; i < 10; i++) {
    const t = ((i + 0.5) / 10) * Math.PI * 2;
    a.limb('planted parasol:rib', [0, 1.74, 0], [Math.sin(t) * 0.93, 1.73, Math.cos(t) * 0.93], 0.007, 0.005, '#3a2c20', par);
  }
  a.block(-3.7, 6.1, 0.05);

  // marram grass in clumps over the bank and crest
  const blade = new THREE.ConeGeometry(0.011, 0.75, 3, 1);
  blade.translate(0, 0.375, 0);
  const clumps = 150;
  const per = 9;
  const grass = new THREE.InstancedMesh(blade, a.material('#ffffff'), clumps * per);
  grass.name = 'marram grass';
  grass.castShadow = true;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  let count = 0;
  let guard = 0;
  while (count < clumps * per && guard++ < 4000) {
    const cx = -26 + 52 * rnd();
    const cz = 7 + 15 * rnd() * rnd() + 2 * rnd();
    if (Math.abs(cx - STAIR_X) < DECK_HALF + 0.3 && cz < DECK_Z1 + 0.3) continue;
    if (Math.hypot(cx, cz) > 30 || height(cx, cz) < 0.12) continue;
    for (let k = 0; k < per && count < clumps * per; k++) {
      const x = cx + (rnd() - 0.5) * 0.3;
      const z = cz + (rnd() - 0.5) * 0.3;
      e.set((rnd() - 0.5) * 0.9, rnd() * 6.28, (rnd() - 0.5) * 0.9);
      q.setFromEuler(e);
      const s = 0.55 + 0.8 * rnd();
      m4.compose(new THREE.Vector3(x, a.ground(x, z) - 0.03, z), q, new THREE.Vector3(1 + rnd(), s, 1 + rnd()));
      grass.setMatrixAt(count, m4);
      col.set(rnd() < 0.3 ? '#6e6a48' : rnd() < 0.5 ? '#4f5639' : '#5d6040').multiplyScalar(0.8 + 0.4 * rnd());
      grass.setColorAt(count, col);
      count++;
    }
  }
  grass.count = count;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  a.scene.add(grass);
}

/* ------------------------------------------------------------------ world */

const spec: AtelierSpec = {
  id: 'trouville',
  eye: 1.08,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#b3ad95', '#c6bc9c', '#8f8a72'],
  floor: ['#75634a', '#4e4636'],
  horizon: HORIZON,
  range: 27,
  depth: 95, // also the terrain rim the sea mesh runs out to
  height,
  bounded,
  cast: [-0.5, 0.8, 0.3],
  build(a) {
    wheelRim = null;
    const cart = buildBathingMachine(a);
    buildHorse(a, cart);
    buildCouple(a);
    buildDog(a);
    buildCrowd(a);
    buildWaders(a);
    buildForeground(a);
    buildStrandLeft(a);
    buildStrandRight(a);
    buildDune(a);
    // trodden sand from the stool toward the couple; it stays below the opening frame
    bake(a.scene);
    buildShore(a, 95, HORIZON);
    a.path('trodden sand', [[0.2, -0.7], [1.0, -3.4], [1.5, -6.4]], 0.55, '#66563f');
  },
};

export const createWorld = makeAtelier(spec);

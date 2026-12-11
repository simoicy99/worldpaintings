import * as THREE from 'three';
import { makeAtelier, type AtelierContext, type AtelierSpec } from '../../atelier';
import { leafCrown } from '../../atelier/flora';
import type { WorldFactory } from '../../world';
import * as T from './traces';

/**
 * Alfred Sisley, The Bridge at Villeneuve-la-Garenne (1872).
 *
 * River ahead (-Z) flowing along ±X; the painter stands on a towpath bank 2.5 m
 * above the water. Eye level sits at v = 0.60 (over the head of the man standing
 * in the boat), 38° vertical field. The suspension bridge runs almost straight
 * away from the painter 10-16 m to the left, heading 10° right of the view axis:
 * stone abutment on the near bank, stone pier with two iron pylons at 31.5 m,
 * far posts at 58.5 m. Everything on the bridge is addressed by (d, w): forward
 * depth and distance to the left of the right-hand railing line.
 */

type V3 = [number, number, number];
type Ring = [number, number][];

const DEG = Math.PI / 180;
const FOV = 38;
const EYE_ROW = 0.6;
const EYE = 1.6;
const WATER = -2.5;
const TANV = Math.tan((FOV * DEG) / 2);
const TANH = (TANV * 1680) / 1271;
const PITCH = Math.atan((2 * EYE_ROW - 1) * TANV);
const CP = Math.cos(PITCH);
const SP = Math.sin(PITCH);

/** World x of image column u for a point at depth d and height y (verticals stay vertical in the picture). */
const columnX = (u: number, d: number, y: number) => (2 * u - 1) * TANH * (d * CP + (y - EYE) * SP);
/** World y of image row v at depth d. */
const rowY = (v: number, d: number) => {
  const Y = (1 - 2 * v) * TANV;
  return EYE + (d * (Y * CP + SP)) / (CP - Y * SP);
};

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const s01 = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ------------------------------------------------------------------ bridge frame */

const PD = 31.5; // pier pylons
const FD = 58.5; // far posts
const ND = 19.5; // near-bank pylons
const AB0 = 6.3; // abutment masonry, inland end
const AB1 = 20.4; // abutment face in the water
const WD = 5.08; // between the two railing lines, along X
const X0 = columnX(0.134, PD, 5.9);
const X1 = columnX(0.393, FD, 5.8);
const TAN = (X1 - X0) / (FD - PD);
const railX = (d: number) => X0 + TAN * (d - PD);
const DECK_END = 34.3; // toll bar

const NEAR_Y = 5.85 - 0.085 * (PD - ND);
/** Top of the roadway along the bridge, the abutment and the earth ramp behind it. */
function deckY(d: number): number {
  if (d >= PD) return 5.85 + 0.09 * Math.sin(Math.PI * Math.min(1, (d - PD) / (FD - PD)));
  if (d >= ND) return 5.85 - 0.085 * (PD - d);
  if (d >= 8) return NEAR_Y - 0.04 * (ND - d);
  return Math.max(0, NEAR_Y - 0.46 - 0.15 * (8 - d));
}
const railH = (d: number) => lerp(0.95, 0.64, s01((d - 21) / 4));

const STAIR0 = 9.2;
const STAIR1 = 17.6;
const STEPS = 26;
const LAND_Y = deckY(18.5);
const STAIR_W0 = -1.95;
const STAIR_W1 = -0.3;

/* ------------------------------------------------------------------ terrain */

function shoreZ(x: number): number {
  const out = s01((-6 - x) / 4.5);
  const ease = s01((-28 - x) / 20);
  return -11.8 - 7.4 * out * (1 - 0.6 * ease) - 0.25 * Math.sin(0.21 * x);
}

function bankY(x: number, z: number): number {
  const q = z - shoreZ(x);
  if (q <= 0) return Math.max(-3.6, WATER + q * 0.45);
  return WATER * (1 - s01(q / 6.5));
}

/** Earth ramp that brings the bridge road down to the towpath behind the abutment. */
function mound(x: number, z: number): number {
  const d = -z;
  if (d > 8.3 || d < -23) return 0;
  const h = deckY(d);
  if (h <= 0) return 0;
  const w = railX(d) - x;
  const e = Math.max(0, -w, w - WD);
  return Math.max(0, h - e / 1.25) * (1 - s01((d - 6.6) / 1.6));
}

const land = (x: number, z: number) => bankY(x, z) + mound(x, z);
const farBank = (x: number, z: number) => WATER + 7 * s01((-z - 56.7 - 0.6 * Math.sin(x * 0.07)) / 13);

/** True while the atelier is laying its terrain: the bridge deck is then left out of the ground surface. */
let shaping = false;

function height(x: number, z: number): number {
  const d = -z;
  if (d > 44) return shaping ? farBank(x, z) : WATER;
  if (shaping) {
    const sink = 0.15 * s01((Math.hypot(x, z) - 0.6) / 2);
    return Math.max(WATER, land(x, z) - sink);
  }
  const w = railX(d) - x;
  if (d >= STAIR0 && d <= 19.3 && w >= STAIR_W0 && w <= STAIR_W1) {
    return d <= STAIR1 ? LAND_Y * clamp01((d - STAIR0) / (STAIR1 - STAIR0)) : LAND_Y;
  }
  if (d >= AB0 && d <= DECK_END + 0.5 && w >= -0.3 && w <= WD + 0.3) return deckY(d);
  return Math.max(WATER, land(x, z));
}

function bounded(x: number, z: number): boolean {
  const d = -z;
  if (d > 44) return false;
  const w = railX(d) - x;
  if (d >= AB0 && d <= DECK_END) {
    // stair and landing
    if (d >= STAIR0 - 0.2 && d <= 19.3 && w >= STAIR_W0 + 0.2 && w <= STAIR_W1 - 0.15) return true;
    // roadway between the railings
    if (w >= 0.35 && w <= WD - 0.35) return true;
    // opening from the landing onto the road
    if (d >= 17.85 && d <= 19.05 && w > STAIR_W1 - 0.2 && w < 0.4) return true;
    // parapets, railings and the masonry under them
    if (w > -0.6 && w < WD + 0.6 && (d <= AB1 + 0.25 || (w >= 0 && w <= WD))) return false;
    // outer edge of the stair and the front of the landing
    if (d >= STAIR0 + 0.3 && d <= AB1 + 0.25 && w >= STAIR_W0 - 0.3 && w < STAIR_W0 + 0.2) return false;
    if (d > 19.3 && d <= AB1 + 0.25 && w >= STAIR_W0 - 0.3 && w <= 0) return false;
  }
  return land(x, z) > WATER + 0.15;
}

/* ------------------------------------------------------------------ small geometry helpers */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function noise2(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = s01(x - xi);
  const fz = s01(z - zi);
  return lerp(lerp(hash2(xi, zi), hash2(xi + 1, zi), fx), lerp(hash2(xi, zi + 1), hash2(xi + 1, zi + 1), fx), fz);
}

/** Flat-shaded solid from quads/triangles; every face is turned away from `inside`. */
function facets(faces: THREE.Vector3[][], inside: THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const n = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (const f of faces) {
    n.subVectors(f[1], f[0]).cross(c.subVectors(f[2], f[0])).normalize();
    c.set(0, 0, 0);
    for (const p of f) c.add(p);
    c.multiplyScalar(1 / f.length);
    const flip = n.dot(c.sub(inside)) < 0;
    if (flip) n.negate();
    for (let i = 1; i + 1 < f.length; i++) {
      const tri = flip ? [f[0], f[i + 1], f[i]] : [f[0], f[i], f[i + 1]];
      for (const p of tri) {
        pos.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}

/** Block in bridge coordinates: depth d0..d1, offset w0..w1, own bottom/top heights at each end. */
function skew(d0: number, d1: number, w0: number, w1: number, b0: number, b1: number, t0: number, t1: number): THREE.BufferGeometry {
  const P = (d: number, w: number, y: number) => V(railX(d) - w, y, -d);
  const c = [P(d0, w0, b0), P(d1, w0, b1), P(d0, w1, b0), P(d1, w1, b1), P(d0, w0, t0), P(d1, w0, t1), P(d0, w1, t0), P(d1, w1, t1)];
  const q = (i: number, j: number, k: number, l: number) => [c[i], c[j], c[k], c[l]];
  const mid = c.reduce((m, p) => m.add(p), V(0, 0, 0)).multiplyScalar(1 / 8);
  return facets([q(0, 1, 3, 2), q(4, 5, 7, 6), q(0, 1, 5, 4), q(2, 3, 7, 6), q(0, 2, 6, 4), q(1, 3, 7, 5)], mid);
}

/** Gabled roof over a rectangle, ridge along X. */
function gable(x0: number, x1: number, z0: number, z1: number, y: number, rise: number): THREE.BufferGeometry {
  const zc = (z0 + z1) / 2;
  const a = V(x0, y, z0);
  const b = V(x1, y, z0);
  const c = V(x1, y, z1);
  const d = V(x0, y, z1);
  const r0 = V(x0, y + rise, zc);
  const r1 = V(x1, y + rise, zc);
  return facets([[a, b, r1, r0], [c, d, r0, r1], [a, r0, d], [b, c, r1], [a, d, c, b]], V((x0 + x1) / 2, y + rise * 0.3, zc));
}

interface Tools {
  a: AtelierContext;
  mat: (color: string) => THREE.MeshStandardMaterial;
  add: (name: string, geo: THREE.BufferGeometry, material: THREE.Material | string, parent: THREE.Object3D, paint?: boolean) => THREE.Mesh;
}

function tools(a: AtelierContext): Tools {
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  const mat = (color: string) => {
    let m = cache.get(color);
    if (!m) {
      m = a.material(color);
      cache.set(color, m);
    }
    return m;
  };
  const add: Tools['add'] = (name, geo, material, parent, paint = false) => {
    const m = new THREE.Mesh(geo, typeof material === 'string' ? mat(material) : material);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    if (paint) m.userData.paint = true;
    parent.add(m);
    return m;
  };
  return { a, mat, add };
}

/**
 * Registers a traced outline with the kit (cleaned out of the distant paint,
 * ranked for occlusion) and returns its painter-projected material for
 * hand-built geometry. The kit's own thin slab stays hidden.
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

/** Chain of round rods through the given points. */
function rods(a: AtelierContext, name: string, pts: THREE.Vector3[], r: number, color: string, parent: THREE.Object3D): void {
  for (let i = 0; i + 1 < pts.length; i++) a.limb(`${name}:${i}`, arr(pts[i]), arr(pts[i + 1]), r, r, color, parent);
}

/** Removes the painted stroke between two world points from the distant paint. */
function eraseStroke(a: AtelierContext, p: THREE.Vector3, q: THREE.Vector3, half = 0.003): void {
  const A = a.project(p);
  const B = a.project(q);
  if (!A || !B) return;
  if (Math.max(A.u, B.u) < -0.02 || Math.min(A.u, B.u) > 1.02) return;
  const du = B.u - A.u;
  const dv = B.v - A.v;
  const l = Math.hypot(du, dv) || 1;
  const nu = (-dv / l) * half;
  const nv = (du / l) * half;
  // stay off the sliver of frame at the left edge of the photograph, which would bleed into the sky
  const cu = (u: number) => Math.max(0.012, u);
  a.erase([[cu(A.u + nu), A.v + nv], [cu(B.u + nu), B.v + nv], [cu(B.u - nu), B.v - nv], [cu(A.u - nu), A.v - nv]], 6);
}

/**
 * Landmark on `parent` at world point p. The pier group is sheared, so the pin is
 * re-solved against its rendered world position until it sits on p.
 */
function pin(a: AtelierContext, id: string, parent: THREE.Object3D, p: THREE.Vector3): void {
  a.mark(id, parent, p);
  const o = parent.children[parent.children.length - 1];
  const w = new THREE.Vector3();
  const m = new THREE.Matrix3();
  for (let i = 0; i < 5; i++) {
    a.scene.updateMatrixWorld(true);
    o.getWorldPosition(w);
    const e = p.clone().sub(w);
    if (e.length() < 1e-5) break;
    o.position.add(e.applyMatrix3(m.setFromMatrix4(parent.matrixWorld).invert()));
  }
}

const IRON = '#2c2a29';
const RAIL = '#33353b';
const STONE = '#857b6c';
const STONE_DARK = '#6c6357';
const STONE_LIGHT = '#a39986';
const TIMBER = '#7d6a55';

const STONES = ['#9a8f7c', '#8c8170', '#a69a85', '#857a6b', '#93876f'];

/** Coursed ashlar in bridge coordinates: staggered blocks of varied tone under a sloping top. */
function masonry(t: Tools, name: string, parent: THREE.Object3D, d0: number, d1: number, w0: number, w1: number, base: number, top: (d: number) => number, seed: number): void {
  const rnd = seeded(seed);
  const course = 0.46;
  const first = WATER - 0.4;
  if (base < first) t.add(`${name}:bed`, skew(d0, d1, w0, w1, base, base, first, first), STONE_DARK, parent);
  const peak = Math.max(top(d0), top(d1));
  const n = Math.max(1, Math.round((d1 - d0) / 1.15));
  for (let y = Math.max(base, first), row = 0; y < peak - 0.01; y += course, row++) {
    const cuts = [d0];
    for (let i = 1; i <= n; i++) {
      const d = d0 + ((i - (row % 2 ? 0.5 : 0)) * (d1 - d0)) / n;
      if (d > d0 + 0.2 && d < d1 - 0.2) cuts.push(d);
    }
    cuts.push(d1);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const ta = Math.min(y + course, top(cuts[i]));
      const tb = Math.min(y + course, top(cuts[i + 1]));
      if (ta <= y + 0.01 && tb <= y + 0.01) continue;
      t.add(name, skew(cuts[i], cuts[i + 1], w0, w1, y, y, Math.max(ta, y + 0.004), Math.max(tb, y + 0.004)), STONES[Math.floor(rnd() * STONES.length)], parent);
    }
  }
}

/* ------------------------------------------------------------------ pylons */

/** Iron pylon standing on (x, y, z): ochre block, cream plinth, ringed base, tapered shaft, cap. */
function pylon(t: Tools, name: string, parent: THREE.Object3D, x: number, y: number, z: number, total: number, paint: THREE.Material | null): THREE.Mesh {
  const k = total / 6.36;
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  const put = (part: string, geo: THREE.BufferGeometry, color: string, at: number) => {
    const m = t.add(`${name}:${part}`, geo, paint ?? color, g, !!paint);
    m.position.y = at * k;
    return m;
  };
  put('block', new THREE.BoxGeometry(1.09, 0.72 * k, 1.09), '#5d4c37', 0.36);
  put('plinth', new THREE.BoxGeometry(0.78, 0.43 * k, 0.78), '#a8926f', 0.935);
  put('base', new THREE.CylinderGeometry(0.33, 0.39, 0.98 * k, 8), IRON, 1.64);
  for (const [h, r] of [[1.2, 0.45], [1.62, 0.43], [2.08, 0.4]] as const) put(`ring-${h}`, new THREE.CylinderGeometry(r, r, 0.09, 12), IRON, h);
  for (let i = 0; i < 8; i++) {
    const leaf = put(`leaf-${i}`, new THREE.BoxGeometry(0.07, 0.3, 0.05), IRON, 1.86);
    const ang = (i / 8) * Math.PI * 2;
    leaf.position.x = Math.sin(ang) * 0.38;
    leaf.position.z = Math.cos(ang) * 0.38;
    leaf.rotation.y = ang;
  }
  put('shaft', new THREE.CylinderGeometry(0.19, 0.285, 3.94 * k, 8), IRON, 4.1);
  const cap = put('cap', new THREE.BoxGeometry(0.52, 0.29 * k, 0.46), IRON, 6.215);
  put('saddle', new THREE.CylinderGeometry(0.2, 0.26, 0.12, 8), IRON, 6.02);
  return cap;
}

/* ------------------------------------------------------------------ railings */

/** X-lattice iron railing along one side of the deck. */
function railing(t: Tools, name: string, w: number, d0: number, d1: number, parent: THREE.Object3D): void {
  const bays = Math.max(1, Math.round((d1 - d0) / 1.3));
  const P = (d: number, h: number): V3 => [railX(d) - w, deckY(d) + h, -d];
  for (let i = 0; i < bays; i++) {
    const a0 = lerp(d0, d1, i / bays);
    const a1 = lerp(d0, d1, (i + 1) / bays);
    const h0 = railH(a0);
    const h1 = railH(a1);
    t.a.limb(`${name}:post-${i}`, P(a0, 0), P(a0, h0 + 0.03), 0.032, 0.032, RAIL, parent);
    t.a.limb(`${name}:top-${i}`, P(a0, h0), P(a1, h1), 0.036, 0.036, RAIL, parent);
    t.a.limb(`${name}:foot-${i}`, P(a0, 0.07), P(a1, 0.07), 0.028, 0.028, RAIL, parent);
    t.a.limb(`${name}:x1-${i}`, P(a0, 0.07), P(a1, h1), 0.017, 0.017, RAIL, parent);
    t.a.limb(`${name}:x2-${i}`, P(a0, h0), P(a1, 0.07), 0.017, 0.017, RAIL, parent);
  }
  t.a.limb(`${name}:post-end`, P(d1, 0), P(d1, railH(d1) + 0.03), 0.032, 0.032, RAIL, parent);
}

/* ------------------------------------------------------------------ the bridge */

function buildBridge(t: Tools): void {
  const a = t.a;
  const bridge = a.group('bridge');

  // traced outlines: cleaned out of the far paint, and the source of the projected stone and iron
  const pierPaint = paintOf(a, 'pier', T.pier, 30.6, STONE);
  const pylonPaint = paintOf(a, 'pylon', T.pylon, PD, IRON);
  const deckPaint = paintOf(a, 'deck-main', T.deckMain, 40, '#4c4340');
  a.erase(T.deckNear);
  a.erase(T.crossbars);
  a.erase(T.farPost);

  /* ----- river pier with its two pylons; sheared by 1.3° so its verticals match the painter's ----- */
  const pier = a.group('pier');
  const lean = (2 * 0.134 - 1) * TANH * SP;
  pier.matrixAutoUpdate = false;
  pier.matrix.makeShear(0, 0, lean, 0, 0, 0);
  pier.matrix.elements[12] = -lean * 5.9;
  const colTop = rowY(0.398, PD);
  const tipY = rowY(0.105, PD);
  const wallTop = deckY(PD) - 0.55;
  const bed = -4;
  const column = (name: string, x: number, paint: boolean) => {
    const h = colTop - bed;
    const c = t.add(`${name}:column`, new THREE.CylinderGeometry(0.9, 0.9, h, 28, 6), paint ? pierPaint : STONE, pier, paint);
    c.position.set(x, bed + h / 2, -PD);
    const cap = t.add(`${name}:cap`, new THREE.CylinderGeometry(1.0, 0.96, 0.3, 28), paint ? pierPaint : STONE_LIGHT, pier, paint);
    cap.position.set(x, colTop - 0.33, -PD);
    const band = t.add(`${name}:band`, new THREE.CylinderGeometry(0.96, 0.96, 0.16, 28), paint ? pierPaint : STONE_DARK, pier, paint);
    band.position.set(x, wallTop - 0.4, -PD);
    const foot = t.add(`${name}:footing`, new THREE.CylinderGeometry(1.2, 1.3, WATER + 0.25 - bed, 28), '#5d564d', pier);
    foot.position.set(x, (WATER + 0.25 + bed) / 2, -PD);
    return foot;
  };
  const footing = column('pier-right', X0, true);
  column('pier-left', X0 - WD, false);
  const wall = (name: string, xa: number, xb: number, paint: boolean) => {
    const g = new THREE.BoxGeometry(xb - xa, wallTop - bed, 1.3, 6, 8, 1);
    const m = t.add(name, g, paint ? pierPaint : STONE, pier, paint);
    m.position.set((xa + xb) / 2, (wallTop + bed) / 2, -PD);
  };
  wall('pier-wall', X0 - 2.8, X0, true);
  wall('pier-wall-left', X0 - WD, X0 - 2.8, false);
  a.box('pier-wall-footing', [X0 - WD / 2, (WATER + 0.25 + bed) / 2, -PD], [WD, WATER + 0.25 - bed, 1.9], '#5d564d', pier);
  a.box('pier-wall-coping', [X0 - WD / 2, wallTop + 0.06, -PD], [WD - 1.7, 0.14, 1.5], STONE_LIGHT, pier);
  const cap = pylon(t, 'pylon-right', pier, X0, colTop, -PD, tipY - colTop, pylonPaint);
  pylon(t, 'pylon-left', pier, X0 - WD, colTop, -PD, tipY - colTop, null);
  a.limb('crossbar-upper', [X0, tipY - 0.22, -PD], [X0 - WD, tipY - 0.22, -PD], 0.07, 0.07, IRON, pier);
  a.limb('crossbar-lower', [X0, tipY - 0.6, -PD], [X0 - WD, tipY - 0.6, -PD], 0.05, 0.05, IRON, pier);
  for (const f of [0.3, 0.7]) a.limb(`crossbar-tie-${f}`, [X0 - WD * f, tipY - 0.22, -PD], [X0 - WD * f, tipY - 0.6, -PD], 0.03, 0.03, IRON, pier);
  a.block(X0, -PD, 0.85);
  a.block(X0 - WD, -PD, 0.85);
  pin(a, 'pylon', cap, a.pixel(0.134524, 0.107789, PD));
  pin(a, 'front-pier', footing, a.pixel(0.153571, 0.828482, 30.75));

  /* ----- decks ----- */
  const boards = ['#8b7a63', '#7e6d58', '#96846b'];
  for (let d = PD; d < 60; d += 1.5) {
    const e = Math.min(60, d + 1.5);
    t.add('deck-main', skew(d, e, 0, WD, deckY(d) - 0.55, deckY(e) - 0.55, deckY(d), deckY(e)), deckPaint, bridge, true);
    t.add('deck-main:girder', skew(d, e, WD - 0.02, WD + 0.1, deckY(d) - 0.57, deckY(e) - 0.57, deckY(d) + 0.02, deckY(e) + 0.02), '#39383b', bridge);
    if (d >= 36) t.add('deck-main:boards', skew(d, e, 0.14, WD - 0.14, deckY(d), deckY(e), deckY(d) + 0.012, deckY(e) + 0.012), boards[Math.round(d) % 3], bridge);
  }
  for (let d = AB1; d < PD; d += 1.85) {
    const e = Math.min(PD, d + 1.85);
    t.add('deck-near', skew(d, e, 0.12, WD - 0.12, deckY(d) - 0.42, deckY(e) - 0.42, deckY(d) - 0.04, deckY(e) - 0.04), '#4d423b', bridge);
    for (const w of [0, WD - 0.12]) t.add('deck-near:girder', skew(d, e, w, w + 0.12, deckY(d) - 0.55, deckY(e) - 0.55, deckY(d) + 0.02, deckY(e) + 0.02), '#39383b', bridge);
    t.add('deck-near:joist', skew(d, d + 0.2, 0.12, WD - 0.12, deckY(d) - 0.68, deckY(d) - 0.68, deckY(d) - 0.42, deckY(d) - 0.42), '#3f3631', bridge);
  }
  let nb = 0;
  for (let d = AB1; d < 36; d += 0.42, nb++) {
    const e = d + 0.4;
    t.add('deck-board', skew(d, e, 0.14, WD - 0.14, deckY(d) - 0.04, deckY(e) - 0.04, deckY(d) + 0.012, deckY(e) + 0.012), boards[(nb * 7) % 3], bridge);
  }
  railing(t, 'rail-right', 0, AB1, FD, bridge);
  railing(t, 'rail-left', WD, AB1, FD, bridge);

  /* ----- cables: traced on the right-hand plane, repeated on the left ----- */
  const onPlane = (u: number, v: number): THREE.Vector3 => {
    const rx = a.pixel(u, v, 1).x;
    return a.pixel(u, v, (X0 - TAN * PD) / (rx - TAN));
  };
  const tip = V(X0 + lean * (tipY - 0.2 - 5.9), tipY - 0.2, -PD);
  const nearTipY = deckY(ND) + 0.13 + (tipY - colTop);
  const nearTip = V(railX(ND), nearTipY - 0.2, -ND);
  const farTop = onPlane(0.393, 0.413);
  const trace = (r: Ring) => r.map(([u, v]) => onPlane(u, v));
  const cableMain = [tip, ...trace(T.cableMain.slice(1, -1)), farTop];
  const stayMain = [tip, ...trace(T.stayMain.slice(1))];
  const stayNear = [tip, ...trace(T.stayNear.slice(1)), V(railX(24.6), deckY(24.6) + 0.1, -24.6)];
  const stayCross = [V(railX(29.6), deckY(29.6) + 0.1, -29.6), ...trace(T.stayCross), nearTip];
  const yOn = (poly: THREE.Vector3[], d: number): number | null => {
    for (let i = 0; i + 1 < poly.length; i++) {
      const d0 = -poly[i].z;
      const d1 = -poly[i + 1].z;
      if ((d - d0) * (d - d1) <= 0 && d0 !== d1) return lerp(poly[i].y, poly[i + 1].y, (d - d0) / (d1 - d0));
    }
    return null;
  };
  const hang: Array<[THREE.Vector3, THREE.Vector3]> = [];
  const rod = (d: number, top: number | null) => {
    const foot = deckY(d) + railH(d);
    if (top !== null && top > foot + 0.25) hang.push([V(railX(d), top, -d), V(railX(d), foot, -d)]);
  };
  for (const u of T.rodsMain) {
    const d = -onPlane(u, 0.36).z;
    rod(d, yOn(cableMain, d));
  }
  for (const u of T.rodsNear) {
    const d = -onPlane(u, 0.3).z;
    const y1 = yOn(stayNear, d);
    const y2 = yOn(stayCross, d);
    rod(d, y1 === null ? y2 : y2 === null ? y1 : Math.max(y1, y2));
  }
  for (let d = ND + 1.2; d < 25.2; d += 1.25) rod(d, yOn(stayCross, d));
  for (let d = 51; d < FD - 0.8; d += 1.5) rod(d, yOn(cableMain, d));
  const side = (name: string, dx: number, clean: boolean) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.x = dx;
    bridge.add(g);
    rods(a, 'cable-main', cableMain, 0.05, IRON, g);
    rods(a, 'stay-main', stayMain, 0.035, IRON, g);
    rods(a, 'stay-near', stayNear, 0.04, IRON, g);
    rods(a, 'stay-cross', stayCross, 0.035, IRON, g);
    hang.forEach(([p, q], i) => a.limb(`suspender-${i}`, arr(p), arr(q), 0.018, 0.018, IRON, g));
    if (clean) {
      for (const line of [cableMain, stayMain, stayNear, stayCross]) for (let i = 0; i + 1 < line.length; i++) eraseStroke(a, line[i], line[i + 1], 0.005);
      for (const [p, q] of hang) eraseStroke(a, p, q, 0.0035);
    }
    return g;
  };
  const right = side('cables-right', 0, true);
  side('cables-left', -WD, false);
  a.mark('span', right, onPlane(0.365476, 0.483084));

  /* ----- far posts and the masonry they stand on ----- */
  const fd = -farTop.z;
  for (const w of [0, WD]) {
    const x = farTop.x - w;
    const y = deckY(fd);
    a.box('far-pedestal', [x, y + 0.3, -fd], [0.8, 0.6, 0.8], STONE_LIGHT, bridge);
    a.limb('far-post', [x, y + 0.6, -fd], [x, farTop.y + 0.05, -fd], 0.17, 0.11, IRON, bridge);
    a.ellipsoid('far-post-cap', [x, farTop.y + 0.08, -fd], [0.16, 0.12, 0.16], IRON, bridge);
  }
  a.relief({ name: 'far-abutment', outline: T.farAbutment, depth: 59.5, thickness: 4, color: '#6a5a4c', shape: 'hard', base: false });

  /* ----- toll bar where the walk ends ----- */
  const bd = DECK_END + 0.25;
  const by = deckY(bd);
  for (const w of [0.5, WD - 0.5]) a.limb('toll-post', [railX(bd) - w, by, -bd], [railX(bd) - w, by + 1.0, -bd], 0.07, 0.06, TIMBER, bridge);
  a.limb('toll-bar', [railX(bd) - 0.3, by + 0.92, -bd], [railX(bd) - WD + 0.3, by + 0.92, -bd], 0.05, 0.045, '#b9b3a6', bridge);

  /* ----- near-bank abutment, parapets, stair and its two pylons ----- */
  const ab = a.group('abutment');
  const cuts = [AB0, 8, ND, AB1];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const d0 = cuts[i];
    const d1 = cuts[i + 1];
    masonry(t, 'abutment:body', ab, d0, d1, -0.3, WD + 0.3, -3.6, (d) => deckY(d) - 0.05, 11 + i);
    t.add('abutment:road', skew(d0, d1, 0.05, WD - 0.05, deckY(d0) - 0.05, deckY(d1) - 0.05, deckY(d0), deckY(d1)), '#9a866a', ab);
    t.add('abutment:plinth', skew(d0, d1, -0.42, WD + 0.42, -3.6, -3.6, WATER + 0.5, WATER + 0.5), STONE_DARK, ab);
  }
  const parapet = (name: string, d0: number, d1: number, w0: number) => {
    const n = Math.max(1, Math.round((d1 - d0) / 1.4));
    for (let i = 0; i < n; i++) {
      const e0 = lerp(d0, d1, i / n);
      const e1 = lerp(d0, d1, (i + 1) / n);
      t.add(name, skew(e0, e1, w0, w0 + 0.35, deckY(e0) - 0.05, deckY(e1) - 0.05, deckY(e0) + 0.9, deckY(e1) + 0.9), STONES[(i * 3 + Math.round(d0)) % STONES.length], ab);
    }
    t.add(`${name}:coping`, skew(d0, d1, w0 - 0.05, w0 + 0.4, deckY(d0) + 0.9, deckY(d1) + 0.9, deckY(d0) + 0.99, deckY(d1) + 0.99), STONE_LIGHT, ab);
  };
  parapet('parapet-right-a', AB0, 8, -0.3);
  parapet('parapet-right-b', 8, 17.75, -0.3);
  parapet('parapet-right-c', 19.15, AB1, -0.3);
  parapet('parapet-left-a', AB0, 8, WD - 0.05);
  parapet('parapet-left-b', 8, ND, WD - 0.05);
  parapet('parapet-left-c', ND, AB1, WD - 0.05);
  for (const d of [AB0, 12.4, AB1 - 0.9]) {
    for (const w of [-0.5, WD + 0.3]) t.add('abutment:pilaster', skew(d, d + 0.9, w, w + 0.2, -3.6, -3.6, deckY(d) + 0.2, deckY(d + 0.9) + 0.2), STONE_LIGHT, ab);
  }
  const going = (STAIR1 - STAIR0) / STEPS;
  const rise = LAND_Y / STEPS;
  for (let i = 0; i < STEPS; i++) {
    const d0 = STAIR0 + i * going;
    t.add(`stair:step-${i}`, skew(d0, d0 + going, STAIR_W0, STAIR_W1, -3.6, -3.6, (i + 1) * rise, (i + 1) * rise), i % 2 ? STONE_LIGHT : '#978d7b', ab);
  }
  masonry(t, 'stair:landing', ab, STAIR1, AB1, STAIR_W0, STAIR_W1, -3.6, () => LAND_Y - 0.06, 31);
  t.add('stair:landing-flags', skew(STAIR1, AB1, STAIR_W0, STAIR_W1, LAND_Y - 0.06, LAND_Y - 0.06, LAND_Y, LAND_Y), STONE_LIGHT, ab);
  masonry(t, 'stair:string', ab, STAIR0, AB1, STAIR_W0 - 0.22, STAIR_W0, -3.6, (d) => 0.25 + (LAND_Y * clamp01((d - STAIR0) / (STAIR1 - STAIR0))), 32);
  // timber handrail on the river side of the stair and around the landing
  const hw = STAIR_W0 - 0.11;
  const hy = (d: number) => (d <= STAIR1 ? (LAND_Y * (d - STAIR0)) / (STAIR1 - STAIR0) : LAND_Y) + 0.25;
  const hp = (d: number, up: number, w = hw): V3 => [railX(d) - w, hy(d) + up, -d];
  const stops = [STAIR0, 10.6, 12, 13.4, 14.8, 16.2, STAIR1, 19, AB1 - 0.12];
  stops.forEach((d, i) => {
    a.limb(`handrail:post-${i}`, hp(d, 0), hp(d, 0.82), 0.05, 0.045, TIMBER, ab);
    if (i + 1 < stops.length) {
      a.limb(`handrail:top-${i}`, hp(d, 0.78), hp(stops[i + 1], 0.78), 0.045, 0.045, TIMBER, ab);
      a.limb(`handrail:mid-${i}`, hp(d, 0.4), hp(stops[i + 1], 0.4), 0.03, 0.03, TIMBER, ab);
    }
  });
  const fr = AB1 - 0.12;
  a.limb('handrail:front-post', hp(fr, 0, -0.42), hp(fr, 0.82, -0.42), 0.05, 0.045, TIMBER, ab);
  a.limb('handrail:front', hp(fr, 0.78), hp(fr, 0.78, -0.42), 0.045, 0.045, TIMBER, ab);
  a.limb('handrail:front-mid', hp(fr, 0.4), hp(fr, 0.4, -0.42), 0.03, 0.03, TIMBER, ab);
  for (const w of [0, WD]) {
    const x = railX(ND) - w;
    t.add('near-pedestal', skew(ND - 0.6, ND + 0.6, w - 0.6, w + 0.6, deckY(ND) - 0.05, deckY(ND) - 0.05, deckY(ND) + 0.13, deckY(ND) + 0.13), STONE_LIGHT, ab);
    pylon(t, w ? 'near-pylon-left' : 'near-pylon-right', ab, x, deckY(ND) + 0.13, -ND, tipY - colTop, null);
  }
  a.limb('near-crossbar-upper', [railX(ND), nearTipY - 0.22, -ND], [railX(ND) - WD, nearTipY - 0.22, -ND], 0.07, 0.07, IRON, ab);
  a.limb('near-crossbar-lower', [railX(ND), nearTipY - 0.6, -ND], [railX(ND) - WD, nearTipY - 0.6, -ND], 0.05, 0.05, IRON, ab);
  // back stays from the near pylons to anchor blocks on the abutment
  for (const w of [0, WD]) {
    const anchor: V3 = [railX(9) - w, deckY(9) + 0.95, -9];
    a.limb('back-stay', [railX(ND) - w, nearTipY - 0.2, -ND], anchor, 0.045, 0.045, IRON, ab);
    a.box('anchor-block', [anchor[0], anchor[1] - 0.1, anchor[2]], [0.6, 0.5, 0.9], STONE_DARK, ab);
  }
}

/* ------------------------------------------------------------------ painted far bank and boats */

const CREAM_D = 110;
const POPLAR_D = 112;
const WHITE_D = 106;
const ROUND_D = 96;


function buildFarBank(a: AtelierContext): void {
  const far = (name: string, outline: Ring, depth: number, thickness: number, color: string, shape: 'hard' | 'foliage' | 'rounded' = 'hard') =>
    a.relief({ name, outline, depth, thickness, color, shape, base: false });
  far('cream-building', T.creamBuilding, CREAM_D, 6, '#b3a487');
  far('poplar', T.poplar, POPLAR_D, 5, '#5d5c4d', 'foliage');
  a.erase(T.poplar, 18);
  far('garden-trees', T.gardenTrees, 96, 6, '#4f6148', 'foliage');
  far('right-house', T.rightHouse, 80, 7, '#c2b594');
  far('white-building', T.whiteBuilding, WHITE_D, 5, '#b9b2a8');
  far('annex', T.annex, 76, 7, '#a89a80');
  far('round-tree', T.roundTree, ROUND_D, 5, '#4d5f4a', 'foliage');
  const house = far('main-house', T.mainHouse, 72, 8, '#c8b891');
  a.mark('chimney', house, a.pixel(0.5875, 0.318647, 72.4));
  far('boathouse', T.boathouse, 64, 5, '#a17a5a');
  far('toll-kiosk', T.kiosk, 63, 4, '#8d837b');
  far('bank-pair', T.bankPair, 62, 0.45, '#5a6670', 'rounded');
  far('seated-pair', T.seatedPair, 59, 0.5, '#4f6f95', 'rounded');
  // every hull floats where its own painted waterline meets the river
  const afloat = (outline: Ring): number => {
    let u = 0;
    let v = 0;
    for (const p of outline) {
      u += p[0] / outline.length;
      v = Math.max(v, p[1]);
    }
    return -a.fromGround(u, v - 0.004).z;
  };
  T.farBoats.forEach((outline, i) => {
    const depth = i === 1 ? 57.6 : afloat(outline) - 0.35;
    const boat = far(`far-boat-${i + 1}`, outline, depth, 1.1, T.farBoatColors[i], 'rounded');
    if (i === 5) a.mark('boat', boat, a.pixel(0.548214, 0.712825, depth - 0.3));
  });

  // the rowing party beside the pier
  const row = afloat(T.skiffHull) - 0.4;
  a.relief({ name: 'rowing-boat', outline: T.skiffHull, depth: row, thickness: 1.25, color: '#51605a', shape: 'rounded', base: false });
  a.relief({ name: 'standing-man', outline: T.standingMan, depth: row + 0.1, thickness: 0.4, color: '#232325', shape: 'rounded', base: false });
  a.relief({ name: 'seated-grey', outline: T.seatedGrey, depth: row + 0.05, thickness: 0.45, color: '#5b5653', shape: 'rounded', base: false });
  a.relief({ name: 'seated-blue', outline: T.seatedBlue, depth: row, thickness: 0.45, color: '#4b6a88', shape: 'rounded', base: false });
}

/* ------------------------------------------------------------------ near bank ground */

const dist2seg = (x: number, z: number, p: [number, number], q: [number, number]) => {
  const ex = q[0] - p[0];
  const ez = q[1] - p[1];
  const k = clamp01(((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez));
  return Math.hypot(p[0] + ex * k - x, p[1] + ez * k - z);
};
const TRACKS: Array<{ pts: [number, number][]; half: number }> = [
  { pts: [[-80, 2.4], [-30, 1.4], [-14, 1.8], [0, 1.2], [14, 2.2], [40, 1.6], [80, 3]], half: 1.15 }, // towpath
  { pts: [[-1, 0.6], [-6, -2.6], [-11.6, -6.6], [-13.5, -9.4]], half: 0.6 }, // to the stair
  { pts: [[-0.6, 0.2], [-3.2, -5.5], [-6.2, -9.5], [-8.6, -14.6]], half: 0.45 }, // to the strand
  { pts: [[-14, 1.8], [-19.6, 8], [-20.4, 21]], half: 0.8 }, // to the foot of the ramp
  { pts: [[6.8, 2], [6.8, 8]], half: 0.7 }, // to the garden gate
];
function trackMask(x: number, z: number): number {
  let m = 0;
  for (const t of TRACKS) {
    for (let i = 0; i + 1 < t.pts.length; i++) m = Math.max(m, 1 - s01((dist2seg(x, z, t.pts[i], t.pts[i + 1]) - t.half * 0.6) / (t.half * 0.8)));
  }
  // the road on the ramp
  const d = -z;
  if (d < 8.5 && d > -23) {
    const w = railX(d) - x;
    m = Math.max(m, s01((w - 0.2) / 0.5) * s01((WD - 0.2 - w) / 0.5));
  }
  return m;
}

function buildLand(t: Tools): void {
  const axis = (lo: number, hi: number, fineLo: number, fineHi: number) => {
    const out: number[] = [];
    for (let v = lo; v < hi; ) {
      out.push(v);
      v += v >= fineLo && v < fineHi ? 0.5 : 2;
    }
    out.push(hi);
    return out;
  };
  const xs = axis(-82, 82, -34, 30);
  const zs = axis(-23, 82, -23, 28);
  const pos: number[] = [];
  const col: number[] = [];
  const grassA = new THREE.Color('#6f7a4e');
  const grassB = new THREE.Color('#8b9654');
  const grassC = new THREE.Color('#55653f');
  const earth = new THREE.Color('#a48a69');
  const sand = new THREE.Color('#8f7b62');
  const mud = new THREE.Color('#6d6452');
  const c = new THREE.Color();
  const ys: number[] = [];
  for (const z of zs) {
    for (const x of xs) {
      const y = land(x, z);
      ys.push(y);
      pos.push(x, y + 0.02, z);
      const n = noise2(x * 0.35, z * 0.35);
      const n2 = noise2(x * 1.7 + 9, z * 1.7);
      c.copy(grassA).lerp(grassB, s01((n - 0.35) / 0.4)).lerp(grassC, s01((n2 - 0.55) / 0.35) * 0.7);
      c.lerp(sand, s01((noise2(x * 0.22 + 4, z * 0.5) - 0.68) / 0.15) * 0.75);
      c.lerp(earth, trackMask(x, z) * (0.75 + 0.25 * n2));
      c.lerp(mud, s01((WATER + 0.75 - y) / 0.6));
      c.multiplyScalar(0.92 + 0.16 * hash2(x * 3.1, z * 2.7));
      col.push(c.r, c.g, c.b);
    }
  }
  const idx: number[] = [];
  const nx = xs.length;
  for (let j = 0; j + 1 < zs.length; j++) {
    for (let i = 0; i + 1 < nx; i++) {
      const k = j * nx + i;
      if (Math.max(ys[k], ys[k + 1], ys[k + nx], ys[k + nx + 1]) < WATER - 0.5) continue;
      idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = t.a.material('#ffffff');
  m.vertexColors = true;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -4;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'near-bank';
  mesh.receiveShadow = true;
  t.a.scene.add(mesh);
}

/** Reeds along the water's edge and tufts on the bank, merged into one mesh. */
function buildReeds(t: Tools): void {
  const rnd = seeded(1872);
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const blade = (x: number, y: number, z: number, h: number, hue: string) => {
    const ang = rnd() * Math.PI;
    const wx = Math.cos(ang) * 0.035;
    const wz = Math.sin(ang) * 0.035;
    const lx = (rnd() - 0.5) * h * 0.5;
    const lz = (rnd() - 0.5) * h * 0.5;
    pos.push(x - wx, y, z - wz, x + wx, y, z + wz, x + lx, y + h, z + lz);
    c.set(hue).multiplyScalar(0.8 + 0.4 * rnd());
    for (let i = 0; i < 3; i++) col.push(c.r * (i === 2 ? 1.25 : 0.8), c.g * (i === 2 ? 1.25 : 0.8), c.b * (i === 2 ? 1.1 : 0.8));
  };
  for (let x = -40; x < 46; x += 0.3) {
    const zx = shoreZ(x);
    const d = -zx;
    const w = railX(d) - x;
    if (w > -2.6 && w < WD + 0.9) continue;
    if (rnd() < 0.35) continue;
    const tall = Math.abs(x) < 7 ? 0.5 : 0.95;
    for (let i = 0; i < 5; i++) {
      const bx = x + (rnd() - 0.5) * 0.4;
      const bz = zx + rnd() * 1.1 - 0.15;
      blade(bx, land(bx, bz) - 0.05, bz, tall * (0.5 + 0.5 * rnd()), rnd() < 0.3 ? '#8f9a52' : '#5f7440');
    }
  }
  for (let i = 0; i < 1500; i++) {
    const x = -36 + rnd() * 76;
    const z = -11 + rnd() * 30;
    if (trackMask(x, z) > 0.2 || !bounded(x, z) || land(x, z) < WATER + 0.6) continue;
    if (z < -2.5 && Math.abs(x) < 0.47 * -z + 0.5) continue; // keep the painter's foreground clear
    const low = Math.abs(x) < 5 && z < -2;
    for (let k = 0; k < 4; k++) blade(x + (rnd() - 0.5) * 0.25, land(x, z), z + (rnd() - 0.5) * 0.25, low ? 0.14 : 0.16 + 0.22 * rnd(), k === 0 && rnd() < 0.25 ? '#d8cfa0' : '#74834c');
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = t.a.material('#ffffff');
  m.vertexColors = true;
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'reeds';
  mesh.castShadow = true;
  t.a.scene.add(mesh);
}

/* ------------------------------------------------------------------ near bank furniture */

/** Open clinker skiff with thwarts and two shipped oars, bow toward local -Z. */
function skiff(t: Tools, name: string, x: number, y: number, z: number, yaw: number, roll: number, hull: string, inside: string): THREE.Group {
  const g = t.a.group(name);
  g.position.set(x, y, z);
  g.rotation.set(0, yaw, roll);
  const L = 4.3;
  const N = 14;
  const prof = (k: number) => {
    const f = k / N;
    const b = 0.68 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + f * 0.8)), 0.55) * (f > 0.93 ? 0.85 : 1);
    const sheer = 0.46 + 0.16 * Math.pow(Math.abs(f - 0.55) * 1.8, 2);
    return { zc: -L / 2 + f * L, b, sheer };
  };
  const ring = (k: number, inset: number) => {
    const { zc, b, sheer } = prof(k);
    const bb = Math.max(0.02, b - inset);
    return [V(-bb, sheer, zc), V(-bb * 0.86, 0.2 + inset, zc), V(-bb * 0.45, 0.03 + inset, zc), V(0, inset, zc), V(bb * 0.45, 0.03 + inset, zc), V(bb * 0.86, 0.2 + inset, zc), V(bb, sheer, zc)];
  };
  const shell = (inset: number, color: string, inward: boolean) => {
    const faces: THREE.Vector3[][] = [];
    for (let k = 0; k < N; k++) {
      const r0 = ring(k, inset);
      const r1 = ring(k + 1, inset);
      for (let i = 0; i < 6; i++) faces.push([r0[i], r0[i + 1], r1[i + 1], r1[i]]);
    }
    const geo = facets(faces, inward ? V(0, -40, 0) : V(0, 0.6, 0));
    t.add(`${name}:${inward ? 'inside' : 'hull'}`, geo, color, g);
  };
  shell(0, hull, false);
  shell(0.03, inside, true);
  t.add(`${name}:transom`, facets([ring(N, 0)], V(0, 0.3, 0)), hull, g);
  for (const s of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= N; k++) {
      const { zc, b, sheer } = prof(k);
      pts.push(V(s * b, sheer + 0.01, zc));
    }
    rods(t.a, `${name}:gunwale`, pts, 0.028, '#3d342c', g);
    t.a.limb(`${name}:oar`, [s * 0.3, 0.42, -1.2], [s * 0.38, 0.5, 1.75], 0.025, 0.025, '#b79b6c', g);
    t.a.box(`${name}:oar-blade`, [s * 0.295, 0.415, -1.45], [0.13, 0.025, 0.55], '#b79b6c', g);
  }
  for (const f of [0.3, 0.55, 0.8]) {
    const { zc, b } = prof(Math.round(f * N));
    t.a.box(`${name}:thwart`, [0, 0.33, zc], [b * 1.9, 0.035, 0.22], '#a08660', g);
  }
  return g;
}

function house(t: Tools, name: string, x0: number, z0: number, x1: number, z1: number, wallH: number, rise: number, wall: string, roof: string, shutter: string, base = 0, front: 1 | -1 = -1): void {
  const a = t.a;
  const g = a.group(name);
  g.position.y = base;
  const zf = front < 0 ? z0 : z1;
  const cx = (x0 + x1) / 2;
  a.box(`${name}:walls`, [cx, wallH / 2, (z0 + z1) / 2], [x1 - x0, wallH, z1 - z0], wall, g);
  a.box(`${name}:plinth`, [cx, 0.25, (z0 + z1) / 2], [x1 - x0 + 0.12, 0.5, z1 - z0 + 0.12], '#8f8371', g);
  a.box(`${name}:cornice`, [cx, wallH - 0.1, (z0 + z1) / 2], [x1 - x0 + 0.2, 0.16, z1 - z0 + 0.2], '#e2d6b6', g);
  t.add(`${name}:roof`, gable(x0 - 0.35, x1 + 0.35, z0 - 0.35, z1 + 0.35, wallH, rise), roof, g);
  a.box(`${name}:chimney`, [x0 + 1.1, wallH + rise * 0.85, (z0 + z1) / 2 + 0.6], [0.6, rise * 1.1, 0.5], '#9c7a62', g);
  a.box(`${name}:chimney-pot`, [x0 + 1.1, wallH + rise * 1.45, (z0 + z1) / 2 + 0.6], [0.3, 0.3, 0.26], '#b0573c', g);
  const n = Math.max(2, Math.floor((x1 - x0) / 2.6));
  for (let floor = 0; floor < (wallH > 4.4 ? 2 : 1); floor++) {
    for (let i = 0; i < n; i++) {
      const x = x0 + ((i + 0.5) * (x1 - x0)) / n;
      const y = 1.6 + floor * 2.7;
      const door = floor === 0 && i === Math.floor(n / 2);
      if (door) {
        a.box(`${name}:door`, [x, 1.05, zf + front * 0.03], [0.95, 2.1, 0.08], shutter, g);
        a.box(`${name}:step`, [x, 0.09, zf + front * 0.3], [1.4, 0.18, 0.5], '#a39986', g);
        continue;
      }
      a.box(`${name}:window`, [x, y, zf + front * 0.02], [0.8, 1.25, 0.06], '#3c4148', g);
      a.box(`${name}:sill`, [x, y - 0.68, zf + front * 0.06], [1.0, 0.08, 0.16], '#e2d6b6', g);
      for (const s of [-1, 1]) a.box(`${name}:shutter`, [x + s * 0.63, y, zf + front * 0.05], [0.42, 1.3, 0.05], shutter, g);
    }
  }
  if (base === 0) a.rectBlock(x0 - 0.2, z0 - 0.2, x1 + 0.2, z1 + 0.2);
}

/** Plane tree by the garden wall: trunk, five boughs with forks, crown in clusters at different heights. */
function planeTree(t: Tools, x: number, z: number): void {
  const a = t.a;
  const g = a.group('plane-tree');
  g.position.set(x, 0, z);
  const bark = '#8c8370';
  a.limb('plane-tree:trunk', [0, 0, 0], [0.15, 3.4, 0.1], 0.36, 0.25, bark, g);
  a.limb('plane-tree:flare', [0, 0, 0], [0, 0.5, 0], 0.5, 0.34, bark, g);
  const boughs: Array<[V3, number]> = [[[2.6, 6.6, 0.6], 2.1], [[-2.3, 7.2, 1.2], 2.3], [[0.6, 8.6, -1.6], 2.5], [[-0.9, 6.3, -2.6], 1.9], [[1.2, 7.6, 2.6], 2.0]];
  const rnd = seeded(77);
  // crown: the same clustered masses, built as one merged, broken mass of leaf clumps with
  // gaps through which the boughs show (one draw call instead of forty smooth ellipsoids)
  const masses: Array<{ center: V3; radius: V3 }> = [];
  boughs.forEach(([end, r], i) => {
    const fork: V3 = [end[0] * 0.55, 3.3 + (end[1] - 3.3) * 0.55, end[2] * 0.55];
    a.limb(`plane-tree:bough-${i}`, [0.15, 3.3, 0.1], fork, 0.2, 0.12, bark, g);
    a.limb(`plane-tree:branch-${i}a`, fork, end, 0.12, 0.05, bark, g);
    const off: V3 = [end[0] * 1.25 + (rnd() - 0.5), end[1] - 0.9, end[2] * 1.25 + (rnd() - 0.5)];
    a.limb(`plane-tree:branch-${i}b`, fork, off, 0.09, 0.04, bark, g);
    masses.push({ center: end, radius: [r, r * 0.72, r * 0.95] });
    masses.push({ center: off, radius: [r * 0.7, r * 0.5, r * 0.7] });
    masses.push({ center: [end[0] * 0.7, end[1] + r * 0.55, end[2] * 0.7], radius: [r * 0.6, r * 0.45, r * 0.6] });
    for (let k = 0; k < 5; k++) {
      const ang = rnd() * Math.PI * 2;
      const rr = r * (0.75 + 0.3 * rnd());
      const s = r * (0.3 + 0.2 * rnd());
      masses.push({ center: [end[0] + Math.cos(ang) * rr, end[1] + (rnd() - 0.4) * r, end[2] + Math.sin(ang) * rr], radius: [s, s * 0.75, s] });
    }
  });
  const leafMat = a.material('#ffffff');
  leafMat.vertexColors = true;
  leafMat.side = THREE.DoubleSide;
  t.add('plane-tree:crown', leafCrown(masses, '#7d9549', 'plane-tree'), leafMat, g);
  a.block(x, z, 0.4);
}

function buildNearBank(t: Tools): void {
  const a = t.a;
  buildLand(t);
  buildReeds(t);

  // moored skiff below the abutment, with mooring posts on the strand
  skiff(t, 'moored-skiff', -9.9, WATER - 0.12, -19.6, 0.12, 0.03, '#3f6b58', '#8fa18a');
  const posts: Array<[number, number]> = [[-9.2, -16.9], [-10.6, -17.6], [-7.6, -14.9]];
  posts.forEach(([x, z], i) => {
    a.limb(`mooring-post-${i}`, [x, land(x, z) - 0.3, z], [x + 0.04, land(x, z) + 0.75, z], 0.075, 0.06, '#5d5146', a.scene);
    a.block(x, z, 0.08);
  });
  a.limb('mooring-line', [-9.2, land(-9.2, -16.9) + 0.6, -16.9], [-9.75, WATER + 0.36, -17.6], 0.012, 0.012, '#c9bfa6', a.scene);

  // skiff hauled out on the grass downstream, fence along the top of the bank
  const hx = 9.5;
  const hz = -7.4;
  skiff(t, 'hauled-skiff', hx, land(hx, hz) + 0.02, hz, 1.15, 0.2, '#b06a30', '#c9b48c');
  a.block(hx, hz, 1.2);
  let prev: V3 | null = null;
  for (let i = 0; i < 9; i++) {
    const x = 5.5 + i * 2.6;
    const z = -3.4 - 0.25 * Math.sin(i * 1.3);
    const y = land(x, z);
    a.limb(`fence-post-${i}`, [x, y - 0.2, z], [x, y + 0.85, z], 0.05, 0.045, '#74685a', a.scene);
    const top: V3 = [x, y + 0.72, z];
    if (prev) a.limb(`fence-rail-${i}`, prev, top, 0.03, 0.03, '#74685a', a.scene);
    prev = top;
    a.block(x, z, 0.06);
  }

  // bench on the towpath
  const bench = a.group('bench');
  bench.position.set(3.4, 0, 3.6);
  a.box('bench:seat', [0, 0.45, 0], [1.7, 0.06, 0.42], TIMBER, bench);
  a.box('bench:back', [0, 0.82, 0.2], [1.7, 0.3, 0.05], TIMBER, bench);
  for (const s of [-0.7, 0.7]) {
    a.box('bench:leg', [s, 0.22, 0], [0.08, 0.45, 0.4], '#4a4037', bench);
    a.limb('bench:stay', [s, 0.45, 0.2], [s, 0.98, 0.22], 0.03, 0.03, '#4a4037', bench);
  }
  a.rectBlock(2.5, 3.3, 4.3, 3.9);

  // garden wall with gate, two houses, trees
  const wallZ = 8.6;
  const wall = a.group('garden-wall');
  const run = (x0: number, x1: number) => {
    const n = Math.round((x1 - x0) / 1.15);
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < n + (row % 2); i++) {
        const xa = Math.max(x0, x0 + ((i - (row % 2 ? 0.5 : 0)) * (x1 - x0)) / n);
        const xb = Math.min(x1, x0 + ((i + 1 - (row % 2 ? 0.5 : 0)) * (x1 - x0)) / n);
        a.box('garden-wall:stone', [(xa + xb) / 2, 0.2125 + row * 0.425, wallZ], [xb - xa, 0.425, 0.4], STONES[Math.abs(i * 7 + row * 3 + Math.round(x0)) % STONES.length], wall);
      }
    }
    a.box('garden-wall:coping', [(x0 + x1) / 2, 1.76, wallZ], [x1 - x0, 0.12, 0.52], '#b3a78f', wall);
    a.rectBlock(x0, wallZ - 0.2, x1, wallZ + 0.2);
  };
  run(-4, 6);
  run(7.6, 26);
  for (const x of [6, 7.6]) {
    a.box('garden-wall:pillar', [x, 1.05, wallZ], [0.5, 2.1, 0.5], '#a89c85', wall);
    a.box('garden-wall:pillar-cap', [x, 2.16, wallZ], [0.62, 0.14, 0.62], '#c0b59d', wall);
  }
  a.box('garden-gate', [6.8, 0.95, wallZ - 0.05], [1.1, 1.75, 0.07], '#2f7a4a', wall);
  for (const y of [0.4, 1.5]) a.box('garden-gate:ledge', [6.8, y, wallZ - 0.1], [1.1, 0.1, 0.04], '#235c38', wall);
  a.rectBlock(6, wallZ - 0.2, 7.6, wallZ + 0.2);
  house(t, 'house-cream', 9.5, 11.5, 18.5, 17.5, 5.6, 2.3, '#d6c8a2', '#8a6f5c', '#a0603a');
  house(t, 'house-grey', 21, 10.5, 27, 15.5, 3.6, 1.9, '#cfc6b2', '#70707a', '#7f86a0');
  planeTree(t, 3.4, 6.9);
  a.tree('lime-tree', -6.5, 11.5, 9, '#5f7a45', 'broadleaf');
  a.tree('garden-tree', 14, 21.5, 11, '#55703f', 'broadleaf');
  a.tree('bank-willow', 15.5, -4.6, 7.5, '#7d9150', 'broadleaf');
  a.tree('bank-alder', 24, -2.5, 9.5, '#5c7340', 'broadleaf');
  a.tree('ramp-poplar-a', -25.5, 4, 15, '#5d6a45', 'cypress');
  a.tree('ramp-poplar-b', -27, 13, 17, '#657448', 'cypress');
  a.tree('upstream-tree', -30, -6, 10, '#627a44', 'broadleaf');

  // stone kerbs along the ramp road
  for (const w of [-0.12, WD - 0.1]) {
    for (let d = -19; d < AB0; d += 2.1) {
      const e = Math.min(AB0, d + 1.7);
      t.add('ramp-kerb', skew(d, e, w, w + 0.22, deckY(d) - 0.2, deckY(e) - 0.2, deckY(d) + 0.28, deckY(e) + 0.28), d % 4.2 < 2 ? STONE_LIGHT : STONE, a.scene);
    }
  }
}

/* ------------------------------------------------------------------ the river and far bank beyond the painted frame */

function inRing(r: Ring, u: number, v: number): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if (r[i][1] > v !== r[j][1] > v && u < ((r[j][0] - r[i][0]) * (v - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
  }
  return inside;
}

/**
 * 1 where the painter could not see the ground: outside the frame, or behind the pier
 * and the near span. There the painting has no paint of its own, so the river and the
 * far bank are laid as real coloured surfaces; elsewhere the painting stays untouched.
 */
function unseen(a: AtelierContext, p: THREE.Vector3): number {
  const q = a.project(p);
  if (!q) return 1;
  const out = Math.max(-q.u, q.u - 1, q.v - 1);
  if (out > 0) return s01(out / 0.035);
  const m = 0.012;
  for (const [du, dv] of [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]]) {
    if (!inRing(T.pier, q.u + du, q.v + dv) && !inRing(T.deckNear, q.u + du, q.v + dv)) return 0;
  }
  return 1;
}

function steps(lo: number, hi: number, step: (v: number) => number): number[] {
  const out: number[] = [];
  for (let v = lo; v < hi; v += step(v)) out.push(v);
  out.push(hi);
  return out;
}

function sheet(t: Tools, name: string, xs: number[], zs: number[], lift: number, paint: (x: number, z: number, y: number, c: THREE.Color) => boolean): void {
  const a = t.a;
  const pos: number[] = [];
  const col: number[] = [];
  const keep: boolean[] = [];
  const c = new THREE.Color();
  const p = new THREE.Vector3();
  for (const z of zs) {
    for (const x of xs) {
      const y = a.ground(x, z);
      p.set(x, y + lift, z);
      pos.push(p.x, p.y, p.z);
      const ok = Math.hypot(x, z) < 117.5 && paint(x, z, y, c);
      const alpha = ok ? unseen(a, p) : 0;
      keep.push(alpha > 0.002);
      col.push(c.r, c.g, c.b, alpha);
    }
  }
  const idx: number[] = [];
  const nx = xs.length;
  for (let j = 0; j + 1 < zs.length; j++) {
    for (let i = 0; i + 1 < nx; i++) {
      const k = j * nx + i;
      if (!(keep[k] || keep[k + 1] || keep[k + nx] || keep[k + nx + 1])) continue;
      idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.transparent = true;
  m.depthWrite = false;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -4;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  a.scene.add(mesh);
}

function buildFarWorld(t: Tools): void {
  const a = t.a;

  /* ----- the river where the painting has none: broken blue, pale glints, green reflections ----- */
  const blue = new THREE.Color('#6f93b8');
  const pale = new THREE.Color('#b4c4c6');
  const glint = new THREE.Color('#e0dfcd');
  const deep = new THREE.Color('#4f6a5c');
  const slate = new THREE.Color('#566f86');
  sheet(t, 'river', steps(-118, 118, () => 1.1), steps(-58.5, -6, () => 0.42), 0.035, (x, z, y, c) => {
    if (y > WATER + 0.5 && -z < 40) return false;
    const n = noise2(x * 0.16 + 3, z * 1.25);
    const n2 = noise2(x * 0.45 + 11, z * 2.9);
    const n3 = noise2(x * 0.07, z * 0.5 + 5);
    c.copy(blue).lerp(pale, s01((n - 0.3) / 0.45)).lerp(slate, s01((n3 - 0.55) / 0.3) * 0.6);
    // banks, trees and the bridge mirrored in the shallows
    const nearBank = s01((7 - (z - shoreZ(x))) / 7);
    const farShore = s01((-z - 47) / 8);
    const under = s01((3.2 - Math.abs(railX(-z) - WD / 2 - x)) / 2.5) * 0.8;
    c.lerp(deep, Math.max(nearBank * 0.75, farShore * 0.7, under) * (0.55 + 0.45 * n2));
    c.lerp(glint, s01((n2 - 0.7) / 0.12) * (0.75 - 0.4 * farShore));
    c.multiplyScalar(0.93 + 0.14 * hash2(x * 1.3, z * 4.1));
    return true;
  });

  /* ----- far bank ground outside the painted view ----- */
  const sun = new THREE.Color('#86a058');
  const turf = new THREE.Color('#6c7a4f');
  const dry = new THREE.Color('#bfa27c');
  const lane = new THREE.Color('#cfc0a0');
  sheet(t, 'far-bank', steps(-118, 118, (x) => (x > -46 && x < -6 ? 0.8 : 1.6)), steps(-118, -54.5, () => 1.2), 0.07, (x, z, y, c) => {
    if (y < WATER + 0.12) return false;
    const n = noise2(x * 0.11, z * 0.3);
    c.copy(sun).lerp(turf, s01((n - 0.3) / 0.4)).lerp(dry, s01((noise2(x * 0.2 + 7, z * 0.45) - 0.62) / 0.14) * 0.8);
    c.lerp(lane, s01((2.2 - Math.abs(-z - 71 - 2 * Math.sin(x * 0.03))) / 1.2) * 0.85);
    c.multiplyScalar(0.92 + 0.16 * hash2(x * 2.3, z * 1.9));
    return true;
  });

  /* ----- what stood behind the painted tops: walls down to the ground, trunks, lower foliage ----- */
  const span = (r: Ring, depth: number) => {
    let u0 = 1;
    let u1 = 0;
    let vb = 0;
    for (const [u, v] of r) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      vb = Math.max(vb, v);
    }
    const l = a.pixel(u0, vb, depth);
    const r1 = a.pixel(u1, vb, depth);
    return { x0: l.x, x1: r1.x, y: l.y, g: a.ground((l.x + r1.x) / 2, -depth) };
  };
  const body = (name: string, r: Ring, depth: number, deep2: number, wall: string, trim = 0.5) => {
    const s = span(r, depth);
    const w = s.x1 - s.x0 - trim;
    const h = s.y - s.g + 3.6;
    const cx = (s.x0 + s.x1) / 2;
    const zc = -(depth + deep2 / 2 + 0.3);
    a.box(`${name}:walls`, [cx, s.g - 0.6 + h / 2, zc], [w, h, deep2], wall, a.scene);
    a.box(`${name}:plinth`, [cx, s.g + 0.4, zc], [w + 0.3, 1.2, deep2 + 0.3], '#8f8371', a.scene);
    const cols = Math.max(2, Math.floor(w / 3));
    for (let floor = 0; floor * 3 + 3.2 < h - 1.5; floor++) {
      for (let i = 0; i < cols; i++) {
        const x = cx - w / 2 + ((i + 0.5) * w) / cols;
        a.box(`${name}:window`, [x, s.g + 2.2 + floor * 3, zc + deep2 / 2 + 0.03], [0.9, 1.5, 0.08], '#4b4e55', a.scene);
        for (const k of [-1, 1]) a.box(`${name}:shutter`, [x + k * 0.72, s.g + 2.2 + floor * 3, zc + deep2 / 2 + 0.05], [0.5, 1.55, 0.06], '#8a8f9c', a.scene);
      }
    }
  };
  body('cream-building', T.creamBuilding, CREAM_D, 5.4, '#c2b391');
  body('white-building', T.whiteBuilding, WHITE_D, 4.4, '#c5beb2');
  // poplar: the foliage runs on down behind the kiosk to a short trunk
  const pop = span(T.poplar, POPLAR_D);
  const px = (pop.x0 + pop.x1) / 2;
  const pz = -(POPLAR_D + 2);
  a.limb('poplar:trunk', [px, pop.g - 0.5, pz], [px, pop.g + 4, pz], 0.6, 0.45, '#5c5347', a.scene);
  const ph = pop.y - pop.g;
  const sprays: Array<[number, number, number, number, string]> = [
    [0, 0.82, 2.9, 0.3, '#6b7450'], [-0.7, 0.6, 2.6, 0.26, '#5d6846'], [0.8, 0.5, 2.7, 0.25, '#727a52'], [-0.3, 0.36, 2.9, 0.22, '#566241'],
    [0.6, 0.28, 2.4, 0.2, '#69724c'], [-0.9, 0.24, 2.2, 0.18, '#5f6a48'], [0.1, 1.0, 2.6, 0.2, '#6f7850'],
  ];
  sprays.forEach(([dx, f, r, hf, color], i) => a.ellipsoid(`poplar:lower-${i}`, [px + dx, pop.g + 2 + f * ph, pz + (i % 2 ? 0.5 : -0.3)], [r, Math.max(2, hf * ph), 2.1], color, a.scene));
  // round tree: trunk and two boughs under the crown
  const rt = span(T.roundTree, ROUND_D);
  const rx = (rt.x0 + rt.x1) / 2;
  const rz = -(ROUND_D + 2);
  a.limb('round-tree:trunk', [rx, rt.g - 0.5, rz], [rx + 0.3, rt.y + 1.5, rz], 0.5, 0.3, '#5c5347', a.scene);
  a.limb('round-tree:bough-a', [rx + 0.2, rt.y - 0.5, rz], [rx - 2.2, rt.y + 3.2, rz], 0.24, 0.1, '#5c5347', a.scene);
  a.limb('round-tree:bough-b', [rx + 0.2, rt.y - 0.2, rz], [rx + 2.4, rt.y + 3.4, rz], 0.22, 0.1, '#5c5347', a.scene);
  a.ellipsoid('round-tree:under', [rx - 0.6, rt.y + 2.4, rz], [2.6, 1.6, 2.2], '#55684c', a.scene);
  a.ellipsoid('round-tree:under-b', [rx + 1.3, rt.y + 2.9, rz + 0.3], [2.1, 1.4, 2.0], '#4d5f4a', a.scene);
  // garden trees that fill the gap between the two buildings, kept under the line of the railing
  const lk = a.pixel(0.247, 0.5, 108);
  const lg = a.ground(lk.x, -108);
  const ltop = a.pixel(0.247, 0.428, 108).y;
  // the trunk stands behind the boathouse and leans in; the crown stays inside the band of the deck
  const lbot = a.pixel(0.247, 0.494, 108).y;
  const lfoot = a.pixel(0.224, 0.5, 108).x;
  const lmid = (ltop + lbot) / 2;
  a.limb('link-tree:trunk', [lfoot, lg - 0.4, -108], [lfoot, lbot + 0.3, -108], 0.4, 0.28, '#5c5347', a.scene);
  a.limb('link-tree:bough', [lfoot, lbot + 0.2, -108], [lk.x, lmid, -108], 0.24, 0.12, '#5c5347', a.scene);
  a.ellipsoid('link-tree:crown', [lk.x, lmid, -108], [2.6, (ltop - lbot) / 2, 2.4], '#55683f', a.scene);
  a.ellipsoid('link-tree:crown-b', [lk.x - 1.1, lmid + 0.5, -107.3], [1.7, (ltop - lbot) / 2 - 0.7, 1.7], '#637647', a.scene);

  /* ----- far bridge head: embankment under the road end and the kiosk; its painter-facing stone is the painting's ----- */
  const headPaint = paintOf(a, 'far-bridge-head', T.farAbutment, 60.2, '#7a6a58');
  for (let d = 60; d < 71; d += 2.75) {
    const y0 = deckY(60) - 0.02 - (d - 60) * 0.1;
    const y1 = y0 - 0.275;
    t.add('far-bridge-head', skew(d, d + 2.75, -3.8, WD + 0.8, -0.5, -0.5, y0, y1), headPaint, a.scene, true);
    t.add('far-bridge-head:road', skew(d, d + 2.75, -3.7, WD + 0.7, y0, y1, y0 + 0.03, y1 + 0.03), '#b9a685', a.scene);
  }

  /* ----- upstream village and tree line on the far bank, all outside or hidden from the painted view ----- */
  const at = (x: number, d: number) => a.ground(x, -d) - 0.25;
  // low terrace hidden behind the pier and the buildings above it
  house(t, 'far-terrace-a', -44, -105, -33, -99.5, 3.4, 1.9, '#cdbf9c', '#8a6f5c', '#8a8f9c', at(-38, 102), 1);
  house(t, 'far-terrace-b', -29.5, -104.5, -24.5, -99, 3.0, 1.8, '#d6cdb4', '#74747e', '#a0603a', at(-27, 102), 1);
  // upstream of the frame the village stands at its full height
  house(t, 'upstream-house-a', -63, -86, -52, -79, 5.6, 2.4, '#d8caa3', '#8a6f5c', '#a0603a', at(-57, 82), 1);
  house(t, 'upstream-house-b', -82, -81, -73, -75, 4.6, 2.2, '#cfc6b2', '#70707a', '#7f86a0', at(-77, 78), 1);
  house(t, 'upstream-house-c', -61, -104, -51, -97, 5.8, 2.6, '#c9bb98', '#93705a', '#2f7a4a', at(-56, 100), 1);
  house(t, 'upstream-house-d', -99, -77, -91, -71, 4.4, 2.1, '#d3c7a8', '#8a6f5c', '#a0603a', at(-95, 74), 1);
  house(t, 'downstream-house', 62, -88, 72, -81, 5.2, 2.3, '#d8caa3', '#70707a', '#7f86a0', at(67, 84), 1);
  const stand: Array<[number, number, number, string, 'broadleaf' | 'cypress']> = [
    [-47, 73, 11, '#5f7a45', 'broadleaf'], [-50, 92, 13, '#55703f', 'broadleaf'], [-68, 72, 17, '#5d6a45', 'cypress'],
    [-71, 90, 12, '#627a44', 'broadleaf'], [-66, 100, 19, '#657448', 'cypress'], [-87, 84, 13, '#5c7340', 'broadleaf'],
    [-90, 68, 10, '#6c8347', 'broadleaf'], [-53, 108, 14, '#506a3c', 'broadleaf'], [-76, 104, 18, '#5d6a45', 'cypress'],
    [-104, 62, 12, '#627a44', 'broadleaf'], [-58, 70, 9, '#7d9150', 'broadleaf'], [-40, 110, 5.5, '#5f7a45', 'broadleaf'],
    [56, 76, 12, '#5f7a45', 'broadleaf'], [78, 84, 15, '#5d6a45', 'cypress'],
    [64, 96, 13, '#55703f', 'broadleaf'], [90, 70, 11, '#627a44', 'broadleaf'],
  ];
  stand.forEach(([x, d, h, color, style], i) => a.tree(`far-tree-${i + 1}`, x, -d, h, color, style));
  // moored boats along the upstream shore, a wash-boat and a skiff in midstream
  skiff(t, 'upstream-skiff-a', -36, WATER - 0.1, -54.6, 1.3, 0, '#4a352b', '#9a8a70');
  skiff(t, 'upstream-skiff-b', -44, WATER - 0.1, -55.2, 1.75, 0, '#4f6f8f', '#a9b4b8');
  skiff(t, 'midstream-skiff', -30, WATER - 0.1, -41, 1.45, 0, '#b06a30', '#c9b48c');
  const wash = a.group('wash-boat');
  wash.position.set(-57, a.ground(-57, -54) + 0.05, -54);
  a.box('wash-boat:hull', [0, 0.35, 0], [11, 0.9, 3.2], '#5a4a3c', wash);
  a.box('wash-boat:cabin', [0, 1.7, 0], [9.6, 1.9, 2.8], '#b9a98a', wash);
  t.add('wash-boat:roof', gable(-5.2, 5.2, -1.7, 1.7, 2.65, 0.8), '#d9d3c6', wash);
  for (let i = 0; i < 6; i++) a.box('wash-boat:bay', [-4 + i * 1.6, 1.55, 1.42], [1.0, 1.1, 0.06], '#3f3a36', wash);
}

/* ------------------------------------------------------------------ spec */

const spec: AtelierSpec = {
  id: 'villeneuve-bridge',
  eye: EYE,
  fov: FOV,
  pitch: PITCH / DEG,
  kind: 'outdoor',
  sky: ['#456d8c', '#7f9bb0', '#93a6ae'],
  floor: ['#6f8284', '#56695d'],
  horizon: 0.555,
  range: 37,
  depth: 120,
  height,
  bounded,
  cast: [0.55, 0.8, 0.3],
  build(a) {
    const t = tools(a);
    buildFarBank(a);
    buildBridge(t);
    buildNearBank(t);
    buildFarWorld(t);
    paintToward(a.scene, a.eye);
  },
};

const atelier = makeAtelier(spec);

/**
 * The atelier lays its terrain while `shaping` is set, so the ground mesh is the
 * river, the banks and the earth ramp only. Afterwards height() also answers for
 * the stair, the abutment top and the timber deck, which are real geometry.
 */
export const createWorld: WorldFactory = async (scene) => {
  shaping = true;
  try {
    return await atelier(scene);
  } finally {
    shaping = false;
  }
};

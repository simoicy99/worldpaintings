import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { clamp01, ell, fbm, lmb, seeded, smooth, type V3 } from './sculpt';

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
    const rut = Math.exp(-(((x - 0.75) / 0.3) ** 2)) + Math.exp(-(((x + 0.75) / 0.3) ** 2));
    h -= 0.05 * rut * lane;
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
    lmb(a, `${name}:post`, [x, y - 0.1, z], arr(top), 0.075, 0.06, r() > 0.5 ? '#4a3b2b' : '#3e3125', parent);
    posts.push(new THREE.Vector3(x, y, z));
    tops.push(top);
  }
  for (const hgt of heights) {
    for (let i = 0; i < n; i++) {
      const a0 = posts[i].clone().setY(posts[i].y + hgt + (r() - 0.5) * 0.04);
      const a1 = posts[i + 1].clone().setY(posts[i + 1].y + hgt + (r() - 0.5) * 0.04);
      lmb(a, `${name}:rail`, arr(a0), arr(a1), 0.05, 0.045, r() > 0.5 ? '#5a4836' : '#4f4030', parent);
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
    const m = ell(a, `${name}:bark-plate`, [x + Math.cos(ang) * rr, y0 + y, z + Math.sin(ang) * rr], [0.08 + r() * 0.08, 0.12 + r() * 0.14, 0.018], tone);
    m.rotation.y = -ang + Math.PI / 2;
  }
  // root flare
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + r();
    lmb(a, `${name}:root`, [x, y0 + 0.5, z], [x + Math.cos(ang) * tr * 2.4, y0 - 0.05, z + Math.sin(ang) * tr * 2.4], tr * 0.55, tr * 0.15, '#6d6650');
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
  lmb(a, 'cart:hub', [0, 0, -0.12], [0, 0, 0.12], 0.08, 0.07, '#2c241c', g);
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * Math.PI * 2;
    lmb(a, 'cart:spoke', [0, 0, 0], [Math.cos(t) * (R - 0.05), Math.sin(t) * (R - 0.05), 0], 0.025, 0.018, '#4a3c2e', g);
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
    for (let k = -2; k <= 2; k++) lmb(a, 'cart:stake', [k * 0.6, 0.05, s * 0.64], [k * 0.6, 0.72, s * 0.66], 0.035, 0.03, '#4b3c2f', tilt);
    // shafts run forward past the front of the bed and rest on the ground
    lmb(a, 'cart:shaft', [-0.8, -0.02, s * 0.5], [2.9, -0.55, s * 0.42], 0.05, 0.04, '#5a4836', tilt);
  }
  a.box('cart:tailboard', [-1.3, 0.3, 0], [0.05, 0.42, 1.24], '#4e3f31', tilt);
  lmb(a, 'cart:axle', [0.1, -0.05, -0.85], [0.1, -0.05, 0.85], 0.05, 0.05, '#2d251d', tilt);
  // hay load: overlapping lumps of straw
  const r = seeded(77);
  for (let i = 0; i < 26; i++) {
    ell(a, 'cart:hay', [-1.1 + r() * 2.2, 0.55 + r() * 0.45, -0.45 + r() * 0.9], [0.3 + r() * 0.25, 0.22 + r() * 0.12, 0.25 + r() * 0.18], r() > 0.5 ? '#9c8550' : '#8a7444', tilt);
  }
  wheel(a, g, [0.1, R, 0.9], R, true);
  wheel(a, g, [0.1, R, -0.9], R, true);
  // fallen hay heap beside it
  for (let i = 0; i < 9; i++) ell(a, 'cart:heap', [-0.6 + r() * 1.4, 0.06, -1.5 - r() * 0.8], [0.3 + r() * 0.2, 0.14 + r() * 0.08, 0.26], r() > 0.5 ? '#8f7b4a' : '#7d6a40', g);
  // loose straws over load and heap
  for (let i = 0; i < 40; i++) {
    const sx = -1.2 + r() * 2.4;
    const sz = -0.6 + r() * 1.2;
    const sy = 0.75 + r() * 0.4;
    lmb(a, 'cart:straw', [sx, sy, sz], [sx + (r() - 0.5) * 0.5, sy + (r() - 0.3) * 0.25, sz + (r() - 0.5) * 0.5], 0.008, 0.004, '#b8a066', tilt);
  }
  return g;
}

/* ------------------------------------------------------------------ dust, grass and litter */

const col3 = new THREE.Color();

/** Fine, isotropic grit for the dust (no direction, so nothing can read as grooves). */
function gritTexture(): THREE.CanvasTexture {
  const N = 256;
  const cv = document.createElement('canvas');
  cv.width = N;
  cv.height = N;
  const g = cv.getContext('2d')!;
  const img = g.createImageData(N, N);
  const r = seeded(9);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // wrap-safe value noise: sum of random points is cheap, so use hashed lattice at two scales
      const v = 0.5 + (r() - 0.5) * 0.28;
      const k = Math.round(205 + (v - 0.5) * 120);
      const o = (y * N + x) * 4;
      img.data[o] = k + 6;
      img.data[o + 1] = k;
      img.data[o + 2] = k - 8;
      img.data[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // pebbles and crumbs of darker and paler dust
  for (let i = 0; i < 260; i++) {
    const x = r() * N;
    const y = r() * N;
    const rad = 0.5 + r() * 1.2;
    const dark = r() > 0.45;
    g.fillStyle = dark ? `rgba(80,64,44,${0.12 + r() * 0.16})` : `rgba(235,218,176,${0.25 + r() * 0.3})`;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      g.beginPath();
      g.ellipse(x + ox, y + oy, rad * (1 + r() * 0.8), rad, r() * 3, 0, 6.3);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * The worn ground of the fair as a thin draped skin laid 1 cm over the terrain,
 * everywhere the painter's frame does not already show the painted dust: a trodden
 * avenue (packed brown centre, paler dry edges, churned and trampled patches round
 * the procession's line, broken pale crusts), grassy verge and bank with bare
 * earth worn through, all in irregular noise patches over a fine isotropic grit.
 * Fades to nothing at the painted frame and toward the far rim.
 */
export function dustSkin(a: AtelierContext, R = 26, step = 0.4, fadeFrom = 21, fadeTo = 25.5, hole = 0): void {
  const n = Math.round((2 * R) / step);
  const pos: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const alive: boolean[] = [];
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    for (let k = 0; k <= n; k++) {
      const x = -R + i * step;
      const z = -R + k * step;
      // lift by how far the terrain bulges above the chord to each neighbour (convex shoulders)
      const g0 = a.ground(x, z);
      let gy = g0;
      for (const [ox, oz] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const sag = a.ground(x + ox / 2, z + oz / 2) - 0.5 * (g0 + a.ground(x + ox, z + oz));
        gy = Math.max(gy, g0 + sag);
      }
      const slope = Math.hypot(a.ground(x + 0.1, z) - a.ground(x - 0.1, z), a.ground(x, z + 0.1) - a.ground(x, z - 0.1)) / 0.2;
      const y = gy + 0.014 + 0.05 * Math.min(slope, 1.2);
      pos.push(x, y, z);
      uv.push(x / 3.2, z / 3.2);
      // visibility: not over the painted frame, fading out toward the rim
      v.set(x, y, z);
      const p = a.project(v);
      let al = 1;
      if (p) {
        const e = Math.min(p.u, 1 - p.u, 1 - p.v);
        al = smooth(0.0, 0.07, -e);
      }
      al *= 1 - smooth(fadeFrom, fadeTo, Math.hypot(x, z));
      if (hole) al *= smooth(hole - 2, hole + 1, Math.max(Math.abs(x), Math.abs(z)));
      // colour
      const avenue = Math.exp(-(((z + 8.5) / 6.5) ** 4)); // trodden band across the avenue, either side of the procession
      const churn = smooth(0.52, 0.72, fbm(x * 0.9 + 4, z * 1.1, 1.7)) * (0.35 + 0.65 * avenue);
      const crust = smooth(0.6, 0.76, fbm(x * 0.55, z * 0.55 + 9, 4.4));
      const broad = fbm(x * 0.16, z * 0.16, 8);
      c.set('#8a7552').lerp(col3.set('#9b855d'), broad);
      c.lerp(col3.set('#6a573c'), 0.55 * avenue * smooth(0.35, 0.65, fbm(x * 0.3, z * 0.3, 2)));
      c.lerp(col3.set('#5a4a33'), 0.6 * churn);
      c.lerp(col3.set('#b09a6f'), 0.55 * crust * (1 - avenue * 0.6));
      // dry weeds and thin grass toward the avenue's far edge and the lane's sides
      const weed = smooth(-15, -21, z) * 0.4 + smooth(1.5, 2.6, Math.abs(x) - 1.4) * smooth(2, 6, z) * 0.16;
      c.lerp(col3.set('#837b4a'), weed * smooth(0.35, 0.65, fbm(x * 0.5, z * 0.5, 6)));
      // grass on the verge and the bank, bare earth worn through
      const verge = smooth(VERGE.edgeX + 0.4, VERGE.edgeX - 0.5, x) * smooth(VERGE.edgeZ - 0.4, VERGE.edgeZ + 0.5, z);
      const bz = smooth(-12, -9, z) * (1 - smooth(11, 14, z));
      const bank = smooth(BANK.foot, BANK.crest, x) * bz;
      const grass = Math.max(verge, bank);
      const worn = Math.max(smooth(BANK.walk0 - 0.1, BANK.walk0 + 0.2, x) * (1 - smooth(BANK.walk1, BANK.walk1 + 0.3, x)) * 0.8, smooth(0.5, 0.7, fbm(x * 0.8, z * 0.8, 3.3)) * 0.5);
      c.lerp(col3.set('#756f3d').lerp(col3.set('#8d8447'), fbm(x * 0.6, z * 0.6, 5)), grass * (1 - worn * 0.75) * 0.72);
      col.push(c.r, c.g, c.b, al);
      alive.push(al > 0.01);
    }
  }
  const idx: number[] = [];
  const W = n + 1;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n; k++) {
      const a0 = i * W + k;
      const a1 = a0 + 1;
      const b0 = a0 + W;
      const b1 = b0 + 1;
      if (!(alive[a0] || alive[a1] || alive[b0] || alive[b1])) continue;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  const mat = a.material('#ffffff');
  mat.vertexColors = true;
  mat.transparent = true;
  mat.roughness = 1;
  mat.map = gritTexture();
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -2;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = R > 30 ? 'dust-skin-far' : 'dust-skin';
  mesh.receiveShadow = true;
  a.scene.add(mesh);
}

/**
 * Low grass in irregular clumps: each clump is a fan of flat curved blades (three
 * triangles each), 6-16 cm at rest and up to 25 cm, olive, straw and dry tones,
 * seated only inside noise patches so the verge and bank break into tufts and
 * bare earth instead of a planted grid.
 */
export function tufts(a: AtelierContext, where: Array<[number, number, number, number]>, count: number, seed = 4242, keep?: (x: number, z: number) => boolean): void {
  const variants = 3;
  const geos: THREE.BufferGeometry[] = [];
  for (let vI = 0; vI < variants; vI++) {
    const r = seeded(100 + vI * 17);
    const pos: number[] = [];
    const col: number[] = [];
    const nb = 8 + vI * 3;
    for (let b = 0; b < nb; b++) {
      const ang = r() * Math.PI * 2;
      const rad = r() * 0.045;
      const L = 0.07 + r() * 0.11;
      const w = 0.006 + r() * 0.005;
      const lean = 0.25 + r() * 0.55;
      const bx = Math.cos(ang) * rad;
      const bz = Math.sin(ang) * rad;
      const dx = Math.cos(ang);
      const dz = Math.sin(ang);
      const px = -dz;
      const pz = dx;
      const pts = [
        [bx - px * w, 0, bz - pz * w],
        [bx + px * w, 0, bz + pz * w],
        [bx + dx * L * lean * 0.3 - px * w * 0.7, L * 0.55, bz + dz * L * lean * 0.3 - pz * w * 0.7],
        [bx + dx * L * lean * 0.3 + px * w * 0.7, L * 0.55, bz + dz * L * lean * 0.3 + pz * w * 0.7],
        [bx + dx * L * lean, L * 0.93, bz + dz * L * lean],
      ];
      const shade = [0.55, 0.55, 0.85, 0.85, 1.1];
      for (const t of [
        [0, 1, 2],
        [1, 3, 2],
        [2, 3, 4],
      ]) {
        for (const q of t) {
          pos.push(...pts[q]);
          col.push(shade[q], shade[q], shade[q]);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    geos.push(g);
  }
  const palette = ['#6f7240', '#7b7c45', '#5f6638', '#8a8449', '#a49456', '#b6a468', '#6a6b3c'];
  const mat = a.material('#ffffff');
  mat.vertexColors = true;
  mat.side = THREE.DoubleSide;
  mat.roughness = 1;
  const r = seeded(seed);
  const placed: Array<{ x: number; z: number; v: number; k: number; yaw: number; col: THREE.Color; tilt: [number, number] }> = [];
  let guard = 0;
  while (placed.length < count && guard++ < count * 40) {
    const [x0, z0, x1, z1] = where[Math.floor(r() * where.length)];
    const x = x0 + r() * (x1 - x0);
    const z = z0 + r() * (z1 - z0);
    // patches: clumps seat only inside noise blobs, thinning to single tufts at their edges
    const dens = fbm(x * 0.55 + 3, z * 0.55, 2.2);
    if (r() > smooth(0.38, 0.62, dens) * 0.95 + 0.04) continue;
    if (keep && !keep(x, z)) continue;
    const base = new THREE.Color(palette[Math.floor(r() * palette.length)]);
    base.multiplyScalar(0.82 + r() * 0.3);
    placed.push({ x, z, v: Math.floor(r() * variants), k: 0.7 + r() * 0.75, yaw: r() * 6.28, col: base, tilt: [(r() - 0.5) * 0.3, (r() - 0.5) * 0.3] });
  }
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let vI = 0; vI < variants; vI++) {
    const mine = placed.filter((p) => p.v === vI);
    if (!mine.length) continue;
    const mesh = new THREE.InstancedMesh(geos[vI], mat, mine.length);
    mesh.name = 'grass-clump';
    mesh.receiveShadow = true;
    mine.forEach((p, i) => {
      q.setFromEuler(new THREE.Euler(p.tilt[0], p.yaw, p.tilt[1]));
      m4.compose(new THREE.Vector3(p.x, a.ground(p.x, p.z) - 0.015, p.z), q, new THREE.Vector3(p.k, p.k * (0.8 + r() * 0.5), p.k));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, p.col);
    });
    a.scene.add(mesh);
  }
}

/** Loose straw, hay stalks and fallen plane leaves lying flat on the trodden ground. */
export function litter(a: AtelierContext, kind: 'straw' | 'leaf', where: Array<[number, number, number, number]>, count: number, seed: number, keep?: (x: number, z: number) => boolean): void {
  const g = new THREE.BufferGeometry();
  if (kind === 'straw') {
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, -0.004, 0.09, 0, -0.004, 0.09, 0, 0.004, -0.09, 0, -0.004, 0.09, 0, 0.004, -0.09, 0, 0.004], 3));
  } else {
    // a leaf: a pointed oval of six triangles
    const pts: number[] = [];
    const ring = 6;
    for (let i = 0; i < ring; i++) {
      const t0 = (i / ring) * Math.PI * 2;
      const t1 = ((i + 1) / ring) * Math.PI * 2;
      const f = (t: number) => [Math.cos(t) * 0.05 * (1 + 0.35 * Math.cos(t)), 0, Math.sin(t) * 0.032];
      pts.push(0, 0, 0, ...f(t0), ...f(t1));
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  }
  g.computeVertexNormals();
  const mat = a.material('#ffffff');
  mat.side = THREE.DoubleSide;
  mat.roughness = 1;
  const r = seeded(seed);
  const spots: Array<[number, number]> = [];
  let guard = 0;
  while (spots.length < count && guard++ < count * 30) {
    const [x0, z0, x1, z1] = where[Math.floor(r() * where.length)];
    const x = x0 + r() * (x1 - x0);
    const z = z0 + r() * (z1 - z0);
    if (r() > smooth(0.3, 0.6, fbm(x * 0.4, z * 0.4 + 11, 7.7))) continue;
    if (keep && !keep(x, z)) continue;
    spots.push([x, z]);
  }
  const mesh = new THREE.InstancedMesh(g, mat, spots.length);
  mesh.name = kind === 'straw' ? 'straw-litter' : 'leaf-litter';
  mesh.receiveShadow = true;
  const palette = kind === 'straw' ? ['#b59b5e', '#a58b52', '#c2a96a', '#9a8248'] : ['#6f5a32', '#8a6f3a', '#5f5a30', '#7b5b30', '#4e4a2a'];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  spots.forEach(([x, z], i) => {
    e.set((r() - 0.5) * 0.25, r() * 6.28, (r() - 0.5) * 0.25);
    q.setFromEuler(e);
    const s = kind === 'straw' ? 0.6 + r() * 1.5 : 0.8 + r() * 0.9;
    m4.compose(new THREE.Vector3(x, a.ground(x, z) + 0.016, z), q, new THREE.Vector3(s, 1, s));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, new THREE.Color(palette[Math.floor(r() * palette.length)]).multiplyScalar(0.85 + r() * 0.3));
  });
  a.scene.add(mesh);
}


import * as THREE from 'three';
import { BRASS, IRON, type Studio } from './booth';
import { fold, tube, type V3 } from './paint';
import { D, RAILING } from './plan';
import { BOUGHS, TRUNK } from './traces';

const BARK = '#2c3462';
const BARK_DARK = '#232a4e';

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Cast-iron tree guard: hoop, bars and grate, as on the boulevards. */
function treeGuard(s: Studio, parent: THREE.Object3D, x: number, z: number): void {
  const a = s.a;
  const r = 0.32;
  for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2;
    const bx = x + Math.cos(t) * r;
    const bz = z + Math.sin(t) * r;
    a.limb('tree-guard:bar', [bx, 0, bz], [x + Math.cos(t) * r * 0.8, 1.05, z + Math.sin(t) * r * 0.8], 0.008, 0.008, IRON, parent);
  }
  for (const [y, rr] of [[0.35, r * 0.95], [1.05, r * 0.8]] as const) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.012, 6, 28), s.mat(IRON));
    hoop.rotation.x = Math.PI / 2;
    hoop.position.set(x, y, z);
    hoop.castShadow = true;
    parent.add(hoop);
  }
  const grate = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.62, 28), s.mat('#1e1b26'));
  grate.rotation.x = -Math.PI / 2;
  grate.position.set(x, 0.015, z);
  grate.receiveShadow = true;
  parent.add(grate);
}

/**
 * Bare branching from a fork, in world space. `keep` may lift points that would
 * enter the canvas: every point stays above the painter's top row.
 */
function crownLimbs(
  s: Studio,
  parent: THREE.Object3D,
  start: THREE.Vector3,
  dir: THREE.Vector3,
  len: number,
  r: number,
  depth: number,
  rand: () => number,
  keep: (p: THREE.Vector3) => THREE.Vector3,
): void {
  const end = keep(start.clone().addScaledVector(dir, len));
  const mid = keep(start.clone().lerp(end, 0.5).add(new THREE.Vector3((rand() - 0.5) * 0.15 * len, 0.05 * len, (rand() - 0.5) * 0.15 * len)));
  const geo = tube([start.toArray() as V3, mid.toArray() as V3, end.toArray() as V3], [r, r * 0.8, r * 0.62], 6, 3);
  const m = new THREE.Mesh(geo, s.mat(depth % 2 ? BARK : BARK_DARK));
  m.castShadow = true;
  parent.add(m);
  if (depth <= 0 || r < 0.006) return;
  const n = depth > 2 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const d = dir.clone();
    const yaw = (i / n) * Math.PI * 2 + rand() * 1.3;
    const spread = 0.45 + rand() * 0.35;
    d.add(new THREE.Vector3(Math.cos(yaw) * spread, 0.1 + rand() * 0.25, Math.sin(yaw) * spread)).normalize();
    crownLimbs(s, parent, end.clone(), d, len * (0.62 + rand() * 0.15), r * 0.62, depth - 1, rand, keep);
  }
}

/** maps an image point to the nearest point on a painted stroke (a polyline in image coordinates) */
function strokeMap(stroke: ReadonlyArray<readonly [number, number]>): (u: number, v: number) => [number, number] {
  return (u, v) => {
    let best: [number, number] = [stroke[0][0], stroke[0][1]];
    let bd = Infinity;
    for (let i = 0; i + 1 < stroke.length; i++) {
      const [u0, v0] = stroke[i];
      const [u1, v1] = stroke[i + 1];
      const du = u1 - u0;
      const dv = v1 - v0;
      const t = Math.max(0, Math.min(1, ((u - u0) * du + (v - v0) * dv) / Math.max(1e-12, du * du + dv * dv)));
      const pu = u0 + du * t;
      const pv = v0 + dv * t;
      const d = (u - pu) ** 2 + (v - pv) ** 2;
      if (d < bd) {
        bd = d;
        best = [pu, pv];
      }
    }
    return best;
  };
}

export function buildTrees(s: Studio): void {
  const a = s.a;

  /* ----- the painted street tree: trunk carries its own paint, boughs follow the strokes ----- */
  const tree = a.group('street-tree');
  const d = D.tree;
  const base = a.pixel(TRUNK.pts[TRUNK.pts.length - 1][0], 0.86, d);
  const halfW = TRUNK.half * (a.pixel(1, 0.5, d).x - a.pixel(0, 0.5, d).x);
  const trunkPts: V3[] = [[base.x + 0.01, 0, -d], [base.x, 0.8, -d]];
  for (let i = TRUNK.pts.length - 1; i >= 0; i--) trunkPts.push(a.pixel(TRUNK.pts[i][0], TRUNK.pts[i][1], d).toArray() as V3);
  const crownTop = a.pixel(0.064, -0.02, d);
  const lead: V3[] = [[crownTop.x - 0.05, crownTop.y + 0.35, -d - 0.1], [crownTop.x - 0.12, crownTop.y + 1.4, -d - 0.25], [crownTop.x - 0.1, crownTop.y + 2.4, -d - 0.35]];
  const radii = trunkPts.map((p, i) => (i === 0 ? halfW * 1.9 : halfW * (1.05 - 0.25 * (p[1] / crownTop.y))));
  s.obj.geometry(tube(trunkPts, radii, 10, 4), (u, v) => [fold(u, 0.0605, 0.0695), fold(v, 0.0, 0.85)], 1);
  s.obj.geometry(tube([trunkPts[trunkPts.length - 1], ...lead], [radii[radii.length - 1], halfW * 0.7, halfW * 0.5, halfW * 0.3], 10, 4), (u, v) => [fold(u, 0.0605, 0.0695), fold(v, 0.0, 0.3)], 0.85);
  a.block(base.x, -d, halfW + 0.3);
  treeGuard(s, tree, base.x, -d);
  for (const b of BOUGHS) {
    const n = b.pts.length;
    const pts = b.pts.map(([u, v], i) => a.pixel(u, v, b.d[0] + ((b.d[1] - b.d[0]) * i) / (n - 1)).toArray() as V3);
    const rr = b.pts.map((_, i) => b.r[0] + ((b.r[1] - b.r[0]) * i) / (n - 1));
    // painted with Seurat's own stroke: every point of the bough takes the canvas colour of the
    // nearest point on the painted stroke, so it is the soft stippled blue-violet of the painting
    // from every side (not an ink-blue rod), and exactly the painting from the painter's eye
    s.obj.geometry(tube(pts, rr.map((r) => r * 0.8), 7, 4), strokeMap(b.pts), 1);
  }
  // crown above the canvas: every twig stays above the painter's top row
  const probe = new THREE.Vector3();
  const above = (p: THREE.Vector3) => {
    const q = a.project(probe.copy(p));
    if (q && q.v > -0.015 && q.u > -0.05 && q.u < 1.05) p.y = Math.max(p.y, a.pixel(q.u, -0.02, -p.z).y + 0.02);
    return p;
  };
  const rand = rng(1887);
  const fork = new THREE.Vector3(...lead[1]);
  for (let i = 0; i < 4; i++) {
    const yaw = (i / 4) * Math.PI * 2 + 0.4;
    const dir = new THREE.Vector3(Math.cos(yaw) * 0.6, 0.8, Math.sin(yaw) * 0.6).normalize();
    crownLimbs(s, tree, fork.clone(), dir, 1.25, halfW * 0.55, 3, rand, above);
  }
  for (let i = 0; i < 3; i++) {
    const yaw = (i / 3) * Math.PI * 2 + 1.1;
    const dir = new THREE.Vector3(Math.cos(yaw) * 0.7, 0.6, Math.sin(yaw) * 0.7).normalize();
    crownLimbs(s, tree, new THREE.Vector3(...lead[2]), dir, 0.9, halfW * 0.4, 2, rand, above);
  }

  /* ----- a second, older plane tree along the avenue to the left ----- */
  const old = a.group('avenue-tree');
  const ox = -6.9;
  const oz = -5.9;
  const trunk = tube(
    [[ox, 0, oz], [ox + 0.05, 1.2, oz - 0.03], [ox + 0.12, 2.6, oz + 0.02], [ox + 0.08, 3.4, oz]],
    [0.17, 0.13, 0.11, 0.09],
    12,
    4,
  );
  const tm = new THREE.Mesh(trunk, s.mat(BARK));
  tm.castShadow = true;
  old.add(tm);
  a.block(ox, oz, 0.2);
  treeGuard(s, old, ox, oz);
  const r2 = rng(1859);
  for (let i = 0; i < 5; i++) {
    const yaw = (i / 5) * Math.PI * 2;
    const dir = new THREE.Vector3(Math.cos(yaw) * 0.7, 0.75, Math.sin(yaw) * 0.7).normalize();
    crownLimbs(s, old, new THREE.Vector3(ox + 0.08, 3.3, oz), dir, 1.5, 0.07, 3, r2, (p) => p);
  }
}

/** Promenade behind the crowd: path, short iron railings, two gas lamps, a bench. */
export function buildPromenade(s: Studio): void {
  const a = s.a;
  const g = a.group('promenade');
  a.path('promenade', [[-12, 5.6], [-6, 5.45], [0, 5.5], [6, 5.4], [12, 5.6]], 3.2, '#5e5060');
  a.path('crowd-trodden', [[0, 4.2], [0.3, 0], [1.4, -3.4], [3.8, -4.5]], 1.6, '#4e4256');
  // railings: posts with ball finials, two bars; open in the middle
  const z = RAILING.z;
  for (const side of [-1, 1]) {
    const x0 = side * RAILING.gap;
    const x1 = side * RAILING.reach;
    const n = Math.round(Math.abs(x1 - x0) / 0.9);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      a.limb('railing:post', [x, 0, z], [x, 0.82, z], 0.022, 0.018, IRON, g);
      a.ellipsoid('railing:finial', [x, 0.85, z], [0.032, 0.032, 0.032], IRON, g);
      if (i < n) {
        const xn = x0 + ((x1 - x0) * (i + 1)) / n;
        for (let k = 1; k < 4; k++) {
          const xb = x + ((xn - x) * k) / 4;
          a.limb('railing:bar', [xb, 0.12, z], [xb, 0.72, z], 0.008, 0.008, IRON, g);
        }
      }
    }
    for (const y of [0.12, 0.72]) a.limb('railing:rail', [x0, y, z], [x1, y, z], 0.014, 0.014, IRON, g);
    a.rectBlock(Math.min(x0, x1), z - 0.05, Math.max(x0, x1), z + 0.05);
  }
  // gas lamps flanking the gap
  for (const x of [-1.95, 1.95]) gasLamp(s, g, x, z - 0.4);
  // bench facing the promenade
  const bx = -5.6;
  const bz = 6.3;
  for (let k = 0; k < 4; k++) a.box('bench:slat', [bx, 0.44, bz - 0.18 + k * 0.1], [1.7, 0.03, 0.07], '#5a4038', g);
  for (let k = 0; k < 3; k++) a.box('bench:back-slat', [bx, 0.6 + k * 0.12, bz + 0.2 + k * 0.03], [1.7, 0.06, 0.03], '#5a4038', g).rotation.x = -0.25;
  for (const dx of [-0.75, 0.75]) {
    a.limb('bench:leg-front', [bx + dx, 0, bz - 0.2], [bx + dx, 0.44, bz - 0.15], 0.025, 0.02, IRON, g);
    a.limb('bench:leg-back', [bx + dx, 0, bz + 0.22], [bx + dx, 0.9, bz + 0.3], 0.025, 0.02, IRON, g);
    a.limb('bench:arm', [bx + dx, 0.62, bz - 0.2], [bx + dx, 0.62, bz + 0.2], 0.02, 0.02, IRON, g);
  }
  a.rectBlock(bx - 0.9, bz - 0.3, bx + 0.9, bz + 0.35);
}

/** A gas lamp post with a glowing four-sided lantern and a warm pool on the ground. */
export function gasLamp(s: Studio, parent: THREE.Object3D, x: number, z: number, light = true): void {
  const a = s.a;
  const col = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0.0, 0], [0.16, 0], [0.16, 0.08], [0.11, 0.14], [0.1, 0.55], [0.075, 0.65], [0.06, 1.8], [0.05, 2.9], [0.07, 2.98], [0.07, 3.04], [0.0, 3.04]].map(([r, y]) => new THREE.Vector2(r, y)),
      14,
    ),
    s.mat('#22202c'),
  );
  col.position.set(x, 0, z);
  col.castShadow = true;
  parent.add(col);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.12, 0.36, 4, 1, true), s.glow);
  glass.position.set(x, 3.22, z);
  glass.rotation.y = Math.PI / 4;
  parent.add(glass);
  a.limb('lamp:cap', [x, 3.4, z], [x, 3.58, z], 0.2, 0.03, IRON, parent);
  a.ellipsoid('lamp:finial', [x, 3.62, z], [0.03, 0.04, 0.03], BRASS, parent);
  a.limb('lamp:ladder-bar', [x - 0.3, 2.7, z], [x + 0.3, 2.7, z], 0.012, 0.012, IRON, parent);
  for (let k = 0; k < 4; k++) {
    const t = (k / 4) * Math.PI * 2;
    a.limb('lamp:frame', [x + Math.cos(t) * 0.12, 3.04, z + Math.sin(t) * 0.12], [x + Math.cos(t) * 0.17, 3.4, z + Math.sin(t) * 0.17], 0.008, 0.008, IRON, parent);
  }
  const halo = new THREE.Sprite(s.halo);
  halo.position.set(x, 3.22, z);
  halo.scale.setScalar(1.6);
  halo.renderOrder = 3;
  parent.add(halo);
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(1.4, 32),
    new THREE.MeshBasicMaterial({ map: s.halo.map, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(x, 0.03, z);
  pool.renderOrder = 2;
  parent.add(pool);
  a.block(x, z, 0.17);
  if (light) s.lights.push([x, 3.2, z, 4]);
}

/** Avenue furniture to either side of the crowd: Morris column, lamps, plane trees, a shooting gallery. */
export function buildAvenue(s: Studio): void {
  const a = s.a;
  const g = a.group('avenue');

  /* ----- advertising column on the left, posters as colour only ----- */
  // stands where the left study repeats the soloist, so he keeps his one platform
  const mx = -6.6;
  const mz = 0.75;
  const column = new THREE.Mesh(
    new THREE.LatheGeometry(
      [[0, 0], [0.68, 0], [0.68, 0.22], [0.6, 0.3], [0.58, 2.6], [0.66, 2.68], [0.66, 2.82], [0.5, 2.9], [0.42, 3.2], [0.22, 3.45], [0.05, 3.6], [0, 3.62]].map(([r, y]) => new THREE.Vector2(r, y)),
      28,
    ),
    s.mat('#3e4a3a'),
  );
  column.position.set(mx, 0, mz);
  column.castShadow = true;
  column.receiveShadow = true;
  g.add(column);
  const posters = ['#d08a4a', '#c8503c', '#e0c890', '#7d9a5c', '#b88ab0', '#d9a24a'];
  posters.forEach((c, i) => {
    const geo = new THREE.CylinderGeometry(0.595, 0.595, 0.95 + (i % 2) * 0.35, 20, 1, true, (i / posters.length) * Math.PI * 2 + 0.05, (Math.PI * 2) / posters.length - 0.1);
    const m = new THREE.Mesh(geo, s.mat(c));
    m.position.set(mx, 1.05 + (i % 3) * 0.42, mz);
    g.add(m);
  });
  a.ellipsoid('column:finial', [mx, 3.7, mz], [0.07, 0.1, 0.07], BRASS, g);
  a.block(mx, mz, 0.7);

  /* ----- lamps along the avenue ----- */
  gasLamp(s, g, -6.0, 1.9, false);
  gasLamp(s, g, 7.3, -2.8, false);

  /* ----- plane trees continuing the boulevard row ----- */
  const r = rng(1890);
  for (const [tx, tz, ht] of [[-10.4, -2.4, 3.2], [-10.9, 3.0, 3.0], [10.9, 4.6, 3.1]] as const) {
    const tg = a.group('avenue:plane-tree');
    const trunk = tube([[tx, 0, tz], [tx + 0.04, ht * 0.45, tz + 0.03], [tx - 0.03, ht, tz]], [0.15, 0.12, 0.09], 12, 4);
    const tm = new THREE.Mesh(trunk, s.mat(BARK));
    tm.castShadow = true;
    tg.add(tm);
    treeGuard(s, tg, tx, tz);
    for (let i = 0; i < 4; i++) {
      const yaw = (i / 4) * Math.PI * 2 + r();
      const dir = new THREE.Vector3(Math.cos(yaw) * 0.7, 0.75, Math.sin(yaw) * 0.7).normalize();
      crownLimbs(s, tg, new THREE.Vector3(tx - 0.03, ht - 0.05, tz), dir, 1.4, 0.065, 3, r, (p) => p);
    }
    a.block(tx, tz, 0.2);
  }

  /* ----- shooting gallery on the right: open counter under a striped awning ----- */
  const sg = a.group('shooting-gallery');
  const x0 = 9.3;
  const x1 = 10.8;
  const z0 = -3.6;
  const z1 = 2.6;
  const zc = (z0 + z1) / 2;
  a.box('gallery:back', [x1, 1.5, zc], [0.1, 3.0, z1 - z0], '#5a3a4c', sg);
  a.box('gallery:side-n', [(x0 + x1) / 2, 1.5, z0], [x1 - x0, 3.0, 0.1], '#4a3048', sg);
  a.box('gallery:side-s', [(x0 + x1) / 2, 1.5, z1], [x1 - x0, 3.0, 0.1], '#4a3048', sg);
  a.box('gallery:roof', [(x0 + x1) / 2, 3.05, zc], [x1 - x0 + 0.2, 0.1, z1 - z0 + 0.2], '#2a2034', sg);
  a.box('gallery:counter', [x0, 0.5, zc], [0.5, 1.0, z1 - z0 - 0.2], '#6e4a3a', sg);
  a.box('gallery:counter-top', [x0 - 0.04, 1.02, zc], [0.62, 0.05, z1 - z0 - 0.1], '#8a6448', sg);
  a.box('gallery:interior', [x1 - 0.08, 1.7, zc], [0.04, 1.6, z1 - z0 - 0.3], '#2a1e30', sg);
  for (let i = 0; i < 9; i++) {
    const zz = z0 + 0.45 + i * ((z1 - z0 - 0.9) / 8);
    const yy = 1.5 + (i % 3) * 0.35;
    a.limb('gallery:target', [x1 - 0.12, yy, zz], [x1 - 0.06, yy, zz], 0.12, 0.12, '#e2d2b0', sg);
    a.limb('gallery:target-ring', [x1 - 0.13, yy, zz], [x1 - 0.12, yy, zz], 0.075, 0.075, '#a8483e', sg);
    a.limb('gallery:target-eye', [x1 - 0.14, yy, zz], [x1 - 0.13, yy, zz], 0.03, 0.03, '#1c1620', sg);
  }
  for (let i = 0; i < 3; i++) a.limb('gallery:rifle', [x0 - 0.05, 1.06, zc - 1 + i], [x0 + 0.35, 1.1, zc - 1.1 + i], 0.012, 0.016, '#3a2a24', sg);
  // striped awning sloping out over the counter, scalloped edge
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    const w = (z1 - z0 + 0.3) / stripes;
    const zz = z0 - 0.15 + w * (i + 0.5);
    const aw = a.box('gallery:awning', [x0 - 0.35, 2.82, zz], [1.0, 0.03, w], i % 2 ? '#a8483e' : '#d9c39a', sg);
    aw.rotation.z = -0.35;
    a.ellipsoid('gallery:scallop', [x0 - 0.83, 2.6, zz], [0.03, 0.09, w * 0.45], i % 2 ? '#a8483e' : '#d9c39a', sg);
  }
  for (const zz of [z0 + 0.05, z1 - 0.05]) a.limb('gallery:post', [x0 - 0.8, 0, zz], [x0 - 0.8, 2.6, zz], 0.035, 0.03, IRON, sg);
  for (let i = 0; i < 5; i++) {
    const zz = z0 + 0.6 + i * ((z1 - z0 - 1.2) / 4);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), s.glow);
    bulb.position.set(x0 - 0.2, 2.62, zz);
    sg.add(bulb);
    const h = new THREE.Sprite(s.halo);
    h.position.copy(bulb.position);
    h.scale.setScalar(0.55);
    sg.add(h);
  }
  s.lights.push([x0 - 0.4, 2.4, zc, 4]);
  a.rectBlock(x0 - 0.3, z0 - 0.1, x1 + 0.1, z1 + 0.1);
  a.block(x0 - 0.8, z0 + 0.05, 0.05);
  a.block(x0 - 0.8, z1 - 0.05, 0.05);
}

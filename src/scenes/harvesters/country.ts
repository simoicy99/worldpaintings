import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { basket, buildPeasant, jug, rake, scythe, sheafGeometry } from './people';
import { HEDGE, LANE_Z } from './terrain';
import { leafGeometry } from './tree';
import { buildSwaths, shock } from './wheat';
import { addMesh, Builder, distPolyline, inFrame, loft, merge, seeded, tone, vcMaterial, vnoise, type P2, type Station } from './util';

/**
 * The country round the painter, after the three direction studies.
 * Left: the standing wheat curving round, mowers along its edge, the strip
 * just cut. Right: the cut field with its rows of stooks, the pale track
 * climbing past a little orchard, a binder and a carrier. Behind: the stubble
 * rising to a hedgerow on an earth bank with a gate onto the farm lane, the
 * thatched farmhouse and its red-tiled barn, the baskets left on the stubble.
 */

const LEAF_GREENS = ['#34401f', '#46532b', '#596638', '#3d4a26', '#6a7343'];

/** A fruit tree: lofted trunk, limbs and twigs, clusters of leaf cards; vertex coloured and lit. */
export function fruitTree(a: AtelierContext, name: string, x: number, z: number, height: number, seed: number, parent?: THREE.Object3D, leafy = 1): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  const y0 = a.ground(x, z);
  g.position.set(x, y0, z);
  (parent ?? a.scene).add(g);
  const r = seeded(seed);
  const bark = (p: THREE.Vector3, _t: number, n: THREE.Vector3) =>
    new THREE.Color('#3f2e1e').lerp(new THREE.Color('#6d5440'), 0.4 + 0.5 * vnoise(Math.atan2(n.z, n.x) * 5, p.y * 2)).multiplyScalar(0.9 + 0.15 * Math.max(0, n.y));
  const forkH = height * (0.28 + 0.08 * r());
  const lean = new THREE.Vector3((r() - 0.5) * 0.4, 0, (r() - 0.5) * 0.4);
  const fork = new THREE.Vector3(0, forkH, 0).add(lean);
  const trunkR = 0.1 + height * 0.018;
  const geos: THREE.BufferGeometry[] = [
    loft(
      [
        { c: new THREE.Vector3(0, -0.2, 0), r: trunkR * 1.4 },
        { c: new THREE.Vector3(0, 0.25, 0).addScaledVector(lean, 0.1), r: trunkR * 1.1 },
        { c: fork.clone().multiplyScalar(0.6), r: trunkR },
        { c: fork, r: trunkR * 0.85 },
      ],
      bark,
      12,
    ),
  ];
  const ends: THREE.Vector3[] = [];
  const nl = 4 + Math.floor(r() * 3);
  const crownR = height * 0.36;
  for (let i = 0; i < nl; i++) {
    const ang = (i / nl) * Math.PI * 2 + r() * 0.6;
    const up = 0.55 + 0.35 * r();
    const out = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang));
    const p1 = fork.clone().addScaledVector(out, crownR * 0.35).add(new THREE.Vector3(0, (height - forkH) * up * 0.35, 0));
    const p2 = fork.clone().addScaledVector(out, crownR * 0.75).add(new THREE.Vector3(0, (height - forkH) * up * 0.75, 0));
    const p3 = p2.clone().addScaledVector(out, crownR * 0.3).add(new THREE.Vector3((r() - 0.5) * 0.4, (height - forkH) * 0.15, (r() - 0.5) * 0.4));
    geos.push(loft([{ c: fork, r: trunkR * 0.7 }, { c: p1, r: trunkR * 0.5 }, { c: p2, r: trunkR * 0.3 }, { c: p3, r: 0.02 }], bark, 8));
    for (const s of [p1, p2]) {
      for (let k = 0; k < 2; k++) {
        const d = out.clone().add(new THREE.Vector3((r() - 0.5) * 1.2, r() * 0.9, (r() - 0.5) * 1.2)).normalize();
        const e = s.clone().addScaledVector(d, crownR * (0.35 + 0.3 * r()));
        geos.push(loft([{ c: s, r: trunkR * 0.22 }, { c: e, r: 0.012 }], bark, 5));
        ends.push(e);
      }
    }
    ends.push(p3, p2);
  }
  addMesh(`${name}:wood`, merge(geos), vcMaterial(a), g, true);
  // leaves in clusters at every branch end and through the crown
  const leaves: Array<{ p: THREE.Vector3; s: number; c: THREE.Color }> = [];
  const base = new THREE.Color(LEAF_GREENS[Math.floor(r() * LEAF_GREENS.length)]);
  const cluster = (c: THREE.Vector3, n: number, spread: number) => {
    for (let k = 0; k < n; k++) {
      const p = c.clone().add(new THREE.Vector3((r() - 0.5) * spread, (r() - 0.4) * spread * 0.8, (r() - 0.5) * spread));
      const shade = 0.7 + 0.5 * r() + 0.25 * Math.max(0, (p.y - forkH) / (height - forkH));
      leaves.push({ p, s: 0.15 + 0.12 * r(), c: base.clone().lerp(new THREE.Color(LEAF_GREENS[Math.floor(r() * LEAF_GREENS.length)]), 0.4).multiplyScalar(shade) });
    }
  };
  for (const e of ends) cluster(e, Math.round(95 * leafy), crownR * 0.62);
  // and a body of leaf through the middle of the crown, so it reads full from every side
  for (let k = 0; k < 10; k++) cluster(fork.clone().add(new THREE.Vector3((r() - 0.5) * crownR, (height - forkH) * (0.3 + 0.5 * r()), (r() - 0.5) * crownR)), Math.round(60 * leafy), crownR * 0.7);
  const geo = leafGeometry();
  const mesh = new THREE.InstancedMesh(geo, vcMaterial(a, THREE.DoubleSide), leaves.length);
  mesh.name = `${name}:leaves`;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  leaves.forEach((L, i) => {
    q.setFromEuler(e.set(r() * 6.28, r() * 6.28, r() * 6.28));
    m.compose(L.p, q, s.setScalar(L.s));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, L.c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
  a.block(x, z, trunkR * 1.4);
  return g;
}

/** A clump of hedge: a few stems and a mass of leaf cards. */
function hedgeClump(a: AtelierContext, c: THREE.Vector3, h: number, r: () => number, leaves: Array<{ p: THREE.Vector3; s: number; c: THREE.Color }>, stems: THREE.BufferGeometry[]): void {
  const bark = tone('#4a3a28', 0.15, r() * 9);
  for (let k = 0; k < 3; k++) {
    const top = c.clone().add(new THREE.Vector3((r() - 0.5) * 0.7, h * (0.7 + 0.3 * r()), (r() - 0.5) * 0.5));
    stems.push(loft([{ c: c.clone().add(new THREE.Vector3((r() - 0.5) * 0.2, -0.1, (r() - 0.5) * 0.2)), r: 0.035 }, { c: top, r: 0.012 }], bark, 5));
  }
  const green = new THREE.Color(LEAF_GREENS[Math.floor(r() * LEAF_GREENS.length)]);
  for (let k = 0; k < 90; k++) {
    const t = r();
    const p = c.clone().add(new THREE.Vector3((r() - 0.5) * 1.1, h * (0.15 + 0.85 * Math.sqrt(t)), (r() - 0.5) * 0.9));
    leaves.push({ p, s: 0.06 + 0.04 * r(), c: green.clone().multiplyScalar(0.65 + 0.45 * r() + 0.2 * t) });
  }
}

function addLeaves(a: AtelierContext, name: string, leaves: Array<{ p: THREE.Vector3; s: number; c: THREE.Color }>, parent: THREE.Object3D, seed: number): void {
  const r = seeded(seed);
  const mesh = new THREE.InstancedMesh(leafGeometry(), vcMaterial(a, THREE.DoubleSide), leaves.length);
  mesh.name = name;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  leaves.forEach((L, i) => {
    q.setFromEuler(e.set(r() * 6.28, r() * 6.28, r() * 6.28));
    m.compose(L.p, q, s.setScalar(L.s));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, L.c);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

/* ------------------------------------------------------------------ left */

export function buildLeft(a: AtelierContext, edge: P2[]): void {
  const g = a.group('left:the-strip-just-cut');
  // two more mowers working along the wheat, scythes swinging into it
  for (const [x, z, dx, dz, seed, hat] of [
    [-3.55, -1.7, -0.62, -0.78, 3, 'straw'],
    [-4.95, 1.5, -0.72, -0.69, 4, 'cap'],
  ] as const) {
    const p = buildPeasant(a, { name: `left:mower-${seed}`, at: [x, z], heading: Math.atan2(-dz, dx), pose: 'mow', shirt: seed === 3 ? '#ddd6c6' : '#c8bfae', lower: seed === 3 ? '#7d7564' : '#6f6656', hat, seed }, g);
    scythe(a, p.group, p.hands);
  }
  // stooks already set up in the strip
  shock(a, 'left:stook-1', -2.05, 1.6, 1.45, 0.62, 41, g);
  shock(a, 'left:stook-2', -2.75, 4.5, 1.5, 0.65, 42, g);
  // swaths lying in rows along the cut edge
  const spots: Array<[number, number, number]> = [];
  for (let i = 0; i < edge.length - 1 && spots.length < 16; i++) {
    const [ax, az] = edge[i];
    const [bx, bz] = edge[i + 1];
    if (az < -5.6 || az > 7) continue;
    const yaw = Math.atan2(-(bz - az), bx - ax);
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const nx = (bz - az) / l;
    const nz = -(bx - ax) / l;
    for (const off of [1.0, 2.1]) {
      for (let t = 0.2; t < 1; t += 0.45) spots.push([ax + (bx - ax) * t + nx * off * Math.sign(nx || 1), az + (bz - az) * t + nz * off * Math.sign(nx || 1), yaw]);
    }
  }
  buildSwaths(a, spots);
  // a water jug and a hat left at the edge of the cut
  jug(a, new THREE.Vector3(-3.0, a.ground(-3.0, 3.1), 3.1), { h: 0.3, color: '#8e6a45', name: 'left:water-jug' });
}

/* ------------------------------------------------------------------ right */

const TRACK: P2[] = [
  [3.6, 5.2],
  [6.0, 2.2],
  [8.8, -1.0],
  [11.8, -4.6],
  [15.0, -8.6],
  [18.4, -13.0],
  [21.4, -17.6],
];

export function buildRight(a: AtelierContext): void {
  const g = a.group('right:track-and-orchard');
  a.path('right:pale-track', TRACK, 1.35, '#a98e60');
  a.path('right:track-rut', TRACK.map(([x, z]) => [x - 0.3, z - 0.22] as P2), 0.22, '#b49a6c');
  // the orchard along the far side of the track
  const trees: Array<[number, number, number]> = [
    [9.0, 3.6, 6.4],
    [11.6, 0.4, 7.2],
    [14.4, -3.0, 6.6],
    [17.2, -6.6, 7.6],
    [20.0, -10.2, 6.9],
    [22.6, -14.4, 7.4],
  ];
  trees.forEach(([x, z, h], i) => fruitTree(a, `right:orchard-${i + 1}`, x, z, h, 300 + i, g));
  // stooks in rows across the cut field, clear of the track and of the canvas
  const r = seeded(77);
  let n = 0;
  for (const [z0, x0] of [
    [-0.6, 4.4],
    [-3.6, 5.6],
    [-6.8, 7.4],
    [-10.2, 9.6],
  ]) {
    for (let k = 0; k < 4; k++) {
      const x = x0 + k * 2.4 + (r() - 0.5) * 0.5;
      const z = z0 - k * 0.5 + (r() - 0.5) * 0.5;
      if (distPolyline(TRACK, x, z) < 1.5) continue;
      const top = new THREE.Vector3(x, a.ground(x, z) + 1.6, z);
      if (inFrame(a, top, 0.04) || inFrame(a, top.clone().setX(x - 0.7), 0.04)) continue;
      shock(a, `right:stook-${++n}`, x, z, 1.45 + 0.2 * r(), 0.6 + 0.08 * r(), 500 + n, g);
    }
  }
  console.debug(`harvesters: ${n} modelled stooks in the cut field on the right`);
  // a woman binding a sheaf and a man carrying one up the track
  const binder = buildPeasant(a, { name: 'right:binder', at: [8.9, -3.7], heading: Math.PI * 0.85, pose: 'bind', woman: true, shirt: '#d8d2c2', bodice: '#7c3326', lower: '#5c5446', apron: '#e1dccd', hat: 'kerchief', seed: 21 }, g);
  const sh = addMesh('right:binder-sheaf', sheafGeometry(0.95, 4), vcMaterial(a), binder.group, true);
  sh.position.set(0.62, 0.0, 0);
  sh.rotation.y = Math.PI / 2;
  const carrier = buildPeasant(a, { name: 'right:carrier', at: [12.5, -5.5], heading: Math.atan2(4.0, 3.2), pose: 'carry-sheaf', shirt: '#cdc4b2', lower: '#6e6050', hat: 'straw', seed: 22 }, g);
  const cs = addMesh('right:carried-sheaf', sheafGeometry(1.0, 6), vcMaterial(a), carrier.group, true);
  cs.position.set(0.18, 0.9, 0.05);
  cs.rotation.set(0.2, 0.3, 0.15);
  const spots: Array<[number, number, number]> = [];
  for (let i = 0; i < 14; i++) spots.push([6 + r() * 9, -1 - r() * 10, r() * 0.4 - 0.2 + Math.PI / 2]);
  buildSwaths(a, spots.filter(([x, z]) => distPolyline(TRACK, x, z) > 1.2));
}

/* ------------------------------------------------------------------ behind */

function gable(a: AtelierContext, name: string, c: THREE.Vector3, len: number, depth: number, wall: number, ridge: number, roof: 'thatch' | 'tile', parent: THREE.Object3D): void {
  const g = new THREE.Group();
  g.name = name;
  g.position.copy(c);
  parent.add(g);
  // walls: lime-washed panels in a dark timber frame
  const panel = '#d9cfb8';
  const timber = '#4a3626';
  a.box(`${name}:walls`, [0, wall / 2, 0], [len, wall, depth], panel, g);
  for (const zz of [-depth / 2 - 0.02, depth / 2 + 0.02]) {
    for (let i = 0; i <= Math.round(len / 1.3); i++) {
      const x = -len / 2 + (i * len) / Math.round(len / 1.3);
      a.box(`${name}:post`, [x, wall / 2, zz], [0.14, wall, 0.06], timber, g);
    }
    a.box(`${name}:rail`, [0, wall * 0.5, zz], [len, 0.12, 0.06], timber, g);
    a.box(`${name}:sill`, [0, 0.08, zz], [len, 0.16, 0.07], timber, g);
  }
  // gable ends
  const b = new Builder();
  const gc = new THREE.Color(panel);
  for (const sx of [-len / 2, len / 2]) {
    const p0 = new THREE.Vector3(sx, wall, -depth / 2);
    const p1 = new THREE.Vector3(sx, wall, depth / 2);
    const p2 = new THREE.Vector3(sx, wall + ridge, 0);
    if (sx < 0) b.tri(p0, p1, p2, gc);
    else b.tri(p1, p0, p2, gc);
  }
  addMesh(`${name}:gables`, b.geometry(), vcMaterial(a), g, true);
  // roof: thick thatch or tiles with eaves
  const eave = roof === 'thatch' ? 0.55 : 0.3;
  const thick = roof === 'thatch' ? 0.32 : 0.1;
  const rb = new Builder();
  const rc = new THREE.Color(roof === 'thatch' ? '#9c8150' : '#9a4a2e');
  const n = 14;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 6; k++) {
        const x0 = -len / 2 - eave + ((len + 2 * eave) * i) / n;
        const x1 = -len / 2 - eave + ((len + 2 * eave) * (i + 1)) / n;
        const t0 = k / 6;
        const t1 = (k + 1) / 6;
        const pt = (x: number, t: number, up: number) => new THREE.Vector3(x, wall + ridge * t - (1 - t) * eave * (ridge / (depth / 2)) + up, side * (depth / 2 + eave) * (1 - t));
        const jitter = (x: number, t: number) => (roof === 'thatch' ? 0.06 * vnoise(x * 2, t * 9) : 0.02 * Math.sin(x * 9));
        const a0 = pt(x0, t0, thick + jitter(x0, t0));
        const a1 = pt(x1, t0, thick + jitter(x1, t0));
        const a2 = pt(x1, t1, thick + jitter(x1, t1));
        const a3 = pt(x0, t1, thick + jitter(x0, t1));
        const shade = 0.82 + 0.25 * vnoise(x0 * 3 + side, k * 2.3) - (roof === 'thatch' ? 0.1 * vnoise(x0 * 0.7, t0 * 3) : 0);
        const c = rc.clone().multiplyScalar(shade);
        if (side > 0) rb.quad(a0, a1, a2, a3, c);
        else rb.quad(a0, a3, a2, a1, c);
        // underside of the overhang
        const u0 = pt(x0, t0, 0);
        const u1 = pt(x1, t0, 0);
        const u2 = pt(x1, t1, 0);
        const u3 = pt(x0, t1, 0);
        const cu = rc.clone().multiplyScalar(0.45);
        if (side > 0) rb.quad(u0, u3, u2, u1, cu);
        else rb.quad(u0, u1, u2, u3, cu);
        if (k === 0) {
          // eave edge
          if (side > 0) rb.quad(u0, u1, a1, a0, cu);
          else rb.quad(u0, a0, a1, u1, cu);
        }
      }
    }
  }
  addMesh(`${name}:roof`, rb.geometry(), vcMaterial(a), g, true);
  // door and windows
  a.box(`${name}:door`, [len * 0.18, 0.95, -depth / 2 - 0.04], [0.9, 1.9, 0.08], '#3a2a1c', g);
  a.box(`${name}:window`, [-len * 0.25, wall * 0.62, -depth / 2 - 0.04], [0.7, 0.55, 0.08], '#2a2622', g);
  if (roof === 'thatch') a.box(`${name}:chimney`, [len * 0.3, wall + ridge * 0.85, 0.4], [0.6, 1.4, 0.6], '#8a6a52', g);
  a.rectBlock(c.x - len / 2, c.z - depth / 2, c.x + len / 2, c.z + depth / 2);
}

export function buildBack(a: AtelierContext): { gate: THREE.Vector3 } {
  const g = a.group('back:hedgerow-and-lane');
  const r = seeded(1212);
  // the hedgerow on its bank, with a gap for the gate
  const leaves: Array<{ p: THREE.Vector3; s: number; c: THREE.Color }> = [];
  const stems: THREE.BufferGeometry[] = [];
  for (let x = HEDGE.x0; x <= HEDGE.x1; x += 0.55) {
    if (x > HEDGE.gate0 - 0.35 && x < HEDGE.gate1 + 0.35) continue;
    const z = HEDGE.z + (r() - 0.5) * 0.25;
    const c = new THREE.Vector3(x + (r() - 0.5) * 0.2, a.ground(x, z), z);
    hedgeClump(a, c, 1.15 + 0.6 * r() + 0.35 * vnoise(x * 0.3, 1), r, leaves, stems);
  }
  addMesh('back:hedge-stems', merge(stems), vcMaterial(a), g, true);
  addLeaves(a, 'back:hedge-leaves', leaves, g, 5);
  // standard trees grown up out of the hedge
  fruitTree(a, 'back:hedge-oak-1', -7.5, HEDGE.z + 0.1, 8.5, 901, g);
  fruitTree(a, 'back:hedge-oak-2', 9.5, HEDGE.z, 7.8, 902, g);
  // the gate: two oak posts and a five-barred gate with a brace
  const gz = HEDGE.z + 0.45;
  const post = (x: number) => {
    const y = a.ground(x, gz);
    a.limb('back:gate-post', [x, y - 0.3, gz], [x, y + 1.35, gz], 0.08, 0.07, '#5a4430', g);
    a.ellipsoid('back:gate-post-cap', [x, y + 1.36, gz], [0.08, 0.04, 0.08], '#4d3a28', g);
  };
  post(HEDGE.gate0);
  post(HEDGE.gate1);
  const gy = a.ground((HEDGE.gate0 + HEDGE.gate1) / 2, gz);
  for (let i = 0; i < 5; i++) {
    const y = gy + 0.18 + i * 0.22;
    a.limb('back:gate-bar', [HEDGE.gate0 + 0.08, y, gz], [HEDGE.gate1 - 0.08, y, gz], 0.03, 0.03, '#7b6046', g);
  }
  for (const x of [HEDGE.gate0 + 0.12, HEDGE.gate1 - 0.12]) a.limb('back:gate-stile', [x, gy + 0.14, gz], [x, gy + 1.12, gz], 0.035, 0.035, '#6e543c', g);
  a.limb('back:gate-brace', [HEDGE.gate0 + 0.12, gy + 0.18, gz], [HEDGE.gate1 - 0.12, gy + 1.06, gz], 0.03, 0.03, '#6e543c', g);
  // log steps up the bank to the gate
  for (let i = 0; i < 3; i++) {
    const z = HEDGE.z - 1.6 + i * 0.5;
    const x = (HEDGE.gate0 + HEDGE.gate1) / 2;
    const y = a.ground(x, z);
    a.limb('back:bank-step', [x - 0.55, y + 0.03, z], [x + 0.55, y + 0.03, z], 0.07, 0.07, '#5d4632', g);
  }
  // the footpath worn from the field up to the gate, and the lane beyond
  a.path('back:footpath', [[0.2, 1.2], [0.9, 4.0], [1.7, 7.4], [2.3, 10.2], [2.4, 11.9]], 0.75, '#a18659');
  a.path('back:lane', [[-18, LANE_Z + 0.3], [-8, LANE_Z + 0.1], [2.4, LANE_Z], [9, LANE_Z - 0.2], [18, LANE_Z + 1.6]], 1.7, '#9c855c');
  a.path('back:lane-rut', [[-18, LANE_Z + 0.05], [-8, LANE_Z - 0.2], [2.4, LANE_Z - 0.35], [9, LANE_Z - 0.55], [18, LANE_Z + 1.2]], 0.25, '#9c8460');
  // walkers on the lane
  const man = buildPeasant(a, { name: 'back:man-with-sack', at: [5.8, LANE_Z - 0.1], heading: Math.PI + 0.15, pose: 'carry-sack', shirt: '#d7d0bf', lower: '#6c5f4e', hat: 'straw', seed: 31 }, g);
  const sack = new THREE.Group();
  man.group.add(sack);
  addMesh('back:sack', loft([{ c: new THREE.Vector3(-0.1, 1.42, -0.12), r: 0.14, r2: 0.12 }, { c: new THREE.Vector3(-0.22, 1.32, 0.18), r: 0.17, r2: 0.15 }, { c: new THREE.Vector3(-0.3, 1.1, 0.34), r: 0.13 }], tone('#c8bc9e', 0.12, 2), 10), vcMaterial(a), sack, true);
  const woman = buildPeasant(a, { name: 'back:woman-with-basket', at: [9.2, LANE_Z - 0.1], heading: Math.PI + 0.1, pose: 'carry-basket', woman: true, shirt: '#d8d2c2', bodice: '#8a3a28', lower: '#a8492f', apron: '#ddd6c4', hat: 'kerchief', seed: 32 }, g);
  basket(a, woman.hands[0].clone().add(new THREE.Vector3(0, -0.28, 0.05)), { r: 0.17, h: 0.16, handle: true, loaves: 2, parent: woman.group, name: 'back:carried-basket' });
  // the farmhouse and its barn beyond the lane
  gable(a, 'back:farmhouse', new THREE.Vector3(-9.5, a.ground(-9.5, 19.5) - 0.1, 19.5), 8.2, 5.0, 2.4, 3.9, 'thatch', g);
  gable(a, 'back:barn', new THREE.Vector3(-3.4, a.ground(-3.4, 18.8) - 0.1, 18.8), 4.6, 3.6, 2.2, 2.2, 'tile', g);
  for (const [x, z, h, s] of [
    [-14.5, 17.5, 8.8, 911],
    [-1.0, 22.5, 9.2, 912],
    [5.5, 19.2, 7.6, 913],
    [12.0, 20.5, 9.6, 914],
    [16.5, 16.2, 8.0, 915],
  ] as const)
    fruitTree(a, `back:tree-${s}`, x, z, h, s, g);
  // stooks on the rising stubble, gleaners among them
  shock(a, 'back:stook-1', -6.2, 3.9, 1.5, 0.64, 61, g);
  shock(a, 'back:stook-2', -3.6, 5.9, 1.45, 0.62, 62, g);
  shock(a, 'back:stook-3', -7.8, 8.3, 1.55, 0.66, 63, g);
  shock(a, 'back:stook-4', 5.2, 6.4, 1.5, 0.64, 64, g);
  shock(a, 'back:stook-5', 7.3, 9.6, 1.45, 0.6, 65, g);
  buildPeasant(a, { name: 'back:gleaner-woman', at: [-5.2, 6.3], heading: Math.PI * 0.3, pose: 'glean', woman: true, shirt: '#d6cfbf', bodice: '#5d5a4c', lower: '#6b5d48', apron: '#d9d2c0', hat: 'kerchief', seed: 33 }, g);
  buildPeasant(a, { name: 'back:gleaner-man', at: [-3.3, 8.5], heading: -Math.PI * 0.2, pose: 'glean', shirt: '#cfc7b4', lower: '#76695a', hat: 'cap', seed: 34 }, g);
  // the baskets left on the stubble: one with a cloth, one with bread, the jug and a rake
  basket(a, new THREE.Vector3(1.45, a.ground(1.45, 3.55), 3.55), { r: 0.26, h: 0.2, cloth: true, handle: true, name: 'back:basket-cloth', parent: g, yaw: 0.4 });
  basket(a, new THREE.Vector3(2.2, a.ground(2.2, 3.25), 3.25), { r: 0.24, h: 0.17, loaves: 3, name: 'back:basket-bread', parent: g, yaw: 1.1 });
  jug(a, new THREE.Vector3(2.75, a.ground(2.75, 3.75), 3.75), { h: 0.34, color: '#a06a3a', name: 'back:jug', parent: g });
  rake(a, 2.6, 4.75, 0.35, g);
  for (const [x, z] of [
    [1.45, 3.55],
    [2.2, 3.25],
    [2.75, 3.75],
  ])
    a.block(x, z, 0.22);
  // swaths on the stubble
  const spots: Array<[number, number, number]> = [];
  for (let i = 0; i < 12; i++) spots.push([-9 + r() * 7, 2 + r() * 8, 0.3 + r() * 0.3]);
  for (let i = 0; i < 6; i++) spots.push([4 + r() * 5, 3 + r() * 6, 0.2 + r() * 0.3]);
  buildSwaths(a, spots);
  const gate = new THREE.Vector3((HEDGE.gate0 + HEDGE.gate1) / 2, gy, HEDGE.z);
  return { gate };
}

export { TRACK };
export type { Station };

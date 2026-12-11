import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BoxBatch, basisMatrix, blockOriented, blockSegment, instancedBlobs, instancedStems, lumpGeometry, pick, rng, type V3 } from './util';

/** Everything around the game: meadow flora, fences, oaks, boulders, the outbuilding and the far trees. */

type Blob = { at: THREE.Vector3; radii: V3; yaw?: number; tilt?: number };
type Stem = { from: THREE.Vector3; to: THREE.Vector3; r: number };

const RAIL = ['#7d766a', '#8a8172', '#6f695f', '#958b78', '#857a66'];
const LEAF = ['#4f5f28', '#5e6c2c', '#3f5024', '#6f7a34'];

/* ------------------------------------------------------------------ worm (split-rail) fence */

function wormFence(
  a: AtelierContext,
  name: string,
  from: [number, number],
  to: [number, number],
  panels: number,
  gap: number,
  seed: number,
): THREE.Group {
  const g = a.group(name);
  const R = rng(seed);
  const len = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const dx = (to[0] - from[0]) / len;
  const dz = (to[1] - from[1]) / len;
  const px = -dz;
  const pz = dx;
  const L = len / panels;
  const ZIG = 0.72;
  const V: Array<[number, number, number]> = [];
  for (let i = 0; i <= panels; i++) {
    const s = i % 2 ? ZIG : -ZIG;
    const x = from[0] + dx * L * i + px * s;
    const z = from[1] + dz * L * i + pz * s;
    V.push([x, a.ground(x, z), z]);
  }
  for (let i = 0; i < panels; i++) {
    const [x0, y0, z0] = V[i];
    const [x1, y1, z1] = V[i + 1];
    const ex = (x1 - x0) / L;
    const ez = (z1 - z0) / L;
    if (i === gap) {
      // bar-way: posts stay, the bars are drawn and laid in the grass beside the next panel
      for (const [x, y, z] of [V[i], V[i + 1]]) {
        a.limb(`${name}:bar-post`, [x, y - 0.1, z], [x, y + 1.25, z], 0.075, 0.06, pick(RAIL, R), g);
        a.limb(`${name}:bar-post-b`, [x + px * 0.16, y - 0.1, z + pz * 0.16], [x + px * 0.16, y + 1.15, z + pz * 0.16], 0.065, 0.055, pick(RAIL, R), g);
      }
      for (let k = 0; k < 3; k++) {
        const off = 0.55 + k * 0.16;
        const sx = x1 + ex * 0.3 - px * off;
        const sz = z1 + ez * 0.3 - pz * off;
        const tx = sx + ex * (L - 0.3) + dx * 0.1 * k;
        const tz = sz + ez * (L - 0.3);
        a.limb(`${name}:drawn-bar`, [sx, a.ground(sx, sz) + 0.06, sz], [tx, a.ground(tx, tz) + 0.06, tz], 0.05, 0.042, pick(RAIL, R), g);
      }
      continue;
    }
    for (let k = 0; k < 4; k++) {
      const h = 0.16 + k * 0.27 + (i % 2 ? 0.135 : 0);
      const ext = 0.24;
      const j0 = (R() - 0.5) * 0.05;
      const j1 = (R() - 0.5) * 0.05;
      const r = 0.05 + R() * 0.014;
      a.limb(
        `${name}:rail`,
        [x0 - ex * ext, y0 + h + j0, z0 - ez * ext],
        [x1 + ex * ext, y1 + h + j1, z1 + ez * ext],
        r,
        r * 0.82,
        pick(RAIL, R),
        g,
      );
    }
    blockSegment(x0, z0, x1, z1, 0.5);
  }
  // crossed stakes locking each joint, with a rider rail in every second crotch
  for (let i = 0; i <= panels; i++) {
    if (i === gap || i === gap + 1) continue;
    const [x, y, z] = V[i];
    const lean = 0.42;
    a.limb(`${name}:stake`, [x + px * lean, y - 0.1, z + pz * lean], [x - px * 0.14, y + 1.5, z - pz * 0.14], 0.045, 0.035, pick(RAIL, R), g);
    a.limb(`${name}:stake`, [x - px * lean, y - 0.1, z - pz * lean], [x + px * 0.14, y + 1.46, z + pz * 0.14], 0.045, 0.035, pick(RAIL, R), g);
    if (i < panels && i % 2 === 0 && i + 1 !== gap && i !== gap) {
      const [x1, y1, z1] = V[i + 1];
      a.limb(`${name}:rider`, [x, y + 1.27, z], [x1, y1 + 1.27, z1], 0.042, 0.036, pick(RAIL, R), g);
    }
  }
  return g;
}

/* ------------------------------------------------------------------ oaks */

function oak(a: AtelierContext, name: string, x: number, z: number, h: number, seed: number, leaves: Blob[][], lowBough?: V3): void {
  const tree = a.tree(name, x, z, h, '#55652a', 'broadleaf');
  const R = rng(seed);
  const y = a.ground(x, z);
  const tr = Math.max(0.22, (tree.userData.trunkRadius as number | undefined) ?? 0.3);
  const BARK = ['#5e5650', '#665d56', '#574f4a'];
  const g = a.group(`${name}:boughs`);
  // buttress roots running into the turf
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2 + R() * 0.5;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const reach = tr + 0.55 + R() * 0.5;
    a.limb(`${name}:root`, [x + c * tr * 0.5, y + 0.55 + R() * 0.2, z + s * tr * 0.5], [x + c * reach, a.ground(x + c * reach, z + s * reach) - 0.06, z + s * reach], tr * 0.42, 0.05, pick(BARK, R), g);
  }
  // heavy lower boughs with forks, each ending in its own leaf mass
  const bough = (start: V3, end: V3, r0: number): void => {
    const mid: V3 = [
      (start[0] + end[0]) / 2 + (R() - 0.5) * 0.3,
      (start[1] + end[1]) / 2 + 0.28,
      (start[2] + end[2]) / 2 + (R() - 0.5) * 0.3,
    ];
    a.limb(`${name}:bough`, start, mid, r0, r0 * 0.68, pick(BARK, R), g);
    a.limb(`${name}:bough`, mid, end, r0 * 0.68, r0 * 0.34, pick(BARK, R), g);
    a.ellipsoid(`${name}:knuckle`, mid, [r0 * 0.74, r0 * 0.74, r0 * 0.74], pick(BARK, R), g);

    for (let k = 0; k < 3; k++) {
      const tip: V3 = [end[0] + (R() - 0.5) * 1.3, end[1] + (R() - 0.35) * 0.8, end[2] + (R() - 0.5) * 1.3];
      const fork: V3 = k === 0 ? end : [mid[0] + (end[0] - mid[0]) * 0.5, mid[1] + (end[1] - mid[1]) * 0.5, mid[2] + (end[2] - mid[2]) * 0.5];
      a.limb(`${name}:fork`, fork, tip, r0 * 0.3, 0.02, pick(BARK, R), g);
      for (let m = 0; m < 7; m++) {
        const s = 0.2 + R() * 0.26;
        leaves[Math.floor(R() * leaves.length)].push({
          at: new THREE.Vector3(tip[0] + (R() - 0.5) * 1.0, tip[1] + (R() - 0.35) * 0.6, tip[2] + (R() - 0.5) * 1.0),
          radii: [s, s * 0.6, s * 0.9],
          yaw: R() * 3,
        });
      }
    }
  };
  const n = 5;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + 0.6 + R() * 0.4;
    const reach = h * (0.26 + R() * 0.1);
    const y0 = y + h * (0.3 + R() * 0.1);
    bough([x, y0, z], [x + Math.cos(ang) * reach, y0 + h * (0.04 + R() * 0.1), z + Math.sin(ang) * reach], tr * 0.36);
  }
  if (lowBough) bough([x, y + h * 0.33, z], lowBough, tr * 0.4);
}

/* ------------------------------------------------------------------ outbuilding */

function outbuilding(a: AtelierContext, x: number, z: number, yaw: number): void {
  const g = a.group('outbuilding');
  g.position.set(x, a.ground(x, z) - 0.03, z);
  g.rotation.y = yaw;
  const R = rng(77);
  const GREY = ['#7d776c', '#8a8377', '#6f6a61', '#948c7c', '#857b6a'];
  const b = new BoxBatch();
  const HX = 1.2;
  const HZ = 0.95;
  const top = (lx: number): number => 2.2 - ((lx + HX) / (2 * HX)) * 0.4; // shed roof falls to the back
  const W = 0.17;
  // side walls (z = ±HZ), vertical boards
  for (const sz of [-HZ, HZ]) {
    for (let lx = -HX; lx < HX - 0.01; lx += W) {
      const h = top(lx + W / 2);
      b.add([lx + W / 2, h / 2, sz], [W - 0.012, h, 0.03], pick(GREY, R), 0.82 + R() * 0.32);
    }
  }
  // back wall (x = +HX) and front wall (x = -HX) with an open doorway
  for (let lz = -HZ; lz < HZ - 0.01; lz += W) {
    b.add([HX, top(HX) / 2, lz + W / 2], [0.03, top(HX), W - 0.012], pick(GREY, R), 0.82 + R() * 0.32);
    const inDoor = lz + W / 2 > -0.38 && lz + W / 2 < 0.38;
    if (inDoor) b.add([-HX, (1.8 + top(-HX)) / 2, lz + W / 2], [0.03, top(-HX) - 1.8, W - 0.012], pick(GREY, R), 0.85);
    else b.add([-HX, top(-HX) / 2, lz + W / 2], [0.03, top(-HX), W - 0.012], pick(GREY, R), 0.82 + R() * 0.32);
  }
  // door hanging open on leather hinges
  const hinge = new THREE.Matrix4().makeRotationY(-0.9).setPosition(-HX - 0.02, 0.92, 0.38);
  for (let k = 0; k < 4; k++) {
    const m = hinge.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.1 + k * 0.185));
    b.add([0, 0, 0], [0.028, 1.74, 0.175], pick(GREY, R), 0.8 + R() * 0.25, m);
  }
  // floor, dark inside, bench
  b.add([0, 0.04, 0], [2 * HX - 0.06, 0.08, 2 * HZ - 0.06], '#4a4034', 0.8);
  b.add([0.75, 0.45, 0], [0.7, 0.05, 2 * HZ - 0.1], '#5c5142', 0.8);
  // roof boards with battens
  const N = new THREE.Vector3(0.4 / (2 * HX), 1, 0).normalize();
  const Zr = new THREE.Vector3(0, 0, 1);
  const Xr = new THREE.Vector3().crossVectors(N, Zr);
  for (let lz = -HZ - 0.2; lz < HZ + 0.2 - 0.01; lz += 0.24) {
    b.add([0, 0, 0], [2 * HX + 0.5, 0.035, 0.225], pick(['#6a655f', '#75706a', '#5f5a55'], R), 0.85 + R() * 0.3, basisMatrix(Xr, N, Zr, new THREE.Vector3(0, 2.03, lz + 0.12)));
  }
  b.build(a, 'outbuilding:boards', g);
  for (const [lx, lz] of [
    [-HX, -HZ],
    [-HX, HZ],
    [HX, -HZ],
    [HX, HZ],
  ]) a.limb('outbuilding:post', [lx, 0, lz], [lx, top(lx) - 0.02, lz], 0.055, 0.05, '#6b6457', g);
  // a hoop and a pail left by the door
  a.limb('outbuilding:pail', [-HX - 0.5, 0, -0.6], [-HX - 0.5, 0.3, -0.6], 0.13, 0.16, '#6e6659', g);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  blockOriented({ cx: x, cz: z, ax: c, az: -s, bx: s, bz: c, x0: -HX - 0.9, x1: HX + 0.3, z0: -HZ - 0.3, z1: HZ + 0.9 });
}

/* ------------------------------------------------------------------ everything */

export function buildYard(a: AtelierContext): void {
  const R = rng(1836);
  const flora = a.group('meadow-flora');

  /* ----- the painted foreground blooms, stood up on their own stems ----- */
  // [u, v of the bloom, v of the ground under it]
  const asters: Array<[number, number, number]> = [
    [0.215, 0.775, 0.845], [0.085, 0.83, 0.9], [0.275, 0.805, 0.87], [0.295, 0.795, 0.868], [0.245, 0.845, 0.91],
    [0.355, 0.855, 0.93], [0.375, 0.855, 0.928], [0.045, 0.83, 0.9], [0.125, 0.805, 0.875],
  ];
  const yellows: Array<[number, number, number]> = [
    [0.545, 0.795, 0.86], [0.595, 0.808, 0.87], [0.605, 0.855, 0.915], [0.555, 0.835, 0.9], [0.405, 0.925, 0.975],
  ];
  const whites: Array<[number, number, number]> = [
    [0.39, 0.895, 0.95], [0.365, 0.925, 0.972], [0.255, 0.87, 0.93], [0.72, 0.84, 0.89],
  ];
  const reds: Array<[number, number, number]> = [
    [0.14, 0.845, 0.895], [0.205, 0.855, 0.905], [0.245, 0.905, 0.95], [0.175, 0.885, 0.93], [0.105, 0.87, 0.92],
    [0.12, 0.93, 0.972], [0.3, 0.925, 0.968], [0.55, 0.945, 0.98], [0.585, 0.94, 0.978], [0.625, 0.925, 0.965],
    [0.16, 0.92, 0.962],
  ];
  const stems: Stem[] = [];
  const stand = (list: Array<[number, number, number]>, radii: V3, out: Blob[], flat: boolean): void => {
    for (const [u, vb, vg] of list) {
      const base = a.fromGround(u, vg);
      const head = a.pixel(u, vb, -base.z);
      stems.push({ from: base, to: head, r: 0.003 });
      out.push({ at: head, radii, yaw: R() * 3, tilt: flat ? (R() - 0.5) * 0.9 : 0 });
      if (flat) {
        // bramble leaves come in threes along the cane
        for (const t of [0.55, 0.8]) {
          const p = base.clone().lerp(head, t);
          p.x += (R() - 0.5) * 0.06;
          out.push({ at: p, radii: [radii[0] * 0.8, radii[1], radii[2] * 0.8], yaw: R() * 3, tilt: (R() - 0.5) * 0.9 });
        }
      }
    }
  };
  const asterHeads: Blob[] = [];
  const yellowHeads: Blob[] = [];
  const whiteHeads: Blob[] = [];
  const redLeaves: Blob[] = [];
  const pinkHeads: Blob[] = [];
  stand(asters, [0.017, 0.011, 0.017], asterHeads, false);
  stand(yellows, [0.018, 0.011, 0.018], yellowHeads, false);
  stand(whites, [0.009, 0.007, 0.009], whiteHeads, false);
  stand(reds, [0.022, 0.004, 0.012], redLeaves, true);

  // mullein rosettes (pale, felted leaves flat on the turf) and two dark fern tufts
  const pale: Blob[] = [];
  for (const [u, v, n, s] of [
    [0.852, 0.852, 8, 1],
    [0.776, 0.89, 6, 0.75],
  ]) {
    const c = a.fromGround(u, v);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + R() * 0.3;
      const reach = 0.055 * s;
      pale.push({
        at: new THREE.Vector3(c.x + Math.cos(ang) * reach, c.y + 0.03 + R() * 0.02, c.z + Math.sin(ang) * reach),
        radii: [0.06 * s, 0.006, 0.022 * s],
        yaw: -ang,
        tilt: 0,
      });
    }
  }
  const fern: Blob[] = [];
  for (const [u, vb, vg] of [
    [0.525, 0.9, 0.962],
    [0.7, 0.795, 0.842],
  ]) {
    const base = a.fromGround(u, vg);
    const head = a.pixel(u, vb, -base.z);
    for (let i = 0; i < 6; i++) {
      const tip = new THREE.Vector3(head.x + (R() - 0.5) * 0.16, base.y + (head.y - base.y) * (0.5 + R() * 0.6), head.z + (R() - 0.5) * 0.12);
      stems.push({ from: base, to: tip, r: 0.003 });
      fern.push({ at: tip, radii: [0.028, 0.01, 0.02], yaw: R() * 3, tilt: (R() - 0.5) * 0.8 });
    }
  }

  /* ----- unpainted meadow around and behind: clover left, asters and daisies behind, yellow heads right ----- */
  const mounds: Blob[] = [];
  for (let i = 0; i < 120; i++) {
    const ang = R() * Math.PI * 2;
    const rad = 2.2 + Math.sqrt(R()) * 21;
    const cx = Math.sin(ang) * rad;
    const cz = -Math.cos(ang) * rad;
    if (cz < 0 && Math.abs(cx) < 0.6 * -cz + 0.8) continue; // the painted field keeps Homer's own flowers
    const roll = R();
    const target = cx < -1 && roll < 0.6 ? pinkHeads : cz > 2 && roll < 0.55 ? asterHeads : cx > 1 && roll < 0.5 ? yellowHeads : roll < 0.8 ? whiteHeads : pinkHeads;
    const spread = 0.18 + R() * 0.3;
    const tall = target === pinkHeads ? 0.1 : 0.2;
    mounds.push({ at: new THREE.Vector3(cx, a.ground(cx, cz) + 0.02, cz), radii: [spread * 1.1, 0.05 + R() * 0.04, spread * 0.9], yaw: R() * 3 });
    const count = 5 + Math.floor(R() * 7);
    for (let k = 0; k < count; k++) {
      const x = cx + (R() - 0.5) * 2 * spread;
      const z = cz + (R() - 0.5) * 2 * spread;
      const y = a.ground(x, z);
      const h = tall * (0.6 + R() * 0.9);
      const head = new THREE.Vector3(x + (R() - 0.5) * 0.04, y + h, z + (R() - 0.5) * 0.04);
      stems.push({ from: new THREE.Vector3(x, y, z), to: head, r: 0.003 });
      const sz = 0.011 + R() * 0.009;
      target.push({ at: head, radii: [sz, sz * 0.75, sz], yaw: 0 });
    }
  }
  instancedBlobs(a, 'flora:leaf-mounds', '#4d5c26', mounds, flora, false, lumpGeometry(3, 1, 0.25, 0.25));
  instancedStems(a, 'flora:stems', '#4c4a2a', stems, flora);
  instancedBlobs(a, 'flora:asters', '#8f8faa', asterHeads, flora);
  instancedBlobs(a, 'flora:yellow-heads', '#a8873c', yellowHeads, flora);
  instancedBlobs(a, 'flora:white-heads', '#bdb9a6', whiteHeads, flora);
  instancedBlobs(a, 'flora:red-clover', '#9a5068', pinkHeads, flora);
  instancedBlobs(a, 'flora:bramble-leaves', '#a03a22', redLeaves, flora);
  instancedBlobs(a, 'flora:mullein', '#74897a', pale, flora);
  instancedBlobs(a, 'flora:fern', '#2a4a3a', fern, flora);

  /* ----- fences ----- */
  wormFence(a, 'pasture-fence', [-14.5, -20], [-14.5, 13.1], 12, -1, 11);
  wormFence(a, 'rear-fence', [-14.3, 13.5], [14.2, 13.2], 10, 3, 23);

  /* ----- oaks with touching crowns on the knoll ----- */
  const leafSets: Blob[][] = LEAF.map(() => []);
  oak(a, 'bar-way-oak', -7, 11.8, 10, 5, leafSets, [-3.4, a.ground(-3.4, 8.9) + 2.95, 8.9]);
  oak(a, 'fence-oak', -11.6, 15.6, 9, 9, leafSets);
  // leaf masses bridging the two crowns so the canopy is one roof
  for (let i = 0; i < 7; i++) {
    const t = (i + 0.5) / 7;
    const s = 0.9 + R() * 0.5;
    leafSets[i % leafSets.length].push({
      at: new THREE.Vector3(-7 + (-11.6 + 7) * t + (R() - 0.5) * 1.2, a.ground(-9, 13.5) + 6.2 + (R() - 0.5) * 1.2, 11.8 + (15.6 - 11.8) * t + (R() - 0.5) * 1.2),
      radii: [s, s * 0.7, s],
      yaw: R() * 3,
    });
  }
  LEAF.forEach((c, i) => instancedBlobs(a, `oak-leaves-${i}`, c, leafSets[i], a.scene, true, lumpGeometry(11 + i * 7, 2, 0.3, 0.26)));

  /* ----- boulders ----- */
  const boulders = a.group('boulders');
  const stoneSets: Blob[][] = [[], [], []];
  const boulder = (x: number, z: number, r: number): void => {
    const y = a.ground(x, z);
    const k = Math.floor(R() * 3);
    stoneSets[k].push({ at: new THREE.Vector3(x, y + r * 0.22, z), radii: [r, r * 0.6, r * 0.8], yaw: R() * 6 });
    stoneSets[(k + 1) % 3].push({ at: new THREE.Vector3(x + r * 0.55, y + r * 0.08, z + r * 0.35), radii: [r * 0.55, r * 0.36, r * 0.5], yaw: R() * 6 });
    stoneSets[(k + 2) % 3].push({ at: new THREE.Vector3(x - r * 0.7, y + r * 0.02, z - r * 0.3), radii: [r * 0.3, r * 0.2, r * 0.26], yaw: R() * 6 });
    a.block(x, z, r * 0.9);
  };
  for (const [x, z, r] of [
    [-6, -1.5, 0.35], [-9, 3, 0.5], [-11, -8, 0.4],
    [6, 1.5, 0.45], [8.5, -3.5, 0.4], [12, -5, 0.55],
    [0.8, 8.5, 0.45], [-6.5, 9.5, 0.35], [4, 11.5, 0.6], [-10, 10.8, 0.4],
  ]) boulder(x, z, r);
  ['#77736a', '#6a675f', '#858074'].forEach((c, i) => instancedBlobs(a, `boulders-${i}`, c, stoneSets[i], boulders, true, lumpGeometry(60 + i * 9, 2, 0.16, 0.3)));

  /* ----- right: outbuilding and the bushes along the footpath ----- */
  outbuilding(a, 17.5, -13.2, 0.5);
  const bushSets: Blob[][] = [[], [], []];
  const berries: Blob[] = [];
  for (const [x, z, r] of [
    [11.5, -10.5, 1.1], [13.6, -8.2, 0.9], [9.4, -15.2, 0.8], [15.2, -19.2, 1.2],
  ]) {
    const y = a.ground(x, z);
    for (let i = 0; i < 48; i++) {
      const s = r * (0.14 + R() * 0.16);
      const ang = R() * Math.PI * 2;
      const rad = Math.sqrt(R()) * r * 0.85;
      const dome = Math.sqrt(Math.max(0, 1 - (rad / r) * (rad / r)));
      const at = new THREE.Vector3(x + Math.cos(ang) * rad, y + s * 0.4 + R() * r * 0.95 * dome, z + Math.sin(ang) * rad);
      bushSets[i % 3].push({ at, radii: [s, s * 0.7, s], yaw: R() * 3, tilt: (R() - 0.5) * 0.6 });
      for (let k = 0; k < (i % 4 === 0 ? 2 : 0); k++) {
        berries.push({ at: new THREE.Vector3(at.x + (R() - 0.5) * s * 1.6, at.y + (R() - 0.2) * s * 0.7, at.z + (R() - 0.5) * s * 1.6), radii: [0.022, 0.022, 0.022] });
      }
    }
    // woody stems show under the leaves
    for (let k = 0; k < 4; k++) a.limb('bush:stem', [x + (R() - 0.5) * 0.3, y, z + (R() - 0.5) * 0.3], [x + (R() - 0.5) * r, y + r * 0.8, z + (R() - 0.5) * r], 0.03, 0.012, '#4f4335', flora);
    a.block(x, z, r * 0.75);
  }
  ['#4a5a2a', '#58672c', '#3d4c26'].forEach((c, i) => instancedBlobs(a, `bush-leaves-${i}`, c, bushSets[i], flora, true, lumpGeometry(40 + i * 5, 2, 0.32, 0.3)));
  instancedBlobs(a, 'bush-berries', '#8a2a22', berries, flora);

  /* ----- trees: the masses behind the school (as painted) and the neighbours the turned views show ----- */
  a.tree('school-maple-left', 2.6, -44, 6.6, '#3b4520', 'broadleaf');
  a.tree('school-maple-chimney', 12, -43, 7.4, '#444a20', 'broadleaf');
  a.tree('school-wood-right', 21.5, -41, 6.8, '#374220', 'broadleaf');
  a.tree('school-wood-far-right', 27, -37, 7.2, '#3b4722', 'broadleaf');
  a.tree('pasture-maple', -18.5, -9, 8.6, '#55652a', 'broadleaf');
  a.tree('yard-birch', 21, -20, 8.8, '#6b7a34', 'broadleaf');
}

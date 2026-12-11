import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Batch, blockLine, mat, pick, rng, stone, type V3 } from './util';

/**
 * The three turns the painter did not paint, built to the reviewed studies: on the left the
 * pen's rail fence with its drawn bars opening on green pasture and low broom; on the right the
 * fence skirted by a stony lane under a rock outcrop; behind, the dry-stone wall and the rustic
 * gate, the track climbing to the oak slope and stock grazing the next meadow.
 */

const WOOD = ['#6e5a3c', '#7d6846', '#5e4c34', '#8a744e', '#52432e'];
const LEAF = ['#3e4a1e', '#4a5522', '#343f1a', '#566026'];
const OAK = ['#3c4a22', '#465626', '#33411c', '#52602a', '#5e6a2e'];
const ROCK = ['#6e5348', '#7a5f50', '#5f4a40', '#86705c'];

type P2 = [number, number];

/** Pen corners, shared with the layout: left side, right side and back, in walking order. */
export const LEFT_FENCE: P2[] = [
  [-2.35, -4.35],
  [-2.95, -3.5],
  [-3.3, -1.5],
  [-3.55, 1.2],
  [-3.5, 4.0],
  [-3.1, 6.6],
  [-2.6, 8.3],
];
/** index of the left-fence panel whose bars are drawn (the opening to the pasture) */
export const LEFT_GAP = 1;
export const RIGHT_FENCE: P2[] = [
  [3.1, -6.05],
  [3.75, -4.3],
  [4.3, -1.6],
  [4.5, 1.6],
  [4.2, 4.6],
  [3.4, 7.2],
  [2.2, 8.6],
  [0.95, 8.75],
];
export const GATE: { hinge: P2; latch: P2 } = { hinge: [-0.95, 8.7], latch: [0.95, 8.75] };

/** Rail-and-branch fence through the given points; `open` panels have their bars drawn and laid aside. */
function railFence(a: AtelierContext, B: Batch, pts: P2[], seed: number, open: number[] = []): void {
  const R = rng(seed);
  const heights = pts.map(() => 1.1 + R() * 0.24);
  const tops: V3[] = [];
  pts.forEach(([x, z], i) => {
    const y = a.ground(x, z);
    const top: V3 = [x + (R() - 0.5) * 0.14, y + heights[i], z + (R() - 0.5) * 0.14];
    tops.push(top);
    B.pole([x, y - 0.15, z], top, 0.085 + R() * 0.025, 0.06 + R() * 0.02, pick(WOOD, R), { bend: 0.03, sides: 8 });
    // a second, thinner stake driven in beside every other post and tied to it
    if (i % 2 === 0) B.pole([x + 0.16, y - 0.1, z + 0.1], [top[0] - 0.08, top[1] - 0.12, top[2] - 0.06], 0.045, 0.03, pick(WOOD, R), { bend: 0.02 });
    a.block(x, z, 0.1);
  });
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ex = (x1 - x0) / len;
    const ez = (z1 - z0) / len;
    const y0 = a.ground(x0, z0);
    const y1 = a.ground(x1, z1);
    if (open.includes(i)) {
      // drawn bars lying in the grass outside the opening, one still leaning on its post
      const out = x0 < 0 ? -1 : 1;
      for (let k = 0; k < 2; k++) {
        const sx = x1 + out * (0.55 + k * 0.24) + ex * 0.2;
        const sz = z1 + ez * 0.3 + 0.2;
        const tx = sx + ex * (len - 0.2) + out * 0.25 * k;
        const tz = sz + ez * (len - 0.2) + 0.9;
        B.pole([sx, a.ground(sx, sz) + 0.06, sz], [tx, a.ground(tx, tz) + 0.07, tz], 0.055, 0.04, pick(WOOD, R), { bend: 0.01 });
      }
      B.pole([x0 + out * 0.75, y0 + 0.05, z0 - 0.25], [x0 + out * 0.04, y0 + 0.98, z0 - 0.02], 0.05, 0.036, pick(WOOD, R), { bend: 0.02 });
      continue;
    }
    for (const h of [0.4, 0.86]) {
      const o = 0.16 + R() * 0.16;
      const r = 0.045 + R() * 0.018;
      const side = (R() < 0.5 ? -1 : 1) * 0.08;
      B.pole(
        [x0 - ex * o - ez * side, y0 + h + (R() - 0.5) * 0.14, z0 - ez * o + ex * side],
        [x1 + ex * o - ez * side, y1 + h + (R() - 0.5) * 0.14, z1 + ez * o + ex * side],
        r,
        r * 0.72,
        pick(WOOD, R),
        { bend: 0.03 + R() * 0.05 },
      );
    }
    // diagonal brace, alternating, and cut thorn branches woven in
    const up = i % 2 === 0;
    B.pole(
      [x0 + ex * 0.1, y0 + (up ? 0.05 : heights[i] - 0.14), z0 + ez * 0.1 + 0.06],
      [x1 - ex * 0.1, y1 + (up ? heights[i + 1] - 0.16 : 0.05), z1 - ez * 0.1 + 0.06],
      0.048,
      0.034,
      pick(WOOD, R),
      { bend: 0.04 },
    );
    const sprays = 1 + Math.floor(R() * 2);
    for (let k = 0; k < sprays; k++) {
      const t = 0.2 + R() * 0.6;
      const bx = x0 + (x1 - x0) * t;
      const bz = z0 + (z1 - z0) * t;
      const by = y0 + (y1 - y0) * t;
      const tip: V3 = [bx + ex * (R() - 0.3) * 0.8, by + 1.05 + R() * 0.5, bz + ez * (R() - 0.3) * 0.8 + (R() - 0.5) * 0.3];
      B.pole([bx, by + 0.2, bz], tip, 0.026, 0.008, '#4a3c2a', { bend: 0.08, sides: 5 });
      for (let q = 0; q < 3; q++) {
        const f = 0.45 + q * 0.18;
        const m: V3 = [bx + (tip[0] - bx) * f, by + 0.2 + (tip[1] - by - 0.2) * f, bz + (tip[2] - bz) * f];
        B.pole(m, [m[0] + (R() - 0.5) * 0.5, m[1] + 0.12 + R() * 0.3, m[2] + (R() - 0.5) * 0.5], 0.01, 0.003, '#4a3c2a', { bend: 0.03, sides: 4 });
      }
    }
    blockLine(a, x0, z0, x1, z1, 0.1);
  }
}

/** Low broom: a fan of wiry stems carrying small leaf sprays and a few yellow blooms, bare twigs standing out. */
function broom(a: AtelierContext, B: Batch, x: number, z: number, r: number, seed: number, block = true): void {
  const R = rng(seed);
  const y = a.ground(x, z);
  const stems = 13 + Math.floor(R() * 8);
  for (let i = 0; i < stems; i++) {
    const ang = R() * Math.PI * 2;
    const lean = 0.25 + R() * 0.75;
    const h = r * (0.75 + R() * 0.85);
    const tip: V3 = [x + Math.cos(ang) * r * lean, y + h * (1.05 - 0.35 * lean), z + Math.sin(ang) * r * lean];
    const foot: V3 = [x + Math.cos(ang) * r * 0.12, y - 0.02, z + Math.sin(ang) * r * 0.12];
    B.pole(foot, tip, 0.016, 0.004, '#3f3324', { bend: 0.06 * r, sides: 4 });
    const sprays = R() < 0.25 ? 0 : 2 + Math.floor(R() * 3);
    for (let k = 0; k < sprays; k++) {
      const f = 0.45 + 0.5 * R();
      const c: V3 = [
        foot[0] + (tip[0] - foot[0]) * f + (R() - 0.5) * 0.16 * r,
        foot[1] + (tip[1] - foot[1]) * f + (R() - 0.3) * 0.1 * r,
        foot[2] + (tip[2] - foot[2]) * f + (R() - 0.5) * 0.16 * r,
      ];
      const s = r * (0.1 + R() * 0.12);
      const bloom = R() < 0.22;
      B.lump(c, [s * (0.8 + R() * 0.7), s * (0.55 + R() * 0.5), s * (0.8 + R() * 0.7)], pick(LEAF, R), seed * 31 + i * 7 + k, {
        detail: 0,
        top: bloom ? '#a48a2a' : '#6a7430',
        topAmount: bloom ? 0.8 : 0.4,
        rough: 0.35,
      });
    }
  }
  if (block) a.block(x, z, r * 0.55);
}

/** An oak: bowed trunk, real boughs, and a crown of many overlapping faceted leaf masses hung on them. */
function oak(a: AtelierContext, B: Batch, x: number, z: number, h: number, seed: number): void {
  const R = rng(seed);
  const y = a.ground(x, z);
  const bark = '#3b2f23';
  const fork: V3 = [x + (R() - 0.5) * 0.5, y + h * 0.36, z + (R() - 0.5) * 0.5];
  B.pole([x, y - 0.2, z], fork, 0.055 * h, 0.04 * h, bark, { bend: 0.12, sides: 9 });
  B.lump([x, y + 0.08, z], [0.085 * h, 0.14, 0.085 * h], bark, seed, { detail: 1, seat: true });
  const crownR = h * 0.4;
  const boughs = 5 + Math.floor(R() * 2);
  const ends: V3[] = [];
  for (let i = 0; i < boughs; i++) {
    const ang = (i / boughs) * Math.PI * 2 + R() * 0.6;
    const out = crownR * (0.55 + R() * 0.45);
    const end: V3 = [fork[0] + Math.cos(ang) * out, y + h * (0.56 + R() * 0.26), fork[2] + Math.sin(ang) * out];
    B.pole(fork, end, 0.03 * h, 0.012 * h, bark, { bend: 0.25, sides: 6 });
    ends.push(end);
    // secondary limbs
    for (let k = 0; k < 2; k++) {
      const f = 0.5 + R() * 0.4;
      const m: V3 = [fork[0] + (end[0] - fork[0]) * f, fork[1] + (end[1] - fork[1]) * f, fork[2] + (end[2] - fork[2]) * f];
      const e2: V3 = [m[0] + (R() - 0.5) * crownR * 0.9, m[1] + (0.1 + R() * 0.5) * crownR, m[2] + (R() - 0.5) * crownR * 0.9];
      B.pole(m, e2, 0.012 * h, 0.004 * h, bark, { bend: 0.1, sides: 5 });
      ends.push(e2);
    }
  }
  ends.push([fork[0], y + h * 0.92, fork[2]]);
  // leaf masses: several around every bough end, darker below, sunlit tops
  ends.forEach((e, i) => {
    const n = 3 + Math.floor(R() * 3);
    for (let k = 0; k < n; k++) {
      const s = crownR * (0.2 + R() * 0.2);
      const c: V3 = [e[0] + (R() - 0.5) * s * 2.2, e[1] + (R() - 0.35) * s * 1.6, e[2] + (R() - 0.5) * s * 2.2];
      B.lump(c, [s * (1 + R() * 0.5), s * (0.55 + R() * 0.3), s * (1 + R() * 0.5)], pick(OAK, R), seed * 17 + i * 11 + k, {
        detail: 1,
        top: '#7a8238',
        topAmount: 0.55,
        rough: 0.3,
      });
    }
  });
  a.block(x, z, 0.06 * h + 0.05);
}

/** A grazing or standing beast for the far meadow (modelled, not traced: it is not in the painting). */
function beast(a: AtelierContext, name: string, x: number, z: number, yaw: number, color: string, grazing: boolean): void {
  const g = a.group(name);
  g.position.set(x, a.ground(x, z), z);
  g.rotation.y = yaw;
  a.ellipsoid(`${name}:barrel`, [0, 0.98, 0], [0.36, 0.38, 0.85], color, g);
  a.ellipsoid(`${name}:rump`, [0, 1.04, -0.62], [0.33, 0.34, 0.36], color, g);
  a.ellipsoid(`${name}:shoulder`, [0, 1.04, 0.6], [0.31, 0.36, 0.34], color, g);
  const head: V3 = grazing ? [0.05, 0.22, 1.3] : [0, 1.32, 1.22];
  a.limb(`${name}:neck`, [0, 1.08, 0.78], head, 0.2, 0.13, color, g);
  a.ellipsoid(`${name}:head`, [head[0], head[1] - (grazing ? 0.02 : 0.08), head[2] + 0.12], [0.13, 0.15, 0.25], color, g);
  a.limb(`${name}:horn`, [head[0] - 0.1, head[1] + 0.1, head[2]], [head[0] - 0.3, head[1] + 0.26, head[2] + 0.02], 0.03, 0.008, '#7a725c', g);
  a.limb(`${name}:horn`, [head[0] + 0.1, head[1] + 0.1, head[2]], [head[0] + 0.3, head[1] + 0.26, head[2] + 0.02], 0.03, 0.008, '#7a725c', g);
  for (const [lx, lz] of [
    [-0.2, 0.55],
    [0.2, 0.62],
    [-0.2, -0.62],
    [0.2, -0.52],
  ]) {
    a.limb(`${name}:leg`, [lx, 0.95, lz], [lx, 0.45, lz + (lz < 0 ? -0.08 : 0.02)], 0.09, 0.055, color, g);
    a.limb(`${name}:cannon`, [lx, 0.45, lz + (lz < 0 ? -0.08 : 0.02)], [lx, 0.03, lz], 0.048, 0.042, '#5a4428', g);
  }
  a.limb(`${name}:tail`, [0, 1.28, -0.95], [0.04, 0.5, -1.05], 0.028, 0.014, color, g);
}

export function buildAround(a: AtelierContext): void {
  const fences = new Batch(a, 'fences');
  const thicket = new Batch(a, 'broom');
  const wood = new Batch(a, 'oaks');

  /* ---------------- the pen's own boundary ---------------- */
  railFence(a, fences, LEFT_FENCE, 11, [LEFT_GAP]);
  railFence(a, fences, RIGHT_FENCE, 23);
  // field boundaries running on outside the pen
  railFence(a, fences, [[2.2, 8.6], [4.4, 9.4], [6.1, 9.1]], 31);
  railFence(a, fences, [[-3.3, -1.5], [-5.6, -1.2], [-8.2, -1.9], [-10.9, -1.6], [-13.4, -2.6]], 37);

  /* ---------------- dry-stone wall and gate behind the painter ---------------- */
  {
    const R = rng(61);
    const line: P2[] = [
      [-7.4, 7.7],
      [-5.0, 8.05],
      [-2.6, 8.3],
      [-1.15, 8.68],
    ];
    for (let s = 0; s + 1 < line.length; s++) {
      const [x0, z0] = line[s];
      const [x1, z1] = line[s + 1];
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.ceil(len / 0.4);
      for (let c = 0; c < 4; c++) {
        for (let i = 0; i < n; i++) {
          const t = (i + (c % 2 ? 0.5 : 0.05) + (R() - 0.5) * 0.2) / n;
          if (t > 1) continue;
          const x = x0 + (x1 - x0) * t + (R() - 0.5) * 0.06;
          const z = z0 + (z1 - z0) * t + (R() - 0.5) * 0.08;
          const top = c === 3;
          stone(a, x, z, [0.24 + R() * 0.07, top ? 0.17 : 0.15, 0.2 + R() * 0.06], pick(ROCK, R), Math.floor(R() * 1000), false, c * 0.235 + (top ? R() * 0.05 : 0));
        }
      }
      blockLine(a, x0, z0, x1, z1, 0.22);
    }
  }
  const gate = a.group('gate');
  {
    const [hx, hz] = GATE.hinge;
    const [lx, lz] = GATE.latch;
    const R = rng(3);
    for (const [x, z] of [
      [hx - 0.06, hz],
      [hx - 0.22, hz + 0.14],
      [lx + 0.06, lz],
      [lx + 0.2, lz + 0.14],
    ] as P2[]) {
      const y = a.ground(x, z);
      fences.pole([x, y - 0.2, z], [x + (R() - 0.5) * 0.08, y + 1.55 + R() * 0.2, z], 0.11, 0.075, pick(WOOD, R), { bend: 0.04, sides: 9 });
      a.block(x, z, 0.1);
    }
    // the leaf stands open into the pen (swung 80 degrees): five bars, two stiles and a brace
    const dir: P2 = [0.17, -0.985];
    const L = 1.82;
    const y = a.ground(hx, hz) + 0.08;
    const at = (s: number, h: number, off = 0): V3 => [hx + 0.08 + dir[0] * s - dir[1] * off, y + h, hz - 0.06 + dir[1] * s + dir[0] * off];
    for (const h of [0.14, 0.4, 0.66, 0.92, 1.18]) fences.pole(at(0, h), at(L, h + (R() - 0.5) * 0.05), 0.038, 0.03, pick(WOOD, R), { bend: 0.02 });
    fences.pole(at(0.03, 0), at(0.03, 1.38), 0.052, 0.045, WOOD[2], { bend: 0.01 });
    fences.pole(at(L - 0.04, 0.02), at(L - 0.04, 1.28), 0.046, 0.04, WOOD[0], { bend: 0.01 });
    fences.pole(at(0.06, 0.16, 0.05), at(L - 0.08, 1.16, 0.05), 0.036, 0.03, WOOD[3], { bend: 0.02 });
    // withy hoop that holds the gate shut, hanging on the latch post
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.014, 6, 16), mat(a, '#4a3c2a'));
    hoop.name = 'gate:hoop';
    hoop.position.set(lx + 0.06, a.ground(lx, lz) + 1.36, lz - 0.02);
    hoop.rotation.x = Math.PI / 2 - 0.25;
    hoop.castShadow = true;
    gate.add(hoop);
    blockLine(a, hx + 0.08, hz - 0.06, hx + 0.08 + dir[0] * L, hz - 0.06 + dir[1] * L, 0.06);
  }

  /* ---------------- trodden ways ---------------- */
  a.path('track:pen', [[0.15, 0.9], [0.3, 3.2], [0.25, 6.2], [0.2, 8.7], [-0.4, 11.5], [-2.2, 15], [-4.8, 18.8], [-7.2, 24]], 0.85, '#6b4526');
  a.path('lane', [[8.9, -14.5], [7.6, -9], [7.0, -3], [7.5, 3], [7.0, 8.5], [5.4, 11.8], [2.6, 13.2], [0.2, 12.2]], 1.3, '#6b4a2c');
  a.path('gap-trod', [[-1.2, -1.0], [-3.1, -2.5], [-4.6, -4.4], [-4.9, -7.5]], 0.7, '#6b4526');
  {
    // cloven prints pressed into the trod through the opening
    const R = rng(101);
    const g = a.group('hoofprints');
    const way: P2[] = [
      [-1.2, -1.0],
      [-3.1, -2.5],
      [-4.6, -4.4],
      [-4.9, -7.5],
    ];
    for (let i = 0; i < 30; i++) {
      const f = (i / 29) * (way.length - 1);
      const k = Math.min(way.length - 2, Math.floor(f));
      const x = way[k][0] + (way[k + 1][0] - way[k][0]) * (f - k) + (R() - 0.5) * 0.5;
      const z = way[k][1] + (way[k + 1][1] - way[k][1]) * (f - k) + (R() - 0.5) * 0.4;
      const y = a.ground(x, z) + 0.03;
      const yaw = Math.atan2(way[k + 1][0] - way[k][0], way[k + 1][1] - way[k][1]) + (R() - 0.5) * 0.6;
      for (const s of [-1, 1]) {
        const m = a.ellipsoid('hoofprint', [x + s * 0.024 * Math.cos(yaw), y, z - s * 0.024 * Math.sin(yaw)], [0.02, 0.006, 0.046], '#2c2015', g);
        m.rotation.y = yaw;
        m.castShadow = false;
      }
    }
  }

  /* ---------------- left: pasture, broom, an outcrop ---------------- */
  broom(a, thicket, -6.4, -3.6, 0.8, 201);
  broom(a, thicket, -8.6, 1.6, 1.0, 202);
  broom(a, thicket, -5.4, 4.4, 0.65, 203);
  broom(a, thicket, -11.2, -5.2, 0.95, 204);
  broom(a, thicket, -6.7, -7.6, 0.55, 213);
  stone(a, -10.4, -9.6, [2.1, 1.3, 1.6], ROCK[0], 1);
  stone(a, -12.0, -10.6, [1.6, 1.0, 1.3], ROCK[1], 2);
  stone(a, -9.0, -10.8, [1.0, 0.7, 0.9], ROCK[2], 3);
  stone(a, -10.9, -8.4, [0.8, 0.5, 0.7], ROCK[3], 33);
  broom(a, thicket, -11.3, -11.6, 0.95, 205, false);
  broom(a, thicket, -8.9, -12.0, 0.7, 214, false);
  a.tree('snag:outcrop-left', -9.6, -11.9, 2.4, '#5e5244', 'bare');
  stone(a, -5.2, -0.2, [0.3, 0.22, 0.26], ROCK[3], 4);
  stone(a, -7.4, -5.4, [0.42, 0.28, 0.36], ROCK[1], 5);
  stone(a, -6.2, 6.0, [0.5, 0.32, 0.4], ROCK[0], 6);
  fences.pole([-6.9, a.ground(-6.9, 0.6) + 0.07, 0.6], [-5.2, a.ground(-5.2, 1.3) + 0.1, 1.3], 0.06, 0.03, WOOD[1], { bend: 0.03 });
  fences.pole([-5.9, a.ground(-5.9, 1.0) + 0.09, 1.0], [-5.5, a.ground(-5.5, 1.7) + 0.3, 1.7], 0.03, 0.012, WOOD[1], { bend: 0.03 });

  /* ---------------- right: lane, outcrop with shrubs, loose stones ---------------- */
  stone(a, 10.2, -6.8, [2.3, 1.5, 1.8], ROCK[0], 7);
  stone(a, 12.1, -8.0, [1.8, 1.1, 1.5], ROCK[2], 8);
  stone(a, 9.3, -8.4, [1.2, 0.8, 1.0], ROCK[1], 9);
  stone(a, 11.3, -5.6, [0.9, 0.55, 0.8], ROCK[3], 34);
  broom(a, thicket, 11.0, -9.4, 1.05, 206, false);
  broom(a, thicket, 12.6, -6.2, 0.85, 207, false);
  broom(a, thicket, 8.6, -6.4, 0.6, 215, false);
  a.tree('snag:outcrop-right-1', 9.2, -9.8, 2.9, '#5e5244', 'bare');
  a.tree('snag:outcrop-right-2', 13.2, -9.2, 2.2, '#564a3c', 'bare');
  broom(a, thicket, 9.2, 1.0, 0.9, 208);
  broom(a, thicket, 5.6, -1.2, 0.55, 209);
  broom(a, thicket, 9.9, 7.4, 0.7, 216);
  {
    const R = rng(77);
    for (let i = 0; i < 16; i++) {
      const z = -12 + i * 1.5 + (R() - 0.5);
      const x = 7.2 + Math.sin(z * 0.35) * 0.4 + (R() < 0.5 ? -1 : 1) * (0.95 + R() * 0.5);
      const s = 0.12 + R() * 0.2;
      stone(a, x, z, [s, s * 0.7, s * 0.9], pick(ROCK, R), 20 + i, s > 0.3);
    }
  }
  stone(a, 9.6, 5.2, [0.95, 0.6, 0.8], ROCK[2], 10);
  stone(a, 10.6, 4.4, [0.6, 0.42, 0.55], ROCK[3], 11);

  /* ---------------- inside the pen, behind the painter ---------------- */
  {
    // hollowed-log trough by the right fence
    const x = 3.35;
    const z = 2.3;
    const y = a.ground(x, z);
    fences.pole([x, y + 0.26, z - 0.85], [x + 0.05, y + 0.28, z + 0.85], 0.25, 0.23, '#4f4230', { bend: 0, sides: 10 });
    a.box('trough:water', [x + 0.02, y + 0.46, z], [0.3, 0.07, 1.45], '#2e3530');
    fences.pole([x - 0.32, y + 0.06, z - 0.6], [x + 0.34, y + 0.06, z - 0.62], 0.07, 0.07, WOOD[2], { bend: 0 });
    fences.pole([x - 0.32, y + 0.06, z + 0.6], [x + 0.34, y + 0.06, z + 0.58], 0.07, 0.07, WOOD[4], { bend: 0 });
    a.rectBlock(x - 0.3, z - 0.9, x + 0.32, z + 0.9);
  }
  stone(a, -2.3, 3.1, [0.34, 0.22, 0.3], ROCK[1], 12);
  stone(a, 2.2, 5.6, [0.26, 0.17, 0.22], ROCK[3], 13);
  stone(a, -1.6, 6.9, [0.42, 0.26, 0.36], ROCK[0], 14);

  /* ---------------- beyond the gate: rocks, broom, the next meadow and the wood ---------------- */
  stone(a, 1.9, 9.7, [0.6, 0.42, 0.55], ROCK[1], 15);
  stone(a, 2.7, 9.9, [0.45, 0.3, 0.4], ROCK[0], 16);
  broom(a, thicket, 3.3, 10.6, 0.85, 210);
  broom(a, thicket, -4.6, 9.4, 0.95, 211);
  stone(a, -2.6, 12.3, [0.7, 0.42, 0.6], ROCK[2], 17);
  stone(a, -3.4, 11.5, [0.45, 0.3, 0.4], ROCK[3], 18);
  // oaks on the slope, crowns of different heights running into one another
  oak(a, wood, -8.6, 13.6, 6.2, 401);
  oak(a, wood, -11.4, 16.4, 7.8, 402);
  oak(a, wood, -7.4, 18.2, 6.8, 403);
  oak(a, wood, -14.4, 13.2, 5.6, 404);
  oak(a, wood, -12.4, 21.6, 8.6, 405);
  oak(a, wood, -5.6, 23.8, 7.0, 406);
  oak(a, wood, -16.8, 18.6, 7.2, 407);
  broom(a, thicket, -6.4, 12.0, 0.9, 212, false);
  beast(a, 'stock:1', 6.6, 17.4, 2.2, '#5e3618', true);
  beast(a, 'stock:2', 10.4, 21.5, -0.6, '#4a2812', true);
  beast(a, 'stock:3', 3.4, 23.6, 1.1, '#66441e', false);
  beast(a, 'stock:4', 13.2, 15.2, 2.9, '#5e3618', true);

  fences.build();
  thicket.build();
  wood.build();
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { leafCrown } from '../../atelier/flora';
import { Batch, bar, blade, blob, box, dressFoliage, groundSheet, inOpening, leafy, reliefMaterialOf, rose, seeded, tube, wearPaint, type V3 } from './shapes';
import * as T from './traces';

/* ------------------------------------------------------------------ plan (metres, +X right, -Z ahead) */

/** Lawn edge of the gravel path as painted: from behind the sitter to the top right corner. */
export const PATH_A: [number, number] = [0.37, -5.45];
const PATH_DIR: [number, number] = [0.413, -0.911];
export const PATH_WIDTH = 2.7;
/** Garden boundaries. */
export const WALL_X = -8.2;
export const WALL_Z = 9.6;
export const HEDGE_X = 7.5;
export const BED = { x0: -7.9, x1: 0.15, z0: -6.45, z1: -4.55 };
export const BENCH: [number, number] = [0.75, 8.95];
export const DOOR_Z = 1.0;

const LEAF_DARK = '#3f6444';
const LEAF = '#55704c';
const LEAF_LIGHT = '#6f8a5a';
const STONE = '#a89d86';
const STONE_DARK = '#8f8572';
const RENDER = '#cdb98f';
const RENDER_SHADE = '#b7a37c';

/** Metres to the left (lawn side) of the painted path edge. */
const leftOfPath = (x: number, z: number) => (x - PATH_A[0]) * PATH_DIR[1] - (z - PATH_A[1]) * PATH_DIR[0];
/** Metres to the right of the path's far (unpainted) edge. */
const rightOfPath = (x: number, z: number) => -leftOfPath(x, z) - PATH_WIDTH;
const westLine = (z: number) => (z > -14 ? WALL_X + 0.2 : WALL_X + 0.2 + (z + 14) * 0.227);
const eastLine = (z: number) => (z > -13 ? 12.3 : 12.3 + (-13 - z) * 0.325);

/* ------------------------------------------------------------------ rose bed */

function leafMasses(b: Batch, rnd: () => number, x0: number, x1: number, z0: number, z1: number, h: number, skip: (x: number, y: number, z: number, r: number) => boolean): void {
  const n = Math.ceil((x1 - x0) / 0.42);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n + (rnd() - 0.5) * 0.2;
    // back mass, front mass, low skirt in front
    const rows: [number, number, number][] = [
      [z0 + (z1 - z0) * 0.3, h * (0.5 + rnd() * 0.12), 0.5 + rnd() * 0.14],
      [z0 + (z1 - z0) * 0.68, h * (0.4 + rnd() * 0.12), 0.44 + rnd() * 0.12],
      [z1 - 0.12, h * 0.2, 0.27 + rnd() * 0.08],
    ];
    for (const [z, y, r] of rows) {
      const zz = z + (rnd() - 0.5) * 0.25;
      if (skip(x, y, zz, r)) continue;
      leafy(b, [x, y, zz], [r * (0.95 + rnd() * 0.3), r * (0.85 + rnd() * 0.3), r], rnd, r < 0.35 ? LEAF : LEAF_DARK, LEAF, LEAF_LIGHT, 12, 2);
    }
  }
}

export function buildRoseBed(a: AtelierContext): void {
  const rnd = seeded(101);
  const low = a.relief({ name: 'rose-bed-front', outline: T.SHRUB_LOW, depth: 4.8, thickness: 0.7, color: LEAF, shape: 'foliage', base: false });
  const high = a.relief({ name: 'rose-bed', outline: T.SHRUB_HIGH, depth: 5.6, thickness: 1.3, color: LEAF_DARK, shape: 'foliage', base: false });
  dressFoliage(a, low, T.SHRUB_LOW, 4.8, 0.7, 0.45, 110, rnd);
  dressFoliage(a, high, T.SHRUB_HIGH, 5.6, 1.3, 0.45, 220, rnd);
  a.rectBlock(BED.x0, BED.z0, BED.x1 + 0.1, BED.z1 + 0.05);

  const bed = a.group('rose-bed-modelled');
  const leaves = new Batch(rnd);
  const flowers = new Batch(rnd);
  const wood = new Batch(rnd);

  // the bed carries on west of the frame to the garden wall
  leafMasses(leaves, rnd, -7.6, -1.75, BED.z0 + 0.2, BED.z1 - 0.05, 1.75, (x, y, z, r) => inOpening(a, x, y, z, r * 1.05));
  // and behind the sitter, where the canvas hides it
  leafy(leaves, [-0.5, 0.25, -6.02], [0.19, 0.27, 0.24], rnd, LEAF_DARK, LEAF, LEAF_LIGHT, 8, 2);
  leafy(leaves, [-0.56, 0.2, -6.26], [0.18, 0.23, 0.18], rnd, LEAF_DARK, LEAF, LEAF_LIGHT, 8, 2);

  // painted blooms become modelled roses standing on the foliage
  const toPainter = new THREE.Vector3(0.1, 0.45, 1);
  const anchor = a.pixel(T.ANCHOR.flowers[0], T.ANCHOR.flowers[1], 5.22);
  rose(flowers, leaves, anchor, 0.09, rnd, toPainter);
  a.mark('flowers', high, anchor);
  for (const [u, v, depth, size] of T.BLOOMS) rose(flowers, leaves, a.pixel(u, v, depth), size, rnd, toPainter);

  // long canes arching out of the off-frame bed, each ending in a bloom
  for (let i = 0; i < 9; i++) {
    const x = -7.3 + i * 0.62 + (rnd() - 0.5) * 0.2;
    const z = -5.6 + (rnd() - 0.5) * 0.7;
    const lean = (rnd() - 0.5) * 0.7;
    const fwd = 0.25 + rnd() * 0.5;
    const h = 1.05 + rnd() * 0.45;
    const tip = new THREE.Vector3(x + lean, h - 0.08, z + fwd);
    if (inOpening(a, tip.x, tip.y, tip.z, 0.15)) continue;
    wood.add(tube([[x, 0.05, z], [x + lean * 0.25, h * 0.55, z + fwd * 0.2], [x + lean * 0.7, h, z + fwd * 0.65], [tip.x, tip.y, tip.z]], 0.011, 0.004, 5), '#5d6b3f', 0.12);
    rose(flowers, leaves, tip, 0.075 + rnd() * 0.03, rnd, new THREE.Vector3(lean, 0.3, 1));
    leaves.add(blob([x + lean * 0.5, h * 0.82, z + fwd * 0.45], [0.09, 0.05, 0.08], rnd, 0.4, 1), LEAF_LIGHT, 0.14);
  }
  // blooms scattered over the off-frame masses
  for (let i = 0; i < 26; i++) {
    const x = -7.6 + rnd() * 5.7;
    const z = BED.z1 - 0.1 - rnd() * 0.75;
    const y = 0.42 + rnd() * 0.5 + (BED.z1 - z) * 0.25;
    if (inOpening(a, x, y, z, 0.12)) continue;
    rose(flowers, leaves, new THREE.Vector3(x, y, z), 0.06 + rnd() * 0.035, rnd, new THREE.Vector3((rnd() - 0.5) * 0.8, 0.5, 1));
  }

  // the single shoot right of her face: stem, three leaves, one bloom
  a.erase(T.ROSE_SHOOT, 8);
  const bloom = a.pixel(0.535, 0.286, 5.6);
  wood.add(tube([[bloom.x - 0.05, 0.02, -5.66], [bloom.x - 0.035, bloom.y * 0.5, -5.63], [bloom.x, bloom.y - 0.02, bloom.z]], 0.005, 0.003, 5), '#6c8355', 0.1);
  leaves.add(blob([bloom.x - 0.075, bloom.y * 0.42, -5.64], [0.035, 0.012, 0.022], rnd, 0.3, 1), LEAF_LIGHT, 0.14);
  leaves.add(blob([bloom.x + 0.03, bloom.y * 0.66, -5.62], [0.032, 0.012, 0.02], rnd, 0.3, 1), LEAF_LIGHT, 0.14);
  rose(flowers, flowers, bloom, 0.06, rnd, toPainter);
  a.block(bloom.x - 0.04, -5.64, 0.06);

  leaves.mesh(a, 'rose-bed:leaves', bed);
  flowers.mesh(a, 'rose-bed:roses', bed);
  wood.mesh(a, 'rose-bed:canes', bed);

  groundSheet(a, 'rose-bed:earth', {
    x0: BED.x0 - 0.4,
    x1: BED.x1 + 0.4,
    z0: BED.z0 - 0.4,
    z1: BED.z1 + 0.4,
    step: 0.3,
    inside: (x, z) => Math.min(x - BED.x0, BED.x1 - x, BED.z1 - z, z - BED.z0),
    colors: ['#676443', '#58593c', '#7a714d'],
    feather: 0.25,
    lift: 0.03,
  });
}

/* ------------------------------------------------------------------ sword-leaved rosette */

export function buildYucca(a: AtelierContext): [number, number] {
  const rnd = seeded(202);
  const painted = a.relief({ name: 'yucca', outline: T.YUCCA, depth: 7.0, thickness: 0.55, color: '#617c66', shape: 'foliage', base: false });
  const heart = a.pixel(0.24, 0.118, 7.0);
  const g = a.group('yucca-modelled');
  const wood = new Batch(rnd);
  wood.add(bar([heart.x, 0, heart.z - 0.06], [heart.x + 0.02, heart.y - 0.08, heart.z - 0.04], 0.1, 0.075, 9), '#6d5c45', 0.14, '#857256');
  for (const y of [0.18, 0.36, 0.54, 0.7]) wood.add(bar([heart.x, y, heart.z - 0.055], [heart.x, y + 0.03, heart.z - 0.055], 0.1, 0.092, 9), '#54462f', 0.1);
  wood.mesh(a, 'yucca:trunk', g);

  // blades of the half of the rosette the canvas does not show: above the top edge and behind
  const blades = new Batch(rnd);
  const dir = new THREE.Vector3();
  const base = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const p = new THREE.Vector3();
  let made = 0;
  for (let i = 0; i < 420 && made < 110; i++) {
    dir.set(rnd() * 2 - 1, rnd() * 1.5 - 0.42, rnd() * 2 - 1);
    if (dir.lengthSq() > 1.2 || dir.lengthSq() < 0.05) continue;
    dir.normalize();
    const len = 0.5 + rnd() * 0.32;
    const droop = 0.1 + rnd() * 0.22;
    base.copy(heart).addScaledVector(dir, 0.05);
    tip.copy(base).addScaledVector(dir, len);
    tip.y -= droop * len;
    const above = (uv: { u: number; v: number } | null) => !uv || uv.v < -0.02;
    const hidden = (uv: { u: number; v: number } | null) => !!uv && uv.u > 0.135 && uv.u < 0.335 && uv.v < 0.16 && uv.v > 0.02;
    let start = 0;
    if (!(dir.z < -0.35 && hidden(a.project(tip)) && hidden(a.project(p.copy(base).lerp(tip, 0.5))))) {
      // not wholly behind the painted rosette: keep only the length that rises past the top of the canvas
      if (!above(a.project(tip))) continue;
      start = 1;
      for (let t = 0.1; t < 1; t += 0.1) {
        p.copy(base).addScaledVector(dir, len * t);
        p.y -= droop * len * t * t;
        if (above(a.project(p))) {
          start = t;
          break;
        }
      }
      if (start > 0.75) continue;
      // restart the blade where it leaves the frame, on the same arc
      base.addScaledVector(dir, len * start);
      base.y -= droop * len * start * start;
      dir.set(dir.x, dir.y - 2 * droop * start, dir.z).normalize();
    }
    blades.add(blade(base, dir, len * (1 - start), (0.05 + rnd() * 0.025) * (1 - 0.6 * start), droop * (1 - start)), rnd() < 0.5 ? '#6b8a74' : '#5d7d70', 0.14, '#86a08a');
    made++;
  }
  blades.mesh(a, 'yucca:blades', g, true);

  // the whole rosette as real sword leaves wearing the canvas: unchanged from the painter's
  // eye, but from the lawn or the rose bed the plant is leaves, not a cushion
  const worn = new Batch(rnd);
  for (let i = 0; i < 150; i++) {
    dir.set(rnd() * 2 - 1, rnd() * 1.5 - 0.42, rnd() * 2 - 1);
    if (dir.lengthSq() > 1.2 || dir.lengthSq() < 0.05) continue;
    dir.normalize();
    const len = 0.5 + rnd() * 0.3;
    const droop = 0.1 + rnd() * 0.22;
    base.copy(heart).addScaledVector(dir, 0.05);
    // a leaf that rises past the top of the canvas has no paint to wear: the plain blades above cover it
    tip.copy(base).addScaledVector(dir, len);
    const tipUv = a.project(tip);
    if (!tipUv || tipUv.v < 0.03 || tipUv.u < 0.02 || tipUv.u > 0.98) continue;
    const leaf = blade(base, dir, len, 0.055 + rnd() * 0.025, droop);
    const back = leaf.clone();
    const idx = back.getIndex();
    if (idx) for (let k = 0; k < idx.count; k += 3) {
      const t = idx.getX(k + 1);
      idx.setX(k + 1, idx.getX(k + 2));
      idx.setX(k + 2, t);
    }
    back.computeVertexNormals();
    worn.add(leaf, '#ffffff', 0);
    worn.add(back, '#ffffff', 0);
  }
  const skin = reliefMaterialOf(painted);
  if (skin) {
    const m = worn.mesh(a, 'yucca:painted-blades', painted, false, skin, true);
    if (m) wearPaint(m, a.eye, 1);
  }
  a.block(heart.x, heart.z, 0.5);
  return [heart.x, heart.z];
}

/* ------------------------------------------------------------------ lawns */

export function buildLawns(a: AtelierContext): void {
  const greens: [string, string, string] = ['#70865d', '#7f9566', '#5f7a53'];
  // the painted lawn, continued west to the wall and north to the far hedge
  groundSheet(a, 'lawn', {
    x0: -13.5,
    x1: 14,
    z0: -40,
    z1: -4.5,
    step: 0.5,
    inside: (x, z) => {
      const south = (x < 0 ? BED.z0 : x < 0.3 ? BED.z0 + ((x - 0) / 0.3) * 1.2 : -5.25) - z;
      return Math.min(leftOfPath(x, z), south, x - westLine(z), z + 39.7);
    },
    colors: greens,
  });
  // lawn on the far side of the path, with the orchard trees
  groundSheet(a, 'east-lawn', {
    x0: 2.5,
    x1: 20,
    z0: -40,
    z1: -4.3,
    step: 0.5,
    inside: (x, z) => Math.min(rightOfPath(x, z), -4.9 - z, eastLine(z) - x, z + 39.7),
    colors: greens,
  });
  // two panels flanking the walk to the bench
  groundSheet(a, 'south-lawn-west', {
    x0: -8.4,
    x1: -0.5,
    z0: 2.6,
    z1: 9.8,
    step: 0.4,
    inside: (x, z) => Math.min(-0.9 - x, x - (WALL_X + 0.2), z - 3.0, WALL_Z - 0.2 - z),
    colors: ['#6c8459', '#5d7850', '#7b9163'],
  });
  groundSheet(a, 'south-lawn-east', {
    x0: 2,
    x1: 7.6,
    z0: 2.6,
    z1: 9.8,
    step: 0.4,
    inside: (x, z) => Math.min(x - 2.4, HEDGE_X - 0.45 - x, z - 3.0, WALL_Z - 0.2 - z),
    colors: ['#6c8459', '#5d7850', '#7b9163'],
  });

  // low stone edging, only where the canvas does not look
  const stones = new Batch(seeded(303));
  const rnd = seeded(304);
  const edge = (x0: number, z0: number, x1: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(len / 0.26));
    const rot = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const x = x0 + (x1 - x0) * t + (rnd() - 0.5) * 0.03;
      const z = z0 + (z1 - z0) * t + (rnd() - 0.5) * 0.03;
      if (inOpening(a, x, 0.06, z, 0.2)) continue;
      const h = 0.06 + rnd() * 0.035;
      stones.add(box([x, h / 2 - 0.01, z], [0.2 + rnd() * 0.05, h, 0.09 + rnd() * 0.03], rot + (rnd() - 0.5) * 0.16, 0, (rnd() - 0.5) * 0.08), STONE, 0.14, STONE_DARK);
    }
  };
  const rx = (z: number) => PATH_A[0] + ((z - PATH_A[1]) / PATH_DIR[1]) * PATH_DIR[0] + PATH_WIDTH / 0.911;
  edge(rx(-4.9), -4.9, rx(-14), -14);
  edge(rx(-4.9), -4.9, HEDGE_X - 0.3, -4.9);
  edge(-0.9, 3.0, -0.9, WALL_Z - 0.25);
  edge(2.4, 3.0, 2.4, WALL_Z - 0.25);
  edge(WALL_X + 0.25, 3.0, -0.9, 3.0);
  edge(2.4, 3.0, HEDGE_X - 0.5, 3.0);
  stones.mesh(a, 'edging', a.group('edging'));
}

/* ------------------------------------------------------------------ walls, door, climbing roses */

function wallRun(b: Batch, rnd: () => number, x0: number, z0: number, x1: number, z1: number, h: number): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const rot = Math.atan2(-(z1 - z0), x1 - x0);
  const n = Math.max(1, Math.round(len / 1.4));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = x0 + (x1 - x0) * t;
    const z = z0 + (z1 - z0) * t;
    // rendered panel on a slightly thicker plinth
    b.add(box([x, h / 2 + 0.12, z], [len / n + 0.004, h - 0.24, 0.4], rot), RENDER, 0.07, RENDER_SHADE);
    b.add(box([x, 0.12, z], [len / n + 0.004, 0.26, 0.46], rot), '#b3a183', 0.08, '#9c8d72');
  }
  const m = Math.max(1, Math.round(len / 0.52));
  for (let i = 0; i < m; i++) {
    const t = (i + 0.5) / m;
    b.add(box([x0 + (x1 - x0) * t, h + 0.04 + rnd() * 0.012, z0 + (z1 - z0) * t], [len / m - 0.012, 0.09, 0.54], rot + (rnd() - 0.5) * 0.02), STONE, 0.12, STONE_DARK);
  }
}

function pier(b: Batch, x: number, z: number, h: number): void {
  b.add(box([x, (h + 0.22) / 2, z], [0.52, h + 0.22, 0.52]), '#c4b189', 0.06, RENDER_SHADE);
  b.add(box([x, h + 0.26, z], [0.64, 0.09, 0.64]), STONE, 0.1, STONE_DARK);
  const cap = new THREE.ConeGeometry(0.42, 0.2, 4);
  cap.rotateY(Math.PI / 4);
  cap.translate(x, h + 0.4, z);
  b.add(cap, STONE, 0.1, STONE_DARK);
}

/** Climbing rose on a wall face: stems from the ground, leaf masses near the top, blooms on them. */
function climber(leaves: Batch, flowers: Batch, wood: Batch, rnd: () => number, at: [number, number], normal: [number, number], h: number, spread: number): void {
  const tx = -normal[1];
  const tz = normal[0];
  const stems = 2 + Math.floor(rnd() * 2);
  for (let i = 0; i < stems; i++) {
    const s0 = (rnd() - 0.5) * 0.3;
    const s1 = (rnd() - 0.5) * spread * 1.4;
    const top = h * (0.8 + rnd() * 0.25);
    const q = (s: number, y: number, off: number): V3 => [at[0] + tx * s + normal[0] * off, y, at[1] + tz * s + normal[1] * off];
    wood.add(tube([q(s0, 0.02, 0.07), q(s0 + (s1 - s0) * 0.3, top * 0.4, 0.05), q(s0 + (s1 - s0) * 0.7, top * 0.75, 0.06), q(s1, top, 0.07)], 0.016, 0.006, 5), '#5f5a3c', 0.14);
  }
  const n = 16 + Math.floor(rnd() * 5);
  for (let i = 0; i < n; i++) {
    const s = (rnd() - 0.5) * spread * 2.3;
    // most of the growth hangs over the coping, some trails down the face
    const q = rnd();
    const y = h * (1.12 - 0.72 * Math.pow(q, 1.4));
    const r = 0.19 + rnd() * 0.15;
    const off = 0.07 + rnd() * 0.08 + (y > h ? -0.12 : 0);
    const c: V3 = [at[0] + tx * s + normal[0] * off, y, at[1] + tz * s + normal[1] * off];
    const flat = y > h ? 0.9 : 0.5;
    const rn = r * flat;
    leafy(leaves, c, [Math.abs(normal[0]) > 0.5 ? rn : r * 1.2, r * 0.85, Math.abs(normal[1]) > 0.5 ? rn : r * 1.2], rnd, LEAF_DARK, LEAF, LEAF_LIGHT, 7, 1);
    if (rnd() < 0.62) {
      const bs = s + (rnd() - 0.5) * r * 1.4;
      const by = y + (rnd() - 0.5) * r;
      rose(flowers, leaves, new THREE.Vector3(at[0] + tx * bs + normal[0] * (off + rn * 0.95), by, at[1] + tz * bs + normal[1] * (off + rn * 0.95)), 0.09 + rnd() * 0.045, rnd, new THREE.Vector3(normal[0], 0.25, normal[1]));
    }
  }
}

export function buildWalls(a: AtelierContext): void {
  const rnd = seeded(404);
  const H = 2.3;
  const g = a.group('garden-wall');
  const b = new Batch(rnd);
  // west wall with the door opening, south wall behind the bench
  wallRun(b, rnd, WALL_X, -14, WALL_X, DOOR_Z - 0.55, H);
  wallRun(b, rnd, WALL_X, DOOR_Z + 0.55, WALL_X, WALL_Z, H);
  b.add(box([WALL_X, 2.14, DOOR_Z], [0.4, 0.32, 1.12]), RENDER, 0.06, RENDER_SHADE);
  b.add(box([WALL_X, H + 0.045, DOOR_Z], [0.54, 0.09, 1.14]), STONE, 0.1, STONE_DARK);
  wallRun(b, rnd, WALL_X, WALL_Z, HEDGE_X + 0.6, WALL_Z, H);
  for (const z of [-14, -9.2, -4.4, 5.3]) pier(b, WALL_X, z, H);
  for (const x of [WALL_X, -3.4, 4.6, HEDGE_X + 0.6]) pier(b, x, WALL_Z, H);
  b.mesh(a, 'garden-wall:masonry', g);

  /* green plank door in a stone arch */
  const door = a.group('green-door');
  const d = new Batch(seeded(405));
  const face = WALL_X + 0.2; // inner face of the wall
  const leafX = face - 0.1;
  for (let i = 0; i < 5; i++) {
    d.add(box([leafX, 0.985, DOOR_Z - 0.4 + i * 0.2], [0.04, 1.95, 0.192]), ['#5f7f5c', '#6a8a63', '#55744f', '#628260', '#5a7a57'][i], 0.07, '#4d6b4a');
  }
  for (const y of [0.4, 1.52]) {
    d.add(box([leafX + 0.034, y, DOOR_Z], [0.03, 0.11, 0.96]), '#587856', 0.06);
    d.add(box([leafX + 0.052, y, DOOR_Z - 0.26], [0.008, 0.045, 0.44]), '#3a3936', 0.08);
    d.add(box([leafX + 0.05, y, DOOR_Z - 0.485], [0.02, 0.09, 0.03]), '#3a3936', 0.06);
  }
  d.add(tube([[leafX + 0.03, 0.46, DOOR_Z - 0.44], [leafX + 0.032, 0.95, DOOR_Z], [leafX + 0.03, 1.46, DOOR_Z + 0.44]], 0.022, 0.022, 4), '#587856', 0.06);
  const ring = new THREE.TorusGeometry(0.042, 0.007, 6, 16);
  ring.rotateY(Math.PI / 2);
  ring.translate(leafX + 0.04, 1.0, DOOR_Z + 0.36);
  d.add(ring, '#3a3936', 0.06);
  d.add(box([leafX + 0.026, 1.03, DOOR_Z + 0.36], [0.008, 0.13, 0.06]), '#3a3936', 0.06);
  // jambs, seven voussoirs and the worn step
  for (const side of [-1, 1]) {
    for (let k = 0; k < 3; k++) d.add(box([WALL_X, 0.33 + k * 0.655, DOOR_Z + side * 0.6], [0.47, 0.645, 0.2 + (k % 2) * 0.05]), STONE, 0.1, STONE_DARK);
  }
  const R = 0.8;
  const yc = 1.42;
  for (let k = -3; k <= 3; k++) {
    const th = (k * 14 * Math.PI) / 180;
    d.add(box([WALL_X, yc + (R + 0.11) * Math.cos(th), DOOR_Z + (R + 0.11) * Math.sin(th)], [0.47, 0.22, k === 0 ? 0.2 : 0.185], 0, th), k === 0 ? '#b8ad95' : STONE, 0.1, STONE_DARK);
  }
  d.add(box([face + 0.24, 0.035, DOOR_Z], [0.5, 0.08, 1.3]), STONE, 0.1, STONE_DARK);
  d.mesh(a, 'green-door:joinery', door);

  /* climbing roses along both walls */
  const leaves = new Batch(rnd);
  const flowers = new Batch(rnd);
  const wood = new Batch(rnd);
  for (let z = -13.2; z < WALL_Z - 0.5; z += 1.45) {
    if (Math.abs(z - DOOR_Z) < 1.0) continue;
    climber(leaves, flowers, wood, rnd, [face, z + (rnd() - 0.5) * 0.3], [1, 0], H, 0.72);
  }
  for (let x = WALL_X + 0.9; x < HEDGE_X; x += 1.45) climber(leaves, flowers, wood, rnd, [x + (rnd() - 0.5) * 0.3, WALL_Z - 0.2], [0, -1], H, 0.72);
  const roses = a.group('wall-roses');
  leaves.mesh(a, 'wall-roses:leaves', roses);
  flowers.mesh(a, 'wall-roses:blooms', roses);
  wood.mesh(a, 'wall-roses:stems', roses);
}

/* ------------------------------------------------------------------ hedges, trellis, bench, trees, props */

function hedgeRun(b: Batch, rnd: () => number, x0: number, z0: number, x1: number, z1: number, h: number, w: number, detail: number, skip?: (x: number, y: number, z: number, r: number) => boolean): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / (w * 0.62)));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t + (rnd() - 0.5) * w * 0.15;
    const z = z0 + (z1 - z0) * t + (rnd() - 0.5) * w * 0.15;
    const hh = h * (0.9 + rnd() * 0.2);
    if (skip && skip(x, hh * 0.5, z, w)) continue;
    leafy(b, [x, hh * 0.3, z], [w * 0.66, hh * 0.42, w * 0.66], rnd, LEAF_DARK, LEAF_DARK, LEAF, detail > 1 ? 9 : 5, detail);
    leafy(b, [x + (rnd() - 0.5) * w * 0.2, hh * 0.72, z + (rnd() - 0.5) * w * 0.2], [w * 0.56, hh * 0.33, w * 0.56], rnd, LEAF_DARK, LEAF, LEAF_LIGHT, detail > 1 ? 12 : 6, detail);
  }
}

export function buildHedges(a: AtelierContext): void {
  const rnd = seeded(505);
  const near = new Batch(rnd);
  hedgeRun(near, rnd, HEDGE_X, WALL_Z - 0.4, HEDGE_X, -4.5, 1.9, 0.85, 2);
  hedgeRun(near, rnd, HEDGE_X + 0.6, -4.75, 12.4, -4.95, 1.7, 0.8, 2);
  hedgeRun(near, rnd, 12.5, -5.2, 12.5, -13, 1.8, 0.9, 1);
  near.mesh(a, 'east-hedge', a.group('east-hedge'));
  // blooms on the terrace side of the east hedge
  const flowers = new Batch(rnd);
  const calyx = new Batch(rnd);
  for (let i = 0; i < 22; i++) {
    const z = -4 + rnd() * 13;
    rose(flowers, calyx, new THREE.Vector3(HEDGE_X - 0.5 - rnd() * 0.08, 0.7 + rnd() * 1.0, z), 0.08 + rnd() * 0.04, rnd, new THREE.Vector3(-1, 0.3, 0));
  }
  flowers.mesh(a, 'east-hedge:roses', a.scene);
  calyx.mesh(a, 'east-hedge:calyx', a.scene);

  const far = new Batch(rnd);
  hedgeRun(far, rnd, -18, -40.2, 21, -40.2, 2.6, 1.7, 1);
  hedgeRun(far, rnd, WALL_X - 0.2, -14.6, -14, -39.5, 2.3, 1.4, 1);
  hedgeRun(far, rnd, 12.6, -13.4, 21, -39.5, 2.2, 1.4, 1);
  far.mesh(a, 'far-hedge', a.group('far-hedge'));
}

export function buildTrellis(a: AtelierContext): void {
  const rnd = seeded(606);
  const g = a.group('trellis');
  const b = new Batch(rnd);
  const x = HEDGE_X - 0.75;
  const z0 = -0.7;
  const z1 = 1.3;
  const white = '#dcd8c9';
  const grey = '#c2beab';
  for (const z of [z0, z1]) {
    b.add(box([x, 1.1, z], [0.065, 2.2, 0.065]), white, 0.06, grey);
    b.add(blob([x, 2.25, z], [0.05, 0.06, 0.05], rnd, 0.05, 1), white, 0.05);
  }
  b.add(box([x, 2.14, (z0 + z1) / 2], [0.05, 0.06, z1 - z0 + 0.16]), white, 0.06, grey);
  b.add(box([x, 0.2, (z0 + z1) / 2], [0.045, 0.05, z1 - z0]), white, 0.06, grey);
  for (let i = 1; i <= 7; i++) b.add(box([x, 1.15, z0 + ((z1 - z0) * i) / 8], [0.016, 1.92, 0.032]), white, 0.08, grey);
  for (let k = 0; k < 8; k++) b.add(box([x - 0.016, 0.34 + k * 0.243, (z0 + z1) / 2], [0.016, 0.032, z1 - z0]), white, 0.08, grey);
  b.mesh(a, 'trellis:lattice', g);

  const leaves = new Batch(rnd);
  const flowers = new Batch(rnd);
  const wood = new Batch(rnd);
  for (let i = 0; i < 3; i++) {
    const zs = z0 + 0.3 + i * 0.7;
    wood.add(tube([[x - 0.05, 0.02, zs], [x - 0.04, 0.8, zs + (rnd() - 0.5) * 0.4], [x - 0.045, 1.5, zs + (rnd() - 0.5) * 0.7], [x - 0.04, 2.05, zs + (rnd() - 0.5) * 0.6]], 0.014, 0.005, 5), '#5f5a3c', 0.12);
  }
  for (let i = 0; i < 9; i++) {
    const z = z0 + 0.1 + rnd() * (z1 - z0 - 0.2);
    const y = 0.55 + rnd() * 1.6;
    const r = 0.16 + rnd() * 0.14;
    leafy(leaves, [x - 0.08, y, z], [r * 0.45, r, r * 1.2], rnd, LEAF_DARK, LEAF, LEAF_LIGHT, 7, 1);
    if (rnd() < 0.8) rose(flowers, leaves, new THREE.Vector3(x - 0.08 - r * 0.42, y + (rnd() - 0.5) * r, z + (rnd() - 0.5) * r), 0.085 + rnd() * 0.04, rnd, new THREE.Vector3(-1, 0.25, 0));
  }
  leaves.mesh(a, 'trellis:leaves', g);
  flowers.mesh(a, 'trellis:roses', g);
  wood.mesh(a, 'trellis:stems', g);
  a.rectBlock(x - 0.12, z0 - 0.05, x + 0.1, z1 + 0.05);
}

export function buildBench(a: AtelierContext): void {
  const rnd = seeded(707);
  const g = a.group('bench');
  const b = new Batch(rnd);
  const [x, z] = BENCH;
  const tones = ['#9aa08a', '#8c927d', '#a5a892'];
  for (let i = 0; i < 3; i++) b.add(box([x, 0.445, z - 0.125 + i * 0.125], [1.5, 0.036, 0.112], (rnd() - 0.5) * 0.008), tones[i], 0.08, '#7f8672');
  for (const sx of [-0.61, 0.61]) {
    for (const dz of [-0.13, 0.13]) b.add(box([x + sx, 0.213, z + dz], [0.065, 0.426, 0.065]), '#8c927d', 0.08, '#767d69');
    b.add(box([x + sx, 0.385, z], [0.05, 0.075, 0.33]), '#8c927d', 0.08);
    b.add(box([x + sx, 0.13, z], [0.045, 0.05, 0.26]), '#8c927d', 0.08);
  }
  b.add(box([x, 0.13, z], [1.2, 0.05, 0.045]), '#8c927d', 0.08);
  // left on the bench: a closed book and a folded grey-blue shawl
  b.add(box([x - 0.42, 0.48, z + 0.02], [0.19, 0.032, 0.135], 0.35), '#7a3a34', 0.06);
  b.add(box([x - 0.42, 0.48, z + 0.02], [0.18, 0.026, 0.14], 0.35), '#e3dcc8', 0.04);
  b.add(blob([x + 0.38, 0.5, z], [0.2, 0.045, 0.13], rnd, 0.22, 2), '#8f9bb0', 0.08, '#a9b2c0');
  b.mesh(a, 'bench:planks', g);
  a.rectBlock(x - 0.75, z - 0.2, x + 0.75, z + 0.2);
}

export function buildTrees(a: AtelierContext): void {
  const rnd = seeded(808);
  // the shade tree over the walk to the bench, with two long modelled boughs
  const tx = -4.4;
  const tz = 6.2;
  a.tree('shade-tree', tx, tz, 8.5, '#5f7f50', 'broadleaf');
  const wood = new Batch(rnd);
  const leafMasses: Array<{ center: [number, number, number]; radius: [number, number, number] }> = [];
  const boughs: V3[][] = [
    [[tx + 0.1, 2.3, tz + 0.05], [tx + 1.3, 3.2, tz + 0.5], [tx + 2.6, 3.7, tz + 1.1], [tx + 3.7, 3.65, tz + 1.6]],
    [[tx - 0.05, 2.7, tz - 0.1], [tx - 0.5, 3.5, tz - 1.2], [tx - 0.3, 4.0, tz - 2.3], [tx + 0.3, 4.1, tz - 3.1]],
  ];
  for (const pts of boughs) {
    wood.add(tube(pts, 0.11, 0.035, 7), '#5a4a38', 0.14, '#6f5d47');
    for (let i = 1; i < pts.length; i++) {
      const [px, py, pz] = pts[i];
      for (let k = 0; k < 3; k++) {
        const r = 0.55 + rnd() * 0.35;
        // a leaf mass fed to the shared crown builder (brushed, not a smooth ball)
        leafMasses.push({ center: [px + (rnd() - 0.5) * 1.1, py + 0.25 + rnd() * 0.5, pz + (rnd() - 0.5) * 1.1], radius: [r * 1.2, r * 0.7, r * 1.1] });
      }
      // a twig from the bough up into each leaf mass
      wood.add(bar([px, py, pz], [px + (rnd() - 0.5) * 0.4, py + 0.6, pz + (rnd() - 0.5) * 0.4], 0.03, 0.01, 5), '#5a4a38', 0.12);
    }
  }
  const g = a.group('shade-tree-boughs');
  wood.mesh(a, 'shade-tree:boughs', g);
  const leafMesh = new THREE.Mesh(leafCrown(leafMasses, '#5f7f50', 'shade-tree:bough-leaves'), new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }));
  leafMesh.name = 'shade-tree:bough-leaves';
  g.add(leafMesh);

  // orchard trees east of the path, all outside the frame
  a.tree('orchard-1', 8.4, -9.5, 4.6, '#6c8b57', 'broadleaf');
  a.tree('orchard-2', 10.2, -15.5, 5.6, '#5f8052', 'broadleaf');
  a.tree('orchard-3', 10.6, -8.0, 3.9, '#75935e', 'broadleaf');
  // trees behind the far hedge and outside the walls close the sky line
  const outer: [number, number, number, string][] = [
    [-15, -45, 9, '#557549'],
    [-7, -45.5, 11.5, '#4f7048'],
    [1.5, -44.5, 8.5, '#5f7f50'],
    [9, -45.5, 12, '#527349'],
    [17, -44.5, 9.5, '#5b7a4d'],
    [-11.6, -19, 7.5, '#56764b'],
    [-14.5, -28, 9, '#4f7048'],
    [-11.2, -6.5, 9.5, '#557549'],
    [-10.8, 4.5, 8, '#5f7f50'],
    [3.8, 12.8, 9, '#527349'],
    [-6.6, 12.4, 7.5, '#5b7a4d'],
    [10.8, 3.6, 8.5, '#557549'],
    [11.2, -1.6, 6.5, '#628253'],
  ];
  outer.forEach(([x, z, h, c], i) => a.tree(`garden-tree-${i + 1}`, x, z, h, c, 'broadleaf'));
}

export function buildWateringCan(a: AtelierContext): [number, number] {
  const x = -2.35;
  const z = -3.95;
  const g = a.group('watering-can');
  const b = new Batch(seeded(909));
  const zinc = '#8f9a98';
  const dark = '#737d7c';
  b.add(bar([x, 0, z], [x, 0.3, z], 0.13, 0.12, 16), zinc, 0.08, dark);
  b.add(bar([x, 0.3, z], [x, 0.31, z], 0.125, 0.125, 16), dark, 0.06);
  b.add(bar([x + 0.1, 0.07, z + 0.03], [x + 0.44, 0.34, z + 0.12], 0.024, 0.014, 8), zinc, 0.08, dark);
  b.add(bar([x + 0.44, 0.34, z + 0.12], [x + 0.49, 0.38, z + 0.133], 0.016, 0.045, 10), dark, 0.06);
  b.add(tube([[x - 0.11, 0.26, z - 0.03], [x - 0.24, 0.3, z - 0.07], [x - 0.25, 0.14, z - 0.07], [x - 0.12, 0.06, z - 0.035]], 0.011, 0.011, 5), dark, 0.06);
  b.add(tube([[x - 0.09, 0.3, z - 0.02], [x - 0.02, 0.43, z], [x + 0.08, 0.3, z + 0.02]], 0.009, 0.009, 5), dark, 0.06);
  b.mesh(a, 'watering-can:zinc', g);
  a.block(x, z, 0.16);
  return [x, z];
}

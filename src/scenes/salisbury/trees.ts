import * as THREE from 'three';
import * as T from './trace';
import type { Tools, V3 } from './tools';

const BARK = '#4b3b2b';
const BARK_DARK = '#2a2219';
const ELM_LEAF = ['#62642f', '#7a7038', '#8f7c3f', '#9c7642'];
const DARK_LEAF = ['#2c3220', '#3a4126', '#4b502d', '#5f5932'];
const OAK_LEAF = ['#3d4b24', '#50602c', '#667033', '#7c7a3a'];
const WILLOW_LEAF = ['#5b6a2c', '#7a8438', '#98a049', '#b0b060'];

/** A seeded stream, so the leaf clumps that break the frame's edges are the same on every build. */
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** The leaning elm: traced trunk, four traced crown masses at their own depths, real boughs and leaf masses in depth. */
export function buildLeaningElm(t: Tools): void {
  const { a, P } = t;
  const D = 22;
  const g = a.group('leaning-elm');
  const trunk = a.relief({ name: 'leaning-elm:trunk', outline: T.ELM_TRUNK, depth: D, thickness: 1.1, color: BARK, shape: 'rounded', relief: 0.5 });
  g.add(trunk);
  // depth order of the overlapping masses, nearest first: crown-left, crown-low, trunk, crown-right, crown-top
  a.mark('main-tree', trunk, P(0.393452, 0.6558, D - 0.4));
  // root flares running out on the far side and toward the water
  const foot = P(0.33, 0.862, D);
  for (const [dx, dz, r] of [[-0.9, -0.9, 0.2], [0.7, -1.0, 0.18], [0.1, -1.4, 0.22], [-0.3, -1.2, 0.16]] as const) {
    a.limb('leaning-elm:root', [foot.x + dx * 0.25, foot.y + 0.45, foot.z + dz * 0.25], [foot.x + dx, a.ground(foot.x + dx, foot.z + dz) - 0.05, foot.z + dz], r, r * 0.4, BARK, g);
  }

  g.add(a.relief({ name: 'leaning-elm:crown-left', outline: T.ELM_CROWN_LEFT, depth: D - 1.7, thickness: 3, color: ELM_LEAF[1], shape: 'foliage', relief: 0.3, base: false }));
  g.add(a.relief({ name: 'leaning-elm:crown-top', outline: T.ELM_CROWN_TOP, depth: D + 1.8, thickness: 3, color: ELM_LEAF[2], shape: 'foliage', relief: 0.3, base: false }));
  g.add(a.relief({ name: 'leaning-elm:crown-right', outline: T.ELM_CROWN_RIGHT, depth: D + 0.9, thickness: 2.4, color: ELM_LEAF[2], shape: 'foliage', relief: 0.3, base: false }));
  g.add(a.relief({ name: 'leaning-elm:crown-low', outline: T.ELM_CROWN_LOW, depth: D - 1.0, thickness: 2, color: ELM_LEAF[0], shape: 'foliage', relief: 0.3, base: false }));

  // boughs: from the fork and from the trunk, each going its own way in depth
  const fork = P(0.397, 0.225, D + 0.1);
  const boughs: Array<[THREE.Vector3[], number, number]> = [
    [[fork, P(0.36, 0.14, D + 0.6), P(0.33, 0.08, D + 1.4), P(0.3, 0.03, D + 2.2)], 0.22, 0.07],
    [[fork, P(0.415, 0.125, D + 1.9), P(0.425, 0.04, D + 2.6), P(0.43, -0.05, D + 3.2)], 0.2, 0.08],
    [[fork, P(0.445, 0.165, D + 1.1), P(0.475, 0.135, D + 2.0), P(0.5, 0.1, D + 2.6)], 0.16, 0.06],
    [[fork, P(0.39, 0.13, D + 2.4), P(0.37, 0.05, D + 4)], 0.2, 0.07],
    [[P(0.386, 0.4, D + 0.1), P(0.34, 0.372, D + 0.2), P(0.3, 0.362, D + 0.6)], 0.12, 0.04],
    [[P(0.401, 0.42, D + 0.2), P(0.45, 0.4, D + 0.9), P(0.49, 0.39, D + 1.6)], 0.12, 0.04],
  ];
  boughs.forEach(([pts, r0, r1], i) => t.limbs(`leaning-elm:bough-${i}`, pts, r0, r1, '#5e4a34', g));

  // leaf masses behind the painted crown and above the frame, so the crown is round from every side
  const masses: Array<[number, number, number, V3]> = [
    [0.29, 0.17, D + 3.4, [2.0, 2.0, 2.2]],
    [0.28, 0.27, D + 2.2, [1.2, 1.2, 1.5]],
    [0.47, 0.045, D + 4.6, [2.0, 1.1, 2.2]],
    [0.49, 0.27, D + 2.4, [0.6, 1.3, 1.2]],
    [0.42, 0.44, D + 1.9, [1.5, 1.5, 1.5]],
    [0.32, 0.2, D + 4.2, [1.4, 1.2, 1.5]],
    [0.3, -0.12, D + 1.5, [3.0, 1.8, 2.8]],
    [0.44, -0.12, D + 3, [3.2, 1.9, 3.0]],
    [0.37, -0.24, D + 0.2, [2.6, 1.8, 2.6]],
    [0.52, -0.1, D + 1, [2.0, 1.3, 2.0]],
  ];
  masses.forEach(([u, v, d, r], i) => t.leaves(`leaning-elm:leaves-${i}`, P(u, v, d), r, ELM_LEAF, g));
}

/** The crooked small tree behind the elm, in front of the nave. */
export function buildSmallTree(t: Tools): void {
  const { a, P } = t;
  const D = 31;
  const g = a.group('small-tree');
  const asp = a.size.aspect;
  g.add(a.relief({ name: 'small-tree:limb', outline: T.strip(T.SMALL_TREE_LIMB, asp), depth: D, thickness: 0.34, color: '#4f4434', shape: 'rounded', relief: 0.5 }));
  g.add(a.relief({ name: 'small-tree:branch', outline: T.strip(T.SMALL_TREE_BRANCH, asp), depth: D + 0.3, thickness: 0.2, color: '#4f4434', shape: 'rounded', relief: 0.5, base: false }));
  g.add(a.relief({ name: 'small-tree:leaves', outline: T.SMALL_TREE_LEAVES, depth: D + 1.1, thickness: 2.4, color: '#56603a', shape: 'foliage', relief: 0.3, base: false }));
  // twigs reaching back and forward out of the painted plane
  t.limbs('small-tree:twig-a', [P(0.47, 0.712, D), P(0.48, 0.68, D + 1.3), P(0.485, 0.655, D + 2)], 0.07, 0.02, '#4f4434', g);
  t.limbs('small-tree:twig-b', [P(0.42, 0.745, D), P(0.425, 0.7, D + 2.2), P(0.44, 0.668, D + 3.2)], 0.07, 0.02, '#4f4434', g);
  // russet and olive clumps breaking the semicircular rim, in front of the nave's painted crown only
  const clumpTones = [['#6b5a2e', '#7a6434'], ['#5e5a2a', '#6f5b30'], ['#7b5630', '#65602e']];
  // each clump hangs from the curved twig it grows from (a bough, then a short twig into the mass), so none floats free
  const anchors = [P(0.475, 0.69, D + 1.0), P(0.425, 0.72, D + 1.1)];
  for (let i = 0; i < 8; i++) {
    const u = 0.4 + 0.1 * ((i * 0.37) % 1);
    const v = 0.665 + 0.04 * ((i * 0.61) % 1);
    const d = D + 1.2 + 1.2 * ((i * 0.53) % 1);
    const r = 0.6 + 0.45 * ((i * 0.29) % 1);
    const c = P(u, v, d);
    const anchor = anchors[i % 2];
    t.limbs(`small-tree:clump-${i}-bough`, [anchor, anchor.clone().lerp(c, 0.5), c], 0.06, 0.025, '#4f4434', g);
    t.leaves(`small-tree:clump-${i}`, c, [r, r * 0.8, r] as V3, clumpTones[i % 3], g);
  }
  // the low branch's visible end comes down to the ground: a bent root and a short stub
  const base = P(0.372, 0.835, D);
  const g0 = a.ground(base.x + 0.3, base.z + 0.1) - 0.05;
  a.limb('small-tree:root', [base.x, base.y, base.z], [base.x + 0.12, (base.y + g0) / 2 + 0.05, base.z + 0.05], 0.08, 0.05, '#4f4434', g);
  a.limb('small-tree:root-ground', [base.x + 0.12, (base.y + g0) / 2 + 0.05, base.z + 0.05], [base.x + 0.3, g0, base.z + 0.1], 0.05, 0.03, '#4f4434', g);
  a.limb('small-tree:stub', [base.x, base.y, base.z], [base.x - 0.08, base.y + 0.25, base.z - 0.06], 0.05, 0.02, '#4f4434', g);
}

/** The ivy-clad elm on the right: trunk and right fork traced, ivy wrapped round it, bough and crown in depth. */
export function buildRightElm(t: Tools): void {
  const { a, P } = t;
  const D = 11.9;
  const g = a.group('right-elm');
  g.add(a.relief({ name: 'right-elm:trunk', outline: T.RIGHT_TRUNK, depth: D, thickness: 0.95, color: BARK, shape: 'rounded', relief: 0.5 }));
  g.add(a.relief({ name: 'right-elm:ivy', outline: T.RIGHT_IVY, depth: D - 0.9, thickness: 1.5, color: DARK_LEAF[2], shape: 'foliage', relief: 0.3, base: false }));
  g.add(a.relief({ name: 'right-elm:bough', outline: T.strip(T.RIGHT_BOUGH, a.size.aspect), depth: D + 0.1, thickness: 0.3, color: BARK, shape: 'rounded', relief: 0.5, base: false }));
  g.add(a.relief({ name: 'right-elm:leaves', outline: T.RIGHT_LEAVES, depth: D + 1.0, thickness: 2.2, color: ELM_LEAF[2], shape: 'foliage', relief: 0.3, base: false }));

  const foot = P(0.91, 0.955, D);
  for (const [dx, dz, r] of [[0.3, -1.1, 0.2], [-0.4, -1.0, 0.17], [0.9, -0.6, 0.16]] as const) {
    a.limb('right-elm:root', [foot.x + dx * 0.2, foot.y + 0.4, foot.z + dz * 0.2], [foot.x + dx, a.ground(foot.x + dx, foot.z + dz) - 0.05, foot.z + dz], r, r * 0.4, BARK, g);
  }
  // stems continuing above the top of the canvas and a bough reaching back over the water
  t.limbs('right-elm:leader', [P(0.842, 0.04, D), P(0.835, -0.1, D + 0.2), P(0.82, -0.24, D + 0.6)], 0.15, 0.05, BARK, g);
  t.limbs('right-elm:fork', [P(0.961, 0.04, D), P(0.975, -0.08, D - 0.3), P(1.0, -0.2, D - 0.8)], 0.08, 0.03, BARK, g);
  t.limbs('right-elm:outer-bough', [P(0.705, 0.04, D + 0.1), P(0.69, -0.07, D + 0.2), P(0.66, -0.15, D)], 0.11, 0.04, BARK, g);
  // the leader joins the spindly stems so they grow from one trunk
  t.limbs('right-elm:leader-link', [P(0.835, -0.1, D + 0.2), P(0.9, -0.14, D), P(0.96, -0.1, D - 0.2)], 0.06, 0.02, BARK, g);
  t.limbs('right-elm:back-bough', [P(0.9, 0.36, D + 0.3), P(0.93, 0.32, D + 1.8), P(0.98, 0.29, D + 3.2), P(1.06, 0.22, D + 4.4)], 0.16, 0.05, BARK, g);
  t.limbs('right-elm:side-bough', [P(0.95, 0.4, D), P(1.04, 0.33, D + 0.4), P(1.13, 0.3, D + 0.2)], 0.13, 0.04, BARK, g);

  const crown: Array<[number, number, number, V3, string[]]> = [
    [0.84, -0.24, D + 0.4, [2.4, 1.3, 2.3], ELM_LEAF],
    [0.7, -0.2, D + 0.2, [2.0, 1.2, 2.0], ELM_LEAF],
    [1.0, -0.24, D - 0.6, [2.0, 1.3, 2.1], ELM_LEAF],
    [0.76, 0.1, D + 2.5, [1.0, 1.0, 1.1], ELM_LEAF],
    [1.13, 0.2, D + 4.2, [1.6, 1.3, 1.6], ELM_LEAF],
    [1.14, 0.28, D + 0.2, [1.5, 1.2, 1.5], ELM_LEAF],
    [0.93, 0.5, D + 0.9, [0.8, 1.5, 0.7], DARK_LEAF],
    [0.95, 0.68, D + 0.8, [0.7, 1.1, 0.6], DARK_LEAF],
    [1.03, 0.5, D + 0.6, [0.55, 1.6, 0.8], DARK_LEAF],
  ];
  crown.forEach(([u, v, d, r, tones], i) => t.leaves(`right-elm:leaves-${i}`, P(u, v, d), r, tones, g));
  // tufts along the broken top edge where the right stems start, and on the right crop seam
  const rnd = seededRandom(11);
  for (let k = 0; k < 6; k++) {
    const r = 0.7 + 0.15 * rnd();
    t.leaves(`right-elm:edge-${k}`, P(0.71 + k * 0.0186, (rnd() - 0.5) * 0.03, 10.5 + rnd()), [r, r * 0.9, r] as V3, ELM_LEAF, g);
  }
  // two forked, gnarled laterals grow out of the right trunk and link to the leafy bough above the frame
  t.limbs('right-elm:seam-link', [P(0.961, 0.04, D), P(0.95, 0.15, D + 0.1), P(0.91, 0.32, D)], 0.06, 0.035, BARK, g);
  t.limbs('right-elm:seam-fork-a', [P(0.91, 0.32, D), P(0.955, 0.25, D + 0.3), P(0.98, 0.2, D + 0.45), P(1.02, 0.17, D + 0.6), P(1.08, 0.07, D + 0.9)], 0.07, 0.02, BARK, g);
  t.limbs('right-elm:seam-fork-b', [P(0.93, 0.46, D), P(0.96, 0.36, D + 0.25), P(0.99, 0.3, D + 0.4), P(1.03, 0.29, D + 0.55), P(1.11, 0.25, D + 0.7)], 0.065, 0.02, BARK, g);
  t.limbs('right-elm:seam-droop', [P(0.99, 0.2, D + 0.5), P(1.02, 0.28, D + 0.6), P(1.03, 0.36, D + 0.4)], 0.03, 0.01, BARK, g);
  // irregular elongated leaf clusters overlapping the boughs; they spill over the edge at u=1 between v 0 and .36
  const seamClusters: Array<[number, number, number, number]> = [
    [0.93, 0.3, 11.2, 0.9], [0.95, 0.22, 11.5, 0.62], [0.99, 0.14, 10.9, 1.05], [1.0, 0.05, 11.6, 0.5],
    [0.97, 0.02, 11.1, 0.43], [1.01, 0.28, 11.3, 0.78], [0.92, 0.38, 10.7, 0.66], [1.04, 0.1, 11.7, 0.58],
  ];
  seamClusters.forEach(([u, v, d, r], i) => t.leaves(`right-elm:crop-seam-${i}`, P(u, v, d), [r, r * 0.85, r] as V3, i % 2 ? DARK_LEAF : ELM_LEAF, g));
}

/** The wood on the left: four traced reliefs at 16 to 38 m with modelled stems, and trees beyond the frame. */
export function buildLeftWood(t: Tools): void {
  const { a, P } = t;
  const g = a.group('left-wood');
  g.add(a.relief({ name: 'left-wood:ivy-trunk', outline: T.LEFT_TRUNK, depth: 15.6, thickness: 0.7, color: BARK_DARK, shape: 'rounded', relief: 0.5 }));
  g.add(a.relief({ name: 'left-wood:near', outline: T.LEFT_WOOD_NEAR, depth: 17.5, thickness: 3.2, color: DARK_LEAF[1], shape: 'foliage', base: false }));
  g.add(a.relief({ name: 'left-wood:top', outline: T.LEFT_WOOD_TOP, depth: 19.2, thickness: 3, color: ELM_LEAF[1], shape: 'foliage', relief: 0.4, base: false }));
  // overlapping clumps in front of the broken top edge, from the left crop to the elm: they hide the straight line at the frame top
  const rnd = seededRandom(7);
  const clumpR: number[] = [1.35, 1.14, 1.26];
  for (let k = 0; k <= 11; k++) {
    const u = k * 0.05;
    const d = u < 0.2 ? 16 : u < 0.385 ? 18 : 20;
    const r = clumpR[k % 3] * (0.9 + 0.2 * rnd());
    const v = -0.008 + (rnd() - 0.5) * 0.07;
    t.leaves(`frame-top:clump-${k}`, P(u, v, d), [r, r * 0.85, r] as V3, k % 2 ? ELM_LEAF : DARK_LEAF, g);
  }
  // the left crop seam: tufts on the outer edge so the wood merges round the sky
  [[0.0, 0.1, 16.5, 0.9], [0.0, 0.16, 16.4, 0.8], [0.0, 0.05, 16.6, 0.7]].forEach(([u, v, d, r], i) => t.leaves(`left-wood:crop-seam-${i}`, P(u, v, d), [r, r * 0.9, r] as V3, DARK_LEAF, g));
  // an irregular bough from the ivy trunk up to the outer upper left, and tufts down the left crop in front of the relief
  t.limbs('left-wood:crop-bough', [P(0.04, 0.4, 15.6), P(0.05, 0.31, 15.2), P(0.02, 0.22, 15.9), P(-0.01, 0.12, 16.3), P(-0.03, 0.06, 16.8)], 0.09, 0.03, BARK_DARK, g);
  const cropTufts: Array<[number, number, number, number]> = [[0.0, 0.2, 14, 1.4], [0.005, 0.29, 14, 0.95], [0.0, 0.38, 14, 1.15], [0.008, 0.46, 14, 0.85], [0.0, 0.54, 14, 1.25]];
  cropTufts.forEach(([u, v, d, r], i) => t.leaves(`left-wood:crop-tuft-${i}`, P(u, v, d), [r, r * 0.85, r] as V3, i % 2 ? DARK_LEAF : ELM_LEAF, g));
  g.add(a.relief({ name: 'left-wood:far', outline: T.LEFT_WOOD_FAR, depth: 38, thickness: 7, color: '#4d4f2a', shape: 'foliage', base: false }));
  const bush = a.relief({ name: 'rose-bush', outline: T.ROSE_BUSH, depth: 11.6, thickness: 1.6, color: DARK_LEAF[1], shape: 'foliage', base: false });
  g.add(bush);
  a.block(-5.5, -11.3, 0.7);
  // blooms on the far and painter-left sides of the bush
  [[0.02, 0.9, 12.3], [0.03, 0.86, 12.35], [0.04, 0.84, 12.3], [0.025, 0.94, 12.3], [0.02, 0.8, 12.35], [0.01, 0.76, 12.2]].forEach(([u, v, d], i) => {
    a.ellipsoid('rose-bush:bloom', [...P(u, v, d).toArray()] as V3, [0.07, 0.06, 0.07], i % 2 ? '#a8323a' : '#c7606a', bush);
  });

  // stems under the painted masses (their feet stand on the rising bank)
  const stem = (name: string, u: number, vTop: number, d: number, r: number) => {
    const top = P(u, vTop, d);
    t.limbs(name, [new THREE.Vector3(top.x + 0.2, a.ground(top.x + 0.2, top.z) - 0.1, top.z), new THREE.Vector3(top.x - 0.1, (top.y + a.ground(top.x, top.z)) / 2, top.z + 0.2), top], r, r * 0.7, BARK_DARK, g);
    a.block(top.x + 0.2, top.z, r);
  };
  stem('left-wood:stem-d', 0.1, 0.72, 19, 0.2);
  stem('left-wood:stem-e', 0.012, 0.74, 18.6, 0.24);
  // bare ash-like branches of the far wood, reaching forward out of its mass
  t.limbs('left-wood:branch-a', [P(0.2, 0.44, 40), P(0.225, 0.4, 42), P(0.255, 0.385, 43.5)], 0.1, 0.03, '#5a4a35', g);
  t.limbs('left-wood:trunk-far', [P(0.16, 0.7, 42), P(0.165, 0.55, 42.5), P(0.17, 0.42, 43)], 0.3, 0.14, '#3a3024', g);
  // leaf masses that carry the wood round to the left and back of its painted faces
  const masses: Array<[number, number, number, V3, string[]]> = [
    [0.03, 0.45, 20.5, [1.2, 3.2, 2.2], DARK_LEAF],
    [0.08, 0.1, 23.5, [3.0, 2.2, 3.0], ELM_LEAF],
    [0.16, 0.52, 44, [2.6, 3.6, 3.0], OAK_LEAF],
    [0.225, 0.62, 43, [1.8, 2.4, 2.0], OAK_LEAF],
    [-0.08, 0.3, 21, [2.2, 3.4, 2.4], DARK_LEAF],
    [-0.09, 0.62, 19.5, [1.6, 1.8, 1.6], DARK_LEAF],
  ];
  masses.forEach(([u, v, d, r, tones], i) => t.leaves(`left-wood:leaves-${i}`, P(u, v, d), r, tones, g));
  // understorey beneath the far wood, at its own depth (38 m), low in its painted mass
  const under: Array<[number, number, number, V3, string[]]> = [
    [0.1, 0.66, 38.6, [1.4, 0.9, 1.3], DARK_LEAF],
    [0.19, 0.7, 38.4, [1.2, 0.8, 1.1], OAK_LEAF],
    [0.27, 0.68, 38.8, [1.0, 0.7, 1.0], DARK_LEAF],
  ];
  under.forEach(([u, v, d, r, tones], i) => t.leaves(`left-wood:understorey-${i}`, P(u, v, d), r, tones, g));
  t.limbs('left-wood:understorey-branch', [P(0.12, 0.72, 38.5), P(0.18, 0.7, 38.8), P(0.26, 0.69, 38.9)], 0.05, 0.015, '#3a3024', g);

  // the wood continues to the left of the frame on the bank
  a.tree('left-wood:tree-a', -14, -14, 13, '#465028');
  a.tree('left-wood:tree-b', -19.5, -7.5, 10.5, '#55592b');
  a.tree('left-wood:tree-c', -17.5, -22.5, 16, '#3f4a26');
  a.tree('left-wood:tree-d', -23, -15, 12, '#5d5a2c');
  a.tree('left-wood:tree-e', -20, -30, 14.5, '#4a4f27');
}

/** Old oak over the garden path behind the painter. */
export function buildOak(t: Tools, x: number, z: number): void {
  const { a } = t;
  const g = a.group('oak');
  const y0 = a.ground(x, z);
  const V = (dx: number, y: number, dz: number) => new THREE.Vector3(x + dx, y0 + y, z + dz);
  t.limbs('oak:trunk', [V(0, -0.2, 0), V(0.1, 1.6, 0.05), V(-0.05, 3.2, -0.1), V(0.15, 4.6, 0)], 0.78, 0.5, '#3d3226', g);
  for (let i = 0; i < 6; i++) {
    const th = i * 1.05 + 0.4;
    a.limb('oak:root', [x + 0.45 * Math.cos(th), y0 + 0.6, z + 0.45 * Math.sin(th)], [x + 1.5 * Math.cos(th), y0 - 0.08, z + 1.5 * Math.sin(th)], 0.3, 0.1, '#3d3226', g);
  }
  const crown = V(0.15, 4.6, 0);
  const boughs: Array<[V3, V3, V3]> = [
    [[2.0, 6.0, -1.2], [4.4, 7.0, -2.6], [6.6, 7.4, -3.6]],
    [[1.6, 6.4, 1.8], [3.6, 7.8, 3.8], [5.2, 8.4, 6.2]],
    [[-1.8, 6.6, -1.4], [-3.8, 8.2, -3.0], [-5.6, 9.0, -4.8]],
    [[-1.4, 6.8, 2.0], [-3.0, 8.6, 4.2], [-4.2, 9.6, 6.6]],
    [[0.3, 7.2, 0.2], [0.8, 9.6, -0.4], [0.4, 11.6, 0.6]],
  ];
  boughs.forEach((b, i) => {
    t.limbs(`oak:bough-${i}`, [crown, V(...b[0]), V(...b[1]), V(...b[2])], 0.34, 0.08, '#3d3226', g);
  });
  const masses: Array<[V3, V3]> = [
    [[6.4, 7.8, -3.6], [2.6, 1.5, 2.4]], [[4.0, 8.0, -1.6], [2.2, 1.4, 2.2]], [[5.4, 9.0, 6.0], [2.6, 1.6, 2.6]],
    [[3.2, 8.6, 3.2], [2.2, 1.5, 2.2]], [[-5.6, 9.6, -4.8], [2.8, 1.8, 2.6]], [[-3.2, 8.8, -2.2], [2.2, 1.5, 2.2]],
    [[-4.2, 10.2, 6.4], [2.8, 1.8, 2.8]], [[-2.4, 9.2, 3.4], [2.2, 1.6, 2.2]], [[0.4, 12.2, 0.6], [3.4, 2.2, 3.4]],
    [[1.0, 10.2, -3.4], [2.4, 1.6, 2.2]], [[-0.6, 10.4, 4.0], [2.4, 1.6, 2.4]],
  ];
  masses.forEach(([c, r], i) => t.leaves(`oak:leaves-${i}`, V(...c), r, OAK_LEAF, g, 3));
  a.block(x, z, 0.8);
  // rose bush climbing the foot of the trunk
  t.leaves('oak:rose-bush', V(0.9, 0.7, -0.5), [0.8, 0.85, 0.7], ['#2c3a1e', '#3d4c25', '#526030'], g);
  [[1.5, 0.9, -0.7], [1.1, 1.4, -1.0], [0.6, 1.2, -1.1], [1.4, 0.5, -0.2], [0.9, 1.5, -0.3], [1.6, 1.2, -0.3], [0.5, 0.7, -1.15]].forEach(([dx, y, dz], i) => {
    a.ellipsoid('oak:rose', [x + dx, y0 + y, z + dz], [0.08, 0.07, 0.08], i % 3 ? '#d98a92' : '#e8c9c0', g);
  });
}

/** Willow: leaning trunk, arching boughs, hanging fronds in three tones. */
export function buildWillow(t: Tools, name: string, x: number, z: number, h: number, lean: number): void {
  const { a } = t;
  const g = a.group(name);
  const y0 = a.ground(x, z);
  const lx = Math.cos(lean);
  const lz = Math.sin(lean);
  const V = (along: number, y: number, side = 0) => new THREE.Vector3(x + lx * along - lz * side, y0 + y, z + lz * along + lx * side);
  const head = V(0.9, h * 0.48);
  t.limbs(`${name}:trunk`, [V(0, -0.15), V(0.25, h * 0.18), V(0.7, h * 0.34), head], 0.07 * h * 0.6 + 0.12, 0.2, '#4a4032', g);
  const n = 9;
  const strands: Array<[THREE.Vector3, number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2 + 0.3;
    const reach = h * (0.3 + 0.1 * ((i * 7) % 3));
    const top = new THREE.Vector3(head.x + Math.cos(th) * reach * 0.5, y0 + h * (0.82 + 0.05 * (i % 3)), head.z + Math.sin(th) * reach * 0.5);
    const tip = new THREE.Vector3(head.x + Math.cos(th) * reach, y0 + h * (0.68 + 0.04 * (i % 2)), head.z + Math.sin(th) * reach);
    t.limbs(`${name}:bough-${i}`, [head, top, tip], 0.14, 0.04, '#4a4032', g);
    // curtain of fronds hanging from the outer half of the bough
    for (let k = 0; k < 26; k++) {
      const sK = 0.15 + 0.035 * k;
      const from = top.clone().lerp(tip, Math.min(1.05, sK));
      from.x += 0.7 * Math.sin(i * 3.1 + k * 1.7);
      from.z += 0.7 * Math.cos(i * 2.3 + k * 2.9);
      const len = h * (0.3 + 0.08 * ((i + k) % 4));
      const low = Math.max(a.ground(from.x, from.z) + 0.35, from.y - len);
      strands.push([from, low, 0.035 + 0.012 * (k % 3), i * 26 + k]);
    }
    t.leaves(`${name}:cap-${i}`, new THREE.Vector3(top.x, top.y - h * 0.03, top.z), [h * 0.16, h * 0.12, h * 0.16], WILLOW_LEAF, g);
  }
  t.leaves(`${name}:crown`, new THREE.Vector3(head.x, y0 + h * 0.86, head.z), [h * 0.3, h * 0.17, h * 0.3], WILLOW_LEAF, g);
  g.add(fronds(t, `${name}:fronds`, strands));
  a.block(x, z, 0.35);
}

/**
 * One mesh of hanging willow fronds: each a hair-thin withy that wanders as it falls,
 * set with narrow pointed leaves that tip downwards at their own angle, length and tone.
 */
function fronds(t: Tools, name: string, strands: Array<[THREE.Vector3, number, number, number]>): THREE.Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const tones = WILLOW_LEAF.map((c) => new THREE.Color(c));
  const rnd = (i: number, k: number) => {
    const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  const tri = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, c: THREE.Color, shade: number) => {
    pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    for (let j = 0; j < 3; j++) col.push(c.r * shade, c.g * shade, c.b * shade);
  };
  const SEG = 6;
  const tmp = new THREE.Color();
  for (const [from, low0, , id] of strands) {
    // uneven lengths: some withies stop well short of the others
    const low = from.y + (low0 - from.y) * (0.55 + 0.45 * rnd(id, 1));
    const len = from.y - low;
    if (len < 0.4) continue;
    const ph = rnd(id, 2) * 6.28;
    const amp = 0.18 + 0.3 * rnd(id, 3);
    const dir = rnd(id, 4) * 6.28;
    const at = (s: number) => {
      const w = amp * (Math.sin(s * 2.4 + ph) - Math.sin(ph)) * s + 0.07 * Math.sin(s * 9 + ph * 3) * s;
      const w2 = 0.5 * amp * (Math.cos(s * 3.1 + ph * 2) - Math.cos(ph * 2)) * s;
      return new THREE.Vector3(from.x + Math.cos(dir) * w - Math.sin(dir) * w2, from.y - len * s, from.z + Math.sin(dir) * w + Math.cos(dir) * w2);
    };
    const bark = tmp.set('#6b6a34').clone();
    for (let q = 0; q < SEG; q++) {
      const p0 = at(q / SEG);
      const p1 = at((q + 1) / SEG);
      const w = 0.016 * (1 - (0.8 * q) / SEG);
      const ox = Math.cos(dir + 1.3) * w;
      const oz = Math.sin(dir + 1.3) * w;
      const a0 = new THREE.Vector3(p0.x - ox, p0.y, p0.z - oz);
      const b0 = new THREE.Vector3(p0.x + ox, p0.y, p0.z + oz);
      const a1 = new THREE.Vector3(p1.x - ox * 0.8, p1.y, p1.z - oz * 0.8);
      const b1 = new THREE.Vector3(p1.x + ox * 0.8, p1.y, p1.z + oz * 0.8);
      tri(a0, a1, b0, bark, 0.8);
      tri(b0, a1, b1, bark, 0.8);
    }
    const count = Math.max(5, Math.round(len * (3.2 + 2.2 * rnd(id, 5))));
    for (let k = 0; k < count; k++) {
      const s = Math.min(1, 0.06 + (0.94 * (k + rnd(id, 10 + k) * 0.9)) / count);
      const root = at(s);
      const yaw = dir + k * 2.4 + (rnd(id, 40 + k) - 0.5) * 1.6;
      const droop = 0.45 + 0.5 * rnd(id, 70 + k); // radians away from straight down
      const L = (0.2 + 0.2 * rnd(id, 100 + k)) * (1 - 0.3 * s);
      const wd = L * (0.13 + 0.07 * rnd(id, 130 + k));
      const out = new THREE.Vector3(Math.cos(yaw) * Math.sin(droop), -Math.cos(droop), Math.sin(yaw) * Math.sin(droop));
      const side = new THREE.Vector3(-Math.sin(yaw), 0.25 * (rnd(id, 160 + k) - 0.5), Math.cos(yaw));
      const tip = root.clone().addScaledVector(out, L);
      // slight bow so the blade is not a flat chip
      const mid = root.clone().addScaledVector(out, L * 0.42).add(new THREE.Vector3(Math.cos(yaw) * 0.03, 0.012, Math.sin(yaw) * 0.03));
      const l = mid.clone().addScaledVector(side, wd);
      const r = mid.clone().addScaledVector(side, -wd);
      const pick = Math.min(tones.length - 1, Math.floor(rnd(id, 190 + k) * tones.length * (0.55 + 0.45 * (1 - s)) + rnd(id, 6) * 1.2));
      const shade = 0.66 + 0.3 * (1 - s) + 0.18 * (rnd(id, 220 + k) - 0.5);
      tri(root, l, tip, tones[pick], shade);
      tri(root, tip, r, tones[pick], shade * 0.9);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  if (!frondMaterial) {
    frondMaterial = t.leafMaterial.clone();
    frondMaterial.side = THREE.DoubleSide;
  }
  const m = new THREE.Mesh(geo, frondMaterial);
  m.name = name;
  m.castShadow = true;
  return m;
}
let frondMaterial: THREE.MeshStandardMaterial | null = null;

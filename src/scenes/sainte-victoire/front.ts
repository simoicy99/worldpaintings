import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import * as T from './traces';
import { Masses, addMesh, arr, paintOf, paintToward, polyGeometry, rayAtY, seeded, strip, type V3 } from './util';

const BARK = '#85766a';
const BARK_DARK = '#7e7a78';

/** Chain of tapered limbs through points on the painter's rays. */
function chain(a: AtelierContext, name: string, pts: [number, number, number][], r0: number, r1: number, color: string, parent: THREE.Object3D): void {
  for (let i = 0; i + 1 < pts.length; i++) {
    const t0 = i / (pts.length - 1);
    const t1 = (i + 1) / (pts.length - 1);
    const p0 = arr(a.pixel(pts[i][0], pts[i][1], pts[i][2]));
    const p1 = arr(a.pixel(pts[i + 1][0], pts[i + 1][1], pts[i + 1][2]));
    const ra = r0 + (r1 - r0) * t0;
    const rb = r0 + (r1 - r0) * t1;
    a.limb(`${name}-${i + 1}`, p0, p1, ra, rb, color, parent);
    if (i > 0) a.ellipsoid(`${name}-joint-${i}`, p0, [ra, ra, ra], color, parent);
  }
}

/** Foot of a traced trunk: modelled wood from the lowest traced point into the ground, with roots. */
function footing(a: AtelierContext, name: string, u: number, v: number, depth: number, r: number, parent: THREE.Object3D): void {
  const p = a.pixel(u, v, depth);
  const gy = a.ground(p.x, p.z);
  a.limb(`${name}:foot`, [p.x, p.y + 0.3, p.z], [p.x, gy - 0.3, p.z], r, r * 1.35, BARK_DARK, parent);
  for (let i = 0; i < 3; i++) {
    const ang = i * 2.1 + depth;
    const rx = p.x + Math.cos(ang) * r * 3.4;
    const rz = p.z + Math.sin(ang) * r * 3.4;
    a.limb(`${name}:root-${i + 1}`, [p.x, gy + 0.3, p.z], [rx, a.ground(rx, rz) - 0.06, rz], r * 0.8, r * 0.3, BARK_DARK, parent);
  }
  a.block(p.x, p.z, r * 1.2);
}

/** The tall pine that divides the picture. */
export function buildCentralPine(a: AtelierContext): void {
  const D = 16;
  const trunk = a.relief({ name: 'central-pine:trunk', outline: T.PINE_TRUNK, depth: D, thickness: 0.36, color: BARK, shape: 'rounded', base: false });
  a.relief({ name: 'central-pine:right-limb', outline: T.PINE_LIMB, depth: D + 0.1, thickness: 0.25, color: BARK, shape: 'rounded', base: false });
  a.erase(T.PINE_TRUNK, 14);
  a.erase(T.PINE_LIMB, 14);
  a.erase(T.PINE_HULL, 8);
  footing(a, 'central-pine', 0.468, 0.985, D, 0.2, trunk);

  // seven separate needle masses, each at its own distance
  const pads: [string, T.Ring, number, number, string][] = [
    ['top', T.CROWN_TOP, 16.4, 3.2, '#3f6b36'],
    ['left', T.CROWN_LEFT, 14.9, 2.6, '#2f5a3a'],
    ['pad', T.CROWN_PAD, 15.6, 1.1, '#335c3c'],
    ['wisp', T.CROWN_WISP, 15.9, 0.8, '#3a6040'],
    ['right', T.CROWN_RIGHT, 16.9, 2.8, '#5c8436'],
    ['low', T.CROWN_LOW, 16.3, 3.4, '#4a7836'],
  ];
  const crown: Record<string, THREE.Group> = {};
  for (const [id, outline, depth, thickness, color] of pads) {
    crown[id] = a.relief({ name: `central-pine:crown-${id}`, outline, depth, thickness, color, shape: 'foliage', base: false });
    // a wider clean margin, so no fringe of painted needles is left behind on the far sky
    a.erase(outline, 24);
  }
  a.mark('pine-crown', crown.top, a.pixel(0.46369, 0.051263, 15.4));

  // boughs that carry each mass back to the fork
  const boughs = a.group('central-pine:boughs');
  chain(a, 'bough-top', [[0.49, 0.2, D + 0.1], [0.478, 0.125, 16.3], [0.466, 0.065, 16.6]], 0.1, 0.03, BARK_DARK, boughs);
  chain(a, 'bough-left', [[0.494, 0.222, D + 0.1], [0.45, 0.197, 15.5], [0.4, 0.182, 15]], 0.075, 0.025, BARK_DARK, boughs);
  chain(a, 'bough-pad', [[0.494, 0.314, D + 0.1], [0.462, 0.303, 15.8], [0.43, 0.297, 15.6]], 0.045, 0.018, BARK_DARK, boughs);
  chain(a, 'bough-wisp', [[0.494, 0.274, D + 0.1], [0.466, 0.256, 15.9]], 0.035, 0.015, BARK_DARK, boughs);
  chain(a, 'bough-right', [[0.505, 0.205, 16.25], [0.56, 0.182, 16.9], [0.62, 0.172, 17.1]], 0.08, 0.025, BARK_DARK, boughs);
  chain(a, 'bough-low', [[0.527, 0.3, 16.25], [0.6, 0.29, 16.3], [0.69, 0.272, 16.4], [0.74, 0.242, 16.4]], 0.085, 0.02, BARK_DARK, boughs);
  // needle tufts behind the painted masses give the crown a back
  const tufts: [number, number, number, number][] = [
    [0.46, 0.07, 17.9, 0.65], [0.4, 0.18, 16.4, 0.55], [0.58, 0.175, 18.3, 0.6], [0.63, 0.295, 18.2, 0.6], [0.59, 0.3, 18.0, 0.5],
  ];
  tufts.forEach(([u, v, d, r], i) => {
    a.ellipsoid(`central-pine:tuft-${i + 1}`, arr(a.pixel(u, v, d)), [r * 1.25, r * 0.55, r], i % 2 ? '#2f5634' : '#3c6a38', boughs);
  });

  // the hanging bough that echoes the far hills
  const hang = a.group('central-pine:hanging-bough');
  chain(a, 'hang-upper', T.BOUGH_UPPER.map(([u, v], i) => [u, v, D + 0.08 * i] as V3), 0.034, 0.012, '#9a9486', hang);
  chain(a, 'hang-lower', T.BOUGH_LOWER.map(([u, v], i) => [u, v, D + 0.05 * i] as V3), 0.024, 0.01, '#8f8a7e', hang);
  a.erase(strip(T.BOUGH_UPPER, 0.005));
  a.erase(strip(T.BOUGH_LOWER, 0.004));
}

/** Five trunks and five crown masses of the pine bank on the left. */
export function buildLeftPines(a: AtelierContext): void {
  const trunkDepth = [16, 23.5, 19, 25, 17.5];
  const crownDepth = [21.5, 17.6, 19.6, 15.8, 18.6];
  const crownThick = [4.4, 4.8, 5, 3.4, 3];
  const crownColor = ['#3d6a34', '#2f5c36', '#3f7038', '#5e8f45', '#2c5236'];
  T.LEFT_CROWNS.forEach((outline, i) => {
    a.relief({ name: `left-pines:crown-${i + 1}`, outline, depth: crownDepth[i], thickness: crownThick[i], color: crownColor[i], shape: 'foliage', base: false });
    a.erase(outline, 24);
  });
  // lower trees between the trunks: three canopies on their own stems (the stems are hidden from the painter by the shrubs on the lip)
  T.LEFT_UNDERSTORY.forEach((outline, i) => {
    const d = [26, 30.5, 27.8][i];
    const under = a.relief({ name: `left-pines:understory-${i + 1}`, outline, depth: d, thickness: 4.2, color: ['#27492f', '#2d5234', '#234a30'][i], shape: 'foliage', base: false });
    a.erase(outline, 22);
    const p = a.pixel([0.035, 0.09, 0.145][i], 0.7, d + 0.6);
    a.limb(`left-pines:understory-${i + 1}:stem`, [p.x, p.y, p.z], [p.x + 0.3, a.ground(p.x, p.z) - 0.3, p.z - 0.2], 0.11, 0.2, BARK_DARK, under);
  });

  T.LEFT_TRUNKS.forEach((outline, i) => {
    const d = trunkDepth[i];
    const g = a.relief({ name: `left-pines:trunk-${i + 1}`, outline, depth: d, thickness: i === 4 ? 0.34 : 0.22, color: BARK, shape: 'rounded', base: false });
    a.erase(outline, 12);
    // highest and lowest traced points of this trunk
    let top = outline[0];
    let bot = outline[0];
    for (const p of outline) {
      if (p[1] < top[1]) top = p;
      if (p[1] > bot[1]) bot = p;
    }
    const topU = top[0] + 0.004;
    const botU = bot[0] - 0.004;
    // half the painted width of this trunk at its distance
    const r = Math.abs(outline[1][0] - outline[0][0]) * 0.42 * d;
    // wood continued along the trunk's own line up into the crown mass that hides it from the painter
    const slopeU = (topU - botU) / (top[1] - bot[1]);
    const rise = [0.055, 0.16, 0.13, 0.16, 0.055][i];
    const midP: V3 = [topU - slopeU * rise * 0.5, top[1] - rise * 0.5, d + 0.25];
    chain(a, `left-pines:trunk-${i + 1}:upper`, [[topU, top[1] - 0.012, d + 0.12], midP, [topU - slopeU * rise, top[1] - rise, d + 0.5]], r, r * 0.45, BARK_DARK, g);
    // two boughs spreading under the needles
    chain(a, `left-pines:trunk-${i + 1}:bough-a`, [midP, [Math.max(0.006, topU - 0.028), top[1] - rise * 0.9, d + 0.15]], r * 0.5, r * 0.2, BARK_DARK, g);
    chain(a, `left-pines:trunk-${i + 1}:bough-b`, [midP, [topU + 0.03, top[1] - rise, d + 0.9]], r * 0.5, r * 0.2, BARK_DARK, g);
    footing(a, `left-pines:trunk-${i + 1}`, botU, bot[1] - 0.01, d, r, g);
  });
  // needle masses behind the painted fronts: bulk for the stand seen from the side and from below,
  // and crowns of their own for the two far trunks
  const back = a.group('left-pines:back-needles');
  const m = new Masses();
  const R = seeded(53);
  const pads: [number, number, number, number, number, string][] = [
    [0.1, 0.09, 23.6, 1.0, 0.6, '#3d6a34'], [0.07, 0.19, 19.9, 1.2, 0.6, '#2f5c36'], [0.12, 0.2, 20.3, 1.0, 0.6, '#35633a'],
    [0.08, 0.33, 22.1, 1.3, 0.6, '#3f7038'], [0.14, 0.32, 22.4, 1.1, 0.6, '#3a6a36'], [0.04, 0.32, 24.2, 1.2, 0.55, '#35623a'],
    [0.14, 0.36, 25.6, 1.1, 0.55, '#3a6a3c'], [0.037, 0.6, 28.2, 0.85, 1.6, '#27492f'], [0.09, 0.6, 32.6, 0.95, 1.6, '#2d5234'],
    [0.14, 0.6, 29.9, 0.75, 1.6, '#234a30'],
  ];
  for (const [u, v, d, r, tall, color] of pads) {
    const p = a.pixel(u, v, d);
    m.pad(R, [p.x, p.y, p.z], [r, r * tall, r * 1.2], new THREE.Color(color), 0.28);
  }
  m.flush(a, 'left-pines:back-needles', back);
  a.erase(T.LEFT_HULL, 8);
  // the darker mass to the right hangs on a bough of the leaning trunk
  const hold = a.group('left-pines:lean-bough');
  chain(a, 'left-pines:lean-bough', [[0.162, 0.448, 17.6], [0.19, 0.43, 18.0], [0.222, 0.41, 18.6]], 0.07, 0.03, BARK_DARK, hold);
}

/** Shrubs along the lip and round the foot of the pine, each with a skirt to the ground. */
export function buildShrubs(a: AtelierContext): void {
  const list: [string, T.Ring, number, number, string, [number, number][]][] = [
    ['far-left', T.SHRUB_FAR_LEFT, 6.2, 1.6, '#5f8a3c', [[0.03, 0.985], [0.08, 0.985], [0.12, 0.985]]],
    ['left', T.SHRUB_LEFT, 7.4, 1.8, '#6c9440', [[0.17, 0.985], [0.215, 0.985], [0.25, 0.985]]],
    ['by-roof', T.SHRUB_BY_ROOF, 9.5, 1.5, '#4f7d3c', []],
    ['pine-left', T.SHRUB_PINE_LEFT, 12.5, 2.4, '#4c7a3a', [[0.345, 0.985], [0.39, 0.985], [0.44, 0.985]]],
    ['pine-right', T.SHRUB_PINE_RIGHT, 9, 2, '#557f38', [[0.5, 0.985], [0.545, 0.985], [0.585, 0.985]]],
  ];
  const R = seeded(31);
  for (const [id, outline, depth, thickness, color, feet] of list) {
    const g = a.relief({ name: `shrub:${id}`, outline, depth, thickness, color, shape: 'foliage', base: false });
    a.erase(outline, 18);
    const m = new Masses();
    const leaf = new THREE.Color(color);
    feet.forEach(([u, v], i) => {
      // leafy skirt from the lowest painted leaves down to the real ground; it stays below the
      // bottom edge of the picture, so the painter never sees it
      const p = a.pixel(u, v, depth + thickness * 0.15);
      const gy = a.ground(p.x, p.z);
      const top = p.y - 0.05;
      a.block(p.x, p.z, 0.4);
      if (top - gy < 0.55) return;
      const r = Math.min(0.5, (top - gy) / 2);
      const n = Math.max(1, Math.ceil((top - gy) / (r * 1.5)) - 1);
      for (let k = 0; k < n; k++) {
        const y = n === 1 ? (gy + top) / 2 : gy + r * 0.7 + ((top - r - gy - r * 0.7) * k) / (n - 1);
        m.pad(R, [p.x + (R() - 0.5) * 0.2, y, p.z + (R() - 0.5) * 0.4], [r, r, r * 1.1], leaf.clone().offsetHSL((R() - 0.5) * 0.04, 0, -0.06 + R() * 0.05), 0.25);
      }
      a.limb(`shrub:${id}:stem-${i + 1}`, [p.x, gy - 0.1, p.z], [p.x + 0.1, top - 0.1, p.z], 0.05, 0.03, BARK_DARK, g);
    });
    m.flush(a, `shrub:${id}:skirt`, g);
  }
  // the shrub beside the roof stands on a single stem
  const sp = a.pixel(0.298, 0.9, 9.7);
  a.limb('shrub:by-roof:stem', [sp.x, sp.y, sp.z], [sp.x, a.ground(sp.x, sp.z) - 0.1, sp.z], 0.03, 0.045, BARK_DARK, a.group('shrub:by-roof:stem'));
  // the two dark trees at the foot of the slope
  T.FOOT_TREES.forEach((outline, i) => {
    const g = a.relief({ name: `foot-tree-${i + 1}`, outline, depth: 70, thickness: 5, color: '#2f5a40', shape: 'foliage', base: false });
    const p = a.pixel(i ? 0.966 : 0.892, 0.97, 70.5);
    a.limb(`foot-tree-${i + 1}:trunk`, [p.x, p.y + 2, p.z], [p.x, a.ground(p.x, p.z) - 0.3, p.z], 0.28, 0.4, '#4d463c', g);
  });
}

/** Farmhouse under the bank, seen from above: gabled roof, shaded gable, taller rear wing, chimney. */
export function buildFarmhouse(a: AtelierContext): void {
  const g = a.group('farmhouse');
  const mat = paintOf(a, 'farmhouse', T.FARM_OUTLINE, 44, '#c9a565');
  // main roof: ridge R1-R2 level, near eave E1-E2 1.15 m lower
  const R1 = a.pixel(0.373, 0.858, 45.5);
  const yr = R1.y;
  const ye = yr - 1.15;
  const R2 = rayAtY(a, 0.4215, 0.88, yr);
  const E1 = rayAtY(a, 0.3, 0.924, ye);
  const E2 = rayAtY(a, 0.428, 0.972, ye);
  const far = (r: THREE.Vector3, e: THREE.Vector3) => new THREE.Vector3(2 * r.x - e.x, ye, 2 * r.z - e.z);
  const F1 = far(R1, E1);
  const F2 = far(R2, E2);
  const down = (p: THREE.Vector3) => new THREE.Vector3(p.x, a.ground(p.x, p.z) - 0.6, p.z);
  const polys: THREE.Vector3[][] = [
    [E1, E2, R2, R1], // lit roof plane
    [R1, R2, F2, F1], // far roof plane
    [E1, R1, F1], // shaded gable
    [E2, F2, R2],
    [down(E1), down(E2), E2, E1],
    [down(F1), down(E1), E1, F1], // gable wall
    [down(E2), down(F2), F2, E2],
    [down(F2), down(F1), F1, F2],
  ];
  const painted = [true, false, true, false, true, true, false, false];
  // taller rear wing with a single-pitch roof falling toward the main ridge
  const yw = yr + 1.3;
  const A = rayAtY(a, 0.321, 0.802, yw);
  const B = rayAtY(a, 0.381, 0.804, yw);
  const C = rayAtY(a, 0.4197, 0.878, yr + 0.05);
  const Dp = rayAtY(a, 0.34, 0.84, yr + 0.05);
  polys.push([Dp, C, B, A], [down(Dp), down(C), C, Dp], [down(C), down(B), B, C], [down(B), down(A), A, B], [down(A), down(Dp), Dp, A]);
  painted.push(true, false, false, false, true);
  addMesh('farmhouse:shell', polyGeometry(polys, painted), mat, g);

  // chimney on the ridge, and its cap
  const c = rayAtY(a, 0.382, 0.857, yr + 0.5);
  const chim = new THREE.BoxGeometry(0.6, 1.2, 0.6).toNonIndexed();
  chim.rotateY(0.45);
  chim.translate(c.x, c.y - 0.1, c.z);
  chim.computeVertexNormals();
  paintToward(chim, a.eye);
  addMesh('farmhouse:chimney', chim, mat, g);
  a.box('farmhouse:chimney-cap', [c.x, c.y + 0.55, c.z], [0.75, 0.1, 0.75], '#b88f5c', g).rotation.y = 0.45;
  // door and two windows on the gable wall, a lean-to woodpile by the wing
  const mid = E1.clone().lerp(F1, 0.5);
  const gy = a.ground(mid.x, mid.z);
  const out = new THREE.Vector3().subVectors(E1, E2).setY(0).normalize().multiplyScalar(0.06);
  const yaw = Math.atan2(F1.x - E1.x, F1.z - E1.z) + Math.PI / 2;
  const door = a.box('farmhouse:door', [mid.x + out.x, gy + 1.0, mid.z + out.z], [0.12, 2.0, 1.0], '#4f6258', g);
  door.rotation.y = yaw;
  for (const t of [0.22, 0.78]) {
    const w = E1.clone().lerp(F1, t);
    a.box(`farmhouse:window-${t < 0.5 ? 1 : 2}`, [w.x + out.x, gy + 2.6, w.z + out.z], [0.12, 0.9, 0.7], '#3f4a4a', g).rotation.y = yaw;
  }
}

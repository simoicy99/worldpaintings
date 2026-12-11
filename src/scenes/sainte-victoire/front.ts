import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import * as T from './traces';
import { Canopy, type Chip } from './canopy';
import { Masses, addMesh, noise3, paintOf, paintToward, polyGeometry, rayAtY, seeded, strip, type V3 } from './util';

const BARK = '#85766a';
const BARK_DARK = new THREE.Color('#6f6257');

/** World points of a line given as (u, v, forward distance). */
function world(a: AtelierContext, pts: V3[]): V3[] {
  return pts.map(([u, v, d]) => {
    const p = a.pixel(u, v, d);
    return [p.x, p.y, p.z] as V3;
  });
}

/** Tapered bough along a world polyline, merged into the canopy's wood. Returns the part that was built. */
function run(can: Canopy, line: V3[], r0: number, r1: number, bark: THREE.Color, check: boolean): V3[] {
  const built: V3[] = [line[0]];
  for (let i = 0; i + 1 < line.length; i++) {
    const t0 = i / (line.length - 1);
    const t1 = (i + 1) / (line.length - 1);
    if (!can.limb(line[i], line[i + 1], r0 + (r1 - r0) * t0, r0 + (r1 - r0) * t1, bark, check)) break;
    built.push(line[i + 1]);
  }
  return built;
}

/** Foot of a traced trunk: modelled wood from the lowest traced point into the ground, with roots. */
function footing(a: AtelierContext, m: Masses, u: number, v: number, depth: number, r: number): void {
  const p = a.pixel(u, v, depth);
  const gy = a.ground(p.x, p.z);
  m.limb([p.x, p.y + 0.3, p.z], [p.x, gy - 0.3, p.z], r, r * 1.35, BARK_DARK);
  for (let i = 0; i < 3; i++) {
    const ang = i * 2.1 + depth;
    const rx = p.x + Math.cos(ang) * r * 3.4;
    const rz = p.z + Math.sin(ang) * r * 3.4;
    m.limb([p.x, gy + 0.3, p.z], [rx, a.ground(rx, rz) - 0.06, rz], r * 0.8, r * 0.3, BARK_DARK);
  }
  a.block(p.x, p.z, r * 1.2);
}

/** Rounded fall-off of a mass from its middle (1) to its rim, over the box of its outline. */
function domeOf(ring: T.Ring): (u: number, v: number) => number {
  let u0 = 1;
  let v0 = 1;
  let u1 = 0;
  let v1 = 0;
  for (const [u, v] of ring) {
    u0 = Math.min(u0, u);
    v0 = Math.min(v0, v);
    u1 = Math.max(u1, u);
    v1 = Math.max(v1, v);
  }
  return (u, v) => Math.sqrt(Math.max(0.08, 1 - 0.85 * (((u - (u0 + u1) / 2) / ((u1 - u0) / 2)) ** 2 + ((v - (v0 + v1) / 2) / ((v1 - v0) / 2)) ** 2)));
}

/** The tall pine that divides the picture. */
export function buildCentralPine(a: AtelierContext): void {
  const D = 16;
  a.relief({ name: 'central-pine:trunk', outline: T.PINE_TRUNK, depth: D, thickness: 0.36, color: BARK, shape: 'rounded', base: false });
  a.relief({ name: 'central-pine:right-limb', outline: T.PINE_LIMB, depth: D + 0.1, thickness: 0.25, color: BARK, shape: 'rounded', base: false });
  a.erase(T.PINE_TRUNK, 14);
  a.erase(T.PINE_LIMB, 14);
  a.erase(T.PINE_HULL, 8);

  const can = new Canopy(a, 'central-pine', 7);
  can.solid(T.PINE_TRUNK, D - 0.2, 0.76);
  can.solid(T.PINE_LIMB, D - 0.1, 0.65);
  footing(a, can.masses, 0.468, 0.985, D, 0.2);

  // six needle masses, each a round pad of patches about the plane of its own bough
  // [id, outline, distance of the bough plane, half depth of the pad, colour, bough from the fork]
  const pads: [string, T.Ring, number, number, string, V3[]][] = [
    ['top', T.CROWN_TOP, 16.3, 1.5, '#3f6b36', [[0.49, 0.2, D + 0.1], [0.478, 0.125, 16.25], [0.466, 0.065, 16.3]]],
    ['left', T.CROWN_LEFT, 15.9, 1.3, '#2f5a3a', [[0.494, 0.222, D + 0.1], [0.45, 0.197, 16.0], [0.4, 0.182, 15.9]]],
    ['pad', T.CROWN_PAD, 15.8, 0.7, '#335c3c', [[0.494, 0.314, D + 0.1], [0.462, 0.303, 15.9], [0.43, 0.297, 15.8]]],
    ['wisp', T.CROWN_WISP, 15.9, 0.5, '#3a6040', [[0.494, 0.274, D + 0.1], [0.466, 0.256, 15.9]]],
    ['right', T.CROWN_RIGHT, 16.5, 1.4, '#5c8436', [[0.505, 0.205, 16.25], [0.56, 0.182, 16.45], [0.62, 0.172, 16.5]]],
    ['low', T.CROWN_LOW, 16.4, 1.5, '#4a7836', [[0.527, 0.3, 16.25], [0.6, 0.29, 16.35], [0.69, 0.272, 16.4], [0.74, 0.242, 16.4]]],
  ];
  const R = seeded(71);
  const made: { chips: Chip[]; zc: number; rz: number; color: string; dome: (u: number, v: number) => number; bough: V3[] }[] = [];
  for (const [id, outline, zc, rz, color, bough] of pads.slice().sort((p, q) => p[2] - p[3] - (q[2] - q[3]))) {
    const dome = domeOf(outline);
    const chips = can.mass({
      name: `central-pine:crown-${id}`,
      outline,
      reg: zc - 0.35 - rz,
      cell: [0.72, 0.5],
      color,
      erase: 24,
            depthOf: (u, v, level, rand) => zc - 0.4 - rz * dome(u, v) * (0.2 + 0.8 * level) - rand * 0.12,
    });
    made.push({ chips, zc, rz, color, dome, bough });
  }
  // the hidden half of each pad, behind its bough, and the wood that carries every patch
  for (const pad of made) {
    const targets = Canopy.bodies(pad.chips);
    for (const c of pad.chips) {
      if (!c.body || R() > 0.8) continue;
      const back = can.clump(c.cu + (R() - 0.5) * c.hu, c.cv + (R() - 0.5) * c.hv, pad.zc + 0.4 + pad.rz * pad.dome(c.cu, c.cv) * (0.15 + 0.85 * R()), [c.body.r[0] * 0.95, c.body.r[1], c.body.r[0] * 0.8], pad.color);
      if (back) targets.push(back);
    }
    const bough = run(can, world(a, pad.bough), 0.085, 0.03, BARK_DARK, true);
    can.twigs([bough], targets, BARK_DARK, 0.028);
  }
  const anchor = { u: 0.46369, v: 0.051263 };
  a.mark('pine-crown', can.group, a.pixel(anchor.u, anchor.v, can.cover(anchor.u, anchor.v) ?? 15.4));

  // the hanging bough that echoes the far hills
  run(can, world(a, T.BOUGH_UPPER.map(([u, v], i) => [u, v, D + 0.08 * i] as V3)), 0.034, 0.012, new THREE.Color('#9a9486'), false);
  run(can, world(a, T.BOUGH_LOWER.map(([u, v], i) => [u, v, D + 0.05 * i] as V3)), 0.024, 0.01, new THREE.Color('#8f8a7e'), false);
  a.erase(strip(T.BOUGH_UPPER, 0.005));
  a.erase(strip(T.BOUGH_LOWER, 0.004));
  can.flush();
}

/** Five pines of the bank on the left: three in front that carry the painted needles, two behind them. */
export function buildLeftPines(a: AtelierContext): void {
  const trunkDepth = [16, 23.5, 19, 25, 17.5];
  const can = new Canopy(a, 'left-pines', 53);
  const R = seeded(53);
  // traced trunks (painted wood), and where each one enters the needles
  const trees = T.LEFT_TRUNKS.map((outline, i) => {
    const d = trunkDepth[i];
    const th = i === 4 ? 0.34 : 0.22;
    a.relief({ name: `left-pines:trunk-${i + 1}`, outline, depth: d, thickness: th, color: BARK, shape: 'rounded', base: false });
    a.erase(outline, 12);
    can.solid(outline, d - 0.15, th + 0.3);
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
    footing(a, can.masses, botU, bot[1] - 0.01, d, r);
    return { i, d, r, u: topU, v: top[1], slope: (topU - botU) / (top[1] - bot[1]), bodies: [] as V3[] };
  });
  a.erase(T.LEFT_HULL, 8);

  // which of the three front pines a patch of needles belongs to
  const front = (u: number, v: number) => {
    const uu = u + 0.02 * (noise3(v * 9, 3.3, 1.7) - 0.5) * 2;
    return trees[uu < 0.08 ? 0 : uu < 0.145 ? 2 : 4];
  };
  const [mu] = can.scale(1);
  const crownOf = (t: (typeof trees)[number], u: number) => Math.sqrt(Math.max(0.1, 1 - ((u - t.u) * mu * t.d / 2.1) ** 2));
  const color = ['#3d6a34', '#2f5c36', '#3f7038', '#5e8f45', '#2c5236'];
  const reg = [14.2, 14.0, 14.4, 14.6];
  const all: Chip[] = [];
  for (const i of [1, 0, 2, 3]) {
    all.push(...can.mass({
      name: `left-pines:crown-${i + 1}`,
      outline: T.LEFT_CROWNS[i],
      reg: reg[i],
      cell: [0.68, 0.54],
      thick: 0.85,
      color: color[i],
      erase: 24,
      skew: i % 2 ? 0.4 : -0.3,
      depthOf: (u, v, level, rand) => {
        const t = i === 0 ? trees[2] : front(u, v);
        return t.d - 0.6 - 1.5 * crownOf(t, u) * (0.2 + 0.8 * level) - rand * 0.15;
      },
    }));
  }
  for (const c of all) {
    if (!c.body) continue;
    const t = c.mass === 1 ? trees[2] : front(c.cu, c.cv); // mass 1 is the top lobe (second cut)
    t.bodies.push(c.body.c);
    if (R() > 0.75) continue;
    const back = can.clump(c.cu + (R() - 0.5) * c.hu, c.cv + (R() - 0.5) * c.hv, t.d + 0.5 + 1.5 * crownOf(t, c.cu) * R(), [c.body.r[0] * 0.95, c.body.r[1], c.body.r[0] * 0.8], '#35633a');
    if (back) t.bodies.push(back);
  }
  // the darker tree down the bank hangs on a bough of the leaning trunk
  const darkDome = domeOf(T.LEFT_CROWNS[4]);
  const dark = can.mass({
    name: 'left-pines:crown-5',
    outline: T.LEFT_CROWNS[4],
    reg: 17.2,
    cell: [0.7, 0.6],
    color: color[4],
    erase: 24,
    depthOf: (u, v, level, rand) => 18.5 - 1.1 * darkDome(u, v) * (0.2 + 0.8 * level) - rand * 0.1,
  });
  const darkBodies = Canopy.bodies(dark);
  for (const c of dark) {
    if (!c.body) continue;
    const back = can.clump(c.cu, c.cv, 19.1 + 1.1 * darkDome(c.cu, c.cv) * R(), [c.body.r[0] * 0.95, c.body.r[1], c.body.r[0] * 0.8], color[4]);
    if (back) darkBodies.push(back);
  }
  const lean = run(can, world(a, [[0.162, 0.448, 17.6], [0.19, 0.43, 18.0], [0.222, 0.41, 18.8], [0.226, 0.39, 18.9]]), 0.07, 0.03, BARK_DARK, true);
  can.twigs([lean], darkBodies, BARK_DARK, 0.026);

  // the two pines behind: their needles are whatever the front three hide
  for (const t of [trees[1], trees[3]]) {
    for (let k = 0; k < 5; k++) {
      for (let m = 0; m < 7; m++) {
        const back = can.clump(t.u + (k - 2) * 0.02 + (R() - 0.5) * 0.012, t.v - 0.035 - m * 0.042 - R() * 0.02, t.d + (R() - 0.5) * 2.6, [0.62 + R() * 0.25, 0.4 + R() * 0.15, 0.6 + R() * 0.2], '#3a6a3c', 0.72);
        if (back) t.bodies.push(back);
      }
    }
  }
  // every trunk carried up through its own needles, forking into boughs, with a twig to every patch
  const riseOf = [0.24, 0.2, 0.3, 0.22, 0.13];
  for (const t of trees) {
    const at = (k: number, du = 0, dd = 0): V3 => [Math.max(0.006, t.u - t.slope * riseOf[t.i] * k + du), t.v - riseOf[t.i] * k, t.d + 0.12 + dd];
    const stem = [world(a, [at(-0.05)])[0], ...run(can, world(a, [at(0.04), at(0.3, 0.003), at(0.62, -0.002), at(1, 0.002)]), t.r, t.r * 0.35, BARK_DARK, true)];
    can.limb(stem[0], stem[1], t.r, t.r, BARK_DARK, false);
    const skeleton: V3[][] = [stem];
    if (t.bodies.length && stem.length > 2) {
      // boughs to the farthest patches on either hand and to the back
      const picks = [
        t.bodies.reduce((p, c) => (c[0] < p[0] ? c : p)),
        t.bodies.reduce((p, c) => (c[0] > p[0] ? c : p)),
        t.bodies.reduce((p, c) => (c[2] < p[2] ? c : p)),
      ];
      picks.forEach((c, k) => {
        const from = stem[Math.min(stem.length - 1, 1 + (k % 2))];
        const mid: V3 = [(from[0] + c[0]) / 2, (from[1] + c[1]) / 2 - 0.25, (from[2] + c[2]) / 2];
        const b = run(can, [from, mid, c], t.r * 0.55, t.r * 0.2, BARK_DARK, true);
        if (b.length > 1) skeleton.push(b);
      });
    }
    can.twigs(skeleton, t.bodies, BARK_DARK, 0.03);
  }

  // lower trees seen between the trunks: three columns of needles on their own stems
  T.LEFT_UNDERSTORY.forEach((outline, i) => {
    const d = [26, 30.5, 27.8][i];
    const tone = ['#27492f', '#2d5234', '#234a30'][i];
    const column = domeOf(outline);
    const chips = can.mass({
      name: `left-pines:understory-${i + 1}`,
      outline,
      reg: d,
      cell: [0.85, 0.9],
      thick: 1.2,
      color: tone,
      skew: 0.25,
      depthOf: (u, v, level, rand) => d + 0.3 + 2.4 * (1 - column(u, v)) + 1.3 * (1 - level) + rand * 0.4,
    });
    const targets = Canopy.bodies(chips);
    const su = [0.035, 0.09, 0.145][i];
    for (const c of chips) {
      if (!c.body || R() > 0.6) continue;
      const back = can.clump(c.cu, c.cv, d + 3.2 + R() * 1.6, [c.body.r[0], c.body.r[1], c.body.r[0] * 0.8], tone, 0.75);
      if (back) targets.push(back);
    }
    const foot = a.pixel(su, 0.72, d + 2.9);
    const stem: V3[] = [[foot.x + 0.3, a.ground(foot.x, foot.z) - 0.3, foot.z - 0.2], [foot.x, foot.y, foot.z], ...run(can, world(a, [[su, 0.72, d + 2.9], [su + 0.004, 0.62, d + 2.9], [su, 0.53, d + 2.9]]), 0.13, 0.05, BARK_DARK, true).slice(1)];
    can.limb(stem[0], stem[1], 0.2, 0.13, BARK_DARK, false);
    can.twigs([stem], targets, BARK_DARK, 0.035);
  });
  can.flush();
}

/** Shrubs along the lip and round the foot of the pine, each with a skirt to the ground. */
export function buildShrubs(a: AtelierContext): void {
  const list: [string, T.Ring, number, number, string, [number, number][]][] = [
    ['far-left', T.SHRUB_FAR_LEFT, 6.2, 1.1, '#5f8a3c', [[0.03, 0.985], [0.08, 0.985], [0.12, 0.985]]],
    ['left', T.SHRUB_LEFT, 7.4, 1.2, '#6c9440', [[0.17, 0.985], [0.215, 0.985], [0.25, 0.985]]],
    ['pine-right', T.SHRUB_PINE_RIGHT, 9, 1.4, '#557f38', [[0.5, 0.985], [0.545, 0.985], [0.585, 0.985]]],
    ['by-roof', T.SHRUB_BY_ROOF, 9.5, 0.9, '#4f7d3c', []],
    ['pine-left', T.SHRUB_PINE_LEFT, 12.5, 1.6, '#4c7a3a', [[0.345, 0.985], [0.39, 0.985], [0.44, 0.985]]],
  ];
  const R = seeded(31);
  const can = new Canopy(a, 'shrubs', 31);
  can.solid(T.PINE_TRUNK, 15.8, 0.76);
  for (const [id, outline, depth, thickness, color, feet] of list) {
    const dome = domeOf(outline);
    const chips = can.mass({
      name: `shrub:${id}`,
      outline,
      reg: depth,
      cell: [0.36, 0.32],
      thick: 0.4,
      color,
      erase: 18,
      skew: id === 'left' || id === 'pine-right' ? -0.35 : 0.35,
            depthOf: (u, v, level, rand) => depth + 0.1 + thickness * (1 - dome(u, v) * (0.25 + 0.75 * level)) + rand * 0.08,
    });
    const targets = Canopy.bodies(chips);
    for (const c of chips) {
      if (!c.body || R() > 0.7) continue;
      const back = can.clump(c.cu, c.cv, depth + thickness + 0.35 + R() * thickness * 0.8, [c.body.r[0], c.body.r[1], c.body.r[0] * 0.9], color, 0.85);
      if (back) targets.push(back);
    }
    const leaf = new THREE.Color(color);
    const stems: V3[][] = [];
    feet.forEach(([u, v]) => {
      // leafy skirt from the lowest painted leaves down to the real ground; it stays below the
      // bottom edge of the picture, so the painter never sees it
      const p = a.pixel(u, v, depth + thickness * 0.6);
      const gy = a.ground(p.x, p.z);
      const top = p.y - 0.05;
      a.block(p.x, p.z, 0.4);
      if (top - gy < 0.55) return;
      const r = Math.min(0.42, (top - gy) / 2);
      const n = Math.max(1, Math.ceil((top - gy) / (r * 1.5)) - 1);
      for (let k = 0; k < n; k++) {
        const y = n === 1 ? (gy + top) / 2 : gy + r * 0.7 + ((top - r - gy - r * 0.7) * k) / (n - 1);
        can.masses.pad(R, [p.x + (R() - 0.5) * 0.3, y, p.z + (R() - 0.5) * 0.5], [r, r * 0.85, r * 1.1], leaf.clone().offsetHSL((R() - 0.5) * 0.04, 0, -0.06 + R() * 0.05), 0.3);
      }
      can.masses.limb([p.x, gy - 0.1, p.z], [p.x + 0.1, top - 0.4, p.z], 0.05, 0.03, BARK_DARK);
      stems.push([[p.x, gy, p.z], [p.x + 0.1, top - 0.4, p.z]]);
    });
    if (id === 'by-roof') {
      // the shrub beside the roof stands on a single stem, which leans behind the shrub to its left
      const top = a.pixel(0.284, 0.9, depth + thickness * 0.7);
      const low = a.pixel(0.272, 0.985, depth + 0.2);
      const base: V3 = [low.x, a.ground(low.x, low.z) - 0.1, low.z];
      can.masses.limb(base, [low.x, low.y, low.z], 0.05, 0.045, BARK_DARK);
      can.masses.limb([low.x, low.y, low.z], [top.x, top.y, top.z], 0.045, 0.03, BARK_DARK);
      stems.push([base, [low.x, low.y, low.z], [top.x, top.y, top.z]]);
    }
    can.twigs(stems, targets, BARK_DARK, 0.016);
  }
  can.flush();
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

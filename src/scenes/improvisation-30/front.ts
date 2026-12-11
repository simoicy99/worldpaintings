import * as THREE from 'three';
import { mesh, paintVariation, rand, stratify, surfacePoint, type UV } from './forms';
import { STAIR_A, STAIR_B, STAIR_X, terrain, TIER1, TIER1_TOP, TIER2, TIER2_TOP, walkHeight } from './plan';
import type { Studio } from './studio';
import * as T from './traces';

/** Colours read from the canvas (the museum scan is darker and more muted than prints). */
export const C = {
  blue: '#394d8a',
  plinth: '#33507a',
  rust: '#94503a',
  white: '#e2ddd3',
  grey: '#9a9088',
  ochre: '#a8875e',
  carriage: '#72523b',
  black: '#24201f',
  brown: '#5a3e2b',
  salmon: '#b9705a',
  fringe: '#dcc6ba',
  cloud: '#d6d0c0',
  lantern: '#c26b4f',
  red: '#b8452f',
  tower: '#cfc8b8',
  pale: '#c8b9a2',
  stone: '#d2c3a4',
  sun: '#d9cb6c',
  sail: '#b44a33',
  halo: '#8fadc7',
  mountain: '#c69c57',
  ridge: '#b8564a',
  ridgeBody: '#cfa874',
  fin: '#3c5aa5',
  stake: '#c2b8a6',
  head: '#d4ccbd',
  dot: '#b8422f',
  teal: '#5e9a93',
  turquoise: '#6fb0aa',
  lilac: '#a593b5',
  pink: '#d4a59b',
  magenta: '#a8556c',
  yellow: '#d6b85a',
  green: '#9aa25c',
} as const;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Piecewise-linear depth along a traced line: [index, depth] stops. */
const stops = (pts: Array<[number, number]>) => (_s: number, i: number) => {
  for (let k = 1; k < pts.length; k++) {
    if (i <= pts[k][0]) return lerp(pts[k - 1][1], pts[k][1], (i - pts[k - 1][0]) / Math.max(1e-6, pts[k][0] - pts[k - 1][0]));
  }
  return pts[pts.length - 1][1];
};

export interface FrontResult {
  marks: Record<string, { parent: THREE.Object3D; at: THREE.Vector3 }>;
}

export function buildFront(s: Studio): FrontResult {
  const a = s.a;
  const marks: FrontResult['marks'] = {};

  /* ===== 1. the ultramarine mound on its plinth ===== */
  const plinth = a.relief({ name: 'blue:plinth', outline: T.PLINTH, depth: 10.5, thickness: 2.2, color: C.plinth, shape: 'hard', relief: 0.1 });
  const blue = a.relief({ name: 'blue:mound', outline: T.BLUE, depth: 13, thickness: 4.0, color: C.blue, shape: 'rounded' });
  // the pale fringe along its upper edge, proud of the silhouette, carried over the back
  const fringeUV: UV[] = T.BLUE.slice(0, 16).map(([u, v]) => [u, v - 0.009]);
  s.stroke('blue:fringe', s.line(fringeUV, () => 13.1), C.fringe, { r0: 0.08, flat: 0.9, taper: 0.2, wobble: 0.25 }, blue, false);
  // the plinth's back steps down to the ground in two slabs of the same blue
  s.stroke('blue:plinth-rib', [s.P(0.3, 0.6, 12.2), s.P(0.38, 0.62, 12.4), s.P(0.46, 0.64, 12.3)], C.plinth, { r0: 0.35, flat: 0.8, taper: 0.3 }, plinth, false);
  marks.blue = { parent: blue, at: surfacePoint(a, blue, 0.466, 0.539, 11.8) };

  /* ===== 2. the rust cannon lines: barrels from the carriage over and round the mound ===== */
  const cannon = a.group('cannon-lines');
  const upper = s.line(T.RIBBON_UPPER, stops([[0, 6.8], [5, 11.6], [17, 13.0], [21, 16.2]]));
  s.stroke('cannon:upper', upper, C.rust, { r0: 0.11, r1: 0.06, flat: 0.75, taper: 0.06, wobble: 0.18 }, cannon);
  const across = s.line(T.RIBBON_ACROSS, stops([[0, 6.9], [6, 10.1], [13, 11.0], [17, 16.6]]));
  s.stroke('cannon:across', across, C.rust, { r0: 0.12, r1: 0.06, flat: 0.75, taper: 0.06, wobble: 0.18 }, cannon);
  const loop = s.line(T.RIBBON_LOOP, () => 13.0);
  s.stroke('cannon:loop', loop, C.rust, { r0: 0.09, flat: 0.8, taper: 0.15, wobble: 0.2 }, cannon);
  const low = s.line(T.RIBBON_LOW, stops([[0, 6.5], [2, 5.0], [3, 4.6], [9, 4.45]]));
  s.stroke('cannon:low', low, C.rust, { r0: 0.08, r1: 0.04, flat: 0.75, taper: 0.08, wobble: 0.2 }, cannon);
  // muzzle collars where the two barrels leave the carriage
  for (const [name, p, q] of [['upper', upper[0], upper[1]], ['across', across[0], across[1]]] as const) {
    const m = p.clone().lerp(q, 0.45);
    s.stroke(`cannon:${name}-collar`, [m.clone().lerp(q, -0.05), m.clone().lerp(q, 0.08)], C.black, { r0: 0.17, flat: 1, taper: 0 }, cannon, false);
  }
  for (const [uv, half] of [[T.RIBBON_UPPER, 0.007], [T.RIBBON_ACROSS, 0.007], [T.RIBBON_LOOP, 0.006], [T.RIBBON_LOW, 0.006]] as const) s.eraseStroke(uv as UV[], half);

  /* ===== 3. the white burst in the basin ===== */
  const white = a.relief({ name: 'white:burst', outline: T.WHITE, depth: 5.5, thickness: 1.3, color: C.white, shape: 'foliage' });
  const wc = s.P(0.485, 0.77, 5.55);
  const rw = rand('white');
  T.WHITE_SPIKES.forEach(([u, v], i) => {
    const tip = s.P(u, v, 5.5 + (rw() - 0.4) * 0.6);
    const out = tip.clone().sub(wc).setZ(0).normalize();
    tip.addScaledVector(out, 0.16 + rw() * 0.12);
    const base = s.P(lerp(u, 0.485, 0.35), lerp(v, 0.77, 0.35), 5.6);
    s.stroke(`white:spike${i}`, [base, base.clone().lerp(tip, 0.6), tip], i % 3 === 2 ? C.grey : C.white, { r0: 0.09, r1: 0.004, taper: 0, flat: 0.55, wobble: 0.05 }, white, false);
  });
  // the back of the burst: spikes radiating away from the painter
  for (let i = 0; i < 11; i++) {
    const th = (i / 11) * Math.PI * 2 + rw() * 0.3;
    const dir = new THREE.Vector3(Math.cos(th) * 0.8, Math.sin(th) * 0.7 + 0.15, -0.55 - rw() * 0.5).normalize();
    const base = wc.clone().add(new THREE.Vector3(0, 0, -0.35));
    const tip = base.clone().addScaledVector(dir, 0.75 + rw() * 0.35);
    s.stroke(`white:back-spike${i}`, [base, base.clone().lerp(tip, 0.55), tip], i % 2 ? C.white : C.grey, { r0: 0.13, r1: 0.005, taper: 0, flat: 0.7 }, white, false);
  }
  const bowl = s.P(0.46, 0.9, 5.65);
  s.ellipsoid('white:ochre-bowl', [bowl.x, walkHeight(bowl.x, bowl.z) + 0.05, bowl.z], [0.42, 0.17, 0.4], C.ochre, white);
  marks.white = { parent: white, at: surfacePoint(a, white, 0.499, 0.748, 5.0) };

  /* ===== 4. the gun carriage and its broken wheel ===== */
  const carriage = a.relief({ name: 'cannon:carriage', outline: T.CARRIAGE, depth: 6.6, thickness: 1.4, color: C.carriage, shape: 'hard', relief: 0.08 });
  const trail0 = s.P(0.79, 0.78, 7.7);
  const trailEnd = new THREE.Vector3(trail0.x - 0.5, 0, trail0.z - 1.5);
  trailEnd.y = walkHeight(trailEnd.x, trailEnd.z) + 0.08;
  s.stroke('cannon:trail-beam', [trail0, trail0.clone().lerp(trailEnd, 0.5), trailEnd], C.brown, { r0: 0.14, r1: 0.1, flat: 0.9, taper: 0.05 }, carriage);
  // iron bands round the carriage body, seen from the side and back
  for (const k of [0.3, 0.7]) {
    const p0 = s.P(lerp(0.69, 0.88, k), 0.69, 6.7);
    s.stroke(`cannon:band${k}`, [p0, p0.clone().add(new THREE.Vector3(0, -0.05, -1.15))], C.black, { r0: 0.04, flat: 1, taper: 0 }, carriage, false);
  }
  const wheel = a.group('cannon:wheel');
  const bOut = a.fromGround(T.RIM_OUTER[T.RIM_OUTER.length - 1][0], T.RIM_OUTER[T.RIM_OUTER.length - 1][1]);
  const dOut = -bOut.z;
  const rimOuter = s.line(T.RIM_OUTER, (t) => dOut + (1 - t) * 1.05);
  s.stroke('wheel:outer-rim', rimOuter, C.black, { r0: 0.06, r1: 0.055, flat: 0.75, taper: 0.08, wobble: 0.22 }, wheel);
  const bIn = a.fromGround(T.RIM_INNER[T.RIM_INNER.length - 1][0], T.RIM_INNER[T.RIM_INNER.length - 1][1]);
  const dIn = -bIn.z;
  const rimInner = s.line(T.RIM_INNER, (t) => dIn + (1 - t) * 0.85);
  s.stroke('wheel:inner-rim', rimInner, C.black, { r0: 0.055, r1: 0.05, flat: 0.75, taper: 0.1, wobble: 0.22 }, wheel);
  T.SPOKES.forEach(([p, q], i) => {
    const d0 = dOut + 0.75 - i * 0.1;
    s.stroke(`wheel:spoke${i}`, [s.P(p[0], p[1], d0), s.P(q[0], q[1], d0 - 0.3)], i ? C.brown : C.black, { r0: 0.045, r1: 0.03, flat: 0.8, taper: 0.1 }, wheel);
  });
  T.TRAIL.forEach(([p, q], i) => {
    const g0 = a.fromGround(p[0], p[1]);
    const g1 = a.fromGround(q[0], q[1]);
    g0.y += 0.05;
    g1.y += 0.05;
    s.stroke(`wheel:trail-pole${i}`, [g0, g0.clone().lerp(g1, 0.5).add(new THREE.Vector3(0, 0.03, 0)), g1], C.brown, { r0: 0.04, r1: 0.03, flat: 0.8, taper: 0.1 }, wheel);
  });
  // the hidden axle between the rims, and a hub boss on the inner rim's far side
  s.stroke('wheel:axle', [rimOuter[6].clone().lerp(rimInner[3], 0.1), rimInner[3].clone().add(new THREE.Vector3(0.05, 0, -0.3))], C.brown, { r0: 0.05, flat: 1, taper: 0 }, wheel, false);
  for (const [uv, half] of [[T.RIM_OUTER, 0.008], [T.RIM_INNER, 0.007]] as const) s.eraseStroke(uv as UV[], half);
  for (const [p, q] of [...T.SPOKES, ...T.TRAIL]) s.eraseStroke([p, q], 0.005);
  const rimMesh = wheel.getObjectByName('wheel:inner-rim')!;
  const wp = rimInner[3].clone();
  wp.addScaledVector(a.eye.clone().sub(wp).normalize(), 0.05);
  marks.wheel = { parent: rimMesh, at: wp };

  /* ===== 5. the salmon arch behind the mound ===== */
  const arch = a.group('arch');
  s.stroke('arch:salmon', s.line(T.ARCH, () => 15.5), C.salmon, { r0: 0.15, flat: 0.75, taper: 0, wobble: 0.2 }, arch);
  // its left foot runs down behind the mound and the plinth into the ground (the painter cannot see it)
  s.stroke('arch:salmon-foot', s.line([[0.33, 0.62], [0.33, 0.56], [0.331, 0.48], T.ARCH[0], T.ARCH[1]], () => 15.5), C.salmon, { r0: 0.15, flat: 0.75, taper: 0, wobble: 0.2 }, arch, true, 0);
  s.stroke('arch:fringe', s.line([...T.ARCH_FRINGE, [0.652, 0.636]], () => 15.85), C.fringe, { r0: 0.16, flat: 0.6, taper: 0, wobble: 0.3 }, arch);
  s.stroke('arch:fringe-foot', s.line([[0.322, 0.62], [0.322, 0.52], T.ARCH_FRINGE[0], T.ARCH_FRINGE[1]], () => 15.85), C.fringe, { r0: 0.16, flat: 0.6, taper: 0, wobble: 0.3 }, arch, true, 0);
  s.eraseStroke(T.ARCH, 0.01);

  /* ===== 6. the bastion: strata, stairs, face, finials ===== */
  buildBastion(s);

  /* ===== 7. the pagoda lattice, lantern and onion loop on the upper tier ===== */
  const pag = a.group('pagoda');
  const legs: Array<[UV, UV, number, number]> = [
    [[0.105, 0.485], [0.13, 0.27], 15.4, 15.6],
    [[0.245, 0.485], [0.165, 0.27], 15.4, 15.6],
    [[0.12, 0.494], [0.135, 0.272], 17.0, 16.6],
    [[0.215, 0.494], [0.16, 0.272], 17.0, 16.6],
  ];
  const tops: THREE.Vector3[] = [];
  const foots: THREE.Vector3[] = [];
  legs.forEach(([b, t, db, dt], i) => {
    const foot = s.P(b[0], b[1], db);
    foot.y = TIER2_TOP - 0.05;
    const top = s.P(t[0], t[1], dt);
    tops.push(top);
    foots.push(foot);
    s.stroke(`pagoda:leg${i}`, [foot, foot.clone().lerp(top, 0.5).add(new THREE.Vector3(i % 2 ? 0.08 : -0.08, 0, 0)), top], C.black, { r0: 0.07, r1: 0.04, flat: 0.8, taper: 0.06, wobble: 0.25 }, pag);
    a.block(foot.x, foot.z, 0.12);
  });
  // ring beams: the lantern floor and the roof bars painted across the lattice
  const ring = (k: number) => foots.map((f, i) => f.clone().lerp(tops[i], k));
  const r1 = ring(0.42);
  const order = [0, 1, 3, 2, 0];
  s.stroke('pagoda:floor-ring', order.map((i) => r1[i]), C.black, { r0: 0.045, flat: 0.9, taper: 0 }, pag, false);
  s.stroke('pagoda:roof-bar', s.line([[0.085, 0.33], [0.12, 0.338], [0.155, 0.33], [0.195, 0.322], [0.235, 0.318]], () => 15.5), C.black, { r0: 0.06, flat: 0.8, taper: 0.1, wobble: 0.3 }, pag, false);
  s.stroke('pagoda:diagonal', [s.P(0.14, 0.37, 15.6), s.P(0.2, 0.43, 15.45), s.P(0.25, 0.497, 15.3)], C.black, { r0: 0.06, r1: 0.04, flat: 0.8, taper: 0.1 }, pag, false);
  s.stroke('pagoda:brace-back', [foots[2], r1[3]], C.black, { r0: 0.04, flat: 0.9, taper: 0.05 }, pag, false);
  s.stroke('pagoda:brace-left', [foots[0], r1[2]], C.black, { r0: 0.04, flat: 0.9, taper: 0.05 }, pag, false);
  const floorC = r1.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(0.25);
  const disc = mesh('pagoda:lantern-floor', paintVariation(new THREE.CylinderGeometry(0.75, 0.7, 0.09, 20), 'floor'), s.pal.get(C.brown, { paint: 0 }), pag);
  disc.position.copy(floorC);
  const lantern = a.relief({ name: 'pagoda:lantern', outline: T.LANTERN, depth: 16.2, thickness: 1.3, color: C.lantern, shape: 'rounded', base: false });
  pag.add(lantern);
  // top box and the mast to the onion loop
  const topC = tops.reduce((acc, p) => acc.add(p), new THREE.Vector3()).multiplyScalar(0.25);
  s.stroke('pagoda:top-box', [...order.map((i) => tops[i])], C.black, { r0: 0.05, flat: 0.9, taper: 0 }, pag, false);
  const onion = s.line(T.ONION, () => 16.2);
  s.stroke('pagoda:mast', [topC, onion[0].clone().lerp(onion[onion.length - 1], 0.5)], C.brown, { r0: 0.04, flat: 1, taper: 0 }, pag, false);
  s.stroke('pagoda:onion', onion, '#7a5a4c', { r0: 0.06, flat: 0.8, taper: 0, closed: true, wobble: 0.15 }, pag, false);
  for (const [b, t] of legs.map((l) => [l[0], l[1]])) s.eraseStroke([b, t], 0.006);
  s.eraseStroke(T.ONION, 0.005);

  /* ===== 8. the white cloud behind, resting on lobes on the upper tier ===== */
  const cloud = a.relief({ name: 'cloud', outline: T.CLOUD, depth: 19.5, thickness: 4.5, color: C.cloud, shape: 'foliage', base: false });
  for (const [x, y, z, rx, ry, rz] of [
    [-10.3, 3.9, -19.6, 1.7, 1.35, 1.6],
    [-11.0, 3.2, -17.6, 1.2, 0.7, 1.3],
    [-9.6, 3.1, -21.2, 1.5, 0.6, 1.2],
  ] as const) s.ellipsoid('cloud:lobe', [x, y, z], [rx, ry, rz], C.cloud, cloud, 0);

  /* ===== 9. the citadel ===== */
  const cit = a.group('citadel');
  const red = a.relief({ name: 'citadel:red-house', outline: T.RED_HOUSE, depth: 22, thickness: 2.6, color: C.red, shape: 'hard', relief: 0.1, base: false });
  cit.add(red);
  const hb = s.P(0.705, 0.465, 22.6);
  const g22 = terrain(hb.x, hb.z);
  s.box('citadel:pier', [hb.x, (g22 + hb.y) / 2 - 0.2, hb.z], [1.3, hb.y - g22 + 0.4, 2.2], C.stone, cit, 0.6);
  cit.add(a.relief({ name: 'citadel:white-tower', outline: T.WHITE_TOWER, depth: 23, thickness: 2.4, color: C.tower, shape: 'hard', relief: 0.1, base: false }));
  const paleTower = a.relief({ name: 'citadel:pale-tower', outline: T.PALE_TOWER, depth: 24.5, thickness: 3.0, color: C.pale, shape: 'rounded', relief: 0.3, base: false });
  cit.add(paleTower);
  s.stroke('citadel:pale-outline', s.line(T.PALE_TOWER_LINE, () => 24.1), '#5b4636', { r0: 0.09, flat: 0.7, taper: 0.05, wobble: 0.3 }, cit, false);
  T.TOWER_LINES.forEach((ln, i) => {
    const ext: UV[] = [[ln[0][0] - 0.006, 0.585], ...ln];
    s.stroke(`citadel:tower-line${i}`, s.line(ext, () => 21 + i * 0.4), C.black, { r0: 0.1, r1: 0.07, flat: 0.75, taper: 0.06, wobble: 0.3 }, cit, false);
    s.eraseStroke(ln, 0.006);
  });
  T.CUPOLA.forEach((ln, i) => s.stroke(`citadel:cupola${i}`, s.line(ln, () => 24.6 + i * 0.3), '#6a5444', { r0: 0.08, flat: 0.8, taper: 0.05 }, cit, false));
  s.eraseStroke(T.PALE_TOWER_LINE, 0.006);
  marks.red = { parent: red, at: surfacePoint(a, red, 0.705, 0.42, 21.8) };

  /* ===== 10. the sun on its mast, the vermilion sail, the halo ===== */
  const sunG = a.group('sun');
  const mast = s.line(T.MAST, (t) => lerp(24.8, 27.4, t));
  s.stroke('sun:mast', mast, C.black, { r0: 0.11, r1: 0.06, flat: 0.8, taper: 0.04, wobble: 0.3 }, sunG, false);
  s.ellipsoid('sun:mast-knot', mast[mast.length - 1], [0.32, 0.38, 0.3], '#3a2c26', sunG);
  const sun = a.relief({ name: 'sun:disk', outline: T.SUN, depth: 28, thickness: 1.1, color: C.sun, shape: 'rounded', base: false });
  sunG.add(sun);
  sunG.add(a.relief({ name: 'sun:sail', outline: T.SAIL, depth: 26.9, thickness: 0.35, color: C.sail, shape: 'cloth', base: false }));
  s.stroke('sun:halo', s.line(T.HALO, () => 28.5), C.halo, { r0: 0.24, flat: 0.6, taper: 0.15, wobble: 0.3 }, sunG, false);
  s.eraseStroke(T.MAST, 0.006);
  marks.sun = { parent: sun, at: surfacePoint(a, sun, 0.866, 0.179, 27.6) };

  /* ===== 11. the ochre mountain ===== */
  a.relief({ name: 'mountain', outline: T.MOUNTAIN, depth: 46, thickness: 12, color: C.mountain, shape: 'rounded', base: false });

  /* ===== 12. the pink-red ridges with blue dashes ===== */
  buildRidge(s, 'ridge:low', T.RIDGE_LOW, 12.5, [
    [1.2, -0.25, -1.0],
    [2.3, -0.8, -2.3],
  ]);
  buildRidge(s, 'ridge:high', [[0.728, 0.565], [0.74, 0.535], ...T.RIDGE_HIGH], 18.5, [[1.0, -0.4, -0.6]]);

  /* ===== 13. the thicket of stakes and pennants ===== */
  buildThicket(s);

  return { marks };
}

/** A caterpillar ridge: a solid wall from the ground to a red crest tube, blue fins along the crest. */
function buildRidge(s: Studio, name: string, crestUV: UV[], depth: number, beyond: Array<[number, number, number]>): void {
  const a = s.a;
  const g = a.group(name);
  const crest = s.line(crestUV, () => depth);
  const last = crest[crest.length - 1];
  for (const [dx, dy, dz] of beyond) crest.push(new THREE.Vector3(last.x + dx, last.y + dy, last.z + dz));
  const pts = crest;
  // wall body: quads between crest (minus the tube) and below ground, with thickness
  const pos: number[] = [];
  const idx: number[] = [];
  const half = 0.22;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const t = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).setY(0).normalize();
    const n = new THREE.Vector3(-t.z, 0, t.x);
    const gy = terrain(p.x, p.z) - 0.35;
    const top = Math.max(gy + 0.05, p.y - 0.04);
    pos.push(p.x + n.x * half, top, p.z + n.z * half);
    pos.push(p.x - n.x * half, top, p.z - n.z * half);
    pos.push(p.x - n.x * half * 1.4, gy, p.z - n.z * half * 1.4);
    pos.push(p.x + n.x * half * 1.4, gy, p.z + n.z * half * 1.4);
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const a0 = i * 4;
    const b0 = a0 + 4;
    for (let k = 0; k < 4; k++) {
      const k1 = (k + 1) % 4;
      idx.push(a0 + k, b0 + k, a0 + k1, a0 + k1, b0 + k, b0 + k1);
    }
  }
  // end caps
  idx.push(0, 1, 2, 0, 2, 3);
  const e = (pts.length - 1) * 4;
  idx.push(e, e + 2, e + 1, e, e + 3, e + 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const body = mesh(`${name}:body`, paintVariation(geo, name, 0.22, 0.9), s.pal.get(C.ridgeBody, { side: THREE.DoubleSide, paint: 0.6 }), g);
  void body;
  s.stroke(`${name}:crest`, pts, C.ridge, { r0: 0.2, flat: 0.75, taper: 0.06, wobble: 0.25 }, g, false);
  s.blockAlong(pts, 0.32, false, 1.7);
  s.eraseStroke(crestUV, 0.012);
  // blue fins: short tapering dashes leaning down and toward the painter, as painted
  const r = rand(name);
  for (let i = 1; i < crestUV.length - 1; i++) {
    for (const f of [0.25, 0.75]) {
      const [u0, v0] = crestUV[i];
      const [u1, v1] = crestUV[i + 1];
      const u = lerp(u0, u1, f);
      const v = lerp(v0, v1, f);
      const d = depth - 0.18;
      const top = s.P(u + 0.004, v - 0.012, d);
      const bot = s.P(u - 0.01 - r() * 0.006, v + 0.03 + r() * 0.012, d - 0.1);
      s.stroke(`${name}:fin${i}-${f}`, [top, bot], C.fin, { r0: 0.055, r1: 0.025, flat: 0.6, taper: 0.25 }, g, false);
    }
  }
}

/** The bastion left of the canvas: two strata tiers, two flights of steps, the painted upper face, crest finials. */
function buildBastion(s: Studio): void {
  const a = s.a;
  const g = a.group('bastion');
  const minUnder = (poly: Array<[number, number]>) => {
    let m = Infinity;
    for (const [x, z] of poly) m = Math.min(m, terrain(x, z));
    const cx = poly.reduce((acc, p) => acc + p[0], 0) / poly.length;
    const cz = poly.reduce((acc, p) => acc + p[1], 0) / poly.length;
    return Math.min(m, terrain(cx, cz)) - 0.3;
  };
  stratify(a, s.pal, 'bastion:tier1', TIER1, minUnder(TIER1), TIER1_TOP, [C.teal, C.ochre, C.magenta, C.fringe, C.plinth], g, 'tier1', 0.3);
  stratify(a, s.pal, 'bastion:tier2', TIER2, minUnder(TIER2), TIER2_TOP, [C.turquoise, C.salmon, C.yellow, C.teal, C.lilac, C.ochre], g, 'tier2', 0.34);
  // stairs: six treads per flight, alternating paint
  const steps = (name: string, st: { z0: number; run: number; from: number; to: number }, base: number, colors: string[]) => {
    const rise = (st.to - st.from) / 6;
    for (let i = 0; i < 6; i++) {
      const top = st.from + rise * (i + 1);
      const z0 = st.z0 - st.run * i;
      const z1 = i === 5 ? z0 - st.run - 0.05 : z0 - st.run;
      const h = top - base;
      s.box(`${name}:tread${i + 1}`, [(STAIR_X[0] + STAIR_X[1]) / 2, base + h / 2, (z0 + z1) / 2], [STAIR_X[1] - STAIR_X[0], h, Math.abs(z1 - z0)], colors[i % colors.length], g);
    }
    // cheek strings, painted black like the lattice
    const lo = new THREE.Vector3(STAIR_X[0] - 0.04, st.from + 0.15, st.z0);
    const hi = new THREE.Vector3(STAIR_X[0] - 0.04, st.to + 0.15, st.z0 - st.run * 6);
    for (const dx of [0, STAIR_X[1] - STAIR_X[0] + 0.08]) s.stroke(`${name}:string${dx}`, [lo.clone().setX(lo.x + dx), hi.clone().setX(hi.x + dx)], C.black, { r0: 0.04, flat: 1, taper: 0 }, g, false);
  };
  steps('bastion:stairA', STAIR_A, -0.15, [C.ochre, C.pink, C.teal]);
  steps('bastion:stairB', STAIR_B, TIER1_TOP - 0.05, [C.yellow, C.salmon, C.turquoise]);

  // the upper tier's face toward the painter, carrying the painted turquoise and pink it occupies
  const zf = -13.0;
  const vTop = a.project(new THREE.Vector3(-5, TIER2_TOP, zf))!.v;
  const xL = a.pixel(0, vTop, -zf).x;
  const face: THREE.Vector3[] = [];
  const nTop = 6;
  for (let i = 0; i <= nTop; i++) {
    const x = lerp(xL, -3.3, i / nTop);
    face.push(new THREE.Vector3(x, TIER2_TOP + (i > 0 && i < nTop ? 0.04 * Math.sin(i * 2.3) : 0), zf));
  }
  face.push(new THREE.Vector3(-3.3, terrain(-3.3, zf), zf));
  face.push(new THREE.Vector3(-4.2, terrain(-4.2, zf), zf));
  face.push(new THREE.Vector3(-5.0, terrain(-5.0, zf), zf));
  face.push(new THREE.Vector3(-5.0, TIER1_TOP, zf));
  face.push(new THREE.Vector3(xL, TIER1_TOP, zf));
  const outline = face.map((p) => {
    const q = a.project(p)!;
    return [Math.max(0, q.u), q.v] as [number, number];
  });
  a.relief({ name: 'bastion:upper-face', outline, depth: -zf, thickness: 0.45, color: C.teal, shape: 'hard', relief: 0.1, base: false });

  // crest finials: the little crowd of knobbed heads along both tier edges
  const r = rand('finials');
  const finial = (x: number, z: number, y: number, i: number) => {
    const h = 0.28 + r() * 0.18;
    s.stroke(`bastion:finial-post${i}`, [new THREE.Vector3(x, y - 0.05, z), new THREE.Vector3(x + (r() - 0.5) * 0.06, y + h, z)], C.stake, { r0: 0.05, r1: 0.035, flat: 1, taper: 0 }, g, false);
    s.ellipsoid(`bastion:finial-head${i}`, [x, y + h + 0.08, z], [0.1, 0.12, 0.1], C.head, g);
    if (r() < 0.6) s.ellipsoid(`bastion:finial-dot${i}`, [x, y + h + 0.06, z + 0.09], [0.045, 0.04, 0.02], C.dot, g);
  };
  let i = 0;
  for (let x = -11.6; x < -5.15; x += 0.55) if (x < STAIR_X[0] - 0.2 || x > STAIR_X[1] + 0.2) finial(x, -8.62, TIER1_TOP, i++);
  for (let x = -11.6; x < -3.5; x += 0.6) if (x < STAIR_X[0] - 0.2 || x > STAIR_X[1] + 0.2) finial(x, -13.02, TIER2_TOP, i++);
}

/** Stakes with knobbed heads in front-left, pennants hung between them, more stakes beyond the frame. */
function buildThicket(s: Studio): void {
  const a = s.a;
  const g = a.group('thicket');
  const r = rand('thicket');
  const stakeDepths: number[] = [];
  const head = (top: THREE.Vector3, i: number) => {
    s.ellipsoid(`thicket:head${i}`, [top.x, top.y + 0.07, top.z], [0.085, 0.11, 0.085], i % 3 === 1 ? '#b9b2a6' : C.head, g);
    if (i % 2 === 0) s.ellipsoid(`thicket:dot${i}`, [top.x + 0.02, top.y + 0.04, top.z + 0.075], [0.04, 0.035, 0.02], C.dot, g);
  };
  T.STAKES.forEach(({ line, dark }, i) => {
    const [tu, mu, bu] = line;
    const foot = a.fromGround(bu[0], bu[1]);
    const d = -foot.z;
    stakeDepths.push(d);
    const mid = s.P(mu[0], mu[1], d);
    const top = s.P(tu[0], tu[1], d);
    s.stroke(`thicket:stake${i}`, [foot.clone().setY(foot.y - 0.1), mid, top], dark ? C.black : C.stake, { r0: 0.045, r1: 0.025, flat: 0.8, taper: 0.05, wobble: 0.2 }, g, false);
    a.block(foot.x, foot.z, 0.06);
    if (!dark) head(top, i);
    s.eraseStroke(line, 0.005);
  });
  // beyond the left edge: five more stakes, leaning like the painted ones
  const more: Array<[number, number, number]> = [
    [-2.5, -4.9, 1.45],
    [-2.9, -5.7, 1.6],
    [-2.25, -6.1, 1.3],
    [-3.4, -6.6, 1.5],
    [-2.0, -5.5, 1.55],
  ];
  more.forEach(([x, z, h], k) => {
    const y0 = walkHeight(x, z);
    const top = new THREE.Vector3(x - 0.25 - r() * 0.15, y0 + h, z + (r() - 0.5) * 0.2);
    s.stroke(`thicket:stake-beyond${k}`, [new THREE.Vector3(x, y0 - 0.1, z), new THREE.Vector3(x - 0.1, y0 + h * 0.5, z), top], C.stake, { r0: 0.045, r1: 0.025, flat: 0.8, taper: 0.05 }, g, false);
    a.block(x, z, 0.06);
    head(top, 20 + k);
  });
  // pennants: cloth reliefs, each at the depth of the stakes that carry it
  const avg = stakeDepths.reduce((p, q) => p + q, 0) / stakeDepths.length;
  T.PENNANTS.forEach((p, k) => {
    g.add(a.relief({ name: `thicket:pennant-${p.id}`, outline: p.outline, depth: avg - 0.1 + k * 0.08, thickness: 0.05, color: p.color, shape: 'cloth', base: false }));
  });
}

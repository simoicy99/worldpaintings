import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Sculpt, blob, lathe, paintSource, seeded, smooth, tube, vcMaterial, visiblePoint } from './sculpt';
import * as T from './traces';

type P2 = [number, number];

/**
 * The field track. In the canvas it is the pale trodden strip that rises from
 * the bottom edge (u 0.37-0.47, 3.0 m ahead), runs under the reaper's feet and
 * leaves the right edge at 4.9 m. Outside the frame it carries on to the right
 * along the field and, toward the painter, bends behind him to the hedged corner
 * where it forks along both hedges.
 */
export const TRACK: P2[] = [
  [27, -18.6], [22, -17.2], [17, -15.5], [12.5, -13.6], [8.6, -11.6], [5.6, -9.4], [3.4, -7.3], [1.9, -5.7], [1.14, -4.85], [0.61, -4.32],
  [0.08, -3.6], [-0.11, -3.0], [-0.35, -2.0], [-0.5, -0.9], [-0.35, 0.4], [0.4, 1.7], [1.7, 2.8], [3.2, 3.7], [3.9, 4.2],
];
/** Fork along the hedge that runs away behind the painter (the back study's path). */
export const BRANCH_BACK: P2[] = [[3.9, 4.2], [3.6, 5.8], [4.0, 8.2], [5.0, 10.6], [5.7, 14], [6.0, 20], [6.1, 28]];
/** Fork along the hedge to the right (the right study's grass path). */
export const BRANCH_RIGHT: P2[] = [[3.9, 4.2], [5.6, 3.4], [8.0, 3.7], [11, 4.6], [15, 5.4], [21, 5.9], [28, 6.1]];

/** Grassy mound in the hedge corner carrying the wayside cross. */
export const MOUND = { x: 5.6, z: 5.6, top: 0.95, foot: 2.35, height: 0.6 };
/** The hedges stand on a low bank along x = HEDGE and z = HEDGE, closing the pasture beyond. */
export const HEDGE = 7.6;

function segDist(px: number, pz: number, a: P2, b: P2): number {
  const ex = b[0] - a[0];
  const ez = b[1] - a[1];
  const l2 = ex * ex + ez * ez;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((px - a[0]) * ex + (pz - a[1]) * ez) / l2)) : 0;
  return Math.hypot(a[0] + ex * t - px, a[1] + ez * t - pz);
}
function lineDist(x: number, z: number, line: P2[]): number {
  let d = Infinity;
  for (let i = 0; i + 1 < line.length; i++) d = Math.min(d, segDist(x, z, line[i], line[i + 1]));
  return d;
}
export function trackDist(x: number, z: number): number {
  return Math.min(lineDist(x, z, TRACK), lineDist(x, z, BRANCH_BACK), lineDist(x, z, BRANCH_RIGHT));
}
/** distance to the L of the two hedges (rays from the corner along +z and +x) */
export function hedgeDist(x: number, z: number): number {
  const d1 = z >= HEDGE ? Math.abs(x - HEDGE) : Math.hypot(x - HEDGE, z - HEDGE);
  const d2 = x >= HEDGE ? Math.abs(z - HEDGE) : Math.hypot(x - HEDGE, z - HEDGE);
  return Math.min(d1, d2);
}
const REAPER: P2 = [0.1, -3.62];

/**
 * Ground: ploughed ridges 0.72 m apart and 7 cm high running across the view (left to the
 * ricks, right to the grass path), smoothed out on the trodden track, around
 * the reaper's feet and on the grass verges; the mound and the hedge bank.
 */
export function fieldHeight(x: number, z: number): number {
  const dT = trackDist(x, z);
  const dH = hedgeDist(x, z);
  const dM = Math.hypot(x - MOUND.x, z - MOUND.z);
  const dR = Math.hypot(x - REAPER[0], z - REAPER[1]);
  let amp = 0.07 * smooth(0.3, 0.85, dT) * smooth(0.45, 1.2, dR) * smooth(1.2, 2.6, dH) * smooth(MOUND.foot - 0.2, MOUND.foot + 0.6, dM);
  // the plough's ridges start a little ahead of the painter's stool
  amp *= smooth(0.6, 1.6, Math.hypot(x, z));
  const ridge = Math.cos(((z + 0.35 * Math.sin(x * 0.21)) / 0.72) * Math.PI * 2);
  let h = amp * 0.5 * ridge;
  h += MOUND.height * smooth(MOUND.foot, MOUND.top, dM);
  h += 0.38 * smooth(1.4, 0.25, dH);
  return h;
}

/** Walking stays out of the hedges and the closed pasture behind them. */
export function fieldBounded(x: number, z: number): boolean {
  return !(x > HEDGE - 0.75 && z > HEDGE - 0.75);
}

const C = (h: string) => new THREE.Color(h);

/** Tracks draped on the earth where the canvas does not already paint them. */
function tracks(a: AtelierContext): void {
  const out = TRACK.slice(0, 8); // from the far right back to just outside the right edge
  a.path('field-track:right', out.reverse(), 0.5, '#857258');
  a.path('field-track:behind', [[-0.2, -2.72], ...TRACK.slice(12)], 0.52, '#857258');
  a.path('field-track:hedge-back', BRANCH_BACK, 0.46, '#7e6c52');
  a.path('field-track:hedge-right', BRANCH_RIGHT, 0.46, '#7e6c52');
  // grass verges between the forks and the hedges
  a.path('verge:back', [[5.6, 8.6], [6.3, 14], [6.55, 20], [6.6, 28]], 1.6, '#56603c');
  a.path('verge:right', [[8.6, 5.6], [14, 6.3], [20, 6.55], [28, 6.6]], 1.6, '#56603c');
}

/** A rosette of weed leaves (charlock, thistle, plantain) on the ploughed earth. */
function rosette(s: Sculpt, x: number, y: number, z: number, size: number, rnd: () => number, tall: boolean): void {
  const leaves = 6 + Math.floor(rnd() * 5);
  const greens = ['#8fb060', '#7a9c52', '#a4b468', '#6a8a48', '#b4b872'];
  const rot = rnd() * Math.PI * 2;
  for (let i = 0; i < leaves; i++) {
    const az = rot + (i / leaves) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
    const len = size * (0.7 + rnd() * 0.6);
    const wid = len * (0.16 + rnd() * 0.12);
    const lift = tall ? 0.5 + rnd() * 0.6 : 0.12 + rnd() * 0.35;
    const dx = Math.cos(az);
    const dz = Math.sin(az);
    const g = C(greens[Math.floor(rnd() * greens.length)]);
    const b = s.vert(x, y + 0.004, z, g.clone().multiplyScalar(0.7));
    const mx = x + dx * len * 0.5;
    const mz = z + dz * len * 0.5;
    const my = y + len * lift * 0.6 + 0.01;
    const l = s.vert(mx - dz * wid, my, mz + dx * wid, g);
    const r = s.vert(mx + dz * wid, my, mz - dx * wid, g.clone().multiplyScalar(0.9));
    const t = s.vert(x + dx * len, y + len * lift * (tall ? 0.9 : 0.25) + 0.005, z + dz * len, g.clone().multiplyScalar(1.1));
    s.quad(b, l, t, r);
  }
  if (tall && rnd() < 0.5) {
    // a flowering stem: charlock yellow or thistle purple
    const h = size * (2.2 + rnd() * 1.5);
    tube(s, [new THREE.Vector3(x, y, z), new THREE.Vector3(x + (rnd() - 0.5) * 0.05, y + h, z + (rnd() - 0.5) * 0.05)], [0.004, 0.002], () => '#55663a', 4, 0, 1, false);
    const head = new THREE.Vector3(x, y + h, z);
    blob(s, [head.x, head.y, head.z], [0.02, 0.014, 0.02], rnd, () => (rnd() < 0.6 ? '#c8b84a' : '#8a5a7a'), 0.2, 0);
  }
}

/** Beet / clover crop in rows across the green field beyond the plough. */
function cropPlant(s: Sculpt, x: number, y: number, z: number, rnd: () => number): void {
  // young beet or clover: a low spread of leaves, never more than a hand high, so the crop
  // stays a field and not a wall when seen along the rows
  const leaves = 4 + Math.floor(rnd() * 3);
  const rot = rnd() * Math.PI * 2;
  const g0 = ['#7cb05a', '#8cc062', '#6aa04e', '#9cc46c'];
  for (let i = 0; i < leaves; i++) {
    const az = rot + (i / leaves) * Math.PI * 2;
    const len = 0.09 + rnd() * 0.08;
    const wid = len * 0.42;
    const dx = Math.cos(az);
    const dz = Math.sin(az);
    const g = C(g0[Math.floor(rnd() * g0.length)]);
    const b = s.vert(x, y + 0.005, z, g.clone().multiplyScalar(0.75));
    const mx = x + dx * len * 0.55;
    const mz = z + dz * len * 0.55;
    const my = y + 0.04 + rnd() * 0.04;
    const l = s.vert(mx - dz * wid, my, mz + dx * wid, g);
    const r = s.vert(mx + dz * wid, my, mz - dx * wid, g.clone().multiplyScalar(0.9));
    const t = s.vert(x + dx * len, y + 0.02 + rnd() * 0.03, z + dz * len, g.clone().multiplyScalar(1.15));
    s.quad(b, l, t, r);
  }
}

export interface FieldParts {
  ricks: THREE.Object3D[];
}

export function buildField(a: AtelierContext, inFigure: (x: number, z: number) => boolean): FieldParts {
  tracks(a);

  /* ----- weeds over the plough and the crop beyond it: modelled, wearing the canvas where he painted them ----- */
  const mWeed = paintSource(a, 'field:weed', T.WEED, 60, '#55663e');
  mWeed.side = THREE.DoubleSide;
  const weeds = new Sculpt();
  const rnd = seeded(1884);
  // the painted rosette the weeds take their colour from, rebuilt where it grows
  {
    const p = a.fromGround(0.14, 0.891);
    rosette(weeds, p.x, p.y, p.z, 0.075, seeded(2), false);
  }
  let placed = 0;
  for (let i = 0; i < 6000 && placed < 2200; i++) {
    const r = 1.1 + Math.sqrt(rnd()) * 26;
    const az = rnd() * Math.PI * 2;
    const x = Math.sin(az) * r;
    const z = -Math.cos(az) * r;
    if (z < -22.5) continue; // the crop takes over
    if (trackDist(x, z) < 0.38) continue;
    if (hedgeDist(x, z) < 2.0) continue;
    if (Math.hypot(x - MOUND.x, z - MOUND.z) < MOUND.foot + 0.1) continue;
    if (!fieldBounded(x, z)) continue;
    if (inFigure(x, z)) continue;
    // fewer far away: the paint already carries them
    if (r > 12 && rnd() < 0.45) continue;
    const y = a.ground(x, z);
    const tall = rnd() < 0.12;
    rosette(weeds, x, y, z, 0.035 + rnd() * 0.07 + (tall ? 0.05 : 0), rnd, tall);
    placed++;
  }
  weeds.mesh('field:weeds', mWeed, a.scene, true, false);

  /* ----- clods turned up along the ridge crests: the plough reads in light and shade off the painter's line ----- */
  const mEarth = paintSource(a, 'field:clod', T.CLOD, 60, '#6a5640');
  const clods = new Sculpt();
  const krnd = seeded(1050);
  const earth = ['#6e5c46', '#5e4e3c', '#7a664e', '#54463a'];
  for (let k = -24; k <= 24; k++) {
    for (let x = -16; x < 16; x += 0.12 + krnd() * 0.22) {
      // turned slices of earth lie along the crest and spill down its sides
      const z = 0.72 * k - 0.35 * Math.sin(x * 0.21) + (krnd() - 0.5) * 0.3;
      const r = Math.hypot(x, z);
      if (r > 16 || r < 1.2) continue;
      if (trackDist(x, z) < 0.5 || hedgeDist(x, z) < 2.4 || Math.hypot(x - MOUND.x, z - MOUND.z) < MOUND.foot + 0.3) continue;
      if (inFigure(x, z) || !fieldBounded(x, z)) continue;
      if (krnd() < r / 32) continue;
      const sz = 0.018 + krnd() * krnd() * 0.06;
      const tone = new THREE.Color(earth[Math.floor(krnd() * earth.length)]).multiplyScalar(1.15);
      const yaw = krnd() * Math.PI;
      const lx = sz * (1.2 + krnd() * 0.9);
      const lz = sz * (0.7 + krnd() * 0.5);
      blob(
        clods,
        [x, a.ground(x, z) + sz * 0.08, z],
        [Math.abs(Math.cos(yaw)) * lx + Math.abs(Math.sin(yaw)) * lz, sz * 0.45, Math.abs(Math.sin(yaw)) * lx + Math.abs(Math.cos(yaw)) * lz],
        krnd,
        (n) => tone.clone().multiplyScalar(n.y > 0.4 ? 1.05 : 0.72),
        0.55,
        0,
        0,
        true,
      );
    }
  }
  clods.mesh('field:clods', mEarth, a.scene, true, false);

  const crop = new Sculpt();
  const crnd = seeded(77);
  for (let zr = -23.4; zr > -37; zr -= 0.62) {
    const half = Math.sqrt(Math.max(0, 37 * 37 - zr * zr));
    for (let x = -half; x < half; x += 0.5 + crnd() * 0.25) {
      const z = zr + (crnd() - 0.5) * 0.12;
      cropPlant(crop, x + (crnd() - 0.5) * 0.1, a.ground(x, z), z, crnd);
    }
  }
  crop.mesh('field:crop-rows', mWeed, a.scene, true, false);

  /* ----- the crop's ground: drilled rows from the plough's far edge out to the tree line ----- */
  // Laid just over the terrain and wearing the canvas at the painter's eye (so the opening is the
  // painted band, the strip of it the reaper hides included); off his line it is its own alternating
  // greens, so the band runs on unbroken behind her and past the frame once the walk moves off.
  const mCrop = paintSource(a, 'field:crop-band', T.CROP, 40, '#3f5439');
  const band = new Sculpt();
  const brnd = seeded(523);
  const dist: number[] = [];
  for (let d = 23.2; d < 40; d += 0.62) dist.push(d);
  for (let d = 40; d < 190; d *= 1.04) dist.push(d);
  const rowA = C('#3f5439');
  const rowB = C('#4b5f3f');
  const haze = C('#56584a');
  for (let k = 0; k + 1 < dist.length; k++) {
    const d0 = dist[k];
    const d1 = dist[k + 1];
    const far = smooth(30, 170, d0);
    const half = Math.min(175, d1 * 1.15);
    const step = Math.max(1.2, d0 * 0.06);
    for (let x = -half; x < half; x += step) {
      const x1 = Math.min(half, x + step);
      // the canvas's own crop green as it renders beside the frame (the lit vertex colour reads about a
      // fifth darker than the projected paint), the drilled rows only a breath apart, so the band
      // runs on past the frame without a step or a stripe
      const tone = rowA.clone().lerp(rowB, k % 2 ? 0.62 : 0.38).lerp(haze, far * 0.75).multiplyScalar(1.2 * (0.95 + brnd() * 0.08));
      const lift = 0.025 + d0 * 0.0006;
      const v = (xx: number, zz: number) => band.vert(xx, a.ground(xx, zz) + lift, zz, tone);
      band.quad(v(x, -d0), v(x1, -d0), v(x1, -d1), v(x, -d1));
    }
  }
  band.mesh('field:crop-ground', mCrop, a.scene, true, false);

  /* ----- the two corn ricks at the far left: thatched, roped, standing on the stubble ----- */
  const ricks: THREE.Object3D[] = [];
  const rick = (name: string, outline: T.UV[], rank: number, uc: number, uL: number, uR: number, vApex: number, depth: number, seed: number): THREE.Mesh => {
    const mat = paintSource(a, name, outline, rank, '#6a5a44');
    const s = new Sculpt();
    const base = a.pixel(uc, 0.5, depth);
    const gx = base.x;
    const gz = -depth;
    const gy = a.ground(gx, gz);
    const rad = ((a.pixel(uR, 0.34, depth).x - a.pixel(uL, 0.34, depth).x) / 2) * 1.04;
    const top = a.pixel(uc, vApex, depth).y - gy;
    const prof: Array<[number, number]> = [
      [0.94, -0.03], [0.98, 0.05], [1.02, 0.18], [1.03, 0.32], [1.0, 0.44], [0.9, 0.55], [0.72, 0.68], [0.5, 0.8], [0.28, 0.9], [0.1, 0.97], [0.0, 1.0],
    ];
    const rr = seeded(seed);
    const straw = C('#8a744e');
    lathe(
      s,
      gx,
      gz,
      prof.map(([r, y]) => [r * rad, gy + y * top]),
      40,
      (i, th, y) => straw.clone().multiplyScalar((y - gy > top * 0.5 ? 1.05 : 0.88) * (0.9 + 0.1 * Math.sin(th * 23 + i * 1.7)) * (0.92 + rr() * 0.12)),
      0,
      (i, th) => 1 + 0.025 * Math.sin(th * 7 + i) + (i > 4 ? 0.02 * Math.sin(th * 13) : 0),
    );
    // straw rope round the eaves and a twisted knob on the top
    const ropeY = gy + top * 0.5;
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j <= 24; j++) {
      const th = (j / 24) * Math.PI * 2;
      ring.push(new THREE.Vector3(gx + Math.cos(th) * rad * 0.95, ropeY, gz + Math.sin(th) * rad * 0.95));
    }
    tube(s, ring, ring.map(() => rad * 0.035), () => '#5e4e36', 6, 0, 1, false);
    blob(s, [gx, gy + top * 1.0, gz], [rad * 0.1, top * 0.06, rad * 0.1], rr, () => '#5a4a34', 0.2, 1);
    const m = s.mesh(name, mat, a.scene);
    a.block(gx, gz, rad);
    ricks.push(m);
    return m;
  };
  rick('far-rick:back', T.HAY_BACK, 172, 0.052, 0.015, 0.09, 0.304, 176, 3);
  const front = rick('far-rick:front', T.HAY_FRONT, 158, 0.117, 0.082, 0.152, 0.298, 162, 4);
  a.mark('hay', front, visiblePoint(a, [front], 0.112333, 0.326061, 162));

  /* ----- the half sun on the tree line ----- */
  const sun = a.relief({ name: 'sun', outline: T.SUN, depth: 290, thickness: 6, color: '#f07862', shape: 'rounded', base: false });
  a.mark('sun', sun, visiblePoint(a, [sun], 0.354281, 0.315758, 290));

  /* ----- the lark, wings spread high over the field, and a few birds over the right-hand field ----- */
  const mBird = paintSource(a, 'sky:lark', T.LARK, 32, '#4a4036');
  const birds = new Sculpt();
  const bird = (uc: number, vc: number, halfU: number, tilt: number, depth: number, seed: number): void => {
    const br = seeded(seed);
    const c = a.pixel(uc, vc, depth);
    const span = (a.pixel(uc + halfU, vc, depth).x - c.x) * 1.05;
    blob(birds, [c.x, c.y, c.z], [span * 0.2, span * 0.1, span * 0.1], br, () => '#4a4034', 0.05, 1);
    blob(birds, [c.x - span * 0.2, c.y + span * 0.03, c.z], [span * 0.08, span * 0.07, span * 0.07], br, () => '#3e3630', 0.05, 1);
    for (const sgn of [-1, 1]) {
      const lift = sgn > 0 ? tilt : -tilt * 0.4;
      const pts = [
        new THREE.Vector3(c.x + sgn * span * 0.05, c.y, c.z),
        new THREE.Vector3(c.x + sgn * span * 0.45, c.y + span * (0.06 + lift * 0.5), c.z - span * 0.08),
        new THREE.Vector3(c.x + sgn * span * 0.95, c.y + span * (0.1 + lift), c.z - span * 0.18),
      ];
      tube(birds, pts, [span * 0.09, span * 0.07, span * 0.02], () => '#463c32', 6, 0, 0.18);
    }
    // forked tail
    tube(birds, [new THREE.Vector3(c.x + span * 0.18, c.y, c.z), new THREE.Vector3(c.x + span * 0.4, c.y - span * 0.04, c.z + span * 0.04)], [span * 0.05, span * 0.035], () => '#3e3630', 5, 0, 0.3);
  };
  // the painted lark: centre (0.2525, 0.0605), 0.33 m from wing tip to wing tip at 32 m
  bird(0.2525, 0.0605, 0.0112, -0.25, 32, 1);
  T.BIRDS_R.forEach(([u, v, h, t], i) => {
    a.erase([
      [u - h * 1.4, v - 0.004],
      [u + h * 1.4, v - 0.004],
      [u + h * 1.4, v + 0.004],
      [u - h * 1.4, v + 0.004],
    ], 3);
    bird(u, v, h, t, 44 + i * 5, 10 + i);
  });
  birds.mesh('sky:birds', mBird, a.scene, true, false);

  /* ----- off-axis near features: a carved boundary stone on the left, pulled weeds, a cairn of field stones ----- */
  nearFeatures(a);
  return { ricks };
}

function nearFeatures(a: AtelierContext): void {
  const stoneMat = vcMaterial(a);
  const s = new Sculpt();
  // boundary stone (borne) at the left, a dressed limestone post with a rounded head and cut letters
  {
    const x = -6.4;
    const z = -5.2;
    const y = a.ground(x, z);
    const rr = seeded(31);
    const lime = C('#a39a86');
    lathe(s, x, z, [[0.17, y - 0.05], [0.17, y + 0.1], [0.165, y + 0.42], [0.15, y + 0.52], [0.11, y + 0.6], [0.04, y + 0.64], [0, y + 0.645]], 18, (i, th) => lime.clone().multiplyScalar((Math.sin(th) > 0 ? 1 : 0.85) * (0.92 + rr() * 0.12) * (i === 0 ? 0.7 : 1)));
    // incised cross facing the field
    const f = z + 0.17;
    s.quad(s.vert(x - 0.012, y + 0.25, f + 0.001, '#4e4a40'), s.vert(x + 0.012, y + 0.25, f + 0.001, '#4e4a40'), s.vert(x + 0.012, y + 0.47, f + 0.001, '#4e4a40'), s.vert(x - 0.012, y + 0.47, f + 0.001, '#4e4a40'));
    s.quad(s.vert(x - 0.06, y + 0.39, f + 0.002, '#4e4a40'), s.vert(x + 0.06, y + 0.39, f + 0.002, '#4e4a40'), s.vert(x + 0.06, y + 0.415, f + 0.002, '#4e4a40'), s.vert(x - 0.06, y + 0.415, f + 0.002, '#4e4a40'));
    a.block(x, z, 0.18);
  }
  // cairn of stones picked off the plough, to the right of the reaper's path
  {
    const x = 5.4;
    const z = -3.2;
    const y = a.ground(x, z);
    const rr = seeded(47);
    for (let i = 0; i < 26; i++) {
      const az = rr() * Math.PI * 2;
      const rad = Math.sqrt(rr()) * 0.55 * (1 - i / 40);
      const sz = 0.06 + rr() * 0.08;
      const yy = y + (i / 26) * 0.38 + sz * 0.5;
      const tone = ['#8e8676', '#a09886', '#7a7264', '#b0a690'][Math.floor(rr() * 4)];
      blob(s, [x + Math.cos(az) * rad, yy, z + Math.sin(az) * rad], [sz * 1.2, sz * 0.8, sz], rr, () => C(tone).multiplyScalar(0.85 + rr() * 0.2), 0.25, 1, 0, true);
    }
    a.block(x, z, 0.6);
  }
  s.mesh('field:stones', stoneMat, a.scene, false);

  // heap of weeds she has already pulled, wilting on the furrow to the left
  const heap = new Sculpt();
  {
    const x = -3.7;
    const z = -1.7;
    const y = a.ground(x, z);
    const rr = seeded(59);
    const wilt = ['#6c6a3a', '#7a6e40', '#5a5a32', '#8a7a4a'];
    for (let i = 0; i < 70; i++) {
      const az = rr() * Math.PI * 2;
      const rad = Math.sqrt(rr()) * 0.5;
      const len = 0.25 + rr() * 0.3;
      const h = y + 0.02 + rr() * 0.22 * (1 - rad / 0.6);
      const x0 = x + Math.cos(az) * rad;
      const z0 = z + Math.sin(az) * rad * 0.7;
      const dir = rr() * Math.PI * 2;
      const col = C(wilt[Math.floor(rr() * 4)]);
      const b = heap.vert(x0, h, z0, col.clone().multiplyScalar(0.7));
      const m = heap.vert(x0 + Math.cos(dir) * len * 0.5 + 0.02, h + 0.04, z0 + Math.sin(dir) * len * 0.5, col);
      const t = heap.vert(x0 + Math.cos(dir) * len, h - 0.02, z0 + Math.sin(dir) * len, col.clone().multiplyScalar(1.1));
      const w = heap.vert(x0 + Math.cos(dir) * len * 0.5 - 0.03, h + 0.02, z0 + Math.sin(dir) * len * 0.5 + 0.03, col.clone().multiplyScalar(0.9));
      heap.quad(b, m, t, w);
    }
    a.block(x, z, 0.45);
  }
  heap.mesh('field:pulled-weeds', vcMaterial(a, true), a.scene, false);
}

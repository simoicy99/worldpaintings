import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Batch, PaintMesh, lerpKnots, paintOf, seeded, type Ring, type V3 } from './geo';
import * as T from './traces';

/** Roadway level: the balcony floor is y = 0, the painter's eye 12.5 m above the street. */
export const STREET = -10.9;

/** The boulevard runs 10.9° left of the painter's view. S is along it, N across it to the right. */
const AZ = (-10.9 * Math.PI) / 180;
const S: [number, number] = [Math.sin(AZ), -Math.cos(AZ)];
const N: [number, number] = [Math.cos(AZ), Math.sin(AZ)];
/** Street coordinates (L across, A along) to world x, z. */
const street = (L: number, A: number): [number, number] => [L * N[0] + A * S[0], L * N[1] + A * S[1]];

const L_RIGHT = 33.5;
const L_LEFT = -15.6;
const L_VERANDAH = 29.8;

const BARK = '#4b4347';
const TWIGS = ['#6a6570', '#75686c', '#7d6258', '#666472'];

/** Point where the painter's ray through (u, v) meets the vertical plane L metres across the boulevard. */
function onL(a: AtelierContext, u: number, v: number, L: number): THREE.Vector3 {
  const d = a.pixel(u, v, 10).sub(a.eye);
  const t = L / (d.x * N[0] + d.z * N[1]);
  return d.multiplyScalar(t).add(a.eye);
}

/** Forward depth at which a traced object stands: where its lowest point meets the street. */
function stand(a: AtelierContext, outline: Ring): number {
  let low = outline[0];
  for (const p of outline) if (p[1] > low[1]) low = p;
  return Math.min(380, -a.fromGround(low[0], Math.min(low[1], 0.996)).z);
}

/* ------------------------------------------------------------ painted rows */

interface Column {
  foot: THREE.Vector3;
  eave: THREE.Vector3;
  ridge: THREE.Vector3;
  backTop: THREE.Vector3;
  backFoot: THREE.Vector3;
}

/**
 * One continuous building row: wall on its façade plane up to the traced
 * eaves, roof leaning back to the traced skyline (stacks and pots included),
 * flat top and closed back. Wall and roof carry the original.
 */
function paintedRow(
  a: AtelierContext,
  name: string,
  skyline: Ring,
  eaves: Ring,
  foot: Ring,
  L: number,
  color: string,
  rank: number,
  parent: THREE.Object3D,
): THREE.Mesh {
  const side = Math.sign(L);
  const mat = paintOf(a, name, [...skyline, ...foot], rank, color, true);
  // one extra column just outside the frame: a vertical edge leans in the image, so the wall must overrun it
  const lead: [number, number] = [skyline[0][0] + (skyline[0][0] > 0.5 ? 0.018 : -0.018), skyline[0][1]];
  const cols: Column[] = [lead, ...skyline].map(([u, vs]) => {
    const vc = Math.max(vs + 0.012, lerpKnots(eaves, u));
    const eave = onL(a, u, vc, L);
    const ridge = onL(a, u, vs, L + side * 3);
    // the block runs back along the painter's own line of sight, so no side of a stack shows beside its painted front
    const away = new THREE.Vector3(ridge.x - a.eye.x, 0, ridge.z - a.eye.z).normalize();
    const backTop = ridge.clone().addScaledVector(away, 9);
    return {
      eave,
      ridge,
      backTop,
      foot: new THREE.Vector3(eave.x, STREET, eave.z),
      backFoot: new THREE.Vector3(backTop.x, STREET, backTop.z),
    };
  });
  const pm = new PaintMesh();
  const eye = a.eye;
  const sky = new THREE.Vector3(0, 4000, 0);
  for (let i = 0; i + 1 < cols.length; i++) {
    const p = cols[i];
    const q = cols[i + 1];
    const behind = new THREE.Vector3(p.backTop.x + N[0] * side * 500, 0, p.backTop.z + N[1] * side * 500);
    pm.quad(p.foot, q.foot, q.eave, p.eave, eye, true);
    pm.quad(p.eave, q.eave, q.ridge, p.ridge, eye, true);
    pm.quad(p.ridge, q.ridge, q.backTop, p.backTop, sky, false);
    pm.quad(p.backTop, q.backTop, q.backFoot, p.backFoot, behind, false);
  }
  for (const [c, next] of [[cols[0], cols[1]], [cols[cols.length - 1], cols[cols.length - 2]]] as [Column, Column][]) {
    const out = c.foot.clone().sub(next.foot).setY(0).normalize().multiplyScalar(900).add(c.foot);
    pm.tri(c.foot, c.eave, c.ridge, out, false);
    pm.tri(c.foot, c.ridge, c.backTop, out, false);
    pm.tri(c.foot, c.backTop, c.backFoot, out, false);
  }
  return pm.mesh(name, mat, parent);
}

function verandah(a: AtelierContext, batch: Batch, parent: THREE.Object3D): THREE.Mesh {
  const cols = T.VERANDAH.map(([u, vf, vr]) => {
    const fascia = onL(a, u, vf, L_VERANDAH);
    const roof = onL(a, u, vr, L_RIGHT - 0.05);
    return { fascia, roof, foot: new THREE.Vector3(fascia.x, STREET, fascia.z), roofFoot: new THREE.Vector3(roof.x, STREET, roof.z) };
  });
  const outline: Ring = [
    ...T.VERANDAH.map(([u, , vr]) => [u, vr] as [number, number]),
    [0.8, 0.63], [0.84, 0.655], [0.92, 0.675], [1, 0.71],
  ];
  const mat = paintOf(a, 'cafe-verandah', outline, 52, '#6f4a44', true);
  const pm = new PaintMesh();
  for (let i = 0; i + 1 < cols.length; i++) {
    const p = cols[i];
    const q = cols[i + 1];
    pm.quad(p.foot, q.foot, q.fascia, p.fascia, a.eye, true);
    pm.quad(p.fascia, q.fascia, q.roof, p.roof, a.eye, true);
  }
  const end = cols[cols.length - 1];
  const beyond = new THREE.Vector3(end.foot.x + S[0] * 500, 0, end.foot.z + S[1] * 500);
  pm.tri(end.foot, end.fascia, end.roof, beyond, false);
  pm.tri(end.foot, end.roof, end.roofFoot, beyond, false);

  // red iron posts and the fascia beam stand proud of the painted glazing
  const fasciaV = T.VERANDAH.map(([u, vf]) => [u, vf] as [number, number]);
  let prev: THREE.Vector3 | null = null;
  for (const u of T.VERANDAH_POSTS) {
    const top = onL(a, u, lerpKnots(fasciaV, u) + 0.004, L_VERANDAH - 0.16);
    batch.box('#7a3a31', [top.x, (STREET + top.y) / 2, top.z], [0.11, top.y - STREET, 0.11], -AZ);
    batch.box('#63302a', [top.x, STREET + 0.2, top.z], [0.18, 0.4, 0.18], -AZ);
    if (prev) batch.rod('#7a3a31', [prev.x, prev.y - 0.06, prev.z], [top.x, top.y - 0.06, top.z], 0.055, 0.055, 5);
    prev = top;
  }
  const arch = onL(a, 0.893, 0.56, L_VERANDAH - 0.5);
  a.relief({ name: 'verandah-arch', outline: T.ARCH_PAVILION, depth: -arch.z, thickness: 1.3, color: '#4b4244', shape: 'hard', relief: 0.5, base: false });
  return pm.mesh('cafe-verandah', mat, parent);
}

/* ------------------------------------------------------------------ trees */

function planeTree(a: AtelierContext, batch: Batch, t: T.TreeTrace, rand: () => number): number {
  const depth = -a.fromGround(t.foot[0], t.foot[1]).z;
  const at = (p: [number, number, number]) => a.pixel(p[0], p[1], depth + p[2]);
  const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];
  t.chains.forEach((c, ci) => {
    const pts = c.pts.map(at);
    const n = pts.length - 1;
    for (let j = 0; j < n; j++) {
      const r0 = 0.55 * (c.r[0] + ((c.r[1] - c.r[0]) * j) / n);
      const r1 = 0.55 * (c.r[0] + ((c.r[1] - c.r[0]) * (j + 1)) / n);
      batch.rod(BARK, arr(pts[j]), arr(pts[j + 1]), r0, r1, ci === 0 ? 9 : 6);
    }
    if (ci === 0) {
      batch.lathe(BARK, [[c.r[0] * 0.95, 0], [c.r[0] * 0.7, 0.25], [c.r[0] * 0.55, 0.7]], [pts[0].x, STREET, pts[0].z], 9);
      return;
    }
    // sprays of fine twigs toward the light
    for (let j = 1; j <= n; j++) {
      for (let k = 0; k < 4; k++) {
        const dir = new THREE.Vector3((rand() - 0.5) * 1.8, 0.35 + rand() * 0.8, (rand() - 0.5) * 1.8).normalize();
        const end = pts[j].clone().addScaledVector(dir, 0.5 + rand() * 0.8);
        const col = TWIGS[Math.floor(rand() * TWIGS.length)];
        batch.rod(col, arr(pts[j]), arr(end), 0.018, 0.008, 4);
        for (let m = 0; m < 3; m++) {
          const from = pts[j].clone().lerp(end, 0.4 + 0.6 * rand());
          const d2 = dir.clone().add(new THREE.Vector3(rand() - 0.5, rand() * 0.6, rand() - 0.5).multiplyScalar(1.2)).normalize();
          batch.rod(col, arr(from), arr(from.clone().addScaledVector(d2, 0.3 + rand() * 0.45)), 0.009, 0.004, 3);
        }
      }
    }
  });
  // the painted trunk is replaced by the modelled one
  const trunk = t.chains[0].pts;
  a.erase([...trunk.map(([u, v]) => [u - 0.007, v] as [number, number]), ...trunk.slice().reverse().map(([u, v]) => [u + 0.007, v] as [number, number])], 3);
  t.crowns.forEach((c, i) => {
    a.relief({ name: `${t.name}:crown-${i + 1}`, outline: c.outline, depth: depth + c.dz, thickness: 2.4, color: '#6d6872', shape: 'foliage', base: false });
  });
  return depth;
}

/* ------------------------------------------------------- modelled details */

function wheel(batch: Batch, c: V3, R: number, axis: [number, number], color: string): void {
  batch.torus(color, c, R, 0.04, [axis[0], 0, axis[1]]);
  batch.ball('#3a3336', c, 0.09);
  for (let k = 0; k < 8; k++) {
    const t = (k / 8) * Math.PI * 2;
    const h = Math.cos(t) * R;
    const s = Math.sin(t) * R;
    batch.rod(color, c, [c[0] - axis[1] * s, c[1] + h, c[2] + axis[0] * s], 0.018, 0.018, 4);
  }
}

function horse(batch: Batch, x: number, z: number, dir: [number, number], color: string): void {
  const rot = Math.atan2(dir[0], dir[1]);
  const side: [number, number] = [-dir[1], dir[0]];
  const y = STREET;
  batch.ball(color, [x, y + 1.25, z], [0.3, 0.36, 0.95], rot);
  batch.rod(color, [x + dir[0] * 0.75, y + 1.4, z + dir[1] * 0.75], [x + dir[0] * 1.25, y + 1.95, z + dir[1] * 1.25], 0.2, 0.13, 7);
  batch.ball(color, [x + dir[0] * 1.42, y + 1.98, z + dir[1] * 1.42], [0.12, 0.14, 0.3], rot);
  for (const [f, s] of [[0.65, 0.2], [0.65, -0.2], [-0.7, 0.2], [-0.7, -0.2]]) {
    const px = x + dir[0] * f + side[0] * s;
    const pz = z + dir[1] * f + side[1] * s;
    batch.rod(color, [px, y + 1.1, pz], [px + dir[0] * 0.05, y + 0.5, pz + dir[1] * 0.05], 0.085, 0.05, 5);
    batch.rod(color, [px + dir[0] * 0.05, y + 0.5, pz + dir[1] * 0.05], [px, y, pz], 0.05, 0.045, 5);
  }
  batch.rod('#2b2628', [x - dir[0] * 0.92, y + 1.4, z - dir[1] * 0.92], [x - dir[0] * 1.1, y + 0.7, z - dir[1] * 1.1], 0.06, 0.02, 5);
  // collar and blanket
  batch.torus('#2a2a2e', [x + dir[0] * 0.72, y + 1.38, z + dir[1] * 0.72], 0.3, 0.05, [dir[0], 0.5, dir[1]]);
}

/** Running gear, shafts and horse for a carriage seen from behind, rear axle centred at c. */
function runningGear(batch: Batch, c: THREE.Vector3, dir: [number, number], wheelColor: string, horseColor: string): void {
  const side: [number, number] = [-dir[1], dir[0]];
  for (const s of [-0.86, 0.86]) {
    wheel(batch, [c.x + side[0] * s, STREET + 0.62, c.z + side[1] * s], 0.62, side, wheelColor);
    wheel(batch, [c.x + dir[0] * 1.8 + side[0] * s * 0.9, STREET + 0.46, c.z + dir[1] * 1.8 + side[1] * s * 0.9], 0.46, side, wheelColor);
    batch.rod('#3a3336', [c.x + dir[0] * 2 + side[0] * s * 0.5, STREET + 0.85, c.z + dir[1] * 2 + side[1] * s * 0.5], [c.x + dir[0] * 4.6 + side[0] * s * 0.5, STREET + 1.25, c.z + dir[1] * 4.6 + side[1] * s * 0.5], 0.035, 0.03, 5);
  }
  batch.rod('#3a3336', [c.x - side[0] * 0.86, STREET + 0.62, c.z - side[1] * 0.86], [c.x + side[0] * 0.86, STREET + 0.62, c.z + side[1] * 0.86], 0.045, 0.045, 5);
  horse(batch, c.x + dir[0] * 3.7, c.z + dir[1] * 3.7, dir, horseColor);
}

function lampPost(batch: Batch, x: number, z: number, h = 6.6): void {
  const y = STREET;
  const iron = '#4f4447';
  batch.lathe(iron, [[0.34, 0], [0.3, 0.25], [0.18, 0.4], [0.2, 0.9], [0.12, 1.1], [0.1, 1.5]], [x, y, z], 10);
  batch.rod(iron, [x, y + 1.5, z], [x, y + h, z], 0.09, 0.06, 8);
  batch.rod(iron, [x - 0.45, y + h * 0.62, z], [x + 0.45, y + h * 0.62, z], 0.035, 0.035, 5);
  batch.lathe(iron, [[0.06, 0], [0.2, 0.12], [0.08, 0.2]], [x, y + h, z], 8);
  batch.lathe('#efe6d2!', [[0.2, 0], [0.34, 0.55], [0.3, 0.7]], [x, y + h + 0.2, z], 6);
  batch.lathe(iron, [[0.38, 0], [0.16, 0.22], [0.05, 0.3], [0.05, 0.42], [0.01, 0.5]], [x, y + h + 0.9, z], 6);
}

function cab(batch: Batch, x: number, z: number, dir: [number, number]): void {
  const rot = Math.atan2(-dir[1], dir[0]);
  const y = STREET;
  batch.box('#2c2e34', [x, y + 1.4, z], [2, 1.25, 1.45], rot);
  batch.box('#3d4149', [x, y + 2.08, z], [2.15, 0.1, 1.6], rot);
  batch.box('#6d6f6a', [x + dir[0] * 0.2, y + 1.6, z + dir[1] * 0.2], [0.7, 0.5, 1.48], rot);
  batch.box('#2c2e34', [x + dir[0] * 1.3, y + 1.55, z + dir[1] * 1.3], [0.6, 0.12, 1.2], rot);
  // coachman
  batch.box('#2f3136', [x + dir[0] * 1.3, y + 2, z + dir[1] * 1.3], [0.36, 0.8, 0.5], rot);
  batch.ball('#b79a86', [x + dir[0] * 1.3, y + 2.55, z + dir[1] * 1.3], 0.13);
  batch.lathe('#1f2024', [[0.2, 0], [0.2, 0.03], [0.12, 0.04], [0.11, 0.22], [0, 0.22]], [x + dir[0] * 1.3, y + 2.64, z + dir[1] * 1.3], 8);
  runningGear(batch, new THREE.Vector3(x - dir[0] * 0.7, 0, z - dir[1] * 0.7), dir, '#b9953f', '#5a4336');
}

/**
 * Generic stone row for the parts of the crossroads the painting does not
 * show: wall, shop floor, four window storeys, two balcony bands, cornice,
 * mansard with dormers, stacks and pots. p0 is the street corner of the
 * façade, d runs along it, n points out over the street.
 */
function stoneRow(batch: Batch, p0: [number, number], d: [number, number], len: number, n: [number, number], seed: number, stone = '#a8a09d'): void {
  const rand = seeded(seed);
  const rot = Math.atan2(-d[1], d[0]);
  const H = 17.4;
  const D = 11;
  const at = (s: number, h: number, off: number): V3 => [p0[0] + d[0] * s + n[0] * off, STREET + h, p0[1] + d[1] * s + n[1] * off];
  batch.box(stone, at(len / 2, H / 2, -D / 2), [len, H, D], rot);
  batch.box('#54484a', at(len / 2, 2.1, 0.05), [len, 4.2, 0.1], rot);
  batch.box('#8f8886', at(len / 2, H + 0.15, 0.3), [len + 0.4, 0.3, 0.6], rot);
  batch.box('#5d6472', at(len / 2, H + 1.9, -D / 2), [len, 3.2, D - 1.8], rot);
  const bays = Math.max(1, Math.floor(len / 2.7));
  const step = len / bays;
  for (let f = 0; f < 4; f++) {
    const y0 = 4.7 + f * 3.2;
    if (f === 0 || f === 3) {
      batch.box('#8f8886', at(len / 2, y0 - 0.06, 0.35), [len, 0.12, 0.7], rot);
      batch.box('#3a3d45', at(len / 2, y0 + 0.5, 0.68), [len, 0.9, 0.03], rot);
    }
    for (let b = 0; b < bays; b++) {
      const s = (b + 0.5) * step;
      batch.box(rand() < 0.25 ? '#b9a878' : '#474c58', at(s, y0 + 1.15, 0.03), [1.05, 2.1, 0.08], rot);
      batch.box('#bdb6ae', at(s, y0 + 2.32, 0.08), [1.3, 0.14, 0.16], rot);
    }
  }
  for (let b = 0; b < bays; b++) {
    const s = (b + 0.5) * step;
    batch.box('#9a938f', at(s, H + 1.35, -0.75), [1.05, 1.7, 0.7], rot);
    batch.box('#3d424c', at(s, H + 1.35, -0.39), [0.7, 1.2, 0.04], rot);
    if (b % 3 === 1) batch.box(['#d8d0bc', '#8c3b33', '#5f6b62'][Math.floor(rand() * 3)], at(s, 3.3, 0.75), [2.3, 0.1, 1.5], rot);
    if (b % 4 === 2) {
      const c = at(s, H + 4.6, -D / 2 + (rand() - 0.5) * 3);
      batch.box('#85524a', c, [0.75, 2.4, 2.2], rot);
      for (let k = -1; k <= 1; k++) batch.rod('#9a5d4b', [c[0] + n[0] * k * 0.7, c[1] + 1.2, c[2] + n[1] * k * 0.7], [c[0] + n[0] * k * 0.7, c[1] + 1.75 + rand() * 0.3, c[2] + n[1] * k * 0.7], 0.13, 0.1, 6);
    }
  }
}

/* ------------------------------------------------------------------ build */

export function buildStreet(a: AtelierContext): void {
  const rand = seeded(1897);
  const roadway = a.group('boulevard-roadway');
  const rows = a.group('boulevard-rows');
  const batch = new Batch();
  const wood = new Batch();

  /* painted rows of the boulevard */
  const right = paintedRow(a, 'right-row', T.SKYLINE_RIGHT, T.EAVES_RIGHT, T.FOOT_RIGHT, L_RIGHT, '#8f8a94', 400, rows);
  paintedRow(a, 'left-row', T.SKYLINE_LEFT, T.EAVES_LEFT, T.FOOT_LEFT, L_LEFT, '#a59f98', 399, rows);
  const cafe = verandah(a, batch, rows);

  const roofPoint = onL(a, 0.800595, 0.030281, L_RIGHT + 3);

  /* trees */
  const leftDepth = planeTree(a, wood, T.LEFT_TREE, rand);
  for (const t of T.RIGHT_TREES) planeTree(a, wood, t, rand);
  a.relief({ name: 'far-tree-row', outline: T.FAR_ROW, depth: 92, thickness: 5, color: '#6a6772', shape: 'foliage', base: false });
  for (const A of [80, 97, 115]) {
    const [x, z] = street(17, A);
    wood.rod('#5f5a64', [x, STREET, z], [x, STREET + 8.5, z], 0.11, 0.06, 6);
  }
  const trees = wood.flush(a, 'plane-trees', a.scene);

  /* traffic and people, each at its own ground depth */
  for (const c of [...T.CARRIAGES, ...T.FIGURES]) {
    a.relief({ name: c.name, outline: c.outline, depth: stand(a, c.outline), thickness: c.thickness, color: c.color, shape: c.shape, base: false });
  }
  const coachDepth = stand(a, T.NEAR_COACH);
  const coach = a.relief({ name: 'near-coach', outline: T.NEAR_COACH, depth: coachDepth, thickness: 1.7, color: '#3a2f33', shape: 'rounded', base: false });
  runningGear(batch, a.fromGround(0.605, 0.985), S, '#b9953f', '#4b3a34');

  /* street furniture */
  const lampDepth = stand(a, T.LAMP);
  a.relief({ name: 'centre-lamp', outline: T.LAMP, depth: lampDepth, thickness: 0.3, color: '#5a4447', shape: 'rounded', relief: 0.5, base: false });
  const lampFoot = a.fromGround(0.49, 0.945);
  batch.lathe('#544448', [[0.42, 0], [0.4, 0.18], [0.22, 0.3]], [lampFoot.x, STREET, lampFoot.z], 10);
  const collar = a.pixel(0.4895, 0.705, lampDepth);
  batch.rod('#3a3336', [collar.x, collar.y, collar.z - 0.5], [collar.x, collar.y, collar.z + 0.5], 0.04, 0.04, 5);
  const cap = a.pixel(0.49, 0.522, lampDepth);
  batch.lathe('#4a4347', [[0.3, -0.05], [0.12, 0.12], [0.04, 0.2], [0.04, 0.34], [0.005, 0.42]], [cap.x, cap.y, cap.z], 6);

  const kioskDepth = stand(a, T.KIOSK);
  a.relief({ name: 'kiosk', outline: T.KIOSK, depth: kioskDepth, thickness: 1.7, color: '#5b4a44', shape: 'hard', relief: 0.5, base: false });
  const kioskEave = a.pixel(0.79, 0.648, kioskDepth);
  batch.torus('#3d4640', [kioskEave.x, kioskEave.y, kioskEave.z], 1.0, 0.07, [0, 1, 0]);
  const kioskTop = a.pixel(0.79, 0.6, kioskDepth);
  batch.lathe('#3d4640', [[0.1, 0], [0.04, 0.15], [0.07, 0.25], [0.005, 0.5]], [kioskTop.x, kioskTop.y, kioskTop.z], 6);

  const columnDepth = stand(a, T.LEFT_COLUMN);
  a.relief({ name: 'left-column', outline: T.LEFT_COLUMN, depth: columnDepth, thickness: 1.4, color: '#2f3a36', shape: 'rounded', relief: 0.5, base: false });
  const columnTop = a.pixel(0.095, 0.63, columnDepth);
  batch.lathe('#2f3a36', [[0.12, 0], [0.05, 0.12], [0.08, 0.22], [0.005, 0.45]], [columnTop.x, columnTop.y, columnTop.z], 6);

  a.relief({ name: 'awning-cream', outline: T.AWNING_CREAM, depth: -onL(a, 0.045, 0.57, -13.6).z, thickness: 0.7, color: '#cfc5a8', shape: 'hard', base: false });
  a.relief({ name: 'awning-red', outline: T.AWNING_RED, depth: -onL(a, 0.05, 0.485, -14.2).z, thickness: 0.6, color: '#8a5a50', shape: 'hard', base: false });

  /* the crossroads under the balcony, outside the frame */
  const corner = street(L_RIGHT + 0.3, 24);
  stoneRow(batch, corner, S, 22.5, [-N[0], -N[1]], 11, '#a39b95');
  stoneRow(batch, corner, [1, 0], 62, [0, 1], 12, '#a69e98');
  const cornerL = street(L_LEFT - 0.3, 24);
  stoneRow(batch, cornerL, S, 38, N, 13, '#aaa39b');
  stoneRow(batch, [cornerL[0] - 62, cornerL[1]], [1, 0], 62, [0, 1], 14, '#a8a19c');
  stoneRow(batch, [14.4, 0.3], [1, 0], 72, [0, -1], 15, '#b3aba0');
  stoneRow(batch, [-86.4, 0.5], [1, 0], 72, [0, -1], 16, '#ada69f');

  a.path('hotel-pavement', [[-70, -3.7], [-14, -3.7], [14, -3.8], [70, -3.8]], 4.8, '#aea8a8');
  a.path('corner-pavement-right', [[corner[0] - 6, corner[1] + 2.6], [corner[0] + 60, corner[1] + 2.6]], 4.6, '#aea8a8');
  a.path('corner-pavement-left', [[cornerL[0] - 60, cornerL[1] + 2.6], [cornerL[0] + 4, cornerL[1] + 2.6]], 4.6, '#aea8a8');
  for (const [x, z] of [[-7, -6.6], [13, -6.8], [31, -7.2], [-27, -6.8]]) lampPost(batch, x, z);
  cab(batch, 5.5, -11.5, [1, 0]);
  cab(batch, -15, -14.5, [-0.97, 0.24]);
  a.tree('corner-plane-1', 15.5, -6.9, 12.6, '#55505a', 'bare');
  a.tree('corner-plane-2', 23.5, -7.3, 11.6, '#5b5560', 'bare');
  a.tree('corner-plane-3', -9.2, -6.5, 12.2, '#58525c', 'bare');
  // glazed entrance canopy of the hotel, seen from above over the rail
  batch.box('#9fb0b8@0.5', [0.8, STREET + 4.05, -2.9], [5.2, 0.05, 3.2]);
  for (const x of [-1.8, -0.5, 0.8, 2.1, 3.4]) batch.rod('#3a3d45', [x, STREET + 4.12, -1.3], [x, STREET + 3.98, -4.5], 0.035, 0.035, 5);
  batch.rod('#3a3d45', [-1.8, STREET + 3.98, -4.5], [3.4, STREET + 3.98, -4.5], 0.05, 0.05, 5);
  for (const x of [-1.7, 3.3]) batch.rod('#3a3d45', [x, STREET, -4.4], [x, STREET + 3.98, -4.4], 0.06, 0.05, 6);

  batch.flush(a, 'street-details', roadway);

  /* measured anchors on the objects they name */
  a.mark('road-axis', roadway, a.fromGround(0.291667, 0.39291));
  a.mark('roof', right, roofPoint);
  a.mark('coach', coach, a.pixel(0.605357, 0.84712, coachDepth - 0.4));
  a.mark('tree', trees, a.pixel(T.TREE_FORK[0], T.TREE_FORK[1], leftDepth + T.TREE_FORK[2]));
  a.mark('awning', cafe, onL(a, 0.839286, 0.567947, L_VERANDAH));
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Batch, PaintMesh, lerpKnots, seeded, type Ring, type V3 } from './geo';
import { scenePaint, type ScenePaint } from './paint';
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
  paint: ScenePaint,
  name: string,
  skyline: Ring,
  eaves: Ring,
  foot: Ring,
  L: number,
  color: string,
  parent: THREE.Object3D,
): THREE.Mesh {
  const side = Math.sign(L);
  a.erase([...skyline, ...foot]);
  paint.wall([...skyline, ...foot]);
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
  return pm.mesh(name, paint.row(color), parent);
}

function verandah(a: AtelierContext, paint: ScenePaint, batch: Batch, parent: THREE.Object3D): THREE.Mesh {
  const cols = T.VERANDAH.map(([u, vf, vr]) => {
    const fascia = onL(a, u, vf, L_VERANDAH);
    const roof = onL(a, u, vr, L_RIGHT - 0.05);
    return { fascia, roof, foot: new THREE.Vector3(fascia.x, STREET, fascia.z), roofFoot: new THREE.Vector3(roof.x, STREET, roof.z) };
  });
  const outline: Ring = [
    ...T.VERANDAH.map(([u, , vr]) => [u, vr] as [number, number]),
    [0.8, 0.63], [0.84, 0.655], [0.92, 0.675], [1, 0.71],
  ];
  a.erase(outline);
  paint.wall(outline);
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
  paint.mask(T.ARCH_PAVILION);
  a.relief({ name: 'verandah-arch', outline: T.ARCH_PAVILION, depth: -arch.z, thickness: 1.3, color: '#4b4244', shape: 'hard', relief: 0.5, base: false });
  return pm.mesh('cafe-verandah', paint.row('#6f4a44'), parent);
}

/* ------------------------------------------------------------------ trees */

/**
 * A crown as five thin curved layers spread through its depth. Each layer shows only its own
 * share of the painted dabs (see paint.ts), so the crown is complete from the painter's eye
 * and open, with sky and stone between the dabs, from everywhere else.
 */
function crownLayers(a: AtelierContext, paint: ScenePaint, name: string, id: number, outline: Ring, depth: number, spread: number, parent: THREE.Object3D): void {
  paint.mask(outline, id);
  a.erase(outline, 2);
  let u0 = 1;
  let u1 = 0;
  let v0 = 1;
  let v1 = 0;
  for (const [u, v] of outline) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const K = 5;
  const G = 9;
  for (let k = 0; k < K; k++) {
    const dz = (k / (K - 1) - 0.5) * spread;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= G; j++) {
      for (let i = 0; i <= G; i++) {
        const s = i / G;
        const t = j / G;
        // domed toward its own side and gently waved, so no layer is a flat sheet
        const r2 = Math.min(1, (2 * s - 1) ** 2 + (2 * t - 1) ** 2);
        const wave = 0.45 * Math.sin(s * 7 + k * 1.9) * Math.cos(t * 6 + k * 2.3);
        const p = a.pixel(u0 + (u1 - u0) * s, v0 + (v1 - v0) * t, depth + dz * (0.35 + 0.65 * (1 - r2)) + wave);
        pos.push(p.x, p.y, p.z);
      }
    }
    for (let j = 0; j < G; j++) {
      for (let i = 0; i < G; i++) {
        const q = j * (G + 1) + i;
        idx.push(q, q + 1, q + G + 1, q + 1, q + G + 2, q + G + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, paint.crown(id, k, K));
    m.name = `${name}:crown-layer-${k + 1}`;
    parent.add(m);
  }
}

/** Trunk, traced limbs, and along every limb alternate side shoots with their own alternate twigs. */
function planeTree(a: AtelierContext, paint: ScenePaint, batch: Batch, t: T.TreeTrace, id: number, rand: () => number, parent: THREE.Object3D): number {
  const depth = -a.fromGround(t.foot[0], t.foot[1]).z;
  const at = (p: [number, number, number]) => a.pixel(p[0], p[1], depth + p[2]);
  const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];
  const up = new THREE.Vector3(0, 1, 0);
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
    let turn = rand() * 6.28;
    let flip = 1;
    for (let j = 0; j < n; j++) {
      const seg = pts[j + 1].clone().sub(pts[j]);
      const len = seg.length();
      const dir = seg.clone().divideScalar(len);
      const p1 = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
      const p2 = new THREE.Vector3().crossVectors(dir, p1);
      for (let d = 0.35 + rand() * 0.3; d < len; d += 0.62 + rand() * 0.25) {
        // side shoots leave the limb alternately, winding round it
        turn += 2.4;
        flip = -flip;
        const from = pts[j].clone().addScaledVector(dir, d);
        const out = p1.clone().multiplyScalar(Math.cos(turn)).addScaledVector(p2, Math.sin(turn));
        const sd = dir.clone().multiplyScalar(0.55).addScaledVector(out, 0.8).addScaledVector(up, 0.3).normalize();
        const sl = (0.9 + rand() * 0.9) * (ci === 1 ? 1.1 : 1);
        const tip = from.clone().addScaledVector(sd, sl);
        const col = TWIGS[Math.floor(rand() * TWIGS.length)];
        batch.rod(col, arr(from), arr(tip), 0.026, 0.01, 4);
        const side = new THREE.Vector3().crossVectors(sd, out).normalize();
        let alt = flip;
        for (let e = 0.25; e < sl; e += 0.24) {
          alt = -alt;
          const f2 = from.clone().addScaledVector(sd, e);
          const td = sd.clone().multiplyScalar(0.6).addScaledVector(side, 0.75 * alt).addScaledVector(up, 0.25).normalize();
          batch.rod(col, arr(f2), arr(f2.clone().addScaledVector(td, 0.28 + rand() * 0.3)), 0.011, 0.005, 3);
        }
      }
    }
  });
  // the painted trunk is replaced by the modelled one
  const trunk = t.chains[0].pts;
  const trunkRing: Ring = [...trunk.map(([u, v]) => [u - 0.007, v] as [number, number]), ...trunk.slice().reverse().map(([u, v]) => [u + 0.007, v] as [number, number])];
  a.erase(trunkRing, 3);
  paint.mask(trunkRing);
  crownLayers(a, paint, t.name, id, t.crown, depth, t.spread, parent);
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
 * Stone row of the crossroads the painting does not show, built the way the
 * painted rows are built up: arcaded shop floor with fascia and awnings, four
 * storeys of narrow windows set back in their reveals behind piers, pale sills
 * and lintels, window guards, two running balconies on brackets, a two-step
 * cornice, a sloped slate mansard with dormers, zinc top, party-wall stacks and
 * pots. p0 is the street corner of the façade, d runs along it, n points out
 * over the street.
 */
function stoneRow(batch: Batch, p0: [number, number], d: [number, number], len: number, n: [number, number], seed: number, stone = '#b2aaa1', inset = 0): void {
  const rand = seeded(seed);
  const rot = Math.atan2(-d[1], d[0]);
  const H = 17.4;
  const D = 11;
  const REVEAL = 0.32;
  const c0 = new THREE.Color(stone);
  const tone = (k: number) => `#${c0.clone().multiplyScalar(k).getHexString()}`;
  const shade = tone(0.78);
  const pale = tone(1.14);
  const SLATE = '#565d69';
  const IRON = '#33363d';
  const at = (s: number, h: number, off: number): V3 => [p0[0] + d[0] * s + n[0] * off, STREET + h, p0[1] + d[1] * s + n[1] * off];
  // the wall proper stands a reveal behind the face of the piers
  batch.box(shade, at((len + inset) / 2, H / 2, -REVEAL - (D - REVEAL) / 2), [len - inset, H, D - REVEAL], rot);
  const bays = Math.max(1, Math.round(len / 2.75));
  const step = len / bays;
  const W = 1.08;

  /* shop floor and entresol */
  for (let b = 0; b <= bays; b++) {
    const x0 = Math.max(0, b * step - 0.3);
    const x1 = Math.min(len, b * step + 0.3);
    batch.box(tone(0.9), at((x0 + x1) / 2, 2.0, -REVEAL / 2), [x1 - x0, 4.0, REVEAL], rot);
    batch.box(shade, at((x0 + x1) / 2, 0.3, 0.02), [x1 - x0 + 0.08, 0.6, 0.06], rot);
  }
  for (let b = 0; b < bays; b++) {
    const s = (b + 0.5) * step;
    batch.box('#2c2f36', at(s, 1.9, -REVEAL + 0.04), [step - 0.6, 2.7, 0.05], rot);
    batch.box('#4a3d3a', at(s, 0.28, -REVEAL + 0.1), [step - 0.6, 0.56, 0.12], rot);
    batch.box('#8d8174', at(s, 2.45, -REVEAL + 0.08), [step - 0.6, 0.05, 0.05], rot);
    batch.box('#8d8174', at(s, 1.9, -REVEAL + 0.08), [0.05, 2.7, 0.05], rot);
    if (rand() < 0.45) {
      const cloth = ['#c9c1aa', '#8a4a40', '#6a7368', '#b7ad97'][Math.floor(rand() * 4)];
      batch.wedge(cloth, at(s, 3.05, 0.75), [step - 0.5, 0.55, 1.5], rot, n[1] * d[0] - n[0] * d[1] > 0 ? 0 : 1.4, n[1] * d[0] - n[0] * d[1] > 0 ? 1.4 : 0);
    }
  }
  batch.box('#5b4c46', at(len / 2, 3.65, -0.1), [len, 0.7, REVEAL + 0.14], rot);
  batch.box(pale, at(len / 2, 4.12, 0.02), [len + 0.2, 0.2, REVEAL + 0.4], rot);

  /* four storeys of windows in their reveals */
  for (let f = 0; f < 4; f++) {
    const y0 = 4.22 + f * 3.2;
    const wh = f === 3 ? 1.85 : 2.25;
    const sill = y0 + 0.42;
    const head = sill + wh;
    batch.box(stone, at(len / 2, (y0 + sill) / 2, -REVEAL / 2), [len, sill - y0, REVEAL], rot);
    batch.box(stone, at(len / 2, (head + y0 + 3.2) / 2, -REVEAL / 2), [len, y0 + 3.2 - head, REVEAL], rot);
    for (let b = 0; b <= bays; b++) {
      const x0 = Math.max(0, b * step - (step - W) / 2);
      const x1 = Math.min(len, b * step + (step - W) / 2);
      batch.box(b % 2 ? stone : tone(0.97), at((x0 + x1) / 2, (sill + head) / 2, -REVEAL / 2), [x1 - x0, wh, REVEAL], rot);
    }
    for (let b = 0; b < bays; b++) {
      const s = (b + 0.5) * step;
      const lit = rand() < 0.1;
      batch.box(lit ? '#9a8a66' : rand() < 0.3 ? '#4a515c' : '#383e48', at(s, (sill + head) / 2, -REVEAL + 0.03), [W, wh, 0.04], rot);
      batch.box('#d6d0c6', at(s, (sill + head) / 2, -REVEAL + 0.07), [0.05, wh, 0.05], rot);
      batch.box('#d6d0c6', at(s, sill + wh * 0.72, -REVEAL + 0.07), [W, 0.045, 0.05], rot);
      if (rand() < 0.3) batch.box('#c8c2b4', at(s - W / 4, sill + wh * 0.5, -REVEAL + 0.1), [W / 2 - 0.05, wh * 0.9, 0.02], rot);
      batch.box(pale, at(s, sill - 0.035, 0.05), [W + 0.24, 0.07, 0.2], rot);
      batch.box(pale, at(s, head + 0.09, 0.03), [W + 0.3, 0.16, 0.1], rot);
      batch.box(pale, at(s, head + 0.2, 0.05), [0.2, 0.2, 0.12], rot);
      if (f === 1 || f === 2) {
        batch.box(IRON, at(s, sill + 0.55, -0.04), [W, 0.03, 0.03], rot);
        batch.box(IRON, at(s, sill + 0.08, -0.04), [W, 0.03, 0.03], rot);
        for (let k = 0; k < 7; k++) batch.box(IRON, at(s - W / 2 + 0.08 + k * ((W - 0.16) / 6), sill + 0.31, -0.04), [0.018, 0.47, 0.018], rot);
      }
    }
    if (f === 0 || f === 3) {
      batch.box(pale, at(len / 2, sill - 0.12, 0.38), [len, 0.11, 0.76], rot);
      batch.box(tone(0.86), at(len / 2, sill - 0.22, 0.2), [len, 0.1, 0.4], rot);
      batch.box(IRON, at(len / 2, sill + 0.86, 0.72), [len, 0.045, 0.045], rot);
      batch.box(IRON, at(len / 2, sill + 0.02, 0.72), [len, 0.03, 0.03], rot);
      for (let s = 0.1; s < len; s += 0.3) batch.box(IRON, at(s, sill + 0.44, 0.72), [0.02, 0.84, 0.02], rot);
      for (let b = 0; b <= bays; b++) {
        const s = Math.min(len - 0.12, Math.max(0.12, b * step));
        batch.wedge(tone(0.9), at(s, sill - 0.42, 0.26), [0.2, 0.36, 0.5], rot, 0, 0);
        batch.box(IRON, at(s, sill + 0.47, 0.72), [0.05, 0.92, 0.05], rot);
      }
    }
  }

  /* cornice, mansard, dormers, stacks */
  batch.box(stone, at(len / 2, H - 0.19, -REVEAL / 2), [len, 0.38, REVEAL], rot);
  batch.box(pale, at(len / 2, H + 0.06, 0.16), [len + 0.3, 0.16, REVEAL + 0.55], rot);
  batch.box(tone(1.06), at(len / 2, H + 0.22, 0.3), [len + 0.5, 0.16, REVEAL + 0.85], rot);
  for (let s = 0.2; s < len; s += 0.42) batch.box(pale, at(s, H - 0.08, 0.1), [0.16, 0.14, 0.2], rot);
  batch.wedge(SLATE, at(len / 2, H + 0.3 + 1.6, -D / 2), [len, 3.2, D - 0.5], rot, 1.5, 1.5);
  batch.wedge('#7b8189', at(len / 2, H + 3.5 + 0.25, -D / 2), [len, 0.5, D - 3.5], rot, 1.6, 1.6);
  for (let b = 0; b < bays; b++) {
    const s = (b + 0.5) * step;
    batch.box(tone(0.95), at(s, H + 1.3, -0.95), [1.05, 1.6, 1.3], rot);
    batch.box('#3a4049', at(s, H + 1.3, -0.29), [0.7, 1.15, 0.04], rot);
    batch.box('#d6d0c6', at(s, H + 1.3, -0.27), [0.04, 1.15, 0.03], rot);
    batch.wedge('#6a7079', at(s, H + 2.26, -0.95), [1.25, 0.32, 1.5], rot, 0, 0, 0.55);
  }
  const stacks = Math.max(2, Math.round(len / 11));
  for (let k = 0; k < stacks; k++) {
    const s = ((k + 0.5) * len) / stacks + (rand() - 0.5);
    const brick = ['#7d5148', '#6d4a47', '#85574a'][k % 3];
    batch.box(brick, at(s, H + 3.5 + 1.2, -D / 2), d[0] !== 0 && Math.abs(d[0]) > 0.5 ? [0.65, 2.6, D * 0.55] : [0.65, 2.6, D * 0.55], rot);
    batch.box('#8f8a86', at(s, H + 3.5 + 2.56, -D / 2), [0.8, 0.12, D * 0.55 + 0.15], rot);
    for (let q = -3; q <= 3; q++) {
      if (rand() < 0.2) continue;
      const c = at(s, H + 6.1, -D / 2 + q * 0.75);
      batch.rod(q % 2 ? '#9a5d4b' : '#6f6a6c', c, [c[0], c[1] + 0.55 + rand() * 0.5, c[2]], 0.13, 0.1, 6);
    }
  }
}

/** A pollarded boulevard plane grown limb by limb: leaning bole, forked scaffold, alternate shoots and twigs. */
function streetTree(batch: Batch, x: number, z: number, h: number, rand: () => number): void {
  const up = new THREE.Vector3(0, 1, 0);
  const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, level: number): void => {
    // every limb bends once, lifting toward the light
    const mid = from.clone().addScaledVector(dir, len * 0.5);
    const d2 = dir.clone().addScaledVector(up, 0.28).add(new THREE.Vector3(rand() - 0.5, 0, rand() - 0.5).multiplyScalar(0.3)).normalize();
    const tip = mid.clone().addScaledVector(d2, len * 0.5);
    const col = level < 2 ? BARK : TWIGS[Math.floor(rand() * TWIGS.length)];
    batch.rod(col, arr(from), arr(mid), r, r * 0.8, level < 2 ? 7 : 4);
    batch.rod(col, arr(mid), arr(tip), r * 0.8, r * 0.58, level < 2 ? 7 : 4);
    const p1 = new THREE.Vector3().crossVectors(d2, Math.abs(d2.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).normalize();
    const p2 = new THREE.Vector3().crossVectors(d2, p1);
    if (level >= 4) {
      let alt = 1;
      for (let e = 0.15; e < 1; e += 0.2) {
        alt = -alt;
        const f = mid.clone().lerp(tip, e);
        const td = d2.clone().multiplyScalar(0.6).addScaledVector(p1, 0.7 * alt).addScaledVector(up, 0.2).normalize();
        batch.rod(col, arr(f), arr(f.clone().addScaledVector(td, 0.25 + rand() * 0.3)), 0.009, 0.004, 3);
      }
      return;
    }
    const kids = level === 0 ? 4 : 2 + (rand() < 0.4 ? 1 : 0);
    let turn = rand() * 6.28;
    for (let k = 0; k < kids; k++) {
      turn += 2.4 + (rand() - 0.5) * 0.6;
      const out = p1.clone().multiplyScalar(Math.cos(turn)).addScaledVector(p2, Math.sin(turn));
      const open = level === 0 ? 0.55 : 0.75;
      const cd = d2.clone().addScaledVector(out, open + rand() * 0.25).normalize();
      const start = k === kids - 1 ? tip : mid.clone().lerp(tip, 0.35 + (0.65 * k) / kids);
      grow(start, cd, len * (0.62 + rand() * 0.16), r * 0.56, level + 1);
    }
  };
  const lean = new THREE.Vector3((rand() - 0.5) * 0.12, 1, (rand() - 0.5) * 0.12).normalize();
  batch.lathe(BARK, [[0.34, 0], [0.24, 0.3], [0.2, 0.8]], [x, STREET, z], 9);
  // iron tree grate
  batch.torus('#3b3a3d', [x, STREET + 0.02, z], 0.85, 0.035, [0, 1, 0]);
  grow(new THREE.Vector3(x, STREET, z), lean, h * 0.5, 0.19, 0);
}

/** Rounded corner pavilion that turns a block from one street into the next: drum, ringed balconies, tall windows, slate dome. */
function cornerRotunda(batch: Batch, x: number, z: number, facing: number, stone: string): void {
  const c0 = new THREE.Color(stone);
  const tone = (k: number) => `#${c0.clone().multiplyScalar(k).getHexString()}`;
  const R = 2.7;
  const H = 17.4;
  batch.lathe(stone, [[R + 0.06, 0], [R + 0.06, 4.0], [R + 0.3, 4.05], [R + 0.3, 4.22], [R, 4.26], [R, H - 0.3], [R + 0.25, H - 0.1], [R + 0.5, H + 0.1], [R + 0.5, H + 0.3], [R - 0.1, H + 0.34]], [x, STREET, z], 28);
  batch.lathe('#565d69', [[R - 0.1, H + 0.34], [R - 0.2, H + 1.6], [R - 0.7, H + 3.0], [R - 1.5, H + 4.0], [0.5, H + 4.5], [0.3, H + 4.6], [0.3, H + 5.0], [0.12, H + 5.2], [0.02, H + 6.1]], [x, STREET, z], 28);
  batch.torus('#7b8189', [x, STREET + H + 4.52, z], 0.5, 0.07, [0, 1, 0]);
  for (let f = 0; f < 4; f++) {
    const sill = 4.64 + f * 3.2;
    const wh = f === 3 ? 1.85 : 2.25;
    if (f === 0 || f === 3) {
      batch.lathe(tone(1.12), [[R, sill - 0.3], [R + 0.7, sill - 0.18], [R + 0.7, sill - 0.07], [R, sill - 0.07]], [x, STREET, z], 28);
      batch.torus('#33363d', [x, STREET + sill + 0.86, z], R + 0.64, 0.028, [0, 1, 0]);
      batch.torus('#33363d', [x, STREET + sill + 0.02, z], R + 0.64, 0.02, [0, 1, 0]);
      for (let k = 0; k < 64; k++) {
        const t = (k / 64) * Math.PI * 2;
        batch.box('#33363d', [x + Math.sin(t) * (R + 0.64), STREET + sill + 0.44, z + Math.cos(t) * (R + 0.64)], [0.02, 0.84, 0.02]);
      }
    } else batch.torus(tone(1.1), [x, STREET + sill - 0.3, z], R, 0.06, [0, 1, 0]);
    for (let k = -2; k <= 2; k++) {
      const t = facing + k * 0.62;
      const o: [number, number] = [Math.sin(t), Math.cos(t)];
      const put = (col: string, h: number, r: number, size: V3) => batch.box(col, [x + o[0] * r, STREET + h, z + o[1] * r], size, t);
      put('#383e48', sill + wh / 2, R + 0.0, [1.0, wh, 0.1]);
      put('#d6d0c6', sill + wh / 2, R + 0.05, [0.05, wh, 0.05]);
      put(tone(1.14), sill - 0.04, R + 0.1, [1.2, 0.08, 0.2]);
      put(tone(1.14), sill + wh + 0.1, R + 0.08, [1.26, 0.18, 0.16]);
      for (const e of [-0.56, 0.56]) batch.box(tone(0.92), [x + o[0] * (R + 0.04) + o[1] * e, STREET + sill + wh / 2, z + o[1] * (R + 0.04) - o[0] * e], [0.12, wh, 0.2], t);
    }
  }
  // corner café front under the drum
  for (let k = -2; k <= 2; k++) {
    const t = facing + k * 0.62;
    batch.box('#2c2f36', [x + Math.sin(t) * (R + 0.14), STREET + 1.9, z + Math.cos(t) * (R + 0.14)], [1.15, 2.7, 0.12], t);
    batch.box('#4a3d3a', [x + Math.sin(t) * (R + 0.18), STREET + 0.28, z + Math.cos(t) * (R + 0.18)], [1.15, 0.56, 0.14], t);
  }
  batch.lathe('#5b4c46', [[R + 0.1, 3.3], [R + 0.16, 3.3], [R + 0.16, 4.0], [R + 0.1, 4.0]], [x, STREET, z], 28);
}

/** Kerb stone laid along a line of street coordinates. */
function kerb(batch: Batch, from: [number, number], to: [number, number]): void {
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  batch.box('#9f9997', [(from[0] + to[0]) / 2, STREET + 0.07, (from[1] + to[1]) / 2], [len, 0.14, 0.3], Math.atan2(-dz, dx));
}

/* ------------------------------------------------------------------ build */

export function buildStreet(a: AtelierContext): void {
  const rand = seeded(1897);
  const roadway = a.group('boulevard-roadway');
  const rows = a.group('boulevard-rows');
  const batch = new Batch();
  const wood = new Batch();
  const paint = scenePaint(a);

  /* painted rows of the boulevard */
  const right = paintedRow(a, paint, 'right-row', T.SKYLINE_RIGHT, T.EAVES_RIGHT, T.FOOT_RIGHT, L_RIGHT, '#8f8a94', rows);
  paintedRow(a, paint, 'left-row', T.SKYLINE_LEFT, T.EAVES_LEFT, T.FOOT_LEFT, L_LEFT, '#a59f98', rows);
  const cafe = verandah(a, paint, batch, rows);

  const roofPoint = onL(a, 0.800595, 0.030281, L_RIGHT + 3);

  /* trees: crowns enter the mask far to near, so the nearer crown owns any overlap */
  const crowns = a.group('plane-crowns');
  crownLayers(a, paint, 'far-tree-row', 6, T.FAR_ROW, 92, 9, crowns);
  for (const A of [80, 97, 115]) {
    const [x, z] = street(17, A);
    wood.rod('#5f5a64', [x, STREET, z], [x, STREET + 8.5, z], 0.11, 0.06, 6);
  }
  T.RIGHT_TREES.map((t, i) => [t, i] as const)
    .reverse()
    .forEach(([t, i]) => planeTree(a, paint, wood, t, 2 + i, rand, crowns));
  const leftDepth = planeTree(a, paint, wood, T.LEFT_TREE, 1, rand, crowns);
  const trees = wood.flush(a, 'plane-trees', a.scene);

  /* traffic and people, each at its own ground depth */
  for (const c of [...T.CARRIAGES, ...T.FIGURES]) {
    paint.mask(c.outline);
    a.relief({ name: c.name, outline: c.outline, depth: stand(a, c.outline), thickness: c.thickness, color: c.color, shape: c.shape, base: false });
  }
  const coachDepth = stand(a, T.NEAR_COACH);
  const coach = a.relief({ name: 'near-coach', outline: T.NEAR_COACH, depth: coachDepth, thickness: 1.7, color: '#3a2f33', shape: 'rounded', base: false });
  runningGear(batch, a.fromGround(0.605, 0.985), S, '#b9953f', '#4b3a34');

  /* street furniture */
  for (const o of [T.NEAR_COACH, T.LAMP, T.KIOSK, T.LEFT_COLUMN, T.AWNING_CREAM, T.AWNING_RED]) paint.mask(o);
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
  // each modelled block runs up the boulevard until it meets its painted row at the frame edge
  const along = (p: THREE.Vector3) => p.x * S[0] + p.z * S[1];
  const meetR = along(onL(a, 1, 0.3, L_RIGHT)) + 4;
  const meetL = along(onL(a, 0, 0.3, L_LEFT)) + 4;
  stoneRow(batch, street(L_RIGHT + 1, 24), S, meetR - 24, [-N[0], -N[1]], 11, '#a39b95');
  stoneRow(batch, corner, [1, 0], 62, [0, 1], 12, '#a69e98');
  const cornerL = street(L_LEFT - 0.3, 24);
  stoneRow(batch, street(L_LEFT - 1, 24), S, meetL - 24, N, 13, '#aaa39b', 2.4);
  stoneRow(batch, [cornerL[0] - 62, cornerL[1]], [1, 0], 59.7, [0, 1], 14, '#a8a19c');
  cornerRotunda(batch, cornerL[0] - 1.5, cornerL[1] - 1.7, 0.7, '#aea69e');
  stoneRow(batch, [14.4, 0.3], [1, 0], 72, [0, -1], 15, '#b3aba0');
  stoneRow(batch, [-86.4, 0.5], [1, 0], 72, [0, -1], 16, '#ada69f');

  a.path('hotel-pavement', [[-70, -3.7], [-14, -3.7], [14, -3.8], [70, -3.8]], 4.8, '#aea8a8');
  a.path('corner-pavement-right', [[corner[0] - 6, corner[1] + 2.6], [corner[0] + 60, corner[1] + 2.6]], 4.6, '#aea8a8');
  a.path('corner-pavement-left', [[cornerL[0] - 60, cornerL[1] + 2.6], [cornerL[0] + 4, cornerL[1] + 2.6]], 4.6, '#aea8a8');
  for (const [x, z] of [[-7, -6.6], [13, -6.8], [31, -7.2], [-27, -6.8]]) lampPost(batch, x, z);
  cab(batch, 5.5, -11.5, [1, 0]);
  cab(batch, -15, -14.5, [-0.97, 0.24]);
  const planes = new Batch();
  for (const [x, z, h] of [[...street(18.5, 9), 12.6], [15.5, -6.9, 12.4], [23.5, -7.3, 11.6], [-9.2, -6.5, 12.2], [34, -7.4, 11.8], [-22, -6.8, 12]] as [number, number, number][]) streetTree(planes, x, z, h, rand);
  planes.flush(a, 'pavement-planes', a.scene);
  // glazed entrance canopy of the hotel, seen from above over the rail
  batch.box('#9fb0b8@0.5', [0.8, STREET + 4.05, -2.9], [5.2, 0.05, 3.2]);
  for (const x of [-1.8, -0.5, 0.8, 2.1, 3.4]) batch.rod('#3a3d45', [x, STREET + 4.12, -1.3], [x, STREET + 3.98, -4.5], 0.035, 0.035, 5);
  batch.rod('#3a3d45', [-1.8, STREET + 3.98, -4.5], [3.4, STREET + 3.98, -4.5], 0.05, 0.05, 5);
  for (const x of [-1.7, 3.3]) batch.rod('#3a3d45', [x, STREET, -4.4], [x, STREET + 3.98, -4.4], 0.06, 0.05, 6);

  /* the boulevard continued toward the hotel, under and beside the frame */
  kerb(batch, street(14.8, -2), street(14.8, 21.5));
  kerb(batch, street(-4.4, -4), street(-4.4, 24.5));
  a.path('right-pavement-near', [street(24.3, 1), street(24.3, 21)], 18.6, '#b3acaa');
  a.path('left-pavement-near', [street(-10, 1), street(-10, 24)], 10.8, '#b1aaa8');
  // refuge with its lamp, in line with the painted centre lamp
  const refuge = street(4.9, 5.5);
  batch.lathe('#a39c9a', [[1.5, 0], [1.45, 0.14], [0, 0.16]], [refuge[0], STREET, refuge[1]], 18);
  lampPost(batch, refuge[0], refuge[1], 7.2);
  for (const [L, A] of [[16.2, 3], [16.2, 13]] as [number, number][]) {
    const [x, z] = street(L, A);
    lampPost(batch, x, z);
  }
  // Morris column and benches on the wide right pavement
  const mc = street(21, 8.5);
  batch.lathe('#39453f', [[0.62, 0], [0.62, 0.3], [0.55, 0.36], [0.55, 3.0], [0.72, 3.08], [0.72, 3.2], [0.5, 3.35], [0.2, 3.75], [0.06, 3.9], [0.06, 4.15], [0.005, 4.3]], [mc[0], STREET, mc[1]], 14);
  batch.lathe('#b9a98a', [[0.56, 0.5], [0.56, 2.9]], [mc[0], STREET, mc[1]], 14);
  for (const A of [4, 15]) {
    const [x, z] = street(18.2, A);
    const rot = Math.atan2(-S[1], S[0]);
    batch.box('#4f5a50', [x, STREET + 0.45, z], [1.9, 0.06, 0.42], rot);
    batch.box('#4f5a50', [x + N[0] * 0.2, STREET + 0.75, z + N[1] * 0.2], [1.9, 0.34, 0.05], rot);
    for (const e of [-0.8, 0.8]) batch.box('#2f3236', [x + S[0] * e, STREET + 0.22, z + S[1] * e], [0.06, 0.44, 0.4], rot);
  }
  const up1 = street(13, 11);
  cab(batch, up1[0], up1[1], S);

  batch.flush(a, 'street-details', roadway);
  paint.finish();

  /* measured anchors on the objects they name */
  a.mark('road-axis', roadway, a.fromGround(0.291667, 0.39291));
  a.mark('roof', right, roofPoint);
  a.mark('coach', coach, a.pixel(0.605357, 0.84712, coachDepth - 0.4));
  a.mark('tree', trees, a.pixel(T.TREE_FORK[0], T.TREE_FORK[1], leftDepth + T.TREE_FORK[2]));
  a.mark('awning', cafe, onL(a, 0.839286, 0.567947, L_VERANDAH));
}

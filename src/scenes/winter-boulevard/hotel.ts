import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Batch, seeded, type V3 } from './geo';
import { STREET } from './street';

/**
 * The painter's hotel, none of which is in the picture: a fourth-floor iron
 * balcony over a projecting stone storey, a round corner lookout, the salon
 * behind the open French doors and a timber stair down to a landing window.
 * Balcony floor is y = 0; the painter stands at the origin.
 */

export const LOOKOUT: [number, number] = [9.2, -0.9];
/** Stair landing below the salon floor. */
export const LANDING = -1.53;
export const STAIR_TOP = 5;
export const STAIR_FOOT = 2.3;

const STONE = '#cbbfa9';
const STONE_SHADE = '#b1a58f';
const TRIM = '#ddd5c4';
const IRON = '#2e3137';
const WET = '#8d8a8e';
const SHUTTER = '#c4c9c4';
const LOUVRE = '#aab0ad';
const GLASS = '#3f4a58';
const FRAME = '#e6dfd2';
const TIMBER = '#6a4a32';
const TIMBER_DARK = '#4a3526';
const PAPER = '#66727c';
const PLASTER = '#857a6c';
const GILT = '#a8874a';
const MARBLE = '#c9c4bb';

const WALL_Z = 0.9; // centre of the 0.3 m façade wall (outer face 0.75, inner 1.05)
const CEIL = 3.05;

function facadeWall(b: Batch, x0: number, x1: number, y0: number, y1: number, color = STONE): void {
  b.box(color, [(x0 + x1) / 2, (y0 + y1) / 2, WALL_Z], [x1 - x0, y1 - y0, 0.3]);
}

/** Wrought-iron rail along a polyline (x, z): rails, balusters, ring frieze, scroll circles, ball standards. */
function ironRail(b: Batch, pts: [number, number][], y0: number): void {
  let run = 0;
  let nextBar = 0;
  let bars = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const dx = (bx - ax) / len;
    const dz = (bz - az) / len;
    const normal: V3 = [-dz, 0, dx];
    b.rod(IRON, [ax, y0 + 0.985, az], [bx, y0 + 0.985, bz], 0.028, 0.028, 6);
    b.rod(IRON, [ax, y0 + 0.82, az], [bx, y0 + 0.82, bz], 0.012, 0.012, 4);
    b.rod(IRON, [ax, y0 + 0.11, az], [bx, y0 + 0.11, bz], 0.018, 0.018, 4);
    while (nextBar <= run + len) {
      const t = nextBar - run;
      const x = ax + dx * t;
      const z = az + dz * t;
      if (bars % 12 === 0) {
        b.box(IRON, [x, y0 + 0.5, z], [0.045, 1, 0.045], Math.atan2(-dz, dx));
        b.ball(IRON, [x, y0 + 1.06, z], 0.055);
        b.lathe(IRON, [[0.06, 0], [0.035, 0.04], [0.03, 0.08]], [x, y0, z], 6);
      } else {
        b.rod(IRON, [x, y0 + 0.11, z], [x, y0 + 0.82, z], 0.009, 0.009, 4);
      }
      if (bars % 2 === 1) b.torus(IRON, [x + dx * 0.065, y0 + 0.9, z + dz * 0.065], 0.062, 0.008, normal);
      if (bars % 4 === 2) b.torus(IRON, [x + dx * 0.065, y0 + 0.47, z + dz * 0.065], 0.15, 0.009, normal);
      bars++;
      nextBar += 0.13;
    }
    run += len;
  }
}

function shutter(b: Batch, x: number, y0: number, h: number): void {
  b.box(SHUTTER, [x, y0 + h / 2, 0.725], [0.5, h, 0.04]);
  const n = Math.floor((h - 0.2) / 0.16);
  for (let i = 0; i < n; i++) b.box(LOUVRE, [x, y0 + 0.14 + i * 0.16, 0.7], [0.4, 0.035, 0.03]);
  b.box(LOUVRE, [x, y0 + h / 2, 0.7], [0.035, h - 0.1, 0.034]);
}

/** Closed French window seen from the balcony. */
function frenchWindow(b: Batch, xc: number): void {
  b.box(GLASS, [xc, 1.3, 0.87], [1.4, 2.6, 0.04]);
  for (const dx of [-0.67, 0, 0.67]) b.box(FRAME, [xc + dx, 1.3, 0.84], [0.07, 2.6, 0.05]);
  for (const y of [0.06, 0.9, 1.72, 2.55]) b.box(FRAME, [xc, y, 0.84], [1.4, y === 0.06 ? 0.14 : 0.05, 0.05]);
  b.ball('#b79a5a', [xc + 0.06, 1.1, 0.8], 0.025);
  shutter(b, xc - 0.98, 0.05, 2.5);
  shutter(b, xc + 0.98, 0.05, 2.5);
}

/** Glazed door leaf standing open into the room along +z, hinged at (x, 1.05). */
function doorLeaf(b: Batch, x: number, z0: number, w: number, y0: number, h: number): void {
  for (const z of [z0 + 0.035, z0 + w - 0.035]) b.box(FRAME, [x, y0 + h / 2, z], [0.045, h, 0.07]);
  for (const t of [0.03, 0.36, 0.68, 0.975]) b.box(FRAME, [x, y0 + h * t, z0 + w / 2], [0.045, t < 0.1 ? 0.16 : 0.05, w]);
  b.box('#a9bcc6@0.28', [x, y0 + h / 2, z0 + w / 2], [0.01, h - 0.1, w - 0.1]);
}

function pottedShrub(a: AtelierContext, b: Batch, x: number, z: number, rand: () => number, s = 1): void {
  b.lathe('#9a5a44', [[0.13 * s, 0], [0.2 * s, 0.34 * s], [0.225 * s, 0.36 * s], [0.2 * s, 0.39 * s]], [x, 0.015, z], 10);
  b.lathe('#3c2f28', [[0.001, 0.33 * s], [0.19 * s, 0.33 * s]], [x, 0.015, z], 10);
  for (let i = 0; i < 7; i++) {
    const lean = new THREE.Vector3((rand() - 0.5) * 0.7, 1, (rand() - 0.5) * 0.7).normalize();
    const h = (0.7 + rand() * 0.6) * s;
    const top: V3 = [x + lean.x * h, 0.35 * s + lean.y * h, z + lean.z * h];
    b.rod('#4a3a30', [x + lean.x * 0.05, 0.35 * s, z + lean.z * 0.05], top, 0.014, 0.006, 4);
    for (let k = 0; k < 14; k++) {
      const t = 0.25 + 0.75 * rand();
      const c: V3 = [x + lean.x * h * t + (rand() - 0.5) * 0.14, 0.35 * s + lean.y * h * t, z + lean.z * h * t + (rand() - 0.5) * 0.14];
      b.ball(['#4f5a3e', '#5f6244', '#7a4c40', '#46523a'][Math.floor(rand() * 4)], c, [0.045, 0.016, 0.028], rand() * 3);
    }
  }
  a.block(x, z, 0.2 * s);
}

function bistroChair(b: Batch, x: number, z: number, face: number): void {
  const fx = Math.sin(face);
  const fz = Math.cos(face);
  b.lathe('#3b3f45', [[0.001, 0], [0.19, 0], [0.19, 0.025], [0.001, 0.025]], [x, 0.46, z], 12);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.rod('#3b3f45', [x + sx * 0.13, 0.47, z + sz * 0.13], [x + sx * 0.17, 0.015, z + sz * 0.17], 0.012, 0.012, 4);
  b.torus('#3b3f45', [x - fx * 0.17, 0.48, z - fz * 0.17], 0.17, 0.012, [fx, 0, fz], Math.PI);
  b.torus('#3b3f45', [x - fx * 0.17, 0.5, z - fz * 0.17], 0.09, 0.008, [fx, 0, fz]);
}

export function buildHotel(a: AtelierContext): void {
  const rand = seeded(60174);
  const b = new Batch();
  const baseH = -0.22 - STREET;

  /* ---- lower storeys: the stone block the balcony stands on, and the corner turret ---- */
  b.box(STONE_SHADE, [5.775, STREET + baseH / 2, -0.125], [16.45, baseH, 2.35]);
  b.box(STONE_SHADE, [-8.225, (STREET - 1.75) / 2, -0.125], [11.55, -1.75 - STREET, 2.35]);
  b.box(TRIM, [5.775, -0.3, -1.38], [16.6, 0.16, 0.3]);
  b.box(TRIM, [-8.225, -1.83, -1.38], [11.7, 0.16, 0.3]);
  for (const h of [4.4, 7.7]) b.box(TRIM, [0, STREET + h, -1.34], [28.2, 0.18, 0.12]);
  b.box('#4c4446', [0, STREET + 1.9, -1.33], [28, 3.8, 0.08]);
  for (let x = -12.6; x <= 12.7; x += 2.8) {
    if (Math.abs(x - LOOKOUT[0]) < 2.6) continue;
    b.box(GLASS, [x, STREET + 5.9, -1.32], [1.1, 2, 0.06]);
    if (x > -2) b.box(GLASS, [x, STREET + 9.1, -1.32], [1.1, 1.9, 0.06]);
  }
  b.lathe(STONE_SHADE, [[2.45, 0], [2.45, baseH]], [LOOKOUT[0], STREET, LOOKOUT[1]], 30);
  for (const h of [4.4, 7.7, baseH - 0.1]) b.torus(TRIM, [LOOKOUT[0], STREET + h, LOOKOUT[1]], 2.47, 0.09, [0, 1, 0]);
  b.lathe(WET, [[0.001, -0.22], [2.3, -0.22], [2.3, 0.015], [0.001, 0.015]], [LOOKOUT[0], 0, LOOKOUT[1]], 30);

  /* ---- balcony floor and wrought-iron rail ---- */
  b.box(WET, [2.575, -0.1025, -0.025], [10.05, 0.235, 1.55]);
  for (let x = -2.2; x < 7.5; x += 0.62) b.box('#7f7c81', [x, 0.0165, -0.025], [0.012, 0.003, 1.55]);
  const rail: [number, number][] = [[-2.4, 0.72], [-2.4, -0.72], [7.06, -0.72]];
  for (let t = -94.8; t <= 140.2; t += 5.875) {
    const r = (t * Math.PI) / 180;
    rail.push([LOOKOUT[0] + 2.15 * Math.sin(r), LOOKOUT[1] - 2.15 * Math.cos(r)]);
  }
  ironRail(b, rail, 0.015);

  /* ---- façade of the balcony storey ---- */
  for (const [x0, x1] of [[-2.45, -0.8], [0.8, 2.7], [4.1, 5.6], [7, 8.5], [9.9, 14]]) {
    facadeWall(b, x0, x1, -0.22, CEIL);
    for (const y of [0.45, 0.9, 1.35, 1.8, 2.25]) b.box(STONE_SHADE, [(x0 + x1) / 2, y, 0.745], [x1 - x0, 0.02, 0.012]);
  }
  for (const [x0, x1] of [[-0.8, 0.8], [2.7, 4.1], [5.6, 7], [8.5, 9.9]]) {
    facadeWall(b, x0, x1, 2.6, CEIL);
    b.box(TRIM, [(x0 + x1) / 2, 2.68, 0.72], [x1 - x0 + 0.3, 0.16, 0.1]);
  }
  facadeWall(b, -14, -3.95, -1.75, CEIL);
  facadeWall(b, -3.05, -2.45, -1.75, CEIL);
  facadeWall(b, -3.95, -3.05, -1.75, -0.75);
  facadeWall(b, -3.95, -3.05, 1.15, CEIL);
  b.box(STONE, [0, -0.1, WALL_Z], [1.6, 0.23, 0.3]);
  for (const xc of [3.4, 6.3, 9.2]) frenchWindow(b, xc);
  shutter(b, -1.08, 0.05, 2.5);
  shutter(b, 1.08, 0.05, 2.5);

  // upper storeys, the next balcony overhead, cornice and mansard
  facadeWall(b, -14, 14, CEIL, 9);
  b.box(TRIM, [0, 3, 0.7], [28, 0.14, 0.12]);
  b.box(TRIM, [4.4, 3.39, 0.1], [13.7, 0.18, 1.3]);
  for (let x = -2.2; x <= 11.2; x += 1.6) b.box(STONE_SHADE, [x, 3.16, 0.5], [0.18, 0.3, 0.5]);
  b.rod(IRON, [-2.45, 4.38, -0.5], [11.25, 4.38, -0.5], 0.025, 0.025, 5);
  for (let x = -2.45; x <= 11.26; x += 0.274) b.rod(IRON, [x, 3.48, -0.5], [x, 4.38, -0.5], 0.01, 0.01, 4);
  for (const x of [-9, -6, -3.5, 0, 3.4, 6.3, 9.2, 12]) {
    b.box(GLASS, [x, 4.85, 0.74], [1.2, 2.3, 0.05]);
    b.box(SHUTTER, [x - 0.85, 4.85, 0.73], [0.45, 2.3, 0.04]);
    b.box(SHUTTER, [x + 0.85, 4.85, 0.73], [0.45, 2.3, 0.04]);
    b.box(GLASS, [x, 7.6, 0.74], [1.1, 1.7, 0.05]);
  }
  b.box(TRIM, [0, 9.1, 0.55], [28.8, 0.25, 0.75]);
  b.box('#5d6472', [0, 10.75, 6.7], [28.2, 3.2, 11.4]);
  for (const x of [-14.2, 14.2]) b.box(STONE_SHADE, [x, (STREET + 9) / 2, 6.5], [0.4, 9 - STREET, 11.6]);
  b.box(STONE_SHADE, [0, (STREET + 9) / 2, 12.2], [28.8, 9 - STREET, 0.4]);
  for (const x of [-10, -3, 5, 11.5]) {
    b.box('#85524a', [x, 13.2, 5], [0.8, 1.8, 2.2]);
    for (const dz of [-0.7, 0, 0.7]) b.rod('#9a5d4b', [x, 14.1, 5 + dz], [x, 14.7, 5 + dz], 0.13, 0.1, 6);
  }

  /* ---- plants and the lookout's café table ---- */
  pottedShrub(a, b, -2.05, 0.3, rand, 1.1);
  pottedShrub(a, b, 1.42, 0.5, rand);
  pottedShrub(a, b, 4.85, 0.5, rand, 0.9);
  b.lathe('#3b3f45', [[0.22, 0], [0.04, 0.05], [0.025, 0.68], [0.06, 0.7]], [10.2, 0.015, -0.2], 10);
  b.lathe('#d6d2c8', [[0.001, 0.7], [0.32, 0.7], [0.32, 0.73], [0.001, 0.73]], [10.2, 0.015, -0.2], 16);
  b.lathe('#e9e4da', [[0.03, 0], [0.045, 0.02], [0.04, 0.07]], [10.12, 0.745, -0.25], 8);
  bistroChair(b, 10.55, -1.0, -2.2);
  bistroChair(b, 9.7, 0.28, Math.PI);
  a.block(10.2, -0.2, 0.32);
  a.block(10.55, -1.0, 0.2);
  a.block(9.7, 0.28, 0.2);

  /* ---- open French doors into the salon ---- */
  doorLeaf(b, -0.83, 1.05, 0.8, 0.02, 2.55);
  doorLeaf(b, 0.83, 1.05, 0.8, 0.02, 2.55);
  a.rectBlock(-0.88, 1.05, -0.78, 1.85);
  a.rectBlock(0.78, 1.05, 0.88, 1.85);

  /* ---- salon ---- */
  b.box('#5e4330', [0.05, -0.085, 3.725], [5.1, 0.2, 5.35]);
  for (let x = -2.4; x < 2.6; x += 0.17) b.box('#4a3324', [x, 0.0165, 3.725], [0.012, 0.003, 5.35]);
  b.box(PAPER, [-0.725, 0.65, 6.475], [6.95, 4.8, 0.15]);
  b.box(PAPER, [2.675, 1.4, 3.75], [0.15, 3.3, 5.7]);
  b.box('#bdb5a6', [-0.725, CEIL + 0.075, 3.75], [6.95, 0.15, 5.7]);
  for (const [x0, x1] of [[-2.5, -0.8], [0.8, 2.6]]) {
    b.box(PAPER, [(x0 + x1) / 2, CEIL / 2, 1.065], [x1 - x0, CEIL, 0.03]);
    b.box(TIMBER_DARK, [(x0 + x1) / 2, 0.47, 1.09], [x1 - x0, 0.9, 0.02]);
  }
  b.box(PAPER, [0, 2.83, 1.065], [1.6, 0.45, 0.03]);
  b.box(TIMBER_DARK, [0.05, 0.47, 6.385], [5.1, 0.9, 0.03]);
  b.box(TIMBER_DARK, [2.585, 0.47, 3.725], [0.03, 0.9, 5.35]);
  b.box('#d6cfc0', [0.05, CEIL - 0.06, 6.36], [5.1, 0.12, 0.08]);
  b.box('#d6cfc0', [2.56, CEIL - 0.06, 3.725], [0.08, 0.12, 5.35]);
  // rug
  b.box('#6f2f2c', [0.35, 0.021, 3.9], [3, 0.012, 2.7]);
  b.box('#8f5540', [0.35, 0.028, 3.9], [2.5, 0.006, 2.2]);
  b.box('#3f4a5a', [0.35, 0.032, 3.9], [1.3, 0.004, 1]);
  for (const s of [-1, 1]) b.box('#c9a25a', [0.35, 0.0285, 3.9 + s * 1.2], [2.7, 0.004, 0.05]);
  // marble mantel, fire, gilt mirror
  for (const s of [-1, 1]) b.box(MARBLE, [0.4 + s * 0.6, 0.56, 6.25], [0.18, 1.1, 0.3]);
  b.box(MARBLE, [0.4, 0.98, 6.27], [1.38, 0.26, 0.26]);
  b.box('#dad5cc', [0.4, 1.15, 6.2], [1.62, 0.08, 0.44]);
  b.box('#1d1a1a', [0.4, 0.44, 6.37], [1.04, 0.86, 0.05]);
  b.box('#3a3634', [0.4, 0.03, 6.05], [1.5, 0.03, 0.6]);
  b.box('#e8622a!', [0.4, 0.12, 6.27], [0.42, 0.07, 0.12]);
  for (let x = -2.3; x < 2.6; x += 0.34) b.box('#5d6973', [x, 1.98, 6.397], [0.05, 2.1, 0.008]);
  b.rod('#2a1c16', [0.1, 0.2, 6.22], [0.7, 0.24, 6.3], 0.05, 0.045, 6);
  b.rod('#2a1c16', [0.15, 0.27, 6.3], [0.66, 0.2, 6.2], 0.045, 0.04, 6);
  b.box('#8ea0a6', [0.4, 2.02, 6.385], [1.1, 1.4, 0.03]);
  for (const s of [-1, 1]) {
    b.box(GILT, [0.4 + s * 0.59, 2.02, 6.37], [0.09, 1.56, 0.06]);
    b.box(GILT, [0.4, 2.02 + s * 0.74, 6.37], [1.27, 0.09, 0.06]);
    b.lathe('#b79a5a', [[0.05, 0], [0.015, 0.04], [0.012, 0.24], [0.03, 0.26]], [0.4 + s * 0.6, 1.19, 6.2], 8);
    b.rod('#e9e2d0', [0.4 + s * 0.6, 1.45, 6.2], [0.4 + s * 0.6, 1.62, 6.2], 0.011, 0.011, 5);
  }
  b.box('#2b2b30', [0.4, 1.33, 6.22], [0.2, 0.28, 0.12]);
  b.lathe('#e9e4d6', [[0.001, 0], [0.07, 0], [0.07, 0.01], [0.001, 0.01]], [0.4, 1.36, 6.155], 12);
  a.rectBlock(-0.5, 5.95, 1.3, 6.4);
  // picture on the right wall
  b.box(GILT, [2.585, 1.7, 3.4], [0.04, 0.8, 1]);
  b.box('#3f4a44', [2.56, 1.7, 3.4], [0.02, 0.66, 0.86]);
  // round table with cloth, vase of winter branches, bentwood chair
  b.lathe('#c8baa0', [[0.02, 0.76], [0.5, 0.75], [0.52, 0.7], [0.56, 0.25], [0.6, 0.1]], [-1.55, 0.015, 2.1], 18);
  b.lathe('#dfe5ec', [[0.05, 0], [0.09, 0.05], [0.1, 0.14], [0.05, 0.24], [0.06, 0.28]], [-1.55, 0.775, 2.1], 10);
  b.torus('#4a6a9a', [-1.55, 0.9, 2.1], 0.1, 0.012, [0, 1, 0]);
  for (let i = 0; i < 9; i++) {
    const d = new THREE.Vector3((rand() - 0.5) * 0.9, 1, (rand() - 0.5) * 0.9).normalize();
    const h = 0.45 + rand() * 0.4;
    b.rod('#5a4a40', [-1.55, 1.03, 2.1], [-1.55 + d.x * h, 1.03 + d.y * h, 2.1 + d.z * h], 0.008, 0.004, 4);
    for (let k = 0; k < 4; k++) {
      const t = 0.4 + 0.6 * rand();
      b.ball(rand() < 0.5 ? '#e8cfc9' : '#d9a9a4', [-1.55 + d.x * h * t + (rand() - 0.5) * 0.06, 1.03 + d.y * h * t, 2.1 + d.z * h * t + (rand() - 0.5) * 0.06], 0.028);
    }
  }
  a.block(-1.55, 2.1, 0.55);
  b.lathe('#6b4a2e', [[0.001, 0], [0.2, 0], [0.2, 0.03], [0.001, 0.03]], [-1.75, 0.46, 3.05], 12);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.rod('#4a3220', [-1.75 + sx * 0.14, 0.47, 3.05 + sz * 0.14], [-1.75 + sx * 0.18, 0.015, 3.05 + sz * 0.18], 0.014, 0.012, 5);
  b.torus('#4a3220', [-1.75, 0.48, 3.23], 0.19, 0.014, [0, 0, 1], Math.PI);
  b.torus('#4a3220', [-1.75, 0.5, 3.23], 0.11, 0.01, [0, 0, 1], Math.PI);
  a.block(-1.75, 3.05, 0.24);
  // armchair by the fire
  b.box('#6e2f2c', [1.95, 0.3, 5.25], [0.72, 0.3, 0.72]);
  b.box('#6e2f2c', [2.26, 0.68, 5.25], [0.16, 0.8, 0.72]);
  for (const s of [-1, 1]) b.box('#5d2826', [1.95, 0.5, 5.25 + s * 0.36], [0.72, 0.28, 0.12]);
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.rod('#33221a', [1.95 + sx * 0.3, 0.16, 5.25 + sz * 0.3], [1.95 + sx * 0.32, 0.015, 5.25 + sz * 0.32], 0.025, 0.018, 5);
  a.block(1.95, 5.25, 0.42);

  /* ---- stair hall: gallery balustrade, flight of nine, landing and its window ---- */
  b.box(PLASTER, [-2.725, (CEIL - 1.75) / 2, 1.725], [0.45, CEIL + 1.75, 1.35]);
  b.box(TIMBER_DARK, [-2.725, (0.015 - 1.75) / 2, 3.7], [0.45, 1.765, 2.6]);
  b.box(TIMBER, [-2.725, 0.03, 3.7], [0.5, 0.04, 2.6]);
  for (let i = 0; i < 4; i++) b.box('#5a4130', [-2.955, -0.75 + (i % 2) * 0.1, 2.75 + i * 0.62], [0.015, 0.75, 0.46]);
  b.box(PLASTER, [-4.125, 0.65, 3.8], [0.15, 4.8, 5.5]);
  b.box(TIMBER, [-3.275, -0.085, 5.7], [1.55, 0.2, 1.4]);
  b.box(TIMBER, [-3.5, LANDING - 0.085, 1.675], [1.1, 0.2, 1.25]);
  const risers = 9;
  const going = (STAIR_TOP - STAIR_FOOT) / risers;
  const rise = -LANDING / risers;
  for (let k = 1; k <= risers; k++) {
    const top = -rise * (k - 1) + 0.015;
    const zc = STAIR_TOP - going * (k - 0.5);
    b.box(k % 2 ? TIMBER : '#73523a', [-3.5, top - 0.02, zc], [1.1, 0.04, going + 0.03]);
    b.box('#55392a', [-3.5, top - 0.12, zc - going / 2 + 0.012], [1.1, 0.2, 0.024]);
    b.box('#55392a', [-3.5, top - 0.14, zc], [1.1, 0.2, going]);
  }
  for (const z of [2.47, 4.95]) {
    b.box(TIMBER_DARK, [-2.72, 0.58, z], [0.1, 1.1, 0.1]);
    b.lathe(TIMBER_DARK, [[0.07, 0], [0.045, 0.03], [0.075, 0.1], [0.05, 0.17], [0.001, 0.19]], [-2.72, 1.13, z], 10);
  }
  for (let z = 2.62; z < 4.86; z += 0.15) {
    b.lathe(TIMBER, [[0.022, 0], [0.03, 0.05], [0.018, 0.12], [0.036, 0.3], [0.02, 0.5], [0.03, 0.68], [0.018, 0.83], [0.022, 0.91]], [-2.72, 0.05, z], 7);
  }
  b.box(TIMBER_DARK, [-2.72, 0.985, 3.71], [0.075, 0.055, 2.5]);
  b.rod(TIMBER_DARK, [-4.0, 0.95, STAIR_TOP + 0.2], [-4.0, LANDING + 0.95, STAIR_FOOT - 0.1], 0.028, 0.028, 6);
  for (const t of [0.1, 0.5, 0.9]) {
    const z = STAIR_TOP + 0.2 + (STAIR_FOOT - 0.3 - STAIR_TOP) * t;
    const y = 0.95 + LANDING * t;
    b.rod(IRON, [-4.05, y - 0.06, z], [-4.0, y, z], 0.01, 0.01, 4);
  }
  // sconce on the stair wall
  b.box(GILT, [-4.03, 1.25, 3.6], [0.04, 0.2, 0.1]);
  b.lathe('#f3d9a0!', [[0.04, 0], [0.07, 0.1], [0.05, 0.18]], [-3.96, 1.3, 3.6], 8);
  // landing casement, open inward
  for (const x of [-3.93, -3.07]) b.box(FRAME, [x, 0.2, WALL_Z], [0.05, 1.9, 0.3]);
  b.box(FRAME, [-3.5, 1.13, WALL_Z], [0.9, 0.05, 0.3]);
  b.box(TRIM, [-3.5, -0.78, 0.82], [1.1, 0.07, 0.5]);
  doorLeaf(b, -3.9, 1.05, 0.44, -0.72, 1.82);
  doorLeaf(b, -3.1, 1.05, 0.44, -0.72, 1.82);
  b.rod(IRON, [-3.95, -0.38, 0.74], [-3.05, -0.38, 0.74], 0.016, 0.016, 5);
  for (let x = -3.86; x < -3.08; x += 0.13) b.rod(IRON, [x, -0.74, 0.74], [x, -0.38, 0.74], 0.008, 0.008, 4);
  shutter(b, -4.22, -0.75, 1.9);
  shutter(b, -2.78, -0.75, 1.9);

  const hotel = b.flush(a, 'hotel', a.scene);

  const fire = new THREE.PointLight('#ff9a55', 5, 5.5, 2);
  fire.position.set(0.4, 0.45, 5.85);
  const sconce = new THREE.PointLight('#ffd9a0', 4, 6, 2);
  sconce.position.set(-3.7, 1.35, 3.6);
  hotel.add(fire, sconce);
}

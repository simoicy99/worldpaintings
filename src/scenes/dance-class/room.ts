import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BOARDS, CEIL, Painted, SKY, WALL, type Patch } from './paint';
import { CX, CZ, LOW, MID, ROOM, STAIR, THETA, TOP, toWorld } from './plan';

type V3 = [number, number, number];

const WOOD = '#6a5637';
const WOOD_DARK = '#4a3a22';
const BRASS = '#8f7034';
const CASE = '#2b1b10';
const PINE = '#c4a574';
const SHADOW = '#262b22';

/** windows in the right-hand wall: [t0, t1] */
export const WINDOWS: Array<[number, number]> = [
  [5.6, 7.0],
  [8.3, 9.7],
  [11.0, 12.4],
];
const SILL = 0.85;
const HEAD = 3.2;
const REVEAL = 0.24;

/** Group whose local axes are the room's: x = s, y up, z = t. */
export function roomGroup(a: AtelierContext): THREE.Group {
  const g = a.group('hall');
  g.position.set(CX, 0, CZ);
  g.rotation.y = -THETA;
  g.updateMatrixWorld(true);
  return g;
}

export function buildShell(a: AtelierContext, room: THREE.Group): void {
  const { W, L, H } = ROOM;
  const p = new Painted();
  const smooth = (x: number) => x * x * (3 - 2 * x);

  // green wall with the mirror: lightest toward the far corner, as painted
  p.quad([0, 0, 0], [0, 0, L], [0, H, 0], WALL, (q) => {
    const k = 1.08 - 0.22 * smooth(Math.min(1, Math.max(0, (q.z - 2.5) / 6))) + 0.1 * smooth(Math.min(1, Math.max(0, (q.z - 7.5) / 3))) - 0.12 * smooth(Math.min(1, Math.max(0, (q.z - 11) / 4.6)));
    return [k, k, k];
  });
  // tribune wall: the cooler, deeper green of the painted end wall
  p.quad([W, 0, 0], [-W, 0, 0], [0, H, 0], WALL, [0.68, 0.78, 0.82]);
  // entrance wall
  p.quad([0, 0, L], [W, 0, 0], [0, H, 0], WALL, 0.93);

  // window wall, built around three real openings with reveals
  const dim: [number, number, number] = [0.8, 0.84, 0.86];
  let t = 0;
  for (const [t0, t1] of WINDOWS) {
    p.quad([W, 0, t], [0, 0, t0 - t], [0, H, 0], WALL, dim);
    p.quad([W, 0, t0], [0, 0, t1 - t0], [0, SILL, 0], WALL, dim);
    p.quad([W, HEAD, t0], [0, 0, t1 - t0], [0, H - HEAD, 0], WALL, dim);
    const lit: [number, number, number] = [1.25, 1.27, 1.22];
    p.quad([W, SILL, t0], [REVEAL, 0, 0], [0, HEAD - SILL, 0], WALL, lit);
    p.quad([W, SILL, t1], [REVEAL, 0, 0], [0, HEAD - SILL, 0], WALL, 0.9);
    p.quad([W, SILL, t0], [REVEAL, 0, 0], [0, 0, t1 - t0], CEIL, 1.5);
    p.quad([W, HEAD, t0], [REVEAL, 0, 0], [0, 0, t1 - t0], WALL, 0.85);
    // daylight: the bright Paris roofs Degas painted in the mirror
    const pane: Patch = { ...SKY, w: t1 - t0, h: HEAD - SILL };
    p.quad([W + REVEAL, SILL, t0], [0, 0, t1 - t0], [0, HEAD - SILL, 0], pane, [1.5, 1.55, 1.6]);
    t = t1;
  }
  p.quad([W, 0, t], [0, 0, L - t], [0, H, 0], WALL, dim);

  // ceiling, slightly darker toward the entrance
  p.quad([0, H, 0], [W, 0, 0], [0, 0, L], CEIL, (q) => {
    const k = 0.9 - 0.1 * smooth(Math.min(1, q.z / L));
    return [k, k, k];
  });

  // cornice in two steps on all four walls
  const cor = (min: V3, max: V3, k: number) => p.box(min, max, CEIL, k, k, k * 0.86);
  for (const [d, y0, k] of [
    [0.11, H - 0.27, 1.6],
    [0.23, H - 0.11, 1.3],
  ] as Array<[number, number, number]>) {
    const y1 = y0 === H - 0.27 ? H - 0.11 : H - 0.002;
    cor([0, y0, 0], [d, y1, L], k);
    cor([W - d, y0, 0], [W, y1, L], k * 0.9);
    cor([d, y0, 0], [W - d, y1, d], k * 0.92);
    cor([d, y0, L - d], [W - d, y1, L], k * 0.95);
  }

  // skirting and the pale dado rail seen left of the pianist
  p.box([0, 0, 0], [0.025, 0.14, L], WALL, 0.7, 0.7);
  p.box([0, 0.98, 0], [0.035, 1.03, L], WALL, 1.32, 1.24, 0.8);
  p.box([0, 0, L - 0.025], [W, 0.14, L], WALL, 0.66, 0.66);
  p.box([0, 0.98, L - 0.035], [W, 1.03, L], WALL, 1.25, 1.18, 0.8);
  p.box([W - 0.025, 0, 0], [W, 0.14, L], WALL, 0.6, 0.6);
  // pine cap moulding on the skirting of the mirror wall, from the tribune to the entrance
  a.box('skirting:cap', [0.03, 0.15, (LOW.t + L) / 2], [0.02, 0.02, L - LOW.t], PINE, room);

  p.mesh(a, 'hall:shell', room, false);

  // window joinery: sash bars against the light
  for (const [t0, t1] of WINDOWS) {
    const s = ROOM.W + REVEAL - 0.03;
    const mid = (t0 + t1) / 2;
    const bar = '#3d4638';
    a.box('window:mullion', [s, (SILL + HEAD) / 2, mid], [0.05, HEAD - SILL, 0.06], bar, room);
    a.box('window:jamb', [s, (SILL + HEAD) / 2, t0 + 0.03], [0.06, HEAD - SILL, 0.06], bar, room);
    a.box('window:jamb', [s, (SILL + HEAD) / 2, t1 - 0.03], [0.06, HEAD - SILL, 0.06], bar, room);
    for (const y of [SILL + 0.03, SILL + 0.82, SILL + 1.58, HEAD - 0.03]) {
      a.box('window:rail', [s, y, mid], [0.05, 0.045, t1 - t0], bar, room);
    }
    a.box('window:sill', [ROOM.W - 0.02, SILL - 0.025, mid], [0.12, 0.05, t1 - t0 + 0.12], '#7d8672', room);
    // frame shadow: a dark band down each jamb inside the reveal, where the light falls off
    for (const [t, off] of [
      [t0, 0.006],
      [t1, -0.006],
    ] as Array<[number, number]>) {
      a.box('window:reveal-shadow', [W + 0.03, (SILL + HEAD) / 2, t + off], [0.06, HEAD - SILL, 0.012], SHADOW, room);
    }
  }
}

/** Stepped tribune along the far wall and the stair up its window end. */
export function buildTribune(a: AtelierContext, room: THREE.Group): void {
  const p = new Painted();
  const riser = 0.66;
  const end = STAIR.s0;
  p.box([0, 0, 0], [end, TOP.y + 0.02, TOP.t], BOARDS, 0.98, riser);
  p.box([0, 0, TOP.t], [end, MID.y + 0.02, MID.t], BOARDS, 0.94, riser);
  p.box([0, 0, MID.t], [end, LOW.y + 0.02, LOW.t], BOARDS, 0.96, riser);
  // nosings: a darker lip on each step edge
  for (const st of [TOP, MID, LOW]) p.box([0, st.y - 0.02, st.t], [end, st.y + 0.025, st.t + 0.03], BOARDS, 0.8, 0.5, 0.45);
  // bullnose lips projecting from each step edge, centred on the tread so they sit on the step
  for (const st of [TOP, MID, LOW]) a.limb('tribune:nosing', [0.012, st.y + 0.012, st.t + 0.002], [end - 0.012, st.y + 0.012, st.t + 0.002], 0.012, 0.012, WOOD, room);

  const run = (STAIR.foot - TOP.t) / STAIR.risers;
  const rise = TOP.y / STAIR.risers;
  for (let i = 0; i < STAIR.risers; i++) {
    const y = (i + 1) * rise + 0.015;
    p.box([end, 0, STAIR.foot - (i + 1) * run], [ROOM.W, y, STAIR.foot - i * run], BOARDS, 0.97 - 0.02 * (i % 2), 0.62);
    p.box([end, y - 0.03, STAIR.foot - i * run], [ROOM.W, y + 0.004, STAIR.foot - i * run + 0.025], BOARDS, 0.8, 0.5, 0.45);
  }
  p.box([end, 0, 0], [ROOM.W, TOP.y + 0.02, TOP.t], BOARDS, 0.98, riser);
  p.mesh(a, 'tribune', room, true);

  // balustrade on the open side of the stair: newels, turned balusters, sloped handrail
  const s = end + 0.07;
  const rail = 0.92;
  a.box('stair:newel', [s, 0.6, STAIR.foot + 0.06], [0.11, 1.2, 0.11], WOOD_DARK, room);
  a.ellipsoid('stair:newel-cap', [s, 1.24, STAIR.foot + 0.06], [0.075, 0.06, 0.075], WOOD, room);
  a.box('stair:newel', [s, TOP.y + 0.6, TOP.t + 0.04], [0.11, 1.2, 0.11], WOOD_DARK, room);
  a.ellipsoid('stair:newel-cap', [s, TOP.y + 1.24, TOP.t + 0.04], [0.075, 0.06, 0.075], WOOD, room);
  a.limb('stair:handrail', [s, rail + 0.12, STAIR.foot + 0.06], [s, TOP.y + rail + 0.12, TOP.t + 0.04], 0.035, 0.035, WOOD, room);
  for (let i = 0; i < STAIR.risers; i++) {
    for (const f of [0.3, 0.8]) {
      const t = STAIR.foot - (i + f) * run;
      const y0 = (i + 1) * rise;
      const y1 = TOP.y * ((STAIR.foot - t) / (STAIR.foot - TOP.t)) + rail + 0.1;
      a.limb('stair:baluster', [s, y0, t], [s, y1, t], 0.019, 0.014, WOOD_DARK, room);
    }
  }
  // wall string and a second rail on the window wall
  a.limb('stair:wall-rail', [ROOM.W - 0.09, rail, STAIR.foot], [ROOM.W - 0.09, TOP.y + rail, TOP.t], 0.024, 0.024, WOOD, room);
  for (const f of [0.08, 0.5, 0.92]) {
    const t = STAIR.foot - f * (STAIR.foot - TOP.t);
    const y = f * TOP.y + rail;
    a.limb('stair:rail-bracket', [ROOM.W, y - 0.06, t], [ROOM.W - 0.09, y, t], 0.012, 0.012, BRASS, room);
  }
}

/** Furniture and fittings outside the painted view (and the piano, which starts inside it). */
export function buildFittings(a: AtelierContext, room: THREE.Group): void {
  const { W, L, H } = ROOM;
  const blockRoom = (s: number, t: number, r: number) => {
    const [x, z] = toWorld(s, t);
    a.block(x, z, r);
  };

  /* ----- piano against the green wall; the seated pupil is painted on top of it ----- */
  const piano = new THREE.Group();
  piano.name = 'piano';
  room.add(piano);
  a.box('piano:plinth', [0.37, 0.06, 9.3], [0.7, 0.12, 1.44], '#22150c', piano);
  a.box('piano:case', [0.36, 0.5, 9.3], [0.64, 0.78, 1.4], CASE, piano);
  a.box('piano:lid', [0.365, 0.885, 9.3], [0.69, 0.035, 1.46], '#24160d', piano);
  a.box('piano:fall', [0.69, 0.63, 9.3], [0.03, 0.2, 1.24], '#34210f', piano);
  a.box('piano:rail', [0.7, 0.5, 9.3], [0.035, 0.035, 1.4], '#3b2612', piano);
  for (const t of [8.66, 9.94]) {
    a.box('piano:cheek', [0.7, 0.45, t], [0.05, 0.9, 0.07], '#33200f', piano);
    a.limb('piano:leg', [0.72, 0.0, t], [0.72, 0.44, t], 0.04, 0.03, '#2a1a0e', piano);
  }
  for (const t of [8.95, 9.3, 9.65]) a.box('piano:panel', [0.685, 0.27, t], [0.012, 0.3, 0.27], '#3a2411', piano);
  a.ellipsoid('piano:candle-cup', [0.6, 0.93, 9.9], [0.035, 0.012, 0.035], BRASS, piano);
  a.limb('piano:candle', [0.6, 0.93, 9.9], [0.6, 1.08, 9.9], 0.011, 0.01, '#d9d1b4', piano);
  for (const t of [8.8, 9.3, 9.8]) blockRoom(0.36, t, 0.36);
  // brass piano hinges: knuckles under the lid's front edge, each on a butt plate on the fall board
  for (const t of [8.8, 9.3, 9.8]) {
    a.limb('piano:hinge', [0.712, 0.87, t - 0.06], [0.712, 0.87, t + 0.06], 0.008, 0.008, BRASS, piano);
    a.box('piano:hinge-plate', [0.708, 0.85, t], [0.008, 0.05, 0.05], BRASS, piano);
  }

  /* ----- wall barre along the windows ----- */
  const barre = new THREE.Group();
  barre.name = 'barre';
  room.add(barre);
  const bs = W - 0.2;
  a.limb('barre:rail', [bs, 1.06, 5.25], [bs, 1.06, 13.3], 0.024, 0.024, WOOD, barre);
  a.limb('barre:low-rail', [bs, 0.82, 5.25], [bs, 0.82, 13.3], 0.02, 0.02, WOOD, barre);
  for (let t = 5.35; t < 13.4; t += 1.32) {
    a.limb('barre:bracket', [W, 0.98, t], [bs, 1.06, t], 0.013, 0.013, BRASS, barre);
    a.limb('barre:bracket', [W, 0.74, t], [bs, 0.82, t], 0.013, 0.013, BRASS, barre);
    a.limb('barre:stay', [bs, 0.82, t], [bs, 1.06, t], 0.011, 0.011, BRASS, barre);
    // brass backplate screwed to the wall behind each bracket pair
    a.box('barre:plate', [W - 0.008, 0.9, t], [0.016, 0.36, 0.05], BRASS, barre);
  }
  // a towel thrown over the rail
  a.box('barre:towel', [bs, 0.9, 10.35], [0.07, 0.36, 0.3], '#bdb8a2', barre);
  a.box('barre:towel-fold', [bs + 0.005, 1.09, 10.35], [0.1, 0.03, 0.31], '#cbc6b0', barre);

  /* ----- practice bench on the green wall behind the painter, with towel and fan ----- */
  const bench = new THREE.Group();
  bench.name = 'bench';
  room.add(bench);
  a.box('bench:seat', [0.28, 0.45, 12.7], [0.4, 0.045, 2.3], WOOD, bench);
  a.box('bench:apron', [0.46, 0.39, 12.7], [0.025, 0.08, 2.2], WOOD_DARK, bench);
  for (const t of [11.7, 12.7, 13.7]) {
    a.box('bench:leg', [0.44, 0.215, t], [0.05, 0.43, 0.06], WOOD_DARK, bench);
    a.box('bench:leg', [0.1, 0.215, t], [0.05, 0.43, 0.06], WOOD_DARK, bench);
    a.box('bench:stretcher', [0.27, 0.14, t], [0.34, 0.04, 0.04], WOOD_DARK, bench);
  }
  a.ellipsoid('bench:towel', [0.3, 0.5, 12.05], [0.17, 0.045, 0.24], '#c9c2ad', bench);
  a.box('bench:towel-drop', [0.485, 0.33, 12.05], [0.02, 0.3, 0.3], '#beb7a1', bench);
  const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.012, 20, 1, false, 0, Math.PI * 0.8), a.material('#d9cfa9'));
  fan.name = 'bench:fan';
  fan.position.set(0.3, 0.482, 13.15);
  fan.rotation.y = 0.6;
  fan.castShadow = true;
  bench.add(fan);
  for (let k = 0; k < 6; k++) {
    const ang = 0.6 + 0.2 + (k / 5) * Math.PI * 0.68;
    a.limb('bench:fan-rib', [0.3, 0.492, 13.15], [0.3 + Math.sin(ang) * 0.185, 0.492, 13.15 + Math.cos(ang) * 0.185], 0.005, 0.004, '#7a3a26', bench);
  }
  for (let t = 11.8; t <= 13.7; t += 0.45) blockRoom(0.26, t, 0.2);

  // two framed prints above the bench, their paper cut from the painted poster
  const prints = new Painted();
  const paper: Patch = { u0: 0.252, v0: 0.216, u1: 0.298, v1: 0.3, w: 0.42, h: 0.62 };
  for (const [t0, y0, w, h] of [
    [12.0, 1.55, 0.42, 0.62],
    [12.95, 1.62, 0.6, 0.46],
  ] as Array<[number, number, number, number]>) {
    prints.quad([0.03, y0, t0 + w], [0, 0, -w], [0, h, 0], { ...paper, w, h }, 1.05);
    const fr = '#6b4d22';
    a.box('print:frame', [0.03, y0 - 0.025, t0 + w / 2], [0.04, 0.05, w + 0.1], fr, bench);
    a.box('print:frame', [0.03, y0 + h + 0.025, t0 + w / 2], [0.04, 0.05, w + 0.1], fr, bench);
    a.box('print:frame', [0.03, y0 + h / 2, t0 - 0.025], [0.04, h, 0.05], fr, bench);
    a.box('print:frame', [0.03, y0 + h / 2, t0 + w + 0.025], [0.04, h, 0.05], fr, bench);
  }
  prints.mesh(a, 'prints', bench);

  /* ----- entrance: double panelled door, architrave, a bench beside it ----- */
  const door = new THREE.Group();
  door.name = 'entrance';
  room.add(door);
  const d0 = 3.0;
  const d1 = 4.4;
  const dh = 2.5;
  const leaf = '#566751';
  const inset = '#495a46';
  a.box('door:architrave', [d0 - 0.07, dh / 2, L - 0.03], [0.14, dh, 0.07], '#6d7d66', door);
  a.box('door:architrave', [d1 + 0.07, dh / 2, L - 0.03], [0.14, dh, 0.07], '#6d7d66', door);
  a.box('door:head', [(d0 + d1) / 2, dh + 0.08, L - 0.035], [d1 - d0 + 0.36, 0.16, 0.08], '#6d7d66', door);
  a.box('door:cap', [(d0 + d1) / 2, dh + 0.18, L - 0.05], [d1 - d0 + 0.46, 0.05, 0.12], '#7a8a72', door);
  for (const [c, hand] of [
    [d0 + 0.35, 1],
    [d1 - 0.35, -1],
  ] as Array<[number, number]>) {
    a.box('door:leaf', [c, dh / 2, L - 0.02], [0.69, dh, 0.045], leaf, door);
    for (const [y, h] of [
      [0.42, 0.56],
      [1.28, 0.92],
      [2.12, 0.5],
    ] as Array<[number, number]>) {
      a.box('door:panel', [c, y, L - 0.047], [0.5, h, 0.012], inset, door);
      a.box('door:panel-field', [c, y, L - 0.056], [0.4, h - 0.1, 0.012], leaf, door);
    }
    a.ellipsoid('door:knob', [c + hand * 0.27, 1.02, L - 0.09], [0.03, 0.03, 0.035], BRASS, door);
  }
  a.box('door:meeting-stile', [(d0 + d1) / 2, dh / 2, L - 0.05], [0.035, dh, 0.02], inset, door);

  const eb = new THREE.Group();
  eb.name = 'entrance-bench';
  room.add(eb);
  a.box('bench:seat', [5.9, 0.45, L - 0.3], [1.9, 0.045, 0.4], WOOD, eb);
  for (const s of [5.05, 5.9, 6.75]) {
    a.box('bench:leg', [s, 0.215, L - 0.14], [0.06, 0.43, 0.05], WOOD_DARK, eb);
    a.box('bench:leg', [s, 0.215, L - 0.46], [0.06, 0.43, 0.05], WOOD_DARK, eb);
  }
  a.box('bench:apron', [5.9, 0.39, L - 0.49], [1.8, 0.08, 0.025], WOOD_DARK, eb);
  a.ellipsoid('bench:shoes', [6.6, 0.5, L - 0.3], [0.1, 0.035, 0.06], '#c98f7c', eb);
  a.ellipsoid('bench:shoes', [6.72, 0.5, L - 0.24], [0.1, 0.035, 0.06], '#c98f7c', eb);
  for (let s = 5.1; s <= 6.8; s += 0.42) blockRoom(s, L - 0.3, 0.2);

  // short barre on the entrance wall, left of the door
  a.limb('barre:entrance', [0.5, 1.06, L - 0.2], [2.5, 1.06, L - 0.2], 0.024, 0.024, WOOD, eb);
  for (const s of [0.6, 1.5, 2.4]) a.limb('barre:bracket', [s, 0.98, L], [s, 1.06, L - 0.2], 0.013, 0.013, BRASS, eb);
  a.box('barre:towel', [1.9, 0.92, L - 0.2], [0.26, 0.32, 0.06], '#c2bca6', eb);

  /* ----- gas pendants ----- */
  for (const [s, t] of [
    [3.7, 13.0],
    [3.9, 4.9],
  ] as Array<[number, number]>) {
    const lamp = new THREE.Group();
    lamp.name = 'gas-pendant';
    room.add(lamp);
    a.ellipsoid('lamp:rose', [s, H - 0.03, t], [0.16, 0.035, 0.16], '#8a8a6c', lamp);
    a.limb('lamp:rod', [s, H, t], [s, 2.95, t], 0.014, 0.014, BRASS, lamp);
    a.ellipsoid('lamp:boss', [s, 2.93, t], [0.06, 0.07, 0.06], BRASS, lamp);
    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2 + 0.4;
      const x = s + Math.cos(ang) * 0.36;
      const z = t + Math.sin(ang) * 0.36;
      a.limb('lamp:arm', [s, 2.92, t], [x, 2.86, z], 0.011, 0.009, BRASS, lamp);
      a.limb('lamp:burner', [x, 2.86, z], [x, 2.95, z], 0.012, 0.016, BRASS, lamp);
      const globe = a.ellipsoid('lamp:globe', [x, 3.04, z], [0.085, 0.095, 0.085], '#e6dfc2', lamp);
      const gm = a.material('#e6dfc2');
      gm.emissive = new THREE.Color('#b9ad84');
      gm.emissiveIntensity = 0.55;
      globe.material = gm;
      globe.castShadow = false;
    }
  }
}

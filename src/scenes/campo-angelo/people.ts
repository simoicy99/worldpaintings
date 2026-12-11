import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { colX, floorAt, rowD, rowY } from './cam';
import { paintOf } from './front';
import { Mason, type P3 } from './mason';
import * as T from './traces';

type V3 = [number, number, number];
const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

interface WellSpec {
  key: string;
  trace: T.Ring;
  /** picture columns of the rim, row of its front edge, row where the drum meets its plinth in front */
  uL: number;
  uR: number;
  vRim: number;
  vFoot: number;
  /** plinth steps, outermost first: [extra radius, height] */
  steps: [number, number][];
  anchor: [string, number, number];
  pole?: boolean;
}

/** A Venetian well-head: stepped plinth, carved round drum, moulded rim, dark shaft and a leaning timber cover. */
function well(a: AtelierContext, m: Mason, o: WellSpec): [number, number, number] {
  const STONE = '#a59c80';
  const baseH = o.steps.reduce((s, [, h]) => s + h, 0);
  const dF = rowD(o.vFoot, baseH);
  const r = (colX(o.uR, dF) - colX(o.uL, dF)) / 2;
  const dC = dF + r;
  const cx = colX((o.uL + o.uR) / 2, dC);
  const cz = -dC;
  const yLip = rowY(o.vRim, dF);
  let y = 0;
  for (const [extra, h] of o.steps) {
    m.drum(o.key, [cx, y, cz], r + extra, r + extra, h, 28, '#9a927a');
    y += h;
  }
  m.drum(o.key, [cx, y, cz], r + 0.1, r + 0.02, 0.2, 24, STONE);
  m.drum(o.key, [cx, y + 0.2, cz], r * 0.97, r * 0.97, yLip - y - 0.36, 24, STONE);
  m.drum(o.key, [cx, yLip - 0.16, cz], r * 0.97, r + 0.1, 0.06, 24, STONE);
  m.drum(o.key, [cx, yLip - 0.1, cz], r + 0.1, r + 0.1, 0.1, 24, STONE);
  m.drum(o.key, [cx, yLip, cz], r * 0.76, r * 0.76, 0.012, 20, '#1d1a15');
  // eight carved panels, each with a raised frame and a boss
  const hp = yLip - y - 0.5;
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 + Math.PI / 8;
    const sx = Math.sin(ang);
    const sz = Math.cos(ang);
    const at = (rad: number, yy: number): P3 => [cx + sx * rad, yy, cz + sz * rad];
    const yc = y + 0.25 + hp / 2;
    m.box(o.key, at(r * 0.97, yc + hp * 0.42), [0.62, 0.06, 0.08], STONE, ang);
    m.box(o.key, at(r * 0.97, yc - hp * 0.42), [0.62, 0.06, 0.08], STONE, ang);
    for (const s of [-1, 1]) m.box(o.key, [cx + sx * r * 0.97 + sz * 0.3 * s, yc, cz + sz * r * 0.97 - sx * 0.3 * s], [0.06, hp * 0.84, 0.08], STONE, ang);
    m.ball(o.key, at(r * 0.97, yc), [0.14, 0.14, 0.14], '#b3aa8c');
  }
  // boarded cover tipped up against the rim, with its two battens
  const lid = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.55, 0.3, 0.75)).setPosition(cx - r * 0.2, yLip + r * 0.5, cz - r * 0.25);
  m.geo(o.key, new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.07, 18), lid, '#3b3327');
  for (const s of [-0.35, 0.35]) {
    const p0 = new THREE.Vector3(-r * 0.7, 0.06, s * r).applyMatrix4(lid);
    const p1 = new THREE.Vector3(r * 0.7, 0.06, s * r).applyMatrix4(lid);
    m.beam(o.key, arr(p0), arr(p1), 0.09, '#4a4030');
  }
  if (o.pole) m.beam(o.key, [cx - r * 0.55, yLip, cz + 0.2], [cx - r * 0.3, yLip + 1.5, cz - 0.4], 0.05, '#a8763a');
  const g = a.group(o.key);
  m.finish(o.key, paintOf(a, o.key, o.trace, dF, STONE), g, true);
  a.mark(o.anchor[0], g, a.pixel(o.anchor[1], o.anchor[2], rowD(o.anchor[2], yLip)));
  a.block(cx, cz, r + 0.55);
  return [cx, cz, r];
}

export interface PeopleReport {
  wells: { left: [number, number, number]; right: [number, number, number] };
  figures: Record<string, [number, number]>;
  bench: [number, number];
}

export function buildPeople(a: AtelierContext, m: Mason): PeopleReport {
  const left = well(a, m, { key: 'well-left', trace: T.WELL_LEFT, uL: 0.294, uR: 0.347, vRim: 0.826, vFoot: 0.862, steps: [[0.85, 0.15]], anchor: ['well-left', 0.311905, 0.825271] });
  const right = well(a, m, {
    key: 'well-right',
    trace: T.WELL_RIGHT,
    uL: 0.793,
    uR: 0.843,
    vRim: 0.832,
    vFoot: 0.862,
    steps: [
      [1.55, 0.15],
      [0.75, 0.15],
    ],
    anchor: ['well-right', 0.827381, 0.824284],
    pole: true,
  });

  // every person and group is its own traced cloth volume standing where its feet meet the paving
  const figures: Record<string, [number, number]> = {};
  for (const f of T.FIGURES) {
    const depth = rowD(f.feet[1]);
    a.relief({ name: f.name, outline: f.outline, depth, thickness: f.thickness ?? 0.3, color: f.color, shape: 'cloth' });
    figures[f.name] = [colX(f.feet[0], depth), -depth];
  }
  const px = (u: number, v: number, d: number) => arr(a.pixel(u, v, d));

  // the dog: traced body with four legs and a tail
  const dd = rowD(0.929);
  const dog = a.relief({ name: 'dog', outline: T.DOG, depth: dd, thickness: 0.22, color: '#4a3b28', shape: 'rounded', base: false });
  for (const [u, k] of [[0.5518, 0.07], [0.5536, -0.07], [0.5574, 0.07], [0.5594, -0.07]] as [number, number][]) {
    a.limb('dog-leg', px(u, 0.9225, dd + k), px(u, 0.9292, dd + k), 0.035, 0.022, '#3b2f20', dog);
  }
  a.limb('dog-tail', px(0.5506, 0.92, dd), px(0.5488, 0.9165, dd), 0.02, 0.01, '#3b2f20', dog);

  // limbs and accessories that stand clear of the cloth volumes
  const dB = rowD(0.946);
  a.ellipsoid('blue-cloak-hat', px(0.5385, 0.902, dB - 0.15), [0.2, 0.16, 0.12], '#2c2a24');
  a.limb('blue-cloak-arm', px(0.534, 0.89, dB - 0.1), px(0.538, 0.9, dB - 0.15), 0.06, 0.05, '#2f6f86');
  const dT = rowD(0.957);
  a.ellipsoid('tricorn', px(0.633, 0.8715, dT), [0.24, 0.045, 0.22], '#1d1b18');
  a.limb('trio-cane', px(0.657, 0.917, dT - 0.2), px(0.6575, 0.945, dT - 0.3), 0.014, 0.012, '#2a241c');
  const dW = rowD(0.932);
  a.limb('workman-stick', px(0.1775, 0.9, dW), px(0.171, 0.932, dW - 0.2), 0.016, 0.014, '#2a241c');
  const dS = rowD(0.965);
  a.limb('strider-arm', px(0.1185, 0.898, dS), px(0.1225, 0.901, dS - 0.1), 0.05, 0.04, '#8d8460');
  a.limb('strider-sword', px(0.1135, 0.93, dS + 0.1), px(0.1185, 0.953, dS + 0.3), 0.012, 0.01, '#2a241c');
  const dO = rowD(0.951);
  a.ellipsoid('olive-coat-hat', px(0.3195, 0.9, dO - 0.1), [0.13, 0.05, 0.13], '#2a251d');
  const dG = rowD(0.858);
  a.limb('walk-cane', px(0.5215, 0.812, dG), px(0.525, 0.852, dG - 0.2), 0.012, 0.01, '#2a241c');
  const dR = rowD(0.857);
  a.limb('red-cap-arm', px(0.9015, 0.8035, dR), px(0.8955, 0.8015, dR), 0.045, 0.035, '#6d7a7c');

  // carpenter's trestle bench with boards, in the timber yard
  const bk = 'bench';
  const [bx, bz] = floorAt(0.157, 0.836);
  m.box(bk, [bx, 0.82, bz], [3.5, 0.08, 1.0], '#8d7a52');
  for (const sx of [-1.45, 1.45]) {
    for (const sz of [-0.38, 0.38]) m.beam(bk, [bx + sx * 1.08, 0, bz + sz * 1.5], [bx + sx, 0.8, bz + sz], 0.09, '#6b5a3c');
    m.beam(bk, [bx + sx * 1.04, 0.4, bz - 0.47], [bx + sx * 1.04, 0.4, bz + 0.47], 0.07, '#6b5a3c');
  }
  for (let i = 0; i < 5; i++) {
    const zz = bz - 0.36 + i * 0.18;
    m.beam(bk, [bx - 1.9 - 0.2 * (i % 2), 0.9 + 0.03 * i, zz], [bx + 1.7 + 0.3 * (i % 3), 0.9 + 0.03 * i, zz + 0.1 * (i - 2)], 0.13, i % 2 ? '#a08c5c' : '#8a7648');
  }
  m.beam(bk, [bx + 0.9, 0.95, bz + 0.1], [bx + 3.9, 0.05, bz + 1.3], 0.12, '#a08c5c');
  m.beam(bk, [bx - 0.6, 0.98, bz - 0.3], [bx + 2.9, 0.06, bz + 2.4], 0.1, '#96824f');
  const [sx0, sz0] = floorAt(0.136, 0.842);
  m.ball(bk, [sx0, 0.3, sz0], [0.42, 0.32, 0.2], '#8f8468');
  m.ball(bk, [sx0 + 0.3, 0.2, sz0 + 0.05], [0.2, 0.2, 0.16], '#8f8468');
  m.finish(bk, paintOf(a, bk, T.BENCH, rowD(0.845), '#7b6641'), a.group('timber-yard'), true);
  a.rectBlock(bx - 2, bz - 0.7, bx + 2, bz + 0.7);

  // market furniture in front of the shops
  a.relief({ name: 'market-table', outline: T.MARKET_TABLE, depth: rowD(0.798), thickness: 1.0, color: '#7d6a45', shape: 'hard', relief: 0.5 });
  a.relief({ name: 'rush-chair', outline: T.CHAIR, depth: rowD(0.79), thickness: 0.5, color: '#8c6d33', shape: 'hard', relief: 0.5 });
  return { wells: { left, right }, figures, bench: [bx, bz] };
}

/** Loose market gear by the shops that the painter drew against the wall: hoops and baskets, modelled in the round. */
export function buildMarketProps(m: Mason, key: string): void {
  const [hx, hz] = floorAt(0.683, 0.779);
  for (const k of [0, 0.18]) {
    m.geo(key, new THREE.TorusGeometry(0.62, 0.045, 6, 22), new THREE.Matrix4().makeRotationY(0.25 + k).setPosition(hx + k, 0.66, hz - k), '#a98a3c');
  }
  for (const [u, v, r] of [[0.655, 0.782, 0.4], [0.735, 0.778, 0.45], [0.6, 0.802, 0.42]] as [number, number, number][]) {
    const [x, z] = floorAt(u, v);
    m.drum(key, [x, 0, z - 0.6], r * 0.7, r, 0.5, 12, '#8a6d3a');
    m.drum(key, [x, 0.5, z - 0.6], r, r * 0.85, 0.3, 12, '#9a7d45');
    m.geo(key, new THREE.TorusGeometry(r, 0.04, 5, 14), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 0.5, z - 0.6), '#6f5628');
  }
  const [tx, tz] = floorAt(0.665, 0.79);
  m.box(key, [tx, 0.42, tz - 0.3], [2.6, 0.07, 0.4], '#8a7146');
  for (const s of [-1.1, 1.1]) m.box(key, [tx + s, 0.2, tz - 0.3], [0.08, 0.4, 0.36], '#6b5636');
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { house, windowOn } from './details';
import { Mason, Wall, archLine, type P3 } from './mason';
import { BELV, CASA, GALLERY, LAND, PLAT, STAIR, leftX, rightX } from './site';

const STONE = '#b7ac90';
const ISTRIA = '#cfc8b2';
const TIMBER = '#7a6248';

/** Stone balustrade from a to b (may slope): plinth, moulded rail, turned balusters and end posts. */
function rail(m: Mason, key: string, a: P3, b: P3, h = 0.9, color = ISTRIA): void {
  const up = (p: P3, y: number): P3 => [p[0], p[1] + y, p[2]];
  m.beam(key, up(a, h - 0.06), up(b, h - 0.06), 0.16, color, false);
  m.beam(key, up(a, 0.05), up(b, 0.05), 0.14, color, false);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const n = Math.max(2, Math.round(len / 0.26));
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const p: P3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    m.box(key, up(p, h / 2), [0.065, h - 0.2, 0.065], color, 0, false);
    m.box(key, up(p, 0.3), [0.12, 0.2, 0.12], color, 0, false);
  }
  for (const p of [a, b]) m.box(key, up(p, (h + 0.06) / 2), [0.2, h + 0.06, 0.2], color, 0, false);
}

/** Landing, stair, gallery and belvedere: the painter's raised standpoint and both ways off it. */
function standpoint(a: AtelierContext, m: Mason, key: string): void {
  // landing slab on two piers, with an open arch on either flank
  m.box(key, [0, PLAT - 0.2, (LAND.z0 + LAND.z1) / 2], [LAND.x * 2 + 0.3, 0.4, LAND.z1 - LAND.z0 + 0.15], STONE, 0, false);
  m.box(key, [0, PLAT - 0.46, LAND.z0 - 0.02], [LAND.x * 2 + 0.4, 0.14, 0.3], ISTRIA, 0, false);
  for (const s of [-1, 1]) {
    m.box(key, [s * 2.2, (PLAT - 0.4) / 2, LAND.z0 + 0.4], [0.7, PLAT - 0.4, 0.7], STONE, 0, false);
    m.box(key, [s * 2.2, 0.2, LAND.z0 + 0.4], [0.9, 0.4, 0.9], ISTRIA, 0, false);
    m.box(key, [s * 2.2, PLAT - 0.55, LAND.z0 + 0.4], [0.86, 0.16, 0.86], ISTRIA, 0, false);
    const flank = s < 0 ? new Wall([-2.55, LAND.z0 + 0.75], [-2.55, LAND.z1]) : new Wall([2.55, LAND.z1], [2.55, LAND.z0 + 0.75]);
    const L = flank.len;
    const line = archLine(0.05, L - 0.05, 0, 2.1, PLAT - 0.55, 'round', 7);
    flank.band(m, key, line.slice(1, -1), 0.34, -0.5, 0, ISTRIA, false);
    for (let i = 1; i < line.length - 2; i += 2) flank.band(m, key, [line[i], line[i + 1]], 0.4, -0.52, 0.04, STONE, false);
  }
  // parapets: front either side of the stair head, right flank closed, left flank open to the gallery
  rail(m, key, [-LAND.x, PLAT, LAND.z0 + 0.1], [-STAIR.x - 0.15, PLAT, LAND.z0 + 0.1]);
  rail(m, key, [STAIR.x + 0.15, PLAT, LAND.z0 + 0.1], [LAND.x, PLAT, LAND.z0 + 0.1]);
  rail(m, key, [LAND.x, PLAT, LAND.z0 + 0.1], [LAND.x, PLAT, LAND.z1 - 0.1]);
  rail(m, key, [-LAND.x, PLAT, LAND.z0 + 0.1], [-LAND.x, PLAT, GALLERY.z0]);
  // paving of the landing: alternating slabs
  for (let i = 0; i < 6; i++) {
    for (let j = 0; j < 5; j++) {
      m.box(key, [-2 + i * 0.8, PLAT + 0.006, LAND.z0 + 0.45 + j * 0.86], [0.78, 0.012, 0.84], (i + j) % 2 ? '#b9ae93' : '#a89d83', 0, false);
    }
  }

  // straight stair of twenty steps with solid flanks and raked balustrades
  const run = (STAIR.z1 - STAIR.z0) / STAIR.steps;
  const rise = PLAT / STAIR.steps;
  for (let i = 0; i < STAIR.steps; i++) {
    const top = PLAT - rise * (i + 0.5);
    const zc = STAIR.z1 - run * (i + 0.5);
    m.box(key, [0, top / 2, zc], [STAIR.x * 2, top, run], i % 2 ? '#b3a88c' : '#bdb297', 0, false);
    m.box(key, [0, top - 0.03, zc - run / 2 - 0.02], [STAIR.x * 2 + 0.04, 0.06, 0.05], ISTRIA, 0, false);
  }
  for (const s of [-1, 1]) {
    const x = s * (STAIR.x + 0.17);
    m.hexa(
      key,
      [
        [x - 0.17, 0, STAIR.z1], [x + 0.17, 0, STAIR.z1], [x + 0.17, PLAT + 0.12, STAIR.z1], [x - 0.17, PLAT + 0.12, STAIR.z1],
        [x - 0.17, 0, STAIR.z0], [x + 0.17, 0, STAIR.z0], [x + 0.17, 0.12, STAIR.z0], [x - 0.17, 0.12, STAIR.z0],
      ],
      STONE,
      false,
    );
    rail(m, key, [x, PLAT + 0.12, STAIR.z1], [x, 0.12, STAIR.z0 + 0.1], 0.85);
    // newel with ball finial at the foot, blind arch in the flank
    m.box(key, [x, 0.65, STAIR.z0 - 0.15], [0.42, 1.3, 0.42], ISTRIA, 0, false);
    m.box(key, [x, 1.34, STAIR.z0 - 0.15], [0.54, 0.1, 0.54], ISTRIA, 0, false);
    m.ball(key, [x, 1.6, STAIR.z0 - 0.15], [0.2, 0.22, 0.2], ISTRIA, false);
    const side = s < 0 ? new Wall([x - 0.17, STAIR.z0 + 3.2], [x - 0.17, STAIR.z1 - 0.3]) : new Wall([x + 0.17, STAIR.z1 - 0.3], [x + 0.17, STAIR.z0 + 3.2]);
    const l = archLine(0.3, side.len - 0.3, 0, 0.9, 1.5, 'round', 5);
    side.band(m, key, l, 0.16, 0, 0.06, ISTRIA, false);
    side.panel(m, key, l, 0.02, '#4a4034', false);
  }
  m.box(key, [0, 0.05, STAIR.z0 - 0.3], [STAIR.x * 2 + 1.2, 0.1, 0.6], ISTRIA, 0, false);

  // gallery on stone corbels along the house front
  const gx = (GALLERY.x0 + GALLERY.x1) / 2;
  const gz = (GALLERY.z0 + GALLERY.z1) / 2;
  m.box(key, [gx, PLAT - 0.14, gz], [GALLERY.x1 - GALLERY.x0, 0.28, GALLERY.z1 - GALLERY.z0], STONE, 0, false);
  for (let x = GALLERY.x1 - 0.6; x > GALLERY.x0; x -= 1.75) {
    m.box(key, [x, PLAT - 0.48, gz + 0.1], [0.26, 0.4, GALLERY.z1 - GALLERY.z0 - 0.2], ISTRIA, 0, false);
    m.box(key, [x, PLAT - 0.86, gz + 0.4], [0.22, 0.36, GALLERY.z1 - GALLERY.z0 - 0.8], ISTRIA, 0, false);
    m.box(key, [x, PLAT - 1.2, gz + 0.6], [0.18, 0.32, 0.36], ISTRIA, 0, false);
  }
  rail(m, key, [GALLERY.x1, PLAT, GALLERY.z0 + 0.08], [GALLERY.x0, PLAT, GALLERY.z0 + 0.08]);
  for (let x = GALLERY.x1 - 0.5; x > GALLERY.x0; x -= 1.02) m.box(key, [x, PLAT + 0.006, gz], [1.0, 0.012, GALLERY.z1 - GALLERY.z0 - 0.3], Math.round(x) % 2 ? '#b9ae93' : '#a89d83', 0, false);
  for (const x of [-5.2, -9.8]) {
    m.drum(key, [x, PLAT, GALLERY.z1 - 0.25], 0.2, 0.26, 0.4, 10, '#9a5a3c', 0, false);
    m.ball(key, [x, PLAT + 0.62, GALLERY.z1 - 0.25], [0.3, 0.3, 0.3], '#5d6b3a', false);
  }

  // corner belvedere: timber deck on posts over the alley mouth, with a pergola
  const bx = (BELV.x0 + BELV.x1) / 2;
  const bz = (BELV.z0 + BELV.z1) / 2;
  m.box(key, [bx, PLAT - 0.07, bz], [BELV.x1 - BELV.x0, 0.14, BELV.z1 - BELV.z0], TIMBER, 0, false);
  for (let z = BELV.z0 + 0.1; z < BELV.z1; z += 0.21) m.box(key, [bx, PLAT + 0.006, z + 0.1], [BELV.x1 - BELV.x0 - 0.1, 0.014, 0.19], Math.round(z * 5) % 2 ? '#86694a' : '#74593c', 0, false);
  for (const z of [BELV.z0 + 0.2, bz, BELV.z1 - 0.2]) m.beam(key, [BELV.x0, PLAT - 0.26, z], [BELV.x1, PLAT - 0.26, z], 0.22, '#5d4a34', false);
  const roofY = PLAT + 2.75;
  for (const x of [BELV.x0 + 0.15, BELV.x1 - 0.15]) {
    for (const z of [BELV.z0 + 0.15, BELV.z1 - 0.15]) {
      const wallSide = x > BELV.x1 - 1 && z > BELV.z1 - 1;
      if (!wallSide) m.beam(key, [x, 0, z], [x, PLAT - 0.14, z], 0.24, '#5d4a34', false);
      m.beam(key, [x, PLAT, z], [x, roofY, z], 0.16, '#5d4a34', false);
      if (!wallSide) {
        const tx = x < bx ? 1 : -1;
        const tz = z < bz ? 1 : -1;
        m.beam(key, [x, PLAT - 1.4, z], [x + tx * 1.1, PLAT - 0.3, z], 0.12, '#5d4a34', false);
        m.beam(key, [x, PLAT - 1.4, z], [x, PLAT - 0.3, z + tz * 1.1], 0.12, '#5d4a34', false);
      }
    }
  }
  for (const z of [BELV.z0 + 0.15, BELV.z1 - 0.15]) m.beam(key, [BELV.x0 - 0.3, roofY, z], [BELV.x1 + 0.2, roofY, z], 0.16, '#5d4a34', false);
  for (let x = BELV.x0 + 0.15; x <= BELV.x1; x += 0.62) m.beam(key, [x, roofY + 0.14, BELV.z0 - 0.35], [x, roofY + 0.14, BELV.z1 + 0.1], 0.1, '#6b563c', false);
  // a vine climbs one post and spreads over the rafters
  let px = BELV.x0 + 0.15;
  let pz = BELV.z0 + 0.15;
  let py = PLAT + 0.4;
  for (let i = 0; i < 26; i++) {
    const k = Math.sin(i * 7.31) * 0.5;
    const nx = i < 8 ? px + k * 0.08 : px + 0.2 + k * 0.2;
    const ny = i < 8 ? py + 0.3 : roofY + 0.22 + 0.05 * k;
    const nz = i < 8 ? pz + 0.05 * k : pz + 0.14 + Math.abs(k) * 0.2;
    a.limb('vine', [px, py, pz], [nx, ny, nz], 0.03, 0.025, '#4a3b25');
    if (i > 5) m.ball(key, [nx, ny + 0.1, nz], [0.42, 0.14, 0.4], i % 2 ? '#55662f' : '#67753a', false);
    px = nx;
    py = ny;
    pz = nz;
  }
  const B = 0.9;
  rail(m, key, [BELV.x0 + 0.08, PLAT, BELV.z0 + 0.08], [BELV.x1 - 0.08, PLAT, BELV.z0 + 0.08], B, TIMBER);
  rail(m, key, [BELV.x0 + 0.08, PLAT, BELV.z0 + 0.08], [BELV.x0 + 0.08, PLAT, BELV.z1 - 0.08], B, TIMBER);
  rail(m, key, [BELV.x0 + 0.08, PLAT, BELV.z1 - 0.08], [BELV.x1 - 0.2, PLAT, BELV.z1 - 0.08], B, TIMBER);
  rail(m, key, [BELV.x1 - 0.08, PLAT, BELV.z0 + 0.08], [BELV.x1 - 0.08, PLAT, GALLERY.z0], B, TIMBER);
  m.box(key, [BELV.x0 + 0.7, PLAT + 0.45, bz + 0.6], [0.45, 0.06, 1.5], '#6b563c', 0, false);
  for (const z of [bz, bz + 1.2]) m.box(key, [BELV.x0 + 0.7, PLAT + 0.22, z], [0.4, 0.44, 0.07], '#5d4a34', 0, false);
}

/** Painter's house, the two building lines toward and behind the painter, and the reverse side. */
function houses(a: AtelierContext, m: Mason, key: string): void {
  const walls = house(m, key, {
    a: [CASA.x1, CASA.z0],
    b: [CASA.x0, CASA.z0],
    depth: CASA.z1 - CASA.z0,
    height: 11.6,
    floors: 3,
    bay: 2.6,
    wall: '#b08a66',
    stone: ISTRIA,
    shutter: '#4f5f45',
    tile: '#8a5a40',
    doorEvery: 3,
    chimneys: 3,
    blind: [2],
    // the door onto the landing replaces the middle first-floor window
    skip: (wi, fl, i) => wi === 0 && fl === 1 && i === 4,
  });
  const front = walls[0];
  const sd = CASA.x1; // s of x = 0 on the front wall
  windowOn(m, key, front, sd - 0.75, sd + 0.75, PLAT, PLAT + 2.75, { kind: 'round', frame: ISTRIA, pane: '#2a2018', fw: 0.24, proud: 0.16, sill: false, paint: false });
  for (const s of [sd - 0.36, sd + 0.36]) front.slab(m, key, s - 0.33, s + 0.33, PLAT + 0.05, PLAT + 2.0, 0.03, 0.08, '#5a4630', false);
  front.slab(m, key, sd - 0.03, sd + 0.03, PLAT + 0.05, PLAT + 2.0, 0.08, 0.1, '#3d2f20', false);
  // iron lantern on a bracket beside the door
  m.beam(key, front.at(sd - 1.5, PLAT + 2.5, 0), front.at(sd - 1.5, PLAT + 2.5, 0.7), 0.05, '#2a2622', false);
  m.box(key, front.at(sd - 1.5, PLAT + 2.2, 0.7), [0.24, 0.4, 0.24], '#d9c98a', 0, false);
  m.drum(key, front.at(sd - 1.5, PLAT + 2.4, 0.7), 0.2, 0.03, 0.18, 4, '#2a2622', Math.PI / 4, false);
  a.rectBlock(CASA.x0, CASA.z0, CASA.x1, CASA.z1);

  const tile = '#7f573f';
  // shaded left line, from the Gothic palazzo back past the painter
  const leftSpecs: [number, number, number, string, string, number][] = [
    [19.6, 38.5, 15.2, '#a58e63', '#55604a', 3],
    [-0.8, 19.2, 12.6, '#a3604a', '#3f4b3c', 3],
    [-14, -1.2, 14.2, '#bfa983', '#6b4d38', 3],
  ];
  for (const [d0, d1, h, wall, shutter, floors] of leftSpecs) {
    house(m, key, { a: [leftX(d0) - 0.3, -d0], b: [leftX(d1) - 0.3, -d1], depth: 10, height: h, floors, bay: 2.7, wall, stone: STONE, shutter, tile, kind: h > 13 ? 'pointed' : 'round', doorEvery: 3, chimneys: 2, balconyAt: [[1, 2]], blind: [2] });
  }
  // sunlit right line
  const rightSpecs: [number, number, number, string, string, boolean][] = [
    [41.4, 22.2, 16, '#cdb98c', '#59664e', false],
    [21.8, 2.2, 13, '#c08f63', '#3f4b3c', true],
    [1.8, -14, 14.6, '#d2c097', '#6b4d38', false],
  ];
  let shop: Wall | null = null;
  for (const [d0, d1, h, wall, shutter, open] of rightSpecs) {
    const w = house(m, key, { a: [rightX(d0) + 0.4, -d0], b: [rightX(d1) + 0.4, -d1], depth: 10, height: h, floors: 3, bay: 2.8, wall, stone: ISTRIA, shutter, tile, doorEvery: 4, chimneys: 2, openGround: open, balconyAt: [[1, 1], [1, 4]], blind: [2] });
    if (open) shop = w[0];
  }
  if (shop) fruitShop(a, m, key, shop);

  // reverse side of the campo: two houses with an alley between them
  house(m, key, { a: [8, 24], b: [-21, 24], depth: 9, height: 12.8, floors: 3, bay: 2.7, wall: '#b37a5a', stone: STONE, shutter: '#4f5f45', tile, doorEvery: 3, chimneys: 3, blind: [2] });
  house(m, key, { a: [41, 26], b: [12.5, 26], depth: 9, height: 14.5, floors: 3, bay: 2.8, wall: '#c9a877', stone: ISTRIA, shutter: '#5b4a36', tile, doorEvery: 4, chimneys: 3, balconyAt: [[1, 3]], blind: [2] });

  // washing line across the alley beside the painter's house
  const lx0 = leftX(-7) - 0.3;
  m.beam(key, [CASA.x0, 8.6, 7], [lx0, 8.3, 7], 0.025, '#3d382e', false);
  const cloths = ['#e6e0cf', '#c9d3d6', '#e6e0cf', '#b7836a', '#e6e0cf'];
  cloths.forEach((c, i) => {
    const t = (i + 0.7) / (cloths.length + 0.6);
    const x = CASA.x0 + (lx0 - CASA.x0) * t;
    const y = 8.6 - 0.3 * t - 0.12 * Math.sin(t * Math.PI);
    m.box(key, [x, y - 0.42 - 0.1 * (i % 2), 7], [0.75 - 0.15 * (i % 3), 0.8 + 0.2 * (i % 2), 0.03], c, 0.08 * (i - 2), false);
  });
}

/** The one street-level shop: striped awning on poles, counter of fruit, baskets. */
function fruitShop(a: AtelierContext, m: Mason, key: string, w: Wall): void {
  const s0 = w.len * 0.5 - 2.6;
  const s1 = w.len * 0.5 + 2.6;
  w.panel(m, key, [[s0 + 0.3, 0.1], [s0 + 0.3, 2.7], [s1 - 0.3, 2.7], [s1 - 0.3, 0.1]], 0.03, '#2b2219', false);
  w.band(m, key, [[s0 + 0.3, 0], [s0 + 0.3, 2.7], [s1 - 0.3, 2.7], [s1 - 0.3, 0]], 0.26, 0, 0.14, '#cfc8b2', false);
  for (const s of [s0 - 2.4, s1 + 2.2]) windowOn(m, key, w, s - 0.6, s + 0.6, 0.08, 2.6, { kind: 'round', frame: '#cfc8b2', pane: '#2b2118', sill: false, fw: 0.2, paint: false });
  for (const s of [w.len * 0.12, w.len * 0.88]) windowOn(m, key, w, s - 0.42, s + 0.42, 1.25, 2.4, { kind: 'flat', frame: '#cfc8b2', pane: '#1f1b17', grille: '#2a2622', paint: false });
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a0 = s0 + ((s1 - s0) * i) / n;
    const a1 = s0 + ((s1 - s0) * (i + 1)) / n;
    const sag = (t: number) => 0.1 * Math.sin(((t - s0) / (s1 - s0)) * Math.PI);
    m.hexa(
      key,
      [w.at(a0, 3.05, 0.05), w.at(a1, 3.05, 0.05), w.at(a1, 2.35 - sag(a1), 2.3), w.at(a0, 2.35 - sag(a0), 2.3), w.at(a0, 3.09, 0.05), w.at(a1, 3.09, 0.05), w.at(a1, 2.39 - sag(a1), 2.3), w.at(a0, 2.39 - sag(a0), 2.3)],
      i % 2 ? '#b5573a' : '#e3d7b4',
      false,
    );
    m.hexa(key, [w.at(a0, 2.1 - sag(a0), 2.3), w.at(a1, 2.1 - sag(a1), 2.3), w.at(a1, 2.37 - sag(a1), 2.3), w.at(a0, 2.37 - sag(a0), 2.3), w.at(a0, 2.1 - sag(a0), 2.33), w.at(a1, 2.1 - sag(a1), 2.33), w.at(a1, 2.37 - sag(a1), 2.33), w.at(a0, 2.37 - sag(a0), 2.33)], i % 2 ? '#b5573a' : '#e3d7b4', false);
  }
  for (const s of [s0 + 0.1, s1 - 0.1]) m.beam(key, w.at(s, 0, 2.25), w.at(s, 2.35, 2.25), 0.07, '#5d4a34', false);
  // counter with heaped fruit, baskets on the paving
  w.slab(m, key, s0 + 0.6, s1 - 0.6, 0.78, 0.86, 1.0, 2.0, '#8a7146', false);
  for (const s of [s0 + 0.8, s1 - 0.8]) w.slab(m, key, s - 0.05, s + 0.05, 0, 0.78, 1.1, 1.9, '#6b5636', false);
  const fruit = ['#c9742c', '#b7392b', '#c9a53a', '#6f8a3a', '#d08a3a'];
  for (let i = 0; i < 26; i++) {
    const k = Math.sin(i * 91.7) * 43758.5;
    const j = k - Math.floor(k);
    const p = w.at(s0 + 0.9 + ((s1 - s0 - 1.8) * (i % 13)) / 12, 0.92 + (i > 12 ? 0.1 : 0), 1.25 + 0.5 * j);
    m.ball(key, p, [0.085, 0.08, 0.085], fruit[i % fruit.length], false);
  }
  for (const [ds, o] of [[-0.9, 2.6], [0.4, 2.8], [1.5, 2.55]] as [number, number][]) {
    const p = w.at((s0 + s1) / 2 + ds, 0, o);
    m.drum(key, p, 0.26, 0.36, 0.4, 12, '#9a7d45', 0, false);
    m.ball(key, [p[0], 0.42, p[2]], [0.3, 0.12, 0.3], fruit[Math.abs(Math.round(ds * 3)) % fruit.length], false);
    a.block(p[0], p[2], 0.36);
  }
  const q0 = w.at(s0 + 0.4, 0, 0.9);
  const q1 = w.at(s1 - 0.4, 0, 2.1);
  a.rectBlock(q0[0], q0[2], q1[0], q1[2]);
}

/** Things standing on the paving below the painter's frame: barrels, crates, a bench, a handcart, pigeons. */
function paving(a: AtelierContext, m: Mason, key: string): void {
  const barrel = (x: number, z: number, h = 0.95) => {
    m.drum(key, [x, 0, z], 0.3, 0.38, h / 2, 12, '#7b5d3a', 0, false);
    m.drum(key, [x, h / 2, z], 0.38, 0.3, h / 2, 12, '#74573a', 0, false);
    for (const y of [0.12, h / 2, h - 0.12]) m.geo(key, new THREE.TorusGeometry(y === h / 2 ? 0.385 : 0.325, 0.02, 5, 14), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y, z), '#3d372e', false);
    a.block(x, z, 0.4);
  };
  barrel(4.3, -6.6);
  barrel(5.2, -7.2);
  barrel(4.9, -6.1, 0.8);
  m.box(key, [6.3, 0.3, -6.5], [0.9, 0.6, 0.7], '#8a7146', 0.3, false);
  m.box(key, [6.25, 0.82, -6.5], [0.7, 0.44, 0.55], '#96804f', -0.2, false);
  a.rectBlock(5.8, -7, 6.8, -6);
  // stone bench against the stair flank
  m.box(key, [-3.4, 0.46, -5.2], [0.5, 0.1, 2.2], ISTRIA, 0, false);
  for (const z of [-6.0, -4.4]) m.box(key, [-3.4, 0.21, z], [0.42, 0.42, 0.2], STONE, 0, false);
  a.rectBlock(-3.7, -6.4, -3.1, -4);
  // handcart
  const cx = -6.5;
  const cz = -12.5;
  m.box(key, [cx, 0.78, cz], [1.2, 0.08, 1.9], '#7a6248', 0.5, false);
  for (const s of [-1, 1]) {
    const wx = cx + Math.cos(0.5) * 0.68 * s;
    const wz = cz - Math.sin(0.5) * 0.68 * s;
    m.geo(key, new THREE.TorusGeometry(0.52, 0.045, 6, 18), new THREE.Matrix4().makeRotationY(0.5 + Math.PI / 2).setPosition(wx, 0.55, wz), '#4f3f2b', false);
    for (let k = 0; k < 4; k++) {
      const an = (k * Math.PI) / 4;
      m.beam(key, [wx + Math.sin(0.5) * Math.cos(an) * 0.5, 0.55 - Math.sin(an) * 0.5, wz + Math.cos(0.5) * Math.cos(an) * 0.5], [wx - Math.sin(0.5) * Math.cos(an) * 0.5, 0.55 + Math.sin(an) * 0.5, wz - Math.cos(0.5) * Math.cos(an) * 0.5], 0.04, '#5d4a34', false);
    }
    m.beam(key, [cx + Math.cos(0.5) * 0.5 * s + Math.sin(0.5) * 0.9, 0.8, cz - Math.sin(0.5) * 0.5 * s + Math.cos(0.5) * 0.9], [cx + Math.cos(0.5) * 0.5 * s + Math.sin(0.5) * 2.2, 0.35, cz - Math.sin(0.5) * 0.5 * s + Math.cos(0.5) * 2.2], 0.06, '#6b563c', false);
  }
  m.box(key, [cx, 1.0, cz], [0.8, 0.36, 1.1], '#a8946a', 0.5, false);
  a.block(cx, cz, 1.1);
  // pigeons
  const birds: [number, number][] = [[2.6, -12.4], [3.1, -13.1], [2.2, -13.6], [3.8, -12.2], [-1.8, -15.5], [-2.4, -15.1]];
  birds.forEach(([x, z], i) => {
    m.ball(key, [x, 0.11, z], [0.09, 0.08, 0.15], i % 2 ? '#7b7f86' : '#9a9ca0', false);
    m.ball(key, [x, 0.2, z - 0.12], [0.04, 0.045, 0.045], '#5d6470', false);
    m.box(key, [x, 0.13, z + 0.15], [0.08, 0.02, 0.1], '#5d6470', 0, false);
  });
}

export function buildNear(a: AtelierContext, m: Mason, key: string): void {
  standpoint(a, m, key);
  houses(a, m, key);
  paving(a, m, key);
}

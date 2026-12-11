import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { STAIR, TERRACE, slope } from './terrain';
import { Masses, addMesh, seeded, stonePine, type V3 } from './util';

const STONES = ['#c9bda2', '#b8ab90', '#d3c8ae', '#a99d88', '#c4b08a'].map((c) => new THREE.Color(c));
const pick = <T>(R: () => number, list: T[]): T => list[Math.floor(R() * list.length) % list.length];

/** Dry-stone wall laid in courses along a line on the hillside. */
function dryWall(a: AtelierContext, m: Masses, R: () => number, pts: [number, number][], height: number, thick: number): void {
  const course = 0.22;
  for (let k = 0; k + 1 < pts.length; k++) {
    const [ax, az] = pts[k];
    const [bx, bz] = pts[k + 1];
    const len = Math.hypot(bx - ax, bz - az);
    const yaw = -Math.atan2(bz - az, bx - ax);
    const rows = Math.round(height / course);
    for (let r = 0; r < rows; r++) {
      let s = r % 2 ? -0.2 : 0;
      while (s < len) {
        const l = 0.42 + R() * 0.38;
        const t = Math.min(1, Math.max(0, (s + l / 2) / len));
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        // the top course is broken: some stones missing
        if (r < rows - 1 || R() > 0.3) {
          m.stone([x, a.ground(x, z) + (r + 0.5) * course - 0.05, z], [l * 0.96, course * (0.9 + R() * 0.15), thick * (0.85 + R() * 0.3)], yaw + (R() - 0.5) * 0.12, pick(R, STONES));
        }
        s += l;
      }
    }
    for (let s = 0; s <= len; s += 0.45) a.block(ax + ((bx - ax) * s) / len, az + ((bz - az) * s) / len, thick * 0.5);
  }
}

/** Coursed masonry face between two plan points, from the ground up to a level top. */
function masonry(a: AtelierContext, m: Masses, R: () => number, p0: [number, number], p1: [number, number], top: number, thick: number): void {
  const course = 0.25;
  const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  const yaw = -Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
  const low = Math.min(a.ground(p0[0], p0[1]), a.ground(p1[0], p1[1]), slope(p0[0], p0[1]), slope(p1[0], p1[1])) - 0.4;
  const rows = Math.ceil((top - low) / course);
  for (let r = 0; r < rows; r++) {
    const y = top - (r + 0.5) * course;
    let s = r % 2 ? -0.25 : 0;
    while (s < len) {
      const l = Math.min(0.45 + R() * 0.4, len - Math.max(0, s) + 0.02);
      const c = Math.max(0, s) + (Math.min(len, s + l) - Math.max(0, s)) / 2;
      const w = Math.min(len, s + l) - Math.max(0, s);
      const t = c / len;
      m.stone([p0[0] + (p1[0] - p0[0]) * t, y, p0[1] + (p1[1] - p0[1]) * t], [w * 0.97, course * 0.94, thick * (0.94 + R() * 0.1)], yaw, pick(R, STONES));
      s += l;
    }
  }
}

/** Walled belvedere right and behind the painter, with its stair, bench and easel. */
function buildBelvedere(a: AtelierContext): void {
  const g = a.group('belvedere');
  const m = new Masses();
  const R = seeded(77);
  const { x0, z0, x1, z1, y } = TERRACE;
  const parapet = y + 0.62;
  // retaining walls: valley side and east side carry a parapet, the uphill side a kerb
  masonry(a, m, R, [x0 - 0.2, z0], [x1 + 0.2, z0], parapet, 0.5);
  masonry(a, m, R, [x1, z0], [x1, z1], parapet, 0.5);
  masonry(a, m, R, [x1 + 0.2, z1], [x0 - 0.2, z1], y + 0.3, 0.5);
  masonry(a, m, R, [x0, z1], [x0, STAIR.z1 + 0.05], y + 0.3, 0.5);
  masonry(a, m, R, [x0, STAIR.z0 - 0.05], [x0, z0], parapet, 0.5);
  // coping slabs on the parapet
  for (let x = x0; x < x1; x += 0.83) m.stone([x + 0.42, parapet + 0.05, z0], [0.8, 0.1, 0.62], 0, STONES[2]);
  for (let z = z0 + 0.5; z < z1; z += 0.84) m.stone([x1, parapet + 0.05, z + 0.4], [0.62, 0.1, 0.8], 0, STONES[2]);
  // stair: stone treads, each on its own riser block, between low cheek walls
  const n = STAIR.steps;
  const run = (STAIR.x1 - STAIR.x0) / n;
  const zc = (STAIR.z0 + STAIR.z1) / 2;
  const foot = slope(STAIR.x0, zc);
  const rise = (y - foot) / n;
  for (let i = 0; i < n; i++) {
    const topY = foot + (i + 0.5) * rise + 0.02;
    const xc = STAIR.x0 + (i + 0.5) * run;
    const bottom = Math.min(slope(xc, STAIR.z0), slope(xc, STAIR.z1)) - 0.3;
    m.stone([xc, (topY + bottom) / 2, zc], [run * 1.04, topY - bottom, STAIR.z1 - STAIR.z0 - 0.2], 0, STONES[i % 2 ? 0 : 2]);
  }
  for (const z of [STAIR.z0 - 0.1, STAIR.z1 + 0.1]) {
    for (let i = 0; i < n; i++) {
      const xc = STAIR.x0 + (i + 0.5) * run;
      const topY = foot + (i + 1) * rise + 0.32;
      const bottom = slope(xc, z) - 0.3;
      m.stone([xc, (topY + bottom) / 2, z], [run * 1.02, topY - bottom, 0.3], 0, pick(R, STONES));
    }
  }
  m.flush(a, 'belvedere:masonry', g);
  // floor of beaten earth with a border of flags, and the fill under it
  a.box('belvedere:fill', [(x0 + x1) / 2, y - 1.25, (z0 + z1) / 2], [x1 - x0 - 0.3, 2.4, z1 - z0 - 0.3], '#9c8f78', g);
  a.box('belvedere:floor', [(x0 + x1) / 2, y - 0.02, (z0 + z1) / 2], [x1 - x0 - 0.1, 0.1, z1 - z0 - 0.1], '#c6a875', g);
  for (let i = 0; i < 6; i++) {
    a.box(`belvedere:flag-${i + 1}`, [x0 + 0.75 + i * 0.8, y + 0.035, z0 + 0.75], [0.72, 0.03, 0.6], i % 2 ? '#c9bda2' : '#b8ab90', g).rotation.y = (i % 3 - 1) * 0.04;
  }
  // stone bench against the east parapet
  a.box('belvedere:bench-seat', [x1 - 0.75, y + 0.46, 8.1], [0.55, 0.1, 1.7], '#d3c8ae', g);
  a.box('belvedere:bench-leg-1', [x1 - 0.75, y + 0.2, 7.45], [0.45, 0.42, 0.22], '#b8ab90', g);
  a.box('belvedere:bench-leg-2', [x1 - 0.75, y + 0.2, 8.75], [0.45, 0.42, 0.22], '#b8ab90', g);

  // field easel facing the valley, the motif on its canvas, and a folding stool
  const easel = a.group('belvedere:easel');
  easel.position.set(6.3, y, 6.45);
  easel.rotation.y = 0.12;
  const wood = '#7a5a38';
  a.limb('easel:leg-left', [-0.38, 0, 0.14], [-0.05, 1.75, -0.08], 0.022, 0.018, wood, easel);
  a.limb('easel:leg-right', [0.38, 0, 0.14], [0.05, 1.75, -0.08], 0.022, 0.018, wood, easel);
  a.limb('easel:leg-back', [0, 0, -0.8], [0, 1.72, -0.08], 0.022, 0.018, wood, easel);
  a.box('easel:shelf', [0, 0.86, 0.08], [0.74, 0.035, 0.07], wood, easel);
  a.box('easel:top-clamp', [0, 1.5, -0.03], [0.16, 0.04, 0.06], wood, easel);
  const cw = 0.72;
  const ch = cw / a.size.aspect;
  const canvas = new THREE.Mesh(
    new THREE.BoxGeometry(cw, ch, 0.02),
    [0, 1, 2, 3, 4, 5].map((i) => (i === 4 ? new THREE.MeshStandardMaterial({ map: a.original, roughness: 0.9 }) : new THREE.MeshStandardMaterial({ color: '#d9cfb8', roughness: 0.95 }))),
  );
  canvas.name = 'easel:canvas';
  canvas.position.set(0, 0.88 + ch / 2, 0.03);
  canvas.rotation.x = -0.12;
  canvas.castShadow = true;
  easel.add(canvas);
  const stool = a.group('belvedere:stool');
  stool.position.set(6.2, y, 7.15);
  a.box('stool:seat', [0, 0.44, 0], [0.36, 0.03, 0.3], '#8a7350', stool);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    a.limb(`stool:leg-${sx}${sz}`, [sx * 0.17, 0, sz * 0.14], [-sx * 0.1, 0.43, sz * 0.1], 0.014, 0.014, wood, stool);
  }
  a.block(6.3, 6.5, 0.4);
  a.block(6.2, 7.15, 0.15);
  a.rectBlock(x1 - 1.05, 7.3, x1 - 0.45, 8.9);
}

/** Stone cabanon up the side slope: walls, tiled gable roof, door, shutters, chimney. */
function buildCabanon(a: AtelierContext): void {
  const g = a.group('cabanon');
  const cx = 19;
  const cz = 7.2;
  const gy = a.ground(cx, cz);
  g.position.set(cx, gy - 0.3, cz);
  g.rotation.y = 0.32;
  const w = 5.4;
  const dz = 3.9;
  const h = 3.1;
  a.box('cabanon:walls', [0, h / 2, 0], [w, h, dz], '#cdb88e', g);
  // gable ends
  for (const s of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(-dz / 2, 0);
    shape.lineTo(dz / 2, 0);
    shape.lineTo(0, 1.25);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);
    geo.translate(s * (w / 2) - (s > 0 ? 0.3 : 0), h, 0);
    addMesh(`cabanon:gable-${s}`, geo, a.material('#c7b086'), g);
  }
  // two roof planes of terracotta with a ridge of half-round tiles
  const pitch = Math.atan2(1.25, dz / 2);
  const slopeLen = Math.hypot(1.25, dz / 2) + 0.35;
  for (const s of [-1, 1]) {
    const roof = a.box(`cabanon:roof-${s}`, [0, h + 0.62 - 0.04, s * (dz / 4 + 0.06)], [w + 0.5, 0.12, slopeLen], s > 0 ? '#b5683c' : '#c47a48', g);
    roof.rotation.x = s * pitch;
    for (let i = 0; i < 9; i++) {
      const rib = a.box(`cabanon:tile-row-${s}-${i}`, [-w / 2 - 0.1 + i * 0.7, h + 0.7 - 0.04, s * (dz / 4 + 0.06)], [0.12, 0.07, slopeLen], '#a85c34', g);
      rib.rotation.x = s * pitch;
    }
  }
  a.limb('cabanon:ridge', [-w / 2 - 0.25, h + 1.3, 0], [w / 2 + 0.25, h + 1.3, 0], 0.11, 0.11, '#b9703f', g);
  a.box('cabanon:chimney', [w / 2 - 0.9, h + 1.35, -0.6], [0.55, 1.2, 0.55], '#c7b086', g);
  a.box('cabanon:chimney-cap', [w / 2 - 0.9, h + 2.0, -0.6], [0.7, 0.08, 0.7], '#b5683c', g);
  // door and shuttered windows on the wall that faces the painter's side (-x)
  a.box('cabanon:door', [-w / 2 - 0.03, 1.0, 0.4], [0.08, 2.0, 0.95], '#56706a', g);
  a.box('cabanon:lintel', [-w / 2 - 0.04, 2.08, 0.4], [0.1, 0.16, 1.25], '#b8ab90', g);
  a.box('cabanon:step', [-w / 2 - 0.35, 0.22, 0.4], [0.6, 0.16, 1.3], '#c9bda2', g);
  a.box('cabanon:window', [-w / 2 - 0.03, 1.75, -1.1], [0.08, 0.8, 0.6], '#3d4848', g);
  a.box('cabanon:shutter', [-w / 2 - 0.06, 1.75, -1.55], [0.05, 0.84, 0.3], '#6d8a80', g);
  a.box('cabanon:front-window', [0.8, 1.7, -dz / 2 - 0.03], [0.7, 0.9, 0.08], '#3d4848', g);
  a.box('cabanon:front-shutter-1', [0.3, 1.7, -dz / 2 - 0.06], [0.3, 0.94, 0.05], '#6d8a80', g);
  a.box('cabanon:front-shutter-2', [1.3, 1.7, -dz / 2 - 0.06], [0.3, 0.94, 0.05], '#6d8a80', g);
  a.block(cx, cz, 3.2);
  a.block(cx - 1.6, cz + 0.6, 2.4);
  a.block(cx + 1.6, cz - 0.6, 2.4);
}

/** Everything the painting does not show: the bank to the left, the side slope, the hill behind. */
export function buildSurround(a: AtelierContext): void {
  const R = seeded(1885);
  const scatter = a.group('garrigue');
  const m = new Masses();
  const shrub = (x: number, z: number, r: number, leaf: string) => {
    const gy = a.ground(x, z);
    m.pad(R, [x, gy + r * 0.45, z], [r, r * 0.75, r * 0.9], new THREE.Color(leaf), 0.3);
    m.pad(R, [x + r * 0.55, gy + r * 0.3, z + r * 0.3], [r * 0.6, r * 0.5, r * 0.6], new THREE.Color(leaf).offsetHSL(0.02, 0, 0.03), 0.3);
    a.block(x, z, r * 0.6);
  };
  const rock = (x: number, z: number, s: V3) => {
    m.rock(R, [x, a.ground(x, z) + s[1] * 0.35, z], s);
    a.block(x, z, Math.min(s[0], s[2]) * 0.8);
  };

  /* ahead, below the bottom edge of the picture: the steep right-hand slope, with the
     footpath that drops to the foot of the great pine. Everything here is low enough to
     stay under the frame from the painter's eye. */
  a.path('pine-path', [[0.3, -0.7], [2, -4], [3.2, -8.5], [4.4, -12.4], [3.6, -15.6], [1.6, -18.2]], 1.05, '#c99c58');
  for (const [x, z, r] of [[4.6, -5.2, 0.45], [1.0, -6.4, 0.4], [5.4, -9.6, 0.5], [6.6, -13.4, 0.5], [2.2, -11.2, 0.4], [7.6, -6.6, 0.5], [5.8, -16.8, 0.55], [9.4, -10.8, 0.5], [2.6, -16.4, 0.45], [8.6, -17.6, 0.55]] as const) shrub(x, z, r, r > 0.45 ? '#7d9a52' : '#8a9a6a');
  rock(4.9, -7.4, [0.5, 0.35, 0.4]);
  rock(1.6, -9.6, [0.45, 0.3, 0.5]);
  rock(6.2, -11.4, [0.7, 0.4, 0.5]);
  rock(3.0, -14.2, [0.4, 0.3, 0.35]);
  rock(8.2, -14.6, [0.8, 0.45, 0.6]);
  rock(5.2, -19.2, [0.9, 0.5, 0.7]);

  /* left: the pine bank and its footpath */
  a.path('bank-footpath', [[-0.6, 0.7], [-4, -0.4], [-8, -2.4], [-12.5, -4.4], [-17, -3.4], [-23.5, -0.8]], 1.3, '#c99c58');
  const leftPines: [number, number, number][] = [[-8.6, -6.6, 9], [-12.6, -1.4, 10.5], [-17.2, -7.2, 11], [-19.5, 1.6, 10]];
  leftPines.forEach(([x, z, h], i) => stonePine(a, new Masses(), `bank-pine-${i + 1}`, x, z, h, { seed: 11 + i * 7, leaf: i % 2 ? '#47763a' : '#3f6c3c' }));
  rock(-5.6, -3.2, [0.7, 0.45, 0.5]);
  rock(-9.8, -0.6, [0.9, 0.55, 0.7]);
  rock(-14.2, -6.3, [1.1, 0.6, 0.8]);
  rock(-15.6, -1.6, [0.6, 0.4, 0.55]);
  rock(-21, -4.5, [1.2, 0.8, 0.9]);
  for (const [x, z, r] of [[-6.4, 0.9, 0.7], [-10.6, -4.6, 0.8], [-13.8, 1.2, 0.9], [-16, -9.5, 1.0], [-20.5, -6.8, 0.8], [-22.5, 3.2, 1.0]] as const) shrub(x, z, r, '#6a8f44');

  /* behind: thick pines either side of the rising path */
  a.path('hill-path', [[0, 0.9], [-0.8, 5], [-0.3, 9.5], [-2, 14.5], [-3.3, 20], [-2.4, 26.5]], 1.5, '#cf9d56');
  a.path('belvedere-spur', [[0.2, 1.4], [1.0, 4.2], [2.3, 7.4]], 1.1, '#c99c58');
  const hillPines: [number, number, number, [number, number]][] = [
    [-3.2, 6.6, 10, [0.06, 0.02]], [2.0, 12.6, 11.5, [-0.05, 0.03]], [-5.6, 13.2, 10, [0.08, -0.03]],
    [1.6, 19.2, 12, [-0.03, -0.05]], [-6.2, 21.5, 11, [0.04, 0.02]], [-8.8, 8.4, 9.5, [-0.06, 0.04]],
  ];
  hillPines.forEach(([x, z, h, lean], i) => stonePine(a, new Masses(), `hill-pine-${i + 1}`, x, z, h, { seed: 101 + i * 13, lean, bark: '#8f6e55', leaf: i % 2 ? '#4f7f3c' : '#44733a' }));
  rock(-2.2, 3.6, [0.8, 0.5, 0.6]);
  rock(1.3, 8.6, [0.7, 0.45, 0.9]);
  rock(-2.6, 10.8, [1.2, 0.7, 0.9]);
  rock(-4.4, 16.6, [1.0, 0.6, 0.7]);
  rock(0.4, 16.2, [0.8, 0.5, 0.6]);
  rock(-0.9, 23.2, [1.3, 0.8, 1.0]);
  rock(-7.2, 17.4, [0.9, 0.7, 0.8]);
  rock(3.6, 23, [1.1, 0.6, 0.9]);
  rock(-10.4, 13.6, [1.4, 0.9, 1.0]);
  for (const [x, z, r] of [[-4.6, 3.4, 0.7], [-6.6, 10.2, 0.9], [1.9, 15.4, 0.8], [-3.6, 24, 1.0], [4.6, 13.6, 0.8], [-10.6, 18.6, 1.1], [5.4, 20.6, 0.9], [-12.4, 5.2, 0.9]] as const) shrub(x, z, r, '#5f8a40');

  /* right: dry-stone wall up the side slope to the belvedere and on to the cabanon */
  dryWall(a, m, R, [[2.7, -1.3], [4.0, 0.7], [4.6, 3.0], [4.85, 5.1]], 0.78, 0.5);
  dryWall(a, m, R, [[10.3, 5.6], [12.6, 4.6], [15.2, 4.9]], 0.72, 0.5);
  rock(6.8, 1.6, [0.8, 0.5, 0.6]);
  rock(12.2, 9.8, [0.9, 0.6, 0.7]);
  for (const [x, z, r] of [[6.4, -1.6, 0.8], [9.6, 1.8, 0.9], [13.4, 1.2, 0.8], [12.6, 12.6, 1.0]] as const) shrub(x, z, r, '#7a9450');
  m.flush(a, 'garrigue', scatter);
  const olive = a.tree('olive', 14.6, 10.4, 4.6, '#8c9c7a', 'broadleaf');
  olive.name = 'olive';
  a.path('cabanon-path', [[10.6, 10.4], [13, 8.6], [16, 7.6]], 1.1, '#c99c58');

  buildBelvedere(a);
  buildCabanon(a);
}

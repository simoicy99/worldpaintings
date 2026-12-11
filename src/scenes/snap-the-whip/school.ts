import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BoxBatch, basisMatrix, blockOriented, pick, rng, type UV, type V3 } from './util';

/**
 * The red schoolhouse, fully modelled.
 *
 * Local frame of the group: origin at the near corner on the ground, +x along
 * the lit long wall (running left and away in the painting), +z along the
 * shaded gable end (running right and away). The long wall is the plane
 * z = 0, the near gable is x = 0.
 *
 * Two measured constraints place it: the ridge end of the near gable lies on
 * the painter's ray through the `school-roof` anchor, and the door's jamb is
 * cut where the ray through the `gate` anchor meets the long wall.
 */

const LENGTH = 8; // long wall
const WIDTH = 6.4; // gable end
const RISE = 1.95; // eave to ridge
const FOOTING = 0.26;
const YAW = (130 * Math.PI) / 180;
const PEAK_DEPTH = 27.5;
const RAKE = 0.25; // roof overhang past the gable walls
const EAVE = 0.3; // roof overhang past the long walls

const RED_LIT = ['#b4492b', '#ad4428', '#bb5030', '#a64026', '#b95535', '#9f3d24'];
const RED_SHADE = ['#8c3520', '#84301d', '#933a23', '#7c2c1b'];
const TRIM = '#9c9486';
const SHINGLE = ['#6e6a66', '#66625e', '#77726c', '#5f5b58', '#716b62'];
const BRICK = ['#8a4330', '#7a3a2a', '#96503a', '#84402c'];
const STONE = ['#6f6a60', '#625e56', '#7a746a', '#58544e'];

/** Painted school (roof, chimney, both walls) in source u, v: erased from the distant paint. */
const PAINTED: UV[] = [
  [0.496, 0.328], [0.585, 0.26], [0.697, 0.236], [0.698, 0.202], [0.725, 0.202], [0.726, 0.224], [0.734, 0.22],
  [0.828, 0.334], [0.828, 0.5], [0.496, 0.5],
];

interface Opening {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export function buildSchool(a: AtelierContext): void {
  a.erase(PAINTED, 7);

  /* ----- placement from the roof anchor ----- */
  const peak = a.pixel(0.733333, 0.225146, PEAK_DEPTH);
  const fx = Math.cos(YAW);
  const fz = -Math.sin(YAW);
  const gx = Math.sin(YAW);
  const gz = Math.cos(YAW);
  const cx = peak.x - (-RAKE * fx + (WIDTH / 2) * gx);
  const cz = peak.z - (-RAKE * fz + (WIDTH / 2) * gz);
  const groundY = a.ground(cx + 4 * fx + 3.2 * gx, cz + 4 * fz + 3.2 * gz) - 0.05;
  const ROOF_T = 0.07;
  const ridge = peak.y - groundY - ROOF_T; // ridge line of the rafters, local y
  const eaveY = ridge - RISE;

  const school = a.group('schoolhouse');
  school.position.set(cx, groundY, cz);
  school.rotation.y = YAW;
  school.updateMatrixWorld(true);

  blockOriented({ cx, cz, ax: fx, az: fz, bx: gx, bz: gz, x0: -0.7, x1: LENGTH + 2.6, z0: -1.0, z1: WIDTH + 1.6 });

  /* ----- door from the gate anchor ----- */
  const eyeL = school.worldToLocal(a.eye.clone());
  const aim = school.worldToLocal(a.pixel(0.627976, 0.44152, PEAK_DEPTH));
  const dir = aim.clone().sub(eyeL);
  const FRAME_FACE = -0.1;
  const tHit = (FRAME_FACE - eyeL.z) / dir.z;
  const hit = eyeL.clone().addScaledVector(dir, tHit); // on the outer face of the door frame
  const jamb = THREE.MathUtils.clamp(hit.x, 1.05, 2.4); // centre of the anchored jamb
  const door: Opening = { x0: jamb - 0.89, x1: jamb - 0.07, y0: FOOTING, y1: 2.5 };
  const windows: Opening[] = [
    { x0: door.x1 + 1.35, x1: door.x1 + 2.3, y0: 1.2, y1: 2.8 },
    { x0: door.x1 + 4.3, x1: door.x1 + 5.25, y0: 1.2, y1: 2.8 },
  ];
  const backWindows: Opening[] = [
    { x0: 1.6, x1: 2.55, y0: 1.2, y1: 2.8 },
    { x0: 5.2, x1: 6.15, y0: 1.2, y1: 2.8 },
  ];

  const R = rng(1872);
  const batch = new BoxBatch();
  const BOARD = 0.19;

  /** Horizontal clapboards along x at plane z, skipping openings. */
  const wallX = (z: number, out: number, openings: Opening[], palette: string[]): void => {
    let row = 0;
    for (let y = FOOTING; y < eaveY - 0.01; y += BOARD, row++) {
      const h = Math.min(BOARD, eaveY - y);
      const yc = y + h / 2;
      let spans: Array<[number, number]> = [[0, LENGTH]];
      for (const o of openings) {
        if (yc < o.y0 || yc > o.y1) continue;
        const next: Array<[number, number]> = [];
        for (const [s0, s1] of spans) {
          if (o.x1 <= s0 || o.x0 >= s1) next.push([s0, s1]);
          else {
            if (o.x0 > s0) next.push([s0, o.x0]);
            if (o.x1 < s1) next.push([o.x1, s1]);
          }
        }
        spans = next;
      }
      for (const [s0, s1] of spans) {
        // butt joints give each board its own tone
        let x = s0;
        while (x < s1 - 1e-3) {
          const len = Math.min(s1 - x, 1.8 + R() * 2.6);
          const proud = 0.03 + (row % 2) * 0.008;
          batch.add([x + len / 2, yc, z + out * proud], [len - 0.004, h - 0.012, 0.06], pick(palette, R), 0.9 + R() * 0.2);
          x += len;
        }
      }
    }
  };
  /** Gable wall at plane x: boards along z, cut to the roof pitch above the eave. */
  const wallZ = (x: number, out: number, palette: string[]): void => {
    let row = 0;
    for (let y = FOOTING; y < ridge - 0.04; y += BOARD, row++) {
      const yc = y + BOARD / 2;
      const half = yc + BOARD / 2 <= eaveY ? WIDTH / 2 : (WIDTH / 2) * Math.max(0, (ridge - yc - BOARD / 2 - 0.03) / RISE);
      if (half < 0.05) break;
      const proud = 0.03 + (row % 2) * 0.008;
      let z = WIDTH / 2 - half;
      const end = WIDTH / 2 + half;
      while (z < end - 1e-3) {
        const len = Math.min(end - z, 1.6 + R() * 2.4);
        batch.add([x + out * proud, yc, z + len / 2], [0.06, BOARD - 0.012, len - 0.004], pick(palette, R), 0.9 + R() * 0.2);
        z += len;
      }
    }
  };
  wallX(0, -1, [door, ...windows], RED_LIT);
  wallX(WIDTH, 1, backWindows, RED_SHADE);
  wallZ(0, -1, RED_SHADE);
  wallZ(LENGTH, 1, RED_LIT);

  // corner boards and frieze
  for (const [x, z] of [
    [0, 0],
    [LENGTH, 0],
    [0, WIDTH],
    [LENGTH, WIDTH],
  ]) {
    batch.add([x + (x ? 0.05 : -0.05), (FOOTING + eaveY) / 2, z + (z ? 0.05 : -0.05)], [0.16, eaveY - FOOTING, 0.16], TRIM, 0.92 + R() * 0.12);
  }
  batch.add([LENGTH / 2, eaveY - 0.08, -0.075], [LENGTH + 0.1, 0.16, 0.03], TRIM, 0.95);
  batch.add([LENGTH / 2, eaveY - 0.08, WIDTH + 0.075], [LENGTH + 0.1, 0.16, 0.03], TRIM, 0.85);

  // fieldstone footing, stone by stone
  const footing = (x0: number, z0: number, x1: number, z1: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / len;
    const uz = (z1 - z0) / len;
    let s = 0;
    while (s < len) {
      const l = Math.min(len - s, 0.35 + R() * 0.5);
      const m = s + l / 2;
      const hgt = FOOTING + 0.02 - R() * 0.05;
      batch.add(
        [x0 + ux * m, hgt / 2 - 0.02, z0 + uz * m],
        [Math.abs(ux) * (l - 0.02) + Math.abs(uz) * 0.3, hgt, Math.abs(uz) * (l - 0.02) + Math.abs(ux) * 0.3],
        pick(STONE, R),
        0.85 + R() * 0.3,
      );
      s += l;
    }
  };
  footing(0, -0.04, LENGTH, -0.04);
  footing(0, WIDTH + 0.04, LENGTH, WIDTH + 0.04);
  footing(-0.04, 0, -0.04, WIDTH);
  footing(LENGTH + 0.04, 0, LENGTH + 0.04, WIDTH);

  /* ----- roof: two slopes of shingle courses over rafters ----- */
  const slopeLen = Math.hypot(WIDTH / 2 + EAVE, (RISE * (WIDTH / 2 + EAVE)) / (WIDTH / 2));
  const pitch = Math.atan2(RISE, WIDTH / 2);
  const X = new THREE.Vector3(1, 0, 0);
  for (const side of [-1, 1]) {
    // side -1: slope facing the painter (toward -z)
    const N = new THREE.Vector3(0, Math.cos(pitch), side * Math.sin(pitch));
    const Zb = new THREE.Vector3().crossVectors(X, N); // along the slope
    const down = Zb.clone().multiplyScalar(Zb.y < 0 ? 1 : -1);
    const top = new THREE.Vector3(LENGTH / 2, ridge, WIDTH / 2);
    // sheathing
    batch.add([0, 0, 0], [LENGTH + 2 * RAKE, 0.04, slopeLen], '#5c5650', 0.9, basisMatrix(X, N, Zb, top.clone().addScaledVector(down, slopeLen / 2)));
    const COURSE = 0.34;
    const courses = Math.ceil(slopeLen / COURSE);
    for (let c = 0; c < courses; c++) {
      const d0 = c * COURSE;
      const depth = Math.min(COURSE + 0.05, slopeLen - d0);
      let x = -RAKE;
      while (x < LENGTH + RAKE - 1e-3) {
        const len = Math.min(LENGTH + RAKE - x, 0.9 + R() * 1.6);
        const at = top
          .clone()
          .addScaledVector(down, d0 + depth / 2)
          .addScaledVector(N, 0.035 + (c % 2) * 0.01);
        at.x = x + len / 2;
        batch.add([0, 0, 0], [len - 0.006, 0.03, depth], pick(SHINGLE, R), 0.86 + R() * 0.26, basisMatrix(X, N, Zb, at));
        x += len;
      }
    }
    // rake boards on both gables
    for (const gxr of [-RAKE, LENGTH + RAKE]) {
      const at = top.clone().addScaledVector(down, slopeLen / 2).addScaledVector(N, -0.05);
      at.x = gxr;
      batch.add([0, 0, 0], [0.05, 0.15, slopeLen], TRIM, 0.9, basisMatrix(X, N, Zb, at));
    }
  }
  batch.add([LENGTH / 2, ridge + 0.05, WIDTH / 2], [LENGTH + 2 * RAKE, 0.05, 0.22], '#5d5955', 1);

  /* ----- brick chimney on the ridge near the gable ----- */
  const chX = 1.05;
  const chBase = ridge - 0.35;
  for (let i = 0; i < 17; i++) {
    const y = chBase + i * 0.075;
    const w = 0.56 - (i % 2) * 0.012;
    batch.add([chX, y + 0.035, WIDTH / 2], [w, 0.068, w], pick(BRICK, R), 0.85 + R() * 0.3);
  }
  batch.add([chX, chBase + 17 * 0.075 + 0.035, WIDTH / 2], [0.68, 0.07, 0.68], '#5a3b30', 0.9);
  batch.add([chX, chBase + 17 * 0.075 + 0.1, WIDTH / 2], [0.5, 0.07, 0.5], '#6f3f30', 0.9);
  batch.add([chX, chBase + 17 * 0.075 + 0.14, WIDTH / 2], [0.3, 0.02, 0.3], '#191614', 1);

  /* ----- floor, and what shows through the open door ----- */
  batch.add([LENGTH / 2, FOOTING - 0.03, WIDTH / 2], [LENGTH - 0.1, 0.06, WIDTH - 0.1], '#4c3d2c', 0.8);
  batch.add([LENGTH / 2, eaveY + 0.02, WIDTH / 2], [LENGTH - 0.1, 0.04, WIDTH - 0.1], '#3a3027', 0.8); // loft ceiling keeps the room dark
  for (let i = 0; i < 3; i++) {
    const bx = 2.6 + i * 1.5;
    batch.add([bx, FOOTING + 0.42, 3.3], [0.32, 0.05, 2.6], '#5a4630', 0.8 + R() * 0.2); // bench
    batch.add([bx, FOOTING + 0.21, 2.2], [0.28, 0.42, 0.05], '#4a3a28', 0.8);
    batch.add([bx, FOOTING + 0.21, 4.4], [0.28, 0.42, 0.05], '#4a3a28', 0.8);
  }
  // entry partition behind the door and deep shade behind the panes: the room reads dark from outside, as painted
  batch.add([door.x1 + 0.45, (FOOTING + eaveY) / 2, 1.5], [0.05, eaveY - FOOTING, 3.0], '#231d18', 1);
  batch.add([(0.12 + door.x1 + 0.45) / 2, (FOOTING + eaveY) / 2, 3.0], [door.x1 + 0.45 - 0.12, eaveY - FOOTING, 0.05], '#1d1814', 1);
  for (const o of windows) batch.add([(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, 0.45], [o.x1 - o.x0 + 0.5, o.y1 - o.y0 + 0.5, 0.03], '#1f1a16', 1);
  for (const o of backWindows) batch.add([(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, WIDTH - 0.45], [o.x1 - o.x0 + 0.5, o.y1 - o.y0 + 0.5, 0.03], '#1f1a16', 1);
  batch.build(a, 'schoolhouse:carpentry', school);
  a.limb('schoolhouse:stove', [1.05, FOOTING, WIDTH / 2], [1.05, FOOTING + 0.85, WIDTH / 2], 0.24, 0.2, '#1f1d1c', school);
  a.limb('schoolhouse:stovepipe', [1.05, FOOTING + 0.85, WIDTH / 2], [1.05, eaveY, WIDTH / 2], 0.06, 0.06, '#2a2725', school);

  /* ----- door: frame, open leaf, stone step ----- */
  const doorG = new THREE.Group();
  doorG.name = 'schoolhouse:door';
  school.add(doorG);
  const FRAME = '#8f897d';
  a.box('door:jamb-anchor', [jamb, (door.y0 + door.y1) / 2, -0.05], [0.14, door.y1 - door.y0 + 0.14, 0.1], FRAME, doorG);
  a.box('door:jamb-near', [door.x0 - 0.07, (door.y0 + door.y1) / 2, -0.05], [0.14, door.y1 - door.y0 + 0.14, 0.1], FRAME, doorG);
  a.box('door:head', [(door.x0 + door.x1) / 2, door.y1 + 0.07, -0.055], [door.x1 - door.x0 + 0.34, 0.14, 0.11], FRAME, doorG);
  a.box('door:sill', [(door.x0 + door.x1) / 2, door.y0 - 0.02, -0.02], [door.x1 - door.x0, 0.05, 0.2], '#6e675c', doorG);
  const leaf = new THREE.Group();
  leaf.position.set(door.x0, 0, 0.02);
  leaf.rotation.y = -1.25; // swung into the room
  doorG.add(leaf);
  const lw = door.x1 - door.x0;
  a.box('door:leaf', [lw / 2, (door.y0 + door.y1) / 2, 0], [lw, door.y1 - door.y0, 0.04], '#33271e', leaf);
  for (const y of [door.y0 + 0.3, door.y0 + 1.05, door.y1 - 0.3]) a.box('door:batten', [lw / 2, y, 0.03], [lw - 0.06, 0.1, 0.025], '#2a2019', leaf);
  a.box('door:step', [(door.x0 + door.x1) / 2, 0.12, -0.45], [1.5, 0.24, 0.75], '#8d887e', doorG);
  a.box('door:step-low', [(door.x0 + door.x1) / 2 + 0.1, 0.03, -1.0], [1.1, 0.1, 0.5], '#7d786f', doorG);
  a.mark('gate', doorG, school.localToWorld(new THREE.Vector3(hit.x, hit.y, FRAME_FACE - 0.005)));

  /* ----- windows: open sashes with muntins, curtain, one shutter folded back ----- */
  const windowAt = (o: Opening, z: number, out: number, shutter: boolean, name: string): void => {
    const g = new THREE.Group();
    g.name = name;
    school.add(g);
    const w = o.x1 - o.x0;
    const h = o.y1 - o.y0;
    const xc = (o.x0 + o.x1) / 2;
    const yc = (o.y0 + o.y1) / 2;
    const zf = z + out * 0.05;
    a.box(`${name}:jamb-a`, [o.x0 - 0.05, yc, zf], [0.1, h + 0.1, 0.1], FRAME, g);
    a.box(`${name}:jamb-b`, [o.x1 + 0.05, yc, zf], [0.1, h + 0.1, 0.1], FRAME, g);
    a.box(`${name}:head`, [xc, o.y1 + 0.05, zf], [w + 0.26, 0.1, 0.11], FRAME, g);
    a.box(`${name}:sill`, [xc, o.y0 - 0.04, z + out * 0.08], [w + 0.3, 0.07, 0.18], FRAME, g);
    // sashes set back in the wall: muntin bars are real, the panes are open air
    const zs = z - out * 0.02;
    a.box(`${name}:meeting-rail`, [xc, yc, zs], [w, 0.05, 0.04], '#d9d4c6', g);
    for (const fx2 of [1 / 3, 2 / 3]) a.box(`${name}:mullion`, [o.x0 + w * fx2, yc, zs], [0.025, h, 0.03], '#d9d4c6', g);
    for (const fy of [0.25, 0.75]) a.box(`${name}:bar`, [xc, o.y0 + h * fy, zs], [w, 0.025, 0.03], '#d9d4c6', g);
    // muslin half-curtain behind the upper sash, dark room below
    a.box(`${name}:curtain`, [xc, o.y0 + h * 0.74, z - out * 0.1], [w, h * 0.5, 0.015], '#d6d3c4', g);
    if (shutter) {
      const sx = o.x0 - 0.1 - w * 0.48;
      a.box(`${name}:shutter`, [sx + w * 0.24, yc, z + out * 0.085], [w * 0.48, h, 0.035], '#b5502e', g).position.z = z + out * 0.1;
      for (const fy of [0.12, 0.5, 0.88]) a.box(`${name}:shutter-batten`, [sx + w * 0.24, o.y0 + h * fy, z + out * 0.125], [w * 0.44, 0.07, 0.02], '#9c4126', g);
    }
  };
  windows.forEach((o, i) => windowAt(o, 0, -1, true, `schoolhouse:window-${i + 1}`));
  backWindows.forEach((o, i) => windowAt(o, WIDTH, 1, false, `schoolhouse:back-window-${i + 1}`));

  /* ----- far gable: lean-to woodshed and the winter's logs ----- */
  const shed = new THREE.Group();
  shed.name = 'schoolhouse:woodshed';
  school.add(shed);
  const sb = new BoxBatch();
  const GREY = ['#7d776c', '#8a8377', '#6f6a61', '#948c7c'];
  const sx0 = LENGTH + 0.1;
  const sx1 = LENGTH + 1.9;
  const sz0 = 1.4;
  const sz1 = 5.0;
  for (let z = sz0; z < sz1 - 0.01; z += 0.2) sb.add([sx1, 0.95, z + 0.1], [0.03, 1.9, 0.185], pick(GREY, R), 0.85 + R() * 0.3);
  for (let x = sx0; x < sx1 - 0.01; x += 0.2) sb.add([x + 0.1, 1.05, sz1], [0.185, 2.1 - (x - sx0) * 0.12, 0.03], pick(GREY, R), 0.85 + R() * 0.3);
  const shedN = new THREE.Vector3(0.14, 0.99, 0).normalize();
  const shedZ = new THREE.Vector3(0, 0, 1);
  const shedX = new THREE.Vector3().crossVectors(shedN, shedZ);
  sb.add([0, 0, 0], [2.2, 0.05, sz1 - sz0 + 0.4], '#6a6560', 0.95, basisMatrix(shedX, shedN, shedZ, new THREE.Vector3((sx0 + sx1) / 2, 2.12, (sz0 + sz1) / 2)));
  sb.build(a, 'schoolhouse:woodshed-boards', shed);
  for (const [x, z] of [
    [sx1, sz0],
    [sx1, sz1],
  ]) a.limb('woodshed:post', [x, 0, z], [x, 1.98, z], 0.06, 0.05, '#6b6457', shed);
  // stacked split logs, ends toward the open side
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i < 9 - (row % 2); i++) {
      const z = sz0 + 0.5 + i * 0.3 + (row % 2) * 0.15;
      const y = 0.12 + row * 0.2;
      const r = 0.09 + R() * 0.03;
      a.limb('woodshed:log', [sx0 + 0.15, y, z], [sx0 + 1.1 + R() * 0.25, y, z], r, r, pick(['#7a6248', '#8a7256', '#6c553e', '#9a8263'], R), shed);
    }
  }
  // chopping block and an axe left in it
  a.limb('woodshed:block', [sx1 + 0.9, 0, 2.2], [sx1 + 0.9, 0.45, 2.2], 0.26, 0.24, '#8a7256', shed);
  a.limb('woodshed:axe-haft', [sx1 + 0.9, 0.45, 2.2], [sx1 + 1.25, 1.05, 2.3], 0.02, 0.018, '#a48a62', shed);
  a.box('woodshed:axe-head', [sx1 + 0.93, 0.5, 2.21], [0.06, 0.14, 0.18], '#3b3a3c', shed);

  /* ----- roof anchor on the ridge end ----- */
  const roofPoint: V3 = [-RAKE, ridge + ROOF_T, WIDTH / 2];
  a.mark('school-roof', school, school.localToWorld(new THREE.Vector3(...roofPoint)));

  /* ----- trodden yard and the footpath (the painted ochre band, continued out of frame) ----- */
  const w = (lx: number, lz: number): [number, number] => [cx + lx * fx + lz * gx, cz + lx * fz + lz * gz];
  const doorMid = (door.x0 + door.x1) / 2;
  a.path('school-yard', [w(LENGTH - 0.5, -2.2), w(doorMid + 1.5, -2.0), w(doorMid, -1.6), w(-1.5, -2.2), w(-3.5, -0.5)], 3.2, '#9d7350');
  const p0 = w(doorMid, -1.4);
  a.path('footpath', [p0, [p0[0] + 3.4, p0[1] + 3.6], [11.5, -18.6], [15.5, -16.4], [19.5, -15.6], [24, -16.5]], 0.9, '#a77a52');
}

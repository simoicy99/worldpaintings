import * as THREE from 'three';
import { BAKED, CAL, PAL, TILES, onGround, rgb } from './calib';
import { Geo } from './geo';
import { registered } from './figures';
import { type Navigation, ISLAND, curbX, groundY } from './layout';
import { paintMaterial } from './paint';
import type { GroundBuild } from './ground';
import type { Textures } from './assets';

/**
 * The gas lamp.  The cast-iron post is a lathe whose radius is read row by row
 * from the canvas (base drum, rings, vase, thin shaft); the ladder arm and the
 * four-sided lantern with its glazing bars, band, roof and finial are modelled,
 * and the painter's greens are projected through the whole thing so it reads the
 * same from every side.  Other lamps along the streets are the same casting.
 */
export interface LampSet {
  group: THREE.Group;
  materials: THREE.Material[];
  foot: THREE.Vector3;
}

export function buildLamps(tex: Textures, ground: GroundBuild, { addObstacle, canStand }: Navigation): LampSet {
  const group = new THREE.Group();
  group.name = 'lamps';
  const foot = onGround(BAKED.lamp.foot[0], BAKED.lamp.foot[1], 0);
  const D = -foot.z;
  const k = D / CAL.f; // metres per canvas pixel at the lamp
  const axisX = ((BAKED.lamp.axis - CAL.cx) / CAL.f) * D;
  const H = (row: number): number => CAL.eye - (row - CAL.yh) * k;
  const at = (dx: number, row: number, dz = 0): THREE.Vector3 => new THREE.Vector3(axisX + dx * k, H(row), -D + dz * k);

  const green = rgb(PAL.lampGreen);
  const greenLit = rgb(PAL.lampGreen, 1.25);
  const greenDark = rgb(PAL.lampGreen, 0.7);
  const glass = rgb([198, 216, 204]);
  const glassTop = rgb([214, 226, 214]);
  const g = new Geo();

  // post: lathe from the measured profile
  const prof = (BAKED.lamp.profile as number[][]).map(([row, r]) => [row, row < 560 ? Math.max(r, 8.6) : Math.max(r, 9.5)]);
  const rings: THREE.Vector3[][] = [];
  const cols: THREE.Color[] = [];
  const SEG = 14;
  for (const [row, r] of prof) {
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < SEG; j++) {
      const a = (j / SEG) * Math.PI * 2;
      ring.push(at(Math.cos(a) * r, row, Math.sin(a) * r));
    }
    rings.push(ring);
    cols.push(row > 700 ? green : greenLit.clone().lerp(green, 0.5));
  }
  // foot plinth on the pavement
  const last = prof[prof.length - 1];
  const footRing: THREE.Vector3[] = [];
  for (let j = 0; j < SEG; j++) {
    const a = (j / SEG) * Math.PI * 2;
    footRing.push(new THREE.Vector3(axisX + Math.cos(a) * (last[1] + 4) * k, -0.02, -D + Math.sin(a) * (last[1] + 4) * k));
  }
  rings.push(footRing);
  cols.push(greenDark);
  g.rings(rings, green, true, true, cols);

  // ladder arm with its upturned end (canvas rows 143-158, out to x = 924)
  g.tube([at(0, 150.5), at(60, 150.5), at(93, 150.5), at(97, 147), at(98, 138)], [7, 6.5, 6.5, 6, 5].map((r) => r * k), green, 8, true, true, 1, new THREE.Vector3(0, 1, 0));
  g.tube([at(-14, 150.5), at(0, 150.5)], 6.5 * k, green, 8);

  // lantern: cradle, tapering glass, band, roof, finial.  Square, turned a little as the painter saw it.
  const turn = THREE.MathUtils.degToRad(12);
  const corner = (half: number, row: number, i: number): THREE.Vector3 => {
    const a = turn + Math.PI / 4 + (i * Math.PI) / 2;
    return at(Math.cos(a) * half * Math.SQRT2, row, Math.sin(a) * half * Math.SQRT2);
  };
  const cradle: THREE.Vector3[][] = [];
  for (const [row, r] of [[150, 9], [138, 12], [128, 16], [112, 22], [108, 24]] as [number, number][]) {
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < 8; j++) {
      const a = turn + Math.PI / 4 + (j / 8) * Math.PI * 2;
      ring.push(at(Math.cos(a) * r * 1.2, row, Math.sin(a) * r * 1.2));
    }
    cradle.push(ring);
  }
  cradle.reverse();
  g.rings(cradle, green, true, true);
  const yb = 110;
  const yt = 44;
  const hb = 22;
  const ht = 45;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const n = corner(1, 80, i).add(corner(1, 80, j)).sub(at(0, 80).multiplyScalar(2)).setY(0).normalize();
    // glass pane
    g.quad(corner(hb, yb, i), corner(hb, yb, j), corner(ht, yt, j), corner(ht, yt, i), glass, n, undefined, glassTop);
    // glazing bars and the top band
    g.tube([corner(hb, yb, i), corner(ht, yt, i)], 2.6 * k, greenDark, 5, false, false);
    g.tube([corner(hb + 1, yb, i), corner(hb + 1, yb, j)], 2.4 * k, greenDark, 5, false, false);
    g.quad(corner(ht + 2, yt, i), corner(ht + 2, yt, j), corner(ht + 2, 30, j), corner(ht + 2, 30, i), green, n, undefined, greenLit);
    // mid rail seen on the canvas
    g.tube([corner(34, 77, i), corner(34, 77, j)], 1.6 * k, greenDark, 4, false, false);
    // roof slope up to the vent
    g.quad(corner(ht - 6, 30, i), corner(ht - 6, 30, j), corner(6, -32, j), corner(6, -32, i), greenDark, n.clone().setY(0.8).normalize(), undefined, green);
  }
  g.quad(corner(ht + 2, 30, 0), corner(ht + 2, 30, 1), corner(ht + 2, 30, 2), corner(ht + 2, 30, 3), greenDark, new THREE.Vector3(0, 1, 0));
  g.quad(corner(ht + 2, yt, 0), corner(ht + 2, yt, 1), corner(ht + 2, yt, 2), corner(ht + 2, yt, 3), greenDark, new THREE.Vector3(0, -1, 0));
  g.quad(corner(hb, yb, 0), corner(hb, yb, 1), corner(hb, yb, 2), corner(hb, yb, 3), greenDark, new THREE.Vector3(0, -1, 0));
  g.tube([at(0, -30), at(0, -40), at(0, -46), at(0, -56)], [7, 9, 5, 2].map((r) => r * k), greenDark, 8);
  // burner
  g.tube([at(0, 108), at(0, 86)], 2.2 * k, greenDark, 5);
  g.blobby(at(0, 78), 3.4 * k, 7 * k, 3.4 * k, rgb([236, 226, 190]), 6, 4);

  const mat = paintMaterial({ tex, plate: tex.lamp, box: TILES.lamp.box, mode: 'through', attr: true, vertexColors: true, light: 0.5, backDim: 0.94, brush: 0.1, brushScale: 3 });
  const geo = registered(g.build());
  const hero = new THREE.Mesh(geo, mat);
  hero.name = 'lamp';
  hero.castShadow = true;
  hero.matrixAutoUpdate = false;
  group.add(hero);
  ground.blob(axisX, -D, 0.34, 0.34, 0.5);
  addObstacle(axisX, -D, 0.24);

  // the same casting along the other pavements (the canvas shows two of them in the distance)
  const spots: [number, number][] = [
    [ISLAND.c[0], ISLAND.c[1]],
    [-27.5, -52],
    [9.3, -32.6],
    [curbX(20) + 0.32, 20],
    [curbX(49) + 0.32, 49],
    [curbX(80) + 0.32, 80],
    [-13.2, 16],
    [-11.5, 52],
    [34, -8.4],
    [62, 1.6],
  ];
  let i = 0;
  for (const [x, z] of spots) {
    if (!canStand(x, z)) continue;
    const m = new THREE.Mesh(geo, mat);
    m.name = 'lamp:' + ++i;
    m.position.set(x - axisX, groundY(x, z), z + D);
    m.rotation.y = i * 1.3;
    // rotate about the lamp's own axis, not the world origin
    m.position.add(new THREE.Vector3(axisX, 0, -D).sub(new THREE.Vector3(axisX, 0, -D).applyAxisAngle(new THREE.Vector3(0, 1, 0), m.rotation.y)));
    m.castShadow = false;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    group.add(m);
    ground.blob(x, z, 0.34, 0.34, 0.45, groundY(x, z));
    addObstacle(x, z, 0.24);
  }
  return { group, materials: [mat], foot };
}

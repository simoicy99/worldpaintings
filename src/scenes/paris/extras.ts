import * as THREE from 'three';
import { ROAD_Y, rgb } from './calib';
import { Geo } from './geo';
import { type FarSpot, registered } from './figures';
import { type Navigation, groundY } from './layout';
import { paintMaterial } from './paint';
import type { GroundBuild } from './ground';
import type { Textures } from './assets';

/**
 * Street life around the hero group: the cab cropped by the left edge of the
 * canvas (body, lamps, spoked red wheels, shafts, horse), a second cab in front
 * of the wedge, and a few of the painter's own walkers re-posed in the streets
 * he did not paint so that turning round does not empty the city.
 */
export interface ExtrasSet {
  group: THREE.Group;
  materials: THREE.Material[];
}

function wheel(g: Geo, c: THREE.Vector3, r: number, col: THREE.Color, hub: THREE.Color): void {
  const n = 22;
  const path: THREE.Vector3[] = [];
  for (let i = 0; i <= n + 1; i++) {
    const a = (i / n) * Math.PI * 2;
    path.push(new THREE.Vector3(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, c.z));
  }
  g.tube(path, 0.032, col, 6, false, false, 1.25, new THREE.Vector3(0, 0, 1));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.13;
    g.tube([c.clone(), new THREE.Vector3(c.x + Math.cos(a) * (r - 0.02), c.y + Math.sin(a) * (r - 0.02), c.z)], [0.02, 0.013], col, 5, false, false);
  }
  g.tube([c.clone().setZ(c.z - 0.07), c.clone().setZ(c.z + 0.07)], [0.06, 0.05], hub, 8);
}

function horse(g: Geo, x: number, z: number, col: THREE.Color): void {
  const y0 = ROAD_Y;
  const P = (dx: number, y: number, dz = 0): THREE.Vector3 => new THREE.Vector3(x + dx, y0 + y, z + dz);
  const dark = col.clone().multiplyScalar(0.7);
  // barrel, neck, head (facing -x)
  g.tube([P(1.0, 1.24), P(0.78, 1.3), P(0.2, 1.24), P(-0.45, 1.29), P(-0.8, 1.34), P(-1.0, 1.38)], [0.2, 0.33, 0.36, 0.35, 0.3, 0.2], col, 14, true, true, 0.8);
  g.tube([P(-0.8, 1.36), P(-1.08, 1.64), P(-1.26, 1.88)], [0.27, 0.2, 0.13], col, 12, false, true, 0.62);
  g.tube([P(-1.2, 1.9), P(-1.4, 1.78), P(-1.6, 1.58), P(-1.66, 1.5)], [0.11, 0.105, 0.075, 0.055], col, 10, true, true, 0.78);
  for (const s of [-1, 1]) g.tube([P(-1.2, 1.96, s * 0.07), P(-1.18, 2.08, s * 0.08)], [0.035, 0.012], dark, 5);
  // mane and tail
  g.tube([P(-0.86, 1.56), P(-1.06, 1.74), P(-1.2, 1.94)], [0.05, 0.05, 0.03], dark, 6, true, true, 0.5);
  g.tube([P(0.98, 1.3), P(1.1, 1.1), P(1.12, 0.7), P(1.08, 0.5)], [0.045, 0.06, 0.05, 0.02], dark, 6);
  // legs: one fore and one hind advanced, as in a walk
  const leg = (dx: number, dz: number, swing: number): void => {
    g.tube([P(dx, 1.12, dz), P(dx + swing * 0.5, 0.66, dz), P(dx + swing * 0.7, 0.32, dz), P(dx + swing, 0.05, dz)], [0.14, 0.075, 0.05, 0.055], col, 8);
    g.tube([P(dx + swing, 0.07, dz), P(dx + swing - 0.03, 0.0, dz)], [0.05, 0.06], dark, 7);
  };
  leg(-0.68, 0.14, -0.22);
  leg(-0.66, -0.14, 0.1);
  leg(0.7, 0.15, 0.16);
  leg(0.72, -0.15, -0.14);
  // collar and saddle pad of the harness
  g.tube([P(-0.84, 1.08), P(-0.78, 1.62)], [0.27, 0.2], dark, 10, false, false, 0.75);
}

export function buildExtras(
  tex: Textures,
  ground: GroundBuild,
  figures: Record<string, THREE.Object3D>,
  umbrellas: Record<string, THREE.Object3D>,
  farSpots: FarSpot[],
  { addObstacle, canStand }: Navigation,
): ExtrasSet {
  const group = new THREE.Group();
  group.name = 'extras';
  const plain = paintMaterial({ tex, vertexColors: true, brush: 0.2, brushScale: 1.7 });
  const cabMat = plain; // the painted cab is mostly hidden by the pair's umbrella; this one is fully authored

  // ---- the cab at the left edge (canvas x 108-258, wheel centre (200, 668), 15.2 m out) ----
  const cab = new THREE.Group();
  cab.name = 'cab';
  {
    const g = new Geo();
    const body = rgb([44, 58, 82]);
    const bodyTop = rgb([62, 78, 102]);
    const black = rgb([30, 32, 38]);
    const red = rgb([166, 76, 60]);
    const X = new THREE.Vector3(1, 0, 0);
    const Y = new THREE.Vector3(0, 1, 0);
    const Z = new THREE.Vector3(0, 0, 1);
    const z0 = -16.25;
    const w = 1.05;
    g.box(new THREE.Vector3(-8.86, 0.78, z0), X, Y, Z, 1.54, 0.72, w, body, false, bodyTop); // lower body
    g.box(new THREE.Vector3(-8.78, 1.5, z0 + 0.03), X, Y, Z, 1.38, 0.5, w - 0.06, black, false, body); // upper body with windows
    g.box(new THREE.Vector3(-8.9, 2.0, z0 - 0.04), X, Y, Z, 1.62, 0.06, w + 0.08, black); // roof
    for (const zz of [z0 - 0.004, z0 + w + 0.004]) {
      g.quad(new THREE.Vector3(-8.5, 1.56, zz), new THREE.Vector3(-7.72, 1.56, zz), new THREE.Vector3(-7.72, 1.94, zz), new THREE.Vector3(-8.5, 1.94, zz), rgb([120, 134, 146]), new THREE.Vector3(0, 0, zz > z0 ? 1 : -1));
    }
    g.box(new THREE.Vector3(-9.55, 1.28, z0 + 0.1), X, Y, Z, 0.7, 0.14, w - 0.2, black); // driver's seat
    g.box(new THREE.Vector3(-9.62, 0.72, z0 + 0.14), X, Y, Z, 0.16, 0.56, w - 0.28, black); // footboard
    for (const s of [0, 1]) {
      const zz = z0 + (s ? w + 0.1 : -0.1);
      wheel(g, new THREE.Vector3(-7.75, ROAD_Y + 0.6, zz), 0.6, red, black);
      wheel(g, new THREE.Vector3(-9.2, ROAD_Y + 0.43, zz), 0.43, red, black);
      g.tube([new THREE.Vector3(-9.5, 0.92, z0 + (s ? w - 0.1 : 0.1)), new THREE.Vector3(-10.6, 1.0, z0 + (s ? w - 0.16 : 0.16)), new THREE.Vector3(-12.5, 1.06, z0 + (s ? w - 0.16 : 0.16))], 0.028, black, 6); // shafts
      g.tube([new THREE.Vector3(-8.84, 1.72, zz), new THREE.Vector3(-8.84, 1.9, zz)], [0.05, 0.06], rgb([170, 150, 96]), 6); // carriage lamps
    }
    g.tube([new THREE.Vector3(-7.75, ROAD_Y + 0.6, z0 - 0.1), new THREE.Vector3(-7.75, ROAD_Y + 0.6, z0 + w + 0.1)], 0.035, black, 6); // axles
    g.tube([new THREE.Vector3(-9.2, ROAD_Y + 0.43, z0 - 0.1), new THREE.Vector3(-9.2, ROAD_Y + 0.43, z0 + w + 0.1)], 0.035, black, 6);
    const m = new THREE.Mesh(registered(g.build()), cabMat);
    m.name = 'cab:body';
    m.castShadow = true;
    cab.add(m);
    const gh = new Geo();
    horse(gh, -11.85, z0 + w / 2, rgb([74, 58, 50]));
    const hm = new THREE.Mesh(registered(gh.build()), plain);
    hm.name = 'cab:horse';
    hm.castShadow = true;
    cab.add(hm);
    // the driver (lofted from the canvas) rides on the seat
    const driver = figures.driver;
    if (driver) {
      cab.add(driver);
      // the pair's umbrella hides him below the chest on the canvas: lap, legs and box coat are authored
      const gd = new Geo();
      const coat = rgb([34, 40, 50]);
      gd.blobby(new THREE.Vector3(-9.1, 1.66, -15.56), 0.2, 0.3, 0.21, coat, 10, 6);
      gd.tube([new THREE.Vector3(-9.12, 1.5, -15.46), new THREE.Vector3(-9.5, 1.46, -15.44), new THREE.Vector3(-9.56, 1.0, -15.44)], [0.1, 0.085, 0.07], coat, 8);
      gd.tube([new THREE.Vector3(-9.12, 1.5, -15.68), new THREE.Vector3(-9.5, 1.46, -15.7), new THREE.Vector3(-9.56, 1.0, -15.7)], [0.1, 0.085, 0.07], coat, 8);
      const dm = new THREE.Mesh(registered(gd.build()), plain);
      dm.name = 'cab:driver-lap';
      cab.add(dm);
    }
    group.add(cab);
    ground.blob(-8.4, z0 + w / 2, 1.5, 1.0, 0.5, ROAD_Y);
    ground.blob(-11.9, z0 + w / 2, 1.2, 0.6, 0.42, ROAD_Y);
    addObstacle(-8.4, z0 + w / 2, 1.2);
    addObstacle(-10.6, z0 + w / 2, 0.8);
    addObstacle(-11.9, z0 + w / 2, 0.95);
  }

  // ---- re-posed copies -------------------------------------------------------------
  const copy = (src: THREE.Object3D[], pivot: [number, number], to: [number, number], turnDeg: number, name: string, blob = 0.42, obstacle = 0.42): void => {
    if (!canStand(to[0], to[1])) return;
    const G = new THREE.Group();
    G.name = name;
    for (const s of src) {
      s.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const c = new THREE.Mesh(m.geometry, m.material);
        c.name = name + ':' + m.name;
        G.add(c);
      });
    }
    const gy = groundY(to[0], to[1]);
    const rot = THREE.MathUtils.degToRad(turnDeg);
    const c = new THREE.Vector3(pivot[0], 0, pivot[1]);
    G.rotation.y = rot;
    G.position.copy(new THREE.Vector3(to[0], gy - ROAD_Y, to[1]).sub(c.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rot)));
    G.updateMatrix();
    G.updateMatrixWorld(true);
    G.traverse((o) => {
      o.matrixAutoUpdate = false;
    });
    group.add(G);
    ground.blob(to[0], to[1], blob, blob * 0.75, 0.4, gy);
    if (obstacle > 0) addObstacle(to[0], to[1], obstacle);
  };
  const has = (k: string): boolean => figures[k] !== undefined;
  // pivots are where each original stands (see baked depths)
  const walker = has('walker') ? [figures.walker, umbrellas.walker] : [];
  const pair = has('pair') ? [figures.pair, umbrellas.pair] : [];
  const lady = has('cwoman') ? [figures.cwoman, umbrellas.cwoman] : [];
  if (walker.length) {
    copy(walker, [-1.02, -6.12], [-6.5, 14], 160, 'walker-south');
    copy(walker, [-1.02, -6.12], [3.2, 38], 12, 'walker-south-2');
    copy(walker, [-1.02, -6.12], [24, -11.5], -70, 'walker-east');
    copy(walker, [-1.02, -6.12], [-34, -18], 95, 'walker-west');
  }
  if (pair.length) {
    copy(pair, [-3.78, -6.2], [-9.5, 31], 175, 'pair-south', 0.6, 0.6);
    copy(pair, [-3.78, -6.2], [46, -4], 80, 'pair-east', 0.6, 0.6);
  }
  if (lady.length) {
    copy(lady, [-4.95, -16.58], [0.4, 24], 20, 'lady-south');
    copy(lady, [-4.95, -16.58], [-24, -40], 140, 'lady-west');
    copy(lady, [-4.95, -16.58], [15.5, -18], -120, 'lady-north');
  }
  // the canvas's distant walkers: nearer figures re-posed on the measured spots
  const turns = [150, 25, -105, 70, 205, -35, 120, -160, 60, 0, -80, 170, 95];
  let horseSpot: FarSpot | undefined;
  farSpots.forEach((f, i) => {
    if (f.name === 'horse') {
      horseSpot = f;
      return;
    }
    const src = f.name === 'women' || i % 3 === 1 ? lady : walker;
    const pivot: [number, number] = src === lady ? [-4.95, -16.58] : [-1.02, -6.12];
    if (src.length) copy(src, pivot, [f.x, f.z], turns[i % turns.length], 'far-' + f.name + '-' + i, 0.42, 0.4);
  });
  // a second cab crosses in front of the wedge where the canvas shows a horse and a cab body
  {
    const hx = horseSpot?.x ?? -8.4;
    const hz = horseSpot?.z ?? -40.1;
    const far = new THREE.Group();
    far.name = 'cab-far';
    cab.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.name.startsWith('cab:')) far.add(new THREE.Mesh(m.geometry, m.material));
    });
    const rot = THREE.MathUtils.degToRad(60);
    const c = new THREE.Vector3(-8.4, 0, -15.72);
    const centre = new THREE.Vector3(hx + 1.73, 0, hz - 3.0);
    far.rotation.y = rot;
    far.position.copy(centre.clone().sub(c.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rot)));
    far.updateMatrix();
    group.add(far);
    ground.blob(centre.x, centre.z, 1.7, 1.5, 0.4, ROAD_Y);
    ground.blob(hx, hz, 1.0, 1.0, 0.36, ROAD_Y);
    addObstacle(centre.x, centre.z, 1.3);
    addObstacle(hx, hz, 1.1);
  }
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    o.updateMatrix();
  });
  return { group, materials: [plain] };
}

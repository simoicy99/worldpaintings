/**
 * Local visual QA for the atelier (not part of the site build: only qa.html imports it).
 * Open /src/atelier/qa/qa.html?w=snap under `npm run dev`; renders a grid of fixed views.
 */
import * as THREE from 'three';
import { makeAtelier, type AtelierSpec } from '../index';

const px = (pts: number[], w: number, h: number): [number, number][] => {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i += 2) out.push([pts[i] / w, pts[i + 1] / h]);
  return out;
};

const SPECS: Record<string, AtelierSpec> = {
  // the moonwatchers spruce stand and far firs (same positions, heights, colours) on a bare ledge
  pines: {
    id: 'moonwatchers',
    eye: 1.6,
    fov: 44,
    pitch: 3,
    kind: 'outdoor',
    sky: ['#6e6378', '#c8a08a', '#6a5a50'],
    floor: ['#5e5140', '#3c3226'],
    horizon: 0.62,
    range: 14,
    depth: 200,
    cast: [-0.4, 0.5, -0.6],
    build(a) {
      const stand: Array<[number, number, number]> = [
        [-7.4, -0.4, 12], [-8.0, -3.6, 13.5], [-7.6, -7.4, 11], [-9.6, -5.6, 14], [-9.4, 1.6, 12.5],
        [-2.9, 3.4, 11.5], [2.7, 4.6, 12.5], [-3.3, 7.3, 13], [3.0, 8.8, 11], [-1.4, 12.3, 12], [1.6, 12.6, 9.5],
      ];
      stand.forEach(([x, z, h], i) => a.tree(`spruce-stand:${i + 1}`, x, z, h, '#3d4634', 'pine'));
      const firs: Array<[number, number, number]> = [
        [7.6, -2.5, 6], [9.6, -5.0, 7], [8.3, 1.6, 6.5], [11.6, -1.0, 8], [10.6, -8.6, 7],
        [12.6, -5.6, 8], [8.9, 5.1, 7], [12.1, 3.6, 9], [7.6, -8.9, 5.5],
      ];
      firs.forEach(([x, z, h], i) => a.tree(`far-firs:${i + 1}`, x, z, h, '#4a5246', 'pine'));
    },
  },
  snap: {
    id: 'snap-the-whip',
    eye: 1.0,
    fov: 40,
    pitch: 0,
    kind: 'outdoor',
    sky: ['#7d9cc0', '#c9d3cf', '#8f9a6a'],
    floor: ['#6f7d3c', '#4a5527'],
    horizon: 0.47,
    range: 14,
    depth: 300,
    cast: [-0.5, 0.7, 0.3],
    build(a) {
      const W = 680;
      const H = 415;
      const depthAt = (u: number, v: number) => -a.fromGround(u / W, v / H).z;
      a.relief({
        name: 'boy-centre',
        outline: px([318, 135, 345, 130, 352, 160, 395, 175, 420, 195, 430, 255, 405, 250, 380, 215, 360, 230, 345, 260, 340, 300, 322, 325, 300, 322, 310, 280, 300, 230, 305, 190, 318, 160], W, H),
        depth: depthAt(320, 322),
        thickness: 0.35,
        color: '#4a4f5a',
        shape: 'cloth',
      });
      a.relief({
        name: 'boy-right',
        outline: px([585, 138, 605, 140, 615, 160, 645, 145, 660, 150, 658, 190, 640, 240, 640, 300, 625, 300, 600, 265, 570, 300, 545, 300, 565, 240, 560, 200, 545, 190, 560, 170, 580, 160], W, H),
        depth: depthAt(600, 298),
        thickness: 0.35,
        color: '#5a4a3a',
        shape: 'cloth',
      });
      const school = a.relief({
        name: 'school',
        outline: px([340, 105, 490, 100, 498, 84, 505, 100, 520, 100, 555, 140, 555, 198, 445, 200, 400, 200, 340, 200, 345, 135], W, H),
        depth: 42,
        thickness: 7,
        color: '#8a3b25',
        shape: 'hard',
      });
      a.mark('school', school, a.pixel(425 / W, 150 / H, 42));
      a.tree('elm', -6, -12, 9, '#4d6b2a');
      a.tree('pine', 5, -16, 11, '#2f4a2a', 'pine');
      a.tree('cypress', 8, -9, 8, '#2c3f22', 'cypress');
      a.tree('bare', -9, -5, 6, '#5a4a3a', 'bare');
      a.tree('palm', 10, 3, 7, '#5f7d3a', 'palm');
      a.path('lane', [[0, 2], [1, -6], [-2, -14], [0, -24]], 1.4, '#9b8a62');
      a.box('crate', [-2, a.ground(-2, -4) + 0.3, -4], [0.6, 0.6, 0.6], '#7a5a3a');
      a.limb('post', [2, 0, -3], [2, 1.2, -3], 0.08, 0.06, '#5a4a3a');
      a.ellipsoid('stone', [3, 0.1, -5], [0.5, 0.25, 0.4], '#888070');
    },
  },
  dance: {
    id: 'dance-class',
    eye: 1.55,
    fov: 52,
    pitch: -8,
    kind: 'interior',
    sky: ['#d8d4c4', '#7fa592', '#6a8a7a'],
    floor: ['#a08f78', '#6e604f'],
    horizon: 0.42,
    range: 7,
    depth: 12,
    backWall: 11,
    cast: [0.6, 0.6, -0.2],
    build(a) {
      const W = 625;
      const H = 680;
      const depthAt = (u: number, v: number) => -a.fromGround(u / W, v / H).z;
      a.relief({
        name: 'dancer',
        outline: px([200, 250, 225, 240, 250, 260, 255, 290, 300, 320, 350, 360, 380, 420, 360, 500, 300, 530, 250, 540, 240, 640, 215, 640, 200, 545, 165, 540, 125, 520, 130, 440, 150, 360, 170, 320, 195, 300], W, H),
        depth: depthAt(220, 640),
        thickness: 0.6,
        color: '#c8ccd0',
        shape: 'cloth',
      });
      a.relief({
        name: 'master',
        outline: px([545, 210, 575, 215, 580, 245, 605, 260, 600, 330, 590, 400, 595, 470, 575, 480, 560, 420, 545, 470, 525, 470, 530, 380, 510, 290, 530, 250], W, H),
        depth: depthAt(545, 472),
        thickness: 0.45,
        color: '#8a8a84',
        shape: 'rounded',
      });
    },
  },
};

const params = new URLSearchParams(location.search);
const generic = params.get('id');
const spec: AtelierSpec = generic
  ? {
      id: generic,
      eye: Number(params.get('eye') ?? 1.6),
      fov: Number(params.get('fov') ?? 50),
      pitch: Number(params.get('pitch') ?? 0),
      kind: (params.get('kind') ?? 'outdoor') as AtelierSpec['kind'],
      sky: (params.get('sky') ?? '#8aa4c4,#d6d8cc,#9a9a80').split(',').map((c) => c.replace('%23', '#')) as [string, string, string],
      floor: (params.get('floor') ?? '#7a7a5a,#4a4a3a').split(',') as [string, string],
      horizon: Number(params.get('horizon') ?? 0.5),
      range: 12,
      depth: Number(params.get('depth') ?? 250),
      build() {},
    }
  : SPECS[params.get('w') ?? 'snap'];
const VW = 480;
const VH = 300;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setPixelRatio(1);
renderer.setSize(VW * 3, VH * 3);
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();

async function main(): Promise<void> {
  const t0 = performance.now();
  const world = await makeAtelier(spec)(scene);
  const ms = performance.now() - t0;
  const [x0, y0, z0] = world.start.position;
  const views: Array<{ label: string; pos: [number, number, number]; yaw: number; pitch: number }> = [
    { label: 'painter', pos: [x0, y0, z0], yaw: 0, pitch: world.start.pitch },
    { label: 'walk fwd-left', pos: [-3, 0, -4], yaw: 10, pitch: 0 },
    { label: 'walk right', pos: [4, 0, -2], yaw: 35, pitch: -3 },
    { label: 'left', pos: [x0, y0, z0], yaw: 90, pitch: 5 },
    { label: 'right', pos: [x0, y0, z0], yaw: -90, pitch: 5 },
    { label: 'back', pos: [x0, y0, z0], yaw: 180, pitch: 5 },
    { label: 'up', pos: [x0, y0, z0], yaw: 0, pitch: 75 },
    { label: 'side of figures', pos: [5, 0, -2], yaw: 70, pitch: -5 },
    { label: 'down', pos: [x0, y0, z0], yaw: 30, pitch: -55 },
  ];
  const custom = params.get('views');
  if (custom) {
    views.length = 0;
    for (const part of custom.split(';')) {
      const [x, z, yaw, pitch] = part.split(',').map(Number);
      views.push({ label: part, pos: [x, 0, z], yaw, pitch });
    }
  }
  renderer.setScissorTest(true);
  views.forEach((v, i) => {
    const cam = new THREE.PerspectiveCamera(i === 0 ? spec.fov : 60, VW / VH, 0.05, 4000);
    if (i === 0) {
      // fit the original aspect inside the tile like the viewer does
      const aspect = VW / VH;
      if (aspect < world.start.aspect) cam.fov = (2 * Math.atan(Math.tan((spec.fov * Math.PI) / 360) * (world.start.aspect / aspect)) * 180) / Math.PI;
    }
    const gy = v.label === 'painter' || v.pos[1] !== 0 ? v.pos[1] : world.groundY(v.pos[0], v.pos[2]) + spec.eye;
    cam.position.set(v.pos[0], gy, v.pos[2]);
    cam.rotation.set((v.pitch * Math.PI) / 180, (v.yaw * Math.PI) / 180, 0, 'YXZ');
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    const col = i % 3;
    const row = Math.floor(i / 3);
    const y = (2 - row) * VH;
    renderer.setViewport(col * VW, y, VW, VH);
    renderer.setScissor(col * VW, y, VW, VH);
    renderer.render(scene, cam);
  });
  const info = renderer.info;
  let pineTris = 0;
  let pines = 0;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && /^(spruce-stand|far-firs):/.test(m.name)) {
      const g = m.geometry;
      pineTris += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
      if (m.name.endsWith(':foliage')) pines++;
    }
  });
  const stand = [
    [0, 0],
    [0, -3],
    [5, -5],
  ].map(([x, z]) => `${x},${z}:${world.canStand(x, z)}`);
  const div = document.createElement('div');
  div.id = 'done';
  div.textContent = `pines ${pines} pineTris ${pineTris}; ${spec.id} built in ${ms.toFixed(0)} ms; calls ${info.render.calls} tris ${info.render.triangles} geos ${info.memory.geometries} tex ${info.memory.textures}; stand ${stand.join(' ')}; landmarks ${Object.keys(world.landmarks).join(',')}`;
  document.body.appendChild(div);
  document.title = 'done';
}

main().catch((e) => {
  const div = document.createElement('pre');
  div.textContent = String(e?.stack ?? e);
  document.body.appendChild(div);
  document.title = 'error';
});

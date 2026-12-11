import * as THREE from 'three';
import type { WalkableWorld } from '../../world';
import { Sampler, loadTextures } from './assets';
import { buildBridge } from './bridge';
import { ASPECT, onPlaneZ } from './calib';
import { buildGarden } from './garden';
import { EYE, FOV_DEG, PITCH_RAD, canStand, groundY } from './layout';
import { buildPlanting } from './plants';
import { buildGround, buildPond } from './terrain';

/**
 * The Japanese Footbridge (Monet, 1899) as a small walkable water garden.
 * Plan, camera numbers and navigation live in layout.ts; see references/giverny/overhead.txt.
 */
export async function createWorld(scene: THREE.Scene): Promise<WalkableWorld> {
  const tex = await loadTextures();
  const root = new THREE.Group();
  root.name = 'giverny';
  scene.add(root);

  const prev = { background: scene.background, fog: scene.fog };
  const haze = new THREE.Color().setRGB(0.7, 0.78, 0.62, THREE.SRGBColorSpace);
  scene.background = haze.clone();
  scene.fog = new THREE.FogExp2(haze.getHex(), 0.011);

  // diffuse summer light under leaves: mostly sky, a low soft sun from behind the painter's left shoulder
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.93, 0.94, 0.9), new THREE.Color(0.5, 0.6, 0.62), Math.PI);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.96, 0.84), Math.PI * 0.2);
  sun.position.set(-9, 22, 6);
  sun.target.position.set(0, 0, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -17; sc.right = 17; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 60;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  sun.shadow.autoUpdate = false; // nothing moves: one shadow pass serves the whole visit
  sun.shadow.needsUpdate = true;
  root.add(sun, sun.target);

  const plate = new Sampler(tex.plate, 400, 322);
  const paintMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex.brush, color: new THREE.Color(1.27, 1.27, 1.27) });
  const paintMatDouble = paintMat.clone();
  paintMatDouble.side = THREE.DoubleSide;

  const ground = buildGround(tex, plate);
  root.add(ground.mesh);
  const pond = buildPond(tex);
  root.add(pond.group);
  const bridge = buildBridge(tex, plate);
  root.add(bridge.mesh);
  const garden = buildGarden();
  const furniture = new THREE.Mesh(garden.single, paintMat);
  furniture.name = 'bench-arches-gate';
  furniture.castShadow = true;
  furniture.receiveShadow = true;
  const boat = new THREE.Mesh(garden.double, paintMatDouble);
  boat.name = 'boat';
  boat.castShadow = true;
  root.add(furniture, boat);
  // crown of the ochre iris under the right side of the bridge, on the far bank
  const irisAnchor = onPlaneZ(1347, 412, -13.3);
  const planting = buildPlanting(tex, plate, paintMat, garden.blobs, garden.dabs, irisAnchor);
  root.add(planting.group);

  // measured anchors, each on the feature it names
  const landmarks: Record<string, THREE.Object3D> = {};
  const mark = (id: string, p: THREE.Vector3, parent: THREE.Object3D): void => {
    const o = new THREE.Object3D();
    o.name = 'landmark:' + id;
    o.position.copy(p);
    parent.add(o);
    landmarks[id] = o;
  };
  for (const [id, p] of Object.entries(bridge.marks)) mark(id, p, bridge.mesh);
  mark('near-pad', pond.nearPad, pond.group);
  mark('iris', planting.iris, planting.group);
  root.userData.counts = { ...planting.counts, ...pond.counts };
  root.updateMatrixWorld(true);

  const materials: THREE.Material[] = [ground.material, ...bridge.materials, paintMat, paintMatDouble, ...pond.materials, ...planting.materials];
  return {
    start: { position: [0, EYE, 0], yaw: 0, pitch: (PITCH_RAD * 180) / Math.PI, fov: FOV_DEG, aspect: ASPECT },
    canStand,
    groundY,
    landmarks,
    dispose() {
      scene.remove(root);
      scene.background = prev.background;
      scene.fog = prev.fog;
      const geometries = new Set<THREE.BufferGeometry>();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) geometries.add(m.geometry);
        const im = o as THREE.InstancedMesh;
        if (im.isInstancedMesh) im.dispose();
      });
      for (const g of geometries) g.dispose();
      for (const m of new Set(materials)) m.dispose();
      sun.shadow.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}

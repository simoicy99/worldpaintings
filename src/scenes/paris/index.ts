import * as THREE from 'three';
import type { WalkableWorld } from '../../world';
import { loadTextures } from './assets';
import { buildBlocks } from './buildings';
import { ASPECT, CAL, PAL, onGround, ray, rgb } from './calib';
import { buildExtras } from './extras';
import { buildFigures } from './figures';
import { buildGround } from './ground';
import { buildLamps } from './lamp';
import { WEDGE_D, WEDGE_NL, createNavigation, groundY } from './layout';
import { buildSky } from './sky';
import { buildUmbrellas } from './umbrella';

/**
 * Paris Street; Rainy Day (Caillebotte, 1877) as one continuous walkable block.
 * See scene-notes.md for the plan, the registration method and known compromises.
 */
export async function createParisWorld(scene: THREE.Scene): Promise<WalkableWorld> {
  const tex = await loadTextures();
  const root = new THREE.Group();
  root.name = 'paris';
  scene.add(root);
  const disposables: { dispose(): void }[] = [];

  // ---- atmosphere ------------------------------------------------------------
  const fogColor = rgb(PAL.fog);
  const prevBackground = scene.background;
  const prevFog = scene.fog;
  const prevEnv = scene.environment;
  scene.background = fogColor.clone();
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.0072);
  const env = tex.sky.clone();
  env.mapping = THREE.EquirectangularReflectionMapping;
  env.needsUpdate = true;
  scene.environment = env;
  disposables.push(env);

  // broad overcast light: almost all sky, a faint direction from the upper left as in the canvas
  const hemi = new THREE.HemisphereLight(new THREE.Color(1.04, 1.03, 1.01), new THREE.Color(0.8, 0.82, 0.86), Math.PI);
  hemi.position.set(0, 1, 0);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.98, 0.94), Math.PI * 0.13);
  sun.position.set(-7, 26, 5);
  sun.target.position.set(0, 0, -4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -13;
  sun.shadow.camera.right = 13;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 5;
  root.add(sun, sun.target);

  root.add(buildSky(tex));
  const ground = buildGround(tex, scene);
  root.add(ground.group);
  const blocks = buildBlocks(tex);
  root.add(blocks.group);

  const nav = createNavigation();
  const figures = buildFigures(tex, ground, nav);
  root.add(figures.group);
  const umbrellas = buildUmbrellas(tex);
  root.add(umbrellas.group);
  const lamps = buildLamps(tex, ground, nav);
  root.add(lamps.group);
  const extras = buildExtras(tex, ground, figures.templates, umbrellas.templates, figures.farSpots, nav);
  root.add(extras.group);

  // ---- measured anchors, each fixed to the surface feature it names ----------------
  const landmarks: Record<string, THREE.Object3D> = {};
  const mark = (id: string, p: THREE.Vector3): void => {
    const o = new THREE.Object3D();
    o.name = 'landmark:' + id;
    o.position.copy(p);
    root.add(o);
    landmarks[id] = o;
  };
  mark('wedge', new THREE.Vector3(WEDGE_NL[0], ray(452, 152, WEDGE_D).y, -WEDGE_D)); // cornice bend on the nose
  mark('lamp', lamps.foot); // foot of the post on the pavement
  mark('hat', figures.hatTop); // crown of the man's top hat
  mark('umbrella', umbrellas.tip); // ferrule of the man's umbrella
  mark('curb', onGround(657, 1308, 0)); // street edge of the curb stone at the frame's bottom

  ground.finishBlobs();
  root.updateMatrixWorld(true);
  const allMaterials = [...ground.materials, ...blocks.materials, ...figures.materials, ...umbrellas.materials, ...lamps.materials, ...extras.materials];

  return {
    start: { position: [0, CAL.eye, 0], yaw: 0, pitch: CAL.pitch, fov: CAL.fov, aspect: ASPECT },
    canStand: nav.canStand,
    groundY,
    landmarks,
    dispose() {
      scene.remove(root);
      scene.background = prevBackground;
      scene.fog = prevFog;
      scene.environment = prevEnv;
      // shared geometry (clones in extras reuse it) and materials are each disposed exactly once;
      // ground's own hook geometry/render target/blob texture are left to ground.dispose()
      const geometries = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>(allMaterials);
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        geometries.add(m.geometry);
        // the sky's ShaderMaterial is not in any build's material list
        if (!Array.isArray(m.material) && (m.material as THREE.ShaderMaterial).isShaderMaterial && m.name === 'sky') mats.add(m.material);
      });
      for (const g of geometries) g.dispose();
      for (const m of mats) m.dispose();
      sun.shadow.dispose(); // directional shadow map + map pass
      ground.dispose();
      for (const d of disposables) d.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}

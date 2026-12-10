import * as THREE from 'three';
import type { WalkableWorld } from '../../world';
import { buildBedroom } from './build';
import { ASPECT, CAL, FOV_DEG, PITCH_DEG, canStand, groundY } from './layout';

// Static relative URLs: Vite rewrites each to a hashed file beside the chunk,
// so the scene works from any sub-folder (/worldpaintings/ on GitHub Pages).
const URLS = {
  painting: new URL('./assets/painting.webp', import.meta.url).href,
  floor: new URL('./assets/floor.webp', import.meta.url).href,
  wall: new URL('./assets/wall.webp', import.meta.url).href,
} as const;

/**
 * The Bedroom (Van Gogh, 1889, Art Institute of Chicago) as one small room in
 * metres.  See layout.ts for the camera and plan, build.ts for the pieces and
 * references/bedroom/component-inventory.md for the geometry decisions.
 */
export async function createWorld(scene: THREE.Scene): Promise<WalkableWorld> {
  const loader = new THREE.TextureLoader();
  const [painting, floor, wall] = await Promise.all([loader.loadAsync(URLS.painting), loader.loadAsync(URLS.floor), loader.loadAsync(URLS.wall)]);
  for (const t of [painting, floor, wall]) {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
  }
  wall.wrapS = wall.wrapT = THREE.RepeatWrapping;

  const room = buildBedroom({ painting, floor, wall });
  const prevBackground = scene.background;
  const prevFog = scene.fog;
  scene.background = new THREE.Color().setRGB(0.2, 0.24, 0.3, THREE.SRGBColorSpace);
  scene.fog = null;
  scene.add(room.root);

  return {
    start: { position: [0, CAL.EYE, 0], yaw: 0, pitch: PITCH_DEG, fov: FOV_DEG, aspect: ASPECT },
    canStand,
    groundY,
    landmarks: room.landmarks,
    dispose() {
      scene.remove(room.root);
      scene.background = prevBackground;
      scene.fog = prevFog;
      room.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const m of room.materials) m.dispose();
      room.light.shadow.dispose();
      for (const t of [painting, floor, wall, ...room.textures]) t.dispose();
    },
  };
}

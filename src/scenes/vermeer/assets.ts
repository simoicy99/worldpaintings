import * as THREE from 'three';

const URLS = {
  paint: new URL('./assets/paint.jpg', import.meta.url).href,
  wall_back: new URL('./assets/wall_back.jpg', import.meta.url).href,
  wall_right: new URL('./assets/wall_right.jpg', import.meta.url).href,
  wall_entry: new URL('./assets/wall_entry.jpg', import.meta.url).href,
  floor: new URL('./assets/floor.jpg', import.meta.url).href,
  glass: new URL('./assets/glass.jpg', import.meta.url).href,
  tiles: new URL('./assets/tiles.jpg', import.meta.url).href,
  outside: new URL('./assets/outside.jpg', import.meta.url).href,
  plaster: new URL('./assets/plaster.jpg', import.meta.url).href,
  wood: new URL('./assets/wood.jpg', import.meta.url).href,
} as const;

export type TexName = keyof typeof URLS;
export type Textures = Record<TexName, THREE.Texture>;
const REPEAT: TexName[] = ['tiles', 'plaster', 'wood'];

export async function loadTextures(): Promise<Textures> {
  const loader = new THREE.TextureLoader();
  const names = Object.keys(URLS) as TexName[];
  const list = await Promise.all(names.map((n) => loader.loadAsync(URLS[n])));
  const out = {} as Textures;
  names.forEach((n, i) => {
    const t = list[i];
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = REPEAT.includes(n) ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = 4;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    out[n] = t;
  });
  return out;
}

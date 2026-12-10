import * as THREE from 'three';

// Static relative URLs: Vite rewrites each to a hashed file next to the chunk,
// so the scene works from any sub-folder (GitHub Pages) without absolute paths.
const URLS = {
  plate_build: new URL('./assets/plate_build.webp', import.meta.url).href,
  plate_ground: new URL('./assets/plate_ground.webp', import.meta.url).href,
  plate_ground_low: new URL('./assets/plate_ground_low.jpg', import.meta.url).href,
  fig_man: new URL('./assets/fig_man.jpg', import.meta.url).href,
  fig_man_back: new URL('./assets/fig_man_back.jpg', import.meta.url).href,
  fig_hand: new URL('./assets/fig_hand.jpg', import.meta.url).href,
  fig_woman: new URL('./assets/fig_woman.jpg', import.meta.url).href,
  fig_woman_back: new URL('./assets/fig_woman_back.jpg', import.meta.url).href,
  fig_passerby: new URL('./assets/fig_passerby.jpg', import.meta.url).href,
  fig_passerby_back: new URL('./assets/fig_passerby_back.jpg', import.meta.url).href,
  fig_mid: new URL('./assets/fig_mid.jpg', import.meta.url).href,
  fig_midumb: new URL('./assets/fig_midumb.jpg', import.meta.url).href,
  umb1: new URL('./assets/umb1.jpg', import.meta.url).href,
  umb2_top: new URL('./assets/umb2_top.jpg', import.meta.url).href,
  umb2_under: new URL('./assets/umb2_under.jpg', import.meta.url).href,
  lamp: new URL('./assets/lamp.jpg', import.meta.url).href,
  sky: new URL('./assets/sky.jpg', import.meta.url).href,
  brush: new URL('./assets/brush.jpg', import.meta.url).href,
  setts: new URL('./assets/setts.jpg', import.meta.url).href,
  setts_wet: new URL('./assets/setts_wet.jpg', import.meta.url).href,
  flags: new URL('./assets/flags.jpg', import.meta.url).href,
  windows: new URL('./assets/windows.jpg', import.meta.url).href,
  rail: new URL('./assets/rail.png', import.meta.url).href,
  shop_glass: new URL('./assets/shop_glass.jpg', import.meta.url).href,
  shop_door: new URL('./assets/shop_door.jpg', import.meta.url).href,
} as const;

export type TexName = keyof typeof URLS;
export type Textures = Record<TexName, THREE.Texture>;

const LINEAR: TexName[] = ['brush', 'setts_wet', 'rail'];
const REPEAT: TexName[] = ['brush', 'setts', 'setts_wet', 'flags', 'rail'];

export async function loadTextures(): Promise<Textures> {
  const loader = new THREE.TextureLoader();
  const names = Object.keys(URLS) as TexName[];
  const list = await Promise.all(names.map((n) => loader.loadAsync(URLS[n])));
  const out = {} as Textures;
  names.forEach((n, i) => {
    const t = list[i];
    t.colorSpace = LINEAR.includes(n) ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = REPEAT.includes(n) ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    out[n] = t;
  });
  return out;
}

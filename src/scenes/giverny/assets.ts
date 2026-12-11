import * as THREE from 'three';
import baked from './assets/baked.json';
import { toPixel } from './calib';
import { IMG_H, IMG_W } from './layout';
import type { RGB } from './geo';

// Relative URLs: Vite emits hashed files beside the chunk, so the scene runs under any sub-path.
const URLS = {
  water: new URL('./assets/water.webp', import.meta.url).href,
  plate: new URL('./assets/plate.webp', import.meta.url).href,
  bridge: new URL('./assets/bridge.webp', import.meta.url).href,
  deck: new URL('./assets/deck.webp', import.meta.url).href,
  leaves: new URL('./assets/leaves.webp', import.meta.url).href,
  brush: new URL('./assets/brush.jpg', import.meta.url).href,
} as const;
export type TexName = keyof typeof URLS;
export type Textures = Record<TexName, THREE.Texture>;
export const ROWS = baked.rows;
export const ATLAS_XV = baked.xv;

export async function loadTextures(): Promise<Textures> {
  const loader = new THREE.TextureLoader();
  const names = Object.keys(URLS) as TexName[];
  const list = await Promise.all(names.map((n) => loader.loadAsync(URLS[n])));
  const out = {} as Textures;
  names.forEach((n, i) => {
    const t = list[i];
    t.colorSpace = n === 'brush' ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = n === 'brush' ? THREE.RepeatWrapping : n === 'plate' || n === 'bridge' ? THREE.MirroredRepeatWrapping : THREE.ClampToEdgeWrapping;
    if (n === 'bridge') t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = 8;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    out[n] = t;
  });
  return out;
}

/** Reads colours back out of a loaded texture image (linear RGB out). */
export class Sampler {
  private data: Uint8ClampedArray | null = null;
  readonly w: number;
  readonly h: number;
  private c = new THREE.Color();
  constructor(tex: THREE.Texture, w: number, h: number) {
    this.w = w;
    this.h = h;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(tex.image as CanvasImageSource, 0, 0, w, h);
      this.data = ctx.getImageData(0, 0, w, h).data;
    }
  }
  /** u, v from the image's top left; null when unreadable. */
  srgb(u: number, v: number): RGB | null {
    if (!this.data) return null;
    const x = Math.min(this.w - 1, Math.max(0, Math.floor(u * this.w)));
    const y = Math.min(this.h - 1, Math.max(0, Math.floor(v * this.h)));
    const i = (y * this.w + x) * 4;
    return [this.data[i] / 255, this.data[i + 1] / 255, this.data[i + 2] / 255];
  }
  linear(u: number, v: number, gain = 1): RGB | null {
    const s = this.srgb(u, v);
    if (!s) return null;
    this.c.setRGB(Math.min(1, s[0] * gain), Math.min(1, s[1] * gain), Math.min(1, s[2] * gain), THREE.SRGBColorSpace);
    return [this.c.r, this.c.g, this.c.b];
  }
}

/** Colour the painter's canvas shows at a world point, or null outside the frame. */
export function paintedAt(plate: Sampler, x: number, y: number, z: number, gain = 1): RGB | null {
  const p = toPixel(x, y, z);
  if (p.depth < 0.5 || p.px < 4 || p.px > IMG_W - 4 || p.py < 4 || p.py > IMG_H - 4) return null;
  return plate.linear(p.px / IMG_W, p.py / IMG_H, gain);
}

import * as THREE from 'three';
import type { Painter } from './painter';
import skyIndex from './sky-index.json';

/**
 * The painted sky of an outdoor world (shaders.ts, "Painted sky"), baked from the painting's own
 * open sky by tools/sky/bake_skies.py into public/art/<id>/sky.json, sky.webp and sky-key.png.
 * Only the active world's three small files are fetched, alongside its original; a world without
 * a baked sky (interiors, canopies, gold grounds, worlds that close their own dome) keeps the
 * shell's previous sky unchanged.
 */

/** linear RGB */
type Lin = [number, number, number];

export interface SkyData {
  cloud: number;
  deck: number;
  scale: number;
  marks: 'tile' | 'dots';
  dotAmount: number;
  haze: number;
  keyViews: boolean;
  /** [azimuth deg (+ right of the painter's forward), elevation deg, half-width deg, half-height deg, colour, amount] */
  glows: Array<[number, number, number, number, string, number]>;
  /** canvas pixels per tile pixel */
  tilePx: number;
  horizon: Lin;
  upper: Lin;
  zenith: Lin;
  tileMean: Lin;
  /** pigment offsets about the local mean (sRGB units) and their share, most frequent first */
  palette: Array<[number, number, number, number]>;
  /** mark (dot) diameter in canvas pixels */
  markPx: number;
  /** the canvas's own sky along its top, left and right edges: 32 x [r, g, b (linear), confidence] */
  edges: [number[][], number[][], number[][]];
}

export interface SkyAssets {
  data: SkyData;
  tile: HTMLImageElement;
  key: HTMLImageElement;
}

const BAKED = new Set<string>(skyIndex as string[]);

function assetUrl(id: string, file: string): string {
  const base = import.meta.env.BASE_URL || './';
  const rel = `${base.endsWith('/') ? base : base + '/'}art/${id}/${file}`;
  return typeof document !== 'undefined' ? new URL(rel, document.baseURI).href : rel;
}

function image(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img.decode().then(() => img);
}

/** The world's baked sky, or null (not outdoor, not baked, or any file missing). */
export async function loadSky(id: string, kind: string): Promise<SkyAssets | null> {
  if (kind !== 'outdoor' || !BAKED.has(id)) return null;
  try {
    const [data, tile, key] = await Promise.all([
      fetch(assetUrl(id, 'sky.json')).then((r) => {
        if (!r.ok) throw new Error(`sky.json ${r.status}`);
        return r.json() as Promise<SkyData>;
      }),
      image(assetUrl(id, 'sky.webp')),
      image(assetUrl(id, 'sky-key.png')),
    ]);
    return { data, tile, key };
  } catch (e) {
    console.warn(`atelier: no painted sky for ${id}`, e);
    return null;
  }
}

const DEG = Math.PI / 180;

/**
 * Shader uniforms of the painted sky (all present, inert when `sky` is null) and the textures the
 * world must dispose.
 */
export function skyUniforms(
  sky: SkyAssets | null,
  painter: Painter,
  canvasWidth: number,
  fallback: THREE.Texture,
): { uniforms: Record<string, THREE.IUniform>; textures: THREE.Texture[] } {
  const v3 = (c: number[] = [0, 0, 0]) => new THREE.Vector3(c[0], c[1], c[2]);
  const glowF = [0, 1, 2, 3].map(() => new THREE.Vector3(0, 0, -1));
  const glowE = [0, 1, 2, 3].map(() => new THREE.Vector3(1, 0, 0));
  const glowW = [0, 1, 2, 3].map(() => new THREE.Vector4(1, 1, 0, 0));
  const glowC = [0, 1, 2, 3].map(() => new THREE.Color());
  const pal = [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector4(0, 0, 0, 1));
  const uniforms: Record<string, THREE.IUniform> = {
    uSkyOn: { value: 0 },
    uSkyTile: { value: fallback },
    uSkyKey: { value: fallback },
    uSkyEdge: { value: fallback },
    uSkyHz: { value: v3() },
    uSkyUp: { value: v3() },
    uSkyZen: { value: v3() },
    uSkyTileMean: { value: v3([1, 1, 1]) },
    uSkyDeck: { value: new THREE.Vector4(0.6, 1, 0, 0) },
    uSkyRot: { value: new THREE.Vector2(1, 0) },
    uSkySigma: { value: 0.4 },
    uSkyDot: { value: new THREE.Vector4(0.01, 0, 0.6, 0) },
    uSkyPal: { value: pal },
    uSkyWarm: { value: v3() },
    uGlowF: { value: glowF },
    uGlowE: { value: glowE },
    uGlowW: { value: glowW },
    uGlowC: { value: glowC },
  };
  if (!sky) return { uniforms, textures: [] };
  const d = sky.data;

  const tile = new THREE.Texture(sky.tile);
  tile.colorSpace = THREE.SRGBColorSpace;
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  tile.minFilter = THREE.LinearMipmapLinearFilter;
  tile.magFilter = THREE.LinearFilter;
  tile.generateMipmaps = true;
  tile.anisotropy = 4;
  tile.needsUpdate = true;

  const key = new THREE.Texture(sky.key);
  key.colorSpace = THREE.NoColorSpace;
  key.wrapS = key.wrapT = THREE.ClampToEdgeWrapping;
  key.minFilter = THREE.LinearFilter;
  key.magFilter = THREE.LinearFilter;
  key.generateMipmaps = false;
  key.needsUpdate = true;

  // the canvas's edge sky: linear colours stored as sRGB bytes (the GPU linearises them)
  const N = d.edges[0].length;
  const bytes = new Uint8Array(N * 3 * 4);
  const toS = (x: number) => Math.round(255 * Math.min(1, Math.max(0, x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055)));
  d.edges.forEach((row, r) =>
    row.forEach((c, i) => {
      const o = (r * N + i) * 4;
      bytes[o] = toS(c[0]);
      bytes[o + 1] = toS(c[1]);
      bytes[o + 2] = toS(c[2]);
      bytes[o + 3] = Math.round(255 * Math.min(1, Math.max(0, c[3])));
    }),
  );
  const edge = new THREE.DataTexture(bytes, N, 3, THREE.RGBAFormat, THREE.UnsignedByteType);
  edge.colorSpace = THREE.SRGBColorSpace;
  edge.flipY = false;
  edge.minFilter = THREE.LinearFilter;
  edge.magFilter = THREE.LinearFilter;
  edge.wrapS = edge.wrapT = THREE.ClampToEdgeWrapping;
  edge.needsUpdate = true;

  // tile scale: where the deck meets the canvas's upper sky (row 0.15, centre column) one tile pixel
  // covers `tilePx` canvas pixels, so the painted sky's marks continue at the canvas's own size
  const rho = canvasWidth / (2 * painter.tanH);
  const ec = Math.max(0.05, Math.min(1.2, painter.rowElevation(0.15, 0)));
  const h = d.deck;
  const K = (rho * (Math.sin(ec) + h)) / (Math.max(0.2, d.tilePx) * (sky.tile.naturalWidth || 1024) * Math.cos(ec) * Math.max(0.2, d.scale));

  // divisionist dots: measured diameter in canvas pixels to radians; the dot radius is 0.62 cells
  const dotRad = 0.62;
  const diam = (Math.max(1.5, d.markPx) / canvasWidth) * 2 * painter.tanH;
  const cell = diam / (2 * dotRad);
  let cum = 0;
  const total = d.palette.reduce((s, p) => s + p[3], 0) || 1;
  d.palette.slice(0, 6).forEach((p, i) => {
    cum += p[3] / total;
    pal[i].set(p[0], p[1], p[2], i === Math.min(5, d.palette.length - 1) ? 1 : cum);
  });
  let warm = d.palette[0] ?? [0, 0, 0, 0];
  for (const p of d.palette) if (p[0] - p[2] > warm[0] - warm[2]) warm = p;

  d.glows.slice(0, 4).forEach(([az, el, wa, we, col, amt], i) => {
    const a = az * DEG;
    const e = el * DEG;
    glowF[i].set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    glowE[i].set(Math.cos(a), 0, Math.sin(a));
    glowW[i].set(Math.max(0.02, wa * DEG), Math.max(0.02, we * DEG), Math.min(1, Math.max(0, amt)), 0);
    glowC[i].set(col);
  });

  Object.assign(uniforms, {
    uSkyOn: { value: 1 },
    uSkyTile: { value: tile },
    uSkyKey: { value: key },
    uSkyEdge: { value: edge },
    uSkyHz: { value: v3(d.horizon) },
    uSkyUp: { value: v3(d.upper) },
    uSkyZen: { value: v3(d.zenith) },
    uSkyTileMean: { value: v3(d.tileMean) },
    uSkyDeck: { value: new THREE.Vector4(h, K, d.cloud, d.haze) },
    // the tile's axes lie off the cardinal headings, so no row of it runs along a turn
    uSkyRot: { value: new THREE.Vector2(Math.cos(0.41), Math.sin(0.41)) },
    uSkySigma: { value: 0.42 },
    uSkyDot: { value: new THREE.Vector4(cell, d.marks === 'dots' ? 1.35 * d.dotAmount : 0, dotRad, 0.55) },
    uSkyWarm: { value: v3([warm[0] * 1.6, warm[1] * 1.6, warm[2] * 1.6]) },
  });
  return { uniforms, textures: [tile, key, edge] };
}

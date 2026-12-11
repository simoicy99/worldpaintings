import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import * as T from './traces';

/** forward distance of the single waterspout, metres (in front of the far wall at 700) */
export const SPOUT_DEPTH = 600;

/** The one waterspout, at its painted bearing: a slender rounded funnel standing on the horizon. */
export function buildSpout(a: AtelierContext): THREE.Group {
  return a.relief({
    name: 'waterspout',
    outline: T.SPOUT,
    depth: SPOUT_DEPTH,
    thickness: 18,
    color: '#8d8a80',
    shape: 'rounded',
    base: false,
  });
}

/**
 * The directional studies were painted as separate views and each repeats what belongs to the front
 * alone: the right and the back study both carry a second waterspout, and the right study shows the
 * sloop's own sail heap and rail beside its left edge (the real sloop is modelled in the world).
 * These regions are filled from their own surroundings (rows bridged across the gap, or the sea and
 * sky mirrored in from beside it) so the far horizon around the painter holds one spout only.
 * Regions are in study pixels of the 900-wide studies (scaled for other sizes).
 */
type Fill = { x0: number; x1: number; y0: number; y1: number; mode: 'bridge' | 'mirror' };
const FILLS: Record<'right' | 'back', Fill[]> = {
  right: [
    { x0: 672, x1: 872, y0: 0, y1: 146, mode: 'bridge' },
    { x0: 0, x1: 292, y0: 78, y1: 262, mode: 'mirror' },
  ],
  back: [{ x0: 12, x1: 170, y0: 0, y1: 140, mode: 'bridge' }],
};

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`could not load ${url}`));
    img.src = url;
  });
}

function cleaned(img: HTMLImageElement, fills: Fill[]): HTMLCanvasElement {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return c;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(data.data);
  const px = data.data;
  const k = w / 900;
  const at = (x: number, y: number, ch: number) => src[(Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4 + ch];
  // mean of a short horizontal run (a few pixels outside the region edge)
  const run = (x: number, y: number, dir: number, ch: number) => {
    let s = 0;
    for (let i = 0; i < 6; i++) s += at(x + dir * i, y, ch);
    return s / 6;
  };
  for (const f of fills) {
    const x0 = Math.round(f.x0 * k);
    const x1 = Math.min(w - 1, Math.round(f.x1 * k));
    const y0 = Math.round(f.y0 * k);
    const y1 = Math.min(h - 1, Math.round(f.y1 * k));
    const feather = Math.max(4, Math.round(14 * k));
    for (let y = y0; y <= y1; y++) {
      // vertical feather into the rows below the region
      const vy = y1 - y < feather ? (y1 - y) / feather : 1;
      for (let x = x0; x <= x1; x++) {
        const i = (y * w + x) * 4;
        let hx = 1;
        if (f.mode === 'mirror') hx = x1 - x < feather ? (x1 - x) / feather : 1;
        else hx = Math.min(1, (x - x0) / feather + 0.6, (x1 - x) / feather + 0.6);
        const wgt = Math.max(0, Math.min(1, vy * hx));
        for (let ch = 0; ch < 3; ch++) {
          let v: number;
          if (f.mode === 'mirror') {
            v = at(2 * x1 - x, y, ch);
          } else {
            const t = (x - x0) / Math.max(1, x1 - x0);
            const left = x0 > 3 ? run(x0 - 1, y, -1, ch) : run(x1 + 1, y, 1, ch);
            const right = run(x1 + 1, y, 1, ch);
            // the brushwork of the neighbouring sky, carried in at low amplitude
            const tex = at(x0 - (x - x0) * 0.5 - 8, y, ch) - run(x0 - (x - x0) * 0.5 - 8, y, 1, ch);
            v = left + (right - left) * (t * t * (3 - 2 * t)) + 0.6 * tex;
          }
          px[i + ch] = px[i + ch] + (v - px[i + ch]) * wgt;
        }
      }
    }
  }
  g.putImageData(data, 0, 0);
  return c;
}

/**
 * Swaps the cleaned studies into the environment's shaders. Returns the textures made (to dispose).
 * Failure leaves the atelier's own studies in place.
 */
export async function cleanStudies(root: THREE.Object3D | undefined, id: string): Promise<THREE.Texture[]> {
  if (!root || typeof document === 'undefined') return [];
  const made: THREE.Texture[] = [];
  const slots: Array<['right' | 'back', string]> = [
    ['right', 'uSideR'],
    ['back', 'uSideB'],
  ];
  const mats: THREE.ShaderMaterial[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
    if (m && (m as THREE.ShaderMaterial).isShaderMaterial && m.uniforms?.uSideR) mats.push(m);
  });
  if (!mats.length) return [];
  for (const [side, uniform] of slots) {
    try {
      const img = await loadImage(artUrl(id, `${side}.webp`));
      const t = new THREE.CanvasTexture(cleaned(img, FILLS[side]));
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = 4;
      t.needsUpdate = true;
      made.push(t);
      for (const m of mats) {
        const u = m.uniforms[uniform];
        // only where a study was loaded (otherwise the slot holds the plate)
        if (u && m.uniforms.uHasSide?.value?.[side === 'right' ? 'y' : 'z'] > 0.5) u.value = t;
      }
    } catch {
      /* keep the atelier's own study */
    }
  }
  return made;
}

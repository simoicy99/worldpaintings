/**
 * Registered extended backdrops ("surrounds"): one square, empty-landscape plate per world,
 * painted around the museum canvas, which occupies `rect` = [left, top, right, bottom] of it
 * (normalised, top-left origin). Only worlds listed in surrounds.json are fetched, so no other
 * world issues a request for a file that does not exist.
 */
import registry from './surrounds.json';
import { membrane } from './raster';

export type SurroundRect = readonly [number, number, number, number];

export function surroundRect(id: string): SurroundRect | null {
  const r = (registry as Record<string, number[] | undefined>)[id];
  if (!r || r.length !== 4 || !(r[2] > r[0]) || !(r[3] > r[1])) return null;
  return [r[0], r[1], r[2], r[3]];
}

function context(w: number, h: number): CanvasRenderingContext2D | null {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true });
}

/** The surround's paint under the museum canvas, at the canvas's own pixel size (inpainting guide). */
export function surroundGuide(img: HTMLImageElement, rect: SurroundRect, W: number, H: number): Uint8ClampedArray | null {
  const g = context(W, H);
  if (!g) return null;
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, rect[0] * sw, rect[1] * sh, (rect[2] - rect[0]) * sw, (rect[3] - rect[1]) * sh, 0, 0, W, H);
  return g.getImageData(0, 0, W, H).data;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * One continuous extended plate: the cleaned museum plate in its rect (inset past any sliver of
 * frame), the generated landscape around it. The generated paint is shifted by a smooth colour
 * membrane (cleaned plate minus surround, measured over the canvas and extended outward), fading
 * with distance from the canvas, so the two meet in colour along every edge while the far margins
 * keep their own light. Returns a canvas of at most `maxSize` square.
 */
export function surroundComposite(img: HTMLImageElement, rect: SurroundRect, plate: HTMLCanvasElement, maxSize = 1536): HTMLCanvasElement | null {
  const S = Math.max(256, Math.min(maxSize, img.naturalWidth, img.naturalHeight));
  const g = context(S, S);
  if (!g) return null;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, S, S);
  const out = g.getImageData(0, 0, S, S);
  const sd = out.data;
  const px0 = rect[0] * S;
  const py0 = rect[1] * S;
  const pw = (rect[2] - rect[0]) * S;
  const ph = (rect[3] - rect[1]) * S;
  g.drawImage(plate, px0, py0, pw, ph);
  const pd = g.getImageData(0, 0, S, S).data;

  // colour membrane on a coarse grid: measured where the plate is clear of its frame
  const C = 8;
  const gw = Math.ceil(S / C);
  const c = new Float32Array(gw * gw * 3);
  const a = new Float32Array(gw * gw);
  const edgeOf = (x: number, y: number) => {
    const u = (x + 0.5 - px0) / pw;
    const v = (y + 0.5 - py0) / ph;
    return Math.min(u, 1 - u, v, 1 - v);
  };
  const y0 = Math.max(0, Math.floor(py0));
  const y1 = Math.min(S, Math.ceil(py0 + ph));
  const x0 = Math.max(0, Math.floor(px0));
  const x1 = Math.min(S, Math.ceil(px0 + pw));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (edgeOf(x, y) < 0.04) continue;
      const i = (y * S + x) * 4;
      const k = ((y / C) | 0) * gw + ((x / C) | 0);
      a[k] += 1 / (C * C);
      c[k * 3] += (pd[i] - sd[i]) / (C * C);
      c[k * 3 + 1] += (pd[i + 1] - sd[i + 1]) / (C * C);
      c[k * 3 + 2] += (pd[i + 2] - sd[i + 2]) / (C * C);
    }
  }
  const D = membrane(c, a, gw, gw);

  for (let y = 0; y < S; y++) {
    const fy = Math.min(gw - 1, Math.max(0, (y + 0.5) / C - 0.5));
    const iy = Math.floor(fy);
    const ty = fy - iy;
    const jy = Math.min(gw - 1, iy + 1);
    const dy = Math.max(py0 - y, y - (py0 + ph), 0) / S;
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const e = edgeOf(x, y);
      const wp = smooth(0.012, 0.035, e);
      if (wp >= 1) {
        sd[i] = pd[i];
        sd[i + 1] = pd[i + 1];
        sd[i + 2] = pd[i + 2];
        continue;
      }
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) / C - 0.5));
      const ix = Math.floor(fx);
      const tx = fx - ix;
      const jx = Math.min(gw - 1, ix + 1);
      const dx = Math.max(px0 - x, x - (px0 + pw), 0) / S;
      const fade = 1 - smooth(0, 0.22, Math.hypot(dx, dy));
      for (let ch = 0; ch < 3; ch++) {
        const d =
          (D[(iy * gw + ix) * 3 + ch] * (1 - tx) + D[(iy * gw + jx) * 3 + ch] * tx) * (1 - ty) +
          (D[(jy * gw + ix) * 3 + ch] * (1 - tx) + D[(jy * gw + jx) * 3 + ch] * tx) * ty;
        const gen = sd[i + ch] + d * fade;
        sd[i + ch] = gen + (pd[i + ch] - gen) * wp;
      }
    }
  }
  g.putImageData(out, 0, 0);
  return g.canvas;
}

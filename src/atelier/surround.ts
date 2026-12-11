/**
 * Registered extended backdrops ("surrounds"): one square, empty-landscape plate per world,
 * painted around the museum canvas, which occupies `rect` = [left, top, right, bottom] of it
 * (normalised, top-left origin). Only worlds listed in surrounds.json are fetched, so no other
 * world issues a request for a file that does not exist.
 */
import registry from './surrounds.json';
import { membrane } from './raster';
import { alignmentOf, bindAlignment, drawSurround } from './surround-alignment';

export type SurroundRect = readonly [number, number, number, number];

/** The registered rect (provenance geometry); the generated plate's own alignment travels with it. */
export function surroundRect(id: string): SurroundRect | null {
  const r = (registry as Record<string, number[] | undefined>)[id];
  if (!r || r.length !== 4 || !(r[2] > r[0]) || !(r[3] > r[1])) return null;
  return bindAlignment([r[0], r[1], r[2], r[3]] as const, id);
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
  g.imageSmoothingQuality = 'high';
  drawSurround(g, img, rect, W, H, alignmentOf(rect));
  return g.getImageData(0, 0, W, H).data;
}

// smooth value noise in [0, 1] on a lattice of `cell` pixels (for irregular, brushy hand-over lines)
function valueNoise(x: number, y: number, cell: number): number {
  const h = (i: number, j: number) => {
    const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const fx = x / cell;
  const fy = y / cell;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  let tx = fx - ix;
  let ty = fy - iy;
  tx = tx * tx * (3 - 2 * tx);
  ty = ty * ty * (3 - 2 * ty);
  return (h(ix, iy) * (1 - tx) + h(ix + 1, iy) * tx) * (1 - ty) + (h(ix, iy + 1) * (1 - tx) + h(ix + 1, iy + 1) * tx) * ty;
}

/** Plate edge trim (plate-uv distance from its frame line): past slivers of frame, priming and tacking margins. */
export const SURROUND_TRIM: readonly [number, number] = [0.028, 0.06];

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
  drawSurround(g, img, [0, 0, 1, 1], S, S, alignmentOf(rect));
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
      if (edgeOf(x, y) < SURROUND_TRIM[1]) continue;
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
      const jit = e > -0.01 && e < 0.08 ? (valueNoise(x, y, 0.012 * S) - 0.5) * 0.03 + (valueNoise(x + 91, y + 37, 0.004 * S) - 0.5) * 0.012 : 0;
      const wp = smooth(SURROUND_TRIM[0], SURROUND_TRIM[1], e + jit);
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

/**
 * Refines the vertical registration of a surround on the museum canvas: the shift (at most 4% of
 * the canvas height) that best correlates the row profile of vertical colour edges (horizon,
 * shore, tree line) of the original's unmasked paint, in a band around the painted horizon, with
 * the surround's. Signed row means keep horizontal structure and cancel brush texture; edges, not
 * colours, are compared, so a different palette never biases it. The rect is returned unchanged
 * unless the shifted match is clearly better than as delivered.
 */
export function registerSurround(
  img: HTMLImageElement,
  rect: SurroundRect,
  original: HTMLImageElement,
  mask: Uint8Array | null,
  W: number,
  H: number,
  horizon: number,
): SurroundRect {
  const q = Math.min(1, 480 / Math.max(W, H));
  const w = Math.max(16, Math.round(W * q));
  const h = Math.max(16, Math.round(H * q));
  const my = Math.ceil(h * 0.04);
  const go = context(w, h);
  const gg = context(w, h + 2 * my);
  if (!go || !gg) return rect;
  go.drawImage(original, 0, 0, w, h);
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const rh = rect[3] - rect[1];
  gg.drawImage(img, rect[0] * sw, (rect[1] - (my / h) * rh) * sh, (rect[2] - rect[0]) * sw, rh * ((h + 2 * my) / h) * sh, 0, 0, w, h + 2 * my);
  const lum = (d: Uint8ClampedArray) => {
    const L = new Float32Array(d.length / 4);
    for (let i = 0; i < L.length; i++) L[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
    return L;
  };
  const LO = lum(go.getImageData(0, 0, w, h).data);
  const LG = lum(gg.getImageData(0, 0, w, h + 2 * my).data);
  const y0 = Math.max(my + 1, Math.round((horizon - 0.18) * h));
  const y1 = Math.min(h - my - 2, Math.round((horizon + 0.18) * h));
  if (y1 - y0 < 8) return rect;
  const po = new Float32Array(y1 - y0);
  const pg = new Float32Array((y1 - y0) * (2 * my + 1));
  for (let y = y0; y < y1; y++) {
    let n = 0;
    let so = 0;
    const sg = new Float32Array(2 * my + 1);
    for (let x = Math.round(w * 0.04); x < Math.round(w * 0.96); x++) {
      const yy = Math.min(H - 1, Math.round(((y + 0.5) / h) * H));
      const xx = Math.min(W - 1, Math.round(((x + 0.5) / w) * W));
      if (mask && (mask[yy * W + xx] || mask[Math.max(0, yy - 2) * W + xx] || mask[Math.min(H - 1, yy + 2) * W + xx])) continue;
      n++;
      so += LO[(y + 1) * w + x] - LO[(y - 1) * w + x];
      for (let d = -my; d <= my; d++) {
        const g = y + my + d;
        sg[d + my] += LG[(g + 1) * w + x] - LG[(g - 1) * w + x];
      }
    }
    if (!n) continue;
    po[y - y0] = so / n;
    for (let d = 0; d <= 2 * my; d++) pg[(y - y0) * (2 * my + 1) + d] = sg[d] / n;
  }
  const corr = (d: number): number => {
    const k = y1 - y0;
    let ma = 0;
    let mb = 0;
    for (let i = 0; i < k; i++) {
      ma += po[i];
      mb += pg[i * (2 * my + 1) + d + my];
    }
    ma /= k;
    mb /= k;
    let sab = 0;
    let saa = 0;
    let sbb = 0;
    for (let i = 0; i < k; i++) {
      const a = po[i] - ma;
      const b = pg[i * (2 * my + 1) + d + my] - mb;
      sab += a * b;
      saa += a * a;
      sbb += b * b;
    }
    return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
  };
  const base = corr(0);
  let best = base;
  let by = 0;
  for (let d = -my; d <= my; d++) {
    const c = corr(d);
    if (c > best) {
      best = c;
      by = d;
    }
  }
  if (!(best > 0.35 && best > base + 0.08)) return rect;
  const uy = (by / h) * rh;
  return [rect[0], rect[1] + uy, rect[2], rect[3] + uy];
}

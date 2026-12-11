/**
 * Small raster helpers for the image-to-world creator. Plain typed arrays, no
 * three.js and no DOM beyond a 2D canvas, so every step is easy to bound.
 */

export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export function abortError(): DOMException {
  return new DOMException('Cancelled', 'AbortError');
}

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError();
}

/** Hands the main thread back between stages so a cancel or a paint can land. */
export async function breathe(signal: AbortSignal | undefined): Promise<void> {
  throwIfAborted(signal);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  throwIfAborted(signal);
}

export function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function context(canvas: HTMLCanvasElement, read = false): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d', read ? { willReadFrequently: true } : undefined);
  if (!ctx) throw new Error('A 2D canvas is not available.');
  return ctx;
}

/** Releases a canvas backing store (Safari keeps them alive until resized). */
export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

/**
 * Draws `source` into a new canvas of the given size. Large reductions are
 * halved step by step first so the result is not aliased.
 */
export function drawScaled(source: CanvasImageSource, sw: number, sh: number, width: number, height: number): HTMLCanvasElement {
  let current: CanvasImageSource = source;
  let cw = sw;
  let ch = sh;
  const steps: HTMLCanvasElement[] = [];
  while (cw >= width * 3 && ch >= height * 3) {
    const nw = Math.ceil(cw / 2);
    const nh = Math.ceil(ch / 2);
    const step = makeCanvas(nw, nh);
    const sctx = context(step);
    sctx.imageSmoothingQuality = 'high';
    sctx.fillStyle = '#8a8478';
    sctx.fillRect(0, 0, nw, nh);
    sctx.drawImage(current, 0, 0, cw, ch, 0, 0, nw, nh);
    steps.push(step);
    current = step;
    cw = nw;
    ch = nh;
  }
  const out = makeCanvas(width, height);
  const ctx = context(out, true);
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#8a8478';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(current, 0, 0, cw, ch, 0, 0, out.width, out.height);
  for (const step of steps) releaseCanvas(step);
  return out;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
}

/** q in [0, 1]; subsamples large arrays; ignores non-finite values and (optionally) masked-out entries. */
export function percentile(values: ArrayLike<number>, q: number, mask?: ArrayLike<number>): number {
  const n = values.length;
  const stride = Math.max(1, Math.floor(n / 20000));
  const picked: number[] = [];
  for (let i = 0; i < n; i += stride) {
    if (mask && !mask[i]) continue;
    const v = values[i] as number;
    if (Number.isFinite(v)) picked.push(v);
  }
  if (picked.length === 0) return NaN;
  picked.sort((a, b) => a - b);
  return picked[Math.min(picked.length - 1, Math.max(0, Math.round(q * (picked.length - 1))))] as number;
}

export function median(list: number[]): number {
  if (list.length === 0) return NaN;
  const s = [...list].sort((a, b) => a - b);
  return s[s.length >> 1] as number;
}

/** Bilinear resample of a single-channel float image. */
export function resample(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const out = new Float32Array(dw * dh);
  for (let y = 0; y < dh; y += 1) {
    const fy = clamp(((y + 0.5) * sh) / dh - 0.5, 0, sh - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < dw; x += 1) {
      const fx = clamp(((x + 0.5) * sw) / dw - 0.5, 0, sw - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const tx = fx - x0;
      const a = src[y0 * sw + x0] as number;
      const b = src[y0 * sw + x1] as number;
      const c = src[y1 * sw + x0] as number;
      const d = src[y1 * sw + x1] as number;
      out[y * dw + x] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    }
  }
  return out;
}

/** Separable box blur, `passes` times (3 passes is close to a Gaussian). Edges are clamped. */
export function boxBlur(src: Float32Array, w: number, h: number, radius: number, passes = 2): Float32Array {
  let a = Float32Array.from(src);
  if (radius < 1) return a;
  let b = new Float32Array(w * h);
  const r = Math.floor(radius);
  const norm = 1 / (2 * r + 1);
  for (let pass = 0; pass < passes; pass += 1) {
    for (let y = 0; y < h; y += 1) {
      const row = y * w;
      let sum = 0;
      for (let k = -r; k <= r; k += 1) sum += a[row + clamp(k, 0, w - 1)] as number;
      for (let x = 0; x < w; x += 1) {
        b[row + x] = sum * norm;
        sum += (a[row + Math.min(w - 1, x + r + 1)] as number) - (a[row + Math.max(0, x - r)] as number);
      }
    }
    for (let x = 0; x < w; x += 1) {
      let sum = 0;
      for (let k = -r; k <= r; k += 1) sum += b[clamp(k, 0, h - 1) * w + x] as number;
      for (let y = 0; y < h; y += 1) {
        a[y * w + x] = sum * norm;
        sum += (b[Math.min(h - 1, y + r + 1) * w + x] as number) - (b[Math.max(0, y - r) * w + x] as number);
      }
    }
  }
  b = a;
  return b;
}

/**
 * Chamfer (3-4) distance in pixels from every pixel to the nearest pixel where
 * `zero` is set. Pixels where `zero` is set are 0. If nothing is set, returns `far`.
 */
export function distanceTo(zero: Uint8Array, w: number, h: number, far = 1e6): Float32Array {
  const d = new Float32Array(w * h);
  for (let i = 0; i < d.length; i += 1) d[i] = zero[i] ? 0 : far;
  const A = 1;
  const B = 1.4142;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      let v = d[i] as number;
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, (d[i - 1] as number) + A);
      if (y > 0) {
        v = Math.min(v, (d[i - w] as number) + A);
        if (x > 0) v = Math.min(v, (d[i - w - 1] as number) + B);
        if (x < w - 1) v = Math.min(v, (d[i - w + 1] as number) + B);
      }
      d[i] = v;
    }
  }
  for (let y = h - 1; y >= 0; y -= 1) {
    for (let x = w - 1; x >= 0; x -= 1) {
      const i = y * w + x;
      let v = d[i] as number;
      if (v === 0) continue;
      if (x < w - 1) v = Math.min(v, (d[i + 1] as number) + A);
      if (y < h - 1) {
        v = Math.min(v, (d[i + w] as number) + A);
        if (x < w - 1) v = Math.min(v, (d[i + w + 1] as number) + B);
        if (x > 0) v = Math.min(v, (d[i + w - 1] as number) + B);
      }
      d[i] = v;
    }
  }
  return d;
}

/**
 * Fills pixels where `valid` is 0 with picture content mirrored from the valid
 * pixels of the same row (so paint texture keeps the scale it has at that
 * height in the picture), then rows with nothing valid from the nearest filled
 * row. Works in place on RGBA bytes. Returns false if nothing was valid.
 */
export function mirrorFill(rgba: Uint8ClampedArray, valid: Uint8Array, w: number, h: number): boolean {
  const rowDone = new Uint8Array(h);
  const left = new Int32Array(w);
  const right = new Int32Array(w);
  const src = new Uint8ClampedArray(w * 4);
  let any = false;
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let count = 0;
    let last = -1;
    for (let x = 0; x < w; x += 1) {
      if (valid[row + x]) {
        last = x;
        count += 1;
      }
      left[x] = last;
    }
    if (count === 0) continue;
    any = true;
    rowDone[y] = 1;
    if (count === w) continue;
    last = -1;
    for (let x = w - 1; x >= 0; x -= 1) {
      if (valid[row + x]) last = x;
      right[x] = last;
    }
    src.set(rgba.subarray(row * 4, (row + w) * 4));
    // Reads a mirrored source pixel, falling back to the boundary pixel when the mirror image is not valid either.
    const pick = (boundary: number, mirrored: number): number => (mirrored >= 0 && mirrored < w && valid[row + mirrored] ? mirrored : boundary);
    for (let x = 0; x < w; x += 1) {
      if (valid[row + x]) continue;
      const l = left[x] as number;
      const r = right[x] as number;
      const o = (row + x) * 4;
      if (l >= 0 && r >= 0) {
        const sl = pick(l, l - (x - l) + 1) * 4;
        const sr = pick(r, r + (r - x) - 1) * 4;
        const t = (x - l) / (r - l);
        const s = t * t * (3 - 2 * t);
        for (let c = 0; c < 3; c += 1) rgba[o + c] = (src[sl + c] as number) * (1 - s) + (src[sr + c] as number) * s;
      } else {
        const b = l >= 0 ? l : r;
        const sIdx = pick(b, l >= 0 ? l - (x - l) + 1 : r + (r - x) - 1) * 4;
        for (let c = 0; c < 3; c += 1) rgba[o + c] = src[sIdx + c] as number;
      }
      rgba[o + 3] = 255;
    }
  }
  if (!any) return false;
  // Rows with no valid pixel: mirror about the nearest filled row.
  const nearest = new Int32Array(h);
  let lastRow = -1;
  for (let y = 0; y < h; y += 1) {
    if (rowDone[y]) lastRow = y;
    nearest[y] = lastRow;
  }
  lastRow = -1;
  for (let y = h - 1; y >= 0; y -= 1) {
    if (rowDone[y]) lastRow = y;
    const up = nearest[y] as number;
    if (rowDone[y]) continue;
    let from: number;
    if (up >= 0 && (lastRow < 0 || y - up <= lastRow - y)) {
      const m = up - (y - up) + 1;
      from = m >= 0 && rowDone[m] ? m : up;
    } else {
      const m = lastRow + (lastRow - y) - 1;
      from = m < h && rowDone[m] ? m : lastRow;
    }
    rgba.copyWithin(y * w * 4, from * w * 4, (from + 1) * w * 4);
  }
  return true;
}

/**
 * Fills missing values of a scalar image by linear interpolation along rows
 * between valid neighbours, then columns, then the global median. In place.
 */
export function fillScalar(values: Float32Array, valid: Uint8Array, w: number, h: number): void {
  const ok = Uint8Array.from(valid);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    let l = -1;
    for (let x = 0; x <= w; x += 1) {
      if (x < w && !ok[row + x]) continue;
      if (x - l > 1 && (l >= 0 || x < w)) {
        const a = l >= 0 ? (values[row + l] as number) : (values[row + x] as number);
        const b = x < w ? (values[row + x] as number) : a;
        for (let k = l + 1; k < x; k += 1) {
          const t = l >= 0 && x < w ? (k - l) / (x - l) : 0;
          values[row + k] = a + (b - a) * t;
          ok[row + k] = 2;
        }
      }
      l = x;
    }
  }
  for (let x = 0; x < w; x += 1) {
    let l = -1;
    for (let y = 0; y <= h; y += 1) {
      if (y < h && !ok[y * w + x]) continue;
      if (y - l > 1 && (l >= 0 || y < h)) {
        const a = l >= 0 ? (values[l * w + x] as number) : (values[y * w + x] as number);
        const b = y < h ? (values[y * w + x] as number) : a;
        for (let k = l + 1; k < y; k += 1) {
          const t = l >= 0 && y < h ? (k - l) / (y - l) : 0;
          values[k * w + x] = a + (b - a) * t;
          ok[k * w + x] = 2;
        }
      }
      l = y;
    }
  }
}

/**
 * Kuwahara filter: each pixel takes the mean of whichever neighbouring
 * quadrant is flattest. Removes detail but keeps edges, like blocked-in paint.
 */
export function kuwahara(rgba: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  const W = w + 1;
  const sums = [new Float64Array(W * (h + 1)), new Float64Array(W * (h + 1)), new Float64Array(W * (h + 1))];
  const sq = new Float64Array(W * (h + 1));
  for (let y = 0; y < h; y += 1) {
    let r = 0;
    let g = 0;
    let b = 0;
    let s = 0;
    for (let x = 0; x < w; x += 1) {
      const o = (y * w + x) * 4;
      const pr = rgba[o] as number;
      const pg = rgba[o + 1] as number;
      const pb = rgba[o + 2] as number;
      r += pr;
      g += pg;
      b += pb;
      const l = 0.3 * pr + 0.59 * pg + 0.11 * pb;
      s += l * l;
      const i = (y + 1) * W + x + 1;
      (sums[0] as Float64Array)[i] = ((sums[0] as Float64Array)[i - W] as number) + r;
      (sums[1] as Float64Array)[i] = ((sums[1] as Float64Array)[i - W] as number) + g;
      (sums[2] as Float64Array)[i] = ((sums[2] as Float64Array)[i - W] as number) + b;
      sq[i] = (sq[i - W] as number) + s;
    }
  }
  const area = (t: Float64Array, x0: number, y0: number, x1: number, y1: number): number =>
    (t[y1 * W + x1] as number) - (t[y0 * W + x1] as number) - (t[y1 * W + x0] as number) + (t[y0 * W + x0] as number);
  const s0 = sums[0] as Float64Array;
  const s1 = sums[1] as Float64Array;
  const s2 = sums[2] as Float64Array;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let best = Infinity;
      let br = 0;
      let bg = 0;
      let bb = 0;
      for (let q = 0; q < 4; q += 1) {
        const x0 = clamp(q & 1 ? x : x - radius, 0, w);
        const x1 = clamp(q & 1 ? x + radius + 1 : x + 1, 0, w);
        const y0 = clamp(q & 2 ? y : y - radius, 0, h);
        const y1 = clamp(q & 2 ? y + radius + 1 : y + 1, 0, h);
        const n = (x1 - x0) * (y1 - y0);
        if (n <= 0) continue;
        const r = area(s0, x0, y0, x1, y1) / n;
        const g = area(s1, x0, y0, x1, y1) / n;
        const b = area(s2, x0, y0, x1, y1) / n;
        const l = 0.3 * r + 0.59 * g + 0.11 * b;
        const variance = area(sq, x0, y0, x1, y1) / n - l * l;
        if (variance < best) {
          best = variance;
          br = r;
          bg = g;
          bb = b;
        }
      }
      const o = (y * w + x) * 4;
      out[o] = br;
      out[o + 1] = bg;
      out[o + 2] = bb;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Deterministic hash noise in [0, 1). */
export function hash2(x: number, y: number, seed = 0): number {
  let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 2147483647);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1], period-free. */
export function valueNoise(x: number, y: number, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = x - xi;
  const ty = y - yi;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

/** A few representative colours (k-means, a handful of iterations) of the RGBA pixels `pick` accepts. */
export function colourClusters(rgba: ArrayLike<number>, count: number, pick: (i: number) => boolean, k: number): [number, number, number][] {
  const samples: [number, number, number][] = [];
  const stride = Math.max(1, Math.floor(count / 4000));
  for (let i = 0; i < count; i += stride) if (pick(i)) samples.push([rgba[i * 4] as number, rgba[i * 4 + 1] as number, rgba[i * 4 + 2] as number]);
  if (samples.length === 0) return [];
  const lum = (p: [number, number, number]): number => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2];
  samples.sort((a, b) => lum(a) - lum(b));
  const kk = Math.min(k, samples.length);
  let centres = Array.from({ length: kk }, (_, j) => [...(samples[Math.floor(((j + 0.5) / kk) * samples.length)] as [number, number, number])] as [number, number, number]);
  for (let it = 0; it < 6; it += 1) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const p of samples) {
      let best = 0;
      let bestD = Infinity;
      centres.forEach((c, j) => {
        const dd = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2;
        if (dd < bestD) {
          bestD = dd;
          best = j;
        }
      });
      const s = sums[best] as number[];
      s[0]! += p[0];
      s[1]! += p[1];
      s[2]! += p[2];
      s[3]! += 1;
    }
    centres = centres.map((c, j) => {
      const s = sums[j] as number[];
      return (s[3] as number) > 0 ? [(s[0] as number) / (s[3] as number), (s[1] as number) / (s[3] as number), (s[2] as number) / (s[3] as number)] : c;
    }) as [number, number, number][];
  }
  return centres;
}

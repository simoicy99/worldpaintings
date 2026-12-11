/**
 * Filling what the picture does not show (behind a figure, under an object)
 * from the surrounding paint of the same layer.
 *
 * Two parts:
 *  - colour: a push-pull pyramid (normalised convolution at every scale), so a
 *    hole takes a smooth, distance-weighted mixture of the valid paint around
 *    it. The pyramid halves columns at every level but rows only at every
 *    other one, so a hole is filled mostly from the same height in the
 *    picture (sky from sky beside it, ground from ground beside it) and
 *    without the scanline streaks of row-wise copying;
 *  - grain: the fine structure of the valid paint on the same rows, copied by
 *    translation (never mirrored) across the hole and clipped in strength, so
 *    a fill has the picture's brushwork but no recognisable shapes or edges.
 */
import { boxBlur, clamp, distanceTo } from './raster';

/** Pixels within `radius` (chamfer distance) of a set pixel. */
export function dilate(mask: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const out = new Uint8Array(w * h);
  if (radius <= 0) {
    out.set(mask);
    return out;
  }
  const dist = distanceTo(mask, w, h);
  for (let i = 0; i < out.length; i += 1) out[i] = (dist[i] as number) <= radius ? 1 : 0;
  return out;
}

export function count(mask: Uint8Array): number {
  let c = 0;
  for (let i = 0; i < mask.length; i += 1) if (mask[i]) c += 1;
  return c;
}

interface Level {
  w: number;
  h: number;
  /** premultiplied colour, 3 per pixel */
  c: Float32Array;
  a: Float32Array;
  fx: number;
  fy: number;
}

/** Fills rgb (3 floats per pixel) where `valid` is 0. In place. */
function pushPull(rgb: Float32Array, valid: Uint8Array, w: number, h: number): void {
  const levels: Level[] = [];
  const c0 = new Float32Array(w * h * 3);
  const a0 = new Float32Array(w * h);
  for (let i = 0; i < w * h; i += 1) {
    if (!valid[i]) continue;
    a0[i] = 1;
    c0[i * 3] = rgb[i * 3] as number;
    c0[i * 3 + 1] = rgb[i * 3 + 1] as number;
    c0[i * 3 + 2] = rgb[i * 3 + 2] as number;
  }
  levels.push({ w, h, c: c0, a: a0, fx: 1, fy: 1 });
  let k = 0;
  while (levels.length < 24) {
    const top = levels[levels.length - 1] as Level;
    if (top.w <= 1 && top.h <= 1) break;
    const fx = top.w > 1 ? 2 : 1;
    const fy = top.h > 1 && (k % 2 === 1 || top.w <= 1) ? 2 : 1;
    k += 1;
    const nw = Math.ceil(top.w / fx);
    const nh = Math.ceil(top.h / fy);
    const c = new Float32Array(nw * nh * 3);
    const a = new Float32Array(nw * nh);
    for (let y = 0; y < top.h; y += 1) {
      const ny = Math.floor(y / fy);
      for (let x = 0; x < top.w; x += 1) {
        const nx = Math.floor(x / fx);
        const i = y * top.w + x;
        const j = ny * nw + nx;
        a[j]! += top.a[i] as number;
        c[j * 3]! += top.c[i * 3] as number;
        c[j * 3 + 1]! += top.c[i * 3 + 1] as number;
        c[j * 3 + 2]! += top.c[i * 3 + 2] as number;
      }
    }
    levels.push({ w: nw, h: nh, c, a, fx, fy });
  }
  // Normalise the coarsest level; then pull down, each level keeping what it has and taking the rest from above.
  const last = levels[levels.length - 1] as Level;
  let coarse = new Float32Array(last.w * last.h * 3);
  for (let i = 0; i < last.w * last.h; i += 1) {
    const a = last.a[i] as number;
    for (let ch = 0; ch < 3; ch += 1) coarse[i * 3 + ch] = a > 0 ? (last.c[i * 3 + ch] as number) / a : 128;
  }
  for (let li = levels.length - 2; li >= 0; li -= 1) {
    const L = levels[li] as Level;
    const up = levels[li + 1] as Level;
    const out = new Float32Array(L.w * L.h * 3);
    for (let y = 0; y < L.h; y += 1) {
      const sy = clamp((y + 0.5) / up.fy - 0.5, 0, up.h - 1);
      const y0 = Math.floor(sy);
      const y1 = Math.min(up.h - 1, y0 + 1);
      const ty = sy - y0;
      for (let x = 0; x < L.w; x += 1) {
        const i = y * L.w + x;
        const a = Math.min(1, L.a[i] as number);
        const sx = clamp((x + 0.5) / up.fx - 0.5, 0, up.w - 1);
        const x0 = Math.floor(sx);
        const x1 = Math.min(up.w - 1, x0 + 1);
        const tx = sx - x0;
        for (let ch = 0; ch < 3; ch += 1) {
          const p = (coarse[(y0 * up.w + x0) * 3 + ch] as number) * (1 - tx) + (coarse[(y0 * up.w + x1) * 3 + ch] as number) * tx;
          const q = (coarse[(y1 * up.w + x0) * 3 + ch] as number) * (1 - tx) + (coarse[(y1 * up.w + x1) * 3 + ch] as number) * tx;
          const from = p * (1 - ty) + q * ty;
          const own = (L.a[i] as number) > 0 ? (L.c[i * 3 + ch] as number) / (L.a[i] as number) : from;
          out[i * 3 + ch] = own * a + from * (1 - a);
        }
      }
    }
    coarse = out;
  }
  for (let i = 0; i < w * h; i += 1) {
    if (valid[i]) continue;
    rgb[i * 3] = coarse[i * 3] as number;
    rgb[i * 3 + 1] = coarse[i * 3 + 1] as number;
    rgb[i * 3 + 2] = coarse[i * 3 + 2] as number;
  }
}

/** Mean of the valid pixels around each pixel (normalised box blur), per channel. */
function validLowpass(rgb: Float32Array, valid: Uint8Array, w: number, h: number, radius: number): Float32Array {
  const n = w * h;
  const weight = new Float32Array(n);
  for (let i = 0; i < n; i += 1) weight[i] = valid[i] ? 1 : 0;
  const wb = boxBlur(weight, w, h, radius, 2);
  const out = new Float32Array(n * 3);
  const lane = new Float32Array(n);
  for (let ch = 0; ch < 3; ch += 1) {
    for (let i = 0; i < n; i += 1) lane[i] = valid[i] ? (rgb[i * 3 + ch] as number) : 0;
    const b = boxBlur(lane, w, h, radius, 2);
    for (let i = 0; i < n; i += 1) out[i * 3 + ch] = (wb[i] as number) > 1e-4 ? (b[i] as number) / (wb[i] as number) : 0;
  }
  return out;
}

export interface InpaintOptions {
  /** strength of the copied grain, 0..1 */
  grain?: number;
  /** pixels that must never lend their grain (a figure's soft halo), in addition to the hole */
  noSource?: Uint8Array;
}

/**
 * Fills RGBA bytes where `hole` is set from the pixels where it is not. In
 * place. Returns false (and leaves the image as it was) when nothing is valid.
 */
export function inpaint(rgba: Uint8ClampedArray, hole: Uint8Array, w: number, h: number, options: InpaintOptions = {}): boolean {
  const n = w * h;
  const valid = new Uint8Array(n);
  let validCount = 0;
  let holeCount = 0;
  for (let i = 0; i < n; i += 1) {
    if (hole[i]) holeCount += 1;
    else {
      valid[i] = 1;
      validCount += 1;
    }
  }
  if (validCount === 0) return false;
  if (holeCount === 0) return true;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 1) {
    rgb[i * 3] = rgba[i * 4] as number;
    rgb[i * 3 + 1] = rgba[i * 4 + 1] as number;
    rgb[i * 3 + 2] = rgba[i * 4 + 2] as number;
  }
  const original = Float32Array.from(rgb);
  pushPull(rgb, valid, w, h);
  {
    // The pyramid favours rows (bands continue at their height); soften row-to-row steps inside the hole so the
    // fill carries no scanline streaks.
    const r = Math.max(1, Math.round(h / 90));
    const col = new Float32Array(h);
    for (let x = 0; x < w; x += 1) {
      for (let ch = 0; ch < 3; ch += 1) {
        for (let y = 0; y < h; y += 1) col[y] = rgb[(y * w + x) * 3 + ch] as number;
        for (let y = 0; y < h; y += 1) {
          const i = y * w + x;
          if (valid[i]) continue;
          let sum = 0;
          let k = 0;
          for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy += 1) {
            sum += col[yy] as number;
            k += 1;
          }
          rgb[i * 3 + ch] = sum / k;
        }
      }
    }
  }

  const gain = clamp(options.grain ?? 0.75, 0, 1);
  if (gain > 0) {
    const source = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) source[i] = valid[i] && !(options.noSource && options.noSource[i]) ? 1 : 0;
    // fine grain and the middle scales (leaves, ripples, brushwork clumps), so a broad fill is not a smooth smear
    const radius = Math.max(2, Math.round(Math.max(w, h) / 32));
    const low = validLowpass(original, source, w, h, radius);
    // Typical grain amplitude, so strong contours (an edge, a figure's outline) are not carried across.
    let energy = 0;
    let used = 0;
    for (let i = 0; i < n; i += 7) {
      if (!source[i]) continue;
      for (let ch = 0; ch < 3; ch += 1) energy += ((original[i * 3 + ch] as number) - (low[i * 3 + ch] as number)) ** 2;
      used += 3;
    }
    const limit = 1.6 * Math.sqrt(energy / Math.max(1, used)) + 1;
    // Hole components: one translation per component, so the grain stays coherent (no shear between rows).
    const comp = new Int32Array(n).fill(-1);
    const spans: [number, number][] = [];
    for (let seed = 0; seed < n; seed += 1) {
      if (!hole[seed] || comp[seed] >= 0) continue;
      const id = spans.length;
      let x0 = w;
      let x1 = -1;
      const stack = [seed];
      comp[seed] = id;
      while (stack.length > 0) {
        const i = stack.pop() as number;
        const x = i % w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        const visit = (j: number): void => {
          if (!hole[j] || comp[j] >= 0) return;
          comp[j] = id;
          stack.push(j);
        };
        if (x > 0) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (i >= w) visit(i - w);
        if (i < n - w) visit(i + w);
      }
      spans.push([x0, x1]);
    }
    const dist = distanceTo(valid, w, h);
    for (let i = 0; i < n; i += 1) {
      const id = comp[i] as number;
      if (id < 0) continue;
      const x = i % w;
      const row = i - x;
      const span = spans[id] as [number, number];
      const L = span[1] - span[0] + 3;
      let from = -1;
      let tiled = 1;
      for (const xs of [x - L, x + L, x - 2 * L, x + 2 * L]) {
        if (xs >= 0 && xs < w && source[row + xs]) {
          from = row + xs;
          break;
        }
      }
      if (from < 0) {
        // A hole wider than the paint beside it (or one spanning the picture, joined lower down): the nearest
        // real paint along the row at a whole number of one fixed period, so every row is moved alike and the
        // copies never trace the hole's outline.
        const P = Math.max(8, Math.round(w * 0.17));
        const tries: number[] = [];
        for (let m = 1; m * P < w; m += 1) tries.push(x - m * P, x + m * P);
        for (const xs of tries) {
          if (xs >= 0 && xs < w && source[row + xs]) {
            from = row + xs;
            tiled = 0.6; // repeated copies are kept faint so they read as texture, not as duplicates
            break;
          }
        }
      }
      if (from < 0) continue;
      // Full grain a few pixels into the hole; none right at its border, where the real paint takes over.
      const fade = clamp(((dist[i] as number) - 0.5) / Math.max(3, radius * 0.5), 0, 1) * gain * tiled;
      for (let ch = 0; ch < 3; ch += 1) {
        const g = clamp((original[from * 3 + ch] as number) - (low[from * 3 + ch] as number), -limit, limit);
        rgb[i * 3 + ch] = (rgb[i * 3 + ch] as number) + g * fade;
      }
    }
  }
  for (let i = 0; i < n; i += 1) {
    if (!hole[i]) continue;
    rgba[i * 4] = clamp(rgb[i * 3] as number, 0, 255);
    rgba[i * 4 + 1] = clamp(rgb[i * 3 + 1] as number, 0, 255);
    rgba[i * 4 + 2] = clamp(rgb[i * 3 + 2] as number, 0, 255);
    rgba[i * 4 + 3] = 255;
  }
  return true;
}

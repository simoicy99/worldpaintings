/**
 * Pixel-level tools for the painted plate: polygon rasterising, mask
 * expansion, band-separated push-pull inpainting with transplanted brush
 * detail, and the relief occlusion id map. Pure typed-array code, no canvas.
 */

export type Outline = ReadonlyArray<readonly [number, number]>;

/**
 * Even-odd scanline fill of a normalised (top-left origin) outline into a
 * W x H byte grid, sampling pixel centres. `flipRows` writes row 0 at the
 * bottom (WebGL texture order).
 */
export function fillPolygon(
  grid: Uint8Array,
  W: number,
  H: number,
  outline: Outline,
  value: number,
  flipRows = false,
): void {
  const n = outline.length;
  if (n < 3) return;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    xs[i] = outline[i][0] * W;
    ys[i] = outline[i][1] * H;
    minY = Math.min(minY, ys[i]);
    maxY = Math.max(maxY, ys[i]);
  }
  const y0 = Math.max(0, Math.floor(minY - 0.5));
  const y1 = Math.min(H - 1, Math.ceil(maxY - 0.5));
  const hits: number[] = [];
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5;
    hits.length = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ya = ys[j];
      const yb = ys[i];
      if ((ya <= yc && yb > yc) || (yb <= yc && ya > yc)) {
        hits.push(xs[j] + ((yc - ya) / (yb - ya)) * (xs[i] - xs[j]));
      }
    }
    if (hits.length < 2) continue;
    hits.sort((a, b) => a - b);
    const row = (flipRows ? H - 1 - y : y) * W;
    for (let k = 0; k + 1 < hits.length; k += 2) {
      const a = Math.max(0, Math.ceil(hits[k] - 0.5));
      const b = Math.min(W - 1, Math.floor(hits[k + 1] - 0.5));
      for (let x = a; x <= b; x++) grid[row + x] = value;
    }
  }
}

/** Grows a binary mask by `radius` pixels (chamfer 3-4 distance, roughly Euclidean). */
export function dilate(mask: Uint8Array, W: number, H: number, radius: number): void {
  if (radius <= 0) return;
  const INF = 1 << 20;
  const d = new Int32Array(W * H);
  for (let i = 0; i < d.length; i++) d[i] = mask[i] ? 0 : INF;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = d[i];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, d[i - 1] + 3);
      if (y > 0) {
        v = Math.min(v, d[i - W] + 3);
        if (x > 0) v = Math.min(v, d[i - W - 1] + 4);
        if (x < W - 1) v = Math.min(v, d[i - W + 1] + 4);
      }
      d[i] = v;
    }
  }
  for (let y = H - 1; y >= 0; y--) {
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = d[i];
      if (v === 0) continue;
      if (x < W - 1) v = Math.min(v, d[i + 1] + 3);
      if (y < H - 1) {
        v = Math.min(v, d[i + W] + 3);
        if (x < W - 1) v = Math.min(v, d[i + W + 1] + 4);
        if (x > 0) v = Math.min(v, d[i + W - 1] + 4);
      }
      d[i] = v;
    }
  }
  const limit = radius * 3;
  for (let i = 0; i < d.length; i++) if (d[i] <= limit) mask[i] = 1;
}

interface Level {
  w: number;
  h: number;
  c: Float32Array; // premultiplied rgb
  a: Float32Array; // weight 0..1
}

/**
 * Fills masked pixels of an RGBA image in place.
 *
 * The image is split at row `split` (the painted horizon) and each band is
 * filled only from its own known pixels, so sky never bleeds into ground or
 * the reverse. Work is limited to the band's mask bounding box plus a margin.
 *
 * With a `guide` (an empty-landscape plate registered on the same pixels) the
 * hole takes the guide's own paint, matched in colour to the original along its
 * boundary and feathered from the unguided fill there (see guideBand). Without
 * one, low frequencies come from a push-pull pyramid
 * and brush grain is translated in tile by tile from nearby known paint (never
 * mirrored, so nothing reflects into a symmetric copy), with strong features
 * (a moon, a highlight, a dark limb) attenuated so no landmark is duplicated.
 */
export function inpaint(
  data: Uint8ClampedArray,
  W: number,
  H: number,
  mask: Uint8Array,
  split: number,
  guide?: Uint8ClampedArray | null,
): void {
  const s = Math.max(0, Math.min(H, Math.round(split)));
  const plain = guide ? data.slice() : data;
  fillBand(plain, W, mask, 0, s, coarseMean(plain, W, mask, 0, s));
  fillBand(plain, W, mask, s, H, coarseMean(plain, W, mask, s, H));
  if (!guide) return;
  const F = Math.max(6, Math.round(0.014 * Math.max(W, H)));
  guideBand(data, plain, W, mask, 0, s, guide, F);
  guideBand(data, plain, W, mask, s, H, guide, F);
}
/** Box sum of radius r along rows (or columns) of a w x h grid with `stride` channels. */
function boxLine(src: Float32Array, stride: number, w: number, h: number, r: number, horizontal: boolean): Float32Array {
  const out = new Float32Array(src.length);
  const lines = horizontal ? h : w;
  const len = horizontal ? w : h;
  for (let l = 0; l < lines; l++) {
    for (let c = 0; c < stride; c++) {
      const at = (k: number) => (horizontal ? l * w + k : k * w + l) * stride + c;
      let acc = 0;
      for (let k = 0; k < Math.min(len, r + 1); k++) acc += src[at(k)];
      for (let k = 0; k < len; k++) {
        out[at(k)] = acc;
        if (k + r + 1 < len) acc += src[at(k + r + 1)];
        if (k - r >= 0) acc -= src[at(k - r)];
      }
    }
  }
  return out;
}

/**
 * Guided fill of one band: the guide's own paint, shifted by the original-minus-guide difference
 * measured just outside the hole (clamped, lightly smoothed) and interpolated inward from the four
 * nearest boundary pixels along the row and the column (inverse distance), so a horizon crossing a
 * hole keeps its own colour on each side instead of being averaged across it. Within `F` pixels of
 * the boundary the result is feathered from the unguided fill (`plain`), which is continuous with
 * the surrounding brushwork, so no hole outline reads as an edge.
 */
function guideBand(
  data: Uint8ClampedArray,
  plain: Uint8ClampedArray,
  W: number,
  mask: Uint8Array,
  r0: number,
  r1: number,
  guide: Uint8ClampedArray,
  F: number,
): void {
  let minX = W;
  let maxX = -1;
  let minY = r1;
  let maxY = r0 - 1;
  for (let y = r0; y < r1; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return;
  const M = 6;
  const x0 = Math.max(0, minX - M);
  const x1 = Math.min(W - 1, maxX + M);
  const y0 = Math.max(r0, minY - M);
  const y1 = Math.min(r1 - 1, maxY + M);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const n = w * h;
  const LIM = 32;
  const dif = new Float32Array(n * 3);
  const wk = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gi = (y + y0) * W + (x + x0);
      if (mask[gi]) continue;
      const li = y * w + x;
      wk[li] = 1;
      for (let ch = 0; ch < 3; ch++) dif[li * 3 + ch] = Math.max(-LIM, Math.min(LIM, data[gi * 4 + ch] - guide[gi * 4 + ch]));
    }
  }
  // separable box smoothing (radius 4) of the known differences, normalised by the known weight
  const R = 4;
  const blur = (src: Float32Array, stride: number, horizontal: boolean) => boxLine(src, stride, w, h, R, horizontal);
  const sd = blur(blur(dif, 3, true), 3, false);
  const sw = blur(blur(wk, 1, true), 1, false);
  const acc = new Float32Array(n * 3);
  const accW = new Float32Array(n);
  const minD = new Float32Array(n).fill(1e9);
  const take = (li: number, from: number, d: number) => {
    const wt = 1 / d;
    const s = sw[from] > 0 ? 1 / sw[from] : 0;
    acc[li * 3] += wt * sd[from * 3] * s;
    acc[li * 3 + 1] += wt * sd[from * 3 + 1] * s;
    acc[li * 3 + 2] += wt * sd[from * 3 + 2] * s;
    accW[li] += wt;
    if (d < minD[li]) minD[li] = d;
  };
  for (let y = 0; y < h; y++) {
    let last = -1;
    for (let x = 0; x < w; x++) {
      const li = y * w + x;
      if (wk[li]) last = x;
      else if (last >= 0) take(li, y * w + last, x - last);
    }
    last = -1;
    for (let x = w - 1; x >= 0; x--) {
      const li = y * w + x;
      if (wk[li]) last = x;
      else if (last >= 0) take(li, y * w + last, last - x);
    }
  }
  for (let x = 0; x < w; x++) {
    let last = -1;
    for (let y = 0; y < h; y++) {
      const li = y * w + x;
      if (wk[li]) last = y;
      else if (last >= 0) take(li, last * w + x, y - last);
    }
    last = -1;
    for (let y = h - 1; y >= 0; y--) {
      const li = y * w + x;
      if (wk[li]) last = y;
      else if (last >= 0) take(li, last * w + x, last - y);
    }
  }
  // one field (boundary differences outside, interpolated inside), softened so the four-way
  // interpolation leaves no crosses at inner corners of a hole
  const field = new Float32Array(n * 3);
  const one = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) {
    const s = wk[i] ? (sw[i] > 0 ? 1 / sw[i] : 0) : accW[i] > 0 ? 1 / accW[i] : 0;
    const src = wk[i] ? sd : acc;
    for (let ch = 0; ch < 3; ch++) field[i * 3 + ch] = src[i * 3 + ch] * s;
  }
  const R2 = Math.max(4, Math.round(F / 2));
  const soft = (src: Float32Array, stride: number) => {
    let a = src;
    for (const horizontal of [true, false, true, false]) a = boxLine(a, stride, w, h, R2, horizontal);
    return a;
  };
  const fs = soft(field, 3);
  const fn = soft(one, 1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const li = y * w + x;
      if (wk[li]) continue;
      const gi = (y + y0) * W + (x + x0);
      const t0 = Math.min(1, Math.max(0, minD[li] / F));
      const t = t0 * t0 * (3 - 2 * t0);
      for (let ch = 0; ch < 3; ch++) {
        const g = guide[gi * 4 + ch] + fs[li * 3 + ch] / fn[li];
        data[gi * 4 + ch] = plain[gi * 4 + ch] + (g - plain[gi * 4 + ch]) * t;
      }
    }
  }
}

const CB = 8; // block size of the coarse low-pass used to isolate brush detail

interface Coarse {
  r0: number; // first row of the band (blocks never straddle the horizon split)
  bw: number;
  bh: number;
  c: Float32Array; // mean rgb of the known pixels of each block (or -1 when none)
}

function coarseMean(data: Uint8ClampedArray, W: number, mask: Uint8Array, r0: number, r1: number): Coarse {
  const bw = Math.ceil(W / CB);
  const bh = Math.max(1, Math.ceil((r1 - r0) / CB));
  const c = new Float32Array(bw * bh * 3);
  const n = new Float32Array(bw * bh);
  for (let y = r0; y < r1; y++) {
    const by = (((y - r0) / CB) | 0) * bw;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (mask[i]) continue;
      const b = by + ((x / CB) | 0);
      n[b]++;
      c[b * 3] += data[i * 4];
      c[b * 3 + 1] += data[i * 4 + 1];
      c[b * 3 + 2] += data[i * 4 + 2];
    }
  }
  for (let b = 0; b < n.length; b++) {
    if (n[b] > 0) {
      c[b * 3] /= n[b];
      c[b * 3 + 1] /= n[b];
      c[b * 3 + 2] /= n[b];
    } else c[b * 3] = -1;
  }
  return { r0, bw, bh, c };
}

/** Bilinear coarse mean at pixel (x, y); falls back to `own` where a block has no known paint. */
function coarseAt(k: Coarse, x: number, y: number, ch: number, own: number): number {
  const fx = Math.min(k.bw - 1, Math.max(0, (x + 0.5) / CB - 0.5));
  const fy = Math.min(k.bh - 1, Math.max(0, (y - k.r0 + 0.5) / CB - 0.5));
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = fx - ix;
  const ty = fy - iy;
  const jx = Math.min(k.bw - 1, ix + 1);
  const jy = Math.min(k.bh - 1, iy + 1);
  let s = 0;
  let w = 0;
  const add = (bx: number, by: number, wt: number) => {
    const b = by * k.bw + bx;
    if (wt <= 0 || k.c[b * 3] < 0) return;
    s += k.c[b * 3 + ch] * wt;
    w += wt;
  };
  add(ix, iy, (1 - tx) * (1 - ty));
  add(jx, iy, tx * (1 - ty));
  add(ix, jy, (1 - tx) * ty);
  add(jx, jy, tx * ty);
  return w > 0 ? s / w : own;
}

/**
 * Push-pull completion of a premultiplied level (weights 0..1): returns complete,
 * non-premultiplied colours for every pixel, known ones unchanged.
 */
function pullPush(base: Level): Float32Array {
  const levels: Level[] = [base];
  while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
    const p = levels[levels.length - 1];
    const nw = Math.max(1, Math.ceil(p.w / 2));
    const nh = Math.max(1, Math.ceil(p.h / 2));
    const q: Level = { w: nw, h: nh, c: new Float32Array(nw * nh * 3), a: new Float32Array(nw * nh) };
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const pi = y * p.w + x;
        const qi = (y >> 1) * nw + (x >> 1);
        q.a[qi] += p.a[pi];
        q.c[qi * 3] += p.c[pi * 3];
        q.c[qi * 3 + 1] += p.c[pi * 3 + 1];
        q.c[qi * 3 + 2] += p.c[pi * 3 + 2];
      }
    }
    for (let i = 0; i < nw * nh; i++) {
      const a = q.a[i];
      if (a > 1) {
        q.c[i * 3] /= a;
        q.c[i * 3 + 1] /= a;
        q.c[i * 3 + 2] /= a;
        q.a[i] = 1;
      }
    }
    levels.push(q);
  }
  let parentCol: Float32Array | null = null;
  let parent: Level | null = null;
  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l];
    const out = new Float32Array(L.w * L.h * 3);
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        const k = 1 - L.a[i];
        out[i * 3] = L.c[i * 3];
        out[i * 3 + 1] = L.c[i * 3 + 1];
        out[i * 3 + 2] = L.c[i * 3 + 2];
        if (!parent || !parentCol || k <= 0) continue;
        const fx = Math.min(parent.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
        const fy = Math.min(parent.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        const jx = Math.min(parent.w - 1, ix + 1);
        const jy = Math.min(parent.h - 1, iy + 1);
        for (let ch = 0; ch < 3; ch++) {
          const v00 = parentCol[(iy * parent.w + ix) * 3 + ch];
          const v10 = parentCol[(iy * parent.w + jx) * 3 + ch];
          const v01 = parentCol[(jy * parent.w + ix) * 3 + ch];
          const v11 = parentCol[(jy * parent.w + jx) * 3 + ch];
          out[i * 3 + ch] += k * ((v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty);
        }
      }
    }
    parentCol = out;
    parent = L;
  }
  return parentCol as Float32Array;
}

/**
 * Smooth completion of a sparse colour field on a w x h grid (`a` = weight per cell, `c` =
 * rgb already multiplied by it). Exported for the surround's colour membrane.
 */
export function membrane(c: Float32Array, a: Float32Array, w: number, h: number): Float32Array {
  return pullPush({ w, h, c, a });
}

function fillBand(
  data: Uint8ClampedArray,
  W: number,
  mask: Uint8Array,
  r0: number,
  r1: number,
  coarse: Coarse,
): void {
  if (r1 - r0 < 1) return;
  let minX = W;
  let maxX = -1;
  let minY = r1;
  let maxY = r0 - 1;
  for (let y = r0; y < r1; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      if (!mask[row + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return;
  const margin = Math.round(24 + 0.25 * Math.max(maxX - minX, maxY - minY));
  const x0 = Math.max(0, minX - margin);
  const x1 = Math.min(W - 1, maxX + margin);
  const y0 = Math.max(r0, minY - margin);
  const y1 = Math.min(r1 - 1, maxY + margin);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;

  // level 0: known paint
  const base: Level = { w, h, c: new Float32Array(w * h * 3), a: new Float32Array(w * h) };
  let known = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gi = (y + y0) * W + (x + x0);
      const li = y * w + x;
      if (mask[gi]) continue;
      known++;
      base.a[li] = 1;
      for (let ch = 0; ch < 3; ch++) base.c[li * 3 + ch] = data[gi * 4 + ch];
    }
  }
  if (known === 0) return; // a band fully covered by reliefs keeps its original paint
  const fill = pullPush(base);

  // brush grain, translated tile by tile from the nearest mostly-known tile of the same band
  const TS = Math.max(16, Math.round(Math.max(W, r1 - r0, 600) / 48));
  const H = data.length / 4 / W;
  const known01 = (x: number, y: number): boolean => x >= 0 && x < W && y >= r0 && y < r1 && y < H && !mask[y * W + x];
  const nx = Math.ceil(w / TS);
  const ny = Math.ceil(h / TS);
  const offX = new Int32Array(nx * ny);
  const offY = new Int32Array(nx * ny);
  const okT = new Uint8Array(nx * ny);
  const cands: Array<[number, number]> = [];
  for (let k = 1; k <= 14; k++) {
    cands.push([k, 0], [-k, 0]);
    if (k <= 6) cands.push([0, -k], [0, k], [k, -k], [-k, k], [k, k], [-k, -k]);
  }
  cands.sort((a, b) => Math.hypot(a[0], a[1] * 1.3) - Math.hypot(b[0], b[1] * 1.3));
  for (let ty = 0; ty < ny; ty++) {
    for (let tx = 0; tx < nx; tx++) {
      const t = ty * nx + tx;
      const gx = x0 + tx * TS;
      const gy = y0 + ty * TS;
      // a stable per-tile rotation of the candidate order, so neighbouring tiles rarely copy the same source
      const r = (tx * 7 + ty * 13) % 4;
      for (let ci = 0; ci < cands.length; ci++) {
        const [cx, cy] = cands[ci < 4 ? (ci + r) % 4 : ci];
        const ox = cx * TS;
        const oy = cy * TS;
        let good = 0;
        for (let sy = 0; sy < 5; sy++) {
          for (let sx = 0; sx < 5; sx++) {
            if (known01(gx + ox + (((sx + 0.5) * TS) / 5 | 0), gy + oy + (((sy + 0.5) * TS) / 5 | 0))) good++;
          }
        }
        if (good >= 22) {
          offX[t] = ox;
          offY[t] = oy;
          okT[t] = 1;
          break;
        }
      }
    }
  }
  const k = coarse;
  const det = [0, 0, 0];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const li = y * w + x;
      if (base.a[li] > 0) continue;
      const gx = x + x0;
      const gy = y + y0;
      const gi = gy * W + gx;
      const fx = Math.min(nx - 1, Math.max(0, (x + 0.5) / TS - 0.5));
      const fy = Math.min(ny - 1, Math.max(0, (y + 0.5) / TS - 0.5));
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const ax = fx - ix;
      const ay = fy - iy;
      det[0] = det[1] = det[2] = 0;
      let wsum = 0;
      for (let q = 0; q < 4; q++) {
        const tx = Math.min(nx - 1, ix + (q & 1));
        const ty = Math.min(ny - 1, iy + (q >> 1));
        const wt = ((q & 1) ? ax : 1 - ax) * ((q >> 1) ? ay : 1 - ay);
        const t = ty * nx + tx;
        if (wt <= 0 || !okT[t]) continue;
        const sx = gx + offX[t];
        const sy = gy + offY[t];
        if (!known01(sx, sy)) continue;
        const si = (sy * W + sx) * 4;
        for (let ch = 0; ch < 3; ch++) det[ch] += (data[si + ch] - coarseAt(k, sx, sy, ch, data[si + ch])) * wt;
        wsum += wt;
      }
      if (wsum > 0) {
        for (let ch = 0; ch < 3; ch++) det[ch] /= wsum;
      }
      // strong features are not grain: a moon or a limb copied in would read as a second one
      const lum = 0.3 * det[0] + 0.59 * det[1] + 0.11 * det[2];
      const att = (0.8 * Math.min(1, wsum * 1.5)) / (1 + (lum / 26) ** 2);
      for (let ch = 0; ch < 3; ch++) {
        data[gi * 4 + ch] = fill[li * 3 + ch] + Math.max(-36, Math.min(36, det[ch] * att));
      }
    }
  }
}

/** Mean sRGB byte colour of a rectangular region of an RGBA image. */
export function meanColor(
  data: Uint8ClampedArray,
  W: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  step = 1,
): [number, number, number] {
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let y = y0; y < y1; y += step) {
    for (let x = x0; x < x1; x += step) {
      const i = (y * W + x) * 4;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n++;
    }
  }
  n = Math.max(1, n);
  return [r / n, g / n, b / n];
}

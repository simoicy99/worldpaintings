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
 * Low frequencies come from a push-pull pyramid; brush detail is mirrored in
 * from the nearest unmasked pixels of the same row so the fill keeps the
 * painting's grain instead of reading as a smear.
 */
export function inpaint(data: Uint8ClampedArray, W: number, H: number, mask: Uint8Array, split: number): void {
  const s = Math.max(0, Math.min(H, Math.round(split)));
  fillBand(data, W, mask, 0, s);
  fillBand(data, W, mask, s, H);
}

function fillBand(data: Uint8ClampedArray, W: number, mask: Uint8Array, r0: number, r1: number): void {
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

  // level 0 of the pyramid
  const base: Level = { w, h, c: new Float32Array(w * h * 3), a: new Float32Array(w * h) };
  let known = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gi = (y + y0) * W + (x + x0);
      const li = y * w + x;
      if (mask[gi]) continue;
      known++;
      base.a[li] = 1;
      base.c[li * 3] = data[gi * 4];
      base.c[li * 3 + 1] = data[gi * 4 + 1];
      base.c[li * 3 + 2] = data[gi * 4 + 2];
    }
  }
  if (known === 0) return; // a band fully covered by reliefs keeps its original paint

  // push: weighted downsampling until a single pixel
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

  // pull: complete each level from its (already complete) parent, bilinear
  const low: Float32Array[] = []; // complete colours per level (not premultiplied)
  for (let l = levels.length - 1; l >= 0; l--) {
    const L = levels[l];
    const out = new Float32Array(L.w * L.h * 3);
    const parent = l + 1 < levels.length ? { lv: levels[l + 1], col: low[l + 1] } : null;
    for (let y = 0; y < L.h; y++) {
      for (let x = 0; x < L.w; x++) {
        const i = y * L.w + x;
        const a = L.a[i];
        let pr = 0;
        let pg = 0;
        let pb = 0;
        if (parent && a < 1) {
          const P = parent.lv;
          const fx = Math.min(P.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5));
          const fy = Math.min(P.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
          const ix = Math.floor(fx);
          const iy = Math.floor(fy);
          const tx = fx - ix;
          const ty = fy - iy;
          const jx = Math.min(P.w - 1, ix + 1);
          const jy = Math.min(P.h - 1, iy + 1);
          const col = parent.col;
          for (let ch = 0; ch < 3; ch++) {
            const v00 = col[(iy * P.w + ix) * 3 + ch];
            const v10 = col[(iy * P.w + jx) * 3 + ch];
            const v01 = col[(jy * P.w + ix) * 3 + ch];
            const v11 = col[(jy * P.w + jx) * 3 + ch];
            const v = (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
            if (ch === 0) pr = v;
            else if (ch === 1) pg = v;
            else pb = v;
          }
        }
        // premultiplied colour with weight a <= 1, completed by the parent for the missing share
        const k = 1 - a;
        out[i * 3] = L.c[i * 3] + k * pr;
        out[i * 3 + 1] = L.c[i * 3 + 1] + k * pg;
        out[i * 3 + 2] = L.c[i * 3 + 2] + k * pb;
      }
    }
    low[l] = out;
  }
  const fill = low[0];

  // local low-pass of the known paint (level 3 of the completed pyramid) to isolate brush-scale detail
  const blurLevel = Math.min(3, levels.length - 1);
  const BL = levels[blurLevel];
  const blur = low[blurLevel];
  const scale = 1 << blurLevel;
  const lowAt = (x: number, y: number, ch: number): number => {
    const fx = Math.min(BL.w - 1, Math.max(0, (x + 0.5) / scale - 0.5));
    const fy = Math.min(BL.h - 1, Math.max(0, (y + 0.5) / scale - 0.5));
    const ix = Math.floor(fx);
    const iy = Math.floor(fy);
    const tx = fx - ix;
    const ty = fy - iy;
    const jx = Math.min(BL.w - 1, ix + 1);
    const jy = Math.min(BL.h - 1, iy + 1);
    const v00 = blur[(iy * BL.w + ix) * 3 + ch];
    const v10 = blur[(iy * BL.w + jx) * 3 + ch];
    const v01 = blur[(jy * BL.w + ix) * 3 + ch];
    const v11 = blur[(jy * BL.w + jx) * 3 + ch];
    return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
  };
  const isKnown = (x: number, y: number): boolean =>
    x >= 0 && x < w && y >= 0 && y < h && base.a[y * w + x] > 0;

  for (let y = 0; y < h; y++) {
    let x = 0;
    while (x < w) {
      if (base.a[y * w + x] > 0) {
        x++;
        continue;
      }
      let e = x;
      while (e + 1 < w && base.a[y * w + e + 1] === 0) e++;
      // masked run [x, e] on this row
      for (let m = x; m <= e; m++) {
        const left = m - x;
        const right = e - m;
        // mirror across the nearer run edge, falling back to the other side or the row above/below
        let sx = left <= right ? x - 1 - left : e + 1 + right;
        let sy = y;
        if (!isKnown(sx, sy)) sx = left <= right ? e + 1 + right : x - 1 - left;
        if (!isKnown(sx, sy)) {
          sx = m;
          sy = -1;
          for (let k = 1; k < h; k++) {
            if (isKnown(m, y - k)) {
              sy = y - k - (k - 1);
              break;
            }
            if (isKnown(m, y + k)) {
              sy = y + k + (k - 1);
              break;
            }
          }
          if (!isKnown(sx, sy)) sy = -1;
        }
        const li = y * w + m;
        const gi = (y + y0) * W + (m + x0);
        const dist = Math.min(left, right) + 1;
        const fade = 0.9 * Math.max(0.45, 1 - dist / 260);
        for (let ch = 0; ch < 3; ch++) {
          let v = fill[li * 3 + ch];
          if (sy >= 0) {
            const sgi = (sy + y0) * W + (sx + x0);
            const detail = data[sgi * 4 + ch] - lowAt(sx, sy, ch);
            v += Math.max(-70, Math.min(70, detail)) * fade;
          }
          data[gi * 4 + ch] = v;
        }
      }
      x = e + 1;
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

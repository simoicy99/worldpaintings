// Pure pre/post-processing for the depth model. No DOM, no runtime imports.

/** Smallest model input edge we will ever send (4 ViT patches). */
const MIN_EDGE = 56;

/**
 * Model input size for an image: aspect preserved, longest edge = `longSide`,
 * both edges rounded to the nearest multiple of `multiple` (DPTImageProcessor
 * keep_aspect_ratio + ensure_multiple_of, with our own bounded size in place
 * of the reference 518). Width stays width, height stays height.
 */
export function chooseInputSize(
  srcWidth: number,
  srcHeight: number,
  longSide: number,
  multiple: number,
): { width: number; height: number } {
  const long = Math.max(multiple, Math.round(longSide / multiple) * multiple);
  const scale = long / Math.max(srcWidth, srcHeight);
  const fit = (edge: number) =>
    Math.min(long, Math.max(MIN_EDGE, Math.round((edge * scale) / multiple) * multiple));
  return { width: fit(srcWidth), height: fit(srcHeight) };
}

/**
 * RGBA bytes (row-major, row 0 at the top) → planar float32 [1, 3, H, W]:
 * rescale by 1/255, then (x - mean) / std per channel. Alpha is ignored; the
 * caller composites onto an opaque background first.
 */
export function rgbaToNchw(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  mean: readonly [number, number, number],
  std: readonly [number, number, number],
): Float32Array {
  const plane = width * height;
  if (rgba.length < plane * 4) throw new Error('pixel buffer is shorter than width × height × 4');
  const out = new Float32Array(plane * 3);
  // Fold rescale and normalise into one multiply-add per channel.
  const a0 = 1 / (255 * std[0]), b0 = -mean[0] / std[0];
  const a1 = 1 / (255 * std[1]), b1 = -mean[1] / std[1];
  const a2 = 1 / (255 * std[2]), b2 = -mean[2] / std[2];
  for (let i = 0, p = 0; i < plane; i++, p += 4) {
    out[i] = rgba[p] * a0 + b0;
    out[plane + i] = rgba[p + 1] * a1 + b1;
    out[2 * plane + i] = rgba[p + 2] * a2 + b2;
  }
  return out;
}

/** Fraction of pixels clipped at each end when stretching to [0, 1]. */
export const NORMALIZE_TAIL = 0.01;

/**
 * Relative inverse depth (larger = nearer, any affine scale) → [0, 1] with
 * near = 1, stretched between the 1st and 99th percentiles so a few extreme
 * pixels cannot flatten the rest. Returns null for non-finite or flat output.
 */
export function normalizeInverseDepth(raw: ArrayLike<number>): Float32Array | null {
  const n = raw.length;
  if (n === 0) return null;
  const sorted = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = raw[i];
    if (!Number.isFinite(v)) return null;
    sorted[i] = v;
  }
  sorted.sort();
  const lo = sorted[Math.floor((n - 1) * NORMALIZE_TAIL)];
  const hi = sorted[Math.ceil((n - 1) * (1 - NORMALIZE_TAIL))];
  const span = hi - lo;
  if (!(span > 1e-6 * Math.max(1, Math.abs(hi)))) return null;
  const out = new Float32Array(n);
  const k = 1 / span;
  for (let i = 0; i < n; i++) {
    const v = (raw[i] - lo) * k;
    out[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  return out;
}

/**
 * U2-Net preprocessing (rembg): RGBA squashed to size x size → planar float32
 * [1, 3, H, W]; channel values are divided by the image's maximum channel value
 * (not 255) before ImageNet mean/std, as in the reference implementation.
 */
export function rgbaToNchwMaxScaled(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  mean: readonly [number, number, number],
  std: readonly [number, number, number],
): Float32Array {
  const plane = width * height;
  if (rgba.length < plane * 4) throw new Error('pixel buffer is shorter than width × height × 4');
  let max = 1e-6;
  for (let i = 0, p = 0; i < plane; i++, p += 4) {
    if (rgba[p] > max) max = rgba[p];
    if (rgba[p + 1] > max) max = rgba[p + 1];
    if (rgba[p + 2] > max) max = rgba[p + 2];
  }
  const out = new Float32Array(plane * 3);
  const inv = 1 / max;
  for (let i = 0, p = 0; i < plane; i++, p += 4) {
    out[i] = (rgba[p] * inv - mean[0]) / std[0];
    out[plane + i] = (rgba[p + 1] * inv - mean[1]) / std[1];
    out[2 * plane + i] = (rgba[p + 2] * inv - mean[2]) / std[2];
  }
  return out;
}

/**
 * Raw U2-Net saliency probabilities (sigmoid, nominally [0, 1], square or not)
 * → min-max stretched (as rembg does), bilinearly resampled to outWidth ×
 * outHeight with pixel-centre alignment, 1 = foreground. Returns null when the
 * prediction is non-finite, nearly flat, never confidently foreground, or
 * claims almost nothing / almost everything, so callers never see a mask that
 * carries no information.
 */
export function saliencyMask(
  raw: ArrayLike<number>,
  srcWidth: number,
  srcHeight: number,
  outWidth: number,
  outHeight: number,
): Float32Array | null {
  if (raw.length !== srcWidth * srcHeight || raw.length === 0) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < raw.length; i++) {
    const v = raw[i];
    if (!Number.isFinite(v)) return null;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const span = hi - lo;
  if (!(span >= 0.25) || hi < 0.5) return null;
  const small = new Float32Array(raw.length);
  const k = 1 / span;
  for (let i = 0; i < raw.length; i++) small[i] = Math.min(1, Math.max(0, (raw[i] - lo) * k));

  const out = new Float32Array(outWidth * outHeight);
  const sx = srcWidth / outWidth;
  const sy = srcHeight / outHeight;
  let covered = 0;
  for (let y = 0; y < outHeight; y++) {
    const fy = Math.min(srcHeight - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(srcHeight - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < outWidth; x++) {
      const fx = Math.min(srcWidth - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(srcWidth - 1, x0 + 1);
      const wx = fx - x0;
      const top = small[y0 * srcWidth + x0] * (1 - wx) + small[y0 * srcWidth + x1] * wx;
      const bottom = small[y1 * srcWidth + x0] * (1 - wx) + small[y1 * srcWidth + x1] * wx;
      const v = top * (1 - wy) + bottom * wy;
      out[y * outWidth + x] = v;
      if (v > 0.5) covered++;
    }
  }
  const fraction = covered / out.length;
  if (fraction < 0.005 || fraction > 0.97) return null;
  return out;
}

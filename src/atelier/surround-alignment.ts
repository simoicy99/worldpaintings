/**
 * Alignment of each generated surround onto its registered square.
 *
 * Every surround was generated from a guide that placed the museum canvas at `source_rect_uv` of a
 * wider square (references/<id>/surround/registration.json, kept unchanged as provenance), but the
 * generator did not hold that geometry: most plates re-frame the painting far larger, so their
 * horizon, ridge or vanishing point sits well away from the museum's, and seen from the painter's
 * eye the generated landscape floats as a second horizon above (or below) the real one.
 *
 * Each entry anchors measured features per axis: `p`, where the museum painting puts the feature in
 * the registered square (rect + museum uv × rect size), and `q`, where the generated image has it.
 * The generated square is resampled piecewise-linearly through the anchors with its edges pinned
 * (0 → 0, 1 → 1). With one anchor per axis that is a separate uniform scale on each side of it: about
 * the horizon a change of eye height (the ground keeps its perspective, the sky simply rises), about
 * a vanishing point a change of field of view (lines through it stay straight). Nothing is painted or
 * invented; the museum canvas, its crop and the front view are untouched. Worlds without an entry
 * (or with an invalid one) are drawn exactly as before.
 */

/** [p, q]: square coordinate where the museum has the feature, coordinate where the generated image has it. */
type Knot = readonly [number, number];

interface Alignment {
  readonly u?: readonly Knot[];
  readonly v?: readonly Knot[];
}

const ALIGN: Readonly<Record<string, Alignment>> = {};

export interface SurroundWarp {
  /** registered-square coordinate → generated-image coordinate, per axis (both normalised, top-left) */
  readonly u: (p: number) => number;
  readonly v: (p: number) => number;
}

function axis(knots: readonly Knot[] | undefined): ((p: number) => number) | null {
  if (!knots || knots.length === 0) return null;
  const k: Knot[] = [[0, 0], ...knots, [1, 1]];
  for (let i = 1; i < k.length; i++) {
    // strictly increasing in both, so the map is monotone and stays inside the generated square
    if (!(k[i][0] > k[i - 1][0]) || !(k[i][1] > k[i - 1][1])) return null;
  }
  return (p: number) => {
    const x = Math.min(1, Math.max(0, p));
    let i = 1;
    while (i < k.length - 1 && x > k[i][0]) i++;
    const [p0, q0] = k[i - 1];
    const [p1, q1] = k[i];
    return q0 + ((x - p0) / (p1 - p0)) * (q1 - q0);
  };
}

const identity = (p: number) => p;
const warps = new WeakMap<object, SurroundWarp>();

/** Remembers the alignment registered for `id` against its rect (null when it has none). */
export function bindAlignment<T extends object>(rect: T, id: string): T {
  const a = ALIGN[id];
  const u = axis(a?.u);
  const v = axis(a?.v);
  if (u || v) warps.set(rect, { u: u ?? identity, v: v ?? identity });
  return rect;
}

export function alignmentOf(rect: object): SurroundWarp | null {
  return warps.get(rect) ?? null;
}

interface Taps {
  off: Int32Array;
  idx: Int32Array;
  w: Float32Array;
}

/**
 * 1D resampling taps: output cell i covers square [a + (b - a) i / n, a + (b - a) (i + 1) / n], mapped
 * into the source. Box-averaged where the source span exceeds a pixel, linear where it is smaller.
 */
function taps(n: number, a: number, b: number, map: (p: number) => number, size: number): Taps {
  const off = new Int32Array(n + 1);
  const idx: number[] = [];
  const w: number[] = [];
  const clamp = (k: number) => Math.min(size - 1, Math.max(0, k));
  let lo = map(a) * size;
  for (let i = 0; i < n; i++) {
    const hi = map(a + ((b - a) * (i + 1)) / n) * size;
    const s0 = Math.min(lo, hi);
    const s1 = Math.max(lo, hi);
    if (s1 - s0 >= 1) {
      for (let k = Math.floor(s0); k < Math.ceil(s1); k++) {
        const cover = Math.min(s1, k + 1) - Math.max(s0, k);
        if (cover > 1e-6) {
          idx.push(clamp(k));
          w.push(cover / (s1 - s0));
        }
      }
    } else {
      const c = (s0 + s1) / 2 - 0.5;
      const k = Math.floor(c);
      const t = c - k;
      idx.push(clamp(k), clamp(k + 1));
      w.push(1 - t, t);
    }
    off[i + 1] = idx.length;
    lo = hi;
  }
  return { off, idx: Int32Array.from(idx), w: Float32Array.from(w) };
}

/**
 * Draws `region` ([left, top, right, bottom] of the registered square) of the generated surround
 * into `g` at W × H. Without an alignment this is the plain crop-and-scale it always was.
 */
export function drawSurround(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  region: readonly [number, number, number, number],
  W: number,
  H: number,
  warp: SurroundWarp | null,
): void {
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  if (!warp) {
    g.drawImage(img, region[0] * sw, region[1] * sh, (region[2] - region[0]) * sw, (region[3] - region[1]) * sh, 0, 0, W, H);
    return;
  }
  const c = document.createElement('canvas');
  c.width = sw;
  c.height = sh;
  const sg = c.getContext('2d', { willReadFrequently: true });
  if (!sg) {
    g.drawImage(img, region[0] * sw, region[1] * sh, (region[2] - region[0]) * sw, (region[3] - region[1]) * sh, 0, 0, W, H);
    return;
  }
  sg.drawImage(img, 0, 0);
  const src = sg.getImageData(0, 0, sw, sh).data;
  const tx = taps(W, region[0], region[2], warp.u, sw);
  const ty = taps(H, region[1], region[3], warp.v, sh);
  // only the source rows the vertical pass reads
  let r0 = sh;
  let r1 = 0;
  for (let i = 0; i < ty.idx.length; i++) {
    r0 = Math.min(r0, ty.idx[i]);
    r1 = Math.max(r1, ty.idx[i]);
  }
  const rows = r1 - r0 + 1;
  const mid = new Float32Array(W * rows * 3);
  for (let y = 0; y < rows; y++) {
    const s = (r0 + y) * sw * 4;
    const m = y * W * 3;
    for (let x = 0; x < W; x++) {
      let r = 0;
      let gg = 0;
      let bb = 0;
      for (let t = tx.off[x]; t < tx.off[x + 1]; t++) {
        const k = s + tx.idx[t] * 4;
        const wt = tx.w[t];
        r += src[k] * wt;
        gg += src[k + 1] * wt;
        bb += src[k + 2] * wt;
      }
      mid[m + x * 3] = r;
      mid[m + x * 3 + 1] = gg;
      mid[m + x * 3 + 2] = bb;
    }
  }
  const out = g.createImageData(W, H);
  const od = out.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let r = 0;
      let gg = 0;
      let bb = 0;
      for (let t = ty.off[y]; t < ty.off[y + 1]; t++) {
        const k = ((ty.idx[t] - r0) * W + x) * 3;
        const wt = ty.w[t];
        r += mid[k] * wt;
        gg += mid[k + 1] * wt;
        bb += mid[k + 2] * wt;
      }
      const o = (y * W + x) * 4;
      od[o] = r;
      od[o + 1] = gg;
      od[o + 2] = bb;
      od[o + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
}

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

// Measured on public/art/<id>/original.jpg and surround.webp: "museum (u, v)" is the feature in the
// museum image, p = rect.xy + museum uv × rect size, q its position in the generated square. Knots
// inside the rect are hidden behind the museum plate; the margins beyond it keep uniform scales.
const ALIGN: Readonly<Record<string, Alignment>> = {
  // far waterline: museum v .205 → p .373, generated .255 (its Seine floated above the canvas);
  // near shore at the canvas's left edge: museum (0, .60) → p (.18, .543), generated u .14 there
  'grande-jatte': { u: [[0.18, 0.14]], v: [[0.373, 0.255]] },
  // main peak museum v .10 → p .347, generated .24; lake waterline museum .725 → p .586, generated .595
  // (the generated range is a 1.5× enlargement about the lake: its peaks towered over the canvas)
  'landers-peak': { v: [[0.347, 0.24], [0.586, 0.595]] },
  // highest peak museum v .14 → p .314, generated .205; meadow line under the range museum .27 → p .381,
  // generated .325 (generated range 1.8× too tall)
  calves: { v: [[0.314, 0.205], [0.381, 0.325]] },
  // wall/floor line behind the dresser museum v ≈ .33 → p .39, generated .325; dresser left end
  // museum u .38 → p .449, generated .445; right end museum .95 → p .69, generated .86
  'childs-bath': { u: [[0.449, 0.445], [0.69, 0.86]], v: [[0.39, 0.325]] },
  // arbor's left post museum u .19 → p .329, generated .235 (vertical already within .02)
  'dutch-arbor': { u: [[0.329, 0.235]] },
  // far haze line behind the sun museum v .31 → p .414, generated .31; top of the undergrowth museum .65
  // → p .567, generated .58
  'lion-repast': { v: [[0.414, 0.31], [0.567, 0.58]] },
  // distant ridge museum v .61 → p .556, generated .60; fir group museum u .90 → p .756, generated .90
  // (moved most of the way, so the margin is not smeared)
  moonwatchers: { u: [[0.765, 0.85]], v: [[0.556, 0.6]] },
  // far ridge museum v .535 → p .515, generated .455; far river bend museum .66 → p .569, generated .55;
  // oxbow loop museum u .60 → p .564, generated .60; right hill museum .92 → p .769, generated .90 (partly)
  oxbow: { u: [[0.564, 0.6], [0.77, 0.87]], v: [[0.52, 0.46], [0.575, 0.555]] },
  // mountain peak museum (.27, .22) → p (.353, .356), generated (.20, .27); viaduct museum v .495 →
  // p .497, generated .465 (u knot short of .20 so the left margin is not stretched too far)
  'sainte-victoire': { u: [[0.353, 0.215]], v: [[0.356, 0.27], [0.497, 0.465]] },
  // snowy peak museum (.175, .19) → p (.292, .391), generated (.169, .213 incl. ridge scale); main ridge crest
  // museum (.64, .142) → p (.59, .375), generated v .185; waterfall lip museum (.61, .70) → p (.572, .569),
  // generated (.625, .525). No registered initial plate existed, so these are read on the images directly.
  andes: { u: [[0.292, 0.169], [0.572, 0.625]], v: [[0.375, 0.185], [0.569, 0.525]] },
  // original horizon v .765 → p .633; the generated low green tree line sits at y ≈ .63 (sky/tree edge .60–.64)
  // (the cathedral and sky masking is handled separately)
  salisbury: { v: [[0.633, 0.63]] },
  // sea horizon / headland base museum v .205 → p .311, generated .206 (the generated plate holds the coast
  // ~.10 higher than the canvas, a second horizon above the painted one); cliff face's right edge at the
  // horizon museum u .52 → p .510, generated .50
  seashore: { u: [[0.51, 0.50]], v: [[0.311, 0.206]] },
  // far tree line base museum v .475 → p .49, generated .465
  'snap-the-whip': { v: [[0.49, 0.465]] },
  // sea horizon museum v .70 → p .571, generated .55
  trouville: { v: [[0.571, 0.55]] },
  // main house roof museum v .37 → p .437, generated .34; waterline under the bank museum .745 → p .618,
  // generated .60; right-hand house museum u .92 → p .769, generated .90 (partly)
  'villeneuve-bridge': { u: [[0.769, 0.85]], v: [[0.4367, 0.34], [0.6182, 0.6]] },
  // vanishing point of the boulevard museum (.32, .30) → p (.385, .396), generated (.255, .305): lines
  // through it stay straight; shop awnings at the right edge museum v .57 → p .536, generated .535
  'winter-boulevard': { u: [[0.385, 0.255]], v: [[0.396, 0.305], [0.536, 0.535]] },
};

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

export function alignmentFor(id: string): SurroundWarp | null {
  const a = Object.prototype.hasOwnProperty.call(ALIGN, id) ? ALIGN[id] : undefined;
  const u = axis(a?.u);
  const v = axis(a?.v);
  return u || v ? { u: u ?? identity, v: v ?? identity } : null;
}

// The alignment belongs to the generated image, not to any rect: whatever registration the canvas
// is given later, every read of the surround (guide, composite, registration) sees the same warp.
const byImage = new WeakMap<HTMLImageElement, SurroundWarp | null>();
function alignmentOfImage(img: HTMLImageElement): SurroundWarp | null {
  if (byImage.has(img)) return byImage.get(img) ?? null;
  const m = /\/art\/([^/?#]+)\/surround\.webp(?:[?#]|$)/.exec(img.currentSrc || img.src);
  let warp: SurroundWarp | null = null;
  if (m) {
    try {
      warp = alignmentFor(decodeURIComponent(m[1]));
    } catch {
      warp = null;
    }
  }
  byImage.set(img, warp);
  return warp;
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
 * into `g` at W × H, through its alignment. Without one this is the plain crop-and-scale it always was.
 */
export function drawSurround(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  region: readonly [number, number, number, number],
  W: number,
  H: number,
): void {
  const warp = alignmentOfImage(img);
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

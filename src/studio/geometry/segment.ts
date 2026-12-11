/**
 * The picture's dominant subject(s): a figure, an animal, a vehicle, a bridge —
 * what a salient-object model marks as foreground — confirmed by depth and
 * completed through depth.
 *
 * The optional salience mask (1 = foreground) is trusted only when it is
 * decisive: not a broad wash over most of the picture, not a fog of
 * half-values, and with each kept part standing nearer than what surrounds
 * it. A part the model marks only in places (a portrait's face and hands) is
 * grown through connected pixels at comparable near depth that stand clearly
 * in front of the farthest thing on their row (so a dress and hair join, the
 * ground a figure stands on does not).
 *
 * Output on the analysis grid: `mask` (what becomes the solid subject) and
 * `halo` (mask plus soft salience, dilated: never used as a source when the
 * background behind the subject is filled).
 */
import { dilate, count } from './inpaint';
import { clamp, median, percentile } from './raster';

export interface Subjects {
  mask: Uint8Array;
  halo: Uint8Array;
  /** accepted parts */
  parts: number;
  note: string;
}

function components(mask: Uint8Array, w: number, h: number): number[][] {
  const n = w * h;
  const seen = new Uint8Array(n);
  const out: number[][] = [];
  for (let seed = 0; seed < n; seed += 1) {
    if (!mask[seed] || seen[seed]) continue;
    const pixels: number[] = [];
    const stack = [seed];
    seen[seed] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      pixels.push(i);
      const x = i % w;
      const visit = (j: number): void => {
        if (!mask[j] || seen[j]) return;
        seen[j] = 1;
        stack.push(j);
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < n - w) visit(i + w);
    }
    out.push(pixels);
  }
  return out;
}

export function emptySubjects(w: number, h: number, note: string): Subjects {
  return { mask: new Uint8Array(w * h), halo: new Uint8Array(w * h), parts: 0, note };
}

export function findSubjects(w: number, h: number, d: Float32Array, salience: Float32Array | null): Subjects {
  const n = w * h;
  if (!salience || salience.length < n) return emptySubjects(w, h, 'subject: no foreground mask (depth only)');
  const s = salience;
  let fg = 0;
  let soft = 0;
  for (let i = 0; i < n; i += 1) {
    const v = s[i] as number;
    if (v > 0.5) fg += 1;
    if (v > 0.15 && v < 0.85) soft += 1;
  }
  const frac = fg / n;
  if (frac < 0.004) return emptySubjects(w, h, 'subject: none salient');
  if (frac > 0.6) return emptySubjects(w, h, `subject: salience too broad (${Math.round(frac * 100)}%), ignored`);
  if (soft > frac * n * 1.25 + n * 0.04) return emptySubjects(w, h, 'subject: salience ambiguous, ignored');

  const fgMask = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) fgMask[i] = (s[i] as number) > 0.5 ? 1 : 0;
  // The farthest thing on each row (ground or backdrop): a subject stands clearly in front of it.
  const rowFloor = new Float32Array(h);
  for (let y = 0; y < h; y += 1) rowFloor[y] = percentile(d.subarray(y * w, (y + 1) * w), 0.15);

  const mask = new Uint8Array(n);
  const minArea = Math.max(12, Math.round(n * 0.003));
  let parts = 0;
  const rejected: string[] = [];
  const confirmed: { pixels: number[]; dIn: number; dRing: number; lift: number }[] = [];
  for (const pixels of components(fgMask, w, h)) {
    if (pixels.length < minArea) continue;
    let meanSal = 0;
    let x0 = w;
    let x1 = 0;
    let y0 = h;
    for (const i of pixels) {
      meanSal += s[i] as number;
      const x = i % w;
      const y = (i - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
    }
    meanSal /= pixels.length;
    if (meanSal < 0.7) {
      rejected.push('weak');
      continue;
    }
    // A salient band along the top across most of the width is a sky or backdrop feature, not a thing to walk round.
    if (y0 === 0 && x1 - x0 > w * 0.75 && pixels.length > n * 0.25) {
      rejected.push('backdrop');
      continue;
    }
    const part = new Uint8Array(n);
    for (const i of pixels) part[i] = 1;
    const ringR = Math.max(2, Math.round(0.08 * Math.sqrt(pixels.length)));
    const around = dilate(part, w, h, ringR);
    const inside: number[] = [];
    const ring: number[] = [];
    for (let i = 0; i < n; i += 1) {
      if (part[i]) inside.push(d[i] as number);
      else if (around[i] && !fgMask[i]) ring.push(d[i] as number);
    }
    const dIn = median(inside);
    const dRing = ring.length > 8 ? median(ring) : dIn - 0.1;
    const contrast = dIn - dRing;
    let touchesBottom = false;
    for (const i of pixels) if (i >= n - w) touchesBottom = true;
    if (!(contrast > 0.035 || (touchesBottom && dIn > 0.55))) {
      rejected.push('flat');
      continue;
    }
    confirmed.push({ pixels, dIn, dRing, lift: Math.max(contrast, 0.06) });
  }
  // The model sometimes marks a body only in places (a face and hands, with the dress between unmarked):
  // several confirmed parts at about the same depth are one body, grown through the near paint that joins
  // them. A single clean outline is trusted as it is (growing it would swallow the ground it stands on and
  // the estimator's soft depth halo around it); it only takes its anti-aliased rim.
  // Same body: the parts are joined through paint at least about as near as the nearer surround of any of them.
  let sameBody = false;
  if (confirmed.length >= 2) {
    const floor = Math.min(...confirmed.map((c) => c.dRing + 0.3 * c.lift));
    const reachOf = new Int32Array(n).fill(-1);
    const stack: number[] = [];
    for (const i of (confirmed[0] as { pixels: number[] }).pixels) {
      reachOf[i] = 0;
      stack.push(i);
    }
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const x = i % w;
      const visit = (j: number): void => {
        if (reachOf[j] >= 0 || (d[j] as number) < floor) return;
        reachOf[j] = 0;
        stack.push(j);
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < n - w) visit(i + w);
    }
    sameBody = confirmed.slice(1).every((c) => c.pixels.some((i) => reachOf[i] >= 0));
  }
  for (const { pixels, dRing, lift } of confirmed) {
    // Grow through connected, comparably near paint that stands in front of its row's floor.
    const threshold = dRing + 0.45 * lift;
    const limit = Math.round(n * 0.65);
    const reach = sameBody ? Math.round(0.4 * Math.max(w, h)) : 2;
    const steps = new Int32Array(n).fill(-1);
    let queue: number[] = [];
    for (const i of pixels) {
      steps[i] = 0;
      queue.push(i);
    }
    let size = pixels.length;
    for (let step = 1; step <= reach && queue.length > 0 && size < limit; step += 1) {
      const next: number[] = [];
      for (const i of queue) {
        const x = i % w;
        const visit = (j: number): void => {
          if (steps[j] >= 0 || mask[j]) return;
          const y = Math.floor(j / w);
          const v = d[j] as number;
          if (v < threshold || v < (rowFloor[y] as number) + 0.3 * lift) return;
          steps[j] = step;
          next.push(j);
        };
        if (x > 0) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (i >= w) visit(i - w);
        if (i < n - w) visit(i + w);
      }
      size += next.length;
      queue = next;
    }
    if (size > limit) {
      rejected.push('grew too far');
      continue;
    }
    for (let i = 0; i < n; i += 1) if (steps[i] >= 0) mask[i] = 1;
    parts += 1;
  }
  if (parts === 0) return emptySubjects(w, h, `subject: salient parts not confirmed by depth (${rejected.join(', ') || 'small'})`);

  // Close small gaps (a visor, a shadowed fold), keep real holes such as the space between legs.
  const outside = new Uint8Array(n);
  {
    const stack: number[] = [];
    const push = (i: number): void => {
      if (mask[i] || outside[i]) return;
      outside[i] = 1;
      stack.push(i);
    };
    for (let x = 0; x < w; x += 1) {
      push(x);
      push((h - 1) * w + x);
    }
    for (let y = 0; y < h; y += 1) {
      push(y * w);
      push(y * w + w - 1);
    }
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const x = i % w;
      if (x > 0) push(i - 1);
      if (x < w - 1) push(i + 1);
      if (i >= w) push(i - w);
      if (i < n - w) push(i + w);
    }
    const enclosed = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) enclosed[i] = !mask[i] && !outside[i] ? 1 : 0;
    for (const hole of components(enclosed, w, h)) if (hole.length < n * 0.004) for (const i of hole) mask[i] = 1;
  }
  // One majority pass smooths the stair-stepped outline.
  const smooth = new Uint8Array(n);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      let c = 0;
      let t = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx += 1) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          t += 1;
          c += mask[yy * w + xx] as number;
        }
      }
      smooth[y * w + x] = c * 2 > t ? 1 : 0;
    }
  }
  const area = count(smooth);
  // The halo: the subject and its soft salient fringe, dilated, kept out of every background fill.
  const fringe = new Uint8Array(n);
  const near = dilate(smooth, w, h, Math.max(3, Math.round(0.04 * Math.max(w, h))));
  for (let i = 0; i < n; i += 1) fringe[i] = smooth[i] || (near[i] && (s[i] as number) > 0.12) ? 1 : 0;
  const haloR = Math.max(2, Math.round(0.014 * Math.max(w, h)));
  const halo = dilate(fringe, w, h, haloR);
  return {
    mask: smooth,
    halo,
    parts,
    note: `subject: ${parts} salient part${parts > 1 ? 's' : ''} confirmed by depth${sameBody ? ', joined as one body' : ''}, ${Math.round((100 * area) / n)}% of the picture${rejected.length ? `; set aside ${rejected.join(', ')}` : ''}`,
  };
}

/** Resamples a salience map onto the analysis grid, or null if it is unusable. */
export function salienceOnGrid(
  map: { width: number; height: number; values: Float32Array } | undefined | null,
  w: number,
  h: number,
  resample: (src: Float32Array, sw: number, sh: number, dw: number, dh: number) => Float32Array,
): Float32Array | null {
  if (!map || !(map.width > 1 && map.height > 1) || !(map.values instanceof Float32Array) || map.values.length < map.width * map.height) return null;
  const out = resample(map.values, map.width, map.height, w, h);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < out.length; i += 1) {
    const v = out[i] as number;
    if (!Number.isFinite(v)) return null;
    out[i] = clamp(v, 0, 1);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi - lo > 0.3 ? out : null;
}

/**
 * Image-dependent depth when the learned estimator is unavailable (offline,
 * unsupported browser, timeout) or returns something flat.
 *
 * A light version of the classic "photo pop-up": a region grown from the top
 * edge is taken as far background, a region grown from the bottom edge as
 * ground receding to a horizon, and everything else stands upright at the
 * depth where it meets that ground. Pictures with no readable ground (close
 * portraits, graphics, flat fields) get a bounded shallow relief in which the
 * shapes that differ most from the surround come forward.
 *
 * Output matches the estimator: relative inverse depth in [0, 1], near = 1.
 */
import { boxBlur, clamp, percentile } from './raster';

export interface FallbackDepth {
  values: Float32Array;
  /** What the heuristic found; reported for review. */
  mode: 'ground-and-sky' | 'ground' | 'relief';
}

function flood(
  w: number,
  h: number,
  seeds: number[],
  accept: (from: number, to: number) => boolean,
  out: Uint8Array,
  tag: number,
): number {
  const stack = seeds.filter((i) => !out[i]);
  for (const i of stack) out[i] = tag;
  let count = stack.length;
  while (stack.length > 0) {
    const i = stack.pop() as number;
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0 && !out[i - 1] && accept(i, i - 1)) (out[i - 1] = tag), stack.push(i - 1), (count += 1);
    if (x < w - 1 && !out[i + 1] && accept(i, i + 1)) (out[i + 1] = tag), stack.push(i + 1), (count += 1);
    if (y > 0 && !out[i - w] && accept(i, i - w)) (out[i - w] = tag), stack.push(i - w), (count += 1);
    if (y < h - 1 && !out[i + w] && accept(i, i + w)) (out[i + w] = tag), stack.push(i + w), (count += 1);
  }
  return count;
}

export function fallbackDepth(rgba: Uint8ClampedArray, w: number, h: number): FallbackDepth {
  const n = w * h;
  const R = new Float32Array(n);
  const G = new Float32Array(n);
  const B = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    R[i] = rgba[i * 4] as number;
    G[i] = rgba[i * 4 + 1] as number;
    B[i] = rgba[i * 4 + 2] as number;
  }
  // Light smoothing so brush marks do not stop the region growing.
  const r = boxBlur(R, w, h, 1, 2);
  const g = boxBlur(G, w, h, 1, 2);
  const b = boxBlur(B, w, h, 1, 2);
  const diff = (i: number, j: number): number =>
    Math.abs((r[i] as number) - (r[j] as number)) + Math.abs((g[i] as number) - (g[j] as number)) + Math.abs((b[i] as number) - (b[j] as number));

  // Typical neighbour difference sets what counts as "the same paint".
  const steps = new Float32Array(n);
  for (let y = 0; y < h - 1; y += 1) {
    for (let x = 0; x < w - 1; x += 1) {
      const i = y * w + x;
      steps[i] = Math.max(diff(i, i + 1), diff(i, i + w));
    }
  }
  const typical = percentile(steps, 0.5);
  const strong = percentile(steps, 0.9);
  const local = clamp(typical * 2.2 + 4, 7, Math.max(9, strong * 0.9));

  const mean = (x0: number, x1: number, y0: number, y1: number): [number, number, number] => {
    let sr = 0;
    let sg = 0;
    let sb = 0;
    let c = 0;
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const i = y * w + x;
        sr += r[i] as number;
        sg += g[i] as number;
        sb += b[i] as number;
        c += 1;
      }
    }
    return [sr / c, sg / c, sb / c];
  };
  const far = (i: number, m: [number, number, number]): number =>
    Math.abs((r[i] as number) - m[0]) + Math.abs((g[i] as number) - m[1]) + Math.abs((b[i] as number) - m[2]);

  const region = new Uint8Array(n); // 1 = top background, 2 = ground
  const band = Math.max(1, Math.round(h * 0.06));
  const topMean = mean(0, w, 0, band);
  const bottomMean = mean(0, w, h - band, h);
  const spread = clamp(strong * 5 + 60, 80, 170);

  const topSeeds: number[] = [];
  for (let x = 0; x < w; x += 1) if (far(x, topMean) < spread) topSeeds.push(x);
  const topLimit = Math.round(h * 0.82);
  const topCount = flood(w, h, topSeeds, (from, to) => to < topLimit * w && diff(from, to) < local && far(to, topMean) < spread, region, 1);
  const hasTop = topCount > n * 0.05;
  if (!hasTop) for (let i = 0; i < n; i += 1) if (region[i] === 1) region[i] = 0;

  const groundSeeds: number[] = [];
  for (let x = 0; x < w; x += 1) {
    const i = (h - 1) * w + x;
    if (!region[i] && far(i, bottomMean) < spread) groundSeeds.push(i);
  }
  const groundLimit = Math.round(h * 0.22);
  const groundCount = flood(
    w,
    h,
    groundSeeds,
    (from, to) => to >= groundLimit * w && diff(from, to) < local * 1.15 && far(to, bottomMean) < spread * 1.1,
    region,
    2,
  );
  // The ground has to be a real band: wide at the bottom and reaching up the picture.
  let top = h;
  const tops: number[] = [];
  for (let x = 0; x < w; x += 1) {
    for (let y = 0; y < h; y += 1) {
      if (region[y * w + x] === 2) {
        tops.push(y);
        if (y < top) top = y;
        break;
      }
    }
  }
  const hasGround = groundCount > n * 0.05 && tops.length > w * 0.35 && h - top > h * 0.1;
  if (!hasGround) for (let i = 0; i < n; i += 1) if (region[i] === 2) region[i] = 0;

  const d = new Float32Array(n);

  if (hasGround) {
    tops.sort((a, c) => a - c);
    const horizonRow = clamp((tops[Math.floor(tops.length * 0.12)] as number) - h * 0.015, h * 0.12, h * 0.86);
    const groundAt = (y: number): number => clamp((y + 0.5 - horizonRow) / (h - horizonRow), 0, 1);
    // Upright things take the depth of the ground they stand on (walk each column up from the bottom).
    for (let x = 0; x < w; x += 1) {
      let current = 1;
      for (let y = h - 1; y >= 0; y -= 1) {
        const i = y * w + x;
        if (region[i] === 2) {
          current = groundAt(y);
          d[i] = current;
        } else if (region[i] === 1) {
          d[i] = 0;
        } else {
          d[i] = Math.max(current, 0.03);
        }
      }
    }
    // One depth per painted shape (or a slant for wide ones), so objects are not combed into columns.
    const shape = new Int32Array(n).fill(-1);
    const members: number[] = [];
    let next = 0;
    for (let seed = 0; seed < n; seed += 1) {
      if (region[seed] || shape[seed] >= 0) continue;
      members.length = 0;
      const stack = [seed];
      shape[seed] = next;
      while (stack.length > 0) {
        const i = stack.pop() as number;
        members.push(i);
        const x = i % w;
        const y = (i - x) / w;
        const visit = (j: number): void => {
          if (region[j] || shape[j] >= 0 || diff(i, j) > local * 1.6) return;
          shape[j] = next;
          stack.push(j);
        };
        if (x > 0) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (y > 0) visit(i - w);
        if (y < h - 1) visit(i + w);
      }
      next += 1;
      if (members.length < 6) continue;
      let x0 = w;
      let x1 = 0;
      let sx = 0;
      let sd = 0;
      for (const i of members) {
        const x = i % w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        sx += x;
        sd += d[i] as number;
      }
      const mx = sx / members.length;
      const md = sd / members.length;
      let slope = 0;
      if (x1 - x0 > w * 0.3) {
        let sxx = 0;
        let sxd = 0;
        for (const i of members) {
          const dx = (i % w) - mx;
          sxx += dx * dx;
          sxd += dx * ((d[i] as number) - md);
        }
        slope = sxx > 0 ? sxd / sxx : 0;
      }
      const sorted = members.map((i) => (d[i] as number) - slope * ((i % w) - mx)).sort((a, c) => a - c);
      const level = sorted[Math.floor(sorted.length * 0.7)] as number;
      for (const i of members) d[i] = clamp(level + slope * ((i % w) - mx), 0.02, 1);
    }
    return { values: d, mode: hasTop ? 'ground-and-sky' : 'ground' };
  }

  // No ground: a bounded relief. Distance from the surround colour, pooled over smooth areas.
  const edge: [number, number, number][] = [];
  const rim = Math.max(1, Math.round(Math.min(w, h) * 0.05));
  edge.push(mean(0, w, 0, rim), mean(0, rim, 0, h), mean(w - rim, w, 0, h));
  const surround: [number, number, number] = hasTop
    ? topMean
    : [
        [...edge].sort((a, c) => a[0] - c[0])[1]![0],
        [...edge].sort((a, c) => a[1] - c[1])[1]![1],
        [...edge].sort((a, c) => a[2] - c[2])[1]![2],
      ];
  const sal = new Float32Array(n);
  for (let i = 0; i < n; i += 1) sal[i] = far(i, surround);
  let scale = percentile(sal, 0.96);
  let field = sal;
  if (!(scale > 26)) {
    // Nearly one colour: use tonal structure instead, so even a flat source gets a gentle relief.
    const lum = new Float32Array(n);
    for (let i = 0; i < n; i += 1) lum[i] = 0.3 * (r[i] as number) + 0.59 * (g[i] as number) + 0.11 * (b[i] as number);
    const base = boxBlur(lum, w, h, Math.max(2, Math.round(Math.min(w, h) * 0.2)), 2);
    field = new Float32Array(n);
    for (let i = 0; i < n; i += 1) field[i] = Math.abs((lum[i] as number) - (base[i] as number));
    scale = Math.max(percentile(field, 0.96), 1.5);
  }
  const pooled = boxBlur(field, w, h, Math.max(1, Math.round(Math.min(w, h) * 0.025)), 2);
  // Things lower in the frame sit a little nearer; the middle of the picture a little nearer than its rim.
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (region[i] === 1) {
        d[i] = 0;
        continue;
      }
      const s = clamp((pooled[i] as number) / scale, 0, 1);
      const step = s > 0.33 ? 0.55 + 0.4 * clamp((s - 0.33) / 0.67, 0, 1) : 0.12 + 0.2 * (s / 0.33);
      const cx = Math.abs((x + 0.5) / w - 0.5) * 2;
      d[i] = clamp(step + 0.05 * ((y + 0.5) / h - 0.5) - 0.04 * cx * cx, 0.02, 1);
    }
  }
  return { values: d, mode: 'relief' };
}

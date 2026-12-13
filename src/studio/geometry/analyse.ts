/**
 * From a picture and its relative inverse depth to a metric, layered scene
 * description: a pinhole view (field of view, pitch), a ground plane, and a
 * label for every pixel — far (sky, back wall), ground, or one of the solid
 * "masses" that stand in the world. No three.js here.
 */
import { boxBlur, clamp, colourClusters, median, percentile } from './raster';

export const FAR = 0;
export const GROUND = 1;
export const MID = 2;
export const NEAR = 3;

export interface View {
  aspect: number;
  /** vertical field of view, degrees */
  fov: number;
  /** tan(fov / 2) */
  tan: number;
  /** radians, positive looking up */
  pitch: number;
  /** eye height above the ground plane, metres */
  eye: number;
}

export interface Mass {
  id: number;
  tier: typeof MID | typeof NEAR;
  /** pixels */
  area: number;
  /** median camera-axis depth, metres */
  depth: number;
  /** world-space centre of the visible surface */
  centre: [number, number, number];
  /** mean image position, top-left origin */
  uv: [number, number];
  /** world-space extent of the visible surface */
  width: number;
  top: number;
  bottom: number;
  /** stands on ground seen in the picture */
  grounded: boolean;
  touchesBottom: boolean;
  /** bounding box in grid pixels, inclusive */
  box: [number, number, number, number];
  /** the picture's confirmed dominant subject (salient and nearer than its surround) */
  subject: boolean;
  /** a small fragment anchored to this subject mass's depth at their shared border (see analyse), else null */
  attachedToSubject: number | null;
}

export interface Analysis {
  w: number;
  h: number;
  view: View;
  kind: 'open' | 'enclosed';
  /** a ground plane was measured from the depth (otherwise the floor is inferred) */
  groundFit: boolean;
  /** image row (0 top, 1 bottom) of the horizon; may lie outside the picture */
  horizon: number;
  label: Uint8Array;
  /** mass id per pixel, -1 where not solid */
  comp: Int32Array;
  /** camera-axis depth per pixel, metres (meaningful for solid and ground pixels) */
  z: Float32Array;
  /** mid mass continued behind a nearer one: mass id, or -1 */
  ext: Int32Array;
  zExt: Float32Array;
  masses: Mass[];
  /** beyond this camera-axis depth everything is treated as far */
  zCut: number;
  /** sky pixels (open pictures): joined to the top through far depth or, above the horizon, the same colour */
  sky: Uint8Array;
  /** open land rather than an atmospheric backdrop (a plain warm wall, a dark void): loose stones and hummocks belong */
  wild: boolean;
  /** key light measured from the shading of the picture's solid shapes: unit direction toward the light, and the shadow level */
  light: { dir: [number, number, number]; ambient: number; measured: boolean };
  notes: string[];
}

/** World direction of the ray through (u, v) with unit camera-axis component. */
export function rayOf(view: View, u: number, v: number, out: [number, number, number]): [number, number, number] {
  const xc = (2 * u - 1) * view.tan * view.aspect;
  const yc = (1 - 2 * v) * view.tan;
  const c = Math.cos(view.pitch);
  const s = Math.sin(view.pitch);
  out[0] = xc;
  out[1] = yc * c + s;
  out[2] = yc * s - c;
  return out;
}

/** Vertical field of view for a picture of this aspect: wider for long formats, bounded both ways. */
export function chooseFov(aspect: number): number {
  const DEG = Math.PI / 180;
  const long = Math.max(aspect, 1 / aspect);
  const longFov = Math.min(98, 46 + 16 * (long - 1));
  if (aspect >= 1) return (2 * Math.atan(Math.tan((longFov * DEG) / 2) / aspect)) / DEG;
  return Math.min(72, longFov);
}

/** Turns soft depth ramps at occlusions into steps, so objects separate cleanly. */
function sharpen(d: Float32Array, w: number, h: number, iterations: number): void {
  const next = new Float32Array(d.length);
  for (let it = 0; it < iterations; it += 1) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let dy = -1; dy <= 1; dy += 1) {
          const yy = clamp(y + dy, 0, h - 1) * w;
          for (let dx = -1; dx <= 1; dx += 1) {
            const v = d[yy + clamp(x + dx, 0, w - 1)] as number;
            if (v < lo) lo = v;
            if (v > hi) hi = v;
          }
        }
        const v = d[y * w + x] as number;
        next[y * w + x] = hi - lo > 0.07 && hi - lo > 0.22 * hi ? (v - lo < hi - v ? lo : hi) : v;
      }
    }
    d.set(next);
  }
}

function otsu(values: Float32Array, use: Uint8Array | null): number {
  const bins = new Float64Array(64);
  let total = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (use && !use[i]) continue;
    bins[Math.min(63, Math.floor((values[i] as number) * 64))]! += 1;
    total += 1;
  }
  if (total === 0) return 0.5;
  let sumAll = 0;
  for (let b = 0; b < 64; b += 1) sumAll += b * (bins[b] as number);
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let at = 32;
  for (let b = 0; b < 64; b += 1) {
    wB += bins[b] as number;
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += b * (bins[b] as number);
    const mB = sumB / wB;
    const mF = (sumAll - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) {
      best = between;
      at = b;
    }
  }
  return (at + 1) / 64;
}

interface GroundLine {
  slope: number;
  zeroRow: number;
  rows: Uint8Array;
  profile: Float32Array;
}

/**
 * Ground seen in perspective has inverse depth growing linearly down the
 * picture, and in every row the ground is the farthest thing present. Fits
 * that line to the per-row low percentile of the depth.
 */
function fitGroundLine(d: Float32Array, w: number, h: number): GroundLine | null {
  const profile = new Float32Array(h);
  const row = new Float32Array(w);
  for (let y = 0; y < h; y += 1) {
    row.set(d.subarray(y * w, (y + 1) * w));
    row.sort();
    profile[y] = row[Math.floor(w * 0.12)] as number;
  }
  const first = Math.floor(h * 0.18);
  const picks: number[] = [];
  const count = Math.min(28, h - first);
  for (let k = 0; k < count; k += 1) picks.push(first + Math.round(((h - 1 - first) * k) / Math.max(1, count - 1)));
  let best = 0;
  let bestA = 0;
  let bestV0 = 0;
  const vOf = (y: number): number => (y + 0.5) / h;
  const inlier = (y: number, a: number, v0: number): boolean => {
    const pred = a * (vOf(y) - v0);
    return pred > 0.012 && Math.abs((profile[y] as number) - pred) < 0.03 + 0.09 * pred;
  };
  for (let i = 0; i < picks.length; i += 1) {
    for (let j = i + 2; j < picks.length; j += 1) {
      const y1 = picks[i] as number;
      const y2 = picks[j] as number;
      const g1 = profile[y1] as number;
      const g2 = profile[y2] as number;
      if (g2 < g1 + 0.03) continue;
      const a = (g2 - g1) / (vOf(y2) - vOf(y1));
      const v0 = vOf(y1) - g1 / a;
      if (a < 0.3 || a > 40 || v0 < -1.2 || v0 > 0.9) continue;
      let score = 0;
      for (let y = first; y < h; y += 1) if (inlier(y, a, v0)) score += 1;
      if (score > best) {
        best = score;
        bestA = a;
        bestV0 = v0;
      }
    }
  }
  if (best < Math.max(6, h * 0.13)) return null;
  // Least-squares refinement on the inlier rows.
  for (let pass = 0; pass < 2; pass += 1) {
    let n = 0;
    let sv = 0;
    let sg = 0;
    let svv = 0;
    let svg = 0;
    for (let y = first; y < h; y += 1) {
      if (!inlier(y, bestA, bestV0)) continue;
      const v = vOf(y);
      const g = profile[y] as number;
      n += 1;
      sv += v;
      sg += g;
      svv += v * v;
      svg += v * g;
    }
    const den = n * svv - sv * sv;
    if (n < 4 || Math.abs(den) < 1e-9) break;
    const a = (n * svg - sv * sg) / den;
    const b = (sg - a * sv) / n;
    if (!(a > 0.3)) break;
    bestA = a;
    bestV0 = clamp(-b / a, -1.2, 0.9);
  }
  const rows = new Uint8Array(h);
  for (let y = first; y < h; y += 1) rows[y] = inlier(y, bestA, bestV0) ? 1 : 0;
  return { slope: bestA, zeroRow: bestV0, rows, profile };
}

export interface AnalyseOptions {
  aspect: number;
  eye: number;
  /** confirmed subject pixels (see ./segment); they are always solid, never sky, ground or backdrop */
  subject?: Uint8Array | null;
  /** ignore any ground line (the caller judged it unreliable): the floor is inferred */
  noGround?: boolean;
  /** a registered outdoor study (forest, coast, city): always open, never read as an enclosed room */
  outdoorStudy?: boolean;
  /** curated image row (0 top, 1 bottom) of the horizon for an outdoor study; pins the pitch and skips the ground fit */
  horizon?: number | undefined;
}

/** Where the subject stands, for a picture without readable ground: far enough to walk round. */
const SUBJECT_DEPTH = 4.4;

export function analyse(rgba: Uint8ClampedArray, w: number, h: number, depth: Float32Array, options: AnalyseOptions): Analysis {
  const n = w * h;
  const notes: string[] = [];
  const DEG = Math.PI / 180;
  const d = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const v = depth[i] as number;
    d[i] = Number.isFinite(v) ? clamp(v, 0, 1) : 0;
  }
  sharpen(d, w, h, 2);

  const fov = chooseFov(options.aspect);
  const view: View = { aspect: options.aspect, fov, tan: Math.tan((fov * DEG) / 2), pitch: 0, eye: options.eye };
  const T = view.tan;
  const subj = options.subject && options.subject.length === n ? options.subject : new Uint8Array(n);
  let subjectArea = 0;
  for (let i = 0; i < n; i += 1) subjectArea += subj[i] as number;

  // ---- open sky or an enclosed space?
  // Open is the default: a picture has to show an interior (a near top band of wall or ceiling, the long
  // straight verticals of doors, windows and corners, no sky colour) to be read as a room. A black sky over
  // a surface, a blue or overcast sky, painted clouds that the estimator does not put at infinity: all open.
  const FARD = 0.045;
  const band = Math.max(1, Math.round(h * 0.18));
  const L = new Float32Array(n);
  for (let i = 0; i < n; i += 1) L[i] = 0.3 * (rgba[i * 4] as number) + 0.59 * (rgba[i * 4 + 1] as number) + 0.11 * (rgba[i * 4 + 2] as number);
  const topD: number[] = [];
  let topFar = 0;
  let sr = 0;
  let sg = 0;
  let sb = 0;
  let texture = 0;
  let textureAll = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w - 1; x += 1) {
      const i = y * w + x;
      const g = Math.abs((L[i + 1] as number) - (L[i] as number)) + (y < h - 1 ? Math.abs((L[i + w] as number) - (L[i] as number)) : 0);
      textureAll += g;
      if (y >= band || subj[i]) continue;
      texture += g;
      topD.push(d[i] as number);
      if ((d[i] as number) < FARD * 1.6) topFar += 1;
      sr += rgba[i * 4] as number;
      sg += rgba[i * 4 + 1] as number;
      sb += rgba[i * 4 + 2] as number;
    }
  }
  const topCount = Math.max(1, topD.length);
  const smoothTop = texture / topCount < 0.75 * (textureAll / (w * h));
  const dTop = topD.length > 0 ? median(topD) : 0.5;
  // Interior cues in depth: side walls nearer than the middle of the top band, a ceiling nearer than the wall below it.
  let sideLift = 0;
  let ceiling = 0;
  {
    const sides: number[] = [];
    const middle: number[] = [];
    const upper: number[] = [];
    const lower: number[] = [];
    const r5 = Math.max(1, Math.round(h * 0.05));
    for (let y = 0; y < band; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (subj[i]) continue;
        const u = (x + 0.5) / w;
        if (u < 0.18 || u > 0.82) sides.push(d[i] as number);
        else if (u > 0.3 && u < 0.7) middle.push(d[i] as number);
        if (y < r5) upper.push(d[i] as number);
        else if (y >= band - r5) lower.push(d[i] as number);
      }
    }
    if (sides.length && middle.length) sideLift = median(sides) - median(middle);
    if (upper.length && lower.length) ceiling = median(upper) - median(lower);
  }
  const line = fitGroundLine(d, w, h);
  // Long straight vertical edges in the upper picture: window frames, wall corners, doors. Skies have none.
  let verticals = 0;
  {
    const gx = new Float32Array(n);
    for (let y = 0; y < h; y += 1) for (let x = 1; x < w - 1; x += 1) gx[y * w + x] = Math.abs((L[y * w + x + 1] as number) - (L[y * w + x - 1] as number));
    const thr = Math.max(18, percentile(gx, 0.9));
    const rows = Math.floor(h * 0.75);
    for (let x = 2; x < w - 2; x += 1) {
      let run = 0;
      for (let y = 0; y < rows; y += 1) {
        const i = y * w + x;
        if (subj[i]) {
          run = 0;
          continue;
        }
        if (Math.max(gx[i - 1] as number, gx[i] as number, gx[i + 1] as number) > thr) {
          run += 1;
          if (run > verticals) verticals = run;
        } else run = 0;
      }
    }
    verticals /= h;
  }
  const r = sr / topCount;
  const g = sg / topCount;
  const b = sb / topCount;
  const lumTop = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
  const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(1, Math.max(r, g, b));
  const blueish = b > r * 1.02 && b > g * 0.9 && b > 50;
  const dark = lumTop < 0.12;
  const overcast = lumTop > 0.62 && sat < 0.28;
  const warmWall = r > b * 1.25 && lumTop > 0.12 && lumTop < 0.62 && sat > 0.2;
  const skyColour = blueish || (dark && smoothTop) || overcast;
  const openScore =
    (dTop < 0.12 ? 0.8 : dTop < 0.25 ? 0.45 : dTop < 0.4 ? 0.1 : -0.5) +
    (topFar > topCount * 0.4 ? 0.3 : 0) +
    (skyColour ? 0.7 : 0) +
    (smoothTop ? 0.15 : 0) +
    (line ? 0.15 : 0) -
    (warmWall && !smoothTop ? 0.45 : 0) -
    (verticals > 0.32 ? 1.1 : verticals > 0.2 ? 0.55 : 0) -
    // side walls standing nearer than the middle of the top band, with straight uprights: a room
    (sideLift > 0.14 && verticals >= 0.24 ? 0.6 : 0);
  const kind: 'open' | 'enclosed' = options.outdoorStudy || openScore >= 0.6 ? 'open' : 'enclosed';
  const wild = kind === 'open' && !(warmWall && dTop > 0.02) && !(dark && !blueish && dTop > 0.04);
  notes.push(
    `${kind} (${openScore.toFixed(2)}): top band depth ${dTop.toFixed(2)}, far ${Math.round((100 * topFar) / topCount)}%, ` +
      `colour ${blueish ? 'blue' : dark ? 'dark' : overcast ? 'pale' : warmWall ? 'warm' : 'other'}${smoothTop ? ', smooth' : ''}, straight verticals ${Math.round(verticals * 100)}% of the height, ` +
      `side walls ${sideLift.toFixed(2)}, ceiling ${ceiling.toFixed(2)}`,
  );

  // Sky: what is joined to the top edge through far, smoothly varying depth (clouds included), then
  // continued above the horizon through paint of the same colour (the estimator often brings the sky
  // around a figure forward); never the subject. Computed once the horizon is known.
  const sky = new Uint8Array(n);
  const findSky = (): void => {
    if (kind !== 'open') return;
    const skyThr = clamp(percentile(topD, 0.8) + 0.05, FARD * 1.6, skyColour ? 0.3 : 0.16);
    const stack: number[] = [];
    for (let x = 0; x < w; x += 1) {
      if (!subj[x] && (d[x] as number) < skyThr) {
        sky[x] = 1;
        stack.push(x);
      }
    }
    const walk = (accept: (i: number, j: number) => boolean): void => {
      while (stack.length > 0) {
        const i = stack.pop() as number;
        const x = i % w;
        const visit = (j: number): void => {
          if (sky[j] || subj[j] || !accept(i, j)) return;
          sky[j] = 1;
          stack.push(j);
        };
        if (x > 0) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (i >= w) visit(i - w);
        if (i < n - w) visit(i + w);
      }
    };
    const colourStep = (i: number, j: number): number =>
      Math.abs((rgba[i * 4] as number) - (rgba[j * 4] as number)) + Math.abs((rgba[i * 4 + 1] as number) - (rgba[j * 4 + 1] as number)) + Math.abs((rgba[i * 4 + 2] as number) - (rgba[j * 4 + 2] as number));
    // The sky's own colours, from the topmost rows: far land at the same estimated depth (a black sky over a
    // bright surface, a pale sky over distant hills) is not sky, however softly the two meet.
    // Only the very top rows and their farthest paint: a tilted horizon brings land into the top band.
    const topRows = Math.max(2, Math.round(h * 0.02));
    const topList: number[] = [];
    for (let i = 0; i < topRows * w; i += 1) if (!subj[i]) topList.push(d[i] as number);
    const farTop = Math.min(skyThr, (topList.length ? percentile(topList, 0.5) : 0) + 0.03);
    const skyColours = colourClusters(rgba, topRows * w, (i) => !subj[i] && (d[i] as number) <= farTop, 3);
    const skyLike = (j: number): boolean =>
      skyColours.length === 0 ||
      skyColours.some((c) => Math.abs((rgba[j * 4] as number) - c[0]) + Math.abs((rgba[j * 4 + 1] as number) - c[1]) + Math.abs((rgba[j * 4 + 2] as number) - c[2]) < 95);
    walk((i, j) => (d[j] as number) < skyThr && Math.abs((d[j] as number) - (d[i] as number)) < 0.06 && skyLike(j));
    const above = Math.floor(clamp(horizon, 0, 1) * h);
    if (above <= 0) return;
    for (let i = 0; i < above * w; i += 1) if (sky[i]) stack.push(i);
    walk((i, j) => j < above * w && (d[j] as number) < 0.6 && colourStep(i, j) < 54 && skyLike(j));
  };

  // ---- ground plane and metric scale
  const delta = new Float32Array(n); // metric inverse depth
  const z = new Float32Array(n);
  const label = new Uint8Array(n);
  const ray: [number, number, number] = [0, 0, 0];
  const qOf = new Float32Array(h); // inverse plane depth per row (0 above the horizon)
  let groundFit = false;
  let horizon = 0.5;
  let zCut = 40;

  const setPitch = (row: number, pitch?: number): void => {
    view.pitch = clamp(pitch ?? Math.atan((row - 0.5) * 2 * T), -30 * DEG, 22 * DEG);
    horizon = 0.5 + Math.tan(view.pitch) / (2 * T);
    for (let y = 0; y < h; y += 1) {
      const ry = rayOf(view, 0.5, (y + 0.5) / h, ray)[1];
      qOf[y] = ry < -1e-4 ? -ry / view.eye : 0;
    }
  };

  // A curated outdoor horizon pins the pitch. Outdoors, a fitted ground line far above or below the middle band is a
  // false floor (it washes the sky and sinks the buildings), so it is not used: the floor is inferred instead.
  const pinned = options.outdoorStudy && options.horizon !== undefined ? clamp(options.horizon, 0.05, 0.95) : undefined;
  if (line && !options.noGround && pinned === undefined && !(options.outdoorStudy && (line.zeroRow < 0.3 || line.zeroRow > 0.8))) {
    // Where the fitted ground reaches depth "zero": the horizon outdoors; indoors the foot of the far wall, some metres off.
    const farWall = kind === 'open' ? Infinity : 7.5;
    setPitch(line.zeroRow - view.eye / (2 * T * farWall));
    // Pixelwise regression of the plane's true inverse depth on the estimator's value.
    let cn = 0;
    let sx = 0;
    let sy = 0;
    let sxx = 0;
    let sxy = 0;
    for (let y = 0; y < h; y += 1) {
      const q = qOf[y] as number;
      if (!line.rows[y] || q <= 0) continue;
      const pred = line.slope * ((y + 0.5) / h - line.zeroRow);
      for (let x = 0; x < w; x += 1) {
        const v = d[y * w + x] as number;
        if (Math.abs(v - pred) > 0.03 + 0.09 * pred) continue;
        cn += 1;
        sx += v;
        sy += q;
        sxx += v * v;
        sxy += v * q;
      }
    }
    const den = cn * sxx - sx * sx;
    if (cn > n * 0.02 && Math.abs(den) > 1e-9) {
      const s = (cn * sxy - sx * sy) / den;
      let t = (sy - s * sx) / cn;
      if (s > 1e-4) {
        t = Math.max(t, kind === 'open' ? 1 / 1500 : 1 / 14);
        for (let i = 0; i < n; i += 1) delta[i] = Math.max(s * (d[i] as number) + t, 1 / 2500);
        groundFit = true;
      }
    }
  }

  const solidCandidate = new Uint8Array(n);
  if (groundFit) {
    for (let i = 0; i < n; i += 1) z[i] = 1 / (delta[i] as number);
    // Ground: lies on (or below) the plane within a tolerance that grows with distance, as depth error does,
    // and is joined to the bottom of the picture. A valley seen from above is flattened onto the walking plane.
    // A floor's inverse depth grows down the picture at the plane's rate; a wall's or a backdrop's does not.
    const smooth = boxBlur(delta, w, h, 2, 2);
    const candidate = new Uint8Array(n);
    for (let y = 0; y < h; y += 1) {
      const q = qOf[y] as number;
      if (q <= 0) continue;
      const zp = 1 / q;
      const tol = 0.1 + Math.min(0.035 * zp, 2);
      const ya = Math.max(0, y - 2);
      const yb = Math.min(h - 1, y + 2);
      const dq = ((qOf[yb] as number) - (qOf[ya] as number)) / Math.max(1, yb - ya);
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (subj[i]) continue;
        const ry = rayOf(view, (x + 0.5) / w, (y + 0.5) / h, ray)[1];
        if (view.eye + (z[i] as number) * ry >= tol) continue;
        const dd = ((smooth[yb * w + x] as number) - (smooth[ya * w + x] as number)) / Math.max(1, yb - ya);
        // as steep as a floor in perspective, and not much steeper (a dress or a table front falling toward the viewer)
        if ((dd > 0.5 * dq && dd < 3 * dq) || zp > 25) candidate[i] = 1;
      }
    }
    findSky();
    // Seeds: floor near the bottom of the picture (not only its last row, where the smoothed gradient is clipped).
    const stack: number[] = [];
    for (let i = Math.max(0, h - Math.max(3, Math.round(h * 0.12))) * w; i < n; i += 1) {
      if (candidate[i]) {
        candidate[i] = 2;
        stack.push(i);
      }
    }
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const x = i % w;
      const visit = (j: number): void => {
        if (candidate[j] !== 1) return;
        candidate[j] = 2;
        stack.push(j);
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < n - w) visit(i + w);
    }
    for (let y = 0; y < h; y += 1) {
      const q = qOf[y] as number;
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (candidate[i] === 2) {
          label[i] = GROUND;
          z[i] = 1 / q;
        } else if (kind === 'open' && !subj[i] && ((d[i] as number) < FARD || sky[i])) label[i] = FAR;
        else solidCandidate[i] = 1;
      }
    }
    if (kind === 'open') {
      zCut = clamp(percentile(z, 0.65, solidCandidate) * 1.5, 26, 110);
      if (!Number.isFinite(zCut)) zCut = 40;
    } else {
      const reach = percentile(z, 0.985, solidCandidate);
      zCut = Number.isFinite(reach) ? clamp(reach * 0.95, 4.5, 30) : 8;
    }
    // The back layer (a room's back wall, a portrait's backdrop, a distant street front) is a large region,
    // bounded by depth steps, that reaches the top or a side of the picture and lies behind what borders it.
    // A figure never qualifies: it does not reach the top edge, or it stands in front of its surround.
    const steps: number[] = [];
    for (let i = 0; i < n - w; i += 7) if (solidCandidate[i] && solidCandidate[i + 1] && solidCandidate[i + w]) steps.push(Math.abs((d[i] as number) - (d[i + 1] as number)), Math.abs((d[i] as number) - (d[i + w] as number)));
    const tau = Math.max(0.018, 2.5 * median(steps));
    const region = new Int32Array(n).fill(-1);
    const regions: { size: number; edge: boolean; sum: number; zs: number[]; members: number[] }[] = [];
    for (let seed = 0; seed < n; seed += 1) {
      if (!solidCandidate[seed] || subj[seed] || region[seed] >= 0) continue;
      const id = regions.length;
      const r = { size: 0, edge: false, sum: 0, zs: [] as number[], members: [] as number[] };
      regions.push(r);
      const flood = [seed];
      region[seed] = id;
      while (flood.length > 0) {
        const i = flood.pop() as number;
        r.members.push(i);
        r.size += 1;
        r.sum += d[i] as number;
        if (r.size % 9 === 0) r.zs.push(z[i] as number);
        const x = i % w;
        const y = (i - x) / w;
        if (y === 0 || x === 0 || x === w - 1) r.edge = true;
        const visit = (j: number): void => {
          if (!solidCandidate[j] || subj[j] || region[j] >= 0 || Math.abs((d[j] as number) - (d[i] as number)) > tau) return;
          region[j] = id;
          flood.push(j);
        };
        if (x > 0) visit(i - 1);
        if (x < w - 1) visit(i + 1);
        if (y > 0) visit(i - w);
        if (y < h - 1) visit(i + w);
      }
    }
    // Mean depth of what borders each region (other upright regions only).
    const borderSum = new Float64Array(regions.length);
    const borderCount = new Float64Array(regions.length);
    for (let i = 0; i < n; i += 1) {
      const a = region[i] as number;
      if (a < 0) continue;
      const x = i % w;
      const look = (j: number): void => {
        const b = region[j] as number;
        if (b < 0 || b === a) return;
        borderSum[a]! += d[j] as number;
        borderCount[a]! += 1;
      };
      if (x > 0) look(i - 1);
      if (x < w - 1) look(i + 1);
      if (i >= w) look(i - w);
      if (i < n - w) look(i + w);
    }
    let backPixels = 0;
    let nearestBack = Infinity;
    regions.forEach((r, id) => {
      if (!r.edge || r.size < n * 0.06) return;
      const mean = r.sum / r.size;
      const around = (borderCount[id] as number) > 0 ? (borderSum[id] as number) / (borderCount[id] as number) : -1;
      const behind = around < 0 || mean < around - 0.02;
      const far = kind !== 'open' || median(r.zs) > Math.max(12, 0.5 * zCut);
      if (!behind || !far) return;
      // The back layer is close to a plane in inverse depth; what stands clearly in front of that plane is a figure.
      const plane = fitPlane(d, w, h, r.members);
      let kept = 0;
      for (const i of r.members) {
        if (plane && (d[i] as number) > plane.at(i) + plane.margin) continue;
        label[i] = FAR;
        solidCandidate[i] = 0;
        kept += 1;
      }
      backPixels += kept;
      r.zs.sort((a, b) => a - b);
      nearestBack = Math.min(nearestBack, r.zs[Math.floor(r.zs.length * 0.05)] ?? Infinity);
    });
    if (backPixels > 0 && Number.isFinite(nearestBack)) {
      zCut = kind === 'open' ? clamp(Math.min(zCut, nearestBack), 8, 110) : clamp(nearestBack, 2.6, 30);
      for (let i = 0; i < n; i += 1) if (solidCandidate[i] && (z[i] as number) >= zCut * 1.02) z[i] = zCut * 0.98;
      notes.push(`back layer: ${Math.round((100 * backPixels) / n)}% of the picture, nearest at ${zCut.toFixed(1)} m`);
    }
    for (let i = 0; i < n; i += 1) {
      if (!solidCandidate[i]) continue;
      if (subj[i]) {
        z[i] = Math.min(z[i] as number, zCut * 0.95);
        label[i] = NEAR;
      } else if ((z[i] as number) >= zCut * (kind === 'open' ? 1 : 1.02)) {
        label[i] = FAR;
        solidCandidate[i] = 0;
      } else label[i] = NEAR;
    }
    notes.push('ground plane measured from depth');
  } else {
    // No readable ground: the floor is inferred, the scale is a studio's.
    let row = 0.5;
    if (kind === 'open') {
      const ends: number[] = [];
      for (let x = 0; x < w; x += 1) {
        let y = 0;
        while (y < h && (d[y * w + x] as number) < FARD * 1.6) y += 1;
        ends.push(y / h);
      }
      ends.sort((a, b) => a - b);
      // An outdoor study's horizon lies in the middle band of the picture; the fallback never leaves it.
      row = clamp((ends[Math.floor(ends.length * 0.75)] as number) + 0.04, options.outdoorStudy ? 0.34 : 0.3, options.outdoorStudy ? 0.71 : 0.72);
    }
    let zNear = kind === 'open' ? 3.4 : 2.7;
    let zFar = kind === 'open' ? 60 : 6.2;
    let dSubject = 1;
    if (subjectArea > 0) {
      // A confirmed subject stands at a walkable distance, with the floor meeting its lowest painted row
      // (a half-length portrait's lower edge becomes where it stands). The rest of the picture lies behind it.
      let bottom = 0;
      const ds: number[] = [];
      for (let i = 0; i < n; i += 1) {
        if (!subj[i]) continue;
        bottom = Math.max(bottom, Math.floor(i / w));
        ds.push(d[i] as number);
      }
      dSubject = clamp(median(ds), 0.3, 1);
      const vb = bottom >= h - 1 ? 1 : (bottom + 1) / h;
      const a = (1 - 2 * vb) * T;
      const k = view.eye / SUBJECT_DEPTH;
      setPitch(row, Math.asin(clamp(-k / Math.sqrt(1 + a * a), -1, 1)) - Math.atan(a));
      zFar = Math.max(zFar, SUBJECT_DEPTH + 3.5);
      zNear = 1 / (1 / zFar + (1 / SUBJECT_DEPTH - 1 / zFar) / dSubject);
    } else setPitch(row);
    if (pinned !== undefined) setPitch(pinned); // the curated horizon replaces the subject and default pitch
    findSky();
    const use = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) use[i] = (kind === 'open' && ((d[i] as number) < FARD || sky[i])) || subj[i] ? 0 : 1;
    let threshold = otsu(d, use);
    let solid = 0;
    for (let i = 0; i < n; i += 1) if (use[i] && (d[i] as number) > threshold) solid += 1;
    if (solid > n * 0.78) threshold = percentile(d, 0.4, use);
    else if (solid < n * 0.03) threshold = percentile(d, 0.88, use);
    // Beside a subject only what is about as near as the subject stands up too; the rest is its backdrop.
    if (subjectArea > 0) threshold = Math.max(threshold, dSubject - 0.12);
    for (let y = 0; y < h; y += 1) {
      const q = qOf[y] as number;
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        let inv = 1 / zFar + (d[i] as number) * (1 / zNear - 1 / zFar);
        if (subj[i]) inv = clamp(inv, 1 / (SUBJECT_DEPTH * 1.25), 1 / (SUBJECT_DEPTH * 0.8));
        if (q > 0) inv = Math.max(inv, q * (subj[i] ? 1.02 : 1.12)); // never behind the inferred floor
        z[i] = 1 / inv;
        if (subj[i] || (use[i] && (d[i] as number) > threshold)) {
          label[i] = NEAR;
          solidCandidate[i] = 1;
        } else label[i] = FAR;
      }
    }
    zCut = zFar;
    notes.push(subjectArea > 0 ? `no ground visible: floor inferred under the subject at ${SUBJECT_DEPTH} m` : 'no ground visible: floor inferred');
  }

  // ---- solid pixels into masses (4-connected where the depth is continuous)
  const comp = new Int32Array(n).fill(-1);
  const minArea = Math.max(10, Math.round(n * 0.0007));
  const RATIO = 1.16;
  const lists: number[][] = [];
  const dissolve = (pixels: number[], toFar = false): void => {
    for (const i of pixels) {
      comp[i] = -1;
      const y = Math.floor(i / w);
      const q = qOf[y] as number;
      if (!toFar && groundFit && q > 0) {
        label[i] = GROUND;
        z[i] = 1 / q;
      } else label[i] = FAR;
    }
  };
  for (let seed = 0; seed < n; seed += 1) {
    if (!solidCandidate[seed] || comp[seed] >= 0) continue;
    const id = lists.length;
    const pixels: number[] = [];
    const stack = [seed];
    comp[seed] = id;
    const inSubject = subj[seed] as number;
    // The subject is one body (its own relief can step a little); everything else splits at depth steps.
    const ratio = inSubject ? 1.6 : RATIO;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      pixels.push(i);
      const x = i % w;
      const zi = z[i] as number;
      const visit = (j: number): void => {
        if (!solidCandidate[j] || comp[j] >= 0 || subj[j] !== inSubject) return;
        const zj = z[j] as number;
        if (zj > zi * ratio || zi > zj * ratio) return;
        comp[j] = id;
        stack.push(j);
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (i >= w) visit(i - w);
      if (i < n - w) visit(i + w);
    }
    lists.push(pixels);
  }
  // Keep the substantial ones; fold the rest back into ground or far.
  const order = lists.map((pixels, id) => ({ id, pixels, subject: subj[pixels[0] as number] === 1 })).sort((a, b) => Number(b.subject) - Number(a.subject) || b.pixels.length - a.pixels.length);
  const kept: number[][] = [];
  const keptSubject: boolean[] = [];
  order.forEach((entry, rank) => {
    if (entry.subject) {
      if (entry.pixels.length >= Math.max(6, minArea * 0.5)) {
        kept.push(entry.pixels);
        keptSubject.push(true);
      } else dissolve(entry.pixels, true);
      return;
    }
    let keep = entry.pixels.length >= minArea && rank < 48;
    let toFar = false;
    if (keep && groundFit) {
      // Bumps lower than a kerb are ground: a solid has to rise well clear of the floor over much of its area.
      let tall = 0;
      for (const i of entry.pixels) {
        const y = Math.floor(i / w);
        const height = view.eye + (z[i] as number) * rayOf(view, 0.5, (y + 0.5) / h, ray)[1];
        if (height > 0.35) tall += 1;
      }
      if (tall < Math.max(4, entry.pixels.length * 0.25)) keep = false;
      // A wide, low form cut by the bottom of the frame (a bank, a hill's crest, a foreground strip) is the
      // ground rising, not an object: as a solid its cut ends would stand at the frame's sides like panels.
      if (keep) {
        let x0 = w;
        let x1 = 0;
        let bottom = false;
        const heights: number[] = [];
        entry.pixels.forEach((i, k) => {
          const x = i % w;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (i >= n - w) bottom = true;
          if (k % 3 === 0) heights.push(view.eye + (z[i] as number) * rayOf(view, 0.5, (Math.floor(i / w) + 0.5) / h, ray)[1]);
        });
        heights.sort((a, b) => a - b);
        const high = heights[Math.floor(heights.length * 0.9)] ?? 0;
        if (bottom && x1 - x0 > w * 0.6 && high < 2.6) keep = false;
      }
    }
    if (keep && kind === 'open') {
      // Out of doors, a distant mass that reaches the top of the picture (a far canopy, a cloud bank the
      // estimator brought forward) is part of the backdrop, not a slab standing in the walk.
      let top = false;
      const zs: number[] = [];
      for (let k = 0; k < entry.pixels.length; k += 3) {
        const i = entry.pixels[k] as number;
        if (i < w) top = true;
        zs.push(z[i] as number);
      }
      for (const i of entry.pixels) if (i < w) top = true;
      if (top && median(zs) > 0.45 * zCut) {
        keep = false;
        toFar = true;
      }
      // Nor does anything that hangs above the horizon with nothing under it: sky, cloud, a distant crest.
      const horizonRow = clamp(horizon, 0, 1) * h;
      let aboveCount = 0;
      let standing = false;
      for (const i of entry.pixels) {
        if (Math.floor(i / w) < horizonRow) aboveCount += 1;
        if (i >= n - w || label[i + w] === GROUND) standing = true;
      }
      if (keep && !standing && aboveCount > entry.pixels.length * 0.75) {
        keep = false;
        toFar = true;
      }
    }
    if (keep) {
      kept.push(entry.pixels);
      keptSubject.push(false);
    } else dissolve(entry.pixels, toFar);
  });
  kept.forEach((pixels, id) => {
    for (const i of pixels) comp[i] = id;
  });

  // ---- stand each mass on the ground it touches
  if (groundFit) {
    kept.forEach((pixels) => {
      const ratios: number[] = [];
      for (const i of pixels) {
        const below = i + w;
        if (below >= n || label[below] !== GROUND) continue;
        const y = Math.floor(i / w);
        const ry = rayOf(view, 0.5, (y + 1) / h, ray)[1];
        if (ry < -1e-4) ratios.push(view.eye / -ry / (z[i] as number));
      }
      if (ratios.length < 2) return;
      const ratio = clamp(median(ratios), 0.6, 1.6);
      for (const i of pixels) z[i] = (z[i] as number) * ratio;
    });
  }
  // The subject's depth is one body's relief: its rim, where the estimator blends into the background,
  // must not pull spikes back toward the backdrop.
  kept.forEach((pixels, id) => {
    if (!keptSubject[id]) return;
    const zs: number[] = [];
    for (let k = 0; k < pixels.length; k += 2) zs.push(z[pixels[k] as number] as number);
    const zm = median(zs);
    if (!Number.isFinite(zm)) return;
    // The subject is one upright body standing at a single distance, not a depth field. The monocular estimate
    // leans and ramps over metres across a figure that is really a half-metre deep, which skews and tears the
    // built dress; the earlier ±20%/+25% clamp let all of that through. Centre the body robustly on the median
    // and keep only a sharply compressed, human-scale remnant of the relief — enough for a face and a few
    // folds, with no low-frequency lean. The rounded volume itself is carved from the silhouette in build.ts.
    const band = clamp(0.03 * zm, 0.08, 0.3); // residual half-band, metres
    const COMPRESS = 0.18;
    for (const i of pixels) z[i] = zm + clamp(((z[i] as number) - zm) * COMPRESS, -band, band);
    // and is smooth: brush texture in the estimate must not ripple the body's surface.
    const m = new Float32Array(n);
    const zm2 = new Float32Array(n);
    for (const i of pixels) {
      m[i] = 1;
      zm2[i] = z[i] as number;
    }
    const r = Math.max(1, Math.round(Math.max(w, h) / 90));
    const sumZ = boxBlur(zm2, w, h, r, 2);
    const sumM = boxBlur(m, w, h, r, 2);
    for (const i of pixels) if ((sumM[i] as number) > 1e-3) z[i] = (sumZ[i] as number) / (sumM[i] as number);
  });
  // A small fragment pressed against a subject (a hem of skirt, a little grass at her feet) is part of that
  // body's footing, not a free-standing slab. Left on its own leaning monocular depth its FRONT projects into a
  // pale spike from off-axis bearings. When enough of its outline borders ONE subject and it sits at a compatible
  // depth, pull its front onto that subject's centre depth at the shared seam and keep only a small bounded
  // residual of its own shape away from contact. The decision is recorded in attachedTo (subject mass id, or
  // null) and is the only one: build.ts reads it. A fragment touching several subjects attaches to the
  // best-supported one, or to none when two subjects support it almost equally.
  const attachedTo: (number | null)[] = kept.map(() => null);
  const neighbours = (i: number, look: (j: number) => void): void => {
    const x = i % w;
    if (x > 0) look(i - 1);
    if (x < w - 1) look(i + 1);
    if (i >= w) look(i - w);
    if (i < n - w) look(i + w);
  };
  kept.forEach((pixels, id) => {
    if (keptSubject[id] || !keptSubject.some((s) => s)) return;
    // Outline pixels of the fragment, and for each touching subject its seam depths and contact pixels.
    const seams = new Map<number, { z: number[]; touch: number }>();
    let borderLen = 0;
    for (const i of pixels) {
      let isBorder = false;
      const touched = new Set<number>();
      neighbours(i, (j) => {
        const b = comp[j] as number;
        if (b === id) return;
        isBorder = true;
        if (b < 0 || !keptSubject[b]) return;
        let seam = seams.get(b);
        if (!seam) seams.set(b, (seam = { z: [], touch: 0 }));
        seam.z.push(z[j] as number);
        touched.add(b);
      });
      if (isBorder) borderLen += 1;
      for (const b of touched) seams.get(b)!.touch += 1;
    }
    const ranked = [...seams.entries()].sort((p, q) => q[1].touch - p[1].touch);
    const best = ranked[0];
    if (!best || borderLen === 0) return;
    if (ranked[1] && ranked[1][1].touch > 0.5 * best[1].touch) return; // ambiguous: two figures
    const [subjectId, seam] = best;
    if (pixels.length >= 0.5 * (kept[subjectId] as number[]).length || pixels.length >= 0.08 * n) return;
    if (seam.touch < 0.12 * borderLen || seam.z.length < 4) return;
    const zBorder = median(seam.z);
    const zs: number[] = [];
    for (let k = 0; k < pixels.length; k += 2) zs.push(z[pixels[k] as number] as number);
    const zFrag = median(zs);
    if (!Number.isFinite(zBorder) || !Number.isFinite(zFrag)) return;
    if (zFrag > zBorder * 1.5 || zBorder > zFrag * 1.5) return; // clearly a different distance: leave it alone
    attachedTo[id] = subjectId;
    // Distance in pixels from the seam with that subject, through the fragment, so the pull releases smoothly inward.
    const dist = new Map<number, number>();
    const queue: number[] = [];
    for (const i of pixels) {
      let touches = false;
      neighbours(i, (j) => {
        if ((comp[j] as number) === subjectId) touches = true;
      });
      if (touches) {
        dist.set(i, 0);
        queue.push(i);
      }
    }
    for (let qi = 0; qi < queue.length; qi += 1) {
      const i = queue[qi] as number;
      const d = dist.get(i) as number;
      neighbours(i, (j) => {
        if ((comp[j] as number) !== id || dist.has(j)) return;
        dist.set(j, d + 1);
        queue.push(j);
      });
    }
    const band = clamp(0.04 * zBorder, 0.1, 0.4); // residual half-band, metres
    const COMPRESS = 0.25;
    const tau = 6; // pixels: how quickly the seam attachment releases inward
    for (const i of pixels) {
      const residual = clamp(((z[i] as number) - zFrag) * COMPRESS, -band, band);
      const d = dist.get(i);
      const pull = d === undefined ? 0 : Math.exp(-d / tau); // 1 at the seam, decaying inward
      z[i] = zBorder + residual * (1 - pull);
    }
  });
  for (const pixels of kept) {
    for (const i of pixels) {
      const y = Math.floor(i / w);
      const q = qOf[y] as number;
      let zi = Math.max(z[i] as number, 1.15);
      if (q > 0) zi = Math.min(zi, 0.96 / q);
      z[i] = Math.min(zi, zCut);
    }
  }

  // ---- which masses are partly hidden behind others (mid), and continue them there
  const hidden = new Int32Array(kept.length);
  const rim = new Int32Array(kept.length);
  for (let i = 0; i < n; i += 1) {
    const a = comp[i] as number;
    if (a < 0) continue;
    const x = i % w;
    const zi = z[i] as number;
    let edge = false;
    let behind = false;
    const look = (j: number): void => {
      const b = comp[j] as number;
      if (b === a) return;
      edge = true;
      if (b >= 0 && (z[j] as number) < zi * 0.88) behind = true;
    };
    if (x > 0) look(i - 1);
    if (x < w - 1) look(i + 1);
    if (i >= w) look(i - w);
    if (i < n - w) look(i + w);
    if (edge) rim[a]! += 1;
    if (behind) hidden[a]! += 1;
  }
  const tier = kept.map((_, id) => (!keptSubject[id] && (hidden[id] as number) >= Math.max(4, (rim[id] as number) * 0.05) ? MID : NEAR));
  for (let i = 0; i < n; i += 1) if ((comp[i] as number) >= 0) label[i] = tier[comp[i] as number] as number;

  const ext = new Int32Array(n).fill(-1);
  const zExt = new Float32Array(n);
  const span = (start: number, step: number, length: number): void => {
    let k = 0;
    while (k < length) {
      const i = start + k * step;
      if (label[i] !== NEAR) {
        k += 1;
        continue;
      }
      let e = k;
      while (e < length && label[start + e * step] === NEAR) e += 1;
      if (k > 0 && e < length) {
        const a = start + (k - 1) * step;
        const b = start + e * step;
        if (label[a] === MID && label[b] === MID && comp[a] === comp[b]) {
          const za = z[a] as number;
          const zb = z[b] as number;
          for (let m = k; m < e; m += 1) {
            const p = start + m * step;
            const t = (m - k + 1) / (e - k + 1);
            const value = Math.max(za + (zb - za) * t, (z[p] as number) * 1.07);
            if (ext[p] < 0 || value < (zExt[p] as number)) {
              ext[p] = comp[a] as number;
              zExt[p] = value;
            }
          }
        }
      }
      k = e;
    }
  };
  for (let y = 0; y < h; y += 1) span(y * w, 1, w);
  for (let x = 0; x < w; x += 1) span(x, w, h);

  // ---- describe the masses
  const masses: Mass[] = kept.map((pixels, id) => {
    const xs: number[] = [];
    const ys: number[] = [];
    const zs: number[] = [];
    let su = 0;
    let sv = 0;
    let x0 = w;
    let x1 = 0;
    let y0 = h;
    let y1 = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let top = -Infinity;
    let bottom = Infinity;
    let grounded = false;
    const stride = Math.max(1, Math.floor(pixels.length / 1500));
    pixels.forEach((i, k) => {
      const x = i % w;
      const y = (i - x) / w;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      su += (x + 0.5) / w;
      sv += (y + 0.5) / h;
      if (i + w < n && label[i + w] === GROUND) grounded = true;
      if (k % stride !== 0) return;
      rayOf(view, (x + 0.5) / w, (y + 0.5) / h, ray);
      const zi = z[i] as number;
      const px = zi * ray[0];
      const py = view.eye + zi * ray[1];
      xs.push(px);
      ys.push(py);
      zs.push(zi * ray[2]);
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py > top) top = py;
      if (py < bottom) bottom = py;
    });
    const depths = pixels.filter((_, k) => k % stride === 0).map((i) => z[i] as number);
    return {
      id,
      tier: tier[id] as typeof MID | typeof NEAR,
      area: pixels.length,
      depth: median(depths),
      centre: [median(xs), median(ys), median(zs)],
      uv: [su / pixels.length, sv / pixels.length],
      width: maxX - minX,
      top,
      bottom,
      grounded,
      touchesBottom: y1 >= h - 1,
      box: [x0, y0, x1, y1],
      subject: keptSubject[id] === true,
      attachedToSubject: attachedTo[id] ?? null,
    };
  });
  if (subjectArea > 0) notes.push(`subject: ${masses.filter((m) => m.subject).length} solid${masses.some((m) => m.subject) ? `, nearest at ${Math.min(...masses.filter((m) => m.subject).map((m) => m.depth)).toFixed(1)} m` : ''}`);

  const light = measureLight(rgba, w, h, comp, masses);
  notes.push(light.measured ? `key light measured from the left/right and top/bottom shading of ${masses.length} shapes` : 'no shaded shapes: frontal light assumed');
  return { w, h, view, kind, groundFit, horizon, label, comp, z, ext, zExt, masses, zCut, sky, wild, light, notes };
}

/**
 * Which way the light comes from, read off the picture: across every solid
 * shape, how much brighter its left part is than its right, and its upper
 * part than its lower (rows and columns relative to the shape's own centre).
 * The shadow level is the ratio of dark to bright tones on those shapes.
 */
function measureLight(rgba: Uint8ClampedArray, w: number, h: number, comp: Int32Array, masses: Mass[]): Analysis['light'] {
  let sx = 0;
  let sy = 0;
  let weight = 0;
  const lums: number[] = [];
  for (const mass of masses) {
    const [x0, y0, x1, y1] = mass.box;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const hw = Math.max(1, (x1 - x0) / 2);
    const hh = Math.max(1, (y1 - y0) / 2);
    let l = 0;
    let r = 0;
    let t = 0;
    let b = 0;
    let nl = 0;
    let nr = 0;
    let nt = 0;
    let nb = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const i = y * w + x;
        if (comp[i] !== mass.id) continue;
        const lum = (0.3 * (rgba[i * 4] as number) + 0.59 * (rgba[i * 4 + 1] as number) + 0.11 * (rgba[i * 4 + 2] as number)) / 255;
        if ((x + y) % 3 === 0) lums.push(lum);
        const fx = (x - cx) / hw;
        const fy = (y - cy) / hh;
        if (fx < -0.33) (l += lum), (nl += 1);
        else if (fx > 0.33) (r += lum), (nr += 1);
        if (fy < -0.33) (t += lum), (nt += 1);
        else if (fy > 0.33) (b += lum), (nb += 1);
      }
    }
    const k = Math.sqrt(mass.area);
    if (nl > 3 && nr > 3) {
      sx += (r / nr - l / nl) * k;
      weight += k;
    }
    if (nt > 3 && nb > 3) sy += (t / nt - b / nb) * k;
  }
  if (weight === 0 || lums.length < 20) return { dir: [0.25, 0.75, 0.6], ambient: 0.62, measured: false };
  const gx = clamp((sx / weight) * 6, -1, 1);
  const gy = clamp((sy / weight) * 4, -0.6, 0.6);
  lums.sort((a, c) => a - c);
  const lo = lums[Math.floor(lums.length * 0.1)] as number;
  const hi = Math.max(0.05, lums[Math.floor(lums.length * 0.9)] as number);
  const ambient = clamp(lo / hi + 0.12, 0.38, 0.85);
  const x = gx * 0.85;
  const y = 0.55 + 0.35 * gy;
  const zf = 0.5;
  const len = Math.hypot(x, y, zf);
  return { dir: [x / len, y / len, zf / len], ambient, measured: true };
}


/**
 * Robust plane d ≈ a·u + b·v + c over the given pixels (iteratively refitted on
 * the pixels within 2.5 robust standard deviations), with that margin.
 */
function fitPlane(d: Float32Array, w: number, h: number, members: number[]): { at(i: number): number; margin: number } | null {
  let p = [0, 0, 0];
  let margin = Infinity;
  const at = (i: number): number => p[0]! * (((i % w) + 0.5) / w) + p[1]! * ((Math.floor(i / w) + 0.5) / h) + p[2]!;
  const stride = Math.max(1, Math.floor(members.length / 6000));
  for (let pass = 0; pass < 5; pass += 1) {
    const A = new Float64Array(9);
    const B = new Float64Array(3);
    let used = 0;
    for (let k = 0; k < members.length; k += stride) {
      const i = members[k] as number;
      if (pass > 0 && Math.abs((d[i] as number) - at(i)) > margin) continue;
      const row = [((i % w) + 0.5) / w, (Math.floor(i / w) + 0.5) / h, 1];
      for (let r = 0; r < 3; r += 1) {
        B[r]! += row[r]! * (d[i] as number);
        for (let c = 0; c < 3; c += 1) A[r * 3 + c]! += row[r]! * row[c]!;
      }
      used += 1;
    }
    if (used < 12) return null;
    const a = (r: number, c: number): number => A[r * 3 + c] as number;
    const det3 = (m: (r: number, c: number) => number): number =>
      m(0, 0) * (m(1, 1) * m(2, 2) - m(1, 2) * m(2, 1)) - m(0, 1) * (m(1, 0) * m(2, 2) - m(1, 2) * m(2, 0)) + m(0, 2) * (m(1, 0) * m(2, 1) - m(1, 1) * m(2, 0));
    const D = det3(a);
    if (!Number.isFinite(D) || Math.abs(D) < 1e-12) return null;
    p = [0, 1, 2].map((k) => det3((r, c) => (c === k ? (B[r] as number) : a(r, c))) / D);
    if (!p.every(Number.isFinite)) return null;
    const residuals: number[] = [];
    for (let k = 0; k < members.length; k += stride) residuals.push(Math.abs((d[members[k] as number] as number) - at(members[k] as number)));
    margin = clamp(2.5 * 1.4826 * median(residuals), 0.02, 0.2);
  }
  return { at, margin };
}

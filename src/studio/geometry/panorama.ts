/**
 * The far layer (sky, distant land, a back wall) carried round the whole
 * circle as an equirectangular panorama, by angle.
 *
 * Inside the picture's frame the panorama is the far layer itself, with the
 * subject and every solid already filled from the surrounding far paint.
 * Outside it is continued at the same elevation from real blocks of that far
 * layer — whole-height column blocks of the picture, translated (never
 * mirrored around the picture), chosen where the far paint is real rather
 * than filled, cross-faded at their joins and drawn gradually toward each
 * elevation's median colour the farther round the circle they lie. Above the
 * picture the top rows soften into the zenith colour; below it the bottom
 * rows are held (the ground covers them).
 */
import { clamp, hash2 } from './raster';
import type { View } from './analyse';

export const PANO_TOP = Math.PI / 2;
export const PANO_BOTTOM = -0.35;

export interface Panorama {
  width: number;
  height: number;
  data: Uint8Array;
  /** sRGB bytes */
  zenith: [number, number, number];
  horizon: [number, number, number];
  /** elevation of the bottom row (radians); the top row is PANO_TOP */
  bottom: number;
}

export function buildPanorama(
  far: Uint8ClampedArray,
  farReal: Uint8Array,
  sky: Uint8Array,
  fw: number,
  fh: number,
  view: View,
  size: { width: number; height: number },
  seed: number,
  /** border band to keep out of the continuation, left and right, in far-layer pixels */
  insets: [number, number] = [1, 1],
  /** an enclosed room: unseen walls and ceiling take low-frequency paint and grain, never copied blocks of the picture */
  enclosed = false,
): Panorama {
  const PW = size.width;
  const PH = size.height;
  const T = view.tan;
  const A = view.tan * view.aspect;
  const c = Math.cos(view.pitch);
  const s = Math.sin(view.pitch);

  // Per picture row: elevation at the centre column, azimuth of the frame's side edge.
  const elev = new Float32Array(fh);
  const edgeAz = new Float32Array(fh);
  for (let y = 0; y < fh; y += 1) {
    const yc = (1 - (2 * (y + 0.5)) / fh) * T;
    const wy = yc * c + s;
    const wz = c - yc * s; // forward distance (positive)
    elev[y] = Math.atan2(wy, Math.max(1e-4, wz));
    edgeAz[y] = Math.atan2(A, Math.max(1e-4, wz));
  }
  const rowFor = (theta: number): number => {
    // elev decreases with y; returns a fractional row, possibly outside [0, fh - 1]
    if (theta >= (elev[0] as number)) return -(theta - (elev[0] as number)) / Math.max(1e-4, (elev[0] as number) - (elev[Math.min(1, fh - 1)] as number) || 1e-3);
    if (theta <= (elev[fh - 1] as number)) return fh - 1 + ((elev[fh - 1] as number) - theta) / Math.max(1e-4, ((elev[Math.max(0, fh - 2)] as number) - (elev[fh - 1] as number)) || 1e-3);
    let lo = 0;
    let hi = fh - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if ((elev[mid] as number) > theta) lo = mid;
      else hi = mid;
    }
    const t = ((elev[lo] as number) - theta) / Math.max(1e-6, (elev[lo] as number) - (elev[hi] as number));
    return lo + t;
  };

  // The panorama reaches down as far as the far paint does (a camera looking down on a room sees its back wall
  // below eye level), never less than PANO_BOTTOM.
  let bottom = PANO_BOTTOM;
  for (let y = fh - 1; y >= 0; y -= 1) {
    let k = 0;
    for (let x = 0; x < fw; x += 2) k += farReal[y * fw + x] as number;
    if (k * 2 >= fw * 0.1) {
      bottom = Math.max(-1.2, Math.min(PANO_BOTTOM, (elev[y] as number) - 0.06));
      break;
    }
  }

  // Median colour of the real far paint on each row (a few rows pooled), and the zenith from the top rows.
  const band = new Float32Array(fh * 3);
  {
    const pool = Math.max(1, Math.round(fh / 40));
    const lists: number[][] = [[], [], []];
    for (let y = 0; y < fh; y += 1) {
      for (const list of lists) list.length = 0;
      let real = 0;
      for (let yy = Math.max(0, y - pool); yy <= Math.min(fh - 1, y + pool); yy += 1) for (let x = 0; x < fw; x += 2) if (farReal[yy * fw + x]) real += 1;
      const useAll = real < fw * 0.08;
      for (let yy = Math.max(0, y - pool); yy <= Math.min(fh - 1, y + pool); yy += 1) {
        for (let x = 0; x < fw; x += 2) {
          const i = yy * fw + x;
          if (!useAll && !farReal[i]) continue;
          for (let ch = 0; ch < 3; ch += 1) (lists[ch] as number[]).push(far[i * 4 + ch] as number);
        }
      }
      for (let ch = 0; ch < 3; ch += 1) {
        const list = (lists[ch] as number[]).sort((a, b) => a - b);
        band[y * 3 + ch] = list.length ? (list[list.length >> 1] as number) : 128;
      }
    }
  }
  // The same, over the sky alone, and how much of each row is sky.
  const skyBand = new Float32Array(fh * 3);
  const skyCov = new Float32Array(fh);
  {
    const lists: number[][] = [[], [], []];
    for (let y = 0; y < fh; y += 1) {
      for (const list of lists) list.length = 0;
      for (let x = 0; x < fw; x += 1) {
        const i = y * fw + x;
        if (!sky[i]) continue;
        for (let ch = 0; ch < 3; ch += 1) (lists[ch] as number[]).push(far[i * 4 + ch] as number);
      }
      skyCov[y] = (lists[0] as number[]).length / fw;
      for (let ch = 0; ch < 3; ch += 1) {
        const list = (lists[ch] as number[]).sort((a, b) => a - b);
        skyBand[y * 3 + ch] = list.length >= 3 ? (list[list.length >> 1] as number) : (band[y * 3 + ch] as number);
      }
    }
  }
  const zenith: [number, number, number] = [0, 0, 0];
  const skyTop: [number, number, number] = [0, 0, 0];
  {
    const rows = Math.max(1, Math.round(fh * 0.06));
    for (let ch = 0; ch < 3; ch += 1) {
      let sum = 0;
      for (let y = 0; y < rows; y += 1) sum += (skyCov[y] as number) >= 0.3 ? (skyBand[y * 3 + ch] as number) : (band[y * 3 + ch] as number);
      zenith[ch] = sum / rows;
    }
  }

  // Columns where the far paint is real, for choosing source blocks.
  const colReal = new Float32Array(fw);
  for (let x = 0; x < fw; x += 1) {
    let k = 0;
    for (let y = 0; y < fh; y += 1) k += farReal[y * fw + x] as number;
    colReal[x] = k / fh;
  }
  const P = Math.max(8, Math.min(fw, Math.round(fw * 0.34)));
  const O = Math.max(3, Math.round(P * 0.3));
  const prefix = new Float64Array(fw + 1);
  for (let x = 0; x < fw; x += 1) prefix[x + 1] = (prefix[x] as number) + (colReal[x] as number);
  const sources = new Map<number, number>();
  // Blocks are chosen among the most fully painted ones (where the far layer was least filled in).
  let bestWindow = 0;
  for (let x = 0; x + P <= fw; x += 1) bestWindow = Math.max(bestWindow, ((prefix[x + P] as number) - (prefix[x] as number)) / P);
  const sourceOf = (k: number): number => {
    let found = sources.get(k);
    if (found !== undefined) return found;
    const span = Math.max(1, fw - P);
    let best = -1;
    let bestScore = -Infinity;
    for (let t = 0; t < 24; t += 1) {
      const start = Math.floor(hash2(k, t, seed) * span);
      const score = ((prefix[start + P] as number) - (prefix[start] as number)) / P + 0.05 * hash2(t, k, seed + 1);
      // never the same block twice in a row, never a mostly filled one when better exist
      if (start === sources.get(k - 1)) continue;
      if (score < 0.85 * bestWindow && t < 20) continue;
      if (score > bestScore) {
        bestScore = score;
        best = start;
      }
    }
    found = Math.max(0, best);
    sources.set(k, found);
    return found;
  };

  // Smooth value noise (cells across the panorama, wrapping round the circle) for an enclosed room's unseen walls.
  const vnoise = (x: number, y: number, cx: number, cy: number, sd: number): number => {
    const gx = (x / PW) * cx;
    const gy = (y / PH) * cy;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const h = (a: number, b: number): number => hash2(((a % cx) + cx) % cx, b, sd);
    return (h(ix, iy) * (1 - sx) + h(ix + 1, iy) * sx) * (1 - sy) + (h(ix, iy + 1) * (1 - sx) + h(ix + 1, iy + 1) * sx) * sy - 0.5;
  };
  const smoothBand = (y: number, out: number[]): void => {
    const r = Math.max(1, fh * 0.04);
    for (let ch = 0; ch < 3; ch += 1) out[ch] = 0;
    for (let k = -2; k <= 2; k += 1) {
      const yy = Math.round(clamp(y + k * r, 0, fh - 1));
      for (let ch = 0; ch < 3; ch += 1) out[ch] = (out[ch] as number) + (band[yy * 3 + ch] as number) / 5;
    }
  };

  let lastX = 0;
  const sample = (x: number, y: number, out: number[]): void => {
    lastX = x;
    const fx = clamp(x, 0, fw - 1);
    const fy = clamp(y, 0, fh - 1);
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const x1 = Math.min(fw - 1, x0 + 1);
    const y1 = Math.min(fh - 1, y0 + 1);
    const tx = fx - x0;
    const ty = fy - y0;
    for (let ch = 0; ch < 3; ch += 1) {
      const a = (far[(y0 * fw + x0) * 4 + ch] as number) * (1 - tx) + (far[(y0 * fw + x1) * 4 + ch] as number) * tx;
      const b = (far[(y1 * fw + x0) * 4 + ch] as number) * (1 - tx) + (far[(y1 * fw + x1) * 4 + ch] as number) * tx;
      out[ch] = a * (1 - ty) + b * ty;
    }
  };
  const bandAt = (y: number, out: number[]): void => {
    const fy = clamp(y, 0, fh - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(fh - 1, y0 + 1);
    const t = fy - y0;
    for (let ch = 0; ch < 3; ch += 1) out[ch] = (band[y0 * 3 + ch] as number) * (1 - t) + (band[y1 * 3 + ch] as number) * t;
  };

  // The picture's own sky rows: the contiguous run of top rows that are mostly real far paint. Only these
  // are reflected upward beyond the frame's top (a sky continues as sky; land is never lifted into it).
  const rowReal = (y: number): number => {
    let k = 0;
    for (let x = 0; x < fw; x += 1) k += sky[y * fw + x] as number;
    return k / fw;
  };
  let skyStart = 0;
  while (skyStart < Math.ceil(fh * 0.03) && rowReal(skyStart) < 0.5) skyStart += 1; // a border band is not sky
  let skyRows = 0;
  while (skyStart + skyRows < fh && rowReal(skyStart + skyRows) >= 0.5) skyRows += 1;
  // a broad sky carries its own row colours and texture up; a thin strip (often meeting a tilted skyline) only its colour
  const bigSky = skyRows >= fh * 0.15;
  {
    const lists: number[][] = [[], [], []];
    for (let y = skyStart; y < skyStart + Math.max(1, skyRows) && y < fh; y += 1) for (let ch = 0; ch < 3; ch += 1) (lists[ch] as number[]).push(skyBand[y * 3 + ch] as number);
    for (let ch = 0; ch < 3; ch += 1) {
      const list = (lists[ch] as number[]).sort((p, q) => p - q);
      skyTop[ch] = list.length ? (list[list.length >> 1] as number) : (zenith[ch] as number);
    }
  }

  // Sky colour for the horizon band outside the frame: the picture's own sky where it has a broad enough run, else the
  // horizon row's median drawn toward the zenith. Only colour is taken from it, never shapes.
  const hzRow = clamp(Math.round(rowFor(0)), 0, fh - 1);
  const skyCol: [number, number, number] = [0, 0, 0];
  for (let ch = 0; ch < 3; ch += 1) {
    skyCol[ch] = skyRows >= 2 ? (skyTop[ch] as number) : ((band[hzRow * 3 + ch] as number) + (zenith[ch] as number)) / 2;
  }

  const data = new Uint8Array(PW * PH * 4);
  const tmp = [0, 0, 0];
  const tmp2 = [0, 0, 0];
  const med = [0, 0, 0];
  const col = [0, 0, 0];
  const TAU = Math.PI * 2;
  for (let py = 0; py < PH; py += 1) {
    const theta = PANO_TOP - ((py + 0.5) / PH) * (PANO_TOP - bottom);
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const rowF = rowFor(theta);
    const rowC = clamp(rowF, 0, fh - 1);
    const above = rowF < 0 ? -rowF : 0; // rows beyond the top
    const below = rowF > fh - 1 ? rowF - (fh - 1) : 0;
    // Beyond the top: the sky rows reflected (when the picture has any), settling into their median and the
    // zenith. Beyond the bottom: the bottom rows (the ground covers them).
    let rowS = rowF;
    if (rowF < 0) {
      if (skyRows >= 2) {
        const period = 2 * (skyRows - 1);
        const m = -rowF % period;
        rowS = skyStart + (m <= skyRows - 1 ? m : period - m);
      } else {
        // No sky (a wall, a canopy): the top band of the far paint carries on upward, reflected, and settles into
        // its own median colour, rather than a bare smooth curtain.
        const top = Math.min(fh - 1, Math.ceil(fh * 0.03));
        const rows = Math.max(2, Math.round(fh * 0.22));
        const period = 2 * (rows - 1);
        const m = -rowF % period;
        rowS = top + (m <= rows - 1 ? m : period - m);
      }
    } else if (rowF > fh - 1) rowS = Math.max(0, 2 * (fh - 1) - rowF);
    const edge = edgeAz[Math.round(rowC)] as number;
    const pxPerRad = fw / (2 * edge);
    const arc = Math.max(1e-3, TAU - 2 * edge);
    const arcPx = arc * pxPerRad;
    for (let px = 0; px < PW; px += 1) {
      const phi = ((px + 0.5) / PW) * TAU - Math.PI;
      // Exact projection inside the frame.
      const dx = ct * Math.sin(phi);
      const dy = st;
      const dz = -ct * Math.cos(phi);
      const zc = dy * s - dz * c;
      let inside = false;
      if (zc > 1e-3) {
        const xc = dx / zc;
        const yc = (dy * c + dz * s) / zc;
        const u = 0.5 + xc / (2 * A);
        const v = 0.5 - yc / (2 * T);
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) {
          sample(u * fw - 0.5, v * fh - 0.5, col);
          inside = true;
        }
      }
      if (!inside) {
        let away = 0; // 0 at the frame's side edges, 1 straight behind
        if (enclosed && (above > 0 || Math.abs(phi) > edge)) {
          // Unseen wall or ceiling: the room's own median paint by height, a gentle drift of colour round the circle and a
          // nonperiodic horizontal brush grain. No window or picture is carried off its source bearing.
          smoothBand(rowS, tmp);
          const lo = vnoise(px, py, 7, 5, seed + 11) * 14;
          const g1 = vnoise(px, py, 90, 180, seed + 23) * 12 + vnoise(px, py, 37, 70, seed + 29) * 10;
          const chroma = vnoise(px, py, 11, 6, seed + 31) * 6;
          col[0] = (tmp[0] as number) + lo + g1 + chroma;
          col[1] = (tmp[1] as number) + lo + g1;
          col[2] = (tmp[2] as number) + lo + g1 - chroma;
          if (Math.abs(phi) > edge) {
            const e = ((phi - edge + TAU) % TAU) * pxPerRad;
            away = 1 - Math.abs(2 * (e / arcPx) - 1);
            const H = O * 1.5;
            const fromRight = e;
            const fromLeft = arcPx - e;
            const d = Math.min(fromRight, fromLeft);
            if (d < H) {
              sample(fromRight < fromLeft ? fw - 1 - insets[1] - d : insets[0] + d, rowS, tmp2);
              const t = d / H;
              const sm = t * t * (3 - 2 * t);
              for (let ch = 0; ch < 3; ch += 1) col[ch] = (tmp2[ch] as number) * (1 - sm) + (col[ch] as number) * sm;
            }
          }
        } else if (Math.abs(phi) <= edge) {
          // Above or below the frame, within its width.
          sample((0.5 + phi / (2 * edge)) * fw - 0.5, rowS, col);
        } else {
          // Round the back, from the right edge clockwise to the left edge.
          const e = ((phi - edge + TAU) % TAU) * pxPerRad; // 0 .. arcPx
          away = 1 - Math.abs(2 * (e / arcPx) - 1);
          const stride = P - O;
          const k = Math.floor(e / stride);
          const local = e - k * stride;
          sample((sourceOf(k) as number) + local, rowS, col);
          if (local < O && k > 0) {
            sample((sourceOf(k - 1) as number) + local + stride, rowS, tmp);
            const t = local / O;
            const sm = t * t * (3 - 2 * t);
            for (let ch = 0; ch < 3; ch += 1) col[ch] = (tmp[ch] as number) * (1 - sm) + (col[ch] as number) * sm;
          }
          // Out of the frame's edges the picture continues seamlessly: a short reflection of the edge blended into the blocks.
          const fromRight = e;
          const fromLeft = arcPx - e;
          const H = O * 1.5;
          // reflected about a line just inside the frame, so a scan edge or border is not repeated
          if (fromRight < H) {
            sample(fw - 1 - insets[1] - fromRight, rowS, tmp2);
            const t = fromRight / H;
            const sm = t * t * (3 - 2 * t);
            for (let ch = 0; ch < 3; ch += 1) col[ch] = (tmp2[ch] as number) * (1 - sm) + (col[ch] as number) * sm;
          } else if (fromLeft < H) {
            sample(insets[0] + fromLeft, rowS, tmp2);
            const t = fromLeft / H;
            const sm = t * t * (3 - 2 * t);
            for (let ch = 0; ch < 3; ch += 1) col[ch] = (tmp2[ch] as number) * (1 - sm) + (col[ch] as number) * sm;
          }
        }
        bandAt(rowS, med);
        {
          // Where a row is mostly sky, land carried round from a tilted or broken skyline is not: it takes the row's sky.
          const ry = Math.round(clamp(rowS, 0, fh - 1));
          const sx = Math.round(clamp(lastX, 0, fw - 1));
          if ((skyCov[ry] as number) >= 0.5 && !sky[ry * fw + sx]) {
            for (let ch = 0; ch < 3; ch += 1) col[ch] = (skyBand[ry * 3 + ch] as number) + clamp((col[ch] as number) - (med[ch] as number), -8, 8);
          }
          if (above > 0 && bigSky) for (let ch = 0; ch < 3; ch += 1) med[ch] = skyBand[ry * 3 + ch] as number;
          else if (above > 0 && skyRows >= 2) {
            // above a thin strip of sky one sky colour (the sky run's own median), with only a trace of its grain: per-row
            // medians carried up by reflection would stack into horizontal bands
            for (let ch = 0; ch < 3; ch += 1) col[ch] = (skyTop[ch] as number) + clamp((col[ch] as number) - (skyBand[ry * 3 + ch] as number), -6, 6);
            for (let ch = 0; ch < 3; ch += 1) med[ch] = skyTop[ch] as number;
          }
        }
        // Round the circle the blocks are drawn toward each elevation's median, more the farther from the picture,
        // and more where the block itself was filled rather than painted.
        const real = farReal[Math.round(clamp(rowS, 0, fh - 1)) * fw + Math.round(clamp(lastX, 0, fw - 1))] ? 1 : 0;
        const toBand = Math.max(0.35 * clamp(away * 1.6, 0, 1), real ? 0 : 0.45);
        for (let ch = 0; ch < 3; ch += 1) col[ch] = (col[ch] as number) * (1 - toBand) + (med[ch] as number) * toBand;
        {
          // Near the horizon, outside the frame, the blocks' replicated vertical fragments (masts, facade edges) are
          // replaced by a smooth sky gradient: deterministic low-frequency variation plus faint brush grain, seamless
          // round the circle. Fades out smoothly by about 0.3 rad above or below, so no band forms.
          const hu = clamp((Math.abs(theta) - 0.03) / 0.29, 0, 1);
          const sup = (1 - hu * hu * (3 - 2 * hu)) * 0.92;
          if (sup > 0) {
            const lo2 = vnoise(px, py, 5, 3, seed + 41) * 10;
            const gr = vnoise(px, py, 160, 48, seed + 43) * 6;
            const ch2 = vnoise(px, py, 9, 4, seed + 47) * 4;
            const sk = [(skyCol[0] as number) + lo2 + gr + ch2, (skyCol[1] as number) + lo2 + gr, (skyCol[2] as number) + lo2 + gr - ch2];
            for (let ch = 0; ch < 3; ch += 1) col[ch] = (col[ch] as number) * (1 - sup) + (sk[ch] as number) * sup;
          }
        }
        if (above > 0) {
          // only the sky's grain is carried up (clipped about its row median), never its shapes
          // (a wall above the picture: likewise only its grain, so no window or fold is seen reflected)
          const amp = skyRows >= 2 ? 16 : 12;
          for (let ch = 0; ch < 3; ch += 1) col[ch] = (med[ch] as number) + clamp((col[ch] as number) - (med[ch] as number), -amp, amp);
          // keep a little of the sky's grain on the way up, toward the top rows' median and then the zenith
          const t1 = skyRows >= 2 ? clamp(above / (fh * 0.35), 0, 1) * 0.75 : clamp(above / (fh * 0.5), 0, 1) * 0.6;
          const t2 = clamp(above / (fh * (skyRows >= 2 ? 0.6 : 1.4)), 0, 1);
          for (let ch = 0; ch < 3; ch += 1) {
            const v = (col[ch] as number) * (1 - t1) + (zenith[ch] as number) * t1;
            col[ch] = v * (1 - t2 * t2) + (zenith[ch] as number) * t2 * t2;
          }
        } else if (below > 0) {
          const t1 = clamp(below / (fh * 0.15), 0, 1);
          bandAt(fh - 1, tmp);
          for (let ch = 0; ch < 3; ch += 1) col[ch] = (col[ch] as number) * (1 - t1) + (tmp[ch] as number) * t1;
        }
      }
      const o = (py * PW + px) * 4;
      data[o] = clamp(col[0] as number, 0, 255);
      data[o + 1] = clamp(col[1] as number, 0, 255);
      data[o + 2] = clamp(col[2] as number, 0, 255);
      data[o + 3] = 255;
    }
  }
  // Horizon colour: the panorama's mean just above eye level.
  const horizon: [number, number, number] = [0, 0, 0];
  {
    const py0 = Math.round(((PANO_TOP - 0.06) / (PANO_TOP - bottom)) * PH);
    const py1 = Math.round((PANO_TOP / (PANO_TOP - bottom)) * PH);
    let k = 0;
    for (let py = Math.max(0, py0); py < Math.min(PH, py1); py += 1) {
      for (let px = 0; px < PW; px += 4) {
        const o = (py * PW + px) * 4;
        horizon[0] += data[o] as number;
        horizon[1] += data[o + 1] as number;
        horizon[2] += data[o + 2] as number;
        k += 1;
      }
    }
    for (let ch = 0; ch < 3; ch += 1) horizon[ch] = horizon[ch]! / Math.max(1, k);
  }
  return { width: PW, height: PH, data, zenith, horizon, bottom };
}

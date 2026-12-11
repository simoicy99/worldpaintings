/**
 * Everything painted in a studio world comes from the picture itself: the
 * plate (the picture), per-layer fills for what the picture hides (ground
 * under objects, sky behind them, a wall behind a figure), the far layer
 * carried round the circle as a panorama, blocked-in "soft" colours for the
 * backs of solids, a brush-grain map, a ground tile and a small palette.
 *
 * No fill ever takes its paint from the subject or its soft fringe (the
 * `halo`), from a solid in front of the layer, or from the rim pixels where
 * one layer blends into another: those are holes, filled from the same
 * layer's real paint around them (./inpaint).
 */
import * as THREE from 'three';
import { FAR, GROUND, MID, NEAR, rayOf, type Analysis } from './analyse';
import { count, dilate, inpaint } from './inpaint';
import { buildPanorama, PANO_TOP } from './panorama';
import { boxBlur, clamp, context, drawScaled, hash2, kuwahara, releaseCanvas, valueNoise } from './raster';

export interface Paint {
  plate: THREE.Texture;
  masks: THREE.DataTexture;
  groundFill: THREE.DataTexture;
  /** the ground fill blurred: the low-frequency colour the ground continues with outside the frame */
  groundLow: THREE.DataTexture;
  midFill: THREE.DataTexture;
  farFill: THREE.DataTexture;
  objSoft: THREE.DataTexture;
  /** the far layer round the whole circle (equirectangular; rows from PANO_TOP down to panoRange[1], at least PANO_BOTTOM below eye level) */
  pano: THREE.DataTexture;
  panoRange: [number, number];
  brush: THREE.DataTexture;
  tile: THREE.DataTexture;
  zenith: THREE.Color;
  haze: THREE.Color;
  groundTone: THREE.Color;
  /** a few colours of the picture's ground and solids (not its sky, not its subject) */
  palette: THREE.Color[];
  /** objSoft pixels at analysis size, sRGB bytes (for vertex colours) */
  softPixels: Uint8ClampedArray;
  seed: number;
  /** border band per side (left, top, right, bottom), fractions of the picture */
  inset: [number, number, number, number];
  /** metres one repeat of the ground tile spans, matched to the picture's own ground grain; null if unknown */
  tileMetres: number | null;
  dispose(): void;
}

export interface PaintOptions {
  anisotropy: number;
  /** subject and its soft fringe on the analysis grid; never a source for any fill */
  halo: Uint8Array;
  small: boolean;
}

function colourTexture(data: Uint8ClampedArray | Uint8Array, w: number, h: number, repeat = false, mipmaps = true): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), w, h, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.generateMipmaps = mipmaps;
  texture.wrapS = texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;
  return texture;
}

function srgb(r: number, g: number, b: number): THREE.Color {
  return new THREE.Color().setRGB(clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255, THREE.SRGBColorSpace);
}

/** A few representative colours by k-means on the given pixels. */
function paletteOf(rgba: Uint8ClampedArray, use: Uint8Array, k: number): [number, number, number][] {
  const samples: [number, number, number][] = [];
  const stride = Math.max(1, Math.floor(use.length / 4000));
  for (let i = 0; i < use.length; i += stride) if (use[i]) samples.push([rgba[i * 4] as number, rgba[i * 4 + 1] as number, rgba[i * 4 + 2] as number]);
  if (samples.length < 30) return [];
  const lum = (p: [number, number, number]): number => 0.3 * p[0] + 0.59 * p[1] + 0.11 * p[2];
  samples.sort((a, b) => lum(a) - lum(b));
  let centres = Array.from({ length: k }, (_, j) => [...(samples[Math.floor(((j + 0.5) / k) * samples.length)] as [number, number, number])] as [number, number, number]);
  for (let it = 0; it < 6; it += 1) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const p of samples) {
      let best = 0;
      let bestD = Infinity;
      centres.forEach((c, j) => {
        const dd = (c[0] - p[0]) ** 2 + (c[1] - p[1]) ** 2 + (c[2] - p[2]) ** 2;
        if (dd < bestD) {
          bestD = dd;
          best = j;
        }
      });
      const s = sums[best] as number[];
      s[0]! += p[0];
      s[1]! += p[1];
      s[2]! += p[2];
      s[3]! += 1;
    }
    centres = centres.map((c, j) => {
      const s = sums[j] as number[];
      return (s[3] as number) > 0 ? [(s[0] as number) / (s[3] as number), (s[1] as number) / (s[3] as number), (s[2] as number) / (s[3] as number)] : c;
    }) as [number, number, number][];
  }
  return centres;
}

export function makePaint(plateCanvas: HTMLCanvasElement, analysisRgba: Uint8ClampedArray, an: Analysis, options: PaintOptions): Paint {
  const { w, h, label } = an;
  const { anisotropy, halo } = options;
  const n = w * h;
  const fw = w * 2;
  const fh = h * 2;
  const fn = fw * fh;
  const fillCanvas = drawScaled(plateCanvas, plateCanvas.width, plateCanvas.height, fw, fh);
  const base = context(fillCanvas, true).getImageData(0, 0, fw, fh).data;
  releaseCanvas(fillCanvas);

  // Same seed for the same picture: from its own colours.
  let seed = 17;
  for (let i = 0; i < n; i += 97) seed = (Math.imul(seed, 31) + (analysisRgba[i * 4] as number) + 3 * (analysisRgba[i * 4 + 1] as number) + 7 * (analysisRgba[i * 4 + 2] as number)) | 0;
  seed = Math.abs(seed) % 100000;

  const horizonRow = clamp(an.horizon, 0, 1) * h;
  const at2 = (pick: (i: number, y: number) => boolean): Uint8Array => {
    const out = new Uint8Array(fn);
    for (let y = 0; y < fh; y += 1) {
      const row = (y >> 1) * w;
      for (let x = 0; x < fw; x += 1) {
        const i = row + (x >> 1);
        out[y * fw + x] = pick(i, y >> 1) ? 1 : 0;
      }
    }
    return out;
  };
  const halo2 = at2((i) => halo[i] === 1);
  // The outermost band of a picture is often a scan edge, unpainted canvas or a frame shadow: never a source,
  // and eased into the continuation on screen.
  const inset = detectBorder(analysisRgba, w, h);
  const rimL = Math.max(1, Math.ceil(inset[0] * w) + 1);
  const rimT = Math.max(1, Math.ceil(inset[1] * h) + 1);
  const rimR = Math.max(1, Math.ceil(inset[2] * w) + 1);
  const rimB = Math.max(1, Math.ceil(inset[3] * h) + 1);
  const border = (i: number): boolean => {
    const x = i % w;
    const y = (i - x) / w;
    return x < rimL || y < rimT || x >= w - rimR || y >= h - rimB;
  };
  /** Fill everything outside `real` (shrunk away from its border, which blends into the neighbouring layer). */
  const layer = (real: Uint8Array, grain = 0.75): Uint8ClampedArray => {
    const out = new Uint8ClampedArray(base);
    const notReal = new Uint8Array(fn);
    for (let i = 0; i < fn; i += 1) notReal[i] = real[i] ? 0 : 1;
    const hole = dilate(notReal, fw, fh, 2);
    for (let i = 0; i < fn; i += 1) if (halo2[i]) hole[i] = 1;
    if (count(hole) >= fn - 16 || !inpaint(out, hole, fw, fh, { grain, noSource: halo2 })) {
      // Too little of this layer to fill from: everything but the subject.
      const fallback = dilate(halo2, fw, fh, 1);
      if (count(fallback) < fn - 16) inpaint(out, fallback, fw, fh, { grain });
    }
    return out;
  };
  const enough = (mask: Uint8Array, fraction: number): boolean => count(mask) > mask.length * fraction;

  // ---- far layer: sky, distant land, back wall
  const farReal = at2((i) => label[i] === FAR && !halo[i] && !border(i));
  const farPixels = layer(farReal, 0.7);
  const sky2 = at2((i) => an.sky[i] === 1 && !halo[i]);
  {
    // (also on a row that is mostly far paint, such as a skyline a figure crosses)
    const farRow = new Float32Array(fh);
    for (let y = 0; y < fh; y += 1) {
      let k = 0;
      let all = 0;
      for (let x = 0; x < fw; x += 1) {
        if (halo2[y * fw + x]) continue;
        all += 1;
        k += farReal[y * fw + x] as number;
      }
      farRow[y] = all > 0 ? k / all : 0;
    }
    // Behind a figure that stands against the sky, the sky closes over it: where the nearest real far paint on
    // both sides along the row is sky, the gap takes their colours (a fill mixed from land below would leave a
    // pale or dark slab in the sky once the figure is walked past).
    for (let y = 0; y < fh; y += 1) {
      const row = y * fw;
      let x = 0;
      while (x < fw) {
        if (farReal[row + x]) {
          x += 1;
          continue;
        }
        let x1 = x;
        while (x1 < fw && !farReal[row + x1]) x1 += 1;
        const l = x - 1;
        const r = x1;
        if (l >= 0 && r < fw && ((sky2[row + l] && sky2[row + r]) || ((farRow[y] as number) >= 0.25 && x1 - x < fw * 0.3))) {
          // each side's colour from a few real pixels, so no single stroke streaks the row
          const side = (from: number, step: number, out: number[]): void => {
            let k = 0;
            out[0] = out[1] = out[2] = 0;
            for (let q = from; q >= 0 && q < fw && k < 4; q += step) {
              if (!farReal[row + q]) break;
              for (let ch = 0; ch < 3; ch += 1) out[ch]! += farPixels[(row + q) * 4 + ch] as number;
              k += 1;
            }
            for (let ch = 0; ch < 3; ch += 1) out[ch] = out[ch]! / Math.max(1, k);
          };
          const cl = [0, 0, 0];
          const cr = [0, 0, 0];
          side(l, -1, cl);
          side(r, 1, cr);
          // texture: the real paint just beside the gap, translated across it (left side first)
          const span = x1 - x;
          const fromLeft = x - span - 1 >= 0 && farReal[row + x - span - 1] && farReal[row + l];
          const texAt = (k: number, ch: number): number => {
            let q = fromLeft ? k - span - 1 : k + span + 1;
            q = Math.max(0, Math.min(fw - 1, q));
            if (!farReal[row + q]) return 0;
            let m = 0;
            let c = 0;
            for (let e = -4; e <= 4; e += 1) {
              const qq = q + e;
              if (qq < 0 || qq >= fw || !farReal[row + qq]) continue;
              m += farPixels[(row + qq) * 4 + ch] as number;
              c += 1;
            }
            return (farPixels[(row + q) * 4 + ch] as number) - m / Math.max(1, c);
          };
          for (let k = x; k < x1; k += 1) {
            const t = (k - l) / (r - l);
            const o = (row + k) * 4;
            let diff = 0;
            const want = [0, 0, 0];
            for (let ch = 0; ch < 3; ch += 1) {
              want[ch] = (cl[ch] as number) * (1 - t) + (cr[ch] as number) * t;
              diff += Math.abs((farPixels[o + ch] as number) - (want[ch] as number));
            }
            // only where the fill has plainly strayed from the sky around it (land mixed in from below)
            const m = clamp((diff - 25) / 35, 0, 1);
            if (m <= 0) continue;
            for (let ch = 0; ch < 3; ch += 1) {
              const keepGrain = texAt(k, ch) * 0.9;
              farPixels[o + ch] = clamp((farPixels[o + ch] as number) * (1 - m) + ((want[ch] as number) + keepGrain) * m, 0, 255);
            }
          }
        }
        x = x1;
      }
    }
  }

  // ---- ground: real ground, else what lies below the horizon and is not sky or subject
  // Measured ground, and out of doors the far land below the horizon (ground the plane does not reach).
  let groundReal = at2((i, y) => (label[i] === GROUND || (an.groundFit && an.kind === 'open' && label[i] === FAR && !an.sky[i] && y > horizonRow)) && !halo[i] && !border(i));
  if (!enough(groundReal, 0.01)) {
    const lower = at2((i, y) => y > horizonRow && !halo[i] && !border(i) && (label[i] !== FAR || y > horizonRow + h * 0.04));
    groundReal = enough(lower, 0.01) ? lower : at2((i, y) => !halo[i] && !border(i) && y > h * 0.5);
  }
  const groundPixels = layer(groundReal, 0.8);

  // ---- mid masses continued behind nearer ones
  const midReal = at2((i) => label[i] === MID && !halo[i] && !border(i));
  const hasMid = enough(midReal, 0.004);
  const midPixels = hasMid ? layer(midReal, 0.6) : new Uint8ClampedArray([128, 128, 128, 255]);

  // ---- colours for the sides and backs of solids: their own paint, blocked in; beyond a solid's outline,
  // the nearest solid's colour (so a back never picks up sky or wall).
  const solid = new Uint8Array(n);
  let solidCount = 0;
  for (let i = 0; i < n; i += 1) {
    if (label[i] === MID || label[i] === NEAR) {
      solid[i] = 1;
      solidCount += 1;
    }
  }
  const objBase = new Uint8ClampedArray(analysisRgba);
  if (solidCount > 0 && solidCount < n) {
    const notSolid = new Uint8Array(n);
    for (let i = 0; i < n; i += 1) notSolid[i] = solid[i] ? 0 : 1;
    inpaint(objBase, notSolid, w, h, { grain: 0 });
  }
  const radius = Math.max(2, Math.round(Math.min(w, h) / 48));
  const softPixels = kuwahara(objBase, w, h, radius);

  // Masks: R not far, G solid, B near. Nested, so one bilinear threshold per layer agrees everywhere.
  // A: where a layer behind shows its fill rather than the picture: the solids, the subject's soft fringe
  // and a pixel beyond every outline (the rim where the picture blends a solid into what is behind it).
  const solidOrFringe = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) solidOrFringe[i] = solid[i] ? 1 : 0;
  const ring = dilate(solidOrFringe, w, h, 1.5);
  {
    // round the subject a wider rim, inside its soft fringe: its anti-aliased outline (a pale dress edge against
    // sky) must not stay printed on the backdrop once the subject is walked round
    const wide = dilate(solidOrFringe, w, h, 3.5);
    for (let i = 0; i < n; i += 1) if (wide[i] && halo[i]) ring[i] = 1;
  }
  // R: on the floor, a pixel of backdrop (sky, wall, a distant painted view) projected from the painter's eye:
  // exact from there, but not ground, so it gives way to the ground as the visitor walks off that eye point.
  const maskData = new Uint8Array(n * 4);
  for (let i = 0; i < n; i += 1) {
    const l = label[i] as number;
    maskData[i * 4] = l === FAR && (an.sky[i] || !an.groundFit || an.kind !== 'open') ? 255 : 0;
    maskData[i * 4 + 1] = l === MID || l === NEAR ? 255 : 0;
    maskData[i * 4 + 2] = l === NEAR ? 255 : 0;
    maskData[i * 4 + 3] = solid[i] ? 255 : ring[i] ? 200 : 0;
  }
  const masks = new THREE.DataTexture(maskData, w, h, THREE.RGBAFormat);
  masks.magFilter = masks.minFilter = THREE.LinearFilter;
  masks.generateMipmaps = false;
  masks.needsUpdate = true;

  // Brush grain: the picture's own fine tonal structure, shuffled as small overlapping patches on a torus so it
  // carries the touch of the paint but no shape of the picture (an outline repeated over every surface would
  // read as a ghost of the figures), plus two smooth noises for variation.
  const B = 256;
  const brushCanvas = drawScaled(plateCanvas, plateCanvas.width, plateCanvas.height, B, B);
  const bp = context(brushCanvas, true).getImageData(0, 0, B, B).data;
  releaseCanvas(brushCanvas);
  const lum = new Float32Array(B * B);
  for (let i = 0; i < B * B; i += 1) lum[i] = 0.3 * (bp[i * 4] as number) + 0.59 * (bp[i * 4 + 1] as number) + 0.11 * (bp[i * 4 + 2] as number);
  const low = boxBlur(lum, B, B, 3, 2);
  const hp = new Float32Array(B * B);
  for (let i = 0; i < B * B; i += 1) hp[i] = (lum[i] as number) - (low[i] as number);
  const sorted = Float32Array.from(hp, Math.abs).sort();
  const cap = Math.max(4, (sorted[Math.floor(sorted.length * 0.9)] as number) * 1.2); // no hard contour survives
  const Q = 16;
  const cells = B / Q;
  const shuffled = new Float32Array(B * B);
  const weight = new Float32Array(B * B);
  const foot = Q * 2;
  for (let gy = 0; gy < cells; gy += 1) {
    for (let gx = 0; gx < cells; gx += 1) {
      const sx = Math.floor(hash2(gx, gy, seed + 71) * (B - foot));
      const sy = Math.floor(hash2(gx, gy, seed + 72) * (B - foot));
      const turn = hash2(gx, gy, seed + 73) < 0.5;
      for (let v = 0; v < foot; v += 1) {
        const wv = Math.sin((Math.PI * (v + 0.5)) / foot) ** 2;
        for (let u = 0; u < foot; u += 1) {
          const wt = wv * Math.sin((Math.PI * (u + 0.5)) / foot) ** 2;
          const tx = (gx * Q + u - Q / 2 + B) % B;
          const ty = (gy * Q + v - Q / 2 + B) % B;
          const src = turn ? (sy + u) * B + sx + v : (sy + v) * B + sx + u;
          shuffled[ty * B + tx]! += clamp(hp[src] as number, -cap, cap) * wt;
          weight[ty * B + tx]! += wt * wt;
        }
      }
    }
  }
  let energy = 0;
  for (let i = 0; i < B * B; i += 1) {
    shuffled[i] = (shuffled[i] as number) / Math.sqrt(Math.max(1e-6, weight[i] as number));
    energy += (shuffled[i] as number) ** 2;
  }
  const sigma = Math.max(2.5, Math.sqrt(energy / (B * B)));
  const brushData = new Uint8Array(B * B * 4);
  for (let y = 0; y < B; y += 1) {
    for (let x = 0; x < B; x += 1) {
      const i = y * B + x;
      brushData[i * 4] = clamp(128 + ((shuffled[i] as number) / sigma) * 42, 0, 255);
      brushData[i * 4 + 1] = (0.6 * valueNoise(x / 37, y / 37, 11) + 0.4 * valueNoise(x / 13, y / 13, 12)) * 255;
      brushData[i * 4 + 2] = (0.6 * valueNoise(x / 51, y / 51, 13) + 0.4 * valueNoise(x / 9, y / 9, 14)) * 255;
      brushData[i * 4 + 3] = 255;
    }
  }
  const brush = new THREE.DataTexture(brushData, B, B, THREE.RGBAFormat);
  brush.wrapS = brush.wrapT = THREE.RepeatWrapping;
  brush.magFilter = THREE.LinearFilter;
  brush.minFilter = THREE.LinearMipmapLinearFilter;
  brush.generateMipmaps = true;
  brush.needsUpdate = true;

  // Ground tile: a seamless, non-repeating quilt of small patches of real ground (never the subject, never an
  // extreme mark such as a hard shadow or a bright object lying on it), cross-faded on a torus, low
  // frequencies removed so it carries only the ground's grain around its mean colour.
  const Tn = options.small ? 512 : 1024;
  const tileData = new Uint8ClampedArray(Tn * Tn * 4);
  const mean = [0, 0, 0];
  let tileMetres: number | null = null;
  {
    const gl = new Float32Array(fn);
    const lums: number[] = [];
    for (let i = 0; i < fn; i += 1) {
      gl[i] = 0.3 * (groundPixels[i * 4] as number) + 0.59 * (groundPixels[i * 4 + 1] as number) + 0.11 * (groundPixels[i * 4 + 2] as number);
      if (groundReal[i] && i % 3 === 0) lums.push(gl[i] as number);
    }
    lums.sort((a, b) => a - b);
    const med = lums.length ? (lums[lums.length >> 1] as number) : 128;
    const spread = lums.length ? Math.max(8, (lums[Math.floor(lums.length * 0.84)] as number) - (lums[Math.floor(lums.length * 0.16)] as number)) : 60;
    const good = new Uint8Array(fn);
    for (let i = 0; i < fn; i += 1) good[i] = groundReal[i] && Math.abs((gl[i] as number) - med) < 1.0 * spread ? 1 : 0;
    const integral = new Float64Array((fw + 1) * (fh + 1));
    for (let y = 0; y < fh; y += 1) {
      let run = 0;
      for (let x = 0; x < fw; x += 1) {
        run += good[y * fw + x] as number;
        integral[(y + 1) * (fw + 1) + x + 1] = (integral[y * (fw + 1) + x + 1] as number) + run;
      }
    }
    const S = clamp(Math.round(Math.min(fw, fh) * 0.12), 8, 48);
    const fraction = (x: number, y: number): number =>
      ((integral[(y + S) * (fw + 1) + x + S] as number) - (integral[y * (fw + 1) + x + S] as number) - (integral[(y + S) * (fw + 1) + x] as number) + (integral[y * (fw + 1) + x] as number)) / (S * S);
    const patches: [number, number][] = [];
    for (const need of [0.92, 0.7, 0.4]) {
      for (let k = 0; k < 1500 && patches.length < 96; k += 1) {
        const x = Math.floor(hash2(k, 21, seed) * Math.max(1, fw - S));
        const y = Math.floor(hash2(k, 22, seed) * Math.max(1, fh - S));
        if (x + S <= fw && y + S <= fh && fraction(x, y) >= need) patches.push([x, y]);
      }
      if (patches.length >= 6) break;
    }
    if (patches.length > 4) {
      // Patches much busier than the typical one (a shadow edge, a hem, a stray stroke) would print as blotches.
      const busy = patches.map(([x0, y0]) => {
        let s1 = 0;
        let s2 = 0;
        let k = 0;
        for (let y = y0; y < y0 + S; y += 2) {
          for (let x = x0; x < x0 + S; x += 2) {
            const i = y * fw + x;
            if (!good[i]) continue;
            s1 += gl[i] as number;
            s2 += (gl[i] as number) ** 2;
            k += 1;
          }
        }
        return k > 0 ? Math.sqrt(Math.max(0, s2 / k - (s1 / k) ** 2)) : 0;
      });
      const typical = [...busy].sort((a, b) => a - b)[busy.length >> 1] as number;
      const calm = patches.filter((_, k) => (busy[k] as number) <= typical * 1.5 + 2);
      if (calm.length >= 3) patches.splice(0, patches.length, ...calm);
    }
    if (patches.length === 0) patches.push([Math.max(0, Math.floor((fw - S) / 2)), Math.max(0, fh - S)]);
    const G = 16;
    const cell = Tn / G;
    const foot = cell * 2;
    // Patches are read from the full-resolution picture (sharp grain); where a patch strays off good ground
    // the filled ground is used instead.
    const kx = plateCanvas.width / fw;
    const ky = plateCanvas.height / fh;
    const plateCtx = context(plateCanvas, true);
    const sharp = new Map<number, { data: Uint8ClampedArray; pw: number; ph: number }>();
    const read = (k: number): { data: Uint8ClampedArray; pw: number; ph: number } => {
      let got = sharp.get(k);
      if (!got) {
        const [sx, sy] = patches[k] as [number, number];
        const px0 = Math.floor(sx * kx);
        const py0 = Math.floor(sy * ky);
        const pw = Math.max(1, Math.min(plateCanvas.width - px0, Math.round(S * kx)));
        const ph = Math.max(1, Math.min(plateCanvas.height - py0, Math.round(S * ky)));
        got = { data: plateCtx.getImageData(px0, py0, pw, ph).data, pw, ph };
        sharp.set(k, got);
      }
      return got;
    };
    const acc = new Float32Array(Tn * Tn * 3);
    for (let gy = 0; gy < G; gy += 1) {
      for (let gx = 0; gx < G; gx += 1) {
        const pick = Math.floor(hash2(gx, gy + 31, seed) * patches.length);
        const [sx, sy] = patches[pick] as [number, number];
        const src = read(pick);
        const flip = hash2(gx, gy + 47, seed) < 0.5;
        for (let v = 0; v < foot; v += 1) {
          const wv = Math.sin((Math.PI * (v + 0.5)) / foot) ** 2;
          const ty = (gy * cell + v - cell / 2 + Tn) % Tn;
          const fy = (v + 0.5) / foot;
          const py = sy + Math.min(S - 1, Math.floor(fy * S));
          const qy = Math.min(src.ph - 1, Math.floor(fy * src.ph));
          for (let u = 0; u < foot; u += 1) {
            const wt = wv * Math.sin((Math.PI * (u + 0.5)) / foot) ** 2;
            const tx = (gx * cell + u - cell / 2 + Tn) % Tn;
            const fx = ((flip ? foot - 1 - u : u) + 0.5) / foot;
            const px = sx + Math.min(S - 1, Math.floor(fx * S));
            const t = (ty * Tn + tx) * 3;
            if (good[py * fw + px]) {
              const o = (qy * src.pw + Math.min(src.pw - 1, Math.floor(fx * src.pw))) * 4;
              acc[t]! += (src.data[o] as number) * wt;
              acc[t + 1]! += (src.data[o + 1] as number) * wt;
              acc[t + 2]! += (src.data[o + 2] as number) * wt;
            } else {
              const o = (py * fw + px) * 4;
              acc[t]! += (groundPixels[o] as number) * wt;
              acc[t + 1]! += (groundPixels[o + 1] as number) * wt;
              acc[t + 2]! += (groundPixels[o + 2] as number) * wt;
            }
          }
        }
      }
    }
    // Metric size: a patch's width on the ground at its own distance; the tile is G/2 patches across.
    const spans: number[] = [];
    const ray: [number, number, number] = [0, 0, 0];
    for (const [, sy] of patches) {
      const ry = rayOf(an.view, 0.5, (sy + S / 2) / fh, ray)[1];
      if (ry >= -1e-3) continue;
      const depth = an.view.eye / -ry;
      spans.push(((2 * an.view.tan * an.view.aspect * depth) / fw) * S * (G / 2));
    }
    if (spans.length > 0) {
      spans.sort((a, b) => a - b);
      tileMetres = clamp(spans[spans.length >> 1] as number, 2.6, 14);
    }
    const channel = new Float32Array(Tn * Tn);
    for (let c = 0; c < 3; c += 1) {
      let m = 0;
      for (let i = 0; i < Tn * Tn; i += 1) {
        channel[i] = acc[i * 3 + c] as number;
        m += channel[i] as number;
      }
      m /= Tn * Tn;
      mean[c] = m;
      // wrap-around low-pass (three tiles wide) so the tile stays seamless
      const wide = new Float32Array(Tn * 3 * Tn);
      for (let y = 0; y < Tn; y += 1) for (let x = 0; x < Tn * 3; x += 1) wide[y * Tn * 3 + x] = channel[y * Tn + (x % Tn)] as number;
      const lowpass = boxBlur(wide, Tn * 3, Tn, Math.round(Tn / 16), 2);
      for (let y = 0; y < Tn; y += 1) {
        for (let x = 0; x < Tn; x += 1) {
          const i = y * Tn + x;
          tileData[i * 4 + c] = m + ((channel[i] as number) - (lowpass[y * Tn * 3 + x + Tn] as number)) * 0.95;
        }
      }
    }
  }
  for (let i = 0; i < Tn * Tn; i += 1) tileData[i * 4 + 3] = 255;

  // Low-frequency ground colour at analysis size.
  const lowData = new Uint8ClampedArray(n * 4);
  {
    const lane = new Float32Array(n);
    for (let c = 0; c < 3; c += 1) {
      for (let y = 0; y < h; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const s = (y * 2 * fw + x * 2) * 4 + c;
          lane[y * w + x] = ((groundPixels[s] as number) + (groundPixels[s + 4] as number) + (groundPixels[s + fw * 4] as number) + (groundPixels[s + fw * 4 + 4] as number)) / 4;
        }
      }
      const blurred = boxBlur(lane, w, h, Math.max(3, Math.round(Math.min(w, h) / 6)), 3);
      for (let i = 0; i < n; i += 1) lowData[i * 4 + c] = blurred[i] as number;
    }
    for (let i = 0; i < n; i += 1) lowData[i * 4 + 3] = 255;
  }

  // The far layer round the circle.
  const pano = buildPanorama(farPixels, farReal, sky2, fw, fh, an.view, options.small ? { width: 1024, height: 256 } : { width: 2048, height: 512 }, seed, [Math.ceil(inset[0] * fw) + 1, Math.ceil(inset[2] * fw) + 1], an.kind === 'enclosed');

  // Palette: ground and solids that are not the subject or the sky.
  const paletteUse = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) paletteUse[i] = !halo[i] && (label[i] === GROUND || label[i] === MID || label[i] === NEAR) ? 1 : 0;
  let centres = paletteOf(analysisRgba, paletteUse, 4);
  if (centres.length === 0) {
    const g: [number, number, number] = [mean[0] as number, mean[1] as number, mean[2] as number];
    centres = [0.7, 0.85, 1, 1.15].map((f) => [g[0] * f, g[1] * f, g[2] * f] as [number, number, number]);
  }
  const palette = centres.map((c) => srgb(c[0], c[1], c[2]));

  const plate = new THREE.CanvasTexture(plateCanvas);
  plate.flipY = false;
  plate.colorSpace = THREE.SRGBColorSpace;
  plate.wrapS = plate.wrapT = THREE.ClampToEdgeWrapping;
  plate.magFilter = THREE.LinearFilter;
  plate.minFilter = THREE.LinearMipmapLinearFilter;
  plate.generateMipmaps = true;
  plate.anisotropy = anisotropy;
  plate.needsUpdate = true;

  const groundFill = colourTexture(groundPixels, fw, fh);
  groundFill.anisotropy = anisotropy;
  const groundLow = colourTexture(lowData, w, h, false, false);
  const farFill = colourTexture(farPixels, fw, fh);
  const midFill = hasMid ? colourTexture(midPixels, fw, fh) : colourTexture(midPixels, 1, 1);
  const objSoft = colourTexture(softPixels, w, h);
  // No mipmaps on the panorama: its seam behind the viewer would otherwise draw a line.
  const panoTexture = colourTexture(pano.data, pano.width, pano.height, false, false);
  panoTexture.wrapS = THREE.RepeatWrapping;
  const tile = colourTexture(tileData, Tn, Tn, true);
  tile.anisotropy = anisotropy;

  const zenith = srgb(...pano.zenith);
  const haze = srgb(...pano.horizon);
  const groundTone = srgb(mean[0] as number, mean[1] as number, mean[2] as number);

  const textures = [plate, masks, groundFill, groundLow, midFill, farFill, objSoft, panoTexture, brush, tile];
  return {
    plate,
    masks,
    groundFill,
    groundLow,
    midFill,
    farFill,
    objSoft,
    pano: panoTexture,
    panoRange: [PANO_TOP, pano.bottom],
    brush,
    tile,
    zenith,
    haze,
    groundTone,
    palette,
    softPixels,
    seed,
    inset,
    tileMetres,
    dispose() {
      for (const texture of textures) texture.dispose();
    },
  };
}

/**
 * Width of a border band on each side (left, top, right, bottom; fractions of the picture): lines at the edge
 * that differ consistently from the paint a little further in (a scan edge, unpainted canvas, a mount).
 */
export function detectBorder(rgba: Uint8ClampedArray, w: number, h: number): [number, number, number, number] {
  const stats = (side: number, k: number): [number, number, number, number] => {
    const len = side % 2 === 0 ? h : w;
    let r = 0;
    let g = 0;
    let b = 0;
    let ll = 0;
    let l2 = 0;
    for (let t = 0; t < len; t += 1) {
      const x = side === 0 ? k : side === 2 ? w - 1 - k : t;
      const y = side === 1 ? k : side === 3 ? h - 1 - k : t;
      const o = (y * w + x) * 4;
      const pr = rgba[o] as number;
      const pg = rgba[o + 1] as number;
      const pb = rgba[o + 2] as number;
      r += pr;
      g += pg;
      b += pb;
      const l = 0.3 * pr + 0.59 * pg + 0.11 * pb;
      ll += l;
      l2 += l * l;
    }
    const sd = Math.sqrt(Math.max(0, l2 / len - (ll / len) ** 2));
    return [r / len, g / len, b / len, sd];
  };
  const out: [number, number, number, number] = [0, 0, 0, 0];
  for (let side = 0; side < 4; side += 1) {
    const size = side % 2 === 0 ? w : h;
    const maxK = Math.max(1, Math.round(size * 0.06));
    const a = Math.round(size * 0.07);
    const z = Math.max(a + 1, Math.round(size * 0.1));
    const ref = [0, 0, 0, 0];
    const lines: [number, number, number, number][] = [];
    for (let k = a; k < z; k += 1) {
      const st = stats(side, k);
      lines.push(st);
      for (let c = 0; c < 4; c += 1) ref[c]! += (st[c] as number) / (z - a);
    }
    const away = (st: [number, number, number, number]): number => Math.abs(st[0] - (ref[0] as number)) + Math.abs(st[1] - (ref[1] as number)) + Math.abs(st[2] - (ref[2] as number));
    // how much the paint itself drifts from line to line, a little way in
    let baseline = 0;
    for (const st of lines) baseline += away(st) / lines.length;
    const limit = Math.max(20, 2.5 * baseline);
    let k = 0;
    while (k < maxK) {
      const st = stats(side, k);
      const diff = away(st);
      // a border runs the whole side unbroken (near uniform along its length); a sky strip that a figure or a
      // skyline crosses is picture, however much it differs from the lines inside it (only the outermost lines,
      // where a scan edge sits, are taken on difference alone)
      const even = (st[3] as number) < Math.max(10, 0.7 * (ref[3] as number)) || k < size * 0.015;
      if (even && (diff > limit || (st[3] < 0.45 * (ref[3] as number) && diff > limit * 0.5))) k += 1;
      else break;
    }
    out[side] = k / size;
  }
  return out;
}

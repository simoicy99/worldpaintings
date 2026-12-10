import * as THREE from 'three';
import { lerp, rng } from './geo';

/**
 * Small painted atlases drawn once at load: loose brush dabs for blooms, and lily pads with veins,
 * broken edges and reflection dashes. Colour and coverage are drawn on separate canvases and joined
 * as straight (not premultiplied) RGBA so cut-out edges keep their paint colour instead of a dark fringe.
 */

type Ctx = CanvasRenderingContext2D;

function pair(w: number, h: number): { colour: Ctx; mask: Ctx } | null {
  if (typeof document === 'undefined') return null;
  const make = (): Ctx | null => {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c.getContext('2d', { willReadFrequently: true });
  };
  const colour = make();
  const mask = make();
  if (!colour || !mask) return null;
  mask.fillStyle = '#000';
  mask.fillRect(0, 0, w, h);
  mask.fillStyle = '#fff';
  mask.strokeStyle = '#fff';
  return { colour, mask };
}

function join(p: { colour: Ctx; mask: Ctx } | null, w: number, h: number): THREE.DataTexture {
  let data: Uint8Array;
  let tw = w, th = h;
  if (p) {
    const c = p.colour.getImageData(0, 0, w, h).data;
    const m = p.mask.getImageData(0, 0, w, h).data;
    data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i += 1) {
      data[i * 4] = c[i * 4];
      data[i * 4 + 1] = c[i * 4 + 1];
      data[i * 4 + 2] = c[i * 4 + 2];
      data[i * 4 + 3] = m[i * 4];
    }
  } else {
    data = new Uint8Array([255, 255, 255, 255]);
    tw = th = 1;
  }
  const t = new THREE.DataTexture(data, tw, th, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

const rgba = (c: number[], a: number): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
function ellipse(g: Ctx, x: number, y: number, rx: number, ry: number, rot: number): void {
  g.beginPath();
  g.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, Math.PI * 2);
  g.fill();
}

/** 2 x 2 cells: two rounded bloom blots, two longer flag strokes. White paint with tonal streaks; tint per instance. */
export const DAB_CELLS = 2;
export function dabAtlas(): THREE.DataTexture {
  const N = 64, W = N * DAB_CELLS;
  const p = pair(W, W);
  if (p) {
    const r = rng(411);
    const { colour: g, mask: k } = p;
    g.fillStyle = 'rgb(240,238,236)';
    g.fillRect(0, 0, W, W);
    for (let i = 0; i < 260; i += 1) {
      const v = lerp(176, 255, r());
      g.fillStyle = rgba([v, v * lerp(0.9, 1, r()), v * lerp(0.88, 1, r())], lerp(0.35, 0.8, r()));
      ellipse(g, r() * W, r() * W, lerp(3, 9, r()), lerp(1.2, 3.2, r()), r() * 3.14);
    }
    for (let j = 0; j < DAB_CELLS; j += 1) {
      for (let i = 0; i < DAB_CELLS; i += 1) {
        const cx = i * N + N / 2, cy = j * N + N / 2;
        if (j === 0) {
          // a rose or lily seen as a few overlapping touches
          const n = 5 + Math.floor(r() * 3);
          for (let q = 0; q < n; q += 1) {
            const a = r() * 6.283, d = lerp(0, 11, r());
            ellipse(k, cx + Math.cos(a) * d, cy + Math.sin(a) * d, lerp(8, 13, r()), lerp(5, 9, r()), r() * 3.14);
          }
        } else {
          // two or three leaning strokes
          const lean = (r() - 0.5) * 1.2;
          const n = 2 + Math.floor(r() * 2);
          for (let q = 0; q < n; q += 1) {
            ellipse(k, cx + (q - (n - 1) / 2) * lerp(7, 11, r()), cy + (r() - 0.5) * 12, lerp(4, 6.5, r()), lerp(13, 21, r()), lean + (r() - 0.5) * 0.7);
          }
        }
      }
    }
  }
  return join(p, W, W);
}

/** 4 x 2 cells: six pads (the last two are overlapping pairs), then two cells of broken reflection dashes. */
export const PAD_COLS = 4;
export const PAD_ROWS = 2;
export const PAD_KINDS = 6;
/** Share of the half cell the pad outline reaches; quads are grown by its inverse so pads keep their size. */
export const PAD_FILL = 0.8;
export function padAtlas(): THREE.DataTexture {
  const N = 128, W = N * PAD_COLS, H = N * PAD_ROWS;
  const p = pair(W, H);
  if (p) {
    const r = rng(1899);
    const { colour: g, mask: k } = p;
    const TONES = [[196, 226, 208], [224, 214, 236], [238, 234, 196], [246, 222, 224], [176, 208, 186], [252, 252, 246], [208, 232, 222]];
    g.fillStyle = 'rgb(233,239,229)';
    g.fillRect(0, 0, W, H);
    const pad = (cx: number, cy: number, R: number): void => {
      // outline: wobbling rim with the leaf's notch
      const ph = [r() * 6.283, r() * 6.283, r() * 6.283];
      const notch = r() * 6.283, nw = lerp(0.16, 0.42, r());
      const squash = lerp(0.82, 1, r()), sa = r() * 3.14;
      const rim = (a: number): number => {
        const wob = 0.5 + 0.2 * Math.sin(a * 2 + ph[0]) + 0.17 * Math.sin(a * 3 + ph[1]) + 0.13 * Math.sin(a * 5 + ph[2]);
        let d = Math.abs(a - notch) % 6.283;
        if (d > 3.1416) d = 6.283 - d;
        const cut = d < nw ? lerp(0.12, 1, Math.pow(d / nw, 0.6)) : 1;
        const sq = lerp(squash, 1, Math.abs(Math.cos(a - sa)));
        return R * (0.8 + 0.2 * wob) * cut * sq;
      };
      k.beginPath();
      for (let i = 0; i <= 56; i += 1) {
        const a = (i / 56) * 6.283, d = rim(a);
        if (i === 0) k.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
        else k.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      }
      k.fill();
      // curved touches following the leaf round
      for (let i = 0; i < 34; i += 1) {
        const a = r() * 6.283, d = R * Math.sqrt(r());
        g.fillStyle = rgba(TONES[Math.floor(r() * TONES.length)], lerp(0.4, 0.85, r()));
        ellipse(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, lerp(2, 4.5, r()), lerp(7, 15, r()), a + (r() - 0.5) * 0.7);
      }
      // veins fanning from the stalk, drawn dry so they break
      const vx = cx + Math.cos(notch) * R * 0.12, vy = cy + Math.sin(notch) * R * 0.12;
      const veins = 8 + Math.floor(r() * 5);
      for (let i = 0; i < veins; i += 1) {
        const a = notch + nw + ((i + r() * 0.6) / veins) * (6.283 - 2 * nw);
        g.strokeStyle = rgba(r() < 0.3 ? [168, 150, 160] : [150, 184, 160], lerp(0.3, 0.6, r()));
        g.lineWidth = lerp(0.9, 1.8, r());
        g.setLineDash([lerp(5, 14, r()), lerp(2, 6, r())]);
        g.beginPath();
        g.moveTo(vx, vy);
        const d = rim(a) * lerp(0.78, 0.96, r());
        g.quadraticCurveTo(cx + Math.cos(a + 0.12) * d * 0.5, cy + Math.sin(a + 0.12) * d * 0.5, cx + Math.cos(a) * d, cy + Math.sin(a) * d);
        g.stroke();
      }
      g.setLineDash([]);
      // one edge catches the light, the other turns towards the water: madder and olive
      const lit = r() * 6.283;
      for (let i = 0; i < 44; i += 1) {
        const a = (i / 44) * 6.283;
        const f = Math.cos(a - lit);
        if (Math.abs(f) < 0.25 || r() < 0.25) continue;
        const d = rim(a) * lerp(0.86, 0.97, r());
        g.fillStyle = f > 0 ? rgba([255, 254, 244], 0.7) : rgba(r() < 0.4 ? [170, 112, 122] : [128, 150, 122], lerp(0.45, 0.7, r()));
        ellipse(g, cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.2, lerp(4, 7, r()), a);
      }
      g.fillStyle = rgba([252, 250, 232], 0.6);
      ellipse(g, vx, vy, 3.5, 2.5, r() * 3);
    };
    const R = (N / 2) * PAD_FILL;
    for (let i = 0; i < PAD_KINDS; i += 1) {
      const cx = (i % PAD_COLS) * N + N / 2, cy = Math.floor(i / PAD_COLS) * N + N / 2;
      if (i < 4) pad(cx, cy, R);
      else {
        // a larger leaf with a smaller one riding its edge
        const a = r() * 6.283;
        pad(cx - Math.cos(a) * R * 0.3, cy - Math.sin(a) * R * 0.3, R * 0.68);
        pad(cx + Math.cos(a) * R * 0.52, cy + Math.sin(a) * R * 0.52, R * 0.46);
      }
    }
    // reflection dashes: broken upright strokes
    for (let i = PAD_KINDS; i < PAD_COLS * PAD_ROWS; i += 1) {
      const x0 = (i % PAD_COLS) * N, y0 = Math.floor(i / PAD_COLS) * N;
      const n = 5 + Math.floor(r() * 3);
      for (let q = 0; q < n; q += 1) {
        const x = x0 + lerp(18, N - 18, (q + r()) / n);
        let y = y0 + lerp(8, 40, r());
        const end = y0 + N - lerp(8, 40, r());
        while (y < end) {
          const len = lerp(8, 26, r());
          ellipse(k, x + (r() - 0.5) * 5, y + len / 2, lerp(1.6, 3.4, r()), len / 2, (r() - 0.5) * 0.16);
          y += len + lerp(5, 18, r());
        }
      }
    }
  }
  return join(p, W, H);
}

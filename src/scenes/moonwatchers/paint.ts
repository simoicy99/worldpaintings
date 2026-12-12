import * as THREE from 'three';
import { sequence } from './wood';

/**
 * Small painted textures, drawn dab by dab: fir crowns, spruce boughs, oak
 * leaf sprays and a brush grain lifted from the canvas itself. All foliage is
 * pale and near neutral; the geometry's own colour tints it.
 */

type Ctx = CanvasRenderingContext2D;

function canvas(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return [cv, cv.getContext('2d', { willReadFrequently: true })!];
}

/** one brush dab: a short soft-edged ellipse of its own tone */
function dab(g: Ctx, x: number, y: number, rx: number, ry: number, angle: number, tone: number, alpha = 1): void {
  const v = Math.round(Math.max(0, Math.min(1, tone)) * 255);
  g.fillStyle = `rgba(${v},${v},${Math.round(v * 0.97)},${alpha})`;
  g.beginPath();
  g.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
  g.fill();
}

/** a drooping, tapering spray of dabs from (x0, y0) toward (x1, y1) */
function spray(g: Ctx, rand: () => number, x0: number, y0: number, x1: number, y1: number, thick: number, tone: number): void {
  const n = Math.max(4, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (thick * 0.55)));
  const sag = (rand() * 0.6 + 0.2) * thick * 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t + Math.sin(Math.PI * t) * sag - t * t * t * thick * 0.9;
    const s = thick * (1 - 0.65 * t);
    for (let k = 0; k < 3; k++) {
      const hang = rand();
      dab(
        g,
        x + (rand() - 0.5) * s * 1.6,
        y + hang * s * 1.5 - s * 0.4,
        s * (0.22 + rand() * 0.25),
        s * (0.55 + rand() * 0.55),
        (rand() - 0.5) * 0.9 - 0.25 * Math.sign(x1 - x0),
        tone * (1.1 - 0.3 * hang) * (0.92 + 0.16 * rand()),
        0.9,
      );
    }
  }
}

function texture(cv: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Soft leaf edges by sample coverage. The drawing buffer's own alpha is left at
 * one: a part-covered sample would otherwise let the page shine through as a
 * pale rim round every needle.
 */
export function softEdged<M extends THREE.Material>(m: M): M {
  m.alphaTest = 0.4;
  m.alphaToCoverage = true;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.ZeroFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  return m;
}

/** A whole fir seen from the side: irregular drooping boughs, gaps of sky, no two alike. */
export function firTexture(seed: number): THREE.CanvasTexture {
  const W = 192;
  const H = 448;
  const [cv, g] = canvas(W, H);
  const rand = sequence(9000 + seed * 71);
  const lean = (rand() - 0.5) * 14;
  const x = (y: number) => W / 2 + lean * (1 - y / H) + Math.sin(y * 0.035 + seed) * 3;
  g.strokeStyle = 'rgb(105,100,96)';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x(H), H);
  for (let y = H; y > 20; y -= 20) g.lineTo(x(y), y);
  g.stroke();
  for (let y = 26; y < H * 0.9; y += 7 + rand() * 9) {
    const f = y / H;
    const reach = (7 + 80 * Math.pow(f, 0.85)) * (0.75 + 0.3 * rand());
    for (const side of [-1, 1]) {
      if (rand() < 0.08) continue;
      const r = reach * (rand() < 0.15 ? 0.45 : 0.65 + 0.45 * rand());
      const y0 = y + (rand() - 0.5) * 7;
      spray(g, rand, x(y0), y0, x(y0) + side * r, y0 + r * (0.18 + 0.3 * rand()), 8 + 11 * f, 0.62 + 0.18 * rand());
    }
    // boughs that point at the viewer: the heart of the crown
    for (let k = 0; k < 4; k++) dab(g, x(y) + (rand() - 0.5) * reach * 0.8, y + 4 + rand() * 9, 2 + rand() * 4, 5 + rand() * 6, (rand() - 0.5) * 0.8, 0.45 + 0.35 * rand(), 0.9);
  }
  for (let y = 8; y < 34; y += 4) dab(g, x(y) + (rand() - 0.5) * 3, y, 1.4 + y * 0.07, 6, 0, 0.7);
  return texture(cv);
}

/**
 * Atlas of one spruce bough. Upper half: the fan seen from above (twig down
 * the middle, side sprigs). Lower half: the weeping needles that hang below it.
 */
export function frondTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 384;
  const [cv, g] = canvas(W, H);
  const rand = sequence(5151);
  const mid = H / 4;
  for (let x = 6; x < W - 20; x += 9 + rand() * 7) {
    const t = x / W;
    for (const side of [-1, 1]) {
      const r = (H / 4 - 12) * Math.sin(Math.PI * Math.min(0.95, 0.12 + t * 0.85)) * (0.55 + 0.45 * rand());
      spray(g, rand, x, mid, x + 26 + rand() * 40, mid + side * r, 9 + rand() * 5, 0.66 + 0.28 * rand());
    }
  }
  spray(g, rand, 0, mid, W - 4, mid, 12, 0.6);
  // hanging tassels, longest at mid length
  for (let x = 4; x < W - 6; x += 5 + rand() * 7) {
    const t = x / W;
    const len = (H / 2 - 14) * (0.3 + 0.7 * rand()) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.95)));
    const drift = (rand() - 0.3) * 26;
    const tone = 0.62 + 0.33 * rand();
    const n = Math.ceil(len / 7);
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      dab(g, x + drift * f * f + (rand() - 0.5) * 5, H / 2 + 3 + len * f, 4.2 * (1 - 0.7 * f) + 0.8, 8 - 3 * f, -drift * 0.012 * f, tone * (1.05 - 0.3 * rand()), 0.95);
    }
  }
  g.fillStyle = 'rgb(130,124,118)';
  g.fillRect(0, H / 2, W - 30, 6);
  return texture(cv);
}

/** A sprig of small oak leaves, painted as touches of the brush round bent stalks. */
export function leafTexture(): THREE.CanvasTexture {
  const S = 160;
  const [cv, g] = canvas(S, S);
  const rand = sequence(2718);
  g.strokeStyle = 'rgb(120,104,86)';
  for (let s = 0; s < 13; s++) {
    const a = rand() * Math.PI * 2;
    const r = 8 + rand() * 60;
    const ex = S / 2 + Math.cos(a) * r;
    const ey = S / 2 + Math.sin(a) * r * 0.75;
    if (s % 3 === 0) {
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(S / 2 + (rand() - 0.5) * 24, S / 2 + (rand() - 0.5) * 24);
      g.lineTo(ex, ey);
      g.stroke();
    }
    // each leaf three short lobes about a midrib, never a round spot
    for (let k = 0; k < 6; k++) {
      const x = ex + (rand() - 0.5) * 28;
      const y = ey + (rand() - 0.5) * 22;
      const turn = rand() * Math.PI;
      const tone = 0.55 + 0.45 * rand();
      for (let lobe = -1; lobe <= 1; lobe++) {
        dab(g, x + Math.cos(turn) * lobe * 3.6, y + Math.sin(turn) * lobe * 3.6, 3.4 - Math.abs(lobe), 1.8 - 0.4 * Math.abs(lobe), turn + lobe * 0.9, tone);
      }
    }
  }
  return texture(cv);
}

/**
 * Brush grain of the canvas's own foreground: luminance of the mossy bank with
 * its broad light taken out, centred on mid grey. Mirrored, it has no seam.
 */
export function brushTexture(image: CanvasImageSource, width: number, height: number): THREE.DataTexture {
  const S = 512;
  const [, g] = canvas(S, S);
  // the left bank only: clear of the stump and of the canvas's pale edges
  g.drawImage(image, 0.02 * width, 0.79 * height, 0.14 * width, 0.17 * height, 0, 0, S, S);
  const sharp = g.getImageData(0, 0, S, S).data;
  const [, b] = canvas(S, S);
  b.filter = 'blur(14px)';
  // a margin round the window, so the blur never fades at the texture's edges
  b.drawImage(g.canvas, -64, -64, S + 128, S + 128);
  const soft = b.getImageData(0, 0, S, S).data;
  const lum = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  const data = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S * 4; i += 4) {
    const v = 128 + 128 * ((lum(sharp, i) - lum(soft, i)) / (lum(soft, i) + 12));
    data[i] = data[i + 1] = data[i + 2] = Math.max(0, Math.min(255, v));
    data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * The stage for named people in a registered NGA study. Two things are settled here, before the view and the
 * terrain are built: the horizon, so that every figure's feet sit on the floor below it with a walkable gap, and a
 * repainted copy of the plate for the terrain, in which the ground behind each figure (and any parasol) is refilled
 * from the paint beside it. The source plate is never changed; the people are drawn from it separately.
 */
import * as THREE from 'three';
import type { StudyPerson } from './study-cast';
import { boxBlur, clamp, context, makeCanvas } from './raster';

const HORIZON_MIN = 0.2;
const HORIZON_MAX = 0.82;
/** Lowest feet sit at least this far (in tan units of the half field) below the horizon: keeps every floor point within 16 m. */
const FEET_GAP = 0.125;
/** Pixels the masked area grows beyond each figure, so the refilled ground covers the whole outline. */
const MARGIN = 4;
/** Radius of the box blur that feathers the refilled area. */
const BLUR = 2;
/** The donor pixel lies between 1 and this many pixels beyond the edge of the mask. */
const JUMP = 10;
/** Sideways jitter of the donor pixel, so the refilled grain varies rather than streaking. */
const SPREAD = 4;
/** Longest walk to the edge of the mask, in pixels. */
const MAX_WALK = 600;

export interface StageHorizon {
  horizon: number;
  note: string;
}

/**
 * The horizon (image row, 0 top) for a study with named people: one figure height above the feet of the largest
 * figure, never below the lowest feet by less than FEET_GAP / tan, kept within the usable band.
 */
export function stageHorizon(cast: readonly StudyPerson[], tan: number, horizon: number): StageHorizon {
  const area = (p: StudyPerson): number => (p.box[2] - p.box[0]) * (p.box[3] - p.box[1]);
  const primary = cast.reduce((a, b) => (area(b) > area(a) ? b : a));
  const figure = primary.box[3] - primary.box[1];
  const lowest = Math.min(...cast.map((p) => p.box[3]));
  const wanted = clamp(primary.box[3] - figure, HORIZON_MIN, HORIZON_MAX);
  const fitted = clamp(Math.min(wanted, lowest - FEET_GAP / tan), HORIZON_MIN, HORIZON_MAX);
  const note = fitted === horizon
    ? `horizon kept at ${fitted.toFixed(3)} for the named people`
    : `horizon moved to ${fitted.toFixed(3)} so the named people stand on the floor`;
  return { horizon: fitted, note };
}

/** Cheap deterministic noise in [0, 1) for a pixel and a salt. */
function unit(x: number, y: number, salt: number): number {
  const s = Math.sin(x * 12.9898 + y * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A copy of the plate with the ground behind each named person (and parasol) refilled. Every masked pixel copies a
 * real pixel from the paint beside the figure, reached by walking to the mask's edge from the left, right or above and
 * stepping a little further out, so hue and grain are the picture's own. The refill is feathered at the mask edge.
 */
export function repairPlate(canvas: HTMLCanvasElement, cast: readonly StudyPerson[], plate: THREE.Texture): THREE.Texture {
  const w = canvas.width;
  const h = canvas.height;
  const source = context(canvas, true).getImageData(0, 0, w, h).data;
  const fill = new Uint8ClampedArray(source);
  const hard = new Uint8Array(w * h);

  for (const p of cast) {
    const x0 = Math.max(0, Math.floor(p.box[0] * w) - MARGIN);
    const x1 = Math.min(w - 1, Math.ceil(p.box[2] * w) + MARGIN);
    const y0 = Math.max(0, Math.floor(p.box[1] * h) - MARGIN);
    const y1 = Math.min(h - 1, Math.ceil(p.box[3] * h) + MARGIN);
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) hard[y * w + x] = 1;
    if (p.parasol) {
      const [cu, cv, ru] = p.parasol;
      const cx = cu * w;
      const cy = cv * h;
      const r = ru * w + MARGIN;
      for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y += 1) {
        for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x += 1) {
          if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) hard[y * w + x] = 1;
        }
      }
    }
  }

  const soft = boxBlur(Float32Array.from(hard), w, h, BLUR, 1);
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      if (!hard[i]) continue;
      // Walk to the mask's edge: left, right or up, chosen per pixel.
      const pick = Math.min(2, Math.floor(unit(x, y, 1) * 3));
      const dx = pick === 0 ? -1 : pick === 1 ? 1 : 0;
      const dy = pick === 2 ? -1 : 0;
      let k = 1;
      while (inside(x + dx * k, y + dy * k) && hard[(y + dy * k) * w + x + dx * k] && k < MAX_WALK) k += 1;
      const bx = x + dx * k;
      const by = y + dy * k;
      if (!inside(bx, by) || hard[by * w + bx]) continue;
      // Step outward from the edge, a little sideways, and take the real pixel there.
      const jump = 1 + Math.floor(unit(x, y, 2) * JUMP);
      const along = Math.round((unit(x, y, 3) * 2 - 1) * SPREAD);
      const sx = clamp(bx + dx * jump + (dy === 0 ? 0 : along), 0, w - 1);
      const sy = clamp(by + dy * jump + (dx === 0 ? 0 : along), 0, h - 1);
      const s = hard[sy * w + sx] ? by * w + bx : sy * w + sx;
      const d = i * 4;
      const o = s * 4;
      // Feathered: the refill fades in across the soft edge of the mask.
      const a = soft[i] as number;
      for (let c = 0; c < 3; c += 1) {
        const original = source[d + c] as number;
        fill[d + c] = original + ((source[o + c] as number) - original) * a;
      }
    }
  }

  const out = makeCanvas(w, h);
  context(out).putImageData(new ImageData(fill, w, h), 0, 0);
  // Same orientation and sampling as the plate, so its uv space (row 0 at the top) matches the mask above.
  const texture = new THREE.CanvasTexture(out);
  texture.flipY = plate.flipY;
  texture.colorSpace = plate.colorSpace;
  texture.wrapS = plate.wrapS;
  texture.wrapT = plate.wrapT;
  texture.magFilter = plate.magFilter;
  texture.minFilter = plate.minFilter;
  texture.generateMipmaps = plate.generateMipmaps;
  texture.anisotropy = plate.anisotropy;
  texture.name = 'study-terrain-plate';
  return texture;
}

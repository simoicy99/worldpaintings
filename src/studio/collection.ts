/**
 * NGA studies: a registered National Gallery of Art picture walked as a 3D study
 * whose depth was computed ahead of time (tools/bake_collection_depth.py) and
 * shipped beside it as art/<id>/depth.bin. Nothing is estimated on the page and
 * no other picture is substituted: a missing or malformed cache is an error.
 *
 * depth.bin, little-endian: uint16 width, height, sw, sh (saliency may be 0×0);
 * then uint8 depth[width*height], row-major, larger = nearer; then, when
 * sw and sh are non-zero, uint8 saliency[sw*sh] in the same convention.
 */
import { artPath, isStudy, worldEntry, type WorldId } from '../catalog';
import type { WorldFactory } from '../world';
import type { DepthMap } from './depth';
import { createImageWorld } from './image-world';
import { chooseInputSize } from './inference/tensor';

/** Longest side of any cached map, in cells: the analysis grid is far smaller. */
const MAX_SIDE = 640;
/** Depth Anything V2 input is snapped to multiples of its 14px patch. */
const DEPTH_PATCH = 14;
const HEADER_BYTES = 8;
/** Mirrors the useful-depth floor in image-world (0.05 of the range) in 8-bit steps. */
const MIN_SPREAD = 13;

/**
 * Curated horizons (image rows, 0 top, 1 bottom) for outdoor studies whose fitted ground misleads. Applied to
 * registered NGA studies only, by exact catalogue title; a user upload never receives one.
 */
const CURATED_HORIZON: Readonly<Record<string, number>> = {
  'Amsterdam Street Scene': 0.795,
  'The Forest of Coubron': 0.58,
  'Green River Cliffs, Wyoming': 0.49,
  'El Rio de Luz (The River of Light)': 0.53,
  'Beach near Etretat': 0.44,
  'Wivenhoe Park, Essex': 0.49,
  'The Church of San Trovaso, Venice': 0.68,
  'The Scuola di San Marco, Venice': 0.68,
  'Mountain Landscape at Sunset': 0.53,
  'The Bend in the Road': 0.53,
};

/** Factory for one registered NGA study. Throws at once for an id that is not registered. */
export function studyFactory(id: string): WorldFactory {
  if (!isStudy(id)) throw new Error(`"${id}" is not a registered NGA study.`);
  const entry = worldEntry(id as WorldId);
  return async (scene) => {
    const [image, bytes] = await Promise.all([loadPicture(artPath(id as WorldId, 'original.jpg')), fetchDepth(depthUrl(id))]);
    if (image.naturalWidth !== entry.size[0] || image.naturalHeight !== entry.size[1]) {
      throw new Error(`${id}: original.jpg is ${image.naturalWidth}×${image.naturalHeight}; the catalogue says ${entry.size[0]}×${entry.size[1]}.`);
    }
    const horizon = Object.prototype.hasOwnProperty.call(CURATED_HORIZON, entry.title) ? CURATED_HORIZON[entry.title] : undefined;
    return createImageWorld(scene, image, { title: entry.title, studyId: id, studyGroup: entry.keywords[1], horizon, precomputed: decodeDepth(bytes, entry.size) });
  };
}

function depthUrl(id: string): string {
  return `${import.meta.env.BASE_URL}art/${id}/depth.bin`;
}

function loadPicture(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`The picture ${url} is missing or unreadable.`));
    image.src = url;
  });
}

async function fetchDepth(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The precomputed depth ${url} is missing (HTTP ${response.status}).`);
  return response.arrayBuffer();
}

/** Reads and validates depth.bin against the catalogue proportions; both maps come back normalised to 0..1. */
export function decodeDepth(bytes: ArrayBuffer, size: readonly [number, number]): DepthMap {
  if (bytes.byteLength < HEADER_BYTES) throw new Error('depth.bin is shorter than its header.');
  const header = new DataView(bytes);
  const width = header.getUint16(0, true);
  const height = header.getUint16(2, true);
  const sw = header.getUint16(4, true);
  const sh = header.getUint16(6, true);
  const hasSaliency = sw !== 0 || sh !== 0;
  if (width < 2 || height < 2 || Math.max(width, height) > MAX_SIDE) throw new Error(`depth.bin has an unusable size ${width}×${height}.`);
  if (hasSaliency && (sw < 2 || sh < 2 || Math.max(sw, sh) > MAX_SIDE)) throw new Error(`depth.bin has an unusable saliency size ${sw}×${sh}.`);
  const depthCells = width * height;
  const saliencyCells = hasSaliency ? sw * sh : 0;
  const expected = HEADER_BYTES + depthCells + saliencyCells;
  if (bytes.byteLength !== expected) throw new Error(`depth.bin is ${bytes.byteLength} bytes; its header implies ${expected}.`);
  const input: { width: number; height: number } = chooseInputSize(size[0], size[1], Math.max(width, height), DEPTH_PATCH);
  if (width !== input.width || height !== input.height) {
    throw new Error(`depth.bin is ${width}×${height}, not the ${input.width}×${input.height} input the picture's ${size[0]}×${size[1]} proportions snap to.`);
  }

  const raw = new Uint8Array(bytes, HEADER_BYTES, depthCells + saliencyCells);
  const depth = raw.subarray(0, depthCells);
  let lo = 255;
  let hi = 0;
  for (const v of depth) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi - lo < MIN_SPREAD) throw new Error('depth.bin holds no useful depth (the picture is nearly flat).');

  return {
    width,
    height,
    values: unit(depth),
    ...(hasSaliency ? { saliency: { width: sw, height: sh, values: unit(raw.subarray(depthCells)) } } : {}),
  };
}

function unit(cells: Uint8Array): Float32Array {
  const out = new Float32Array(cells.length);
  for (let i = 0; i < cells.length; i += 1) out[i] = (cells[i] as number) / 255;
  return out;
}

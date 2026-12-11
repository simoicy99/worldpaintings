/**
 * Pictures into studio worlds: reading and checking an image (a chosen file
 * or an open-collection image), preparing a size-capped copy for the world,
 * and telling apart a studio result from a work already in the collection.
 *
 * Everything happens in this browser. No three.js here; the world itself is
 * built by ./image-world, loaded only when a studio world opens.
 */
import { fold, type WorldEntry } from '../catalog';
import { newStudioId, type StudioSource, type StudioWorldRecord } from './storage';

/** Largest file or download accepted. Phone photos are 2–15 MB; this leaves room for large PNGs. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/**
 * Largest picture decoded, in pixels, as declared by its header (and checked
 * again after decoding). A decode needs 4 bytes per pixel at once: 120 MP is
 * 480 MB, so phones (coarse pointers) stop at 64 MP, which still takes every
 * 48–50 MP phone camera photo.
 */
export const MAX_SOURCE_PIXELS = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 64e6 : 120e6;
/** Long edge of the prepared picture: the world's texture and the stored copy. */
export const MAX_TEXTURE_EDGE = 2048;
export const THUMB_EDGE = 480;
export const MIN_EDGE = 32;
/** Longest side over shortest side. */
export const MAX_ASPECT = 8;
/** How much of the head of a file is read to recognise it and find its size. */
const HEAD_BYTES = 512 * 1024;
/** Behind transparent pixels: the gallery paper, not black. */
const PAPER = '#f3ede1';

export type IntakeCode =
  | 'empty'
  | 'too-large'
  | 'not-image'
  | 'unsupported'
  | 'too-many-pixels'
  | 'too-small'
  | 'too-narrow'
  | 'decode'
  | 'network'
  | 'blocked';

/** A problem with the picture, with a sentence fit to show the visitor. */
export class IntakeError extends Error {
  constructor(readonly code: IntakeCode, message: string) {
    super(message);
    this.name = 'IntakeError';
  }
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
}

function megabytes(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

// ---------------------------------------------------------------- recognising the bytes

export type ImageKind = 'jpeg' | 'png' | 'gif' | 'webp' | 'bmp' | 'avif' | 'heic' | 'tiff';

export interface Sniffed {
  kind: ImageKind;
  /** From the header, before any decoding; null when it could not be read there. */
  width: number | null;
  height: number | null;
}

function ascii(bytes: Uint8Array, at: number, length: number): string {
  let out = '';
  for (let i = at; i < at + length && i < bytes.length; i += 1) out += String.fromCharCode(bytes[i] as number);
  return out;
}

function jpegSize(view: DataView): [number, number] | null {
  let at = 2;
  while (at + 9 < view.byteLength) {
    if (view.getUint8(at) !== 0xff) {
      at += 1; // tolerate fill bytes
      continue;
    }
    const marker = view.getUint8(at + 1);
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // end, or scan data before any frame header
    const length = view.getUint16(at + 2);
    if (length < 2) return null;
    // SOF0–SOF15 except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return [view.getUint16(at + 7), view.getUint16(at + 5)];
    }
    at += 2 + length;
  }
  return null;
}

/** Largest 'ispe' (image spatial extent) box in a HEIF/AVIF header. */
function heifSize(bytes: Uint8Array, view: DataView): [number, number] | null {
  let best: [number, number] | null = null;
  for (let i = 4; i + 16 <= bytes.length; i += 1) {
    if (bytes[i] === 0x69 && ascii(bytes, i, 4) === 'ispe') {
      const w = view.getUint32(i + 8);
      const h = view.getUint32(i + 12);
      if (w > 0 && h > 0 && (!best || w * h > best[0] * best[1])) best = [w, h];
    }
  }
  return best;
}

/**
 * Recognises a raster picture by its first bytes, whatever the file name or
 * declared type says, and reads its size from the header where it can.
 * SVG, HTML, PDF, text and anything else give null.
 */
export function sniffImage(head: ArrayBuffer): Sniffed | null {
  const bytes = new Uint8Array(head);
  const view = new DataView(head);
  if (bytes.length < 12) return null;
  const sized = (kind: ImageKind, size: [number, number] | null): Sniffed => ({ kind, width: size?.[0] ?? null, height: size?.[1] ?? null });

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return sized('jpeg', jpegSize(view));
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') {
    return sized('png', bytes.length >= 24 && ascii(bytes, 12, 4) === 'IHDR' ? [view.getUint32(16), view.getUint32(20)] : null);
  }
  const gif = ascii(bytes, 0, 6);
  if (gif === 'GIF87a' || gif === 'GIF89a') return sized('gif', [view.getUint16(6, true), view.getUint16(8, true)]);
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') {
    const chunk = ascii(bytes, 12, 4);
    if (chunk === 'VP8X' && bytes.length >= 30) {
      const w = 1 + (view.getUint16(24, true) | (view.getUint8(26) << 16));
      const h = 1 + (view.getUint16(27, true) | (view.getUint8(29) << 16));
      return sized('webp', [w, h]);
    }
    if (chunk === 'VP8 ' && bytes.length >= 30) return sized('webp', [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]);
    if (chunk === 'VP8L' && bytes.length >= 25) {
      const b = view.getUint32(21, true);
      return sized('webp', [1 + (b & 0x3fff), 1 + ((b >>> 14) & 0x3fff)]);
    }
    return sized('webp', null);
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d && bytes.length >= 26) {
    return sized('bmp', [Math.abs(view.getInt32(18, true)), Math.abs(view.getInt32(22, true))]);
  }
  if (ascii(bytes, 4, 4) === 'ftyp') {
    const brands = [ascii(bytes, 8, 4)];
    const boxSize = view.getUint32(0);
    for (let i = 16; i + 4 <= Math.min(boxSize, bytes.length); i += 4) brands.push(ascii(bytes, i, 4));
    if (brands.some((b) => b === 'avif' || b === 'avis')) return sized('avif', heifSize(bytes, view));
    if (brands.some((b) => ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(b))) return sized('heic', heifSize(bytes, view));
    return null;
  }
  const tiff = ascii(bytes, 0, 4);
  if (tiff === 'II*\x00' || tiff === 'MM\x00*') return sized('tiff', null);
  return null;
}

// ---------------------------------------------------------------- checking completeness

function indexOfBytes(bytes: Uint8Array, pattern: number[], from: number): number {
  const first = pattern[0] as number;
  let i = Math.max(0, from);
  outer: while ((i = bytes.indexOf(first, i)) !== -1 && i <= bytes.length - pattern.length) {
    for (let j = 1; j < pattern.length; j += 1) {
      if (bytes[i + j] !== pattern[j]) {
        i += 1;
        continue outer;
      }
    }
    return i;
  }
  return -1;
}

/** Offset of the first start-of-scan marker, walking the segments from the start. */
function jpegScanStart(bytes: Uint8Array): number {
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return -1;
    const marker = bytes[at + 1] as number;
    if (marker === 0xff) {
      at += 1;
      continue;
    }
    if (marker === 0xda) return at;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      at += 2;
      continue;
    }
    at += 2 + (((bytes[at + 2] as number) << 8) | (bytes[at + 3] as number));
  }
  return -1;
}

/**
 * Browsers draw a cut-off JPEG or PNG without complaint (the rest is grey),
 * which would make a world from half a picture. A JPEG must reach its
 * end-of-image marker after the scan data (bytes may follow it, as in phone
 * motion photos); a PNG must have its IEND chunk; a WebP its full RIFF length.
 */
async function checkComplete(blob: Blob, kind: ImageKind): Promise<void> {
  const cut = () => new IntakeError('decode', 'This picture seems to be incomplete: the file was cut short. Try copying or downloading it again.');
  if (kind === 'webp') {
    const head = new DataView(await blob.slice(0, 12).arrayBuffer());
    if (head.byteLength < 12 || head.getUint32(4, true) + 8 > blob.size) throw cut();
    return;
  }
  if (kind !== 'jpeg' && kind !== 'png') return;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (kind === 'png') {
    if (indexOfBytes(bytes, [0x49, 0x45, 0x4e, 0x44], 8) < 0) throw cut();
    return;
  }
  const scan = jpegScanStart(bytes);
  if (scan < 0 || indexOfBytes(bytes, [0xff, 0xd9], scan + 2) < 0) throw cut();
}

// ---------------------------------------------------------------- checking sizes

function checkSize(width: number, height: number): void {
  if (width * height > MAX_SOURCE_PIXELS) {
    throw new IntakeError(
      'too-many-pixels',
      `This picture is too large to open here (${width.toLocaleString('en')} × ${height.toLocaleString('en')} pixels). ` +
        `Try a copy under ${Math.round(MAX_SOURCE_PIXELS / 1e6)} megapixels.`,
    );
  }
  if (Math.min(width, height) < MIN_EDGE) {
    throw new IntakeError('too-small', `This picture is too small to build a world from. It needs at least ${MIN_EDGE} pixels on each side.`);
  }
  if (Math.max(width, height) / Math.min(width, height) > MAX_ASPECT) {
    throw new IntakeError('too-narrow', 'This picture is too long and narrow to build a world from. Try a crop closer to a usual photo or painting.');
  }
}

// ---------------------------------------------------------------- decoding

type Decoded = { source: CanvasImageSource; width: number; height: number; release(): void };

async function decodeWithBitmap(blob: Blob): Promise<Decoded> {
  // 'from-image' applies the EXIF orientation, so phone photos stand upright.
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
}

async function decodeWithElement(blob: Blob, signal?: AbortSignal): Promise<Decoded> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.decoding = 'async';
  const release = () => {
    img.removeAttribute('src');
    URL.revokeObjectURL(url);
  };
  try {
    img.src = url;
    await img.decode();
    throwIfAborted(signal);
  } catch (error) {
    release();
    throw error;
  }
  // <img> honours EXIF orientation by default (image-orientation: from-image).
  return { source: img, width: img.naturalWidth, height: img.naturalHeight, release };
}

async function decode(blob: Blob, kind: ImageKind, signal?: AbortSignal): Promise<Decoded> {
  const typed = blob.type ? blob : new Blob([blob], { type: `image/${kind}` });
  try {
    if (typeof createImageBitmap === 'function') return await decodeWithBitmap(typed);
  } catch (error) {
    throwIfAborted(signal);
    if (isAbort(error)) throw error;
    // Some browsers read a format in <img> but not in createImageBitmap (HEIC in Safari).
  }
  try {
    return await decodeWithElement(typed, signal);
  } catch (error) {
    if (isAbort(error)) throw error;
    if (kind === 'heic' || kind === 'tiff' || kind === 'avif') {
      const name = kind === 'heic' ? 'HEIC' : kind === 'avif' ? 'AVIF' : 'TIFF';
      throw new IntakeError('unsupported', `This browser cannot open ${name} pictures. Save it as a JPEG or PNG and try again.`);
    }
    throw new IntakeError('decode', 'The picture could not be read; the file may be damaged or incomplete.');
  }
}

function canvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { alpha: false });
  if (!ctx) throw new IntakeError('decode', 'This browser could not prepare the picture.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, width, height);
  return [c, ctx];
}

function encode(c: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => c.toBlob(resolve, type, quality));
}

/** WebP where the browser can write it (smaller), JPEG otherwise. Never PNG for a photo. */
async function encodePicture(c: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await encode(c, 'image/webp', quality);
  if (webp && webp.type === 'image/webp' && webp.size > 0) return webp;
  const jpeg = await encode(c, 'image/jpeg', quality);
  if (jpeg && jpeg.size > 0) return jpeg;
  throw new IntakeError('decode', 'This browser could not prepare the picture.');
}

function fitted(width: number, height: number, edge: number): [number, number] {
  const scale = Math.min(1, edge / Math.max(width, height));
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
}

async function sha256(blob: Blob): Promise<string | null> {
  try {
    if (!crypto.subtle) return null;
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

export interface PreparedPicture {
  image: Blob;
  thumb: Blob;
  width: number;
  height: number;
  digest: string | null;
}

/**
 * Checks and prepares a picture: the bytes must be a raster image this
 * browser decodes, within the size limits. The result is upright (EXIF
 * orientation applied), at most MAX_TEXTURE_EDGE on its long side, with a
 * small thumbnail. The full-size decode is released before this returns.
 */
export async function preparePicture(blob: Blob, signal?: AbortSignal, step?: (text: string) => void): Promise<PreparedPicture> {
  throwIfAborted(signal);
  if (blob.size === 0) throw new IntakeError('empty', 'This file is empty.');
  if (blob.size > MAX_FILE_BYTES) {
    throw new IntakeError('too-large', `This file is ${megabytes(blob.size)}; the limit is ${megabytes(MAX_FILE_BYTES)}. Try a smaller copy of the picture.`);
  }
  const sniffed = sniffImage(await blob.slice(0, HEAD_BYTES).arrayBuffer());
  throwIfAborted(signal);
  if (!sniffed) {
    throw new IntakeError('not-image', 'This file is not a picture this page can read. Try a JPEG, PNG, WebP or GIF.');
  }
  if (sniffed.width !== null && sniffed.height !== null) {
    if (sniffed.width === 0 || sniffed.height === 0) throw new IntakeError('decode', 'The picture could not be read; the file may be damaged or incomplete.');
    checkSize(sniffed.width, sniffed.height);
  }
  await checkComplete(blob, sniffed.kind);
  throwIfAborted(signal);

  step?.('Reading the picture…');
  const decoded = await decode(blob, sniffed.kind, signal);
  let image: Blob;
  let thumb: Blob;
  let width: number;
  let height: number;
  try {
    throwIfAborted(signal);
    if (decoded.width === 0 || decoded.height === 0) throw new IntakeError('decode', 'The picture could not be read; the file may be damaged or incomplete.');
    checkSize(decoded.width, decoded.height);
    step?.('Preparing the picture…');
    [width, height] = fitted(decoded.width, decoded.height, MAX_TEXTURE_EDGE);
    const [full, ctx] = canvas(width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);
    decoded.release();
    image = await encodePicture(full, 0.9);
    throwIfAborted(signal);
    const [tw, th] = fitted(width, height, THUMB_EDGE);
    const [small, smallCtx] = canvas(tw, th);
    smallCtx.drawImage(full, 0, 0, tw, th);
    full.width = full.height = 0; // let the backing store go now
    thumb = await encodePicture(small, 0.82);
    small.width = small.height = 0;
  } finally {
    decoded.release();
  }
  throwIfAborted(signal);
  const digest = await sha256(image);
  throwIfAborted(signal);
  return { image, thumb, width, height, digest };
}

// ---------------------------------------------------------------- collection images

function pageBase(): string {
  return typeof document !== 'undefined' ? document.baseURI : typeof location !== 'undefined' ? location.href : 'https://localhost/';
}

/**
 * An image address that is safe to load: absolute https anywhere, or a
 * relative/absolute address on this page's own origin (http on localhost,
 * https on GitHub Pages under a sub-path). Relative paths resolve against
 * document.baseURI. Anything else (javascript:, data:, blob:, insecure
 * foreign hosts, credentials in the address) gives ''.
 */
export function safeImageUrl(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') return '';
  try {
    const base = new URL(pageBase());
    const url = new URL(value.trim(), base);
    if (url.username || url.password) return '';
    if (url.protocol === 'https:') return url.href;
    if (url.protocol === 'http:' && url.origin === base.origin) return url.href;
    return '';
  } catch {
    return '';
  }
}

/** A public museum record link to show: absolute https only. */
export function safeRecordUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

/** Downloads an open-collection or self-hosted image with the same size limit, without credentials or referrer. */
export async function fetchPicture(url: string, signal?: AbortSignal): Promise<Blob> {
  const safe = safeImageUrl(url);
  if (!safe) throw new IntakeError('network', 'This result has no usable image address.');
  const parsed = new URL(safe);
  let response: Response;
  try {
    response = await fetch(parsed.href, { signal, mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'force-cache' });
  } catch (error) {
    if (isAbort(error) || signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    throw new IntakeError('blocked', 'The collection’s image could not be fetched. Its server may be unreachable, or may not allow use from other sites. You can save the image from its source page and use it as your own picture.');
  }
  if (!response.ok) throw new IntakeError('network', `The collection did not return the image (HTTP ${response.status}). Try again later, or choose another result.`);
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) {
    void response.body?.cancel();
    throw new IntakeError('too-large', `The collection’s image is ${megabytes(declared)}; the limit is ${megabytes(MAX_FILE_BYTES)}.`);
  }
  const type = response.headers.get('content-type') ?? '';
  if (!response.body) return response.blob();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_FILE_BYTES) {
      void reader.cancel();
      throw new IntakeError('too-large', `The collection’s image is larger than ${megabytes(MAX_FILE_BYTES)}.`);
    }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[], { type: type.startsWith('image/') ? type : '' });
}

// ---------------------------------------------------------------- records

/** A readable title from a file name: "IMG_2034.HEIC" → "IMG 2034". */
export function titleFromFileName(name: string): string {
  const stem = name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return stem.length > 0 ? stem.slice(0, 80) : 'Your picture';
}

export function makeRecord(prepared: PreparedPicture, origin: { kind: 'upload'; fileName: string } | { kind: 'search'; source: StudioSource }): StudioWorldRecord {
  return {
    version: 1,
    id: newStudioId(),
    createdAt: Date.now(),
    title: origin.kind === 'upload' ? titleFromFileName(origin.fileName) : origin.source.title.slice(0, 160) || 'Untitled',
    origin: origin.kind,
    source: origin.kind === 'search' ? origin.source : null,
    width: prepared.width,
    height: prepared.height,
    image: prepared.image,
    thumb: prepared.thumb,
    digest: prepared.digest,
  };
}

/** Decodes a stored picture for the world's texture. */
export async function loadPictureElement(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  await img.decode();
  return img;
}

// ---------------------------------------------------------------- curated matches

/**
 * "host:object" for a museum object page or API record, so
 * https://www.artic.edu/artworks/28560/the-bedroom and
 * https://api.artic.edu/api/v1/artworks/28560 give the same key.
 */
export function objectKey(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const labels = u.hostname.toLowerCase().split('.').filter(Boolean);
  // Registrable part: example.org, or example.org.uk / example.co.uk.
  const keep = labels.length >= 3 && (labels.at(-2) ?? '').length <= 3 && (labels.at(-1) ?? '').length === 2 ? 3 : 2;
  const host = labels.slice(-keep).join('.');
  const path = decodeURIComponent(u.pathname);
  const object =
    /\/(?:artworks?|objects?|search|collection\/[a-z-]+|art-object-page\.?)\/?(\d{2,})/i.exec(path)?.[1] ??
    /(?:^|[/.=-])(\d{3,})(?:[/.-]|$)/.exec(path)?.[1] ??
    u.searchParams.get('objectID') ?? u.searchParams.get('id');
  return object ? `${host}:${object.replace(/^0+/, '')}` : null;
}

function bareMuseum(name: string): string {
  return fold(name).replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function sameMuseum(a: string, b: string): boolean {
  const x = bareMuseum(a);
  const y = bareMuseum(b);
  return x !== '' && y !== '' && (x.includes(y) || y.includes(x));
}

function bareTitle(title: string): string {
  return fold(title).replace(/^(the|a|an|le|la|les|de|het)\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function surname(artist: string): string {
  const words = fold(artist).replace(/\(.*?\)/g, '').split(/[\s,]+/).filter(Boolean);
  return words.at(-1) ?? '';
}

export interface CuratedMatch {
  entry: WorldEntry;
  /** The very museum object behind an authored world, or only the same title and artist (another version, perhaps). */
  exact: boolean;
}

/**
 * Whether a collection result is a work already in the gallery. Exact means
 * the same museum object (same object page or API record, or the same object
 * number at the same museum). The same title by the same artist is reported
 * as related, never as the same object: artists painted versions.
 */
export function curatedMatch(
  result: { id: string; title: string; artist: string; source: string; sourceUrl: string },
  entries: readonly WorldEntry[],
): CuratedMatch | null {
  const key = objectKey(result.sourceUrl);
  const idNumber = /(\d{3,})\D*$/.exec(result.id)?.[1]?.replace(/^0+/, '') ?? null;
  for (const entry of entries) {
    if (key !== null && key === objectKey(entry.href)) return { entry, exact: true };
    if (idNumber && sameMuseum(result.source, entry.museum) && entry.museumIds.some((m) => m.replace(/^0+/, '') === idNumber)) {
      return { entry, exact: true };
    }
  }
  const title = bareTitle(result.title);
  const artist = surname(result.artist);
  if (!title || !artist) return null;
  for (const entry of entries) {
    const titles = [entry.title, ...entry.aliases].map(bareTitle);
    if (titles.includes(title) && surname(entry.artist) === artist) return { entry, exact: false };
  }
  return null;
}

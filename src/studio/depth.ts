// Local monocular depth for the image-to-world creator.
//
// estimateDepth() runs Depth Anything V2 Small (quantized ONNX, Apache-2.0) in
// a module worker on the single-threaded ONNX Runtime WASM backend. Nothing is
// fetched until the first call: importing this module costs no network. The
// runtime and weights are self-hosted next to the site and fall back to pinned,
// hash-verified public copies. User pixels never leave the device.
//
// Optionally, after depth, the same worker runs U2-Net-P (4.6 MB, Apache-2.0)
// on the same ORT WASM module to add DepthMap.saliency, a salient-foreground
// mask. It is strictly secondary: any failure, timeout, abort of that stage or
// uninformative prediction leaves the depth result exactly as it would have
// been without it.
//
// The promise never rejects. It resolves null on abort, timeout, unsupported
// browsers, load failure or degenerate output; the renderer then uses its own
// image-aware geometric fallback.

import { DEPTH_MODEL, SALIENCY_MODEL, saliencyShape, type DepthTimings, type FromWorker, type ToWorker } from './inference/protocol';
import { chooseInputSize } from './inference/tensor';

export interface DepthMap {
  width: number;
  height: number;
  /**
   * Row-major, row 0 = top of the image as displayed, column 0 = left.
   * Relative inverse depth stretched to [0, 1] (1st–99th percentile), near = 1.
   */
  values: Float32Array;
  /**
   * Optional salient-foreground mask from U2-Net-P: 1 = likely foreground,
   * 0 = likely background, row-major, row 0 = top, column 0 = left, in the
   * same orientation as the input image. The model itself always sees a fixed
   * 320 x 320 tensor (the ONNX accepts no other shape, on every device). The
   * returned mask is a separate, aspect-preserving resampling of that
   * prediction, with its longest side 256 px on constrained devices and 320 px
   * otherwise. It is independent of the depth map's size (whose long edge is
   * 322, or 252 constrained). Absent when the secondary
   * model is unavailable, opted out, or its prediction carried no information.
   */
  saliency?: { width: number; height: number; values: Float32Array };
}

export interface DepthOptions {
  /** Compute DepthMap.saliency (default true). Depth is unaffected either way. */
  saliency?: boolean;
}

export interface DepthStats {
  inputWidth: number;
  inputHeight: number;
  wallMs: number;
  timings: DepthTimings;
  /** Secondary saliency pass, if one ran: undefined = not requested. */
  saliency?: { ok: boolean; downloadMs: number; sessionMs: number; runMs: number; reason?: string };
}

/** Longest model-input edge. Multiples of 14 (ViT patch). */
const LONG_SIDE = 322;
const LONG_SIDE_CONSTRAINED = 252;
/** Worker silent for this long (no progress, no result) → assume it is stuck. */
const STALL_MS = 45_000;
/** Hard ceiling per request: first request (downloads ~42 MB) vs. warm session. */
const COLD_BUDGET_MS = 180_000;
const WARM_BUDGET_MS = 60_000;
/** Terminate the worker (frees the session and WASM heap) after this much idle time. */
/** Extra time the optional saliency stage may take after depth is already in hand. */
const SALIENCY_COLD_MS = 45_000;
const SALIENCY_WARM_MS = 15_000;
const SALIENCY_MAX_STRIKES = 2;
const IDLE_RELEASE_MS = 60_000;
/** After this many failures in a row, stop trying for FAILURE_COOLDOWN_MS. */
const MAX_CONSECUTIVE_FAILURES = 2;
const FAILURE_COOLDOWN_MS = 120_000;
/** Neutral backdrop for transparent pixels: the ImageNet mean, i.e. zero after normalisation. */
const BACKDROP = 'rgb(124, 116, 104)';

interface ActiveJob {
  id: number;
  activity(): void;
  finish(result: DepthMap | null, failure?: string, timings?: DepthTimings): void;
  /** Depth arrived and a saliency message follows. */
  awaitSaliency(depth: DepthMap, timings: DepthTimings): void;
  settleSaliency(message: Extract<FromWorker, { type: 'saliency' }>): void;
}

let worker: Worker | null = null;
let warm = false;
let active: ActiveJob | null = null;
let queue: Promise<unknown> = Promise.resolve();
let pending = 0;
let nextId = 1;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
let consecutiveFailures = 0;
let failedAt = 0;
let lastStats: DepthStats | null = null;
let saliencyStrikes = 0;
let saliencyWarm = false;

/**
 * Estimate relative depth for an image, entirely on-device.
 * Requests are served one at a time by a single worker and session.
 */
export async function estimateDepth(
  image: HTMLImageElement,
  signal?: AbortSignal,
  options: DepthOptions = {},
): Promise<DepthMap | null> {
  try {
    if (signal?.aborted || !supported() || coolingDown()) return null;
    if (!(await decoded(image)) || signal?.aborted) return null;

    const input = chooseInputSize(image.naturalWidth, image.naturalHeight, longSide(), DEPTH_MODEL.multipleOf);
    // Capture pixels now so later changes to the <img> cannot affect this request.
    const rgba = readPixels(image, input.width, input.height);
    if (!rgba) return null;
    const saliency = options.saliency !== false && saliencyStrikes < SALIENCY_MAX_STRIKES ? saliencyInput(image) : undefined;

    pending++;
    clearTimeout(idleTimer);
    const job = queue.then(() => execute(input.width, input.height, rgba, signal, saliency));
    queue = job.catch(() => null);
    void job.finally(() => {
      pending--;
      if (pending === 0 && worker) idleTimer = setTimeout(releaseDepthBackend, IDLE_RELEASE_MS);
    });
    return await untilAborted(job, signal);
  } catch {
    return null;
  }
}

/**
 * Terminate the worker now, freeing the model and WASM memory. An in-flight
 * request resolves null. The next estimateDepth() starts a fresh worker.
 */
export function releaseDepthBackend(): void {
  clearTimeout(idleTimer);
  const job = active;
  active = null;
  worker?.terminate();
  worker = null;
  warm = false;
  saliencyWarm = false;
  job?.finish(null);
}

/** Timings of the most recent successful request (diagnostics only). */
export function lastDepthStats(): DepthStats | null {
  return lastStats;
}

function supported(): boolean {
  return typeof Worker !== 'undefined' && typeof WebAssembly === 'object';
}

function coolingDown(): boolean {
  if (consecutiveFailures < MAX_CONSECUTIVE_FAILURES) return false;
  if (performance.now() - failedAt < FAILURE_COOLDOWN_MS) return true;
  consecutiveFailures = 0;
  return false;
}

function longSide(): number {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowMemory = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return lowMemory || touch ? LONG_SIDE_CONSTRAINED : LONG_SIDE;
}

async function decoded(image: HTMLImageElement): Promise<boolean> {
  if (!(image.complete && image.naturalWidth > 0)) {
    try {
      await image.decode();
    } catch {
      return false;
    }
  }
  return image.naturalWidth > 0 && image.naturalHeight > 0;
}

function saliencyInput(image: HTMLImageElement): ToWorker['saliency'] | undefined {
  try {
    // Tensor input is always the model's fixed 320 x 320; only the returned mask shrinks when constrained.
    const shape = saliencyShape(image.naturalWidth, image.naturalHeight, longSide() !== LONG_SIDE);
    const rgba = readPixels(image, shape.size, shape.size);
    if (!rgba) return undefined;
    return {
      modelUrls: [new URL(import.meta.env.BASE_URL + SALIENCY_MODEL.localPath, document.baseURI).href],
      ...shape,
      rgba,
    };
  } catch {
    return undefined;
  }
}

function canvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element;
}

/**
 * Resample to the model input size in displayed orientation (drawImage and
 * naturalWidth/Height both honour EXIF orientation). Large images are halved
 * step by step first so the final resample does not alias. Returns straight
 * RGBA bytes, or null if the image is cross-origin tainted.
 */
function readPixels(image: HTMLImageElement, width: number, height: number): ArrayBuffer | null {
  let source: CanvasImageSource = image;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;
  while (sw >= width * 4 && sh >= height * 4) {
    const nw = Math.ceil(sw / 2);
    const nh = Math.ceil(sh / 2);
    const step = canvas(nw, nh);
    const ctx = step.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, sw, sh, 0, 0, nw, nh);
    source = step;
    sw = nw;
    sh = nh;
  }
  const target = canvas(width, height);
  const ctx = target.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | OffscreenCanvasRenderingContext2D
    | null;
  if (!ctx) return null;
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, sw, sh, 0, 0, width, height);
  try {
    return ctx.getImageData(0, 0, width, height).data.buffer as ArrayBuffer;
  } catch {
    return null;
  }
}

function untilAborted<T>(work: Promise<T | null>, signal?: AbortSignal): Promise<T | null> {
  if (!signal) return work.catch(() => null);
  return new Promise((resolve) => {
    const onAbort = () => resolve(null);
    signal.addEventListener('abort', onAbort, { once: true });
    work.then(
      (value) => resolve(signal.aborted ? null : value),
      () => resolve(null),
    ).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function spawn(): Worker {
  const created = new Worker(new URL('./inference/depth.worker.ts', import.meta.url), {
    type: 'module',
    name: 'studio-depth',
  });
  created.addEventListener('message', (event: MessageEvent<FromWorker>) => {
    if (created !== worker) return;
    const message = event.data;
    if (!active || message.id !== active.id) return;
    if (message.type === 'progress') active.activity();
    else if (message.type === 'result') {
      const depth: DepthMap = { width: message.width, height: message.height, values: message.values };
      if (message.saliencyFollows) active.awaitSaliency(depth, message.timings);
      else active.finish(depth, undefined, message.timings);
    } else if (message.type === 'saliency') active.settleSaliency(message);
    else active.finish(null, `${message.stage}: ${message.message}`);
  });
  const crash = (event: Event) => {
    event.preventDefault?.();
    if (created === worker) active?.finish(null, 'worker crashed or failed to load');
  };
  created.addEventListener('error', crash);
  created.addEventListener('messageerror', crash);
  return created;
}

function execute(
  width: number,
  height: number,
  rgba: ArrayBuffer,
  signal?: AbortSignal,
  saliency?: ToWorker['saliency'],
): Promise<DepthMap | null> {
  return new Promise((resolve) => {
    // Cancelled while waiting in the queue: never reaches the worker.
    if (signal?.aborted) return resolve(null);
    try {
      worker ??= spawn();
    } catch {
      noteFailure();
      return resolve(null);
    }

    const id = nextId++;
    const started = performance.now();
    let stall: ReturnType<typeof setTimeout>;
    const hard = setTimeout(() => job.finish(null, 'timed out'), warm ? WARM_BUDGET_MS : COLD_BUDGET_MS);
    const armStall = () => {
      clearTimeout(stall);
      stall = setTimeout(() => job.finish(null, 'worker stalled'), STALL_MS);
    };

    let settled = false;
    let depth: DepthMap | null = null;
    let depthTimings: DepthTimings | undefined;
    let saliencyTimer: ReturnType<typeof setTimeout> | undefined;
    const job: ActiveJob = {
      id,
      activity() {
        if (!depth) armStall();
      },
      awaitSaliency(map, timings) {
        // Depth is final. The ordinary watchdogs stop; a shorter, separate
        // budget bounds the optional stage and can only cost the mask.
        depth = map;
        depthTimings = timings;
        clearTimeout(stall);
        clearTimeout(hard);
        noteDepthOk();
        saliencyTimer = setTimeout(() => {
          saliencyStrikes++;
          if (import.meta.env.DEV) console.warn('[studio depth] saliency stage timed out; depth kept');
          deliver(undefined, 'timed out');
          dropWorker(); // the worker may be stuck inside the secondary session
        }, saliencyWarm ? SALIENCY_WARM_MS : SALIENCY_COLD_MS);
      },
      settleSaliency(m) {
        const informative = m.mask !== null;
        const benign = !informative && m.reason === 'prediction flat or uninformative';
        if (informative || benign) {
          saliencyStrikes = 0;
          saliencyWarm = true;
        } else saliencyStrikes++;
        if (!informative && !benign && import.meta.env.DEV) console.warn(`[studio depth] saliency: ${m.reason}`);
        deliver(m.mask ?? undefined, m.reason, m);
      },
      finish(result, failure, timings) {
        if (settled) return;
        settled = true;
        clearTimeout(stall);
        clearTimeout(hard);
        if (active === job) active = null;
        if (failure) {
          noteFailure();
          if (import.meta.env.DEV) console.warn(`[studio depth] ${failure}`);
          // A failed or stuck worker may hold a broken session; start clean next time.
          releaseDepthBackend();
        } else if (result) {
          noteDepthOk();
          if (timings) lastStats = { inputWidth: width, inputHeight: height, wallMs: performance.now() - started, timings };
        }
        resolve(result);
      },
    };
    function noteDepthOk() {
      consecutiveFailures = 0;
      warm = true;
    }
    function deliver(
      mask: { width: number; height: number; values: Float32Array } | undefined,
      reason?: string,
      m?: Extract<FromWorker, { type: 'saliency' }>,
    ) {
      if (settled || !depth) return;
      clearTimeout(saliencyTimer);
      if (mask) depth.saliency = mask;
      job.finish(depth, undefined, depthTimings);
      if (lastStats && depthTimings === lastStats.timings) {
        lastStats.saliency = {
          ok: !!mask,
          downloadMs: m?.downloadMs ?? 0,
          sessionMs: m?.sessionMs ?? 0,
          runMs: m?.runMs ?? 0,
          reason,
        };
      }
    }
    active = job;
    armStall();

    const message: ToWorker = {
      type: 'infer',
      id,
      modelUrls: [new URL(import.meta.env.BASE_URL + DEPTH_MODEL.localPath, document.baseURI).href, DEPTH_MODEL.mirrorUrl],
      width,
      height,
      rgba,
      saliency,
    };
    worker.postMessage(message, saliency ? [rgba, saliency.rgba] : [rgba]);
  });
}

function noteFailure(): void {
  consecutiveFailures++;
  failedAt = performance.now();
}

/** Terminate the worker without touching the (already delivered) active job. */
function dropWorker(): void {
  worker?.terminate();
  worker = null;
  warm = false;
  saliencyWarm = false;
}

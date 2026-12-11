// Depth Anything V2 Small inference worker (module worker, one per page).
//
// Loads the pinned ORT WASM runtime and quantized model on the first request,
// keeps a single InferenceSession for later requests, and handles one request
// at a time. Everything runs single-threaded on the CPU: GitHub Pages is not
// cross-origin isolated, so SharedArrayBuffer threads are unavailable anyway.
// Pixels arrive over postMessage and never leave this worker.

import * as ort from 'onnxruntime-web/wasm';
import ortWasmAssetUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import {
  DEPTH_MODEL,
  ORT_RUNTIME,
  SALIENCY_MODEL,
  type DepthStage,
  type DepthTimings,
  type FromWorker,
  type ToWorker,
} from './protocol';
import { normalizeInverseDepth, rgbaToNchw, rgbaToNchwMaxScaled, saliencyMask } from './tensor';

/** Abort a download that delivers no bytes for this long, then try the next source. */
const FETCH_STALL_MS = 25_000;
const PROGRESS_INTERVAL_MS = 250;

const scope = self as unknown as {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: MessageEvent<ToWorker>) => void): void;
};

let session: ort.InferenceSession | null = null;
let inputName: string = DEPTH_MODEL.inputName;
let outputName: string = DEPTH_MODEL.outputName;
let saliencySession: ort.InferenceSession | null = null;
let queue: Promise<void> = Promise.resolve();

class StageError extends Error {
  constructor(readonly stage: DepthStage, message: string) {
    super(message);
  }
}

function post(message: FromWorker, transfer?: Transferable[]): void {
  scope.postMessage(message, transfer);
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Fetch an exact-size, exact-hash binary from the first source that works.
 * Each source is abandoned after FETCH_STALL_MS without new bytes.
 */
async function fetchVerified(
  urls: string[],
  bytes: number,
  sha256: string,
  onBytes: (loaded: number) => void,
  onSource: () => void,
): Promise<{ data: Uint8Array; url: string; fetchMs: number; verifyMs: number }> {
  const failures: string[] = [];
  for (const url of urls) {
    onSource();
    const controller = new AbortController();
    let stall = setTimeout(() => controller.abort(), FETCH_STALL_MS);
    const kick = () => {
      clearTimeout(stall);
      stall = setTimeout(() => controller.abort(), FETCH_STALL_MS);
    };
    try {
      const t0 = performance.now();
      const res = await fetch(url, { signal: controller.signal, credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = new Uint8Array(bytes);
      let offset = 0;
      if (res.body) {
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (offset + value.byteLength > bytes) {
            await reader.cancel();
            throw new Error('larger than expected');
          }
          data.set(value, offset);
          offset += value.byteLength;
          kick();
          onBytes(offset);
        }
      } else {
        const whole = new Uint8Array(await res.arrayBuffer());
        if (whole.byteLength > bytes) throw new Error('larger than expected');
        data.set(whole);
        offset = whole.byteLength;
      }
      clearTimeout(stall);
      if (offset !== bytes) throw new Error(`got ${offset} of ${bytes} bytes`);
      const fetchMs = performance.now() - t0;
      const t1 = performance.now();
      // crypto.subtle exists in secure contexts (https, localhost). Elsewhere
      // the exact byte length is the only check available.
      if (globalThis.crypto?.subtle) {
        const digest = hex(await crypto.subtle.digest('SHA-256', data));
        if (digest !== sha256) throw new Error(`sha256 mismatch ${digest.slice(0, 12)}…`);
      }
      return { data, url, fetchMs, verifyMs: performance.now() - t1 };
    } catch (error) {
      clearTimeout(stall);
      const reason = controller.signal.aborted ? 'stalled' : String((error as Error)?.message ?? error);
      failures.push(`${new URL(url).host}: ${reason}`);
    }
  }
  throw new Error(failures.join('; '));
}

async function ensureSession(id: number, modelUrls: string[], timings: DepthTimings): Promise<ort.InferenceSession> {
  if (session) return session;
  timings.cold = true;

  let lastPost = 0;
  const progress = (stage: DepthStage, loaded: number, total: number) => {
    const now = performance.now();
    if (now - lastPost < PROGRESS_INTERVAL_MS && loaded < total) return;
    lastPost = now;
    post({ type: 'progress', id, stage, loaded, total });
  };

  // Starting a new source is a heartbeat, so the main-thread stall watchdog
  // gives a fallback its full chance after a primary that went silent.
  const heartbeat = (stage: DepthStage) => () => post({ type: 'progress', id, stage });
  const runtimeUrls = [new URL(ortWasmAssetUrl, self.location.href).href, ORT_RUNTIME.mirrorUrl];
  // Runtime and weights download concurrently; each is verified on its own.
  const [runtime, model] = await Promise.all([
    fetchVerified(runtimeUrls, ORT_RUNTIME.bytes, ORT_RUNTIME.sha256, () => {}, heartbeat('runtime')).catch((error) => {
      throw new StageError('runtime', `runtime: ${(error as Error).message}`);
    }),
    fetchVerified(
      modelUrls,
      DEPTH_MODEL.bytes,
      DEPTH_MODEL.sha256,
      (n) => progress('download', n, DEPTH_MODEL.bytes),
      heartbeat('download'),
    ).catch((error) => {
      throw new StageError('download', `model: ${(error as Error).message}`);
    }),
  ]);
  timings.runtimeMs = runtime.fetchMs;
  timings.downloadMs = model.fetchMs;
  timings.verifyMs = model.verifyMs + runtime.verifyMs;
  timings.runtimeSource = runtime.url;
  timings.modelSource = model.url;

  post({ type: 'progress', id, stage: 'session' });
  const t0 = performance.now();
  // Single-threaded, no proxy worker (we already are the worker), CPU only.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;
  ort.env.wasm.wasmBinary = runtime.data;
  ort.env.logLevel = 'error';
  try {
    session = await ort.InferenceSession.create(model.data, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    });
  } catch (error) {
    throw new StageError('session', `session: ${(error as Error)?.message ?? error}`);
  }
  // The runtime keeps its own copy once compiled; drop the source bytes.
  ort.env.wasm.wasmBinary = undefined;
  timings.sessionMs = performance.now() - t0;

  inputName = session.inputNames.includes(DEPTH_MODEL.inputName) ? DEPTH_MODEL.inputName : session.inputNames[0];
  outputName = session.outputNames.includes(DEPTH_MODEL.outputName)
    ? DEPTH_MODEL.outputName
    : session.outputNames[0];
  return session;
}

async function handle(message: ToWorker): Promise<void> {
  const { id, width, height } = message;
  const timings: DepthTimings = {
    cold: false,
    runtimeMs: 0,
    downloadMs: 0,
    verifyMs: 0,
    sessionMs: 0,
    runMs: 0,
    postMs: 0,
    modelSource: null,
    runtimeSource: null,
  };
  let stage: DepthStage = 'download';
  try {
    const active = await ensureSession(id, message.modelUrls, timings);

    stage = 'run';
    post({ type: 'progress', id, stage });
    const t0 = performance.now();
    const pixels = rgbaToNchw(new Uint8Array(message.rgba), width, height, DEPTH_MODEL.mean, DEPTH_MODEL.std);
    const input = new ort.Tensor('float32', pixels, [1, 3, height, width]);
    let outputs: ort.InferenceSession.ReturnType;
    try {
      outputs = await active.run({ [inputName]: input });
    } finally {
      input.dispose();
    }
    const output = outputs[outputName];
    timings.runMs = performance.now() - t0;

    const t1 = performance.now();
    const dims = output.dims;
    const outHeight = dims[dims.length - 2];
    const outWidth = dims[dims.length - 1];
    const raw = output.data;
    if (!(raw instanceof Float32Array) || outWidth * outHeight !== raw.length) {
      throw new Error(`unexpected output ${output.type} [${dims.join(', ')}]`);
    }
    // predicted_depth is [1, H, W] in input axes: row 0 = top, col 0 = left.
    const values = normalizeInverseDepth(raw);
    for (const tensor of Object.values(outputs)) tensor.dispose();
    if (!values) throw new Error('model output is flat or non-finite');
    timings.postMs = performance.now() - t1;

    const saliency = message.saliency;
    post(
      { type: 'result', id, width: outWidth, height: outHeight, values, timings, saliencyFollows: !!saliency },
      [values.buffer],
    );
    // Depth is final and already delivered. Everything below is best effort.
    if (saliency) await handleSaliency(id, saliency);
  } catch (error) {
    const failedStage = error instanceof StageError ? error.stage : stage;
    post({ type: 'error', id, stage: failedStage, message: String((error as Error)?.message ?? error) });
  }
}

/**
 * Optional second pass: U2-Net-P on the same ORT WASM module (already
 * initialised by the depth session, so its runtime is not fetched again).
 * Runs strictly after depth, on the same thread; never throws.
 */
async function handleSaliency(id: number, req: NonNullable<ToWorker['saliency']>): Promise<void> {
  let downloadMs = 0;
  let sessionMs = 0;
  let runMs = 0;
  let modelSource: string | null = null;
  const fail = (reason: string) =>
    post({ type: 'saliency', id, mask: null, reason, downloadMs, sessionMs, runMs, modelSource });
  try {
    if (!saliencySession) {
      post({ type: 'progress', id, stage: 'saliency' });
      const model = await fetchVerified(
        req.modelUrls,
        SALIENCY_MODEL.bytes,
        SALIENCY_MODEL.sha256,
        () => {},
        () => post({ type: 'progress', id, stage: 'saliency' }),
      );
      downloadMs = model.fetchMs + model.verifyMs;
      modelSource = model.url;
      const t0 = performance.now();
      saliencySession = await ort.InferenceSession.create(model.data, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      });
      sessionMs = performance.now() - t0;
    }
    post({ type: 'progress', id, stage: 'saliency' });
    const t1 = performance.now();
    const size = req.size;
    const pixels = rgbaToNchwMaxScaled(new Uint8Array(req.rgba), size, size, SALIENCY_MODEL.mean, SALIENCY_MODEL.std);
    const input = new ort.Tensor('float32', pixels, [1, 3, size, size]);
    let outputs: ort.InferenceSession.ReturnType;
    try {
      outputs = await saliencySession.run({ [saliencySession.inputNames[0]]: input });
    } finally {
      input.dispose();
    }
    // First output is the fused map d0 (sigmoid probabilities); d1..d6 are side outputs.
    const out = outputs[saliencySession.outputNames[0]];
    const dims = out.dims;
    const h = dims[dims.length - 2];
    const w = dims[dims.length - 1];
    const raw = out.data;
    const values =
      raw instanceof Float32Array ? saliencyMask(raw, w, h, req.outWidth, req.outHeight) : null;
    for (const tensor of Object.values(outputs)) tensor.dispose();
    runMs = performance.now() - t1;
    if (!values) return fail('prediction flat or uninformative');
    post(
      {
        type: 'saliency',
        id,
        mask: { width: req.outWidth, height: req.outHeight, values },
        downloadMs,
        sessionMs,
        runMs,
        modelSource,
      },
      [values.buffer],
    );
  } catch (error) {
    // A broken secondary session must not be reused.
    saliencySession = null;
    fail(String((error as Error)?.message ?? error));
  }
}

scope.addEventListener('message', (event) => {
  const message = event.data;
  if (message?.type !== 'infer') return;
  queue = queue.then(() => handle(message));
});

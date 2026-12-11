// Messages and pinned asset facts shared by src/studio/depth.ts (main thread)
// and depth.worker.ts. Keep this module free of DOM and runtime imports so
// both sides can load it cheaply.

/**
 * Depth Anything V2 Small, quantized (QUInt8 dynamic, per-channel) ONNX export
 * from the onnx-community mirror at an immutable revision. Source, licence and
 * hashes are recorded in public/studio-model/THIRD_PARTY.md.
 */
export const DEPTH_MODEL = {
  id: 'onnx-community/depth-anything-v2-small',
  revision: '4472b7362082ad9968fee890ca0f1e5aca36b93d',
  /** Path under the site base (the public/ directory). */
  localPath: 'studio-model/depth-anything-v2-small/model_quantized.onnx',
  /** Public fallback, used only if the self-hosted copy fails to load or verify. */
  mirrorUrl:
    'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/' +
    '4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx',
  bytes: 27_258_801,
  sha256: 'fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d',
  inputName: 'pixel_values',
  outputName: 'predicted_depth',
  /** ViT-S/14 patch size; DPTImageProcessor ensure_multiple_of. */
  multipleOf: 14,
  /** DPTImageProcessor image_mean / image_std (ImageNet). */
  mean: [0.485, 0.456, 0.406] as const,
  std: [0.229, 0.224, 0.225] as const,
} as const;

/**
 * U2-Net-P ("u2netp", light checkpoint, Apache-2.0, Qin et al. 2020), the
 * rembg ONNX export. Optional secondary model: salient-foreground mask.
 * Source, licence and hashes: public/studio-model/THIRD_PARTY.md.
 */
export const SALIENCY_MODEL = {
  id: 'u2netp',
  localPath: 'studio-model/u2netp/u2netp.onnx',
  /** Provenance only. Not fetched: GitHub release downloads send no CORS headers, so browsers cannot use them. */
  sourceUrl: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
  bytes: 4_574_861,
  sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
  /** Authoritative pin from rembg/sessions/u2netp.py (informational; SHA-256 is enforced). */
  md5: '8e83ca70e441ab06c318d82300c84806',
  /**
   * Model tensor input: the shipped ONNX accepts only [1, 3, 320, 320] (a fixed-shape export; any other size fails
   * in OrtRun). Never vary it by device.
   */
  inputSize: 320,
  /** Long edge of the returned mask on constrained devices. Output resolution only, not the tensor input. */
  outputLongSideConstrained: 256,
  mean: [0.485, 0.456, 0.406] as const,
  std: [0.229, 0.224, 0.225] as const,
} as const;

/**
 * Request shape for the saliency model. `size` is the fixed square tensor input (identical on every device);
 * `outWidth`/`outHeight` is the resolution the mask is resampled to (long edge 320, or 256 when constrained).
 */
export function saliencyShape(
  width: number,
  height: number,
  constrained: boolean,
): { size: number; outWidth: number; outHeight: number } {
  const longEdge = constrained ? SALIENCY_MODEL.outputLongSideConstrained : SALIENCY_MODEL.inputSize;
  const scale = longEdge / Math.max(width, height);
  return {
    size: SALIENCY_MODEL.inputSize,
    outWidth: Math.max(1, Math.round(width * scale)),
    outHeight: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * onnxruntime-web, pinned exactly in package.json. The CPU-only, SIMD WASM
 * build is bundled by Vite next to the worker chunk (self-hosted); the
 * jsDelivr copy of the same npm tarball is a verified fallback.
 */
export const ORT_RUNTIME = {
  version: '1.31.1',
  mirrorUrl: 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm',
  bytes: 14_848_852,
  sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
} as const;

/** Main thread → worker. */
export type ToWorker = {
  type: 'infer';
  id: number;
  modelUrls: string[];
  width: number;
  height: number;
  /** Straight RGBA bytes, row-major, row 0 = top of the image. Transferred. */
  rgba: ArrayBuffer;
  /** Optional second pass on the same worker and ORT module, run after depth. */
  saliency?: {
    modelUrls: string[];
    /** Square model input; rgba is the image squashed to this size. */
    size: number;
    /** Output mask size (aspect of the source image). */
    outWidth: number;
    outHeight: number;
    rgba: ArrayBuffer;
  };
};

export type DepthStage = 'runtime' | 'download' | 'verify' | 'session' | 'run' | 'saliency';

export interface DepthTimings {
  /** True when this request had to load the runtime and model. */
  cold: boolean;
  /** Runtime WASM fetch (runs concurrently with the model download). */
  runtimeMs: number;
  downloadMs: number;
  verifyMs: number;
  sessionMs: number;
  runMs: number;
  postMs: number;
  modelSource: string | null;
  runtimeSource: string | null;
}

/** Worker → main thread. Any message also counts as a liveness heartbeat. */
export type FromWorker =
  | { type: 'progress'; id: number; stage: DepthStage; loaded?: number; total?: number }
  | {
      type: 'result';
      id: number;
      width: number;
      height: number;
      values: Float32Array;
      timings: DepthTimings;
      /** True: a 'saliency' message for this id follows (the depth result is already final). */
      saliencyFollows?: boolean;
    }
  | {
      type: 'saliency';
      id: number;
      /** null: the secondary model failed or its output was uninformative. */
      mask: { width: number; height: number; values: Float32Array } | null;
      reason?: string;
      downloadMs: number;
      sessionMs: number;
      runMs: number;
      modelSource: string | null;
    }
  | { type: 'error'; id: number; stage: DepthStage; message: string };

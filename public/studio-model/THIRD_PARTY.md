# Third-party components of the creator's on-device inference

Used only by `src/studio/depth.ts` and `src/studio/inference/`. Nothing here is fetched during gallery visits. Downloads start on the first depth request from the creator. Inference runs entirely in the browser, and image pixels are never uploaded.

## Depth Anything V2 Small, quantized ONNX

| | |
| --- | --- |
| File | `depth-anything-v2-small/model_quantized.onnx` |
| Size | 27,258,801 bytes |
| SHA-256 | `fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d` (equals the Hugging Face LFS oid) |
| Source | `onnx-community/depth-anything-v2-small`, immutable revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`, path `onnx/model_quantized.onnx` |
| Source URL | https://huggingface.co/onnx-community/depth-anything-v2-small/tree/4472b7362082ad9968fee890ca0f1e5aca36b93d |
| Variant | Transformers.js `q8` export: dynamic QUInt8 weights, per-channel, reduce_range (`quantize_config.json`). Byte-identical to `onnx/model_uint8.onnx` at the same revision. |
| Base model | `depth-anything/Depth-Anything-V2-Small` (ViT-S encoder + DPT head), relative depth |
| Licence | Apache-2.0 for both the mirror card and the base model card. Full text is in `depth-anything-v2-small/LICENSE.txt`. Only the Small checkpoint is Apache-2.0. The Base/Large/Giant checkpoints have different terms and are not used here. |
| Paper | Yang et al., *Depth Anything V2*, 2024, arXiv:2406.09414 |
| I/O | `pixel_values` float32 [1, 3, H, W], with H and W multiples of 14 → `predicted_depth` float32 [1, H, W], relative inverse depth (larger = nearer) |
| Preprocessing | Card `preprocessor_config.json` (DPTImageProcessor): keep aspect ratio, ensure multiple of 14, rescale 1/255, ImageNet mean/std. The reference 518 px size is replaced by a 322 px long edge (252 px on touch or ≤4 GB devices). |
| Fallback | If the self-hosted copy fails, the same revision URL on huggingface.co is tried. Both sources are checked against the size and SHA-256 above. |

No modifications were made. The file was downloaded on 2026-12-10 and its hash matched the repository's LFS pointer.

## U²-Net-P ("u2netp"), optional salient-foreground mask

| | |
| --- | --- |
| File | `u2netp/u2netp.onnx` |
| Size | 4,574,861 bytes (4.6 MB) |
| SHA-256 | `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8` (computed 2026-12-10; the worker rejects any other bytes) |
| MD5 | `8e83ca70e441ab06c318d82300c84806`, matching the pin in `rembg/sessions/u2netp.py` (`md5:8e83ca70…`) and the file's own MD5 |
| Source | rembg release asset `u2netp.onnx` (tag v0.0.0, asset id 85857953): https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx. This is rembg's ONNX export of the original light checkpoint `u2netp.pth`. |
| Model | U²-Net-P (light, ~1.1 M parameters) from https://github.com/xuebinqin/U-2-Net |
| Licence | Apache-2.0, © Xuebin Qin. Full text in `u2netp/LICENSE.txt` (copied from the U-2-Net repository). rembg itself (MIT) is only the distribution channel and no rembg code is shipped. |
| Paper | Qin et al., *U²-Net: Going Deeper with Nested U-Structure for Salient Object Detection*, Pattern Recognition 106 (2020), arXiv:2005.09007 |
| I/O | `input.1` float32 [1, 3, S, S] → first output (fused map `d0`) float32 [1, 1, S, S], sigmoid probabilities. Side outputs are ignored. |
| Preprocessing | As rembg: image squashed to S × S (S = 320, or 252 on touch / ≤4 GB devices), channels divided by the image's maximum channel value, then ImageNet mean/std. |
| Post-processing | Min-max stretch, bilinear resize to the image aspect (long edge S). Rejected as uninformative (no mask is delivered) if the raw range is under 0.25, never above 0.5, or under 0.5 % or over 97 % of the area ends up foreground. |
| Use | `DepthMap.saliency` only, run after depth in the same worker on the same ORT WASM module (no second runtime download). Self-hosted only: GitHub release downloads carry no CORS headers, so there is no browser-usable mirror. If the file is missing or fails the size and hash check, depth is delivered unchanged without a mask. |

No modifications were made to the weights.

## ONNX Runtime Web 1.31.1

| | |
| --- | --- |
| Package | `onnxruntime-web@1.31.1`, pinned exactly in `package.json` and `package-lock.json` (integrity `sha512-5GeH+bWQ…k82URw==`) |
| Entry used | `onnxruntime-web/wasm` (`dist/ort.wasm.bundle.min.mjs`: CPU WASM backend only, no WebGPU/WebGL), bundled into the depth worker chunk |
| WASM | `dist/ort-wasm-simd-threaded.wasm`, 14,848,852 bytes, SHA-256 `4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d`. Vite emits it as a hashed asset under `assets/`. The fallback is the same file on cdn.jsdelivr.net (same hash, verified 2026-12-10). |
| Threads | `numThreads = 1`, no proxy worker. GitHub Pages is not cross-origin isolated. |
| Licence | MIT, © Microsoft Corporation. Text from tag v1.31.1 is in `onnxruntime-web.LICENSE.txt`. |

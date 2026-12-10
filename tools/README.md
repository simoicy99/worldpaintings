# Tools

| Command | Purpose |
| --- | --- |
| `python3 tools/validate.py MANIFEST [--require-passed]` | Pinned upstream evidence checks plus local evidence-file and lighting gates |
| `python3 tools/test_validate.py` | Validator tests (synthetic images), including the unchanged upstream suite |
| `PY tools/capture/capture.py PLAN --out DIR` | Browser capture: directions, two real-input walks, mobile UI, raw JSON |
| `python3 tools/side_by_side.py RENDER OUT` | Original and render side by side, both whole, same height |
| `python3 tools/reference_graphics.py` | Regenerates `references/paris/overhead.png` and `anchors.jpg` from the frozen inputs |

None of these tools judge what an image looks like. Passing validation means the evidence is complete and consistent. It does not mean the world looks right.

## Setup on another machine

You need Python 3.9 or newer, Node (for the site build) and Google Chrome.

```bash
python3 -m venv .venv-qa
.venv-qa/bin/pip install -r tools/requirements.txt
.venv-qa/bin/python -m playwright install chromium ffmpeg
npm ci
npm run build
```

`playwright install ffmpeg` downloads Playwright's own small recorder, which writes WebM. The H.264 MP4 encode uses the FFmpeg bundled with `imageio-ffmpeg`, or `ffmpeg` on `PATH`. The validator needs only Pillow (`pip install pillow`).

## Validation

```bash
python3 tools/validate.py evidence/paris/manifest.json                   # default mode
python3 tools/validate.py evidence/paris/manifest.json --require-passed  # release mode
```

The command first runs `vendor/painting-3d-world/scripts/validate-world-evidence.py` unchanged. Then it adds two local gates.

**Evidence files.** Every image a manifest names must:

- be a relative path inside the manifest's folder (no `..`, no absolute paths, no symlinks pointing outside)
- exist
- fully decode as a genuine PNG or JPEG with Pillow (truncated or corrupt data fails)
- not be a single flat colour

**Lighting.** Every world needs `checks.lighting` with:

- `passed`: a boolean. It must be `true` for a world marked `passed` and for every world under `--require-passed`. A failed or missing lighting check cannot sit quietly inside a passed world.
- `note`: the written lighting observation from looking at the renders.
- `file`: one or a list of capture paths of the same world. They must match that world's `captures[].file` entries and those captures must have been inspected.
- `moved_file`: one or a list of route paths of the same world. They must match that world's `routes[].file` entries, those routes must have been inspected, and each route must have moved at least 0.3 m.

`file` and `moved_file` must be different files with different content.

```json
"lighting": {
  "passed": false,
  "note": "What the light, shade, cast and contact shadows actually look like in these renders, and after moving.",
  "file": "capture/dir-front.jpg",
  "moved_file": "capture/route-2-pair.jpg"
}
```

The exit code is 0 only when both upstream and local checks are clean. It is 2 if Pillow is missing.

## Capture runner

```bash
PY=.venv-qa/bin/python            # or /tmp/painting-worlds-review/qa/bin/python on the review machine
npm run build
$PY tools/capture/capture.py tools/capture/paris.json --out evidence/paris/capture
```

The runner serves `dist/` from its own local static server. It counts every byte sent, so the cold-load transfer is measured on the same origin. It then drives installed Google Chrome, headed by default to use the real GPU. Three separate browser contexts start with empty caches:

1. **Directions.** The runner loads `?review=1` and waits for `__paintingReview.ready()`, then presses R. From that fixed pose, `setLook` rotates in place to front, left, right, back, up and zenith, using the offsets in the plan. Each view gets a JPEG and its exact pose. `compare-front.jpg` puts the original and the front render side by side. The upstream `project-landmarks.py` re-projects the landmark world positions read from the running world, and both projections are compared with `references/paris/anchors.json`.
2. **Walks.** One continuous recording becomes `walks.mp4`, trimmed to the two walks. Each route starts with a real R press and then runs the plan's steps using real input only:
   - held keys (`{"hold": ["KeyW"], "ms": 4000}`)
   - Q/E turns
   - mouse drags (`{"drag": [dx, dy], "ms": 700}`)
   - stops (`{"wait": 500}`)
   - optional mid-route stills (`{"snapshot": "name"}`)

   A route may also carry `"end_region": {"centre": [x, z], "radius": metres}`. After the real inputs, the measured end position is checked against it. Outside the region, the walk phase still writes the full end pose, endpoint image and video, then the run is marked `incomplete` with a diagnostic (measured X/Z, distance, start, straight-line distance) in `capture.json` `failure`. Each checked route records `end_region` with `distance_m` and `inside`.

   Nothing moves the camera between endpoints by script. The endpoint JPEG and pose, the requestAnimationFrame intervals and the viewer's own frame statistics are recorded.
3. **Mobile (emulated).** The public page, not review mode, loads at 390 × 844 CSS with DPR 3, touch and a mobile user agent in desktop Chrome. Every file is named `mobile-emulated-*` and `capture.json` labels the method. A one-finger hold on the pad is followed by a touch drag on the stage, then pad plus second-finger drag together. Then it taps Compare (screenshot), closes the dialog and taps Reset view. Touch goes through CDP `Input.dispatchTouchEvent`, the browser's normal touch path. While any contact is down, passive touch listeners and requestAnimationFrame measure frame intervals (sample count, active seconds, mean fps, p50/p95 ms) into `mobile.touch_frames`, labelled desktop Chrome touch emulation. The public page gets no review API and no injected camera controls. Route snapshots also store the viewer's landmark readings, and `capture.json` holds repo-relative paths only. The output includes `mobile.mp4` and raw grey-level differences from the initial screenshot. Those differences are numbers, not a verdict.

### Editing the plan

`tools/capture/paris.json` is the only thing to edit when tuning routes. After looking at the real geometry, adjust the hold durations and turns until each endpoint shows what the route is meant to show, then run again. Reference rates: walking 2.7 m/s, Q/E 90°/s, mouse drag π per 800 px (drag right turns left, drag down looks up).

The runner refuses a plan in these cases:

- fewer than two routes
- R inside a route
- unknown keys
- a route longer than `limits.max_route_seconds`
- walks longer than `limits.max_walk_video_seconds`

The whole run is also bounded by `--max-minutes` (default 8). With the current plan it takes about a minute and writes about 3 MB.

### Output (`--out`)

| File | Contents |
| --- | --- |
| `dir-{front,left,right,back,up,zenith}.jpg` | fixed-position directions at 960 × 745 (`--size native` for 1686 × 1309) |
| `compare-front.jpg` | original and front render, both whole |
| `ROUTE-ID.jpg`, `SNAPSHOT.jpg` | route endpoints and mid-route stills |
| `walks.mp4` | both walks in one clip, H.264 |
| `mobile-emulated-*.jpg`, `mobile.mp4` | public mobile UI under emulation |
| `capture.json` | poses, projections, browser errors, frame timings, cold transfer, GPU/browser/git revision |
| `manifest.skeleton.json` | evidence entries with `inspected: false`, `passed: null` and empty observations |

The skeleton fails validation on purpose. Copy its entries into `evidence/paris/manifest.json`, open every image and both videos, and write what you saw. Set `inspected` and `passed` yourself, then run the validator. The runner never marks anything inspected or passed.

### Options

- `--size native`: 1686 × 1309 viewport.
- `--browser chromium`: use Playwright's Chromium instead of installed Chrome.
- `--headless`: recorded in `capture.json`. On an Apple-silicon Mac, headless Chrome still reported the Metal GPU in testing.
- `--skip-mobile`: skip the mobile context.
- `--dist DIR`: serve a different build.
- `--manifest-dir`: folder the skeleton paths are relative to. Default: the parent of `--out`.

Do not click into the browser windows while they run. The viewer releases keys on window blur.

If the world fails to load, the runner still writes `capture.json` with `status: "incomplete"`, the reason and the browser errors, and exits 1.

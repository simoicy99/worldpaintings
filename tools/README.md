# Tools

| Command | Purpose |
| --- | --- |
| `python3 tools/validate.py MANIFEST [--require-passed]` | Pinned upstream evidence checks plus local evidence-file and lighting gates |
| `python3 tools/test_validate.py` | Validator tests (synthetic images), including the unchanged upstream suite |
| `PY tools/capture/capture.py PLAN-OR-WORLD [--out DIR] [--url BASE]` | Browser capture for any world: directions, two real-input walks, real public desktop and phone UI, raw JSON |
| `python3 tools/test_capture.py` | Capture harness tests (sizes, URLs, plan rules, walk checks, clean-shot checks; no browser) |
| `python3 tools/side_by_side.py RENDER OUT [--world ID]` | Original and render side by side, both whole, same height, landscape or portrait |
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
$PY tools/capture/capture.py paris                      # plan tools/capture/paris.json, output evidence/paris/capture
$PY tools/capture/capture.py tools/capture/paris.json --out evidence/paris/capture   # the same, spelled out
$PY tools/capture/capture.py bedroom --url http://localhost:5173/                    # a site that is already running
$PY tools/capture/capture.py --commands                 # regeneration command of every world
```

One run captures one world. The world is the plan's `"world"` id (default: the file name). Everything that differs between paintings is read from files, never assumed:

| What | Where it comes from |
| --- | --- |
| Painting size, aspect, landscape or portrait | the pixels of `public/art/<world>/original.jpg`. `source.json` and `anchors.json` sizes must agree with it, or the run records a failure |
| Desktop viewport | `--size`: `960` (default) is a 960-pixel long side, `native` is the original's pixel size, `long:N`, `width:N`, `height:N`. The other side follows the exact painting aspect, so portrait works the same way |
| Comparison caption | `references/<world>/source.json`: `comparison_label` if written, else `comparison_title` (or `title`) + museum + accession + rights. The plan may add `comparison_title` or a full `original_label`. Paris keeps its built-in caption when there is nothing else |
| `sky_mode` | the plan: `outdoor`, `interior` or `canopy`. Required for every world except Paris (outdoor) |
| Page URLs | `<base>?world=<id>` (public) and `<base>?world=<id>&review=1` (diagnostic). The base is the local `dist/` server, or any `--url`, including a sub-path such as a GitHub Pages address |

### Regeneration commands

| World | Command | Plan and expected `sky_mode` |
| --- | --- | --- |
| paris | `$PY tools/capture/capture.py paris --out evidence/paris/capture` | `tools/capture/paris.json` (exists, `outdoor`) |
| vermeer | `$PY tools/capture/capture.py vermeer --out evidence/vermeer/capture` | `tools/capture/vermeer.json`, `interior` |
| hiroshige | `$PY tools/capture/capture.py hiroshige --out evidence/hiroshige/capture` | `tools/capture/hiroshige.json`, `outdoor`; portrait |
| bedroom | `$PY tools/capture/capture.py bedroom --out evidence/bedroom/capture` | `tools/capture/bedroom.json`, `interior` |
| giverny | `$PY tools/capture/capture.py giverny --out evidence/giverny/capture` | `tools/capture/giverny.json`, `canopy` |

Only the Paris plan exists in this change. The other plans carry each world's own route data and belong to whoever builds that world; the harness refuses a missing plan with the path it expected. Add `--size native` for the native-size set, `--url` for a running site, `--skip-mobile` or `--skip-public` while iterating on routes.

The runner serves `dist/` from its own local static server and counts every byte sent, so the cold-load transfer is measured on the same origin. With `--url` it serves nothing and the cold-load numbers come from the browser's Resource Timing only (the server may compress). It then drives installed Google Chrome, headed by default to use the real GPU. Each pass uses a separate browser context with an empty cache:

1. **Directions** (diagnostic page). The runner waits for `__paintingReview.ready()` and for `#stage[data-status="ready"]`, presses R, and checks that the page really shows the requested world: at least one landmark name of the scene must be an anchor id in `references/<world>/anchors.json` (a build that ignores `?world=` fails here, not later). `setLook` then rotates in place to the plan's directions. Always: `front`, `left`, `right`, `back`, `up` (pitch of at least 55, as the validator requires). `outdoor` and `canopy` also get `zenith` (pitch of at least 75; a default of 84 is added when the plan has none). `canopy` also gets `upper-connection`, where the canopy meets the structure that holds it: set its `yaw_offset` and `pitch` in the plan's `directions`. A default (0, 40) is added if the plan says nothing, flagged `defaulted` in `capture.json` and `defaulted_directions`, because only the world's author knows the angle. `compare-front.jpg` puts the original and the front render side by side with the museum caption. The upstream `project-landmarks.py` re-projects the landmark world positions, compared with `references/<world>/anchors.json`.
2. **Walks** (diagnostic page). One continuous recording becomes `walks.mp4`, trimmed to the two walks. Each route starts with a real R press and then runs the plan's steps using real input only:
   - held keys (`{"hold": ["KeyW"], "ms": 4000}`)
   - Q/E turns
   - mouse drags (`{"drag": [dx, dy], "ms": 700}`), checked first to start on the look surface and not under a control
   - stops (`{"wait": 500}`)
   - optional mid-route stills (`{"snapshot": "name"}`)

   Nothing moves the camera between endpoints by script. After each hold or drag the runner reads the position (`routes[].trace`). Three facts are measured and any of them fails the run, after everything else is still captured:
   - **Blocked walking.** A hold of at least 0.25 m expected travel (2.7 m/s) that covers less than `limits.obstruction_ratio` (default 0.35) of it is recorded as an obstruction with the position and `canStand`. The harness does not route around walls and does not teleport. Change the route or the world, or mark a step `"expect_obstruction": true` when the wall is the point.
   - **Reached regions.** Every route declares `end_region` (`centre` `[x, z]`, `radius` in metres). The measured end must be inside it and outside the other route's region. Declared regions may not overlap. `limits.require_end_regions: false` waives the declaration (not the distinctness checks below).
   - **Distinct movement.** Each route must move at least `limits.min_travel_m` and the two endpoints must be at least `limits.min_endpoint_separation_m` apart. Both default to 0.3 m, the upstream validator's own floor. Nothing assumes a street-sized world: a one-metre path in a bedroom passes, a plan can only raise the floors.
3. **Public desktop** (public page, no review API, `--desktop-viewport`, default 1440 × 900). The real page with the real keyboard and mouse: the initial screen, W and E key holds, Compare opened and closed, the original inspector opened and closed, and Reset. These are real screenshots and show the page's own controls.
4. **Mobile, public page** (emulated). 390 × 844 CSS, DPR 3, touch, mobile user agent, in desktop Chrome. Every file is named `mobile-emulated-*` and `capture.json` labels the method. A first real touch reveals the pad if it is hidden. Then: a pad hold, a one-finger drag, pad and second finger together, tap Compare, tap the original, tap Reset. Each control is looked up by selector, must be visible and inside the viewport (the pad may appear only after a touch), and is never tapped at a guessed place. Touch goes through CDP `Input.dispatchTouchEvent`. `mobile.two_touch_proof` is raw evidence from passive page listeners, not a pixel difference: frames with two live contacts, two distinct pointer ids, one landing on `#joystick`, the other on `#stage-view`. `genuine_two_touch` must be true or the run fails. `mobile.touch_frames` holds frame intervals while a contact is down.
5. **Mobile readings** (diagnostic page with `joystick=1`). The same gestures with the camera read after each one: the pad moved it (`joystick_moved_m`), the drag turned it, and during the held pad the second finger turned it while it kept moving (`together_*`). If the diagnostic page does not show the pad, the pass records `status: skipped` and the reason. Any movement above 0.05 m counts, because a small room can wall the pad in after a metre. When a gesture hits a wall the failure says so. Point `mobile.joystick_vector` and `mobile.together_vector` (each `[x, y]` in pad units, up is `[0, -1]`) at open floor in the plan.

### Clean evidence and real screens

Every image at the painting's aspect (`dir-*.jpg`, route endpoints, snapshots, therefore `compare-front.jpg`) is **the clean scene**. It is read from the WebGL canvas itself in the same task as an in-place re-render, so the HUD, pad, caption, thumbnail and dialogs cannot be in it. The runner refuses a canvas that is blank or whose aspect differs from the painting by more than 1%. `capture.json` records `clean_capture`, the diagnostic page's overlay audit (`page_overlays_diagnostic`) and, per image, `source: "webgl canvas"`. The re-render uses the pose just read, rounded to 0.001 degree in yaw and pitch; position is untouched.

The public desktop and mobile images are the opposite on purpose: real page screenshots, controls included. No tool crops or composites them.

### Markup contract

The selectors live in `SEL` at the top of `capture.py`. They match the fullscreen stage markup and never depend on the gallery or the page layout:

| Purpose | Selector |
| --- | --- |
| World open | `#stage[data-status="ready"]` |
| Look surface | `#stage-view` |
| Walk pad | `#joystick` |
| Compare | `#open-compare`, dialog `dialog#compare[open]`, close `dialog#compare [data-close]` |
| Original inspector | first visible `[data-open-original]`, dialog `dialog#original[open]`, close `dialog#original [data-close]` |
| Reset | first visible `[data-reset]` |
| Touch seen | `.has-touch` on `<html>` (recorded, not required) |
| Review API | `window.__paintingReview` (`ready`, `read`, `setLook`), only with `review=1` |

A control that is not visible, not inside the viewport, or covered is a recorded failure, never forced. Both the desktop and the phone passes look up controls this way, so a layout that hides Compare on a phone shows up as a failure with its viewport.

### Editing the plan

`tools/capture/<world>.json` is the only thing to edit when tuning routes. After looking at the real geometry, adjust the hold durations and turns until each endpoint shows what the route is meant to show, then run again. Reference rates: walking 2.7 m/s, Q/E 90°/s, mouse drag π per 800 px (drag right turns left, drag down looks up). Plan keys:

```json
{
  "world": "giverny",
  "sky_mode": "canopy",
  "comparison_title": "Claude Monet, The Japanese Footbridge, 1899",
  "directions": [
    { "view": "front", "yaw_offset": 0, "pitch": "start" },
    { "view": "left", "yaw_offset": 90, "pitch": "start" },
    { "view": "right", "yaw_offset": -90, "pitch": "start" },
    { "view": "back", "yaw_offset": 180, "pitch": "start" },
    { "view": "up", "yaw_offset": 0, "pitch": 62 },
    { "view": "zenith", "yaw_offset": 0, "pitch": 84 },
    { "view": "upper-connection", "yaw_offset": 20, "pitch": 38 }
  ],
  "limits": { "min_travel_m": 0.3, "obstruction_ratio": 0.35 },
  "routes": [ { "id": "route-1-name", "purpose": "...", "end_region": { "centre": [0, -3], "radius": 0.8 }, "steps": [] } ],
  "mobile": { "joystick_vector": [0, -0.85], "together_vector": [0, -0.85] }
}
```

`comparison_title`, `original_label`, `original`, `anchors`, `desktop.viewport` and the `mobile` tuning keys (`viewport`, `device_scale_factor`, `drag_px`, `drag_ms`, `joystick_ms`, `together_ms`) are optional. The runner refuses a plan in these cases:

- no explicit `sky_mode` (except Paris)
- fewer than two routes, or a route without a valid `end_region`, or overlapping regions
- R inside a route, unknown keys, a hold without `ms`
- a route longer than `limits.max_route_seconds`, or walks longer than `limits.max_walk_video_seconds`
- `left`, `right`, `back` that are not about ±90° and 180°, `up` below 55°, `zenith` below 75°

The whole run is bounded by `--max-minutes` (default 12). A failed phase is recorded in `capture.json` (`failures`) and the other phases still run. The exit code is 1 and the status `incomplete` whenever there is any failure, so a blocker is never green.

### Output (`--out`, default `evidence/<world>/capture`)

| File | Contents |
| --- | --- |
| `dir-{front,left,right,back,up}.jpg`, `dir-zenith.jpg`, `dir-upper-connection.jpg` | clean scene at the painting's aspect, from the fixed reset position (zenith for `outdoor` and `canopy`, upper-connection for `canopy`) |
| `compare-front.jpg` | original and front render, both whole, with the museum caption |
| `ROUTE-ID.jpg`, `SNAPSHOT.jpg` | route endpoints and mid-route stills, clean |
| `walks.mp4` | both walks in one clip, H.264, real screen |
| `public-desktop-*.jpg` | real public page at a normal desktop size: initial, walked, compare, original, reset |
| `mobile-emulated-*.jpg`, `mobile.mp4` | real public mobile page under emulation: initial, joystick, drag, together, compare, original, reset |
| `capture.json` | world, URLs, viewport and painting size, poses, projections, route traces, reached regions, two-touch proof, mobile readings, browser errors, failures, frame timings, cold transfer, GPU/browser/git revision |
| `manifest.skeleton.json` | evidence entries with `inspected: false`, `passed: null` and empty observations; `sky_mode` set from the plan |

The skeleton fails validation on purpose. Copy its entries into `evidence/<world>/manifest.json`, open every image and both videos, and write what you saw. Set `inspected` and `passed` yourself, then run the validator. The runner never marks anything inspected or passed. The full-page mobile screenshot of the older harness is gone: the stage fills the viewport and the page does not scroll.

### Options

- `--size native|960|long:N|width:N|height:N`: desktop viewport at the painting's exact aspect.
- `--url BASE`: use a running site instead of `dist/`. `--dist DIR` serves a different build.
- `--desktop-viewport WxH`: viewport of the public desktop pass.
- `--browser chromium`: use Playwright's Chromium instead of installed Chrome.
- `--headless`: recorded in `capture.json`. On an Apple-silicon Mac, headless Chrome still reported the Metal GPU in testing.
- `--skip-mobile`: skip both phone passes. `--skip-public`: skip the public desktop pass.
- `--manifest-dir`: folder the skeleton paths are relative to. Default: the parent of `--out`.
- `--commands`: print the regeneration command of every world.

Do not click into the browser windows while they run. The viewer releases keys on window blur.

If the world fails to load, the runner still writes `capture.json` with `status: "incomplete"`, the reason and the browser errors, and exits 1.

### Side by side

```bash
python3 tools/side_by_side.py RENDER.jpg OUT.jpg --world bedroom
```

`--world` reads the original path and the caption from `public/art/<world>/original.jpg` and `references/<world>/source.json`. Both images stay whole and are scaled to one height; portrait pairs work the same way. If the two aspects differ by more than 1% it refuses rather than compare different crops.

### Tests

```bash
python3 tools/test_capture.py     # no browser needed; Pillow only
```

# Gallery and shared viewer

Three.js + TypeScript + Vite. `npm run dev` · `npm run typecheck` · `npm run build` (type check, then `dist/`, relative base `./`) · `npm run preview`.

| File | Role |
| --- | --- |
| `index.html`, `src/styles.css` | gallery markup, world overlay, dialogs; one design (the old single-painting page is gone) |
| `src/main.ts` | gallery rendering, search and artist filter, routing and history, world overlay, dialogs |
| `src/catalog.ts` | the catalogue: core worlds, validated rows from `src/catalog-additions.json`, the external benchmark; `WorldId`; search |
| `src/catalog-additions.json` | museum data for further works, supplied by the coordinator (data only; see Collection) |
| `src/studio/ui.ts` | the create page (`?create=1`): title search results, file choice and drop, progress, the list of worlds kept here |
| `src/studio/search.ts`, `src/studio/sources/` | title search over open collections (loaded when a search is made) |
| `src/studio/library.ts` | checks and prepares a picture (type sniffing, size limits, EXIF orientation, 2048 px copy and thumbnail); matches a result to a curated world |
| `src/studio/storage.ts` | IndexedDB records for created worlds, with a per-tab fallback |
| `src/studio/depth.ts`, `src/studio/inference/` | on-device depth (Depth Anything V2 Small, plus the optional U²-Net-P foreground mask; ONNX Runtime Web, in a worker) |
| `src/studio/geometry/` | shapes from a picture and its depth; the geometric depth fallback |
| `src/world.ts` | `WalkableWorld` contract; code-split scene registry |
| `src/viewer.ts` | renderer, camera, walking, jumping, collision, loop, load/unload |
| `src/controls.ts` | keyboard, drag look, touch joystick, Jump button (all rates, including the jump, are defined here) |
| `src/views.ts` | the three named entry views and the check that a world can stand there |
| `src/review.ts` | `window.__paintingReview` (only with `?review=1`) |
| `src/diagnostics.ts` | frame timer, scene summary, GPU cleanup |

## Routes

| URL | Shows |
| --- | --- |
| `./` | Gallery |
| `?world=<id>` (any catalogue id: the five core ids `paris`, `bedroom`, `vermeer`, `hiroshige`, `giverny` and every id in `src/catalog-additions.json`, 45 in total; the first 25 were the earlier release) | That world, full window. A work whose scene is not in the build is not listed in the gallery, but its direct link still opens its original full window with the status *This world is not open yet. Its original is here to look at.* (no Reset/Compare; **View the original** and **Gallery** work) |
| `?world=Paris` (other case, stray spaces) | That world; the address is rewritten to the exact id |
| `#paris` (legacy) | Paris; the address is rewritten to `?world=paris` |
| `?review=1` | Paris in review mode (backwards compatible) |
| `?review=1&world=<id>` | That world in review mode |
| `?world=<unknown>` | Gallery; the address is rewritten to `./` |
| `?world=socrates&view=right-aisle`, `?world=card-players&view=blue-coat`, `?world=madame-x&view=profile` | That world opened at a named, previously walked viewing place instead of the painter's start. These three are the only named views, each bound to its own world (`src/views.ts`). The pose is copied from a recorded walk, and the viewer opens there only if the built world can stand at it and its ground and eye height still agree; otherwise it opens at the ordinary start. An unknown name, another world's name, or `view` without a world is dropped and the address is rewritten. A world beats `?studio` and `?create` when combined |
| `?create=1` | The create page |
| `?create=1&q=<title>` | The create page with that title searched on arrival (the query is trimmed and cut to 200 characters; submitting the form rewrites `q` in place) |
| `?studio=<id>` (`s-` plus ten lower-case letters or digits) | A world created in this browser. A well-formed id this browser does not have opens the create page with a notice; a malformed id opens the create page |

**Named views.** A named view only decides where a visitor stands when the world opens. Walking, jumping and touch carry on from there. **Reset** and **R** still return to the painter's start pose, and **Compare** still shows the start pose and puts the visitor back where they were. The name is not kept after the world is ready, so Back, Forward and the gallery never carry it to another world, and a Gallery card link has no `view`. There is no teleport in `window.__paintingReview`. `node tools/test_named_views.mjs` checks the lookup and the standing test without a browser.

Entering a world from the gallery pushes a history entry, so browser Back returns to the gallery at the same scroll position with focus on the work just left. Forward re-enters. The on-screen **Gallery** button and **Esc** do the same as Back. On a deep link they push the gallery instead. Other parameters (`joystick`, `dpr`) are kept across routes. The gallery route drops `review`. Entering a created world from the create page pushes a history entry too, and Back returns to the create page with focus on that world.

## Loading and the gallery budget

The gallery entry chunk contains the catalog, search, routing and the overlay logic. It has no three.js. `./viewer` (three.js), `./review` and the active scene are dynamic imports that load when a world first opens. The renderer is created once and reused. Leaving a world calls `viewer.unload()`: in-flight loads are discarded, `world.dispose()` runs and every geometry, material, texture and shadow map is released. Route changes carry a token, so a fast Back/Forward or a double click only builds the last world requested. A superseded scene is disposed when it arrives.

While a world loads, `#stage-poster` shows the original fitted exactly where the starting view appears. On error the poster and source stay up with **Try again**, **View the original** and **Gallery**. When WebGL is unavailable the same state appears without retry.

## Scene registry

`src/world.ts`:

- Paris: static-path `import('./scenes/paris/index')`, export `createParisWorld`. Type check and build fail if it is missing.
- Others: `import.meta.glob('./scenes/*/index.ts')`, export `createWorld(scene)`. Each module is its own chunk.
- `hasScene(id)` is decided at build time. The gallery lists only works with a scene; a direct link to one without shows the original with the status above (`MissingSceneError`, no retry). A module without the expected export fails with a message naming the file and export.

## Scene contract

`createWorld(scene: THREE.Scene): WalkableWorld | Promise<WalkableWorld>` (interface in `src/world.ts`).

- Metres. Yaw 0 looks toward −Z, positive yaw turns left, positive pitch looks up (Three.js camera, Euler `YXZ`). `start.yaw`, `start.pitch` and `start.fov` (vertical) are in degrees.
- `start.aspect` should equal the width / height of `public/art/<id>/original.jpg`. Compare crops the render to `start.aspect` and shows it in a frame with the original image's proportions.
- Eye height = `start.position[1] − groundY(start x, z)`, kept constant. The camera eases over changes in `groundY` (rate 14/s). R snaps exactly to the start pose, on the ground.
- A jump lifts the camera above that walking height and never changes it (see Jumping). Nothing new is required of a scene: `canStand` still decides every horizontal step, in the air too, so railings and walls hold.
- The scene owns fog, background, lights and materials. The renderer uses `SRGBColorSpace` output, `NoToneMapping` and `PCFShadowMap` (soft in three r187; use `light.shadow.radius`).
- `dispose()` is called on unload, then the scene graph is disposed. `canStand`/`groundY` exceptions are caught (logged once) and treated as blocked.

**Framing.** The world fills the window (`position: fixed`, no Fullscreen API request). The start crop is fitted whole: the vertical fov is `start.fov` when the window is at least as wide as `start.aspect`. When it is narrower, the fov is widened to keep the same horizontal field. A portrait painting on a wide screen therefore shows the scene beside the painted area, and a landscape on a phone shows it above and below.

## Visible controls in a world

| Place | Control |
| --- | --- |
| Top left | **Gallery** (back; icon only on phones), title plate with artist and date |
| Top right | **Compare**, **Reset**, **Turn around**. Hidden until the world is ready |
| Bottom right | The original (click to enlarge). **Hide** collapses it to an **Original** button, and the choice is kept for the session |
| Bottom left | A short tap or click and key guide, which can wrap (includes **Space** jump). On touch, a short pad hint sits above the pad |
| Lower left (touch) | Walk pad |
| Bottom, left of the original (touch) | **Jump**, a round button level with the pad, shown whenever the pad is |

Original dialog: fit to window or **Actual size** (or click the image at a point to zoom there; mouse drag pans), with the full credit, museum link, extra sources (the Paris study, the Hiroshige full sheet) and the note on what is imagined. Compare dialog: drag across the image or use the slider.

Overlays are `pointer-events: none` except their buttons, so drags anywhere else reach the scene. All buttons and the pad are at least 44 × 44 CSS px on touch.

## Controls

| Input | Action | Rate |
| --- | --- | --- |
| W / S, up / down arrows | walk forward / back; diagonals normalised | 2.7 m/s |
| A / D | sidestep left / right; diagonals normalised | 2.7 m/s |
| Mouse/pen drag | look ("grab the scene": drag right turns left, drag down looks up) | π rad per 800 CSS px |
| Touch drag | look | π rad per 500 CSS px |
| Q / E, left / right arrows | turn left / right | 90°/s |
| T, or the **Turn around** button | turn around in place (180°, view levelled, never moves) | — |
| Page Up / Page Down | look up / down | 60°/s |
| Space | jump (only from the ground; one jump per press, held keys and auto-repeat never jump again) | peak 0.6 m, about 0.53 s in the air |
| Jump button (touch) | jump on finger down. It cancels only a look finger's tap, not a step already under way | same |
| Click or tap on the stage | step toward that point. A press counts only if it lifts within 8 px and 350 ms, with no keys, pad, second finger or dialog involved. Walls and obstacles block it | 1.25 m over 0.5 s, easing out |
| R | reset to the exact start crop | — |
| Esc | close the open dialog, otherwise return to the gallery | — |
| Touch pad (lower left) | walk; works together with a second-finger drag look | 2.7 m/s at full deflection, 12% dead zone |

Pitch is clamped to ±89°. Each frame's time step is capped at 0.1 s, and movement is checked in sub-steps of at most 5 cm. A blocked step tries the dominant axis, then the other, so you slide along walls. All keys, drags and the pad are released on window blur, tab hide, ⌘ press and when a dialog opens. Keys are ignored while typing or while a dialog is open. Space keeps its own meaning on a focused button, link or form control (it presses **Reset**, **Hide** and so on) and jumps only when focus is on the scene or the page. In the gallery, `Controls.setEnabled(false)` hands the keys back to the page, so arrows and Space scroll.

### Jumping

- `JUMP_APEX_METRES = 0.6` and `JUMP_GRAVITY = 17 m/s²` (`src/controls.ts`); take-off speed is `√(2gh)` ≈ 4.5 m/s. Each frame is integrated in closed form (`offset += v·dt − ½g·dt²`), so the peak and air time do not depend on frame rate (the 0.1 s step cap still applies).
- The jump is an offset above the walking eye. The walking eye keeps easing over kerbs, stairs and the Hiroshige deck during a jump, so steps and landings never pop, and a landing is exactly `offset = 0`, `velocity = 0`. Eye height, the start crop, Compare (always rendered from the grounded start pose) and the framing are unchanged.
- A press counts only on the ground. A press in the air is dropped, not saved for landing, and a press made while a world is still opening is discarded at ready.
- R, leaving a world, opening another and every load return to the ground with no pending press; the jump count restarts per world.
- Headroom: at take-off, and again after each 10 cm of travel in the air, one upward ray from the walking eye tests the meshes whose bounds cover that spot (visible, depth-writing, under 40 000 triangles; rain lines, mist and terrain-sized meshes are skipped). The eye stays 0.3 m below the first hit: a lower ceiling gives a lower, still smooth arc, and below 8 cm of headroom a press does nothing. In the built rooms the full 0.6 m fits (Arles eye 1.25 m under a ceiling of about 2.2–2.4 m with joists, Delft eye 1.2 m under beams at 2.65 m). Pixel ratio is capped at 2, or 1.5 on coarse-pointer devices.

## Stable selectors

Kept: `#stage` with `data-status` (`idle | loading | ready | error`), `#stage-view`, `#joystick`, `#open-compare`, `dialog#compare` (and its `[data-close]`), `[data-reset]`, `.has-touch` on `<html>`, `window.__paintingReview`, `#retry`, `dialog#original`.

New: `#gallery`, `#search`, `#artist` (artist filter), `#collection-count`, `.work-<id> .work-link` (gallery cards), `#back`, `#source`, `#source-hide`, `#source-show`, `#stage-poster`, `#world-title`, `#jump` (touch Jump button, shown with the pad, also with `?review=1&joystick=1`).

Gone from the gallery: `#search-query` (the empty state is now one line, `#search-empty-text`), `.work-museum` and the visible `.work-desc` (the description is screen-reader text on the card and appears in the original's credits).

Removed with the old page: `#expand`, `#collapse`, `#open-collection`, `dialog#collection`, `#collection-search`, `.rail`.

**For capture tooling.** The site root is now the gallery. A public world page is `?world=paris` (no review API there). Wait for `#stage[data-status="ready"]` as before. `[data-reset]` (one visible button) and `#open-compare` are in the top-right group. `?review=1` still opens Paris with the API and no chrome.

## URL toggles

| Param | Effect |
| --- | --- |
| `?review=1` | Hides all world chrome; stage = canvas = exact viewport; installs `window.__paintingReview` for the active world |
| `?joystick=1` | Always show the touch pad and the Jump button (also in review mode, to drive touch routes while reading the state) |
| `?dpr=N` | Override the pixel ratio cap |

## `window.__paintingReview` (review mode only)

```ts
__paintingReview.version          // 1
__paintingReview.status           // 'idle' | 'loading' | 'ready' | 'error'
__paintingReview.loaded           // status === 'ready'
await __paintingReview.ready()    // resolves with read() when ready; rejects on load error
__paintingReview.read()           // snapshot, below
__paintingReview.setLook(yawDeg, pitchDeg) // rotate in place only, renders immediately, returns read()
```

The API is installed once the viewer module has loaded, a few milliseconds after the page starts. Wait for `window.__paintingReview`, then `ready()`.

`read()` returns plain JSON:

```ts
{
  status, error,                         // error message or null
  position: [x, y, z],                   // camera (eye) position, metres (includes any jump)
  yaw, pitch,                            // degrees, convention above
  fov,                                   // vertical fov in use (after fitting)
  eyeHeight, ground: { y, canStand },    // at the current x, z; eyeHeight is the walking height, unchanged by jumps
  jump: { grounded, offset, velocity,    // read-only; position[1] includes offset
          apex, jumps, headroom },       // apex 0.6; jumps since load; last headroom probe (m) or null
  start,                                 // copy of world.start
  canvas: { cssWidth, cssHeight, pixelWidth, pixelHeight, pixelRatio, aspect },
  landmarks: [{
    name, world: [x, y, z],              // world position of the Object3D
    uv: [u, v],                          // top-left normalised on the canvas
    frameUv: [u, v],                     // same, within the centred start.aspect frame
    inFront, onCanvas,
  }],
  renderer: { drawCalls, trianglesDrawn, geometries, textures, programs }, // last frame
  scene: { objects, meshes, instancedMeshes, triangles, materials, textures,
           lights: { [type]: n }, shadowCastingLights, shadowCastingMeshes,
           fog, background, bounds: { min, max } },  // computed once at load
  frames: { frames, sampleSize, fps, intervalMs, renderCpuMs, longFrames },
           // last 240 frames; {mean,p50,p95,max}; render time is CPU only
  loadMs,
}
```

`uv` follows the same convention as `vendor/painting-3d-world/scripts/project-landmarks.py`. At the start pose, `frameUv` maps to painting coordinates whatever the viewport aspect.

Routes must use real input (keyboard, mouse, or touch via CDP `Input.dispatchTouchEvent` on the pad, stage and `#jump`). Existing routes press no Space and touch the stage away from the bottom row, so they replay unchanged. The API stays at `version: 1`; `jump` is an added field. `setLook` is only for fixed directional captures (front/left/right/back/up/zenith) from one position.

## Collection and search

`src/catalog.ts` holds the five core worlds (Paris, Bedroom, Vermeer, Hiroshige, Giverny), then every valid row of `src/catalog-additions.json` in file order, then one external entry. The release has 45 worlds: 5 core and 40 additions, which is 44 paintings and the Hiroshige woodblock print. The 44 include a pair of folding screens shown from one screen (Kōrin, `eight-bridges`) and a painted manuscript folio (`govardhan`, credited to a *Mughal court workshop (artist unrecorded)*, a descriptive label because the Met record lists no named artist). The first 25 were an earlier release, and their review is still dated to it. All 45 have scenes and evidence (`evidence/collection-45/acceptance.json`). Each work has a title, aliases, artist, date, museum, object and accession numbers, a medium, a credit line, a museum link, a one-sentence description, the fitted source size and a note on what is imagined (core worlds may also have an uncropped sheet and further links).

**Additions.** `src/catalog-additions.json` is data supplied by the coordinator from official museum metadata: `{id, title, aliases, artist, date, museum, museumIds, keywords, description, medium, credit, href, size, note}[]`. Do not edit its rows here. The `href` of every row is unique, and each `id` is its public link: `?world=<id>`. Each row is validated at load: `id` must be a lower-case slug not already taken, and the strings, string lists, an `https` `href` and an integer `[width, height]` `size` must be present (`aliases`, `museumIds` and `keywords` may be missing and default to empty; a missing `note` gets the standard one). A bad row is left out with a console error naming the row and the problem; the rest of the gallery is unaffected. An empty `[]` is valid. Art for an addition goes in `public/art/<id>/original.jpg` (the fitted image whose pixel size is `size`) and `thumb.webp`.

**Ids.** `CoreWorldId` is the literal union of the five core ids. Additions get a branded `AddedWorldId` that only validation can produce, and `WorldId = CoreWorldId | AddedWorldId`. `isWorldId` / `parseWorldId` are the only ways to turn a string into a `WorldId`, so routes, history state and asset paths cannot carry an unknown id.

**Without a scene.** A catalogue row whose `src/scenes/<id>/index.ts` is not in the build is kept as data only: it is not shown, counted, searched or offered in the artist list, and nothing stands in for it. Its direct link still works (see Routes). When its scene module lands, it appears in the gallery with no catalogue change.

## Create a world

`?create=1` loads `src/studio/ui.ts` on demand; the gallery entry chunk only knows the route. `src/main.ts` owns routing and the shared stage. The create page never builds geometry itself: once a picture is prepared and kept, it asks `main.ts` to open `?studio=<id>`, where the shared `Viewer` loads `./studio/image-world` (also on demand). Controls, Compare, Reset, the jump and the framing are those described above.

**Entrances.** The gallery masthead link (`#create-link`), the empty-search line (`#search-create`, which carries the typed query) and **Use a picture of your own** in that line, which prepares the chosen file on the create page straight away.

**Title search.** Submitting the form searches the sources in `providers` in `src/studio/search.ts`, in parallel with timeouts, a short cache and a circuit breaker per provider. Two are local: a lookup of 11 famous works whose downsampled images ship in `public/studio-search/recognized/` (`sources/recognized.ts`; one is a NASA photograph), and the National Gallery of Art index in three shards (`sources/nga-index.ts`). Two are remote: the Art Institute of Chicago and Wikimedia Commons. Only the query text is sent, and only to the two remote ones. Results are checked and cut to 24 (`sanitise` in `ui.ts`) and need an `https` image URL, a source and an id. Each shows its source link and credit. A result is compared with the curated worlds (`curatedMatch` in `library.ts`): the same museum object (object page, API record or object number at the same museum) is labelled as the one behind an authored world, with **Walk the authored world** first. The same title and artist is only reported as related, because artists painted versions. The images are fetched with `fetchPicture`: `https` only, cors mode, no credentials, no referrer, 50 MB limit. Wikimedia Commons results are limited to free licences, and the Art Institute of Chicago to works it marks public domain. A host that does not allow cross-origin image use is reported as unreachable.

**Own pictures.** `preparePicture` recognises the file by its first bytes, not its name or type, reads its size from the header before decoding, rejects cut-off JPEG, PNG and WebP, applies EXIF orientation, fits the long side to 2048 px on a paper-coloured background, writes WebP (JPEG where the browser cannot) at quality 0.9, and makes a 480 px thumbnail. Limits: 50 MB, 120 MP (64 MP with a coarse pointer), at least 32 px, at most 8:1. Messages are written to be shown. HEIC, AVIF and TIFF are recognised but are only read where the browser can decode them. One preparation runs at a time, can be cancelled (**Cancel**, Esc), and retried.

**Keeping.** `storage.ts` writes one record per world to IndexedDB `painting-worlds-studio`, store `worlds`: id, title, origin (`upload` or `search`), source credit for a search result, size, the prepared image and thumbnail, and the SHA-256 of the image. Records are validated when read, and a malformed row is skipped. If IndexedDB is unavailable, does not open within 4 s, or a write fails, the store falls back to memory mirrored to `sessionStorage`; the create page then says worlds last only while the tab is open. A `?studio=` link is **device-only**: it identifies a record in this browser profile and has no server behind it. Opening it elsewhere, after **Remove**, or after clearing site data shows the create page with *That world is not in this browser*. The same upload (same digest) or the same search result is reused rather than stored twice.

**Depth.** `estimateDepth` (`depth.ts`) runs only when a world is built. The model and runtime are fetched on the first request (about 42 MB: 27,258,801 bytes at `studio-model/depth-anything-v2-small/model_quantized.onnx` and 14,848,852 bytes of WASM emitted under `assets/`; pins and licences in `public/studio-model/THIRD_PARTY.md`), from the site first and from a pinned, hash-checked public copy if that fails. When depth is in hand, a second, optional request fetches U²-Net-P (4,574,861 bytes, `studio-model/u2netp/u2netp.onnx`, Apache-2.0) from the site only, on the same WASM runtime, for `DepthMap.saliency`. Its ONNX accepts only a 320 × 320 tensor, so that is the input on every device; the returned mask is resampled to a 320 px long edge (256 on touch or ≤4 GB devices). It has a further 45 s allowance cold, 15 s warm. If it fails or is rejected as flat, the depth is used without a mask. About 47 MB in all. Inference is single-threaded WASM in a module worker, input long edge 322 px (252 on touch or ≤4 GB devices), a stall limit of 45 s, 180 s for the first request and 60 s afterwards. The worker is released after 60 s idle. After two failures in a row it is skipped for two minutes. The promise never rejects: failure resolves `null`, and the world is then built from `geometry/fallback-depth.ts`, an image-aware ground-sky-object heuristic. Pixels never leave the device.

**What the geometry is.** A created world is inferred from one picture. Visible surfaces follow the estimated depth. Anything behind the picture’s edges or behind objects is imagined by the builder and is not read from the image. The first 45 worlds are separate, hand-written scenes (`src/scenes/<id>/`) with measured anchors and recorded walks; the credits dialog for a created world says it is a studio world and not one of those.

**Selectors.** `#create` and the ids in `index.html` (`#create-query`, `#create-submit`, `#create-choose`, `#create-file`, `#create-progress`, `#create-results`, `#create-library-list` …), `.keep` rows with `data-studio`, `.pick` rows for results, `#world-kind` (shown as *Studio world*) and `#stage-cancel` while a created world is being built.

**Not measured.** The creator has no recorded phone or physical-device run, no acceptance record and no review-index entry. `acceptance.json` covers the 45 curated worlds only.

## Gallery

The gallery lists the playable worlds (catalogue works with a scene in this build, in catalogue order) and, under **Elsewhere**, the credited external reference. Counts, the artist list, search and the empty state all work on that same list, so data for works still waiting for their scenes is never presented as available.

- **First screen.** The name, one line, a derived count (`<n> worlds to walk into`) and the finder, on open paper with no rules. At 1440 × 900 the first row of images starts about 180 CSS px from the top.
- **Grid.** Three equal columns on desktop, two below 1050 px, one below 640 px. Every card has the same 4:3 picture area; the work is shown whole at its own proportions, centred, with quiet paper (`--paper-2`) beside narrow portraits. No mat, frame, border or overlaid label; landscapes close to 4:3 nearly fill it.
- **Cards.** Image and caption are one link (one tap target on phones). The caption is the title (serif), artist and date, and the one-line description. Museum and credit line are in the original dialog.
- **Loading.** The first three cards load eagerly (the first two at high priority) and the rest lazily, from `thumb.webp` (680–820 px). The original replaces a thumbnail only when the card is drawn at under 1.25 image pixels per CSS pixel, and is the fallback when a thumbnail is missing.
- **Finding a work.** **Search** filters as you type; it ignores case and diacritics, and every word must match the title, aliases, artist, date, museum, object or accession number, or keywords (`ohashi`, `hiroshige`, `JP3174`, `1889`, `nga`, `met`, `monet giverny`). **Artist** is a native select of the artists on the list (alphabetical, with a count where there is more than one; hidden if there is only one). Both apply together. The live status reads `<shown> of <total>`; with nothing left, one line says what did not match and **Show every work** clears both. Esc in the search box clears it.
- *The Starry Night* (Vincent van Gogh, 1889, MoMA) is listed under **Elsewhere** as the external benchmark, counted separately from the 45 worlds. The live site informed the gallery presentation, parallax, movement, controls and reset; each original scene is compared to its own museum painting. It is credited as a world made and hosted by Rockeymen, and it opens https://painting3d.rockeymen.xyz/starry-night/?lang=en in a new tab. It has no thumbnail. It answers the search and the artist filter like any work.
- **Footer.** The colophon links *Sources and recorded walks* to the public review index, https://simoicy99.github.io/worldpaintings/review/ (published by the release tool).

## Adding a scene

A new work needs data, art, references and a scene module. Nothing in `src/main.ts`, `src/viewer.ts` or the gallery changes.

1. **Catalogue row.** The coordinator adds a metadata row with a new `id` to `src/catalog-additions.json` (fields above). The `id` is a lower-case slug. Without the row, a scene is not in the catalogue and the gallery does not list it.
2. **Art.** `public/art/<id>/original.jpg` (its pixel size equals the row's `size`) and `thumb.webp` (the gallery thumbnail).
3. **References.** In `references/<id>/`: `source.json` (museum record, image URL, checksum, crop, rights), `anchors.json` (five individually measured anchors), `layout.json` (bounds, painter, features and two routes, see `tools/README.md`), the three direction studies in `concepts/` with `prompts.json`, and `frozen-brief.md`.
4. **Scene.** `src/scenes/<id>/index.ts` exports the scene factory `createWorld(scene)`. The glob in `src/world.ts` picks it up at build time. Its landmark names must include each anchor id in `anchors.json`, because the capture run checks that.
5. **Plan and capture.** `python3 tools/atelier_plan.py <id>` writes `tools/capture/<id>.json` and the overhead map. Build, then run `tools/capture/capture.py <id>`, inspect the output, write `evidence/<id>/manifest.json` and validate with `--require-passed`.
6. **Release checks.** The list of worlds in the README commands comes from the catalogue, so the new work is covered. Raise the `45` guards (README and `publish_review.py --expect`) to the new total.

## Testing the viewer

- **Keyboard.** Real key presses through the browser. Space jumps once per press from the ground.
- **Touch.** The capture tool sends touch events through the Chrome DevTools protocol (`Input.dispatchTouchEvent`) to the pad, the stage and `#jump`. This is Chrome touch emulation on a desktop (390 × 844 CSS px, device pixel ratio 3). It is **not a physical device**, and public WebKit iPhone emulation is likewise not one. Performance on physical phones has not been measured. Each phone file is named `mobile-emulated-*`, and `capture.json` records `emulated: true` and `real_device: false`. The review index says the same. Only a recording made on a physical phone would be labelled a real device.
- **Review mode.** `?review=1` exposes `window.__paintingReview` so a run can read the pose, check anchors and look in fixed directions. Walks use real input only.
- **Suites without a browser.** `python3 tools/test_capture.py`, `test_capture_steps.py`, `test_capture_atelier.py`, `test_validate.py`, `test_publish_review.py` and the vendored `test_world_evidence.py`. The README lists the full loop over all 45 worlds, and the variant for the earlier 25.
- **Public site.** The viewer is published on GitHub Pages at https://simoicy99.github.io/worldpaintings/, with the review index at `/review/`. Capture tools accept `--url` to run against it.

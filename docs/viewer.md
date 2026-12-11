# Gallery and shared viewer

Three.js + TypeScript + Vite. `npm run dev` · `npm run typecheck` · `npm run build` (type check, then `dist/`, relative base `./`) · `npm run preview`.

| File | Role |
| --- | --- |
| `index.html`, `src/styles.css` | gallery markup, world overlay, dialogs; one design (the old single-painting page is gone) |
| `src/main.ts` | gallery rendering, search and artist filter, routing and history, world overlay, dialogs |
| `src/catalog.ts` | the catalogue: core worlds, validated rows from `src/catalog-additions.json`, the external benchmark; `WorldId`; search |
| `src/catalog-additions.json` | museum data for further works, supplied by the coordinator (data only; see Collection) |
| `src/world.ts` | `WalkableWorld` contract; code-split scene registry |
| `src/viewer.ts` | renderer, camera, walking, jumping, collision, loop, load/unload |
| `src/controls.ts` | keyboard, drag look, touch joystick, Jump button (all rates, including the jump, are defined here) |
| `src/review.ts` | `window.__paintingReview` (only with `?review=1`) |
| `src/diagnostics.ts` | frame timer, scene summary, GPU cleanup |

## Routes

| URL | Shows |
| --- | --- |
| `./` | Gallery |
| `?world=<id>` (any catalogue id: the five core ids `paris`, `bedroom`, `vermeer`, `hiroshige`, `giverny` and every id in `src/catalog-additions.json`, 25 in total) | That world, full window. A work whose scene is not in the build is not listed in the gallery, but its direct link still opens its original full window with the status *This world is not open yet. Its original is here to look at.* (no Reset/Compare; **View the original** and **Gallery** work) |
| `?world=Paris` (other case, stray spaces) | That world; the address is rewritten to the exact id |
| `#paris` (legacy) | Paris; the address is rewritten to `?world=paris` |
| `?review=1` | Paris in review mode (backwards compatible) |
| `?review=1&world=<id>` | That world in review mode |
| `?world=<unknown>` | Gallery; the address is rewritten to `./` |

Entering a world from the gallery pushes a history entry, so browser Back returns to the gallery at the same scroll position with focus on the work just left. Forward re-enters. The on-screen **Gallery** button and **Esc** do the same as Back. On a deep link they push the gallery instead. Other parameters (`joystick`, `dpr`) are kept across routes. The gallery route drops `review`.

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
| Top right | **Compare**, **Reset**. Hidden until the world is ready |
| Bottom right | The original (click to enlarge). **Hide** collapses it to an **Original** button, and the choice is kept for the session |
| Bottom left | One-line key guide (includes **Space** jump); on touch a short pad hint above the pad |
| Lower left (touch) | Walk pad |
| Bottom, left of the original (touch) | **Jump**, a round button level with the pad, shown whenever the pad is |

Original dialog: fit to window or **Actual size** (or click the image at a point to zoom there; mouse drag pans), with the full credit, museum link, extra sources (the Paris study, the Hiroshige full sheet) and the note on what is imagined. Compare dialog: drag across the image or use the slider.

Overlays are `pointer-events: none` except their buttons, so drags anywhere else reach the scene. All buttons and the pad are at least 44 × 44 CSS px on touch.

## Controls

| Input | Action | Rate |
| --- | --- | --- |
| W A S D / arrows | walk / strafe; diagonals normalised | 2.7 m/s |
| Mouse/pen drag | look ("grab the scene": drag right turns left, drag down looks up) | π rad per 800 CSS px |
| Touch drag | look | π rad per 500 CSS px |
| Q / E | turn left / right | 90°/s |
| Page Up / Page Down | look up / down | 60°/s |
| Space | jump (only from the ground; one jump per press, held keys and auto-repeat never jump again) | peak 0.6 m, about 0.53 s in the air |
| Jump button (touch) | jump on finger down, usable as a second or third finger while the pad is held and another finger looks | same |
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

`src/catalog.ts` holds the five core worlds (Paris, Bedroom, Vermeer, Hiroshige, Giverny), then every valid row of `src/catalog-additions.json` in file order, then one external entry. The intended release has 25 worlds: 5 core and 20 additions, which is 24 paintings and the Hiroshige woodblock print. Each work has a title, aliases, artist, date, museum, object and accession numbers, a medium, a credit line, a museum link, a one-sentence description, the fitted source size and a note on what is imagined (core worlds may also have an uncropped sheet and further links).

**Additions.** `src/catalog-additions.json` is data supplied by the coordinator from official museum metadata: `{id, title, aliases, artist, date, museum, museumIds, keywords, description, medium, credit, href, size, note}[]`. Do not edit its rows here. Each row is validated at load: `id` must be a lower-case slug not already taken, and the strings, string lists, an `https` `href` and an integer `[width, height]` `size` must be present (`aliases`, `museumIds` and `keywords` may be missing and default to empty; a missing `note` gets the standard one). A bad row is left out with a console error naming the row and the problem; the rest of the gallery is unaffected. An empty `[]` is valid. Art for an addition goes in `public/art/<id>/original.jpg` (the fitted image whose pixel size is `size`) and `thumb.webp`.

**Ids.** `CoreWorldId` is the literal union of the five core ids. Additions get a branded `AddedWorldId` that only validation can produce, and `WorldId = CoreWorldId | AddedWorldId`. `isWorldId` / `parseWorldId` are the only ways to turn a string into a `WorldId`, so routes, history state and asset paths cannot carry an unknown id.

**Without a scene.** A catalogue row whose `src/scenes/<id>/index.ts` is not in the build is kept as data only: it is not shown, counted, searched or offered in the artist list, and nothing stands in for it. Its direct link still works (see Routes). When its scene module lands, it appears in the gallery with no catalogue change.

## Gallery

The gallery lists the playable worlds (catalogue works with a scene in this build, in catalogue order) and, under **Elsewhere**, the credited external reference. Counts, the artist list, search and the empty state all work on that same list, so data for works still waiting for their scenes is never presented as available.

- **First screen.** The name, one line, a derived count (`<n> worlds to walk into`) and the finder, on open paper with no rules. At 1440 × 900 the first row of images starts about 180 CSS px from the top.
- **Grid.** Three equal columns on desktop, two below 1050 px, one below 640 px. Every card has the same 4:3 picture area; the work is shown whole at its own proportions, centred, with quiet paper (`--paper-2`) beside narrow portraits. No mat, frame, border or overlaid label; landscapes close to 4:3 nearly fill it.
- **Cards.** Image and caption are one link (one tap target on phones). The caption is the title (serif), artist and date, and the one-line description. Museum and credit line are in the original dialog.
- **Loading.** The first three cards load eagerly (the first two at high priority) and the rest lazily, from `thumb.webp` (680–820 px). The original replaces a thumbnail only when the card is drawn at under 1.25 image pixels per CSS pixel, and is the fallback when a thumbnail is missing.
- **Finding a work.** **Search** filters as you type; it ignores case and diacritics, and every word must match the title, aliases, artist, date, museum, object or accession number, or keywords (`ohashi`, `hiroshige`, `JP3174`, `1889`, `nga`, `met`, `monet giverny`). **Artist** is a native select of the artists on the list (alphabetical, with a count where there is more than one; hidden if there is only one). Both apply together. The live status reads `<shown> of <total>`; with nothing left, one line says what did not match and **Show every work** clears both. Esc in the search box clears it.
- *The Starry Night* (Vincent van Gogh, 1889, MoMA) is listed under **Elsewhere** as the external benchmark, counted separately from the 25 worlds. The live site informed the gallery presentation, parallax, movement, controls and reset; each original scene is compared to its own museum painting. It is credited as a world made and hosted by Rockeymen, and it opens https://painting3d.rockeymen.xyz/starry-night/?lang=en in a new tab. It has no thumbnail. It answers the search and the artist filter like any work.
- **Footer.** The colophon links *Sources and recorded walks* to the public review index, https://simoicy99.github.io/worldpaintings/review/ (published by the release tool).

## Adding a scene

A new work needs data, art, references and a scene module. Nothing in `src/main.ts`, `src/viewer.ts` or the gallery changes.

1. **Catalogue row.** The coordinator adds a metadata row with a new `id` to `src/catalog-additions.json` (fields above). The `id` is a lower-case slug. Without the row, a scene is not in the catalogue and the gallery does not list it.
2. **Art.** `public/art/<id>/original.jpg` (its pixel size equals the row's `size`) and `thumb.webp` (the gallery thumbnail).
3. **References.** In `references/<id>/`: `source.json` (museum record, image URL, checksum, crop, rights), `anchors.json` (five individually measured anchors), `layout.json` (bounds, painter, features and two routes, see `tools/README.md`), the three direction studies in `concepts/` with `prompts.json`, and `frozen-brief.md`.
4. **Scene.** `src/scenes/<id>/index.ts` exports the scene factory `createWorld(scene)`. The glob in `src/world.ts` picks it up at build time. Its landmark names must include each anchor id in `anchors.json`, because the capture run checks that.
5. **Plan and capture.** `python3 tools/atelier_plan.py <id>` writes `tools/capture/<id>.json` and the overhead map. Build, then run `tools/capture/capture.py <id>`, inspect the output, write `evidence/<id>/manifest.json` and validate with `--require-passed`.
6. **Release checks.** The list of worlds in the README commands comes from the catalogue, so the new work is covered. Raise the `25` guards (README and `publish_review.py --expect`) to the new total.

## Testing the viewer

- **Keyboard.** Real key presses through the browser. Space jumps once per press from the ground.
- **Touch.** The capture tool sends touch events through the Chrome DevTools protocol (`Input.dispatchTouchEvent`) to the pad, the stage and `#jump`. This is Chrome touch emulation on a desktop (390 × 844 CSS px, device pixel ratio 3). It is **not a physical device**, and public WebKit iPhone emulation is likewise not one. Performance on physical phones has not been measured. Each phone file is named `mobile-emulated-*`, and `capture.json` records `emulated: true` and `real_device: false`. The review index says the same. Only a recording made on a physical phone would be labelled a real device.
- **Review mode.** `?review=1` exposes `window.__paintingReview` so a run can read the pose, check anchors and look in fixed directions. Walks use real input only.
- **Suites without a browser.** `python3 tools/test_capture.py`, `test_capture_steps.py`, `test_capture_atelier.py`, `test_validate.py`, `test_publish_review.py` and the vendored `test_world_evidence.py`. The README lists the full loop over all 25 worlds.
- **Public site.** The viewer is published on GitHub Pages at https://simoicy99.github.io/worldpaintings/, with the review index at `/review/`. Capture tools accept `--url` to run against it.

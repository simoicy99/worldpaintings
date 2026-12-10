# Gallery and shared viewer

Three.js + TypeScript + Vite. `npm run dev` · `npm run typecheck` · `npm run build` (type check, then `dist/`, relative base `./`) · `npm run preview`.

| File | Role |
| --- | --- |
| `index.html`, `src/styles.css` | gallery markup, world overlay, dialogs; one design (the old single-painting page is gone) |
| `src/main.ts` | gallery rendering and search, routing and history, world overlay, dialogs |
| `src/catalog.ts` | metadata for the five worlds and the external benchmark; search |
| `src/world.ts` | `WalkableWorld` contract; code-split scene registry |
| `src/viewer.ts` | renderer, camera, walking, collision, loop, load/unload |
| `src/controls.ts` | keyboard, drag look, touch joystick (all rates are defined here) |
| `src/review.ts` | `window.__paintingReview` (only with `?review=1`) |
| `src/diagnostics.ts` | frame timer, scene summary, GPU cleanup |

## Routes

| URL | Shows |
| --- | --- |
| `./` | Gallery |
| `?world=paris` · `vermeer` · `hiroshige` · `bedroom` · `giverny` | That world, full window |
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
- `hasScene(id)` is decided at build time. If a module is absent, the gallery card says that the world is not in this build yet and the world route shows the original with that message (`MissingSceneError`, no retry). A module without the expected export fails with a message naming the file and export.

## Scene contract

`createWorld(scene: THREE.Scene): WalkableWorld | Promise<WalkableWorld>` (interface in `src/world.ts`).

- Metres. Yaw 0 looks toward −Z, positive yaw turns left, positive pitch looks up (Three.js camera, Euler `YXZ`). `start.yaw`, `start.pitch` and `start.fov` (vertical) are in degrees.
- `start.aspect` should equal the width / height of `public/art/<id>/original.jpg`. Compare crops the render to `start.aspect` and shows it in a frame with the original image's proportions.
- Eye height = `start.position[1] − groundY(start x, z)`, kept constant. The camera eases over changes in `groundY` (rate 14/s). R snaps exactly to the start pose.
- The scene owns fog, background, lights and materials. The renderer uses `SRGBColorSpace` output, `NoToneMapping` and `PCFShadowMap` (soft in three r187; use `light.shadow.radius`).
- `dispose()` is called on unload, then the scene graph is disposed. `canStand`/`groundY` exceptions are caught (logged once) and treated as blocked.

**Framing.** The world fills the window (`position: fixed`, no Fullscreen API request). The start crop is fitted whole: the vertical fov is `start.fov` when the window is at least as wide as `start.aspect`. When it is narrower, the fov is widened to keep the same horizontal field. A portrait painting on a wide screen therefore shows the scene beside the painted area, and a landscape on a phone shows it above and below.

## Visible controls in a world

| Place | Control |
| --- | --- |
| Top left | **Gallery** (back; icon only on phones), title plate with artist and date |
| Top right | **Compare**, **Reset**. Hidden until the world is ready |
| Bottom right | The original (click to enlarge). **Hide** collapses it to an **Original** button, and the choice is kept for the session |
| Bottom left | One-line key guide; on touch a short pad hint above the pad |
| Lower left (touch) | Walk pad |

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
| R | reset to the exact start crop | — |
| Esc | close the open dialog, otherwise return to the gallery | — |
| Touch pad (lower left) | walk; works together with a second-finger drag look | 2.7 m/s at full deflection, 12% dead zone |

Pitch is clamped to ±89°. Each frame's time step is capped at 0.1 s, and movement is checked in sub-steps of at most 5 cm. A blocked step tries the dominant axis, then the other, so you slide along walls. All keys, drags and the pad are released on window blur, tab hide, ⌘ press and when a dialog opens. Keys are ignored while typing or while a dialog is open. In the gallery, `Controls.setEnabled(false)` hands the keys back to the page, so arrows scroll. Pixel ratio is capped at 2, or 1.5 on coarse-pointer devices.

## Stable selectors

Kept: `#stage` with `data-status` (`idle | loading | ready | error`), `#stage-view`, `#joystick`, `#open-compare`, `dialog#compare` (and its `[data-close]`), `[data-reset]`, `.has-touch` on `<html>`, `window.__paintingReview`, `#retry`, `dialog#original`.

New: `#gallery`, `#search`, `.work-<id> .work-link` (gallery cards), `#back`, `#source`, `#source-hide`, `#source-show`, `#stage-poster`, `#world-title`.

Removed with the old page: `#expand`, `#collapse`, `#open-collection`, `dialog#collection`, `#collection-search`, `.rail`.

**For capture tooling.** The site root is now the gallery. A public world page is `?world=paris` (no review API there). Wait for `#stage[data-status="ready"]` as before. `[data-reset]` (one visible button) and `#open-compare` are in the top-right group. `?review=1` still opens Paris with the API and no chrome.

## URL toggles

| Param | Effect |
| --- | --- |
| `?review=1` | Hides all world chrome; stage = canvas = exact viewport; installs `window.__paintingReview` for the active world |
| `?joystick=1` | Always show the touch pad (also in review mode, to drive touch routes while reading the state) |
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
  position: [x, y, z],                   // camera (eye) position, metres
  yaw, pitch,                            // degrees, convention above
  fov,                                   // vertical fov in use (after fitting)
  eyeHeight, ground: { y, canStand },    // at the current x, z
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

Routes must use real input (keyboard, mouse, or touch via CDP `Input.dispatchTouchEvent` on the pad and stage). `setLook` is only for fixed directional captures (front/left/right/back/up/zenith) from one position.

## Collection and search

`src/catalog.ts` holds five worlds and one external entry. Each world has a title, aliases, artist, date, museum, object and accession numbers, a medium, a credit line, a museum link, a one-sentence description, the fitted source size, an optional uncropped sheet and further links. `art/<id>/thumb.webp` is used in the gallery, with `art/<id>/original.jpg` as a fallback and as a sharper upgrade when a card is drawn wider than the thumbnail. The original is also used for the world poster, the source card, the enlargement and Compare.

*The Starry Night* (Vincent van Gogh, 1889, MoMA) is listed under **Elsewhere**. It is credited as a world made and hosted by Rockeymen, and it opens https://painting3d.rockeymen.xyz/starry-night/?lang=en in a new tab. It has no thumbnail.

The search box filters the gallery and Elsewhere as you type. It ignores case and diacritics, and every word must match the title, aliases, artist, date, museum, object or accession number, or keywords. For example, `ohashi`, `hiroshige`, `JP3174`, `1889`, `nga`, `met` and `monet giverny` all work.

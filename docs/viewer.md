# Shared viewer

Three.js + TypeScript + Vite. `npm run dev` · `npm run typecheck` · `npm run build` (type check, then `dist/`, relative base `./` for GitHub Pages) · `npm run preview`.

| File | Role |
| --- | --- |
| `src/world.ts` | `WalkableWorld` contract; lazy loader for `src/scenes/paris/index` |
| `src/viewer.ts` | renderer, camera, walking, collision, loop, load/unload |
| `src/controls.ts` | keyboard, drag look, touch joystick (all rates are defined here) |
| `src/review.ts` | `window.__paintingReview` (only with `?review=1`) |
| `src/diagnostics.ts` | frame timer, scene summary, GPU cleanup |
| `src/catalog.ts` | collection entries and search |
| `src/main.ts`, `index.html`, `src/styles.css` | page |

## Scene contract

`src/scenes/paris/index.ts` exports `createParisWorld(scene: THREE.Scene): WalkableWorld | Promise<WalkableWorld>` (interface in `src/world.ts`). It is loaded with a static-path lazy `import('./scenes/paris/index')` (a code-split chunk), so type check and build fail if the scene is missing rather than silently omitting the painting.

- Metres. Yaw 0 looks toward −Z, positive yaw turns left, positive pitch looks up (Three.js camera, Euler `YXZ`). `start.yaw`, `start.pitch` and `start.fov` (vertical) are in degrees.
- Eye height = `start.position[1] − groundY(start x, z)`, kept constant. The camera eases over changes in `groundY` (rate 14/s); R snaps exactly to the start pose.
- The scene owns fog, background, lights and materials. The renderer uses `SRGBColorSpace` output, `NoToneMapping` and soft PCF shadows. In three r187 `PCFSoftShadowMap` has been removed and only produces a warning; `PCFShadowMap` now does the soft filtering, so set `light.shadow.radius` to adjust it.
- On unload (retry, HMR, page exit), `dispose()` is called and then every geometry, material, texture and shadow map in the scene is disposed. If a load is superseded mid-flight, its result is disposed as soon as it arrives.
- `canStand`/`groundY` exceptions are caught (logged once) and treated as blocked.

**Framing.** The page stage is sized to `1686 / 1309`. On any canvas the start crop is fitted whole: the vertical fov is `start.fov` when the canvas is at least as wide as `start.aspect`; when it is narrower, the vertical fov is widened so the horizontal field stays the same. Review mode and expanded mode therefore show extra margin instead of cropping.

## Controls

| Input | Action | Rate |
| --- | --- | --- |
| W A S D / arrows | walk / strafe; diagonals normalised | 2.7 m/s |
| Mouse/pen drag | look ("grab the scene": drag right turns left, drag down looks up) | π rad per 800 CSS px |
| Touch drag | look | π rad per 500 CSS px |
| Q / E | turn left / right | 90°/s |
| Page Up / Page Down | look up / down | 60°/s |
| R | reset to the exact start crop | — |
| Touch pad (lower left) | walk; works together with a second-finger drag look | 2.7 m/s at full deflection, 12% dead zone |

Pitch is clamped to ±89°. Each frame's time step is capped at 0.1 s, and movement is checked in sub-steps of at most 5 cm. A blocked step tries the dominant axis, then the other, so you slide along walls. All keys, drags and the pad are released on window blur, tab hide, ⌘ press and when a dialog opens. Keys are ignored while typing or while a dialog is open. Pixel ratio is capped at 2, or 1.5 on coarse-pointer devices.

## URL toggles

| Param | Effect |
| --- | --- |
| `?review=1` | Hides all chrome; stage = canvas = exact viewport size, no forced aspect; installs `window.__paintingReview` |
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

## Collection

`src/catalog.ts` has exactly two entries: the internal Paris world, and *The Starry Night* (Vincent van Gogh), an external world credited to Rockeymen that opens https://painting3d.rockeymen.xyz/starry-night/?lang=en in a new tab. Search ignores case and accents and matches every word against the title, aliases, artist, museum and keywords (e.g. "MoMA").

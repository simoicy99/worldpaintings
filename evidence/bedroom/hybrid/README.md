# Walking through The Bedroom

[Enter the room](https://simoicy99.github.io/worldpaintings/?world=bedroom) · [Compare 15 views](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/) · [Pegs](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/#pegs) · [Chair walk](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/chair.mp4) · [Washstand walk](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/washstand.mp4) · [Bedside walk](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/bedside.mp4)

All fifteen after images were captured fresh from the current chair and clothes build. The first six, the chair and pegs views, are pose-matched to dfac763. Three before frames come from 749d86d (Bedspread, Mid-jump and Footboard), and six come from 57cb1d1. e948c09 was the previous after build and is no longer current. Seen from above, the woven seat keeps four corners and the blue basin stays outside the glass. Projected patches of paint follow the plaster. Solid geometry defines the objects you can walk around.

## What changed

- Local analytic surface splats, driven by the original painting and its palette, sit over the solid room.
- Solid room meshes and collision checks are kept.
- The footboard is a solid arched form that closes its curve.
- The bedspread has cloth relief with nine sweeping and gathered folds.
- The red cloth mapping is continuous, with no alternating mirror.
- Directional colour and pillow contact shadows are added.
- One seeded 512-square local brush tile and the painting are used.
- A coarse pointer uses six tile samples instead of nine.
- The jug and basin near the camera, the brush box, the woven chair, the clothes and the bed were revised.
- The woven chair and the clothes were revised in `chairs.ts`, `rush.ts`, `pegs.ts` and `layout.ts`, and their collision now follows the revised shapes.

External paid world generation cost $0. The room uses the existing museum image and local code, with no calls to World Labs.

## Checks

- The new run has 59 views and 101 checks in [checks.json](checks.json).
- The chair walk runs 200 frames with 2 jumps and is recorded in [chair.json](chair.json).
- The washstand film runs 249 frames with 2 jumps, and the bedside film runs 266 frames with 4 jumps. They are [washstand.json](washstand.json) and [bedside.json](bedside.json). The washstand and bedside films come from `tools/capture/bedroom_film.py`, which replays keyboard input with camera turns.
- The [Chrome](chrome.json) touch run moves 2.0753 m, then turns by touch and jumps. Its jump peaks at 0.6 m and lands.
- The [WebKit](webkit.json) touch run is a jump only. It peaks at 0.6 m and lands.
- Both touch runs use `tools/capture/bedroom_touch.py` with iPhone 13 emulation. They are emulated, not run on a real handset.
- The separate lighting check is in [validation.json](../validation.json).

## Known residuals

- The chair is hand-shaped, so it does not match the painting exactly.
- The cloth is still more regular than the brush strokes.
- The hidden back wall is inferred, since it lies outside the painting.

## Reproduce

These scripts need Python with playwright (Chrome and WebKit browsers) and imageio-ffmpeg. Build and start the local Vite preview first, which serves at `http://localhost:4173/` by default. Run the script commands in a second shell while the preview keeps running in the first. Targets are written to /tmp.

```sh
# First shell
npm run build
npm run preview

# Second shell
python3 tools/capture/bedroom_hybrid.py http://localhost:4173/ /tmp/bedroom-hybrid
python3 tools/capture/bedroom_film.py http://localhost:4173/ /tmp/bedroom-film
python3 tools/capture/bedroom_touch.py http://localhost:4173/ /tmp/bedroom-touch-chrome chrome
python3 tools/capture/bedroom_touch.py http://localhost:4173/ /tmp/bedroom-touch-webkit webkit

# Geometry check from the repository root
node --import ./src/scenes/bedroom/tools/ts-resolve.mjs src/scenes/bedroom/tools/check-cloth.mjs
```

The touch script writes `report.json` into each output directory. Keep the Chrome and WebKit runs in separate directories, and save them as `chrome.json` and `webkit.json`.

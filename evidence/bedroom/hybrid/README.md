# Walking through The Bedroom

[Enter the room](https://simoicy99.github.io/worldpaintings/?world=bedroom) · [Compare nine views](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/) · [Washstand walk](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/washstand.mp4) · [Bedside walk](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/bedside.mp4)

The nine comparisons come in two groups. The first three, Bedspread, Mid-jump and Footboard, compare the previous local hybrid release 749d86d with the new e948c09. The remaining six compare the pre-hybrid build 57cb1d1 with e948c09. Seen from above, the woven seat keeps four corners and the blue basin stays outside the glass. Projected patches of paint follow the plaster. Solid geometry defines the objects you can walk around.

## What changed

- Local analytic surface splats, driven by the original painting and its palette, sit over the solid room.
- Solid room meshes and collision checks are kept.
- The footboard is now a solid arched form that closes its curve.
- The bedspread has cloth relief with nine sweeping and gathered folds.
- The red cloth mapping is continuous, with no alternating mirror.
- Directional colour and pillow contact shadows are added.
- One seeded 512-square local brush tile and the painting are used, with 24 drawables and 10 materials.
- Walls and ceiling use roughly 26,000 strokes, or about 12,000 on touch.
- A coarse pointer uses six tile samples instead of nine.
- The jug and basin near the camera, the brush box, the woven chair, the clothes and the bed were revised.

External scene generation cost $0. The room uses the existing museum image and local code, with no calls to World Labs. The uncompressed Vite Bedroom module is 56,520 bytes in the first pass and 62,852 bytes now, which is 26.48 kB gzipped.

## Checks

- Chrome matched 37 identical camera positions before and after using `tools/capture/bedroom_hybrid.py`. [checks.json](checks.json) passes 59 of 59. This includes seven stationary 0.5997 m jumps. In each jump the apex differs from takeoff, and each landing frame matches its pre-jump frame byte for byte in the fixed Chrome run. The sideways walk covered 2.074 m. The [separate lighting check](../validation.json) also passed.
- The films [washstand.json](washstand.json) and [bedside.json](bedside.json) record two jumps at the washstand and four at the bedside. They come from `tools/capture/bedroom_film.py`, which replays keyboard input at 25 fps with camera turns. The bedside run includes a 1.296 m moving jump and a jump looking down at the blanket.
- Max landmark error is 0.1 px at native resolution. The evidence is in [../REVIEW.md](../REVIEW.md).
- The [Chrome](chrome.json) and [WebKit](webkit.json) touch runs come from `tools/capture/bedroom_touch.py` with iPhone 13 emulation. The Chrome joystick run moves 2.1203 m, then turns by touch and jumps, with a p95 of 16.7 ms per frame during the jump. The WebKit jump only run has a p95 of 19 ms per frame. Both jumps landed.
- The geometry check finds 8,000 red triangles, with zero UV degenerates or flips. The previous build failed on mixed winding.

These are desktop emulation runs. A real phone target has not been verified.

## Known residuals

- The far chair is more square than the skewed original.
- The hanging clothes are simpler than in the source.
- The wall behind the viewer lies outside the painting and was inferred.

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

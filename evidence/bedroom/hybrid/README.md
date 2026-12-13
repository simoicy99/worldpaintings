# Walking through The Bedroom

[Enter the room](https://simoicy99.github.io/worldpaintings/?world=bedroom) · [Compare six views](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/) · [Washstand walk](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/washstand.mp4) · [Bedside walk](https://simoicy99.github.io/worldpaintings/review/bedroom/hybrid/bedside.mp4)

The clearest difference between 57cb1d1 and 74fc717 is visible from above. The woven seat keeps four corners and the blue basin stays outside the glass. Projected patches of paint follow the plaster. Solid geometry defines the objects you can walk around.

## What changed

- Local analytic surface splats, driven by the original painting and its palette, sit over the solid room.
- Solid room meshes and collision checks are kept.
- One seeded 512-square generated tile is used.
- Walls and ceiling use roughly 26,000 strokes, or about 12,000 on touch.
- A coarse pointer uses six tile samples instead of nine.
- The jug and basin near the camera, the brush box, the woven chair, the clothes and the bed were revised.

Scene generation costs $0. No World Labs call was made and no new art was downloaded. The Vite bedroom chunk grew from 35,975 to 56,520 uncompressed bytes.

## Checks

- Chrome matched 26 identical camera poses using `tools/capture/bedroom_hybrid.py`. [checks.json](checks.json) passes 19 of 19, including four stationary 0.60 m jumps and a 2.074 m lateral move.
- The films [washstand.json](washstand.json) and [bedside.json](bedside.json) record 2 and 3 jumps. They come from `tools/capture/bedroom_film.py`, which replays keyboard input at 25 fps with camera turns and includes a 1.296 m moving jump.
- Five landmark errors are at most 0.1 px at native resolution. The evidence is in [../REVIEW.md](../REVIEW.md).
- The [Chrome](chrome.json) and [WebKit](webkit.json) touch runs come from `tools/capture/bedroom_touch.py` with iPhone 13 emulation. The Chrome joystick run of 2.075 m with turns and a jump has a p95 of 16.7 ms per frame. The WebKit jump only run has a p95 of 18 ms per frame. Both jumps landed.

These are desktop emulation runs. A real phone target has not been verified.

## Known residuals

- Regular brush detail remains on the broad red blanket.
- The far chair is less skewed than in the source.
- The viewer's back wall was inferred, not painted.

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
```

The touch script writes `report.json` into each output directory. Keep the Chrome and WebKit runs in separate directories, and save them as `chrome.json` and `webkit.json`.

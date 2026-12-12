# Review index export

```
python3 tools/publish_review.py --out dist/review paris giverny      # explicit ids, index in this order
python3 tools/publish_review.py --out dist/review --all --expect 25  # discover, require exactly 25
```

Options: `--jump-report FILE` (one .jpg/.png/.webp/.json, copied and linked), `--evidence`, `--references`.

- Reads `evidence/<id>/manifest.json`, `capture/capture.json`, `validation.json`; requires passed, complete, no failures or browser errors, both walk windows, recorded byte counts, JPEG/MP4 sanity. Any problem in any requested world aborts before anything is written (exit 1).
- Writes `<out>/<id>/` (compare-front, dir-front, walks.mp4, mobile.mp4, mobile-first, route-N-end, anchor-check if present, source-revision.txt), then `<out>/index.html` last. Per-file atomic, unchanged files skipped, nothing deleted.
- Refuses an output directory overlapping evidence/references or containing the home directory. No git, no network.
- Titles come from `references/<id>/source.json`; Paris, which has none, from `src/catalog.ts`. Index links to the game as `../?world=<id>`, so `<out>` must sit one level below the site root.
- Phone films are labelled from `mobile.label`: emulated desktop Chrome unless the capture says real device.

# Figure close-up regression

```
python3 tools/figure_view_check.py --base http://127.0.0.1:5173/ --out /tmp/figure-views   # live, needs Playwright
python3 tools/figure_view_check.py --from /tmp/figure-views                                # saved frames, pixels only
python3 tools/test_figure_view_check.py                                                    # offline tests on synthetic frames
```

This guards three views that once shipped badly, Socrates `right-aisle`, Cézanne `blue-coat` and Sargent `profile`. It is a regression check for those defects. It does not judge whether new artwork reads as a person.

- Baselines are `evidence/figure-reconstruction/{socrates,card-players,madame-x}-{before,after}.jpg`. These are 1092 x 657 diagnostic screenshots of the known-bad and approved frames from the same pose. The tool only reads them.
- Live mode opens `?world=<w>&view=<v>&review=1` in Chrome at 1092 x 657 and device pixel ratio 1, waits for a stable frame and saves a real page screenshot as `<world>-candidate.png` beside `report.json`. It fails on browser errors, a frame that never settles, a canvas of the wrong size, or a pose from `window.__paintingReview.read()` that differs from the measured coordinates in the tool.
- Two subject crops per world are judged, never the whole frame. Every crop must stay within an absolute bound of the approved frame (a low-frequency score and a mean absolute error), so an exact approved frame passes and an exact old frame fails.
- At least one crop must also separate the baseline pair. A crop that is unchanged for good reason is not a failure. If no crop separates the pair the run fails, because the baselines could not tell fixed from broken.
- Each run prints per-crop errors against both baselines, ranked by separation, and `report.json` keeps them. The bounds (low-frequency 0.025, mean absolute 0.030, separation 0.050) were calibrated for this revision on the six subject crops. A replay from the saved public poses scored about 0.002 low-frequency and 0.004 to 0.005 mean absolute against the approved frames. The exact old frames scored 0.06 to 0.24 low-frequency, so all three were rejected while the real repeat passed. Mild rendering variation stayed under about 0.015. These ranges describe this revision, not new art or every GPU. The review page's `verification.json` carries the precise per-pair scores for each release, and later hand or garment detailing gets its own fresh independent acceptance.
- `--from DIR` does not open a browser, so the pose and browser errors are not checked. Use it to re-judge frames from a live run.

The physical counterpart needs a running Vite dev server of this repo and the committed `references/<id>/anchors.json` files.

```
python3 tools/figure_surface_check.py --base http://127.0.0.1:5173/ --json figure-surface.json
```

It builds each world with `loadWorldFactory`, fires a ray from the start pose through every source pixel and requires the first drawable mesh to be the intended part, within 5 cm of the registered landmark. Hidden or non-drawing meshes are skipped and an occluder is reported as the first hit. Exit 1 lists every failing landmark with its mesh, hit position and distance to the marker.

The same run checks every painted head the works place, ten Greek figures, four Cézanne men and Gautreau. Each needs exactly one visible head in its own group with its loaded role texture and a solid fitted shape. A head that fell back to procedural paint after a pack 404, or that is missing, duplicated or flat, fails by name.

Regression passing does not replace the subject-level review of every new figure painting. Look at the opening view, a walk past the figures, the side and the back, once with paint disabled and once with paint enabled.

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

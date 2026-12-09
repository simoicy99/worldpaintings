# Painting Worlds

Walk into a painting. This repository holds a walkable Three.js world built on Gustave Caillebotte's *Paris Street; Rainy Day* (1877, Art Institute of Chicago). Inside the painted frame the world follows the canvas and Caillebotte's perspective study. The streets beyond the frame are imagined.

The Paris scene and the shared viewer are original, independent work by this project. Acceptance is recorded only in `evidence/paris/manifest.json` after a visual review of real renders. This README makes no claim about it.

## Run and build

```bash
npm ci            # install
npm run dev       # local preview at the printed URL
npm run typecheck
npm run build     # type check, then dist/ (relative base, works from any GitHub Pages sub-path)
npm run preview   # serve dist/
```

Add `?review=1` to the URL for the chrome-free review mode used by the capture tools. See [`docs/viewer.md`](docs/viewer.md) for the review API and the other toggles.

## Walking

| Input | Action |
| --- | --- |
| W A S D or arrow keys | walk and strafe (2.7 m/s) |
| Drag the scene | look around |
| Q / E | turn left / right |
| Page Up / Page Down | look up / down |
| R or Reset view | back to the painting's exact view |
| Touch pad, lower left | walk on phones; drag elsewhere with a second finger to look |

## Validate evidence

```bash
python3 -m pip install pillow
python3 tools/validate.py evidence/paris/manifest.json --require-passed
python3 tools/test_validate.py
```

The validator runs the pinned upstream checker unchanged, then adds this project's lighting and evidence-file gates. Browser capture runs from the declarative plan in `tools/capture/paris.json`. Setup for another machine, the plan format and every output are described in [`tools/README.md`](tools/README.md).

## Credits

- Painting: Gustave Caillebotte, *Paris Street; Rainy Day*, 1877, The Art Institute of Chicago, 1964.336 (public domain, CC0 image).
- Drawing: *Study for Paris Street; Rainy Day*, 1877, 2011.420 (public domain, CC0 image).
- Workflow: [rockeymen/painting-3d-world](https://github.com/rockeymen/painting-3d-world) at `01fe169ea27fd59cc54d41110c6088d8d9840dfa`. Its scripts are vendored verbatim under MIT in `vendor/painting-3d-world/`.
- Benchmark: [*The Starry Night* walkable world by Rockeymen](https://painting3d.rockeymen.xyz/starry-night/?lang=en). It is linked from the collection; nothing from it is copied. Notes are in [`docs/benchmark.md`](docs/benchmark.md).

Sources, URLs and checksums are in [`docs/sources.md`](docs/sources.md).

## Licence

Code in this repository: MIT, see [`LICENSE`](LICENSE). The vendored upstream scripts keep their own MIT licence. Image rights are listed separately in `docs/sources.md`.

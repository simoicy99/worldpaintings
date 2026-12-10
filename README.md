# Painting Worlds

Walk into Gustave Caillebotte’s *Paris Street; Rainy Day* (1877). Start where the artist stood, cross the wet street to the wedge-shaped building, or pass the couple and turn around beneath their umbrellas. Use **Compare** to line up the world with the original canvas. [Play in your browser](https://simoicy99.github.io/worldpaintings/).

The first release contains one original world. The painting and its preparatory drawing come from the Art Institute of Chicago. The side streets and surfaces beyond the canvas are imagined. Searching for *The Starry Night* opens Rockeymen’s credited, creator-hosted world. [Museum painting](https://www.artic.edu/artworks/20684) · [Perspective study](https://www.artic.edu/artworks/210484) · [Benchmark notes](docs/benchmark.md).

## Look at the reconstruction

| | |
| --- | --- |
| Original and reset view | [Same-crop comparison](https://simoicy99.github.io/worldpaintings/review/paris/compare-front.jpg) |
| Walk across the street | [Approach the wedge](https://simoicy99.github.io/worldpaintings/review/paris/walk-to-wedge.mp4) |
| Walk along the sidewalk | [Pass the couple and look back](https://simoicy99.github.io/worldpaintings/review/paris/walk-past-couple.mp4) |
| Touch controls | [Phone-sized touch walkthrough](https://simoicy99.github.io/worldpaintings/review/paris/mobile.mp4) |
| How it was built and checked | [Visual review, measured anchors and remaining differences](evidence/paris/REVIEW.md) · [Three directional concepts, overhead plan and frozen brief](references/paris) |

## Walk and compare

| Input | Action |
| --- | --- |
| W A S D or arrow keys | Walk and sidestep |
| Drag the scene | Look around |
| Q / E | Turn left / right |
| Page Up / Page Down | Look up / down |
| R or **Reset view** | Return to the painter’s viewpoint |
| Touch pad at lower left | Walk on a phone. Drag the scene with a second finger to look around. |
| **Expand** and **Compare** | Fill the screen, or inspect the original and the reset view with a comparison slider. |

## Run locally

```sh
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

The production build in `dist/` uses relative asset URLs and can live in a subdirectory on a static host. Visitors play a prebuilt scene. The viewer API and its optional `?review=1` mode are documented in [the viewer notes](docs/viewer.md).

## Reproduce the checks

```sh
python3 -m pip install -r tools/requirements.txt
python3 vendor/painting-3d-world/scripts/test_world_evidence.py
python3 tools/test_validate.py
python3 tools/validate.py evidence/paris/manifest.json --require-passed
```

The local validator runs the pinned upstream checker, then requires a lighting observation tied to two inspected screenshots, one at a fixed direction and one after moving. The [capture guide](tools/README.md) describes how to re-record the camera, both routes and touch input from a production build.

## Credits and rights

The viewer and Paris reconstruction are independent work. The implementation uses the MIT licence. Rockeymen’s unchanged workflow scripts retain their own MIT licence at the pinned [upstream revision](https://github.com/rockeymen/painting-3d-world/tree/01fe169ea27fd59cc54d41110c6088d8d9840dfa). The Art Institute of Chicago publishes the two public-domain museum images under CC0. Image sources, credits, checksums and design-reference provenance are in [Sources](docs/sources.md). See the [project licence](LICENSE).

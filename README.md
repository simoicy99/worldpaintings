# Painting Worlds

Explore four paintings and a Japanese woodblock print in your browser. Choose a work, walk from the artist’s viewpoint and turn to see what lies beyond the frame. **Compare** lines up the museum image with a fresh render at the same aspect ratio. [Open the gallery](https://simoicy99.github.io/worldpaintings/).

| Enter a world | From the collection of | See the reconstruction |
| --- | --- | --- |
| [Paris Street; Rainy Day](https://simoicy99.github.io/worldpaintings/?world=paris) · Gustave Caillebotte | Art Institute of Chicago | [Original and render](https://simoicy99.github.io/worldpaintings/review/paris/compare-front.jpg) · [Two walks](https://simoicy99.github.io/worldpaintings/review/paris/walks.mp4) · [Touch check](https://simoicy99.github.io/worldpaintings/review/paris/mobile.mp4) |
| [The Bedroom](https://simoicy99.github.io/worldpaintings/?world=bedroom) · Vincent van Gogh | Art Institute of Chicago | [Original and render](https://simoicy99.github.io/worldpaintings/review/bedroom/compare-front.jpg) · [Two walks](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4) · [Touch check](https://simoicy99.github.io/worldpaintings/review/bedroom/mobile.mp4) |
| [Young Woman with a Water Pitcher](https://simoicy99.github.io/worldpaintings/?world=vermeer) · Johannes Vermeer | The Metropolitan Museum of Art | [Original and render](https://simoicy99.github.io/worldpaintings/review/vermeer/compare-front.jpg) · [Two walks](https://simoicy99.github.io/worldpaintings/review/vermeer/walks.mp4) · [Touch check](https://simoicy99.github.io/worldpaintings/review/vermeer/mobile.mp4) |
| [Sudden Shower over Shin-Ōhashi Bridge and Atake](https://simoicy99.github.io/worldpaintings/?world=hiroshige) · Utagawa Hiroshige | The Metropolitan Museum of Art | [Original and render](https://simoicy99.github.io/worldpaintings/review/hiroshige/compare-front.jpg) · [Two walks](https://simoicy99.github.io/worldpaintings/review/hiroshige/walks.mp4) · [Touch check](https://simoicy99.github.io/worldpaintings/review/hiroshige/mobile.mp4) |
| [The Japanese Footbridge](https://simoicy99.github.io/worldpaintings/?world=giverny) · Claude Monet | National Gallery of Art, Washington | [Original and render](https://simoicy99.github.io/worldpaintings/review/giverny/compare-front.jpg) · [Two walks](https://simoicy99.github.io/worldpaintings/review/giverny/walks.mp4) · [Touch check](https://simoicy99.github.io/worldpaintings/review/giverny/mobile.mp4) |

The Paris scene also uses Caillebotte’s [preparatory drawing](https://www.artic.edu/artworks/210484). Rockeymen’s independently hosted [*The Starry Night*](https://painting3d.rockeymen.xyz/starry-night/?lang=en) is the collection’s visual and navigation benchmark. [Benchmark observations](docs/benchmark.md).

## Walk and compare

| Input | Action |
| --- | --- |
| WASD or arrow keys | Walk and sidestep |
| Drag the scene, or press Q and E | Turn |
| Page Up or Page Down | Look up or down |
| R or **Reset** | Return to the opening view |
| Lower-left touch pad and a second finger | Walk and look at the same time |
| **Original** or **Compare** | Enlarge the source or move a divider across the source and render |
| **Gallery** or Escape from the world | Return to the collection |

Each work’s [reference folder](references) holds the camera crop details, five marked points, three generated direction studies and an overhead plan. Its [evidence folder](evidence) holds the browser captures, two walked routes, the touch recording and a lighting observation made before and after moving. [Collection review, public checks and cost](evidence/collection/REVIEW.md).

## Run locally

```sh
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

The production build in `dist/` uses relative asset URLs and can live in a subdirectory on a static host. Visitors play a prebuilt scene. The gallery loads the active world when a visitor enters it. Each world has a direct `?world=` link. [Viewer and review-mode notes](docs/viewer.md).

## Reproduce the checks

```sh
python3 -m pip install -r tools/requirements.txt
python3 vendor/painting-3d-world/scripts/test_world_evidence.py
python3 tools/test_validate.py
for world in paris vermeer hiroshige bedroom giverny; do
  python3 tools/validate.py "evidence/$world/manifest.json" --require-passed || exit 1
done
```

The local validator runs the pinned upstream checker, then requires a lighting observation tied to two inspected screenshots, one at a fixed direction and one after moving. The [capture guide](tools/README.md) describes how to re-record the camera, both routes and touch input from a production build.

## Credits and rights

The viewer and the five reconstructions are independent work. The implementation uses the MIT licence. Rockeymen’s unchanged workflow scripts retain their own MIT licence at the pinned [upstream revision](https://github.com/rockeymen/painting-3d-world/tree/01fe169ea27fd59cc54d41110c6088d8d9840dfa). The Art Institute of Chicago publishes the two public-domain museum images under CC0. Image sources, credits, checksums and design-reference provenance are in [Sources](docs/sources.md). See the [project licence](LICENSE).

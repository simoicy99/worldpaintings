# Sources, credits and rights

Image rights, the upstream workflow's licence and this project's code licence are separate. Each is listed below.

## Paintings and drawings

### Paris Street; Rainy Day (the front view)

- Gustave Caillebotte (French, 1848–1894), *Paris Street; Rainy Day*, 1877. Oil on canvas, 212.2 × 276.2 cm.
- The Art Institute of Chicago, Charles H. and Mary F. S. Worcester Collection, 1964.336. Object 20684: <https://www.artic.edu/artworks/20684>
- Rights: public domain. The museum marks the work `is_public_domain: true` and publishes images of public-domain works under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). See the [AIC open-access terms](https://www.artic.edu/open-access/open-access-images).
- File: `public/art/paris/original.jpg`, JPEG, 1686 × 1309
- Source URL: <https://www.artic.edu/iiif/2/f8fd76e9-c396-5678-36ed-6a348c904d27/full/1686,/0/default.jpg>
- SHA-256: `2b5b34eeee43dbc6d08b4f0ed4c17c2577b29a3809aa0761781531b1ee7a3952`

### Study for Paris Street; Rainy Day (perspective drawing)

- Gustave Caillebotte, *Study for Paris Street; Rainy Day*, 1877. Graphite, with touches of erasing and touches of charcoal, on tan laid paper, 30.2 × 46.5 cm.
- The Art Institute of Chicago, purchased with funds provided by the Jentes Family Foundation, 2011.420. Object 210484: <https://www.artic.edu/artworks/210484>
- Rights: public domain (`is_public_domain: true`), images under CC0 as above.
- File: `references/paris/drawing.jpg`, JPEG, 1200 × 783
- Source URL: <https://www.artic.edu/iiif/2/bb330849-a1d7-78df-ac85-e0295c3a448c/full/1200,/0/default.jpg>
- SHA-256: `ae49a9847f488512df3bba940ac5372503ed56f8f627df12efd0e8253ab22c76`

On 9 December 2026 both URLs were downloaded again. The bytes matched the two checksums above exactly. Metadata comes from the AIC public API (`api.artic.edu/api/v1/artworks/{id}`, data under CC0).

## Generated and derived design references

These files are not works by Caillebotte and are not renders of the world.

| File | What it is | SHA-256 |
| --- | --- | --- |
| `references/paris/concepts/left-90.png` | Imagined left-turn study, generated with Codex built-in image generation from the painting and drawing; prompt in `concepts/prompts.json` | `846708162ae0106532cad9ee89dec0f63bf4294e7216d3d352fa4b2dcb55f0a7` |
| `references/paris/concepts/right-90.png` | Imagined right-turn study, same generator | `e0982af6355ba3ebcd6071b6f3180147240a18fc2daf2686a7cd100b84b392a9` |
| `references/paris/concepts/back-180.png` | Imagined rear study, same generator | `4dee0ed3326cacc385b3eff5340162b4f3bdb3ad1ed7e9503eaf300dec7b8750` |
| `references/paris/overhead.png` | Plan drawing of the frozen `overhead.txt`, made by `tools/reference_graphics.py` | regenerated, not frozen |
| `references/paris/anchors.jpg` | The museum image with the five measured anchors of `anchors.json` marked, made by `tools/reference_graphics.py`. Annotation over a public-domain image. | regenerated, not frozen |

The streets beyond the painted frame are imagined. They are not a survey of the real Paris intersection.

## Workflow and scripts (code licence, separate from the images)

- Upstream workflow: [rockeymen/painting-3d-world](https://github.com/rockeymen/painting-3d-world), pinned at commit [`01fe169ea27fd59cc54d41110c6088d8d9840dfa`](https://github.com/rockeymen/painting-3d-world/tree/01fe169ea27fd59cc54d41110c6088d8d9840dfa) (3 November 2026).
- Vendored without modification in `vendor/painting-3d-world/`: `scripts/validate-world-evidence.py`, `scripts/test_world_evidence.py`, `scripts/project-landmarks.py` and `LICENSE`. These match the pinned commit byte for byte.
- Licence: MIT, Copyright (c) 2026 rockeymen (`vendor/painting-3d-world/LICENSE`). The upstream README says that rights in third-party paintings and reference images follow their own sources. The MIT licence covers only the workflow text and scripts.
- `tools/validate.py` runs the vendored checker unchanged and adds this project's lighting and evidence-file gates.

## External benchmark

- *The Starry Night* walkable world by Rockeymen: <https://painting3d.rockeymen.xyz/starry-night/?lang=en>. The collection only links to this live site. No art, assets or code from it are copied into this repository. Review notes are in [`docs/benchmark.md`](benchmark.md).
- The painting it depicts, Vincent van Gogh's *The Starry Night* (1889, The Museum of Modern Art), is not reproduced here.

## This project

- The Paris scene, shared viewer and tools are original, independent work by the Painting Worlds contributors. They are released under the MIT licence in [`LICENSE`](../LICENSE).
- Runtime dependencies keep their own licences: three.js (MIT) and Vite (MIT). The capture tools use Playwright (Apache-2.0), Pillow (MIT-CMU) and imageio-ffmpeg (BSD-2-Clause, bundling an FFmpeg build under its own licence).

## Paris scene assets

The bake script traces and cleans local details from the saved museum image for the registered fronts of the figures, umbrellas, buildings, ground and sky. The unseen sides use painted colour plates and modelled surfaces. The shop glass and door incorporate small crops from the generated right-hand elevation. The three directional studies are identified individually above. The source masks, geometry profiles and texture bake are included with the [scene](../src/scenes/paris). The [browser evidence](../evidence/paris/REVIEW.md) shows the result from one movable camera.

## Viewer typography

Baskervville and Instrument Sans are served with the viewer. Each family’s SIL Open Font License is included beside the Latin WOFF2 files. [Baskervville licence](../public/fonts/OFL-Baskervville.txt) · [Instrument Sans licence](../public/fonts/OFL-InstrumentSans.txt).

## Four more works

Each linked record includes the museum's own title, date and credit. Each local source file records the downloaded image URL, image dimensions, pixel crop and SHA-256 of the exact camera reference.

| Work | Museum record | Image and crop |
| --- | --- | --- |
| Johannes Vermeer, *Young Woman with a Water Pitcher*, ca. 1662 | [The Metropolitan Museum of Art, 89.15.21](https://www.metmuseum.org/art/collection/search/437881) | [Full canvas, resized](../references/vermeer/source.json) |
| Utagawa Hiroshige, *Sudden Shower over Shin-Ōhashi Bridge and Atake*, 1857 | [The Metropolitan Museum of Art, JP3174](https://www.metmuseum.org/art/collection/search/37386) | [Exact printed-area crop](../references/hiroshige/source.json) and [full sheet with margins](../public/art/hiroshige/sheet.jpg) |
| Vincent van Gogh, *The Bedroom*, 1889 | [Art Institute of Chicago, 1926.417](https://www.artic.edu/artworks/28560/the-bedroom) | [Chicago's 1889 canvas, full image](../references/bedroom/source.json) |
| Claude Monet, *The Japanese Footbridge*, 1899 | [National Gallery of Art, Washington, 1992.9.1](https://www.nga.gov/artworks/74796-japanese-footbridge) | [Washington's canvas, full image](../references/giverny/source.json) |

The Met and Chicago identify these objects as public domain and provide their reproductions through Open Access. Washington states that its media for this work are in the public domain. [Met Open Access](https://www.metmuseum.org/hubs/open-access) · [Chicago Open Access](https://www.artic.edu/open-access/open-access-images) · [National Gallery of Art image terms](https://www.nga.gov/terms-and-notices).

Each work has three generated direction studies. They imagine what a player might see when turning away from the original. The prompt records name the original and the preceding studies supplied for each generation. [Delft studies](../references/vermeer/concepts) · [Edo studies](../references/hiroshige/concepts) · [Arles studies](../references/bedroom/concepts) · [Giverny studies](../references/giverny/concepts).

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

- *The Starry Night* walkable world by Rockeymen: <https://painting3d.rockeymen.xyz/starry-night/?lang=en>. The collection only links to this live site. No art, assets or code from it are copied into this repository. It is an external benchmark, counted separately from the 25 worlds. The live site informed the gallery presentation, parallax, movement, controls and reset. Each original scene is compared to its own museum painting. Review notes are in [`docs/benchmark.md`](benchmark.md).
- The painting it depicts, Vincent van Gogh's *The Starry Night* (1889, The Museum of Modern Art), is not reproduced here.

## This project

- The Paris scene, shared viewer and tools are original, independent work by the Painting Worlds contributors. They are released under the MIT licence in [`LICENSE`](../LICENSE).
- Runtime dependencies keep their own licences: three.js (MIT) and Vite (MIT). The capture tools use Playwright (Apache-2.0), Pillow (MIT-CMU) and imageio-ffmpeg (BSD-2-Clause, bundling an FFmpeg build under its own licence).

## Paris scene assets

The bake script traces and cleans local details from the saved museum image for the registered fronts of the figures, umbrellas, buildings, ground and sky. The unseen sides use painted colour plates and modelled surfaces. The shop glass and door incorporate small crops from the generated right-hand elevation. The three directional studies are identified individually above. The source masks, geometry profiles and texture bake are included with the [scene](../src/scenes/paris). The [browser evidence](../evidence/paris/REVIEW.md) shows the result from one movable camera.

## Viewer typography

Baskervville and Instrument Sans are served with the viewer. Each family’s SIL Open Font License is included beside the Latin WOFF2 files. [Baskervville licence](../public/fonts/OFL-Baskervville.txt) · [Instrument Sans licence](../public/fonts/OFL-InstrumentSans.txt).

## The other 24 works

Together with Paris, these make the 25 worlds: 24 paintings and one woodblock print (Hiroshige). Each row links the museum's own record. The source file beside it records the downloaded image URL, image dimensions, exact pixel crop, SHA-256 of the exact camera reference, credit line and rights statement. The five marked anchors and the three generated direction studies are in the same reference folder. The museums name the original artists. The reconstructions and the views outside the frame were made for Painting Worlds.

| Museum record | Artist and date | Museum and accession | Files |
| --- | --- | --- | --- |
| [Young Woman with a Water Pitcher](https://www.metmuseum.org/art/collection/search/437881) | Johannes Vermeer, ca. 1662 | The Metropolitan Museum of Art, 89.15.21 | [Source and crop](../references/vermeer/source.json) · [Anchors](../references/vermeer/anchors.jpg) · [Studies](../references/vermeer/concepts) |
| [Sudden Shower over Shin-Ōhashi Bridge and Atake (woodblock print)](https://www.metmuseum.org/art/collection/search/37386) | Utagawa Hiroshige, 1857 | The Metropolitan Museum of Art, JP3174 | [Source and crop](../references/hiroshige/source.json) · [Anchors](../references/hiroshige/anchors.jpg) · [Studies](../references/hiroshige/concepts) |
| [The Bedroom](https://www.artic.edu/artworks/28560/the-bedroom) | Vincent van Gogh, 1889 | The Art Institute of Chicago, 1926.417 | [Source and crop](../references/bedroom/source.json) · [Anchors](../references/bedroom/anchors.jpg) · [Studies](../references/bedroom/concepts) |
| [The Japanese Footbridge](https://www.nga.gov/artworks/74796-japanese-footbridge) | Claude Monet, 1899 | National Gallery of Art, Washington, 1992.9.1 | [Source and crop](../references/giverny/source.json) · [Anchors](../references/giverny/anchors.jpg) · [Studies](../references/giverny/concepts) |
| [Two Men Contemplating the Moon](https://www.metmuseum.org/art/collection/search/438417) | Caspar David Friedrich, ca. 1825–30 | The Metropolitan Museum of Art, 2000.51 | [Source and crop](../references/moonwatchers/source.json) · [Anchors](../references/moonwatchers/anchors.jpg) · [Studies](../references/moonwatchers/concepts) |
| [A Sunday on La Grande Jatte](https://www.artic.edu/artworks/27992) | Georges Seurat, 1884–86, border added 1888–89 | The Art Institute of Chicago, 1926.224 | [Source and crop](../references/grande-jatte/source.json) · [Anchors](../references/grande-jatte/anchors.jpg) · [Studies](../references/grande-jatte/concepts) |
| [Wheat Field with Cypresses](https://www.metmuseum.org/art/collection/search/436535) | Vincent van Gogh, 1889 | The Metropolitan Museum of Art, 1993.132 | [Source and crop](../references/wheat-cypresses/source.json) · [Anchors](../references/wheat-cypresses/anchors.jpg) · [Studies](../references/wheat-cypresses/concepts) |
| [On the Beach at Trouville](https://www.metmuseum.org/art/collection/search/435749) | Eugène Boudin, 1863 | The Metropolitan Museum of Art, 07.88.4 | [Source and crop](../references/trouville/source.json) · [Anchors](../references/trouville/anchors.jpg) · [Studies](../references/trouville/concepts) |
| [The Oxbow](https://www.metmuseum.org/art/collection/search/10497) | Thomas Cole, 1836 | The Metropolitan Museum of Art, 08.228 | [Source and crop](../references/oxbow/source.json) · [Anchors](../references/oxbow/anchors.jpg) · [Studies](../references/oxbow/concepts) |
| [The Rocky Mountains, Lander's Peak](https://www.metmuseum.org/art/collection/search/10154) | Albert Bierstadt, 1863 | The Metropolitan Museum of Art, 07.123 | [Source and crop](../references/landers-peak/source.json) · [Anchors](../references/landers-peak/anchors.jpg) · [Studies](../references/landers-peak/concepts) |
| [Heart of the Andes](https://www.metmuseum.org/art/collection/search/10481) | Frederic Edwin Church, 1859 | The Metropolitan Museum of Art, 09.95 | [Source and crop](../references/andes/source.json) · [Anchors](../references/andes/anchors.jpg) · [Studies](../references/andes/concepts) |
| [Snap the Whip](https://www.metmuseum.org/art/collection/search/11140) | Winslow Homer, 1872 | The Metropolitan Museum of Art, 50.41 | [Source and crop](../references/snap-the-whip/source.json) · [Anchors](../references/snap-the-whip/anchors.jpg) · [Studies](../references/snap-the-whip/concepts) |
| [The Dance Class](https://www.metmuseum.org/art/collection/search/438817) | Edgar Degas, 1874 | The Metropolitan Museum of Art, 1987.47.1 | [Source and crop](../references/dance-class/source.json) · [Anchors](../references/dance-class/anchors.jpg) · [Studies](../references/dance-class/concepts) |
| [The Boulevard Montmartre on a Winter Morning](https://www.metmuseum.org/art/collection/search/437310) | Camille Pissarro, 1897 | The Metropolitan Museum of Art, 60.174 | [Source and crop](../references/winter-boulevard/source.json) · [Anchors](../references/winter-boulevard/anchors.jpg) · [Studies](../references/winter-boulevard/concepts) |
| [Campo Sant'Angelo, Venice](https://www.metmuseum.org/art/collection/search/438103) | Canaletto (Giovanni Antonio Canal), 1730s | The Metropolitan Museum of Art, 2019.141.5 | [Source and crop](../references/campo-angelo/source.json) · [Anchors](../references/campo-angelo/anchors.jpg) · [Studies](../references/campo-angelo/concepts) |
| [Salisbury Cathedral from the Bishop's Grounds](https://www.metmuseum.org/art/collection/search/435922) | John Constable, ca. 1825 | The Metropolitan Museum of Art, 50.145.8 | [Source and crop](../references/salisbury/source.json) · [Anchors](../references/salisbury/anchors.jpg) · [Studies](../references/salisbury/concepts) |
| [The Repast of the Lion](https://www.metmuseum.org/art/collection/search/438822) | Henri Rousseau (le Douanier), ca. 1907 | The Metropolitan Museum of Art, 51.112.5 | [Source and crop](../references/lion-repast/source.json) · [Anchors](../references/lion-repast/anchors.jpg) · [Studies](../references/lion-repast/concepts) |
| [Mont Sainte-Victoire and the Viaduct of the Arc River Valley](https://www.metmuseum.org/art/collection/search/435877) | Paul Cézanne, 1882–85 | The Metropolitan Museum of Art, 29.100.64 | [Source and crop](../references/sainte-victoire/source.json) · [Anchors](../references/sainte-victoire/anchors.jpg) · [Studies](../references/sainte-victoire/concepts) |
| [A Woman and Two Men in an Arbor](https://www.metmuseum.org/art/collection/search/436679) | Pieter de Hooch, ca. 1657–58 | The Metropolitan Museum of Art, 1976.100.25 | [Source and crop](../references/dutch-arbor/source.json) · [Anchors](../references/dutch-arbor/anchors.jpg) · [Studies](../references/dutch-arbor/concepts) |
| [Weaning the Calves](https://www.metmuseum.org/art/collection/search/435703) | Rosa Bonheur, 1879 | The Metropolitan Museum of Art, 87.15.109 | [Source and crop](../references/calves/source.json) · [Anchors](../references/calves/anchors.jpg) · [Studies](../references/calves/concepts) |
| [By the Seashore](https://www.metmuseum.org/art/collection/search/437430) | Auguste Renoir, 1883 | The Metropolitan Museum of Art, 29.100.125 | [Source and crop](../references/seashore/source.json) · [Anchors](../references/seashore/anchors.jpg) · [Studies](../references/seashore/concepts) |
| [Young Woman Knitting](https://www.metmuseum.org/art/collection/search/437159) | Berthe Morisot, ca. 1883 | The Metropolitan Museum of Art, 67.187.89 | [Source and crop](../references/knitting/source.json) · [Anchors](../references/knitting/anchors.jpg) · [Studies](../references/knitting/concepts) |
| [The Child's Bath](https://www.artic.edu/artworks/111442) | Mary Cassatt, 1893 | The Art Institute of Chicago, 1910.2 | [Source and crop](../references/childs-bath/source.json) · [Anchors](../references/childs-bath/anchors.jpg) · [Studies](../references/childs-bath/concepts) |
| [The Bridge at Villeneuve-la-Garenne](https://www.metmuseum.org/art/collection/search/437680) | Alfred Sisley, 1872 | The Metropolitan Museum of Art, 64.287 | [Source and crop](../references/villeneuve-bridge/source.json) · [Anchors](../references/villeneuve-bridge/anchors.jpg) · [Studies](../references/villeneuve-bridge/concepts) |

The Hiroshige source also keeps the [full sheet with margins](../public/art/hiroshige/sheet.jpg). The identifiers and museum URLs above match `src/catalog-additions.json` and each `source.json`. Titles use the form the gallery shows. Where a museum's own title is longer, `source.json` records it as `museum_title`.

## Rights

- The Art Institute of Chicago marks its works `is_public_domain: true` and publishes their images under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). [AIC open-access terms](https://www.artic.edu/open-access/open-access-images).
- The Metropolitan Museum of Art identifies its works as public domain and provides the images through [Open Access](https://www.metmuseum.org/hubs/open-access).
- The National Gallery of Art states that the media for *The Japanese Footbridge* are in the public domain. [Image terms](https://www.nga.gov/terms-and-notices).

Each `source.json` records the rights statement the museum gave for that work.

## Generated direction studies

Every world has three generated direction studies (`left-90`, `right-90`, `back-180`) in `references/<id>/concepts/`, with `prompts.json` naming the original and any earlier studies supplied. They imagine what a player might see when turning away from the original. They are not works by the artist and not renders of the world. The Child's Bath folder also holds a material reference. Some folders include a `review.md`.

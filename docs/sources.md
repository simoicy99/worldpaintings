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

- *The Starry Night* walkable world by Rockeymen: <https://painting3d.rockeymen.xyz/starry-night/?lang=en>. The collection only links to this live site. No art, assets or code from it are copied into this repository. It is an external benchmark, counted separately from the 45 worlds. The live site informed the gallery presentation, parallax, movement, controls and reset. Each original scene is compared to its own museum painting. Review notes are in [`docs/benchmark.md`](benchmark.md).
- The painting it depicts, Vincent van Gogh's *The Starry Night* (1889, The Museum of Modern Art), is not reproduced here.

## This project

- The Paris scene, shared viewer and tools are original, independent work by the Painting Worlds contributors. They are released under the MIT licence in [`LICENSE`](../LICENSE).
- Runtime dependencies keep their own licences: three.js (MIT), Vite (MIT) and, for the creator, ONNX Runtime Web (MIT), the Depth Anything V2 Small model (Apache-2.0) and the optional U²-Net-P model (Apache-2.0); see [Create a world: third-party components](#create-a-world-third-party-components). The capture tools use Playwright (Apache-2.0), Pillow (MIT-CMU) and imageio-ffmpeg (BSD-2-Clause, bundling an FFmpeg build under its own licence).

## Paris scene assets

The bake script traces and cleans local details from the saved museum image for the registered fronts of the figures, umbrellas, buildings, ground and sky. The unseen sides use painted colour plates and modelled surfaces. The shop glass and door incorporate small crops from the generated right-hand elevation. The three directional studies are identified individually above. The source masks, geometry profiles and texture bake are included with the [scene](../src/scenes/paris). The [browser evidence](../evidence/paris/REVIEW.md) shows the result from one movable camera.

## Viewer typography

Baskervville and Instrument Sans are served with the viewer. Each family’s SIL Open Font License is included beside the Latin WOFF2 files. [Baskervville licence](../public/fonts/OFL-Baskervville.txt) · [Instrument Sans licence](../public/fonts/OFL-InstrumentSans.txt).

## The other 44 works

Together with Paris, these make the 45 worlds: 44 paintings and one woodblock print (Hiroshige). The 44 paintings include a pair of folding screens (Kōrin, shown from one screen) and a painted manuscript folio (the Mughal workshop’s *Krishna Lifts Mount Govardhan*). The first 25 worlds are the five core worlds and the first 20 rows of `src/catalog-additions.json`. The 20 after them are the second part of the table, and each has a written review at `evidence/<id>/REVIEW.md`. Their credits come from `src/catalog-additions.json` and each `source.json`. Each row links the museum's own record, which is also the public record behind the world’s direct link `?world=<id>`. The source file beside it records the downloaded image URL, image dimensions, exact pixel crop, SHA-256 of the exact camera reference, credit line and rights statement. The five marked anchors and the three generated direction studies are in the same reference folder. The museums name the original artists. The reconstructions and the views outside the frame were made for Painting Worlds.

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
| [The Harvesters](https://www.metmuseum.org/art/collection/search/435809) | Pieter Bruegel the Elder, 1565 | The Metropolitan Museum of Art, 19.164 | [Source and crop](../references/harvesters/source.json) · [Anchors](../references/harvesters/anchors.jpg) · [Studies](../references/harvesters/concepts) |
| [View of Toledo](https://www.metmuseum.org/art/collection/search/436575) | El Greco (Domenikos Theotokopoulos), ca. 1599–1600 | The Metropolitan Museum of Art, 29.100.6 | [Source and crop](../references/toledo/source.json) · [Anchors](../references/toledo/anchors.jpg) · [Studies](../references/toledo/concepts) |
| [Washington Crossing the Delaware](https://www.metmuseum.org/art/collection/search/11417) | Emanuel Leutze, 1851 | The Metropolitan Museum of Art, 97.34 | [Source and crop](../references/delaware-crossing/source.json) · [Anchors](../references/delaware-crossing/anchors.jpg) · [Studies](../references/delaware-crossing/concepts) |
| [The Death of Socrates](https://www.metmuseum.org/art/collection/search/436105) | Jacques Louis David, 1787 | The Metropolitan Museum of Art, 31.45 | [Source and crop](../references/socrates/source.json) · [Anchors](../references/socrates/anchors.jpg) · [Studies](../references/socrates/concepts) |
| [Madame X (Virginie Amélie Avegno Gautreau)](https://www.metmuseum.org/art/collection/search/12127) | John Singer Sargent, 1883–84 | The Metropolitan Museum of Art, 16.53 | [Source and crop](../references/madame-x/source.json) · [Anchors](../references/madame-x/anchors.jpg) · [Studies](../references/madame-x/concepts) |
| [The Card Players](https://www.metmuseum.org/art/collection/search/435868) | Paul Cézanne, 1890–92 | The Metropolitan Museum of Art, 61.101.1 | [Source and crop](../references/card-players/source.json) · [Anchors](../references/card-players/anchors.jpg) · [Studies](../references/card-players/concepts) |
| [The Horse Fair](https://www.metmuseum.org/art/collection/search/435702) | Rosa Bonheur, 1852–55 | The Metropolitan Museum of Art, 87.25 | [Source and crop](../references/horse-fair/source.json) · [Anchors](../references/horse-fair/anchors.jpg) · [Studies](../references/horse-fair/concepts) |
| [Circus Sideshow (Parade de cirque)](https://www.metmuseum.org/art/collection/search/437654) | Georges Seurat, 1887–88 | The Metropolitan Museum of Art, 61.101.17 | [Source and crop](../references/circus-sideshow/source.json) · [Anchors](../references/circus-sideshow/anchors.jpg) · [Studies](../references/circus-sideshow/concepts) |
| [Interior of the Oude Kerk, Delft](https://www.metmuseum.org/art/collection/search/438490) | Emanuel de Witte, probably 1650 | The Metropolitan Museum of Art, 2001.403 | [Source and crop](../references/oude-kerk/source.json) · [Anchors](../references/oude-kerk/anchors.jpg) · [Studies](../references/oude-kerk/concepts) |
| [Island of the Dead](https://www.metmuseum.org/art/collection/search/435683) | Arnold Böcklin, 1880 | The Metropolitan Museum of Art, 26.90 | [Source and crop](../references/island-dead/source.json) · [Anchors](../references/island-dead/anchors.jpg) · [Studies](../references/island-dead/concepts) |
| [The Basket of Apples](https://www.artic.edu/artworks/111436) | Paul Cezanne, c. 1893 | The Art Institute of Chicago, 1926.252 | [Source and crop](../references/basket-apples/source.json) · [Anchors](../references/basket-apples/anchors.jpg) · [Studies](../references/basket-apples/concepts) |
| [The Song of the Lark](https://www.artic.edu/artworks/94841) | Jules Breton, 1884 | The Art Institute of Chicago, 1894.1033 | [Source and crop](../references/song-lark/source.json) · [Anchors](../references/song-lark/anchors.jpg) · [Studies](../references/song-lark/concepts) |
| [Irises at Yatsuhashi (Eight Bridges) (pair of folding screens; one shown)](https://www.metmuseum.org/art/collection/search/39664) | Ogata Kōrin, after 1709 | The Metropolitan Museum of Art, 53.7.1, .2 | [Source and crop](../references/eight-bridges/source.json) · [Anchors](../references/eight-bridges/anchors.jpg) · [Studies](../references/eight-bridges/concepts) |
| [The Gulf Stream](https://www.metmuseum.org/art/collection/search/11122) | Winslow Homer, 1899; reworked by 1906 | The Metropolitan Museum of Art, 06.1234 | [Source and crop](../references/gulf-stream/source.json) · [Anchors](../references/gulf-stream/anchors.jpg) · [Studies](../references/gulf-stream/concepts) |
| [Improvisation No. 30 (Cannons)](https://www.artic.edu/artworks/8991) | Vasily Kandinsky, 1913 | The Art Institute of Chicago, 1931.511 | [Source and crop](../references/improvisation-30/source.json) · [Anchors](../references/improvisation-30/anchors.jpg) · [Studies](../references/improvisation-30/concepts) |
| [At the Moulin Rouge](https://www.artic.edu/artworks/61128) | Henri de Toulouse-Lautrec, 1892–95 | The Art Institute of Chicago, 1928.610 | [Source and crop](../references/moulin-rouge/source.json) · [Anchors](../references/moulin-rouge/anchors.jpg) · [Studies](../references/moulin-rouge/concepts) |
| [The Flowering Orchard](https://www.metmuseum.org/art/collection/search/436527) | Vincent van Gogh, 1888 | The Metropolitan Museum of Art, 56.13 | [Source and crop](../references/flowering-orchard/source.json) · [Anchors](../references/flowering-orchard/anchors.jpg) · [Studies](../references/flowering-orchard/concepts) |
| [Still Life with a Skull and a Writing Quill](https://www.metmuseum.org/art/collection/search/435904) | Pieter Claesz, 1628 | The Metropolitan Museum of Art, 49.107 | [Source and crop](../references/vanitas/source.json) · [Anchors](../references/vanitas/anchors.jpg) · [Studies](../references/vanitas/concepts) |
| [Prayer in the Mosque](https://www.metmuseum.org/art/collection/search/436482) | Jean-Léon Gérôme, by 1874 | The Metropolitan Museum of Art, 87.15.130 | [Source and crop](../references/prayer-mosque/source.json) · [Anchors](../references/prayer-mosque/anchors.jpg) · [Studies](../references/prayer-mosque/concepts) |
| [“Krishna Holds Up Mount Govardhan to Shelter the Villagers of Braj”, Folio from a Harivamsa (shown in the gallery as *Krishna Lifts Mount Govardhan*)](https://www.metmuseum.org/art/collection/search/448183) | Mughal court workshop (artist unrecorded), ca. 1590–95 | The Metropolitan Museum of Art, 28.63.1 | [Source and crop](../references/govardhan/source.json) · [Anchors](../references/govardhan/anchors.jpg) · [Studies](../references/govardhan/concepts) |

### Full attribution: the Mughal workshop folio and the Kōrin screen

- **Krishna Lifts Mount Govardhan** (`govardhan`). The Met’s title is *“Krishna Holds Up Mount Govardhan to Shelter the Villagers of Braj”, Folio from a Harivamsa (The Legend of Hari (Krishna))*. Dated ca. 1590–95. Ink, opaque watercolor, and gold on paper. The Metropolitan Museum of Art, Purchase, Edward C. Moore Jr. Gift, 1928, 28.63.1. [Record](https://www.metmuseum.org/art/collection/search/448183). The Met record names no artist, so the gallery credits a **Mughal court workshop (artist unrecorded)**. That wording is this project’s descriptive label for an unknown person or group. It is not the museum’s attribution and does not name anyone. `references/govardhan/source.json` records it as `artist_display` with an `artist_note`, and keeps the museum title and credit line unchanged. Source: `https://images.metmuseum.org/CRDImages/is/original/DP231327.jpg`, 2818 × 3873; the world uses the 1120 × 1650 crop in `public/art/govardhan/original.jpg`.
- **Irises at Yatsuhashi (Eight Bridges)** (`eight-bridges`). Ogata Kōrin, after 1709. Pair of six-panel folding screens; ink and color on gold leaf on paper. The Metropolitan Museum of Art, Purchase, Louisa Eldridge McBurney Gift, 1953, 53.7.1, .2. [Record](https://www.metmuseum.org/art/collection/search/39664). The Met’s uploaded reproduction (`DT231.jpg`, 2000 × 970) shows **one** screen of the pair, not both. The accession and credit line cover the pair. The world starts from a letterboxing crop (source pixels x 50–1954, y 52–922) that removes the photographic surround and no painted area, scaled to 1680 × 768. The paths beyond the painted surface are imagined.

These are two of the 20 newest works. For the other 18, the credit line in `src/catalog-additions.json` is the museum’s credit line followed by the accession number, matching `credit_line` in each `source.json`.

The Hiroshige source also keeps the [full sheet with margins](../public/art/hiroshige/sheet.jpg). The identifiers and museum URLs above match `src/catalog-additions.json` and each `source.json`. Titles use the form the gallery shows. Where a museum's own title is longer, `source.json` records it as `museum_title`.

## Create a world: third-party components

The creator (`?create=1`) adds the following. None of it is part of the 45 curated worlds’ reconstructions.

**Depth model and runtime.** Full details, sizes and hashes are in [`public/studio-model/THIRD_PARTY.md`](../public/studio-model/THIRD_PARTY.md).

- *Depth Anything V2 Small*, quantized ONNX (`model_quantized.onnx`, 27,258,801 bytes, SHA-256 `fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d`). From `onnx-community/depth-anything-v2-small` at revision `4472b7362082ad9968fee890ca0f1e5aca36b93d`. Base model `depth-anything/Depth-Anything-V2-Small`. Licence: **Apache-2.0** (text in `public/studio-model/depth-anything-v2-small/LICENSE.txt`). Only the Small checkpoint has this licence; the larger checkpoints are not used. Credit: Yang et al., *Depth Anything V2*, 2024, arXiv:2406.09414. No modifications were made.
- *ONNX Runtime Web* 1.31.1 (MIT, © Microsoft Corporation; `public/studio-model/onnxruntime-web.LICENSE.txt`), CPU WebAssembly build only.
- *U²-Net-P* (`u2netp/u2netp.onnx`, 4,574,861 bytes, SHA-256 `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`), an optional foreground mask run after depth. rembg’s ONNX export of the checkpoint from [U-2-Net](https://github.com/xuebinqin/U-2-Net) (Apache-2.0, © Xuebin Qin; text in `public/studio-model/u2netp/LICENSE.txt`). Credit: Qin et al., *U²-Net*, Pattern Recognition 106, 2020, arXiv:2005.09007. No rembg code is shipped. It is served from this site only, because the GitHub release it came from sends no CORS headers. No modifications were made.
- The first depth estimate downloads about 42 MB (the depth model and the WASM file), and about 47 MB with U²-Net-P. The depth model and WASM are served from this site first, and from the pinned public copies named in `THIRD_PARTY.md` if that fails. Hashes are checked either way. Image pixels are never sent to any of them.

**Open collections searched by title.** Only the typed title or artist is sent, and only to the two remote services, and only when someone searches.

- Art Institute of Chicago public API (`api.artic.edu`), public-domain works only; images from its IIIF server, CC0 as above.
- Wikimedia Commons API and image hosts, files under a free licence (public domain, CC0, CC BY, CC BY-SA); each result shows the credit text the source gave. A file under a CC BY or CC BY-SA licence carries that licence’s attribution terms, which a person reusing the image should follow.
- Both are called directly from the visitor’s browser. This project operates no search or image proxy.

**Bundled search data, searched on the visitor’s device.** No request is made with the typed words.

- `public/studio-search/nga-paintings.json`, `nga-drawings.json` and `nga-prints.json`: title, artist, year, object id and image id for open-access works, built by `tools/build_nga_index.py` from [NationalGalleryOfArt/opendata](https://github.com/NationalGalleryOfArt/opendata) (CC0) at the pinned commit [`e7baa332e7e5bef08922101828ca07416694c627`](https://github.com/NationalGalleryOfArt/opendata/tree/e7baa332e7e5bef08922101828ca07416694c627). The shards hold 2,919 paintings, 6,790 drawings and 27,789 prints. A chosen result’s image is downloaded from `api.nga.gov` IIIF.
- `public/studio-search/recognized/`: local, downsampled copies of 11 famous works for the lookup in `src/studio/sources/recognized.ts`. One of them is a NASA photograph, not a painting. `receipts.json` there records each object reference, Wikimedia Commons file page and licence term, and notes where a museum object link could not be machine-confirmed.

**Pictures of your own.** They are read, resized and kept in the visitor’s own browser. The project never receives them and has no rights in them. The visitor is responsible for having the right to use a picture they choose. A picture found by title keeps the credit and source link the collection supplied, shown in the world’s credits dialog.

## Toledo stone textures

The Toledo stair stones use *Lichen Rock* by [Rico Cilliers](https://polyhaven.com/a/lichen_rock), published on Poly Haven. The material is released under [CC0](https://polyhaven.com/license), so anyone may reuse it without seeking permission. The three files in `public/art/toledo/` are `lichen_rock_arm_1k.jpg`, `lichen_rock_diff_1k.jpg` and `lichen_rock_nor_gl_1k.jpg`, each a 1024 pixel JPEG used without modification. The research note on how the maps are applied is [`docs/game-rendering.md`](game-rendering.md).

## Rights

- The Art Institute of Chicago marks its works `is_public_domain: true` and publishes their images under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). [AIC open-access terms](https://www.artic.edu/open-access/open-access-images).
- The Metropolitan Museum of Art identifies its works as public domain and provides the images through [Open Access](https://www.metmuseum.org/hubs/open-access).
- The National Gallery of Art states that the media for *The Japanese Footbridge* are in the public domain. [Image terms](https://www.nga.gov/terms-and-notices).
- The twenty newest works use sixteen Metropolitan Museum of Art records and four Art Institute of Chicago records (*The Basket of Apples*, *The Song of the Lark*, *Improvisation No. 30 (Cannons)*, *At the Moulin Rouge*). The two museums’ terms above apply to them. Each museum’s own record and its stated rights are in each work’s `source.json` (the Met’s *Public domain. Open Access.*).

Each `source.json` records the rights statement the museum gave for that work.

## Generated direction studies

Each of the 45 worlds has three generated direction studies (`left-90`, `right-90`, `back-180`) in `references/<id>/concepts/`. Each `prompts.json` names the original and any earlier studies supplied. They imagine what a player might see when turning away from the original. They are not works by the artist and not renders of the world. The Child's Bath folder also holds a material reference. Some folders include a `review.md`.

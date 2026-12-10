# Paris Street; Rainy Day

**Passed for the first public release on 9 December 2026.** One original, walkable painting. The opening view uses the museum’s complete 1686 × 1309 image. All screenshots and walks below come from the same Three.js world. [Play the viewer](https://simoicy99.github.io/worldpaintings/) · [Source revision](https://github.com/simoicy99/worldpaintings/tree/baf2f6ccd388e344ab3c5fcf40ecdd3bfa94d8fa).

![The museum painting on the left and the browser render on the right](capture/compare-front.jpg)

The lamp, couple, two umbrellas and narrow building corner hold their positions at reset. A sidestep of 1.75 m moves the lamp 24.7% of the frame width and the distant cornice 2.5%, a factor of 10.1. The near objects can be passed and viewed from the reverse. [Close view of the couple](capture/couple-close.jpg) · [Under the umbrellas](capture/umbrella-underside.jpg).

## The two walks

| Walk | What happened | Watch |
| --- | --- | --- |
| Across the junction | Crossed the curb, passed left of the lamp and reached the wedge’s door and glazed bays. Straight-line displacement **41.9 m**. | [Walk to the wedge](https://simoicy99.github.io/worldpaintings/review/paris/walk-to-wedge.mp4) · [Endpoint](capture/route-1-wedge.jpg) |
| Past the couple | Stayed on the sidewalk and turned toward the starting point. Their coat backs, raised umbrellas, the shop and the continuation of the street are visible. Straight-line displacement **6.2 m**. | [Pass the couple](https://simoicy99.github.io/worldpaintings/review/paris/walk-past-couple.mp4) · [Endpoint](capture/route-2-pair.jpg) |

Both routes use keyboard and mouse input. The uninterrupted recording includes the reset between them. [Both walks in one recording](https://simoicy99.github.io/worldpaintings/review/paris/walks.mp4) · [Exact route inputs](../../tools/capture/paris.json) · [Measured endpoints and clip timings](capture/walk-excerpts.json).

## Five measurements against the museum crop

Each source point was marked before fitting the scene. A normalized error is the Euclidean distance between source and projected image coordinates after dividing each axis by its full image dimension. The pixel column gives Euclidean distance in the native image. Median normalized error **0.00547**. [Annotated source](../../references/paris/anchors.jpg) · [Five source and world points](capture/landmarks.json) · [Individual projections](capture/anchor-errors.json).

| Feature | Museum pixel x, y | Normalized error | Error in native pixels |
| --- | --- | ---: | ---: |
| Wedge cornice bend | 452, 152 | 0.00698 | 11.6 |
| Green lamp foot | 823, 973 | 0.00519 | 6.8 |
| Man’s hat crown | 1004, 446 | 0.00547 | 7.3 |
| Shared umbrella ferrule | 1127, 270 | 0.00467 | 7.4 |
| Curb at the lower edge | 657, 1308 | 0.00702 | 9.7 |

Camera height 1.70 m, vertical field of view 54.72°, pitch −3.56°. The Art Institute’s graphite study established the diverging street lines. The canvas set the colours and crop. Three generated paintings informed the side and rear views. Beyond the canvas the streets are imagined. [Frozen references, concepts and overhead plan](../../references/paris) · [Top-down render of the built geometry](capture/overhead-render.jpg) · [Museum painting](https://www.artic.edu/artworks/20684) · [Preparatory drawing](https://www.artic.edu/artworks/210484).

## Light, surroundings and touch

I inspected the fixed front, both quarter turns, the reverse street, the 62° upward view and the 84° zenith. The pale cloud ceiling continues beyond the roofs. The undersides of umbrellas and the feet of figures remain darker than the wet flags. Pale reflections break across the setts as the viewpoint moves. The explicit lighting test requires an inspected direction, an independently inspected moved-route image and a written observation. The pinned validator and the lighting extension both passed. [Wet pavement after moving](capture/wet-pavement.jpg) · [Lighting evidence and all six directions](manifest.json) · [Validator results](validation.json).

I checked **390 × 844 CSS pixels** in Chrome 159.0.8154.58 with emulated touch on an Apple M5 Mac. The embedded stage shows the museum crop. Expanding fills the portrait viewport and reveals the figures’ feet. Walking, looking, simultaneous two-finger input, reset and comparison worked. During 6.0 seconds of active touch, the median and 95th-percentile frame intervals were 16.7 and 16.7 ms. Physical-phone frame rate is unmeasured. [Phone walkthrough](https://simoicy99.github.io/worldpaintings/review/paris/mobile.mp4) · [Initial phone view](capture/mobile-emulated-page.jpg) · [Expanded phone view](public-phone-expanded.jpg).

The browser capture reported 0 errors. Independent inspection found 111 meshes and 80 distinct geometries, all with finite attributes and valid indices. Two simultaneous loads produced matching navigation and named groups. A clean install and build reproduced the release files byte for byte. [Capture and timing data](capture/capture.json) · [Geometry and reload checks](capture/geometry.json) · [Clean-build checksums](build.json).

A fresh browser session fetched **1.99 MB** from the public site across 34 same-origin responses, including headers, and reached the ready state in 1.31 seconds on the review connection. The desktop reset screenshot matched its starting image with a mean RGB difference of 0.00/255. The museum-number and Starry Night searches, original and comparison dialogs, full-screen controls and touch layout worked on the published URL. [Public browser measurements](public-check.json) · [Video playback checks](public-media.json).

## Largest remaining mismatch

The wet cobbles lose Caillebotte’s irregular brushwork as you step away from the opening view. Across the junction they settle into a repeating rectangular pattern, with more even highlights than the broad, broken reflections in the painting. The difference is most visible during the first walk. [Crossing at eye level](capture/route-1-wedge-approach.jpg) · [Original and render](capture/compare-front.jpg).

The review led to changes in the paving, umbrella shading, distant people, wedge shopfront and the lower garments visible in full-height portrait. [Images from earlier revisions](revisions).

## Production and cost

Claude Code with Fable authored the Paris scene against the frozen brief. Its main art session ran 96.7 minutes, with an overlapping 8.9-minute pass on the far pedestrians. I ended the main session at the reviewed art revision. Codex directed the shared viewer and independently verified the resulting scene in Chrome. Devin’s installed account was signed out, so the separate engineering work went through the available Claude Code installation. Rockeymen’s live *The Starry Night* supplied the navigation benchmark. [Benchmark observations and pinned workflow](../../docs/benchmark.md).

Claude Code reported **$51.88** in usage estimates across the recorded runs on a subscription. The three directional image generations and coordination did not expose a price. The actual billed total is unknown. Visiting the published scene makes zero model calls. [Worker times and itemized estimates](authoring-cost.json).

# Painting Worlds

[Enter the public viewer](https://simoicy99.github.io/worldpaintings/) · [All comparisons, walks and phone recordings](https://simoicy99.github.io/worldpaintings/review/) · [View the twenty new paintings](new-worlds.jpg)

The gallery contains 25 playable worlds. Twenty museum paintings join Caillebotte, Vermeer, Van Gogh, Monet and Hiroshige in the original five. The result is 24 paintings and one woodblock print. The live Starry Night is the external navigation and art-direction benchmark. [Benchmark notes](../../docs/benchmark.md)

## What was saved

Every addition has its own original museum crop, three generated directional concepts, a labelled overhead plan, a component inventory, five measured landmarks, two walk routes and their recordings. The twenty additions use eighteen Metropolitan Museum of Art records and two Art Institute of Chicago records. In Paris, the museum canvas and Caillebotte’s preparatory drawing are separate references. [Sources and credits](../../docs/sources.md) · [Source and plan audit](reference-audit.json) · [Paris preparatory drawing](../../references/paris/drawing.jpg)

## Walks and lighting

I reviewed the opening against each museum image, looked around its surroundings, and inspected both reached endpoints and the touch recording. All 50 routes reached their target regions using the viewer’s pedestrian controls. The recordings cover 627 metres of travel. All 125 image anchors correspond to objects in the 3D scenes. Each review describes the visible light in a fixed view and after walking. [Acceptance records](acceptance.json)

The unmodified validator at commit `01fe169ea27fd59cc54d41110c6088d8d9840dfa` passed all 25 worlds. The additional gate requires a written lighting observation and separate valid images from the fixed camera and a completed walk. With Paris lighting removed, or with the same fixed photograph supplied for both views, the local gate rejected the evidence. The pinned suite passed 26 tests and the project suite passed 127. TypeScript and the production build passed. [Negative controls](lighting-negative-controls.json) · [Lighting tests](../../tools/test_validate.py)

## Playing and jumping

Press **Space** or tap **Jump**. The public check measured a 0.60 m apex at each opening, movement while airborne and a return to the standing surface. On Sisley’s bridge, the route climbed 4.79 m above the starting level before a 0.60 m jump and landing on the deck. Positive elevated-surface checks also included Monet’s footbridge, Hiroshige’s bridge and Degas’s tribune. [Keyboard and touch evidence](public-jumps.json) · [Sisley’s deck](sisley-bridge-jump.jpg) · [Degas’s tribune](degas-tribune-jump.jpg) · [Monet and Hiroshige](bridge-jumps.jpg)

## Phone and public playback

I checked all 25 worlds in Chrome’s portrait touch emulation and in WebKit using an iPhone device profile on a Mac. Chrome recorded simultaneous movement and looking, the jump, original, comparison and reset. WebKit opened every 3D scene and exercised jump, comparison, the museum original and zoom, reset and gallery navigation. Physical-device performance was unmeasured. [WebKit check](public-iphone-webkit.json) · [WebKit phone image](public-iphone-webkit.jpg) · [Desktop gallery](gallery/gallery-desktop.jpg) · [Phone gallery](gallery/gallery-phone.jpg) · [Gallery checks](public-gallery.json)

The deployed files matched the local evidence for 25 comparisons and 50 films. Chrome decoded all 50 films and opened all 50 timed walk links at the intended playhead. Across the 25 live opening frames, the largest mean difference from the saved render in any colour channel was 2.69 on a scale of 0–255. [Playback checks](public-media.json) · [Timed links](public-walk-links.json) · [Live frame comparison](public-render.json)

## Largest visible difference

The opening camera preserves the painter’s composition more convincingly than the unseen sides of people and trees. This stands out when you circle Renoir’s chair. The cane, skirt and sitter separate spatially, but her bonnet, jaw and white collar turn into broader, sharper patches in profile. In the landscapes, tree crowns also lose fine brushwork from the reverse. [Renoir’s two walks](../seashore/REVIEW.md) · [Original and render](https://simoicy99.github.io/worldpaintings/review/seashore/compare-front.jpg)

## Cost and authorship

Claude Code reported **$369.15** in usage estimates for the expansion, viewer and evidence work and Vermeer close-up. Adding the earlier Paris and four-world ledgers gives **$491.35** across the recorded project. Image generation, Codex and the invoice total were unavailable. The static viewer makes no model calls during play. Fable worked on the Paris scene from its frozen brief. Claude Code implemented the scenes and shared viewer. Devin had no authenticated project access. [Expansion ledger](authoring-cost.json) · [Paris ledger](../paris/authoring-cost.json) · [Earlier gallery ledger](../collection/authoring-cost.json)

The hosted checks above ran against the Pages release `1e48d12523139bb3b376717f862eda850357b96f`. Its source, artwork, reference studies, evidence and scene code are in the [personal repository](https://github.com/simoicy99/worldpaintings).

The final evidence update adds the public jump report and WebKit screenshot to the same viewer build. [Verified public files](release.json) · [Production build and test counts](tests.json)

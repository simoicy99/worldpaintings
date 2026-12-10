# Painting Worlds collection review

The gallery opens five walkable worlds, including the previously accepted Paris street. On desktop it follows the benchmark’s three-column gallery and opens a selected work in a full-window scene. On a phone the paintings form a single column. The gallery preserves the portrait proportions of the Vermeer canvas and Hiroshige print. Each world has an original-image panel, comparison slider, reset control and a way back to the collection. [Play the published gallery](https://simoicy99.github.io/worldpaintings/) · [Desktop](gallery-desktop.jpg) · [Phone](gallery-phone.jpg) · [Benchmark observations](../../docs/benchmark.md).

## Eight walks and four phone checks

| New work | First walk | Second walk | Evidence |
| --- | --- | --- | --- |
| Young Woman with a Water Pitcher | Follow the table to the brass basin | Return to the entry and look across the room | [Comparison, films and measured camera](../vermeer/REVIEW.md) |
| Sudden Shower over Shin-Ōhashi Bridge and Atake | Descend from the lookout to the walkers holding parasols | Take the ramp to the water and look up at the trestles | [Comparison, films and measured camera](../hiroshige/REVIEW.md) |
| The Bedroom | Pass between the chair and the bed to the washstand | Walk beside the pillows and turn toward the blue entrance | [Comparison, films and measured camera](../bedroom/REVIEW.md) |
| The Japanese Footbridge | Follow the east bank to the foot of the bridge | Enter from the west and look down at the lilies from the crown | [Comparison, films and measured camera](../giverny/REVIEW.md) |

The desktop films record keyboard and look input. Each walk begins at the painter’s viewpoint and ends at its named destination. For each new work, I also reviewed simultaneous touch-pad movement and a second-finger turn, the enlarged original, the comparison and reset in Chrome at 390 × 844 CSS pixels. These four mobile recordings use phone emulation on a Mac. The original Paris walking and phone checks are in its [evidence folder](../paris).

## Public release checks

- I opened all five worlds by title on the public site and by direct link. Artist searches, “Ohashi,” clearing an empty search, browser Back and Forward, and the older Paris link worked. The gallery requests thumbnails, fonts and its own interface before loading a world. [Browser results](public-gallery.json).
- I compared the five public WebGL openings at their museum crop dimensions with the previously reviewed renders. Every mean absolute RGB channel difference was under 1.6 on a 0–255 scale. This measures delivery of the approved render. The original-versus-render pictures in each work’s review show its resemblance to the artwork. [Live render readings](public-render.json).
- All twelve public comparison images and walk or touch films for the new works matched their reviewed file checksums. Chrome decoded and played all eight videos. [Media checks](public-media.json).
- The upstream checker and the additional lighting check passed for all five manifests. Each new scene has a reviewed lighting observation tied to a fixed view and a second view after walking. The pinned upstream suite passed 26 tests and the project suite passed 81. [Checker and capture instructions](../../tools/README.md).

## Remaining difference and cost

The largest remaining difference is visible at arm’s length in Vermeer’s room. The woman’s forearm and white shoulder cloth resolve into facets where the canvas moves softly from light into shade. [View from the basin](../vermeer/capture/route-1-basin.jpg).

Claude Code reported an estimated $70.32 for the redesign and four new worlds. This is the metered estimate from 15 completed sessions. Billed charges and costs for image generation and Codex were unavailable. The selected 12 direction studies came from 14 generated outputs. [Usage record](authoring-cost.json).

# Giverny component inventory

The front column records Monet's canvas. The left, right and rear columns record the generated studies in `concepts/` and what the build does with them. Countable things are counted; grass, leaves and pads are given as groups and build budgets, not as counts of painted strokes. Positions are metres in the plan of [overhead.txt](overhead.txt) / [overhead.png](overhead.png).

| Component (node or batch) | Unique in the plan | Front | Left | Right | Rear | Construction and placement |
| --- | ---: | --- | --- | --- | --- | --- |
| Footbridge `bridge` | 1 | Whole span across the upper third; 4 near posts and 4 far posts in frame | Study shows a tip; build: out of view | Study shows a tip; build: out of view | 0 | One mesh: 2 arched stringers, 54 boards with gaps, 14 posts (7 a side), top and middle rail a side, 2 joists. Each member carries its own strip of the canvas, rectified along the arc. Cool underside. |
| Pond `water` | 1 sheet | Lower two thirds | Study: broad water at right; build: edge only | Study: broad water at left; build: edge only | 0 | Flat sheet at y -0.30 with the canvas laid on it by the painter's homography; outside the painted wedge it repeats as a mirrored fan about the painter. Banks rise through it. |
| Lily pads `lily-pads` | 1 group, about 720 | Bands at near, middle and far water | few | few | 0 | Raised pads placed where the laid canvas is pale celadon or lilac, coloured from it. The first is the measured near pad. |
| Lily blossoms `lily-blossoms` | 1 group, about 20-40 | Pink, cream and yellow, mostly middle and near | 0-3 | 0-3 | 0 | Two rings of cupped petals and a yellow heart, placed on the brightest pink-white strokes. |
| Reeds, grass, iris `clumps:*` | 3 batches, about 1,040 tufts (205 reed, 407 grass, 428 iris) | Left green reed mass, right russet mass, far bank band under the bridge | Border both sides of the path | Border both sides of the path | Border both sides of the inland path | Curved tapering blades, dark foot to light tip. In frame each tuft takes the canvas colour behind it. None in the painter's wedge. |
| Measured iris | 1 | Ochre crown under the right of the bridge | 0 | 0 | 0 | One iris clump at (3.47, -13.3) scaled so its crown bloom is the anchor. |
| Iris and shrub blooms `blooms` | 1 batch, about 670 | few yellow at right | yellow and violet in the border | yellow and violet | pink, white, yellow | Small painted dabs on iris crowns, shrubs and the arches. |
| Flowering shrubs | 14 | 0 (kept out of frame) | 2 | 1-2 | 3-4 | Leaf masses with pink and white blooms off the paths. |
| Trees `trunks` | 9 (5 willows, 4 broadleaf) | 0 trunks; willow curtain at the top edge | 0-1 | 1 close trunk, 2 beyond | 2 | Tapered leaning trunks with 5-6 limbs each, lilac and moss bark. |
| Willow strands `willow-strands-*` | 2 batches, about 340 | Curtain of about 46 behind the bridge | some | some | left of the inland path | Hanging cut-out cards, two-sided; none in the painter's face or across the sky openings. |
| Canopy `canopy-cards-*` | 4 batches, about 3,200 cards | above the frame | above | above | above | Leaf clusters at 5.6-12 m around each crown and filling between; two deliberate sky openings. |
| Hedges `hedges` | 5 runs | Far run fills the view behind the bridge | West run | East run | 2 runs either side of the gate | Bumpy two-sided walls 3.9-4.7 m. The far run carries the canvas with the bridge painted out, registered to the start view and mirrored beyond the frame. |
| Paths (ground) | 1 ring, 2 bridgehead spurs, 1 inland path | 0 (hidden by the far bank) | Near bank path west | Near bank path east | Inland path to the gate | Ochre earth with light dapples and violet shade in the ground mesh; brush texture over it. |
| Rose arches | 2 | 0 | 1 over the west bank path (beyond the quarter-turn frame, met on route 2) | 0 | 1 with the wicket gate | Two green hoops each, leaf masses and rose dabs. |
| Wicket gate | 1 | 0 | 0 | 0 | 1 | 13 pickets and 2 rails at z 9.0; closes the inland path honestly. |
| Bench | 1 | 0 | 0 | 0 | at the right edge on a wide window | Green slat bench at (3.05, 1.85) facing the water, with collision. |
| Boat | 1 | 0 (outside the frame) | 0 | 0 | 0 | Green rowing boat moored in the west bay at (-4.15, -3.75); seen from the west bank and the deck. |
| Far trees and sky | 1 ring, 1 dome | 0 | above the hedge | above the hedge | above the lawn | Ring of foliage at 27 m, 15 m high; pale warm dome seen through the canopy openings. |

At the painter’s position, the browser drew 294,625 triangles in 28 calls. The full garden has 29 meshes, including 18 instanced groups, 294,705 triangles, 13 materials and seven scene textures. Layered leaf clusters and petals give the roses their broken silhouette along the paths. [Geometry reading](../../evidence/giverny/geometry.json) · [View from the bridgehead](../../evidence/giverny/capture/route-1-east-bank.jpg).

## Study conflicts settled in the plan

The two side studies each place a bridge tip and a broad pond beside the painter. The canvas fixes one bridge straight ahead at 10 m, so the build keeps one bridge and a compact pond, and the quarter-turn views run along the near bank path. The reasons and the remaining decisions are listed in [overhead.txt](overhead.txt).

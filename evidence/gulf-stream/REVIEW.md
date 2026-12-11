# The Gulf Stream

Follow a lashed spar and boarding planks out to Homer’s disabled boat. One walk takes you over the gunwale and onto the deck. The other stops alongside the stern, level with the man in the boat. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=gulf-stream) · [Original and render](https://simoicy99.github.io/worldpaintings/review/gulf-stream/compare-front.jpg).

**Source:** Winslow Homer, 1899; reworked by 1906. The Metropolitan Museum of Art, 06.1234. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/11122).

## Two recorded walks

- Walk 1 (0.30–14.19 s of the walk video). The boarding route brings the gunwale below eye level. Looking aft reveals the visible interior, timber edges, cane, and the seated figure from out on the deck. The endpoint was 11.25 m from the start, 0.13 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/gulf-stream/walks.mp4#t=0.30,14.19) · [Endpoint](capture/route-1.jpg).
- Walk 2 (14.19–21.62 s of the walk video). From alongside the hull, the man’s near shoulder, jaw and short hair appear in profile against the green water. The rail crosses in front of his torso and a shark fin breaks the surface farther out to the left. The endpoint was 8.74 m from the start, 0.13 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/gulf-stream/walks.mp4#t=14.19,21.62) · [Endpoint](capture/route-2.jpg).

Both walks come from one continuous recording that starts at 2.08 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/gulf-stream/walks.mp4).

## Phone and lighting

The portrait opening fits the small hull under the sky. Walking and turning brings the rope and boarding planks into the foreground. Original, comparison and reset all complete. The recorded touches changed the view (mean grey difference from the initial shot: joystick 15.15, drag 22.86, together 16.25, reset 0.10), and 124 of 128 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/gulf-stream/mobile.mp4).

Pale foam and a sunlit strip on the gunnel stand out against the dark teal water. From the boarding planks the timber on the near side is bright while the man’s torso and inside of the hold remain shaded. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/gulf-stream/anchors.json).

| Landmark | Error |
| --- | ---: |
| head | 0.00001 |
| hatch | 0.00004 |
| bow | 0.00005 |
| fin | 0.00002 |
| spout | 0.00003 |

Largest error: 0.00005.

## Largest remaining difference

The man’s profile is continuous, but the cheek, shoulders and arms have smoother, simpler surfaces than Homer’s painted anatomy. The direction studies and modelled waves also leave the distant sea more regular when you turn away from the boat.

[Direction studies, exact crop and overhead plan](../../references/gulf-stream) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/11122).

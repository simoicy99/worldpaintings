# The Bridge at Villeneuve-la-Garenne

Sisley’s stone pier fills the left edge while the suspended span recedes behind it. The river walk takes you under the ironwork, and the staircase reaches the deck on the same bridge. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=villeneuve-bridge) · [Original and render](https://simoicy99.github.io/worldpaintings/review/villeneuve-bridge/compare-front.jpg).

**Source:** Alfred Sisley, 1872. The Metropolitan Museum of Art, 64.287. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/437680).

## Two recorded walks

- Walk 1 (0.30–10.27 s of the walk video). The strand led between the abutment and the boat. From the landing I could see under the span, with the iron deck above and the painted stone pier standing separately against the water. The endpoint was 16.82 m from the start, 0.12 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/villeneuve-bridge/walks.mp4#t=0.30,10.27) · [Endpoint](capture/route-1-strand.jpg).
- Walk 2 (10.27–26.45 s of the walk video). I took the step flight up the bank and turned onto the bridge. Its rail, main portal, hangers and diagonal cable now led toward the opposite village, high above the first walk. The endpoint was 22.86 m from the start, 0.12 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/villeneuve-bridge/walks.mp4#t=10.27,26.45) · [Endpoint](capture/route-2-bridge-head.jpg).

Both walks come from one continuous recording that starts at 1.98 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/villeneuve-bridge/walks.mp4).

## Phone and lighting

In portrait the bridge spans from the left across the bank. Walking brings the pier forward, dragging opens the river beside it, and both touches together move along the strand. Compare and Original open, and reset returns to the full bridge. The recorded touches changed the view (mean grey difference from the initial shot: joystick 12.35, drag 24.15, together 16.75, reset 0.12), and 143 of 145 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/villeneuve-bridge/mobile.mp4).

Sunlit cream walls and cloud reflections lift the opening river. At the pier the top of the embankment stays bright while the near face and underside of the deck stay in shadow. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1-strand.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/villeneuve-bridge/anchors.json).

| Landmark | Error |
| --- | ---: |
| chimney | 0.00005 |
| boat | 0.00003 |
| pylon | 0.00003 |
| front-pier | 0.00003 |
| span | 0.00003 |

Largest error: 0.00005.

## Largest remaining difference

The inferred stonework on the near bank is built from larger, straighter blocks than Sisley’s marks. From the deck the rounder tree crowns are also less varied than the growth along the original shore.

[Direction studies, exact crop and overhead plan](../../references/villeneuve-bridge) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/437680).

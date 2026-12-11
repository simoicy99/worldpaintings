# Heart of the Andes

Church’s snowy Andean peak rises well behind the sunlit valley. One walk approaches the wayside cross on the left. The second climbs to a lookout over the white waterfall and pool. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=andes) · [Original and render](https://simoicy99.github.io/worldpaintings/review/andes/compare-front.jpg).

**Source:** Frederic Edwin Church, 1859. The Metropolitan Museum of Art, 09.95. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/10481).

## Two recorded walks

- Walk 1 (0.30–11.82 s of the walk video). Walking forward separates the little cross from the foliage and rocks beyond it. Looking down beside it brings the pool and individual stones into the same view. The endpoint was 19.90 m from the start, 0.15 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/andes/walks.mp4#t=0.30,11.82) · [Endpoint](capture/route-1.jpg).
- Walk 2 (11.82–21.00 s of the walk video). The stairs and hillside trail lead to a different angle on the cascade. Its white upper lip, plunge and pool separate between the right-hand trees and the foreground bank. The endpoint was 10.19 m from the start, 0.12 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/andes/walks.mp4#t=11.82,21.00) · [Endpoint](capture/route-2.jpg).

Both walks come from one continuous recording that starts at 1.69 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/andes/walks.mp4).

## Phone and lighting

The waterfall and snowy ridge remain legible in the portrait viewer. A touch drag exposes the stand of trees beside the painter. Walking and turning together changes the valley angle; Original, Compare and Reset work. The recorded touches changed the view (mean grey difference from the initial shot: joystick 10.60, drag 36.93, together 12.91, reset 0.10), and 104 of 106 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/andes/mobile.mp4).

Sun catches the waterfall, wayside cross and the exposed slopes on the far side of the valley. At the cross, the nearest dark boulder is shaded against bright foliage behind it. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/andes/anchors.json).

| Landmark | Error |
| --- | ---: |
| snow | 0.00005 |
| high-ridge | 0.00006 |
| cross | 0.00006 |
| falls | 0.00003 |
| right-trunk | 0.00003 |

Largest error: 0.00006.

## Largest remaining difference

From the paths, the nearby modelled tree crowns are much rounder than Church’s broken foliage. Sections that use the painter’s vegetation show their thin edges when passed at an angle.

[Direction studies, exact crop and overhead plan](../../references/andes) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/10481).

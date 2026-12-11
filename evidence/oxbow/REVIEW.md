# The Oxbow

From Mount Holyoke the river turns through golden fields beyond Cole’s storm-damaged tree. One path reaches the torn trunk, the other climbs the steps above the painter. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=oxbow) · [Original and render](https://simoicy99.github.io/worldpaintings/review/oxbow/compare-front.jpg).

**Source:** Thomas Cole, 1836. The Metropolitan Museum of Art, 08.228. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/10497).

## Two recorded walks

- Walk 1 (0.30–11.73 s of the walk video). Near the blasted trunk, looking up shows the hooked crown, splintered branch ends and broken limbs against the storm cloud. The endpoint was 10.32 m from the start, 0.14 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/oxbow/walks.mp4#t=0.30,11.73) · [Endpoint](capture/route-1.jpg).
- Walk 2 (11.73–24.96 s of the walk video). I followed the stone steps to the higher clearing. The nearest treads, ferns and branches frame the full river bend when looking back. The endpoint was 13.22 m from the start, 0.14 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/oxbow/walks.mp4#t=11.73,24.96) · [Endpoint](capture/route-2.jpg).

Both walks come from one continuous recording that starts at 3.96 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/oxbow/walks.mp4).

## Phone and lighting

The storm and river remain legible in the tall crop. Walking moves the blasted tree across the view and dragging exposes the fields and cliff edge. Compare and Original both open, and Reset restores the valley. The recorded touches changed the view (mean grey difference from the initial shot: joystick 6.01, drag 28.28, together 6.85, reset 0.09), and 68 of 70 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/oxbow/mobile.mp4).

The storm side is markedly darker than the sun over the fields. At the first endpoint narrow lit projections along the broken branches stand against the cool grey cloud. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/oxbow/anchors.json).

| Landmark | Error |
| --- | ---: |
| distant-crest | 0.00006 |
| oxbow-tip | 0.00004 |
| broken-limb | 0.00005 |
| storm-tree | 0.00005 |
| artist | 0.00004 |

Largest error: 0.00006.

## Largest remaining difference

The distant field pattern is more geometric beyond Cole’s original view. A soft ochre strip is visible at the edge of the painted valley when looking from the top of the steps.

[Direction studies, exact crop and overhead plan](../../references/oxbow) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/10497).

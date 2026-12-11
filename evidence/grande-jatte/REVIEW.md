# A Sunday on La Grande Jatte

Seurat’s islanders stand in strips of sun and cool shade beside the Seine. From the jetty the best-known figures resolve into several groups at different distances along the bank. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=grande-jatte) · [Original and render](https://simoicy99.github.io/worldpaintings/review/grande-jatte/compare-front.jpg).

**Source:** Georges Seurat, 1884–86, border added 1888–89. The Art Institute of Chicago, 1926.224. Public domain. Open Access. [Museum record](https://www.artic.edu/artworks/27992).

## Two recorded walks

- Walk 1 (0.30–11.09 s of the walk video). At the central tree a branching trunk cuts across the little figures and the river. The opposite bank stays below their heads, with open sky visible through the crown. The endpoint was 8.77 m from the start, 0.04 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/grande-jatte/walks.mp4#t=0.30,11.09) · [Endpoint](capture/route-1-central-tree.jpg).
- Walk 2 (11.09–20.45 s of the walk video). From the planks I could see along the water to the seated groups and the standing couple. The foreground trunk moved clear of the woman and her parasol. The endpoint was 5.92 m from the start, 0.15 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/grande-jatte/walks.mp4#t=11.09,20.45) · [Endpoint](capture/route-2-jetty.jpg).

Both walks come from one continuous recording that starts at 4.67 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/grande-jatte/walks.mp4).

## Phone and lighting

The pad approached the dark parasol and the nearest figures. A drag exposed a wider strip of open grass, and pad plus drag moved along it with the scattered groups in sight. The comparison and Reset returned to the riverbank. The recorded touches changed the view (mean grey difference from the initial shot: joystick 23.40, drag 27.05, together 23.02, reset 0.12), and 75 of 77 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/grande-jatte/mobile.mp4).

The bright grass and cool blue-green band of shade at the opening persist at the central tree. The lit grass near the water and shaded face of the trunk remain distinguishable. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1-central-tree.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/grande-jatte/anchors.json).

| Landmark | Error |
| --- | ---: |
| parasol | 0.00001 |
| hat | 0.00001 |
| brim | 0.00006 |
| small-child | 0.00005 |
| trunk | 0.00003 |

Largest error: 0.00006.

## Largest remaining difference

The jetty and shaded lawn have broader, smoother surfaces than Seurat’s individually placed dots. The near group and parasols carry much finer marks at the painter’s viewpoint.

[Direction studies, exact crop and overhead plan](../../references/grande-jatte) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.artic.edu/artworks/27992).

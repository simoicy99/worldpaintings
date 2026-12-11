# Circus Sideshow (Parade de cirque)

The band occupies a raised gaslit booth. One route follows the front of the crowd to the ticket seller, and the second looks across the fair from the height of the stage. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=circus-sideshow) · [Original and render](https://simoicy99.github.io/worldpaintings/review/circus-sideshow/compare-front.jpg).

**Source:** Georges Seurat, 1887–88. The Metropolitan Museum of Art, 61.101.17. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/437654).

## Two recorded walks

- Walk 1 (0.30–16.38 s of the walk video). I reached the lit ticket window between the green door and the red curtain. Light catches the seller’s brow and hands and the rolled tickets on the counter. The endpoint was 5.08 m from the start, 0.09 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/circus-sideshow/walks.mp4#t=0.30,16.38) · [Endpoint](capture/route-1-ticket-window.jpg).
- Walk 2 (16.38–27.06 s of the walk video). From the timber stage I looked back into the aisle between the hats. The path bends around the spectators towards the iron railing and bench. The endpoint was 8.18 m from the start, 0.03 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/circus-sideshow/walks.mp4#t=16.38,27.06) · [Endpoint](capture/route-2-over-the-crowd.jpg).

Both walks come from one continuous recording that starts at 7.37 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/circus-sideshow/walks.mp4).

## Phone and lighting

The upright touch view includes the strip of lights and the ranks of musicians. A drag opens the lit wing, and walking while turning comes back along the rail. The comparison and original both opened. The recorded touches changed the view (mean grey difference from the initial shot: joystick 21.81, drag 34.23, together 26.57, reset 0.16), and 888 of 924 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/circus-sideshow/mobile.mp4).

The lamps make a warm horizontal line against the cooler blue audience at the opening. The light at the ticket window warms the seller and counter while the recess stays much darker. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1-ticket-window.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/circus-sideshow/anchors.json).

| Landmark | Error |
| --- | ---: |
| lamp | 0.00001 |
| rail | 0.00005 |
| cone | 0.00002 |
| slide | 0.00006 |
| hat | 0.00003 |

Largest error: 0.00006.

## Largest remaining difference

The booth and lights keep their colour from the painting. Up close, the seller’s smooth oval face and the audience’s coat silhouettes are simpler than Seurat’s broken marks.

[Direction studies, exact crop and overhead plan](../../references/circus-sideshow) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/437654).

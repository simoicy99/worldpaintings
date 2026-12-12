# The Gulf Stream

The sailor has a continuous body inside the hull. Walking around the bow separates the hull, the sailor and the swash at the gunwale. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=gulf-stream) · [Original and render](https://simoicy99.github.io/worldpaintings/review/gulf-stream/compare-front.jpg).

**Source:** Winslow Homer, 1899; reworked by 1906. The Metropolitan Museum of Art, 06.1234. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/11122).

## Two recorded walks

- Walk 1 (0.30–10.57 s of the walk video). The swell path takes the visitor alongside the open hull. Boards and ribs converge toward the seated man, with the foam moving below the gunwale as the camera advances. The endpoint was 11.22 m from the start, 0.08 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/gulf-stream/walks.mp4#t=0.30,10.57) · [Endpoint](capture/route-1.jpg).
- Walk 2 (10.57–17.30 s of the walk video). From the starboard side his head and shoulders read in profile against moving bands of water. The arm stays connected to the torso when the visitor steps sideways. The endpoint was 8.73 m from the start, 0.15 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/gulf-stream/walks.mp4#t=10.57,17.30) · [Endpoint](capture/route-2.jpg).

Both walks come from one continuous recording that starts at 1.10 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/gulf-stream/walks.mp4).

## Phone and lighting

In the upright phone view the controls stay clear of the center of the painting. The recorded joystick gesture moves the camera and the drag turns the view. The recorded touches changed the view (mean grey difference from the initial shot: joystick 10.35, drag 17.54, together 14.27, reset 0.12), and 100 of 102 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/gulf-stream/mobile.mp4).

The breaking crest and gunwale catch the light at the opening. Close to the boat the face and top of the shoulder brighten above the darker side of the hull. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1.jpg).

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

Homer’s broken wave crests are still more irregular than the repeated bands of white foam along the modeled hull. The sailor’s face is an interpretation at this distance from the painted viewpoint.

[Direction studies, exact crop and overhead plan](../../references/gulf-stream) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/11122).

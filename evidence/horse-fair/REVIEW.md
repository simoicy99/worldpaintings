# The Horse Fair

The two walks give very different views of Bonheur’s horse sale. You can pass between the chestnut and the white Percheron, then take the timber steps to watch the procession from the rail. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=horse-fair) · [Original and render](https://simoicy99.github.io/worldpaintings/review/horse-fair/compare-front.jpg).

**Source:** Rosa Bonheur, 1852–55. The Metropolitan Museum of Art, 87.25. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/435702).

## Two recorded walks

- Walk 1 (0.30–6.86 s of the walk video). Walking between the animals brings the white horse’s nostril and mane into a close view. The taller dark horse behind it remains visible just over the shoulder. The endpoint was 7.78 m from the start, 0.13 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/horse-fair/walks.mp4#t=0.30,6.86) · [Endpoint](capture/route-1.jpg).
- Walk 2 (6.86–18.59 s of the walk video). From the top of the wooden spectator steps I could look back over the front rail at the spread of riders and horses, with the heads below the tree line. The endpoint was 8.70 m from the start, 0.09 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/horse-fair/walks.mp4#t=6.86,18.59) · [Endpoint](capture/route-2.jpg).

Both walks come from one continuous recording that starts at 1.16 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/horse-fair/walks.mp4).

## Phone and lighting

The portrait opening fits the horizontal procession across the road. Dragging right brings in the verge and rails, and moving while turning brings the white horses closer. The comparison, original and reset all opened in the touch run. The recorded touches changed the view (mean grey difference from the initial shot: joystick 10.26, drag 32.10, together 18.70, reset 0.11), and 68 of 70 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/horse-fair/mobile.mp4).

The pale horses catch diffuse light against the dark trees at the opening. Up close the grey under the jaw and the warmer edge of the nostril separate the projecting head from the mane. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/horse-fair/anchors.json).

| Landmark | Error |
| --- | ---: |
| rearing | 0.00004 |
| white-head | 0.00004 |
| lead-horse | 0.00008 |
| dome | 0.00003 |
| handler | 0.00004 |

Largest error: 0.00008.

## Largest remaining difference

The dusty surface changes abruptly from painted ruts near the animals to smoother earth outside the group. From the spectator bank the nearest horses’ shoulders and a rider’s dark coat also have broader, simpler silhouettes than Bonheur’s brushwork.

[Direction studies, exact crop and overhead plan](../../references/horse-fair) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/435702).

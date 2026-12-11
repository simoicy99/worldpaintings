# The Boulevard Montmartre on a Winter Morning

Pissarro’s boulevard opens from a fourth-floor hotel. One walk follows the iron balcony to its corner. The other goes through the hotel and returns to the street through a different window. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=winter-boulevard) · [Original and render](https://simoicy99.github.io/worldpaintings/review/winter-boulevard/compare-front.jpg).

**Source:** Camille Pissarro, 1897. The Metropolitan Museum of Art, 60.174. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/437310).

## Two recorded walks

- Walk 1 (0.30–11.91 s of the walk video). I walked around the corner overlooking the café. A bright street lamp and the nearest bare branches moved in front of the horse traffic and separate stone façades below. The endpoint was 9.45 m from the start, 0.12 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/winter-boulevard/walks.mp4#t=0.30,11.91) · [Endpoint](capture/route-1.jpg).
- Walk 2 (11.91–22.49 s of the walk video). I walked back through the salon to the other opening. The window jambs and the shorter iron rail frame the passing carriages and pedestrians from a second position. The endpoint was 4.17 m from the start, 0.09 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/winter-boulevard/walks.mp4#t=11.91,22.49) · [Endpoint](capture/route-2.jpg).

Both walks come from one continuous recording that starts at 1.91 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/winter-boulevard/walks.mp4).

## Phone and lighting

The full street fits between the controls at reset. Walking brought the balcony rail up the screen, a drag revealed the tall modelled flank of a building, and walking while turning carried the foreground lamp past the view. Compare, original and Reset all opened cleanly. The recorded touches changed the view (mean grey difference from the initial shot: joystick 14.04, drag 34.30, together 18.03, reset 0.07), and 152 of 160 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/winter-boulevard/mobile.mp4).

Cool winter haze keeps the roofs and roadway close in tone. The white lamp, dark branches and shaded side of the corner façade still read distinctly from the balcony, while the fire casts a warmer pool inside. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/winter-boulevard/anchors.json).

| Landmark | Error |
| --- | ---: |
| road-axis | 0.00003 |
| roof | 0.00002 |
| coach | 0.00005 |
| tree | 0.00004 |
| awning | 0.00005 |

Largest error: 0.00005.

## Largest remaining difference

The newly visible flank of the right-hand building has more even windows and flatter light than Pissarro’s broken façade. Several nearby carriages also look heavier when seen from the second window.

[Direction studies, exact crop and overhead plan](../../references/winter-boulevard) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/437310).

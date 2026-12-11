# Still Life with a Skull and a Writing Quill

Enter Claesz’s still life at tabletop scale. Look down into the overturned glass, then travel round the books until the open eye socket gives way to the rounded back of the skull. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=vanitas) · [Original and render](https://simoicy99.github.io/worldpaintings/review/vanitas/compare-front.jpg).

**Source:** Pieter Claesz, 1628. The Metropolitan Museum of Art, 49.107. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/435904).

## Two recorded walks

- Walk 1 (0.30–5.92 s of the walk video). Looking down through the bowl reveals the book’s fore-edge and boards through the wall of the glass. The narrow rim sits in front of the edge of the table. The endpoint was 2.82 m from the start, 0.09 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/vanitas/walks.mp4#t=0.30,5.92) · [Endpoint](capture/route-1-into-the-roemer.jpg).
- Walk 2 (5.92–14.36 s of the walk video). Behind the skull the mottled brown vault and a jagged suture fill the frame. A pale highlight picks out the raised left ridge. The book and copper lamp are visible past the bone. The endpoint was 7.56 m from the start, 0.06 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/vanitas/walks.mp4#t=5.92,14.36) · [Endpoint](capture/route-2-behind-the-skull.jpg).

Both walks come from one continuous recording that starts at 5.83 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/vanitas/walks.mp4).

## Phone and lighting

The skull and overturned glass remain together in the phone opening. Moving exposes the side of the skull. The comparison, original and reset all retain the still life’s proportions. The recorded touches changed the view (mean grey difference from the initial shot: joystick 14.14, drag 11.61, together 16.04, reset 0.18), and 105 of 108 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/vanitas/mobile.mp4).

The high light skims the honey-coloured brow. The eye sockets, underside of the glass and pages are much darker. At the near end of the glass the bright rim still stands apart from the book behind it. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1-into-the-roemer.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/vanitas/anchors.json).

| Landmark | Error |
| --- | ---: |
| socket | 0.00003 |
| glass | 0.00004 |
| quill | 0.00006 |
| lamp | 0.00497 |
| book | 0.00004 |

Largest error: 0.00497.

## Largest remaining difference

Claesz’s fine tonal changes survive on the brow and sockets. The back of the skull is visibly pitted and mottled yet has a more rounded contour and less variation in its reflected light.

[Direction studies, exact crop and overhead plan](../../references/vanitas) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/435904).

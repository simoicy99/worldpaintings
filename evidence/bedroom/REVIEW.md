# The Bedroom

Van Gogh’s yellow bed, red cover and green shutters dominate the opening. The skewed plank floor leads between the bedpost and the washstand, then back toward the blue entrance door. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=bedroom) · [Original and render](https://simoicy99.github.io/worldpaintings/review/bedroom/compare-front.jpg).

**Source:** Vincent van Gogh, 1889. Art Institute of Chicago, 1926.417. Public domain. Museum open access. [Museum record](https://www.artic.edu/artworks/28560/the-bedroom).

## Two recorded walks

- Walk 1 (0.30–5.66 s of the walk video). I passed between the chair and the bed toward the washstand. The jug, basin, towel and opened shutters grew larger and separated as I approached. The two pillows bulge over a creased pale sheet behind the ochre footboard. The endpoint was 3.02 m from the start, 0.05 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4#t=0.30,5.66) · [Endpoint](capture/route-1-washstand.jpg).
- Walk 2 (5.66–11.12 s of the walk video). I passed the front bedpost and pillows, then turned toward the entry. The yellow chair, blue panel door and the long, clear strip of painted floor were visible together. The endpoint was 2.76 m from the start, 0.04 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4#t=5.66,11.12) · [Endpoint](capture/route-2-bedpost.jpg).

Both walks come from one continuous recording that starts at 0.64 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4).

## Phone and lighting

The forward pad gesture entered the open aisle. Drag turned toward the bed, then simultaneous pad and drag input moved back across the floor while turning. The source comparison and Reset both worked. The public Jump control was also tapped and verified to return to its original view. The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/bedroom/mobile.mp4).

The shutter shades the washstand. At the end of the first walk the rim catches the window light, while the blue inside of the jug and the shadow beneath the table stay cooler. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1-washstand.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/bedroom/anchors.json).

| Landmark | Error |
| --- | ---: |
| window | 0.00005 |
| landscape | 0.00006 |
| bedpost | 0.00005 |
| chair | 0.00002 |
| washstand | 0.00002 |

Largest error: 0.00006.

## Largest remaining difference

The turns in the floorboards are faithful to the palette. Van Gogh angles the furniture more freely than objects in the room can lean, and the folds are softer in the museum image.

[Direction studies, exact crop and overhead plan](../../references/bedroom) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.artic.edu/artworks/28560/the-bedroom).

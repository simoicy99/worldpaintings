# The Bedroom

Van Gogh’s yellow bed, red cover and green shutters dominate the opening. The skewed plank floor leads between the bedpost and the washstand, then back toward the blue entrance door. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=bedroom) · [Original and render](https://simoicy99.github.io/worldpaintings/review/bedroom/compare-front.jpg).

## Two recorded walks

- I passed between the chair and the bed toward the washstand. The jug, basin, towel and opened shutters grew larger and separated as I approached. The endpoint was 3.02 m from the painter. [Play this walk](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4#t=0.30,5.46) · [Endpoint](capture/route-1-washstand.jpg).
- I passed the front bedpost and pillows, then turned toward the entry. The yellow chair, blue panel door and the long, clear strip of painted floor were visible together. The endpoint was 2.76 m from the painter. [Play this walk](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4#t=5.46,10.75) · [Endpoint](capture/route-2-bedpost.jpg).

Both walks use one continuous recording. Each begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4).

## Phone and lighting

The forward pad gesture entered the open aisle. Drag turned toward the bed, then simultaneous pad and drag input moved back across the floor while turning. The source comparison and Reset both worked. The phone test used Chrome touch emulation at 390 × 844 CSS pixels. [Phone recording](https://simoicy99.github.io/worldpaintings/review/bedroom/mobile.mp4).

The warm bedding and painted footboard stand out against the cool wall in the opening view. As the player approaches the green shutters, a softer shadow stays beneath the washstand and the blue vessels retain their shaded sides. [Fixed view](capture/dir-front.jpg) · [After walking](capture/route-1-washstand.jpg).

## Camera alignment

Five landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer’s projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/bedroom/anchors.json).

| Landmark | Error |
| --- | ---: |
| window | 0.00005 |
| landscape | 0.00006 |
| bedpost | 0.00005 |
| chair | 0.00002 |
| washstand | 0.00002 |

## Largest remaining difference

The source lets adjacent pieces lean in different directions. In the reconstruction, the footboard, chairs and side rails must meet in one room, so their painted contours and fabric folds become more regular away from the opening.

[Direction studies, exact crop and overhead plan](../../references/bedroom) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.artic.edu/artworks/28560/the-bedroom).

# The Bedroom

Van Gogh’s yellow bed, red cover and green shutters dominate the opening. Approaching the washstand reveals a blue pitcher and separate basin on amber boards, and the skewed plank floor leads back toward the blue entrance door. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=bedroom) · [Original and render](https://simoicy99.github.io/worldpaintings/review/bedroom/compare-front.jpg).

**Source:** Vincent van Gogh, 1889. Art Institute of Chicago, 1926.417. Public domain. Museum open access. [Museum record](https://www.artic.edu/artworks/28560/the-bedroom).

## Two recorded walks

- Walk 1 (0.30–5.65 s of the walk video). I walked between the chair and the bed toward the washstand. The jug, basin, towel and opened shutters grew larger and separated as I approached. The endpoint was 3.02 m from the start, 0.05 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4#t=0.30,5.65) · [Endpoint](capture/route-1-washstand.jpg).
- Walk 2 (5.65–11.03 s of the walk video). I walked past the front bedpost and pillows, then turned toward the entry. The yellow chair, blue panel door and the long, clear strip of painted floor were visible together. The endpoint was 2.81 m from the start, 0.03 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4#t=5.65,11.03) · [Endpoint](capture/route-2-bedpost.jpg).

Both walks come from one continuous recording that starts at 0.68 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/bedroom/walks.mp4).

## Phone and lighting

On desktop Chrome with touch emulation, the forward pad gesture entered the open aisle. Drag turned toward the bed, then simultaneous pad and drag input moved back across the floor while turning. The source comparison and Reset both worked. The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/bedroom/mobile.mp4).

The warm bedding and painted footboard stand out against the cool wall in the opening view. Darker shading under both raised pillows adds depth. As the player approaches, the green shutters bring in cool light, a gleam sits on the blue vessels and shadows fall across the table. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1-washstand.jpg).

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

The source lets Van Gogh’s irregular, strongly outlined furniture and brush marks lean in different directions. The largest remaining mismatch is the chair by the window. In the reconstruction it is straighter, with more regular rungs and a squarer seat than the sharply skewed, outlined chair in the original. The hanging clothes behind the cushions are simpler than the museum brushwork, and the rear wall is inferred.

[Direction studies, exact crop and overhead plan](../../references/bedroom) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.artic.edu/artworks/28560/the-bedroom).

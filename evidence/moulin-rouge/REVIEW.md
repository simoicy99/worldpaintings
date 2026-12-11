# At the Moulin Rouge

Look over the sloping rail towards Lautrec’s friends and the green-lit face at the right edge. Circle round the end of the rail and you can see the bar from behind their table. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=moulin-rouge) · [Original and render](https://simoicy99.github.io/worldpaintings/review/moulin-rouge/compare-front.jpg).

**Source:** Henri de Toulouse-Lautrec, 1892–95. The Art Institute of Chicago, 1928.610. Public domain. Open Access. [Museum record](https://www.artic.edu/artworks/61128).

## Two recorded walks

- Walk 1 (0.30–21.87 s of the walk video). Peering over the wooden rail brings the streaked white tablecloth and glass into view between the seated guests’ elbows. The rail crosses the lower frame and keeps its distance from the table. The endpoint was 1.48 m from the start, 0.18 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/moulin-rouge/walks.mp4#t=0.30,21.87) · [Endpoint](capture/route-1.jpg).
- Walk 2 (21.87–55.04 s of the walk video). Past the end of the balustrade, looking back shows the backs of the seated guests and their different hats. The bar and bottle shelves have come into view beyond them. The endpoint was 4.99 m from the start, 0.02 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/moulin-rouge/walks.mp4#t=21.87,55.04) · [Endpoint](capture/route-2.jpg).

Both walks come from one continuous recording that starts at 4.91 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/moulin-rouge/walks.mp4).

## Phone and lighting

The rail, green face and group all fit the portrait view. Moving and turning opens a view across the floor, and original, comparison and reset work. The recorded touches changed the view (mean grey difference from the initial shot: joystick 25.59, drag 18.63, together 25.63, reset 0.18), and 225 of 230 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/moulin-rouge/mobile.mp4).

A green overhead glow separates the pale face from the surrounding dark hats at the start. From the rail, the cloth and highlights on glass stand out against the darker coats. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/moulin-rouge/anchors.json).

| Landmark | Error |
| --- | ---: |
| green-face | 0.00004 |
| red-hair | 0.00005 |
| hat | 0.00002 |
| dancer | 0.00003 |
| table | 0.00003 |

Largest error: 0.00005.

## Largest remaining difference

The rear of the group has distinct hats, coats and chair backs, but the shoulders and heads are smoother and rounder than Lautrec’s wiry silhouettes.

[Direction studies, exact crop and overhead plan](../../references/moulin-rouge) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.artic.edu/artworks/61128).

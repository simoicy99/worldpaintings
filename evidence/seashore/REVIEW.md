# By the Seashore

Renoir’s sitter works with a needle in a deep blue dress beside the sea. One walk looks back across her hands. The other circles the wicker chair to see her in profile against the tree-lined terrace. [Enter the world](https://simoicy99.github.io/worldpaintings/?world=seashore) · [Original and render](https://simoicy99.github.io/worldpaintings/review/seashore/compare-front.jpg).

**Source:** Auguste Renoir, 1883. The Metropolitan Museum of Art, 29.100.125. Public domain. Open Access. [Museum record](https://www.metmuseum.org/art/collection/search/437430).

## Two recorded walks

- Walk 1 (0.30–5.67 s of the walk video). The first route brings the sitter’s hands and needle closer. Looking from the knee shows the bonnet and collar from the front, between the separate arms of the wicker chair. The endpoint was 1.85 m from the start, 0.11 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/seashore/walks.mp4#t=0.30,5.67) · [Endpoint](capture/route-1-portrait-at-the-knee.jpg).
- Walk 2 (5.67–13.11 s of the walk video). I walked around the chair to the seaward terrace and turned back. The hat, dress, arched chair legs and arm now form a seated profile, with the tree-lined avenue beyond. The endpoint was 5.24 m from the start, 0.16 m from the centre of its target region. [Play this walk](https://simoicy99.github.io/worldpaintings/review/seashore/walks.mp4#t=5.67,13.11) · [Endpoint](capture/route-2-round-the-chair-to-the-terrace-edge.jpg).

Both walks come from one continuous recording that starts at 3.66 s; the times above already subtract that start. Each walk begins at reset and uses the public keyboard and look controls. [Watch both walks](https://simoicy99.github.io/worldpaintings/review/seashore/walks.mp4).

## Phone and lighting

The chair, face and sea fit in the tall phone view. Walking brings the flowers forward; dragging turns toward the avenue. Moving and looking together passes a physical tree trunk. Compare, Original and Reset all work. The recorded touches changed the view (mean grey difference from the initial shot: joystick 19.20, drag 26.75, together 22.24, reset 0.10), and 64 of 66 frames in the together window held two touch contacts (pointer ids [4, 5], touch). The phone test used Chrome touch emulation at 390 × 844 CSS pixels (emulated, not a real device). [Phone recording](https://simoicy99.github.io/worldpaintings/review/seashore/mobile.mp4).

Daylight from the terrace lights the sitter’s face, white collar and hands while her jacket stays dark. At the first endpoint the bright edging on the bonnet and chair remains distinct from the shade under her chin. [Fixed view (front)](capture/dir-front.jpg) · [After walking (walk 1)](capture/route-1-portrait-at-the-knee.jpg).

## Camera alignment

5 landmarks were measured before modelling. Error is the Euclidean distance between the source point and the renderer's projection in normalized image coordinates. [Marked comparison](anchor-check.jpg) · [Measured source points](../../references/seashore/anchors.json).

| Landmark | Error |
| --- | ---: |
| hat | 0.00001 |
| eye | 0.00004 |
| hand | 0.00000 |
| chair-rail | 0.00003 |
| sail | 0.00002 |

Largest error: 0.00004.

## Largest remaining difference

The head looks convincing from the painter’s angle. From the side the face and bonnet show sharper seams, and the white collar and lap turn into broader, flatter patches than Renoir’s strokes.

[Direction studies, exact crop and overhead plan](../../references/seashore) · [Capture data](capture/capture.json) · [Signed-off observations](manifest.json) · [Museum record](https://www.metmuseum.org/art/collection/search/437430).

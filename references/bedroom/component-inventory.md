# The Bedroom component inventory

The front column records Van Gogh's canvas. The left, right and rear columns are seen from the easel position after a quarter or half turn; items marked *imagined* come from the three generated studies in `concepts/`. Counts are de-duplicated: an object seen in two directions is one object. Names in the first column are the scene groups in `src/scenes/bedroom/build.ts`.

| Component (scene group) | Unique in the room | Front | Left | Right | Rear | Construction and placement |
| --- | ---: | --- | --- | --- | --- | --- |
| Bed (`bed`) | 1 | Footboard, headboard, left rail, red cover, sheet, 2 pillows | 0 | 0 at the easel; footboard from one step forward | 0 | 4 posts, arched foot and head boards with thickness, 2 side rails, one swelling bedding surface, 2 pillows. Foot 0.96 m, head 1.14 m, 2.7 m long, posts 1.1 m. The footboard carries its own painted panel. |
| Chairs (`near-chair`, `far-chair`) | 2 | 2 | 0 | 0 | 0 | Each: 4 legs, 2 back posts, 3 ladder slats, 7 stretchers, domed rush seat with underside and edges. Feet on their painted floor contacts. |
| Washstand (`washstand`) | 1 table, 7 toilet things | Table, tall jug, basin, pitcher, glass, 2 bottles, brush box | 0 | 0 | 0 | 4 legs, 4 aprons (drawer front on the painted face), tipped slab top. Jug, basin, pitcher, glass and bottles are turned solids; the box is a block. |
| Window (`window`) | 1 opening, 2 leaves | 2 green leaves, casing, sill | 0 | 0 | 0 | Real opening in the back wall with reveal, 8 outer shutter slats and a sunlit closed-shutter panel behind; two glazed leaves swung 0.25 m into the room with edge members. |
| Mirror, towel, coat pegs (`mirror-towel-pegs`) | 1 mirror, 1 towel, 1 rail with 4 pegs, smock, jacket, straw hat | All | 0 | 0 | 0 | Framed mirror on a cord and nail; towel, smock, jacket and hat are bellied cloth forms standing 5 to 9 cm off the wall. |
| Pictures (`landscape`, `pictures`) | 5 | Landscape, 2 portraits, 2 prints | 0 | 0 | 0 | Landscape and the left portrait on the back wall, the other portrait and both prints on the right wall over the bed. Framed panels proud of the wall. |
| Doors (`doors`) | 3 | Left door (edge-on sliver), right door (far half) | 0 at the easel; left door from the aisle | Right door at the left edge of a quarter turn | Entrance door *imagined* | Blue panel doors with jambs, lintel and knob. Left 1.0 m, right 0.9 m, entrance 0.85 m wide. |
| Near-wall pieces (`near-wall-prints-towel`) | 2 prints, 1 short towel, 1 rail with hat and jacket | 0 | Short towel on a nail, hat and jacket on 2 pegs *imagined* | 2 small framed prints *imagined* | 0 | Fill the two side walls beside the easel, which the canvas does not show. |
| Entrance pieces (`entrance-stool-pegs`) | 1 stool, 1 rail with 3 pegs, 1 smock | 0 | 0 | 0 | Stool, peg rail, smock *imagined* | Rush-seat stool 0.47 m high in the right-hand corner as you face the entrance; rail at 1.5 m. |
| Shell (`shell`, `contours`) | 5 walls, 1 floor, 1 ceiling, 3 joists | Back, left, right walls, floor, a corner of ceiling | Left-near wall | Right wall | Rear wall | Closed room 3.0 to 4.2 m wide and 5.9 to 6.4 m long. Dark contour bars at every wall junction and ceiling edge, red-brown line at the floor. |
| Contact shadows (`contact-shadows`) | 5 pools | Bed, 2 chairs, washstand | 0 | 0 | Stool | Soft violet pools on the boards; one faint shadow-casting light from the window. |

## Geometry decisions

1. **Camera.** One symmetric pinhole at eye height 1.25 m, pitched down 17.38° with a 59.70° vertical field, chosen so the floor contacts of bed, chairs and table give believable sizes. The canvas keeps its verticals upright while looking down; a pitched camera cannot, so the pieces carry the difference (next point).
2. **Pieces calibrated one by one.** Feet are back-projected onto the floor and tops to the depth of their own foot. As built this means: posts and chair backs lean a few degrees toward the middle of the room, the side walls lean in 5° and 7°, the bed is wider at its head than at its foot, and the washstand top tips toward the painter. These are the canvas's distortions kept as solid shapes, not corrected.
3. **Far things are large.** Table (top 0.72 to 0.80 m high), far chair and the 1.9 m towel come out about a quarter larger than the near chair implies. I kept the canvas contacts instead of shrinking them.
4. **Left wall.** Its painted floor junction is moved 0.1 m outward so the towel hangs clear of the corner, and it bends at (−1.21, −0.90) into a near wall so the entrance half stays a usable room.
5. **Right wall.** One plane. The painted vertical edge beside the right door is treated as that door's frame. The four pictures drawn over the bed keep their painted centre and painted size but lie flat on the wall, so from the easel the three on the right wall look narrower than on the canvas.
6. **Back wall and bed head.** The back wall is the straight line through the painted junction right of the washstand; the curved junction at the far left of the canvas is not followed.
7. **Left study.** It shows the towel left of the door on one flat wall. The canvas has the door nearer and the towel deeper, so the source order is kept; a short towel and a hat and jacket on pegs are added on the near-left wall instead.
8. **Right study.** It turns the bed so the footboard runs along the wall. The source bed is kept. Taken from it: two modest prints on the right wall and the right door at the edge of the view.
9. **Rear study.** Taken: closed blue panel door right of centre as you face it, stool in the corner, peg rail with a hanging cloth (a smock here), sloping ceiling line (built as one tilted ceiling plane with joists).
10. **Window.** Leaves are opaque paint as on the canvas. Behind them is a real opening closed by sunlit outer shutters; there is no exterior.

## Built scene

About 6,900 triangles in 15 meshes sharing 5 materials. Three textures: the museum image as the paint atlas (1686×1320 WebP), a 1024×1536 floor (the visible boards rectified to plan, furniture painted out, continued as painted planks in the canvas's floor colours) and a 256×512 plaster stroke tile tinted per wall. One 1024 shadow map. All five landmark nodes are children of the objects they name and project onto their measured anchors to within one pixel (`tools/check.mjs`). As-built plan: `overhead.png`, `overhead.txt`.

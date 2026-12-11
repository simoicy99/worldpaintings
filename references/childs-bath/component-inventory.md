# The Child's Bath component inventory

Front records Cassatt's canvas; left, right and rear record the three studies in `concepts/` and what the build keeps of them. Positions are metres in the plan of [layout.json](layout.json): painter at (0, 0), +X right, -Z ahead. Camera: eye 1.45 m, vertical lens 30°, pitch -23.5° (fitted to the basin rim ellipse, 0.44 m across, and to the rug/skirting join on image row 0.324). Depths come from where each painted contact meets the floor on that camera, heights from the same rays.

| Component | Count | Front (canvas) | Left study | Right study | Rear study | Construction and placement |
| --- | ---: | --- | --- | --- | --- | --- |
| Mother | 1 | Head, striped bodice and sleeve, both hands, skirt to the right edge | 0 | 0 | 0 | Traced volumes at their own depths: head 2.56–2.70 m, bodice/sleeve 2.27–2.78 m, right skirt 1.98–2.54 m, left forearm to the basin, right hand on the child's waist. Hidden back and bustle inferred. Anchor `mother-head`. |
| Child | 1 | Head, torso, two arms, towel, two legs, feet in the water | 0 | 0 | 0 | Seven traced volumes (head, torso, 2 arms, towel, 2 legs with feet) stepping forward from 2.58 m to 2.04 m. Anchors `child-head`, `foot`. |
| Wash basin | 1 | Lower left, 0.44 m across | 0 | 0 | 0 | Solid of revolution at (-0.09, -2.14): foot, flared wall, 4 cm lilac flange, water at 6 cm. Painted side from the canvas, far side by symmetry. Anchor `basin`. |
| Floral pitcher | 1 | Lower right, cut by the frame | 0 | Study repeats a vase; build: a separate vase | Study repeats a vase | Solid of revolution at (0.22, -1.80), 0.36 m tall, hollow mouth, traced spout and a separate handle loop. Base inferred below the frame. Anchor `pitcher`. |
| Painted green chest | 1 | Upper right, gold-lined drawers, cut by the frame | Small cabinet (kept, as a second piece) | 0 | Cabinet in the far room | Modelled carcass 1.43 × 1.0 × 0.43 m against the back wall, front at 4.0 m, on four feet; front carries the canvas, top and far end inferred. |
| Rug | 1 | Red field, olive lozenges, rose panel | Corner and fringe | Corner and fringe | Corner | In frame the canvas itself on the floor; continued to a 3.5 × 5.4 m rug with border and fringe. |
| Wallpaper and skirting | 4 walls | Grey-green floral paper, 0.28 m violet-grey skirting | Olive floral, chair rail | Olive floral, chair rail | Olive floral, chair rail | Canvas wallpaper continued on every wall; chair rail and cornice from the studies (inferred above the frame). |
| Window and lace curtain | 1 + 2 curtains | 0 | Tall casement at the left edge | 0 | Window in the far room | Left wall, beside and behind the painter: reveal, glazing bars, two modelled curtains, light patch on the boards. |
| Bentwood chair | 1 | 0 | 1 | 0 | 1 in the far room (not repeated) | Left wall: bent hoop back, cane seat, ring stretcher. |
| Linen cabinet with folded towels | 1 | 0 | 1 | 0 | 1 in the far room (not repeated) | Left wall toward the back corner, towels and soap dish on top. |
| Upholstered stool | 1 | 0 | 0 | 1 | 1 (not repeated) | Right wall, four turned legs. |
| Side table with vase | 1 + vase | 0 | 0 | 1 | 1 (not repeated) | Right wall beside the painter, turned legs, stretcher, drawer; porcelain vase. |
| Doorway, door and hall | 1 opening | 0 | 0 | 0 | Moulded casing, open door, second room | Real opening in the wall behind the painter with casing and an open panelled door; walkable hall beyond with a framed picture, pegs with linen and a runner. |
| Towel horse, soap dish and sponge | 1 + 2 | 0 | Soap and cloth on a side table | 0 | Spare wash linen | Inferred beside the bath, just left of the frame: A-frame horse with three rails and a draped towel at (-1.25, -2.75); dish, soap and sponge on the rug at (-0.74, -2.0). |
| Ceiling | 1 | 0 | 0 | 0 | 0 | Plaster ceiling at 2.7 m with cornice (inferred). |

## Study conflicts settled

The studies turn the chest's green into the wallpaper; the build keeps the canvas's own grey-green paper on all walls. The right and rear studies both show the stool and table; they are built once, on the right wall. The rear study's second room becomes a hall deep enough to walk into; its chair and cabinet are the left-wall pieces and are not repeated.

## As built

Reconciled against `src/scenes/childs-bath/` after modelling.

- 15 hand-traced volumes, each on the painter's rays at its own depth field and closed behind: pitcher handle, pitcher body, mother's forearm, mother's hand, child's two arms, towel, two legs, basin, child's head, child's torso, mother's head, skirt, bodice with sleeve. Basin and pitcher are solids of revolution (the pitcher with a hollow mouth); their unseen sides take the paint of the seen side turned about the axis. The mother's back and bustle are two inferred rounded masses behind the bodice and skirt, in her own stripes.
- Modelled, not traced: chest carcass (canvas on the front, 4 feet, 3 pulls), 8 wall faces in the canvas's wallpaper and skirting, chair rail, cornice, ceiling, casement with 2 curtains and 6 light patches, doorway with architraves on both faces and a panelled leaf, 3.5 x 5.42 m rug with border and fringe, bentwood chair, linen cabinet (3 towels, dish, soap), towel horse, soap dish and sponge, stool, side table with vase, hall picture, peg rail with 2 cloths, hall runner.
- Changed from the plan above: the far fringe of the rug is omitted where it would fall inside the canvas (under the chest). The mother's low seat is not modelled; her skirt reaches the floor all round. The studies themselves are not shown on any wall: the room is closed with the canvas's own paper, and the studies' furniture is built once each.
- Not built: a second window in the hall (rear study); the hall takes its light through the door.

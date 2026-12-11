# The Basket of Apples component inventory

Front records Cezanne's canvas (AIC 111436). Left, right and rear record the three reviewed studies in `concepts/` and what the build keeps of them. Positions are metres in the plan of [layout.json](layout.json): painter at (0, 0), +X right, −Z ahead.

The camera was fitted before modelling: eye 1.6 m, vertical field 44°, pitch −24°, with the tabletop 0.55 m below the painter's ledge.
- **Constraints.** The table/wall junction is at image row 0.357 at the right. The basket pose comes from a silhouette fit (IoU 0.95). Both apron feet sit on one trough floor 1.0 m below the ledge.
- **Result.** Back wall 6.87 m. Left apron face 2.43 m and right apron face 3.0 m: Cezanne's broken table edge, kept as two real depths. At this scale the visitor is a miniature, about 4.8 times life: the bottle is 1.9 m tall and an apple about 0.4 m across.

## Plan (four directions, before modelling)

| Component | Count | Front (canvas) | Left study | Right study | Rear study | Construction and placement |
| --- | ---: | --- | --- | --- | --- | --- |
| Tipped basket with rope handle | 1 | Upper left, open mouth toward the painter, handle loop up | 1 (same basket, its plaited flank) | 0 | 0 | Solid woven bowl at (−1.19, −4.79), its axis tipped 35° from upright toward the painter. Outer and inner walls, braided rim, foot ring, coiled base, rope handle traced through the canvas. Anchor `basket` on the handle. |
| Apples in the heap | 17 traced + 34 inferred | Heap filling the mouth | 0 | 0 | 0 | One solid per traced apple on the rim plane, two fillers under each so the bowl is full. Anchor `green-apple` on the big green one. |
| Wooden wedge under the basket | 1 | Pale block under the basket's foot | 0 | 0 | 0 | Wedge whose top follows the basket's underside, at x −2.33 to −1.53. |
| Wine bottle | 1 | Centre, dark green, mouth near the top edge | 0 | 0 | 0 | Lathed glass with punt and lip, 1.9 m tall, at (−0.08, −5.30). Anchor `bottle` on the mouth. |
| Plate | 1 | Right, oval, blue-grey rim | 0 | 1 (same plate, side view) | 0 | Lathed glazed plate with a blue band, rx 0.83, at (1.34, −5.91). |
| Biscuits | 8 stacked + 2 leaning | Crisscross stack, two upright | 1 stack (same) | 0 | 0 | Capsule ladyfingers in four crossed courses, plus two leaning ones solved on their painted tips. Anchor `plate`. |
| White striped cloth | 1 | Thrown up into a crest before the bottle, spread under the apples, falling over the front | 1 (same cloth) | 1 (same cloth, its crest) | 1 tail | Folded drape traced and lifted on a fold field, with a crest ridge 0.46 m high. A real fall hangs over both aprons with its hem pooling on the trough floor. Madder stripes. |
| Loose apples | 13 | On the cloth and the table, the lone tall one at the right | 1 (beside the basket: the canvas's left apple) | 0 | 1 | Each one a solid apple at its own tilt, with its own sampled ground and blush round its unseen back. Anchor `red-apple`. |
| Table, broken front edge | 1 top, 2 aprons | Two apron boards at different heights | Plank top | Two planks, edge | Plank top, edge | Tabletop at −0.55; left apron face at z −2.43, right at z −3.0, trough below. |
| Wall | 4 + ceiling | Blue-green plaster | Same, with a corner | Same, with a corner | Same, with a corner | The shell's painted walls. Picture rail at 1.46 m, Cezanne-toned plaster above it, wainscot below 0.5 m. |
| Painter's ledge and ramps | 1 + 2 | Implied: the frame bottom shows the trough | 0 | 0 | 0 | Inferred: a plank ledge at y 0 with a moulded front board. Two plank ramps with rails and cleats lead down to the table at both ends. |

## Study conflicts settled

- **Left study.** It shows the basket's flank as a diagonal plait. The canvas shows only its painted mouth, so the plait became the weave of the whole basket wall. The left study's apple is the canvas's left apple, not a second one.
- **Right study.** Its biscuits sit in a plain stack. The canvas's crossed courses and two leaning biscuits win.
- **Rear study.** The only objects not in the canvas are a crumpled cloth tail and a lone apple. Both are built behind the painter on the ledge: the striped tail at (1.9, 2.15) and a russet apple at (−0.85, 3.3).

## As built (reconciled)

Every planned component exists once, in the planned place. Differences from the plan:

- **Paint system.** The canvas is projected from the painter's eye onto the solids.
  - A depth buffer drawn from the painter keeps the canvas only where the painter saw the surface. A fold behind a fold, or the basket floor under the heap, keeps its own colour.
  - Apples and the heap also give up the canvas outside their own traced outline, so no rim of cloth paint rides round them.
  - Away from the painter's line of sight every solid shows its own lit colours, sampled from the canvas.
- **Behind the solids.** The shell has only its inpaint behind the basket, heap, wedge and bottle, and mirrors it past the canvas's left edge. The build covers that tabletop and back wall with sheets. They are filled smoothly from the paint just outside the silhouettes (a membrane fill), with a slanted stroke texture over it.
- **Above the studies.** The studies end just above eye level. Above the picture rail the walls are plaster in the canvas's own wall colours, unlit like the shell's painted walls below it.
- **Weave.** The basket wall is the left study's plait: 54 splints each way at ±45°, over and under, each splint its own tone. It reads as woven from behind and from the left corridor.
- **Not built.** The studies' table legs and floor, which are below the trough and never reachable.

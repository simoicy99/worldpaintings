# By the Seashore component inventory

Front records Renoir's canvas; left, right and rear record the three reviewed studies in `concepts/` and what the build keeps of them. Positions are metres in the plan of [layout.json](layout.json): painter at (0, 0), +X right, -Z ahead. Camera: eye 1.30 m, vertical lens 44°, pitch -13.4° (sea horizon on image row 0.205; the sitter's 13 cm face spans 181 px, which puts her head 1.5 m away; the two chair arms, taken 0.68 m high, then fall 1.25 m and 1.84 m from the painter, a chair 0.59 m wide turned 10° toward the painter).

| Component | Count | Front (canvas) | Left study | Right study | Rear study | Construction and placement |
| --- | ---: | --- | --- | --- | --- | --- |
| Sitter | 1 | Seated three-quarter figure, cut at the knee by the frame | 0 (path left unoccupied) | 0 | 0 | Separate traced volumes over anatomical solids: head with face, hair in curls, bonnet crown with lace frill, chin ribbon and bow, lace collar and jabot, jacket torso, near sleeve with cuff and hand, far hand, lap work with needle, skirt. Knees, hem and shoes below the frame inferred. Anchors `hat`, `eye`, `hand`. |
| Wicker armchair | 1 | Back edge at left, near arm hoop with three arched braces and a mid leg, far arm behind the hands | 0 | Chair edge at far left (kept: it is this chair) | 0 | Bent-cane tubes on traced centre lines: two arm hoops running into the front legs, back frame with woven panel, seat ring with woven seat, four legs, arches and stretchers. Far side and everything below the frame inferred from the near side. Anchor `chair-rail`. |
| Left bank of shrubs | 1 bank, about 9 masses | Orange, yellow and green foliage down the left edge; red-leaved plant and grass lower left | Flowering wall top | 0 | Flowering wall top at right | Traced foliage masses at their own depths along x = -1.4 to -2.4 m, in front of the wall; near red-leaved plant modelled leaf by leaf. |
| Blue cliff buttress | 1 | Blue-violet rock above the hat, to the top edge | Chalk headland in the distance | Chalk headland | 0 | Traced rock volume about 24 m ahead where the bank ends over the beach. |
| Far chalk coast | 1 | Pale yellow cliffs on the horizon | White cliffs | White cliffs | 0 | Stays in the distant paint. |
| Sailing boats | 3 | Three small sails on the horizon | 3 sails | 4 sails | 0 | Three modelled boats (hull, mast, sail) about 420 m out. Anchor `sail` on the right-hand one. |
| Sea, beach | 1 each | Green-blue sea, pink sand below it | Sea at far right | Sea and surf at right | Bay at left | Painted ground of the kit; the beach is lower than the terrace and the water closes the walk. |
| Stone wall with flowers | 1 | 0 (behind the shrubs) | Tall wall along the path | 0 | Wall at right | Coursed stone wall along the landward side, x = -2.9 m, individual stones, coping, flowering shrubs on top. |
| Shade trees | 5 | Overhanging leaves top left only | 5 leaning trunks over the path | 3 trunks | 7 trunks in an avenue | Five leaning trees with real limbs and joined crowns of different heights, standing off the walk line and behind the painter, so the sitter is in shade as painted. |
| Wicker bench | 1 | 0 | Asked for in the brief | 1 at the left edge | 0 | Second piece of the same cane work, behind and left of the painter, facing the sea. Destination of the second walk. |
| Seaward flower bank | 1 | 0 | Grasses and pink flowers | Grasses, white and pink flowers | White flowers at left | Tufts and flower heads along the terrace edge at right. |
| Low parapet | 1 | 0 | 0 | 0 | Low stone barrier on the seaward side | Stone parapet with piers and an opening behind the painter at right. |
| Promenade | 1 | Earth and grass under the chair | Dappled path | Dappled path | Dappled path inland | Path ribbon front to back with dappled light; continues behind the painter. |

## Study conflicts settled

The left study puts the sea on its right edge and the wall on its left; the rear study puts the wall on the right of the return view. Both agree with a wall on the landward (-X) side, so it is built once along that side. The right study's chair edge is the painted armchair, not a second one. The bench of the brief stands behind the painter where no study contradicts it.

## As built

Reconciled with `src/scenes/seashore/` after modelling. Counts are what is in the scene.

| Component | Built | Where (x, z) | Notes against the plan above |
| --- | ---: | --- | --- |
| Sitter, traced volumes | 11 | seat centre (0.11, -1.57) | Bonnet, fringe and curls, face, lace collar, jabot with bow, jacket, near sleeve, near hand with cuff, far hand, lace work, skirt. Each has its own contour and its own solid (head and jaw with nose and lips; shoulder, upper arm and forearm; palm, thumb and four fingers per hand). |
| Sitter, modelled outright | 10 | same | Back hair with chignon and nape curls, 13 side curls, bonnet back, lace frill round the back of the bonnet, ribbon down both cheeks with a two-loop bow and tails, 7 jacket buttons, needle, work end over the far knee, petticoat edge, 2 shoes. |
| Wicker armchair | 1 | (0.11, -1.57), 0.59 m wide, faces +X turned 8° to the painter | Near hoop, near post, three arches and middle leg on traced centre lines in the plane of the near arm; far rail traced where it shows. Bowed top rail, woven back with 7 stakes, seat ring, woven seat, stretcher ring, far side mirrored. The looped skirting planned under the seat front was left off the armchair (the skirt covers it) and kept on the bench. |
| Left bank | 2 traced masses + loose leaves | (-2.3, -6.9) and (-2.4, -9.4) | Pale shrubs about 1 m high in front, tall shrubs behind to 4.5 m. Planned as about 9 masses; built as two traced volumes over 8 lumps with 720 loose leaves, since the canvas does not separate them further. |
| Red-leaved plant | 1 | (-1.05, -3.15) | Traced volume, 150 loose leaves, 16 grass tufts at its foot. |
| Blue cliff | 1 | x = -7 to 2, about 60 m ahead | Traced rock volume standing on the beach, 3 m below the terrace. |
| Boats | 3 | 300 to 420 m out | Hull, mast, mainsail and jib each. `sail` anchor on the right-hand one at (89, -421). |
| Terrace and beach | 1 | edge from (-1, -7.9) to (3.4, 4) | Terrain: level terrace, grass bank falling 3 m to the beach. The walk stops 0.35 m short of the edge. |
| Stone wall | 1 | x = -3.05, z = -7.4 to 12.5 | 1.45 m, 6 courses of separate blocks in three tones, coping, about 14 flowering shrubs on top. |
| Shade trees | 6 | (-2.25, -4.3) 7.4 m; (-2.2, 1.3) 8.2 m; (2.75, -2.7) 5.8 m; (-2.05, 6.4) 7.6 m; (2.3, 4.2) 6.6 m; (2.2, 9.6) 7.2 m | One more than planned, to carry the avenue of the rear study back from the painter. Kit trees. |
| Wicker bench | 1 | (-1.55, 2.7), 1.24 m wide | Same cane profile as the chair, with middle legs and looped skirting. |
| Seaward parapet | 1, 6 piers | x = 2.98, z = 1.4 to 12.2 | Opening at z = 5.7 to 7.0 with 7 steps going down toward the beach (not walkable). |
| Flower bank and grass | about 100 tufts | terrace edge, foot of the wall and bank | Only where the canvas does not look; nothing unpainted stands in the painter's view. |
| Promenade | 2 ribbons | (0, 2.2) to (0.45, 12.4); branch to the steps | Behind the painter only; ahead the canvas itself is the ground. |

Anchors as built (x, y, z): `hat` (-0.06, 1.31, -1.53) on the bonnet; `eye` (-0.10, 1.13, -1.51) on the face; `hand` (0.25, 0.60, -1.54) on the near hand; `chair-rail` (-0.18, 0.71, -1.30) on the near arm hoop; `sail` (89.2, 0.2, -421.0) on the right-hand boat's sails.

Not built: the far chalk coast stays in the distant paint; the beach and the sea are painted terrain and cannot be walked.

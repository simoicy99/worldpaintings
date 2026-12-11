# A Woman and Two Men in an Arbor component inventory

Front records De Hooch's panel; left, right and rear record the three reviewed studies in `concepts/` and what the build keeps of them. Positions are metres in the plan of [layout.json](layout.json): painter at (0, 0), +X right, -Z ahead.

Camera: eye 1.30 m (a seated painter), vertical lens 38°, pitch -3.15°, which puts the eye line on row 0.42, level with the seated man's brow. Depths come from foot rows on level ground and from known sizes: the woman's shoe row gives 3.8 m and makes her 1.63 m tall; the bench end (seat 0.45 m) and the post foot give the arch plane at 4.05 m; the table top (0.74 m) runs from 4.29 m to 4.98 m; the arch is 1.83 m wide between posts.

## Planned before modelling

| Component | Count | Front (panel) | Left study | Right study | Rear study | Planned construction |
| --- | ---: | --- | --- | --- | --- | --- |
| Standing woman `woman` | 1 | Centre left, full height | 0 (review: party stays forward) | 0 | 0 | Traced cloth relief at 3.8 m, 0.36 m thick. Anchor `bonnet` on the bonnet crown. |
| Jug in her lowered hand `jug` | 1 | Over the skirt | 0 | 0 | 0 | Separate traced rounded relief 0.17 m in front of her, modelled handle. Anchor `jug`. |
| Seated man `man` | 1 | Right, in profile on a chair | 0 | 0 | 0 | Three traced reliefs at three depths: body and hat 3.85 m, near leg and shoe 3.6 m, far leg and shoe 3.9 m. Anchors `near-head`, `shoe`. |
| Clay pipe, sword | 1 + 1 | Thin diagonals | 0 | 0 | 0 | Modelled rods in depth. |
| Ladder-back chair `chair` | 1 | Under the seated man | 0 | 0 | 0 | Modelled: 4 posts, 2 finials, rush seat, 7 stretchers, 3 back slats. |
| Second man `companion` | 1 | Behind the table, head and shoulders | 0 | 0 | 0 | Traced relief at 5.15 m; modelled legs under the table. |
| Table `table` | 1 | Edge between the figures | 0 | Side of table (study) | 0 | Modelled top 0.95 × 0.69 m at 0.74 m, 4 turned legs, stretchers; bowl, papers and cloth on it. Anchor `table` on the top. |
| Arbor posts | 2 seen + 1 mid | Left and right edges; one mid post right | 1 heavy post | 1 pedestal post | 2 posts | 6 modelled square posts with collars and capitals; arch plane 4.05 m, back 6.0 m. |
| Front arch | 1 | Springs at 1.98 m, crown just over the frame | Tunnel ribs | Arch springing | Arch overhead | Modelled double elliptical rib with struts, rise 0.75 m. |
| Lattice vault | 1 | Ribs and crossing laths, upper right | Lattice tunnel | Lattice | Lattice vault | 4 ribs, 7 laths, diagonal lattice, leaf blanket with gaps, loose leaves, pale sprays on the arch front. |
| Side walls | 2 | Rail at 0.98 m, dark panels | Vine wall | Leafy panels | Lattice sides | Boarded dado, rail, diamond lattice, leaf blanket with peep gaps. |
| Benches in the arbor | 2 seen | Left end, right end | Long backless bench | 0 | 2 benches | U of three plank benches on posts, seat 0.45 m. |
| Garden fence | 1 run seen (left) | Top rail, mid rail, bottom board | Rail half hidden in vines | 0 | Pickets | Modelled both sides of the arbor to the garden edges, a gate opening each side. |
| Roses | about 6 blooms | Behind the left fence and post | 5 red | Pink and red on the wall | Red both sides | Rose bed beside the arbor with blooms placed on the painted ones; more along wall and fence. |
| Trees | 1 mass | Upper left under the sky | 1 far right | 3 beyond the wall | 2 beyond the wall | 5 modelled trees of different heights; in-frame crowns kept under the painted tree line. |
| Sky | 1 patch | Upper left corner | Corner | Upper right | Centre | Outdoor grey-blue sky; painted patch stays on the far field. |
| Lit ground | 1 band | Bottom tenth, shadow edge at the threshold | Sun patches | Dappled path | Dappled path | Kit ground in front; own shaded floor from the fence line back. |
| Green walk (berceau) | 0 | 0 | Vine tunnel with long bench | 0 | Arched tunnel | Inferred second destination: leafy tunnel across the back of the arbor with a window into it. |
| Brick garden wall | 0 | 0 | 0 | 1 long wall with border | Wall with ball pier | Right boundary wall with coping, flower border; low rear wall with two ball piers and an opening. |
| Pedestal | 0 | 0 | 0 | 1 carved baluster | 0 | Turned stone sundial pedestal on the right of the court. |
| Long bench | 0 | 0 | 1 | 0 | 0 | Along the left hedge. |

## Study conflicts settled

The left study turns the arbor into a long tunnel around the painter; the panel shows a small bower in an open sunlit court, so the tunnel is built as a separate green walk behind the bower. The right study's pedestal post becomes a free-standing sundial pedestal; the bower keeps the plain square posts of the panel. No second table and no second party anywhere.

## As built

Checked in the browser on the dev server: the five anchors project within 0.0002 of their measured (u, v); both routes of [layout.json](layout.json) were walked with real W-key input to within 0.1 m of every waypoint; walking straight ahead stops at z = -3.33 in front of the figures; a jump lifts the eye 0.54 m.

| Component | Built | Notes against the plan |
| --- | --- | --- |
| Woman | 1 traced cloth relief (71 points) at 3.8 m, 0.36 m thick | Far side is one joined sculpted shell of 28 traced cross-sections behind the painted plane: linen hood, hair and nape, collar, jacket back with centre seam, cream fur hem, pleated skirt to the heel; lowered sleeve bent at the elbow with fur cuff, raised sleeve and forearm. Anchor `bonnet` at (-0.17, 1.59, -3.77). |
| Jug | 1 traced relief (13 points) at 3.62 m, modelled handle | Anchor `jug` at (-0.21, 0.58, -3.58). |
| Seated man | 3 traced reliefs: body and hat (49 points) 3.85 m, near leg (22) 3.6 m, far leg (11) 3.9 m | Plus modelled far side: hat, hair, collar, doublet, breeches; clay pipe with bowl; sword. Anchors `near-head` (0.58, 1.24, -3.78), `shoe` (0.16, 0.02, -3.87). |
| Chair | 4 posts, 2 finials, 7 stretchers, 3 slats, rush seat | As planned; painted leg bases erased from the ground paint. |
| Companion | 1 traced relief (14 points) at 5.15 m | Plus modelled hair, collar, coat, hips, 2 thighs, 2 shins, 2 shoes. |
| Table | Top 0.95 by 0.69 m at 0.74 m, 4 turned legs (block, ring, vase, bun, foot), 3 stretchers, 4 aprons | Lathe-turned bowl, papers, blue cloth, napkin. Anchor `table` at (0.34, 0.74, -4.60). |
| Bower frame | 6 posts with plinth, collar and capital; double front arch with 13 struts and keystone; 3 more ribs; 7 laths; 48 crossing diagonals | Mid posts at 4.75 m as the right one is painted. |
| Bower walls | 2 side walls and back: boarded dado, mid rail, top rail, diamond lattice | Back wall has a 1.0 by 0.8 m window with arched head and sill, and a 7-lath fan in the tympanum (inferred). |
| Bower foliage | Outer green skin and inner dark skin with shared gaps over vault, sides and back; leafy ring over the arch front; 2 woody vine stems, 1 tendril | 75 pale leaves on the 25 painted sprays, 28 sage vine leaves on the right. |
| Benches | 3 in the bower (U), 1 in the green walk, 1 long bench by the hedge | Left and right bench ends sit where the panel shows them. |
| Fence | 4 runs with posts, caps, shelf rail, under rail, mid rail, bottom board and pales; 2 gate leaves standing open | Only 0.45 m of it is inside the frame, left of the bower. |
| Roses | 4 bushes of 4 lobes each in the bed, 7 blooms on the painted ones with canes, 20 more blooms | Border along the brick wall: 5 shrubs, 14 foxgloves. |
| Green walk | 8 ribs, 16 posts, 5 laths, 56 diagonals, leafy north wall to the ground, south wall in 2 runs with dado and lattice, 2 side arches, open ends | Inferred from the left and rear studies. |
| Boundaries | Brick wall 18.3 m by 2.1 m, about 2,400 individual bricks, coping, 4 piers; low rear wall with 2 brick piers and stone balls; hedges left (2.0 m) and back (2.4 m) | Left hedge lowered from the planned 2.3 m so the left study shows over it. |
| Sundial | Lathe-turned baluster, plinth, dial, gnomon | As planned. |
| Trees | 7: three in the back lawn (5.5, 3.7, 5.5 m), four outside the walls (6.5 to 8 m) | Planned 5; two more added behind the rear wall. |
| Ground | Kit ground on the court; own floor from the fence line back (lawn, sand paths, bed, shade under bower and walk) | Shadow edge at the threshold as painted. |
| Sky and distance | Outdoor sky; the panel's tree mass and sky patch stay on the far field; side and rear studies supply distance over the walls | No tunnel around the painter. |

Counts by direction as built. Front: 3 figures, chair, table, bower, 0.45 m of fence, rose bed, green walk and small tree behind. Left: fence run and gate, hedge, long bench, 1 tree outside. Right: fence run and gate, sundial, brick wall with border, 1 tree outside. Rear: 2 ball piers, low wall, opening and path, 2 trees outside.

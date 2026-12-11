# Two Men Contemplating the Moon: component inventory

Front records Friedrich's canvas. Left, right and rear record the three reviewed studies in `concepts/` and what the build takes from them. Positions are metres in the plan of [layout.json](layout.json): +X right, -Z ahead of the painter, who stands at (0, 0) on the path with the eye at 1.6 m, a 44° vertical lens and 3° of upward pitch.

The counts by direction were written before modelling. The last column was reconciled to the build afterwards; where the build departs from the first plan, the note below the table says so.

| Component | Unique | Front | Left | Right | Rear | As built |
| --- | ---: | --- | --- | --- | --- | --- |
| Tall man in cloak and beret `man-tall` | 1 | 1, back view, u 0.23–0.35 | 0 | 0 | 0 | Traced cloth volume at 6.25 m, 0.46 m deep, 1.7 m tall, at (-1.35, -6.35). Far side modelled: beret, face, nose, whiskers, collar, cloak body and its front opening, hand, two legs, two boots. The stick is taken off the canvas and modelled in his hand. |
| Shorter companion `man-short` | 1 | 1, leaning on the tall man's shoulder | 0 | 0 | 0 | Traced cloth volume at 6.45 m, 0.4 m deep, at (-1.85, -6.55). Far side modelled: cap with peak, face, nose, collar, coat body, the arm across to the tall man's shoulder with its hand, legs, boots. |
| Crescent moon `moon` | 1 | 1 at u 0.47, v 0.53 | 0 (first studies repeated it; rejected in review) | 0 (same) | 0 | One bright solid crescent 57.6 m ahead, lit limb to the lower right. The painted glow stays in the far sky behind it. Never repeated. |
| Slanting oak `oak` | 1 | Trunk from the roots at u 0.6 up and out of the top right corner; great crooked limb to the left; low mossy dead limb; limbs across the top | Seen from the uphill side at the right edge | Its darker exposed roots at the left edge | Its limbs at the upper left | Trunk traced as one volume 0.8 m deep at 7.4 m, foot at (1.0, -7.5), leaning 30° to the right. 7 limbs traced separately and set at their own distances between 7.1 and 7.7 m, with open sky between them: great limb, arched limb, broken branch, upper limb, looping limb, right limb, low dead limb. 7 bark bodies on their far sides. Above the frame: leader, second stem and 7 modelled limbs with 25 twig sprays (75 twigs) and 27 scatters of dry leaves, to 10.9 m. 1 modelled limb straight behind the trunk. 5 modelled roots behind the trunk and down the bank, 2 burls. |
| Right boulder `boulder` | 1 | 1, crest at u 0.81, v 0.60 | 0 | 1, the ledge above the drop | 0 | Traced hard volume at 8.1 m, 2.1 m wide, 1.5 m high, 1.7 m deep, with a modelled granite back, below the rim at (2.5, -9.0). |
| Outlook stones `rim-rocks` | 3 | 1 rounded right of the men, 2 pointed under the low limb | 0 | 0 | 0 | 3 traced hard volumes at 7.2 m, each with a modelled stone behind it. |
| Left spruce `spruce` | 1 hero | Trunk on the left edge, hanging boughs to u 0.2 | Nearest trunk of the stand | 0 | 0 | Trunk traced at 5.0 m with a bark body on its far side; hanging boughs traced as a foliage volume. Above the frame: trunk to 11.4 m with 30 modelled boughs, each a fan of hanging needle strands. 2 roots on the uphill side. At (-2.2, -5.05). |
| Cut stump `stump` | 1 | 1 at u 0.2, v 0.77 | 0 | 0 | 0 | Traced hard volume at 4.2 m with a modelled pale cut face, at (-1.22, -4.2). |
| Fallen snag `snag` | 1 | Lower right, 1 crooked stem with twigs | 0 | 1 (roots and twigs at the left edge) | 0 | Stem traced at 4.6 m. Its painted twig fan is taken off the canvas and rebuilt as 9 crooked twigs reaching from 4.15 to 5.15 m. At (1.75, -4.65). |
| Spruce stand `spruce-stand` | 11 | 0 (kept outside the frame) | 5 trunks uphill | 0 | 6 either side of the return path | 11 modelled spruces, 9.5–14 m, 34 boughs and 3 roots each, all outside the painter's view cone. |
| Distant firs `far-firs` | 9 | 4–5 pale tips at the right edge (stay in the far painting) | 0 | about 12 on the slope below | 0 | 9 modelled firs, 5.5–9 m, 20 boughs each, on the lower slope to the right, 8–14 m away and below eye level. |
| Granite `granite` | 13 | 0 beyond those above | 2 mossy blocks and the ledge | 3 on the edge of the drop | 3 beside the return path | 13 weathered, moss-topped stones: 4 around the spruce ledge, 2 by the lateral trail, 3 on the edge of the fall, 4 by the return path. |
| Roots across trails `trail-roots` | 3 | 0 | 1 short root across the lateral trail | (oak roots, counted above) | 2 across the return path | 3 modelled roots, low enough to walk over. |
| Paths | 3 | The pale path up to the outlook (painted) | Lateral trail under the spruces | 0 (rock) | Earth path returning uphill | 3 draped paths where the canvas shows no ground: the first 3 m of the outlook path, the ledge trail, the return path. Ahead of that the painted path lies on the terrain. |
| Grass `grass` | 260 tufts | Ochre tufts by the men's feet and along the path (painted) | Moss and tufts | Tufts on the rim | Tufts along the path | 1 instanced batch of 260 tufts, ochre to olive, off the three paths and outside the painter's view of the canvas. |
| Terrain | 1 | Rise of 1.0 m to the outlook, mound under the spruce, fall to the right | Uphill | Drop beyond the rim | Uphill return | One height field: outlook +1.0 m, mound crest +2.3 m, ledge +2.1 m at (-5.6, -5.4), right-hand fall to -1.2 m, 6.5 m drop beyond the rim at z -9.6. The climb is set so the men's feet meet the ground at their measured places. |

The scene's own meshes hold about 213,500 triangles; with the atelier's terrain, sky and shadows the browser drew about 327,500 at the painter's position. From there the frame differs from the museum image by 4.8 of 255 on average.

## What changed between the first inventory and the build

- The trunk is one traced volume, not two, so it has no seam at the fork.
- The crown across the top of the canvas was first planned as one foliage mass. It is built as separate traced limbs with open sky between them. The thinnest painted twigs and leaf sprays are not built and stay in the far sky.
- Stock pine shapes were tried for the spruce stand and replaced with modelled spruces.
- No roots are modelled at the stump or on the painted side of the oak, and no grass is modelled inside the painter's view: there the canvas already shows them.
- The moon is a solid crescent in front of the painted glow, not a cut-out disc.

## Study conflicts settled in the plan

- The first side studies each repeated the crescent. The build has one moon, ahead.
- The left and rear studies show the oak close beside the viewer. The canvas fixes it 7.4 m ahead and to the right, so it stays there and is seen from those sides only when walked to.
- The rear study puts large boulders on the path. The build keeps them beside the path so the return walk stays open.

## Rework after the route capture defect (reconciled to the build)

What the first capture showed behind the men was the communal far wall (the plate mirrored at the frame edge, the side studies with their own crescent and oak, and the inpainted band where the spruce trunk was erased). The scene now closes itself off from that wall and no longer depends on it.

- **Sky (`sky:dome`, exterior.ts).** One closed dome, radius 58.8 m, inside the communal wall in every direction. From the painter's place it carries the museum canvas exactly. Behind every object built in depth it carries clean sky (measured from the canvas: the lighter sky pixels of each row at each distance from the moon's column). Once the visitor is 0.15–1.4 m from the painter's place the painted twigs give way to the reviewed surround plate (`public/art/moonwatchers/surround.webp`, canvas registered at [0.18, 0.2442, 0.82, 0.755], same eye and pitch), toned to the canvas's own sky. Outside the plate: the canvas's vertical gradient, dimmer and cooler away from the moon, with two low wooded ridges.
- **Moon.** One solid crescent at 57.6 m; nothing else in the scene carries a moon.
- **Valley (`valley:ground`, `valley:firs`).** Floor on the terrain from 10.4 m to 60 m, leaving the canvas its own ground wherever the painter could see it (those patches appear only off the painter's place); beyond about 30 m it carries the plate's hills along the painter's rays. About 1,150 firs in four uneven forms, kept under the painter's sightline inside the frame.
- **Spruce stand.** 21 modelled spruces (was 11): ten more on the slopes left, right and below the outlook, all outside the painter's view.
- **Oak.** Low dead limb fully modelled (two arms, three stubs) and taken off the painted sky; its loose relief sheet is gone. Limb and trunk contours refitted to the painted edge so no relief front carries sky. Bark bodies run only as far as each contour covers; thin limb ends, about 110 fine twigs and late leaves inside the frame are built and appear off the painter's place.
- **Hero spruce.** Trunk relief 0.46 m thick, half in front; the loose bough relief is gone, replaced by 14 modelled lower boughs that appear off the painter's place.
- **Men.** Contours refitted (no sky at the hem); positions, depths and marks unchanged.
- **Rim.** The break of the outlook wanders up to 0.8 m outward; the walking limit is unchanged.
- **Route 1** now ends 3 m behind the men at (-0.45, -3.3), looking along the painter's sight line: men left, oak right, crescent between.

Not changed: the five marks, the men's and oak's source positions, the opening.

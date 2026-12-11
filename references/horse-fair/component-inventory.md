# The Horse Fair: component inventory

Camera solved from the painting: ground horizon at v = 0.515, vertical field 30° (58° across the 2.08:1 canvas), pitch +0.46°, standing eye 1.60 m. With it the lead Percheron stands 1.75 m at the withers and the handler in the open shirt 1.75 m. Depth of a ground contact: 2.985 / (v − 0.515) m. The procession crosses the frame 8–14 m ahead (−Z), moving left to right; the avenue runs along ±X; the spectators' bank is on the right (+X) and continues behind.

Light: high, from the right and a little beyond the horses (shadows fall left and toward the painter); storm-grey sky, ochre dust. `cast` = [0.55, 0.8, −0.3].

Method: list front, left, right and behind before modelling (front from the canvas, sides and back from the three reviewed studies and `concepts/review.md`), then reconcile to the build. Depths below are as built. Where two reliefs overlap, the one in front stands nearer than the other's bulging front, so it never shows side paint in the opening.

## Front (museum view): 21 painted reliefs, all hand-traced in source u, v (`traces.ts`)

| # | Component | Source u, v | Depth m | Built as |
|---|---|---|---|---|
| 1 | Dark bay, head tossed | 0.05–0.21, 0.39–0.88 | 8.45 | Relief 0.72 m, four legs and tail in the contour; hidden barrel behind |
| 2 | Handler, open shirt, arm raised | 0.18–0.24, 0.51–0.87 | 8.0 | Cloth relief, two legs |
| 3 | Chestnut with plaid blanket | 0.22–0.40, 0.47–0.86 | 8.6 | Relief 0.7 m, legs apart in the contour; hidden barrel |
| 4 | Rearing black horse (anchor `rearing`) | 0.37–0.45, 0.29–0.82 | 10.7 | Relief 0.72 m; hidden barrel |
| 5 | Rider in blue blouse, arm raised | 0.34–0.39, 0.30–0.50 | 10.3 | Cloth relief |
| 6 | Rearing white horse (anchor `white-head`) | 0.40–0.52, 0.34–0.81 | 10.1 | Relief 0.72 m, raised forelegs and both hind legs; hidden barrel |
| 7 | Rider in cap and blue smock | 0.51–0.55, 0.33–0.51 | 11.0 | Cloth relief |
| 8 | Bearded handler on foot | 0.50–0.57, 0.46–0.82 | 10.35 | Cloth relief |
| 9 | Brown horse behind him | 0.55–0.61, 0.39–0.78 | 11.6 | Relief 0.7 m; hidden barrel |
| 10 | White Percheron (head retraced to the ears and muzzle) | 0.54–0.74, 0.40–0.87 | 9.5 | Relief 0.72 m; hidden barrel |
| 11 | Rider in white shirt, from behind | 0.61–0.69, 0.33–0.55 | 9.1 | Cloth relief |
| 12 | Dappled grey lead Percheron (anchor `lead-horse`) | 0.61–0.82, 0.41–0.86 | body 8.95; legs 8.8 / 8.9 / 9.1 / 9.25 | Body relief 0.8 m cut above knees and hocks, four separate leg reliefs 0.2 m thick, so the legs are slender from the side; hidden barrel 1.7 m long in depth |
| 13 | White pair seen from behind | 0.79–0.87, 0.43–0.75 | 12.8 | Relief 0.8 m (quarters) + two sculpted forehands (barrel, neck, head, forelegs) set back along the painter's rays until hidden |
| 14 | Dark horse leaving, rider (anchor `handler`) | 0.87–0.99, 0.43–0.86 | 8.95 / 8.5 | Two reliefs (quarters with hind legs and tail; rider); sculpted barrel, forehand, head and forelegs carried away along the ray, fore hooves where the painted forelegs stand (10.5 m); red lead rope |
| 15 | Far-left grey with two grooms | 0.00–0.08, 0.40–0.73 | 13.8 | One relief; hidden barrel |
| 16 | Second file: grey heads and two riders | 0.20–0.35, 0.38–0.75 | 12.6 | One relief; hidden barrel |
| 17 | Dome of the Salpêtrière (anchor `dome`) | 0.07–0.12, 0.32–0.515 | 125 | Hard relief 10 m deep, drum to the ground, notched around the small rider in blue |
| 18 | Nearest avenue trees, right | crown 0.68–1.00, 0–0.27; trunks 0.82–0.84, 0.95–0.98 | crown 23; trunks 26 and 24 | Foliage relief 6 m deep; two trunk reliefs carried down behind the horses to the ground; trunks continue above the frame with 8 boughs and 24 leaf masses |
| 19 | Avenue crown, middle | 0.36–0.72, 0.07–0.42 | 42 | Foliage relief 9 m deep on three modelled trunks hidden behind the procession |
| 20 | Storm sky, far tree line, hillside spectators | whole upper frame | 160 (wall) | Cleaned original on the far wall |
| 21 | Dust ground with cast shadows | v > 0.52 | 0–160 | Cleaned original on the terrain |

## Left (after the left study): the avenue's open end

| Component | Place x, z | Count | Built as |
|---|---|---|---|
| Horses leaving toward the city | (−12.6, −7.6), (−15.2, −10.2), (−18.2, −6.8) | 3 horses, 1 rider, 1 groom with lead | Sculpted horses in the round (lofted barrel, neck, head; jointed legs with feathering; mane, tail, halter), modelled men |
| Grass verge on our side, 0.42 m | x < −2.8, z > 2 | 1, 700 grass tufts | Terrain rise, instanced seven-blade tufts |
| Seated onlookers facing the avenue, standing dealer | z ≈ 3, x −4.6 … −11.2; (−9.8, 3.9) | 4 + 1 | Modelled figures: top hats, wide hat, cap |
| Verge fence | z 4.7, x −2.6 … −19.4 | 8 posts, 1 rail | Timber |
| Far-side plane trees | (−15.5, −10.6), (−19, −14), (−24, −15.5) | 3 | Modelled trees with bark plates, outside the frame |

## Right (after the right study): bank, steps, the procession going on

| Component | Place x, z | Count | Built as |
|---|---|---|---|
| Spectators' bank, 1.3 m | x 6.4 … 9.45, z −11 … 13 | 1, 900 tufts | Terrain, walkable crest x 8.05–9.2 |
| Timber steps | x 5.95 … 8.35, z −3.0 | 8 treads, 8 log risers, 2 stringers, handrail on 3 posts | Timber |
| Crest rail and standing onlookers | x 9.45; x ≈ 10, z −7.2 … 6.6 | 2 rails, 9 posts, 6 figures | Timber, modelled figures |
| Boy sitting on the slope | (7.3, 1.8) | 1 | Modelled figure |
| Plane trees on the bank and beyond | x 10.6–17.2 | 6 | Modelled trees, flaking bark plates, root flares |
| Procession carrying on to the right | (10.6, −13.2), (12.8, −11.4), handler (9.4, −12.1) | 2 horses, 1 rider, 1 handler, lead rope | Sculpted |

## Behind (after the back study): the rutted carriage lane

| Component | Place x, z | Count | Built as |
|---|---|---|---|
| Rutted lane | x ±0.75, z 1.8 … 20 | 2 ruts (terrain dips 6 cm plus ribbons), 2 puddles | Terrain and draped paths |
| Paddock and tie rail | x 5.2, z 4.2 … 19.5 | 2 rails, 8 posts | Timber |
| Tethered horses, heads to the rail | (3.75, 6.6), (3.8, 9.3) | 2, with tethers | Sculpted grey and chestnut |
| Groom at the rail | (2.6, 5.0) | 1 | Modelled |
| Dealer leading a grey away; ridden bay beyond | (0.9, 12.4), (−0.6, 17.2) | 2 horses, 2 men | Sculpted |
| Hay cart beyond the verge fence | (−5.6, 8.2) | 1 cart (7 floorboards, side boards, 10 stakes, shafts, axle, two 12-spoke wheels), hay load, heap, 40 straws | Modelled |
| Onlookers behind the plane trees | (6.8–8.4, 15.5–18.2) | 3 | Modelled |
| Plane trees | (−9.2, 12.4), (−14.5, 7.6), (6.8, 21.5) | 3 | Modelled |

## Reconciliation (as built)

- Planned vs built: every front item was built. I split the lead Percheron into body and four legs, which wasn't in the first plan. The sides moved to follow the studies: the verge with seated onlookers is on our side of the avenue (+Z) rather than across it, the tie rail joins the paddock rail along the lane, and the steps sit at z −3.0. The second trunk relief (c) is at 24 m and the right crown at 23 m, so the crown is ranked in front of it.
- Counts: 21 front reliefs, 10 hidden body masses, 3 sculpted continuations, 9 sculpted horses in the round off the canvas, 22 modelled figures (3 mounted), 12 modelled plane trees + 5 avenue trunks (3 hidden under the middle crown, 2 continued above the frame), 4 rail runs, 1 stair, 1 cart.
- Dropped: a modelled rein and a halter rope across the canvas (the paint already carries them more finely), and the continuation horses' own hind legs and tails (the painted quarters carry them).
- Kept off the opening: every off-canvas object was checked by projection to lie outside the frame. Modelled continuations are fitted behind their paint (a few hoof vertices of the dark horse and one white horse remain at the outline edge).

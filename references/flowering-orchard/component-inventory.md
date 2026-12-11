# The Flowering Orchard: component inventory

Four-direction method: every direction was counted and its components placed before modelling. Front items come from the museum crop. Left, right and back come from the reviewed studies in `concepts/`. Items marked *inferred* are in no image and are needed to join the views into one place. This file is reconciled to the build in `src/scenes/flowering-orchard/`.

Camera: eye 1.55 m, vertical FOV 52°, pitch −1.23°. The eye-level horizon is at v 0.522, and the grass meets the distant fence at v 0.535. The ground is flat inside the frame, so all depths are ray/ground intersections. Coordinates: +X right, −Z ahead, painter at (0, 0).

## Front (museum crop)

| # | Component | Count as built | Source placement (u, v) | World placement as built |
|---|---|---|---|---|
| F1 | Flowering tree. Trunk tube fitted to the hand-traced contour, splitting at v 0.55 into 7 traced boughs (long diagonal, left limb, centre-left, centre-up, blossom bough, right bough, far-right). Also 5 secondary limbs (pale stem, right-mid, top shoot, two blossom shoots). Each limb is re-centred on its painted stroke at build time. Boughs cut by the frame continue past it. Five roots. | 1 tree, 12 limb tubes | trunk foot 0.808, 0.672 | foot x 1.84, z −8.33. Boughs reach 1.5 m toward / 1.15 m away from the painter, so the crown is about 3 m deep and 5.5 m high |
| F2 | Cream, pink-white and yellow-green bloom and leaf stipple. The canvas's thin painted limbs and twig lines become bark strokes. | 25 k cupped dabs (on-ray strokes plus far-side and beyond-frame puffs), 5.7 k twig and bark segments | hero crown outline, upper canvas | each stroke on its own pixel's ray at the depth of the nearest bough or cluster; each cluster is tied back by a forked twig |
| F3 | Long-handled hay rake: ochre head bar and 13 teeth on the grass, straight handle to the trunk face | 1 | bar 0.704, 0.754 to 0.862, 0.813 | bar from (0.84, −5.73) to (1.23, −4.71) |
| F4 | Prop pole under the right bough, with foot brace and stake | 1 | 0.74, 0.53 to 0.95, 0.63 | foot (3.37, −10.78), top against the right bough |
| F5 | Small blue-green trees left (L1 anchor tree, L2, L3), traced limbs and their own stipple crown | 3 trees, 8.4 k dabs and twigs | feet at u 0.21 / 0.30 / 0.34 | (−2.30, −11.16), (−1.93, −13.67), (−1.87, −16.52) |
| F6 | Dark middle tree behind the trunk (M) | 1 tree, 1.9 k dabs and twigs | foot 0.676, 0.58 | (1.83, −14.42) |
| F7 | Distant pale row before a warm paling fence | 5 small trees, front fence run | band v 0.44–0.535 | trunks (−1.6 … 1.9, −21.5 … −22); warm-red fence at z −27.5 |
| F8 | Pink-white blossom tree low on the right | 1 tree (hidden trunk, 7 limbs), 3.7 k dabs and twigs | 0.86–1.0, 0.38–0.56 | trunk (2.98, −13.21) |
| F9 | Meadow of vertical green and red strokes, white and yellow flowers | 37.5 k blades, 1.4 k flowers in drifts | v > 0.535 | whole enclosure; in-frame blades are short and take the canvas colour |
| F10 | *Inferred:* the painted sky as its own sheet over the far plate. It is the original from the painter's eye and a smoothed painted sky once you step off it. | 1 | v 0–0.44 | on the far-wall cylinder, R 69 m |

## Left (study left-90)

| # | Component | Count as built | Placement |
|---|---|---|---|
| L1 | Old trees near the left shoulder | grid trees, outside the frame | columns x ≈ −2.3 and −6.5 |
| L2 | Rows of smaller blossoming trees running to the fence | part of the 47 grid trees (dark bark, gnarled 3–5 scaffold limbs, leaf and bloom puffs) | x −6.5 to −19.1, rows every 6.2 m with jitter, about 10% gaps |
| L3 | Warm-soil strips between grass | 4 strips each side | z −11.6, −5.4, +0.8, +7.0, outside the frame |
| L4 | Blue paling fence | 1 run | x −21.5 |
| L5 | Poplar windbreak beyond the fence | part of 35 poplars | x ≈ −24 … −25.5 |

## Right (study right-90)

| # | Component | Count as built | Placement |
|---|---|---|---|
| R1 | Near trees on the right shoulder | grid trees, outside the frame | columns x ≈ +1.9 and +6.1 |
| R2 | Open rows of white-flowering trees | part of the 47 grid trees | x +6.1 to +18.7 |
| R3 | Soil strips with white daisy drifts | 4 strips | as L3, mirrored |
| R4 | Blue fence and poplars | 1 run, part of 35 poplars | fence x +21.5, poplars x ≈ +24 … +25.5 |

## Back (study back-180)

| # | Component | Count as built | Placement |
|---|---|---|---|
| B1 | Grassy cart lane with two warm wheel tracks | 1 lane, 2 tracks | x −0.8 … +0.8, z +1 … +12, then a path up the bank |
| B2 | Flowering trees either side of the lane, limbs arching over the track | 3 lane trees (any past z +7 is young: 2.4–3 m, no arch) | grid columns x ≈ −2.3 and +1.9, z +0.5 … +9 |
| B3 | Windbreak of tall poplars closing the lane | part of 35 poplars | z ≈ +22.5 … +24 |
| B4 | *Inferred:* earth bank with a ramp, cane screen (canisse) with withy rails, plank bench facing the orchard, stand with three straw bee skeps. This gives the raised rear viewpoint back over the orchard. | 1 bank, 406 canes, 1 bench, 3 skeps | ramp z 11.8–15.2, top 1.8 m high, x ±7.5, to z 18.4; screen at z ≈ 18.2; bench (−1.9, 16.7); skeps (3.1, 16.9) |

## Joins *(inferred)*

- Fence ring: x ±21.5, z −27.5 … +19.5. Warm-red front run in the painting, blue sides and back. Poplars outside.
- No grid tree stands in the frame or within 3 m of a painted tree, so the rake, pole and trunk can be circled.
- No grid tree stands within 2.4 m of the painter.
- The lane opens out before the bank, so the bank top looks back down the orchard.
- The walk is bounded by the fence.

## Anchors

All five project to their uv from the painter's eye; checked in the viewer's landmark reading.

| id | Belongs to | How | World |
|---|---|---|---|
| trunk | F1 trunk, pale lower bark | painter ray at u 0.790, v 0.607, at the trunk's front surface | (1.66, 0.54, −8.01) |
| fork | F1 long diagonal bough, second elbow | ray at u 0.426, v 0.377, at that bough's depth | (−0.38, 2.25, −7.12) |
| tool | F3 rake head bar | the bar point nearest the ray at u 0.781, v 0.776 | (1.05, 0.07, −5.17) |
| left-tree | F5 L1 crotch | ray at u 0.206, v 0.526, at L1's depth | (−2.34, 1.03, −11.13) |
| blossom | F1 blossom bough stipple | ray at u 0.777, v 0.243, at the nearest cluster's depth | (1.51, 3.30, −7.68) |

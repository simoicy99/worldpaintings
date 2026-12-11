# The Dance Class — component inventory

Edgar Degas, 1874, The Met 1987.47.1. Four-direction inventory written before modelling, then reconciled to the build (last section).

## Camera and room read from the source

- Wall lines (cornice, mirror top, dado rail, poster top) meet near u 1.2, v 0.31, so the eye line is v 0.31 and the left wall runs about 31° to the right of the view axis.
- Eye 1.62 m, vertical field 54°, pitch −11°. The red-bow dancer's shoes (v 0.95) land 2.3 m away, the master's (v 0.70) 4.0 m.
- The far left corner (u 0.745, v 0.125) sits 11.5 m forward. Cornice underside 3.63 m, ceiling 3.9 m.
- Plan: one rectangular hall 7.0 m wide and 15.6 m long, turned 31° to the painter. Room axes below: `s` across from the green wall, `t` out from the tribune wall. Painter stands at s 3.8, t 11.15.

## Front (the painting) — counted

| Group | Count | Depth | Notes |
|---|---|---|---|
| Red-bow dancer at the stand | 1 | 2.3 m | head and bodice, bell tutu, two legs traced separately |
| Music stand with open score | 1 | 2.0–2.3 m | tilted desk, square post, crossed feet |
| Double bass on the floor | 1 | 2.3–2.75 m | body against the piano, neck and scroll toward the stand |
| Piano with pupil seated on it | 1 + 1 | 3.0–4.3 m | dark case against the green wall |
| Pupils behind the red-bow dancer | 2 | 2.8, 3.1 m | blonde with braid; tall brunette biting a nail; one resting foot |
| Pupils under the mirror | 4 | 5.5, 6.5 m | profile dancer with pink sash and raised arm in front; blue sash and two redheads behind |
| Mirror, poster, jib door, dado rail | 1 each | on the green wall | mirror 1.9 m wide, top at 2.89 m |
| Ballet master with cane | 1 + cane | 4.0 m | grey suit, red scarf |
| Pupils behind the master | 2 | 5.4 m | cut by the right edge |
| Tribune crowd | 13 | 8.5–10 m | 2 seated on the low step, 1 on the middle step, 5 at the top front, 5 on the top row (two mothers, red shawl, edge dancer, child) |

Foot heights fix the tribune: low step 0.45 m, middle 0.90 m, top 1.38 m.

## Left (inferred, guided by left-90 study)

- Green wall continues behind the piano toward the entrance: dado rail, skirting, cornice.
- 1 long practice bench with a towel and a fan, 2 framed pictures above it.
- The piano's unseen end, the pupil's legs, the bass body past the frame edge.

## Right (inferred, guided by right-90 study)

- Window wall: 3 tall sash windows with cool daylight, 1 continuous wall barre on brackets.
- 1 pupil stretching at the barre, 1 towel on the barre.
- Tribune continues across the room; 1 stair of 10 risers against the window wall, closed balustrade.
- 1 more pupil on the top row past the frame edge.

## Behind (inferred, guided by back-180 study)

- Entrance wall: 1 double panelled door with architrave, 1 bench, 1 seated pupil tying a shoe, 1 short barre.
- Polished boards continue; 2 gas pendants overhead (one behind the painter, one over the tribune side).
- No second teacher.

## Routes planned

1. Forward between the red-bow dancer and the master to the pupils under the mirror; ends facing the mirror.
2. Right past the master, along the window barre, up the stair to the top row; ends looking back over the class.

## As built — reconciliation

Built in `src/scenes/dance-class/` (`plan.ts`, `paint.ts`, `room.ts`, `traces.ts`, `figures.ts`, `dancers.ts`, `index.ts`).

| Planned | Built | Difference |
|---|---|---|
| Red-bow dancer | 4 traced volumes (head and bodice, tutu, 2 legs) + chignon, bow, flower, petticoat | as planned |
| Music stand | score laid on its true tilted plane from an 18-point trace; board, ledge, post, crossed feet | modelled, not a relief |
| Double bass | 2 traced volumes (body, neck and scroll) + the body past the frame edge | scroll and pegs stay in the traced volume |
| Piano + seated pupil | modelled case, lid, cheeks, panels, candle; pupil traced, skirt and shoe modelled | her legs are tucked, not dangling |
| 2 pupils behind the dancer | 2 traced busts + resting leg, each with modelled tutu and legs | as planned |
| 4 pupils under the mirror | 2 traced groups (3 behind, 1 profile dancer) + 2 tutus, 5 legs | as planned |
| Mirror, poster, jib door, dado | modelled on the oblique wall; mirror glass and poster paper carry the painted image | as planned |
| Master + cane | 2 traced volumes + scarf, coat tail, trouser backs, ferrule | as planned |
| 2 pupils behind master | 1 traced volume + the cut pupil completed as a modelled figure | as planned |
| Tribune crowd of 13 | 5 traced groups standing on 3 modelled steps (0.45, 0.90, 1.38 m) | as planned |
| Left: bench, towel, fan, 2 prints | built | as planned |
| Right: 3 windows, barre, stretching pupil, towel, stair of 10 risers | built, with reveals, sash bars, balusters, 2 handrails | as planned |
| Behind: double door, bench, seated pupil, short barre | built | as planned |
| 2 gas pendants | built | as planned |
| Extra pupils | 5 modelled (barre, bench, top row, edge, waiting) | 2 more than planned (edge, waiting) |

Totals: 20 traced volumes and 4 further traced shapes (score, stand post, stand foot, piano) from 24 hand contours (537 points), 5 jointed modelled pupils, 1 walkable stair and top row.

Anchors: `mirror` on the mirror's top rail at its painted corner; `master` on the master's head; `music` on the score plane; `red-bow` on the bow knot; `desk` on the stand's foot plank. All five project to their measured source points at the opening (checked numerically).

Walls, ceiling, cornice and tribune boards are tiled from clean rectangles of the source paint, so their colour matches the painting; the floor is the kit's projected original.

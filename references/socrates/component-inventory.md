# The Death of Socrates: component inventory

Camera, solved from the painting (src/scenes/socrates/camera.ts): eye 1.55 m, vertical field 32°, pitch −2.63° (eye line at v 0.42). The prison door and the far arch over the stair are the same opening at twice the distance. Their crowns and thresholds meet on that eye line, and their centres vanish at u 0.27, so the passage behind the door is skewed 11.2° to the left while the back wall stays square to the painter. Back-wall courses measure 0.314 m, exactly five courses up to the eye. Ground depth of a contact at row v is 2.70 / (v − 0.42) m.

Light: high on the left and slightly in front of the group, from a barred window in the reverse wall (back study). The window's gridded light patch falls on the floor and seat behind the painter, and the key light points back along the same ray.

## Planned before modelling (four directions)

**Front (museum view).** 13 figures in 9 groups, 1 bed, 3 blocks/steps, 1 lamp stand, 1 cup, 1 ring, 1 chain + shackle, 3 scroll pieces, the back wall, the prison door, and the far arch with 3 painted figures on its stair.

| # | Component | Source u, v | Depth m | Count | Plan |
|---|---|---|---|---|---|
| 1 | Socrates, finger raised (anchor `finger`), linen at the knee (anchor `bed`) | 0.46–0.72, 0.29–0.85 | 5.95 | 1 | Traced cloth relief on the bed edge, foot on the step |
| 2 | Boy in red with the cup | 0.30–0.54, 0.37–0.91 | 5.65 | 1 | Traced relief, legs apart, arm out to the cup |
| 3 | Hemlock cup (anchor `cup`) | 0.51–0.54, 0.445–0.47 | 5.90 | 1 | Own small relief between the two hands |
| 4 | Plato (anchor `plato`) | 0.09–0.33, 0.85 feet | 6.32 | 1 | Traced cloth relief, including the painted feet. Behind it is a sculpted body (seated.ts): bowed head with hair locks, ear, beard and fillet. There are also shoulders, a slate mantle with folds over the back and lap, umber sleeves, and forearms that meet in clasped hands. |
| 5 | Crito on his block | 0.64–0.84, 0.46–0.91 | 5.45 | 1 | Traced cloth relief |
| 6 | Nearer mourners (yellow/blue man, weeping youth) | 0.76–0.96, 0.41–0.87 | 6.28 | 2 | One relief |
| 7 | Farther mourners against the wall | 0.73–1.00, 0.29–0.84 | 7.00 | 5 | One relief, plus a modelled continuation past the frame |
| 8 | Man leaning at the door | 0.28–0.36, 0.33–0.79 | 7.35 | 1 | Relief with a sculpted body (seated.ts): bowed head, umber cloak drape, raised arms with blue and cloak sleeves, joined hands, and shins and feet. The old footprints are kept as blocks. |
| 9 | Bed with bedding, lyre, chain | 0.33–0.77, 0.47–0.89 | 5.97–6.86 | 1 | Modelled frame + bedding relief |
| 10 | Step, Plato's bench (signed L.D), Crito's block with owl | — | 5.8 / 6.06 / 5.19 | 3 | Modelled stone and wood carrying the painted faces |
| 11 | Lamp stand | 0.44–0.50, 0.23–0.57 | 7.2 | 1 | Modelled bronze |
| 12 | Back wall, prison door (anchor `arch`), passage, far arch | — | 7.55 / 15 | 1 | Own painted ashlar wall with the door cut through, skewed vault behind |

**Left (left study, inferred).** Side door into a dark transverse corridor, worn staggered threshold, plain wall. 1 door, 2 threshold steps.
**Right (right study, inferred).** Plain wall with 2 buttress piers, plinth course, 1 three-legged stool.
**Behind (back study, inferred).** Broad high arched recess with a barred window and sloped sill, 1 stone seat with a laid mantle, 1 dark niche.

## As built (reconciled)

| Component | Where (x, z) | Built as |
|---|---|---|
| 9 figure reliefs | 5.45–7.35 m (figures.ts) | Hand-traced outlines (13–63 points each), grown 5 px over the 512-px id map (not the small cup); thickness 0.1–0.88 m |
| Sculpted bodies inside them | sculpt.ts | 10 heads in their hair, bare shoulders of Socrates and the boy, Socrates' linen back, 21 arm/leg limbs. Each sits on its painted ray toward the relief's back, hidden from the eye and round from behind |
| Man in red, past the frame | 3.42, −7.08 | Lathe mantle, chiton, head, raised arm, second arm, feet |
| Bed | 0.25, −6.42 | 4 rails, 6 straps, 4 lathe-turned legs, 2 carved scroll head boards; wood takes the painted paint where seen |
| Step, Plato's bench, Crito's block + lower step + owl panel | 0.64, −6.0 · −1.3, −6.34 · 1.3, −5.47 | Solid boxes in painted-surface material (painted faces, ashlar/wood elsewhere) |
| Lamp stand | −0.22, −7.2 | Tripod with paws, knopped shaft, lathe dish, oil lamp and nozzle, flame, 5-segment smoke |
| Chain and shackle, scrolls, inkpot, stylus, ring | floor and wall | about 50 instanced links, open torus shackle; 2 scrolls with knobs; ring and staple |
| Back wall | z −7.55 | One wall with the door cut out; painted ashlar in the measured courses outside the canvas and behind the figures |
| Passage | x −2.9…−0.9 → −4.4…−2.4, z −7.55…−15 | Skewed elliptical barrel vault, 2 transverse ribs, walkable to z −13.8; far arch painted at its end |
| Left wall, side door | x −4.8, z −0.2…1.7 | Arched reveal 1.15 m deep, 2 threshold steps, left study beyond |
| Right wall | x 4.8 | 2 piers with plinths, plinth course; stool at 4.3, 2.5 |
| Reverse wall | z 4.8 | Arched recess 3.2 m wide, sloped sill, barred window (5 + 3 iron bars, daylight with cypress), stone seat with mantle, dark niche |
| Ceiling | 4.45 m | Slab ceiling, 3 stone beams on 6 corbels. The lamp glow gives them a readable low-light modulation. |
| Floor | whole cell and passage | Painted floor inside the canvas, slabs elsewhere; daylight grid from the window |

Changes from the plan: the side door is a real reveal opening onto the painted left study rather than a modelled corridor. The stair beyond the far arch stays painted on the end wall, 15 m out. Torso volumes under the draped mantles were dropped: there the relief's own back reads better as cloth than an added ellipsoid did.

**Revision.** Socrates' raised arm is now its own thin relief (`socrates-arm`), traced tightly around the elbow and hand. The wall behind it is painted with a blurred fill from the surrounding stone, so a forward walk leaves no hand-shaped patch. The heads in sculpt.ts are built from skull, jaw, brow, nose, ears, hair and beard. Route `through-the-prison-door` ends at (−3.05, −11.0), inside the skewed passage, looking at (−0.95, 1.7, −6.1). From there the arch frames the door-man, the boy and Plato in quarter profile, with the cell and its high window beyond.

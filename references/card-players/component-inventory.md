# The Card Players component inventory

Front records Cézanne's canvas (Met 61.101.1); left, right and rear record the three reviewed studies in `concepts/` and what the build keeps of them. Positions are metres in the plan of [layout.json](layout.json): painter at (0, 0), +X right, -Z ahead.

Camera, fitted to the table before modelling: eye 1.58 m, vertical lens 26.2°, pitch -10.2°. Constraints: the tabletop's front edge (image row 0.712, 0.84 m between u 0.247 and 0.713) at 0.74 m, the cards (0.528, 0.647) on the same top 0.36 m further back, the middle player's eyes at 1.17 m just behind the table, the observer's eyes at 1.64 m at 4.0 m. Result: table front 2.97 m, table back 3.79 m, frame bottom crosses the table legs 0.30 m above the floor (the canvas shows no floor under the table), back wall 4.8 m with the pipe rack at 1.57 m.

## Plan (written before modelling)

| Component | Count | Front (canvas) | Left study | Right study | Rear study | Construction and placement |
| --- | ---: | --- | --- | --- | --- | --- |
| Card table | 1 | Pale grey-blue top, apron, drawer with knob, 2 front + 2 back legs cut by the frame | 0 | 0 | 0 | Modelled 0.84 × 0.82 m, top 0.74 m, drawer box and knob, 4 legs to the floor (inferred below the frame). Anchor `drawer` on the drawer face, `cards` on the top. |
| Cards, folded tobacco paper, clay pipe on the table | 1 spread + 1 + 1 | Centre of the top | 0 | 0 | 0 | Thin card leaves, folded paper, revolved white clay bowl with stem, lying on the modelled top. |
| Left player (brown coat, chestnut hat) | 1 | Profile 3/4 to the right, near forearm and hand on the table, shins between chair and table leg | 0 | 0 | 0 | Traced coat volume seated side-on at x ≈ -0.75, z ≈ -3.35; separate near sleeve + hand; modelled head (brow, nose, beard), revolved hat; legs bent under the table to boots on the floor (inferred). Anchor `left-hat`. |
| Left player's ladder-back chair | 1 | Back post curving to a finial, front leg, side rungs, rush seat edge | 1 spare (left wall) | 1 (edge) | 1 (by the sideboard) | Modelled straw-seat chair under him; the studies' chairs become 3 further chairs, each built once. |
| Middle player (cream jacket, black bowler) | 1 | Frontal, both hands holding cards at the table | 0 | 0 | 0 | Traced torso leaning over the back edge at z ≈ -3.95; modelled head, revolved bowler, forearms + hands forward over the top, legs under the table visible between the legs, chair behind (inferred). Anchor `center-hat`. |
| Right player (blue drapery coat) | 1 | Profile looking left, big blue coat to the frame edge, hand on the table | 0 | Nearest chair from the side | 0 | Traced coat volume (cloth) side-on at x ≈ 0.78, z ≈ -3.35; modelled profile head, revolved hat, sleeve + hand on the top; his chair under the coat; coat back and skirts finished for the right-side walk. |
| Standing observer with pipe | 1 | Hat, face, red scarf, blue smock to the hip (rest hidden) | 0 | 0 | 0 | Traced smock volume at z ≈ -4.3 behind the left player; modelled head, hat, short clay pipe; legs to boots on the floor (inferred). Anchor `pipe`. |
| Wall pipe rack | 1 rack + 4 pipes | 4 hanging pipes, upper middle of the wall | 0 | 0 | 0 | Rail on the back wall at 1.57 m, 4 revolved bowls with stems. |
| Ochre curtain | 1 | Right edge, top to the coat | 0 | 1, at the corner | 1, at the image's left edge | Modelled folded cloth on a rod across the back-right corner, x 0.65 → 2.25 at z -4.6, to the floor. |
| Blue-grey plaster walls | 4 walls | Back wall | Left wall | Right wall | Rear wall | Own wall surfaces: the canvas where the painter saw bare wall, Cézanne's own wall paint elsewhere. Dark skirting from the studies. |
| Tile floor | 1 | Bottom-left corner only | Red tiles | Red tiles | Red tiles | Floor with terracotta tiles in the canvas's floor tone; the canvas paint where it shows. |
| Open door + passage | 1 | 0 | 1 (left wall) | 0 | 0 | Real opening in the left wall with an ajar panelled leaf and a dim passage behind (not walkable). |
| Window | 1 | 0 | 0 | 1 (right wall) | 1 (same window) | Casement in the right wall beside the painter, deep reveal and sill: the key light. |
| Sideboard with jug and bowl | 1 + 2 | 0 | 0 | 0 | 1 | Against the rear wall behind the painter, 2 drawers, 2 doors. |
| Rear doorway with hall glimpse | 1 | 0 | 0 | 0 | 1 | Opening in the rear wall with a short closed hall. |
| Ceiling with beams | 1 | 0 | 0 | 0 | 0 | Inferred plaster ceiling at 3.0 m with timber beams. |

## Study conflicts settled

The left and rear studies each show a spare ladder chair; both are kept but on different walls. The right and rear studies place the curtain at the window wall; the canvas puts it on the back wall at the right, so the build hangs it across the back-right corner and keeps the window on the right wall nearer the painter.

## As built (reconciled)

Every planned component exists once, at the planned place. Differences from the plan:

- **Paint system.** Every mesh projects the canvas from the painter's eye and turns to its own lit paint as the walker leaves that line. Three maps built from the geometry decide what keeps the canvas:
  - a depth buffer from the painter, so nothing carries the paint of what hid it;
  - an owner map of the traced contours (players 1–4, table 5, curtain 6), so a skull or hat crown that reaches past its painted edge never takes the wall with it;
  - an inpainted plate of the canvas with every object lifted out (push-pull), carrying the hidden wall, floor and curtain behind the figures.
- **Off the canvas.** Walls take soft dabs of Cézanne's own wall scattered from clean patches of the canvas, with no mirrored tiling. The curtain takes its ochre folds the same way. The floor has terracotta tiles in a slanted touch.
- **Figures.** Coats, jacket, sleeves and smock are traced solids along the painter's rays: fronts bulge, backs are finished, colours are pushed from the seen paint into the hidden parts.
  - Heads are a traced painted face on a whole skull. The skull reaches up into the hat and carries ears, a nose and a neck, with brow shadow, cheeks and a moustache where he wears one. This replaces the planned "modelled brow, nose, beard" sculpt.
  - The middle player's forearms are two round sleeves fitted column by column to the painted band, with hands and fingers around the cards. The left and right players' far hands are jointed palms with fingers.
  - Hats are lathe-turned felts and a bowler, seated on the painted brims.
  - Legs and boots are bent limbs under the table.
- **Chairs.** The left player's ladder-back is built on the painted post, front leg and rungs. The other two players' chairs and two spare study chairs (left wall, rear wall) are built once each; a fourth stands in the rear hall.
- **Room.** The left door leaf swings into a closed 1.25 m passage. The casement shows the right study's garden. The rear doorway opens into a 1.9 m hall with a chair, a stand and a pitcher. The ceiling has sagging beams and a main beam. The passage and hall are not walkable (outside the walk bounds).
- **Anchors** are marked on the built meshes: `pipe` on the observer's clay stem, `left-hat` and `center-hat` on the lathe hats, `cards` on the fanned cards, `drawer` on the drawer face.
- **Known limit.** Wall areas the painter never saw directly behind the figures are filled smoothly from the surrounding paint. Walking around, they read as softer, slightly paler halos than Cézanne's brushed wall.

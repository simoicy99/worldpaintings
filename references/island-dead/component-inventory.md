# Island of the Dead: component inventory

Front records Böcklin's panel. Left, right and rear record the three reviewed studies in `concepts/` and what the build takes from them. Positions are metres in the plan of [layout.json](layout.json): +X right, -Z ahead of the painter, water at y = 0.

Camera chosen from the panel: the standing figure's head sits on the sea horizon, so the painter's eye is one standing figure above the water, 2.0 m (a 0.4 m quay plus 1.6 m). Vertical field 50°, pitched up 15.0° so the horizon falls at v 0.788. Depths follow from where each object meets the water. Planned: boat 17 m, outer rocks 25 m, stair pier 33 m, cove quay 40 m, grove 44 to 58 m. As built: boat 19.5 m (its waterline at v 0.906), pier 26 m, quay 40 m, grove 43 to 53 m.

The counts by direction were written before modelling. The last column was reconciled to the build afterwards (`src/scenes/island-dead/`).

| Component | Unique | Front | Left | Right | Rear | As built |
| --- | ---: | --- | --- | --- | --- | --- |
| Boat `boat` | 1 | 1, stern toward us, u 0.385 to 0.465 | 0 | 1 far, by the inlet (not kept) | 0 | 1 solid hull 4.2 m long at 19.5 m: outer and inner shell, gunwales, transom rail, stem, 3 thwarts, floorboards. One traced paint (`BOAT`) on every part. `boat` is marked on the hull. |
| White standing figure `figure` | 1 | 1, u 0.421 to 0.436, head at v 0.787 | 0 | 1 far (not kept) | 0 | 1 lathed draped figure with folds and a bowed head, standing in the boat. `figure` is marked on it. |
| Rower | 1 | 1, seated, back to us | 0 | 0 | 0 | 1: cloak, head, arms, legs, on the stern thwart |
| Draped coffin with garland | 1 | 1 across the bow | 0 | 0 | 0 | 1: box, drape and a garland torus |
| Oars | 2 | 1 visible to the left, 1 inferred | 0 | 0 | 0 | 2 modelled. The painted port oar is erased from the plate and taken onto the modelled one. |
| Left crags `left-rock` | 3 masses | front crag, tall block behind the wall, dark rear crag | sheer inner face (study) | 0 | 0 | 3 traced reliefs: front crag 25.8 m, 9 m thick, hard; upper crag 29 m; rear crag 30.2 m. Each has a fitted rock back, and a hidden core fills the island behind them. |
| Left outer boulders | about 7 | u 0.07 to 0.30 at the waterline | 3 in the study foreground | 0 | 2 beside the quay | 1 rounded relief of the boulder band at 23.6 m, with a fitted back. Plus 10 low stones at the painter's quay and mole. |
| White retaining wall `left-wall` | 1 wall, 1 lower block | u 0.195 to 0.272, v 0.478 to 0.66 | wall with 2 dark openings (study) | 0 | 0 | 1 hard relief at 27.3 m, 3.2 m thick. `left-wall` is marked on it. |
| Stair pier | 1 | masonry courses u 0.26 to 0.30 down to the water | hewn landing with 4 steps (study) | 0 | 0 | 1 hard relief at 26 m. Its modelled steps were dropped because they showed in the opening. |
| Cypresses `cypress` | 9 visible, about 5 inferred behind | tips from u 0.365 to 0.622; tallest at u 0.542, v 0.035 | 5 above the landing | about 9 along the stair | 5 tiny on the far shore | 9 traced foliage reliefs (CY1 to CY8 and CY1B) at 43 to 50 m, on a grove mass at 53 m with hidden ground. `cypress` is marked on CY5. Plus 6 modelled cypresses with trunks and bare limbs on the painter's islet, and 7 cone cypresses on the far shore. |
| Cove slope and quay wall | 1 slope, 1 wall, 1 small statue | wall u 0.535 to 0.615, v 0.755 to 0.80 | landing wall continues | curving parapet (study) | 0 | Cove slope relief at 34 m with a fitted back. Quay wall and statue relief at 40 m, with a painted footing down to the water. |
| Right crag `right-rock` | 2 masses | lit crag with the tomb front; dark rear shoulder | 0 | rock walls either side of the stair | 1 at the right edge | 1 hard relief at 31 m, 12 m thick, with a fitted back and a hidden core. The rear shoulder is taken into it (a separate trace overlapped the crag). |
| Tomb door `door` | 1 door, 1 inferred second opening | red lintel and jambs, u 0.752 to 0.785 | 0 | 1 small doorway across the inlet | 0 | Modelled at 29.8 m: dark recessed panel, lintel, jambs, sill and 2 pilasters, all carrying the door's paint. `door` is marked on the panel. The second opening is on the painter's own left rock instead. |
| White terrace under the door | 1 | u 0.715 to 0.80, v 0.63 to 0.68 | 0 | 0 | 0 | 1 painted slab, 1.9 m deep, at 29.3 m |
| Flowering shrub | 1 in the panel | u 0.655 to 0.72 on the right rocks | 1 on the landing | 3 by the stair | 1 at the left edge | 1 foliage relief at 28.6 m. Plus 4 modelled flowering shrubs on the islet: over the first flight, above the landing, by the rear rocks, and beside the jetty. |
| Right outer boulders | about 9 | u 0.60 to 0.80 at the waterline | 0 | 0 | 0 | 1 rounded relief at 25 m, 5 m thick, with a fitted back |
| Painter's footing | 0 in the panel (below the frame) | water only | water | parapet and stair (study) | stone quay with 2 bollards, low jetty | Paved quay. Mole with an iron ring. Jetty with 3 bollards. Left red rock with a cut tomb door, steps and a second opening. An 11-step flight, a landing, then 8 steps to a parapeted lookout terrace 4.2 m up, with a bench and an urn. Rock masses RK2 to RK4. None of it is above the opening frame's lower edge. |
| Far shore | 0 | 0 | 0 | 0 | indigo shore, 1 pale house, cypresses | Low ridge at 190 m (from 60° to 300°), 1 pale villa, 7 cone cypresses, all outside the painter's frame |
| Water | 1 | still, dark, ochre reflections under both crags | ripples with ochre light | still water in the gap | open lake, faint sky reflections | Inside the frame: the panel's own water. Outside it: a transparent ring with a grazing sky sheen and faint ripples. |
| Sky | 1 | night blue, darker at the top | same | same | same | The scene's own dome (r 220). Inside the frame it shows the panel's sky with the island inpainted out. Outside, it is a gradient built from the panel's edge columns, so the studies' repeated figures never appear behind the walker. |

Inferred, not in any view: the far side of the island, the second oar, the inside of the tomb, the top of the grove's ground. As built, the island's far sides are rock bodies fitted inside each crag's silhouette. Three hidden cores (left, cove, right) fill the island between the faces. Every triangle of a core that the painter could see is dropped, so none of it shows in the opening.

## Study conflicts settled before modelling

- The left and right studies stand the viewer inside the cove, on the island. The panel fixes the painter out on the water, 25 m short of the nearest rock. The build keeps the panel. The studies are not shown as far paint: the scene's sky dome covers the kit's far wall in every direction. Their near features (landing steps, parapet, bollards, cypress stair) went into the painter's own islet: the stair and lookout come from the right study, the tomb door and rock from the left study.
- The left and right studies each repeat the boat and figure in the distance. The build has one boat, ahead, and no other figure.
- The rear study gives the footing: a stone quay with bollards and a low jetty. That is what the painter stands on.

## Weathering revision (browser inspection)

- Islet stone, quay, steps and rocks share a world-space pigment pass (`pigment.ts`): ochre against olive-grey mottling, vertical tool and weathering streaks, pitting, a stained wet foot, a warmer dry top. Masonry vertices are roughened by about 1.6 cm so block edges are no longer ruled. Overall value stays dim.
- Tomb door gains plinths, capitals, a grooved frieze, dentils, a stepped cornice, inner reveals and a threshold. A plain stone bench (slab on two block supports) stands against the rock beside the tomb steps. No torches: none is attested for the painting.
- Water outside the frame: shaded ripples (long crests with fine chop), and the reflected sky and warm rock masses (the left islet rock, the stair rocks and both far crags) as broken, wavering bars.
- Sky outside the frame: faint drifting cloud bands and a low afterglow on the side the light comes from, faded out toward the panel so the registered view keeps its plate.
- Shore: three layers (far blue range at 208 m, ridge at 190 m, a low dark shore with small cypresses at 128 m) under a thin horizon haze at 200 m. Nothing inside the frame changed.

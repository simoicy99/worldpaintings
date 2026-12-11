# View of Toledo: component inventory

Camera read from the painting: vertical field 50°, pitch +4° (eye level falls at v = 0.575, on the bridge deck), eye 1.65 m. The painter stands on a track cut into the right bank of the Tagus, 22.5 m above the water. Ahead (−Z) the bank falls to the river; the river comes from under the bridge, opens into the pool at the mills and passes the painter on the left (−X). The hill of the track rises behind and to the right (+Z, +X). The world is about 0.63 of true size, the scale at which one level river passes through both the painted pool and the painted bridge piers. Depths are forward metres from the painter.

The table below was written before modelling. The "As built" column reconciles it with `src/scenes/toledo/index.ts`; the plan for each direction follows the same pattern. The walkable plan is in `layout.json`.

## Front (museum view)

| # | Component | Source u, v | Planned depth | Planned build | As built |
|---|---|---|---|---|---|
| 1 | Grass tussocks on the near spur | 0.38–0.76, 0.82–1.00 | 7–11 | 3 clumps, traced reliefs with modelled blades | 2 traced foliage reliefs (great tussock at 9.1 m, 1.1 m thick; small at 9.6 m, 0.7 m thick) with 760 + 420 modelled blades fanning out behind; 1 instanced field of up to 760 painted grass tufts on the spur (invisible from the painter's eye, grass when walking). The third clump stayed in the spur paint. |
| 2 | Pale signed rock ledge | 0.76–0.97, 0.90–0.97 | 10 | Traced relief on a modelled slab | 1 modelled slab whose top is the traced ledge outline laid on a level at 10.2 m (centre (3.0, −10.2)), sides down into the ground, 3 broken fragments and loose blocks; the canvas paint sits on its top. |
| 3 | Foreground thicket | 0.03–0.34, 0.78–1.00 | 11–17 | 3 crowns, 4 stems | 3 traced foliage masses at 13.6, 12.2 and 10.8 m (2.4 m thick, overlapping seams), flower sprays on their backs, 4 free modelled stems. |
| 4 | Dark tree on the near bank | 0.59–0.72, 0.61–0.85 | 40 | Traced crown, modelled trunk | Moved to its ground depth, 79.5 m on the gorge side: traced crown (7 m thick), painted modelled trunk and boughs, back leaf masses. |
| 5 | River rock | 0.36–0.48, 0.79–0.84 | 110 | Traced relief on a boulder | 1 rounded relief boulder in the river, 7.5 m thick. |
| 6 | Mills, weir and pool | 0.36–0.58, 0.81–0.90 | 82–95 | 2 mills, 1 hut, 1 weir | 2 mills and 1 hut as solid gabled prisms at 92–97 m with modelled wheels and spokes; weir sill and white spill; pool water sheet at river level carrying the paint (anchor river); downstream water ribbon follows the river past the painter's left. |
| 7 | Green hill with its trees | 0.40–1.00, 0.50–0.78 | 130–260 | Terrain; 6 trees | Analytic terrain dome; 5 trees (west, east, tall poplar, middle, right), each a traced crown with modelled trunk and boughs. |
| 8 | Fence and road with walkers | 0.70–0.93, 0.65–0.76 | 150–175 | Rail and posts; road paint | Modelled fence posts and rails; road and tiny walkers stay paint. |
| 9 | Ochre bank, house and terrace | 0.00–0.38, 0.60–0.80 | 120–180 | Modelled house | Terrain; 1 farmhouse prism at 138 m. |
| 10 | Alcántara bridge | 0.25–0.44, 0.54–0.66 | 290 | Open arches, pier, tower | 1 solid prism at 315 m, 9 m deep, arches open from below, cutwater on the pier, dark gate passage (anchor bridge). |
| 11 | Towers and wall climbing to the city | 0.44–0.59, 0.43–0.62 | 300–430 | 5 towers joined by a wall | Tower group prism at 300 m (18 m deep) and a continuous wall prism whose depth climbs 312 → 336 → 368 → 430 m to the city. |
| 12 | Castle of San Servando | 0.10–0.20, 0.46–0.52 | 420 | Towers and curtain | Castle prism at 405 m (12 m deep) with rear tower blocks on its hill dome (anchor hill). |
| 13 | Cathedral spire | 0.66–0.70, 0.30–0.41 | 540 | Octagonal tower and spire | Modelled at 500 m: four octagonal stages with cornices, 8 pinnacles per stage, needle spire (anchor spire). |
| 14 | Alcázar | 0.80–0.92, 0.30–0.37 | 520 | Block with corner towers | Modelled at 520 m: four wings round a court, three front towers, rear towers, belfry (anchor palace). |
| 15 | City on the ridge | 0.58–1.00, 0.34–0.54 | 440–560 | 4 traced masses | 3 traced hard reliefs: lower town 368 m (35 m deep), west quarter 450 m (45 m), high town 465 m (70 m), on a 90 m terrain dome. |
| — | Storm sky, far blue hills, valley roads | upper half | 900 | Painted field | Unchanged: kit sky and canvas paint. |

## Left (−X)

Planned: track descending toward the bridge with a stepped parapet, 1 olive, 3 boulders; far bridge, castle and river from the study.

As built: the main track continues 27 m left, curving forward and down, with a dry-stone rubble parapet (two courses and coping) on the gorge side; 1 muleteer leading a donkey toward the painter at (−13.5, 1.0); 2 olives on the uphill bank ((−12.5, 4.2), (−17.5, 6.2)); 1 cypress at (−21.5, 8.5); bank scrub masses; instanced olive groves (up to 320 trees, 36–266 m out, greyed with distance) on the far slopes; scrub, broom and weathered limestone outcrops scattered 30–270 m out; the river ribbon below. The far-hills ring was removed once the left study stopped repeating the bridge and city. The study's city edge remains at the adjacent frame edge only.

## Right (+X)

Planned: track climbing along the bank, parapet on the river side, wet crag uphill, 3 cypresses, rock slabs.

As built: the main track rises 27 m right (slope 0.1) with a rubble parapet on the gorge side; a rock crag of squared, cracked, moss-streaked boulders along its uphill side and on the plateau above; 3 cypresses ((9.5, 6.8), (13.5, 8.2), (18.5, 7.0)) with tufted spray masses; 1 olive at the track end (23, 8.5); off-frame land laid low (see below).

## Behind (+Z)

Planned: steps up the crag to a walled lookout, 2 olives, boulders, the track continuing above the next river bend.

As built: a rear track 2.1 m wide runs 19.5 m back along the shoulder (descending 0.13/m), with a river-side parapet; the shoulder falls to an open river bend with no skyline (review constraint), the hills ring low on the horizon. At z 5.2 a three-flight stair of stone treads with rock kerbs climbs the crag to a round paved lookout bastion at (6.4, 12.0), r 2.6, floor 4.6 m above the track: 28-segment crenellated rubble parapet, lower on the city side, opening at the stair head; a stone bench; a wayside cross outside at (6.5, 16.1). 2 olives ((−7.5, 14.5), (10.5, 14.2)); 1 cypress at (3.5, 15.5); plateau boulders. The crag plateau rounds to a brow about 14 m in and falls away behind the lookout. The stair treads are worn, jointed blocks with rounded nosings, set high enough to hide the slope between them. The crag and kerb boulders are faceted, bedded limestone.

## Anchors

| id | u, v | Attached to | Measured in the build |
|---|---|---|---|
| spire | 0.693, 0.333 | Cathedral spire | 0.6927, 0.3333 at 500 m |
| palace | 0.845, 0.329 | Front face of the Alcázar | 0.8453, 0.3291 at 520 m |
| bridge | 0.290, 0.579 | Gate tower at the bridge end | 0.2902, 0.5788 at 315 m |
| river | 0.474, 0.817 | Pool at the mills | 0.4743, 0.8170 at 109 m |
| hill | 0.115, 0.476 | Castle walls on the far left ridge | 0.1150, 0.4764 at 405 m |

**Off-frame land (as built, revision).** More than about 25° off the painter's line and past 38–70 m, the terrain sits under a sight line. That line dips just below eye level over the near slopes, then rises in a gentle roll to 1.4° under the painted horizon (8.0° up) by about 420 m. Higher ground is flattened to 18% of its height above the line. Beyond 170–360 m, low ground is lifted onto the line. The engine therefore paints the studies' own far country on the ground right up to their skies. That removes the flat grass square and the hard edge against the sky. Inside the frame, nothing changed (the opening is pixel-identical).

# The Gulf Stream: component inventory (as built)

Four-direction method: what each direction shows (museum front, three reviewed studies), what is modelled,
painted far field or inferred, reconciled with the build in `src/scenes/gulf-stream/`.

## Camera (solved from the source)
- Horizon v = 0.226, vertical field 36 deg, pitch -10.1 deg (`calib.ts`).
- Hull fitted by curve distance to the traced near gunwale, far rail and transom outline (6.0 m sloop, 2.28 m beam):
  eye 2.76 m above mean sea, boat centre 9.7 m ahead, bow away-left (yaw 55 deg), heel 15 deg toward the painter, trim 4 deg by the head.
  A thin-plate warp in image space at constant depth pins the 3D hull to the painted outline (`hullWarp`, max shift 0.032 of the frame).
- The atelier terrain is the open sea itself (long 30 m swell plus chop); the painter stands 1.6 m above its crest.
- All five landmarks are hit on real geometry by the painter's rays; the capture measured them at 0.0 to 0.1 painting pixels.

## Sea surface (scene-local overlay, `sea.ts`)
The shared shell lays the near ground as a small flat disc of the floor colour and hands straight to the painted
far-field sea, so stepped forward and off the axis the handover read as an unmoving teal floor under broken whitecaps,
and on axis the original's right frame edge cut the sea horizon. `buildSea` lays a source-independent rolling water skin
(a 95 m polar disc, finer near the painter, following the real swell height `sea(x,z)`) over the near and middle sea all
round, so the flat floor is never seen and the near/far transition is gradual and continuous in every direction.
- Its own fragment shader (an extension of the kit material, `customProgramCacheKey 'gulf-stream-sea'`): broad swell of
  several wavelengths; turquoise (`#2f8f83`) rolling up the ridges over deep green-teal troughs (`#0f3a3c`); white foam
  (`#dde7df`) on the high crests and along long irregular slanted wakes; a Lambert term from the picture's light.
- Atmospheric fade (`uSeaFade` 26→94 m): with distance the waves shrink, the foam thins and the colour drifts to a muted
  grey-teal horizon tone (`#4f6b69`); its alpha melts to zero over the last ~32 m so it hands over to Homer's painted sea
  without a seam.
- It reads nothing from the original and blocks nothing. Transparent, `renderOrder -1` with a slight polygon offset so it
  sits just proud of the shell's near disc and under the modelled volumes. The sloop, man, sharks and swash crests keep
  their painter-projected paint and float over it exactly as before; access and the jump along the crest ridge are unchanged.

## Front (museum crop)
| item | count | as built |
|---|---|---|
| dismasted sloop: lofted open hull shell (19 stations), raked transom, planked deck, bulwarks, rail caps, stanchions, keel | 1 | modelled (`boat.ts`); foredeck walkable |
| green transom face and name board | 2 | modelled; `bow` landmark on the transom's raised right lip |
| broken bowsprit with splinters and gammon lashing; stem bitts and windlass bar; mast stump with splinters, lashings, halyard coil | 3 groups | modelled |
| companionway coaming with dark well and ladder; displaced hatch cover on runners | 2 | modelled; `hatch` landmark on the coaming rim |
| open hold: walls, floor, cane cargo | 1 | modelled as a real void with 9 stalks inside |
| torn sail heap on the far side deck | 4 lumps, 1 spread, 1 drape | folded cloth masses beside the coaming, a flat walkable spread with a rolled edge on the far foredeck, a drape over the far rail |
| sugar-cane runs spilling across the near deck | 7 | modelled jointed stalks |
| ropes: two bow lines trailing to the painted sea, main-sheet coil, deadeye, gourd | 5 | modelled |
| reclining survivor | 1 | one continuous posed body (`man.ts`, asset `public/art/gulf-stream/survivor.*` baked by `references/gulf-stream/survivor/bake_survivor.py`): CC0 MakeHuman base body shaped male (breasts taken back, broad shoulders and deltoids, slim hips, thick neck) and posed by frame-aligned bones and two-bone IK exactly onto the painted hands and ankles (clavicles, scapulae, articulated arms, palms and fingers, feet carried by the same skin); the shared CC0 head topology (`public/art/portrait/heads.bin`, youth positions only, no portrait paint) re-shaped with broader alae, fuller lips, square jaw, its own ears, eye sockets and eyeballs, a stippled close-cropped hairline; trousers from the base mesh's tights, loosened and torn below the knee; a pale rag down the sternum. World-specific pigment (umber skin, warmer extremities, paler palms and soles); shader adds the sea's cool teal bounce and the overcast's warm fill; original exactly at the painter's eye; `head` landmark |
| sharks A (alongside), B (open jaws, teeth), C (fin), D (rolling, pale belly, raised tail), E (fin) | 5 | modelled bodies with fins at their water depths (`sharks.ts`); `fin` landmark on B's dorsal |
| faint submerged sharks lower left | 2 | left in the painted sea (under water) |
| distant ship at the left horizon, birds, weed patches, white crest | ~10 | painted far field / sea paint |
| waterspout at the right horizon | 1 | rounded relief at 600 m on the painted bearing (`far.ts`); `spout` landmark |

## Left (study left-90)
Rows of teal swells, a tiny sail low on the far left (kept: it is not the front's ship bearing), a gunwale corner bottom right
(below the used band). Near feature: the port flank of the crest under the painter falling into the swell.

## Right (study right-90)
Aft-quarter hull and sail heap at its left edge and a second waterspout at its right. Both are filled from the study's own
sky and sea at run time (`cleanStudies`: the spout bridged row by row, the hull mirrored in from the sea beside it), so the
only spout in the world is the front one and no second sloop floats in the far field. Near features:
the crest's ridge leaving to the right past shark D's raised tail, the boil at the starboard quarter.

## Behind (study back-180)
Deep swell and white crests; a rail/deck fragment below the used band; a third spout at the left, bridged out the same way.
Near features: the back of the crest under the painter falling away into the swell.

## Inferred (not in the painting, honest continuations)
| item | count | as built |
|---|---|---|
| the swell crest under the painter | 1 | `swash.ts`: the walk footing drawn as the sea itself, 2.65 m x 2.55 m flat-topped crest at 1.16 m (water a finger's depth under the feet) |
| rail-less ridge of the crest, out of the frame to the right | 3 spans | 1.2 m across its top, smooth shoulder and long concave flank into the open sea, white water only where the shoulder curls |
| heaped boil against the starboard quarter | 1 | top 0.5 m above mean sea, 0.4 m off the transom corner |
| lower crest along the hidden starboard side | 3 spans | 1.1 m across, more than 0.5 m from the hull |
| surge of green water up the hull to the far rail | 1 | 1.0 m wide, 18 deg |
| sheet of broken water spilling over the far rail onto the foredeck | 1 | 1.0 m wide, rail to deck |
| foredeck landing between the companionway and the mast stump | 1 | about 1.5 m across, 0.9 m2 clear of the coaming, mast and bulwarks |

Walk heights, extents and both routes are unchanged (`walk.ts`); only what stands there changed. The crests are never raised inside
the sloop's deck footprint, use the open sea's own water shader (`sea.ts`, darkened to the painted sea's tone at their foot) and
show the original exactly at the painter's eye. The former planks, stanchions, hand lines, raft, cask, oars, canvas and loose
planks are gone.

## Paint on hidden surfaces
`paintToward` (`geo.ts`) flags a vertex for the painter's projected paint only if it faces the painter AND a depth buffer rendered
from his eye over this world's own modelled solids shows it unoccluded. Surfaces he could not see (deck behind the coaming and
under the man, the far side of the sail heap, the hold behind the cane) keep their own lit, grained colour instead of fragments of
shark, man or coaming. The opening is unchanged (every surface the painter sees keeps the original).

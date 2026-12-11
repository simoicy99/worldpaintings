# The Gulf Stream: component inventory (as built)

Four-direction method: what each direction shows (museum front, three reviewed studies), what is modelled,
painted far field or inferred, reconciled with the build in `src/scenes/gulf-stream/`.

## Camera (solved from the source)
- Horizon v = 0.226, vertical field 36 deg, pitch -10.1 deg (`calib.ts`).
- Hull fitted by curve distance to the traced near gunwale, far rail and transom outline (6.0 m sloop, 2.28 m beam):
  eye 2.76 m above mean sea, boat centre 9.7 m ahead, bow away-left (yaw 55 deg), heel 15 deg toward the painter, trim 4 deg by the head.
  A thin-plate warp in image space at constant depth pins the 3D hull to the painted outline (`hullWarp`, max shift 0.032 of the frame).
- The atelier terrain is the open sea itself (long 30 m swell plus chop); the painter stands 1.6 m above a raft on its crest.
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
  sits just proud of the shell's near disc and under the modelled volumes. The sloop, man, sharks, raft and flotsam keep
  their painter-projected paint and float over it exactly as before; access and the jump across the spar bridge are unchanged.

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
| reclining man | 1 | sculpted (`man.ts`): shaped torso, muscled arms and legs, creased torn trousers, head with brow, nose, lips, ears, hair; `head` landmark |
| sharks A (alongside), B (open jaws, teeth), C (fin), D (rolling, pale belly, raised tail), E (fin) | 5 | modelled bodies with fins at their water depths (`sharks.ts`); `fin` landmark on B's dorsal |
| faint submerged sharks lower left | 2 | left in the painted sea (under water) |
| distant ship at the left horizon, birds, weed patches, white crest | ~10 | painted far field / sea paint |
| waterspout at the right horizon | 1 | rounded relief at 600 m on the painted bearing (`far.ts`); `spout` landmark |

## Left (study left-90)
Rows of teal swells, a tiny sail low on the far left (kept: it is not the front's ship bearing), a gunwale corner bottom right
(below the used band). Near feature: the raft's port side with the jutting broken gaff and its jaws, and a floating plank.

## Right (study right-90)
Aft-quarter hull and sail heap at its left edge and a second waterspout at its right. Both are filled from the study's own
sky and sea at run time (`cleanStudies`: the spout bridged row by row, the hull mirrored in from the sea beside it), so the
only spout in the world is the front one and no second sloop floats in the far field. Near features: the spar bridge
leaving the raft to the right past shark D's raised tail, the aft-quarter pad, a floating plank.

## Behind (study back-180)
Deep swell and white crests; a rail/deck fragment below the used band; a third spout at the left, bridged out the same way.
Near features: raft stern with the cask, coiled halyard, canvas windbreak on two oars and the sea-anchor line streaming astern.

## Inferred (not in the painting, honest continuations)
| item | count | as built |
|---|---|---|
| painter's raft: five spars under hatch boards, lashings, cask with hoops, halyard coil, broken gaff, canvas on two oars, sea-anchor line | 1 | `flotsam.ts`, 2.65 m x 2.55 m at 1.16 m |
| spar bridge: topmast and boom logs under boards, hand line on oar stanchions | 3 spans | 1.2 m clear, raft to pad, out of the frame to the right |
| aft-quarter pad: four spars, boards, rope fenders, a line to the sloop's quarter | 1 | 1.7 m across at 0.5 m, 0.4 m off the transom corner |
| starboard outrigger along the hidden side | 3 spans | 1.1 m clear, more than 0.5 m from the hull |
| cleated boarding ladder to the far rail | 1 | 1.0 m wide, 18 deg |
| boarding plank over the far rail onto the foredeck | 1 | 1.0 m wide, cleated, rail to deck |
| foredeck landing between the companionway and the mast stump | 1 | about 1.5 m across, 0.9 m2 clear of the coaming, mast and bulwarks |
| loose planks on the swell | 4 | floating wreckage |

Flotsam inside the frame (the pad and the outrigger's near end) uses a material that shows the original exactly at
the painter's eye and its own wood elsewhere, so the painting is unchanged from the start pose. No point of the sea is
walkable; the aft deck stays the man's.

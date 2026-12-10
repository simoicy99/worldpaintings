# Hiroshige component inventory

Front counts are read from the print. Left, right and rear are design budgets taken from the three generated studies in `concepts/` and the single plan in `overhead.txt`; "built" is what `src/scenes/hiroshige` constructs. Nothing has been filled in from live captures yet: the last column is for the coordinator's review.

| Component / id | Unique in world | Front | Left | Right | Rear | Placement, size, colour | Basis | Render check |
| --- | ---: | --- | --- | --- | --- | --- | --- | --- |
| Shin-Ōhashi bridge `bridge` | 1 | Deck, both rails, 6–7 bents | Edo end, giboshi posts | Far half receding | 0 | 65.6 m, 3.8 m between rails, crown 5.6 m; deck `#eccb9a`, rails salmon, timber grey-brown, key lines | Print; far half extrapolated | pending |
| Trestle bents `bridge:timber` | 18 bents, 54 posts | ~6 bents | 2–3 | rest | 0 | Every 3.6 m, 3 posts, cap, 2 nuki ties, X braces across and along; collar and wet band at the tide line; rings on the water | Print | pending |
| Bridge walkers `figure:*` | 7 people in 5 groups | 7 | 0–2 | 0–3 | 0 | Parasol pair (2 dark parasols; purple/red, green/red), straw-hat man in black, trio under one straw umbrella, runner under a straw mat | Print | pending |
| Raft and poler `raft` | 1 raft (3 lashed sections, 21 logs), 1 person | 1 | 1 (study shows it upriver) | 0 | 0 | 16 m, 42–46 m out; buff logs, straw cape and hat, pole | Print | pending |
| Atake shore `atake`, `tree-masses` | 1 shore; ~35 sheds; ~700 tree volumes in all | Dark crowned mass rising to the left, pale shed band | Continues upriver | Continues downriver, 4 willows | 0 | Shore line s 65.6; tree tops 7.7 m at the anchor to ~26 m upstream; flat grey-blues | Print silhouette; sheds from left study | pending |
| River `water` | 1 | Celadon with Prussian-blue bokashi at the foot | Same surface | Same surface | 0 | 66 m wide, deep blue under the Edo quay following the print's lower edge, bridge shadow | Print; studies | pending |
| Lookout `lookout` | 1 stage, 1 stair | 0 (rail stays below the frame) | Stair | Rail, eave post | Roofed rear, bench, bell | Floor 10.4 m, 6 × 6 m, stair 9 m long to the quay | Required by the measured eye height; "elevated landing" of the studies | pending |
| Edo quay `river-and-banks` | 1 ground, 1 wall, 1 wheel-guard | 0 | Bridgehead plaza | Wall receding downstream | Plaza | Wet earth with puddles, coursed stone wall 4.8 m | Right and back studies | pending |
| Boat ramp `boat-ramp` | 1 ramp, 1 landing, 1 boat | 0 | 1 | 0 | 0 (study places it by the bridgehead) | Upstream of the bridge, 4.8 → 0.65 m, piles and braces | Back study | pending |
| Waiting shelter | 1, 2 seated people | 0 | 1 | 0 | 0–1 | Open-fronted plank hut by the bridgehead | Back study | pending |
| Edo houses `edo-town` | 6 near houses, 2 storehouses, 1 gate, ~150 background houses, 1 fire tower | 0 | Row behind the plaza | Quay-front row | Rows and street | Dark timber, plaster storehouses, grey tile roofs, lattice and curtain fronts on the near six | Back and right studies | pending |
| Townspeople | 4 walking, 2 seated | 0 | 2–4 | 0 | 2–3 | Straw umbrella, parasols, straw hat | Back study | pending |
| Willows `willows` | 11 (7 Edo, 4 Atake) | 0 | 2–3 | 3–4 | 1–2 | 7–9 m, ribbon foliage in two greens | Right and back studies | pending |
| Sky and rain `sky`, `rain` | 1 dome, ~2,470 streaks | Black-to-grey bokashi, two rain angles | same | same | same; zenith is the darkest band | Fixed in space, so they shift as you walk | Print | pending |

## Decisions taken against the studies

- **Eye height.** The print looks down on the deck: solved from the walkers, the eye is 12 m above the water and about 6.5 m above the deck. The studies were drawn from deck level. The scene keeps the print's height and explains it with a timber lookout on the Edo quay; its stair is the continuous descent to the bridge.
- **Left view.** The bridge crosses the frame from lower left, so it lands on the Edo quay to the painter's left. A 90° left turn therefore shows the bridgehead, shelter, ramp and the river upstream beyond the deck, not open water as in `left-90.png`.
- **Ramp position.** `back-180.png` puts the boat ramp beside the bridgehead. It is built upstream of the bridge instead, where it stays outside the painter's frame.
- **Bridge geometry.** The print's bridge does not obey one perspective. One camera (60° vertical, pitch −13°) and a bridge 33.4° off the view axis were kept; rails are within roughly 2–3 % of the frame of the drawn curves, and the deck is narrower than drawn. The five anchors are solved onto their own features by ray, not fitted through the bridge.
- **Atake shore.** The far shore's height in the print grows to the left faster than distance explains; the tree masses are simply built taller upstream.
- **Cartouches and signature** are not in the world.

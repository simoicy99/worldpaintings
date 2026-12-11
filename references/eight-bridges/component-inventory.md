# Eight Bridges — component inventory

Ogata Kōrin, *Irises at Yatsuhashi (Eight Bridges)*, after 1709, Met 53.7.1, .2 (one six-panel screen).
Four-direction count from the museum crop (front) and the three reviewed studies in `concepts/`.
"Painted" = traced from the source; "inferred" = implied by the studies or by the structure of a plank bridge.
Status column reconciles each line with what `src/scenes/eight-bridges/` builds.

## Camera and scale (solved before modelling)

Kōrin draws every span of the zig-zag with the same band height (≈ 90 px of 768), whether it crosses the view or recedes.
A pinhole only gives equal-looking planks from above, so the painter stands on a **2.0 m viewing knoll**, eye 3.6 m over
the water, 20° vertical field, pitched 24° down. Ray-plane intersections of the band edges at deck height 0.40 m then
give single boards 0.36–0.61 m wide and a 1.2 m landing at the upper turn; iris beds whose stems meet the water stand
1.3–1.6 m. Water (the gold) is y = 0 over a gold bed at −0.4 m.

Turning level on the knoll, the same eye sees only ±10° about the horizon: a 0.4 m deck shows only beyond ~18 m and
a 1.2 m iris on the water only beyond ~14 m. So the turned views get **banks out in the marsh** whose crests climb from
the deck height where boards come ashore to 1.1–1.6 m. Their beds then stand at 2.3–3.1 m and their reeds at 3.5–4.4 m,
in the band a standing visitor sees, the way the studies set their far beds on the horizon line with gold above.

## Front (museum view, −Z)

| item | count | placement (u, v / plan) | status |
|---|---|---|---|
| plank spans visible | 4 | A lower span (u 0–0.155, depth 6.1–6.6 m), B rising diagonal (to 10.7 m), C upper landing (u 0.33–0.59, 9.5–10.7 m), D exit diagonal (leaves frame top at u 0.63–0.70) | built: boards with painted tops, faces, stringers |
| joints | 3 | elbow (anchor 1), upper turn (anchor 2), far turn | built, mitred boards |
| painted pile bents (lattice) | 5 | under A at elbow (4 piles, 2 lashed ties), right of elbow (2 piles, 1 tie + cap), under upper turn (3 piles, 1 tie), under C right (4 piles, 2 ties), right of D (2 piles, 1 tie) | built from traced pile/tie pixels |
| pile tops above deck | 3 groups / 6 piles | elbow corner (1), B far edge (1 + stub), C far edge (4) | built |
| iris beds | 7 | left-top (behind A), front-left, center-front, center (anchor 4), center-right, right-mid, right (anchor 5) | reliefs, hand-traced contours (44–113 points) |
| loose blade groups | 3 | u 0.31, 0.48–0.51 (panel seam), 0.14 bottom | small reliefs |
| flower heads (painted) | ≈ 120 | 13–22 per bed | painted on relief fronts |
| water / gold | 1 field | whole ground | plate + film off-axis |

## Left (+90° turn, −X)

Study: the low timber bridge from a side entrance, irises thicker near posts, gold wetland beyond.

| item | count | placement | status |
|---|---|---|---|
| low bank entry | 1 | (−4.15, −6.75), deck flush at 0.40 m | built: bank, timber sill, short gapped runs of retaining stakes |
| ramped dike from knoll | 1 | knoll (−0.7, −0.35) → (−4.0, −6.45), 2.0 → 0.4 m | built, walkable |
| iris beds near posts | 8 (inferred) | around the sill, A's first piles and the dike foot | modelled fans |
| shoal with irises | 1 | (−6.4, −10.0) | modelled (70 fans) |
| west spans L1, L2, L3 (the zig-zag goes on) | 3 | low bank (−4.75, −7.45) → (−8.4, −8.75) → (−10.9, −5.35) → west bank (−14.95, −5.0); 0.55 m boards at 0.40 m | built, walkable, mitred, lashed bents at mid-span and at each joint, sills at both shores; low iris clumps on the far side only so the boards read from the dike |
| west bank | 1 | crest (−14.95, −5.0) 0.40 m → (−17.3, 2.4) 1.6 m → (−9.9, 12.6) 0.9 m, walkable sward 1.6 m wide with a track | built (terrain), joins the rear bank |
| west-bank beds and reeds | runs with gold intervals | both shoulders, reeds along the back of the crest, 3 hand-placed beds facing the knoll | modelled fans and culms |
| north-west bank | 1 | (−8.6, −14.2) → (−15.6, −9.4), 0.6–1.25 m, not walkable | built (terrain), beds and reeds |
| open gold field | scattered clumps | r 7.5–19.5 m on every side outside the frame; bed falls away beyond r 25 m into gold mist | modelled (46 clumps shared by all three turns) |

## Right (−90° turn, +X)

Study: iris marsh beside the far bend, sharp blades, low angular bank against gold.

| item | count | placement | status |
|---|---|---|---|
| low angular bank | 1 | (5.6, −6.2), 0.16 m | built (terrain) |
| marsh beds | 7 (inferred) | x 2.7–7.6, z −1.4 … −10.2 | modelled fans |
| far bend: span E + far island | 1 span, 1 island | E z −16.1, x 2.3 → 5.0; island (6.0, −16.1) | built, walkable, out of the painter's frame |
| far beds around the bend | 7 | z −12.8 … −17.4 | modelled fans |
| right ramp | 1 | knoll's right shoulder (1.7, −0.15) → (4.65, −1.85), 2.0 → 0.4 m | built, walkable, track |
| low wooden landing (span R) | 1 | (4.55, −1.85) → (6.75, −2.35), 1.5 m wide, 0.40 m | built, walkable, boards and stringers, two lashed bents, sill at the shore |
| east bank across the water | 1 | (9.0, −14.4) → (12.9, −4.8) 1.5 m → (12.6, 0.6) 1.6 m → (8.6, 9.6), not walkable | built (terrain); bed runs with gold intervals, reed stands along its back |

## Back (180°, +Z)

Study: return view to the first plain plank span, sparse iris clumps, reflective gold water, stepped low supports.

| item | count | placement | status |
|---|---|---|---|
| rear dike + landing | 1 + 1 | knoll → (−1.35, 6.05) | built, walkable |
| back spans F, G, H | 3 | (−1.25, 6.4) → (−1.0, 10.4) → (1.9, 11.6) → (2.3, 15.2) | built, walkable, bents at each joint |
| rear islet | 1 | (2.45, 16.2) | built, walkable |
| sparse iris clumps | 11 (inferred) | 0.3–0.9 m beds scattered | modelled |
| beds along the back spans | both sides of F, G, H | 0.4–0.9 m beds 0.5–1.2 m off the boards | modelled |
| rear bank | 1 | rear islet (2.45, 16.2) 0.40 m → (−1.4, 20.6) 1.6 m → (−9.9, 12.6), walkable, closes a loop with the west bank | built (terrain), track, beds, reeds |
| rear-right bank | 1 | (5.4, 8.2) → (8.0, 12.2) → (7.4, 16.9), 0.7–1.25 m, not walkable | built (terrain), beds and reeds |
| reeds on the knoll's and ramps' foot | 13 stands | sides and back of the knoll, beside the west spans and the east landing, never in the frame | modelled culms |
| water sheen | 1 | film over the gold | built (fades to nothing at the painter's eye) |

## Beyond the top of the screen (−Z, level)

| item | count | placement | status |
|---|---|---|---|
| far bank | 1 | (−9.2, −18.6) → (0.4, −21.6) 1.55 m → (8.4, −18.6), not walkable | built (terrain), beds and reeds; above the frame's top edge, so the opening is unchanged |

## Spans: "eight bridges"

A, B, C, D (painted) + E (far bend) + F, G, H (back) = the **8 plank spans** of the tale, one continuous deck from the
low bank entry to the far island, and a second run behind the knoll. The zig-zag goes on to the west in three more spans
(L1–L3), and a broad low landing (R) stands at the foot of the right ramp. Same deck top (0.40 m), same 6 cm board edge,
unrailed posts.

## Principal real objects

1. The zig-zag plank bridge (8 spans, mitred joints, pile bents with lashed ties).
2. Seven iris beds as traced volumes. Behind and beside them, in 33 study beds, 46 field clumps and the bank, span-side and hand-placed beds, there are **5,497 modelled fans: 31,509 sword leaves and 2,895 flower stalks** (three falls, three standards and a spathe, or a furled bud). Each leaf and flower is culled if the painter could see it outside the paint; everything planted for the turned views keeps a further 3 % margin outside the frame.
3. 668 reed culms in stands at the backs of the banks and the knoll's foot, with arching leaves and soft plumes.
4. Viewing knoll, three ramps, low bank, landings, islands and the west and rear banks — the walkable ground (walk range 24 m).

## Built counts (from the scene's object names)

| object | count |
|---|---|
| plank spans | 8 (A–H) + 3 west spans (L1–L3) + the east landing (R), mitred at every joint |
| piles | 61 (painted bents traced pile by pile + generic bents off-frame), lashed ties with crossed straw bindings |
| sills | 7 (A start, E end, F start, H end, L1 start, L3 end, R start) |
| iris reliefs | 7 beds + 3 loose blade groups |
| modelled iris fans | 5,497 (31,509 leaves, 2,895 flowers/buds) |
| reed culms | 668 |
| grass tufts | 1,177 on the knoll, ramps and banks |
| banks | 6 (west, rear: walkable; north-west, far, east, rear-right: seen across water) |
| bank stones | 6 |
| walking tracks | 6 (knoll top, knoll → low bank, knoll → rear landing, knoll → east landing, west bank, rear bank) |
| water | depth-only surface mask + view-dependent sheen film (zero at the painter's eye) |

## Anchors

| id | object | how |
|---|---|---|
| elbow | deck of span A/B | ray ∩ deck top (0.40 m) |
| upper-turn | deck of span C | ray ∩ deck top |
| iris-left | left-top bed relief | `a.pixel` at its front |
| iris-mid | center bed relief (standard petal tip; outline extended 5 px to the measured point) | `a.pixel` at its front |
| iris-right | right bed relief | `a.pixel` at its front |

# Improvisation No. 30 (Cannons): component inventory

Camera chosen for the canvas: eye 1.60 m, vertical field 52°, pitch +3°, so eye level falls at v 0.554, just under the ultramarine anchor. Kandinsky gives no perspective. The depths come from contact. The white burst's ochre foot (v 0.93) and the wheel's lowest stroke (v 0.97) reach the floor of a shallow 0.42 m basin at 4.5–5.5 m. The pagoda strokes end at v 0.48, which puts their foot at 2.6 m on a raised bastion 16 m out. The citadel towers end at v 0.56, which puts their foot on ground that has risen to about 1.5 m at 22 m. Depths below are forward metres from the painter.

## Front (museum view): planned before modelling

| # | Component | Source u, v | Depth | Count | Planned build |
|---|---|---|---|---|---|
| 1 | Ultramarine mound (anchor **blue**) | 0.20–0.66, 0.40–0.635 | 13 | 1 | Traced rounded relief, 4 m thick, lying on the plinth |
| 2 | Dark blue plinth and the rust patch at its left | 0.20–0.52, 0.555–0.73 | 10.5 | 1 | Traced hard relief, 2.2 m deep, bearing the mound |
| 3 | White jagged burst on its ochre bowl (anchor **white**) | 0.37–0.61, 0.61–0.92 | 5.5 | 1 burst, 1 bowl, ~14 spikes | Traced jagged relief standing in the basin. Modelled spikes radiate into depth and an ochre bowl sits at the foot |
| 4 | Brown gun carriage | 0.665–0.875, 0.66–0.835 | 6.6 | 1 | Traced hard relief. Modelled trail, axle, short barrel and a lilac-pink cheek |
| 5 | Broken black wheel (anchor **wheel**) | 0.81–0.97, 0.68–0.975 | 4.9–5.9 | 2 rims, 2 spokes, 3 trail poles | Tapered tubes laid through traced strokes. Their depth varies along the stroke, so each rim forms a tilted 3D arc and the poles rest on the ground |
| 6 | Rust "cannon lines" | from the carriage to the pagoda | 6.6 → 15 | 4 | Tubes traced through the painted line. Each rises from the carriage, passes over or loops around the mound and is tied to the thicket or the pagoda |
| 7 | Salmon arch with a white fringe | 0.34–0.65, 0.28–0.63 | 15.5 | 1 arch, 1 fringe | Two traced tubes with both feet in the ground behind the mound. It is high enough to walk under |
| 8 | Black pagoda lattice, salmon lantern, brown onion loop | 0.08–0.25, 0.15–0.49 | 15.2–17 | 4 legs, 6 braces, 1 lantern, 1 loop | Modelled lattice standing on the bastion's upper tier. The lantern is a traced rounded relief |
| 9 | White cloud behind the pagoda | 0.015–0.255, 0.14–0.42 | 19 | 1 + 3 hidden lobes | Traced foliage relief. Modelled lobes rest on the upper tier |
| 10 | Citadel: red house (anchor **red**), white tower, tall pale tower | 0.655–0.83, 0.20–0.56 | 22–25 | 3 bodies, 5 black tower lines, 2 cupola arches | Traced hard reliefs on rising ground, with tubes for the leaning black towers and the arches |
| 11 | Pale yellow sun disk (anchor **sun**), vermilion sail, blue halo | 0.76–0.945, 0.07–0.32 | 26–28.6 | 1 disk, 1 sail, 1 halo, 1 mast | Traced rounded disk and cloth sail on a leaning black mast that stands on the hill |
| 12 | Ochre mountain with crimson crest | 0.265–0.66, 0.035–0.56 | 46 | 1 | Traced rounded relief, 12 m thick |
| 13 | Pink-red ridges with blue dashes | 0.615–1.0, 0.49–0.70 | 12.5, 18 | 2 ridges, ~18 dashes | Walls with a crest tube rising out of the ground, and blue fins along the crest |
| 14 | Thicket of pale stakes with knobbed heads and coloured pennants | 0.03–0.27, 0.58–0.95 | 4.5–5.5 | 7 stakes in frame, 7 heads, 4 pennants | Traced stakes. The heads are modelled and the pennants are traced cloth reliefs |
| 15 | Upper rampart face (turquoise and pink) | 0.0–0.18, 0.475–0.58 | 13 | 1 | Relief through the face's projected outline, with strata body behind |

Inferred, not visible from the eye: the bastion's lower tier (1.3 m) and upper tier (2.6 m), two flights of six steps on its left, five more stakes beyond the left edge, and the back halves of the carriage and the wheel.

## Left (from the left study)

The study shows looping black curves, crimson edges and turquoise planes.
- 4 black looping arcs stand on the ground between x −5 and −11. They are thick tapering tubes, 2.6–4.2 m tall, and two of them can be walked under.
- 3 thin crimson loops are threaded through the arcs.
- 3 tilted turquoise planes sit on stub posts.
- Far scenery: the left study.

## Right (from the right study)

The study shows yellow fields, vermilion sails, blue strokes and a black wheel arc.
- 2 walkable yellow strata terraces, 0.3 m and 0.6 m high, with ochre and pink layers.
- 3 vermilion sails on leaning masts.
- 1 large broken black wheel arc, half buried, with 6 blue strokes hung from it.
- Far scenery: the right study.

## Behind (from the back study)

The study shows white folded shapes, a lilac plane and charcoal ribbons over an ochre ground.
- 1 lilac stratum, 0.2 m above the ground behind the painter, which can be walked on.
- 5 white folded humps (extruded and bevelled), 1.8–3.6 m tall, each with a pink rim tube.
- 3 charcoal ribbons sweep across, grounded at both ends and high enough in the middle to walk under.
- Far scenery: the back study.

## Lateral sky (`skies.ts`)

Off the axis the cleaned front plate fills the 52° field, so its canvas edges fall on the painter rays through image
u≈0 and u≈1 and read as the two hard sides of a rectangle floating on the dome; the side studies are read with a
triangle-wave wrap, which mirrors the plate's own warm upper sky left↔right as a bilaterally twinned red/yellow sky.
`buildSkies` adds independently composed painterly brushwork that stands at 42–58 m (behind every form, in front of the
dome), high in the sky, carrying only its own colour (paint 0, no projected plate), blocking nothing.
- **Edge veils.** Clusters of big tapered strokes straddle each frame-edge ray, their soft brush sides feathering the
  seam into the side sky. The two sides are not twins: the left (u≈0) is cool and crowded (four strokes — blue, teal,
  green, turquoise); the right (u≈1) is warm-violet and sparse (three — magenta, lilac, lantern), bolder and more diagonal.
- **Lateral far sweeps.** Four broad flat sweeps out over the side sky beyond the canvas (left cool and high, right warm
  and lower, at different angles) overlay the mirror so no twinned sky stands.
- **Cloud notes.** Six wide thin flakes scattered asymmetrically across the upper sky, each its own colour, kept clear of
  the pagoda's pale back and the mountain crest.

The central front registration stays crisp, the rich paint on the arch edges and the rounded pale backs is untouched, and
the sculptures, the five anchors and the three routes are unaffected (all of this is non-blocking sky).

## Anchors

| id | u, v | Attached to |
|---|---|---|
| blue | 0.466, 0.539 | Ultramarine mound relief, at the surface point hit by the painter's ray |
| sun | 0.866, 0.179 | Sun disk relief, at the surface point |
| red | 0.705, 0.420 | Red house relief, at the surface point |
| wheel | 0.884, 0.828 | Inner wheel rim tube, at the point on the traced stroke |
| white | 0.499, 0.748 | White burst relief, at the surface point |

## As built (reconciled)

Code is in `src/scenes/improvisation-30/` (`traces.ts`, `front.ts`, `around.ts`, `skies.ts`, `plan.ts`, `forms.ts`, `studio.ts`, `index.ts`). The front, left, right and back masses are about 311 meshes and 217k triangles; `skies.ts` adds 13 non-blocking sky meshes (7 brush sweeps and 6 cloud flakes).

- **Traces.** Outlines were read off a uniform 2 % grid laid over `original.jpg`. They were then checked by overlaying them on the original. Two first readings were off (the mound's right tip by 0.06 in u, the carriage by 0.02) and were re-traced.
- **Front masses.** There are 18 traced reliefs:
  - the mound, plinth, burst and carriage
  - the lantern and the cloud
  - the red house, white tower and pale tower
  - the sun, the sail and the mountain
  - 4 pennants
  - the upper rampart face, whose outline is the projection of the built face
- **Front details as planned.**
  - Burst: 14 front spikes, 11 back spikes and the ochre bowl.
  - Wheel: 2 rims, 2 spokes, 3 trail poles and an axle.
  - Carriage: trail beam and 2 iron bands.
  - Arch: the arch and its fringe. Their hidden feet are separate strokes that carry no projected paint.
  - Pagoda: 4 legs, a floor ring, a roof bar, a diagonal, 2 braces, the lantern floor, a top box, a mast and the onion loop.
  - Citadel: 4 tower lines, the pale tower's outline, 2 cupola arches and a stone pier under the red house.
  - Sun: mast with knot, and the halo.
  - Ridges: 2 walls with crests and 38 blue fins.
  - Thicket: 7 traced stakes and 5 more beyond the frame, most with knobbed heads.
  - Bastion: 2 tiers in strata bands, 12 treads, 4 stair strings and 20 finials along the two edges.
- **Change from plan: projected paint on strokes.** Every traced stroke and detail carries the original through the painter's camera on its painter-facing side. From the eye they are the painted strokes. Away from the eye they keep 40 % of that paint (60 % on heads, spikes and the ridge body), and hidden parts and strata keep their own colour. Each painted stroke is also erased from the background plate, so it never appears twice.
- **Left, right and behind** are as planned.
  - Left: 4 black arcs (two can be walked under), 3 crimson loops with tails to the ground, 3 turquoise planes on 6 posts.
  - Right: 2 terraces, 3 sails on masts, the great wheel with 6 blue strokes and a spoke stub.
  - Behind: the lilac plane, 5 folded forms in 2 or 3 leaning sheets each with pink rims, and 3 charcoal ribbons.
- **Anchors.** All five project to their measured u,v to 0.001 from the eye. Blue, white, red and sun are the ray hits on their reliefs. Wheel is on the inner rim's traced stroke.
- **Walking.** The world wraps `makeAtelier` so that `groundY` includes the strata. Strata faces are blocked by a cliff rule: no rise of more than 0.45 m within 0.3 m. Low strokes are blocked wherever they pass less than 2.05 m above the walking surface.

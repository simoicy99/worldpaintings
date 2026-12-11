# Vanitas — component inventory

Pieter Claesz, *Still Life with a Skull and a Writing Quill* (1628), Met 49.107.
Method: four directions from the painter's eye (front = museum crop, left, right, back = the three
reviewed studies). Counts are of separate physical objects. **Inferred** marks things the painting
does not show but the world needs.

The world is the tabletop at miniature visitor scale. The painter's eye is 1.6 m above the boards,
the camera has a 28° vertical field, and it is pitched 12° down. The painted back wall stands
6.6 m ahead. Every object rests on the boards or on the stack of book and papers.

## Front (museum crop), 11 objects

| # | object | where (source px, 1680 × 1122) | notes |
|---|---|---|---|
| 1 | skull | 683–1475 × 95–800 | cranium with coronal suture; two orbits, near one large and deep, far one foreshortened; nasal aperture; zygomatic arch; maxilla with a row of separate upper teeth. The painting has no lower jaw, so none is added |
| 2 | roemer glass, tipped | mouth 1230–1660 × 690–1060; stem with prunts 1090–1320 × 420–720 | lies with its mouth toward the painter, rim touching the boards, stem against the skull, foot hidden (**inferred**) |
| 3 | quill | nib 135,968 → vane tip 1135,695 | bare shaft passes behind the inkwell; white barbed vane lies across the book's front edge |
| 4 | thick leather book | front edge 440,900 → 1150,1040 | gilt page block toward the painter, turned about 27°; spine on its left end (**inferred** from the left study) |
| 5 | pamphlet, blue-grey limp cover | 225–1160 × 600–900 | lies on the book, overhangs on the left with curled white leaves |
| 6 | terracotta oil lamp | saucer 35–600 × 575–745; bowl 125–545 × 318–470; loop 440–610 × 255–375 | saucer, stem with knop, bowl with pinched spout (smoke) and loop handle |
| 7 | pewter inkwell, on its side | 355–580 × 920–1110 | crenellated rim |
| 8 | small cylinder (inkwell cap) | 250–330 × 975–1045 | |
| 9 | pen case | 0–150 × 790–860, runs out of frame | **inferred** length beyond the frame |
| 10 | cord | 150,825 → loops → inkwell | joins pen case and inkwell (a penner) |
| 11 | table boards and back wall | boards below v 0.555 | wall carries the PC monogram and 1628 (left in the painted plate) |

## Left study (turn 90° left), 3 objects

1. A low terracotta dish beside the book's spine (**inferred** new object).
2. The book's worn spine with raised bands. This is the left end of object 4, so it is not counted again.
3. A brown panelled side wall with a high leaded window (**inferred**: the window explains the
   painting's light from the upper left).

## Right study (turn 90° right), 0 new objects

The glass mouth seen end-on, the bound pages, and the skull in profile. All three are front
objects seen from their sides. The right side wall is panelled.

## Back study (turn 180°), 2 objects

1. A blank panelled wall that catches weak side daylight from the left window.
2. A closed second book lying flat by the panelling (**inferred** reverse landmark, the same
   material as object 4).

The inkwell and the nib end of the quill are front objects seen from behind.

## Reconciled with what is built

Code: `src/scenes/vanitas/` (camera.ts, traces.ts, paint.ts, skull.ts, shapes.ts, objects.ts,
room.ts, plan.ts, index.ts). Plan: `references/vanitas/layout.json`. Positions are world metres
(+x right, −z ahead), painter at (0, 0).

### Front: 11 objects, all built as solids

| # | object | built as | world position |
|---|---|---|---|
| 1 | skull | signed-distance cranium meshed by surface nets (≈1.7 cm cells): braincase with frontal fullness and temples, parietal bosses, occipital swell, nuchal ridge and protuberance, mastoids, ear openings; brow ridge, deep orbits, pear-shaped nasal aperture, cheekbones, zygomatic arches standing free over a real temporal hollow, maxilla with a hollow palate; 11 upper teeth standing separately (3 of the 14 places lost, as painted). **No lower jaw**, as painted, so the teeth rest on the papers. The vault seen from behind is a rounded pentagon, not an egg: the parietal eminences are at its widest, the occipital squama swells below lambda, and a nuchal plane slopes under the inion. Shallow undulations and faint temporal lines break the surface. The bone material carries ochre and umber mottling, grey bare patches and short dragged strokes, with cream light on the window side. It is matte with varying roughness, pitted and dust-darkened low behind. Coronal, sagittal and lambdoid sutures are serrated and wander, thicken and break off, with a lighter lip. A parietal foramen sits beside the sagittal suture. Off the painter's line the painted front gives way to the modelled vault along a ragged, gradual edge. Posed by silhouette fit to the traced outline | teeth on the papers at (0.52, −5.0) |
| 2 | roemer | lathe with a 14 mm wall, lip torus, hollow stem with 21 prunts, 4-thread foot; transparent, with the window reflected in it; fitted by least squares to 12 painted rim points | mouth (0.97, 0.35, −3.37), axis toward the skull |
| 3 | quill | tapered shaft tube with a cut nib; vane as a curved two-sided sheet with barbs, tipped 50° | nib (−1.30, −3.89) → vane over the book |
| 4 | book | two boards, page block, half-round spine, 5 raised bands | corner (−0.80, −4.26), turned 26.85°, 1.52 × 1.12 × 0.11 m |
| 5 | pamphlet | blue-grey cover sheet and 4 curled leaves, draped on the book | over the book, (−1.3 … 0.66, −5.3 … −4.0) |
| 6 | oil lamp | saucer lathe with rolled rim, stem with knop, bowl tilted 12° with a pinched spout, oil, wick, ember, ring handle, faint smoke | axis (−1.335, −6.0) |
| 7 | inkwell | pewter lathe on its side, 12 crenels, 5 pen holes | face (−0.59, 0.15, −3.35) |
| 8 | inkwell cap | pewter lathe | beside the inkwell |
| 9 | pen case | leather lathe 1.28 m long with pewter ferrule, running out past the frame | (−1.43, −4.47) toward the left |
| 10 | cord | tube along the traced path from the pen case to the inkwell | on the boards |
| 11 | boards and back wall | boards are a 'table' material (1.6 m planks, seams, cracks) carrying the cleaned plate where the painter saw them; the back wall carries the plate with PC and 1628 | back wall at z −6.85 |

The painter's colours sit on the solids only where the painter saw each surface. This uses a depth
pass from the painter's camera and an object-ID mask drawn from the traced outlines. Off the
painter's line, a surface keeps paint only where the painted pixel is that same object. Everywhere
else the modelled material shows: bone, glaze, clay, leather, pages, paper, feather, pewter, glass.
The traced outlines are erased from the background plate, so no flat second copy remains.

Five anchors are marked on geometry: the near orbit (skull), the glass, the quill vane, the lamp
handle, and the book's page block.

### Left (turn 90° left): 4 objects, all built

1. Glazed terracotta dish with a pouring lip, at (−3.05, −1.35). It was moved from beside the
   book's spine to the near left, so a visitor standing at the painter can see it.
2. Closed leather book with a banded spine, at (−3.6, 0.75). It is a second landmark for this turn.
3. Leaded window in the left wall, z −2.7 to 0.6, sill 1.15 m, head 4.7 m. Diamond quarries,
   mullion, transom, reveal and sill. A spotlight from the window lights the reverse wall.
4. Panelled side wall with battens, skirting and cornice.

The book's spine and bands (front object 4) face this way.

### Right (turn 90° right): 1 new object plus the wall

1. Pewter candlestick with a drip pan and a snuffed tallow stub, at (3.15, −1.0). It is **added**
   because the study showed only panelling, and it is a usual Claesz vanitas companion. It stays
   outside the painter's frame.
2. Panelled side wall.

From farther forward, the glass mouth, the pages and the skull's profile are seen on this side.

### Back (turn 180°): 3 objects

1. Panelled rear wall with battens, lit from the side by the window.
2. Folio stood on its tail and leaning on the panelling, at (−0.9, 3.5). This is the study's
   "closed second book". It was raised from lying flat so that it reads at eye height.
3. A folded letter lying on the boards at (0.75, 2.55). **Added.**

Also built: a boarded ceiling with three beams.

### Routes (both checked clear along every segment)

- **Route 1, into the roemer** (2.9 m): (0, 0) → (0.9, −1.3) → (1.9, −2.2). Looks steeply down into
  the tipped glass's mouth at (0.97, 0.35, −3.37): the lip, the inside of the bowl, and the book
  seen through the glass.
- **Route 2, behind the skull** (8.2 m): (0, 0) → (2.6, −1.5) → (3.5, −3.6) → (3.85, −6.45). Ends in
  the back right corner by the painted wall and looks back over the back of the skull at
  (0.5, 0.75, −5.1). The view takes in the sutures, a parietal boss and a mastoid, the roemer's stem
  and foot, the lamp, and the window and dish beyond.

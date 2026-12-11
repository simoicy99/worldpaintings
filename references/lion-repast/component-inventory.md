# The Repast of the Lion component inventory

Front records Rousseau's canvas; left, right and rear record the three reviewed studies in `concepts/` and what the build keeps of them. Positions are metres in the plan of [layout.json](layout.json): painter at (0, 0), +X right, -Z ahead. Camera: eye 1.60 m, vertical lens 40°, pitch +4° (the frame's bottom edge meets level ground 5.6 m ahead, so everything lower in the picture is a standing plant). Depths are chosen from sizes: the lion's mane is 0.6 m wide at 6.8 m; the plants are Rousseau's giants.

## Planned before modelling

| Component | Count | Front (canvas) | Left study | Right study | Rear study | Planned construction |
| --- | ---: | --- | --- | --- | --- | --- |
| Lion `lion` with prey `prey` | 1 + 1 | Lower centre, head above grass | 0 (review: stays forward) | 0 | 0 (brief: no duplicate) | Two traced reliefs at 6.8 m and 6.55 m; modelled torso, haunches, legs, tail behind the mane. Anchor `lion`. |
| Low sun `sun` | 1 | Half disc on the hill line, centre | Small disc far right (painted study) | outside frame | Disc at the passage end (painted study only) | One traced thin relief just inside the far wall. Anchor `sun`. |
| White tufted plume `white-flower` | 1 | Left, tall cone | 3 plumes | 2 plumes | 2 plumes at right | Traced relief at 3.6 m with modelled petal tiers all round; 4 more modelled plumes off-axis (2 left, 2 behind). Anchor `white-flower`. |
| Sword-leaf rosette `yucca` | 1 | Lower left corner | Big blades | Big blades | Big blades both sides | Traced relief at 3.2 m; modelled blades to the sides and back, stem to the ground. Off-axis: about 8 modelled rosettes. |
| Black stems, left `stem-L1..4` | 4 + 3 arcs | Left edge, cut tops | 6 dark stems | 3 dark stems | Rows both sides | Modelled cylinders and arching tubes at 5.2 m, erased from the paint. Off-axis: about 20 more stems. |
| Black stems, right `stem-R1..2` | 2 + 4 arcs | Right, with banana leaves | 0 | 1 | Rows | Modelled at 5.0 m, erased from the paint. |
| Banana leaves | 5 left, 10 right | On the black stems | Many | Many | Canopy overhead | Each visible leaf a thin traced relief on its stem; modelled curved blades above and beside the frame for a connected crown. |
| Hanging yellow flowers | 3 left, 5 right | Both sides | 5 | 4 | 3 | 8 traced reliefs at 4.4–5.3 m with modelled stalks. Anchors `yellow-left`, `yellow-right`. Off-axis: about 8 modelled bells. |
| Blue lotus flowers | 2 | Centre and right | 2 | 2 | 2 | 2 traced reliefs with modelled stalks; 3 modelled off-axis. |
| Pink flower | 1 | Right | 1 | 1 | 1 | Traced relief; 1 modelled off-axis. |
| Rust-orange star lilies | 0 | 0 | 0 | 6 | 5 | Inferred from the studies: about 8 modelled lilies right and behind. |
| Feather-palm thicket `palm-thicket` | 1 mass | Left centre, behind | Ranks | Ranks | Ranks | One traced foliage relief at 11.5 m with frond-tip contour; modelled stems behind; modelled feather palms off-axis. |
| Round-leaf shrub `leaf-shrub` | 1 | Centre right, behind | 1 | 1 | 0 | One traced foliage relief at 9.5 m; modelled stems and leaf clusters behind. |
| Foreground grass | 3 clumps | Lower centre and right | Ranks of blades | Ranks | Ranks | 3 traced reliefs at 4.0–5.9 m, modelled blades down to the ground and around. |
| Dirt path | 0 | 0 (hidden by grass) | 0 | Narrow strip | Winding path | Ribbon from behind the painter; a branch round the right of the flowers to the rise. |
| Mossy rise `rise` | 1 | Dark mound behind the right grass | 0 | 0 | 0 | Inferred second destination: 0.85 m knoll right of the lion with boulders. |
| Banded bushes | 0 | 0 | 0 | 0 | 2–3 | Modelled striped bushes along the rear passage. |
| Hills | 1 line | Under the sun | Far right | 0 | Far | Stay painted on the far wall. |

## Study conflicts settled

All three studies repeat the canvas's own white plume and yellow, blue and pink flowers; the build keeps the painted ones once where the canvas puts them and adds differently posed modelled relatives off-axis. The rear study's second sun is not built: the sun stays ahead. No second lion anywhere.

## As built

Reconciled after modelling against `src/scenes/lion-repast/`.

- **Traced reliefs, 36 shown:** sun; palm thicket; leaf shrub; prey; grass in front of the lion; white plume; sword rosette; 5 left leaves; 3 left yellow flowers; centre blue flower; 10 right leaves; 5 right yellow flowers; right blue flower; pink flower with bud; 2 right grass clumps.
- **Modelled and erased from the paint:** 6 black stems to the ground (4 left, 2 right), 8 arching branches (4 + 4), the blue flower's stalk, the lion's tail tuft.
- **The lion, sculpted (`lion.ts`):** one connected animal 1.9 m long, crouched facing the painter with its body lying straight back. Skull and muzzle skin with nose bridge, 2 brow ridges, 2 eye sockets with eyes, nose leather, 2 whisker pads, chin and 2 ears with dark inner cups; mane of six rings from the ruff round the face back onto the shoulders, about 560 hanging locks and a swept-back fringe along the painted contour; trunk skin through shoulders, ribcage, tucked loins, hips and rump with a spine ridge; deep chest; 2 forelegs (shoulder, elbow out and low, forearm along the ground, paw with 4 toes) reaching the prey; 2 folded hind legs (thigh, stifle, hock, foot along the ground with 3 toes); tapered tail of six stations curling to its right and rising to the tuft the canvas shows in the grass. Every surface the painter saw inside the traced contour carries the canvas, projected through his eye, and keeps it only on faces turned toward him; the rest is a tawny coat with warm and cool patches and streaks of fur running along the body, the mane and each lock. The traced `lion` contour is still registered (so nothing behind keeps a copy of the painted lion) but its flat card is not shown. Anchor `lion` is on the sculpture.
- **The lair round it:** a shaded, uneven floor of 0.22 m tiles under and about the animal, darkest against the body, joining the painted ground at its edge; about 500 fallen leaves, thickest at the paws; about 150 clumps of real grass at both flanks, behind and before the paws (the grass Rousseau painted at the lion's flanks is now real blades that carry the canvas where he saw them, replacing two flat cards); 10 low rosettes.
- **Modelled behind the paint:** the far half of the plume in petal tiers with its stalk; the rosette's trunk and about 40 further blades; sepals behind the blue flower; 5 flower stalks; grass blades under and behind every painted clump; feather palms and stems behind the thicket and shrub.
- **Left of the frame:** 11 black-stem trees (3.8–8 m) with arches, banana leaves and 16 hanging bells in all; 2 white plumes on rosettes; 3 bushes (1 banded); 2 bell flowers, 1 lotus, 1 pink flower on stalks.
- **Right of the frame:** 10 black-stem trees (4–8 m); 7 rust star lilies; 1 lotus, 1 bell flower; 3 bushes (1 banded); the rise with up to 4 boulders (each dropped if it would show from the easel), a fallen stem and a small rosette.
- **Behind:** 10 black-stem trees (4.2–9 m); 4 bushes (3 banded); 4 rust lilies, 1 lotus, 1 pink flower; 2 white plumes; the earth path.
- **All round:** 13 feather palms inside the walk, up to 46 small rosettes and 420 grass clumps kept off the paths, and an outer ring of up to 120 stems and palms at 13.6–25 m.

Every modelled piece was tested against the painter's frame and dropped unless it is outside the frame or behind a nearer traced object, so the counts with "up to" are upper bounds. The lion's body lies by hand directly behind its painted head; lair pieces are kept only where the sculpture or a nearer painted plant hides them, or where they fall in the painted flank grass.

The far foliage and the painted grass ranks carry a dim colour of their own, so faces the low sun behind them never reaches no longer go black beside the lion.

Not built: the small leaves at the far left edge and the thin pale stems among the right-hand flowers stay painted on the far wall; the hills stay painted. The rear study's second sun and every repeated lion are left out.

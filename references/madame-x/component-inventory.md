# Madame X — component inventory

Four-direction inventory of the studio around John Singer Sargent's *Madame X* (Met 16.53), counted from the
museum crop (front) and the three reviewed direction studies (left, right, back), with inferred items marked.
World metres: painter at the origin, eye 1.60 m, −Z ahead. Reconciled to the as-built scene in
`src/scenes/madame-x/` (status column).

## Camera fitted to the painting

| Measure | Source evidence | Value |
|---|---|---|
| Eye height / pitch / vertical FOV | tabletop ellipse minor/major ≈ 0.22 (sight line 12–13° down to a 0.775 m top); hem front on the floor at v 0.94; hair top at v 0.117 | 1.60 m / −8.6° / 28° |
| Sitter mid-depth | silhouette = body mid-plane; hem front 4.14 m, table end in front of the left hip | 4.30 m |
| Gueridon | circle fit to seven rim points at 0.775 m | centre (−0.593, −4.328), r 0.491 m |
| Back wall | train far edge at 5.24 m; floor line kept invisible behind the wall tone | 6.40 m (floor line v 0.691) |

## Front (0°, the museum composition)

| Count | Component | Placement | Status |
|---|---|---|---|
| 1 | Sitter: head in right-facing profile with swept auburn chignon and tiara, neck, shoulders, black velvet bodice, satin skirt to the floor | x ≈ 0, z −4.30, 1.77 m tall incl. hair | built: one carved body traced in 110+ source points, round head, chest, waist, flared skirt clamped to the floor; back modelled with shoulder blades, spine groove and a smooth back neckline; five chignon coils, left ear, far brow, eye and lips on the unseen side |
| 2 | Bare arms (right arm reaching back to the table, left arm hanging) | right hand on the tabletop at z −4.47; left hand at the hip, z −4.13 | built: two traced arms with their own depth paths and round sections |
| 2 | Hands (right resting on the table, left gathering the skirt) | as above | in the arm contours |
| 1 | Closed black fan in the left hand | z −4.09 | built (traced) |
| 2 | Jewelled shoulder straps | over both shoulders | painted front; 3D bead chains continue over the shoulders down the bare back |
| 1 | Train pooling on the floor behind her right | z −4.8 … −5.3, x 0.2 … 0.85 | built: draped heightfield footprint traced from the painting, continued behind the skirt |
| 1 | Round mahogany gueridon top with gilt rim | see camera table | built: real slab + gilt band + apron |
| 2 (+1 inferred) | Gilt-bronze legs: caryatid capital, twisted upper shaft, ring collars, paw feet | front (−0.433, −3.913), back (−0.319, −4.648); third inferred at (−1.018, −4.395), out of frame | front/back traced and carved; third modelled in the round |
| 1 | Ring stretcher (gilt band) at 0.124 m | r 0.435, through the three legs | built (torus) |
| 1 | Low drum base inside the ring | r 0.38, h 0.11 | built |
| 1 | Warm brown studio wall | back wall z −6.40 | atelier plate in the frame; brushed plaster cover beyond the frame edge; feathered clean membranes behind every removed contour (colour read just outside it) so no ghost of the gown or table is left off-axis |
| 1 | Floor, signature | floor | atelier plate / membranes |

## Left (90°, study `left-90`)

| Count | Component | Placement | Status |
|---|---|---|---|
| 1 | Plain mottled plaster wall with skirting | x −3.40 | own brushed plaster shell (the room's study texture tiled visibly) + modelled skirting |
| 1 | Low wooden stool near the corner behind the painter | (−3.0, 1.0) | built: round seat, four splayed turned legs, rungs |
| — | Light falling from the left edge (behind the painter) | — | key light from the upper left-front; ceiling skylight modelled |
| — | Floorboards | whole floor | seam lines outside the painter's frame |

## Right (90°, study `right-90`)

| Count | Component | Placement | Status |
|---|---|---|---|
| 1 | Bare wall with receding skirting and corner | x +3.40 | plaster shell + skirting; plaster front wall and ceiling too |
| — | Polished floor, low shadow bank | — | floor + seams |

## Back (180°, study `back-180`)

| Count | Component | Placement | Status |
|---|---|---|---|
| 1 | High cloth-diffused window at the left of the view | +Z wall, x 2.45 … 3.20 | built: reveal, sash bars, sheer curtain, light pool on the boards |
| 1 | Low bench with folded ivory cloth | x 0.35 … 1.75 against the +Z wall | built: top, splayed legs, stretcher, three folded cloths |
| — | Skirting, worn boards | — | built |

## Inferred (not in any study, needed for a working studio)

| Count | Component | Placement | Status |
|---|---|---|---|
| 1 | Skylight panel over the sitter's front-left (source of the painted key light) | ceiling, x −2.6 … −0.6, z −3.0 … 0 | built (unseen by the painter) |
| 1 | Studio easel carrying a life-size canvas (back of the canvas to the room) | (1.25, 0.65) | built: A-frame, cross bars, ledge, stretcher bars |
| 1 | Taboret with palette, brushes jar | (0.70, 1.05) | built |
| 1 | Three-leaf folding screen in the far left corner | (−2.5, −5.9) | built (outside the frame) |

## Paint

From the painter's eye every solid shows the original exactly. Off that line a solid shows the original only where
an id map says the painter saw that object and the surface faces him; elsewhere it carries its own paint (mean colour
of a traced sample window — skin, hair, velvet, satin, mahogany, gilt, drum, wall, floor — under brushwork, lit by
the key), so sides and backs are finished rather than stretched.

## Routes

1. **To the gueridon** — forward and left to (−0.95, −3.35); the tabletop, gilt rim, twisted legs and the drum base in
   three-quarter view with her right hand resting on the far side and her profile above.
2. **Behind the sitter** — round her left side past the train to (0.35, −5.95) at the back wall; her bare back, strap
   chains, chignon and the back of the gown and train, the table's back, and the studio reverse (easel, bench, window).

Total visible principal objects: 1 sitter (body, 2 arms, fan, train), 1 table (top, 3 legs, ring, drum), 1 stool,
1 bench + 3 cloths, 1 window, 1 skylight, 1 easel + canvas, 1 taboret + palette, 1 screen.

# Vermeer component inventory

The front column records Vermeer's canvas. Left, right and rear describe the three generated studies in `concepts/` and are design budgets. Counts are unique objects in one shared room; an object seen from two directions is still one object. Depths and sizes are metres in the as-built scene (`overhead.png`, `overhead.txt`).

| Component (node) | Unique in plan | Front | Left | Right | Rear | Construction and placement |
| --- | ---: | --- | --- | --- | --- | --- |
| Woman (`woman`) | 1 | 1, cut at the knee by the frame | 0 | 0 | 0 | Closed volumes at (-0.07,-2.45): bell skirt, jacket and peplum, linen cape, hood, two sleeves, two forearms, two hands. Right hand meets the casement stile, left hand the pitcher handle. Canvas paint on the painter's side, ultramarine/linen/jacket swatches on flank and back. |
| Hero casement (`casement`) | 1 leaf | 1, cropped by the left edge | edge at far right of study | 0 | 0 | Four oak members and one leaded pane, hinged at (-0.84,-2.11), opened 29 degrees into the room. Pane rectified from the canvas, unseen half mirrored. |
| Window range (`window-wall`, `oak`, `glass-*`) | 1 assembly, 6 bays x 2 tiers | sliver above the leaf | 2 large lights + open leaf in study; built 3 bays in view | 0 (reflected glow only) | 0 | 0.30 m wall with real opening, sill, mullions, transom; 11 fixed lights, bay 1 lower open to a painted outside. |
| Sill ledge | 1 | dark block under the leaf | runs under the lights | 0 | ends at right of frame | Thicker lower wall, face x=-0.66, top 0.80, full west wall. |
| Map and roller (`map`) | 1 map, 2 rods, 2 finials | 1, cropped at right/top | 0 | 0 | 0 | Bowed sheet 16 mm off the north wall, blue lower roller with turned finials, top batten. |
| Table and carpet (`table`) | 1 | corner and front fall | 0 | carpet corner at far left of study | 0 | 1.18 x 0.66, top 0.76; one draped carpet surface with a flared near-left corner, four feet. |
| Basin (`basin`) | 1 | 1 | 0 | 1 at far left of study | 0 | Lathe, radius 0.219, rim 0.80, overhanging nothing; sits at the table front. |
| Pitcher (`pitcher`) | 1 | 1 | 0 | 1 at far left of study | 0 | Lathe with foot, stem, flared body, handle and spout lip; stands in the basin. |
| Jewellery box and lid | 1 | 1, cropped | 0 | 0 | 0 | Box 0.30 x 0.21 x 0.10 at the table front, lid raised at its east end. |
| Blue cloth | 1 heap + 1 trailing fold | 1 | 0 | 0 | 0 | Lumped volume over the chair back and table rear. |
| Chairs (`chairs-cloth-box`) | 2 | 1 (finial and back behind the table) | 0 | 1 against the dim wall | 0 | Same Spanish chair: posts, leather seat and back, lion finials. Second one at (3.10, 0.60). |
| Entrance door | 1 | 0 | 0 | 0 | 1, right of centre | Plank door x -0.45..0.35 in an oak frame, three ledges, two strap hinges, lock plate. |
| Bench | 1 | 0 | 0 | 0 | 1, left of the door | 0.90 x 0.29, seat 0.46, four legs, stretchers. |
| Floor | 1 surface | thin strip at most | chequer with light patch | chequer | chequer to the door | Black and cream 0.30 m stone tiles, one baked texture with window patch and contact shade. |
| Plaster walls | 4 | north wall | west (window) wall | east wall, dim | south wall | North wall carries the canvas's own plaster where the painter saw it, filled outward; east and south painted procedurally, darker to the east. |
| Delft skirting (`delft-skirting`) | 4 runs | none (below the frame) | under the ledge | full run | both sides of the door | 0.11 m tiles, four-motif repeat. |
| Ceiling | 1 plank deck, 5 beams, 6 joists | 0 | 0 | 0 | 0 | Dark oak at 2.85, visible from pitch of about 35 degrees up. |

## Conscious geometry decisions

- **Eye and lens.** Horizon measured at row 753 from the casement rails; eye 1.20 m (a seated painter), focal 2310 px, vertical field 39.3 degrees, pitch -1.79 degrees. The five anchors are placed on painter rays, so they register by construction.
- **Floor.** The canvas shows no floor; the north wall stands at 2.90 m so its foot falls below the frame. Two studies show black-and-white stone and one terracotta: stone chosen.
- **Window.** The studies show two broad lights; the scene keeps Vermeer's narrow casement module (0.48 m) and repeats it six times so a quarter-turn left from the start still meets glass. One assembly only, as briefed.
- **Dark block under the leaf.** Read as a thicker lower wall (sill ledge), which also matches the left study.
- **Second chair.** The right study puts it near a corner; it stands mid-wall at z=0.60 so the quarter-turn right contains it and both routes keep clear floor.
- **Door and bench.** Door toward the window side, bench east of it, as the rear study; the bench is moved in so part of it shares the narrow frame.
- **Light.** Baked shade follows the window side of the room. A soft patch reaches the plaster above the chair and a narrow wash falls beside the rear door. [Chair and wall](../../evidence/vermeer/capture/dir-right.jpg) · [Door and bench](../../evidence/vermeer/capture/dir-back.jpg).
- **Woman's depth.** She stands at 2.45 m, behind the basin and at the table's rear-left corner, so skirt, basin and carpet do not intersect.

## Built counts

The room contains 33 meshes, 16,578 triangles, 15 materials and 15 scene textures. At reset the browser drew 12,764 triangles in 23 calls. The glazed bays, Delft skirting and panelled oak entry continue around the player. The woman’s near forearm and white shoulder cloth show their facets at close range. [Geometry reading](../../evidence/vermeer/geometry.json) · [Approach to the basin](../../evidence/vermeer/capture/route-1-basin.jpg).

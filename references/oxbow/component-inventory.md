# The Oxbow: component inventory

Camera read from the painting: hazy valley horizon at v = 0.54, vertical field 40°, pitch +1.25°, eye 1.65 m. The painter stands on a shoulder of the mountain; the ground falls ahead to a bench that carries the storm tree (about 11.6 m), crests at 15 m, and falls past the boulder (15.8 m) and the artist's ledge (21 m) to the break at 27.5 m. The valley floor is built 85 m below (scaled from the real 250 m so the whole bend fits inside the 1.8 km terrain). Valley ahead/right (−Z, +X), wooded ridge left (−X), rising forest behind (+Z). Depths are forward metres from the painter.

## Front (museum view)

| # | Component | Source u, v | Depth | Count | Planned build |
|---|---|---|---|---|---|
| 1 | Storm tree: root flare and mossy right stem to its shattered top | 0.16–0.35, 0.51–0.99 | 11.6 | 1 | Traced rounded relief; 4 roots and 9 torn splinters modelled, cross-limb traced separately at 11.4 |
| 2 | Storm tree: live leaning leader to the crown fork | 0.03–0.17, 0.20–0.58 | 11.75 | 1 | Traced relief, modelled limb behind it |
| 3 | Storm tree: bent, torn left stem arching to the frame edge | 0.00–0.17, 0.55–0.83 | 11.25 | 1 | Traced relief, torn wood modelled |
| 4 | Crown and leaf sprays | 0.00–0.25, 0.09–0.74 | 10.9–12.4 | 5 masses | Five traced foliage reliefs at their own depths, real boughs and leaf sprays behind and beside each |
| 5 | Bare twigs and dead stub | 0.08–0.14, 0.32–0.41 | 11.9 | 3 | Modelled limbs |
| 6 | Shattered stump | 0.29–0.36, 0.70–0.92 | 14.4 | 1 | Traced hard relief with modelled splinters |
| 7 | Fallen splintered top | 0.28–0.38, 0.89–0.93 | 14.25 | 1 | Traced relief |
| 8 | Great boulder | 0.35–0.55, 0.83–0.94 | 15.8 | 1 | Traced hard relief with granite backing blocks |
| 9 | Left stone | 0.03–0.11, 0.88–0.95 | 14.6 | 1 | Traced hard relief |
| 10 | Artist's ledge (lit rim rock) | 0.58–0.76, 0.89–0.96 | 21 | 1 | Traced hard relief 1.4 m thick on hidden granite stones; solid, not walkable on top |
| 11 | Thomas Cole seated with easel | 0.55–0.58, 0.90–0.94 | 20.5 | 1 + 1 | Traced cloth relief; hat, seat stone, easel and panel modelled |
| 12 | Pack, stool and furled umbrella | 0.70–0.75, 0.80–0.91 | 22 | 1 + 1 + 1 | Traced pack relief; umbrella shaft, furled cloth, tie and folding stool modelled |
| 13 | Rim shrub, lower right | 0.74–0.97, 0.90–1.00 | 14 | 1 | Traced foliage relief on modelled branches rooted at the rim |
| 14 | Wooded spur below the ledge | 0.00–0.62, 0.53–0.90 | 110 | 1 | Traced foliage relief 60 m thick over a terrain spur |
| 15 | River bend (the oxbow) | 0.42–1.00, 0.63–0.98 | 280–1130 | 1 | Painted on the valley floor; traced water sheet at the outer bend |
| 16 | Sunny hill beyond the valley | 0.45–0.74, 0.51–0.58 | 1500 | 1 | Traced rounded relief |
| — | Storm cloud, rain veils, far ranges, fields, birds | whole upper half | 1800 | — | Distant painted field |

## Left (wooded ridge, inferred from the left study)

- 3 old oaks on the uphill bank with joined crowns (5 oaks in all with those behind), 1 sapling.
- Footpath along the ridge with 4 wet rock slabs and 3 puddles, 4 boulders, ferns; 4 storm-tree limbs with leaves continuing past the left frame edge.

## Right (valley rim, inferred from the right study)

- Rim line running diagonally from the painter's right to the ledge; 6 broken shrubs and 4 rim rocks on it.
- Continuous canopy of the flank below the rim (outside the opening frame) and 26 far-wood trees.
- Painted map of fields, hedgerows, woodlots and river course on the valley floor right of the canvas.

## Behind (rising forest, inferred from the back study)

- 13 moss-edged granite treads climbing 2.6 m to a lookout slab with 4 parapet stones.
- 1 tall hemlock beside the steps, 4 more hemlocks and 2 oaks up the slope, 4 boulders, about 380 ferns over all sides.

## Anchors

| id | u, v | Attached to |
|---|---|---|
| oxbow-tip | 0.795, 0.694 | Water sheet at the outer bend |
| storm-tree | 0.065, 0.176 | Crown relief of the storm tree |
| broken-limb | 0.168, 0.550 | Shattered top of the right stem |
| artist | 0.721, 0.892 | Pack at the umbrella foot on the ledge |
| distant-crest | 0.593, 0.514 | Hill relief |

## Reconciliation with the build

- Every numbered front component exists as its own traced or modelled object at the depth listed; the table above now carries the as-built depths.
- Changed from the plan: the gully under the ledge was dropped (the ledge is solid blocked rock); the bench gained a crest at 15 m so the slope beyond is hidden from the painter and carries its own forest-floor mesh from 17.5 m; fallen top has no separate modelled timbers; steps became 13 treads and the parapet 4 stones.
- Added: cross-limb relief, flank canopy mesh, valley field map right of the canvas, lower-slope forest floor, three footpaths (descent, ridge path, to the steps).
- Still paint only: leafy sprays right of the trunk (u 0.19–0.27, v 0.64–0.88) sit on the distant spur relief; the bench ground between 11 and 15 m is projected paint; sky, rain, far ranges and fields are the distant field.
- Walking plan, pins and the two routes are in `layout.json`.

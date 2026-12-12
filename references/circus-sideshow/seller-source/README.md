# Ticket seller and crowd bake source

Reproducible producers for `public/art/circus-sideshow/seller.bin` + `seller.json` (the ticket seller)
and `crowd.bin` + `crowd.json` (the background crowd).

## Files

- `mh.py` loads the MakeHuman base mesh, skeleton and weights, and provides a linear-blend poser.
  It finds `references/figure-reconstruction/makehuman` relative to itself. Set `MAKEHUMAN_DIR` to override.
- `posing.py` and `pose_seller.py` hold the seller's pose and hand helpers, used by both bakers.
- `bake_seller.py OUTDIR` writes `OUTDIR/seller.bin` and `OUTDIR/seller.json`.
- `bake_crowd.py OUTDIR` writes `OUTDIR/crowd.bin` and `OUTDIR/crowd.json`.

## Rebake

Run from anywhere, with numpy installed. The bakers write nothing outside `OUTDIR`.

    python3 references/circus-sideshow/seller-source/bake_seller.py /tmp/seller-stage
    python3 references/circus-sideshow/seller-source/bake_crowd.py /tmp/crowd-stage

Copy the outputs into `public/art/circus-sideshow/` once checked. Both JSON files are written with
`allow_nan=False`, so only finite numbers are emitted. The crowd output reproduces the committed
`crowd.bin` and `crowd.json` byte-for-byte.

Eye winding: the eyeball triangles are wound so the outside of each eye faces out. A check that
counts triangles whose normal points away from their eye centre gives 100% outward for both eyes.

## Attribution and interpretation

- The head and body geometry is the CC0 MakeHuman base mesh (`references/figure-reconstruction/makehuman`, see its
  licence files).
- The seller is an off-frame interpretation, not a documented sitter and not visible in the painting.
  Her pose, costume and face were made for this project from the generated study in
  `references/circus-sideshow/concepts/ticket-seller-study.png`. Say so wherever she is credited.
- The seller's face pigment comes from `references/circus-sideshow/seller-pigment/`, which has its own README.

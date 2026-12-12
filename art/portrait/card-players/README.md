# Painted portrait heads: Cézanne, *The Card Players*

Assets for `loadPortraits('card-players')` in `src/atelier/portrait`: `heads.bin` + `heads.json` and one
1024×768 WebP paint atlas per man: `left-player`, `center-player`, `right-player`, `observer`. About 0.6 MB.
Hatless: hats are the scene's geometry. `heads.json` gives each skull's girth at the sweatband (`hatBand`).

- **Geometry:** the CC0 MakeHuman base-mesh head (https://github.com/makehumancommunity/makehuman, commit
  a8bc2d54ff0ac92e78ff71431b1023eda42bf482), the same topology as the Socrates pack. Each man is warped to
  his own painted landmarks and given his anatomy (`tools/portrait_bake/roles.py`). His short hair,
  hairline and sideburns are grown to the painted front, profile and back silhouettes. The left player's
  short beard is grown the same way. The right player's and the observer's moustaches stand off the
  upper lip only; any stubble stays in the paint.
- **Paint:** `references/figure-reconstruction/card-players-heads.webp`, an AI-generated head study sheet
  after the four men (rows in role order; columns front / left profile / back). It is baked once onto
  the surface from the views that saw each point. The unseen side takes the mirrored profile. The
  crown, which no view sees, borrows the hair strokes of the back and profile views, so Cézanne's colour
  planes and short marks continue all round. The paint is graded toward the flesh and hair colours of
  Paul Cézanne, *The Card Players* (1890–92; The Metropolitan Museum of Art, 61.101.1; public domain;
  `public/art/card-players/original.jpg`).
- **Neck:** as for every pack (see [the Socrates pack's README](../README.md#neck-and-joining)): an even cut
  ring, a short underlap tube, and `neckRing` / `underlapRing` / `skin` for joining a collar.
- **Calibration guide:** `references/portrait-bake/card-players-guide.webp` is the sheet with every
  hand-read landmark the cameras were fitted to (`tools/portrait_bake/collections_cfg.py`).
- **Rebuild:** `python3 tools/bake_portrait_assets.py --collection card-players` from the tracked MakeHuman files in `references/figure-reconstruction/makehuman/` (see the Socrates pack's README for `--src`, `--refs`, `--out`, `--work`), byte-reproducible for a given version of the bake tools.
  Input SHA-256 hashes are recorded in `heads.json` → `provenance`.

# Painted portrait heads

Assets for `src/atelier/portrait` (`loadPortraits()`): `heads.bin` + `heads.json` (shared head
topology and UV, per-role positions and vertex paint) and one 1024×768 WebP paint atlas per role
(`socrates`, `youth`, `crito`, `plato`). About 0.55 MB together.

- **Geometry:** the head of the MakeHuman base mesh (`base.obj`, body group above a neck cut, plus
  the helper eyeballs), with its own UV islands repacked. MakeHuman assets are CC0
  (MakeHuman Team, https://github.com/makehumancommunity/makehuman, commit
  a8bc2d54ff0ac92e78ff71431b1023eda42bf482). The skeleton/weights file was used only to analyse the
  head region. Each role is warped to painted landmarks, given its own brow/cheek/jaw/nose/age
  shape, and its hair and beard are grown as one surface to the painted silhouettes.
- **Paint:** an AI-generated head study sheet made for this project (front, profile and back of each
  role), baked onto the surface from the views that saw each point, then graded toward the colours of
  Jacques-Louis David, *The Death of Socrates* (1787; The Metropolitan Museum of Art, 31.45; public
  domain).
- **Rebuild:** `python3 tools/bake_portrait_assets.py --collection socrates` from a clean checkout. Every
  input is tracked: the MakeHuman files `base.obj`, `default_weights.mhw`, `default.mhskel` (byte-identical
  to the upstream commit above, with their `LICENSE.md`) in `references/figure-reconstruction/makehuman/`,
  and the head sheet `references/figure-reconstruction/socrates-heads.webp` (a lossless WebP,
  pixel-identical to the `head-sheet.png` it was first baked from). Optional `--src DIR` (MakeHuman files),
  `--refs DIR` (sheets), `--out DIR` (packs root; defaults to `public/art/portrait`, so pass a temporary
  directory to compare before replacing) and `--work DIR` (scratch; defaults to
  `<system temp>/portrait-bake-work/<collection>`) override them. Nothing outside the repository and the
  system temp directory is read. Input SHA-256 hashes (`base.obj`, `default_weights.mhw`, `default.mhskel`,
  the sheet) are recorded in `heads.json` → `provenance`; their values are those of the tracked files.
  The posable body asset for the same scene is baked from the same MakeHuman files by
  `python3 tools/socrates_figure_asset.py [SRC_DIR [OUT_DIR]]`.
- **Environment:** the published packs replay byte for byte with Python 3.9.6, NumPy 2.0.2 and Pillow
  11.3.0 built with libwebp 1.5.0. The tools need only NumPy ≥ 2.0 and a Pillow with WebP support, and
  they avoid APIs that newer NumPy removed (2-component `np.cross` is gone by 2.5). Under other versions
  the bake runs and gives the same heads, but the bytes may differ: NumPy's floating-point reductions
  can move the last bit of some values (with NumPy 2.5.5, a few neck-strip UVs shift by about 1e-17), and
  other libwebp encoders write different WebP bytes. To check a rebuild byte for byte, use that
  environment.

## Neck and joining

Every head, in every pack, ends in an even neck rather than torn polygons. The MakeHuman neck is cut by
a level plane, with crossing faces clipped to it. Just above the cut, the base mesh's trapezius flare
is taken back to the neck's own column (skin only; beards and hair are left alone). Below the cut, a
short tube of four rings carries on: it leaves along the neck's surface, without a crease and never
flaring outward, then tapers inward 0.2 head units to a level bottom ring, capped flat. That tube is
the underlap: a body's neck or collar that meets the cut ring hides it. Its paint fades from the
head's projected neck paint into the head's own neck skin colour, keeping some brush texture.
Everything is in the baked mesh and atlas; nothing depends on the camera.

`heads.json` → `variants.<role>` and the runtime's `userData.portrait` carry what a scene needs to
join its own neck or bridge:

- `neckRing`: the ordered cut boundary, starting at the throat (largest +z), running toward the
  sitter's left (+x), round the nape and back. It is nearly level: heights differ by under 0.04 head
  units after each role's shaping. It has 42 points (84 for Madame X).
- `underlapRing`: the tube's level bottom ring, in the same order and with the same count.
- `neck`: the centre of `neckRing`.
- `skin`: the head's representative neck skin, sRGB hex. It is the median of its own painted bare
  neck above the cut.
- `beardBottom`: the lowest beard hair, or the chin when there is no beard.

Units: head units (crown to chin = 1); +y up, +z toward the nose, +x the sitter's left; origin at the
head centre (`heads.json` → `units`). These are the local coordinates of the group `add()` returns,
because that group is scaled by the head height: `group.localToWorld(p.clone())` gives world metres.

Other pictures have their own packs in subdirectories, each loaded only by its scene:
[`card-players/`](card-players/README.md) (`loadPortraits('card-players')`) and
[`madame-x/`](madame-x/README.md) (`loadPortraits('madame-x')`).

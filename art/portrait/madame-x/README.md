# Painted portrait head: Sargent, *Madame X* (Virginie Gautreau)

Assets for `loadPortraits('madame-x')` in `src/atelier/portrait`: `heads.bin` + `heads.json` and the
1024×768 WebP paint atlas `gautreau.webp`. About 0.7 MB. Her height (crown to chin, `sourceHeightDm`)
is measured on the cranium in front of the ears, excluding the chignon. The jewelled crescent is not
painted on: the runtime builds it as a small mesh (`<name>:crescent`) at `variants.gautreau.crescent`.

- **Geometry:** the CC0 MakeHuman base-mesh head (https://github.com/makehumancommunity/makehuman, commit
  a8bc2d54ff0ac92e78ff71431b1023eda42bf482). It is subdivided once, then refined again (conforming,
  watertight) over the crown and nape, so that the knot and the locks carry real relief. The head is
  warped to her landmarks and given a feminine anatomy: a slim jaw and chin, no brow ridge, a fine
  nose with a lifted tip, a slender neck. Her swept hair is grown to the painted silhouettes. Every
  view's outline bounds the whole head, far side included. The profile governs, so the dip before the
  knot stays a dip. The chignon is a compact knot high on the rear crown. The swept hair under it is
  a lower shell, filled in from the hair around it. The knot is an ellipsoid fitted to its outline in
  the profile and back views, kept inside those outlines with a soft minimum. It joins the hair
  through a tight fillet. Its rolled layers are relief taken from its own painted brushwork, so lit
  rolls stand out and the dark grooves between them sink. A few locks hang at the nape where the
  sheet paints them: hair grown along rays out of the neck to the painted hair edge. They slope into
  the neck with no ledge, and the swept mass above them thins into the neck.
- **Paint:** `references/figure-reconstruction/madame-x-head.webp`, an AI-generated head study sheet of
  the sitter (front / left profile / back). Her own right profile comes from John Singer Sargent,
  *Madame X (Madame Pierre Gautreau)* (1883–84; The Metropolitan Museum of Art, 16.53; public domain;
  `public/art/madame-x/original.jpg`, crop (340, 170)–(540, 420) at 2.8×). That profile sets the
  midline of her nose, lips and chin, and its painted skin is the strongest source for that side of
  her face. The sheet supplies everything the painting does not show. The paint is graded toward
  Sargent's lavender-white flesh and dark auburn hair. Where the pin lay over the hair, the hair just
  below it continues. The jewel is cut out of every view, including the museum profile, so it is
  never painted onto the hair. The only crescent is the mesh, set at its painted place and lowered
  until its lower curve sits in the hair.
- **Neck:** as for every pack (see [the Socrates pack's README](../README.md#neck-and-joining)). Her
  `neckRing` has 84 points, twice the others', because the mesh is subdivided.
- **Calibration guide:** `references/portrait-bake/madame-x-guide.webp` is the source exactly as baked
  (the sheet plus the museum profile cell). It carries every landmark, the chignon outlines (green) and
  the crescent outlines (red).
- **Rebuild:** `python3 tools/bake_portrait_assets.py --collection madame-x` from the tracked MakeHuman files in `references/figure-reconstruction/makehuman/` (see the Socrates pack's README for `--src`, `--refs`, `--out`, `--work`), byte-reproducible for a given version of the bake tools. Input
  SHA-256 hashes are recorded in `heads.json` → `provenance`.

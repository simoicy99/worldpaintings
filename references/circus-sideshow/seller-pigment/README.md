# Ticket seller head pigment

For the author of the seller's body and scene: how to sample `public/art/circus-sideshow/seller-pigment.webp`.

## Source and attribution

`source-heads.png` is two lossless crops (front view, her left profile) of
`../concepts/ticket-seller-study.png`, a **generated study**. It is an off-frame interpretation made for
this project, not Seurat's paint and not a documented sitter. The museum painting shows none of these
views. Say so wherever the seller is credited. The head geometry is the CC0 MakeHuman base mesh
(`references/figure-reconstruction/makehuman`, see its licence files).

What is invented by the bake: her right side (the left profile mirrored, tone matched to the front view),
the back of the head, nape and backs of the ears (dabs tiled from the study's hair and neck), and the
sclera around each iris.

## Rebake

    python3 references/circus-sideshow/seller-pigment/bake.py --preview /tmp/seller-pigment-preview

Needs numpy and Pillow, reuses `tools/portrait_bake/{core,camera}.py`. Deterministic. The preview is an
unlit render of the neutral head at eight angles (`sheet.png`).

## Coordinates

All inputs are **unsculpted** `base.obj` vertex positions `V0`, in MakeHuman decimetres: +y up,
+z out of her face, +x her left. Compute UVs from `V0`, never from sculpted or posed positions, so
paint stays on its vertex while you change the shape.

    t = atan2(x, z - 0.45) / pi                      # -1..1, 0 = front
    u = 0.5 + 0.5 * (1.6*t - 0.6*t*abs(t))           # more texels in front
    v = clamp((y - 5.6) / 3.0, 0, 1) * 704/832       # v UP

`v` is up, which matches three.js `TextureLoader`'s default `flipY = true`. In numpy, import
`sample_uv` from `bake.py` instead of retyping it.

    t = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}art/circus-sideshow/seller-pigment.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;

### The seam

`u` wraps at the back of the head. In any triangle whose `u` values differ by more than 0.5, add 1 to
those below 0.5. That needs a duplicated vertex (same position and normal, new `u`). With
`RepeatWrapping` it then samples correctly.

### What to texture

- **Skin**: body faces with rest `y > 5.6` (the whole head and neck). Below that, keep your own colours.
  The collar covers the lowest rows, which are plain dabbed skin.
- **Set the material colour or vertex colour to white** on those faces. The texture already holds
  lips, brows, lids, blush and the study's warm side light, so your procedural face paint must not be
  multiplied over it.
- **Light it gently.** The study's lighting is baked in. Full directional shading will double it.
  Something like `0.8 + 0.2 * ndotl`, or emissive plus a weak diffuse, keeps it stable over turns.
- **Hair shell** (optional): a shell vertex offset from skin vertex `i` can take `sample_uv(V0[i])`, which
  lands in the hair paint above the hairline: front centre at about `y = 8.05`, lower toward the temples.
  Locks and the bun have no unwrap. Colour them from the palette, around `#3a2628` with `#6e3e2a` lights.

### Eyes

Two eyeball patches sit in the top strip. For a point on your eyeball sphere with unit direction `d`,
and a gaze frame `gaze`, `right` (the viewer's right, i.e. her left, `+x` when gazing along `+z`) and `up`:

    a = dot(d, right);  b = dot(d, up)               # use only the front hemisphere, dot(d, gaze) > 0
    cx, cy = (64, 64) for her LEFT eye, (192, 64) for her RIGHT
    u = (cx + 60*a) / 768
    v = 1 - (cy - 60*b) / 832                        # v UP

Rear hemisphere: clamp to the patch rim (`a, b` normalised to length 1), or give it a flat colour.
In `bake_seller.py` terms, `tu = cross(gaze, up_world)` points to the viewer's **left**, so
`right = -tu` and `up = tv`. Check once that the catchlight sits up and toward the viewer's right.
The pupil is at the gaze direction, so aiming the sphere aims the eye.

**Wind the eyeball triangles to face outward** (counter-clockwise seen from outside). Inward-wound eyes are
culled at the front, so the browser shows the inside of the back of the ball: blank sclera, no iris. The
offline preview does not cull and will not catch it.

## Landmarks

The `FRONT` and `SIDE` tables in `bake.py` hold every correspondence: a pick on an orthographic render
of the neutral head, and the matching pixel on the study sheet (eye corners, lids, brows, nose tip, alae,
nostrils, lips, chin, cheek edges; in profile also the ear and jaw angle). Each view gets a fitted
orthographic camera plus a small smooth 2D warp that pins the landmarks to under 1 sheet pixel.
That figure measures the pins only, not likeness between them.

Keep the image non-square: `seller.ts` treats a square atlas as MakeHuman's own UV layout.

## Limits

- Lighting is baked, and her right side is a mirror of her left.
- There is one painted expression. Lids do not blink and the mouth does not open.
- The back of the head is generic hair dabs and should sit under the hair shell and bun.
- The three-quarter study view is not projected.

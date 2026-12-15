# Character backs in the walkable paintings

Historical note from 14 December 2026. This report covers the 20 scenes in the first survey. The collection-wide recheck of all 145 works is in [collection-recheck.md](collection-recheck.md).

Source baseline is commit 1a6d25e, and the survey date is December 14 2026.

## Diagnosis

A figure can look right from the opening view because that is the view the painting was made from. When the camera turns to the reverse, the back has to be built from the same few painted pixels, and parts the painting never showed, such as the back of a head or a hidden shoulder, are simply missing. On the 20 scenes we selected, 13 of the 20 routes gave a usable angle and 7 did not, and this report makes no claim about other scenes.

Projection of a surface patch toward the painting shrinks toward zero as that patch turns edge-on, so a handful of original texels can stretch across a large region as the player moves. For that reason, raising texture resolution cannot reveal surfaces the painting never showed, and painting the back cannot fix detached shoulders, because the gap is in the shape rather than the color. The knitter is the direct example. Its trace cut away hair that the brim hides, so the hair was never in the model. The ticket seller is a different case. That figure exists behind an opaque wall, so the body is there but cannot be seen from the reverse. Turning the camera alone cannot fix either case. In the knitter the hair must be restored to the model, and behind the ticket seller's wall the view stays blocked.

The low-cost priority for future repairs is to complete connected shapes and contacts for nearby characters before painting the back, then add separate, surface-anchored color for hidden regions, and finally a visibility check. This report separates what we measured, what we inspected by eye, and what we infer from published methods.

## The gap

The movement checks were correct. The 3,080 passing checks confirmed camera movement, endpoints and jumps. None of them asked whether the subject was visible from the new position.

The older [collection_walk.py](../tools/capture/collection_walk.py) exercise made the gap worse. Its back view rotates the camera 165 degrees from the initial yaw of the walk it follows. Each walk ends somewhere different, so that rotation often leaves the camera facing away from the subject. [figure_view_check.py](../tools/figure_view_check.py) measures fixed crops on only three oblique poses. A figure can pass all three crops and still have a flat or empty reverse.

## Five implementation paths

Our figures come from different routes, and each one fails in its own way.

**Curated depth studies.** [study-terrain.ts](../src/studio/geometry/study-terrain.ts) builds one curved surface pinned to viewer rays in 100 curated depth studies. The people in these studies are not independent bodies. A reverse view shows the same bent surface from behind.

**Uploads.** [image-world.ts](../src/studio/image-world.ts), together with [build.ts](../src/studio/geometry/build.ts) and [shaders.ts](../src/studio/geometry/shaders.ts), uses salience and depth to isolate a rounded subject. That can produce a softened reverse. In the code we reviewed, limbs the painting does not show are not inferred, so a hidden arm stays absent.

**Atelier relief.** [relief.ts](../src/atelier/relief.ts) displaces two matching silhouettes along painter rays, and the `aPaint` attribute gates which source pixels count. The method adds little new anatomy. At oblique angles the projected texels lose coverage, leaving holes and stretched edges. The `ownPaint` path in [index.ts](../src/atelier/index.ts) averages one base color per cut-out, which flattens an entire outfit into one tone. The common cloth fallback in [shaders.ts](../src/atelier/shaders.ts) did the same until this pass (see [What changed in this pass](#what-changed-in-this-pass)).

**Paris figures.** [figures.ts](../src/scenes/paris/figures.ts) and [paint.ts](../src/scenes/paris/paint.ts) give the principal bodies dedicated rear plates. The `through` path in paint.ts darkens projected paint on some secondary walkers and on hats. That is a known risk for figures the dedicated plates do not cover.

**Portrait module.** [portrait/index.ts](../src/atelier/portrait/index.ts) uses static fitted heads with face, profile and back paint baked to UV space. It helped Madame X and Card Players in our inspections. It gives no guarantee of separate coat and hair contacts.

## What the walk survey measured

[character_rear.py](../tools/capture/character_rear.py) replays a walk for 20 hand-built scenes. The camera moves with the public W, A, D and Space controls. Routes are planned offline from each scene's `canStand` grid. `setLook` only aims the camera, so the result does not depend on where the figure looks. The reported angle is the camera-to-subject angle on the ground, compared with the original view. It is not a gaze measure. The 20 scenes were selected by hand, so they do not represent the whole collection. Routes are saved in [routes.json](../evidence/character-backs/routes.json), and the matched views are on the [review page](https://simoicy99.github.io/worldpaintings/review/characters/).

Each world name links to its rear view image. The four changed worlds link to their matched views on the review page.

| Survey result | Worlds | Detail |
| --- | --- | --- |
| Rear angle short of 110 degrees | [socrates](../evidence/character-backs/socrates-rear.jpg) (95.8°), [vermeer](../evidence/character-backs/vermeer-rear.jpg) (89.3°) | No tested route reached 110 degrees |
| Angle reached, subject hidden | [circus-sideshow](../evidence/character-backs/circus-sideshow-rear.jpg) (168.4°), [dutch-arbor](../evidence/character-backs/dutch-arbor-rear.jpg), [horse-fair](../evidence/character-backs/horse-fair-rear.jpg), [harvesters](../evidence/character-backs/harvesters-rear.jpg), [delaware-crossing](../evidence/character-backs/delaware-crossing-rear.jpg) | Opaque booth wall, solid leaves, or other nearby geometry |
| Reverse or oblique view for inspection | [paris](../evidence/character-backs/paris-rear.jpg), [childs-bath](../evidence/character-backs/childs-bath-rear.jpg), [snap-the-whip](https://simoicy99.github.io/worldpaintings/review/characters/#snap-the-whip) (178.6°), [madame-x](../evidence/character-backs/madame-x-rear.jpg), [dance-class](../evidence/character-backs/dance-class-rear.jpg), [knitting](https://simoicy99.github.io/worldpaintings/review/characters/#knitting) (177°), [card-players](../evidence/character-backs/card-players-rear.jpg) (111.5°), [grande-jatte](../evidence/character-backs/grande-jatte-rear.jpg), [prayer-mosque](https://simoicy99.github.io/worldpaintings/review/characters/#prayer-mosque), [moulin-rouge](../evidence/character-backs/moulin-rouge-rear.jpg), [song-lark](../evidence/character-backs/song-lark-rear.jpg), [moonwatchers](https://simoicy99.github.io/worldpaintings/review/characters/#moonwatchers), [gulf-stream](../evidence/character-backs/gulf-stream-rear.jpg) | Inspection only, not visual passes |

Classifications before and after this pass: [before](../evidence/character-backs/baseline.json) and [after](../evidence/character-backs/after.json).

The survey table measures angles. Visibility is judged by hand, and the next table records those judgments. These are observations, not approvals.

| World | Observation |
| --- | --- |
| paris | Hair is blocky, but coat seams stay separate |
| childs-bath | Dress shows streaking |
| snap-the-whip | Before this pass, the raised arm floated at 178.6 degrees, separated from the body's depth layers. Loose sleeves are now closed and braces are reattached to shirts. Shapes are still simplified. |
| knitting | Before this pass, an air gap appeared at 177 degrees. `buildSolids` in [figure.ts](../src/scenes/knitting/figure.ts) had carved the hair to the visible outline, including where the brim occluded it. The fix restored that hidden hair, and the gap is closed. |
| moonwatchers | Before this pass, reverse faces were featureless because the men face away in the original. Faces are now speculative, adapted from two Card Players heads. |
| prayer-mosque | Before this pass, robe, cap and arm blended together. Turban and garment regions are now painted on three closed reliefs. Full anatomy is still missing. |
| grande-jatte | Narrow, cropped figure |
| dance-class | The master's torso is simplified |
| moulin-rouge | Orange hair and simplified hand |
| song-lark | Simple dark folds |
| gulf-stream | Sculpted seated figure |
| madame-x, card-players | Profile detail survives |

## Why the checks missed this

Movement checks measure whether the camera moved correctly. The subject check is a separate question. The older back view used a fixed rotation, and the crop check looked at only three poses. Neither one measured visibility from behind. The survey adds the angle measurement and a visibility finding, but the visual review is still manual.

## External methods and their limits

Published methods solve the same missing-back problem, but they assume different inputs.

- [Depth Anything V2](https://github.com/DepthAnything/Depth-Anything-V2) estimates relative depth. It does not recover surfaces the image does not show.
- [Shih et al.](https://shihmengli.github.io/3D-Photo-Inpainting/) cut stretched edges and fill disocclusions to support limited camera movement. The method targets scenes rather than full humans.
- [World Labs](https://worldlabs.ai/blog/marble-world-model) invents missing content and accepts camera angles to guide results. It does not guarantee that a missing person appears. We use Three.js, and no World Labs output is part of this pipeline.
- [ECON](https://econ.is.tuebingen.mpg.de/) uses a body prior and inferred front and back normals to build clothing.
- [SiTH](https://sith-diffusion.github.io/) hallucinates rear texture separately, then fits it using both views and a body prior.
- [ConTex-Human](https://openaccess.thecvf.com/content/CVPR2024/papers/Gao_ConTex-Human_Free-View_Rendering_of_Human_from_a_Single_Image_with_CVPR_2024_paper.pdf) still completes the sides when front and back views are given, which leaves a texture transition.
- [CHROME](https://openaccess.thecvf.com/content/ICCV2025/papers/Dutta_CHROME_Clothed_Human_Reconstruction_with_Occlusion-Resilience_and_Multiview-Consistency_from_a_ICCV_2025_paper.pdf) uses four pose-guided views for partially occluded figures.
- [Debevec et al.](https://www.pauldebevec.com/Research/VDTM/) track visibility per polygon before blending source textures, and fill unseen triangles separately.

These are photo benchmarks. They are not validation on period paintings, where the source has one view and no photographic depth.

Two texture-side references describe our bake risks. Unreal's [UV channel guidance](https://dev.epicgames.com/documentation/en-us/unreal-engine/using-uv-channels-with-static-meshes-in-unreal-engine) notes that overlapping UVs repeat texture and risk discontinuities and stretching. Foundry's [Mari guide](https://learn.foundry.com/mari/8.0/Content/user_guide/controlling_paint/mask_what_you_can_paint_on.html) describes backface and depth masking for paint. Our repeats are literal copies of source texels across surfaces, which is a different failure from the invented second face in generative Janus artifacts.

## Recommendations

These are proposals, not verified fixes. Listed in rough priority of cost.

1. Keep observed masks and inferred masks separate, so inferred pixels are never treated as seen.
2. Depth-test the texture bake to the UV, so hidden surfaces receive no paint.
3. Reconstruct the missing body under clothing before painting garments.
4. Vary garment color by height and surface. The common cloth fallback does this now with 16 height samples. The `ownPaint` path still averages one base color per cut-out.
5. Use guided multiview only offline, and only for occluded figures.
6. Keep user uploads local. Do not send a user's image to a third-party service to supply a missing back.

## What changed in this pass

The common cloth fallback in the atelier now takes 16 height samples of its assigned source pixels, which adds modest grain and folds on off-axis surfaces. It adds no body anatomy ([shaders.ts](../src/atelier/shaders.ts)). Knitting restores hair geometry under the occluding brim, so the hat sits on the hair ([figure.ts](../src/scenes/knitting/figure.ts)). Moonwatchers adapts two Card Players heads for the faces, so the identities are speculative ([index.ts](../src/scenes/moonwatchers/index.ts)). Snap the Whip fixes gaps in the sleeve connections and braces, but the shapes remain simple ([figures.ts](../src/scenes/snap-the-whip/figures.ts)). Prayer in the Mosque models painted turban and garment regions on three closed reliefs, but it still lacks full anatomy ([figures.ts](../src/scenes/prayer-mosque/figures.ts)).

### Matched camera check

These are local production captures at 820 by 540 in Chrome. Opening, reverse, jump and quarter camera readings matched in all 20 before and after replays. See the [walk measurements](../evidence/character-backs/walks/) and [pixel differences](../evidence/character-backs/pixel-differences.txt). The phrase "geometry unchanged" in the raw pixel log refers only to the camera readings, not to the meshes.

The table covers four matched views, measured from paired JPEGs. Each value is the fraction of pixels where any 8-bit RGB channel changed by more than 20 units, rounded to two decimal places.

| World | Opening | Reverse |
| --- | --- | --- |
| knitting | 0.02% | 2.27% |
| moonwatchers | 0.00% | 2.44% |
| prayer-mosque | 0.00% | 19.34% |
| snap-the-whip | 0.19% | 4.30% |

These values measure only the extent of visible change. They are insensitive to smaller changes, JPEG compression may affect them, and they are not a quality score.

On the deployed site, [controls-chrome.json](../evidence/character-backs/controls-chrome.json) and [controls-webkit.json](../evidence/character-backs/controls-webkit.json) each passed 106 control checks on the live site, including mobile emulation, which is not a physical handset. [reverse-links.json](../evidence/character-backs/reverse-links.json) shows that all four reverse links and Reset returned to the recorded poses on desktop and portrait sizes. The phone screenshot is [controls-phone.png](../evidence/character-backs/controls-phone.png).

## Proposed acceptance protocol

This is a proposal and has not been adopted. A change would pass only after a human reviews the matched views for each case below.

1. Both profiles of each figure.
2. The rear quarter view.
3. A true reverse view.
4. Jumps, checked at apex and landing.
5. Hand contacts with props and other figures.
6. Occluders, including the booth wall and foreground geometry.
7. The regression opening, compared against the baseline.

## Replaying the survey

Run from the repository root:

```
python3 tools/capture/character_rear.py BASE_URL OUTDIR [WORLD ...] [--plan-url URL] [--routes PATH]
```

To replay the four worlds changed in this pass against the published site, with the saved routes and output in `/tmp`:

```
python3 tools/capture/character_rear.py https://simoicy99.github.io/worldpaintings/ /tmp/character-backs-replay knitting moonwatchers snap-the-whip prayer-mosque --routes evidence/character-backs/routes.json
```

The script exits 1 if any world is FAIL or BLOCKED. It exits 0 only when every world is POSE ONLY. FAIL covers a movement check failure, a browser error, a Vite error overlay, or a missing or stale route. The two angle shortfalls are FAIL. BLOCKED means movement passed but a survey finding records that the subject is hidden, which applies to the five occluded worlds. POSE ONLY means movement passed with no finding, and it still awaits visual inspection, so a zero exit does not approve a back view.

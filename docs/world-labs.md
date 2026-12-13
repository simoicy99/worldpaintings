# Building a walkable world from one picture

December 12, 2026. We walked existing apps, studied papers and code, and have not generated anything with Atlas. The existing Bedroom is the control for the experiment at the end of this guide.

## Recommendation

Keep our Three.js viewer, walkable floor and collision checks. Test World Labs on the walls and background of [The Bedroom](https://www.artic.edu/artworks/28560/the-bedroom) while keeping the bed, chair legs and jug as solid, individually lit models. Compare both versions along the same two paths before spending money on more paintings.

The reason is a concrete failure seen in a close relative of this idea. The [Musée du Monde](https://worldlabs.ai/labs/showcase/musee-du-monde) demo by Ankur Jain, Jake Kang and Vatsal Bajaj was generated with Marble. Its bedroom reproduced this sequence in one run.

| Key | Duration | Position (x, y, z) | Observed |
|---|---|---|---|
| W | 1.17 s | (0.20, 1.60, -2.32) | Clear, near the bed |
| D | 0.82 s | (1.86, 1.60, -2.18) | Soft, mostly black blobs, persisting at rest |
| A | 0.56 s | (0.74, 1.60, -2.28) | Clear again |

Positions are as displayed in the demo. This is one run and the cause is unknown. The same key timing stopped near our bed with a blurry duvet, though our route could differ. The result says nothing about Atlas quality, so the experiment below targets this pattern of movement followed by a stop.

Every place we let visitors stand should survive a turn, a jump and a step back. A route that forces the visitor to face forward fails that test.

## What the field tests showed

On December 12 we ran a fresh headless Chrome session on desktop at 991 by 623 pixels, driven by keyboard and mouse. All external tests ran in desktop Chrome only, so phone performance is untested.

The [live Musée du Monde browser](https://museedumonde.vatsalbajaj.com/) builds its hub and paintings as separate Gaussian splats. Portals linked by Three.js and [Spark](https://github.com/sparkjsdev/spark) handle movement between them, with preloads and crossfades. Inside The Starry Night, the curved impasto overhead held together better than the roof edges close to the camera. The bedroom in Arles had convincing walls, a bed, a believable point of view and visible brushwork on approach.

Chrome Resource Timing on a cold open counted seven unique SPZ response bodies totalling 206,515,029 bytes. The hub accounted for 29,269,240 bytes and the bedroom for 28,619,516 bytes. Six painting requests started together about 2.94 seconds into the run. Loading 45 scenes at the mean size of those six paintings would total about 1.33 GB in a naive preload. These are download observations only. The start points differ, the painting versions may differ, and the controls differ, so this is not a controlled comparison and says nothing about GPU memory.

Our [own Bedroom](https://simoicy99.github.io/worldpaintings/?world=bedroom) sent 2,212,973 encoded bytes in total, including the page, scripts and artwork. We could use some of the demo's detail in the blanket folds, where our texture blurs as the camera approaches.

We also walked the [Spark valley demo](https://sparkjs.dev/examples/mobile-joystick/), whose [code is public](https://github.com/sparkjsdev/spark/blob/main/examples/mobile-joystick/index.html). The valley.spz file is 6,752,303 bytes. It looked good at first. Gaps and ragged foliage appeared behind the roofs as we sidestepped.

## Where World Labs stands

Marble and World API credit purchases stopped on December 8, 2026, according to the [official discontinuation notice](https://docs.worldlabs.ai/discontinuation.md). The legacy app and API close on January 8, 2027. Avoid any new Marble dependency. Living Scrolls below used Marble, so treat it as a method only.

## How Atlas works

Atlas takes a set of camera poses. It denoises each new view conditioned on the earlier views, can output depth with each view, and repeats this step along the path. [Section 3 of the Atlas paper](https://arxiv.org/html/2612.12474v1) describes this loop and discusses long sequence drift, since each new view depends on earlier generated views and small errors can accumulate.

For that reason, generate poses close to the earlier views, so each new view has enough overlap to condition on. Then return to the start pose and compare the last view with the first. A mismatch on that loop check is a direct measure of drift.

Table H6 of the paper reports the single-view ablation on DL3DV. Adding depth at selected pixels cut scale failures from 50 percent to 2 percent. A failure there means a result more than a factor of 1.5 too large or too small on a test scale from 0.25 to 4. The paper also notes that several overlapping views already fix much of the scale uncertainty. This is a research metric on photographs. The results describe scale on that dataset. Painting fidelity and API access to those internal tokens are separate questions.

A single picture is missing evidence about surfaces hidden behind objects and about scale, so single-view results are a weak basis for a room.

Start by [estimating the camera pose and depth](https://docs.atlas.worldlabs.ai/build-a-scene) of the source, or supply a calibrated view. Raw RGBD means one colour image plus one depth image for each view. The [Atlas splat guide](https://docs.atlas.worldlabs.ai/scene-to-splats) converts these into splats, and an SPZ file is the compressed form of that splat set. Gaussian splatting stores a scene as many small soft blobs, each with a position, size, colour and opacity. The [3DGS project page](https://repo-sam.inria.fr/fungraph/3d-gaussian-splatting/) explains the method.

A splat is for drawing. Collision is a separate mesh. Interactive video demos such as [Frameboy](https://worldlabs.ai/blog/atlas-realtime) and [Genie 4](https://deepmind.google/blog/genie-4-a-new-generation-of-world-simulation/) show interactive generated video. They are not evidence of exportable, tested collision.

## Building a room from Atlas

For a reproducible scale, use five positions in metres from our [model survey](../references/bedroom/overhead.txt). These describe our interpretation of the room.

- Window, bottom corner where the two shutter leaves meet, (-1.09, 0.98, -4.10)
- Far chair, top of its right back post, (-0.46, 0.96, -3.66)
- Bedpost, floor contact of the near footboard post, (0.32, 0.00, -1.55)
- Landscape frame, top-left corner, (-0.43, 1.92, -4.41)
- Washstand, right tip of the tabletop, (-0.64, 0.72, -2.94)

The five picture points in [anchors](../references/bedroom/anchors.json) let us test how accurately those positions project back onto the image. The [depth guidance](https://docs.atlas.worldlabs.ai/depth-guided-generation) page describes how known depth constrains generation.

The [build guide](https://docs.atlas.worldlabs.ai/build-a-scene) and [scene to splats guide](https://docs.atlas.worldlabs.ai/scene-to-splats) suggest eight to sixteen posed colour and depth images per room. The [best practices](https://docs.atlas.worldlabs.ai/splat-best-practices) aim for about 50 percent overlap between neighbouring views. Reject any return view that shows doubled or moving furniture. Check sky, foliage, faces and chair legs by eye.

Preview the raw RGBD in the [Spark rendering notes](https://docs.atlas.worldlabs.ai/rendering-with-spark) before converting, so a bad capture is caught before paying for splat conversion.

Collision is a separate request. The [splats to mesh endpoint](https://docs.atlas.worldlabs.ai/api-reference/splats2-mesh) produces only the visible surfaces, with optional upright box proxy colliders. Check those colliders at stairs, rails and jump heights. A box that fits a sofa may block a staircase.

## Peer methods and what they teach us

| Source | Idea | Takeaway for us | Constraint |
|---|---|---|---|
| [Living Scrolls](https://worldlabs.ai/labs/showcase/living-scrolls) by Chelsea Xinyi Chen and Inyoung Cho | Stitched four images from family ink paintings, made surroundings with Marble, used Tripo AI to model and rig painted elements, and animated a waterfall splat | Model painted figures and objects as separate rigged meshes, and keep the splat for scenery | Marble is scheduled to close in January 2027 |
| [Ian Curtis's controller](https://github.com/icurtis1/third-person-controller-splat) | Spark splat for looks, separate GLB collision geometry, and Rapier for movement and jumping | Collision is its own asset, so a heavy splat does not have to carry physics | His example pins Three.js r180 and our gallery uses r187, so keep his movement code out of our test integration |
| [His shadow code](https://github.com/icurtis1/third-person-controller-splat/blob/main/src/main.ts#L16-L28) | Transparent shadow receiver drawn after splats, depth test on, depth writes off | Ground the chair legs with it, and skip shadows already painted into the source | Check the Three.js version before copying the code |
| [Browser collider authoring](https://github.com/icurtis1/splat-collider-builder) | Draws simple volumes over splats and exports GLB | Author collision in the browser beside the splat, then load the GLB with it | Boxes are approximate, so check stairs and rails |
| [WorldGen](https://arxiv.org/html/2511.16825v1) | Layout first with a navmesh, then rebuild single objects | Plan the walkable floor before generating detail | Layout errors carry into every later step |
| [HY-World 2](https://github.com/Tencent-Hunyuan/HY-World-2.0/blob/main/hyworld2/worldgen/README.md) | Obstacle-aware camera routes, novel views and reconstruction | Choose capture poses around the bed and door | The README recommends at least four GPUs for worldgen |
| [SAM 3D Objects](https://github.com/facebookresearch/sam-3d-objects) | Masked pose, texture and shape for props | Rebuild a chair or lamp as its own object | Needs a clean mask and may drift from the painted style |
| [SAM 3D Body](https://github.com/facebookresearch/sam-3d-body) | Masked or keypoint-prompted hand and body pose | Pose the Circus seller's body and hand | No guarantee for a fully clothed figure behind a counter |
| [PSHuman](https://penghtyx.github.io/PSHuman/) | Six views, body and face detail, mesh from normal and colour maps | Check body and face as separate passes | Training examples differ from painted figures |
| [Street Gaussians sky](https://github.com/zju3dv/street_gaussians/blob/main/lib/models/sky_cubemap.py) | Samples a separate sky by view direction | Mask the painted sky, then add a wraparound layer that ignores translation and keep foreground ridges geometric | Check the overhead turn and the seam |
| [Apple SHARP](https://machinelearning.apple.com/research/sharp-monocular-view) | Fast nearby views from one image | Use it for quick previews, with cleanup before walking | The [model licence](https://github.com/apple-aiml-research/ml-sharp/blob/main/LICENSE_MODEL) limits its use to research |
| [WonderWorld](https://kovenyu.com/wonderworld/) | Layered Gaussian surfels with guided depth between adjacent views | Extend a scene one connected region at a time | Authors used an A6000 GPU |
| [Gaotian Wang's MuJoCo splat demo](https://worldlabs.ai/labs/showcase/mujoco-gs-web) | Splat rendering kept separate from physical geometry | Keep the splat visual and the collision mesh separate, as the hybrid below does | We have not tested its physics |
| [Game precedents](game-rendering.md) | Material and shape rules from our own work | Keep the stone and shape rules already in use | Applies only to geometry we build ourselves |

The Circus ticket seller is an imagined extension off the canvas. Her clothed mesh is an existing CC0 MakeHuman model in a custom pose, see [seller.ts](../src/scenes/circus-sideshow/seller.ts). Check her body and face as separate passes from either end of the counter, and keep her hand pinching the ticket. We do not claim the painting can recover her.

For Socrates, use the original raised hand as the visible pose reference.

## Runtime and loading

Spark can mix Three.js meshes and splats in one scene. Its packed records take [16 bytes](https://sparkjs.dev/docs/lod-getting-started/) per splat, so two million splats need a 32 MB base before working buffers and [sorting](https://sparkjs.dev/docs/performance/). RAD paging can bring in detail in chunks.

The proposed rules are to load one world at a time, dispose of the previous world fully, and provide a phone fallback. Visible splat counts of 200,000 to 500,000 are an experimental budget only.

## Costs

The times below apply to 2 to 32 posed RGBD inputs. Refined mode can process up to 512 inputs, so these times are not a maximum for refined mode. The costs cover Atlas conversion only, as described in the [Atlas conversion guide](https://docs.atlas.worldlabs.ai/posed-images-to-splats). These are vendor estimates.

| Option | Cost | Time |
|---|---|---|
| Successful draft, refine false | $0.50 | About 30 seconds |
| Refined, the default | $5 | About 15 to 21 minutes, excluding queue |
| Draft plus refinement, submitting the original frames again | $5.50 for both | Both steps together |
| 45 drafts | $22.50 | Conversion only |
| 45 of both | $247.50 | Conversion only |

These figures exclude generating the new colour views, estimating pose and depth, mesh generation, redos and hosting. We make no time claim for the whole pipeline. The $0.50 is the successful conversion alone. Verify the current rates on the [billing page](https://docs.atlas.worldlabs.ai/billing) and set a server-side cap before any request is sent. No API key belongs in the Pages site.

Current uploads stay in a private local preview, see [viewer](viewer.md). That preview uses Depth Anything V2 Small, with the optional U2-Net-P model. It cannot infer hidden surfaces. Any cloud step must be opt-in.

## How to decide whether to ship

This experiment has not been run. It uses [AIC 28560 The Bedroom](https://www.artic.edu/artworks/28560/the-bedroom), the [anchors file](../references/bedroom/anchors.json) for image registration, and the [as-built survey](../references/bedroom/overhead.txt) for scale and pose.

The survey gives the camera as eye height 1.25 m, pitch -17.38 degrees, vertical field of view 59.70 degrees, and a 1686 by 1320 picture. The aisle between the near chair and bed is 0.95 m wide, and the entrance half is open floor. This model is an interpretation of the painting, so the pose and scale are assumptions to test.

Both builds keep the existing [routes](../evidence/bedroom/REVIEW.md) and [world contract](../src/world.ts). Keep the canStand and groundY checks, jump and headroom checks on top.

- Route 1 reaches the washstand at (−1.44, −2.69). At this checkpoint, look up, jump and backtrack.
- Route 2 passes the bedpost, stops at (−0.30, −2.75) and turns 167 degrees to face the entrance. Jump and land, then return to the entrance for a 2 m sidestep if clear. The 0.95 m aisle is too narrow for this test.

The control is the local build as it stands. The hybrid uses the same room and camera. Splats supply texture for distant room detail. Duplicate splats are masked in the foreground, opaque depth is used at overlaps, contact shadows ground the furniture, and the local build is the fallback wherever the splat fails.

We propose these release checks.

- The hybrid gives artistically better views in A/B matched crops of the full frame. Compare same-camera A/B crops of blanket, chair legs and jug whenever visible on approach, jump and return.
- No gap, flicker or floating geometry appears on either route.
- No part of the room turns black or blank during movement or stops.
- Visible anchors match the original picture with a mean offset under 4 px and no single anchor over 12 px at 1686 by 1320.
- canStand and groundY agree with the real floor at every checkpoint, and the jump lands without clipping or headroom errors.
- The 95th percentile frame time is under 33 ms after load on a real phone. Report the bytes downloaded.

The steps run in order.

1. Start with a zero vendor cost control. Export RGBD test frames from our authored room and reproject them. This exercises calibration and occlusion only, and cannot create missing detail.
2. Only with an approved cost cap, generate views and inspect them. Draft a room before any separate refinement.

If the hybrid fails, keep the local build. If the Bedroom passes, run the same checks on the Circus or Socrates pictures. Keep the rest of the catalogue on the current renderer until that second test passes.

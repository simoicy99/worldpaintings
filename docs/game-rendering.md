# Detail that survives a walk

On the way up to Toledo’s lookout, rocks appeared to hover beside the stairs. A few steps to the right in *The Horse Fair* made the white horse’s eye and nostrils disappear.

| Case | Before | After |
|---|---|---|
| Toledo steps | ![Toledo steps before the change](../evidence/detail/steps-before.jpg) | ![Toledo steps after the change](../evidence/detail/steps-after.jpg) |
| The Horse Fair | ![The Horse Fair before the change](../evidence/detail/horse-before.jpg) | ![The Horse Fair after the change](../evidence/detail/horse-after.jpg) |
| Toledo bank | ![Toledo bank before the change](../evidence/detail/bank-before.jpg) | ![Toledo bank after the change](../evidence/detail/bank-after.jpg) |

Each pair was captured from the same camera position in Chrome.

Open the [Toledo steps view](https://simoicy99.github.io/worldpaintings/?world=toledo&view=steps) and the [Horse Fair walkaround](https://simoicy99.github.io/worldpaintings/?world=horse-fair&view=walkaround) to see both fixes in play.

## What changed

### Toledo stair stones

The stones had inconsistent heights and no masonry beneath them, so they appeared to float when the visitor stepped aside. The fix is geometric. Each course now follows the stair centerline, and courses with supporting masonry are built under it.

### The Horse Fair

We traced rays through points measured on the original painting to locate the eye, nostrils and tack on the rearing white horse. The added details share one mesh.

An early test placed the eye about 33 pixels above the painted eye on a 960 by 632 browser frame. The painter's image projection used a different vertical axis. Inverting that projection aligned the eye.

The surrounding riders still look blurry and flat when viewed from the side. A single picture supplies no direct evidence of hidden surfaces. For uploaded pictures, reconstruct these surfaces and inspect them from the side before calling a scene walkable.

## Stone that keeps its scale

The stone uses one combined map that packs ambient occlusion, roughness and metal, a diffuse colour map and an OpenGL normal map. The files are shared across the scene and listed in [the sources list](sources.md).

Each surface samples the stone with world-space triplanar mapping. The shader projects the texture along three world axes and blends the results by surface normal. Risers take their pattern from the side projections, and tread tops take theirs from the vertical projection. Because the coordinates follow world position, the grain keeps its scale as the visitor climbs.

## Reference lessons

These ideas come from studying the sources below. No game assets were ported.

- [Godot's TPS column](https://github.com/godotengine/tps-demo/blob/a82f15448e9b015440d3bbdf5e10801b260c4e9f/level/geometry/models/column.tres#L3-L18) packs red for ambient occlusion, green for roughness and blue for metal in one map. Our stone uses the same packing.
- [Bruno Simon's game shader](https://github.com/brunosimon/folio-2025/blob/70764a94756cc4de564e493c8ba46c4b5fe03ed1/sources/Game/Materials/MeshDefaultMaterial.js#L81-L123) separates bounce light tinted by the ground, the core shadow, the cast shadow and fog.
- [Bruno Simon's foliage](https://github.com/brunosimon/folio-2025/blob/70764a94756cc4de564e493c8ba46c4b5fe03ed1/sources/Game/World/Foliage.js#L33-L88) builds many small planes with blended normals, so leafy volumes read as one mass. The cypresses try the same idea with directional shading and clustered sprays in our own geometry.
- [Epic's Digital Humans](https://dev.epicgames.com/documentation/en-us/unreal-engine/digital-humans?application_version=4.27) fits eye geometry to its materials. The fitted-detail approach for the horse follows this idea.

The same question of turning a single picture into a walkable room, including splat-based rooms and their costs, is covered in [the field report on building a walkable world from one picture](world-labs.md).

## Cost and checks

Use small shared textures and merged meshes. Each new material or draw call needs to justify its cost.

- Add any new source image to [the sources list](sources.md) with its licence before use.
- Compare the same camera position before and after each change.
- Check a 2 m sidestep, a jump, handheld motion and the painter's view for seams, silhouettes, lighting changes and frame time.

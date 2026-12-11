# Walking through a picture

Type *Woman with a Parasol*, choose the National Gallery of Art result, and select **Build a world**. The creator builds the painting in your browser. You can use the same controls with your own picture. [Build the Monet](https://simoicy99.github.io/worldpaintings/?create=1&q=Woman%20with%20a%20Parasol) · [Open the gallery](https://simoicy99.github.io/worldpaintings/) · [View the illustrated review](https://simoicy99.github.io/worldpaintings/review/picture-side-views/).

## Original and render

I walked through two independently generated title results, Monet’s *Woman with a Parasol* and Leonardo’s *Mona Lisa*, and uploaded Neil Armstrong’s photograph of Buzz Aldrin. The opening comparison comes from the viewer’s own **Compare** control. At 658 × 815 pixels the Monet render differed from the source by an average of 6.04 intensity levels per colour channel on a 0–255 scale. The previous release measured 6.02 at the same crop. [Original and world](original-and-world.jpg) · [Museum original](https://www.nga.gov/artworks/61379-woman-parasol-madame-monet-and-her-son).

## Two walks

- Walk toward Monet’s figure, circle to her right, and jump beside her. [Watch the Monet walk](parasol-walk.mp4).
- Walk around Aldrin’s suit in a world built from the uploaded photograph and jump on the lunar surface. [Watch the Apollo walk](photo-walk.mp4) · [NASA photograph](https://images.nasa.gov/details/as11-40-5903).

I compared browser frames after walking to the same positions in each release. At the 71° side view, the previous mesh let the background show through 11.38% of the garment’s measured middle band. In the revised mesh that figure was 0%. The 32° and 119° views also closed. I measured this by rendering the foreground meshes in identifying colours, then checking for background pixels between the two sides of the main figure on each sampled scanline. I also rendered the figure alone to distinguish holes from a second piece of foreground crossing in front of it. [Three matched Monet views](parasol-side-views.jpg) · [Photograph and portrait](more-side-views.jpg) · [Mask measurements and sampling method](garment-profile.json).

## Phone check

I used iPhone 13 browser emulation on macOS. The earlier phone path fed a 256 × 256 image to a foreground model that accepts 320 × 320. The model rejected it and the woman’s image repeated in the distant scenery. The revised phone path supplies the required input. Both Chrome and WebKit detected the figure. I walked with the on-screen joystick, turned by dragging, tapped Jump and measured a 0.60 m rise and a return to the ground. [Phone views](phone-check.jpg) · [Recorded camera positions](measurements.json).

## Walking, storage and lighting

All 45 gallery worlds passed a fresh keyboard and touch jump check in a release build. Each moved horizontally during the keyboard jump and returned to ground level. Each touch jump visibly moved the scene. Their saved evidence passed the pinned upstream validator and the separate local lighting gate. An Apollo upload saved by the previous release reopened in the new Chrome build with its original 1,280-pixel-wide image. With both model files deliberately blocked, a landscape upload still produced a world that I could walk through and jump in. [Check results](checks.json) · [Earlier gallery walks and lighting review](../collection-45/REVIEW.md).

## Largest remaining mismatch

The face beneath Monet’s hat loses its shape in profile. The opening preserves the painted face, but the source gives the creator no view of the other side of the head. The back of the figure carries broad colours and softened brushwork. [Side views](parasol-side-views.jpg).

Claude Code reported **$21.30** for this revision. That is a usage estimate across four distinct sessions. Separate Codex and hosting charges were unavailable. Visitor generation runs on the device. [Cost receipt](cost.json).

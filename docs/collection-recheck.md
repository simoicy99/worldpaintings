# Collection recheck, 14 December 2026

Follow-up to [character backs](character-backs.md). The baseline for this note is commit 5e5a4f6.

## Scope

The review covers all 145 works, including 45 authored worlds and 100 National Gallery of Art studies.

Two kinds of evidence are kept apart.

- **Geometric checks** are automated. They cover camera movement, endpoints, jump height and the camera-to-subject angle on the ground. They do not judge how a figure looks.
- **Visual inspection** covers the contact sheets. Codex inspected the browser captures for each world.

## Results

| Check | Result |
| --- | --- |
| Walks in the full run | 290, two per work |
| Jumps in the full run | 290, two per work |
| Passing geometric checks | 3,080, which is 24 per authored world and 20 per NGA study |
| Contact sheets | Inspected by Codex from browser captures, for every world |

## Seven difficult walks

On the first survey, seven paintings were either blocked or short of 110 degrees when the camera turned to the reverse view. The table compares what the previous route and the new route let a visitor see. Camera positions differ between the two routes, so this is not a same-camera comparison. Socrates moved from 95.8° to 180.0°, and Vermeer moved from 89.3° to 176.3°.

| Painting | Previous route | New route | Jump |
| --- | --- | --- | --- |
| [Circus Sideshow](https://simoicy99.github.io/worldpaintings/?world=circus-sideshow&view=reverse) | ![Circus Sideshow, previous route](../evidence/character-backs/circus-sideshow-rear.jpg) | ![Circus Sideshow, new route](../public/review/all/circus-sideshow-rear.jpg) | ![Circus Sideshow, jump](../public/review/all/circus-sideshow-air.jpg) |
| [The Death of Socrates](https://simoicy99.github.io/worldpaintings/?world=socrates&view=reverse) | ![The Death of Socrates, previous route](../evidence/character-backs/socrates-rear.jpg) | ![The Death of Socrates, new route](../public/review/all/socrates-rear.jpg) | ![The Death of Socrates, jump](../public/review/all/socrates-air.jpg) |
| [Young Woman with a Water Pitcher](https://simoicy99.github.io/worldpaintings/?world=vermeer&view=reverse) | ![Young Woman with a Water Pitcher, previous route](../evidence/character-backs/vermeer-rear.jpg) | ![Young Woman with a Water Pitcher, new route](../public/review/all/vermeer-rear.jpg) | ![Young Woman with a Water Pitcher, jump](../public/review/all/vermeer-air.jpg) |
| [A Woman and Two Men in an Arbor](https://simoicy99.github.io/worldpaintings/?world=dutch-arbor&view=reverse) | ![A Woman and Two Men in an Arbor, previous route](../evidence/character-backs/dutch-arbor-rear.jpg) | ![A Woman and Two Men in an Arbor, new route](../public/review/all/dutch-arbor-rear.jpg) | ![A Woman and Two Men in an Arbor, jump](../public/review/all/dutch-arbor-air.jpg) |
| [The Horse Fair](https://simoicy99.github.io/worldpaintings/?world=horse-fair&view=reverse) | ![The Horse Fair, previous route](../evidence/character-backs/horse-fair-rear.jpg) | ![The Horse Fair, new route](../public/review/all/horse-fair-rear.jpg) | ![The Horse Fair, jump](../public/review/all/horse-fair-air.jpg) |
| [The Harvesters](https://simoicy99.github.io/worldpaintings/?world=harvesters&view=reverse) | ![The Harvesters, previous route](../evidence/character-backs/harvesters-rear.jpg) | ![The Harvesters, new route](../public/review/all/harvesters-rear.jpg) | ![The Harvesters, jump](../public/review/all/harvesters-air.jpg) |
| [Washington Crossing the Delaware](https://simoicy99.github.io/worldpaintings/?world=delaware-crossing&view=reverse) | ![Washington Crossing the Delaware, previous route](../evidence/character-backs/delaware-crossing-rear.jpg) | ![Washington Crossing the Delaware, new route](../public/review/all/delaware-crossing-rear.jpg) | ![Washington Crossing the Delaware, jump](../public/review/all/delaware-crossing-air.jpg) |

## Figure angle test

Separately from the full run, 45 distinct walks were run to an angle beyond a specific figure.

- 25 authored walks, which are the 20 scenes in the character backs survey plus 5 more.
- 20 NGA scenes, which together contain 32 registered figures.

The angle is measured on the ground from the camera to the subject, as in the earlier survey. It is not a gaze measure. Codex judged from the contact sheets whether the back of a figure was visible and plausible.

## How the walk reaches each figure

These notes come from reading the code.

- **Access.** Each world provides `canStand(x, z)` and `groundY`. The viewer guards both calls in `safeCanStand` ([viewer.ts](../src/viewer.ts)). Named views are checked against `canStand` before use ([views.ts](../src/views.ts)).
- **Reverse views.** [views.ts](../src/views.ts) starts from a set of original reverse poses. A measured pose in [views-reverse.json](../src/views-reverse.json) replaces the original for the same world. Other named views come from the recorded table of the first public survey.
- **Registration.** [collection.ts](../src/studio/collection.ts) builds a study only for an id that the catalogue marks as a study (`isStudy` in [catalog.ts](../src/catalog.ts)). Uploads never receive a study id, so they never get the cast, the curated horizon or the registered-study path ([image-world.ts](../src/studio/image-world.ts)).
- **Figures in registered studies.** [study-cast.ts](../src/studio/geometry/study-cast.ts) lists the measured figures for each painting. [study-people.ts](../src/studio/geometry/study-people.ts) bakes them into two static meshes, one of solid bodies and one of transparent contact shadows. [study-stage.ts](../src/studio/geometry/study-stage.ts) settles the stage for the named people.
- **Stage repair.** Some paintings hide part of the ground or wall behind a figure. When the camera moves to the back of the scene, that hidden paint can leave gaps or streaks. The stage repair rebuilds the ground under the named people so the gaps are filled. This applies to the seller's rear booth in Circus Sideshow and to the Socrates aisle. Circus Sideshow now has a staff door behind the ticket counter, and the rear aisle in Socrates is enlarged. The terrain in [study-terrain.ts](../src/studio/geometry/study-terrain.ts) and the contact shadows in [study-people.ts](../src/studio/geometry/study-people.ts) were adjusted so each named person sits on the ground. Very distant figures are too small to become solid bodies, so they remain paint.

## Limitations

- The angle test covers 45 walks. The other 80 NGA studies were not tested for an angle beyond a figure. They were covered by the full run and the contact sheets only.
- Distant crowds are tiny, and most of them remain paint.
- The offshore boat in Isle of the Dead is a known exception and was not checked as a figure.
- Silhouettes are stylized, and some recur across works.
- Anatomy the source painting does not show, such as the back of a head or a hidden shoulder, is inferred and not seen.
- "Reverse" is relative to the painting's camera. It means the view turned back toward the vantage the painting was made from, not the figure's own facing direction. A figure painted in profile can look like a side view in reverse.
- The checks do not guarantee that every individual figure is correct from every angle.

## Evidence

- [figure-routes.json](../evidence/collection-recheck/figure-routes.json) holds the replay routes for the 45 figure walks.
- [figure-measurements.json](../evidence/collection-recheck/figure-measurements.json)
- [collection-walk.json](../evidence/collection-recheck/collection-walk.json) records the two walks and two jumps for every painting.
- [Chrome controls](../evidence/collection-recheck/chrome-controls.json) and [WebKit controls](../evidence/collection-recheck/webkit-controls.json) hold the emulator and layout tests, with 106 checks each.
- [walk index](../evidence/collection-recheck/walk-index-report.json) records the route results.
- [Public walking checks](../evidence/collection-recheck/live-walks.json) and [Public reverse links](../evidence/collection-recheck/live-index.json) were read from GitHub Pages revision 3cb6ff5.
- [phone preview](../evidence/collection-recheck/live-phone.png)

## Review

The public contact sheets are at <https://simoicy99.github.io/worldpaintings/review/all/>. Three examples are linked below.

- [Socrates, reverse view](https://simoicy99.github.io/worldpaintings/?world=socrates&view=reverse)
- [Circus Sideshow, reverse view](https://simoicy99.github.io/worldpaintings/?world=circus-sideshow&view=reverse)
- [NGA 61379, reverse view](https://simoicy99.github.io/worldpaintings/?world=nga-61379&view=reverse)

## Reproducing

The commands below assume `npm run dev` is serving the app at `http://localhost:4936/`. They run from the repository root.

```sh
base=http://localhost:4936/
work=$(mktemp -d)
routes=evidence/collection-recheck/figure-routes.json

# Full walk and jump run over all 145 works.
python3 tools/capture/collection_walk.py "$base" "$work/all" --set all --jobs 2

# Replay the 45 saved figure routes. The map is passed whole.
python3 tools/capture/angle_scout.py "$base" "$work/figures" $(jq -r 'keys[]' "$routes") --replay "$routes"

# Inspect the contact sheets in "$work/figures/replay" before running the commands below.
# The next commands update checked-in files.
python3 tools/capture/export_poses.py "$work/figures/replay"
python3 tools/publish_studies.py "$work/all"
python3 tools/publish_walks.py "$work/all" "$work/figures/replay"
python3 tools/capture/check_walk_index.py "$base" "$work/links"
```

import { makeAtelier, type AtelierSpec } from '../../atelier';
import type { WorldFactory } from '../../world';
import { buildCathedral } from './cathedral';
import { buildBridge, buildCattle, buildFigures, buildFrontFence, buildGarden, buildWater } from './grounds';
import { EYE, FOV, HORIZON, PITCH, height, shaping } from './terrain';
import { buildSky } from './sky';
import { makeTools } from './tools';
import { paintLawn } from './lawn';
import { buildLeaningElm, buildLeftWood, buildOak, buildRightElm, buildSmallTree, buildWillow } from './trees';

/**
 * John Constable, Salisbury Cathedral from the Bishop's Grounds (ca. 1825).
 *
 * The painter stands beside the garden path on the near side of a shallow
 * stream. Two elms frame the view: the ivy-clad one 12 m ahead on the right,
 * the leaning one 22 m ahead on the far bank. The Bishop and his wife stand in
 * the gateway at 20 m; cattle drink at 22 m and graze to 60 m; the cathedral is
 * built at its true distance, 244 to 280 m, with the spire 123 m high.
 */
const spec: AtelierSpec = {
  id: 'salisbury',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  canopyEdge: true,
  sky: ['#5c7c9c', '#b7bcc2', '#c8c2b4'],
  floor: ['#565a30', '#2e3320'],
  horizon: HORIZON,
  range: 30,
  depth: 420,
  height,
  cast: [-0.5, 0.8, 0.25],
  build(a) {
    const t = makeTools(a);
    buildSky(t);
    buildCathedral(t);
    buildCattle(t);
    buildSmallTree(t);
    buildLeaningElm(t);
    buildLeftWood(t);
    buildFigures(t);
    buildFrontFence(t);
    buildRightElm(t);
    buildWater(t);
    buildBridge(t);
    buildWillow(t, 'willow-far-a', 20.5, -9.5, 9, 2.6);
    buildWillow(t, 'willow-far-b', 21, 1.5, 8, 3.4);
    buildWillow(t, 'willow-near', 10.5, 5.5, 7.5, 0.5);
    buildGarden(t);
    buildOak(t, -5.2, 8.5);
  },
};

const atelier = makeAtelier(spec);

/**
 * The atelier lays its terrain while `shaping.on` is set, so the ground mesh is
 * the meadow, bank and stream bed only. Afterwards height() also answers for
 * the footbridge deck and its ramps, which are real timber.
 */
export const createWorld: WorldFactory = async (scene) => {
  shaping.on = true;
  try {
    const world = await atelier(scene);
    paintLawn(scene);
    return world;
  } finally {
    shaping.on = false;
  }
};

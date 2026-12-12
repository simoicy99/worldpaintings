import { makeAtelier, type AtelierSpec } from '../../atelier';
import { buildCentralPine, buildFarmhouse, buildLeftPines, buildShrubs } from './front';
import { buildHorizon } from './horizon';
import { buildSurround } from './surround';
import { EYE, FOV, PITCH, terrain, walkable } from './terrain';
import { buildValley, buildViaduct } from './valley';

/**
 * Paul Cézanne, Mont Sainte-Victoire and the Viaduct of the Arc River Valley
 * (1882-85), The Metropolitan Museum of Art 29.100.64.
 *
 * The painter stands on the lip of a pine bank, eye level at v = 0.44. The
 * valley floor is 22 m below and runs out to the viaduct (about 420 m) and the
 * mountain (540 m); the real valley is several times deeper and is compressed
 * here so that one terrain holds every landmark. Light comes from the left
 * and a little behind the painter, as on the trunks: warm left flanks,
 * grey-violet right, shadows falling away to the right.
 */
const spec: AtelierSpec = {
  id: 'sainte-victoire',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#7f9fae', '#b7c5c0', '#a9b49a'],
  floor: ['#b99a5c', '#6d8a4e'],
  // row where the flat valley floor reaches the far rim at 600 m
  horizon: 0.494,
  range: 30,
  depth: 600,
  height: terrain,
  bounded: walkable,
  cast: [-0.6, 0.72, 0.35],
  async build(a) {
    buildValley(a);
    buildViaduct(a);
    buildFarmhouse(a);
    buildLeftPines(a);
    buildCentralPine(a);
    buildShrubs(a);
    buildSurround(a);
    await buildHorizon(a, { horizon: 0.494, rim: 600, pitchDeg: PITCH, fovDeg: FOV });
  },
};

export const createWorld = makeAtelier(spec);

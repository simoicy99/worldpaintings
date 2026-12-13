import { makeAtelier, type AtelierSpec } from '../../atelier';
import { buildFigures } from './figures';
import { buildSchool } from './school';
import { EYE, FOV, PITCH, bounded, resetBlockers, terrain } from './util';
import { buildYard } from './yard';

/**
 * Winslow Homer, Snap the Whip (1872), The Metropolitan Museum of Art 50.41.
 *
 * A seated painter (eye 1.05 m) looks across a level schoolyard meadow. The
 * chain of seven boys runs 4.6-6 m away, the two fallen boys lie at 8.4-8.8 m
 * and the red schoolhouse stands 25-33 m off. Late-summer sun comes from the
 * left and a little behind the painter: shadows fall right, the long school
 * wall is lit and its gable end is in shade.
 */
const spec: AtelierSpec = {
  id: 'snap-the-whip',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  canopyEdge: true,
  sky: ['#5f8494', '#b9c2b4', '#8ea08f'],
  floor: ['#5f6a2c', '#3c4a22'],
  horizon: 0.468,
  range: 28,
  depth: 76,
  height: terrain,
  bounded,
  cast: [-0.42, 0.88, 0.2],
  build(a) {
    resetBlockers();
    buildSchool(a);
    buildFigures(a);
    buildYard(a);
  },
};

export const createWorld = makeAtelier(spec);

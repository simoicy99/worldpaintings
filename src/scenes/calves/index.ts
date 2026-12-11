import { makeAtelier, type AtelierSpec } from '../../atelier';
import { buildAround } from './around';
import { buildHerd } from './herd';
import { buildPen } from './pen';
import { EYE, FOV, PITCH, closeShop, finishStones, openShop, terrain } from './util';

/**
 * Rosa Bonheur, Weaning the Calves (1879), The Metropolitan Museum of Art 87.15.109.
 *
 * The painter stands (eye 1.58 m) inside a rough mountain pen. Five calves are shut in at
 * 4.5-6 m; their mother looks over the felled-trunk pole that closes the pen at 6.3-7.3 m,
 * its top resting on a boulder. A stone hut stands 11.5 m off on the left, the herd comes
 * down a hillside 30-55 m away and the range closes the view. Hazy high sun from the left
 * and a little in front of the subject: flanks toward the easel are lit, shadows fall to
 * the right.
 */
const spec: AtelierSpec = {
  id: 'calves',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#8f8b95', '#b8a99c', '#a79a8f'],
  floor: ['#6b5a30', '#3f3a1f'],
  horizon: 0.3,
  range: 16,
  depth: 170,
  height: terrain,
  cast: [-0.6, 0.8, 0.14],
  build(a) {
    const shop = openShop(a);
    buildPen(shop);
    buildHerd(shop);
    buildAround(a);
    closeShop(shop);
    finishStones(a);
  },
};

export const createWorld = makeAtelier(spec);

import { makeAtelier } from '../../atelier';
import { buildBasket } from './basket';
import { buildCloth } from './cloth';
import { buildLooseApples } from './fruit';
import { DepthPass, Eye, makeSampler } from './paint';
import { bounded, CAM, height, resetPlan, ROOM } from './plan';
import { buildRoom } from './room';
import { buildBottle, buildPlate } from './vessels';

/**
 * Paul Cezanne, The Basket of Apples (c. 1893). The Art Institute of Chicago, 111436.
 *
 * The visitor is a miniature on the still-life table. The painter's eye stands on a
 * raised plank ledge (pitch -24°, 44° field), 0.55 above the tabletop: at this
 * scale the wine bottle is nearly two metres tall and the apples are boulders.
 * The table's broken front edge is kept as two apron boards at different depths,
 * with a trough of floor below the jog; ramps at both ends of the ledge lead down
 * to the table. On it: the tipped basket on its wedge, heaped with apples, the
 * bottle, the plate of stacked biscuits, the white cloth thrown up into a crest
 * and the loose apples that roll across cloth and wood. Every apple's unseen
 * back carries its own sampled ground and blush; the basket is woven stake by
 * stake with its rope handle; the cloth hangs over the front as a real fall.
 * Behind the painter, after the back study, the tail of a striped cloth and a
 * russet apple lie on the ledge.
 */
export const createWorld = makeAtelier({
  id: 'basket-apples',
  eye: CAM.eye,
  fov: CAM.fov,
  pitch: CAM.pitch,
  kind: 'interior',
  sky: ['#a9b3a6', '#8d9e98', '#6c7d78'],
  floor: ['#9a774a', '#5e4529'],
  horizon: 0.36,
  range: ROOM.range,
  depth: ROOM.back,
  backWall: ROOM.back,
  ceiling: ROOM.ceiling,
  roomHalfWidth: ROOM.halfWidth,
  height,
  bounded,
  cast: [-0.6, 0.75, 0.35],
  build(a) {
    resetPlan();
    const eye = new Eye(a);
    const depth = new DepthPass(eye);
    const sample = makeSampler(a);
    const cloth = buildCloth(a, eye, depth, sample);
    buildBasket(a, eye, depth, sample);
    buildBottle(a, eye, depth);
    buildPlate(a, eye, depth, sample);
    buildLooseApples(a, eye, depth, sample, cloth.top);
    buildRoom(a, eye, depth, sample);
    depth.finish();
  },
});

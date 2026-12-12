import { makeAtelier } from '../../atelier';
import * as THREE_DBG from 'three'; // DEBUG-REMOVE
import { buildFigures } from './figures';
import { buildFurniture } from './furniture';
import { bounded, CAM, ROOM } from './plan';
import { buildChest, buildDoor, buildRug, buildShell, buildWindow } from './room';

/**
 * Mary Cassatt, The Child's Bath (1893), The Art Institute of Chicago.
 *
 * A steep view down onto a mother and child at a wash basin (see plan.ts).
 */
export const createWorld = makeAtelier({
  id: 'childs-bath',
  eye: CAM.eye,
  fov: CAM.fov,
  pitch: CAM.pitch,
  kind: 'interior',
  sky: ['#cdc8b8', '#6b6a65', '#5a5c60'],
  floor: ['#6f6253', '#4f453b'],
  horizon: 0.324,
  range: 7,
  depth: 5.6,
  backWall: 5.6,
  ceiling: ROOM.ceiling + 0.06,
  roomHalfWidth: 2.75,
  bounded,
  cast: [-0.7, 0.75, 0.25],
  build(a) {
    (window as any).__dbg = { root: a.scene, THREE: THREE_DBG }; // DEBUG-REMOVE
    // figures first: every surface behind them needs their contours
    const figures = buildFigures(a);
    buildShell(a, figures);
    buildChest(a, figures);
    buildRug(a, figures);
    buildDoor(a);
    buildWindow(a);
    buildFurniture(a);
  },
});

import { makeAtelier } from '../../atelier';
import { buildFigures, buildStand, buildWallPieces } from './figures';
import { bounded, height } from './plan';
import { buildFittings, buildShell, buildTribune, roomGroup } from './room';

/**
 * Edgar Degas, The Dance Class (1874), The Metropolitan Museum of Art.
 *
 * One long rehearsal hall turned 31° to the painter (see plan.ts): the green
 * wall with mirror, poster and piano on the left, a three-step tribune with a
 * stair along the far wall, three windows and a barre on the right, the
 * entrance behind. Eye line v 0.31 gives a 1.62 m eye pitched 11° down.
 */
export const createWorld = makeAtelier({
  id: 'dance-class',
  eye: 1.62,
  fov: 54,
  pitch: -11,
  kind: 'interior',
  sky: ['#67674e', '#56664c', '#3f4c3a'],
  floor: ['#62563d', '#4a4130'],
  horizon: 0.47,
  range: 11.7,
  depth: 12.2,
  backWall: 12.2,
  ceiling: 4.7,
  roomHalfWidth: 9.3,
  height,
  bounded,
  // daylight from the window wall on the right, a little behind the painter
  cast: [0.5, 0.82, 0.3],
  build(a) {
    const room = roomGroup(a);
    buildShell(a, room);
    buildTribune(a, room);
    buildFittings(a, room);
    buildWallPieces(a, room);
    buildStand(a);
    buildFigures(a, room);
  },
});

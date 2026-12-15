import { makeAtelier } from '../../atelier';
import { CAST, EYE, FAR_Z, FOV, PITCH } from './camera';
import { buildFigures } from './figures';
import { buildFurniture } from './furniture';
import { Paint } from './paint';
import { bounded } from './plan';
import { buildRoom } from './room';

/**
 * Jacques Louis David, The Death of Socrates (1787), The Metropolitan Museum of Art.
 *
 * One stone cell (camera.ts): the back wall 9.35 m ahead (painted at 7.55 m)
 * with the prison door, whose passage runs on to the far arch over the stair
 * 15 m away; a rear aisle walkable behind the figures; the bed, blocks and figures between 5.2 and 7.4 m; a
 * side door to the dark transverse corridor on the left, buttress piers and a
 * stool on the right, and behind the painter the reverse wall with its high
 * barred daylight recess over a stone seat. Light falls from high on the left,
 * in front of the group, as the painted shadows show.
 */
export const createWorld = makeAtelier({
  id: 'socrates',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'interior',
  sky: ['#2a241d', '#3a332a', '#2a241c'],
  floor: ['#52473a', '#2f281f'],
  // where the floor meets the painted back wall
  horizon: 0.776,
  range: 13.5,
  depth: -FAR_Z,
  backWall: -FAR_Z,
  ceiling: 4.6,
  roomHalfWidth: 6.2,
  bounded,
  cast: CAST,
  async build(a) {
    const paint = new Paint(a);
    const room = buildRoom(a, paint);
    const furniture = buildFurniture(a, paint);
    await buildFigures(a, room, furniture);
  },
});

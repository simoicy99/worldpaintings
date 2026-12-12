import { makeAtelier } from '../../atelier';
import { buildAisle, buildArchitecture, buildFloor, buildRail, buildSurround } from './hall';
import { buildPeople } from './people';
import { EYE, FOV, HALL, PITCH, bounded } from './plan';

/**
 * Henri de Toulouse-Lautrec, At the Moulin Rouge (1892–95), The Art Institute of Chicago.
 *
 * The painter leans on the polished rail of a drinking aisle (plan.ts): the
 * rail's two straight edges fix a 1.6 m eye, 50° field and 20° downward
 * pitch, and put the café table 0.2 m beyond it. Across the rail sit
 * Dujardin, La Macarona, Sescau, Guibert and the red-haired woman (2.0–3.0 m),
 * May Milton's green-lit face looms 0.66 m past the rail at the right, and
 * La Goulue, the woman in black, Lautrec and his cousin stand on the dance
 * floor (4.4–5.8 m) before the mirror wall 11.5 m away. A gap in the rail
 * behind the painter's right hand leads onto the dance floor.
 */
export const createWorld = makeAtelier({
  id: 'moulin-rouge',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'interior',
  // ceiling, mirror wall, lower wall (dim green glass over amber timber)
  sky: ['#262a1e', '#3d4a32', '#5a3a14'],
  floor: ['#5a3a1c', '#38250f'],
  horizon: 0.275,
  range: 8.6,
  depth: HALL.back,
  backWall: HALL.back,
  ceiling: HALL.ceiling,
  roomHalfWidth: HALL.halfWidth,
  bounded,
  // globes overhead and a little behind the painter: the faces of the group lit from the front
  cast: [0.2, 1.0, 0.35],
  async build(a) {
    buildFloor(a);
    buildRail(a);
    buildArchitecture(a);
    buildAisle(a);
    buildSurround(a);
    await buildPeople(a);
  },
});

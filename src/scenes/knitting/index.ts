import { makeAtelier, type AtelierContext } from '../../atelier';
import { BED, BENCH, HEDGE_X, WALL_X, WALL_Z, buildBench, buildHedges, buildLawns, buildRoseBed, buildTrees, buildTrellis, buildWalls, buildWateringCan, buildYucca } from './garden';
import { buildSitterAndChairs } from './sitter';

/**
 * Berthe Morisot, Young Woman Knitting (ca. 1883), The Met 67.187.89.
 *
 * The painter stands on a gravel terrace and looks down: eye 1.57 m, 30 degree
 * vertical lens, pitched 17 degrees below level, so the whole canvas is ground
 * and the true horizon lies 2 degrees above its top edge. The camera is solved
 * from the two rush chairs (seat 0.43 m, backs 0.87 and 0.94 m): both stand
 * about 2.2 m away, the rose bed begins at 4.5 m, the lawn reaches the far
 * hedge at 36 m and the path leaves to the upper right.
 *
 * The garden outside the frame is one walled plot: rendered wall with a green
 * door on the west, wall and bench on the south, rose hedge and trellis on the
 * east, lawn and the path to the north as painted.
 */

void BED;
void BENCH;

/** Walking stays inside the garden: west and south walls, east hedge, and the hedge round the east lawn. */
function bounded(x: number, z: number): boolean {
  if (x < WALL_X + 0.45 || z > WALL_Z - 0.45) return false;
  if (z > -4.3) return x < HEDGE_X - 0.75;
  return x < 11.7;
}

function build(a: AtelierContext): void {
  // the photograph keeps a sliver of stretcher and bare canvas at the edges: not ground
  a.erase([[0, 0], [0.007, 0], [0.007, 1], [0, 1]], 4);
  a.erase([[0, 0], [1, 0], [1, 0.013], [0, 0.013]], 4);
  a.erase([[0, 0.991], [1, 0.991], [1, 1], [0, 1]], 4);
  a.erase([[0.995, 0], [1, 0], [1, 1], [0.995, 1]], 4);
  buildSitterAndChairs(a);
  buildRoseBed(a);
  buildYucca(a);
  buildLawns(a);
  buildWalls(a);
  buildHedges(a);
  buildTrellis(a);
  buildBench(a);
  buildTrees(a);
  buildWateringCan(a);
}

export const createWorld = makeAtelier({
  id: 'knitting',
  eye: 1.57,
  fov: 30,
  pitch: -17,
  kind: 'outdoor',
  canopyEdge: true,
  sky: ['#8fb2d4', '#dfe7e2', '#c9d3c0'],
  floor: ['#cdbb9f', '#a89b7e'],
  // the canvas shows no distance: its top edge is still lawn, 45 m away
  horizon: 0,
  range: 13.5,
  depth: 48,
  bounded,
  // the sitter's shadow falls left and toward the painter, as the cooler gravel at lower left shows
  cast: [0.55, 0.75, -0.35],
  build,
});

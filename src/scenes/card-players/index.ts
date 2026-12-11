import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { buildFigures } from './figures';
import { buildLeftChair, buildOtherChairs, buildPipeRack, buildSideboard, buildTable } from './furniture';
import { Paint } from './paint';
import { bounded, CAM, CENTER_PLAYER, CURTAIN, OBSERVER, ROOM, SIDEBOARD, TABLE } from './plan';
import { buildRoom } from './room';

/**
 * Paul Cézanne, The Card Players (1890–92), The Metropolitan Museum of Art, 61.101.1.
 *
 * Three peasants at a small pale table and a fourth standing with his pipe, in a blue-grey
 * Provençal room with an ochre curtain. Plan and camera in plan.ts; the painted-geometry method in
 * paint.ts.
 */

/** landmark on the surface of `mesh` where the painter's ray through (u, v) first meets it */
function markOn(a: AtelierContext, id: string, mesh: THREE.Object3D, u: number, v: number, fallbackDepth: number): void {
  a.scene.updateMatrixWorld(true);
  const dir = a.pixel(u, v, 1).sub(a.eye).normalize();
  const hit = new THREE.Raycaster(a.eye.clone(), dir, 0.1, 20).intersectObject(mesh, true)[0];
  a.mark(id, mesh, hit ? hit.point : a.pixel(u, v, fallbackDepth));
}

export const createWorld = makeAtelier({
  id: 'card-players',
  eye: CAM.eye,
  fov: CAM.fov,
  pitch: CAM.pitch,
  kind: 'interior',
  sky: ['#d8d4c6', '#8ea2a6', '#5c6c6c'],
  floor: ['#6e4a36', '#4a3326'],
  horizon: 0.81,
  range: 4.6,
  // the shared shell sits outside the built room on every side (its walls never show)
  depth: 7.5,
  backWall: 7.5,
  ceiling: 3.3,
  roomHalfWidth: 4.0,
  bounded,
  cast: [0.55, 0.62, 0.56],
  async build(a) {
    const P = new Paint(a);
    const figures = buildFigures(a, P);
    const table = buildTable(a, P);
    buildLeftChair(a, P);
    buildOtherChairs(a, P);
    buildPipeRack(a, P);
    buildSideboard(a, P);
    await buildRoom(a, P);
    P.finish();

    /* ----- the five measured points, on the forms they name ----- */
    markOn(a, 'pipe', figures.pipe, 0.372619, 0.10717, 4.15);
    markOn(a, 'left-hat', figures.leftHat, 0.294048, 0.306415, 3.3);
    markOn(a, 'center-hat', figures.centerHat, 0.533333, 0.327547, 3.75);
    markOn(a, 'cards', table.cards, 0.527976, 0.646792, 3.33);
    markOn(a, 'drawer', table.drawer, 0.506548, 0.781887, 3.0);

    /* ----- walking: the group, the table and the furniture are solid ----- */
    a.rectBlock(TABLE.x0, TABLE.back, TABLE.x1, TABLE.front);
    a.rectBlock(-1.02, -3.66, -0.3, -3.1); // left player and his chair
    a.rectBlock(0.33, -3.66, 1.2, -3.08); // right player, coat and chair
    a.rectBlock(CENTER_PLAYER.x - 0.23, -4.4, CENTER_PLAYER.x + 0.25, -3.36); // middle player, legs and chair
    a.rectBlock(OBSERVER.x - 0.24, -4.55, OBSERVER.x + 0.24, -4.15);
    a.rectBlock(CURTAIN.x0 - 0.04, ROOM.back, ROOM.x1, CURTAIN.z + 0.1);
    a.rectBlock(SIDEBOARD.x0 - 0.02, SIDEBOARD.z0, SIDEBOARD.x1 + 0.02, ROOM.rear);
    a.block(ROOM.x0 + 0.33, -0.95, 0.28); // spare chair, left wall
    a.block(1.55, ROOM.rear - 0.3, 0.28); // spare chair, rear wall
  },
});

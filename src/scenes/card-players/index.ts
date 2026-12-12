import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { disposeCardAtlas } from './cards';
import { buildFigures } from './figures';
import { loadCardPortraits } from './heads';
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

/**
 * Landmark where the painter's ray through (u, v) first meets `mesh`. The ray is cast through the
 * whole built scene: the named form must be the first thing it meets (a hand, a sleeve or the wall
 * in front of it would mean the form is not where the painter put it), which the console reports.
 */
function markOn(a: AtelierContext, id: string, mesh: THREE.Object3D, u: number, v: number, fallbackDepth: number): void {
  a.scene.updateMatrixWorld(true);
  const dir = a.pixel(u, v, 1).sub(a.eye).normalize();
  const ray = new THREE.Raycaster(a.eye.clone(), dir, 0.1, 20);
  const hit = ray.intersectObject(mesh, true)[0];
  const first = ray.intersectObject(a.scene, true).find((h) => (h.object as THREE.Mesh).isMesh && h.object.visible);
  let own = false;
  for (let o: THREE.Object3D | null = first?.object ?? null; o; o = o.parent) if (o === mesh) own = true;
  if (!hit || !own) console.warn(`card-players: landmark '${id}' ray meets ${first?.object.name ?? 'nothing'} before ${mesh.name}`);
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
    // the shared Cézanne heads (absent: plain stand-ins); released with the world
    const portraits = await loadCardPortraits();
    if (portraits) {
      const release = () => {
        a.scene.removeEventListener('removed', release);
        portraits.dispose();
      };
      a.scene.addEventListener('removed', release);
    }
    // the painted card atlas is shared by every card on and above the table: released with the world
    const releaseCards = () => {
      a.scene.removeEventListener('removed', releaseCards);
      disposeCardAtlas();
    };
    a.scene.addEventListener('removed', releaseCards);
    const P = new Paint(a);
    const figures = buildFigures(a, P, portraits);
    const table = buildTable(a, P);
    buildLeftChair(a, P);
    buildOtherChairs(a, P);
    buildPipeRack(a, P);
    buildSideboard(a, P);
    await buildRoom(a, P);
    P.finish();

    /* ----- the five measured points, on the forms they name ----- */
    markOn(a, 'pipe', figures.pipe, 626 / 1680, 155 / 1325, 4.2);
    markOn(a, 'left-hat', figures.leftHat, 494 / 1680, 430 / 1325, 3.25);
    markOn(a, 'center-hat', figures.centerHat, 896 / 1680, 434 / 1325, 3.75);
    markOn(a, 'cards', table.cards, 887 / 1680, 857 / 1325, 3.33);
    markOn(a, 'drawer', table.drawer, 851 / 1680, 1036 / 1325, 3.0);

    /* ----- walking: the group, the table and the furniture are solid ----- */
    a.rectBlock(TABLE.x0, TABLE.back, TABLE.x1, TABLE.front);
    a.rectBlock(-1.02, -3.68, -0.3, -3.1); // left player and his chair
    a.rectBlock(0.36, -3.8, 1.16, -3.06); // right player, the bell of his coat and his chair
    a.rectBlock(CENTER_PLAYER.x - 0.26, -4.4, CENTER_PLAYER.x + 0.28, -3.36); // middle player, legs and chair
    a.rectBlock(OBSERVER.x - 0.24, -4.6, OBSERVER.x + 0.24, -4.12);
    a.rectBlock(CURTAIN.x0 - 0.04, ROOM.back, ROOM.x1, CURTAIN.z + 0.1);
    a.rectBlock(SIDEBOARD.x0 - 0.02, SIDEBOARD.z0, SIDEBOARD.x1 + 0.02, ROOM.rear);
    a.block(ROOM.x0 + 0.33, -0.95, 0.28); // spare chair, left wall
    a.block(1.55, ROOM.rear - 0.3, 0.28); // spare chair, rear wall
  },
});

import { makeAtelier } from '../../atelier';
import { Painting } from './paint';
import { CAM, ROOM, SHADOW, SITTER } from './plan';
import { buildSitter } from './sitter';
import { buildEdges } from './edges';
import { buildBackdrop, buildShell } from './shell';
import { buildStudio } from './studio';
import { buildTable, stampTableNear } from './table';
import { BACK_LEG, BODY, FAN, FRONT_LEG, LEFT_ARM, RIGHT_ARM, RING, TABLETOP, TRAIN, uvs } from './traces';

/**
 * John Singer Sargent, Madame X (Virginie Amélie Avegno Gautreau), 1883-84.
 * The Metropolitan Museum of Art, 16.53.
 *
 * Sargent's Paris studio: the sitter stands life size 4.3 m from the painter, her right hand on
 * a gilt-bronze gueridon reaching back beside her, the satin train pooled behind her left, the
 * warm plaster wall 6.4 m away. See plan.ts for the fitted camera and the studio plan.
 */
export const createWorld = makeAtelier({
  id: 'madame-x',
  eye: CAM.eye,
  fov: CAM.fov,
  pitch: CAM.pitch,
  kind: 'interior',
  // ceiling, wall, lower wall
  sky: ['#4c4033', '#6e5b46', '#5b4a39'],
  floor: ['#5a4836', '#3c3025'],
  horizon: ROOM.horizon,
  range: 8,
  depth: ROOM.back,
  backWall: ROOM.back,
  ceiling: ROOM.ceiling,
  roomHalfWidth: ROOM.halfWidth,
  cast: SHADOW,
  async build(a) {
    const paint = new Painting(a);
    const ids = {
      drum: paint.id(),
      backLeg: paint.id(),
      ring: paint.id(),
      train: paint.id(),
      top: paint.id(),
      body: paint.id(),
      rightArm: paint.id(),
      leftArm: paint.id(),
      fan: paint.id(),
      frontLeg: paint.id(),
    };
    // far to near: drum, back leg, ring (in buildTable), train, top, sitter, the top's end, arms, fan, front leg
    const table = buildTable(a, paint, ids);
    paint.stamp(ids.train, TRAIN);
    stampTableNear(paint, ids, 'top');
    paint.stamp(ids.body, BODY);
    stampTableNear(paint, ids, 'bump');
    paint.stamp(ids.rightArm, RIGHT_ARM);
    paint.stamp(ids.leftArm, LEFT_ARM);
    paint.stamp(ids.fan, FAN);
    stampTableNear(paint, ids, 'front');

    const sitter = await buildSitter(a, paint, ids);
    // the world's release takes its root off the scene (and so does a failed build): the shared
    // portrait's textures and geometry go with it
    const release = (): void => {
      a.scene.removeEventListener('removed', release);
      sitter.dispose();
    };
    a.scene.addEventListener('removed', release);
    // her skirt and the pooled train are not walked on
    a.rectBlock(-0.2, -SITTER.depth - 0.36, 0.34, -SITTER.depth + 0.22);
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const [x, z] of sitter.trainFoot) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    a.rectBlock(Math.max(x0, 0.05), z0, x1, z1);

    buildStudio(a);
    buildShell(a, paint);
    buildEdges(a, paint);
    buildBackdrop(a, paint, [...[BODY, RIGHT_ARM, LEFT_ARM, FAN, TRAIN, TABLETOP, FRONT_LEG, BACK_LEG, RING].map(uvs), ...table.hulls]);
  },
});

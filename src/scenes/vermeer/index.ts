import * as THREE from 'three';
import type { WalkableWorld } from '../../world';
import { loadTextures } from './assets';
import { ASPECT, CAL, ray } from './calib';
import { buildWoman, WOMAN } from './figure';
import { paintMaterial } from './geo';
import { BENCH, buildRoom, LEDGE_X, X1, Z0, Z1 } from './room';
import { buildStill, CHAIR2, TABLE } from './still';

/** Collision: room bounds inset by a body radius, minus furniture and the figure. */
const BODY = 0.25;
export function canStand(x: number, z: number): boolean {
  if (!(x > LEDGE_X + BODY && x < X1 - BODY && z > Z0 + 0.28 && z < Z1 - 0.28)) return false;
  // table, the woman at its corner and the chair behind it form one block against the back wall
  if (z < TABLE.zf + 0.24 && x < TABLE.x1 + 0.22) return false;
  if (Math.hypot(x - WOMAN.x, z - WOMAN.z) < WOMAN.r + BODY) return false;
  if (x > CHAIR2.x - 0.4 && Math.abs(z - CHAIR2.z) < 0.43) return false; // chair on the dim wall
  if (x > BENCH.x0 - 0.22 && x < BENCH.x1 + 0.22 && z > BENCH.z0 - 0.22) return false; // bench by the door
  return true;
}

/**
 * Young Woman with a Water Pitcher (Vermeer, c. 1662) as one closed Delft room in metres.
 * Painter at the origin, -Z toward the map wall, window wall on -X.
 */
export async function createWorld(scene: THREE.Scene): Promise<WalkableWorld> {
  const tex = await loadTextures();
  const root = new THREE.Group();
  root.name = 'vermeer';
  scene.add(root);
  const prevBackground = scene.background;
  const prevFog = scene.fog;
  scene.background = new THREE.Color(0x15130f);
  scene.fog = null;

  const paint = paintMaterial(tex.paint);
  const room = buildRoom(tex);
  root.add(room.group);
  const still = buildStill(paint);
  root.add(still.group);
  // her hands meet the casement stile just below the anchor corner and the pitcher handle
  const handAtCasement = ray(153, 657, 2.555);
  const woman = buildWoman(paint, handAtCasement, still.pitcherHandle.clone().add(new THREE.Vector3(0.012, 0.012, 0.02)));
  root.add(woman.mesh);

  // ---- measured anchors, each a child of the feature it names ------------------------------
  const landmarks: Record<string, THREE.Object3D> = {};
  const mark = (id: string, parent: THREE.Object3D, p: THREE.Vector3): void => {
    const o = new THREE.Object3D();
    o.name = 'landmark:' + id;
    o.position.copy(p);
    parent.add(o);
    landmarks[id] = o;
  };
  mark('casement', room.casement, room.casementCorner);
  mark('hood', woman.mesh, woman.crown);
  mark('map-roller', still.map, still.rollerFinial);
  mark('pitcher', still.pitcher, still.pitcherRim);
  mark('basin', still.basin, still.basinEdge);
  root.updateMatrixWorld(true);

  return {
    start: { position: [0, CAL.eye, 0], yaw: 0, pitch: CAL.pitch, fov: CAL.fov, aspect: ASPECT },
    canStand,
    groundY: () => 0,
    landmarks,
    dispose() {
      scene.remove(root);
      scene.background = prevBackground;
      scene.fog = prevFog;
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
      for (const m of room.materials) m.dispose();
      paint.dispose();
      for (const t of Object.values(tex)) t.dispose();
    },
  };
}

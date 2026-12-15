import * as THREE from 'three';
import type { WalkableWorld } from '../../world';
import { loadTextures } from './assets';
import { ASPECT, CAL, ray } from './calib';
import { buildWoman, WOMAN } from './figure';
import { paintMaterial } from './geo';
import { BENCH, buildRoom, LEDGE_X, X0, X1, Z1, ZB, ZP } from './room';
import { buildStill, CHAIR, CHAIR2, TABLE } from './still';

/** Collision: room bounds inset by a body radius, minus the table, the chair behind it, the woman and the bench. */
const BODY = 0.25;
export function canStand(x: number, z: number): boolean {
  // behind the painted back plane the window side and the far side run on along the sight lines through their corners
  const behind = z < ZP;
  const left = behind ? X0 * (z / ZP) : LEDGE_X;
  const right = behind ? X1 * (z / ZP) : X1;
  if (!(x > left + BODY && x < right - BODY && z > ZB + 0.28 && z < Z1 - 0.28)) return false;
  // the table itself, then the chair behind it (footprint about 0.46 by 0.42 m)
  if (x > TABLE.x0 - BODY && x < TABLE.x1 + BODY && z > TABLE.zb - BODY && z < TABLE.zf + BODY) return false;
  if (Math.abs(x - CHAIR.x) < 0.23 + BODY && Math.abs(z - CHAIR.z) < 0.21 + BODY) return false;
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

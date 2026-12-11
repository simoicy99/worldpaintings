import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import type { WorldFactory } from '../../world';
import { BOARD_S, buildSloop, deckY, hb, rail } from './boat';
import { Cam, EYE_Y, FOV, HORIZON, PITCH, sea } from './calib';
import { buildSpout, cleanStudies, SPOUT_DEPTH } from './far';
import { buildFlotsam } from './flotsam';
import { paintToward } from './geo';
import { buildMan } from './man';
import { buildSea } from './sea';
import { buildSharks } from './sharks';
import { bounded, settleBoarding, state, walkHeight } from './walk';

/**
 * The Gulf Stream (Winslow Homer, 1899). The dismasted sloop lies broadside in the trough, heeled
 * toward the painter, its green transom and the reclining man turned to the right, five sharks in
 * the near water and one waterspout on the right horizon.
 *
 * The painter floats on a raft of the sloop's own wreckage riding the swell crest. A spar bridge
 * leads out of the frame to the right, to a pad of boards lashed against the starboard quarter
 * (view over the transom at the man), then along an outrigger on the hidden starboard side and up a
 * cleated ladder over the far rail onto the foredeck, from where the companionway and the hold
 * with its cane lie open aft. The open sea is never walkable.
 */

const ID = 'gulf-stream';

/** painter's rays through the anchor pixels, hit on the named parts */
const ANCHORS: Array<{ id: string; uv: [number, number]; depth: number }> = [
  { id: 'head', uv: [0.6125, 0.40199], depth: 8.2 },
  { id: 'hatch', uv: [0.427381, 0.493532], depth: 10.2 },
  { id: 'bow', uv: [0.677976, 0.549254], depth: 8.0 },
  { id: 'fin', uv: [0.6375, 0.736318], depth: 6.3 },
  { id: 'spout', uv: [0.846429, 0.18209], depth: SPOUT_DEPTH },
];

function hitOn(a: AtelierContext, target: THREE.Object3D, uv: [number, number], depth: number): THREE.Vector3 {
  const dir = a.pixel(uv[0], uv[1], 1).sub(a.eye).normalize();
  const ray = new THREE.Raycaster(a.eye.clone(), dir, 0.1, 2000);
  const meshes: THREE.Object3D[] = [];
  target.updateWorldMatrix(true, true);
  target.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && o.visible) meshes.push(o);
  });
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? hit.point.clone() : a.pixel(uv[0], uv[1], depth);
}

function build(a: AtelierContext): void {
  const cam = new Cam(a.size.aspect, a.eye.y);

  const sloop = buildSloop(a, cam);
  state.grid = sloop.grid;
  // the ladder meets the warped far rail, the last step lands on the warped foredeck
  const railTop = sloop.at(BOARD_S, -hb(BOARD_S), rail(BOARD_S));
  const outboard = sloop.at(BOARD_S, -hb(BOARD_S) - 0.42, rail(BOARD_S));
  const ladderTop = new THREE.Vector3(outboard.x, railTop.y + 0.02, outboard.z);
  // the plank's inboard end stays outboard of the companionway coaming and well clear of the mast stump
  const landing = sloop.at(BOARD_S, -hb(BOARD_S) + 0.4, deckY(BOARD_S) - 0.025);
  settleBoarding(ladderTop, railTop, landing);

  const man = buildMan(a);
  const sharks = buildSharks(a);
  buildFlotsam(a, cam);
  const spout = buildSpout(a);
  // the open sea's own rolling surface, laid over the near and middle water all round the painter
  buildSea(a);

  paintToward(a.scene, a.eye);

  const parts: Record<string, THREE.Object3D> = {
    head: man.head,
    hatch: sloop.coaming,
    bow: sloop.transom,
    fin: sharks.finB,
    spout,
  };
  // the first visible surface on the ray: the transom lip is fronted by its name board
  const search: Record<string, THREE.Object3D> = { ...parts, bow: sloop.group };
  for (const an of ANCHORS) {
    a.mark(an.id, parts[an.id], hitOn(a, search[an.id], an.uv, an.depth));
  }
}

const atelier = makeAtelier({
  id: ID,
  // the atelier's terrain is the open sea itself; the painter stands on the raft above it
  eye: EYE_Y - sea(0, 0),
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#77776f', '#cdbd9b', '#a69d86'],
  floor: ['#1f4b4d', '#0f2b2e'],
  horizon: HORIZON,
  range: 14,
  depth: 700,
  height: sea,
  bounded,
  // high light from the right and behind the painter, as on the lit transom and the man's shoulders;
  // the modelled volumes' cast shadows fall away from him, behind what casts them
  cast: [0.35, 0.85, 0.45],
  build,
});

/**
 * The walk stands on the raft, the bridge, the pad, the outrigger, the ladder and the deck: the
 * viewer's ground is that footing (open sea elsewhere), while the rendered terrain stays water.
 */
export const createWorld: WorldFactory = async (scene) => {
  const world = await atelier(scene);
  const root = scene.getObjectByName(`atelier:${ID}`) ?? undefined;
  // open water takes no crisp cast shadow: the sea keeps the painted light; the deck, the man and the
  // flotsam still shadow one another
  const catcher = root?.getObjectByName('atelier:ground-shadow');
  if (catcher) catcher.visible = false;
  let studies: THREE.Texture[] = [];
  try {
    studies = await cleanStudies(root, ID);
  } catch {
    studies = [];
  }
  const dispose = world.dispose;
  return {
    ...world,
    groundY: (x, z) => walkHeight(x, z) ?? sea(x, z),
    dispose() {
      dispose?.();
      for (const t of studies) t.dispose();
      state.grid = null;
    },
  };
};

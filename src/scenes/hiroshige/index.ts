import * as THREE from 'three';
import type { WalkableWorld } from '../../world';
import { PAL, disposeKitCache, paperTexture, plankTexture } from './kit';
import { ASPECT, AX, AZ, BRIDGE_L, CAM, EYE_Y, FAR_W, PHI, WATER_Y, canStand, groundY } from './layout';
import { buildContacts, buildRain, buildRiver, buildSky, buildTrees, buildWillows } from './nature';
import { buildPeople, buildRaft } from './people';
import { buildAtake, buildBridge, buildLookout, buildRamp, buildTown, type Mats } from './structures';

/**
 * Sudden Shower over Shin-Ōhashi Bridge and Atake (Hiroshige, 1857) as one walkable riverside.
 * The painter's eye is a timber lookout on the Edo quay; a stair leads down to the bridgehead.
 * Geometry is in stable metres; see references/hiroshige/overhead.txt for the measured plan.
 */
export function createWorld(scene: THREE.Scene): WalkableWorld {
  const root = new THREE.Group();
  root.name = 'hiroshige';
  scene.add(root);
  const textures: THREE.Texture[] = [];

  const prevBackground = scene.background;
  const prevFog = scene.fog;
  const haze = new THREE.Color(PAL.skyLow).lerp(new THREE.Color(0x8aa09f), 0.4);
  scene.background = haze.clone();
  scene.fog = new THREE.FogExp2(haze.getHex(), 0.0017);

  const paper = paperTexture();
  const planks = plankTexture();
  textures.push(paper, planks);
  const mats: Mats = {
    solid: new THREE.MeshBasicMaterial({ vertexColors: true, map: paper, side: THREE.DoubleSide }),
    // key-block lines sit a little under full ink so close timber and cloth edges read cut, not ruled; the rain keeps its own weight
    key: new THREE.LineBasicMaterial({ color: PAL.key, transparent: true, opacity: 0.68 }),
    deck: new THREE.MeshBasicMaterial({ map: planks, side: THREE.DoubleSide }),
  };

  // world-aligned parts: sky, rain and the lookout whose rail sits square under the painter's frame
  root.add(buildSky(textures), buildRain(), buildLookout(mats));

  // everything that belongs to the river is laid out in the river frame (s along the bridge, w downstream)
  const river = new THREE.Group();
  river.name = 'river-frame';
  river.position.set(AX, 0, AZ);
  river.rotation.y = PHI;
  root.add(river);

  const bridge = buildBridge(mats);
  const people = buildPeople(mats);
  const raft = buildRaft(mats);
  river.add(
    buildRiver(mats, textures), bridge.group, buildRamp(mats), buildTown(mats), buildAtake(mats),
    buildTrees(), buildWillows(mats), people.group, raft.group, buildContacts(people.contacts, bridge.postFeet),
  );

  // measured anchors: each node is a child of the feature it names
  const farBank = new THREE.Object3D();
  farBank.name = 'landmark:far-bank';
  farBank.position.set(BRIDGE_L, WATER_Y, FAR_W); // foot of the Atake shore where the measured ray meets it
  river.add(farBank);
  const landmarks: Record<string, THREE.Object3D> = {
    raftsman: raft.head,
    parasol: people.apex.parasol,
    'far-bank': farBank,
    'straw-cape': people.apex['straw-cape'],
    pier: bridge.pierFoot,
  };
  people.apex.parasol.name = 'landmark:parasol';
  people.apex['straw-cape'].name = 'landmark:straw-cape';

  root.updateMatrixWorld(true);

  return {
    start: { position: [0, EYE_Y, 0], yaw: 0, pitch: CAM.pitch, fov: CAM.fov, aspect: ASPECT },
    canStand,
    groundY,
    landmarks,
    dispose() {
      scene.remove(root);
      scene.background = prevBackground;
      scene.fog = prevFog;
      const geos = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) geos.add(m.geometry);
        if (m.material) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      });
      for (const g of geos) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      disposeKitCache();
    },
  };
}

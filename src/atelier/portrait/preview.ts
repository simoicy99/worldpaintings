/**
 * Dev-only check page for the portrait heads (not part of the build):
 *   /src/atelier/portrait/preview.html?pack=card-players&yaw=65&pitch=0&dist=0.9&variant=all
 * (no pack = the Socrates pack, loaded with the argument-less call exactly as its scene does)
 * Shows the four heads (or one) lit by a warm key light, from a camera yaw around each head
 * (0 = in front, 90 = the sitter's left side, 180 = behind). `?cycle=1` loads, disposes and
 * reloads the set several times and reports the renderer's resource counts in window.__portraitCheck.
 */
import * as THREE from 'three';
import { loadPortraits, PORTRAIT_PACKS, type PortraitPack, type PortraitVariant, type Portraits } from './index';

const q = new URLSearchParams(location.search);
const yaw = (Number(q.get('yaw') ?? 65) * Math.PI) / 180;
const pitch = (Number(q.get('pitch') ?? 0) * Math.PI) / 180;
const dist = Number(q.get('dist') ?? 0.95);
const bow = (Number(q.get('bow') ?? 0) * Math.PI) / 180;
const only = q.get('variant') ?? 'all';
const packName = q.get('pack');
const pack = (packName ?? 'socrates') as PortraitPack;
const load = (): Promise<Portraits> => (packName ? loadPortraits(packName) : loadPortraits()) as Promise<Portraits>;
const PACK: readonly PortraitVariant[] = PORTRAIT_PACKS[pack] ?? [];
const W = Number(q.get('w') ?? 1600), H = Number(q.get('h') ?? 520);

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.shadowMap.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2622);
scene.add(new THREE.HemisphereLight(0xd8cfc0, 0x3a3028, 1.1));
const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
key.position.set(-2, 3, 2.5);
key.castShadow = true;
scene.add(key);

const variants: PortraitVariant[] = only === 'all' ? [...PACK] : [only as PortraitVariant];
const height = 0.23;
const root = new THREE.Group();
root.position.set(0.3, 0.1, -0.2); // a non-identity parent: placement must still land on world centres
root.rotation.y = 0.4;
root.scale.setScalar(1.3);
scene.add(root);

async function main() {
  const info: Record<string, unknown> = {};
  if (q.get('cycle')) {
    for (let i = 0; i < 4; i++) {
      const p = await load();
      for (const v of PACK) p.add(root, { name: v, variant: v, center: new THREE.Vector3(), facing: new THREE.Vector3(0, 0, 1), height });
      renderer.render(scene, new THREE.PerspectiveCamera());
      p.dispose();
    }
    info.afterCycles = { ...renderer.info.memory, children: root.children.length };
  }
  if (q.get('retry')) {
    // the first load may be made to fail by the test harness; the next must try the network again
    const first = await load();
    info.firstQuality = first.quality;
    first.add(root, { name: 'probe', variant: PACK[0], center: new THREE.Vector3(9, 9, 9), facing: new THREE.Vector3(0, 0, 1), height });
    first.dispose();
  }
  const portraits = await load();
  info.quality = portraits.quality;
  info.pack = portraits.pack;
  const cams: THREE.PerspectiveCamera[] = [];
  variants.forEach((v, i) => {
    const center = new THREE.Vector3(i * 2, 1.6, 0);
    const facing = new THREE.Vector3(0, 0, 1);
    const head = portraits.add(root, { name: v, variant: v, center, facing, height, bow });
    const wp = head.getWorldPosition(new THREE.Vector3());
    const names: string[] = [];
    head.traverse((o) => names.push(o.name));
    // the neck metadata must lie on the mesh itself: each ring point (head units, group-local) taken to world
    // and compared with the nearest painted-head vertex
    head.updateMatrixWorld(true);
    const pi = head.userData.portrait as { variant: string; neckRing?: THREE.Vector3[]; skin?: THREE.Color };
    const verts: THREE.Vector3[] = [];
    head.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !/painted|vertex|head/i.test(m.name + (m.material as THREE.Material).type)) return;
      const pa = m.geometry.getAttribute('position');
      for (let k = 0; k < pa.count; k += 1) verts.push(new THREE.Vector3().fromBufferAttribute(pa, k).applyMatrix4(m.matrixWorld));
    });
    let neckErr = 0;
    for (const p of pi.neckRing ?? []) {
      const w = head.localToWorld(p.clone());
      let best = Infinity;
      for (const q of verts) best = Math.min(best, q.distanceToSquared(w));
      neckErr = Math.max(neckErr, Math.sqrt(best));
    }
    info[v] = { placedError: wp.distanceTo(center), got: pi.variant, names, hatBand: head.userData.portrait.hatBand,
      neckRing: pi.neckRing?.length ?? 0, neckErr, skin: pi.skin ? '#' + pi.skin.getHexString() : null };
    const cam = new THREE.PerspectiveCamera(30, W / variants.length / H, 0.01, 20);
    // camera yaw measured from the face: 0 in front, 90 on the sitter's left (+x)
    cam.position.set(center.x + dist * Math.sin(yaw) * Math.cos(pitch), center.y + dist * Math.sin(pitch), center.z + dist * Math.cos(yaw) * Math.cos(pitch));
    cam.lookAt(center.x, center.y - 0.02, center.z);
    cams.push(cam);
  });
  const w = W / variants.length;
  renderer.setScissorTest(true);
  cams.forEach((cam, i) => {
    renderer.setViewport(i * w, 0, w, H);
    renderer.setScissor(i * w, 0, w, H);
    renderer.render(scene, cam);
  });
  info.memory = { ...renderer.info.memory };
  (window as unknown as { __portraitCheck: unknown }).__portraitCheck = info;
  document.title = 'ready';
}
main();

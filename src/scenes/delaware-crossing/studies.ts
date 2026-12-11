import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/**
 * The left and right directional studies repeat the painting's own boat and crew beside the
 * frame (seen from the side, a second Washington under a second flag). This world carries
 * cleaned copies of both (assets/*-clean.webp: the duplicated boat, its oars and the nearest
 * procession boat painted out with the studies' own water, bank and sky), and hands them to its
 * own far field on its first frame, so the far wall and the distant water read the river without
 * the twin. The shared studies and the atelier are untouched; the projection, horizon and
 * hand-over between views stay exactly the atelier's own.
 */

const LEFT = new URL('./assets/left-clean.webp', import.meta.url).href;
const RIGHT = new URL('./assets/right-clean.webp', import.meta.url).href;

function load(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function texture(img: HTMLImageElement): THREE.Texture {
  const t = new THREE.Texture(img);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export async function cleanStudies(a: AtelierContext): Promise<void> {
  if (typeof document === 'undefined') return;
  const [l, r] = await Promise.all([load(LEFT), load(RIGHT)]);
  const swap: Record<string, THREE.Texture> = {};
  if (l) swap.uSideL = texture(l);
  if (r) swap.uSideR = texture(r);
  if (!Object.keys(swap).length) return;

  // The environment shell is added by the atelier after build(), so the swap rides the first
  // render of a real mesh this scene already built: by then the shell's materials exist, and
  // their uniforms are read when the shell draws. The host keeps its own callback, is only
  // exempted from culling until the hand-over has happened, and the cleaned textures are
  // released with the host's material when the world disposes.
  const drawable = (o: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  let host: THREE.Mesh | undefined;
  let radius = 0;
  a.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.material || !m.geometry || !drawable(m)) return;
    const g = m.geometry;
    if (!g.attributes.position?.count) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere?.radius ?? 0;
    if (r > radius) {
      radius = r;
      host = m;
    }
  });
  if (!host) {
    for (const t of Object.values(swap)) t.dispose();
    return;
  }

  const mesh = host;
  const own = mesh.onBeforeRender;
  const culled = mesh.frustumCulled;
  mesh.frustumCulled = false;
  mesh.onBeforeRender = function (this: THREE.Mesh, ...args: Parameters<THREE.Object3D['onBeforeRender']>) {
    own.apply(this, args);
    let swapped = false;
    a.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | THREE.ShaderMaterial[] | undefined;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
        const u = mat.uniforms;
        if (!u || !u.uSideL || !u.uHasSide) continue;
        for (const [k, t] of Object.entries(swap)) if (u[k]) u[k].value = t;
        swapped = true;
      }
    });
    if (!swapped) return; // shell not in the scene yet: try again next draw
    mesh.onBeforeRender = own;
    mesh.frustumCulled = culled;
  };
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  mats[0].addEventListener('dispose', () => {
    for (const t of Object.values(swap)) t.dispose();
  });
}

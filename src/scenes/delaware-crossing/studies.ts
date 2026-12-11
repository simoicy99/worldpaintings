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

  // an empty, never-culled mesh whose first render hands the cleaned studies to this world's
  // environment materials (built after the scene's own objects), then retires
  const hook = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  hook.name = 'studies: cleaned side views';
  hook.frustumCulled = false;
  hook.onBeforeRender = () => {
    a.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.ShaderMaterial | THREE.ShaderMaterial[] | undefined;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
        const u = mat.uniforms;
        if (!u || !u.uSideL || !u.uHasSide) continue;
        for (const [k, t] of Object.entries(swap)) if (u[k]) u[k].value = t;
      }
    });
    hook.visible = false;
    hook.onBeforeRender = () => {};
  };
  // the textures go when the world releases the hook's material
  (hook.material as THREE.MeshBasicMaterial).addEventListener('dispose', () => {
    for (const t of Object.values(swap)) t.dispose();
  });
  a.scene.add(hook);
}

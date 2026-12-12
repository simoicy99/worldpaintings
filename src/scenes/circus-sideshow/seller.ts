import * as THREE from 'three';
import { artUrl } from '../../atelier';
import { divisionist } from './divisionism';

/**
 * The woman who sells tickets at the wing's window (an imagined continuation: the Met's note has the
 * queue at the right edge leading to an off-frame box office; she is nobody in particular).
 *
 * Her body is the CC0 MakeHuman base mesh, re-sculpted to her own face and figure, posed seated at the
 * counter (right hand passing a ticket out through the window between thumb and index, left hand flat on
 * the counter), dressed in a fitted plum bodice with gathered sleeve-heads, a standing linen collar and
 * turned-back cuffs, her hair parted and drawn into a low knot. Baked once to
 * public/art/circus-sideshow/seller.bin (see references/circus-sideshow/seller-source.md); paint is
 * per-vertex, broken here into fixed divisionist touches.
 *
 * Optional: public/art/circus-sideshow/seller-pigment.webp, sampled in the neutral MakeHuman UV that her
 * skin keeps, replaces the baked skin paint when it is present.
 */

export interface SellerAsset {
  geometry: THREE.BufferGeometry;
  landmarks: Record<string, number[] | number | number[][]>;
  pigment: THREE.Texture | null;
}

interface Section { offset: number; length: number; type: string }
interface Manifest {
  format: number;
  sections: Record<string, Section>;
  positionRange: [number[], number[]];
  landmarks: Record<string, number[] | number | number[][]>;
}

function view<T>(bin: ArrayBuffer, s: Section, C: { new (b: ArrayBuffer, o: number, l: number): T; BYTES_PER_ELEMENT: number }): T {
  return new C(bin, s.offset, s.length / C.BYTES_PER_ELEMENT);
}

async function loadPigment(): Promise<THREE.Texture | null> {
  try {
    const r = await fetch(artUrl('circus-sideshow', 'seller-pigment.webp'));
    if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) return null;
    const bmp = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY' });
    const t = new THREE.Texture(bmp as unknown as HTMLImageElement);
    t.flipY = false;
    t.wrapS = THREE.RepeatWrapping;
    // a square atlas is laid out in MakeHuman's own UV; otherwise it is the head cylinder (see seller.json)
    t.userData.makehumanLayout = bmp.width === bmp.height;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  } catch {
    return null;
  }
}

/** Never rejects: null when the asset is missing (the scene then keeps a simple stand-in). */
export async function loadSeller(): Promise<SellerAsset | null> {
  try {
    const [manifest, bin, pigment] = await Promise.all([
      fetch(artUrl('circus-sideshow', 'seller.json')).then((r) => (r.ok ? (r.json() as Promise<Manifest>) : Promise.reject(new Error(String(r.status))))),
      fetch(artUrl('circus-sideshow', 'seller.bin')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))),
      loadPigment(),
    ]);
    if (manifest.format !== 1) throw new Error('unknown format');
    const S = manifest.sections;
    const pq = view(bin, S.position, Int16Array);
    const nq = view(bin, S.normal, Int8Array);
    const cq = view(bin, S.color, Uint8Array);
    const part = view(bin, S.part, Uint8Array);
    const uvq = view(bin, S.uv, Uint16Array);
    const puvq = S.puv ? view(bin, S.puv, Uint16Array) : null;
    const index = S.index.type === 'uint32' ? view(bin, S.index, Uint32Array) : view(bin, S.index, Uint16Array);
    const [lo, hi] = manifest.positionRange;
    const n = part.length;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = lo[k] + ((pq[i * 3 + k] + 32768) / 65535) * (hi[k] - lo[k]);
        nor[i * 3 + k] = nq[i * 3 + k] / 127;
      }
      c.setRGB(cq[i * 3] / 255, cq[i * 3 + 1] / 255, cq[i * 3 + 2] / 255, THREE.SRGBColorSpace);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPart', new THREE.BufferAttribute(Float32Array.from(part), 1));
    g.setAttribute('aMhUv', new THREE.BufferAttribute(Float32Array.from(uvq, (x) => x / 65535), 2));
    if (puvq) g.setAttribute('aPuv', new THREE.BufferAttribute(Float32Array.from(puvq, (x, i) => (x / 65535) * (i % 2 === 0 ? 2 : 1)), 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return { geometry: g, landmarks: manifest.landmarks, pigment };
  } catch (e) {
    console.warn('circus-sideshow: seller asset unavailable, using the stand-in', e);
    return null;
  }
}

/* part ids: skin, bodice, (unused), hair, eye, lash, linen, paper, metal, jet, face, painted hair shell */
const PART_TOUCH: Array<[number, number]> = [
  [0.0042, 0.42], // skin: fine, gentle (the face must read)
  [0.0085, 0.62], // plum wool
  [0.009, 0.6],
  [0.0055, 0.4], // hair
  [0.003, 0.0], // eyes: none
  [0.003, 0.0], // lashes
  [0.006, 0.38], // linen
  [0.004, 0.3], // ticket
  [0.004, 0.2],
  [0.004, 0.0],
  [0.0042, 0.3], // face (procedural paint; the pigment study takes it over when present)
  [0.0055, 0.4], // hair shell
];

/** her mesh and material; `parent` is placed by the wing (local +z toward the customer) */
export function sellerMesh(asset: SellerAsset): THREE.Mesh {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
  divisionist(m, { cell: 0.006, space: 'object', parts: PART_TOUCH, warm: 0.34 });
  const tex = asset.pigment;
  if (tex && asset.geometry.getAttribute('aPuv')) {
    // The study's paint already holds its light: it is laid on as colour that the gas only half models
    // (diffuse) and half carries itself (a low emissive), so turning round her never doubles the shading.
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      prev.call(m, shader, r);
      shader.uniforms.uPig = { value: tex };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aPuv;\nattribute vec2 aMhUv;\nvarying vec2 vPigUv;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\nvPigUv = ${tex.userData.makehumanLayout ? 'aMhUv' : 'aPuv'};`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uPig;\nvarying vec2 vPigUv;\nvec3 pigTex; float pigOn;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          pigOn = (abs(vDivPart - 10.0) < 0.5 || abs(vDivPart - 11.0) < 0.5${tex.userData.makehumanLayout ? '' : ' || abs(vDivPart - 4.0) < 0.5'}) ? 1.0 : 0.0;
          pigTex = texture2D(uPig, vPigUv).rgb;
          if (pigOn > 0.5) diffuseColor.rgb = pigTex * 0.72;`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += pigOn * pigTex * 0.2;');
    };
    m.customProgramCacheKey = () => `circus-seller-pigment-${tex.userData.makehumanLayout ? 'mh' : 'cyl'}`;
  }
  const mesh = new THREE.Mesh(asset.geometry, m);
  mesh.name = 'ticket-seller';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (tex) mesh.userData.ownedTextures = [tex];
  return mesh;
}

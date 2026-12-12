import * as THREE from 'three';
import { artUrl } from '../../atelier';
import { divisionist } from './divisionism';

/**
 * The crowd's bodies: a man in a frock coat (hands down, or clasped behind him) and a woman in a bodice
 * and long skirt, baked once from the CC0 MakeHuman base mesh (public/art/circus-sideshow/crowd.bin),
 * with their heads as separate pieces so each can be sized inside its painted silhouette. Every person
 * shares the geometry and takes his or her own coat, legs, hair and skin colours from uniforms; the
 * moustache is shown per person. Units: figure heights (soles 0, crown 1).
 */

export type CrowdVariant = 'man' | 'man-back' | 'woman';

export interface CrowdAsset {
  body: Record<CrowdVariant, THREE.BufferGeometry>;
  head: Record<CrowdVariant, THREE.BufferGeometry>;
  neck: number;
  skinBase: THREE.Color;
}

interface Section { offset: number; length: number; type: string }

export async function loadCrowd(): Promise<CrowdAsset | null> {
  try {
    const [m, bin] = await Promise.all([
      fetch(artUrl('circus-sideshow', 'crowd.json')).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      fetch(artUrl('circus-sideshow', 'crowd.bin')).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))),
    ]);
    const S = m.sections as Record<string, Section>;
    const pq = new Int16Array(bin, S.position.offset, S.position.length / 2);
    const nq = new Int8Array(bin, S.normal.offset, S.normal.length);
    const cq = new Uint8Array(bin, S.color.offset, S.color.length);
    const part = new Uint8Array(bin, S.part.offset, S.part.length);
    const index = new Uint32Array(bin, S.index.offset, S.index.length / 4);
    const [lo, hi] = m.positionRange as [number[], number[]];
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
      const tinted = part[i] === 1 || part[i] === 2 || part[i] === 3 || part[i] === 12;
      if (tinted) c.setRGB(cq[i * 3] / 255, cq[i * 3 + 1] / 255, cq[i * 3 + 2] / 255);
      else c.setRGB(cq[i * 3] / 255, cq[i * 3 + 1] / 255, cq[i * 3 + 2] / 255, THREE.SRGBColorSpace);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const attrs = {
      position: new THREE.BufferAttribute(pos, 3),
      normal: new THREE.BufferAttribute(nor, 3),
      color: new THREE.BufferAttribute(col, 3),
      aPart: new THREE.BufferAttribute(Float32Array.from(part), 1),
    };
    const piece = (key: string) => {
      const [start, count] = m.pieces[key] as [number, number];
      const g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
      g.setIndex(new THREE.BufferAttribute(index.slice(start, start + count), 1));
      g.computeBoundingSphere();
      return g;
    };
    const vs: CrowdVariant[] = ['man', 'man-back', 'woman'];
    const body = Object.fromEntries(vs.map((v) => [v, piece(`${v}:body`)])) as Record<CrowdVariant, THREE.BufferGeometry>;
    const headMan = piece('man:head');
    const head = { man: headMan, 'man-back': headMan, woman: piece('woman:head') };
    return { body, head, neck: m.neck as number, skinBase: new THREE.Color(m.skinBase as string) };
  } catch (e) {
    console.warn('circus-sideshow: crowd asset unavailable, keeping the simple figures', e);
    return null;
  }
}

export interface Dress {
  coat: string;
  legs: string;
  skin: string;
  hair: string;
  moustache: boolean;
}

const TOUCH: Array<[number, number]> = [
  [0.006, 0.4], [0.012, 0.6], [0.012, 0.55], [0.008, 0.45], [0.004, 0], [0.004, 0], [0.009, 0.4], [0.004, 0], [0.01, 0.35], [0.004, 0], [0.004, 0], [0.004, 0], [0.006, 0.4],
];

/** one person's material: the shared program with that person's colours */
export function dressMaterial(asset: CrowdAsset, d: Dress): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  divisionist(m, { cell: 0.01, space: 'object', parts: TOUCH.slice(0, 12), warm: 0.3 });
  const coat = new THREE.Color(d.coat);
  const legs = new THREE.Color(d.legs);
  const hair = new THREE.Color(d.hair);
  const skin = new THREE.Color(d.skin);
  const tint = new THREE.Vector3(skin.r / asset.skinBase.r, skin.g / asset.skinBase.g, skin.b / asset.skinBase.b);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, r) => {
    prev.call(m, shader, r);
    Object.assign(shader.uniforms, {
      uCoat: { value: coat },
      uLegs: { value: legs },
      uHair: { value: hair },
      uSkinTint: { value: tint },
      uMoustache: { value: d.moustache ? 1 : 0 },
    });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCoat;\nuniform vec3 uLegs;\nuniform vec3 uHair;\nuniform vec3 uSkinTint;\nuniform float uMoustache;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float pp = vDivPart;
          if (abs(pp - 12.0) < 0.5 && uMoustache < 0.5) discard;
          if (abs(pp - 1.0) < 0.5) diffuseColor.rgb = uCoat * vColor.r;
          else if (abs(pp - 2.0) < 0.5) diffuseColor.rgb = uLegs * vColor.r;
          else if (abs(pp - 3.0) < 0.5 || abs(pp - 12.0) < 0.5) diffuseColor.rgb = uHair * vColor.r;
          else if (pp < 0.5) diffuseColor.rgb *= uSkinTint;
        }`,
      );
  };
  m.customProgramCacheKey = () => 'circus-crowd-dress';
  return m;
}

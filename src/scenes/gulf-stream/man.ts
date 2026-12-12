import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { Cam, PITCH } from './calib';
import { eyeOnly, mesh } from './geo';

/**
 * The survivor, one continuous posed body (public/art/gulf-stream/survivor.*, baked by
 * references/gulf-stream/survivor/bake_survivor.py): the CC0 MakeHuman base body shaped as a strong
 * working man and posed onto the painted joints — reclining on his right arm with the palm flat on the
 * heeled deck, left hand on his belly, right leg out toward the hold with the foot on its heel, left
 * knee drawn up, head carried high and turned to the stern. The head is the shared CC0 portrait
 * topology (public/art/portrait/heads.bin, youth positions only) re-shaped for him, with its own ears,
 * eye sockets, eyeballs and a stippled close-cropped hairline; the trousers are the base mesh's tights
 * loosened off the body and torn below the knee; a pale rag lies down his sternum.
 *
 * Paint: his own world-specific pigment per vertex (deep umber skin warming at the extremities, paler
 * palms and soles, blue-black hair, pale duck trousers). Under the high sea light the shader adds the
 * cool teal bounce of the surrounding water from below and a warm grey sky fill from above, a soft
 * sheen on skin only, and broken grey-brown patches over the cloth. From the painter's own eye the
 * figure shows Homer's paint exactly (eyeOnly), so the opening is unchanged.
 */

/** world-space joints of the painted pose (kept for the anchor search and fallbacks) */
export const HEAD_AT = new THREE.Vector3(1.017, 1.8015, -8.196);

interface Meta {
  vertexCount: number;
  triangleCount: number;
  position: { min: number[]; step: number[] };
  sections: Record<string, { offset: number; length: number }>;
  head: { centre: number[]; height: number };
}

async function loadSurvivor(): Promise<{ geo: THREE.BufferGeometry; meta: Meta } | null> {
  try {
    const [mr, br] = await Promise.all([fetch(artUrl('gulf-stream', 'survivor.json')), fetch(artUrl('gulf-stream', 'survivor.bin'))]);
    if (!mr.ok || !br.ok) return null;
    const meta = (await mr.json()) as Meta;
    const buf = await br.arrayBuffer();
    const n = meta.vertexCount;
    const s = meta.sections;
    const q = new Int16Array(buf, s.position.offset, n * 3);
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) {
      const k = i % 3;
      pos[i] = meta.position.min[k] + (q[i] + 32767) * meta.position.step[k];
    }
    const index = new Uint16Array(buf, s.index.offset, meta.triangleCount * 3);
    const c8 = new Uint8Array(buf, s.color.offset, n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      c.setRGB(c8[i * 3] / 255, c8[i * 3 + 1] / 255, c8[i * 3 + 2] / 255, THREE.SRGBColorSpace);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const kind = new Float32Array(new Uint8Array(buf, s.kind.offset, n));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
    geo.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return { geo, meta };
  } catch {
    return null;
  }
}

/** skin, hair and cloth under the maritime light; the original only at the painter's eye */
function survivorMaterial(a: AtelierContext): THREE.MeshStandardMaterial {
  const cam = new Cam(a.size.aspect, a.eye.y);
  const m = eyeOnly(a, '#ffffff', cam.eye, PITCH, [cam.tanH, cam.tanV]);
  m.vertexColors = true;
  m.roughness = 0.6;
  const prev = m.onBeforeCompile;
  const uniforms = {
    uGsBounce: { value: new THREE.Color('#2f8a84') }, // the sea's turquoise thrown back up onto him
    uGsSky: { value: new THREE.Color('#b9ad92') }, // the overcast's warm grey from above
    uGsPatch: { value: new THREE.Color('#5d5748') }, // the grey-brown tears and stains of the duck trousers
  };
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vGsKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGsKind = aKind;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGsBounce;
        uniform vec3 uGsSky;
        uniform vec3 uGsPatch;
        varying float vGsKind;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float cloth = 1.0 - step(0.5, abs(vGsKind - 1.0));
          // broken patches and long brush drags over the pale cloth, set by world position (stable)
          vec3 q = vAtW * vec3(7.0, 11.0, 7.0);
          float drag = sin(q.x * 1.7 + q.z * 1.3 + 2.0 * sin(q.y * 0.9 + q.x * 0.5));
          float blot = sin(q.x * 0.9 - q.y * 0.7 + 1.3) * sin(q.z * 1.1 + q.y * 0.5 + 0.4);
          float patchK = smoothstep(0.05, 0.6, blot * 0.7 + drag * 0.45);
          // creases: the cloth darkens where it folds away from the light
          float crease = smoothstep(0.55, 0.95, abs(sin(q.x * 3.1 + q.y * 2.3 - q.z * 1.7 + drag)));
          diffuseColor.rgb = mix(diffuseColor.rgb, uGsPatch, cloth * clamp(patchK * 0.8 + crease * 0.35, 0.0, 0.9));
          diffuseColor.rgb *= mix(1.0, 0.88 + 0.24 * fract(sin(dot(floor(q.xy * 2.0), vec2(12.9898, 78.233))) * 43758.5), cloth * 0.6);
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // skin keeps a soft sheen; cloth, hair and rag are dry and matte; the eyes are wet
        roughnessFactor = vGsKind < 0.5 ? 0.52 : (abs(vGsKind - 3.0) < 0.5 ? 0.3 : (abs(vGsKind - 4.0) < 0.5 ? 0.45 : 0.95));`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        {
          vec3 wn = normalize(vAtN);
          float below = clamp(0.5 - 0.5 * wn.y, 0.0, 1.0);
          float above = clamp(0.5 + 0.5 * wn.y, 0.0, 1.0);
          // cool bounce from the turquoise sea under and around him, warm grey fill from the overcast
          reflectedLight.indirectDiffuse += diffuseColor.rgb * (uGsBounce * (0.55 * below * below + 0.12) + uGsSky * 0.22 * above);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'gulf-stream-survivor';
  return m;
}

export async function buildMan(a: AtelierContext): Promise<{ group: THREE.Group; head: THREE.Object3D; at: THREE.Vector3 }> {
  const group = a.group('man');
  const loaded = await loadSurvivor();
  if (!loaded) {
    // without the asset the painted figure stays in the original paint (nothing sculpted is shown)
    return { group, head: group, at: HEAD_AT.clone() };
  }
  const body = mesh('man:survivor', loaded.geo, survivorMaterial(a), group, false);
  const hc = loaded.meta.head.centre;
  return { group, head: body, at: new THREE.Vector3(hc[0], hc[1], hc[2]) };
}

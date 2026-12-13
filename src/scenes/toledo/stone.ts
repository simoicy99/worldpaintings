import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { artUrl } from '../../atelier';
import { C, fbm, noise3, sequence } from './parts';

/*
 * Stone for the Toledo scene: one shared material for every stone batch, and the dressed stair treads.
 *
 * Maps: Lichen Rock by Rico Cilliers, Poly Haven https://polyhaven.com/a/lichen_rock CC0.
 * The scan covers a 2 m × 2 m footprint; the 1k colour, OpenGL normal and ARM (AO, roughness, metal)
 * maps in public/art/toledo are sampled triplanar in world space, one repeat per TILE metres.
 */

/** metres per repeat of the maps: the 2 m scan, slightly compressed so the lichen reads at painter's distance */
const TILE = 1.8;
/** the perturbation strength for the normal map: a clear glancing light on pitted limestone */
const BUMP = 0.75;

const LICHEN = C('#6d7448');
const MORTAR = C('#2b2d29');

// shared by the vertex and fragment programs; every name is prefixed `stone` so none clashes with Three's own GLSL
const VERT_DECL = `
varying vec3 vStoneWorldPos;
varying vec3 vStoneWorldNormal;
`;
const FRAG_DECL = `
uniform sampler2D uStoneDiff;
uniform sampler2D uStoneNor;
uniform sampler2D uStoneArm;
varying vec3 vStoneWorldPos;
varying vec3 vStoneWorldNormal;
`;
// runs after the vertex colour: samples the three maps in each of the three projections (9 fetches),
// blends them by the normalised pow(|n|, 5) weights, and keeps the results for the hooks below
const FRAG_COLOR = `
  vec3 stoneBase = diffuseColor.rgb;
  vec3 stoneP = vStoneWorldPos / ${TILE.toFixed(1)};
  vec3 stoneG = normalize(vStoneWorldNormal);
  vec3 stoneW = pow(abs(stoneG), vec3(5.0));
  stoneW /= max(stoneW.x + stoneW.y + stoneW.z, 1e-5);
  vec2 stoneUvX = vec2(stoneG.x > 0.0 ? -stoneP.z : stoneP.z, stoneP.y);
  vec2 stoneUvY = stoneP.xz;
  vec2 stoneUvZ = vec2(stoneG.z > 0.0 ? stoneP.x : -stoneP.x, stoneP.y);
  vec3 stoneScan = texture2D(uStoneDiff, stoneUvX).rgb * stoneW.x + texture2D(uStoneDiff, stoneUvY).rgb * stoneW.y + texture2D(uStoneDiff, stoneUvZ).rgb * stoneW.z;
  vec3 stoneArm = texture2D(uStoneArm, stoneUvX).rgb * stoneW.x + texture2D(uStoneArm, stoneUvY).rgb * stoneW.y + texture2D(uStoneArm, stoneUvZ).rgb * stoneW.z;
  vec2 stoneNX = texture2D(uStoneNor, stoneUvX).xy * 2.0 - 1.0;
  vec2 stoneNY = texture2D(uStoneNor, stoneUvY).xy * 2.0 - 1.0;
  vec2 stoneNZ = texture2D(uStoneNor, stoneUvZ).xy * 2.0 - 1.0;
  // full textured look inside 18 m, back to the plain vertex colour by 32 m
  float stoneFade = 1.0 - smoothstep(18.0, 32.0, length(vStoneWorldPos - cameraPosition));
  // albedo: the linear scan normalised about a mid grey so its mean sits near the vertex colour, desaturated toward warm grey
  vec3 stoneRel = clamp(pow(max(stoneScan / 0.032, vec3(0.001)), vec3(0.54)), 0.5, 2.5);
  stoneRel = mix(vec3(dot(stoneRel, vec3(0.2126, 0.7152, 0.0722))), stoneRel, 0.6);
  vec3 stoneAlb = stoneBase * stoneRel * vec3(1.0, 0.98, 0.92);
  // fine lichen greens the stone a little
  stoneAlb *= mix(vec3(1.0), vec3(0.92, 0.97, 0.86), clamp((stoneScan.g - stoneScan.b) * 3.0, 0.0, 1.0) * 0.6);
  // dusky indigo in the clefts, where the ARM occlusion is low
  float stoneCleft = smoothstep(0.3, 0.8, 1.0 - stoneArm.r);
  stoneAlb = mix(stoneAlb, stoneAlb * vec3(0.72, 0.8, 1.12), stoneCleft * 0.6);
  diffuseColor.rgb = mix(stoneBase, stoneAlb, stoneFade);
  // tangent-space slopes reconstructed per plane in world space (tangent along u, bitangent along v of each projection)
  vec3 stonePert = stoneW.x * (stoneNX.x * vec3(0.0, 0.0, stoneG.x > 0.0 ? -1.0 : 1.0) + stoneNX.y * vec3(0.0, 1.0, 0.0))
    + stoneW.y * (stoneNY.x * vec3(1.0, 0.0, 0.0) + stoneNY.y * vec3(0.0, 0.0, 1.0))
    + stoneW.z * (stoneNZ.x * vec3(stoneG.z > 0.0 ? 1.0 : -1.0, 0.0, 0.0) + stoneNZ.y * vec3(0.0, 1.0, 0.0));
  // project onto the smooth geometric normal, scale, and cap the tilt (about 35°) so grazing light does not acne
  stonePert -= stoneG * dot(stonePert, stoneG);
  stonePert *= ${BUMP.toFixed(2)} * stoneFade;
  stonePert *= min(1.0, 0.7 / max(length(stonePert), 1e-4));
`;
const FRAG_ROUGH = `
  float roughnessFactor = roughness * mix(1.0, stoneArm.g, stoneFade);
`;
// the perturbation is in world space: take it to view space and add it to Three's view normal, then normalise
const FRAG_NORMAL = `
  normal = normalize(normal + (viewMatrix * vec4(stonePert, 0.0)).xyz);
`;
const FRAG_AO = `
  reflectedLight.indirectDiffuse *= mix(1.0, stoneArm.r, 0.8 * stoneFade);
`;

/**
 * The shared stone material: the plain vertex-colour clone with the scan's colour, normal, roughness and AO
 * applied triplanar in world space. The three maps load once and are referenced by the material (so the
 * scene's disposal and diagnostics see them) and released with it. If they are missing, the plain
 * vertex-colour stone is returned.
 */
export async function stoneMaterial(plain: THREE.MeshStandardMaterial): Promise<THREE.MeshStandardMaterial> {
  const loader = new THREE.TextureLoader();
  const files = ['lichen_rock_diff_1k.jpg', 'lichen_rock_nor_gl_1k.jpg', 'lichen_rock_arm_1k.jpg'];
  const results = await Promise.allSettled(files.map((f) => loader.loadAsync(artUrl('toledo', f))));
  const [diff, nor, arm] = results.map((r) => (r.status === 'fulfilled' ? r.value : null));
  if (!diff || !nor || !arm) {
    for (const t of [diff, nor, arm]) t?.dispose();
    console.warn('toledo: lichen rock maps unavailable, using the plain vertex-colour stone');
    return plain.clone();
  }
  for (const t of [diff, nor, arm]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  diff.colorSpace = THREE.SRGBColorSpace;
  nor.colorSpace = THREE.NoColorSpace;
  arm.colorSpace = THREE.NoColorSpace;

  const m = plain.clone();
  // custom texture properties (no stock map slots, so no stock UV sampling or extra samplers)
  Object.assign(m, { stoneDiff: diff, stoneNor: nor, stoneArm: arm });
  m.roughness = 1;
  m.metalness = 0;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uStoneDiff = { value: diff };
    shader.uniforms.uStoneNor = { value: nor };
    shader.uniforms.uStoneArm = { value: arm };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vStoneWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;\n  vStoneWorldNormal = normalize(mat3(modelMatrix) * normal);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_DECL}`)
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_COLOR}`)
      .replace('#include <roughnessmap_fragment>', FRAG_ROUGH)
      .replace('#include <normal_fragment_maps>', FRAG_NORMAL)
      .replace('#include <aomap_fragment>', FRAG_AO);
  };
  m.customProgramCacheKey = () => 'toledo-lichen-rock-triplanar-v2';
  // atelier's dispose releases materials and geometries, not these textures: this listener releases them with the material
  m.addEventListener('dispose', () => {
    diff.dispose();
    nor.dispose();
    arm.dispose();
  });
  return m;
}

/**
 * One stair tread: two or three dressed blocks of limestone on a dark, recessed mortar bed. Each block is
 * a rounded box (radiused edges), its top dished by feet and its nosing rounded, with a little chipping at
 * the front arris. The seams fall at irregular places; the mortar shows in them, 2 cm below the block tops.
 * Returns the blocks and the bed as separate vertex-coloured geometries, already in place.
 */
export function dressedTread(c: THREE.Vector3, sz: THREE.Vector3, rotY: number, seed: number): THREE.BufferGeometry[] {
  const rand = sequence(seed);
  const hx = sz.x / 2;
  const hz = sz.z / 2;
  const W = sz.x - 0.02;
  const gap = 0.02;
  const count = rand() < 0.5 ? 2 : 3;
  const fr: number[] = [0];
  if (count === 2) fr.push(0.5 + (rand() - 0.5) * 0.3);
  else fr.push(0.33 + (rand() - 0.5) * 0.12, 0.67 + (rand() - 0.5) * 0.12);
  fr.push(1);

  // feet wear the middle of the top and round the front edge; the same surface for blocks and bed
  const wear = (p: THREE.Vector3) => {
    if (p.y <= 0) return;
    const ex = Math.min(1, Math.abs(p.x) / hx);
    const ez = p.z / hz;
    p.y -= 0.035 * (1 - ex * ex) + 0.05 * Math.max(0, ez) ** 2 + 0.03 * ex ** 4;
    if (ez > 0.9) p.z -= 0.04;
  };

  const base = C('#565a52');
  const light = C('#aeab98');
  const cc = new THREE.Color();
  const out: THREE.BufferGeometry[] = [];
  const q = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const x0 = -W / 2 + fr[i] * W + (i > 0 ? gap / 2 : 0);
    const x1 = -W / 2 + fr[i + 1] * W - (i < count - 1 ? gap / 2 : 0);
    const bw = x1 - x0;
    const xc = (x0 + x1) / 2;
    const g = new RoundedBoxGeometry(bw, sz.y, sz.z - 0.02, 2, 0.038);
    const pos = g.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      q.fromBufferAttribute(pos, k);
      q.x += xc;
      q.x += 0.006 * (noise3(q.x * 3 + seed, q.y * 3, q.z * 3) - 0.5);
      q.y += 0.006 * (noise3(q.x * 4 - seed, q.y * 2, q.z * 4) - 0.5);
      q.z += 0.006 * (noise3(q.x * 2.5, q.y * 3 + seed, q.z * 2.5) - 0.5);
      wear(q);
      // a few chips on the front top arris
      if (q.y > 0 && q.z > 0.15 && noise3(q.x * 11 + seed, q.y * 11, q.z * 11) > 0.72) q.y -= 0.01;
      pos.setXYZ(k, q.x, q.y, q.z);
    }
    g.computeVertexNormals();
    // colour in tread space: limestone grain, edge and contact shading, lichen in the grain
    const col = new Float32Array(pos.count * 3);
    for (let k = 0; k < pos.count; k++) {
      q.fromBufferAttribute(pos, k);
      const up = q.y > 0 ? 1 : 0;
      cc.copy(base).lerp(light, Math.max(0, Math.min(1, 0.3 + 0.55 * fbm(q.x * 0.35 + seed, q.y * 0.6, q.z * 0.35) + 0.2 * up)));
      cc.multiplyScalar(1.1 + 0.38 * noise3(q.x * 2.3, q.y * 3.1, q.z * 2.3));
      const ds = bw / 2 - Math.abs(q.x - xc);
      if (ds < 0.04) cc.multiplyScalar(0.8 + (0.2 * Math.max(0, ds)) / 0.04);
      if (q.z > 0.1 && q.y < -0.05) cc.multiplyScalar(0.6);
      if (q.y < -0.15) cc.multiplyScalar(0.8);
      const lich = noise3(q.x * 2.6 + seed, q.y * 2.6, q.z * 2.6);
      if (lich > 0.62) cc.lerp(LICHEN, Math.min(0.7, (lich - 0.62) * 3));
      col.set([cc.r, cc.g, cc.b], k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.rotateY(rotY);
    g.translate(c.x, c.y, c.z);
    out.push(g);
  }

  // the bed of dark mortar: inside the blocks' outline, 2 cm below their tops, so only the seams show it
  const m = new THREE.BoxGeometry(W - 0.02, sz.y - 0.04, sz.z - 0.14, 8, 2, 2);
  const mp = m.getAttribute('position');
  const mc = new Float32Array(mp.count * 3);
  for (let k = 0; k < mp.count; k++) {
    q.fromBufferAttribute(mp, k);
    wear(q);
    mp.setXYZ(k, q.x, q.y, q.z);
    cc.copy(MORTAR).multiplyScalar(0.8 + 0.4 * noise3(q.x * 9, q.y * 9, q.z * 9));
    mc.set([cc.r, cc.g, cc.b], k * 3);
  }
  m.computeVertexNormals();
  m.setAttribute('color', new THREE.BufferAttribute(mc, 3));
  m.rotateY(rotY);
  m.translate(c.x, c.y, c.z);
  out.push(m);
  return out;
}

/** darkens the buried foot and the shaded base of a rock or block so it sits in its ground; no new geometry */
export function contactShade(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const col = g.getAttribute('color');
  const pos = g.getAttribute('position');
  if (!col || !pos) return g;
  g.computeBoundingBox();
  const lo = g.boundingBox ? g.boundingBox.min.y : 0;
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (lo + 0.22 - pos.getY(i)) / 0.22));
    const f = 1 - 0.5 * t;
    col.setXYZ(i, col.getX(i) * f, col.getY(i) * f, col.getZ(i) * f);
  }
  return g;
}

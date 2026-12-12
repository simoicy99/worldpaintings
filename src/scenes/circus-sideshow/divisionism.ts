import * as THREE from 'three';

/**
 * Seurat's divided touch, fixed to the modelled surfaces near the walker.
 *
 * Every fragment finds its cell in a jittered 3D lattice laid through the object (or world) and, inside
 * a round touch at the cell's point, trades its local colour for one pigment of the gaslit palette:
 * the local colour itself shifted, the orange-yellow of the gas, or the violet-blue-green reaction of
 * the night. Each touch is scaled to the local value, so the dots break the colour without breaking the
 * painting's value structure, and every touch belongs to a point of the surface: it does not swim as
 * the walker moves or jumps. Where a touch would fall under about two screen pixels it fades into its
 * mean colour, so distant surfaces stay calm instead of shimmering.
 */

export interface DivisionOptions {
  /** touch spacing in metres (per-part overrides through the `aPart` attribute) */
  cell: number;
  /** how much of each touch replaces the local colour, 0..1 */
  amount?: number;
  /** lattice in object space (moves with the object) or world space */
  space?: 'object' | 'world';
  /** per part id (vertex attribute `aPart`): [cell metres, amount] */
  parts?: Array<[number, number]>;
  /** share of touches drawn from the warm gas light (rest split between local colour and the cool reaction) */
  warm?: number;
}

const GLSL = /* glsl */ `
varying vec3 vDivP;
varying float vDivPart;
uniform float uDivCell;
uniform float uDivAmt;
uniform float uDivWarm;
uniform vec2 uDivParts[12];
uniform int uDivUseParts;
vec3 divHash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float divLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 divTouch(vec3 base) {
  float cell = uDivCell;
  float amt = uDivAmt;
  if (uDivUseParts == 1) {
    int k = int(vDivPart + 0.5);
    for (int i = 0; i < 12; i++) { if (i == k) { cell = uDivParts[i].x; amt = uDivParts[i].y; } }
  }
  if (amt <= 0.0) return base;
  vec3 q = vDivP / cell;
  vec3 ic = floor(q);
  float best = 9.0;
  vec3 bid = ic;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 c = ic + vec3(float(x), float(y), float(z));
    vec3 j = c + 0.15 + 0.7 * divHash3(c);
    float d = length(q - j);
    if (d < best) { best = d; bid = c; }
  }
  vec3 h = divHash3(bid + 17.0);
  float px = cell / max(1e-6, length(fwidth(vDivP)));
  float aa = clamp(0.6 / px, 0.02, 0.5);
  float r = 0.46 + 0.14 * h.y;
  float dot_ = 1.0 - smoothstep(r - aa, r + aa, best);
  float fade = smoothstep(1.6, 3.5, px);
  vec3 pig;
  float pick = h.x;
  if (pick < uDivWarm) {
    // the gas: orange, chrome yellow, vermilion, rose
    float s = fract(h.z * 7.0);
    pig = s < 0.35 ? vec3(0.95, 0.45, 0.13) : s < 0.6 ? vec3(0.92, 0.72, 0.22) : s < 0.82 ? vec3(0.85, 0.25, 0.14) : vec3(0.85, 0.38, 0.45);
  } else if (pick < uDivWarm + 0.3) {
    // the night's reaction: ultramarine, violet, cobalt, emerald
    float s = fract(h.z * 5.0);
    pig = s < 0.35 ? vec3(0.17, 0.2, 0.62) : s < 0.62 ? vec3(0.42, 0.22, 0.6) : s < 0.82 ? vec3(0.2, 0.38, 0.7) : vec3(0.14, 0.5, 0.36);
  } else {
    // the local colour, a step lighter or darker and a touch purer
    float l = divLum(base);
    vec3 sat = mix(vec3(l), base, 1.35);
    pig = max(sat * (0.78 + 0.5 * h.z), 0.0);
  }
  // keep the value: scale the pigment toward the local luminance
  float lb = divLum(base);
  float lp = max(1e-4, divLum(pig));
  // value-matched (a touch lighter or darker), purer in the light than in the dark
  pig = mix(vec3(lp), pig, 0.8 + 0.2 * smoothstep(0.02, 0.25, lb));
  pig = clamp(pig * (lb / lp) * (0.82 + 0.36 * h.y), 0.0, 1.0);
  return mix(base, pig, dot_ * amt * fade);
}
`;

export function divisionist(m: THREE.MeshStandardMaterial, o: DivisionOptions): THREE.MeshStandardMaterial {
  const parts = new Array(12).fill(0).map((_, i) => new THREE.Vector2(...(o.parts?.[i] ?? [o.cell, o.amount ?? 0.55])));
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    shader.uniforms.uDivCell = { value: o.cell };
    shader.uniforms.uDivAmt = { value: o.amount ?? 0.55 };
    shader.uniforms.uDivWarm = { value: o.warm ?? 0.32 };
    shader.uniforms.uDivParts = { value: parts };
    shader.uniforms.uDivUseParts = { value: o.parts ? 1 : 0 };
    const world = o.space === 'world';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vDivP;\nvarying float vDivPart;\n${o.parts ? 'attribute float aPart;' : ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vDivPart = ${o.parts ? 'aPart' : '0.0'};
        ${world ? 'vDivP = (modelMatrix * vec4(transformed, 1.0)).xyz;' : 'vDivP = transformed * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));'}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = divTouch(diffuseColor.rgb);');
  };
  const key = `circus-division-${world(o)}-${o.parts ? 'parts' : 'flat'}`;
  m.customProgramCacheKey = () => key;
  m.needsUpdate = true;
  return m;
}
const world = (o: DivisionOptions) => (o.space === 'world' ? 'w' : 'o');

/** a matte divisionist material for props and joinery (world-space touches) */
export function pigment(color: string, cell = 0.018, amount = 0.6, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return divisionist(new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.88, metalness: 0, ...extra }), { cell, amount, space: 'world' });
}

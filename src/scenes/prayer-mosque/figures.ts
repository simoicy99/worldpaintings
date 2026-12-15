import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { levelAt } from './calib';
import type { Painter3 } from './paint';

type UV = Array<[number, number]>;

/**
 * The worshippers, each a closed relief on its own traced outline (source u, v), standing at
 * the depth of its painted feet. All face the qibla, to the left.
 */

/** the red-robed man on the rug, turban to hem, with the jewelled sword hilt */
export const MAN: UV = [
  [0.6845, 0.6285], [0.69, 0.6225], [0.705, 0.62], [0.7215, 0.6255], [0.725, 0.6315], [0.723, 0.645], [0.718, 0.654],
  [0.716, 0.6645], [0.727, 0.675], [0.7355, 0.699], [0.739, 0.729], [0.741, 0.768], [0.7425, 0.792], [0.734, 0.7935],
  [0.732, 0.81], [0.7355, 0.855], [0.739, 0.876], [0.7355, 0.8925], [0.716, 0.897], [0.695, 0.8955], [0.6635, 0.8925],
  [0.6458, 0.888], [0.642, 0.87], [0.6458, 0.84], [0.649, 0.804], [0.653, 0.78], [0.6387, 0.762], [0.6405, 0.75],
  [0.649, 0.741], [0.653, 0.729], [0.6458, 0.699], [0.635, 0.687], [0.6264, 0.6615], [0.6334, 0.66], [0.6458, 0.684],
  [0.6616, 0.69], [0.6757, 0.675], [0.6792, 0.6645], [0.674, 0.6495], [0.6792, 0.642], [0.6827, 0.6345],
];

/** the boy in the blue turban and white fustanella, hands raised */
export const BOY: UV = [
  [0.8298, 0.632], [0.8485, 0.6384], [0.8466, 0.6544], [0.8485, 0.6832], [0.8503, 0.728], [0.852, 0.78], [0.8522, 0.8272],
  [0.836, 0.832], [0.8354, 0.8688], [0.8316, 0.8816], [0.812, 0.884], [0.7961, 0.8848], [0.7924, 0.8816], [0.806, 0.872],
  [0.809, 0.835], [0.783, 0.825], [0.7886, 0.7984], [0.7961, 0.7664], [0.8017, 0.7248], [0.7811, 0.7152], [0.7755, 0.6832],
  [0.7718, 0.664], [0.784, 0.666], [0.7924, 0.6688], [0.8055, 0.6624], [0.811, 0.651], [0.813, 0.6384],
];

/** the man in the white headcloth and red trousers, bag on his back */
export const MAN2: UV = [
  [0.8605, 0.6396], [0.878, 0.628], [0.9088, 0.6314], [0.9242, 0.6495], [0.9358, 0.6825], [0.9435, 0.709], [0.9397, 0.742],
  [0.9242, 0.755], [0.9223, 0.785], [0.9262, 0.8145], [0.9165, 0.831], [0.9107, 0.864], [0.9107, 0.887], [0.903, 0.9036],
  [0.8779, 0.9086], [0.874, 0.8987], [0.8876, 0.8904], [0.876, 0.8838], [0.8586, 0.8904], [0.8412, 0.8937], [0.8432, 0.8871],
  [0.8644, 0.8772], [0.8567, 0.8376], [0.849, 0.798], [0.8432, 0.7452], [0.842, 0.712], [0.8354, 0.6892], [0.8354, 0.6792],
  [0.848, 0.676], [0.8663, 0.666], [0.8625, 0.6495],
];

/** the centre row on the yellow mat: the man in black with his neighbour, then the receding row */
export const ROW_FRONT: UV = [
  [0.5108, 0.6624], [0.5117, 0.6558], [0.522, 0.651], [0.5307, 0.6485], [0.5402, 0.6436], [0.548, 0.645], [0.556, 0.652],
  [0.558, 0.68], [0.557, 0.72], [0.556, 0.755], [0.5554, 0.7585], [0.5402, 0.7634], [0.5288, 0.7659], [0.5193, 0.7651],
  [0.5203, 0.7585], [0.5183, 0.7341], [0.5165, 0.7015], [0.5117, 0.6738],
];
export const ROW_MID: UV = [
  [0.556, 0.652], [0.5611, 0.646], [0.572, 0.647], [0.58, 0.649], [0.581, 0.69], [0.578, 0.7374], [0.5706, 0.7439],
  [0.563, 0.7504], [0.5554, 0.7585], [0.556, 0.72], [0.558, 0.68],
];
export const ROW_FAR: UV = [
  [0.58, 0.649], [0.601, 0.6518], [0.6029, 0.6624], [0.602, 0.6885], [0.5953, 0.7015], [0.5877, 0.721], [0.5782, 0.7374],
  [0.581, 0.69],
];

/** the near group in the left bay: blue, teal, white and striped robes, a small boy */
export const LEFT_GROUP: UV = [
  [0.0613, 0.6529], [0.068, 0.648], [0.105, 0.645], [0.1418, 0.647], [0.1645, 0.648], [0.182, 0.671], [0.1838, 0.7097],
  [0.18, 0.7546], [0.175, 0.7605], [0.154, 0.768], [0.14, 0.7695], [0.1155, 0.7755], [0.091, 0.78], [0.084, 0.7845],
  [0.0525, 0.783], [0.0508, 0.7546], [0.0525, 0.7097], [0.0455, 0.6918], [0.035, 0.6843], [0.0368, 0.6723], [0.0525, 0.6649],
];

/** the youth from the ablutions, bare to the waist */
export const BATHER: UV = [
  [0.28, 0.647], [0.2923, 0.6514], [0.2975, 0.6649], [0.301, 0.6918], [0.301, 0.7157], [0.2958, 0.7456], [0.2993, 0.768],
  [0.2905, 0.7695], [0.28, 0.774], [0.271, 0.7725], [0.2765, 0.7456], [0.273, 0.7187], [0.268, 0.7037], [0.266, 0.68],
  [0.271, 0.656],
];

export const BEHIND_L: UV = [
  [0.228, 0.665], [0.235, 0.652], [0.245, 0.648], [0.258, 0.65], [0.265, 0.66], [0.267, 0.7], [0.262, 0.73], [0.258, 0.745],
  [0.245, 0.748], [0.232, 0.75], [0.228, 0.72],
];
export const BEHIND_R: UV = [
  [0.302, 0.66], [0.31, 0.65], [0.32, 0.648], [0.335, 0.652], [0.345, 0.66], [0.345, 0.72], [0.335, 0.735], [0.315, 0.737],
  [0.303, 0.73],
];

/** the clothing of a figure's rear, read against its traced outline (x across, y down, 0 to 1) */
interface Garb {
  /** turban or headcloth wrap, two tones */
  head: [string, string];
  /** image height where the wrap meets the neck */
  headEnd: number;
  /** collar line, the top of the body garment */
  collar: number;
  /** centre and total width of the linen collar across the rear (0 to 1) */
  collarAt: number;
  collarWidth: number;
  /** waist, where the sash sits */
  waist: number;
  /** body garment above the waist, and the garment below it */
  upper: string;
  lower: string;
  /** sash and trim */
  trim: string;
  /** linen collar and pleat highlight */
  light: string;
  /** pleats across the lower garment (0 for folds only) */
  pleats: number;
  /** crimson shoulder mantle with a trimmed lower edge, and a sleeve on the raised arm (0 or 1) */
  mantle: number;
  sleeve: number;
  /** depth of the vertical drape, 0 to 1 */
  fold: number;
  /** metres the rear of the head and shoulders stands out from the painted plane */
  bulge: number;
}

/**
 * Rear garments, drawn only on the sheet away from the painter (aPaint 0) and only off his line of
 * sight (atOff), so the painting itself is untouched. Everything here is procedural; the front keeps
 * the painted original.
 */
const GARB_GLSL = /* glsl */ `
uniform vec3 uGbHeadA;
uniform vec3 uGbHeadB;
uniform vec3 uGbUpper;
uniform vec3 uGbLower;
uniform vec3 uGbTrim;
uniform vec3 uGbLight;
uniform vec4 uGbA;
uniform vec4 uGbB;
uniform vec4 uGbC;
varying vec2 vGn;
float gbHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gbNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(gbHash(i), gbHash(i + vec2(1.0, 0.0)), f.x), mix(gbHash(i + vec2(0.0, 1.0)), gbHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 gbGarb(vec2 g) {
  float x = g.x;
  float y = g.y;
  float mott = 0.6 * gbNoise(g * vec2(9.0, 14.0)) + 0.4 * gbNoise(g * vec2(23.0, 31.0));
  float drape = 0.5 + 0.5 * sin(x * 17.0 + 1.6 * sin(y * 6.0 + x * 3.0));
  float wave = 0.006 * sin(x * 22.0 + 1.0);
  float centre = 1.0 - smoothstep(0.2, 0.5, abs(x - 0.5));
  // irregular cloth folds: narrow valleys that taper toward the hem, with a fine woven grain
  float fx = x * (34.0 + 6.0 * sin(y * 3.0)) + 2.2 * sin(y * 4.0 + x * 9.0);
  float valley = pow(0.5 + 0.5 * sin(fx), 3.0) * (1.0 - 0.55 * smoothstep(0.3, 1.0, y));
  float grain = gbHash(floor(g * vec2(170.0, 230.0))) - 0.5;
  float shade = 1.0 - (0.1 + 0.1 * uGbB.z) * valley + 0.05 * grain;
  // body garment with vertical drape
  vec3 c = uGbUpper * (1.0 - uGbB.z * 0.22 * (drape - 0.5)) * shade;
  // shoulder mantle with a gold-trimmed lower edge
  float mantle = uGbB.x * (1.0 - smoothstep(uGbA.y + 0.14, uGbA.y + 0.16, y + wave));
  c = mix(c, uGbUpper * 0.8, mantle * 0.5);
  c = mix(c, uGbTrim, 0.4 * mantle * (1.0 - smoothstep(0.0, 0.008, abs(y - uGbA.y - 0.15 - wave))));
  // sleeve over the raised arm (left of the rear, x below 0.3), with a trimmed cuff at its inner edge
  float sleeve = uGbB.y * (1.0 - smoothstep(0.27, 0.3, x)) * smoothstep(uGbA.y, uGbA.y + 0.04, y) * (1.0 - smoothstep(uGbA.z - 0.08, uGbA.z - 0.05, y));
  c = mix(c, uGbUpper * (0.85 + 0.15 * drape) * shade, sleeve);
  c = mix(c, uGbTrim, sleeve * (1.0 - smoothstep(0.0, 0.01, abs(x - 0.28 - wave))));
  // neck shaded under the wrap, nape and hair edge darker still
  float neck = smoothstep(uGbA.x, uGbA.x + 0.02, y) * (1.0 - smoothstep(uGbA.y, uGbA.y + 0.02, y));
  c = mix(c, uGbUpper * 0.45, neck * centre);
  float nape = smoothstep(uGbA.x, uGbA.x + 0.006, y) * (1.0 - smoothstep(uGbA.x + 0.026, uGbA.x + 0.036, y));
  c *= 1.0 - 0.4 * nape * centre;
  // folded linen collar, held to its own width across the rear with a soft roll at the ends and a thin accent seam
  float hw = 0.5 * uGbC.y;
  float collarW = 1.0 - smoothstep(0.7 * hw, hw, abs(x - uGbC.x));
  float collar = collarW * smoothstep(uGbA.y - 0.012, uGbA.y, y) * (1.0 - smoothstep(uGbA.y + 0.03, uGbA.y + 0.045, y + 0.004 * sin(x * 30.0)));
  c = mix(c, uGbLight * (0.9 + 0.1 * drape), collar);
  float seam = collarW * (1.0 - smoothstep(0.0, 0.006, abs(y - uGbA.y - 0.03)));
  c = mix(c, uGbTrim, 0.5 * seam);
  // garment below the waist: pleats or folds
  float low = smoothstep(uGbA.z - 0.02, uGbA.z + 0.02, y);
  vec3 lower = uGbLower * (1.0 - 0.25 * uGbB.z * (drape - 0.5)) * shade;
  if (uGbA.w > 0.5) {
    float tri = abs(fract(x * uGbA.w) - 0.5) * 2.0;
    lower = mix(uGbLower * 0.72, uGbLight, smoothstep(0.35, 1.0, tri));
  }
  c = mix(c, lower, low);
  // woven sash, tapering and with a fine diagonal weave
  float sashW = 0.03 + 0.012 * gbNoise(vec2(x * 5.0, 2.0));
  float sash = 1.0 - smoothstep(sashW * 0.6, sashW, abs(y - uGbA.z - 0.01 * sin(x * 4.0)));
  float weave = 0.5 + 0.5 * sin((x + y * 1.3) * 150.0);
  c = mix(c, uGbTrim * (0.8 + 0.3 * weave), sash * 0.92);
  // wrap of the head: narrow ivory bands angled across the cloth, each lit on its upper edge and shaded where it folds
  float ph = fract(y * 16.0 + x * 2.4 + 0.25 * sin(x * 6.0 + 1.0));
  float lit = smoothstep(0.0, 0.3, ph);
  float fold = 1.0 - smoothstep(0.0, 0.12, ph);
  vec3 head = mix(uGbHeadB, uGbHeadA, lit) * (1.0 - 0.22 * fold);
  c = mix(c, head, 1.0 - smoothstep(uGbA.x - 0.012, uGbA.x + 0.012, y));
  // hem shadow and painted mottling
  c *= 1.0 - 0.22 * smoothstep(0.9, 1.0, y);
  return c * (0.9 + 0.2 * mott);
}`;

/** smooth step from a to b */
function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Models and paints the rear of a relief. Each rear vertex keeps its own painter ray (so the outline
 * and the view from the painting do not move), and is pushed out along it for the head and shoulders.
 * Its image position gives the garment coordinates, shaded in the fragment shader by chaining the
 * relief's own material.
 */
function rearGarb(a: AtelierContext, g: THREE.Group, outline: UV, garb: Garb): void {
  const mesh = g.children.find((c) => c.name.endsWith(':volume')) as THREE.Mesh | undefined;
  if (!mesh) return;
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const side = geo.getAttribute('aPaint') as THREE.BufferAttribute;
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const [u, v] of outline) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const gn = new Float32Array(pos.count * 2);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const pr = a.project(p);
    const nx = pr ? (pr.u - u0) / (u1 - u0) : 0.5;
    const ny = pr ? (pr.v - v0) / (v1 - v0) : 0.5;
    gn[2 * i] = nx;
    gn[2 * i + 1] = ny;
    if (side.getX(i) < 0.5 && pr && garb.bulge > 0) {
      const out = garb.bulge * (1 - smooth(0, garb.collar + 0.12, ny)) * (0.55 + 0.45 * Math.max(0, 1 - Math.abs(nx - 0.5) * 2));
      const L = p.distanceTo(a.eye);
      p.sub(a.eye).multiplyScalar((L + out) / L).add(a.eye);
      pos.setXYZ(i, p.x, p.y, p.z);
    }
  }
  pos.needsUpdate = true;
  geo.setAttribute('aGn', new THREE.BufferAttribute(gn, 2));
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mat = mesh.material as THREE.MeshStandardMaterial;
  const prev = mat.onBeforeCompile;
  const uniforms: Record<string, THREE.IUniform> = {
    uGbHeadA: { value: new THREE.Color(garb.head[0]) },
    uGbHeadB: { value: new THREE.Color(garb.head[1]) },
    uGbUpper: { value: new THREE.Color(garb.upper) },
    uGbLower: { value: new THREE.Color(garb.lower) },
    uGbTrim: { value: new THREE.Color(garb.trim) },
    uGbLight: { value: new THREE.Color(garb.light) },
    uGbA: { value: new THREE.Vector4(garb.headEnd, garb.collar, garb.waist, garb.pleats) },
    uGbB: { value: new THREE.Vector4(garb.mantle, garb.sleeve, garb.fold, 0) },
    uGbC: { value: new THREE.Vector4(garb.collarAt, garb.collarWidth, 0, 0) },
  };
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aGn;\nvarying vec2 vGn;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGn = aGn;');
    shader.fragmentShader = shader.fragmentShader
      .replace('varying float vAtPaint;', `varying float vAtPaint;\n${GARB_GLSL}`)
      .replace(
        'diffuseColor.rgb = mix(atSide, atPaint, atFront);',
        'atSide = mix(atSide, gbGarb(vGn) * atGrain(), (1.0 - clamp(vAtPaint, 0.0, 1.0)) * atOff);\n        diffuseColor.rgb = mix(atSide, atPaint, atFront);',
      );
  };
  mat.customProgramCacheKey = () => 'prayer-mosque-garb';
}

interface Fig {
  name: string;
  outline: UV;
  feet: [number, number];
  thickness: number;
  color: string;
  shape?: 'rounded' | 'cloth';
  garb?: Garb;
}

const FIGS: Fig[] = [
  {
    name: 'figure: red-robed man', outline: MAN, feet: [0.69, 0.896], thickness: 0.5, color: '#8c2a1e',
    garb: {
      head: ['#f1e8cf', '#c9b88f'], headEnd: 0.14, collar: 0.18, collarAt: 0.66, collarWidth: 0.14, waist: 0.52,
      upper: '#7c2318', lower: '#8b2b1f', trim: '#c79b41', light: '#e4d3a0',
      pleats: 0, mantle: 1, sleeve: 1, fold: 0.8, bulge: 0.05,
    },
  },
  {
    name: 'figure: boy in fustanella', outline: BOY, feet: [0.812, 0.884], thickness: 0.4, color: '#c9c1ad',
    garb: {
      head: ['#2f62a3', '#1c3d72'], headEnd: 0.19, collar: 0.35, collarAt: 0.5, collarWidth: 0.35, waist: 0.59,
      upper: '#2c7b73', lower: '#e4dccb', trim: '#b4472d', light: '#f5f0e2',
      pleats: 9, mantle: 0, sleeve: 0, fold: 0.5, bulge: 0.035,
    },
  },
  {
    name: 'figure: man in red trousers', outline: MAN2, feet: [0.885, 0.905], thickness: 0.5, color: '#a5402a',
    garb: {
      head: ['#ede7d6', '#cfc5ad'], headEnd: 0.16, collar: 0.27, collarAt: 0.5, collarWidth: 0.35, waist: 0.49,
      upper: '#3b3126', lower: '#a2301f', trim: '#6b2b1d', light: '#efe8d8',
      pleats: 0, mantle: 0, sleeve: 0, fold: 0.5, bulge: 0.03,
    },
  },
  { name: 'figure: centre row front', outline: ROW_FRONT, feet: [0.53, 0.766], thickness: 0.7, color: '#2f2b22' },
  { name: 'figure: centre row middle', outline: ROW_MID, feet: [0.566, 0.752], thickness: 1.5, color: '#6c7a34' },
  { name: 'figure: centre row far', outline: ROW_FAR, feet: [0.59, 0.72], thickness: 3.2, color: '#5a5240' },
  { name: 'figure: left group', outline: LEFT_GROUP, feet: [0.09, 0.782], thickness: 1.0, color: '#4f6d7a' },
  { name: 'figure: bather', outline: BATHER, feet: [0.285, 0.773], thickness: 0.32, color: '#b98c66', shape: 'rounded' },
  { name: 'figure: behind the column', outline: BEHIND_L, feet: [0.245, 0.748], thickness: 0.8, color: '#5f7a6a' },
  { name: 'figure: right of the bather', outline: BEHIND_R, feet: [0.322, 0.736], thickness: 0.8, color: '#3f3a32' },
];

export interface Figures {
  man: THREE.Group;
  manDepth: number;
  all: THREE.Group[];
}

export function buildFigures(a: AtelierContext, pt: Painter3): Figures {
  const all: THREE.Group[] = [];
  let man: THREE.Group | null = null;
  let manDepth = 6.4;
  for (const f of FIGS) {
    const depth = -levelAt(f.feet[0], f.feet[1], 0).z;
    const g = a.relief({ name: f.name, outline: f.outline, depth, thickness: f.thickness, color: f.color, shape: f.shape ?? 'cloth' });
    if (f.garb) rearGarb(a, g, f.outline, f.garb);
    pt.occluder(g);
    all.push(g);
    if (f.outline === MAN) {
      man = g;
      manDepth = depth;
    }
  }
  return { man: man!, manDepth, all };
}

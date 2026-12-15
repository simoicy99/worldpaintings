import * as THREE from 'three';
import type { Painter } from './painter';

/**
 * Shared GLSL and materials. Three families, each a single shader program:
 *  - env: unlit painter-projected surfaces (terrain, far wall, dome, room shell)
 *  - kit: MeshStandardMaterial plus world-space brush grain (boxes, limbs, trees, paths)
 *  - relief: kit plus the painter's original on the front of closed relief volumes
 * Every sampled colour texture is sRGB; uniform colours are linear working space.
 */

export const NOISE_GLSL = /* glsl */ `
float atHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float atNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(atHash(i), atHash(i + vec3(1, 0, 0)), f.x), mix(atHash(i + vec3(0, 1, 0)), atHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(atHash(i + vec3(0, 0, 1)), atHash(i + vec3(1, 0, 1)), f.x), mix(atHash(i + vec3(0, 1, 1)), atHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float atFbm(vec3 p) {
  return 0.55 * atNoise(p) + 0.3 * atNoise(p * 2.03 + 7.1) + 0.15 * atNoise(p * 4.11 + 3.7);
}
`;

const PAINTER_GLSL = /* glsl */ `
uniform vec3 uEye;
uniform vec2 uPitch; // cos, sin
uniform vec2 uTan;   // tanH, tanV
vec3 atCam(vec3 w) {
  vec3 d = w - uEye;
  return vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
}
// top-left image coordinates of painter-camera point c (c.z > 0)
vec2 atUV(vec3 c) {
  return vec2(0.5 + c.x / (c.z * uTan.x) * 0.5, 0.5 - c.y / (c.z * uTan.y) * 0.5);
}
vec2 atTex(vec2 uvTop) { return vec2(uvTop.x, 1.0 - uvTop.y); }
`;

export interface PainterUniforms {
  uEye: THREE.IUniform<THREE.Vector3>;
  uPitch: THREE.IUniform<THREE.Vector2>;
  uTan: THREE.IUniform<THREE.Vector2>;
}

export function painterUniforms(p: Painter): PainterUniforms {
  return {
    uEye: { value: p.eye.clone() },
    uPitch: { value: new THREE.Vector2(p.cosP, p.sinP) },
    uTan: { value: new THREE.Vector2(p.tanH, p.tanV) },
  };
}

/** Small tiling grain texture (linear data): soft brush streaks for world-space shading. */
export function makeGrain(size = 128): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  let s = 0x9e3779b9;
  const rnd = () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
  const base = new Float32Array(size * size);
  for (let i = 0; i < base.length; i++) base[i] = rnd();
  // directional smear (brush strokes) along x, then a light vertical blur; wraps
  const tmp = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let a = 0;
      for (let k = -4; k <= 4; k++) a += base[y * size + ((x + k + size) % size)];
      tmp[y * size + x] = a / 9;
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a =
        tmp[((y - 1 + size) % size) * size + x] * 0.25 +
        tmp[y * size + x] * 0.5 +
        tmp[((y + 1) % size) * size + x] * 0.25;
      const v = Math.max(0, Math.min(255, Math.round(128 + (a - 0.5) * 3.2 * 255)));
      const i = (y * size + x) * 4;
      data[i] = v;
      data[i + 1] = Math.round(rnd() * 255);
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

const GRAIN_GLSL = /* glsl */ `
uniform sampler2D uGrain;
uniform float uGrainAmp;
uniform float uGrainScale;
varying vec3 vAtW;
varying vec3 vAtN;
float atGrain() {
  vec3 n = abs(normalize(vAtN));
  n = n / (n.x + n.y + n.z);
  vec3 p = vAtW * uGrainScale;
  float g = texture2D(uGrain, p.zy).r * n.x + texture2D(uGrain, p.xz).r * n.y + texture2D(uGrain, p.xy).r * n.z;
  float b = texture2D(uGrain, p.xz * 0.13 + p.y * 0.07).g;
  return 1.0 + (g - 0.5) * uGrainAmp + (b - 0.5) * uGrainAmp * 0.5;
}
`;

/** Shared state handed to all patched materials (single objects, so programs and uniforms are shared). */
export interface ShaderShared {
  grain: THREE.IUniform<THREE.Texture>;
  painter: PainterUniforms;
  original: THREE.IUniform<THREE.Texture | null>;
  idMap: THREE.IUniform<THREE.Texture | null>;
  /** the cleaned plate (the background with every object erased), once built */
  plate: THREE.IUniform<THREE.Texture | null>;
}

function patchVertexWorld(shader: THREE.WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vAtW;\nvarying vec3 vAtN;')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec4 atw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atw = instanceMatrix * atw;
        #endif
        vAtW = (modelMatrix * atw).xyz;
        vAtN = mat3(modelMatrix) * objectNormal;
      }`,
    );
}

/** MeshStandardMaterial with world-space brush grain; all instances share one program. */
export function kitMaterial(
  shared: ShaderShared,
  params: THREE.MeshStandardMaterialParameters,
  grain = 0.32,
  /** grain frequency per metre (1.7 reads as brushwork on boxes and bark; higher for needles) */
  grainScale = 1.7,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...params });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = shared.grain;
    shader.uniforms.uGrainAmp = { value: grain };
    shader.uniforms.uGrainScale = { value: grainScale };
    patchVertexWorld(shader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GRAIN_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= atGrain();');
  };
  m.customProgramCacheKey = () => 'atelier-kit';
  return m;
}

/**
 * Relief material: the closed volume is lit with `color`; vertices flagged
 * `aPaint` = 1 (the face toward the painter) carry the original, sampled
 * through the painter's camera. Where a nearer relief overlaps this one in the
 * image (id map rank lower than ours) the front falls back to the lit side
 * paint, so no second copy of a nearer object travels on a farther one.
 *
 * Sides and back carry the object's own paint (`own`, its mean painted colour),
 * never the projected original, so the front cannot leak round to the back. Seen
 * from the painter's eye the front is exactly the original; seen from elsewhere,
 * front paint gives way to the object's own paint where the face grazes the
 * painter's rays (it would be stretched) and where the outline only took in
 * background (sky between twigs, ground between legs: the cleaned plate there
 * matches the original).
 */
/** colour nodes of a cloth relief along its height (linear RGB, three floats per node) */
export const CLOTH_NODES = 16;

/** a cloth relief's sides and back: its height-banded colour nodes, and 1 once the source has been read */
export interface ClothPaint {
  bins: THREE.IUniform<Float32Array>;
  on: THREE.IUniform<number>;
}

const CLOTH_DECL = /* glsl */ `
uniform vec3 uBins[${CLOTH_NODES}];
uniform float uCloth;
varying float vBand;`;

// the garment's colour along its height, with restrained world-space variation and fold strokes (noise
// stretched down the drape, never a regular stripe). It only replaces the side paint off the painter's
// line of sight (atOff), so the opening keeps the plain side paint exactly.
const CLOTH_SIDE = /* glsl */ `
        float atBt = clamp(vBand, 0.0, 1.0) * ${CLOTH_NODES - 1}.0;
        int atBi = int(min(floor(atBt), ${CLOTH_NODES - 2}.0));
        vec3 atCl = mix(uBins[atBi], uBins[atBi + 1], atBt - float(atBi));
        float atVar = atFbm(vAtW * vec3(2.2, 0.9, 2.2) + 3.0) - 0.5;
        float atFold = smoothstep(0.6, 0.82, atNoise(vAtW * vec3(7.0, 2.2, 7.0) + 5.0));
        atCl *= 1.0 + 0.12 * atVar - 0.08 * atFold;
        atSide = mix(atSide, atCl * atGrain(), uCloth * atOff * 0.9);`;

export function reliefMaterial(
  shared: ShaderShared,
  color: THREE.Color,
  rankU: THREE.IUniform<number>,
  ownU: THREE.IUniform<THREE.Color> = { value: color.clone() },
  cloth?: ClothPaint,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = shared.grain;
    shader.uniforms.uGrainAmp = { value: 0.36 };
    shader.uniforms.uGrainScale = { value: 1.7 };
    shader.uniforms.uOrig = shared.original;
    shader.uniforms.uIdMap = shared.idMap;
    shader.uniforms.uBg = shared.plate;
    shader.uniforms.uRank = rankU;
    shader.uniforms.uOwn = ownU;
    if (cloth) {
      shader.uniforms.uBins = cloth.bins;
      shader.uniforms.uCloth = cloth.on;
    }
    Object.assign(shader.uniforms, shared.painter);
    patchVertexWorld(shader);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute float aPaint;\nvarying float vAtPaint;${cloth ? '\nattribute float aBand;\nvarying float vBand;' : ''}`,
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvAtPaint = aPaint;${cloth ? ' vBand = aBand;' : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${GRAIN_GLSL}
        ${PAINTER_GLSL}
        ${cloth ? NOISE_GLSL + CLOTH_DECL : ''}
        uniform sampler2D uOrig;
        uniform sampler2D uIdMap;
        uniform sampler2D uBg;
        uniform float uRank;
        uniform vec3 uOwn;
        varying float vAtPaint;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 atC = atCam(vAtW);
        vec2 atT = atTex(clamp(atUV(vec3(atC.xy, max(atC.z, 1e-3))), 0.0, 1.0));
        float atId = texture2D(uIdMap, atT).r * 255.0;
        float atHidden = (atId > 0.5 && atId < uRank - 0.5) ? 1.0 : 0.0;
        vec3 atPaint = texture2D(uOrig, atT).rgb;
        vec3 atToEye = normalize(uEye - vAtW);
        // geometric face normal, oriented by the shading normal
        vec3 atFn = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
        atFn *= dot(atFn, vAtN) < 0.0 ? -1.0 : 1.0;
        float atFace = smoothstep(0.03, 0.16, dot(atFn, atToEye));
        float atObj = smoothstep(0.035, 0.09, length(sqrt(textureLod(uOrig, atT, 1.0).rgb) - sqrt(textureLod(uBg, atT, 1.0).rgb)));
        // 0 at the painter's eye (the opening keeps the original exactly), 1 once well off his line of sight
        float atOff = smoothstep(0.003, 0.04, 1.0 - dot(normalize(cameraPosition - vAtW), atToEye));
        vec2 atUv = atUV(vec3(atC.xy, max(atC.z, 1e-3)));
        float atIn = smoothstep(0.0, 0.012, min(min(atUv.x, 1.0 - atUv.x), min(atUv.y, 1.0 - atUv.y)));
        float atFront = clamp(vAtPaint, 0.0, 1.0) * (1.0 - atHidden) * step(1e-3, atC.z) * atIn * mix(1.0, atFace * atObj, atOff);
        vec3 atSide = mix(diffuseColor.rgb, uOwn, 0.6) * atGrain();${cloth ? CLOTH_SIDE : ''}
        diffuseColor.rgb = mix(atSide, atPaint, atFront);`,
      )
      .replace(
        '#include <opaque_fragment>',
        // the painter's paint already holds the painter's light: keep most of it as painted
        `float atLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(atPaint, vec3(0.333))), 0.35, 1.3);
        outgoingLight = mix(outgoingLight, atPaint * mix(1.0, atLit, 0.25), atFront * 0.9);
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => (cloth ? 'atelier-relief-cloth' : 'atelier-relief');
  m.fog = false;
  return m;
}

export interface EnvUniforms extends PainterUniforms {
  [name: string]: THREE.IUniform;
}

/**
 * The painted environment. `role` 0 is ground (ray-projected floor/terrain),
 * 1 is the far field (distant wall, dome, room walls and ceiling). Inside the
 * frame both show the cleaned plate exactly as the painter saw it; outside the
 * far field draws each directional study at its own heading (distance band
 * only, outdoors), the ground continues in world-space paint that hands over
 * to that band toward the rim, and a sky/ceiling gradient closes the dome.
 */
export function envMaterial(uniforms: Record<string, THREE.IUniform>, role: 0 | 1, landscape?: string): THREE.ShaderMaterial {
  // opt-in: a scene's `vec3 landscape(vec3 c, vec3 d)` is compiled in before main(), which then calls it
  // in place of the default ground / far field; without one the shader is the shared one unchanged
  const defines: Record<string, number> = { ATELIER_ROLE: role };
  if (landscape) defines.ATELIER_LANDSCAPE = 1;
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms },
    vertexShader: ENV_VERT,
    fragmentShader: landscape ? ENV_FRAG.replace(ENV_HOOK, () => landscape as string) : ENV_FRAG,
    side: THREE.DoubleSide,
    fog: false,
    lights: false,
    defines,
  });
}

const ENV_HOOK = '// @landscape-hook';

/**
 * Image row (top-left v) of the horizon shared by a world's directional studies, where their
 * ground meets the distance. The three studies of one place share it, so their row-mean colour
 * edges are pooled: the strongest edge is usually sky against land; a strong edge a little below
 * it is the foot of a tree line or dune bank, which is the horizon the terrain must meet.
 */
export function studyHorizon(images: ReadonlyArray<HTMLImageElement | null>, fallback: number): number {
  const present = images.filter((i): i is HTMLImageElement => !!i);
  if (!present.length || typeof document === 'undefined') return fallback;
  const w = 64;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return fallback;
  const k = 5;
  const edge = new Float32Array(h);
  for (const img of present) {
    g.clearRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    const rows = new Float32Array(h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        rows[y * 3] += d[i] / 255 / w;
        rows[y * 3 + 1] += d[i + 1] / 255 / w;
        rows[y * 3 + 2] += d[i + 2] / 255 / w;
      }
    }
    for (let y = k; y < h - k; y++) {
      let s = 0;
      for (let ch = 0; ch < 3; ch++) {
        let a = 0;
        let b = 0;
        for (let j = 1; j <= k; j++) a += rows[(y - j) * 3 + ch];
        for (let j = 0; j < k; j++) b += rows[(y + j) * 3 + ch];
        s += ((a - b) / k) ** 2;
      }
      edge[y] += Math.sqrt(s);
    }
  }
  const lo = Math.round(0.25 * h);
  const hi = Math.round(0.8 * h);
  let top = lo;
  for (let y = lo; y < hi; y++) if (edge[y] > edge[top]) top = y;
  const m = edge[top];
  if (!(m > 0)) return fallback;
  let best = top;
  for (let y = top + 1; y <= Math.min(hi - 1, top + Math.round(0.12 * h)); y++) {
    if (edge[y] >= 0.6 * m && edge[y] >= edge[y - 1] && edge[y] >= edge[y + 1]) best = y;
  }
  return Math.min(0.8, Math.max(0.2, best / h));
}

const ENV_VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const ENV_FRAG = /* glsl */ `
${NOISE_GLSL}
${PAINTER_GLSL}
varying vec3 vW;
uniform sampler2D uPlate;
uniform sampler2D uIdMap;     // relief ranks over the original (top-left rows flipped like atTex)
uniform sampler2D uSideL;
uniform sampler2D uSideR;
uniform sampler2D uSideB;
uniform vec3 uHasSide;      // left, right, back
uniform float uHalfH;       // front horizontal half angle
uniform float uPitchRad;
uniform float uSideHz;      // row (top-left v) of the directional studies' own horizon
uniform float uHorizon;     // painted horizon row (top-left v)
uniform float uHorizonElev; // its elevation at the centre column (radians)
uniform vec3 uSkyZ;
uniform vec3 uSkyH;
uniform vec3 uSkyL;
uniform vec3 uFloorA;
uniform vec3 uFloorS;
uniform vec3 uGroundF;      // mean ground colour of the original
uniform vec3 uGroundL;
uniform vec3 uGroundR;
uniform vec3 uGroundB;
uniform float uKind;        // 0 outdoor, 1 canopy, 2 interior
uniform vec4 uSwatch;       // cleaned foreground region used as ground grain (u0, v0, u1, v1, top-left)
uniform vec2 uSwatchPeriod; // metres per swatch tile in x and z
uniform vec3 uSwatchMean;   // its mean colour (linear)
uniform float uSwatchAmp;   // grain contrast gain (lower for strongly patterned windows)
uniform float uRimR;        // radius where terrain meets the far wall
uniform sampler2D uSur;     // registered surround: the cleaned plate inside uSurRect, generated landscape around
uniform float uSurOn;
uniform vec4 uSurRect;      // the museum canvas inside the surround (left, top, right, bottom; top-left uv)
// "continuity" (AtelierSpec.continuity, off unless a world asks for it): one sky for every direction
// off the canvas, a sloped hand-over between the front range and the side studies, and no second
// copy of the painting's own pale range in a study
uniform float uEnvOn;
uniform vec3 uEnvCloud;     // sunlit cloud
uniform vec3 uEnvShade;     // cloud in shade
uniform vec2 uEnvClear;     // left, right study: width (from the edge next to the front view) cleared of a repeated range

float tri(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }

vec3 skyBase(float elev) {
  if (elev >= 0.0) return mix(uSkyH, uSkyZ, pow(clamp(elev / 1.45, 0.0, 1.0), 0.6));
  return mix(uSkyH, uSkyL, pow(clamp(-elev / 0.5, 0.0, 1.0), 0.7));
}

vec3 skyGrad(vec3 d, float elev) {
  vec3 c = skyBase(elev);
  if (uKind < 0.5) {
    // drifting cloud masses: broad, soft, strongest above the horizon band
    float n = atFbm(vec3(d.x * 2.6, d.y * 4.5, d.z * 2.6) + 11.0);
    float m = smoothstep(0.42, 0.78, n) * smoothstep(-0.02, 0.18, elev);
    c = mix(c, mix(uSkyH, vec3(1.0), 0.35) * 1.02, m * 0.45);
    c *= 0.95 + 0.06 * atNoise(d * 9.0) + 0.06 * atNoise(d * 31.0 + 2.0);
  } else if (uKind < 1.5) {
    // canopy: clumped leaf masses with sky holes overhead
    float n = atFbm(d * 7.0 + 3.0);
    float leaf = smoothstep(0.35, 0.6, n) * smoothstep(0.05, 0.4, elev);
    c = mix(c, uSkyZ * (0.55 + 0.5 * atNoise(d * 23.0)), leaf);
    c = mix(c, uSkyH * 1.15, (1.0 - leaf) * smoothstep(0.62, 0.8, n) * 0.6);
  } else {
    // interior: plaster mottling in world space
    c *= 0.93 + 0.14 * atFbm(vW * 1.3);
  }
  return c;
}

// Continuity sky: a function of direction only, so it has no edge, corner or pole anywhere. The
// scene's gradient under a deck of soft cloud laid on a plane overhead (banks flatten toward the
// horizon, as painted, and pass through the zenith without converging).
vec3 envSky(vec3 d, float elev) {
  vec3 c = skyBase(elev);
  if (elev > 0.0) c = mix(uSkyH, uSkyZ, pow(clamp(elev / 1.2, 0.0, 1.0), 0.55));
  vec2 p = d.xz / (max(d.y, 0.0) + 0.3) * 3.9;
  vec2 warp = vec2(atFbm(vec3(p * 0.5, 2.7)), atFbm(vec3(p * 0.5, 8.3))) - 0.5;
  vec3 q = vec3(p + warp * 1.5, 6.1);
  float n = atFbm(q);
  float fine = atFbm(q * 3.1 + 1.9) + 0.5 * atNoise(q * 9.7 + 4.4) - 0.75;
  float thin = mix(1.0, 0.8, smoothstep(0.5, 1.35, elev));
  float m = smoothstep(0.53, 0.63, n + 0.14 * fine) * smoothstep(0.015, 0.14, elev) * thin;
  float lit = smoothstep(0.5, 0.72, n + 0.3 * fine);
  c = mix(c, mix(uEnvShade, uEnvCloud, lit), m * 0.82);
  return c * (0.965 + 0.04 * atNoise(d * 13.0) + 0.03 * atNoise(d * 41.0 + 2.0));
}

// plate content is sampled a little inside its edges: many originals carry a sliver of frame
const float INSET = 0.025;
// the directional studies are read as a slightly wider field than the original (painted, not metric)
const float STUDY_K = 1.1;
// how far below a view's own horizon its paint is used (fraction of image height); nearer
// ground belongs to the terrain's world-space paint and the authored objects standing on it
const float CROP_LOW = 0.07;

// set once in main(), where derivatives are defined: angular size of this fragment (radians)
// and the screen derivatives of its world x/z
float gPix;
vec2 gWx;
vec2 gWy;

// ---------------------------------------------------------------------------------------------
// Painted sky (src/atelier/sky.ts, baked by tools/sky/bake_skies.py from the painting's own open
// sky): one surface by direction from the painter's eye, so it is fixed in the world, has no seam,
// sector or corner and a regular zenith. Three layers:
//  - colour: the world's measured horizon, upper-sky and zenith colours by elevation, with authored
//    glows (a sunrise, gas light), calibrated toward the canvas's own sky along its top and side
//    edges so the two meet in colour, relaxing with angular distance from the canvas;
//  - weather: a tile quilted from the painting's (and its studies') genuine sky, laid on a cloud
//    deck so its masses foreshorten into flat banks toward the horizon and pass through the zenith
//    unchanged, at the canvas's own mark scale where the deck meets the canvas;
//  - pigment (divisionist worlds): juxtaposed dots of the sky's measured palette at the measured
//    dot size, constant in angle, drawn on cells of direction space (no pole, no seam).
// Each view (the plate or surround and the three studies) keeps only its land: where the bake keyed
// it as open sky, this one sky stands instead, so no view's own sky, hue or outline shows.
uniform float uSkyOn;
uniform float uStormEdge;  // AtelierSpec.stormEdge: the storm's top dissolves gradually into the painted sky
uniform float uCanopyEdge;  // AtelierSpec.canopyEdge: tall crowns break through the top edge of the views
uniform sampler2D uSkyTile;
uniform sampler2D uSkyKey;     // 2 x 3 cells: [canvas, left], [right, back], [surround, -]
uniform sampler2D uSkyEdge;    // 32 x 3: the canvas's own sky along its top, left and right edges (a: confidence)
uniform vec3 uSkyHz;
uniform vec3 uSkyUp;
uniform vec3 uSkyZen;
uniform vec3 uSkyTileMean;
uniform vec4 uSkyDeck;         // deck height, tile scale, cloud amount, horizon haze
uniform vec2 uSkyRot;
uniform float uSkySigma;       // angular reach of the canvas calibration (radians)
uniform vec4 uSkyDot;          // cell (radians), amount, dot radius (cells), warm share inside a glow
uniform vec4 uSkyPal[6];       // pigment offsets (sRGB units) and cumulative weight
uniform vec3 uSkyWarm;
uniform vec3 uGlowF[4];
uniform vec3 uGlowE[4];
uniform vec4 uGlowW[4];        // half width (az), half height (elev), amount
uniform vec3 uGlowC[4];

// screen derivatives of the eye direction, set once in main()
vec3 gDx;
vec3 gDy;

vec3 skyField(vec3 d, float elev, out float glow) {
  float e = max(elev, 0.0);
  vec3 c = e < 0.5 ? mix(uSkyHz, uSkyUp, pow(e / 0.5, 0.85)) : mix(uSkyUp, uSkyZen, smoothstep(0.0, 1.0, (e - 0.5) / 1.0708));
  glow = 0.0;
  for (int i = 0; i < 4; i++) {
    vec4 w = uGlowW[i];
    if (w.z <= 0.0) continue;
    vec3 f = uGlowF[i];
    vec3 ea = uGlowE[i];
    float ax = atan(dot(d, ea), dot(d, f)) / w.x;
    float ay = (asin(clamp(dot(d, cross(ea, f)), -1.0, 1.0))) / w.y;
    float g = exp(-ax * ax - ay * ay) * w.z;
    c = mix(c, uGlowC[i], g);
    glow = max(glow, g);
  }
  return c;
}

// the painter's ray through image point uv (top-left), in world directions
vec3 skyCanvasDir(vec2 uv) {
  vec3 c = vec3((2.0 * uv.x - 1.0) * uTan.x, (1.0 - 2.0 * uv.y) * uTan.y, 1.0);
  return normalize(vec3(c.x, c.y * uPitch.x + c.z * uPitch.y, c.y * uPitch.y - c.z * uPitch.x));
}

// colour ratio that brings the sky to the canvas's own sky where it meets the canvas
vec3 skyCalib(vec3 d) {
  vec3 c = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
  if (c.z < 0.06) return vec3(1.0);
  vec2 uv = atUV(c);
  float ox = max(max(-uv.x, uv.x - 1.0), 0.0);
  float oy = max(-uv.y, 0.0);
  float dist = length(vec2(ox * 2.0 * uTan.x, oy * 2.0 * uTan.y));
  if (dist > 3.0 * uSkySigma) return vec3(1.0);
  vec2 uc = clamp(uv, 0.0, 1.0);
  float st = uv.y;
  float ss = min(uv.x, 1.0 - uv.x);
  float wt = smoothstep(-0.04, 0.04, ss - st);
  float side = uv.x < 0.5 ? 1.5 : 2.5;
  vec4 top = texture(uSkyEdge, vec2(uc.x, 0.5 / 3.0));
  vec4 sd = texture(uSkyEdge, vec2(uc.y, side / 3.0));
  vec4 e = mix(sd, top, wt);
  float w = e.a * exp(-(dist * dist) / (uSkySigma * uSkySigma));
  if (w <= 0.002) return vec3(1.0);
  vec2 ue = mix(vec2(uv.x < 0.5 ? 0.08 : 0.92, uc.y), vec2(uc.x, 0.09), wt);
  vec3 de = skyCanvasDir(ue);
  float g;
  vec3 fe = skyField(de, asin(clamp(de.y, -1.0, 1.0)), g);
  return mix(vec3(1.0), clamp(e.rgb / max(fe, vec3(1e-4)), vec3(0.3), vec3(3.0)), w);
}

// the quilted sky tile on a cloud deck overhead, as a colour ratio about its mean
vec3 skyCloud(vec3 d, float elev) {
  float y = max(d.y, 0.0) + uSkyDeck.x;
  vec2 p = d.xz / y;
  float up = d.y > 0.0 ? 1.0 : 0.0;
  vec2 jx = (gDx.xz - p * gDx.y * up) / y;
  vec2 jy = (gDy.xz - p * gDy.y * up) / y;
  mat2 R = mat2(uSkyRot.x, uSkyRot.y, -uSkyRot.y, uSkyRot.x);
  float K = uSkyDeck.y;
  vec3 t = textureGrad(uSkyTile, R * p * K, R * jx * K, R * jy * K).rgb;
  vec3 r = t / max(uSkyTileMean, vec3(1e-4));
  float a = uSkyDeck.z * smoothstep(-0.004, 0.03 + 0.22 * uSkyDeck.w, elev);
  return mix(vec3(1.0), r, a);
}

// divisionist pigment: the topmost of the dots that can reach this direction (8 cells of a jittered
// grid in direction space), its colour an offset from the sky's measured palette, gas-lit warm dots
// more frequent inside a glow; the optical mean stays the sky colour beneath
vec3 skyDots(vec3 d, vec3 base, float glow) {
  float cell = uSkyDot.x;
  float fade = 1.0 - smoothstep(0.55, 1.2, gPix / cell);
  if (fade <= 0.0 || uSkyDot.y <= 0.0) return base;
  vec3 q = d / cell;
  vec3 i0 = floor(q - 0.5);
  float bz = -1.0;
  float cov = 0.0;
  float pick = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 cc = i0 + vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    float h1 = atHash(cc);
    float h2 = atHash(cc + 19.19);
    float h3 = atHash(cc + 47.3);
    float h4 = atHash(cc + 83.7);
    vec3 ctr = cc + 0.5 + (vec3(h1, h2, h3) - 0.5) * 0.5;
    vec3 v = q - ctr;
    v -= d * dot(v, d);
    float rad = uSkyDot.z * (0.78 + 0.44 * h4);
    float r = length(v) / rad;
    float aa = gPix / (cell * rad);
    float cv = 1.0 - smoothstep(1.0 - 0.12 - aa, 1.0 + aa, r);
    float z = fract(h1 * 13.7 + h4 * 3.1);
    if (cv > 0.02 && z > bz) {
      bz = z;
      cov = cv;
      pick = fract(h2 * 7.31 + h3 * 2.17);
    }
  }
  vec3 off = uSkyPal[5].rgb;
  for (int i = 5; i >= 0; i--) if (pick <= uSkyPal[i].w) off = uSkyPal[i].rgb;
  if (fract(pick * 5.3 + 0.21) < glow * uSkyDot.w) off = uSkyWarm;
  vec3 s = pow(max(base, vec3(0.0)), vec3(1.0 / 2.2)) + off * uSkyDot.y * cov * fade;
  return pow(max(s, vec3(0.0)), vec3(2.2));
}

vec3 paintedSky(vec3 d, float elev) {
  float glow;
  vec3 c = skyField(d, elev, glow);
  c *= skyCalib(d);
  c *= skyCloud(d, elev);
  return skyDots(d, c, glow);
}

// open sky of view slot (0 canvas, 1 left, 2 right, 3 back, 4 surround) at its image point uv
float skyKey(float slot, vec2 uv) {
  vec2 cellRC = slot < 0.5 ? vec2(0.0, 0.0) : slot < 1.5 ? vec2(0.0, 1.0) : slot < 2.5 ? vec2(1.0, 0.0) : slot < 3.5 ? vec2(1.0, 1.0) : vec2(2.0, 0.0);
  const float e = 0.6 / 128.0;
  vec2 q = clamp(uv, 0.0, 1.0) * (1.0 - 2.0 * e) + e;
  return texture(uSkyKey, vec2((cellRC.y + q.x) / 2.0, 1.0 - (cellRC.x + q.y) / 3.0)).r;
}


vec3 lowFar() { return uKind > 1.5 ? uSkyL : mix(uSkyL, uGroundF, 0.4); }

// image point (top-left uv) and forward component of direction d in a pinhole view with
// heading (radians, + to the right of the painter's forward), pitch and half-tangents tn
vec3 viewUV(vec3 d, float heading, float pitch, vec2 tn) {
  float sh = sin(heading);
  float ch = cos(heading);
  float f = d.x * sh - d.z * ch;
  float r = d.x * ch + d.z * sh;
  float cp = cos(pitch);
  float sp = sin(pitch);
  float cz = f * cp + d.y * sp;
  float cy = d.y * cp - f * sp;
  float z = max(cz, 1e-3);
  return vec3(0.5 + r / (z * tn.x) * 0.5, 0.5 - cy / (z * tn.y) * 0.5, cz);
}

// mip level that keeps one texel per screen pixel for a view of half-tangent tanX
float viewLod(sampler2D tex, float tanX) {
  float texPerRad = float(textureSize(tex, 0).x) / (2.0 * tanX);
  return max(0.0, log2(max(gPix * texPerRad, 1e-4)));
}

const vec3 LUMA = vec3(0.3, 0.59, 0.11);

// Sky over a view's top edge: the view's own sky continues as flat, brushy cloud masses (its
// brightest top-band colour) and gaps (its mean sky colour), relaxing to the gradient sky (scene
// colours) toward the zenith. s: image heights above the top edge. Both colours come from five
// fixed points along the top band, skipping dark structure (a tree crown, boughs) and constant
// across the view, so nothing streaks or blots upward from the painting.
vec3 skyOver(sampler2D tex, vec3 d, float s, float elev, vec3 sky, bool study, out vec3 topMean) {
  if (uEnvOn > 0.5) {
    // continuity: the same sky over every view, so no view's own continuation shows its outline
    topMean = vec3(1.0);
    return sky;
  }
  float v0 = study ? 0.06 : INSET + 0.03;
  vec3 q[5];
  float lmax = 0.0;
  for (int i = 0; i < 5; i++) {
    q[i] = textureLod(tex, atTex(vec2(0.1 + 0.2 * float(i), v0)), 3.5).rgb;
    lmax = max(lmax, sqrt(dot(q[i], LUMA)));
  }
  vec3 mean = vec3(0.0);
  float n = 0.0;
  vec3 cloud = q[0];
  float lc = -1.0;
  for (int i = 0; i < 5; i++) {
    float l = sqrt(dot(q[i], LUMA));
    if (l < 0.6 * lmax) continue;
    mean += q[i];
    n += 1.0;
    if (l > lc) { lc = l; cloud = q[i]; }
  }
  mean /= max(n, 1.0);
  topMean = mean;
  vec3 ratio = clamp(mean / max(skyBase(elev), vec3(0.02)), vec3(0.5), vec3(2.0));
  float relax = smoothstep(0.3, 1.6, s);
  vec3 col = sky * mix(ratio, vec3(1.0), relax);
  if (uKind < 0.5 && relax < 1.0) {
    vec3 gap = max(mean - 0.35 * (cloud - mean), vec3(0.0));
    vec3 base = col / max(vec3(1e-3), 0.5 * (cloud + gap));
    float f = atFbm(vec3(d.x * 9.0, d.y * 20.0, d.z * 9.0) + 3.0) + 0.1 * atNoise(d * 47.0);
    col = mix(col, mix(gap, cloud, smoothstep(0.4, 0.66, f)) * base, 1.0 - relax);
  }
  return col;
}

// Where a canopy breaks through the top edge of a view (image height from the top, top-left origin):
// broad lobes and gaps from d at 6 and 24 cycles, crown scallops at 97 and twig-sized notches at 300.
// Stretched in d.y so the line wanders mostly across the view; continuous in d across the wrap.
float canopyLine(vec3 d) {
  float f = 0.50 * atNoise(vec3(d.x * 6.0, d.y * 1.2, d.z * 6.0) + 0.5)
    + 0.32 * atNoise(vec3(d.x * 24.0, d.y * 3.0, d.z * 24.0) + 2.5)
    + 0.18 * atNoise(vec3(d.x * 97.0, d.y * 9.0, d.z * 97.0) + 4.5)
    + 0.04 * atNoise(vec3(d.x * 300.0, d.y * 20.0, d.z * 300.0) + 6.5);
  return mix(-0.14, 0.19, clamp(f, 0.0, 1.0));
}

// One directional study (or the cleaned plate) seen at its own heading. Outdoors only its
// distance band is used: sky above, the horizon and a bounded strip below it; the band is
// clamped below that strip so the study's near ground, rocks or figures never come in (that
// region belongs to the terrain's world-space paint and the authored objects on it).
vec3 viewPaint(sampler2D tex, vec3 d, float elev, float heading, float pitch, vec2 tn, float hz, float crop, bool study, vec3 sky, float slot) {
  vec3 p = viewUV(d, heading, pitch, tn);
  float lod = viewLod(tex, tn.x);
  float u = study ? clamp(tri(p.x), 0.003, 0.997) : INSET + (1.0 - 2.0 * INSET) * tri((p.x - INSET) / (1.0 - 2.0 * INSET));
  float v = p.y;
  float top = study ? 0.012 : INSET;
  if (uKind > 1.5) {
    // interiors: the study's walls, furnishings and ceiling as painted, full height
    vec3 c = textureLod(tex, atTex(vec2(u, clamp(v, top, 1.0 - top))), lod).rgb;
    c = mix(c, sky, smoothstep(0.0, 0.3, top - v));
    return mix(c, lowFar(), smoothstep(0.0, 0.3, v - 1.0 + top));
  }
  if (uSkyOn > 0.5) {
    // painted sky: the view contributes only its land; its open sky (as keyed by the bake), the
    // rows over its top edge and anything behind its camera (no projective mirror) are the one sky
    if (p.z < 0.05) return sky;
    float jt = (atFbm(d * vec3(23.0, 9.0, 23.0) + 4.2) - 0.5) * 0.022;
    if (uCanopyEdge > 0.5 && (study || abs(slot - 4.0) < 0.5) && v < 0.26) {
      // opt-in canopy: above the top edge the crown's last rows are continued by folding the source
      // back down (row top + (top - v) * 1.1, never a repeated top row) with a sideways curl; the
      // source moves only above the top, so the view's centre is untouched. Open sky, as keyed by the
      // bake, shows between leaf tips, and holes in the leaf mass gather within .025 of the edge.
      if (v < -0.16) return sky;
      float past = clamp((top - v) / 0.06, 0.0, 1.0);
      float wu = (atFbm(d * vec3(60.0, 20.0, 60.0) + 2.0) - 0.5) * 0.075 * past;
      float wv = ((atNoise(d * vec3(45.0, 15.0, 45.0) + 6.0) - 0.5) * 0.02
        + (atNoise(d * vec3(160.0, 50.0, 160.0) + 1.3) - 0.5) * 0.02) * past;
      float srcV = v < top ? top + (top - v) * 1.1 + wv : v;
      vec2 cuv = vec2(clamp(u + wu, 0.003, 0.997), clamp(srcV, top, 1.0 - top));
      float cl = canopyLine(d) + (atFbm(d * vec3(45.0, 15.0, 45.0) + 6.0) - 0.5) * 0.012
        + (atNoise(d * vec3(260.0, 80.0, 260.0) + 3.7) - 0.5) * 0.012;
      float fe = mix(0.012, 0.02, atNoise(d * 150.0 + 8.0));
      float hole = smoothstep(0.62, 0.82, atNoise(d * vec3(180.0, 60.0, 180.0) + 9.0))
        * (1.0 - smoothstep(0.0, 0.025, abs(v - cl)));
      float crown = smoothstep(cl - fe, cl + fe, v) * (1.0 - hole);
      vec3 cK = textureLod(tex, atTex(cuv), lod).rgb;
      float openK = skyKey(slot, cuv);
      return mix(cK, sky, max(openK, 1.0 - crown));
    }
    float topOpen = 1.0 - smoothstep(top, top + (study ? 0.05 : 0.03), v + jt);
    if (topOpen >= 1.0) return sky;
    float lowS = min(hz + crop, 1.0 - top);
    float vbS = min(v, lowS);
    vec3 cS = textureLod(tex, atTex(vec2(u, vbS)), lod + 2.0 * smoothstep(lowS - 0.02, lowS + 0.1, v)).rgb;
    float open = skyKey(slot, vec2(u, max(vbS, top)));
    return mix(cS, sky, max(open, topOpen));
  }
  // the top rows of the plate (or surround) dissolve, along a brushy line, into a sky continuation
  // that holds only the low-frequency colour of its own top band (no copied rows) and relaxes upward
  // (a surround's top is far above the canvas; a plate's own top is the canvas edge: keep it short)
  float DT = uSurOn > 0.5 ? 0.07 : 0.032;
  if (uEnvOn > 0.5) DT *= 1.8;
  float jt = (atFbm(d * vec3(23.0, 9.0, 23.0) + 4.2) - 0.5) * DT * 0.7;
  if (!study && v < top + DT + 0.03) {
    vec3 tm;
    vec3 over = skyOver(tex, d, max(top - v, 0.0), elev, sky, false, tm);
    vec3 band = textureLod(tex, atTex(vec2(u, top + 0.06)), lod + 7.0).rgb;
    vec3 r = clamp(band / max(tm, vec3(0.02)), vec3(0.85), vec3(1.18));
    if (uEnvOn < 0.5) over *= mix(r, vec3(1.0), smoothstep(0.0, 0.3, top - v));
    float k = smoothstep(top - 0.01, top + DT, v + jt);
    if (k <= 0.0) return over;
    vec3 c0 = textureLod(tex, atTex(vec2(u, max(v, top))), lod).rgb;
    return mix(over, c0, k);
  }
  if (v < top) {
    vec3 tm;
    return skyOver(tex, d, top - v, elev, sky, study, tm);
  }
  float low = min(hz + crop, 1.0 - top);
  float vb = min(v, low);
  float lb = lod + 2.0 * smoothstep(low - 0.02, low + 0.1, v);
  vec3 c = textureLod(tex, atTex(vec2(u, vb)), lb).rgb;
  if (!study) return c;
  if (uEnvOn > 0.5) {
    // continuity: beside the front view a study may repeat the painting's own snow range. Its pale,
    // cool paint above the study's horizon band (snow, blue rock, the sky between) gives way to the
    // continuous sky; green and dark paint (trees, wooded foothills) and warm cloud stay as painted.
    float cl = heading > 0.0 ? uEnvClear.y : uEnvClear.x;
    float ue = heading > 0.0 ? u : 1.0 - u;
    if (cl > 0.0 && abs(heading) < 2.0 && ue < cl * 1.15) {
      vec3 k = textureLod(tex, atTex(vec2(u, vb)), lb + 1.6).rgb;
      float key = smoothstep(0.82, 0.97, k.b / max(k.g, 1e-3)) * smoothstep(0.05, 0.12, dot(k, LUMA));
      float jv = (atFbm(d * vec3(17.0, 29.0, 17.0) + 8.4) - 0.5) * 0.06;
      float region = (1.0 - smoothstep(cl * 0.78, cl * 1.15, ue + jv)) * (1.0 - smoothstep(hz - 0.15, hz - 0.045, v + jv));
      // the haze the range stood in stays as a breath of horizon light under the cleared sky
      vec3 open = mix(sky, uSkyH, 0.35 * smoothstep(hz - 0.3, hz - 0.08, v));
      c = mix(c, open, key * region);
    }
    // the study's top rows dissolve, wider and along a brushy line, into the same sky
    if (v < top + 0.2) {
      float j = (atFbm(d * vec3(19.0, 11.0, 19.0) + 6.6) - 0.5) * 0.1;
      c = mix(c, sky, 1.0 - smoothstep(top, top + 0.14, v + j));
    }
    return c;
  }
  // the study's top rows dissolve into the sky that continues above it
  if (v < top + 0.1) {
    float j = atNoise(d * 40.0) * 0.03;
    vec3 tm;
    c = mix(c, skyOver(tex, d, 0.0, elev, sky, true, tm), 1.0 - smoothstep(top, top + 0.07, v - j));
  }
  return c;
}

// Continuity: from a little inside the front view's edge outward, its range is read with rising
// vertical scale about the horizon, so the near mountains and woods run down to the horizon as a
// long flank (the mirrored continuation past the edge is lower again, never a twin). Only the land
// is read this way (envLand): where the read has risen into the view's sky, or lands on its sky's
// cool or cloud-bright paint, the continuous sky stands instead of a compressed one.
// The view's outer margin gives its sky up a little before the sinking starts (clear of the canvas
// corners), so no wide-angle stretch of painted cloud is left standing beside the range.
// open: x = risen clear above the range, y = how far the margin's sky has given way
vec3 envSink(vec3 d, float elev, float fH, out vec2 open) {
  open = vec2(0.0);
  float az = atan(d.x, -d.z);
  float x = smoothstep(fH - 0.1, fH + 0.5, abs(az));
  if (elev <= uHorizonElev) return d;
  open.y = smoothstep(max(uHalfH + 0.085, fH - 0.14), max(uHalfH + 0.2, fH - 0.02), abs(az));
  if (x <= 0.0) return d;
  float e2 = min(uHorizonElev + (elev - uHorizonElev) * (1.0 + 3.2 * x), 1.5);
  float jo = (atFbm(d * vec3(21.0, 13.0, 21.0) + 2.6) - 0.5) * 0.1;
  open.x = smoothstep(0.0, 0.1, x) * smoothstep(0.38, 0.54, e2 - uHorizonElev + jo);
  return vec3(sin(az) * cos(e2), sin(e2), -cos(az) * cos(e2));
}
vec3 envLand(vec3 c, vec3 sky, vec2 open) {
  if (open.y <= 0.0) return c;
  float l = dot(c, LUMA);
  float key = max(smoothstep(0.82, 0.97, c.b / max(c.g, 1e-3)) * smoothstep(0.05, 0.12, l), smoothstep(0.42, 0.6, l));
  return mix(c, sky, max(open.x, open.y * key));
}

// view i: 0 front (cleaned plate), 1 right, 2 / -2 back, -1 left
vec3 viewAt(float i, vec3 d, float elev, vec3 sky, float studyPitch) {
  vec2 tn = uTan * STUDY_K;
  if (abs(i) > 1.5) {
    if (uHasSide.z > 0.5) return viewPaint(uSideB, d, elev, 3.14159265359, studyPitch, tn, uSideHz, CROP_LOW, true, sky, 3.0);
  } else if (i > 0.5) {
    if (uHasSide.y > 0.5) return viewPaint(uSideR, d, elev, 1.57079632679, studyPitch, tn, uSideHz, CROP_LOW, true, sky, 2.0);
  } else if (i < -0.5) {
    if (uHasSide.x > 0.5) return viewPaint(uSideL, d, elev, -1.57079632679, studyPitch, tn, uSideHz, CROP_LOW, true, sky, 1.0);
  } else {
    if (uSurOn > 0.5) {
      // the registered surround is the front view, the canvas centred in it (same eye, same pitch)
      vec2 sz = uSurRect.zw - uSurRect.xy;
      vec2 open = vec2(0.0);
      if (uEnvOn > 0.5) d = envSink(d, elev, atan(uTan.x / sz.x), open);
      if (open.x >= 1.0) return sky;
      return envLand(viewPaint(uSur, d, elev, 0.0, uPitchRad, uTan / sz, uSurRect.y + uHorizon * sz.y, CROP_LOW * sz.y, false, sky, 4.0), sky, open);
    }
    vec2 open = vec2(0.0);
    if (uEnvOn > 0.5) d = envSink(d, elev, uHalfH, open);
    if (open.x >= 1.0) return sky;
    return envLand(viewPaint(uPlate, d, elev, 0.0, uPitchRad, uTan, uHorizon, CROP_LOW, false, sky, 0.0), sky, open);
  }
  // no study for this direction: the sky over the far ground colour
  return mix(sky, lowFar(), smoothstep(uHorizonElev + 0.02, uHorizonElev - 0.06, elev));
}

// Far field outside the frame: the original and its three directional studies, each drawn at
// its own heading with its own perspective (registered on the shared horizon), each continued
// a little past its edges by mirroring, and handed over halfway across the gap between two
// views with a brush-scale dissolve, so turning through a corner never crosses a hard seam.
vec3 farOut(vec3 d, float elev, float az) {
  vec3 sky = uSkyOn > 0.5 ? paintedSky(d, elev) : uEnvOn > 0.5 ? envSky(d, elev) : skyGrad(d, elev);
  float studyPitch = uKind > 1.5 ? uPitchRad : uHorizonElev - atan((1.0 - 2.0 * uSideHz) * uTan.y * STUDY_K);
  float hS = atan(uTan.x * STUDY_K);
  float q = 1.57079632679;
  float seg = clamp(floor(az / q), -2.0, 1.0);
  float cA = seg * q;
  // the front view's half width: the surround's when one is registered
  float fH = uSurOn > 0.5 ? atan(uTan.x / (uSurRect.z - uSurRect.x)) : uHalfH;
  float eA = cA + (seg == 0.0 ? fH : hS);
  float eB = cA + q - (seg == -1.0 ? fH : hS);
  float mid = 0.5 * (eA + eB);
  float gapH = max(0.06, 0.5 * (eB - eA));
  float j = (atFbm(d * 14.0 + 5.0) - 0.5) * gapH * 0.9;
  // where the plate's band next to this frame edge was mostly erased under reliefs (figures, a
  // hero tree), its mirror would show their inpainted smear: hand over to the study nearer the edge
  if ((seg == 0.0 || seg == -1.0) && uSurOn < 0.5) {
    float er = 0.0;
    for (int i = 0; i < 3; i++) {
      for (int k = 0; k < 3; k++) {
        float uu = 0.04 + 0.09 * float(i);
        vec2 e = vec2(seg == 0.0 ? 1.0 - uu : uu, (0.15 + 0.3 * float(k)) * uHorizon);
        er += step(0.5, texture(uIdMap, atTex(e)).r * 255.0);
      }
    }
    // and in any case the plate's mirror stays short: it would repeat whatever stands near the edge
    float shift = clamp(0.4 + er / 9.0 * 2.5, 0.0, 1.0);
    mid = mix(mid, seg == 0.0 ? eA + 0.3 * gapH : eB - 0.3 * gapH, shift);
    gapH *= mix(1.0, 0.45, shift);
    j *= mix(1.0, 0.45, shift);
  }
  if (uEnvOn > 0.5 && (seg == 0.0 || seg == -1.0)) {
    // continuity: the front range does not stop on a meridian. Its hand-over to the side study leans
    // away from the canvas as it comes down, an uneven line from just clear of the canvas at the
    // crests to well past the front view's own edge at the foot, over the sinking flank (envSink);
    // in the open sky above the range it widens into a broad dissolve.
    float sgn = seg == 0.0 ? 1.0 : -1.0;
    float h = clamp((elev - uHorizonElev) / 0.55, 0.0, 1.0);
    float foot = fH + 0.42;
    float crest = max(uHalfH + 0.11, fH - 0.11);
    float a = mix(foot, crest, h);
    a += ((atNoise(vec3(elev * 9.0, sgn * 5.0, 0.3)) - 0.5) * 0.1 + (atNoise(vec3(elev * 33.0, sgn * 9.0, 4.1)) - 0.5) * 0.035) * (1.0 - h * h);
    mid = sgn * a;
    gapH = 0.05 + 0.22 * smoothstep(0.5, 0.8, elev);
    j = (atFbm(d * 14.0 + 5.0) - 0.5) * gapH * 0.9 + (atNoise(d * 61.0 + 2.0) - 0.5) * 0.012;
  }
  float t = smoothstep(mid - 0.55 * gapH, mid + 0.55 * gapH, az + j);
  vec3 col = vec3(0.0);
  if (t < 0.999) col += viewAt(seg, d, elev, sky, studyPitch) * (1.0 - t);
  if (t > 0.001) col += viewAt(seg + 1.0, d, elev, sky, studyPitch) * t;
  if (uEnvOn > 0.5 && uKind < 0.5 && uSkyOn < 0.5) {
    // above the canvas every view gives way to the one sky on a level, cloud-broken line, well
    // before any view's own top edge or corner can show (the canvas itself is laid over this)
    float e0 = uPitchRad + atan(uTan.y) + 0.035;
    float je = (atFbm(vec3(d.x * 5.0, d.y * 3.0, d.z * 5.0) + 9.3) - 0.5) * 0.2 + (atNoise(d * 27.0 + 1.1) - 0.5) * 0.03;
    col = mix(col, sky, smoothstep(e0, e0 + 0.2, elev + je));
  }
  return col;
}

// The painting's own foreground ground (cleaned) laid isotropically in world space, used
// only as a high-pass: brush-scale strokes survive, anything shaped (a stone, a flower
// clump) is removed by subtracting the same swatch three mip levels softer, so no prop tiles.
// Tiles are strips running across the line of sight (q.x), mirrored along their length and
// each shifted at random, so no mirror axis or tile edge lines up into a radial stripe; the
// only joins run along the strokes.
vec2 swatchT(vec2 q) {
  float row = floor(q.y);
  return vec2(tri(q.x + 2.0 * atHash(vec3(row, 4.1, 9.7))), q.y - row);
}
// q: swatch coordinates; jx, jy: their screen derivatives (from continuous world position, so a
// change of frame between neighbouring pixels never reads as a blurred line)
vec3 swatchAt(vec2 q, vec2 jx, vec2 jy, float blur) {
  vec2 t = swatchT(q);
  vec2 g = uSwatch.zw - uSwatch.xy;
  vec2 dx = jx * g * blur;
  vec2 dy = jy * g * blur;
  return textureGrad(uPlate, atTex(uSwatch.xy + g * t), vec2(dx.x, -dx.y), vec2(dy.x, -dy.y)).rgb;
}
vec3 swatchHi(vec2 q, vec2 jx, vec2 jy) {
  return swatchAt(q, jx, jy, 1.0) - swatchAt(q, jx, jy, 8.0) * 0.5 - textureLod(uPlate, atTex(uSwatch.xy + (uSwatch.zw - uSwatch.xy) * swatchT(q)), 4.0).rgb * 0.5;
}
vec3 swatchFrame(vec2 xz, vec2 wx, vec2 wy, float a, vec2 P, vec2 off) {
  mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
  return swatchHi(R * xz / P + off, R * wx / P, R * wy / P);
}
// Two fixed world frames (about 100 degrees apart, different periods) dissolved by broad world
// noise: patches of differently laid strokes, with no structure centred on the painter (no rings,
// no sectors), so the ground reads the same from anywhere on it.
vec3 swatch(vec2 xz) {
  vec2 P = uSwatchPeriod * 1.5;
  float w = smoothstep(0.32, 0.68, atNoise(vec3(xz * 0.11, 1.7)));
  vec3 s0 = vec3(0.0);
  vec3 s1 = vec3(0.0);
  if (w < 0.999) s0 = swatchFrame(xz, gWx, gWy, 0.4, P, vec2(0.0));
  if (w > 0.001) s1 = swatchFrame(xz, gWx, gWy, 2.2, P * 1.37, vec2(0.31, 0.57));
  return mix(s0, s1, w);
}

// boards running toward the back wall: per-board tone, staggered butt joints, soft seams, grain
float planks(vec2 xz) {
  float pw = 0.19;
  float ix = floor(xz.x / pw);
  float fx = fract(xz.x / pw);
  float len = 2.6;
  float shift = atHash(vec3(ix, 3.1, 7.7)) * len;
  float fz = fract((xz.y + shift) / len);
  float iz = floor((xz.y + shift) / len);
  float tone = atHash(vec3(ix, iz, 1.3));
  float seam = min(smoothstep(0.0, 0.06, fx), smoothstep(1.0, 0.94, fx)) * min(smoothstep(0.0, 0.012, fz), smoothstep(1.0, 0.988, fz));
  float streak = atNoise(vec3(xz.x * 38.0, xz.y * 1.3, ix));
  return (0.86 + 0.28 * tone) * (0.9 + 0.2 * streak) * mix(0.62, 1.0, seam);
}

// The far field in direction d from the painter's eye (c: the same point in painter-camera
// coordinates): the cleaned plate inside the frame, its edge feathered a little inside the frame
// line (past any sliver of frame) along a brushy, irregular line, over the continuous far function.
vec3 farField(vec3 d, vec3 c, float elev, float az) {
  vec3 col = farOut(d, elev, az);
  if (c.z > 1e-3) {
    vec2 uv = atUV(c);
    float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
    float jt = (atFbm(d * vec3(31.0, 63.0, 31.0) + 1.3) - 0.5) * 0.024;
    // with a registered surround the trim clears slivers of frame and primed margins (the surround
    // carries on there, colour-matched); without one only the narrowest sliver is given up
    vec2 trim = uSurOn > 0.5 ? vec2(0.03, 0.058) : uSkyOn > 0.5 ? vec2(0.012, 0.038) : vec2(0.006, 0.03);
    float w = smoothstep(trim.x, trim.y, e + jt) * step(0.0, e);
    // at the top the far function is the same plate dissolving into its sky continuation: let it lead
    // (painted sky: clear of the sliver of frame many originals carry along their top edge)
    if (uSurOn < 0.5) w *= uSkyOn > 0.5 ? smoothstep(0.014, 0.06, uv.y + jt) : smoothstep(0.0, 0.045, uv.y + jt);
    // the storm (Oxbow, uStormEdge): a gradual dissolve over the top 1%..23% of the view, its edge
    // cloud-shaped and streaked by horizontal wind, so the dark rain runs into the sky without a rule
    if (uStormEdge > 0.5) {
      float cloud = (atFbm(d * vec3(7.0, 11.0, 7.0) + 5.7) - 0.5) * 0.06;
      float wind = (atNoise(d * vec3(2.0, 38.0, 2.0) + 3.3) - 0.5) * 0.012;
      w *= smoothstep(0.01, 0.23, uv.y + cloud + wind);
    }
    vec3 p = texture(uPlate, atTex(clamp(uv, 0.0, 1.0))).rgb;
    col = mix(col, p, w);
  }
  return col;
}

vec3 ground(vec3 c) {
  bool behind = c.z < 0.05;
  vec3 cm = vec3(c.xy, max(abs(c.z), 0.05));
  vec2 uv = atUV(cm);
  float hz = clamp(uHorizon, 0.0, 0.98) + 0.01;
  float outU = max(-uv.x, uv.x - 1.0);
  float outV = max(0.0, uv.y - 1.0);
  float outside = max(max(outU, 0.0), outV) + (behind ? 1.0 : 0.0);
  // the plate's edge on the ground: feathered inside the frame line along an irregular world-space line
  float jt = (atNoise(vec3(vW.xz * 0.45, 3.3)) - 0.5) * 0.03;
  float e = min(min(uv.x, 1.0 - uv.x), 1.0 - uv.y);
  float wf = behind ? 0.0 : smoothstep(0.008, 0.05, e + jt) * step(0.0, e);
  vec3 plate = texture(uPlate, atTex(clamp(uv, 0.0, 1.0))).rgb;
  // low frequencies past the frame: the nearest painted ground, clamped (never mirrored, so nothing
  // reflects) and heavily softened, or the surround's own ground where one is registered
  vec2 m = clamp(uv, vec2(INSET), vec2(1.0 - INSET));
  m.y = max(m.y, hz);
  vec3 low = textureLod(uPlate, atTex(m), 5.5 + (behind ? 1.0 : 0.0)).rgb;
  float k = smoothstep(0.0, 0.35, outside);
  float surW = 0.0;
  vec3 surC = vec3(0.0);
  if (uSurOn > 0.5 && !behind) {
    vec2 sz = uSurRect.zw - uSurRect.xy;
    vec2 s = uSurRect.xy + uv * sz;
    float ws = smoothstep(0.0, 0.12, min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y)));
    low = mix(low, textureLod(uSur, atTex(clamp(s, 0.0, 1.0)), 5.0).rgb, ws);
    k = min(k, 1.0 - ws);
    // seen from (near) the painter's eye the surround's own ground continues the painting past
    // its frame (tall phones); once the walk moves away it gives way to world-space ground paint,
    // so no picture is left lying on the terrain
    float near = 1.0 - smoothstep(0.35, 2.2, length(cameraPosition - uEye));
    surW = ws * near;
    if (surW > 0.0) surC = texture(uSur, atTex(clamp(s, 0.0, 1.0))).rgb;
  }
  // solid ground paint: broad, non-directional patches of the floor colours in world space,
  // tinted toward each directional study's own ground
  float az = atan(vW.x - uEye.x, -(vW.z - uEye.z));
  vec3 tint = uGroundF;
  tint = mix(tint, uGroundL, smoothstep(0.6, 1.4, -az) * (1.0 - smoothstep(2.2, 2.9, -az)));
  tint = mix(tint, uGroundR, smoothstep(0.6, 1.4, az) * (1.0 - smoothstep(2.2, 2.9, az)));
  tint = mix(tint, uGroundB, smoothstep(2.2, 2.9, abs(az)));
  float rake = atFbm(vec3(vW.x, 0.0, vW.z) * 0.09) * 0.6 + atNoise(vec3(vW.x * 0.5, 2.3, vW.z * 0.5)) * 0.4;
  vec3 floorC = mix(mix(uFloorA, tint, 0.45), uFloorS, smoothstep(0.3, 0.8, rake) * 0.75);
  low = mix(low, floorC, k);
  // high frequencies: the painting's own ground grain (or laid boards indoors), re-lit to the local low colour
  vec3 ratio;
  if (uKind > 1.5) {
    ratio = vec3(planks(vW.xz));
  } else {
    vec3 hi = swatch(vW.xz);
    ratio = 1.0 + clamp(hi / max(uSwatchMean, vec3(0.02)), vec3(-0.6), vec3(0.8)) * mix(0.5, 0.9, uSwatchAmp);
    ratio *= 0.92 + 0.16 * rake;
  }
  // grain is a near-field quality: fade it out with distance so it never aliases at the horizon
  float dist = length(vW.xz - uEye.xz);
  float far = smoothstep(25.0, 110.0, dist);
  vec3 col = low * mix(ratio, vec3(1.0), far);
  col = mix(col, surC, surW);
  if (!behind && outside <= 0.0) col = mix(col, plate, wf);
  if (uKind < 1.5) {
    // Distant ground (just under the painted horizon, well out from the walk) is the far field
    // laid on the terrain: continuous across the frame edge into the surround or the studies, so
    // its sea, surf or meadow never ends in the edge of the painter's frustum; toward the rim the
    // ground takes the far wall's own colour so the two meet without a seam.
    vec3 d = normalize(vW - uEye);
    float elev = asin(clamp(d.y, -1.0, 1.0));
    float band = max(0.02, CROP_LOW * 2.6 * uTan.y);
    float rr = dist / uRimR;
    float rim = smoothstep(0.5, 1.0, rr);
    float fw = max(smoothstep(uHorizonElev - band, uHorizonElev - 0.3 * band, elev) * smoothstep(0.22, 0.42, rr), rim * rim);
    if (fw > 0.0) col = mix(col, farField(d, c, elev, atan(d.x, -d.z)), fw);
  }
  return col;
}

// @landscape-hook
void main() {
  vec3 c = atCam(vW);
  vec3 col;
  vec3 dEye = normalize(vW - uEye);
  gDx = dFdx(dEye);
  gDy = dFdy(dEye);
  gPix = 0.7 * length(fwidth(dEye));
  gWx = dFdx(vW.xz);
  gWy = dFdy(vW.xz);
#ifdef ATELIER_LANDSCAPE
  col = landscape(c, dEye);
#elif ATELIER_ROLE == 0
  col = ground(c);
#else
  vec3 d = normalize(vW - uEye);
  col = farField(d, c, asin(clamp(d.y, -1.0, 1.0)), atan(d.x, -d.z));
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

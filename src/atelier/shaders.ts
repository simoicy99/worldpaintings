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
 */
export function reliefMaterial(shared: ShaderShared, color: THREE.Color, rankU: THREE.IUniform<number>): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGrain = shared.grain;
    shader.uniforms.uGrainAmp = { value: 0.36 };
    shader.uniforms.uGrainScale = { value: 1.7 };
    shader.uniforms.uOrig = shared.original;
    shader.uniforms.uIdMap = shared.idMap;
    shader.uniforms.uRank = rankU;
    Object.assign(shader.uniforms, shared.painter);
    patchVertexWorld(shader);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPaint;\nvarying float vAtPaint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAtPaint = aPaint;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        ${GRAIN_GLSL}
        ${PAINTER_GLSL}
        uniform sampler2D uOrig;
        uniform sampler2D uIdMap;
        uniform float uRank;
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
        vec3 atSoft = textureLod(uOrig, atT, 3.5).rgb;
        float atFront = clamp(vAtPaint, 0.0, 1.0) * (1.0 - atHidden) * step(1e-3, atC.z);
        vec3 atSide = mix(diffuseColor.rgb, atSoft, 0.5) * atGrain();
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
  m.customProgramCacheKey = () => 'atelier-relief';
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
export function envMaterial(uniforms: Record<string, THREE.IUniform>, role: 0 | 1): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms },
    vertexShader: ENV_VERT,
    fragmentShader: ENV_FRAG,
    side: THREE.DoubleSide,
    fog: false,
    lights: false,
    defines: { ATELIER_ROLE: role },
  });
}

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

// plate content is sampled a little inside its edges: many originals carry a sliver of frame
const float INSET = 0.025;
// in-frame paint stops this close to the frame edge (sliver of frame on some originals)
const float CUT = 0.006;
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

// Strong dark structure in a study's sky (boughs of a foreground tree the study repeats, a
// lamp post) is lifted to the sky around it; clouds and blue gaps are far gentler than that.
vec3 skyOnly(sampler2D tex, vec3 c, vec2 uv, float lod, vec3 sky, float k) {
  if (k <= 0.0) return c;
  vec3 m = textureLod(tex, atTex(uv), lod + 3.5).rgb;
  float ref = sqrt(max(dot(m, LUMA), dot(sky, LUMA)));
  float dark = smoothstep(0.72, 0.5, sqrt(dot(c, LUMA)) / max(1e-3, ref)) * k;
  return mix(c, mix(sky, m, 0.3), dark);
}

// Above a view's top edge the gradient sky (its cloud masses and mottling) continues in the
// colour of the view's own top rows, relaxing to the scene's sky colours toward the zenith, so
// no mirror axis, tile or colour step shows where the painting ends.
vec3 aboveView(sampler2D tex, float u, float s, float lod, vec3 sky, float elev, bool study) {
  float l = max(lod + 4.0, 5.0);
  vec2 uv = vec2(u, study ? 0.05 : INSET + 0.02);
  vec3 c = textureLod(tex, atTex(uv), l).rgb;
  if (study) c = skyOnly(tex, c, uv, l, sky, 1.0);
  vec3 ratio = clamp(c / max(skyBase(elev), vec3(0.02)), vec3(0.6), vec3(1.6));
  vec3 carried = sky * mix(ratio, vec3(1.0), smoothstep(0.15, 1.3, s));
  return mix(c, carried, smoothstep(0.0, 0.1, s));
}

// One directional study (or the cleaned plate) seen at its own heading. Outdoors only its
// distance band is used: sky above, the horizon and a bounded strip below it; the band is
// clamped below that strip so the study's near ground, rocks or figures never come in (that
// region belongs to the terrain's world-space paint and the authored objects on it).
vec3 viewPaint(sampler2D tex, vec3 d, float elev, float heading, float pitch, vec2 tn, float hz, bool study, vec3 sky) {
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
  if (v < top) return aboveView(tex, u, top - v, lod, sky, elev, study);
  float low = min(hz + CROP_LOW, 1.0 - top);
  float vb = min(v, low);
  float lb = lod + 2.0 * smoothstep(low - 0.02, low + 0.1, v);
  vec3 c = textureLod(tex, atTex(vec2(u, vb)), lb).rgb;
  if (!study) return c;
  // the study's top rows soften into the colour it hands to the sky above it
  c = mix(c, aboveView(tex, u, 0.0, lod, sky, elev, true), (1.0 - smoothstep(top, top + 0.08, v)) * 0.35);
  return c;
}

// view i: 0 front (cleaned plate), 1 right, 2 / -2 back, -1 left
vec3 viewAt(float i, vec3 d, float elev, vec3 sky, float studyPitch) {
  vec2 tn = uTan * STUDY_K;
  if (abs(i) > 1.5) {
    if (uHasSide.z > 0.5) return viewPaint(uSideB, d, elev, 3.14159265359, studyPitch, tn, uSideHz, true, sky);
  } else if (i > 0.5) {
    if (uHasSide.y > 0.5) return viewPaint(uSideR, d, elev, 1.57079632679, studyPitch, tn, uSideHz, true, sky);
  } else if (i < -0.5) {
    if (uHasSide.x > 0.5) return viewPaint(uSideL, d, elev, -1.57079632679, studyPitch, tn, uSideHz, true, sky);
  } else {
    return viewPaint(uPlate, d, elev, 0.0, uPitchRad, uTan, uHorizon, false, sky);
  }
  // no study for this direction: the sky over the far ground colour
  return mix(sky, lowFar(), smoothstep(uHorizonElev + 0.02, uHorizonElev - 0.06, elev));
}

// Far field outside the frame: the original and its three directional studies, each drawn at
// its own heading with its own perspective (registered on the shared horizon), each continued
// a little past its edges by mirroring, and handed over halfway across the gap between two
// views with a brush-scale dissolve, so turning through a corner never crosses a hard seam.
vec3 farOut(vec3 d, float elev, float az) {
  vec3 sky = skyGrad(d, elev);
  float studyPitch = uKind > 1.5 ? uPitchRad : uHorizonElev - atan((1.0 - 2.0 * uSideHz) * uTan.y * STUDY_K);
  float hS = atan(uTan.x * STUDY_K);
  float q = 1.57079632679;
  float seg = clamp(floor(az / q), -2.0, 1.0);
  float cA = seg * q;
  float eA = cA + (seg == 0.0 ? uHalfH : hS);
  float eB = cA + q - (seg == -1.0 ? uHalfH : hS);
  float mid = 0.5 * (eA + eB);
  float gapH = max(0.06, 0.5 * (eB - eA));
  float j = (atFbm(d * 14.0 + 5.0) - 0.5) * gapH * 0.9;
  float t = smoothstep(mid - 0.55 * gapH, mid + 0.55 * gapH, az + j);
  vec3 col = vec3(0.0);
  if (t < 0.999) col += viewAt(seg, d, elev, sky, studyPitch) * (1.0 - t);
  if (t > 0.001) col += viewAt(seg + 1.0, d, elev, sky, studyPitch) * t;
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
// The swatch's strokes run across the painter's line of sight, as they do in the painting: it is
// laid in eight frames rotated with the azimuth around the painter (so a turned view never sees
// them raked toward the horizon), the two nearest frames dissolved by noise. Odd and even frames
// tile at different periods and offsets, so the mix never repeats.
vec3 swatchFrame(vec2 xz, vec2 wx, vec2 wy, float a, vec2 P, vec2 off) {
  mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a)); // rows: tangent, radial
  return swatchHi(R * xz / P + off, R * wx / P, R * wy / P);
}
vec3 swatch(vec2 xz) {
  vec2 P = uSwatchPeriod * 1.5;
  vec2 wx = gWx;
  vec2 wy = gWy;
  vec2 rel = xz - uEye.xz;
  float sec = 0.785398163397;
  float f = atan(rel.x, -rel.y) / sec;
  float i0 = floor(f);
  float n1 = atNoise(vec3(xz * 0.17, 1.7));
  float w = smoothstep(0.2, 0.8, f - i0 + (n1 - 0.5) * 0.4);
  float odd = mod(i0, 2.0);
  vec3 s0 = swatchFrame(xz, wx, wy, i0 * sec, P * mix(1.0, 1.37, odd), vec2(0.31, 0.57) * odd);
  vec3 s1 = swatchFrame(xz, wx, wy, (i0 + 1.0) * sec, P * mix(1.37, 1.0, odd), vec2(0.31, 0.57) * (1.0 - odd));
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

vec3 ground(vec3 c, out float wf) {
  bool behind = c.z < 0.05;
  vec3 cm = vec3(c.xy, max(abs(c.z), 0.05));
  vec2 uv = atUV(cm);
  float hz = clamp(uHorizon, 0.0, 0.98) + 0.01;
  float outU = max(-uv.x, uv.x - 1.0);
  float outV = max(0.0, uv.y - 1.0);
  float outside = max(max(outU, 0.0), outV) + (behind ? 1.0 : 0.0);
  wf = behind ? 0.0 : smoothstep(CUT, CUT + 0.02, min(min(uv.x, 1.0 - uv.x), 1.0 - uv.y));
  if (!behind && outside <= 0.0 && wf >= 1.0) return texture2D(uPlate, atTex(uv)).rgb;
  // low frequencies: the cleaned plate mirrored at the frame edge (continuous there), heavily softened
  vec2 m = vec2(INSET + (1.0 - 2.0 * INSET) * tri(uv.x), hz + (1.0 - INSET - hz) * tri((uv.y - hz) / (1.0 - hz)));
  if (uv.y < hz) m.y = hz;
  vec3 low = textureLod(uPlate, atTex(m), 4.5 + (behind ? 1.0 : 0.0)).rgb;
  // solid ground paint: broad, non-directional patches of the floor colours in world space,
  // tinted toward each directional study's own ground
  float az = atan(vW.x - uEye.x, -(vW.z - uEye.z));
  vec3 tint = uGroundF;
  tint = mix(tint, uGroundL, smoothstep(0.6, 1.4, -az) * (1.0 - smoothstep(2.2, 2.9, -az)));
  tint = mix(tint, uGroundR, smoothstep(0.6, 1.4, az) * (1.0 - smoothstep(2.2, 2.9, az)));
  tint = mix(tint, uGroundB, smoothstep(2.2, 2.9, abs(az)));
  float rake = atFbm(vec3(vW.x, 0.0, vW.z) * 0.09) * 0.6 + atNoise(vec3(vW.x * 0.5, 2.3, vW.z * 0.5)) * 0.4;
  vec3 floorC = mix(mix(uFloorA, tint, 0.45), uFloorS, smoothstep(0.3, 0.8, rake) * 0.75);
  // the mirror only carries continuity near the frame edge; beyond it the floor colours lead
  float k = smoothstep(0.0, 0.35, outside);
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
  float far = smoothstep(25.0, 110.0, length(vW.xz - uEye.xz));
  vec3 ext = low * mix(ratio, vec3(1.0), far);
  // toward the rim the ground takes the far field's own colour, so the two meet without a seam
  float rr = length(vW.xz - uEye.xz) / uRimR;
  float rim = smoothstep(0.5, 1.0, rr);
  if (rim > 0.0 && uKind < 1.5) {
    vec3 d = normalize(vW - uEye);
    ext = mix(ext, farOut(d, asin(clamp(d.y, -1.0, 1.0)), atan(d.x, -d.z)), rim * rim);
  }
  if (behind || outside > 0.0) return ext;
  return mix(ext, texture2D(uPlate, atTex(uv)).rgb, wf);
}

void main() {
  vec3 c = atCam(vW);
  vec3 col;
  gPix = 0.7 * length(fwidth(normalize(vW - uEye)));
  gWx = dFdx(vW.xz);
  gWy = dFdy(vW.xz);
#if ATELIER_ROLE == 0
  float wf;
  col = ground(c, wf);
#else
  vec3 d = normalize(vW - uEye);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  col = farOut(d, elev, az);
  if (c.z > 1e-3) {
    vec2 uv = atUV(c);
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y < 1.0) {
      float wx = smoothstep(CUT, CUT + 0.012, min(uv.x, 1.0 - uv.x));
      // above the frame the continuous far function (already in col) takes over
      col = mix(col, texture2D(uPlate, atTex(uv)).rgb, wx * smoothstep(CUT, CUT + 0.012, uv.y));
    }
  }
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

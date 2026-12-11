/**
 * Materials of a studio world. Every surface is coloured by projecting the
 * picture from the painter's eye ("plate"), computed per fragment from the
 * world position, so from the starting pose each pixel shows exactly the
 * source pixel whatever geometry it lands on. A shared mask texture says
 * which layer owns each picture pixel: a layer shows the plate where it is
 * the visible one and its own fill where something nearer hid it. Outside the
 * picture's frustum nothing is projected: the ground changes to the picture's
 * ground grain in the colour of the nearest frame edge, and the shell to the
 * far layer continued round the circle by angle (./panorama). Nothing of the
 * picture is ever mirrored outside its frame.
 */
import * as THREE from 'three';
import type { View } from './analyse';
import type { Paint } from './textures';

const VERTEX = /* glsl */ `
attribute float aSide;
attribute float aShade;
varying vec3 vWorld;
varying float vSide;
varying float vShade;
varying vec2 vUv;
varying vec3 vNormal;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vWorld = world.xyz;
  vSide = aSide;
  vShade = aShade;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const COMMON = /* glsl */ `
uniform mat4 uPlateVP;
uniform sampler2D uPlate;
uniform sampler2D uMasks;
uniform sampler2D uFill;
uniform sampler2D uSoft;
uniform sampler2D uBrush;
uniform float uAspect;
uniform vec4 uInset;
uniform vec3 uLight;
uniform float uAmbient;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vSide;
varying float vShade;
varying vec2 vUv;

// Picture coordinates (origin top left) of a world point, and its depth along the painter's axis.
vec3 plateUvw(vec3 p) {
  vec4 c = uPlateVP * vec4(p, 1.0);
  float w = max(abs(c.w), 1e-5) * (c.w < 0.0 ? -1.0 : 1.0);
  return vec3(c.x / w * 0.5 + 0.5, 0.5 - c.y / w * 0.5, c.w);
}
// Wrapped so the sides and back of a solid turned from the key light still read as paint, not a cut-out shadow.
float lit(vec3 n) {
  vec3 nn = normalize(n);
  return uAmbient + (1.0 - uAmbient) * (0.38 + 0.62 * max(dot(nn, uLight), 0.0) * 1.15);
}
float grain(vec2 q, float gain) {
  return 1.0 + (texture2D(uBrush, q).r - 0.5) * gain;
}
// Distance inside the picture's frame, measured from its border band (negative outside).
float innerEdge(vec2 uv) {
  return min(min(uv.x - uInset.x, 1.0 - uInset.z - uv.x), min(uv.y - uInset.y, 1.0 - uInset.w - uv.y));
}
`;

const MASS_FRAGMENT = /* glsl */ `
${COMMON}
#ifdef SUBJECT
uniform vec3 uEye;
#endif
void main() {
  vec2 uv = clamp(plateUvw(vWorld).xy, 0.0, 1.0);
  vec3 m = texture2D(uMasks, uv).rgb;
  vec3 plate = texture2D(uPlate, uv).rgb;
  vec3 fill = texture2D(uFill, uv).rgb;
  vec3 soft = texture2D(uSoft, uv).rgb;
  float g = grain(uv * vec2(uAspect, 1.0) * 5.0, 0.5);
#ifdef TIER_NEAR
  if (m.b < 0.5) discard;
  vec3 front = plate;
#else
  if (m.g < 0.5) discard;
  vec3 front = m.b >= 0.5 ? fill * (0.9 * g) : plate;
#endif
  vec3 col = vSide < 0.5 ? front : soft * vShade * g * lit(vNormal);
#ifdef SUBJECT
  // The confirmed subject is a closed, two-sided body so the joining rim is never culled and the sky cannot show
  // through it. Handle the painted front (vSide < 0.5):
  if (vSide < 0.5) {
    if (!gl_FrontFacing) {
      // Seen from its reverse (walked behind) it must not draw the picture mirrored: give it the same modest
      // object-colour shading the moulded back carries, lit by the flipped normal.
      col = soft * g * lit(-vNormal);
    } else {
      // The hard seam where the painted front meets the inferred soft back reads as a vertical material line from
      // oblique positions. Soften it only on edges that graze the painter's eye (the silhouette rim) and only as
      // the visitor leaves the original viewpoint, so paint at the exact original view is untouched and the whole
      // figure is not washed out; the back stays inferred.
      vec3 viewPlate = normalize(vWorld - uEye);
      float rim = 1.0 - abs(dot(normalize(vNormal), viewPlate));
      float away = smoothstep(0.3, 2.2, distance(cameraPosition, uEye));
      float blend = smoothstep(0.5, 1.0, rim) * away * 0.6;
      col = mix(col, soft * g * lit(vNormal), blend);
    }
  }
#endif
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const GROUND_FRAGMENT = /* glsl */ `
${COMMON}
uniform sampler2D uTile;
uniform sampler2D uLow;
uniform vec3 uHaze;
uniform vec3 uTone;
uniform float uTilePeriod;
uniform float uHazeFrom;
uniform float uHazeTo;
uniform vec3 uEye;
void main() {
  vec3 q = plateUvw(vWorld);
  bool ahead = q.z > 0.02;
  vec2 uvRaw = ahead ? q.xy : vec2(0.5);
  float outside = ahead ? max(max(-uvRaw.x, uvRaw.x - 1.0), max(-uvRaw.y, uvRaw.y - 1.0)) : 10.0;
  vec2 uv = clamp(uvRaw, 0.0, 1.0);
  vec3 m = texture2D(uMasks, uv).rgb;
  vec3 plate = texture2D(uPlate, uv).rgb;
  vec3 fill = texture2D(uFill, uv).rgb;
  vec2 xz = vWorld.xz;
  vec3 n = texture2D(uBrush, xz * 0.011).rgb;
  vec3 tileA = texture2D(uTile, xz / uTilePeriod).rgb;
  vec2 rot = vec2(xz.x * 0.8 - xz.y * 0.6, xz.x * 0.6 + xz.y * 0.8);
  vec3 tileB = texture2D(uTile, rot / (uTilePeriod * 2.7) + 0.37).rgb;
  float g = grain(xz * 0.21, 0.35);
  vec3 tile = mix(tileA, tileB, smoothstep(0.3, 0.7, n.g)) * (0.9 + 0.2 * n.b) * g;
  // Outside the frame: the ground's own grain, carrying the low-frequency colour of the picture's ground at
  // the nearest frame edge (the same distance band), easing toward the ground's mean colour farther round.
  vec3 low = ahead ? texture2D(uLow, clamp(uvRaw, 0.004, 0.996)).rgb : uTone;
  vec3 synth = max(tile + (mix(low, uTone, smoothstep(0.0, 0.45, outside)) - uTone), vec3(0.0));
  synth = mix(synth, uHaze, smoothstep(uHazeFrom, uHazeTo, length(xz)) * 0.85);
  // Inside the frame: the picture; under and behind a solid (and its rim), the ground filled from the ground around it.
  // (the fill carries the colour, the ground's own grain is laid over it so it is not a smooth patch)
  float hidden = smoothstep(0.35, 0.75, texture2D(uMasks, uv).a);
  vec3 under = max(fill * 0.9 + (tile - uTone) * 0.85, vec3(0.0));
  vec3 projected = mix(plate, under, hidden);
  // Backdrop paint that lands on the floor only from the painter's eye (sky, a wall, a distant painted view)
  // is exact there and gives way to the ground as the visitor walks away from that point.
  float away = smoothstep(0.25, 1.8, distance(cameraPosition, uEye));
  projected = mix(projected, synth, smoothstep(0.35, 0.75, m.r) * away);
  // The frame's outermost band (often a scan edge or canvas border) eases into the continuation.
  float inner = ahead ? innerEdge(uvRaw) : -1.0;
  gl_FragColor = vec4(mix(synth, projected, smoothstep(0.004, 0.02, inner)), 1.0);
  #include <colorspace_fragment>
}
`;

const SHELL_FRAGMENT = /* glsl */ `
${COMMON}
uniform vec3 uEye;
uniform sampler2D uPano;
uniform vec2 uPanoRange;
const float TAU = 6.28318530718;
void main() {
  vec3 q = plateUvw(vWorld);
  // Round the circle: the far layer continued by angle (see panorama.ts), seen from the painter's eye.
  vec3 d = normalize(vWorld - uEye);
  float phi = atan(d.x, -d.z);
  float theta = asin(clamp(d.y, -1.0, 1.0));
  vec2 pu = vec2(phi / TAU + 0.5, clamp((uPanoRange.x - theta) / (uPanoRange.x - uPanoRange.y), 0.001, 0.999));
  vec3 col = texture2D(uPano, pu).rgb * grain(pu * vec2(12.0, 3.0), 0.16);
  if (q.z > 0.02 && q.x >= 0.0 && q.x <= 1.0 && q.y >= 0.0 && q.y <= 1.0) {
    // Inside the frame: the picture where it shows the far layer, the filled far layer where a solid stood.
    vec2 uv = q.xy;
    float hidden = smoothstep(0.35, 0.75, texture2D(uMasks, uv).a);
    vec3 frame = mix(texture2D(uPlate, uv).rgb, texture2D(uFill, uv).rgb, hidden);
    col = mix(col, frame, smoothstep(0.004, 0.018, innerEdge(uv)));
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const MOTIF_VERTEX = /* glsl */ `
attribute vec3 aColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix) * normal);
  vWorld = world.xyz;
  vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const MOTIF_FRAGMENT = /* glsl */ `
uniform sampler2D uBrush;
uniform vec3 uLight;
uniform float uAmbient;
uniform vec3 uHaze;
uniform float uHazeFrom;
uniform float uHazeTo;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
void main() {
  vec3 nn = normalize(vNormal);
  float light = uAmbient + (1.0 - uAmbient) * max(dot(nn, uLight), 0.0) * 1.15;
  vec2 q = vWorld.xz * 0.45 + vec2(vWorld.y * 0.7, -vWorld.y * 0.3);
  float g = 1.0 + (texture2D(uBrush, q).r - 0.5) * 0.55;
  vec3 col = vColor * light * g;
  col = mix(col, uHaze, smoothstep(uHazeFrom, uHazeTo, length(vWorld.xz)) * 0.85);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

export interface Materials {
  near: THREE.ShaderMaterial;
  /** confirmed subject: NEAR shading, rendered double-sided so its closed rounded body shows no gap or cull */
  subject: THREE.ShaderMaterial;
  mid: THREE.ShaderMaterial;
  ground: THREE.ShaderMaterial;
  shell: THREE.ShaderMaterial;
  motif: THREE.ShaderMaterial;
  dispose(): void;
}

export interface Light {
  dir: [number, number, number];
  ambient: number;
}

export interface MaterialOptions {
  view: View;
  eye: THREE.Vector3;
  plateVP: THREE.Matrix4;
  tilePeriod: number;
  hazeFrom: number;
  hazeTo: number;
  /** measured key light; anything missing or not finite falls back to a soft frontal light */
  light?: Partial<Light> | null;
}

export const DEFAULT_LIGHT: Light = { dir: [0.25, 0.75, 0.6], ambient: 0.62 };

/** A usable light whatever the analysis produced (no estimate, a worker fallback, a partial object). */
export function safeLight(light: Partial<Light> | null | undefined): Light {
  const dir = light?.dir;
  const ok = Array.isArray(dir) && dir.length === 3 && dir.every((v) => typeof v === 'number' && Number.isFinite(v)) && Math.hypot(dir[0], dir[1], dir[2]) > 1e-3;
  const v = ok ? (dir as [number, number, number]) : DEFAULT_LIGHT.dir;
  const len = Math.hypot(v[0], v[1], v[2]);
  const ambient = typeof light?.ambient === 'number' && Number.isFinite(light.ambient) ? Math.min(0.95, Math.max(0.2, light.ambient)) : DEFAULT_LIGHT.ambient;
  return { dir: [v[0] / len, v[1] / len, v[2] / len], ambient };
}

export function makeMaterials(paint: Paint, o: MaterialOptions): Materials {
  const light = safeLight(o.light);
  const shared = {
    uPlateVP: { value: o.plateVP },
    uPlate: { value: paint.plate },
    uMasks: { value: paint.masks },
    uBrush: { value: paint.brush },
    uAspect: { value: o.view.aspect },
    uInset: { value: new THREE.Vector4(...paint.inset) },
    uLight: { value: new THREE.Vector3(...light.dir) },
    uAmbient: { value: light.ambient },
  };
  const make = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, extra: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial =>
    new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms: { ...shared, ...uniforms }, fog: false, ...extra });

  const near = make(MASS_FRAGMENT, { uFill: { value: paint.midFill }, uSoft: { value: paint.objSoft } }, { defines: { TIER_NEAR: 1 } });
  const subject = make(MASS_FRAGMENT, { uFill: { value: paint.midFill }, uSoft: { value: paint.objSoft }, uEye: { value: o.eye } }, { defines: { TIER_NEAR: 1, SUBJECT: 1 }, side: THREE.DoubleSide });
  const mid = make(MASS_FRAGMENT, { uFill: { value: paint.midFill }, uSoft: { value: paint.objSoft } });
  const haze = {
    uHaze: { value: paint.haze },
    uHazeFrom: { value: o.hazeFrom },
    uHazeTo: { value: o.hazeTo },
  };
  const ground = make(GROUND_FRAGMENT, {
    uFill: { value: paint.groundFill },
    uSoft: { value: paint.objSoft },
    uTile: { value: paint.tile },
    uLow: { value: paint.groundLow },
    uTone: { value: paint.groundTone },
    uEye: { value: o.eye },
    uTilePeriod: { value: o.tilePeriod },
    ...haze,
  });
  const shell = make(
    SHELL_FRAGMENT,
    {
      uFill: { value: paint.farFill },
      uSoft: { value: paint.objSoft },
      uEye: { value: o.eye },
      uPano: { value: paint.pano },
      uPanoRange: { value: new THREE.Vector2(...paint.panoRange) },
    },
    { side: THREE.BackSide },
  );
  const motif = new THREE.ShaderMaterial({
    vertexShader: MOTIF_VERTEX,
    fragmentShader: MOTIF_FRAGMENT,
    uniforms: { uBrush: shared.uBrush, uLight: shared.uLight, uAmbient: shared.uAmbient, ...haze },
    fog: false,
  });
  const all = [near, subject, mid, ground, shell, motif];
  return {
    near,
    subject,
    mid,
    ground,
    shell,
    motif,
    dispose() {
      for (const material of all) material.dispose();
    },
  };
}

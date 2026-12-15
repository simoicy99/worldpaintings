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
uniform vec3 uEye;
void main() {
  vec3 pw = plateUvw(vWorld);
  vec2 uv = clamp(pw.xy, 0.0, 1.0);
  // Past the frame's rectangle (seen from the eye) the plate would streak its clamped edge down the solid: there the
  // paint gives way to the picture's own fill. Fully inside the frame, and at the eye, nothing changes.
  float spill = pw.z > 0.02 ? max(max(-pw.x, pw.x - 1.0), max(-pw.y, pw.y - 1.0)) : 10.0;
  float fade = smoothstep(0.0, 0.3, spill);
  float far = smoothstep(0.3, 2.2, distance(cameraPosition, uEye));
  vec3 m = texture2D(uMasks, uv).rgb;
  vec3 plate = texture2D(uPlate, uv).rgb;
  vec3 fill = texture2D(uFill, uv).rgb;
  vec3 soft = texture2D(uSoft, uv).rgb;
  float g = grain(uv * vec2(uAspect, 1.0) * 5.0, 0.5);
  // Brush grain laid in world space, so the sides of a solid away from the eye carry paint, not a dark vertical stretch.
  float wg = 1.0 + (texture2D(uBrush, vec2(vWorld.x + vWorld.z * 0.6, vWorld.y * 1.3 - vWorld.z * 0.2) * 0.23).r - 0.5) * 0.4;
  float foot = 1.0 - smoothstep(0.0, 1.2, vWorld.y);
#ifdef TIER_NEAR
  if (m.b < 0.5) discard;
  vec3 front = plate;
#else
  if (m.g < 0.5) discard;
  vec3 front = m.b >= 0.5 ? fill * (0.9 * g) : plate;
#endif
  front = mix(front, fill * (0.9 * g), fade);
  vec3 side = soft * vShade * g * lit(vNormal);
  side = mix(side, side * wg, far);
  side = mix(side, fill * (0.9 * wg), foot * far * 0.6);
  vec3 col = vSide < 0.5 ? front : side;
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
#ifdef STUDY_TERRAIN
// Brush values sit in a narrow band around mid grey: stretch them so the patches carry a real range.
float wideRange(float v) {
  return clamp((v - 0.5) * 2.2 + 0.5, 0.0, 1.0);
}
#endif
void main() {
#ifdef STUDY_TERRAIN
  // Study ground: only the ground's own synthesis. No projected picture, no fill, and no clamped edge colour,
  // so no streaks from the frame's edges; close-up grain and the world brush tile carry the texture.
  vec2 sxz = vWorld.xz;
  vec3 sn = texture2D(uBrush, sxz * 0.011).rgb;
  // Three samplings of the one tile: plain, turned by a slow angle field, and jittered per patch, so the repeat never locks to a grid.
  float sa = (sn.b - 0.5) * 1.2;
  mat2 spin = mat2(cos(sa), -sin(sa), sin(sa), cos(sa));
  vec3 sA = texture2D(uTile, sxz / uTilePeriod).rgb;
  vec2 srot = vec2(sxz.x * 0.8 - sxz.y * 0.6, sxz.x * 0.6 + sxz.y * 0.8);
  vec3 sB = texture2D(uTile, srot / (uTilePeriod * 2.7) + 0.37).rgb;
  vec3 sC = texture2D(uTile, spin * sxz / (uTilePeriod * 1.7) + (sn.rg - 0.5) * 0.8 + 0.61).rgb;
  vec3 stile = mix(sA, sB, smoothstep(0.3, 0.7, sn.g));
  stile = mix(stile, sC, smoothstep(0.4, 0.6, sn.r) * 0.6);
  float sg = grain(sxz * 0.21, 0.35);
  stile *= (0.9 + 0.2 * sn.b) * sg;
  // Value deviation eased to 0.65 so high-contrast works keep their darks; chroma deviation eased less (0.8) so colour holds.
  vec3 sdev = stile - uTone;
  float sl = dot(sdev, vec3(0.299, 0.587, 0.114));
  vec3 pig = clamp(uTone + vec3(sl) * 0.65 + (sdev - vec3(sl)) * 0.8, vec3(0.0), vec3(1.0));
  // Gentle low-frequency patches over the whole floor, then the finer grain on top.
  float sbroad = (wideRange(sn.r) - 0.5) * 0.3;
  float sfine = wideRange(texture2D(uBrush, sxz * 3.1 + vec2(vWorld.y * 0.5)).r) - 0.5;
  float sstreak = wideRange(texture2D(uBrush, vec2(sxz.x + sxz.y * 0.6, vWorld.y * 0.8 - sxz.y * 0.3) * 0.7).r) - 0.5;
  pig *= 1.0 + sbroad + sfine * 0.1 + sstreak * 0.08;
  // Atmospheric falloff: haze keeps building with distance rather than stopping at the haze band's edges.
  float dist = length(sxz);
  float air = max(smoothstep(uHazeFrom, uHazeTo, dist), (1.0 - exp(-dist * 0.02)) * 0.7);
  pig = mix(pig, uHaze, air * 0.85);
  gl_FragColor = vec4(clamp(pig, vec3(0.0), vec3(1.0)), 1.0);
  #include <colorspace_fragment>
  return;
#endif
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
  // Beyond the plate the tile's contrast is eased toward the ground's mean, and the result stays within the paint's range.
  float beyond = smoothstep(0.0, 0.05, outside);
  vec3 tileT = uTone + (tile - uTone) * mix(1.0, 0.55, beyond);
  vec3 synth = clamp(tileT + (mix(low, uTone, smoothstep(0.0, 0.45, outside)) - uTone), vec3(0.0), vec3(1.0));
  synth = mix(synth, uHaze, smoothstep(uHazeFrom, uHazeTo, length(xz)) * 0.85);
  // Away from the painter's eye the ground carries world-space brush grain, so no dark vertical stretch shows beneath masses.
  float farG = smoothstep(0.3, 2.2, distance(cameraPosition, uEye));
  synth *= 1.0 + (texture2D(uBrush, vec2(xz.x + xz.y * 0.5, xz.y * 0.7 - vWorld.y) * 0.19).r - 0.5) * 0.3 * farG;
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
#ifdef STUDY_TERRAIN
uniform vec3 uZenith;
uniform vec3 uHaze;
// Brush values sit in a narrow band around mid grey: stretch them so wisps and banks carry a real range.
float wideRange(float v) {
  return clamp((v - 0.5) * 2.2 + 0.5, 0.0, 1.0);
}
// The brush texture projected along the three axes and blended by the direction: seamless across the wrap and at the
// poles, with no uv to stretch into streaks.
float skyNoise(vec3 p, vec3 w) {
  return texture2D(uBrush, p.xy).r * w.z + texture2D(uBrush, p.yz + 0.37).r * w.x + texture2D(uBrush, p.zx + 0.71).r * w.y;
}
// Hashed lattice value noise: no texture reads, so the cloud masses have no tile to repeat.
float hash3(vec3 p) {
  vec3 q = fract(p * 0.1031);
  q += dot(q, q.zyx + 31.32);
  return fract((q.x + q.y) * q.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec4 k = vec4(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)));
  vec4 m = vec4(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)));
  vec4 bl = mix(k, m, f.z);
  return mix(mix(bl.x, bl.y, f.x), mix(bl.z, bl.w, f.x), f.y);
}
// Cloud density over the dome: broad clusters, a mid octave and a fine one, stretched from their narrow mean band.
float cloudField(vec3 d) {
  float c = vnoise(d * 2.2 + vec3(3.1, 0.0, 1.7)) * 0.5 + vnoise(d * 5.4 + vec3(7.3, 2.0, 4.1)) * 0.3;
  c += vnoise(d * 11.0 + vec3(1.9, 5.5, 9.2)) * 0.2;
  return clamp(0.5 + (c - 0.5) * 2.5, 0.0, 1.0);
}
// A painted dome from the view direction alone: scene haze at the horizon rising to the zenith, the panorama's average
// pigment as a light tint, low cloud banks with sunlit upper edges and cooler undersides, fine directional wisps, and a
// faint glow toward the key light. Clouds swing as far as the source's own luminance spread allows and fade in the dark.
vec3 studySky(vec3 d) {
  vec3 w = pow(abs(d), vec3(4.0));
  w /= w.x + w.y + w.z;
  vec3 lw = vec3(0.299, 0.587, 0.114);
  vec3 pig = texture2D(uPano, vec2(0.5), 6.0).rgb;
  // The source's level sets the day and night dampening; its spread (mean against a finer mip) sets the cloud swing.
  float level = dot(pig, lw);
  float spread = abs(level - dot(texture2D(uPano, vec2(0.5), 2.0).rgb, lw));
  float busy = smoothstep(0.01, 0.12, spread);
  float day = smoothstep(0.12, 0.4, level);
  vec3 pale = mix(uHaze, pig, 0.2);
  vec3 base = mix(pale, mix(uZenith, pig, 0.1), smoothstep(0.0, 0.9, d.y));
  // Banks live in the low elevations (about 0.01 to 0.4 radians), dimmed in the dark and under a flat overcast.
  float band = smoothstep(0.0, 0.02, d.y) * (1.0 - smoothstep(0.3, 0.6, d.y));
  float amp = band * mix(0.35, 1.0, day) * mix(0.45, 1.0, busy);
  float c = cloudField(d) * 0.8 + wideRange(skyNoise(d * 1.4, w)) * 0.2;
  float sunward = cloudField(d + uLight * 0.12);
  float mass = smoothstep(0.5, 0.7, c) * amp;
  // Thin toward the key light means a sunlit edge; the far side of a cloud falls into a cooler, slightly darker tone.
  float lit = clamp(0.5 + (c - sunward) * 3.0, 0.0, 1.0);
  float swing = mix(0.03, 0.16, busy) * day;
  vec3 sunlit = min(base + swing, vec3(1.0));
  vec3 under = max(base * vec3(0.94, 0.97, 1.0) - swing * 0.6, vec3(0.0));
  vec3 cloud = mix(under, sunlit, lit);
  float wisp = wideRange(skyNoise(d * vec3(0.8, 4.5, 0.8), w));
  float streak = smoothstep(0.55, 0.85, wisp) * smoothstep(0.0, 0.3, d.y) * amp;
  vec3 col = mix(base, base * 0.93, streak * (1.0 - mass) * 0.5);
  col = mix(col, cloud, mass * 0.85);
  vec3 bright = min(base * 1.1 + 0.04, vec3(1.0));
  col = mix(col, bright, pow(max(dot(d, uLight), 0.0), 6.0) * 0.25);
  col *= 1.0 + (wisp - 0.5) * 0.05;
  return clamp(col, 0.0, 1.0);
}
#endif
const float TAU = 6.28318530718;
void main() {
#ifdef STUDY_TERRAIN
  // Study: the sky is synthesised from the view direction only, so no panorama or picture lookup can smear it.
  gl_FragColor = vec4(studySky(normalize(vWorld - uEye)), 1.0);
  #include <colorspace_fragment>
  return;
#endif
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
uniform sampler2D uTile;
uniform vec3 uLight;
uniform float uAmbient;
uniform vec3 uTone;
uniform float uTilePeriod;
uniform vec3 uHaze;
uniform float uHazeFrom;
uniform float uHazeTo;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec3 vColor;
void main() {
  vec3 nn = normalize(vNormal);
  float facing = max(dot(nn, uLight), 0.0);
  float light = uAmbient + (1.0 - uAmbient) * facing * 1.15;
  // World-locked, two scales of the ground's own tile: only its muted deviation from the ground mean is used,
  // as pigment value and chroma, never as a picture.
  vec2 xz = vWorld.xz;
  vec3 tA = texture2D(uTile, xz / uTilePeriod).rgb;
  vec3 tB = texture2D(uTile, (xz * 0.5 + vec2(vWorld.y * 0.4, -vWorld.y * 0.2)) / (uTilePeriod * 2.7) + 0.21).rgb;
  vec3 dev = (mix(tA, tB, 0.5) - uTone) * 0.35;
  // Directional brush grain at two world scales, fixed in world space (no time term, so no shimmer).
  float streak = texture2D(uBrush, vec2(xz.x + xz.y * 0.6, vWorld.y * 0.8 - xz.y * 0.3) * 0.9).r - 0.5;
  float fine = texture2D(uBrush, xz * 2.3 + vec2(vWorld.y * 0.5)).r - 0.5;
  // Pigment: value follows the tile's luminosity, saturation follows its warm/cool deviation.
  float lum = dot(dev, vec3(0.299, 0.587, 0.114));
  float sat = clamp(1.0 + (dev.r - dev.b) * 2.0, 0.85, 1.15);
  float baseL = dot(vColor, vec3(0.299, 0.587, 0.114));
  vec3 col = mix(vec3(baseL), vColor, sat);
  col *= (1.0 + lum * 1.2) * (1.0 + streak * 0.22 + fine * 0.12);
  // Occlusion at the base by world height; it lifts toward the top rather than flattening the form to black.
  float ao = mix(0.72, 1.0, smoothstep(0.0, 0.9, vWorld.y));
  col *= light * ao;
  // A soft highlight on the forms that face the light.
  col = mix(col, vec3(1.0), smoothstep(0.8, 1.0, facing) * 0.08);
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
  /** study terrain: ground and shell show only synthesis and a haze gradient, never the projected picture. Default false. */
  studyTerrain?: boolean;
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
  const study = o.studyTerrain === true;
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

  const near = make(MASS_FRAGMENT, { uFill: { value: paint.midFill }, uSoft: { value: paint.objSoft }, uEye: { value: o.eye } }, { defines: { TIER_NEAR: 1 } });
  const subject = make(MASS_FRAGMENT, { uFill: { value: paint.midFill }, uSoft: { value: paint.objSoft }, uEye: { value: o.eye } }, { defines: { TIER_NEAR: 1, SUBJECT: 1 }, side: THREE.DoubleSide });
  const mid = make(MASS_FRAGMENT, { uFill: { value: paint.midFill }, uSoft: { value: paint.objSoft }, uEye: { value: o.eye } });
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
  }, study ? { defines: { STUDY_TERRAIN: 1 } } : undefined);
  const shell = make(
    SHELL_FRAGMENT,
    {
      uFill: { value: paint.farFill },
      uSoft: { value: paint.objSoft },
      uEye: { value: o.eye },
      uPano: { value: paint.pano },
      uPanoRange: { value: new THREE.Vector2(...paint.panoRange) },
      ...(study ? { uZenith: { value: paint.zenith }, uHaze: { value: paint.haze } } : {}),
    },
    { side: THREE.BackSide, ...(study ? { defines: { STUDY_TERRAIN: 1 } } : {}) },
  );
  const motif = new THREE.ShaderMaterial({
    vertexShader: MOTIF_VERTEX,
    fragmentShader: MOTIF_FRAGMENT,
    uniforms: {
      uBrush: shared.uBrush,
      uLight: shared.uLight,
      uAmbient: shared.uAmbient,
      uTile: { value: paint.tile },
      uTone: { value: paint.groundTone },
      uTilePeriod: { value: o.tilePeriod },
      ...haze,
    },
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

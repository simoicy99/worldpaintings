import * as THREE from 'three';
import { STREAM } from './terrain';

/**
 * The close as Constable lays it, in world space.
 *
 * The shared terrain carries the cleaned canvas projected from the easel. From the easel that is
 * the painting; once the visitor walks off, the same paint seen across its projection rays is
 * stretched into long radial smears (the cattle lawn at the stream, the erased elm's column laid
 * out over the meadow as a pale wedge, the meadow's own horizon row smeared down the far side of
 * the crest). Here the canvas paint is trusted only where the walker's view of it agrees with the
 * easel's: the plate's texel footprint per screen radian, in its least resolved direction, against
 * the easel's own (`trust`). Everywhere else the ground is a meadow painted at its true scale:
 * cloud-shadow bands over olive and ochre grass, horizontal strokes, Constable's broken-light
 * flecks, wet earth down the stream banks. Where the canvas is trusted its low colour leads, so the
 * two meet without a seam.
 */

/** Painted meadow colours of the canvas (sampled from the lawn beyond the stream). */
const MEADOW = ['#2e3122', '#40432c', '#565a37', '#7a7649', '#958b5e', '#cfc7a2'];
const BANK = '#3a3221';

/** GLSL shared by the terrain patch and the stream (needs atNoise/atHash/atFbm). */
export const SAL_TRUST_GLSL = /* glsl */ `
// how far the projected canvas can be trusted from this camera: 1 where the plate's texels per
// screen radian (least resolved direction) and their anisotropy match the easel's own view
float salTrust(vec2 uv, vec2 texSize, float tanV, vec3 w) {
  vec2 jx = dFdx(uv) * texSize;
  vec2 jy = dFdy(uv) * texSize;
  float S = dot(jx, jx) + dot(jy, jy);
  float D = abs(jx.x * jy.y - jx.y * jy.x);
  float root = sqrt(max(0.0, S * S - 4.0 * D * D));
  float smin = sqrt(max(0.0, 0.5 * (S - root)));
  float smax = sqrt(max(1e-12, 0.5 * (S + root)));
  vec3 dir = normalize(w - cameraPosition);
  float pix = sqrt(length(dFdx(dir)) * length(dFdy(dir)));
  float q = smin / max(pix, 1e-7) / (texSize.y / (2.0 * tanV));
  float an = smax / max(smin, 1e-6);
  return smoothstep(0.55, 0.9, q) * (1.0 - smoothstep(1.5, 2.4, an));
}
`;

const MEADOW_GLSL = /* glsl */ `
uniform vec3 uSalM[6];
uniform vec3 uSalBank;
uniform vec3 uSalStream[${STREAM.length}];
float salStreamD(vec2 p, out float hw) {
  float best = 1e9;
  hw = 1.0;
  for (int i = 0; i < ${STREAM.length - 1}; i++) {
    vec3 a = uSalStream[i];
    vec3 b = uSalStream[i + 1];
    vec2 e = b.xy - a.xy;
    float t = clamp(dot(p - a.xy, e) / dot(e, e), 0.0, 1.0);
    float d = length(a.xy + e * t - p);
    if (d < best) { best = d; hw = mix(a.z, b.z, t); }
  }
  return best;
}
// meadow paint at world xz; low: the canvas's own low colour here, lw: how far it is trusted
vec3 salMeadow(vec2 xz, vec3 low, float lw) {
  vec2 f = fwidth(xz);
  float fp = max(f.x, f.y);
  // cloud shadow drifting over the close in broad bands laid across the view
  float sun = atFbm(vec3(xz.x * 0.011, 3.1, xz.y * 0.024)) + 0.16 * (atNoise(vec3(xz * 0.07, 5.2)) - 0.5);
  sun = smoothstep(0.4, 0.62, sun);
  float hue = atNoise(vec3(xz * 0.032, 9.4));
  vec3 shade = mix(uSalM[1], uSalM[0], 0.55 * atNoise(vec3(xz * 0.13, 1.3)));
  vec3 lit = mix(uSalM[3], uSalM[4], smoothstep(0.45, 0.8, hue));
  vec3 c = mix(shade, mix(uSalM[2], lit, 0.7), sun);
  // wet earth and rank grass down the stream banks
  float hw;
  float sd = salStreamD(xz, hw);
  float bank = 1.0 - smoothstep(hw * 1.05, hw * 1.05 + 1.6, sd + 0.5 * (atNoise(vec3(xz * 1.7, 6.6)) - 0.5));
  c = mix(c, uSalBank, bank * 0.8);
  // where the canvas is trusted its own low colour leads
  c = mix(c, low, lw);
  // tussock patches and mown swathes at walking scale, still legible across the close
  float a0 = 1.0 - smoothstep(1.2, 4.0, fp);
  float p0 = smoothstep(0.38, 0.62, atNoise(vec3(xz.x * 0.16 + 0.05 * xz.y, xz.y * 0.42, 8.1)));
  float p1 = smoothstep(0.4, 0.6, atNoise(vec3(xz.x * 0.55, xz.y * 1.5, 3.3))) * (1.0 - smoothstep(0.4, 1.4, fp));
  c *= mix(1.0, mix(0.78, 1.16, p0) * mix(0.9, 1.1, p1), a0);
  // brush strokes laid across with soft-edged dabs: lighter and darker loaded strokes, a fine bristle grain
  float a1 = 1.0 - smoothstep(0.12, 0.4, fp);
  float a2 = 1.0 - smoothstep(0.025, 0.09, fp);
  float n1 = atNoise(vec3(xz.x * 1.2 + 0.35 * xz.y, xz.y * 4.0, 2.0));
  float n2 = atNoise(vec3(xz.x * 1.9 - 0.3 * xz.y, xz.y * 6.0, 11.0));
  float s2 = atNoise(vec3(xz.x * 4.3 - 0.6 * xz.y, xz.y * 13.0, 7.0)) - 0.5;
  vec3 light = mix(c * 1.3, uSalM[4], 0.3);
  c = mix(c, light, smoothstep(0.56, 0.68, n1) * 0.6 * a1);
  c = mix(c, c * 0.68, smoothstep(0.6, 0.72, n2) * 0.55 * a1);
  c *= 1.0 + 0.36 * s2 * a2;
  // dabs of the other green / ochre at stroke scale
  float dabK = smoothstep(0.64, 0.8, atNoise(vec3(xz.x * 0.85, xz.y * 2.7, 4.4))) * a1 * (1.0 - bank);
  c = mix(c, hue > 0.5 ? uSalM[4] : uSalM[1], 0.3 * dabK);
  // broken-light flecks: small cream dabs, mostly where the sun is on the grass
  vec2 g = vec2(xz.x / 0.5, xz.y / 0.24);
  vec2 cell = floor(g);
  float h = atHash(vec3(cell, 3.7));
  vec2 fr = fract(g) - 0.5 - (vec2(atHash(vec3(cell, 1.1)), atHash(vec3(cell, 2.2))) - 0.5) * 0.5;
  float fleck = (1.0 - smoothstep(0.1, 0.26, length(fr * vec2(1.0, 1.7)))) * step(0.962 - 0.045 * sun, h) * a2 * (1.0 - bank);
  c = mix(c, uSalM[5] * mix(0.8, 1.0, sun), fleck * 0.7);
  return c;
}
`;

function linear(hex: string): THREE.Color {
  return new THREE.Color(hex);
}

/**
 * Repaints the shared terrain of this world (its own material instance, after the atelier has
 * built it). Returns false, leaving the terrain untouched, if the shell's ground shader is not
 * the one this patch was written against.
 */
export function paintLawn(root: THREE.Object3D): boolean {
  const terrain = root.getObjectByName('atelier:terrain') as THREE.Mesh | undefined;
  const mat = terrain?.material as THREE.ShaderMaterial | undefined;
  if (!mat || !(mat as THREE.ShaderMaterial).isShaderMaterial) return false;
  let src = mat.fragmentShader;
  const edits: Array<[string, string]> = [
    ['vec3 ground(vec3 c) {\n', `${SAL_TRUST_GLSL}\n${MEADOW_GLSL}\nvec3 ground(vec3 c) {\n  float salW = salTrust(atUV(vec3(c.xy, max(abs(c.z), 0.05))), vec2(textureSize(uPlate, 0)), uTan.y, vW);\n`],
    ['vec3 col = low * mix(ratio, vec3(1.0), far);', 'vec3 col = salMeadow(vW.xz, low, salW * (1.0 - k) * (behind ? 0.0 : 1.0));'],
    ['col = mix(col, plate, wf);', 'col = mix(col, plate, wf * salW);'],
    ['smoothstep(0.22, 0.42, rr), rim * rim)', 'smoothstep(0.22, 0.42, rr) * salW, rim * rim)'],
  ];
  for (const [from, to] of edits) {
    if (src.split(from).length !== 2) {
      console.warn(`salisbury: terrain shader patch did not apply (${from.trim()})`);
      return false;
    }
    src = src.replace(from, to);
  }
  mat.fragmentShader = src;
  mat.uniforms.uSalM = { value: MEADOW.map(linear) };
  mat.uniforms.uSalBank = { value: linear(BANK) };
  mat.uniforms.uSalStream = { value: STREAM.map(([x, z, w]) => new THREE.Vector3(x, z, w)) };
  mat.needsUpdate = true;
  return true;
}

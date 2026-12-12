import * as THREE from 'three';

/**
 * Cole's bark for the storm tree, laid in world space along the grain, for every side the canvas
 * does not show: wet umber bark split by dark furrows, grey-green lichen in scabs, moss on the side
 * away from the returning sun, and ochre where the weather has stripped it. The painted front of a
 * relief is untouched (it stays the original from the painter's eye); only its closed sides and
 * back, and the modelled limbs behind it, take this paint instead of one flat mean colour.
 */

const C = (hex: string) => new THREE.Color(hex);

const BARK_GLSL = /* glsl */ `
uniform vec3 uOxBark;
uniform vec3 uOxFurrow;
uniform vec3 uOxLichen;
uniform vec3 uOxMoss;
uniform vec3 uOxOchre;
uniform vec3 uOxSun;
float oxH(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float oxN(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(oxH(i), oxH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(oxH(i + vec3(0.0, 1.0, 0.0)), oxH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(oxH(i + vec3(0.0, 0.0, 1.0)), oxH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(oxH(i + vec3(0.0, 1.0, 1.0)), oxH(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}
// w: world point, ax: grain direction, n: world normal
vec3 oxBark(vec3 w, vec3 ax, vec3 n) {
  ax = normalize(ax + vec3(1e-4));
  vec3 t1 = normalize(cross(ax, abs(ax.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
  vec3 t2 = cross(ax, t1);
  vec3 q = vec3(dot(w, t1), dot(w, ax), dot(w, t2));
  // long plates between furrows, broken along their length
  float plate = oxN(vec3(q.x * 13.0, q.y * 1.1, q.z * 13.0)) * 0.6 + oxN(vec3(q.x * 31.0, q.y * 2.7, q.z * 31.0) + 5.0) * 0.4;
  float tone = oxN(w * 1.9 + 3.0);
  vec3 c = uOxBark * mix(0.8, 1.35, tone);
  // stripped, weathered wood in long ochre streaks
  float strip = smoothstep(0.6, 0.78, oxN(vec3(q.x * 4.0, q.y * 0.45, q.z * 4.0) + 11.0));
  c = mix(c, uOxOchre * mix(0.8, 1.15, oxN(w * 17.0)), strip * 0.6);
  // moss on the side away from the sun and on upper faces, in soft drifts
  float away = clamp(-dot(n, uOxSun), 0.0, 1.0);
  float moss = smoothstep(0.5, 0.78, oxN(w * 2.3 + 19.0) * 0.6 + 0.3 * away + 0.22 * max(n.y, 0.0) + 0.12 * oxN(w * 9.0));
  c = mix(c, uOxMoss * mix(0.75, 1.25, oxN(w * 21.0 + 1.0)), moss * 0.8);
  // scabs of grey lichen
  float lichen = smoothstep(0.6, 0.76, oxN(w * 4.7 + 7.0) * 0.65 + oxN(w * 15.0 + 2.0) * 0.35);
  c = mix(c, uOxLichen * mix(0.75, 1.05, oxN(w * 37.0)), lichen * 0.45);
  // the furrows: dark, and darkest where deep
  c = mix(uOxFurrow, c, smoothstep(0.36, 0.56, plate));
  return c;
}
`;

function barkUniforms(sun: THREE.Vector3): Record<string, THREE.IUniform> {
  return {
    uOxBark: { value: C('#4b3d29') },
    uOxFurrow: { value: C('#1e1a12') },
    uOxLichen: { value: C('#7f806a') },
    uOxMoss: { value: C('#566126') },
    uOxOchre: { value: C('#8f6a38') },
    uOxSun: { value: sun.clone().normalize() },
  };
}

/**
 * Paints the closed sides and back of a relief volume (the meshes under `group`) with bark laid
 * along `axis`. `amount` (0..1) of the side paint is bark; the rest keeps the relief's own colour.
 */
export function barkRelief(group: THREE.Object3D, axis: THREE.Vector3, sun: THREE.Vector3, amount = 0.85): void {
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !o.name.endsWith(':volume')) return;
    const m = mesh.material as THREE.MeshStandardMaterial;
    const prev = m.onBeforeCompile;
    const uniforms = { ...barkUniforms(sun), uOxAxis: { value: axis.clone().normalize() }, uOxMix: { value: amount } };
    m.onBeforeCompile = (shader, renderer) => {
      prev.call(m, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      const side = 'vec3 atSide = mix(diffuseColor.rgb, uOwn, 0.6) * atGrain();';
      if (!shader.fragmentShader.includes(side)) {
        console.warn('oxbow: relief side paint not found, bark left off');
        return;
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('varying float vAtPaint;', `varying float vAtPaint;\nuniform vec3 uOxAxis;\nuniform float uOxMix;\n${BARK_GLSL}`)
        .replace(side, 'vec3 atSide = mix(mix(diffuseColor.rgb, uOwn, 0.6), oxBark(vAtW, uOxAxis, normalize(vAtN)), uOxMix) * atGrain();');
    };
    m.customProgramCacheKey = () => 'oxbow-relief-bark';
    m.needsUpdate = true;
  });
}

/**
 * A vertex-coloured kit material whose limbs (geometry with an `axis` attribute, wood.ts limb())
 * take the bark over their modelled tones. Torn, pale-orange wood keeps its colour and gets only the
 * split fibres.
 */
export function barkMaterial(m: THREE.MeshStandardMaterial, sun: THREE.Vector3): THREE.MeshStandardMaterial {
  const prev = m.onBeforeCompile;
  const uniforms = barkUniforms(sun);
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 axis;\nvarying vec3 vOxAxis;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOxAxis = mat3(modelMatrix) * axis;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vOxAxis;\n${BARK_GLSL}`)
      .replace(
        'diffuseColor.rgb *= atGrain();',
        `{
          vec3 v = diffuseColor.rgb;
          float torn = smoothstep(0.1, 0.24, v.r - v.b);
          vec3 b = oxBark(vAtW, vOxAxis, normalize(vAtN));
          // keep the modelled light and dark (underside shade, upper moss) as a tone on the bark
          float lv = dot(v, vec3(0.3, 0.59, 0.11)) / 0.05;
          b *= clamp(mix(1.0, lv, 0.35), 0.55, 1.4);
          float fibre = oxN(vec3(dot(vAtW, normalize(cross(vOxAxis + vec3(1e-4), vec3(0.0, 1.0, 0.0)) + vec3(1e-4))) * 60.0, dot(vAtW, normalize(vOxAxis + vec3(1e-4))) * 3.0, 0.5));
          vec3 t = v * mix(0.7, 1.12, fibre);
          diffuseColor.rgb = mix(b, t, torn);
        }
        diffuseColor.rgb *= atGrain();`,
      );
  };
  m.customProgramCacheKey = () => 'oxbow-kit-bark';
  return m;
}

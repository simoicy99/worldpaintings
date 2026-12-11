import * as THREE from 'three';

/** Value noise and fbm in GLSL, shared by the island's stone and sky shaders. */
export const NOISE_GLSL = /* glsl */ `
float idHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float idNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(idHash(i), idHash(i + vec3(1, 0, 0)), f.x), mix(idHash(i + vec3(0, 1, 0)), idHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(idHash(i + vec3(0, 0, 1)), idHash(i + vec3(1, 0, 1)), f.x), mix(idHash(i + vec3(0, 1, 1)), idHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
float idFbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * idNoise(p);
    p = p * 2.03 + vec3(7.1, 3.3, 5.9);
    a *= 0.5;
  }
  return s;
}
`;

/**
 * Painted-pigment weathering for the islet's stone, in world space on top of the kit's brush
 * grain (the kit program already supplies vAtW / vAtN): mottled ochre and grey-olive patches,
 * vertical tool and weathering streaks, pitting, a darker stained foot where the water wets it,
 * and a dry, warmer top where the low light lands. Mean brightness stays near 1: the stone stays
 * dim, it only stops being one flat brown.
 */
export function weatherStone(mat: THREE.MeshStandardMaterial, strength = 1): THREE.MeshStandardMaterial {
  const prior = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prior.call(mat, shader, renderer);
    shader.uniforms.uWeather = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uWeather;\n${NOISE_GLSL}`)
      .replace(
        'diffuseColor.rgb *= atGrain();',
        /* glsl */ `diffuseColor.rgb *= atGrain();
        {
          vec3 wn = normalize(vAtN);
          vec3 P = vAtW;
          float vert = 1.0 - smoothstep(0.35, 0.8, abs(wn.y));
          // along-face coordinate for the streaks (faces run along x or z)
          float along = abs(wn.x) > abs(wn.z) ? P.z : P.x;
          // broad mottling: ochre against cool olive-grey
          float m1 = idFbm(P * 0.55);
          float m2 = idFbm(P * 2.1 + 3.7);
          vec3 warm = vec3(1.14, 1.0, 0.8);
          vec3 cool = vec3(0.86, 0.93, 0.95);
          vec3 tint = mix(cool, warm, smoothstep(0.3, 0.7, m1));
          float lum = 0.78 + 0.5 * m2;
          // vertical tool marks / rain streaks: narrow in the face, long in height
          float st = idNoise(vec3(along * 11.0, P.y * 0.9, 0.5 + floor(along * 11.0) * 0.17));
          float streak = smoothstep(0.66, 0.92, st);
          float st2 = idNoise(vec3(along * 3.0 + 9.0, P.y * 0.35, 2.0));
          float lightStreak = smoothstep(0.62, 0.9, st2);
          // pitting
          float pit = smoothstep(0.7, 0.9, idNoise(P * 9.0));
          float k = vert;
          lum *= 1.0 - 0.34 * streak * k * uWeather - 0.12 * pit * uWeather + 0.16 * lightStreak * k * uWeather;
          // wet stained foot, irregular line near the water
          float wet = 1.0 - smoothstep(0.1, 0.6 + 0.35 * idNoise(P * 1.3), P.y);
          vec3 wetTint = vec3(0.62, 0.72, 0.85);
          // dry warm top where the low light lands
          float top = smoothstep(0.55, 0.95, wn.y);
          tint = mix(tint, vec3(1.12, 1.03, 0.86), top * 0.5);
          diffuseColor.rgb *= mix(vec3(1.0), tint * lum, uWeather);
          diffuseColor.rgb *= mix(vec3(1.0), wetTint * 0.8, wet * 0.75 * uWeather);
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'atelier-kit-island-stone';
  return mat;
}

/**
 * Weathers a merged vertex-coloured mesh: every vertex is nudged by a position-only noise so
 * block corners are no longer a ruler's edge and slab tops are a little uneven. A function of
 * position alone, so duplicated corners stay welded.
 */
export function roughenGeometry(geo: THREE.BufferGeometry, amp: number, minY = 0.05): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const h = (x: number, y: number, z: number, s: number): number => {
    const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + s) * 43758.5453;
    return v - Math.floor(v) - 0.5;
  };
  const q = (v: number) => Math.round(v * 400) / 400; // identical for coincident corners
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y < minY) continue;
    const k = Math.min(1, (y - minY) / 0.25);
    pos.setXYZ(
      i,
      x + h(q(x), q(y), q(z), 1.3) * amp * k,
      y + h(q(x), q(y), q(z), 5.1) * amp * 0.7 * k,
      z + h(q(x), q(y), q(z), 9.7) * amp * k,
    );
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
}

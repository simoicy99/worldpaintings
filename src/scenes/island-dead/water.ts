import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { NOISE_GLSL } from './pigment';

/**
 * The lake: one still sheet of dark water under everything, mirroring the real cliffs, boat and
 * cypresses from wherever the visitor stands, the image broken by slow swell and fine ripple.
 */
export function stillWater(deep: THREE.Color, glint: THREE.Color): THREE.Mesh {
  const water = new Reflector(new THREE.CircleGeometry(218, 96), {
    textureWidth: 1024,
    textureHeight: 768,
    clipBias: 0.003,
    multisample: 0,
    shader: {
      name: 'IslandWater',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        uDeep: { value: null },
        uGlint: { value: null },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix;
        varying vec4 vUv;
        varying vec3 vW;
        void main() {
          vUv = textureMatrix * vec4(position, 1.0);
          vW = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec3 uDeep;
        uniform vec3 uGlint;
        varying vec4 vUv;
        varying vec3 vW;
        ${NOISE_GLSL}
        void main() {
          vec2 w = vW.xz;
          float dist = length(cameraPosition.xz - w);
          float calm = idFbm(vec3(w * 0.09, 2.0));
          float warp = idNoise(vec3(w.x * 0.2, w.y * 0.45, 1.3)) * 3.0;
          float h1 = sin(w.y * 2.1 + warp * 2.0 + sin(w.x * 0.37) * 1.6);
          float h2 = sin(w.y * 5.3 - w.x * 1.3 + warp * 4.0);
          float fine = idNoise(vec3(w.x * 1.6, w.y * 6.5, 0.7)) - 0.5;
          float fine2 = idNoise(vec3(w.x * 4.0, w.y * 14.0, 3.1)) - 0.5;
          float rough = 0.45 + 1.1 * smoothstep(0.3, 0.75, calm);
          float aa = 1.0 - smoothstep(14.0, 55.0, dist);
          vec2 slope = vec2(fine * 0.5 + 0.25 * h2, 0.45 * h1 + 0.3 * h2 + 1.3 * fine + fine2) * rough;
          slope *= 0.35 + 0.65 * aa;
          vec2 uv = vUv.xy / vUv.w + vec2(slope.x * 0.008, slope.y * 0.018) * clamp(12.0 / (dist + 6.0), 0.2, 1.0);
          vec3 r = texture2D(tDiffuse, uv).rgb * 0.4
            + texture2D(tDiffuse, uv + vec2(0.0, 0.006 * rough)).rgb * 0.3
            + texture2D(tDiffuse, uv - vec2(0.0, 0.008 * rough)).rgb * 0.3;
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
          float k = mix(0.16, 0.45, fres);
          // broken into short bars where the swell tips away
          k *= 1.0 - 0.45 * smoothstep(0.1, 0.9, slope.y) * (0.4 + 0.6 * aa);
          vec3 col = uDeep * (0.75 + 0.3 * calm + 0.08 * h1 * aa) + r * k;
          float thread = smoothstep(0.72, 1.05, h1 * 0.45 + h2 * 0.3 + fine * 0.9);
          col += uGlint * thread * aa * smoothstep(0.45, 0.7, calm) * 0.16;
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    },
  });
  const u = (water.material as THREE.ShaderMaterial).uniforms;
  u.uDeep.value = deep;
  u.uGlint.value = glint;
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.012;
  water.name = 'still water';
  return water;
}

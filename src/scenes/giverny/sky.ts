import * as THREE from 'three';

/**
 * The summer sky glimpsed through the willows: never painted in the picture (its top is all leaf),
 * so it is kept to what Monet puts in the light of the pond — silvered and broken, not white. A
 * warm pearl haze low down, a pale grey-blue higher, under a loose deck of lilac-white cloud with
 * blue-violet shade beneath, all dragged in short horizontal brush marks. Drawn at infinite
 * distance (depth on the far plane, no translation): it sits behind every bough and the far ring.
 */
export function buildSky(): THREE.Mesh {
  const lin = (r: number, g: number, b: number) => new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uHaze: { value: lin(0.88, 0.87, 0.78) },
      uMid: { value: lin(0.76, 0.81, 0.84) },
      uZen: { value: lin(0.62, 0.71, 0.83) },
      uCloud: { value: lin(0.91, 0.89, 0.88) },
      uWarm: { value: lin(0.92, 0.88, 0.76) },
      uShade: { value: lin(0.7, 0.69, 0.8) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHaze, uMid, uZen, uCloud, uWarm, uShade;
      varying vec3 vDir;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float e = max(d.y, 0.0);
        vec3 c = mix(uHaze, uMid, smoothstep(0.0, 0.3, e));
        c = mix(c, uZen, smoothstep(0.3, 0.95, e));
        // cloud deck on a plane overhead: no pole, banks flattening toward the horizon
        vec2 p = d.xz / (e + 0.28) * 1.6;
        vec2 w = vec2(fbm(p * 0.6 + 3.1), fbm(p * 0.6 + 7.7)) - 0.5;
        // brush drag: the marks run long one way
        vec2 q = vec2(p.x * 0.8 + p.y * 0.35, p.y * 1.9 - p.x * 0.25) + w * 1.4;
        float n = fbm(q);
        float m = smoothstep(0.44, 0.66, n) * smoothstep(-0.02, 0.12, d.y);
        float lit = smoothstep(0.4, 0.75, fbm(q * 2.3 + 5.0) + 0.25 * (n - 0.5));
        vec3 cloud = mix(uShade, mix(uCloud, uWarm, smoothstep(0.55, 0.8, vn(q * 1.3 + 2.0))), lit);
        c = mix(c, cloud, m * 0.9);
        // short laid strokes over everything
        float st = vn(vec2(q.x * 9.0, q.y * 2.5)) - 0.5;
        c *= 1.0 + 0.07 * st + 0.04 * (vn(q * 23.0) - 0.5);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -500;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

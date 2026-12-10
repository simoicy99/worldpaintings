import * as THREE from 'three';
import { BAKED } from './calib';
import type { Textures } from './assets';

/**
 * Overcast ivory ceiling.  The dome is drawn at infinite distance (depth = far
 * plane, no translation) so it never clips and distant roofs hold their place
 * against it while near things slide.  The texture is an azimuth / elevation
 * panorama whose front sector is the canvas's own sky (see tools/bake.py).
 */
export function buildSky(tex: Textures): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1, 48, 24);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uSky: { value: tex.sky },
      uEl: { value: new THREE.Vector2(BAKED.sky.el0, BAKED.sky.el1) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky;
      uniform vec2 uEl;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float az = atan(d.x, -d.z);
        float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
        float u = az / 6.28318530718 + 0.5;
        float v = clamp((el - uEl.x) / (uEl.y - uEl.x), 0.004, 0.996);
        // the seam at az = +-180 needs explicit derivatives to avoid a mip line
        vec2 uv = vec2(u, v);
        vec2 dx = dFdx(uv); vec2 dy = dFdy(uv);
        dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
        gl_FragColor = vec4(textureGrad(uSky, uv, dx, dy).rgb, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  tex.sky.wrapS = THREE.RepeatWrapping;
  tex.sky.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -500;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

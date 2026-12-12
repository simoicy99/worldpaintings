import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/**
 * Lays the museum picture back over sculpted forms: a surface turned toward the
 * painter's eye takes the paint he put at that point of his canvas, so the
 * opening keeps Boudin's touch; surfaces turned away keep their modelled colour.
 * The projection is fixed to the world, so it stays on the form as one walks.
 */
export function repaint(a: AtelierContext, roots: THREE.Object3D[], fov: number, pitch: number, strength = 0.92): void {
  const painter = new THREE.PerspectiveCamera(fov, a.size.aspect, 0.1, 500);
  painter.position.copy(a.eye);
  painter.rotation.x = THREE.MathUtils.degToRad(pitch);
  painter.updateMatrixWorld(true);
  const view = new THREE.Matrix4().multiplyMatrices(painter.projectionMatrix, painter.matrixWorldInverse);
  const done = new Map<THREE.Material, THREE.Material>();
  const painted = (source: THREE.MeshStandardMaterial): THREE.Material => {
    let m = done.get(source);
    if (m) return m;
    const copy = source.clone();
    const prior = source.onBeforeCompile;
    const key = source.customProgramCacheKey();
    copy.onBeforeCompile = (shader, renderer) => {
      prior.call(copy, shader, renderer);
      shader.uniforms.uSource = { value: a.original };
      shader.uniforms.uSourceView = { value: view };
      shader.uniforms.uSourceEye = { value: a.eye.clone() };
      shader.uniforms.uSourceMix = { value: strength };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSourceAt;\nvarying vec3 vSourceN;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvSourceAt = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvSourceN = inverseTransformDirection(transformedNormal, viewMatrix);',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform sampler2D uSource;\nuniform mat4 uSourceView;\nuniform vec3 uSourceEye;\nuniform float uSourceMix;\nvarying vec3 vSourceAt;\nvarying vec3 vSourceN;',
        )
        .replace(
          '#include <opaque_fragment>',
          `{
  vec4 q = uSourceView * vec4(vSourceAt, 1.0);
  vec2 st = q.xy / q.w * 0.5 + 0.5;
  float toward = dot(normalize(vSourceN), normalize(uSourceEye - vSourceAt));
  float w = uSourceMix * smoothstep(0.12, 0.55, abs(toward)) * step(0.0, q.w) * step(0.0, st.x) * step(st.x, 1.0) * step(0.0, st.y) * step(st.y, 1.0);
  // only the side the painter saw
  w *= step(0.0, toward);
  vec3 dab = texture2D(uSource, st).rgb;
  // a dark form never takes the pale sky or sea that shows past its painted edge
  w *= 1.0 - smoothstep(0.14, 0.3, dot(dab - outgoingLight, vec3(0.2126, 0.7152, 0.0722)));
  outgoingLight = mix(outgoingLight, dab, w);
}
#include <opaque_fragment>`,
        );
    };
    copy.customProgramCacheKey = () => `${key}|trouville-repaint`;
    m = copy;
    done.set(source, m);
    return m;
  };
  for (const root of roots) {
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.visible || Array.isArray(mesh.material)) return;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (!material.isMeshStandardMaterial || mesh.geometry.getAttribute('aPaint')) return;
      mesh.material = painted(material);
    });
  }
}

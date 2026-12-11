import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { sea } from './calib';

/**
 * The open sea's own rolling surface, added scene-locally.
 *
 * The shared shell lays the painter's near ground as a small flat disc of the picture's floor colour
 * (off the start pose an unmoving teal floor), and hands straight over to Homer's painted water on the
 * far field. Stepped forward and off the axis, that handover is abrupt: a smooth teal floor under
 * broken whitecaps. This lays a source-independent water skin over the near and middle sea all round
 * the painter — deep green-teal troughs with turquoise rolling up the ridges, broad waves of several
 * wavelengths, white foam on the crests and along irregular wakes — and fades it out with distance so
 * it melts into the painted far sea continuously, the same way in every direction.
 *
 * It reads nothing from the original. The modelled sloop, man, sharks, raft and flotsam keep their own
 * painter-projected paint and float above it exactly as before; only the water around them is dressed.
 */

const SEGMENTS = 132;

/** Polar disc of the open sea, finer near the painter, following the real swell height. */
function seaDisc(outer: number): THREE.BufferGeometry {
  const radii = [0];
  let r = 0;
  while (r < outer) {
    r += Math.max(0.35, r * 0.05);
    radii.push(Math.min(r, outer));
  }
  if (radii[radii.length - 1] !== outer) radii.push(outer);
  const pos: number[] = [0, sea(0, 0), 0];
  const idx: number[] = [];
  for (let i = 1; i < radii.length; i++) {
    const rr = radii[i];
    for (let j = 0; j < SEGMENTS; j++) {
      const a = (j / SEGMENTS) * Math.PI * 2;
      const x = rr * Math.sin(a);
      const z = -rr * Math.cos(a);
      pos.push(x, sea(x, z), z);
    }
  }
  for (let j = 0; j < SEGMENTS; j++) idx.push(0, 1 + j, 1 + ((j + 1) % SEGMENTS));
  for (let i = 1; i + 1 < radii.length; i++) {
    const a0 = 1 + (i - 1) * SEGMENTS;
    const b0 = a0 + SEGMENTS;
    for (let j = 0; j < SEGMENTS; j++) {
      const j1 = (j + 1) % SEGMENTS;
      idx.push(a0 + j, b0 + j, a0 + j1, a0 + j1, b0 + j, b0 + j1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

const DEEP = new THREE.Color('#0f3a3c'); // trough, deep green-teal
const RIDGE = new THREE.Color('#2f8f83'); // the turquoise that rolls up on the ridges
const FOAM = new THREE.Color('#dde7df'); // broken white of the crests and wakes
const HORIZON = new THREE.Color('#4f6b69'); // the muted grey-teal the painted sea takes toward the rim

/**
 * Builds the sea overlay and adds it to the scene during the build pass. The painter stands on the
 * raft above it; the modelled volumes sit in and over it unchanged.
 */
export function buildSea(a: AtelierContext): void {
  const outer = 95;
  const geo = seaDisc(outer);
  const m = a.material('#1b4e4f');
  m.roughness = 1;
  m.metalness = 0;
  m.fog = false;
  m.transparent = true;
  m.depthWrite = true;
  m.side = THREE.FrontSide;
  // sit just proud of the shell's own near sea disc so the rolling skin, not the flat floor, is seen
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -1;
  const cast = new THREE.Vector3(0.35, 0.85, 0.45).normalize();
  const prev = m.onBeforeCompile;
  const uniforms = {
    uSeaEye: { value: a.eye.clone() },
    uSeaLight: { value: cast },
    uSeaDeep: { value: DEEP },
    uSeaRidge: { value: RIDGE },
    uSeaFoam: { value: FOAM },
    uSeaHorizon: { value: HORIZON },
    uSeaFade: { value: new THREE.Vector2(26, 94) },
  };
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSeaEye;
        uniform vec3 uSeaLight;
        uniform vec3 uSeaDeep;
        uniform vec3 uSeaRidge;
        uniform vec3 uSeaFoam;
        uniform vec3 uSeaHorizon;
        uniform vec2 uSeaFade;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 wp = vAtW;
          vec3 nrm = normalize(vAtN);
          float dist = length(wp.xz - uSeaEye.xz);
          // broad swell of several wavelengths: the water is never flat, and the pattern varies
          float big = sin(wp.x * 0.21 + wp.z * 0.16 + 1.3)
                    + 0.8 * sin(wp.x * 0.11 - wp.z * 0.30 + 4.1)
                    + 0.6 * sin(wp.x * 0.37 + wp.z * 0.08 + 2.0);
          float mid = sin(wp.x * 0.86 + wp.z * 0.69)
                    + 0.7 * sin(-wp.x * 1.27 + wp.z * 0.51 + 1.0);
          float fine = sin(wp.x * 2.27 - wp.z * 1.98 + 0.5)
                     + sin(wp.x * 1.66 + wp.z * 2.57);
          // turquoise rolls up onto the ridges, deep green-teal sits in the troughs
          float ridge = smoothstep(-0.7, 1.3, big * 0.6 + mid * 0.33);
          vec3 base = mix(uSeaDeep, uSeaRidge, ridge);
          // white water: on the high crests and along long irregular wakes
          float crest = big * 0.5 + mid * 0.5 + fine * 0.42;
          float foamField = smoothstep(1.35, 2.15, crest);
          // long irregular wakes crossing the swell at a slant, wandered by a low-frequency term
          float wk = 0.9 * wp.x + 1.6 * wp.z + 1.3 * sin(wp.x * 0.23 - wp.z * 0.11) + 0.8 * sin(wp.z * 0.17 + 1.7);
          float wake = smoothstep(0.9, 0.995, 0.5 + 0.5 * sin(wk));
          // distance haze: waves shrink, foam thins and the colour drifts to the painted horizon tone
          float fade = smoothstep(uSeaFade.x, uSeaFade.y, dist);
          float foam = max(foamField, wake * 0.45) * (1.0 - 0.85 * fade);
          float lambert = clamp(dot(nrm, normalize(uSeaLight)), 0.0, 1.0);
          vec3 col = base * (0.55 + 0.6 * lambert);
          col = mix(col, uSeaFoam, foam);
          col = mix(col, uSeaHorizon, fade);
          outgoingLight = col;
          // melt into the painted far sea over a wide band so the near water hands over without a seam
          diffuseColor.a = 1.0 - smoothstep(uSeaFade.y - 32.0, uSeaFade.y, dist);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'gulf-stream-sea';
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'gulf-stream:sea';
  mesh.receiveShadow = true;
  mesh.renderOrder = -1; // under the modelled volumes and their paint
  a.scene.add(mesh);
}

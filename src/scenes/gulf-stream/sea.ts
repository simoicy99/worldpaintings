import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Cam, PITCH, sea } from './calib';
import { eyeOnly } from './geo';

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
 * It reads nothing from the original. The modelled sloop, man, sharks and the swash crests keep their own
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
  // wound counter-clockwise seen from above (faces up): the disc was back-facing before and never drew
  for (let j = 0; j < SEGMENTS; j++) idx.push(0, 1 + ((j + 1) % SEGMENTS), 1 + j);
  for (let i = 1; i + 1 < radii.length; i++) {
    const a0 = 1 + (i - 1) * SEGMENTS;
    const b0 = a0 + SEGMENTS;
    for (let j = 0; j < SEGMENTS; j++) {
      const j1 = (j + 1) % SEGMENTS;
      idx.push(a0 + j, a0 + j1, b0 + j, a0 + j1, b0 + j1, b0 + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

// Homer's water, sampled from the painting's middle sea (sRGB, converted to linear by THREE.Color)
const DEEP = new THREE.Color('#0a2124'); // the near-black green of the troughs
const BODY = new THREE.Color('#1b4244'); // the sea's own dark teal
const RIDGE = new THREE.Color('#2b786f'); // turquoise, light shining through a standing wave face
const FOAM = new THREE.Color('#d3dfd2'); // sunlit white water, a little green
const FOAM_SHADE = new THREE.Color('#7f9893'); // the same foam on the side away from the light
const SKY_REF = new THREE.Color('#5b6a62'); // the grey overcast caught at grazing angles
const HORIZON = new THREE.Color('#1d3c3e'); // the painted sea's tone toward the rim (matches the far field)

/** the sea's colouring, shared by the open sea and the swash crests (an additive fragment patch) */
export function seaUniforms(a: AtelierContext): Record<string, THREE.IUniform> {
  return {
    uSeaEye: { value: a.eye.clone() },
    uSeaLight: { value: new THREE.Vector3(0.35, 0.85, 0.45).normalize() },
    uSeaDeep: { value: DEEP },
    uSeaBody: { value: BODY },
    uSeaRidge: { value: RIDGE },
    uSeaFoam: { value: FOAM },
    uSeaFoamShade: { value: FOAM_SHADE },
    uSeaSky: { value: SKY_REF },
    uSeaHorizon: { value: HORIZON },
    uSeaFade: { value: new THREE.Vector2(26, 94) },
  };
}

/** vertex patch: an optional per-vertex white-water amount (0 where the attribute is absent) */
export function seaVertex(src: string): string {
  return src
    .replace('#include <common>', '#include <common>\nattribute float aFoam;\nvarying float vSeaFoam;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeaFoam = aFoam;');
}

/**
 * Homer's sea as a surface pattern on the real swell: sharp-crested, wind-driven waves of three
 * scales whose crests are broken into short runs by a slow envelope; dark troughs, turquoise light
 * through the standing faces, a grey sky glint at grazing angles, and crisp white caps lit on the
 * side toward the light and grey-green on the other, trailing streaks downwind. Fine scales and
 * foam thin out with distance and the colour settles to the painted far sea's own tone.
 */
export function seaFragment(src: string): string {
  return src
    .replace(
      '#include <common>',
      `#include <common>
      uniform vec3 uSeaEye;
      uniform vec3 uSeaLight;
      uniform vec3 uSeaDeep;
      uniform vec3 uSeaBody;
      uniform vec3 uSeaRidge;
      uniform vec3 uSeaFoam;
      uniform vec3 uSeaFoamShade;
      uniform vec3 uSeaSky;
      uniform vec3 uSeaHorizon;
      uniform vec2 uSeaFade;
      varying float vSeaFoam;
      float gsHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float gsNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(gsHash(i), gsHash(i + vec2(1.0, 0.0)), u.x), mix(gsHash(i + vec2(0.0, 1.0)), gsHash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      // a sharp crest and a broad trough (pointed top, like a trochoid)
      float gsCrest(float t, float k) { return pow(0.5 + 0.5 * sin(t), k); }
      const vec2 GS_WIND = vec2(0.83, 0.56);
      // the primary wave's phase (its crests are the lines that break)
      float gsPhase(vec2 q) { return dot(q, GS_WIND) * 1.25; }
      vec2 gsWarp(vec2 p) { return p + 1.8 * vec2(gsNoise(p * 0.27), gsNoise(p * 0.27 + 7.3)); }
      float gsEnv(vec2 p) { return smoothstep(0.2, 0.85, gsNoise(p * 0.19 + 3.1)); }
      float gsWave(vec2 p, float lod) {
        vec2 q = gsWarp(p);
        float h = (0.35 + 0.75 * gsEnv(p)) * gsCrest(gsPhase(q), 2.8);
        h += 0.5 * gsCrest(dot(q, vec2(0.97, -0.24)) * 2.3 + 1.3, 3.0);
        h += lod * (0.3 * gsCrest(dot(q, vec2(0.55, 0.83)) * 4.4 + 0.7, 3.0) + 0.2 * gsNoise(q * 3.4));
        return h / 1.85;
      }`,
    )
    .replace(
      '#include <opaque_fragment>',
      `{
        vec3 wp = vAtW;
        vec2 p = wp.xz;
        float dist = length(p - uSeaEye.xz);
        float lod = 1.0 - smoothstep(14.0, 40.0, dist);
        float h = gsWave(p, lod);
        float e = 0.07;
        float hx = gsWave(p + vec2(e, 0.0), lod);
        float hz = gsWave(p + vec2(0.0, e), lod);
        float amp = 0.2 * (0.4 + 0.6 * lod);
        vec3 geoN = normalize(vAtN);
        vec3 n = normalize(geoN + vec3(-(hx - h) / e * amp, 0.0, -(hz - h) / e * amp));
        vec3 L = normalize(uSeaLight);
        vec3 V = normalize(cameraPosition - wp);
        float lam = clamp(dot(n, L), 0.0, 1.0);
        // trough to body, turquoise where a face stands up under the crest
        vec3 col = mix(uSeaDeep, uSeaBody, smoothstep(0.1, 0.55, h));
        float face = smoothstep(0.42, 0.74, h) * (1.0 - smoothstep(0.86, 0.98, h));
        col = mix(col, uSeaRidge, face * (0.3 + 0.4 * lam));
        col *= 0.85 + 0.3 * lam;
        float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
        col = mix(col, uSeaSky, fres * 0.22);
        // the painter's drag: long broken strokes laid along the crests, lighter and darker
        vec2 q = gsWarp(p);
        float along = dot(p, vec2(-GS_WIND.y, GS_WIND.x));
        float drag = gsNoise(vec2(gsPhase(q) * 2.2, along * 0.9)) - 0.5;
        col *= 1.0 + 0.32 * drag * (0.4 + 0.6 * lod);
        // breaking crests: a thin curl of white just over the top of each primary crest line, lit on
        // the side toward the light, broken into runs by the envelope and torn at its edges
        float cyc = gsPhase(q) / 6.2831853 - 0.25 + 0.5;
        float ph = fract(cyc) - 0.5; // 0 on the crest line
        float k = floor(cyc);
        // only some crests break, each in short runs of a few metres
        float run = smoothstep(0.5, 0.8, gsNoise(vec2(along * 0.42, k * 1.73 + 0.4)));
        float env = run * (0.55 + 0.45 * gsEnv(p));
        float far = smoothstep(9.0, 38.0, dist);
        float tear = gsNoise(vec2(along * 2.6, ph * 9.0)) * 0.6 + gsNoise(p * 9.0) * 0.4 * lod;
        float lip = ph + 0.05; // the curl sits a little to leeward of the crest
        float capV = (1.0 - abs(lip) / 0.14) * env + 0.45 * (tear - 0.5);
        float fw = fwidth(capV) + 0.01;
        // (the phase wraps in the trough: keep that seam, and its screen-space width, out of the foam)
        float seam = 1.0 - smoothstep(0.32, 0.42, abs(ph));
        fw = min(fw, 0.12);
        float cap = smoothstep(0.3 - fw, 0.3 + fw, capV) * seam * (1.0 - 0.55 * far);
        // green light through the thin water just under each curl, on its weather side
        float under = smoothstep(0.24, 0.06, ph) * smoothstep(-0.02, 0.06, ph) * env;
        col = mix(col, uSeaRidge * 1.25, under * 0.65);
        // lace: the broken white drawn back over the leeward slope behind each curl
        float back = smoothstep(0.0, 0.06, -ph) * (1.0 - smoothstep(0.08, 0.32, -ph)) * env;
        float lv = gsNoise(vec2(along * 1.7, dot(p, GS_WIND) * 6.5)) * 0.65 + gsNoise(p * 7.0) * 0.35;
        float lw = fwidth(lv) + 0.01;
        float laceK = smoothstep(0.52 - lw, 0.52 + lw, lv) * back * seam * 0.85 * (1.0 - far);
        // swash: broken white water torn into lace where a crest spills (vertex amount)
        float sl = gsNoise(p * 4.3) * 0.6 + gsNoise(p * 11.0) * 0.4;
        float spill = vSeaFoam * smoothstep(0.55 - fwidth(sl), 0.55 + fwidth(sl), sl * 0.8 + vSeaFoam * 0.35);
        float fade = smoothstep(uSeaFade.x, uSeaFade.y, dist);
        float foam = max(max(cap, laceK), spill) * (1.0 - 0.9 * fade);
        vec3 foamCol = mix(uSeaFoamShade, uSeaFoam, clamp(0.2 + 0.9 * lam, 0.0, 1.0)) * (0.92 + 0.16 * drag);
        col = mix(col, foamCol, foam);
        col = mix(col, uSeaHorizon, fade);
        outgoingLight = col;
        // melt into the painted far sea over a wide band so the near water hands over without a seam
        diffuseColor.a = 1.0 - smoothstep(uSeaFade.y - 32.0, uSeaFade.y, dist);
      }
      #include <opaque_fragment>`,
    );
}

/**
 * Builds the sea overlay and adds it to the scene during the build pass. The painter stands on the
 * swell crest above it; the modelled volumes sit in and over it unchanged.
 */
export function buildSea(a: AtelierContext): void {
  const outer = 95;
  const geo = seaDisc(outer);
  // the painter's own eye sees Homer's sea exactly; anywhere else this rolling water, never the plate
  // smeared along grazing rays (the dark stripe that crossed the off-axis views)
  const cam = new Cam(a.size.aspect, a.eye.y);
  const m = eyeOnly(a, '#1b4e4f', cam.eye, PITCH, [cam.tanH, cam.tanV]);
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
  const prev = m.onBeforeCompile;
  const uniforms = seaUniforms(a);
  m.onBeforeCompile = (shader, renderer) => {
    // the water first, then the painter's-eye original over it (eyeOnly's own patch)
    shader.vertexShader = seaVertex(shader.vertexShader);
    shader.fragmentShader = seaFragment(shader.fragmentShader);
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
  };
  m.customProgramCacheKey = () => 'gulf-stream-sea';
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'gulf-stream:sea';
  mesh.receiveShadow = true;
  mesh.renderOrder = -1; // under the modelled volumes and their paint
  a.scene.add(mesh);
}

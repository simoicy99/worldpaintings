import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { PITCH_RAD, TAN_V } from './camera';
import type { Ring } from './geo';

/**
 * This scene's own painter-projected materials.
 *
 * - `row`: long building rows. Faces flagged aPaint carry the original; where a
 *   nearer traced object (a crown, the kiosk, a figure) crosses the wall in the
 *   picture the wall shows only the broad colour of that spot, so no second
 *   tree or figure is left printed on the stone.
 * - `crown`: one depth layer of a tree crown. The crown's painted area is
 *   split into small dabs by a cell pattern in picture space and each dab
 *   belongs to exactly one layer: from the painter's eye the layers add up to
 *   the complete painted crown, from anywhere else they separate in depth into
 *   an open, see-through mass with the modelled limbs and twigs between them.
 */

const VERT = /* glsl */ `
attribute float aPaint;
varying vec3 vW;
varying vec3 vN;
varying float vPaint;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = mat3(modelMatrix) * normal;
  vPaint = aPaint;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const COMMON = /* glsl */ `
uniform vec3 uEye;
uniform vec2 uPitch;
uniform vec2 uTan;
uniform sampler2D uOrig;
uniform sampler2D uMask;
varying vec3 vW;
varying vec3 vN;
varying float vPaint;
vec3 wbCam(vec3 w) {
  vec3 d = w - uEye;
  return vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
}
vec2 wbUV(vec3 c) {
  return vec2(0.5 + c.x / (c.z * uTan.x) * 0.5, 0.5 - c.y / (c.z * uTan.y) * 0.5);
}
float wbHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float wbLum(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}
float wbNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wbHash(i), wbHash(i + vec2(1, 0)), f.x), mix(wbHash(i + vec2(0, 1)), wbHash(i + vec2(1, 1)), f.x), f.y);
}
`;

const ROW_FRAG = /* glsl */ `
${COMMON}
uniform vec3 uColor;
uniform vec3 uHaze;
void main() {
  vec3 n = normalize(vN);
  vec3 col = uColor * (0.72 + 0.28 * max(dot(n, normalize(vec3(-0.5, 0.8, -0.45))), 0.0));
  col *= 0.94 + 0.12 * wbNoise(vW.xz * 0.9 + vW.y * 1.7);
  float d = length(vW.xz - uEye.xz);
  col = mix(col, uHaze, smoothstep(50.0, 360.0, d) * 0.85);
  vec3 c = wbCam(vW);
  if (vPaint < 0.5 && c.z > 0.001) {
    // roof backs and stack flanks take the broad tone of the paint they stand behind
    vec2 uv0 = clamp(wbUV(c), 0.02, 0.98);
    col = mix(col, textureLod(uOrig, vec2(uv0.x, 1.0 - uv0.y), 4.5).rgb * 0.8, 0.75);
  }
  if (vPaint > 0.5 && c.z > 0.001) {
    vec2 uv = wbUV(c);
    vec2 q = clamp(uv, 0.004, 0.996);
    vec2 t = vec2(q.x, 1.0 - q.y);
    float off = max(max(-uv.x, uv.x - 1.0), max(-uv.y, uv.y - 1.0));
    vec3 paint = texture2D(uOrig, t).rgb;
    // only the dark twig and figure strokes are taken off the wall; the pale stone between them stays as painted
    if (texture2D(uMask, t).g > 0.5 && wbLum(paint) < wbLum(textureLod(uOrig, t, 4.0).rgb) + 0.004) {
      // behind a traced tree or figure the wall repeats its own nearer bays: the picture is
      // stepped outward from the vanishing point, along the wall's own receding lines
      vec2 vp = vec2(0.291667, 0.39291);
      vec2 hit = uv;
      float found = 0.0;
      for (int i = 1; i <= 16; i++) {
        vec2 s = vp + (uv - vp) * pow(1.07, float(i));
        vec2 st = vec2(s.x, 1.0 - s.y);
        if (found < 0.5 && s.x > 0.006 && s.x < 0.994 && s.y > 0.006 && s.y < 0.994 && (texture2D(uMask, st).g < 0.5 || wbLum(texture2D(uOrig, st).rgb) > wbLum(textureLod(uOrig, st, 4.0).rgb) + 0.01)) {
          hit = s;
          found = 1.0;
        }
      }
      paint = found > 0.5 ? texture2D(uOrig, vec2(hit.x, 1.0 - hit.y)).rgb : mix(uColor, textureLod(uOrig, t, 6.0).rgb, 0.5) * (0.9 + 0.2 * wbNoise(vW.xz * 0.9 + vW.y * 1.7));
    }
    // outside the frame the wall continues in the broad colour of the frame edge
    paint = mix(paint, textureLod(uOrig, t, 6.0).rgb * (0.94 + 0.12 * wbNoise(vW.xz * 0.9 + vW.y * 1.7)), smoothstep(0.0, 0.006, off));
    col = paint;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

const CROWN_FRAG = /* glsl */ `
${COMMON}
uniform float uId;
uniform float uLayer;
uniform float uLayers;
uniform float uAspect;
void main() {
  vec3 c = wbCam(vW);
  if (c.z <= 0.001) discard;
  vec2 uv = wbUV(c);
  if (uv.x < 0.002 || uv.x > 0.998 || uv.y < 0.002 || uv.y > 0.998) discard;
  vec2 t = vec2(uv.x, 1.0 - uv.y);
  if (abs(texture2D(uMask, t).r * 255.0 - uId) > 14.0) discard;
  vec3 paint = texture2D(uOrig, t).rgb;
  float k = 0.0;
  // strokes darker than their surroundings are twigs and leaves: irregular dabs about half a
  // metre across, each owned by one of the nearer layers. The paler gaps between them
  // (sky, stone seen through the crown) all lie on the farthest layer.
  if (wbLum(paint) < wbLum(textureLod(uOrig, t, 4.0).rgb) + 0.004) {
    vec2 p = vec2(uv.x * uAspect, uv.y) * 64.0;
    p += 0.55 * vec2(wbNoise(p * 1.9 + 3.1), wbNoise(p * 1.9 + 17.7)) + 0.2 * vec2(wbNoise(p * 5.3), wbNoise(p * 5.3 + 9.0));
    k = 1.0 + floor(wbHash(floor(p) + uId) * (uLayers - 1.0));
  }
  else if (texture2D(uMask, t).b > 0.5) discard; // the wall behind carries that stone itself
  if (abs(k - uLayer) > 0.5) discard;
  gl_FragColor = vec4(paint, 1.0);
  #include <colorspace_fragment>
}
`;

export interface ScenePaint {
  /** marks a traced foreground object in the mask; `crownId` (1..7) also tags it as that crown */
  mask(outline: Ring, crownId?: number): void;
  /** marks the picture area carried by a painted wall of this scene */
  wall(outline: Ring): void;
  row(color: string): THREE.ShaderMaterial;
  crown(crownId: number, layer: number, layers: number): THREE.ShaderMaterial;
  /** call once after the last mask() */
  finish(): void;
}

export function scenePaint(a: AtelierContext): ScenePaint {
  const W = 1024;
  const H = Math.round(W / a.size.aspect);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('winter-boulevard: 2D canvas unavailable');
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const shared = {
    uEye: { value: a.eye.clone() },
    uPitch: { value: new THREE.Vector2(Math.cos(PITCH_RAD), Math.sin(PITCH_RAD)) },
    uTan: { value: new THREE.Vector2(TAN_V * a.size.aspect, TAN_V) },
    uOrig: { value: a.original },
    uMask: { value: tex },
  };
  let owner: THREE.Material | null = null;
  const own = (m: THREE.ShaderMaterial): THREE.ShaderMaterial => {
    if (!owner) {
      owner = m;
      m.addEventListener('dispose', () => tex.dispose());
    }
    return m;
  };
  const walls: Ring[] = [];
  const trace = (outline: Ring) => {
    g.beginPath();
    outline.forEach(([u, v], i) => (i ? g.lineTo(u * W, v * H) : g.moveTo(u * W, v * H)));
    g.closePath();
    g.fill();
  };
  return {
    wall(outline) {
      walls.push(outline);
    },
    mask(outline, crownId) {
      g.globalCompositeOperation = crownId ? 'source-over' : 'lighter';
      g.fillStyle = `rgb(${crownId ? crownId * 32 : 0},255,0)`;
      g.beginPath();
      outline.forEach(([u, v], i) => (i ? g.lineTo(u * W, v * H) : g.moveTo(u * W, v * H)));
      g.closePath();
      g.fill();
    },
    row(color) {
      return own(
        new THREE.ShaderMaterial({
          uniforms: { ...shared, uColor: { value: new THREE.Color(color) }, uHaze: { value: new THREE.Color('#c9c5c6') } },
          vertexShader: VERT,
          fragmentShader: ROW_FRAG,
          fog: false,
        }),
      );
    },
    crown(crownId, layer, layers) {
      return own(
        new THREE.ShaderMaterial({
          uniforms: { ...shared, uId: { value: crownId * 32 }, uLayer: { value: layer }, uLayers: { value: layers }, uAspect: { value: a.size.aspect } },
          vertexShader: VERT.replace('attribute float aPaint;', '').replace('vPaint = aPaint;', 'vPaint = 1.0;'),
          fragmentShader: CROWN_FRAG,
          side: THREE.DoubleSide,
          fog: false,
        }),
      );
    },
    finish() {
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = 'rgb(0,0,255)';
      walls.forEach(trace);
      tex.needsUpdate = true;
    },
  };
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ASPECT, FOV, PITCH } from './plan';

const DEG = Math.PI / 180;

export interface InkOptions {
  /** 0..1: how much of Kōrin's own paint is laid on surfaces the painter saw (0 = plain lit wood) */
  paint: number;
  /** strength of the board grain streaks */
  grain: number;
  side?: THREE.Side;
}

/**
 * Weathered plank material. The colour is per vertex (board to board); a fine
 * streak follows each board's grain coordinate; and on every face the painter
 * saw head-on, the screen's own ink is laid back on — but only where the
 * original there is ink-grey timber or dark pile, never gold leaf or iris paint.
 * The projection is fixed in the world, so as you walk the boards keep Kōrin's
 * tarashikomi mottling like a stain, and the gold the band once covered stays
 * plain wood.
 */
export function inkWood(a: AtelierContext, o: InkOptions): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.side = o.side ?? THREE.FrontSide;
  m.roughness = 0.88;
  const tanV = Math.tan((FOV * DEG) / 2);
  const uniforms = {
    ebOrig: { value: a.original },
    ebEye: { value: a.eye.clone() },
    ebPitch: { value: new THREE.Vector2(Math.cos(PITCH * DEG), Math.sin(PITCH * DEG)) },
    ebTan: { value: new THREE.Vector2(tanV * ASPECT, tanV) },
    ebPaintAmt: { value: o.paint },
    ebGrainAmt: { value: o.grain },
  };
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aGrain;\nvarying vec2 vEbGrain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEbGrain = aGrain;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D ebOrig;
        uniform vec3 ebEye;
        uniform vec2 ebPitch;
        uniform vec2 ebTan;
        uniform float ebPaintAmt;
        uniform float ebGrainAmt;
        varying vec2 vEbGrain;`,
      )
      .replace(
        'diffuseColor.rgb *= atGrain();',
        `diffuseColor.rgb *= atGrain();
        {
          float ebS = sin(vEbGrain.y * 150.0 + 5.0 * sin(vEbGrain.x * 1.9 + vEbGrain.y * 11.0));
          float ebK = smoothstep(0.82, 1.0, sin(vEbGrain.x * 3.7 + vEbGrain.y * 23.0) * sin(vEbGrain.x * 1.3 - vEbGrain.y * 7.0));
          diffuseColor.rgb *= 1.0 - ebGrainAmt * (0.1 + 0.1 * ebS + 0.25 * ebK);
        }
        vec3 ebPaint = vec3(0.0);
        float ebFront = 0.0;
        {
          vec3 d = vAtW - ebEye;
          vec3 c = vec3(d.x, d.y * ebPitch.x + d.z * ebPitch.y, d.y * ebPitch.y - d.z * ebPitch.x);
          if (c.z > 0.05) {
            vec2 uv = vec2(0.5 + c.x / (c.z * ebTan.x) * 0.5, 0.5 - c.y / (c.z * ebTan.y) * 0.5);
            float inF = smoothstep(0.0, 0.003, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
            ebPaint = texture2D(ebOrig, vec2(clamp(uv.x, 0.0, 1.0), 1.0 - clamp(uv.y, 0.0, 1.0))).rgb;
            vec3 s = sqrt(max(ebPaint, vec3(0.0)));
            float mx = max(s.r, max(s.g, s.b));
            float mn = min(s.r, min(s.g, s.b));
            float sat = (mx - mn) / max(mx, 1e-3);
            // gold leaf: saturated and bright; iris paint: green or blue dominant
            float gold = smoothstep(0.3, 0.4, sat) * smoothstep(0.5, 0.64, mx);
            float warm = smoothstep(-0.05, 0.0, s.r - s.b) * smoothstep(-0.06, -0.01, s.r - s.g);
            vec3 fn = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
            fn *= dot(fn, vAtN) < 0.0 ? -1.0 : 1.0;
            float face = smoothstep(0.03, 0.14, dot(fn, normalize(ebEye - vAtW)));
            ebFront = inF * face * warm * (1.0 - gold) * ebPaintAmt;
          }
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, ebPaint, ebFront);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          float ebLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(ebPaint, vec3(0.333))), 0.4, 1.25);
          outgoingLight = mix(outgoingLight, ebPaint * mix(1.0, ebLit, 0.3), ebFront * 0.85);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'eight-bridges-inkwood';
  return m;
}

/** leaves and petals: vertex colours, both faces, the kit's brush grain */
export function plantMaterial(a: AtelierContext): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.side = THREE.DoubleSide;
  m.roughness = 0.8;
  return m;
}

/**
 * The water over the gold: a film that is not there at the painter's eye (the
 * screen shows only leaf) and gathers a reflective gold sheen, darker in the
 * reflected shade of piles and leaves, as soon as you step off his spot.
 */
export function waterMaterial(a: AtelierContext, radius: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uEye: { value: a.eye.clone() },
      uDeep: { value: new THREE.Color('#9a7434') },
      uSheen: { value: new THREE.Color('#f3dc9c') },
      uR: { value: radius },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uEye;
      uniform vec3 uDeep;
      uniform vec3 uSheen;
      uniform float uR;
      varying vec3 vW;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec3 v = cameraPosition - vW;
        float dist = length(v);
        vec3 vd = v / max(dist, 1e-3);
        float fres = pow(1.0 - clamp(vd.y, 0.0, 1.0), 3.0);
        float ripple = n(vW.xz * 2.3 + vec2(0.0, vW.x * 0.4)) * 0.6 + n(vW.xz * 7.1) * 0.4;
        vec3 col = mix(uDeep, uSheen, clamp(fres * 1.1 + ripple * 0.25, 0.0, 1.0));
        float away = smoothstep(0.2, 1.6, length(cameraPosition - uEye));
        float edge = 1.0 - smoothstep(uR * 0.6, uR, length(vW.xz));
        float alpha = away * edge * (0.12 + 0.38 * fres + 0.06 * ripple);
        gl_FragColor = vec4(col, alpha);
        #include <colorspace_fragment>
      }`,
  });
}

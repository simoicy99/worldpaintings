import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ASPECT, FOV, PITCH } from './plan';

const DEG = Math.PI / 180;

export interface InkOptions {
  /** 0..1: how much of Kōrin's own paint is laid on surfaces the painter saw (0 = plain lit wood) */
  paint: number;
  /** strength of the board grain streaks */
  grain: number;
  /** 0..1: Kōrin's pooled ink rings (tarashikomi) laid along the top of each board, seen off the painter's eye */
  rings?: number;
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
    ebRings: { value: o.rings ?? 0 },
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
        uniform float ebRings;
        varying vec2 vEbGrain;`,
      )
      .replace(
        'diffuseColor.rgb *= atGrain();',
        `diffuseColor.rgb *= atGrain();
        {
          // fine straight grain, kept low: a printed board, not a photographed one
          float ebS = sin(vEbGrain.y * 150.0 + 5.0 * sin(vEbGrain.x * 1.9 + vEbGrain.y * 11.0));
          diffuseColor.rgb *= 1.0 - ebGrainAmt * (0.06 + 0.06 * ebS);
          if (ebRings > 0.0) {
            // each board its own pattern (its vertex colour is its seed); rings only on upward faces
            float seed = dot(vColor.rgb, vec3(917.3, 471.7, 133.1));
            float top = smoothstep(0.6, 0.85, normalize(vAtN).y);
            float cellL = 0.36;
            float ci = floor(vEbGrain.x / cellL);
            float ring = 0.0;
            float pool = 0.0;
            for (int k = -1; k <= 1; k++) {
              float c = ci + float(k);
              vec4 h = fract(sin(vec4(c * 12.9898 + seed, c * 78.233 + seed * 0.7, c * 37.719 - seed, c * 4.123 + seed * 1.3)) * 43758.5453);
              if (h.w < 0.3) continue;
              vec2 ctr = vec2((c + 0.5 + (h.x - 0.5) * 0.35) * cellL, 0.28 + (h.y - 0.5) * 0.06);
              vec2 rad = vec2(0.085 + 0.06 * h.z, 0.04 + 0.03 * h.z);
              vec2 q = (vEbGrain - ctr) / rad;
              // pooled ink is never a circle: its edge wanders and gathers darker where it dried
              float an = atan(q.y, q.x);
              float d = length(q) * (1.0 + 0.22 * sin(an * 3.0 + h.x * 6.3) + 0.12 * sin(an * 5.0 + h.y * 9.1) + 0.07 * sin(an * 9.0 + h.z * 4.0));
              float edge = 0.6 + 0.4 * sin(an * 2.0 + h.z * 5.0);
              ring = max(ring, (1.0 - smoothstep(0.04, 0.2, abs(d - 1.0))) * edge);
              pool = max(pool, (1.0 - smoothstep(0.3, 1.05, d)) * (0.4 + 0.6 * h.x));
            }
            // broad wash: the ink pools and thins along the board
            float wash = 0.5 + 0.5 * sin(vEbGrain.x * 2.1 + seed) * sin(vEbGrain.x * 0.77 - seed * 0.3);
            diffuseColor.rgb *= 1.0 - ebRings * top * (0.3 * ring + 0.2 * pool + 0.12 * wash);
          }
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
            // the screen's ink holds only near the painter's eye; off it, the projection would smear, so the boards carry their own
            ebFront = inF * face * warm * (1.0 - gold) * ebPaintAmt * (1.0 - smoothstep(0.15, 1.3, length(cameraPosition - ebEye)));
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

/**
 * Leaves and petals: vertex colours, both faces, the kit's brush grain. Kōrin's
 * malachite and azurite are flat body colour, so most of the light is replaced
 * by the paint itself: a fold or a shaded side still reads (the facet tones are
 * in the vertex colours and some light is kept), but nothing goes glossy, grey
 * or photographic, and a leaf in shadow stays green instead of going black.
 */
export function plantMaterial(a: AtelierContext, flat = 0.62): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.side = THREE.DoubleSide;
  m.roughness = 1;
  m.metalness = 0;
  const prev = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.ebFlat = { value: flat };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float ebFlat;').replace(
      '#include <opaque_fragment>',
      `{
        // a little of the light's direction survives as tone, never its darkness or its glare
        float ebL = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(diffuseColor.rgb, vec3(0.333))), 0.55, 1.15);
        outgoingLight = mix(outgoingLight, diffuseColor.rgb * mix(0.92, ebL, 0.35), ebFlat);
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => `eight-bridges-plant-${flat}`;
  return m;
}

/**
 * A painted bed is a relief carrying the screen's own paint: exact from the
 * painter's eye, but off his line of sight it can only be a shell (a flat
 * coloured back, a stretched front). The modelled kakitsubata stand inside and
 * behind every bed's outline, so once the visitor steps off the eye the shell
 * dissolves (a fine ordered dither over the first metre) and the gold reads
 * through between real leaves and blooms. It casts no shadow of its own, so the
 * dissolved shell leaves nothing behind.
 */
export function dissolveOffEye(g: THREE.Object3D, near = 0.12, far = 1.1): void {
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = false;
    const m = o.material as THREE.MeshStandardMaterial;
    const prev = m.onBeforeCompile.bind(m);
    m.onBeforeCompile = (shader, renderer) => {
      prev(shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          float ebAway = smoothstep(${near.toFixed(3)}, ${far.toFixed(3)}, length(cameraPosition - uEye));
          float ebD = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (ebAway > 0.999 || ebD < ebAway) discard;
        }`,
      );
    };
    m.customProgramCacheKey = () => 'eight-bridges-relief-dissolve';
    m.needsUpdate = true;
  });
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

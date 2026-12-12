import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { COURSE, EYE, LAMP_FLAME, PITCH, WINDOW } from './camera';

/**
 * Painted stone: one material family for the prison's own masonry, floor,
 * blocks and bed frame.
 *
 * Where the painter saw a surface it carries his paint, sampled through his
 * camera: the cleaned background (walls, floor, passage) or the original
 * (the blocks and bed, whose outlines are erased from the background). Where
 * a nearer painted figure hid the surface, where the surface turns away from
 * the painter's eye, and everywhere outside the canvas, it carries modelled
 * stone instead: ashlar in the painting's own 0.314 m courses, so the painted
 * joints run on round the corner and behind the figures; floor slabs; or
 * wood. That stone takes the painting's local colour near the canvas.
 *
 * The cleaned background and the relief id map are built by the atelier after
 * this scene's build; they are read once from the room shell's own material.
 */
export type Pattern = 'plain' | 'ashlar' | 'slabs' | 'wood';

interface Shared {
  sPlate: THREE.IUniform<THREE.Texture | null>;
  sOrig: THREE.IUniform<THREE.Texture | null>;
  sId: THREE.IUniform<THREE.Texture | null>;
  sReady: THREE.IUniform<number>;
  sEye: THREE.IUniform<THREE.Vector3>;
  sPitch: THREE.IUniform<THREE.Vector2>;
  sTan: THREE.IUniform<THREE.Vector2>;
}

const PATTERN = { plain: 0, ashlar: 1, slabs: 2, wood: 3 } as const;

const GLSL = /* glsl */ `
uniform sampler2D sPlate;
uniform sampler2D sOrig;
uniform sampler2D sId;
uniform float sReady;
uniform vec3 sEye;
uniform vec2 sPitch;
uniform vec2 sTan;
uniform float sSrc;
uniform float sRankT;
uniform float sPattern;
uniform float sPaint;
uniform float sCourse;
uniform vec3 sBase;
uniform float sWin;
uniform vec3 sWinDir;   // direction the daylight travels
uniform vec4 sWinRect;  // x0, y0, x1, y1 of the barred window
uniform float sWinZ;    // plane of the window
uniform vec3 sLamp;     // the lamp's flame
uniform float sGlow;    // how much of the lamp's and the floor's warm bounce this surface takes
varying vec3 vSW;
// daylight through the barred window: where the ray back toward the sun passes the open window
float sDay(vec3 w) {
  float t = (sWinZ - w.z) / -sWinDir.z;
  if (t <= 0.0) return 0.0;
  vec3 q = w - sWinDir * t;
  vec2 r = (q.xy - sWinRect.xy) / (sWinRect.zw - sWinRect.xy);
  float soft = 0.02 + 0.006 * t;
  float inside = smoothstep(0.0, soft, r.x) * smoothstep(1.0, 1.0 - soft, r.x) * smoothstep(0.0, soft * 1.5, r.y) * smoothstep(1.0, 1.0 - soft * 1.5, r.y);
  vec2 g = fract(r * vec2(6.0, 4.0));
  float bars = smoothstep(0.0, 0.07 + 0.01 * t, min(g.x, 1.0 - g.x)) * smoothstep(0.0, 0.05 + 0.01 * t, min(g.y, 1.0 - g.y));
  return inside * mix(1.0, bars, 0.85) * (1.0 - smoothstep(4.0, 12.0, t));
}
float sHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float sNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float sMott(vec2 p) { return 0.5 * sNoise(p * 2.3) + 0.3 * sNoise(p * 9.1 + 3.1) + 0.2 * sNoise(p * 31.0 + 7.7); }
// ashlar courses: p.x along the wall, p.y height above the floor; joints softened as painted
float sAshlar(vec2 p) {
  float row = floor(p.y / sCourse);
  float fy = fract(p.y / sCourse);
  float len = 0.8 + 0.55 * sHash(vec2(row, 9.1));
  float bx = (p.x + sHash(vec2(row, 3.7)) * len) / len;
  float col = floor(bx);
  float fx = fract(bx);
  float tone = sHash(vec2(col, row));
  float wob = 0.012 * (sNoise(p * 7.0) - 0.5);
  float jy = smoothstep(0.0, 0.05, fy + wob) * smoothstep(1.0, 0.95, fy + wob);
  float jx = smoothstep(0.0, 0.03, fx + wob) * smoothstep(1.0, 0.97, fx + wob);
  float j = min(jx, jy);
  float edge = 1.0 - 0.6 * sNoise(p * 4.0 + 1.3);
  float chip = smoothstep(0.8, 0.95, sNoise(p * 5.0 + vec2(col * 3.3, row)));
  float big = sNoise(p * 0.45 + 11.0);
  float streak = sNoise(vec2(p.x * 3.0, p.y * 0.35));
  float grime = mix(0.82, 1.0, smoothstep(0.0, 1.2, p.y));
  return (0.8 + 0.32 * tone) * (0.8 + 0.4 * sMott(p)) * (0.85 + 0.3 * big) * (0.92 + 0.12 * streak) * grime
    * mix(0.68 + 0.2 * (1.0 - edge), 1.0, j) * (1.0 - 0.15 * chip);
}
// floor slabs: rows across the room, broken bond
float sSlabs(vec2 p) {
  vec2 q = p / vec2(1.12, 0.94);
  float row = floor(q.y);
  q.x += sHash(vec2(row, 1.3)) * 0.9;
  vec2 c = floor(q);
  vec2 f = fract(q);
  float tone = sHash(c + 0.37);
  float j = min(smoothstep(0.0, 0.012, f.x) * smoothstep(1.0, 0.988, f.x), smoothstep(0.0, 0.014, f.y) * smoothstep(1.0, 0.986, f.y));
  float wear = sNoise(p * 0.7 + 4.0);
  return (0.86 + 0.2 * tone) * (0.86 + 0.28 * sMott(p * 0.8)) * mix(0.62, 1.0, j) * (0.92 + 0.12 * wear);
}
float sWood(vec2 p) {
  float g = sNoise(vec2(p.x * 1.5, p.y * 40.0)) * 0.6 + sNoise(vec2(p.x * 6.0, p.y * 140.0)) * 0.4;
  return 0.8 + 0.4 * g;
}
`;

export class Paint {
  readonly shared: Shared;
  private readonly mats: THREE.Material[] = [];

  constructor(private readonly a: AtelierContext) {
    const DEG = Math.PI / 180;
    this.shared = {
      sPlate: { value: null },
      sOrig: { value: a.original },
      sId: { value: null },
      sReady: { value: 0 },
      sEye: { value: new THREE.Vector3(0, EYE, 0) },
      sPitch: { value: new THREE.Vector2(Math.cos(PITCH * DEG), Math.sin(PITCH * DEG)) },
      sTan: { value: new THREE.Vector2() },
    };
    // the painter's own tangents, recovered from the context (no private kit state)
    const c = a.pixel(1, 0, 10);
    const cam = this.toCamera(c);
    this.shared.sTan.value.set(cam.x / cam.z, cam.y / cam.z);
  }

  private toCamera(p: THREE.Vector3): THREE.Vector3 {
    const { x: cp, y: sp } = this.shared.sPitch.value;
    const d = p.clone().sub(this.shared.sEye.value);
    return new THREE.Vector3(d.x, d.y * cp + d.z * sp, d.y * sp - d.z * cp);
  }

  /**
   * Picks up the cleaned background and the id map from the room shell once it
   * exists (the first frame); `hook` must be an always-rendered mesh.
   */
  attach(hook: THREE.Mesh): void {
    hook.frustumCulled = false;
    hook.onBeforeRender = () => {
      if (this.shared.sReady.value > 0.5) return;
      const wall = this.a.scene.getObjectByName('atelier:back-wall') as THREE.Mesh | undefined;
      const u = (wall?.material as THREE.ShaderMaterial | undefined)?.uniforms;
      const plate = u?.uPlate?.value as THREE.Texture | undefined;
      const id = u?.uIdMap?.value as THREE.Texture | undefined;
      if (plate && id) {
        this.shared.sPlate.value = plate;
        this.shared.sId.value = id;
        this.shared.sReady.value = 1;
      }
    };
  }

  /**
   * src 'plate': background surfaces (paint hidden where any figure stands before them);
   * src 'orig': modelled objects whose outline is erased (paint hidden where one of the
   * `nearer` nearest reliefs covers them).
   */
  material(base: string, pattern: Pattern, src: 'plate' | 'orig' = 'plate', nearer = 0, paint = 0.9, glow = 0.35): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0 });
    const own = {
      sSrc: { value: src === 'orig' ? 1 : 0 },
      sRankT: { value: nearer },
      sPattern: { value: PATTERN[pattern] },
      sPaint: { value: paint },
      sCourse: { value: COURSE },
      sBase: { value: new THREE.Color(base) },
      sWin: { value: 1 },
      sWinDir: { value: WINDOW.dir.clone() },
      sWinRect: { value: new THREE.Vector4(WINDOW.x0, WINDOW.y0, WINDOW.x1, WINDOW.y1) },
      sWinZ: { value: WINDOW.z },
      sLamp: { value: LAMP_FLAME.clone() },
      sGlow: { value: glow },
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.shared, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + GLSL)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 sN = normalize(cross(dFdx(vSW), dFdy(vSW)));
          if (dot(sN, cameraPosition - vSW) < 0.0) sN = -sN;
          vec2 sP = abs(sN.y) > 0.7 ? vSW.xz : (abs(sN.x) > abs(sN.z) ? vec2(vSW.z, vSW.y) : vec2(vSW.x, vSW.y));
          float sPat = sPattern < 0.5 ? 0.88 + 0.24 * sMott(sP * 1.7) : (sPattern < 1.5 ? sAshlar(sP) : (sPattern < 2.5 ? sSlabs(sP) : sWood(sP)));
          vec3 sCol = sBase;
          vec3 sPaintC = vec3(0.0);
          float sW = 0.0;
          vec3 sD = vSW - sEye;
          vec3 sC = vec3(sD.x, sD.y * sPitch.x + sD.z * sPitch.y, sD.y * sPitch.y - sD.z * sPitch.x);
          if (sReady > 0.5 && sC.z > 0.05) {
            vec2 sUv = vec2(0.5 + sC.x / (sC.z * sTan.x) * 0.5, 0.5 - sC.y / (sC.z * sTan.y) * 0.5);
            float sE = min(min(sUv.x, 1.0 - sUv.x), min(sUv.y, 1.0 - sUv.y));
            // sampled from a safe interior margin: the source's outermost pixels are its frame rim
            vec2 sT = vec2(clamp(sUv.x, 0.012, 0.988), 1.0 - clamp(sUv.y, 0.012, 0.988));
            // the painting's local colour, carried a little way past the canvas edge
            vec3 sLow = textureLod(sPlate, sT, 5.0).rgb;
            float sNear = smoothstep(-0.12, 0.0, sE);
            sCol = mix(sBase, sLow, 0.75 * sNear);
            // the painter's own light does not stop at the canvas edge: past it the plate's edge stone,
            // softened and given the modelled courses and slabs, keeps its tone and fades into the room's
            // lit stone over a wide band, so the canvas rectangle never shows as a step
            float sEw = smoothstep(-0.2, 0.0, sE);
            float sFace = smoothstep(0.02, 0.1, dot(sN, normalize(sEye - vSW)));
            vec3 sFill = textureLod(sPlate, sT, 2.5).rgb * mix(1.0, sPat / 0.9, 0.55);
            if (sSrc > 0.5) {
              if (sE > 0.0) {
                // soft coverage of the nearer figures: nine taps of the id map, so its steps do not show
                vec2 sTx = 1.0 / vec2(textureSize(sId, 0));
                float sHid = 0.0;
                for (int i = -1; i <= 1; i++) {
                  for (int j = -1; j <= 1; j++) {
                    float sId0 = texture2D(sId, sT + vec2(float(i), float(j)) * sTx).r * 255.0;
                    sHid += step(0.5, sId0) * step(sId0, sRankT + 0.5);
                  }
                }
                sHid = smoothstep(0.1, 0.9, sHid / 9.0);
                sW = smoothstep(0.0, 0.015, sE) * sFace * (1.0 - sHid);
                sPaintC = texture2D(sOrig, sT).rgb;
              }
            } else {
              // behind a figure the wall and floor keep the painter's light: the cleaned plate's
              // own (inpainted) stone, softened and given the modelled joints, so walking round a
              // figure uncovers stone of the same value instead of a darker figure-shaped patch;
              // the same fill carries the edge strip and everything past the canvas
              float sHid = 1.0 - smoothstep(0.0, 0.03, sE);
              if (sE > 0.0) {
                vec2 sTx = 1.0 / vec2(textureSize(sId, 0));
                float sCov = 0.0;
                for (int i = -1; i <= 1; i++) {
                  for (int j = -1; j <= 1; j++) {
                    sCov += step(0.5, texture2D(sId, sT + vec2(float(i), float(j)) * sTx).r * 255.0);
                  }
                }
                sHid = max(sHid, smoothstep(0.1, 0.9, sCov / 9.0));
              }
              sW = sEw * sFace;
              sPaintC = mix(texture2D(sPlate, sT).rgb, sFill, sHid);
            }
          }
          diffuseColor.rgb = mix(sCol * sPat, sPaintC, sW);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `float sDl = sWin * sDay(vSW) * max(0.0, dot(sN, -sWinDir));
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.86, 0.62) * 2.2 * sDl * (1.0 - sW);
          // low warm light that keeps the vault, ceiling and beams legible: the lamp's glow falling
          // off with distance, and the bounce of the lit floor, strongest on faces turned down
          vec3 sLd = sLamp - vSW;
          float sLamp1 = 1.0 / (1.0 + dot(sLd, sLd) * 0.16) * (0.55 + 0.45 * max(0.0, dot(sN, normalize(sLd))));
          float sBounce = 0.22 + 0.2 * max(0.0, -sN.y);
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.8, 0.56) * sGlow * (sLamp1 + sBounce) * (1.0 - sW * sPaint);
          outgoingLight = mix(outgoingLight, sPaintC, sW * sPaint);
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'socrates-paint';
    this.mats.push(m);
    return m;
  }
}

/** Plain mesh helper: shadows received, cast only when asked. */
export function mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, cast = false): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

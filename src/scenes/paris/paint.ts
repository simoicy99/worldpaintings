import * as THREE from 'three';
import { CAL, EYE } from './calib';
import type { Textures } from './assets';

/**
 * Lambert material that can carry the painter's own marks.
 *
 * A fragment's world position is pushed through the painter's camera to find the
 * canvas pixel that covers it.  `plate` is a cleaned crop of the canvas (movers
 * removed, colours padded) occupying canvas box `box`; it is used only where the
 * surface faces the painter ('front'), on both faces of a rotationally symmetric
 * object ('through'), or with an authored plate for the unseen side ('both').
 * Everything else keeps the authored colour, so side and back volumes are real.
 * Painted pixels keep only part of the scene lighting (the paint already holds
 * the painter's light) and only receive the fog the painter had not yet painted.
 */
export interface PaintOpts {
  tex: Textures;
  plate?: THREE.Texture;
  box?: readonly number[];
  win?: readonly number[];
  feather?: number;
  back?: THREE.Texture;
  mode?: 'front' | 'through' | 'both';
  strength?: number;
  plateAlpha?: boolean;
  /** read registration position/normal from attributes so the mesh can be moved or cloned */
  attr?: boolean;
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture;
  vertexColors?: boolean;
  side?: THREE.Side;
  brush?: number;
  brushScale?: number;
  light?: number;
  /** light level this surface is expected to receive; colours are authored for that level */
  norm?: number;
  face?: [number, number];
  backDim?: number;
  /** closed-form modes: how soft the paint is read on surfaces edge-on to the painter (mip levels) */
  sideBlur?: number;
  alphaMap?: THREE.Texture;
  alphaTest?: number;
  extra?: PaintExtra;
}
export interface PaintExtra {
  key: string;
  uniforms: Record<string, THREE.IUniform>;
  fragDecl: string;
  beforePaint: string;
  afterLight: string;
  defines?: Record<string, string>;
}

const VERT_DECL = /* glsl */ `
varying vec3 vPW;
varying vec3 vPN;
varying vec3 vWP;
#ifdef PAINT_ATTR
attribute vec3 paintPos;
attribute vec3 paintNrm;
#endif
`;
const VERT_MAIN = /* glsl */ `
vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
#ifdef PAINT_ATTR
  vPW = paintPos;
  vPN = paintNrm;
#else
  vPW = vWP;
  vPN = mat3(modelMatrix) * objectNormal;
#endif
`;
const FRAG_DECL = /* glsl */ `
varying vec3 vPW;
varying vec3 vPN;
varying vec3 vWP;
uniform sampler2D uPlate;
uniform sampler2D uBack;
uniform sampler2D uBrush;
uniform vec4 uBox;
uniform vec4 uWin;
uniform vec4 uP;       // strength, feather px, light kept, back dim
uniform vec3 uCal;     // cx, yh, f
uniform vec3 uEye;
uniform vec2 uFace;
uniform vec3 uBrushP;  // scale, amount, 1 / expected light on this kind of surface
float gPaintW = 0.0;
float gPaintDepth = 0.0;
`;
const FRAG_PAINT = /* glsl */ `
{
  vec3 rel = vPW - uEye;
  float dpt = max(-rel.z, 1e-3);
  vec2 ppx = vec2(uCal.x + uCal.z * rel.x / dpt, uCal.y - uCal.z * rel.y / dpt);
  vec3 pn = normalize(vPN);
  #ifdef DOUBLE_SIDED
    pn *= gl_FrontFacing ? 1.0 : -1.0;
  #endif
  float facing = dot(pn, normalize(-rel));
  vec3 an = abs(pn);
  vec2 buv = an.y > 0.6 ? vWP.xz : (an.x > an.z ? vWP.zy : vWP.xy);
  float br = texture2D(uBrush, buv * uBrushP.x).r - 0.5;
  diffuseColor.rgb *= 1.0 + br * uBrushP.y;
  #ifdef PAINT_PLATE
    vec2 tuv = (ppx - uBox.xy) / (uBox.zw - uBox.xy);
    vec2 lo = (ppx - uWin.xy) / uP.y;
    vec2 hi = (uWin.zw - ppx) / uP.y;
    float w = clamp(min(min(lo.x, lo.y), min(hi.x, hi.y)), 0.0, 1.0) * step(0.02, -rel.z);
    #if PAINT_MODE == 0
      vec4 pl = texture2D(uPlate, vec2(tuv.x, 1.0 - tuv.y));
    #else
      // where a closed form turns edge-on to the painter his marks would smear along the
      // depth of the form: read them soft there, so flanks are cloth-coloured, not striped
      float sideBlur = (1.0 - smoothstep(0.08, 0.6, abs(facing))) * uFace.x;
      vec4 pl = texture2D(uPlate, vec2(tuv.x, 1.0 - tuv.y), sideBlur);
    #endif
    #ifdef PAINT_ALPHA
      w *= smoothstep(0.4, 0.92, pl.a);
    #endif
    #if PAINT_MODE == 0
      w *= smoothstep(uFace.x, uFace.y, facing);
    #elif PAINT_MODE == 1
      pl.rgb *= mix(uP.w, 1.0, smoothstep(-0.15, 0.15, facing));
    #else
      vec3 bk = texture2D(uBack, vec2(tuv.x, 1.0 - tuv.y), sideBlur).rgb;
      pl.rgb = mix(bk, pl.rgb, smoothstep(-0.08, 0.12, facing));
      // level tops (shoulders, hat crowns) would smear one canvas row across themselves: keep the darker cloth
      pl.rgb = mix(pl.rgb, min(pl.rgb, bk), smoothstep(0.6, 0.9, abs(pn.y)));
    #endif
    w *= uP.x;
    diffuseColor.rgb = mix(diffuseColor.rgb, pl.rgb, w);
    gPaintW = w;
    gPaintDepth = length(rel);
  #endif
}
`;
const FRAG_LIGHT = /* glsl */ `
vec3 pLit = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
vec3 pRatio = pLit / max(diffuseColor.rgb, vec3(1e-4)) * uBrushP.z;
pRatio = mix(pRatio, mix(vec3(1.0), pRatio, uP.z), gPaintW);
vec3 outgoingLight = diffuseColor.rgb * pRatio + totalEmissiveRadiance;
`;
const FRAG_FOG = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
    float fogP = 1.0 - exp( - fogDensity * fogDensity * gPaintDepth * gPaintDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
    float fogP = smoothstep( fogNear, fogFar, gPaintDepth );
  #endif
  float fogExtra = clamp( ( fogFactor - fogP ) / max( 1.0 - fogP, 1e-3 ), 0.0, 1.0 );
  fogFactor = mix( fogFactor, fogExtra, clamp( gPaintW, 0.0, 1.0 ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
const LIGHT_LINE = 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';

export function paintMaterial(o: PaintOpts): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({
    color: o.color ?? 0xffffff,
    map: o.map ?? null,
    vertexColors: o.vertexColors ?? false,
    side: o.side ?? THREE.FrontSide,
    alphaMap: o.alphaMap ?? null,
    alphaTest: o.alphaTest ?? 0,
  });
  const mode = o.mode === 'through' ? 1 : o.mode === 'both' ? 2 : 0;
  const defines: Record<string, string> = { PAINT_MODE: String(mode), ...(o.extra?.defines ?? {}) };
  if (o.plate) defines.PAINT_PLATE = '';
  if (o.plateAlpha) defines.PAINT_ALPHA = '';
  if (o.attr) defines.PAINT_ATTR = '';
  mat.defines = defines;
  const box = o.box ?? [0, 0, CAL.W, CAL.H];
  const win = o.win ?? box;
  const uniforms: Record<string, THREE.IUniform> = {
    uPlate: { value: o.plate ?? o.tex.brush },
    uBack: { value: o.back ?? o.plate ?? o.tex.brush },
    uBrush: { value: o.tex.brush },
    uBox: { value: new THREE.Vector4(box[0], box[1], box[2], box[3]) },
    uWin: { value: new THREE.Vector4(win[0], win[1], win[2], win[3]) },
    uP: { value: new THREE.Vector4(o.strength ?? 1, o.feather ?? 3, o.light ?? 0.5, o.backDim ?? 0.8) },
    uCal: { value: new THREE.Vector3(CAL.cx, CAL.yh, CAL.f) },
    uEye: { value: EYE.clone() },
    // front mode: facing window; closed-form modes: x = mip bias applied to edge-on surfaces
    uFace: { value: mode === 0 ? new THREE.Vector2(o.face?.[0] ?? 0.02, o.face?.[1] ?? 0.2) : new THREE.Vector2(o.sideBlur ?? 3.5, 0) },
    uBrushP: { value: new THREE.Vector3(o.brushScale ?? 0.45, o.brush ?? 0.16, 1 / (o.norm ?? 1)) },
    ...(o.extra?.uniforms ?? {}),
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_DECL)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_DECL + (o.extra?.fragDecl ?? ''))
      // after the vertex colour has been applied, so paint replaces the authored colour instead of multiplying it
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (o.extra?.beforePaint ?? '') + FRAG_PAINT)
      // the scene's lights are the only light: image-based irradiance would double the overcast sky
      .replace('#include <lights_fragment_maps>', '')
      .replace(LIGHT_LINE, FRAG_LIGHT + (o.extra?.afterLight ?? ''))
      .replace('#include <fog_fragment>', FRAG_FOG);
  };
  const key = 'paris-paint:' + JSON.stringify(defines) + (o.extra?.key ?? '');
  mat.customProgramCacheKey = () => key;
  return mat;
}

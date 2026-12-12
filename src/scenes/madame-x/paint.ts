import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { fillPolygon } from '../../atelier/raster';
import { CAM, KEY, SRC } from './plan';
import { FILL_ORDER, FILLS, uvs, type PX } from './traces';

export interface PaintOptions {
  /** one fill (FILL_ORDER index) for the whole mesh instead of the `aFill` attribute */
  fill?: number;
  /** ambient, key gain, ceiling of the fill's lighting */
  shade?: [number, number, number];
  tint?: string;
  /** world size multiplier of the fill's brushwork */
  tile?: number;
  /** brushwork contrast kept from the fill window (0: flat mean colour) */
  detail?: number;
  /** read an `aAlpha` attribute (fading covers) */
  alpha?: boolean;
  side?: THREE.Side;
  /** backdrop: the original wherever no traced object was stamped, its own paint inside them */
  backdrop?: boolean;
  /** her back: velvet below a smooth low back neckline behind this depth (z), skin above */
  backNeck?: number;
  /**
   * her head: the side turned from the painter carries his paint of the side he saw, through the
   * same image point (a head in pure profile is its own mirror across the plane he looked along)
   */
  mirror?: boolean;
  /**
   * her head's front and back where the painter never saw them: bake_figure_head.py's atlas of the
   * Sargent study, laid along her facing in her head's own frame (sheet pixels: midline x 368, the
   * head's centre at row 343, `scale` metres per sheet pixel)
   */
  head?: { atlas: THREE.Texture; center: THREE.Vector3; facing: THREE.Vector3; up: THREE.Vector3; scale: number };
  /**
   * how squarely (cosine to the painter's ray) a surface must have faced him to carry his paint,
   * fading in between the two: higher keeps a contour's dark edge off a limb's turning side
   */
  facing?: [number, number];
  /**
   * source pixels inside the traced contour before the paint counts as this object's own: the dark
   * line Sargent drew round a limb stays off its turning side
   */
  inset?: number;
  /** a polished skin (her nails): brighter, with a small sharp highlight */
  gloss?: number;
}

/**
 * Paint for the sitter, the table and the studio's own plaster.
 *
 * Every surface the painter saw carries the museum original, projected through his camera; the
 * rest (the far side of her head and gown, the back of the table, the hidden leg, the walls he
 * never looked at) carries its own material's paint: the mean colour of a window of the original
 * chosen per material (skin, hair, velvet, satin, mahogany, gilt, plaster, boards) with that
 * window's brushwork laid over it in world space at life size, lit by the studio's key.
 *
 * "Saw" is decided per fragment from an id map of the traced contours, stamped far to near, so a
 * surface behind her arm or behind the table's end never carries the arm's or the table's paint,
 * and only in proportion to how squarely the surface faced the painter's ray. That ownership is
 * fixed: the opening matches the original because the forms are fitted to his contours, placed on
 * his rays and painted with his colours, not because any surface changes when the viewer stands at
 * his eye.
 */
export class Painting {
  /** painted object id per source pixel (0: the studio's own wall and floor) */
  readonly ids = new Uint8Array(SRC.w * SRC.h);
  readonly idTex: THREE.DataTexture;
  private readonly means: THREE.Vector3[];
  private next = 1;

  constructor(private readonly a: AtelierContext) {
    this.idTex = new THREE.DataTexture(this.ids, SRC.w, SRC.h, THREE.RedFormat, THREE.UnsignedByteType);
    this.idTex.magFilter = THREE.NearestFilter;
    this.idTex.minFilter = THREE.NearestFilter;
    this.idTex.unpackAlignment = 1;
    this.idTex.colorSpace = THREE.NoColorSpace;
    this.means = windowMeans(a);
  }

  /** a new painted object id */
  id(): number {
    return this.next++;
  }

  /** stamps a traced contour (source pixels) as seen-by-the-painter for `id`; later stamps are nearer */
  stamp(id: number, outline: ReadonlyArray<PX>): void {
    fillPolygon(this.ids, SRC.w, SRC.h, uvs(outline), id, true);
    this.idTex.needsUpdate = true;
  }

  /** stamps an outline given in normalised (u, v) */
  stampUV(id: number, outline: ReadonlyArray<readonly [number, number]>): void {
    fillPolygon(this.ids, SRC.w, SRC.h, outline, id, true);
    this.idTex.needsUpdate = true;
  }

  /**
   * Material for a painted object. Geometry carries an `aFill` attribute (index into FILL_ORDER)
   * unless `fill` is given. `id` 0 never shows the original (surfaces the painter did not see).
   */
  material(id: number, o: PaintOptions = {}): THREE.ShaderMaterial {
    const tanV = Math.tan((CAM.fov * Math.PI) / 360);
    const p = CAM.pitch * (Math.PI / 180);
    const rects = FILL_ORDER.map((n) => {
      const [x0, y0, x1, y1] = FILLS[n];
      return new THREE.Vector4(x0 / SRC.w, y0 / SRC.h, x1 / SRC.w, y1 / SRC.h);
    });
    // world metres per fill window width: the canvas is life size near the sitter (1.24 mm/px)
    const tiles = FILL_ORDER.map((n) => (FILLS[n][2] - FILLS[n][0]) * 0.00124 * 1.3 * (o.tile ?? 1));
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uOrig: { value: this.a.original },
        uIds: { value: this.idTex },
        uId: { value: id },
        uEye: { value: this.a.eye.clone() },
        uPitch: { value: new THREE.Vector2(Math.cos(p), Math.sin(p)) },
        uTan: { value: new THREE.Vector2(tanV * (SRC.w / SRC.h), tanV) },
        uRects: { value: rects },
        uTiles: { value: tiles },
        uMeans: { value: this.means },
        uKey: { value: new THREE.Vector3(...KEY).normalize() },
        uShade: { value: new THREE.Vector3(...(o.shade ?? [0.62, 0.5, 1.06])) },
        uTint: { value: new THREE.Color(o.tint ?? '#ffffff') },
        uFixedFill: { value: o.fill ?? -1 },
        uDetail: { value: o.detail ?? 0.75 },
        uUseAlpha: { value: o.alpha ? 1 : 0 },
        uSatin: { value: FILL_ORDER.indexOf('satin') },
        uBackdrop: { value: o.backdrop ? 1 : 0 },
        uBackNeck: { value: o.backNeck ?? 0 },
        uMirror: { value: o.mirror ? 1 : 0 },
        uFace: { value: new THREE.Vector2(...(o.facing ?? [0.2, 0.45])) },
        uInset: { value: new THREE.Vector2((o.inset ?? 0) / SRC.w, (o.inset ?? 0) / SRC.h) },
        uHeadOn: { value: o.head ? 1 : 0 },
        uHeadTex: { value: o.head?.atlas ?? null },
        uHeadC: { value: o.head?.center.clone() ?? new THREE.Vector3() },
        uHeadF: { value: o.head?.facing.clone().normalize() ?? new THREE.Vector3(1, 0, 0) },
        uHeadL: { value: o.head ? new THREE.Vector3().crossVectors(o.head.up, o.head.facing).normalize() : new THREE.Vector3(0, 0, -1) },
        uHeadU: { value: o.head?.up.clone().normalize() ?? new THREE.Vector3(0, 1, 0) },
        uHeadK: { value: o.head?.scale ?? 1 },
        uGloss: { value: o.gloss ?? 0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: o.side ?? THREE.FrontSide,
      transparent: !!o.alpha,
      depthWrite: !o.alpha,
    });
    m.name = `madame-x:paint:${id}`;
    return m;
  }
}

/**
 * The photograph of the canvas carries a ruled rim along each edge: the frame's rebate and shadow,
 * a bright line a few pixels in and a darker band behind it (about 12% darker, 5 to 15 px in from
 * the right edge). Inside the frame it reads as part of the picture; carried on past it into the
 * studio it is a ruled line on the wall, the floor and the table. Within that rim (source pixels per
 * edge: left, right, top, bottom) the canvas is read reflected about the rim's inner line: his own
 * brushwork from just inside it, continuous across the line, and everything further in untouched.
 * Outside the frame the continuation (edges.ts) carries on the same reflection, so the frame line
 * itself is no fold at all.
 */
export const RIM = [26, 18, 8, 10] as const;

export const RIM_GLSL = /* glsl */ `
const vec4 RIM = vec4(${RIM.map((r) => r.toFixed(1)).join(', ')});
// source uv (v down) read in place of uv, near or past an edge: reflected about the rim's inner line
vec2 rimFold(vec2 uv) {
  vec2 px = uv * vec2(${SRC.w}.0, ${SRC.h}.0);
  vec2 far = vec2(${SRC.w}.0, ${SRC.h}.0) - px;
  if (px.x < RIM.x) px.x = 2.0 * RIM.x - px.x;
  else if (far.x < RIM.y) px.x = ${SRC.w}.0 - (2.0 * RIM.y - far.x);
  if (px.y < RIM.z) px.y = 2.0 * RIM.z - px.y;
  else if (far.y < RIM.w) px.y = ${SRC.h}.0 - (2.0 * RIM.w - far.y);
  return px / vec2(${SRC.w}.0, ${SRC.h}.0);
}
`;

/** linear mean colour of each fill window of the original */
function windowMeans(a: AtelierContext): THREE.Vector3[] {
  const img = a.original.image as CanvasImageSource & { width: number; height: number };
  const c = document.createElement('canvas');
  c.width = SRC.w;
  c.height = SRC.h;
  const g = c.getContext('2d', { willReadFrequently: true });
  return FILL_ORDER.map((n) => {
    const [x0, y0, x1, y1] = FILLS[n];
    if (!g) return new THREE.Vector3(0.2, 0.15, 0.1);
    g.drawImage(img, 0, 0, SRC.w, SRC.h);
    const d = g.getImageData(x0, y0, x1 - x0, y1 - y0).data;
    const col = new THREE.Color();
    let r = 0;
    let gg = 0;
    let b = 0;
    const k = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      col.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace);
      r += col.r;
      gg += col.g;
      b += col.b;
    }
    return new THREE.Vector3(r / k, gg / k, b / k);
  });
}

const N = FILL_ORDER.length;

const VERT = /* glsl */ `
attribute float aFill;
attribute float aAlpha;
varying vec3 vW;
varying vec3 vN;
varying float vAlpha;
flat varying float vFill;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(transpose(inverse(mat3(modelMatrix))) * normal);
  vFill = aFill;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FRAG = /* glsl */ `
uniform sampler2D uOrig;
uniform sampler2D uIds;
uniform float uId;
uniform vec3 uEye;
uniform vec2 uPitch;
uniform vec2 uTan;
uniform vec4 uRects[${N}];
uniform float uTiles[${N}];
uniform vec3 uMeans[${N}];
uniform vec3 uKey;
uniform vec3 uShade;
uniform vec3 uTint;
uniform float uFixedFill;
uniform float uDetail;
uniform float uUseAlpha;
uniform float uSatin;
uniform float uBackdrop;
uniform float uBackNeck;
uniform float uMirror;
uniform vec2 uFace;
uniform vec2 uInset;
uniform float uHeadOn;
uniform sampler2D uHeadTex;
uniform vec3 uHeadC;
uniform vec3 uHeadF;
uniform vec3 uHeadL;
uniform vec3 uHeadU;
uniform float uHeadK;
uniform float uGloss;
varying vec3 vW;
varying vec3 vN;
varying float vAlpha;
flat varying float vFill;
${RIM_GLSL}
float tri(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }

// brushwork of window k at world coordinates c: luminance ratio around 1
float brush(int k, vec2 c) {
  vec4 r = uRects[k];
  vec2 size = r.zw - r.xy;
  float tw = uTiles[k];
  float th = tw * size.y / size.x * ${(SRC.h / SRC.w).toFixed(6)};
  // two incommensurate layers so the mirrored repeat never reads as a pattern
  vec2 q1 = vec2(tri(c.x / tw), tri(c.y / th));
  vec2 q2 = vec2(tri(c.x / (tw * 0.61) + 0.37), tri(c.y / (th * 0.73) + 0.21));
  vec3 t1 = texture2D(uOrig, vec2(r.x + q1.x * size.x, 1.0 - (r.y + q1.y * size.y))).rgb;
  vec3 t2 = texture2D(uOrig, vec2(r.x + q2.x * size.x, 1.0 - (r.y + q2.y * size.y))).rgb;
  float m = max(1e-3, lum(uMeans[k]));
  return clamp(0.5 * (lum(t1) + lum(t2)) / m, 0.72, 1.35);
}

void main() {
  vec3 d = vW - uEye;
  float cx = d.x;
  float cy = d.y * uPitch.x + d.z * uPitch.y;
  float cz = d.y * uPitch.y - d.z * uPitch.x;
  vec2 uv = vec2(0.5 + cx / (max(cz, 1e-4) * uTan.x) * 0.5, 0.5 - cy / (max(cz, 1e-4) * uTan.y) * 0.5);
  float inFrame = step(1e-3, cz) * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec2 tc = vec2(uv.x, 1.0 - uv.y);
  float id = texture2D(uIds, tc).r * 255.0;
  float seen = inFrame * step(0.5, uId) * (1.0 - step(0.5, abs(id - uId)));
  if (uInset.x > 0.0) {
    seen *= 1.0 - step(0.5, abs(texture2D(uIds, tc + vec2(uInset.x, 0.0)).r * 255.0 - uId));
    seen *= 1.0 - step(0.5, abs(texture2D(uIds, tc - vec2(uInset.x, 0.0)).r * 255.0 - uId));
    seen *= 1.0 - step(0.5, abs(texture2D(uIds, tc + vec2(0.0, uInset.y)).r * 255.0 - uId));
    seen *= 1.0 - step(0.5, abs(texture2D(uIds, tc - vec2(0.0, uInset.y)).r * 255.0 - uId));
  }
  // his paint, read through the rim's reflection; just past the canvas's edge the same reflection
  // reads on outward, for one strip (frame heights 0.045), so an object he saw crossing the edge
  // (the table) carries his paint on past it instead of changing at the frame line
  const float RA = ${(SRC.w / SRC.h).toFixed(6)};
  vec2 fu = rimFold(clamp(uv, vec2(-0.045 / RA, -0.045), vec2(1.0 + 0.045 / RA, 1.045)));
  vec3 paint = texture2D(uOrig, vec2(fu.x, 1.0 - fu.y)).rgb;
  float idOut = texture2D(uIds, vec2(fu.x, 1.0 - fu.y)).r * 255.0;
  float past = length(vec2(max(max(-uv.x, uv.x - 1.0), 0.0) * RA, max(max(-uv.y, uv.y - 1.0), 0.0)));

  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 fn = normalize(cross(dFdx(vW), dFdy(vW)));
  fn *= dot(fn, n) < 0.0 ? -1.0 : 1.0;
  vec3 toEye = normalize(uEye - vW);
  // paint only where the surface truly faced the painter (grazing faces would smear it)
  float face = smoothstep(uFace.x, uFace.y, dot(n, toEye)) * step(0.0, dot(fn, toEye));
  // his pigment belongs to the surface he saw: the traced object that owns the pixel (fixed id
  // map), weighted by how squarely that surface faced his ray (fixed: his eye, not the viewer's).
  // The same weight holds from every standpoint, the opening included; nothing depends on where
  // the viewer stands except the light's own sheen
  float w = seen * face;
  // past the edge: carried on where the reflected pixel is this same object, then its own paint
  float carry = step(1e-3, cz) * step(1e-6, past) * step(0.5, uId) * (1.0 - step(0.5, abs(idOut - uId)));
  w = max(w, carry * face * (1.0 - smoothstep(0.008, 0.04, past)));
  // a backdrop membrane is the wall or floor behind a traced object. Where his id map says he saw
  // wall (no traced object within six pixels, clear of the dark contour he drew round her) it
  // carries his wall; behind her it carries only its own brushed paint
  if (uBackdrop > 0.5) {
    vec2 dd = vec2(6.0 / ${SRC.w}.0, 6.0 / ${SRC.h}.0);
    float near = id;
    for (int i = 0; i < 8; i++) {
      float t = float(i) * 0.785398;
      near += texture2D(uIds, tc + dd * vec2(cos(t), sin(t))).r * 255.0;
    }
    w = inFrame * (1.0 - step(0.5, near));
  }

  int k = int(uFixedFill >= 0.0 ? uFixedFill : vFill + 0.5);
  if (uBackNeck < 0.0 && vW.z < uBackNeck + 0.08 && (k == 0 || k == 2)) {
    // a low V at the centre of her back, rising to the straps over the shoulder blades and level
    // round her sides with the top of the bodice the painter saw
    float neck = 1.31 - 0.07 * exp(-pow((vW.x - 0.03) / 0.07, 2.0));
    k = vW.y > neck ? 0 : 2;
  }
  float seamD = 1e3;
  if (uBackNeck < 0.0 && vW.z < uBackNeck + 0.08 && (k == 2 || k == 3)) {
    // round her back the bodice ends as a garment does, not on the painter's image row: a basque
    // point at the centre of the back, rising over the hips to meet the line he painted at her sides
    float waist = 0.996 - 0.04 * exp(-pow((vW.x - 0.03) / 0.09, 2.0)) + 0.012 * smoothstep(0.06, 0.16, abs(vW.x - 0.03));
    k = vW.y > waist ? 2 : 3;
    seamD = abs(vW.y - waist);
  }
  vec3 an = pow(abs(n), vec3(4.0));
  an /= (an.x + an.y + an.z);
  float b = brush(k, vW.zy) * an.x + brush(k, vW.xz) * an.y + brush(k, vW.xy) * an.z;
  // the black fabrics' windows hold big folds and highlights: keep only their fine texture
  float detail = (k == int(uSatin + 0.5) || k == int(uSatin - 0.5)) ? uDetail * 0.3 : uDetail;
  vec3 f = uMeans[k] * mix(1.0, b, detail);
  float lam = max(dot(n, uKey), 0.0);
  // the high studio falls into shadow toward the ceiling
  float high = mix(1.0, 0.72, smoothstep(2.2, 4.3, vW.y));
  if (k <= 3) {
    // the sitter (skin, hair, velvet, satin) in Sargent's restrained palette, lit by the skylight
    // key with highlights that stay on the physical folds and move with the viewer
    vec3 V = normalize(cameraPosition - vW);
    float wrap = clamp((dot(n, uKey) + 0.4) / 1.4, 0.0, 1.0);
    float nh = max(dot(n, normalize(uKey + V)), 0.0);
    float nt = max(dot(n, normalize(normalize(vec3(-0.15, 1.0, 0.25)) + V)), 0.0);
    float nv = max(dot(n, V), 0.0);
    vec3 c;
    if (k == 0) {
      // powdered lavender-white lights, cool mauve-grey turning edges, a warm band at the terminator
      c = mix(f * vec3(0.58, 0.54, 0.64), f * 1.1, smoothstep(0.08, 0.86, wrap));
      c += f * vec3(0.14, 0.05, 0.02) * exp(-pow((wrap - 0.34) / 0.15, 2.0));
      c += vec3(0.035, 0.032, 0.034) * pow(nh, 24.0);
      // her contours turn into a soft half-tone against the wall (Sargent's lost edges), never a
      // lit outline
      c *= mix(vec3(0.46, 0.44, 0.48), vec3(1.0), smoothstep(0.05, 0.55, nv));
      // nails: a pinker, paler plate with a sharp highlight of the skylight
      c = mix(c, c * vec3(1.12, 1.02, 1.0) + vec3(0.025, 0.012, 0.012), 0.6 * uGloss);
      c += vec3(0.16, 0.15, 0.15) * uGloss * (pow(nh, 60.0) + 0.5 * pow(nt, 40.0));
    } else if (k == 1) {
      // dark coils with auburn lights on their crowns
      c = f * mix(0.55, 1.2, wrap);
      c += vec3(0.11, 0.045, 0.02) * (pow(nh, 9.0) + 0.6 * pow(nt, 6.0));
    } else if (k == 3) {
      // black satin: a cool slate sheen on fold crests facing the light, a faint grazing lustre
      // hanging satin: each fold is a vertical cylinder, so its lustre is a streak down the crest
      // whose horizontal normal bisects the light and the eye (also for the broad skylight above)
      vec2 nh2 = normalize(n.xz + vec2(1e-5));
      float vert = smoothstep(0.1, 0.6, length(n.xz));
      float aniso = pow(max(dot(nh2, normalize((uKey + V).xz + vec2(1e-5))), 0.0), 28.0) * vert * smoothstep(-0.45, 0.2, dot(n, uKey));
      float sky = pow(max(dot(nh2, normalize((vec3(-0.15, 1.0, 0.25) + V).xz + vec2(1e-5))), 0.0), 16.0) * vert * smoothstep(-0.3, 0.4, n.y + 0.25);
      c = f * mix(0.6, 1.15, wrap);
      c += vec3(0.058, 0.061, 0.068) * (aniso + 0.25 * sky + 0.22 * pow(nh, 40.0)) + vec3(0.01) * pow(1.0 - nv, 3.0) * wrap;
    } else {
      // velvet: soaks the light, a soft rim where it turns away
      c = f * mix(0.65, 1.1, wrap) + vec3(0.03, 0.028, 0.032) * pow(1.0 - nv, 2.5) * wrap;
    }
    f = c * high;
  } else {
    f *= uTint * min(uShade.x + uShade.y * lam, uShade.z) * high;
    if (uGloss > 0.0) {
      // set stones: a small hard glint of the key and of the skylight, moving with the viewer
      vec3 V = normalize(cameraPosition - vW);
      float g1 = pow(max(dot(n, normalize(uKey + V)), 0.0), 50.0);
      float g2 = pow(max(dot(n, normalize(normalize(vec3(-0.15, 1.0, 0.25)) + V)), 0.0), 30.0);
      f += uGloss * (vec3(0.5, 0.48, 0.42) * g1 + vec3(0.14, 0.14, 0.15) * g2);
    }
  }
  if (uMirror > 0.5) {
    // the far side of her head: his paint of the near side, a little out of the key
    float away = smoothstep(0.2, 0.45, -dot(n, toEye)) * inFrame * (1.0 - step(0.5, abs(id - uId)));
    f = mix(f, paint * mix(0.74, 0.98, clamp((dot(n, uKey) + 0.4) / 1.4, 0.0, 1.0)), away);
  }
  if (uHeadOn > 0.5) {
    // her face and her nape from the study sheet, square to her facing, in her head's frame
    vec3 r = vW - uHeadC;
    float s = dot(r, uHeadL) / uHeadK;
    float sy = 343.0 - dot(r, uHeadU) / uHeadK;
    vec2 uvF = vec2((368.0 + s - 120.0) / 1000.0, 1.0 - sy / 724.0);
    vec2 uvB = vec2(0.5 + (368.0 - s - 120.0) / 1000.0, 1.0 - sy / 724.0);
    float inY = step(0.0, uvF.y) * step(uvF.y, 1.0);
    float inF = inY * step(0.002, uvF.x) * step(uvF.x, 0.498);
    float inB = inY * step(0.502, uvB.x) * step(uvB.x, 0.998);
    vec4 cf = texture2D(uHeadTex, uvF);
    vec4 cb = texture2D(uHeadTex, uvB);
    float df = dot(n, uHeadF);
    float lit = mix(0.8, 1.04, clamp((dot(n, uKey) + 0.4) / 1.4, 0.0, 1.0));
    float wF = smoothstep(0.42, 0.78, df) * cf.a * inF;
    f = mix(f, cf.rgb * lit, wF);
    f = mix(f, cb.rgb * lit, smoothstep(0.35, 0.72, -df) * cb.a * inB);
    // where she faces forward the study's face stands alone: no second, painted eye beside it
    w *= 1.0 - wF;
  }

  // the seam where the velvet bodice is sewn to the satin: a fine shadowed line
  f *= mix(0.7, 1.0, smoothstep(0.0012, 0.0045, seamD));
  float alpha = uUseAlpha > 0.5 ? vAlpha : 1.0;
  gl_FragColor = vec4(mix(f, paint, w), alpha);
  #include <colorspace_fragment>
}
`;

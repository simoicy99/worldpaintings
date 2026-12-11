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
  /** satin: hanging folds catching the light, below this height (metres) */
  folds?: number;
  /** backdrop: the original wherever no traced object was stamped, its own paint inside them */
  backdrop?: boolean;
  /** her back: velvet below a smooth low back neckline behind this depth (z), skin above */
  backNeck?: number;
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
 * surface behind her arm or behind the table's end never carries the arm's or the table's paint.
 * At the painter's own eye every visible fragment shows the original, so the opening is exact.
 */
export class Painting {
  private readonly ids = new Uint8Array(SRC.w * SRC.h);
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
        uFolds: { value: o.folds ?? 0 },
        uSatin: { value: FILL_ORDER.indexOf('satin') },
        uBackdrop: { value: o.backdrop ? 1 : 0 },
        uBackNeck: { value: o.backNeck ?? 0 },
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
uniform float uFolds;
uniform float uSatin;
uniform float uBackdrop;
uniform float uBackNeck;
varying vec3 vW;
varying vec3 vN;
varying float vAlpha;
flat varying float vFill;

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
  vec3 paint = texture2D(uOrig, tc).rgb;

  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 fn = normalize(cross(dFdx(vW), dFdy(vW)));
  fn *= dot(fn, n) < 0.0 ? -1.0 : 1.0;
  vec3 toEye = normalize(uEye - vW);
  // paint only where the surface truly faced the painter (grazing faces would smear it)
  float face = smoothstep(0.2, 0.45, dot(n, toEye)) * step(0.0, dot(fn, toEye));
  // 0 at the painter's eye (the opening shows the original exactly), 1 once off his line of sight
  float off = smoothstep(0.003, 0.04, 1.0 - dot(normalize(cameraPosition - vW), toEye));
  float w = mix(inFrame * step(0.5, uId), seen * face, off);
  // a backdrop membrane is the original only while the viewer stands on the painter's exact spot
  // (there the solid figure in front carries the same paint, so the opening is seamless); the
  // instant the viewer walks off it, the membrane is its own clean brushed wall or floor. The
  // per-fragment angle barely moves for the distant back wall under a small step, so the old gate
  // kept projecting a whole second copy of the figure onto the wall; gate on how far the camera
  // has actually travelled from the painter's eye instead, so any nonzero walk cleans the wall.
  if (uBackdrop > 0.5) {
    float moved = smoothstep(0.0, 0.015, length(cameraPosition - uEye));
    w = inFrame * (1.0 - max(off, moved));
  }

  int k = int(uFixedFill >= 0.0 ? uFixedFill : vFill + 0.5);
  if (uBackNeck < 0.0 && vW.z < uBackNeck && (k == 0 || k == 2)) {
    // a low V at the centre of her back, rising to the straps over the shoulder blades
    float neck = 1.31 - 0.07 * exp(-pow((vW.x - 0.03) / 0.07, 2.0));
    k = vW.y > neck ? 0 : 2;
  }
  vec3 an = pow(abs(n), vec3(4.0));
  an /= (an.x + an.y + an.z);
  float b = brush(k, vW.zy) * an.x + brush(k, vW.xz) * an.y + brush(k, vW.xy) * an.z;
  // the black fabrics' windows hold big folds and highlights: keep only their fine texture
  float detail = (k == int(uSatin + 0.5) || k == int(uSatin - 0.5)) ? uDetail * 0.3 : uDetail;
  vec3 f = uMeans[k] * mix(1.0, b, detail);
  if (uFolds > 0.0 && k == int(uSatin + 0.5) && vW.y < uFolds) {
    // satin hanging in long folds: soft ridges with a cool sheen on their crests
    float ph = vW.x * 34.0 + vW.z * 27.0 + sin(vW.y * 3.1 + vW.x * 5.0) * 1.8;
    float fl = sin(ph) * 0.6 + sin(ph * 0.47 + 1.3) * 0.4;
    float on = smoothstep(uFolds, uFolds - 0.25, vW.y);
    f *= 1.0 + on * (0.35 * fl + 2.6 * pow(max(fl, 0.0), 10.0));
  }
  float lam = max(dot(n, uKey), 0.0);
  // the high studio falls into shadow toward the ceiling
  float high = mix(1.0, 0.72, smoothstep(2.2, 4.3, vW.y));
  f *= uTint * min(uShade.x + uShade.y * lam, uShade.z) * high;

  float alpha = uUseAlpha > 0.5 ? vAlpha : 1.0;
  gl_FragColor = vec4(mix(f, paint, w), alpha);
  #include <colorspace_fragment>
}
`;

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { COS_P, EYE, SIN_P, TAN_H, TAN_V, project } from './calib';

/**
 * Paint for de Witte's church, three ways:
 *  - "orig": the original as the painter saw it, projected per fragment through his camera
 *    (principal piers and props: exact at the opening, glued to the stone elsewhere);
 *  - "plate": the same projection of the atelier's cleaned plate (every figure, pier and
 *    chandelier erased), for architecture that stood behind something in the painting;
 *  - patches: clean rectangles of his own paint tiled mirror to mirror in world space,
 *    shaded per vertex toward the window light, for every face he never showed.
 */

/** rectangle of source paint (u, v top-left) and the metres one copy covers */
export interface Patch {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  w: number;
  h: number;
}

export const PLASTER: Patch = { u0: 0.43, v0: 0.42, u1: 0.5, v1: 0.58, w: 0.7, h: 1.6 };
export const PLASTER_SHADE: Patch = { u0: 0.52, v0: 0.42, u1: 0.575, v1: 0.58, w: 0.6, h: 1.6 };
export const PLINTH: Patch = { u0: 0.552, v0: 0.71, u1: 0.578, v1: 0.86, w: 0.7, h: 1.6 };
export const WALL: Patch = { u0: 0.62, v0: 0.03, u1: 0.66, v1: 0.09, w: 1.6, h: 1.6 };
export const WOOD: Patch = { u0: 0.12, v0: 0.705, u1: 0.3, v1: 0.74, w: 1.8, h: 0.5 };
export const WOOD_LIT: Patch = { u0: 0.02, v0: 0.905, u1: 0.18, v1: 0.925, w: 1.4, h: 0.3 };
export const SCREEN_WOOD: Patch = { u0: 0.6, v0: 0.64, u1: 0.665, v1: 0.76, w: 0.9, h: 1.4 };
export const DARK_STONE: Patch = { u0: 0.28, v0: 0.42, u1: 0.33, v1: 0.49, w: 0.6, h: 0.8 };

/** direction toward the windows (left, behind, high): matches the key light in index.ts */
export const SUN = new THREE.Vector3(-0.5, 0.75, 0.45).normalize();

const PAINTER_GLSL = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uCam; // cosP, sinP, tanH, tanV
vec2 painterUV(vec3 w, out float cz) {
  vec3 d = w - uEye;
  float cy = d.y * uCam.x + d.z * uCam.y;
  cz = d.y * uCam.y - d.z * uCam.x;
  float z = max(cz, 1e-3);
  return vec2(0.5 + d.x / (z * uCam.z) * 0.5, 0.5 - cy / (z * uCam.w) * 0.5);
}
`;

function camUniforms(): Record<string, THREE.IUniform> {
  return {
    uEye: { value: new THREE.Vector3(0, EYE, 0) },
    uCam: { value: new THREE.Vector4(COS_P, SIN_P, TAN_H, TAN_V) },
  };
}

const PROJ_VERT = /* glsl */ `
attribute vec3 aShade;
varying vec3 vW;
varying vec3 vShade;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vShade = aShade;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const PROJ_FRAG = /* glsl */ `
${PAINTER_GLSL}
uniform sampler2D uMap;
uniform vec2 uShift;
varying vec3 vW;
varying vec3 vShade;
void main() {
  float cz;
  vec2 uv = clamp(painterUV(vW, cz) + uShift, vec2(0.002), vec2(0.998));
  vec3 c = texture2D(uMap, vec2(uv.x, 1.0 - uv.y)).rgb * vShade;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

const PATCH_VERT = /* glsl */ `
attribute vec3 aShade;
attribute vec2 aTile;
varying vec2 vTile;
varying vec3 vShade;
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vTile = aTile;
  vShade = aShade;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const PATCH_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec4 uRect;
uniform vec3 uTint;
varying vec2 vTile;
varying vec3 vShade;
varying vec3 vW;
float tri(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
void main() {
  vec2 t = vec2(tri(vTile.x), tri(vTile.y));
  vec2 st = uRect.xy + (uRect.zw - uRect.xy) * t;
  vec3 c = texture2D(uMap, vec2(st.x, 1.0 - st.y)).rgb;
  // broad stone-to-stone variation so mirrored copies never read as wallpaper
  vec3 cell = floor(vW * vec3(1.3, 0.9, 1.3));
  c *= 0.93 + 0.12 * hash(cell);
  gl_FragColor = vec4(c * uTint * vShade, 1.0);
  #include <colorspace_fragment>
}
`;

/** Per-world material set. Plate-projected materials start on the original and switch to the
 * cleaned plate as soon as the atelier has built it (found on its room shell). */
export class Paints {
  readonly orig: THREE.ShaderMaterial;
  readonly plate: THREE.ShaderMaterial;
  private readonly patches = new Map<string, THREE.ShaderMaterial>();
  private plateFound = false;

  constructor(private readonly a: AtelierContext) {
    this.orig = this.projected(a.original, 'orig');
    this.plate = this.projected(a.original, 'plate');
  }

  private projected(tex: THREE.Texture, name: string): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      name: `oude-kerk:${name}`,
      uniforms: { ...camUniforms(), uMap: { value: tex }, uShift: { value: new THREE.Vector2() } },
      vertexShader: PROJ_VERT,
      fragmentShader: PROJ_FRAG,
      side: THREE.DoubleSide,
    });
    return m;
  }

  private readonly clones = new Map<string, THREE.ShaderMaterial>();

  /** the original, sampled from a nearby clean stretch (clone stamp for paint a figure hid) */
  shifted(du: number, dv: number): THREE.ShaderMaterial {
    const key = `${du},${dv}`;
    let m = this.clones.get(key);
    if (!m) {
      m = this.projected(this.a.original, `clone ${key}`);
      (m.uniforms.uShift.value as THREE.Vector2).set(du, dv);
      this.clones.set(key, m);
    }
    return m;
  }

  patch(p: Patch, tint: THREE.ColorRepresentation = 0xffffff): THREE.ShaderMaterial {
    const key = `${p.u0},${p.v0},${p.u1},${p.v1}:${new THREE.Color(tint).getHexString()}`;
    let m = this.patches.get(key);
    if (!m) {
      m = new THREE.ShaderMaterial({
        name: 'oude-kerk:patch',
        uniforms: {
          uMap: { value: this.a.original },
          uRect: { value: new THREE.Vector4(p.u0, p.v0, p.u1, p.v1) },
          uTint: { value: new THREE.Color(tint) },
        },
        vertexShader: PATCH_VERT,
        fragmentShader: PATCH_FRAG,
        side: THREE.DoubleSide,
      });
      this.patches.set(key, m);
    }
    return m;
  }

  /** Looks up the atelier's cleaned plate on its room shell (once it exists). */
  resolvePlate(): THREE.Texture | null {
    if (this.plateFound) return this.plate.uniforms.uMap.value as THREE.Texture;
    let found: THREE.Texture | null = null;
    this.a.scene.traverse((o) => {
      if (found) return;
      const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      const u = mat && !Array.isArray(mat) ? mat.uniforms : undefined;
      const t = u?.uPlate?.value as THREE.Texture | undefined;
      if (t && t !== this.a.original) found = t;
    });
    if (found) {
      this.plateFound = true;
      this.plate.uniforms.uMap.value = found;
      for (const f of this.floors) f.uniforms.uPlate.value = found;
      for (const f of this.solids) if (f.userData.plate) f.uniforms.uMap.value = found;
    }
    return found;
  }

  /** hook on an always-drawn mesh: binds the plate on the first frame it exists */
  watch(mesh: THREE.Object3D): void {
    mesh.onBeforeRender = () => {
      if (!this.plateFound) this.resolvePlate();
    };
  }

  readonly floors: THREE.ShaderMaterial[] = [];
  readonly solids: THREE.ShaderMaterial[] = [];
  /** painter-image mask of what stood in front (its plate there is only inpainting) */
  private hide: THREE.Texture | null = null;

  /** rasterises the outlines whose plate is inpainting: solid surfaces never take paint there */
  setHidden(outlines: ReadonlyArray<ReadonlyArray<readonly [number, number]>>, pad = 0.004): void {
    if (typeof document === 'undefined') return;
    const W = 512;
    const H = Math.round(W / this.a.size.aspect);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d');
    if (!g) return;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineWidth = pad * W * 2;
    g.lineJoin = 'round';
    for (const o of outlines) {
      g.beginPath();
      o.forEach(([u, v], i) => (i ? g.lineTo(u * W, v * H) : g.moveTo(u * W, v * H)));
      g.closePath();
      g.fill();
      g.stroke();
    }
    const t = new THREE.CanvasTexture(cv);
    t.flipY = false;
    this.hide = t;
    for (const m of this.solids) if (m.userData.hide) m.uniforms.uHide.value = t;
  }

  /**
   * Solid material: the painter's paint (plate or original) seen from his eye, and its own lit
   * colour and grain as soon as the viewer steps off his line of sight. Nothing is see-through:
   * paint is a surface colour, never a cutout.
   */
  solid(o: { color: THREE.ColorRepresentation; source: 'plate' | 'orig'; grain: 'wood' | 'stone' | 'cloth' | 'skin'; fade?: [number, number] }): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({
      name: `oude-kerk:solid ${o.grain}`,
      uniforms: {
        ...camUniforms(),
        uMap: { value: o.source === 'plate' ? this.plate.uniforms.uMap.value : this.a.original },
        uColor: { value: new THREE.Color(o.color) },
        uFade: { value: new THREE.Vector2(...(o.fade ?? [0.0015, 0.02])) },
        uGrain: { value: { wood: 0, stone: 1, cloth: 2, skin: 3 }[o.grain] },
        uHide: { value: this.hide },
        uUseHide: { value: o.source === 'plate' && this.hide ? 1 : 0 },
      },
      vertexShader: SOLID_VERT,
      fragmentShader: SOLID_FRAG,
      // open lathe ends (inside posts and blocks) stay closed from every side
      side: THREE.DoubleSide,
    });
    m.userData.plate = o.source === 'plate';
    m.userData.hide = o.source === 'plate';
    this.solids.push(m);
    return m;
  }
}

const SOLID_VERT = /* glsl */ `
attribute vec3 aShade;
attribute float aPaint;
varying vec3 vW;
varying vec3 vN;
varying vec3 vShade;
varying float vPaint;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  vShade = aShade;
  vPaint = aPaint;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SOLID_FRAG = /* glsl */ `
${PAINTER_GLSL}
uniform sampler2D uMap;
uniform vec3 uColor;
uniform vec2 uFade;
uniform float uGrain;
uniform sampler2D uHide;
uniform float uUseHide;
varying vec3 vW;
varying vec3 vN;
varying vec3 vShade;
varying float vPaint;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  // own surface: grain running along the member (vertical on posts, along the rails elsewhere)
  vec3 own = uColor;
  if (uGrain < 0.5) {
    float along = abs(n.y) > 0.7 ? dot(vW.xz, vec2(0.7, 0.7)) : vW.y;
    float across = abs(n.y) > 0.7 ? dot(vW.xz, vec2(-0.7, 0.7)) : dot(vW.xz, vec2(abs(n.z), abs(n.x)));
    float g = noise(vec2(across * 38.0, along * 2.2)) * 0.6 + noise(vec2(across * 9.0, along * 0.7)) * 0.4;
    own *= 0.8 + 0.34 * g;
  } else if (uGrain < 1.5) {
    own *= 0.9 + 0.12 * noise(vW.xz * 1.7 + vW.y * 0.9) + 0.05 * noise(vW.xy * 9.0);
  } else if (uGrain < 2.5) {
    own *= 0.88 + 0.16 * noise(vec2(dot(vW.xz, vec2(0.7)) * 22.0, vW.y * 3.0));
  }
  // soft wrap light toward the windows, sky from above, darker underneath
  vec3 c = own * vShade;
  // the painter's paint on the faces he saw, crossfaded out as the viewer leaves his line of sight
  float cz;
  vec2 uv = painterUV(vW, cz);
  vec3 toEye = normalize(uEye - vW);
  vec3 toCam = normalize(cameraPosition - vW);
  float off = smoothstep(uFade.x, uFade.y, 1.0 - dot(toCam, toEye));
  float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float front = vPaint * step(0.05, cz) * smoothstep(0.0, 0.01, e) * smoothstep(-0.05, 0.12, dot(n, toEye)) * (1.0 - off);
  // a viewer much nearer the surface than the painter was sees its own material: his paint there is
  // a few blurred pixels, and its gaps and edges never quite match the modelled members
  float near = length(cameraPosition - vW) / max(0.01, length(uEye - vW));
  front *= smoothstep(0.42, 0.72, near);
  if (front > 0.0 && uUseHide > 0.5) front *= 1.0 - texture2D(uHide, clamp(uv, 0.0, 1.0)).r;
  if (front > 0.0) {
    vec3 p = texture2D(uMap, vec2(clamp(uv.x, 0.002, 0.998), 1.0 - clamp(uv.y, 0.002, 0.998))).rgb;
    c = mix(c, p, front);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

/** position+normal, non-indexed (smooth normals kept where the source had them) */
function prepSolid(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const n = g.index ? g.toNonIndexed() : g;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', n.getAttribute('position'));
  out.setAttribute('normal', n.getAttribute('normal'));
  return out;
}

export interface SolidOptions {
  color: THREE.ColorRepresentation;
  source?: 'plate' | 'orig';
  grain?: 'wood' | 'stone' | 'cloth' | 'skin';
  light?: number;
  /** triangles whose painter-image centroid passes may take the paint (default: all) */
  paint?: (u: number, v: number) => boolean;
  castShadow?: boolean;
  fade?: [number, number];
}

/**
 * One solid, opaque, single-sided mesh from many parts (world-space geometry): smooth normals,
 * per-vertex window light and the paint/own crossfade of `Paints.solid`.
 */
export function solidMesh(paints: Paints, parts: THREE.BufferGeometry[], o: SolidOptions, parent: THREE.Object3D, name: string): THREE.Mesh {
  const gs = parts.map(prepSolid);
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g of gs) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const q = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(q.getX(i), q.getY(i), q.getZ(i));
    }
    g.dispose();
  }
  const shade: number[] = [];
  const paint: number[] = [];
  const n = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.length; i += 9) {
    c.set((pos[i] + pos[i + 3] + pos[i + 6]) / 3, (pos[i + 1] + pos[i + 4] + pos[i + 7]) / 3, (pos[i + 2] + pos[i + 5] + pos[i + 8]) / 3);
    const q = project(c);
    const ok = !o.paint || (q !== null && o.paint(q.u, q.v)) ? 1 : 0;
    for (let k = 0; k < 3; k++) {
      n.set(nor[i + k * 3], nor[i + k * 3 + 1], nor[i + k * 3 + 2]).normalize();
      shade.push(...sunShade(n, o.light ?? 1));
      paint.push(ok);
    }
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  bg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  bg.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 3));
  bg.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
  bg.computeBoundingSphere();
  const m = new THREE.Mesh(bg, paints.solid({ color: o.color, source: o.source ?? 'plate', grain: o.grain ?? 'wood', fade: o.fade }));
  m.name = name;
  m.castShadow = o.castShadow ?? true;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------------ geometry painting */

export interface PaintOptions {
  /** projection for faces the painter saw: 'orig' | 'plate' | null (never projected) */
  proj: 'orig' | 'plate' | null;
  /** patch for every other face */
  patch: Patch;
  tint?: THREE.ColorRepresentation;
  /** projected faces must have their source centroid inside this test (the painted object) */
  keep?: (u: number, v: number) => boolean;
  /** faces whose source centroid falls here use `cover` instead (something stood in front) */
  hidden?: (u: number, v: number) => boolean;
  cover?: Patch;
  /** for 'orig' faces a figure hid: offset (du, dv) to clean paint to clone, or null for the shaded patch */
  clone?: (u: number, v: number) => [number, number] | null;
  /** patch tile frame: 'wall' (horizontal along the face, y up) or 'ring' (around an axis) */
  axis?: THREE.Vector3;
  /** base shade multiplier of patch faces */
  light?: number;
  castShadow?: boolean;
  /** least cosine between a face and the painter's ray for it to take projected paint */
  minFacing?: number;
  /** additionally hide faces facing the painter but occluded by these (plan circles) */
  occluders?: Array<[number, number, number]>;
}

const V = () => new THREE.Vector3();

/** Shade toward the window light: soft wrap, a little sky from above. */
export function sunShade(n: THREE.Vector3, light = 1): [number, number, number] {
  const d = n.dot(SUN);
  const k = (0.56 + 0.5 * Math.max(0, d) + 0.12 * Math.max(0, n.y) - 0.08 * Math.max(0, -n.y)) * light;
  // warm in the light, cool and a touch green in shade, as he painted the stone
  const w = Math.max(0, d);
  return [k * (0.97 + 0.06 * w), k * (0.98 + 0.02 * w), k * (1.0 - 0.05 * w)];
}

function segmentBlocked(p: THREE.Vector3, occ: Array<[number, number, number]>): boolean {
  // plan segment from the painter (0,0) to p against circles
  for (const [cx, cz, r] of occ) {
    const L2 = p.x * p.x + p.z * p.z;
    const t = Math.max(0, Math.min(1, (cx * p.x + cz * p.z) / L2));
    if (t > 0.98) continue;
    const qx = p.x * t - cx;
    const qz = p.z * t - cz;
    if (qx * qx + qz * qz < r * r) return true;
  }
  return false;
}

/**
 * Splits any geometry into a projected mesh (faces the painter saw of this object) and a
 * patch mesh (everything else), both added to `parent`. World matrices must be current
 * (geometry is taken in parent space; pass `toWorld` if the parent is transformed).
 */
export function paintMesh(
  paints: Paints,
  geo: THREE.BufferGeometry,
  o: PaintOptions,
  parent: THREE.Object3D,
  name: string,
): THREE.Mesh[] {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  parent.updateWorldMatrix(true, false);
  const M = parent.matrixWorld;
  const proj = { p: [] as number[], s: [] as number[] };
  const clean: Record<string, number[]> = {};
  const pat: Record<string, { p: number[]; s: number[]; t: number[] }> = {};
  const a = V();
  const b = V();
  const c = V();
  const wa = V();
  const wb = V();
  const wc = V();
  const n = V();
  const cen = V();
  const toEye = V();
  const eye = new THREE.Vector3(0, EYE, 0);
  const axis = o.axis;
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    wa.copy(a).applyMatrix4(M);
    wb.copy(b).applyMatrix4(M);
    wc.copy(c).applyMatrix4(M);
    n.subVectors(wb, wa).cross(V().subVectors(wc, wa));
    if (n.lengthSq() < 1e-14) continue;
    n.normalize();
    cen.copy(wa).add(wb).add(wc).divideScalar(3);
    toEye.subVectors(eye, cen).normalize();
    const facing = n.dot(toEye);
    let projected = false;
    let cleaned = false;
    let cleanKey = '';
    let patchKey: 'main' | 'cover' = 'main';
    if (o.proj && facing > (o.minFacing ?? 0.04)) {
      // all corners near the frame and the centroid inside it (the shader clamps at the edge)
      const qs = [project(wa), project(wb), project(wc)];
      const qc = project(cen);
      const inside = qc && qc.u > 0 && qc.u < 1 && qc.v > 0 && qc.v < 1 && qs.every((q) => q && q.u > -0.06 && q.u < 1.06 && q.v > -0.06 && q.v < 1.06);
      if (inside && qc) {
        const occluded = o.occluders ? segmentBlocked(cen, o.occluders) : false;
        // something stood in front: on 'orig' faces clone clean paint nearby or take the shaded stone patch;
        // plate faces (whose plate there is inpainted) take the cover patch
        if (o.hidden && o.hidden(qc.u, qc.v)) {
          const sh = o.proj === 'orig' && !occluded ? o.clone?.(qc.u, qc.v) : undefined;
          if (sh) {
            cleanKey = `${sh[0]},${sh[1]}`;
            cleaned = true;
          } else if (o.proj === 'orig') patchKey = 'main';
          else patchKey = 'cover';
        }
        else if (!occluded && (!o.keep || o.keep(qc.u, qc.v))) projected = true;
      }
    }
    if (cleaned) {
      const cb = (clean[cleanKey] ??= []);
      for (const w of [wa, wb, wc]) cb.push(w.x, w.y, w.z);
      continue;
    }
    if (projected) {
      for (const w of [wa, wb, wc]) {
        proj.p.push(w.x, w.y, w.z);
        proj.s.push(1, 1, 1);
      }
      continue;
    }
    const key = patchKey;
    const bucket = (pat[key] ??= { p: [], s: [], t: [] });
    const nn = n.clone();
    const sh = sunShade(nn, o.light ?? 1);
    const pt = key === 'cover' ? o.cover ?? o.patch : o.patch;
    const ws = [wa, wb, wc];
    let tiles: Array<[number, number]>;
    if (Math.abs(nn.y) > 0.75) {
      tiles = ws.map((w) => [w.x / pt.w, w.z / pt.h]);
    } else if (axis) {
      // around the pier: arc length, the seam turned to the side away from the painter
      const ang = ws.map((w) => Math.atan2(w.x - axis.x, w.z - axis.z));
      if (Math.max(...ang) - Math.min(...ang) > Math.PI) for (let k = 0; k < 3; k++) if (ang[k] < 0) ang[k] += Math.PI * 2;
      tiles = ws.map((w, k) => [(ang[k] * Math.max(0.3, Math.hypot(w.x - axis.x, w.z - axis.z))) / pt.w, -w.y / pt.h]);
    } else {
      const hx = -nn.z;
      const hz = nn.x;
      const hl = Math.hypot(hx, hz) || 1;
      tiles = ws.map((w) => [(w.x * hx + w.z * hz) / hl / pt.w, -w.y / pt.h]);
    }
    for (let k = 0; k < 3; k++) {
      const w = ws[k];
      bucket.p.push(w.x, w.y, w.z);
      bucket.s.push(...(key === 'cover' ? ([1, 1, 1] as [number, number, number]) : sh));
      bucket.t.push(tiles[k][0] * 2, tiles[k][1] * 2);
    }
  }
  const out: THREE.Mesh[] = [];
  const make = (p: number[], s: number[], t: number[] | null, mat: THREE.Material, suffix: string) => {
    if (!p.length) return;
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    bg.setAttribute('aShade', new THREE.Float32BufferAttribute(s, 3));
    if (t) bg.setAttribute('aTile', new THREE.Float32BufferAttribute(t, 2));
    bg.computeVertexNormals();
    bg.computeBoundingSphere();
    const m = new THREE.Mesh(bg, mat);
    m.name = `${name}:${suffix}`;
    m.castShadow = o.castShadow ?? true;
    m.receiveShadow = false;
    // positions are in world space: parents are untransformed groups of the atelier root
    out.push(m);
    parent.add(m);
  };
  if (o.proj) make(proj.p, proj.s, null, o.proj === 'orig' ? paints.orig : paints.plate, 'painted');
  for (const [k, p] of Object.entries(clean)) {
    const [du, dv] = k.split(',').map(Number);
    make(p, p.map(() => 1), null, paints.shifted(du, dv), `clone ${k}`);
  }
  if (pat.main) make(pat.main.p, pat.main.s, pat.main.t, paints.patch(o.patch, o.tint), 'stone');
  if (pat.cover) make(pat.cover.p, pat.cover.s, pat.cover.t, paints.patch(o.cover ?? o.patch, 0xd6d0c4), 'cover');
  if (g !== geo) g.dispose();
  return out;
}

/* ------------------------------------------------------------------ the church floor */

const FLOOR_VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FLOOR_FRAG = /* glsl */ `
${PAINTER_GLSL}
uniform sampler2D uPlate;
uniform vec2 uAxis;      // arcade direction in plan
uniform vec3 uSun;       // toward the windows
uniform vec3 uStone0;
uniform vec3 uStone1;
uniform vec3 uJoint;
uniform vec3 uLight;
varying vec3 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // flagstones laid along the arcade: rows 1.05 m, slabs 0.75-1.9 m, grave slabs among them
  vec2 q = vec2(dot(vW.xz, uAxis), dot(vW.xz, vec2(-uAxis.y, uAxis.x)));
  float rowW = 1.05;
  float row = floor(q.y / rowW);
  float fy = fract(q.y / rowW);
  float len = 0.75 + 1.1 * hash(vec2(row, 7.0));
  float shift = hash(vec2(row, 3.0)) * len;
  float col = floor((q.x + shift) / len);
  float fx = fract((q.x + shift) / len);
  float id = hash(vec2(row, col));
  float jw = 0.018 / len;
  float joint = min(min(smoothstep(0.0, jw, fx), smoothstep(1.0, 1.0 - jw, fx)), min(smoothstep(0.0, 0.016, fy), smoothstep(1.0, 0.984, fy)));
  vec3 stone = mix(uStone0, uStone1, id);
  // worn, faintly mottled surface; grave slabs (one in seven) a little paler with an incised border
  float grave = step(0.86, id);
  stone = mix(stone, stone * 1.22 + 0.02, grave);
  float border = grave * (1.0 - min(min(smoothstep(0.05, 0.065, fx), smoothstep(0.95, 0.935, fx)), min(smoothstep(0.07, 0.09, fy), smoothstep(0.93, 0.91, fy))));
  border *= step(0.04, fx) * step(fx, 0.96) * step(0.06, fy) * step(fy, 0.94);
  stone *= 1.0 - 0.25 * border;
  // a small brass plate let into the centre of each grave slab
  float plateX = (fx - 0.5) * len;
  float plateY = (fy - 0.5) * rowW;
  float plate = grave * (1.0 - smoothstep(0.1, 0.115, abs(plateX))) * (1.0 - smoothstep(0.1, 0.115, abs(plateY)));
  stone = mix(stone, vec3(0.6, 0.46, 0.22) * (0.9 + 0.2 * noise(vW.xz * 30.0)), plate * 0.9);
  stone *= 0.88 + 0.2 * noise(vW.xz * 2.3) + 0.06 * noise(vW.xz * 11.0);
  // rubbing wear: slab centres polished pale where feet cross them, the edges left darker
  float rub = smoothstep(0.35, 0.8, noise(vW.xz * 0.9 + 2.0)) * smoothstep(0.08, 0.45, fx * (1.0 - fx)) * smoothstep(0.08, 0.45, fy * (1.0 - fy));
  stone = mix(stone, stone * 1.14 + 0.012, rub * 0.7);
  // stone chips: one slab corner in two has a crumbled notch, fresh pale stone about 3 cm in
  float cornerX = step(0.5, hash(vec2(row + 0.5, col + 9.0)));
  float cornerY = step(0.5, hash(vec2(row + 3.0, col + 0.5)));
  float chipOn = step(0.45, hash(vec2(row, col + 9.0)));
  float chipD = length(vec2(abs(fx - cornerX) * len, abs(fy - cornerY) * rowW) - vec2(0.03));
  stone = mix(stone, stone * 1.3 + 0.02, chipOn * (1.0 - smoothstep(0.012, 0.02, chipD)));
  vec3 c = mix(uJoint, stone, joint);
  // bands of window light laid across the floor from the windows behind and left
  vec2 sd = normalize(vec2(uSun.x, uSun.z));
  float along = dot(vW.xz, vec2(-sd.y, sd.x));
  float band = smoothstep(0.25, 0.65, sin(along * 0.62 + 1.3)) * smoothstep(0.3, 0.75, noise(vW.xz * 0.21 + 4.0));
  c = mix(c, c * uLight, band * 0.55);
  // inside the frame: the painted floor itself (cleaned plate), feathered at the frame edge
  float cz;
  vec2 uv = painterUV(vW, cz);
  float e = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
  float wf = cz > 0.05 ? smoothstep(0.004, 0.05, e + (noise(vW.xz * 1.7) - 0.5) * 0.03) * step(0.0, e) : 0.0;
  if (wf > 0.0) {
    vec3 p = texture2D(uPlate, vec2(clamp(uv.x, 0.0, 1.0), 1.0 - clamp(uv.y, 0.0, 1.0))).rgb;
    c = mix(c, p, wf);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}
`;

export function floorMaterial(paints: Paints, axis: [number, number]): THREE.ShaderMaterial {
  const lin = (hex: string) => new THREE.Color(hex);
  const m = new THREE.ShaderMaterial({
    name: 'oude-kerk:floor',
    uniforms: {
      ...camUniforms(),
      uPlate: { value: paints.plate.uniforms.uMap.value },
      uAxis: { value: new THREE.Vector2(axis[0], axis[1]) },
      uSun: { value: SUN.clone() },
      uStone0: { value: lin('#3b3a35') },
      uStone1: { value: lin('#57544b') },
      uJoint: { value: lin('#24231f') },
      uLight: { value: new THREE.Vector3(1.9, 1.75, 1.45) },
    },
    vertexShader: FLOOR_VERT,
    fragmentShader: FLOOR_FRAG,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  paints.floors.push(m);
  return m;
}

/** point-in-polygon on (u, v) outlines */
export function inside(outline: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** outline test grown by `pad` (source units) */
export function near(outline: ReadonlyArray<readonly [number, number]>, pad: number): (u: number, v: number) => boolean {
  return (u, v) => {
    if (inside(outline, u, v)) return true;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ax, ay] = outline[j];
      const [bx, by] = outline[i];
      const ex = bx - ax;
      const ey = by - ay;
      const l2 = ex * ex + ey * ey;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * ex + (v - ay) * ey) / l2)) : 0;
      if (Math.hypot(ax + ex * t - u, ay + ey * t - v) < pad) return true;
    }
    return false;
  };
}

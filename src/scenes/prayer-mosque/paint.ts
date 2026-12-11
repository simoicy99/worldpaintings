import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ASPECT, COS_P, EYE, FOV, PITCH, SIN_P, TAN_H, TAN_V } from './calib';

/**
 * Paint for the mosque.
 *
 * Every modelled surface is a kit material (lit, brush grain, shadows) whose colour is its
 * own stone, timber or cloth. Where the painter saw that surface, Gérôme's paint is laid on it,
 * projected through the painter's camera, so the opening is the painting and the paint stays
 * glued to the stone as one walks. Two tests keep paint where it belongs:
 *  - painter visibility: a one-time depth pass from the painter's eye over every modelled
 *    surface (and every relief). A face hidden behind something nearer (a column behind the
 *    red robe, the far side of a pier) shows its own colour, never the nearer object's paint;
 *  - for erased principal objects ('object' mode), only pixels where the original differs from
 *    the atelier's cleaned plate count as the object's paint (so a column that sits a few
 *    centimetres off its painted silhouette does not wear a strip of background).
 */

export type PaintMode = 'paint' | 'object' | 'none' | 'outside';

const INJECT = /* glsl */ `
uniform sampler2D uPmOrig;
uniform sampler2D uPmPlate;
uniform sampler2D uPmVis;
uniform vec4 uPmCam;
uniform vec3 uPmEye;
uniform float uPmVisOn;
uniform float uPmPlateOn;
uniform float uPmMode;
uniform float uPmFace;
uniform float uPmFade;
float pmUnpack(vec4 c) { return c.r + c.g / 255.0; }
`;

const APPLY = /* glsl */ `
{
  vec3 pd = vAtW - uPmEye;
  float pcy = pd.y * uPmCam.x + pd.z * uPmCam.y;
  float pcz = pd.y * uPmCam.y - pd.z * uPmCam.x;
  float pin = 0.0;
  vec3 ppaint = vec3(0.0);
  if (pcz > 0.08 && uPmMode > 0.5 && uPmMode < 2.5) {
    vec2 puv = vec2(0.5 + pd.x / (pcz * uPmCam.z) * 0.5, 0.5 - pcy / (pcz * uPmCam.w) * 0.5);
    vec2 pt = vec2(puv.x, 1.0 - puv.y);
    float pedge = min(min(puv.x, 1.0 - puv.x), min(puv.y, 1.0 - puv.y));
    pin = smoothstep(0.0, 0.003, pedge);
    ppaint = texture2D(uPmOrig, pt).rgb;
    // how far the viewer has stepped from the painter's eye
    float pdisp = length(cameraPosition - uPmEye);
    vec3 pfn = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
    pfn *= dot(pfn, vAtN) < 0.0 ? -1.0 : 1.0;
    vec3 pn = normalize(normalize(vAtN) + pfn);
    float pf = dot(pn, normalize(-pd));
    pin *= smoothstep(uPmFace, uPmFace + 0.16, pf);
    if (uPmVisOn > 0.5) {
      float pnear = pmUnpack(texture2D(uPmVis, pt));
      float pmine = 0.25 / pcz;
      pin *= smoothstep(0.935, 0.975, pmine / max(pnear, 1e-6));
    }
    if (uPmPlateOn > 0.5) {
      if (uPmMode < 1.5) {
        // an erased object's paint belongs on its own model: on fabric behind it, once the viewer
        // leaves the painter's eye, show the modelled stone and timber (a wide, soft mask, so no
        // ghost or speckle of the lamp survives on the arch behind it)
        float pwide = smoothstep(0.015, 0.05, length(sqrt(textureLod(uPmOrig, pt, 2.5).rgb) - sqrt(textureLod(uPmPlate, pt, 2.5).rgb)));
        pin *= 1.0 - pwide * smoothstep(0.04, 0.5, pdisp);
      } else {
        pin *= smoothstep(0.03, 0.075, length(sqrt(textureLod(uPmOrig, pt, 1.0).rgb) - sqrt(textureLod(uPmPlate, pt, 1.0).rgb)));
      }
    }
    // small modelled things hand over from Gerome's paint to their own colours as you approach
    if (uPmFade > 0.0) pin *= 1.0 - smoothstep(0.15, uPmFade, pdisp);
  }
  outgoingLight = mix(outgoingLight, ppaint, pin);
  if (uPmMode > 2.5) {
    // 'outside': a surface that only exists where the painter did not look (fades out inside his frame)
    float oin = 0.0;
    if (pcz > 0.08) {
      vec2 ouv = vec2(0.5 + pd.x / (pcz * uPmCam.z) * 0.5, 0.5 - pcy / (pcz * uPmCam.w) * 0.5);
      float oedge = min(min(ouv.x, 1.0 - ouv.x), min(ouv.y, 1.0 - ouv.y));
      oin = smoothstep(-0.01, 0.05, oedge);
    }
    diffuseColor.a *= 1.0 - oin;
  }
}
`;

const DEPTH_VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const DEPTH_FRAG = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uCam;
varying vec3 vW;
void main() {
  vec3 d = vW - uEye;
  float cz = d.y * uCam.y - d.z * uCam.x;
  float v = clamp(0.25 / max(cz, 0.26), 0.0, 0.996) * 255.0;
  float hi = floor(v);
  gl_FragColor = vec4(hi / 255.0, fract(v), 0.0, 1.0);
}
`;

interface Shared {
  uPmOrig: THREE.IUniform<THREE.Texture>;
  uPmPlate: THREE.IUniform<THREE.Texture | null>;
  uPmVis: THREE.IUniform<THREE.Texture>;
  uPmCam: THREE.IUniform<THREE.Vector4>;
  uPmEye: THREE.IUniform<THREE.Vector3>;
  uPmVisOn: THREE.IUniform<number>;
  uPmPlateOn: THREE.IUniform<number>;
}

export class Painter3 {
  private readonly shared: Shared;
  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly occluders: THREE.Mesh[] = [];
  private readonly target: THREE.WebGLRenderTarget;
  private readonly depthMat: THREE.ShaderMaterial;
  private done = false;

  constructor(private readonly a: AtelierContext) {
    const w = a.size.width;
    const h = a.size.height;
    this.target = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
    this.target.texture.colorSpace = THREE.NoColorSpace;
    this.shared = {
      uPmOrig: { value: a.original },
      uPmPlate: { value: null },
      uPmVis: { value: this.target.texture },
      uPmCam: { value: new THREE.Vector4(COS_P, SIN_P, TAN_H, TAN_V) },
      uPmEye: { value: new THREE.Vector3(0, EYE, 0) },
      uPmVisOn: { value: 0 },
      uPmPlateOn: { value: 0 },
    };
    this.depthMat = new THREE.ShaderMaterial({
      uniforms: { uEye: { value: new THREE.Vector3(0, EYE, 0) }, uCam: { value: new THREE.Vector4(COS_P, SIN_P, TAN_H, TAN_V) } },
      vertexShader: DEPTH_VERT,
      fragmentShader: DEPTH_FRAG,
      side: THREE.DoubleSide,
    });
    // free the GPU side once the world leaves the scene
    a.scene.addEventListener('removed', () => {
      this.target.dispose();
      this.depthMat.dispose();
    });
  }

  /**
   * Material of colour `color` carrying projected paint in `mode`. `face` is the minimum
   * cosine between a face and the painter's ray before paint is laid (grazing paint smears).
   */
  mat(color: string, mode: PaintMode = 'paint', opts: { vc?: boolean; face?: number; side?: THREE.Side; rough?: number; map?: THREE.Texture; glow?: number; fade?: number } = {}): THREE.MeshStandardMaterial {
    const key = `${color}|${mode}|${opts.vc ? 1 : 0}|${opts.face ?? 0.05}|${opts.side ?? 0}|${opts.rough ?? 0.92}|${opts.map?.uuid ?? ''}|${opts.glow ?? 0}|${opts.fade ?? 0}`;
    const hit = this.cache.get(key);
    if (hit) return hit;
    const m = this.a.material(color);
    m.vertexColors = !!opts.vc;
    if (opts.side !== undefined) m.side = opts.side;
    m.roughness = opts.rough ?? 0.92;
    if (opts.map) m.map = opts.map;
    if (mode === 'outside') {
      m.transparent = true;
      m.depthWrite = false;
    }
    // bounce light from the sunlit paving for surfaces facing down (ceilings, soffits)
    if (opts.glow) m.emissive = new THREE.Color(color).multiplyScalar(opts.glow);
    const prev = m.onBeforeCompile;
    const modeVal = mode === 'none' ? 0 : mode === 'paint' ? 1 : mode === 'object' ? 2 : 3;
    const face = opts.face ?? 0.05;
    m.onBeforeCompile = (shader, renderer) => {
      prev.call(m, shader, renderer);
      Object.assign(shader.uniforms, this.shared);
      shader.uniforms.uPmMode = { value: modeVal };
      shader.uniforms.uPmFace = { value: face };
      shader.uniforms.uPmFade = { value: opts.fade ?? 0 };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + INJECT)
        .replace('#include <opaque_fragment>', APPLY + '\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'prayer-mosque-paint';
    this.cache.set(key, m);
    return m;
  }

  /** a mesh of ours: shadows on, and an occluder in the painter-visibility pass */
  mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, occlude = true): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    if (occlude) this.occluders.push(m);
    return m;
  }

  /** count a mesh made elsewhere (a relief's volume) as an occluder */
  occluder(o: THREE.Object3D): void {
    o.traverse((c) => {
      if ((c as THREE.Mesh).isMesh) this.occluders.push(c as THREE.Mesh);
    });
  }

  /**
   * Installs the one-time painter pass: a mesh drawn first in the frame renders every occluder
   * from the painter's eye into an inverse-depth map, then finds the atelier's cleaned plate.
   */
  install(): void {
    const root = this.a.scene;
    root.updateMatrixWorld(true);
    const depthScene = new THREE.Scene();
    for (const o of this.occluders) {
      const twin = new THREE.Mesh(o.geometry, this.depthMat);
      twin.matrixAutoUpdate = false;
      twin.matrix.copy(o.matrixWorld);
      twin.frustumCulled = false;
      depthScene.add(twin);
    }
    depthScene.updateMatrixWorld(true);
    const cam = new THREE.PerspectiveCamera(FOV, ASPECT, 0.2, 600);
    cam.position.set(0, EYE, 0);
    cam.rotation.order = 'YXZ';
    cam.rotation.set((PITCH * Math.PI) / 180, 0, 0);
    cam.updateMatrixWorld(true);

    const hookGeo = new THREE.BufferGeometry();
    hookGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, -50, 0, 0.001, -50, 0, 0, -50, 0.001], 3));
    const hookMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false });
    const hook = new THREE.Mesh(hookGeo, hookMat);
    hook.name = 'prayer-mosque:painter-pass';
    hook.frustumCulled = false;
    hook.renderOrder = -1000;
    hook.onBeforeRender = (renderer) => {
      if (this.done) return;
      this.done = true;
      const prevTarget = renderer.getRenderTarget();
      const prevAuto = renderer.shadowMap.autoUpdate;
      const prevClear = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this.target);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, true, true);
      renderer.render(depthScene, cam);
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClear, prevAlpha);
      renderer.shadowMap.autoUpdate = prevAuto;
      this.shared.uPmVisOn.value = 1;
      // the cleaned plate lives on the atelier's room shell
      root.traverse((o) => {
        if (this.shared.uPmPlate.value) return;
        const mat = (o as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
        const u = mat && !Array.isArray(mat) ? (mat as THREE.ShaderMaterial).uniforms : undefined;
        const t = u?.uPlate?.value as THREE.Texture | undefined;
        if (t && t !== this.a.original) this.shared.uPmPlate.value = t;
      });
      this.shared.uPmPlateOn.value = this.shared.uPmPlate.value ? 1 : 0;
      for (const c of depthScene.children) depthScene.remove(c);
    };
    root.add(hook);
  }
}

/* ------------------------------------------------------------------ geometry building */

/** Accumulates flat-shaded triangles with per-vertex colours into one geometry. */
export class Builder {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly nrm: number[] = [];
  private c = new THREE.Color(1, 1, 1);

  color(hex: string | THREE.Color): this {
    this.c = typeof hex === 'string' ? new THREE.Color(hex) : hex.clone();
    return this;
  }

  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, n?: [THREE.Vector3, THREE.Vector3, THREE.Vector3]): this {
    const fn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
    const ns = n ?? [fn, fn, fn];
    for (const [p, q] of [
      [a, ns[0]],
      [b, ns[1]],
      [c, ns[2]],
    ] as const) {
      this.pos.push(p.x, p.y, p.z);
      this.nrm.push(q.x, q.y, q.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
    return this;
  }

  /** quad a-b-c-d counter-clockwise seen from outside */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): this {
    return this.tri(a, b, c).tri(a, c, d);
  }

  /** oriented box from a centre, three half-axis vectors */
  obox(c: THREE.Vector3, ax: THREE.Vector3, ay: THREE.Vector3, az0: THREE.Vector3): this {
    // keep the frame right-handed so every face winds outward (the box is symmetric)
    const az = new THREE.Vector3().crossVectors(ax, ay).dot(az0) < 0 ? az0.clone().negate() : az0;
    const v = (sx: number, sy: number, sz: number) =>
      c.clone().addScaledVector(ax, sx).addScaledVector(ay, sy).addScaledVector(az, sz);
    const p = [v(-1, -1, -1), v(1, -1, -1), v(1, 1, -1), v(-1, 1, -1), v(-1, -1, 1), v(1, -1, 1), v(1, 1, 1), v(-1, 1, 1)];
    this.quad(p[4], p[5], p[6], p[7]); // +z
    this.quad(p[1], p[0], p[3], p[2]); // -z
    this.quad(p[5], p[1], p[2], p[6]); // +x
    this.quad(p[0], p[4], p[7], p[3]); // -x
    this.quad(p[7], p[6], p[2], p[3]); // +y
    this.quad(p[0], p[1], p[5], p[4]); // -y
    return this;
  }

  /** axis-aligned in the frame (across, up, along): centre and full sizes */
  box(c: THREE.Vector3, size: [number, number, number], across: THREE.Vector3, along: THREE.Vector3): this {
    return this.obox(
      c,
      across.clone().multiplyScalar(size[0] / 2),
      new THREE.Vector3(0, size[1] / 2, 0),
      along.clone().multiplyScalar(size[2] / 2),
    );
  }

  /** merge another geometry (indexed or not) with one colour */
  add(g: THREE.BufferGeometry, color?: string | THREE.Color): this {
    const src = g.index ? g.toNonIndexed() : g;
    if (!src.getAttribute('normal')) src.computeVertexNormals();
    const p = src.getAttribute('position');
    const n = src.getAttribute('normal');
    const cc = color ? (typeof color === 'string' ? new THREE.Color(color) : color) : this.c;
    for (let i = 0; i < p.count; i++) {
      this.pos.push(p.getX(i), p.getY(i), p.getZ(i));
      this.nrm.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push(cc.r, cc.g, cc.b);
    }
    if (src !== g) src.dispose();
    return this;
  }

  get empty(): boolean {
    return this.pos.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** sRGB hex to a linear colour, slightly varied by a 0..1 value */
export function vary(hex: string, t: number, amount = 0.08): THREE.Color {
  const c = new THREE.Color(hex);
  const k = 1 + (t - 0.5) * 2 * amount;
  return c.multiplyScalar(k);
}

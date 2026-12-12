import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { EYE, PAINTER, SRC_H, SRC_W, painterCamera } from './camera';
import { BOOK, CAP, GLASS, INKWELL, LAMP, PAPERS, PENCASE, SHAFT, SKULL, VANE, type Px } from './traces';

/**
 * Painted matter for the modelled still life.
 *
 * A surface carries Claesz's paint exactly where the painter saw it. That is decided by a depth
 * pass rendered once from the painter's own camera, so the front of the skull takes the skull's
 * paint. Its far side, the inside of the far orbit, and the book behind the quill do not: they
 * are hidden from his eye. Everywhere else the surface is modelled. Each object has its own
 * colour, sampled from the painting, and its own material (bone with sutures and pores, glazed
 * terracotta, leather, gilt page edges, paper, pewter, wood, barbs), lit by the room's light.
 *
 * Walls use the cleaned plate (`plate` mode). The atelier builds the plate after this scene's
 * build, so it is picked up from the room shell's material on the first frame.
 */
export type Pattern =
  | 'plain'
  | 'bone'
  | 'clay'
  | 'glaze'
  | 'leather'
  | 'pages'
  | 'paper'
  | 'metal'
  | 'feather'
  | 'wood'
  | 'panel'
  | 'plaster'
  | 'table';

const PATTERN: Record<Pattern, number> = {
  plain: 0,
  bone: 1,
  clay: 2,
  glaze: 3,
  leather: 4,
  pages: 5,
  paper: 6,
  metal: 7,
  feather: 8,
  wood: 9,
  panel: 10,
  plaster: 11,
  table: 12,
};

export interface PaintOptions {
  pattern?: Pattern;
  /** 'object': the original where seen; 'plate': the cleaned background where seen; 'none': never painted */
  mode?: 'object' | 'plate' | 'none';
  roughness?: number;
  metalness?: number;
  side?: THREE.Side;
  /** strength of the painted paint over the lit model where seen (default 1) */
  paint?: number;
  /** pattern scale (cycles per metre multiplier) */
  scale?: number;
  /** exposure of the modelled (unpainted) surface */
  gain?: number;
  /** strength of the reflected room (the leaded window), for glass, glaze and pewter */
  reflect?: number;
  /** which traced object this surface belongs to (MASK_ID): off the painter's line, paint holds
   * only where the painted pixel is that object, never the wall or a neighbour beside it */
  mask?: number;
}

/** object ids in the trace mask, drawn back to front so a nearer object owns the overlap */
export const MASK_ID = { skull: 1, glass: 2, quill: 3, book: 4, papers: 5, lamp: 6, inkwell: 7, cap: 8, pencase: 9 } as const;
const MASK_ORDER: Array<[number, Px[]]> = [
  [MASK_ID.lamp, LAMP],
  [MASK_ID.book, BOOK],
  [MASK_ID.papers, PAPERS],
  [MASK_ID.skull, SKULL],
  [MASK_ID.glass, GLASS],
  [MASK_ID.quill, VANE],
  [MASK_ID.quill, SHAFT],
  [MASK_ID.inkwell, INKWELL],
  [MASK_ID.cap, CAP],
  [MASK_ID.pencase, PENCASE],
];

function traceMask(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = SRC_W;
  c.height = SRC_H;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#000';
  g.fillRect(0, 0, SRC_W, SRC_H);
  for (const [id, poly] of MASK_ORDER) {
    g.fillStyle = `rgb(${id * 16},0,0)`;
    g.beginPath();
    poly.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

const GLSL = /* glsl */ `
uniform sampler2D vOrig;
uniform sampler2D vPlate;
uniform sampler2D vDepth;
uniform sampler2D vMask;
uniform float vMaskReady;
uniform float vId;
uniform float vReady;
uniform float vPlateReady;
uniform vec3 vEye;
uniform vec2 vPitch;
uniform vec2 vTan;
uniform vec2 vClip;
uniform float vMode;
uniform float vPattern;
uniform float vPaint;
uniform float vScale;
uniform vec3 vBase;
uniform float vGlass;
uniform float vGlassAlpha;
uniform float vGain;
varying vec3 vSW;
varying vec3 vSL;
varying vec3 vSN;
varying vec2 vSB;
float vHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vHash(i), vHash(i + vec3(1,0,0)), f.x), mix(vHash(i + vec3(0,1,0)), vHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(vHash(i + vec3(0,0,1)), vHash(i + vec3(1,0,1)), f.x), mix(vHash(i + vec3(0,1,1)), vHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float vFbm(vec3 p) { return 0.5 * vNoise(p) + 0.27 * vNoise(p * 2.13 + 1.7) + 0.15 * vNoise(p * 4.37 + 3.1) + 0.08 * vNoise(p * 9.1 + 5.3); }
// procedural surface of each material, in object-local metres (vSL)
vec3 vSurface(vec3 base) {
  vec3 p = vSL * vScale;
  float m = vFbm(p * 3.0);
  if (vPattern < 0.5) return base * (0.9 + 0.2 * m);
  if (vPattern < 1.5) {
    // bone as Claesz paints it, written into the skull's own frame (x forward, y up, z its left):
    // ochre and umber staining in broad and small patches, greyer where it is bare, short dragged
    // strokes following the vault, creamy light where the window catches it, dust settled and the
    // surface pitted low behind, serrated sutures that wander, thicken and break off with a lighter
    // lip, and a parietal foramen beside the sagittal suture
    float back = smoothstep(-0.15, -0.75, p.x);
    float stain = vFbm(p * 1.6 + 4.0);
    float blot = vFbm(p * 5.5 + 11.0);
    float cool = vFbm(p * 3.1 + 20.0);
    vec3 sd = normalize(vec3(0.3, 0.12, 1.0));
    vec3 s2 = normalize(cross(sd, vec3(0.0, 1.0, 0.0)));
    vec3 s3 = cross(sd, s2);
    float stroke = vNoise(vec3(dot(p, sd) * 5.0, dot(p, s2) * 48.0, dot(p, s3) * 48.0)) * 0.6 + vNoise(vec3(dot(p, sd) * 11.0, dot(p, s2) * 110.0, dot(p, s3) * 110.0)) * 0.4;
    float fleck = vNoise(p * 26.0);
    float pores = smoothstep(0.68, 0.84, vNoise(p * 150.0)) * mix(0.1, 0.24, back);
    float pits = smoothstep(0.8, 0.92, vNoise(p * 52.0 + 7.0)) * 0.22 * back;
    // sutures: low sinuosity plus fine interdigitation, width and presence varying along them
    float zig = (vNoise(vec3(p.z * 95.0, p.y * 30.0, 1.0)) - 0.5) * 0.9 + (vNoise(vec3(p.z * 260.0, p.y * 60.0, 4.0)) - 0.5) * 0.5;
    float zag = (vNoise(vec3(p.x * 95.0, p.y * 30.0, 2.0)) - 0.5) * 0.9 + (vNoise(vec3(p.x * 260.0, p.y * 60.0, 5.0)) - 0.5) * 0.5;
    float wd = 0.0018 + 0.0024 * vNoise(p * 18.0 + 2.0);
    float keep = smoothstep(0.2, 0.42, vNoise(p * 7.0 + 3.0));
    // coronal: bregma high at x -0.06, slanting forward down the sides to the pterion
    float sx = p.x - (-0.06 + 0.22 * (0.72 - p.y) + 0.016 * sin(p.z * 38.0) + 0.009 * sin(p.z * 91.0 + p.y * 30.0) + 0.01 * zig);
    // lambdoid: lambda high on the back of the midline, running down and forward to the asterion
    float lx = p.x + 0.86 - 0.42 * (0.5 - p.y) - 0.1 * abs(p.z) + 0.016 * sin(p.z * 45.0 + p.y * 20.0) + 0.02 * zig;
    // sagittal: along the midline from bregma back to lambda
    float sz = p.z - (0.014 * sin(p.x * 41.0) + 0.008 * sin(p.x * 97.0) + 0.016 * zag * (0.6 + 0.8 * back));
    float coronal = (1.0 - smoothstep(wd, wd * 2.2, abs(sx))) * smoothstep(-0.12, -0.04, p.y);
    float sagittal = (1.0 - smoothstep(wd, wd * 2.2, abs(sz))) * step(0.3, p.y) * step(sx, 0.0) * step(0.0, lx);
    float lambdoid = (1.0 - smoothstep(wd, wd * 2.2, abs(lx))) * smoothstep(-0.2, -0.1, p.y);
    float dS = min(abs(sx) + step(p.y, -0.1), min(abs(sz) + step(p.y, 0.3) + step(0.0, sx) + step(lx, 0.0), abs(lx) + step(p.y, -0.15)));
    float lipLight = smoothstep(wd * 2.0, wd * 3.0, dS) * (1.0 - smoothstep(wd * 3.0, wd * 6.0, dS));
    float lines = max(max(coronal, sagittal), lambdoid) * keep;
    // a parietal foramen beside the sagittal suture, a little ahead of lambda: a small soft pit
    float foramen = (1.0 - smoothstep(0.004, 0.011, length(vec2(p.x + 0.66, p.z - 0.065)))) * step(0.5, p.y) * 0.6;
    vec3 c = base * mix(vec3(0.72, 0.66, 0.56), vec3(1.14, 1.05, 0.88), stain);
    c *= mix(vec3(1.0), vec3(0.7, 0.58, 0.44), smoothstep(0.5, 0.74, blot));
    c = mix(c, vec3(dot(c, vec3(0.333))) * vec3(1.02, 0.99, 0.94), smoothstep(0.6, 0.82, cool) * 0.22);
    c *= 1.0 - 0.28 * smoothstep(0.05, -0.4, p.y) * back;
    c *= (0.9 + 0.18 * stroke) * (0.95 + 0.1 * fleck);
    // the window's light (high on the left of the room) laid on as cream in the direction of the strokes
    float hl = pow(max(dot(normalize(vSN), normalize(vec3(-0.55, 0.75, 0.3))), 0.0), 5.0);
    c = mix(c, c * vec3(1.32, 1.24, 1.08) + vec3(0.03, 0.025, 0.015), hl * (0.35 + 0.65 * stroke));
    c *= 1.0 + 0.1 * lipLight * keep;
    c = mix(c, c * vec3(0.6, 0.47, 0.33), 0.62 * lines);
    return c * (1.0 - pores) * (1.0 - pits) * (1.0 - 0.6 * foramen) * (0.92 + 0.12 * m);
  }
  if (vPattern < 2.5) {
    // unglazed terracotta: fine grit and wheel marks
    float wheel = 0.5 + 0.5 * sin(length(p.xz) * 90.0 + vNoise(p * 8.0) * 3.0);
    return base * (0.86 + 0.16 * m) * (0.95 + 0.06 * wheel);
  }
  if (vPattern < 3.5) {
    // lead-glazed terracotta: pooled darker glaze low, runs
    float run = vNoise(vec3(atan(p.z, p.x) * 6.0, p.y * 3.0, 0.0));
    return base * (0.88 + 0.18 * m) * (0.9 + 0.15 * run);
  }
  if (vPattern < 4.5) {
    // leather: grain, rubbed paler corners
    float grain = vNoise(p * 60.0) * 0.5 + vNoise(p * 140.0) * 0.5;
    float wear = smoothstep(0.55, 0.85, vFbm(p * 4.0 + 2.0));
    return base * (0.8 + 0.25 * grain) * mix(1.0, 1.35, wear);
  }
  if (vPattern < 5.5) {
    // gilt page block: leaves stacked in local y, gilding rubbed
    float leaf = 0.5 + 0.5 * sin(p.y * 2400.0 + vNoise(p * 30.0) * 4.0);
    float rub = vFbm(p * 6.0);
    return base * (0.82 + 0.16 * leaf) * (0.85 + 0.3 * rub);
  }
  if (vPattern < 6.5) {
    // laid paper: chain lines and foxing
    float chain = smoothstep(0.92, 1.0, sin(p.x * 160.0) * 0.5 + 0.5) * 0.05;
    float fox = smoothstep(0.7, 0.85, vNoise(p * 22.0)) * 0.12;
    return base * (0.94 + 0.08 * m) * (1.0 - chain) * (1.0 - fox);
  }
  if (vPattern < 7.5) {
    // pewter: dull, scratched
    float scratch = smoothstep(0.85, 1.0, vNoise(vec3(p.x * 300.0, p.y * 12.0, p.z * 300.0)));
    return base * (0.8 + 0.3 * m) * (1.0 + 0.4 * scratch);
  }
  if (vPattern < 8.5) {
    // feather barbs along the vane (uv x along the shaft, y across)
    vec2 t = vSB;
    float barb = 0.5 + 0.5 * sin((t.x * 1.0 + abs(t.y) * 0.55) * 520.0 + vNoise(vec3(t * 40.0, 1.0)) * 5.0);
    float split = smoothstep(0.8, 0.95, vNoise(vec3(t.x * 18.0, t.y * 4.0, 2.0)));
    return base * (0.78 + 0.26 * barb) * (1.0 - 0.35 * split);
  }
  if (vPattern < 9.5) {
    // table and floor boards: grain along x
    float g = vNoise(vec3(p.x * 2.0, p.y * 40.0, p.z * 40.0)) * 0.6 + vNoise(vec3(p.x * 9.0, p.y * 150.0, p.z * 150.0)) * 0.4;
    return base * (0.8 + 0.36 * g);
  }
  if (vPattern < 10.5) {
    // panelling: vertical grain, darker varnish in the hollows (y = height in metres)
    float g = vNoise(vec3(p.x * 30.0, p.y * 1.2, p.z * 30.0)) * 0.6 + vNoise(vec3(p.x * 120.0, p.y * 4.0, p.z * 120.0)) * 0.4;
    return base * (0.82 + 0.3 * g) * (0.9 + 0.15 * vFbm(p * 0.8));
  }
  if (vPattern < 11.5) {
    // plaster wall: broad mottling
    return base * (0.85 + 0.25 * vFbm(p * 0.9)) * (0.95 + 0.08 * m);
  }
  // the table: boards 1.6 m wide running left to right (as the painted cracks run), worn, split
  float bz = (p.z + 0.35) / 1.6;
  float fz = fract(bz);
  float board = floor(bz);
  float seam = smoothstep(0.0, 0.012, fz) * smoothstep(1.0, 0.988, fz);
  float tone = vHash(vec3(board, 2.0, 7.0));
  float grain = vNoise(vec3(p.x * 1.3 + board * 7.0, fz * 55.0, 1.0)) * 0.55 + vNoise(vec3(p.x * 6.0, fz * 260.0, board)) * 0.45;
  float crack = 1.0 - (1.0 - smoothstep(0.0, 0.006, abs(fz - 0.31 - 0.04 * vNoise(vec3(p.x * 0.7, board, 3.0))))) * step(0.55, vNoise(vec3(p.x * 0.25, board, 9.0)));
  float wear = vFbm(vec3(p.x * 0.5, p.z * 0.5, 4.0));
  return base * (0.84 + 0.2 * tone) * (0.82 + 0.3 * grain) * mix(0.45, 1.0, seam) * mix(0.55, 1.0, crack) * (0.9 + 0.2 * wear);
}
`;

export class Paint {
  readonly shared: {
    vOrig: THREE.IUniform<THREE.Texture | null>;
    vPlate: THREE.IUniform<THREE.Texture | null>;
    vDepth: THREE.IUniform<THREE.Texture | null>;
    vMask: THREE.IUniform<THREE.Texture | null>;
    vMaskReady: THREE.IUniform<number>;
    vReady: THREE.IUniform<number>;
    vPlateReady: THREE.IUniform<number>;
    vEye: THREE.IUniform<THREE.Vector3>;
    vPitch: THREE.IUniform<THREE.Vector2>;
    vTan: THREE.IUniform<THREE.Vector2>;
    vClip: THREE.IUniform<THREE.Vector2>;
  };
  private target: THREE.WebGLRenderTarget | null = null;
  private pending = false;
  private env: THREE.DataTexture | null = null;

  /**
   * The room as glossy things see it: dark umber panelling and boards, and the bright leaded
   * window high on the left (toward −x, a little toward the painter). An equirectangular map,
   * so the window's reflection sits where the window is.
   */
  private roomReflection(): THREE.DataTexture {
    if (this.env) return this.env;
    const w = 128;
    const h = 64;
    const d = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const u = (i + 0.5) / w;
        const v = (j + 0.5) / h;
        const lon = (u - 0.5) * Math.PI * 2;
        const lat = (v - 0.5) * Math.PI;
        const dir = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon));
        // walls and ceiling dark umber, boards a little warmer and lighter
        let c = lat < -0.05 ? [70, 54, 36] : [38, 29, 20];
        // the window: toward −x, from 10° to 45° up, a broad pane split by its mullion and transom
        const az = Math.atan2(dir.z, -dir.x);
        const el = lat;
        if (az > -0.35 && az < 0.75 && el > 0.17 && el < 0.8) {
          const bar = Math.abs(az - 0.2) < 0.03 || Math.abs(el - 0.55) < 0.025;
          c = bar ? [60, 50, 38] : [236, 236, 222];
        }
        const k = (j * w + i) * 4;
        d[k] = c[0];
        d[k + 1] = c[1];
        d[k + 2] = c[2];
        d[k + 3] = 255;
      }
    const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    this.env = t;
    return t;
  }

  private readonly a: AtelierContext;

  constructor(a: AtelierContext) {
    this.a = a;
    const cam = painterCamera();
    this.shared = {
      vOrig: { value: a.original },
      vPlate: { value: null },
      vDepth: { value: null },
      vMask: { value: null },
      vMaskReady: { value: 0 },
      vReady: { value: 0 },
      vPlateReady: { value: 0 },
      vEye: { value: new THREE.Vector3(0, EYE, 0) },
      vPitch: { value: new THREE.Vector2(PAINTER.cosP, PAINTER.sinP) },
      vTan: { value: new THREE.Vector2(PAINTER.tanH, PAINTER.tanV) },
      vClip: { value: new THREE.Vector2(cam.near, cam.far) },
    };
    const mask = traceMask();
    if (mask) {
      this.shared.vMask.value = mask;
      this.shared.vMaskReady.value = 1;
    }
  }

  /**
   * On the first frame: pick up the cleaned plate from the room shell, and (just after that frame,
   * outside the renderer's own pass) render the painter's depth once.
   */
  attach(hook: THREE.Mesh): void {
    hook.frustumCulled = false;
    // the painter's depth target lives as long as the world: released with the hook's material
    (hook.material as THREE.Material).addEventListener('dispose', () => {
      this.target?.dispose();
      this.target = null;
    });
    hook.onBeforeRender = (renderer, scene) => {
      if (this.shared.vPlateReady.value < 0.5) {
        const wall = this.a.scene.getObjectByName('atelier:back-wall') as THREE.Mesh | undefined;
        const plate = (wall?.material as THREE.ShaderMaterial | undefined)?.uniforms?.uPlate?.value as THREE.Texture | undefined;
        if (plate) {
          this.shared.vPlate.value = plate;
          this.shared.vPlateReady.value = 1;
        }
      }
      if (this.shared.vReady.value < 0.5 && !this.pending) {
        this.pending = true;
        setTimeout(() => this.renderDepth(renderer, scene as THREE.Scene), 0);
      }
    };
  }

  private renderDepth(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const w = SRC_W;
    const h = SRC_H;
    const depth = new THREE.DepthTexture(w, h);
    depth.type = THREE.UnsignedIntType;
    depth.minFilter = THREE.NearestFilter;
    depth.magFilter = THREE.NearestFilter;
    const rt = new THREE.WebGLRenderTarget(w, h, { depthTexture: depth, depthBuffer: true, samples: 0 });
    const cam = painterCamera();
    const prevTarget = renderer.getRenderTarget();
    const prevOverride = scene.overrideMaterial;
    const prevAuto = renderer.shadowMap.autoUpdate;
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    // things that must not hide what is behind them from the painter (smoke)
    const hidden: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (o.visible && o.userData.vanitasNoDepth) {
        hidden.push(o);
        o.visible = false;
      }
    });
    try {
      scene.overrideMaterial = mat;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt);
      renderer.clear(true, true, true);
      renderer.render(scene, cam);
    } finally {
      renderer.setRenderTarget(prevTarget);
      scene.overrideMaterial = prevOverride;
      renderer.shadowMap.autoUpdate = prevAuto;
      for (const o of hidden) o.visible = true;
      mat.dispose();
    }
    this.target?.dispose();
    this.target = rt;
    this.shared.vDepth.value = depth;
    this.shared.vReady.value = 1;
  }

  material(base: string, o: PaintOptions = {}): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: o.roughness ?? 0.85,
      metalness: o.metalness ?? 0,
      side: o.side ?? THREE.FrontSide,
    });
    if (o.reflect) {
      m.envMap = this.roomReflection();
      m.envMapIntensity = o.reflect;
    }
    const own = {
      vMode: { value: o.mode === 'plate' ? 1 : o.mode === 'none' ? 2 : 0 },
      vPattern: { value: PATTERN[o.pattern ?? 'plain'] },
      vPaint: { value: o.paint ?? 1 },
      vScale: { value: o.scale ?? 1 },
      vBase: { value: new THREE.Color(base) },
      vGlass: { value: 0 },
      vGlassAlpha: { value: 0.1 },
      vId: { value: o.mask ?? 0 },
      // the room's light is dim; modelled matter is brought up to the painted values beside it
      vGain: { value: o.gain ?? 2.3 },
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.shared, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 vbarb;\nvarying vec3 vSW;\nvarying vec3 vSL;\nvarying vec3 vSN;\nvarying vec2 vSB;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vSL = position;
          vSB = vbarb;
          vSW = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vSN = normalize(mat3(modelMatrix) * objectNormal);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + GLSL)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 vN = normalize(vSN);
          if (!gl_FrontFacing) vN = -vN;
          vec3 vD = vSW - vEye;
          vec3 vC = vec3(vD.x, vD.y * vPitch.x + vD.z * vPitch.y, vD.y * vPitch.y - vD.z * vPitch.x);
          float vW = 0.0;
          vec3 vPaintC = vec3(0.0);
          vec3 vLow = vBase;
          if (vC.z > 0.05 && vMode < 1.5) {
            vec2 vUv = vec2(0.5 + vC.x / (vC.z * vTan.x) * 0.5, 0.5 - vC.y / (vC.z * vTan.y) * 0.5);
            float vE = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
            vec2 vT = vec2(clamp(vUv.x, 0.002, 0.998), 1.0 - clamp(vUv.y, 0.002, 0.998));
            if (vMode > 0.5) {
              // walls: the cleaned plate where the painter saw them, its local colour a little past the edge
              if (vPlateReady > 0.5) {
                vec3 low = textureLod(vPlate, vT, 6.0).rgb;
                vLow = mix(vBase, low, 0.7 * smoothstep(-0.25, 0.0, vE));
                vPaintC = texture2D(vPlate, vT).rgb;
                vW = smoothstep(0.0, 0.02, vE);
              }
            } else if (vE > 0.0) {
              float vis = 1.0;
              if (vReady > 0.5) {
                float d = texture2D(vDepth, vT).r;
                float zl = vClip.x * vClip.y / (vClip.y - d * (vClip.y - vClip.x));
                vis = 1.0 - smoothstep(0.007, 0.018, (vC.z - zl) / vC.z * 2.0);
              }
              float face = smoothstep(0.0, 0.08, dot(vN, normalize(vEye - vSW)));
              float align = dot(normalize(cameraPosition - vSW), normalize(vEye - vSW));
              // bone, once off the painter's line: the painted front gives way to the modelled vault
              // along a ragged, gradual edge instead of a cut (at his eye the paint holds to the rim)
              if (vPattern > 0.5 && vPattern < 1.5)
                face = mix(smoothstep(0.28, 0.62, dot(vN, normalize(vEye - vSW))) * mix(0.6, 1.0, smoothstep(0.94, 0.999, align)), face, smoothstep(0.996, 0.9995, align));
              vW = smoothstep(0.0, 0.004, vE) * vis * face;
              if (vId > 0.5 && vMaskReady > 0.5) {
                // off the painter's line, the paint holds only on this object's own painted pixels
                float mine = 0.0;
                for (int k = 0; k < 5; k++) {
                  vec2 o = k == 0 ? vec2(0.0) : vec2(k == 1 ? 1.0 : k == 2 ? -1.0 : 0.0, k == 3 ? 1.0 : k == 4 ? -1.0 : 0.0);
                  float id = floor(texture2D(vMask, vT + o * vec2(3.0 / 1680.0, 3.0 / 1122.0)).r * 255.0 / 16.0 + 0.5);
                  mine += (1.0 - step(0.5, abs(id - vId))) * 0.2;
                }
                vW *= mix(mine, 1.0, smoothstep(0.9986, 0.99985, align));
              }
              if (vGlass < 0.5 && (vPattern < 0.5 || vPattern > 1.5)) {
                // wood, paper, leather, clay, pewter: off the painter's line his paint (with its baked
                // light and the neighbours it was cut against) hands over gradually to the lit model
                vW *= mix(0.4, 1.0, smoothstep(0.95, 0.9995, align));
              }
              if (vGlass > 0.5) {
                // glass: the painted glass (with what the painter saw through it) holds only along his
                // own line of sight; a few degrees off it the real glass and what lies behind take over
                vW *= smoothstep(0.9955, 0.9992, align);
              }
              vPaintC = texture2D(vOrig, vT).rgb;
            }
          }
          diffuseColor.rgb = vSurface(vLow);
          if (vGlass > 0.5) {
            float fres = pow(1.0 - abs(dot(vN, normalize(cameraPosition - vSW))), 3.0);
            diffuseColor.a = mix(vGlassAlpha + 0.6 * fres, 1.0, vW);
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (vPattern > 0.5 && vPattern < 1.5) roughnessFactor = clamp(roughnessFactor * (0.8 + 0.4 * vNoise(vSL * vScale * 22.0)), 0.45, 1.0);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `outgoingLight = mix(outgoingLight * vGain, vPaintC, vW * vPaint);
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'vanitas-paint';
    return m;
  }

  /**
   * The roemer's green-brown forest glass: thin and nearly clear where the wall is seen face on,
   * darker and more coloured toward the silhouette (fresnel), glossy with the window in it; painted
   * only along the painter's own line of sight. `body` is the alpha of the clear wall: thick parts
   * (prunts, the trailed foot) are more coloured and less clear.
   */
  glass(base: string, body = 0.08, reflect = 0.75): THREE.MeshStandardMaterial {
    const m = this.material(base, { pattern: 'plain', roughness: 0.04, metalness: 0.1, side: THREE.DoubleSide, reflect, mask: MASK_ID.glass, gain: 1.6 });
    m.transparent = true;
    m.depthWrite = false;
    m.userData.vanitasGlass = true;
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (shader, r) => {
      prev.call(m, shader, r);
      shader.uniforms.vGlass = { value: 1 };
      shader.uniforms.vGlassAlpha = { value: body };
    };
    return m;
  }
}

/** a mesh that casts and receives shadow, added to `parent` */
export function mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, cast = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

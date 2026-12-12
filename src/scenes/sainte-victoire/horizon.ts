import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { dilate, fillPolygon } from '../../atelier/raster';
import { studyHorizon } from '../../atelier/shaders';
import { registerSurround, surroundComposite, surroundGuide, surroundRect } from '../../atelier/surround';
import * as T from './traces';

/**
 * Atmospheric continuity of the Sainte-Victoire world, painted only from the museum original,
 * its registered surround and the three directional studies.
 *
 * Sky: one Cezanne sky over every direction off the canvas. Where the surround reaches, it is the
 * surround itself (colour-matched to the canvas, as the far wall shows it); past its top and sides
 * the same sky carries on, laid from the surround's own hatched strokes in direction space
 * (stereographic, so no pole, seam or stretch), on the surround's own gradient. It stays off the
 * canvas, stops at the land of every view (the surround's hills, the studies' pines and ridges) and
 * hands over along brushy lines.
 *
 * Valley: past the canvas's left and right edges the valley floor 22 m below carries the surround's
 * patchwork of fields projected from the painter's eye (the same registration as the canvas, so it
 * is world-fixed and continuous with the canvas's own projected valley); past the surround's side
 * edges the surround's outermost columns of fields go on round the valley at the same depth rows,
 * so field size and haze still follow distance. The canvas inside its frame is untouched.
 */

const ID = 'sainte-victoire';
const DEG = Math.PI / 180;

function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img.decode().then(() => img);
}

const COMMON = /* glsl */ `
uniform mat4 uPainterVP;
uniform vec3 uEye;
uniform sampler2D uComp;
uniform vec4 uFit;          // canvas inside the surround (left, top, right, bottom; top-left uv)
float hz(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hz(i), hz(i + vec3(1,0,0)), f.x), mix(hz(i + vec3(0,1,0)), hz(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hz(i + vec3(0,0,1)), hz(i + vec3(1,0,1)), f.x), mix(hz(i + vec3(0,1,1)), hz(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.15 * vn(p * 4.1 + 3.3); }
vec2 compUV(vec2 s) { return vec2(s.x, 1.0 - s.y); }
// painter image point (top-left uv) of a world point; z < 0 behind him
vec3 painterUV(vec3 w) {
  vec4 c = uPainterVP * vec4(w, 1.0);
  vec2 n = c.xy / max(abs(c.w), 1e-5);
  return vec3(0.5 + 0.5 * n.x, 0.5 - 0.5 * n.y, c.w);
}
// texture bombing of a swatch of the surround: four overlapping cells, each reading its own window
// at its own offset, blended so the strokes keep their contrast and no tile repeats or mirrors
vec3 bomb(vec2 q, vec4 sw, float span, vec3 mean) {
  vec2 qx = dFdx(q) * span;
  vec2 qy = dFdy(q) * span;
  vec2 b = floor(q - 0.5);
  vec2 f = q - 0.5 - b;
  vec3 acc = vec3(0.0);
  float w2 = 0.0;
  for (int i = 0; i < 2; i++) for (int j = 0; j < 2; j++) {
    vec2 cell = b + vec2(float(i), float(j));
    vec2 rnd = vec2(hz(vec3(cell, 1.3)), hz(vec3(cell, 8.9)));
    vec2 room = max(sw.zw - sw.xy - vec2(2.0 * span), vec2(0.0));
    vec2 o = sw.xy + rnd * room;
    vec2 t = o + (q - cell + 0.5) * span;
    float wx = i == 0 ? 1.0 - f.x : f.x;
    float wy = j == 0 ? 1.0 - f.y : f.y;
    float w = wx * wy;
    w = w * w * (3.0 - 2.0 * w);
    vec3 c = textureGrad(uComp, compUV(t), vec2(qx.x, -qx.y), vec2(qy.x, -qy.y)).rgb;
    acc += (c - mean) * w;
    w2 += w * w;
  }
  return mean + acc / sqrt(max(w2, 1e-4));
}
`;

const VERT = /* glsl */ `
varying vec3 vW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const SKY_FRAG = /* glsl */ `
${COMMON}
varying vec3 vW;
uniform sampler2D uSideL;
uniform sampler2D uSideR;
uniform sampler2D uSideB;
uniform vec4 uSkySwatch;    // sky-only window of the surround
uniform vec3 uSkyMean;
uniform vec3 uSkyLo;        // surround's sky colour at uSkyEl.x elevation
uniform vec3 uSkyHi;        // ... at uSkyEl.y
uniform vec2 uSkyEl;
uniform float uSkyK;        // stroke cells per stereographic unit
uniform float uSkySpan;     // swatch uv per cell
uniform vec2 uStudyTan;     // the studies' half tangents
uniform float uStudyPitch;
vec3 viewUV(vec3 d, float heading, float pitch, vec2 tn) {
  float sh = sin(heading); float ch = cos(heading);
  float f = d.x * sh - d.z * ch;
  float r = d.x * ch + d.z * sh;
  float cp = cos(pitch); float sp = sin(pitch);
  float cz = f * cp + d.y * sp;
  float cy = d.y * cp - f * sp;
  float z = max(cz, 1e-3);
  return vec3(0.5 + r / (z * tn.x) * 0.5, 0.5 - cy / (z * tn.y) * 0.5, cz);
}
float tri(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
// how far a study's own land reaches at this direction: 1 = clear sky above its top edge or in its
// sky paint, 0 = its land (pines, ridges), read from its pixels with a soft key
float studySky(sampler2D tex, vec3 d, float heading, float jit) {
  vec3 p = viewUV(d, heading, uStudyPitch, uStudyTan);
  if (p.z <= 0.05) return 1.0;
  float above = 1.0 - smoothstep(-0.03, 0.05, p.y + jit);
  vec3 c = textureLod(tex, vec2(clamp(tri(p.x), 0.003, 0.997), 1.0 - clamp(p.y, 0.012, 0.99)), 3.0).rgb;
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  float key = smoothstep(0.9, 1.05, c.b / max(c.g, 1e-3)) * smoothstep(0.32, 0.45, l);
  // only the upper band of a study can be read as its sky
  return max(above, key * (1.0 - smoothstep(0.2, 0.32, p.y + jit)));
}
void main() {
  vec3 d = normalize(vW - uEye);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  float jit = (fbm(d * vec3(17.0, 29.0, 17.0) + 4.4) - 0.5) * 0.06 + (vn(d * 71.0) - 0.5) * 0.015;
  // the continuing sky: the surround's strokes, laid on a conformal map of the sky
  vec2 st = d.xz / (1.0 + max(d.y, -0.6));
  float g = clamp((elev - uSkyEl.x) / (uSkyEl.y - uSkyEl.x), -0.4, 1.8);
  vec3 tone = mix(uSkyLo, uSkyHi, g);
  vec3 strokes = bomb(st * uSkyK + vec2(3.1, 7.7), uSkySwatch, uSkySpan, uSkyMean);
  vec3 sky = tone + (strokes - uSkyMean) * 1.05;
  // where the surround reaches it stands as painted (the far wall shows it there too)
  vec3 pc = painterUV(vW);
  float inSur = 0.0;
  float frontSky = 0.0;
  float inCanvas = 0.0;
  vec3 comp = sky;
  if (pc.z > 0.0) {
    vec2 s = uFit.xy + pc.xy * (uFit.zw - uFit.xy);
    float es = min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y));
    inSur = smoothstep(0.0, 0.08, es + jit * 0.6);
    comp = texture(uComp, compUV(clamp(s, 0.0, 1.0))).rgb;
    // the surround's upper rows are open sky; its hills start lower
    frontSky = 1.0 - smoothstep(0.17, 0.27, s.y + jit);
    float e = min(min(pc.x, 1.0 - pc.x), min(pc.y, 1.0 - pc.y));
    inCanvas = smoothstep(-0.006, 0.028, e + jit * 0.25);
  }
  // past the surround's sides the studies stand below their own tops
  float side = az < 0.0 ? studySky(uSideL, d, -1.57079633, jit) : studySky(uSideR, d, 1.57079633, jit);
  float back = studySky(uSideB, d, 3.14159265, jit);
  float studies = mix(side, back, smoothstep(2.15, 2.45, abs(az) + jit));
  float tStudy = smoothstep(0.62, 0.98, abs(az) + jit);
  float out_ = pc.z > 0.0 ? mix(frontSky, studies, tStudy) : studies;
  float alpha = max(inSur, out_) * (1.0 - inCanvas);
  // below the horizon there is nothing of the sky to give
  alpha *= smoothstep(-0.05, 0.0, elev);
  vec3 col = mix(sky, comp, inSur);
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

const VALLEY_FRAG = /* glsl */ `
${COMMON}
varying vec3 vW;
uniform float uPitch;
uniform vec2 uTan;          // canvas half tangents
uniform float uHorizonElev;
uniform float uRimR;
uniform vec2 uValley;       // terrain heights: fully valley below x, none above y
void main() {
  vec3 d = normalize(vW - uEye);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  float dist = length(vW.xz - uEye.xz);
  float jit = (fbm(vec3(vW.xz * 0.035, 2.2)) - 0.5) * 0.05 + (vn(vec3(vW.xz * 0.3, 5.1)) - 0.5) * 0.012;
  float valley = 1.0 - smoothstep(uValley.x, uValley.y, vW.y + jit * 30.0);
  vec3 pc = painterUV(vW);
  if (pc.z <= 0.0 || valley <= 0.0) discard;
  vec2 s = uFit.xy + pc.xy * (uFit.zw - uFit.xy);
  // as projected from the painter: the surround's own fields
  float es = min(s.x, 1.0 - s.x);
  float inSur = smoothstep(0.0, 0.06, es + jit) * step(0.0, s.y) * (1.0 - smoothstep(0.95, 0.99, s.y));
  vec3 comp = texture(uComp, compUV(clamp(s, 0.0, 1.0))).rgb;
  // round the valley past it: the surround's outer columns of fields, at the row of this depth
  float sy = uFit.y + (0.5 - 0.5 * tan(elev - uPitch) / uTan.y) * (uFit.w - uFit.y);
  float lane = az / 0.11;
  float k = fract(lane);
  float id = floor(lane);
  vec3 ring = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 2; i++) {
    float cid = id + float(i);
    float w = i == 0 ? 1.0 - k : k;
    w = w * w * (3.0 - 2.0 * w);
    float x0 = az < 0.0 ? 0.012 : 0.85;
    float x = x0 + hz(vec3(cid, 2.7, 1.1)) * 0.06 + fract(lane + 0.5 * float(i)) * 0.08;
    float y = sy + (hz(vec3(cid, 6.1, 3.3)) - 0.5) * 0.012;
    ring += texture(uComp, compUV(vec2(x, clamp(y, 0.5, 0.97)))).rgb * w;
    wsum += w;
  }
  ring /= max(wsum, 1e-3);
  vec3 col = mix(ring, comp, inSur);
  // the canvas keeps its own valley inside its frame (the shell lays the plate there)
  float e = min(min(pc.x, 1.0 - pc.x), 1.0 - pc.y);
  float inCanvas = smoothstep(0.004, 0.045, e + jit * 0.5);
  // the far band is the far wall's own painting where the surround no longer reaches
  float band = max(0.02, 0.07 * 2.6 * uTan.y);
  float rr = dist / uRimR;
  float rim = smoothstep(0.5, 1.0, rr);
  float fw = max(smoothstep(uHorizonElev - band, uHorizonElev - 0.3 * band, elev) * smoothstep(0.22, 0.42, rr), rim * rim);
  float alpha = valley * (1.0 - inCanvas) * mix(1.0 - fw, 1.0 - rim * rim, inSur) * (1.0 - smoothstep(1.0, 1.06, sy));
  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;

export interface HorizonOptions {
  /** painted horizon row of the atelier spec */
  horizon: number;
  /** atelier far wall radius (spec depth, here 600 m) */
  rim: number;
  pitchDeg: number;
  fovDeg: number;
}

export async function buildHorizon(a: AtelierContext, o: HorizonOptions): Promise<void> {
  const rect = surroundRect(ID);
  const original = a.original.image as HTMLImageElement | undefined;
  if (!rect || !original || typeof document === 'undefined') return;
  let sur: HTMLImageElement;
  let sides: (HTMLImageElement | null)[];
  try {
    [sur, ...sides] = await Promise.all([
      loadImage(artUrl(ID, 'surround.webp')),
      ...(['left', 'right', 'back'] as const).map((n) => loadImage(artUrl(ID, `${n}.webp`)).catch(() => null)),
    ]);
  } catch {
    return;
  }
  const { width: W, height: H } = a.size;
  const fit = registerSurround(sur, rect, original, null, W, H, o.horizon);

  // the canvas with its modelled pines and bushes replaced by the surround's empty landscape, so
  // the colour membrane between canvas and surround is measured on landscape only
  const plate = document.createElement('canvas');
  plate.width = W;
  plate.height = H;
  const g = plate.getContext('2d', { willReadFrequently: true });
  if (!g) return;
  g.drawImage(original, 0, 0);
  const img = g.getImageData(0, 0, W, H);
  const guide = surroundGuide(sur, fit, W, H);
  if (guide) {
    const m = new Uint8Array(W * H);
    for (const ring of [T.PINE_HULL, T.LEFT_HULL, ...T.LEFT_UNDERSTORY, ...T.FOOT_TREES, T.SHRUB_FAR_LEFT, T.SHRUB_LEFT, T.SHRUB_BY_ROOF, T.SHRUB_PINE_LEFT, T.SHRUB_PINE_RIGHT]) {
      fillPolygon(m, W, H, ring as [number, number][], 1);
    }
    dilate(m, W, H, Math.round(0.01 * W));
    for (let i = 0; i < m.length; i++) {
      if (!m[i]) continue;
      img.data[i * 4] = guide[i * 4];
      img.data[i * 4 + 1] = guide[i * 4 + 1];
      img.data[i * 4 + 2] = guide[i * 4 + 2];
    }
    g.putImageData(img, 0, 0);
  }
  const compCanvas = surroundComposite(sur, fit, plate, 1536);
  if (!compCanvas) return;
  const S = compCanvas.width;
  const comp = new THREE.CanvasTexture(compCanvas);
  comp.colorSpace = THREE.SRGBColorSpace;
  comp.wrapS = comp.wrapT = THREE.ClampToEdgeWrapping;
  comp.minFilter = THREE.LinearMipmapLinearFilter;
  comp.anisotropy = 8;
  comp.generateMipmaps = true;

  // the painter's camera
  const cam = new THREE.PerspectiveCamera(o.fovDeg, a.size.aspect, 0.5, 5000);
  cam.position.copy(a.eye);
  cam.rotation.set((o.pitchDeg * Math.PI) / 180, 0, 0, 'YXZ');
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  {
    // registration check against the atelier's own painter
    const p = a.pixel(0.2, 0.3, 50);
    const q = p.clone().applyMatrix4(vp);
    const u = 0.5 + 0.5 * q.x;
    const v = 0.5 - 0.5 * q.y;
    if (Math.abs(u - 0.2) > 0.003 || Math.abs(v - 0.3) > 0.003) console.warn(`sainte-victoire horizon: painter mismatch ${u.toFixed(4)}, ${v.toFixed(4)}`);
  }
  const tanV = Math.tan((o.fovDeg * Math.PI) / 360);
  const tanH = tanV * a.size.aspect;
  const pitch = (o.pitchDeg * Math.PI) / 180;
  const h = a.pixel(0.5, o.horizon, 100);
  const horizonElev = Math.atan2(h.y - a.eye.y, a.eye.z - h.z);

  // the surround's sky: a window of open sky, its mean, and its gradient over elevation
  const cg = compCanvas.getContext('2d', { willReadFrequently: true });
  if (!cg) return;
  const data = cg.getImageData(0, 0, S, S).data;
  const lin = (x: number) => new THREE.Color().setRGB(x, 0, 0, THREE.SRGBColorSpace).r;
  const mean = (x0: number, y0: number, x1: number, y1: number): THREE.Color => {
    let r = 0;
    let gg = 0;
    let b = 0;
    let n = 0;
    for (let y = Math.round(y0 * S); y < Math.round(y1 * S); y += 2) {
      for (let x = Math.round(x0 * S); x < Math.round(x1 * S); x += 2) {
        const i = (y * S + x) * 4;
        r += lin(data[i] / 255);
        gg += lin(data[i + 1] / 255);
        b += lin(data[i + 2] / 255);
        n++;
      }
    }
    return new THREE.Color(r / n, gg / n, b / n);
  };
  const skyWin = new THREE.Vector4(0.02, 0.01, 0.98, 0.17);
  const elevOfRow = (sy: number) => pitch + Math.atan((1 - 2 * ((sy - fit[1]) / (fit[3] - fit[1]))) * tanV);
  const lo = mean(0.05, 0.13, 0.95, 0.18);
  const hi = mean(0.05, 0.005, 0.95, 0.05);
  const span = 0.12;
  // stroke scale: the surround's own texels per radian, at the stereographic scale of the upper sky
  const pxPerRad = S / (2 * Math.atan(tanH / (fit[2] - fit[0])));
  const skyK = pxPerRad / (0.72 * S * span);

  const R = o.rim;
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uPainterVP: { value: vp },
      uEye: { value: a.eye.clone() },
      uComp: { value: comp },
      uFit: { value: new THREE.Vector4(...fit) },
      uSideL: { value: null },
      uSideR: { value: null },
      uSideB: { value: null },
      uSkySwatch: { value: skyWin },
      uSkyMean: { value: mean(skyWin.x, skyWin.y, skyWin.z, skyWin.w) },
      uSkyLo: { value: lo },
      uSkyHi: { value: hi },
      uSkyEl: { value: new THREE.Vector2(elevOfRow(0.155), elevOfRow(0.0275)) },
      uSkyK: { value: skyK },
      uSkySpan: { value: span },
      uStudyTan: { value: new THREE.Vector2(tanH * 1.1, tanV * 1.1) },
      uStudyPitch: { value: horizonElev - Math.atan((1 - 2 * studyHorizon(sides, o.horizon)) * tanV * 1.1) },
    },
    vertexShader: VERT,
    fragmentShader: SKY_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
  });
  const sideTex = sides.map((s) => {
    if (!s) return null;
    const t = new THREE.Texture(s);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  });
  skyMat.uniforms.uSideL.value = sideTex[0] ?? comp;
  skyMat.uniforms.uSideR.value = sideTex[1] ?? comp;
  skyMat.uniforms.uSideB.value = sideTex[2] ?? comp;
  // the atelier disposes the scene's materials with the world: the textures go with them
  skyMat.addEventListener('dispose', () => {
    comp.dispose();
    for (const t of sideTex) t?.dispose();
  });
  // just inside the far wall, centred on the painter's eye (the walk is a few metres in 590)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R * 0.985, 96, 48, 0, Math.PI * 2, 0, Math.PI * 0.56), skyMat);
  dome.name = 'sky:continuous';
  dome.position.copy(a.eye);
  // the shell's own sky is a wall to the frame's top elevation (+0.14 rad, 20-60 degrees) under a
  // cap flattened to 0.35 R: the same flattening keeps this dome inside it overhead (a sphere of
  // radius R pokes through the cap, and the cap then cuts it on a hard arc). Its paint depends on
  // direction only, so the shape changes nothing but where it may be seen.
  const topEl = (u: number) => {
    const q = a.pixel(u, 0, 100);
    return Math.atan2(q.y - a.eye.y, Math.hypot(q.x - a.eye.x, q.z - a.eye.z));
  };
  const top = Math.min(60 * DEG, Math.max(20 * DEG, Math.max(topEl(0.5), topEl(0)) + 0.14));
  dome.scale.set(1, (Math.tan(top) + 0.35) * 0.97, 1);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  a.scene.add(dome);

  // the valley floor round the canvas: a polar sheet on the terrain, a hair above it
  const valleyMat = new THREE.ShaderMaterial({
    uniforms: {
      uPainterVP: { value: vp },
      uEye: { value: a.eye.clone() },
      uComp: { value: comp },
      uFit: { value: new THREE.Vector4(...fit) },
      uPitch: { value: pitch },
      uTan: { value: new THREE.Vector2(tanH, tanV) },
      uHorizonElev: { value: horizonElev },
      uRimR: { value: R },
      uValley: { value: new THREE.Vector2(-17, -12) },
    },
    vertexShader: VERT,
    fragmentShader: VALLEY_FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const pos: number[] = [];
  const idx: number[] = [];
  const radii: number[] = [];
  for (let r = 14; r < R * 0.995; r *= 1.045) radii.push(r);
  radii.push(R * 0.995);
  const SEG = 220;
  for (const r of radii) {
    for (let j = 0; j <= SEG; j++) {
      const t = -Math.PI * 0.62 + (j / SEG) * Math.PI * 1.24;
      const x = a.eye.x + r * Math.sin(t);
      const z = a.eye.z - r * Math.cos(t);
      pos.push(x, a.ground(x, z) + 0.04 + r * 0.0012, z);
    }
  }
  for (let i = 0; i + 1 < radii.length; i++) {
    for (let j = 0; j < SEG; j++) {
      const p0 = i * (SEG + 1) + j;
      const p1 = p0 + SEG + 1;
      idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
    }
  }
  const vg = new THREE.BufferGeometry();
  vg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  vg.setIndex(idx);
  vg.computeBoundingSphere();
  const valley = new THREE.Mesh(vg, valleyMat);
  valley.name = 'valley:fields-round';
  valley.renderOrder = 0;
  a.scene.add(valley);
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { beyondBrow } from './terrain';
import * as T from './traces';
import { insideRing } from './util';

/**
 * The open country and the summer sky round the hillside, all in world space.
 *
 * Three pieces, each carrying Bruegel's own paint where its depth is true:
 *  - a closed sky dome (inside the shell, outside everything built) painted by direction from
 *    the painter's eye: inside the frame it is the canvas itself (the pear's crown, the distant
 *    spire and the grove at the top of the cut field taken out of it and their rows closed with the
 *    sky either side, since those stand nearer and are built), so the milky sky, the bay and the
 *    far blue hills are one surface with no frame line; past the frame the canvas's own edge is
 *    carried on a short mirrored band that dissolves, along a brushy line, into a continuation
 *    built from its rows (the sky row by row, rising to a deeper zenith; below the sea line the
 *    far country of the left edge, rolling with the heading);
 *  - the valley beyond the brow: a terrain skin on the built ground carrying the cleaned plate
 *    (projected from the painter's eye, as the canvas sees it) inside the frame, and outside it a
 *    patchwork of Bruegel's fields, pastures, hedgerows and copses in world space, hazing with
 *    distance into the dome's own far country exactly where it meets the dome;
 *  - right of the trunk, the grove, the church and the cottages that stand on the top of the cut
 *    field: a standing sheet on the field's crest, at the depth where the painter's rays pass over
 *    it, carrying their paint with the sky cut out between the trees, so from the walk they stand
 *    on the crest instead of lying on the far valley floor.
 * Nothing here depends on where the visitor stands.
 */

const DOME_R = 265;
const SKIN_R0 = 9;
const SKIN_R1 = DOME_R - 3;
/** curtain: canvas columns right of the pear's trunk, where the cut field's crest is the skyline */
const CURTAIN_U0 = 0.664;

const GLSL_COMMON = /* glsl */ `
uniform vec3 uEye;
uniform vec4 uCam;      // tanH, tanV, cos(pitch), sin(pitch)
uniform float uPitch;
uniform sampler2D uClean;
uniform sampler2D uEdge;
uniform vec3 uZenith;
uniform vec3 uHaze;
uniform vec3 uValley;
float hhash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hnoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hhash(i), hhash(i + vec3(1, 0, 0)), f.x), mix(hhash(i + vec3(0, 1, 0)), hhash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hhash(i + vec3(0, 0, 1)), hhash(i + vec3(1, 0, 1)), f.x), mix(hhash(i + vec3(0, 1, 1)), hhash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float hfbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * hnoise(p); p *= 2.03; a *= 0.5; } return s; }
// top-left image point of direction d through the painter's camera (z < 0.5: behind him)
vec3 painterUV(vec3 d) {
  float cy = d.y * uCam.z + d.z * uCam.w;
  float cz = d.y * uCam.w - d.z * uCam.z;
  if (cz <= 1e-4) return vec3(0.5, 0.5, 0.0);
  return vec3(0.5 + d.x / (cz * uCam.x) * 0.5, 0.5 - cy / (cz * uCam.y) * 0.5, 1.0);
}
float tri1(float x) { return 1.0 - abs(1.0 - mod(x, 2.0)); }
// the canvas continued a short way past its frame by mirroring; w: how much of it stands
vec2 mirrorUV(vec2 q, vec3 d, out float w) {
  vec2 o = max(-q, q - 1.0);
  float out1 = max(max(o.x, o.y), 0.0);
  float j = (hfbm(d * vec3(21.0, 37.0, 21.0) + 3.3) - 0.5) * 0.05 + (hnoise(d * 90.0) - 0.5) * 0.012;
  w = 1.0 - smoothstep(0.0, 0.085, out1 + j);
  // folded a hair inside the frame line: the canvas's own dark sliver of frame along its left edge
  // (and the faint one along the right) would otherwise stand in the sky as a thin pole
  const vec2 I = vec2(0.006, 0.004);
  vec2 f = I + (1.0 - 2.0 * I) * vec2(tri1((q.x - I.x) / (1.0 - 2.0 * I.x)), tri1((q.y - I.y) / (1.0 - 2.0 * I.y)));
  return vec2(f.x, clamp(f.y, 0.0, 1.0));
}
// the dome's own continuation (direction only)
vec3 farCountry(vec3 d) {
  float el = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  float roll = (hfbm(vec3(az * 2.2, 0.0, 3.0)) - 0.5) * 0.035 + (hfbm(vec3(az * 9.0, 1.0, 7.0)) - 0.5) * 0.008;
  float e = el - roll * smoothstep(0.12, 0.0, abs(el));
  float vr = 0.5 - tan(clamp(e - uPitch, -1.3, 1.3)) / uCam.y * 0.5;
  float wob = (hfbm(vec3(az * 7.0, e * 24.0, 5.0)) - 0.5) * 0.12 + (hfbm(vec3(az * 23.0, e * 70.0, 8.0)) - 0.5) * 0.04;
  float vl = vr + wob * smoothstep(0.0, -0.02, e);
  vec3 col = texture2D(uEdge, vec2(0.5, 1.0 - clamp(vl, 0.0, 0.6))).rgb;
  // sky: the canvas's rows, deepening past its top toward the zenith; thin horizontal glazes
  col = mix(col, uZenith, smoothstep(0.0, 1.3, -vr));
  float up = smoothstep(0.0, 0.3, e);
  float band = hfbm(vec3(az * 2.4, e * 14.0, 4.0)) + 0.5 * hfbm(vec3(az * 6.5, e * 40.0, 9.0));
  col *= 1.0 + up * (0.05 * smoothstep(0.6, 1.05, band) - 0.018);
  if (e < 0.0) {
    float patchy = hfbm(vec3(az * 14.0, e * 60.0, 2.0));
    vec3 land = mix(uValley, col, 0.45) * (0.88 + 0.24 * patchy);
    float h = smoothstep(-0.14, 0.0, e);
    col = mix(land, mix(uHaze, col, h), 0.3 + 0.68 * h);
  }
  return col;
}
// the dome's colour in direction d: the canvas (cleaned of what stands nearer) over its continuation
vec3 domeColor(vec3 d) {
  vec3 q = painterUV(d);
  vec3 col = farCountry(d);
  if (q.z > 0.5) {
    float w;
    vec2 m = mirrorUV(q.xy, d, w);
    if (w > 0.0) col = mix(col, texture2D(uClean, vec2(m.x, 1.0 - m.y)).rgb, w);
  }
  return col;
}
`;

const VERT = /* glsl */ `
attribute float aAlpha;
varying vec3 vW;
varying float vA;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vA = aAlpha;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

type RGB = [number, number, number];

export function buildHorizon(a: AtelierContext, cam: { fov: number; pitch: number }): void {
  const img = a.original.image as CanvasImageSource;
  const W = 840;
  const H = Math.round(W / a.size.aspect);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return;
  g.drawImage(img, 0, 0, W, H);
  const im = g.getImageData(0, 0, W, H);
  const src = new Uint8ClampedArray(im.data);
  const d = im.data;
  const lum = (i: number) => (0.3 * src[i] + 0.59 * src[i + 1] + 0.11 * src[i + 2]) / 255;
  const isSky = (i: number) => {
    const l = lum(i);
    return l > 0.6 || (src[i + 2] > src[i + 1] && l > 0.52);
  };
  const strip = (u0: number, u1: number, v: number, dv = 0.015): RGB => {
    const acc = [0, 0, 0];
    let n = 0;
    for (let y = Math.max(0, Math.round((v - dv) * H)); y <= Math.min(H - 1, Math.round((v + dv) * H)); y++) {
      for (let x = Math.round(u0 * W); x < Math.round(u1 * W); x++) {
        const i = (y * W + x) * 4;
        acc[0] += src[i];
        acc[1] += src[i + 1];
        acc[2] += src[i + 2];
        n++;
      }
    }
    return n ? [acc[0] / n, acc[1] / n, acc[2] / n] : [200, 196, 180];
  };
  const col = (c: RGB, k = 1) => new THREE.Color().setRGB((c[0] / 255) * k, (c[1] / 255) * k, (c[2] / 255) * k, THREE.SRGBColorSpace);

  /* ----- the crest of the cut field right of the trunk: where the painter's rays pass over it ----- */
  const columns: Array<{ u: number; vC: number; depth: number }> = [];
  // the grove runs on a little past the frame (read back mirrored), so it thins out on the crest
  // instead of ending on the frame line
  for (let u = CURTAIN_U0 - 0.02; u <= 1.0801; u += 0.008) {
    // the ray through (u, v) lands within reach below the crest and far beyond it above
    let lo = 0.3; // above the crest (far)
    let hi = 0.62; // on the field
    const dist = (v: number) => -a.fromGround(u, v).z;
    if (dist(hi) > 140) continue;
    for (let i = 0; i < 16; i++) {
      const m = (lo + hi) / 2;
      if (dist(m) > 140) lo = m;
      else hi = m;
    }
    columns.push({ u, vC: hi, depth: dist(hi + 0.004) });
  }
  // a calm crest: the depth smoothed along the columns (a median, then a box)
  const med = columns.map((c, i) => {
    const w = columns.slice(Math.max(0, i - 2), i + 3).map((k) => k.depth).sort((p, q) => p - q);
    return w[w.length >> 1];
  });
  columns.forEach((c, i) => {
    let s = 0;
    let n = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(med.length - 1, i + 2); j++) {
      s += med[j];
      n++;
    }
    c.depth = s / n;
  });
  const crestAt = (u: number): number | null => {
    if (!columns.length || u < columns[0].u) return null;
    for (let i = 0; i + 1 < columns.length; i++) {
      if (u <= columns[i + 1].u) {
        const t = (u - columns[i].u) / Math.max(1e-6, columns[i + 1].u - columns[i].u);
        return columns[i].vC + (columns[i + 1].vC - columns[i].vC) * t;
      }
    }
    return columns[columns.length - 1].vC;
  };

  /* ----- what stands nearer than the dome is taken out of its canvas ----- */
  const crownPad = (u: number, v: number) =>
    insideRing(T.CROWN, u, v) || insideRing(T.CROWN, u - 0.012, v) || insideRing(T.CROWN, u + 0.012, v) || insideRing(T.CROWN, u, v - 0.015) || insideRing(T.CROWN, u, v + 0.012);
  const spirePad = (u: number, v: number) => u > 0.402 && u < 0.43 && v > 0.335 && v < 0.383;
  const fill = new Uint8Array(W * H);
  const standing = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const i = (y * W + x) * 4;
      const crest = u >= CURTAIN_U0 - 0.01 ? crestAt(u) : null;
      const inCurtain = crest !== null && v < crest;
      const crown = v < 0.47 && crownPad(u, v);
      if (inCurtain && !crown && !isSky(i)) standing[y * W + x] = 1;
      if (isSky(i)) continue;
      if (crown || spirePad(u, v) || inCurtain) fill[y * W + x] = 1;
    }
  }
  // each filled pixel takes the sky either side of it along its row (a few pixels' average), or,
  // with no sky in the row, the row's far-country colour from the left edge
  const skyIdx: number[] = [];
  for (let y = 0; y < H; y++) {
    skyIdx.length = 0;
    for (let x = 0; x < W; x++) if (!fill[y * W + x] && isSky((y * W + x) * 4)) skyIdx.push(x);
    const fallback = strip(0.004, 0.05, y / H, 0.004);
    let k = 0;
    for (let x = 0; x < W; x++) {
      if (!fill[y * W + x]) continue;
      while (k < skyIdx.length && skyIdx[k] < x) k++;
      const L = k > 0 ? skyIdx[k - 1] : -1;
      const R = k < skyIdx.length ? skyIdx[k] : -1;
      const near = Math.min(L >= 0 ? x - L : 1e9, R >= 0 ? R - x : 1e9);
      const avg = (x0: number, dir: number, c: number) => {
        let s = 0;
        let n = 0;
        for (let j = 0; j < 5; j++) {
          const xx = x0 + dir * j;
          if (xx < 0 || xx >= W || fill[y * W + xx] || !isSky((y * W + xx) * 4)) continue;
          s += src[(y * W + xx) * 4 + c];
          n++;
        }
        return n ? s / n : src[(y * W + x0) * 4 + c];
      };
      const i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        let val: number;
        if (L >= 0 && R >= 0) {
          const t = (x - L) / (R - L);
          val = avg(L, -1, c) * (1 - t) + avg(R, 1, c) * t;
        } else if (L >= 0) val = avg(L, -1, c);
        else if (R >= 0) val = avg(R, 1, c);
        else val = fallback[c];
        // far from any sky in its row (under the grove): the far country's haze
        if (near > 160) val = val * 0.5 + fallback[c] * 0.5;
        d[i + c] = val;
      }
    }
  }
  // soften the filled rows down the columns (rows were filled independently)
  const rowsFilled = new Uint8ClampedArray(d);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!fill[y * W + x]) continue;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        let n = 0;
        for (let j = -4; j <= 4; j++) {
          const yy = y + j;
          if (yy < 0 || yy >= H) continue;
          s += rowsFilled[(yy * W + x) * 4 + c];
          n++;
        }
        d[(y * W + x) * 4 + c] = s / n;
      }
    }
  }
  g.putImageData(im, 0, 0);
  const clean = new THREE.CanvasTexture(cv);
  clean.colorSpace = THREE.SRGBColorSpace;
  clean.wrapS = clean.wrapT = THREE.ClampToEdgeWrapping;

  // the continuation's rows: the left edge column (the canvas's only clean sky and far country)
  const edge = document.createElement('canvas');
  edge.width = 1;
  edge.height = 256;
  const e2d = edge.getContext('2d');
  if (!e2d) return;
  for (let r = 0; r < 256; r++) {
    const [R, G, B] = strip(0.004, 0.08, r / 255);
    e2d.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`;
    e2d.fillRect(0, r, 1, 1);
  }
  const edgeTex = new THREE.CanvasTexture(edge);
  edgeTex.colorSpace = THREE.SRGBColorSpace;
  edgeTex.minFilter = THREE.LinearFilter;
  edgeTex.generateMipmaps = false;

  // Bruegel's own colours for the far country
  const zenith = col(strip(0.02, 0.3, 0.03, 0.03));
  zenith.multiply(new THREE.Color(0.9, 0.92, 0.97));
  const haze = col(strip(0.0, 0.25, 0.3, 0.008));
  const valley = col(strip(0.18, 0.45, 0.4, 0.02));
  const meadow = col(strip(0.13, 0.3, 0.47, 0.012));
  const ripe = col(strip(0.03, 0.12, 0.37, 0.008));
  const wood = col(strip(0.36, 0.44, 0.405, 0.012));
  const pond = col(strip(0.1, 0.2, 0.535, 0.006));

  const tanV = Math.tan((cam.fov * Math.PI) / 360);
  const tanH = tanV * a.size.aspect;
  const P = (cam.pitch * Math.PI) / 180;
  const eye = a.eye.clone();
  const common = {
    uEye: { value: eye },
    uCam: { value: new THREE.Vector4(tanH, tanV, Math.cos(P), Math.sin(P)) },
    uPitch: { value: P },
    uClean: { value: clean },
    uEdge: { value: edgeTex },
    uZenith: { value: zenith },
    uHaze: { value: haze },
    uValley: { value: valley },
  };
  const owned: Array<{ dispose(): void }> = [clean, edgeTex];

  /* ----- the dome ----- */
  const domeGeo = new THREE.SphereGeometry(DOME_R, 128, 64);
  domeGeo.translate(eye.x, eye.y, eye.z);
  const domeMat = new THREE.ShaderMaterial({
    uniforms: { ...common, uDbgD: { value: typeof location !== 'undefined' && location.search.includes('hdbg') ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uDbgD;
      varying vec3 vW;
      void main() {
        gl_FragColor = vec4(domeColor(normalize(vW - uEye)), 1.0);
        if (uDbgD > 0.5) gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.0, 0.0, 1.0), 0.4);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    fog: false,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.name = 'harvesters:sky-dome';
  dome.frustumCulled = false;
  a.scene.add(dome);
  owned.push(domeGeo, domeMat);

  /* ----- the valley beyond the brow ----- */
  const pos: number[] = [];
  const alpha: number[] = [];
  const idx: number[] = [];
  const radii: number[] = [];
  for (let r = SKIN_R0; r < SKIN_R1; r += Math.max(0.6, r * 0.035)) radii.push(r);
  radii.push(SKIN_R1);
  const A0 = -2.1;
  const A1 = 2.1;
  const NA = 220;
  for (const r of radii) {
    for (let j = 0; j <= NA; j++) {
      const az = A0 + ((A1 - A0) * j) / NA;
      const x = eye.x + r * Math.sin(az);
      const z = eye.z - r * Math.cos(az);
      // pulled a little toward the painter's eye along his own ray: from the eye it lies exactly on
      // the ground it paints, from the walk it stays clear of the shell's coarser terrain facets
      const y = a.ground(x, z);
      const k = 0.975;
      pos.push(eye.x + (x - eye.x) * k, eye.y + (y - eye.y) * k, eye.z + (z - eye.z) * k);
      alpha.push(Math.min(1, Math.max(0, (beyondBrow(x, z) - 0.3) / 4)));
    }
  }
  for (let i = 0; i + 1 < radii.length; i++) {
    for (let j = 0; j < NA; j++) {
      const p0 = i * (NA + 1) + j;
      const p1 = p0 + NA + 1;
      if (alpha[p0] + alpha[p0 + 1] + alpha[p1] + alpha[p1 + 1] <= 0) continue;
      idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
    }
  }
  if (typeof location !== 'undefined' && location.search.includes('hdbg')) {
    const b: Record<string, string> = {};
    radii.forEach((r, i) => {
      if (i % 12) return;
      const j = NA / 2;
      const o = (i * (NA + 1) + j) * 3;
      b[r.toFixed(0)] = `y${pos[o + 1].toFixed(1)} z${pos[o + 2].toFixed(0)} a${alpha[i * (NA + 1) + j].toFixed(2)} g${a.ground(0, -r).toFixed(1)}`;
    });
    console.warn('HSKIN', JSON.stringify(b), idx.length);
  }
  const skinGeo = new THREE.BufferGeometry();
  skinGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  skinGeo.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alpha, 1));
  skinGeo.setIndex(idx);
  skinGeo.computeBoundingSphere();
  const plateU = { value: a.original as THREE.Texture };
  const skinMat = new THREE.ShaderMaterial({
    uniforms: {
      ...common,
      uPlate: plateU,
      uMeadow: { value: meadow },
      uRipe: { value: ripe },
      uWood: { value: wood },
      uPond: { value: pond },
      uR1: { value: SKIN_R1 },
      uDbg: { value: typeof location !== 'undefined' && location.search.includes('hdbg') ? 1 : 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform sampler2D uPlate;
      uniform vec3 uMeadow;
      uniform vec3 uRipe;
      uniform vec3 uWood;
      uniform vec3 uPond;
      uniform float uR1;
      uniform float uDbg;
      varying vec3 vW;
      varying float vA;
      // Bruegel's valley in plan: strip fields and pastures laid along the slope, edged with
      // hedgerows, copses of round dark crowns with sunlit tops, the odd pale lane
      vec3 country(vec2 p, float dist) {
        float a = 0.42;
        mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
        vec2 q = R * p;
        vec2 warp = vec2(hfbm(vec3(p * 0.012, 1.0)), hfbm(vec3(p * 0.012, 5.0))) - 0.5;
        q += warp * 26.0;
        vec2 cell = vec2(15.0, 34.0);
        vec2 id = floor(q / cell);
        vec2 f = fract(q / cell);
        float h = hhash(vec3(id, 3.0));
        vec3 c = h < 0.3 ? uRipe : (h < 0.62 ? uMeadow : mix(uMeadow, uRipe, 0.45 + 0.3 * hhash(vec3(id, 9.0))));
        c *= 0.9 + 0.2 * hhash(vec3(id, 7.0));
        // furrows / swaths along each strip, as dry hatching
        float rows = 0.5 + 0.5 * sin((h > 0.5 ? q.x : q.y) * 2.6 + h * 30.0);
        c *= 0.95 + 0.07 * rows * smoothstep(90.0, 30.0, dist);
        // hedgerows along the strip edges, with trees standing in them
        float e = min(min(f.x, 1.0 - f.x) * cell.x, min(f.y, 1.0 - f.y) * cell.y);
        float hedgeN = hnoise(vec3(q * 0.35, 2.0));
        float hedge = (1.0 - smoothstep(0.6, 1.8 + 1.6 * hedgeN, e)) * step(0.35, hhash(vec3(id + vec2(0.5), 4.0)));
        vec3 crown = mix(uWood, uMeadow * 1.15, smoothstep(0.55, 0.8, hnoise(vec3(p * 0.9, 6.0))) * 0.6);
        c = mix(c, crown, hedge * 0.9);
        // copses
        float cp = hfbm(vec3(p * 0.022, 8.0)) + 0.25 * hnoise(vec3(p * 0.3, 2.0));
        float copse = smoothstep(0.66, 0.7, cp);
        vec3 woods = mix(uWood * 0.8, uWood * 1.35, smoothstep(0.45, 0.85, hnoise(vec3(p * 0.7 + vec2(0.0, 0.4), 3.0))));
        c = mix(c, woods, copse);
        // brush grain
        c *= 0.94 + 0.12 * hnoise(vec3(p * 1.7, 1.0));
        // the summer haze thickens with distance
        float k = 1.0 - exp(-dist / 210.0);
        return mix(c, mix(uHaze, uValley, 0.25), k * 0.82);
      }
      void main() {
        if (vA < 0.004) discard;
        vec3 dEye = normalize(vW - uEye);
        // world place of the painted ground (the skin is pulled toward the eye by 2.5%)
        vec3 G = uEye + (vW - uEye) / 0.975;
        float dist = length(G.xz - uEye.xz);
        vec3 q = painterUV(dEye);
        vec3 c = country(G.xz, dist);
        if (q.z > 0.5) {
          float w;
          vec2 m = mirrorUV(q.xy, dEye, w);
          if (w > 0.0) c = mix(c, texture2D(uPlate, vec2(m.x, 1.0 - m.y)).rgb, w);
        }
        // toward the dome the valley becomes the dome's own far country, so the two meet seamlessly
        c = mix(c, domeColor(dEye), smoothstep(uR1 - 80.0, uR1, dist));
        if (uDbg > 0.5) c = mix(c, vec3(1.0, 0.0, 0.0), 0.5);
        gl_FragColor = vec4(c, vA);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: true,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  const skin = new THREE.Mesh(skinGeo, skinMat);
  skin.name = 'harvesters:valley';
  skin.frustumCulled = false;
  skin.renderOrder = -1;
  if (typeof location !== 'undefined' && location.search.includes('hdbg2')) skinMat.depthTest = false;
  // the cleaned plate (every built object erased) is the shell's: borrow it once it exists
  let found = false;
  skin.onBeforeRender = () => {
    if (found) return;
    const t = a.scene.getObjectByName('atelier:terrain') as THREE.Mesh | undefined;
    const m = t?.material as THREE.ShaderMaterial | undefined;
    const p = m?.uniforms?.uPlate?.value as THREE.Texture | undefined;
    if (p) {
      plateU.value = p;
      found = true;
    }
  };
  a.scene.add(skin);
  owned.push(skinGeo, skinMat);

  /* ----- the grove, church and cottages standing on the crest of the cut field ----- */
  if (columns.length > 1) {
    const MW = 420;
    const MH = Math.round(MW / a.size.aspect);
    const mask = new Uint8Array(MW * MH);
    for (let y = 0; y < MH; y++) {
      for (let x = 0; x < MW; x++) {
        // 2x2 box of the full-size map
        let s = 0;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) s += standing[Math.min(H - 1, y * 2 + j) * W + Math.min(W - 1, x * 2 + i)];
        mask[y * MW + x] = Math.round((s / 4) * 255);
      }
    }
    // a slight soften so leaf edges are brushed, not cut
    const m2 = new Uint8Array(mask);
    for (let y = 1; y < MH - 1; y++)
      for (let x = 1; x < MW - 1; x++) {
        let s = 0;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += mask[(y + j) * MW + x + i] * (i === 0 && j === 0 ? 4 : 1);
        m2[y * MW + x] = Math.round(s / 12);
      }
    // flipped to texture rows (bottom-up)
    const flip = new Uint8Array(MW * MH);
    for (let y = 0; y < MH; y++) flip.set(m2.subarray((MH - 1 - y) * MW, (MH - y) * MW), y * MW);
    const maskTex = new THREE.DataTexture(flip, MW, MH, THREE.RedFormat, THREE.UnsignedByteType);
    maskTex.unpackAlignment = 1;
    maskTex.magFilter = THREE.LinearFilter;
    maskTex.minFilter = THREE.LinearFilter;
    maskTex.needsUpdate = true;
    owned.push(maskTex);

    const cpos: number[] = [];
    const cuv: number[] = [];
    const cidx: number[] = [];
    const vTop = 0.0;
    const NV = 48;
    for (let i = 0; i < columns.length; i++) {
      const c = columns[i];
      const vBot = c.vC + 0.006;
      for (let k = 0; k <= NV; k++) {
        const v = vTop + ((vBot - vTop) * k) / NV;
        const p = a.pixel(c.u, v, c.depth);
        cpos.push(p.x, p.y, p.z);
        cuv.push(c.u, 1 - v);
      }
    }
    for (let i = 0; i + 1 < columns.length; i++) {
      for (let k = 0; k < NV; k++) {
        const p0 = i * (NV + 1) + k;
        const p1 = p0 + NV + 1;
        cidx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
      }
    }
    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
    cGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
    cGeo.setIndex(cidx);
    cGeo.computeBoundingSphere();
    const cMat = new THREE.ShaderMaterial({
      uniforms: { uOrig: { value: a.original }, uMask: { value: maskTex }, uU0: { value: CURTAIN_U0 }, uHaze: { value: haze } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vW;
        void main() {
          vUv = uv;
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uOrig;
        uniform sampler2D uMask;
        uniform float uU0;
        uniform vec3 uHaze;
        varying vec2 vUv;
        varying vec3 vW;
        void main() {
          // past the frame the grove is the canvas's own edge band read back mirrored
          vec2 uv = vec2(vUv.x > 0.994 ? 1.988 - vUv.x : vUv.x, vUv.y);
          float m = texture2D(uMask, uv).r;
          // the sheet begins behind the trunk along a ragged line, and past the frame thins out in
          // clumps (a tree, a gap, a lower bush), never on a straight line
          float j = fract(sin(dot(floor(vUv * vec2(400.0, 300.0)), vec2(12.9898, 78.233))) * 43758.5453) * 0.006;
          vec2 cl = floor(vUv * vec2(70.0, 34.0));
          float clump = fract(sin(dot(cl, vec2(41.3, 289.1))) * 15731.743);
          float thin = 1.0 - smoothstep(1.0, 1.075, vUv.x + 0.035 * clump + 0.096 * vUv.y - 0.06);
          m *= smoothstep(uU0, uU0 + 0.02, vUv.x + j) * thin;
          if (m < 0.02) discard;
          vec3 c = texture2D(uOrig, uv).rgb;
          // what stands past the frame is a little farther in the haze
          c = mix(c, uHaze, 0.25 * smoothstep(1.0, 1.07, vUv.x));
          gl_FragColor = vec4(c, m);
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    const curtain = new THREE.Mesh(cGeo, cMat);
    curtain.name = 'harvesters:grove-on-the-crest';
    curtain.renderOrder = 1;
    a.scene.add(curtain);
    owned.push(cGeo, cMat);
    console.debug(`harvesters horizon: crest ${columns.map((c) => `${c.u.toFixed(3)}:${c.vC.toFixed(3)}@${c.depth.toFixed(0)}`).join(' ')}`);
  }

  dome.addEventListener('removed', () => {
    for (const o of owned) o.dispose();
  });
}

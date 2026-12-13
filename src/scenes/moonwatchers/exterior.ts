import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { firTexture, softEdged } from './paint';
import { noise3, sequence } from './wood';

/**
 * Everything beyond the outlook: the dusk sky, the horizon glow, the far
 * ridges, and the fir valley under the rim.
 *
 * The sky is one closed dome around the painter. Seen from the painter's
 * place it carries the canvas exactly. It never carries a painted object that
 * the scene has built in depth (those zones hold clean sky), and once the
 * visitor walks away from the painter's place the thin painted twigs give way
 * to the same clean sky, so nothing painted hangs behind the men as a sheet.
 * The clean sky is measured from the canvas itself: every sky pixel that is
 * not branch, figure or rock, spread smoothly over the gaps.
 */

type Zone = [number, number][];
const DEG = Math.PI / 180;

export interface ExteriorSpec {
  fov: number;
  pitch: number;
  /** image row of the painted horizon */
  horizon: number;
  /** radius of the dome, metres */
  radius: number;
  /** image point of the moon */
  moon: [number, number];
  /** contours of everything built in depth: clean sky stands behind them */
  zones: Zone[];
  /** loose zones of open sky round a modelled object */
  soft: Zone[];
  /** world id, for the reviewed surround plate (public/art/<id>/surround.webp) */
  id: string;
  /** the museum canvas inside the square surround plate: left, top, right, bottom */
  rect: [number, number, number, number];
  /** distance from the painter's place over which painted twigs give way to clean sky */
  fade: [number, number];
}

/** Distance over which painted twigs dissolve and modelled ones appear, shared with the scene. */
export const FADE: [number, number] = [0.15, 1.4];

function boxBlur(src: Float32Array, w: number, h: number, ch: number, r: number): Float32Array {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++)
    for (let c = 0; c < ch; c++) {
      let acc = 0;
      for (let x = -r; x <= r; x++) acc += src[(y * w + Math.min(w - 1, Math.max(0, x))) * ch + c];
      for (let x = 0; x < w; x++) {
        tmp[(y * w + x) * ch + c] = acc / (2 * r + 1);
        acc += src[(y * w + Math.min(w - 1, x + r + 1)) * ch + c] - src[(y * w + Math.max(0, x - r)) * ch + c];
      }
    }
  for (let x = 0; x < w; x++)
    for (let c = 0; c < ch; c++) {
      let acc = 0;
      for (let y = -r; y <= r; y++) acc += tmp[(Math.min(h - 1, Math.max(0, y)) * w + x) * ch + c];
      for (let y = 0; y < h; y++) {
        out[(y * w + x) * ch + c] = acc / (2 * r + 1);
        acc += tmp[(Math.min(h - 1, y + r + 1) * w + x) * ch + c] - tmp[(Math.max(0, y - r) * w + x) * ch + c];
      }
    }
  return out;
}

function drawZones(w: number, h: number, zones: Zone[], grow: number, soft: Zone[] = []): Uint8ClampedArray {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.strokeStyle = '#fff';
  g.lineWidth = Math.max(0.01, grow * 2);
  g.lineJoin = 'round';
  for (const z of zones) {
    g.beginPath();
    z.forEach(([u, v], i) => (i ? g.lineTo(u * w, v * h) : g.moveTo(u * w, v * h)));
    g.closePath();
    g.fill();
    if (grow > 0) g.stroke();
  }
  // open-sky zones have no painted edge to keep: they melt into the sky around them
  g.filter = `blur(${Math.max(1, w / 170)}px)`;
  for (const z of soft) {
    g.beginPath();
    z.forEach(([u, v], i) => (i ? g.lineTo(u * w, v * h) : g.moveTo(u * w, v * h)));
    g.closePath();
    g.fill();
  }
  g.filter = 'none';
  return g.getImageData(0, 0, w, h).data;
}

/** The sky of the canvas with every branch, figure and rock taken out, as a small smooth image. */
function cleanSky(image: CanvasImageSource, spec: ExteriorSpec, aspect: number): { sky: THREE.DataTexture; gradient: THREE.DataTexture } {
  const w = 120;
  const h = Math.round(w / aspect);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  const zone = drawZones(w, h, [...spec.zones, ...spec.soft], 1.5);
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  const hz = Math.floor((spec.horizon - 0.035) * h);
  // a sky pixel is as light as the lightest of its neighbourhood: twigs and leaves are darker
  const valid = new Float32Array(w * h);
  const R = 2;
  // the open sky of each row: its lighter pixels
  const rowSky = new Float32Array(h);
  for (let y = 0; y < hz; y++) {
    const row: number[] = [];
    for (let x = 0; x < w; x++) if (zone[(y * w + x) * 4] <= 20) row.push(lum[y * w + x]);
    row.sort((p, q) => p - q);
    rowSky[y] = row.length ? row[Math.floor(row.length * 0.8)] : 0;
  }
  const moonlit = (x: number, y: number): boolean => {
    const mu = (x + 0.5) / w - spec.moon[0];
    const mv = ((y + 0.5) / h - spec.moon[1]) / aspect;
    return mu * mu + mv * mv < 0.032 * 0.032; // the crescent itself is a solid, not sky
  };
  for (let y = 0; y < hz; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (zone[i * 4] > 20 || moonlit(x, y)) continue;
      let top = 0;
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && xx < w && yy >= 0 && yy < hz && !moonlit(xx, yy)) top = Math.max(top, lum[yy * w + xx]);
        }
      // sky is light for its row and never as brown as wood or leaves
      if (lum[i] >= top - 7 && lum[i] >= rowSky[y] - 10 && px[i * 4 + 2] > 0.5 * px[i * 4]) valid[i] = 1;
    }
  // The dusk sky is a glow round the moon over a vertical gradient. For each row, and each
  // distance from the moon's column, take the lighter sky pixels from both sides: a branch
  // on one side never darkens the sky that is built from it.
  const BINS = 7;
  const BW = 0.1;
  const prof: Array<Array<number[] | null>> = [];
  for (let y = 0; y < hz; y++) {
    const bins: Array<Array<[number, number]>> = Array.from({ length: BINS }, () => []);
    for (let yy = Math.max(0, y - 2); yy <= Math.min(hz - 1, y + 2); yy++)
      for (let x = 0; x < w; x++) {
        const i = yy * w + x;
        if (!valid[i]) continue;
        const b = Math.min(BINS - 1, Math.floor(Math.abs((x + 0.5) / w - spec.moon[0]) / BW));
        bins[b].push([lum[i], i]);
      }
    prof.push(
      bins.map((list) => {
        if (list.length < 4) return null;
        list.sort((p, q) => q[0] - p[0]);
        const n = Math.max(2, Math.floor(list.length * 0.4));
        const m = [0, 0, 0];
        for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) m[c] += px[list[k][1] * 4 + c] / n;
        return m;
      }),
    );
  }
  for (const order of [1, -1]) {
    for (let k = 0; k < hz; k++) {
      const y = order > 0 ? k : hz - 1 - k;
      for (let b = 0; b < BINS; b++) {
        if (prof[y][b]) continue;
        const near = [b - 1, b + 1, b - 2, b + 2].find((q) => q >= 0 && q < BINS && prof[y][q]);
        prof[y][b] = near !== undefined ? prof[y][near] : (prof[y - order]?.[b] ?? null);
      }
    }
  }
  const out = new Float32Array(w * h * 3);
  for (let y = 0; y < hz; y++)
    for (let x = 0; x < w; x++) {
      const t = Math.max(0, Math.min(BINS - 1.001, Math.abs((x + 0.5) / w - spec.moon[0]) / BW - 0.5));
      const b = Math.floor(t);
      const p0 = prof[y][b] ?? [90, 75, 70];
      const p1 = prof[y][b + 1] ?? p0;
      for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = p0[c] + (p1[c] - p0[c]) * (t - b);
    }
  // below the horizon there is no sky: the horizon row continues
  for (let y = hz; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) out[(y * w + x) * 3 + c] = out[((hz - 1) * w + x) * 3 + c];
  const smooth = boxBlur(boxBlur(out, w, h, 3, 3), w, h, 3, 3);
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = smooth[i * 3];
    data[i * 4 + 1] = smooth[i * 3 + 1];
    data[i * 4 + 2] = smooth[i * 3 + 2];
    data[i * 4 + 3] = 255;
  }
  const sky = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  sky.colorSpace = THREE.SRGBColorSpace;
  sky.magFilter = sky.minFilter = THREE.LinearFilter;
  sky.needsUpdate = true;

  // the same sky as a function of elevation alone, for every direction the canvas does not cover
  const N = 96;
  const E0 = -0.2;
  const E1 = Math.PI / 2;
  const tanV = Math.tan((spec.fov * DEG) / 2);
  const rowMean = (v: number): [number, number, number] => {
    const y = Math.min(hz - 1, Math.max(0, Math.round(v * h - 0.5)));
    const m: [number, number, number] = [0, 0, 0];
    let n = 0;
    for (let x = Math.floor(w * 0.25); x < w * 0.8; x++, n++) for (let c = 0; c < 3; c++) m[c] += smooth[(y * w + x) * 3 + c];
    return [m[0] / n, m[1] / n, m[2] / n];
  };
  const top = rowMean(0);
  const zenith = [top[0] * 0.62, top[1] * 0.62, top[2] * 0.72];
  const topElev = spec.pitch * DEG + Math.atan(tanV);
  const grad = new Uint8Array(N * 4);
  for (let i = 0; i < N; i++) {
    const e = E0 + ((E1 - E0) * (i + 0.5)) / N;
    let c: number[];
    if (e <= topElev) {
      c = rowMean((1 - Math.tan(e - spec.pitch * DEG) / tanV) / 2);
    } else {
      const t = Math.pow((e - topElev) / (E1 - topElev), 0.8);
      c = top.map((x, k) => x + (zenith[k] - x) * t);
    }
    grad.set([c[0], c[1], c[2], 255], i * 4);
  }
  const gradient = new THREE.DataTexture(grad, 1, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  gradient.colorSpace = THREE.SRGBColorSpace;
  gradient.magFilter = gradient.minFilter = THREE.LinearFilter;
  gradient.needsUpdate = true;
  return { sky, gradient };
}

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * The reviewed surround plate: the empty landscape round the canvas, seen from the painter's
 * eye with the painter's pitch, the canvas at uRect. Its tone is brought to the canvas's own
 * clean sky, so the two meet without a step.
 */
const PLATE_GLSL = /* glsl */ `
uniform sampler2D uPlate;
uniform float uHasPlate;
uniform vec4 uRect;
uniform sampler2D uClean;
uniform vec2 uTan;
uniform vec2 uPitch;
uniform float uHzV;
vec2 canvasUV(vec3 d, out float front) {
  vec3 c = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
  front = step(1e-3, c.z);
  if (c.z <= 1e-3) return vec2(4.0);
  return vec2(0.5 + c.x / (c.z * uTan.x) * 0.5, 0.5 - c.y / (c.z * uTan.y) * 0.5);
}
vec4 plateAt(vec3 d) {
  float front;
  vec2 uv = canvasUV(d, front);
  if (front < 0.5 || uHasPlate < 0.5) return vec4(0.0);
  vec2 sz = uRect.zw - uRect.xy;
  vec2 s = uRect.xy + uv * sz;
  float e = min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y));
  vec3 p = texture2D(uPlate, vec2(s.x, 1.0 - s.y)).rgb;
  vec2 cl = clamp(uv, 0.0, 1.0);
  cl.y = min(cl.y, uHzV - 0.05);
  vec2 sc = uRect.xy + cl * sz;
  vec3 low = textureLod(uPlate, vec2(sc.x, 1.0 - sc.y), 5.0).rgb;
  vec3 ratio = clamp(texture2D(uClean, cl).rgb / max(low, vec3(0.02)), 0.6, 1.7);
  return vec4(p * ratio, smoothstep(0.0, 0.08, e));
}
`;

const DOME_FRAG = /* glsl */ `
uniform sampler2D uOrig;
uniform sampler2D uGrad;
uniform sampler2D uMask;
uniform vec3 uEye;
${PLATE_GLSL}
uniform float uHzElev;
uniform float uMoonAz;
uniform vec3 uHaze;
uniform vec3 uFloor;
uniform vec2 uFade;
varying vec3 vDir;

float hash(float n) { return fract(sin(n) * 43758.5453); }
float wave(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
float cell(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float mottle(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cell(i), cell(i + vec3(1, 0, 0)), f.x), mix(cell(i + vec3(0, 1, 0)), cell(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(cell(i + vec3(0, 0, 1)), cell(i + vec3(1, 0, 1)), f.x), mix(cell(i + vec3(0, 1, 1)), cell(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
uniform vec3 uDuskLow;
uniform vec3 uDuskMid;
uniform vec3 uDuskHigh;
uniform vec3 uPainted;

void main() {
  vec3 d = normalize(vDir);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float az = atan(d.x, -d.z);
  vec3 c = vec3(d.x, d.y * uPitch.x + d.z * uPitch.y, d.y * uPitch.y - d.z * uPitch.x);
  float front = step(1e-3, c.z);
  vec2 uv = vec2(4.0);
  if (c.z > 1e-3) uv = vec2(0.5 + c.x / (c.z * uTan.x) * 0.5, 0.5 - c.y / (c.z * uTan.y) * 0.5);

  // clean dusk sky: the afterglow sits round the moon, the far side of the sky is dimmer and cooler
  float away = abs(az - uMoonAz);
  away = min(away, 6.2831853 - away);
  // toward the zenith the azimuth stops mattering
  float turn = smoothstep(0.5, 2.7, away) * (1.0 - smoothstep(0.5, 1.3, elev));
  vec3 g = texture2D(uGrad, vec2(0.5, clamp((elev + 0.2) / (1.5707963 + 0.2), 0.0, 1.0))).rgb;
  // away from the afterglow: a rose-grey horizon under violet, deepening to slate overhead
  float up = clamp(elev - uHzElev, 0.0, 1.57);
  vec3 dusk = mix(mix(uDuskLow, uDuskMid, smoothstep(0.02, 0.34, up)), uDuskHigh, smoothstep(0.3, 1.25, up));
  g = mix(g, dusk, turn);
  vec2 cl = clamp(uv, 0.0, 1.0);
  float wS = front * (1.0 - smoothstep(0.0, 0.5, length(uv - cl)));
  vec3 sky = mix(g, texture2D(uClean, vec2(cl.x, min(cl.y, uHzV))).rgb, wS);

  // long thin banks of evening cloud, drawn out level and broken like dry brushwork
  vec3 q = vec3(d.x * 2.2, d.y * 17.0, d.z * 2.2);
  float bank = mottle(q) * 0.62 + mottle(q * 2.7 + 5.0) * 0.26 + mottle(q * vec3(8.0, 5.0, 8.0)) * 0.12;
  float strata = smoothstep(0.52, 0.74, bank) * smoothstep(0.05, 0.2, up) * (1.0 - smoothstep(0.5, 0.95, up)) * (1.0 - wS);
  float shade = smoothstep(0.55, 0.78, mottle(q * 1.4 + 11.0));
  sky = mix(sky, mix(sky * vec3(1.32, 1.12, 1.08), sky * vec3(0.7, 0.72, 0.84), shade), strata * 0.75);
  // the first stars, only well up and away from the moon
  vec3 sq = d * 140.0;
  float star = step(0.9965, cell(floor(sq))) * smoothstep(0.34, 0.08, length(fract(sq) - 0.5));
  sky += vec3(0.32, 0.3, 0.27) * star * smoothstep(0.3, 0.75, up) * (1.0 - wS);

  // mist over the valley below the horizon
  vec3 mist = uHaze * mix(vec3(1.0), vec3(0.55, 0.58, 0.7), turn);
  sky = mix(sky, mix(mist, uFloor, smoothstep(0.0, 0.05, uHzElev - elev)), smoothstep(-0.01, 0.03, uHzElev - elev));

  // two far wooded ridges, low where the painter looked out, rising to either side
  float open = smoothstep(0.4, 1.0, abs(az));
  float fw = fwidth(elev) * 1.2 + 1e-4;
  float r1 = uHzElev + 0.006 + 0.016 * wave(az * 5.0 + 4.0) + open * (0.03 + 0.06 * wave(az * 2.6 + 1.7)) + 0.006 * wave(az * 70.0) + 0.003 * wave(az * 230.0);
  float r2 = uHzElev - 0.012 + open * (0.012 + 0.05 * wave(az * 4.3 + 9.1)) + 0.009 * wave(az * 110.0 + 3.0) + 0.005 * wave(az * 300.0);
  sky = mix(sky, mix(mist, sky, 0.45) * 0.82, (0.5 + 0.5 * open) * smoothstep(r1 + fw + 0.003, r1 - fw, elev));
  sky = mix(sky, mist * 0.45, (0.3 + 0.7 * open) * smoothstep(r2 + fw + 0.003, r2 - fw, elev));

  // the reviewed landscape plate: open sky, the amber horizon and the far hills below it
  // (inside the frame only once the visitor has left the painter's place: there the canvas's own sky stands)
  vec4 land = plateAt(d);
  float gone = smoothstep(uFade.x, uFade.y, distance(cameraPosition, uEye));
  // the canvas's edge is no hard frame: a wide, gentle fade either side of it, and the line itself
  // wanders with multi-scale mottle in d, so turning toward the pines never shows a 90 degree corner
  float wander = (mottle(d * 7.0) - 0.5) * 0.05 + (mottle(d * 19.0 + 3.1) - 0.5) * 0.025 + (mottle(d * 53.0 + 7.7) - 0.5) * 0.01;
  float framed = front * smoothstep(-0.07, 0.07, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)) + wander);
  sky = mix(sky, land.rgb, land.a * mix(1.0 - framed, 1.0, gone) * (1.0 - smoothstep(0.1, 0.17, uHzElev - elev)));

  // the canvas itself, from the painter's place only
  // Looking as the painter looked, the canvas runs to its very edge; turning the head away
  // lets its margin sink into the surrounding sky, so no framed sheet hangs overhead.
  vec3 ahead = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  float turned = smoothstep(0.07, 0.3, acos(clamp(dot(ahead, uPainted), -1.0, 1.0)));
  float edge = min(min(uv.x, 1.0 - uv.x), uv.y);
  float inside = front * smoothstep(0.0, mix(0.012, 0.3, turned), min(edge, mix(1.0 - uv.y, 1.0, turned)));
  float built = texture2D(uMask, clamp(uv, 0.0, 1.0)).r;
  float keep = inside * (1.0 - built) * (1.0 - gone);
  vec3 col = mix(sky, texture2D(uOrig, vec2(uv.x, 1.0 - uv.y)).rgb, keep);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;

let shared: Record<string, THREE.IUniform> | null = null;
/** One set of plate uniforms for the dome and the far valley floor; the plate arrives when it has loaded. */
function plateUniforms(spec: ExteriorSpec, clean: THREE.Texture, aspect = 1): Record<string, THREE.IUniform> {
  if (shared) return shared;
  const tanV = Math.tan((spec.fov * DEG) / 2);
  const u: Record<string, THREE.IUniform> = {
    uPlate: { value: clean },
    uHasPlate: { value: 0 },
    uRect: { value: new THREE.Vector4(...spec.rect) },
    uClean: { value: clean },
    uTan: { value: new THREE.Vector2(tanV * aspect, tanV) },
    uPitch: { value: new THREE.Vector2(Math.cos(spec.pitch * DEG), Math.sin(spec.pitch * DEG)) },
    uHzV: { value: spec.horizon },
  };
  new THREE.TextureLoader().load(artUrl(spec.id, 'surround.webp'), (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 4;
    t.needsUpdate = true;
    u.uPlate.value = t;
    u.uHasPlate.value = 1;
  });
  shared = u;
  return u;
}

export const HAZE = new THREE.Color('#745b60');
/** the valley floor under the mist: darker than the mist over it */
const FLOOR_HAZE = new THREE.Color('#52444a');

/** The closed sky around the painter. */
export function skyDome(a: AtelierContext, spec: ExteriorSpec): THREE.Mesh {
  shared = null;
  const image = a.original.image as CanvasImageSource;
  const { sky, gradient } = cleanSky(image, spec, a.size.aspect);
  const mw = 1024;
  const mh = Math.round(mw / a.size.aspect);
  const zone = drawZones(mw, mh, spec.zones, 0, spec.soft);
  const md = new Uint8Array(mw * mh);
  for (let i = 0; i < mw * mh; i++) md[i] = zone[i * 4];
  const mask = new THREE.DataTexture(md, mw, mh, THREE.RedFormat, THREE.UnsignedByteType);
  mask.unpackAlignment = 1;
  mask.magFilter = mask.minFilter = THREE.LinearFilter;
  mask.needsUpdate = true;

  const tanV = Math.tan((spec.fov * DEG) / 2);
  const hzElev = spec.pitch * DEG + Math.atan((1 - 2 * spec.horizon) * tanV);
  const moonDir = a.pixel(spec.moon[0], spec.moon[1], 10).sub(a.eye);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uOrig: { value: a.original },
      uGrad: { value: gradient },
      uMask: { value: mask },
      ...plateUniforms(spec, sky, a.size.aspect),
      uEye: { value: a.eye.clone() },
      uHzElev: { value: hzElev },
      uMoonAz: { value: Math.atan2(moonDir.x, -moonDir.z) },
      uHaze: { value: HAZE.clone() },
      uFloor: { value: FLOOR_HAZE.clone() },
      uFade: { value: new THREE.Vector2(spec.fade[0], spec.fade[1]) },
      uDuskLow: { value: new THREE.Color('#77626a') },
      uDuskMid: { value: new THREE.Color('#5d5166') },
      uDuskHigh: { value: new THREE.Color('#363449') },
      uPainted: { value: new THREE.Vector3(0, Math.sin(spec.pitch * DEG), -Math.cos(spec.pitch * DEG)) },
    },
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: THREE.BackSide,
    fog: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(spec.radius, 96, 64), material);
  dome.name = 'sky:dome';
  dome.position.copy(a.eye);
  dome.frustumCulled = false;
  dome.addEventListener('removed', () => {
    const plate = shared?.uPlate.value as THREE.Texture | undefined;
    if (plate && plate !== sky) plate.dispose();
    shared = null;
    sky.dispose();
    gradient.dispose();
    mask.dispose();
  });
  return dome;
}

/** A material whose surfaces appear as the visitor leaves the painter's place (where the canvas shows them painted). */
export function appearing(eye: THREE.Vector3, fade: [number, number]): THREE.MeshStandardMaterial {
  return appear(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide }), eye, fade, 'standard');
}

function appear<M extends THREE.Material>(m: M, eye: THREE.Vector3, fade: [number, number], key: string): M {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPainter = { value: eye.clone() };
    shader.uniforms.uAppear = { value: new THREE.Vector2(fade[0], fade[1]) };
    shader.fragmentShader = shader.fragmentShader.replace(
      'void main() {',
      /* glsl */ `uniform vec3 uPainter;
uniform vec2 uAppear;
void main() {
  float shown = smoothstep(uAppear.x, uAppear.y, distance(cameraPosition, uPainter));
  if (shown <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;`,
    );
  };
  m.customProgramCacheKey = () => `moonwatchers-appearing-${key}`;
  return m;
}

/** True when the terrain hides world point p from the painter. */
function hidden(a: AtelierContext, p: THREE.Vector3): boolean {
  const e = a.eye;
  for (let i = 1; i < 48; i++) {
    const s = (i / 48) * 0.97;
    const x = e.x + (p.x - e.x) * s;
    const z = e.z + (p.z - e.z) * s;
    if (a.ground(x, z) > e.y + (p.y - e.y) * s + 0.03) return true;
  }
  return false;
}

/** True when the painter's canvas shows world point p. */
function painted(a: AtelierContext, p: THREE.Vector3, pad: number): boolean {
  const q = a.project(p);
  if (!q || q.u < -pad || q.u > 1 + pad || q.v < -pad || q.v > 1 + pad) return false;
  return !hidden(a, p);
}

/**
 * Ground of the valley and the far slopes, on the terrain itself, from
 * `inner` metres out. It leaves out every patch the painter could see, so the
 * canvas keeps its own ground there.
 */
export function valleyGround(a: AtelierContext, inner: number, outer: number): THREE.Group {
  const SEG = 160;
  const radii: number[] = [0];
  for (let r = 0; r < 60; ) {
    r += Math.max(0.3, r * 0.055);
    radii.push(Math.min(r, 60));
  }
  const rings = radii.filter((r) => r >= inner && r <= outer);
  const pos: number[] = [];
  const col: number[] = [];
  const keep: boolean[] = [];
  const dark = new THREE.Color('#1d1b13');
  const moss = new THREE.Color('#2b2a19');
  const c = new THREE.Color();
  const p = new THREE.Vector3();
  for (const r of rings) {
    for (let j = 0; j < SEG; j++) {
      const t = (j / SEG) * Math.PI * 2;
      const x = r * Math.sin(t);
      const z = -r * Math.cos(t);
      p.set(x, a.ground(x, z), z);
      keep.push(!painted(a, p, 0.03));
      pos.push(p.x, p.y + 0.04, p.z);
      c.copy(dark).lerp(moss, noise3(x * 0.22, 3.1, z * 0.22)).multiplyScalar(0.7 + 0.5 * noise3(x * 0.9, 7.7, z * 0.9));
      c.lerp(FLOOR_HAZE, 0.96 * Math.pow(Math.min(1, Math.max(0, (r - 9) / 50)), 0.9));
      col.push(c.r, c.g, c.b);
    }
  }
  const idx: number[] = [];
  const lateIdx: number[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < SEG; j++) {
      const j1 = (j + 1) % SEG;
      const q = [i * SEG + j, i * SEG + j1, (i + 1) * SEG + j, (i + 1) * SEG + j1];
      (q.every((k) => keep[k]) ? idx : lateIdx).push(q[0], q[2], q[1], q[1], q[2], q[3]);
    }
  }
  const group = new THREE.Group();
  group.name = 'valley:ground';
  const position = new THREE.Float32BufferAttribute(pos, 3);
  const colour = new THREE.Float32BufferAttribute(col, 3);
  const sheet = (name: string, index: number[], material: THREE.Material) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', position);
    g.setAttribute('color', colour);
    g.setIndex(index);
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name;
    group.add(m);
  };
  // Far out the floor carries the plate's own hills, laid on it along the painter's rays.
  const basic = (appearFrom: [number, number]) =>
    new THREE.ShaderMaterial({
      uniforms: { ...(shared ?? {}), uEye: { value: a.eye.clone() }, uAppear: { value: new THREE.Vector2(appearFrom[0], appearFrom[1]) } },
      vertexShader: /* glsl */ `
attribute vec3 color;
varying vec3 vTint;
varying vec3 vWorld;
void main() {
  vTint = color;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uEye;
uniform vec2 uAppear;
varying vec3 vTint;
varying vec3 vWorld;
${PLATE_GLSL}
void main() {
  float shown = smoothstep(uAppear.x, uAppear.y, distance(cameraPosition, uEye));
  if (shown <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;
  vec4 land = plateAt(normalize(vWorld - uEye));
  vec3 col = mix(vTint, land.rgb, land.a * smoothstep(26.0, 40.0, length(vWorld.xz)));
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`,
      side: THREE.DoubleSide,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  sheet('valley:ground:hidden', idx, basic([-2, -1]));
  // where the painter could see the far slope the canvas keeps its own paint until the visitor moves off
  sheet('valley:ground:seen', lateIdx, basic(FADE));
  return group;
}

/** Three crossed painted cards, one unit tall: a fir whose outline is brushwork, not polygons. */
function firShape(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const W = 0.23;
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI;
    const x = Math.cos(t) * W;
    const z = Math.sin(t) * W;
    for (const [s, v] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
      pos.push(s * x, v, s * z);
      uv.push((s + 1) / 2, v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

/**
 * The fir wood in the valley and on the far slopes. Where the painter looked
 * out, the trees stay under the rim's sightline (the canvas shows open sky
 * there); to either side they rise against the sky.
 */
export function valleyForest(a: AtelierContext, inner: number, outer: number, count: number): THREE.Group {
  const rand = sequence(1826);
  const needle = new THREE.Color('#222b24');
  // the haze is warm under the afterglow and cool on the far side of the sky
  const warm = HAZE.clone();
  const cool = new THREE.Color('#514c59');
  const places: Array<{ p: THREE.Vector3; h: number; c: THREE.Color }> = [];
  const top = new THREE.Vector3();
  for (let i = 0; places.length < count && i < count * 12; i++) {
    const r = inner + (outer - inner) * Math.pow(rand(), 0.9);
    // most of the wood lies in the valley the outlook faces
    const t = rand() < 0.55 ? (rand() - 0.5) * 2.2 : rand() * Math.PI * 2;
    const x = r * Math.sin(t);
    const z = -r * Math.cos(t);
    // none on the walked hill itself: the valley starts past the rim, the slopes well outside the paths
    if (!(-z > 12.4 && Math.abs(x) < 7.5) && r < (z > 14 || Math.abs(x) > 14 ? 15 : 24)) continue;
    // stands and clearings
    if (noise3(x * 0.07, 1.3, z * 0.07) < 0.18 + 0.22 * rand()) continue;
    const y = a.ground(x, z);
    let h = (6 + 8 * rand()) * (0.75 + 0.5 * noise3(x * 0.05, 5.5, z * 0.05));
    let ok = false;
    for (let k = 0; k < 6 && !ok; k++, h *= 0.72) {
      // (a wide margin: the boughs reach well to either side of the stem)
      ok = !painted(a, top.set(x, y + h, z), 0.14) && !painted(a, top.set(x, y + h * 0.55, z), 0.14) && !painted(a, top.set(x, y + h * 0.15, z), 0.14);
      if (ok) break;
    }
    if (!ok || h < 2.2) continue;
    const haze = warm.clone().lerp(cool, Math.min(1, Math.abs(Math.atan2(x, -z)) / 2.2));
    const c = needle.clone().multiplyScalar(0.8 + 0.5 * rand()).lerp(haze, 0.72 * Math.min(1, Math.max(0, (r - 14) / 40)));
    places.push({ p: new THREE.Vector3(x, y - 0.2, z), h, c });
  }
  const group = new THREE.Group();
  group.name = 'valley:firs';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const lean = new THREE.Euler();
  const VARIANTS = 4;
  for (let v = 0; v < VARIANTS; v++) {
    const mine = places.filter((_, i) => i % VARIANTS === v);
    const map = firTexture(v);
    const material = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(0.95, 0.95, 0.95), fog: false, side: THREE.DoubleSide });
    softEdged(material);
    material.addEventListener('dispose', () => map.dispose());
    const mesh = new THREE.InstancedMesh(firShape(), material, mine.length);
    mesh.name = `valley:firs:${v}`;
    mine.forEach((f, i) => {
      q.setFromEuler(lean.set((rand() - 0.5) * 0.09, rand() * Math.PI * 2, (rand() - 0.5) * 0.09));
      const girth = f.h * (0.8 + 0.5 * rand());
      m.compose(f.p, q, new THREE.Vector3(girth, f.h, girth * (0.85 + 0.3 * rand())));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, f.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

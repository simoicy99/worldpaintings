import * as THREE from 'three';
import { ASPECT, EYE_Y, FOV, PITCH } from './plan';

/**
 * Kōrin's field has no sky: the screen is gold leaf all over. The shared shell's
 * weather is replaced, outside the painter's frame, by leaf taken from the bare
 * gold of the museum image, with its own sheet joins and losses, laid around the
 * observer by direction so it holds still as one turns and has no seam overhead.
 * Matt: no sun, no highlight, only the slow warm and cool drift of old leaf.
 */

/** bare gold in the original (x0, y0, x1, y1 on its 1680 x 768 grid) */
const LEAF: Array<[number, number, number, number]> = [
  [1160, 580, 1400, 760],
  [1445, 470, 1600, 760],
  [412, 8, 540, 128],
  [562, 8, 830, 66],
  [1188, 8, 1412, 60],
  [272, 8, 340, 128],
];

const ATLAS = 512;

/**
 * The leaf samples packed into one square, each freed of its own broad shading
 * (the screen's lighting) and brought to a common gold, so only joins, flakes
 * and grain vary. Returns the atlas and that gold.
 */
function leafAtlas(image: HTMLImageElement): { canvas: HTMLCanvasElement; gold: THREE.Color } {
  const k = image.naturalWidth / 1680;
  const patches = LEAF.map(([x0, y0, x1, y1]) => {
    const w = x1 - x0;
    const h = y1 - y0;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(image, x0 * k, y0 * k, w * k, h * k, 0, 0, w, h);
    return { c, g, data: g.getImageData(0, 0, w, h), w, h };
  });
  const gold = [0, 0, 0];
  let n = 0;
  for (const p of patches) {
    for (let i = 0; i < p.data.data.length; i += 4) for (let q = 0; q < 3; q++) gold[q] += p.data.data[i + q];
    n += p.w * p.h;
  }
  for (let q = 0; q < 3; q++) gold[q] /= n;

  for (const p of patches) {
    const { w, h } = p;
    const src = p.data.data;
    // summed-area table for the local mean
    const sum = new Float64Array((w + 1) * (h + 1) * 3);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let q = 0; q < 3; q++) {
          const at = (xx: number, yy: number) => sum[(yy * (w + 1) + xx) * 3 + q];
          sum[((y + 1) * (w + 1) + x + 1) * 3 + q] = src[(y * w + x) * 4 + q] + at(x, y + 1) + at(x + 1, y) - at(x, y);
        }
    const out = new Uint8ClampedArray(src);
    const R = 34;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - R);
        const x1 = Math.min(w, x + R + 1);
        const y0 = Math.max(0, y - R);
        const y1 = Math.min(h, y + R + 1);
        for (let q = 0; q < 3; q++) {
          const at = (xx: number, yy: number) => sum[(yy * (w + 1) + xx) * 3 + q];
          const local = (at(x1, y1) - at(x0, y1) - at(x1, y0) + at(x0, y0)) / ((x1 - x0) * (y1 - y0));
          out[(y * w + x) * 4 + q] = gold[q] + (src[(y * w + x) * 4 + q] - local) * 0.9;
        }
      }
    p.g.putImageData(new ImageData(out, w, h), 0, 0);
  }

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = ATLAS;
  const g = canvas.getContext('2d')!;
  // shelves of samples until the square is full; a different one starts each shelf
  let y = 0;
  for (let row = 0; y < ATLAS; row++) {
    let x = -((row * 67) % 120);
    let tall = 0;
    for (let i = row; x < ATLAS; i++) {
      const p = patches[i % patches.length];
      g.drawImage(p.c, x, y);
      // short samples are stacked so a shelf has no bare foot
      for (let yy = p.h; yy < 180; yy += p.h) g.drawImage(p.c, x, y + yy);
      x += p.w;
      tall = 180;
    }
    y += tall;
  }
  return { canvas, gold: new THREE.Color().setRGB(gold[0] / 255, gold[1] / 255, gold[2] / 255, THREE.SRGBColorSpace) };
}

const GLSL = /* glsl */ `
uniform sampler2D ebLeaf;
uniform mat4 ebView;
uniform vec3 ebPainter;

float ebHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float ebNoise(vec3 p) {
  vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(ebHash(i), ebHash(i + vec3(1, 0, 0)), f.x), mix(ebHash(i + vec3(0, 1, 0)), ebHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(ebHash(i + vec3(0, 0, 1)), ebHash(i + vec3(1, 0, 1)), f.x), mix(ebHash(i + vec3(0, 1, 1)), ebHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

// the small square sheets: each a touch warmer or cooler than its neighbour, and
// where one laps another a fine join that comes and goes along its length
vec3 ebSheets(vec2 p, float face) {
  const float SHEET = 0.027;              // radians
  vec2 g = p / SHEET;
  float course = floor(g.y);
  g.x += ebHash(vec3(course, face, 7.7)) * 0.8 + (ebNoise(vec3(course * 3.1, g.y * 2.0, face)) - 0.5) * 0.08;
  g.y += (ebNoise(vec3(g.x * 0.9, course, face)) - 0.5) * 0.07;
  vec2 id = floor(g);
  vec2 f = g - id;
  float tone = ebHash(vec3(id, face));
  float hue = ebHash(vec3(id, face + 31.0));
  vec3 sheet = mix(vec3(0.975, 0.98, 1.0), vec3(1.025, 1.012, 0.97), hue) * (0.965 + 0.07 * tone);
  vec2 px = max(fwidth(p / SHEET), vec2(1e-4));
  vec2 line = 1.0 - smoothstep(vec2(0.02), vec2(0.02) + px * 1.2, f);
  float holds = smoothstep(0.3, 0.7, ebNoise(vec3(p * 95.0, face + 2.0)));
  float lap = max(line.x, line.y) * holds * (1.0 - smoothstep(0.12, 0.35, max(px.x, px.y)));
  return sheet * (1.0 + (tone > 0.55 ? 0.085 : -0.07) * lap);
}

// one face of leaf: p in radians on the face; pieces two sheets wide, each cut from
// its own place in the samples and feathered into its neighbours
vec3 ebPieces(vec2 p, vec2 dx, vec2 dy, float face) {
  const float SIZE = 0.052;               // radians per piece
  const float TEXELS = 112.0;             // source pixels across it
  vec2 g = p / SIZE;
  g.x += ebHash(vec3(floor(g.y), face, 3.1));
  // only the hand-over between pieces wanders; the leaf itself is never bent
  vec2 wander = (vec2(ebNoise(vec3(p * 70.0, face)), ebNoise(vec3(p * 70.0, face + 9.0))) - 0.5) * 0.16;
  vec2 cell = floor(g);
  vec2 f = g - cell;
  vec3 sum = vec3(0.0);
  float weight = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 q = f - o;
      vec2 e = q + wander;
      vec2 w2 = smoothstep(vec2(-0.17), vec2(0.17), e) * (1.0 - smoothstep(vec2(0.83), vec2(1.17), e));
      float w = w2.x * w2.y;
      if (w <= 0.0) continue;
      vec3 id = vec3(cell + o, face);
      vec2 from = vec2(ebHash(id), ebHash(id + 17.3)) * (${ATLAS.toFixed(1)} - TEXELS * 1.4) + TEXELS * 0.2;
      vec2 uv = (from + q * TEXELS) / ${ATLAS.toFixed(1)};
      float k = TEXELS / SIZE / ${ATLAS.toFixed(1)};
      sum += textureGrad(ebLeaf, uv, dx * k, dy * k).rgb * w;
      weight += w;
    }
  }
  return sum / max(weight, 1e-4) * ebSheets(p, face);
}

vec3 ebGold(vec3 d) {
  // turned off the cardinal headings, so no face edge runs square to the screen
  const float C = 0.921, S = 0.389;
  vec3 r = vec3(C * d.x + S * d.z, d.y, -S * d.x + C * d.z);
  vec3 dx = dFdx(r), dy = dFdy(r);
  vec3 a = abs(r);
  float m = max(a.x, max(a.y, a.z));
  // the three faces a direction can lie near, blended over a narrow seam
  vec3 w = smoothstep(vec3(m - 0.035), vec3(m), a);
  vec3 col = vec3(0.0);
  if (w.x > 0.0) col += w.x * ebPieces(atan(r.zy / a.x), dx.zy, dy.zy, r.x > 0.0 ? 1.0 : 2.0);
  if (w.y > 0.0) col += w.y * ebPieces(atan(r.xz / a.y), dx.xz, dy.xz, r.y > 0.0 ? 3.0 : 4.0);
  if (w.z > 0.0) col += w.z * ebPieces(atan(r.xy / a.z), dx.xy, dy.xy, r.z > 0.0 ? 5.0 : 6.0);
  col /= w.x + w.y + w.z;
  // broad drift between warm and cool leaf
  float warm = ebNoise(r * 2.3 + 4.0) * 0.65 + ebNoise(r * 6.1) * 0.35;
  col *= mix(vec3(0.93, 0.95, 0.99), vec3(1.08, 1.02, 0.91), smoothstep(0.28, 0.72, warm));
  col *= 0.95 + 0.1 * ebNoise(r * 3.7 + 11.0);
  return col;
}

// 1 well outside the painter's frame, 0 inside it, where the picture itself stands
float ebOutside(vec3 p) {
  vec4 q = ebView * vec4(p, 1.0);
  if (q.w <= 0.0) return 1.0;
  vec2 n = abs(q.xy / q.w);
  return smoothstep(1.005, 1.09, max(n.x, n.y));
}
`;

/** Lays the leaf over the shared shell of an Eight Bridges world already built into `scene`. */
export async function gildSky(scene: THREE.Object3D): Promise<void> {
  const shells: THREE.ShaderMaterial[] = [];
  scene.getObjectByName('atelier:environment')?.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m instanceof THREE.ShaderMaterial && m.defines && 'ATELIER_ROLE' in m.defines) shells.push(m);
  });
  if (!shells.length) return;

  const image = new Image();
  image.src = new URL(`${import.meta.env.BASE_URL || './'}art/eight-bridges/original.jpg`, document.baseURI).href;
  await image.decode();
  const { canvas } = leafAtlas(image);
  const leaf = new THREE.CanvasTexture(canvas);
  leaf.colorSpace = THREE.SRGBColorSpace;
  leaf.wrapS = leaf.wrapT = THREE.MirroredRepeatWrapping;
  leaf.anisotropy = 4;

  const painter = new THREE.PerspectiveCamera(FOV, ASPECT, 0.1, 1000);
  painter.position.set(0, EYE_Y, 0);
  painter.rotation.x = THREE.MathUtils.degToRad(PITCH);
  painter.updateMatrixWorld(true);
  const view = new THREE.Matrix4().multiplyMatrices(painter.projectionMatrix, painter.matrixWorldInverse);

  for (const m of shells) {
    Object.assign(m.uniforms, { ebLeaf: { value: leaf }, ebView: { value: view }, ebPainter: { value: painter.position.clone() } });
    const out = 'gl_FragColor = vec4(col, 1.0);';
    if (!m.fragmentShader.includes(out)) {
      console.warn('eight-bridges: the shell has changed; its sky stays');
      continue;
    }
    // the dome and far wall are all field; on the ground only the far water is gilt
    const role = m.defines.ATELIER_ROLE === 1;
    m.fragmentShader = m.fragmentShader.replace('void main() {', `${GLSL}\nvoid main() {`).replace(
      out,
      `{
    vec3 ebD = normalize(vW - ebPainter);
    float ebW = ebOutside(vW);
    ${role ? '' : 'ebW *= smoothstep(9.0, 17.0, length(vW.xz)) * (1.0 - smoothstep(0.0, 0.12, vW.y));'}
    if (ebW > 0.0) col = mix(col, ebGold(ebD), ebW);
  }
  ${out}`,
    );
    m.needsUpdate = true;
    m.addEventListener('dispose', () => leaf.dispose());
  }
}

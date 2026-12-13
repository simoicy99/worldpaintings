import * as THREE from 'three';

/*
 * Procedural impasto for the Bedroom materials.
 *
 * makeRelief() paints one 512x512 seamless packed data tile on the CPU:
 *   R = signed pigment around 0.5 (0.5 + 0.5 * p, darker ridge on one edge of each stroke)
 *   G = impasto height around 0.5 (bristle ridges high, grooves between bundles low)
 *   B = fine tint / flecks around 0.5 (warm above, cool indigo below)
 *   A = light flake on the raised lip of each stroke, 0.5 on bare ground
 * Strokes run along the tile V axis, which maps to world Y on walls and world Z on floors.
 * Work is bounded (~0.7M stamped samples), uses a fixed seed and never reads time or Math.random.
 *
 * applyOil() patches a MeshLambertMaterial in place: triplanar sampling in world metres,
 * a coarse and a rotated finer layer, an emboss term from a light-direction offset, and a
 * dark indigo ink line at silhouettes for glaze and linen. Coarse-pointer devices get a
 * two-layer variant (6 taps). Nothing is cloned and the lighting chunks are untouched.
 */

export type OilKind = 'plaster' | 'floor' | 'wood' | 'linen' | 'glaze';

const TILE = 512;
const SEED = 0x2f6b9d;
const CLUSTERS = 10;

const TILE_METRES: Record<OilKind, number> = { glaze: 0.38, linen: 0.76, wood: 0.95, floor: 1.1, plaster: 1.25 };
const AMOUNT: Record<OilKind, number> = { glaze: 0.14, linen: 0.22, wood: 0.12, floor: 0.13, plaster: 0.16 };
// Maximum indigo ink mix at a silhouette. Only glaze and linen take the ink.
const INK: Record<OilKind, number> = { glaze: 0.6, linen: 0.38, wood: 0, floor: 0, plaster: 0 };

interface Canvas {
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  a: Float32Array;
}

interface Stroke {
  cx: number;
  cy: number;
  angle: number;
  len: number;
  width: number;
  bend: number;
  pig: number;
  dark: number;
  hBase: number;
  bristles: number;
  id: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampPig(v: number): number {
  return v < -1 ? -1 : v > 1 ? 1 : v;
}

function smooth(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function wrapIndex(v: number): number {
  const r = Math.round(v) % TILE;
  return r < 0 ? r + TILE : r;
}

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Integer hash to [0, 1). Deterministic, used for per-bristle and lattice values.
function hash(a: number, b: number, c: number): number {
  let h =
    Math.imul(a | 0, 0x9e3779b1) ^
    Math.imul((b | 0) + 0x7f4a7c15, 0x85ebca77) ^
    Math.imul((c | 0) + 0x165667b1, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

// Wrapped value noise on a 16 px lattice, so it tiles with the 512 px texture.
function latticeNoise(x: number, y: number): number {
  const cell = 16;
  const period = TILE / cell;
  const gx = x / cell;
  const gy = y / cell;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const x0 = ((ix % period) + period) % period;
  const y0 = ((iy % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y1 = (y0 + 1) % period;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(x0, y0, 91);
  const b = hash(x1, y0, 91);
  const c = hash(x0, y1, 91);
  const d = hash(x1, y1, 91);
  const top = a + (b - a) * u;
  const bottom = c + (d - c) * u;
  return top + (bottom - top) * v;
}

// Paints one brush sweep. Each sample is a point across the bristle width at a step along
// a gently bowed centre line. Tapered, rounded ends come from the width envelope.
function paintStroke(c: Canvas, st: Stroke): void {
  const dx = Math.sin(st.angle);
  const dy = Math.cos(st.angle);
  const nx = dy;
  const ny = -dx;
  const steps = Math.max(2, Math.ceil(st.len * 1.4));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const taper = Math.sqrt(clamp01(Math.min(t / 0.12, (1 - t) / 0.18)));
    const hw = st.width * 0.5 * taper;
    if (hw < 0.35) continue;

    const along = (t - 0.5) * st.len;
    const bow = st.bend * (4 * (t - 0.5) * (t - 0.5) - 1);
    const ccx = st.cx + dx * along + nx * bow;
    const ccy = st.cy + dy * along + ny * bow;
    const across = Math.ceil(hw * 2.6) + 1;

    for (let j = 0; j <= across; j++) {
      const s = -1 + (2 * j) / across;
      const px = wrapIndex(ccx + nx * hw * s);
      const py = wrapIndex(ccy + ny * hw * s);

      // Bristle bundles: ridges are raised, the boundaries between bundles are grooves.
      const pos = ((s + 1) * 0.5) * st.bristles;
      const bundle = Math.min(st.bristles - 1, Math.floor(pos));
      const f = pos - bundle;
      const ridge = Math.pow(Math.sin(Math.PI * f), 0.7);
      const groove = smooth(0.22, 0.05, ridge);
      const bristleId = Math.floor(pos * 6);
      const bh = hash(st.id, bristleId, 11) - 0.5;
      const tone = hash(st.id, bristleId, 23) - 0.5;
      const bundleTone = hash(st.id, bundle, 5) - 0.5;

      // Darker ridge on one side, flake of light on the raised lit lip.
      const side = s * st.dark;
      const edge = smooth(0.35, 1.0, side);
      const lip = smooth(0.5, 1.0, ridge) * smooth(0.05, 0.85, -side);

      const h = st.hBase + 0.2 * ridge * (1 - 0.35 * edge) + 0.09 * bh - 0.1 * groove + 0.05 * lip;
      const p = clampPig(
        st.pig * (0.75 + 0.5 * tone) + 0.15 * bundleTone - 0.32 * edge * ridge - 0.12 * groove,
      );

      const idx = py * TILE + px;
      c.r[idx] = 0.5 + 0.5 * p;
      c.g[idx] = clamp01(h);
      c.b[idx] = 0.5 + 0.3 * tone;
      c.a[idx] = 0.5 + 0.45 * lip;
    }
  }
}

function layStrokes(
  c: Canvas,
  rng: () => number,
  clusterAngle: number[],
  clusterPig: number[],
  count: number,
  lenMin: number,
  lenMax: number,
  wMin: number,
  wMax: number,
  nextId: () => number,
): void {
  for (let i = 0; i < count; i++) {
    const k = Math.floor(rng() * CLUSTERS);
    const len = lenMin + (lenMax - lenMin) * rng();
    const st: Stroke = {
      cx: rng() * TILE,
      cy: rng() * TILE,
      angle: clusterAngle[k] + (rng() - 0.5) * 0.08,
      len,
      width: wMin + (wMax - wMin) * rng(),
      bend: (rng() - 0.5) * len * 0.1,
      pig: clampPig(clusterPig[k] + (rng() - 0.5) * 0.5),
      dark: rng() < 0.5 ? -1 : 1,
      hBase: 0.42 + rng() * 0.2,
      bristles: 5 + Math.floor(rng() * 4),
      id: nextId(),
    };
    paintStroke(c, st);

    // Occasional short contrasting counterstroke laid over the sweep.
    if (rng() < 0.15) {
      const dx = Math.sin(st.angle);
      const dy = Math.cos(st.angle);
      const off = (rng() - 0.5) * len * 0.5;
      const opposite = st.pig >= 0 ? -1 : 1;
      paintStroke(c, {
        ...st,
        cx: st.cx + dx * off,
        cy: st.cy + dy * off,
        len: 14 + rng() * 16,
        width: 4 + rng() * 3,
        bend: 0,
        pig: clampPig(opposite * (0.6 + rng() * 0.3)),
        hBase: st.hBase + 0.08,
        id: nextId(),
      });
    }
  }
}

function centre(arr: Float32Array, target: number): void {
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  const shift = target - sum / arr.length;
  for (let i = 0; i < arr.length; i++) arr[i] += shift;
}

function toByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v * 255)));
}

export function makeRelief(): THREE.DataTexture {
  const rng = mulberry32(SEED);
  const n = TILE * TILE;
  const c: Canvas = {
    r: new Float32Array(n).fill(0.5),
    g: new Float32Array(n).fill(0.5),
    b: new Float32Array(n).fill(0.5),
    a: new Float32Array(n).fill(0.5),
  };

  // Clustered tilt and pigment: each cluster shares a direction near the V axis and a hue bias.
  const clusterAngle: number[] = [];
  const clusterPig: number[] = [];
  for (let k = 0; k < CLUSTERS; k++) {
    clusterAngle.push((rng() - 0.5) * 0.42);
    clusterPig.push(rng() * 1.6 - 0.8);
  }

  let nextId = 0;
  const nextIdFn = () => nextId++;

  // Broad sweeps first, finer sweeps over them.
  layStrokes(c, rng, clusterAngle, clusterPig, 230, 70, 130, 12, 20, nextIdFn);
  layStrokes(c, rng, clusterAngle, clusterPig, 260, 30, 60, 6, 9, nextIdFn);

  // Fine flecks on the tint channel.
  for (let k = 0; k < 1400; k++) {
    const x = Math.floor(rng() * TILE);
    const y = Math.floor(rng() * TILE);
    const v = (rng() - 0.5) * 0.36;
    const size = rng() < 0.3 ? 2 : 1;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const idx = ((y + dy) % TILE) * TILE + ((x + dx) % TILE);
        c.b[idx] = clamp01(c.b[idx] + v);
      }
    }
  }

  // Low-frequency tint drift on the B channel.
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const idx = y * TILE + x;
      c.b[idx] += (latticeNoise(x, y) - 0.5) * 0.2;
    }
  }

  // Keep the channel means at 0.5 so the lit average is unchanged by the tile.
  centre(c.r, 0.5);
  centre(c.g, 0.5);
  centre(c.b, 0.5);
  centre(c.a, 0.5);

  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    data[o] = toByte(c.r[i]);
    data[o + 1] = toByte(c.g[i]);
    data[o + 2] = toByte(c.b[i]);
    data[o + 3] = toByte(c.a[i]);
  }

  const tex = new THREE.DataTexture(data, TILE, TILE, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const VERTEX_DECL = `
varying vec3 vOilPos;
varying vec3 vOilNrm;
varying vec3 vOilView;
`;

const FRAGMENT_DECL = `
uniform sampler2D uOilTile;
varying vec3 vOilPos;
varying vec3 vOilNrm;
varying vec3 vOilView;

// Triplanar sample in world metres. V of the tile runs along world Y on walls and world Z on floors.
vec4 oilTri(vec3 p, vec3 w, float inv, vec2 off, vec2 sh, mat2 rot) {
  vec2 a = rot * p.xy * inv + off + sh;
  vec2 b = rot * vec2(p.z, p.y) * inv + off + sh;
  vec2 c = rot * vec2(p.x, p.z) * inv + off + sh;
  return texture2D(uOilTile, a) * w.z + texture2D(uOilTile, b) * w.x + texture2D(uOilTile, c) * w.y;
}
`;

// Coarse pointers get two relief layers (6 taps). The emboss uses the coarse height instead of
// the offset sample. Fine pointers keep the full three-layer relief (9 taps).
function fragmentBody(tileMetres: number, amount: number, ink: number, coarse: boolean): string {
  const layers = coarse
    ? `
    vec4 cA = oilTri(vOilPos, oilW, oilInv, vec2(0.0), vec2(0.0), mat2(1.0));
    vec4 fA = oilTri(vOilPos, oilW, oilInv * 2.326, vec2(0.37, 0.61), vec2(0.0), oilRot);
    float emb = (cA.g - 0.5) * 1.2;`
    : `
    vec4 cA = oilTri(vOilPos, oilW, oilInv, vec2(0.0), vec2(0.0), mat2(1.0));
    vec4 cB = oilTri(vOilPos, oilW, oilInv, vec2(0.0), vec2(-0.012, -0.016), mat2(1.0));
    vec4 fA = oilTri(vOilPos, oilW, oilInv * 2.326, vec2(0.37, 0.61), vec2(0.0), oilRot);
    float emb = (cA.g - cB.g) * 2.4;`;
  return `
  {
    vec3 oilW = pow(abs(normalize(vOilNrm)), vec3(4.0));
    oilW /= max(oilW.x + oilW.y + oilW.z, 1e-4);
    float oilInv = 1.0 / ${tileMetres.toFixed(3)};
    mat2 oilRot = mat2(0.8776, 0.4794, -0.4794, 0.8776);${layers}
    float pig = (cA.r - 0.5) * 1.2 + (fA.r - 0.5) * 0.8;
    float flake = (cA.a - 0.5) * 2.0;
    float fleck = (cA.b + fA.b) * 0.5 - 0.5;
    float warm = smoothstep(0.02, 0.2, fleck);
    float cool = smoothstep(0.0, 0.12, 0.5 - cA.g);
    vec3 tint = mix(vec3(1.0), vec3(1.07, 0.98, 0.86), warm * 0.5) * mix(vec3(1.0), vec3(0.86, 0.9, 1.06), cool * 0.6);
    float lum = 1.0 + ${amount.toFixed(3)} * (emb + pig * 0.45 + flake * 0.5 + (fA.g - 0.5) * 0.6);
    diffuseColor.rgb *= clamp(lum, 0.7, 1.3) * tint;
    float oilNdv = clamp(abs(dot(normal, normalize(vOilView))), 0.0, 1.0);
    // Indigo ink line at the silhouette. Its reach (0.3 at nominal pigment) is nudged per stroke by pigment.
    float oilReach = 0.3 * (1.0 + 0.15 * clamp(pig, -1.0, 1.0));
    float oilLine = 1.0 - smoothstep(0.0, oilReach, oilNdv);
    // Broader, gentle dark tone on the east-facing side of the rim (view-space +X).
    float oilBroad = (1.0 - smoothstep(0.0, 0.6, oilNdv)) * 0.35 * smoothstep(-0.2, 0.8, normal.x);
    float oilInk = clamp(oilLine + oilBroad, 0.0, 1.0) * ${ink.toFixed(3)};
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.035, 0.055, 0.12), oilInk);
  }
`;
}

// True only on coarse-pointer devices. Guarded so Node (no window or matchMedia) gets the fine path.
function usesCoarseLayers(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(pointer: coarse)').matches;
}

export function applyOil(material: THREE.MeshLambertMaterial, relief: THREE.DataTexture, kind: OilKind): void {
  const tileMetres = TILE_METRES[kind];
  const amount = AMOUNT[kind];
  const ink = INK[kind];
  const coarse = usesCoarseLayers();
  const variant = coarse ? 'coarse' : 'fine';

  material.customProgramCacheKey = () => `oil-${kind}-${variant}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uOilTile = { value: relief };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_DECL}`)
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvOilPos = position;\nvOilNrm = normal;\nvOilView = -mvPosition.xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_DECL}`)
      .replace(
        '#include <lights_lambert_fragment>',
        `${fragmentBody(tileMetres, amount, ink, coarse)}\n#include <lights_lambert_fragment>`,
      );
  };
  material.needsUpdate = true;
}

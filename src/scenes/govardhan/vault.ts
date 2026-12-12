import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { rand } from './rock';

/**
 * The underside of the lifted mountain as ONE continuous painted surface: concentric
 * courses of scalloped rock lobes, overlapping like the strata of a Mughal rock, each
 * course a run of lobes in mauve, rose, ochre, slate-blue and sage. Every lobe hangs
 * lowest just inside its scalloped lip, curls back up at the lip into the root of the
 * next course, and dips into a crease where it meets its neighbour, so the sheet has no
 * seams or gaps. The paint is computed per pixel from the same course/lobe layout the
 * geometry uses: dark root under the previous lip, pale crest, a fine highlight line,
 * a dark contour along every scallop edge and lobe seam, fine strata lines echoing the
 * lip and hair strokes running down the lobe, in opaque pigment that the storm light
 * barely needs to reveal (the painting has no cast shadows).
 */

/** the roof's plan ellipse (same as mountain.ts) */
const R = { cx: 0, cz: 0.7, ax: 9.6, az: 6.5 };
/** courses from the crown of the vault to the rim */
const N = 7;
/** lobe width along a course, metres */
const LOBE = 1.55;
/** scallop depth, in courses */
const AMP = 0.55;
/** largest K (lobes per course) the lobe table holds */
const KMAX = 64;

const TAU = Math.PI * 2;

/** lobe colours: the mountain's own pigments, brightened as body colour */
const PIG = {
  mauve: '#b48ea6',
  rose: '#d9a497',
  ochre: '#d6b07a',
  slate: '#8fa3c0',
  sage: '#a8bf8e',
  lilac: '#c4a9c6',
  pink: '#e2b4aa',
  green: '#93ae86',
  cream: '#e4d3b4',
};
/** the order courses cycle through, so neighbouring courses contrast */
const BANDS = [PIG.mauve, PIG.sage, PIG.rose, PIG.slate, PIG.ochre, PIG.lilac, PIG.green, PIG.pink, PIG.cream];

interface Layout {
  K: number[];
  phi: number[];
  /** colour (linear) and depth factor per [course][lobe] */
  color: THREE.Color[][];
  depth: number[][];
}

function layout(): Layout {
  const r = rand(4242);
  const K: number[] = [];
  const phi: number[] = [];
  const color: THREE.Color[][] = [];
  const depth: number[][] = [];
  const hsl = { h: 0, s: 0, l: 0 };
  for (let n = 0; n < N; n++) {
    const em = (n + 0.5) / N;
    const circ = TAU * em * Math.sqrt((R.ax * R.ax + R.az * R.az) / 2);
    K.push(Math.min(KMAX, Math.max(5, Math.round(circ / LOBE))));
    phi.push(r());
    const row: THREE.Color[] = [];
    const dep: number[] = [];
    // runs of 1–4 lobes in one pigment, then the next pigment in the band order
    let band = (n * 3) % BANDS.length;
    let left = 1 + Math.floor(r() * 4);
    for (let j = 0; j < K[n]; j++) {
      if (left-- <= 0) {
        band = (band + 1 + Math.floor(r() * 2)) % BANDS.length;
        left = Math.floor(r() * 4);
      }
      const c = new THREE.Color(BANDS[band]);
      c.getHSL(hsl);
      c.setHSL(hsl.h + (r() - 0.5) * 0.025, Math.min(1, hsl.s * (0.9 + r() * 0.25)), Math.min(0.9, hsl.l * (0.94 + r() * 0.1)));
      row.push(c);
      dep.push(r());
    }
    color.push(row);
    depth.push(dep);
  }
  return { K, phi, color, depth };
}

const L = layout();

/** the warp that keeps the courses from being a target of perfect rings */
const warp = (x: number, z: number) => 0.45 * (Math.sin(x * 0.53 + 1.7) * Math.sin(z * 0.61 - 0.4) + 0.5 * Math.sin(x * 0.23 - z * 0.37 + 2.1));

const arc = (s: number) => Math.sqrt(Math.max(0, 1 - (2 * s - 1) * (2 * s - 1)));

interface Here {
  n: number;
  j: number;
  s: number;
  f: number;
}

function lobeOf(n: number, t: number): { j: number; s: number } {
  const u = (t + 0.035 * Math.sin(TAU * t * 3 + n * 1.7) + 0.02 * Math.sin(TAU * t * 7 + n * 0.9)) * L.K[n] + L.phi[n];
  const j = ((Math.floor(u) % L.K[n]) + L.K[n]) % L.K[n];
  return { j, s: u - Math.floor(u) };
}
const amp = (n: number, j: number) => AMP * (0.75 + 0.5 * L.depth[n][j]);

/** course, lobe, across-lobe s (0..1) and root-to-lip f (0..1) at world x, z */
export function vaultAt(x: number, z: number): Here {
  const qx = (x - R.cx) / R.ax;
  const qz = (z - R.cz) / R.az;
  const e = Math.hypot(qx, qz);
  const t = Math.atan2(qz, qx) / TAU;
  const b = Math.max(0, e * N + warp(x, z));
  let n = Math.min(N - 1, Math.floor(b));
  if (n > 0) {
    const p = lobeOf(n - 1, t);
    if (b < n + amp(n - 1, p.j) * arc(p.s)) n--;
  }
  const me = lobeOf(n, t);
  let start = 0;
  if (n > 0) {
    const p = lobeOf(n - 1, t);
    start = n + amp(n - 1, p.j) * arc(p.s);
  }
  const end = n + 1 + amp(n, me.j) * arc(me.s);
  const f = n === N - 1 && b > end ? 1 : Math.max(0, Math.min(1, (b - start) / (end - start)));
  return { n, j: me.j, s: me.s, f };
}

/** the lobe's pigment at world x, z (sRGB hex), for the rim stones to continue the courses */
export function vaultColor(x: number, z: number): string {
  const h = vaultAt(x, z);
  return '#' + L.color[h.n][h.j].getHexString();
}

/**
 * Pigment of the rock strata at a point of the mountain's flanks and arms: horizontal,
 * gently warped bands in the same order as the vault's courses, so the arms' undersides
 * continue the vault's colour rather than a random mosaic.
 */
export function strataColor(x: number, y: number, z: number): string {
  const b = Math.floor((y + 0.35 * Math.sin(x * 0.41 + 0.6) + 0.3 * Math.sin(z * 0.53 - 1.1)) / 0.65);
  return BANDS[(((b * 2) % BANDS.length) + BANDS.length) % BANDS.length];
}

/** how far (m) the lobe hangs below the vault's base surface */
function hang(h: Here): number {
  const d = 0.26 + 0.22 * L.depth[h.n][h.j] + 0.04 * h.n;
  // root (0) .. fullest just inside the lip (~0.84) .. curling back up at the lip (1)
  const prof = Math.sin(Math.PI * Math.pow(h.f, 2.7));
  // a crease between neighbouring lobes
  const crease = 0.3 + 0.7 * Math.sqrt(arc(h.s));
  return d * prof * crease;
}

const VERT_HEAD = /* glsl */ `
varying vec3 vGvW;
`;
const FRAG_HEAD = /* glsl */ `
varying vec3 vGvW;
uniform sampler2D uLobes;
uniform float uK[${N}];
uniform float uPhi[${N}];
uniform float uSelf;
const float TAU_ = 6.2831853;
float gvWarp(vec2 p) { return 0.45 * (sin(p.x * 0.53 + 1.7) * sin(p.y * 0.61 - 0.4) + 0.5 * sin(p.x * 0.23 - p.y * 0.37 + 2.1)); }
float gvArc(float s) { float k = 2.0 * s - 1.0; return sqrt(max(0.0, 1.0 - k * k)); }
vec4 gvLobe(int n, float t, out float s) {
  float u = (t + 0.035 * sin(TAU_ * t * 3.0 + float(n) * 1.7) + 0.02 * sin(TAU_ * t * 7.0 + float(n) * 0.9)) * uK[n] + uPhi[n];
  float j = mod(floor(u), uK[n]);
  s = fract(u);
  return texelFetch(uLobes, ivec2(int(j), n), 0);
}
float gvHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gvLine(float x, float w) {
  // a thin line where x is near an integer, antialiased
  float d = abs(fract(x + 0.5) - 0.5);
  float aa = fwidth(x) * 0.9 + 1e-4;
  return 1.0 - smoothstep(w, w + aa, d);
}
vec3 gvPaint(vec3 W) {
  vec2 q = vec2((W.x - ${R.cx.toFixed(3)}) / ${R.ax.toFixed(3)}, (W.z - ${R.cz.toFixed(3)}) / ${R.az.toFixed(3)});
  float e = length(q);
  float t = atan(q.y, q.x) / TAU_;
  float b = max(0.0, e * ${N}.0 + gvWarp(W.xz));
  int n = int(min(${N - 1}.0, floor(b)));
  float sp = 0.0;
  if (n > 0) {
    vec4 p = gvLobe(n - 1, t, sp);
    if (b < float(n) + ${AMP.toFixed(3)} * (0.75 + 0.5 * p.a) * gvArc(sp)) n--;
  }
  float s;
  vec4 me = gvLobe(n, t, s);
  float start = 0.0;
  if (n > 0) {
    vec4 p = gvLobe(n - 1, t, sp);
    start = float(n) + ${AMP.toFixed(3)} * (0.75 + 0.5 * p.a) * gvArc(sp);
  }
  float aEnd = gvArc(s);
  float end = float(n + 1) + ${AMP.toFixed(3)} * (0.75 + 0.5 * me.a) * aEnd;
  float f = clamp((b - start) / (end - start), 0.0, 1.0);
  vec3 c = me.rgb;
  {
    // pigment pooling: patches of the next lobe's colour wash into this one, as in the folio
    float sx;
    vec3 c2 = gvLobe(n, t + 0.5 / uK[n], sx).rgb;
    float mn = sin(W.x * 2.3 + W.z * 1.1 + float(n)) * sin(W.z * 2.9 - W.x * 0.7 + me.a * 6.0);
    c = mix(c, c2, smoothstep(0.1, 0.9, mn) * 0.38);
  }
  vec3 pale = mix(c, vec3(0.96, 0.9, 0.84), 0.42);
  vec3 deep = c * vec3(0.5, 0.46, 0.5);
  // body tone: deep where it roots under the previous lip, full in the belly, pale toward the crest
  vec3 col = mix(deep, c, smoothstep(0.0, 0.42, f));
  col = mix(col, pale, smoothstep(0.5, 0.86, f) * (1.0 - smoothstep(0.9, 0.97, f)) * (0.55 + 0.45 * aEnd));
  // rounded across the lobe: darker toward the creases
  col *= 0.8 + 0.2 * sqrt(aEnd);
  // stippled pigment grain
  float g = gvHash(floor(W.xz * 260.0));
  col *= 0.95 + 0.08 * g;
  // strata lines echoing the scalloped lip (finer, fainter toward the crest)
  float wob = 0.07 * sin(s * 18.0 + float(n) * 2.3) + 0.04 * sin(W.x * 3.1 + W.z * 2.3);
  float sf = f * 9.0 + wob;
  float strata = gvLine(sf, 0.03) * (0.26 - 0.16 * f) * (0.45 + 0.55 * gvHash(vec2(floor(sf), float(n) * 3.0 + me.a * 17.0)));
  col *= 1.0 - strata;
  // hair strokes running from root toward the lip, broken
  float hs = s * (28.0 + 6.0 * me.a) + 0.25 * sin(f * 7.0 + float(n));
  float hair = gvLine(hs, 0.06) * step(0.45, gvHash(vec2(floor(hs), float(n) * 7.0 + floor(f * 5.0)))) * 0.1 * (1.0 - smoothstep(0.75, 0.9, f));
  col *= 1.0 - hair;
  // the pale highlight line just inside the lip
  float fw = fwidth(f) + 1e-4;
  float hl = 1.0 - smoothstep(0.008, 0.008 + fw, abs(f - 0.925));
  col = mix(col, vec3(0.98, 0.95, 0.9), hl * 0.55 * aEnd);
  // dark contour along the scalloped lip and down the seams between lobes
  float lip = smoothstep(0.972 - fw, 0.972, f);
  float sw = fwidth(s) + 1e-4;
  float seamD = min(s, 1.0 - s);
  float seam = (1.0 - smoothstep(0.012, 0.012 + sw * 1.2, seamD)) * smoothstep(0.35, 0.7, f);
  float ink = max(lip, seam);
  col = mix(col, vec3(0.13, 0.08, 0.08), ink * 0.85);
  return col;
}
`;

export function buildVault(a: AtelierContext, parent: THREE.Object3D, base: (x: number, z: number) => number, floorY: (x: number, z: number) => number): THREE.Mesh {
  /* ----- lobe table: course × lobe → colour (linear rgb) and depth factor ----- */
  const data = new Uint8Array(KMAX * N * 4);
  for (let n = 0; n < N; n++) {
    for (let j = 0; j < L.K[n]; j++) {
      const c = L.color[n][j];
      const i = (n * KMAX + j) * 4;
      data[i] = Math.round(Math.min(1, c.r) * 255);
      data[i + 1] = Math.round(Math.min(1, c.g) * 255);
      data[i + 2] = Math.round(Math.min(1, c.b) * 255);
      data[i + 3] = Math.round(L.depth[n][j] * 255);
    }
  }
  const lobes = new THREE.DataTexture(data, KMAX, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  lobes.magFilter = lobes.minFilter = THREE.NearestFilter;
  lobes.generateMipmaps = false;
  lobes.needsUpdate = true;

  /* ----- the sheet: a polar grid over the plan ellipse, hanging lobes displaced down ----- */
  const RINGS = 150;
  const SEG = 600;
  const pos: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  let lifted = 0;
  const at = (e: number, th: number) => {
    const x = R.cx + Math.cos(th) * R.ax * e;
    const z = R.cz + Math.sin(th) * R.az * e;
    const h = vaultAt(x, z);
    let y = Math.max(base(x, z) - hang(h), floorY(x, z));
    // never inside the painter's frame (the roof stays above its top ray)
    for (let k = 0; k < 80; k++) {
      p.set(x, y, z);
      const uv = a.project(p);
      if (!uv || uv.u < -0.01 || uv.u > 1.01 || uv.v < -0.01 || uv.v > 1.01) break;
      y += 0.05;
      lifted++;
    }
    pos.push(x, y, z);
  };
  at(0, 0);
  for (let i = 1; i <= RINGS; i++) {
    // (rings a touch denser toward the rim, where the courses are seen closest)
    const e = Math.pow(i / RINGS, 0.92) * 1.0;
    for (let k = 0; k < SEG; k++) at(e, (k / SEG) * TAU);
  }
  const v = (i: number, k: number) => (i === 0 ? 0 : 1 + (i - 1) * SEG + (k % SEG));
  // faces wound to look down (the sheet is seen from below)
  for (let k = 0; k < SEG; k++) idx.push(v(0, 0), v(1, k), v(1, k + 1));
  for (let i = 1; i < RINGS; i++) {
    for (let k = 0; k < SEG; k++) {
      idx.push(v(i, k), v(i + 1, k), v(i + 1, k + 1));
      idx.push(v(i, k), v(i + 1, k + 1), v(i, k + 1));
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // make sure the winding faces down
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  if (nrm.getY(1 + 20 * SEG) > 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  geo.computeBoundingSphere();

  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  const uniforms = {
    uLobes: { value: lobes },
    uK: { value: L.K.map(Number) },
    uPhi: { value: L.phi },
    uSelf: { value: 0.24 },
  };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_HEAD)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = gvPaint(vGvW);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uSelf;');
  };
  m.customProgramCacheKey = () => 'govardhan-vault';
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'roof:painted-underside';
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  parent.add(mesh);
  if (import.meta.env.DEV && lifted) console.info(`[govardhan] vault: ${lifted} lift steps to clear the frame`);
  return mesh;
}

/**
 * Painted people for the NGA studies. Each traced figure stands on the ground
 * under its picture position as a clothed 3D body, sized to its measured
 * projection. The source photograph is projected onto front-facing surfaces
 * only, and only near the opening. Everywhere else the garments are lit
 * colours with world-space pigment. Geometry is baked to world space, so the
 * cast is two static meshes: solid bodies and transparent contact shadows.
 */
import * as THREE from 'three';
import { rayOf, type Analysis } from './analyse';
import type { Occupy } from './build';
import type { StudyPerson } from './study-cast';

type V3 = [number, number, number];
type Paint = (local: V3, world: V3) => V3;
type Pose = (p: V3) => V3;
type Style = StudyPerson['style'];

const EYE = 1.6;
const TAU = Math.PI * 2;
const SKIN = hex('#c99b7c');
const WOOD = hex('#6b4a2e');
const BENCH = hex('#7a5b3c');
const BENCH_PLANK = hex('#b8905c');
/** Boat floor and gunwale height in metres above the water. Boaters stand on the floor. */
const BOAT_FLOOR = 0.1;
const BOAT_BASE = BOAT_FLOOR - 0.02;
const BOAT_TOP = 0.52;

/** Model height of each pose, metres, used to scale the body to its measured height. */
const HEIGHT: Record<Style, number> = { skirt: 1.7, trousers: 1.7, stoop: 1.6, sit: 1.34, row: 1.34 };

/** Torso profile: [height, half width, half depth], feet at zero. */
const TORSO: [number, number, number][] = [
  [0.8, 0.17, 0.11],
  [0.92, 0.18, 0.12],
  [1.02, 0.155, 0.105],
  [1.12, 0.16, 0.105],
  [1.24, 0.175, 0.115],
  [1.33, 0.19, 0.11],
  [1.37, 0.178, 0.1],
  [1.41, 0.13, 0.085],
  [1.43, 0.075, 0.065],
];

/** Trouser profile: a narrow crotch that widens into shaped hips, then meets the same waist as TORSO. */
const HIPS: [number, number, number][] = [
  [0.74, 0.085, 0.07],
  [0.82, 0.15, 0.1],
  [0.92, 0.18, 0.118],
  ...TORSO.slice(2),
];

/** Half width and half depth of a torso profile at a height, held at its ends. */
function torsoAt(profile: [number, number, number][], y: number): [number, number] {
  let i = 0;
  while (i < profile.length - 2 && (profile[i + 1] as [number, number, number])[0] < y) i += 1;
  const a = profile[i] as [number, number, number];
  const b = profile[i + 1] as [number, number, number];
  const t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const VERT = `
attribute vec3 aColor;
attribute float aSrc;
attribute float aAlpha;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vPos;
varying float vSrc;
varying float vAlpha;
void main() {
  vColor = aColor;
  vNormal = normal;
  vPos = position;
  vSrc = aSrc;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

// The picture's pixel under each surface is found from the opening camera basis,
// so the source only lands where the figure's front actually faces that camera.
const FRAG = `
uniform sampler2D uPlate;
uniform vec3 uEye;
uniform vec3 uFwd;
uniform vec3 uUp;
uniform vec3 uRight;
uniform float uTan;
uniform float uTanAspect;
uniform vec3 uLight;
uniform float uAmbient;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vPos;
varying float vSrc;
varying float vAlpha;

vec3 srgbToLinear(vec3 c) {
  return c * c * (c * (c * 0.305306 + 0.682171) + 0.012523);
}

float hash3(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

// Value noise over eight hashed corners. Each call is one cheap tap.
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash3(i), hash3(i + vec3(1.0, 0.0, 0.0)), f.x),
                mix(hash3(i + vec3(0.0, 1.0, 0.0)), hash3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
  float b = mix(mix(hash3(i + vec3(0.0, 0.0, 1.0)), hash3(i + vec3(1.0, 0.0, 1.0)), f.x),
                mix(hash3(i + vec3(0.0, 1.0, 1.0)), hash3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
  return mix(a, b, f.z);
}

void main() {
  vec3 n = normalize(vNormal);
  if (!gl_FrontFacing) n = -n;
  vec3 view = normalize(cameraPosition - vPos);

  // Projection from the opening camera. Picture rows run down, so v is flipped.
  vec3 d = vPos - uEye;
  float depth = dot(d, uFwd);
  float k = max(depth, 1e-3);
  vec2 img = vec2(dot(d, uRight) / k / uTanAspect, dot(d, uUp) / k / uTan);
  vec2 uv = vec2(0.5 + 0.5 * img.x, 0.5 - 0.5 * img.y);
  float inside = step(0.0, depth) * step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0);
  vec3 photo = texture2D(uPlate, clamp(uv, 0.0, 1.0)).rgb;

  // Walker distance from the opening spot, height included. The photo is exact at
  // home and gone by 0.85 m, so a step or jump away never carries it onto the body.
  float dist = distance(cameraPosition, uEye);
  float fade = 1.0 - smoothstep(0.0, 0.85, dist);
  float atHome = 1.0 - smoothstep(0.0, 0.02, dist);
  // Away from home, only surfaces that face the opening camera keep the picture.
  float front = smoothstep(0.15, 0.6, dot(n, normalize(uEye - vPos)));
  float gate = mix(vSrc * front, 1.0, atHome);
  float w = inside * fade * gate;

  // Modelled look. The palette is sRGB, so it is shaded in linear light.
  vec3 base = srgbToLinear(vColor);
  float ndl = max(dot(n, uLight), 0.0);
  float lit = uAmbient + (1.0 - uAmbient) * ndl;
  float shade = 1.0 - smoothstep(0.0, 0.7, lit);
  vec3 col = base * mix(vec3(1.0), vec3(0.74, 0.83, 1.0), shade) * lit;

  // Irregular noise only, so no periodic stripes or ripples. Hue drift, broad pigment
  // pooling, mottling and paper tooth. The tooth shows only where a pixel can resolve it.
  float hue = noise3(vPos * 1.7 + 11.0);
  float fold = noise3(vec3(vPos.x * 3.1, vPos.y * 2.3, vPos.z * 3.1));
  float pool = noise3(vPos * 3.4 + 7.0);
  float mottle = noise3(vPos * 13.0 + 23.0);
  float tooth = noise3(vPos * 52.0 + 5.0);
  float resolve = 1.0 - smoothstep(0.008, 0.02, length(fwidth(vPos)));
  col *= mix(vec3(1.0, 0.97, 0.93), vec3(0.97, 1.0, 1.04), hue);
  col *= 1.0 + (pool - 0.5) * 0.16;
  col *= 1.0 + (mottle - 0.5) * 0.12;
  col *= 1.0 + (tooth - 0.5) * 0.22 * resolve;
  // Pigment settles a touch darker in the folds.
  col *= mix(1.0, 0.9, smoothstep(0.52, 0.8, fold));

  // Pigment sheen on the lit side, warm rim on the edges, cool shade underneath.
  float spec = pow(max(dot(n, normalize(uLight + view)), 0.0), 24.0);
  col += vec3(1.0, 0.9, 0.74) * spec * 0.07 * (0.6 + 0.8 * fold);
  float rim = pow(1.0 - max(dot(n, view), 0.0), 3.0);
  col += vec3(1.0, 0.56, 0.3) * rim * 0.12;

  vec3 outc = mix(max(col, 0.0), photo, w);
  gl_FragColor = vec4(outc, vAlpha);
  #include <colorspace_fragment>
}`;

function hex(s: string): V3 {
  const n = parseInt(s.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function smooth(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function sub(a: V3, b: V3): V3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function lerp3(a: V3, b: V3, t: number): V3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function shade(c: V3, k: number): V3 {
  return [c[0] * k, c[1] * k, c[2] * k];
}

function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]);
  return l > 1e-12 ? [v[0] / l, v[1] / l, v[2] / l] : [0, 0, 0];
}

/** Garment colour with world-space pigment, and a warmer, darker turn toward the back. */
function finish(c: V3, l: V3, w: V3): V3 {
  const g =
    1 +
    0.06 * Math.sin(3.1 * w[0] + 1.7 * w[1]) * Math.cos(2.3 * w[2] - 0.9 * w[1]) +
    0.03 * Math.sin(7.1 * w[0] - 5.3 * w[2] + 2);
  const back = clamp(-l[2] / 0.1, 0, 1);
  const k = g * (1 - 0.1 * back);
  return [
    (c[0] + (0.62 - c[0]) * 0.16 * back) * k,
    (c[1] + (0.46 - c[1]) * 0.16 * back) * k,
    (c[2] + (0.26 - c[2]) * 0.16 * back) * k,
  ];
}

/** Paint that ignores the world-space finish, for canopies, handles and shadows. */
const flatPaint = (c: V3): Paint => () => c;

/** Paint with the garment finish applied. */
const garment = (c: V3): Paint => (l, w) => finish(c, l, w);

function vAt(arr: number[], i: number): V3 {
  return [arr[3 * i] as number, arr[3 * i + 1] as number, arr[3 * i + 2] as number];
}

/** Points of a horizontal ring around a centre. */
function ring(c: V3, rx: number, rz: number, n: number): V3[] {
  const out: V3[] = [];
  for (let j = 0; j < n; j += 1) {
    const th = (TAU * j) / n;
    out.push([c[0] + rx * Math.cos(th), c[1], c[2] + rz * Math.sin(th)]);
  }
  return out;
}

/** Rows of an ellipsoid from its top pole down; each row is a ring. */
function ellipsoid(c: V3, r: V3, n: number, phiMax = Math.PI, nPhi = 7): V3[][] {
  const rows: V3[][] = [];
  for (let i = 0; i <= nPhi; i += 1) {
    const phi = (phiMax * i) / nPhi;
    const rho = Math.sin(phi);
    rows.push(ring([c[0], c[1] + r[1] * Math.cos(phi), c[2]], r[0] * rho, r[2] * rho, n));
  }
  return rows;
}

/** Rows of a tube swept along a path, with closed ends. Ratio stretches the section sideways. */
function tube(path: V3[], radii: number[], n: number, ratio = 1, steps = 3): V3[][] {
  const P: V3[] = [];
  const R: number[] = [];
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i] as V3;
    const b = path[i + 1] as V3;
    const ra = radii[i] as number;
    const rb = radii[i + 1] as number;
    for (let s = 0; s < steps; s += 1) {
      P.push(lerp3(a, b, s / steps));
      R.push(ra + (rb - ra) * (s / steps));
    }
  }
  const last = path.length - 1;
  P.push(path[last] as V3);
  R.push(radii[last] as number);
  P.unshift(P[0] as V3);
  R.unshift(0);
  P.push(P[P.length - 1] as V3);
  R.push(0);
  const rows: V3[][] = [];
  // Parallel transport: each section turns with the path, so the basis never flips at a bend.
  let e1Prev: V3 | null = null;
  const transport = (t: V3): V3 => {
    if (e1Prev) {
      const d = e1Prev[0] * t[0] + e1Prev[1] * t[1] + e1Prev[2] * t[2];
      const kept = sub(e1Prev, shade(t, d));
      if (Math.hypot(kept[0], kept[1], kept[2]) > 1e-6) return unit(kept);
    }
    const ref: V3 = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    return unit(cross(t, ref));
  };
  for (let m = 0; m < P.length; m += 1) {
    const prev = P[Math.max(0, m - 1)] as V3;
    const next = P[Math.min(P.length - 1, m + 1)] as V3;
    const t = unit(sub(next, prev));
    const e1 = transport(t);
    e1Prev = e1;
    const e2 = cross(t, e1);
    const c = P[m] as V3;
    const r = R[m] as number;
    const row: V3[] = [];
    for (let j = 0; j < n; j += 1) {
      const th = (TAU * j) / n;
      const a = r * Math.cos(th);
      const b = r * ratio * Math.sin(th);
      row.push([c[0] + a * e1[0] + b * e2[0], c[1] + a * e1[1] + b * e2[1], c[2] + a * e1[2] + b * e2[2]]);
    }
    rows.push(row);
  }
  return rows;
}

function posed(rows: V3[][], pose: Pose): V3[][] {
  return rows.map((row) => row.map(pose));
}

/** Pose for a figure: a stoop bends the upper body forward, a seated figure drops onto the seat, a lean shifts the head. */
function makePose(style: Style, leanX: number): Pose {
  const drop = style === 'sit' || style === 'row' ? 0.36 : 0;
  const bend = style === 'stoop' ? 0.45 : 0;
  const cb = Math.cos(bend);
  const sb = Math.sin(bend);
  return ([x0, y0, z0]: V3): V3 => {
    let y = y0;
    let z = z0;
    if (bend) {
      const w = smooth(0.84, 1.0, y0);
      const dy = y0 - 0.9;
      const ry = 0.9 + dy * cb - z0 * sb;
      const rz = z0 * cb + dy * sb;
      y = y0 + (ry - y0) * w;
      z = z0 + (rz - z0) * w;
    }
    const x = x0 + leanX * smooth(0.98, 1.36, y0);
    return [x, y - drop, z];
  };
}

/**
 * Arm joints before the pose: shoulder, elbow, wrist. The holding arm lifts a parasol.
 * Standing figures hang their free arms close to the body, and the two sides differ by a little.
 */
function arm(style: Style, s: number, hold: boolean, vary = 0): V3[] {
  const shoulder: V3 = [s * 0.19, 1.33, 0];
  if (hold) return [shoulder, [s * 0.31, 1.2, 0.06], [s * 0.16, 1.42, 0.14]];
  if (style === 'row') return [shoulder, [s * 0.22, 1.13, 0.2], [s * 0.1, 1.0, 0.36]];
  if (style === 'stoop') return [shoulder, [s * 0.23, 1.1, 0.1], [s * 0.2, 0.8, 0.2]];
  if (style !== 'trousers' && style !== 'skirt') return [shoulder, [s * 0.27, 1.1, 0.07], [s * 0.2, 0.96, 0.08]];
  // One side hangs almost straight, the other bends its forearm a little forward.
  if (s > 0) return [shoulder, [s * (0.23 + 0.012 * vary), 1.1, 0.03], [s * (0.2 + 0.008 * vary), 0.93, 0.1]];
  return [shoulder, [s * (0.21 - 0.012 * vary), 1.09, 0.05], [s * (0.17 - 0.008 * vary), 0.95, 0.16]];
}

/** A relaxed hand hanging from the cuff: a palm, a small thumb on the body side, and fingers that reach just past the cuff. */
function hangingHand(m: Mesh, joints: V3[], s: number, skin: Paint): void {
  const elbow = joints[1] as V3;
  const wrist = joints[2] as V3;
  const axis = unit(sub(wrist, elbow));
  const along = (t: number, dx = 0, dz = 0): V3 => [
    wrist[0] + axis[0] * t + dx,
    wrist[1] + axis[1] * t,
    wrist[2] + axis[2] * t + dz,
  ];
  m.grid(ellipsoid(along(0.04), [0.034, 0.042, 0.022], 10, Math.PI, 5), skin);
  m.grid(ellipsoid(along(0.03, -s * 0.028, 0.02), [0.011, 0.026, 0.011], 8, Math.PI, 4), skin);
  m.grid(tube([along(0.05), along(0.11)], [0.024, 0.018], 8, 0.8, 2), skin);
}

/**
 * A sleeve bent through its joints as a soft quadratic curve, so the elbow rounds
 * over instead of folding in. Radii swell a little at the shoulder and the elbow.
 */
function sleeve(joints: V3[], radii: [number, number, number], steps: number): { path: V3[]; radii: number[] } {
  const a = joints[0] as V3;
  const b = joints[1] as V3;
  const c = joints[2] as V3;
  const [ra, rb, rc] = radii;
  const path: V3[] = [];
  const out: number[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const u = 1 - t;
    const at = (k: 0 | 1 | 2): number => u * u * a[k] + 2 * u * t * b[k] + t * t * c[k];
    path.push([at(0), at(1), at(2)]);
    const base = t < 0.5 ? ra + (rb - ra) * (t / 0.5) : rb + (rc - rb) * ((t - 0.5) / 0.5);
    out.push(base + 0.01 * Math.exp(-(((t - 0.5) / 0.22) ** 2)) + 0.008 * Math.exp(-((t / 0.18) ** 2)));
  }
  return { path, radii: out };
}

/** Accumulates one solid or transparent mesh. Local points go through xf to world space. */
class Mesh {
  xf: (p: V3) => V3 = (p) => p;
  /** 1 where the picture can be projected onto the surface, 0 elsewhere */
  srcWeight = 0;
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly alpha: number[] = [];
  private readonly src: number[] = [];
  private readonly index: number[] = [];

  private vertex(local: V3, paint: Paint, a: number): number {
    const w = this.xf(local);
    const c = paint(local, w);
    this.pos.push(w[0], w[1], w[2]);
    this.col.push(c[0], c[1], c[2]);
    this.alpha.push(a);
    this.src.push(this.srcWeight);
    return this.alpha.length - 1;
  }

  /** A grid of rings, each row with the same count of points that wrap around. */
  grid(rows: V3[][], paint: Paint, alphaOf: (row: number) => number = () => 1): void {
    const n = rows[0]?.length ?? 0;
    if (rows.length < 2 || n < 3) return;
    const base = this.alpha.length;
    rows.forEach((row, i) => {
      for (const p of row) this.vertex(p, paint, alphaOf(i));
    });
    for (let i = 0; i < rows.length - 1; i += 1) {
      for (let j = 0; j < n; j += 1) {
        const j1 = (j + 1) % n;
        const a = base + i * n + j;
        const b = base + (i + 1) * n + j;
        const c = base + (i + 1) * n + j1;
        const d = base + i * n + j1;
        this.index.push(a, b, c, a, c, d);
      }
    }
  }

  /** A flat quad with its own vertices, so its normal stays flat. */
  quad(corners: V3[], paint: Paint, a = 1): void {
    const base = this.alpha.length;
    for (const p of corners) this.vertex(p, paint, a);
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Smooth normals accumulated from the triangles of each vertex. */
  geometry(): THREE.BufferGeometry {
    const P = this.pos;
    const N = new Float32Array(P.length);
    const ix = Uint32Array.from(this.index);
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] as number;
      const b = ix[t + 1] as number;
      const c = ix[t + 2] as number;
      const nn = cross(sub(vAt(P, b), vAt(P, a)), sub(vAt(P, c), vAt(P, a)));
      for (const v of [a, b, c]) {
        for (let q = 0; q < 3; q += 1) N[3 * v + q] = (N[3 * v + q] as number) + (nn[q] as number);
      }
    }
    for (let v = 0; v < N.length / 3; v += 1) {
      const n = unit([N[3 * v] as number, N[3 * v + 1] as number, N[3 * v + 2] as number]);
      const fallback = n[0] === 0 && n[1] === 0 && n[2] === 0;
      N[3 * v] = fallback ? 0 : n[0];
      N[3 * v + 1] = fallback ? 1 : n[1];
      N[3 * v + 2] = fallback ? 0 : n[2];
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSrc', new THREE.Float32BufferAttribute(this.src, 1));
    g.setAttribute('aAlpha', new THREE.Float32BufferAttribute(this.alpha, 1));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    return g;
  }
}

function addBox(m: Mesh, lo: V3, hi: V3, paint: Paint): void {
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  const faces: V3[][] = [
    [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]],
    [[x0, y0, z0], [x0, y0, z1], [x1, y0, z1], [x1, y0, z0]],
    [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
    [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]],
    [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]],
    [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]],
  ];
  for (const f of faces) m.quad(f, paint);
}

/**
 * A grounded, irregular, tapered contact ellipse, built directly in world space.
 * Strength scales its opacity and lift sets its height, so overlapping pools stay apart.
 */
function contactShadow(
  m: Mesh,
  c: [number, number],
  rx: number,
  rz: number,
  seed: number,
  strength = 1,
  lift = 0.004,
): void {
  const n = 18;
  const rows: V3[][] = [];
  for (const k of [0, 0.55, 1]) {
    const row: V3[] = [];
    for (let j = 0; j < n; j += 1) {
      const th = (TAU * j) / n;
      const wob = 1 + 0.08 * Math.sin(2 * th + seed) + 0.05 * Math.cos(3 * th - seed);
      const taper = 1 - 0.18 * Math.max(0, Math.sin(th));
      row.push([c[0] + rx * k * wob * Math.cos(th), lift, c[1] + rz * k * wob * taper * Math.sin(th)]);
    }
    rows.push(row);
  }
  const alphas = [0.42, 0.22, 0];
  m.grid(rows, flatPaint([0.06, 0.05, 0.04]), (i) => (alphas[i] ?? 0) * strength);
}

interface BoatSpec {
  len: number;
  beam: number;
  /** True when the length runs along the figure's x axis, so the boat lies broadside to its front. */
  across: boolean;
  hull: V3;
  stripe: V3 | null;
  rim: V3;
  /** Gunwale height amidships and its rise toward both ends. */
  top: number;
  sheer: number;
  /** Keel height amidships and its lift toward both ends. */
  keel: number;
  lift: number;
  /** Section exponent: below 1 gives a flatter bottom that a seat or feet can rest on. */
  flat: number;
  /** A continuous upper strake under the gunwale, and a boarded transom with a plank seat. */
  strake: boolean;
  /** Opacity of a soft water shadow around the hull. */
  pool: number;
}

/** Skiff for the rower, muted green punt for the standing fisher, amber rowboat for the dark sitter. */
function boatSpec(style: Style): BoatSpec {
  if (style === 'trousers') {
    return {
      len: 0.95, beam: 0.42, across: true, hull: hex('#6d7f62'), stripe: null, rim: hex('#d9822f'),
      top: 0.4, sheer: 0.1, keel: -0.01, lift: 0.14, flat: 0.6, strake: true, pool: 0.2,
    };
  }
  if (style === 'sit') {
    // Turned so the legs lie along the hull. The wider beam and flatter bottom keep the seat and shoes inside.
    return {
      len: 1.1, beam: 0.52, across: false, hull: hex('#b9782f'), stripe: null, rim: hex('#5a3a1e'),
      top: BOAT_TOP, sheer: 0.05, keel: 0, lift: 0.05, flat: 0.5, strake: false, pool: 0.2,
    };
  }
  return {
    len: 1.15, beam: 0.5, across: false, hull: hex('#dcc38c'), stripe: hex('#b08f55'), rim: WOOD,
    top: BOAT_TOP, sheer: 0.05, keel: 0, lift: 0.05, flat: 1, strake: false, pool: 0,
  };
}

/** Half beam at a station along the length. The bow tapers to a point at -len, the stern is a blunt transom. */
function halfBeam(spec: BoatSpec, a: number): number {
  const t = a / spec.len;
  return t < 0 ? spec.beam * Math.sqrt(Math.max(0, 1 - t * t)) : spec.beam * (1 - 0.2 * t * t);
}

/** Gunwale height at a station. The sheer rises gently toward both ends. */
function gunwale(spec: BoatSpec, a: number): number {
  return spec.top + spec.sheer * (a / spec.len) ** 2;
}

/** Boat-local [along, height, across] to world. The figure's facing turns the boat with it. */
function boatXf(spec: BoatSpec, X0: number, Z0: number, rotY: number): (q: V3) => V3 {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return (q) => {
    const x = spec.across ? q[0] : q[2];
    const z = spec.across ? q[2] : q[0];
    return [X0 + c * x + s * z, q[1], Z0 - s * x + c * z];
  };
}

/** One closed half-section loop: the outer skin from keel to gunwale, the inner face down to the floor, and back round. */
function hullSection(w: number, g: number, keel: number, top: number, flat: number): [number, number][] {
  const M = 5;
  const at = (i: number): number => (Math.PI / 2) * (i / M);
  const across = (i: number): number => Math.sin(at(i)) ** flat;
  const outY = (p: number): number => keel + (top - keel) * (1 - Math.cos(p));
  const inY = (p: number): number => BOAT_FLOOR + (top - g - BOAT_FLOOR) * (1 - Math.cos(p));
  const out: [number, number][] = [];
  for (let i = 0; i <= M; i += 1) out.push([-w * across(i), outY(at(i))]);
  for (let i = M; i >= 0; i -= 1) out.push([-(w - g) * across(i), inY(at(i))]);
  for (let i = 1; i <= M; i += 1) out.push([(w - g) * across(i), inY(at(i))]);
  for (let i = M; i >= 1; i -= 1) out.push([w * across(i), outY(at(i))]);
  return out;
}

/** Hull of section rings along its length, a narrow gunwale, two ribs across the floor and a closed transom. */
function addBoat(m: Mesh, spec: BoatSpec): void {
  const L = spec.len;
  const N = 12;
  const rows: V3[][] = [];
  for (let i = 0; i <= N; i += 1) {
    const a = -L + (2 * L * i) / N;
    const w = halfBeam(spec, a);
    const g = Math.min(0.035, w * 0.6);
    const t = a / L;
    rows.push(hullSection(w, g, spec.keel + spec.lift * t * t, gunwale(spec, a), spec.flat).map(([b, y]): V3 => [a, y, b]));
  }
  const n = rows[0]?.length ?? 0;
  rows.push(Array.from({ length: n }, (): V3 => [L, 0.3, 0]));
  const hullPaint: Paint = (l, w) => {
    const top = gunwale(spec, l[0]);
    if (l[1] > top - 0.04) return finish(spec.rim, l, w);
    if (spec.strake && l[1] > top - 0.11) return finish(shade(spec.hull, 0.82), l, w);
    if (spec.stripe && l[1] > 0.16 && l[1] < top - 0.07 && (l[1] * 11) % 1 < 0.16) {
      return finish(spec.stripe, l, w);
    }
    return finish(spec.hull, l, w);
  };
  m.grid(rows, hullPaint);
  for (const a of [-0.62 * L, 0.62 * L]) {
    const wi = halfBeam(spec, a) - 0.04;
    const rib = flatPaint(shade(spec.hull, 0.8));
    addBox(m, [a - 0.02, BOAT_FLOOR - 0.01, -wi], [a + 0.02, BOAT_FLOOR + 0.08, wi], rib);
  }
  if (spec.strake) {
    // A boarded transom closes the blunt stern, and a plank seat sits just forward of it.
    const ws = halfBeam(spec, L) - 0.03;
    addBox(m, [L - 0.03, spec.keel, -ws], [L + 0.01, gunwale(spec, L) - 0.02, ws], flatPaint(shade(spec.hull, 0.9)));
    const seatA = L - 0.32;
    const ss = halfBeam(spec, seatA) - 0.04;
    addBox(m, [seatA - 0.07, BOAT_FLOOR + 0.12, -ss], [seatA + 0.07, BOAT_FLOOR + 0.16, ss], flatPaint(WOOD));
  }
}

/** Contact ripples on the water: a dark rim under the hull, then pale rings that fade outward. */
function addRipples(m: Mesh, spec: BoatSpec, xf: (q: V3) => V3): void {
  const L = spec.len;
  const N = 12;
  const at = (i: number): number => -L + (2 * L * i) / N;
  const loop = (scale: number, pad: number): V3[] => {
    const pts: V3[] = [];
    for (let i = 0; i <= N; i += 1) pts.push(xf([at(i), 0.004, -(halfBeam(spec, at(i)) * scale + pad)]));
    for (let i = N; i >= 0; i -= 1) pts.push(xf([at(i), 0.004, halfBeam(spec, at(i)) * scale + pad]));
    return pts;
  };
  m.grid([loop(0.9, 0), loop(1.04, 0)], flatPaint([0.06, 0.05, 0.04]), (i) => (i === 0 ? 0.36 : 0));
  if (spec.pool > 0) {
    // A soft watery shadow spreads a little wider than the hull.
    m.grid([loop(1, 0), loop(1.25, 0.02)], flatPaint([0.06, 0.05, 0.04]), (i) => (i === 0 ? spec.pool : 0));
  }
  const pale = [0.45, 0.22, 0];
  m.grid([loop(1.12, 0.03), loop(1.3, 0.03), loop(1.55, 0.03)], flatPaint(hex('#efe6cc')), (i) => pale[i] ?? 0);
}

/** Head space: skull centre height and half sizes. Front is +Z. */
const HC = 1.59;
const RX = 0.075;
const RY = 0.122;
const RZ = 0.095;
/** Hat band radii at the brow line, a little wider than the hair. */
const BAND = 0.084;
const BAND_Z = BAND * 1.25;
const BROW = hex('#4a3426');
const LASH = hex('#2e2019');
const BROW_PATH: [number, number][] = [
  [0.046, 0.031],
  [0.031, 0.039],
  [0.014, 0.034],
];
const LID_PATH: [number, number][] = [
  [0.046, 0.006],
  [0.031, 0.016],
  [0.016, 0.008],
];

type HatKind = 'lady' | 'boater' | 'straw';
const HATS: Record<HatKind, { h: number; curl: number; top: number }> = {
  lady: { h: 0.115, curl: 0.014, top: 0.068 },
  boater: { h: 0.11, curl: 0, top: 0.082 },
  straw: { h: 0.115, curl: 0.008, top: 0.064 },
};

function bump(x: number, y: number, cx: number, cy: number, sx: number, sy: number): number {
  const dx = (x - cx) / sx;
  const dy = (y - cy) / sy;
  return Math.exp(-(dx * dx + dy * dy));
}

/** Small face relief: sockets, brow ridge, nose, lips and cheeks. */
function featureZ(x: number, dy: number): number {
  return (
    -0.007 * (bump(x, dy, -0.031, 0.008, 0.02, 0.013) + bump(x, dy, 0.031, 0.008, 0.02, 0.013)) +
    0.004 * (bump(x, dy, -0.032, 0.03, 0.022, 0.007) + bump(x, dy, 0.032, 0.03, 0.022, 0.007)) +
    0.006 * bump(x, dy, 0, -0.005, 0.008, 0.03) +
    0.016 * bump(x, dy, 0, -0.036, 0.011, 0.013) +
    0.003 * (bump(x, dy, 0, -0.062, 0.014, 0.004) + bump(x, dy, 0, -0.075, 0.012, 0.004)) -
    0.003 * bump(x, dy, 0, -0.068, 0.016, 0.0025) +
    0.003 * (bump(x, dy, -0.044, -0.03, 0.03, 0.03) + bump(x, dy, 0.044, -0.03, 0.03, 0.03))
  );
}

/** Skull point. th runs round with the front at PI / 2, phi runs from the crown (0) to the chin (PI). */
function skullAt(th: number, phi: number, feat: boolean): V3 {
  const s = Math.sin(phi);
  const c = Math.cos(phi);
  const b = Math.sin(th);
  const jaw = 1 - 0.3 * smooth(0.05, -0.9, c);
  const x = RX * s * Math.cos(th) * jaw;
  const dy = RY * c;
  let z = RZ * s * b * jaw + 0.014 * Math.sqrt(s) * smooth(-0.55, -1, c) * Math.max(0, b);
  if (feat) z += smooth(0.02, 0.07, z) * featureZ(x, dy);
  return [x, HC + dy, z];
}

function surfaceZ(x: number, dy: number): number {
  const k = 1 - (x / RX) * (x / RX) - (dy / RY) * (dy / RY);
  return RZ * Math.sqrt(Math.max(0, k)) + featureZ(x, dy);
}

/** Hairline phi per column: forehead, temples and nape sit at their own heights, with scallops. */
function hairEdge(th: number): number {
  const b = Math.sin(th);
  return (
    1.12 * Math.max(0, b) + 1.62 * (1 - Math.abs(b)) + 2.35 * Math.max(0, -b) + 0.05 * Math.cos(6 * th) + 0.02 * Math.cos(13 * th)
  );
}

/** Turns a head-space point about the skull centre in the side plane, so the head leans with the body. */
function roll(q: V3, a: number): V3 {
  const dy = q[1] - HC;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [q[0] * c - dy * s, HC + q[0] * s + dy * c, q[2]];
}

/** A 24 point ring in head space, with a height that may vary round it. */
function headRing(rx: number, rz: number, y: (th: number) => number): V3[] {
  const out: V3[] = [];
  for (let j = 0; j < 24; j += 1) {
    const th = (TAU * j) / 24;
    out.push([rx * Math.cos(th), y(th), rz * Math.sin(th)]);
  }
  return out;
}

/** Skin in head space: warm sockets and cheeks, lit bridge and nose tip, shaded nostrils, lips and jaw. */
function faceColour(q: V3): V3 {
  const x = q[0];
  const dy = q[1] - HC;
  const f = clamp(q[2] / 0.07, 0, 1);
  const socket = bump(x, dy, -0.031, 0.008, 0.018, 0.011) + bump(x, dy, 0.031, 0.008, 0.018, 0.011);
  const cheek = bump(x, dy, -0.044, -0.03, 0.03, 0.028) + bump(x, dy, 0.044, -0.03, 0.03, 0.028);
  const lid = bump(x, dy, -0.031, 0.012, 0.02, 0.0025) + bump(x, dy, 0.031, 0.012, 0.02, 0.0025);
  const nostril = bump(x, dy, -0.012, -0.047, 0.006, 0.005) + bump(x, dy, 0.012, -0.047, 0.006, 0.005);
  let c = lerp3(SKIN, [0.9, 0.56, 0.5], 0.3 * f * cheek);
  c = lerp3(c, [0.62, 0.42, 0.32], 0.22 * f * socket);
  c = lerp3(c, [0.93, 0.74, 0.64], 0.22 * f * bump(x, dy, 0, -0.012, 0.007, 0.03));
  c = lerp3(c, [0.93, 0.74, 0.64], 0.2 * f * bump(x, dy, 0, -0.034, 0.011, 0.011));
  c = lerp3(c, [0.55, 0.36, 0.3], 0.35 * f * nostril);
  c = lerp3(c, [0.7, 0.4, 0.36], 0.6 * f * bump(x, dy, 0, -0.066, 0.014, 0.011));
  c = lerp3(c, [0.36, 0.2, 0.18], 0.7 * f * bump(x, dy, 0, -0.068, 0.012, 0.0025));
  c = lerp3(c, [0.3, 0.18, 0.14], 0.5 * f * lid);
  return shade(c, 1 - 0.12 * smooth(-0.3, -0.9, dy / RY));
}

/** Skull, wavy hair shell, optional bun, ears, brows and lashes, all in head space. */
function addHead(m: Mesh, hair: V3, bun: boolean): void {
  const skull: V3[][] = [];
  for (let i = 0; i <= 18; i += 1) {
    const row: V3[] = [];
    for (let j = 0; j < 24; j += 1) row.push(skullAt((TAU * j) / 24, (Math.PI * i) / 18, true));
    skull.push(row);
  }
  m.grid(skull, (l, w) => finish(faceColour(l), l, w));

  // Hair rows run from the crown to each column's own hairline. Strands and curls ripple the shell.
  const hairRows: V3[][] = [];
  for (let i = 0; i <= 7; i += 1) {
    const t = i / 7;
    const row: V3[] = [];
    for (let j = 0; j < 24; j += 1) {
      const th = (TAU * j) / 24;
      const phi = hairEdge(th) * t;
      const q = skullAt(th, phi, false);
      const ripple = 0.5 + 0.5 * Math.cos(9 * th + 3 * phi);
      const curl = (0.5 + 0.5 * Math.cos(14 * th)) * smooth(0.55, 1, t);
      // Uneven lumps break up the smooth shell. They grow from the crown down to the hairline.
      const lumps = (0.012 * Math.sin(5 * th + 2 * phi) + 0.008 * Math.cos(11 * th - 3 * phi)) * t;
      const k = 1.1 + 0.05 * ripple + 0.03 * curl + lumps;
      row.push([q[0] * k, HC + (q[1] - HC) * k, q[2] * k]);
    }
    hairRows.push(row);
  }
  m.grid(hairRows, (l, w) => {
    const strand = 0.5 + 0.5 * Math.sin(9 * Math.atan2(l[2], l[0]) + 30 * l[1]);
    const patch = 0.04 * Math.sin(3 * Math.atan2(l[2], l[0]) + 9 * l[1]);
    return finish(shade(hair, 0.8 + 0.3 * strand + patch), l, w);
  });
  if (bun) m.grid(ellipsoid([0, HC + 0.03, -0.09], [0.04, 0.037, 0.04], 10, Math.PI, 5), garment(hair));

  for (const s of [-1, 1]) {
    m.grid(ellipsoid([s * 0.079, HC - 0.01, -0.004], [0.011, 0.025, 0.017], 8, Math.PI, 4), garment(shade(SKIN, 0.93)));
    const brow: V3[] = BROW_PATH.map(([x, dy]): V3 => [s * x, HC + dy, surfaceZ(s * x, dy) + 0.002]);
    m.grid(tube(brow, [0.0034, 0.0042, 0.003], 5, 0.7, 2), flatPaint(BROW));
    const lid: V3[] = LID_PATH.map(([x, dy]): V3 => [s * x, HC + dy, surfaceZ(s * x, dy) + 0.0015]);
    m.grid(tube(lid, [0.0018, 0.0025, 0.0016], 4, 1, 2), flatPaint(LASH));
  }
}

/** One continuous sheet: brim, band and crown share their edge rings, so the band has no gap. */
function addHat(m: Mesh, kind: HatKind, colour: V3): void {
  const { h, curl, top } = HATS[kind];
  const y0 = HC + 0.045;
  const crownRx = (t: number): number => BAND + (top - BAND) * smooth(0, 0.9, t);
  const brimY = (th: number): number => y0 - curl * Math.sin(th);
  const brim = kind === 'boater' ? 0.22 : kind === 'lady' ? 0.2 : 0.18;
  const mid = (brim + BAND) / 2;
  const midZ = (brim + BAND_Z) / 2;
  const brimRing = (r: number, rz: number, y: (th: number) => number): V3[] =>
    headRing(r, rz, y);
  m.grid(
    [
      brimRing(brim, brim, brimY),
      brimRing(mid, midZ, (th) => y0 + 0.5 * (brimY(th) - y0) + 0.001),
      brimRing(BAND, BAND_Z, () => y0),
    ],
    garment(colour),
  );
  const crown = (t: number): V3[] => headRing(crownRx(t), crownRx(t) * 1.25, () => y0 + h * t);
  m.grid([crown(0), crown(0.2)], garment(shade(colour, 0.55)));
  m.grid([crown(0.2), crown(0.4), crown(0.6), crown(0.8), crown(1), headRing(0, 0, () => y0 + h)], garment(colour));
}

/** Adds one clothed figure, in its own local frame (feet at zero, front toward +Z). Oar tips dip to oarY. */
function addFigure(m: Mesh, p: StudyPerson, pose: Pose, holder: number, oarY = 0.03, vary = 0): void {
  const coat = hex(p.coat);
  const hem = hex(p.hem);
  const hair = hex(p.hair);
  const hatC = p.hat ? hex(p.hat) : null;
  const trim = shade(coat, 0.72);
  const hemTrim = shade(hem, 0.7);
  const skirt = p.style === 'skirt';
  const seated = p.style === 'sit' || p.style === 'row';
  // A gentle value drift across the cloth, so the coat reads as draped fabric rather than one flat colour.
  const coatPaint: Paint = (l, w) => {
    const base = l[2] < 0 && Math.abs(l[0]) < 0.012 ? shade(coat, 0.8) : coat;
    return finish(shade(base, 1 + 0.03 * Math.sin(4.1 * l[0] + 5.3 * l[1] + 3 * vary)), l, w);
  };
  const skin = garment(SKIN);

  // Lower garment: a pleated skirt with gathered back fullness, or two trouser legs.
  if (skirt) {
    // The skirt tucks under the belt and flares from the waist. Pleats are cusped valleys, not sine waves.
    const waist = torsoAt(TORSO, 1.03);
    const skirtTop: [number, number] = [waist[0] + 0.006, waist[1] + 0.006];
    const skirtAt = (u: number): [number, number] => {
      const bell = Math.pow(u, 1.35);
      return [skirtTop[0] + 0.26 * bell, skirtTop[1] + 0.22 * bell];
    };
    const skirtPoint = (u: number, th: number): V3 => {
      const y = 1.03 - 0.94 * u;
      const [rx, rz] = skirtAt(u);
      const pleat = 1 + (0.05 + 0.03 * u) * (Math.abs(Math.sin(4.5 * th + 0.85 * u)) - 0.6);
      const back = Math.max(0, -Math.sin(th));
      const bustle = 1 + 0.08 * Math.exp(-(((y - 0.64) / 0.17) ** 2)) * back * back;
      const k = pleat * bustle;
      return [rx * k * Math.cos(th), y, rz * k * Math.sin(th)];
    };
    const skirtRow = (u: number, scale: number): V3[] =>
      Array.from({ length: 28 }, (_, j): V3 => {
        const q = skirtPoint(u, (TAU * j) / 28);
        return [q[0] * scale, q[1], q[2] * scale];
      });
    const rows: V3[][] = [];
    for (let i = 0; i <= 14; i += 1) rows.push(skirtRow(i / 14, 1));
    m.grid(rows, (l, w) => {
      const u = clamp((1.03 - l[1]) / 0.94, 0, 1);
      const [rx, rz] = skirtAt(u);
      const th = Math.atan2(l[2] / rz, l[0] / rx);
      // Pleat valleys sit a little darker, and the crests catch the light.
      const valley = 0.86 + 0.14 * Math.abs(Math.sin(4.5 * th + 0.85 * u));
      const base = lerp3(hemTrim, hem, smooth(0.1, 0.14, l[1]));
      return finish(shade(base, valley), l, w);
    });
    // Accent piping down the front, the back centre and two back pleats.
    const piping = lerp3(hem, [0.93, 0.86, 0.66], 0.5);
    for (const seam of [Math.PI / 2, -Math.PI / 2, -Math.PI / 2 + 0.55, -Math.PI / 2 - 0.55]) {
      const edge = (u: number, d: number): V3 => {
        const q = skirtPoint(u, seam + d);
        return [q[0] * 1.012, q[1], q[2] * 1.012];
      };
      for (let i = 0; i < 14; i += 1) {
        m.quad([edge(i / 14, -0.022), edge(i / 14, 0.022), edge((i + 1) / 14, 0.022), edge((i + 1) / 14, -0.022)], garment(piping));
      }
    }
    // Edge trim along the hem.
    m.grid([skirtRow(0.95, 1.01), skirtRow(1, 1.014)], garment(hemTrim));
  }

  for (const s of [-1, 1]) {
    if (!skirt) {
      const path: V3[] = seated
        ? [
            [s * 0.1, 0.53, 0],
            [s * 0.1, 0.5, 0.4],
            [s * 0.1, 0.1, 0.44],
          ]
        : [
            [s * 0.1, 0.92, 0],
            [s * 0.11, 0.5, 0.01],
            [s * 0.1, 0.09, 0.02],
          ];
      m.grid(tube(path, seated ? [0.1, 0.085, 0.065] : [0.11, 0.085, 0.062], 10, 0.9), garment(hem));
      if (!seated) {
        m.grid(
          tube(
            [
              [s * 0.1, 0.085, 0.02],
              [s * 0.1, 0.16, 0.02],
            ],
            [0.07, 0.07],
            10,
            0.9,
          ),
          garment(hemTrim),
        );
      }
    }
    // A modest boot that tucks under the cuff, a small heel block and a dark sole that meets y = 0.
    const footZ = seated ? 0.5 : 0.05;
    m.grid(
      ellipsoid([s * 0.1, 0.07, footZ], [0.066, 0.07, 0.12], 10, Math.PI, 5),
      (l, w) => finish(l[1] < 0.03 ? shade(hem, 0.2) : shade(hem, 0.5), l, w),
    );
    addBox(m, [s * 0.1 - 0.042, 0, footZ - 0.1], [s * 0.1 + 0.042, 0.04, footZ - 0.05], flatPaint(shade(hem, 0.2)));
  }

  if (seated) {
    // Boaters sit on a planked thwart. Everyone else keeps the plain bench.
    const seat: Paint = p.boat
      ? (l) => shade(BENCH_PLANK, Math.floor(l[2] * 14) % 2 === 0 ? 1 : 0.84)
      : flatPaint(BENCH);
    addBox(m, [-0.36, 0.36, -0.15], [0.36, 0.4, 0.18], seat);
    addBox(m, [-0.36, 0, -0.15], [-0.31, 0.36, 0.18], seat);
    addBox(m, [0.31, 0, -0.15], [0.36, 0.36, 0.18], seat);
  }

  // Torso: a tailored ring sweep from the crotch to the neck. Trousers use shaped hips in the
  // hem colour, and the rings below the waist get their own grid so no plate photo lands there.
  const trousers = p.style === 'trousers';
  const hipPaint: Paint = (l, w) => finish(lerp3(hem, coat, smooth(0.9, 0.99, l[1])), l, w);
  const profile = trousers ? HIPS : TORSO;
  const torso: V3[][] = [ring([0, (profile[0] as [number, number, number])[0] - 0.02, 0], 0, 0, 14)];
  for (let i = 0; i < profile.length - 1; i += 1) {
    const a = profile[i] as [number, number, number];
    const b = profile[i + 1] as [number, number, number];
    for (let s = 0; s < 4; s += 1) {
      const t = s / 4;
      torso.push(ring([0, a[0] + (b[0] - a[0]) * t, 0], a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, 14));
    }
  }
  const top = profile[profile.length - 1] as [number, number, number];
  torso.push(ring([0, top[0], 0], top[1], top[2], 14));
  const lowCount = torso.filter((row) => (row[0] as V3)[1] < 0.98).length;
  const worn = posed(torso, pose);
  const photo = m.srcWeight;
  m.srcWeight = trousers ? 0 : photo;
  m.grid(worn.slice(0, lowCount + 1), trousers ? hipPaint : coatPaint);
  m.srcWeight = photo;
  m.grid(worn.slice(lowCount), coatPaint);

  // Waist belt: a closed band that hugs the torso at its own width. Its lowest ring sits inside the cloth.
  const belt = [0.985, 0.995, 1.02, 1.045].map((y, i) => {
    const [hw, hd] = torsoAt(profile, y);
    const grow = i === 0 ? -0.004 : 0.008;
    return ring([0, y, 0], hw + grow, hd + grow, 14);
  });
  m.grid(posed(belt, pose), garment(trim));

  // Gathered collar: a soft standing band that puffs out a little at its middle.
  const collar = [
    { y: 1.37, grow: 0.004 },
    { y: 1.41, grow: 0.02 },
    { y: 1.45, grow: 0.01 },
  ].map(({ y, grow }) => {
    const [hw, hd] = torsoAt(profile, y);
    return ring([0, y, 0], hw + grow, hd + grow, 14);
  });
  m.grid(posed(collar, pose), garment(trim));

  // Arms: generous puffed sleeves that bend through a soft elbow, with draped cuffs and a rounded shoulder cap.
  const cuffC = lerp3(coat, trim, 0.55);
  const standing = p.style === 'trousers' || p.style === 'skirt';
  for (const s of [-1, 1]) {
    const joints = arm(p.style, s, s === holder, vary).map(pose);
    // Each sleeve swells a touch differently from its partner, so the two arms do not match.
    const g = 1 + 0.03 * vary * s;
    const sl = sleeve(joints, [0.066 * g, 0.056 * g, 0.052 * g], 10);
    m.grid(tube(sl.path, sl.radii, 10, 1, 1), coatPaint);
    const cuffR = sl.radii.slice(8).map((r, i) => r + 0.006 + 0.003 * i);
    m.grid(tube(sl.path.slice(8), cuffR, 10, 1, 1), garment(cuffC));
    m.grid(ellipsoid(pose([s * 0.178, 1.32, 0]), [0.07, 0.068, 0.07], 10, Math.PI, 6), coatPaint);
    if (standing && s !== holder) hangingHand(m, joints, s, skin);
    else m.grid(ellipsoid(joints[2] as V3, [0.03, 0.05, 0.026], 8, Math.PI, 4), skin);
  }

  // Neck, then the head in its own space, so the face, hair and hat turn rigidly with the skull.
  m.grid(tube([pose([0, 1.36, 0]), pose([0, 1.52, 0])], [0.05, 0.05], 10), skin);
  const tilt = -0.8 * (p.rear ? -1 : 1) * clamp(p.lean ?? 0, -0.4, 0.4);
  const headXf = m.xf;
  m.xf = (q) => headXf(pose(roll(q, tilt)));
  addHead(m, hair, !hatC && skirt);
  if (hatC) addHat(m, skirt ? 'lady' : p.style === 'stoop' || p.style === 'sit' ? 'straw' : 'boater', hatC);
  m.xf = headXf;

  if (p.style === 'row') {
    for (const s of [-1, 1]) {
      const hand = pose(arm('row', s, false)[2] as V3);
      const tip: V3 = [s * 1.0, oarY, 0.2];
      m.grid(tube([hand, [s * 0.55, 0.32, 0.3], tip], [0.013, 0.012, 0.012], 6, 1, 3), flatPaint(WOOD));
      m.grid(ellipsoid([s * 1.04, oarY, 0.2], [0.1, 0.012, 0.04], 8, Math.PI, 4), garment(trim));
    }
  }
}

/**
 * Builds the cast. Each entry stands at the depth of its traced feet, scaled to
 * its measured height and width, and turned to face the camera (or away, for a
 * rear figure). Returns the group, a dispose that releases the materials, and
 * a QA target at roughly two-thirds height for each person.
 */
export function buildStudyPeople(
  an: Analysis,
  cast: readonly StudyPerson[],
  plate: THREE.Texture,
  occupy: Occupy,
): { group: THREE.Group; dispose(): void; targets: [number, number, number][] } {
  const { view } = an;
  const light = an.light.dir;
  const body = new Mesh();
  const shadow = new Mesh();
  const targets: [number, number, number][] = [];

  for (const p of cast) {
    const [l, t, r, b] = p.box;
    const midU = (l + r) / 2;
    const midV = (t + b) / 2;

    // Feet: the ray through the bottom centre meets the ground at this depth. Boaters stand on the boat floor.
    const spec = p.boat ? boatSpec(p.style) : null;
    const base = spec ? BOAT_BASE : 0;
    const foot = rayOf(view, midU, b, [0, 0, 0]);
    const depth = clamp(-(EYE - base) / Math.min(foot[1], -1e-3), 0.5, 40);
    const X0 = depth * foot[0];
    const Z0 = depth * foot[2];
    const dH = Math.hypot(X0, Z0);

    // A pixel's point at the figure's horizontal distance.
    const atFeetDepth = (u: number, v: number): V3 => {
      const ray = rayOf(view, u, v, [0, 0, 0]);
      const s = dH / Math.max(1e-6, Math.hypot(ray[0], ray[2]));
      return [s * ray[0], EYE + s * ray[1], s * ray[2]];
    };
    const H = clamp(atFeetDepth(midU, t)[1] - base, 0.5, 2.6);
    const leftP = atFeetDepth(l, midV);
    const rightP = atFeetDepth(r, midV);
    const W = clamp(Math.hypot(rightP[0] - leftP[0], rightP[2] - leftP[2]), 0.1, 2);

    const k = H / HEIGHT[p.style];
    const sxz = clamp(W / (p.style === 'skirt' ? 0.7 : 0.44), 0.75 * k, 1.3 * k);
    const rotY = p.rear ? Math.PI : 0;
    const cr = Math.cos(rotY);
    const sr = Math.sin(rotY);
    const xf = (q: V3): V3 => {
      const x = q[0] * sxz;
      const z = q[2] * sxz;
      return [X0 + cr * x + sr * z, q[1] * k + base, Z0 - sr * x + cr * z];
    };
    const leanX = (p.rear ? -1 : 1) * clamp(p.lean ?? 0, -0.4, 0.4) * W / sxz;
    const pose = makePose(p.style, leanX);

    // A parasol is measured from its image centre at the figure's own depth.
    let holder = 0;
    let canopy: { centre: V3; radius: number; colour: V3 } | null = null;
    if (p.parasol) {
      const [cu, cv, ru, tone] = p.parasol;
      const ray = rayOf(view, cu, cv, [0, 0, 0]);
      const s = dH / Math.max(1e-6, Math.hypot(ray[0], ray[2]));
      const centre: V3 = [s * ray[0], clamp(EYE + s * ray[1], H, 3), s * ray[2]];
      canopy = { centre, radius: ru * 2 * view.tan * view.aspect * s, colour: hex(tone) };
      holder = (centre[0] - X0 >= 0 ? 1 : -1) * (p.rear ? -1 : 1);
    }

    // Per-figure seed for irregular shadows, and a small fabric variation that keeps figures from matching.
    const seed = X0 * 7.3 + Z0 * 3.1;
    const vary = Math.sin(seed);
    body.srcWeight = p.rear ? 0 : 1;
    if (spec) {
      body.xf = boatXf(spec, X0, Z0, rotY);
      addBoat(body, spec);
    }
    body.xf = xf;
    const hand = canopy ? xf(pose(arm(p.style, holder, true)[2] as V3)) : null;
    // Oar tips rest on the water (world height 0.02), so convert that height into the figure's scaled frame.
    addFigure(body, p, pose, holder, spec ? (0.02 - base) / k : 0.03, vary);

    if (canopy && hand) {
      const { centre: C, radius: R, colour } = canopy;
      const apex: V3 = [C[0], C[1] + 0.34 * R, C[2]];
      body.xf = (q) => q;
      body.srcWeight = 0;
      const rows: V3[][] = [];
      for (let i = 0; i <= 5; i += 1) {
        const phi = (Math.PI / 2) * (i / 5);
        const rho = Math.cos(phi);
        const row: V3[] = [];
        for (let j = 0; j < 16; j += 1) {
          const th = (TAU * j) / 16;
          const rib = 1 + 0.04 * Math.abs(Math.cos(4 * th));
          row.push([C[0] + R * rho * rib * Math.cos(th), C[1] + 0.34 * R * Math.sin(phi), C[2] + R * rho * rib * Math.sin(th)]);
        }
        rows.push(row);
      }
      body.grid(rows, (q) =>
        shade(colour, 0.84 + 0.16 * Math.abs(Math.cos(4 * Math.atan2(q[2] - C[2], q[0] - C[0])))),
      );
      body.grid(tube([hand, apex], [0.014, 0.012], 6, 1, 3), flatPaint(WOOD));
      body.xf = xf;
    }

    shadow.xf = (q) => q;
    if (spec) {
      addRipples(shadow, spec, boatXf(spec, X0, Z0, rotY));
    } else {
      const rx = clamp(W * 0.55, 0.16, 0.55);
      const skirt = p.style === 'skirt';
      const seated = p.style === 'sit' || p.style === 'row';
      // The ambient pool stays close under the body. A skirt keeps it centred under the hem.
      const off = skirt ? 0 : 0.05;
      contactShadow(shadow, [X0 - light[0] * off, Z0 - light[2] * off], rx, rx * 0.8 + 0.04, seed, 0.8, 0.002);
      if (!skirt) {
        // Each shoe gets its own soft shadow on its transformed position, tighter across than along the foot.
        const footZ = seated ? 0.5 : 0.05;
        for (const s of [-1, 1]) {
          const [fx, , fz] = xf([s * 0.1, 0, footZ]);
          contactShadow(shadow, [fx, fz], 0.08 * sxz, 0.14 * sxz, seed + s, 0.55, 0.005);
        }
      }
      if (p.style === 'sit') {
        // A faint pool under the bench.
        const [bx, , bz] = xf([0, 0, 0.02]);
        contactShadow(shadow, [bx, bz], 0.42 * sxz, 0.2 * sxz, seed * 0.5, 0.18, 0.003);
      }
    }

    occupy(X0, Z0, clamp(W * 0.5 + 0.12, 0.25, 0.8));
    if (spec) {
      // Bow and stern spots keep walkers out of the hull ends. They stay within about a metre of the figure,
      // inside the 2 m rear stance, and any spot within 1.5 m of the opening camera is left out.
      const toWorld = boatXf(spec, X0, Z0, rotY);
      for (const a of [-spec.len + 0.15, spec.len - 0.15]) {
        const end = toWorld([a, 0, 0]);
        if (Math.hypot(end[0], end[2]) > 1.5) occupy(end[0], end[2], 0.22);
      }
    }
    targets.push([X0, base + (H * 2) / 3, Z0]);
  }

  const uniforms = {
    uPlate: { value: plate },
    uEye: { value: new THREE.Vector3(0, EYE, 0) },
    uFwd: { value: new THREE.Vector3(0, Math.sin(view.pitch), -Math.cos(view.pitch)) },
    uUp: { value: new THREE.Vector3(0, Math.cos(view.pitch), Math.sin(view.pitch)) },
    uRight: { value: new THREE.Vector3(1, 0, 0) },
    uTan: { value: view.tan },
    uTanAspect: { value: view.tan * view.aspect },
    uLight: { value: new THREE.Vector3(light[0], light[1], light[2]) },
    uAmbient: { value: clamp(an.light.ambient, 0.25, 0.9) },
  };
  const bodyMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });
  const shadowMaterial = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
  });

  const group = new THREE.Group();
  group.add(new THREE.Mesh(body.geometry(), bodyMaterial));
  group.add(new THREE.Mesh(shadow.geometry(), shadowMaterial));

  return {
    group,
    dispose(): void {
      bodyMaterial.dispose();
      shadowMaterial.dispose();
    },
    targets,
  };
}

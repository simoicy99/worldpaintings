import * as THREE from 'three';
import * as L from './layout';
import { add, cross, dot, mul, norm, sub, type V3 } from './layout';

export interface SplatSpec { painting: THREE.Texture; hole: V3[] }
export interface Splats { mesh: THREE.Mesh; material: THREE.ShaderMaterial }

/** Stroke centres sit this far off the plaster, into the room (metres). */
const FACE = 0.0013;
const SP = Math.sin(L.PITCH);
const CP = Math.cos(L.PITCH);
const W = L.CAL.W;
const H = L.CAL.H;

/** Palette in sRGB 0-255; converted to linear once. */
const LIN = (c: number[]): V3 => {
  const k = new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
  return [k.r, k.g, k.b];
};
const BASE = {
  back: LIN([117, 143, 172]), right: LIN([131, 153, 179]), left: LIN([120, 145, 174]),
  lilac: LIN([134, 144, 186]), ceiling: LIN([140, 150, 158]),
  cobalt: LIN([84, 108, 158]), lavender: LIN([150, 136, 186]), zinc: LIN([170, 178, 184]), ochre: LIN([172, 146, 94]),
};
const BASE_OF: Record<string, V3> = { back: BASE.back, right: BASE.right, left: BASE.left, rear: BASE.lilac, leftNear: BASE.lilac };

const VERT = /* glsl */ `
attribute vec3 aCenter;
attribute vec3 aAxisA;
attribute vec3 aAxisB;
attribute vec4 aPig;
attribute vec3 aColor;
uniform sampler2D map;
uniform float uLod;
varying vec3 vColor;
varying vec2 vLocal;
varying float vSeed;

void main() {
  vec2 q = position.xy;
  float seed = aPig.w;
  vec3 p = aCenter + aAxisA * q.x + aAxisB * q.y;
  // sRGB texture: textureLod already returns linear light, so no further decode.
  vec3 pig = textureLod(map, clamp(aPig.xy, 0.0, 1.0), uLod).rgb;
  vec3 nom = vec3(0.19, 0.275, 0.41);
  float lum = dot(pig, vec3(0.2126, 0.7152, 0.0722));
  float w = aPig.z * (1.0 - smoothstep(0.10, 0.22, distance(pig, nom)))
    * smoothstep(0.06, 0.12, lum) * (1.0 - smoothstep(0.30, 0.45, lum));
  vec3 tint = clamp(pig / nom, vec3(0.7), vec3(1.4));
  vColor = mix(aColor, aColor * tint, 0.6 * w) * (1.0 + 0.05 * (seed - 0.5));
  vLocal = q;
  vSeed = seed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const FRAG = /* glsl */ `
varying vec3 vColor;
varying vec2 vLocal;
varying float vSeed;

void main() {
  float y = vLocal.y;
  // bow the transverse coordinate per bristle; it is zero at the ends
  float x = vLocal.x - 0.20 * (vSeed - 0.5) * (1.0 - y * y);
  // narrow into broken ends
  float xn = x / mix(0.35, 1.0, 1.0 - smoothstep(0.55, 1.0, abs(y)));
  float gauss = exp(-(xn * xn * 2.6 + y * y * 1.5));
  float edgeX = 1.0 - smoothstep(0.6, 1.0, abs(xn));
  float taper = 1.0 - smoothstep(0.7, 1.0, abs(y));
  // antialiased split streaks: band width follows the screen-space phase change
  float ph = x * 13.0 + vSeed * 40.0 + y * 1.5;
  float aaW = min(fwidth(ph) * 0.5, 0.5);
  float streak = mix(0.68, 1.0, smoothstep(0.5 - aaW, 0.5 + aaW, 0.5 + 0.5 * sin(ph)));
  float a = gauss * edgeX * taper * streak * 0.74;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}
`;

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic cell hash in [0, 1) for clustered palette patches. */
function hash2(i: number, j: number): number {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** In front of the eye, using the same pitch as the layout projection. */
const inFront = (p: V3): boolean => (p[1] - L.CAL.EYE) * SP - p[2] * CP > 0.05;

const segDist = (p: [number, number], a: [number, number], b: [number, number]): number => {
  const vx = b[0] - a[0];
  const vz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(p[0] - a[0] - vx * t, p[1] - a[1] - vz * t);
};
function roomEdgeDist(x: number, z: number): { dist: number; inside: boolean } {
  let hit = false;
  let dist = Infinity;
  const R = L.ROOM;
  for (let i = 0, j = R.length - 1; i < R.length; j = i, i += 1) {
    const a = R[i];
    const b = R[j];
    if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    dist = Math.min(dist, segDist([x, z], a, b));
  }
  return { dist, inside: hit };
}

export function buildSplats(spec: SplatSpec): Splats {
  const rnd = rng(0x5eed1889);
  const host = globalThis as unknown as { matchMedia?: (q: string) => { matches: boolean } };
  const coarse = typeof host.matchMedia === 'function' && host.matchMedia('(pointer: coarse)').matches;
  const TARGET = coarse ? 12000 : 26000;

  // window opening in back-wall coordinates (metres along, metres up), with a margin
  const back = L.wall('back');
  const hs = spec.hole.map((p) => dot(sub(p, back.a), back.along));
  const ht = spec.hole.map((p) => dot(sub(p, back.a), back.up));
  const hole = {
    s0: Math.min(...hs) - 0.1, s1: Math.max(...hs) + 0.1,
    t0: Math.min(...ht) - 0.1, t1: Math.max(...ht) + 0.1,
  };

  const out = { c: [] as number[], a: [] as number[], b: [] as number[], p: [] as number[], k: [] as number[] };
  const push = (c: V3, A: V3, B: V3, pig: number[], col: V3): void => {
    out.c.push(c[0], c[1], c[2]);
    out.a.push(A[0], A[1], A[2]);
    out.b.push(B[0], B[1], B[2]);
    out.p.push(pig[0], pig[1], pig[2], pig[3]);
    out.k.push(col[0], col[1], col[2]);
  };

  const tCeil = (w: L.Wall, s: number): number =>
    (L.CEILING.d - dot(L.CEILING.n, add(w.a, mul(w.along, s)))) / dot(L.CEILING.n, w.up);

  // ---------------------------------------------------------------- walls
  const wallArea = (w: L.Wall): number => {
    let sum = 0;
    for (let i = 0; i < 9; i += 1) sum += tCeil(w, (w.length * (i + 0.5)) / 9);
    return w.length * (sum / 9);
  };
  const wallJob = (w: L.Wall, want: number): void => {
    const H_ = w.along;
    const V = w.up;
    const N = w.plane.n;
    const phase = rnd() * Math.PI * 2;
    const base = BASE_OF[w.name];
    const canSample = w.name === 'back' || w.name === 'left' || w.name === 'right';
    let made = 0;
    for (let tries = 0; made < want && tries < want * 8; tries += 1) {
      const scum = rnd() < 0.12;
      const hl = (0.025 + 0.065 * rnd()) * (scum ? 0.7 : 1);
      const hw = 0.005 + 0.013 * rnd();
      const s = rnd() * w.length;
      const tTop = tCeil(w, s);
      const t = rnd() * tTop;
      const theta = scum
        ? (rnd() < 0.5 ? -0.75 : 0.75) + (rnd() - 0.5) * 0.25
        : (rnd() - 0.5) * 0.22 + 0.16 * Math.sin(s * 1.7 + phase);
      const B = norm(add(mul(V, Math.cos(theta)), mul(H_, Math.sin(theta))));
      const A = norm(cross(N, B));
      const ex = Math.abs(dot(B, H_)) * hl + Math.abs(dot(A, H_)) * hw;
      const ey = Math.abs(dot(B, V)) * hl + Math.abs(dot(A, V)) * hw;
      if (s < ex + 0.02 || s > w.length - ex - 0.02) continue;
      if (t < ey + 0.02 || t > tTop - ey - 0.03) continue;
      if (w.name === 'back' && s > hole.s0 && s < hole.s1 && t > hole.t0 && t < hole.t1) continue;

      const P = L.onWall(w, s, t, FACE);
      const cool = hash2(Math.floor(s / 0.4), Math.floor(t / 0.4));
      const lightDark = (made % 2 === 0 ? 1.19 : 0.79) * 1.01 * (1 + (rnd() - 0.5) * 0.08);
      const seed = rnd();
      // clustered palette: each cell leans cool or warm, with rare ochre flecks
      const r = rnd();
      const coolShare = cool > 0.55 ? 0.22 : 0.1;
      let accent: V3 | null = null;
      if (r < 0.04) accent = BASE.ochre;
      else if (r < 0.04 + coolShare) accent = rnd() < 0.5 ? BASE.cobalt : BASE.lavender;
      else if (r < 0.16 + coolShare) accent = BASE.zinc;
      let c: V3 = accent ? [0, 1, 2].map((k) => base[k] * 0.4 + accent![k] * 0.6) as V3 : base;
      const coolMix = Math.min(1, t / 2.4) * 0.12;
      c = [0, 1, 2].map((k) => c[k] * (1 - coolMix) + BASE.cobalt[k] * coolMix) as V3;
      let col: V3 = [c[0] * lightDark, c[1] * lightDark, c[2] * lightDark];
      // the shader samples the canvas only for strokes facing the eye, inside the frame
      const q = canSample && inFront(P) ? L.project(P) : null;
      const onCanvas = q !== null && q[0] >= 3 && q[0] <= W - 3 && q[1] >= 3 && q[1] <= H - 3;
      const pig = onCanvas ? [q[0] / W, 1 - q[1] / H, 1, seed] : [0, 0, 0, seed];
      const edge = Math.min(s, w.length - s);
      if (edge < 0.15) {
        const g = 0.9 + 0.1 * (edge / 0.15);
        col = [col[0] * g, col[1] * g, col[2] * g];
      }
      push(P, mul(A, hw), mul(B, hl), pig, col);
      made += 1;
    }
  };

  // ---------------------------------------------------------------- ceiling
  const Nc = norm(mul(L.CEILING.n, -1)); // points down into the room
  const along0 = L.wall('back').along;
  const T1 = norm(sub(along0, mul(Nc, dot(along0, Nc))));
  const T2 = norm(cross(Nc, T1));
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of L.ROOM) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  let twice = 0;
  for (let i = 0; i < L.ROOM.length; i += 1) {
    const a = L.ROOM[i];
    const b = L.ROOM[(i + 1) % L.ROOM.length];
    twice += a[0] * b[1] - b[0] * a[1];
  }
  const ceilArea = Math.abs(twice) / 2;

  const ceilingJob = (want: number): void => {
    let made = 0;
    for (let tries = 0; made < want && tries < want * 8; tries += 1) {
      const scum = rnd() < 0.12;
      const hl = (0.025 + 0.065 * rnd()) * (scum ? 0.7 : 1);
      const hw = 0.005 + 0.013 * rnd();
      const x = minX + rnd() * (maxX - minX);
      const z = minZ + rnd() * (maxZ - minZ);
      const edge = roomEdgeDist(x, z);
      if (!edge.inside || edge.dist < hl + hw + 0.03) continue;
      const base0: V3 = [x, L.ceilingY(x, z), z];
      const P = add(base0, mul(Nc, FACE));
      // joists run along the back wall; strokes follow them with a slight wander
      const theta = scum
        ? (rnd() < 0.5 ? -0.6 : 0.6) + (rnd() - 0.5) * 0.2
        : (rnd() - 0.5) * 0.2 + 0.1 * Math.sin(x * 2.1 + z * 0.7);
      const B = norm(add(mul(T1, Math.cos(theta)), mul(T2, Math.sin(theta))));
      const A = norm(cross(Nc, B));
      const seed = rnd();
      const r = rnd();
      let c: V3 = BASE.ceiling;
      if (r < 0.08) c = BASE.ochre;
      else if (r < 0.22) c = BASE.cobalt;
      else if (r < 0.36) c = BASE.lavender;
      else if (r < 0.5) c = BASE.zinc;
      // softer on the ceiling: pull toward the plaster tone
      c = [0, 1, 2].map((k) => c[k] * 0.55 + BASE.ceiling[k] * 0.45) as V3;
      const lightDark = (made % 2 === 0 ? 1.06 : 0.94) * (1 + (rnd() - 0.5) * 0.06);
      const clamp = edge.dist < 0.25 ? 0.9 + 0.1 * (edge.dist / 0.25) : 1;
      const col: V3 = [c[0] * lightDark * clamp, c[1] * lightDark * clamp, c[2] * lightDark * clamp];
      push(P, mul(A, hw), mul(B, hl), [0, 0, 0, seed], col);
      made += 1;
    }
  };

  // ---------------------------------------------------------------- allocate by area
  const walls = L.WALLS.map((w) => ({ area: wallArea(w), run: (n: number) => wallJob(w, n) }));
  const total = walls.reduce((s, j) => s + j.area, 0) + ceilArea;
  for (const j of walls) j.run(Math.round((TARGET * j.area) / total));
  ceilingJob(Math.round((TARGET * ceilArea) / total));

  // ---------------------------------------------------------------- geometry
  const count = out.c.length / 3;
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  geo.setAttribute('aCenter', new THREE.InstancedBufferAttribute(new Float32Array(out.c), 3));
  geo.setAttribute('aAxisA', new THREE.InstancedBufferAttribute(new Float32Array(out.a), 3));
  geo.setAttribute('aAxisB', new THREE.InstancedBufferAttribute(new Float32Array(out.b), 3));
  geo.setAttribute('aPig', new THREE.InstancedBufferAttribute(new Float32Array(out.p), 4));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(new Float32Array(out.k), 3));
  geo.instanceCount = count;

  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: spec.painting }, uLod: { value: 0.65 } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  material.forceSinglePass = true;

  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'surface-splats';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.raycast = () => undefined;
  return { mesh, material };
}

/**
 * Countryside: outdoor surroundings for the curated NGA studies. Replaces the
 * soft scatter of stone mounds with scene-specific things, built in one merged
 * BufferGeometry that uses the motif material's aColor. Everything sits outside
 * the painted frustum, beyond the reachable perimeter, or in the foreground
 * where it blocks no route; solid trunks are registered with occupy before the
 * nav grid settles. Colours come from the picture's own palette, ground tone and
 * haze, so distance fades toward the picture's air.
 */
import * as THREE from 'three';
import type { Analysis } from './analyse';
import { terrainHeight, type Layout } from './build';
import type { Paint } from './textures';

type V3 = [number, number, number];
type Quad = [V3, V3, V3, V3];
type Occupy = (x: number, z: number, r: number) => void;
type Kind = 'garden' | 'woods' | 'hills' | 'street' | 'canal' | 'coast' | 'seine' | 'evening';
type Species = 'olive' | 'broad' | 'fork' | 'pine' | 'poplar';

export interface CountrysideResult {
  mesh: THREE.Mesh | null;
  /** Trunks are registered with occupy directly; nothing is reported back as a motif. */
  motifs: { x: number; z: number; radius: number; height: number }[];
}

interface Frame { x: number; y: number; z: number; c: number; s: number; }
interface Spot { x: number; z: number; r: number; a: number; fog: number; f: Frame; }
interface Soup { pos: number[]; col: number[]; cap: number; haze: THREE.Color; }

interface Ctx {
  an: Analysis;
  layout: Layout;
  soup: Soup;
  seed: number;
  scale: number;
  tones: THREE.Color[];
  earth: THREE.Color;
  light: THREE.Color;
  free: (x: number, z: number) => boolean;
  occupy: Occupy;
  ico: V3[];
  /** Painted-frustum half-angle plus the margin the scenery keeps outside it. */
  edge: number;
  walk: number;
  near: number;
  mid: number;
  far: number;
  /** The picture's dominant brushstroke direction, in radians. */
  dir: number;
}

const TAU = Math.PI * 2;
/** Olive grey and warm terracotta, mixed into palette tones to quiet cartoon colour. */
const MUTED = new THREE.Color(0.45, 0.46, 0.38);
const TERRA = new THREE.Color(0.6, 0.38, 0.27);
/** Triangles reserved per building, so a whole motif is skipped rather than clipped. */
const PER_BUILDING = 480;
/** Lifts surface detail just above the sunk base of the ground. */
const LIFT = 0.18;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Deterministic hash in [0, 1): the same picture always gets the same countryside. */
function hash(k: number, salt: number, seed: number): number {
  const x = Math.sin(k * 127.1 + salt * 311.7 + seed * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

function lum(p: THREE.Color): number {
  return 0.3 * p.r + 0.59 * p.g + 0.11 * p.b;
}

function shadeOf(p: THREE.Color, k: number): THREE.Color {
  return new THREE.Color(clamp(p.r * k, 0, 1), clamp(p.g * k, 0, 1), clamp(p.b * k, 0, 1));
}

function blend(a: THREE.Color, b: THREE.Color, t: number): THREE.Color {
  return new THREE.Color().copy(a).lerp(b, t);
}

function pick(c: Ctx, k: number, salt: number): THREE.Color {
  const i = Math.floor(hash(k, salt, c.seed) * c.tones.length);
  return c.tones[i] ?? c.earth;
}

function at(ring: V3[], i: number): V3 {
  return ring[((i % ring.length) + ring.length) % ring.length] as V3;
}

/** Frame: a local origin at (x, y, z), turned by yaw about Y. */
function frame(x: number, y: number, z: number, yaw: number): Frame {
  return { x, y, z, c: Math.cos(yaw), s: Math.sin(yaw) };
}

/** Local frame coordinates to world. */
function to(f: Frame, lx: number, ly: number, lz: number): V3 {
  return [f.x + lx * f.c + lz * f.s, f.y + ly, f.z - lx * f.s + lz * f.c];
}

function onGround(c: Ctx, x: number, z: number, yaw: number): Frame {
  return frame(x, terrainHeight(c.an, c.layout, x, z) - 0.15, z, yaw);
}

function cross(a: V3, b: V3, c: V3): V3 {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

/**
 * One triangle, flat-shaded from its own normal and haze-faded toward the
 * picture's air. Two-sided pieces (sails, ridges, streaks, leaves) also get the
 * reversed copy, so the material's culling never removes them.
 */
function tri(s: Soup, a: V3, b: V3, c: V3, tone: THREE.Color, fog: number, two = false): void {
  if (s.pos.length >= s.cap * 9) return;
  const n = cross(a, b, c);
  const len = Math.hypot(n[0], n[1], n[2]) || 1;
  const shade = 0.74 + 0.26 * clamp(0.5 + (0.5 * n[1]) / len, 0, 1);
  const f = clamp(fog, 0, 1);
  const r = (tone.r * (1 - f) + s.haze.r * f) * shade;
  const g = (tone.g * (1 - f) + s.haze.g * f) * shade;
  const bl = (tone.b * (1 - f) + s.haze.b * f) * shade;
  for (const p of [a, b, c]) {
    s.pos.push(p[0], p[1], p[2]);
    s.col.push(r, g, bl);
  }
  if (two) tri(s, a, c, b, tone, fog);
}

/** A triangle of a solid, oriented so its normal points away from the solid's centre. */
function solid(s: Soup, centre: V3, a: V3, b: V3, c: V3, tone: THREE.Color, fog: number): void {
  const n = cross(a, b, c);
  const m = [(a[0] + b[0] + c[0]) / 3 - centre[0], (a[1] + b[1] + c[1]) / 3 - centre[1], (a[2] + b[2] + c[2]) / 3 - centre[2]];
  if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) tri(s, a, c, b, tone, fog);
  else tri(s, a, b, c, tone, fog);
}

function quad(s: Soup, centre: V3, q: Quad, tone: THREE.Color, fog: number): void {
  solid(s, centre, q[0], q[1], q[2], tone, fog);
  solid(s, centre, q[0], q[2], q[3], tone, fog);
}

function box(s: Soup, f: Frame, x: number, y: number, z: number, w: number, h: number, d: number, tone: THREE.Color, fog: number): void {
  const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y + h;
  const p = (px: number, py: number, pz: number): V3 => to(f, px, py, pz);
  const centre = p(x, y + h / 2, z);
  const A = p(x0, y, z0), B = p(x1, y, z0), C = p(x1, y, z1), D = p(x0, y, z1);
  const E = p(x0, y1, z0), F = p(x1, y1, z0), G = p(x1, y1, z1), H = p(x0, y1, z1);
  quad(s, centre, [E, F, G, H], tone, fog);
  quad(s, centre, [A, B, F, E], tone, fog);
  quad(s, centre, [B, C, G, F], tone, fog);
  quad(s, centre, [C, D, H, G], tone, fog);
  quad(s, centre, [D, A, E, H], tone, fog);
}

/** Prism or cone (r1 = 0) standing on (x, y, z) in the frame; trunks, pines, poplars, columns. */
function frustum(s: Soup, f: Frame, x: number, y: number, z: number, r0: number, r1: number, h: number, sides: number, tone: THREE.Color, fog: number): void {
  const ring = (r: number, yy: number): V3[] =>
    Array.from({ length: sides }, (_, i) => to(f, x + Math.cos((i / sides) * TAU) * r, yy, z + Math.sin((i / sides) * TAU) * r));
  const lo = ring(r0, y);
  const hi = ring(r1, y + h);
  const centre = to(f, x, y + h / 2, z);
  for (let i = 0; i < sides; i += 1) {
    solid(s, centre, at(lo, i), at(lo, i + 1), at(hi, i + 1), tone, fog);
    solid(s, centre, at(lo, i), at(hi, i + 1), at(hi, i), tone, fog);
  }
}

/** Irregular clump from the unit icosahedron; jitter follows position so shared corners stay welded. */
function blob(s: Soup, ico: V3[], f: Frame, x: number, y: number, z: number, rx: number, ry: number, rz: number, tone: THREE.Color, fog: number, jag: number, k: number, seed: number): void {
  const centre = to(f, x, y, z);
  const pt = (v: V3): V3 => {
    const j = 1 + jag * (hash(Math.round((v[0] + 3 * v[1] + 7 * v[2]) * 1000), k, seed) - 0.5);
    return to(f, x + v[0] * rx * j, y + v[1] * ry * j, z + v[2] * rz * j);
  };
  for (let i = 0; i < ico.length; i += 3) solid(s, centre, pt(at(ico, i)), pt(at(ico, i + 1)), pt(at(ico, i + 2)), tone, fog);
}

function unitIco(): V3[] {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.getAttribute('position');
  const out: V3[] = [];
  for (let i = 0; i < p.count; i += 1) out.push([p.getX(i), p.getY(i), p.getZ(i)]);
  geo.dispose();
  return out;
}

/** Seeded tapered foliage dabs on a crown's outer surface: upper ones lighter, underside darker. */
function dabs(c: Ctx, f: Frame, x: number, y: number, z: number, rx: number, ry: number, tone: THREE.Color, fog: number, k: number, salt: number): void {
  for (let i = 0; i < 7; i += 1) {
    const th = hash(k, salt + i * 3, c.seed) * TAU;
    const el = -0.35 + 1.6 * hash(k, salt + i * 3 + 1, c.seed);
    const dx = Math.cos(el) * Math.cos(th), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(th);
    const px = x + dx * rx * 0.9, py = y + dy * ry * 0.9, pz = z + dz * rx * 0.9;
    const w = rx * (0.16 + 0.1 * hash(k, salt + i * 3 + 2, c.seed));
    const sx = -Math.sin(th), sz = Math.cos(th);
    const tip = to(f, px + dx * rx * 0.45, py + dy * ry * 0.45, pz + dz * rx * 0.45);
    const tone2 = shadeOf(tone, dy > 0.2 ? 1.12 + 0.12 * hash(k, salt + i, c.seed) : 0.8);
    tri(c.soup, to(f, px + sx * w, py, pz + sz * w), to(f, px - sx * w, py, pz - sz * w), tip, tone2, fog, true);
  }
}

function tree(c: Ctx, f: Frame, sp: Species, tone0: THREE.Color, fog: number, k: number): void {
  const tone = blend(tone0, MUTED, 0.2);
  const s = c.soup;
  const trunk = shadeOf(tone, 0.5);
  const crown = (x: number, y: number, z: number, rx: number, ry: number, col: THREE.Color, jag: number): void => {
    blob(s, c.ico, f, x, y, z, rx, ry, rx, col, fog, Math.min(0.6, jag + 0.12), k, c.seed);
    dabs(c, f, x, y, z, rx, ry, col, fog, k, 700 + Math.round(x * 7 + y * 13 + z * 3));
  };
  switch (sp) {
    case 'olive':
      frustum(s, f, 0, 0, 0, 0.2, 0.13, 2.2, 5, trunk, fog);
      crown(0, 2.5, 0, 1.5, 1.0, tone, 0.45);
      crown(0.9, 2.1, -0.5, 1.0, 0.75, shadeOf(tone, 1.1), 0.4);
      crown(-0.8, 2.2, 0.4, 0.9, 0.7, shadeOf(tone, 0.85), 0.4);
      crown(0.2, 3.1, 0.3, 0.8, 0.6, shadeOf(tone, 1.2), 0.35);
      break;
    case 'broad':
      frustum(s, f, 0, 0, 0, 0.3, 0.18, 3.2, 6, trunk, fog);
      crown(0, 4.2, 0, 2.3, 1.7, shadeOf(tone, 0.8), 0.45);
      crown(1.1, 3.6, -0.4, 1.6, 1.2, tone, 0.4);
      crown(-0.9, 5.0, 0.5, 1.4, 1.1, shadeOf(tone, 1.15), 0.4);
      break;
    case 'fork':
      frustum(s, f, 0, 0, 0, 0.26, 0.16, 2.6, 6, trunk, fog);
      frustum(s, f, -0.28, 2.1, 0, 0.2, 0.09, 2.2, 4, trunk, fog);
      frustum(s, f, 0.28, 2.1, 0.1, 0.2, 0.09, 2.4, 4, trunk, fog);
      crown(-0.9, 4.6, 0, 1.4, 1.1, tone, 0.4);
      crown(0.9, 4.8, 0.2, 1.5, 1.2, shadeOf(tone, 0.85), 0.4);
      break;
    case 'pine': {
      const hgt = 0.9 + 0.3 * hash(k, 950, c.seed);
      frustum(s, f, 0, 0, 0, 0.12, 0.1, 1.0, 5, trunk, fog);
      for (let i = 0; i < 4; i += 1) {
        const r0 = (1.9 - i * 0.38) * hgt * (0.85 + 0.3 * hash(k, 960 + i, c.seed));
        const dx = (hash(k, 970 + i, c.seed) - 0.5) * 0.6;
        const dz = (hash(k, 980 + i, c.seed) - 0.5) * 0.6;
        frustum(s, f, dx, 0.8 + i * 1.25 * hgt, dz, r0, r0 * 0.35, 2.7 - i * 0.3, 7, shadeOf(tone, 0.82 + 0.1 * (i % 2)), fog);
      }
      break;
    }
    case 'poplar': {
      const hgt = 12 + 3 * hash(k, 900, c.seed);
      frustum(s, f, 0, 0, 0, 0.16, 0.12, hgt * 0.4, 5, trunk, fog);
      for (let i = 0; i < 5; i += 1) {
        const r0 = (1.05 - i * 0.14) * (0.85 + 0.3 * hash(k, 910 + i, c.seed));
        const dx = (hash(k, 920 + i, c.seed) - 0.5) * 0.9;
        const dz = (hash(k, 930 + i, c.seed) - 0.5) * 0.7;
        frustum(s, f, dx, hgt * (0.12 + i * 0.16), dz, r0, r0 * 0.4, hgt * 0.32, 6, i % 2 ? shadeOf(tone, 1.1) : tone, fog);
      }
      break;
    }
  }
}

/** Gabled house: walls from the frame's origin, pitched roof on the ridge along z, chimney. */
function house(s: Soup, f: Frame, w: number, h: number, d: number, wall: THREE.Color, roof: THREE.Color, fog: number): void {
  box(s, f, 0, 0, 0, w, h, d, wall, fog);
  const rh = w * 0.32;
  const centre = to(f, 0, h / 2, 0);
  const a1 = to(f, 0, h + rh, -d / 2), a2 = to(f, 0, h + rh, d / 2);
  const l1 = to(f, -w / 2 - 0.25, h, -d / 2), l2 = to(f, -w / 2 - 0.25, h, d / 2);
  const r1 = to(f, w / 2 + 0.25, h, -d / 2), r2 = to(f, w / 2 + 0.25, h, d / 2);
  quad(s, centre, [l1, a1, a2, l2], roof, fog);
  quad(s, centre, [r1, r2, a2, a1], roof, fog);
  solid(s, centre, l1, r1, a1, wall, fog);
  solid(s, centre, l2, a2, r2, wall, fog);
  box(s, f, w * 0.28, h + rh * 0.3, -d * 0.2, 0.55, rh * 0.9 + 0.8, 0.55, blend(roof, TERRA, 0.55), fog);
}

/** Two rows of shuttered windows on the front (+z) face, with a lit pane in each. */
function windows(s: Soup, f: Frame, w: number, h: number, d: number, shutter: THREE.Color, glass: THREE.Color, fog: number): void {
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const x = -w / 2 + ((col + 0.5) * w) / 3;
      const y = 1.2 + row * 2.3;
      if (y + 1.4 > h) continue;
      box(s, f, x, y, d / 2 + 0.03, 0.9, 1.3, 0.08, shutter, fog);
      box(s, f, x, y + 0.1, d / 2 + 0.08, 0.6, 1.05, 0.06, glass, fog);
    }
  }
}

function portico(s: Soup, f: Frame, w: number, d: number, tone: THREE.Color, fog: number): void {
  const z = d / 2 + 1.1;
  for (let i = 0; i < 4; i += 1) frustum(s, f, -w * 0.3 + (i * w * 0.6) / 3, 0, z, 0.22, 0.2, 4.2, 8, tone, fog);
  tri(s, to(f, -w * 0.36, 4.2, z), to(f, w * 0.36, 4.2, z), to(f, 0, 5.2, z), tone, fog, true);
  box(s, f, 0, 0, z, w * 0.78, 0.35, 1.1, shadeOf(tone, 0.8), fog);
}

/** A thin flat streak on the ground or water, centred on the spot and angled to ang. */
function streak(c: Ctx, s: Spot, tone: THREE.Color, len: number, wid: number, ang: number): void {
  const ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux;
  const y = s.f.y + LIFT;
  const p = (a: number, b: number): V3 => [s.x + ux * a + vx * b, y, s.z + uz * a + vz * b];
  const h = len / 2, w = wid / 2;
  tri(c.soup, p(-h, -w), p(h, -w), p(h, w), tone, s.fog, true);
  tri(c.soup, p(-h, -w), p(h, w), p(-h, w), tone, s.fog, true);
}

/** Two crossing joints: a weave on cloth-like ground, or cobble joints on paving. */
function joints(c: Ctx, s: Spot, tone: THREE.Color, len: number): void {
  streak(c, s, tone, len, 0.035, c.dir);
  streak(c, s, tone, len, 0.035, c.dir + Math.PI / 2);
}

/** A single brushstroke-like triangle of grass, leaf or fern frond. */
function blade(c: Ctx, x: number, y: number, z: number, ang: number, lean: number, h: number, w: number, tone: THREE.Color, fog: number): void {
  const ux = Math.cos(ang), uz = Math.sin(ang);
  const left: V3 = [x - uz * w, y, z + ux * w];
  const right: V3 = [x + uz * w, y, z - ux * w];
  const tip: V3 = [x + ux * lean, y + h, z + uz * lean];
  tri(c.soup, left, right, tip, tone, fog, true);
}

function grass(c: Ctx, s: Spot, k: number): void {
  const tone = blend(c.earth, pick(c, k, 150), 0.45);
  for (let j = 0; j < 4; j += 1) {
    const ang = hash(k, 151 + j, c.seed) * TAU;
    const x = s.x + (hash(k, 155 + j, c.seed) - 0.5) * 0.9;
    const z = s.z + (hash(k, 160 + j, c.seed) - 0.5) * 0.9;
    const shade = 0.85 + 0.3 * hash(k, 175 + j, c.seed);
    blade(c, x, s.f.y + LIFT, z, ang, 0.08 + 0.1 * hash(k, 165 + j, c.seed), 0.25 + 0.4 * hash(k, 170 + j, c.seed), 0.035, shadeOf(tone, shade), s.fog);
  }
}

/** Wildflower on a crooked stem; open petals radiate from the stem's tip, in world angles. */
function flower(c: Ctx, s: Spot, k: number): void {
  const ang = c.dir + (hash(k, 141, c.seed) - 0.5) * 1.2;
  const h = 0.35 + 0.25 * hash(k, 142, c.seed);
  blade(c, s.x, s.f.y + LIFT, s.z, ang, 0.12, h, 0.012, shadeOf(c.earth, 1.1), s.fog);
  const tx = s.x + Math.cos(ang) * 0.12, ty = s.f.y + LIFT + h, tz = s.z + Math.sin(ang) * 0.12;
  const petal = pick(c, k, 143);
  const reach = 0.07 + 0.03 * hash(k, 144, c.seed);
  for (let j = 0; j < 5; j += 1) {
    const a = ang + (j / 5) * TAU + (hash(k, 145 + j, c.seed) - 0.5) * 0.3;
    const px = Math.cos(a), pz = Math.sin(a);
    const sx = -pz * 0.03, sz = px * 0.03;
    tri(c.soup, [tx, ty, tz], [tx + px * reach + sx, ty - 0.01, tz + pz * reach + sz], [tx + px * reach - sx, ty - 0.01, tz + pz * reach - sz], petal, s.fog, true);
  }
}

function fern(c: Ctx, s: Spot, k: number): void {
  const tone = shadeOf(pick(c, k, 240), 0.8);
  for (let j = 0; j < 5; j += 1) {
    const ang = (j / 5) * TAU + hash(k, 241 + j, c.seed);
    blade(c, s.x, s.f.y + LIFT, s.z, ang, 0.9, 0.5, 0.12, tone, s.fog);
  }
}

/** Ripple streak on water: broken, thin, angled slightly, at a distance-scaled length. */
function ripple(c: Ctx, s: Spot, k: number): void {
  const len = (1 + s.r * 0.05) * (0.6 + 0.8 * hash(k, 81, c.seed));
  const wid = 0.04 + s.r * 0.004;
  const tone = hash(k, 83, c.seed) < 0.5 ? c.light : pick(c, k, 84);
  streak(c, s, tone, len, wid, (hash(k, 82, c.seed) - 0.5) * 0.4);
}

/** A small tapered hull: many-sided U section, raised prow, wood gunwale, thwart; mast and sails only when rigged. */
function sailing(c: Ctx, s: Spot, k: number, sail: boolean): void {
  const m = Math.min(1 + s.r / 40, 1.5);
  const hull = shadeOf(c.earth, 0.4);
  const wood = shadeOf(c.earth, 1.3);
  const L = 3.0 * m, Wd = 0.9 * m, Hh = 0.45 * m;
  const stations = [-1, -0.33, 0.33, 1];
  const wAt = (t: number): number => Wd * (0.95 - 0.35 * t * t - 0.2 * t);
  const yAt = (t: number): number => Hh * (0.7 + 0.3 * t * t + 0.5 * Math.max(t, 0) ** 2);
  // Section j, point q: q=0 port gunwale, q=2 keel, q=4 starboard gunwale.
  const P = (j: number, q: number, dy = 0): V3 => {
    const t = stations[j] ?? 0;
    const th = (q * Math.PI) / 4;
    return to(s.f, (t * L) / 2, yAt(t) * (1 - Math.sin(th)) + dy, wAt(t) * Math.cos(th));
  };
  const centre = to(s.f, 0, Hh * 0.3, 0);
  for (let j = 0; j < stations.length - 1; j += 1) {
    for (let q = 0; q < 4; q += 1) quad(c.soup, centre, [P(j, q), P(j, q + 1), P(j + 1, q + 1), P(j + 1, q)], hull, s.fog);
    quad(c.soup, centre, [P(j, 0), P(j, 4), P(j + 1, 4), P(j + 1, 0)], shadeOf(c.earth, 0.3), s.fog);
    for (const q of [0, 4]) quad(c.soup, centre, [P(j, q), P(j + 1, q), P(j + 1, q, 0.1 * m), P(j, q, 0.1 * m)], wood, s.fog);
  }
  box(c.soup, s.f, 0, 0.25 * m, 0, 0.1 * m, 0.05 * m, 1.7 * m, wood, s.fog);
  if (!sail) {
    // An oar laid across the thwart and dipping over the side.
    tri(c.soup, to(s.f, 0, 0.45 * m, -0.9 * m), to(s.f, 0, -0.1 * m, -2.2 * m), to(s.f, 0.05 * m, 0.45 * m, -0.9 * m), wood, s.fog, true);
    return;
  }
  frustum(c.soup, s.f, 0, 0.3 * m, 0, 0.05 * m, 0.03 * m, 3.2 * m, 4, hull, s.fog);
  tri(c.soup, to(s.f, 0, 3.3 * m, 0), to(s.f, 0, 0.6 * m, 0), to(s.f, 1.2 * m, 0.9 * m, 0), c.light, s.fog, true);
  if (hash(k, 180, c.seed) < 0.6) {
    tri(c.soup, to(s.f, 0, 3.0 * m, 0), to(s.f, 0, 0.8 * m, 0), to(s.f, -0.8 * m, 1.0 * m, 0), shadeOf(c.light, 0.95), s.fog, true);
  }
}

/** Walls and windows of a waterfront or street house, facing the observer. */
/** One complete building: muted walls, muted roof, cornice, windows and sometimes a portico. */
function building(c: Ctx, f: Frame, k: number, w: number, h: number, d: number, wall: THREE.Color, fog: number): void {
  if (!room(c, PER_BUILDING)) return;
  const body = blend(wall, MUTED, 0.22);
  const roof = blend(shadeOf(pick(c, k, 403), 0.5), MUTED, 0.3);
  house(c.soup, f, w, h, d, body, roof, fog);
  box(c.soup, f, 0, h - 0.1, 0, w + 0.45, 0.3, d + 0.45, shadeOf(body, 1.15), fog);
  windows(c.soup, f, w, h, d, shadeOf(body, 0.6), c.light, fog);
  if (hash(k, 405, c.seed) < 0.35) portico(c.soup, f, w, d, blend(body, c.light, 0.3), fog);
}

function room(c: Ctx, tris: number): boolean {
  return c.soup.pos.length + tris * 9 <= c.soup.cap * 9;
}

function facade(c: Ctx, s: Spot, k: number, wall: THREE.Color): void {
  building(c, s.f, k, 5 + 3 * hash(k, 401, c.seed), 7 + 5 * hash(k, 402, c.seed), 3.6, wall, s.fog);
}

/** A contiguous row of smaller neighbours along the street front, with varied rooflines; each is placed whole or not at all. */
function terrace(c: Ctx, s: Spot, k: number, wall: THREE.Color, n: number, lo: number, hi: number): void {
  let edge = -n * 2.3;
  for (let i = 0; i < n; i += 1) {
    const w = 3.2 + 2.4 * hash(k, 700 + i, c.seed);
    const h = lo + (hi - lo) * hash(k, 710 + i, c.seed);
    const p = to(s.f, edge + w / 2, 0, 0);
    edge += w + 0.15;
    if (!room(c, PER_BUILDING)) return;
    building(c, onGround(c, p[0], p[2], -s.a), k * 7 + i, w, h, 3.2, wall, s.fog);
  }
}

/** Two-sided quad with a colour per corner (triangles 0-1-2 and 0-2-3), so a slope grades from foot to crest. */
function gradQuad(s: Soup, p: V3[], k: THREE.Color[], fog: number): void {
  const f = clamp(fog, 0, 1);
  const put = (i: number): void => {
    const q = p[i] as V3, col = k[i] as THREE.Color;
    s.pos.push(q[0], q[1], q[2]);
    s.col.push(col.r * (1 - f) + s.haze.r * f, col.g * (1 - f) + s.haze.g * f, col.b * (1 - f) + s.haze.b * f);
  };
  for (const [a, b, d] of [[0, 1, 2], [0, 2, 3]] as const) {
    if (s.pos.length >= s.cap * 9) return;
    put(a); put(b); put(d);
    put(a); put(d); put(b);
  }
}

/**
 * Low hill band per side across the angles beyond the frame. Smooth harmonics
 * with a little noise, sampled exactly from the edge to the seam at PI, tapered
 * to zero at both ends. Each slope has a foot, a staggered mid-band and a crest,
 * graded per vertex. Heights stay a fraction of the rise and never exceed 0.12 * r.
 */
function ridges(c: Ctx, r: number, rise: number, jag: number, tone: THREE.Color, fog: number, salt: number): void {
  const step = c.scale < 1 ? 0.12 : 0.07;
  const span = Math.PI - c.edge;
  const n = Math.max(2, Math.ceil(span / step));
  const share = 0.25 + 0.2 * hash(salt, 7, c.seed);
  const ceiling = 0.12 * r;
  const haze = Math.min(0.95, fog + 0.1 * clamp(r / c.far, 0, 1));
  const foot = shadeOf(tone, 0.7), crest = shadeOf(tone, 1.15);
  for (const sign of [-1, 1]) {
    let prev: [V3, V3, V3] | null = null;
    for (let i = 0; i <= n; i += 1) {
      const a = c.edge + (span * i) / n;
      const x = Math.sin(sign * a) * r, z = -Math.cos(sign * a) * r;
      const base = terrainHeight(c.an, c.layout, x, z) - 0.6;
      const taper = Math.sin((Math.PI * i) / n);
      const u = 0.5 + 0.28 * Math.sin(a * jag * 0.45 + salt) + 0.14 * Math.sin(a * jag * 1.1 + salt * 2.3) + 0.06 * (hash(i, salt + (sign > 0 ? 50 : 0), c.seed) - 0.5);
      const h = Math.min(ceiling, rise * share * clamp(u, 0, 1) * taper);
      const band = 0.45 + 0.12 * Math.sin(a * 1.7 + salt);
      const cur: [V3, V3, V3] = [[x, base, z], [x, base + h * band, z], [x, base + h, z]];
      if (prev) {
        gradQuad(c.soup, [prev[0], cur[0], cur[1], prev[1]], [foot, foot, tone, tone], haze);
        gradQuad(c.soup, [prev[1], cur[1], cur[2], prev[2]], [tone, tone, crest, crest], haze);
      }
      prev = cur;
    }
  }
}

interface SpotArgs {
  rMin: number;
  rMax: number;
  half: number;
  aMax?: number;
}

/** A spot outside the frame (|angle| beyond the edge plus its half-width), kept clear of the walk unless free. */
function spot(c: Ctx, k: number, salt: number, args: SpotArgs): Spot | null {
  const a = (hash(k, salt, c.seed) * 2 - 1) * (args.aMax ?? Math.PI);
  const r = args.rMin + hash(k, salt + 1, c.seed) * (args.rMax - args.rMin);
  if (r < 3.5 || Math.abs(a) < c.edge + args.half / r) return null;
  const x = Math.sin(a) * r, z = -Math.cos(a) * r;
  const inWalk = Math.hypot(x - c.layout.walkCentre[0], z - c.layout.walkCentre[1]) < c.walk;
  if (inWalk && !c.free(x, z)) return null;
  const fog = clamp((r - c.walk) / Math.max(1, c.far - c.walk), 0, 1) * 0.85;
  return { x, z, r, a, fog, f: onGround(c, x, z, -a) };
}

function scatter(c: Ctx, count: number, salt: number, args: SpotArgs, make: (s: Spot, k: number) => void): void {
  const want = Math.max(1, Math.round(count * c.scale));
  let placed = 0;
  for (let k = 0; k < want * 5 && placed < want; k += 1) {
    const s = spot(c, k, salt, args);
    if (s) {
      make(s, k);
      placed += 1;
    }
  }
}

/** Solid trunks inside the walk ring are registered before the nav grid settles. */
function plant(c: Ctx, s: Spot, radius: number): void {
  if (s.r >= c.walk * 1.15) return;
  c.occupy(s.x, s.z, radius);
}

function foreground(c: Ctx, grassN: number, flowerN: number): void {
  scatter(c, grassN, 100, { rMin: 3.5, rMax: c.walk * 0.9, half: 0.5 }, (s, k) => grass(c, s, k));
  scatter(c, flowerN, 140, { rMin: 3.5, rMax: c.walk * 0.9, half: 0.5 }, (s, k) => flower(c, s, k));
}

/** A young tree near the walk: thin stem, two overlapping crowns, registered as a trunk. */
function sapling(c: Ctx, s: Spot, k: number): void {
  const t = pick(c, k, 920);
  frustum(c.soup, s.f, 0, 0, 0, 0.06, 0.04, 1.6, 4, shadeOf(t, 0.5), s.fog);
  blob(c.soup, c.ico, s.f, 0, 1.9, 0, 0.7, 0.6, 0.7, t, s.fog, 0.4, k, c.seed);
  blob(c.soup, c.ico, s.f, 0.25, 2.2, 0.1, 0.45, 0.4, 0.45, shadeOf(t, 1.15), s.fog, 0.4, k + 1, c.seed);
  plant(c, s, 0.1);
}

function garden(c: Ctx): void {
  ridges(c, c.near, 4, 1.4, shadeOf(c.earth, 1.1), 0.2, 1);
  ridges(c, c.mid, 8, 2.2, shadeOf(c.earth, 0.9), 0.5, 2);
  ridges(c, c.far, 15, 3.1, blend(c.earth, c.light, 0.3), 0.8, 3);
  // Olive groves: loose clusters of four to six trees.
  scatter(c, 9, 10, { rMin: c.near, rMax: c.mid, half: 3 }, (s, k) => {
    const n = 4 + Math.floor(hash(k, 60, c.seed) * 3);
    for (let j = 0; j < n; j += 1) {
      const ox = (hash(k, 61 + j, c.seed) - 0.5) * 9;
      const oz = (hash(k, 80 + j, c.seed) - 0.5) * 9;
      tree(c, onGround(c, s.x + ox, s.z + oz, -s.a), 'olive', pick(c, k + j, 70), s.fog, k + j);
    }
  });
  // Poplar windbreak: one row of columns, tangential to the arc, beyond the walk.
  scatter(c, 1, 100, { rMin: c.mid, rMax: c.mid * 1.05, half: 18 }, (s, k) => {
    for (let j = 0; j < 10; j += 1) {
      const t = (j - 4.5) * 2.6;
      tree(c, onGround(c, s.x + Math.cos(s.a) * t, s.z + Math.sin(s.a) * t, -s.a), 'poplar', shadeOf(c.earth, 0.75), s.fog, k + j);
    }
  });
  // Tiny farmhouses with chimneys on the far rise.
  scatter(c, 3, 700, { rMin: c.far * 0.5, rMax: c.far * 0.85, half: 10 }, (s, k) =>
    house(c.soup, s.f, 6, 3.2, 4.5, blend(c.light, c.earth, 0.1), shadeOf(pick(c, k, 710), 0.6), s.fog));
  foreground(c, 120, 60);
  scatter(c, 6, 900, { rMin: c.walk * 1.05, rMax: c.near, half: 1 }, (s, k) => sapling(c, s, k));
}

function woods(c: Ctx): void {
  ridges(c, c.mid, 10, 2.5, shadeOf(c.earth, 0.5), 0.5, 5);
  ridges(c, c.far, 16, 3, shadeOf(c.earth, 0.7), 0.85, 6);
  scatter(c, 40, 200, { rMin: c.walk * 1.1, rMax: c.mid, half: 3 }, (s, k) => {
    const sp: Species = hash(k, 211, c.seed) < 0.3 ? 'pine' : hash(k, 212, c.seed) < 0.5 ? 'fork' : 'broad';
    tree(c, s.f, sp, shadeOf(pick(c, k, 213), 0.6), s.fog, k);
  });
  // A few trees at the walk's edge: registered as solid trunks.
  scatter(c, 6, 230, { rMin: 4, rMax: c.walk * 1.05, half: 1.2 }, (s, k) => {
    tree(c, s.f, 'broad', shadeOf(pick(c, k, 231), 0.6), s.fog, k);
    plant(c, s, 0.4);
  });
  scatter(c, 50, 240, { rMin: 3.5, rMax: c.walk * 0.9, half: 0.5 }, (s, k) => fern(c, s, k));
}

function hills(c: Ctx): void {
  ridges(c, c.near, 9, 4, shadeOf(c.earth, 1.05), 0.2, 7);
  ridges(c, c.mid, 18, 5, shadeOf(c.earth, 0.7), 0.5, 8);
  ridges(c, c.far, 30, 6, blend(c.earth, c.light, 0.45), 0.8, 9);
  // Evergreens framing the valley just beyond the frame edges.
  scatter(c, 24, 300, { rMin: c.near, rMax: c.mid, half: 3, aMax: c.edge + 0.9 }, (s, k) =>
    tree(c, s.f, 'pine', shadeOf(pick(c, k, 301), 0.7), s.fog, k));
  foreground(c, 80, 20);
}

function street(c: Ctx): void {
  scatter(c, 8, 400, { rMin: c.near, rMax: c.mid, half: 5 }, (s, k) => facade(c, s, k, blend(c.light, pick(c, k, 406), 0.3)));
  scatter(c, 6, 450, { rMin: c.mid, rMax: c.far, half: 6 }, (s, k) => terrace(c, s, k, blend(c.light, pick(c, k, 406), 0.3), 4, 6, 12));
  // Dark tree-lined verge.
  scatter(c, 12, 420, { rMin: c.walk * 1.1, rMax: c.near, half: 3 }, (s, k) => {
    tree(c, s.f, 'broad', shadeOf(pick(c, k, 421), 0.7), s.fog, k);
    plant(c, s, 0.3);
  });
  foreground(c, 40, 0);
  scatter(c, 30, 430, { rMin: 3.5, rMax: c.walk * 0.8, half: 0.5 }, (s) => joints(c, s, shadeOf(c.earth, 0.5), 0.55));
}

function canal(c: Ctx): void {
  scatter(c, 6, 500, { rMin: c.near, rMax: c.mid, half: 5 }, (s, k) => facade(c, s, k, blend(pick(c, k, 501), c.light, 0.4)));
  scatter(c, 6, 520, { rMin: c.mid, rMax: c.far, half: 6 }, (s, k) => terrace(c, s, k, blend(pick(c, k, 501), c.light, 0.4), 4, 6, 12));
  scatter(c, 14, 510, { rMin: c.walk * 1.15, rMax: c.near, half: 2 }, (s) =>
    frustum(c.soup, s.f, 0, 0, 0, 0.12, 0.1, 1.4, 6, shadeOf(c.earth, 0.5), s.fog));
  scatter(c, 5, 530, { rMin: c.walk * 1.3, rMax: c.near, half: 4 }, (s, k) => sailing(c, s, k, false));
  scatter(c, 60, 540, { rMin: c.walk * 1.1, rMax: c.near, half: 1 }, (s, k) => ripple(c, s, k));
  foreground(c, 40, 0);
  scatter(c, 30, 560, { rMin: 3.5, rMax: c.walk * 0.8, half: 0.5 }, (s) => joints(c, s, shadeOf(c.earth, 0.5), 0.55));
}

function coast(c: Ctx): void {
  ridges(c, c.far, 5, 2.2, shadeOf(c.earth, 0.5), 0.55, 4);
  scatter(c, 7, 20, { rMin: c.mid, rMax: c.far, half: 8 }, (s, k) => sailing(c, s, k, true));
  scatter(c, 60, 30, { rMin: c.near, rMax: c.far, half: 2 }, (s, k) => ripple(c, s, k));
}

function seine(c: Ctx): void {
  scatter(c, 26, 300, { rMin: c.walk * 1.1, rMax: c.far, half: 6 }, (s, k) => {
    // Each cluster stands on a low grassy bank sloping down to the water, with a few blades on it.
    blob(c.soup, c.ico, s.f, 0, 0.05, 0, 2.4, 0.5, 1.8, blend(c.earth, pick(c, k, 310), 0.35), s.fog, 0.3, k, c.seed);
    tree(c, s.f, 'broad', shadeOf(pick(c, k, 301), 0.65), s.fog, k);
    grass(c, s, k);
  });
  scatter(c, 4, 320, { rMin: c.near, rMax: c.mid, half: 5 }, (s, k) => sailing(c, s, k, false));
  scatter(c, 14, 330, { rMin: c.walk * 1.1, rMax: c.mid, half: 1 }, (s, k) => ripple(c, s, k));
}

function evening(c: Ctx): void {
  scatter(c, 5, 600, { rMin: c.mid, rMax: c.far, half: 6 }, (s, k) => terrace(c, s, k, blend(pick(c, k, 603), c.light, 0.35), 5, 7, 15));
  scatter(c, 60, 610, { rMin: c.near, rMax: c.mid, half: 2 }, (s, k) => ripple(c, s, k));
}

const SCENES: Record<Kind, (c: Ctx) => void> = { garden, woods, hills, street, canal, coast, seine, evening };

/** Per-title overrides, checked before anything else. */
const TITLE_KINDS: [RegExp, Kind][] = [
  [/siberian dogs in the snow/i, 'hills'],
  [/woman with a parasol/i, 'garden'],
  [/ville.d.avray/i, 'woods'],
  [/banks of the oise|flood at port|sa[oô]ne river/i, 'seine'],
  [/amsterdam street scene/i, 'street'],
  [/mountain landscape at sunset/i, 'hills'],
];

/** Kind from a single string, or null when nothing in it matches. */
function kindFrom(s: string): Kind | null {
  if (/night|twilight|dusk|evening|sunset/.test(s)) return 'evening';
  if (/\bsea\b|ocean|coast|shore|beach|harbou?r|boat|storm|sail|lake|marine|fishing|water|lighthouse|breez|wave|tide/.test(s)) return 'coast';
  if (/canal|venice|amsterdam|bruges|gondol/.test(s)) return 'canal';
  if (/seine|river/.test(s)) return 'seine';
  if (/street|rue |boulevard|avenue|paris|city|rain|umbrella|shower/.test(s)) return 'street';
  if (/forest|wood|grove|jungle|pine|trees/.test(s)) return 'woods';
  if (/hill|mountain|valley|alp|snow|dogs/.test(s)) return 'hills';
  return null;
}

/** Overrides first, then the explicit group, then the title; anything unmatched is a garden. */
function kindOf(group: string, title: string): Kind {
  const override = TITLE_KINDS.find(([re]) => re.test(title));
  if (override) return override[1];
  return kindFrom(group.toLowerCase()) ?? kindFrom(title.toLowerCase()) ?? 'garden';
}

/**
 * Builds the outdoor surroundings for a curated study. Enclosed layouts get
 * nothing: there is no outside to put a countryside in. The group and title
 * pick the scene; the palette, ground tone and haze colour it.
 */
export function buildCountryside(
  an: Analysis,
  layout: Layout,
  material: THREE.Material,
  paint: Paint,
  studyGroup: string,
  title: string,
  free: (x: number, z: number) => boolean,
  occupy: Occupy,
  small: boolean,
): CountrysideResult {
  const none: CountrysideResult = { mesh: null, motifs: [] };
  if (an.kind !== 'open' || paint.palette.length === 0) return none;
  const walk = layout.walkRadius;
  const far = Math.min(layout.shellRadius * 0.9, walk * 3.2 + 20);
  const mid = Math.min(walk * 2.1, far * 0.8);
  const near = Math.min(walk * 1.3, mid * 0.8);
  const sorted = [...paint.palette].sort((p, q) => lum(p) - lum(q));
  const lit = sorted.filter((p) => lum(p) > 0.03);
  const tones = lit.length >= 2 ? lit : sorted;
  const brightest = tones[tones.length - 1] ?? paint.groundTone;
  const c: Ctx = {
    an,
    layout,
    seed: paint.seed,
    scale: small ? 0.5 : 1,
    tones,
    earth: paint.groundTone,
    light: blend(brightest, new THREE.Color(1, 1, 1), 0.25),
    free,
    occupy,
    ico: unitIco(),
    edge: layout.edge + 0.22,
    walk,
    near,
    mid,
    far,
    dir: 0.35 + ((paint.seed % 37) / 37) * 0.9,
    soup: { pos: [], col: [], cap: small ? 20000 : 40000, haze: paint.haze },
  };
  SCENES[kindOf(studyGroup, title)](c);
  if (c.soup.pos.length === 0) return none;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(c.soup.pos, 3));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(c.soup.col, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'countryside';
  return { mesh, motifs: [] };
}

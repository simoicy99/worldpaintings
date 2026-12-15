/**
 * Countryside: outdoor surroundings for the curated NGA studies. Built in one
 * merged BufferGeometry that uses the motif material's aColor. Everything sits
 * outside the painted frustum and beyond the first 3.5 m. Near decor (tufts, beds,
 * undergrowth, young trees) lives in the 3.5 to 16 m band, biased toward the rear
 * view, and is placed only where the walk allows it. Framing (hedges, walls, stands, copses, quays, piers, street
 * fronts) stands just beyond the walk perimeter and out to the far rise. Solid
 * trunks are registered with occupy before the nav grid settles. Colours come from
 * the picture's palette, ground tone and haze, pulled toward the sunset light, so
 * distance fades toward the picture's air.
 */
import * as THREE from 'three';
import type { Analysis } from './analyse';
import { terrainHeight, type Layout } from './build';
import type { Paint } from './textures';

type V3 = [number, number, number];
type Quad = [V3, V3, V3, V3];
type Occupy = (x: number, z: number, r: number) => void;
type Kind = 'garden' | 'woods' | 'hills' | 'street' | 'canal' | 'coast' | 'seine' | 'evening';
type Species = 'olive' | 'broad' | 'fork' | 'pine';

export interface CountrysideResult {
  mesh: THREE.Mesh | null;
  /** Trunks are registered with occupy directly; nothing is reported back as a motif. */
  motifs: { x: number; z: number; radius: number; height: number }[];
}

interface Frame { x: number; y: number; z: number; c: number; s: number; }
interface Spot { x: number; z: number; r: number; a: number; fog: number; f: Frame; }
interface Soup { pos: number[]; col: number[]; cap: number; haze: THREE.Color; full: boolean; }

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
  /** Trunk occupancy, applied only once the object that owns it is placed whole. */
  pending: [number, number, number][];
}

const TAU = Math.PI * 2;
/** Olive grey and warm terracotta, mixed into palette tones to quiet cartoon colour. */
const MUTED = new THREE.Color(0.45, 0.46, 0.38);
const TERRA = new THREE.Color(0.6, 0.38, 0.27);
/** Low sun colour that the palette is pulled toward, more at dusk. */
const SUNSET = new THREE.Color(1, 0.6, 0.38);
/** Triangles reserved per building, so a whole motif is skipped rather than clipped. */
const PER_BUILDING = 600;
/** Lifts surface detail just above the sunk base of the ground. */
const LIFT = 0.18;
/** The near band in metres from the camera, where decor and young trees go. */
const NEAR_LO = 5;
const NEAR_HI = 16;
/** Leaf colours mixed into palette tones: a cool blue-green, a fresh green and a sunlit olive. */
const COOL = new THREE.Color(0.28, 0.46, 0.48);
const GREEN = new THREE.Color(0.36, 0.55, 0.3);
const OLIVE = new THREE.Color(0.5, 0.56, 0.3);
/** Straw for dry blades and seed tips, sunlight through leaves, and lily blooms. */
const STRAW = new THREE.Color(0.8, 0.72, 0.4);
const SUN = new THREE.Color(0.82, 0.84, 0.45);
const WHITE = new THREE.Color(0.94, 0.94, 0.9);
const ROSE = new THREE.Color(0.92, 0.72, 0.78);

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

/** Ground height under a point, plus the same lift the grass and flowers use. */
function groundAt(c: Ctx, x: number, z: number): number {
  return terrainHeight(c.an, c.layout, x, z) + 0.03;
}

function cross(a: V3, b: V3, c: V3): V3 {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function vcross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/**
 * One triangle, flat-shaded from its own normal and haze-faded toward the
 * picture's air. Two-sided pieces (sails, ridges, streaks, leaves) also get the
 * reversed copy, so the material's culling never removes them.
 */
function tri(s: Soup, a: V3, b: V3, c: V3, tone: THREE.Color, fog: number, two = false): void {
  if (s.pos.length >= s.cap * 9) {
    s.full = true;
    return;
  }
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

/** Prism or cone (r1 = 0) standing on (x, y, z) in the frame; trunks, pines, columns, posts. */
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

/** A tapered tube between two frame-local points: trunks, limbs, booms, stays and rope. */
function tube(s: Soup, f: Frame, a: V3, b: V3, r0: number, r1: number, sides: number, tone: THREE.Color, fog: number): void {
  const w = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  const hint: V3 = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e1 = unit(vcross(w, hint));
  const e2 = vcross(w, e1);
  const ring = (p: V3, r: number): V3[] =>
    Array.from({ length: sides }, (_, i) => {
      const t = (i / sides) * TAU;
      const u = Math.cos(t) * r, v = Math.sin(t) * r;
      return to(f, p[0] + u * e1[0] + v * e2[0], p[1] + u * e1[1] + v * e2[1], p[2] + u * e1[2] + v * e2[2]);
    });
  const lo = ring(a, r0), hi = ring(b, r1);
  const centre = to(f, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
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

/**
 * Impressionist canopy: overlapping leaf-spray patches on a crown's outer surface.
 * Patches on the sunlit top take brighter edge colours, while the underside and
 * interior run cool blue-green, olive or shaded, so the crown reads as broken light.
 */
function dabs(c: Ctx, f: Frame, x: number, y: number, z: number, rx: number, ry: number, tone: THREE.Color, fog: number, k: number, salt: number, n = 30): void {
  for (let i = 0; i < n; i += 1) {
    const th = hash(k, salt + i * 4, c.seed) * TAU;
    const el = -0.5 + 1.9 * hash(k, salt + i * 4 + 1, c.seed);
    const dx = Math.cos(el) * Math.cos(th), dy = Math.sin(el), dz = Math.cos(el) * Math.sin(th);
    const reach = 0.7 + 0.3 * hash(k, salt + i * 4 + 2, c.seed);
    const px = x + dx * rx * reach, py = y + dy * ry * reach, pz = z + dz * rx * reach;
    const w = rx * (0.14 + 0.12 * hash(k, salt + i * 4 + 3, c.seed));
    const sx = -Math.sin(th), sz = Math.cos(th);
    const tip = to(f, px + dx * rx * 0.45, py + dy * ry * 0.45, pz + dz * rx * 0.45);
    const roll = hash(k, salt + i * 4 + 4, c.seed);
    let col: THREE.Color;
    if (dy > 0.25 && roll < 0.5) col = shadeOf(blend(tone, SUN, 0.45), 1.05);
    else if (roll < 0.7) col = blend(tone, COOL, 0.5);
    else if (roll < 0.85) col = blend(tone, OLIVE, 0.5);
    else col = shadeOf(tone, 0.6 + 0.15 * roll);
    tri(c.soup, to(f, px + sx * w, py, pz + sz * w), to(f, px - sx * w, py, pz - sz * w), tip, col, fog, true);
  }
}

/** Soft dark contact patch on the terrain under a trunk or structure. */
function footprint(c: Ctx, x: number, z: number, rad: number, fog: number): void {
  const n = 10;
  const tone = shadeOf(c.earth, 0.3);
  const centre: V3 = [x, groundAt(c, x, z), z];
  const rim = Array.from({ length: n }, (_, i) => {
    const t = (i / n) * TAU;
    const px = x + Math.cos(t) * rad, pz = z + Math.sin(t) * rad;
    return [px, groundAt(c, px, pz), pz] as V3;
  });
  for (let i = 0; i < n; i += 1) tri(c.soup, centre, at(rim, i + 1), at(rim, i), tone, fog, true);
}

/**
 * A branching tree: a trunk that leans a little, three or four limbs forking off
 * at varied heights and azimuths, a twig and leaf mass at each limb's end, and a
 * crown mass on top. Irregular from every side, so it never reads as a stacked toy.
 */
function branchTree(c: Ctx, f: Frame, leaf: THREE.Color, fog: number, k: number, h: number, forks: number): void {
  if (!room(c, 640)) return;
  const s = c.soup;
  const bark = blend(shadeOf(leaf, 0.5), TERRA, 0.25);
  const lean = (hash(k, 1200, c.seed) - 0.5) * 0.5 * h;
  const top: V3 = [lean, h, lean * 0.4];
  const crown = h * (0.34 + 0.08 * hash(k, 1201, c.seed));
  tube(s, f, [0, 0, 0], top, 0.07 + 0.04 * h, 0.035 + 0.02 * h, 6, bark, fog);
  for (let j = 0; j < forks; j += 1) {
    const u = 0.35 + 0.45 * hash(k, 1210 + j, c.seed);
    const p: V3 = [top[0] * u, top[1] * u, top[2] * u];
    const phi = (j / forks) * TAU + (hash(k, 1220 + j, c.seed) - 0.5) * 0.9;
    const up = 0.35 + 0.4 * hash(k, 1230 + j, c.seed);
    const dir = unit([Math.cos(phi), up, Math.sin(phi)]);
    const len = crown * (0.6 + 0.4 * hash(k, 1240 + j, c.seed));
    const q: V3 = [p[0] + dir[0] * len, p[1] + dir[1] * len, p[2] + dir[2] * len];
    tube(s, f, p, q, 0.04 + 0.015 * h, 0.025 + 0.01 * h, 4, bark, fog);
    const tw = unit([dir[0] + (hash(k, 1250 + j, c.seed) - 0.5), dir[1] + 0.35, dir[2] + (hash(k, 1260 + j, c.seed) - 0.5)]);
    const rr = crown * (0.38 + 0.12 * hash(k, 1270 + j, c.seed));
    const tip: V3 = [q[0] + tw[0] * rr, q[1] + tw[1] * rr, q[2] + tw[2] * rr];
    tube(s, f, q, tip, 0.02 + 0.01 * h, 0.012, 4, bark, fog);
    const ftone = shadeOf(leaf, 0.85 + 0.3 * hash(k, 1280 + j, c.seed));
    blob(s, c.ico, f, tip[0], tip[1], tip[2], rr, rr * 0.8, rr, ftone, fog, 0.45, k * 13 + j, c.seed);
    dabs(c, f, tip[0], tip[1], tip[2], rr, rr * 0.8, ftone, fog, k * 13 + j, 2400, 8);
  }
  const cy = top[1] + crown * 0.2;
  const crownTone = shadeOf(leaf, 0.95);
  blob(s, c.ico, f, top[0], cy, top[2], crown * 0.85, crown * 0.55, crown * 0.85, crownTone, fog, 0.5, k + 97, c.seed);
  dabs(c, f, top[0], cy, top[2], crown * 0.85, crown * 0.55, crownTone, fog, k, 1400);
}

function tree(c: Ctx, f: Frame, sp: Species, tone0: THREE.Color, fog: number, k: number, scale = 1): void {
  const tone = blend(tone0, GREEN, 0.4);
  if (sp === 'broad' || sp === 'fork') {
    footprint(c, f.x, f.z, 0.9 * scale, fog);
    const h = (3.2 + 1.6 * hash(k, 905, c.seed)) * scale;
    if (sp === 'broad') branchTree(c, f, tone, fog, k, h, 4);
    else branchTree(c, f, tone, fog, k + 5, h * 0.85, 3);
    return;
  }
  footprint(c, f.x, f.z, 0.8 * scale, fog);
  const s = c.soup;
  const trunk = shadeOf(tone, 0.5);
  switch (sp) {
    case 'olive': {
      const crown = (x: number, y: number, z: number, rx: number, ry: number, col: THREE.Color, jag: number): void => {
        blob(s, c.ico, f, x, y, z, rx, ry, rx, col, fog, Math.min(0.6, jag + 0.12), k, c.seed);
        dabs(c, f, x, y, z, rx, ry, col, fog, k, 700 + Math.round(x * 7 + y * 13 + z * 3), 14);
      };
      frustum(s, f, 0, 0, 0, 0.2, 0.13, 2.2, 5, trunk, fog);
      crown(0, 2.5, 0, 1.5, 1.0, tone, 0.45);
      crown(0.9, 2.1, -0.5, 1.0, 0.75, shadeOf(tone, 1.1), 0.4);
      crown(-0.8, 2.2, 0.4, 0.9, 0.7, shadeOf(tone, 0.85), 0.4);
      crown(0.2, 3.1, 0.3, 0.8, 0.6, shadeOf(tone, 1.2), 0.35);
      break;
    }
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

/** Iron-railed balcony slab with a panel rail on the front face of an upper storey. */
function balconies(s: Soup, f: Frame, w: number, h: number, d: number, tone: THREE.Color, fog: number): void {
  const y = h * 0.55;
  box(s, f, 0, y, d / 2 + 0.35, w * 0.5, 0.12, 0.7, tone, fog);
  box(s, f, 0, y + 0.12, d / 2 + 0.66, w * 0.5, 0.45, 0.05, tone, fog);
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

/** Leaf and grass tone: a palette sample mixed toward a cool blue-green, a fresh green or a sunlit olive. */
function leafTone(c: Ctx, k: number, salt: number): THREE.Color {
  const t = hash(k, salt + 1, c.seed);
  return blend(pick(c, k, salt), t < 0.4 ? COOL : t < 0.75 ? GREEN : OLIVE, 0.55);
}

/** A curved, tapering blade: a ribbon of three rows that narrows to a point, with an optional straw seed tip. */
function bladeCurve(c: Ctx, x: number, y: number, z: number, ang: number, lean: number, h: number, w: number, tone: THREE.Color, fog: number, seed: THREE.Color | null): void {
  const ux = Math.cos(ang), uz = Math.sin(ang);
  const vx = -uz, vz = ux;
  const P = (t: number, side: number): V3 => {
    const off = lean * t * t;
    const wd = w * (1 - t) * side;
    return [x + ux * off + vx * wd, y + h * t, z + uz * off + vz * wd];
  };
  tri(c.soup, P(0, -1), P(0, 1), P(0.5, 1), tone, fog, true);
  tri(c.soup, P(0, -1), P(0.5, 1), P(0.5, -1), tone, fog, true);
  tri(c.soup, P(0.5, -1), P(0.5, 1), P(1, 0), tone, fog, true);
  if (seed) tri(c.soup, P(0.86, -0.5), P(0.86, 0.5), P(1.12, 0), seed, fog, true);
}

/**
 * A tuft of grass: four to five short tapered blades sweeping one way on a light curve,
 * in green, straw and shadow, some ending in a seed tip. A wildflower sometimes rises from the base.
 */
function tuft(c: Ctx, s: Spot, k: number, size = 1): void {
  const green = leafTone(c, k, 150);
  const dim = dimOf(c);
  const sweep = hash(k, 151, c.seed) * TAU;
  const n = 4 + Math.floor(hash(k, 152, c.seed) * 2);
  for (let j = 0; j < n; j += 1) {
    const ang = sweep + (hash(k, 153 + j, c.seed) - 0.5) * 1.2;
    const h = size * (0.1 + 0.14 * hash(k, 160 + j, c.seed));
    const lean = h * (0.5 + 0.6 * hash(k, 170 + j, c.seed));
    const x = s.x + (hash(k, 180 + j, c.seed) - 0.5) * 0.16 * size;
    const z = s.z + (hash(k, 190 + j, c.seed) - 0.5) * 0.16 * size;
    const roll = hash(k, 200 + j, c.seed);
    const tone = shadeOf(roll < 0.2 ? blend(green, STRAW, 0.6) : roll < 0.45 ? shadeOf(green, 0.6) : shadeOf(green, 0.9 + 0.25 * hash(k, 210 + j, c.seed)), dim);
    const seed = hash(k, 220 + j, c.seed) < 0.35 ? STRAW : null;
    bladeCurve(c, x, s.f.y + LIFT, z, ang, lean, h, 0.022 + 0.012 * hash(k, 230 + j, c.seed), tone, s.fog, seed);
  }
  if (hash(k, 240, c.seed) < 0.25) flower(c, s, k + 5);
}

/** Brightness factor for undergrowth: dark palettes get dimmer leaves, tufts and litter. */
function dimOf(c: Ctx): number {
  return clamp(0.55 + 0.6 * lum(c.light), 0.55, 1);
}

/**
 * Leaf litter: a few narrow, short strokes on the ground around the same rim samples
 * as before, each grounded at its own point and shaded near the ground tone, some
 * a little lighter and some darker. No filled fans, kept clear of the frame.
 */
function sheen(c: Ctx, s: Spot, k: number, rad: number): void {
  if (!openSpot(c, s.x, s.z)) return;
  const dim = dimOf(c);
  const litter = blend(c.earth, leafTone(c, k, 1500), 0.2);
  const n = 8;
  for (let i = 0; i < n; i += 1) {
    if (hash(k, 1530 + i, c.seed) > 0.5) continue;
    const t = (i / n) * TAU;
    const r = rad * (0.55 + 0.6 * hash(k, 1510 + i, c.seed));
    const px = s.x + Math.cos(t) * r, pz = s.z + Math.sin(t) * r;
    if (!openSpot(c, px, pz)) continue;
    const len = 0.22 + 0.2 * hash(k, 1540 + i, c.seed);
    const wid = 0.03 + 0.02 * hash(k, 1550 + i, c.seed);
    const ang = c.dir + (hash(k, 1560 + i, c.seed) - 0.5) * 1.4;
    const shade = dim * (0.62 + 0.5 * hash(k, 1570 + i, c.seed));
    streak(c, spotAt(c, px, pz), shadeOf(litter, shade), len, wid, ang);
  }
}

/** Water lilies: flat green pads on the open water, some carrying a white or rose bloom. */
function lilies(c: Ctx, s: Spot, k: number): void {
  const n = 3 + Math.floor(hash(k, 1960, c.seed) * 3);
  for (let j = 0; j < n; j += 1) {
    const a = hash(k, 1961 + j * 3, c.seed) * TAU;
    const d = 0.2 + 1.1 * hash(k, 1962 + j * 3, c.seed);
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (!openSpot(c, x, z)) continue;
    const y = groundAt(c, x, z);
    const r = 0.14 + 0.1 * hash(k, 1963 + j * 3, c.seed);
    const pad = shadeOf(leafTone(c, k + j, 1964), 0.9);
    const m = 8;
    const rim = Array.from({ length: m }, (_, i) => {
      const t = (i / m) * TAU;
      return [x + Math.cos(t) * r, y, z + Math.sin(t) * r] as V3;
    });
    const hub: V3 = [x, y, z];
    for (let i = 0; i < m; i += 1) tri(c.soup, hub, at(rim, i + 1), at(rim, i), pad, s.fog, true);
    if (hash(k, 1965 + j, c.seed) < 0.6) {
      const bloom = hash(k, 1966 + j, c.seed) < 0.5 ? WHITE : ROSE;
      const centre: V3 = [x, y + 0.03, z];
      const q0 = hash(k, 1967 + j, c.seed) * TAU;
      for (let q = 0; q < 4; q += 1) {
        const t = q0 + (q / 4) * TAU;
        const petal = (dt: number): V3 => [x + Math.cos(t + dt) * 0.09, y + 0.03, z + Math.sin(t + dt) * 0.09];
        tri(c.soup, centre, petal(-0.3), petal(0.3), bloom, s.fog, true);
      }
    }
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

/** Mossy earthy green that ferns are pulled toward, so they never read as pale or white. */
const MOSS = new THREE.Color(0.28, 0.36, 0.2);

/**
 * A fern: six to eight short arching fronds. Each frond is a thin, bent stem that
 * rises and tips down at its end, with opposing small leaflets along it.
 */
function fern(c: Ctx, s: Spot, k: number): void {
  const dim = dimOf(c);
  const base = blend(shadeOf(pick(c, k, 240), 0.7), MOSS, 0.7);
  const n = 6 + Math.floor(hash(k, 250, c.seed) * 3);
  const y0 = s.f.y + LIFT;
  for (let j = 0; j < n; j += 1) {
    const ang = (j / n) * TAU + (hash(k, 241 + j, c.seed) - 0.5) * 0.6;
    const ux = Math.cos(ang), uz = Math.sin(ang);
    const reach = 0.36 + 0.12 * hash(k, 260 + j, c.seed);
    const lift = 0.3 + 0.08 * hash(k, 270 + j, c.seed);
    const frond = shadeOf(base, (0.85 + 0.25 * hash(k, 280 + j, c.seed)) * dim);
    // Stem height 1.8t - 1.2t^2 rises to a peak near t = 0.75, then bends down to the tip.
    const stem = [0, 1, 2, 3].map((i): V3 => {
      const t = i / 3;
      return [s.x + ux * reach * t, y0 + lift * (1.8 * t - 1.2 * t * t), s.z + uz * reach * t];
    });
    const sx = -uz, sz = ux;
    const across = (p: V3, d: number): V3 => [p[0] + sx * d, p[1], p[2] + sz * d];
    for (let i = 0; i < 3; i += 1) {
      const a = at(stem, i), b = at(stem, i + 1);
      const wa = 0.018 * (1 - 0.6 * (i / 3)), wb = 0.018 * (1 - 0.6 * ((i + 1) / 3));
      tri(c.soup, across(a, -wa), across(a, wa), across(b, wb), frond, s.fog, true);
      tri(c.soup, across(a, -wa), across(b, wb), across(b, -wb), frond, s.fog, true);
    }
    for (let i = 1; i <= 3; i += 1) {
      const p = at(stem, i);
      const t = unit([at(stem, i + 1)[0] - at(stem, i - 1)[0], at(stem, i + 1)[1] - at(stem, i - 1)[1], at(stem, i + 1)[2] - at(stem, i - 1)[2]]);
      const len = 0.11 * (1 - 0.45 * (i / 3));
      const b1: V3 = [p[0] - t[0] * 0.012, p[1] - t[1] * 0.012, p[2] - t[2] * 0.012];
      const b2: V3 = [p[0] + t[0] * 0.012, p[1] + t[1] * 0.012, p[2] + t[2] * 0.012];
      for (const side of [-1, 1]) {
        const d = unit([sx * side * 0.9 + t[0] * 0.5, -0.35 + t[1] * 0.5, sz * side * 0.9 + t[2] * 0.5]);
        const tip: V3 = [p[0] + d[0] * len, p[1] + d[1] * len, p[2] + d[2] * len];
        tri(c.soup, b1, b2, tip, shadeOf(frond, 1.05), s.fog, true);
      }
    }
  }
}

/** Ripple streak on water: broken, thin, angled slightly, at a distance-scaled length. */
function ripple(c: Ctx, s: Spot, k: number): void {
  const len = (1 + s.r * 0.05) * (0.6 + 0.8 * hash(k, 81, c.seed));
  const wid = 0.04 + s.r * 0.004;
  const tone = hash(k, 83, c.seed) < 0.5 ? c.light : pick(c, k, 84);
  streak(c, s, tone, len, wid, (hash(k, 82, c.seed) - 0.5) * 0.4);
}

/** A small tapered hull: many-sided U section, raised prow, wood gunwale, thwart; a mast, mainsail, boom and forestay only when rigged. */
function sailing(c: Ctx, s: Spot, k: number, sail: boolean, slim = false): void {
  const m = Math.min(1 + s.r / 40, 1.5);
  const hull = shadeOf(c.earth, 0.4);
  const wood = shadeOf(c.earth, 1.3);
  const L = 3.0 * m, Wd = 0.9 * m * (slim ? 0.7 : 1), Hh = 0.45 * m;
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
  // Rig: the mast steps in the hull, the boom runs aft from the mast to the mainsail clew,
  // and the forestay runs forward from the mast head to the bow. Every spar meets the mast.
  const foot = 0.7 * m, top = 3.2 * m;
  const boomEnd: V3 = [-1.4 * m, foot, 0];
  const bow: V3 = [1.45 * m, 0.6 * m, 0];
  frustum(c.soup, s.f, 0, 0.3 * m, 0, 0.05 * m, 0.03 * m, top - 0.3 * m, 4, hull, s.fog);
  tube(c.soup, s.f, [0, foot, 0], boomEnd, 0.03 * m, 0.03 * m, 4, wood, s.fog);
  tri(c.soup, to(s.f, 0, foot, 0), to(s.f, 0, top, 0), to(s.f, boomEnd[0], boomEnd[1], boomEnd[2]), c.light, s.fog, true);
  tube(c.soup, s.f, [0, top, 0], bow, 0.02 * m, 0.02 * m, 3, wood, s.fog);
  if (hash(k, 180, c.seed) < 0.6) {
    tri(c.soup, to(s.f, 0, top, 0), to(s.f, bow[0], bow[1], bow[2]), to(s.f, 0, 0.8 * m, 0), shadeOf(c.light, 0.95), s.fog, true);
  }
}

/** Ripples scattered around a spot on the water, each kept clear of the frame. */
function rippleCluster(c: Ctx, s: Spot, k: number, n: number): void {
  for (let j = 0; j < n; j += 1) {
    const a = hash(k, 2000 + j * 3, c.seed) * TAU;
    const d = 0.5 + 3 * hash(k, 2001 + j * 3, c.seed);
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (openSpot(c, x, z)) ripple(c, spotAt(c, x, z), k * 17 + j);
  }
}

/** Walls and windows of a waterfront or street house, facing the observer. */
/** One complete building: muted walls, muted roof, cornice, windows, balconies and sometimes a portico. */
function building(c: Ctx, f: Frame, k: number, w: number, h: number, d: number, front: THREE.Color, fog: number): void {
  if (!room(c, PER_BUILDING)) return;
  const body = blend(front, MUTED, 0.22);
  const roof = blend(shadeOf(pick(c, k, 403), 0.5), MUTED, 0.3);
  footprint(c, f.x, f.z, Math.max(w, d) * 0.6, fog);
  house(c.soup, f, w, h, d, body, roof, fog);
  box(c.soup, f, 0, h - 0.1, 0, w + 0.45, 0.3, d + 0.45, shadeOf(body, 1.15), fog);
  windows(c.soup, f, w, h, d, shadeOf(body, 0.6), c.light, fog);
  if (h > 6.5) balconies(c.soup, f, w, h, d, shadeOf(body, 0.8), fog);
  if (hash(k, 405, c.seed) < 0.35) portico(c.soup, f, w, d, blend(body, c.light, 0.3), fog);
}

function room(c: Ctx, tris: number): boolean {
  return c.soup.pos.length + tris * 9 <= c.soup.cap * 9;
}

function facade(c: Ctx, s: Spot, k: number, front: THREE.Color): void {
  building(c, s.f, k, 5 + 3 * hash(k, 401, c.seed), 7 + 5 * hash(k, 402, c.seed), 3.6, front, s.fog);
}

/** A contiguous row of smaller neighbours along the street front, with varied rooflines; each is placed whole or not at all. */
function terrace(c: Ctx, s: Spot, k: number, front: THREE.Color, n: number, lo: number, hi: number): void {
  let edge = -n * 2.3;
  for (let i = 0; i < n; i += 1) {
    const w = 3.2 + 2.4 * hash(k, 700 + i, c.seed);
    const h = lo + (hi - lo) * hash(k, 710 + i, c.seed);
    const p = to(s.f, edge + w / 2, 0, 0);
    edge += w + 0.15;
    if (!room(c, PER_BUILDING)) return;
    building(c, onGround(c, p[0], p[2], -s.a), k * 7 + i, w, h, 3.2, front, s.fog);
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
    if (s.pos.length >= s.cap * 9) {
      s.full = true;
      return;
    }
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
  /** Centres the arc on the rear view (angle PI), with this half-width in radians. */
  rear?: number;
}

/** Haze fraction for a distance, so far scenery fades toward the picture's air. */
function fogAt(c: Ctx, r: number): number {
  return clamp((r - c.walk) / Math.max(1, c.far - c.walk), 0, 1) * 0.85;
}

/** A spot outside the frame (|angle| beyond the edge plus its half-width), kept clear of the walk unless free. */
function spot(c: Ctx, k: number, salt: number, args: SpotArgs): Spot | null {
  const u = hash(k, salt, c.seed) * 2 - 1;
  const raw = args.rear !== undefined ? Math.PI + u * args.rear : u * (args.aMax ?? Math.PI);
  const a = Math.atan2(Math.sin(raw), Math.cos(raw));
  const r = args.rMin + hash(k, salt + 1, c.seed) * (Math.max(args.rMax, args.rMin + 1) - args.rMin);
  if (r < 3.5 || Math.abs(a) < c.edge + args.half / r) return null;
  const x = Math.sin(a) * r, z = -Math.cos(a) * r;
  const inWalk = Math.hypot(x - c.layout.walkCentre[0], z - c.layout.walkCentre[1]) < c.walk;
  if (inWalk && !c.free(x, z)) return null;
  return { x, z, r, a, fog: fogAt(c, r), f: onGround(c, x, z, -a) };
}

/** A spot at a known ground point, for placing and decorating objects around a spot. */
function spotAt(c: Ctx, x: number, z: number): Spot {
  const r = Math.hypot(x, z);
  const a = Math.atan2(x, -z);
  return { x, z, r, a, fog: fogAt(c, r), f: onGround(c, x, z, -a) };
}

/** True for a point outside the painted frustum and clear of the first 3.5 m. */
function clearOf(c: Ctx, x: number, z: number): boolean {
  return Math.hypot(x, z) >= 3.5 && Math.abs(Math.atan2(x, -z)) >= c.edge;
}

/** Clear of the frame and the first 3.5 m, and inside the walk only where the nav grid says it can stand. */
function openSpot(c: Ctx, x: number, z: number): boolean {
  if (!clearOf(c, x, z)) return false;
  const inWalk = Math.hypot(x - c.layout.walkCentre[0], z - c.layout.walkCentre[1]) < c.walk;
  return !inWalk || c.free(x, z);
}

/**
 * Places whole objects. An object that runs past the triangle budget is removed
 * entirely, with its trunks, so nothing is clipped and no invisible trunk is left.
 */
function scatter(c: Ctx, count: number, salt: number, args: SpotArgs, make: (s: Spot, k: number) => void): void {
  const want = Math.max(1, Math.round(count * c.scale));
  const soup = c.soup;
  let placed = 0;
  for (let k = 0; k < want * 8 && placed < want; k += 1) {
    const s = spot(c, k, salt, args);
    if (!s) continue;
    const mark = soup.pos.length, pend = c.pending.length;
    soup.full = false;
    make(s, k);
    if (soup.full) {
      soup.pos.length = mark;
      soup.col.length = mark;
      c.pending.length = pend;
      soup.full = false;
      continue;
    }
    for (const [x, z, r] of c.pending.splice(pend)) c.occupy(x, z, r);
    placed += 1;
  }
}

/** Solid trunks inside the walk ring are registered before the nav grid settles. */
function plant(c: Ctx, s: Spot, radius: number): void {
  if (s.r >= c.walk * 1.15) return;
  c.pending.push([s.x, s.z, radius]);
}

/** Undergrowth: a broad sheen of colour that groups loose tufts, each kept clear of the frame. */
function drift(c: Ctx, s: Spot, k: number, rad: number, n: number): void {
  sheen(c, s, k, rad * 1.2);
  for (let j = 0; j < n; j += 1) {
    const a = hash(k, 1410 + j * 4, c.seed) * TAU;
    const d = rad * Math.sqrt(hash(k, 1411 + j * 4, c.seed));
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (!openSpot(c, x, z)) continue;
    tuft(c, spotAt(c, x, z), k * 3 + j, 1 + 0.5 * hash(k, 1412 + j * 4, c.seed));
  }
}

/** A flower bed: blooms on crooked stems in a loose oval, with undergrowth at the edge. */
function bed(c: Ctx, s: Spot, k: number, rad: number, n: number): void {
  for (let j = 0; j < n; j += 1) {
    const a = hash(k, 1500 + j * 3, c.seed) * TAU;
    const d = rad * Math.sqrt(hash(k, 1501 + j * 3, c.seed));
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (openSpot(c, x, z)) flower(c, spotAt(c, x, z), k * 31 + j);
  }
  drift(c, s, k + 7, rad, 6);
}

/** A clipped hedge along the frame's x axis: a dark body with lumpy leaf masses along the top. */
function hedge(c: Ctx, f: Frame, len: number, h: number, tone: THREE.Color, fog: number, k: number): void {
  if (!room(c, 420)) return;
  const s = c.soup;
  box(s, f, 0, 0.05, 0, len, h * 0.8, 0.8, shadeOf(tone, 0.7), fog);
  const n = Math.max(2, Math.round(len / 1.3));
  for (let j = 0; j < n; j += 1) {
    const x = -len / 2 + ((j + 0.5) * len) / n;
    blob(s, c.ico, f, x, h * 0.8, 0, 0.7, 0.5, 0.6, shadeOf(tone, 0.9 + 0.3 * hash(k, 1300 + j, c.seed)), fog, 0.35, k + j, c.seed);
  }
}

/** A stone garden wall along the frame's x axis, with a gate gap and a lighter coping. */
function wall(c: Ctx, f: Frame, len: number, h: number, tone: THREE.Color, fog: number): void {
  const stone = blend(tone, c.light, 0.25);
  const gate = 0.7;
  const seg = (len - gate) / 2;
  for (const sx of [-1, 1]) {
    const x = sx * (gate / 2 + seg / 2);
    box(c.soup, f, x, 0, 0, seg, h, 0.4, tone, fog);
    box(c.soup, f, x, h, 0, seg + 0.1, 0.14, 0.6, stone, fog);
  }
}

/** A post-and-rail garden fence along the frame's x axis. */
function fence(c: Ctx, f: Frame, len: number, tone: THREE.Color, fog: number): void {
  const n = Math.max(2, Math.round(len / 1.5));
  for (let j = 0; j <= n; j += 1) box(c.soup, f, -len / 2 + (j * len) / n, 0, 0, 0.1, 1.2, 0.1, tone, fog);
  box(c.soup, f, 0, 0.35, 0, len, 0.07, 0.05, tone, fog);
  box(c.soup, f, 0, 0.8, 0, len, 0.07, 0.05, tone, fog);
}

/** A short stone quay along the shore, with iron-ringed mooring posts along its outer edge. */
function quay(c: Ctx, s: Spot, k: number): void {
  const stone = blend(shadeOf(c.earth, 1.25), c.light, 0.2);
  const len = 5 + 3 * hash(k, 1900, c.seed);
  box(c.soup, s.f, 0, 0, 0, len, 0.35, 1.2, stone, s.fog);
  for (let j = 0; j < 3; j += 1) {
    const x = -len / 2 + 0.6 + (j * (len - 1.2)) / 2;
    frustum(c.soup, s.f, x, 0.35, -0.6, 0.07, 0.06, 0.8, 5, shadeOf(c.earth, 0.5), s.fog);
  }
  // Reed clumps on the water side at both ends, so the quay has growth of its own.
  for (const px of [-len / 2 + 0.3, len / 2 - 0.3]) {
    const p = to(s.f, px, 0, 1.4);
    const edge = spotAt(c, p[0], p[2]);
    if (openSpot(c, edge.x, edge.z)) tuft(c, edge, k + (px > 0 ? 1 : 2), 2.4);
  }
}

/**
 * A timber pier running out from the shore on four piles, with a small boat moored
 * alongside on a rope from its bollard. The boat lies parallel to the pier.
 */
function pier(c: Ctx, s: Spot, k: number): void {
  const wood = shadeOf(c.earth, 1.3);
  const rope = shadeOf(c.earth, 0.4);
  box(c.soup, s.f, 0, 0.3, -2.2, 1, 0.14, 4.4, wood, s.fog);
  for (const pz of [-1.2, -3.2]) {
    for (const px of [-0.4, 0.4]) frustum(c.soup, s.f, px, -0.6, pz, 0.07, 0.06, 1.0, 5, wood, s.fog);
  }
  frustum(c.soup, s.f, 0.7, 0.44, -4.2, 0.07, 0.06, 0.8, 5, wood, s.fog);
  const bx = to(s.f, 2.0, 0, -4.0);
  if (!openSpot(c, bx[0], bx[2])) return;
  const sp = spotAt(c, bx[0], bx[2]);
  const boat: Spot = { x: sp.x, z: sp.z, r: sp.r, a: sp.a, fog: sp.fog, f: frame(sp.x, s.f.y, sp.z, -s.a + Math.PI / 2) };
  sailing(c, boat, k, false);
  tube(c.soup, s.f, [0.7, 1.0, -4.2], [1.1, 0.45, -4.2], 0.012, 0.012, 3, rope, s.fog);
}

/** A slim iron street lamp with a lit lantern, standing on a small footprint. */
function lamp(c: Ctx, s: Spot, k: number): void {
  frustum(c.soup, s.f, 0, 0, 0, 0.05, 0.04, 3.4, 5, shadeOf(c.earth, 0.4), s.fog);
  box(c.soup, s.f, 0, 3.4, 0, 0.3, 0.35, 0.3, blend(c.light, pick(c, k, 475), 0.3), s.fog);
  footprint(c, s.x, s.z, 0.3, s.fog);
  plant(c, s, 0.06);
}

/** A rock outcrop: a few grey lumps half sunk in the slope, lit from above. */
function outcrop(c: Ctx, s: Spot, k: number): void {
  const rock = blend(shadeOf(c.earth, 0.9), MUTED, 0.3);
  const n = 2 + Math.floor(hash(k, 1800, c.seed) * 3);
  for (let j = 0; j < n; j += 1) {
    const ox = (hash(k, 1801 + j * 3, c.seed) - 0.5) * 4;
    const oz = (hash(k, 1802 + j * 3, c.seed) - 0.5) * 3;
    const r = 0.6 + 0.9 * hash(k, 1803 + j * 3, c.seed);
    blob(c.soup, c.ico, s.f, ox, 0, oz, r, r * 0.6, r * 0.9, shadeOf(rock, 0.85 + 0.3 * hash(k, 1804 + j, c.seed)), s.fog, 0.5, k + j, c.seed);
  }
}

/** A woodland stand from ground to canopy: overlapping trees of varied height, saplings, and undergrowth at their feet. */
function stand(c: Ctx, s: Spot, k: number, count: number): void {
  for (let j = 0; j < count; j += 1) {
    const a = hash(k, 1600 + j * 3, c.seed) * TAU;
    const d = 0.5 + 3 * hash(k, 1601 + j * 3, c.seed);
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (!openSpot(c, x, z)) continue;
    const sp = spotAt(c, x, z);
    const sort: Species = hash(k, 1602 + j * 3, c.seed) < 0.25 ? 'pine' : 'broad';
    tree(c, sp.f, sort, shadeOf(pick(c, k + j, 1603), 0.65), sp.fog, k * 7 + j, 0.7 + 0.6 * hash(k, 1604 + j * 3, c.seed));
    plant(c, sp, 0.3);
    const yx = x + 1.1, yz = z - 0.8;
    if (openSpot(c, yx, yz)) sapling(c, spotAt(c, yx, yz), k + 40 + j);
    drift(c, sp, k * 5 + j, 1.4, 6);
  }
}

/** A small copse on a slope: a few pines and fork trees close together, undergrowth at their feet. */
function copse(c: Ctx, s: Spot, k: number): void {
  const n = 3 + Math.floor(hash(k, 1700, c.seed) * 3);
  for (let j = 0; j < n; j += 1) {
    const a = hash(k, 1701 + j * 3, c.seed) * TAU;
    const d = 1 + 3 * hash(k, 1702 + j * 3, c.seed);
    const x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
    if (!openSpot(c, x, z)) continue;
    const sp = spotAt(c, x, z);
    const sort: Species = j % 2 ? 'pine' : 'fork';
    tree(c, sp.f, sort, shadeOf(pick(c, k, 1703 + j), 0.7), sp.fog, k * 5 + j, 0.8 + 0.4 * hash(k, 1704 + j, c.seed));
    plant(c, sp, 0.3);
  }
  drift(c, s, k + 2, 3, 8);
}

/** A young tree with a thin, branching frame, registered as a trunk when it stands in the walk. */
function sapling(c: Ctx, s: Spot, k: number): void {
  branchTree(c, s.f, pick(c, k, 920), s.fog, k, 1.8 + 0.5 * hash(k, 921, c.seed), 3);
  footprint(c, s.x, s.z, 0.35, s.fog);
  plant(c, s, 0.1);
}

/** Grass and blooms inside the walk, kept clear of the first few metres. */
function foreground(c: Ctx, grassN: number, flowerN: number): void {
  const reach = Math.max(c.walk * 0.9, NEAR_LO + 1);
  scatter(c, grassN, 100, { rMin: 3.5, rMax: reach, half: 0.5, rear: 1.2 }, (s, k) => tuft(c, s, k));
  scatter(c, flowerN, 140, { rMin: 3.5, rMax: reach, half: 0.5, rear: 1.2 }, (s, k) => flower(c, s, k));
  scatter(c, Math.ceil(grassN / 8), 105, { rMin: 3.5, rMax: reach, half: 0.5, rear: 1.5 }, (s, k) => sheen(c, s, k, 1.4));
}

function garden(c: Ctx): void {
  ridges(c, c.near, 4, 1.4, shadeOf(c.earth, 1.1), 0.2, 1);
  ridges(c, c.mid, 8, 2.2, shadeOf(c.earth, 0.9), 0.5, 2);
  ridges(c, c.far, 15, 3.1, blend(c.earth, c.light, 0.3), 0.8, 3);
  foreground(c, 160, 40);
  // Olive groves: loose clusters of four to six trees beyond the walk.
  scatter(c, 6, 10, { rMin: c.walk * 1.05, rMax: c.mid, half: 3 }, (s, k) => {
    const n = 4 + Math.floor(hash(k, 60, c.seed) * 3);
    for (let j = 0; j < n; j += 1) {
      const x = s.x + (hash(k, 61 + j, c.seed) - 0.5) * 9, z = s.z + (hash(k, 80 + j, c.seed) - 0.5) * 9;
      if (!openSpot(c, x, z)) continue;
      const sp = spotAt(c, x, z);
      tree(c, sp.f, 'olive', pick(c, k + j, 70), sp.fog, k + j);
    }
  });
  // Branching broad and fork trees in small groups, the middle ground of the garden.
  scatter(c, 6, 20, { rMin: c.walk * 1.05, rMax: c.mid, half: 3 }, (s, k) => {
    const n = 2 + Math.floor(hash(k, 21, c.seed) * 2);
    for (let j = 0; j < n; j += 1) {
      const x = s.x + (hash(k, 22 + j, c.seed) - 0.5) * 7, z = s.z + (hash(k, 30 + j, c.seed) - 0.5) * 7;
      if (!openSpot(c, x, z)) continue;
      const sp = spotAt(c, x, z);
      const sort: Species = hash(k, 40 + j, c.seed) < 0.5 ? 'broad' : 'fork';
      tree(c, sp.f, sort, shadeOf(pick(c, k + j, 41), 0.8), sp.fog, k * 3 + j, 0.9 + 0.3 * hash(k, 50 + j, c.seed));
      plant(c, sp, 0.3);
    }
  });
  // Clipped hedges, a garden wall and a post-and-rail fence along the walk's outer edge.
  scatter(c, 4, 800, { rMin: c.walk * 1.03, rMax: c.walk * 1.6, half: 4 }, (s, k) =>
    hedge(c, s.f, 4 + 3 * hash(k, 801, c.seed), 1.0 + 0.5 * hash(k, 802, c.seed), blend(pick(c, k, 803), MUTED, 0.25), s.fog, k));
  scatter(c, 2, 820, { rMin: c.walk * 1.03, rMax: c.walk * 1.6, half: 4 }, (s, k) =>
    wall(c, s.f, 5 + 3 * hash(k, 821, c.seed), 0.9 + 0.3 * hash(k, 823, c.seed), blend(c.light, pick(c, k, 822), 0.4), s.fog));
  scatter(c, 2, 840, { rMin: c.walk * 1.03, rMax: c.mid, half: 4 }, (s, k) =>
    fence(c, s.f, 5 + 4 * hash(k, 841, c.seed), shadeOf(c.earth, 0.7), s.fog));
  // Inside the near band: beds of blooms, dense undergrowth at the feet, and young trees.
  scatter(c, 8, 140, { rMin: NEAR_LO, rMax: NEAR_HI, half: 0.5, rear: 1.2 }, (s, k) => bed(c, s, k, 1.5, 7));
  scatter(c, 10, 100, { rMin: NEAR_LO, rMax: NEAR_HI, half: 0.5, rear: 1.2 }, (s, k) => drift(c, s, k, 1, 12));
  scatter(c, 4, 900, { rMin: NEAR_LO, rMax: NEAR_HI, half: 1, rear: 1.2 }, (s, k) => sapling(c, s, k));
  // Farmhouses with chimneys on the far rise.
  scatter(c, 3, 700, { rMin: c.far * 0.5, rMax: c.far * 0.85, half: 10 }, (s, k) => {
    footprint(c, s.f.x, s.f.z, 3.6, s.fog);
    house(c.soup, s.f, 6, 3.2, 4.5, blend(c.light, c.earth, 0.1), shadeOf(pick(c, k, 710), 0.6), s.fog);
  });
}

function woods(c: Ctx): void {
  ridges(c, c.mid, 10, 2.5, shadeOf(c.earth, 0.5), 0.5, 5);
  ridges(c, c.far, 16, 3, shadeOf(c.earth, 0.7), 0.85, 6);
  foreground(c, 70, 10);
  // Stands on both sides from ground to canopy, beyond the walk.
  scatter(c, 5, 200, { rMin: c.walk * 1.02, rMax: c.mid, half: 4 }, (s, k) => stand(c, s, k, 3 + Math.floor(hash(k, 201, c.seed) * 2)));
  // Young trees and undergrowth in the near band, where the walk can reach.
  scatter(c, 8, 230, { rMin: NEAR_LO, rMax: NEAR_HI, half: 1, rear: 1.2 }, (s, k) => sapling(c, s, k));
  scatter(c, 16, 240, { rMin: NEAR_LO, rMax: NEAR_HI, half: 0.6, rear: 1.2 }, (s, k) => drift(c, s, k, 1.3, 14));
  scatter(c, 40, 250, { rMin: 3.5, rMax: c.walk * 0.9, half: 0.5 }, (s, k) => fern(c, s, k));
}

function hills(c: Ctx): void {
  ridges(c, c.near, 9, 4, shadeOf(c.earth, 1.05), 0.2, 7);
  ridges(c, c.mid, 18, 5, shadeOf(c.earth, 0.7), 0.5, 8);
  ridges(c, c.far, 30, 6, blend(c.earth, c.light, 0.45), 0.8, 9);
  foreground(c, 120, 20);
  // Rock outcrops on the slopes beyond the walk.
  scatter(c, 9, 1000, { rMin: c.walk * 1.02, rMax: c.mid, half: 3 }, (s, k) => outcrop(c, s, k));
  // Copses of pines and fork trees on the flanks.
  scatter(c, 6, 300, { rMin: c.walk * 1.02, rMax: c.mid, half: 3 }, (s, k) => copse(c, s, k));
  // Evergreens framing the valley just beyond the frame edges.
  scatter(c, 14, 310, { rMin: c.near, rMax: c.mid, half: 3, aMax: c.edge + 0.9 }, (s, k) =>
    tree(c, s.f, 'pine', shadeOf(pick(c, k, 301), 0.7), s.fog, k));
  scatter(c, 10, 1100, { rMin: NEAR_LO, rMax: NEAR_HI, half: 0.6, rear: 1.2 }, (s, k) => drift(c, s, k, 1.1, 12));
}

function street(c: Ctx): void {
  scatter(c, 8, 400, { rMin: c.near, rMax: c.mid, half: 5 }, (s, k) => facade(c, s, k, blend(c.light, pick(c, k, 406), 0.3)));
  scatter(c, 6, 450, { rMin: c.mid, rMax: c.far, half: 6 }, (s, k) => terrace(c, s, k, blend(c.light, pick(c, k, 406), 0.3), 4, 6, 12));
  // Low boundary walls along the pavement in front of the frontages.
  scatter(c, 4, 480, { rMin: c.walk * 1.05, rMax: c.near, half: 4 }, (s, k) =>
    wall(c, s.f, 8, 1.1, blend(c.light, pick(c, k, 486), 0.3), s.fog));
  // Dark tree-lined verge, registered as solid trunks where they stand in the walk.
  scatter(c, 10, 420, { rMin: c.walk * 1.1, rMax: c.near, half: 3 }, (s, k) => {
    tree(c, s.f, 'broad', shadeOf(pick(c, k, 421), 0.7), s.fog, k);
    plant(c, s, 0.3);
  });
  // Iron lamp posts along the kerb.
  scatter(c, 7, 470, { rMin: c.walk * 1.05, rMax: c.near, half: 1 }, (s, k) => lamp(c, s, k));
  // Paving slabs with cobble joints inside the near band.
  scatter(c, 24, 430, { rMin: NEAR_LO, rMax: NEAR_HI, half: 0.5 }, (s, k) => {
    const slab = blend(c.light, shadeOf(c.earth, 0.6), 0.4 + 0.3 * hash(k, 431, c.seed));
    streak(c, s, slab, 1.6 + hash(k, 432, c.seed), 1.1, c.dir + hash(k, 433, c.seed) * 0.3);
    joints(c, s, shadeOf(c.earth, 0.5), 0.55);
  });
}

function canal(c: Ctx): void {
  scatter(c, 6, 500, { rMin: c.near, rMax: c.mid, half: 5 }, (s, k) => facade(c, s, k, blend(pick(c, k, 501), c.light, 0.4)));
  scatter(c, 6, 520, { rMin: c.mid, rMax: c.far, half: 6 }, (s, k) => terrace(c, s, k, blend(pick(c, k, 501), c.light, 0.4), 4, 6, 12));
  ridges(c, c.far, 4, 2, shadeOf(c.earth, 0.6), 0.6, 50);
  // Quays with mooring posts along the water, and timber piers with moored boats.
  scatter(c, 5, 510, { rMin: c.walk * 1.05, rMax: c.mid, half: 4 }, (s, k) => quay(c, s, k));
  scatter(c, 3, 515, { rMin: c.walk * 1.1, rMax: c.mid, half: 4 }, (s, k) => pier(c, s, k));
  // Rigged sailing boats on the open water beyond the piers.
  scatter(c, 3, 530, { rMin: c.walk * 1.3, rMax: c.near, half: 4 }, (s, k) => sailing(c, s, k, true));
  scatter(c, 6, 540, { rMin: c.walk * 1.1, rMax: c.near, half: 1 }, (s, k) => rippleCluster(c, s, k, 5));
  scatter(c, 40, 541, { rMin: c.walk * 1.1, rMax: c.near, half: 1 }, (s, k) => ripple(c, s, k));
  scatter(c, 30, 560, { rMin: NEAR_LO, rMax: c.walk * 0.8, half: 0.5 }, (s) => joints(c, s, shadeOf(c.earth, 0.5), 0.55));
  shore(c);
}

function coast(c: Ctx): void {
  ridges(c, c.far, 5, 2.2, shadeOf(c.earth, 0.5), 0.55, 4);
  // A low headland beyond the shore.
  ridges(c, c.mid, 3, 1.6, shadeOf(c.earth, 0.6), 0.6, 12);
  // Rocky shore with outcrops, quays and mooring posts.
  scatter(c, 5, 15, { rMin: c.walk * 1.05, rMax: c.mid, half: 4 }, (s, k) => outcrop(c, s, k));
  scatter(c, 3, 25, { rMin: c.walk * 1.05, rMax: c.mid, half: 4 }, (s, k) => quay(c, s, k));
  scatter(c, 2, 35, { rMin: c.walk * 1.2, rMax: c.mid, half: 4 }, (s, k) => pier(c, s, k));
  scatter(c, 7, 20, { rMin: c.mid, rMax: c.far, half: 8 }, (s, k) => sailing(c, s, k, true));
  scatter(c, 6, 40, { rMin: c.walk * 1.1, rMax: c.far, half: 2 }, (s, k) => rippleCluster(c, s, k, 6));
  scatter(c, 60, 30, { rMin: c.near, rMax: c.far, half: 2 }, (s, k) => ripple(c, s, k));
  shore(c);
}

function seine(c: Ctx): void {
  ridges(c, c.far, 6, 2, shadeOf(c.earth, 0.6), 0.6, 40);
  // Grassy banks with broad trees, a grass lip at the water and undergrowth on the bank.
  scatter(c, 22, 300, { rMin: c.walk * 1.1, rMax: c.far, half: 6 }, (s, k) => {
    blob(c.soup, c.ico, s.f, 0, 0.05, 0, 2.4, 0.5, 1.8, blend(c.earth, pick(c, k, 310), 0.35), s.fog, 0.3, k, c.seed);
    tree(c, s.f, 'broad', shadeOf(pick(c, k, 301), 0.65), s.fog, k);
    tuft(c, s, k);
    drift(c, s, k + 3, 1.6, 8);
  });
  // A row of tall fork trees along the mid bank, set tangential to the arc.
  scatter(c, 2, 320, { rMin: c.mid * 0.95, rMax: c.mid * 1.05, half: 16 }, (s, k) => {
    for (let j = 0; j < 6; j += 1) {
      const t = (j - 2.5) * 3.2;
      const x = s.x + Math.cos(s.a) * t, z = s.z + Math.sin(s.a) * t;
      if (!openSpot(c, x, z)) continue;
      const sp = spotAt(c, x, z);
      tree(c, sp.f, 'fork', shadeOf(pick(c, k + j, 330), 0.7), sp.fog, k * 9 + j, 1.1 + 0.4 * hash(k, 331 + j, c.seed));
    }
  });
  // Piers with moored boats on the near shore, rigged boats and ripples on the river.
  scatter(c, 3, 340, { rMin: c.near, rMax: c.mid, half: 5 }, (s, k) => pier(c, s, k));
  scatter(c, 2, 350, { rMin: c.walk * 1.3, rMax: c.mid, half: 4 }, (s, k) => sailing(c, s, k, true));
  scatter(c, 6, 360, { rMin: c.walk * 1.1, rMax: c.mid, half: 1 }, (s, k) => rippleCluster(c, s, k, 4));
  scatter(c, 14, 370, { rMin: c.walk * 1.1, rMax: c.mid, half: 1 }, (s, k) => ripple(c, s, k));
  shore(c);
}

function evening(c: Ctx): void {
  scatter(c, 5, 600, { rMin: c.mid, rMax: c.far, half: 6 }, (s, k) => terrace(c, s, k, blend(pick(c, k, 603), c.light, 0.35), 5, 7, 15));
  // Dark tree silhouettes against the glow, and lamps lit at dusk along the water.
  scatter(c, 6, 620, { rMin: c.walk * 1.05, rMax: c.mid, half: 3 }, (s, k) => {
    const sort: Species = hash(k, 621, c.seed) < 0.5 ? 'broad' : 'fork';
    tree(c, s.f, sort, shadeOf(c.earth, 0.35), s.fog, k);
  });
  scatter(c, 6, 630, { rMin: c.walk * 1.05, rMax: c.near, half: 1 }, (s, k) => lamp(c, s, k));
  scatter(c, 6, 640, { rMin: c.walk * 1.1, rMax: c.near, half: 1 }, (s, k) => rippleCluster(c, s, k, 5));
  scatter(c, 60, 610, { rMin: c.near, rMax: c.mid, half: 2 }, (s, k) => ripple(c, s, k));
}

/** Shore details at the water's edge: reed clumps, water lilies and a few slim unrigged boats. */
function shore(c: Ctx): void {
  scatter(c, 6, 650, { rMin: c.walk * 1.1, rMax: c.near, half: 1 }, (s, k) => lilies(c, s, k));
  scatter(c, 6, 670, { rMin: c.walk * 1.05, rMax: c.near, half: 1 }, (s, k) => tuft(c, s, k, 2.2));
  scatter(c, 2, 660, { rMin: c.walk * 1.3, rMax: c.near, half: 4 }, (s, k) => sailing(c, s, k, false, true));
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
 * pick the scene; the palette, ground tone and haze colour it, warmed toward
 * the sunset light (more at dusk).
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
  const base = lit.length >= 2 ? lit : sorted;
  const brightest = base[base.length - 1] ?? paint.groundTone;
  const kind = kindOf(studyGroup, title);
  const dusk = kind === 'evening' ? 0.42 : 0.2;
  const warm = (p: THREE.Color): THREE.Color => blend(p, SUNSET, dusk);
  const c: Ctx = {
    an,
    layout,
    seed: paint.seed,
    scale: small ? 0.5 : 1,
    tones: base.map(warm),
    earth: warm(paint.groundTone),
    light: warm(blend(brightest, new THREE.Color(1, 1, 1), 0.25)),
    free,
    occupy,
    ico: unitIco(),
    edge: layout.edge + 0.22,
    walk,
    near,
    mid,
    far,
    dir: 0.35 + ((paint.seed % 37) / 37) * 0.9,
    soup: { pos: [], col: [], cap: small ? 30000 : 50000, haze: paint.haze, full: false },
    pending: [],
  };
  SCENES[kind](c);
  for (const [x, z, r] of c.pending) c.occupy(x, z, r);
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

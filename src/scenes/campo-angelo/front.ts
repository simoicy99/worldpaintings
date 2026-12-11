import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { colX, rowY } from './cam';
import { balcony, chimney, cornice, pick, quoins, roof, windowOn, type WindowStyle } from './details';
import { Mason, Wall, archLine, type ArchKind, type P3 } from './mason';
import * as T from './traces';

type XZ = [number, number];

/** Paving point of picture column u at forward depth d. */
const U = (u: number, d: number): XZ => [colX(u, d), -d];
const up = (q: XZ, y: number): P3 => [q[0], y, q[1]];
const off = (q: XZ, w: Wall, back: number): XZ => [q[0] - w.nx * back, q[1] - w.nz * back];

const BRICK = '#8a6a42';
const STONE = '#b9ad8e';
const TILE = '#7a5540';
const DARK = '#2a221a';

/**
 * Registers a traced outline with the kit (cleaned out of the distant paint and
 * ranked for occlusion) and returns its painter-projected material for the
 * hand-built masonry. The kit's own thin slab is hidden.
 */
export function paintOf(a: AtelierContext, name: string, outline: T.Ring, depth: number, color: string): THREE.Material {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  let found: THREE.Material | null = null;
  g.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.visible = false;
    mesh.castShadow = false;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (mat) found = mat;
  });
  const mat = (found ?? a.material(color)) as THREE.MeshStandardMaterial;
  mat.vertexColors = true;
  mat.color.set('#ffffff');
  return mat;
}

/** Closed prism between a footprint at y0 and the same footprint at y1. */
function block(m: Mason, key: string, f: XZ[], y0: number, y1: number, color: string): void {
  m.prism(key, f, y0, y1, color);
}

/** Window placed from picture columns u0..u1 and rows vTop..vBot on a wall. */
function px(m: Mason, key: string, w: Wall, u0: number, u1: number, vTop: number, vBot: number, kind: ArchKind, st: Partial<WindowStyle> = {}): [number, number, number, number] {
  const [s0, yb] = pick(w, u0, vBot);
  const [s1] = pick(w, u1, vBot);
  const [, yt] = pick(w, (u0 + u1) / 2, vTop);
  windowOn(m, key, w, Math.min(s0, s1), Math.max(s0, s1), yb, yt, { kind, frame: STONE, ...st });
  return [Math.min(s0, s1), Math.max(s0, s1), yb, yt];
}

/* ------------------------------------------------------------------ campanile */

function campanile(a: AtelierContext, m: Mason): void {
  const key = 'campanile';
  const near = U(0.4195, 71.1);
  const left = U(0.384, 74.2);
  const right = U(0.455, 74.7);
  const far: XZ = [left[0] + right[0] - near[0], left[1] + right[1] - near[1]];
  const f = [left, near, right, far];
  const walls = [new Wall(left, near), new Wall(near, right), new Wall(right, far), new Wall(far, left)];
  const cx = (left[0] + right[0]) / 2;
  const cz = (left[1] + right[1]) / 2;
  const dc = -cz;
  const yv = (v: number) => rowY(v, 71.1);
  const yStr = yv(0.346);
  const yFloor = yv(0.335);
  const yRail = yv(0.313);
  const ySpring = yv(0.297);
  const yApex = yv(0.284);
  const yCor0 = yv(0.275);
  const yCor1 = yv(0.258);

  block(m, key, f, 0, yFloor, BRICK);
  walls.forEach((w, wi) => {
    const L = w.len;
    const seen = wi < 2;
    w.slab(m, key, -0.06, L + 0.06, 0, 1.3, 0, 0.14, BRICK);
    // lesene strips joined by blind arches under the string course
    for (const [s0, s1] of [
      [0, 0.5],
      [L / 2 - 0.22, L / 2 + 0.22],
      [L - 0.5, L],
    ]) w.slab(m, key, s0, s1, 1.3, yStr, 0, 0.11, BRICK);
    for (const [s0, s1] of [
      [0.5, L / 2 - 0.22],
      [L / 2 + 0.22, L - 0.5],
    ]) {
      w.band(m, key, archLine(s0, s1, yStr - 1.6, yStr - 1.3, yStr - 0.35, 'round').slice(1, -1), 0.2, 0, 0.11, BRICK);
      w.slab(m, key, s0, s1, yStr - 0.42, yStr, 0, 0.11, BRICK);
    }
    // slit windows up the shaft
    for (const t of [0.27, 0.49, 0.66, 0.86]) {
      windowOn(m, key, w, L * 0.3 - 0.2, L * 0.3 + 0.2, yStr * t, yStr * t + 1.25, { kind: 'round', frame: STONE, fw: 0.1, proud: 0.14, pane: seen ? undefined : DARK });
    }
    w.slab(m, key, -0.12, L + 0.12, yStr, yFloor, 0, 0.2, STONE);
    w.slab(m, key, -0.1, L + 0.1, yStr - 0.18, yStr, 0, 0.16, STONE);
    // belfry: corner piers, two colonnettes, three ogee lights, balustrade
    const pier = 0.55;
    w.slab(m, key, 0, pier, yFloor, yCor0, -0.55, 0, BRICK);
    w.slab(m, key, L - pier, L, yFloor, yCor0, -0.55, 0, BRICK);
    w.slab(m, key, pier, L - pier, yApex + 0.04, yCor0, -0.5, 0, BRICK);
    w.slab(m, key, pier, L - pier, ySpring, yApex + 0.04, -0.5, -0.34, DARK);
    const span = (L - 2 * pier) / 3;
    for (let i = 0; i < 3; i++) {
      const s0 = pier + span * i;
      w.band(m, key, archLine(s0 + 0.04, s0 + span - 0.04, ySpring, ySpring, yApex, 'ogee').slice(1, -1), 0.13, -0.34, 0.03, STONE);
      if (i > 0) {
        const c = w.at(s0, yFloor, -0.2);
        m.drum(key, c, 0.085, 0.075, ySpring - yFloor, 8, STONE);
        m.box(key, [c[0], ySpring - 0.07, c[2]], [0.26, 0.14, 0.26], STONE);
        m.box(key, [c[0], yRail + 0.03, c[2]], [0.22, 0.1, 0.22], STONE);
      }
    }
    w.slab(m, key, pier, L - pier, yRail - 0.09, yRail, -0.32, -0.12, STONE);
    w.slab(m, key, pier, L - pier, yFloor, yFloor + 0.08, -0.32, -0.12, STONE);
    const nb = 13;
    for (let i = 0; i <= nb; i++) {
      const s = pier + 0.08 + ((L - 2 * pier - 0.16) * i) / nb;
      w.slab(m, key, s - 0.03, s + 0.03, yFloor + 0.08, yRail - 0.09, -0.25, -0.19, STONE);
    }
    // corbel table and cornice
    w.slab(m, key, -0.14, L + 0.14, yCor0, yCor1, 0, 0.2, BRICK);
    w.slab(m, key, -0.2, L + 0.2, yCor1 - 0.14, yCor1, 0, 0.28, STONE);
    for (let i = 0; i < 9; i++) {
      const s = (L * (i + 0.5)) / 9;
      w.slab(m, key, s - 0.09, s + 0.09, yCor0 - 0.42, yCor0, 0, 0.17, BRICK);
      w.band(m, key, archLine(s - 0.26, s + 0.26, yCor0 - 0.42, yCor0 - 0.4, yCor0 - 0.1, 'pointed', 3).slice(1, -1), 0.07, 0, 0.12, BRICK);
    }
  });
  // dark bell chamber core with the bell frame, and the slab that carries the drum
  m.box(key, [cx, (yFloor + yCor0) / 2, cz], [1.5, yCor0 - yFloor, 1.5], DARK, Math.PI / 4);
  for (const dy of [0.45, 0.62]) m.beam(key, [cx - 1.6, lerpY(yFloor, yCor0, dy), cz], [cx + 1.6, lerpY(yFloor, yCor0, dy), cz], 0.16, '#4a3a26');
  for (const s of [-1, 1]) {
    m.drum(key, [cx + s * 1.25, yFloor + 0.9, cz + s * 0.2], 0.42, 0.2, 0.7, 10, '#6b5a34');
    m.drum(key, [cx + s * 0.2, yFloor + 0.9, cz - s * 1.25], 0.42, 0.2, 0.7, 10, '#6b5a34');
  }
  block(m, key, f, yCor0, yCor1, BRICK);

  // octagonal drum with blind niches, corbelled cornice, ribbed spire, ball and cross
  const yD1 = rowY(0.213, dc);
  const yS0 = rowY(0.193, dc);
  const yS1 = rowY(0.058, dc);
  const r = 2.28;
  m.drum(key, [cx, yCor1, cz], r, r, yD1 - yCor1, 8, BRICK, Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const rr = r * Math.cos(Math.PI / 8);
    const hx = Math.sin(ang);
    const hz = Math.cos(ang);
    const face = new Wall([cx + hx * rr - hz * 0.95, cz + hz * rr + hx * 0.95], [cx + hx * rr + hz * 0.95, cz + hz * rr - hx * 0.95]);
    const out = face.nx * hx + face.nz * hz > 0 ? 1 : -1;
    face.band(m, key, archLine(0.5, 1.4, yCor1 + 0.3, yD1 - 1.0, yD1 - 0.5, 'round'), 0.13, 0, 0.09 * out, STONE);
    for (const s of [0, 1.9]) face.slab(m, key, s - 0.08, s + 0.08, yCor1, yD1, -0.05 * out, 0.1 * out, BRICK);
    for (let k = 0; k < 3; k++) face.slab(m, key, 0.25 + k * 0.6, 0.45 + k * 0.6, yD1 - 0.25, yD1 + 0.1, 0, 0.26 * out, BRICK);
  }
  m.drum(key, [cx, yD1, cz], r + 0.2, r + 0.34, yS0 - yD1, 8, BRICK, Math.PI / 8);
  m.drum(key, [cx, yS0, cz], r + 0.12, 0.1, yS1 - yS0, 16, '#b3ad95');
  for (let i = 0; i < 16; i++) {
    const ang = (i * Math.PI) / 8;
    m.beam(key, [cx + Math.sin(ang) * (r + 0.13), yS0 + 0.02, cz + Math.cos(ang) * (r + 0.13)], [cx + Math.sin(ang) * 0.1, yS1, cz + Math.cos(ang) * 0.1], 0.07, '#9d977f');
  }
  const yBall = rowY(0.047, dc);
  const yTop = rowY(0.012, dc);
  m.ball(key, [cx, yBall, cz], [0.33, 0.42, 0.33], '#a39a72');
  m.beam(key, [cx, yS1 - 0.2, cz], [cx, yTop, cz], 0.07, '#4a4336');
  m.beam(key, [cx - 0.36, rowY(0.019, dc), cz], [cx + 0.36, rowY(0.019, dc), cz], 0.06, '#4a4336');
  m.quad(key, [cx, rowY(0.024, dc), cz], [cx + 0.55, rowY(0.026, dc), cz], [cx + 0.55, rowY(0.03, dc), cz], [cx, rowY(0.03, dc), cz], '#4a4336');
  m.quad(key, [cx, rowY(0.024, dc), cz], [cx, rowY(0.03, dc), cz], [cx + 0.55, rowY(0.03, dc), cz], [cx + 0.55, rowY(0.026, dc), cz], '#4a4336');

  const g = a.group('campanile');
  m.finish(key, paintOf(a, key, T.TOWER, 71.2, BRICK), g, true);
  a.mark('spire', g, a.pixel(0.419643, 0.030602, dc));
  a.rectBlock(left[0], far[1], right[0], near[1]);
}

const lerpY = (a: number, b: number, t: number) => a + (b - a) * t;

/* ------------------------------------------------------------------ church */

function church(a: AtelierContext, m: Mason): void {
  const key = 'church';
  const WALL = '#5d4631';
  // nave: long brick wall with thermal windows under a pitched tile roof
  const c0 = U(0.222, 66.8);
  const c1 = U(0.4, 73.6);
  const w = new Wall(c0, c1);
  const fn = [c0, c1, off(c1, w, 12), off(c0, w, 12)];
  const H = pick(w, 0.3, 0.537)[1];
  block(m, key, fn, 0, H, WALL);
  roof(m, key, fn, H, 3.0, 0.45, TILE, 0, true, 0, WALL);
  cornice(m, key, w, H, 0.4, WALL);
  w.slab(m, key, 0, w.len, 0, 0.9, 0, 0.1, WALL);
  for (const [u0, u1, vb, va] of [
    [0.24, 0.277, 0.612, 0.572],
    [0.292, 0.342, 0.61, 0.557],
    [0.357, 0.398, 0.61, 0.557],
  ]) {
    const [s0, yb] = pick(w, u0, vb);
    const [s1] = pick(w, u1, vb);
    const ya = pick(w, (u0 + u1) / 2, va)[1];
    const line = archLine(s0, s1, yb, yb, ya, 'round', 8);
    w.band(m, key, [...line, line[0]], 0.2, 0, 0.12, STONE);
    for (const t of [0.36, 0.64]) w.slab(m, key, lerpY(s0, s1, t) - 0.07, lerpY(s0, s1, t) + 0.07, yb, yb + (ya - yb) * 0.93, 0, 0.1, STONE);
  }
  const d = px(m, key, w, 0.303, 0.325, 0.69, 0.765, 'flat', { fw: 0.24, hood: true, sill: false, proud: 0.16 });
  w.band(m, key, [[d[0] - 0.4, d[3] + 0.3], [(d[0] + d[1]) / 2, d[3] + 1.0], [d[1] + 0.4, d[3] + 0.3]], 0.16, 0, 0.2, STONE);
  w.slab(m, key, d[0] - 0.5, d[1] + 0.5, 0, 0.16, 0, 0.6, STONE);
  px(m, key, w, 0.25, 0.262, 0.64, 0.69, 'round', { fw: 0.12 });
  px(m, key, w, 0.357, 0.366, 0.66, 0.7, 'round', { fw: 0.1 });

  // transept: taller block stepping forward on the left with its own hipped roof
  const t0 = U(0.168, 65.3);
  const t1 = U(0.207, 64.6);
  const ft: XZ[] = [t0, t1, c0, [t0[0] + c0[0] - t1[0], t0[1] + c0[1] - t1[1]]];
  const HT = rowY(0.533, 65);
  block(m, key, ft, 0, HT, WALL);
  roof(m, key, ft, HT, 1.0, 0.3, TILE, 1);
  const wt = new Wall(t0, t1);
  const ws = new Wall(t1, c0);
  cornice(m, key, wt, HT, 0.35, WALL);
  cornice(m, key, ws, HT, 0.35, STONE);
  ws.slab(m, key, 0, 0.5, 0, HT - 0.4, 0, 0.1, STONE);
  ws.slab(m, key, ws.len - 0.5, ws.len, 0, HT - 0.4, 0, 0.1, STONE);

  // porch chapel: stone aedicule with columns, arch, tile roof and a ribbed cupola
  const k0 = U(0.171, 64.2);
  const k1 = U(0.214, 64.2);
  const wk = new Wall(k0, k1);
  const fk = [k0, k1, off(k1, wk, 2.6), off(k0, wk, 2.6)];
  const HK = rowY(0.688, 64.2);
  block(m, key, fk, 0, HK, '#6b5a44');
  roof(m, key, fk, HK, 0.8, 0.3, TILE, 1);
  cornice(m, key, wk, HK, 0.25, STONE);
  for (const s of [0.22, wk.len - 0.22]) {
    m.drum(key, wk.at(s, 0.35, 0.2), 0.15, 0.13, HK - 0.9, 10, STONE);
    m.box(key, wk.at(s, 0.18, 0.2), [0.42, 0.36, 0.42], STONE);
    m.box(key, wk.at(s, HK - 0.45, 0.2), [0.4, 0.22, 0.4], STONE);
  }
  wk.band(m, key, archLine(0.75, wk.len - 0.75, 0, HK - 1.6, HK - 0.55, 'round'), 0.2, 0, 0.14, STONE);
  const dk = 65.3;
  const kx = colX(0.185, dk);
  const yk0 = rowY(0.668, dk);
  const yk1 = rowY(0.645, dk);
  m.drum(key, [kx, HK + 0.3, -dk], 0.72, 0.72, yk0 - HK - 0.3, 8, STONE);
  m.ball(key, [kx, yk0, -dk], [0.74, yk1 - yk0, 0.74], '#9aa0a0');
  m.drum(key, [kx, yk1 - 0.05, -dk], 0.13, 0.1, 0.45, 6, STONE);
  m.beam(key, [kx, yk1 + 0.4, -dk], [kx, rowY(0.631, dk), -dk], 0.05, DARK);
  m.beam(key, [kx - 0.16, rowY(0.635, dk), -dk], [kx + 0.16, rowY(0.635, dk), -dk], 0.04, DARK);

  const g = a.group('church');
  m.finish(key, paintOf(a, key, T.CHURCH, 66, WALL), g, true);
}

/* ------------------------------------------------------------------ shaded left side */

function gothicPalazzo(a: AtelierContext, m: Mason): void {
  const key = 'gothic-palazzo';
  const WALL = '#5a5145';
  const TRIM = '#8b8371';
  const bf = U(0.129, 56.8);
  const a0: XZ = [colX(0, 39.66) + 0.0986 * 0.76, -38.9];
  const w = new Wall(a0, bf);
  const f = [a0, bf, off(bf, w, 11), off(a0, w, 11)];
  const H = pick(w, 0.06, 0.312)[1];
  block(m, key, f, 0, H, WALL);
  roof(m, key, f, H, 2.2, 0.5, TILE, 1);
  cornice(m, key, w, H, 0.55, TRIM);
  // string courses with a rope moulding of small blocks
  for (const v of [0.372, 0.638]) {
    const y = pick(w, 0.02, v)[1];
    w.slab(m, key, 0, w.len, y - 0.1, y + 0.1, 0, 0.14, TRIM);
    for (let s = 0.2; s < w.len; s += 0.5) w.slab(m, key, s, s + 0.22, y + 0.1, y + 0.2, 0, 0.1, TRIM);
  }
  const g: Partial<WindowStyle> = { frame: TRIM, fw: 0.2, proud: 0.14, sill: true };
  // piano nobile: arcade of ogee lights on colonnettes, then single lancets
  for (const u0 of [0.002, 0.018, 0.034, 0.05]) {
    const r = px(m, key, w, u0, u0 + 0.0125, 0.447, 0.62, 'ogee', { ...g, sill: false });
    m.drum(key, w.at(r[1] + 0.12, r[2], 0.16), 0.11, 0.1, (r[3] - r[2]) * 0.62, 8, TRIM);
    m.box(key, w.at(r[1] + 0.12, r[2] + (r[3] - r[2]) * 0.66, 0.16), [0.3, 0.2, 0.3], TRIM);
  }
  const ar = [pick(w, 0.002, 0.62), pick(w, 0.064, 0.62)];
  balcony(m, key, w, ar[0][0] - 0.1, ar[1][0] + 0.2, ar[0][1], 0.45, TRIM, true, 0.8);
  px(m, key, w, 0.073, 0.085, 0.478, 0.62, 'ogee', g);
  px(m, key, w, 0.108, 0.1215, 0.505, 0.625, 'ogee', g);
  // upper floor
  px(m, key, w, 0.008, 0.02, 0.283, 0.37, 'ogee', g);
  px(m, key, w, 0.024, 0.036, 0.297, 0.385, 'ogee', g);
  px(m, key, w, 0.071, 0.083, 0.342, 0.435, 'ogee', g);
  px(m, key, w, 0.109, 0.121, 0.387, 0.46, 'ogee', g);
  // ground floor: water-gate portal, grated windows, two brick-arched workshop doors
  px(m, key, w, 0.001, 0.028, 0.667, 0.842, 'ogee', { ...g, fw: 0.28, sill: false });
  px(m, key, w, 0.05, 0.063, 0.675, 0.72, 'flat', g);
  px(m, key, w, 0.0905, 0.1, 0.655, 0.7, 'ogee', g);
  px(m, key, w, 0.0665, 0.086, 0.735, 0.806, 'round', { frame: '#8f4a34', fw: 0.24, sill: false });
  px(m, key, w, 0.0995, 0.118, 0.742, 0.812, 'round', { frame: '#8f4a34', fw: 0.24, sill: false });
  w.slab(m, key, 0, w.len, 0, 0.5, 0, 0.1, TRIM);
  // the timber yard: boards leaning on the wall
  const sA = pick(w, 0.048, 0.83)[0];
  const sB = pick(w, 0.139, 0.8)[0];
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const k = Math.sin(i * 12.9898) * 43758.5453;
    const j = k - Math.floor(k);
    const s = lerpY(sA, sB, t) + (j - 0.5) * 0.5;
    const top = 3.1 + 1.9 * j;
    const skew = (j - 0.5) * 1.4;
    m.beam(key, w.at(s, 0.02, 0.9 + 0.7 * j), w.at(s + skew, top, 0.1), 0.2 + 0.08 * j, i % 3 === 0 ? '#9c8455' : '#7b6641');
  }
  const grp = a.group('gothic-palazzo');
  m.finish(key, paintOf(a, key, T.GOTHIC_PALAZZO, 40, WALL), grp, true);

  // red house beyond, with its balcony and the little domed bell turret over the roof
  const rk = 'red-house';
  const RED = '#7c4334';
  const rf = U(0.166, 63.4);
  const wr = new Wall(bf, rf);
  const fr = [bf, rf, off(rf, wr, 9), off(bf, wr, 9)];
  const HR = pick(wr, 0.128, 0.445)[1];
  block(m, rk, fr, 0, HR, RED);
  roof(m, rk, fr, HR, 1.6, 0.4, TILE, 1);
  cornice(m, rk, wr, HR, 0.4, '#8c5a48');
  const [sb, yb] = pick(wr, 0.15, 0.647);
  balcony(m, rk, wr, 0.15, sb, yb, 0.6, '#9a9282');
  for (const u0 of [0.129, 0.137, 0.145]) px(m, rk, wr, u0, u0 + 0.006, 0.55, 0.62, 'ogee', { frame: '#9a9282', fw: 0.12, sill: false });
  for (const u0 of [0.131, 0.149]) px(m, rk, wr, u0, u0 + 0.008, 0.665, 0.705, 'flat', { frame: '#9a9282', fw: 0.1 });
  wr.slab(m, rk, wr.len - 0.4, wr.len, 0, HR - 0.4, 0, 0.08, '#b98a80');
  const dt = 62;
  const tx = colX(0.1465, dt);
  const y0 = rowY(0.455, dt);
  const y1 = rowY(0.412, dt);
  const y2 = rowY(0.386, dt);
  m.box(rk, [tx, (HR + y0) / 2, -dt], [1.1, y0 - HR + 0.6, 1.1], '#9c8a5e');
  m.drum(rk, [tx, y0, -dt], 0.72, 0.72, y1 - y0, 8, '#a8935f');
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 + Math.PI / 8;
    m.box(rk, [tx + Math.sin(ang) * 0.66, (y0 + y1) / 2, -dt + Math.cos(ang) * 0.66], [0.26, (y1 - y0) * 0.7, 0.06], DARK, ang);
  }
  m.drum(rk, [tx, y1, -dt], 0.84, 0.8, 0.14, 8, STONE);
  m.ball(rk, [tx, y1 + 0.12, -dt], [0.76, y2 - y1, 0.76], '#8f9a98');
  m.drum(rk, [tx, y2, -dt], 0.14, 0.1, rowY(0.368, dt) - y2 + 0.1, 6, '#8f9a98');
  m.beam(rk, [tx, y2, -dt], [tx, rowY(0.35, dt), -dt], 0.05, DARK);
  m.beam(rk, [tx - 0.2, rowY(0.357, dt), -dt], [tx + 0.2, rowY(0.357, dt), -dt], 0.04, DARK);
  m.finish(rk, paintOf(a, rk, T.RED_HOUSE, 57, RED), a.group('red-house'), true);
}

/* ------------------------------------------------------------------ far row */

function oratory(a: AtelierContext, m: Mason): void {
  const key = 'oratory';
  const PALE = '#c9b98f';
  const o0 = U(0.5335, 71.2);
  const o1 = U(0.58, 71.2);
  const w = new Wall(o0, o1);
  const L = w.len;
  const deep = 6;
  const yC = rowY(0.655, 71.2);
  const yA = rowY(0.611, 71.2);
  block(m, key, [o0, o1, off(o1, w, deep), U(0.5345, 71.2 + deep)], 0, yC, PALE);
  // curved pediment and the barrel roof behind it
  const arc = archLine(0, L, yC, yC, yA, 'round', 8).slice(1, -1);
  w.panel(m, key, [[0, yC], ...arc, [L, yC]], 0, PALE);
  w.band(m, key, arc, 0.22, -0.1, 0.14, STONE);
  const inside = w.at(L / 2, yC, -deep / 2);
  for (let i = 0; i + 1 < arc.length; i++) {
    m.quad(key, w.at(arc[i][0], arc[i][1], 0), w.at(arc[i + 1][0], arc[i + 1][1], 0), w.at(arc[i + 1][0], arc[i + 1][1], -deep), w.at(arc[i][0], arc[i][1], -deep), '#9a9684', inside);
    m.tri(key, w.at(L / 2, yC, -deep), w.at(arc[i][0], arc[i][1], -deep), w.at(arc[i + 1][0], arc[i + 1][1], -deep), PALE, inside);
  }
  w.slab(m, key, -0.18, L + 0.18, yC - 0.26, yC, 0, 0.28, STONE);
  w.slab(m, key, -0.1, L + 0.1, yC - 0.42, yC - 0.26, 0, 0.16, STONE);
  w.slab(m, key, 0, 0.45, 0, yC - 0.42, 0, 0.1, STONE);
  w.slab(m, key, L - 0.45, L, 0, yC - 0.42, 0, 0.1, STONE);
  w.slab(m, key, 0, L, 0, 0.5, 0, 0.14, STONE);
  // pale door with hood, and the painted lunette in its arch above
  const d = px(m, key, w, 0.545, 0.561, 0.7, 0.762, 'flat', { fw: 0.22, proud: 0.16, hood: true, sill: false });
  w.slab(m, key, d[0] - 0.4, d[1] + 0.4, 0, 0.15, 0, 0.55, STONE);
  const [l0, ly] = pick(w, 0.5445, 0.6925);
  const [l1] = pick(w, 0.5628, 0.6925);
  const lya = pick(w, 0.5535, 0.6705)[1];
  const lun = archLine(l0, l1, ly, ly, lya, 'round', 8);
  w.band(m, key, [...lun, lun[0]], 0.14, 0, 0.16, STONE);
  w.slab(m, key, l0 - 0.25, l1 + 0.25, ly - 0.2, ly - 0.06, 0, 0.26, STONE);
  // rosette, side window, bell-cote with its bell and cross
  m.geo(key, new THREE.TorusGeometry(0.2, 0.05, 6, 12), new THREE.Matrix4().setPosition(...w.at(pick(w, 0.5535, 0.632)[0], rowY(0.632, 71.2), 0.05)), STONE);
  px(m, key, w, 0.5665, 0.574, 0.665, 0.69, 'flat', { fw: 0.1, grille: DARK });
  const mid = L / 2 - 0.12;
  const yB = rowY(0.592, 71.2);
  for (const s of [mid - 0.3, mid + 0.3]) w.slab(m, key, s - 0.07, s + 0.07, yA - 0.1, yB, -0.36, -0.2, STONE);
  w.band(m, key, archLine(mid - 0.3, mid + 0.3, yB, yB, yB + 0.3, 'round', 4).slice(1, -1), 0.14, -0.36, -0.2, STONE);
  m.drum(key, w.at(mid, yB - 0.42, -0.28), 0.17, 0.09, 0.3, 8, '#5d5134');
  m.beam(key, w.at(mid, yB + 0.3, -0.28), w.at(mid, yB + 0.75, -0.28), 0.04, DARK);
  m.beam(key, w.at(mid - 0.13, yB + 0.6, -0.28), w.at(mid + 0.13, yB + 0.6, -0.28), 0.04, DARK);

  const g = a.group('oratory');
  m.finish(key, paintOf(a, key, T.ORATORY, 71, PALE), g, true);
  a.mark('church-door', g, a.pixel(0.563095, 0.676209, 71.05));
}

function centralPalazzo(a: AtelierContext, m: Mason): void {
  const key = 'central-palazzo';
  const WALL = '#94805a';
  const p0 = U(0.58, 73.3);
  const p1 = U(0.77, 77);
  const w = new Wall(p0, p1);
  // the left flank runs straight away from the painter, as painted: only the front is seen
  const f = [p0, p1, off(p1, w, 10), U(0.5805, 83.3)];
  const H = pick(w, 0.6, 0.492)[1];
  block(m, key, f, 0, H, WALL);
  roof(m, key, f, H, 3.3, 0.5, TILE, 1);
  cornice(m, key, w, H, 0.45, '#7d6c4c');
  const SH = '#5b4a36';
  // top floor windows behind the long white balustrade
  for (const u0 of [0.594, 0.636, 0.672, 0.727]) px(m, key, w, u0, u0 + 0.012, 0.5, 0.527, 'flat', { shutters: SH, fw: 0.1, sill: false });
  const yT = pick(w, 0.64, 0.546)[1];
  balcony(m, key, w, pick(w, 0.582, 0.5)[0], pick(w, 0.7, 0.5)[0], yT, 0.5, '#d2cab0');
  balcony(m, key, w, pick(w, 0.7245, 0.5)[0], pick(w, 0.766, 0.5)[0], yT, 0.5, '#d2cab0');
  // piano nobile: three-light window over a stone balcony, two shuttered arches
  for (const u0 of [0.604, 0.6155, 0.627]) px(m, key, w, u0, u0 + 0.0095, 0.577, 0.63, 'round', { fw: 0.12, sill: false });
  const [b0, yb] = pick(w, 0.602, 0.652);
  balcony(m, key, w, b0, pick(w, 0.638, 0.652)[0], yb, 0.7, '#d2cab0');
  for (const u0 of [0.6645, 0.7235]) {
    const r = px(m, key, w, u0, u0 + 0.013, 0.58, 0.632, 'round', { shutters: SH, fw: 0.12, sill: false });
    balcony(m, key, w, r[0] - 0.35, r[1] + 0.35, r[2] - 0.35, 0.5, '#3b3329', true, 0.85);
  }
  for (const u0 of [0.606, 0.6255, 0.6645, 0.7245]) px(m, key, w, u0, u0 + 0.0115, 0.665, 0.692, 'flat', { shutters: SH, fw: 0.1 });
  // shop fronts: door, two timber pent roofs on brackets
  px(m, key, w, 0.587, 0.6, 0.715, 0.765, 'flat', { fw: 0.16, sill: false });
  for (const [u0, u1, v] of [
    [0.611, 0.647, 0.7],
    [0.659, 0.717, 0.714],
  ]) {
    const [s0, y] = pick(w, u0, v);
    const [s1] = pick(w, u1, v);
    m.hexa(key, [w.at(s0, y, 0), w.at(s1, y, 0), w.at(s1, y - 0.55, 1.5), w.at(s0, y - 0.55, 1.5), w.at(s0, y + 0.08, 0), w.at(s1, y + 0.08, 0), w.at(s1, y - 0.47, 1.5), w.at(s0, y - 0.47, 1.5)], '#6b5236');
    for (const s of [s0 + 0.1, (s0 + s1) / 2, s1 - 0.1]) m.beam(key, w.at(s, y - 1.3, 0.02), w.at(s, y - 0.5, 1.35), 0.09, '#4f3d28');
    w.panel(m, key, [[s0 + 0.2, 0.1], [s0 + 0.2, y - 0.5], [s1 - 0.2, y - 0.5], [s1 - 0.2, 0.1]], -0.0, '#2b2219');
  }
  // chimneys: a plain stack with a cap and a flared Venetian funnel
  const cA = 76.5;
  chimney(m, key, colX(0.6235, cA), -cA, rowY(0.487, cA), rowY(0.44, cA) - rowY(0.487, cA), '#96614a', '#96614a');
  m.box(key, [colX(0.6235, cA), (H + rowY(0.487, cA)) / 2, -cA], [0.5, rowY(0.487, cA) - H, 0.5], '#96614a');
  const cB = 79;
  chimney(m, key, colX(0.727, cB), -cB, rowY(0.463, cB), rowY(0.428, cB) - rowY(0.463, cB), '#b08c5a', '#b08c5a');
  m.box(key, [colX(0.727, cB), (H + rowY(0.463, cB)) / 2, -cB], [0.5, rowY(0.463, cB) - H, 0.5], '#b08c5a');
  m.finish(key, paintOf(a, key, T.CENTRAL, 73.5, WALL), a.group('central-palazzo'), true);

  // narrow gabled house in the corner
  const nk = 'narrow-house';
  const n0 = U(0.77, 78);
  const n1 = U(0.797, 78);
  const wn = new Wall(n0, n1);
  const fnn = [n0, n1, off(n1, wn, 9), off(n0, wn, 9)];
  const HN = rowY(0.5, 78);
  block(m, nk, fnn, 0, HN, '#8f7f63');
  roof(m, nk, fnn, HN, rowY(0.458, 78) - HN, 0.3, TILE, 0, true, 0, '#b3a27a');
  for (const v of [0.56, 0.62, 0.68]) px(m, nk, wn, 0.778, 0.789, v, v + 0.04, 'flat', { fw: 0.1 });
  m.finish(nk, paintOf(a, nk, T.NARROW, 78, '#8f7f63'), a.group('narrow-house'), true);

  // far side of the canal: the pink house and the low octagon behind the oratory
  const fk = 'far-block';
  const PINK = '#b98f78';
  const q0 = U(0.455, 125);
  const q1 = U(0.535, 125);
  const wq = new Wall(q0, q1);
  const fq = [q0, q1, off(q1, wq, 14), off(q0, wq, 14)];
  const HQ = rowY(0.549, 125);
  block(m, fk, fq, 0, HQ, PINK);
  roof(m, fk, fq, HQ, rowY(0.531, 125) - HQ, 0.5, TILE, 1);
  for (const x of [0.474, 0.499, 0.512]) chimney(m, fk, colX(x, 130), -130, HQ - 0.2, 2.6, PINK, '#a58d74');
  // flanks seen once the walker leaves the painter's axis
  for (const side of [new Wall(fq[3], fq[0]), new Wall(fq[1], fq[2])]) {
    for (let i = 0; i < 4; i++) {
      for (const y of [4.2, 8.4, 12.2]) windowOn(m, fk, side, 1.6 + i * 3.3, 2.6 + i * 3.3, y, y + 2, { kind: 'flat', frame: STONE, pane: '#2a241d', shutters: '#6b5a44', paint: false });
      windowOn(m, fk, side, 1.5 + i * 3.3, 2.7 + i * 3.3, 0.1, 2.7, { kind: 'round', frame: STONE, pane: '#2a241d', sill: false, paint: false });
    }
  }
  const e0 = U(0.535, 96);
  const e1 = U(0.582, 96);
  const we = new Wall(e0, e1);
  const fe = [e0, e1, off(e1, we, 7), off(e0, we, 7)];
  const HE = rowY(0.567, 96);
  block(m, fk, fe, 0, HE, '#8f7654');
  for (const side of [new Wall(fe[3], fe[0]), new Wall(fe[1], fe[2])]) {
    for (const s of [1.7, 4.6]) {
      windowOn(m, fk, side, s - 0.5, s + 0.5, HE - 3.6, HE - 1.2, { kind: 'round', frame: STONE, pane: '#2a241d', paint: false });
      windowOn(m, fk, side, s - 0.45, s + 0.45, 1.3, 2.6, { kind: 'flat', frame: STONE, pane: '#2a241d', grille: DARK, paint: false });
    }
    cornice(m, fk, side, HE, 0.35, STONE, false);
  }
  roof(m, fk, fe, HE, rowY(0.546, 96) - HE, 0.4, TILE, 1);
  m.finish(fk, paintOf(a, fk, T.FAR_BLOCK, 96, PINK), a.group('far-block'), true);
}

/* ------------------------------------------------------------------ sunlit right side */

function rightPalazzo(a: AtelierContext, m: Mason): void {
  const key = 'right-palazzo';
  const CREAM = '#cdbf95';
  const TRIM = '#d8cfae';
  const far = U(0.796, 73.3);
  const near = U(0.9405, 54.7);
  const w = new Wall(far, near);
  const deep = 12;
  const f = [far, near, off(near, w, deep), off(far, w, deep)];
  const yAt = (v: number) => pick(w, 0.934, v)[1];
  const H = yAt(0.302);
  block(m, key, f, 0, H, CREAM);
  roof(m, key, f, H, 4.0, 0.55, TILE, 0.6);
  cornice(m, key, w, H, 0.6, TRIM);
  const end = new Wall(near, f[2]);
  cornice(m, key, end, H, 0.5, '#7a5a44');
  quoins(m, key, w, 0, 1, 0, H - 0.4, TRIM);
  quoins(m, key, w, w.len, -1, 0, H - 0.4, TRIM);
  quoins(m, key, end, 0, 1, 0, H - 0.4, TRIM);
  for (const v of [0.388, 0.645]) w.slab(m, key, 0, w.len, yAt(v) - 0.09, yAt(v) + 0.09, 0, 0.1, TRIM);
  w.slab(m, key, 0, w.len, 0, 0.7, 0, 0.08, TRIM);
  const bays = [0.805, 0.8275, 0.847, 0.8625, 0.878, 0.9025, 0.934].map((u) => pick(w, u, 0.6)[0]);
  const st: Partial<WindowStyle> = { frame: TRIM, fw: 0.14, proud: 0.12 };
  bays.forEach((s, i) => {
    const centre = i >= 2 && i <= 4;
    windowOn(m, key, w, s - 0.5, s + 0.5, yAt(0.375), yAt(0.322), { kind: 'flat', ...st, frame: TRIM });
    windowOn(m, key, w, s - 0.52, s + 0.52, yAt(centre ? 0.5 : 0.472), yAt(0.418), { kind: 'flat', hood: true, sill: !centre, ...st, frame: TRIM });
    windowOn(m, key, w, s - 0.52, s + 0.52, yAt(centre ? 0.645 : 0.622), yAt(0.527), { kind: 'round', sill: !centre, ...st, frame: TRIM });
    if (!centre) w.slab(m, key, s - 0.7, s + 0.7, yAt(0.527) + 0.2, yAt(0.527) + 0.34, 0, 0.24, TRIM);
    if (i !== 3) {
      windowOn(m, key, w, s - 0.48, s + 0.48, yAt(0.708), yAt(0.668), { kind: 'flat', hood: true, ...st, frame: TRIM });
      if (i !== 0) windowOn(m, key, w, s - 0.45, s + 0.45, yAt(0.765), yAt(0.737), { kind: 'flat', grille: '#2c2a26', ...st, frame: TRIM });
    }
  });
  // two stone balconies across the three middle bays, the lower one over the portal
  balcony(m, key, w, bays[2] - 0.85, bays[4] + 0.85, yAt(0.5), 0.75, TRIM);
  balcony(m, key, w, bays[2] - 1.05, bays[4] + 1.05, yAt(0.647), 0.9, TRIM);
  for (const s of [bays[2] - 0.8, bays[3] - 0.78, bays[3] + 0.78, bays[4] + 0.8]) {
    w.slab(m, key, s - 0.12, s + 0.12, yAt(0.5), yAt(0.418) + 0.3, 0, 0.14, TRIM);
    w.slab(m, key, s - 0.12, s + 0.12, yAt(0.645), yAt(0.527) + 0.2, 0, 0.14, TRIM);
  }
  windowOn(m, key, w, bays[3] - 0.75, bays[3] + 0.75, 0.12, yAt(0.675), { kind: 'round', frame: TRIM, fw: 0.3, proud: 0.2, sill: false });
  w.slab(m, key, bays[3] - 1.3, bays[3] + 1.3, 0, 0.13, 0, 0.7, TRIM);
  for (const s of [bays[2], bays[4]]) windowOn(m, key, w, s - 0.42, s + 0.42, 0.9, yAt(0.69), { kind: 'flat', frame: TRIM, grille: '#2c2a26', fw: 0.12 });
  // roof: dormer stack at the far end, white turret with ball and cross at the near end
  const dS = 71;
  m.box(key, [colX(0.8175, dS) + 0.8, rowY(0.375, dS) - 0.4, -dS], [1.1, 1.6, 1.1], '#bdb59c');
  const dT = 57.5;
  const tx = colX(0.9542, dT);
  const yb = H + 0.3;
  const y1 = rowY(0.207, dT);
  const rot = Math.atan2(w.tx, w.tz);
  m.box(key, [tx, (yb + y1) / 2, -dT], [2.0, y1 - yb, 2.4], '#d9d6c6', rot);
  m.box(key, [tx, y1 + 0.06, -dT], [2.4, 0.14, 2.8], '#c9c4b0', rot);
  m.drum(key, [tx, y1 + 0.12, -dT], 1.75, 0.08, rowY(0.19, dT) - y1 - 0.12, 4, TILE, rot + Math.PI / 4);
  for (const side of [-1, 1]) m.box(key, [tx + w.nx * 1.02 * side, (yb + y1) / 2 + 0.6, -dT + w.nz * 1.02 * side], [0.06, 1.0, 0.6], '#6f6a5c', rot);
  const yBall = rowY(0.1826, dT);
  m.ball(key, [tx, yBall, -dT], [0.2, 0.2, 0.2], '#c9c3a4');
  m.beam(key, [tx, rowY(0.19, dT) - 0.1, -dT], [tx, rowY(0.16, dT), -dT], 0.05, '#3d382e');
  m.beam(key, [tx - 0.17, rowY(0.167, dT), -dT], [tx + 0.17, rowY(0.167, dT), -dT], 0.04, '#3d382e');
  const g = a.group('right-palazzo');
  m.finish(key, paintOf(a, key, T.RIGHT_PALAZZO, 54.6, CREAM), g, true);
  a.mark('right-roof', g, a.pixel(0.954167, 0.182626, dT));

  // Gothic house in front of the palazzo's end wall, running out of the frame toward the painter
  const fk = 'gothic-house';
  const OCHRE = '#8d7f66';
  const g0 = U(0.957, 54.8);
  const g1: XZ = [g0[0] + w.tx * 13, g0[1] + w.tz * 13];
  const wf = new Wall(g0, g1);
  const ff = [g0, g1, off(g1, wf, 10), off(g0, wf, 10)];
  const HF = rowY(0.4, 54.8);
  block(m, fk, ff, 0, HF, OCHRE);
  roof(m, fk, ff, HF, 2.2, 0.5, TILE, 1, true, 0.6);
  cornice(m, fk, wf, HF, 0.5, '#a39676');
  cornice(m, fk, new Wall(g1, ff[2]), HF, 0.5, '#a39676', false);
  const s0 = pick(wf, 0.9675, 0.6)[0];
  const ys = (v: number) => pick(wf, 0.9675, v)[1];
  for (let k = 0; s0 + k * 2.7 < wf.len - 0.8; k++) {
    const s = s0 + k * 2.7;
    const seen = k < 2;
    const o: Partial<WindowStyle> = { frame: '#b3a888', fw: 0.16, pane: seen ? undefined : '#26221d', paint: seen };
    windowOn(m, fk, wf, s - 0.42, s + 0.42, ys(0.475), ys(0.425), { kind: 'ogee', ...o, frame: '#b3a888' });
    windowOn(m, fk, wf, s - 0.45, s + 0.45, ys(0.602), ys(0.522), { kind: 'ogee', ...o, frame: '#b3a888', sill: false });
    if (k % 2 === 0) balcony(m, fk, wf, s - 0.8, s + 0.8, ys(0.632), 0.55, '#3b352c', seen, 0.9);
    if (k % 2 === 1) windowOn(m, fk, wf, s - 0.9, s + 0.9, 0.1, ys(0.668), { kind: 'ogee', ...o, frame: '#b3a888', fw: 0.26, sill: false, pane: seen ? undefined : '#2b2118' });
    else windowOn(m, fk, wf, s - 0.36, s + 0.36, ys(0.7), ys(0.672), { kind: 'flat', ...o, frame: '#b3a888', grille: '#2c2a26' });
  }
  wf.slab(m, fk, 0, wf.len, ys(0.645) - 0.08, ys(0.645) + 0.08, 0, 0.1, '#a39676');
  m.finish(fk, paintOf(a, fk, T.FAR_RIGHT, 51, OCHRE), a.group('gothic-house'), true);
}

export function buildFront(a: AtelierContext, m: Mason): void {
  campanile(a, m);
  church(a, m);
  gothicPalazzo(a, m);
  oratory(a, m);
  centralPalazzo(a, m);
  rightPalazzo(a, m);
}

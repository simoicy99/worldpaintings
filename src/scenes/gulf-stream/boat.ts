import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BOAT, boatWorld, Cam, closestOn, seeded, Warp, type UV, type V3 } from './calib';
import { beam, ellipsoidGeo, loftRings, mesh, orientedBox, paintOf, smoothPath, tint, tube } from './geo';
import * as T from './traces';

/* ------------------------------------------------------------------ hull model (s along, bow +; t across, near/port +; y up) */

const interp = (tab: Array<[number, number]>, s: number): number => {
  if (s <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) {
    if (s <= tab[i][0]) {
      const [a, ya] = tab[i - 1];
      const [b, yb] = tab[i];
      return ya + ((yb - ya) * (s - a)) / (b - a);
    }
  }
  return tab[tab.length - 1][1];
};

const RAIL: Array<[number, number]> = [[-3.0, 1.0], [-2.0, 0.88], [0.0, 0.8], [1.5, 0.88], [2.6, 1.05], [3.0, 1.15]];
const HB: Array<[number, number]> = [[-3.0, 0.8], [-2.5, 0.98], [-1.5, 1.1], [0.0, 1.14], [1.2, 1.08], [2.0, 0.85], [2.6, 0.5], [3.0, 0.04]];
const BOT: Array<[number, number]> = [[-3.0, -0.05], [-2.7, -0.3], [-2.2, -0.45], [-1.0, -0.55], [1.0, -0.52], [2.2, -0.38], [2.7, -0.18], [2.92, 0.05], [3.0, 0.3]];
const KEEL: Array<[number, number]> = [[-2.95, -0.78], [0.0, -0.88], [2.0, -0.66], [2.6, -0.4], [2.85, -0.12], [3.0, 0.3]];

export const rail = (s: number) => interp(RAIL, s);
export const hb = (s: number) => interp(HB, s);
const bot = (s: number) => interp(BOT, s);
const keel = (s: number) => interp(KEEL, s);
/** deck below the rail cap */
export const BULWARK = 0.2;
export const deckY = (s: number) => rail(s) - BULWARK;

/** hold opening and companionway (model) */
export const HOLD = { s0: -1.02, s1: -0.16, t: 0.42 };
export const COAMING = { s0: 0.34, s1: 1.3, t: 0.56, h: 0.32 };
export const MAST = { s: 2.2, t: -0.1, r: 0.11 };
/** where the visitor climbs over the far (starboard) rail from the boarding ladder */
export const BOARD_S = 1.6;

/* ------------------------------------------------------------------ the warp that pins the model to the painted hull */

export function hullWarp(cam: Cam): Warp {
  const W = (s: number, t: number, y: number) => boatWorld(s, t, y);
  const pairs: Array<{ p: THREE.Vector3; uv: UV }> = [];
  const add = (p: THREE.Vector3, curve: UV[]) => pairs.push({ p, uv: closestOn(curve, cam.project(p)) });
  // near gunwale, stem head to the quarter (every 0.4 m)
  for (let i = 0; i < 15; i++) {
    const s = 3.0 - 0.4 * i;
    add(W(s, hb(s), rail(s)), T.NEAR_RAIL);
  }
  // far rail where it is seen (aft of the sail heap and forward of it)
  for (let i = 0; i < 40; i++) {
    const s = 1.6 - (4.6 * i) / 39;
    if (s <= -0.6 || s >= 1.3) add(W(s, -hb(s), rail(s)), T.FAR_RAIL);
  }
  // transom outline (a raked half-ellipse)
  for (const k of [2, 5, 8, 11, 14, 17, 20]) {
    const ang = (Math.PI * k) / 24;
    const t = -0.8 * Math.cos(ang);
    const y = 1.0 - 1.05 * Math.sin(ang);
    add(W(-3 + (0.25 * (1 - y)) / 1.05, t, y), T.TRANSOM_EDGE);
  }
  pairs.push({ p: W(3.0, 0, 1.15), uv: [0.309, 0.473] });
  pairs.push({ p: W(-3.0, -0.8, 1.0), uv: [0.683, 0.481] });
  pairs.push({ p: W(-3.0, 0.8, 1.0), uv: [0.552, 0.637] });
  return new Warp(cam, pairs, 1e-7);
}

/* ------------------------------------------------------------------ deck raster for walking */

export interface DeckGrid {
  x0: number;
  z0: number;
  cell: number;
  nx: number;
  nz: number;
  y: Float32Array;
  walk: Uint8Array;
}

function rasterDeck(pos: number[], st: number[], idx: number[], walkable: (s: number, t: number) => boolean): DeckGrid {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    minX = Math.min(minX, pos[i]);
    maxX = Math.max(maxX, pos[i]);
    minZ = Math.min(minZ, pos[i + 2]);
    maxZ = Math.max(maxZ, pos[i + 2]);
  }
  const cell = 0.04;
  const x0 = minX - cell;
  const z0 = minZ - cell;
  const nx = Math.ceil((maxX - minX) / cell) + 3;
  const nz = Math.ceil((maxZ - minZ) / cell) + 3;
  const y = new Float32Array(nx * nz).fill(NaN);
  const walk = new Uint8Array(nx * nz);
  for (let k = 0; k < idx.length; k += 3) {
    const [a, b, c] = [idx[k], idx[k + 1], idx[k + 2]];
    const ax = pos[a * 3], az = pos[a * 3 + 2];
    const bx = pos[b * 3], bz = pos[b * 3 + 2];
    const cx = pos[c * 3], cz = pos[c * 3 + 2];
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-12) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cell));
    const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / cell));
    const j1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz, cz) - z0) / cell));
    for (let j = j0; j <= j1; j++) {
      const pz = z0 + (j + 0.5) * cell;
      for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * cell;
        const w0 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den;
        const w1 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const yy = w0 * pos[a * 3 + 1] + w1 * pos[b * 3 + 1] + w2 * pos[c * 3 + 1];
        const s = w0 * st[a * 2] + w1 * st[b * 2] + w2 * st[c * 2];
        const t = w0 * st[a * 2 + 1] + w1 * st[b * 2 + 1] + w2 * st[c * 2 + 1];
        const g = j * nx + i;
        y[g] = yy;
        walk[g] = walkable(s, t) ? 1 : 0;
      }
    }
  }
  return { x0, z0, cell, nx, nz, y, walk };
}

export function deckAt(g: DeckGrid | null, x: number, z: number): { y: number; walk: boolean } | null {
  if (!g) return null;
  const i = Math.floor((x - g.x0) / g.cell);
  const j = Math.floor((z - g.z0) / g.cell);
  if (i < 0 || j < 0 || i >= g.nx || j >= g.nz) return null;
  const y = g.y[j * g.nx + i];
  if (!Number.isFinite(y)) return null;
  return { y, walk: g.walk[j * g.nx + i] === 1 };
}

/** foredeck landing: between the companionway and the bitts, clear of the mast stump */
export function foredeckWalk(s: number, t: number): boolean {
  if (s < COAMING.s1 + 0.12 || s > 2.5) return false;
  if (Math.abs(t) > hb(s) - 0.2) return false;
  if (Math.hypot(s - MAST.s, t - MAST.t) < MAST.r + 0.19) return false;
  return true;
}

/* ------------------------------------------------------------------ build */

export interface Sloop {
  group: THREE.Group;
  grid: DeckGrid;
  warp: Warp;
  /** warped world point of a model point */
  at(s: number, t: number, y: number): THREE.Vector3;
  coaming: THREE.Mesh;
  transom: THREE.Mesh;
}

export function buildSloop(a: AtelierContext, cam: Cam): Sloop {
  const group = a.group('sloop');
  const warp = hullWarp(cam);
  const at = (s: number, t: number, y: number) => warp.apply(boatWorld(s, t, y));

  // painted materials, registered by outline (sharks and the man are nearer and rank over the hull)
  const deckMat = paintOf(a, 'sloop', T.SLOOP, 10.2, '#9a6a45');
  const hullMat = paintOf(a, 'transom', T.TRANSOM, 7.6, '#4f7f74');
  const sailMat = paintOf(a, 'torn sail', T.SAIL, 9.9, '#d6c9a9');
  for (const m of [deckMat, hullMat, sailMat]) m.vertexColors = true;
  const rnd = seeded(1899);

  /* ---- outer hull: lofted sections from the raked transom to the stem ---- */
  const stations = [-3.0, -2.72, -2.4, -2.0, -1.5, -1.0, -0.5, 0, 0.5, 1.0, 1.5, 1.9, 2.2, 2.45, 2.65, 2.8, 2.9, 2.96, 3.0];
  const SEC = 22;
  const ring = (s: number): THREE.Vector3[] => {
    const out: THREE.Vector3[] = [];
    const r = rail(s);
    const b = bot(s);
    const h = Math.max(0.03, hb(s));
    for (let j = 0; j < SEC; j++) {
      const phi = (j / (SEC - 1)) * Math.PI; // 0: near rail, pi: far rail
      const c = Math.cos(phi);
      const t = h * Math.sign(c) * Math.pow(Math.abs(c), 0.55);
      const y = r - (r - b) * Math.pow(Math.sin(phi), 0.85);
      const ss = s <= -2.99 ? -3 + (0.25 * (r - y)) / (r - b + 1e-6) * 1.0 : s;
      out.push(at(ss, t, y));
    }
    return out;
  };
  const hullRings = stations.map(ring);
  {
    // open shell (sections are open at the deck): quads between stations, faces turned outward
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const green = new THREE.Color('#4c7d72');
    const white = new THREE.Color('#d2cdb8');
    const red = new THREE.Color('#9b3d23');
    const rubrail = new THREE.Color('#5a2a1f');
    stations.forEach((s, i) => {
      for (let j = 0; j < SEC; j++) {
        const p = hullRings[i][j];
        pos.push(p.x, p.y, p.z);
        const phi = (j / (SEC - 1)) * Math.PI;
        const yLocal = rail(s) - (rail(s) - bot(s)) * Math.pow(Math.sin(phi), 0.85);
        const c = yLocal > rail(s) - 0.07 ? rubrail : yLocal > 0.32 ? green : yLocal > 0.05 ? white : red;
        const k = 0.9 + 0.2 * rnd();
        col.push(c.r * k, c.g * k, c.b * k);
      }
    });
    for (let i = 0; i + 1 < stations.length; i++) {
      for (let j = 0; j + 1 < SEC; j++) {
        const a0 = i * SEC + j;
        const b0 = a0 + 1;
        const c0 = a0 + SEC;
        const d0 = c0 + 1;
        idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    faceAway(g, (p) => {
      // nearest point on the boat's centreline (the section's own middle, at mid height)
      let best = hullRings[0][0];
      let bd = Infinity;
      for (const r of hullRings) {
        const m = r[Math.floor(SEC / 2)].clone().lerp(r[0].clone().lerp(r[SEC - 1], 0.5), 0.5);
        const d = m.distanceToSquared(p);
        if (d < bd) {
          bd = d;
          best = m;
        }
      }
      return best;
    });
    g.computeVertexNormals();
    mesh('sloop:hull', g, hullMat, group);
  }
  /* ---- transom face (closes the aft ring) ---- */
  let transom: THREE.Mesh;
  {
    const r0 = hullRings[0];
    // a fan from the centroid, faced aft
    const c = new THREE.Vector3();
    for (const p of r0) c.add(p);
    c.divideScalar(r0.length);
    const pos: number[] = [c.x, c.y, c.z];
    for (const p of r0) pos.push(p.x, p.y, p.z);
    const idx: number[] = [];
    for (let j = 0; j + 1 < r0.length; j++) idx.push(0, j + 1, j + 2);
    idx.push(0, r0.length, 1);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tg.setIndex(idx);
    const aft = at(-3.6, 0, 0.5);
    faceAway(tg, () => c.clone().lerp(aft, -1));
    tg.computeVertexNormals();
    tint(tg, '#4f8174');
    transom = mesh('sloop:transom', tg, hullMat, group);
    // name board: dark band under the transom rail (ANNA ... KEY WEST is painted on it)
    const nb: V3[] = [];
    for (let k = 0; k <= 10; k++) {
      const tt = -0.74 + (1.48 * k) / 10;
      nb.push([-3.03, tt, 0.86 - 0.04 * Math.abs(tt)]);
    }
    const nbPts = nb.map(([s, t, y]) => at(s, t, y));
    const board = tube(nbPts, 0.06, 6, 0.045);
    tint(board, '#2b231c');
    mesh('sloop:name-board', board, hullMat, group);
  }
  /* ---- keel and deadwood ---- */
  {
    const ks: THREE.Vector3[][] = [];
    for (let i = 0; i <= 20; i++) {
      const s = -2.85 + (5.75 * i) / 20;
      const top = bot(s) + 0.05;
      const k = keel(s);
      const w = 0.07;
      ks.push([at(s, w, top), at(s, w, k), at(s, -w, k), at(s, -w, top)]);
    }
    const g = loftRings(ks);
    tint(g, '#7a3420');
    mesh('sloop:keel', g, hullMat, group);
  }

  /* ---- rail caps, bulwark insides and the deck ---- */
  const deckPos: number[] = [];
  const deckSt: number[] = [];
  const deckIdx: number[] = [];
  {
    const capCol = '#6a2c20';
    for (const side of [1, -1]) {
      const cap: THREE.Vector3[][] = [];
      const inner: THREE.Vector3[] = [];
      const lower: THREE.Vector3[] = [];
      for (let i = 0; i <= 60; i++) {
        const s = -2.98 + (5.9 * i) / 60;
        const h = hb(s);
        const r = rail(s);
        cap.push([at(s, side * h, r), at(s, side * h, r + 0.035), at(s, side * (h - 0.075), r + 0.035), at(s, side * (h - 0.075), r)]);
        inner.push(at(s, side * (h - 0.075), r));
        lower.push(at(s, side * (h - 0.075), deckY(s) - 0.02));
      }
      const g = loftRings(cap);
      tint(g, capCol);
      mesh(`sloop:rail-cap-${side > 0 ? 'near' : 'far'}`, g, deckMat, group);
      // bulwark inside face
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i < inner.length; i++) pos.push(inner[i].x, inner[i].y, inner[i].z, lower[i].x, lower[i].y, lower[i].z);
      for (let i = 0; i + 1 < inner.length; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      const bg = new THREE.BufferGeometry();
      bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      bg.setIndex(idx);
      const centre = (p: THREE.Vector3) => p.clone().addScaledVector(new THREE.Vector3(BOAT_PORT.x, 0, BOAT_PORT.y), -side * 3);
      faceToward(bg, centre);
      bg.computeVertexNormals();
      tint(bg, '#86482f');
      mesh(`sloop:bulwark-${side > 0 ? 'near' : 'far'}`, bg, deckMat, group);
      // stanchion heads along the inside
      for (let s = -2.6; s < 2.5; s += 0.62) {
        const h = hb(s) - 0.1;
        const g2 = beam(at(s, side * h, deckY(s)), at(s, side * h, rail(s) + 0.03), 0.06, 0.06);
        tint(g2, '#6e3826');
        mesh('sloop:stanchion', g2, deckMat, group);
      }
    }
    // the deck: planked grid with the hold cut out
    const NS = 118;
    const NT = 20;
    const plank = new THREE.Color('#b48b5c');
    const seam = new THREE.Color('#7b5a3a');
    const col: number[] = [];
    for (let i = 0; i <= NS; i++) {
      const s = -2.97 + (5.82 * i) / NS;
      for (let j = 0; j <= NT; j++) {
        const v = -1 + (2 * j) / NT;
        const t = v * (hb(s) - 0.07);
        const p = at(s, t, deckY(s));
        deckPos.push(p.x, p.y, p.z);
        deckSt.push(s, t);
        const board = Math.floor((t + 2) / 0.14);
        const k = 0.86 + 0.24 * ((board * 7919) % 13) / 13;
        const c = Math.abs(((t + 2) / 0.14) % 1 - 0.5) > 0.44 ? seam : plank;
        col.push(c.r * k, c.g * k, c.b * k);
      }
    }
    const inHold = (s: number, t: number) => s > HOLD.s0 && s < HOLD.s1 && Math.abs(t) < HOLD.t;
    for (let i = 0; i < NS; i++) {
      for (let j = 0; j < NT; j++) {
        const sc = deckSt[(i * (NT + 1) + j) * 2] + 2.91 / NS;
        const tc = (deckSt[(i * (NT + 1) + j) * 2 + 1] + deckSt[(i * (NT + 1) + j + 1) * 2 + 1]) / 2;
        if (inHold(sc, tc)) continue;
        const a0 = i * (NT + 1) + j;
        const b0 = a0 + 1;
        const c0 = a0 + NT + 1;
        const d0 = c0 + 1;
        deckIdx.push(a0, c0, b0, b0, c0, d0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(deckIdx);
    faceUp(g);
    g.computeVertexNormals();
    mesh('sloop:deck', g, deckMat, group);
  }
  const grid = rasterDeck(deckPos, deckSt, deckIdx, foredeckWalk);

  /* ---- hold: open well with the cargo of cane ---- */
  {
    const d = 0.72;
    const s0 = HOLD.s0;
    const s1 = HOLD.s1;
    const tt = HOLD.t;
    const dy = (s: number) => deckY(s);
    const box = (sA: number, sB: number, tA: number, tB: number, y0: number, y1: number, color: string, name: string) => {
      const ring2 = (s: number) => [at(s, tA, y0), at(s, tB, y0), at(s, tB, y1), at(s, tA, y1)];
      const g = loftRings([ring2(sA), ring2(sB)]);
      tint(g, color);
      return mesh(name, g, deckMat, group);
    };
    const yb = dy((s0 + s1) / 2) - d;
    box(s0 - 0.05, s1 + 0.05, -tt - 0.05, -tt, yb, dy(s0) + 0.12, '#3a2418', 'sloop:hold-wall');
    box(s0 - 0.05, s1 + 0.05, tt, tt + 0.05, yb, dy(s0) + 0.12, '#3a2418', 'sloop:hold-wall');
    box(s0 - 0.05, s0, -tt, tt, yb, dy(s0) + 0.12, '#3a2418', 'sloop:hold-wall');
    box(s1, s1 + 0.05, -tt, tt, yb, dy(s1) + 0.12, '#3a2418', 'sloop:hold-wall');
    box(s0, s1, -tt, tt, yb - 0.04, yb, '#1d130d', 'sloop:hold-floor');
    // cane lying in the hold
    for (let k = 0; k < 9; k++) {
      const sa = s0 + 0.08 + rnd() * 0.2;
      const sb = s1 - 0.08 - rnd() * 0.2;
      const t0 = (rnd() - 0.5) * 0.7;
      const t1 = (rnd() - 0.5) * 0.7;
      const y = yb + 0.06 + rnd() * 0.3;
      cane(a, group, deckMat, [at(sa, t0, y), at((sa + sb) / 2, (t0 + t1) / 2, y + 0.05), at(sb, t1, y + 0.02)], rnd);
    }
  }

  /* ---- companionway coaming, tilted with the hull (its upper rim is the "hatch" landmark) ---- */
  let coaming: THREE.Mesh;
  {
    const { s0, s1, t: tt, h } = COAMING;
    const w = 0.06;
    const geos: THREE.BufferGeometry[] = [];
    const side = (sA: number, sB: number, tA: number, tB: number) => {
      const r = (s: number) => [at(s, tA, deckY(s) - 0.02), at(s, tB, deckY(s) - 0.02), at(s, tB, deckY(s) + h), at(s, tA, deckY(s) + h)];
      geos.push(loftRings([r(sA), r(sB)]));
    };
    side(s0, s1, tt - w, tt);
    side(s0, s1, -tt, -tt + w);
    side(s0, s0 + w, -tt, tt);
    side(s1 - w, s1, -tt, tt);
    const all = geos.map((g) => g.toNonIndexed());
    const merged = mergeFlat(all);
    tint(merged, '#7b3b2b');
    coaming = mesh('sloop:companionway', merged, deckMat, group);
    // its dark well and a ladder inside
    const wellY = (s: number) => deckY(s) - 0.65;
    const wr = (s: number) => [at(s, -tt + w, wellY(s)), at(s, tt - w, wellY(s)), at(s, tt - w, wellY(s) + 0.03), at(s, -tt + w, wellY(s) + 0.03)];
    const wg = loftRings([wr(s0 + w), wr(s1 - w)]);
    tint(wg, '#1b120c');
    mesh('sloop:companion-well', wg, deckMat, group);
    for (const ts of [-0.2, 0.2]) {
      const g = beam(at(s0 + 0.12, ts, wellY(s0)), at(s0 + 0.34, ts, deckY(s0)), 0.05, 0.05);
      tint(g, '#5b3522');
      mesh('sloop:ladder', g, deckMat, group);
    }
    for (let k = 1; k <= 3; k++) {
      const f = k / 4;
      const s = s0 + 0.12 + 0.22 * f;
      const y = wellY(s0) + (deckY(s0) - wellY(s0)) * f;
      const g = beam(at(s, -0.22, y), at(s, 0.22, y), 0.05, 0.04);
      tint(g, '#6a3f27');
      mesh('sloop:ladder-step', g, deckMat, group);
    }
    // the displaced sliding hatch cover lying across the deck between companionway and hold
    const c = at(-0.06, -0.18, deckY(-0.06) + 0.2);
    const along = at(-0.06, -0.9, deckY(-0.06) + 0.31).sub(at(-0.06, 0.54, deckY(-0.06) + 0.1));
    const upv = at(-0.06, -0.18, deckY(-0.06) + 1).sub(at(-0.06, -0.18, deckY(-0.06)));
    const hg = orientedBox(c, [along.length(), 0.075, 0.56], along, upv);
    tint(hg, '#93564a');
    mesh('sloop:hatch-cover', hg, deckMat, group);
    // its two runners
    for (const ds of [-0.22, 0.22]) {
      const g = beam(at(-0.06 + ds, 0.54, deckY(-0.06) + 0.06), at(-0.06 + ds, -0.9, deckY(-0.06) + 0.27), 0.05, 0.06, upv);
      tint(g, '#6b3426');
      mesh('sloop:hatch-runner', g, deckMat, group);
    }
  }

  /* ---- torn sail heaped along the far side deck, draped over the rail at the bow end ---- */
  {
    const lumps: Array<[number, number, number, number, number, number]> = [
      [-0.32, -0.78, 0.2, 0.36, 0.26, 0.3],
      [0.1, -0.72, 0.26, 0.42, 0.3, 0.36],
      [0.55, -0.86, 0.22, 0.4, 0.26, 0.24],
      [0.82, -0.86, 0.24, 0.3, 0.28, 0.24],
    ];
    for (const [s, t, lift, rs, ry, rt] of lumps) {
      const c = at(s, t, deckY(s) + lift * 0.5);
      const g = ellipsoidGeo(new THREE.Vector3(), [rs, ry, rt], new THREE.Euler(0.3 * (rnd() - 0.5), rnd() * 3, 0.25 * (rnd() - 0.5)), 32);
      // folds: soft, heavy canvas creases of several sizes (no faceted paper lumps)
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const f = 1 + 0.07 * Math.sin(v.x * 17 + v.z * 9) * Math.cos(v.y * 13) + 0.035 * Math.sin(v.x * 31 - v.y * 23 + v.z * 19);
        p.setXYZ(i, v.x * f + c.x, Math.max(v.y * f, -ry * 0.55) + c.y, v.z * f + c.z);
      }
      g.computeVertexNormals();
      tint(g, (q) => new THREE.Color('#d9ceb2').multiplyScalar(0.82 + 0.25 * Math.sin(q.x * 11 + q.z * 7) ** 2));
      mesh('sloop:sail', g, sailMat, group);
    }
    // a torn tongue of canvas hanging outboard over the far rail
    const drape: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const f = k / 6;
      const sd = 0.05 + f * 0.85;
      drape.push(at(sd, -hb(sd) - 0.02, rail(sd) - 0.05 - 0.35 * Math.sin(f * Math.PI)));
    }
    // forward of the heap the torn sail lies spread flat over the far side of the foredeck (walkable
    // canvas, folds a few centimetres high), its loose edge rolled
    {
      const NS = 14;
      const NT = 8;
      const pos: number[] = [];
      const idx: number[] = [];
      const edge: THREE.Vector3[] = [];
      for (let i = 0; i <= NS; i++) {
        const s = 1.0 + (0.95 * i) / NS;
        const tOut = -hb(s) + 0.06;
        const tIn = -0.28 - 0.1 * Math.sin((i / NS) * Math.PI);
        for (let j = 0; j <= NT; j++) {
          const t = tOut + ((tIn - tOut) * j) / NT;
          const fold = 0.018 * Math.sin(s * 23 + t * 9) ** 2 + 0.01 * Math.sin(s * 41 - t * 17);
          const p = at(s, t, deckY(s) + 0.012 + Math.max(0, fold));
          pos.push(p.x, p.y, p.z);
        }
        edge.push(at(s, tIn, deckY(s) + 0.03));
      }
      for (let i = 0; i < NS; i++) {
        for (let j = 0; j < NT; j++) {
          const a0 = i * (NT + 1) + j;
          idx.push(a0, a0 + NT + 1, a0 + 1, a0 + 1, a0 + NT + 1, a0 + NT + 2);
        }
      }
      const cg = new THREE.BufferGeometry();
      cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      cg.setIndex(idx);
      faceUp(cg);
      cg.computeVertexNormals();
      tint(cg, (q) => new THREE.Color('#d4c8aa').multiplyScalar(0.8 + 0.25 * Math.sin(q.x * 13 + q.z * 5) ** 2));
      mesh('sloop:sail-spread', cg, sailMat, group);
      const rg = tube(edge, 0.03, 8);
      tint(rg, '#cdbf9f');
      mesh('sloop:sail-roll', rg, sailMat, group);
    }
    const dg = tube(drape, 0.12, 8, 0.03);
    tint(dg, '#cfc3a5');
    mesh('sloop:sail-drape', dg, sailMat, group);
  }

  /* ---- mast stump, lashings, bitts, broken bowsprit ---- */
  {
    const base = at(MAST.s, MAST.t, deckY(MAST.s) - 0.02);
    const top = at(MAST.s + 0.05, MAST.t, deckY(MAST.s) + 0.92);
    const g = tube([base, base.clone().lerp(top, 0.5), top], [MAST.r, MAST.r * 0.95, MAST.r * 0.9], 12);
    tint(g, '#a77a4c');
    mesh('sloop:mast-stump', g, deckMat, group);
    // splinters at the break
    const up = top.clone().sub(base).normalize();
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI * 2 + rnd() * 0.4;
      const side = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)).multiplyScalar(MAST.r * 0.7);
      const tip = top.clone().add(side).addScaledVector(up, 0.08 + rnd() * 0.22).addScaledVector(side, 0.3);
      const sg = tube([top.clone().add(side), tip], [0.03, 0.004], 5);
      tint(sg, '#c49a66');
      mesh('sloop:mast-splinter', sg, deckMat, group);
    }
    // rope lashings round the stump
    for (let k = 0; k < 5; k++) {
      const y = 0.25 + k * 0.07;
      const c = base.clone().lerp(top, y / 0.94);
      const pts: THREE.Vector3[] = [];
      for (let q = 0; q <= 16; q++) {
        const an = (q / 16) * Math.PI * 2;
        pts.push(c.clone().add(new THREE.Vector3(Math.cos(an) * (MAST.r + 0.02), 0.01 * Math.sin(an * 3), Math.sin(an) * (MAST.r + 0.02))));
      }
      const rg = tube(pts, 0.017, 6);
      tint(rg, '#4c3b2a');
      mesh('sloop:lashing', rg, deckMat, group);
    }
    // coil of halyard at the foot and a rope hanging toward the bow
    const coil: THREE.Vector3[] = [];
    for (let q = 0; q <= 60; q++) {
      const an = (q / 60) * Math.PI * 2 * 3;
      const rr = 0.26 + 0.04 * (q / 60);
      coil.push(at(MAST.s - 0.05 + Math.cos(an) * rr * 0.6, MAST.t + 0.28 + Math.sin(an) * rr * 0.5, deckY(MAST.s) + 0.03 + q * 0.0012));
    }
    const cg = tube(coil, 0.02, 6);
    tint(cg, '#55432f');
    mesh('sloop:halyard-coil', cg, deckMat, group);
    // bitts and the windlass bar at the stem head
    for (const tt of [-0.13, 0.13]) {
      const g2 = tube([at(2.72, tt, deckY(2.72) - 0.02), at(2.72, tt, deckY(2.72) + 0.3)], [0.055, 0.05], 10);
      tint(g2, '#6c2d20');
      mesh('sloop:bitt', g2, deckMat, group);
    }
    const bar = beam(at(2.72, -0.22, deckY(2.72) + 0.2), at(2.72, 0.22, deckY(2.72) + 0.2), 0.08, 0.08);
    tint(bar, '#8d4a30');
    mesh('sloop:windlass', bar, deckMat, group);
    // bowsprit, broken short beyond the stem
    const b0 = at(2.55, 0, rail(2.55) + 0.02);
    const b1 = at(3.75, 0, rail(3.0) + 0.16);
    const bg = tube([b0, b0.clone().lerp(b1, 0.5), b1], [0.075, 0.07, 0.062], 10);
    tint(bg, '#b98d52');
    mesh('sloop:bowsprit', bg, deckMat, group);
    const dir = b1.clone().sub(b0).normalize();
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2;
      const off = new THREE.Vector3(0, Math.cos(ang), 0).multiplyScalar(0.05).add(new THREE.Vector3(Math.sin(ang) * 0.05, 0, 0));
      const sg = tube([b1.clone().add(off), b1.clone().add(off).addScaledVector(dir, 0.08 + rnd() * 0.12)], [0.025, 0.004], 5);
      tint(sg, '#d0a870');
      mesh('sloop:bowsprit-splinter', sg, deckMat, group);
    }
    // the gammon lashing at the stem
    for (let k = 0; k < 3; k++) {
      const c = b0.clone().lerp(b1, 0.33 + k * 0.035);
      const pts: THREE.Vector3[] = [];
      for (let q = 0; q <= 14; q++) {
        const an = (q / 14) * Math.PI * 2;
        pts.push(c.clone().add(new THREE.Vector3(Math.sin(an) * 0.09, Math.cos(an) * 0.09, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), BOAT.yaw)));
      }
      const lg = tube(pts, 0.015, 5);
      tint(lg, '#463627');
      mesh('sloop:gammon', lg, deckMat, group);
    }
  }

  /* ---- sugar cane spilling from the hold across the near deck ---- */
  {
    const runs: Array<Array<[number, number, number]>> = [
      [[-0.6, 0.1, -0.25], [-0.45, 0.42, 0.13], [-0.25, 0.78, 0.04], [0.05, 0.95, 0.05]],
      [[-0.4, -0.05, -0.3], [-0.2, 0.43, 0.14], [0.1, 0.7, 0.04], [0.45, 0.85, 0.04]],
      [[-0.8, 0.0, -0.2], [-0.75, 0.43, 0.13], [-0.8, 0.8, 0.04], [-0.95, 1.0, 0.06]],
      [[-0.25, 0.2, -0.15], [-0.1, 0.44, 0.12], [0.35, 0.55, 0.05], [0.7, 0.62, 0.32]],
      [[-0.55, 0.3, 0.0], [-0.58, 0.45, 0.13], [-0.5, 0.9, 0.03], [-0.35, 1.04, 0.05]],
      [[-0.9, 0.25, -0.1], [-1.0, 0.45, 0.1], [-1.25, 0.75, 0.04], [-1.5, 0.95, 0.04]],
      [[-0.3, -0.25, -0.05], [0.0, -0.42, 0.14], [0.25, -0.55, 0.12]],
    ];
    for (const run of runs) cane(a, group, deckMat, run.map(([s, t, h]) => at(s, t, deckY(s) + h)), rnd);
  }

  /* ---- deck oddments: a gourd, a deadeye on the far rail, the main sheet coil under the man ---- */
  {
    const gg = ellipsoidGeo(at(-2.62, -0.55, deckY(-2.62) + 0.08), [0.09, 0.08, 0.08]);
    tint(gg, '#b88a52');
    mesh('sloop:gourd', gg, deckMat, group);
    const de = tube([at(-2.3, -hb(-2.3) - 0.03, rail(-2.3) - 0.05), at(-2.3, -hb(-2.3) - 0.03, rail(-2.3) - 0.2)], 0.06, 10);
    tint(de, '#2b211a');
    mesh('sloop:deadeye', de, deckMat, group);
    const sheet: THREE.Vector3[] = [];
    for (let q = 0; q <= 50; q++) {
      const an = (q / 50) * Math.PI * 2 * 2.6;
      const rr = 0.2 + 0.05 * (q / 50);
      sheet.push(at(-1.95 + Math.cos(an) * rr, -0.3 + Math.sin(an) * rr * 0.8, deckY(-1.95) + 0.03 + q * 0.0025));
    }
    const sg = tube(sheet, 0.025, 6);
    tint(sg, '#5b4935');
    mesh('sloop:main-sheet', sg, deckMat, group);
    // the bow lines that trail over the near bow into the sea
    for (const [s, tu] of [[2.35, [0.24, 0.666]], [2.15, [0.185, 0.682]]] as Array<[number, UV]>) {
      const top = at(s, hb(s) + 0.02, rail(s) + 0.03);
      const end = cam.onSea(tu[0], tu[1], 0.02);
      const mid = top.clone().lerp(end, 0.45);
      mid.y = Math.min(top.y, end.y) - 0.05;
      const pts = smoothPath([top, top.clone().lerp(mid, 0.4).setY(top.y - 0.25), mid, end], 5);
      const rg = tube(pts, 0.022, 6);
      tint(rg, '#3e3024');
      mesh('sloop:bow-line', rg, deckMat, group);
    }
  }

  return { group, grid, warp, at, coaming, transom };
}

const BOAT_PORT = new THREE.Vector2(-Math.sin(BOAT.yaw), Math.cos(BOAT.yaw));

/** one jointed cane stalk through points */
function cane(_a: AtelierContext, parent: THREE.Object3D, mat: THREE.Material, pts: THREE.Vector3[], rnd: () => number): void {
  const path = smoothPath(pts, 8);
  const radii = path.map((_, i) => 0.024 + (i % 5 === 0 ? 0.008 : 0));
  const g = tube(path, radii, 7);
  const ripe = rnd() > 0.55;
  const base = new THREE.Color(ripe ? '#c99a2e' : '#6c9a4a');
  const node = new THREE.Color(ripe ? '#b05a1c' : '#d9d2a0');
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / 7);
    const c = ring % 5 === 0 ? node : base;
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  mesh('sloop:cane', g, mat, parent);
}

/** orient every triangle so its normal points away from ref(centroid) */
function faceAway(g: THREE.BufferGeometry, ref: (p: THREE.Vector3) => THREE.Vector3): void {
  orient(g, (c, n) => n.dot(c.clone().sub(ref(c))) >= 0);
}
function faceToward(g: THREE.BufferGeometry, ref: (p: THREE.Vector3) => THREE.Vector3): void {
  orient(g, (c, n) => n.dot(ref(c).sub(c)) >= 0);
}
function faceUp(g: THREE.BufferGeometry): void {
  orient(g, (_c, n) => n.y >= 0);
}
function orient(g: THREE.BufferGeometry, ok: (c: THREE.Vector3, n: THREE.Vector3) => boolean): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const idx = g.getIndex();
  if (!idx) return;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i));
    b.fromBufferAttribute(pos, idx.getX(i + 1));
    c.fromBufferAttribute(pos, idx.getX(i + 2));
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const cen = a.clone().add(b).add(c).divideScalar(3);
    if (!ok(cen, n)) {
      const t = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, t);
    }
  }
  idx.needsUpdate = true;
}

/** merges non-indexed geometries carrying only position (normals recomputed) */
export function mergeFlat(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let n = 0;
  for (const g of list) n += g.getAttribute('position').count;
  const pos = new Float32Array(n * 3);
  let o = 0;
  for (const g of list) {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    pos.set(p.array as Float32Array, o);
    o += p.count * 3;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}


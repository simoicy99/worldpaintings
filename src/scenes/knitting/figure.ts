import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { noise3, smooth } from './shapes';

/**
 * Solid figure kit for the knitting sitter.
 *
 * Each body part is a signed-distance solid (negative inside) in the chair's own
 * frame; the parts of one garment are blended and polygonised into one closed,
 * watertight mesh (surface nets), so a skirt, a sleeve or a shoe has a real
 * inside and outside from every side. Its own colour is laid as soft, directional
 * brush strokes in Morisot's sampled pigments; where the painter saw a surface it
 * wears the canvas instead (see wearSeen).
 */

export type V3 = [number, number, number];
export type Sdf = (x: number, y: number, z: number) => number;

/* ------------------------------------------------------------------ solids */

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Ellipsoid with radii along an orthonormal basis built from `ex` and `ey` (default the frame axes). */
export function ell(c: V3, r: V3, ex: V3 = [1, 0, 0], ey: V3 = [0, 1, 0]): Sdf {
  const bx = norm(ex);
  const by = norm(sub(ey, [bx[0] * dot(ey, bx), bx[1] * dot(ey, bx), bx[2] * dot(ey, bx)]));
  const bz = cross(bx, by);
  const [r0, r1, r2] = r;
  return (x, y, z) => {
    const dx = x - c[0];
    const dy = y - c[1];
    const dz = z - c[2];
    const lx = dx * bx[0] + dy * bx[1] + dz * bx[2];
    const ly = dx * by[0] + dy * by[1] + dz * by[2];
    const lz = dx * bz[0] + dy * bz[1] + dz * bz[2];
    const k0 = Math.hypot(lx / r0, ly / r1, lz / r2);
    const k1 = Math.hypot(lx / (r0 * r0), ly / (r1 * r1), lz / (r2 * r2));
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(r0, r1, r2);
  };
}

/** Round-ended tapered limb from a to b. */
export function limb(a: V3, b: V3, ra: number, rb: number): Sdf {
  const e = sub(b, a);
  const l2 = Math.max(1e-9, dot(e, e));
  return (x, y, z) => {
    const px = x - a[0];
    const py = y - a[1];
    const pz = z - a[2];
    const t = Math.min(1, Math.max(0, (px * e[0] + py * e[1] + pz * e[2]) / l2));
    return Math.hypot(px - e[0] * t, py - e[1] * t, pz - e[2] * t) - (ra + (rb - ra) * t);
  };
}

/** Smooth union with blend radius k. */
export function blend(k: number, ...s: Sdf[]): Sdf {
  return (x, y, z) => {
    let d = s[0](x, y, z);
    for (let i = 1; i < s.length; i++) {
      const e = s[i](x, y, z);
      const h = Math.max(0, k - Math.abs(d - e)) / k;
      d = Math.min(d, e) - h * h * k * 0.25;
    }
    return d;
  };
}

/** Pushes a solid in and out by soft noise lumps (cloth folds, ruffles, yarn). */
export const lumpy = (s: Sdf, amp: number, scale: number, seed = 0): Sdf => (x, y, z) =>
  s(x, y, z) - amp * (noise3(x / scale + seed, y / scale - seed, z / scale) + 0.5 * noise3((2.3 * x) / scale, (2.3 * y) / scale + seed, (2.3 * z) / scale) - 0.75);

/** Union of many small spheres, bucketed so it stays cheap. */
function spheres(list: Array<{ c: V3; r: number }>, k: number): Sdf {
  const cell = 0.04;
  const map = new Map<string, number[]>();
  list.forEach((s, i) => {
    const reach = s.r + k;
    for (let x = Math.floor((s.c[0] - reach) / cell); x <= Math.floor((s.c[0] + reach) / cell); x++)
      for (let y = Math.floor((s.c[1] - reach) / cell); y <= Math.floor((s.c[1] + reach) / cell); y++)
        for (let z = Math.floor((s.c[2] - reach) / cell); z <= Math.floor((s.c[2] + reach) / cell); z++) {
          const key = `${x},${y},${z}`;
          const b = map.get(key);
          if (b) b.push(i);
          else map.set(key, [i]);
        }
  });
  return (x, y, z) => {
    const b = map.get(`${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`);
    if (!b) return cell;
    let d = cell;
    for (const i of b) {
      const s = list[i];
      const e = Math.hypot(x - s.c[0], y - s.c[1], z - s.c[2]) - s.r;
      const h = Math.max(0, k - Math.abs(d - e)) / k;
      d = Math.min(d, e) - h * h * k * 0.25;
    }
    return d;
  };
}

/* ------------------------------------------------------------------ paint */

export interface Brush {
  /** pigments sampled from the canvas, sRGB hex */
  colors: string[];
  /** stroke direction (frame coordinates) */
  dir: V3 | ((x: number, y: number, z: number) => V3);
  /** stroke length and width, metres */
  len: number;
  wid: number;
  seed: number;
}

function hash(a: number, b: number, c: number): number {
  const h = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return h - Math.floor(h);
}

/** Colour (linear) of a brush stroke field at a point: long soft dabs that change pigment across their width. */
function stroke(b: Brush, x: number, y: number, z: number, nrm: V3, out: THREE.Color, cols: THREE.Color[]): THREE.Color {
  const d0 = norm(typeof b.dir === 'function' ? b.dir(x, y, z) : b.dir);
  // the brush lies on the surface: its direction is the wanted one flattened onto the tangent plane
  const dn = dot(d0, nrm);
  let d = sub(d0, [nrm[0] * dn, nrm[1] * dn, nrm[2] * dn]);
  if (Math.hypot(d[0], d[1], d[2]) < 0.2) d = cross(nrm, Math.abs(nrm[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
  d = norm(d);
  const across = norm(cross(nrm, d));
  const s = (x * d[0] + y * d[1] + z * d[2]) / b.len;
  const t1 = (x * across[0] + y * across[1] + z * across[2]) / b.wid;
  const t2 = (x * nrm[0] + y * nrm[1] + z * nrm[2]) / b.wid;
  // rows of strokes across the surface, each row broken into dabs along its length; every dab
  // takes one pigment, and its ends and sides melt into the neighbours as wet paint does
  const w1 = t1 + (noise3(s * 0.5 + b.seed, t1 * 0.15, t2 * 0.15) - 0.5) * 1.1;
  const r1 = Math.floor(w1);
  const r2 = 0;
  const along = s + hash(r1, r2, b.seed) * 7;
  const seg = Math.floor(along);
  const pick = (dr: number, ds: number) => cols[Math.min(cols.length - 1, Math.floor(Math.pow(hash(r1 + dr, r2, seg + ds + 31 * b.seed), 1.3) * cols.length))];
  out.copy(pick(0, 0));
  const fs = along - seg;
  if (fs < 0.18) out.lerp(pick(0, -1), 0.5 * (1 - fs / 0.18));
  else if (fs > 0.82) out.lerp(pick(0, 1), 0.5 * ((fs - 0.82) / 0.18));
  const fw = w1 - r1;
  if (fw < 0.2) out.lerp(pick(-1, 0), 0.45 * (1 - fw / 0.2));
  else if (fw > 0.8) out.lerp(pick(1, 0), 0.45 * ((fw - 0.8) / 0.2));
  return out;
}

/* ------------------------------------------------------------------ meshing */

export interface Part {
  name: string;
  sdf: Sdf;
  brush: Brush;
  /** which mesh of the figure it belongs to */
  mesh: string;
}

/** Surface nets over `f` in the box lo..hi: a closed, oriented triangle mesh with SDF normals. */
export function polygonize(f: Sdf, lo: V3, hi: V3, step: number): { pos: Float32Array; nrm: Float32Array; index: Uint32Array } {
  const nx = Math.ceil((hi[0] - lo[0]) / step) + 1;
  const ny = Math.ceil((hi[1] - lo[1]) / step) + 1;
  const nz = Math.ceil((hi[2] - lo[2]) / step) + 1;
  const val = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  const B = 4;
  const half = (step * B * Math.sqrt(3)) / 2;
  for (let k0 = 0; k0 < nz; k0 += B)
    for (let j0 = 0; j0 < ny; j0 += B)
      for (let i0 = 0; i0 < nx; i0 += B) {
        const i1 = Math.min(nx - 1, i0 + B);
        const j1 = Math.min(ny - 1, j0 + B);
        const k1 = Math.min(nz - 1, k0 + B);
        const c = f(lo[0] + ((i0 + i1) / 2) * step, lo[1] + ((j0 + j1) / 2) * step, lo[2] + ((k0 + k1) / 2) * step);
        const far = Math.abs(c) > 1.6 * half;
        for (let k = k0; k <= k1; k++)
          for (let j = j0; j <= j1; j++)
            for (let i = i0; i <= i1; i++) {
              // the box faces are always outside, so every mesh closes
              const edge = i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1;
              val[at(i, j, k)] = edge ? Math.max(step, Math.abs(c)) : far ? c : f(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
            }
      }
  const cid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cat = (i: number, j: number, k: number) => (k * (ny - 1) + j) * (nx - 1) + i;
  const pos: number[] = [];
  const corners: Array<[number, number, number]> = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges: Array<[number, number]> = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let neg = 0;
        for (let c = 0; c < 8; c++) {
          cv[c] = val[at(i + corners[c][0], j + corners[c][1], k + corners[c][2])];
          if (cv[c] < 0) neg++;
        }
        if (neg === 0 || neg === 8) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [p, q] of edges) {
          if (cv[p] < 0 === cv[q] < 0) continue;
          const t = cv[p] / (cv[p] - cv[q]);
          sx += corners[p][0] + (corners[q][0] - corners[p][0]) * t;
          sy += corners[p][1] + (corners[q][1] - corners[p][1]) * t;
          sz += corners[p][2] + (corners[q][2] - corners[p][2]) * t;
          n++;
        }
        cid[cat(i, j, k)] = pos.length / 3;
        pos.push(lo[0] + (i + sx / n) * step, lo[1] + (j + sy / n) * step, lo[2] + (k + sz / n) * step);
      }
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const v0 = val[at(i, j, k)];
        if (v0 < 0 !== val[at(i + 1, j, k)] < 0) quad(cid[cat(i, j - 1, k - 1)], cid[cat(i, j, k - 1)], cid[cat(i, j, k)], cid[cat(i, j - 1, k)], v0 >= 0);
      }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = val[at(i, j, k)];
        if (v0 < 0 !== val[at(i, j + 1, k)] < 0) quad(cid[cat(i - 1, j, k - 1)], cid[cat(i - 1, j, k)], cid[cat(i, j, k)], cid[cat(i, j, k - 1)], v0 >= 0);
      }
  for (let k = 0; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = val[at(i, j, k)];
        if (v0 < 0 !== val[at(i, j, k + 1)] < 0) quad(cid[cat(i - 1, j - 1, k)], cid[cat(i, j - 1, k)], cid[cat(i, j, k)], cid[cat(i - 1, j, k)], v0 >= 0);
      }
  const P = new Float32Array(pos);
  const N = new Float32Array(pos.length);
  const e = step * 0.5;
  for (let v = 0; v < P.length; v += 3) {
    const x = P[v];
    const y = P[v + 1];
    const z = P[v + 2];
    const g = norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)]);
    N.set(g, v);
  }
  return { pos: P, nrm: N, index: new Uint32Array(index) };
}

/* ------------------------------------------------------------------ the figure in its chair frame */

export interface Frame {
  /** ground point of the reference back post */
  o: THREE.Vector3;
  /** along the chair back (frame x) */
  s: THREE.Vector3;
  /** forward from the back to the front of the seat (frame z) */
  f: THREE.Vector3;
}

export const toWorld = (fr: Frame, p: V3, out = new THREE.Vector3()): THREE.Vector3 =>
  out.set(fr.o.x + fr.s.x * p[0] + fr.f.x * p[2], fr.o.y + p[1], fr.o.z + fr.s.z * p[0] + fr.f.z * p[2]);

export const toFrame = (fr: Frame, w: THREE.Vector3): V3 => {
  const dx = w.x - fr.o.x;
  const dz = w.z - fr.o.z;
  return [dx * fr.s.x + dz * fr.s.z, w.y - fr.o.y, dx * fr.f.x + dz * fr.f.z];
};

function insideRing(r: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function ringGap(r: ReadonlyArray<readonly [number, number]>, u: number, v: number, aspect: number): number {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const ax = r[j][0];
    const ay = r[j][1] / aspect;
    const ex = r[i][0] - ax;
    const ey = r[i][1] / aspect - ay;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * ex + (v / aspect - ay) * ey) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - u, ay + ey * t - v / aspect));
  }
  return best;
}

export interface Trace {
  name: string;
  outline: [number, number][];
  /** forward depth that ranks its paint (nearer hides farther) */
  depth: number;
  /** forward depths between which its parts lie */
  span: [number, number];
  /** pigment of its unseen sides (the kit mixes 60 % of it into every side colour) */
  own: string;
  meshes: string[];
  /** painted region of an occluder (the hat) that hides the figure's parts below it: the carve keeps them */
  open?: ReadonlyArray<readonly [number, number]>;
}

/**
 * Makes sure that from the painter's eye every pixel of a traced outline (with the
 * kit's erase pad) shows one of its own parts in front of any part ranked behind
 * it: where the modelled body falls short of the painted silhouette, a soft lump of
 * the nearest part is added on that ray. Returns how many lumps it took.
 */
function cover(a: AtelierContext, fr: Frame, tr: Trace, own: Part[], behind: Sdf | null, pad: number): string {
  const aspect = a.size.aspect;
  const self = (x: number, y: number, z: number) => {
    let d = Infinity;
    for (const p of own) d = Math.min(d, p.sdf(x, y, z));
    return d;
  };
  let u0 = 1;
  let u1 = 0;
  let v0 = 1;
  let v1 = 0;
  for (const [u, v] of tr.outline) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const g = 0.0065;
  const lumps: Array<{ c: V3; r: number; part: number }> = [];
  const bins = new Map<string, number>();
  const miss = new Map<string, number>();
  const steps = 64;
  const w = new THREE.Vector3();
  for (let v = v0 - pad; v <= v1 + pad; v += g * aspect) {
    if (v < 0.003 || v > 0.997) continue;
    for (let u = u0 - pad; u <= u1 + pad; u += g) {
      if (u < 0.003 || u > 0.997) continue;
      if (!insideRing(tr.outline, u, v) && ringGap(tr.outline, u, v, aspect) > pad) continue;
      const A = toFrame(fr, w.copy(a.pixel(u, v, tr.span[0])));
      const B = toFrame(fr, w.copy(a.pixel(u, v, tr.span[1])));
      let tBack = 1;
      if (behind) {
        for (let i = 0; i <= steps; i++) {
          const p = lerp3(A, B, i / steps);
          if (behind(p[0], p[1], p[2]) < 0) {
            tBack = i / steps;
            break;
          }
        }
      }
      let best = Infinity;
      let bestT = 0;
      let hit = false;
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.max(0, tBack - 0.004);
        const p = lerp3(A, B, t);
        const d = self(p[0], p[1], p[2]);
        if (d < 0) {
          hit = true;
          break;
        }
        if (d < best) {
          best = d;
          bestT = t;
        }
      }
      if (hit) continue;
      const bin = `${Math.floor(u * 20)},${Math.floor(v * 20)}`;
      if (best > 0.09) {
        miss.set(bin, (miss.get(bin) ?? 0) + 1);
        continue;
      }
      bins.set(bin, (bins.get(bin) ?? 0) + 1);
      const c = lerp3(A, B, bestT);
      let part = 0;
      let pd = Infinity;
      own.forEach((p, i) => {
        const d = p.sdf(c[0], c[1], c[2]);
        if (d < pd) {
          pd = d;
          part = i;
        }
      });
      lumps.push({ c, r: best + 0.009, part });
    }
  }
  own.forEach((p, i) => {
    const mine = lumps.filter((l) => l.part === i);
    if (mine.length) p.sdf = blend(0.035, p.sdf, spheres(mine, 0.03));
  });
  const fmt = (m: Map<string, number>) => [...m.entries()].filter(([, n]) => n > 3).map(([k, n]) => `${k}:${n}`).join(' ');
  return `${lumps.length} lumps [${fmt(bins)}] misses [${fmt(miss)}]`;
}

const smax = (a: number, b: number, k: number): number => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.max(a, b) + h * h * k * 0.25;
};

export interface Built {
  meshes: Map<string, THREE.Mesh>;
  groups: Map<string, THREE.Group>;
  lumps: Record<string, string>;
  /** signed distance (image widths, negative inside) to the figure's painted outline */
  outline: (u: number, v: number) => number;
}

/**
 * Builds the figure: registers each trace with the kit (erased from the ground
 * paint, ranked for occlusion; its thin kit slab hidden), covers it, and meshes
 * every garment as a closed solid painted with its own strokes.
 */
export function buildSolids(a: AtelierContext, fr: Frame, traces: Trace[], parts: Part[], grids: Record<string, { lo: V3; hi: V3; step: number }>): Built {
  const order = traces.slice().sort((p, q) => q.depth - p.depth);
  const groups = new Map<string, THREE.Group>();
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  for (const tr of traces) {
    const g = a.relief({ name: tr.name, outline: tr.outline, depth: tr.depth, thickness: 0.02, color: tr.own, shape: 'hard', base: false });
    let mat: THREE.MeshStandardMaterial | null = null;
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.visible = false;
      m.castShadow = false;
      if (!mat) mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    });
    const mm = mat ?? a.material(tr.own);
    mm.color.set('#ffffff');
    mm.vertexColors = true;
    groups.set(tr.name, g);
    mats.set(tr.name, mm);
  }
  // nearest trace first: each is covered in front of the parts of every trace ranked behind it
  const lumps: Record<string, string> = {};
  const t0 = performance.now();
  const pad = 0.0062;
  order.forEach((tr, i) => {
    const own = parts.filter((p) => tr.meshes.includes(p.mesh));
    const later = order.slice(0, i).flatMap((t) => parts.filter((p) => t.meshes.includes(p.mesh)));
    const behind: Sdf | null = later.length
      ? (x, y, z) => {
          let d = Infinity;
          for (const p of later) d = Math.min(d, p.sdf(x, y, z));
          return d;
        }
      : null;
    lumps[tr.name] = cover(a, fr, tr, own, behind, pad);
  });

  lumps.coverMs = String(Math.round(performance.now() - t0));
  // nothing of her may stand outside her painted silhouette at the painter's eye (it would carry the
  // paint of the roses or the gravel behind her): every traced garment is cut to the figure's outline
  // the carve keeps everything inside a painted outline and inside any occluder that hides it
  const rings: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = traces.flatMap((t) => (t.open ? [t.outline, t.open] : [t.outline]));
  const P = new THREE.Vector3();
  const tanH = Math.tan((15 * Math.PI) / 180) * a.size.aspect;
  // signed distance to the figure's outline, in image widths, sampled once on a grid over the image
  const GW = 420;
  const GH = Math.round(GW / a.size.aspect);
  const field = new Float32Array(GW * GH);
  for (let j = 0; j < GH; j++)
    for (let i = 0; i < GW; i++) {
      const u = (i + 0.5) / GW;
      const v = (j + 0.5) / GH;
      let inside = false;
      let g = Infinity;
      for (const r of rings) {
        if (insideRing(r, u, v)) inside = true;
        g = Math.min(g, ringGap(r, u, v, a.size.aspect));
      }
      field[j * GW + i] = inside ? -g : g;
    }
  const sample = (u: number, v: number): number => {
    const x = Math.min(GW - 1.001, Math.max(0, u * GW - 0.5));
    const y = Math.min(GH - 1.001, Math.max(0, v * GH - 0.5));
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = x - i;
    const fy = y - j;
    const k = j * GW + i;
    return (field[k] * (1 - fx) + field[k + 1] * fx) * (1 - fy) + (field[k + GW] * (1 - fx) + field[k + GW + 1] * fx) * fy;
  };
  const carve: Sdf | null = rings.length
    ? (x, y, z) => {
        toWorld(fr, [x, y, z], P);
        const q = a.project(P);
        if (!q || q.v > 0.985 || q.v < 0.01 || q.u < 0.005 || q.u > 0.995) return -1;
        return 2 * tanH * Math.max(0.3, -P.z) * sample(q.u, q.v) - 0.004;
      }
    : null;
  const meshes = new Map<string, THREE.Mesh>();
  const w = new THREE.Vector3();
  for (const [name, grid] of Object.entries(grids)) {
    const mine = parts.filter((p) => p.mesh === name);
    if (!mine.length) continue;
    const tr = traces.find((t) => t.meshes.includes(name));
    const f: Sdf = (x, y, z) => {
      let d = Infinity;
      for (const p of mine) d = Math.min(d, p.sdf(x, y, z));
      return d;
    };
    const k = blend(0.012, ...mine.map((p) => p.sdf));
    const body = mine.length > 1 ? k : f;
    const shape: Sdf = carve && tr ? (x, y, z) => smax(body(x, y, z), carve(x, y, z), 0.015) : body;
    const { pos, nrm, index } = polygonize(shape, grid.lo, grid.hi, grid.step);
    const n = pos.length / 3;
    const wp = new Float32Array(n * 3);
    const wn = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const own = new THREE.Color(tr?.own ?? '#ffffff');
    const palettes = mine.map((p) => p.brush.colors.map((c) => new THREE.Color(c)));
    const c = new THREE.Color();
    const c2 = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3];
      const y = pos[i * 3 + 1];
      const z = pos[i * 3 + 2];
      toWorld(fr, [x, y, z], w);
      wp.set([w.x, w.y, w.z], i * 3);
      const nx = nrm[i * 3];
      const nz = nrm[i * 3 + 2];
      const nv: V3 = [nx, nrm[i * 3 + 1], nz];
      wn.set([fr.s.x * nx + fr.f.x * nz, nrm[i * 3 + 1], fr.s.z * nx + fr.f.z * nz], i * 3);
      // pigment of the nearest part, softly blended into the next one across a seam
      let b0 = 0;
      let d0 = Infinity;
      let b1 = 0;
      let d1 = Infinity;
      mine.forEach((p, j) => {
        const d = p.sdf(x, y, z);
        if (d < d0) {
          b1 = b0;
          d1 = d0;
          b0 = j;
          d0 = d;
        } else if (d < d1) {
          b1 = j;
          d1 = d;
        }
      });
      stroke(mine[b0].brush, x, y, z, nv, c, palettes[b0]);
      if (b1 !== b0 && d1 - d0 < 0.008) {
        stroke(mine[b1].brush, x, y, z, nv, c2, palettes[b1]);
        c.lerp(c2, 0.5 * (1 - (d1 - d0) / 0.008));
      }
      // the kit lays 60 % of the trace's own pigment over every side colour: pre-compensate
      if (tr) col.set([(c.r - 0.6 * own.r) / 0.4, (c.g - 0.6 * own.g) / 0.4, (c.b - 0.6 * own.b) / 0.4], i * 3);
      else col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(wp, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(wn, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(n), 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    geo.computeBoundingSphere();
    let mat: THREE.MeshStandardMaterial;
    if (tr) mat = mats.get(tr.name) as THREE.MeshStandardMaterial;
    else {
      mat = a.material('#ffffff');
      mat.vertexColors = true;
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `${tr?.name ?? 'sitter'}:${name}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    (tr ? (groups.get(tr.name) as THREE.Group) : a.group(`sitter-${name}`)).add(mesh);
    meshes.set(name, mesh);
    lumps[`mesh ${name}`] = `${n} verts ${Math.round(performance.now() - t0)} ms`;
  }
  return { meshes, groups, lumps, outline: sample };
}

/**
 * The canvas is worn only where the painter could actually see the surface: facing
 * him and not hidden behind anything nearer (a depth image of `occluders` from his eye).
 */
export function wearSeen(a: AtelierContext, meshes: THREE.Mesh[], occluders: THREE.Object3D[], outline?: (u: number, v: number) => number): void {
  const BW = 480;
  const BH = Math.round(BW / a.size.aspect);
  const buf = new Float32Array(BW * BH).fill(Infinity);
  const eye = a.eye;
  const v = new THREE.Vector3();
  const tri: Array<[number, number, number]> = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const root of occluders) {
    root.updateWorldMatrix(true, true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.visible) return;
      const pos = m.geometry.getAttribute('position');
      const idx = m.geometry.index;
      const count = idx ? idx.count : pos.count;
      const pv = (i: number, k: number) => {
        v.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
        const q = a.project(v);
        tri[k][0] = q ? q.u * BW : NaN;
        tri[k][1] = q ? q.v * BH : NaN;
        tri[k][2] = q ? v.distanceTo(eye) : NaN;
      };
      for (let t = 0; t + 2 < count; t += 3) {
        pv(t, 0);
        pv(t + 1, 1);
        pv(t + 2, 2);
        const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = tri;
        if (!(az > 0 && bz > 0 && cz > 0)) continue;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        const x1 = Math.min(BW - 1, Math.ceil(Math.max(ax, bx, cx)));
        const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
        const y1 = Math.min(BH - 1, Math.ceil(Math.max(ay, by, cy)));
        if (x0 > x1 || y0 > y1 || x1 - x0 > 200) continue;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) continue;
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
            const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
            const w2 = 1 - w0 - w1;
            if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) continue;
            const z = w0 * az + w1 * bz + w2 * cz;
            const k = y * BW + x;
            if (z < buf[k]) buf[k] = z;
          }
      }
    });
  }
  const n = new THREE.Vector3();
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const pos = m.geometry.getAttribute('position');
    const nor = m.geometry.getAttribute('normal');
    const flags = m.geometry.getAttribute('aPaint') as THREE.BufferAttribute | undefined;
    if (!flags) continue;
    const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      const dist = v.distanceTo(eye);
      const facing = (n.x * (eye.x - v.x) + n.y * (eye.y - v.y) + n.z * (eye.z - v.z)) / dist;
      const q = a.project(v);
      let seen = 0;
      if (q && q.u > 0 && q.u < 1 && q.v > 0 && q.v < 1) {
        const x = Math.min(BW - 1, Math.floor(q.u * BW));
        const y = Math.min(BH - 1, Math.floor(q.v * BH));
        seen = dist <= buf[y * BW + x] + 0.012 ? 1 : 0;
        // just outside the painted outline the canvas holds roses or gravel, not her
        if (outline) seen *= 1 - smooth(-0.004, 0.0015, outline(q.u, q.v));
      }
      // grazing faces keep the paint too, so no rim of side colour outlines her at the painter's eye
      flags.setX(i, seen * smooth(-0.3, -0.02, facing));
    }
    flags.needsUpdate = true;
  }
}

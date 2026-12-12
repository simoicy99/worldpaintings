import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Modelling tools for Rousseau's jungle: a vertex-painted sculpting buffer and
 * the plants built with it (sword rosettes, black stems with arching branches
 * and banana leaves, tufted plumes, hanging bell flowers, lotus and star
 * flowers, feather palms, grass, boulders). Everything is plain geometry.
 */

export type V3 = THREE.Vector3;
export const V = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);
export const C = (hex: string): THREE.Color => new THREE.Color(hex);

/** Deterministic sequence in 0..1. */
export function sequence(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const UP = V(0, 1, 0);
const ICO: Record<number, Float32Array> = {};
function ico(detail: number): Float32Array {
  if (!ICO[detail]) {
    const g = new THREE.IcosahedronGeometry(1, detail);
    ICO[detail] = (g.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
    g.dispose();
  }
  return ICO[detail];
}

export type Profile = 'sword' | 'leaf' | 'grass' | 'petal';

export interface BladeOptions {
  profile?: Profile;
  c0: THREE.Color;
  c1?: THREE.Color;
  /** depth of the V fold along the midrib as a fraction of the local width */
  fold?: number;
  /** across direction at the base; defaults to horizontal, perpendicular to the blade */
  side?: V3;
  /** paint cross bands in this colour */
  bands?: THREE.Color;
  /** midrib colour */
  rib?: THREE.Color;
  /**
   * painted leaf: the blade carries its own leaf coordinates (along, across, 1) so the leaf
   * material can lay the midrib and parallel vein strokes and paint the underside (see leafMaterial)
   */
  painted?: boolean;
}

const TMP = new THREE.Color();
const NO_LEAF = [0, 0, 0] as const;

export class Sculpt {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  /** per vertex: along the leaf (0 at the stalk, 1 at the tip), across (-1..1, 0 on the midrib), painted-leaf flag */
  readonly leaf: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  rollback(count: number): void {
    this.pos.length = count * 3;
    this.col.length = count * 3;
    this.leaf.length = count * 3;
  }

  vertex(i: number, out: V3): V3 {
    return out.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
  }

  private push(p: V3, c: THREE.Color, l: readonly number[] = NO_LEAF): void {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(c.r, c.g, c.b);
    this.leaf.push(l[0], l[1], l[2]);
  }

  tri(a: V3, b: V3, c: V3, ca: THREE.Color, cb = ca, cc = ca, la?: readonly number[], lb?: readonly number[], lc?: readonly number[]): void {
    this.push(a, ca, la);
    this.push(b, cb, lb);
    this.push(c, cc, lc);
  }

  quad(a: V3, b: V3, c: V3, d: V3, ca: THREE.Color, cb = ca, cc = cb, cd = ca, l?: [readonly number[], readonly number[], readonly number[], readonly number[]]): void {
    this.tri(a, b, c, ca, cb, cc, l?.[0], l?.[1], l?.[2]);
    this.tri(a, c, d, ca, cc, cd, l?.[0], l?.[2], l?.[3]);
  }

  /** Round tapering limb through the points. */
  tube(points: V3[], r0: number, r1: number, c0: THREE.Color, c1 = c0, radial = 7, cap = true): void {
    const n = points.length;
    if (n < 2) return;
    const rings: V3[][] = [];
    const cols: THREE.Color[] = [];
    let ref = V(0.31, 0.05, 0.95).normalize();
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const tan = points[Math.min(n - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
      let nx = ref.clone().sub(tan.clone().multiplyScalar(ref.dot(tan)));
      if (nx.lengthSq() < 1e-6) nx = V(1, 0, 0).sub(tan.clone().multiplyScalar(tan.x));
      nx.normalize();
      ref = nx;
      const ny = tan.clone().cross(nx);
      const r = r0 + (r1 - r0) * t;
      const ring: V3[] = [];
      for (let k = 0; k < radial; k++) {
        const a = (k / radial) * Math.PI * 2;
        ring.push(points[i].clone().addScaledVector(nx, Math.cos(a) * r).addScaledVector(ny, Math.sin(a) * r));
      }
      rings.push(ring);
      cols.push(c0.clone().lerp(c1, t));
    }
    for (let i = 0; i + 1 < n; i++) {
      for (let k = 0; k < radial; k++) {
        const k1 = (k + 1) % radial;
        this.quad(rings[i][k], rings[i][k1], rings[i + 1][k1], rings[i + 1][k], cols[i], cols[i], cols[i + 1], cols[i + 1]);
      }
    }
    if (cap) {
      const top = rings[n - 1];
      const lid = cols[n - 1].clone().multiplyScalar(1.5);
      for (let k = 1; k + 1 < radial; k++) this.tri(top[0], top[k], top[k + 1], lid);
    }
  }

  /** A leaf blade along the centre line: three vertices across, folded on the midrib. */
  blade(points: V3[], width: number, o: BladeOptions): void {
    const n = points.length;
    if (n < 2) return;
    const profile = o.profile ?? 'sword';
    const c1 = o.c1 ?? o.c0;
    const fold = o.fold ?? 0.18;
    const rows: [V3, V3, V3][] = [];
    const cols: [THREE.Color, THREE.Color][] = [];
    const tees: number[] = [];
    let side = o.side ? o.side.clone().normalize() : null;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const tan = points[Math.min(n - 1, i + 1)].clone().sub(points[Math.max(0, i - 1)]).normalize();
      let s = side ? side.clone() : tan.clone().cross(UP);
      if (s.lengthSq() < 1e-4) s = V(1, 0, 0);
      s.sub(tan.clone().multiplyScalar(s.dot(tan))).normalize();
      side = s;
      const nrm = s.clone().cross(tan).normalize();
      let w: number;
      if (profile === 'leaf') w = Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.6);
      else if (profile === 'petal') w = Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)), 0.8);
      else if (profile === 'grass') w = Math.pow(1 - t, 0.6) * (0.55 + 0.45 * Math.min(1, t * 5));
      else w = (0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, t * 1.5))) * (1 - Math.pow(t, 2.6));
      const hw = (width * w) / 2;
      rows.push([
        points[i].clone().addScaledVector(s, -hw).addScaledVector(nrm, fold * hw),
        points[i].clone().addScaledVector(nrm, -fold * hw),
        points[i].clone().addScaledVector(s, hw).addScaledVector(nrm, fold * hw),
      ]);
      const edge = o.c0.clone().lerp(c1, t);
      if (o.bands && Math.floor(t * 9 + 0.5) % 2 === 1) edge.lerp(o.bands, 0.8);
      const mid = o.rib ? edge.clone().lerp(o.rib, 0.6) : edge.clone().multiplyScalar(0.82);
      cols.push([edge, mid]);
      tees.push(t);
    }
    const lf = o.painted ? 1 : 0;
    const L = (i: number, across: number): readonly number[] => (lf ? [tees[i], across, lf] : NO_LEAF);
    for (let i = 0; i + 1 < n; i++) {
      const a = rows[i];
      const b = rows[i + 1];
      const ca = cols[i];
      const cb = cols[i + 1];
      this.quad(a[0], a[1], b[1], b[0], ca[0], ca[1], cb[1], cb[0], [L(i, -1), L(i, 0), L(i + 1, 0), L(i + 1, -1)]);
      this.quad(a[1], a[2], b[2], b[1], ca[1], ca[0], cb[0], cb[1], [L(i, 0), L(i, 1), L(i + 1, 1), L(i + 1, 0)]);
    }
  }

  /** Lumpy ellipsoid; `top` tints the upper side. */
  blob(center: V3, radii: [number, number, number], color: THREE.Color, top?: THREE.Color, detail = 1, rot?: THREE.Quaternion, lump = 0, seed = 0): void {
    const src = ico(detail);
    const p = V(0, 0, 0);
    for (let i = 0; i < src.length; i += 3) {
      p.set(src[i], src[i + 1], src[i + 2]);
      const y = p.y;
      if (lump > 0) {
        const h = Math.sin(p.x * 5.1 + seed) * Math.sin(p.y * 4.3 + seed * 1.7) * Math.sin(p.z * 4.7 + seed * 2.3);
        p.multiplyScalar(1 + lump * h);
      }
      p.set(p.x * radii[0], p.y * radii[1], p.z * radii[2]);
      if (rot) p.applyQuaternion(rot);
      p.add(center);
      TMP.copy(color);
      if (top) TMP.lerp(top, Math.max(0, Math.min(1, y * 0.5 + 0.5)));
      this.pos.push(p.x, p.y, p.z);
      this.col.push(TMP.r, TMP.g, TMP.b);
      this.leaf.push(0, 0, 0);
    }
  }

  geometry(): THREE.BufferGeometry {
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(this.leaf, 3));
    g = mergeVertices(g, 1e-4);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/* ------------------------------------------------------------------ curves */

/** Points of a blade leaving `base` toward azimuth `az` (0 = +X, 90° = -Z) at elevation `elev`, bending down by `droop` radians along its length. */
export function arcPoints(base: V3, az: number, elev: number, length: number, droop: number, steps = 6): V3[] {
  const h = V(Math.cos(az), 0, -Math.sin(az));
  const pts = [base.clone()];
  const p = base.clone();
  for (let i = 1; i <= steps; i++) {
    const t = (i - 0.5) / steps;
    const e = elev - droop * t * t;
    p.addScaledVector(h, (length / steps) * Math.cos(e));
    p.y += (length / steps) * Math.sin(e);
    pts.push(p.clone());
  }
  return pts;
}

/** Smooth resampling of a polyline. */
export function smoothLine(points: V3[], count: number): V3[] {
  if (points.length < 3) return points.map((p) => p.clone());
  return new THREE.CatmullRomCurve3(points, false, 'centripetal').getPoints(count);
}

/* ------------------------------------------------------------------ palette */

export const PAL = {
  stem: C('#161f22'),
  stemLit: C('#2f3a36'),
  leafDark: C('#1b4a3c'),
  leaf: C('#2a6a4e'),
  leafLit: C('#4f8a58'),
  olive: C('#6b7040'),
  swordDark: C('#143c38'),
  sword: C('#235a4c'),
  swordLit: C('#588a62'),
  grassDark: C('#163a33'),
  grass: C('#2f5f45'),
  grassLit: C('#6f8f55'),
  white: C('#e6ebe8'),
  whiteShade: C('#9db0b6'),
  yellow: C('#e0a422'),
  yellowDeep: C('#b9781c'),
  blue: C('#123f7c'),
  blueDeep: C('#0c2450'),
  pink: C('#d98a66'),
  pinkDeep: C('#b56a52'),
  rust: C('#d5622a'),
  rustDeep: C('#a4401c'),
  heart: C('#d9a53a'),
  rock: C('#142a2e'),
  moss: C('#1f4038'),
  frond: C('#2d4f3f'),
  frondLit: C('#52705a'),
};

/* ------------------------------------------------------------------ plants */

export type Keep = (build: () => void) => boolean;
const always: Keep = (b) => {
  b();
  return true;
};

export interface RosetteOptions {
  count: number;
  length: number;
  width: number;
  seed: number;
  /** elevation range of the blades, radians */
  lift?: [number, number];
  droop?: number;
  /** azimuth range, radians (default all round) */
  fan?: [number, number];
  c0?: THREE.Color;
  c1?: THREE.Color;
  bands?: THREE.Color;
  profile?: Profile;
}

/** Sword-leaf rosette; each blade is tested by `keep` on its own. */
export function rosette(s: Sculpt, base: V3, o: RosetteOptions, keep: Keep = always): void {
  const r = sequence(o.seed);
  const lift = o.lift ?? [0.1, 1.3];
  const fan = o.fan ?? [0, Math.PI * 2];
  for (let i = 0; i < o.count; i++) {
    const az = fan[0] + ((i + r() * 0.7) / o.count) * (fan[1] - fan[0]);
    const elev = lift[0] + (lift[1] - lift[0]) * Math.pow(r(), 0.8);
    const len = o.length * (0.65 + 0.45 * r());
    const droop = (o.droop ?? 1.1) * (0.5 + r()) * (elev < 0.5 ? 1.3 : 0.7);
    const c0 = (o.c0 ?? PAL.swordDark).clone().lerp(PAL.sword, r() * 0.5);
    const c1 = (o.c1 ?? PAL.sword).clone().lerp(PAL.swordLit, r() * 0.45);
    keep(() =>
      s.blade(arcPoints(base, az, elev, len, droop, 6), o.width * (0.8 + 0.4 * r()), {
        profile: o.profile ?? 'sword',
        c0,
        c1,
        bands: o.bands,
        fold: 0.22,
      }),
    );
  }
}

/** One banana leaf with a short stalk, leaving `from` toward `az`. */
export function bananaLeaf(s: Sculpt, from: V3, az: number, length: number, width: number, elev: number, droop: number, tint: number, olive = false): void {
  const pts = arcPoints(from, az, elev, length, droop, 8);
  const c0 = (olive ? PAL.olive : PAL.leafDark).clone().lerp(PAL.leaf, tint);
  const c1 = (olive ? PAL.olive : PAL.leaf).clone().lerp(PAL.leafLit, tint);
  // a low-relief blade: folded on the midrib, its painted ribs and underside laid by the leaf material
  s.blade(pts, width, { profile: 'leaf', c0, c1, rib: PAL.leafLit, fold: 0.2, painted: true });
}

/** Hanging bell flower: calyx at `top`, a skirt of drooping petals below, three flared sepals. */
export function bell(s: Sculpt, top: V3, size: number, seed: number, c0 = PAL.yellow, c1 = PAL.yellowDeep): void {
  const r = sequence(seed);
  s.blob(top.clone().add(V(0, -0.05 * size, 0)), [0.14 * size, 0.1 * size, 0.14 * size], PAL.leafDark, PAL.leaf, 0);
  const n = 11;
  for (let ring = 0; ring < 2; ring++) {
    const rad = (ring ? 0.16 : 0.3) * size;
    for (let i = 0; i < (ring ? 6 : n); i++) {
      const a = ((i + ring * 0.5 + r() * 0.3) / (ring ? 6 : n)) * Math.PI * 2;
      const len = size * (0.78 + 0.25 * r()) * (ring ? 1.05 : 1);
      const c = top.clone().add(V(Math.cos(a) * rad, -0.12 * size - len / 2, Math.sin(a) * rad));
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22));
      s.blob(c, [0.085 * size, len / 2, 0.085 * size], c1.clone().lerp(c0, r()), c0, 1, q);
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + r();
    s.blade(arcPoints(top.clone().add(V(0, -0.08 * size, 0)), a, 0.25, 0.5 * size, 1.4, 4), 0.2 * size, { profile: 'petal', c0, c1: c0, fold: 0.3 });
  }
}

/** Open lotus on the top of its stalk: two rings of pointed petals round a heart. */
export function lotus(s: Sculpt, at: V3, size: number, seed: number, c0 = PAL.blue, c1 = PAL.blueDeep): void {
  const r = sequence(seed);
  s.blob(at.clone().add(V(0, 0.05 * size, 0)), [0.16 * size, 0.1 * size, 0.16 * size], PAL.heart, PAL.yellow, 0);
  for (let ring = 0; ring < 3; ring++) {
    const n = 7 + ring;
    for (let i = 0; i < n; i++) {
      const a = ((i + ring * 0.5) / n) * Math.PI * 2 + r() * 0.2;
      const elev = [1.15, 0.7, 0.15][ring] + (r() - 0.5) * 0.2;
      s.blade(arcPoints(at, a, elev, size * (0.5 + 0.12 * ring), -0.3, 4), size * 0.3, {
        profile: 'petal',
        c0: c1.clone().lerp(c0, 0.3 + 0.6 * r()),
        c1: c0,
        fold: 0.35,
      });
    }
  }
}

/** Rust star lily facing azimuth `face`, tilted up. */
export function starLily(s: Sculpt, at: V3, size: number, face: number, seed: number): void {
  const r = sequence(seed);
  const fwd = V(Math.cos(face) * 0.75, 0.66, -Math.sin(face) * 0.75).normalize();
  const sx = fwd.clone().cross(UP).normalize();
  const sy = sx.clone().cross(fwd).normalize();
  s.blob(at.clone().addScaledVector(fwd, 0.04 * size), [0.11 * size, 0.11 * size, 0.11 * size], PAL.heart, PAL.yellow, 0);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.25;
    const out = sx.clone().multiplyScalar(Math.cos(a)).addScaledVector(sy, Math.sin(a));
    const len = size * (0.5 + 0.2 * r());
    const pts = [0, 0.35, 0.7, 1].map((t) => at.clone().addScaledVector(out, len * t).addScaledVector(fwd, len * 0.35 * Math.sin(t * 2.2)));
    s.blade(pts, size * 0.24, { profile: 'petal', c0: PAL.rustDeep.clone().lerp(PAL.rust, r()), c1: PAL.rust, side: fwd.clone().cross(out), fold: 0.3 });
  }
}

/**
 * Tufted plume: tiers of hanging petals round a core, widening downward.
 * `arc` limits the petals to a range of azimuths (the painted plume is closed behind with it).
 */
export function plume(s: Sculpt, foot: V3, height: number, radius: number, seed: number, arc?: [number, number], keep: Keep = always): void {
  const r = sequence(seed);
  const tiers = Math.max(6, Math.round(height / 0.085));
  keep(() => s.tube([foot.clone(), foot.clone().add(V(0, height * 0.55, 0)), foot.clone().add(V(0, height, 0))], radius * 0.55, 0.02, PAL.whiteShade, PAL.white, 8, false));
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const rad = radius * (0.1 + 0.9 * Math.pow(1 - t, 0.85)) * (0.9 + 0.2 * r());
    const n = Math.max(6, Math.round((rad * 6.28) / 0.075));
    const a0 = arc ? arc[0] : 0;
    const a1 = arc ? arc[1] : Math.PI * 2;
    const y = foot.y + height * (0.08 + 0.92 * t);
    for (let i = 0; i < n; i++) {
      const a = (i + r()) / n * Math.PI * 2;
      if (arc && !(a >= a0 && a <= a1)) continue;
      const len = 0.2 + 0.12 * r();
      const c = V(foot.x + Math.cos(a) * rad * 0.72, y, foot.z - Math.sin(a) * rad * 0.72);
      const shade = 0.25 + 0.75 * r();
      const wide = 0.075 + 0.03 * r();
      const droop = 1.5 + 0.8 * r();
      keep(() =>
        s.blade(arcPoints(c, a + (shade - 0.6) * 0.5, 0.35, len, droop, 3), wide, {
          profile: 'petal',
          c0: PAL.whiteShade.clone().lerp(PAL.white, shade * 0.5),
          c1: PAL.white,
          fold: 0.45,
        }),
      );
    }
  }
}

export interface StemTreeOptions {
  height: number;
  seed: number;
  radius?: number;
  branches?: number;
  /** leaf length scale */
  leaf?: number;
  flowers?: number;
  /** crown of leaves at the cut top */
  crown?: boolean;
}

/** Black stem with a cut top, arching branches, banana leaves and hanging bells. Returns false when the trunk itself was rejected. */
export function stemTree(s: Sculpt, base: V3, o: StemTreeOptions, keep: Keep = always): boolean {
  const r = sequence(o.seed);
  const rad = o.radius ?? 0.045 + 0.005 * o.height;
  const lean = V((r() - 0.5) * 0.25, 0, (r() - 0.5) * 0.25);
  const at = (t: number) => base.clone().add(V(lean.x * t * t, o.height * t, lean.z * t * t));
  const trunk = [0, 0.25, 0.5, 0.75, 1].map(at);
  if (!keep(() => s.tube(trunk, rad * 1.25, rad * 0.9, PAL.stem, PAL.stemLit.clone().lerp(PAL.stem, 0.5), 8))) return false;
  // root collar
  keep(() => s.blob(base.clone().add(V(0, 0.05, 0)), [rad * 2.2, 0.12, rad * 2.2], PAL.stem, PAL.stemLit, 0));
  const leaf = o.leaf ?? 1;
  const nb = o.branches ?? 3;
  let flowers = o.flowers ?? 0;
  for (let b = 0; b < nb; b++) {
    const t0 = 0.5 + 0.42 * ((b + r() * 0.6) / nb);
    const az = r() * Math.PI * 2;
    const reach = (0.9 + 1.1 * r()) * Math.min(1.6, o.height / 3.5);
    const from = at(t0);
    const pts = arcPoints(from, az, 0.9 + 0.4 * r(), reach * 1.25, 2.0 + 0.6 * r(), 7);
    if (!keep(() => s.tube(pts, rad * 0.42, rad * 0.16, PAL.stem, PAL.stemLit, 6, false))) continue;
    const nl = 2 + Math.floor(r() * 3);
    for (let l = 0; l < nl; l++) {
      const p = pts[2 + Math.floor(r() * (pts.length - 3))];
      const la = az + (r() - 0.5) * 2.4;
      const tint = r();
      const olive = r() < 0.18;
      const len = leaf * (0.9 + 0.8 * r());
      const el = 0.1 + 0.5 * r();
      const dr = 0.5 + 0.7 * r();
      keep(() => bananaLeaf(s, p, la, len, len * (0.26 + 0.1 * tint), el, dr, tint, olive));
    }
    if (flowers > 0) {
      flowers--;
      const tip = pts[pts.length - 1];
      const fs = 0.34 + 0.16 * r();
      const fseed = o.seed * 31 + b;
      keep(() => bell(s, tip, fs, fseed));
    }
  }
  if (o.crown !== false) {
    const top = at(1);
    const n = 4 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const la = (i / n) * Math.PI * 2 + r();
      const len = leaf * (1.1 + 0.7 * r());
      const tint = r();
      const el = 0.25 + 0.6 * r();
      const olive = r() < 0.2;
      keep(() => bananaLeaf(s, top.clone().add(V(0, -0.1 - 0.3 * r(), 0)), la, len, len * 0.3, el, 0.9, tint, olive));
    }
  }
  return true;
}

/** Feather palm: thin jointed stem and a crown of pinnate fronds. */
export function featherPalm(s: Sculpt, base: V3, height: number, seed: number, keep: Keep = always): boolean {
  const r = sequence(seed);
  const lean = V((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
  const top = base.clone().add(V(lean.x, height, lean.z));
  const mid = base.clone().add(V(lean.x * 0.3, height * 0.5, lean.z * 0.3));
  if (!keep(() => s.tube([base, mid, top], 0.035 + height * 0.006, 0.022, PAL.grassDark, PAL.frond, 5, false))) return false;
  const nf = 6 + Math.floor(r() * 4);
  for (let f = 0; f < nf; f++) {
    const az = (f / nf) * Math.PI * 2 + r() * 0.6;
    const len = 0.8 + 0.6 * r() + height * 0.06;
    const rachis = arcPoints(top, az, 0.2 + 1.0 * r(), len, 1.2 + 0.8 * r(), 9);
    const c = PAL.frond.clone().lerp(PAL.frondLit, r() * 0.7);
    const dark = PAL.grassDark.clone().lerp(PAL.frond, 0.5);
    keep(() => {
      s.tube(rachis, 0.012, 0.004, dark, dark, 3, false);
      for (let i = 1; i < rachis.length; i++) {
        const p = rachis[i];
        const tan = rachis[i].clone().sub(rachis[i - 1]).normalize();
        const side = tan.clone().cross(UP).normalize();
        const ll = len * 0.3 * Math.sin((i / rachis.length) * 2.6 + 0.35);
        for (const sgn of [-1, 1]) {
          const tip = p.clone().addScaledVector(side, sgn * ll * 0.8).addScaledVector(tan, ll * 0.55);
          tip.y -= ll * 0.25;
          const w = tan.clone().multiplyScalar(0.035);
          s.tri(p.clone().sub(w), p.clone().add(w), tip, dark, c, c);
        }
      }
    });
  }
  return true;
}

/** Grass blades standing in a small patch. */
export function grassClump(s: Sculpt, base: V3, count: number, length: number, spread: number, seed: number, keep: Keep = always, ground?: (x: number, z: number) => number): void {
  const r = sequence(seed);
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2;
    const d = spread * Math.sqrt(r());
    const b = V(base.x + Math.cos(a) * d, 0, base.z + Math.sin(a) * d);
    b.y = ground ? ground(b.x, b.z) - 0.03 : base.y;
    const az = r() * Math.PI * 2;
    const len = length * (0.55 + 0.6 * r());
    const c0 = PAL.grassDark.clone().lerp(PAL.grass, r() * 0.6);
    const c1 = PAL.grass.clone().lerp(PAL.grassLit, r() * r());
    keep(() => s.blade(arcPoints(b, az, 1.0 + 0.5 * r(), len, 0.6 + 1.6 * r(), 5), 0.05 + 0.05 * r(), { profile: 'grass', c0, c1, fold: 0.3 }));
  }
}

/** Mossy boulder sitting on the ground. */
export function rock(s: Sculpt, center: V3, radii: [number, number, number], seed: number): void {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, seed * 1.3, 0.12 * Math.sin(seed)));
  s.blob(center, radii, PAL.rock, PAL.moss, 2, q, 0.16, seed);
}

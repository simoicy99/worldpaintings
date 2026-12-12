import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { UV } from './traces';

export type Rect = [number, number, number, number];

const tri = (q: number) => 1 - Math.abs(1 - (((q % 2) + 2) % 2));

/** Folds x back into [lo, hi] by reflection (continuous, keeps scale). */
export function fold(x: number, lo: number, hi: number): number {
  return lo + (hi - lo) * tri((x - lo) / (hi - lo));
}

export function insideOutline(o: ReadonlyArray<Readonly<UV>>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i];
    const [xj, yj] = o[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Piecewise-linear lookup through [x, y] knots (clamped). */
export function lin(x: number, k: ReadonlyArray<readonly [number, number]>): number {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][0]) {
      const t = (x - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
      return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * t;
    }
  }
  return k[k.length - 1][1];
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One unlit material per world: the canvas as painted, tinted per vertex. */
const paints = new WeakMap<THREE.Texture, THREE.MeshBasicMaterial>();
export function paintMaterial(a: AtelierContext): THREE.MeshBasicMaterial {
  let m = paints.get(a.original);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: a.original, vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    m.name = 'childs-bath:paint';
    paints.set(a.original, m);
  }
  return m;
}

/** Forward depth at which the painter's ray through (u, v) reaches height y (Infinity if it never does). */
export function depthAtHeight(a: AtelierContext, u: number, v: number, y: number): number {
  const d = a.pixel(u, v, 1).sub(a.eye);
  return d.y < -1e-6 ? (y - a.eye.y) / d.y : Infinity;
}

/**
 * A painted form as a closed volume whose front and back are free depth fields
 * along the painter's rays. `surf` returns [front, back] forward depths for a
 * source point; `p` is a rounded profile (0 on the contour, 1 at `round` or
 * more inside it, both in units of image width).
 */
export interface Piece {
  name: string;
  outline: UV[];
  surf: (u: number, v: number, p: number) => [number, number];
  round: number;
  /** clean paint of this form: laid where a nearer form hid it from the painter */
  fill: Rect;
  /** clean paint for the far side; defaults to `fill` */
  backFill?: Rect;
  /** vertical axis of a solid of revolution: unseen paint is fetched from the seen side */
  axis?: { x: number; z: number };
  /**
   * the far side's paint wrapped round a vertical axis (`n` mirrored copies of the fill once round,
   * an even number so the wrap closes, `h` metres up one copy) instead of folded in image space: a
   * back that turns away from the painter's rays keeps its stripes at their width from every side
   */
  wrap?: { x: number; z: number; n: number; h: number };
  /**
   * with `wrap`: a parallelogram of clean paint (origin, the edge laid round the axis, the edge laid
   * upward) set along the painted stripes, so mirroring repeats them instead of folding them into chevrons
   */
  span?: { o: UV; a: UV; s: UV };
  /** paint for the form past the canvas edge: slid back in along this direction (a stripe) instead of mirrored */
  beyond?: UV;
  /** mesh cell in units of image width */
  cell?: number;
  backShade?: number;
}

export interface Built {
  group: THREE.Group;
  /** world point on the front surface seen at (u, v) */
  at(u: number, v: number): THREE.Vector3;
}

/** Solid of revolution about a vertical axis, described by g(r, h) < 0 inside. */
export function revolved(
  a: AtelierContext,
  cx: number,
  cz: number,
  rMax: number,
  g: (r: number, h: number) => number,
): (u: number, v: number) => [number, number] {
  const e = a.eye;
  return (u, v) => {
    const d = a.pixel(u, v, 1).sub(e); // forward component 1: parameter = forward depth
    const f = (t: number) => g(Math.hypot(e.x + d.x * t - cx, e.z + d.z * t - cz), e.y + d.y * t);
    const t0 = -cz - rMax - 0.03;
    const t1 = -cz + rMax + 0.03;
    const n = 200;
    let first = -1;
    let last = -1;
    let best = t0;
    let bestG = Infinity;
    for (let i = 0; i <= n; i++) {
      const t = t0 + ((t1 - t0) * i) / n;
      const gv = f(t);
      if (gv < bestG) {
        bestG = gv;
        best = t;
      }
      if (gv < 0) {
        if (first < 0) first = i;
        last = i;
      }
    }
    if (first < 0) return [best, best];
    const step = (t1 - t0) / n;
    const edge = (inT: number, outT: number): number => {
      for (let k = 0; k < 14; k++) {
        const m = (inT + outT) / 2;
        if (f(m) < 0) inT = m;
        else outT = m;
      }
      return inT;
    };
    const tf = t0 + first * step;
    const tb = t0 + last * step;
    return [edge(tf, tf - step), edge(tb, tb + step)];
  };
}

/** Farther forward depth at which the painter's ray through (u, v) leaves an ellipsoid, or null. */
export function ellipsoidExit(a: AtelierContext, u: number, v: number, c: [number, number, number], r: [number, number, number]): number | null {
  const e = a.eye;
  const d = a.pixel(u, v, 1).sub(e);
  const ox = (e.x - c[0]) / r[0];
  const oy = (e.y - c[1]) / r[1];
  const oz = (e.z - c[2]) / r[2];
  const dx = d.x / r[0];
  const dy = d.y / r[1];
  const dz = d.z / r[2];
  const A = dx * dx + dy * dy + dz * dz;
  const B = 2 * (ox * dx + oy * dy + oz * dz);
  const C = ox * ox + oy * oy + oz * oz - 1;
  const D = B * B - 4 * A * C;
  return D <= 0 ? null : (-B + Math.sqrt(D)) / (2 * A);
}

/**
 * How far behind `from` the painter's ray through (u, v) leaves an ellipsoid, faded smoothly to 0
 * as the ray passes outside it (no cliff at the ellipsoid's silhouette, so a back sheet resting on
 * it stays a continuous surface from every side).
 */
export function ellipsoidBehind(a: AtelierContext, u: number, v: number, c: [number, number, number], r: [number, number, number], from: number): number {
  const e = a.eye;
  const d = a.pixel(u, v, 1).sub(e);
  const ox = (e.x - c[0]) / r[0];
  const oy = (e.y - c[1]) / r[1];
  const oz = (e.z - c[2]) / r[2];
  const dx = d.x / r[0];
  const dy = d.y / r[1];
  const dz = d.z / r[2];
  const A = dx * dx + dy * dy + dz * dz;
  const B = 2 * (ox * dx + oy * dy + oz * dz);
  const C = ox * ox + oy * oy + oz * oz - 1;
  const D = B * B - 4 * A * C;
  // depth of the ray's nearest pass to the centre, and how deep inside it passes (1 at the centre, < 0 outside)
  const tc = -B / (2 * A);
  const inner = D / (4 * A);
  const exit = tc + Math.sqrt(Math.max(0, D)) / (2 * A);
  const w = smooth(-0.35, 0.3, inner);
  return w * Math.max(0, exit - from);
}

type P2 = [number, number];

/** Sutherland-Hodgman: polygon clipped to an axis-aligned cell. */
function clipCell(poly: P2[], x0: number, y0: number, x1: number, y1: number): P2[] {
  const cut = (pts: P2[], axis: 0 | 1, bound: number, keepLess: boolean): P2[] => {
    const out: P2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const pin = keepLess ? p[axis] <= bound : p[axis] >= bound;
      const qin = keepLess ? q[axis] <= bound : q[axis] >= bound;
      if (pin) out.push(p);
      if (pin !== qin) {
        const t = (bound - p[axis]) / (q[axis] - p[axis]);
        const r: P2 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        r[axis] = bound;
        out.push(r);
      }
    }
    return out;
  };
  let p = cut(poly, 0, x0, false);
  if (p.length) p = cut(p, 0, x1, true);
  if (p.length) p = cut(p, 1, y0, false);
  if (p.length) p = cut(p, 1, y1, true);
  return p;
}

const area2 = (p: P2[]): number => {
  let s = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return s / 2;
};

/**
 * Builds pieces in painter order, nearest first: each piece knows which nearer
 * contours hid parts of it, so no form carries the image of another.
 */
export class Sculptor {
  private readonly nearer: UV[][] = [];
  private readonly fronts: Array<(u: number, v: number) => number> = [];
  private readonly aspect: number;

  constructor(
    private readonly a: AtelierContext,
    private readonly parent: THREE.Object3D,
  ) {
    this.aspect = a.size.aspect;
  }

  /** all contours registered so far (for surfaces lying behind the figures) */
  get outlines(): ReadonlyArray<UV[]> {
    return this.nearer;
  }

  hidden(u: number, v: number, upTo = this.nearer.length): boolean {
    for (let i = 0; i < upTo; i++) if (insideOutline(this.nearer[i], u, v)) return true;
    return false;
  }

  private edgeDistance(o: UV[], u: number, v: number): number {
    const k = 1 / this.aspect;
    let best = Infinity;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const ax = o[j][0];
      const ay = o[j][1] * k;
      const ex = o[i][0] - ax;
      const ey = o[i][1] * k - ay;
      const l2 = ex * ex + ey * ey;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * ex + (v * k - ay) * ey) / l2)) : 0;
      best = Math.min(best, Math.hypot(ax + ex * t - u, ay + ey * t - v * k));
    }
    return best;
  }

  add(piece: Piece, parent: THREE.Object3D = this.parent): Built {
    const a = this.a;
    const o = piece.outline;
    const rank = this.nearer.length;
    const profile = (u: number, v: number): number => {
      if (!insideOutline(o, u, v)) return 0;
      const t = Math.min(1, this.edgeDistance(o, u, v) / piece.round);
      return Math.sqrt(1 - (1 - t) * (1 - t));
    };
    const depths = (u: number, v: number, p: number): [number, number] => {
      let [f, b] = piece.surf(u, v, p);
      // nothing painted lies under the floor: the front stays on or above it
      f = Math.min(f, depthAtHeight(a, u, v, 0.004));
      b = Math.max(b, f);
      return [f, b];
    };
    /** like depths, but a point a nearer form covers stays behind that form's face along the painter's ray */
    const ordered = (u: number, v: number): [number, number] => {
      let [f, b] = depths(u, v, profile(u, v));
      for (let j = 0; j < rank; j++) if (insideOutline(this.nearer[j], u, v)) f = Math.max(f, this.fronts[j](u, v) + 0.004);
      b = Math.max(b, f);
      return [f, b];
    };
    const frame = (x: number) => (x < 0.004 ? 0.008 - x : x > 0.996 ? 1.992 - x : x);
    const inFrame = (u: number, v: number) => u > 0.004 && u < 0.996 && v > 0.004 && v < 0.996;
    const seen = (u: number, v: number) => inFrame(u, v) && insideOutline(o, u, v) && !this.hidden(u, v, rank);
    const spun = new THREE.Vector3();
    /** paint for a point of a solid of revolution the painter could not see: the same ring, turned to where it was seen */
    const bySymmetry = (w: THREE.Vector3, from: number): UV | null => {
      const ax = piece.axis;
      if (!ax) return null;
      const dx = w.x - ax.x;
      const dz = w.z - ax.z;
      for (let k = from === 0 ? 1 : 0; k < 18; k++) {
        const ang = ((from + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 20) * Math.PI) / 180;
        spun.set(ax.x + dx * Math.cos(ang) - dz * Math.sin(ang), w.y, ax.z + dx * Math.sin(ang) + dz * Math.cos(ang));
        const q = a.project(spun);
        if (!q || !seen(q.u, q.v)) continue;
        if (Math.abs(depths(q.u, q.v, profile(q.u, q.v))[0] + spun.z) < 0.012) return [q.u, q.v];
      }
      return null;
    };

    // ----- mesh in the image plane: grid cells clipped to the contour -----
    const s = piece.cell ?? 0.011;
    const sv = s * this.aspect;
    let u0 = Infinity;
    let u1 = -Infinity;
    let v0 = Infinity;
    let v1 = -Infinity;
    for (const [u, v] of o) {
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      v0 = Math.min(v0, v);
      v1 = Math.max(v1, v);
    }
    const poly = o.map(([u, v]) => [u, v] as P2);
    const ids = new Map<string, number>();
    const pts: P2[] = [];
    const id = (p: P2): number => {
      const key = `${Math.round(p[0] * 2e5)},${Math.round(p[1] * 2e5)}`;
      let n = ids.get(key);
      if (n === undefined) {
        n = pts.length;
        pts.push(p);
        ids.set(key, n);
      }
      return n;
    };
    const tris: number[] = [];
    const cellArea = s * sv;
    for (let j = Math.floor(v0 / sv); j * sv < v1; j++) {
      for (let i = Math.floor(u0 / s); i * s < u1; i++) {
        const c = clipCell(poly, i * s, j * sv, (i + 1) * s, (j + 1) * sv);
        if (c.length < 3) continue;
        const ar = Math.abs(area2(c));
        if (ar < cellArea * 1e-4) continue;
        const ring: P2[] = [];
        for (const p of c) {
          const q = ring[ring.length - 1];
          if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-7) ring.push(p);
        }
        if (ring.length > 1 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) < 1e-7) ring.pop();
        if (ring.length < 3) continue;
        const faces = THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p[0], p[1])), []);
        for (const f of faces) {
          const t = [id(ring[f[0]]), id(ring[f[1]]), id(ring[f[2]])];
          if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) tris.push(t[0], t[1], t[2]);
        }
      }
    }

    // ----- front and back sheets on the painter's rays -----
    const n = pts.length;
    const pos: number[] = new Array(n * 6);
    const uv: number[] = new Array(n * 4);
    const col: number[] = new Array(n * 6);
    const shade = piece.backShade ?? 0.8;
    const w = new THREE.Vector3();
    /** covered vertices get a second copy carrying substitute paint; only fully covered triangles use it */
    const covered = new Int32Array(n).fill(-1);
    const extra: number[] = [];
    for (let i = 0; i < n; i++) {
      const [u, v] = pts[i];
      const [f, b] = ordered(u, v);
      w.copy(a.pixel(u, v, f));
      pos[i * 3] = w.x;
      pos[i * 3 + 1] = w.y;
      pos[i * 3 + 2] = w.z;
      let fu = frame(u);
      let fv = frame(v);
      const by = piece.beyond;
      if (by && (u > 0.996 || u < 0.004)) {
        // continue the painted stripe the form was cut through, from just inside the edge
        const t = (u > 0.996 ? u - 0.996 : u - 0.004) / by[0];
        fu = Math.min(0.996, Math.max(0.004, u - t * by[0]));
        fv = frame(v - t * by[1]);
      }
      uv[i * 2] = fu;
      uv[i * 2 + 1] = 1 - fv;
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 1;
      let su = fu;
      let sv = fv;
      if (this.hidden(u, v, rank)) {
        const q = bySymmetry(w, 0);
        su = q ? q[0] : fold(u, piece.fill[0], piece.fill[2]);
        sv = q ? q[1] : fold(v, piece.fill[1], piece.fill[3]);
        covered[i] = extra.length / 5;
        extra.push(w.x, w.y, w.z, su, 1 - sv);
      }

      w.copy(a.pixel(u, v, b));
      pos[(n + i) * 3] = w.x;
      pos[(n + i) * 3 + 1] = w.y;
      pos[(n + i) * 3 + 2] = w.z;
      let bu = su;
      let bv = sv;
      const q = b - f > 0.004 ? bySymmetry(w, 180) : null;
      if (q) [bu, bv] = q;
      else if (b - f > 0.004) {
        const r = piece.backFill ?? piece.fill;
        const wr = piece.wrap;
        if (wr) {
          // the unseen side: the form's own clean paint laid round its axis at true scale
          const turns = Math.atan2(w.x - wr.x, w.z - wr.z) / (2 * Math.PI);
          const sp = piece.span;
          if (sp) {
            const ta = tri(turns * wr.n);
            const ts = tri(w.y / wr.h);
            bu = sp.o[0] + ta * sp.a[0] + ts * sp.s[0];
            bv = sp.o[1] + ta * sp.a[1] + ts * sp.s[1];
          } else {
            bu = fold(r[0] + turns * wr.n * (r[2] - r[0]), r[0], r[2]);
            bv = fold(r[1] + (w.y / wr.h) * (r[3] - r[1]), r[1], r[3]);
          }
        } else {
          // the unseen side: the form's own clean paint, folded in image space so it stays steady along each ray
          bu = fold(u, r[0], r[2]);
          bv = fold(v, r[1], r[3]);
        }
      }
      uv[(n + i) * 2] = bu;
      uv[(n + i) * 2 + 1] = 1 - bv;
      // far side: out of the painter's light, a little deeper toward the floor
      const k = b - f > 0.004 ? shade * (0.86 + 0.14 * Math.min(1, Math.max(0, w.y / 0.8))) : 1;
      col[(n + i) * 3] = col[(n + i) * 3 + 1] = k;
      col[(n + i) * 3 + 2] = k * 1.02;
    }
    for (let e = 0; e < extra.length; e += 5) {
      pos.push(extra[e], extra[e + 1], extra[e + 2]);
      uv.push(extra[e + 3], extra[e + 4]);
      col.push(1, 1, 1);
    }

    const index: number[] = [];
    const edges = new Map<string, [number, number, number]>();
    for (let t = 0; t < tris.length; t += 3) {
      const [i0, i1, i2] = [tris[t], tris[t + 1], tris[t + 2]];
      if (covered[i0] >= 0 && covered[i1] >= 0 && covered[i2] >= 0) index.push(2 * n + covered[i0], 2 * n + covered[i1], 2 * n + covered[i2]);
      else index.push(i0, i1, i2);
      index.push(n + i0, n + i2, n + i1);
      for (const [p, q] of [[i0, i1], [i1, i2], [i2, i0]] as Array<[number, number]>) {
        const key = p < q ? `${p},${q}` : `${q},${p}`;
        const e = edges.get(key);
        if (e) e[2]++;
        else edges.set(key, [p, q, 1]);
      }
    }
    // rim: close the two sheets wherever they do not already meet
    for (const [p, q, count] of edges.values()) if (count === 1) index.push(p, q, n + q, p, n + q, n + p);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, paintMaterial(a));
    mesh.name = `${piece.name}:volume`;
    mesh.castShadow = true;
    const group = new THREE.Group();
    group.name = piece.name;
    group.add(mesh);
    parent.add(group);

    // the flat image of this form leaves the floor and wall paint (frame-clipped contour, tight pad)
    a.erase(o.map(([u, v]) => [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))] as UV), 3);
    this.nearer.push(o);
    this.fronts.push((u, v) => ordered(u, v)[0]);

    return {
      group,
      at: (u, v) => a.pixel(u, v, ordered(u, v)[0]),
    };
  }
}

/**
 * Flat and boxed surfaces painted with the canvas: either seen through the
 * painter's eye (where the painter really saw them) or tiled, mirror to
 * mirror, from a clean rectangle of the same paint.
 */
export interface Patch {
  rect: Rect;
  /** metres covered by one copy */
  w: number;
  h: number;
}

export type Shade = number | ((p: THREE.Vector3) => number);

export class Painted {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  constructor(private readonly a: AtelierContext) {}

  /**
   * Rectangle from `o` along `ex` and `ey` (metres) tiled with `patch`;
   * `direct` may return the true source point for a world point the painter saw.
   */
  quad(
    o: [number, number, number],
    ex: [number, number, number],
    ey: [number, number, number],
    patch: Patch,
    shade: Shade = 1,
    opts: { direct?: (p: THREE.Vector3) => UV | null; step?: number; origin?: [number, number] } = {},
  ): this {
    const w = Math.hypot(...ex);
    const h = Math.hypot(...ey);
    if (w < 1e-5 || h < 1e-5) return this;
    // vertices on every mirror line of the tiling (and on a finer grid where asked)
    const stops = (len: number, period: number, off: number): number[] => {
      const raw = [0, len];
      const half = period / 2;
      for (let x = Math.ceil(off / half) * half - off; x < len; x += half) raw.push(x);
      if (opts.step) for (let x = opts.step; x < len; x += opts.step) raw.push(x);
      raw.sort((p, q) => p - q);
      const out: number[] = [];
      for (const x of raw) if (!out.length || x - out[out.length - 1] > 1e-4) out.push(x);
      return out;
    };
    const ox = opts.origin?.[0] ?? 0;
    const oy = opts.origin?.[1] ?? 0;
    const xs = stops(w, patch.w, ox);
    const ys = stops(h, patch.h, oy);
    const base = this.pos.length / 3;
    const p = new THREE.Vector3();
    const [r0, r1, r2, r3] = patch.rect;
    for (const y of ys) {
      for (const x of xs) {
        p.set(o[0] + (ex[0] * x) / w + (ey[0] * y) / h, o[1] + (ex[1] * x) / w + (ey[1] * y) / h, o[2] + (ex[2] * x) / w + (ey[2] * y) / h);
        this.pos.push(p.x, p.y, p.z);
        const d = opts.direct?.(p);
        const u = d ? d[0] : r0 + (r2 - r0) * tri((x + ox) / patch.w);
        const v = d ? d[1] : r1 + (r3 - r1) * tri((y + oy) / patch.h);
        this.uv.push(u, 1 - v);
        const k = typeof shade === 'number' ? shade : shade(p);
        this.col.push(k, k, k);
      }
    }
    const nx = xs.length;
    for (let j = 0; j + 1 < ys.length; j++) {
      for (let i = 0; i + 1 < nx; i++) {
        const q = base + j * nx + i;
        this.idx.push(q, q + 1, q + nx, q + 1, q + nx + 1, q + nx);
      }
    }
    return this;
  }

  /** Axis-aligned box; `top` and `side` shades, no underside. */
  box(min: [number, number, number], max: [number, number, number], patch: Patch, top: Shade = 1, side: Shade = 0.8): this {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    this.quad([x0, y1, z0], [dx, 0, 0], [0, 0, dz], patch, top);
    this.quad([x0, y0, z1], [dx, 0, 0], [0, dy, 0], patch, side);
    this.quad([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], patch, side);
    this.quad([x0, y0, z0], [0, 0, dz], [0, dy, 0], patch, side);
    this.quad([x1, y0, z1], [0, 0, -dz], [0, dy, 0], patch, side);
    return this;
  }

  mesh(name: string, parent: THREE.Object3D, castShadow = false): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, paintMaterial(this.a));
    m.name = name;
    m.castShadow = castShadow;
    parent.add(m);
    return m;
  }
}

import * as THREE from 'three';

export type V3 = [number, number, number];

/**
 * Accumulates one merged, vertex-coloured mesh (positions, normals, colours and a
 * 2D grain coordinate). Everything of one material in the marsh — every board,
 * every pile, every iris leaf — ends up in a handful of draw calls.
 */
export class Mesher {
  private readonly pos: number[] = [];
  private readonly nrm: number[] = [];
  private readonly col: number[] = [];
  private readonly grn: number[] = [];
  private readonly idx: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  vert(p: V3, n: V3, c: THREE.Color, g: [number, number] = [0, 0]): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nrm.push(n[0], n[1], n[2]);
    this.col.push(c.r, c.g, c.b);
    this.grn.push(g[0], g[1]);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** flat polygon (convex, ordered) facing away from `inside` */
  face(pts: V3[], inside: V3, c: THREE.Color, grain: Array<[number, number]>): void {
    const n = normalOf(pts);
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length - inside[0];
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length - inside[1];
    const cz = pts.reduce((s, p) => s + p[2], 0) / pts.length - inside[2];
    let order = pts.map((_, i) => i);
    if (n[0] * cx + n[1] * cy + n[2] * cz < 0) {
      n[0] = -n[0];
      n[1] = -n[1];
      n[2] = -n[2];
      order = order.reverse();
    }
    const ids = order.map((i) => this.vert(pts[i], n, c, grain[i]));
    for (let i = 1; i + 1 < ids.length; i++) this.tri(ids[0], ids[i], ids[i + 1]);
  }

  /**
   * Closed hexahedron from four bottom and four top corners (same order), with
   * grain coordinates s along `axis` and t across, so wood streaks follow the board.
   */
  prism(bottom: V3[], topQ: V3[], c: THREE.Color, axis: V3, tint = 1): void {
    const all = [...bottom, ...topQ];
    const inside: V3 = [0, 0, 0];
    for (const p of all) {
      inside[0] += p[0] / 8;
      inside[1] += p[1] / 8;
      inside[2] += p[2] / 8;
    }
    const al = Math.hypot(axis[0], axis[1], axis[2]) || 1;
    const ax: V3 = [axis[0] / al, axis[1] / al, axis[2] / al];
    const g = (p: V3): [number, number] => {
      const s = (p[0] - inside[0]) * ax[0] + (p[1] - inside[1]) * ax[1] + (p[2] - inside[2]) * ax[2];
      const t = (p[0] - inside[0]) * -ax[2] + (p[2] - inside[2]) * ax[0] + p[1] * 0.7;
      return [s, t];
    };
    const sideC = c.clone().multiplyScalar(0.82 * tint);
    const quads: Array<[V3, V3, V3, V3, THREE.Color]> = [
      [topQ[0], topQ[1], topQ[2], topQ[3], c],
      [bottom[0], bottom[1], bottom[2], bottom[3], sideC.clone().multiplyScalar(0.8)],
    ];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quads.push([bottom[i], bottom[j], topQ[j], topQ[i], sideC]);
    }
    for (const [p0, p1, p2, p3, cc] of quads) this.face([p0, p1, p2, p3], inside, cc, [g(p0), g(p1), g(p2), g(p3)]);
  }

  /** round tube along a polyline, optional domed ends (Kōrin's piles and ties have rounded ends) */
  tube(path: V3[], radius: number | number[], c: THREE.Color, segs = 10, capStart = false, capEnd = true): void {
    const r = (i: number) => (Array.isArray(radius) ? radius[i] : radius);
    const frames = tubeFrames(path);
    const rings: number[][] = [];
    let s = 0;
    for (let i = 0; i < path.length; i++) {
      if (i > 0) s += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], path[i][2] - path[i - 1][2]);
      const { n, b } = frames[i];
      const ring: number[] = [];
      for (let k = 0; k <= segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const d: V3 = [n[0] * ca + b[0] * sa, n[1] * ca + b[1] * sa, n[2] * ca + b[2] * sa];
        ring.push(this.vert([path[i][0] + d[0] * r(i), path[i][1] + d[1] * r(i), path[i][2] + d[2] * r(i)], d, c, [s, k / segs]));
      }
      rings.push(ring);
    }
    for (let i = 0; i + 1 < rings.length; i++) {
      for (let k = 0; k < segs; k++) {
        const a = rings[i][k];
        const b = rings[i][k + 1];
        const cc = rings[i + 1][k];
        const d = rings[i + 1][k + 1];
        this.tri(a, b, cc);
        this.tri(b, d, cc);
      }
    }
    const cap = (i: number, sign: number) => {
      const { t, n, b } = frames[i];
      const tt: V3 = [t[0] * sign, t[1] * sign, t[2] * sign];
      const R = r(i);
      const rows = 3;
      let prev = rings[i];
      for (let q = 1; q <= rows; q++) {
        const phi = (q / rows) * (Math.PI / 2);
        const rr = Math.cos(phi) * R;
        const h = Math.sin(phi) * R * 0.8;
        const ring: number[] = [];
        for (let k = 0; k <= segs; k++) {
          const a = (k / segs) * Math.PI * 2;
          const d: V3 = [n[0] * Math.cos(a) + b[0] * Math.sin(a), n[1] * Math.cos(a) + b[1] * Math.sin(a), n[2] * Math.cos(a) + b[2] * Math.sin(a)];
          const nn: V3 = [d[0] * Math.cos(phi) + tt[0] * Math.sin(phi), d[1] * Math.cos(phi) + tt[1] * Math.sin(phi), d[2] * Math.cos(phi) + tt[2] * Math.sin(phi)];
          const p = path[i];
          ring.push(this.vert([p[0] + d[0] * rr + tt[0] * h, p[1] + d[1] * rr + tt[1] * h, p[2] + d[2] * rr + tt[2] * h], nn, c, [s + h, k / segs]));
        }
        for (let k = 0; k < segs; k++) {
          if (sign > 0) {
            this.tri(prev[k], prev[k + 1], ring[k]);
            this.tri(prev[k + 1], ring[k + 1], ring[k]);
          } else {
            this.tri(prev[k], ring[k], prev[k + 1]);
            this.tri(prev[k + 1], ring[k], ring[k + 1]);
          }
        }
        prev = ring;
      }
    };
    if (capEnd) cap(path.length - 1, 1);
    if (capStart) cap(0, -1);
  }

  /** double-sided ribbon: centre spine with half-widths across `side` vectors (a leaf, a petal) */
  ribbon(spine: V3[], side: V3[], half: number[], normal: V3[], colors: THREE.Color[]): void {
    const L: number[] = [];
    const R: number[] = [];
    for (let i = 0; i < spine.length; i++) {
      const p = spine[i];
      const s = side[i];
      const h = half[i];
      L.push(this.vert([p[0] - s[0] * h, p[1] - s[1] * h, p[2] - s[2] * h], normal[i], colors[i], [i, 0]));
      R.push(this.vert([p[0] + s[0] * h, p[1] + s[1] * h, p[2] + s[2] * h], normal[i], colors[i], [i, 1]));
    }
    for (let i = 0; i + 1 < spine.length; i++) {
      this.tri(L[i], R[i], L[i + 1]);
      this.tri(R[i], R[i + 1], L[i + 1]);
    }
  }

  /**
   * Blade folded along its spine (a V cross-section, like an iris sword or a cupped
   * petal): the crease stands `fold` × half-width off the plane toward `normal`.
   * Each half is its own facet with its own normal, so the fold reads as two flat
   * tones (the second shaded by `shade`), crisp from either face. `mid` colours the
   * crease (defaults to the edge colours).
   */
  folded(spine: V3[], side: V3[], half: number[], normal: V3[], colors: THREE.Color[], fold: number, shade: number, mid?: THREE.Color[]): void {
    const n = spine.length;
    const Lp: V3[] = [];
    const Mp: V3[] = [];
    const Rp: V3[] = [];
    for (let i = 0; i < n; i++) {
      const p = spine[i];
      const s = side[i];
      const h = half[i];
      const nn = normal[i];
      Lp.push([p[0] - s[0] * h, p[1] - s[1] * h, p[2] - s[2] * h]);
      Mp.push([p[0] + nn[0] * h * fold, p[1] + nn[1] * h * fold, p[2] + nn[2] * h * fold]);
      Rp.push([p[0] + s[0] * h, p[1] + s[1] * h, p[2] + s[2] * h]);
    }
    for (const [A, B, sg, k] of [
      [Lp, Mp, -1, 1],
      [Mp, Rp, 1, shade],
    ] as Array<[V3[], V3[], number, number]>) {
      const a: number[] = [];
      const b: number[] = [];
      for (let i = 0; i < n; i++) {
        const s = side[i];
        const nn = normal[i];
        // facet normal: the plane normal tipped toward this half's edge by the fold
        const fn: V3 = [nn[0] + s[0] * fold * sg, nn[1] + s[1] * fold * sg, nn[2] + s[2] * fold * sg];
        const l = Math.hypot(fn[0], fn[1], fn[2]) || 1;
        const f: V3 = [fn[0] / l, fn[1] / l, fn[2] / l];
        const ce = colors[i].clone().multiplyScalar(k);
        const cm = (mid ? mid[i] : colors[i]).clone().multiplyScalar(k);
        const ca = A === Mp ? cm : ce;
        const cb = B === Mp ? cm : ce;
        a.push(this.vert(A[i], f, ca, [i, 0]));
        b.push(this.vert(B[i], f, cb, [i, 1]));
      }
      for (let i = 0; i + 1 < n; i++) {
        this.tri(a[i], b[i], a[i + 1]);
        this.tri(b[i], b[i + 1], a[i + 1]);
      }
    }
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGrain', new THREE.Float32BufferAttribute(this.grn, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function normalOf(p: V3[]): V3 {
  const a = p[0];
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    const b = p[i];
    const c = p[i + 1];
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    nx += uy * vz - uz * vy;
    ny += uz * vx - ux * vz;
    nz += ux * vy - uy * vx;
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

function tubeFrames(path: V3[]): Array<{ t: V3; n: V3; b: V3 }> {
  const out: Array<{ t: V3; n: V3; b: V3 }> = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)];
    const b = path[Math.min(path.length - 1, i + 1)];
    let t: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(t[0], t[1], t[2]) || 1;
    t = [t[0] / l, t[1] / l, t[2] / l];
    const ref: V3 = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let n: V3 = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const bb: V3 = [t[1] * n[2] - t[2] * n[1], t[2] * n[0] - t[0] * n[2], t[0] * n[1] - t[1] * n[0]];
    out.push({ t, n, b: bb });
  }
  return out;
}

/** deterministic PRNG */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

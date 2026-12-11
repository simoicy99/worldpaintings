import * as THREE from 'three';
import { CAL, add, cross, dot, len, mix, mul, norm, project, sub, type Px, type V3 } from './layout';

export type UV = [number, number];
/** Maps a finished vertex (world point, patch parameters) to painting UV. */
export type UVFn = (p: V3, u: number, v: number) => UV;
export type Rect = [number, number, number, number]; // canvas pixels x0, y0, x1, y1

const pxUV = (x: number, y: number): UV => [x / CAL.W, 1 - y / CAL.H];

function reflect(t: number, a: number, b: number): number {
  const l = b - a;
  let m = (t - a) % (2 * l);
  if (m < 0) m += 2 * l;
  return a + (m <= l ? m : 2 * l - m);
}

/**
 * Paint as the painter saw it: each vertex takes the canvas pixel it projects
 * to.  With `valid`, pixels outside the rectangle fold back into it, so a
 * surface that continues past the canvas edge or behind another object keeps
 * its own brushwork and never borrows a neighbour's.
 */
export function seen(valid?: Rect): UVFn {
  return (p) => {
    const q = project(p);
    if (!valid) return pxUV(q[0], q[1]);
    return pxUV(reflect(q[0], valid[0], valid[2]), reflect(q[1], valid[1], valid[3]));
  };
}
/** Local mapping onto a canvas quad given as (u0v0, u1v0, u1v1, u0v1). */
export function quadTex(q: Px[]): UVFn {
  return (_p, u, v) => {
    const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - v) + (q[3][0] * (1 - u) + q[2][0] * u) * v;
    const y = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - v) + (q[3][1] * (1 - u) + q[2][1] * u) * v;
    return pxUV(x, y);
  };
}
/** Local mapping onto a canvas rectangle: u across, v from its bottom row up. `mirror` folds u about the middle. */
export function rectTex(r: Rect, mirror = false): UVFn {
  return (_p, u, v) => {
    const uu = mirror ? 1 - Math.abs(1 - 2 * u) : u;
    return pxUV(r[0] + (r[2] - r[0]) * uu, r[3] + (r[1] - r[3]) * v);
  };
}

export class Builder {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private count = 0;

  /** With a `tint`, every vertex carries a colour (for a vertex-coloured material); uncoloured vertices take the tint. */
  private readonly tint: V3 | undefined;
  constructor(tint?: V3) {
    this.tint = tint;
  }

  vert(p: V3, uv: UV, c: V3 | undefined = this.tint): number {
    this.pos.push(p[0], p[1], p[2]);
    this.uv.push(uv[0], uv[1]);
    if (c) this.col.push(c[0], c[1], c[2]);
    this.count += 1;
    return this.count - 1;
  }
  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  /** Bilinear patch with shared vertices. `shape` may move each point (arches, bulges). */
  patch(
    c00: V3, c10: V3, c11: V3, c01: V3, nu: number, nv: number, uvOf: UVFn,
    shape?: (p: V3, u: number, v: number) => V3, colour?: (p: V3, u: number, v: number) => V3,
  ): void {
    const base = this.count;
    for (let j = 0; j <= nv; j += 1) {
      for (let i = 0; i <= nu; i += 1) {
        const u = i / nu;
        const v = j / nv;
        let p = mix(mix(c00, c10, u), mix(c01, c11, u), v);
        if (shape) p = shape(p, u, v);
        this.vert(p, uvOf(p, u, v), colour ? colour(p, u, v) : undefined);
      }
    }
    for (let j = 0; j < nv; j += 1) {
      for (let i = 0; i < nu; i += 1) {
        const a = base + j * (nu + 1) + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = c + 1;
        this.tri(a, b, d);
        this.tri(a, d, c);
      }
    }
  }

  /** Flat quad (own vertices) mapped onto a canvas rectangle or quad. */
  quad(a: V3, b: V3, c: V3, d: V3, uvOf: UVFn, n = 1): void {
    this.patch(a, b, c, d, n, n, uvOf);
  }

  /**
   * Square-section bar from a to b.  All four long faces carry the same strip
   * of painted wood (its dark contour included), running along the bar.
   */
  bar(a: V3, b: V3, w: number, d: number, strip: Rect, hint: V3 = [0, 0, 1]): void {
    const axis = norm(sub(b, a));
    let side = cross(axis, hint);
    if (len(side) < 1e-3) side = cross(axis, [1, 0, 0]);
    side = norm(side);
    const front = norm(cross(side, axis));
    const hw = mul(side, w / 2);
    const hd = mul(front, d / 2);
    const ring = (o: V3): V3[] => [add(add(o, hw), hd), add(sub(o, hw), hd), sub(sub(o, hw), hd), sub(add(o, hw), hd)];
    const r0 = ring(a);
    const r1 = ring(b);
    const along = strip[3] - strip[1] >= strip[2] - strip[0];
    const tex: UVFn = (_p, u, v) =>
      along ? pxUV(strip[0] + (strip[2] - strip[0]) * u, strip[3] + (strip[1] - strip[3]) * v)
        : pxUV(strip[0] + (strip[2] - strip[0]) * v, strip[1] + (strip[3] - strip[1]) * u);
    for (let i = 0; i < 4; i += 1) {
      const j = (i + 1) % 4;
      this.patch(r0[i], r0[j], r1[j], r1[i], 1, 1, tex);
    }
    // end grain: a square of the same strip, so a cut end shows brushwork instead of one flat colour
    const cx = (strip[0] + strip[2]) / 2;
    const cy = (strip[1] + strip[3]) / 2;
    const h = Math.min(strip[2] - strip[0], strip[3] - strip[1]) / 2;
    const end: UVFn = (_p, u, v) => pxUV(cx + (u - 0.5) * 2 * h, cy + (v - 0.5) * 2 * h);
    this.patch(r0[0], r0[1], r0[2], r0[3], 1, 1, end);
    this.patch(r1[0], r1[1], r1[2], r1[3], 1, 1, end);
  }

  /**
   * A drawn contour: a thin ribbon of canvas ink through `pts`, its weight changing from point to point
   * (`weights` in metres, cycled) so no two lines read alike.  `hint` is the surface normal it lies on.
   */
  line(pts: V3[], weights: number[], strip: Rect, hint: V3, depth = 0.006): void {
    for (let i = 0; i < pts.length - 1; i += 1) {
      const d = norm(sub(pts[i + 1], pts[i]));
      // neighbours overlap a little, as two strokes of one brush do
      this.bar(sub(pts[i], mul(d, 0.004)), add(pts[i + 1], mul(d, 0.004)), weights[i % weights.length], depth, strip, hint);
    }
  }

  /** Surface of revolution about a vertical axis through `base`; profile is [radius, height] pairs. */
  lathe(base: V3, profile: Array<[number, number]>, seg: number, uvOf: UVFn): void {
    const start = this.count;
    for (let j = 0; j < profile.length; j += 1) {
      for (let i = 0; i <= seg; i += 1) {
        const a = (i / seg) * Math.PI * 2;
        const p: V3 = [base[0] + Math.cos(a) * profile[j][0], base[1] + profile[j][1], base[2] + Math.sin(a) * profile[j][0]];
        this.vert(p, uvOf(p, i / seg, j / (profile.length - 1)));
      }
    }
    for (let j = 0; j < profile.length - 1; j += 1) {
      for (let i = 0; i < seg; i += 1) {
        const a = start + j * (seg + 1) + i;
        const b = a + 1;
        const c = a + seg + 1;
        this.tri(a, c, b);
        this.tri(b, c, c + 1);
      }
    }
  }

  /**
   * Soft form standing off a wall or bed: a canvas outline whose interior is
   * drawn toward the painter along each pixel's own ray, so it keeps the painted
   * silhouette from the easel and has a real belly from the side.  Each vertex
   * keeps the paint of the canvas pixel it was drawn from.
   */
  blob(outline: Px[], at: (p: Px, lift: number) => V3, lift: number): void {
    const cx = outline.reduce((s, p) => s + p[0], 0) / outline.length;
    const cy = outline.reduce((s, p) => s + p[1], 0) / outline.length;
    const rings = [1, 0.72, 0.38];
    const lifts = [0, 0.75, 1];
    const start = this.count;
    for (let r = 0; r < rings.length; r += 1) {
      for (const o of outline) {
        const q: Px = [cx + (o[0] - cx) * rings[r], cy + (o[1] - cy) * rings[r]];
        this.vert(at(q, lift * lifts[r]), pxUV(q[0], q[1]));
      }
    }
    const ci = this.vert(at([cx, cy], lift), pxUV(cx, cy));
    const n = outline.length;
    for (let r = 0; r < rings.length - 1; r += 1) {
      for (let i = 0; i < n; i += 1) {
        const a = start + r * n + i;
        const b = start + r * n + ((i + 1) % n);
        this.tri(a, b, b + n);
        this.tri(a, b + n, a + n);
      }
    }
    const last = start + (rings.length - 1) * n;
    for (let i = 0; i < n; i += 1) this.tri(last + i, last + ((i + 1) % n), ci);
  }

  get empty(): boolean {
    return this.count === 0;
  }

  mesh(material: THREE.Material, name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length === this.pos.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material);
    m.name = name;
    return m;
  }
}

export const v3 = (p: V3): THREE.Vector3 => new THREE.Vector3(p[0], p[1], p[2]);
/** Point at height fraction t between a foot and a top. */
export const up = (foot: V3, top: V3, t: number): V3 => mix(foot, top, t);
export { dot };

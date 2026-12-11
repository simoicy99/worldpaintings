import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

type V3 = [number, number, number];

/**
 * A clean rectangle of Degas's own paint (source u, v, top-left origin) and the
 * size in metres one copy covers. Copies are laid mirror to mirror, so walls,
 * ceiling and joinery away from the frame are still his brushwork and colour.
 */
export interface Patch {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  w: number;
  h: number;
}

export const WALL: Patch = { u0: 0.105, v0: 0.07, u1: 0.235, v1: 0.29, w: 1.3, h: 2.4 };
export const CEIL: Patch = { u0: 0.8, v0: 0.015, u1: 0.98, v1: 0.085, w: 2.4, h: 1.0 };
export const BOARDS: Patch = { u0: 0.52, v0: 0.74, u1: 0.8, v1: 0.94, w: 2.2, h: 1.7 };
export const SKY: Patch = { u0: 0.378, v0: 0.105, u1: 0.432, v1: 0.212, w: 1.2, h: 2.4 };

export type Shade = number | [number, number, number] | ((p: THREE.Vector3) => [number, number, number]);

const tri = (q: number) => 1 - Math.abs(1 - (((q % 2) + 2) % 2));

/** Collects unlit painted surfaces into one mesh that samples the original. */
export class Painted {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private readonly tmp = new THREE.Vector3();

  private shade(s: Shade, p: THREE.Vector3): [number, number, number] {
    if (typeof s === 'number') return [s, s, s];
    if (Array.isArray(s)) return s;
    return s(p);
  }

  /** Flat rectangle from `o` along `ex` and `ey` (metres), tiled with `patch`. */
  quad(o: V3, ex: V3, ey: V3, patch: Patch, shade: Shade = 1): this {
    const w = Math.hypot(...ex);
    const h = Math.hypot(...ey);
    if (w < 1e-5 || h < 1e-5) return this;
    const stops = (len: number, period: number): number[] => {
      const out = [0];
      const step = period / 2;
      for (let x = step; x < len - 1e-4; x += step) out.push(x);
      out.push(len);
      return out;
    };
    const xs = stops(w, patch.w);
    const ys = stops(h, patch.h);
    const base = this.pos.length / 3;
    for (const y of ys) {
      for (const x of xs) {
        const p = this.tmp.set(
          o[0] + (ex[0] * x) / w + (ey[0] * y) / h,
          o[1] + (ex[1] * x) / w + (ey[1] * y) / h,
          o[2] + (ex[2] * x) / w + (ey[2] * y) / h,
        );
        this.pos.push(p.x, p.y, p.z);
        const u = patch.u0 + (patch.u1 - patch.u0) * tri(x / patch.w);
        const v = patch.v0 + (patch.v1 - patch.v0) * tri(y / patch.h);
        this.uv.push(u, 1 - v);
        this.col.push(...this.shade(shade, p));
      }
    }
    const nx = xs.length;
    for (let j = 0; j + 1 < ys.length; j++) {
      for (let i = 0; i + 1 < nx; i++) {
        const a = base + j * nx + i;
        this.idx.push(a, a + 1, a + nx, a + 1, a + nx + 1, a + nx);
      }
    }
    return this;
  }

  /** Axis-aligned box (in the mesh's own frame); `top`/`side` shades, no underside. */
  box(min: V3, max: V3, patch: Patch, top: Shade = 1, side: Shade = 0.78, bottom?: Shade): this {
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
    if (bottom !== undefined) this.quad([x0, y0, z0], [dx, 0, 0], [0, 0, dz], patch, bottom);
    return this;
  }

  /**
   * Surface whose paint is the painter's own view of it: `at(fx, fy)` gives world
   * points for grid fractions 0..1 on an nx-by-ny grid, `fix` may fold source coordinates away from
   * anything that stood in front of the surface in the painting. `keep` drops
   * cells (by source coordinate of their centre) outside a traced contour.
   */
  projected(
    a: AtelierContext,
    nx: number,
    ny: number,
    at: (fx: number, fy: number) => THREE.Vector3,
    fix?: (u: number, v: number) => [number, number],
    keep?: (u: number, v: number) => boolean,
    shade: Shade = 1,
  ): this {
    const base = this.pos.length / 3;
    const raw: Array<[number, number]> = [];
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const p = at(i / nx, j / ny);
        const q = a.project(p) ?? { u: 0.5, v: 0.5 };
        raw.push([q.u, q.v]);
        const [u, v] = fix ? fix(q.u, q.v) : [q.u, q.v];
        this.pos.push(p.x, p.y, p.z);
        this.uv.push(u, 1 - v);
        this.col.push(...this.shade(shade, p));
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * (nx + 1) + i;
        if (keep) {
          const c = [k, k + 1, k + nx + 1, k + nx + 2];
          const u = c.reduce((s, n) => s + raw[n][0], 0) / 4;
          const v = c.reduce((s, n) => s + raw[n][1], 0) / 4;
          if (!keep(u, v)) continue;
        }
        const b = base + k;
        this.idx.push(b, b + 1, b + nx + 1, b + 1, b + nx + 2, b + nx + 1);
      }
    }
    return this;
  }

  mesh(a: AtelierContext, name: string, parent: THREE.Object3D, castShadow = false): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, paintMaterial(a));
    m.name = name;
    m.castShadow = castShadow;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }
}

const materials = new WeakMap<THREE.Texture, THREE.MeshBasicMaterial>();

/** One unlit material per world: the original as painted, tinted per vertex. */
export function paintMaterial(a: AtelierContext): THREE.MeshBasicMaterial {
  let m = materials.get(a.original);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: a.original, vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
    m.name = 'dance-class:paint';
    materials.set(a.original, m);
  }
  return m;
}

export function insideOutline(outline: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Folds a value back into [lo, hi] by reflection. */
export function fold(x: number, lo: number, hi: number): number {
  return lo + (hi - lo) * tri((x - lo) / (hi - lo));
}

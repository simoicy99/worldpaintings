import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { UV } from './traces';

/**
 * Lofted anatomy for the sides of the cattle the painter never saw. Forms are built from
 * cross-sections (rings) with separate upper, lower and lateral radii, then fitted to the
 * painting: every vertex is kept inside the animal's traced silhouette as seen from the
 * easel and behind its painted surface, so the opening view is untouched while the far
 * flank, back and legs are real modelled hide.
 */

const hash3 = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

export function vnoise(x: number, y: number, z = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - ix);
  const fy = f(y - iy);
  const fz = f(z - iz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const at = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz);
  return l(
    l(l(at(0, 0, 0), at(1, 0, 0), fx), l(at(0, 1, 0), at(1, 1, 0), fx), fy),
    l(l(at(0, 0, 1), at(1, 0, 1), fx), l(at(0, 1, 1), at(1, 1, 1), fx), fy),
    fz,
  );
}

export function fbm(x: number, y: number, z = 0): number {
  return 0.55 * vnoise(x, y, z) + 0.3 * vnoise(x * 2.03 + 7.1, y * 2.03 + 3.3, z * 2.03) + 0.15 * vnoise(x * 4.11 + 3.7, y * 4.11, z * 4.11 + 5.9);
}

export const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Cross-section: centre, radius toward the hint axis (p), away from it (q) and sideways (w). */
export interface Ring {
  c: THREE.Vector3;
  p: number;
  q: number;
  w: number;
}

export const ring = (c: THREE.Vector3, p: number, w: number, q = p): Ring => ({ c, p, q, w });

/** Catmull-Rom refinement of a ring list (k extra rings per span). */
export function refine(rings: ReadonlyArray<Ring>, k: number): Ring[] {
  const out: Ring[] = [];
  const n = rings.length;
  const cr = (a: number, b: number, c: number, d: number, t: number): number =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i + 1 < n; i++) {
    const r0 = rings[Math.max(0, i - 1)];
    const r1 = rings[i];
    const r2 = rings[i + 1];
    const r3 = rings[Math.min(n - 1, i + 2)];
    for (let j = 0; j <= k; j++) {
      const t = j / (k + 1);
      out.push({
        c: new THREE.Vector3(cr(r0.c.x, r1.c.x, r2.c.x, r3.c.x, t), cr(r0.c.y, r1.c.y, r2.c.y, r3.c.y, t), cr(r0.c.z, r1.c.z, r2.c.z, r3.c.z, t)),
        p: Math.max(0.002, cr(r0.p, r1.p, r2.p, r3.p, t)),
        q: Math.max(0.002, cr(r0.q, r1.q, r2.q, r3.q, t)),
        w: Math.max(0.002, cr(r0.w, r1.w, r2.w, r3.w, t)),
      });
    }
  }
  out.push(rings[n - 1]);
  return out;
}

/** A painted surface of the scene: its silhouette and the forward depth of its plane. */
export interface Cover {
  outline: UV[];
  depth: number;
  box: [number, number, number, number];
}

export function cover(outline: UV[], depth: number): Cover {
  let u0 = Infinity;
  let v0 = Infinity;
  let u1 = -Infinity;
  let v1 = -Infinity;
  for (const [u, v] of outline) {
    u0 = Math.min(u0, u);
    v0 = Math.min(v0, v);
    u1 = Math.max(u1, u);
    v1 = Math.max(v1, v);
  }
  return { outline, depth, box: [u0, v0, u1, v1] };
}

/** How a form is held to the painting. */
export interface Fit {
  /** the form's own painted silhouettes (source u,v): seen from the easel it stays inside them or behind a nearer surface */
  allow?: UV[][];
  /** nothing comes nearer the painter than this forward depth (the form's own painted plane) */
  minDepth?: number;
}

export interface TintInfo {
  /** 0..1 along the loft */
  t: number;
  /** direction round the section: cos toward the hint axis, sin sideways */
  cos: number;
  sin: number;
  /** where the vertex lands in the painting, when it does */
  uv: { u: number; v: number } | null;
  /** true when uv lies inside the first allowed silhouette (the animal's own paint) */
  own: boolean;
}

export type Tint = (p: THREE.Vector3, k: TintInfo) => THREE.Color;

const inside = (poly: UV[], u: number, v: number): boolean => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i];
    const [uj, vj] = poly[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c;
  }
  return c;
};

/** Reads painted colour out of the original (sRGB 0..1), softly, or null if the pixels are not readable. */
export function paintSampler(a: AtelierContext): ((u: number, v: number) => [number, number, number]) | null {
  try {
    const img = a.original.image as CanvasImageSource & { width: number; height: number };
    if (!img || !img.width || typeof document === 'undefined') return null;
    const W = 420;
    const H = Math.max(1, Math.round((W * img.height) / img.width));
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    return (u, v) => {
      const x = Math.min(W - 1, Math.max(0, Math.round(u * W - 0.5)));
      const y = Math.min(H - 1, Math.max(0, Math.round(v * H - 0.5)));
      const i = (y * W + x) * 4;
      return [d[i] / 255, d[i + 1] / 255, d[i + 2] / 255];
    };
  } catch {
    return null;
  }
}

/** Collects lofted forms into one vertex-painted mesh. */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly ray0: THREE.Vector3;
  moved = 0;
  total = 0;

  constructor(
    readonly a: AtelierContext,
    readonly name: string,
    /** every painted surface of the herd, for keeping modelled hide behind the paint */
    readonly covers: ReadonlyArray<Cover> = [],
  ) {
    this.ray0 = a.pixel(0.5, 0.5, 1).sub(a.eye);
  }

  /**
   * Holds p to the painting and returns its image point. Seen from the easel a vertex must lie
   * inside its own silhouette or behind a nearer painted surface; otherwise it is drawn in to
   * the nearest edge of its own silhouette. It is then set behind every painted surface it
   * lies under, so no modelled hide ever shows in front of the paint.
   */
  fit(p: THREE.Vector3, fit: Fit | undefined, out: { own: boolean }): { u: number; v: number } | null {
    const a = this.a;
    const uv = a.project(p);
    out.own = false;
    if (!uv) return null;
    if (!fit) return uv;
    let { u, v } = uv;
    // forward depth of p: rays are linear in depth
    const unit = a.pixel(u, v, 1).sub(a.eye);
    let depth = p.distanceTo(a.eye) / unit.length();
    let changed = false;
    const allow = fit.allow ?? [];
    let mine = false;
    for (let i = 0; i < allow.length; i++) {
      if (inside(allow[i], u, v)) {
        mine = true;
        out.own = i === 0;
        break;
      }
    }
    if (!mine && allow.length) {
      let hidden = false;
      for (const c of this.covers) {
        if (c.depth < depth - 0.02 && u >= c.box[0] && u <= c.box[2] && v >= c.box[1] && v <= c.box[3] && inside(c.outline, u, v)) {
          hidden = true;
          break;
        }
      }
      if (!hidden) {
        const asp = a.size.aspect;
        let best = Infinity;
        let bu = u;
        let bv = v;
        let bi = 0;
        for (let k = 0; k < allow.length; k++) {
          const poly = allow[k];
          for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const ax = poly[j][0] * asp;
            const ay = poly[j][1];
            const ex = poly[i][0] * asp - ax;
            const ey = poly[i][1] - ay;
            const t = Math.min(1, Math.max(0, ((u * asp - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey || 1)));
            const qx = ax + ex * t;
            const qy = ay + ey * t;
            const dd = (qx - u * asp) ** 2 + (qy - v) ** 2;
            if (dd < best) {
              best = dd;
              bu = qx;
              bv = qy;
              bi = k;
            }
          }
        }
        // carry on a little past the edge, into the silhouette
        const d = Math.sqrt(best) || 1;
        const eps = 0.004;
        u = (bu + ((bu - u * asp) / d) * eps) / asp;
        v = bv + ((bv - v) / d) * eps;
        out.own = bi === 0;
        changed = true;
      }
    }
    let need = fit.minDepth ?? 0;
    for (const c of this.covers) {
      if (c.depth <= depth + 0.3 && c.depth + 0.025 > need && u >= c.box[0] && u <= c.box[2] && v >= c.box[1] && v <= c.box[3] && inside(c.outline, u, v)) need = c.depth + 0.025;
    }
    if (depth < need) {
      depth = need;
      changed = true;
    }
    if (changed) {
      p.copy(a.pixel(u, v, depth));
      this.moved++;
    }
    return { u, v };
  }

  /**
   * Loft through rings. `hint` is the direction the p radius should point (up for a trunk,
   * forward for a leg); `sq` < 1 squares the section toward a slab-sided barrel.
   */
  tube(
    rings: ReadonlyArray<Ring>,
    seg: number,
    hint: THREE.Vector3,
    tint: Tint,
    opt: { fit?: Fit; sq?: number; caps?: boolean; ridge?: number } = {},
  ): void {
    const n = rings.length;
    const base = this.pos.length / 3;
    const pt = new THREE.Vector3();
    const own = { own: false };
    const sq = opt.sq ?? 1;
    const pw = (x: number): number => Math.sign(x) * Math.abs(x) ** sq;
    const put = (p: THREE.Vector3, k: Omit<TintInfo, 'uv' | 'own'>): void => {
      const uv = this.fit(p, opt.fit, own);
      const c = tint(p, { ...k, uv, own: own.own });
      this.pos.push(p.x, p.y, p.z);
      this.col.push(c.r, c.g, c.b);
      this.total++;
    };
    const t = new THREE.Vector3();
    const nn = new THREE.Vector3();
    const bb = new THREE.Vector3();
    let last = hint.clone();
    for (let i = 0; i < n; i++) {
      const prev = rings[Math.max(0, i - 1)].c;
      const next = rings[Math.min(n - 1, i + 1)].c;
      t.subVectors(next, prev).normalize();
      nn.copy(hint).addScaledVector(t, -t.dot(hint));
      if (nn.lengthSq() < 0.04) nn.copy(last).addScaledVector(t, -t.dot(last));
      nn.normalize();
      last = nn.clone();
      bb.crossVectors(t, nn);
      const r = rings[i];
      for (let j = 0; j < seg; j++) {
        const th = (j / seg) * Math.PI * 2;
        const cs = Math.cos(th);
        const sn = Math.sin(th);
        let up = pw(cs) * (cs > 0 ? r.p : r.q);
        if (opt.ridge && cs > 0.93) up += opt.ridge * sstep(0.93, 1, cs);
        pt.copy(r.c).addScaledVector(nn, up).addScaledVector(bb, pw(sn) * r.w);
        put(pt, { t: n > 1 ? i / (n - 1) : 0, cos: cs, sin: sn });
      }
    }
    for (let i = 0; i + 1 < n; i++) {
      for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg;
        const a = base + i * seg + j;
        const b = base + i * seg + j1;
        const c = base + (i + 1) * seg + j;
        const d = base + (i + 1) * seg + j1;
        this.idx.push(a, b, c, b, d, c);
      }
    }
    if (opt.caps ?? true) {
      for (const end of [0, n - 1]) {
        const k = this.pos.length / 3;
        pt.copy(rings[end].c);
        put(pt, { t: end === 0 ? 0 : 1, cos: 0, sin: 0 });
        for (let j = 0; j < seg; j++) {
          const a = base + end * seg + j;
          const b = base + end * seg + ((j + 1) % seg);
          if (end === 0) this.idx.push(k, b, a);
          else this.idx.push(k, a, b);
        }
      }
    }
  }

  /** A rounded mass (muscle, bone point, eye): radii along `axis`, toward `hint`, and sideways. */
  blob(center: THREE.Vector3, axis: THREE.Vector3, hint: THREE.Vector3, radii: [number, number, number], tint: Tint, fit?: Fit, seg = 8): void {
    const rings: Ring[] = [];
    const steps = Math.max(6, seg);
    const ax = axis.clone().normalize();
    for (let i = 0; i <= steps; i++) {
      const ph = (i / steps) * Math.PI;
      const s = Math.max(0.08, Math.sin(ph));
      rings.push(ring(center.clone().addScaledVector(ax, -Math.cos(ph) * radii[0]), radii[1] * s, radii[2] * s));
    }
    this.tube(rings, seg, hint, tint, { fit });
  }

  build(parent?: THREE.Object3D): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = this.a.material('#ffffff');
    m.vertexColors = true;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = this.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    (parent ?? this.a.scene).add(mesh);
    return mesh;
  }
}

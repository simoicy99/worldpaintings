import * as THREE from 'three';

/** Lofted, closed forms for hand-sculpted anatomy and tack, with per-vertex paint. */

const hash3 = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Value noise in 0..1. */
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

export const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One cross-section: centre, half-extent in the picture plane (rn) and across the body (rz). */
export interface Station {
  c: THREE.Vector3;
  rn: number;
  rz: number;
}

export interface Frame {
  t: THREE.Vector3;
  n: THREE.Vector3;
  b: THREE.Vector3;
}

const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

/**
 * Frames along a path. The lateral axis b starts as close to +Z (toward the
 * painter) as the path allows and is carried along without twisting, so
 * sin(theta) > 0 is the painter's side for paths lying in the picture plane.
 */
export function frames(st: ReadonlyArray<Station>, closed = false): Frame[] {
  const n = st.length;
  const out: Frame[] = [];
  let b = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const prev = st[closed ? (i - 1 + n) % n : Math.max(0, i - 1)].c;
    const next = st[closed ? (i + 1) % n : Math.min(n - 1, i + 1)].c;
    const t = new THREE.Vector3().subVectors(next, prev).normalize();
    const seed = i === 0 ? (Math.abs(t.dot(Z)) > 0.92 ? X : Z) : b;
    b = seed.clone().addScaledVector(t, -t.dot(seed)).normalize();
    out.push({ t, n: new THREE.Vector3().crossVectors(b, t), b: b.clone() });
  }
  return out;
}

export function ringPoint(s: Station, f: Frame, theta: number, scale = 1, out = new THREE.Vector3()): THREE.Vector3 {
  return out
    .copy(s.c)
    .addScaledVector(f.n, s.rn * scale * Math.cos(theta))
    .addScaledVector(f.b, s.rz * scale * Math.sin(theta));
}

export type Tint = (p: THREE.Vector3, station: number, theta: number) => THREE.Color;

/** Collects many lofted tubes into one vertex-coloured geometry. */
export class Sculpt {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];

  tube(st: ReadonlyArray<Station>, seg: number, tint: Tint, opt: { scale?: number; closed?: boolean; caps?: boolean } = {}): void {
    const closed = opt.closed ?? false;
    const caps = !closed && (opt.caps ?? true);
    const fr = frames(st, closed);
    const base = this.pos.length / 3;
    const p = new THREE.Vector3();
    const n = st.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < seg; j++) {
        const th = (j / seg) * Math.PI * 2;
        ringPoint(st[i], fr[i], th, opt.scale ?? 1, p);
        const c = tint(p, i, th);
        this.pos.push(p.x, p.y, p.z);
        this.col.push(c.r, c.g, c.b);
      }
    }
    const rings = closed ? n : n - 1;
    for (let i = 0; i < rings; i++) {
      const i1 = (i + 1) % n;
      for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg;
        const a = base + i * seg + j;
        const b = base + i * seg + j1;
        const c = base + i1 * seg + j;
        const d = base + i1 * seg + j1;
        this.idx.push(a, b, c, b, d, c);
      }
    }
    if (caps) {
      for (const end of [0, n - 1]) {
        const k = this.pos.length / 3;
        const c = tint(st[end].c, end, 0);
        this.pos.push(st[end].c.x, st[end].c.y, st[end].c.z);
        this.col.push(c.r, c.g, c.b);
        for (let j = 0; j < seg; j++) {
          const a = base + end * seg + j;
          const b = base + end * seg + ((j + 1) % seg);
          if (end === 0) this.idx.push(k, b, a);
          else this.idx.push(k, a, b);
        }
      }
    }
  }

  /** Round tube of constant radius along a polyline. */
  cord(points: ReadonlyArray<THREE.Vector3>, r: number, color: THREE.Color, closed = false, seg = 6): void {
    this.tube(points.map((c) => ({ c, rn: r, rz: r })), seg, () => color, { closed });
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}

/**
 * The painter's side of a loft as an open skin (theta from th0 to th1), for the
 * painter-projected material. `aPaint` fades toward the silhouette so no rim of
 * background paint is carried round the edge of the form.
 */
export function skin(st: ReadonlyArray<Station>, steps: number, th0: number, th1: number, eye: THREE.Vector3, scale = 1): THREE.BufferGeometry {
  const fr = frames(st);
  const pos: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const w = steps + 1;
  for (let i = 0; i < st.length; i++) {
    for (let j = 0; j <= steps; j++) {
      ringPoint(st[i], fr[i], th0 + ((th1 - th0) * j) / steps, scale, p);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i + 1 < st.length; i++) {
    for (let j = 0; j < steps; j++) {
      const a = i * w + j;
      const b = a + 1;
      const c = a + w;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nor = g.getAttribute('normal');
  const paint = new Float32Array(pos.length / 3);
  const n = new THREE.Vector3();
  for (let i = 0; i < paint.length; i++) {
    p.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    n.fromBufferAttribute(nor, i);
    paint[i] = smoothstep(0.06, 0.34, n.dot(p.subVectors(eye, p).normalize()));
  }
  g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 1));
  g.computeBoundingSphere();
  return g;
}

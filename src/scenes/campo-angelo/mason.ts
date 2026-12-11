import * as THREE from 'three';
import { EYE, lean, project } from './cam';

export type P3 = [number, number, number];
type Ring2 = [number, number][];

interface Bucket {
  pos: number[];
  nor: number[];
  col: number[];
  /** 1 where the face may carry the original paint */
  flag: number[];
}

const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const N = new THREE.Vector3();
const TMP = new THREE.Color();

/** Deterministic noise in 0..1. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Collects flat-shaded masonry into a few merged meshes. Parts are authored
 * upright in world metres; `finish` leans them onto the painter's columns and,
 * for painted buckets, marks the faces that look at the painter inside the frame.
 */
export class Mason {
  private readonly buckets = new Map<string, Bucket>();
  private count = 0;
  /** tone variation applied per part */
  jitter = 0.07;

  private bucket(key: string): Bucket {
    let b = this.buckets.get(key);
    if (!b) {
      b = { pos: [], nor: [], col: [], flag: [] };
      this.buckets.set(key, b);
    }
    return b;
  }

  /** Slightly varied tone of `color` for the next part. */
  private tone(color: string): THREE.Color {
    const k = 1 + (hash(++this.count) - 0.5) * 2 * this.jitter;
    TMP.set(color);
    TMP.r = Math.min(1, TMP.r * k);
    TMP.g = Math.min(1, TMP.g * (k + (hash(this.count * 1.7) - 0.5) * 0.03));
    TMP.b = Math.min(1, TMP.b * (k - (hash(this.count * 2.3) - 0.5) * 0.04));
    return TMP;
  }

  private push(b: Bucket, a: P3, bb: P3, c: P3, col: THREE.Color, inside: P3 | null, paint: boolean): void {
    A.set(...a);
    B.set(...bb);
    C.set(...c);
    N.subVectors(B, A).cross(C.clone().sub(A));
    if (N.lengthSq() < 1e-12) return;
    N.normalize();
    let flip = false;
    if (inside) flip = N.dot(new THREE.Vector3(...inside).sub(A)) > 0;
    if (flip) N.negate();
    const order = flip ? [a, c, bb] : [a, bb, c];
    for (const p of order) {
      b.pos.push(p[0], p[1], p[2]);
      b.nor.push(N.x, N.y, N.z);
      b.col.push(col.r, col.g, col.b);
      b.flag.push(paint ? 1 : 0);
    }
  }

  /** Triangle; its normal is turned away from `inside` when given. */
  tri(key: string, a: P3, b: P3, c: P3, color: string, inside: P3 | null = null, paint = true): void {
    this.push(this.bucket(key), a, b, c, this.tone(color).clone(), inside, paint);
  }

  quad(key: string, a: P3, b: P3, c: P3, d: P3, color: string, inside: P3 | null = null, paint = true): void {
    const col = this.tone(color).clone();
    const k = this.bucket(key);
    this.push(k, a, b, c, col, inside, paint);
    this.push(k, a, c, d, col, inside, paint);
  }

  /** Closed six-sided solid: p[0..3] one face in order, p[4..7] the opposite face in the same order. */
  hexa(key: string, p: P3[], color: string, paint = true): void {
    const col = this.tone(color).clone();
    const k = this.bucket(key);
    const c: P3 = [0, 0, 0];
    for (const q of p) {
      c[0] += q[0] / 8;
      c[1] += q[1] / 8;
      c[2] += q[2] / 8;
    }
    const faces = [
      [0, 1, 2, 3],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ];
    for (const [a, b, d, e] of faces) {
      this.push(k, p[a], p[b], p[d], col, c, paint);
      this.push(k, p[a], p[d], p[e], col, c, paint);
    }
  }

  /**
   * Upright prism over a footprint of [x, z] corners, its walls cut into strips
   * no wider than `seg` so they follow the lean exactly where details sit on them.
   */
  prism(key: string, f: [number, number][], y0: number, y1: number, color: string, paint = true, seg = 1.25): void {
    const col = this.tone(color).clone();
    const k = this.bucket(key);
    let cx = 0;
    let cz = 0;
    for (const q of f) {
      cx += q[0] / f.length;
      cz += q[1] / f.length;
    }
    const c: P3 = [cx, (y0 + y1) / 2, cz];
    for (let i = 0; i < f.length; i++) {
      const a = f[i];
      const b = f[(i + 1) % f.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / seg));
      for (let j = 0; j < n; j++) {
        const p: [number, number] = [a[0] + ((b[0] - a[0]) * j) / n, a[1] + ((b[1] - a[1]) * j) / n];
        const q: [number, number] = [a[0] + ((b[0] - a[0]) * (j + 1)) / n, a[1] + ((b[1] - a[1]) * (j + 1)) / n];
        this.push(k, [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], col, c, paint);
        this.push(k, [p[0], y0, p[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], col, c, paint);
        this.push(k, [cx, y1, cz], [p[0], y1, p[1]], [q[0], y1, q[1]], col, c, paint);
        this.push(k, [cx, y0, cz], [p[0], y0, p[1]], [q[0], y0, q[1]], col, c, false);
      }
    }
  }

  /** Box centred at (cx, cy, cz), optionally turned about Y. */
  box(key: string, c: P3, s: P3, color: string, rotY = 0, paint = true): void {
    const cs = Math.cos(rotY);
    const sn = Math.sin(rotY);
    const pt = (i: number, j: number, k: number): P3 => {
      const lx = (i * s[0]) / 2;
      const lz = (k * s[2]) / 2;
      return [c[0] + lx * cs + lz * sn, c[1] + (j * s[1]) / 2, c[2] - lx * sn + lz * cs];
    };
    this.hexa(key, [pt(-1, -1, 1), pt(1, -1, 1), pt(1, 1, 1), pt(-1, 1, 1), pt(-1, -1, -1), pt(1, -1, -1), pt(1, 1, -1), pt(-1, 1, -1)], color, paint);
  }

  /** Square-section beam between two points. */
  beam(key: string, a: P3, b: P3, w: number, color: string, paint = true): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const up = Math.abs(d.y) > 0.95 * d.length() ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3().crossVectors(d, up).normalize().multiplyScalar(w / 2);
    const t = new THREE.Vector3().crossVectors(d, s).normalize().multiplyScalar(w / 2);
    const at = (p: P3, i: number, j: number): P3 => [p[0] + s.x * i + t.x * j, p[1] + s.y * i + t.y * j, p[2] + s.z * i + t.z * j];
    this.hexa(key, [at(a, -1, -1), at(a, 1, -1), at(a, 1, 1), at(a, -1, 1), at(b, -1, -1), at(b, 1, -1), at(b, 1, 1), at(b, -1, 1)], color, paint);
  }

  /** Any three.js geometry, placed by `m`. */
  geo(key: string, g: THREE.BufferGeometry, m: THREE.Matrix4, color: string, paint = true): void {
    const src = g.index ? g.toNonIndexed() : g;
    const pos = src.getAttribute('position');
    const col = this.tone(color).clone();
    const k = this.bucket(key);
    const v: P3[] = [];
    for (let i = 0; i < pos.count; i++) {
      A.fromBufferAttribute(pos, i).applyMatrix4(m);
      v.push([A.x, A.y, A.z]);
    }
    const flipped = m.determinant() < 0;
    for (let i = 0; i + 2 < v.length; i += 3) {
      if (flipped) this.push(k, v[i], v[i + 2], v[i + 1], col, null, paint);
      else this.push(k, v[i], v[i + 1], v[i + 2], col, null, paint);
    }
    if (src !== g) src.dispose();
    g.dispose();
  }

  /** Upright cylinder / cone / prism (radial segments `n`), base centre at c. */
  drum(key: string, c: P3, r0: number, r1: number, h: number, n: number, color: string, rotY = 0, paint = true): void {
    const g = new THREE.CylinderGeometry(Math.max(1e-3, r1), Math.max(1e-3, r0), h, n, 1, false);
    const m = new THREE.Matrix4().makeRotationY(rotY).setPosition(c[0], c[1] + h / 2, c[2]);
    this.geo(key, g, m, color, paint);
  }

  ball(key: string, c: P3, r: P3, color: string, paint = true): void {
    const g = new THREE.SphereGeometry(1, 12, 8);
    const m = new THREE.Matrix4().makeScale(r[0], r[1], r[2]).setPosition(c[0], c[1], c[2]);
    this.geo(key, g, m, color, paint);
  }

  /** Builds one mesh per bucket whose key starts with `prefix`. */
  finish(prefix: string, material: THREE.Material, parent: THREE.Object3D, painted: boolean, leaned = painted): THREE.Mesh | null {
    const b = this.buckets.get(prefix);
    if (!b || b.pos.length === 0) return null;
    this.buckets.delete(prefix);
    const n = b.pos.length / 3;
    const pos = new Float32Array(b.pos);
    if (leaned) for (let i = 0; i < n; i++) pos[i * 3] = lean(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    if (painted) {
      const flags = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = pos[i * 3];
        const y = pos[i * 3 + 1];
        const z = pos[i * 3 + 2];
        const facing = b.nor[i * 3] * -x + b.nor[i * 3 + 1] * (EYE - y) + b.nor[i * 3 + 2] * -z > 0;
        const uv = project(x, y, z);
        const inFrame = !!uv && uv[0] > -0.004 && uv[0] < 1.004 && uv[1] > -0.004 && uv[1] < 1.004;
        flags[i] = b.flag[i] && facing && inFrame ? 1 : 0;
      }
      g.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = prefix;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

/**
 * A straight wall on plan from a to b ([x, z] at paving level). Seen from
 * outside, a is on the left and b on the right; `out` is metres off the face.
 */
export class Wall {
  readonly len: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;

  constructor(
    readonly a: [number, number],
    readonly b: [number, number],
  ) {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    this.len = Math.hypot(dx, dz) || 1;
    this.tx = dx / this.len;
    this.tz = dz / this.len;
    this.nx = -this.tz;
    this.nz = this.tx;
  }

  at(s: number, y: number, out = 0): P3 {
    return [this.a[0] + this.tx * s + this.nx * out, y, this.a[1] + this.tz * s + this.nz * out];
  }

  /** Slab on the wall: s0..s1 along, y0..y1 up, o0..o1 off the face. */
  slab(m: Mason, key: string, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, color: string, paint = true): void {
    if (s1 - s0 > 2.5) {
      // long courses are laid in pieces so they stay on the leaned wall
      const n = Math.ceil((s1 - s0) / 2);
      for (let i = 0; i < n; i++) this.slab(m, key, s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n, y0, y1, o0, o1, color, paint);
      return;
    }
    m.hexa(
      key,
      [this.at(s0, y0, o1), this.at(s1, y0, o1), this.at(s1, y1, o1), this.at(s0, y1, o1), this.at(s0, y0, o0), this.at(s1, y0, o0), this.at(s1, y1, o0), this.at(s0, y1, o0)],
      color,
      paint,
    );
  }

  /** Band following a polyline of (s, y) points on the wall, `w` wide, standing o0..o1 off the face. */
  band(m: Mason, key: string, pts: Ring2, w: number, o0: number, o1: number, color: string, paint = true): void {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a0, b0] = pts[i];
      const [a1, b1] = pts[i + 1];
      const l = Math.hypot(a1 - a0, b1 - b0) || 1;
      // run each piece a little past its ends so the joints of a curve stay closed
      const ex = ((a1 - a0) / l) * w * 0.25;
      const ey = ((b1 - b0) / l) * w * 0.25;
      const s0 = a0 - ex;
      const y0 = b0 - ey;
      const s1 = a1 + ex;
      const y1 = b1 + ey;
      const ps = (-(y1 - y0) / l) * (w / 2);
      const py = ((s1 - s0) / l) * (w / 2);
      m.hexa(
        key,
        [
          this.at(s0 - ps, y0 - py, o1),
          this.at(s1 - ps, y1 - py, o1),
          this.at(s1 + ps, y1 + py, o1),
          this.at(s0 + ps, y0 + py, o1),
          this.at(s0 - ps, y0 - py, o0),
          this.at(s1 - ps, y1 - py, o0),
          this.at(s1 + ps, y1 + py, o0),
          this.at(s0 + ps, y0 + py, o0),
        ],
        color,
        paint,
      );
    }
  }

  /** Flat filled polygon of (s, y) points standing `out` off the face (fan from its centroid). */
  panel(m: Mason, key: string, pts: Ring2, out: number, color: string, paint = true): void {
    let cs = 0;
    let cy = 0;
    for (const [s, y] of pts) {
      cs += s / pts.length;
      cy += y / pts.length;
    }
    const c = this.at(cs, cy, out);
    const inside = this.at(cs, cy, out - 1);
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      m.tri(key, c, this.at(p[0], p[1], out), this.at(q[0], q[1], out), color, inside, paint);
    }
  }
}

export type ArchKind = 'round' | 'pointed' | 'ogee' | 'flat';

/** Outline of an opening s0..s1 wide from sill y0, springing at ys, apex at ya: left jamb up, over the head, right jamb down. */
export function archLine(s0: number, s1: number, y0: number, ys: number, ya: number, kind: ArchKind, steps = 6): Ring2 {
  const pts: Ring2 = [[s0, y0]];
  const mid = (s0 + s1) / 2;
  const hw = (s1 - s0) / 2;
  const rise = ya - ys;
  if (kind === 'flat') {
    pts.push([s0, ya], [s1, ya]);
  } else {
    for (let i = 0; i <= steps * 2; i++) {
      const t = i / (steps * 2); // 0 left spring, 0.5 apex, 1 right spring
      const k = Math.abs(1 - 2 * t); // 1 at springs, 0 at apex
      let w: number;
      let h: number;
      if (kind === 'round') {
        const a = (1 - k) * (Math.PI / 2);
        w = Math.cos(a);
        h = Math.sin(a);
      } else if (kind === 'pointed') {
        h = 1 - k;
        w = 1 - Math.pow(h, 1.7);
      } else {
        // ogee: convex haunch, then a reversed curve up to a sharp point
        h = 1 - k;
        w = h < 0.55 ? Math.cos((h / 0.55) * 1.05) : Math.cos(1.05) * Math.pow((1 - h) / 0.45, 1.7);
      }
      pts.push([mid + (t < 0.5 ? -1 : 1) * hw * w, ys + rise * h]);
    }
  }
  pts.push([s1, y0]);
  return pts;
}

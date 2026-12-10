import * as THREE from 'three';

export type RGB = [number, number, number];

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
export const smooth = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};
function hash(i: number, j: number): number {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise in 0..1. */
export function noise(x: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const fx = smooth(x - i);
  const fz = smooth(z - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), fx), lerp(hash(i, j + 1), hash(i + 1, j + 1), fx), fz);
}
const tmp = new THREE.Color();
/** sRGB triple (0..1) to the linear triple vertex and instance colours need. */
export function C(r: number, g: number, b: number): RGB {
  tmp.setRGB(r, g, b, THREE.SRGBColorSpace);
  return [tmp.r, tmp.g, tmp.b];
}
export const mixC = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const mulC = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

type P3 = [number, number, number];

/** Accumulates quads, boxes and tubes into one indexed geometry. */
export class Mesher {
  pos: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  vert(p: P3, u: number, v: number, c: RGB): number {
    this.pos.push(p[0], p[1], p[2]);
    this.uv.push(u, v);
    this.col.push(c[0], c[1], c[2]);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }
  /** Counter-clockwise quad a b c d with its own vertices (flat shaded). */
  quad(a: P3, b: P3, c: P3, d: P3, c0: RGB, uvs: [number, number, number, number] = [0, 0, 1, 1], c1: RGB = c0): void {
    const [u0, v0, u1, v1] = uvs;
    const i = this.vert(a, u0, v0, c0);
    this.vert(b, u1, v0, c0);
    this.vert(c, u1, v1, c1);
    this.vert(d, u0, v1, c1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Quad with a uv pair per corner. */
  quad4(pts: [P3, P3, P3, P3], uvs: [number, number][], c: RGB): void {
    const i = this.pos.length / 3;
    for (let k = 0; k < 4; k += 1) this.vert(pts[k], uvs[k][0], uvs[k][1], c);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Box by centre and half sizes, turned by yaw about its centre. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number, c: RGB, yaw = 0, uvs: [number, number, number, number] = [0, 0, 1, 1], under: RGB = c): void {
    const co = Math.cos(yaw);
    const si = Math.sin(yaw);
    const p = (x: number, y: number, z: number): P3 => [cx + x * co + z * si, cy + y, cz - x * si + z * co];
    const a = p(-hx, -hy, hz), b = p(hx, -hy, hz), c2 = p(hx, hy, hz), d = p(-hx, hy, hz);
    const e = p(-hx, -hy, -hz), f = p(hx, -hy, -hz), g = p(hx, hy, -hz), h = p(-hx, hy, -hz);
    this.quad(a, b, c2, d, c, uvs);
    this.quad(f, e, h, g, c, uvs);
    this.quad(b, f, g, c2, c, uvs);
    this.quad(e, a, d, h, c, uvs);
    this.quad(d, c2, g, h, c, uvs);
    this.quad(e, f, b, a, under, uvs);
  }
  /** Smooth tube through points with a radius at each; colour by (along 0..1, around 0..1). */
  tube(pts: THREE.Vector3[], radii: number[], sides: number, colour: (s: number, a: number) => RGB, uScale = 1): void {
    const n = pts.length;
    const base = this.pos.length / 3;
    const up = new THREE.Vector3(0.13, 0.2, 0.97).normalize();
    for (let i = 0; i < n; i += 1) {
      const t = new THREE.Vector3().subVectors(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]).normalize();
      const u = new THREE.Vector3().crossVectors(t, up).normalize();
      const v = new THREE.Vector3().crossVectors(t, u);
      for (let k = 0; k <= sides; k += 1) {
        const a = (k / sides) * Math.PI * 2;
        const q = pts[i].clone().addScaledVector(u, Math.cos(a) * radii[i]).addScaledVector(v, Math.sin(a) * radii[i]);
        this.vert([q.x, q.y, q.z], (k / sides) * uScale, (i / (n - 1)) * uScale * 3, colour(i / (n - 1), k / sides));
      }
    }
    for (let i = 0; i < n - 1; i += 1) {
      for (let k = 0; k < sides; k += 1) {
        const a = base + i * (sides + 1) + k;
        const b = a + sides + 1;
        this.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

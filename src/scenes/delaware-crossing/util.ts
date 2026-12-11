import * as THREE from 'three';

/** Small geometry, noise and painting helpers for the Delaware crossing. */

export type P2 = [number, number];
export type V3 = [number, number, number];

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Seeded generator so every visit builds the same ice and the same crew. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash(i: number, j: number, k: number): number {
  let h = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Smooth value noise in [0, 1]. */
export function vnoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

/** Fractal noise, roughly in [-1, 1]. */
export function fbm(x: number, y: number, z: number, octaves = 4): number {
  let a = 0.5;
  let f = 1;
  let s = 0;
  let n = 0;
  for (let i = 0; i < octaves; i++) {
    s += a * (vnoise(x * f, y * f, z * f) * 2 - 1);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return s / n;
}

/* ------------------------------------------------------------------ plan polygons */

export function inPoly(x: number, z: number, poly: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance to the polygon's boundary, positive inside, negative outside. */
export function polyDist(x: number, z: number, poly: P2[]): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j];
    const [bx, bz] = poly[i];
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? clamp01(((x - ax) * ex + (z - az) * ez) / l2) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return inPoly(x, z, poly) ? best : -best;
}

export function polyCentre(poly: P2[]): P2 {
  let x = 0;
  let z = 0;
  for (const p of poly) {
    x += p[0];
    z += p[1];
  }
  return [x / poly.length, z / poly.length];
}

/** Resamples a closed polygon so no edge is longer than `step`. */
export function resampleRing(poly: P2[], step: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n)]);
  }
  return out;
}

/* ------------------------------------------------------------------ painting */

/**
 * Flags which vertices carry the projected canvas (aPaint = 1). By default every vertex turned
 * toward the painter's eye, with a margin round the silhouette (`margin`, as a cosine) so the
 * blend to the side paint always falls on the far side of the outline he saw; `only` narrows it
 * (for example, never the inside of the hull). Off his line of sight the relief shader hands
 * grazing and back faces to the side paint itself.
 */
export function paintToward(mesh: THREE.Mesh, eye: THREE.Vector3, only?: (p: THREE.Vector3, n: THREE.Vector3) => boolean, margin = 0.5): void {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  const nor = mesh.geometry.getAttribute('normal');
  if (!pos || !nor) return;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const flags = new Float32Array(pos.count);
  const toEye = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
    const facing = n.dot(toEye.subVectors(eye, p).normalize()) > -margin;
    flags[i] = facing && (!only || only(p, n)) ? 1 : 0;
  }
  mesh.geometry.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
}

/** Painted all round: thin parts (poles, oars, rails) whose every side the eye can graze. */
export function paintAll(mesh: THREE.Mesh): void {
  const n = mesh.geometry.getAttribute('position').count;
  mesh.geometry.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
}

/** Unpainted everywhere (own paint only): for parts the painter never saw. */
export function paintNone(mesh: THREE.Mesh): void {
  const n = mesh.geometry.getAttribute('position').count;
  mesh.geometry.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(n), 1));
}

export function paintedMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Tapered cylinder from a to b with its own geometry. */
export function limbGeometry(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, radial = 10): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const len = Math.max(1e-4, dir.length());
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, Math.max(1, Math.round(len / 0.25)), false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len)));
  g.translate(a.x, a.y, a.z);
  return g;
}

/** Box oriented along a to b (its length), `w` across in the horizontal, `h` thick. */
export function beamGeometry(a: THREE.Vector3, b: THREE.Vector3, w: number, h: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const len = Math.max(1e-4, dir.length());
  const g = new THREE.BoxGeometry(w, h, len, 1, 1, Math.max(1, Math.round(len / 0.4)));
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0));
  // lookAt points -Z at the target; our box runs along Z either way
  g.applyMatrix4(m);
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}

/** Writes one colour to every vertex (for vertex-coloured kit materials). */
export function paintVertices(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

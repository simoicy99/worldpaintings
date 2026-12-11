import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

export type V3 = [number, number, number];
export type UV = [number, number];

/* ------------------------------------------------------------------ camera (measured) */

/** Painter's eye above the meadow: the level horizon (v = 0.44) cuts the boys at 72 % of their height. */
export const EYE = 1.05;
export const FOV = 38;
/** Puts the level ray exactly on the image row v = 0.44. */
export const PITCH = -2.37;

/* ------------------------------------------------------------------ terrain */

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The playing field is level (as painted). Behind the painter the meadow
 * climbs to a low knoll under the oaks; far out there are gentle swells.
 */
export function terrain(x: number, z: number): number {
  const knoll = 0.9 * smooth(5, 14, z) * (0.82 + 0.18 * Math.cos(x * 0.09 + 0.4));
  const swell = 0.1 * Math.sin(0.21 * x + 1.3) * Math.sin(0.17 * z + 0.4) * smooth(10, 17, Math.hypot(x, z));
  return knoll + swell;
}

/* ------------------------------------------------------------------ navigation refinements */

interface Seg {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  hw: number;
}
interface OrientedRect {
  cx: number;
  cz: number;
  /** unit local x axis in world x/z */
  ax: number;
  az: number;
  /** unit local z axis in world x/z */
  bx: number;
  bz: number;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

const segs: Seg[] = [];
const rects: OrientedRect[] = [];

export function resetBlockers(): void {
  segs.length = 0;
  rects.length = 0;
}
export function blockSegment(x0: number, z0: number, x1: number, z1: number, hw: number): void {
  segs.push({ x0, z0, x1, z1, hw });
}
export function blockOriented(r: OrientedRect): void {
  rects.push(r);
}

/** AtelierSpec.bounded: false inside fences and rotated buildings. */
export function bounded(x: number, z: number): boolean {
  for (const s of segs) {
    const ex = s.x1 - s.x0;
    const ez = s.z1 - s.z0;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - s.x0) * ex + (z - s.z0) * ez) / l2)) : 0;
    if (Math.hypot(s.x0 + ex * t - x, s.z0 + ez * t - z) < s.hw) return false;
  }
  for (const r of rects) {
    const dx = x - r.cx;
    const dz = z - r.cz;
    const lx = dx * r.ax + dz * r.az;
    const lz = dx * r.bx + dz * r.bz;
    if (lx > r.x0 && lx < r.x1 && lz > r.z0 && lz < r.z1) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ small tools */

export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pick<T>(list: readonly T[], r: () => number): T {
  return list[Math.min(list.length - 1, Math.floor(r() * list.length))];
}

const AXES: V3[] = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];

/**
 * Many boxes merged into one vertex-coloured mesh: every clapboard, shingle,
 * brick and fence board keeps its own tone without costing a draw call.
 */
export class BoxBatch {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly p = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly c = new THREE.Color();

  /** `tone` multiplies the colour (paint variation); `m` places a box that is not axis aligned. */
  add(center: V3, size: V3, color: string, tone = 1, m?: THREE.Matrix4): void {
    const h = [size[0] / 2, size[1] / 2, size[2] / 2];
    this.c.set(color).multiplyScalar(tone);
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      for (const sign of [1, -1]) {
        const base = this.pos.length / 3;
        const corners: Array<[number, number]> = [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ];
        for (const [su, sv] of corners) {
          const q = [0, 0, 0];
          q[axis] = sign * h[axis];
          q[u] = su * h[u];
          q[v] = sv * h[v];
          this.p.set(q[0], q[1], q[2]);
          this.n.set(AXES[axis][0] * sign, AXES[axis][1] * sign, AXES[axis][2] * sign);
          if (m) {
            this.p.applyMatrix4(m);
            this.n.transformDirection(m);
          } else {
            this.p.x += center[0];
            this.p.y += center[1];
            this.p.z += center[2];
          }
          this.pos.push(this.p.x, this.p.y, this.p.z);
          this.nor.push(this.n.x, this.n.y, this.n.z);
          this.col.push(this.c.r, this.c.g, this.c.b);
        }
        if (sign > 0) this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        else this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
      }
    }
  }

  build(a: AtelierContext, name: string, parent: THREE.Object3D): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const mat = a.material('#ffffff');
    mat.vertexColors = true;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

/** Matrix for a box whose local axes are the given orthonormal basis, centred at `at`. */
export function basisMatrix(x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3, at: THREE.Vector3): THREE.Matrix4 {
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(at);
}

/** One instanced mesh of unit spheres (scaled per instance): flower heads, leaves, berries. */
export function instancedBlobs(
  a: AtelierContext,
  name: string,
  color: string,
  items: Array<{ at: THREE.Vector3; radii: V3; yaw?: number; tilt?: number }>,
  parent: THREE.Object3D,
  shadow = false,
  geometry?: THREE.BufferGeometry,
): void {
  if (!items.length) return;
  const geo = geometry ?? new THREE.SphereGeometry(1, 10, 7);
  const mat = a.material(color);
  if (geometry?.getAttribute('color')) mat.vertexColors = true;
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  items.forEach((it, i) => {
    e.set(it.tilt ?? 0, it.yaw ?? 0, 0, 'YXZ');
    q.setFromEuler(e);
    s.set(it.radii[0], it.radii[1], it.radii[2]);
    m.compose(it.at, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.name = name;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
}

/** One instanced mesh of thin tapered stems from `from` to `to`. */
export function instancedStems(
  a: AtelierContext,
  name: string,
  color: string,
  items: Array<{ from: THREE.Vector3; to: THREE.Vector3; r: number }>,
  parent: THREE.Object3D,
): void {
  if (!items.length) return;
  const geo = new THREE.CylinderGeometry(0.6, 1, 1, 5, 1);
  geo.translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(geo, a.material(color), items.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const d = new THREE.Vector3();
  const s = new THREE.Vector3();
  items.forEach((it, i) => {
    d.copy(it.to).sub(it.from);
    const len = Math.max(1e-4, d.length());
    q.setFromUnitVectors(up, d.divideScalar(len));
    s.set(it.r, len, it.r);
    m.compose(it.from, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.name = name;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
}

export function v3(p: THREE.Vector3): V3 {
  return [p.x, p.y, p.z];
}

/**
 * Unit lump: an icosphere pushed in and out by a few sine octaves, faceted,
 * with baked top light, dark underside and mottling in its vertex colours.
 * Used (instanced) for boulders, leaf masses and bushes.
 */
export function lumpGeometry(seed: number, detail = 2, rough = 0.2, mottle = 0.18): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const n =
      Math.sin(p.x * 2.1 + seed) * Math.sin(p.y * 2.7 + seed * 1.3) * Math.sin(p.z * 2.3 + seed * 2.1) +
      0.5 * Math.sin(p.x * 5.3 + p.y * 4.1 + seed) * Math.sin(p.z * 4.7 + seed * 1.7);
    const m = Math.sin(p.x * 9.1 + seed * 3) * Math.sin(p.y * 8.3 + p.z * 7.7 + seed);
    const light = 0.78 + 0.3 * Math.max(-0.6, p.y) + mottle * m;
    p.multiplyScalar(1 + rough * n);
    pos.setXYZ(i, p.x, p.y, p.z);
    col[i * 3] = light;
    col[i * 3 + 1] = light * (1 + 0.04 * m);
    col[i * 3 + 2] = light * (1 - 0.06 * m);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

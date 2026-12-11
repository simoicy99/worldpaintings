import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

export type V3 = [number, number, number];
export const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];
export const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
export const s01 = (t: number) => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise in 0..1. */
export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = s01(x - ix);
  const fy = s01(y - iy);
  const fz = s01(z - iz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(ix + dx, iy + dy, iz + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), fx), l(c(0, 1, 0), c(1, 1, 0), fx), fy),
    l(l(c(0, 0, 1), c(1, 0, 1), fx), l(c(0, 1, 1), c(1, 1, 1), fx), fy),
    fz,
  );
}

export interface Tools {
  a: AtelierContext;
  /** world point on the painter's ray through (u, v) at forward depth d */
  P(u: number, v: number, d: number): THREE.Vector3;
  /** chain of tapered round limbs through the points */
  limbs(name: string, pts: THREE.Vector3[], r0: number, r1: number, color: string, parent?: THREE.Object3D): void;
  /** lumpy, tone-varied foliage volume */
  leaves(name: string, c: THREE.Vector3, r: V3, tones: string[], parent?: THREE.Object3D, detail?: number): THREE.Mesh;
  /** closed solid from planar faces (3 or 4 corners each), flat shaded, own unfogged material per colour */
  solid(name: string, faces: THREE.Vector3[][], color: string, parent: THREE.Object3D, fog?: boolean): THREE.Mesh;
  /** shared vertex-coloured foliage material */
  leafMaterial: THREE.MeshStandardMaterial;
  /** timber bar between two points with a rectangular section */
  bar(name: string, p: THREE.Vector3, q: THREE.Vector3, w: number, h: number, color: string, parent?: THREE.Object3D): THREE.Mesh;
}

export function makeTools(a: AtelierContext): Tools {
  const leafMat = a.material('#ffffff');
  leafMat.vertexColors = true;
  leafMat.roughness = 1;
  const solidMats = new Map<string, THREE.MeshStandardMaterial>();
  let seed = 0;

  const tools: Tools = {
    a,
    leafMaterial: leafMat,
    P: (u, v, d) => a.pixel(u, v, d),
    limbs(name, pts, r0, r1, color, parent) {
      const n = pts.length - 1;
      for (let i = 0; i < n; i++) {
        const ra = r0 + ((r1 - r0) * i) / n;
        const rb = r0 + ((r1 - r0) * (i + 1)) / n;
        a.limb(`${name}:${i}`, arr(pts[i]), arr(pts[i + 1]), ra, rb, color, parent);
        if (i > 0) a.ellipsoid(`${name}:knot${i}`, arr(pts[i]), [ra, ra, ra], color, parent);
      }
    },
    leaves(name, c, r, tones, parent, detail = 3) {
      seed += 7.31;
      // faceted mass: every facet is one dab of a leaf tone, lit from above, so it reads as brushed foliage
      const g = new THREE.IcosahedronGeometry(1, detail);
      g.deleteAttribute('uv');
      g.deleteAttribute('normal');
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const col = new Float32Array(pos.count * 3);
      const cols = tones.map((t) => new THREE.Color(t));
      const tmp = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const big = noise3(x * 1.5 + seed, y * 1.5, z * 1.5 - seed);
        const mid = noise3(x * 3.4 - seed, y * 3.4 + seed, z * 3.4);
        const fine = noise3(x * 8.1 + seed, y * 8.1, z * 8.1 + seed);
        const k = 0.6 + 0.42 * big + 0.26 * mid + 0.14 * fine - (y < -0.2 ? 0.2 * (-y - 0.2) : 0);
        pos.setXYZ(i, x * k * r[0], y * k * r[1], z * k * r[2]);
      }
      for (let f = 0; f < pos.count; f += 3) {
        const cx = (pos.getX(f) + pos.getX(f + 1) + pos.getX(f + 2)) / (3 * r[0]);
        const cy = (pos.getY(f) + pos.getY(f + 1) + pos.getY(f + 2)) / (3 * r[1]);
        const cz = (pos.getZ(f) + pos.getZ(f + 1) + pos.getZ(f + 2)) / (3 * r[2]);
        const pick = clamp01(0.15 + 0.7 * noise3(cx * 5.3 + seed, cy * 5.3, cz * 5.3) + 0.3 * (hash3(f, seed, 1.7) - 0.5)) * (cols.length - 1);
        const i0 = Math.floor(pick);
        tmp.copy(cols[i0]).lerp(cols[Math.min(cols.length - 1, i0 + 1)], pick - i0);
        tmp.multiplyScalar(0.6 + 0.4 * clamp01(0.55 + 0.6 * cy) + 0.16 * (hash3(seed, f, 3.1) - 0.5));
        for (let j = 0; j < 3; j++) col.set([tmp.r, tmp.g, tmp.b], (f + j) * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, leafMat);
      m.name = name;
      m.position.copy(c);
      m.castShadow = true;
      m.receiveShadow = true;
      (parent ?? a.scene).add(m);
      return m;
    },
    solid(name, faces, color, parent, fog = false) {
      const centre = new THREE.Vector3();
      let count = 0;
      for (const f of faces) for (const p of f) {
        centre.add(p);
        count++;
      }
      centre.divideScalar(Math.max(1, count));
      const pos: number[] = [];
      const ab = new THREE.Vector3();
      const ac = new THREE.Vector3();
      const n = new THREE.Vector3();
      for (const f of faces) {
        for (let i = 1; i + 1 < f.length; i++) {
          const tri = [f[0], f[i], f[i + 1]];
          ab.subVectors(tri[1], tri[0]);
          ac.subVectors(tri[2], tri[0]);
          n.crossVectors(ab, ac);
          if (n.dot(ab.copy(tri[0]).sub(centre)) < 0) tri.reverse();
          for (const p of tri) pos.push(p.x, p.y, p.z);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      g.computeVertexNormals();
      g.computeBoundingSphere();
      const key = `${color}${fog ? 'f' : ''}`;
      let mat = solidMats.get(key);
      if (!mat) {
        mat = a.material(color);
        mat.fog = fog;
        solidMats.set(key, mat);
      }
      const m = new THREE.Mesh(g, mat);
      m.name = name;
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    },
    bar(name, p, q, w, h, color, parent) {
      const m = a.box(name, [0, 0, 0], [1, 1, 1], color, parent);
      const d = q.clone().sub(p);
      const len = Math.max(1e-4, d.length());
      m.position.copy(p).addScaledVector(d, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.divideScalar(len));
      m.scale.set(len, h, w);
      return m;
    },
  };
  return tools;
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { leafCrown } from '../../atelier/flora';

export type V3 = [number, number, number];

// six overlapping foliage masses in units of the supplied radii: [cx, cy, cz, rx, ry, rz];
// one generous central mass and five irregular satellites
const CROWN_MASSES: number[][] = [
  [0, 0.05, 0, 0.9, 0.85, 0.9],
  [0.45, -0.1, 0.2, 0.5, 0.45, 0.5],
  [-0.45, 0.0, -0.25, 0.5, 0.45, 0.5],
  [0.1, 0.42, -0.3, 0.45, 0.4, 0.45],
  [-0.25, 0.3, 0.42, 0.42, 0.38, 0.42],
  [-0.1, -0.4, 0.3, 0.42, 0.32, 0.42],
];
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
  const crownMat = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, side: THREE.DoubleSide });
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
    leaves(name, c, r, tones, parent, _detail = 3) {
      seed += 7.31;
      // physical broken leaf crown (shared flora kit), six overlapping masses around the origin
      // with a jittered centre for each call; the palette's lit tone is blended from its ends
      const masses = CROWN_MASSES.map((m, i) => {
        const j = (k: number) => (noise3(i * 2.3 + seed, k * 1.7, seed * 0.37) - 0.5) * 0.12;
        return {
          center: [(m[0] + j(0)) * r[0], (m[1] + j(1)) * r[1], (m[2] + j(2)) * r[2]] as [number, number, number],
          radius: [m[3] * r[0], m[4] * r[1], m[5] * r[2]] as [number, number, number],
        };
      });
      const lit = new THREE.Color(tones[0]).lerp(new THREE.Color(tones[tones.length - 1]), 0.5);
      const g = leafCrown(masses, `#${lit.getHexString()}`, `salisbury-${name}`);
      const m = new THREE.Mesh(g, crownMat);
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

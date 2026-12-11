import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ellipsoidGeo, mesh, paintOf, slab, smoothPath, tint, tube } from './geo';
import * as T from './traces';
import type { Ring } from './traces';

/**
 * Five sharks, each a lofted body along a spine traced in the painting (u, v) at depths found where
 * the painter's rays meet the swell, with their fins as thin slabs in the body's own vertical plane.
 * Submerged parts sit under the sea surface, which hides them as the painting does.
 */
type S = [number, number, number];

interface SharkDef {
  name: string;
  outline: Ring;
  depth: number;
  color: string;
  /** spine from snout to tail: u, v, depth */
  spine: S[];
  rx: number[];
  ry: number[];
  /** lowers the spine (submerged bodies) */
  sink?: number;
  fins: Array<{ poly: Array<[number, number]>; depth: number; color?: string }>;
  belly?: string;
}

const DEFS: SharkDef[] = [
  {
    name: 'shark A alongside',
    outline: T.SHARK_A,
    depth: 8.05,
    color: '#a5aea8',
    spine: [
      [0.481, 0.7, 7.95], [0.462, 0.7, 8.05], [0.43, 0.7, 8.3], [0.39, 0.7, 8.65], [0.35, 0.7, 9.0],
      [0.3, 0.7, 9.4], [0.255, 0.697, 9.8], [0.215, 0.686, 10.15], [0.195, 0.662, 10.35],
    ],
    rx: [0.05, 0.2, 0.26, 0.29, 0.28, 0.24, 0.18, 0.11, 0.06],
    ry: [0.04, 0.13, 0.155, 0.165, 0.16, 0.14, 0.11, 0.07, 0.05],
    fins: [
      { poly: [[0.344, 0.684], [0.349, 0.655], [0.353, 0.62], [0.363, 0.635], [0.377, 0.656], [0.393, 0.678]], depth: 9.0 },
      { poly: [[0.199, 0.655], [0.2, 0.635], [0.199, 0.61], [0.202, 0.585], [0.206, 0.558], [0.203, 0.54], [0.197, 0.555], [0.193, 0.575], [0.188, 0.6], [0.182, 0.622], [0.168, 0.614], [0.154, 0.611], [0.158, 0.627], [0.168, 0.652], [0.185, 0.67]], depth: 10.4 },
    ],
    belly: '#d8d8cc',
  },
  {
    name: 'shark B open jaws',
    outline: T.SHARK_B,
    depth: 5.6,
    color: '#5f6462',
    spine: [
      [0.398, 0.766, 5.5], [0.42, 0.785, 5.55], [0.45, 0.795, 5.6], [0.5, 0.8, 5.72], [0.55, 0.8, 5.9],
      [0.6, 0.797, 6.15], [0.645, 0.799, 6.3], [0.69, 0.803, 6.2], [0.725, 0.805, 6.05],
    ],
    rx: [0.06, 0.2, 0.27, 0.31, 0.3, 0.26, 0.2, 0.12, 0.06],
    ry: [0.06, 0.18, 0.22, 0.21, 0.17, 0.13, 0.1, 0.06, 0.035],
    fins: [{ poly: [[0.612, 0.788], [0.622, 0.758], [0.636, 0.728], [0.652, 0.698], [0.65, 0.73], [0.652, 0.76], [0.663, 0.788]], depth: 6.3 }],
    belly: '#c9c8bc',
  },
  {
    name: 'shark C fin',
    outline: T.SHARK_C,
    depth: 6.1,
    color: '#6a6660',
    spine: [[0.16, 0.81, 5.7], [0.2, 0.808, 5.85], [0.26, 0.803, 6.1], [0.32, 0.803, 6.35], [0.37, 0.806, 6.55]],
    rx: [0.08, 0.2, 0.24, 0.18, 0.07],
    ry: [0.06, 0.15, 0.17, 0.13, 0.05],
    sink: 0.2,
    fins: [{ poly: [[0.236, 0.801], [0.243, 0.776], [0.246, 0.752], [0.246, 0.728], [0.258, 0.745], [0.272, 0.77], [0.294, 0.797]], depth: 6.12 }],
  },
  {
    name: 'shark D rolling',
    outline: T.SHARK_D,
    depth: 4.9,
    color: '#56524d',
    spine: [
      [0.762, 0.892, 4.75], [0.8, 0.886, 4.85], [0.835, 0.874, 4.95], [0.865, 0.848, 5.05], [0.885, 0.8, 5.15],
      [0.903, 0.755, 5.22], [0.918, 0.715, 5.28], [0.929, 0.68, 5.32],
    ],
    rx: [0.07, 0.2, 0.25, 0.22, 0.14, 0.09, 0.07, 0.05],
    ry: [0.06, 0.15, 0.17, 0.15, 0.11, 0.08, 0.06, 0.04],
    fins: [
      { poly: [[0.926, 0.69], [0.932, 0.672], [0.937, 0.658], [0.937, 0.69], [0.933, 0.71]], depth: 5.33 },
      { poly: [[0.911, 0.83], [0.918, 0.86], [0.93, 0.885], [0.945, 0.905], [0.93, 0.912], [0.905, 0.902], [0.888, 0.892], [0.9, 0.86]], depth: 5.05, color: '#bdbcb0' },
    ],
    belly: '#cfcdc0',
  },
  {
    name: 'shark E fin',
    outline: T.SHARK_E,
    depth: 5.15,
    color: '#3a3936',
    spine: [[0.74, 0.852, 4.95], [0.78, 0.85, 5.05], [0.81, 0.849, 5.15], [0.85, 0.85, 5.3], [0.88, 0.852, 5.4]],
    rx: [0.07, 0.18, 0.22, 0.16, 0.06],
    ry: [0.05, 0.13, 0.15, 0.11, 0.04],
    sink: 0.22,
    fins: [{ poly: [[0.784, 0.847], [0.796, 0.833], [0.806, 0.821], [0.813, 0.83], [0.819, 0.84], [0.832, 0.847]], depth: 5.15 }],
  },
];

export interface Sharks {
  groups: Record<string, THREE.Group>;
  /** shark B's dorsal fin (the "fin" landmark) */
  finB: THREE.Mesh;
}

export function buildSharks(a: AtelierContext): Sharks {
  const groups: Record<string, THREE.Group> = {};
  let finB: THREE.Mesh | null = null;
  for (const d of DEFS) {
    const g = a.group(d.name);
    groups[d.name] = g;
    const mat = paintOf(a, d.name, d.outline, d.depth, d.color);
    mat.vertexColors = true;
    const sink = d.sink ?? 0;
    const spine = d.spine.map(([u, v, z]) => a.pixel(u, v, z).add(new THREE.Vector3(0, -sink, 0)));
    const pts = smoothPath(spine, 4);
    // radii resampled along the smoothed spine
    const res = (arr: number[]) => pts.map((_, i) => {
      const f = (i / (pts.length - 1)) * (arr.length - 1);
      const k = Math.min(arr.length - 2, Math.floor(f));
      return arr[k] + (arr[k + 1] - arr[k]) * (f - k);
    });
    const body = tube(pts, res(d.rx), 16, res(d.ry));
    const back = new THREE.Color(d.color);
    const belly = new THREE.Color(d.belly ?? d.color).lerp(back, d.belly ? 0 : 0.3);
    const centre = new THREE.Box3().setFromPoints(pts).getCenter(new THREE.Vector3());
    tint(body, (p) => (p.y < centre.y - 0.02 ? belly.clone() : back.clone().multiplyScalar(0.9 + 0.2 * Math.sin(p.x * 13 + p.z * 5) ** 2)));
    mesh(`${d.name}:body`, body, mat, g);
    // eye
    const eye = ellipsoidGeo(pts[Math.min(pts.length - 1, 3)].clone().add(new THREE.Vector3(0, 0.05, 0.12)), [0.025, 0.025, 0.02]);
    tint(eye, '#111');
    mesh(`${d.name}:eye`, eye, mat, g);
    // fins: in the vertical plane through the body's local direction
    d.fins.forEach((f, i) => {
      const poly = f.poly.map(([u, v]) => a.pixel(u, v, f.depth));
      const c = poly.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(poly.length);
      // nearest spine tangent gives the fin's plane: normal = horizontal perpendicular to the body
      let k = 0;
      let best = Infinity;
      pts.forEach((p, j) => {
        const dd = p.distanceToSquared(c);
        if (dd < best) {
          best = dd;
          k = j;
        }
      });
      const tan = pts[Math.min(pts.length - 1, k + 1)].clone().sub(pts[Math.max(0, k - 1)]);
      tan.y = 0;
      if (tan.lengthSq() < 1e-6) tan.set(1, 0, 0);
      const nrm = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      // keep the traced shape: points stay on their rays, the plane is only the thickness direction
      const fg = slab(poly, nrm, 0.05);
      tint(fg, f.color ?? new THREE.Color(d.color).multiplyScalar(0.85).getStyle());
      const m = mesh(`${d.name}:fin-${i}`, fg, mat, g);
      if (d.name.startsWith('shark B') && i === 0) finB = m;
    });
  }
  // the open jaws of B: dark mouth and two rows of teeth
  const gB = groups['shark B open jaws'];
  const matB = (gB.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh).material as THREE.Material;
  const mouth = ellipsoidGeo(a.pixel(0.438, 0.826, 5.47), [0.14, 0.06, 0.1], new THREE.Euler(0, 0, -0.12));
  tint(mouth, '#3b1f1a');
  mesh('shark B:mouth', mouth, matB, gB);
  const jaw = tube(smoothPath([a.pixel(0.416, 0.84, 5.5), a.pixel(0.45, 0.85, 5.56), a.pixel(0.5, 0.851, 5.66)], 4), [0.05, 0.08, 0.1, 0.1, 0.09, 0.09, 0.08, 0.07, 0.06], 12);
  tint(jaw, '#bdbbaf');
  mesh('shark B:lower-jaw', jaw, matB, gB);
  for (let k = 0; k < 9; k++) {
    for (const [v0, dv, z] of [[0.806, 0.012, 5.46], [0.842, -0.012, 5.48]] as Array<[number, number, number]>) {
      const u = 0.41 + k * 0.007;
      const base = a.pixel(u, v0 + (k % 2) * 0.002, z);
      const tip = a.pixel(u + 0.001, v0 + dv, z);
      const tg = tube([base, tip], [0.012, 0.002], 5);
      tint(tg, '#ece6d4');
      mesh('shark B:tooth', tg, matB, gB);
    }
  }
  return { groups, finB: finB ?? (gB.children[0] as THREE.Mesh) };
}

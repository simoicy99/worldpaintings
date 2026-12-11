import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import * as T from './traces';
import type { Ring } from './traces';

/**
 * The right-hand crowd cut into its people. Each traced group ring is split along hand-traced
 * lines that run through the gaps between figures (read off the folio on a 0.005 grid), so the
 * pieces together are exactly the old ring — the opening is unchanged — while each person
 * becomes a separate rounded relief at their own depth with their own silhouette.
 */

type P2 = [number, number];

function indexOf(ring: Ring, p: P2): number {
  const i = ring.findIndex(([u, v]) => Math.abs(u - p[0]) < 1e-9 && Math.abs(v - p[1]) < 1e-9);
  if (i < 0) throw new Error(`govardhan: cut point ${p} is not a ring vertex`);
  return i;
}

/**
 * Splits `ring` along a path from vertex `from` to vertex `to` through the interior points
 * `via`. Returns [the side running forward from `from` to `to`, the other side].
 */
export function cut(ring: Ring, from: P2, to: P2, via: P2[]): [Ring, Ring] {
  const i = indexOf(ring, from);
  const j = indexOf(ring, to);
  const n = ring.length;
  const fwd: Ring = [];
  for (let k = i; ; k = (k + 1) % n) {
    fwd.push(ring[k]);
    if (k === j) break;
  }
  const back: Ring = [];
  for (let k = j; ; k = (k + 1) % n) {
    back.push(ring[k]);
    if (k === i) break;
  }
  return [[...fwd, ...via.slice().reverse()], [...back, ...via]];
}

export interface Piece {
  name: string;
  ring: Ring;
  depth: number;
  color: string;
}

/* ----- right standing men (old ring at 8.6 m) ----- */
const [menR1, menPraying] = cut(T.RIGHT_MEN, [0.815, 0.645], [0.775, 0.8], [[0.808, 0.665], [0.79, 0.685], [0.797, 0.71], [0.8, 0.74], [0.795, 0.77], [0.785, 0.79]]);
const [menR2, menElder] = cut(menR1, [0.875, 0.7], [0.835, 0.87], [[0.86, 0.715], [0.852, 0.74], [0.849, 0.78], [0.85, 0.82], [0.845, 0.85]]);
const [menR3, menAscetic] = cut(menR2, [0.925, 0.69], [0.89, 0.882], [[0.917, 0.71], [0.912, 0.74], [0.914, 0.78], [0.91, 0.82], [0.903, 0.855]]);
const [menBlue, menPink] = cut(menR3, [0.96, 0.688], [0.945, 0.89], [[0.955, 0.715], [0.947, 0.74], [0.942, 0.78], [0.945, 0.82], [0.95, 0.86]]);

/* ----- right seated under the rim (old ring at 9.5 m) ----- */
const [seatR1, seatBasket] = cut(T.RIGHT_SEATED, [0.82, 0.533], [0.715, 0.625], [[0.812, 0.55], [0.79, 0.562], [0.776, 0.572], [0.772, 0.587], [0.758, 0.6], [0.735, 0.606], [0.722, 0.615]]);
const [seatBlue, seatGreen] = cut(seatR1, [0.885, 0.528], [0.91, 0.64], [[0.889, 0.545], [0.892, 0.565], [0.889, 0.585], [0.897, 0.607], [0.904, 0.625]]);

/* ----- near trio (old ring at 7.8 m) ----- */
const [trioR1, trioOrange] = cut(T.NEAR_TRIO, [0.728, 0.79], [0.685, 0.945], [[0.733, 0.805], [0.725, 0.825], [0.705, 0.835], [0.69, 0.855], [0.683, 0.89], [0.682, 0.92]]);
const [trioBrown, trioGreen] = cut(trioR1, [0.775, 0.808], [0.715, 0.972], [[0.772, 0.825], [0.755, 0.84], [0.74, 0.86], [0.73, 0.885], [0.722, 0.91], [0.72, 0.94]]);

export const RIGHT_MEN: Piece[] = [
  { name: 'right-men:praying', ring: menPraying, depth: 8.5, color: '#d9cbb4' },
  { name: 'right-men:elder', ring: menElder, depth: 8.68, color: '#c9783a' },
  { name: 'right-men:ascetic', ring: menAscetic, depth: 8.6, color: '#b48e70' },
  { name: 'right-men:pink', ring: menPink, depth: 8.82, color: '#c8a09a' },
  { name: 'right-men:blue', ring: menBlue, depth: 8.55, color: '#7d8aa0' },
];

export const RIGHT_SEATED: Piece[] = [
  { name: 'right-seated:basket', ring: seatBasket, depth: 9.45, color: '#a46a4e' },
  { name: 'right-seated:green', ring: seatGreen, depth: 9.56, color: '#7e9466' },
  { name: 'right-seated:blue', ring: seatBlue, depth: 9.5, color: '#8f98a2' },
];

export const NEAR_TRIO: Piece[] = [
  { name: 'near-trio:orange', ring: trioOrange, depth: 7.74, color: '#c8703a' },
  { name: 'near-trio:green', ring: trioGreen, depth: 7.86, color: '#d6b25c' },
  { name: 'near-trio:brown', ring: trioBrown, depth: 7.7, color: '#7a4a34' },
];

/**
 * A thin sheet just behind a relief's painted plane, grown a few source pixels past its
 * outline and textured with the original itself. Where two reliefs abut along a shared edge
 * the rasteriser can leave hairline cracks; through them the painter now sees the folio's
 * own line work there instead of the inpainted far wall (dark dashes).
 */
export function underlay(a: AtelierContext, name: string, ring: Ring, depth: number, growPx = 4, parent?: THREE.Object3D): THREE.Mesh | null {
  const W = a.size.width;
  const H = a.size.height;
  // grow in pixel space
  const pts = ring.map(([u, v]) => new THREE.Vector2(u * W, v * H));
  let area = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) area += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
  const sgn = area > 0 ? 1 : -1;
  const grown: THREE.Vector2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const e1 = p1.clone().sub(p0).normalize();
    const e2 = p2.clone().sub(p1).normalize();
    // outward normals (image y runs down)
    const n1 = new THREE.Vector2(e1.y, -e1.x).multiplyScalar(sgn);
    const n2 = new THREE.Vector2(e2.y, -e2.x).multiplyScalar(sgn);
    const bis = n1.clone().add(n2);
    if (bis.lengthSq() < 1e-8) bis.copy(n2);
    bis.normalize();
    const k = growPx / Math.max(0.45, bis.dot(n2));
    grown.push(p1.clone().addScaledVector(bis, k));
  }
  const tris = THREE.ShapeUtils.triangulateShape(grown, []);
  if (!tris.length) return null;
  const pos = new Float32Array(grown.length * 3);
  const uv = new Float32Array(grown.length * 2);
  grown.forEach((q, i) => {
    const u = q.x / W;
    const v = q.y / H;
    const w = a.pixel(u, v, depth);
    pos.set([w.x, w.y, w.z], i * 3);
    uv.set([u, 1 - v], i * 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(tris.flat());
  g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: a.original, toneMapped: false, fog: false, side: THREE.DoubleSide }));
  m.name = `${name}:underlay`;
  (parent ?? a.scene).add(m);
  return m;
}

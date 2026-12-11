import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { UV } from './traces';

export type V3 = [number, number, number];

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Deterministic PRNG. */
export function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Paint source for modelled parts of one painted object: a relief over the
 * object's traced outline that is kept hidden. Its outline is erased from the
 * background paint and its material (the canvas at the painter's eye, the
 * object's own mean paint on sides and back, depth-ranked against nearer
 * objects) is lent to the modelled meshes.
 */
export function paintSource(a: AtelierContext, name: string, outline: UV[], depth: number, color: string): THREE.MeshStandardMaterial {
  const g = a.relief({ name: `${name}:paint-source`, outline, depth, thickness: 0.01, color, shape: 'hard', base: false });
  let found: THREE.MeshStandardMaterial | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    m.castShadow = false;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat && !found) found = mat as THREE.MeshStandardMaterial;
  });
  const mat: THREE.MeshStandardMaterial = found ?? a.material(color);
  mat.color.set('#ffffff');
  mat.vertexColors = true;
  return mat;
}

/** Plain lit material with vertex colours for parts that are not in the painting. */
export function vcMaterial(a: AtelierContext, doubleSide = false): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  if (doubleSide) m.side = THREE.DoubleSide;
  return m;
}

const TMP = new THREE.Color();

/** Indexed mesh builder with vertex colours and per-triangle material slots. */
export class Sculpt {
  pos: number[] = [];
  col: number[] = [];
  private tris: number[][] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  vert(x: number, y: number, z: number, c: THREE.Color | string, jitter = 0, rnd?: () => number): number {
    const k = typeof c === 'string' ? TMP.set(c) : c;
    const j = jitter && rnd ? 1 + (rnd() - 0.5) * 2 * jitter : 1;
    this.pos.push(x, y, z);
    this.col.push(k.r * j, k.g * j, k.b * j);
    return this.pos.length / 3 - 1;
  }

  tri(a: number, b: number, c: number, slot = 0): void {
    (this.tris[slot] ??= []).push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number, slot = 0): void {
    this.tri(a, b, c, slot);
    this.tri(a, c, d, slot);
  }

  centroid(a: number, b: number, c: number): THREE.Vector3 {
    const p = this.pos;
    return new THREE.Vector3((p[a * 3] + p[b * 3] + p[c * 3]) / 3, (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3, (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3);
  }

  normalOf(a: number, b: number, c: number): THREE.Vector3 {
    const p = this.pos;
    const A = new THREE.Vector3(p[a * 3], p[a * 3 + 1], p[a * 3 + 2]);
    const B = new THREE.Vector3(p[b * 3], p[b * 3 + 1], p[b * 3 + 2]);
    const C = new THREE.Vector3(p[c * 3], p[c * 3 + 1], p[c * 3 + 2]);
    return B.sub(A).cross(C.sub(A)).normalize();
  }

  /**
   * Bakes into one mesh. Materials are given per slot. `painted` adds the aPaint
   * attribute the relief material reads (1: may carry the canvas; the shader keeps
   * it to surfaces facing the painter and to object pixels once off his line).
   */
  mesh(name: string, materials: THREE.Material | THREE.Material[], parent: THREE.Object3D, painted = true, shadows = true): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (painted) g.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Float32Array(this.count).fill(1), 1));
    const idx: number[] = [];
    const mats = Array.isArray(materials) ? materials : [materials];
    this.tris.forEach((list, slot) => {
      if (!list || !list.length) return;
      g.addGroup(idx.length, list.length, Math.min(slot, mats.length - 1));
      for (const i of list) idx.push(i);
    });
    g.setIndex(idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, Array.isArray(materials) ? materials : materials);
    m.name = name;
    m.castShadow = shadows;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
}

/** Point on segment-polygon slice: min / max x where the horizontal line y crosses the polygon. */
export function sliceX(poly: Array<[number, number]>, y: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x0, y0] = poly[j];
    const [x1, y1] = poly[i];
    if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
      const x = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
  }
  return lo < hi ? [lo, hi] : null;
}

export function insideUV(poly: UV[], u: number, v: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j];
    const [bx, by] = poly[i];
    if (ay > v !== by > v && u < ((bx - ax) * (v - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

export interface LoftOptions {
  /** reference forward depth at which the outline is laid out */
  ref: number;
  /** forward depth of the ring centre at reference height y (metres above eye-plane mapping) */
  depth: (y: number) => number;
  /** half depth / half width of the ring (front and back) */
  front: (y: number) => number;
  back: (y: number) => number;
  /** limits in v of the slicing, top and bottom (optional, defaults to the outline's extent) */
  vTop?: number;
  vBottom?: number;
  rings?: number;
  segments?: number;
  /** radial multiplier >= 1 (folds); theta 0 = right, pi/2 = toward the painter */
  fold?: (y: number, th: number) => number;
  /** sideways shift of the ring centre (metres), e.g. a head turned */
  shift?: (y: number) => number;
  color: (y: number, th: number, p: THREE.Vector3) => THREE.Color;
  /** material slot of a triangle from its centroid and outward normal */
  slot?: (c: THREE.Vector3, n: THREE.Vector3) => number;
  capTop?: boolean;
  capBottom?: boolean;
}

/**
 * Round body lofted from a traced silhouette: the outline is laid on the plane at
 * `ref`, sliced into horizontal rows, and each row's outer extent becomes a ring
 * whose left and right extremes stay on the painter's rays through the traced
 * edge (so from his eye the silhouette is the painted one) while the ring has its
 * own front and back depth. Returns the ring heights for later use.
 */
export function sliceLoft(a: AtelierContext, s: Sculpt, outline: UV[], o: LoftOptions): void {
  const eye = a.eye;
  const plane = outline.map(([u, v]) => {
    const p = a.pixel(u, v, o.ref);
    return [p.x, p.y] as [number, number];
  });
  let vTop = Infinity;
  let vBot = -Infinity;
  for (const [, v] of outline) {
    vTop = Math.min(vTop, v);
    vBot = Math.max(vBot, v);
  }
  vTop = o.vTop ?? vTop;
  vBot = o.vBottom ?? vBot;
  const yTop = a.pixel(0.5, vTop, o.ref).y;
  const yBot = a.pixel(0.5, vBot, o.ref).y;
  const K = o.rings ?? 40;
  const S = o.segments ?? 32;
  const rows: number[][] = [];
  const ys: number[] = [];
  for (let k = 0; k <= K; k++) {
    // a little denser toward both ends, so crowns and hems keep their shape
    const t = k / K;
    const tt = t - (Math.sin(t * Math.PI * 2) / (Math.PI * 2)) * 0.35;
    const yRef = lerp(yTop - 1e-4, yBot + 1e-4, tt);
    const span = sliceX(plane, yRef);
    if (!span) continue;
    const d = o.depth(yRef);
    const f = d / o.ref;
    const xl = span[0] * f;
    const xr = span[1] * f;
    const y = eye.y + (yRef - eye.y) * f;
    const xc = (xl + xr) / 2 + (o.shift ? o.shift(yRef) : 0);
    const half = (xr - xl) / 2;
    const bf = half * o.front(yRef);
    const bb = half * o.back(yRef);
    const row: number[] = [];
    for (let j = 0; j < S; j++) {
      const th = (j / S) * Math.PI * 2;
      const c = Math.cos(th);
      const sn = Math.sin(th);
      const fold = o.fold ? Math.max(1, o.fold(yRef, th)) : 1;
      const p = new THREE.Vector3(xc + c * half * fold, y, -d + sn * (sn > 0 ? bf : bb) * fold);
      row.push(s.vert(p.x, p.y, p.z, o.color(yRef, th, p)));
    }
    rows.push(row);
    ys.push(y);
  }
  const slotOf = (i0: number, i1: number, i2: number): number => (o.slot ? o.slot(s.centroid(i0, i1, i2), s.normalOf(i0, i1, i2)) : 0);
  for (let k = 0; k + 1 < rows.length; k++) {
    const A = rows[k];
    const B = rows[k + 1];
    for (let j = 0; j < S; j++) {
      const j1 = (j + 1) % S;
      // rows run top to bottom, theta counter-clockwise seen from above: outward winding
      s.tri(A[j], A[j1], B[j], slotOf(A[j], A[j1], B[j]));
      s.tri(A[j1], B[j1], B[j], slotOf(A[j1], B[j1], B[j]));
    }
  }
  const cap = (row: number[], up: boolean): void => {
    let x = 0;
    let y = 0;
    let z = 0;
    for (const i of row) {
      x += s.pos[i * 3];
      y += s.pos[i * 3 + 1];
      z += s.pos[i * 3 + 2];
    }
    const n = row.length;
    const ci = s.vert(x / n, y / n + (up ? 0.004 : -0.002), z / n, new THREE.Color(s.col[row[0] * 3], s.col[row[0] * 3 + 1], s.col[row[0] * 3 + 2]));
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      if (up) s.tri(ci, row[j1], row[j], slotOf(ci, row[j1], row[j]));
      else s.tri(ci, row[j], row[j1], slotOf(ci, row[j], row[j1]));
    }
  };
  if (rows.length && o.capTop !== false) cap(rows[0], true);
  if (rows.length && o.capBottom) cap(rows[rows.length - 1], false);
}

/** Tapered tube through world points with per-point radii (elliptical: rx sideways, ry across), capped. */
export function tube(
  s: Sculpt,
  pts: THREE.Vector3[],
  radii: number[],
  color: (i: number, th: number) => THREE.Color | string,
  segments = 10,
  slot = 0,
  flat = 1,
  caps = true,
): void {
  const n = pts.length;
  if (n < 2) return;
  const rows: number[][] = [];
  let prevN: THREE.Vector3 | null = null;
  for (let i = 0; i < n; i++) {
    const t = (i === 0 ? pts[1].clone().sub(pts[0]) : i === n - 1 ? pts[n - 1].clone().sub(pts[n - 2]) : pts[i + 1].clone().sub(pts[i - 1])).normalize();
    let nx: THREE.Vector3;
    if (!prevN) {
      const ref = Math.abs(t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      nx = new THREE.Vector3().crossVectors(t, ref).normalize();
    } else {
      nx = prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t))).normalize();
    }
    prevN = nx;
    const ny = new THREE.Vector3().crossVectors(t, nx).normalize();
    const row: number[] = [];
    for (let j = 0; j < segments; j++) {
      const th = (j / segments) * Math.PI * 2;
      const r = radii[i];
      const p = pts[i].clone().addScaledVector(nx, Math.cos(th) * r).addScaledVector(ny, Math.sin(th) * r * flat);
      row.push(s.vert(p.x, p.y, p.z, color(i, th)));
    }
    rows.push(row);
  }
  for (let i = 0; i + 1 < n; i++) {
    for (let j = 0; j < segments; j++) {
      const j1 = (j + 1) % segments;
      s.tri(rows[i][j], rows[i][j1], rows[i + 1][j], slot);
      s.tri(rows[i][j1], rows[i + 1][j1], rows[i + 1][j], slot);
    }
  }
  if (!caps) return;
  const capAt = (i: number, dir: number): void => {
    const t = (i === 0 ? pts[0].clone().sub(pts[1]) : pts[n - 1].clone().sub(pts[n - 2])).normalize();
    const c = pts[i].clone().addScaledVector(t, radii[i] * 0.6);
    const ci = s.vert(c.x, c.y, c.z, color(i, 0));
    for (let j = 0; j < segments; j++) {
      const j1 = (j + 1) % segments;
      if (dir < 0) s.tri(ci, rows[i][j1], rows[i][j], slot);
      else s.tri(ci, rows[i][j], rows[i][j1], slot);
    }
  };
  capAt(0, -1);
  capAt(n - 1, 1);
}

/** Lumpy closed blob (displaced sphere) centred at c with radii r. */
export function blob(
  s: Sculpt,
  c: V3,
  r: V3,
  rnd: () => number,
  color: (n: THREE.Vector3) => THREE.Color | string,
  lump = 0.18,
  detail = 2,
  slot = 0,
  flatBottom = false,
): void {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  // merge duplicate vertices so the lumps stay closed
  const key = (x: number, y: number, z: number) => `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
  const map = new Map<string, number>();
  const ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3];
  const local: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const k = key(x, y, z);
    let id = map.get(k);
    if (id === undefined) {
      const n = new THREE.Vector3(x, y, z).normalize();
      const w = 1 + lump * (Math.sin(n.x * 3.1 + ph[0]) * Math.sin(n.y * 2.7 + ph[1]) * Math.sin(n.z * 3.3 + ph[2]) + (rnd() - 0.5) * 0.6);
      let yy = n.y * r[1] * w;
      if (flatBottom && yy < -r[1] * 0.35) yy = -r[1] * 0.35 + (yy + r[1] * 0.35) * 0.15;
      id = s.vert(c[0] + n.x * r[0] * w, c[1] + yy, c[2] + n.z * r[2] * w, color(n));
      map.set(k, id);
    }
    local.push(id);
  }
  for (let i = 0; i < local.length; i += 3) s.tri(local[i], local[i + 1], local[i + 2], slot);
  g.dispose();
}

/** Surface of revolution about a vertical axis at (cx, cz) through profile points [radius, y]. */
export function lathe(
  s: Sculpt,
  cx: number,
  cz: number,
  profile: Array<[number, number]>,
  segments: number,
  color: (i: number, th: number, y: number) => THREE.Color | string,
  slot = 0,
  radial?: (i: number, th: number) => number,
): void {
  const rows: number[][] = [];
  profile.forEach(([r, y], i) => {
    const row: number[] = [];
    for (let j = 0; j < segments; j++) {
      const th = (j / segments) * Math.PI * 2;
      const rr = r * (radial ? radial(i, th) : 1);
      row.push(s.vert(cx + Math.cos(th) * rr, y, cz + Math.sin(th) * rr, color(i, th, y)));
    }
    rows.push(row);
  });
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j < segments; j++) {
      const j1 = (j + 1) % segments;
      // profile runs bottom to top
      s.tri(rows[i][j], rows[i + 1][j], rows[i][j1], slot);
      s.tri(rows[i][j1], rows[i + 1][j], rows[i + 1][j1], slot);
    }
  }
}

/** Painter's-ray hit on meshes: the visible surface point of (u, v), or the fallback depth. */
export function visiblePoint(a: AtelierContext, targets: THREE.Object3D[], u: number, v: number, fallback: number): THREE.Vector3 {
  a.scene.updateMatrixWorld(true);
  const far = a.pixel(u, v, fallback * 4 + 10);
  const dir = far.clone().sub(a.eye).normalize();
  const rc = new THREE.Raycaster(a.eye.clone(), dir, 0.05, 5000);
  const hits = rc.intersectObjects(targets, true).filter((h) => (h.object as THREE.Mesh).isMesh && h.object.visible);
  return hits.length ? hits[0].point.clone() : a.pixel(u, v, fallback);
}

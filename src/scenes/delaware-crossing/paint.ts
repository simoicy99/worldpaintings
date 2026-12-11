import * as THREE from 'three';
import type { AtelierContext, ReliefShape } from '../../atelier';
import type { Ring } from './traces';

/** First material found below a relief group (the volume's own painted material). */
export function materialOf(g: THREE.Object3D): THREE.Material | null {
  let found: THREE.Material | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!found && m.isMesh) found = Array.isArray(m.material) ? m.material[0] : m.material;
  });
  return found;
}

/**
 * Registers a traced patch of the canvas (erased from the far paint, ranked by depth) without a
 * visible relief and returns its painted material, for modelled parts that wear that patch.
 */
export function paintOf(a: AtelierContext, name: string, outline: Ring, depth: number, color: string): THREE.Material {
  const g = a.relief({ name: `${name}:paint`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  registry(a).push({ outline, depth, group: null, mat: null, name, near: depth - 0.01 });
  let mat: THREE.Material | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    mat = Array.isArray(m.material) ? m.material[0] : m.material;
  });
  return mat ?? a.material(color);
}

interface Registered {
  outline: Ring;
  depth: number;
  group: THREE.Group | null;
  mat: THREE.Material | null;
  name: string;
  /** forward depth of the relief's nearest surface */
  near: number;
}
const registries = new WeakMap<AtelierContext, Registered[]>();
function registry(a: AtelierContext): Registered[] {
  let r = registries.get(a);
  if (!r) registries.set(a, (r = []));
  return r;
}

/** A visible relief (no automatic walk block: the plan owns collisions); its skirt comes with finishSkirts. */
export function relief(a: AtelierContext, name: string, outline: Ring, depth: number, thickness: number, color: string, shape: ReliefShape, front?: number): THREE.Group {
  const g = a.relief({ name, outline, depth, thickness, color, shape, relief: front, base: false });
  const f = front ?? { rounded: 0.4, hard: 0.08, cloth: 0.35, foliage: 0.45 }[shape];
  registry(a).push({ outline, depth, group: g, mat: materialOf(g), name, near: depth - thickness * f });
  return g;
}

/**
 * True when the canvas point (u, v) and its neighbours `pad` pixels around lie inside traced
 * patches nearer than `depth`: ground there is hidden from the painter's eye and its plate paint
 * is only the atelier's fill.
 */
export function coveredAt(a: AtelierContext, u: number, v: number, depth: number, pad = 6): boolean {
  const du = pad / a.size.width;
  const dv = pad / a.size.height;
  const all = registry(a);
  const hit = (pu: number, pv: number): boolean => all.some((r) => r.near < depth && insideRing(r.outline, pu, pv));
  return hit(u, v) && hit(u - du, v) && hit(u + du, v) && hit(u, v - dv) && hit(u, v + dv);
}

function insideRing(r: Ring, u: number, v: number): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ui, vi] = r[i];
    const [uj, vj] = r[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c;
  }
  return c;
}

/**
 * Skirts, once every relief is registered. The occlusion map that ranks reliefs is coarse (about
 * 3 source pixels a texel); where a stepped texel of a nearer relief lands on a farther one, that
 * one shows its side paint in dashes along the boundary. A skirt is a ribbon a few pixels wide
 * along the nearer outline, at its painted plane and wearing its paint, laid only where a farther
 * relief lies just outside (never against the open sky or water, where it is not needed); off the
 * painter's line it is a centimetre-wide fringe.
 */
export function finishSkirts(a: AtelierContext): void {
  const all = registry(a);
  const W = a.size.width;
  const H = a.size.height;
  const fringe = fringeMaterial(a);
  for (const r of all) {
    if (!r.group || !r.mat) continue;
    const farther = all.filter((o) => o !== r && o.depth > r.depth);
    const n = r.outline.length;
    const normals = outwardNormals(r.outline, W, H);
    const need = r.outline.map(([u, v], i) => {
      const [nx, ny] = normals[i];
      const pu = u + (nx * 4) / W;
      const pv = v + (ny * 4) / H;
      return farther.some((o) => insideRing(o.outline, pu, pv));
    });
    // against the open plate, the eye-only fringe of original paint over the erased margin
    if (!need.every(Boolean)) {
      // laid just before the relief's own front, so it also covers the grazing rim of the volume
      const m = skirt(a, `${r.name}: fringe`, r.outline, normals, true, r.near - 0.02, fringe, 12, 12);
      const uv = new Float32Array((m.geometry.getAttribute('position').count) * 2);
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      const p = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        const q = a.project(p.fromBufferAttribute(pos, i));
        uv[i * 2] = q ? q.u : 0;
        uv[i * 2 + 1] = q ? 1 - q.v : 0;
      }
      m.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      m.renderOrder = 2;
      m.onBeforeRender = (_r, _s, camera) => {
        // full at the painter's eye, gone a few centimetres off it
        const d = camera.position.distanceTo(a.eye);
        fringe.opacity = Math.max(0, Math.min(1, 1 - (d - 0.02) / 0.1));
      };
      r.group.add(m);
    }
    if (!farther.length) continue;
    // runs of consecutive vertices that need it (the whole ring when every vertex does)
    if (need.every(Boolean)) {
      r.group.add(skirt(a, `${r.name}: skirt`, r.outline, normals, true, r.depth, r.mat));
      continue;
    }
    const start = need.findIndex((x) => !x);
    let run: number[] = [];
    const runs: number[][] = [];
    for (let k = 1; k <= n; k++) {
      const i = (start + k) % n;
      if (need[i]) run.push(i);
      else if (run.length) {
        // carry each run one vertex past its ends, so the ribbon reaches the boundary it covers
        runs.push([(run[0] - 1 + n) % n, ...run, i]);
        run = [];
      }
    }
    for (const [k, ids] of runs.entries()) {
      r.group.add(skirt(a, `${r.name}: skirt ${k}`, ids.map((i) => r.outline[i]), ids.map((i) => normals[i]), false, r.depth, r.mat));
    }
  }
}

const fringes = new WeakMap<AtelierContext, THREE.MeshBasicMaterial>();
/**
 * The atelier erases each relief's outline from the background with a margin and fills it; on
 * open sky the fill reads as a paler halo at the painter's eye. The fringe lays the original back
 * over that margin, unlit and exact, and only at the eye: it fades out within ten centimetres of
 * it, where the walk begins and the margin is the background it should be.
 */
function fringeMaterial(a: AtelierContext): THREE.MeshBasicMaterial {
  let m = fringes.get(a);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: a.original, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    fringes.set(a, m);
  }
  return m;
}

function outwardNormals(ring: Ring, W: number, H: number): Array<[number, number]> {
  const n = ring.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [u0, v0] = ring[i];
    const [u1, v1] = ring[(i + 1) % n];
    area += u0 * W * (v1 * H) - u1 * W * (v0 * H);
  }
  const sgn = area > 0 ? 1 : -1;
  return ring.map((_, i) => {
    const p0 = ring[(i - 1 + n) % n];
    const p1 = ring[(i + 1) % n];
    const dx = (p1[0] - p0[0]) * W;
    const dy = (p1[1] - p0[1]) * H;
    const l = Math.hypot(dx, dy) || 1;
    return [(dy / l) * sgn, (-dx / l) * sgn];
  });
}

/** Ribbon along points of an outline (with their outward pixel normals), `inner` pixels inside to `outer` outside, at forward depth `depth`. */
export function skirt(a: AtelierContext, name: string, run: Ring, normals: Array<[number, number]>, closed: boolean, depth: number, mat: THREE.Material, inner = 1, outer = 3): THREE.Mesh {
  const W = a.size.width;
  const H = a.size.height;
  const n = run.length;
  const pos: number[] = [];
  for (let i = 0; i < n; i++) {
    const [nx, ny] = normals[i];
    const [u, v] = run[i];
    const pi = a.pixel(u - (nx * inner) / W, v - (ny * inner) / H, depth);
    const po = a.pixel(u + (nx * outer) / W, v + (ny * outer) / H, depth);
    pos.push(pi.x, pi.y, pi.z, po.x, po.y, po.z);
  }
  const idx: number[] = [];
  const eye = a.eye;
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const tri = (i0: number, i1: number, i2: number) => {
    A.fromArray(pos, i0 * 3);
    B.fromArray(pos, i1 * 3);
    C.fromArray(pos, i2 * 3);
    const nrm = B.clone().sub(A).cross(C.clone().sub(A));
    if (nrm.dot(eye.clone().sub(A)) >= 0) idx.push(i0, i1, i2);
    else idx.push(i0, i2, i1);
  };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    tri(i * 2, i * 2 + 1, j * 2);
    tri(j * 2, i * 2 + 1, j * 2 + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  return m;
}

/**
 * Pulls every vertex of a modelled part that the painter would see outside `outline` back onto
 * it (a pixel inside), keeping its depth: heads, hats and limbs never spill past the traced
 * figure into the sky or a neighbour, so the opening stays the canvas.
 */
export function clampToOutline(a: AtelierContext, geo: THREE.BufferGeometry, outline: Ring): void {
  const W = a.size.width;
  const H = a.size.height;
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  const inside = (u: number, v: number): boolean => {
    let c = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [ui, vi] = outline[i];
      const [uj, vj] = outline[j];
      if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c;
    }
    return c;
  };
  for (let k = 0; k < pos.count; k++) {
    p.fromBufferAttribute(pos, k);
    const q = a.project(p);
    if (!q || inside(q.u, q.v)) continue;
    // nearest point on the outline, in pixels
    let best = Infinity;
    let bu = q.u;
    let bv = q.v;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const ax = outline[j][0] * W;
      const ay = outline[j][1] * H;
      const ex = outline[i][0] * W - ax;
      const ey = outline[i][1] * H - ay;
      const l2 = ex * ex + ey * ey || 1;
      const t = Math.min(1, Math.max(0, ((q.u * W - ax) * ex + (q.v * H - ay) * ey) / l2));
      const x = ax + ex * t;
      const y = ay + ey * t;
      const d = Math.hypot(x - q.u * W, y - q.v * H);
      if (d < best) {
        best = d;
        bu = x;
        bv = y;
      }
    }
    // a pixel further, inside
    const dx = bu - q.u * W;
    const dy = bv - q.v * H;
    const l = Math.hypot(dx, dy) || 1;
    const np = a.pixel((bu + (dx / l) * 1.5) / W, (bv + (dy / l) * 1.5) / H, -p.z);
    pos.setXYZ(k, np.x, np.y, np.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

/** Image bounds of a ring. */
export function ringBounds(r: Ring): { u0: number; u1: number; v0: number; v1: number } {
  let u0 = 1;
  let u1 = 0;
  let v0 = 1;
  let v1 = 0;
  for (const [u, v] of r) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  return { u0, u1, v0, v1 };
}

/** Linear interpolation along a polyline given as (u, v) pairs sorted by u. */
export function vAtU(line: Ring, u: number): number {
  if (u <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    if (u <= line[i][0]) {
      const [u0, v0] = line[i - 1];
      const [u1, v1] = line[i];
      return v0 + ((v1 - v0) * (u - u0)) / Math.max(1e-6, u1 - u0);
    }
  }
  return line[line.length - 1][1];
}

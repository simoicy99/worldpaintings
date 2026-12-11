import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

export type UV = [number, number];
export type V3 = [number, number, number];

const unlit = new WeakMap<THREE.Texture, THREE.MeshBasicMaterial>();

/** One unlit material per world: Lautrec's paint exactly as painted. */
export function paintMaterial(a: AtelierContext): THREE.MeshBasicMaterial {
  let m = unlit.get(a.original);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: a.original, toneMapped: false });
    m.name = 'moulin-rouge:paint';
    unlit.set(a.original, m);
  }
  return m;
}

export interface SolidOptions {
  /** lit colour of every face the painter did not see */
  color: string;
  /** true where the painter's line to p is blocked by something nearer */
  occluded?: (p: THREE.Vector3) => boolean;
  /** frame margin (normalised) a painted triangle must keep inside */
  inset?: number;
  /** optional lit material for the unseen faces (overrides colour) */
  material?: THREE.Material;
  castShadow?: boolean;
  /** an interior point near a surface point: triangles are wound outward from it */
  inside?: (m: THREE.Vector3) => THREE.Vector3;
}

/**
 * A modelled solid whose faces turned toward the painter, inside his frame and
 * not hidden behind something nearer, carry his paint (projected per vertex, so
 * the opening is the painting); every other face is lit in its own colour.
 * `geo` is in world coordinates. Triangles are kept small by the caller so the
 * per-vertex projection stays true across them.
 */
export function paintedSolid(a: AtelierContext, name: string, geo: THREE.BufferGeometry, opts: SolidOptions, parent?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  (parent ?? a.scene).add(g);
  const src = geo.index ? geo.toNonIndexed() : geo;
  const pos = src.getAttribute('position') as THREE.BufferAttribute;
  const eye = a.eye;
  const inset = opts.inset ?? 0.002;
  const painted: number[] = [];
  const paintedUV: number[] = [];
  const plain: number[] = [];
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const C = new THREE.Vector3();
  const N = new THREE.Vector3();
  const M = new THREE.Vector3();
  const T = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    A.fromBufferAttribute(pos, i);
    B.fromBufferAttribute(pos, i + 1);
    C.fromBufferAttribute(pos, i + 2);
    N.subVectors(B, A).cross(T.subVectors(C, A));
    if (N.lengthSq() < 1e-14) continue;
    N.normalize();
    M.copy(A).add(B).add(C).multiplyScalar(1 / 3);
    if (opts.inside && N.dot(T.subVectors(M, opts.inside(M))) < 0) {
      T.copy(B);
      B.copy(C);
      C.copy(T);
      N.negate();
    }
    const toEye = T.subVectors(eye, M).normalize();
    let paint = N.dot(toEye) > 0.04;
    const q = paint ? [a.project(A), a.project(B), a.project(C)] : [];
    if (paint) {
      // a triangle straddling the frame edge keeps the paint (clamped outside, never seen from the eye)
      // UVs stay unclamped (the original clamps to its edge), so the visible part of the triangle is exact
      const inF = (p: { u: number; v: number } | null) => !!p && p.u > -inset && p.u < 1 + inset && p.v > -inset && p.v < 1 + inset;
      if (q.some((p) => !p)) paint = false;
      else if (!inF(a.project(M)) && !q.some(inF)) paint = false;
    }
    // hidden behind something nearer only when wholly hidden: the visible part of a straddling triangle needs the paint
    if (paint && opts.occluded && opts.occluded(M) && opts.occluded(A) && opts.occluded(B) && opts.occluded(C)) paint = false;
    const out = paint ? painted : plain;
    out.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
    if (paint) for (const p of q) paintedUV.push(p!.u, 1 - p!.v);
  }
  if (painted.length) {
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(painted, 3));
    pg.setAttribute('uv', new THREE.Float32BufferAttribute(paintedUV, 2));
    pg.computeVertexNormals();
    const m = new THREE.Mesh(pg, paintMaterial(a));
    m.name = `${name}:painted`;
    m.castShadow = opts.castShadow ?? true;
    g.add(m);
  }
  if (plain.length) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(plain, 3));
    lg.computeVertexNormals();
    // world-space box UVs per triangle, so a textured plain material has something to read
    const puv: number[] = [];
    for (let i = 0; i < plain.length; i += 9) {
      const e1 = new THREE.Vector3(plain[i + 3] - plain[i], plain[i + 4] - plain[i + 1], plain[i + 5] - plain[i + 2]);
      const e2 = new THREE.Vector3(plain[i + 6] - plain[i], plain[i + 7] - plain[i + 1], plain[i + 8] - plain[i + 2]);
      const n = e1.cross(e2);
      const ax = Math.abs(n.x);
      const ay = Math.abs(n.y);
      const az = Math.abs(n.z);
      for (let k = 0; k < 9; k += 3) {
        const [x, y, z] = [plain[i + k], plain[i + k + 1], plain[i + k + 2]];
        if (ay >= ax && ay >= az) puv.push(x + z * 0.3, z - x * 0.3);
        else if (ax >= az) puv.push(z, y);
        else puv.push(x, y);
      }
    }
    lg.setAttribute('uv', new THREE.Float32BufferAttribute(puv, 2));
    const m = new THREE.Mesh(lg, opts.material ?? a.material(opts.color));
    m.name = `${name}:solid`;
    m.castShadow = opts.castShadow ?? true;
    m.receiveShadow = true;
    g.add(m);
  }
  if (src !== geo) src.dispose();
  geo.dispose();
  return g;
}

export function insideOutline(o: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [xi, yi] = o[i];
    const [xj, yj] = o[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function snapToOutline(o: ReadonlyArray<readonly [number, number]>, u: number, v: number): UV {
  let best: UV = [u, v];
  let bd = Infinity;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const ex = o[i][0] - o[j][0];
    const ey = o[i][1] - o[j][1];
    const k = Math.min(1, Math.max(0, ((u - o[j][0]) * ex + (v - o[j][1]) * ey) / (ex * ex + ey * ey || 1)));
    const qx = o[j][0] + ex * k;
    const qy = o[j][1] + ey * k;
    const d = (qx - u) ** 2 + (qy - v) ** 2;
    if (d < bd) {
      bd = d;
      best = [qx, qy];
    }
  }
  return best;
}

/**
 * The painter's paint inside a traced contour laid onto a real ellipsoid (a head, a shoulder): every
 * point is where his ray through (u, v) meets the ellipsoid's near side, or, past its rim, the plane
 * through its centre square to his line of sight. From his eye the contour is exact; from anywhere
 * else the paint lies on a rounded, properly placed surface. `fixUV` may remap the paint source
 * (e.g. past the canvas edge). Returns the painted mesh (unlit).
 */
export function paintedShell(
  a: AtelierContext,
  name: string,
  outline: UV[],
  centre: THREE.Vector3,
  radii: THREE.Vector3,
  parent: THREE.Object3D,
  n = 72,
  fixUV?: (u: number, v: number) => UV,
): THREE.Mesh {
  const us = outline.map((p) => p[0]);
  const vs = outline.map((p) => p[1]);
  const u0 = Math.min(...us);
  const u1 = Math.max(...us);
  const v0 = Math.min(...vs);
  const v1 = Math.max(...vs);
  const nu = n;
  const nv = Math.max(8, Math.round((n * (v1 - v0)) / (a.size.aspect * (u1 - u0))));
  const e = a.eye;
  const view = centre.clone().sub(e).normalize();
  const hit = (u: number, v: number): THREE.Vector3 => {
    const d = a.pixel(u, v, 1).sub(e).normalize();
    // ellipsoid in its own scaled frame
    const o = new THREE.Vector3((e.x - centre.x) / radii.x, (e.y - centre.y) / radii.y, (e.z - centre.z) / radii.z);
    const k = new THREE.Vector3(d.x / radii.x, d.y / radii.y, d.z / radii.z);
    const A = k.dot(k);
    const B = 2 * o.dot(k);
    const C = o.dot(o) - 1;
    const disc = B * B - 4 * A * C;
    const tPlane = centre.clone().sub(e).dot(view) / d.dot(view);
    if (disc > 0) {
      const t = (-B - Math.sqrt(disc)) / (2 * A);
      if (t > 0) return e.clone().addScaledVector(d, Math.min(t, tPlane));
    }
    return e.clone().addScaledVector(d, tPlane);
  };
  const pos: number[] = [];
  const uv: number[] = [];
  const inside: boolean[] = [];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      let u = u0 + ((u1 - u0) * i) / nu;
      let v = v0 + ((v1 - v0) * j) / nv;
      const ins = insideOutline(outline, u, v);
      inside.push(ins);
      if (!ins) [u, v] = snapToOutline(outline, u, v);
      const p = hit(u, v);
      pos.push(p.x, p.y, p.z);
      const [su, sv] = fixUV ? fixUV(u, v) : [u, v];
      uv.push(Math.min(1, Math.max(0, su)), 1 - Math.min(1, Math.max(0, sv)));
    }
  }
  const idx: number[] = [];
  const W = nu + 1;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const k = j * W + i;
      const c = [k, k + 1, k + W, k + W + 1];
      if (!c.some((q) => inside[q])) continue;
      idx.push(k, k + W, k + 1, k + 1, k + W, k + W + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mat = paintMaterial(a).clone();
  mat.side = THREE.DoubleSide;
  const m = new THREE.Mesh(g, mat);
  m.name = name;
  m.castShadow = true;
  parent.add(m);
  a.erase(outline);
  return m;
}

/**
 * Sweeps a closed cross-section (o across, y up; counter-clockwise seen from +s)
 * along a straight line from `start` in direction `dir` (x/z unit), with
 * across-axis `across`, from s0 to s1 in steps of at most `step`, capped at both ends.
 */
export function sweep(
  profile: Array<[number, number]>,
  origin: [number, number],
  dir: [number, number],
  across: [number, number],
  s0: number,
  s1: number,
  step: number | ((s: number) => number),
  ySub = 0.12,
): THREE.BufferGeometry {
  // subdivide long profile edges so projected paint stays true on tall faces
  const ring: Array<[number, number]> = [];
  for (let i = 0; i < profile.length; i++) {
    const p = profile[i];
    const q = profile[(i + 1) % profile.length];
    const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / ySub));
    for (let k = 0; k < n; k++) ring.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
  }
  // stations along the sweep: finer where the caller asks (near the eye)
  const stations: number[] = [s0];
  const stepAt = typeof step === 'number' ? () => step : step;
  while (stations[stations.length - 1] < s1 - 1e-6) stations.push(Math.min(s1, stations[stations.length - 1] + Math.max(0.005, stepAt(stations[stations.length - 1]))));
  const ns = stations.length - 1;
  const pos: number[] = [];
  const at = (s: number, o: number, y: number): V3 => [origin[0] + s * dir[0] + o * across[0], y, origin[1] + s * dir[1] + o * across[1]];
  const R = ring.length;
  const verts: V3[][] = [];
  for (let k = 0; k <= ns; k++) {
    const s = stations[k];
    verts.push(ring.map(([o, y]) => at(s, o, y)));
  }
  const tri = (p: V3, q: V3, r: V3) => pos.push(...p, ...q, ...r);
  for (let k = 0; k < ns; k++) {
    for (let i = 0; i < R; i++) {
      const j = (i + 1) % R;
      const a0 = verts[k][i];
      const a1 = verts[k][j];
      const b0 = verts[k + 1][i];
      const b1 = verts[k + 1][j];
      tri(a0, b0, a1);
      tri(a1, b0, b1);
    }
  }
  // end caps (fan from the profile centre)
  const cx = ring.reduce((t, p) => t + p[0], 0) / R;
  const cy = ring.reduce((t, p) => t + p[1], 0) / R;
  for (const [k, flip] of [
    [0, true],
    [ns, false],
  ] as Array<[number, boolean]>) {
    const c = at(stations[k], cx, cy);
    for (let i = 0; i < R; i++) {
      const p = verts[k][i];
      const q = verts[k][(i + 1) % R];
      if (flip) tri(c, p, q);
      else tri(c, q, p);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Closed outline of a band of half width `hw` (normalised u) around an image polyline. */
export function band(line: UV[], hw: number, aspect: number): UV[] {
  const left: UV[] = [];
  const right: UV[] = [];
  for (let i = 0; i < line.length; i++) {
    const p = line[Math.max(0, i - 1)];
    const q = line[Math.min(line.length - 1, i + 1)];
    // work in square pixels: v scaled by 1/aspect
    const dx = q[0] - p[0];
    const dy = (q[1] - p[1]) / aspect;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    const [u, v] = line[i];
    left.push([u + nx * hw, v + ny * hw * aspect]);
    right.push([u - nx * hw, v - ny * hw * aspect]);
  }
  return [...left, ...right.reverse()];
}

/** Lathe solid (profile [radius, height] bottom to top) stood at a world point. */
export function lathe(profile: Array<[number, number]>, at: THREE.Vector3, segments = 28): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    profile.map(([r, h]) => new THREE.Vector2(Math.max(0.0005, r), h)),
    segments,
  );
  g.translate(at.x, at.y, at.z);
  return g;
}

/** Deterministic noise in 0..1. */
export function hash(a: number, b = 0): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * The polished parquet of the hall: honey and umber boards with dark seams,
 * staggered butt joints and the green-gold streaks of the mirrors and globes
 * lying in the wax (from the right-hand study). One tile covers `size` metres.
 */
export function parquetTexture(size: number, boards: number): THREE.CanvasTexture {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4f3219';
  g.fillRect(0, 0, N, N);
  const bw = N / boards;
  for (let i = 0; i < boards; i++) {
    let y = -hash(i, 3) * N;
    while (y < N) {
      const len = N * (0.28 + 0.4 * hash(i, y));
      const t = hash(i * 7.3, y * 0.13);
      const r = 70 + 40 * t;
      const gg = 44 + 26 * t;
      const b = 20 + 12 * t;
      g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`;
      g.fillRect(i * bw + 1.5, y + 1.5, bw - 3, len - 3);
      // grain streaks along the board
      for (let k = 0; k < 9; k++) {
        const x = i * bw + 3 + hash(i + k, y) * (bw - 6);
        g.strokeStyle = `rgba(${k % 2 ? 30 : 150},${k % 2 ? 18 : 100},${k % 2 ? 8 : 45},0.18)`;
        g.lineWidth = 1 + hash(k, i) * 2;
        g.beginPath();
        g.moveTo(x, y + 2);
        g.lineTo(x + (hash(k, y) - 0.5) * 4, y + len - 2);
        g.stroke();
      }
      y += len;
    }
  }
  // wax reflections: soft green and gold streaks along the boards
  for (let k = 0; k < 26; k++) {
    const x = hash(k, 9) * N;
    const y = hash(k, 17) * N;
    const h = N * (0.05 + 0.12 * hash(k, 4));
    const grad = g.createLinearGradient(x, y, x, y + h);
    const green = k % 3 !== 0;
    const col = green ? '90,150,110' : '220,170,80';
    grad.addColorStop(0, `rgba(${col},0)`);
    grad.addColorStop(0.5, `rgba(${col},${green ? 0.16 : 0.12})`);
    grad.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grad;
    g.fillRect(x - bw * 0.6, y, bw * (0.8 + hash(k, 2)), h);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData.size = size;
  return t;
}

/** Square plaster/velvet/brass swatch texture with light mottling of one colour. */
export function mottleTexture(base: string, spread: number, scale = 1): THREE.CanvasTexture {
  const N = 256;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, N, N);
  for (let k = 0; k < 900; k++) {
    const x = hash(k, 1) * N;
    const y = hash(k, 2) * N;
    const r = (2 + hash(k, 3) * 10) * scale;
    const l = hash(k, 4) > 0.5;
    g.fillStyle = l ? `rgba(255,230,180,${spread * hash(k, 5)})` : `rgba(0,0,0,${spread * hash(k, 6)})`;
    g.beginPath();
    g.ellipse(x, y, r * 2.2, r, hash(k, 7) * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

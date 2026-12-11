import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

export type V3 = [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);

/** Seeded generator: the garden is the same on every visit. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise, 0..1. */
export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - ix);
  const fy = f(y - iy);
  const fz = f(z - iz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx), fy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx), fy),
    fz,
  );
}

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Collects modelled parts and bakes them into one mesh with per-vertex paint:
 * every part gets its own tone and every vertex a brush-scale variation, so a
 * hedge, a wall or a chair is one draw call that still reads as painted.
 */
export class Batch {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];

  constructor(private readonly rnd: () => number) {}

  get empty(): boolean {
    return this.pos.length === 0;
  }

  /** Adds a geometry (consumed) in world/parent coordinates. `jitter` is the tonal spread. */
  add(g: THREE.BufferGeometry, color: string, jitter = 0.1, second?: string): void {
    const geo = g.index ? g.toNonIndexed() : g;
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const c = new THREE.Color(color);
    const c2 = second ? new THREE.Color(second) : null;
    const tone = 1 + (this.rnd() - 0.5) * 2 * jitter;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const k = tone * (1 + (noise3(x * 7.3, y * 7.3, z * 7.3) - 0.5) * 1.6 * jitter);
      const m = c2 ? smooth(0.35, 0.65, noise3(x * 2.1 + 9.2, y * 2.6, z * 2.1 + 3.3)) : 0;
      this.pos.push(x, y, z);
      this.nor.push(n.getX(i), n.getY(i), n.getZ(i));
      this.col.push((c.r + (c2 ? (c2.r - c.r) * m : 0)) * k, (c.g + (c2 ? (c2.g - c.g) * m : 0)) * k, (c.b + (c2 ? (c2.b - c.b) * m : 0)) * k);
    }
    geo.dispose();
    if (geo !== g) g.dispose();
  }

  /**
   * Bakes the parts into one mesh. With `painted` (a relief material from paintMaterial) the
   * mesh can afterwards wear the canvas on its painter-facing side, see wearPaint.
   */
  mesh(a: AtelierContext, name: string, parent: THREE.Object3D, doubleSide = false, painted?: THREE.MeshStandardMaterial, shared = false): THREE.Mesh | null {
    if (this.empty) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (painted) g.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(this.pos.length / 3), 1));
    g.computeBoundingSphere();
    // `shared`: the material belongs to a kit relief and keeps its own single colour
    const m = painted ?? a.material('#ffffff');
    if (!shared) {
      if (painted) m.color.set('#ffffff');
      m.vertexColors = true;
      if (doubleSide) m.side = THREE.DoubleSide;
    }
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

/** Box of `size` centred on `center`, turned about Y then X (radians). */
export function box(center: V3, size: V3, rotY = 0, rotX = 0, rotZ = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  if (rotZ) g.rotateZ(rotZ);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  g.translate(center[0], center[1], center[2]);
  return g;
}

/** Tapered round bar between two points. */
export function bar(a: V3, b: V3, r0: number, r1 = r0, radial = 8): THREE.BufferGeometry {
  const va = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(va);
  const len = Math.max(1e-4, dir.length());
  const g = new THREE.CylinderGeometry(Math.max(0.0015, r1), Math.max(0.0015, r0), len, radial, 1, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.divideScalar(len)));
  g.translate(va.x, va.y, va.z);
  return g;
}

/** Tapered tube through a smooth curve of points (canes, boughs, the strand of wool). */
export function tube(points: V3[], r0: number, r1: number, radial = 6): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const n = Math.max(4, points.length * 4);
  const frames = curve.computeFrenetFrames(n, false);
  const pos: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    curve.getPointAt(t, c);
    const r = r0 + (r1 - r0) * t;
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j < radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const cs = Math.cos(ang) * r;
      const sn = Math.sin(ang) * r;
      pos.push(c.x + N.x * cs + B.x * sn, c.y + N.y * cs + B.y * sn, c.z + N.z * cs + B.z * sn);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < radial; j++) {
      const j1 = (j + 1) % radial;
      const p0 = i * radial + j;
      const p1 = i * radial + j1;
      idx.push(p0, p1, p0 + radial, p1, p1 + radial, p0 + radial);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Lumpy leaf or cloth mass: an icosphere pushed in and out by noise, with smooth
 * normals so the kit's brush grain, not facets, carries the surface.
 */
export function blob(center: V3, radii: V3, rnd: () => number, rough = 0.3, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = new Float32Array(p.count * 3);
  const ox = rnd() * 50;
  const oy = rnd() * 50;
  const f = 1.6 + rnd() * 0.8;
  const v = new THREE.Vector3();
  const nn = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    const k = 1 + rough * (noise3(v.x * f + ox, v.y * f + oy, v.z * f) - 0.5) * 2 + rough * 0.4 * (noise3(v.x * f * 3 + oy, v.y * f * 3, v.z * f * 3 + ox) - 0.5);
    nn.set(v.x / radii[0], v.y / radii[1], v.z / radii[2]).normalize();
    nor.set([nn.x, nn.y, nn.z], i * 3);
    p.setXYZ(i, center[0] + v.x * k * radii[0], center[1] + v.y * k * radii[1], center[2] + v.z * k * radii[2]);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Sword leaf: a tapering strip that leaves `base` along `dir` and droops with its length. */
export function blade(base: THREE.Vector3, dir: THREE.Vector3, length: number, width: number, droop: number): THREE.BufferGeometry {
  const side = new THREE.Vector3().crossVectors(dir, UP);
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
  side.normalize();
  const seg = 5;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const w = width * 0.5 * (1 - 0.94 * t) * (0.55 + 0.45 * Math.min(1, t * 5));
    const cx = base.x + dir.x * length * t;
    const cy = base.y + dir.y * length * t - droop * length * t * t;
    const cz = base.z + dir.z * length * t;
    pos.push(cx - side.x * w, cy - side.y * w, cz - side.z * w, cx + side.x * w, cy + side.y * w, cz + side.z * w);
    if (i < seg) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const PINKS = ['#e9aaa2', '#f3cfc6', '#dd8f8c', '#f6ddd2'];

/** A full rose: a darker heart, a ring of cupped petals, a green calyx behind. */
export function rose(flowers: Batch, leaves: Batch, at: THREE.Vector3, size: number, rnd: () => number, facing?: THREE.Vector3): void {
  const f = (facing ?? new THREE.Vector3(0, 0.5, 1)).clone().normalize();
  const sx = new THREE.Vector3().crossVectors(f, UP).normalize();
  const sy = new THREE.Vector3().crossVectors(sx, f).normalize();
  const r = size / 2;
  flowers.add(blob([at.x + f.x * r * 0.25, at.y + f.y * r * 0.25, at.z + f.z * r * 0.25], [r * 0.5, r * 0.5, r * 0.5], rnd, 0.25, 1), '#d9817f', 0.08);
  const n = 5 + Math.floor(rnd() * 2);
  const turn = rnd() * 6.28;
  for (let i = 0; i < n; i++) {
    const ang = turn + (i / n) * Math.PI * 2;
    const c = Math.cos(ang) * r * 0.62;
    const s = Math.sin(ang) * r * 0.62;
    const px = at.x + sx.x * c + sy.x * s;
    const py = at.y + sx.y * c + sy.y * s;
    const pz = at.z + sx.z * c + sy.z * s;
    flowers.add(blob([px, py, pz], [r * 0.55, r * 0.5, r * 0.5], rnd, 0.3, 1), PINKS[Math.floor(rnd() * PINKS.length)], 0.06);
  }
  leaves.add(blob([at.x - f.x * r * 0.7, at.y - f.y * r * 0.7, at.z - f.z * r * 0.7], [r * 0.7, r * 0.45, r * 0.7], rnd, 0.3, 1), '#4f7048', 0.1);
}

export interface SheetOptions {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  step: number;
  /** metres inside the patch (positive inside, negative outside) */
  inside: (x: number, z: number) => number;
  /** two paints the sheet wanders between */
  colors: [string, string, string];
  /** soft edge width, metres */
  feather?: number;
  lift?: number;
}

/**
 * Flat painted ground patch (lawn, bed earth) draped just above the terrain with a
 * soft edge. Inside the painter's frame it is fully transparent, so the canvas's own
 * ground paint shows there and the sheet takes over only past the frame edge.
 */
export function groundSheet(a: AtelierContext, name: string, o: SheetOptions): THREE.Mesh | null {
  const nx = Math.max(1, Math.round((o.x1 - o.x0) / o.step));
  const nz = Math.max(1, Math.round((o.z1 - o.z0) / o.step));
  const feather = o.feather ?? 0.35;
  const lift = o.lift ?? 0.02;
  const cols = o.colors.map((c) => new THREE.Color(c));
  const pos: number[] = [];
  const col: number[] = [];
  const alpha: number[] = [];
  const p = new THREE.Vector3();
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = o.x0 + ((o.x1 - o.x0) * i) / nx;
      const z = o.z0 + ((o.z1 - o.z0) * j) / nz;
      const y = a.ground(x, z) + lift;
      pos.push(x, y, z);
      let al = smooth(0, feather, o.inside(x, z));
      const uv = a.project(p.set(x, y, z));
      if (uv) {
        // margin inside the frame's left, right and bottom edges (the top edge is beyond the horizon)
        const m = Math.min(uv.u, 1 - uv.u, 1 - uv.v);
        al *= 1 - smooth(-0.035, 0.004, m);
      }
      alpha.push(al);
      const n1 = noise3(x * 0.55, 1.3, z * 0.55);
      const n2 = noise3(x * 2.3 + 4.1, 0.2, z * 0.9 + 7.7);
      const c = cols[0].clone().lerp(cols[1], smooth(0.3, 0.75, n1)).lerp(cols[2], smooth(0.5, 0.9, n2) * 0.6);
      col.push(c.r, c.g, c.b, al);
    }
  }
  const idx: number[] = [];
  const row = nx + 1;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * row + i;
      if (alpha[k] + alpha[k + 1] + alpha[k + row] + alpha[k + row + 1] < 0.004) continue;
      idx.push(k, k + row, k + 1, k + 1, k + row, k + row + 1);
    }
  }
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.transparent = true;
  m.depthWrite = false;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  mesh.renderOrder = 1;
  a.scene.add(mesh);
  return mesh;
}

/** True when a ball of radius r around p would show inside the painter's opening frame. */
export function inOpening(a: AtelierContext, x: number, y: number, z: number, r: number): boolean {
  if (z > -0.3) return false;
  const p = new THREE.Vector3();
  for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]] as const) {
    const uv = a.project(p.set(x + dx, y + dy, z));
    if (uv && uv.u > -0.01 && uv.u < 1.01 && uv.v > -0.01 && uv.v < 1.01) return true;
  }
  return false;
}

/**
 * Registers a traced outline with the kit (erased from the ground paint, ranked for
 * occlusion) and returns its painter-projected material for hand-built geometry. The
 * kit's own thin slab is hidden.
 */
export function paintMaterial(a: AtelierContext, name: string, outline: [number, number][], depth: number, color: string): THREE.MeshStandardMaterial {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  let found: THREE.MeshStandardMaterial | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    m.castShadow = false;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat && !found) found = mat as THREE.MeshStandardMaterial;
  });
  return found ?? a.material(color);
}

/**
 * Lets a modelled mesh wear the canvas: vertices whose surface faces the painter take
 * `amount` of the original's paint at their own pixel, the rest stay modelled colour.
 * Call after the mesh and its parents are placed.
 */
export function wearPaint(mesh: THREE.Mesh, eye: THREE.Vector3, amount: number): void {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  const nor = mesh.geometry.getAttribute('normal');
  const flags = mesh.geometry.getAttribute('aPaint') as THREE.BufferAttribute | undefined;
  if (!pos || !nor || !flags) return;
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
    const facing = n.dot(p.subVectors(eye, p).normalize());
    flags.setX(i, amount * smooth(-0.05, 0.3, facing));
  }
  flags.needsUpdate = true;
}

/**
 * A leaf mass that reads as foliage, not as a ball: a dark lumpy core carrying small
 * tufts over its surface, lighter where they face the sky.
 */
export function leafy(b: Batch, c: V3, r: V3, rnd: () => number, dark: string, mid: string, light: string, tufts = 12, detail = 2): void {
  b.add(blob(c, r, rnd, 0.3, detail), dark, 0.12, mid);
  const avg = (r[0] + r[1] + r[2]) / 3;
  for (let i = 0; i < tufts; i++) {
    let dx = rnd() * 2 - 1;
    let dy = rnd() * 2 - 0.7;
    let dz = rnd() * 2 - 1;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const k = 0.84 + rnd() * 0.22;
    const s = (0.2 + rnd() * 0.17) * avg;
    const tone = dy > 0.35 ? light : dy > -0.1 ? mid : dark;
    b.add(blob([c[0] + dx * r[0] * k, c[1] + dy * r[1] * k, c[2] + dz * r[2] * k], [s * 1.3, s * 0.72, s * 1.15], rnd, 0.3, 0), tone, 0.18);
  }
}

/** The material of a kit relief's volume, for modelled parts that belong to the same painted object. */
export function reliefMaterialOf(group: THREE.Object3D): THREE.MeshStandardMaterial | null {
  let found: THREE.MeshStandardMaterial | null = null;
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || found) return;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat) found = mat as THREE.MeshStandardMaterial;
  });
  return found;
}

function ringDistance(ring: [number, number][], u: number, v: number, su: number, sv: number): number {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] * su;
    const ay = ring[j][1] * sv;
    const bx = ring[i][0] * su;
    const by = ring[i][1] * sv;
    const x = u * su;
    const y = v * sv;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, ay + ey * t - y));
  }
  return inside ? best : -best;
}

/**
 * Dresses a traced foliage relief with real leaf tufts standing on its painter-side
 * surface. The tufts wear the canvas, so the opening is unchanged, but from the side
 * the mass has a broken, leafy outline instead of a smooth cushion.
 */
export function dressFoliage(
  a: AtelierContext,
  relief: THREE.Object3D,
  ring: [number, number][],
  depth: number,
  thickness: number,
  front: number,
  count: number,
  rnd: () => number,
): void {
  const mat = reliefMaterialOf(relief);
  if (!mat) return;
  const su = 2 * Math.tan((15 * Math.PI) / 180) * a.size.aspect * depth;
  const sv = 2 * Math.tan((15 * Math.PI) / 180) * depth;
  let u0 = 1;
  let u1 = 0;
  let v0 = 1;
  let v1 = 0;
  for (const [u, v] of ring) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const b = new Batch(rnd);
  let made = 0;
  for (let i = 0; i < count * 12 && made < count; i++) {
    const u = u0 + rnd() * (u1 - u0);
    const v = v0 + rnd() * (v1 - v0);
    const d = ringDistance(ring, u, v, su, sv);
    if (d < 0.07) continue;
    const t = Math.min(1, d / (thickness * 0.7));
    const prof = Math.sqrt(1 - (1 - t) * (1 - t));
    const p = a.pixel(u, v, depth - thickness * front * prof * (0.8 + rnd() * 0.35));
    const s = Math.min(d * 0.8, 0.045 + rnd() * 0.05);
    b.add(blob([p.x, p.y, p.z], [s * 1.3, s * 0.8, s * 1.1], rnd, 0.35, 1), '#ffffff', 0);
    made++;
  }
  const mesh = b.mesh(a, `${relief.name}:tufts`, relief, false, mat, true);
  if (mesh) wearPaint(mesh, a.eye, 1);
}

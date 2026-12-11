import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Small geometry and noise helpers for the Island of the Dead. */

export type V3 = [number, number, number];

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Seeded generator so every visit builds the same stones. */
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
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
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

/** Writes one colour (with slight per-call jitter supplied by the caller) to every vertex. */
export function paint(g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry {
  const n = g.getAttribute('position').count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Collects vertex-coloured parts and merges them into one mesh per material. */
export class Merger {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(g: THREE.BufferGeometry, c?: THREE.Color): void {
    let geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.deleteAttribute('uv');
    if (c) paint(geo, c);
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    this.parts.push(geo);
  }

  box(center: V3, size: V3, c: THREE.Color, rotY = 0): void {
    const g = new THREE.BoxGeometry(Math.max(1e-3, size[0]), Math.max(1e-3, size[1]), Math.max(1e-3, size[2]));
    if (rotY) g.rotateY(rotY);
    g.translate(...center);
    this.add(g, c);
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  mesh(name: string, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh | null {
    if (!this.parts.length) return null;
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    if (!merged) return null;
    merged.computeBoundingSphere();
    const m = new THREE.Mesh(merged, material);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
}

/**
 * Box from A to B (plan x/z) of thickness t, bottom at yBottom, top sloping from topA to topB.
 * Used for coursed blocks, parapets and their copings.
 */
export function slopedBox(ax: number, az: number, bx: number, bz: number, t: number, yBottom: number, topA: number, topB: number): THREE.BufferGeometry {
  const len = Math.max(1e-3, Math.hypot(bx - ax, bz - az));
  const g = new THREE.BoxGeometry(len, 1, t, Math.max(1, Math.round(len / 0.6)), 1, 1);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const s = (pos.getX(i) + len / 2) / len;
    pos.setY(i, pos.getY(i) > 0 ? topA + (topB - topA) * s : yBottom);
  }
  g.rotateY(Math.atan2(-(bz - az), bx - ax));
  g.translate((ax + bx) / 2, 0, (az + bz) / 2);
  g.computeVertexNormals();
  return g;
}

/**
 * A coursed masonry wall from A to B: courses of `course` metres with blocks of irregular length,
 * the top following a slope from topA to topB, and a projecting coping when `coping` is given.
 */
export function coursedWall(
  m: Merger,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  t: number,
  yBottom: number,
  topA: number,
  topB: number,
  palette: THREE.Color[],
  rnd: () => number,
  opts: { course?: number; coping?: THREE.Color; copingH?: number } = {},
): void {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 1e-3) return;
  const ch = opts.course ?? 0.34;
  const copH = opts.coping ? (opts.copingH ?? 0.14) : 0;
  const top = (s: number) => topA + (topB - topA) * s - copH;
  const dx = (bx - ax) / len;
  const dz = (bz - az) / len;
  const nx = -dz;
  const nz = dx;
  let row = 0;
  for (let y = yBottom; y < Math.max(topA, topB) - copH - 0.02; y += ch, row++) {
    let s = row % 2 ? -rnd() * 0.4 : 0;
    while (s < len) {
      const bl = 0.45 + rnd() * 0.55;
      const s0 = Math.max(0, s);
      const s1 = Math.min(len, s + bl);
      s += bl;
      if (s1 - s0 < 0.12) continue;
      const t0 = Math.min(y + ch, top(s0 / len));
      const t1 = Math.min(y + ch, top(s1 / len));
      if (Math.max(t0, t1) <= y + 0.03) continue;
      const out = (rnd() - 0.5) * 0.04;
      const gap = 0.012;
      const g = slopedBox(
        ax + dx * (s0 + gap) + nx * out,
        az + dz * (s0 + gap) + nz * out,
        ax + dx * (s1 - gap) + nx * out,
        az + dz * (s1 - gap) + nz * out,
        t,
        y + gap,
        Math.max(y + gap * 2, t0 - gap),
        Math.max(y + gap * 2, t1 - gap),
      );
      const c = palette[Math.floor(rnd() * palette.length)].clone().multiplyScalar(0.9 + rnd() * 0.2);
      m.add(g, c);
    }
  }
  if (opts.coping) {
    // a slab following the slope: top and underside both parallel to it
    const cg = slopedBox(ax, az, bx, bz, t + 0.08, 0, 1, 1);
    const pos = cg.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      // project the vertex onto the wall line to find its slope parameter
      const px = pos.getX(i) - ax;
      const pz = pos.getZ(i) - az;
      const s = clamp01((px * dx + pz * dz) / len);
      const yTop = topA + (topB - topA) * s;
      pos.setY(i, pos.getY(i) > 0.5 ? yTop : yTop - copH);
    }
    cg.computeVertexNormals();
    m.add(cg, opts.coping);
  }
}

export interface RockSpec {
  x: [number, number];
  z: [number, number];
  y: [number, number];
  seed: number;
  /** displacement amplitude, metres */
  amp?: number;
  /** horizontal shrink toward the top (0..0.6) */
  taper?: number;
  /** noise frequency per metre */
  freq?: number;
  lit: string;
  shade: string;
  moss?: string;
}

/**
 * Weathered rock mass: a subdivided block with rounded edges, tapering upward, displaced by
 * noise stretched vertically (the fissured, upright strata Böcklin paints), coloured per vertex
 * from shade to lit ochre, darker and wetter at the waterline, with dark growth on its ledges.
 */
export function rockGeometry(r: RockSpec): THREE.BufferGeometry {
  const w = r.x[1] - r.x[0];
  const h = r.y[1] - r.y[0];
  const d = r.z[1] - r.z[0];
  const seg = (L: number) => Math.max(3, Math.min(30, Math.round(L / 0.42)));
  const g = new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d));
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const cx = (r.x[0] + r.x[1]) / 2;
  const cy = (r.y[0] + r.y[1]) / 2;
  const cz = (r.z[0] + r.z[1]) / 2;
  const amp = r.amp ?? 0.35;
  const taper = r.taper ?? 0.15;
  const f = r.freq ?? 0.45;
  const s0 = r.seed * 13.37;
  const minH = Math.min(w, d);
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const qx = x / (w / 2);
    const qy = y / (h / 2);
    const qz = z / (d / 2);
    const t = (qy + 1) / 2;
    const vEdge = Math.abs(qx) * Math.abs(qz);
    const topEdge = Math.max(0, qy) ** 3 * Math.max(Math.abs(qx), Math.abs(qz));
    const sh = 1 - taper * t - 0.1 * vEdge ** 2 - 0.12 * topEdge;
    x *= sh;
    z *= sh;
    y -= topEdge * Math.min(h * 0.25, minH * 0.22);
    const wx = cx + x;
    const wy = cy + y;
    const wz = cz + z;
    const n = fbm(wx * f + s0, wy * f * 0.3, wz * f - s0, 4) * amp + fbm(wx * f * 3.1, wy * f * 2.2 + s0, wz * f * 3.1, 2) * amp * 0.35;
    let ox = qx;
    let oy = qy > 0.98 ? 1 : Math.max(0, qy) * 0.3;
    let oz = qz;
    if (qy < -0.98) oy = 0;
    const ol = Math.hypot(ox, oy, oz) || 1;
    ox /= ol;
    oy /= ol;
    oz /= ol;
    pos.setXYZ(i, wx + ox * n, wy + oy * n, wz + oz * n);
  }
  g.computeVertexNormals();
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const lit = new THREE.Color(r.lit);
  const shade = new THREE.Color(r.shade);
  const moss = new THREE.Color(r.moss ?? '#1d1f12');
  const wet = new THREE.Color('#1a120c');
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 0.5 + 0.5 * fbm(x * 0.9 + s0, y * 0.35, z * 0.9, 3);
    c.copy(shade).lerp(lit, smooth(0.15, 0.85, k));
    // fissures: thin dark vertical seams
    const seam = vnoise(x * 2.3 + s0, y * 0.25, z * 2.3);
    if (seam > 0.78) c.multiplyScalar(0.62);
    c.lerp(wet, 1 - smooth(0.0, 0.9, y));
    const up = nor.getY(i);
    if (up > 0.55 && vnoise(x * 0.8, y * 0.8 + s0, z * 0.8) > 0.45) c.lerp(moss, 0.65);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Italian cypress as a closed column of foliage: rounded at its foot, broadest a third of the way
 * up and drawing in to a point, lumpy with clumps; warmer on the side the low light reaches.
 */
export function cypressGeometry(height: number, radius: number, seed: number, light: THREE.Vector3): THREE.BufferGeometry {
  const rings = 44;
  const segs = 18;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const dark = new THREE.Color('#121309');
  const mid = new THREE.Color('#1f2213');
  const warm = new THREE.Color('#3b3219');
  const c = new THREE.Color();
  const lean = (seeded(seed * 7 + 3)() - 0.5) * 0.04;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const foot = Math.sin(Math.min(1, t / 0.14) * Math.PI * 0.5) ** 0.7;
    const body = Math.pow(1 - Math.max(0, (t - 0.32) / 0.68), 0.95);
    const r0 = radius * foot * body;
    const y = t * height;
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const lump = 0.72 + 0.5 * vnoise(ca * 1.6 + seed, y * 0.9, sa * 1.6 - seed) + 0.12 * vnoise(ca * 5 + seed, y * 3.1, sa * 5);
      const r = i === 0 || i === rings ? 0 : r0 * lump;
      pos.push(ca * r + lean * y, y, sa * r);
      const facing = Math.max(0, ca * light.x + sa * light.z);
      c.copy(dark).lerp(mid, vnoise(ca * 3 + seed, y * 1.7, sa * 3)).lerp(warm, facing * 0.55 * lump * smooth(0.05, 0.4, t));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j;
      const b = i * segs + ((j + 1) % segs);
      const a1 = a + segs;
      const b1 = b + segs;
      idx.push(a, a1, b, b, a1, b1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** First material found below a relief group (the volume's own painted material). */
export function materialOf(g: THREE.Object3D): THREE.Material | null {
  let found: THREE.Material | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!found && m.isMesh) found = Array.isArray(m.material) ? m.material[0] : m.material;
  });
  return found;
}

/** Faces turned toward the painter carry the painted original; the rest keep the object's own paint. */
export function paintToward(mesh: THREE.Mesh, eye: THREE.Vector3): void {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  const nor = mesh.geometry.getAttribute('normal');
  if (!pos || !nor) return;
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const flags = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm);
    flags[i] = n.dot(p.subVectors(eye, p)) > 0 ? 1 : 0;
  }
  mesh.geometry.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
}

/** Own-geometry mesh with a painted material (so its aPaint flags are its own). */
export function paintedMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.paint = true;
  parent.add(m);
  return m;
}

/** Tapered cylinder from a to b with its own geometry. */
export function limbGeometry(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, radial = 10): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const len = Math.max(1e-4, dir.length());
  const g = new THREE.CylinderGeometry(r1, r0, len, radial, 2, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len)));
  g.translate(a.x, a.y, a.z);
  return g;
}

/** Height of the first surface below (x, top, z) on the given meshes, or `fallback`. */
export function dropOnto(meshes: THREE.Object3D[], x: number, z: number, top: number, fallback: number): number {
  const rc = new THREE.Raycaster(new THREE.Vector3(x, top, z), new THREE.Vector3(0, -1, 0), 0, top + 5);
  const hit = rc.intersectObjects(meshes, true)[0];
  return hit ? hit.point.y : fallback;
}

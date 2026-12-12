import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';

export type V3 = [number, number, number];

export const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

/** Seeded generator: every stone, pad and shrub is the same on each visit. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Point on the painter's ray through (u, v) at world height y. */
export function rayAtY(a: AtelierContext, u: number, v: number, y: number): THREE.Vector3 {
  const d = a.pixel(u, v, 1).sub(a.eye);
  const t = (y - a.eye.y) / d.y;
  return a.eye.clone().addScaledVector(d, t);
}

/**
 * Registers a traced outline with the kit (cleaned from the distant paint and
 * ranked for occlusion) and returns its painter-projected material for
 * modelled geometry. The kit's own thin slab stays hidden.
 */
export function paintOf(a: AtelierContext, name: string, outline: Ring, depth: number, color: string, side: THREE.Side = THREE.DoubleSide): THREE.Material {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  let found: THREE.Material | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat && !found) found = mat;
  });
  const mat = found ?? a.material(color);
  mat.side = side;
  return mat;
}

/**
 * Flat-shaded mesh geometry from convex polygons given in world coordinates.
 * `painted[i]` marks polygon i as carrying the original (aPaint = 1).
 */
export function polyGeometry(polys: THREE.Vector3[][], painted: boolean[] = []): THREE.BufferGeometry {
  const pos: number[] = [];
  const paint: number[] = [];
  polys.forEach((poly, k) => {
    for (let i = 1; i + 1 < poly.length; i++) {
      for (const p of [poly[0], poly[i], poly[i + 1]]) {
        pos.push(p.x, p.y, p.z);
        paint.push(painted[k] ? 1 : 0);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Flags every vertex whose face looks toward the painter (geometry in world coordinates). */
export function paintToward(g: THREE.BufferGeometry, eye: THREE.Vector3): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const flags = new Float32Array(pos.count);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    flags[i] = n.dot(p.subVectors(eye, p)) > 0 ? 1 : 0;
  }
  g.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
}

export function addMesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Thin closed strip around a traced centre line, for cleaning a painted branch from the plate. */
export function strip(line: Ring, half: number): Ring {
  const up: Ring = [];
  const down: Ring = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    up.push([line[i][0] - (dy / l) * half, line[i][1] + (dx / l) * half]);
    down.push([line[i][0] + (dy / l) * half, line[i][1] - (dx / l) * half]);
  }
  return [...up, ...down.reverse()];
}

/* ------------------------------------------------------------- value noise */

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - xi);
  const fy = f(y - yi);
  const fz = f(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), fx), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), fx), fy),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), fx), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), fx), fy),
    fz,
  );
}

/* --------------------------------------------------- vertex-coloured masses */

/**
 * Collects vertex-coloured geometry (foliage patches, boughs, rocks, masonry) and
 * emits it as two meshes (smooth wood, faceted patches and stone), so a hillside of parts costs two draws.
 */
export class Masses {
  private readonly soft: THREE.BufferGeometry[] = [];
  private readonly hard: THREE.BufferGeometry[] = [];
  /** foliage: facet colours stay flat patches, but the light rounds over the whole mass (no block edges) */
  private readonly leaves: THREE.BufferGeometry[] = [];

  /**
   * One chipped patch of foliage: a faceted, flat-shaded lump with a flatter underside.
   * `colorAt` paints each facet from its position on the lump (x right, y up, both -1..1)
   * and its outward normal, so every side has its own colour.
   */
  facet(rand: () => number, c: V3, r: V3, colorAt: (x: number, y: number, n: THREE.Vector3, out: THREE.Color) => void, rough = 0.26, roll = 0): void {
    // bigger lumps get more, smaller facets: a facet stays about a brush-stroke wide
    const base = new THREE.IcosahedronGeometry(1, Math.max(r[0], r[1], r[2]) > 0.3 ? 2 : 1);
    base.deleteAttribute('uv');
    base.deleteAttribute('normal');
    const welded = mergeVertices(base);
    base.dispose();
    const pos = welded.getAttribute('position') as THREE.BufferAttribute;
    const seed = rand() * 97;
    const v = new THREE.Vector3();
    const cs = Math.cos(roll);
    const sn = Math.sin(roll);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = noise3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7 + seed * 0.3) * 0.7 + noise3(v.x * 3.9, v.y * 3.9 + seed, v.z * 3.9) * 0.3;
      const k = 1 + (n - 0.5) * 2 * rough;
      const x = v.x * r[0] * k;
      const y = (v.y < 0 ? v.y * 0.6 : v.y) * r[1] * k;
      pos.setXYZ(i, x * cs - y * sn, x * sn + y * cs, v.z * r[2] * k);
    }
    const geo = welded.toNonIndexed();
    welded.dispose();
    geo.computeVertexNormals();
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    // the facet's own normal picks its paint; the light follows the lump's rounded body
    const soft = new Float32Array(p.count * 3);
    const sn3 = new THREE.Vector3();
    const fn3 = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      sn3.set(p.getX(i) / Math.max(r[0], 1e-3) ** 2, p.getY(i) / Math.max(r[1], 1e-3) ** 2, p.getZ(i) / Math.max(r[2], 1e-3) ** 2).normalize();
      fn3.fromBufferAttribute(nor, i);
      sn3.multiplyScalar(0.72).addScaledVector(fn3, 0.28).normalize();
      soft.set([sn3.x, sn3.y, sn3.z], i * 3);
    }
    const col = new Float32Array(p.count * 3);
    const t = new THREE.Color();
    const n = new THREE.Vector3();
    const ex = Math.max(r[0], 1e-3) * 1.1;
    const ey = Math.max(r[1], 1e-3) * 1.1;
    for (let i = 0; i < p.count; i += 3) {
      const fx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3;
      const fy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
      n.fromBufferAttribute(nor, i);
      colorAt(Math.max(-1, Math.min(1, fx / ex)), Math.max(-1, Math.min(1, fy / ey)), n, t);
      for (let q = 0; q < 3; q++) col.set([t.r, t.g, t.b], (i + q) * 3);
    }
    geo.translate(c[0], c[1], c[2]);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(soft, 3));
    this.leaves.push(geo);
  }

  /**
   * Needle pad or shrub in a given leaf colour: slanting bands of warm light, local green
   * and cool blue-green shadow across the facets, pale above and dark beneath.
   */
  pad(rand: () => number, c: V3, r: V3, leaf: THREE.Color, rough = 0.26): void {
    const hsl = { h: 0, s: 0, l: 0 };
    leaf.getHSL(hsl);
    const seed = rand() * 31;
    const slant = 0.5 + rand() * 0.5;
    this.facet(rand, c, r, (x, y, n, out) => {
      const band = Math.floor((x * slant + y * 0.8 + n.z * 0.35) * 3.4 + seed);
      const h = hash3(band, seed, 3.1);
      let dh = 0;
      let l = hsl.l;
      let s = hsl.s;
      if (h < 0.3) { dh = 0.09; l *= 0.56; } else if (h > 0.74) { dh = -0.06; l *= 1.42; s *= 1.15; } else if (h > 0.64) { dh = -0.1; l *= 1.22; s *= 0.8; }
      const up = n.y;
      l *= up > 0.25 ? 1.12 : up < -0.2 ? 0.7 : 0.92;
      if (up < -0.2) dh += 0.05;
      out.setHSL(hsl.h + dh, Math.min(1, s), Math.min(0.82, l));
    }, rough, (rand() - 0.5) * 0.5);
  }

  /** A low bush: a huddle of chipped patches standing on the ground at (x, gy, z). */
  bush(rand: () => number, x: number, gy: number, z: number, r: number, leaf: THREE.Color): void {
    const n = 7 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const ang = rand() * Math.PI * 2;
      const d = i === 0 ? 0 : r * (0.3 + rand() * 0.6);
      const s = r * (i === 0 ? 0.5 : 0.26 + rand() * 0.2);
      const tone = leaf.clone().offsetHSL((rand() - 0.5) * 0.05, (rand() - 0.5) * 0.1, (rand() - 0.5) * 0.08);
      this.pad(rand, [x + Math.cos(ang) * d, gy + s * 0.5 + rand() * r * (i === 0 ? 0.25 : 0.5), z + Math.sin(ang) * d], [s, s * (0.7 + rand() * 0.35), s * (0.8 + rand() * 0.3)], tone, 0.34);
    }
  }

  /** Ready-made flat-shaded triangles (world positions, one colour per vertex). */
  raw(positions: number[], colors: number[], normals?: number[]): void {
    if (!positions.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    if (normals && normals.length === positions.length) {
      // foliage with its own rounded normals: smooth-lit with the other leaf masses
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      this.leaves.push(geo);
      return;
    }
    geo.computeVertexNormals();
    this.hard.push(geo);
  }

  /** Tapered bough between two world points, merged with the rest (smooth bark, mottled). */
  limb(p0: V3, p1: V3, r0: number, r1: number, bark: THREE.Color): void {
    const a = new THREE.Vector3(...p0);
    const d = new THREE.Vector3(...p1).sub(a);
    const len = d.length();
    if (len < 1e-4) return;
    const geo = new THREE.CylinderGeometry(Math.max(0.004, r1), Math.max(0.004, r0), len + Math.max(r0, r1) * 0.5, 7, 1);
    geo.deleteAttribute('uv');
    geo.translate(0, len / 2, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    geo.translate(a.x, a.y, a.z);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const k = 0.8 + 0.4 * noise3(pos.getX(i) * 5.1, pos.getY(i) * 2.3, pos.getZ(i) * 5.1);
      col.set([bark.r * k, bark.g * k, bark.b * k * 0.97], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.soft.push(geo);
  }

  /** Limestone block: faceted, pale on top, ochre and violet in the sides. */
  rock(rand: () => number, c: V3, r: V3, tone = new THREE.Color('#bdb19a')): void {
    const base = new THREE.IcosahedronGeometry(1, 1);
    base.deleteAttribute('uv');
    base.deleteAttribute('normal');
    const welded = mergeVertices(base);
    base.dispose();
    const pos = welded.getAttribute('position') as THREE.BufferAttribute;
    const seed = rand() * 53;
    const v = new THREE.Vector3();
    const yaw = rand() * Math.PI;
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const k = 0.72 + 0.56 * noise3(v.x * 1.3 + seed, v.y * 1.3 + seed, v.z * 1.3);
      const x = v.x * r[0] * k;
      const z = v.z * r[2] * k;
      pos.setXYZ(i, c[0] + x * cs - z * sn, c[1] + Math.max(-0.5, v.y) * r[1] * k, c[2] + x * sn + z * cs);
    }
    const geo = welded.toNonIndexed();
    welded.dispose();
    geo.computeVertexNormals();
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    const col = new Float32Array(nor.count * 3);
    const t = new THREE.Color();
    for (let i = 0; i < nor.count; i += 3) {
      const up = nor.getY(i);
      const j = rand();
      t.copy(tone).multiplyScalar(0.62 + 0.42 * Math.max(0, up) + j * 0.12);
      if (up < 0.2) t.lerp(new THREE.Color(j > 0.5 ? '#8f86a0' : '#b08a58'), 0.28);
      for (let q = 0; q < 3; q++) col.set([t.r, t.g, t.b], (i + q) * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.hard.push(geo);
  }

  /** One dressed stone: box centred at c, turned by yaw. */
  stone(c: V3, size: V3, yaw: number, color: THREE.Color): void {
    const geo = new THREE.BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
    geo.deleteAttribute('uv');
    geo.rotateY(yaw);
    geo.translate(c[0], c[1], c[2]);
    const n = geo.getAttribute('position').count;
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = 0.78 + 0.22 * Math.max(0, nor.getY(i));
      col.set([color.r * k, color.g * k, color.b * k], i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.hard.push(geo);
  }

  /** Emits the collected parts under `parent` and empties the collector. */
  flush(a: AtelierContext, name: string, parent: THREE.Object3D): void {
    const emit = (parts: THREE.BufferGeometry[], suffix: string, flat: boolean) => {
      if (!parts.length) return;
      const merged = mergeGeometries(parts, false);
      for (const p of parts) p.dispose();
      parts.length = 0;
      if (!merged) return;
      merged.computeBoundingSphere();
      const mat = a.material('#ffffff');
      mat.vertexColors = true;
      mat.flatShading = flat;
      addMesh(`${name}:${suffix}`, merged, mat, parent);
    };
    emit(this.soft, 'wood', false);
    emit(this.hard, 'facets', true);
    emit(this.leaves, 'leaves', false);
  }
}

/* ------------------------------------------------------------ stone pines */

export interface PineOptions {
  lean?: [number, number];
  leaf?: string;
  bark?: string;
  /** 0 umbrella (one flat table of needles), 1 tiered pads, 2 wind-swept to one side; from the seed when omitted */
  habit?: 0 | 1 | 2;
  seed: number;
}

/**
 * A modelled stone pine: bent trunk, a fork of real boughs, and on each bough a
 * loose cluster of chipped needle patches held on twigs, with sky between them.
 * All wood and all needles of one tree are two merged meshes. Stands on the
 * terrain and blocks its trunk.
 */
export function stonePine(a: AtelierContext, masses: Masses, name: string, x: number, z: number, h: number, o: PineOptions): THREE.Group {
  const g = a.group(name);
  const R = seeded(o.seed);
  const bark = new THREE.Color(o.bark ?? '#84705f');
  const leaf = new THREE.Color(o.leaf ?? '#4b7a3d');
  const habit = o.habit ?? ((o.seed % 3) as 0 | 1 | 2);
  const y0 = a.ground(x, z);
  const lean = o.lean ?? [(R() - 0.5) * 0.16, (R() - 0.5) * 0.16];
  const r0 = 0.02 * h + 0.09;
  // trunk: bent segments up to the fork
  const forkH = h * (habit === 0 ? 0.62 : 0.5) + R() * 0.08 * h;
  let prev: V3 = [x, y0 - 0.35, z];
  let pr = r0 * 1.25;
  const bend = 0.015 + R() * 0.025;
  for (let i = 1; i <= 5; i++) {
    const t = i / 5;
    const p: V3 = [
      x + lean[0] * h * t + Math.sin(t * 3 + o.seed) * bend * h,
      y0 + forkH * t,
      z + lean[1] * h * t + Math.cos(t * 2.3 + o.seed) * bend * h,
    ];
    const r = r0 * (1 - 0.42 * t);
    masses.limb(prev, p, pr, r, bark);
    prev = p;
    pr = r;
  }
  for (let i = 0; i < 3; i++) {
    const ang = R() * Math.PI * 2;
    const rx = x + Math.cos(ang) * r0 * 3.2;
    const rz = z + Math.sin(ang) * r0 * 3.2;
    masses.limb([x, y0 + 0.35, z], [rx, a.ground(rx, rz) - 0.08, rz], r0 * 0.7, r0 * 0.25, bark);
  }
  // boughs, each ending in its own cluster of patches
  const fork = prev;
  const n = (habit === 0 ? 5 : 3) + Math.floor(R() * 2);
  const a0 = R() * Math.PI * 2;
  const wind = R() * Math.PI * 2;
  const crownH = h - forkH;
  for (let i = 0; i <= n; i++) {
    const top = i === n;
    let ang = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5;
    if (habit === 2) ang = wind + (R() - 0.5) * 1.5;
    const reach = top && habit !== 2 ? h * 0.04 : h * (0.15 + R() * 0.14) * (habit === 0 ? 1.15 : 1);
    const rise = habit === 0 ? crownH * (0.82 + R() * 0.1) : top ? crownH * 0.92 : crownH * (0.35 + (habit === 1 ? (i / n) * 0.5 : R() * 0.45));
    const end: V3 = [fork[0] + Math.cos(ang) * reach, fork[1] + rise, fork[2] + Math.sin(ang) * reach];
    const mid: V3 = [fork[0] + Math.cos(ang) * reach * 0.55, fork[1] + rise * 0.5 - reach * 0.08, fork[2] + Math.sin(ang) * reach * 0.55];
    masses.limb(fork, mid, pr * 0.72, pr * 0.5, bark);
    masses.limb(mid, end, pr * 0.5, pr * 0.24, bark);
    const w = h * (top ? 0.17 : 0.13 + R() * 0.07);
    const count = 4 + Math.floor(R() * 4);
    for (let k = 0; k < count; k++) {
      const off = R() * Math.PI * 2;
      const d = k === 0 ? 0 : w * (0.45 + R() * 0.6);
      const s = w * (k === 0 ? 0.55 : 0.3 + R() * 0.2);
      const c: V3 = [end[0] + Math.cos(off) * d, end[1] + (R() - 0.3) * w * 0.3, end[2] + Math.sin(off) * d];
      masses.limb(end, [c[0], c[1] - s * 0.12, c[2]], pr * 0.2, pr * 0.08, bark);
      masses.pad(R, c, [s, s * (0.34 + R() * 0.14), s * (0.85 + R() * 0.3)], leaf.clone().offsetHSL((R() - 0.5) * 0.04, 0, (R() - 0.5) * 0.07));
    }
  }
  a.block(x, z, r0 * 1.2);
  masses.flush(a, name, g);
  return g;
}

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
export function paintOf(a: AtelierContext, name: string, outline: Ring, depth: number, color: string): THREE.Material {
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
  mat.side = THREE.DoubleSide;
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
 * Collects vertex-coloured geometry (needle pads, shrubs, rocks, masonry) and
 * emits it as one mesh per material kind, so a hillside of parts costs a few draws.
 */
export class Masses {
  private readonly soft: THREE.BufferGeometry[] = [];
  private readonly hard: THREE.BufferGeometry[] = [];

  /** Needle pad or shrub: displaced ball, lit above, cool and dark beneath. */
  pad(rand: () => number, c: V3, r: V3, leaf: THREE.Color, rough = 0.26): void {
    const base = new THREE.IcosahedronGeometry(1, 2);
    base.deleteAttribute('uv');
    base.deleteAttribute('normal');
    const geo = mergeVertices(base);
    base.dispose();
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    const seed = rand() * 97;
    const v = new THREE.Vector3();
    const t = new THREE.Color();
    const hsl = { h: 0, s: 0, l: 0 };
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const n = noise3(v.x * 1.9 + seed, v.y * 1.9, v.z * 1.9) * 0.65 + noise3(v.x * 4.3, v.y * 4.3 + seed, v.z * 4.3) * 0.35;
      const k = 1 + (n - 0.5) * 2 * rough;
      // flat underside, as the pads of a stone pine
      const yy = v.y < 0 ? v.y * 0.55 : v.y;
      pos.setXYZ(i, c[0] + v.x * r[0] * k, c[1] + yy * r[1] * k, c[2] + v.z * r[2] * k);
      const up = v.y * 0.5 + 0.5;
      t.copy(leaf).getHSL(hsl);
      t.setHSL(hsl.h - 0.07 * (up - 0.4) + (n - 0.5) * 0.05, Math.min(1, hsl.s * (0.8 + 0.4 * up)), Math.min(0.8, hsl.l * (0.45 + 0.95 * up + (n - 0.5) * 0.45)));
      col[i * 3] = t.r;
      col[i * 3 + 1] = t.g;
      col[i * 3 + 2] = t.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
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
    emit(this.soft, 'foliage', false);
    emit(this.hard, 'stone', true);
  }
}

/* ------------------------------------------------------------ stone pines */

export interface PineOptions {
  lean?: [number, number];
  leaf?: string;
  bark?: string;
  seed: number;
}

/**
 * A modelled stone pine: bent trunk, a fork of real boughs, and separate flat
 * needle pads carried on them at different heights. Stands on the terrain and
 * blocks its trunk.
 */
export function stonePine(a: AtelierContext, masses: Masses, name: string, x: number, z: number, h: number, o: PineOptions): THREE.Group {
  const g = a.group(name);
  const R = seeded(o.seed);
  const bark = o.bark ?? '#84705f';
  const leaf = new THREE.Color(o.leaf ?? '#4b7a3d');
  const y0 = a.ground(x, z);
  const lean = o.lean ?? [(R() - 0.5) * 0.16, (R() - 0.5) * 0.16];
  const r0 = 0.02 * h + 0.09;
  // trunk: four bent segments up to the fork
  const forkH = h * (0.52 + R() * 0.1);
  let prev: V3 = [x, y0 - 0.35, z];
  let pr = r0 * 1.25;
  const pts: V3[] = [];
  for (let i = 1; i <= 4; i++) {
    const t = i / 4;
    const p: V3 = [
      x + lean[0] * h * t + Math.sin(t * 3 + o.seed) * 0.02 * h,
      y0 + forkH * t,
      z + lean[1] * h * t + Math.cos(t * 2.3 + o.seed) * 0.02 * h,
    ];
    const r = r0 * (1 - 0.42 * t);
    a.limb(`${name}:trunk-${i}`, prev, p, pr, r, bark, g);
    a.ellipsoid(`${name}:knuckle-${i}`, p, [r, r, r], bark, g);
    prev = p;
    pr = r;
    pts.push(p);
  }
  // roots breaking the ground
  for (let i = 0; i < 3; i++) {
    const ang = R() * Math.PI * 2;
    const rx = x + Math.cos(ang) * r0 * 3.2;
    const rz = z + Math.sin(ang) * r0 * 3.2;
    a.limb(`${name}:root-${i + 1}`, [x, y0 + 0.35, z], [rx, a.ground(rx, rz) - 0.08, rz], r0 * 0.7, r0 * 0.25, bark, g);
  }
  // boughs and pads
  const fork = prev;
  const n = 3 + Math.floor(R() * 2);
  const a0 = R() * Math.PI * 2;
  for (let i = 0; i <= n; i++) {
    const top = i === n;
    const ang = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.5;
    const reach = top ? h * 0.05 : h * (0.17 + R() * 0.12);
    const rise = top ? h - forkH - h * 0.08 : (h - forkH) * (0.45 + R() * 0.4);
    const end: V3 = [fork[0] + Math.cos(ang) * reach, fork[1] + rise, fork[2] + Math.sin(ang) * reach];
    const mid: V3 = [
      fork[0] + Math.cos(ang) * reach * 0.6,
      fork[1] + rise * 0.45,
      fork[2] + Math.sin(ang) * reach * 0.6,
    ];
    a.limb(`${name}:bough-${i + 1}a`, fork, mid, pr * 0.72, pr * 0.5, bark, g);
    a.limb(`${name}:bough-${i + 1}b`, mid, end, pr * 0.5, pr * 0.22, bark, g);
    const w = h * (top ? 0.2 : 0.17 + R() * 0.07);
    masses.pad(R, [end[0], end[1] + w * 0.18, end[2]], [w, w * 0.42, w * (0.8 + R() * 0.3)], leaf);
    const off = R() * Math.PI * 2;
    masses.pad(R, [end[0] + Math.cos(off) * w * 0.7, end[1] + w * 0.05, end[2] + Math.sin(off) * w * 0.7], [w * 0.62, w * 0.3, w * 0.6], leaf.clone().offsetHSL(0.02, 0, -0.03));
  }
  a.block(x, z, r0 * 1.2);
  masses.flush(a, name, g);
  return g;
}

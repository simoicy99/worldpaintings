import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Modelling helpers of this scene. Every geometry returned here is indexed and
 * carries position and colour only, in world coordinates, so the parts of one
 * feature can be joined into a single mesh with `join` (which adds normals).
 */

function lattice(i: number, j: number, k: number): number {
  let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Smooth value noise in 0..1. */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const plane = (k: number) =>
    mix(mix(lattice(xi, yi, k), lattice(xi + 1, yi, k), sx), mix(lattice(xi, yi + 1, k), lattice(xi + 1, yi + 1, k), sx), sy);
  return mix(plane(zi), plane(zi + 1), sz);
}

/** Deterministic sequence in 0..1. */
export function sequence(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Joins parts into one geometry with smooth normals. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = parts.length === 1 ? parts[0].clone() : mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

export interface Bark {
  bark: THREE.Color;
  /** tint of the side turned to the light */
  light?: THREE.Color;
  /** irregularity of the girth, 0..0.4 */
  gnarl?: number;
  radial?: number;
  seed?: number;
}

/**
 * A round limb through the given points, tapering from r0 to r1, with an
 * uneven girth, furrowed colour and a lighter upper side. Closed at both ends.
 */
export function tube(points: THREE.Vector3[], r0: number, r1: number, paint: Bark): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const length = curve.getLength();
  const n = Math.max(3, Math.min(40, Math.ceil(length / Math.max(0.12, r0 * 1.1))));
  const radial = paint.radial ?? 8;
  const gnarl = paint.gnarl ?? 0.14;
  const seed = paint.seed ?? 1;
  const frames = curve.computeFrenetFrames(n, false);
  const pos: number[] = [];
  const col: number[] = [];
  const P = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    curve.getPointAt(t, P);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.85);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const dx = N.x * Math.cos(a) + B.x * Math.sin(a);
      const dy = N.y * Math.cos(a) + B.y * Math.sin(a);
      const dz = N.z * Math.cos(a) + B.z * Math.sin(a);
      const wx = P.x + dx * r;
      const wy = P.y + dy * r;
      const wz = P.z + dz * r;
      const lump = noise3(wx * 2.2 + seed, wy * 2.2, wz * 2.2) - 0.5;
      const ridge = noise3(wx * 8 + seed, wy * 2.4, wz * 8) - 0.5;
      const k = 1 + gnarl * (2 * lump + 0.5 * ridge);
      pos.push(P.x + dx * r * k, P.y + dy * r * k, P.z + dz * r * k);
      const furrow = noise3(wx * 13 + seed, wy * 2, wz * 13) - 0.5;
      const shade = (0.74 + 0.5 * (lump + 0.5)) * (dy < -0.2 ? 0.72 : 1) * (0.86 + 0.6 * Math.max(0, furrow + 0.1));
      c.copy(paint.bark).multiplyScalar(shade);
      if (paint.light && dy > 0.15) c.lerp(paint.light, Math.min(0.5, (dy - 0.15) * 0.6));
      col.push(c.r, c.g, c.b);
    }
  }
  const first = curve.getPointAt(0);
  const last = curve.getPointAt(1);
  const iFirst = pos.length / 3;
  pos.push(first.x, first.y, first.z, last.x, last.y, last.z);
  c.copy(paint.bark).multiplyScalar(0.7);
  col.push(c.r, c.g, c.b, c.r, c.g, c.b);
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      idx.push(a, b, a + radial, b, b + radial, a + radial);
    }
  }
  for (let j = 0; j < radial; j++) {
    const j1 = (j + 1) % radial;
    idx.push(iFirst, j1, j);
    idx.push(iFirst + 1, n * radial + j, n * radial + j1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

let ICO: THREE.BufferGeometry[] = [];
function ico(detail: number): THREE.BufferGeometry {
  if (!ICO[detail]) {
    const raw = new THREE.IcosahedronGeometry(1, detail);
    raw.deleteAttribute('uv');
    raw.deleteAttribute('normal');
    ICO[detail] = mergeVertices(raw);
    raw.dispose();
  }
  return ICO[detail];
}

export interface BlobPaint {
  /** shaded colour (undersides, hollows) */
  dark: THREE.Color;
  /** lit colour (tops, the side toward `sun`) */
  light: THREE.Color;
  sun?: THREE.Vector3;
  /** depth of the lumps, 0..0.5 */
  lump?: number;
  /** lumps per radius */
  freq?: number;
  detail?: number;
  /** flatten everything below this fraction of the radius (stones sit, mounds lie) */
  seat?: number;
  turn?: number;
}

/**
 * A lumpy rounded mass: a leaf mass of a crown, a boulder, a mound. The
 * colour runs from `dark` underneath and in the hollows to `light` on the
 * lumps turned toward the sun.
 */
export function blob(center: THREE.Vector3, radii: THREE.Vector3, seed: number, paint: BlobPaint): THREE.BufferGeometry {
  const src = ico(paint.detail ?? (Math.max(radii.x, radii.z) > 1.9 ? 3 : 2));
  const sp = src.getAttribute('position') as THREE.BufferAttribute;
  const pos = new Float32Array(sp.count * 3);
  const col = new Float32Array(sp.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  const sun = paint.sun ?? SUN;
  const lump = paint.lump ?? 0.3;
  const f = paint.freq ?? 1.9;
  const cs = Math.cos(paint.turn ?? 0);
  const sn = Math.sin(paint.turn ?? 0);
  for (let i = 0; i < sp.count; i++) {
    v.fromBufferAttribute(sp, i);
    const broad = noise3(v.x * f + seed * 1.7, v.y * f + 3.1, v.z * f + seed);
    const fine = noise3(v.x * f * 2.7 + seed, v.y * f * 2.7, v.z * f * 2.7 + 5);
    const lit = Math.max(0, v.dot(sun));
    const k = 1 - lump + lump * 2 * (0.7 * broad + 0.3 * fine);
    let x = v.x * k;
    let y = v.y * k;
    const z = v.z * k;
    if (paint.seat !== undefined && y < -paint.seat) y = -paint.seat;
    x *= radii.x;
    const zz = z * radii.z;
    pos[i * 3] = center.x + x * cs - zz * sn;
    pos[i * 3 + 1] = center.y + y * radii.y;
    pos[i * 3 + 2] = center.z + x * sn + zz * cs;
    const t = Math.min(1, Math.max(0, 0.02 + 0.7 * lit * lit + 0.9 * (broad - 0.5) + 0.35 * (fine - 0.5) + 0.18 * v.y));
    c.copy(paint.dark).lerp(paint.light, t);
    c.multiplyScalar(0.85 + 0.3 * fine);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(src.getIndex()!.clone());
  return g;
}

/** Direction toward the sun of the canvas: high on the left. */
export const SUN = new THREE.Vector3(-0.7, 0.72, 0.12).normalize();

/** A flat two-sided panel through the given corners (a hide flap, a drying strip). */
export function panel(corners: THREE.Vector3[], color: THREE.Color, shade = 0.75): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const n = corners.length;
  for (let side = 0; side < 2; side++) {
    const c = side ? color.clone().multiplyScalar(shade) : color;
    for (const p of corners) {
      pos.push(p.x, p.y, p.z);
      col.push(c.r, c.g, c.b);
    }
    for (let i = 1; i + 1 < n; i++) {
      if (side) idx.push(n, n + i + 1, n + i);
      else idx.push(0, i, i + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

export interface CoverSpec {
  /** centre of the floor circle; the ground line follows `ground` */
  centre: THREE.Vector3;
  radius: number;
  /** where the poles cross */
  apex: THREE.Vector3;
  ground: (x: number, z: number) => number;
  hide: THREE.Color;
  /** smoke-darkened top */
  smoke: THREE.Color;
  seed: number;
  /** azimuth of the door, radians (0 = +X) */
  door: number;
}

/**
 * The cover of a lodge: a slightly tilted cone of hide drawn between its
 * poles (shallow facets from pole to pole), open at the smoke hole, with a
 * hem that follows the ground and a doorway cut on its door side.
 */
export function lodgeCover(s: CoverSpec, poles: number): THREE.BufferGeometry {
  const radial = poles * 2;
  const rows = 9;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i <= rows; i++) {
    const t = i / rows; // 0 at the hem, 1 at the smoke hole
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const onPole = j % 2 === 0;
      const sag = onPole ? 1 : 0.955 + 0.02 * noise3(j * 1.3 + s.seed, t * 3, 0.5);
      const r = s.radius * (1 - t) * sag + 0.16 * t;
      const bx = s.centre.x + Math.cos(a) * s.radius * sag;
      const bz = s.centre.z - Math.sin(a) * s.radius * sag;
      const by = s.ground(bx, bz) - 0.03;
      const x = s.centre.x + (s.apex.x - s.centre.x) * t + Math.cos(a) * r;
      const z = s.centre.z + (s.apex.z - s.centre.z) * t - Math.sin(a) * r;
      let y = by + (s.apex.y - 0.25 - by) * t;
      // doorway: the hem lifts over an oval opening
      const da = Math.atan2(Math.sin(a - s.door), Math.cos(a - s.door));
      const inDoor = Math.abs(da) < 0.3;
      if (inDoor && t < 0.001) y += 0.02;
      pos.push(x, y, z);
      const n1 = noise3(x * 1.4 + s.seed, y * 1.1, z * 1.4);
      c.copy(s.hide).lerp(s.smoke, Math.pow(t, 1.6) * 0.95);
      c.multiplyScalar(0.8 + 0.4 * n1);
      if (inDoor && t > 0.02 && t < 0.3) c.multiplyScalar(0.25); // the dark of the doorway
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      idx.push(a, b, a + radial, b, b + radial, a + radial);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Marks the vertices that face `eye` and satisfy `seen` (their paint flag for the relief material). */
export function flagToward(g: THREE.BufferGeometry, eye: THREE.Vector3, seen: (p: THREE.Vector3) => boolean, all = false): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const flags = new Float32Array(pos.count);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const e = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    flags[i] = (all || n.dot(e.subVectors(eye, p)) > 0) && seen(p) ? 1 : 0;
  }
  g.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
}

/** Even-odd test of (u, v) against a traced ring, and the distance to its edge. */
export function insideRing(ring: ReadonlyArray<[number, number]>, u: number, v: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ui, vi] = ring[i];
    const [uj, vj] = ring[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c;
  }
  return c;
}

/** Distance from (u, v) to the ring, with v scaled by `aspect` so the result is in units of u. */
export function edgeDistance(ring: ReadonlyArray<[number, number]>, u: number, v: number, aspect: number): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0];
    const ay = ring[j][1] / aspect;
    const dx = ring[i][0] - ax;
    const dy = ring[i][1] / aspect - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * dx + (v / aspect - ay) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + dx * t - u, ay + dy * t - v / aspect));
  }
  return best;
}

export function centroid(ring: ReadonlyArray<[number, number]>): [number, number] {
  let u = 0;
  let v = 0;
  for (const p of ring) {
    u += p[0];
    v += p[1];
  }
  return [u / ring.length, v / ring.length];
}

/**
 * Split granite: a lump shaved by a few planes so it keeps flat, hard faces
 * (returned non-indexed, so the faces stay crisp), seated in the ground, buff
 * on its lit faces, lichen and turf on top.
 */
export function rock(
  center: THREE.Vector3,
  radii: THREE.Vector3,
  seed: number,
  paint: { base: THREE.Color; light: THREE.Color; moss: THREE.Color; mossy?: number; turn?: number; seat?: number },
): THREE.BufferGeometry {
  const src = ico(2);
  const sp = src.getAttribute('position') as THREE.BufferAttribute;
  const rand = sequence(seed * 7 + 3);
  const cuts: Array<{ n: THREE.Vector3; d: number }> = [];
  for (let i = 0; i < 7; i++) {
    const n = new THREE.Vector3(rand() - 0.5, rand() * 1.1 - 0.25, rand() - 0.5).normalize();
    cuts.push({ n, d: 0.5 + rand() * 0.3 });
  }
  const pts: THREE.Vector3[] = [];
  const v = new THREE.Vector3();
  const cs = Math.cos(paint.turn ?? seed);
  const sn = Math.sin(paint.turn ?? seed);
  const seat = paint.seat ?? 0.4;
  for (let i = 0; i < sp.count; i++) {
    v.fromBufferAttribute(sp, i);
    const broad = noise3(v.x * 1.2 + seed, v.y * 1.2 + 7, v.z * 1.2);
    v.multiplyScalar(0.8 + 0.4 * broad);
    for (const cut of cuts) {
      const over = v.dot(cut.n) - cut.d;
      if (over > 0) v.addScaledVector(cut.n, -over * 0.92);
    }
    const x = v.x * radii.x;
    const y = Math.max(v.y, -seat) * radii.y;
    const z = v.z * radii.z;
    pts.push(new THREE.Vector3(center.x + x * cs - z * sn, center.y + y, center.z + x * sn + z * cs));
  }
  const index = src.getIndex()!;
  const pos: number[] = [];
  const col: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  const mossy = paint.mossy ?? 0.5;
  for (let i = 0; i < index.count; i += 3) {
    const p0 = pts[index.getX(i)];
    const p1 = pts[index.getX(i + 1)];
    const p2 = pts[index.getX(i + 2)];
    n.crossVectors(a.subVectors(p1, p0), b.subVectors(p2, p0)).normalize();
    const lit = Math.max(0, n.dot(SUN));
    for (const p of [p0, p1, p2]) {
      const fine = noise3(p.x * 3.1 + seed, p.y * 3.1, p.z * 3.1);
      const grit = noise3(p.x * 9 + seed, p.y * 9, p.z * 9);
      c.copy(paint.base).lerp(paint.light, Math.min(1, 0.15 + 0.75 * lit)).multiplyScalar(0.72 + 0.34 * fine + 0.2 * grit);
      const up = n.y * 0.7 + (p.y - center.y) / Math.max(0.05, radii.y) * 0.3;
      c.lerp(paint.moss, Math.min(1, Math.max(0, (up - 0.45) * 2.2)) * mossy * (0.4 + 0.9 * fine));
      pos.push(p.x, p.y, p.z);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/**
 * Leaf sprays over the surface of a crown mass: small two-sided leaf-shaped
 * cards standing out from it in all directions, lit toward the sun and dark
 * below, so the mass has a broken, leafy edge from every side. Non-indexed,
 * with its own normals; draw two-sided.
 */
export function leafSprays(
  masses: Array<{ c: THREE.Vector3; r: number }>,
  perMass: number,
  seed: number,
  paint: { dark: THREE.Color; light: THREE.Color },
  size = 0.42,
): THREE.BufferGeometry {
  const rand = sequence(seed * 29 + 11);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const d = new THREE.Vector3();
  const t1 = new THREE.Vector3();
  const t2 = new THREE.Vector3();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  for (const m of masses) {
    for (let i = 0; i < perMass; i++) {
      const th = rand() * Math.PI * 2;
      const y = rand() * 1.7 - 0.7;
      const rr = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y)));
      d.set(Math.cos(th) * rr, Math.max(-1, Math.min(1, y)), Math.sin(th) * rr).normalize();
      const out = m.r * (0.78 + rand() * 0.34);
      const px = m.c.x + d.x * out;
      const py = m.c.y + d.y * out * 0.8;
      const pz = m.c.z + d.z * out;
      // a leaf-shaped card: lying roughly on the surface, tipped outward and down a little
      t1.crossVectors(d, up);
      if (t1.lengthSq() < 1e-4) t1.set(1, 0, 0);
      t1.normalize();
      t2.crossVectors(d, t1).normalize();
      const turn = rand() * Math.PI;
      const s = size * (0.6 + rand() * 0.9) * Math.min(1.6, Math.max(0.6, m.r / 2));
      const ax = (t1.x * Math.cos(turn) + t2.x * Math.sin(turn)) * s + d.x * s * 0.35;
      const ay = (t1.y * Math.cos(turn) + t2.y * Math.sin(turn)) * s + d.y * s * 0.35 - s * 0.15;
      const az = (t1.z * Math.cos(turn) + t2.z * Math.sin(turn)) * s + d.z * s * 0.35;
      const bx = (-t1.x * Math.sin(turn) + t2.x * Math.cos(turn)) * s * 0.55;
      const by = (-t1.y * Math.sin(turn) + t2.y * Math.cos(turn)) * s * 0.55;
      const bz = (-t1.z * Math.sin(turn) + t2.z * Math.cos(turn)) * s * 0.55;
      const lit = Math.max(0, d.dot(SUN));
      const t = Math.min(1, Math.max(0, 0.08 + 0.75 * lit * lit + 0.3 * (rand() - 0.4) + 0.12 * d.y));
      c.copy(paint.dark).lerp(paint.light, t).multiplyScalar(0.8 + rand() * 0.45);
      const quad = [
        [px - ax, py - ay, pz - az],
        [px + bx, py + by, pz + bz],
        [px + ax * 1.2, py + ay * 1.2, pz + az * 1.2],
        [px - bx, py - by, pz - bz],
      ];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(quad[k][0], quad[k][1], quad[k][2]);
        nor.push(d.x * 0.7, d.y * 0.7 + 0.3, d.z * 0.7);
        col.push(c.r * (k === 2 ? 1.15 : 1), c.g * (k === 2 ? 1.15 : 1), c.b * (k === 2 ? 1.1 : 1));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

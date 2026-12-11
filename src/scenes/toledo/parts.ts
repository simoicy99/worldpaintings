import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Ring } from './traces';

/**
 * Geometry for the Toledo world. Every part is a non-indexed buffer carrying
 * position, normal, a vertex colour and `aPaint` (1 where the face shows the
 * painter's canvas through the kit's relief material), so parts of one object
 * merge into a single mesh.
 */

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const C = (hex: string) => new THREE.Color(hex);

export function sequence(seed: number): () => number {
  let s = (Math.imul(seed + 0x9e37, 2654435761) >>> 0) || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

const h3 = (x: number, y: number, z: number) => {
  const s = Math.sin(x * 127.1 + y * 269.5 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** smooth value noise in 3D, 0..1 */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => h3(xi + dx, yi + dy, zi + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}
export const fbm = (x: number, y: number, z: number) => 0.55 * noise3(x, y, z) + 0.3 * noise3(x * 2.1, y * 2.1, z * 2.1) + 0.15 * noise3(x * 4.3, y * 4.3, z * 4.3);

/** non-indexed, position + normal + colour + aPaint only */
export function prep(g: THREE.BufferGeometry, color?: THREE.Color): THREE.BufferGeometry {
  const h = g.index ? g.toNonIndexed() : g;
  if (h !== g) g.dispose();
  for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'color', 'aPaint'].includes(k)) h.deleteAttribute(k);
  h.clearGroups();
  if (!h.getAttribute('normal')) h.computeVertexNormals();
  const n = h.getAttribute('position').count;
  if (!h.getAttribute('color')) {
    const c = new Float32Array(n * 3);
    const col = color ?? new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3);
    h.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  if (!h.getAttribute('aPaint')) h.setAttribute('aPaint', new THREE.BufferAttribute(new Float32Array(n), 1));
  return h;
}

export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts.map((p) => prep(p)), false);
  for (const p of parts) p.dispose();
  if (!g) throw new Error('toledo: could not merge parts');
  g.computeBoundingSphere();
  return g;
}

/** colour every vertex by a function of its position and normal */
export function paintVerts(g: THREE.BufferGeometry, f: (p: THREE.Vector3, n: THREE.Vector3) => THREE.Color): THREE.BufferGeometry {
  const h = prep(g);
  const pos = h.getAttribute('position');
  const nor = h.getAttribute('normal');
  const col = h.getAttribute('color');
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    const c = f(p, n);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  return h;
}

/** point in polygon (u, v) or within `pad` of its rim */
export function inRing(ring: Ring, u: number, v: number, pad = 0): boolean {
  let inside = false;
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
    if (pad > 0) {
      const ex = xi - xj;
      const ey = yi - yj;
      const t = Math.max(0, Math.min(1, ((u - xj) * ex + (v - yj) * ey) / (ex * ex + ey * ey || 1)));
      best = Math.min(best, Math.hypot(xj + ex * t - u, yj + ey * t - v));
    }
  }
  return inside || best < pad;
}

/**
 * Flags faces that look toward the painter's eye and fall inside `ring` (from
 * the eye) to carry the canvas. Others keep their lit side paint.
 */
export function flagPaint(
  g: THREE.BufferGeometry,
  eye: THREE.Vector3,
  project: (p: THREE.Vector3) => { u: number; v: number } | null,
  ring: Ring | null,
  pad = 0.003,
  all = false,
): THREE.BufferGeometry {
  const h = prep(g);
  const pos = h.getAttribute('position');
  const ap = h.getAttribute('aPaint');
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const e = new THREE.Vector3();
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(e.subVectors(a, b));
    const centre = a.clone().add(b).add(c).divideScalar(3);
    const facing = all || n.dot(e.subVectors(eye, centre)) > 0;
    for (const k of [0, 1, 2]) {
      const p = k === 0 ? a : k === 1 ? b : c;
      let on = 0;
      if (facing) {
        const q = project(p);
        if (q && q.u > -0.01 && q.u < 1.01 && q.v > -0.01 && q.v < 1.01 && (!ring || inRing(ring, q.u, q.v, pad))) on = 1;
      }
      ap.setX(i + k, on);
    }
  }
  ap.needsUpdate = true;
  return h;
}

/**
 * A traced outline laid on the plane at forward `depth` (the painter's view of
 * it is exact), extruded `thickness` metres away from him. `drop` lowers chosen
 * outline points (feet carried down into the hillside below the painted edge).
 */
export function extrudeTrace(
  pixel: (u: number, v: number, d: number) => THREE.Vector3,
  ring: Ring,
  depth: number,
  thickness: number,
  drop: (i: number) => number = () => 0,
): THREE.BufferGeometry {
  const pts = ring.map(([u, v], i) => {
    const p = pixel(u, v, depth);
    return new THREE.Vector2(p.x, p.y - drop(i));
  });
  const shape = new THREE.Shape(pts);
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, steps: Math.max(1, Math.round(thickness / 4)) });
  g.translate(0, 0, -depth - thickness);
  return g;
}

/** lumpy closed stone; `seat` flattens its underside into the ground; `yaw` turns it after scaling (wall stones) */
export function rock(
  c: THREE.Vector3,
  r: THREE.Vector3,
  seed: number,
  o: { base: THREE.Color; light: THREE.Color; moss?: THREE.Color; mossy?: number; seat?: number; turn?: number; detail?: number; yaw?: number; block?: number; weather?: number },
): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, o.detail ?? 4);
  // weathered limestone: a few joint planes shear the mass into facets, then bedding grooves
  const wth = o.weather ?? 0;
  const cuts: Array<[THREE.Vector3, number]> = [];
  if (wth > 0) {
    const rnd = sequence(seed * 31 + 7);
    for (let i = 0; i < 6; i++) {
      const n = new THREE.Vector3(rnd() * 2 - 1, (rnd() * 2 - 1) * (i < 2 ? 0.25 : 1), rnd() * 2 - 1).normalize();
      if (i === 0) n.set(0, 1, 0);
      cuts.push([n, (i === 0 ? 0.55 : 0.62) + rnd() * 0.3]);
    }
  }
  const pos = g.getAttribute('position');
  const p = new THREE.Vector3();
  const s = seed * 0.73;
  const seat = o.seat ?? 0.35;
  const blk = o.block ?? 0.25;
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    // squared-off mass (block > 0 tends toward a dressed stone), broad lumps, then cracks and grain
    const cube = Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
    let k = 1 + blk * (1 / Math.max(0.58, cube) - 1);
    k *= 0.84 + 0.3 * fbm(p.x * 1.2 + s, p.y * 1.2, p.z * 1.2 - s);
    k += 0.07 * (noise3(p.x * 4.5 + s, p.y * 4.5, p.z * 4.5) - 0.5) + 0.03 * (noise3(p.x * 11 - s, p.y * 11, p.z * 11) - 0.5);
    const crack = noise3(p.x * 3 + s * 2, p.y * 7, p.z * 3);
    if (crack > 0.78) k -= (crack - 0.78) * 0.35;
    p.multiplyScalar(k);
    if (wth > 0) {
      for (const [n, d] of cuts) {
        const t = p.dot(n) - d;
        if (t > 0) p.addScaledVector(n, -t * wth);
      }
      const bed = noise3(p.x * 1.5 + s, p.y * 6.5, p.z * 1.5);
      p.multiplyScalar(1 - 0.06 * wth * Math.max(0, Math.sin(p.y * 13 + bed * 4)));
    }
    if (p.y < -seat) p.y = -seat - (p.y + seat) * 0.15;
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.rotateY(o.turn ?? seed * 1.37);
  g.scale(r.x, r.y, r.z);
  if (o.yaw) g.rotateY(o.yaw);
  g.translate(c.x, c.y, c.z);
  g.computeVertexNormals();
  const tmp = new THREE.Color();
  const dark = o.base.clone().multiplyScalar(0.55);
  return paintVerts(g, (q, n) => {
    const grain = fbm(q.x * 1.3 + s, q.y * 2.1, q.z * 1.3);
    tmp.copy(o.base).lerp(o.light, Math.max(0, Math.min(1, 0.1 + 0.75 * grain + 0.3 * n.y)));
    // wet streaks running down the faces, dark seams in the cracks
    const streak = noise3(q.x * 4.1 + s, q.y * 0.5, q.z * 4.1);
    tmp.multiplyScalar(0.72 + 0.45 * streak);
    const seam = noise3((q.x - c.x) / r.x * 3 + s * 2, (q.y - c.y) / r.y * 7, (q.z - c.z) / r.z * 3);
    if (seam > 0.74) tmp.lerp(dark, Math.min(1, (seam - 0.74) * 4));
    if (o.moss && n.y > 0.25) tmp.lerp(o.moss, Math.min(0.9, (n.y - 0.25) * 1.5 * (o.mossy ?? 0.6) * (0.3 + noise3(q.x * 2.2, q.y * 2.2 + s, q.z * 2.2) * 1.2)));
    return tmp.clone();
  });
}

/** clumped leaf mass: a lumpy ball shaded dark below and inside, lit on top */
export function leafMass(c: THREE.Vector3, r: THREE.Vector3, seed: number, dark: THREE.Color, light: THREE.Color, sun = V(-0.45, 0.75, 0.45).normalize()): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.getAttribute('position');
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const k = 0.72 + 0.5 * noise3(p.x * 2.4 + seed, p.y * 2.4, p.z * 2.4 - seed);
    p.multiplyScalar(k);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  g.scale(r.x, r.y, r.z);
  g.translate(c.x, c.y, c.z);
  g.computeVertexNormals();
  const tmp = new THREE.Color();
  return paintVerts(g, (q, n) => {
    const l = Math.max(0, n.dot(sun)) * 0.75 + 0.25 * noise3(q.x * 1.9 + seed, q.y * 1.9, q.z * 1.9);
    return tmp.copy(dark).lerp(light, Math.min(1, l)).clone();
  });
}

/** tapered round limb along a smooth curve through `pts` */
export function tube(pts: THREE.Vector3[], r0: number, r1: number, color: THREE.Color, light: THREE.Color, radial = 8, gnarl = 0.15, seed = 1): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const len = curve.getLength();
  const segs = Math.max(2, Math.ceil(len / 0.25));
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [];
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * t;
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const rr = r * (1 + gnarl * (noise3(t * len * 1.3 + seed, k * 0.9, seed) - 0.5) * 2);
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(ang)).add(frames.binormals[i].clone().multiplyScalar(Math.sin(ang)));
      ring.push(c.clone().addScaledVector(n, rr));
    }
    rings.push(ring);
  }
  for (let i = 0; i < segs; i++) {
    for (let k = 0; k < radial; k++) {
      const k1 = (k + 1) % radial;
      const a = rings[i][k];
      const b = rings[i + 1][k];
      const c = rings[i + 1][k1];
      const d = rings[i][k1];
      // wound outward (counter-clockwise seen from outside)
      pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z, a.x, a.y, a.z, d.x, d.y, d.z, c.x, c.y, c.z);
    }
  }
  // cap the thin end
  const end = curve.getPointAt(1);
  const last = rings[segs];
  for (let k = 0; k < radial; k++) {
    const a = last[k];
    const b = last[(k + 1) % radial];
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, end.x, end.y, end.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const tmp = new THREE.Color();
  return paintVerts(g, (q, n) => tmp.copy(color).lerp(light, Math.max(0, Math.min(1, 0.25 + 0.5 * n.y + 0.4 * (noise3(q.x * 4, q.y * 9, q.z * 4) - 0.5)))).clone());
}

/** a cypress: a dark flame of foliage, ribbed and torn at the edges, on a short trunk */
export function cypress(base: THREE.Vector3, h: number, w: number, seed: number): THREE.BufferGeometry[] {
  const prof: THREE.Vector2[] = [];
  const N = 22;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = w * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.06 + 0.04)), 0.8) * (1 - 0.55 * t) + 0.02;
    prof.push(new THREE.Vector2(Math.max(0.02, r), 0.6 + t * (h - 0.6)));
  }
  const g = new THREE.LatheGeometry(prof, 14);
  const pos = g.getAttribute('position');
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const ang = Math.atan2(p.z, p.x);
    const k = 0.78 + 0.45 * noise3(Math.cos(ang) * 1.5 + seed, p.y * 0.9, Math.sin(ang) * 1.5) + 0.1 * Math.sin(ang * 5 + p.y * 2.3);
    pos.setXYZ(i, p.x * k, p.y, p.z * k);
  }
  g.translate(base.x, base.y, base.z);
  g.computeVertexNormals();
  const dark = C('#152016');
  const lit = C('#3f5232');
  const tmp = new THREE.Color();
  const crown = paintVerts(g, (q, n) => tmp.copy(dark).lerp(lit, Math.max(0, Math.min(1, 0.15 + 0.55 * Math.max(0, n.x * -0.5 + n.z * 0.5 + n.y * 0.6) + 0.3 * (noise3(q.x * 2, q.y * 3, q.z * 2) - 0.3)))).clone());
  const trunk = tube([base.clone().add(V(0, -0.3, 0)), base.clone().add(V(0.05, 0.9, 0.02)), base.clone().add(V(0, 2.2, 0))], 0.16, 0.09, C('#2a2219'), C('#5a4a38'), 7, 0.2, seed);
  // tufted sprays all over the flame, darker inside, catching the storm light on their tops
  const tufts: THREE.BufferGeometry[] = [];
  const rand = sequence(seed * 31 + 7);
  for (let i = 0; i < 70; i++) {
    const t = 0.04 + rand() * 0.9;
    const pr = prof[Math.min(N, Math.round(t * N))];
    const ang = rand() * Math.PI * 2;
    const rr = pr.x * (0.75 + rand() * 0.2);
    const c = V(base.x + Math.cos(ang) * rr, base.y + pr.y, base.z + Math.sin(ang) * rr);
    const sz = Math.max(0.18, pr.x * (0.35 + rand() * 0.2));
    tufts.push(leafMass(c, V(sz, sz * 1.5, sz), seed * 100 + i, C('#121c13'), C('#4b6038')));
  }
  return [crown, trunk, ...tufts];
}

/** blade tufts for instancing: one tuft of thin bent blades */
export function tuftGeometry(seed: number, blades = 12): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const rb = sequence(seed);
  for (let i = 0; i < blades; i++) {
    const ang = rb() * Math.PI * 2;
    const lean = 0.15 + rb() * 0.4;
    const w = 0.014 + rb() * 0.016;
    const hgt = 0.5 + rb() * 0.55;
    const bx = (rb() - 0.5) * 0.3;
    const bz = (rb() - 0.5) * 0.3;
    const px = -Math.sin(ang) * w;
    const pz = Math.cos(ang) * w;
    const mx = bx + Math.cos(ang) * lean * 0.45;
    const mz = bz + Math.sin(ang) * lean * 0.45;
    const tx = bx + Math.cos(ang) * lean;
    const tz = bz + Math.sin(ang) * lean;
    // two segments, the upper bending over
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, mx + px * 0.7, hgt * 0.6, mz + pz * 0.7);
    pos.push(bx - px, 0, bz - pz, mx + px * 0.7, hgt * 0.6, mz + pz * 0.7, mx - px * 0.7, hgt * 0.6, mz - pz * 0.7);
    pos.push(mx - px * 0.7, hgt * 0.6, mz - pz * 0.7, mx + px * 0.7, hgt * 0.6, mz + pz * 0.7, tx, hgt * 0.9, tz);
    col.push(0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 0.95, 0.95, 0.9, 0.55, 0.55, 0.55, 0.95, 0.95, 0.9, 0.95, 0.95, 0.9, 0.95, 0.95, 0.9, 0.95, 0.95, 0.9, 1.3, 1.3, 1.1);
    for (let k = 0; k < 9; k++) nor.push(Math.cos(ang) * 0.25, 0.94, Math.sin(ang) * 0.25);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

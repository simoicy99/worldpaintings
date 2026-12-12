import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Modelling helpers of the Oxbow scene: gnarled limbs, granite, step slabs,
 * leaf sprays, canopy masses, whole oaks and hemlocks, shrubs and ferns.
 * Every geometry returned here is non-indexed with position, normal and
 * colour, so parts are joined into one mesh per feature with `join`.
 */

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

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

/** Turns an indexed geometry with a colour attribute into the joinable form. */
function finish(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.computeVertexNormals();
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  out.deleteAttribute('uv');
  return out;
}

export interface Bark {
  bark: THREE.Color;
  /** tint of the upper side (moss, lichen or light) */
  moss?: THREE.Color;
  /** irregularity of the girth, 0..0.4 */
  gnarl?: number;
  radial?: number;
  seed?: number;
}

/** A round limb through the points, tapering from r0 to r1, lumpy, dark below and tinted above. */
export function limb(points: THREE.Vector3[], r0: number, r1: number, paint: Bark): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const length = curve.getLength();
  const n = Math.max(3, Math.min(40, Math.ceil(length / Math.max(0.1, r0 * 1.1))));
  const radial = paint.radial ?? 8;
  const gnarl = paint.gnarl ?? 0.16;
  const seed = paint.seed ?? 1;
  const frames = curve.computeFrenetFrames(n, false);
  const pos: number[] = [];
  const col: number[] = [];
  const axis: number[] = [];
  const P = V(0, 0, 0);
  const A = V(0, 1, 0);
  const c = new THREE.Color();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, A);
    const r = r0 + (r1 - r0) * Math.pow(t, 0.85);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const dx = N.x * Math.cos(a) + B.x * Math.sin(a);
      const dy = N.y * Math.cos(a) + B.y * Math.sin(a);
      const dz = N.z * Math.cos(a) + B.z * Math.sin(a);
      const lump = noise3((P.x + dx * r) * 2.6 + seed, (P.y + dy * r) * 2.6, (P.z + dz * r) * 2.6) - 0.5;
      const ridge = noise3((P.x + dx * r) * 9 + seed, P.y * 3, (P.z + dz * r) * 9) - 0.5;
      const k = 1 + gnarl * (2 * lump + 0.5 * ridge);
      pos.push(P.x + dx * r * k, P.y + dy * r * k, P.z + dz * r * k);
      c.copy(paint.bark).multiplyScalar((0.72 + 0.5 * (lump + 0.5)) * (dy < -0.2 ? 0.7 : 1) * (0.9 + 0.4 * ridge));
      if (paint.moss && dy > 0.15) c.lerp(paint.moss, Math.min(0.8, (dy - 0.15) * (1 + lump)));
      col.push(c.r, c.g, c.b);
      axis.push(A.x, A.y, A.z);
    }
  }
  const iFirst = pos.length / 3;
  const first = curve.getPointAt(0);
  const last = curve.getPointAt(1);
  c.copy(paint.bark).multiplyScalar(0.7);
  pos.push(first.x, first.y, first.z, last.x, last.y, last.z);
  col.push(c.r, c.g, c.b, c.r, c.g, c.b);
  const a0 = curve.getTangentAt(0);
  const a1 = curve.getTangentAt(1);
  axis.push(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z);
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
    idx.push(iFirst, j1, j, iFirst + 1, n * radial + j, n * radial + j1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // the limb's own direction, for bark pigment laid along the grain (bark.ts)
  g.setAttribute('axis', new THREE.Float32BufferAttribute(axis, 3));
  g.setIndex(idx);
  return finish(g);
}

/** Weathered granite: lumpy, with split faces, a seated base and moss on top. */
export function stone(
  center: THREE.Vector3,
  radii: THREE.Vector3,
  seed: number,
  base: THREE.Color,
  moss: THREE.Color,
  mossy = 0.5,
  turn = 0,
  detail = 3,
): THREE.BufferGeometry {
  const rawGeo = new THREE.IcosahedronGeometry(1, detail);
  rawGeo.deleteAttribute('uv');
  rawGeo.deleteAttribute('normal');
  const g = mergeVertices(rawGeo);
  rawGeo.dispose();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = V(0, 0, 0);
  const c = new THREE.Color();
  const cs = Math.cos(turn);
  const sn = Math.sin(turn);
  const rand = sequence(seed * 7 + 3);
  const cuts: Array<{ n: THREE.Vector3; d: number }> = [];
  for (let i = 0; i < 4; i++) cuts.push({ n: V(rand() - 0.5, rand() * 0.9 - 0.2, rand() - 0.5).normalize(), d: 0.62 + rand() * 0.22 });
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const broad = noise3(v.x * 1.3 + seed, v.y * 1.3 + 7, v.z * 1.3);
    const fine = noise3(v.x * 4.3 + seed, v.y * 4.3, v.z * 4.3 + 3);
    const up0 = v.y;
    v.multiplyScalar(0.74 + 0.4 * broad + 0.1 * fine);
    let split = 0;
    for (const cut of cuts) {
      const over = v.dot(cut.n) - cut.d;
      if (over > 0) {
        v.addScaledVector(cut.n, -over * 0.9);
        split = 1;
      }
    }
    const x = v.x * radii.x;
    const y = Math.max(v.y, -0.5) * radii.y;
    const z = v.z * radii.z;
    pos.setXYZ(i, center.x + x * cs - z * sn, center.y + y, center.z + x * sn + z * cs);
    const m = mossy * Math.min(1, Math.max(0, (up0 + (fine - 0.5) * 0.6 - 0.25) / 0.4));
    c.copy(base).multiplyScalar(0.62 + 0.55 * fine + 0.14 * split);
    c.lerp(moss, m * (0.5 + 0.5 * broad));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return finish(g);
}

/**
 * A split granite slab: level top at `top`, worn irregular edges, moss creeping
 * in from the rim. `w` across, `d` along, `t` thick, turned by `turn` about Y.
 */
export function slab(
  x: number,
  top: number,
  z: number,
  w: number,
  d: number,
  t: number,
  turn: number,
  seed: number,
  base: THREE.Color,
  moss: THREE.Color,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, t, d, 6, 1, 5);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g);
  g.dispose();
  const pos = m.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const cs = Math.cos(turn);
  const sn = Math.sin(turn);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let px = pos.getX(i);
    let py = pos.getY(i);
    let pz = pos.getZ(i);
    const ex = Math.abs(px) / (w / 2);
    const ez = Math.abs(pz) / (d / 2);
    const edge = Math.max(ex, ez);
    const n1 = noise3(px * 1.9 + seed, 3.1, pz * 1.9);
    const n2 = noise3(px * 6 + seed, 9.3, pz * 6);
    if (edge > 0.98) {
      // chew the outline
      const k = 1 - 0.16 * n1 - (py < 0 ? 0.08 : 0);
      if (ex > 0.98) px *= k;
      if (ez > 0.98) pz *= k;
      if (py > 0) py -= 0.05 * n2;
    } else if (py > 0) {
      py += (n2 - 0.5) * 0.025;
    }
    pos.setXYZ(i, x + px * cs + pz * sn, top - t / 2 + py, z - px * sn + pz * cs);
    c.copy(base).multiplyScalar(0.7 + 0.45 * n2 + (py > 0 ? 0.12 : -0.12));
    if (py > 0) c.lerp(moss, Math.min(0.85, Math.max(0, edge - 0.45) * 1.5 * (0.4 + n1)));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return finish(m);
}

/** Small leaves scattered through an ellipsoid (two-sided kites). */
export function leafCloud(
  center: THREE.Vector3,
  radii: THREE.Vector3,
  count: number,
  seed: number,
  tint: THREE.Color,
  size = 0.07,
  warm?: THREE.Color,
): THREE.BufferGeometry {
  const rand = sequence(seed * 13 + 1);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  const a = V(0, 0, 0);
  const b = V(0, 0, 0);
  for (let i = 0; i < count; i++) {
    const r = Math.cbrt(rand());
    const th = rand() * Math.PI * 2;
    const ph = Math.acos(2 * rand() - 1);
    const ox = r * Math.sin(ph) * Math.cos(th);
    const oy = r * Math.cos(ph);
    const oz = r * Math.sin(ph) * Math.sin(th);
    const px = center.x + ox * radii.x;
    const py = center.y + oy * radii.y;
    const pz = center.z + oz * radii.z;
    const s = size * (0.7 + rand() * 0.7);
    a.set(rand() - 0.5, (rand() - 0.5) * 0.7, rand() - 0.5).normalize().multiplyScalar(s);
    b.set(rand() - 0.5, (rand() - 0.5) * 0.7, rand() - 0.5).normalize().multiplyScalar(s * 0.55);
    const quad = [
      [px - a.x, py - a.y, pz - a.z],
      [px + b.x, py + b.y, pz + b.z],
      [px + a.x * 1.4, py + a.y * 1.4, pz + a.z * 1.4],
      [px - b.x, py - b.y, pz - b.z],
    ];
    // outer, upper leaves catch the light
    const lit = 0.5 + 0.35 * Math.max(0, oy) + 0.3 * r * rand();
    c.copy(tint).multiplyScalar(0.45 + lit * 0.8);
    if (warm && rand() < 0.22) c.lerp(warm, 0.3 + rand() * 0.5);
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(quad[k][0], quad[k][1], quad[k][2]);
      nor.push(ox * 0.6, 0.55 + oy * 0.4, oz * 0.6);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Shaded inner mass of a canopy: a lumpy closed ellipsoid, dark below and inside. */
export function mass(center: THREE.Vector3, radii: THREE.Vector3, seed: number, tint: THREE.Color, detail = 2): THREE.BufferGeometry {
  const rawGeo = new THREE.IcosahedronGeometry(1, detail);
  rawGeo.deleteAttribute('uv');
  rawGeo.deleteAttribute('normal');
  const g = mergeVertices(rawGeo);
  rawGeo.dispose();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = V(0, 0, 0);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n1 = noise3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7 + seed * 0.3);
    const n2 = noise3(v.x * 4.5 + seed, v.y * 4.5, v.z * 4.5);
    const up = v.y;
    v.multiplyScalar(0.6 + 0.45 * n1 + 0.34 * n2);
    pos.setXYZ(i, center.x + v.x * radii.x, center.y + v.y * radii.y, center.z + v.z * radii.z);
    c.copy(tint).multiplyScalar(0.3 + 0.35 * Math.max(0, up) + 0.6 * n2 * n1);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return finish(g);
}

export interface TreeParts {
  wood: THREE.BufferGeometry[];
  leaves: THREE.BufferGeometry[];
}

export interface OakSpec {
  foot: THREE.Vector3;
  height: number;
  seed: number;
  bark: THREE.Color;
  moss: THREE.Color;
  leaf: THREE.Color;
  /** lean of the stem, metres at the top (x, z) */
  lean?: [number, number];
  /** sunlit leaf tint mixed into some leaves */
  warm?: THREE.Color;
  /** fraction of leaf cards kept (thinner crowns for storm-beaten trees) */
  fullness?: number;
  /** shaded inner masses in the crown (off for saplings) */
  core?: boolean;
}

/**
 * An old oak: crooked stem, five or six heavy limbs each forking once, and a
 * crown made of joined leaf masses, so neighbouring trees close a canopy.
 */
export function oak(s: OakSpec): TreeParts {
  const rand = sequence(s.seed * 97 + 11);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const h = s.height;
  const girth = 0.035 * h + 0.06;
  const lean = s.lean ?? [(rand() - 0.5) * 0.12 * h, (rand() - 0.5) * 0.12 * h];
  const full = s.fullness ?? 1;
  const at = (t: number) =>
    V(
      s.foot.x + lean[0] * t * t + (noise3(s.seed, t * 3.1, 0.5) - 0.5) * 0.09 * h * t,
      s.foot.y - 0.25 + (h * 0.72 + 0.25) * t,
      s.foot.z + lean[1] * t * t + (noise3(s.seed, t * 3.1, 7.5) - 0.5) * 0.09 * h * t,
    );
  const stem = [at(0), at(0.2), at(0.42), at(0.62), at(0.82), at(1)];
  wood.push(limb(stem, girth, girth * 0.3, { bark: s.bark, moss: s.moss, gnarl: 0.22, radial: 10, seed: s.seed }));
  // root flare
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + rand();
    const l = girth * (2.6 + rand() * 1.6);
    wood.push(
      limb(
        [V(s.foot.x, s.foot.y + girth * 1.5, s.foot.z), V(s.foot.x + Math.cos(a) * l * 0.45, s.foot.y + girth * 0.4, s.foot.z + Math.sin(a) * l * 0.45), V(s.foot.x + Math.cos(a) * l, s.foot.y - 0.12, s.foot.z + Math.sin(a) * l)],
        girth * 0.5,
        girth * 0.14,
        { bark: s.bark, moss: s.moss, gnarl: 0.25, radial: 6, seed: s.seed + k },
      ),
    );
  }
  const limbs = 5 + Math.floor(rand() * 2);
  const start = rand() * 6;
  const crown = (p: THREE.Vector3, r: number, k: number) => {
    if (s.core !== false) leaves.push(mass(p, V(r * 0.85, r * 0.6, r * 0.85), s.seed * 3 + k, s.leaf, 2));
    leaves.push(leafCloud(p, V(r * 1.25, r * 0.92, r * 1.25), Math.round(210 * full * r * r), s.seed * 5 + k, s.leaf, 0.125, s.warm));
  };
  for (let i = 0; i < limbs; i++) {
    const t0 = 0.42 + 0.55 * (i / (limbs - 1));
    const o = at(t0);
    const az = start + i * 2.4 + (rand() - 0.5) * 0.5;
    const reach = h * (0.26 + 0.16 * rand()) * (1.15 - 0.45 * t0);
    const rise = h * (0.1 + 0.14 * rand()) + h * 0.12 * t0;
    const dx = Math.cos(az);
    const dz = Math.sin(az);
    const mid = V(o.x + dx * reach * 0.5, o.y + rise * 0.3 + (rand() - 0.5) * 0.4, o.z + dz * reach * 0.5);
    const end = V(o.x + dx * reach, o.y + rise, o.z + dz * reach);
    const r0 = girth * (0.5 - 0.22 * t0);
    wood.push(limb([o, mid, end], r0, r0 * 0.3, { bark: s.bark, moss: s.moss, gnarl: 0.2, radial: 7, seed: s.seed + 20 + i }));
    crown(end, h * (0.13 + 0.05 * rand()), i * 4);
    for (let j = 0; j < 2; j++) {
      const a2 = az + (j ? 1 : -1) * (0.6 + rand() * 0.5);
      const l2 = reach * (0.45 + rand() * 0.25);
      const tip = V(mid.x + Math.cos(a2) * l2, mid.y + rise * (0.35 + rand() * 0.5), mid.z + Math.sin(a2) * l2);
      wood.push(limb([mid, mid.clone().lerp(tip, 0.5).add(V(0, 0.15, 0)), tip], r0 * 0.5, r0 * 0.14, { bark: s.bark, gnarl: 0.18, radial: 6, seed: s.seed + 40 + i * 2 + j }));
      crown(tip, h * (0.1 + 0.05 * rand()), i * 4 + 1 + j);
    }
  }
  crown(at(1).add(V(0, h * 0.14, 0)), h * 0.16, 99);
  return { wood, leaves };
}

export interface HemlockSpec {
  foot: THREE.Vector3;
  height: number;
  boughs: number;
  /** height fraction of the lowest bough */
  from: number;
  seed: number;
  bark: THREE.Color;
  needle: THREE.Color;
}

/** A flat feathered bough: a drooping spine with needle fans either side, tips lighter. */
function feather(pts: THREE.Vector3[], width: number, tint: THREE.Color, seed: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const n = Math.max(8, Math.ceil(curve.getLength() / 0.1));
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const A = V(0, 0, 0);
  const B = V(0, 0, 0);
  const tan = V(0, 0, 0);
  const c = new THREE.Color();
  const dark = tint.clone().multiplyScalar(0.5);
  for (let i = 0; i < n; i++) {
    const ta = i / n;
    const tb = (i + 1) / n;
    curve.getPointAt(ta, A);
    curve.getPointAt(tb, B);
    tan.subVectors(B, A).setY(0).normalize();
    for (const side of [-1, 1]) {
      const k = noise3(seed + i * 1.9, side * 3.3, 0.7);
      const w = width * (0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, ta * 0.9 + 0.12))) * (0.7 + 0.6 * k);
      const tx = (A.x + B.x) / 2 - tan.z * side * w + tan.x * w * 0.6;
      const tz = (A.z + B.z) / 2 + tan.x * side * w + tan.z * w * 0.6;
      const ty = (A.y + B.y) / 2 - w * (0.18 + 0.3 * k);
      pos.push(A.x, A.y, A.z, B.x, B.y, B.z, tx, ty, tz);
      for (let q = 0; q < 3; q++) nor.push(-tan.z * side * 0.3, 0.9, tan.x * side * 0.3);
      c.copy(dark).multiplyScalar(0.8 + 0.5 * k);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      c.copy(tint).multiplyScalar(0.85 + 0.6 * k);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Eastern hemlock: straight stem, dead stubs low down, spiralling feathered boughs that droop and lift at the tip. */
export function hemlock(s: HemlockSpec): TreeParts {
  const rand = sequence(s.seed * 31 + 7);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const { foot, height: h } = s;
  const girth = 0.02 * h + 0.07;
  const wob = () => (rand() - 0.5) * 0.015 * h;
  const topY = foot.y + h;
  wood.push(
    limb([V(foot.x, foot.y - 0.3, foot.z), V(foot.x + wob(), foot.y + h * 0.35, foot.z + wob()), V(foot.x + wob(), foot.y + h * 0.7, foot.z + wob()), V(foot.x, topY, foot.z)], girth, 0.025, {
      bark: s.bark,
      gnarl: 0.1,
      radial: 9,
      seed: s.seed,
    }),
  );
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + rand() * 1.2;
    const l = girth * (2.5 + rand() * 1.5);
    wood.push(limb([V(foot.x, foot.y + girth * 1.3, foot.z), V(foot.x + Math.cos(a) * l * 0.5, foot.y + girth * 0.3, foot.z + Math.sin(a) * l * 0.5), V(foot.x + Math.cos(a) * l, foot.y - 0.1, foot.z + Math.sin(a) * l)], girth * 0.45, girth * 0.12, { bark: s.bark, gnarl: 0.2, radial: 6, seed: s.seed + k }));
  }
  // dead stubs below the living boughs
  for (let k = 0; k < 5; k++) {
    const y = foot.y + h * s.from * (0.35 + 0.6 * rand());
    const a = rand() * Math.PI * 2;
    const l = 0.3 + rand() * 0.5;
    wood.push(limb([V(foot.x, y, foot.z), V(foot.x + Math.cos(a) * l, y + 0.05, foot.z + Math.sin(a) * l)], 0.03, 0.01, { bark: s.bark, radial: 5, seed: s.seed + 60 + k }));
  }
  const start = rand() * 6;
  for (let i = 0; i < s.boughs; i++) {
    const t = i / Math.max(1, s.boughs - 1);
    const y = foot.y + h * (s.from + (0.96 - s.from) * t) + (rand() - 0.5) * 0.2;
    const len = (0.4 + h * 0.2 * (1 - 0.86 * t)) * (0.8 + 0.4 * rand());
    const az = start + i * 2.39996;
    const dx = Math.sin(az);
    const dz = Math.cos(az);
    const droop = 0.3 * (1 - 0.7 * t);
    const pts = [V(foot.x, y, foot.z), V(foot.x + dx * len * 0.4, y - 0.3 * droop * len, foot.z + dz * len * 0.4), V(foot.x + dx * len * 0.8, y - droop * len, foot.z + dz * len * 0.8), V(foot.x + dx * len, y - 0.8 * droop * len, foot.z + dz * len)];
    wood.push(limb(pts, Math.max(0.02, 0.0045 * h * (1 - 0.5 * t)), 0.008, { bark: s.bark, gnarl: 0.06, radial: 5, seed: s.seed + i }));
    leaves.push(feather(pts, len * 0.34, s.needle, s.seed * 3 + i));
    // a second, shorter fan just above closes the tier
    const lift = pts.map((p, k) => V(p.x + dz * len * 0.16 * (k > 0 ? 1 : 0), p.y + 0.12 * k, p.z - dx * len * 0.16 * (k > 0 ? 1 : 0)));
    leaves.push(feather(lift, len * 0.24, s.needle, s.seed * 7 + i));
  }
  leaves.push(feather([V(foot.x, topY + 0.3, foot.z), V(foot.x + 0.05, topY - 0.5, foot.z), V(foot.x + 0.02, topY - 1.2, foot.z + 0.05)], 0.3, s.needle, s.seed + 99));
  return { wood, leaves };
}

/** A storm-broken shrub: several crooked stems from one root, sparse leaves, a few turned red. */
export function shrub(foot: THREE.Vector3, h: number, seed: number, bark: THREE.Color, leaf: THREE.Color, warm: THREE.Color): TreeParts {
  const rand = sequence(seed * 53 + 5);
  const wood: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const stems = 4 + Math.floor(rand() * 3);
  for (let i = 0; i < stems; i++) {
    const a = (i / stems) * Math.PI * 2 + rand();
    const l = h * (0.6 + rand() * 0.5);
    const out = 0.35 + rand() * 0.5;
    const p1 = V(foot.x + Math.cos(a) * l * out * 0.4, foot.y + l * 0.45, foot.z + Math.sin(a) * l * out * 0.4);
    const p2 = V(foot.x + Math.cos(a + 0.4) * l * out, foot.y + l * (0.8 + rand() * 0.3), foot.z + Math.sin(a + 0.4) * l * out);
    wood.push(limb([V(foot.x, foot.y - 0.1, foot.z), p1, p2], 0.035 + 0.012 * h, 0.008, { bark, gnarl: 0.25, radial: 5, seed: seed + i }));
    // one stem in three is snapped and bare
    if (rand() < 0.33) continue;
    leaves.push(leafCloud(p2, V(0.32 * h, 0.22 * h, 0.32 * h), Math.round(110 * h), seed * 3 + i, leaf, 0.034, warm));
    leaves.push(leafCloud(p1.clone().lerp(p2, 0.5), V(0.2 * h, 0.16 * h, 0.2 * h), Math.round(50 * h), seed * 5 + i, leaf, 0.032, warm));
  }
  return { wood, leaves };
}

/** One fern of ten arching fronds with fine pinnae, one unit tall, standing on the origin. Colour comes per instance. */
export function fern(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const rand = sequence(1836);
  for (let f = 0; f < 10; f++) {
    const a = (f / 10) * Math.PI * 2 + rand() * 0.5;
    const len = 0.8 + rand() * 0.55;
    const rise = 0.5 + rand() * 0.5;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const at = (t: number): [number, number, number] => [dx * len * t, rise * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.62) - 0.25 * t * t, dz * len * t];
    const n = 16;
    for (let i = 1; i < n; i++) {
      const p = at((i - 0.32) / n);
      const q = at((i + 0.32) / n);
      const m = at(i / n);
      const w = 0.2 * len * Math.sin(Math.PI * (0.1 + 0.9 * (i / n))) + 0.015;
      for (const side of [-1, 1]) {
        const tip = [m[0] - dz * side * w + dx * w * 0.35, m[1] - w * 0.3, m[2] + dx * side * w + dz * w * 0.35];
        // both rows wound to face up
        const tri = side > 0 ? [p, tip, q] : [p, q, tip];
        for (const t of tri) pos.push(t[0], t[1], t[2]);
        for (let k = 0; k < 3; k++) nor.push(-dz * side * 0.2, 0.95, dx * side * 0.2);
        const v0 = 0.62 + 0.3 * (i / n);
        for (const t of tri) {
          const v = t === tip ? v0 + 0.28 : v0;
          col.push(v, v, v);
        }
      }
    }
    // the stalk
    for (let i = 0; i < 8; i++) {
      const p = at(i / 8);
      const q = at((i + 1) / 8);
      const w = 0.012;
      pos.push(p[0] - dz * w, p[1], p[2] + dx * w, p[0] + dz * w, p[1], p[2] - dx * w, q[0], q[1], q[2]);
      for (let k = 0; k < 3; k++) nor.push(0, 1, 0);
      col.push(0.4, 0.36, 0.26, 0.4, 0.36, 0.26, 0.5, 0.46, 0.3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Joins non-indexed parts (position, normal, colour) into one geometry and frees the parts. */
export function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  let count = 0;
  for (const p of parts) count += p.getAttribute('position').count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  let o = 0;
  for (const p of parts) {
    const n = p.getAttribute('position').count * 3;
    pos.set((p.getAttribute('position') as THREE.BufferAttribute).array.subarray(0, n), o);
    nor.set((p.getAttribute('normal') as THREE.BufferAttribute).array.subarray(0, n), o);
    col.set((p.getAttribute('color') as THREE.BufferAttribute).array.subarray(0, n), o);
    o += n;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  // limbs carry their grain direction; kept only when every part has one
  if (parts.every((p) => p.getAttribute('axis'))) {
    const ax = new Float32Array(count * 3);
    let k = 0;
    for (const p of parts) {
      const n = p.getAttribute('position').count * 3;
      ax.set((p.getAttribute('axis') as THREE.BufferAttribute).array.subarray(0, n), k);
      k += n;
    }
    g.setAttribute('axis', new THREE.BufferAttribute(ax, 3));
  }
  g.computeBoundingSphere();
  return g;
}

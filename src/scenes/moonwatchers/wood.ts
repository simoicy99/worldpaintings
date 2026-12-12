import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Modelling helpers of this scene: gnarled tapering limbs, weathered granite,
 * scattered dry leaves, weeping spruces and grass. Every geometry returned here is
 * non-indexed with position, normal and colour (foliage also uv), so parts can be joined into
 * one mesh per feature with `join`.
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
    mix(
      mix(lattice(xi, yi, k), lattice(xi + 1, yi, k), sx),
      mix(lattice(xi, yi + 1, k), lattice(xi + 1, yi + 1, k), sx),
      sy,
    );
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

export interface LimbPaint {
  bark: THREE.Color;
  /** tint of the upper side (moss or the last light) */
  moss?: THREE.Color;
  /** irregularity of the girth, 0..0.4 */
  gnarl?: number;
  radial?: number;
  seed?: number;
  /** length of one segment along the limb (defaults by girth) */
  step?: number;
}

/**
 * A limb through the given points, round and tapering from r0 to r1, with an
 * uneven girth, a dark underside and a tinted upper side. Closed at both ends.
 */
export function limb(points: THREE.Vector3[], r0: number, r1: number, paint: LimbPaint): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const length = curve.getLength();
  const n = Math.max(4, Math.ceil(length / (paint.step ?? Math.max(0.09, r0 * 0.9))));
  const radial = paint.radial ?? 8;
  const gnarl = paint.gnarl ?? 0.16;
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
      const lump = noise3(wx * 2.6 + seed, wy * 2.6, wz * 2.6) - 0.5;
      const ridge = noise3(wx * 9 + seed, wy * 3, wz * 9) - 0.5;
      const k = 1 + gnarl * (2 * lump + 0.5 * ridge);
      pos.push(P.x + dx * r * k, P.y + dy * r * k, P.z + dz * r * k);
      const furrow = noise3(wx * 14 + seed, wy * 2.2, wz * 14) - 0.5;
      const shade = (0.72 + 0.5 * (lump + 0.5)) * (dy < -0.2 ? 0.7 : 1) * (0.9 + 0.4 * ridge) * (0.82 + 0.7 * Math.max(0, furrow + 0.1));
      c.copy(paint.bark).multiplyScalar(shade);
      if (paint.moss && dy > 0.2) c.lerp(paint.moss, Math.min(0.45, (dy - 0.2) * (0.3 + lump + 0.5) * 0.7));
      col.push(c.r, c.g, c.b);
    }
  }
  // end caps
  const first = curve.getPointAt(0);
  const last = curve.getPointAt(1);
  const iFirst = pos.length / 3;
  pos.push(first.x, first.y, first.z);
  c.copy(paint.bark).multiplyScalar(0.7);
  col.push(c.r, c.g, c.b);
  const iLast = iFirst + 1;
  pos.push(last.x, last.y, last.z);
  col.push(c.r, c.g, c.b);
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
    idx.push(iLast, n * radial + j, n * radial + j1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/** Weathered stone: lumpy, with a few split faces, a flattened seat and moss on top. */
export function stone(
  center: THREE.Vector3,
  radii: THREE.Vector3,
  seed: number,
  base: THREE.Color,
  moss: THREE.Color,
  mossy = 0.5,
  turn = 0,
): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, 3);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const g = mergeVertices(raw);
  raw.dispose();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  const cs = Math.cos(turn);
  const sn = Math.sin(turn);
  // split faces: planes that shave the lump
  const rand = sequence(seed * 7 + 3);
  const cuts: Array<{ n: THREE.Vector3; d: number }> = [];
  for (let i = 0; i < 4; i++) {
    const n = new THREE.Vector3(rand() - 0.5, rand() * 0.9 - 0.2, rand() - 0.5).normalize();
    cuts.push({ n, d: 0.62 + rand() * 0.22 });
  }
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const broad = noise3(v.x * 1.3 + seed, v.y * 1.3 + 7, v.z * 1.3);
    const fine = noise3(v.x * 4.3 + seed, v.y * 4.3, v.z * 4.3 + 3);
    const grit = noise3(v.x * 11 + seed, v.y * 11, v.z * 11);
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
    const up = up0 + (fine - 0.5) * 0.6;
    const m = mossy * Math.min(1, Math.max(0, (up - 0.25) / 0.4));
    c.copy(base).multiplyScalar(0.6 + 0.45 * fine + 0.3 * grit + 0.12 * split);
    c.lerp(moss, m * (0.5 + 0.5 * broad));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

/** Scatter of dry leaf sprays round a twig end: two-sided cards carrying a painted sprig. */
export function leaves(center: THREE.Vector3, radius: number, count: number, seed: number, tint: THREE.Color): THREE.BufferGeometry {
  const rand = sequence(seed * 13 + 1);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const c = new THREE.Color();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < Math.max(3, Math.round(count / 4)); i++) {
    const r = radius * Math.cbrt(rand());
    const th = rand() * Math.PI * 2;
    const ph = Math.acos(2 * rand() - 1);
    const px = center.x + r * Math.sin(ph) * Math.cos(th);
    const py = center.y + r * Math.cos(ph) * 0.55;
    const pz = center.z + r * Math.sin(ph) * Math.sin(th);
    const size = 0.05 + rand() * 0.035;
    a.set(rand() - 0.5, (rand() - 0.5) * 0.5, rand() - 0.5).normalize().multiplyScalar(size);
    n.set(rand() - 0.5, rand() - 0.5, rand() - 0.5);
    b.crossVectors(a, n).normalize().multiplyScalar(size);
    n.crossVectors(a, b).normalize();
    if (n.y < 0) n.negate();
    const quad = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    c.copy(tint).multiplyScalar(0.8 + rand() * 0.8);
    c.offsetHSL((rand() - 0.5) * 0.05, 0, 0);
    // two crossed cards: the clump keeps its body when one is seen edge-on
    const across = n.clone().multiplyScalar(size);
    for (const e of [b, across]) {
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const [s, t] = quad[k];
        pos.push(px + a.x * s + e.x * t, py + a.y * s + e.y * t, pz + a.z * s + e.z * t);
        uv.push((s + 1) / 2, (t + 1) / 2);
        // dusk leaves are dark against the sky: they take the light of the ground, not of the sky
        nor.push(n.x * 0.3, -0.7, n.z * 0.3);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  return cards(pos, nor, col, uv);
}

function cards(pos: number[], nor: number[], col: number[], uv: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * Needles of a spruce bough between t0 and t1, mapped on the painted bough
 * atlas: a drooping fan along it and a curtain of needles hanging below.
 */
export function strands(
  curve: THREE.Curve<THREE.Vector3>,
  t0: number,
  t1: number,
  drop: number,
  tint: THREE.Color,
  seed: number,
): THREE.BufferGeometry {
  const N = 5;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uv: number[] = [];
  const P: THREE.Vector3[] = [];
  const side: THREE.Vector3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = t0 + (t1 - t0) * (i / N);
    P.push(curve.getPointAt(Math.min(1, t)));
    const tan = curve.getTangentAt(Math.min(1, t)).setY(0).normalize();
    side.push(new THREE.Vector3(-tan.z, 0, tan.x));
  }
  const c = new THREE.Color();
  const shade = 0.95 + 0.4 * noise3(seed, 3.3, 1.1);
  const flip = noise3(seed * 1.9, 0.4, 2.2) > 0.5;
  type Vert = [THREE.Vector3, number, number, number];
  const strip = (row: (i: number) => [Vert, Vert], ny: number) => {
    for (let i = 0; i < N; i++) {
      const [a0, b0] = row(i);
      const [a1, b1] = row(i + 1);
      for (const [p, u, v, k] of [a0, b0, a1, a1, b0, b1]) {
        pos.push(p.x, p.y, p.z);
        uv.push(u, v);
        nor.push(side[i].x * 0.3, ny, side[i].z * 0.3);
        c.copy(tint).multiplyScalar(shade * k);
        col.push(c.r, c.g, c.b);
      }
    }
  };
  const width = (i: number) => drop * 1.25 * (0.45 + 0.55 * Math.sin((Math.PI * (i + 0.6)) / (N + 1.2)));
  // the fan, each half sagging from the twig
  for (const s of [-1, 1]) {
    strip((i) => {
      const w = width(i);
      const edge = P[i].clone().addScaledVector(side[i], s * w);
      edge.y -= w * (0.28 + 0.3 * noise3(seed, i * 1.7, s));
      return [
        [P[i], i / N, 0.75, 0.75],
        [edge, i / N, 0.75 + (flip ? -s : s) * 0.25, 0.85],
      ];
    }, 0.35);
  }
  // the hanging curtain
  strip((i) => {
    const low = P[i].clone().addScaledVector(side[i], (noise3(seed * 0.7, i * 2.3, 2.5) - 0.5) * drop * 0.8);
    low.y -= drop * 1.45;
    return [
      [P[i], i / N, 0.5, 0.8],
      [low, i / N, 0.0, 1.0],
    ];
  }, 0.55);
  return cards(pos, nor, col, uv);
}

export interface SpruceSpec {
  /** foot of the trunk on the ground */
  foot: THREE.Vector3;
  /** height above the foot, metres */
  height: number;
  /** number of boughs */
  boughs: number;
  /** height fraction of the lowest bough */
  from: number;
  /** height fraction of the highest bough (default 0.97) */
  to?: number;
  /** scales bough length (default 1) and needle length (default 1) */
  reach?: number;
  fringe?: number;
  /** leave the trunk and leading shoot out (boughs only) */
  boughsOnly?: boolean;
  /** world height where the modelled trunk begins (defaults to just below the foot) */
  trunkFrom?: number;
  /** trunk radius where it begins */
  girth?: number;
  bark: THREE.Color;
  needle: THREE.Color;
  seed: number;
  /** lets the scene move a bough point (and what hangs `hang` metres below it) */
  fix?: (p: THREE.Vector3, hang: number) => THREE.Vector3;
}

/**
 * A spruce: straight trunk and many boughs in a spiral, long and drooping low
 * down, short near the top, each turning up at its tip. A bough is a flat fan:
 * its own needles hang in short strands and four side sprigs carry more.
 */
export function spruce(s: SpruceSpec): { wood: THREE.BufferGeometry[]; needles: THREE.BufferGeometry[] } {
  const rand = sequence(s.seed * 31 + 7);
  const wood: THREE.BufferGeometry[] = [];
  const needles: THREE.BufferGeometry[] = [];
  const { foot, height: h } = s;
  const y0 = s.trunkFrom ?? foot.y - 0.3;
  const topY = foot.y + h;
  const girth = s.girth ?? 0.022 * h + 0.05;
  const wob = () => (rand() - 0.5) * 0.012 * h;
  if (!s.boughsOnly) wood.push(
    limb(
      [
        new THREE.Vector3(foot.x, y0, foot.z),
        new THREE.Vector3(foot.x + wob(), y0 + (topY - y0) * 0.35, foot.z + wob()),
        new THREE.Vector3(foot.x + wob(), y0 + (topY - y0) * 0.7, foot.z + wob()),
        new THREE.Vector3(foot.x, topY, foot.z),
      ],
      girth,
      0.02,
      { bark: s.bark, gnarl: 0.09, radial: 8, seed: s.seed, step: 0.45 },
    ),
  );
  const fix = s.fix ?? ((p: THREE.Vector3) => p);
  const start = rand() * 6;
  for (let i = 0; i < s.boughs; i++) {
    const t = i / Math.max(1, s.boughs - 1);
    const y = foot.y + h * (s.from + ((s.to ?? 0.97) - s.from) * t) + (rand() - 0.5) * 0.15;
    const len = (0.35 + h * 0.2 * (1 - 0.88 * t)) * (0.8 + 0.4 * rand()) * (s.reach ?? 1);
    const az = start + i * 2.39996;
    const dx = Math.sin(az);
    const dz = Math.cos(az);
    const droop = 0.34 * (1 - 0.7 * t);
    const hang = (0.2 + 0.017 * h * (1 - 0.5 * t)) * (s.fringe ?? 1);
    const at = (f: number, dy: number, sideways = 0) =>
      fix(new THREE.Vector3(foot.x + dx * len * f - dz * sideways, y + dy * len, foot.z + dz * len * f + dx * sideways), hang);
    const pts = [new THREE.Vector3(foot.x, y, foot.z), at(0.4, -0.3 * droop), at(0.8, -droop), at(1, -0.78 * droop)];
    wood.push(limb(pts, Math.max(0.018, 0.004 * h * (1 - 0.5 * t)), 0.007, { bark: s.bark, gnarl: 0.06, radial: 5, seed: s.seed + i, step: 0.32 }));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    needles.push(strands(curve, 0.1, 1, hang, s.needle, s.seed * 3 + i));
    // side sprigs spread the bough into a fan
    for (const [f, side] of [[0.38, 1], [0.5, -1], [0.66, 1], [0.78, -1]] as Array<[number, number]>) {
      const o = curve.getPointAt(f);
      const reach = len * 0.34 * (1.25 - f);
      const tip = new THREE.Vector3(
        o.x + dx * reach * 0.55 - dz * side * reach,
        o.y - reach * 0.22,
        o.z + dz * reach * 0.55 + dx * side * reach,
      );
      needles.push(strands(new THREE.LineCurve3(o, fix(tip, hang)), 0, 1, hang * 0.8, s.needle, s.seed * 5 + i * 4 + f * 10));
    }
  }
  // leading shoot
  if (!s.boughsOnly) needles.push(
    strands(
      new THREE.LineCurve3(new THREE.Vector3(foot.x, topY + 0.1, foot.z), new THREE.Vector3(foot.x + 0.02, topY - 0.8, foot.z)),
      0,
      1,
      0.22,
      s.needle,
      s.seed + 99,
    ),
  );
  return { wood, needles };
}

/** One tuft of seven bent blades, one unit tall, standing on the origin. Colour comes per instance. */
export function tuft(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const rand = sequence(77);
  for (let b = 0; b < 7; b++) {
    const a = rand() * Math.PI * 2;
    const lean = 0.15 + rand() * 0.45;
    const h = 0.6 + rand() * 0.4;
    const w = 0.035 + rand() * 0.02;
    const ox = (rand() - 0.5) * 0.12;
    const oz = (rand() - 0.5) * 0.12;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    // two segments: stem and bent tip
    const p0 = [ox - dz * w, 0, oz + dx * w];
    const p1 = [ox + dz * w, 0, oz - dx * w];
    const m0 = [ox + dx * lean * 0.4 - dz * w * 0.6, h * 0.6, oz + dz * lean * 0.4 + dx * w * 0.6];
    const m1 = [ox + dx * lean * 0.4 + dz * w * 0.6, h * 0.6, oz + dz * lean * 0.4 - dx * w * 0.6];
    const tip = [ox + dx * lean, h, oz + dz * lean];
    const tris = [p0, p1, m1, p0, m1, m0, m0, m1, tip];
    for (const p of tris) {
      pos.push(p[0], p[1], p[2]);
      nor.push(dx * 0.25, 0.95, dz * 0.25);
      const v = 0.55 + 0.45 * (p[1] / h);
      col.push(v, v, v);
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
  const uv = parts.some((p) => p.getAttribute('uv')) ? new Float32Array(count * 2) : null;
  let o = 0;
  for (const p of parts) {
    const n = p.getAttribute('position').count * 3;
    pos.set((p.getAttribute('position') as THREE.BufferAttribute).array.subarray(0, n), o);
    nor.set((p.getAttribute('normal') as THREE.BufferAttribute).array.subarray(0, n), o);
    col.set((p.getAttribute('color') as THREE.BufferAttribute).array.subarray(0, n), o);
    const t = p.getAttribute('uv') as THREE.BufferAttribute | undefined;
    if (uv && t) uv.set(t.array.subarray(0, (n / 3) * 2), (o / 3) * 2);
    o += n;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

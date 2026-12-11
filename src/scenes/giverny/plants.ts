import * as THREE from 'three';
import { Sampler, paintedAt, type Textures } from './assets';
import { inFrame, toPixel } from './calib';
import { DAB_CELLS, dabAtlas } from './brushcards';
import type { Blob, Dab } from './garden';
import { C, Mesher, clamp, lerp, mixC, mulC, noise, rng, smooth, type RGB } from './geo';
import { BOUNDS, BRIDGE, IMG_H, IMG_W, PATHS, POND, SHRUBS, SKY_GAPS, TREES, canStand, deckY, pathDist, pondDist, terrainY } from './layout';

type Kind = 'reed' | 'grass' | 'iris';
interface Clump { kind: Kind; x: number; y: number; z: number; s: number; yaw: number; c: RGB }

const PAL = {
  reed: [C(0.3, 0.5, 0.22), C(0.38, 0.58, 0.26), C(0.25, 0.43, 0.2), C(0.44, 0.6, 0.24)],
  russet: [C(0.58, 0.42, 0.2), C(0.5, 0.48, 0.22), C(0.64, 0.38, 0.2), C(0.42, 0.5, 0.22)],
  grass: [C(0.46, 0.66, 0.3), C(0.56, 0.72, 0.32), C(0.38, 0.6, 0.3), C(0.5, 0.68, 0.36)],
  iris: [C(0.33, 0.55, 0.33), C(0.4, 0.62, 0.36), C(0.28, 0.5, 0.34), C(0.44, 0.64, 0.3)],
  flower: [C(0.95, 0.8, 0.22), C(0.58, 0.48, 0.78), C(0.97, 0.86, 0.3), C(0.66, 0.56, 0.84)],
  bloom: [C(0.95, 0.62, 0.68), C(0.98, 0.92, 0.88), C(0.9, 0.47, 0.56), C(0.99, 0.8, 0.8)],
  shrub: [C(0.24, 0.42, 0.22), C(0.34, 0.52, 0.26), C(0.2, 0.36, 0.22), C(0.42, 0.58, 0.28)],
};
const pick = <T,>(a: T[], r: () => number): T => a[Math.floor(r() * a.length) % a.length];

/** One tuft: curved, tapering two-sided blades with a dark foot and a light tip. */
function clumpGeo(seed: number, blades: number, h0: number, h1: number, lean0: number, lean1: number, width: number, droop: number): THREE.BufferGeometry {
  const m = new Mesher();
  const r = rng(seed);
  const K = 4;
  for (let i = 0; i < blades; i += 1) {
    const a = r() * Math.PI * 2;
    const h = lerp(h0, h1, r());
    const lean = lerp(lean0, lean1, r()) * h;
    const foot = 0.1 * r();
    const ca = Math.cos(a), sa = Math.sin(a);
    const tint = 0.78 + 0.42 * r();
    const w = width * (0.7 + 0.6 * r());
    const base = m.pos.length / 3;
    for (let k = 0; k <= K; k += 1) {
      const s = k / K;
      const out = foot + lean * s * s;
      const y = h * (s - droop * s * s * s);
      const ww = k === K ? 0.002 : w * (1 - Math.pow(s, 1.7) * 0.85);
      const g = lerp(0.4, 1.14, Math.pow(s, 0.8)) * tint;
      const col: RGB = [g * 1.04, g, g * 0.82];
      m.vert([ca * out - sa * ww, y, sa * out + ca * ww], 0, s, col);
      m.vert([ca * out + sa * ww, y, sa * out - ca * ww], 1, s, col);
    }
    for (let k = 0; k < K; k += 1) {
      const p = base + k * 2;
      m.tri(p, p + 1, p + 2);
      m.tri(p + 1, p + 3, p + 2);
    }
  }
  return m.build();
}

export interface Planting {
  group: THREE.Group;
  materials: THREE.Material[];
  iris: THREE.Vector3;
  counts: Record<string, number>;
}

export function buildPlanting(tex: Textures, plate: Sampler, paintMat: THREE.Material, extraBlobs: Blob[], extraDabs: Dab[], irisAnchor: THREE.Vector3): Planting {
  const group = new THREE.Group();
  group.name = 'planting';
  const r = rng(2024);
  const clumps: Clump[] = [];
  const dabs: Dab[] = [...extraDabs];

  /** Nothing tall in front of the painter: the canvas shows open water from the first stroke. */
  const clear = (x: number, z: number): boolean => z > -3.9 && Math.abs(x) < 2.3 + Math.max(0, -1.2 - z) * 0.25 && z < 0.6;
  const add = (kind: Kind, x: number, z: number, s: number, pal: RGB[], h: number): void => {
    let y = terrainY(x, z);
    if (y < -0.42) y = -0.42;
    // under the deck nothing may grow through the boards
    if (Math.abs(x) < BRIDGE.half + 0.2 && Math.abs(z - BRIDGE.zMid) < 1.15) s = Math.min(s, Math.max(0.2, (deckY(x) - 0.42 - y) / h));
    const painted = paintedAt(plate, x, y + h * s * 0.55, z, 1.22);
    let c = painted ? mixC(painted, pick(pal, r), 0.22) : mulC(pick(pal, r), 0.72 + 0.4 * r());
    if (!painted && r() < 0.18) c = mixC(c, pick(PAL.russet, r), 0.55); // dry and shaded tufts among the green
    clumps.push({ kind, x, y: y - 0.03, z, s, yaw: r() * 6.28, c });
    if (kind === 'iris' && r() < 0.34 && !painted) {
      const n = 1 + Math.floor(r() * 3);
      const fc = pick(PAL.flower, r);
      for (let i = 0; i < n; i += 1) dabs.push({ x: x + (r() - 0.5) * 0.3, y: y + h * s * lerp(0.8, 1.05, r()), z: z + (r() - 0.5) * 0.3, s: lerp(0.03, 0.05, r()), c: mulC(fc, 0.85 + 0.25 * r()) });
    }
  };

  // 1. water margin, three ragged rows following the outline
  for (let i = 0; i < POND.length; i += 1) {
    const [ax, az] = POND[i];
    const [bx, bz] = POND[(i + 1) % POND.length];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 1e-4) continue;
    const nx = -(bz - az) / len, nz = (bx - ax) / len; // outward for this winding is checked with pondDist below
    const steps = Math.max(1, Math.round(len / 0.3));
    for (let k = 0; k < steps; k += 1) {
      const t = (k + r()) / steps;
      for (const row of [-0.22, 0.16, 0.5]) {
        const off = row + (r() - 0.5) * 0.22;
        let x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off;
        if (Math.sign(pondDist(x, z)) !== Math.sign(off)) { x -= 2 * nx * off; z -= 2 * nz * off; }
        if (clear(x, z)) continue;
        if (r() < 0.12) continue;
        if (z < -12.2) add(r() < 0.75 ? 'grass' : 'iris', x, z, lerp(0.95, 1.35, r()), PAL.grass, 0.72);
        else if (x < 0 && z < -5.9 && z > -10.4) add('reed', x, z, lerp(0.95, 1.2, r()), PAL.reed, 1.1);
        else if (x > 0 && z < -5.9 && z > -8.4) add('reed', x, z, lerp(0.72, 0.92, r()), PAL.russet, 1.1);
        else if (x > 0 && z <= -8.4) add(r() < 0.6 ? 'grass' : 'reed', x, z, lerp(0.85, 1.15, r()), PAL.grass, 0.8);
        else add(r() < 0.5 ? 'iris' : r() < 0.6 ? 'grass' : 'reed', x, z, lerp(0.8, 1.15, r()), r() < 0.7 ? PAL.iris : PAL.reed, 0.75);
      }
    }
  }
  // 2. far bank mass behind the bridge
  for (let x = -6.2; x <= 6.2; x += 0.42) {
    for (let z = -15.3; z <= -13.3; z += 0.42) {
      const px = x + (r() - 0.5) * 0.34, pz = z + (r() - 0.5) * 0.34;
      if (pondDist(px, pz) < 0.45 || pathDist(px, pz) < 1.18) continue;
      if (Math.hypot(px - irisAnchor.x, pz - irisAnchor.z) < 0.4) continue;
      add(r() < 0.6 ? 'grass' : 'iris', px, pz, lerp(0.9, 1.3, r()), PAL.grass, 0.72);
    }
  }
  // 3. iris borders on both sides of every path
  for (const p of PATHS) {
    for (let i = 1; i < p.pts.length; i += 1) {
      const [ax, az] = p.pts[i - 1];
      const [bx, bz] = p.pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / len, nz = (bx - ax) / len;
      for (let s = 0.2; s < len; s += 0.5) {
        for (const side of [-1, 1]) {
          for (const off of [1.28, 1.75]) {
            if (off > 1.5 && r() < 0.45) continue;
            const o = side * (off + (r() - 0.5) * 0.2);
            const x = ax + ((bx - ax) * (s + (r() - 0.5) * 0.3)) / len + nx * o;
            const z = az + ((bz - az) * s) / len + nz * o;
            if (canStand(x, z) || pathDist(x, z) < 1.16 || pondDist(x, z) < 0.5 || clear(x, z)) continue;
            if (Math.abs(x) < BRIDGE.half && Math.abs(z - BRIDGE.zMid) < 1.3) continue;
            add(r() < 0.66 ? 'iris' : 'grass', x, z, lerp(0.85, 1.25, r()), PAL.iris, 0.7);
          }
        }
      }
    }
  }
  // 4. beds under the trees
  for (let i = 0; i < 330; i += 1) {
    const x = lerp(-11, 11, r()), z = lerp(-18.2, 10.3, r());
    if (pathDist(x, z) < 1.9 || pondDist(x, z) < 1.0 || clear(x, z)) continue;
    add(r() < 0.5 ? 'grass' : r() < 0.6 ? 'iris' : 'reed', x, z, lerp(0.8, 1.3, r()), r() < 0.5 ? PAL.grass : PAL.iris, 0.75);
  }
  // 5. the ochre iris the fifth anchor names: its crown is the measured point
  {
    const y = terrainY(irisAnchor.x, irisAnchor.z);
    const s = (irisAnchor.y - y) / 0.72;
    clumps.push({ kind: 'iris', x: irisAnchor.x, y: y - 0.02, z: irisAnchor.z, s, yaw: 1.1, c: C(0.4, 0.6, 0.3) });
    const ochre = C(0.93, 0.76, 0.2);
    dabs.push({ x: irisAnchor.x, y: irisAnchor.y - 0.03, z: irisAnchor.z, s: 0.06, c: ochre });
    for (let i = 0; i < 5; i += 1) dabs.push({ x: irisAnchor.x + (r() - 0.5) * 0.34, y: irisAnchor.y - 0.05 - r() * 0.12, z: irisAnchor.z + (r() - 0.5) * 0.2, s: lerp(0.04, 0.06, r()), c: mulC(ochre, 0.85 + 0.25 * r()) });
  }

  // 6. Groups standing across the water's edge where the canvas does not look: a few tall reeds
  // out in the shallows, low iris and grass on the bared bank, each group its own height and
  // spread, with open stretches between. Its own sequence, so every earlier tuft keeps its place.
  // On the painter's bank nothing may rise into the frame, so those groups stay knee-high.
  {
    const g = rng(1899);
    const TOP: Record<Kind, number> = { reed: 1.25, grass: 0.82, iris: 0.82 };
    const hidden = (x: number, y: number, z: number, top: number): boolean => !inFrame(x, y, z, 50) && !inFrame(x, y + top, z, 50) && !inFrame(x, y + top * 0.5, z, 90);
    let i = Math.floor(g() * 6);
    while (i < POND.length) {
      const [ex, ez] = POND[i];
      i += 2 + Math.floor(g() * 7); // outline points are about 0.2 m apart: a group every 0.4 to 1.6 m
      const near = clear(ex, ez);
      // beyond the painter's bank the margin rows already stand; there only the odd taller group steps out
      if (!near && g() < 0.55) continue;
      const kind: Kind = near ? (g() < 0.4 ? 'reed' : g() < 0.6 ? 'iris' : 'grass') : g() < 0.7 ? 'reed' : 'iris';
      const size = near ? lerp(0.3, 0.78, g()) : lerp(1.05, 1.45, g());
      const spread = lerp(0.25, 0.7, g());
      const wade = near ? lerp(-0.2, 0.3, g()) : lerp(-0.5, -0.2, g()); // how far the group stands from the edge, negative in the water
      const pal = kind === 'reed' ? (g() < 0.3 ? PAL.russet : PAL.reed) : kind === 'iris' ? PAL.iris : PAL.grass;
      const n = 2 + Math.floor(g() * (near ? 6 : 4));
      for (let q = 0; q < n; q += 1) {
        const a = g() * 6.283, rad = spread * Math.sqrt(g());
        const x = ex + Math.cos(a) * rad, z = ez + Math.sin(a) * rad;
        const dist = pondDist(x, z);
        if (dist < wade - 0.35 || dist > wade + 0.4 || dist < -0.6 || dist > 0.5 || canStand(x, z)) continue;
        const y = Math.max(-0.42, terrainY(x, z));
        let s = size * lerp(0.55, 1.1, g());
        while (s > 0.24 && !hidden(x, y, z, TOP[kind] * s)) s *= 0.85;
        if (s <= 0.24 || !hidden(x, y, z, TOP[kind] * s)) continue;
        if (Math.abs(x) < BRIDGE.half + 0.2 && Math.abs(z - BRIDGE.zMid) < 1.15) s = Math.min(s, Math.max(0.2, (deckY(x) - 0.42 - y) / TOP[kind]));
        const c = mulC(pick(pal, g), lerp(0.74, 1.1, g()));
        clumps.push({ kind, x, y: y - 0.03, z, s, yaw: g() * 6.28, c });
      }
    }
  }

  const bladeMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const geos: Record<Kind, THREE.BufferGeometry> = {
    reed: clumpGeo(1, 26, 0.8, 1.22, 0.06, 0.32, 0.019, 0.05),
    grass: clumpGeo(2, 28, 0.45, 0.88, 0.45, 1.0, 0.016, 0.3),
    iris: clumpGeo(3, 17, 0.45, 0.8, 0.12, 0.45, 0.03, 0.12),
  };
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const col = new THREE.Color();
  const counts: Record<string, number> = {};
  for (const kind of ['reed', 'grass', 'iris'] as Kind[]) {
    const list = clumps.filter((c) => c.kind === kind);
    const mesh = new THREE.InstancedMesh(geos[kind], bladeMat, list.length);
    mesh.name = 'clumps:' + kind;
    list.forEach((c, i) => {
      Q.setFromEuler(E.set(0, c.yaw, 0));
      M.compose(new THREE.Vector3(c.x, c.y, c.z), Q, new THREE.Vector3(c.s, c.s, c.s));
      mesh.setMatrixAt(i, M);
      mesh.setColorAt(i, col.setRGB(c.c[0], c.c[1], c.c[2]));
    });
    mesh.receiveShadow = true;
    group.add(mesh);
    counts[kind] = list.length;
  }

  // ---- trunks and limbs: one mesh ------------------------------------------------------
  const t = new Mesher();
  const BARK = C(0.42, 0.33, 0.31), MOSS = C(0.36, 0.42, 0.24), LILAC = C(0.56, 0.47, 0.52);
  const bark = (seed: number) => (s: number, a: number): RGB => {
    const n = noise(a * 5 + seed, s * 9 + seed * 3);
    const lit = 0.75 + 0.45 * Math.max(0, Math.cos((a - 0.3) * 6.283));
    return mulC(n > 0.62 ? mixC(BARK, MOSS, 0.8) : n < 0.3 ? mixC(BARK, LILAC, 0.6) : BARK, lit);
  };
  TREES.forEach((tr, ti) => {
    const y0 = terrainY(tr.x, tr.z) - 0.3;
    const lx = (r() - 0.5) * 1.2, lz = (r() - 0.5) * 1.2;
    const spine = (s: number): THREE.Vector3 => new THREE.Vector3(tr.x + lx * s * s + 0.18 * Math.sin(s * 5 + ti), y0 + (tr.crown + 0.6 - y0) * s, tr.z + lz * s * s + 0.15 * Math.cos(s * 4 + ti));
    const pts: THREE.Vector3[] = [], rad: number[] = [];
    for (let i = 0; i <= 9; i += 1) { pts.push(spine(i / 9)); rad.push(tr.r * (i === 0 ? 1.45 : lerp(1.05, 0.42, i / 9))); }
    t.tube(pts, rad, 8, bark(ti * 7.3));
    const limbs = tr.kind === 'willow' ? 6 : 5;
    for (let l = 0; l < limbs; l += 1) {
      const a = (l / limbs) * 6.283 + r();
      const s0 = lerp(0.5, 0.85, r());
      const from = spine(s0);
      const reach = lerp(2.2, 4.2, r());
      const lp: THREE.Vector3[] = [], lr: number[] = [];
      for (let i = 0; i <= 5; i += 1) {
        const q = i / 5;
        lp.push(new THREE.Vector3(from.x + Math.cos(a) * reach * q, from.y + (tr.top - 0.8 - from.y) * (tr.kind === 'willow' ? Math.sin(q * 1.9) * 0.75 : q * 0.9), from.z + Math.sin(a) * reach * q));
        lr.push(tr.r * lerp(0.42, 0.08, q));
      }
      t.tube(lp, lr, 5, bark(ti * 3.1 + l));
    }
  });
  const trunks = new THREE.Mesh(t.build(), paintMat);
  trunks.name = 'trunks';
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  group.add(trunks);

  // ---- leaf cards: canopy clusters and hanging willow strands -------------------------------
  const cell = (u0: number, v0: number, u1: number, v1: number, w = 1, h = 1, hang = false): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(w, h);
    if (hang) g.translate(0, -h / 2, 0);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, lerp(u0, u1, uv.getX(i)), lerp(v0, v1, uv.getY(i)));
    return g;
  };
  const cardGeos = [cell(0.5, 0.5, 0.75, 1), cell(0.75, 0.5, 1, 1), cell(0.5, 0, 0.75, 0.5), cell(0.75, 0, 1, 0.5)];
  const strandGeos = [cell(0.004, 0.02, 0.246, 1, 1, 1, true), cell(0.254, 0.02, 0.496, 1, 1, 1, true)];
  const cardMat = new THREE.MeshBasicMaterial({ map: tex.leaves, alphaTest: 0.5, side: THREE.DoubleSide });
  interface Card { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; c: RGB }
  const cards: Card[][] = [[], [], [], []];
  const strands: Card[][] = [[], []];
  const inGap = (x: number, z: number, size = 0): boolean => SKY_GAPS.some((g) => Math.hypot(x - g.x, z - g.z) < g.r + size * 0.42);
  const leaf = (x: number, y: number, z: number, size: number, tiltMax: number): void => {
    if (inGap(x, z, size)) return;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + (r() - 0.5) * 2 * tiltMax, r() * 6.283, (r() - 0.5) * 2 * tiltMax, 'YXZ'));
    // sunlit crowns are yellow-green, the underside of the canopy cooler and darker
    const lit = (y > 10 ? 0.12 : clamp((y - 5.6) / 4, 0, 1) * 0.5) + noise(x * 0.4 + 9, z * 0.4) * 0.6;
    const k = lerp(0.6, 1.3, clamp(lit, 0, 1));
    cards[Math.floor(r() * 4) % 4].push({ p: new THREE.Vector3(x, y, z), q, s: new THREE.Vector3(size, size, 1), c: [k * 1.08, k * 1.05, k * (0.8 + 0.25 * (1 - lit))] });
  };
  TREES.forEach((tr) => {
    const R = tr.kind === 'willow' ? 5.2 : 4.6;
    const n = tr.kind === 'willow' ? 190 : 180;
    for (let i = 0; i < n; i += 1) {
      const a = r() * 6.283, d = R * Math.sqrt(r());
      const f = 1 - (d / R) * (d / R);
      const y = lerp(tr.crown - 0.2 - (1 - f) * 0.9, tr.top - (1 - f) * 2.2, r());
      leaf(tr.x + Math.cos(a) * d, y, tr.z + Math.sin(a) * d, lerp(2.6, 4.0, r()), 0.5);
    }
  });
  // fill between crowns, leaving the intended opening over the water and a few chance gaps
  for (let x = -23; x <= 23; x += 1.55) {
    for (let z = -28; z <= 20; z += 1.55) {
      if (noise(x * 0.19 + 31, z * 0.19 + 17) > 0.83) continue;
      leaf(x + (r() - 0.5) * 1.6, lerp(7.4, 9.4, r()), z + (r() - 0.5) * 1.6, lerp(3.6, 5.0, r()), 0.35);
      // a higher, shadier layer closes the roof behind the first
      leaf(x + (r() - 0.5) * 1.6, lerp(10.2, 12.0, r()), z + (r() - 0.5) * 1.6, lerp(4.6, 6.2, r()), 0.25);
    }
  }
  const strand = (x: number, z: number, top: number, bottom: number, w: number): void => {
    const y0 = Math.max(bottom, terrainY(x, z) + 1.95);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6.283, 0));
    const mid = (top + y0) / 2;
    const painted = toPixel(x, mid, z);
    let c: RGB;
    const seen = painted.depth > 1 && painted.px > 0 && painted.px < IMG_W && painted.py > 0 && painted.py < IMG_H ? plate.srgb(painted.px / IMG_W, painted.py / IMG_H) : null;
    if (seen) {
      // tint the strand toward the canvas colour behind it (card texture averages about 0.45)
      const g = Math.max(0.2, (seen[0] + seen[1] + seen[2]) / 3);
      c = [clamp((seen[0] / g) * 0.95, 0.6, 1.5), clamp((seen[1] / g) * 0.95, 0.6, 1.5), clamp((seen[2] / g) * 0.9, 0.5, 1.4)];
    } else {
      const k = lerp(0.85, 1.4, r());
      c = [k * 1.05, k * 1.06, k * 0.82];
    }
    strands[Math.floor(r() * 2) % 2].push({ p: new THREE.Vector3(x, top, z), q, s: new THREE.Vector3(w, top - y0, 1), c });
  };
  TREES.filter((tr) => tr.kind === 'willow').forEach((tr) => {
    for (let i = 0; i < 64; i += 1) {
      const a = r() * 6.283, d = lerp(1.6, 5.4, Math.sqrt(r()));
      const x = tr.x + Math.cos(a) * d, z = tr.z + Math.sin(a) * d;
      // none in the painter's face, none across the two sky openings
      if (Math.hypot(x, z) < 3.6 || inGap(x, z, 3)) continue;
      if (inGap(x, z) || (pondDist(x, z) < 0.2 && toPixel(x, 2.5, z).px > -200 && toPixel(x, 2.5, z).px < IMG_W + 200 && z > -13)) continue;
      strand(x, z, tr.crown + lerp(-0.2, 0.9, r()), lerp(2.1, 3.6, r()), lerp(1.1, 1.7, r()));
    }
  });
  // the curtain behind the bridge: the vertical strokes that close the top of the canvas
  for (let i = 0; i < 46; i += 1) {
    const x = lerp(-9.5, 9.5, (i + r()) / 46);
    strand(x, lerp(-18.2, -17.3, r()), lerp(6.0, 7.0, r()), lerp(2.25, 3.3, r()), lerp(1.2, 1.7, r()));
  }
  const fill = (list: Card[], geo: THREE.BufferGeometry, name: string): void => {
    const mesh = new THREE.InstancedMesh(geo, cardMat, list.length);
    mesh.name = name;
    list.forEach((c, i) => {
      M.compose(c.p, c.q, c.s);
      mesh.setMatrixAt(i, M);
      mesh.setColorAt(i, col.setRGB(c.c[0], c.c[1], c.c[2]));
    });
    mesh.castShadow = true;
    group.add(mesh);
  };
  // ---- flowering shrubs and climbing roses ---------------------------------------------------
  // Loose sprays of small leaves on cards turned every way, over a small dark heart; no enclosing hull.
  const bush: Card[][] = [[], [], [], []];
  const SUN = new THREE.Vector3(-0.38, 0.86, 0.26).normalize();
  // tints multiply the leaf texture: viridian shade, warm and cool moss, sunlit yellow-green, ochre
  const T_VIR: RGB = [0.26, 0.5, 0.62], T_COOL: RGB = [0.5, 0.74, 0.74], T_MOSS: RGB = [0.84, 0.86, 0.58], T_LIT: RGB = [1.1, 1.2, 0.8], T_OCHRE: RGB = [1.9, 1.4, 0.6];
  const Z1 = new THREE.Vector3(0, 0, 1);
  const dir = new THREE.Vector3(), nrm = new THREE.Vector3();
  const tuft = (cx: number, cy: number, cz: number, rad: number, n: number, flat: number, floor: number, overPath = false): void => {
    for (let i = 0; i < n; i += 1) {
      const a = r() * 6.283, up = lerp(-0.45, 1, r());
      const h = Math.sqrt(Math.max(0, 1 - up * up));
      dir.set(Math.cos(a) * h, up, Math.sin(a) * h);
      const d = rad * lerp(0.2, 1.08, Math.sqrt(r()));
      const x = cx + dir.x * d, y = cy + dir.y * d * flat, z = cz + dir.z * d;
      if (y < floor + 0.12 || (!overPath && pathDist(x, z) < 1.14)) continue;
      nrm.set(dir.x + (r() - 0.5) * 1.5, dir.y + (r() - 0.5) * 1.5, dir.z + (r() - 0.5) * 1.5).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(Z1, nrm).multiply(new THREE.Quaternion().setFromAxisAngle(Z1, r() * 6.283));
      const lit = clamp(0.5 + 0.42 * dir.dot(SUN) + (noise(x * 1.7 + 3, z * 1.7 + y * 1.3) - 0.5) * 0.7 - (1 - d / rad) * 0.25, 0, 1);
      let c: RGB = lit < 0.38 ? mixC(T_VIR, T_COOL, lit / 0.38) : lit < 0.72 ? mixC(T_COOL, T_MOSS, (lit - 0.38) / 0.34) : mixC(T_MOSS, T_LIT, (lit - 0.72) / 0.28);
      const fleck = r();
      if (fleck < 0.07) c = mixC(c, T_OCHRE, 0.7);
      else if (fleck < 0.2) c = mixC(c, r() < 0.5 ? T_VIR : T_MOSS, 0.5);
      c = mulC(c, lerp(0.82, 1.16, r()));
      const size = rad * lerp(0.7, 1.45, r());
      bush[Math.floor(r() * 4) % 4].push({ p: new THREE.Vector3(x, y, z), q, s: new THREE.Vector3(size, size * lerp(0.75, 1.05, r()), 1), c });
    }
  };
  // dark hearts: small noisy lumps well inside the leaves so the sprays never read as see-through
  const core = new Mesher();
  const ball = new THREE.SphereGeometry(1, 7, 5);
  const bp = ball.getAttribute('position') as THREE.BufferAttribute;
  const bi = ball.getIndex() as THREE.BufferAttribute;
  const H_DARK = C(0.2, 0.36, 0.28), H_MOSS = C(0.34, 0.44, 0.22), H_VIOLET = C(0.3, 0.3, 0.38);
  const heart = (cx: number, cy: number, cz: number, rad: number, flat: number): void => {
    const base = core.pos.length / 3;
    for (let i = 0; i < bp.count; i += 1) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i);
      const k = rad * (0.72 + 0.5 * noise(cx * 3 + x * 1.9 + 7, cz * 3 + z * 1.9 + y * 2.3));
      const n = noise(cx + x * 2.6, cz + z * 2.6 + y * 3.1);
      const c = mulC(n > 0.6 ? mixC(H_DARK, H_MOSS, 0.8) : n < 0.3 ? mixC(H_DARK, H_VIOLET, 0.6) : H_DARK, 0.75 + 0.5 * clamp(y * 0.5 + 0.5, 0, 1));
      core.vert([cx + x * k, cy + y * k * flat, cz + z * k], Math.atan2(z, x) / 3.1416, y * 0.5 + cy * 0.2, c);
    }
    for (let i = 0; i < bi.count; i += 3) core.tri(base + bi.getX(i), base + bi.getX(i + 1), base + bi.getX(i + 2));
  };
  ball.dispose();
  const ROSES: RGB[][] = [
    [C(0.66, 0.34, 0.45), C(0.9, 0.56, 0.64), C(0.98, 0.8, 0.82)], // rose: shadow, body, light
    [C(0.78, 0.66, 0.66), C(0.96, 0.88, 0.82), C(1.0, 0.97, 0.92)], // cream
    [C(0.6, 0.28, 0.4), C(0.84, 0.44, 0.56), C(0.97, 0.72, 0.76)], // madder
  ];
  const spray = (x: number, y: number, z: number, spread: number, n: number, fam: RGB[]): void => {
    for (let i = 0; i < n; i += 1) {
      const t = r();
      const c = t < 0.3 ? fam[0] : t < 0.75 ? fam[1] : fam[2];
      dabs.push({ x: x + (r() - 0.5) * spread, y: y + (r() - 0.5) * spread * 0.8 + (t - 0.5) * 0.06, z: z + (r() - 0.5) * spread, s: lerp(0.032, 0.062, r()), c: mulC(c, lerp(0.92, 1.06, r())) });
    }
  };
  SHRUBS.forEach(([sx, sz, sr], si) => {
    const y0 = terrainY(sx, sz);
    const fam = ROSES[si % ROSES.length];
    const tall = lerp(0.85, 1.35, r());
    // uneven lobes: one main mass off centre, lower skirts, a high shoulder
    const lobes = 5 + Math.floor(r() * 3);
    const tips: [number, number, number, number][] = [];
    for (let i = 0; i < lobes; i += 1) {
      const a = r() * 6.283, d = i === 0 ? sr * 0.15 : sr * lerp(0.3, 0.72, r());
      const rad = sr * (i === 0 ? lerp(0.55, 0.68, r()) : lerp(0.3, 0.5, r()));
      const flat = lerp(0.7, 1.15, r());
      const lx = sx + Math.cos(a) * d, lz = sz + Math.sin(a) * d;
      const ly = y0 + rad * flat * 0.75 + (i === 0 ? sr * 0.35 : sr * lerp(0, 0.95, r())) * tall;
      heart(lx, Math.max(y0 + rad * 0.4, ly - rad * 0.12), lz, rad * 0.44, flat);
      tuft(lx, ly, lz, rad, Math.round(18 + rad * 20), flat, y0);
      tips.push([lx, ly, lz, rad]);
    }
    // long canes arching out of the mass, each a string of small sprays
    const canes = 2 + Math.floor(r() * 3);
    for (let i = 0; i < canes; i += 1) {
      const a = r() * 6.283, reach = sr * lerp(0.7, 1.12, r()), rise = sr * lerp(1.2, 2.1, r()) * tall;
      for (let k = 1; k <= 4; k += 1) {
        const q = k / 4;
        const cx = sx + Math.cos(a) * reach * q, cz = sz + Math.sin(a) * reach * q;
        const cy = y0 + sr * 0.6 + rise * Math.sin(q * 2.2) * 0.8;
        tuft(cx, cy, cz, sr * lerp(0.2, 0.3, r()), 5, 0.8, y0);
        if (k >= 3 && r() < 0.6 && pathDist(cx, cz) > 1.2) spray(cx, cy + 0.05, cz, 0.22, 2 + Math.floor(r() * 2), fam);
      }
    }
    // a few touches of bloom, gathered rather than sprinkled
    const sprays = 3 + Math.floor(r() * 3);
    for (let i = 0; i < sprays; i += 1) {
      const [lx, ly, lz, rad] = tips[Math.floor(r() * tips.length)];
      const a = r() * 6.283, up = lerp(0.15, 0.9, r());
      const h = Math.sqrt(1 - up * up) * rad * 1.02;
      const bx = lx + Math.cos(a) * h, bz = lz + Math.sin(a) * h;
      if (pathDist(bx, bz) < 1.2) continue;
      spray(bx, ly + up * rad, bz, rad * 0.5, 3 + Math.floor(r() * 3), fam);
    }
  });
  // the climbers on the arches arrive as small masses from garden.ts
  for (const b of extraBlobs) tuft(b.x, b.y, b.z, b.s, Math.round(5 + b.s * 12), 0.9, -9, true);
  bush.forEach((l, i) => fill(l, cardGeos[i], 'shrub-cards-' + i));
  const hearts = new THREE.Mesh(core.build(), paintMat);
  hearts.name = 'leaf-masses';
  hearts.castShadow = true;
  group.add(hearts);

  // ---- blooms: every touch is two crossed brush dabs, fixed in the world ---------------------
  const dabTex = dabAtlas();
  const dabMat = new THREE.MeshBasicMaterial({ map: dabTex, alphaTest: 0.5, side: THREE.DoubleSide });
  dabMat.addEventListener('dispose', () => dabTex.dispose());
  const dabLists: Card[][] = [[], [], [], []];
  const QX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  for (const b of dabs) {
    // rounded blots for roses, longer flags for iris; the second card is the same touch in shadow
    const round = b.s < 0.066 && b.c[2] > b.c[1] * 0.55;
    const q = new THREE.Quaternion().setFromEuler(E.set((r() - 0.5) * 1.6, r() * 6.283, (r() - 0.5) * 1.6));
    const size = b.s * 3.1;
    const cellA = (round ? 0 : 2) + (r() < 0.5 ? 0 : 1), cellB = (round ? 0 : 2) + (r() < 0.5 ? 0 : 1);
    dabLists[cellA].push({ p: new THREE.Vector3(b.x, b.y, b.z), q, s: new THREE.Vector3(size, size, 1), c: b.c });
    dabLists[cellB].push({ p: new THREE.Vector3(b.x, b.y - b.s * 0.25, b.z), q: q.clone().multiply(QX), s: new THREE.Vector3(size * 0.9, size * 0.9, 1), c: mixC(mulC(b.c, 0.8), [b.c[0] * 0.6, b.c[1] * 0.55, b.c[2] * 0.75], 0.4) });
  }
  dabLists.forEach((l, i) => {
    const cx = i % DAB_CELLS, cy = Math.floor(i / DAB_CELLS);
    const mesh = new THREE.InstancedMesh(cell(cx / DAB_CELLS, cy / DAB_CELLS, (cx + 1) / DAB_CELLS, (cy + 1) / DAB_CELLS), dabMat, l.length);
    mesh.name = 'blooms-' + i;
    l.forEach((c, k) => {
      M.compose(c.p, c.q, c.s);
      mesh.setMatrixAt(k, M);
      mesh.setColorAt(k, col.setRGB(c.c[0], c.c[1], c.c[2]));
    });
    group.add(mesh);
  });

  cards.forEach((l, i) => fill(l, cardGeos[i], 'canopy-cards-' + i));
  strands.forEach((l, i) => fill(l, strandGeos[i], 'willow-strands-' + i));
  counts.canopyCards = cards.reduce((a, l) => a + l.length, 0);
  counts.willowStrands = strands.reduce((a, l) => a + l.length, 0);
  counts.leafMasses = bush.reduce((a, l) => a + l.length, 0);
  counts.blooms = dabs.length;

  // ---- hedges: bumpy walls of foliage; the one behind the bridge carries the canvas ---------
  const hm = new Mesher();
  const hedge = (ax: number, az: number, bx: number, bz: number, height: number, project: boolean): void => {
    const len = Math.hypot(bx - ax, bz - az);
    const cols = Math.ceil(len / 0.55), rows = 9;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    const base = hm.pos.length / 3;
    for (let i = 0; i <= cols; i += 1) {
      const s = (i / cols) * len;
      const hx = ax + ((bx - ax) * i) / cols, hz = az + ((bz - az) * i) / cols;
      const top = height * (0.86 + 0.28 * noise(hx * 0.6 + 5, hz * 0.6 + 2));
      for (let j = 0; j <= rows; j += 1) {
        const y = -0.3 + (top + 0.3) * (j / rows);
        const bump = (noise(s * 0.8 + 3, y * 1.1 + ax) - 0.5) * 1.0 + (noise(s * 2.3, y * 2.6 + az) - 0.5) * 0.35 - 0.25 * smooth(j / rows);
        const x = hx + nx * bump, z = hz + nz * bump;
        let u: number, v: number;
        if (project) {
          const p = toPixel(x, y, z);
          u = p.px / IMG_W;
          v = 1 - p.py / IMG_H;
        } else {
          u = s / 8.5;
          v = 0.62 + 0.36 * (y / height);
        }
        const k = project ? 1 : lerp(0.72, 1.0, j / rows);
        hm.vert([x, y, z], u, v, [k, k, k]);
      }
    }
    for (let i = 0; i < cols; i += 1) {
      for (let j = 0; j < rows; j += 1) {
        const a = base + i * (rows + 1) + j, b = a + rows + 1;
        hm.idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  };
  const HX = BOUNDS.x1 + 1.0, HZ0 = -18.7, HZ1 = BOUNDS.z1 + 1.9;
  hedge(-HX, HZ0, HX, HZ0, 4.7, true);
  hedge(HX, HZ0, HX, HZ1, 4.2, false);
  hedge(-HX, HZ1, -HX, HZ0, 4.2, false);
  hedge(-2.3, HZ1, -HX, HZ1, 3.9, false);
  hedge(HX, HZ1, 3.3, HZ1, 3.9, false);
  const hedgeMat = new THREE.MeshLambertMaterial({ map: tex.plate, vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(1.2, 1.2, 1.2) });
  const hedges = new THREE.Mesh(hm.build(), hedgeMat);
  hedges.name = 'hedges';
  hedges.receiveShadow = true;
  group.add(hedges);

  // ---- distant ring of trees and the sky seen through the gaps -------------------------------
  const ringGeo = new THREE.CylinderGeometry(27, 27, 15.5, 56, 1, true);
  const ruv = ringGeo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < ruv.count; i += 1) ruv.setXY(i, ruv.getX(i) * 6, 0.63 + 0.36 * ruv.getY(i));
  const ringMat = new THREE.MeshBasicMaterial({ map: tex.plate, side: THREE.BackSide, color: new THREE.Color(0.8, 0.88, 0.82) });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 7.2;
  ring.name = 'far-trees';
  group.add(ring);

  const skyGeo = new THREE.SphereGeometry(90, 28, 14);
  const sp = skyGeo.getAttribute('position') as THREE.BufferAttribute;
  const sc = new Float32Array(sp.count * 3);
  const ZEN = C(0.9, 0.93, 0.86), HOR = C(0.96, 0.94, 0.8), MIST = C(0.93, 0.9, 0.88);
  for (let i = 0; i < sp.count; i += 1) {
    const hgt = clamp(sp.getY(i) / 90, 0, 1);
    const n = noise(sp.getX(i) * 0.06 + 4, sp.getZ(i) * 0.06 + 8);
    sc.set(mixC(mixC(HOR, ZEN, smooth(hgt * 1.2)), MIST, n * 0.5), i * 3);
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.name = 'sky';
  sky.renderOrder = -1;
  group.add(sky);

  return { group, materials: [bladeMat, dabMat, cardMat, hedgeMat, ringMat, skyMat], iris: irisAnchor.clone(), counts };
}

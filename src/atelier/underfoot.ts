import * as THREE from 'three';
import type { AtelierContext } from './index';
import views from '../views-walkaround.json';

/*
 * Underfoot: small, painter-true ground details (flowers, stones, grasses, litter)
 * so a visitor who looks down after a walk or jump finds them. One merged,
 * vertex-coloured mesh per world.
 *
 * Placement: most worlds place details 1.1–3.1 m ahead of their saved walkaround
 * position; each feature's six instances use a triangle of three tight copies plus
 * three looser ones around it, at varied scales. Sainte-Victoire, Toledo and Salisbury
 * instead use hand-placed anchors (PLACED) on the surfaces where their details must
 * read (floor joints, lookout floor, shoreline), with the height from SURFACE.
 */

const V = THREE.Vector3;
type V = THREE.Vector3;
type Col = THREE.Color;
type Key = 'stem' | 'leaf' | 'dark' | 'bloom' | 'bloom2' | 'core' | 'earth' | 'stone' | 'accent' | 'dry';
type Pal = Record<Key, Col>;

export const details: Record<string, readonly string[]> = {
  "flowering-orchard": ["petals", "sprig", "bud", "shoot", "violet"],
  "wheat-cypresses": ["wheat", "poppy", "flax", "stubble", "bent"],
  "harvesters": ["straw", "grain", "rye", "thistle", "cornflower"],
  "song-lark": ["furrow", "larkspur", "daisy", "seedhead", "tare"],
  "snap-the-whip": ["clover", "buttercup", "dock", "trample", "mushroom"],
  "grande-jatte": ["leaf", "goosefoot", "plantain", "whiteclover", "sorrel"],
  "salisbury": ["sedge", "iris", "rush", "meadowsweet", "shingle"],
  "calves": ["hoof", "yarrow", "thistle", "tuft", "oxeye"],
  "landers-peak": ["lupine", "aster", "fescue", "slate", "berry"],
  "oxbow": ["bracken", "lichen", "shale", "goldenrod", "branch"],
  "sainte-victoire": ["sage", "lavender", "chalk", "thyme", "pines"],
  "toledo": ["flint", "rosette", "bend", "bells", "moss"]
};

/* Palette order: stem, leaf, dark, bloom, bloom2, core, earth, stone, accent, dry (sRGB hex). */
const KEYS: Key[] = ['stem', 'leaf', 'dark', 'bloom', 'bloom2', 'core', 'earth', 'stone', 'accent', 'dry'];
const HEX: Record<string, string[]> = {
  'flowering-orchard': ['#5a4636', '#7f9b5c', '#4a5e34', '#f6dde3', '#e38fa8', '#e9c24f', '#6f604c', '#a39785', '#7b5ca8', '#b9a77a'],
  'wheat-cypresses': ['#8b7a3c', '#a3a651', '#4d5a2b', '#c8372d', '#6e2420', '#2a2520', '#c7a45c', '#b8a27a', '#5e7fb8', '#d7b765'],
  'harvesters': ['#9a8a4a', '#8d9461', '#5b6240', '#7c5aa8', '#b59ad6', '#d9c15a', '#8a6e4a', '#9c8f7a', '#4f78c4', '#e2c27a'],
  'song-lark': ['#6b7f3e', '#7fa04f', '#3f5a2a', '#3d4fb0', '#7a8ee0', '#f2d36b', '#7b5a3c', '#a89678', '#f7f3e8', '#cdbb8c'],
  'snap-the-whip': ['#4f7a36', '#5e9a3a', '#2f5a2a', '#f2d12c', '#d8a51f', '#fff3b0', '#5b4a36', '#8a7f6d', '#a4463f', '#9b6b3f'],
  'grande-jatte': ['#4d6b3a', '#6f9a4a', '#2f4d3a', '#f3f0dd', '#b7c58b', '#e5c46a', '#5d5b4c', '#8d9099', '#b04a3a', '#a3a06c'],
  'salisbury': ['#6f7f3a', '#5f7a3c', '#33452a', '#6a6fc2', '#3e3f96', '#f0c53a', '#5e5346', '#7b766a', '#efe6c8', '#a09a6a'],
  'calves': ['#7a7a48', '#7e9a58', '#4d6035', '#f0ece0', '#d6cfb8', '#f2c84a', '#5f4b38', '#948a78', '#c7a36b', '#b09c6e'],
  'landers-peak': ['#56704a', '#6d8a5c', '#34462f', '#3f57b8', '#b48ad0', '#efc94c', '#6c6558', '#6e7785', '#a3283a', '#a7a08a'],
  'oxbow': ['#6b5a3a', '#7b8a3a', '#56612c', '#e7b43a', '#c98a28', '#8f6a2f', '#6b5a48', '#5d6066', '#9ca08f', '#b67a3c'],
  'sainte-victoire': ['#6d7a5a', '#8c9a7a', '#4f5f3f', '#8b6fc4', '#a993d8', '#d8d2c4', '#8a6e4e', '#e6e1d3', '#efeee6', '#7c8a3a'],
  'toledo': ['#6c6a5a', '#7c8f5a', '#3c4a3a', '#7c4fa0', '#a98ed0', '#2d2d2d', '#7e6a52', '#4d4f55', '#d8d0c4', '#b8843e']
};

/* ---------- geometry accumulation ---------- */

class Geo {
  pos: number[] = [];
  col: number[] = [];
  tris = 0;

  tri(a: V, b: V, c: V, ca: Col, cb: Col, cc: Col): void {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
    this.tris++;
  }

  grid(rows: V[][], cols: Col[][]): void {
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j + 1 < rows[i].length; j++) {
        const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1];
        const ca = cols[i][j], cb = cols[i + 1][j], cc = cols[i + 1][j + 1], cd = cols[i][j + 1];
        this.tri(a, b, c, ca, cb, cc);
        this.tri(a, c, d, ca, cc, cd);
      }
    }
  }
}

interface Ctx {
  g: Geo;
  r: () => number;
  p: Pal;
  o: V;
  s: number;
  world: string;
}

/* Lengths and radii are local metres (scaled by the instance). Points come from L(). */
const L = (c: Ctx, x: number, y: number, z: number): V => new V(c.o.x + x * c.s, c.o.y + y * c.s, c.o.z + z * c.s);
const D = (a: number): V => new V(Math.cos(a), 0, Math.sin(a));

function T(c: Ctx, col: Col, amt = 0.08): Col {
  const k = 1 + (c.r() * 2 - 1) * amt;
  return new THREE.Color(Math.min(1, col.r * k), Math.min(1, col.g * k), Math.min(1, col.b * k));
}

function tube(c: Ctx, pts: V[], rad: number[], sides: number, col: (i: number) => Col): void {
  const rows: V[][] = [], cols: Col[][] = [];
  const X = new V(1, 0, 0), Y = new V(0, 1, 0);
  for (let i = 0; i < pts.length; i++) {
    const t = pts[Math.min(i + 1, pts.length - 1)].clone().sub(pts[Math.max(i - 1, 0)]).normalize();
    const n = new V().crossVectors(t, Math.abs(t.y) > 0.9 ? X : Y).normalize();
    const b = new V().crossVectors(n, t).normalize();
    const row: V[] = [], cr: Col[] = [], k = col(i), rr = rad[i] * c.s;
    for (let j = 0; j <= sides; j++) {
      const a = (Math.PI * 2 * j) / sides;
      row.push(pts[i].clone().addScaledVector(n, Math.cos(a) * rr).addScaledVector(b, Math.sin(a) * rr));
      cr.push(k);
    }
    rows.push(row);
    cols.push(cr);
  }
  c.g.grid(rows, cols);
}

function rod(c: Ctx, pts: V[], r0: number, r1: number, sides: number, col: Col | ((i: number) => Col)): void {
  const rad = pts.map((_, i) => r0 + ((r1 - r0) * i) / Math.max(1, pts.length - 1));
  tube(c, pts, rad, sides, typeof col === 'function' ? col : () => col);
}

function bez(a: V, k: V, b: V, n: number): V[] {
  const out: V[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push(new V(
      u * u * a.x + 2 * u * t * k.x + t * t * b.x,
      u * u * a.y + 2 * u * t * k.y + t * t * b.y,
      u * u * a.z + 2 * u * t * k.z + t * t * b.z));
  }
  return out;
}

function blob(c: Ctx, ctr: V, rad: V, seg: number, col: (p: V) => Col, jit = 0): void {
  const kx = 1 + (c.r() * 2 - 1) * jit, ky = 1 + (c.r() * 2 - 1) * jit, kz = 1 + (c.r() * 2 - 1) * jit;
  const rows: V[][] = [], cols: Col[][] = [];
  for (let i = 0; i <= seg; i++) {
    const th = (Math.PI * i) / seg, row: V[] = [], cr: Col[] = [];
    for (let j = 0; j <= seg * 2; j++) {
      const ph = (Math.PI * j) / seg;
      const p = new V(
        ctr.x + Math.sin(th) * Math.cos(ph) * rad.x * c.s * kx,
        ctr.y + Math.cos(th) * rad.y * c.s * ky,
        ctr.z + Math.sin(th) * Math.sin(ph) * rad.z * c.s * kz);
      row.push(p);
      cr.push(col(p));
    }
    rows.push(row);
    cols.push(cr);
  }
  c.g.grid(rows, cols);
}

/* Folded, tapering leaf or petal: 5 columns (edge, fold, midrib, fold, edge), pinched base and tip. */
function leaf(c: Ctx, base: V, dir: V, len: number, wid: number, bend: number, sway: number, fold: number, col: Col, rib: Col, cols: number): void {
  const d = dir.clone().setY(0).normalize();
  const side = new V().crossVectors(new V(0, 1, 0), d).normalize();
  const N = 4;
  const rows: V[][] = [], cc: Col[][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const w = wid * c.s * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8);
    const cen = base.clone().addScaledVector(d, len * c.s * t).addScaledVector(side, sway * len * c.s * t * t);
    cen.y += bend * len * c.s * t * t;
    const row: V[] = [], crow: Col[] = [];
    for (let j = 0; j < cols; j++) {
      const sv = cols === 1 ? 0 : -1 + (2 * j) / (cols - 1);
      row.push(cen.clone().addScaledVector(side, sv * w).add(new V(0, Math.abs(sv) * fold * w, 0)));
      crow.push(Math.abs(sv) < 1e-6 ? rib : col);
    }
    rows.push(row);
    cc.push(crow);
  }
  c.g.grid(rows, cc);
}

/* Radial flower: n petal cups around ctr plus a pollen/core ball. */
function flower(c: Ctx, ctr: V, n: number, len: number, wid: number, bend: number, fold: number, petal: Col, rib: Col, core: Col, coreR: number, ph = 0): void {
  for (let k = 0; k < n; k++) {
    const a = ph + (Math.PI * 2 * k) / n + (c.r() - 0.5) * 0.3;
    leaf(c, ctr, D(a), len, wid, bend, 0, fold, T(c, petal), rib, 3);
  }
  blob(c, ctr.clone().add(new V(0, len * 0.08 * c.s, 0)), new V(coreR, coreR * 0.7, coreR), 3, () => core);
}

/* Pebble or chunk: lumpy ellipsoid, lit on top. */
function stone(c: Ctx, ctr: V, rad: V, base: Col, lit: Col): void {
  blob(c, ctr, rad, 3, (p) => (p.y > ctr.y ? T(c, lit, 0.1) : T(c, base, 0.1)), 0.45);
}

/* ---------- the 59 distinct detail generators (thistle shared, two variants) ---------- */

const G: Record<string, (c: Ctx) => void> = {
  // flowering-orchard
  petals: (c) => {
    for (let k = 0; k < 9; k++) {
      const a = c.r() * Math.PI * 2, d = 0.02 + c.r() * 0.15;
      leaf(c, L(c, Math.cos(a) * d, 0.006, Math.sin(a) * d), D(a + c.r()), 0.05, 0.03, 0.02, 0, 0.9, T(c, c.p.bloom), c.p.bloom2, 5);
    }
  },
  sprig: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.02, 0.15, 0), L(c, 0.05, 0.3, 0.02), 6);
    rod(c, pts, 0.006, 0.003, 5, c.p.stem);
    for (const i of [2, 4]) {
      const a = c.r() * Math.PI * 2;
      const tip = pts[i].clone().add(D(a).multiplyScalar(0.05 * c.s)).add(new V(0, 0.03 * c.s, 0));
      rod(c, [pts[i], pts[i].clone().add(new V(0, 0.015 * c.s, 0)), tip], 0.0028, 0.0016, 4, c.p.dark);
      flower(c, tip, 5, 0.03, 0.02, 0.5, 0.6, c.p.bloom, c.p.bloom2, c.p.core, 0.007);
    }
    flower(c, pts[6], 5, 0.03, 0.02, 0.5, 0.6, c.p.bloom, c.p.bloom2, c.p.core, 0.007, 0.6);
  },
  bud: (c) => {
    const pts = [L(c, 0, 0, 0), L(c, 0, 0.05, 0), L(c, 0.01, 0.09, 0)];
    rod(c, pts, 0.004, 0.003, 4, c.p.stem);
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1;
      blob(c, pts[2].clone().add(new V(Math.cos(a) * 0.01 * c.s, 0.01 * c.s, Math.sin(a) * 0.01 * c.s)), new V(0.012, 0.016, 0.012), 3, () => T(c, c.p.bloom2));
    }
    for (let k = 0; k < 3; k++) leaf(c, pts[0], D(k * 2.1 + 0.5), 0.035, 0.012, 0.9, 0, 0.7, c.p.leaf, c.p.dark, 3);
  },
  shoot: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.02, 0.14, 0), L(c, 0.07, 0.28, 0.02), 6);
    rod(c, pts, 0.006, 0.0015, 6, T(c, c.p.leaf, 0.1));
    for (let i = 1; i < 6; i += 2) leaf(c, pts[i], D(i % 4 === 1 ? 0.3 : Math.PI + 0.3), 0.04, 0.012, 0.4, 0, 0.4, c.p.leaf, c.p.dark, 3);
  },
  violet: (c) => {
    for (let k = 0; k < 2; k++) blob(c, L(c, (k - 0.5) * 0.03, 0.004, 0), new V(0.024, 0.006, 0.02), 3, () => T(c, c.p.leaf));
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1;
      const base = L(c, Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05);
      const top = base.clone().add(new V(0, 0.05 * c.s, 0));
      rod(c, [base, top], 0.002, 0.0015, 4, c.p.stem);
      flower(c, top, 5, 0.018, 0.012, 0.1, 0.3, c.p.accent, c.p.bloom2, c.p.core, 0.004);
    }
  },

  // wheat-cypresses
  wheat: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.005, 0.2, 0), L(c, 0.01, 0.36, 0), 6);
    rod(c, pts, 0.004, 0.002, 4, c.p.stem);
    for (let k = 0; k < 9; k++) blob(c, L(c, (k % 2 ? 1 : -1) * 0.008, 0.24 + k * 0.013, 0), new V(0.007, 0.012, 0.006), 2, () => T(c, c.p.dry, 0.1));
  },
  poppy: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.02, 0.2, 0), L(c, 0, 0.36, 0), 6);
    rod(c, pts, 0.003, 0.0015, 4, c.p.stem);
    flower(c, pts[6], 4, 0.05, 0.05, 0.7, 0.8, c.p.bloom, c.p.bloom2, c.p.core, 0.012, 0.3);
    blob(c, L(c, 0.02, 0.22, 0), new V(0.008, 0.02, 0.008), 3, () => c.p.leaf);
  },
  flax: (c) => {
    for (let k = 0; k < 5; k++) {
      const x = (c.r() - 0.5) * 0.12, z = (c.r() - 0.5) * 0.12, h = 0.28 + c.r() * 0.12;
      const pts = bez(L(c, x, 0, z), L(c, x + 0.01, h * 0.6, z), L(c, x + 0.03 * (c.r() - 0.5), h, z + 0.02), 4);
      rod(c, pts, 0.0018, 0.001, 4, c.p.stem);
      flower(c, pts[4], 5, 0.02, 0.012, 0.05, 0.1, c.p.accent, c.p.accent, c.p.core, 0.004, k);
    }
  },
  stubble: (c) => {
    for (let k = 0; k < 14; k++) {
      const x = (c.r() - 0.5) * 0.22, z = (c.r() - 0.5) * 0.22, h = 0.03 + c.r() * 0.03, lean = (c.r() - 0.5) * 0.02;
      rod(c, [L(c, x, 0, z), L(c, x + lean, h, z)], 0.005, 0.0045, 4, T(c, c.p.dry, 0.12));
    }
  },
  bent: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.38, 0), L(c, 0.2, 0.02, 0.05), 8);
    rod(c, pts, 0.0035, 0.0018, 4, c.p.dry);
    for (let k = 2; k < 7; k += 2) leaf(c, pts[k], D(0.5 * k), 0.08, 0.012, 0, 0, 0.6, T(c, c.p.dry), c.p.stem, 3);
  },

  // harvesters
  straw: (c) => {
    for (let k = 0; k < 6; k++) {
      const a = c.r() * Math.PI * 2, x = (c.r() - 0.5) * 0.14, z = (c.r() - 0.5) * 0.14;
      const pts: V[] = [];
      for (let i = 0; i <= 7; i++) pts.push(L(c, x + Math.cos(a) * 0.02 * i, 0.008, z + Math.sin(a) * 0.02 * i));
      rod(c, pts, 0.0045, 0.0045, 5, (i) => (i % 3 === 0 ? c.p.dark : T(c, c.p.dry, 0.1)));
    }
  },
  grain: (c) => {
    for (let k = 0; k < 14; k++) blob(c, L(c, (c.r() - 0.5) * 0.2, 0.005, (c.r() - 0.5) * 0.2), new V(0.008, 0.005, 0.005), 2, () => T(c, c.p.dry, 0.15), 0.3);
  },
  rye: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.01, 0.16, 0), L(c, 0, 0.3, 0), 6);
    rod(c, pts, 0.002, 0.0015, 4, c.p.stem);
    for (let k = 0; k < 8; k++) blob(c, L(c, (k % 2 ? 1 : -1) * 0.006, 0.2 + k * 0.012, 0), new V(0.004, 0.008, 0.003), 2, () => T(c, c.p.leaf, 0.1));
    for (let k = 0; k < 4; k++) {
      const a = k * 1.6, base = pts[6].clone();
      rod(c, [base, base.clone().add(new V(Math.cos(a) * 0.02 * c.s, 0.07 * c.s, Math.sin(a) * 0.02 * c.s))], 0.0008, 0.0004, 3, c.p.dry);
    }
  },
  thistle: (c) => {
    if (c.world === 'calves') {
      // low spiny rosette lying on the ground, no stem
      for (let k = 0; k < 6; k++) leaf(c, L(c, 0, 0.004, 0), D(k * 1.05), 0.09, 0.026, 0, 0, 0.25, T(c, c.p.leaf, 0.1), c.p.dark, 4);
      for (let k = 0; k < 6; k++) {
        const a = k * 1.05, base = L(c, Math.cos(a) * 0.06, 0.006, Math.sin(a) * 0.06);
        rod(c, [base, base.clone().add(new V(0, 0.01 * c.s, 0))], 0.0015, 0.0008, 3, c.p.dark);
      }
      return;
    }
    // tall stem with a spiny purple head
    const pts = bez(L(c, 0, 0, 0), L(c, 0.02, 0.2, 0), L(c, 0, 0.36, 0), 6);
    rod(c, pts, 0.004, 0.002, 5, c.p.stem);
    const head = pts[6].clone().add(new V(0, 0.02 * c.s, 0));
    blob(c, head, new V(0.02, 0.02, 0.02), 3, () => T(c, c.p.bloom));
    for (let k = 0; k < 12; k++) {
      const a = k * 0.52;
      const dir = new V(Math.cos(a), 0.6, Math.sin(a)).normalize();
      const start = head.clone().addScaledVector(dir, 0.012 * c.s);
      rod(c, [start, start.clone().addScaledVector(dir, 0.03 * c.s)], 0.002, 0.0006, 3, c.p.dark);
    }
  },
  cornflower: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.01, 0.1, 0), L(c, 0, 0.2, 0), 5);
    rod(c, pts, 0.0025, 0.002, 4, c.p.stem);
    flower(c, pts[5], 8, 0.024, 0.006, 0.15, 0.25, c.p.accent, c.p.bloom2, c.p.dark, 0.005);
  },

  // song-lark
  furrow: (c) => {
    for (let k = 0; k < 3; k++) {
      const z = (k - 1) * 0.06;
      blob(c, L(c, 0, 0.012, z), new V(0.1, 0.012, 0.022), 3, (p) => (p.y > c.o.y + 0.006 ? T(c, c.p.earth) : c.p.dark), 0.25);
      blob(c, L(c, 0, 0.002, z + 0.03), new V(0.09, 0.004, 0.008), 2, () => c.p.dark);
    }
  },
  larkspur: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.2, 0), L(c, 0.01, 0.38, 0), 8);
    rod(c, pts, 0.0035, 0.0015, 4, c.p.leaf);
    for (let k = 0; k < 6; k++) flower(c, pts[3 + Math.floor(k * 0.7)], 5, 0.02, 0.012, 0, 0.5, c.p.bloom, c.p.bloom2, c.p.core, 0.004, k);
  },
  daisy: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.03, 0), L(c, 0.005, 0.06, 0), 3);
    rod(c, pts, 0.003, 0.002, 4, c.p.leaf);
    flower(c, pts[3], 12, 0.03, 0.009, 0, 0.05, c.p.accent, c.p.dry, c.p.core, 0.012);
    leaf(c, pts[0], D(0.3), 0.07, 0.03, 0, 0, 0.1, c.p.leaf, c.p.dark, 5);
  },
  seedhead: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.1, 0), L(c, 0, 0.2, 0), 3);
    rod(c, pts, 0.003, 0.002, 4, c.p.stem);
    const top = pts[3];
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9;
      const dir = new V(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.6).normalize();
      const end = top.clone().addScaledVector(dir, 0.06 * c.s);
      rod(c, [top, end], 0.0012, 0.0012, 3, c.p.dry);
      blob(c, end, new V(0.008, 0.008, 0.008), 2, () => T(c, c.p.dry, 0.1));
    }
  },
  tare: (c) => {
    rod(c, [L(c, -0.08, 0.012, 0), L(c, 0.08, 0.012, 0)], 0.0025, 0.002, 4, c.p.stem);
    for (let k = 0; k < 3; k++) blob(c, L(c, (k - 1) * 0.045, 0.012, 0.01 * (k % 2)), new V(0.03, 0.006, 0.007), 3, () => T(c, c.p.leaf, 0.12), 0.1);
    const hel: V[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = i * 0.7, rr = 0.012 - i * 0.0005;
      hel.push(L(c, 0.1 + Math.cos(a) * rr, 0.04 + i * 0.004, Math.sin(a) * rr));
    }
    rod(c, hel, 0.0013, 0.0008, 3, c.p.stem);
  },

  // snap-the-whip
  clover: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.01, 0.05, 0), L(c, 0.02, 0.1, 0), 3);
    rod(c, pts, 0.0025, 0.002, 4, c.p.stem);
    const top = pts[3];
    for (let k = 0; k < 3; k++) {
      const a = k * 2.094;
      blob(c, top.clone().add(new V(Math.cos(a) * 0.02 * c.s, 0, Math.sin(a) * 0.02 * c.s)), new V(0.016, 0.003, 0.014), 3, (p) => (p.y > top.y ? T(c, c.p.leaf, 0.08) : c.p.dark), 0.1);
    }
    blob(c, top.clone().add(new V(0, 0.004 * c.s, 0)), new V(0.008, 0.008, 0.008), 2, () => c.p.accent);
  },
  buttercup: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.02, 0.12, 0), L(c, 0.02, 0.22, 0), 5);
    rod(c, pts, 0.0025, 0.0018, 4, c.p.leaf);
    flower(c, pts[5], 5, 0.03, 0.03, 0.55, 0.6, c.p.bloom, c.p.bloom2, c.p.core, 0.006, 0.5);
  },
  dock: (c) => {
    for (let k = 0; k < 3; k++) leaf(c, L(c, 0, 0.004, 0), D(k * 2.1 + 0.3), 0.14, 0.035, 0.1, 0, 0.2, T(c, c.p.leaf, 0.1), c.p.dark, 5);
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.2, 0), L(c, 0.01, 0.4, 0), 6);
    rod(c, pts, 0.003, 0.0018, 4, c.p.stem);
    for (let k = 0; k < 5; k++) blob(c, pts[k + 1], new V(0.008, 0.01, 0.007), 2, () => T(c, c.p.dry, 0.1));
  },
  trample: (c) => {
    for (let k = 0; k < 8; k++) blob(c, L(c, (c.r() - 0.5) * 0.22, 0.004, (c.r() - 0.5) * 0.22), new V(0.04, 0.005, 0.025), 3, () => T(c, c.p.leaf, 0.2), 0.4);
    blob(c, L(c, 0, 0.002, 0), new V(0.09, 0.003, 0.06), 3, () => T(c, c.p.earth, 0.1), 0.3);
  },
  mushroom: (c) => {
    rod(c, [L(c, 0, 0, 0), L(c, 0, 0.04, 0), L(c, 0, 0.075, 0)], 0.009, 0.007, 5, c.p.core);
    blob(c, L(c, 0, 0.08, 0), new V(0.045, 0.022, 0.045), 4, (p) => (p.y > c.o.y + 0.08 * c.s ? T(c, c.p.dry) : T(c, c.p.core, 0.05)));
  },

  // grande-jatte
  leaf: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.005, 0.1, 0), L(c, 0, 0.16, 0), 4);
    rod(c, pts, 0.0025, 0.002, 4, c.p.stem);
    for (let k = 0; k < 4; k++) leaf(c, pts[k < 2 ? 3 : 4], D(k * 1.6 + 0.4), 0.09, 0.035, 0.15, 0.05, 0.3, T(c, c.p.leaf), c.p.bloom2, 5);
  },
  goosefoot: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.05, 0), L(c, 0, 0.1, 0), 3);
    rod(c, pts, 0.002, 0.0015, 4, c.p.stem);
    for (let k = 0; k < 3; k++) leaf(c, pts[3], D(k * 2.094), 0.07, 0.04, 0, 0, 0.25, T(c, c.p.dark, 0.1), c.p.leaf, 3);
  },
  plantain: (c) => {
    for (let k = 0; k < 6; k++) leaf(c, L(c, 0, 0.004, 0), D(k * 1.05), 0.12, 0.03, 0, 0, 0.08, T(c, c.p.leaf, 0.1), c.p.dark, 5);
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.1, 0), L(c, 0.005, 0.2, 0), 4);
    rod(c, pts, 0.0018, 0.0012, 4, c.p.stem);
    for (let k = 0; k < 4; k++) blob(c, pts[k + 1], new V(0.005, 0.005, 0.005), 2, () => c.p.dark);
  },
  whiteclover: (c) => {
    rod(c, [L(c, -0.1, 0.008, 0), L(c, 0, 0.008, 0.02), L(c, 0.1, 0.008, -0.01)], 0.0018, 0.0014, 4, c.p.stem);
    for (let k = 0; k < 4; k++) {
      const x = (k - 1.5) * 0.05, head = L(c, x, 0.035, 0.01 * (k % 2));
      rod(c, [L(c, x, 0.008, 0), head], 0.0008, 0.0008, 3, c.p.stem);
      blob(c, head, new V(0.014, 0.012, 0.014), 3, () => T(c, c.p.bloom, 0.04));
    }
  },
  sorrel: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.01, 0.1, 0), L(c, 0, 0.16, 0), 4);
    rod(c, pts, 0.002, 0.0015, 4, c.p.accent);
    leaf(c, pts[4], D(0.2), 0.11, 0.03, 0.25, 0, 0.1, T(c, c.p.leaf), c.p.dark, 5);
    leaf(c, pts[2], D(2.4), 0.04, 0.02, 0.2, 0.3, 0.3, T(c, c.p.leaf), c.p.dark, 3);
    leaf(c, pts[2], D(-2.4), 0.04, 0.02, 0.2, -0.3, 0.3, T(c, c.p.leaf), c.p.dark, 3);
  },

  // salisbury
  sedge: (c) => {
    for (let k = 0; k < 3; k++) {
      const x = (k - 1) * 0.03, z = (c.r() - 0.5) * 0.03;
      rod(c, bez(L(c, x, 0, z), L(c, x + 0.01, 0.18, z), L(c, x + 0.02, 0.34, z), 6), 0.0045, 0.0008, 3, T(c, c.p.leaf, 0.1));
    }
    for (let k = 0; k < 2; k++) leaf(c, L(c, 0, 0.004, 0), D(k * 2.5), 0.14, 0.012, 0.3, 0, 0.2, c.p.leaf, c.p.dark, 3);
  },
  iris: (c) => {
    for (let k = 0; k < 3; k++) leaf(c, L(c, 0, 0.004, 0), D(k * 2.2), 0.3, 0.014, 0.25, 0, 0.5, T(c, c.p.leaf), c.p.dark, 4);
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.1, 0), L(c, 0.02, 0.2, 0), 4);
    rod(c, pts, 0.0025, 0.0018, 4, c.p.stem);
    const top = pts[4];
    for (let k = 0; k < 3; k++) {
      leaf(c, top, D(k * 2.094), 0.05, 0.02, 0.9, 0, 0.7, T(c, c.p.bloom, 0.1), c.p.bloom2, 3);
      leaf(c, top, D(k * 2.094 + 1.047), 0.05, 0.02, -0.4, 0, 0.3, T(c, c.p.bloom2, 0.1), c.p.bloom, 3);
    }
    blob(c, top.clone().add(new V(0, 0.01 * c.s, 0)), new V(0.008, 0.008, 0.008), 2, () => c.p.core);
  },
  rush: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.22, 0), L(c, 0.01, 0.44, 0), 6);
    rod(c, pts, 0.0018, 0.0014, 6, T(c, c.p.leaf, 0.08));
    const top = pts[6];
    for (let k = 0; k < 5; k++) blob(c, top.clone().add(new V(0, -k * 0.012 * c.s, 0)), new V(0.006, 0.005, 0.006), 2, () => T(c, c.p.earth, 0.1));
  },
  meadowsweet: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.05, 0.25, 0), L(c, 0.18, 0.2, 0.03), 7);
    rod(c, pts, 0.003, 0.0015, 4, c.p.stem);
    for (let k = 3; k < 7; k++) {
      for (let m = 0; m < 2; m++) blob(c, pts[k].clone().add(new V(m * 0.012 * c.s, -0.008 * c.s * m, 0)), new V(0.008, 0.008, 0.008), 2, () => T(c, c.p.accent, 0.03));
    }
  },
  shingle: (c) => {
    for (let k = 0; k < 12; k++) {
      const x = (c.r() - 0.5) * 0.24, z = (c.r() - 0.5) * 0.24;
      stone(c, L(c, x, 0.006, z), new V(0.03, 0.012, 0.022), k % 3 === 0 ? c.p.accent : c.p.stone, c.p.accent);
    }
  },

  // calves
  hoof: (c) => {
    for (let k = 0; k < 8; k++) {
      const a = Math.PI * (0.15 + (0.7 * k) / 7);
      blob(c, L(c, Math.cos(a) * 0.06, 0.002, Math.sin(a) * 0.06), new V(0.02, 0.004, 0.016), 2, () => T(c, c.p.earth, 0.1));
      blob(c, L(c, Math.cos(a) * 0.08, 0.008, Math.sin(a) * 0.08), new V(0.012, 0.003, 0.01), 2, () => T(c, c.p.accent, 0.1));
    }
    blob(c, L(c, 0, 0.001, 0), new V(0.02, 0.002, 0.016), 2, () => c.p.dark);
  },
  yarrow: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.1, 0), L(c, 0, 0.18, 0), 4);
    rod(c, pts, 0.002, 0.0015, 4, c.p.stem);
    for (let k = 0; k < 6; k++) leaf(c, pts[1 + (k % 3)], D(k * 1.047), 0.03, 0.008, 0.4, 0, 0.1, T(c, c.p.leaf, 0.1), c.p.dark, 3);
    blob(c, pts[4].clone().add(new V(0, 0.004 * c.s, 0)), new V(0.04, 0.004, 0.04), 3, () => T(c, c.p.bloom, 0.05));
  },
  tuft: (c) => {
    for (let k = 0; k < 9; k++) leaf(c, L(c, 0, 0.02, 0), D(k * 0.7 + c.r() * 0.3), 0.2, 0.008, 0.1, 0, 0.2, T(c, c.p.leaf, 0.1), c.p.dark, 3);
  },
  oxeye: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.1, 0), L(c, 0, 0.2, 0), 4);
    rod(c, pts, 0.002, 0.0016, 4, c.p.stem);
    flower(c, pts[4], 9, 0.03, 0.01, 0.05, 0.15, c.p.bloom, c.p.bloom2, c.p.core, 0.02);
  },

  // landers-peak
  lupine: (c) => {
    for (let k = 0; k < 7; k++) leaf(c, L(c, 0, 0.01, 0), D(k * 0.9), 0.08, 0.014, 0.25, 0, 0.3, T(c, c.p.leaf, 0.1), c.p.dark, 4);
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.15, 0), L(c, 0.01, 0.3, 0), 5);
    rod(c, pts, 0.0025, 0.0018, 4, c.p.stem);
    for (let k = 2; k < 6; k++) flower(c, pts[k], 2, 0.012, 0.01, 0.4, 0.8, c.p.bloom, c.p.bloom2, c.p.core, 0.003, k);
  },
  aster: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.05, 0), L(c, 0, 0.1, 0), 3);
    rod(c, pts, 0.002, 0.0015, 4, c.p.stem);
    flower(c, pts[3], 12, 0.03, 0.005, 0.1, 0.1, c.p.bloom2, c.p.dry, c.p.core, 0.007);
  },
  fescue: (c) => {
    for (let k = 0; k < 12; k++) {
      const a = c.r() * 6.28, d = c.r() * 0.05;
      leaf(c, L(c, Math.cos(a) * d, 0.003, Math.sin(a) * d), D(a + 0.4), 0.2, 0.004, 0.55, 0, 0.1, T(c, c.p.leaf, 0.12), c.p.dark, 3);
    }
  },
  slate: (c) => {
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + c.r() * 0.3, d = 0.02 + c.r() * 0.06;
      leaf(c, L(c, Math.cos(a) * d, 0.002, Math.sin(a) * d), D(a), 0.07, 0.03, 1.0, 0, 0, T(c, c.p.stone, 0.1), c.p.dry, 3);
    }
  },
  berry: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.02, 0.07, 0), L(c, 0.04, 0.14, 0), 4);
    rod(c, pts, 0.002, 0.0015, 4, c.p.stem);
    leaf(c, pts[2], D(0.5), 0.04, 0.02, 0.3, 0, 0.3, T(c, c.p.leaf, 0.1), c.p.dark, 3);
    for (let k = 0; k < 7; k++) {
      const a = k * 0.9;
      blob(c, pts[4].clone().add(new V(Math.cos(a) * 0.012 * c.s, -0.006 * c.s * (k % 2), Math.sin(a) * 0.012 * c.s)), new V(0.01, 0.01, 0.01), 2, () => T(c, c.p.accent, 0.1));
    }
  },

  // oxbow
  bracken: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.02, 0.2, 0), L(c, 0.18, 0.25, 0.04), 8);
    rod(c, pts, 0.0035, 0.0012, 4, c.p.stem);
    for (let i = 1; i < pts.length; i++) {
      const len = 0.05 * (1 - i / 9) + 0.01;
      leaf(c, pts[i], D(i % 2 ? 1.2 : -1.9), len, 0.012, 0.15, 0, 0.3, T(c, c.p.leaf, 0.1), c.p.dark, 3);
    }
  },
  lichen: (c) => {
    for (let k = 0; k < 4; k++) {
      const x = (k % 2 - 0.5) * 0.12, z = (k < 2 ? -0.04 : 0.05) * (c.r() * 0.5 + 0.7), r = 0.04 + c.r() * 0.03;
      blob(c, L(c, x, 0.003, z), new V(r, 0.003, r), 3, () => T(c, c.p.accent, 0.1), 0.2);
      blob(c, L(c, x, 0.006, z), new V(r * 0.6, 0.002, r * 0.6), 3, () => c.p.dry);
    }
  },
  shale: (c) => {
    for (let k = 0; k < 14; k++) {
      const a = c.r() * 6.28, d = c.r() * 0.14;
      leaf(c, L(c, Math.cos(a) * d, 0.002, Math.sin(a) * d), D(a + c.r()), 0.03, 0.012, 0.8, 0, 0, T(c, c.p.stone, 0.12), c.p.dark, 3);
    }
  },
  goldenrod: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0, 0.2, 0), L(c, 0, 0.4, 0), 6);
    rod(c, pts, 0.0035, 0.0018, 4, c.p.stem);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05, s0 = pts[4 + (k % 3)];
      const mid = s0.clone().add(new V(Math.cos(a) * 0.03 * c.s, 0.02 * c.s, Math.sin(a) * 0.03 * c.s));
      const end = s0.clone().add(new V(Math.cos(a) * 0.06 * c.s, -0.03 * c.s, Math.sin(a) * 0.06 * c.s));
      rod(c, [s0, mid, end], 0.0022, 0.0012, 3, c.p.stem);
      for (let m = 0; m < 4; m++) blob(c, end.clone().add(new V(m * 0.007 * c.s, 0, 0)), new V(0.008, 0.006, 0.008), 2, () => T(c, c.p.bloom, 0.08));
    }
  },
  branch: (c) => {
    const main = bez(L(c, -0.15, 0.012, 0), L(c, 0, 0.02, 0.02), L(c, 0.15, 0.012, 0), 6);
    rod(c, main, 0.009, 0.005, 5, T(c, c.p.stem, 0.1));
    for (let k = 0; k < 3; k++) {
      const i = 1 + 2 * k, a = k * 1.2 + 1.5;
      rod(c, [main[i], main[i].clone().add(new V(Math.cos(a) * 0.04 * c.s, 0.03 * c.s, Math.sin(a) * 0.04 * c.s))], 0.005, 0.002, 4, c.p.dark);
    }
  },

  // sainte-victoire
  sage: (c) => {
    for (let k = 0; k < 7; k++) leaf(c, L(c, 0, 0.004, 0), D(k * 0.9 + 0.2), 0.065, 0.03, 0.12, 0, 0.35, T(c, c.p.leaf, 0.1), c.p.accent, 5);
  },
  lavender: (c) => {
    for (let k = 0; k < 4; k++) {
      const x = (k - 1.5) * 0.04, z = (k % 2) * 0.02;
      const pts = bez(L(c, x, 0, z), L(c, x, 0.14, z), L(c, x + 0.005, 0.3, z), 4);
      rod(c, pts, 0.0018, 0.0012, 3, c.p.stem);
      for (let m = 0; m < 5; m++) blob(c, pts[3].clone().add(new V(0, m * 0.012 * c.s, 0)), new V(0.007, 0.006, 0.007), 2, () => T(c, c.p.bloom, 0.08));
    }
  },
  chalk: (c) => {
    for (let k = 0; k < 6; k++) stone(c, L(c, (c.r() - 0.5) * 0.2, 0.01, (c.r() - 0.5) * 0.2), new V(0.03, 0.02, 0.025), c.p.stone, c.p.accent);
  },
  thyme: (c) => {
    for (let k = 0; k < 4; k++) {
      const cx = (k % 2 - 0.5) * 0.12, cz = k < 2 ? -0.05 : 0.05;
      for (let m = 0; m < 6; m++) {
        const a = c.r() * 6.28, d = c.r() * 0.03;
        const p = L(c, cx + Math.cos(a) * d, 0.003, cz + Math.sin(a) * d);
        const dir = new V(Math.cos(a + 1.2), 0.8 + c.r() * 0.4, Math.sin(a + 1.2)).normalize();
        rod(c, [p, p.clone().addScaledVector(dir, 0.03 * c.s)], 0.0018, 0.0012, 3, T(c, c.p.dry, 0.1));
      }
    }
  },
  pines: (c) => {
    for (let k = 0; k < 5; k++) {
      const a = k * 1.25, base = L(c, Math.cos(a) * 0.06, 0.01, Math.sin(a) * 0.06);
      for (let m = 0; m < 3; m++) {
        const b = a + (m - 1) * 0.25;
        rod(c, [base, base.clone().add(new V(Math.cos(b) * 0.05 * c.s, 0.02 * c.s, Math.sin(b) * 0.05 * c.s))], 0.0012, 0.0008, 3, c.p.dark);
      }
    }
    blob(c, L(c, 0, 0.02, 0), new V(0.01, 0.02, 0.01), 3, () => T(c, c.p.earth, 0.08));
  },

  // toledo
  flint: (c) => {
    for (let k = 0; k < 8; k++) stone(c, L(c, (c.r() - 0.5) * 0.2, 0.012, (c.r() - 0.5) * 0.2), new V(0.03, 0.02, 0.025), c.p.stone, c.p.accent);
  },
  rosette: (c) => {
    for (let k = 0; k < 8; k++) leaf(c, L(c, 0, 0.004, 0), D(k * 0.785), 0.09, 0.02, 0, 0, 0.7, T(c, c.p.dry, 0.1), c.p.dark, 3);
  },
  bend: (c) => {
    const pts = bez(L(c, -0.15, 0, 0.02), L(c, 0, 0.24, -0.02), L(c, 0.14, 0.01, 0.03), 7);
    rod(c, pts, 0.004, 0.0015, 4, T(c, c.p.leaf, 0.1));
    for (let k = 0; k < 3; k++) leaf(c, pts[5 - k], D(k * 1.3 + 0.6), 0.07, 0.012, 0.2, 0, 0.25, T(c, c.p.leaf, 0.1), c.p.dark, 3);
  },
  bells: (c) => {
    const pts = bez(L(c, 0, 0, 0), L(c, 0.03, 0.2, 0), L(c, 0.09, 0.25, 0.02), 5);
    rod(c, pts, 0.0025, 0.0018, 4, c.p.stem);
    for (let k = 2; k < 5; k++) {
      const t = pts[k];
      const bell = [t, t.clone().add(new V(0, -0.012 * c.s, 0)), t.clone().add(new V(0, -0.024 * c.s, 0)), t.clone().add(new V(0, -0.03 * c.s, 0))];
      tube(c, bell, [0.001, 0.012, 0.012, 0.005], 6, () => T(c, c.p.bloom2, 0.08));
    }
  },
  moss: (c) => {
    for (let k = 0; k < 18; k++) {
      const a = c.r() * 6.28, d = Math.sqrt(c.r()) * 0.09;
      blob(c, L(c, Math.cos(a) * d, 0.003, Math.sin(a) * d), new V(0.012, 0.01, 0.012), 2, () => T(c, c.p.leaf, 0.12), 0.3);
    }
  }
};

function seeded(key: string): () => number {
  let s = 2166136261;
  for (let i = 0; i < key.length; i++) s = Math.imul(s ^ key.charCodeAt(i), 16777619);
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MAX_TRIANGLES = 20000;
const PER_FEATURE = 6;

/* Hand-placed anchors, one x/z per feature in the order of details[id]. Jitter is added on top.
 * Sainte-Victoire: the near side of the floor where it meets the wall, along the flag joints (z≈5.81, x 5.9–7.95).
 * Toledo: the lookout floor just inside the stones (x 4.8–6.65, z 10.15–10.62), kept within 2.22 m of [6.4, 12].
 * Salisbury: the shoreline (x 0.35–2.4, z -16.60 to -17.10). */
type Anchors = { x: number[]; z: number[] };
const PLACED: Record<string, Anchors | undefined> = {
  'sainte-victoire': { x: [5.95, 6.5, 7.0, 7.5, 7.9], z: [5.8, 5.84, 5.79, 5.83, 5.81] },
  toledo: { x: [4.95, 5.7, 6.35, 5.3, 5.7], z: [10.55, 10.2, 10.5, 10.28, 10.6] },
  salisbury: { x: [0.45, 0.95, 1.4, 1.9, 2.3], z: [-16.68, -16.92, -16.74, -16.98, -16.8] }
};

/* Ground height for the hand-placed worlds: a fixed floor/surface, or the terrain clamped above the water. */
const SURFACE: Record<string, ((x: number, z: number, ground: number) => number) | undefined> = {
  'sainte-victoire': () => 2.28,   // floor at the wall joints
  toledo: () => 4.63,              // lookout floor surface
  salisbury: (_x, _z, g) => Math.max(g, -0.105)   // clear the water surface at -0.1
};

export function underfoot(a: AtelierContext, id: string): void {
  if (!Object.prototype.hasOwnProperty.call(details, id)) return;
  const names = details[id];
  const entry = (views as unknown as Record<string, { walkaround?: { position: number[]; yaw: number } }>)[id];
  const wa = entry?.walkaround;
  if (!wa) return;

  const hex = HEX[id];
  const p = {} as Pal;
  KEYS.forEach((k, i) => { p[k] = new THREE.Color(hex[i]); });

  const yaw = (wa.yaw * Math.PI) / 180;
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);   // forward
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);    // right

  const r = seeded(id);
  const g = new Geo();
  const ctx: Ctx = { g, r, p, o: new V(), s: 1, world: id };
  const features: { name: string; count: number }[] = [];

  const hand = PLACED[id];
  const surface = SURFACE[id];

  names.forEach((name, k) => {
    const gen = G[name];
    if (!gen) throw new Error(`underfoot: no generator for "${name}" in ${id}`);
    let cx: number, cz: number;
    if (hand) {
      // hand anchor with a small irregular jitter
      cx = hand.x[k] + (r() - 0.5) * 0.08;
      cz = hand.z[k] + (r() - 0.5) * 0.08;
    } else {
      const d = 1.1 + (2.0 * (k + 0.5)) / names.length + (r() - 0.5) * 0.1;
      const side = k % 2 ? 1 : -1;
      const lat = side * 0.26 * d * (0.35 + 0.6 * r());
      cx = wa.position[0] + fx * d + rx * lat;
      cz = wa.position[2] + fz * d + rz * lat;
    }
    let count = 0;
    for (let i = 0; i < PER_FEATURE; i++) {
      let x: number, z: number;
      if (hand) {
        x = cx + (r() - 0.5) * 0.12;
        z = cz + (r() - 0.5) * 0.12;
        ctx.s = 0.85 + 0.3 * r();
      } else {
        // three tight copies in a triangle, three looser ones around them
        const ring = i < 3 ? 0.03 + 0.05 * r() : 0.14 + 0.16 * r();
        const ang = i * 2.094 + k * 0.7 + (r() - 0.5) * 0.6;
        x = cx + Math.cos(ang) * ring;
        z = cz + Math.sin(ang) * ring;
        ctx.s = 0.6 + 0.8 * r();   // varied scales
      }
      const gy = a.ground(x, z);
      ctx.o = new V(x, surface ? surface(x, z, gy) : gy, z);
      const before = g.tris;
      gen(ctx);
      count += g.tris - before;
    }
    if (count === 0) throw new Error(`underfoot: "${name}" produced no geometry in ${id}`);
    features.push({ name, count });
  });

  if (g.tris > MAX_TRIANGLES) throw new Error(`underfoot: ${id} has ${g.tris} triangles (limit ${MAX_TRIANGLES})`);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
  geo.computeVertexNormals();

  // independent of the kit: no painted-source reprojection, no shared vertex-colour state
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `underfoot-${id}`;
  mesh.receiveShadow = true;
  mesh.userData = { world: id, triangles: g.tris, features };
  a.group(`underfoot-${id}`).add(mesh);
}

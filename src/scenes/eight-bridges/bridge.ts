import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Mesher, seeded, type V3 } from './mesh';
import { inkWood } from './paint';
import { atDepth, BED, DECK, H, onPlane, PLANK, project, SPANS, W, type P2, type Span } from './plan';

/* ------------------------------------------------------------------ the painted bents */

/**
 * Pile bents Kōrin drew at the joints, traced pile by pile and tie by tie in
 * source pixels (1680 × 768). Piles: [x centre, top row, bottom row, width px].
 * Ties: [x0, x1, row, thickness px]. `water` bents stand in the water under a
 * deck edge (their painted lower end is the water line); `top` bents are pile
 * heads showing above a far deck edge.
 */
interface PaintedBent {
  id: string;
  kind: 'water' | 'top';
  piles: Array<[number, number, number, number]>;
  ties: Array<[number, number, number, number]>;
  /** for `top`: pixel on the deck edge the piles rise behind, and how far behind (m) */
  edge?: P2;
  behind?: P2;
  /** rows within this many px below the deck band: pile continues up under the boards */
  underDeck?: boolean;
}

export const PAINTED_BENTS: PaintedBent[] = [
  {
    id: 'elbow-front',
    kind: 'water',
    piles: [
      [179, 546, 607, 11],
      [204, 546, 607, 11],
      [230, 546, 607, 11],
      [251, 546, 607, 10],
    ],
    ties: [
      [157, 262, 550, 7],
      [161, 266, 582, 9],
    ],
    underDeck: true,
  },
  {
    id: 'elbow-right',
    kind: 'water',
    piles: [
      [309, 497, 525, 10],
      [332, 457, 525, 10],
    ],
    ties: [
      [286, 356, 500, 9],
      [337, 355, 462, 8],
    ],
  },
  {
    id: 'upper-turn-under',
    kind: 'water',
    piles: [
      [542, 226, 256, 9],
      [560, 227, 259, 9],
      [578, 202, 259, 10],
    ],
    ties: [[542, 600, 230, 7]],
  },
  {
    id: 'landing-front',
    kind: 'water',
    piles: [
      [888, 190, 249, 11],
      [920, 190, 249, 11],
      [950, 190, 249, 11],
      [981, 190, 249, 11],
    ],
    ties: [
      [879, 1010, 193, 6],
      [875, 1005, 221, 9],
    ],
    underDeck: true,
  },
  {
    id: 'far-turn-right',
    kind: 'water',
    piles: [
      [1062, 120, 157, 10],
      [1040, 147, 157, 9],
    ],
    ties: [[1032, 1080, 146, 7]],
  },
  {
    id: 'landing-far-heads',
    kind: 'top',
    piles: [
      [566, 80, 103, 9],
      [590, 80, 103, 9],
      [615, 82, 103, 9],
      [636, 82, 103, 9],
    ],
    ties: [],
    edge: [600, 103],
    behind: [0, -0.07],
  },
  {
    id: 'diagonal-head',
    kind: 'top',
    piles: [[476, 169, 186, 9]],
    ties: [[456, 470, 189, 6]],
    edge: [476, 186],
    behind: [-0.07, -0.01],
  },
  {
    id: 'elbow-head',
    kind: 'top',
    piles: [[214, 434, 452, 9]],
    ties: [],
    edge: [214, 454],
    behind: [-0.02, -0.07],
  },
];

/** source-pixel outlines the bridge occupies on the screen (erased from the background paint) */
export function bridgeErasures(): Array<[number, number][]> {
  const band: [number, number][] = [
    [0, 454],
    [213, 454],
    [555, 103],
    [957, 103],
    [1058, 0],
    [1176, 0],
    [995, 190],
    [595, 190],
    [258, 547],
    [0, 547],
  ];
  const out: Array<[number, number][]> = [band.map(([x, y]) => [x / W, y / H] as [number, number])];
  for (const b of PAINTED_BENTS) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [x, t, bt, w] of b.piles) {
      x0 = Math.min(x0, x - w);
      x1 = Math.max(x1, x + w);
      y0 = Math.min(y0, t - 3);
      y1 = Math.max(y1, bt + 3);
    }
    for (const [a, c, y, th] of b.ties) {
      x0 = Math.min(x0, a - 3);
      x1 = Math.max(x1, c + 3);
      y0 = Math.min(y0, y - th);
      y1 = Math.max(y1, y + th);
    }
    out.push(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ].map(([x, y]) => [x / W, y / H] as [number, number]),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ helpers */

const lerp2 = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const v3 = (p: P2, y: number): V3 => [p[0], y, p[1]];

/** metres per source pixel at a world point (horizontal) */
function metresPerPx(p: V3): number {
  const q = project(p[0] + 0.01, p[1], p[2]);
  const r = project(p[0], p[1], p[2]);
  if (!q || !r) return 0.003;
  return 0.01 / Math.max(1e-6, (q[0] - r[0]) * W);
}

/** colour of weathered planking: Kōrin's ink greys, a little warm */
const PLANK_GREYS = ['#5c5a52', '#55534b', '#625e54', '#59564c', '#605d56', '#4f4e48'].map((c) => new THREE.Color(c));
const PILE = new THREE.Color('#4f3f2e');
const PILE_GREEN = new THREE.Color('#4e5a45');
const LASH = new THREE.Color('#c4b48a');
const SILL = new THREE.Color('#5f574a');

export interface BridgeBuild {
  /** span groups by id, for landmarks */
  spans: Record<string, THREE.Group>;
  /** pile positions (x, z) for lattice-aware planting */
  piles: P2[];
}

/* ------------------------------------------------------------------ build */

export function buildBridge(a: AtelierContext): BridgeBuild {
  const root = a.group('yatsuhashi');
  const deckMat = inkWood(a, { paint: 1, grain: 0.5, rings: 1 });
  const pileMat = inkWood(a, { paint: 1, grain: 0.25 });
  const rnd = seeded(8);
  const spans: Record<string, THREE.Group> = {};
  const piles: P2[] = [];

  for (const s of SPANS) {
    const g = new THREE.Group();
    g.name = `span-${s.id}:${s.label}`;
    root.add(g);
    spans[s.id] = g;
    const m = new Mesher();
    buildBoards(m, s, rnd);
    buildStringers(m, s);
    const mesh = new THREE.Mesh(m.build(), deckMat);
    mesh.name = `span-${s.id}:boards`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }

  /* bents: the painted ones where Kōrin drew them, lashed pairs at every other joint */
  const pm = new Mesher();
  for (const b of PAINTED_BENTS) paintedBent(pm, b, piles);
  for (const j of genericJoints()) genericBent(pm, j.l, j.r, j.tall, piles, rnd);
  sills(pm);
  const pileMesh = new THREE.Mesh(pm.build(), pileMat);
  pileMesh.name = 'yatsuhashi:piles-ties-and-sills';
  pileMesh.castShadow = true;
  pileMesh.receiveShadow = true;
  root.add(pileMesh);

  return { spans, piles };
}

/** boards laid lengthwise along a span, mitred at the joints (they follow the quad's own ends) */
/** mitred joints of the painted zig-zag: [span, end] pairs that butt against the next span */
const MITRES: Record<string, [boolean, boolean]> = { A: [false, true], B: [true, true], C: [true, true], D: [true, false] };
/** span ends out of the painter's frame where the boards stop raggedly on their sill */
const RAGGED: Record<string, [boolean, boolean]> = { A: [true, false], E: [false, true], H: [false, true], L3: [false, true], R: [true, true] };

/**
 * Boards laid lengthwise along a span. At the painted zig-zag's mitres each
 * span's boards stop a finger short of the joint, so the turn is a crisp dark
 * cut with the cross timber showing in it; where a span comes ashore off the
 * frame its boards end raggedly, each sawn square at its own length.
 */
function buildBoards(m: Mesher, s: Span, rnd: () => number): void {
  const [q0, q1, q2, q3] = s.quad;
  const w = (Math.hypot(q0[0] - q3[0], q0[1] - q3[1]) + Math.hypot(q1[0] - q2[0], q1[1] - q2[1])) / 2;
  const axis: V3 = [s.axis[1][0] - s.axis[0][0], 0, s.axis[1][1] - s.axis[0][1]];
  const al = Math.hypot(axis[0], axis[2]) || 1;
  const t: P2 = [axis[0] / al, axis[2] / al];
  const n = Math.max(2, Math.round(w / 0.24));
  const gap = 0.013 / Math.max(0.2, w);
  const [mStart, mEnd] = MITRES[s.id] ?? [false, false];
  const [rStart, rEnd] = RAGGED[s.id] ?? [false, false];
  const JOINT = 0.012;
  for (let i = 0; i < n; i++) {
    const f0 = i / n + (i === 0 ? 0 : gap);
    const f1 = (i + 1) / n - (i === n - 1 ? 0 : gap);
    const c = PLANK_GREYS[Math.floor(rnd() * PLANK_GREYS.length)].clone().multiplyScalar(0.9 + rnd() * 0.16);
    const a0 = (mStart ? JOINT : 0) + (rStart ? rnd() * 0.07 : 0);
    const a1 = (mEnd ? JOINT : 0) + (rEnd ? rnd() * 0.07 : 0);
    const st = (p: P2, d: number): P2 => [p[0] + t[0] * d, p[1] + t[1] * d];
    const quad: P2[] = [st(lerp2(q0, q3, f0), a0), st(lerp2(q1, q2, f0), -a1), st(lerp2(q1, q2, f1), -a1), st(lerp2(q0, q3, f1), a0)];
    const top = quad.map((p) => v3(p, s.top));
    const bottom = quad.map((p) => v3(p, s.top - PLANK));
    // dark sawn edges and end grain: the band keeps Kōrin's crisp ink outline from every side
    m.prism(bottom, top, c, axis, 0.68);
  }
  // the cross timber each mitre rests on, flush under the boards and seen in the joint's cut
  if (mEnd) {
    const e0 = q1;
    const e1 = q2;
    const ex: P2 = [e1[0] - e0[0], e1[1] - e0[1]];
    const el = Math.hypot(ex[0], ex[1]) || 1;
    const u: P2 = [ex[0] / el, ex[1] / el];
    const hw = 0.05;
    const nrm: P2 = [-u[1], u[0]];
    const L: P2 = [e0[0] + u[0] * 0.04, e0[1] + u[1] * 0.04];
    const R: P2 = [e1[0] - u[0] * 0.04, e1[1] - u[1] * 0.04];
    const quad: P2[] = [
      [L[0] - nrm[0] * hw, L[1] - nrm[1] * hw],
      [R[0] - nrm[0] * hw, R[1] - nrm[1] * hw],
      [R[0] + nrm[0] * hw, R[1] + nrm[1] * hw],
      [L[0] + nrm[0] * hw, L[1] + nrm[1] * hw],
    ];
    m.prism(
      quad.map((p) => v3(p, s.top - PLANK - 0.07)),
      quad.map((p) => v3(p, s.top - PLANK - 0.003)),
      SILL.clone().multiplyScalar(0.7),
      [ex[0], 0, ex[1]],
    );
  }
}

/** stringers under the boards, kept back from the edges so the painter never sees them below a band */
function buildStringers(m: Mesher, s: Span): void {
  const [q0, q1, q2, q3] = s.quad;
  const w = (Math.hypot(q0[0] - q3[0], q0[1] - q3[1]) + Math.hypot(q1[0] - q2[0], q1[1] - q2[1])) / 2;
  const at = w < 0.75 ? [0.5] : [0.3, 0.7];
  const half = 0.05 / Math.max(0.3, w);
  const axis: V3 = [s.axis[1][0] - s.axis[0][0], 0, s.axis[1][1] - s.axis[0][1]];
  const y1 = s.top - PLANK;
  const y0 = y1 - 0.085;
  for (const f of at) {
    const quad: P2[] = [lerp2(q0, q3, f - half), lerp2(q1, q2, f - half), lerp2(q1, q2, f + half), lerp2(q0, q3, f + half)];
    m.prism(
      quad.map((p) => v3(p, y0)),
      quad.map((p) => v3(p, y1 - 0.002)),
      SILL,
      axis,
    );
  }
}

/** a pile: round, domed head, driven into the gold bed */
function pile(m: Mesher, x: number, z: number, top: number, r: number, rnd: () => number, offFrame = false): void {
  const c = PILE.clone().lerp(PILE_GREEN, rnd() * 0.35);
  const lean = (rnd() - 0.5) * 0.012;
  let foot = BED - 0.05;
  // an unpainted pile must not reach down into the painter's view (the frame's top rows see the bed out to 16 m)
  if (offFrame) while (foot < top - 0.1 && seen([x - r, foot, z], [x + r, foot, z])) foot += 0.02;
  m.tube(
    [
      [x + lean, foot, z],
      [x + lean * 0.5, (foot + top) / 2, z],
      [x, top, z],
    ],
    [r * 1.04, r, r * 0.97],
    c,
    10,
    false,
    true,
  );
}

/** true when either point falls inside the painter's frame */
export function seen(...pts: V3[]): boolean {
  for (const p of pts) {
    const q = project(p[0], p[1], p[2]);
    if (q && q[0] > -0.002 && q[0] < 1.002 && q[1] > -0.002 && q[1] < 1.002) return true;
  }
  return false;
}

/** a tie: round, domed both ends */
function tie(m: Mesher, a: V3, b: V3, r: number): void {
  m.tube([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], b], r, PILE.clone().multiplyScalar(0.92), 8, true, true);
}

/** straw lashing where a tie crosses a pile: two crossed bands */
function lash(m: Mesher, c: V3, along: V3, r: number): void {
  const L = r * 2.6;
  const t = 0.012;
  for (const s of [1, -1]) {
    const d: V3 = [along[0] * 0.7, s * 0.7, along[2] * 0.7];
    const p0: V3 = [c[0] - d[0] * L, c[1] - d[1] * L, c[2] - d[2] * L];
    const p1: V3 = [c[0] + d[0] * L, c[1] + d[1] * L, c[2] + d[2] * L];
    // bands sit just in front of pile and tie (toward the painter, +z)
    m.tube(
      [
        [p0[0], p0[1], p0[2] + r * 1.05],
        [p1[0], p1[1], p1[2] + r * 1.05],
      ],
      t,
      LASH,
      5,
      true,
      true,
    );
  }
}

function paintedBent(m: Mesher, b: PaintedBent, piles: P2[]): void {
  const rnd = seeded(b.id.length * 97 + b.piles.length);
  if (b.kind === 'water') {
    // the painted lower ends are the water line: that fixes the bent's depth
    const meanBottom = b.piles.reduce((s, p) => s + p[2], 0) / b.piles.length;
    const meanX = b.piles.reduce((s, p) => s + p[0], 0) / b.piles.length;
    const depth = -onPlane(meanX, meanBottom, 0.02)[1];
    const tops: number[] = [];
    for (const [px, t, , wpx] of b.piles) {
      const head = atDepth(px, t, depth);
      const foot = atDepth(px, b.piles[0][2], depth);
      const r = (wpx / 2) * metresPerPx(foot);
      // under a deck the pile runs on up to the boards (hidden by the plank face)
      const top = b.underDeck ? DECK - PLANK - 0.002 : head[1] - r * 0.4;
      tops.push(top);
      pile(m, head[0], head[2], top, r, rnd);
      piles.push([head[0], head[2]]);
    }
    for (const [x0, x1, row, th] of b.ties) {
      const p0 = atDepth(x0, row, depth);
      const p1 = atDepth(x1, row, depth);
      const r = (th / 2) * metresPerPx(p0);
      tie(m, [p0[0] + r, p0[1], p0[2] + 0.02], [p1[0] - r, p1[1], p1[2] + 0.02], r);
      for (const [px] of b.piles) {
        if (px < x0 || px > x1) continue;
        const c = atDepth(px, row, depth);
        lash(m, [c[0], c[1], c[2] + 0.02], [1, 0, 0], r * 1.4);
      }
    }
  } else {
    const e = b.edge!;
    const edgePt = onPlane(e[0], e[1], DECK);
    const off = b.behind ?? [0, -0.07];
    for (const [px, t, , wpx] of b.piles) {
      // the pile stands just beyond the far deck edge: same ray, a little farther
      const base = onPlane(px, e[1], DECK);
      const x = base[0] + off[0];
      const z = (base[1] + edgePt[1]) / 2 + off[1];
      const head = atDepth(px, t, -z);
      const r = (wpx / 2) * metresPerPx([x, DECK, z]);
      pile(m, head[0], z, head[1] - r * 0.4, r, rnd);
      piles.push([head[0], z]);
    }
    for (const [x0, x1, row, th] of b.ties) {
      const base = onPlane((x0 + x1) / 2, e[1], DECK);
      const z = base[1] + off[1];
      const p0 = atDepth(x0, row, -z);
      const p1 = atDepth(x1, row, -z);
      const r = (th / 2) * metresPerPx(p0);
      tie(m, p0, p1, r);
    }
  }
}

interface Joint {
  l: P2;
  r: P2;
  tall: boolean;
}

/** off-frame joints and long-span midpoints: corner pairs across the deck */
function genericJoints(): Joint[] {
  const out: Joint[] = [];
  const S = Object.fromEntries(SPANS.map((s) => [s.id, s]));
  const across = (s: Span, t: number): Joint => ({ l: lerp2(s.quad[0], s.quad[1], t), r: lerp2(s.quad[3], s.quad[2], t), tall: true });
  out.push(across(S.D, 0.72)); // beyond the top of the frame
  out.push(across(S.D, 1)); // the far bend
  out.push(across(S.E, 0.55));
  out.push(across(S.E, 0.97));
  out.push(across(S.A, 0.06)); // where the first span leaves the low bank
  for (const id of ['F', 'G', 'H']) {
    out.push(across(S[id], 0.03));
    out.push(across(S[id], 0.5));
  }
  out.push(across(S.H, 0.97));
  // the west spans over the left shoal and water, and the outer edge of the east landing
  for (const [id, ts] of [
    ['L1', [0.5, 0.985]],
    ['L2', [0.5, 0.97]],
    ['L3', [0.03, 0.5]],
    ['R', [0.55, 0.97]],
  ] as const) {
    for (const t of ts) out.push(across(S[id], t));
  }
  return out;
}

function genericBent(m: Mesher, l: P2, r: P2, tall: boolean, piles: P2[], rnd: () => number): void {
  const dx = r[0] - l[0];
  const dz = r[1] - l[1];
  const d = Math.hypot(dx, dz) || 1;
  const ux = dx / d;
  const uz = dz / d;
  const off = 0.075;
  const pl: P2 = [l[0] - ux * off, l[1] - uz * off];
  const pr: P2 = [r[0] + ux * off, r[1] + uz * off];
  const rad = 0.06;
  const head = DECK + (tall ? 0.15 : 0.08);
  pile(m, pl[0], pl[1], head + (rnd() - 0.5) * 0.04, rad, rnd, true);
  pile(m, pr[0], pr[1], head + (rnd() - 0.5) * 0.04, rad, rnd, true);
  piles.push(pl, pr);
  const yTop = DECK - PLANK - 0.045;
  const yLow = 0.12;
  const e = 0.09;
  for (const y of [yTop, yLow]) {
    const r0 = y === yTop ? 0.045 : 0.035;
    tie(m, [pl[0] - ux * e, y, pl[1] - uz * e], [pr[0] + ux * e, y, pr[1] + uz * e], r0);
    for (const p of [pl, pr]) lashAt(m, [p[0], y, p[1]], [ux, 0, uz], rad);
  }
}

/** lashing seen from any side: crossed bands wrapped on the pile's outer face */
function lashAt(m: Mesher, c: V3, along: V3, r: number): void {
  const L = r * 1.9;
  for (const s of [1, -1]) {
    const d: V3 = [along[0] * 0.7, s * 0.7, along[2] * 0.7];
    for (const side of [1, -1]) {
      const nx = -along[2] * side * (r + 0.012);
      const nz = along[0] * side * (r + 0.012);
      m.tube(
        [
          [c[0] - d[0] * L + nx, c[1] - d[1] * L, c[2] - d[2] * L + nz],
          [c[0] + d[0] * L + nx, c[1] + d[1] * L, c[2] + d[2] * L + nz],
        ],
        0.011,
        LASH,
        5,
        true,
        true,
      );
    }
  }
}

/** squared timber sills where the first and last boards rest on the banks */
function sills(m: Mesher): void {
  const S = Object.fromEntries(SPANS.map((s) => [s.id, s]));
  const ends: Array<[Span, number]> = [
    [S.A, 0.02],
    [S.E, 0.995],
    [S.F, 0.0],
    [S.H, 1.0],
    [S.L1, 0.0],
    [S.L3, 1.0],
    [S.R, 0.0],
  ];
  for (const [s, t] of ends) {
    const l = lerp2(s.quad[0], s.quad[1], t);
    const r = lerp2(s.quad[3], s.quad[2], t);
    const ax: P2 = [s.axis[1][0] - s.axis[0][0], s.axis[1][1] - s.axis[0][1]];
    const al = Math.hypot(ax[0], ax[1]) || 1;
    const u: P2 = [ax[0] / al, ax[1] / al];
    const dx = r[0] - l[0];
    const dz = r[1] - l[1];
    const dl = Math.hypot(dx, dz) || 1;
    const ex: P2 = [(dx / dl) * 0.22, (dz / dl) * 0.22];
    const hw = 0.09;
    const L: P2 = [l[0] - ex[0], l[1] - ex[1]];
    const R: P2 = [r[0] + ex[0], r[1] + ex[1]];
    const quad: P2[] = [
      [L[0] - u[0] * hw, L[1] - u[1] * hw],
      [R[0] - u[0] * hw, R[1] - u[1] * hw],
      [R[0] + u[0] * hw, R[1] + u[1] * hw],
      [L[0] + u[0] * hw, L[1] + u[1] * hw],
    ];
    m.prism(
      quad.map((p) => v3(p, DECK - PLANK - 0.16)),
      quad.map((p) => v3(p, DECK - PLANK - 0.002)),
      SILL,
      [dx, 0, dz],
    );
  }
}

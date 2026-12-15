import * as THREE from 'three';
import type { AtelierContext, ReliefShape } from '../../atelier';
import { clampToOutline, materialOf, paintOf, relief } from './paint';
import { FLOOR, RUNNING_BOARD, XB, XS, farSide } from './plan';
import * as T from './traces';
import { fbm, limbGeometry, paintAll, paintToward, paintedMesh, seeded } from './util';

/**
 * The twelve men and the colours, stern to bow. Each is a hand-traced relief at the depth its
 * place in the hull gives it (near-side oarsmen 9.95 m, Washington 10.3 m on the supply chest,
 * the officer and the colours 10.8 to 11 m, the far-side crew behind), with a modelled head and
 * hat that round it out from behind, modelled arms on the oars and the staff, legs where they
 * show, and nav blocks on the boat floor. Oars, poles and muskets are modelled cylinders wearing
 * their own strip of the canvas.
 */

type Hat = 'tricorne' | 'fur' | 'helmet' | 'slouch' | 'bicorne' | 'round';
type UVD = [number, number, number];

interface Figure {
  name: string;
  outline: T.Ring;
  depth: number;
  thick: number;
  color: string;
  shape: ReliefShape;
  front?: number;
  head?: { u: number; v: number; r: number };
  hat?: { kind: Hat; u: number; v: number; r: number; yaw?: number; tilt?: number; color: string };
  limbs?: Array<{ a: UVD; b: UVD; r0: number; r1: number }>;
  block?: { at: [number, number]; r: number };
  /** a queue of hair tied behind, hanging from the nape */
  queue?: boolean;
}

const FIGS: Figure[] = [
  {
    name: 'crew: stern poleman',
    outline: T.POLEMAN,
    depth: 10.45,
    thick: 0.5,
    color: '#3f3d2b',
    shape: 'cloth',
    head: { u: 0.262, v: 0.49, r: 0.11 },
    hat: { kind: 'fur', u: 0.258, v: 0.474, r: 0.11, color: '#6a4a2c', tilt: 0.2 },
    limbs: [
      { a: [0.292, 0.478, 10.5], b: [0.29, 0.402, 10.38], r0: 0.06, r1: 0.05 },
      { a: [0.24, 0.535, 10.45], b: [0.214, 0.524, 10.38], r0: 0.06, r1: 0.05 },
      // seated on the stern sheets, one leg over the side, boot on the ridge
      { a: [0.235, 0.615, 10.5], b: [0.205, 0.625, 10.35], r0: 0.085, r1: 0.075 },
      { a: [0.205, 0.625, 10.35], b: [0.153, 0.742, 10.22], r0: 0.07, r1: 0.06 },
      { a: [0.25, 0.625, 10.6], b: [0.255, 0.66, 10.75], r0: 0.08, r1: 0.07 },
    ],
    block: { at: [-1.95, -10.55], r: 0.28 },
  },
  {
    name: 'crew: stern oarsman',
    outline: T.STERN_OARSMAN,
    // just inboard of the near skin, which runs 9.98 m out at his station
    depth: 10.22,
    thick: 0.45,
    color: '#3a2e24',
    shape: 'cloth',
    head: { u: 0.286, v: 0.612, r: 0.105 },
    hat: { kind: 'round', u: 0.286, v: 0.585, r: 0.1, color: '#2a2622' },
    queue: true,
    limbs: [
      { a: [0.272, 0.665, 10.25], b: [0.268, 0.73, 10.12], r0: 0.055, r1: 0.045 },
      { a: [0.315, 0.66, 10.25], b: [0.31, 0.605, 10.1], r0: 0.055, r1: 0.045 },
    ],
    block: { at: [-1.56, -10.3], r: 0.24 },
  },
  {
    name: 'crew: men behind the oarsman',
    outline: T.STERN_PAIR,
    depth: 10.6,
    thick: 0.4,
    color: '#2f2924',
    shape: 'cloth',
    head: { u: 0.322, v: 0.545, r: 0.1 },
    hat: { kind: 'round', u: 0.322, v: 0.528, r: 0.1, color: '#1f1c1a' },
    limbs: [{ a: [0.35, 0.58, 10.65], b: [0.342, 0.525, 10.5], r0: 0.05, r1: 0.045 }],
    block: { at: [-1.3, -10.65], r: 0.25 },
  },
  {
    name: 'crew: George Washington',
    outline: T.WASHINGTON,
    depth: 10.3,
    thick: 0.55,
    color: '#4a3d33',
    shape: 'cloth',
    head: { u: 0.421, v: 0.352, r: 0.112 },
    hat: { kind: 'tricorne', u: 0.427, v: 0.324, r: 0.11, color: '#1d1b1a', yaw: 0.35 },
    queue: true,
    limbs: [
      // raised left knee and boot on the chest, the other leg behind
      { a: [0.378, 0.548, 10.32], b: [0.366, 0.585, 10.12], r0: 0.09, r1: 0.075 },
      { a: [0.366, 0.585, 10.12], b: [0.369, 0.715, 10.2], r0: 0.07, r1: 0.06 },
      { a: [0.415, 0.56, 10.42], b: [0.418, 0.722, 10.45], r0: 0.09, r1: 0.065 },
      // arm folded across the coat
      { a: [0.398, 0.405, 10.32], b: [0.392, 0.47, 10.15], r0: 0.06, r1: 0.05 },
      // sword hanging at his side
      { a: [0.447, 0.48, 10.28], b: [0.452, 0.64, 10.22], r0: 0.018, r1: 0.014 },
    ],
    block: { at: [-0.82, -10.32], r: 0.3 },
  },
  {
    name: 'crew: officer with the colours',
    outline: T.OFFICER,
    depth: 10.8,
    thick: 0.42,
    color: '#2c2a31',
    shape: 'cloth',
    head: { u: 0.497, v: 0.388, r: 0.105 },
    hat: { kind: 'tricorne', u: 0.508, v: 0.363, r: 0.105, color: '#1c1a1a', yaw: -0.3 },
    queue: true,
    limbs: [
      { a: [0.52, 0.415, 10.82], b: [0.536, 0.432, 10.92], r0: 0.055, r1: 0.045 },
      { a: [0.49, 0.42, 10.8], b: [0.52, 0.47, 10.9], r0: 0.055, r1: 0.045 },
    ],
    block: { at: [0.05, -10.85], r: 0.24 },
  },
  {
    name: 'crew: buckskin man at the staff',
    outline: T.BUCKSKIN,
    depth: 10.5,
    thick: 0.5,
    color: '#6b5a40',
    shape: 'cloth',
    head: { u: 0.545, v: 0.47, r: 0.105 },
    hat: { kind: 'fur', u: 0.546, v: 0.456, r: 0.1, color: '#4a3826' },
    queue: true,
    limbs: [
      { a: [0.53, 0.495, 10.5], b: [0.497, 0.512, 10.38], r0: 0.065, r1: 0.05 },
      { a: [0.57, 0.5, 10.55], b: [0.58, 0.54, 10.7], r0: 0.065, r1: 0.05 },
    ],
    block: { at: [0.42, -10.55], r: 0.3 },
  },
  {
    name: 'crew: helmeted oarsman',
    outline: T.HELMET,
    depth: 9.97,
    thick: 0.45,
    color: '#29231f',
    shape: 'cloth',
    head: { u: 0.503, v: 0.612, r: 0.105 },
    hat: { kind: 'helmet', u: 0.505, v: 0.592, r: 0.11, color: '#202022' },
    limbs: [
      { a: [0.52, 0.64, 10.02], b: [0.594, 0.705, 9.88], r0: 0.06, r1: 0.045 },
      { a: [0.5, 0.66, 10.0], b: [0.56, 0.715, 9.88], r0: 0.06, r1: 0.045 },
    ],
    block: { at: [0.12, -10.05], r: 0.3 },
  },
  {
    name: 'crew: red-coated oarsman',
    outline: T.RED_OARSMAN,
    depth: 9.97,
    thick: 0.45,
    color: '#4d2a22',
    shape: 'cloth',
    head: { u: 0.632, v: 0.585, r: 0.105 },
    limbs: [
      { a: [0.66, 0.625, 10.02], b: [0.734, 0.668, 9.9], r0: 0.06, r1: 0.045 },
      { a: [0.65, 0.66, 10.02], b: [0.719, 0.728, 9.88], r0: 0.06, r1: 0.045 },
    ],
    block: { at: [1.3, -10.05], r: 0.3 },
  },
  {
    name: 'crew: man holding his hat',
    outline: T.HAT_MAN,
    depth: 10.85,
    thick: 0.4,
    color: '#3d2a24',
    shape: 'cloth',
    head: { u: 0.663, v: 0.55, r: 0.1 },
    hat: { kind: 'tricorne', u: 0.663, v: 0.518, r: 0.105, color: '#1b1b1d', tilt: 0.45 },
    limbs: [{ a: [0.672, 0.58, 10.88], b: [0.668, 0.515, 10.78], r0: 0.055, r1: 0.045 }],
    block: { at: [1.36, -10.88], r: 0.22 },
  },
  {
    name: 'crew: man in the slouch hat',
    outline: T.SLOUCH,
    depth: 10.65,
    thick: 0.42,
    color: '#4a3e2e',
    shape: 'cloth',
    head: { u: 0.716, v: 0.566, r: 0.1 },
    hat: { kind: 'slouch', u: 0.718, v: 0.537, r: 0.1, color: '#8a7656' },
    block: { at: [1.82, -10.7], r: 0.24 },
  },
  {
    name: 'crew: bandaged man in a bicorne',
    outline: T.BICORNE,
    depth: 10.45,
    thick: 0.45,
    color: '#4a3527',
    shape: 'cloth',
    head: { u: 0.772, v: 0.572, r: 0.1 },
    hat: { kind: 'bicorne', u: 0.775, v: 0.535, r: 0.1, color: '#1b1a1a' },
    limbs: [{ a: [0.79, 0.64, 10.45], b: [0.78, 0.72, 10.3], r0: 0.08, r1: 0.065 }],
    block: { at: [2.3, -10.42], r: 0.24 },
  },
  {
    name: 'crew: bowman',
    outline: T.BOWMAN,
    depth: 10.35,
    thick: 0.5,
    color: '#383626',
    shape: 'cloth',
    head: { u: 0.874, v: 0.53, r: 0.11 },
    hat: { kind: 'fur', u: 0.885, v: 0.494, r: 0.12, color: '#6b4d2e', tilt: -0.15 },
    queue: true,
    limbs: [
      { a: [0.892, 0.57, 10.38], b: [0.913, 0.527, 10.25], r0: 0.065, r1: 0.05 },
      { a: [0.885, 0.6, 10.4], b: [0.921, 0.665, 10.22], r0: 0.065, r1: 0.05 },
      // kneeling: thigh forward, shin back along the foredeck
      { a: [0.86, 0.69, 10.45], b: [0.9, 0.73, 10.25], r0: 0.085, r1: 0.075 },
      { a: [0.9, 0.73, 10.25], b: [0.86, 0.745, 10.55], r0: 0.07, r1: 0.06 },
    ],
    block: { at: [2.92, -10.35], r: 0.28 },
  },
];

const HAIR = '#2b221b';
const WARM = '#6b4a2c';
const COOL = '#2e3b4a';
/** the hair of the men, from a dark queue to powdered grey, one tone each */
const HAIR_TONES = [HAIR, '#4a3a2a', '#6b3a22', '#8a7a66', '#b8a27a', '#d6d0c4'];
const GORGET = '#2b2620';
const RIBBON = '#1a1717';
const STRIPE_RED = '#7a2e24';
const STRIPE_CREAM = '#b9ab88';
const FOLD_SHADE = '#5a4128';
/** overcoat and trim from behind, for the men whose coat differs from their painted front */
const COATS: Partial<Record<string, [string, string]>> = {
  'crew: George Washington': ['#18375a', '#c9b27c'],
  'crew: officer with the colours': ['#2f4d3e', '#d8c08a'],
  'crew: buckskin man at the staff': ['#6b5a40', '#3a2c1e'],
};
/** how far a hat's origin sits above the skull top, in its own radii, so its base never sinks into the head */
const HAT_LIFT: Record<Hat, number> = { tricorne: 0.05, fur: 0.55, helmet: 0.02, slouch: 0.05, bicorne: 0.3, round: 0.05 };

/** depth of a relief's back sheet: the far side of its volume, where the rear parts begin */
function backPlane(f: Figure): number {
  return f.depth + f.thick * (1 - (f.front ?? 0.35));
}

/** the traced outline's extent on row v, in canvas u (Infinity and -Infinity when the row misses it) */
function rowSpan(ring: T.Ring, v: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ui, vi] = ring[i];
    const [uj, vj] = ring[j];
    if (vi > v !== vj > v) {
      const u = uj + ((v - vj) * (ui - uj)) / (vi - vj);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  return [lo, hi];
}

/** the back of a coat: the front colour lifted and warmed, so the rear reads as worn cloth */
function backCoat(c: string): string {
  return '#' + new THREE.Color(c).multiplyScalar(1.3).lerp(new THREE.Color('#6a4a2e'), 0.15).getHexString();
}

/**
 * the back of a long overcoat: a tailored shoulder narrowing to the traced span of its row, the skirt lofted
 * out below it, pleats running down the cloth. Returns the cloth and its buff seam, hem and shoulder line.
 */
function coatBack(a: AtelierContext, outline: T.Ring, u: number, v: number, back: number): { cloth: THREE.BufferGeometry; trim: THREE.BufferGeometry[] } {
  const rows = 6;
  const cols = 10;
  const grid: THREE.Vector3[][] = [];
  const pos: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const s = i / rows;
    const vr = v + 0.05 + s * 0.3;
    const [lo0, hi0] = rowSpan(outline, vr);
    const ok = hi0 > lo0;
    const lo = ok ? lo0 : u - 0.05;
    const hi = ok ? hi0 : u + 0.05;
    const mid = (lo + hi) / 2;
    // tailored at the shoulder, flaring out to the skirt
    const k = 0.9 + 0.22 * s;
    const row: THREE.Vector3[] = [];
    for (let j = 0; j <= cols; j++) {
      const t = j / cols;
      const uu = mid + (lo - mid + (hi - lo) * t) * k;
      // a bulge toward the rear with three pleats falling down it
      const pleat = 0.012 * Math.sin(3 * Math.PI * t) * (1 - 0.4 * s);
      const p = a.pixel(uu, vr, back + 0.02 + 0.03 * Math.sin(Math.PI * t) + pleat);
      row.push(p);
      pos.push(p.x, p.y, p.z);
    }
    grid.push(row);
  }
  const idx: number[] = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const p0 = i * (cols + 1) + j;
      const p1 = p0 + cols + 1;
      idx.push(p0, p1, p0 + 1, p0 + 1, p1, p1 + 1);
    }
  }
  const cloth = new THREE.BufferGeometry();
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cloth.setIndex(idx);
  cloth.computeVertexNormals();
  // wound so the cloth faces the rear, away from the painter
  const centre = (rows >> 1) * (cols + 1) + (cols >> 1);
  if ((cloth.getAttribute('normal') as THREE.BufferAttribute).getZ(centre) > 0) {
    for (let i = 0; i < idx.length; i += 3) {
      const t0 = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = t0;
    }
    cloth.setIndex(idx);
    cloth.computeVertexNormals();
  }
  const seam = limbGeometry(grid[0][cols >> 1], grid[rows][cols >> 1], 0.009, 0.009, 6);
  const hem = limbGeometry(grid[rows][0], grid[rows][cols], 0.011, 0.011, 8);
  const line = limbGeometry(grid[0][0], grid[0][cols], 0.011, 0.011, 8);
  return { cloth, trim: [seam, hem, line] };
}

export interface Crew {
  washington: THREE.Group;
  rower: THREE.Group;
  flag: THREE.Group;
  hatMesh: THREE.Mesh | null;
  crowdMat: THREE.Material;
}

export function buildCrew(a: AtelierContext): Crew {
  const eye = a.eye;
  const root = a.group('crew');
  const rnd = seeded(1776);

  // everything inside the gunwale no single figure claims: far-side men, packs, stocks. A strip above
  // the gunwale, a 3 cm sheet at 10.2 m: its painted front is the canvas, and from a rear camera it
  // sits behind the back of every man deeper than it (Washington, the officer, the rowers), so it no
  // longer stands as a slab between the viewer and the crew.
  const crowd = relief(a, 'crew: far-side crowd', T.CROWD, 10.2, 0.03, '#39312a', 'cloth', 0.5);
  const crowdMat = materialOf(crowd) ?? a.material('#39312a');

  const groups: Record<string, THREE.Group> = {};
  let hatMesh: THREE.Mesh | null = null;
  // one material per colour, shared by all the rear parts (the scene owns and disposes them)
  const mats = new Map<string, THREE.Material>();
  const matOf = (c: string): THREE.Material => {
    let m = mats.get(c);
    if (!m) mats.set(c, (m = a.material(c)));
    return m;
  };
  for (const f of FIGS) {
    const g = relief(a, f.name, f.outline, f.depth, f.thick, f.color, f.shape, f.front);
    groups[f.name] = g;
    const mat = materialOf(g) ?? a.material(f.color);
    const add = (name: string, geo: THREE.BufferGeometry, m: THREE.Material = mat): THREE.Mesh => {
      clampToOutline(a, geo, f.outline);
      const mesh = paintedMesh(`${f.name}: ${name}`, geo, m, g);
      paintToward(mesh, eye);
      return mesh;
    };
    // parts of one colour merged into one mesh; their own geometry is released once merged
    const bundle = (name: string, parts: THREE.BufferGeometry[], m: THREE.Material) => {
      add(name, mergeSimple(parts), m);
      for (const p of parts) p.dispose();
    };
    // head, hat, neck and limbs sit behind the coat's back sheet: the painter's front is unchanged
    // (the painting covers them there anyway) and they read from behind, where they used to vanish
    // inside the volume
    const back = backPlane(f);
    const hr = f.head?.r ?? 0.1;
    const hc = f.head ? a.pixel(f.head.u, f.head.v, back + hr * 0.5) : null;
    const tone = HAIR_TONES[(FIGS.indexOf(f) * 7) % HAIR_TONES.length];
    const hairM = matOf(tone);
    if (f.head && hc) {
      const { u, v, r } = f.head;
      const head = new THREE.SphereGeometry(r, 18, 14);
      head.scale(0.95, 1.15, 1.05);
      head.translate(hc.x, hc.y, hc.z);
      add('head', head);
      // hair capping the crown and falling behind the skull to the nape, in this man's own tone
      const hair = new THREE.SphereGeometry(r * 1.06, 16, 12);
      hair.scale(0.98, 1, 1.1);
      hair.translate(hc.x, hc.y + r * 0.08, hc.z - r * 0.32);
      add('hair', hair, hairM);
      const nape = a.pixel(u, v + 0.035, back + 0.03);
      add('neck', limbGeometry(hc.clone().add(new THREE.Vector3(0, -0.03, 0)), nape, r * 0.5, r * 0.62, 10));
      // a tapered gorget of dark leather at the nape
      const gorget = new THREE.CylinderGeometry(r * 0.5, r * 0.74, r * 0.5, 14, 1, true);
      gorget.translate(nape.x, nape.y - r * 0.12, nape.z);
      add('gorget', gorget, matOf(GORGET));
      // the overcoat, lofted from the shoulders down the back, in its own colour with buff trim
      const [coatC, trimC] = COATS[f.name] ?? [backCoat(f.color), '#8a6f4a'];
      const coat = coatBack(a, f.outline, u, v, back);
      add('overcoat', coat.cloth, matOf(coatC));
      // a standing collar round the neck, with the seam, hem and shoulder line, all in the trim colour
      const collar = new THREE.CylinderGeometry(r * 0.8, r * 0.92, r * 0.36, 18, 1, true);
      collar.translate(nape.x, nape.y - r * 0.5, nape.z);
      bundle('coat trim', [collar, ...coat.trim], matOf(trimC));
      // styled locks over the ears for Washington, and a queue tied at the nape
      const locks: THREE.BufferGeometry[] = [];
      if (f.name === 'crew: George Washington') {
        for (const s of [-1, 1]) {
          const lock = new THREE.SphereGeometry(r * 0.24, 10, 8);
          lock.translate(hc.x + s * r * 0.88, hc.y - r * 0.1, hc.z - r * 0.5);
          locks.push(lock);
        }
      }
      if (f.queue) locks.push(limbGeometry(a.pixel(u, v + 0.005, back + r * 1.2), a.pixel(u, v + 0.25, back + 0.08), r * 0.2, r * 0.13, 8));
      if (locks.length) bundle('hair locks and queue', locks, hairM);
      if (f.queue) {
        const bow = a.pixel(u, v + 0.03, back + r * 1.15);
        const ribbon: THREE.BufferGeometry[] = [];
        for (const s of [-1, 1]) {
          const loop = new THREE.SphereGeometry(r * 0.2, 8, 6);
          loop.scale(1.3, 0.8, 0.5);
          loop.translate(bow.x + s * r * 0.22, bow.y, bow.z);
          ribbon.push(loop);
        }
        const knot = new THREE.SphereGeometry(r * 0.1, 8, 6);
        knot.translate(bow.x, bow.y, bow.z);
        ribbon.push(knot);
        bundle('queue ribbon', ribbon, matOf(RIBBON));
      }
    }
    if (f.hat && hc) {
      const { u, v, r, kind } = f.hat;
      const c = a.pixel(u, v, back + hr * 0.5);
      if (kind === 'tricorne') {
        // a flat wig crown under the hat, its top level with the brim, so the brim rests on hair
        const top = hc.y + hr * 1.2;
        const crown = new THREE.CylinderGeometry(hr * 0.95, hr * 1.0, hr * 0.4, 18);
        crown.translate(c.x, top - hr * 0.2, c.z);
        bundle('wig crown', [crown], hairM);
        c.y = top - r * 0.02;
      } else {
        // never sunk into the skull: the crown stands on its top, whatever the traced offset says
        c.y = Math.max(c.y, hc.y + hr * 1.12 + r * HAT_LIFT[kind]);
      }
      const geo = hatGeometry(kind, r, rnd);
      geo.rotateZ(f.hat.tilt ?? 0);
      geo.rotateY(f.hat.yaw ?? 0);
      geo.translate(c.x, c.y, c.z);
      const m = add('hat', geo, matOf(f.hat.color));
      if (f.name === 'crew: George Washington') hatMesh = m;
      if (kind === 'tricorne' || kind === 'fur' || kind === 'slouch' || kind === 'round') {
        // a band round the crown, warm on the soft hats and cool on the tricorne and slouch
        const band = new THREE.TorusGeometry(r * (kind === 'fur' ? 1.12 : 0.9), r * 0.07, 6, 20);
        band.rotateX(Math.PI / 2);
        band.translate(0, r * 0.12, 0);
        band.rotateZ(f.hat.tilt ?? 0);
        band.rotateY(f.hat.yaw ?? 0);
        band.translate(c.x, c.y, c.z);
        bundle('hat band', [band], matOf(kind === 'fur' || kind === 'round' ? WARM : COOL));
      }
    }
    for (const [k, l] of (f.limbs ?? []).entries()) {
      // no limb may sit inside the coat, where it could not be seen: each end is carried behind the back sheet
      const at = (p: UVD) => a.pixel(p[0], p[1], Math.max(p[2], back + 0.05));
      add(`limb ${k}`, limbGeometry(at(l.a), at(l.b), l.r0, l.r1, 10));
    }
    if (f.block) a.block(f.block.at[0], f.block.at[1], f.block.r);
    root.add(g);
  }
  const W = groups['crew: George Washington'];
  const washMat = materialOf(W) ?? a.material('#4a3d33');

  /* ---------------- Washington's supply chest (he stands on it, his boot on its lid) */
  {
    const c = new THREE.Vector3(-0.86, 0, -10.36);
    const top = 0.38;
    const geo = new THREE.BoxGeometry(0.62, top - FLOOR, 0.44);
    geo.translate(c.x, (top + FLOOR) / 2, c.z);
    const m = paintedMesh('crew: supply chest under Washington', geo, washMat, W);
    paintToward(m, eye);
    const lid = new THREE.BoxGeometry(0.66, 0.04, 0.48);
    lid.translate(c.x, top, c.z);
    paintToward(paintedMesh('crew: chest lid', lid, washMat, W), eye);
  }

  /* ---------------- poles, oars and muskets, each wearing its own strip of the canvas */
  const sticks = a.group('crew: oars and poles');
  const stick = (name: string, A: THREE.Vector3, B: THREE.Vector3, r: number, mat: THREE.Material) => {
    paintAll(paintedMesh(name, limbGeometry(A, B, r, r * 0.92, 8), mat, sticks));
  };
  /** a traced centre line made solid: each point on its painter's ray at the given depth, joints rounded */
  const stickLine = (name: string, line: T.Ring, depths: number[], r: number, mat: THREE.Material): THREE.Vector3[] => {
    const pts = line.map(([u, v], i) => a.pixel(u, v, depths[i]));
    for (let i = 0; i < pts.length - 1; i++) stick(`${name} ${i}`, pts[i], pts[i + 1], r, mat);
    for (let i = 1; i < pts.length - 1; i++) {
      const j = new THREE.SphereGeometry(r * 0.98, 8, 6);
      j.translate(pts[i].x, pts[i].y, pts[i].z);
      paintAll(paintedMesh(`${name} joint ${i}`, j, mat, sticks));
    }
    return pts;
  };
  /** a flat blade from p to q, its broad face square to the painter's eye */
  const blade = (name: string, p: THREE.Vector3, q: THREE.Vector3, w: number, mat: THREE.Material) => {
    const z = q.clone().sub(p);
    const len = z.length();
    z.normalize();
    const x = new THREE.Vector3().crossVectors(z, eye.clone().sub(p)).normalize();
    const y = new THREE.Vector3().crossVectors(z, x);
    const geo = new THREE.BoxGeometry(w, 0.025, len);
    // taper toward the loom
    const pa = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pa.count; i++) if (pa.getZ(i) < 0) pa.setX(i, pa.getX(i) * 0.45);
    geo.computeVertexNormals();
    geo.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z));
    const c = p.clone().add(q).multiplyScalar(0.5);
    geo.translate(c.x, c.y, c.z);
    paintToward(paintedMesh(name, geo, mat, sticks), eye);
  };
  /** forward depth where the painter's ray through (u, v) meets the water or ice */
  const groundDepth = (u: number, v: number): number => -a.fromGround(u, v).z;
  {
    // the poleman's long pole, painted with a slight bow, held out in front of him, its foot on
    // the stern ridge (in front of every surface it crosses, and ranked so)
    const mat = paintOf(a, 'crew: setting pole', T.stripLine(T.POLE, 0.0055), 9.7, '#6a4c2e');
    stickLine('crew: setting pole', T.POLE, [10.2, 10.12, 9.95, 9.74], 0.034, mat);
  }
  {
    // the stern oarsman's oar, its blade in the water toward us (ranked before the near pan it crosses)
    const mat = paintOf(a, 'crew: stern oar', [...T.stripLine(T.STERN_OAR, 0.004)], 7.0, '#6a4c2e');
    const dT = groundDepth(T.STERN_OAR[3][0], T.STERN_OAR[3][1]);
    const dG = 9.85;
    const depths = T.STERN_OAR.map(([, v], i) => (i === 0 ? dG : i === 3 ? dT : dG + (dT - dG) * ((v - 0.6) / (0.965 - 0.6))));
    stickLine('crew: stern oar', T.STERN_OAR, depths, 0.028, mat);
    const bmat = paintOf(a, 'crew: stern oar blade', T.stripLine(T.STERN_BLADE, 0.009), 6.95, '#6a4c2e');
    const b0 = T.STERN_BLADE[0];
    const b1 = T.STERN_BLADE[1];
    blade('crew: stern oar blade', a.pixel(b0[0], b0[1], dG + (dT - dG) * ((b0[1] - 0.6) / 0.365)), a.pixel(b1[0], b1[1], dT), 0.15, bmat);
  }
  {
    // the red-coated oarsman's oar, entering the water below the hull
    const mat = paintOf(a, 'crew: red oarsman oar', T.stripLine(T.RED_OAR, 0.0035), 8.6, '#6a4c2e');
    const dG = 9.72;
    const dT = groundDepth(T.RED_OAR[3][0], T.RED_OAR[3][1]);
    const depths = T.RED_OAR.map(([, v]) => dG + (dT - dG) * ((v - 0.67) / (0.93 - 0.67)));
    const pts = stickLine('crew: red oarsman oar', T.RED_OAR, depths, 0.026, mat);
    // the loom carries on under the water to its blade
    const n = pts.length;
    const dir = pts[n - 1].clone().sub(pts[n - 2]).normalize();
    const under = pts[n - 1].clone().addScaledVector(dir, 0.9);
    stick('crew: red oarsman oar under water', pts[n - 1], under, 0.026, mat);
    blade('crew: red oarsman oar blade', pts[n - 1].clone().addScaledVector(dir, 0.3), under, 0.15, mat);
  }
  {
    // the bowman's pole, driven into the water off the bow
    const mat = paintOf(a, 'crew: bow pole', T.strip(T.BOW_POLE.grip, T.BOW_POLE.tip, 0.0045), 9.8, '#3b2e22');
    const grip = a.pixel(T.BOW_POLE.grip[0], T.BOW_POLE.grip[1], 10.1);
    const entry = a.fromGround(T.BOW_POLE.tip[0], T.BOW_POLE.tip[1] - 0.02);
    const tip = entry.clone().add(entry.clone().sub(grip).normalize().multiplyScalar(0.5));
    stick('crew: bow pole', grip, tip, 0.03, mat);
  }
  for (const [k, [top, foot]] of T.MUSKETS.entries()) {
    const mat = paintOf(a, `crew: musket ${k}`, T.strip(top, foot, 0.0025), 11.02, '#3a2e24');
    const A = a.pixel(top[0], top[1], 11.02 + k * 0.03);
    const B = a.pixel(foot[0], foot[1], 11.02 + k * 0.03);
    // carry the barrel down to the floor
    const dir = B.clone().sub(A).normalize();
    const s = (FLOOR + 0.02 - A.y) / dir.y;
    const foot3 = A.clone().addScaledVector(dir, s);
    stick(`crew: musket ${k}`, A, foot3, 0.016, mat);
    // stock: a flattened block at the foot
    const geo = new THREE.BoxGeometry(0.05, 0.42, 0.11);
    geo.translate(foot3.x, foot3.y + 0.22, foot3.z);
    paintToward(paintedMesh(`crew: musket stock ${k}`, geo, mat, sticks), eye);
  }

  /* ---------------- the colours: cloth relief on a staff with spear and tassels */
  // a thin cloth whose folds run through both sheets; its back wears the flag's own darker fabric
  const flag = relief(a, 'crew: the colours', T.FLAG, 10.42, 0.14, '#6a5238', 'cloth', 0.5);
  {
    // the staff and spear sit in the colours' own plane, so the cloth hangs from the pole
    const fin = paintOf(a, 'crew: finial', T.FINIAL, 10.4, '#6b5a35');
    const top = a.pixel(0.667, 0.112, 10.4);
    // the staff runs down in that plane to the floor by Washington's chest, hidden from behind by his back
    const foot = a.pixel(0.4, 0.81, 10.4);
    foot.y = FLOOR;
    const staff = paintedMesh('crew: flag staff', limbGeometry(foot, top, 0.03, 0.025, 8), fin, flag);
    paintToward(staff, eye);
    const head = new THREE.ConeGeometry(0.035, 0.2, 8);
    const dir = top.clone().sub(foot).normalize();
    head.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    const hp = top.clone().addScaledVector(dir, 0.1);
    head.translate(hp.x, hp.y, hp.z);
    paintToward(paintedMesh('crew: spearhead', head, fin, flag), eye);
    for (const [u, v] of [[0.68, 0.152], [0.676, 0.165], [0.66, 0.168]] as Array<[number, number]>) {
      const t0 = a.pixel(0.662, 0.142, 10.4);
      const t1 = a.pixel(u, v, 10.44);
      paintToward(paintedMesh('crew: tassel', limbGeometry(t0, t1, 0.018, 0.03, 6), fin, flag), eye);
    }
  }

  {
    // the rear of the colours: bands of faded stripe and the folds of the cloth, raised on its back sheet
    const fb = 10.42 + 0.14 * 0.5 + 0.01;
    const band = (k: number, v0: number, v1: number) => {
      const vm = (v0 + v1) / 2;
      const [lo, hi] = rowSpan(T.FLAG, vm);
      if (!(hi > lo)) return;
      const A = a.pixel(lo, vm, fb);
      const B = a.pixel(hi, vm, fb);
      const h = a.pixel(lo, v1, fb).distanceTo(a.pixel(lo, v0, fb));
      const geo = new THREE.BoxGeometry(A.distanceTo(B), h, 0.012);
      geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), B.clone().sub(A).normalize()));
      geo.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
      clampToOutline(a, geo, T.FLAG);
      paintToward(paintedMesh(`crew: colours rear stripe ${k}`, geo, matOf(k % 2 ? STRIPE_CREAM : STRIPE_RED), flag), eye);
    };
    for (let k = 0; k < 10; k++) band(k, 0.16 + k * 0.07, 0.16 + (k + 1) * 0.07 - 0.01);
    // four folds falling down the cloth, each a shallow S so the fabric reads as hung
    const [lo, hi] = rowSpan(T.FLAG, 0.5);
    if (hi > lo) {
      for (const [k, fx] of [0.2, 0.4, 0.6, 0.8].entries()) {
        const u = lo + (hi - lo) * fx;
        const sway = k % 2 ? 0.012 : -0.012;
        const top = a.pixel(u, 0.16, fb);
        const mid = a.pixel(u + sway, 0.5, fb + 0.004);
        const bot = a.pixel(u, 0.84, fb);
        const geo = mergeSimple([limbGeometry(top, mid, 0.014, 0.014, 6), limbGeometry(mid, bot, 0.014, 0.014, 6)]);
        clampToOutline(a, geo, T.FLAG);
        paintToward(paintedMesh(`crew: colours rear fold ${k}`, geo, matOf(FOLD_SHADE), flag), eye);
      }
    }
  }

  /* ---------------- far side: two more men on the thwarts, packs and kegs (painted where seen) */
  {
    for (const [k, t] of [0.55, 0.7].entries()) {
      const x = XS + t * (XB - XS);
      const z = farSide(t) + RUNNING_BOARD.inner + 0.32;
      const seat = new THREE.Vector3(x, 0.14, z);
      const parts: THREE.BufferGeometry[] = [];
      const torso = new THREE.SphereGeometry(0.21, 16, 12);
      torso.scale(0.8, 1.3, 0.6);
      torso.rotateZ(-0.35);
      torso.translate(x + 0.05, 0.52, z);
      parts.push(torso);
      const head = new THREE.SphereGeometry(0.1, 14, 10);
      head.scale(0.95, 1.12, 1);
      head.translate(x + 0.17, 0.9, z);
      parts.push(head);
      const hat = hatGeometry(k ? 'tricorne' : 'round', 0.1, rnd);
      hat.translate(x + 0.17, 0.98, z);
      parts.push(hat);
      for (const s of [-1, 1]) {
        const knee = new THREE.Vector3(x + 0.38, 0.34, z + s * 0.1);
        parts.push(limbGeometry(seat.clone().add(new THREE.Vector3(0, 0, s * 0.1)), knee, 0.08, 0.07, 8));
        parts.push(limbGeometry(knee, new THREE.Vector3(x + 0.42, FLOOR + 0.03, z + s * 0.12), 0.065, 0.055, 8));
        const sh = new THREE.Vector3(x + 0.12, 0.72, z + s * 0.16);
        const hand = new THREE.Vector3(x + 0.42, 0.5, z + s * 0.08);
        parts.push(limbGeometry(sh, hand, 0.055, 0.045, 8));
      }
      // coat, skin and hat each keep their own colour (parts: torso, head, hat, then limbs)
      const coat = matOf(k ? '#2c3646' : '#4f3d2b');
      const skin = matOf('#4a3527');
      const hatM = matOf(k ? '#1b1a1a' : '#4a3e2e');
      for (const [j, geo] of parts.entries()) {
        const m = paintedMesh(`crew: far-side soldier ${k} part ${j}`, geo, j === 1 ? skin : j === 2 ? hatM : coat, root);
        paintToward(m, eye);
      }
      // kept inboard of the running board, which stays clear to walk
      a.block(x + 0.12, z + 0.04, 0.08);
    }
    // kegs and bedrolls on the floor along the far side, under the running board's edge
    const kegMat = a.material('#5b4632');
    const hoopMat = a.material('#2a221b');
    for (const t of [0.24, 0.42, 0.8]) {
      const x = XS + t * (XB - XS);
      const z = farSide(t) + RUNNING_BOARD.inner + 0.2;
      const keg = new THREE.CylinderGeometry(0.16, 0.16, 0.42, 14, 4);
      const p = keg.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        const bulge = 1 + 0.12 * (1 - (y / 0.21) ** 2);
        p.setX(i, p.getX(i) * bulge);
        p.setZ(i, p.getZ(i) * bulge);
      }
      keg.computeVertexNormals();
      keg.translate(x, FLOOR + 0.21, z);
      paintedMesh('crew: powder keg', keg, kegMat, root);
      for (const hy of [0.06, 0.36]) {
        const hoop = new THREE.TorusGeometry(0.168, 0.012, 5, 18);
        hoop.rotateX(Math.PI / 2);
        hoop.translate(x, FLOOR + hy, z);
        paintedMesh('crew: keg hoop', hoop, hoopMat, root);
      }
    }
    const rollMat = a.material('#6e6250');
    for (const t of [0.3, 0.6]) {
      const x = XS + t * (XB - XS);
      const z = farSide(t) + RUNNING_BOARD.inner + 0.35;
      const roll = new THREE.CylinderGeometry(0.13, 0.13, 0.75, 12);
      roll.rotateZ(Math.PI / 2);
      roll.translate(x, FLOOR + 0.15 + 0.13, z);
      paintedMesh('crew: bedroll', roll, rollMat, root);
    }
  }

  return { washington: W, rower: groups['crew: stern poleman'], flag, hatMesh, crowdMat };
}

/* ------------------------------------------------------------------ hats */

function hatGeometry(kind: Hat, r: number, rnd: () => number): THREE.BufferGeometry {
  switch (kind) {
    case 'tricorne': {
      // crown and a brim cocked up on three sides
      const segs = 36;
      const pos: number[] = [];
      const rIn = r * 0.85;
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2;
        const c3 = Math.cos(3 * th);
        const rOut = r * (1.7 + 0.3 * c3);
        const up = r * (0.45 + 0.35 * c3);
        pos.push(Math.cos(th) * rIn, 0, Math.sin(th) * rIn);
        pos.push(Math.cos(th) * rOut, up, Math.sin(th) * rOut);
      }
      // two skins a few millimetres apart, each wound to face away from the other
      const layer = (dy: number, up: boolean): THREE.BufferGeometry => {
        const p2 = pos.map((v, k) => (k % 3 === 1 ? v + dy : v));
        const idx: number[] = [];
        for (let i = 0; i < segs; i++) {
          const a = i * 2;
          idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        const ny = (g.getAttribute('normal') as THREE.BufferAttribute).getY(0);
        if (ny > 0 !== up) {
          const ix = g.getIndex()!;
          for (let i = 0; i < ix.count; i += 3) {
            const t0 = ix.getX(i + 1);
            ix.setX(i + 1, ix.getX(i + 2));
            ix.setX(i + 2, t0);
          }
          g.computeVertexNormals();
        }
        return g;
      };
      const brimTop = layer(0, true);
      const brimUnder = layer(-0.008, false);
      const crown = new THREE.CylinderGeometry(r * 0.78, r * 0.9, r * 0.75, 16);
      crown.translate(0, r * 0.3, 0);
      return mergeSimple([brimTop, brimUnder, crown]);
    }
    case 'fur': {
      const g = new THREE.CylinderGeometry(r * 1.0, r * 1.15, r * 1.05, 18, 4);
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      const s = rnd() * 10;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const k = 1 + 0.12 * fbm(x * 30 + s, y * 30, z * 30, 2);
        p.setXYZ(i, x * k, y, z * k);
      }
      g.computeVertexNormals();
      return g;
    }
    case 'helmet': {
      const dome = new THREE.SphereGeometry(r * 1.08, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
      const crest = new THREE.TorusGeometry(r * 0.9, r * 0.12, 6, 16, Math.PI);
      crest.rotateY(Math.PI / 2);
      crest.translate(0, r * 0.15, 0);
      const rim = new THREE.CylinderGeometry(r * 1.25, r * 1.25, r * 0.08, 18);
      return mergeSimple([dome, crest, rim]);
    }
    case 'slouch': {
      const brim = new THREE.CylinderGeometry(r * 2.0, r * 2.05, r * 0.08, 22, 1);
      const p = brim.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const d = Math.hypot(x, z) / (r * 2);
        p.setY(i, p.getY(i) - 0.5 * r * d * d * (0.6 + 0.4 * Math.sin(Math.atan2(z, x) * 2)));
      }
      brim.computeVertexNormals();
      const crown = new THREE.CylinderGeometry(r * 0.75, r * 0.9, r * 0.9, 16);
      crown.translate(0, r * 0.4, 0);
      return mergeSimple([brim, crown]);
    }
    case 'bicorne': {
      const g = new THREE.CylinderGeometry(r * 1.9, r * 1.9, r * 0.35, 20, 1, false, 0, Math.PI);
      g.rotateX(Math.PI / 2);
      g.rotateZ(Math.PI);
      g.translate(0, -r * 0.2, 0);
      g.scale(1, 0.75, 1);
      g.rotateY(Math.PI / 2 - 0.3);
      return g;
    }
    case 'round':
    default: {
      const brim = new THREE.CylinderGeometry(r * 1.45, r * 1.5, r * 0.07, 18);
      const crown = new THREE.SphereGeometry(r * 0.92, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      crown.scale(1, 0.8, 1);
      return mergeSimple([brim, crown]);
    }
  }
}

/** Concatenates non-indexed copies of simple geometries (position + normal only). */
function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const p0 of parts) {
    const p = p0.index ? p0.toNonIndexed() : p0;
    if (!p.getAttribute('normal')) p.computeVertexNormals();
    const a = p.getAttribute('position') as THREE.BufferAttribute;
    const n = p.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

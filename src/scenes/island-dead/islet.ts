import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { roughenGeometry, weatherStone } from './pigment';
import { cypress } from './cypress';
import { boulderGeometry, massifGeometry } from './massif';
import { coursedWall, dropOnto, fbm, limbGeometry, Merger, seeded, type V3 } from './util';

/**
 * The painter's own footing: a small rock islet facing the Island of the Dead across 20 m of
 * still water. Nothing of it enters the panel; it is what the three turned studies show.
 *
 *  - The stone quay the painter stands on (top 0.4 m above the water), with a low mole running
 *    7.9 m out toward the boat, under the bottom edge of the panel.
 *  - Left: the sheer ochre rock with a hewn tomb door on a two-step landing, and a second dark
 *    opening just above the water (left study).
 *  - Right: a stair of eleven steps bends at a landing and climbs eight more, behind a parapet,
 *    to a lookout terrace 4.2 m up among six cypresses (right study).
 *  - Behind: the jetty with three bollards running out into the dark lake (rear study).
 *
 * Plan (metres): quay x -4.6..4.0, z -2.0..3.8; mole x -1.3..1.3, z -7.9..-2.0; jetty
 * x -3.6..-0.9, z 3.8..13.0; stair x 3.6..7.0 then z 0.2..-2.4 at x 7.0..8.6; terrace
 * x 6.4..9.6, z -5.2..-2.4.
 */

export const QUAY_TOP = 0.4;
export const TERRACE_TOP = 4.2;
export const LANDING_TOP = 2.6;

const STONE = ['#4a3624', '#3f2e1f', '#523d28', '#37291c', '#473221'].map((c) => new THREE.Color(c));
const SLAB = ['#4f3b27', '#473422', '#57422c', '#3e2f21'].map((c) => new THREE.Color(c));
const COPING = new THREE.Color('#58432c');
const DARK = new THREE.Color('#1c140d');
const VOID = new THREE.Color('#050403');
const MOSS = new THREE.Color('#141710');

export function buildIslet(a: AtelierContext): void {
  const g = a.group('islet');
  const rnd = seeded(1880);
  const mat = weatherStone(a.material('#ffffff'));
  mat.vertexColors = true;
  const masonry = new Merger();
  const rocks = new Merger();
  const growth = new Merger();
  const bare = new Merger();

  const pick = (pal: THREE.Color[]) => pal[Math.floor(rnd() * pal.length)].clone().multiplyScalar(0.9 + rnd() * 0.2);

  /** Paving of irregular slabs over a rectangle, on a solid core. */
  const paved = (x0: number, x1: number, z0: number, z1: number, top: number, core = true) => {
    for (let z = z0; z < z1 - 0.05; ) {
      const d = Math.min(z1 - z, 0.36 + rnd() * 0.42);
      for (let x = x0 + (rnd() - 0.5) * 0.4; x < x1 - 0.05; ) {
        const w = 0.42 + rnd() * 0.62;
        const a0 = Math.max(x0, x);
        const a1 = Math.min(x1, x + w);
        x += w;
        if (a1 - a0 < 0.1) continue;
        const yt = top + 0.02 + (rnd() - 0.5) * 0.026;
        // old wet paving: each stone its own depth of umber, a few gone green-black
        const worn = pick(SLAB).multiplyScalar(0.34 + rnd() * 0.34);
        if (rnd() < 0.22) worn.lerp(MOSS, 0.6);
        const inset = 0.035 + rnd() * 0.035;
        masonry.box([(a0 + a1) / 2, yt - 0.08, z + d / 2], [Math.max(0.06, a1 - a0 - inset), 0.16, Math.max(0.06, d - inset)], worn, (rnd() - 0.5) * 0.05);
      }
      z += d;
    }
    // packed earth almost to the surface, so the joints stay shallow and dark
    if (core) masonry.box([(x0 + x1) / 2, (top - 0.035 - 0.8) / 2, (z0 + z1) / 2], [x1 - x0 - 0.1, top - 0.035 + 0.8, z1 - z0 - 0.1], DARK);
  };
  /** Coursed facing along an edge, centre line inset half its thickness. */
  const facing = (ax: number, az: number, bx: number, bz: number, top: number, t = 0.36) =>
    coursedWall(masonry, ax, az, bx, bz, t, -0.8, top - 0.14, top - 0.14, STONE, rnd, { course: 0.33 });
  const parapet = (ax: number, az: number, bx: number, bz: number, bottom: number, topA: number, topB: number, t = 0.36) => {
    coursedWall(masonry, ax, az, bx, bz, t, bottom, topA - 0.13, topB - 0.13, STONE, rnd, { course: 0.31 });
    // weathered capstones: unequal, dark, set a little out of true, a few lost altogether
    const len = Math.hypot(bx - ax, bz - az);
    const turn = Math.atan2(-(bz - az), bx - ax);
    for (let at = 0; at < len - 0.06; ) {
      const w = Math.min(len - at, 0.28 + rnd() * 0.42);
      const s = (at + w / 2) / len;
      at += w;
      const h = rnd() < 0.08 ? 0.04 : 0.09 + rnd() * 0.07;
      const stone = COPING.clone().multiplyScalar(0.28 + rnd() * 0.3);
      if (rnd() < 0.3) stone.lerp(MOSS, 0.65);
      masonry.box(
        [ax + (bx - ax) * s, topA + (topB - topA) * s - 0.13 + h / 2, az + (bz - az) * s],
        [Math.max(0.08, w - 0.05), h, t * (0.85 + rnd() * 0.3)],
        stone,
        turn + (rnd() - 0.5) * 0.16,
      );
    }
  };

  /* ------------------------------------------------------------ quay, mole and jetty */
  paved(-4.6, 4.0, -2.0, 3.8, QUAY_TOP);
  paved(-1.3, 1.3, -7.9, -2.0, QUAY_TOP);
  paved(-3.6, -0.9, 3.8, 13.0, QUAY_TOP);
  const h = 0.18;
  facing(-4.6, -2.0 + h, -1.3, -2.0 + h, QUAY_TOP);
  facing(1.3, -2.0 + h, 4.0, -2.0 + h, QUAY_TOP);
  facing(4.0 - h, -2.0, 4.0 - h, 3.8, QUAY_TOP);
  facing(-0.9, 3.8 - h, 4.0, 3.8 - h, QUAY_TOP);
  facing(-4.6, 3.8 - h, -3.6, 3.8 - h, QUAY_TOP);
  facing(-1.3 + h, -7.9, -1.3 + h, -2.0, QUAY_TOP);
  facing(1.3 - h, -7.9, 1.3 - h, -2.0, QUAY_TOP);
  facing(-1.3, -7.9 + h, 1.3, -7.9 + h, QUAY_TOP);
  facing(-3.6 + h, 3.8, -3.6 + h, 13.0, QUAY_TOP);
  facing(-0.9 - h, 3.8, -0.9 - h, 13.0, QUAY_TOP);
  facing(-3.6, 13.0 - h, -0.9, 13.0 - h, QUAY_TOP);

  // bollards on the jetty, an iron ring at the mole head
  const iron = new THREE.Color('#1c1712');
  for (const [x, z] of [[-3.28, 12.66], [-1.22, 12.66], [-3.28, 8.3]] as Array<[number, number]>) {
    const pts = [[0.2, 0], [0.19, 0.06], [0.15, 0.1], [0.14, 0.38], [0.18, 0.46], [0.17, 0.52], [0.0, 0.56]].map(([r, y]) => new THREE.Vector2(r, y));
    const b = new THREE.LatheGeometry(pts, 14);
    b.translate(x, QUAY_TOP + 0.01, z);
    masonry.add(b, pick(STONE));
    a.block(x, z, 0.2);
  }
  {
    const ring = new THREE.TorusGeometry(0.13, 0.022, 6, 16);
    ring.rotateX(Math.PI / 2);
    ring.translate(0.62, QUAY_TOP + 0.04, -7.45);
    masonry.add(ring, iron);
    const staple = new THREE.BoxGeometry(0.08, 0.06, 0.12);
    staple.translate(0.62, QUAY_TOP + 0.04, -7.3);
    masonry.add(staple, iron);
  }

  /* ------------------------------------------------------------ left: the sheer rock with its tomb */
  /** A bedded, jointed rock filling a tapering block; dressed doorways keep their plain face. */
  const crag = (x: [number, number], z: [number, number], top: number, seed: number, keep?: (p: THREE.Vector3) => boolean, lit = '#6b381a', shade = '#2a160c') => {
    const cx = (x[0] + x[1]) / 2;
    const cz = (z[0] + z[1]) / 2;
    const geo = massifGeometry({
      x,
      z,
      top,
      seed,
      lit,
      shade,
      cell: 0.34,
      keep,
      within: (p) => {
        const shrink = 1 - 0.38 * Math.max(0, p.y / top) ** 2 + 0.1 * fbm(p.x * 0.5 + seed, p.y * 0.5, p.z * 0.5, 2);
        return Math.abs(p.x - cx) < ((x[1] - x[0]) / 2) * shrink && Math.abs(p.z - cz) < ((z[1] - z[0]) / 2) * shrink && p.y < top * (0.86 + 0.28 * fbm(p.x * 0.4, seed, p.z * 0.4, 3));
      },
    });
    rocks.add(geo);
  };
  // the face behind the two doorways stays plain
  const doorways = (p: THREE.Vector3) => p.x > -6.2 && p.x < -4.75 && p.y < 4.6 && ((p.z > 0.2 && p.z < 3.0) || (p.z > 4.6 && p.z < 6.7));
  crag([-12.5, -4.55], [-3.6, 7.8], 11.5, 11, doorways);
  crag([-11.8, -6.4], [-1.8, 6.4], 15.5, 12);
  crag([-7.4, -4.8], [7.2, 10.4], 3.8, 13);
  {
    // tomb door on the landing: jambs, lintel, cornice, the dark opening
    const fx = -4.5;
    const sill = 0.84;
    masonry.box([fx, sill + 1.25, 0.95], [0.38, 2.5, 0.3], pick(SLAB));
    masonry.box([fx, sill + 1.25, 2.25], [0.38, 2.5, 0.3], pick(SLAB));
    masonry.box([fx - 0.02, sill + 2.68, 1.6], [0.5, 0.36, 1.75], pick(SLAB));
    masonry.box([fx + 0.02, sill + 2.92, 1.6], [0.6, 0.12, 1.98], COPING);
    masonry.box([-4.66, sill + 1.25, 1.6], [0.32, 2.5, 1.04], VOID);
    // hewn detail: plinths and capitals on the jambs, a grooved frieze, dentils under the cornice,
    // a stepped pediment, and 
    for (const z of [0.95, 2.25]) {
      masonry.box([fx - 0.01, sill + 0.09, z], [0.5, 0.18, 0.46], pick(SLAB));
      masonry.box([fx - 0.01, sill + 2.43, z], [0.48, 0.14, 0.44], pick(SLAB));
      masonry.box([fx - 0.03, sill + 2.33, z], [0.42, 0.07, 0.38], COPING);
    }
    for (let i = 0; i < 9; i++) masonry.box([fx + 0.16, sill + 2.66, 0.82 + i * 0.1875], [0.04, 0.24, 0.045], DARK);
    for (let i = 0; i < 11; i++) masonry.box([fx + 0.12, sill + 2.46, 0.78 + i * 0.17], [0.16, 0.08, 0.09], pick(SLAB));
    masonry.box([fx + 0.02, sill + 3.08, 1.6], [0.5, 0.1, 1.2], pick(SLAB));
    masonry.box([fx + 0.03, sill + 3.18, 1.6], [0.4, 0.1, 0.62], COPING);
    // inner reveal and a worn threshold slab, so the opening has depth
    masonry.box([-4.6, sill + 1.2, 1.15], [0.2, 2.4, 0.1], DARK);
    masonry.box([-4.6, sill + 1.2, 2.05], [0.2, 2.4, 0.1], DARK);
    masonry.box([-4.5, sill + 0.03, 1.6], [0.5, 0.07, 1.0], pick(SLAB));
    // two steps up from the quay
    masonry.box([-3.85, (QUAY_TOP + 0.62) / 2, 1.6], [0.5, 0.62 - QUAY_TOP + 0.06, 1.8], pick(SLAB));
    masonry.box([-4.38, (QUAY_TOP + 0.84) / 2, 1.6], [0.56, 0.84 - QUAY_TOP + 0.06, 1.8], pick(SLAB));
    // a second, lower opening at the water, beyond the quay
    masonry.box([-4.55, 0.42 + 0.85, 5.2], [0.34, 1.7, 0.26], pick(SLAB));
    masonry.box([-4.55, 0.42 + 0.85, 6.1], [0.34, 1.7, 0.26], pick(SLAB));
    masonry.box([-4.57, 0.42 + 1.84, 5.65], [0.44, 0.3, 1.3], pick(SLAB));
    masonry.box([-4.68, 0.42 + 0.85, 5.65], [0.3, 1.7, 0.66], VOID);
    masonry.box([-4.4, 0.25, 5.65], [0.6, 0.34, 1.4], pick(SLAB));
  }

  /* ------------------------------------------------------------ right: stair, landing, lookout */
  // first flight: eleven steps east from the quay, rising 0.4 -> 2.6
  const t1 = 3.4 / 11;
  for (let i = 0; i < 11; i++) {
    const x0 = 3.6 + i * t1;
    const top = QUAY_TOP + 0.2 * (i + 1);
    masonry.box([x0 + t1 / 2 + 0.02, (top - 0.8) / 2, 1.18], [t1 + 0.04, top + 0.8, 1.96], pick(SLAB));
  }
  // landing and second flight: eight steps toward the island, rising 2.6 -> 4.2
  masonry.box([7.95, (LANDING_TOP - 0.8) / 2, 1.18], [1.9, LANDING_TOP + 0.8, 1.96], pick(SLAB));
  const t2 = 2.6 / 8;
  for (let i = 0; i < 8; i++) {
    const z1 = 0.2 - i * t2;
    const top = LANDING_TOP + 0.2 * (i + 1);
    masonry.box([7.95, (top - 0.8) / 2, z1 - t2 / 2 - 0.02], [1.9, top + 0.8, t2 + 0.04], pick(SLAB));
  }
  // parapets on the water side of both flights
  parapet(3.6, -0.075, 7.0, -0.075, -0.8, QUAY_TOP + 0.9, LANDING_TOP + 0.85, 0.55);
  masonry.box([3.55, 0.5, -0.075], [0.6, 2.6, 0.62], pick(STONE));
  masonry.box([3.55, 1.84, -0.075], [0.7, 0.1, 0.72], COPING);
  a.rectBlock(3.25, -0.4, 3.85, 0.25);
  parapet(6.825, 0.2, 6.825, -2.4, -0.8, LANDING_TOP + 0.85, TERRACE_TOP + 0.85);
  // terrace plinth, paving and parapets
  masonry.box([8.62, (TERRACE_TOP - 0.16 - 0.8) / 2, -4.05], [5.1, TERRACE_TOP - 0.16 + 0.8, 3.65], DARK);
  paved(6.05, 11.2, -5.9, -2.2, TERRACE_TOP, false);
  parapet(6.225, -2.2, 6.225, -5.9, -0.8, TERRACE_TOP + 0.85, TERRACE_TOP + 0.85);
  coursedWall(masonry, 6.05, -5.6, 11.2, -5.6, 0.5, -0.8, TERRACE_TOP - 0.1, TERRACE_TOP - 0.1, STONE, rnd);
  // a low broken rim of living rock between the lookout and the drop
  for (let x = 6.2; x < 10.2; x += 0.42 + rnd() * 0.22) {
    const h = 0.2 + rnd() * 0.42;
    const size = 0.28 + rnd() * 0.16;
    bare.add(boulderGeometry(new THREE.Vector3(x, TERRACE_TOP + h * 0.4, -5.62 - rnd() * 0.18), size, h, 0.3 + rnd() * 0.12, Math.round(x * 97), '#4a2a16', '#1a0f09'));
  }
  coursedWall(masonry, 11.025, -5.9, 11.025, -2.2, 0.35, -0.8, TERRACE_TOP - 0.14, TERRACE_TOP - 0.14, STONE, rnd);
  parapet(9.775, -5.3, 9.775, -2.4, TERRACE_TOP, TERRACE_TOP + 0.62, TERRACE_TOP + 0.62);
  parapet(6.05, -2.32, 6.65, -2.32, -0.8, TERRACE_TOP + 0.85, TERRACE_TOP + 0.85, 0.24);
  // a stone bench against the east parapet, an urn on its far corner (clear of the lookout's view)
  masonry.box([9.36, TERRACE_TOP + 0.43, -3.8], [0.5, 0.1, 1.55], COPING);
  for (const z of [-3.2, -4.4]) masonry.box([9.36, TERRACE_TOP + 0.2, z], [0.36, 0.4, 0.18], pick(STONE));
  a.rectBlock(9.1, -4.6, 9.62, -3.0);
  {
    const pts = [[0.12, 0], [0.16, 0.05], [0.1, 0.12], [0.12, 0.2], [0.24, 0.38], [0.25, 0.5], [0.2, 0.62], [0.24, 0.67], [0.22, 0.7], [0.0, 0.7]].map(([r, y]) => new THREE.Vector2(r, y));
    const urn = new THREE.LatheGeometry(pts, 16);
    urn.scale(0.8, 0.8, 0.8);
    urn.translate(9.775, TERRACE_TOP + 0.62, -5.1);
    masonry.add(urn, COPING.clone().multiplyScalar(0.9));
  }

  // rock walling the stair on its landward side, the cypress slope, low rocks behind
  crag([3.5, 9.0], [1.9, 5.0], 5.0, 21);
  crag([8.6, 12.8], [-2.3, 5.0], 6.6, 22);
  crag([3.9, 8.7], [4.5, 7.1], 1.9, 23);
  crag([10.9, 13.4], [-6.4, -1.9], 4.2, 24);
  // low stones at the water along the quay and mole (all below the panel's lower edge)
  const stones: Array<[number, number, number, number]> = [
    [-1.95, -3.3, 0.5, 0.42], [1.95, -4.5, 0.55, 0.5], [-1.85, -6.1, 0.45, 0.35], [2.4, -2.7, 0.6, 0.45],
    [4.7, -1.2, 0.5, 0.5], [-5.3, -3.9, 0.7, 0.8], [-6.6, -4.1, 0.6, 0.55], [-0.4, 13.7, 0.5, 0.3], [-4.2, 12.2, 0.55, 0.45], [5.4, -0.7, 0.45, 0.4],
  ];
  stones.forEach(([x, z, r, top], i) => {
    bare.add(boulderGeometry(new THREE.Vector3(x, top * 0.3, z), r, top * 0.85, r * 0.85, 40 + i, '#4a2814', '#1c1009'));
  });
  // broken rock along both sides of the mole and the quay's front, so no edge is ruled
  for (let i = 0; i < 46; i++) {
    const onMole = i < 30;
    const side = i % 2 ? -1 : 1;
    const x = onMole ? side * (1.32 + rnd() * 0.25) : side * (1.5 + rnd() * 2.6);
    const z = onMole ? -2.1 - rnd() * 5.7 : -2.15 - rnd() * 0.25;
    const r = 0.18 + rnd() * rnd() * 0.45;
    bare.add(boulderGeometry(new THREE.Vector3(x, 0.02 + rnd() * 0.14, z), r, r * (0.5 + rnd() * 0.3), r * (0.8 + rnd() * 0.6), 300 + i, '#452513', '#190e08'));
  }
  for (let i = 0; i < 6; i++) {
    bare.add(boulderGeometry(new THREE.Vector3(-1.1 + i * 0.44, 0.02, -8.05 - rnd() * 0.2), 0.3 + rnd() * 0.18, 0.2 + rnd() * 0.1, 0.3, 360 + i, '#452513', '#190e08'));
  }

  // a stone bench against the rock by the tomb steps: a slab on two block supports
  masonry.box([-4.3, QUAY_TOP + 0.4, 3.15], [0.5, 0.1, 1.0], COPING);
  for (const z of [2.75, 3.55]) masonry.box([-4.3, QUAY_TOP + 0.18, z], [0.38, 0.36, 0.14], pick(STONE));
  a.rectBlock(-4.6, 2.55, -4.0, 3.75);
  // chipped stones and rubble along the quay edge and at the stair foot
  for (let i = 0; i < 12; i++) {
    const zEdge = rnd() < 0.5;
    const x = zEdge ? -4.4 + rnd() * 8.2 : (rnd() < 0.5 ? -4.5 : 3.9);
    const z = zEdge ? (rnd() < 0.5 ? -1.95 : 3.7) : -1.8 + rnd() * 5.4;
    if (!zEdge && x > 0 && z > 0.2 && z < 1.8) continue;
    const sz = 0.04 + rnd() * 0.06;
    masonry.box([x, QUAY_TOP + sz * 0.4, z], [sz * 1.6, sz * 0.8, sz * 1.2], pick(STONE), rnd() * 3);
  }

  bare.mesh('islet: broken rock', mat, g);
  const masonryMesh = masonry.mesh('islet: quay, mole, jetty, stairs and lookout', mat, g);
  if (masonryMesh) roughenGeometry(masonryMesh.geometry, 0.016);
  const rockMesh = rocks.mesh('islet: rocks', mat, g);
  const ground = rockMesh ? [rockMesh] : [];

  /* ------------------------------------------------------------ cypresses and flowering shrubs */
  const light = new THREE.Vector3(-0.6, 0, 0.8).normalize();
  const cyp: Array<[number, number, number, number, number]> = [
    // x, z, height, crown radius, fallback base
    [10.55, -4.35, 15.5, 1.05, TERRACE_TOP],
    [11.0, -0.7, 18.5, 1.2, 5.2],
    [11.9, 2.5, 20, 1.3, 5.0],
    [9.7, 3.7, 13.5, 0.95, 4.3],
    [6.3, 3.9, 12, 0.9, 4.0],
    [7.6, 5.9, 11, 0.85, 1.4],
  ];
  cyp.forEach(([x, z, ht, r, fb], i) => {
    const base = x === 10.55 ? TERRACE_TOP : dropOnto(ground, x, z, 30, fb) - 0.3;
    const top = base + ht;
    const foot = base + 1.1;
    const profile = (y: number): [number, number] => {
      const t = Math.min(1, Math.max(0, (y - foot) / (top - foot)));
      return [x, r * (0.5 + 0.5 * Math.min(1, t / 0.18)) * Math.max(0.05, 1 - Math.max(0, (t - 0.3) / 0.7)) ** 0.85];
    };
    cypress({ profile, z, base, top, seed: 30 + i * 7, grain: 0.55 }, growth, light);
    a.block(x, z, 0.3);
  });

  const shrub = (cx: number, cz: number, size: number, seed: number) => {
    const r = seeded(seed);
    const base = dropOnto(ground, cx, cz, 30, QUAY_TOP);
    const leaf = [new THREE.Color('#1e2414'), new THREE.Color('#29301a'), new THREE.Color('#171c10')];
    const flower = [new THREE.Color('#b99a93'), new THREE.Color('#a8858a'), new THREE.Color('#cdb3a2')];
    for (let k = 0; k < 11; k++) {
      const ang = r() * Math.PI * 2;
      const rad = size * (0.2 + r() * 0.6);
      const p = new THREE.Vector3(cx + Math.cos(ang) * rad, base + size * (0.35 + r() * 0.75), cz + Math.sin(ang) * rad);
      growth.add(limbGeometry(new THREE.Vector3(cx + (r() - 0.5) * 0.2, base - 0.05, cz + (r() - 0.5) * 0.2), p, 0.045, 0.015, 5), new THREE.Color('#2e2418'));
      // a tuft of small pointed leaves about the twig's end
      const tint = leaf[k % 3].clone().multiplyScalar(0.85 + r() * 0.3);
      for (let q = 0; q < 34; q++) {
        const o = new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
        const s = new THREE.ConeGeometry(size * 0.055, size * (0.2 + r() * 0.16), 3);
        s.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), o));
        s.translate(p.x + o.x * size * 0.3 * r(), p.y + o.y * size * 0.22 * r(), p.z + o.z * size * 0.3 * r());
        growth.add(s, tint);
      }
      for (let q = 0; q < 6; q++) {
        const fl = new THREE.SphereGeometry(0.045 + r() * 0.03, 5, 4);
        const fa = r() * Math.PI * 2;
        const fr = size * 0.32;
        fl.translate(p.x + Math.cos(fa) * fr, p.y + (r() - 0.2) * size * 0.25, p.z + Math.sin(fa) * fr);
        growth.add(fl, flower[q % 3]);
      }
    }
  };
  shrub(5.9, 2.45, 0.9, 71); // over the first flight
  shrub(6.2, 4.6, 1.1, 72); // seen from the jetty (rear study, left)
  shrub(9.0, 2.3, 0.8, 73); // above the landing
  shrub(-5.4, 8.6, 0.9, 74); // on the rock beside the jetty
  const gm = a.material('#ffffff');
  gm.vertexColors = true;
  gm.roughness = 1;
  growth.mesh('islet: cypresses and flowering shrubs', gm, g);
}

/** Walkable ground of the islet (heights, metres above the water). */
export function isletHeight(x: number, z: number): number {
  const inR = (x0: number, x1: number, z0: number, z1: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
  if (inR(6.4, 9.6, -5.2, -2.4)) return TERRACE_TOP;
  if (inR(7.0, 8.6, -2.4, 0.2)) return LANDING_TOP + (1.6 * (0.2 - z)) / 2.6;
  if (inR(7.0, 8.6, 0.2, 1.8)) return LANDING_TOP;
  if (inR(3.6, 7.0, 0.2, 1.8)) return QUAY_TOP + (2.2 * (x - 3.6)) / 3.4;
  if (inR(-4.6, -3.6, 0.7, 2.5)) return QUAY_TOP + 0.44 * Math.min(1, Math.max(0, (-3.6 - x) / 0.8));
  if (inR(-4.6, 3.6, -1.6, 3.4)) return QUAY_TOP;
  if (inR(-0.85, 0.85, -7.45, -1.6)) return QUAY_TOP;
  if (inR(-3.15, -1.35, 3.4, 12.55)) return QUAY_TOP;
  return 0;
}

/** Where the visitor may stand: on stone, never on the water. */
const WALK: Array<[number, number, number, number]> = [
  [-4.1, 3.4, -1.4, 3.2], // quay
  [-4.35, -3.6, 1.2, 2.0], // tomb landing, between the jambs
  [-0.6, 0.6, -7.2, -1.4], // mole
  [-2.9, -1.6, 3.0, 12.3], // jetty
  [3.4, 7.05, 0.45, 1.55], // first flight
  [7.0, 8.35, 0.45, 1.55], // landing
  [7.25, 8.35, -2.6, 0.55], // second flight
  [6.75, 9.3, -4.85, -2.5], // lookout terrace
];

export function isletBounded(x: number, z: number): boolean {
  for (const [x0, x1, z0, z1] of WALK) if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return true;
  return false;
}

export type { V3 };

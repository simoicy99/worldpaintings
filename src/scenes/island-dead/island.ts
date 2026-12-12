import * as THREE from 'three';
import type { AtelierContext, ReliefShape } from '../../atelier';
import * as T from './traces';
import { cypress } from './cypress';
import { cliffGeometry, inRing, type CliffLayer } from './cliff';
import { boulderGeometry } from './massif';
import { weatherStone } from './pigment';
import { limbGeometry, materialOf, Merger, paint, paintedMesh, paintToward, rockGeometry, seeded, type V3 } from './util';

/**
 * The island itself, as Böcklin painted it from the water.
 *
 * Every principal mass is a hand-traced relief at its own depth, chosen where its foot meets
 * the water on the painter's ray: the foot boulders at 23.6 m, the front crag and the stair pier
 * at 25.8 to 26 m, the white wall at 27.3 m on top of the pier, the upper crag at 29 m, the dark
 * rear crag at 30.2 m, the cove slope at 34 m, the quay wall of the cove at 40 m, nine cypresses
 * between 43 and 50 m and the grove behind them at 53 m. On the right the rocks at the water
 * stand at 25 m in front of the crag at 31 m, which carries the tomb door and its white terrace.
 *
 * Behind the shallow painted faces one carved cliff mass per island (massif.ts) gives ledges,
 * sides and backs, all out of the painter's sight; the cypresses are grown as trees (cypress.ts)
 * that wear the panel where they face him. Under the cove quay a footing reaches down to the water.
 *
 * The boat is modelled: a clinker-less rowing boat with transom, gunwales, thwarts and floor, the
 * oarsman on the stern thwart with his oars, the white standing figure and the draped coffin
 * with its garland, each part painted with its own traced patch of the panel.
 */
export interface IslandResult {
  outlines: T.Ring[];
}

export function buildIsland(a: AtelierContext): IslandResult {
  const outlines: T.Ring[] = [];
  const eye = a.eye;

  const relief = (name: string, outline: T.Ring, depth: number, thickness: number, color: string, shape: ReliefShape, front?: number): THREE.Group => {
    outlines.push(outline);
    if (thickness > 0.1) covers.push([outline, depth + 0.15]);
    return a.relief({ name, outline, depth, thickness, color, shape, relief: front, base: false });
  };

  /** Registers a traced patch (erased from the far paint, ranked) and returns its painted material for modelled parts. */
  const paintOf = (name: string, outline: T.Ring, depth: number, color: string): THREE.Material => {
    const g = relief(`${name}:paint`, outline, depth, 0.02, color, 'hard');
    let mat: THREE.Material | null = null;
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.visible = false;
      mat = Array.isArray(m.material) ? m.material[0] : m.material;
    });
    return mat ?? a.material(color);
  };

  /** World bounds of a traced outline laid at `depth`. */
  const bounds = (outline: T.Ring, depth: number) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const [u, v] of outline) {
      const p = a.pixel(u, v, depth);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    return { x0, x1, y0, y1 };
  };

  const rockMat = a.material('#ffffff');
  rockMat.vertexColors = true;

  /** Traced outlines with their depths, for hiding modelled bodies behind them. */
  const covers: Array<[T.Ring, number]> = [];

  /** True when the painter's line to `x` passes through a traced relief nearer than `x`. */
  const behindCover = (x: THREE.Vector3): boolean => {
    const r = a.project(x);
    if (!r) return false;
    const d = -x.z - 0.4;
    return covers.some(([o, od]) => od < d && inRing(o, r.u, r.v));
  };

  /**
   * Drops every triangle the painter could see any part of (centroid or an edge midpoint outside
   * the nearer reliefs). Fitted vertices alone do not guarantee hidden faces: a triangle between
   * two covered vertices can still span an uncovered gap such as the quay's reflection.
   */
  const cullSeen = (src: THREE.BufferGeometry): THREE.BufferGeometry => {
    const geo = src.index ? src.toNonIndexed() : src;
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const col = geo.getAttribute('color') as THREE.BufferAttribute | undefined;
    const keepP: number[] = [];
    const keepC: number[] = [];
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const t = new THREE.Vector3();
    for (let i = 0; i < pos.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, i + k);
      const probes = [
        t.copy(v[0]).add(v[1]).add(v[2]).multiplyScalar(1 / 3).clone(),
        t.copy(v[0]).add(v[1]).multiplyScalar(0.5).clone(),
        t.copy(v[1]).add(v[2]).multiplyScalar(0.5).clone(),
        t.copy(v[2]).add(v[0]).multiplyScalar(0.5).clone(),
      ];
      if (!probes.every(behindCover)) continue;
      for (let k = 0; k < 3; k++) {
        keepP.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
        if (col) keepC.push(col.getX(i + k), col.getY(i + k), col.getZ(i + k));
      }
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(keepP, 3));
    if (col) out.setAttribute('color', new THREE.Float32BufferAttribute(keepC, 3));
    out.computeVertexNormals();
    return out;
  };

  /* ------------------------------------------------------------ the two islands and the cove */
  // every painted depth is registered (for the background and the paint), then built as one mass
  const layer = (name: string, outline: T.Ring, depth: number, color: string, dressed = false): CliffLayer & { mat: THREE.Material } => {
    outlines.push(outline);
    covers.push([outline, depth + 0.15]);
    return { outline, depth, dressed, mat: paintOf(name, outline, depth, color) };
  };
  const img = a.original.image as HTMLImageElement;
  const plate = document.createElement('canvas');
  plate.width = 420;
  plate.height = 254;
  const c2d = plate.getContext('2d', { willReadFrequently: true });
  c2d?.drawImage(img, 0, 0, plate.width, plate.height);
  const pixels = c2d?.getImageData(0, 0, plate.width, plate.height).data;
  // the stone's own colour there, for the sides the painter never saw
  const sample = (u: number, v: number): THREE.Color => {
    const i = (Math.min(253, Math.max(0, Math.round(v * 253))) * 420 + Math.min(419, Math.max(0, Math.round(u * 419)))) * 4;
    const c = new THREE.Color('#24140c');
    if (pixels) c.lerp(new THREE.Color().setRGB(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255, THREE.SRGBColorSpace), 0.75);
    return c.multiplyScalar(1.15);
  };
  const cliff = (name: string, layers: Array<CliffLayer & { mat: THREE.Material }>, reach: number, round: number, seed: number) => {
    const mat = layers[0].mat as THREE.MeshStandardMaterial;
    mat.vertexColors = true;
    const g = a.group(name);
    const m = new THREE.Mesh(cliffGeometry(a, { layers, reach, round, seed }, sample), mat);
    m.name = `${name}: rock`;
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.paint = true;
    g.add(m);
    return m;
  };

  const boulders = layer('left island: boulders at the foot', T.LEFT_BOULDERS, 23.6, '#3b2214');
  const crag = layer('left island: front crag', T.LEFT_CRAG, 25.8, '#3f2010');
  const pier = layer('left island: stair pier', T.PIER, 26.0, '#4d2f1c', true);
  const wall = layer('left island: white wall', T.WALL, 27.3, '#6e4724', true);
  const upper = layer('left island: upper crag', T.LEFT_UPPER, 29, '#35190d');
  const rear = layer('left island: rear crag', T.LEFT_REAR, 30.2, '#24130b');
  const left = cliff('left island', [boulders, crag, pier, wall, upper, rear], 8, 2.6, 2);
  a.mark('left-wall', left, a.pixel(0.25119, 0.498031, 27.1));

  const slopeLayer = layer('cove: dark slope under the cypresses', T.COVE_SLOPE, 34, '#1c120c');
  const cove = cliff('cove slope', [slopeLayer], 5, 2.2, 5);

  const quay = relief('cove: quay wall and statue', T.QUAY, 40, 3.4, '#5a4128', 'hard');
  {
    // its footing down to the water (the panel paints its reflection there)
    const mat = materialOf(quay);
    const b = bounds(T.QUAY, 40);
    if (mat) {
      const g = new THREE.BoxGeometry(b.x1 - b.x0 + 0.4, b.y0 + 0.9, 3.6);
      g.translate((b.x0 + b.x1) / 2, (b.y0 - 0.9) / 2 + 0.05, -41.6);
      const m = paintedMesh('cove: quay footing', g, mat, quay);
      paintToward(m, eye);
    }
  }

  const grove = relief('grove: cypress mass', T.GROVE, 57, 0.5, '#10100b', 'foliage', 0.4);
  {
    // the ground the grove stands on, behind the cove slope and the quay (hidden from the painter by them)
    const geo = rockGeometry({ x: [-11, 12], z: [-64, -41], y: [-0.8, 2.3], seed: 9, amp: 0.8, taper: 0.1, freq: 0.15, lit: '#2a1a10', shade: '#100a06', moss: '#10130a' });
    const m = new THREE.Mesh(cullSeen(geo), rockMat);
    m.name = 'grove: island ground';
    m.receiveShadow = true;
    grove.add(m);
  }

  /** The traced outline stood upright at `depth`, read across at height y. */
  const spanAt = (outline: T.Ring, depth: number) => {
    const pts = outline.map(([u, v]) => a.pixel(u, v, depth));
    const across = (y: number): [number, number] | null => {
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const p = pts[i];
        const q = pts[j];
        if (p.y > y === q.y > y) continue;
        const x = p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y);
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      return hi > lo ? [(lo + hi) / 2, (hi - lo) / 2] : null;
    };
    const ys = pts.map((p) => p.y);
    return { across, lo: Math.min(...ys), hi: Math.max(...ys) };
  };

  const light = new THREE.Vector3(-0.55, 0, 0.8).normalize();
  const foliage = new Merger();
  const cypresses: Array<[string, T.Ring, number]> = [
    ['CY1', T.CY1, 43],
    ['CY1B', T.CY1B, 46],
    ['CY2', T.CY2, 45],
    ['CY3', T.CY3, 44],
    ['CY4', T.CY4, 48],
    ['CY5', T.CY5, 46],
    ['CY6', T.CY6, 50],
    ['CY7', T.CY7, 45],
    ['CY8', T.CY8, 48],
  ];
  cypresses.forEach(([key, outline, depth], i) => {
    const name = `grove: cypress ${key.toLowerCase()}`;
    const mat = paintOf(name, outline, depth, '#ffffff') as THREE.MeshStandardMaterial;
    mat.vertexColors = true;
    const g = a.group(name);
    const s = spanAt(outline, depth);
    // below the traced foot the crown carries on down, out of the painter's sight
    const profile = (y: number): [number, number] | null => {
      const r = s.across(Math.max(y, s.lo + 0.2));
      return r && [r[0], r[1] * 1.04];
    };
    cypress({ profile, z: -depth, base: 1.2, top: s.hi, seed: 101 + i * 13 }, foliage, light);
    const m = foliage.mesh(name, mat, g);
    if (m) {
      m.userData.paint = true;
      paintToward(m, eye);
    }
    if (key === 'CY5') a.mark('cypress', g, a.pixel(0.542262, 0.051181, depth));
  });

  // the deeper grove: lesser spires standing between and behind, filling the painted mass
  {
    const r = seeded(5311);
    const mat = a.material('#ffffff');
    mat.vertexColors = true;
    for (let i = 0; i < 26; i++) {
      const u = 0.345 + ((i * 0.618) % 1) * 0.285;
      const depth = 49.5 + r() * 6;
      const s = spanAt(T.GROVE, depth);
      const x = a.pixel(u, 0.6, depth).x;
      let top = s.hi;
      while (top > 3) {
        const q = s.across(top);
        if (q && Math.abs(x - q[0]) < q[1] - 0.6) break;
        top -= 0.3;
      }
      top -= 0.3 + r() * 3;
      if (top < 5) continue;
      const w = 0.6 + r() * 0.55;
      const profile = (y: number): [number, number] => [x, w * Math.min(1, ((top - y) / ((top - 1) * 0.6)) ** 0.8 || 0.04)];
      cypress({ profile: (y) => (y < top ? profile(y) : null), z: -depth, base: 1.0, top, seed: 700 + i }, foliage, light);
    }
    foliage.mesh('grove: inner spires', mat, grove);
  }

  /* ------------------------------------------------------------ right island */
  const rrocks = layer('right island: rocks at the water', T.RIGHT_ROCKS, 25, '#3a1e10');
  const shrub = layer('right island: flowering shrub', T.SHRUB, 28.6, '#2a2416');
  const rcrag = layer('right island: crag', T.RIGHT_CRAG, 31, '#43200d');
  const right = cliff('right island', [rrocks, shrub, rcrag], 10, 3, 9);

  // tomb door: dark opening, red lintel and jambs, two pale pilasters, sill
  {
    const mat = paintOf('right island: tomb door', T.DOOR, 29.75, '#3a1a0c');
    if (mat) (mat as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
    const g = a.group('right island: tomb door');
    const D = 29.8;
    const tl = a.pixel(0.747, 0.518, D);
    const br = a.pixel(0.789, 0.61, D);
    const w = br.x - tl.x;
    const h = tl.y - br.y;
    const cx = (tl.x + br.x) / 2;
    const cy = (tl.y + br.y) / 2;
    const add = (name: string, size: V3, at: V3) => {
      const geo = new THREE.BoxGeometry(...size);
      geo.translate(...at);
      const m = paintedMesh(name, geo, mat, g);
      paintToward(m, eye);
      return m;
    };
    const panel = add('door: dark opening', [w * 1.12, h * 1.08, 0.14], [cx, cy, -(D + 0.12)]);
    add('door: lintel', [w * 1.06, h * 0.11, 0.42], [cx, tl.y - h * 0.055, -(D - 0.05)]);
    add('door: left jamb', [w * 0.12, h * 0.9, 0.34], [tl.x + w * 0.06, cy - h * 0.05, -(D - 0.02)]);
    add('door: right jamb', [w * 0.12, h * 0.9, 0.34], [br.x - w * 0.06, cy - h * 0.05, -(D - 0.02)]);
    add('door: sill', [w * 1.1, 0.14, 0.6], [cx, br.y + 0.07, -(D - 0.1)]);
    for (const u of [0.7585, 0.7765]) {
      const top = a.pixel(u, 0.531, D - 0.25);
      const bot = a.pixel(u, 0.606, D - 0.25);
      const m = paintedMesh('door: pilaster', limbGeometry(bot, top, 0.07, 0.06), mat, g);
      paintToward(m, eye);
    }
    a.mark('door', panel, a.pixel(0.752381, 0.584646, D - 0.05));

    const tmat = paintOf('right island: white terrace', T.TERRACE, 29.3, '#8d5e2b');
    const t0 = a.pixel(0.714, 0.624, 29.25);
    const t1 = a.pixel(0.8, 0.681, 29.25);
    const geo = new THREE.BoxGeometry((t1.x - t0.x) * 1.04, (t0.y - t1.y) * 1.06, 1.9);
    geo.translate((t0.x + t1.x) / 2, (t0.y + t1.y) / 2, -(29.25 + 0.95));
    const tm = paintedMesh('terrace: slab', geo, tmat, g);
    paintToward(tm, eye);
  }

  /* ------------------------------------------------------------ fallen stone */
  fallenStone(a, [left, cove, right], outlines);

  /* ------------------------------------------------------------ the boat */
  buildBoat(a, paintOf);
  a.erase(T.OAR, 3);
  outlines.push(T.OAR);

  return { outlines };
}

/**
 * Boat, oarsman, standing figure and coffin, at the depths the panel's waterline gives.
 * One traced patch paints them all (so no part of the group hides another's paint), and each
 * part carries its own colour for the sides the painter never saw.
 */
function buildBoat(a: AtelierContext, paintOf: (name: string, o: T.Ring, d: number, c: string) => THREE.Material): void {
  const eye = a.eye;
  const g = a.group('boat');
  const stern = a.fromGround(0.391, 0.906);
  const bow = a.fromGround(0.47, 0.884);
  stern.y = 0;
  bow.y = 0;
  const f = bow.clone().sub(stern);
  const L = f.length();
  f.normalize();
  const side = new THREE.Vector3(-f.z, 0, f.x); // starboard (right, looking to the bow)
  const yaw = Math.atan2(-f.x, -f.z);
  const P = (along: number, lateral: number, y: number) => stern.clone().addScaledVector(f, along).addScaledVector(side, lateral).setY(y);
  const depthOf = (p: THREE.Vector3) => -p.z;

  const mat = paintOf('boat', T.BOAT, 19.5, '#b08a52') as THREE.MeshStandardMaterial;
  mat.vertexColors = true;
  const HULL = new THREE.Color('#9a7b52');
  const RAIL = new THREE.Color('#7a3a1e');
  const WOOD = new THREE.Color('#4a3522');
  const CLOAK = new THREE.Color('#6a4630');
  const SKIN = new THREE.Color('#b8925a');
  const SHROUD = new THREE.Color('#d8c49a');
  const DRAPE = new THREE.Color('#cdb489');
  const LEAVES = new THREE.Color('#3a3018');
  const part = (name: string, geo: THREE.BufferGeometry, c: THREE.Color): THREE.Mesh => {
    paint(geo, c);
    const m = paintedMesh(name, geo, mat, g);
    paintToward(m, eye);
    return m;
  };

  const B = 0.66;
  const beam = (t: number) => (t < 0.5 ? B * (0.78 + 0.22 * Math.sin(Math.PI * t)) : B * Math.cos(((t - 0.5) / 0.5) * Math.PI * 0.5) ** 0.75);
  const sheer = (t: number) => 0.44 + 0.17 * t ** 2.5;
  const keel = (t: number) => -0.17 + 0.12 * t ** 3;

  // hull: an outer shell from gunwale to keel to gunwale closed by the transom, and an inner
  // shell 4 cm inside it facing inward, so the inside the painter looks down into takes the paint
  {
    const N = 18;
    const lat = [-1, -0.86, 0, 0.86, 1];
    const shell = (inset: number, inward: boolean): THREE.BufferGeometry => {
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const b = Math.max(0, beam(t) - inset);
        const ys = [sheer(t), -0.03 + inset, keel(t) + inset, -0.03 + inset, sheer(t)];
        const along = inward ? Math.min(L * t + inset, L * 0.99) : L * t;
        for (let k = 0; k < 5; k++) {
          const p = P(along, lat[k] * b, ys[k]);
          pos.push(p.x, p.y, p.z);
        }
      }
      for (let i = 0; i < N; i++) for (let k = 0; k < 4; k++) {
        const a0 = i * 5 + k;
        if (inward) idx.push(a0, a0 + 1, a0 + 5, a0 + 1, a0 + 6, a0 + 5);
        else idx.push(a0, a0 + 5, a0 + 1, a0 + 1, a0 + 5, a0 + 6);
      }
      if (inward) idx.push(0, 2, 1, 0, 3, 2, 0, 4, 3);
      else idx.push(0, 1, 2, 0, 2, 3, 0, 3, 4);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      return geo;
    };
    const hull = part('boat: hull', shell(0, false), HULL);
    part('boat: hull inside', shell(0.045, true), HULL.clone().multiplyScalar(0.7));
    a.mark('boat', hull, a.pixel(0.413095, 0.875984, depthOf(P(L * 0.16, 0, 0))));
  }
  // gunwales, stem, thwarts, floorboards
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const t0 = i / 6;
      const t1 = (i + 1) / 6;
      part('boat: gunwale', limbGeometry(P(L * t0, s * beam(t0) * 0.99, sheer(t0) + 0.02), P(L * t1, s * beam(t1) * 0.99, sheer(t1) + 0.02), 0.045, 0.045, 6), RAIL);
    }
  }
  part('boat: transom rail', limbGeometry(P(0, -beam(0), sheer(0) + 0.02), P(0, beam(0), sheer(0) + 0.02), 0.045, 0.045, 6), RAIL);
  part('boat: stem', limbGeometry(P(L * 0.97, 0, keel(1)), P(L * 1.02, 0, sheer(1) + 0.1), 0.05, 0.04, 6), WOOD);
  for (const t of [0.14, 0.5, 0.78]) {
    const geo = new THREE.BoxGeometry(beam(t) * 1.9, 0.05, 0.24);
    geo.rotateY(yaw);
    const c = P(L * t, 0, sheer(t) - 0.16);
    geo.translate(c.x, c.y, c.z);
    part('boat: thwart', geo, WOOD);
  }
  {
    const geo = new THREE.BoxGeometry(0.75, 0.04, L * 0.8);
    geo.rotateY(yaw);
    const c = P(L * 0.45, 0, 0.06);
    geo.translate(c.x, c.y, c.z);
    part('boat: floorboards', geo, WOOD);
  }

  // where along the boat's centre line a panel column falls
  const alongFor = (u: number): number => {
    let best = 0;
    let err = Infinity;
    for (let t = 0; t <= 1; t += 0.005) {
      const q = a.project(P(L * t, 0, 0.5));
      if (q && Math.abs(q.u - u) < err) {
        err = Math.abs(q.u - u);
        best = t;
      }
    }
    return best;
  };

  // the oarsman, hunched on the stern thwart in a brown cloak
  {
    const t = alongFor(0.409);
    const seat = P(L * t, -0.05, sheer(t) - 0.12);
    const headTop = a.pixel(0.4095, 0.835, depthOf(seat)).y;
    const shoulder = P(L * t + 0.14, -0.02, headTop - 0.3);
    part('oarsman: cloak', limbGeometry(seat, shoulder, 0.33, 0.23, 14), CLOAK);
    {
      const geo = new THREE.SphereGeometry(0.16, 14, 10);
      geo.scale(1, 1.3, 1);
      const hp = shoulder.clone().setY(headTop - 0.16).addScaledVector(f, 0.05);
      geo.translate(hp.x, hp.y, hp.z);
      part('oarsman: head', geo, SKIN);
    }
    const grip = (s: number) => P(L * t + 0.42, s * 0.36, sheer(t) + 0.05);
    for (const s of [-1, 1]) {
      const elbow = P(L * t + 0.3, s * 0.3, shoulder.y - 0.28);
      part('oarsman: upper arm', limbGeometry(shoulder.clone().addScaledVector(side, s * 0.17), elbow, 0.07, 0.055, 8), CLOAK);
      part('oarsman: forearm', limbGeometry(elbow, grip(s), 0.055, 0.045, 8), CLOAK);
      const knee = P(L * t + 0.38, s * 0.13, seat.y + 0.12);
      part('oarsman: thigh', limbGeometry(seat.clone().addScaledVector(side, s * 0.1), knee, 0.085, 0.07, 8), CLOAK);
      part('oarsman: shin', limbGeometry(knee, P(L * t + 0.5, s * 0.15, -0.04), 0.065, 0.05, 8), CLOAK);
    }
    // oars over the gunwales; the port blade lies where the panel paints it
    const portTip = a.fromGround(0.349, 0.902);
    portTip.y = -0.12;
    const lock = (s: number) => P(L * t + 0.42, s * beam(t + 0.1), sheer(t + 0.1) + 0.03);
    const starTip = lock(1).clone().addScaledVector(side, 2.3).addScaledVector(f, -0.6).setY(-0.12);
    for (const [s, tip] of [[-1, portTip], [1, starTip]] as Array<[number, THREE.Vector3]>) {
      part('boat: oar', limbGeometry(grip(s), tip, 0.032, 0.03, 6), WOOD);
      const bladeGeo = new THREE.BoxGeometry(0.17, 0.025, 0.7);
      const dir = tip.clone().sub(lock(s)).normalize();
      bladeGeo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir));
      bladeGeo.translate(tip.x - dir.x * 0.3, tip.y - dir.y * 0.3, tip.z - dir.z * 0.3);
      part('boat: oar blade', bladeGeo, WOOD);
    }
  }

  // the standing figure in white, her back to us, facing the island
  {
    const t = alongFor(0.4292);
    const feet = P(L * t, 0.0, 0.02);
    const top = a.pixel(0.4292, 0.785, depthOf(feet)).y;
    const H = top - feet.y;
    const R = 0.37;
    const prof: Array<[number, number]> = [
      [0.0, 0.0], [0.86, 0.0], [1.0, 0.05], [0.96, 0.18], [0.9, 0.34], [0.86, 0.5], [0.84, 0.6], [0.88, 0.7],
      [0.9, 0.76], [0.76, 0.815], [0.5, 0.845], [0.52, 0.88], [0.52, 0.93], [0.42, 0.975], [0.2, 0.997], [0.0, 1.0],
    ];
    const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * R, y * H)), 28);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      // shroud folds falling from the shoulders, and the hooded head bowed a little
      const fold = 1 + 0.06 * Math.sin(ang * 7 + y * 2.5) * Math.max(0, Math.min(1, (H * 0.8 - y) / (H * 0.5)));
      const fwd = y > H * 0.82 ? (y - H * 0.82) * 0.25 : 0;
      pos.setXYZ(i, x * fold, y, z * fold * 0.8 - fwd);
    }
    geo.computeVertexNormals();
    geo.rotateY(yaw);
    geo.translate(feet.x, feet.y, feet.z);
    const fig = part('boat: white figure', geo, SHROUD);
    a.mark('figure', fig, a.pixel(0.429167, 0.813976, depthOf(feet) - 0.1));
  }

  // the coffin across the bow, under a white drape hung with a garland
  {
    const t = alongFor(0.4515);
    const c = P(L * t, 0.0, 0);
    const top = a.pixel(0.4515, 0.85, depthOf(c)).y;
    {
      const geo = new THREE.BoxGeometry(0.62, top - 0.1, 1.9);
      geo.rotateY(yaw);
      geo.translate(c.x, (top + 0.1) / 2, c.z);
      part('coffin: box', geo, DRAPE.clone().multiplyScalar(0.8));
    }
    {
      const geo = new THREE.BoxGeometry(0.76, 0.32, 2.0, 4, 2, 10);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        const y = pos.getY(i);
        pos.setX(i, pos.getX(i) * (1 + (y < 0 ? 0.08 * Math.sin(z * 9) : 0)));
      }
      geo.computeVertexNormals();
      geo.rotateY(yaw);
      geo.translate(c.x, top - 0.14, c.z);
      part('coffin: drape', geo, DRAPE);
    }
    {
      const geo = new THREE.TorusGeometry(0.42, 0.05, 6, 18, Math.PI);
      geo.rotateZ(Math.PI);
      geo.rotateY(yaw + Math.PI / 2);
      const gp = c.clone().addScaledVector(side, -0.4).setY(top - 0.05);
      geo.translate(gp.x, gp.y, gp.z);
      part('coffin: garland', geo, LEAVES);
    }
  }
}

/**
 * Boulders lying along the two inner flanks at the water. Each is kept only where the island
 * itself hides it from the painter, so the opening is the panel.
 */
function fallenStone(a: AtelierContext, masses: THREE.Mesh[], outlines: T.Ring[]): void {
  const g = a.group('island: fallen stone');
  const mat = weatherStone(a.material('#ffffff'), 0.85);
  mat.vertexColors = true;
  const rc = new THREE.Raycaster();
  const dir = new THREE.Vector3();
  const hidden = (p: THREE.Vector3): boolean => {
    const at = a.project(p);
    if (!at || !outlines.some((o) => inRing(o, at.u, at.v))) return false;
    const far = a.eye.distanceTo(p);
    rc.set(a.eye, dir.subVectors(p, a.eye).normalize());
    const hit = rc.intersectObjects(masses, false)[0];
    return !!hit && hit.distance < far;
  };
  const flank = (x0: number, side: number, y: number, z: number) => {
    rc.set(new THREE.Vector3(x0, y, z), dir.set(side, 0, 0));
    return rc.intersectObjects(masses, false)[0] ?? null;
  };
  const r = seeded(404);
  const skirt = new Merger();
  for (let i = 0; i < 60; i++) {
    const z = -26 - r() * 16;
    const side = i % 2 ? -1 : 1;
    const hit = flank(0.5 * side, side, 0.3, z);
    if (!hit) continue;
    const size = 0.3 + r() ** 2 * 1.1;
    const c = hit.point.clone().add(new THREE.Vector3(size * 0.1 * side, -0.2, 0));
    // every extreme of the stone must be out of sight
    const reach = [[0, 0.8, 0], [1.3, 0.3, 0], [-1.3, 0.3, 0], [0, 0.4, 1.3]].map(([x, y, z]) => c.clone().add(new THREE.Vector3(x * size, y * size, z * size)));
    if (!reach.every((q) => hidden(q.setY(Math.max(0.05, q.y))))) continue;
    skirt.add(boulderGeometry(c, size, size * (0.45 + r() * 0.3), size * (0.8 + r() * 0.5), 900 + i, '#3f1f0e', '#160c07'));
  }
  skirt.mesh('cliff: fallen stone', mat, g);
}

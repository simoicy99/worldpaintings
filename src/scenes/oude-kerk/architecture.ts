import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import {
  AN,
  ARCADE_A,
  ARCADE_C,
  AX,
  C_T,
  CEILING,
  HALF_W,
  P1,
  SCREEN,
  azimuth,
  project,
  toArc,
  type P2,
  type PierSpec,
} from './calib';
import { DARK_STONE, PLASTER, PLINTH, WALL, WOOD, near, paintMesh, solidMesh, type Paints, type Patch } from './paint';

type V3 = [number, number, number];

/* ------------------------------------------------------------------ geometry helpers */

/** position-only, non-indexed copy (so unlike primitives merge) */
export function bare(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g.clone();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', n.getAttribute('position'));
  if (n !== g) n.dispose();
  g.dispose();
  return out;
}

export function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const m = mergeGeometries(gs.map(bare), false);
  if (!m) throw new Error('oude-kerk: merge failed');
  return m;
}

/** splits triangles until no edge is longer than `max` metres (keeps projection tests local) */
export function subdivide(g: THREE.BufferGeometry, max: number): THREE.BufferGeometry {
  const src = (g.index ? g.toNonIndexed() : g).getAttribute('position') as THREE.BufferAttribute;
  const out: number[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const split = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, depth: number): void => {
    const lpq = p.distanceTo(q);
    const lqr = q.distanceTo(r);
    const lrp = r.distanceTo(p);
    const m = Math.max(lpq, lqr, lrp);
    if (m <= max || depth > 10) {
      out.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
      return;
    }
    if (m === lpq) {
      const s = p.clone().lerp(q, 0.5);
      split(p, s, r, depth + 1);
      split(s, q, r, depth + 1);
    } else if (m === lqr) {
      const s = q.clone().lerp(r, 0.5);
      split(p, q, s, depth + 1);
      split(p, s, r, depth + 1);
    } else {
      const s = r.clone().lerp(p, 0.5);
      split(p, q, s, depth + 1);
      split(s, q, r, depth + 1);
    }
  };
  for (let i = 0; i < src.count; i += 3) {
    a.fromBufferAttribute(src, i);
    b.fromBufferAttribute(src, i + 1);
    c.fromBufferAttribute(src, i + 2);
    split(a.clone(), b.clone(), c.clone(), 0);
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  return r;
}

/** octagonal prism with one face turned toward `face` (plan direction) */
function octagon(c: P2, apothem: number, y0: number, y1: number, face: number): THREE.BufferGeometry {
  const R = apothem / Math.cos(Math.PI / 8);
  const g = new THREE.CylinderGeometry(R, R, Math.max(0.005, y1 - y0), 8, 1);
  g.rotateY(face - Math.PI / 8);
  g.translate(c[0], (y0 + y1) / 2, c[1]);
  return g;
}

function lathe(c: P2, profile: Array<[number, number]>, segments = 40): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(r, y)),
    segments,
  );
  g.translate(c[0], 0, c[1]);
  return g;
}

/** box in an arbitrary frame */
function boxAt(center: V3, size: V3, m?: THREE.Matrix4): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(...size);
  g.translate(...center);
  if (m) g.applyMatrix4(m);
  return g;
}

/** frame whose x runs along arcade A, y up, z toward the painter's side; origin at P1 + t */
export function arcadeFrame(t = 0): THREE.Matrix4 {
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(AX[0], 0, AX[1]),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(AN[0], 0, AN[1]),
  );
  m.setPosition(P1[0] + AN[0] * t, 0, P1[1] + AN[1] * t);
  return m;
}

/* ------------------------------------------------------------------ piers */

interface PierLevels {
  course: number;
  plinth: number;
  ledge: number;
  upper: number;
  base: number;
  shaft: number;
  bell: number;
  cap: number;
}

const TALL: PierLevels = { course: 0.137, plinth: 1.6, ledge: 1.68, upper: 2.13, base: 2.4, shaft: 7.2, bell: 7.37, cap: 8.45 };
const SHORT: PierLevels = { course: 0.2, plinth: 1.56, ledge: 1.64, upper: 1.95, base: 2.25, shaft: 6.86, bell: 7.1, cap: 7.74 };
const REAR: PierLevels = { course: 0.15, plinth: 1.2, ledge: 1.27, upper: 1.55, base: 1.8, shaft: 5.45, bell: 5.62, cap: 6.4 };

/** painted silhouette of a pier in the original (source u, v), used to keep paint and to erase */
export interface PierPaint {
  outline: Array<[number, number]>;
  /** shaft edges as painted */
  edges: [number, number];
  /** plinth edges as painted, and the source row where they were read */
  plinth: [number, number, number];
  /** how much of the painter-true correction to apply: lateral (lean) and radius */
  lean: number;
  flare: number;
  /** things that stood in front of this pier in the painting */
  hidden?: (u: number, v: number) => boolean;
  clone?: (u: number, v: number) => [number, number] | null;
}

export interface PierBuilt {
  group: THREE.Group;
  spec: PierSpec;
  levels: PierLevels;
  /** shaft ring centres/radii, bottom to top */
  rings: Array<{ y: number; c: P2; r: number }>;
  faceAngle: number;
}

/** Plinth centre and apothem whose silhouette from the painter's eye spans the painted plinth. */
function plinthFit(spec: PierSpec, paint?: PierPaint): { c: P2; apo: number } {
  if (!paint) return { c: spec.at, apo: spec.r + 0.12 };
  const D = Math.hypot(spec.at[0], spec.at[1]);
  const [uL, uR, v] = paint.plinth;
  const aL = azimuth(uL, v);
  const aR = azimuth(uR, v);
  const az = (aL + aR) / 2;
  // an octagon with a face to the painter is as wide as twice its apothem
  const apo = D * Math.sin((aR - aL) / 2);
  return { c: [D * Math.sin(az), -D * Math.cos(az)], apo };
}

/** Shaft rings whose silhouette from the painter's eye follows the painted (parallel) edges. */
function shaftRings(spec: PierSpec, lv: PierLevels, paint?: PierPaint): Array<{ y: number; c: P2; r: number }> {
  const out: Array<{ y: number; c: P2; r: number }> = [];
  const D = Math.hypot(spec.at[0], spec.at[1]);
  let last: { c: P2; r: number } | null = null;
  const n = Math.max(4, Math.ceil((lv.shaft - lv.base) / 0.3));
  for (let k = 0; k <= n; k++) {
    const y = lv.base + ((lv.shaft - lv.base) * k) / n;
    let c: P2 = [spec.at[0], spec.at[1]];
    let r = spec.r;
    if (paint) {
      const f = new THREE.Vector3(spec.at[0] * (1 - spec.r / D), y, spec.at[1] * (1 - spec.r / D));
      const q = project(f);
      if (q && q.v > 0.0 && q.v < 1) {
        const aL = azimuth(paint.edges[0], q.v);
        const aR = azimuth(paint.edges[1], q.v);
        const az = (aL + aR) / 2;
        const rc = D * Math.sin((aR - aL) / 2);
        const cc: P2 = [D * Math.sin(az), -D * Math.cos(az)];
        c = [spec.at[0] + (cc[0] - spec.at[0]) * paint.lean, spec.at[1] + (cc[1] - spec.at[1]) * paint.lean];
        r = spec.r + (rc - spec.r) * paint.flare;
        last = { c, r };
      } else if (last) {
        c = last.c;
        r = last.r;
      }
    }
    out.push({ y, c, r });
  }
  return out;
}

function ringShaft(rings: Array<{ y: number; c: P2; r: number }>, seg = 48): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (const { y, c, r } of rings) {
    for (let j = 0; j <= seg; j++) {
      const t = (j / seg) * Math.PI * 2;
      pos.push(c[0] + r * Math.sin(t), y, c[1] + r * Math.cos(t));
    }
  }
  const w = seg + 1;
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let j = 0; j < seg; j++) {
      const a = k * w + j;
      const b = a + 1;
      const c = a + w;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Crocket capital: bell, a ring of curled leaves, astragal below, octagonal abacus above. */
function capital(c: P2, r: number, lv: PierLevels, face: number): { stone: THREE.BufferGeometry[]; leaves: THREE.BufferGeometry[] } {
  const stone: THREE.BufferGeometry[] = [];
  const leaves: THREE.BufferGeometry[] = [];
  const h = lv.bell - lv.shaft;
  stone.push(
    lathe(c, [
      [r - 0.01, lv.shaft - 0.01],
      [r + 0.05, lv.shaft + h * 0.15],
      [r + 0.07, lv.shaft + h * 0.5],
      [r + 0.05, lv.shaft + h * 0.85],
      [r - 0.01, lv.bell + 0.01],
    ]),
  );
  const top = lv.cap - Math.min(0.42, (lv.cap - lv.bell) * 0.45);
  stone.push(
    lathe(c, [
      [r, lv.bell],
      [r * 1.02, lv.bell + (top - lv.bell) * 0.35],
      [r * 1.12, lv.bell + (top - lv.bell) * 0.75],
      [r * 1.28, top],
      [r * 1.02, top + 0.001],
    ]),
  );
  stone.push(octagon(c, r * 1.4, top, top + (lv.cap - top) * 0.55, face));
  stone.push(octagon(c, r * 1.32, top + (lv.cap - top) * 0.55, lv.cap, face + Math.PI / 8));
  // crockets: a curled leaf at each of 10 points round the bell, knob turned out and down
  const n = 10;
  for (let i = 0; i < n; i++) {
    const t = face + (i / n) * Math.PI * 2;
    const sx = Math.sin(t);
    const sz = Math.cos(t);
    const y0 = lv.bell + (top - lv.bell) * 0.25;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(c[0] + sx * r * 1.0, y0, c[1] + sz * r * 1.0),
      new THREE.Vector3(c[0] + sx * r * 1.12, y0 + (top - y0) * 0.6, c[1] + sz * r * 1.12),
      new THREE.Vector3(c[0] + sx * r * 1.26, top - 0.02, c[1] + sz * r * 1.26),
      new THREE.Vector3(c[0] + sx * r * 1.32, top - 0.11, c[1] + sz * r * 1.32),
    ]);
    leaves.push(new THREE.TubeGeometry(curve, 10, 0.035, 6, false));
    const knob = new THREE.SphereGeometry(0.05, 10, 8);
    knob.scale(1, 0.8, 1);
    knob.translate(c[0] + sx * r * 1.3, top - 0.12, c[1] + sz * r * 1.3);
    leaves.push(knob);
  }
  return { stone, leaves };
}

export function buildPier(a: AtelierContext, paints: Paints, spec: PierSpec, kind: 'tall' | 'short' | 'rear', paint?: PierPaint): PierBuilt {
  const group = a.group(`pier:${spec.id}`);
  const lv = kind === 'tall' ? TALL : kind === 'short' ? SHORT : REAR;
  const fit = plinthFit(spec, paint);
  const c = fit.c;
  const r = fit.apo - 0.12;
  const face = Math.atan2(-c[0], -c[1]);
  const rings = shaftRings(spec, lv, paint);
  // a little past the painted outline too: there the stone carries the paint beside it, so the
  // opening stays exact where the round model and the painter's parallel edges differ
  const keep = paint ? near(paint.outline, 0.014) : undefined;
  const common = {
    proj: paint ? ('orig' as const) : null,
    keep,
    hidden: paint?.hidden,
    clone: paint?.clone,
    castShadow: true,
  };

  // black base course, octagonal plinth in two stages with a moulded ledge
  paintMesh(paints, subdivide(octagon(c, r + 0.16, 0, lv.course, face), 0.18), { ...common, patch: DARK_STONE, light: 0.7, cover: DARK_STONE }, group, `${spec.id}:course`);
  const plinth = merge([
    octagon(c, r + 0.12, lv.course, lv.plinth, face),
    octagon(c, r + 0.165, lv.plinth, lv.plinth + 0.03, face),
    lathe(c, [
      [r + 0.165 / Math.cos(Math.PI / 8), lv.plinth + 0.03],
      [r + 0.15, lv.plinth + 0.06],
      [r + 0.11, lv.ledge],
    ], 8).rotateY(0),
    octagon(c, r + 0.1, lv.ledge, lv.upper, face),
  ]);
  paintMesh(paints, subdivide(plinth, paint ? 0.08 : 0.3), { ...common, patch: PLINTH, cover: PLINTH }, group, `${spec.id}:plinth`);

  // attic base: bevel, torus, scotia, fillet into the shaft
  const r0 = rings[0].r;
  const base = lathe(c, [
    [r + 0.1, lv.upper],
    [r + 0.13, lv.upper + (lv.base - lv.upper) * 0.2],
    [r + 0.15, lv.upper + (lv.base - lv.upper) * 0.45],
    [r + 0.11, lv.upper + (lv.base - lv.upper) * 0.68],
    [r0 + 0.02, lv.upper + (lv.base - lv.upper) * 0.78],
    [r0 + 0.045, lv.upper + (lv.base - lv.upper) * 0.9],
    [r0, lv.base],
  ], 48);
  paintMesh(paints, base, { ...common, patch: PLASTER, cover: PLINTH, axis: new THREE.Vector3(c[0], 0, c[1]) }, group, `${spec.id}:base`);

  // the shaft itself
  const shaft = ringShaft(rings);
  paintMesh(paints, shaft, { ...common, patch: PLASTER, cover: PLASTER, axis: new THREE.Vector3(c[0], 0, c[1]) }, group, `${spec.id}:shaft`);

  // astragal, bell, crockets, abacus at the top ring
  const top = rings[rings.length - 1];
  const cap = capital(top.c, top.r, lv, Math.atan2(-top.c[0], -top.c[1]));
  paintMesh(paints, merge(cap.stone), { ...common, patch: PLASTER, cover: PLASTER, axis: new THREE.Vector3(top.c[0], 0, top.c[1]) }, group, `${spec.id}:capital`);
  paintMesh(paints, merge(cap.leaves), { ...common, patch: PLASTER, cover: PLASTER, light: 0.95 }, group, `${spec.id}:crockets`);

  a.block(c[0], c[1], r + 0.2);
  return { group, spec, levels: lv, rings, faceAngle: face };
}

/* ------------------------------------------------------------------ arcades */

/** pointed (lancet) intrados between two springing points */
function intrados(sA: number, yA: number, sB: number, yB: number, apex: number, n = 24): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  const mid = (yA + yB) / 2;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const s = sA + (sB - sA) * t;
    const y = yA + (yB - yA) * t + (apex - mid) * Math.pow(Math.max(0, 1 - Math.abs(2 * t - 1)), 0.55);
    pts.push([s, y]);
  }
  return pts;
}

/**
 * One arcade: its piers carry pointed arches and a clerestory wall up to the vault. The wall is
 * a single extruded shape per bay (arch cut from its foot), painted where the painter saw it
 * (cleaned plate) and in de Witte's pale wall paint everywhere else.
 */
function arcadeWall(
  paints: Paints,
  parent: THREE.Group,
  t: number,
  piers: PierSpec[],
  thick: number,
  ends: [number, number],
  proj: boolean,
  name: string,
  behind?: (u: number, v: number) => boolean,
): void {
  const frame = arcadeFrame(t);
  const yTop = CEILING - 0.05;
  const gs: THREE.BufferGeometry[] = [];
  const sOf = (p: PierSpec) => toArc(p.at[0], p.at[1])[0];
  const shapeGeo = (pts: Array<[number, number]>) => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false, curveSegments: 1 });
    g.translate(0, 0, -thick / 2);
    g.applyMatrix4(frame);
    return g;
  };
  for (let i = 0; i + 1 < piers.length; i++) {
    const L = piers[i];
    const R = piers[i + 1];
    const sL = sOf(L);
    const sR = sOf(R);
    const sA = sL + L.r * 1.05;
    const sB = sR - R.r * 1.05;
    const apex = Math.max(L.cap, R.cap) + 0.62 * (sB - sA);
    const arch = intrados(sA, L.cap, sB, R.cap, apex);
    gs.push(shapeGeo([[sL, L.cap], ...arch, [sR, R.cap], [sR, yTop], [sL, yTop]]));
    // a roll moulding along the arch soffit
    const curve = new THREE.CatmullRomCurve3(
      arch.map(([s, y]) => new THREE.Vector3(s, y + 0.02, 0).applyMatrix4(frame)),
    );
    gs.push(new THREE.TubeGeometry(curve, 40, 0.11, 8, false));
  }
  // solid walls from the end piers to the room's side walls, above the capitals
  const first = piers[0];
  const last = piers[piers.length - 1];
  gs.push(shapeGeo([[ends[0], first.cap], [sOf(first), first.cap], [sOf(first), yTop], [ends[0], yTop]]));
  gs.push(shapeGeo([[sOf(last), last.cap], [ends[1], last.cap], [ends[1], yTop], [sOf(last), yTop]]));
  paintMesh(paints, subdivide(merge(gs), 0.45), { proj: proj ? 'plate' : null, patch: WALL, hidden: behind, cover: WALL, minFacing: 0.18, castShadow: true }, parent, name);
}

/** s where an arcade at offset t meets the room's side walls */
function sideEnds(t: number): [number, number] {
  const x0 = P1[0] + AN[0] * t;
  return [(-HALF_W + 0.05 - x0) / AX[0], (HALF_W - 0.05 - x0) / AX[0]];
}

/* ------------------------------------------------------------------ joinery */

function baluster(x: number, z: number, y0: number, y1: number, r: number): THREE.BufferGeometry {
  const h = y1 - y0;
  return lathe([x, z], [
    [r * 0.9, y0],
    [r * 1.0, y0 + h * 0.06],
    [r * 0.55, y0 + h * 0.12],
    [r * 1.25, y0 + h * 0.32],
    [r * 0.5, y0 + h * 0.55],
    [r * 0.7, y0 + h * 0.7],
    [r * 0.45, y0 + h * 0.86],
    [r * 0.95, y0 + h * 0.94],
    [r * 0.9, y1],
  ], 10);
}

/** A wooden balustrade screen across one bay of an arcade (frame = arcade at offset t). */
function bayScreen(paints: Paints, parent: THREE.Group, t: number, s0: number, s1: number, name: string): void {
  const f = arcadeFrame(t);
  const gs: THREE.BufferGeometry[] = [];
  const L = s1 - s0;
  gs.push(boxAt([(s0 + s1) / 2, 0.42, 0], [L, 0.84, 0.09], f));
  gs.push(boxAt([(s0 + s1) / 2, 0.88, 0], [L, 0.08, 0.16], f));
  gs.push(boxAt([(s0 + s1) / 2, 1.7, 0], [L, 0.1, 0.16], f));
  gs.push(boxAt([(s0 + s1) / 2, 1.78, 0], [L + 0.06, 0.06, 0.2], f));
  // fielded panels on both faces of the dado
  const np = Math.max(2, Math.round(L / 0.8));
  for (let i = 0; i < np; i++) {
    const s = s0 + ((i + 0.5) * L) / np;
    for (const side of [-1, 1]) gs.push(boxAt([s, 0.45, side * 0.05], [L / np - 0.14, 0.56, 0.025], f));
  }
  const nb = Math.max(3, Math.round(L / 0.2));
  for (let i = 0; i < nb; i++) {
    const s = s0 + ((i + 0.5) * L) / nb;
    const p = new THREE.Vector3(s, 0, 0).applyMatrix4(f);
    gs.push(baluster(p.x, p.z, 0.92, 1.65, 0.045));
  }
  for (const s of [s0, s1]) gs.push(boxAt([s, 0.95, 0], [0.14, 1.9, 0.14], f));
  paintMesh(paints, merge(gs), { proj: null, patch: WOOD, light: 1.05 }, parent, name);
}

/* ------------------------------------------------------------------ the choir screen and portal */

/** box from its extents */
function slab(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return g;
}

/** a square member with chamfered arrises: vertical ('y') post or horizontal ('x') rail */
function chamfered(c: V3, len: number, a: number, b: number, ch: number, axis: 'x' | 'y'): THREE.BufferGeometry {
  const ha = a / 2;
  const hb = b / 2;
  const k = Math.min(ch, ha * 0.45, hb * 0.45);
  const sh = new THREE.Shape([
    new THREE.Vector2(-ha + k, -hb), new THREE.Vector2(ha - k, -hb), new THREE.Vector2(ha, -hb + k), new THREE.Vector2(ha, hb - k),
    new THREE.Vector2(ha - k, hb), new THREE.Vector2(-ha + k, hb), new THREE.Vector2(-ha, hb - k), new THREE.Vector2(-ha, -hb + k),
  ]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -len / 2);
  g.rotateX(-Math.PI / 2); // extrusion along +y; shape x stays x, shape y becomes -z
  if (axis === 'x') g.rotateZ(-Math.PI / 2); // along x; cross-section a now vertical
  g.translate(...c);
  return g;
}

/** smooth turned profile through (radius, height) knots */
function turned(x: number, z: number, knots: Array<[number, number]>, segments = 28, samples = 64): THREE.BufferGeometry {
  const curve = new THREE.SplineCurve(knots.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getSpacedPoints(samples).map((p) => new THREE.Vector2(Math.max(0.001, p.x), p.y));
  const g = new THREE.LatheGeometry(pts, segments);
  g.translate(x, 0, z);
  return g;
}

/** A turned baluster with square blocks at foot and head, standing y0..y1. */
function turnedBaluster(x: number, z: number, y0: number, y1: number, R: number): THREE.BufferGeometry[] {
  const blk = R * 2.1;
  const foot = 0.1;
  const head = 0.1;
  const a = y0 + foot;
  const b = y1 - head;
  const h = b - a;
  // fillet, torus, vase bulb, neck, collar, slim upper shaft, collar, fillet
  const prof: Array<[number, number]> = [
    [0.86, 0], [0.98, 0.03], [0.74, 0.07], [0.8, 0.12], [0.96, 0.2], [1.0, 0.28], [0.92, 0.37], [0.68, 0.46],
    [0.46, 0.55], [0.42, 0.6], [0.62, 0.64], [0.64, 0.67], [0.44, 0.71], [0.38, 0.8], [0.44, 0.88], [0.66, 0.93],
    [0.7, 0.96], [0.82, 1.0],
  ];
  return [
    chamfered([x, y0 + foot / 2, z], foot, blk, blk, 0.012, 'y'),
    turned(x, z, prof.map(([r, t]) => [r * R, a + t * h] as [number, number])),
    chamfered([x, y1 - head / 2, z], head, blk, blk, 0.012, 'y'),
  ];
}

/** turned column with base, swelling shaft, astragal, echinus (abacus added by the caller) */
function column(x: number, z: number, y0: number, y1: number, R: number): THREE.BufferGeometry {
  const h = y1 - y0;
  const prof: Array<[number, number]> = [
    [1.45, 0], [1.45, 0.025], [1.3, 0.05], [1.32, 0.07], [1.05, 0.09], [1.0, 0.11], [1.04, 0.35], [1.0, 0.6],
    [0.9, 0.86], [0.92, 0.875], [1.02, 0.885], [0.92, 0.9], [0.9, 0.93], [1.1, 0.96], [1.28, 0.99], [1.28, 1.0],
  ];
  return turned(x, z, prof.map(([r, t]) => [r * R, y0 + t * h] as [number, number]), 32, 80);
}

/**
 * The choir screen as joinery: a panelled dado on a plinth, its capping ledge, chamfered posts
 * from the floor to the entablature at every bay, turned balusters standing on the ledge under a
 * head rail tenoned into the posts, and the entablature resting on the post heads. The portal's
 * columns stand on pedestals and carry its entablature and pediment. Every piece is solid wood:
 * from the painter's eye it takes his paint, off his line of sight its own oak.
 */
export function buildChoirScreen(a: AtelierContext, paints: Paints): THREE.Group {
  const g = a.group('choir-screen');
  const z = SCREEN.z;
  const [x0, x1] = [SCREEN.x0, SCREEN.x1];
  const [d0, d1] = SCREEN.door;
  const [p0, p1] = SCREEN.portal;
  const wood: THREE.BufferGeometry[] = [];
  const dark: THREE.BufferGeometry[] = [];
  const LEDGE = 1.06;
  const HEAD = 2.8;
  const TOP = 2.97;
  for (const [s0, s1] of [
    [x0, d0 - 0.2],
    [d1 + 0.2, x1],
  ]) {
    const L = s1 - s0;
    const n = Math.max(1, Math.round(L / 1.15));
    const posts = Array.from({ length: n + 1 }, (_, i) => s0 + (L * i) / n);
    // plinth on the paving and the dado's bottom and top rails
    dark.push(slab(s0, s1, 0, 0.13, z - 0.11, z + 0.11));
    wood.push(chamfered([(s0 + s1) / 2, 0.19, z], L, 0.12, 0.12, 0.012, 'x'));
    wood.push(chamfered([(s0 + s1) / 2, 0.88, z], L, 0.12, 0.12, 0.012, 'x'));
    // capping ledge with its bed moulding
    wood.push(slab(s0, s1, 0.94, 1.0, z - 0.095, z + 0.095));
    wood.push(chamfered([(s0 + s1) / 2, (1.0 + LEDGE) / 2, z], L + 0.04, LEDGE - 1.0, 0.27, 0.018, 'x'));
    for (let i = 0; i < n; i++) {
      const a0 = posts[i] + 0.08;
      const a1 = posts[i + 1] - 0.08;
      const mid = (a0 + a1) / 2;
      // a muntin and two fielded panels in each bay, fields raised on both faces
      wood.push(slab(mid - 0.045, mid + 0.045, 0.25, 0.82, z - 0.05, z + 0.05));
      for (const [q0, q1] of [
        [a0, mid - 0.045],
        [mid + 0.045, a1],
      ]) {
        dark.push(slab(q0, q1, 0.25, 0.82, z - 0.02, z + 0.02));
        for (const side of [-1, 1]) wood.push(chamfered([(q0 + q1) / 2, 0.535, z + side * 0.03], q1 - q0 - 0.1, 0.43, 0.025, 0.008, 'x'));
      }
      // head rail between the posts, balusters standing on the ledge into it
      wood.push(chamfered([(posts[i] + posts[i + 1]) / 2, HEAD + 0.05, z], posts[i + 1] - posts[i], 0.1, 0.12, 0.014, 'x'));
      const nb = Math.max(2, Math.round((a1 - a0) / 0.25));
      for (let k = 0; k < nb; k++) wood.push(...turnedBaluster(a0 + ((k + 0.5) * (a1 - a0)) / nb, z, LEDGE, HEAD, 0.052));
      // a rail along the foot of the balusters
      wood.push(chamfered([(posts[i] + posts[i + 1]) / 2, LEDGE + 0.03, z], posts[i + 1] - posts[i], 0.06, 0.13, 0.01, 'x'));
    }
    // posts from the paving to the entablature, with base and capital blocks above the ledge
    for (const s of posts) {
      wood.push(chamfered([s, TOP / 2, z], TOP, 0.16, 0.16, 0.025, 'y'));
      wood.push(chamfered([s, LEDGE + 0.09, z], 0.18, 0.21, 0.21, 0.025, 'y'));
      wood.push(chamfered([s, TOP - 0.07, z], 0.14, 0.22, 0.22, 0.025, 'y'));
      wood.push(chamfered([s, 1.85, z], 0.05, 0.19, 0.19, 0.015, 'y'));
    }
  }
  // entablature the whole length, resting on the post heads: architrave, frieze, cornice
  const W = x1 - x0 + 0.1;
  const xm = (x0 + x1) / 2;
  wood.push(chamfered([xm, TOP + 0.08, z], W, 0.16, 0.26, 0.02, 'x'));
  dark.push(slab(x0 - 0.05, x1 + 0.05, TOP + 0.16, TOP + 0.4, z - 0.11, z + 0.11));
  wood.push(chamfered([xm, TOP + 0.43, z], W + 0.08, 0.06, 0.32, 0.015, 'x'));
  wood.push(chamfered([xm, TOP + 0.51, z], W + 0.14, 0.1, 0.42, 0.025, 'x'));

  // the portal: pedestals, turned columns, a deeper entablature with pediment, urns and finial
  const zp = z + 0.25;
  const zc = zp + 0.1;
  const supports: number[] = [2.55, 4.35];
  for (const cx of supports) {
    dark.push(slab(cx - 0.2, cx + 0.2, 0, 0.12, zc - 0.2, zc + 0.2));
    wood.push(chamfered([cx, 0.52, zc], 0.8, 0.34, 0.34, 0.03, 'y'));
    wood.push(chamfered([cx, 0.96, zc], 0.08, 0.42, 0.42, 0.025, 'y'));
    wood.push(column(cx, zc, 1.0, 2.86, 0.105));
    wood.push(chamfered([cx, 2.91, zc], 0.1, 0.34, 0.34, 0.02, 'y'));
  }
  // square pilasters at the portal's outer corners carry its overhang
  for (const px_ of [p0 + 0.12, p1 - 0.12]) {
    dark.push(slab(px_ - 0.14, px_ + 0.14, 0, 0.12, zc - 0.14, zc + 0.14));
    wood.push(chamfered([px_, 1.48, zc], 2.96, 0.2, 0.2, 0.03, 'y'));
    wood.push(chamfered([px_, 2.9, zc], 0.12, 0.28, 0.28, 0.025, 'y'));
    wood.push(chamfered([px_, 0.5, zc], 0.06, 0.26, 0.26, 0.02, 'y'));
    // and a beam back to the screen's line
    wood.push(slab(px_ - 0.07, px_ + 0.07, 2.84, 2.96, z, zc));
  }
  const pw = p1 - p0;
  const pm = (p0 + p1) / 2;
  wood.push(slab(p0 - 0.02, p1 + 0.02, 2.96, 3.14, zp - 0.36, zc + 0.15));
  dark.push(slab(p0, p1, 3.14, 3.38, zp - 0.33, zc + 0.12));
  wood.push(chamfered([pm, 3.43, (zp - 0.38 + zc + 0.2) / 2], pw + 0.1, 0.1, zc + 0.2 - zp + 0.38, 0.02, 'x'));
  wood.push(chamfered([pm, 3.51, (zp - 0.42 + zc + 0.24) / 2], pw + 0.18, 0.07, zc + 0.24 - zp + 0.42, 0.02, 'x'));
  const tri = new THREE.Shape([new THREE.Vector2(p0 - 0.02, 3.545), new THREE.Vector2(p1 + 0.02, 3.545), new THREE.Vector2(pm, 4.62)]);
  const ped = new THREE.ExtrudeGeometry(tri, { depth: 0.66, bevelEnabled: false });
  ped.translate(0, 0, zp - 0.33);
  dark.push(ped);
  // raking cornices over the pediment
  const apex = new THREE.Vector3(pm, 4.7, zp + 0.02);
  for (const ex of [p0 - 0.12, p1 + 0.12]) {
    const e = new THREE.Vector3(ex, 3.53, zp + 0.02);
    const len = e.distanceTo(apex) + 0.06;
    const bx = chamfered([0, 0, 0], len, 0.11, 0.82, 0.025, 'x');
    bx.rotateZ(Math.atan2(apex.y - e.y, apex.x - e.x));
    bx.translate((e.x + apex.x) / 2, (e.y + apex.y) / 2, zp + 0.02);
    wood.push(bx);
  }
  // urns at the eaves and a finial on the apex, each on its own plinth block
  for (const [ux, up] of [
    [p0 + 0.1, 3.58],
    [p1 - 0.1, 3.58],
    [pm, 4.74],
  ] as Array<[number, number]>) {
    wood.push(chamfered([ux, up + 0.05, zp], 0.1, 0.2, 0.2, 0.02, 'y'));
    wood.push(turned(ux, zp, [
      [0.06, up + 0.1], [0.04, up + 0.13], [0.1, up + 0.2], [0.12, up + 0.27], [0.08, up + 0.34], [0.05, up + 0.38], [0.07, up + 0.42], [0.02, up + 0.52], [0.001, up + 0.56],
    ], 20, 40));
  }
  const oak = '#5e4127';
  solidMesh(paints, wood, { color: oak, grain: 'wood', light: 1.0 }, g, 'choir-screen:oak');
  solidMesh(paints, dark, { color: '#3e2b1a', grain: 'wood', light: 0.95 }, g, 'choir-screen:panels');
  for (const cx of supports) a.block(cx, zc, 0.24);
  for (const px_ of [p0 + 0.12, p1 - 0.12]) a.block(px_, zc, 0.16);
  return g;
}

/**
 * What the painter saw through and over the screen, built so nobody walking up to it sees the
 * distant plate through the gaps: the tall pier standing behind the portal, and the choir's
 * plastered end wall with dark stalls along its foot.
 */
export function buildChoir(a: AtelierContext, paints: Paints): THREE.Group {
  const g = a.group('choir');
  const stone: THREE.BufferGeometry[] = [];
  const stall: THREE.BufferGeometry[] = [];
  // the pier behind the portal: painted edges u 0.712..0.768, its base ring at v 0.645, capital v 0.29..0.34 (22 m)
  const pc: P2 = [4.0, -22.4];
  const r = 0.46;
  stone.push(octagon(pc, r + 0.14, 0, 1.9, Math.atan2(-pc[0], -pc[1])));
  stone.push(turned(pc[0], pc[1], [
    [r + 0.16, 1.9], [r + 0.2, 2.05], [r + 0.15, 2.3], [r + 0.08, 2.55], [r + 0.05, 2.8], [r, 2.9],
  ], 40, 24));
  stone.push(turned(pc[0], pc[1], [[r, 2.88], [r, 10.3]], 40, 2));
  stone.push(turned(pc[0], pc[1], [
    [r - 0.01, 10.28], [r + 0.06, 10.4], [r + 0.08, 10.7], [r + 0.18, 11.15], [r + 0.3, 11.45],
  ], 40, 24));
  stone.push(octagon(pc, r + 0.34, 11.45, 11.75, Math.atan2(-pc[0], -pc[1])));
  // the choir's end wall: plaster above a dark stall back
  const zw = -23.6;
  const [wx0, wx1] = [-2.6, 9.4];
  stone.push(slab(wx0, wx1, 2.3, 4.8, zw - 0.2, zw + 0.2));
  stone.push(slab(wx0, wx1, 4.8, 4.9, zw - 0.2, zw + 0.28));
  stall.push(slab(wx0, wx1, 0, 2.3, zw + 0.2, zw + 0.36));
  stall.push(slab(wx0, wx1, 2.22, 2.32, zw + 0.2, zw + 0.5));
  stall.push(slab(wx0, wx1, 0, 0.5, zw + 0.36, zw + 0.95));
  stall.push(slab(wx0, wx1, 0.45, 0.52, zw + 0.36, zw + 1.0));
  for (let x = wx0 + 0.3; x < wx1; x += 0.62) stall.push(slab(x - 0.03, x + 0.03, 0.52, 1.0, zw + 0.36, zw + 0.98));
  for (let x = wx0 + 0.5; x < wx1 - 0.2; x += 1.24) stall.push(chamfered([x, 1.2, zw + 0.28], 2.2, 0.1, 0.12, 0.012, 'y'));
  solidMesh(paints, stone, { color: '#bdb5a5', grain: 'stone', light: 0.95 }, g, 'choir:stone');
  solidMesh(paints, stall, { color: '#4a3422', grain: 'wood', light: 0.95 }, g, 'choir:stalls');
  a.block(pc[0], pc[1], r + 0.2);
  WALL_LINES.push([[wx0, zw + 0.6], [wx1, zw + 0.6]]);
  return g;
}

/* ------------------------------------------------------------------ the far window */

/** Stone reveal, mullions and a little tracery round the painted window on the back wall. */
export function buildWindow(a: AtelierContext, paints: Paints, back: number): { group: THREE.Group; glass: THREE.Mesh } {
  const g = a.group('far-window');
  const z = -back + 0.18;
  const xL = 3.26;
  const xR = 5.29;
  const sill = 4.49;
  const spring = 13.0;
  const apex = 16.0;
  const gs: THREE.BufferGeometry[] = [];
  gs.push(boxAt([xL - 0.14, (sill + spring) / 2, z], [0.28, spring - sill, 0.36]));
  gs.push(boxAt([xR + 0.14, (sill + spring) / 2, z], [0.28, spring - sill, 0.36]));
  gs.push(boxAt([(xL + xR) / 2, sill - 0.1, z + 0.05], [xR - xL + 0.7, 0.2, 0.46]));
  const arch = intrados(xL, spring, xR, spring, apex, 20).map(([x, y]) => new THREE.Vector3(x, y, z));
  gs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch), 30, 0.16, 6, false));
  for (const f of [1 / 3, 2 / 3]) gs.push(boxAt([xL + (xR - xL) * f, (sill + spring) / 2, z - 0.06], [0.07, spring - sill, 0.1]));
  // two small lancets and an oculus in the head
  const m = (xL + xR) / 2;
  for (const [s0, s1] of [
    [xL, m],
    [m, xR],
  ]) {
    const l = intrados(s0, spring, s1, spring, spring + 1.3, 12).map(([x, y]) => new THREE.Vector3(x, y, z - 0.06));
    gs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(l), 16, 0.045, 5, false));
  }
  const oc = new THREE.TorusGeometry(0.42, 0.045, 5, 20);
  oc.translate(m, spring + 1.85, z - 0.06);
  gs.push(oc);
  paintMesh(paints, subdivide(merge(gs), 0.5), { proj: 'plate', patch: WALL, castShadow: false }, g, 'window-stone');
  // the glazing as its own surface, a hand's breadth in front of the wall
  const glassGeo = new THREE.PlaneGeometry(xR - xL, apex - sill, 4, 12);
  glassGeo.translate((xL + xR) / 2, (sill + apex) / 2, -back + 0.06);
  const pos = glassGeo.getAttribute('position') as THREE.BufferAttribute;
  // pull the top corners in to follow the pointed head
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > spring) {
      const k = 1 - Math.pow((y - spring) / (apex - spring), 1.6);
      pos.setX(i, m + (pos.getX(i) - m) * Math.max(0.02, k));
    }
  }
  const meshes = paintMesh(paints, glassGeo, { proj: 'plate', patch: WALL, castShadow: false }, g, 'window-glass');
  return { group: g, glass: meshes[0] };
}

/* ------------------------------------------------------------------ the carved epitaph */

/** A wall epitaph hung on a rear pier, facing the painter's aisle (lit kit materials). */
/** frame on a surface at plan point p, facing the painter's aisle (-AN) */
function facingAisle(p: P2): THREE.Matrix4 {
  const out = new THREE.Vector3(-AN[0], 0, -AN[1]);
  const along = new THREE.Vector3(-AX[0], 0, -AX[1]);
  return new THREE.Matrix4().makeBasis(along, new THREE.Vector3(0, 1, 0), out).setPosition(p[0], 0, p[1]);
}

function buildEpitaph(a: AtelierContext, m: THREE.Matrix4, parent: THREE.Group, name = 'epitaph'): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  parent.add(g);
  g.matrixAutoUpdate = false;
  g.matrix.copy(m);
  g.matrixWorldNeedsUpdate = true;
  const stone = '#d9d0bf';
  const black = '#1b1a19';
  const gold = '#a5884a';
  const B = (n: string, c: V3, s: V3, col: string) => a.box(n, c, s, col, g);
  B('slab', [0, 3.2, 0.06], [1.15, 1.5, 0.1], black);
  B('frame-l', [-0.64, 3.2, 0.1], [0.14, 1.7, 0.18], stone);
  B('frame-r', [0.64, 3.2, 0.1], [0.14, 1.7, 0.18], stone);
  B('frame-b', [0, 2.38, 0.11], [1.44, 0.14, 0.2], stone);
  B('entablature', [0, 4.1, 0.13], [1.6, 0.2, 0.26], stone);
  B('cornice', [0, 4.24, 0.16], [1.72, 0.08, 0.32], stone);
  for (let i = 0; i < 6; i++) B(`line-${i}`, [0, 3.7 - i * 0.19, 0.115], [0.8 - (i % 2) * 0.18, 0.025, 0.01], gold);
  // broken pediment: two scrolls rising to a crest
  for (const side of [-1, 1]) {
    const tor = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.055, 8, 16, Math.PI * 0.75), a.material(stone));
    tor.rotation.z = side < 0 ? Math.PI * 0.25 : -Math.PI * 0.0;
    tor.scale.x = side;
    tor.position.set(side * 0.46, 4.42, 0.16);
    tor.castShadow = true;
    g.add(tor);
    // obelisks on the outer corners
    a.box(`obelisk-foot-${side}`, [side * 0.78, 4.36, 0.16], [0.14, 0.14, 0.14], stone, g);
    const ob = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.6, 4), a.material(black));
    ob.position.set(side * 0.78, 4.73, 0.16);
    ob.rotation.y = Math.PI / 4;
    ob.castShadow = true;
    g.add(ob);
    a.ellipsoid(`obelisk-ball-${side}`, [side * 0.78, 5.06, 0.16], [0.05, 0.05, 0.05], gold, g);
    // side scrolls (ears) beside the slab
    a.ellipsoid(`ear-${side}`, [side * 0.76, 2.75, 0.12], [0.08, 0.26, 0.08], stone, g);
  }
  // crest: cartouche with the arms
  a.ellipsoid('cartouche', [0, 4.62, 0.17], [0.24, 0.3, 0.07], stone, g);
  a.ellipsoid('arms', [0, 4.62, 0.22], [0.15, 0.2, 0.03], '#7d2f22', g);
  a.ellipsoid('arms-gold', [0, 4.66, 0.245], [0.06, 0.08, 0.012], gold, g);
  // apron with a skull and crossed bones below
  a.box('apron', [0, 2.12, 0.1], [0.9, 0.34, 0.16], stone, g);
  a.ellipsoid('apron-drop', [0, 1.9, 0.1], [0.3, 0.16, 0.09], stone, g);
  a.ellipsoid('skull', [0, 2.05, 0.22], [0.09, 0.1, 0.08], '#e6decd', g);
  a.limb('bone-a', [-0.18, 1.94, 0.2], [0.18, 2.14, 0.2], 0.018, 0.018, '#e6decd', g);
  a.limb('bone-b', [-0.18, 2.14, 0.2], [0.18, 1.94, 0.2], 0.018, 0.018, '#e6decd', g);
  g.updateMatrixWorld(true);
  return g;
}

/* ------------------------------------------------------------------ the timber vault */

/** the painted vault's dark boards (top left of the source) */
const TIMBER: Patch = { u0: 0.28, v0: 0.1, u1: 0.36, v1: 0.2, w: 2.2, h: 1.4 };

/**
 * De Witte's wooden barrel vault over the painter's aisle: boards springing from the two
 * clerestory walls at 13 m to a crown under the roof, with moulded ribs at every bay and tie
 * beams across at the springing.
 */
function aisleVault(a: AtelierContext, paints: Paints): void {
  const g = a.group('timber-vault');
  const [s0, s1] = sideEnds(C_T / 2);
  const tA = 0.5;
  const tC = C_T - 0.4;
  const spring = 13.0;
  const crown = CEILING - 0.15;
  const half = (tC - tA) / 2;
  const tm = (tA + tC) / 2;
  const frame = arcadeFrame(0);
  const nS = Math.ceil((s1 - s0) / 0.6);
  const nA = 28;
  const pos: number[] = [];
  const at = (s: number, k: number) => {
    const th = Math.PI * (k / nA);
    const t = tm - half * Math.cos(th);
    const y = spring + (crown - spring) * Math.sin(th);
    return new THREE.Vector3(s, y, t).applyMatrix4(frame);
  };
  for (let i = 0; i < nS; i++) {
    const sa = s0 + ((s1 - s0) * i) / nS;
    const sb = s0 + ((s1 - s0) * (i + 1)) / nS;
    for (let k = 0; k < nA; k++) {
      // wound so the boards face down into the aisle
      const p = [at(sa, k), at(sb, k), at(sb, k + 1), at(sa, k + 1)];
      for (const q of [p[0], p[2], p[1], p[0], p[3], p[2]]) pos.push(q.x, q.y, q.z);
    }
  }
  const boards = new THREE.BufferGeometry();
  boards.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  paintMesh(paints, boards, { proj: null, patch: TIMBER, light: 1.25, castShadow: false }, g, 'vault-boards');
  // ribs every half bay and tie beams at the springing, dark oak
  const ribs: THREE.BufferGeometry[] = [];
  for (let s = s0 + 1.8; s < s1 - 0.5; s += 3.6) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= nA; k++) pts.push(at(s, k).add(new THREE.Vector3(0, -0.08, 0)));
    ribs.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.12, 6, false));
  }
  for (let s = s0 + 3.6; s < s1 - 1; s += 7.2) {
    const p = new THREE.Vector3(s, spring - 0.1, tm).applyMatrix4(frame);
    const beam = new THREE.BoxGeometry(0.28, 0.32, tC - tA + 0.6);
    beam.rotateY(-Math.atan2(AX[1], AX[0]));
    beam.translate(p.x, p.y, p.z);
    ribs.push(beam);
    // a carved boss under the middle of each tie beam
    const boss = new THREE.SphereGeometry(0.2, 12, 8);
    boss.translate(p.x, p.y - 0.25, p.z);
    ribs.push(boss);
  }
  // wall plates along both springings
  for (const t of [tA, tC]) {
    const p0 = new THREE.Vector3(s0, spring - 0.05, t).applyMatrix4(frame);
    const p1 = new THREE.Vector3(s1, spring - 0.05, t).applyMatrix4(frame);
    ribs.push(new THREE.TubeGeometry(new THREE.LineCurve3(p0, p1), 4, 0.16, 4, false));
  }
  const m = new THREE.Mesh(merge(ribs), a.material('#3e2e20'));
  m.name = 'vault-ribs';
  m.geometry.computeVertexNormals();
  g.add(m);
}

/* ------------------------------------------------------------------ the whole fabric */

export interface Fabric {
  piers: Record<string, PierBuilt>;
  window: { group: THREE.Group; glass: THREE.Mesh };
  screen: THREE.Group;
  epitaph: THREE.Group;
}

/* ------------------------------------------------------------------ the outer wall behind arcade C */

const OUTER_T = C_T + 5.6;

function leadedGlass(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) return null;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#f4f1e6');
  grad.addColorStop(1, '#d9dcd4');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  // a few panes of faintly coloured glass among the clear quarries
  for (let i = 0; i < 40; i++) {
    g.fillStyle = ['rgba(200,170,120,0.25)', 'rgba(160,180,200,0.22)', 'rgba(210,200,170,0.3)'][i % 3];
    g.fillRect((i * 37) % 128, (i * 61) % 256, 16, 22);
  }
  g.strokeStyle = 'rgba(40,36,30,0.85)';
  g.lineWidth = 1.6;
  for (let k = -256; k < 384; k += 16) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k + 128, 256);
    g.stroke();
    g.beginPath();
    g.moveTo(k + 128, 0);
    g.lineTo(k, 256);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * The outer wall of the aisle beyond arcade C: tall pointed windows of clear leaded glass,
 * the black dado the studies show, and two more epitaphs between the windows.
 */
function outerWall(a: AtelierContext, paints: Paints): THREE.Group {
  const g = a.group('outer-wall');
  const t = OUTER_T;
  const frame = arcadeFrame(t);
  const zFront = 19 - 0.05;
  const sL = (zFront - P1[1] - AN[1] * t) / AX[1];
  const sR = (HALF_W - 0.05 - P1[0] - AN[0] * t) / AX[0];
  const yTop = CEILING - 0.05;
  const shape = new THREE.Shape([new THREE.Vector2(sL, 0), new THREE.Vector2(sR, 0), new THREE.Vector2(sR, yTop), new THREE.Vector2(sL, yTop)]);
  const sill = 2.6;
  const spring = 10.5;
  const apex = 12.7;
  const half = 1.1;
  const centres: number[] = [];
  for (let s = -20.1; s < sR - 1.6; s += 4.6) if (s > sL + 1.6) centres.push(s);
  const glass: THREE.BufferGeometry[] = [];
  const tracery: THREE.BufferGeometry[] = [];
  for (const s of centres) {
    const pts = [new THREE.Vector2(s - half, sill), new THREE.Vector2(s + half, sill)];
    for (const [x, y] of intrados(s + half, spring, s - half, spring, apex, 14)) pts.push(new THREE.Vector2(x, y));
    const hole = new THREE.Path(pts);
    shape.holes.push(hole);
    const pane = new THREE.ShapeGeometry(new THREE.Shape(pts));
    // tile the leading at a fixed size
    const uv = pane.getAttribute('uv') as THREE.BufferAttribute;
    const p = pane.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 1.1, p.getY(i) / 2.2);
    pane.applyMatrix4(frame);
    glass.push(pane);
    for (const f of [-0.36, 0.36]) {
      const m = new THREE.BoxGeometry(0.08, spring + 0.9 - sill, 0.12);
      m.translate(s + f * half * 2 * 0.5, (sill + spring + 0.9) / 2, 0);
      m.applyMatrix4(frame);
      tracery.push(m);
    }
    for (const y of [sill + 2.6, sill + 5.2]) {
      const tr = new THREE.BoxGeometry(half * 2, 0.07, 0.1);
      tr.translate(s, y, 0);
      tr.applyMatrix4(frame);
      tracery.push(tr);
    }
  }
  const wall = new THREE.ExtrudeGeometry(shape, { depth: 0.7, bevelEnabled: false, curveSegments: 1 });
  wall.translate(0, 0, -0.35);
  wall.applyMatrix4(frame);
  paintMesh(paints, subdivide(wall, 1.2), { proj: null, patch: WALL, castShadow: true }, g, 'outer-wall');
  // black stone dado on the aisle side
  const dado = new THREE.BoxGeometry(sR - sL, 1.0, 0.1);
  dado.translate((sL + sR) / 2, 0.5, -0.4);
  dado.applyMatrix4(frame);
  paintMesh(paints, dado, { proj: null, patch: DARK_STONE, light: 0.75 }, g, 'outer-dado');
  paintMesh(paints, merge(tracery), { proj: null, patch: WALL, light: 0.9 }, g, 'outer-tracery');
  const tex = leadedGlass();
  const gm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, 1.13, 1.05), map: tex, side: THREE.DoubleSide, toneMapped: false });
  const gl = new THREE.Mesh(mergeGeometries(glass, false)!, gm);
  gl.name = 'outer-glass';
  g.add(gl);
  // two more epitaphs on the piers of wall between the windows
  for (const s of [-8.6, -4.0]) {
    if (s < sL + 1 || s > sR - 1) continue;
    const p: P2 = [P1[0] + AX[0] * s + AN[0] * (t - 0.36), P1[1] + AX[1] * s + AN[1] * (t - 0.36)];
    buildEpitaph(a, facingAisle(p), g, `epitaph-wall-${s}`);
  }
  WALL_LINES.push([
    [P1[0] + AX[0] * sL + AN[0] * t, P1[1] + AX[1] * sL + AN[1] * t],
    [P1[0] + AX[0] * sR + AN[0] * t, P1[1] + AX[1] * sR + AN[1] * t],
  ]);
  return g;
}

/** solid wall lines in plan (filled at build), for the walk bounds */
export const WALL_LINES: Array<[P2, P2]> = [];

export function buildFabric(
  a: AtelierContext,
  paints: Paints,
  painted: Record<string, PierPaint>,
  back: number,
  behind?: (u: number, v: number) => boolean,
): Fabric {
  WALL_LINES.length = 0;
  SCREEN_SEGMENTS.length = 0;
  const piers: Record<string, PierBuilt> = {};
  for (const p of ARCADE_A) piers[p.id] = buildPier(a, paints, p, p.tall ? 'tall' : 'short', painted[p.id]);
  for (const p of ARCADE_C) piers[p.id] = buildPier(a, paints, p, 'rear');

  const walls = a.group('arcades');
  arcadeWall(paints, walls, 0, ARCADE_A, 1.0, sideEnds(0), true, 'arcade-a', behind);
  arcadeWall(paints, walls, C_T, ARCADE_C, 0.8, sideEnds(C_T), false, 'arcade-c');

  // wooden screens: one bay of A to the left, two bays of C behind
  const sA = (id: string) => toArc(...(ARCADE_A.find((p) => p.id === id)!.at as P2))[0];
  const sC = (i: number) => toArc(...(ARCADE_C[i].at as P2))[0];
  const screens = a.group('wood-screens');
  const lay = (t: number, s0: number, s1: number, r0: number, r1: number, name: string) => {
    bayScreen(paints, screens, t, s0 + r0 + 0.12, s1 - r1 - 0.12, name);
    SCREEN_SEGMENTS.push([toWorld(s0 + r0, t), toWorld(s1 - r1, t)]);
  };
  lay(0, sA('a-2'), sA('a-1'), 0.7, 0.7, 'screen-a');
  lay(C_T, sC(2), sC(3), 0.62, 0.62, 'screen-c1');
  lay(C_T, sC(4), sC(5), 0.62, 0.62, 'screen-c2');

  aisleVault(a, paints);
  outerWall(a, paints);
  const screen = buildChoirScreen(a, paints);
  buildChoir(a, paints);
  const window = buildWindow(a, paints, back);
  const cp = ARCADE_C[4];
  const epitaph = buildEpitaph(a, facingAisle([cp.at[0] - AN[0] * (cp.r + 0.02), cp.at[1] - AN[1] * (cp.r + 0.02)]), piers[cp.id].group);
  return { piers, window, screen, epitaph };
}

function toWorld(s: number, t: number): P2 {
  return [P1[0] + AX[0] * s + AN[0] * t, P1[1] + AX[1] * s + AN[1] * t];
}

/** wooden screens' plan segments (filled in as they are built; used by the walk bounds) */
export const SCREEN_SEGMENTS: Array<[P2, P2]> = [];

export type { Patch };

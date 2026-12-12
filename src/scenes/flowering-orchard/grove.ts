import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { crown, fringe, nearestUV, puff, type Wood } from './crown';
import { BARK, limbOutline, type Hero } from './hero';
import { Mesher, crownPaint, dabGeometry, eraseCells, instanced, painted, paintOf, seeded, twigGeometry, vnoise, type Dab, type Source } from './paint';
import {
  ANCHORS,
  FAR_ROW,
  L1_LIMBS,
  L1_TRUNK,
  L2_LIMBS,
  L2_TRUNK,
  L3_LIMBS,
  LEFT_CROWN,
  M_LIMBS,
  M_TRUNK,
  MID_CROWN,
  RIGHT_CROWN,
  type LimbTrace,
} from './traces';

type V3 = THREE.Vector3;

/** Orchard grid: rows 4.2 m apart along z, trees about 6.2 m apart along each row. */
export const ROW_X = (k: number) => 1.9 + 4.2 * k;
export const ROW_Z = (j: number) => -8.47 + 6.2 * j;

/** Fence ring of the orchard (inside faces), metres. */
export const FENCE = { left: -21.5, right: 21.5, front: -27.5, back: 19.5 };

/** Trees standing in the world, for the plan: id, position and trunk radius. */
export interface Planted {
  id: string;
  x: number;
  z: number;
  r: number;
}

const BLOOM_WHITE = ['#f4eed8', '#f7f3e6', '#ede6c6', '#e8e4cf'].map((c) => new THREE.Color(c));
const BLOOM_PINK = ['#f0d8d2', '#e9c6c2', '#f4e2da', '#dcb3b4'].map((c) => new THREE.Color(c));
const LEAF = ['#b9c16a', '#9fb45e', '#7f9d57', '#6e9a8a', '#c9c77c', '#8fae7a'].map((c) => new THREE.Color(c));

/** Builds traced limbs of a painted tree at its own depth; returns the wood points it adds. */
function tracedTree(
  a: AtelierContext,
  traces: LimbTrace[],
  depth: number,
  reach: Record<string, number>,
  trunkMesh: Mesher,
  crownMesh: Mesher,
  bark: THREE.Color,
  seed: number,
): Wood[] {
  const kU = a.pixel(1, 0.5, 1).x - a.pixel(0, 0.5, 1).x;
  const wood: Wood[] = [];
  traces.forEach((tr, ti) => {
    const parent = ti === 0 ? null : nearestUV(a, wood, tr.pts[0][0], tr.pts[0][1]);
    const base = parent ? parent.d : depth;
    const r = reach[tr.id] ?? 0;
    const n = tr.pts.length;
    const depths = tr.pts.map((_, i) => base + r * Math.pow(i / Math.max(1, n - 1), 0.9));
    const pts = tr.pts.map(([u, v], i) => {
      const p = a.pixel(u, v, depths[i]);
      if (ti === 0 && i === 0) p.y = a.ground(p.x, p.z) - 0.08;
      return p;
    });
    const radii = tr.pts.map(([, , w], i) => Math.max(0.012, ((w * kU * depths[i]) / 2) * 0.85));
    for (let i = 1; i < radii.length; i++) radii[i] = Math.min(radii[i], radii[i - 1]);
    if (parent) radii[0] = Math.min(radii[0], parent.r);
    const tone = (f: number, k: number) => {
      const lit = Math.cos((k / 8) * Math.PI * 2 + 0.6);
      return bark.clone().lerp(BARK.deep, Math.max(0, -lit) * 0.35).multiplyScalar(0.88 + 0.24 * vnoise(seed + ti * 3 + k * 1.9 + f * 6));
    };
    (ti === 0 ? trunkMesh : crownMesh).tube(pts, radii, tone, 8, 0.14, seed + ti);
    tr.pts.forEach(([u, v], i) => wood.push({ u, v, d: depths[i], p: pts[i], r: radii[i] }));
  });
  return wood;
}

function addMesh(g: THREE.Object3D, name: string, m: Mesher, mat: THREE.Material): THREE.Mesh | null {
  if (!m.count) return null;
  const mesh = new THREE.Mesh(m.geometry(), mat);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  g.add(mesh);
  return mesh;
}

/**
 * The painted trees behind the near tree: the small blue-green trees on the left (L1, the anchor
 * tree, then L2 and L3), the dark middle tree behind the trunk, the pale distant row at the fence
 * and the blossom mass on the right. Trunks and limbs are traced; their bloom is the painting's.
 */
export function buildPaintedTrees(a: AtelierContext, src: Source, hero: Hero, free: THREE.Material): Planted[] {
  const g = a.group('painted-trees');
  const rnd = seeded(436527);
  const planted: Planted[] = [];
  const twig = BARK.violet.clone().lerp(BARK.blue, 0.3);

  /* ----- left: L1 (anchor tree), L2, L3 ----- */
  const leftMat = crownPaint(a, 'left-trees:crown', [0.12, 0.33], 12.6, 0.1);
  eraseCells(a, src, LEFT_CROWN);
  const leftWood: Wood[] = [];
  const leftCrownMesh = new Mesher();
  const blueGrey = BARK.blue.clone().lerp(BARK.violet, 0.35);
  const trees: Array<{ id: string; limbs: LimbTrace[]; outline?: typeof L1_TRUNK; reach: Record<string, number>; bark: THREE.Color }> = [
    { id: 'left-tree', limbs: L1_LIMBS, outline: L1_TRUNK, reach: { 'l1-left': -0.55, 'l1-right': 0.45 }, bark: blueGrey },
    { id: 'left-tree-2', limbs: L2_LIMBS, outline: L2_TRUNK, reach: { 'l2-up': -0.35, 'l2-right': 0.45 }, bark: blueGrey.clone().lerp(BARK.maroon, 0.25) },
    { id: 'left-tree-3', limbs: L3_LIMBS, reach: { 'l3-left': -0.3, 'l3-right': 0.35 }, bark: BARK.maroon.clone().lerp(BARK.violet, 0.5) },
  ];
  let l1Mesh: THREE.Mesh | null = null;
  trees.forEach((t, i) => {
    const foot = a.fromGround(t.limbs[0].pts[0][0], t.limbs[0].pts[0][1]);
    const trunkMat = t.outline ? paintOf(a, `${t.id}:trunk`, t.outline, -foot.z - 0.1, 0.35) : free;
    const tm = new Mesher();
    const w = tracedTree(a, t.limbs, -foot.z, t.reach, tm, leftCrownMesh, t.bark, 100 + i * 10);
    const mesh = addMesh(g, `${t.id}:trunk`, tm, trunkMat);
    if (i === 0) l1Mesh = mesh;
    leftWood.push(...w);
    a.block(foot.x, foot.z, w[0].r + 0.05);
    planted.push({ id: t.id, x: foot.x, z: foot.z, r: w[0].r });
  });

  /* ----- middle: the dark tree behind the trunk ----- */
  const midMat = crownPaint(a, 'middle-tree:crown', [0.6, 0.48], 14.5, 0.1);
  eraseCells(a, src, MID_CROWN);
  const midWood: Wood[] = [];
  const midCrownMesh = new Mesher();
  {
    const foot = a.fromGround(M_LIMBS[0].pts[0][0], M_LIMBS[0].pts[0][1]);
    const tm = new Mesher();
    const w = tracedTree(a, M_LIMBS, -foot.z, { 'm-left': -0.7, 'm-right': 0.6 }, tm, midCrownMesh, BARK.maroon.clone().lerp(BARK.deep, 0.35), 140);
    addMesh(g, 'middle-tree:trunk', tm, paintOf(a, 'middle-tree:trunk', M_TRUNK, -foot.z - 0.1, 0.35));
    midWood.push(...w);
    a.block(foot.x, foot.z, w[0].r + 0.05);
    planted.push({ id: 'middle-tree', x: foot.x, z: foot.z, r: w[0].r });
  }

  /* ----- distant pale row at the fence: small trunks and spreading scaffolds ----- */
  {
    const tm = new Mesher();
    FAR_ROW.forEach(({ foot: [fu, fv], top }, i) => {
      const f = a.fromGround(fu, fv);
      const d = -f.z;
      const t = a.pixel(fu - 0.002, top, d);
      f.y = a.ground(f.x, f.z) - 0.06;
      const tone = (x: number, k: number) => blueGrey.clone().multiplyScalar(0.85 + 0.3 * vnoise(i * 5 + k + x * 4));
      tm.tube([f, f.clone().lerp(t, 0.5), t], [0.08, 0.07, 0.06], tone, 7, 0.12, 160 + i);
      const target = fu < 0.44 ? leftCrownMesh : midCrownMesh;
      const wood = fu < 0.44 ? leftWood : midWood;
      wood.push({ u: fu, v: top, d, p: t, r: 0.06 });
      for (let k = 0; k < 4; k++) {
        const az = (k / 4) * Math.PI * 2 + rnd();
        const e = t.clone().add(new THREE.Vector3(Math.sin(az) * 1.1, 0.9 + rnd() * 0.5, Math.cos(az) * 1.1));
        target.tube([t, t.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.15, 0)), e], [0.045, 0.03, 0.015], tone, 6, 0.12, 170 + i * 4 + k);
        const q = a.project(e);
        if (q) wood.push({ u: q.u, v: q.v, d: -e.z, p: e, r: 0.015 });
      }
      a.block(f.x, f.z, 0.1);
      planted.push({ id: `far-row-${i + 1}`, x: f.x, z: f.z, r: 0.08 });
    });
    addMesh(g, 'far-row:trunks', tm, free);
  }

  /* ----- right: the pale blossom tree behind the right bough, its trunk hidden by the near trunk ----- */
  const rightMat = crownPaint(a, 'right-tree:crown', [0.9, 0.45], 13.2, 0.1);
  eraseCells(a, src, RIGHT_CROWN);
  const rightWood: Wood[] = [];
  const rightMesh = new Mesher();
  {
    const f = a.fromGround(0.815, 0.598);
    const d = -f.z;
    f.y = a.ground(f.x, f.z) - 0.08;
    const top = f.clone().add(new THREE.Vector3(0.15, 1.35, -0.1));
    const tone = (x: number, k: number) => BARK.violet.clone().lerp(BARK.maroon, 0.3).multiplyScalar(0.85 + 0.3 * vnoise(k * 1.3 + x * 5));
    rightMesh.tube([f, f.clone().lerp(top, 0.5), top], [0.13, 0.115, 0.1], tone, 9, 0.15, 190);
    const q0 = a.project(top);
    if (q0) rightWood.push({ u: q0.u, v: q0.v, d: -top.z, p: top, r: 0.1 });
    const targets: Array<[number, number, number]> = [
      [0.84, 0.47, d - 0.6], [0.88, 0.42, d - 0.2], [0.93, 0.4, d + 0.3], [0.975, 0.43, d + 0.6], [0.99, 0.5, d], [0.9, 0.52, d - 0.9], [0.95, 0.47, d - 1.1],
    ];
    targets.forEach(([u, v, dd], k) => {
      const e = a.pixel(u, v, dd);
      const mid = top.clone().lerp(e, 0.45).add(new THREE.Vector3((rnd() - 0.5) * 0.3, 0.25, (rnd() - 0.5) * 0.3));
      rightMesh.tube([top, mid, e], [0.06, 0.04, 0.016], tone, 7, 0.14, 200 + k);
      rightWood.push({ u, v, d: dd, p: e, r: 0.016 });
      const qm = a.project(mid);
      if (qm) rightWood.push({ u: qm.u, v: qm.v, d: -mid.z, p: mid, r: 0.04 });
    });
    a.block(f.x, f.z, 0.2);
    planted.push({ id: 'right-tree', x: f.x, z: f.z, r: 0.13 });
  }

  /* ----- crowns: the painting's own stipple on each tree ----- */
  const dabGeo = dabGeometry();
  const twigGeo = twigGeometry();
  const bloomSet = BLOOM_WHITE.concat(BLOOM_PINK.slice(0, 2));
  const leftCrown = crown(a, src, { outline: LEFT_CROWN, wood: leftWood, step: [0.0056, 0.0043], size: 0.045, spread: 0.55, cell: [0.045, 0.034], twig, rnd });
  const midCrown = crown(a, src, { outline: MID_CROWN, wood: midWood, step: [0.0056, 0.0043], size: 0.048, spread: 0.6, cell: [0.045, 0.034], twig: BARK.maroon, rnd });
  const rightCrown = crown(a, src, { outline: RIGHT_CROWN, wood: rightWood, step: [0.0056, 0.0043], size: 0.048, spread: 0.6, cell: [0.045, 0.034], twig, rnd });
  const sets: Array<[string, typeof leftCrown, THREE.Material, Mesher]> = [
    ['left-trees', leftCrown, leftMat, leftCrownMesh],
    ['middle-tree', midCrown, midMat, midCrownMesh],
    ['right-tree', rightCrown, rightMat, rightMesh],
  ];
  // the left trees are cut by the frame's left edge, the right blossom tree by its right edge
  const cut: Record<string, { left?: boolean; right?: boolean }> = { 'left-trees': { left: true }, 'right-tree': { right: true } };
  for (const [name, c, mat, m] of sets) {
    const extra: Dab[] = [];
    for (const cl of c.clusters) puff(extra, cl.p.clone().add(new THREE.Vector3(0, 0.05, -0.3)), 0.38, 10, c.palette.length ? c.palette : LEAF, rnd, 0.05, bloomSet);
    const edge = cut[name]
      ? fringe(a, c.clusters, { edges: cut[name], palette: c.palette.length ? c.palette : LEAF, bloom: bloomSet, twig, size: 0.05, rnd: seeded(name === 'left-trees' ? 4401 : 4402), seed: name === 'left-trees' ? 1.3 : 5.9 })
      : { dabs: [], twigs: [] };
    instanced(`${name}:bloom`, dabGeo, mat, c.dabs.concat(extra, edge.dabs), g);
    instanced(`${name}:twigs`, twigGeo, mat, c.twigs.concat(edge.twigs), g);
    addMesh(g, `${name}:limbs`, m, mat);
  }

  // anchor: the crotch of the small blue-green tree
  const l1Depth = nearestUV(a, leftWood, ANCHORS.leftTree[0], ANCHORS.leftTree[1])?.d ?? 12;
  a.mark('left-tree', l1Mesh ?? g, a.pixel(ANCHORS.leftTree[0], ANCHORS.leftTree[1], l1Depth - 0.03));
  void hero;
  return planted;
}

/** A pruned fruit tree: short trunk, open vase of gnarled scaffolds, spurs and twigs; bloom at the tips. */
function growTree(
  rnd: () => number,
  foot: V3,
  h: number,
  bark: THREE.Color,
  wood: Mesher,
  dabs: Dab[],
  palette: { leaf: THREE.Color[]; bloom: THREE.Color[] },
  arch: V3 | null,
  seed: number,
): void {
  const tone = (f: number, k: number) => {
    const lit = Math.cos((k / 7) * Math.PI * 2 + 0.7);
    return bark.clone().lerp(BARK.deep, Math.max(0, -lit) * 0.35).multiplyScalar(0.86 + 0.28 * vnoise(seed + k * 1.7 + f * 5));
  };
  const trunkH = h * (0.2 + rnd() * 0.1);
  const r0 = 0.045 + h * 0.012;
  const lean = new THREE.Vector3((rnd() - 0.5) * 0.35, 0, (rnd() - 0.5) * 0.35);
  if (arch) lean.addScaledVector(arch, 0.25);
  const base = foot.clone();
  base.y -= 0.08;
  const t1 = foot.clone().add(new THREE.Vector3(lean.x * trunkH * 0.4, trunkH * 0.5, lean.z * trunkH * 0.4));
  const top = foot.clone().add(new THREE.Vector3(lean.x * trunkH, trunkH, lean.z * trunkH));
  wood.tube([base, t1, top], [r0 * 1.15, r0 * 0.95, r0 * 0.85], tone, 9, 0.18, seed);
  const tips: V3[] = [];
  const n = 3 + Math.floor(rnd() * 3);
  const az0 = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const az = az0 + (i / n) * Math.PI * 2 + (rnd() - 0.5) * 0.9;
    const dir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
    let elev = 0.55 + rnd() * 0.45;
    let L = h * (0.34 + rnd() * 0.14);
    if (arch && dir.dot(arch) > 0.3) {
      // over the lane: a little longer and lower, curling up across the track
      dir.lerp(arch, 0.4).normalize();
      elev -= 0.1;
      L *= 1.12;
    }
    dir.y = Math.tan(elev);
    dir.normalize();
    // gnarled: five knees, each turning a little and rising toward the light
    const pts = [top.clone()];
    const step = L / 4;
    const cur = top.clone();
    const d = dir.clone();
    for (let k = 0; k < 4; k++) {
      d.y += 0.09 + rnd() * 0.08;
      d.x += (rnd() - 0.5) * 0.55;
      d.z += (rnd() - 0.5) * 0.55;
      d.normalize();
      cur.addScaledVector(d, step * (0.8 + rnd() * 0.4));
      pts.push(cur.clone());
    }
    const sr = r0 * (0.48 + rnd() * 0.1);
    wood.tube(pts, [sr, sr * 0.8, sr * 0.6, sr * 0.42, sr * 0.25], tone, 7, 0.18, seed + i * 7);
    tips.push(pts[4]);
    // blossom spurs all along the scaffold's outer half: brushy clusters, not bare wood
    for (const f of [0.3, 0.48, 0.66, 0.85]) {
      const at = pts[1].clone().lerp(pts[4], f);
      puff(dabs, at, 0.27, 16, palette.bloom, rnd, 0.05, palette.leaf);
    }
    // secondaries and their twigs
    const ns = 3 + Math.floor(rnd() * 2);
    for (let s = 0; s < ns; s++) {
      const f = 0.3 + rnd() * 0.6;
      const seg = Math.min(3, Math.floor(f * 4));
      const from = pts[seg].clone().lerp(pts[seg + 1], f * 4 - seg);
      const sd = d.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.6));
      sd.y += 0.35;
      sd.normalize();
      const sl = L * (0.3 + rnd() * 0.25);
      const m1 = from.clone().addScaledVector(sd, sl * 0.5).add(new THREE.Vector3((rnd() - 0.5) * 0.1, 0.05, (rnd() - 0.5) * 0.1));
      const e = from.clone().addScaledVector(sd, sl);
      e.y += 0.08;
      const rr = Math.max(0.012, sr * 0.45);
      wood.tube([from, m1, e], [rr, rr * 0.7, rr * 0.4], tone, 6, 0.14, seed + i * 7 + s + 1);
      tips.push(e);
      for (let k = 0; k < 2; k++) {
        const td = sd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (rnd() - 0.5) * 1.6);
        td.y += 0.4;
        td.normalize();
        const te = e.clone().addScaledVector(td, 0.22 + rnd() * 0.25);
        wood.tube([e, te], [rr * 0.35, rr * 0.2], tone, 5, 0.1, seed + 50 + i * 9 + s * 2 + k, true);
        tips.push(te);
      }
    }
  }
  // bloom: every tip carries a patch, mostly blossom or mostly young leaf, the patches overlapping
  // into a broken crown with sky through it (localised white and pink, never one opaque ball)
  for (const tp of tips) {
    const leafy = rnd() < 0.3;
    puff(dabs, tp, 0.34 + rnd() * 0.2, 34 + Math.floor(rnd() * 16), leafy ? palette.leaf : palette.bloom, rnd, 0.055, leafy ? palette.bloom : palette.leaf.slice(0, 3));
  }
  // and blossom set close along the outer wood, as on spurs, so the crown is a mass not a cage
  for (let i = 0; i + 1 < tips.length; i++) {
    const p = tips[i].clone().lerp(top, 0.3 + rnd() * 0.25);
    puff(dabs, p, 0.24, 12, palette.bloom, rnd, 0.048, palette.leaf);
  }
}

/**
 * The rest of the orchard on its grid: widely irregular trees (gaps, leans, heights 3–5.4 m),
 * lane trees arching over the rear track, none inside the painter's frame (the painting owns it).
 */
export function buildOrchard(a: AtelierContext, free: THREE.Material, avoid: Planted[], blocked: (x: number, z: number) => boolean): Planted[] {
  const g = a.group('orchard');
  const rnd = seeded(1888 * 3);
  const wood = new Mesher();
  const dabs: Dab[] = [];
  const planted: Planted[] = [];
  // soft contact shadows the trees drop on the grass (overcast, so broad and faint), offset down
  // the prevailing light so the orchard reads as grounded and gives the lane some depth
  const shadowGeo = new THREE.CircleGeometry(1, 14);
  shadowGeo.rotateX(-Math.PI / 2);
  painted(shadowGeo);
  const shadows: Dab[] = [];
  const shadeCol = new THREE.Color('#44502c');
  const noRot = new THREE.Quaternion();
  const inFrame = (p: V3) => {
    const q = a.project(p);
    return !!q && q.u > -0.04 && q.u < 1.04 && q.v > -0.04 && q.v < 1.04;
  };
  const barks = [new THREE.Color('#5f6a72'), new THREE.Color('#5a4a5a'), new THREE.Color('#583238'), new THREE.Color('#6a5c63'), new THREE.Color('#4d5560')];
  let n = 0;
  for (let k = -5; k <= 4; k++) {
    for (let j = -3; j <= 5; j++) {
      const x = ROW_X(k) + (rnd() - 0.5) * 0.9;
      const z = ROW_Z(j) + (rnd() - 0.5) * 2.2;
      const skip = rnd() < 0.1;
      const h = 3.0 + rnd() * 2.4;
      if (skip) continue;
      if (x < FENCE.left + 1.2 || x > FENCE.right - 1.2 || z < FENCE.front + 1.2 || z > FENCE.back - 1.5) continue;
      if (Math.hypot(x, z) < 2.4 || blocked(x, z)) continue;
      if (avoid.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
      const foot = new THREE.Vector3(x, a.ground(x, z), z);
      const probe = [
        foot,
        foot.clone().add(new THREE.Vector3(0, h, 0)),
        ...[0, 1, 2, 3, 4, 5].map((i) => foot.clone().add(new THREE.Vector3(Math.sin(i) * h * 0.55, h * 0.65, Math.cos(i) * h * 0.55))),
      ];
      if (probe.some(inFrame)) continue;
      // the two rows either side of the rear lane lean their boughs over it
      const lane = z > 0.5 && Math.abs(x + 0.2) < 3.2 ? new THREE.Vector3(Math.sign(-0.2 - x), 0, 0) : null;
      const tone = rnd();
      const bloom = tone < 0.5 ? BLOOM_WHITE : tone < 0.75 ? BLOOM_PINK.concat(BLOOM_WHITE.slice(0, 2)) : BLOOM_WHITE.concat(LEAF.slice(4));
      // nearest the bank the lane pair are young trees, so the rear viewpoint sees down the lane
      const young = lane && z > 7;
      const th = young ? 2.4 + rnd() * 0.6 : lane ? h + 0.6 : h;
      growTree(rnd, foot, th, barks[Math.floor(rnd() * barks.length)], wood, dabs, { leaf: LEAF, bloom }, young ? null : lane, 300 + n * 13);
      const id = `orchard-${k + 6}-${j + 4}`;
      planted.push({ id, x, z, r: 0.06 + h * 0.02 });
      a.block(x, z, 0.08 + h * 0.022);
      // a broad faint pool of shade below the crown, offset down the light
      const sr = 0.5 + h * 0.18;
      shadows.push({
        p: new THREE.Vector3(x + sr * 0.3, a.ground(x + sr * 0.3, z - sr * 0.1) + 0.02, z - sr * 0.1),
        q: noRot,
        s: new THREE.Vector3(sr, 1, sr * 0.82),
        c: shadeCol.clone().multiplyScalar(0.9 + rnd() * 0.2),
      });
      n++;
    }
  }
  addMesh(g, 'orchard:wood', wood, free);
  instanced('orchard:bloom', dabGeometry(), free, dabs, g);
  instanced('orchard:shade', shadowGeo, free, shadows, g, false);
  return planted;
}

/** Lombardy poplars of the windbreak outside the fence: tall spindles of dark green stroke. */
export function buildWindbreak(a: AtelierContext, free: THREE.Material): Array<[number, number]> {
  const g = a.group('windbreak');
  const rnd = seeded(77);
  const wood = new Mesher();
  const dabs: Dab[] = [];
  const spots: Array<[number, number]> = [];
  for (let x = -20; x <= 20.1; x += 4.6) spots.push([x + (rnd() - 0.5) * 0.9, FENCE.back + 4 + rnd() * 2]);
  for (let z = -22; z <= 16; z += 5.2) {
    spots.push([FENCE.left - 3.2 - rnd() * 1.6, z + (rnd() - 0.5)]);
    spots.push([FENCE.right + 3.2 + rnd() * 1.6, z + (rnd() - 0.5)]);
  }
  // muted spring greens, kept pale and grey so the windbreak reads as distant, not as cypresses
  const greens = ['#6e8a56', '#7e9a60', '#8aa86a', '#9cb27c', '#a9b98a', '#7c9472', '#8fa878'].map((c) => new THREE.Color(c));
  const haze = new THREE.Color('#b3ad96');
  const kept: Array<[number, number]> = [];
  for (const [x, z] of spots) {
    const h = 6 + rnd() * 2.6;
    const foot = new THREE.Vector3(x, a.ground(x, z), z);
    const q = a.project(foot.clone().add(new THREE.Vector3(0, h * 0.5, 0)));
    const q2 = a.project(foot.clone().add(new THREE.Vector3(0, h, 0)));
    if ((q && q.u > -0.05 && q.u < 1.05) || (q2 && q2.u > -0.05 && q2.u < 1.05)) continue;
    kept.push([x, z]);
    const top = foot.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.5, h, (rnd() - 0.5) * 0.5));
    wood.tube([foot.clone().add(new THREE.Vector3(0, -0.1, 0)), foot.clone().lerp(top, 0.5), top], [0.22, 0.14, 0.05], () => BARK.violet.clone().lerp(haze, 0.3).multiplyScalar(0.8), 7, 0.1, x * 3 + z);
    // a soft rounded poplar: full-bodied, not a pointed spindle, with a hazed core
    a.ellipsoid('windbreak:core', [top.x * 0.5 + foot.x * 0.5, foot.y + h * 0.5, top.z * 0.5 + foot.z * 0.5], [0.75, h * 0.42, 0.75], '#6a7c58', g);
    for (let i = 0; i < 620; i++) {
      const t = 0.1 + rnd() * 0.9;
      // widest low down and rounded at the top, so the silhouette is a soft column not a needle
      const w = 1.35 * Math.sin(Math.PI * Math.pow(t, 0.58)) * (1 - t * 0.14) + 0.18;
      const ang = rnd() * Math.PI * 2;
      const rr = w * (0.78 + 0.22 * rnd());
      const p = foot.clone().lerp(top, t).add(new THREE.Vector3(Math.cos(ang) * rr, 0, Math.sin(ang) * rr));
      const k = 0.22 + rnd() * 0.2;
      const c = greens[Math.floor(rnd() * greens.length)].clone().multiplyScalar(0.82 + rnd() * 0.3 + (Math.cos(ang - 2.4) > 0.5 ? 0.14 : 0));
      // overcast haze: higher strokes fade toward the sky, so the line sits back in the air
      c.lerp(haze, 0.26 + 0.24 * t);
      dabs.push({
        p,
        q: new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - 0.5) * 0.7, ang, Math.PI / 2 + (rnd() - 0.5) * 0.6)),
        s: new THREE.Vector3(k * 1.4, k, k),
        c,
      });
    }
  }
  addMesh(g, 'windbreak:trunks', wood, free);
  instanced('windbreak:leaves', dabGeometry(), free, dabs, g);
  return kept;
}


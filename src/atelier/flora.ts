import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { pushLimb, rng, type Kit } from './kit';

export type TreeStyle = 'broadleaf' | 'pine' | 'bare' | 'cypress' | 'palm';

interface Ctx {
  kit: Kit;
  ground: number;
  rand: () => number;
  wood: THREE.BufferGeometry[];
  leaves: THREE.BufferGeometry[];
  fronds: THREE.BufferGeometry[];
  leaf: THREE.Color;
  /** detail factor for distance from the painter (1 within the walkable foreground) */
  far: number;
}

const tmpC = new THREE.Color();

/**
 * A modelled, deterministic tree: merged bark limbs (one mesh) and merged,
 * vertex-shaded foliage masses (one mesh). Two draw calls per tree, no
 * textures of its own; seeded by the name so it never changes between loads.
 * Returns the group; trunk radius is in userData.trunkRadius.
 */
export function buildTree(
  kit: Kit,
  name: string,
  x: number,
  z: number,
  ground: number,
  height: number,
  color: string,
  style: TreeStyle,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, ground, z);
  const leaf = new THREE.Color(color);
  // the walk stays near the painter (origin): distant trees are only ever seen small
  const dist = Math.hypot(x, z);
  const far = dist < 28 ? 1 : Math.max(0.16, Math.pow(28 / dist, 1.4));
  const ctx: Ctx = { kit, ground, rand: rng(name + style), wood: [], leaves: [], fronds: [], leaf, far };
  const h = Math.max(0.5, height);
  let trunkR = 0.03 * h + 0.04;
  switch (style) {
    case 'pine':
      pine(ctx, h);
      break;
    case 'cypress':
      trunkR = 0.022 * h + 0.04;
      cypress(ctx, h);
      break;
    case 'bare':
      bare(ctx, h);
      break;
    case 'palm':
      trunkR = 0.018 * h + 0.1;
      palm(ctx, h);
      break;
    default:
      broadleaf(ctx, h);
  }
  const bark = style === 'bare' ? new THREE.Color(color) : barkFor(leaf);
  const barkHex = '#' + bark.getHexString();
  if (ctx.wood.length) addMerged(g, name + ':wood', ctx.wood, kit.shared_(barkHex), false);
  if (ctx.leaves.length) addMerged(g, name + ':foliage', ctx.leaves, kit.shared_('', style === 'pine' ? 'needle' : style === 'broadleaf' || style === 'cypress' ? 'vc2' : 'vc'), true);
  if (ctx.fronds.length) addMerged(g, name + ':fronds', ctx.fronds, kit.shared_('', 'vc2'), true);
  g.userData.trunkRadius = trunkR;
  return g;
}

function barkFor(leaf: THREE.Color): THREE.Color {
  const hsl = { h: 0, s: 0, l: 0 };
  leaf.getHSL(hsl);
  return new THREE.Color().setHSL(0.07 + (hsl.h - 0.07) * 0.15, 0.22, 0.07 + hsl.l * 0.25);
}

function addMerged(g: THREE.Group, name: string, parts: THREE.BufferGeometry[], mat: THREE.Material, colored: boolean): void {
  const norm = parts.map((p) => {
    const q = p.index ? p : mergeVertices(p);
    for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && !(colored && k === 'color')) q.deleteAttribute(k);
    if (!q.getAttribute('uv')) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.getAttribute('position').count * 2), 2));
    return q;
  });
  const merged = mergeGeometries(norm, false);
  for (const p of parts) p.dispose();
  for (const p of norm) p.dispose();
  if (!merged) return;
  merged.computeBoundingSphere();
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);
}

/** Displaced, vertex-shaded foliage mass centred at c (tree-local). */
function blob(ctx: Ctx, c: THREE.Vector3, r: THREE.Vector3, crown: THREE.Vector3, crownR: number, detail = 2, rough = 0.22): void {
  const base = new THREE.IcosahedronGeometry(1, detail);
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const geo = mergeVertices(base);
  base.dispose();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  const seed = ctx.rand() * 100;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = noise3(v.x * 1.7 + seed, v.y * 1.7, v.z * 1.7) * 0.7 + noise3(v.x * 4.1, v.y * 4.1 + seed, v.z * 4.1) * 0.3;
    const k = 1 + (n - 0.5) * 2 * rough;
    const p = new THREE.Vector3(v.x * r.x * k, v.y * r.y * k, v.z * r.z * k).add(c);
    pos.setXYZ(i, p.x, p.y, p.z);
    // light from above and outside the crown, dark in the core and underside
    const up = v.y * 0.5 + 0.5;
    const out = Math.min(1, p.clone().sub(crown).length() / Math.max(0.01, crownR));
    const shade = 0.5 + 0.38 * up + 0.28 * out + (n - 0.5) * 0.3;
    tmpC.copy(ctx.leaf).multiplyScalar(shade);
    const hsl = { h: 0, s: 0, l: 0 };
    tmpC.getHSL(hsl);
    tmpC.setHSL(hsl.h + (n - 0.5) * 0.03 + (up - 0.5) * 0.015, Math.min(1, hsl.s * (0.9 + 0.2 * up)), hsl.l);
    col[i * 3] = tmpC.r;
    col[i * 3 + 1] = tmpC.g;
    col[i * 3 + 2] = tmpC.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  ctx.leaves.push(geo);
}

/* ------------------------------------------------------------------ broadleaf foliage */

/** Foliage budget: taller trees get more clumps; phones (coarse pointer) about a third fewer. */
function leafDetail(h: number, far = 1): number {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return Math.max(0.12, Math.min(1, Math.max(0.5, h / 10)) * (coarse ? 0.65 : 1) * far);
}

interface Paint {
  rand: () => number;
  leaf: THREE.Color;
}

/**
 * One leaf clump: a small crumpled star of uneven points, cupped outward and drooping at the
 * tips, facing n. Its vertex normals dome around n so a cluster of clumps shades softly as one
 * broken mass rather than as faceted cards. Front faces point along n.
 */
function clump(
  P: Paint,
  b: Builder,
  p: THREE.Vector3,
  n: THREE.Vector3,
  size: number,
  tone: number,
  stretch: number,
  droop: number,
): void {
  const R = P.rand;
  const m = R() < 0.5 ? 6 : 7;
  const u = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.92 ? tv2.set(1, 0, 0) : UP).normalize();
  const w = new THREE.Vector3().crossVectors(n, u);
  const base = b.count;
  const rot = R() * Math.PI * 2;
  // painterly hue: bright clumps warm toward yellow, shaded ones cool toward blue-green
  const hueShift = -0.03 * (tone - 0.6) + (R() - 0.5) * 0.03;
  const satShift = (tone - 0.6) * 0.12 + (R() - 0.5) * 0.06;
  const put = (q: THREE.Vector3, k: number, bend: number): void => {
    b.pos.push(q.x, q.y, q.z);
    tv3.copy(q).sub(p).multiplyScalar(bend / size).add(n).normalize();
    b.nor.push(tv3.x, tv3.y, tv3.z);
    tmpC.copy(P.leaf).multiplyScalar(k);
    tmpC.offsetHSL(hueShift, satShift, 0);
    b.col.push(tmpC.r, tmpC.g, tmpC.b);
  };
  put(p.clone().addScaledVector(n, size * 0.14), tone * 0.86, 0);
  for (let k = 0; k < 2 * m; k++) {
    const a = rot + ((k + (R() - 0.5) * 0.5) / (2 * m)) * Math.PI * 2;
    const tip = k % 2 === 0;
    const rad = size * (tip ? 0.85 + R() * 0.3 : 0.55 + R() * 0.2);
    const x = Math.cos(a) * rad;
    const y = Math.sin(a) * rad * stretch;
    const q = p
      .clone()
      .addScaledVector(u, x)
      .addScaledVector(w, y)
      .addScaledVector(n, -0.2 * rad - (R() - 0.5) * 0.12 * size)
      .add(tv1.set(0, -droop * rad * (0.6 + 0.6 * R()), 0));
    // tips catch the light or fall into shade; notches are a little darker
    put(q, tone * (tip ? 0.92 + 0.3 * R() : 0.8 + 0.1 * R()), 0.55);
  }
  for (let k = 0; k < 2 * m; k++) b.idx.push(base, base + 1 + k, base + 1 + ((k + 1) % (2 * m)));
}

interface LeafCluster {
  c: THREE.Vector3;
  r: THREE.Vector3;
}

/**
 * A broken crown: each cluster is a lumpy shell of leaf clumps with noise-shaped bays and holes,
 * a ragged sparse underside (so the limbs show), and a few big dark clumps inside for depth seen
 * through the gaps. Clumps buried inside a neighbouring cluster are skipped. Shade is painted
 * into the vertex colours: sunlit top and outside, cool dark inside and below.
 */
function foliage(
  P: Paint,
  b: Builder,
  clusters: LeafCluster[],
  crown: THREE.Vector3,
  crownR: THREE.Vector3,
  detail: number,
  card = 1,
): void {
  const R = P.rand;
  const dir = new THREE.Vector3();
  const p = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const rel = new THREE.Vector3();
  const buried = (q: THREE.Vector3, self: number): boolean => {
    for (let j = 0; j < clusters.length; j++) {
      if (j === self) continue;
      const o = clusters[j];
      rel.copy(q).sub(o.c);
      if ((rel.x / o.r.x) ** 2 + (rel.y / o.r.y) ** 2 + (rel.z / o.r.z) ** 2 < 0.55) return true;
    }
    return false;
  };
  clusters.forEach((cl, ci) => {
    const s = (cl.r.x + cl.r.y + cl.r.z) / 3;
    const size = s * 0.25 * card / Math.sqrt(Math.max(0.12, detail));
    const n = Math.round(6.5 * (s / size) ** 2);
    const seedA = R() * 60;
    const seedB = R() * 60;
    for (let k = 0; k < n; k++) {
      // even-ish spread over the sphere (spiral) with jitter, so coverage has no accidental bald spots
      const zf = 1 - (2 * (k + 0.5)) / n;
      const ph = k * 2.39996 + seedA + (R() - 0.5) * 0.9;
      const rr = Math.sqrt(1 - zf * zf);
      dir.set(Math.cos(ph) * rr, zf, Math.sin(ph) * rr);
      if (dir.y < -0.2 && R() < 0.4 + 0.4 * -dir.y) continue; // ragged, open underside
      const hole = noise3(dir.x * 1.9 + seedB, dir.y * 1.9, dir.z * 1.9 + ci);
      if (hole < 0.4) continue; // coherent bays and sky holes through the mass
      const bump = noise3(dir.x * 2.6 + seedA, dir.y * 2.6 + ci, dir.z * 2.6);
      const rho = 0.68 + 0.55 * (bump - 0.5) + 0.25 * (hole - 0.5) + (R() - 0.5) * 0.14;
      p.set(cl.c.x + dir.x * cl.r.x * rho, cl.c.y + dir.y * cl.r.y * rho, cl.c.z + dir.z * cl.r.z * rho);
      if (buried(p, ci)) continue;
      // light: upward and outward faces bright, inner and lower dark (distributed, not a gradient band)
      rel.copy(p).sub(crown);
      const outward = Math.min(1.2, Math.sqrt((rel.x / crownR.x) ** 2 + (rel.z / crownR.z) ** 2 + (rel.y / crownR.y) ** 2));
      const upF = Math.max(-1, Math.min(1, rel.y / crownR.y));
      nrm.copy(dir).multiplyScalar(0.6).addScaledVector(rel.normalize(), 0.4);
      nrm.x += (R() - 0.5) * 0.5;
      nrm.y += 0.25 + (R() - 0.5) * 0.4;
      nrm.z += (R() - 0.5) * 0.5;
      nrm.normalize();
      let tone = 0.55 + 0.25 * (upF * 0.5 + 0.5) + 0.22 * Math.min(1, outward) + 0.18 * (dir.y * 0.5 + 0.5) + (R() - 0.5) * 0.24;
      if (R() < 0.08 && dir.y > -0.1) tone *= 1.25; // a sunlit fleck
      const sz = size * (0.75 + R() * 0.5) * (dir.y < -0.3 ? 0.8 : 1);
      clump(P, b, p, nrm, sz, Math.max(0.25, tone), 0.85 + R() * 0.3, 0.12 + R() * 0.15);
    }
    // dark interior: the shaded depth seen between the outer clumps
    const inner = Math.max(2, Math.round(7 * detail));
    for (let k = 0; k < inner; k++) {
      dir.set(R() - 0.5, R() - 0.35, R() - 0.5).normalize();
      const rho = 0.25 + R() * 0.3;
      p.set(cl.c.x + dir.x * cl.r.x * rho, cl.c.y + dir.y * cl.r.y * rho, cl.c.z + dir.z * cl.r.z * rho);
      nrm.copy(dir).add(tv1.set(0, 0.3, 0)).normalize();
      clump(P, b, p, nrm, size * (1.3 + R() * 0.4), 0.32 + R() * 0.12, 1, 0.1);
    }
  });
}

/**
 * Generic deciduous tree: a trunk that forks into a few curving limbs, sub-limbs to separate leaf
 * clusters and twigs into each, under a broken crown of leaf clumps with real gaps between the
 * masses. Two merged draw calls per tree (bark, foliage); about 3k to 6k triangles.
 */
function broadleaf(ctx: Ctx, h: number): void {
  const R = ctx.rand;
  const detail = leafDetail(h, ctx.far);
  const wood = new Builder();
  const leaves = new Builder();
  const trunkTop = new THREE.Vector3((R() - 0.5) * 0.08 * h, h * (0.3 + R() * 0.07), (R() - 0.5) * 0.08 * h);
  const r0 = 0.03 * h + 0.04;
  const mid = trunkTop.clone().multiplyScalar(0.5).add(new THREE.Vector3((R() - 0.5) * 0.03 * h, 0, (R() - 0.5) * 0.03 * h));
  pushLimb(ctx.wood, new THREE.Vector3(0, -0.2, 0), mid, r0 * 1.15, r0 * 0.9, 9);
  pushLimb(ctx.wood, mid, trunkTop, r0 * 0.9, r0 * 0.72, 9);
  const crown = new THREE.Vector3(trunkTop.x, h * (0.6 + R() * 0.04), trunkTop.z);
  const env = new THREE.Vector3(h * (0.34 + R() * 0.06), h * (0.3 + R() * 0.05), h * (0.34 + R() * 0.06));
  const along = (u: number, v: number, f: number) =>
    new THREE.Vector3(Math.cos(u) * Math.sin(v) * env.x, Math.cos(v) * env.y, Math.sin(u) * Math.sin(v) * env.z).multiplyScalar(f).add(crown);
  // main limbs fork from the trunk top toward the crown sides
  const nMain = 3 + Math.floor(R() * 3);
  const forks: Array<{ az: number; p: THREE.Vector3 }> = [];
  for (let i = 0; i < nMain; i++) {
    const az = (i / nMain) * Math.PI * 2 + (R() - 0.5) * 0.9;
    const fork = along(az, 0.8 + R() * 0.4, 0.42 + R() * 0.14);
    const bend = trunkTop.clone().lerp(fork, 0.5).add(new THREE.Vector3(0, -0.03 * h, 0));
    pushLimb(ctx.wood, trunkTop.clone().add(new THREE.Vector3(0, -r0, 0)), bend, r0 * 0.62, r0 * 0.48, 7);
    pushLimb(ctx.wood, bend, fork, r0 * 0.48, r0 * 0.34, 6);
    forks.push({ az, p: fork });
  }
  // overlapping leaf masses spread over the whole envelope, crown top to the skirt below the
  // limbs; each is fed by a sub-limb from the nearest fork and twigs into it
  const clusters: LeafCluster[] = [];
  const nC = Math.round(9 + 4 * detail + R() * 2);
  const ph0 = R() * 6.28;
  for (let k = 0; k < nC; k++) {
    const f = (k + 0.5) / nC;
    const pol = Math.acos(1 - 1.62 * f) + (R() - 0.5) * 0.25; // top down to ~1.95 rad (below the equator)
    const az = ph0 + k * 2.39996 + (R() - 0.5) * 0.5;
    const c = along(az, pol, 0.52 + R() * 0.2);
    const s = h * (0.15 + R() * 0.06) * (pol > 1.6 ? 0.85 : 1);
    clusters.push({ c, r: new THREE.Vector3(s * (1 + R() * 0.2), s * (0.78 + R() * 0.18), s * (1 + R() * 0.2)) });
    let best = forks[0];
    let bd = Infinity;
    for (const fk of forks) {
      const d = fk.p.distanceToSquared(c);
      if (d < bd) {
        bd = d;
        best = fk;
      }
    }
    const end = best.p.clone().lerp(c, 0.8);
    prism(wood, best.p, end, r0 * 0.28, r0 * 0.12, 5);
    const nt = 2 + Math.round(R() * 2 * detail);
    for (let t = 0; t < nt; t++) {
      const d = new THREE.Vector3(R() - 0.5, R() * 0.7 - 0.2, R() - 0.5).normalize();
      prism(wood, end, end.clone().addScaledVector(d, s * (0.55 + R() * 0.35)), r0 * 0.11, 0.006, 3);
    }
  }
  foliage(ctx, leaves, clusters, crown, env, detail);
  ctx.wood.push(wood.geometry(false));
  ctx.leaves.push(leaves.geometry(true));
}

/** A free-standing broken leaf crown for hand-built trees (same clumps as the kit broadleaf). */
export function leafCrown(
  masses: Array<{ center: [number, number, number]; radius: [number, number, number] }>,
  color: string,
  seed: string,
  card = 1,
): THREE.BufferGeometry {
  const P: Paint = { rand: rng(seed), leaf: new THREE.Color(color) };
  const clusters = masses.map((m) => ({ c: new THREE.Vector3(...m.center), r: new THREE.Vector3(...m.radius) }));
  const box = new THREE.Box3();
  for (const c of clusters) box.expandByPoint(c.c.clone().add(c.r)).expandByPoint(c.c.clone().sub(c.r));
  const crown = box.getCenter(new THREE.Vector3());
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const b = new Builder();
  foliage(P, b, clusters, crown, half, leafDetail(half.y * 3), card);
  return b.geometry(true);
}

/* ------------------------------------------------------------------ spruce / pine */

/** Growing indexed buffers for one merged tree part (no per-part BufferGeometry churn). */
class Builder {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  /** optional authored normals (one per vertex); computed from faces when left empty */
  readonly nor: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
  geometry(colored: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (colored) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.count * 2), 2));
    g.setIndex(this.idx);
    if (this.nor.length === this.pos.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    else g.computeVertexNormals();
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const tv1 = new THREE.Vector3();
const tv2 = new THREE.Vector3();
const tv3 = new THREE.Vector3();

/** Open tapered prism from a to b (ends are buried in the parent or vanishingly thin). */
function prism(b: Builder, a: THREE.Vector3, c: THREE.Vector3, r0: number, r1: number, radial: number): void {
  const dir = tv1.copy(c).sub(a);
  if (dir.lengthSq() < 1e-10) return;
  dir.normalize();
  const ref = Math.abs(dir.y) > 0.9 ? tv2.set(1, 0, 0) : tv2.copy(UP);
  const u = tv3.crossVectors(dir, ref).normalize();
  const w = new THREE.Vector3().crossVectors(dir, u);
  const base = b.count;
  for (const [p, r] of [
    [a, r0],
    [c, r1],
  ] as const) {
    for (let k = 0; k < radial; k++) {
      const t = (k / radial) * Math.PI * 2;
      const cx = Math.cos(t) * r;
      const cy = Math.sin(t) * r;
      b.pos.push(p.x + u.x * cx + w.x * cy, p.y + u.y * cx + w.y * cy, p.z + u.z * cx + w.z * cy);
    }
  }
  for (let k = 0; k < radial; k++) {
    const k1 = (k + 1) % radial;
    b.idx.push(base + k, base + k1, base + radial + k, base + k1, base + radial + k1, base + radial + k);
  }
}

interface SprayShade {
  /** 0 at the crown base, 1 at the top */
  up: number;
  tone: number;
}

/**
 * One needle spray along a bough: an arched, lobed band whose serrated edges hang down, laid
 * on the bough curve from s0 to the tip, with thin branchlet tassels hanging from its edges.
 * Double-sided so the underside shades dark against the sky; inner parts darker, a few pale
 * distal flecks along the edges and tips where light catches.
 */
function spray(
  ctx: Ctx,
  b: Builder,
  pt: (s: number) => THREE.Vector3,
  s0: number,
  s1: number,
  width: number,
  droop: number,
  shade: SprayShade,
  detail: number,
): void {
  const R = ctx.rand;
  const rows = 4;
  const across = [-1, -0.3, 0.3, 1];
  const nA = across.length;
  const base = b.count;
  const seed = R() * 50;
  const twist = (R() - 0.5) * 0.9;
  const edges: Array<{ p: THREE.Vector3; side: THREE.Vector3; s: number }> = [];
  for (let i = 0; i < rows; i++) {
    const f = i / (rows - 1);
    const s = s0 + (s1 - s0) * f;
    const c = pt(s);
    const tan = pt(Math.min(1, s + 0.04)).sub(pt(Math.max(0, s - 0.04))).normalize();
    // each tuft is twisted about its bough and progressively rolled, so neighbours never share a plane
    const roll = twist + (f - 0.5) * 0.5;
    const side = new THREE.Vector3().crossVectors(tan, UP).normalize().applyAxisAngle(tan, roll);
    const lift = UP.clone().applyAxisAngle(tan, roll);
    const lobe = 0.7 + 0.6 * noise3(f * 3.1 + seed, seed, 0.5);
    const w = width * Math.pow(Math.sin(Math.PI * Math.min(1, f * 0.82 + 0.12)), 0.7) * lobe * (i === rows - 1 ? 0.25 : 1);
    for (let k = 0; k < nA; k++) {
      const a = across[k];
      const edge = Math.abs(a) === 1;
      // deep alternating teeth: the edge reads as separate drooping branchlets, not a blade
      const serr = edge ? (i % 2 ? 1.05 + 0.3 * R() : 0.45 + 0.25 * R()) : 1;
      const x = a * w * serr;
      // arched across the bough, edges hanging, the whole surface crumpled
      const y =
        w * 0.24 * (1 - a * a) -
        droop * Math.pow(Math.abs(a), 1.6) * w * (0.8 + 0.5 * R()) -
        (edge ? R() * 0.15 * w : 0) +
        (R() - 0.5) * 0.22 * w;
      const p = c.clone().addScaledVector(side, x).addScaledVector(lift, y).addScaledVector(tan, (R() - 0.5) * 0.14 * w);
      b.pos.push(p.x, p.y, p.z);
      let k_ = (0.34 + 0.3 * f) * (0.75 + 0.25 * Math.abs(a)) * shade.tone * (0.85 + 0.3 * R()) * (0.93 + 0.14 * shade.up);
      let warm = 0;
      if ((edge || i === rows - 1) && f > 0.35 && R() < 0.3) {
        k_ *= 1.4;
        warm = 0.025;
      }
      tmpC.copy(ctx.leaf).multiplyScalar(k_);
      if (warm) tmpC.offsetHSL(warm, -0.05, 0);
      b.col.push(tmpC.r, tmpC.g, tmpC.b);
      if (edge && i > 0 && i < rows - 1) edges.push({ p, side: side.clone().multiplyScalar(a), s: f });
    }
  }
  for (let i = 0; i + 1 < rows; i++) {
    for (let k = 0; k + 1 < nA; k++) {
      const a0 = base + i * nA + k;
      const b0 = a0 + nA;
      b.idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
    }
  }
  // hanging branchlets from the edges: narrow, tapering, of uneven length
  const tassels = Math.round(edges.length * (0.2 + 0.25 * detail));
  for (let t = 0; t < tassels; t++) {
    const e = edges[Math.floor(R() * edges.length)];
    const len = width * (0.25 + R() * 0.4) * (1.2 - shade.up * 0.6);
    const hw = width * (0.1 + R() * 0.07);
    const tan = new THREE.Vector3().crossVectors(UP, e.side).normalize();
    const top = e.p;
    const mid = top.clone().add(new THREE.Vector3(0, -len * 0.5, 0)).addScaledVector(e.side, len * 0.12);
    const bot = top.clone().add(new THREE.Vector3(0, -len, 0)).addScaledVector(e.side, len * 0.2);
    const i0 = b.count;
    for (const [p, w, k] of [
      [top, hw, 0.62],
      [mid, hw * 0.6, 0.72],
    ] as const) {
      for (const sgn of [-1, 1]) {
        const q = p.clone().addScaledVector(tan, sgn * w);
        b.pos.push(q.x, q.y, q.z);
        tmpC.copy(ctx.leaf).multiplyScalar(k * shade.tone);
        b.col.push(tmpC.r, tmpC.g, tmpC.b);
      }
    }
    // blunt, slightly ragged foot rather than a spike
    for (const sgn of [-1, 1]) {
      const q = bot.clone().addScaledVector(tan, sgn * hw * 0.35).add(new THREE.Vector3(0, sgn * len * 0.08 * R(), 0));
      b.pos.push(q.x, q.y, q.z);
      tmpC.copy(ctx.leaf).multiplyScalar((R() < 0.3 ? 0.95 : 0.6) * shade.tone);
      b.col.push(tmpC.r, tmpC.g, tmpC.b);
    }
    b.idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2, i0 + 2, i0 + 3, i0 + 4, i0 + 3, i0 + 5, i0 + 4);
  }
}

/**
 * Spruce after Friedrich: a slightly swaying stem, irregular staggered whorls (some missing,
 * one side fuller), each bough an articulated drooping limb that hangs needle packs along its
 * length and from short side sprays; dead forked boughs below the crown; a thin leader.
 * Two merged draw calls per tree; budget scales with height (about 1.5k to 4k triangles).
 */
function pine(ctx: Ctx, h: number): void {
  const R = ctx.rand;
  const wood = new Builder();
  const leaves = new Builder();
  const r0 = 0.025 * h + 0.05;
  // budget: taller trees get more; phones (coarse pointer) about a third less
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const detail = Math.min(1, Math.max(0.55, h / 13)) * (coarse ? 0.7 : 1);

  // stem: three gently offset segments tapering into a thin leader
  const sway = new THREE.Vector3((R() - 0.5) * 0.04 * h, 0, (R() - 0.5) * 0.04 * h);
  const stem: THREE.Vector3[] = [];
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    stem.push(new THREE.Vector3(sway.x * Math.sin(t * 2.6), -0.2 + t * (h * 0.99 + 0.2), sway.z * Math.sin(t * 2.6)));
  }
  const stemAt = (y: number): THREE.Vector3 => {
    const t = Math.min(1, Math.max(0, (y + 0.2) / (h * 0.99 + 0.2)));
    const f = t * 4;
    const i = Math.min(3, Math.floor(f));
    return stem[i].clone().lerp(stem[i + 1], f - i);
  };
  const stemR = (y: number) => Math.max(0.01, r0 * (1 - 0.92 * Math.min(1, Math.max(0, y / h))));
  for (let i = 0; i < 4; i++) prism(wood, stem[i], stem[i + 1], stemR(stem[i].y), stemR(stem[i + 1].y), i < 2 ? 8 : 6);

  const fuller = R() * Math.PI * 2; // the side the tree has grown toward
  const crownBase = h * (0.2 + R() * 0.12);
  const top = h * 0.93;

  // dead forked boughs below the crown
  const dead = 2 + Math.floor(R() * 4);
  for (let i = 0; i < dead; i++) {
    const y = h * 0.07 + R() * (crownBase - h * 0.07);
    const az = R() * Math.PI * 2;
    const d = new THREE.Vector3(Math.cos(az), -0.15 - R() * 0.35, Math.sin(az)).normalize();
    const a = stemAt(y);
    const L = h * (0.06 + R() * 0.08);
    const m = a.clone().addScaledVector(d, L * 0.55);
    prism(wood, a, m, 0.005 * h + 0.012, 0.003 * h + 0.005, 4);
    for (const s of [-1, 1]) {
      const d2 = d.clone().applyAxisAngle(UP, s * (0.35 + R() * 0.4));
      d2.y -= 0.1 + R() * 0.25;
      prism(wood, m, m.clone().addScaledVector(d2.normalize(), L * (0.35 + R() * 0.3)), 0.003 * h + 0.005, 0.002, 3);
    }
  }

  // staggered whorls: irregular spacing, occasional gaps, fewer and shorter boughs upward
  const whorls = Math.round(Math.min(14, 6 + h * 0.6) * (0.75 + 0.25 * detail));
  let az0 = R() * Math.PI * 2;
  for (let wI = 0; wI < whorls; wI++) {
    const t0 = (wI + 0.5 + (R() - 0.5) * 0.7) / whorls;
    if (wI > 0 && wI < whorls - 2 && R() < 0.12) continue; // a missing whorl leaves a gap
    const t = Math.min(0.98, Math.max(0, Math.pow(t0, 0.9)));
    const y = crownBase + (top - crownBase) * t;
    const a = stemAt(y);
    const n = t > 0.82 ? 2 + Math.floor(R() * 2) : 4 + Math.floor(R() * 3);
    az0 += 2.39996 + (R() - 0.5) * 0.6;
    for (let k = 0; k < n; k++) {
      if (R() < 0.13) continue;
      const az = az0 + (k / n) * Math.PI * 2 + (R() - 0.5) * 0.9;
      const bias = 1 + 0.28 * Math.cos(az - fuller);
      const L = h * 0.21 * Math.pow(1 - t, 0.8) * bias * (0.72 + R() * 0.45) + 0.2;
      const droop = (0.25 + 0.45 * (1 - t)) * (0.8 + R() * 0.4);
      const rise = 0.12 + 0.25 * t;
      const out = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const pt = (s: number) =>
        a.clone().addScaledVector(out, L * s).add(new THREE.Vector3(0, L * (rise * s - (rise + droop) * s * s), 0));
      const segs = L > 1.6 ? 3 : 2;
      const rb = 0.005 * h + 0.012;
      let prev = a.clone().addScaledVector(out, -r0 * 0.3);
      for (let si = 1; si <= segs; si++) {
        const p = pt(si / segs);
        prism(wood, prev, p, rb * (1 - (si - 1) / segs) + 0.003, rb * (1 - si / segs) + 0.002, 3);
        prev = p;
      }
      // the bough's needle spray, and on long boughs a forked side spray
      const width = Math.min(0.5, 0.14 + L * 0.14) * (0.8 + R() * 0.4);
      const shade = { up: t, tone: 0.85 + R() * 0.3 };
      // short overlapping tufts staggered along the bough, alternating either side and
      // dropping slightly toward the tip: a hanging mass of branchlets, never one long blade
      const side0 = new THREE.Vector3(-out.z, 0, out.x);
      const tufts = Math.max(1, Math.min(3, Math.round(L / 0.85)));
      for (let k = 0; k < tufts; k++) {
        const span = Math.min(0.75, 1.5 / (tufts + 1));
        const sa = 0.16 + (0.84 - span) * (tufts === 1 ? 0.5 : k / (tufts - 1)) + (R() - 0.5) * 0.06;
        const off = (k % 2 ? 1 : -1) * width * (0.15 + R() * 0.25);
        const sub = (q: number) => pt(q).addScaledVector(side0, off * Math.min(1, (q - sa) * 4 + 0.3)).add(new THREE.Vector3(0, -width * 0.1 * k, 0));
        spray(ctx, leaves, sub, Math.max(0.05, sa), Math.min(1, sa + span), width * (0.7 + 0.15 * k / tufts), 0.6 + droop, { up: t, tone: shade.tone * (0.9 + 0.2 * R()) }, detail);
      }
      if (L > 1.4 && R() < 0.55 * detail) {
        const s0 = 0.35 + R() * 0.2;
        const o = pt(s0);
        const turn = (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.35);
        const out2 = out.clone().applyAxisAngle(UP, turn);
        const L2 = L * (0.38 + R() * 0.2);
        const pt2 = (q: number) =>
          o.clone().addScaledVector(out2, L2 * q).add(new THREE.Vector3(0, -L2 * (droop + 0.15) * q * q, 0));
        prism(wood, o, pt2(1), rb * 0.45 + 0.002, 0.002, 3);
        spray(ctx, leaves, pt2, 0.1, 1, width * 0.6, 0.6 + droop, { up: t, tone: shade.tone * 0.92 }, detail);
      }
    }
  }
  // dense shaded interior of the crown: a narrow, deeply lobed mass tapering at both ends
  // (never a cone: no flat underside, ragged per-azimuth radius), far darker than the sprays
  {
    const rings = 12;
    const seg = 10;
    const y0 = crownBase + h * 0.04;
    const y1 = h * 0.9;
    const base = leaves.count;
    const seed = R() * 40;
    for (let i = 0; i <= rings; i++) {
      const f = i / rings;
      const y = y0 + (y1 - y0) * f;
      const c = stemAt(y);
      const prof = Math.pow(Math.sin(Math.PI * Math.min(1, f * 0.85 + 0.0)), 0.6) * (1 - 0.75 * f);
      for (let j = 0; j < seg; j++) {
        const az = (j / seg) * Math.PI * 2 + f * 1.3;
        const lobes = 0.55 + 0.75 * noise3(Math.cos(az) * 1.4 + seed, f * 6, Math.sin(az) * 1.4);
        const jag = j % 2 ? 1 : 0.55 + 0.25 * R(); // alternate in/out: a torn, not a smooth, outline
        const r = h * 0.075 * prof * lobes * jag * (1 + 0.25 * Math.cos(az - fuller)) + 0.04;
        leaves.pos.push(c.x + Math.cos(az) * r, y - r * 0.25, c.z + Math.sin(az) * r);
        tmpC.copy(ctx.leaf).multiplyScalar(0.2 + 0.12 * lobes + 0.06 * f);
        leaves.col.push(tmpC.r, tmpC.g, tmpC.b);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < seg; j++) {
        const a0 = base + i * seg + j;
        const b0 = base + i * seg + ((j + 1) % seg);
        leaves.idx.push(a0, b0, a0 + seg, b0, b0 + seg, a0 + seg);
      }
    }
  }
  ctx.wood.push(wood.geometry(false));
  ctx.leaves.push(leaves.geometry(true));
}

/**
 * Cypress or Lombardy poplar: a short trunk, a torn dark inner column, and over it upright,
 * flame-like leaf clumps that sweep upward in twisting tongues with dark grooves between them,
 * so the outline flickers instead of reading as one smooth spindle. Two draw calls.
 */
function cypress(ctx: Ctx, h: number): void {
  const R = ctx.rand;
  const detail = leafDetail(h, ctx.far);
  const r0 = 0.022 * h + 0.04;
  pushLimb(ctx.wood, new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, h * 0.3, 0), r0, r0 * 0.6, 8);
  const leaves = new Builder();
  const base = h * 0.06;
  const H = h - base;
  const Rmax = h * (0.12 + R() * 0.03);
  const seed = R() * 50;
  const lean = (R() - 0.5) * h * 0.025;
  const prof = (t: number) => Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)), 0.7) * (1 - 0.5 * t) + 0.02;
  const axis = (t: number) => new THREE.Vector3(Math.sin(t * 3 + seed) * h * 0.012 + lean * t * t, base + t * H, 0);
  // torn dark core
  {
    const rings = 14;
    const seg = 9;
    const b0 = leaves.count;
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const c = axis(t * 0.97);
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2 + t * 2;
        const jag = j % 2 ? 1 : 0.7 + 0.2 * R();
        const r = Rmax * 0.62 * prof(t) * jag * (0.8 + 0.4 * noise3(Math.cos(a) + seed, t * 5, Math.sin(a)));
        leaves.pos.push(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
        leaves.nor.push(Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8);
        tmpC.copy(ctx.leaf).multiplyScalar(0.26 + 0.1 * t + 0.06 * R());
        tmpC.offsetHSL(0.02, -0.05, 0);
        leaves.col.push(tmpC.r, tmpC.g, tmpC.b);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < seg; j++) {
        const a0 = b0 + i * seg + j;
        const a1 = b0 + i * seg + ((j + 1) % seg);
        leaves.idx.push(a0, a0 + seg, a1, a1, a0 + seg, a1 + seg);
      }
    }
  }
  // flame clumps on twisting tongues
  const P: Paint = ctx;
  const size = Rmax * 0.34 / Math.sqrt(Math.max(0.12, detail));
  const n = Math.round((h * Rmax * 3.2) / (size * size) * 1.15);
  const p = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  for (let k = 0; k < n; k++) {
    const t = Math.pow((k + R()) / n, 0.92);
    if (t > 0.985) continue;
    const a = k * 2.39996 + (R() - 0.5) * 0.6;
    const tongue = noise3(Math.cos(a - t * 4) * 1.3 + seed, Math.sin(a - t * 4) * 1.3, t * 2.2);
    if (tongue < 0.38) continue; // dark groove between tongues
    const c = axis(t);
    const r = Rmax * prof(t) * (0.72 + 0.5 * (tongue - 0.5) + (R() - 0.5) * 0.15);
    p.set(c.x + Math.cos(a) * r, c.y, c.z + Math.sin(a) * r);
    nrm.set(Math.cos(a), 0.35 + R() * 0.2, Math.sin(a)).normalize();
    const lit = 0.5 + 0.5 * Math.cos(a - 0.7);
    const tone = 0.5 + 0.22 * lit + 0.18 * t + 0.35 * (tongue - 0.4) + (R() - 0.5) * 0.2;
    const sz = size * (0.7 + R() * 0.45) * (0.55 + 0.45 * prof(t) / prof(0.35));
    clump(P, leaves, p, nrm, sz, Math.max(0.3, tone), 1.3 + R() * 0.4, -0.06);
  }
  ctx.leaves.push(leaves.geometry(true));
}

function bare(ctx: Ctx, h: number): void {
  const R = ctx.rand;
  const r0 = 0.03 * h + 0.04;
  const top = new THREE.Vector3((R() - 0.5) * 0.06 * h, h * 0.38, (R() - 0.5) * 0.06 * h);
  pushLimb(ctx.wood, new THREE.Vector3(0, -0.2, 0), top, r0 * 1.15, r0 * 0.7, 9);
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, depth: number): void => {
    const end = from.clone().addScaledVector(dir, len);
    pushLimb(ctx.wood, from.clone().addScaledVector(dir, -r * 0.4), end, r, r * 0.6, depth > 1 ? 6 : 4);
    if (depth === 0) return;
    const n = depth > 1 ? 3 : 2 + Math.floor(R() * 2);
    for (let i = 0; i < n; i++) {
      const az = R() * Math.PI * 2;
      const d = dir.clone().multiplyScalar(0.8).add(new THREE.Vector3(Math.cos(az) * 0.6, 0.15 + R() * 0.25, Math.sin(az) * 0.6)).normalize();
      grow(end, d, len * (0.6 + R() * 0.15), r * 0.58, depth - 1);
    }
  };
  const nMain = 3 + Math.floor(R() * 2);
  for (let i = 0; i < nMain; i++) {
    const az = (i / nMain) * Math.PI * 2 + R();
    const d = new THREE.Vector3(Math.cos(az) * 0.55, 0.8, Math.sin(az) * 0.55).normalize();
    grow(top, d, h * 0.22, r0 * 0.55, 3);
  }
}

function palm(ctx: Ctx, h: number): void {
  const R = ctx.rand;
  const r0 = 0.018 * h + 0.1;
  const lean = new THREE.Vector3((R() - 0.5) * 0.5, 0, (R() - 0.5) * 0.5).multiplyScalar(h * 0.25);
  const segs = 9;
  let prev = new THREE.Vector3(0, -0.2, 0);
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const p = new THREE.Vector3(lean.x * t * t, h * 0.92 * t, lean.z * t * t);
    pushLimb(ctx.wood, prev, p, r0 * (1 - 0.3 * (t - 1 / segs)), r0 * (1 - 0.3 * t), 9);
    prev = p;
  }
  const top = prev;
  const n = 9 + Math.floor(R() * 3);
  for (let i = 0; i < n; i++) {
    const az = (i / n) * Math.PI * 2 + R() * 0.3;
    const len = h * (0.32 + R() * 0.1);
    const lift = 0.5 + R() * 0.4;
    ctx.fronds.push(frond(ctx, top, az, len, lift));
  }
  const crown = top.clone();
  blob(ctx, top.clone().add(new THREE.Vector3(0, -0.05 * h, 0)), new THREE.Vector3(r0 * 1.6, r0 * 1.4, r0 * 1.6), crown, r0 * 2, 1, 0.3);
}

/** Drooping palm frond with saw-tooth leaflet edges. */
function frond(ctx: Ctx, base: THREE.Vector3, az: number, len: number, lift: number): THREE.BufferGeometry {
  const steps = 14;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const dir = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const along = dir.clone().multiplyScalar(len * t);
    const y = len * (lift * t - (lift + 0.6) * t * t);
    const c = base.clone().add(along).add(new THREE.Vector3(0, y, 0));
    const w = len * 0.16 * Math.sin(Math.PI * Math.min(1, t * 1.1)) * (i % 2 ? 1 : 0.55);
    const droop = new THREE.Vector3(0, -w * 0.5, 0);
    for (const s of [-1, 0, 1]) {
      const p = c.clone().addScaledVector(side, s * w).add(s === 0 ? new THREE.Vector3() : droop);
      pos.push(p.x, p.y, p.z);
      tmpC.copy(ctx.leaf).multiplyScalar(s === 0 ? 0.7 : 0.95 + 0.1 * t);
      col.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  for (let i = 0; i < steps; i++) {
    const a = i * 3;
    const b = a + 3;
    idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const fx = f(x - ix);
  const fy = f(y - iy);
  const fz = f(z - iz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(ix, iy, iz), hash3(ix + 1, iy, iz), fx), l(hash3(ix, iy + 1, iz), hash3(ix + 1, iy + 1, iz), fx), fy),
    l(l(hash3(ix, iy, iz + 1), hash3(ix + 1, iy, iz + 1), fx), l(hash3(ix, iy + 1, iz + 1), hash3(ix + 1, iy + 1, iz + 1), fx), fy),
    fz,
  );
}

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
  const ctx: Ctx = { kit, ground, rand: rng(name + style), wood: [], leaves: [], fronds: [], leaf };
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
  if (ctx.leaves.length) addMerged(g, name + ':foliage', ctx.leaves, kit.shared_('', style === 'pine' ? 'needle' : 'vc'), true);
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

function broadleaf(ctx: Ctx, h: number): void {
  const R = ctx.rand;
  const trunkTop = new THREE.Vector3((R() - 0.5) * 0.08 * h, h * (0.42 + R() * 0.08), (R() - 0.5) * 0.08 * h);
  const r0 = 0.03 * h + 0.04;
  pushLimb(ctx.wood, new THREE.Vector3(0, -0.2, 0), trunkTop, r0 * 1.15, r0 * 0.72, 9);
  const crown = new THREE.Vector3(trunkTop.x, h * 0.68, trunkTop.z);
  const crownR = h * 0.32;
  const nMain = 4 + Math.floor(R() * 3);
  const tips: THREE.Vector3[] = [];
  for (let i = 0; i < nMain; i++) {
    const az = (i / nMain) * Math.PI * 2 + R() * 0.8;
    const tilt = 0.45 + R() * 0.5;
    const len = h * (0.24 + R() * 0.12);
    const d = new THREE.Vector3(Math.cos(az) * Math.sin(tilt), Math.cos(tilt), Math.sin(az) * Math.sin(tilt));
    const end = trunkTop.clone().addScaledVector(d, len);
    pushLimb(ctx.wood, trunkTop.clone().addScaledVector(d, -r0 * 0.5), end, r0 * 0.6, r0 * 0.3, 7);
    for (let j = 0; j < 2; j++) {
      const az2 = az + (j ? 0.6 : -0.6) + (R() - 0.5) * 0.4;
      const d2 = new THREE.Vector3(Math.cos(az2) * 0.7, 0.7 + R() * 0.3, Math.sin(az2) * 0.7).normalize();
      const e2 = end.clone().addScaledVector(d2, h * (0.1 + R() * 0.08));
      pushLimb(ctx.wood, end, e2, r0 * 0.3, r0 * 0.12, 5);
      tips.push(e2);
    }
  }
  for (const t of tips) {
    const s = crownR * (0.38 + R() * 0.16);
    blob(ctx, t.clone().add(new THREE.Vector3(0, s * 0.25, 0)), new THREE.Vector3(s, s * 0.82, s), crown, crownR);
  }
  // interior masses to close the crown
  for (let i = 0; i < 3; i++) {
    const c = crown.clone().add(new THREE.Vector3((R() - 0.5) * crownR * 0.6, (R() - 0.2) * crownR * 0.5, (R() - 0.5) * crownR * 0.6));
    const s = crownR * (0.45 + R() * 0.15);
    blob(ctx, c, new THREE.Vector3(s, s * 0.85, s), crown, crownR);
  }
}

/* ------------------------------------------------------------------ spruce / pine */

/** Growing indexed buffers for one merged tree part (no per-part BufferGeometry churn). */
class Builder {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
  geometry(colored: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    if (colored) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.count * 2), 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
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

function cypress(ctx: Ctx, h: number): void {
  const R = ctx.rand;
  const r0 = 0.022 * h + 0.04;
  pushLimb(ctx.wood, new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0, h * 0.25, 0), r0, r0 * 0.7, 8);
  // flame-shaped column built from rings: radius swells low and tapers to a point, twisted lobes
  const rings = 26;
  const seg = 18;
  const base = h * 0.08;
  const H = h - base;
  const Rmax = h * (0.12 + R() * 0.03);
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const seed = R() * 50;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const prof = Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)), 0.75) * (1 - 0.45 * t) * (t > 0.97 ? 0.2 : 1);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const lobes = 0.78 + 0.32 * noise3(Math.cos(a + t * 5) * 1.6 + seed, t * 9, Math.sin(a + t * 5) * 1.6);
      const r = Rmax * prof * lobes;
      const x = Math.cos(a) * r + Math.sin(t * 3 + seed) * h * 0.012;
      const z = Math.sin(a) * r;
      pos.push(x, base + t * H, z);
      const shade = 0.5 + 0.35 * lobes + 0.15 * t + 0.12 * Math.cos(a - 0.6);
      tmpC.copy(ctx.leaf).multiplyScalar(shade);
      col.push(tmpC.r, tmpC.g, tmpC.b);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j;
      const b = i * seg + ((j + 1) % seg);
      const c = a + seg;
      const d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  }
  // close the bottom
  const bottom = pos.length / 3;
  pos.push(0, base, 0);
  tmpC.copy(ctx.leaf).multiplyScalar(0.4);
  col.push(tmpC.r, tmpC.g, tmpC.b);
  for (let j = 0; j < seg; j++) idx.push(bottom, j, (j + 1) % seg);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  ctx.leaves.push(g);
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

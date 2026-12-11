import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Stick, UV } from './traces';

export type V3 = [number, number, number];

/* ------------------------------------------------------------------ camera (measured) */

/**
 * The level ray lies on v = 0.33: it passes just under the cow's poll and over every calf's back,
 * so the painter stands and looks slightly down. With a 40 degree field the calves (0.9 m at the
 * back) stand 5-6 m away and their hooves land on level ground 1.58 m below the eye.
 */
export const EYE = 1.58;
export const FOV = 40;
export const PITCH = -7.054;

/* ------------------------------------------------------------------ terrain */

export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const bell = (x: number, z: number, cx: number, cz: number, rx: number, rz: number): number =>
  Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));

/**
 * Trodden pen: level earth with the flat slab of bedrock swelling out of it in front of the
 * painter. Beyond the pole fence the turf steps up a little and runs out nearly level to the
 * hillside where the herd comes down (right) and to the rocky knolls (left). Behind the painter
 * the meadow climbs gently to the wooded slope; the lane on the right lies a little lower.
 */
export function terrain(x: number, z: number): number {
  let h = 0;
  // bedrock slab in the foreground (u 0.27-0.75, v 0.79-0.92)
  h += 0.13 * Math.exp(-((((x - 0.05) / 0.85) ** 2 + ((z + 4.15) / 0.45) ** 2) ** 1.4));
  // step up behind the fence, then a faint rise
  h += 0.14 * smooth(-6.2, -7.6, z) + 0.004 * Math.max(0, -z - 8);
  // hillside the distant cattle walk down, and the knolls on the left
  h += 5.5 * bell(x, z, 24, -58, 17, 17);
  h += 4.2 * bell(x, z, -26, -54, 18, 18);
  // behind: meadow climbing to the wooded slope on the back left
  h += 0.035 * Math.max(0, z - 10) + 4.5 * bell(x, z, -20, 36, 15, 15);
  // lane outside the right fence
  h -= 0.14 * Math.exp(-(((x - 7.2) / 1.5) ** 2)) * smooth(9.5, 5, Math.abs(x - 7.2) + Math.max(0, -z - 14) + Math.max(0, z - 12));
  return h;
}

/* ------------------------------------------------------------------ small helpers */

export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <X>(list: readonly X[], R: () => number): X => list[Math.floor(R() * list.length) % list.length];

/** Forward depth at which the painter's ray through (u, v) meets the ground. */
export function groundDepth(a: AtelierContext, u: number, v: number): number {
  return Math.max(0.5, -a.fromGround(u, v).z);
}

/** Lowest point of an outline (largest v), used to stand a traced limb on the ground. */
export function foot(outline: UV[]): UV {
  let best = outline[0];
  for (const p of outline) if (p[1] > best[1]) best = p;
  return best;
}

export function centroid(outline: UV[]): UV {
  let u = 0;
  let v = 0;
  for (const p of outline) {
    u += p[0];
    v += p[1];
  }
  return [u / outline.length, v / outline.length];
}

/** Blocks a fence line (chain of circles; the kit adds body clearance). */
export function blockLine(a: AtelierContext, x0: number, z0: number, x1: number, z1: number, radius = 0.12): void {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.ceil(len / 0.22));
  for (let i = 0; i <= n; i++) a.block(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, radius);
}

/* ------------------------------------------------------------------ painted wood */

/**
 * Shared state of one build: the material that carries the original through the painter's
 * camera for hand-modelled round wood. It is mostly self-lit with the painted colour (the paint
 * already holds the painter's light) and takes a quarter of the scene light, like the kit's reliefs.
 */
export interface Shop {
  a: AtelierContext;
  painted: THREE.MeshStandardMaterial;
  /** every painted stick, merged into one mesh by closeShop */
  sticks: THREE.BufferGeometry[];
}

export function openShop(a: AtelierContext): Shop {
  const painted = new THREE.MeshStandardMaterial({
    map: a.original,
    emissiveMap: a.original,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 0.7,
    color: new THREE.Color(0x4c4c4c),
    roughness: 1,
    metalness: 0,
  });
  painted.name = 'calves:painted-wood';
  return { a, painted, sticks: [] };
}

/** Merges every painted stick into the single 'painted-wood' mesh. */
export function closeShop(S: Shop): void {
  if (!S.sticks.length) return;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g of S.sticks) {
    const p = g.getAttribute('position');
    const t = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      uv.push(t.getX(i), t.getY(i));
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    base += p.count;
    g.dispose();
  }
  S.sticks.length = 0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, S.painted);
  mesh.name = 'painted-wood';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  S.a.scene.add(mesh);
}

export interface TubeOptions {
  /** added to every depth of the stick (sticks given relative to a structure) */
  depthBase?: number;
  /** remove the stick from the background paint (default true) */
  erase?: boolean;
  sides?: number;
}

/**
 * Round, tapering wood along a traced centre line. Every centre point lies on the painter's ray
 * through its traced pixel at its own depth, so the stick keeps its painted outline from the
 * easel while running truly through space; the surface carries the original paint all the way
 * round. Returns the world centre line; closeShop merges all sticks into one mesh.
 */
export function paintTube(S: Shop, name: string, stick: Stick, o: TubeOptions = {}): { line: THREE.Vector3[] } {
  const a = S.a;
  const ctrl: THREE.Vector3[] = [];
  const rad: number[] = [];
  for (const [u, v, d, r] of stick) {
    let p: THREE.Vector3;
    if (o.depthBase === undefined && d === 0) {
      p = a.fromGround(u, v);
      p.y += r * 0.8;
    } else {
      p = a.pixel(u, v, (o.depthBase ?? 0) + d);
    }
    ctrl.push(p);
    rad.push(r);
  }
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const n = Math.max(2, (ctrl.length - 1) * 5);
  const sides = o.sides ?? 9;
  const centres: THREE.Vector3[] = [];
  const radii: number[] = [];
  for (let i = 0; i <= n; i++) {
    // sample by control parameter so radii stay attached to their traced points
    const t = i / n;
    centres.push(curve.getPoint(t));
    const f = t * (ctrl.length - 1);
    const k = Math.min(ctrl.length - 2, Math.floor(f));
    radii.push(rad[k] + (rad[k + 1] - rad[k]) * (f - k));
  }
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const q = new THREE.Vector3();
  const pushVertex = (c: THREE.Vector3, p: THREE.Vector3): void => {
    pos.push(p.x, p.y, p.z);
    // sample a little inside the painted stick so the rim never picks up what lies behind it
    q.copy(p).sub(c).multiplyScalar(0.72).add(c);
    const pr = a.project(q) ?? { u: 0.5, v: 0.5 };
    uv.push(Math.min(1, Math.max(0, pr.u)), 1 - Math.min(1, Math.max(0, pr.v)));
  };
  // parallel-transport frame
  tangent.copy(centres[1]).sub(centres[0]).normalize();
  normal.set(0, 1, 0);
  if (Math.abs(tangent.y) > 0.9) normal.set(1, 0, 0);
  normal.sub(tangent.clone().multiplyScalar(normal.dot(tangent))).normalize();
  for (let i = 0; i <= n; i++) {
    const c = centres[i];
    if (i > 0) {
      const t2 = centres[Math.min(n, i + 1)].clone().sub(centres[i - 1]).normalize();
      normal.sub(t2.clone().multiplyScalar(normal.dot(t2))).normalize();
      tangent.copy(t2);
    }
    binormal.crossVectors(tangent, normal).normalize();
    for (let j = 0; j < sides; j++) {
      const ang = (j / sides) * Math.PI * 2;
      const p = c
        .clone()
        .addScaledVector(normal, Math.cos(ang) * radii[i])
        .addScaledVector(binormal, Math.sin(ang) * radii[i]);
      pushVertex(c, p);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < sides; j++) {
      const j1 = (j + 1) % sides;
      const p0 = i * sides + j;
      const p1 = i * sides + j1;
      idx.push(p0, p0 + sides, p1, p1, p0 + sides, p1 + sides);
    }
  }
  // end caps
  for (const end of [0, n]) {
    const c = centres[end];
    const ci = pos.length / 3;
    pushVertex(c, c);
    for (let j = 0; j < sides; j++) {
      const p0 = end * sides + j;
      const p1 = end * sides + ((j + 1) % sides);
      if (end === 0) idx.push(ci, p0, p1);
      else idx.push(ci, p1, p0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  void name;
  S.sticks.push(g);

  if (o.erase !== false) {
    // image-space strip of the stick: centre line offset by the projected radius
    const W = a.size.width;
    const H = a.size.height;
    const tanV = Math.tan((FOV * Math.PI) / 360);
    const pts: Array<{ x: number; y: number; r: number }> = [];
    for (let i = 0; i <= n; i++) {
      const pr = a.project(centres[i]);
      if (!pr) continue;
      const depth = Math.max(0.3, -centres[i].z);
      pts.push({ x: pr.u * W, y: pr.v * H, r: (radii[i] / (depth * 2 * tanV)) * H + 1 });
    }
    if (pts.length >= 2) {
      const left: UV[] = [];
      const right: UV[] = [];
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[Math.min(pts.length - 1, i + 1)];
        let dx = p1.x - p0.x;
        let dy = p1.y - p0.y;
        const l = Math.hypot(dx, dy) || 1;
        dx /= l;
        dy /= l;
        const p = pts[i];
        left.push([(p.x - dy * p.r) / W, (p.y + dx * p.r) / H]);
        right.push([(p.x + dy * p.r) / W, (p.y - dx * p.r) / H]);
      }
      a.erase([...left, ...right.reverse()], 3);
    }
  }
  return { line: centres };
}

/* ------------------------------------------------------------------ shared materials */

const MATS = new WeakMap<AtelierContext, Map<string, THREE.MeshStandardMaterial>>();

/** One kit material per colour for this scene's own meshes. */
export function mat(a: AtelierContext, color: string): THREE.MeshStandardMaterial {
  let m = MATS.get(a);
  if (!m) MATS.set(a, (m = new Map()));
  let x = m.get(color);
  if (!x) m.set(color, (x = a.material(color)));
  return x;
}

/* ------------------------------------------------------------------ batched, vertex-painted solids */

const hash = (x: number, y: number, z: number): number => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** The kit's sky fill is strong: authored colours are laid in darker so they settle at the painted values. */
const GAIN = 0.58;

export interface PoleOptions {
  /** sideways sag/bow of the middle, metres */
  bend?: number;
  sides?: number;
  seed?: number;
}

export interface LumpOptions {
  /** 0 = 20 facets (leaf sprays), 1 = 80 (crowns, small stones), 2 = 320 (boulders) */
  detail?: number;
  /** colour that settles on upward faces (lichen, lit leaves, bloom) */
  top?: string;
  topAmount?: number;
  yaw?: number;
  /** flatten the underside so it sits on the ground */
  seat?: boolean;
  rough?: number;
  /** rounded, softly modelled surface (hide) instead of split facets */
  smooth?: boolean;
}

/**
 * Collects many hand-placed solids into one vertex-coloured mesh: bowed, knotty poles for
 * fences and boughs, and faceted lumps for stones, leaf sprays and crowns. Each solid keeps
 * its own colour broken into strokes (streaks along a pole, light on upward facets), so a
 * whole fence or thicket costs one draw call and none of it is a smooth primitive.
 */
export class Batch {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private count = 0;

  constructor(
    private readonly a: AtelierContext,
    readonly name: string,
  ) {}

  pole(from: V3, to: V3, r0: number, r1: number, color: string, o: PoleOptions = {}): void {
    const sides = o.sides ?? 7;
    const seed = o.seed ?? ++this.count;
    const A = new THREE.Vector3(...from);
    const B = new THREE.Vector3(...to);
    const axis = B.clone().sub(A);
    const len = axis.length();
    if (len < 1e-4) return;
    axis.divideScalar(len);
    const side = new THREE.Vector3(0, 1, 0);
    if (Math.abs(axis.y) > 0.85) side.set(1, 0, 0);
    const n1 = side.clone().sub(axis.clone().multiplyScalar(side.dot(axis))).normalize();
    const n2 = new THREE.Vector3().crossVectors(axis, n1);
    const segs = Math.max(3, Math.min(9, Math.round(len / 0.35)));
    const bend = o.bend ?? len * 0.02;
    const bowDir = n1
      .clone()
      .multiplyScalar(Math.cos(seed * 2.4))
      .addScaledVector(n2, Math.sin(seed * 2.4));
    if (Math.abs(axis.y) < 0.6) bowDir.y -= 0.6; // lying poles sag
    const base = new THREE.Color(color).multiplyScalar(GAIN);
    const ring = (i: number): { p: THREE.Vector3[]; n: THREE.Vector3[]; c: THREE.Color[] } => {
      const t = i / segs;
      const c = A.clone().addScaledVector(axis, len * t).addScaledVector(bowDir, bend * Math.sin(Math.PI * t));
      const knot = 1 + 0.16 * (hash(seed, i, 1) - 0.5) + (hash(seed, i, 2) > 0.82 ? 0.14 : 0);
      const r = (r0 + (r1 - r0) * t) * knot;
      const p: THREE.Vector3[] = [];
      const n: THREE.Vector3[] = [];
      const cs: THREE.Color[] = [];
      for (let j = 0; j < sides; j++) {
        const ang = (j / sides) * Math.PI * 2;
        const d = n1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(n2, Math.sin(ang));
        const rr = r * (1 + 0.14 * (hash(seed, j, 3) - 0.5));
        p.push(c.clone().addScaledVector(d, rr));
        n.push(d);
        // long streaks of weathered and darker wood
        const streak = 0.78 + 0.4 * hash(seed, j, 5) + 0.1 * (hash(seed, i, j) - 0.5);
        cs.push(base.clone().multiplyScalar(streak));
      }
      return { p, n, c: cs };
    };
    let prev = ring(0);
    for (let i = 1; i <= segs; i++) {
      const cur = ring(i);
      for (let j = 0; j < sides; j++) {
        const j1 = (j + 1) % sides;
        this.tri(prev.p[j], cur.p[j], prev.p[j1], prev.n[j], cur.n[j], prev.n[j1], prev.c[j], cur.c[j], prev.c[j1]);
        this.tri(prev.p[j1], cur.p[j], cur.p[j1], prev.n[j1], cur.n[j], cur.n[j1], prev.c[j1], cur.c[j], cur.c[j1]);
      }
      prev = cur;
    }
    // sawn or broken ends, paler heartwood
    const heart = base.clone().lerp(new THREE.Color('#b9a57a').multiplyScalar(GAIN), 0.35);
    for (const [end, dirSign] of [
      [ring(0), -1],
      [prev, 1],
    ] as const) {
      const c = new THREE.Vector3();
      for (const q of end.p) c.add(q);
      c.divideScalar(sides).addScaledVector(axis, dirSign * 0.02 * (1 + hash(seed, dirSign, 9)));
      const nn = axis.clone().multiplyScalar(dirSign);
      for (let j = 0; j < sides; j++) {
        const j1 = (j + 1) % sides;
        if (dirSign > 0) this.tri(c, end.p[j1], end.p[j], nn, nn, nn, heart, heart, heart);
        else this.tri(c, end.p[j], end.p[j1], nn, nn, nn, heart, heart, heart);
      }
    }
  }

  lump(center: V3, radii: V3, color: string, seed: number, o: LumpOptions = {}): void {
    const g = new THREE.IcosahedronGeometry(1, o.detail ?? 1);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const rough = o.rough ?? 0.22;
    const k0 = hash(seed, 1, 1) * 6.28;
    const k1 = hash(seed, 2, 1) * 6.28;
    const k2 = hash(seed, 3, 1) * 6.28;
    const yaw = o.yaw ?? hash(seed, 4, 1) * Math.PI;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < p.count; i++) {
      const q = new THREE.Vector3().fromBufferAttribute(p, i);
      const n =
        Math.sin(q.x * 2.3 + k0) * Math.cos(q.y * 2.9 + k1) * 0.7 + Math.sin(q.z * 3.7 + k2 + q.x * 1.7) * 0.55 + Math.sin(q.y * 6.1 + k0 * 2 + q.z * 4.3) * 0.3;
      q.multiplyScalar(1 + rough * n);
      if (o.seat && q.y < -0.5) q.y = -0.5;
      q.set(q.x * radii[0], q.y * radii[1], q.z * radii[2]);
      v.push(new THREE.Vector3(q.x * cy + q.z * sy + center[0], q.y + center[1], -q.x * sy + q.z * cy + center[2]));
    }
    g.dispose();
    const base = new THREE.Color(color).multiplyScalar(GAIN);
    const top = o.top ? new THREE.Color(o.top).multiplyScalar(GAIN) : null;
    const amount = o.topAmount ?? 0.6;
    if (o.smooth) {
      // ellipsoid normals and position-keyed strokes, so shared corners agree and the form reads round
      const nrm = v.map((q) => new THREE.Vector3((q.x - center[0]) / radii[0] ** 2, (q.y - center[1]) / radii[1] ** 2, (q.z - center[2]) / radii[2] ** 2).normalize());
      const colr = v.map((q, i) => {
        const h = hash(Math.round(q.x * 40), Math.round(q.y * 40), Math.round(q.z * 40) + seed);
        const c = base.clone().multiplyScalar(0.8 + 0.22 * (nrm[i].y * 0.5 + 0.5) + 0.14 * (h - 0.5));
        if (top && nrm[i].y > 0.1 && h < amount) c.lerp(top, 0.25 + 0.4 * h);
        return c;
      });
      for (let i = 0; i + 2 < v.length; i += 3) this.tri(v[i], v[i + 1], v[i + 2], nrm[i], nrm[i + 1], nrm[i + 2], colr[i], colr[i + 1], colr[i + 2]);
      return;
    }
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    for (let i = 0; i + 2 < v.length; i += 3) {
      const n = new THREE.Vector3().crossVectors(e1.subVectors(v[i + 1], v[i]), e2.subVectors(v[i + 2], v[i])).normalize();
      const f = i / 3;
      const c = base.clone().multiplyScalar(0.74 + 0.3 * (n.y * 0.5 + 0.5) + 0.16 * (hash(seed, f, 7) - 0.5));
      if (top && n.y > 0.15 && hash(seed, f, 8) < amount) c.lerp(top, 0.35 + 0.5 * hash(seed, f, 9));
      this.tri(v[i], v[i + 1], v[i + 2], n, n, n, c, c, c);
    }
  }

  private tri(
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    na: THREE.Vector3,
    nb: THREE.Vector3,
    nc: THREE.Vector3,
    ca: THREE.Color,
    cb: THREE.Color,
    cc: THREE.Color,
  ): void {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.nor.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nc.x, nc.y, nc.z);
    this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }

  build(parent?: THREE.Object3D): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    const m = this.a.material('#ffffff');
    m.vertexColors = true;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = this.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    (parent ?? this.a.scene).add(mesh);
    return mesh;
  }
}

/* ------------------------------------------------------------------ stones */

const STONES = new WeakMap<AtelierContext, Batch>();

/** A lichened stone seated on the terrain (all stones of the scene share one mesh). */
export function stone(a: AtelierContext, x: number, z: number, size: V3, color: string, seed: number, block = true, lift = 0, fine = false): void {
  let b = STONES.get(a);
  if (!b) STONES.set(a, (b = new Batch(a, 'stones')));
  const big = Math.max(size[0], size[2]);
  b.lump([x, a.ground(x, z) + size[1] * 0.42 + lift, z], size, color, seed, {
    detail: fine || big > 0.8 ? 2 : 1,
    top: seed % 3 === 0 ? '#7d7a48' : '#8f7f66',
    topAmount: 0.45,
    seat: true,
    rough: fine ? 0.16 : 0.2,
    smooth: fine,
  });
  if (block && big > 0.3) a.block(x, z, big * 0.8);
}

/**
 * The unseen back of a painted rock: seated stones ranged behind its painted plane, each as
 * tall as the contour above it, so the far side is broken rock standing in the ground
 * instead of the smooth back of a traced slab. They stay inside the contour from the easel.
 */
export function rockBack(a: AtelierContext, outline: UV[], depth: number, columns: number, deep: number, colors: string[], seed: number): void {
  let u0 = Infinity;
  let u1 = -Infinity;
  for (const p of outline) {
    u0 = Math.min(u0, p[0]);
    u1 = Math.max(u1, p[0]);
  }
  const R = rng(seed);
  for (let i = 0; i < columns; i++) {
    const uc = u0 + ((i + 0.5) / columns) * (u1 - u0);
    // the lowest point of the contour's top edge over this column: the stone never stands above it
    let top = -Infinity;
    for (let s = 0; s < 5; s++) {
      const us = u0 + ((i + 0.12 + 0.19 * s) / columns) * (u1 - u0);
      let t = Infinity;
      for (let k = 0, j = outline.length - 1; k < outline.length; j = k++) {
        const [ua, va] = outline[j];
        const [ub, vb] = outline[k];
        if (ua > us === ub > us) continue;
        t = Math.min(t, va + ((us - ua) / (ub - ua)) * (vb - va));
      }
      if (Number.isFinite(t)) top = Math.max(top, t);
    }
    if (!Number.isFinite(top)) continue;
    const dz = deep * (0.75 + R() * 0.5);
    const p = a.pixel(uc, top, depth + dz * 1.05);
    const g = a.ground(p.x, p.z);
    const h = (p.y - g) * 0.9;
    if (h < 0.08) continue;
    const half = (a.pixel(u1, top, depth).x - a.pixel(u0, top, depth).x) / columns / 2;
    stone(a, p.x, p.z, [half * (0.8 + R() * 0.15), h / 1.42, dz], colors[i % colors.length], seed + i * 7, false, 0, true);
  }
}

/** Builds the shared stone mesh; call once at the end of the build. */
export function finishStones(a: AtelierContext): void {
  STONES.get(a)?.build();
  STONES.delete(a);
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { beyondBrow, field, inWheat } from './terrain';
import * as T from './traces';
import {
  addMesh,
  Builder,
  clamp,
  inFrame,
  insideRing,
  loft,
  merge,
  paintOf,
  paintToward,
  resample,
  scanRing,
  seeded,
  vcMaterial,
  vnoise,
  type P2,
  type Ring,
  type Station,
} from './util';

/**
 * The grain of the harvest: the standing wheat (one field with its cut edge,
 * the lane the jug-bearer comes out of and the middle block running back to
 * the brow), the stubble, the laid swaths and the stooks.
 */

const GOLD = new THREE.Color('#d6a744');
const GOLD_PALE = new THREE.Color('#e7c777');
const OCHRE = new THREE.Color('#a87a2c');
const BUTT = new THREE.Color('#5c3c16');

/** height of the standing wheat above the ground */
export function wheatHeight(x: number, z: number): number {
  return 1.52 + 0.14 * (vnoise(x * 0.45 + 3.1, z * 0.45) - 0.5) + 0.06 * (vnoise(x * 3.3, z * 3.3 + 7) - 0.5);
}

const planOf = (p: THREE.Vector3): P2 => [p.x, p.z];

/**
 * A crop is a mass of stalks that scatters the light the same way wherever it is cut: one
 * normal for the top and the cut faces, so no crease between them shows in the canvas.
 */
function evenLight(geo: THREE.BufferGeometry): void {
  const n = geo.getAttribute('position').count;
  const nor = new Float32Array(n * 3);
  const up = new THREE.Vector3(0.15, 1, 0.35).normalize();
  for (let i = 0; i < n; i++) nor.set([up.x, up.y, up.z], i * 3);
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
}

/** where the painter's ray through (u, v) comes within `h` of the ground: the far edge of a crop of that height */
function crestPoint(a: AtelierContext, u: number, v: number, h: number): THREE.Vector3 {
  const e = a.eye;
  const d = a.pixel(u, v, 1).sub(e);
  const p = new THREE.Vector3();
  for (let t = 1; t < 160; t += 0.1) {
    p.copy(e).addScaledVector(d, t);
    if (p.y - a.ground(p.x, p.z) <= h) break;
  }
  p.y = a.ground(p.x, p.z);
  return p;
}

/** closest point of a closed polygon's boundary */
function closestOnRing(ring: P2[], x: number, z: number): P2 {
  let best = Infinity;
  let out: P2 = [x, z];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
    const px = ax + ex * t;
    const pz = az + ez * t;
    const d = Math.hypot(px - x, pz - z);
    if (d < best) {
      best = d;
      out = [px, pz];
    }
  }
  return out;
}

export interface FieldInfo {
  /** cut edge (plan), from behind-left round to the far right end */
  edge: P2[];
  lane: P2[];
  laneMouth: P2;
  rightCorner: P2;
  crestRight: P2;
}

/**
 * The standing wheat. Its plan is read off the canvas: the foot of every cut
 * face is a traced image line dropped onto the ground through the painter's
 * eye; off the canvas the edge curves round behind the painter's left as in
 * the left-hand study. The painted wheat is carried on the top and the faces.
 */
export function buildField(a: AtelierContext): FieldInfo {
  const g = a.group('standing-wheat');
  const mat = paintOf(a, 'standing-wheat', T.WHEAT, 14.5, '#ffffff');
  const left = T.CUT_LEFT.map(([u, v]) => planOf(a.fromGround(u, v)));
  const mid = T.CUT_MIDDLE.map(([u, v]) => planOf(a.fromGround(u, v)));
  const crestR = planOf(crestPoint(a, T.CREST_RIGHT[0], T.CREST_RIGHT[1], 1.55));
  const R0 = mid[mid.length - 1];
  // off the canvas: the edge swings round behind the painter's left (hidden under the frame's bottom edge)
  const f0 = left[0];
  const off: P2[] = [
    [-12.5, 11.5],
    [-10.4, 8.6],
    [-8.4, 5.6],
    [-6.7, 2.6],
    [-5.3, -0.4],
    [-4.2, -2.9],
    [f0[0] - 0.55, f0[1] + 2.0],
    [f0[0] - 0.15, f0[1] + 0.8],
  ];
  // the lane, cut straight back into the field between the two traced faces
  const Lm = left[left.length - 1];
  const Rm = mid[0];
  const mouth: P2 = [(Lm[0] + Rm[0]) / 2, (Lm[1] + Rm[1]) / 2];
  const ml = Math.hypot(mouth[0], mouth[1]);
  const dir: P2 = [mouth[0] / ml + 0.08, mouth[1] / ml];
  const dl = Math.hypot(dir[0], dir[1]);
  const LANE_LEN = 7.5;
  const LmL: P2 = [Lm[0] + (dir[0] / dl) * LANE_LEN, Lm[1] + (dir[1] / dl) * LANE_LEN];
  const RmL: P2 = [Rm[0] + (dir[0] / dl) * LANE_LEN, Rm[1] + (dir[1] / dl) * LANE_LEN];
  const crestFar: P2 = [crestR[0] + 6, crestR[1] - 34];
  const edge: P2[] = [...off, ...left, LmL, RmL, ...mid, crestR, crestFar];
  const poly: P2[] = [...edge, [-60, -110], [-60, 14]];
  field.poly = poly;
  field.lane = [Lm, LmL, RmL, Rm];

  /* ----- top: a draped grid snapped to the boundary ----- */
  const top = new Builder();
  const col = new THREE.Color();
  const drape = (step: number, x0: number, x1: number, z0: number, z1: number, keep: (x: number, z: number) => boolean) => {
    const nx = Math.ceil((x1 - x0) / step);
    const nz = Math.ceil((z1 - z0) / step);
    const inside = new Uint8Array((nx + 1) * (nz + 1));
    const vx = new Float32Array((nx + 1) * (nz + 1));
    const vz = new Float32Array((nx + 1) * (nz + 1));
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const k = j * (nx + 1) + i;
        const x = x0 + i * step;
        const z = z0 + j * step;
        inside[k] = inWheat(x, z) ? 1 : 0;
        vx[k] = x;
        vz[k] = z;
      }
    }
    // outside corners of boundary cells snap onto the cut edge
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const ks = [j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i];
        const n = ks.reduce((s, k) => s + inside[k], 0);
        if (n === 0 || n === 4) continue;
        for (const k of ks) {
          if (inside[k]) continue;
          const [sx, sz] = closestOnRing(poly, x0 + (k % (nx + 1)) * step, z0 + Math.floor(k / (nx + 1)) * step);
          vx[k] = sx;
          vz[k] = sz;
        }
      }
    }
    const P = (k: number) => {
      const x = vx[k];
      const z = vz[k];
      return new THREE.Vector3(x, a.ground(x, z) + wheatHeight(x, z), z);
    };
    const C = (p: THREE.Vector3) => {
      const n = vnoise(p.x * 1.7, p.z * 1.7);
      return col.copy(GOLD).lerp(GOLD_PALE, 0.35 * n).multiplyScalar(0.88 + 0.2 * vnoise(p.x * 6, p.z * 6)).clone();
    };
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const ks = [j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i];
        const n = ks.reduce((s, k) => s + inside[k], 0);
        if (n === 0) continue;
        const cx = x0 + (i + 0.5) * step;
        const cz = z0 + (j + 0.5) * step;
        if (!keep(cx, cz)) continue;
        const [p0, p1, p2, p3] = ks.map(P);
        // wound so the face looks up (+y): z grows toward the painter
        top.quad(p0, p3, p2, p1, C(p0), C(p3), C(p2), C(p1));
      }
    }
  };
  const near = (x: number, z: number) => Math.hypot(x, z) < 26;
  drape(0.4, -30, 8, -27, 12, near);
  drape(1.25, -60, 30, -100, 14, (x, z) => !near(x, z) && beyondBrow(x, z) < 10);
  const topGeo = top.geometry();
  evenLight(topGeo);
  paintToward(topGeo, a.eye, true);
  addMesh('standing-wheat:top', topGeo, mat, g, true);

  /* ----- cut faces: the wall of stalks along the edge and down the lane ----- */
  const faces = new Builder();
  const rnd = seeded(17);
  const wall = (line: P2[], outwardSign: number) => {
    const pts = resample(line, 0.14);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const ex = bx - ax;
      const ez = bz - az;
      const l = Math.hypot(ex, ez) || 1;
      // outward normal (toward the cut ground)
      const nx = (-ez / l) * outwardSign;
      const nz = (ex / l) * outwardSign;
      const rows = [0, 0.35, 0.72, 1];
      const colA: THREE.Vector3[] = [];
      const colB: THREE.Vector3[] = [];
      for (const [x, z, arr] of [
        [ax, az, colA],
        [bx, bz, colB],
      ] as const) {
        const gy = a.ground(x, z);
        const h = wheatHeight(x, z);
        for (const r of rows) {
          // (the top row tucks just under the top surface: no slit between them to see through)
          const bulge = r === 0 ? -0.02 : r === 1 ? -0.03 : 0.02 * (vnoise(x * 7 + r * 9, z * 7) - 0.3) + 0.03 * r;
          arr.push(new THREE.Vector3(x + nx * bulge, gy - (r === 0 ? 0.1 : 0) + h * r, z + nz * bulge));
        }
      }
      for (let r = 0; r + 1 < rows.length; r++) {
        const s0 = 0.86 + 0.24 * rnd();
        const c0 = BUTT.clone().lerp(OCHRE, rows[r] * 1.6).multiplyScalar(s0);
        const c1 = OCHRE.clone().lerp(GOLD, clamp(rows[r + 1] * 1.3 - 0.3, 0, 1)).multiplyScalar(s0);
        // wound so the face looks outward
        if (outwardSign > 0) faces.quad(colA[r], colB[r], colB[r + 1], colA[r + 1], c0, c0, c1, c1);
        else faces.quad(colA[r], colA[r + 1], colB[r + 1], colB[r], c0, c1, c1, c0);
      }
    }
  };
  // the polygon runs with the field on its left-hand side or right; test once
  const [p0x, p0z] = edge[2];
  const [p1x, p1z] = edge[3];
  const tl = Math.hypot(p1x - p0x, p1z - p0z);
  const sign = inWheat((p0x + p1x) / 2 + (-(p1z - p0z) / tl) * 0.3, (p0z + p1z) / 2 + ((p1x - p0x) / tl) * 0.3) ? -1 : 1;
  wall(edge, sign);
  const facesGeo = faces.geometry();
  evenLight(facesGeo);
  paintToward(facesGeo, a.eye, true);
  addMesh('standing-wheat:cut-faces', facesGeo, mat, g, true);

  /* ----- standing stalks and ears along the edges the walker comes close to ----- */
  wheatFringe(a, edge, sign, g);

  return { edge, lane: field.lane, laneMouth: mouth, rightCorner: R0, crestRight: crestR };
}


/** One tuft of wheat stalks with ears, unit height, vertex coloured. */
function stalkTuft(seed: number, stalks = 7, ears = true): THREE.BufferGeometry {
  const r = seeded(seed);
  const b = new Builder();
  const c = new THREE.Color();
  for (let s = 0; s < stalks; s++) {
    const ang = r() * Math.PI * 2;
    const rad = 0.05 * Math.sqrt(r());
    const x0 = Math.cos(ang) * rad;
    const z0 = Math.sin(ang) * rad;
    const lean = 0.08 + 0.1 * r();
    const la = r() * Math.PI * 2;
    const h = 0.82 + 0.18 * r();
    const tip = new THREE.Vector3(x0 + Math.cos(la) * lean, h, z0 + Math.sin(la) * lean);
    const base = new THREE.Vector3(x0, 0, z0);
    const w = 0.006;
    const side = new THREE.Vector3(-Math.sin(la), 0, Math.cos(la)).multiplyScalar(w);
    const shade = 0.85 + 0.3 * r();
    const cb = c.copy(BUTT).lerp(OCHRE, 0.5).multiplyScalar(shade).clone();
    const ct = c.copy(GOLD).multiplyScalar(shade).clone();
    const mid = base.clone().lerp(tip, 0.82);
    b.quad(base.clone().sub(side), base.clone().add(side), mid.clone().add(side), mid.clone().sub(side), cb, cb, ct, ct);
    b.quad(base.clone().add(side), base.clone().sub(side), mid.clone().sub(side), mid.clone().add(side), cb, cb, ct, ct);
    if (ears) {
      // the ear: a narrow spindle above the stalk, bent over a little
      const e0 = mid;
      const e1 = tip.clone().add(new THREE.Vector3(Math.cos(la) * 0.04, -0.02, Math.sin(la) * 0.04));
      const ew = side.clone().multiplyScalar(3.2);
      const em = e0.clone().lerp(e1, 0.45);
      const ce = c.copy(GOLD_PALE).multiplyScalar(0.8 + 0.25 * r()).clone();
      const up = new THREE.Vector3(0, 0.012, 0);
      for (const sgn of [1, -1]) {
        const o = ew.clone().multiplyScalar(sgn);
        b.tri(e0, em.clone().add(o), em.clone().add(up), ce);
        b.tri(em.clone().add(o), e1, em.clone().add(up), ce);
        b.tri(e0, em.clone().add(up), em.clone().add(o), ce);
        b.tri(em.clone().add(o), em.clone().add(up), e1, ce);
      }
    }
  }
  return b.geometry();
}

interface Placed {
  x: number;
  y: number;
  z: number;
  h: number;
  w: number;
  yaw: number;
  tilt?: number;
  tiltDir?: number;
  shade: number;
}

/** InstancedMesh of a vertex-coloured geometry (kit material, lit). */
export function scatter(a: AtelierContext, name: string, geo: THREE.BufferGeometry, items: Placed[], parent: THREE.Object3D, shadow = false, side: THREE.Side = THREE.DoubleSide): THREE.InstancedMesh | null {
  if (!items.length) return null;
  const mat = vcMaterial(a, side);
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  mesh.name = name;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qt = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const ax = new THREE.Vector3();
  items.forEach((t, i) => {
    q.setFromAxisAngle(up, t.yaw);
    if (t.tilt) {
      ax.set(Math.cos(t.tiltDir ?? 0), 0, Math.sin(t.tiltDir ?? 0));
      qt.setFromAxisAngle(ax, t.tilt);
      q.premultiply(qt);
    }
    m.compose(p.set(t.x, t.y, t.z), q, s.set(t.w, t.h, t.w));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setScalar(t.shade));
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return mesh;
}

/** Real stalks and ears in front of the faces and on the top near every edge the walker can reach, off the canvas. */
function wheatFringe(a: AtelierContext, edge: P2[], sign: number, parent: THREE.Object3D): void {
  const r = seeded(91);
  const tufts: Placed[] = [];
  const flowers: Array<{ p: THREE.Vector3; c: string }> = [];
  const pts = resample(edge, 0.11);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x, z] = pts[i];
    if (Math.hypot(x, z) > 23) continue;
    const [bx, bz] = pts[i + 1];
    const l = Math.hypot(bx - x, bz - z) || 1;
    const nx = (-(bz - z) / l) * sign;
    const nz = ((bx - x) / l) * sign;
    const gy = a.ground(x, z);
    const h = wheatHeight(x, z);
    // skip what the painter sees: there the canvas itself is the wheat
    if (inFrame(a, new THREE.Vector3(x, gy + h, z), 0.015) || inFrame(a, new THREE.Vector3(x, gy + 0.2, z), 0.015)) continue;
    for (let k = 0; k < 3; k++) {
      const off = -0.04 - 0.22 * k * r();
      const px = x + nx * off + (r() - 0.5) * 0.08;
      const pz = z + nz * off + (r() - 0.5) * 0.08;
      tufts.push({ x: px, y: a.ground(px, pz) - 0.02, z: pz, h: h * (0.95 + 0.12 * r()), w: 1.1 + 0.5 * r(), yaw: r() * 6.28, tilt: 0.08 + 0.1 * r(), tiltDir: Math.atan2(nz, nx), shade: 0.85 + 0.25 * r() });
    }
    // ragged top a little way in
    if (r() < 0.6) {
      const off = -0.3 - 0.9 * r();
      const px = x + nx * off;
      const pz = z + nz * off;
      tufts.push({ x: px, y: a.ground(px, pz) + wheatHeight(px, pz) - 0.55, z: pz, h: 0.62 + 0.1 * r(), w: 1.4, yaw: r() * 6.28, shade: 0.9 + 0.2 * r() });
    }
    // poppies and cornflowers at the foot of the standing wheat
    if (r() < 0.07) {
      const off = 0.02 + 0.15 * r();
      const px = x + nx * off;
      const pz = z + nz * off;
      flowers.push({ p: new THREE.Vector3(px, a.ground(px, pz) + 0.35 + 0.35 * r(), pz), c: r() < 0.6 ? '#b8321f' : '#4a6fb0' });
    }
  }
  scatter(a, 'standing-wheat:stalks', stalkTuft(5), tufts, parent, false);
  const fg = new THREE.Group();
  fg.name = 'wheat-edge:flowers';
  parent.add(fg);
  for (const f of flowers) {
    a.limb('flower-stem', [f.p.x, f.p.y - 0.4, f.p.z], [f.p.x, f.p.y, f.p.z], 0.005, 0.004, '#5d6a34', fg);
    a.ellipsoid('flower-head', [f.p.x, f.p.y + 0.015, f.p.z], [0.035, 0.018, 0.035], f.c, fg);
  }
}

/** Stubble over the cut ground the walker crosses, off the canvas (the canvas paints its own). */
export function buildStubble(a: AtelierContext, range: number, avoid: (x: number, z: number) => boolean): void {
  const g = a.group('stubble');
  const r = seeded(23);
  const items: Placed[] = [];
  const straw: Placed[] = [];
  const step = 0.36;
  for (let z = -range; z <= range; z += step) {
    for (let x = -range; x <= range; x += step) {
      const px = x + (r() - 0.5) * step;
      const pz = z + (r() - 0.5) * step;
      if (px * px + pz * pz > range * range) continue;
      if (inWheat(px, pz) || avoid(px, pz)) continue;
      const gy = a.ground(px, pz);
      if (inFrame(a, new THREE.Vector3(px, gy + 0.1, pz), 0.01)) continue;
      // stubble rows: the cut runs in strips
      const row = 0.5 + 0.5 * Math.sin((px * 0.3 - pz * 0.95) * 4.1);
      if (r() > 0.55 + 0.4 * row) continue;
      items.push({ x: px, y: gy - 0.01, z: pz, h: 0.09 + 0.07 * r(), w: 1.6 + r(), yaw: r() * 6.28, shade: 0.78 + 0.3 * r() });
      if (r() < 0.16) straw.push({ x: px, y: gy + 0.005, z: pz, h: 0.25, w: 2.4, yaw: r() * 6.28, tilt: 1.45, tiltDir: r() * 6.28, shade: 0.9 + 0.2 * r() });
    }
  }
  scatter(a, 'stubble:stalks', stalkTuft(8, 6, false), items, g, false);
  scatter(a, 'stubble:fallen-straw', stalkTuft(13, 4, true), straw, g, false);
}

/** A swath: a laid bundle of cut grain on the stubble, ears to one end. */
function swathGeometry(len: number, seed: number): THREE.BufferGeometry {
  const r = seeded(seed);
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const off = (k - 1) * 0.12 + (r() - 0.5) * 0.05;
    const st: Station[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = (t - 0.5) * len;
      const w = 0.1 + 0.06 * Math.sin(t * Math.PI) + (t > 0.8 ? 0.05 : 0);
      st.push({ c: new THREE.Vector3(x, 0.06 + 0.04 * Math.sin(t * Math.PI), off + 0.03 * Math.sin(t * 7 + k)), r: w * 0.55, r2: w });
    }
    parts.push(
      loft(
        st,
        (_p, t, n) => {
          const c = BUTT.clone().lerp(OCHRE, 0.4).lerp(GOLD, t * 0.9).lerp(GOLD_PALE, t > 0.8 ? 0.4 : 0);
          return c.multiplyScalar(0.82 + 0.2 * clamp(n.y, 0, 1));
        },
        8,
      ),
    );
  }
  return merge(parts);
}

export function buildSwaths(a: AtelierContext, spots: Array<[number, number, number]>): void {
  const g = a.group('laid-swaths');
  const geo = swathGeometry(1.15, 3);
  const items: Placed[] = [];
  const r = seeded(71);
  for (const [x, z, yaw] of spots) {
    const p = new THREE.Vector3(x, a.ground(x, z), z);
    if (inWheat(x, z) || inFrame(a, p.clone().setY(p.y + 0.2), 0.01)) continue;
    items.push({ x, y: p.y - 0.02, z, h: 1, w: 1, yaw: yaw + (r() - 0.5) * 0.3, shade: 0.9 + 0.15 * r() });
  }
  const mesh = scatter(a, 'swath', geo, items, g, true, THREE.FrontSide);
  if (mesh) mesh.castShadow = true;
}

/* ------------------------------------------------------------------ stooks */

export interface ShockShape {
  /** centre of the base on the ground */
  base: THREE.Vector3;
  height: number;
  /** radius of the butts on the ground */
  radius: number;
  seed: number;
  /** a lean of the whole stook (radians) toward `leanDir` */
  lean?: number;
  leanDir?: number;
}

/**
 * A stook: eight to eleven sheaves stood butt-out against each other, tied
 * under the ears, crowned with a spray of ears. Vertex coloured, butts dark,
 * ears pale.
 */
export function shockGeometry(s: ShockShape): THREE.BufferGeometry {
  const r = seeded(s.seed);
  const H = s.height;
  const R = s.radius;
  const n = 8 + Math.floor(r() * 4);
  const parts: THREE.BufferGeometry[] = [];
  const lean = s.lean ?? 0;
  const ldx = Math.cos(s.leanDir ?? 0);
  const ldz = Math.sin(s.leanDir ?? 0);
  const at = (rad: number, ang: number, y: number) => {
    const k = (y / H) * lean * H;
    return new THREE.Vector3(Math.cos(ang) * rad + ldx * k, y, Math.sin(ang) * rad + ldz * k);
  };
  const paint = (shade: number) => (_p: THREE.Vector3, t: number, nrm: THREE.Vector3) => {
    const c = BUTT.clone()
      .lerp(OCHRE, clamp(t * 2.2, 0, 1))
      .lerp(GOLD, clamp(t * 1.6 - 0.5, 0, 1))
      .lerp(GOLD_PALE, clamp(t * 2 - 1.5, 0, 1) * 0.7);
    return c.multiplyScalar(shade * (0.85 + 0.2 * clamp(nrm.y * 0.5 + 0.5, 0, 1)));
  };
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.4;
    const rb = R * (0.82 + 0.25 * r());
    const tie = H * (0.6 + 0.05 * r());
    const top = H * (0.86 + 0.08 * r());
    const st: Station[] = [
      { c: at(rb, ang, -0.04), r: 0.1, r2: 0.07 },
      { c: at(rb * 0.72, ang, H * 0.28), r: 0.115, r2: 0.08 },
      { c: at(rb * 0.4, ang, H * 0.5), r: 0.09, r2: 0.07 },
      { c: at(R * 0.16, ang, tie), r: 0.06, r2: 0.05 },
      { c: at(R * 0.26, ang + 0.1, tie + (top - tie) * 0.45), r: 0.085, r2: 0.065 },
      { c: at(R * 0.36, ang + 0.15, top), r: 0.05, r2: 0.045 },
    ];
    parts.push(loft(st, paint(0.85 + 0.3 * r()), 7, (t, a2) => 1 + 0.08 * Math.sin(a2 * 3 + i) * (1 - t)));
  }
  // the crowning sheaf: ears sprayed out over the top
  const crown = 9 + Math.floor(r() * 5);
  const tip = at(0, 0, H * 1.0);
  for (let i = 0; i < crown; i++) {
    const ang = r() * Math.PI * 2;
    const out = 0.12 + 0.12 * r();
    const end = tip.clone().add(new THREE.Vector3(Math.cos(ang) * out * 1.6, (r() - 0.25) * 0.22, Math.sin(ang) * out * 1.6));
    const mid = tip.clone().lerp(end, 0.5).add(new THREE.Vector3(0, 0.05, 0));
    parts.push(loft([{ c: tip.clone().add(new THREE.Vector3(0, -0.12, 0)), r: 0.04 }, { c: mid, r: 0.03 }, { c: end, r: 0.008 }], paint(0.95 + 0.2 * r()), 5));
  }
  // the band
  const band: Station[] = [];
  const tieY = H * 0.62;
  for (let k = 0; k <= 12; k++) {
    const ang = (k / 12) * Math.PI * 2;
    band.push({ c: at(R * 0.2, ang, tieY), r: 0.022 });
  }
  parts.push(loft(band, () => BUTT.clone().lerp(OCHRE, 0.3), 5));
  const geo = merge(parts);
  geo.translate(s.base.x, s.base.y, s.base.z);
  return geo;
}

/** A painted stook: its traced outline gives the base, height and girth; the canvas is carried on its sides. */
export function paintedShock(
  a: AtelierContext,
  name: string,
  ring: Ring,
  opts: { baseV?: number; seed: number; parent?: THREE.Object3D; widen?: number; depth?: number; centerU?: number; halfU?: number; topU?: number },
): { shape: ShockShape; mesh: THREE.Mesh } {
  let u0 = Infinity;
  let u1 = -Infinity;
  let vTop = Infinity;
  let vBot = -Infinity;
  for (const [u, v] of ring) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    vTop = Math.min(vTop, v);
    vBot = Math.max(vBot, v);
  }
  const uTop = opts.topU ?? ring.reduce((b, p) => (p[1] < b[1] ? p : b), ring[0])[0];
  const vb = opts.baseV ?? vBot;
  const uc = opts.centerU ?? (u0 + u1) / 2;
  if (opts.halfU) {
    u0 = uc - opts.halfU;
    u1 = uc + opts.halfU;
  }
  let base: THREE.Vector3;
  if (opts.depth) {
    base = a.pixel(uc, vb, opts.depth);
    base.y = a.ground(base.x, base.z);
  } else base = a.fromGround(uc, vb);
  const d = -base.z;
  const topP = a.pixel(uTop, vTop, d);
  const H = topP.y - base.y;
  const R = ((a.pixel(u1, vb, d).x - a.pixel(u0, vb, d).x) / 2) * (opts.widen ?? 1.0);
  const lean = Math.atan2(topP.x - base.x, H) * 0.9;
  const shape: ShockShape = { base, height: H, radius: R, seed: opts.seed, lean: Math.abs(lean), leanDir: lean >= 0 ? 0 : Math.PI };
  const mat = paintOf(a, name, ring, d - R * 0.6, '#ffffff');
  // a solid core with the traced outline's girth at every row, so the sheaves leave no gap in the canvas
  const core: Station[] = [];
  const vLow = Math.max(vb, vBot) + 0.004;
  for (let v = vLow; v > vTop + 0.004; v -= 0.006) {
    const s = scanRing(ring, Math.min(v, vBot - 0.001));
    if (!s) continue;
    const ul = Math.max(s[0], u0 - 0.002);
    const ur = Math.min(s[1], u1 + 0.002);
    if (ur <= ul) continue;
    const c = a.pixel((ul + ur) / 2, v, d);
    const half = ((a.pixel(ur, v, d).x - a.pixel(ul, v, d).x) / 2) * 1.04;
    if (!core.length) c.y = Math.min(c.y, a.ground(c.x, c.z) - 0.05);
    core.push({ c, r: half, r2: Math.min(half, R) * 0.8 });
  }
  const parts = [shockGeometry(shape)];
  if (core.length > 2) {
    const rc = seeded(opts.seed * 13 + 5);
    parts.push(
      loft(core, (p, t) => OCHRE.clone().lerp(GOLD, 0.2 + 0.5 * t + 0.15 * vnoise(p.x * 30 + rc(), p.y * 6)), 16, (t, ang) => 1 + 0.05 * Math.sin(ang * 9 + t * 13)),
    );
  }
  const geo = merge(parts);
  paintToward(geo, a.eye, true);
  const mesh = addMesh(name, geo, mat, opts.parent ?? a.scene, true);
  mesh.userData.shock = shape;
  a.block(base.x, base.z, R * 0.7);
  return { shape, mesh };
}

/** A modelled stook off the canvas. */
export function shock(a: AtelierContext, name: string, x: number, z: number, height: number, radius: number, seed: number, parent?: THREE.Object3D): THREE.Mesh {
  const base = new THREE.Vector3(x, a.ground(x, z), z);
  const r = seeded(seed * 7 + 1);
  const geo = shockGeometry({ base, height, radius, seed, lean: (r() - 0.5) * 0.08, leanDir: r() * 6.28 });
  const mesh = addMesh(name, geo, vcMaterial(a), parent ?? a.scene, true);
  a.block(x, z, radius * 0.7);
  return mesh;
}

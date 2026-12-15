import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import * as T from './traces';
import { addMesh, clamp, insideRing, loft, merge, paintOf, paintToward, seeded, tone, vcMaterial, type Ring, type Station } from './util';

/**
 * The midday meal under the pear tree.
 *
 * The sleeper lies on the ground, so he is not a standing relief: his traced
 * outline is draped over the stubble along the painter's rays, every point of
 * the canvas lifted onto a body of its own height (head and chest propped on
 * the roots, the legs low), so he lies where he lies and his paint stays where
 * it was. The eight seated eaters are cloth reliefs at the depth where each
 * group meets the ground. Each has a thin sheet, and behind it a sculpted back
 * at true size (neck, ears, shoulders, sleeves, seat, hair or hat) that stands
 * just beyond the sheet's back face, so nothing reaches the painted plane.
 */

const edgeDist = (ring: Ring, aspect: number, u: number, v: number): number => {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] * aspect;
    const ay = ring[j][1];
    const bx = ring[i][0] * aspect;
    const by = ring[i][1];
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? clamp(((u * aspect - ax) * ex + (v - ay) * ey) / l2, 0, 1) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - u * aspect, ay + ey * t - v));
  }
  return best;
};

const closestOn = (ring: Ring, aspect: number, u: number, v: number): [number, number] => {
  let best = Infinity;
  let out: [number, number] = [u, v];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const ax = ring[j][0] * aspect;
    const ay = ring[j][1];
    const bx = ring[i][0] * aspect;
    const by = ring[i][1];
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? clamp(((u * aspect - ax) * ex + (v - ay) * ey) / l2, 0, 1) : 0;
    const px = ax + ex * t;
    const py = ay + ey * t;
    const d = Math.hypot(px - u * aspect, py - v);
    if (d < best) {
      best = d;
      out = [px / aspect, py];
    }
  }
  return out;
};

/** Point on the painter's ray through (u, v) where it meets the ground raised by `lift` metres. */
export function rayOnto(a: AtelierContext, u: number, v: number, lift: number): THREE.Vector3 {
  let lo = 0.5;
  let hi = 60;
  const p = new THREE.Vector3();
  for (let i = 0; i < 40; i++) {
    const m = (lo + hi) / 2;
    p.copy(a.pixel(u, v, m));
    if (p.y - (a.ground(p.x, p.z) + lift) > 0) lo = m;
    else hi = m;
  }
  return a.pixel(u, v, hi);
}

/**
 * A painted object lying on the ground: the outline draped along the rays,
 * each point lifted by `lift(u, v, edgeMetres)`. Returns the mesh group and the
 * surface point for any (u, v) inside.
 */
export function drapedRelief(a: AtelierContext, name: string, ring: Ring, depthHint: number, lift: (u: number, v: number, edge: number) => number): { group: THREE.Group; at: (u: number, v: number) => THREE.Vector3 } {
  const group = a.group(name);
  const mat = paintOf(a, name, ring, depthHint, '#ffffff');
  const aspect = a.size.aspect;
  let u0 = 1;
  let u1 = 0;
  let v0 = 1;
  let v1 = 0;
  for (const [u, v] of ring) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const step = 0.0032;
  const nu = Math.ceil((u1 - u0) / step) + 2;
  const nv = Math.ceil((v1 - v0) / (step * aspect)) + 2;
  const mPerUv = 2 * Math.tan((46 * Math.PI) / 360) * depthHint;
  const at = (u: number, v: number) => {
    const inside = insideRing(ring, u, v);
    const e = inside ? edgeDist(ring, aspect, u, v) * mPerUv : 0;
    return rayOnto(a, u, v, inside ? lift(u, v, e) : 0.005);
  };
  const verts: THREE.Vector3[] = [];
  const inside: boolean[] = [];
  const U: number[] = [];
  const V: number[] = [];
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const u = u0 - step + i * step;
      const v = v0 - step * aspect + j * step * aspect;
      inside.push(insideRing(ring, u, v));
      U.push(u);
      V.push(v);
    }
  }
  const idx = (i: number, j: number) => j * nu + i;
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const k = idx(i, j);
      let u = U[k];
      let v = V[k];
      if (!inside[k]) [u, v] = closestOn(ring, aspect, u, v);
      verts.push(at(u, v));
    }
  }
  const pos: number[] = [];
  const col: number[] = [];
  for (let j = 0; j + 1 < nv; j++) {
    for (let i = 0; i + 1 < nu; i++) {
      const ks = [idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)];
      if (!ks.some((k) => inside[k])) continue;
      const [p0, p1, p2, p3] = ks.map((k) => verts[k]);
      for (const p of [p0, p1, p2, p0, p2, p3]) {
        pos.push(p.x, p.y, p.z);
        col.push(1, 1, 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  // the surface must look up toward the sky and the painter
  const n = geo.getAttribute('normal');
  let up = 0;
  for (let i = 0; i < n.count; i++) up += n.getY(i);
  if (up < 0) {
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 3) {
      const x = p.getX(i + 1);
      const y = p.getY(i + 1);
      const z = p.getZ(i + 1);
      p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
      p.setXYZ(i + 2, x, y, z);
    }
    geo.computeVertexNormals();
  }
  paintToward(geo, a.eye, true);
  addMesh(`${name}:body`, geo, mat, group, true);
  return { group, at };
}

/**
 * Shrinks an object about a pivot until the painter sees it only inside the covering outlines.
 * Each step is 7%, so `tries` bounds how far it may shrink (3 steps keep it at 80% or more).
 */
export function fitInside(a: AtelierContext, obj: THREE.Object3D, pivot: THREE.Vector3, cover: Ring[], tries = 16): number {
  const outside = () => {
    obj.updateWorldMatrix(true, true);
    const p = new THREE.Vector3();
    let n = 0;
    let out = 0;
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const pos = m.geometry.getAttribute('position');
      const st = Math.max(1, Math.floor(pos.count / 160));
      for (let i = 0; i < pos.count; i += st) {
        p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const q = a.project(p);
        n++;
        if (q && q.u >= 0 && q.u <= 1 && q.v >= 0 && q.v <= 1 && !cover.some((r) => insideRing(r, q.u, q.v))) out++;
      }
    });
    return n ? out / n : 0;
  };
  let e = outside();
  for (let i = 0; i < tries && e > 0; i++) {
    obj.position.sub(pivot).multiplyScalar(0.93).add(pivot);
    obj.scale.multiplyScalar(0.93);
    e = outside();
  }
  return e;
}

interface Eater {
  /** head (u, v), head radius (m) */
  head: [number, number, number];
  /** torso (u, v) at the shoulders, half-width (m) */
  body: [number, number, number];
  dress: string;
  hat?: 'black' | 'straw' | 'cap' | 'white';
}

interface Group {
  name: string;
  ring: Ring;
  /** ground contact (u, v) that sets the relief's depth */
  foot: [number, number];
  /** total front-to-back thickness of the painted sheet (m) */
  thickness: number;
  color: string;
  eaters: Eater[];
}

const GROUPS: Group[] = [
  {
    name: 'meal:back-left',
    ring: T.MEAL_BACK_L,
    foot: [0.72, 0.818],
    thickness: 0.2,
    color: '#5a4636',
    eaters: [
      { head: [0.677, 0.765, 0.1], body: [0.68, 0.8, 0.2], dress: '#36332e', hat: 'black' },
      { head: [0.716, 0.73, 0.1], body: [0.72, 0.77, 0.2], dress: '#8a3a2a' },
      { head: [0.755, 0.735, 0.1], body: [0.765, 0.775, 0.22], dress: '#4a4842', hat: 'white' },
    ],
  },
  {
    name: 'meal:bread-cutter',
    ring: T.MEAL_CUTTER,
    foot: [0.69, 0.948],
    thickness: 0.18,
    color: '#6e6a62',
    eaters: [{ head: [0.697, 0.818, 0.1], body: [0.7, 0.86, 0.21], dress: '#7a7670', hat: 'cap' }],
  },
  {
    name: 'meal:straw-hat-woman',
    ring: T.MEAL_WOMAN,
    foot: [0.785, 0.935],
    thickness: 0.2,
    color: '#b8a27a',
    eaters: [{ head: [0.772, 0.812, 0.1], body: [0.775, 0.85, 0.23], dress: '#c9b07a', hat: 'straw' }],
  },
  {
    name: 'meal:back-right',
    ring: T.MEAL_BACK_R,
    foot: [0.86, 0.85],
    thickness: 0.2,
    color: '#4f5a5e',
    eaters: [
      { head: [0.821, 0.755, 0.1], body: [0.82, 0.795, 0.21], dress: '#6b6a62' },
      { head: [0.876, 0.778, 0.1], body: [0.88, 0.82, 0.22], dress: '#456c80', hat: 'black' },
    ],
  },
  {
    name: 'meal:boy',
    ring: T.MEAL_BOY,
    foot: [0.858, 0.962],
    thickness: 0.16,
    color: '#8c8a82',
    eaters: [{ head: [0.843, 0.83, 0.09], body: [0.848, 0.865, 0.18], dress: '#7c7c76' }],
  },
];

export interface Party {
  sleeper: THREE.Group;
  sleeperPoint: THREE.Vector3;
  /** each group's relief, its depth, and a walk target standing behind it */
  groups: Record<string, { group: THREE.Group; depth: number; target: THREE.Vector3 }>;
}

export function buildParty(a: AtelierContext, trunkDepth: number): Party {
  /* ----- the sleeper, draped on the stubble, head on the roots ----- */
  const lift = (u: number, v: number, e: number) => {
    // head and chest propped up against the trunk, the arm and legs low on the ground
    const chest = clamp(((u - 0.55) / 0.07) * 1, 0, 1) * clamp((0.9 - v) / 0.06, 0, 1);
    const head = clamp((u - 0.6) / 0.025, 0, 1) * clamp((0.85 - v) / 0.03, 0, 1);
    const hmax = 0.13 + 0.2 * chest + 0.2 * head;
    return hmax * Math.sqrt(clamp(e / 0.09, 0, 1)) + 0.01;
  };
  const sl = drapedRelief(a, 'meal:sleeper', T.SLEEPER, trunkDepth - 1.2, lift);
  const sleeperPoint = sl.at(0.592857, 0.870235);

  /* ----- seated eaters ----- */
  const groups: Party['groups'] = {};
  const r = seeded(9);
  for (const G of GROUPS) {
    const foot = a.fromGround(G.foot[0], G.foot[1]);
    let depth = -foot.z;
    if (G.name === 'meal:back-left') depth = Math.min(depth, trunkDepth - 0.45);
    const g = a.relief({ name: G.name, outline: G.ring, depth, thickness: G.thickness, color: G.color, shape: 'cloth', relief: 0.35 });
    // the sheet's back face lies 0.65 of its thickness behind the painted plane; the backs stand just beyond it
    const dBack = depth + G.thickness * 0.65 + 0.04;
    let mu = 0;
    let mv = 0;
    for (const E of G.eaters) {
      sculptBack(a, g, G.name, E, dBack, G.ring, r);
      mu += E.body[0] / G.eaters.length;
      mv += E.body[1] / G.eaters.length;
    }
    // walk target: 1.2 m behind the sheet, on the ray through the group's mean shoulder line, on the ground
    const target = a.pixel(mu, mv, dBack + 1.2);
    target.y = a.ground(target.x, target.z);
    groups[G.name] = { group: g, depth, target };
  }

  return { sleeper: sl.group, sleeperPoint, groups };
}

/**
 * A seated eater's back at true size: torso and seat, shoulders and sleeves,
 * neck, ears, head with hair (or a white bonnet), and the hat when there is one.
 * Every part lies at or beyond `dBack`, so none pokes through the painted sheet.
 */
function sculptBack(a: AtelierContext, g: THREE.Group, name: string, E: Eater, dBack: number, ring: Ring, r: () => number): void {
  const back = new THREE.Group();
  back.name = `${name}:back`;
  g.add(back);
  const hw = E.body[2];
  const hr = E.head[2];
  const dT = dBack + 0.16; // torso centre, its front face just clear of dBack
  const hc = a.pixel(E.head[0], E.head[1], dT - 0.01);
  const bc = a.pixel(E.body[0], E.body[1], dT);
  // horizontal directions: away from the painter (the back faces this way) and across the body
  const away = new THREE.Vector3(bc.x - a.eye.x, 0, bc.z - a.eye.z).normalize();
  const side = new THREE.Vector3(-away.z, 0, away.x);
  const ground = a.ground(bc.x, bc.z);
  const top = bc.y - 0.04;
  const seat = ground + clamp((bc.y - ground) * 0.42, 0.34, 0.6);
  const ph = r() * 6;
  const fold = (_t: number, ang: number) => 1 + 0.03 * Math.sin(ang * 5 + ph);
  const dress = tone(E.dress, 0.16, r() * 9);
  const skin = tone('#a9765a', 0.1, r() * 9);
  const hairs = ['#2e2219', '#4a3322', '#6b4a2e', '#8a8377'];
  const hair = tone(hairs[Math.floor(r() * hairs.length)], 0.3, r() * 9);
  const white = tone('#e4dfd2', 0.12, 3);
  const parts: THREE.BufferGeometry[] = [];

  // torso from the seat to the shoulders; a vertical loft takes r along the depth and r2 across the body
  const at = (k: number, dep: number, wid: number): Station => ({ c: new THREE.Vector3(bc.x, seat + (top - seat) * k, bc.z), r: dep, r2: wid });
  parts.push(loft([at(0, 0.13, hw * 0.82), at(0.35, 0.14, hw * 0.95), at(0.7, 0.14, hw), at(1, 0.11, hw * 0.9)], dress, 16, fold));

  // seated hips on the bench
  const hips = new THREE.SphereGeometry(1, 14, 10);
  hips.scale(hw * 0.95, 0.12, 0.15);
  hips.translate(bc.x, seat + 0.06, bc.z);
  parts.push(colourise(hips, dress));

  // shoulders and the upper sleeves, elbows bent toward the table
  for (const s of [-1, 1]) {
    const sh = new THREE.Vector3(bc.x + side.x * s * hw * 0.8, top - 0.05, bc.z + side.z * s * hw * 0.8);
    const shoulder = new THREE.SphereGeometry(1, 12, 9);
    shoulder.scale(0.09, 0.085, 0.09);
    shoulder.translate(sh.x, sh.y, sh.z);
    parts.push(colourise(shoulder, dress));
    const el = new THREE.Vector3(sh.x + side.x * s * 0.05 - away.x * 0.07, seat + 0.3, sh.z + side.z * s * 0.05 - away.z * 0.07);
    const mid = sh.clone().lerp(el, 0.5);
    parts.push(
      loft(
        [
          { c: sh, r: 0.075, r2: 0.075 },
          { c: mid, r: 0.068, r2: 0.068 },
          { c: el, r: 0.058, r2: 0.058 },
        ],
        dress,
        10,
        fold,
      ),
    );
  }

  // neck, joined into the shoulders and the head
  const neckBase = new THREE.Vector3(bc.x, top - 0.03, bc.z);
  const neckTop = new THREE.Vector3(hc.x, hc.y - hr * 0.8, hc.z);
  parts.push(
    loft(
      [
        { c: neckBase, r: 0.05, r2: 0.055 },
        { c: neckTop, r: 0.045, r2: 0.05 },
      ],
      skin,
      10,
    ),
  );

  // ears on the sides of the head
  for (const s of [-1, 1]) {
    const ear = new THREE.SphereGeometry(1, 8, 6);
    ear.scale(hr * 0.16, hr * 0.3, hr * 0.12);
    ear.translate(hc.x + side.x * s * hr * 0.92, hc.y - hr * 0.05, hc.z + side.z * s * hr * 0.92);
    parts.push(colourise(ear, skin));
  }

  // head: hair over the back half, skin at the sides; a white bonnet when the sitter wears one
  const head = new THREE.SphereGeometry(1, 18, 14);
  head.scale(hr * 0.92, hr * 1.05, hr * 0.95);
  head.translate(hc.x, hc.y, hc.z);
  const headPaint = (p: THREE.Vector3, t: number, n: THREE.Vector3) => {
    if (E.hat === 'white') return white(p, t, n);
    return n.dot(away) > -0.2 || n.y > 0.6 ? hair(p, t, n) : skin(p, t, n);
  };
  parts.push(colourise(head, headPaint));
  if (!E.hat) {
    // a loose volume of hair behind the skull
    const mass = new THREE.SphereGeometry(1, 16, 12);
    mass.scale(hr * 0.98, hr * 0.92, hr * 0.9);
    mass.translate(hc.x + away.x * hr * 0.28, hc.y + hr * 0.16, hc.z + away.z * hr * 0.28);
    parts.push(colourise(mass, hair));
  }

  if (E.hat === 'black' || E.hat === 'straw') {
    const band = tone(E.hat === 'black' ? '#23201d' : '#c9a764', 0.12, r() * 9);
    const crown = new THREE.CylinderGeometry(hr * 0.95, hr * 0.97, hr * 0.56, 18);
    crown.translate(hc.x, hc.y + hr * 0.78, hc.z);
    parts.push(colourise(crown, band));
    const dome = new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(hr * 0.95, hr * 0.14, hr * 0.95);
    dome.translate(hc.x, hc.y + hr * 1.06, hc.z);
    parts.push(colourise(dome, band));
    // brim meets the crown at its base, with a rolled edge
    const brim = new THREE.CylinderGeometry(hr * 2.1, hr * 2.1, 0.025, 20);
    brim.translate(hc.x, hc.y + hr * 0.5, hc.z);
    parts.push(colourise(brim, band));
    const roll = new THREE.TorusGeometry(hr * 2.08, hr * 0.14, 6, 24);
    roll.rotateX(Math.PI / 2);
    roll.translate(hc.x, hc.y + hr * 0.5, hc.z);
    parts.push(colourise(roll, band));
  } else if (E.hat === 'cap') {
    const cap = new THREE.SphereGeometry(1, 14, 8);
    cap.scale(hr * 1.0, hr * 0.55, hr * 1.0);
    cap.translate(hc.x, hc.y + hr * 0.4, hc.z);
    parts.push(colourise(cap, tone('#8b8780', 0.12, 6)));
  }

  addMesh(`${name}:sculpted-back`, merge(parts), vcMaterial(a), back, true);
  // the outline check is a safety net only: at most ~20% shrink, and none if every part already fits
  fitInside(a, back, bc, [ring], 3);
}

function colourise(g: THREE.BufferGeometry, paint: ReturnType<typeof tone>): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const c = paint(p.fromBufferAttribute(pos, i), 0, n.fromBufferAttribute(nor, i));
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

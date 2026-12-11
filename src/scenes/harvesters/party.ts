import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import * as T from './traces';
import { addMesh, clamp, insideRing, merge, paintOf, paintToward, seeded, tone, vcMaterial, type Ring } from './util';

/**
 * The midday meal under the pear tree.
 *
 * The sleeper lies on the ground, so he is not a standing relief: his traced
 * outline is draped over the stubble along the painter's rays, every point of
 * the canvas lifted onto a body of its own height (head and chest propped on
 * the roots, the legs low), so he lies where he lies and his paint stays where
 * it was. The eight seated eaters are cloth reliefs at the depth where each
 * group meets the ground, each with sculpted backs (shoulders, heads, hats)
 * behind the painted fronts, kept inside their outlines so the painter never
 * sees them.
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

/** Shrinks an object about a pivot until the painter sees it only inside the covering outlines. */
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
  thickness: number;
  color: string;
  eaters: Eater[];
}

const GROUPS: Group[] = [
  {
    name: 'meal:back-left',
    ring: T.MEAL_BACK_L,
    foot: [0.72, 0.818],
    thickness: 0.55,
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
    thickness: 0.5,
    color: '#6e6a62',
    eaters: [{ head: [0.697, 0.818, 0.1], body: [0.7, 0.86, 0.21], dress: '#7a7670', hat: 'cap' }],
  },
  {
    name: 'meal:straw-hat-woman',
    ring: T.MEAL_WOMAN,
    foot: [0.785, 0.935],
    thickness: 0.55,
    color: '#b8a27a',
    eaters: [{ head: [0.772, 0.812, 0.1], body: [0.775, 0.85, 0.23], dress: '#c9b07a', hat: 'straw' }],
  },
  {
    name: 'meal:back-right',
    ring: T.MEAL_BACK_R,
    foot: [0.86, 0.85],
    thickness: 0.55,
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
    thickness: 0.42,
    color: '#8c8a82',
    eaters: [{ head: [0.843, 0.83, 0.09], body: [0.848, 0.865, 0.18], dress: '#7c7c76' }],
  },
];

export interface Party {
  sleeper: THREE.Group;
  sleeperPoint: THREE.Vector3;
  groups: Record<string, { group: THREE.Group; depth: number }>;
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
    groups[G.name] = { group: g, depth };
    // sculpted backs behind the painted fronts
    for (const E of G.eaters) {
      const back = new THREE.Group();
      back.name = `${G.name}:back`;
      g.add(back);
      const parts: THREE.BufferGeometry[] = [];
      const hd = depth + G.thickness * 0.35 + 0.05;
      const hc = a.pixel(E.head[0], E.head[1], hd);
      const bc = a.pixel(E.body[0], E.body[1], hd + 0.04);
      const dress = tone(E.dress, 0.14, r() * 9);
      // shoulders and back: an ellipsoid stretched down to the seat
      const ground = a.ground(bc.x, bc.z);
      const torso = new THREE.SphereGeometry(1, 16, 12);
      torso.scale(E.body[2], Math.max(0.2, (bc.y - ground) * 0.75), E.body[2] * 0.7);
      torso.translate(bc.x, ground + (bc.y - ground) * 0.6, bc.z - 0.06);
      parts.push(colourise(torso, dress));
      const head = new THREE.SphereGeometry(1, 14, 10);
      head.scale(E.head[2] * 0.9, E.head[2] * 1.05, E.head[2] * 0.95);
      head.translate(hc.x, hc.y, hc.z - 0.03);
      parts.push(colourise(head, tone(E.hat === 'white' ? '#e4dfd2' : '#4b3626', 0.12, 3)));
      if (E.hat === 'black' || E.hat === 'straw') {
        const brim = new THREE.CylinderGeometry(E.head[2] * 2.1, E.head[2] * 2.2, 0.025, 18);
        brim.translate(hc.x, hc.y + E.head[2] * 0.55, hc.z - 0.03);
        parts.push(colourise(brim, tone(E.hat === 'black' ? '#23201d' : '#c9a764', 0.12, 4)));
        const crown = new THREE.SphereGeometry(1, 12, 8);
        crown.scale(E.head[2] * 0.95, E.head[2] * 0.55, E.head[2] * 0.95);
        crown.translate(hc.x, hc.y + E.head[2] * 0.6, hc.z - 0.03);
        parts.push(colourise(crown, tone(E.hat === 'black' ? '#23201d' : '#c9a764', 0.12, 5)));
      } else if (E.hat === 'cap') {
        const cap = new THREE.SphereGeometry(1, 12, 8);
        cap.scale(E.head[2], E.head[2] * 0.6, E.head[2]);
        cap.translate(hc.x, hc.y + E.head[2] * 0.4, hc.z - 0.03);
        parts.push(colourise(cap, tone('#8b8780', 0.12, 6)));
      }
      addMesh(`${G.name}:sculpted-back`, merge(parts), vcMaterial(a), back, true);
      fitInside(a, back, bc, [G.ring]);
    }
  }

  return { sleeper: sl.group, sleeperPoint, groups };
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

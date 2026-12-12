import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Painting } from './paint';
import { SRC, TABLE } from './plan';
import { RIGHT_ARM, type PX } from './traces';

/**
 * Her right hand on the gueridon.
 *
 * Sargent painted it small and turned: the forearm comes straight down from the twisted elbow,
 * the wrist bends back over the tabletop and the hand lies palm down with its fingers pointing away
 * from him, splayed and arched, pressing on the mahogany (the warm stroke beside the wrist is their
 * shadowed side, the pale mark under it the heel and thumb). Seen from his eye, at 4.4 m and ten
 * degrees above, the whole hand covers some 60 x 60 source pixels; walked up to along the table it
 * has to be a hand: a wrist, the palm's thenar mass, a thumb and four slender fingers with knuckles
 * and nails, each fingertip seated on the top.
 *
 * The forearm is carved from the traced contour down to the wrist (cut below), the hand is built
 * here in the world. Its fingertips are solved so the pad of each touches the top's plane exactly;
 * the hand keeps the arm's painted id, so wherever it lies on his rays through the painted hand
 * and faced him it carries his paint (gaps between the fingers show the wall behind them).
 */

/** the traced arm cut across the wrist: the carved forearm ends here, inside the modelled hand */
export const RIGHT_FOREARM: PX[] = (() => {
  const out: PX[] = [];
  let cut = false;
  for (const p of RIGHT_ARM) {
    if (p[1] <= 862) out.push(p);
    else if (!cut) {
      out.push([197, 876], [221, 881], [249, 876]);
      cut = true;
    }
  }
  return out;
})();

/** source row at which the hand begins (the wrist's centre) */
const WRIST_ROW = 866;
const WRIST_X = 220;
/** fingertip pad radius, m */
const TIP_R = 0.0066;

interface Finger {
  name: string;
  /** across the knuckles from the hand's axis toward the thumb, m */
  side: number;
  /** knuckle forward of the line, m */
  ahead: number;
  /** splay about the vertical, degrees (toward the thumb positive) */
  splay: number;
  /** phalanx lengths, m */
  len: [number, number, number];
  /** radius at the knuckle, m */
  r: number;
}

const FINGERS: Finger[] = [
  { name: 'index', side: 0.025, ahead: 0.004, splay: 9, len: [0.04, 0.024, 0.019], r: 0.0088 },
  { name: 'middle', side: 0.008, ahead: 0.007, splay: 1, len: [0.044, 0.027, 0.02], r: 0.0091 },
  { name: 'ring', side: -0.009, ahead: 0.003, splay: -7, len: [0.041, 0.025, 0.019], r: 0.0085 },
  { name: 'little', side: -0.025, ahead: -0.006, splay: -15, len: [0.032, 0.02, 0.017], r: 0.0074 },
];

export interface RightHand {
  group: THREE.Group;
  meshes: THREE.Mesh[];
  /** lowest point of each fingertip and of the thumb above the tabletop, m (0: seated) */
  seat: Record<string, number>;
}

/**
 * @param mid the carved arm's mid-depth by image row (v), so the wrist sits in the forearm's end
 */
export function buildRightHand(a: AtelierContext, paint: Painting, id: number, skin: number, mid: (v: number) => number, parent: THREE.Object3D): RightHand {
  const group = new THREE.Group();
  group.name = 'madame-x:right-hand';
  parent.add(group);
  const Y = new THREE.Vector3(0, 1, 0);
  const at = (x: number, y: number) => a.pixel(x / SRC.w, y / SRC.h, mid(y / SRC.h));
  const top = TABLE.top;

  // the wrist inside the forearm's end, and the hand's axis: palm down, fingers away from the painter
  const wristUp = at(WRIST_X - 1, WRIST_ROW - 18);
  const wrist = at(WRIST_X, WRIST_ROW);
  const along = new THREE.Vector3(Math.sin(0.06), 0, -Math.cos(0.06)).normalize();
  const thumbSide = new THREE.Vector3().crossVectors(Y, along).normalize();
  const knuckles = wrist.clone().addScaledVector(along, 0.075).addScaledVector(Y, -0.046);

  const skinMat = paint.material(id, { fill: skin, facing: [0.12, 0.3], inset: 2 });
  const nailMat = paint.material(id, { fill: skin, facing: [0.12, 0.3], inset: 2, gloss: 1 });
  const meshes: THREE.Mesh[] = [];
  const seat: Record<string, number> = {};
  const add = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh => {
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.name = `madame-x:hand-${name}`;
    m.castShadow = true;
    group.add(m);
    meshes.push(m);
    return m;
  };

  /* ----- wrist and palm: a loft from inside the forearm to the knuckles, the thenar on the thumb side ----- */
  {
    const heel = wrist.clone().addScaledVector(along, 0.03).addScaledVector(Y, -0.026).addScaledVector(thumbSide, 0.003);
    const palmMid = wrist.clone().addScaledVector(along, 0.052).addScaledVector(Y, -0.038);
    const centres = [wristUp, wrist, heel, palmMid, knuckles.clone().addScaledVector(along, 0.004)];
    // half widths across the hand and half thicknesses, and the thenar's swell toward the thumb
    const w = [0.024, 0.026, 0.032, 0.037, 0.038];
    const h = [0.019, 0.017, 0.016, 0.013, 0.011];
    const thenar = [0, 0.004, 0.011, 0.006, 0];
    add('palm', loft(centres, thumbSide, (i, t) => {
      const c = Math.cos(t);
      const s = Math.sin(t);
      // superellipse a little squarer than an ellipse, the back of the hand gently arched, the
      // thenar swelling on the palm's thumb side
      const k = (v: number) => Math.sign(v) * Math.abs(v) ** 0.8;
      const sw = w[i] * k(c) + (c > 0 && s < 0 ? thenar[i] * c * -s : 0);
      const sh = h[i] * k(s) + (s > 0 ? 0.002 * (1 - c * c) : 0);
      return [sw, sh];
    }, 28, 6, true), skinMat);
  }

  /* ----- fingers: knuckle, two arched joints, the pad on the tabletop ----- */
  for (const f of FINGERS) {
    const base = knuckles.clone().addScaledVector(thumbSide, f.side).addScaledVector(along, f.ahead).addScaledVector(Y, 0.002 - Math.abs(f.side) * 0.08);
    const dir = along.clone().applyAxisAngle(Y, (f.splay * Math.PI) / 180);
    // the three phalanges bend down progressively (each joint flexed further); one angle offset is
    // solved so the pad's centre sits one tip radius above the top
    const joints = (t: number): THREE.Vector3[] => {
      const pts = [base.clone()];
      const ang = [t, t + 0.5, t + 0.86];
      let p = base.clone();
      for (let k = 0; k < 3; k++) {
        p = p.clone().addScaledVector(dir, f.len[k] * Math.cos(ang[k])).addScaledVector(Y, -f.len[k] * Math.sin(ang[k]));
        pts.push(p);
      }
      return pts;
    };
    let lo = -0.4;
    let hi = 1.0;
    for (let k = 0; k < 40; k++) {
      const t = (lo + hi) / 2;
      if (joints(t)[3].y > top + TIP_R) lo = t;
      else hi = t;
    }
    const pts = joints((lo + hi) / 2);
    const total = f.len[0] + f.len[1] + f.len[2];
    const knuckleAt = [0, f.len[0] / total, (f.len[0] + f.len[1]) / total];
    const geo = tube(pts, thumbSide, (s) => {
      // knuckle bulges at the two joints, slender between, tapering to the pad
      const bump = (c: number, wdt: number, amp: number) => amp * Math.exp(-(((s - c) / wdt) ** 2));
      const taper = f.r + (TIP_R - f.r) * Math.min(1, s / 0.92);
      return taper * (1 + bump(knuckleAt[1], 0.05, 0.13) + bump(knuckleAt[2], 0.04, 0.09) - 0.06 * Math.sin(Math.PI * s));
    }, TIP_R);
    add(f.name, geo, skinMat);
    seat[f.name] = minY(geo) - top;
    addNail(f.name, pts[2], pts[3], thumbSide, TIP_R, nailMat, add);
  }

  /* ----- thumb: from the thenar, down and toward the painter, its pad on the top beside the heel ----- */
  {
    const cmc = wrist.clone().addScaledVector(thumbSide, 0.021).addScaledVector(along, 0.024).addScaledVector(Y, -0.026);
    // its tip where the pale mark under the wrist meets the mahogany, on the top's plane
    const ray = a.pixel(214 / SRC.w, 921 / SRC.h, 1).sub(a.eye).normalize();
    const thumbUp = thumbSide.clone().negate().add(Y).normalize();
    const build = (lift: number) => {
      const tTop = (top + 0.0074 + lift - a.eye.y) / ray.y;
      const tip = a.eye.clone().addScaledVector(ray, tTop);
      const span = tip.clone().sub(cmc);
      const mcp = cmc.clone().addScaledVector(span, 0.42).addScaledVector(thumbSide, 0.007).addScaledVector(Y, 0.007);
      const ip = cmc.clone().addScaledVector(span, 0.74).addScaledVector(thumbSide, 0.003).addScaledVector(Y, 0.005);
      const geo = tube([cmc, mcp, ip, tip], thumbUp, (s) => {
        const bump = (c: number, wdt: number, amp: number) => amp * Math.exp(-(((s - c) / wdt) ** 2));
        return 0.0118 + (0.0074 - 0.0118) * s + bump(0.42, 0.06, 0.0012) + bump(0.74, 0.05, 0.0009);
      }, 0.0074);
      return { geo, ip, tip };
    };
    // the pad's lowest point is on the tube's flank, not under the tip's centre: lift by what dips
    let thumb = build(0);
    const dip = top - minY(thumb.geo);
    if (dip > 0) {
      thumb.geo.dispose();
      thumb = build(dip + 0.00005);
    }
    add('thumb', thumb.geo, skinMat);
    seat.thumb = minY(thumb.geo) - top;
    addNail('thumb', thumb.ip, thumb.tip, thumbUp, 0.0074, nailMat, add);
  }

  // she stands clear of the table's centre; the hand must lie within its rim
  const c = new THREE.Vector2(TABLE.x, TABLE.z);
  for (const m of meshes) {
    const p = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 7) {
      if (c.distanceTo(new THREE.Vector2(p.getX(i), p.getZ(i))) > TABLE.r - 0.005 && p.getY(i) < top + 0.02) {
        console.warn(`madame-x: ${m.name} reaches past the table's rim`);
        break;
      }
    }
  }
  return { group, meshes, seat };
}

/** the nail on the back of the last phalanx, set into the skin so it never floats */
function addNail(
  name: string,
  from: THREE.Vector3,
  to: THREE.Vector3,
  side: THREE.Vector3,
  r: number,
  mat: THREE.Material,
  add: (name: string, geo: THREE.BufferGeometry, mat: THREE.Material) => THREE.Mesh,
): void {
  const T = to.clone().sub(from).normalize();
  const S = side.clone().addScaledVector(T, -side.dot(T)).normalize();
  const U = new THREE.Vector3().crossVectors(T, S).normalize();
  // the back of the phalanx faces up; flip both so the basis keeps its handedness
  if (U.y < 0) {
    U.negate();
    S.negate();
  }
  const geo = new THREE.SphereGeometry(1, 16, 10);
  const m4 = new THREE.Matrix4().makeBasis(S.clone().multiplyScalar(r * 0.78), U.clone().multiplyScalar(r * 0.2), T.clone().multiplyScalar(r * 1.15));
  const centre = from.clone().lerp(to, 0.7).addScaledVector(U, r * 0.86);
  m4.setPosition(centre);
  geo.applyMatrix4(m4);
  add(`${name}-nail`, geo, mat);
}

function minY(geo: THREE.BufferGeometry): number {
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  let m = Infinity;
  for (let i = 0; i < p.count; i++) m = Math.min(m, p.getY(i));
  return m;
}

/**
 * A tube along a smooth path through `pts`, radius `radius(s)` (s 0..1 along it), slightly flatter
 * than round (wider across the hand than deep), closed at the start and ending in a hemisphere of
 * radius `tipR` about the last point.
 */
function tube(pts: THREE.Vector3[], sideHint: THREE.Vector3, radius: (s: number) => number, tipR: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const N = 30;
  const M = 14;
  const pos: number[] = [];
  const idx: number[] = [];
  const ring = (c: THREE.Vector3, T: THREE.Vector3, rw: number, rh: number) => {
    const S = sideHint.clone().addScaledVector(T, -sideHint.dot(T)).normalize();
    const U = new THREE.Vector3().crossVectors(T, S).normalize();
    for (let j = 0; j < M; j++) {
      const t = (j / M) * Math.PI * 2;
      const p = c.clone().addScaledVector(S, rw * Math.cos(t)).addScaledVector(U, rh * Math.sin(t));
      pos.push(p.x, p.y, p.z);
    }
  };
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const r = radius(s);
    // flatter along the finger, round at the pad
    const flat = 1 - 0.08 * (1 - s);
    ring(curve.getPointAt(s), curve.getTangentAt(s), r / flat, r * flat);
  }
  // the pad: a hemisphere about the last point
  const end = pts[pts.length - 1];
  const Tend = curve.getTangentAt(1);
  const D = 6;
  for (let k = 1; k <= D; k++) {
    const phi = (k / D) * (Math.PI / 2) * 0.97;
    ring(end.clone().addScaledVector(Tend, tipR * Math.sin(phi)), Tend, tipR * Math.cos(phi), tipR * Math.cos(phi));
  }
  const rings = N + 1 + D;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < M; j++) {
      const a0 = i * M + j;
      const a1 = i * M + ((j + 1) % M);
      const b0 = a0 + M;
      const b1 = a1 + M;
      idx.push(a0, a1, b0, a1, b1, b0);
    }
  }
  // close both ends
  const tipC = pos.length / 3;
  const tipP = end.clone().addScaledVector(Tend, tipR);
  pos.push(tipP.x, tipP.y, tipP.z);
  const last = (rings - 1) * M;
  for (let j = 0; j < M; j++) idx.push(last + j, last + ((j + 1) % M), tipC);
  const baseC = pos.length / 3;
  const b = pts[0];
  pos.push(b.x, b.y, b.z);
  for (let j = 0; j < M; j++) idx.push(baseC, (j + 1) % M, j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

/**
 * A loft through ring centres: ring i's section at angle t is `section(i, t)` = [across, up] in the
 * plane square to the path (across follows `sideHint`); closed at both ends.
 */
function loft(
  centres: THREE.Vector3[],
  sideHint: THREE.Vector3,
  section: (i: number, t: number) => [number, number],
  M: number,
  per: number,
  closed: boolean,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(centres, false, 'centripetal');
  const n = (centres.length - 1) * per;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const c = curve.getPoint(s);
    const T = curve.getTangent(s);
    const S = sideHint.clone().addScaledVector(T, -sideHint.dot(T)).normalize();
    const U = new THREE.Vector3().crossVectors(T, S).normalize();
    if (U.y < 0) {
      U.negate();
      S.negate();
    }
    // interpolate the section between the two key rings
    const f = s * (centres.length - 1);
    const i0 = Math.min(centres.length - 2, Math.floor(f));
    const w = f - i0;
    const e = w * w * (3 - 2 * w);
    for (let j = 0; j < M; j++) {
      const t = (j / M) * Math.PI * 2;
      const [a0, b0] = section(i0, t);
      const [a1, b1] = section(i0 + 1, t);
      const p = c.clone().addScaledVector(S, a0 + (a1 - a0) * e).addScaledVector(U, b0 + (b1 - b0) * e);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < M; j++) {
      const a0 = i * M + j;
      const a1 = i * M + ((j + 1) % M);
      idx.push(a0, a1, a0 + M, a1, a1 + M, a0 + M);
    }
  }
  if (closed) {
    for (const [ring, c] of [
      [0, centres[0]],
      [n, centres[centres.length - 1]],
    ] as const) {
      const k = pos.length / 3;
      pos.push(c.x, c.y, c.z);
      for (let j = 0; j < M; j++) {
        if (ring === 0) idx.push(k, (j + 1) % M, j);
        else idx.push(k, ring * M + j, ring * M + ((j + 1) % M));
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  return geo;
}

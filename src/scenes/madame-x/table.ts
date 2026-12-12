import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { carve } from './carve';
import type { Painting } from './paint';
import { SRC, TABLE } from './plan';
import { ANCHORS, BACK_LEG, fillIndex, FRONT_LEG, RING, TABLE_BUMP, TABLETOP } from './traces';

export interface TableIds {
  drum: number;
  backLeg: number;
  ring: number;
  top: number;
  frontLeg: number;
}

const GILT_R = TABLE.r + 0.003;
/**
 * The gilt band is the top's whole edge, as he painted it: at the frame's left edge it is a thin
 * bright rim (about 10 px, 12 mm) directly under the mahogany surface, with no wooden edge above it
 */
const BAND = { y0: 0.763, y1: 0.7745 } as const;

/**
 * The gueridon: a round mahogany top with a gilt band, three slender gilt-bronze legs (caryatid
 * capital, twisted upper shaft, ring collars, paw foot), a gilt ring stretcher at 0.124 m through
 * the legs and a low drum inside it. The two legs the painter saw are carved from their traced
 * contours; the third, outside the frame, is turned and twisted in the round to match.
 */
export function buildTable(a: AtelierContext, paint: Painting, ids: TableIds): { group: THREE.Group; hulls: [number, number][][] } {
  const g = a.group('madame-x:gueridon');
  const gilt = fillIndex('gilt');
  const mahogany = fillIndex('mahogany');
  const drumFill = fillIndex('drum');
  const cx = TABLE.x;
  const cz = TABLE.z;

  const put = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, y: number): THREE.Mesh => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.position.set(cx, y, cz);
    m.castShadow = true;
    g.add(m);
    return m;
  };

  /* ----- top: mahogany slab, gilt band, shallow apron ----- */
  const topMat = paint.material(ids.top, { fill: mahogany, shade: [0.6, 0.5, 1.08], facing: [0.03, 0.1] });
  const giltTop = paint.material(ids.top, { fill: gilt, shade: [0.62, 0.55, 1.12], facing: [0.06, 0.18] });
  const top = put('madame-x:tabletop', new THREE.CylinderGeometry(TABLE.r, TABLE.r, TABLE.top - BAND.y0, 144, 1), topMat, (TABLE.top + BAND.y0) / 2);
  put('madame-x:table-band', new THREE.CylinderGeometry(GILT_R, GILT_R - 0.004, BAND.y1 - BAND.y0, 144, 2), giltTop, (BAND.y0 + BAND.y1) / 2).castShadow = false;
  const apron = put('madame-x:table-apron', new THREE.CylinderGeometry(0.36, 0.37, 0.03, 96, 1), topMat, BAND.y0 - 0.015);
  // the top's own shadow would fall on the floor the painter saw between the legs: it casts none
  top.castShadow = false;
  apron.castShadow = false;

  /* ----- the two painted legs, carved from their contours ----- */
  const leg = (name: string, outline: typeof FRONT_LEG, depth: number, id: number): void => {
    const c = carve(a, {
      name,
      outline,
      cell: 2.5,
      mid: () => depth,
      front: () => 0.012,
      back: () => 0.012,
      round: () => 0.012,
      floorY: 0.0,
      fill: () => gilt,
    });
    const m = new THREE.Mesh(c.geometry, paint.material(id, { shade: [0.62, 0.6, 1.15], facing: [0.1, 0.25] }));
    m.name = name;
    m.castShadow = true;
    g.add(m);
  };
  leg('madame-x:front-leg', FRONT_LEG, -TABLE.front[1], ids.frontLeg);
  leg('madame-x:back-leg', BACK_LEG, -TABLE.back[1], ids.backLeg);

  /* ----- the third leg, turned in the round ----- */
  thirdLeg(g, paint.material(0, { fill: gilt, shade: [0.6, 0.62, 1.15] }), TABLE.third[0], TABLE.third[1]);

  /* ----- ring stretcher and drum ----- */
  const ring = put('madame-x:ring-stretcher', new THREE.TorusGeometry(TABLE.ring.r, 0.011, 12, 200), paint.material(ids.ring, { fill: gilt, facing: [0.05, 0.15] }), TABLE.ring.y);
  ring.rotation.x = Math.PI / 2;
  put('madame-x:drum-side', new THREE.CylinderGeometry(TABLE.drum.r, TABLE.drum.r + 0.01, TABLE.drum.h, 120, 1, true), paint.material(ids.drum, { fill: drumFill, facing: [0.1, 0.25] }), TABLE.drum.h / 2);
  const cap = put('madame-x:drum-top', new THREE.CircleGeometry(TABLE.drum.r, 96), paint.material(ids.drum, { fill: mahogany, tint: '#b49a88', facing: [0.03, 0.1] }), TABLE.drum.h);
  cap.rotation.x = -Math.PI / 2;
  const lip = put('madame-x:drum-lip', new THREE.TorusGeometry(TABLE.drum.r, 0.007, 8, 160), paint.material(ids.drum, { fill: gilt, facing: [0.05, 0.15] }), TABLE.drum.h);
  lip.rotation.x = Math.PI / 2;

  /* ----- what the painter saw of it ----- */
  const drumHull = hull(circlePts(cx, cz, TABLE.drum.r + 0.01, [0, TABLE.drum.h]).map((p) => a.project(p)).filter(notNull));
  const topHull = hull(circlePts(cx, cz, GILT_R, [BAND.y0, TABLE.top]).map((p) => a.project(p)).filter(notNull));
  paint.stampUV(ids.drum, drumHull);
  paint.stamp(ids.backLeg, BACK_LEG);
  paint.stamp(ids.ring, RING);
  for (const o of [TABLETOP, BACK_LEG, FRONT_LEG, RING]) a.erase(o.map(([x, y]) => [x / SRC.w, y / SRC.h]), 4);
  a.erase(drumHull, 3);
  a.erase(topHull, 3);

  // anchor: the painted near-left point of the gilt rim, on the band itself
  const [ax, ay] = ANCHORS.table;
  const dir = a.pixel(ax / SRC.w, ay / SRC.h, 1).sub(a.eye);
  const hit = rayCylinder(a.eye, dir, cx, cz, GILT_R);
  a.mark('table', top, hit ?? a.pixel(ax / SRC.w, ay / SRC.h, 3.89));

  a.block(cx, cz, TABLE.r + 0.02);
  return { group: g, hulls: [drumHull, topHull] };
}

/** stamps that must follow the sitter's own: the top (and its end in front of her hip), then the front leg */
export function stampTableNear(paint: Painting, ids: TableIds, after: 'top' | 'bump' | 'front'): void {
  if (after === 'top') paint.stamp(ids.top, TABLETOP);
  else if (after === 'bump') paint.stamp(ids.top, TABLE_BUMP);
  else paint.stamp(ids.frontLeg, FRONT_LEG);
}

function circlePts(cx: number, cz: number, r: number, ys: number[]): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const y of ys) {
    for (let i = 0; i < 96; i++) {
      const t = (i / 96) * Math.PI * 2;
      out.push(new THREE.Vector3(cx + r * Math.cos(t), y, cz + r * Math.sin(t)));
    }
  }
  return out;
}

const notNull = <T,>(x: T | null): x is T => x !== null;

function hull(ps: Array<{ u: number; v: number }>): [number, number][] {
  const pts = ps.map((p) => [p.u, p.v] as [number, number]).sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  if (pts.length < 3) return pts;
  const cross = (o: number[], p: number[], q: number[]) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const lower: [number, number][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: [number, number][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function rayCylinder(o: THREE.Vector3, d: THREE.Vector3, cx: number, cz: number, r: number): THREE.Vector3 | null {
  const ox = o.x - cx;
  const oz = o.z - cz;
  const A = d.x * d.x + d.z * d.z;
  const B = 2 * (ox * d.x + oz * d.z);
  const C = ox * ox + oz * oz - r * r;
  const disc = B * B - 4 * A * C;
  if (disc < 0 || A < 1e-9) return null;
  const t = (-B - Math.sqrt(disc)) / (2 * A);
  return t > 0 ? o.clone().addScaledVector(d, t) : null;
}

/**
 * A turned, twisted gilt leg: paw foot, plain shaft with collars at the ring stretcher and above,
 * a three-lobed twist over the upper third and a flared caryatid-like capital under the band.
 */
function thirdLeg(g: THREE.Group, mat: THREE.Material, x: number, z: number): void {
  const H = BAND.y0;
  const profile = (h: number): number => {
    const collar = (c: number, w: number, amp: number) => amp * Math.exp(-(((h - c) / w) ** 2));
    let r = 0.0115;
    r += collar(0.05, 0.02, 0.008) + collar(TABLE.ring.y, 0.008, 0.006) + collar(0.3, 0.006, 0.004) + collar(0.45, 0.006, 0.004);
    // capital: a bell flaring under the band
    const cap = Math.max(0, (h - (H - 0.09)) / 0.09);
    r += 0.024 * cap * cap;
    return r;
  };
  const twist = (h: number): number => (h > 0.48 && h < H - 0.09 ? 1 : 0);
  const rows = 120;
  const segs = 24;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const h = 0.035 + ((H - 0.035) * i) / rows;
    const r0 = profile(h);
    for (let j = 0; j <= segs; j++) {
      const t = (j / segs) * Math.PI * 2;
      const r = r0 * (1 + 0.28 * twist(h) * Math.cos(3 * t + h * 55));
      pos.push(x + r * Math.cos(t), h, z + r * Math.sin(t));
    }
  }
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < segs; j++) {
      const a0 = i * (segs + 1) + j;
      const b0 = a0 + segs + 1;
      idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const shaft = new THREE.Mesh(geo, mat);
  shaft.name = 'madame-x:third-leg';
  shaft.castShadow = true;
  g.add(shaft);
  // paw: an ankle and three toes splayed outward from the table's centre
  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const out = Math.atan2(z - TABLE.z, x - TABLE.x);
  const add = (dx: number, dy: number, dz: number, s: [number, number, number]) => {
    const m = new THREE.Mesh(sphere, mat);
    m.name = 'madame-x:third-leg-paw';
    m.position.set(x + dx, dy, z + dz);
    m.scale.set(...s);
    m.rotation.y = -out;
    m.castShadow = true;
    g.add(m);
  };
  add(0, 0.03, 0, [0.02, 0.022, 0.02]);
  for (const k of [-0.5, 0, 0.5]) {
    const t = out + k;
    add(Math.cos(t) * 0.022, 0.011, Math.sin(t) * 0.022, [0.016, 0.011, 0.011]);
  }
  // capital scrolls
  for (let k = 0; k < 3; k++) {
    const t = out + (k * Math.PI * 2) / 3;
    add(Math.cos(t) * 0.03, H - 0.03, Math.sin(t) * 0.03, [0.012, 0.022, 0.012]);
  }
}

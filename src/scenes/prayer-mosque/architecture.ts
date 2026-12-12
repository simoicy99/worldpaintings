import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import {
  ACROSS,
  ALONG,
  BEAM_Y,
  CAP_TOP,
  CEIL,
  COURT_D,
  DOOR,
  DS,
  END_D,
  IMPOST_TOP,
  PIER,
  PLINTH,
  SOFFIT,
  SPRING,
  XS,
  g2w,
  painterOffset,
  rand,
  type P2,
} from './calib';
import { Builder, type Painter3, vary } from './paint';

/** stone and timber of the hall (sRGB, close to the painted mid tones) */
export const C = {
  white: '#cdb994',
  red: '#b4573a',
  shaft: '#c09a5e',
  marble: '#c4b28d',
  capital: '#93703f',
  plaster: '#b19c78',
  beam: '#65401f',
  ceiling: '#62291a',
  rafter: '#7e3c22',
  wall: '#ad9c7d',
  dado: '#86412b',
  bench: '#a8946f',
};

const UP = new THREE.Vector3(0, 1, 0);

function wv(gx: number, gd: number, y: number): THREE.Vector3 {
  const [x, z] = g2w(gx, gd);
  return new THREE.Vector3(x, y, z);
}

function noCast(m: THREE.Mesh): THREE.Mesh {
  m.castShadow = false;
  return m;
}

/** painter-true lean: every vertex slides sideways by the painted verticals' offset at its height */
function warp(b: Builder): Builder {
  const p = b.pos;
  for (let i = 0; i < p.length; i += 3) p[i] += painterOffset(p[i], p[i + 2], p[i + 1]);
  return b;
}

export interface Column {
  gx: number;
  gd: number;
  mesh: THREE.Mesh;
  /** world plan position of the shaft */
  at: P2;
  /** a principal column of the painting: wholly erased from the distant paint, painted only where it was */
  principal: boolean;
}

/** the columns that carry the composition (edge column, the anchor column and their neighbours) */
const PRINCIPAL: P2[] = [[1.75, 4.2], [-4.0, 10.4], [1.75, 10.4], [-4.0, 16.6], [1.75, 16.6], [-4.0, 22.8]];

export interface Fabric {
  columns: Column[];
  arcades: THREE.Mesh[];
  column(gx: number, gd: number): Column | undefined;
}

/* ------------------------------------------------------------------ columns */

const PROFILE: Array<[number, number]> = [
  [0.0, PLINTH], [0.3, PLINTH], [0.312, 0.33], [0.3, 0.36], [0.272, 0.385], [0.256, 0.41], [0.268, 0.43], [0.276, 0.455],
  [0.258, 0.485], [0.226, 0.505], [0.216, 0.55], [0.215, 1.2], [0.212, 2.0], [0.206, 2.8], [0.197, 3.5], [0.19, 3.7],
  [0.206, 3.715], [0.21, 3.77], [0.192, 3.8], [0.196, 3.9], [0.216, 4.0], [0.25, 4.1], [0.292, 4.17], [0.326, 4.2], [0.0, 4.2],
];

let latheGeo: THREE.LatheGeometry | null = null;
let leafGeo: THREE.SphereGeometry | null = null;

function columnGeometry(gx: number, gd: number, seed: number): THREE.BufferGeometry {
  const r = rand(seed);
  const b = new Builder();
  const [x, z] = g2w(gx, gd);
  latheGeo ??= new THREE.LatheGeometry(PROFILE.map(([rr, y]) => new THREE.Vector2(rr, y)), 22);
  leafGeo ??= new THREE.SphereGeometry(1, 8, 6);
  const shaft = vary(C.shaft, r(), 0.1);
  // lathe: base mouldings white, shaft ochre, bell darker (vertex colour by height)
  const lathe = latheGeo.clone().toNonIndexed();
  lathe.rotateY(r() * Math.PI);
  lathe.translate(x, 0, z);
  const lp = lathe.getAttribute('position');
  const ln = lathe.getAttribute('normal');
  const marble = vary(C.marble, r(), 0.05);
  const capital = vary(C.capital, r(), 0.08);
  for (let i = 0; i < lp.count; i += 3) {
    const y = (lp.getY(i) + lp.getY(i + 1) + lp.getY(i + 2)) / 3;
    const c = y < 0.53 ? marble : y > 3.71 && y < 3.81 ? marble : y >= 3.8 ? capital : shaft.clone().multiplyScalar(0.94 + 0.12 * Math.sin(y * 1.7 + seed));
    for (let k = 0; k < 3; k++) {
      b.pos.push(lp.getX(i + k), lp.getY(i + k), lp.getZ(i + k));
      b.nrm.push(ln.getX(i + k), ln.getY(i + k), ln.getZ(i + k));
      b.col.push(c.r, c.g, c.b);
    }
  }
  lathe.dispose();
  // plinth, abacus and the impost block that receives the tie beams
  b.color(marble).box(new THREE.Vector3(x, PLINTH / 2, z), [0.66, PLINTH, 0.66], ACROSS, ALONG);
  b.color(vary(C.marble, r(), 0.05)).box(new THREE.Vector3(x, 4.265, z), [0.7, 0.13, 0.7], ACROSS, ALONG);
  b.color(vary(C.white, r(), 0.05)).box(new THREE.Vector3(x, (CAP_TOP + IMPOST_TOP) / 2, z), [0.8, IMPOST_TOP - CAP_TOP, 0.8], ACROSS, ALONG);
  // two tiers of carved acanthus leaves and four corner volutes
  for (let tier = 0; tier < 2; tier++) {
    for (let k = 0; k < 8; k++) {
      const a = ((k + tier * 0.5) / 8) * Math.PI * 2;
      const rr = tier ? 0.262 : 0.214;
      const g = leafGeo.clone();
      g.scale(tier ? 0.085 : 0.072, tier ? 0.1 : 0.13, 0.042);
      g.rotateX(tier ? -0.5 : -0.3);
      g.rotateY(-a + Math.PI / 2);
      g.translate(x + Math.cos(a) * rr, tier ? 4.09 : 3.97, z + Math.sin(a) * rr);
      b.add(g, capital.clone().multiplyScalar(tier ? 1.08 : 0.95));
      g.dispose();
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2 + 0.1065;
    const g = leafGeo.clone();
    g.scale(0.07, 0.06, 0.07);
    g.translate(x + Math.cos(a) * 0.34, 4.15, z + Math.sin(a) * 0.34);
    b.add(g, capital);
    g.dispose();
  }
  return warp(b).build();
}

/* ------------------------------------------------------------------ arches */

interface Span {
  a: P2; // grid
  b: P2;
  ha: number; // half width of the support at a along the span
  hb: number;
}

/** two-centred pointed arch: points from left spring to right spring in span-local (s, y), apex at s = 0 */
function archCurve(c: number, n: number, grow: number): Array<[number, number]> {
  const e = 0.11 * c;
  const R = c / 2 + e + grow;
  const top = Math.acos(-e / R);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const tl = t <= 0.5 ? t / 0.5 : (1 - t) / 0.5;
    const phi = Math.PI + (top - Math.PI) * tl;
    const x = e + R * Math.cos(phi);
    pts.push([t <= 0.5 ? x : -x, R * Math.sin(phi)]);
  }
  return pts;
}

function addArch(bArch: Builder, bWall: Builder, sp: Span, seed: number): void {
  const r = rand(seed);
  const A = wv(sp.a[0], sp.a[1], 0);
  const B = wv(sp.b[0], sp.b[1], 0);
  const dir = B.clone().sub(A);
  const L = dir.length();
  dir.normalize();
  const nrm = new THREE.Vector3().crossVectors(dir, UP).normalize();
  const s0 = sp.ha; // left face, from A
  const s1 = L - sp.hb; // right face
  const c = s1 - s0;
  const mid = (s0 + s1) / 2;
  const N = c > 4 ? 16 : 12;
  const ring = Math.min(0.4, 0.06 * c + 0.12);
  const inner = archCurve(c, N, 0);
  const outer = archCurve(c, N, ring);
  const P = (s: number, y: number, w: number) =>
    A.clone()
      .addScaledVector(dir, mid + s)
      .addScaledVector(nrm, w)
      .setY(SPRING + y);
  const hw = SOFFIT / 2;
  const white = vary(C.white, r(), 0.05);
  const red = vary(C.red, r(), 0.06);
  for (let i = 0; i < N; i++) {
    const col = i % 2 === 0 ? white : red;
    bArch.color(col.clone().multiplyScalar(0.94 + 0.12 * r()));
    const i0 = inner[i];
    const i1 = inner[i + 1];
    const o0 = outer[i];
    const o1 = outer[i + 1];
    const f = (p: [number, number], w: number) => P(p[0], p[1], w);
    // front and back faces of the voussoir
    bArch.quad(f(i0, hw), f(i1, hw), f(o1, hw), f(o0, hw));
    bArch.quad(f(i1, -hw), f(i0, -hw), f(o0, -hw), f(o1, -hw));
    // soffit (seen from below) and extrados
    bArch.quad(f(i0, -hw), f(i1, -hw), f(i1, hw), f(i0, hw));
    bArch.quad(f(o0, hw), f(o1, hw), f(o1, -hw), f(o0, -hw));
  }
  // spring caps
  const capAt = (k: number) => {
    const i0 = inner[k];
    const o0 = outer[k];
    bArch.quad(P(i0[0], i0[1] - 0.001, -hw), P(i0[0], i0[1] - 0.001, hw), P(o0[0], o0[1] - 0.001, hw), P(o0[0], o0[1] - 0.001, -hw));
  };
  capAt(0);
  capAt(N);
  // spandrel wall over the arch, pier centre to pier centre, up to the ceiling
  const shape = new THREE.Shape();
  const left = -mid;
  const right = L - mid;
  shape.moveTo(left, 0);
  for (const [s, y] of outer) shape.lineTo(s, y);
  shape.lineTo(right, 0);
  shape.lineTo(right, CEIL - SPRING);
  shape.lineTo(left, CEIL - SPRING);
  shape.closePath();
  const th = SOFFIT - 0.12;
  const ex = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false, curveSegments: 1 });
  ex.translate(0, 0, -th / 2);
  const m = new THREE.Matrix4().makeBasis(dir, UP, nrm);
  m.setPosition(A.clone().addScaledVector(dir, mid).setY(SPRING));
  ex.applyMatrix4(m);
  bWall.add(ex, vary(C.plaster, r(), 0.05));
  ex.dispose();
  // a red and white band framing the arch on both faces, over the spandrel
  const band = archCurve(c, N, ring + 0.16);
  for (const side of [1, -1]) {
    const w = side * (th / 2 + 0.012);
    for (let i = 0; i < N; i++) {
      bWall.color(i % 2 ? red.clone().multiplyScalar(0.92) : white.clone().multiplyScalar(0.96));
      const a0 = P(outer[i][0], outer[i][1], w);
      const a1 = P(outer[i + 1][0], outer[i + 1][1], w);
      const b1 = P(band[i + 1][0], band[i + 1][1], w);
      const b0 = P(band[i][0], band[i][1], w);
      if (side > 0) bWall.quad(a0, a1, b1, b0);
      else bWall.quad(a1, a0, b0, b1);
    }
  }
}

/* ------------------------------------------------------------------ build */

export function buildFabric(a: AtelierContext, pt: Painter3): Fabric {
  const root = a.group('mosque:fabric');
  const columns: Column[] = [];
  const interiorX = XS.slice(1, -1);
  const interiorD = DS.slice(1);
  let seed = 11;

  /* columns and their banded piers */
  const piers = new Builder();
  for (const gx of interiorX) {
    for (const gd of interiorD) {
      const geo = columnGeometry(gx, gd, seed++);
      const [x, z] = g2w(gx, gd);
      const principal = PRINCIPAL.some(([px, pd]) => Math.abs(px - gx) < 0.01 && Math.abs(pd - gd) < 0.01);
      const mesh = pt.mesh(`column ${gx},${gd}`, geo, pt.mat(C.shaft, principal ? 'object' : 'paint', { vc: true, face: 0.02, glow: 0.12 }), root);
      columns.push({ gx, gd, mesh, at: [x, z], principal });
      a.block(x, z, 0.34);
      const r = rand(seed * 7);
      const courses = 8;
      const h = (SPRING - IMPOST_TOP) / courses;
      for (let k = 0; k < courses; k++) {
        const col = k % 2 === 0 ? vary(C.white, r(), 0.05) : vary(C.red, r(), 0.07);
        piers.color(col).box(new THREE.Vector3(x, IMPOST_TOP + h * (k + 0.5), z), [PIER, h, PIER], ACROSS, ALONG);
      }
    }
  }
  // pilasters where the arcades meet the walls (half piers, banded the same)
  const wallNodes: Array<[number, number, THREE.Vector3]> = [];
  for (const gd of interiorD) {
    wallNodes.push([XS[0] + 0.5 + 0.215, gd, ACROSS]);
    wallNodes.push([XS[XS.length - 1] - 0.5 - 0.215, gd, ACROSS]);
  }
  for (const gx of interiorX) wallNodes.push([gx, DS[0] + 0.5 + 0.215, ALONG]);
  for (const [gx, gd, out] of wallNodes) {
    const c = wv(gx, gd, 0);
    const across = out === ACROSS;
    const size: [number, number, number] = across ? [0.43, 0, PIER] : [PIER, 0, 0.43];
    const courses = 18;
    const h = SPRING / courses;
    for (let k = 0; k < courses; k++) {
      const col = k < 3 ? vary(C.dado, 0.5, 0.05) : k % 2 === 0 ? vary(C.white, k / courses, 0.05) : vary(C.red, k / courses, 0.07);
      piers.color(col).box(c.clone().setY(h * (k + 0.5)), [size[0], h, size[2]], ACROSS, ALONG);
    }
  }
  noCast(pt.mesh('mosque:piers', warp(piers).build(), pt.mat(C.white, 'paint', { vc: true }), root));

  /* arcades: one mesh of arches and one of spandrels per grid line */
  const arcades: THREE.Mesh[] = [];
  const support = (gx: number, gd: number, alongX: boolean): number => {
    const wallX = gx === XS[0] || gx === XS[XS.length - 1];
    const wallD = gd === DS[0];
    if (alongX && wallX) return 0.5 + 0.43;
    if (!alongX && wallD) return 0.5 + 0.43;
    return PIER / 2;
  };
  for (const gd of interiorD) {
    const arches = new Builder();
    const walls = new Builder();
    for (let i = 0; i + 1 < XS.length; i++) {
      addArch(arches, walls, { a: [XS[i], gd], b: [XS[i + 1], gd], ha: support(XS[i], gd, true), hb: support(XS[i + 1], gd, true) }, seed++);
    }
    arcades.push(noCast(pt.mesh(`arcade across ${gd}`, warp(arches).build(), pt.mat(C.white, 'paint', { vc: true, glow: 0.12 }), root)));
    noCast(pt.mesh(`spandrels across ${gd}`, warp(walls).build(), pt.mat(C.plaster, 'paint', { vc: true }), root));
  }
  for (const gx of interiorX) {
    const arches = new Builder();
    const walls = new Builder();
    for (let j = 0; j + 1 < DS.length; j++) {
      addArch(arches, walls, { a: [gx, DS[j]], b: [gx, DS[j + 1]], ha: support(gx, DS[j], false), hb: support(gx, DS[j + 1], false) }, seed++);
    }
    arcades.push(noCast(pt.mesh(`arcade along ${gx}`, warp(arches).build(), pt.mat(C.white, 'paint', { vc: true, glow: 0.12 }), root)));
    noCast(pt.mesh(`spandrels along ${gx}`, warp(walls).build(), pt.mat(C.plaster, 'paint', { vc: true }), root));
  }

  /* tie beams at capital level, both ways, impost to impost */
  const beams = new Builder();
  const r = rand(5);
  const beam = (p: THREE.Vector3, q: THREE.Vector3) => {
    const d = q.clone().sub(p);
    const len = d.length();
    d.normalize();
    const n = new THREE.Vector3().crossVectors(UP, d).normalize();
    beams.color(vary(C.beam, r(), 0.12)).obox(p.clone().add(q).multiplyScalar(0.5), d.multiplyScalar(len / 2), new THREE.Vector3(0, 0.125, 0), n.multiplyScalar(0.105));
  };
  for (const gd of interiorD) {
    for (let i = 0; i + 1 < XS.length; i++) {
      const ha = i === 0 ? 0.5 : 0.36;
      const hb = i + 1 === XS.length - 1 ? 0.5 : 0.36;
      beam(wv(XS[i] + ha, gd, BEAM_Y), wv(XS[i + 1] - hb, gd, BEAM_Y));
    }
  }
  for (const gx of interiorX) {
    for (let j = 0; j + 1 < DS.length; j++) {
      const ha = j === 0 ? 0.5 : 0.36;
      beam(wv(gx, DS[j] + ha, BEAM_Y), wv(gx, DS[j + 1] - 0.36, BEAM_Y));
    }
  }
  pt.mesh('mosque:tie-beams', warp(beams).build(), pt.mat(C.beam, 'paint', { vc: true, face: 0.02, glow: 0.25 }), root);

  /* timber ceilings: a boarded panel per bay with close red rafters, and a dark cornice */
  const ceil = new Builder();
  const dLines = [...DS, END_D];
  for (let i = 0; i + 1 < XS.length; i++) {
    for (let j = 0; j + 1 < dLines.length; j++) {
      const x0 = XS[i];
      const x1 = XS[i + 1];
      const d0 = dLines[j];
      const d1 = dLines[j + 1];
      const cx = (x0 + x1) / 2;
      const cd = (d0 + d1) / 2;
      ceil.color(vary(C.ceiling, r(), 0.1)).box(wv(cx, cd, CEIL + 0.1), [x1 - x0, 0.2, d1 - d0], ACROSS, ALONG);
      // rafters run down the aisle (converging on the vanishing point, as painted), on two runners
      const n = Math.floor((x1 - x0 - 0.9) / 0.36);
      for (let k = 0; k <= n; k++) {
        const gx = x0 + 0.45 + ((x1 - x0 - 0.9) * k) / Math.max(1, n);
        ceil.color(vary(C.rafter, r(), 0.14)).box(wv(gx, cd, CEIL - 0.08), [0.12, 0.16, d1 - d0 - 0.6], ACROSS, ALONG);
      }
      for (const side of [-1, 1]) {
        ceil.color(vary(C.beam, r(), 0.1)).box(wv(cx, cd + side * ((d1 - d0) / 2 - 0.45), CEIL - 0.24), [x1 - x0 - 0.3, 0.18, 0.22], ACROSS, ALONG);
      }
    }
  }
  noCast(pt.mesh('mosque:ceiling', warp(ceil).build(), pt.mat(C.ceiling, 'paint', { vc: true, face: 0.02, glow: 0.35 }), root));

  return {
    columns,
    arcades,
    column: (gx, gd) => columns.find((c) => Math.abs(c.gx - gx) < 0.01 && Math.abs(c.gd - gd) < 0.01),
  };
}

/* ------------------------------------------------------------------ paving */

/**
 * Flagstones over the whole hall floor, in staggered courses down the aisle: each a slab with
 * a worn, bevelled arris standing a few millimetres proud of dark grout. Inside the painter's
 * frame they carry his painted floor from his eye; wherever that projection would be stretched
 * for the walker (close to the feet, far from the painter) the lit stone itself shows, with the
 * painted hue and the birds' contact shade (Painter3 'floor').
 */
export function buildPaving(a: AtelierContext, pt: Painter3): THREE.Mesh {
  const b = new Builder();
  const r = rand(808);
  const x0 = XS[0] + 0.5;
  const x1 = XS[XS.length - 1] - 0.5;
  const d1 = END_D;
  const TOP = 0.011;
  const ARRIS = 0.004;
  const BEV = 0.014;
  let gd = DS[0] + 0.5;
  while (gd < d1) {
    const depth = 0.55 + r() * 0.35;
    let gx = x0 - r() * 0.6;
    while (gx < x1) {
      const w = 0.6 + r() * 0.55;
      const a0 = Math.max(x0, gx) + 0.006;
      const a1 = Math.min(x1, gx + w) - 0.006;
      const b0 = gd + 0.006;
      const b1 = gd + depth - 0.006;
      if (a1 - a0 > 0.08) {
        const base = vary('#b39262', r(), 0.11);
        if (r() < 0.12) base.multiplyScalar(0.86);
        const top = TOP + (r() - 0.5) * 0.003;
        // a slight settle: each slab tilts a little
        const tx = (r() - 0.5) * 0.004;
        const tz = (r() - 0.5) * 0.004;
        const hAt = (u: number, v: number) => top + tx * ((u - a0) / (a1 - a0) - 0.5) + tz * ((v - b0) / (b1 - b0) - 0.5);
        const ia0 = a0 + BEV;
        const ia1 = a1 - BEV;
        const ib0 = b0 + BEV;
        const ib1 = b1 - BEV;
        // top face, 3 x 3, with worn patches in the colour
        const N = 3;
        const pts: THREE.Vector3[][] = [];
        const cols: THREE.Color[][] = [];
        for (let i = 0; i <= N; i++) {
          pts.push([]);
          cols.push([]);
          for (let j = 0; j <= N; j++) {
            const u = ia0 + ((ia1 - ia0) * i) / N;
            const v = ib0 + ((ib1 - ib0) * j) / N;
            pts[i].push(wv(u, v, hAt(u, v)));
            cols[i].push(base.clone().multiplyScalar(0.92 + r() * 0.16));
          }
        }
        for (let i = 0; i < N; i++) {
          for (let j = 0; j < N; j++) {
            const c = cols[i][j].clone().add(cols[i + 1][j]).add(cols[i][j + 1]).add(cols[i + 1][j + 1]).multiplyScalar(0.25);
            b.color(c).quad(pts[i][j], pts[i + 1][j], pts[i + 1][j + 1], pts[i][j + 1]);
          }
        }
        // bevelled arrises down to the joint, a shade darker with grime
        const edge = base.clone().multiplyScalar(0.8);
        const o = (u: number, v: number) => wv(u, v, ARRIS);
        const t = (u: number, v: number) => wv(u, v, hAt(u, v));
        b.color(edge)
          .quad(o(a0, b0), o(a1, b0), t(ia1, ib0), t(ia0, ib0))
          .quad(o(a1, b0), o(a1, b1), t(ia1, ib1), t(ia1, ib0))
          .quad(o(a1, b1), o(a0, b1), t(ia0, ib1), t(ia1, ib1))
          .quad(o(a0, b1), o(a0, b0), t(ia0, ib0), t(ia0, ib1));
      }
      gx += w;
    }
    gd += depth;
  }
  // grout bed under the joints
  const grout = vary('#5d4829', 0.5, 0);
  for (let gx = x0; gx < x1; gx += 4) {
    for (let g = DS[0] + 0.5; g < d1; g += 4) {
      const u1 = Math.min(x1, gx + 4);
      const v1 = Math.min(d1, g + 4);
      b.color(grout).quad(wv(gx, g, 0.002), wv(u1, g, 0.002), wv(u1, v1, 0.002), wv(gx, v1, 0.002));
    }
  }
  // flip any face that came out pointing down
  for (let i = 0; i < b.nrm.length; i += 9) {
    if (b.nrm[i + 1] < 0) {
      for (let k = 0; k < 3; k++) {
        b.nrm[i + k * 3] = -b.nrm[i + k * 3];
        b.nrm[i + k * 3 + 1] = -b.nrm[i + k * 3 + 1];
        b.nrm[i + k * 3 + 2] = -b.nrm[i + k * 3 + 2];
      }
      // swap the 2nd and 3rd vertices to rewind
      for (const arr of [b.pos, b.col]) {
        for (let k = 0; k < 3; k++) {
          const t = arr[i + 3 + k];
          arr[i + 3 + k] = arr[i + 6 + k];
          arr[i + 6 + k] = t;
        }
      }
    }
  }
  const m = pt.mesh('mosque:paving', b.build(), pt.mat('#b39262', 'floor', { vc: true, glow: 0.1 }), a.scene, false);
  m.castShadow = false;
  return m;
}

/* ------------------------------------------------------------------ outer walls, mihrab, door, court */

/** walking obstacles in grid space [gx0, gd0, gx1, gd1] (the hall is turned, so these are tested in its own frame) */
export const GRID_BLOCKS: Array<[number, number, number, number]> = [];

/** the court's extent in grid space */
export const COURT = { x0: -9.5, x1: 7.5 };

/** procedural mashrabiya: a turned-spindle lattice against bright daylight */
export function latticeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 384;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, c.height);
  sky.addColorStop(0, '#fff3d2');
  sky.addColorStop(1, '#f1d398');
  g.fillStyle = sky;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#3b2514';
  const step = 22;
  for (let y = 0; y < c.height; y += step) g.fillRect(0, y, c.width, 5);
  for (let x = 0; x < c.width; x += step) g.fillRect(x, 0, 5, c.height);
  for (let y = 0; y <= c.height; y += step) {
    for (let x = 0; x <= c.width; x += step) {
      g.beginPath();
      g.arc(x + 2.5, y + 2.5, 5.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  for (let y = step / 2; y < c.height; y += step) {
    for (let x = step / 2; x < c.width; x += step) {
      g.beginPath();
      g.arc(x + 2.5, y + 2.5, 3.2, 0, Math.PI * 2);
      g.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

export interface Shell {
  door: THREE.Group;
  mihrab: THREE.Group;
  court: THREE.Group;
  textures: THREE.Texture[];
}

export function buildShell(a: AtelierContext, pt: Painter3): Shell {
  const root = a.group('mosque:walls');
  const textures: THREE.Texture[] = [];
  const lat = latticeTexture();
  textures.push(lat);
  const grilleMat = new THREE.MeshBasicMaterial({ map: lat, side: THREE.DoubleSide });
  const r = rand(77);
  const walls = new Builder();
  const T = 1.0; // wall thickness
  const xL = XS[0];
  const xR = XS[XS.length - 1];
  const d0 = DS[0];

  /** wall slab between two grid points on one grid line: red dado, white string course, timber cornice */
  const slab = (p: P2, q: P2, y0: number, y1: number, alongX: boolean) => {
    const mid = wv((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0);
    const len = alongX ? Math.abs(q[0] - p[0]) : Math.abs(q[1] - p[1]);
    const size = (h: number, t: number): [number, number, number] => (alongX ? [len, h, t] : [t, h, len]);
    const push = (h0: number, h1: number, t: number, col: THREE.Color) => walls.color(col).box(mid.clone().setY((h0 + h1) / 2), size(h1 - h0, t), ACROSS, ALONG);
    if (y0 < 1.3) push(y0, Math.min(1.3, y1), T, vary(C.dado, r(), 0.06));
    if (y1 > 1.3) push(Math.max(1.3, y0), y1, T, vary(C.wall, r(), 0.05));
    if (y0 < 1.3 && y1 > 1.3) push(1.22, 1.38, T + 0.08, vary(C.white, r(), 0.05));
    if (y1 >= CEIL - 0.01) push(CEIL - 0.5, CEIL - 0.2, T + 0.16, vary(C.beam, r(), 0.08));
  };
  slab([xL, d0], [xL, END_D], 0, CEIL, false);
  slab([xR, d0], [xR, END_D], 0, CEIL, false);
  const dl = DOOR.gx - DOOR.half - 0.35;
  const dr = DOOR.gx + DOOR.half + 0.35;
  slab([xL, d0], [dl, d0], 0, CEIL, true);
  slab([dr, d0], [xR, d0], 0, CEIL, true);
  slab([dl, d0], [dr, d0], DOOR.height + 2.6, CEIL, true);
  GRID_BLOCKS.push([xL - 2, d0 - 0.5, DOOR.gx - DOOR.half, d0 + 0.5], [DOOR.gx + DOOR.half, d0 - 0.5, xR + 2, d0 + 0.5]);

  /* ---------- entrance: banded jambs, lintel, grilled lunette, stepped hood, folded door leaves ---------- */
  const doorGroup = a.group('mosque:entrance');
  const lint = new Builder();
  for (const s of [-1, 1]) {
    const gx = DOOR.gx + s * (DOOR.half + 0.175);
    for (let k = 0; k < 10; k++) {
      const h = DOOR.height / 10;
      lint.color(k % 2 ? vary(C.red, r(), 0.05) : vary(C.white, r(), 0.04)).box(wv(gx, d0, h * (k + 0.5)), [0.35, h, T + 0.1], ACROSS, ALONG);
    }
  }
  lint.color(vary(C.white, 0.6, 0.03)).box(wv(DOOR.gx, d0, DOOR.height + 0.2), [DOOR.half * 2 + 0.9, 0.4, T + 0.16], ACROSS, ALONG);
  for (let k = 0; k < 9; k++) {
    const w = (DOOR.half * 2 + 0.7) / 9;
    lint.color(k % 2 ? vary(C.red, 0.5, 0.03) : vary(C.white, 0.5, 0.03)).box(wv(dl + w * (k + 0.5), d0, DOOR.height + 0.52), [w, 0.24, T + 0.12], ACROSS, ALONG);
  }
  lint.color(vary(C.white, 0.4, 0.03)).box(wv(DOOR.gx, d0, DOOR.height + 2.45), [DOOR.half * 2 + 0.7, 0.3, T + 0.12], ACROSS, ALONG);
  for (const s of [-1, 1]) lint.color(vary(C.white, 0.4, 0.03)).box(wv(DOOR.gx + s * (DOOR.half + 0.2), d0, DOOR.height + 1.5), [0.3, 1.9, T + 0.12], ACROSS, ALONG);
  for (let k = 0; k < 4; k++) {
    lint.color(k % 2 ? vary(C.red, 0.4, 0.04) : vary(C.white, 0.6, 0.04)).box(wv(DOOR.gx, d0 + 0.62 + k * 0.08, DOOR.height + 2.7 + k * 0.18), [DOOR.half * 2 + 0.6 - k * 0.25, 0.18, 0.2], ACROSS, ALONG);
  }
  pt.mesh('entrance:frame', lint.build(), pt.mat(C.white, 'none', { vc: true }), doorGroup);
  const lun = new THREE.Mesh(new THREE.PlaneGeometry(DOOR.half * 2, 1.85), grilleMat);
  lun.name = 'entrance:lunette grille';
  lun.position.copy(wv(DOOR.gx, d0, DOOR.height + 1.5));
  lun.lookAt(lun.position.clone().add(ALONG));
  doorGroup.add(lun);
  for (const s of [-1, 1]) {
    const leaf = new Builder();
    const gx = DOOR.gx + s * (DOOR.half - 0.06);
    const gd = d0 - 0.5 - DOOR.half / 2 + 0.2;
    leaf.color('#5a3218').box(wv(gx, gd, DOOR.height / 2), [0.08, DOOR.height - 0.05, DOOR.half - 0.1], ACROSS, ALONG);
    for (let k = 0; k < 5; k++) leaf.color('#7a4a22').box(wv(gx - s * 0.05, gd, 0.45 + k * 0.85), [0.04, 0.5, DOOR.half - 0.35], ACROSS, ALONG);
    for (let k = 0; k < 18; k++) leaf.color('#2b1a0e').box(wv(gx - s * 0.075, gd + ((k % 3) - 1) * 0.3, 0.35 + Math.floor(k / 3) * 0.75), [0.03, 0.05, 0.05], ACROSS, ALONG);
    pt.mesh('entrance:door leaf', leaf.build(), pt.mat('#5a3218', 'none', { vc: true }), doorGroup);
    GRID_BLOCKS.push([gx - 0.1, gd - DOOR.half / 2, gx + 0.1, gd + DOOR.half / 2]);
  }

  /* ---------- stone benches along the entrance wall (as in the side studies) ---------- */
  const bench = new Builder();
  for (let i = 0; i + 1 < XS.length; i++) {
    const g0 = XS[i] + (i === 0 ? 0.5 : 0.55);
    const g1 = XS[i + 1] - (i + 1 === XS.length - 1 ? 0.5 : 0.55);
    const segs: Array<[number, number]> = [];
    const bl = DOOR.gx - DOOR.half - 0.5;
    const br = DOOR.gx + DOOR.half + 0.5;
    if (g1 <= bl || g0 >= br) segs.push([g0, g1]);
    else {
      if (g0 < bl) segs.push([g0, bl]);
      if (g1 > br) segs.push([br, g1]);
    }
    for (const [s0, s1] of segs) {
      if (s1 - s0 < 0.8) continue;
      const cx = (s0 + s1) / 2;
      bench.color(vary(C.bench, r(), 0.07)).box(wv(cx, d0 + 0.5 + 0.32, 0.23), [s1 - s0, 0.46, 0.64], ACROSS, ALONG);
      bench.color(vary(C.white, r(), 0.05)).box(wv(cx, d0 + 0.5 + 0.34, 0.49), [s1 - s0 + 0.04, 0.07, 0.7], ACROSS, ALONG);
      GRID_BLOCKS.push([s0, d0, s1, d0 + 1.2]);
    }
  }
  pt.mesh('entrance:benches', bench.build(), pt.mat(C.bench, 'none', { vc: true }), root);

  /* ---------- high grilled windows in every bay, framed with stepped hoods ---------- */
  const frames = new Builder();
  const win = (gx: number, gd: number, normal: THREE.Vector3, along: THREE.Vector3, w: number) => {
    const c = wv(gx, gd, 6.2).addScaledVector(normal, 0.52);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(w, 2.4), grilleMat);
    g.position.copy(c);
    g.lookAt(c.clone().add(normal));
    g.name = 'window grille';
    root.add(g);
    const fr = (dx: number, dy: number, sx: number, sy: number) => {
      const p = c.clone().addScaledVector(along, dx).setY(c.y + dy).addScaledVector(normal, 0.04);
      const sz: [number, number, number] = along === ACROSS ? [sx, sy, 0.14] : [0.14, sy, sx];
      frames.color(vary(C.white, r(), 0.05)).box(p, sz, ACROSS, ALONG);
    };
    fr(0, 1.28, w + 0.36, 0.18);
    fr(0, -1.28, w + 0.36, 0.18);
    fr(-w / 2 - 0.09, 0, 0.18, 2.6);
    fr(w / 2 + 0.09, 0, 0.18, 2.6);
    for (let k = 0; k < 3; k++) fr(0, 1.5 + k * 0.17, w + 0.1 - k * 0.45, 0.17);
    fr(0, -1.42, w + 0.5, 0.1);
  };
  const dLines = [...DS, END_D];
  const mg = (DS[3] + DS[4]) / 2; // the mihrab: in the bay beside the anchor column's rank
  for (let j = 0; j + 1 < dLines.length; j++) {
    const gd = (dLines[j] + dLines[j + 1]) / 2;
    if (Math.abs(gd - mg) > 1) win(xL, gd, ACROSS, ALONG, 1.8);
    win(xR, gd, ACROSS.clone().negate(), ALONG, 2.0);
  }
  for (let i = 0; i + 1 < XS.length; i++) {
    const gx = (XS[i] + XS[i + 1]) / 2;
    if (Math.abs(gx - DOOR.gx) < 2) continue;
    win(gx, d0, ALONG, ACROSS, 2.0);
  }
  noCast(pt.mesh('window frames', frames.build(), pt.mat(C.white, 'paint', { vc: true }), root));

  /* ---------- the mihrab: banded alfiz frame, colonnettes, pointed arch, carved concave niche ---------- */
  const mihrab = a.group('mosque:mihrab');
  const mb = new Builder();
  const face = xL + 0.5;
  // dn: out of the wall face into the hall; dx: along the wall
  const at = (dx: number, y: number, dn: number) => wv(face + dn, mg + dx, y);
  const FD = 0.46; // depth of the frame proud of the wall
  for (let k = 0; k < 16; k++) {
    const h = 5.6 / 16;
    const col = k % 2 ? vary(C.red, r(), 0.05) : vary(C.white, r(), 0.04);
    for (const s of [-1, 1]) mb.color(col).box(at(s * 1.3, h * (k + 0.5), FD / 2), [FD, h, 0.5], ACROSS, ALONG);
  }
  for (let k = 0; k < 8; k++) {
    const w = 2.1 / 8;
    mb.color(k % 2 ? vary(C.red, r(), 0.05) : vary(C.white, r(), 0.04)).box(at(-1.05 + w * (k + 0.5), 5.4, FD / 2), [FD, 0.4, w], ACROSS, ALONG);
  }
  // inscription band under the top course
  mb.color('#2f4a52').box(at(0, 4.98, FD - 0.02), [0.06, 0.3, 2.1], ACROSS, ALONG);
  for (let k = 0; k < 13; k++) mb.color('#d7c48f').box(at(-0.93 + k * 0.155, 4.98 + (k % 3) * 0.04 - 0.04, FD + 0.02), [0.02, 0.12, 0.05], ACROSS, ALONG);
  // jamb panels beside the niche
  for (const s of [-1, 1]) mb.color(vary(C.plaster, 0.5, 0.03)).box(at(s * 0.99, 1.675, FD / 2), [FD, 3.35, 0.12], ACROSS, ALONG);
  // colonnettes with capitals and bases
  for (const s of [-1, 1]) {
    const cg = new THREE.CylinderGeometry(0.065, 0.075, 2.95, 12);
    const p = at(s * 0.86, 0, FD + 0.05);
    cg.translate(p.x, 1.475 + 0.22, p.z);
    mb.add(cg, vary(C.marble, 0.6, 0.02));
    cg.dispose();
    mb.color(vary(C.capital, 0.5, 0.05)).box(at(s * 0.86, 3.25, FD + 0.05), [0.22, 0.2, 0.22], ACROSS, ALONG);
    mb.color(vary(C.marble, 0.5, 0.05)).box(at(s * 0.86, 0.11, FD + 0.05), [0.24, 0.22, 0.24], ACROSS, ALONG);
  }
  // pointed arch: banded voussoirs on the face and the soffit, and the panel above it
  const NA = 12;
  const ar = archCurve(1.86, NA, 0);
  const ao = archCurve(1.86, NA, 0.26);
  const P = (p: [number, number], dn: number) => at(p[0], 3.35 + p[1], dn);
  for (let i = 0; i < NA; i++) {
    mb.color(i % 2 ? vary(C.red, 0.5, 0.03) : vary(C.white, 0.5, 0.03));
    mb.quad(P(ar[i], FD), P(ar[i + 1], FD), P(ao[i + 1], FD), P(ao[i], FD));
    mb.quad(P(ar[i + 1], FD), P(ar[i], FD), P(ar[i], 0.02), P(ar[i + 1], 0.02));
  }
  {
    const sh = new THREE.Shape();
    sh.moveTo(-1.05, 0);
    for (const [s, y] of ao) sh.lineTo(s, y);
    sh.lineTo(1.05, 0);
    sh.lineTo(1.05, 1.43);
    sh.lineTo(-1.05, 1.43);
    sh.closePath();
    const ex = new THREE.ExtrudeGeometry(sh, { depth: FD, bevelEnabled: false, curveSegments: 1 });
    // shape x along the wall, y up, extrusion out of the wall
    const m = new THREE.Matrix4().makeBasis(ALONG, UP, ACROSS);
    m.setPosition(at(0, 3.35, 0));
    ex.applyMatrix4(m);
    mb.add(ex, vary(C.plaster, 0.45, 0.02));
    ex.dispose();
  }
  // the niche: a half-elliptic hollow with a fluted conch, carved into the frame's depth
  const nb = new Builder();
  const NT = 16;
  const rw = 0.8;
  const deep = FD - 0.04;
  const nichePt = (th: number, y: number, k = 1) => at(rw * k * Math.cos(th), y, FD - deep * k * Math.sin(th));
  for (let i = 0; i < NT; i++) {
    const t0 = (i / NT) * Math.PI;
    const t1 = ((i + 1) / NT) * Math.PI;
    nb.color(vary('#86704f', i / NT, 0.1));
    nb.quad(nichePt(t1, 0.02), nichePt(t0, 0.02), nichePt(t0, 3.35), nichePt(t1, 3.35));
    for (let j = 0; j < 6; j++) {
      const f0 = (j / 6) * (Math.PI / 2);
      const f1 = ((j + 1) / 6) * (Math.PI / 2);
      const q = (th: number, f: number) => nichePt(th, 3.35 + 0.95 * Math.sin(f), Math.cos(f));
      const flute = 0.8 + 0.2 * Math.abs(Math.sin(((t0 + t1) / 2) * 6));
      nb.color(new THREE.Color(C.white).multiplyScalar(0.8 * flute));
      nb.quad(q(t1, f0), q(t0, f0), q(t0, f1), q(t1, f1));
    }
  }
  // the hanging lamp before the mihrab rests on the floor plinth: a small marble step
  mb.color(vary(C.marble, 0.4, 0.03)).box(at(0, 0.06, FD + 0.35), [0.7, 0.12, 2.0], ACROSS, ALONG);
  noCast(pt.mesh('mihrab:frame', mb.build(), pt.mat(C.white, 'paint', { vc: true }), mihrab));
  noCast(pt.mesh('mihrab:niche', nb.build(), pt.mat('#86704f', 'paint', { vc: true, side: THREE.DoubleSide }), mihrab));
  GRID_BLOCKS.push([face - 0.2, mg - 1.6, face + FD + 0.7, mg + 1.6]);

  noCast(pt.mesh('mosque:walls', walls.build(), pt.mat(C.wall, 'paint', { vc: true, glow: 0.15 }), root));

  /* ---------- the sunlit court beyond the entrance ---------- */
  const court = a.group('mosque:court');
  const sunMat = (k: number) => {
    const m = a.material('#ffffff');
    m.vertexColors = true;
    m.emissive = new THREE.Color(1, 0.96, 0.86).multiplyScalar(k);
    return m;
  };
  const cb = new Builder();
  const { x0: cx0, x1: cx1 } = COURT;
  const cd1 = d0 - 0.5;
  const fac = COURT_D;
  for (let gx = cx0; gx < cx1 - 0.01; gx += 1.2) {
    for (let gd = fac; gd < cd1 - 0.01; gd += 0.9) {
      const w = Math.min(1.2, cx1 - gx) - 0.04;
      const d = Math.min(0.9, cd1 - gd) - 0.04;
      cb.color(vary('#d9c49b', r(), 0.07)).box(wv(gx + w / 2 + 0.02, gd + d / 2 + 0.02, 0.012), [w, 0.024, d], ACROSS, ALONG);
    }
  }
  // the facing arcade: banded piers, lower pointed arches, gallery shade behind, crenellated parapet
  for (let gx = cx0; gx <= cx1 + 0.01; gx += 3.4) {
    for (let k = 0; k < 9; k++) {
      const h = 5.4 / 9;
      cb.color(k % 2 ? vary('#d27a52', r(), 0.04) : vary('#ead7ae', r(), 0.04)).box(wv(gx, fac, h * (k + 0.5)), [0.7, h, 0.7], ACROSS, ALONG);
    }
  }
  const shade = new Builder();
  for (let gx = cx0; gx + 3.4 <= cx1 + 0.01; gx += 3.4) {
    const ab = new Builder();
    const wb = new Builder();
    addArch(ab, wb, { a: [gx, fac], b: [gx + 3.4, fac], ha: 0.35, hb: 0.35 }, Math.round(gx * 10) + 500);
    for (const bb of [ab, wb]) {
      for (let i = 1; i < bb.pos.length; i += 3) bb.pos[i] = Math.min(bb.pos[i] - SPRING + 5.4, 8.6);
      cb.pos.push(...bb.pos);
      cb.nrm.push(...bb.nrm);
      cb.col.push(...bb.col.map((v) => Math.min(1, v * 1.15)));
    }
    shade.color('#6d5a40').box(wv(gx + 1.7, fac - 1.3, 2.7), [3.4, 5.4, 0.2], ACROSS, ALONG);
  }
  shade.color('#7a6446').box(wv((cx0 + cx1) / 2, fac - 0.65, 5.5), [cx1 - cx0, 0.2, 1.4], ACROSS, ALONG);
  cb.color('#e6d1a6').box(wv((cx0 + cx1) / 2, fac, 9.2), [cx1 - cx0 + 0.7, 1.4, 0.7], ACROSS, ALONG);
  for (let gx = cx0; gx < cx1; gx += 0.7) cb.color('#e4cea2').box(wv(gx + 0.25, fac, 10.15), [0.4, 0.5, 0.5], ACROSS, ALONG);
  for (const gx of [cx0 - 0.4, cx1 + 0.4]) cb.color(vary('#dcc398', r(), 0.04)).box(wv(gx, (fac + cd1) / 2, 4.6), [0.8, 9.2, cd1 - fac + 1], ACROSS, ALONG);
  cb.color('#d8bf93').box(wv((cx0 + cx1) / 2, d0 - 0.52, 9.5), [cx1 - cx0, 5.0, 0.04], ACROSS, ALONG);
  const courtMesh = new THREE.Mesh(cb.build(), sunMat(0.38));
  courtMesh.name = 'court:sunlit stone';
  courtMesh.receiveShadow = true;
  court.add(courtMesh);
  const shadeMat = a.material('#ffffff');
  shadeMat.vertexColors = true;
  const shadeMesh = new THREE.Mesh(shade.build(), shadeMat);
  shadeMesh.name = 'court:gallery shade';
  court.add(shadeMesh);
  // a small octagonal fountain on the door's axis
  const fz = (fac + d0) / 2 - 0.4;
  const ft = new Builder();
  const fp = wv(DOOR.gx, fz, 0);
  const basin = new THREE.CylinderGeometry(1.0, 1.1, 0.55, 8);
  basin.translate(fp.x, 0.275, fp.z);
  ft.add(basin, new THREE.Color('#e2cea6'));
  const water = new THREE.CylinderGeometry(0.88, 0.88, 0.04, 8);
  water.translate(fp.x, 0.53, fp.z);
  ft.add(water, new THREE.Color('#7d9aa0'));
  const spout = new THREE.CylinderGeometry(0.09, 0.14, 0.9, 10);
  spout.translate(fp.x, 0.95, fp.z);
  ft.add(spout, new THREE.Color('#d8c49a'));
  for (const g of [basin, water, spout]) g.dispose();
  const ftMesh = new THREE.Mesh(ft.build(), sunMat(0.3));
  ftMesh.name = 'court:fountain';
  ftMesh.castShadow = true;
  court.add(ftMesh);
  a.block(fp.x, fp.z, 1.1);
  // the open sky over the court
  const skyCan = document.createElement('canvas');
  skyCan.width = 4;
  skyCan.height = 128;
  const sg = skyCan.getContext('2d')!;
  const grad = sg.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#9fc0d6');
  grad.addColorStop(1, '#efe6cf');
  sg.fillStyle = grad;
  sg.fillRect(0, 0, 4, 128);
  const skyTex = new THREE.CanvasTexture(skyCan);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  textures.push(skyTex);
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide });
  const skyBox = new THREE.Mesh(new THREE.BoxGeometry(cx1 - cx0 + 2, 3, cd1 - fac + 5), skyMat);
  skyBox.name = 'court:sky';
  skyBox.position.copy(wv((cx0 + cx1) / 2, (fac + cd1) / 2 - 1.5, 11.9));
  skyBox.rotation.y = -YAW_RAD;
  court.add(skyBox);
  GRID_BLOCKS.push([cx0 - 3, fac - 3, cx0 + 0.1, d0], [cx1 - 0.1, fac - 3, cx1 + 3, d0], [cx0 - 3, fac - 4, cx1 + 3, fac + 0.5]);

  return { door: doorGroup, mihrab, court, textures };
}

const YAW_RAD = Math.atan2(ALONG.x, -ALONG.z);

export { archCurve, wv, UP };

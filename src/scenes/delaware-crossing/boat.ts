import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { paintOf, vAtU } from './paint';
import {
  FLOOR,
  FORE_DECK,
  PLANKS,
  RUNNING_BOARD,
  STERN_DECK,
  XB,
  XS,
  centre,
  farSide,
  half,
  nearSide,
  plankHeight,
  xOf,
} from './plan';
import * as T from './traces';
import { beamGeometry, lerp, limbGeometry, paintNone, paintToward, paintedMesh, seeded, smooth } from './util';

/**
 * The Durham boat: a lofted double-planked hull (outer skin, inner skin, capped gunwale) whose
 * near side wears the painted hull, with the sheer read off the painted gunwale line, a square
 * stern rising at the left and the bow stem turned up at the right. Inside: ribs, thwarts,
 * floorboards below the waterline, the raised stern sheets and foredeck, the far running board
 * the polemen walked on, two boarding planks, the coiled bow line and spare oars.
 */
export interface Boat {
  group: THREE.Group;
  hullMat: THREE.Material;
  /** gunwale height at station t (near side; the far side is notched at the stern) */
  sheer(t: number): number;
  /** inner skin half-width at height y, station t */
  innerHalf(t: number, y: number): number;
}

const N = 64;
// section profile, gunwale to keel: (fraction of the half beam, fraction of the height above the keel)
const PROF: Array<[number, number]> = [
  [1.0, 1.0], [1.012, 0.86], [1.0, 0.68], [0.96, 0.5], [0.88, 0.33], [0.74, 0.18], [0.55, 0.08], [0.3, 0.02], [0.0, 0.0],
];
const SKIN = 0.045;

export const keel = (t: number): number => -0.44 + 0.26 * smooth(0.3, 0, t) + 0.3 * smooth(0.7, 1, t);
const beamG = (t: number): number => half(t) * 1.03 + 0.02 * (1 - smooth(0.9, 1, t));

export function buildBoat(a: AtelierContext): Boat {
  const g = a.group('boat');
  const eye = a.eye;
  const hullMat = paintOf(a, 'boat: hull', T.HULL, 9.9, '#3b2c22');
  const woodLit = '#5a4330';
  const woodDark = '#33261c';
  const inside = a.material('#3f2f22');
  const deckMat = a.material('#5b4734');

  /* ---------------- sheer from the painted gunwale line */
  const sheerTab: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const x = xOf(t);
    const z = nearSide(t) + 0.02;
    let y = 0.32;
    for (let k = 0; k < 3; k++) {
      const q = a.project(new THREE.Vector3(x, y, z));
      if (!q) break;
      y = a.pixel(q.u, vAtU(T.GUNWALE, q.u), -z).y;
    }
    sheerTab.push(Math.min(0.68, Math.max(0.26, y)));
  }
  // light smoothing so the sheer runs fair
  const sm = sheerTab.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = -2; k <= 2; k++) {
      const j = Math.min(N, Math.max(0, i + k));
      s += sheerTab[j];
      n++;
    }
    return s / n;
  });
  const sheer = (t: number): number => {
    const f = Math.min(N, Math.max(0, t * N));
    const i = Math.floor(f);
    return lerp(sm[i], sm[Math.min(N, i + 1)], f - i);
  };
  // far side: notched low at the stern quarter where you board
  const sheerFar = (t: number): number => (t < 0.13 ? lerp(0.3, sheer(t), smooth(0.05, 0.13, t)) : sheer(t));

  /* ---------------- outer and inner skins */
  type Pt = { lat: number; y: number };
  const ring = (t: number): Pt[] => {
    const B = beamG(t);
    const k = keel(t);
    const gn = sheer(t);
    const gf = sheerFar(t);
    const out: Pt[] = [];
    for (const [f, h] of PROF) out.push({ lat: f * B, y: k + h * (gn - k) });
    for (let i = PROF.length - 2; i >= 0; i--) {
      const [f, h] = PROF[i];
      out.push({ lat: -f * B, y: k + h * (gf - k) });
    }
    return out;
  };
  const innerRing = (r: Pt[]): Pt[] =>
    r.map((p, i) => {
      const a0 = r[Math.max(0, i - 1)];
      const a1 = r[Math.min(r.length - 1, i + 1)];
      // outward normal of the section polyline (the ring runs near-top → keel → far-top)
      let nx = -(a1.y - a0.y);
      let ny = a1.lat - a0.lat;
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      const top = i === 0 || i === r.length - 1;
      return { lat: p.lat - nx * SKIN, y: top ? p.y : p.y - ny * SKIN };
    });

  const rings: Pt[][] = [];
  const inners: Pt[][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const r = ring(t);
    rings.push(r);
    const ir = innerRing(r);
    // keep the inner skin inside the outer one even where the beam closes at the bow
    const B = beamG(t);
    for (const p of ir) p.lat = Math.sign(p.lat) * Math.min(Math.abs(p.lat), Math.max(0, B - SKIN));
    inners.push(ir);
  }
  const R = rings[0].length;
  const world = (t: number, p: Pt) => new THREE.Vector3(xOf(t), p.y, centre(t) + p.lat);

  const skin = (src: Pt[][], flip: boolean): THREE.BufferGeometry => {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < R; j++) {
        const w = world(i / N, src[i][j]);
        pos.push(w.x, w.y, w.z);
      }
    }
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < R - 1; j++) {
        const a0 = i * R + j;
        const b0 = a0 + R;
        if (flip) idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
        else idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  const outer = skin(rings, false);
  // make sure the outer skin faces outward (normal of the near side points to +z)
  {
    const nor = outer.getAttribute('normal') as THREE.BufferAttribute;
    const mid = Math.floor(N / 2) * R + 2;
    if (nor.getZ(mid) < 0) {
      const ix = outer.getIndex()!;
      for (let i = 0; i < ix.count; i += 3) {
        const t0 = ix.getX(i + 1);
        ix.setX(i + 1, ix.getX(i + 2));
        ix.setX(i + 2, t0);
      }
      outer.computeVertexNormals();
    }
  }
  const outerMesh = paintedMesh('boat: hull outer skin', outer, hullMat, g);
  // only the near side ever met the painter's eye
  paintToward(outerMesh, eye, (p) => p.z > centre(Math.min(1, Math.max(0, (p.x - XS) / (XB - XS)))) - 0.15);
  {
    // the bow anchor on the near skin where the painted bow is
    let d = 10.2;
    for (let k = 0; k < 6; k++) {
      const p = a.pixel(0.9, 0.749491, d);
      d = -nearSide(Math.min(1, Math.max(0, (p.x - XS) / (XB - XS))));
    }
    a.mark('bow', outerMesh, a.pixel(0.9, 0.749491, d));
  }

  const innerGeo = skin(inners, true);
  {
    const nor = innerGeo.getAttribute('normal') as THREE.BufferAttribute;
    const mid = Math.floor(N / 2) * R + 2;
    if (nor.getZ(mid) > 0) {
      const ix = innerGeo.getIndex()!;
      for (let i = 0; i < ix.count; i += 3) {
        const t0 = ix.getX(i + 1);
        ix.setX(i + 1, ix.getX(i + 2));
        ix.setX(i + 2, t0);
      }
      innerGeo.computeVertexNormals();
    }
  }
  const innerMesh = new THREE.Mesh(innerGeo, inside);
  innerMesh.name = 'boat: inner planking';
  innerMesh.castShadow = true;
  innerMesh.receiveShadow = true;
  g.add(innerMesh);

  /* ---------------- gunwale caps and rails */
  {
    const pos: number[] = [];
    const idx: number[] = [];
    for (const side of [0, R - 1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const o = world(i / N, rings[i][side]);
        const n = world(i / N, inners[i][side]);
        pos.push(o.x, o.y + 0.012, o.z, n.x, n.y + 0.012, n.z);
      }
      for (let i = 0; i < N; i++) {
        const a0 = base + i * 2;
        idx.push(a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // caps face up
    const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
    if (nor.getY(2) < 0) {
      const ix = geo.getIndex()!;
      for (let i = 0; i < ix.count; i += 3) {
        const t0 = ix.getX(i + 1);
        ix.setX(i + 1, ix.getX(i + 2));
        ix.setX(i + 2, t0);
      }
      geo.computeVertexNormals();
    }
    const cap = paintedMesh('boat: gunwale cap', geo, hullMat, g);
    paintToward(cap, eye, (p) => p.z > centre(Math.min(1, Math.max(0, (p.x - XS) / (XB - XS)))));
    const rails: THREE.BufferGeometry[] = [];
    for (const side of [0, R - 1]) {
      for (let i = 0; i < N; i += 2) {
        const p0 = world(i / N, rings[i][side]);
        const p1 = world((i + 2) / N, rings[Math.min(N, i + 2)][side]);
        p0.y += 0.02;
        p1.y += 0.02;
        rails.push(limbGeometry(p0, p1, 0.032, 0.032, 6));
      }
    }
    for (const [k, geo2] of rails.entries()) {
      const m = paintedMesh(`boat: rubbing strake ${k}`, geo2, hullMat, g);
      // the near rail is thin: painted all round
      paintToward(m, eye, (p) => p.z > centre(Math.min(1, Math.max(0, (p.x - XS) / (XB - XS)))), 1.1);
    }
  }

  /* ---------------- transom with its boarding notch, bow stem */
  {
    const r0 = rings[0];
    const shape = (pts: Pt[]): THREE.Vector2[] => {
      const near = pts[0];
      const far = pts[pts.length - 1];
      const ring2 = pts.map((p) => new THREE.Vector2(p.lat, p.y));
      // the top edge: high at the near quarter, notched down to the far gunwale
      ring2.push(new THREE.Vector2(far.lat * 0.4, far.y), new THREE.Vector2(0.02, far.y + 0.02), new THREE.Vector2(0.12, near.y - 0.04), new THREE.Vector2(near.lat * 0.7, near.y));
      return ring2;
    };
    for (const [pts, x, name, flip] of [
      [r0, XS, 'boat: transom (outside)', false],
      [inners[0], XS + 0.01, 'boat: transom (inside)', true],
    ] as Array<[Pt[], number, string, boolean]>) {
      const contour = shape(pts);
      const tris = THREE.ShapeUtils.triangulateShape(contour, []);
      const pos: number[] = [];
      const idx: number[] = [];
      for (const v of contour) pos.push(x, v.y, centre(0) + v.x);
      for (const tr of tris) idx.push(...(flip ? [tr[0], tr[2], tr[1]] : [tr[0], tr[1], tr[2]]));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
      const want = flip ? 1 : -1;
      if (Math.sign(nor.getX(0)) !== want) {
        const ix = geo.getIndex()!;
        for (let i = 0; i < ix.count; i += 3) {
          const t0 = ix.getX(i + 1);
          ix.setX(i + 1, ix.getX(i + 2));
          ix.setX(i + 2, t0);
        }
        geo.computeVertexNormals();
      }
      const m = paintedMesh(name, geo, hullMat, g);
      paintToward(m, eye);
    }
    // stern post and the upturned bow stem
    const sp = paintedMesh('boat: stern post', limbGeometry(new THREE.Vector3(XS - 0.02, keel(0), centre(0) + 0.05), new THREE.Vector3(XS - 0.05, sheer(0) + 0.08, centre(0) + 0.08), 0.05, 0.045, 8), hullMat, g);
    paintToward(sp, eye);
    const stemFoot = new THREE.Vector3(XB - 0.04, keel(1) - 0.02, centre(1));
    const stemTop = new THREE.Vector3(XB + 0.07, sheer(1) + 0.1, centre(1));
    const stem = paintedMesh('boat: bow stem', limbGeometry(stemFoot, stemTop, 0.055, 0.045, 8), hullMat, g);
    paintToward(stem, eye);
  }

  /* ---------------- inside: ribs, thwarts, floor, decks, running board */
  const innerHalf = (t: number, y: number): number => {
    const ir = inners[Math.round(Math.min(1, Math.max(0, t)) * N)];
    // near half of the inner ring: find the lateral at height y
    let best = 0;
    for (let j = 0; j < PROF.length - 1; j++) {
      const p0 = ir[j];
      const p1 = ir[j + 1];
      if ((p0.y - y) * (p1.y - y) <= 0) {
        const s = (y - p0.y) / ((p1.y - p0.y) || 1e-6);
        best = Math.abs(lerp(p0.lat, p1.lat, s));
        break;
      }
    }
    return best;
  };
  const wood: THREE.BufferGeometry[] = [];
  const woodD: THREE.BufferGeometry[] = [];
  const P = (t: number, lat: number, y: number) => new THREE.Vector3(xOf(t), y, centre(t) + lat);
  // ribs
  for (let t = 0.06; t < 0.95; t += 0.075) {
    const i = Math.round(t * N);
    const ir = inners[i];
    for (let j = 0; j < ir.length - 1; j++) {
      const p0 = world(i / N, ir[j]);
      const p1 = world(i / N, ir[j + 1]);
      woodD.push(limbGeometry(p0, p1, 0.028, 0.028, 5));
    }
  }
  // floorboards below the waterline
  for (let t = 0.13; t < 0.86; t += 0.06) {
    const t1 = Math.min(0.86, t + 0.06);
    const w = Math.min(innerHalf(t, FLOOR), innerHalf(t1, FLOOR)) * 2 - 0.04;
    if (w < 0.2) continue;
    for (let k = -2; k <= 2; k++) {
      const lat = (k / 5) * w;
      wood.push(beamGeometry(P(t, lat, FLOOR), P(t1, lat, FLOOR), w / 5 - 0.012, 0.035));
    }
  }
  // thwarts
  for (const t of [0.2, 0.36, 0.52, 0.68]) {
    const w = innerHalf(t, 0.1) * 2;
    wood.push(beamGeometry(P(t, -w / 2, 0.1), P(t, w / 2, 0.1), 0.24, 0.05));
    // knees under each end
    for (const s of [-1, 1]) woodD.push(limbGeometry(P(t, (s * w) / 2 - s * 0.05, -0.1), P(t, (s * w) / 2 - s * 0.03, 0.08), 0.03, 0.03, 5));
  }
  // stern sheets and foredeck
  const deck = (t0: number, t1: number, top: number, name: string) => {
    const parts: THREE.BufferGeometry[] = [];
    for (let t = t0; t < t1 - 1e-6; t += 0.02) {
      const tb = Math.min(t1, t + 0.02);
      const w = Math.min(innerHalf(t, top), innerHalf(tb, top)) * 2 + 0.02;
      if (w < 0.08) continue;
      // (a hair proud of the walking height, clear of the terrain sampled under it)
      parts.push(beamGeometry(P(t, 0, top - 0.012), P(tb, 0, top - 0.012), w, 0.05));
    }
    // support under the deck edge
    const w0 = innerHalf((t0 + t1) / 2, top) * 2;
    parts.push(beamGeometry(P(t1 - 0.005, -w0 / 2, top - 0.2), P(t1 - 0.005, w0 / 2, top - 0.2), 0.06, 0.34));
    for (const [k, geo] of parts.entries()) {
      const m = new THREE.Mesh(geo, deckMat);
      m.name = `${name} ${k}`;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }
  };
  deck(STERN_DECK.t0 + 0.005, STERN_DECK.t1, STERN_DECK.top, 'boat: stern sheets');
  deck(FORE_DECK.t0, FORE_DECK.t1, FORE_DECK.top, 'boat: foredeck');
  // the far running board, on brackets from the floor
  for (let t = RUNNING_BOARD.t0; t < RUNNING_BOARD.t1 - 1e-6; t += 0.025) {
    const tb = Math.min(RUNNING_BOARD.t1, t + 0.025);
    const fa = farSide(t);
    const fb = farSide(tb);
    const ca = centre(t);
    const cb = centre(tb);
    const inA = fa + RUNNING_BOARD.inner - ca;
    const inB = fb + RUNNING_BOARD.inner - cb;
    const outA = Math.max(fa + 0.05, ca - innerHalf(t, RUNNING_BOARD.top)) - ca;
    const outB = Math.max(fb + 0.05, cb - innerHalf(tb, RUNNING_BOARD.top)) - cb;
    const latA = (inA + outA) / 2;
    const latB = (inB + outB) / 2;
    const w = Math.max(0.2, ((inA - outA) + (inB - outB)) / 2);
    wood.push(beamGeometry(P(t, latA, RUNNING_BOARD.top - 0.012), P(tb, latB, RUNNING_BOARD.top - 0.012), w + 0.01, 0.05));
  }
  for (let t = RUNNING_BOARD.t0 + 0.04; t < RUNNING_BOARD.t1; t += 0.11) {
    const lat = farSide(t) + RUNNING_BOARD.inner - 0.06 - centre(t);
    woodD.push(limbGeometry(P(t, lat, FLOOR), P(t, lat, RUNNING_BOARD.top - 0.05), 0.035, 0.035, 6));
  }
  // boarding planks over the transom notch and the far gunwale at the bow
  for (const p of PLANKS) {
    const n = 8;
    for (let i = 0; i < n; i++) {
      const s0 = i / n;
      const s1 = (i + 1) / n;
      const A = new THREE.Vector3(lerp(p.a[0], p.b[0], s0), plankHeight(p, s0) - 0.017, lerp(p.a[1], p.b[1], s0));
      const B = new THREE.Vector3(lerp(p.a[0], p.b[0], s1), plankHeight(p, s1) - 0.017, lerp(p.a[1], p.b[1], s1));
      wood.push(beamGeometry(A, B, p.width - 0.1, 0.06));
    }
    // cleats across the plank
    for (let s = 0.12; s < 0.95; s += 0.2) {
      const cx = lerp(p.a[0], p.b[0], s);
      const cz = lerp(p.a[1], p.b[1], s);
      const dx = p.b[0] - p.a[0];
      const dz = p.b[1] - p.a[1];
      const l = Math.hypot(dx, dz);
      const nx = (-dz / l) * (p.width / 2 - 0.06);
      const nz = (dx / l) * (p.width / 2 - 0.06);
      const y = plankHeight(p, s) + 0.01;
      woodD.push(beamGeometry(new THREE.Vector3(cx - nx, y, cz - nz), new THREE.Vector3(cx + nx, y, cz + nz), 0.05, 0.025));
    }
  }
  const woodMat = a.material(woodLit);
  const woodDMat = a.material(woodDark);
  for (const [k, geo] of wood.entries()) {
    const m = new THREE.Mesh(geo, woodMat);
    m.name = `boat: plank ${k}`;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  for (const [k, geo] of woodD.entries()) {
    const m = new THREE.Mesh(geo, woodDMat);
    m.name = `boat: frame ${k}`;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  /* ---------------- the bow line, coiled and hanging along the near side (painted) */
  {
    const pts: Array<[number, number]> = [
      [0.655, 0.757], [0.68, 0.772], [0.72, 0.785], [0.77, 0.79], [0.82, 0.788], [0.86, 0.782], [0.89, 0.77], [0.903, 0.752],
    ];
    const curvePts = pts.map(([u, v]) => {
      // lay each point just outside the near skin
      let d = 10;
      for (let k = 0; k < 4; k++) {
        const p = a.pixel(u, v, d);
        const t = Math.min(1, Math.max(0, (p.x - XS) / (XB - XS)));
        d = -(nearSide(t) + 0.05);
      }
      return a.pixel(u, v, d);
    });
    // and over the gunwale to a coil on the foredeck
    curvePts.push(P(0.9, 0.05, sheer(0.9) + 0.06), P(0.86, -0.15, FORE_DECK.top + 0.05));
    const curve = new THREE.CatmullRomCurve3(curvePts);
    const rope = paintedMesh('boat: bow line', new THREE.TubeGeometry(curve, 60, 0.022, 6, false), hullMat, g);
    paintToward(rope, eye);
    const coil = new THREE.TorusGeometry(0.17, 0.035, 6, 18);
    coil.rotateX(Math.PI / 2);
    const cp = P(0.86, -0.2, FORE_DECK.top + 0.04);
    coil.translate(cp.x, cp.y, cp.z);
    const c2 = new THREE.TorusGeometry(0.13, 0.03, 6, 16);
    c2.rotateX(Math.PI / 2);
    c2.translate(cp.x, cp.y + 0.05, cp.z);
    for (const [k, geo] of [coil, c2].entries()) {
      const m = paintedMesh(`boat: coil ${k}`, geo, hullMat, g);
      paintNone(m);
    }
  }

  /* ---------------- spare oars over the far side, blades in the water */
  {
    const rnd = seeded(41);
    for (const t of [0.42, 0.64]) {
      const lock = P(t, -(half(t) * 1.03), sheerFar(t) + 0.03);
      const grip = P(t - 0.06, -(half(t) - 0.55), 0.55);
      const blade = P(t + 0.12, -(half(t) + 1.9), -0.12 - rnd() * 0.05);
      const shaftEnd = blade.clone().lerp(lock, 0.18);
      const m = new THREE.Mesh(limbGeometry(grip, shaftEnd, 0.03, 0.028, 8), woodMat);
      m.name = 'boat: spare oar';
      m.castShadow = true;
      g.add(m);
      const bl = new THREE.Mesh(beamGeometry(shaftEnd, blade, 0.15, 0.025), woodMat);
      bl.name = 'boat: oar blade';
      g.add(bl);
    }
  }

  for (const m of [outerMesh]) m.renderOrder = 0;
  return { group: g, hullMat, sheer, innerHalf };
}

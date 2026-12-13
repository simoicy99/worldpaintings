import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import { AX, BACK, BOARD, CEILING, HALF_W, PLANK, POLE, RANGE, TRESTLE, px } from './calib';
import { WOOD, WOOD_LIT, floorMaterial, inside, paintMesh, type Paints } from './paint';

/* ------------------------------------------------------------------ brass chandeliers */

export interface ChandelierSpec {
  name: string;
  x: number;
  z: number;
  /** bottom of the drop finial and top of the stem, metres */
  y0: number;
  y1: number;
  /** span of the candle arms */
  span: number;
  tiers: number;
  arms: number;
}

/**
 * A Dutch brass chandelier: a turned stem with its great ball, tiers of S-scroll arms with drip
 * pans and candles, a crown and the iron rod up into the vault.
 */
export function buildChandelier(a: AtelierContext, s: ChandelierSpec): THREE.Group {
  const g = a.group(`chandelier:${s.name}`);
  const brass: THREE.BufferGeometry[] = [];
  const wax: THREE.BufferGeometry[] = [];
  const h = s.y1 - s.y0;
  const k = s.span / 1.9;
  // a round brass ball at the foot with only a small knob under it, a thin turned stem above
  const prof: Array<[number, number]> = [
    [0.001, s.y0],
    [0.025 * k, s.y0 + 0.01 * h],
    [0.085 * k, s.y0 + 0.032 * h],
    [0.13 * k, s.y0 + 0.07 * h],
    [0.14 * k, s.y0 + 0.11 * h],
    [0.11 * k, s.y0 + 0.15 * h],
    [0.045 * k, s.y0 + 0.19 * h],
    [0.022 * k, s.y0 + 0.23 * h],
    [0.022 * k, s.y0 + 0.5 * h],
    [0.05 * k, s.y0 + 0.54 * h],
    [0.022 * k, s.y0 + 0.58 * h],
    [0.02 * k, s.y0 + 0.74 * h],
    [0.04 * k, s.y0 + 0.78 * h],
    [0.02 * k, s.y0 + 0.82 * h],
    [0.018 * k, s.y0 + 0.95 * h],
    [0.035 * k, s.y1],
    [0.001, s.y1 + 0.04],
  ];
  const stem = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 20);
  stem.translate(s.x, 0, s.z);
  brass.push(stem);
  // turned collars: flat brass rings clamped round the stem between its swells
  for (const f of [0.35, 0.66, 0.88]) {
    const collar = new THREE.TorusGeometry(0.03 * k + 0.004, 0.006 * k + 0.002, 5, 14);
    collar.rotateX(Math.PI / 2);
    collar.translate(s.x, s.y0 + f * h, s.z);
    brass.push(collar);
  }
  for (let t = 0; t < s.tiers; t++) {
    const yA = s.y0 + h * (0.28 + 0.23 * t);
    const R = (s.span / 2) * (1 - 0.18 * t);
    for (let i = 0; i < s.arms; i++) {
      const ang = (i / s.arms) * Math.PI * 2 + t * 0.4;
      const dx = Math.sin(ang);
      const dz = Math.cos(ang);
      const P = (r: number, y: number) => new THREE.Vector3(s.x + dx * r, y, s.z + dz * r);
      const curve = new THREE.CatmullRomCurve3([
        P(0.04 * k, yA + 0.05 * k),
        P(0.2 * R, yA - 0.1 * k),
        P(0.5 * R, yA - 0.2 * k),
        P(0.8 * R, yA - 0.1 * k),
        P(0.97 * R, yA + 0.05 * k),
        P(R, yA + 0.12 * k),
      ]);
      brass.push(new THREE.TubeGeometry(curve, 18, 0.0055 * k + 0.0028, 5, false));
      // a small inner scroll curling back toward the stem
      const scroll = new THREE.CatmullRomCurve3([
        P(0.35 * R, yA - 0.17 * k),
        P(0.3 * R, yA - 0.05 * k),
        P(0.22 * R, yA - 0.02 * k),
        P(0.2 * R, yA - 0.08 * k),
      ]);
      brass.push(new THREE.TubeGeometry(scroll, 8, 0.004 * k + 0.002, 4, false));
      const pan = new THREE.CylinderGeometry(0.04 * k, 0.02 * k, 0.018, 10);
      pan.translate(s.x + dx * R, yA + 0.13 * k, s.z + dz * R);
      brass.push(pan);
      const candle = new THREE.CylinderGeometry(0.011, 0.012, 0.11 * k, 7);
      candle.translate(s.x + dx * R, yA + 0.13 * k + 0.055 * k + 0.009, s.z + dz * R);
      wax.push(candle);
      // the wax cup: a short drip-ring of wax on the pan, the candle standing in it
      const cupWax = new THREE.CylinderGeometry(0.02 * k, 0.014 * k, 0.012, 8);
      cupWax.translate(s.x + dx * R, yA + 0.13 * k + 0.015, s.z + dz * R);
      wax.push(cupWax);
    }
  }
  // crown of small scrolls round the top of the stem
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const c = new THREE.CatmullRomCurve3(
      [0, 0.4, 0.8, 1].map((f) => new THREE.Vector3(s.x + Math.sin(ang) * 0.12 * k * Math.sin(f * 2.6), s.y1 - 0.18 * h + f * 0.16 * h, s.z + Math.cos(ang) * 0.12 * k * Math.sin(f * 2.6))),
    );
    brass.push(new THREE.TubeGeometry(c, 8, 0.005, 4, false));
  }
  const rod = new THREE.CylinderGeometry(0.006, 0.006, CEILING - s.y1, 5);
  rod.translate(s.x, (CEILING + s.y1) / 2, s.z);
  brass.push(rod);
  const mb = mergeGeometries(brass, false);
  const mw = mergeGeometries(wax, false);
  const brassMat = a.material('#a88a4c');
  brassMat.metalness = 0.2;
  brassMat.roughness = 0.5;
  brassMat.emissive = new THREE.Color('#2a1d0c');
  if (mb) {
    const m = new THREE.Mesh(mb, brassMat);
    m.name = `${s.name}:brass`;
    m.castShadow = true;
    g.add(m);
  }
  if (mw) {
    const m = new THREE.Mesh(mw, a.material('#ece3cc'));
    m.name = `${s.name}:candles`;
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/** source outlines of the two painted chandeliers (erased: the brass is modelled) */
export const CHANDELIER_L: Array<[number, number]> = [
  [0.115, 0.375], [0.135, 0.375], [0.16, 0.42], [0.215, 0.43], [0.222, 0.47], [0.21, 0.5],
  [0.226, 0.52], [0.212, 0.555], [0.2, 0.582], [0.15, 0.587], [0.135, 0.612], [0.115, 0.612],
  [0.1, 0.587], [0.02, 0.582], [0.0, 0.565], [0.0, 0.52], [0.02, 0.49], [0.025, 0.46], [0.04, 0.43], [0.09, 0.42],
];
export const CHANDELIER_R: Array<[number, number]> = [
  [0.575, 0.488], [0.6, 0.488], [0.62, 0.518], [0.633, 0.55], [0.622, 0.58], [0.565, 0.58], [0.555, 0.55], [0.565, 0.515],
];

export function buildChandeliers(a: AtelierContext): void {
  // the great three-tier chandelier in the left nave (v 0.38-0.61 at 11 m: 2.7-5.5 m up)
  const L0 = px(0.125, 0.588, 11);
  const L1 = px(0.125, 0.375, 11);
  buildChandelier(a, { name: 'nave', x: L0.x, z: L0.z, y0: L0.y, y1: L1.y, span: 1.88, tiers: 3, arms: 8 });
  // the small one in front of the choir screen
  const R0 = px(0.592, 0.58, 16);
  const R1 = px(0.59, 0.488, 16);
  buildChandelier(a, { name: 'screen', x: R0.x, z: R0.z, y0: R0.y, y1: R1.y, span: 0.95, tiers: 2, arms: 6 });
  // and one over the painter's aisle, behind him (from the back study)
  buildChandelier(a, { name: 'aisle', x: -2.2, z: 3.2, y0: 3.1, y1: 5.4, span: 1.7, tiers: 2, arms: 8 });
}

/* ------------------------------------------------------------------ the grave-digger's gear */

export const GEAR_ERASE: Array<Array<[number, number]>> = [
  // trestle and the plank under it
  [[0.0, 0.878], [0.3, 0.875], [0.345, 0.884], [0.362, 0.905], [0.35, 0.95], [0.31, 1.0], [0.0, 1.0]],
  // the long boards across the bottom
  [[0.3, 0.938], [0.6, 0.932], [0.75, 0.934], [1.0, 0.94], [1.0, 1.0], [0.3, 1.0]],
  // the pole and its bundled head
  [[0.182, 0.856], [0.196, 0.855], [0.372, 0.95], [0.402, 0.992], [0.352, 0.992], [0.178, 0.867]],
];

const inFrame = (u: number, v: number) => u > 0 && u < 1 && v > 0 && v < 1;

export function buildGear(a: AtelierContext, paints: Paints): THREE.Group {
  const g = a.group('grave-gear');
  const keep = (u: number, v: number) => inFrame(u, v) && GEAR_ERASE.some((o) => inside(o, u, v));
  const wood: THREE.BufferGeometry[] = [];
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const b = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, Math.ceil((x1 - x0) / 0.2), 1, Math.ceil((z1 - z0) / 0.2));
    b.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    wood.push(b);
  };
  // the trestle: a thick plank on two splayed pairs of legs with a stretcher
  const T = TRESTLE;
  box(T.x0, T.x1, T.top - 0.06, T.top, T.z0, T.z1);
  for (const x of [T.x0 + 0.25, T.x1 - 0.25]) {
    for (const z of [T.z0 + 0.08, T.z1 - 0.08]) {
      const lean = z < (T.z0 + T.z1) / 2 ? -0.08 : 0.08;
      const leg = new THREE.CylinderGeometry(0.028, 0.032, T.top - 0.06, 6);
      leg.rotateX(lean * 1.4);
      leg.translate(x, (T.top - 0.06) / 2, z + lean * 0.5);
      wood.push(leg);
    }
  }
  box(T.x0 + 0.2, T.x1 - 0.2, 0.08, 0.12, (T.z0 + T.z1) / 2 - 0.03, (T.z0 + T.z1) / 2 + 0.03);
  // the plank on the floor under its front, and the two long boards
  box(PLANK.x0, PLANK.x1, 0, PLANK.top, PLANK.z0, PLANK.z1);
  const B = BOARD;
  const mid = (B.z0 + B.z1) / 2;
  box(B.x0, B.x1, 0, B.top, B.z0, mid - 0.03);
  box(B.x0 + 0.15, B.x1 - 0.1, 0, B.top - 0.015, mid + 0.02, B.z1);
  paintMesh(paints, mergeGeometries(wood.map((w) => w.toNonIndexed()), false)!, { proj: 'orig', keep, patch: WOOD_LIT, light: 0.9 }, g, 'gear-wood');

  // the long pole resting on the trestle's edge, its straw-bound head on the boards
  const h = new THREE.Vector3(...POLE.head);
  const e = new THREE.Vector3(...POLE.end);
  a.limb('pole', [h.x, h.y, h.z], [e.x, e.y, e.z], 0.026, 0.022, '#6e5536', g);
  const dir = h.clone().sub(e).normalize();
  const tip = h.clone().addScaledVector(dir, 0.42);
  a.limb('pole:bundle', [h.x, h.y, h.z], [tip.x, Math.max(0.09, tip.y - 0.06), tip.z], 0.045, 0.06, '#76664b', g);
  for (const f of [0.1, 0.35]) {
    const p = h.clone().lerp(tip, f);
    a.limb('pole:binding', [p.x - dir.x * 0.02, p.y - dir.y * 0.02, p.z - dir.z * 0.02], [p.x + dir.x * 0.02, p.y + dir.y * 0.02, p.z + dir.z * 0.02], 0.052 + f * 0.02, 0.052 + f * 0.02, '#3b2d1e', g);
  }
  // coils of rope lying across the boards
  const ropeMat = a.material('#6f6452');
  const coil = (cx: number, cz: number, r: number, turns: number, y: number, seed: number) => {
    const pts: THREE.Vector3[] = [];
    const n = Math.round(turns * 24);
    for (let i = 0; i <= n; i++) {
      const t = (i / 24) * Math.PI * 2 + seed;
      const rr = r * (1 + 0.12 * Math.sin(t * 1.7 + seed) + 0.05 * (i / n));
      pts.push(new THREE.Vector3(cx + Math.cos(t) * rr * 1.5, y + 0.012 * Math.sin(t * 3 + seed) + 0.01 * (i / n), cz + Math.sin(t) * rr * 0.75));
    }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 3, 0.016, 5, false), ropeMat);
    m.name = 'rope';
    m.castShadow = true;
    g.add(m);
  };
  coil(0.35, -5.95, 0.22, 3.2, B.top + 0.02, 0.3);
  coil(0.95, -6.15, 0.18, 2.4, B.top + 0.02, 1.9);
  const loose = new THREE.CatmullRomCurve3([
    new THREE.Vector3(1.25, B.top + 0.02, -6.1),
    new THREE.Vector3(1.6, B.top + 0.02, -5.95),
    new THREE.Vector3(1.95, B.top + 0.01, -6.2),
    new THREE.Vector3(2.4, 0.016, -6.6),
    new THREE.Vector3(2.7, 0.016, -6.9),
  ]);
  const lm = new THREE.Mesh(new THREE.TubeGeometry(loose, 40, 0.016, 5, false), ropeMat);
  lm.name = 'rope:end';
  lm.castShadow = true;
  g.add(lm);

  a.rectBlock(T.x0, T.z0, T.x1, PLANK.z1);
  a.rectBlock(B.x0, B.z0, B.x1, B.z1);
  return g;
}

/* ------------------------------------------------------------------ the floor */

/** Flagstones over the whole church; inside the frame, the painted floor itself. */
export function buildFloor(a: AtelierContext, paints: Paints): THREE.Mesh {
  const W = HALF_W * 2;
  const front = Math.min(RANGE, BACK * 0.6);
  const D = BACK + front;
  const geo = new THREE.PlaneGeometry(W, D, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.003, (front - BACK) / 2);
  const floor = new THREE.Mesh(geo, floorMaterial(paints, [AX[0], AX[1]]));
  floor.name = 'church-floor';
  floor.receiveShadow = false;
  a.scene.add(floor);
  paints.watch(floor);
  const catcher = new THREE.Mesh(
    geo.clone().translate(0, 0.004, 0),
    new THREE.ShadowMaterial({ opacity: 0.32, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  catcher.name = 'church-floor:shadow';
  catcher.receiveShadow = true;
  catcher.renderOrder = 2;
  a.scene.add(catcher);
  return floor;
}

export { WOOD };

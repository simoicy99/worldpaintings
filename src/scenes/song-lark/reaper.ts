import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Sculpt, blob, insideUV, lerp, paintSource, seeded, sliceLoft, smooth, tube, visiblePoint } from './sculpt';
import * as T from './traces';

/**
 * The reaper. Measured from the canvas with the painter's eye at 1.20 m: her
 * leading foot touches the earth 3.39 m ahead, the trailing toes 3.91 m, so her
 * body stands on the plane 3.62 m forward. At that depth the traced silhouette
 * gives 1.64 m to the crown of the kerchief, 0.41 m across the sleeves, the hem
 * 0.22 m above the earth and the sickle blade 0.20 m long.
 */
export const BODY_DEPTH = 3.62;

export interface Reaper {
  group: THREE.Group;
  body: THREE.Mesh;
  blade: THREE.Mesh;
  foot: THREE.Mesh;
  /** plan footprint for the layout */
  centre: [number, number];
}

const C = (hex: string) => new THREE.Color(hex);

/** Colour with a slight per-vertex variation and a darker underside/back. */
function cloth(base: THREE.Color, th: number, y: number, k: number, seed: number): THREE.Color {
  const back = Math.sin(th) < 0 ? 0.78 : 1;
  const n = 0.93 + 0.07 * Math.sin(y * 91 + th * 7 + seed) * Math.sin(th * 13 + y * 37);
  return base.clone().multiplyScalar(back * n * k);
}

export function buildReaper(a: AtelierContext): Reaper {
  const group = a.group('reaper');
  const D = BODY_DEPTH;
  const yAt = (v: number, d = D) => a.pixel(0.57, v, d).y;

  /* ----- paint sources ----- */
  // Garments and the sickle lend their paint from a patch inside each traced part, so the body's
  // triangles that straddle a boundary between two garments never hide one another; their full
  // outlines are erased from the background below. Forearms and legs keep their whole outlines and
  // the nearer rank, so the cloth behind them never carries their paint once the walk moves off.
  const mSickle = paintSource(a, 'reaper:sickle', T.PATCH.sickle, 3.3, '#57514a');
  const mArmR = paintSource(a, 'reaper:right-forearm', T.ARM_R, 3.33, '#8a6450');
  const mArmL = paintSource(a, 'reaper:left-forearm', T.ARM_L, 3.36, '#7d5a48');
  const mLegF = paintSource(a, 'reaper:leading-leg', T.LEG_FRONT, 3.4, '#8a6652');
  const mApron = paintSource(a, 'reaper:apron', T.PATCH.apron, 3.5, '#33405a');
  const mFace = paintSource(a, 'reaper:face', T.PATCH.face, 3.55, '#9a705c');
  const mBlouse = paintSource(a, 'reaper:blouse', T.PATCH.blouse, 3.56, '#b6b2a6');
  const mSkirt = paintSource(a, 'reaper:skirt', T.PATCH.skirt, 3.6, '#4a3a32');
  const mScarf = paintSource(a, 'reaper:kerchief', T.PATCH.scarf, 3.62, '#6a3c30');
  const mLegB = paintSource(a, 'reaper:trailing-leg', T.LEG_BACK, 3.9, '#7a5a48');
  for (const o of [T.FACE, T.SCARF, T.BLOUSE, T.APRON, T.SKIRT, T.SICKLE]) a.erase(o);
  // The loose wisp of hair beside the knot, past every part's outline: erased with the rest of her,
  // so no stroke of her is left on the far field once the walk moves off.
  a.erase(T.WISP, 4);
  a.erase(T.FIST_GAP, 4);
  // Body guard: her whole standing silhouette as a hidden relief ranked just behind her farthest part.
  // Farther clods, weeds and crop that lie behind her from the painter's eye wear their own colour,
  // never her skirt or apron (the garments lend paint only from patches inside them). Its erased
  // margin matches the garments' own, so the painted crop between her forearms and body is kept.
  paintSource(a, 'reaper:body-guard', T.BODY, 3.95, '#6a5a44');
  mSkirt.side = THREE.DoubleSide;

  const SKIN = C('#a87a62');
  const SKIN_SH = C('#7d5646');
  const SCARF = C('#7a4234');
  const SCARF_DK = C('#4e2a26');
  const LINEN = C('#c9c4b6');
  const INDIGO = C('#34425e');
  const SKIRT = C('#4c3b33');

  /* ----- landmark heights on the body plane ----- */
  const yTop = yAt(0.143);
  const yChin = yAt(0.236);
  const yNeck = yAt(0.268);
  const yShoulder = yAt(0.292);
  const yChest = yAt(0.34);
  const ySleeve = yAt(0.393);
  const yWaist = yAt(0.408);
  const yBelly = yAt(0.47);
  const yApron = yAt(0.54);
  const yKnee = yAt(0.66);
  const yHem = yAt(0.787);

  // [y, front ratio, back ratio]: crown deeper behind, shallow shoulders, apron bunched in front, full skirt
  const keys: Array<[number, number, number]> = [
    [yTop + 0.01, 1.0, 1.1],
    [yChin + 0.01, 1.02, 1.18],
    [yChin - 0.005, 0.95, 0.98],
    [yNeck, 0.92, 0.95],
    [yShoulder, 0.47, 0.42],
    [yChest, 0.58, 0.42],
    [ySleeve, 0.52, 0.46],
    [yWaist, 0.7, 0.6],
    [yBelly, 0.98, 0.64],
    [yApron, 0.84, 0.72],
    [yKnee, 0.8, 0.76],
    [yHem, 0.88, 0.86],
  ];
  const prof = (y: number, col: 1 | 2): number => {
    if (y >= keys[0][0]) return keys[0][col];
    for (let i = 0; i + 1 < keys.length; i++) {
      const [y0] = keys[i];
      const [y1] = keys[i + 1];
      if (y <= y0 && y >= y1) return lerp(keys[i][col], keys[i + 1][col], smooth(0, 1, (y0 - y) / (y0 - y1)));
    }
    return keys[keys.length - 1][col];
  };

  const zoneColor = (y: number, th: number): THREE.Color => {
    if (y > yChin) return cloth(Math.cos(th) < -0.2 && Math.sin(th) > -0.1 ? SKIN : SCARF, th, y, 1, 1);
    if (y > yNeck) return cloth(SKIN, th, y, Math.sin(th) > 0 ? 1 : 0.85, 2);
    if (y > yWaist) return cloth(LINEN, th, y, 1, 3);
    if (y > yApron) return cloth(Math.sin(th) > -0.15 ? INDIGO : SKIRT, th, y, 1, 4);
    return cloth(SKIRT, th, y, 1, 5);
  };

  const slotOf = (c: THREE.Vector3, n: THREE.Vector3): number => {
    // 0 face, 1 kerchief, 2 blouse, 3 apron, 4 skirt
    if (n.z > -0.3) {
      const q = a.project(c);
      if (q) {
        if (insideUV(T.FACE, q.u, q.v)) return 0;
        if (insideUV(T.SCARF, q.u, q.v)) return 1;
        if (insideUV(T.BLOUSE, q.u, q.v)) return 2;
        if (insideUV(T.APRON, q.u, q.v)) return 3;
        if (insideUV(T.SKIRT, q.u, q.v)) return 4;
      }
    }
    if (c.y > yNeck) return c.y > yChin - 0.02 ? 1 : n.z > 0 ? 0 : 1;
    if (c.y > yWaist) return 2;
    if (c.y > yApron) return n.z > 0.15 ? 3 : 4;
    return 4;
  };

  /* ----- the body: one lofted volume from crown to hem ----- */
  const sb = new Sculpt();
  sliceLoft(a, sb, T.BODY, {
    ref: D,
    rings: 120,
    segments: 44,
    // head tipped back to look up at the lark; skirt front carried forward by the leading knee
    depth: (y) => D + (y > yChin ? 0.035 * smooth(yChin, yTop, y) : 0) - (y < yKnee ? 0.04 * smooth(yKnee, yHem, y) : 0),
    front: (y) => prof(y, 1),
    back: (y) => prof(y, 2),
    fold: (y, th) => {
      if (y < yApron) {
        // pleated wool: vertical folds deepening toward the hem
        const t = smooth(yApron, yHem, y);
        return 1 + (0.012 + 0.03 * t) * (0.5 + 0.5 * Math.sin(th * 17 + 0.8 * Math.sin(th * 5)));
      }
      if (y < yWaist) return 1 + 0.02 * (0.5 + 0.5 * Math.sin(th * 11 + y * 40)) * (Math.sin(th) > 0 ? 1 : 0.3);
      if (y < yNeck && y > ySleeve) return 1 + 0.01 * (0.5 + 0.5 * Math.sin(th * 9 + y * 70));
      return 1;
    },
    color: (y, th) => zoneColor(y, th),
    slot: slotOf,
    capTop: true,
    capBottom: false,
  });

  /* ----- kerchief: knot and loose tail behind the neck, folded front edge, hair at the temple ----- */
  const knotRnd = seeded(41);
  sliceLoft(a, sb, T.KNOT, {
    ref: D + 0.06,
    rings: 18,
    segments: 16,
    depth: () => D + 0.06,
    front: () => 0.7,
    back: () => 0.8,
    fold: (y, th) => 1 + 0.06 * (0.5 + 0.5 * Math.sin(th * 5 + y * 120)),
    color: (y, th) => cloth(SCARF_DK, th, y, 1 + 0.1 * knotRnd(), 6),
    slot: () => 1,
  });
  // folded front edge of the kerchief from the forehead round behind the ear
  const fold = [
    [0.531, 0.166],
    [0.55, 0.164],
    [0.568, 0.169],
    [0.583, 0.181],
    [0.591, 0.201],
    [0.596, 0.226],
    [0.606, 0.248],
    [0.617, 0.263],
  ].map(([u, v], i, arr) => {
    const t = i / (arr.length - 1);
    return a.pixel(u + 0.002, v, D - 0.06 + 0.11 * t);
  });
  tube(sb, fold, fold.map((_, i) => 0.011 - i * 0.0006), (i, th) => cloth(SCARF, th, i, 1.08, 7), 8, 1);
  // loose hair at the temple and over the ear, under the kerchief edge
  const hairRnd = seeded(5);
  for (const [u, v, d] of [
    [0.534, 0.172, D - 0.055],
    [0.588, 0.205, D - 0.02],
    [0.592, 0.222, D - 0.005],
  ] as const) {
    const p = a.pixel(u, v, d);
    blob(sb, [p.x, p.y, p.z], [0.016, 0.02, 0.014], hairRnd, () => C('#3a2a22'), 0.3, 1, 1);
  }

  /* ----- face: nose, lips and chin turned up toward the left ----- */
  const faceRnd = seeded(9);
  const nose = a.pixel(0.531, 0.207, D - 0.085);
  blob(sb, [nose.x, nose.y, nose.z], [0.012, 0.02, 0.016], faceRnd, () => SKIN, 0.05, 1, 0);
  const lips = a.pixel(0.537, 0.224, D - 0.07);
  blob(sb, [lips.x, lips.y, lips.z], [0.018, 0.008, 0.012], faceRnd, () => C('#9a5e50'), 0.05, 1, 0);
  const chin = a.pixel(0.545, 0.234, D - 0.06);
  blob(sb, [chin.x, chin.y, chin.z], [0.022, 0.016, 0.02], faceRnd, () => SKIN, 0.05, 1, 0);
  const brow = a.pixel(0.538, 0.19, D - 0.075);
  blob(sb, [brow.x, brow.y, brow.z], [0.03, 0.01, 0.015], faceRnd, () => SKIN_SH, 0.05, 1, 0);

  /* ----- blouse: open collar, gathered cuffs, a fold over the apron band ----- */
  // laid just inside the blouse's traced edge so it never covers the painted throat
  const collar = [
    [0.544, 0.281],
    [0.56, 0.297],
    [0.574, 0.311],
    [0.588, 0.299],
    [0.604, 0.287],
    [0.628, 0.281],
  ].map(([u, v], i) => a.pixel(u, v, D - 0.075 + (i === 2 ? -0.01 : 0)));
  tube(sb, collar, collar.map(() => 0.007), (i, th) => cloth(LINEN, th, i, 1.05, 8), 6, 2);
  const cuff = (u: number, d: number, r: number): void => {
    const c = a.pixel(u, 0.383, d);
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= 16; j++) {
      const th = (j / 16) * Math.PI * 2;
      pts.push(new THREE.Vector3(c.x + Math.cos(th) * r, c.y + 0.004 * Math.sin(th * 6), c.z + Math.sin(th) * r * 0.95));
    }
    tube(sb, pts, pts.map((_, j) => 0.011 + 0.003 * Math.sin(j * 2.3)), (i, th) => cloth(LINEN, th, i, 0.96, 9), 6, 2, 1, false);
  };
  cuff(0.471, D - 0.005, 0.047);
  cuff(0.697, D + 0.005, 0.05);

  /* ----- apron band round the waist and the bow tied at her back ----- */
  {
    const band: THREE.Vector3[] = [];
    const c = a.pixel(0.556, 0.407, D);
    const hw = (a.pixel(0.646, 0.407, D).x - a.pixel(0.466, 0.407, D).x) / 2;
    for (let j = 0; j <= 28; j++) {
      const th = (j / 28) * Math.PI * 2;
      band.push(new THREE.Vector3(c.x + Math.cos(th) * hw * 1.01, c.y, c.z + Math.sin(th) * hw * (Math.sin(th) > 0 ? 0.71 : 0.61)));
    }
    tube(sb, band, band.map(() => 0.012), (i, th) => cloth(INDIGO, th, i, 0.9, 10), 6, 3, 0.5, false);
    const knot: [number, number, number] = [c.x + 0.02, c.y - 0.005, c.z - hw * 0.62 - 0.012];
    const bowRnd = seeded(17);
    blob(sb, knot, [0.022, 0.018, 0.014], bowRnd, () => INDIGO, 0.15, 1, 3);
    for (const s of [-1, 1]) {
      blob(sb, [knot[0] + s * 0.04, knot[1] + 0.004, knot[2] - 0.006], [0.035, 0.018, 0.01], bowRnd, () => INDIGO, 0.2, 1, 3);
      const tail = [new THREE.Vector3(...knot), new THREE.Vector3(knot[0] + s * 0.03, knot[1] - 0.12, knot[2] - 0.015), new THREE.Vector3(knot[0] + s * 0.05, knot[1] - 0.24, knot[2] - 0.008)];
      tube(sb, tail, [0.012, 0.011, 0.01], (i, th) => cloth(INDIGO, th, i, 0.95, 11), 5, 3, 0.35);
    }
  }

  const body = sb.mesh('reaper:body', [mFace, mScarf, mBlouse, mApron, mSkirt], group);

  /* ----- forearms and hands ----- */
  const armR = new Sculpt();
  const yArmTop = yAt(0.395);
  const yArmBot = yAt(0.557);
  sliceLoft(a, armR, T.ARM_R, {
    ref: 3.52,
    rings: 46,
    segments: 16,
    // the sickle hand is carried a little forward of the hip
    depth: (y) => lerp(3.6, 3.47, smooth(yArmTop, yArmBot, y)),
    front: (y) => (y < yAt(0.505) ? 0.85 : 0.9),
    back: () => 0.9,
    color: (y, th) => cloth(SKIN, th, y, Math.sin(th) > 0 ? 1 : 0.85, 12),
    capTop: true,
    capBottom: true,
  });
  // fingers curled round the handle across the front of the fist, thumb along the top
  const fistRnd = seeded(3);
  [0.527, 0.536, 0.544, 0.551].forEach((v, i) => {
    const pts = [a.pixel(0.4, v, 3.455), a.pixel(0.384, v + 0.002, 3.43), a.pixel(0.37, v + 0.003, 3.445), a.pixel(0.368, v + 0.002, 3.47)];
    tube(armR, pts, [0.0085, 0.0085, 0.008, 0.007].map((r) => r * (i === 3 ? 0.85 : 1)), (j, th) => cloth(SKIN, th, j, 0.95, 13), 7);
  });
  const thumb = [a.pixel(0.412, 0.512, 3.46), a.pixel(0.395, 0.516, 3.44), a.pixel(0.38, 0.521, 3.44)];
  tube(armR, thumb, [0.01, 0.009, 0.007], (j, th) => cloth(SKIN, th, j, 1.05, 14), 7);
  const knuckles = a.pixel(0.37, 0.53, 3.47);
  blob(armR, [knuckles.x, knuckles.y, knuckles.z], [0.012, 0.03, 0.022], fistRnd, () => SKIN_SH, 0.1, 1);
  armR.mesh('reaper:right-forearm', mArmR, group);

  const armL = new Sculpt();
  const yLTop = yAt(0.395);
  const yLBot = yAt(0.59);
  sliceLoft(a, armL, T.ARM_L, {
    ref: 3.55,
    rings: 46,
    segments: 16,
    depth: (y) => lerp(3.63, 3.5, smooth(yLTop, yLBot, y)),
    front: () => 0.78,
    back: () => 0.82,
    color: (y, th) => cloth(SKIN, th, y, Math.sin(th) > 0 ? 0.95 : 0.8, 15),
    capTop: true,
    capBottom: true,
  });
  // the open hand: four fingers hanging loosely against the skirt, thumb in front
  [0.624, 0.631, 0.638, 0.645].forEach((u, i) => {
    const pts = [a.pixel(u + 0.012, 0.566, 3.5), a.pixel(u + 0.004, 0.579, 3.49), a.pixel(u, 0.589 - i * 0.001, 3.5)];
    tube(armL, pts, [0.0085, 0.0075, 0.0065], (j, th) => cloth(SKIN, th, j, 0.9, 16), 7);
  });
  const thumbL = [a.pixel(0.657, 0.556, 3.48), a.pixel(0.648, 0.568, 3.465), a.pixel(0.641, 0.575, 3.47)];
  tube(armL, thumbL, [0.0105, 0.009, 0.0075], (j, th) => cloth(SKIN, th, j, 1, 17), 7);
  armL.mesh('reaper:left-forearm', mArmL, group);

  /* ----- sickle: crescent blade ray-extruded from its traced outline, tang, ferrule, wooden handle ----- */
  const sk = new Sculpt();
  const n = T.SICKLE.length;
  const spineEnd = 9; // points 0..9 run along the back (spine), 10.. along the cutting edge
  const bladeDepth = (u: number) => 3.45 - (0.364 - u) * 0.5;
  const front: number[] = [];
  const back: number[] = [];
  T.SICKLE.forEach(([u, v], i) => {
    const d = bladeDepth(u);
    const th = i <= spineEnd ? 0.0045 : 0.0012;
    const p = a.pixel(u, v, d - th / 2);
    const q = a.pixel(u, v, d + th / 2);
    const steel = i <= spineEnd ? C('#5c5650') : C('#a8a49a');
    front.push(sk.vert(p.x, p.y, p.z, steel));
    back.push(sk.vert(q.x, q.y, q.z, steel.clone().multiplyScalar(0.8)));
  });
  const flat = THREE.ShapeUtils.triangulateShape(
    T.SICKLE.map(([u, v]) => new THREE.Vector2(u, -v)),
    [],
  );
  // the front sheet must face the painter (+z); the outline's turning sense decides the winding
  const facesPainter = flat.length > 0 && sk.normalOf(front[flat[0][0]], front[flat[0][1]], front[flat[0][2]]).z > 0;
  for (const [i0, i1, i2] of flat) {
    if (facesPainter) {
      sk.tri(front[i0], front[i1], front[i2]);
      sk.tri(back[i0], back[i2], back[i1]);
    } else {
      sk.tri(front[i0], front[i2], front[i1]);
      sk.tri(back[i0], back[i1], back[i2]);
    }
  }
  // side walls: outward when the outline turns counter-clockwise seen from the painter
  let area = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += sk.pos[front[i] * 3] * sk.pos[front[j] * 3 + 1] - sk.pos[front[j] * 3] * sk.pos[front[i] * 3 + 1];
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if (area > 0) sk.quad(front[i], back[i], back[j], front[j]);
    else sk.quad(front[i], front[j], back[j], back[i]);
  }
  const tang = [a.pixel(0.364, 0.536, 3.452), a.pixel(0.374, 0.537, 3.46)];
  tube(sk, tang, [0.006, 0.006], () => '#4a4440', 6);
  const handle = [a.pixel(0.372, 0.537, 3.462), a.pixel(0.405, 0.54, 3.47), a.pixel(0.442, 0.543, 3.485)];
  tube(sk, handle, [0.0125, 0.014, 0.0135], (i, th) => C('#6a4a32').multiplyScalar(0.9 + 0.1 * Math.sin(th * 3 + i)), 10);
  const ferrule = a.pixel(0.371, 0.537, 3.461);
  tube(sk, [ferrule.clone().add(new THREE.Vector3(-0.006, 0, 0)), ferrule.clone().add(new THREE.Vector3(0.008, 0, 0))], [0.015, 0.015], () => '#6e6860', 10);
  const blade = sk.mesh('reaper:sickle', mSickle, group);

  /* ----- legs: leading shin from the hem to the ankle, trailing leg behind; modelled bare feet ----- */
  const legs = new Sculpt();
  const yShinTop = yAt(0.785, 3.48);
  const yAnkle = yAt(0.875, 3.44);
  sliceLoft(a, legs, T.LEG_FRONT, {
    ref: 3.46,
    vTop: 0.786,
    vBottom: 0.872,
    rings: 18,
    segments: 16,
    depth: (y) => lerp(3.5, 3.44, smooth(yShinTop, yAnkle, y)),
    front: () => 0.92,
    back: () => 1.0,
    color: (y, th) => cloth(SKIN, th, y, Math.sin(th) > 0 ? 1 : 0.82, 18),
    capTop: false,
    capBottom: false,
  });
  // thigh and knee carried up inside the skirt so the leg is whole from below
  const shinTop = a.pixel(0.574, 0.786, 3.5);
  const hip = new THREE.Vector3(shinTop.x - 0.02, yAt(0.6), -3.6);
  tube(legs, [shinTop.clone().add(new THREE.Vector3(0, -0.01, 0)), new THREE.Vector3(shinTop.x - 0.01, yAt(0.7), -3.54), hip], [0.043, 0.05, 0.065], () => SKIN_SH, 12);

  const footMesh = (heel: THREE.Vector3, toe: THREE.Vector3, rise: number, seed: number): void => {
    const ax = toe.clone().sub(heel);
    const len = ax.length();
    ax.normalize();
    const side = new THREE.Vector3(-ax.z, 0, ax.x).normalize();
    const up = new THREE.Vector3().crossVectors(side, ax).normalize();
    const stations = 14;
    const S = 14;
    const rows: number[][] = [];
    for (let i = 0; i <= stations; i++) {
      const s = i / stations;
      const w = 0.022 + 0.022 * smooth(0, 0.62, s) - 0.012 * smooth(0.85, 1, s);
      const h = lerp(0.07, 0.026, smooth(0.12, 0.8, s)) - 0.012 * smooth(0.85, 1, s) + 0.012 * (1 - smooth(0, 0.12, s));
      const c = heel.clone().addScaledVector(ax, len * s);
      c.y = lerp(heel.y, toe.y, s) + rise * (1 - s) * (1 - s);
      const row: number[] = [];
      for (let j = 0; j < S; j++) {
        const th = (j / S) * Math.PI * 2;
        const sn = Math.sin(th);
        const lift = sn > 0 ? sn * h : sn * 0.008; // flat sole
        const p = c.clone().addScaledVector(side, Math.cos(th) * w).addScaledVector(up, lift + 0.009);
        row.push(legs.vert(p.x, p.y, p.z, cloth(SKIN, th, s, sn > 0 ? 1 : 0.7, seed)));
      }
      rows.push(row);
    }
    for (let i = 0; i < stations; i++) {
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        legs.tri(rows[i][j], rows[i + 1][j], rows[i][j1]);
        legs.tri(rows[i][j1], rows[i + 1][j], rows[i + 1][j1]);
      }
    }
    const capEnd = (row: number[], dir: number, at: THREE.Vector3): void => {
      const ci = legs.vert(at.x, at.y + 0.02, at.z, SKIN);
      for (let j = 0; j < S; j++) {
        const j1 = (j + 1) % S;
        if (dir < 0) legs.tri(ci, row[j], row[j1]);
        else legs.tri(ci, row[j1], row[j]);
      }
    };
    capEnd(rows[0], -1, heel.clone().addScaledVector(ax, -0.012));
    capEnd(rows[stations], 1, toe.clone().addScaledVector(ax, 0.006));
    // five toes fanned across the front of the foot
    const toeRnd = seeded(seed);
    for (let k = 0; k < 5; k++) {
      const off = (k - 1.6) * 0.0135;
      const p = toe.clone().addScaledVector(ax, -0.012 - Math.abs(k - 0.4) * 0.006).addScaledVector(side, off).addScaledVector(up, 0.012);
      blob(legs, [p.x, p.y, p.z], [k === 0 ? 0.011 : 0.008, 0.008, k === 0 ? 0.013 : 0.01], toeRnd, () => SKIN, 0.05, 1);
    }
    // ankle bone and heel cord
    const ank = heel.clone().addScaledVector(ax, len * 0.16).addScaledVector(up, 0.065);
    blob(legs, [ank.x, ank.y, ank.z], [0.03, 0.035, 0.03], toeRnd, () => SKIN, 0.05, 1);
  };
  // leading foot flat on the earth, toes toward the painter's left
  const heelF = a.fromGround(0.578, 0.909);
  const toeF = a.fromGround(0.491, 0.923);
  footMesh(heelF, toeF, 0, 21);
  legs.mesh('reaper:leading-leg', mLegF, group);

  const trail = new Sculpt();
  const toeB = a.fromGround(0.527, 0.847);
  const heelB = a.pixel(0.657, 0.824, 3.96);
  heelB.y = Math.max(heelB.y, a.ground(heelB.x, heelB.z) + 0.05);
  // trailing shin from the knee under the skirt to the raised heel
  const kneeB = new THREE.Vector3(heelB.x - 0.05, yAt(0.66), -3.78);
  const ankB = heelB.clone().add(new THREE.Vector3(-0.03, 0.075, 0.02));
  tube(trail, [kneeB, new THREE.Vector3(lerp(kneeB.x, ankB.x, 0.5), lerp(kneeB.y, ankB.y, 0.5), lerp(kneeB.z, ankB.z, 0.55)), ankB], [0.046, 0.044, 0.03], (i, th) => cloth(SKIN, th, i, 0.85, 22), 14);
  {
    // trailing foot: heel off the ground, weight on the ball
    const ax = toeB.clone().sub(heelB);
    const len = ax.length();
    ax.normalize();
    const pts: THREE.Vector3[] = [];
    const rad: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const s = i / 8;
      const p = heelB.clone().addScaledVector(ax, len * s);
      p.y = lerp(heelB.y + 0.025, toeB.y + 0.012, smooth(0, 0.75, s));
      pts.push(p);
      rad.push(lerp(0.03, 0.017, s));
    }
    tube(trail, pts, rad, (i, th) => cloth(SKIN, th, i, 0.8, 23), 12, 0, 0.7);
  }
  trail.mesh('reaper:trailing-leg', mLegB, group);

  const foot = group.getObjectByName('reaper:leading-leg') as THREE.Mesh;

  /* ----- walking: her skirt, the sickle hand and both feet are solid ----- */
  const centre = a.pixel(0.578, 0.6, D);
  a.block(centre.x, -D, 0.27);
  a.block((heelF.x + toeF.x) / 2, (heelF.z + toeF.z) / 2, 0.11);
  a.block((heelB.x + toeB.x) / 2, (heelB.z + toeB.z) / 2, 0.1);
  const tip = a.pixel(0.3, 0.55, 3.42);
  a.block(tip.x, tip.z, 0.12);

  /* ----- landmarks on the visible paint of the objects themselves ----- */
  a.mark('face', body, visiblePoint(a, [body], 0.571092, 0.20303, D - 0.08));
  a.mark('sickle', blade, visiblePoint(a, [blade], 0.253731, 0.550303, bladeDepth(0.2537)));
  a.mark('foot', foot, visiblePoint(a, [foot], 0.519246, 0.90303, 3.42));

  return { group, body, blade, foot, centre: [centre.x, -D] };
}

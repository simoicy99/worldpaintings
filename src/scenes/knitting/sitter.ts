import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Batch, bar, blob, box, paintMaterial, reliefMaterialOf, seeded, tube, wearPaint, type V3 } from './shapes';
import * as T from './traces';

const WOOD = '#a67d3d';
const WOOD_LIGHT = '#bd9450';
const WOOD_DARK = '#75531f';
const RUSH = '#cdb67f';
const RUSH_DARK = '#b0975e';

/**
 * A rush-seated garden chair in its own frame: `o` is the ground point of the
 * reference back post, `s` runs along the back to the other back post, `f` from
 * the back to the front of the seat.
 */
interface ChairFrame {
  o: THREE.Vector3;
  s: THREE.Vector3;
  f: THREE.Vector3;
  width: number;
  depth: number;
  seat: number;
  top: number;
  /** how far the front legs stand in from the seat corners */
  inset: number;
}

function chair(b: Batch, fr: ChairFrame, style: 'finials' | 'slats'): void {
  const P = (sx: number, y: number, fz: number): V3 => [
    fr.o.x + fr.s.x * sx + fr.f.x * fz,
    fr.o.y + y,
    fr.o.z + fr.s.z * sx + fr.f.z * fz,
  ];
  const { width: w, depth: d, seat, top } = fr;
  const bind = (sx: number, y: number, fz: number, r: number) => b.add(bar(P(sx, y - 0.012, fz), P(sx, y + 0.012, fz), r + 0.004, r + 0.004, 8), WOOD_DARK, 0.12);

  for (const sx of [0, w]) {
    // back posts: slightly waisted bamboo-turned legs up to the top of the back
    b.add(bar(P(sx, 0, 0), P(sx, seat, 0), 0.016, 0.015), WOOD, 0.1, WOOD_LIGHT);
    b.add(bar(P(sx, seat, 0), P(sx, top, 0), 0.015, 0.013), WOOD, 0.1, WOOD_LIGHT);
    // front legs stand a little proud of the seat
    const fx = sx === 0 ? fr.inset : w - fr.inset;
    b.add(bar(P(fx, 0, d), P(fx, seat + 0.03, d), 0.015, 0.014), WOOD, 0.1, WOOD_LIGHT);
    b.add(blob(P(fx, seat + 0.038, d), [0.016, 0.011, 0.016], seeded(7), 0.05, 1), WOOD_LIGHT, 0.05);
    for (const y of [0.13, 0.24, seat]) {
      bind(sx, y, 0, 0.015);
      bind(fx, y, d, 0.014);
    }
    // side rails of the seat and two side stretchers
    b.add(bar(P(sx, seat, 0), P(fx, seat, d), 0.012), WOOD, 0.1);
    b.add(bar(P(sx, 0.24, 0), P(fx, 0.24, d), 0.008), WOOD, 0.12);
    b.add(bar(P(sx, 0.13, 0), P(fx, 0.13, d), 0.008), WOOD, 0.12);
  }
  // front and back seat rails, front stretchers, back stretcher
  b.add(bar(P(0, seat, 0), P(w, seat, 0), 0.012), WOOD, 0.1);
  b.add(bar(P(fr.inset, seat, d), P(w - fr.inset, seat, d), 0.012), WOOD, 0.1);
  b.add(bar(P(fr.inset, 0.27, d), P(w - fr.inset, 0.27, d), 0.008), WOOD, 0.12);
  b.add(bar(P(fr.inset, 0.15, d), P(w - fr.inset, 0.15, d), 0.008), WOOD, 0.12);
  b.add(bar(P(0, 0.19, 0), P(w, 0.19, 0), 0.008), WOOD, 0.12);

  // rush seat: a slab with the twisted strands laid across it in the four woven quarters
  const c = P(w / 2, seat + 0.006, d / 2);
  const rotY = Math.atan2(-fr.s.z, fr.s.x);
  b.add(box(c, [w - 0.03, 0.022, d - 0.02], rotY), RUSH, 0.06, RUSH_DARK);
  const strands = 9;
  for (let i = 1; i < strands; i++) {
    const t = i / strands;
    const k = Math.abs(t - 0.5) * 2; // 0 at the middle, 1 at the rails
    // strands parallel to the back, shortening toward the front and back rails
    b.add(bar(P(w * 0.5 * (1 - k) * 0.96 + 0.01, seat + 0.018, d * t), P(w - w * 0.5 * (1 - k) * 0.96 - 0.01, seat + 0.018, d * t), 0.005, 0.005, 5), i % 2 ? RUSH : RUSH_DARK, 0.1);
    // strands parallel to the sides
    b.add(bar(P(w * t, seat + 0.018, d * 0.5 * (1 - k) * 0.96 + 0.01), P(w * t, seat + 0.018, d - d * 0.5 * (1 - k) * 0.96 - 0.01), 0.005, 0.005, 5), i % 2 ? RUSH_DARK : RUSH, 0.1);
  }

  if (style === 'finials') {
    // two plain back rails and turned knobs on the posts
    for (const y of [seat + 0.2, top - 0.09]) {
      b.add(bar(P(0, y, 0), P(w, y, 0), 0.01), WOOD, 0.1);
      bind(0, y, 0, 0.013);
      bind(w, y, 0, 0.013);
    }
    for (const sx of [0, w]) {
      b.add(blob(P(sx, top + 0.01, 0), [0.017, 0.016, 0.017], seeded(11), 0.05, 1), WOOD_LIGHT, 0.05);
      bind(sx, top - 0.03, 0, 0.012);
    }
  } else {
    // crest rail oversailing both posts, a second rail under it, a low rail and four slats between
    const crest = top - 0.018;
    const upper = top - 0.09;
    const lower = seat + 0.09;
    b.add(bar(P(-0.05, crest, 0), P(w + 0.05, crest, 0), 0.018, 0.018, 10), WOOD, 0.1, WOOD_LIGHT);
    b.add(blob(P(-0.054, crest, 0), [0.01, 0.02, 0.02], seeded(3), 0.05, 1), WOOD_DARK, 0.05);
    b.add(blob(P(w + 0.054, crest, 0), [0.01, 0.02, 0.02], seeded(4), 0.05, 1), WOOD_DARK, 0.05);
    b.add(bar(P(0, upper, 0), P(w, upper, 0), 0.01), WOOD, 0.1);
    b.add(bar(P(0, lower, 0), P(w, lower, 0), 0.009), WOOD, 0.1);
    for (const sx of [0, w]) {
      bind(sx, crest, 0, 0.016);
      bind(sx, upper, 0, 0.013);
      bind(sx, lower, 0, 0.014);
    }
    for (let i = 1; i <= 4; i++) {
      const sx = (w * i) / 5;
      b.add(bar(P(sx, lower, 0), P(sx, upper, 0), 0.0065, 0.0065, 6), WOOD, 0.12, WOOD_DARK);
      bind(sx, lower + (upper - lower) * 0.78, 0, 0.005);
      bind(sx, lower + (upper - lower) * 0.4, 0, 0.005);
    }
  }
}

/** Skirt hem below the bottom of the canvas: a pleated bell from the knees to the gravel. */
function hem(centre: V3, rx: number, rz: number, yTop: number, drift: [number, number]): THREE.BufferGeometry {
  const rings = 7;
  const seg = 44;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < rings; k++) {
    const t = k / (rings - 1);
    const y = yTop + (0.02 - yTop) * t;
    const flare = 1 + 0.24 * t * t + 0.05 * t;
    for (let j = 0; j < seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      const pleat = 1 + (0.035 + 0.055 * t) * Math.sin(th * 9 + k * 0.35) + 0.03 * t * Math.sin(th * 4 + 1.3);
      pos.push(centre[0] + drift[0] * t + Math.cos(th) * rx * flare * pleat, y, centre[2] + drift[1] * t + Math.sin(th) * rz * flare * pleat);
    }
  }
  for (let k = 0; k + 1 < rings; k++) {
    for (let j = 0; j < seg; j++) {
      const j1 = (j + 1) % seg;
      const p0 = k * seg + j;
      const p1 = k * seg + j1;
      idx.push(p0, p1, p0 + seg, p1, p1 + seg, p0 + seg);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The sitter, the chair under her and the empty chair beside her. */
export function buildSitterAndChairs(a: AtelierContext): void {
  /* ---------------------------------------------------------------- occupied chair */
  // near back post: its painted top is at (0.2475, 0.512), 2.24 m ahead, which makes it 0.87 m tall
  const postTop = a.pixel(0.2475, 0.512, 2.24);
  const facing = new THREE.Vector3(0.829, 0, 0.559); // she faces right and a little toward the painter
  const along = new THREE.Vector3(0.559, 0, -0.829);
  const hers: ChairFrame = {
    o: new THREE.Vector3(postTop.x, a.ground(postTop.x, postTop.z), postTop.z),
    s: along,
    f: facing,
    width: 0.4,
    depth: 0.35,
    seat: 0.43,
    top: postTop.y - a.ground(postTop.x, postTop.z),
    inset: 0.045,
  };
  const occupied = a.group('occupied-chair');
  const herWood = new Batch(seeded(21));
  chair(herWood, hers, 'finials');
  // the blue and red ribbon tied round the top of the near post
  herWood.add(blob([postTop.x - 0.008, postTop.y - 0.004, postTop.z + 0.014], [0.019, 0.01, 0.014], seeded(5), 0.3, 1), '#a9add0', 0.1, '#a1484a');
  // the chair wears the canvas's own strokes on the side the painter saw (declared just behind the figure,
  // so nothing of her paint travels on it)
  const herMesh = herWood.mesh(a, 'occupied-chair:wood', occupied, false, paintMaterial(a, 'occupied-chair', T.CHAIR_HER, 2.27, WOOD));
  if (herMesh) wearPaint(herMesh, a.eye, 0.8);
  const seatC = hers.o.clone().addScaledVector(along, 0.2).addScaledVector(facing, 0.18);
  a.block(seatC.x, seatC.z, 0.34);
  // premeasured landmark: on its measured ray at the depth of the post it names
  a.mark('left-chair', occupied, a.pixel(T.ANCHOR.leftChair[0], T.ANCHOR.leftChair[1], 2.24));

  /* ---------------------------------------------------------------- sitter: traced volumes */
  // head, body, lap and basket are separate closed volumes, each as deep as that part of her
  a.relief({ name: 'sitter-head', outline: T.HEAD, depth: 2.29, thickness: 0.15, color: '#c4a385', shape: 'rounded', relief: 0.45, base: false });
  const torso = a.relief({ name: 'sitter', outline: T.BODY, depth: 2.26, thickness: 0.34, color: '#b9a47c', shape: 'cloth', relief: 0.4, base: false });
  a.relief({ name: 'sitter-skirt', outline: T.LAP, depth: 2.03, thickness: 0.44, color: '#d2bdb6', shape: 'cloth', relief: 0.3, base: true });
  const basket = a.relief({ name: 'work-basket', outline: T.BASKET, depth: 1.9, thickness: 0.22, color: '#b98a5e', shape: 'rounded', relief: 0.5, base: false });
  const hand = a.pixel(T.ANCHOR.hand[0], T.ANCHOR.hand[1], 2.14);
  a.mark('hand', torso, hand);

  /* ---------------------------------------------------------------- straw hat, modelled */
  // A real boater fitted to the painted ellipse: brim 0.31 m across tipped toward the painter and
  // forward with her bowed head, low crown, ribbon and bow. It wears the canvas where the painter saw it.
  const hatGroup = a.group('sitter-hat');
  const hc = a.pixel(0.431, 0.215, 2.31);
  const hn = new THREE.Vector3(0.249, 0.83, 0.498).normalize();
  const at = (k: number, v = new THREE.Vector3()): V3 => {
    v.copy(hc).addScaledVector(hn, k);
    return [v.x, v.y, v.z];
  };
  const straw = new Batch(seeded(31));
  straw.add(bar(at(-0.006), at(0.006), 0.157, 0.155, 44), '#d0b27a', 0.08, '#b99a62');
  straw.add(bar(at(0.006), at(0.08), 0.085, 0.079, 30), '#d0b27a', 0.08, '#b99a62');
  straw.add(bar(at(0.008), at(0.042), 0.088, 0.086, 30), '#8a3b36', 0.1, '#6d2f2d');
  // bow and loose ribbon ends toward her face, the grey feather standing behind them
  const side = new THREE.Vector3().crossVectors(hn, facing).normalize();
  const fwd = new THREE.Vector3().crossVectors(side, hn).normalize();
  for (const [f, sd, k, r, c] of [
    [0.1, 0.03, 0.045, 0.04, '#8a3b36'],
    [0.085, -0.045, 0.04, 0.036, '#a1484a'],
    [0.12, -0.01, 0.02, 0.03, '#9aa0bd'],
    [0.05, 0.07, 0.05, 0.03, '#9aa0bd'],
  ] as [number, number, number, number, string][]) {
    const q = hc.clone().addScaledVector(fwd, f).addScaledVector(side, sd).addScaledVector(hn, k);
    straw.add(blob([q.x, q.y, q.z], [r * 1.2, r * 0.6, r], seeded(Math.round(f * 1000)), 0.3, 1), c, 0.1);
  }
  // the head the hat sits on, her pinned-up hair at the nape, and her neck down into the collar
  const skull = hc.clone().addScaledVector(hn, -0.075).addScaledVector(fwd, 0.012);
  straw.add(blob([skull.x, skull.y, skull.z], [0.082, 0.095, 0.078], seeded(35), 0.06, 2), '#7c5e3a', 0.1, '#96744a');
  const bun = skull.clone().addScaledVector(fwd, -0.075).addScaledVector(hn, -0.02);
  straw.add(blob([bun.x, bun.y, bun.z], [0.05, 0.045, 0.05], seeded(36), 0.2, 1), '#6d5030', 0.1);
  straw.add(bar([skull.x - facing.x * 0.02, skull.y - 0.19, skull.z - facing.z * 0.02], [skull.x, skull.y - 0.05, skull.z], 0.05, 0.042, 10), '#c9a286', 0.06);
  const fb = hc.clone().addScaledVector(fwd, 0.04).addScaledVector(hn, 0.07);
  straw.add(bar([fb.x, fb.y, fb.z], [fb.x + 0.03, fb.y + 0.1, fb.z - 0.03], 0.016, 0.004, 6), '#9ea3ad', 0.1);
  const hatMesh = straw.mesh(a, 'sitter-hat:straw', hatGroup, false, paintMaterial(a, 'sitter-hat', T.HAT, 2.25, '#c6aa78'));
  if (hatMesh) wearPaint(hatMesh, a.eye, 1);
  a.mark('hat', hatGroup, a.pixel(T.ANCHOR.hat[0], T.ANCHOR.hat[1], 2.335));

  /* ---------------------------------------------------------------- shoulders and arms, modelled */
  // points on the canvas carried to a plane parallel to her profile, `off` metres toward her left
  const seatMid = seatC.clone();
  const sag = (u: number, v: number, off: number): V3 => {
    const far = a.pixel(u, v, 2.3);
    const dir = far.sub(a.eye);
    const t = (off - a.eye.clone().sub(seatMid).dot(along)) / dir.dot(along);
    return [a.eye.x + dir.x * t, a.eye.y + dir.y * t, a.eye.z + dir.z * t];
  };
  const arms = new Batch(seeded(32));
  for (const sgn of [-1, 1]) {
    // -1 is her right arm, toward the painter; +1 her left arm on the far side
    const shoulder = sag(0.338, 0.398, sgn * 0.155);
    const elbow = sag(0.3, 0.5, sgn * 0.165);
    const wrist = sag(0.452, 0.558, sgn * 0.085);
    const knuckles = sag(0.503, 0.54, sgn * 0.035);
    arms.add(blob(shoulder, [0.075, 0.06, 0.07], seeded(60 + sgn), 0.12, 2), '#ffffff', 0);
    arms.add(tube([shoulder, [(shoulder[0] + elbow[0]) / 2 - 0.01, (shoulder[1] + elbow[1]) / 2, (shoulder[2] + elbow[2]) / 2], elbow], 0.058, 0.05, 9), '#ffffff', 0);
    arms.add(blob(elbow, [0.052, 0.05, 0.052], seeded(62 + sgn), 0.08, 1), '#ffffff', 0);
    arms.add(tube([elbow, [(elbow[0] + wrist[0]) / 2, (elbow[1] + wrist[1]) / 2 - 0.012, (elbow[2] + wrist[2]) / 2], wrist], 0.05, 0.034, 9), '#ffffff', 0);
    arms.add(tube([wrist, knuckles], 0.03, 0.024, 8), '#ffffff', 0);
    arms.add(blob(knuckles, [0.032, 0.026, 0.03], seeded(64 + sgn), 0.1, 1), '#ffffff', 0);
  }
  const bodyPaint = reliefMaterialOf(torso);
  if (bodyPaint) {
    const armMesh = arms.mesh(a, 'sitter:arms', torso, false, bodyPaint, true);
    if (armMesh) wearPaint(armMesh, a.eye, 1);
  }

  /* ---------------------------------------------------------------- modelled below and around the paint */
  const cloth = new Batch(seeded(33));
  // the canvas cuts her skirt 0.3 m above the gravel: the hem, pleated, carries it to the ground
  const rimL = a.pixel(0.462, 0.992, 2.03);
  const rimR = a.pixel(0.718, 0.992, 2.03);
  const cx = (rimL.x + rimR.x) / 2;
  const half = (rimR.x - rimL.x) / 2;
  cloth.add(hem([cx, 0, -2.07], half * 0.98, 0.2, rimL.y + 0.03, [facing.x * 0.05, facing.z * 0.05]), '#d8c3be', 0.07, '#c2a9a8');
  const sitterParts = a.group('sitter-modelled');
  cloth.mesh(a, 'sitter:hem', sitterParts);

  const small = new Batch(seeded(34));
  // toes of both shoes under the hem
  for (const side of [-0.075, 0.07]) {
    const p = new THREE.Vector3(cx, 0, -2.07).addScaledVector(facing, 0.27).addScaledVector(along, side);
    small.add(blob([p.x, 0.035, p.z], [0.085, 0.035, 0.05], seeded(40 + side * 100), 0.12, 1), '#4b3a31', 0.1);
  }
  // two needles crossing in her hands
  small.add(bar([hand.x - 0.03, hand.y + 0.02, hand.z + 0.03], [hand.x + 0.1, hand.y - 0.02, hand.z + 0.06], 0.0019, 0.0014, 5), '#cfc4ad', 0.04);
  small.add(bar([hand.x - 0.01, hand.y - 0.02, hand.z + 0.04], [hand.x + 0.09, hand.y + 0.03, hand.z + 0.07], 0.0019, 0.0014, 5), '#cfc4ad', 0.04);
  small.mesh(a, 'sitter:needles-shoes', sitterParts);
  void basket;

  /* ---------------------------------------------------------------- empty chair */
  // The crest's left corner is the premeasured anchor. The chair stands with its back to the
  // painter, its back along X at z = -2.15 and its seat beyond; it leans 3 degrees on the gravel,
  // as its painted post does.
  const corner = a.pixel(T.ANCHOR.chairBack[0], T.ANCHOR.chairBack[1], 2.13);
  const pivot = new THREE.Vector3(corner.x, corner.y, -2.15);
  const empty = a.group('empty-chair');
  empty.position.copy(pivot);
  empty.rotation.z = (3 * Math.PI) / 180;
  const crestY = corner.y - a.ground(pivot.x, pivot.z) + 0.012;
  const theirs: ChairFrame = {
    o: new THREE.Vector3(0, -(corner.y - a.ground(pivot.x, pivot.z)), 0),
    s: new THREE.Vector3(1, 0, 0),
    f: new THREE.Vector3(0, 0, -1),
    width: 0.42,
    depth: 0.33,
    seat: 0.43,
    top: crestY + 0.018,
    inset: 0,
  };
  const wood = new Batch(seeded(22));
  chair(wood, theirs, 'slats');
  const [first, ...rest] = T.CHAIR_EMPTY;
  const emptyMesh = wood.mesh(a, 'empty-chair:wood', empty, false, paintMaterial(a, 'empty-chair', first, 2.15, WOOD));
  for (const ring of rest) a.erase(ring);
  if (emptyMesh) wearPaint(emptyMesh, a.eye, 0.8);
  a.block(pivot.x + 0.21, pivot.z - 0.165, 0.29);
  a.mark('chair-back', empty, corner);
}

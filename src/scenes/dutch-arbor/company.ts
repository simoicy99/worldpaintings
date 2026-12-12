import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import {
  V,
  brushed,
  column,
  cylinder,
  ellipsoid,
  fitHead,
  handPrims,
  headPoint,
  limb,
  carve,
  hairFall,
  loadHead,
  noise3,
  striped,
  type HeadSpec,
  type Prim,
  type Section,
  Studio,
} from './figure';
import { COMPANION, JUG, MAN_BODY, MAN_FAR_LEG, MAN_NEAR_LEG, WOMAN } from './traces';

/**
 * De Hooch's three sitters as solid, continuous figures (see figure.ts): the serving woman in her
 * linen hood and fur-trimmed red jacket with the roemer and the stoneware jug, the smoker on the
 * ladder-back chair in profile, and his companion behind the table. Heads are placed by fitting the
 * neutral head's eyes, nose, mouth and chin to the painted ones; bodies follow the traced contours row
 * by row. Designed pigment (seen where the painter did not look) keeps the panel's quiet daylight:
 * warm flesh, madder-red wool with cream fur, greyed linen, a buff-and-umber striped doublet.
 */

const FIG = { fov: 38, pitch: -3.15 };

export async function buildCompany(a: AtelierContext): Promise<Studio> {
  const H = await loadHead();
  const studio = new Studio(a, FIG);
  const P = (u: number, v: number, d: number) => a.pixel(u, v, d);

  /* ================================================================ the serving woman */
  const WD = 3.8;
  const woman = studio.figure('woman', { outlines: [WOMAN, JUG], depth: WD, margin: 0.003 });
  {
    const SKIN = brushed('#c4936a', '#a87652', 30, 0.5);
    const RED = brushed('#8e2b20', '#5f1913', 16, 0.65, [1, 0.35, 1]);
    const FUR = brushed('#dcd4c0', '#b9ae96', 55, 0.7);
    const LINEN = brushed('#dcd6c4', '#b8b09c', 24, 0.55, [1, 0.5, 1]);
    const SATIN = (p: THREE.Vector3) => {
      // greyed satin: long vertical folds catching the light from the left
      const c = new THREE.Color('#463f32');
      return c.lerp(new THREE.Color('#7b715c'), 0.5 + 0.5 * Math.sin(p.x * 38 + p.z * 21 + Math.sin(p.y * 6) * 0.8)).multiplyScalar(0.92 + 0.12 * noise3(p.x * 40, p.y * 7, p.z * 40));
    };
    // head: fitted to her painted eyes, nose, mouth and chin (bowed and turned toward the glass)
    const fit = fitHead(a, { eyeR: [0.4363, 0.3419], eyeL: [0.4563, 0.348], nose: [0.4457, 0.3585], mouth: [0.4422, 0.3655], chin: [0.4375, 0.3787] }, WD - 0.02, { yaw: 0.7, bow: 0.35, height: 0.205 });
    const head: HeadSpec = {
      center: fit.center,
      facing: fit.facing,
      bow: fit.bow,
      roll: fit.roll,
      height: fit.height,
      scale: [0.96, 1, 0.98],
      paint: { skin: '#c79770', shade: '#7c573c', lip: '#a65445', brow: '#6e5038', iris: '#3c2c1e', cheek: '#c67358', white: '#d3cab6', hair: { color: '#5a4030', thick: 0.012, line: 0.33 } },
    };
    woman.head(H, head);
    const hp = (x: number, y: number, z: number) => headPoint(head, V(x, y, z));
    const h = head.height;
    // linen hood: a soft cap round the skull, cut open round the face, falling onto the shoulders
    const SHADE_LINEN = (p: THREE.Vector3) => {
      // folds radiating from the gathered back of the hood: light ridges, grey troughs
      const q = p.clone().sub(hp(0, 0.05, -0.45));
      const ang = Math.atan2(q.y, q.x);
      return LINEN(p).multiplyScalar(0.8 + 0.2 * Math.cos(ang * 9 + q.length() * 30));
    };
    const hood: Prim[] = [
      ellipsoid(hp(0, 0.1, -0.06), [0.47 * h, 0.5 * h, 0.5 * h], SHADE_LINEN, 0.02),
      limb(hp(0, 0.28, -0.1), hp(0, -0.35, -0.38), 0.4 * h, 0.36 * h, SHADE_LINEN, { k: 0.03, folds: { n: 9, amp: 0.008 } }),
      // the gathered knot of linen at the back and the lappets falling on the shoulders
      ellipsoid(hp(0, 0.02, -0.5), [0.1 * h, 0.12 * h, 0.08 * h], SHADE_LINEN, 0.02),
      limb(hp(-0.3, -0.35, -0.15), hp(-0.42, -0.95, -0.2), 0.18 * h, 0.26 * h, SHADE_LINEN, { k: 0.03, folds: { n: 5, amp: 0.006 } }),
      limb(hp(0.3, -0.35, -0.15), hp(0.38, -0.85, -0.2), 0.16 * h, 0.2 * h, SHADE_LINEN, { k: 0.03, folds: { n: 5, amp: 0.006 } }),
      carve(ellipsoid(hp(0, -0.12, 0.5), [0.34 * h, 0.5 * h, 0.36 * h], LINEN, 0.02)),
    ];
    woman.body(hood, 0.008);
    // a blue ribbon knotted under the chin
    const knot = hp(0.02, -0.62, 0.22);
    woman.body([ellipsoid(knot, [0.022, 0.012, 0.016], '#4d6f96', 0.004), limb(knot, knot.clone().add(V(-0.03, -0.03, 0.01)), 0.006, 0.004, '#4d6f96', { k: 0.004 }), limb(knot, knot.clone().add(V(0.02, -0.035, 0.012)), 0.006, 0.004, '#3f5f86', { k: 0.004 })], 0.004);

    // body: torso and skirt lofted through the traced widths (v, left u, right u, front, back)
    type Row = [number, number, number, number, number];
    const rows: Row[] = [
      [0.405, 0.4, 0.455, 0.06, 0.07],
      [0.415, 0.37, 0.47, 0.08, 0.1],
      [0.432, 0.345, 0.482, 0.1, 0.12],
      [0.46, 0.335, 0.488, 0.11, 0.13],
      [0.5, 0.33, 0.492, 0.105, 0.125],
      [0.55, 0.328, 0.497, 0.1, 0.12],
      [0.6, 0.322, 0.505, 0.115, 0.14],
      [0.628, 0.318, 0.512, 0.125, 0.15],
      [0.648, 0.316, 0.515, 0.13, 0.155],
      [0.664, 0.328, 0.5, 0.13, 0.15],
      [0.7, 0.328, 0.505, 0.15, 0.17],
      [0.76, 0.322, 0.513, 0.17, 0.19],
      [0.83, 0.316, 0.524, 0.19, 0.21],
      [0.88, 0.317, 0.53, 0.2, 0.22],
      [0.905, 0.32, 0.53, 0.2, 0.22],
    ];
    const sec = (r: Row): Section => {
      const l = P(r[1], r[0], WD);
      const rr = P(r[2], r[0], WD);
      return { y: l.y, x: (l.x + rr.x) / 2, z: -WD + (r[4] - r[3]) / 2 - 0.02, w: (rr.x - l.x) / 2, front: (r[3] + r[4]) / 2, back: (r[3] + r[4]) / 2 };
    };
    const jacket = rows.filter((r) => r[0] <= 0.648).map(sec);
    const skirtRows = rows.filter((r) => r[0] >= 0.648).map(sec);
    const xFront = (p: THREE.Vector3) => p.x - P(0.46, 0.5, WD).x;
    // the jacket opens down her front (toward the man): cream fur along its edges, the chemise between
    const jacketPaint = (p: THREE.Vector3) => {
      const f = xFront(p) + (p.z + WD) * 0.5;
      if (f > 0.035 && f < 0.07 && p.y > P(0.5, 0.63, WD).y) return FUR(p);
      if (f >= 0.07 && p.y > P(0.5, 0.63, WD).y) return LINEN(p);
      return RED(p);
    };
    const body: Prim[] = [
      column(jacket, jacketPaint, { k: 0.03, round: 0.02 }),
      column(skirtRows, SATIN, { k: 0.03, folds: { n: 9, amp: 0.018 } }),
      // fur hem of the jacket
      column(
        [0.628, 0.64, 0.655].map((v) => {
          const s = sec([v, 0.302, 0.52, 0.15, 0.17]);
          return s;
        }),
        FUR,
        { k: 0.01, rank: 2 },
      ),
      // neck into the hood and collar
      limb(hp(0, -0.55, -0.05), P(0.43, 0.41, WD + 0.02), 0.045, 0.05, SKIN, { k: 0.02 }),
      ellipsoid(P(0.425, 0.405, WD - 0.02), [0.1, 0.03, 0.09], LINEN, 0.02, undefined, 1),
      // the shoe at the hem
      ellipsoid(P(0.44, 0.918, WD - 0.13), [0.045, 0.03, 0.08], '#cfc7b0', 0.01, undefined, 2),
    ];
    // lowered arm (her right, image left): sleeve to the fur cuff at the elbow, forearm across to the jug
    const s1 = P(0.35, 0.445, WD + 0.02);
    const e1 = P(0.315, 0.64, WD - 0.02);
    const w1 = P(0.405, 0.668, WD - 0.16);
    body.push(
      limb(s1, e1, 0.068, 0.062, RED, { k: 0.03, folds: { n: 5, amp: 0.006 } }),
      limb(e1.clone().add(V(0, 0.02, 0)), e1.clone().add(V(0.015, -0.03, 0.02)), 0.07, 0.07, FUR, { k: 0.01, rank: 2 }),
      limb(e1, w1, 0.04, 0.03, SKIN, { k: 0.015 }),
    );
    // raised arm (her left): sleeve down to the cuff at the elbow, bare forearm up to the glass
    const s2 = P(0.48, 0.445, WD + 0.03);
    const e2 = P(0.515, 0.6, WD - 0.05);
    const w2 = P(0.533, 0.49, WD - 0.1);
    body.push(
      limb(s2, e2, 0.062, 0.058, RED, { k: 0.03, folds: { n: 5, amp: 0.006 } }),
      limb(e2.clone().add(V(-0.008, 0.02, 0)), e2.clone().add(V(0.004, -0.012, 0.006)), 0.05, 0.052, FUR, { k: 0.01, rank: 2 }),
      limb(e2, w2, 0.038, 0.028, SKIN, { k: 0.015 }),
    );
    woman.body(body, 0.011);
    // her hands: the left closed round the roemer stem, the right through the jug handle
    const stem = P(0.533, 0.462, WD - 0.11);
    woman.body([...handPrims({ wrist: w2, dir: stem.clone().sub(w2).add(V(-0.02, 0, 0.02)), back: V(1, 0, 0.3), size: 0.85, curl: 0.85, thumb: -1, skin: SKIN })], 0.004);
    const jh = P(0.425, 0.664, 3.64);
    woman.body([...handPrims({ wrist: w1, dir: jh.clone().sub(w1), back: V(-0.2, 0.3, 1), size: 0.85, curl: 0.9, skin: SKIN })], 0.004);
    // the roemer: green glass bowl on a hollow stem with prunts, the wine showing through
    const bowl = P(0.528, 0.428, WD - 0.11);
    woman.body(
      [
        ellipsoid(bowl, [0.032, 0.035, 0.032], (p) => (p.y < bowl.y + 0.008 ? new THREE.Color('#8a7a2a') : new THREE.Color('#9a9a7a')), 0.004),
        cylinder(bowl.clone().add(V(0, -0.02, 0)), stem.clone().add(V(0, -0.03, 0)), 0.016, brushed('#5a6a3a', '#9aa070', 90, 0.6), 0.004, 0.006),
        cylinder(stem.clone().add(V(0, -0.035, 0)), stem.clone().add(V(0, -0.045, 0)), 0.026, '#56653a', 0.003, 0.004),
      ],
      0.004,
    );
    // stoneware jug: round belly, neck, rim and loop handle
    const jc = P(0.41, 0.708, 3.62);
    const JUGP = brushed('#c9c3b2', '#9c9584', 35, 0.6);
    woman.body(
      [
        ellipsoid(jc, [0.07, 0.068, 0.07], JUGP, 0.02),
        limb(jc.clone().add(V(0, 0.05, 0)), jc.clone().add(V(0.01, 0.12, 0)), 0.032, 0.026, JUGP, { k: 0.02 }),
        cylinder(jc.clone().add(V(0.01, 0.115, 0)), jc.clone().add(V(0.012, 0.135, 0)), 0.032, '#b5af9e', 0.004, 0.006),
        carve(cylinder(jc.clone().add(V(0.012, 0.11, 0)), jc.clone().add(V(0.012, 0.15, 0)), 0.022, JUGP, 0.003, 0.003)),
        limb(jc.clone().add(V(0.055, 0.1, 0)), jc.clone().add(V(0.085, 0.07, 0)), 0.008, 0.008, JUGP, { k: 0.008 }),
        limb(jc.clone().add(V(0.085, 0.07, 0)), jc.clone().add(V(0.065, 0.02, 0)), 0.008, 0.008, JUGP, { k: 0.008 }),
        cylinder(jc.clone().add(V(0, -0.075, 0)), jc.clone().add(V(0, -0.06, 0)), 0.045, '#a9a392', 0.004, 0.01),
      ],
      0.006,
    );
    a.mark('bonnet', woman.group, P(0.425442, 0.306061, WD - 0.03));
    a.mark('jug', woman.group, P(0.403534, 0.708485, 3.62 - 0.04));
    a.block(-0.14, -3.86, 0.24);
  }

  /* ================================================================ the smoker on the ladder-back chair */
  const MD = 3.85;
  const man = studio.figure('man', { outlines: [MAN_BODY, MAN_NEAR_LEG, MAN_FAR_LEG], depth: MD, margin: 0.003 });
  {
    const SKIN = brushed('#c08d64', '#9a6a48', 30, 0.5);
    const DOUBLET = striped('#86653f', '#3b2a18', 0.021, 0.35, 0.34);
    const BREECH = brushed('#6e5539', '#4a3826', 14, 0.6, [1, 0.4, 1]);
    const HOSE = brushed('#bf4f22', '#8e3418', 20, 0.5);
    const LINENP = brushed('#d8d2c0', '#aaa290', 40, 0.6);
    const HAIR = brushed('#523a26', '#33241a', 30, 0.7, [1, 0.25, 1]);
    const fit = fitHead(a, { nose: [0.7375, 0.4611], eyeL: [0.7515, 0.4486], mouth: [0.744, 0.4728], chin: [0.7464, 0.482] }, MD + 0.03, { yaw: -1.65, bow: -0.15, height: 0.2, stiff: 1e-3 });
    const head: HeadSpec = {
      center: fit.center,
      facing: fit.facing,
      bow: fit.bow,
      roll: fit.roll,
      height: fit.height,
      scale: [0.95, 1.02, 1],
      morph: (p) => {
        if (p.z > 0.3 && p.y < -0.05 && p.y > -0.24) p.z += 0.025 * Math.exp(-((p.x / 0.05) ** 2)); // a longer nose
      },
      paint: { skin: '#c99872', shade: '#7a5438', lip: '#b45a48', brow: '#4a3220', iris: '#3a2a1c', cheek: '#c97c5e', hair: { color: '#4f3826', alt: '#2f2218', thick: 0.05, line: 0.3, nape: -0.6 } },
    };
    man.head(H, head);
    const hp = (x: number, y: number, z: number) => headPoint(head, V(x, y, z));
    const h = head.height;
    const BLACK = brushed('#1c1916', '#2c2722', 20, 0.6);
    // broad black hat, brim tilted up at the front
    const hatC = hp(0, 0.42, -0.02);
    const up = hp(0, 1, -0.02).sub(hp(0, 0, -0.02)).normalize();
    man.body(
      [
        cylinder(hatC.clone().addScaledVector(up, -0.01), hatC.clone().addScaledVector(up, 0.008), 0.18, BLACK, 0.006),
        limb(hatC, hatC.clone().addScaledVector(up, 0.075), 0.095, 0.085, BLACK, { k: 0.02 }),
      ],
      0.008,
    );
    // long hair falling to the collar on both sides and behind
    // long hair to the collar: strands from temple round the back to temple, clear of the face
    man.body(hairFall(head, { arc: 125, n: 15, y: 0.12, length: 0.21, r: 0.017, paint: HAIR, flare: 0.03 }), 0.006);
    void h;
    // torso turned to the left (toward the woman), seen from behind and his left side
    const xs = (u: number, v: number) => P(u, v, MD).x;
    const sY = (v: number) => P(0.75, v, MD).y;
    const torso: Section[] = [
      { y: sY(0.498), x: (xs(0.735, 0.498) + xs(0.8, 0.498)) / 2, z: -3.86, w: 0.1, front: 0.13, back: 0.13 },
      { y: sY(0.53), x: (xs(0.69, 0.53) + xs(0.845, 0.53)) / 2 - 0.02, z: -3.86, w: 0.15, front: 0.2, back: 0.19 },
      { y: sY(0.6), x: (xs(0.68, 0.6) + xs(0.85, 0.6)) / 2, z: -3.86, w: 0.15, front: 0.19, back: 0.18 },
      { y: sY(0.66), x: (xs(0.67, 0.66) + xs(0.84, 0.66)) / 2, z: -3.86, w: 0.15, front: 0.17, back: 0.17 },
      { y: 0.52, x: 0.63, z: -3.84, w: 0.15, front: 0.18, back: 0.18 },
    ];
    const body: Prim[] = [
      column(torso, DOUBLET, { k: 0.04, round: 0.04 }),
      // falling band collar of white linen lying on the shoulders
      column([{ y: torso[0].y - 0.03, x: torso[0].x + 0.005, z: -3.87, w: 0.125, front: 0.14, back: 0.14 }, { y: torso[0].y + 0.005, x: torso[0].x + 0.01, z: -3.87, w: 0.075, front: 0.085, back: 0.085 }], LINENP, { k: 0.008, rank: 2, round: 0.006 }),
      limb(hp(0, -0.5, -0.05), V(torso[0].x, torso[0].y, -3.87), 0.05, 0.055, SKIN, { k: 0.02 }),
      // orange sash at the waist
      column([{ y: 0.6, x: 0.62, z: -3.84, w: 0.155, front: 0.185, back: 0.185 }, { y: 0.66, x: 0.625, z: -3.84, w: 0.155, front: 0.185, back: 0.185 }], '#a5502c', { k: 0.01, rank: 1 }),
    ];
    // near arm (his left): wide striped sleeve to the elbow, down to the lace cuff, hand on the thigh
    const ls = P(0.795, 0.535, 3.66);
    const le = P(0.75, 0.62, 3.6);
    const lw = P(0.685, 0.643, 3.6);
    body.push(
      limb(ls, le, 0.075, 0.066, DOUBLET, { k: 0.03 }),
      limb(le, lw, 0.066, 0.052, DOUBLET, { k: 0.03 }),
      limb(lw.clone().add(V(0.02, 0.005, 0)), lw.clone().add(V(-0.012, -0.012, 0.005)), 0.04, 0.058, LINENP, { k: 0.008, rank: 2, folds: { n: 6, amp: 0.008 } }),
    );
    // far arm (his right): elbow down behind the near sleeve, forearm rising to the pipe
    const rs = P(0.745, 0.528, 4.04);
    const re = P(0.735, 0.615, 3.98);
    const rw = P(0.716, 0.537, 3.86);
    body.push(limb(rs, re, 0.07, 0.062, DOUBLET, { k: 0.03 }), limb(re, rw, 0.06, 0.045, DOUBLET, { k: 0.03 }), limb(rw.clone().add(V(0.012, -0.01, 0)), rw.clone().add(V(-0.008, 0.008, 0)), 0.04, 0.05, LINENP, { k: 0.006, rank: 2 }));
    // seated legs: breeches to the knee, orange stockings, white boot hose, buff shoes
    const hip = V(0.64, 0.53, -3.84);
    const legs: Array<{ knee: THREE.Vector3; ankle: THREE.Vector3; toe: THREE.Vector3; z: number }> = [
      { knee: P(0.6, 0.705, 3.62), ankle: P(0.6, 0.905, 3.58), toe: P(0.545, 0.945, 3.56), z: -3.7 },
      { knee: P(0.62, 0.77, 3.9), ankle: P(0.6, 0.875, 3.92), toe: P(0.565, 0.9, 3.9), z: -3.98 },
    ];
    for (const L of legs) {
      const hp0 = V(hip.x, hip.y, L.z);
      body.push(
        limb(hp0, L.knee, 0.095, 0.07, BREECH, { k: 0.04, folds: { n: 6, amp: 0.008 } }),
        limb(L.knee, L.knee.clone().lerp(L.ankle, 0.45), 0.06, 0.05, HOSE, { k: 0.02 }),
        limb(L.knee.clone().lerp(L.ankle, 0.45), L.ankle, 0.062, 0.05, LINENP, { k: 0.015, rank: 1, folds: { n: 7, amp: 0.008 } }),
        limb(L.ankle.clone().add(V(0.02, 0.0, 0)), L.toe.clone().setY(0.035), 0.045, 0.035, brushed('#9a7a4c', '#6a5232', 30, 0.5), { k: 0.012, rank: 2 }),
      );
    }
    man.body(body, 0.012);
    // the near hand resting on his thigh, the far hand holding the pipe stem at his lips
    man.body(handPrims({ wrist: lw.clone().add(V(-0.012, -0.012, 0.005)), dir: V(-1, -0.6, 0.15), back: V(0, 0.6, 1), size: 0.95, curl: 0.5, skin: SKIN }), 0.004);
    const pipeHold = P(0.703, 0.513, 3.82);
    man.body(handPrims({ wrist: rw, dir: pipeHold.clone().sub(rw), back: V(0.4, 0.1, 1), size: 0.95, curl: 0.8, thumb: -1, skin: SKIN }), 0.004);
    a.mark('near-head', man.group, P(0.759717, 0.444242, MD - 0.07));
    a.mark('shoe', man.group, P(0.566784, 0.893333, 3.9 - 0.03));
    // clay pipe from his lips, bowl toward the companion; sword hanging from the hip
    const p0 = P(0.733, 0.478, MD - 0.02);
    const p1 = P(0.66, 0.512, MD + 0.03);
    a.limb('man:pipe', [p0.x, p0.y, p0.z], [p1.x, p1.y, p1.z], 0.0035, 0.0035, '#d8d2c0', man.group);
    a.ellipsoid('man:pipe-bowl', [p1.x - 0.004, p1.y + 0.012, p1.z], [0.008, 0.014, 0.008], '#d8d2c0', man.group);
    const s0 = P(0.775, 0.725, 3.67);
    const s3 = P(0.655, 0.905, 3.62);
    a.limb('man:sword', [s0.x, s0.y, s0.z], [s3.x, s3.y, s3.z], 0.009, 0.006, '#3a2f22', man.group);
    a.erase([[0.73, 0.474], [0.736, 0.482], [0.662, 0.517], [0.656, 0.508]], 3);
  }

  /* ================================================================ his companion behind the table */
  const CD = 5.15;
  const comp = studio.figure('companion', { outlines: [COMPANION], depth: CD, margin: 0.003 });
  {
    const SKIN = brushed('#b78660', '#8a5e40', 30, 0.5);
    const COAT = brushed('#211d18', '#36302a', 18, 0.6);
    const fit = fitHead(a, { eyeR: [0.6806, 0.4692], eyeL: [0.697, 0.4708], nose: [0.6888, 0.4789] }, CD, { yaw: -0.35, bow: 0.35, height: 0.215 });
    const head: HeadSpec = {
      center: fit.center,
      facing: fit.facing,
      bow: fit.bow,
      roll: fit.roll,
      height: fit.height,
      paint: { skin: '#bb8a62', shade: '#6e4c34', lip: '#9e5444', brow: '#3e2c1c', iris: '#2e2218', cheek: '#b87458', hair: { color: '#3d2c1d', alt: '#2a1e14', thick: 0.05, line: 0.31, nape: -0.62 }, beard: { color: '#3d2c1d', thick: 0.01, moustache: true, top: -0.3 } },
    };
    comp.head(H, head);
    const hp = (x: number, y: number, z: number) => headPoint(head, V(x, y, z));
    void hp;
    comp.body(hairFall(head, { arc: 120, n: 13, y: 0.12, length: 0.17, r: 0.016, paint: brushed('#3d2c1d', '#251a10', 30, 0.6, [1, 0.25, 1]), flare: 0.025 }), 0.006);
    const sh = P(0.69, 0.53, CD + 0.08);
    const body: Prim[] = [
      column(
        [
          { y: 0.42, x: 0.56, z: -5.3, w: 0.17, front: 0.13, back: 0.13 },
          { y: sh.y - 0.05, x: 0.56, z: -5.27, w: 0.19, front: 0.12, back: 0.12 },
          { y: sh.y + 0.04, x: 0.56, z: -5.27, w: 0.12, front: 0.1, back: 0.1 },
        ],
        COAT,
        { k: 0.04, round: 0.05 },
      ),
      column([{ y: sh.y + 0.02, x: 0.56, z: -5.26, w: 0.1, front: 0.085, back: 0.085 }, { y: sh.y + 0.05, x: 0.56, z: -5.26, w: 0.06, front: 0.055, back: 0.055 }], brushed('#a9a392', '#7f7a6c', 40, 0.5), { k: 0.006, rank: 2, round: 0.005 }),
      limb(hp(0, -0.5, -0.05), V(0.56, sh.y + 0.04, -5.26), 0.045, 0.05, SKIN, { k: 0.02 }),
    ];
    // both forearms raised from elbows on the table to the hands at his chin
    const hands = P(0.684, 0.497, CD - 0.08);
    for (const k of [-1, 1]) {
      const s = V(0.56 + k * 0.17, sh.y - 0.02, -5.25);
      const e = V(0.56 + k * 0.16, 0.8, -5.02);
      body.push(limb(s, e, 0.06, 0.055, COAT, { k: 0.03 }), limb(e, hands.clone().add(V(k * 0.03, -0.04, 0)), 0.05, 0.042, COAT, { k: 0.03 }));
    }
    // seated: thighs under the table, shins, shoes
    for (const dx of [-0.1, 0.1]) {
      body.push(
        limb(V(0.56 + dx, 0.5, -5.28), V(0.56 + dx * 1.2, 0.5, -4.92), 0.075, 0.06, '#25221c', { k: 0.03 }),
        limb(V(0.56 + dx * 1.2, 0.5, -4.92), V(0.56 + dx * 1.3, 0.06, -4.86), 0.055, 0.04, '#3a3227', { k: 0.02 }),
        ellipsoid(V(0.56 + dx * 1.3, 0.04, -4.8), [0.045, 0.04, 0.11], '#4a3a26', 0.01),
      );
    }
    comp.body(body, 0.013);
    for (const k of [-1, 1]) comp.body(handPrims({ wrist: hands.clone().add(V(k * 0.03, -0.04, 0)), dir: V(-k * 0.3, 0.8, 0.3), back: V(0, -0.2, 1), size: 0.9, curl: 0.7, thumb: k > 0 ? 1 : -1, skin: SKIN }), 0.005);
    // a plain stool under him, out of the painter's sight behind the table
    a.box('companion:stool', [0.56, 0.42, -5.32], [0.36, 0.04, 0.3], '#3a2d15', comp.group);
    for (const [x, z] of [[0.41, -5.2], [0.71, -5.2], [0.41, -5.44], [0.71, -5.44]]) a.box('companion:stool-leg', [x, 0.2, z], [0.035, 0.4, 0.035], '#2f2412', comp.group);
  }

  (globalThis as any).__dbgArbor = { woman, a }; // DEBUG-TEMP
  return studio;
}

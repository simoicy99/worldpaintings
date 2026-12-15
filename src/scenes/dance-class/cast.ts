import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { PART, dancer, stand, type DancerJoints, type StandOptions } from './body';
import { Sculptor, type Pigment } from './figure';
import { ROOM, TOP, toRoom } from './plan';
import { add, cross, ellipsoid, lerp, limb, mul, norm, sub, type Prim, type V3 } from './sculpt';
import * as T from './traces';

/* ------------------------------------------------------------------ Degas's pigments */

const pg = (r: [number, number, number, number], w: number, h: number, tint?: V3, rough?: [number, number]): Pigment => ({ rect: r, w, h, tint, rough });

/** Each part's own paint, cut from where Degas laid that material most plainly. */
const BASE: Pigment[] = [];
BASE[PART.skin] = {
  ...pg([0.39, 0.455, 0.43, 0.48], 0.16, 0.13, [1.04, 0.97, 0.95]),
  // Degas's flesh: rose over the shoulders, ochre in the lit planes, grey-green in the turned ones
  vary: [
    [1.12, 0.93, 0.9],
    [1.06, 1.0, 0.8],
    [0.86, 0.95, 0.9],
  ],
};
BASE[PART.tulle] = pg([0.42, 0.6, 0.52, 0.68], 0.5, 0.42, [1.12, 1.12, 1.13], [0.011, 0.055]);
BASE[PART.bodice] = pg([0.24, 0.58, 0.3, 0.64], 0.2, 0.22, [1.14, 1.13, 1.12], [0.003, 0.03]);
BASE[PART.hair] = pg([0.3, 0.36, 0.34, 0.4], 0.12, 0.12, undefined, [0.006, 0.022]);
BASE[PART.tights] = pg([0.385, 0.8, 0.405, 0.88], 0.07, 0.26, [1.14, 0.99, 0.95]);
BASE[PART.shoe] = pg([0.31, 0.945, 0.33, 0.958], 0.06, 0.04, [1.08, 1.0, 1.0]);
BASE[PART.sash] = pg([0.675, 0.378, 0.695, 0.39], 0.07, 0.04);
BASE[PART.ribbon] = pg([0.05, 0.49, 0.09, 0.51], 0.08, 0.05, [0.55, 0.55, 0.55]);
BASE[PART.coat] = pg([0.905, 0.4, 0.935, 0.45], 0.26, 0.3);
BASE[PART.trousers] = pg([0.87, 0.58, 0.94, 0.66], 0.3, 0.4);
BASE[PART.scarf] = pg([0.37, 0.36, 0.4, 0.38], 0.08, 0.06);
BASE[PART.dark] = pg([0.05, 0.49, 0.09, 0.51], 0.2, 0.14, [0.8, 0.8, 0.8], [0.008, 0.05]);
BASE[PART.flower] = pg([0.37, 0.36, 0.4, 0.38], 0.06, 0.05, undefined, [0.006, 0.015]);

const HAIR_BLONDE = pg([0.22, 0.32, 0.26, 0.36], 0.12, 0.12, undefined, [0.006, 0.022]);
const HAIR_RED = pg([0.51, 0.31, 0.53, 0.325], 0.06, 0.05, undefined, [0.006, 0.022]);
const HAIR_BROWN = pg([0.3, 0.36, 0.34, 0.4], 0.12, 0.12, [1.7, 1.45, 1.2], [0.006, 0.022]);
const SASH_BLUE = pg([0.528, 0.395, 0.54, 0.42], 0.05, 0.07);
const SASH_RED = pg([0.37, 0.36, 0.4, 0.38], 0.08, 0.06);
const SHADOWED: V3 = [0.86, 0.86, 0.9];

function pigments(over: Partial<Record<number, Pigment>> = {}, tint?: V3): Pigment[] {
  const out = BASE.map((p, i) => over[i] ?? p);
  if (!tint) return out;
  return out.map((p) => ({ ...p, tint: [(p.tint?.[0] ?? 1) * tint[0], (p.tint?.[1] ?? 1) * tint[1], (p.tint?.[2] ?? 1) * tint[2]] as V3 }));
}

const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];
const at = (p: V3, y: number): V3 => [p[0], y, p[2]];

/** A standing pose placed with its feet centre at `feet`, facing horizontal `facing`. */
function placed(feet: V3, facing: V3, o: StandOptions): DancerJoints {
  const z = norm([facing[0], 0, facing[2]]);
  const x = cross([0, 1, 0], z);
  const to = (p: V3): V3 => [feet[0] + x[0] * p[0] + z[0] * p[2], feet[1] + p[1], feet[2] + x[2] * p[0] + z[2] * p[2]];
  const toDir = (d: V3): V3 => [x[0] * d[0] + z[0] * d[2], d[1], x[2] * d[0] + z[2] * d[2]];
  return stand(to, toDir, o);
}

/** Her left from a facing direction. */
const leftOf = (facing: V3): V3 => norm(cross([0, 1, 0], norm([facing[0], 0, facing[2]])));

/**
 * The class as solid, joined figures. The ones Degas painted are posed on his
 * drawing (every visible joint sits on the painter's ray through the painted
 * one), so from the easel each is his canvas; walked round, each has a back,
 * a nape under the knot, wrists that run into hands, and his paint on every side.
 */
export function buildCast(a: AtelierContext, room: THREE.Group): void {
  const S = new Sculptor(a);
  const P = (u: number, v: number, d: number): V3 => arr(a.pixel(u, v, d));
  const G = (u: number, v: number): V3 => arr(a.fromGround(u, v));
  const depthOf = (p: V3): number => a.eye.z - p[2];
  const near = [T.STAND_DESK, T.STAND_POST];

  /* ----- red-bow dancer reading at the stand, bent over her tutu ----- */
  {
    const heelR = G(0.322, 0.93);
    const heelL = G(0.386, 0.925);
    const feet = lerp(heelR, heelL, 0.5);
    const facing: V3 = [0.25, 0, 1];
    const j = placed(feet, facing, { height: 1.55, lean: 0.45, feet: 'parallel', hands: ['front', 'front'] });
    const dR = depthOf(heelR);
    const dL = depthOf(heelL);
    j.head = P(0.352, 0.398, 2.33);
    j.face = norm([0.08, -0.85, 0.52]);
    j.headH = 0.205;
    j.neck = P(0.36, 0.462, 2.36);
    j.shoulders = [P(0.305, 0.47, 2.33), P(0.42, 0.455, 2.33)];
    j.chest = P(0.365, 0.5, 2.33);
    j.waist = P(0.378, 0.535, 2.38);
    j.pelvis = add(j.waist, [0, -0.12, -0.04]);
    j.elbows = [P(0.285, 0.51, 2.28), P(0.462, 0.492, 2.31)];
    j.wrists = [P(0.296, 0.55, 2.2), P(0.5, 0.512, 2.27)];
    j.tips = [P(0.306, 0.57, 2.14), P(0.515, 0.528, 2.23)];
    const left = leftOf(facing);
    j.hips = [add(j.pelvis, mul(left, -0.075)), add(j.pelvis, mul(left, 0.075))];
    j.ankles = [at(heelR, 0.075), at(heelL, 0.075)];
    j.toes = [at(G(0.3, 0.962), 0.02), at(G(0.447, 0.946), 0.02)];
    j.knees = [at(P(0.322, 0.83, dR), 0.45), at(P(0.385, 0.83, dL), 0.45)];
    j.tutu = { waist: P(0.376, 0.532, 2.38), axis: [0.12, -1, 0.2], rTop: 0.12, rHem: 0.47, drop: 0.5, lift: [0, 0, -1], seed: 2, flare: 0.75 };
    j.hair = { style: 'knot', knot: P(0.345, 0.352, 2.4) };
    j.flower = [P(0.384, 0.363, 2.3), P(0.396, 0.37, 2.32), P(0.334, 0.346, 2.32)];
    const prims = dancer(j);
    prims.push(ellipsoid(P(0.53, 0.63, 2.24), [0.15, 0.1, 0.17], PART.tulle, 0.06));
    const g = S.add({ name: 'red-bow-dancer', prims, pigments: pigments(), outline: [T.DANCER_BODY, T.DANCER_TUTU, T.DANCER_LEG_MID, T.DANCER_LEG_RIGHT], behind: near, cell: 0.012 });
    a.mark('red-bow', g, a.pixel(0.3879, 0.3624, 2.28));
    a.block(feet[0], feet[2] - 0.05, 0.3);
  }

  /* ----- blonde pupil with the braid, turned away toward the stand ----- */
  {
    const toe = G(0.262, 0.906);
    const facing: V3 = [-0.55, 0, -0.83];
    const feet: V3 = add(toe, [0.05, 0, -0.32]);
    const j = placed(feet, facing, { height: 1.5, feet: 'point-back', hands: ['down', 'front'] });
    j.head = P(0.25, 0.35, 2.8);
    j.face = norm([-0.55, -0.15, -0.82]);
    j.neck = P(0.249, 0.392, 2.82);
    const left = leftOf(facing);
    const shc = P(0.247, 0.415, 2.84);
    j.shoulders = [add(shc, mul(left, -0.14)), add(shc, mul(left, 0.14))];
    j.chest = add(j.neck, [0, -0.13, 0]);
    j.waist = add(j.neck, [0, -0.31, 0]);
    j.pelvis = add(j.neck, [0, -0.41, 0]);
    j.elbows[1] = P(0.17, 0.455, 2.76);
    j.wrists[1] = P(0.146, 0.48, 2.7);
    j.tips[1] = P(0.135, 0.49, 2.64);
    j.ankles[1] = at(P(0.266, 0.88, 2.6), 0.1);
    j.toes[1] = at(toe, 0.015);
    j.knees[1] = at(P(0.272, 0.8, 2.66), 0.45);
    j.hair = { style: 'braid', part: PART.hair };
    j.tutu = { ...j.tutu!, waist: add(j.waist, [0, -0.01, 0]) };
    S.add({ name: 'blonde-pupil', prims: dancer(j), pigments: pigments({ [PART.hair]: HAIR_BLONDE }), outline: [T.BLONDE, T.RESTING_LEG], behind: near, cell: 0.013 });
    a.block(feet[0], feet[2], 0.25);
  }

  /* ----- the tall brunette biting a nail, turned toward the mirror ----- */
  {
    const facing: V3 = [0.85, 0, -0.5];
    const head = P(0.36, 0.256, 3.1);
    const feet: V3 = [head[0] - 0.03, 0, head[2] + 0.02];
    const j = placed(feet, facing, { height: 1.84, feet: 'fourth', hands: ['chin', 'down'], hair: { style: 'loose' } });
    j.head = head;
    j.face = norm([0.82, -0.12, -0.5]);
    j.headH = 0.21;
    j.neck = P(0.354, 0.3, 3.13);
    const left = leftOf(facing);
    const shc = P(0.35, 0.322, 3.14);
    j.shoulders = [add(shc, mul(left, -0.145)), add(shc, mul(left, 0.145))];
    j.elbows[0] = P(0.39, 0.345, 2.98);
    j.wrists[0] = P(0.393, 0.302, 3.0);
    j.tips[0] = P(0.386, 0.28, 3.03);
    S.add({ name: 'brunette-pupil', prims: dancer(j), pigments: pigments(), outline: [T.BRUNETTE], behind: near, cell: 0.014 });
    a.block(feet[0], feet[2], 0.25);
  }

  /* ----- pupil seated on the piano lid, back to the room, a hand at her nape ----- */
  {
    const facing: V3 = [-0.92, 0, -0.38];
    const left = leftOf(facing);
    const f = norm(facing);
    const seat = P(0.055, 0.49, 3.7);
    const pelvis: V3 = at(seat, 0.98);
    const neck = P(0.055, 0.385, 3.72);
    const shc = P(0.055, 0.41, 3.74);
    const knees: [V3, V3] = [add(add(pelvis, mul(f, 0.38)), add(mul(left, -0.09), [0, 0.04, 0])), add(add(pelvis, mul(f, 0.4)), add(mul(left, 0.09), [0, 0.05, 0]))];
    const j: DancerJoints = {
      head: P(0.048, 0.346, 3.68),
      face: norm([-0.7, -0.45, -0.55]),
      neck,
      chest: lerp(neck, pelvis, 0.3),
      waist: lerp(neck, pelvis, 0.7),
      pelvis,
      shoulders: [add(shc, mul(left, -0.14)), add(shc, mul(left, 0.14))],
      elbows: [add(add(shc, mul(left, -0.2)), add(mul(f, 0.12), [0, -0.22, 0])), P(0.12, 0.45, 3.62)],
      wrists: [add(add(pelvis, mul(f, 0.3)), add(mul(left, -0.12), [0, 0.1, 0])), P(0.097, 0.402, 3.66)],
      tips: [add(add(pelvis, mul(f, 0.42)), add(mul(left, -0.08), [0, 0.07, 0])), P(0.075, 0.385, 3.7)],
      hips: [add(pelvis, mul(left, -0.08)), add(pelvis, mul(left, 0.08))],
      knees,
      // shins down over the end of the lid, feet crossed
      ankles: [add(add(knees[0], mul(f, 0.08)), [0, -0.38, 0]), add(add(knees[1], mul(f, 0.02)), [0, -0.36, 0])],
      toes: [add(add(knees[0], mul(f, 0.2)), [0, -0.42, 0]), add(add(knees[1], mul(f, 0.14)), [0, -0.42, 0])],
      tutu: { waist: lerp(neck, pelvis, 0.72), axis: [0, -1, 0], rTop: 0.11, rHem: 0.3, drop: 0.16, seed: 5, part: PART.dark },
      hair: { style: 'knot', part: PART.hair },
      sash: false,
    };
    S.add({ name: 'piano-pupil', prims: dancer(j), pigments: pigments({ [PART.hair]: HAIR_BROWN }), outline: [T.SEATED_PUPIL], cell: 0.014 });
  }

  /* ----- pupils under the mirror: the redhead with the blue sash, a dark-haired friend, one in shadow ----- */
  const dB = 6.6;
  {
    const facing: V3 = [-0.5, 0, 0.85];
    const head = P(0.523, 0.318, dB);
    const feet: V3 = [head[0] + 0.08, 0, head[2] - 0.02];
    const j = placed(feet, facing, { height: 1.58, feet: 'fourth', hands: ['front', 'down'], bow: 0.4, turn: -0.4, tutu: { rHem: 0.34, seed: 3 } });
    j.head = head;
    j.face = norm([-0.65, -0.4, 0.62]);
    j.elbows[0] = P(0.505, 0.36, dB - 0.08);
    j.wrists[0] = P(0.49, 0.366, dB - 0.14);
    j.tips[0] = P(0.48, 0.372, dB - 0.17);
    S.add({ name: 'blue-sash-pupil', prims: dancer(j), pigments: pigments({ [PART.hair]: HAIR_RED, [PART.sash]: SASH_BLUE }), outline: [T.GROUP_BACK], cell: 0.012 });
    a.block(feet[0], feet[2], 0.26);
  }
  {
    const facing: V3 = [0.1, 0, 1];
    const head = P(0.557, 0.307, dB + 0.35);
    const feet: V3 = [head[0], 0, head[2] - 0.02];
    const j = placed(feet, facing, { height: 1.6, feet: 'parallel', hands: ['hips', 'hips'], bow: 0.25, tutu: { seed: 9 } });
    j.head = head;
    S.add({ name: 'dark-haired-pupil', prims: dancer(j), pigments: pigments({ [PART.sash]: SASH_RED }), outline: [T.GROUP_BACK], cell: 0.012 });
    a.block(feet[0], feet[2], 0.26);
  }
  {
    const facing: V3 = [0.3, 0, 1];
    const head = P(0.462, 0.312, dB + 0.15);
    const feet: V3 = [head[0] + 0.02, 0, head[2] - 0.03];
    const j = placed(feet, facing, { height: 1.56, feet: 'fourth', hands: ['back', 'front'], bow: 0.35, turn: 0.3, tutu: { seed: 12 } });
    j.head = head;
    S.add({ name: 'shadowed-pupil', prims: dancer(j), pigments: pigments({ [PART.hair]: HAIR_BROWN }, SHADOWED), outline: [T.GROUP_BACK], cell: 0.012 });
    a.block(feet[0], feet[2], 0.26);
  }

  /* ----- the profile dancer: one arm raised to the light, pink sash, on one foot ----- */
  {
    const foot = G(0.606, 0.598);
    const D = depthOf(foot);
    const facing: V3 = [-0.6, 0, 0.8];
    const left = leftOf(facing);
    const j = placed(add(foot, [0.02, 0, -0.03]), facing, { height: 1.62, feet: 'point-back', hands: ['up', 'front'], tutu: { seed: 7 } });
    j.head = P(0.62, 0.322, D);
    j.face = norm([-0.72, 0.32, 0.6]);
    j.headH = 0.205;
    j.hair = { style: 'knot', knot: P(0.652, 0.316, D + 0.06), part: PART.hair };
    j.neck = P(0.617, 0.355, D + 0.01);
    j.chest = P(0.61, 0.385, D + 0.01);
    j.waist = P(0.614, 0.41, D + 0.03);
    j.pelvis = P(0.616, 0.432, D + 0.04);
    const shc = P(0.613, 0.366, D + 0.02);
    j.shoulders = [add(shc, mul(left, -0.145)), add(shc, mul(left, 0.145))];
    j.elbows[0] = P(0.578, 0.292, D - 0.06);
    j.wrists[0] = P(0.558, 0.268, D - 0.04);
    j.tips[0] = P(0.548, 0.258, D - 0.03);
    j.elbows[1] = P(0.602, 0.414, D - 0.1);
    j.wrists[1] = P(0.578, 0.396, D - 0.17);
    j.tips[1] = P(0.566, 0.39, D - 0.2);
    j.hips = [add(j.pelvis, mul(left, -0.075)), add(j.pelvis, mul(left, 0.075))];
    j.ankles[0] = at(G(0.612, 0.586), 0.075);
    j.toes[0] = at(foot, 0.02);
    j.knees[0] = at(lerp(j.hips[0], j.ankles[0], 0.5), 0.46);
    j.tutu = { waist: P(0.615, 0.414, D + 0.03), axis: [0.05, -1, 0], rTop: 0.11, rHem: 0.46, drop: 0.4, seed: 7, lift: [0, 0, -1], flare: 0.7 };
    S.add({ name: 'profile-dancer', prims: dancer(j), pigments: pigments(), outline: [T.GROUP_FRONT], cell: 0.01 });
    a.block(foot[0], foot[2] - 0.15, 0.27);
  }

  /* ----- ballet master, both hands on the cane ----- */
  {
    const heelR = G(0.858, 0.668);
    const heelL = G(0.935, 0.706);
    const feet = lerp(heelR, heelL, 0.5);
    const facing: V3 = [-0.75, 0, 0.66];
    const left = leftOf(facing);
    const j = placed(feet, facing, { height: 1.66, feet: 'parallel', hands: ['front', 'front'], hair: { style: 'short' }, sash: false, girth: 1.3 });
    j.head = P(0.898, 0.332, 4.02);
    j.face = norm([-0.8, -0.12, 0.55]);
    j.headH = 0.22;
    j.neck = P(0.9, 0.372, 4.03);
    j.chest = P(0.9, 0.42, 4.02);
    j.waist = P(0.9, 0.49, 4.0);
    j.pelvis = P(0.9, 0.535, 4.0);
    const shc = P(0.9, 0.385, 4.04);
    j.shoulders = [add(shc, mul(left, -0.17)), add(shc, mul(left, 0.17))];
    const caneTop = P(0.83, 0.402, 3.92);
    j.elbows = [P(0.85, 0.45, 4.05), P(0.87, 0.455, 3.9)];
    // both hands close on the shaft a little below the crook, the forearms resting on the cane
    const shaft = norm(sub(G(0.837, 0.698), caneTop));
    const grip = add(caneTop, mul(shaft, 0.05));
    j.wrists = [add(grip, [0.02, 0.0, -0.03]), add(grip, [0.03, -0.01, 0.03])];
    j.tips = [add(grip, add(mul(shaft, 0.04), [-0.03, 0.0, -0.03])), add(grip, add(mul(shaft, 0.035), [-0.04, -0.01, 0.04]))];
    j.sleeves = true;
    j.hips = [add(j.pelvis, mul(left, -0.09)), add(j.pelvis, mul(left, 0.09))];
    j.ankles = [at(heelR, 0.08), at(heelL, 0.08)];
    j.toes = [at(G(0.836, 0.672), 0.03), at(G(0.91, 0.714), 0.03)];
    j.knees = [at(lerp(j.hips[0], j.ankles[0], 0.5), 0.5), at(lerp(j.hips[1], j.ankles[1], 0.5), 0.5)];
    j.dressed = true;
    j.tutu = { waist: lerp(j.waist, j.pelvis, 0.4), axis: [0, -1, 0], rTop: 0.15, rHem: 0.2, drop: 0.42, seed: 1, flare: 1.4, part: PART.bodice };
    const prims: Prim[] = dancer(j);
    // red scarf knotted at the throat and hanging on the shirt front
    const front = norm(facing);
    prims.push(limb(add(j.neck, mul(front, 0.05)), add(lerp(j.neck, j.chest, 1.3), mul(front, 0.09)), 0.035, 0.03, PART.scarf, 0.015));
    const g = S.add({
      name: 'ballet-master',
      prims,
      pigments: pigments({
        [PART.bodice]: BASE[PART.coat],
        [PART.tights]: BASE[PART.trousers],
        [PART.shoe]: pg([0.05, 0.49, 0.09, 0.51], 0.08, 0.05, [0.5, 0.5, 0.5]),
        [PART.hair]: pg([0.42, 0.6, 0.52, 0.68], 0.2, 0.2, [1.05, 1.05, 1.05], [0.006, 0.02]),
      }),
      outline: [T.MASTER],
      cell: 0.014,
    });
    a.mark('master', g, a.pixel(0.9017, 0.3303, 3.95));
    a.block(feet[0], feet[2], 0.28);
  }

  /* ----- the two pupils behind the master, the second cut by the frame and completed past it ----- */
  {
    const facing: V3 = [-0.85, 0, 0.5];
    const head = P(0.947, 0.326, 5.4);
    const feet: V3 = [head[0] + 0.05, 0, head[2]];
    const j = placed(feet, facing, { height: 1.6, feet: 'fourth', hands: ['back', 'back'], tutu: { seed: 4 } });
    j.head = head;
    S.add({ name: 'pupil-behind-master', prims: dancer(j), pigments: pigments(), outline: [T.BEHIND_MASTER], cell: 0.016 });
    a.block(feet[0], feet[2], 0.26);
    const head2 = P(0.99, 0.334, 5.65);
    const feet2: V3 = [head2[0] + 0.04, 0, head2[2]];
    const k = placed(feet2, [-0.6, 0, 0.8], { height: 1.58, feet: 'parallel', hands: ['hips', 'down'], tutu: { seed: 11 } });
    k.head = head2;
    S.add({ name: 'pupil-at-the-edge', prims: dancer(k), pigments: pigments({ [PART.hair]: HAIR_BROWN, [PART.sash]: SASH_RED }), outline: [T.BEHIND_MASTER], cell: 0.016 });
    a.block(feet2[0], feet2[2], 0.26);
  }

  /* ----- modelled pupils for the parts of the room Degas did not paint ----- */
  const inRoom = (s: number, y: number, t: number): V3 => arr(room.localToWorld(new THREE.Vector3(s, y, t)));
  const roomDir = (ds: number, dt: number): V3 => {
    const o = room.localToWorld(new THREE.Vector3(0, 0, 0));
    const p = room.localToWorld(new THREE.Vector3(ds, 0, dt));
    return [p.x - o.x, 0, p.z - o.z];
  };
  room.updateWorldMatrix(true, false);
  const modelled = (name: string, feet: V3, facing: V3, o: StandOptions, over: Partial<Record<number, Pigment>>, edit?: (j: DancerJoints) => void): void => {
    const j = placed(feet, facing, o);
    edit?.(j);
    S.add({ name, prims: dancer(j), pigments: pigments(over), erase: false, cell: 0.016 });
    a.block(feet[0], feet[2], 0.26);
  };
  // one more on the top row past the frame edge, watching the class
  modelled('top-row-pupil', inRoom(3.0, TOP.y + 0.02, 0.75), roomDir(-0.3, 1), { height: 1.5, feet: 'fourth', hands: ['hips', 'down'], turn: 0.3, tutu: { seed: 4 } }, { [PART.hair]: HAIR_BROWN, [PART.sash]: SASH_RED });
  // a pupil waiting by the master's pair, turned toward him
  {
    const kw = a.pixel(1.055, 0.47, 5.7);
    const [ks, kt] = toRoom(kw.x + 0.75, kw.z - 0.25);
    modelled('waiting-pupil', inRoom(ks, 0, kt), roomDir(-0.8, 0.6), { height: 1.55, feet: 'point-side', hands: ['back', 'front'], bow: 0.15, tutu: { seed: 8 } }, { [PART.sash]: SASH_BLUE });
  }
  // stretching at the window barre, a leg along the rail
  modelled('barre-pupil', inRoom(ROOM.W - 0.62, 0, 7.65), roomDir(1, 0), { height: 1.52, feet: 'point-side', hands: ['barre', 'up'], turn: -0.5, tutu: { seed: 15 } }, { [PART.hair]: HAIR_BLONDE });
  // tying a shoe ribbon on the entrance bench
  {
    const base = inRoom(5.6, 0, ROOM.L - 0.34);
    const facing = roomDir(0, -1);
    const f = norm(facing);
    const left = leftOf(facing);
    const L = (x: number, y: number, z: number): V3 => add(add(base, mul(left, x)), add([0, y, 0], mul(f, z)));
    const pelvis = L(0, 0.52, 0);
    const neck = L(0.02, 0.92, 0.3);
    const j: DancerJoints = {
      head: L(0.03, 1.0, 0.43),
      face: norm(add(mul(f, 0.55), [0, -0.83, 0])),
      neck,
      chest: L(0.01, 0.82, 0.22),
      waist: L(0, 0.64, 0.06),
      pelvis,
      shoulders: [L(-0.14, 0.88, 0.26), L(0.15, 0.88, 0.27)],
      elbows: [L(-0.17, 0.6, 0.42), L(0.2, 0.6, 0.45)],
      wrists: [L(0.05, 0.22, 0.6), L(0.17, 0.2, 0.63)],
      tips: [L(0.1, 0.15, 0.66), L(0.2, 0.13, 0.7)],
      hips: [L(-0.08, 0.5, 0), L(0.08, 0.5, 0)],
      knees: [L(-0.11, 0.52, 0.42), L(0.13, 0.5, 0.44)],
      ankles: [L(-0.12, 0.075, 0.44), L(0.15, 0.075, 0.62)],
      toes: [L(-0.13, 0.02, 0.58), L(0.17, 0.02, 0.78)],
      tutu: { waist: L(0, 0.6, 0.02), axis: mul(add(mul(f, 0.15), [0, -1, 0]), 1), rTop: 0.11, rHem: 0.34, drop: 0.2, seed: 21 },
      hair: { style: 'knot' },
      sash: true,
    };
    S.add({ name: 'bench-pupil', prims: dancer(j), pigments: pigments({ [PART.sash]: SASH_BLUE }), erase: false, cell: 0.016 });
    const c = L(0, 0, 0.3);
    a.block(c[0], c[2], 0.25);
  }

  S.finish();
  void sub;
}

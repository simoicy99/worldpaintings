import type { AtelierContext } from '../../atelier';
import { BASIN, PITCHER } from './plan';
import { ellipsoidBehind, lin, revolved, Sculptor, smooth, type Built, type Piece } from './sculpt';
import * as T from './traces';

type Surf = Piece['surf'];

/** Soft form about a core depth field: F toward the painter, B away, both fading to the contour. */
const organic =
  (core: (u: number, v: number) => number, F: number, B: number): Surf =>
  (u, v, p) => {
    const c = core(u, v);
    return [c - F * p, c + B * p];
  };

/**
 * The bathing group. Every form is traced on the canvas and set at its own
 * depth along the painter's rays, nearest first: pitcher and handle, the
 * mother's reaching forearm, her hand on the child's waist, the child's arms,
 * towel and legs, the basin, the two heads, the child's torso, then the
 * mother's skirt and bodice with the back the painter never saw.
 */
export function buildFigures(a: AtelierContext): Sculptor {
  const mother = a.group('mother');
  const child = a.group('child');
  const basinG = a.group('basin');
  const pitcherG = a.group('pitcher');
  const s = new Sculptor(a, a.scene);

  // ----- pitcher: handle loop, then the body as a solid of revolution with a hollow mouth -----
  const handle = s.add(
    {
      name: 'pitcher-handle',
      outline: T.PITCHER_HANDLE,
      surf: organic(() => -PITCHER.z, 0.013, 0.013),
      round: 0.012,
      fill: [0.925, 0.8, 0.94, 0.86],
      cell: 0.006,
      backShade: 0.9,
    },
    pitcherG,
  );
  const pitcherR = (h: number) =>
    lin(h, [[0, 0.078], [0.03, 0.094], [0.11, 0.105], [0.19, 0.092], [0.25, 0.066], [0.3, 0.052], [0.33, 0.056], [0.36, 0.07]]);
  const pitcherTop = (r: number) => (r < 0.05 ? PITCHER.height - 0.075 * (1 - (r / 0.05) ** 2) : PITCHER.height);
  const pitcherSolid = revolved(a, PITCHER.x, PITCHER.z, 0.11, (r, h) => Math.max(r - pitcherR(Math.min(PITCHER.height, Math.max(0, h))), h - pitcherTop(r), -h));
  s.add(
    {
      name: 'pitcher-body',
      outline: T.PITCHER_BODY,
      surf: (u, v) => pitcherSolid(u, v),
      round: 0.05,
      fill: [0.72, 0.84, 0.84, 0.9],
      axis: { x: PITCHER.x, z: PITCHER.z },
      cell: 0.009,
      backShade: 0.88,
    },
    pitcherG,
  );

  // ----- limbs in front of the basin and the lap -----
  s.add(
    {
      name: 'mother-forearm',
      outline: T.M_FOREARM,
      surf: organic((_u, v) => lin(v, [[0.662, 2.24], [0.78, 2.12]]), 0.028, 0.03),
      round: 0.03,
      fill: [0.225, 0.69, 0.27, 0.74],
      cell: 0.007,
    },
    mother,
  );
  const towelCore = (v: number) => lin(v, [[0.405, 2.42], [0.598, 2.14]]);
  s.add(
    {
      name: 'mother-hand',
      outline: T.M_HAND,
      surf: organic((_u, v) => towelCore(v) - 0.055, 0.02, 0.03),
      round: 0.03,
      fill: [0.64, 0.4, 0.72, 0.43],
      cell: 0.007,
    },
    mother,
  );
  s.add(
    {
      name: 'child-arm-right',
      outline: T.C_ARM_R,
      surf: organic((_u, v) => lin(v, [[0.277, 2.47], [0.52, 2.24]]), 0.03, 0.035),
      round: 0.03,
      fill: [0.41, 0.33, 0.435, 0.375],
      cell: 0.007,
    },
    child,
  );
  s.add(
    {
      name: 'child-arm-left',
      outline: T.C_ARM_L,
      surf: organic((_u, v) => lin(v, [[0.234, 2.52], [0.425, 2.4]]), 0.03, 0.035),
      round: 0.03,
      fill: [0.74, 0.255, 0.8, 0.28],
      cell: 0.007,
    },
    child,
  );
  s.add(
    {
      name: 'child-towel',
      outline: T.C_TOWEL,
      surf: organic((_u, v) => towelCore(v), 0.035, 0.1),
      round: 0.06,
      fill: [0.45, 0.455, 0.59, 0.54],
      cell: 0.009,
    },
    child,
  );
  s.add(
    {
      name: 'child-leg-left',
      outline: T.C_LEG_L,
      surf: organic((_u, v) => lin(v, [[0.503, 2.25], [0.62, 2.15], [0.77, 2.17], [0.808, 2.14]]), 0.04, 0.045),
      round: 0.045,
      fill: [0.36, 0.56, 0.45, 0.64],
      cell: 0.008,
    },
    child,
  );
  const legR = s.add(
    {
      name: 'child-leg-right',
      outline: T.C_LEG_R,
      surf: organic((_u, v) => lin(v, [[0.552, 2.16], [0.6, 2.1], [0.79, 2.11], [0.848, 2.04]]), 0.04, 0.045),
      round: 0.045,
      fill: [0.51, 0.6, 0.58, 0.76],
      cell: 0.008,
    },
    child,
  );

  // ----- basin: foot, flared wall, lilac flange, inner wall and the water -----
  const basinR = (h: number) => 0.11 + (BASIN.rim - 0.11) * Math.min(1, Math.max(0, h / BASIN.height)) ** 0.6;
  const basinTop = (r: number) =>
    r < 0.15 ? 0.06 : r < 0.183 ? 0.06 + ((r - 0.15) / 0.033) * 0.074 : 0.134 + Math.min(1, (r - 0.183) / 0.036) * 0.006;
  const basinSolid = revolved(a, BASIN.x, BASIN.z, BASIN.rim, (r, h) => Math.max(r - basinR(h), h - basinTop(r), -h));
  const basin = s.add(
    {
      name: 'wash-basin',
      outline: T.BASIN_OUT,
      surf: (u, v) => basinSolid(u, v),
      round: 0.05,
      fill: [0.41, 0.73, 0.49, 0.82],
      axis: { x: BASIN.x, z: BASIN.z },
      cell: 0.009,
      backShade: 0.9,
    },
    basinG,
  );

  // ----- heads and the child's body -----
  const cHead = s.add(
    {
      name: 'child-head',
      outline: T.C_HEAD,
      surf: organic((_u, v) => lin(v, [[0.107, 2.58], [0.285, 2.46]]), 0.09, 0.115),
      round: 0.08,
      fill: [0.56, 0.13, 0.66, 0.18],
      backFill: [0.56, 0.13, 0.66, 0.18],
      cell: 0.008,
      backShade: 0.9,
    },
    child,
  );
  s.add(
    {
      name: 'child-torso',
      outline: T.C_TORSO,
      surf: organic((_u, v) => lin(v, [[0.255, 2.52], [0.45, 2.42]]), 0.07, 0.08),
      round: 0.09,
      fill: [0.5, 0.3, 0.68, 0.4],
      backFill: [0.52, 0.3, 0.66, 0.33],
      cell: 0.009,
    },
    child,
  );
  const mHead = s.add(
    {
      name: 'mother-head',
      outline: T.M_HEAD,
      surf: organic((_u, v) => lin(v, [[0.072, 2.7], [0.284, 2.56]]), 0.085, 0.125),
      round: 0.085,
      fill: [0.36, 0.12, 0.46, 0.18],
      backFill: [0.36, 0.12, 0.46, 0.18],
      cell: 0.008,
      backShade: 0.9,
    },
    mother,
  );

  // ----- the striped dress: skirt over the knees to the floor, bodice and sleeve, and her unseen back -----
  const back = (u: number, v: number, core: number, B: number, p: number): number => {
    // the body under the dress: torso and the seated lap, each leaving off smoothly at its own edge
    const torso = ellipsoidBehind(a, u, v, [-0.16, 0.5, -2.88], [0.28, 0.43, 0.22], core);
    const dome = ellipsoidBehind(a, u, v, [-0.04, 0, -2.8], [0.6, 0.5, 0.46], core);
    return core + Math.max(B, torso, dome) * p;
  };
  const skirtCore = (u: number, v: number) =>
    lin(v, [[0.395, 2.56], [0.6, 2.27], [0.75, 2.13], [0.9, 1.99], [1.0, 1.9]]) + 0.16 * smooth(0.7, 0.58, u);
  s.add(
    {
      name: 'mother-skirt',
      outline: T.M_SKIRT,
      surf: (u, v, p) => {
        const c = skirtCore(u, v);
        return [c - 0.07 * p, back(u, v, c, 0.1, p)];
      },
      round: 0.09,
      fill: [0.72, 0.6, 0.96, 0.715],
      // the stripes run down the skirt: laid round her across them, upward along them
      wrap: { x: -0.06, z: -2.8, n: 10, h: 0.24 },
      span: { o: [0.7, 0.62], a: [0.15, -0.0635], s: [0.08, 0.082] },
      beyond: [0.08, 0.082],
      // finer mesh so each triangle stays inside one mirror fold of the unseen back
      cell: 0.005,
      backShade: 0.74,
    },
    mother,
  );
  const leftCore = (u: number, v: number) => 2.78 - 1.04 * (v - 0.17) + 2.0 * Math.max(0, 0.1 - u);
  s.add(
    {
      name: 'mother-bodice',
      outline: T.M_LEFT,
      surf: (u, v, p) => {
        const c = leftCore(u, v);
        return [c - 0.09 * p, back(u, v, c, 0.14, p)];
      },
      round: 0.1,
      fill: [0.13, 0.3, 0.3, 0.52],
      wrap: { x: -0.12, z: -2.86, n: 10, h: 0.34 },
      cell: 0.005,
      backShade: 0.74,
    },
    mother,
  );

  // ----- measured anchors on the surfaces they name -----
  const mark = (id: string, b: Built, u: number, v: number) => a.mark(id, b.group, b.at(u, v));
  mark('mother-head', mHead, 0.431985, 0.087879);
  mark('child-head', cHead, 0.625, 0.118788);
  mark('basin', basin, 0.33364, 0.798182);
  mark('pitcher', handle, 0.874081, 0.78);
  mark('foot', legR, 0.535846, 0.810909);

  // ----- footprints -----
  a.block(BASIN.x, BASIN.z, BASIN.rim);
  a.block(PITCHER.x, PITCHER.z, 0.12);
  a.block(-0.1, -2.78, 0.5);
  a.block(0.28, -2.42, 0.36);
  a.block(-0.36, -2.45, 0.26);
  a.block(0.5, -2.22, 0.18);
  return s;
}

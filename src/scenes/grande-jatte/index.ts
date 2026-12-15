import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { buildFarBank, buildParkBackdrop } from './backdrop';
import { BARK, BARK_SHADE, crown, foliage, parkTree, type Cloud } from './flora';
import { SUN, stipple, tube, type Part, type V3 } from './make';
import {
  backDepth,
  buildBenchAndPeople,
  buildBoats,
  buildJetty,
  buildRiver,
  COMPANION_BACK,
  dressBack,
  dressCanopy,
  PARASOL_LADY_BACK,
} from './props';
import { bounded, height } from './terrain';
import {
  ALLEE,
  BLUE_PARASOL,
  CENTRAL_TRUNK,
  FAR_TRUNKS,
  FIGURES,
  LEFT_CROWN,
  LEFT_TRUNK,
  NEAR_MAN,
  NEAR_PARASOL,
  NEAR_WOMAN,
  RED_PARASOL,
  RODS,
  type Trace,
} from './traces';

/**
 * A Sunday on La Grande Jatte.
 *
 * Camera: the far quay's waterline is the true horizon (row 0.205); with a
 * 1.70 m eye and a 44 degree lens the near couple stand 3 m away at 1.8 m tall
 * and the central tree 13 m away. Every figure's depth is its painted foot row
 * carried onto the lawn, which slopes to the Seine along the painted bank.
 */

interface Built {
  group: THREE.Group;
  depth: number;
}

function footDepth(a: AtelierContext, t: Trace): number {
  return -a.fromGround(t.foot[0], t.foot[1]).z + (t.push ?? 0);
}

function reliefOf(a: AtelierContext, t: Trace, depth = footDepth(a, t)): Built {
  const group = a.relief({
    name: t.name,
    outline: t.outline,
    depth,
    thickness: t.thickness,
    color: t.color,
    shape: t.shape,
    relief: t.relief,
    base: t.base,
  });
  return { group, depth };
}

/** A thin painted rod: erased from the plate and rebuilt as a real limb in depth. */
function rod(
  a: AtelierContext,
  name: string,
  line: readonly [number, number, number, number],
  d0: number,
  d1: number,
  radius: number,
  color: string,
  parent: THREE.Object3D,
  extend = 0,
): THREE.Vector3[] {
  const [u0, v0, u1, v1] = line;
  const len = Math.hypot(u1 - u0, v1 - v0) || 1;
  const nx = (-(v1 - v0) / len) * 0.003;
  const ny = ((u1 - u0) / len) * 0.003;
  a.erase(
    [
      [u0 - nx, v0 - ny],
      [u1 - nx, v1 - ny],
      [u1 + nx, v1 + ny],
      [u0 + nx, v0 + ny],
    ],
    3,
  );
  const p0 = a.pixel(u0, v0, d0);
  const p1 = a.pixel(u1, v1, d1);
  if (extend) p1.addScaledVector(p1.clone().sub(p0), extend);
  a.limb(name, p0.toArray() as V3, p1.toArray() as V3, radius, radius * 0.85, color, parent);
  return [p0, p1];
}

function build(a: AtelierContext): void {
  /* ---------------------------------------------------------- the painted company */
  const built = new Map<string, Built>();
  for (const t of FIGURES) built.set(t.name, reliefOf(a, t));
  const get = (name: string): Built => {
    const b = built.get(name);
    if (!b) throw new Error(`grande-jatte: missing relief ${name}`);
    return b;
  };

  // near couple: parasol canopy over the shoulder, its shaft, and the gentleman's cane
  const nearWoman = get('near-woman');
  const nearParasol = reliefOf(a, NEAR_PARASOL);
  nearWoman.group.add(nearParasol.group);
  // the shaft joins the far sheet of her shoulder to the far sheet of the canopy, so the parasol is held from behind too
  const [shaftU, shaftV, hubU, hubV] = RODS.parasolShaft;
  const shaftFrom = backDepth(a, nearWoman.group.getObjectByName('near-woman:volume'), shaftU, shaftV) ?? nearWoman.depth + 0.02;
  const shaftTo = backDepth(a, nearParasol.group.getObjectByName('near-parasol:volume'), hubU, hubV) ?? nearParasol.depth;
  rod(a, 'near-parasol:shaft', RODS.parasolShaft, shaftFrom, shaftTo, 0.006, '#3a3438', nearParasol.group);
  dressCanopy(a, nearParasol.group, 'near-parasol', NEAR_PARASOL.outline, nearParasol.depth, [hubU, hubV]);
  a.mark('parasol', nearParasol.group, a.pixel(0.861905, 0.111901, nearParasol.depth));
  dressBack(a, nearWoman.group, 'near-woman', NEAR_WOMAN.outline, PARASOL_LADY_BACK);
  const nearMan = get('near-man');
  rod(a, 'near-man:cane', RODS.gentCane, nearMan.depth - 0.1, nearMan.depth + 0.45, 0.0055, '#3a3438', nearMan.group);
  dressBack(a, nearMan.group, 'near-man', NEAR_MAN.outline, COMPANION_BACK);

  // reclining party: the silk hat is the measured landmark; the cane is a real stick
  const topHat = get('top-hat-man');
  a.mark('hat', topHat.group, a.pixel(0.22381, 0.544405, topHat.depth - 0.08));
  {
    const [top] = rod(a, 'top-hat-man:cane', RODS.cane, topHat.depth - 0.1, topHat.depth - 0.02, 0.005, '#4a3a36', topHat.group);
    const crook = a.pixel(0.1715, 0.578, topHat.depth - 0.1);
    a.limb('top-hat-man:cane-crook', top.toArray() as V3, crook.toArray() as V3, 0.005, 0.005, '#4a3a36', topHat.group);
  }

  // promenading woman, her red parasol and the child in white
  const promenader = get('red-parasol-woman');
  const redParasol = reliefOf(a, RED_PARASOL, promenader.depth + 0.05);
  promenader.group.add(redParasol.group);
  rod(a, 'red-parasol:shaft', RODS.redShaft, redParasol.depth, promenader.depth - 0.16, 0.006, '#5a3a34', redParasol.group);
  a.mark('brim', redParasol.group, a.pixel(0.505952, 0.143872, redParasol.depth));
  const child = get('child');
  a.mark('small-child', child.group, a.pixel(0.460119, 0.414742, child.depth - 0.06));

  // seated pair under the blue parasol
  const hatWoman = get('seated-hat-woman');
  const blueParasol = reliefOf(a, BLUE_PARASOL, hatWoman.depth - 0.05);
  hatWoman.group.add(blueParasol.group);
  rod(a, 'blue-parasol:shaft', RODS.blueShaft, blueParasol.depth, hatWoman.depth - 0.2, 0.006, '#4a4654', blueParasol.group);

  // the angler's rod runs on over the water beyond the frame
  const angler = get('angler');
  rod(a, 'angler:rod', RODS.fishingRod, angler.depth - 0.05, angler.depth + 0.1, 0.005, '#b9a47c', angler.group, 0.45);

  /* ---------------------------------------------------------- trees of the canvas */
  // central tree: traced trunk and long bough, modelled roots, boughs and crown
  const central = reliefOf(a, CENTRAL_TRUNK);
  central.group.name = 'central-tree';
  {
    const d = central.depth;
    const base = a.pixel(0.637, 0.37, d);
    const gy = a.ground(base.x, -d);
    // the measured base point lies on the left surface root
    const rootPt = a.fromGround(0.611905, 0.375666);
    a.ellipsoid('central-tree:root-left', [rootPt.x + 0.1, rootPt.y + 0.015, rootPt.z - 0.14], [0.3, 0.1, 0.22], '#6a6272', central.group);
    const roots: Part[] = [];
    for (const [dx, dz, len] of [
      [0.55, 0.25, 0.9],
      [0.1, 0.6, 0.8],
      [0.35, -0.5, 0.85],
      [-0.4, 0.45, 0.7],
    ] as const) {
      roots.push({
        geo: tube(
          [
            [base.x, gy + 0.3, -d],
            [base.x + dx * len * 0.5, gy + 0.12, -d + dz * len * 0.5],
            [base.x + dx * len, gy - 0.03, -d + dz * len],
          ],
          [0.13, 0.08, 0.03],
          6,
        ),
        palette: BARK_SHADE.concat(BARK[3]),
      });
    }
    stipple(a, 'central-tree:roots', roots, central.group);
    a.mark('trunk', central.group, a.pixel(0.611905, 0.375666, -rootPt.z - 0.12));
    const top = a.pixel(0.6235, 0.012, d + 0.1);
    // the modelled leader starts inside the painted trunk, so wood runs unbroken from canvas to crown
    const neck = a.pixel(0.6235, 0.06, d + 0.14);
    const neckMid = a.pixel(0.6235, 0.034, d + 0.12);
    stipple(a, 'central-tree:neck', [{ geo: tube([neck.toArray() as V3, neckMid.toArray() as V3, top.toArray() as V3], [0.09, 0.13, 0.165], 10, 4), palette: BARK, shade: BARK_SHADE }], central.group);
    crown(a, 'central-tree', central.group, top.toArray() as V3, { h: 6.4, r: 4.5, r0: 0.17, seed: 'central', boughs: 6 });
    const boughEnd = a.pixel(0.472, 0.022, d + 0.04);
    const boughIn = a.pixel(0.489, 0.047, d + 0.04);
    stipple(a, 'central-tree:bough-neck', [{ geo: tube([boughIn.toArray() as V3, boughEnd.toArray() as V3], [0.04, 0.065], 8, 3), palette: BARK, shade: BARK_SHADE }], central.group);
    crown(a, 'central-tree:bough', central.group, boughEnd.toArray() as V3, { h: 2.4, r: 1.9, r0: 0.07, seed: 'bough', boughs: 3 });
  }

  // young tree on the bank: curved trunk and painted crown, capped above the frame
  const leftTrunk = reliefOf(a, LEFT_TRUNK);
  leftTrunk.group.name = 'left-tree';
  {
    const leftCrown = reliefOf(a, LEFT_CROWN, leftTrunk.depth);
    leftTrunk.group.add(leftCrown.group);
    // leaf masses behind and above the painted crown close it from the sides, back and top;
    // each sits inside the crown's silhouette or above the frame as the painter sees it
    const d = leftTrunk.depth;
    const masses: Cloud[] = [];
    for (const [u, v, dd, r] of [
      [0.2, 0.09, 0.42, 0.44],
      [0.245, 0.08, 0.55, 0.56],
      [0.272, 0.1, 0.42, 0.38],
      [0.22, 0.16, 0.38, 0.46],
      [0.265, 0.15, 0.36, 0.36],
      [0.2, -0.155, 0.0, 0.58],
      [0.27, -0.165, 0.2, 0.64],
      [0.24, -0.16, -0.4, 0.52],
      [0.305, -0.145, 0.5, 0.5],
      [0.17, -0.14, 0.4, 0.48],
      [0.24, -0.235, 0.1, 0.56],
    ] as const) {
      const c = a.pixel(u, v, d + dd);
      masses.push({ c: [c.x, c.y, c.z], r: [r, r * 0.8, r] });
    }
    const young = {
      dab: 0.17,
      density: 34,
      max: 200,
      palette: { sun: ['#93985c', '#9ca05e', '#85905a'], mid: ['#7c8756', '#6f7c52', '#768458'], shade: ['#5f7058', '#66775a', '#5a6c60'], fleck: ['#b8ac66', '#a89460'], core: ['#4c5f4c', '#52654e'] },
    };
    // the first five sit behind the painted crown; the rest rise above the frame and must not dip into it
    const probe = new THREE.Vector3();
    foliage(a, 'left-tree:leaves', masses.slice(0, 5), leftTrunk.group, 'young', { ...young, keep: (_x, _y, z) => -z > d + 0.12 });
    foliage(a, 'left-tree:top-leaves', masses.slice(5), leftTrunk.group, 'young-top', {
      ...young,
      keep: (x, y, z) => {
        const q = a.project(probe.set(x, y, z));
        return !q || q.v < -0.006;
      },
    });
    const t0 = a.pixel(0.2515, 0.228, d + 0.3);
    const t1 = a.pixel(0.245, -0.12, d + 0.2);
    stipple(a, 'left-tree:leader', [{ geo: tube([t0.toArray() as V3, t1.toArray() as V3], [0.05, 0.02], 6, 3), palette: BARK, shade: BARK_SHADE }], leftTrunk.group);
  }

  // lit trunks of the allée on the right
  ALLEE.forEach(([ul, ur, vb], i) => {
    const mid = (ul + ur) / 2;
    const depth = -a.fromGround(mid, vb).z;
    const width = a.pixel(ur, vb, depth).x - a.pixel(ul, vb, depth).x;
    const g = a.relief({
      name: `allee-${i + 1}`,
      outline: [
        [ul, 0.01],
        [ur, 0.01],
        [ur + 0.001, vb * 0.5],
        [ur + 0.003, vb],
        [ul - 0.003, vb],
        [ul - 0.001, vb * 0.5],
      ],
      depth,
      thickness: Math.max(0.2, width * 1.05),
      color: '#8f756a',
      relief: 0.5,
    });
    crown(a, `allee-${i + 1}`, g, a.pixel(mid, 0.003, depth).toArray() as V3, {
      h: 4.6 + (i % 2) * 0.8,
      r: 2.9 + (i % 3) * 0.3,
      r0: Math.max(0.09, width * 0.42),
      seed: `allee${i}`,
      boughs: 4,
    });
  });

  // two leaning trunks far behind the red parasol (their crowns are the painted canopy band)
  for (const t of FAR_TRUNKS) reliefOf(a, t);

  /* ---------------------------------------------------------- beyond the frame */
  buildRiver(a);
  buildFarBank(a);
  buildParkBackdrop(a);
  buildJetty(a);
  buildBoats(a);
  a.path(
    'promenade',
    [
      [-2, 13],
      [3, 8.5],
      [7.5, 4.5],
      [11, -1],
      [15, -8],
      [21, -17],
      [28, -26],
    ],
    2.8,
    '#bdb190',
  );
  buildBenchAndPeople(a);

  // park trees outside the frame: a canopy over the painter (the cool foreground shade),
  // the bank tree of the river view, and the promenade row
  parkTree(a, 'shade-tree', 2.3, 3.4, { trunk: 3.5, h: 5.6, r: 4.3, r0: 0.21, seed: 'shade', lean: [-0.3, -0.2], boughs: 6 });
  parkTree(a, 'bank-tree', -2.1, 1.0, { trunk: 2.9, h: 4.6, r: 3.3, r0: 0.16, seed: 'bank', lean: [-0.35, 0.1] });
  parkTree(a, 'rear-tree', -0.9, 7.2, { trunk: 3.1, h: 5.0, r: 3.7, r0: 0.19, seed: 'rear', lean: [0.2, 0.3] });
  parkTree(a, 'path-tree-1', 6.2, 9.0, { trunk: 3.3, h: 5.2, r: 3.6, r0: 0.2, seed: 'p1', foliage: { shadow: false }, lean: [0.1, -0.3] });
  parkTree(a, 'path-tree-2', 9.4, 3.4, { trunk: 3.0, h: 4.4, r: 3.2, r0: 0.17, seed: 'p2', foliage: { shadow: false }, lean: [-0.25, 0.1] });
  parkTree(a, 'path-tree-3', 7.5, -3.2, { trunk: 3.4, h: 5.0, r: 3.4, r0: 0.19, seed: 'p3', lean: [0.2, 0.2] });
  parkTree(a, 'path-tree-4', 11.6, -7.6, { trunk: 3.2, h: 4.8, r: 3.3, r0: 0.18, seed: 'p4', foliage: { shadow: false }, lean: [-0.1, -0.3] });
  parkTree(a, 'path-tree-5', 14.8, -13.6, { trunk: 3.6, h: 5.4, r: 3.5, r0: 0.2, seed: 'p5', foliage: { shadow: false }, lean: [0.25, 0.1] });
  parkTree(a, 'far-rear-tree', -0.6, 12.6, { trunk: 3.4, h: 5.6, r: 4.0, r0: 0.22, seed: 'rr', foliage: { shadow: false }, lean: [0.3, -0.2] });
}

export const createWorld = makeAtelier({
  id: 'grande-jatte',
  eye: 1.7,
  fov: 44,
  pitch: -13.41,
  kind: 'outdoor',
  canopyEdge: true,
  sky: ['#8fa0b8', '#b2b8b6', '#9aa08c'],
  floor: ['#98925e', '#566b52'],
  horizon: 0.212,
  range: 22,
  depth: 160,
  height,
  bounded,
  cast: [SUN.x, SUN.y, SUN.z],
  build,
});

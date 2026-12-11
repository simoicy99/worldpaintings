import * as THREE from 'three';
import { makeAtelier, type AtelierContext, type AtelierSpec } from '../../atelier';
import { buildBack, buildLeft, buildRight, TRACK } from './country';
import { buildParty, fitInside, rayOnto } from './party';
import { jug } from './people';
import { bounded, EYE, inWheat, FOV, height, HORIZON, PITCH, SPIRE_DEPTH } from './terrain';
import * as T from './traces';
import { buildSky } from './sky';
import { buildPear } from './tree';
import { addMesh, distPolyline, loft, makeSampler, merge, paintOf, paintToward, tone, type P2, type Ring } from './util';
import { buildField, buildStubble, buildSwaths, paintedShock } from './wheat';

/**
 * Pieter Bruegel the Elder, The Harvesters (1565). The Metropolitan Museum of Art, 19.164.
 *
 * August noon on a hillside above the Flemish valley. The painter stands on
 * the stubble shoulder (46° vertical field, sea horizon at v 0.33, eye 1.6 m);
 * the ground falls 2.2 m, hidden under the bottom of the canvas, to the bench
 * where the pear tree stands 8.6 m out with the meal in its shade. The
 * standing wheat is one field whose cut edge is read off the canvas, with the
 * lane the jug-bearer comes out of; beyond the brow the land drops away to the
 * village, the pond and the harbour. Off the canvas, after the studies: the
 * wheat curves round the painter's left with two more mowers, the cut field
 * runs right with its stooks and the pale track past the orchard, and behind
 * the stubble rises to the hedgerow, its gate and the farm lane.
 */

const RANGE = 22;

/** a tiny scrap of outline: registers a painted material without erasing much */
const tools = (a: AtelierContext, depth: number) => paintOf(a, 'reapers-tools', T.SICKLE, depth, '#3f3a33');

interface Figure {
  name: string;
  ring: Ring;
  foot: [number, number];
  depth?: number;
  /** half-buried in the standing wheat: sits just in front of the wheat the painter sees */
  buried?: boolean;
  thickness: number;
  color: string;
}

const WORKERS: Figure[] = [
  { name: 'reaper-with-sickle', ring: T.NEAR_REAPER, foot: [0.18, 0.912], thickness: 0.45, color: '#8e8576' },
  { name: 'mower', ring: T.MOWER, foot: [0.222, 0.822], thickness: 0.5, color: '#9b9484' },
  { name: 'jug-bearer', ring: T.JUG_BEARER, foot: [0.346, 0.772], thickness: 0.34, color: '#a59d8a' },
  { name: 'binder', ring: T.BINDER, foot: [0.78, 0.678], thickness: 0.45, color: '#b9b2a2' },
  { name: 'gatherer', ring: T.GATHERER, foot: [0.8, 0.606], thickness: 0.4, color: '#8d4a3a' },
  { name: 'man-by-the-wheat', ring: T.PATHMAN, foot: [0.68, 0.572], depth: 28, thickness: 0.36, color: '#a49c8c' },
  { name: 'jug-in-the-wheat', ring: T.JUG_IN_WHEAT, foot: [0.106, 0.953], buried: true, thickness: 0.22, color: '#7a5a3a' },
];

const fmt = (p: THREE.Vector3 | P2) => (Array.isArray(p) ? `(${p[0].toFixed(2)}, ${p[1].toFixed(2)})` : `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`);

function build(a: AtelierContext): void {
  const sample = makeSampler(a);
  const log: string[] = [];

  /* ----- the pear tree and the meal in its shade ----- */
  const pear = buildPear(a, sample);
  const party = buildParty(a, pear.depth);
  log.push(`pear base ${fmt(pear.base)} depth ${pear.depth.toFixed(2)}; sleeper anchor ${fmt(party.sleeperPoint)}`);
  for (const [k, g] of Object.entries(party.groups)) log.push(`${k} depth ${g.depth.toFixed(2)}`);
  // the sleeper is no walkway
  for (const [u, v] of [
    [0.5, 0.97],
    [0.45, 0.905],
    [0.53, 0.88],
    [0.585, 0.85],
    [0.615, 0.81],
  ] as const) {
    const p = a.fromGround(u, v);
    a.block(p.x, p.z, 0.22);
  }

  /* ----- the standing wheat ----- */
  const field = buildField(a);
  log.push(`field: lane mouth ${fmt(field.laneMouth)}, right corner ${fmt(field.rightCorner)}, crest right ${fmt(field.crestRight)}`);
  log.push(`cut edge: ${field.edge.map((p) => fmt(p)).join(' ')}`);

  /* ----- reapers and gleaners on the canvas ----- */
  const groups: Record<string, { group: THREE.Group; depth: number; thickness: number }> = {};
  for (const F of WORKERS) {
    const foot = a.fromGround(F.foot[0], F.foot[1]);
    let depth = F.depth ?? -foot.z;
    if (F.buried) {
      // walk out along the ray through the jug until it enters the wheat
      for (let d = 2; d < depth; d += 0.05) {
        const p = a.pixel(0.1, 0.9, d);
        if (inWheat(p.x, p.z) && p.y < height(p.x, p.z) + 1.45) {
          depth = d - 0.12;
          break;
        }
      }
    }
    const g = a.relief({ name: F.name, outline: F.ring, depth, thickness: F.thickness, color: F.color, shape: 'cloth' });
    groups[F.name] = { group: g, depth, thickness: F.thickness };
    const at = a.pixel(F.foot[0], F.foot[1], depth);
    log.push(`${F.name} depth ${depth.toFixed(2)} at ${fmt([at.x, at.z])}`);
  }
  // the reapers' iron and wood: the sickle on the stubble, the mower's scythe, the fork against the trunk
  const toolMat = tools(a, groups['reaper-with-sickle'].depth - 0.4);
  const toolGeos: THREE.BufferGeometry[] = [];
  {
    const pts: THREE.Vector3[] = [];
    for (const [u, v] of [
      [0.144, 0.926],
      [0.155, 0.934],
      [0.17, 0.942],
      [0.186, 0.946],
      [0.2, 0.943],
      [0.212, 0.932],
    ] as const)
      pts.push(rayOnto(a, u, v, 0.02));
    toolGeos.push(loft(pts.map((c, i) => ({ c, r: 0.028 - i * 0.003, r2: 0.006 })), tone('#4a4640', 0.1, 1), 5));
    const grip = pts[pts.length - 1];
    toolGeos.push(loft([{ c: grip, r: 0.016 }, { c: grip.clone().add(new THREE.Vector3(0.05, 0.02, 0.12)), r: 0.018 }], tone('#6a4e30', 0.1, 2), 6));
  }
  {
    const dM = groups['mower'].depth;
    const top = a.pixel(0.194, 0.701, dM + 0.15);
    const heel = rayOnto(a, 0.262, 0.797, 0.05);
    const mid = top.clone().lerp(heel, 0.5).add(new THREE.Vector3(0, 0.04, 0));
    toolGeos.push(loft([{ c: top, r: 0.02 }, { c: mid, r: 0.02 }, { c: heel, r: 0.022 }], tone('#6a4e30', 0.12, 3), 6));
    const blade: { c: THREE.Vector3; r: number; r2: number }[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      blade.push({ c: heel.clone().add(new THREE.Vector3(0.7 * t, -0.03 + 0.02 * Math.sin(t * 3), -0.25 * t * t)), r: 0.05 * (1 - t * 0.85), r2: 0.006 });
    }
    toolGeos.push(loft(blade, tone('#7f7d78', 0.1, 4), 5));
  }
  {
    const foot = rayOnto(a, 0.556, 0.815, 0.03);
    const rest = a.pixel(0.613, 0.662, pear.depth - pear.radiusAt(0.662) * 0.6);
    const dir = rest.clone().sub(foot).normalize();
    toolGeos.push(loft([{ c: foot.clone().addScaledVector(dir, 0.3), r: 0.018 }, { c: rest.clone().addScaledVector(dir, 0.25), r: 0.018 }], tone('#6a4e30', 0.12, 5), 6));
    const side = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    for (const s of [-1, 0, 1]) {
      const b0 = foot.clone().addScaledVector(dir, 0.3);
      const b1 = foot.clone().addScaledVector(side, s * 0.07);
      toolGeos.push(loft([{ c: b0, r: 0.01 }, { c: b0.clone().lerp(b1, 0.5).addScaledVector(side, s * 0.03), r: 0.009 }, { c: b1, r: 0.006 }], tone('#4f4a44', 0.1, 6 + s), 5));
    }
  }
  const toolGeo = merge(toolGeos);
  paintToward(toolGeo, a.eye, true);
  addMesh('reapers-tools', toolGeo, toolMat, a.scene, true);

  /* ----- painted stooks ----- */
  const stooks = a.group('stooks-on-the-canvas');
  const sL = paintedShock(a, 'stook-by-the-trunk', T.SHOCK_L, { seed: 11, parent: stooks, widen: 1.05 });
  const sR = paintedShock(a, 'stook-tall', T.SHOCK_R, { seed: 12, parent: stooks, widen: 1.06 });
  paintedShock(a, 'stook-2', T.SHOCK_2, { seed: 13, parent: stooks, widen: 1.06 });
  paintedShock(a, 'stook-3', T.SHOCK_3, { seed: 14, parent: stooks, widen: 1.06 });
  paintedShock(a, 'stook-4', T.SHOCK_4, { seed: 15, parent: stooks, widen: 1.06 });
  paintedShock(a, 'stook-5', T.SHOCK_5, { seed: 16, parent: stooks, centerU: 0.978, halfU: 0.03, topU: 0.975 });
  const sE = paintedShock(a, 'stook-at-the-edge', T.SHOCK_EDGE, { seed: 17, parent: stooks, centerU: 1.02, halfU: 0.09, baseV: 0.93, topU: 1.0 });
  log.push(`stooks: by trunk ${fmt(sL.shape.base)} h ${sL.shape.height.toFixed(2)}; tall ${fmt(sR.shape.base)} h ${sR.shape.height.toFixed(2)}; edge ${fmt(sE.shape.base)} h ${sE.shape.height.toFixed(2)}`);

  /* ----- distant spire on its hillside ----- */
  const spire = a.relief({ name: 'distant-spire', outline: T.SPIRE, depth: SPIRE_DEPTH, thickness: 7, color: '#59605a', shape: 'hard', base: false });

  /* ----- what was set down behind the eaters, out of the painter's sight ----- */
  for (const [u, v, extra, ring] of [
    [0.86, 0.84, 0.9, T.MEAL_BACK_R],
    [0.725, 0.79, 0.85, T.MEAL_BACK_L],
  ] as const) {
    const key = ring === T.MEAL_BACK_R ? 'meal:back-right' : 'meal:back-left';
    const p = a.pixel(u, v, party.groups[key].depth + extra);
    p.y = a.ground(p.x, p.z);
    const j = jug(a, p, { h: 0.3, color: '#94683f', name: `${key}:jug-behind` });
    if (fitInside(a, j, p, [ring, T.MEAL_BOY, T.MEAL_WOMAN, T.SHOCK_R]) > 0) j.removeFromParent();
  }

  /* ----- five anchors on their own objects' visible paint ----- */
  a.mark('trunk', pear.group, a.pixel(0.639881, 0.594485, pear.depth - pear.radiusAt(0.594485) * 0.9));
  a.mark('sleeper', party.sleeper, party.sleeperPoint);
  a.mark('sheaf', sR.mesh, a.pixel(0.882738, 0.650446, -sR.shape.base.z - 0.12));
  a.mark('mower', groups['mower'].group, a.pixel(0.219643, 0.716139, groups['mower'].depth - 0.35 * groups['mower'].thickness));
  a.mark('church', spire, a.pixel(0.416071, 0.360908, SPIRE_DEPTH - 7 * 0.08));

  /* ----- round the painter ----- */
  buildLeft(a, field.edge);
  buildRight(a);
  const back = buildBack(a);
  // the scene's own closed sky dome stands outside the canvas and keeps its summer sky right
  // across the frame (sky.ts); it carries the sky behind the pear's crown too, so the crown's
  // erased gaps never show the shell's smeared plate and no separate panel seams against it
  buildSky(a, { fov: FOV, pitch: PITCH });
  log.push(`gate ${fmt(back.gate)}`);
  // swaths in the strip under the canvas, between the painter and the meal
  buildSwaths(a, [
    [-1.6, -2.4, 0.5],
    [-2.2, -3.6, 0.6],
    [1.3, -2.8, 0.3],
    [2.4, -4.1, 0.25],
    [-1.4, -4.8, 0.7],
    [3.4, -2.2, 0.2],
    [-2.6, -0.6, 0.9],
  ]);
  const footpath: P2[] = [
    [0.2, 1.2],
    [0.9, 4.0],
    [1.7, 7.4],
    [2.3, 10.2],
  ];
  buildStubble(a, RANGE, (x, z) => distPolyline(TRACK, x, z) < 0.85 || distPolyline(footpath, x, z) < 0.45 || z > 11.4);

  console.debug(`harvesters:\n${log.join('\n')}`);
}

/* ------------------------------------------------------------------ spec */

const spec: AtelierSpec = {
  id: 'harvesters',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  // the warm grey-white August sky, paler toward the sea haze
  sky: ['#bdb9aa', '#dbd3bf', '#d9ccaa'],
  floor: ['#c49b54', '#7e5c2c'],
  horizon: HORIZON,
  range: RANGE,
  depth: 420,
  height,
  bounded,
  // high noon sun from the left and a little behind the painter: short shadows to the right
  cast: [-0.5, 0.86, 0.22],
  build,
};

export const createWorld = makeAtelier(spec);

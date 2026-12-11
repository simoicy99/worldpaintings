import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { CHAIR, DEG, chairToWorld } from './plan';
import { above, ball, join, lump, merged, orb, rod, rough, sweep, type Built, type Sdf, type Studio, type V3 } from './studio';
import * as T from './traces';

/** Chair-local point (f forward, y up, r toward the painter) in world coordinates. */
const L = (f: number, y: number, r: number): V3 => chairToWorld(f, y, r);
const A = CHAIR.yaw;

/**
 * The sitter: each traced part is its own closed volume over an anatomical
 * solid, so the sleeve stands off the jacket, the hands lie on the work and the
 * bonnet sits on the hair. What the painter could not see (back of the head and
 * bonnet, far ribbon, bow loops, hem and shoes) is modelled outright.
 */
export function buildSitter(a: AtelierContext, S: Studio): { parts: Record<string, Built>; group: THREE.Group } {
  const g = a.group('sitter');
  const px = (u: number, v: number, d: number): V3 => {
    const p = a.pixel(u, v, d);
    return [p.x, p.y, p.z];
  };

  /* ----- head frame: the face is turned 33° from the painter's side toward the front of the chair ----- */
  const phi = 33 * DEG;
  const Hl: V3 = [-0.262, 1.112, 0];
  const nL: V3 = [Math.sin(phi), 0, Math.cos(phi)];
  const lL: V3 = [Math.cos(phi), 0, -Math.sin(phi)];
  /** point at `fwd` along the face normal, `side` toward the sitter's left, `up` */
  const H = (fwd: number, side: number, up: number): V3 => L(Hl[0] + nL[0] * fwd + lL[0] * side, Hl[1] + up, Hl[2] + nL[2] * fwd + lL[2] * side);
  /** point on a shell of radius `rad` round the head at azimuth/elevation (degrees) */
  const Hs = (az: number, el: number, rad: number): V3 => {
    const c = Math.cos(el * DEG) * rad;
    return H(c * Math.cos(az * DEG), c * Math.sin(az * DEG), rad * Math.sin(el * DEG) * 1.12);
  };
  const headYaw = A - phi;

  /* ----- solids ----- */
  const face: Sdf = join(
    0.02,
    ball(H(0, 0, 0), [0.1, 0.113, 0.098], headYaw),
    ball(H(0.05, 0, -0.078), [0.06, 0.045, 0.055], headYaw),
    ball(H(0.062, 0.05, -0.03), [0.04, 0.04, 0.04]),
    ball(H(0.062, -0.05, -0.03), [0.04, 0.04, 0.04]),
    rod(H(0.09, 0, 0.015), H(0.117, 0, -0.03), 0.011, 0.0135),
    ball(H(0.094, 0, -0.057), [0.022, 0.011, 0.012], headYaw),
    rod(H(-0.01, 0, -0.07), L(-0.262, 0.95, 0), 0.05, 0.055),
  );

  const curls: Sdf[] = [ball(H(0, 0, 0), [0.104, 0.118, 0.103], headYaw)];
  for (const [az, el, r] of [
    [-48, 36, 0.03], [-24, 40, 0.031], [0, 41, 0.032], [24, 40, 0.031], [48, 36, 0.03],
    [68, 18, 0.032], [80, -4, 0.03], [84, -26, 0.027], [72, -44, 0.022],
    [-74, 22, 0.028], [-88, 4, 0.024],
  ] as Array<[number, number, number]>) {
    curls.push(ball(Hs(az, el, 0.1), [r, r, r]));
  }
  const hair = join(0.012, ...curls);

  const hat: Sdf = join(
    0.02,
    ball(H(-0.03, 0, 0.1), [0.115, 0.1, 0.12], headYaw),
    ball(px(0.355, 0.197, 1.585), [0.055, 0.028, 0.06]),
    rod(px(0.238, 0.302, 1.575), px(0.31, 0.302, 1.5), 0.021, 0.022),
    rod(px(0.31, 0.302, 1.5), px(0.39, 0.287, 1.475), 0.022, 0.023),
    rod(px(0.39, 0.287, 1.475), px(0.45, 0.25, 1.5), 0.023, 0.024),
    rod(px(0.45, 0.25, 1.5), px(0.462, 0.215, 1.54), 0.024, 0.024),
    rod(px(0.462, 0.215, 1.54), px(0.487, 0.295, 1.61), 0.024, 0.02),
    ball(px(0.478, 0.222, 1.585), [0.03, 0.03, 0.03]),
    ball(px(0.42, 0.255, 1.54), [0.05, 0.045, 0.05]),
  );

  const collar: Sdf = ball(L(-0.25, 0.972, 0), [0.094, 0.042, 0.094], A);
  const jabot: Sdf = rough(
    join(
      0.03,
      ball(L(-0.105, 0.9, 0.03), [0.075, 0.09, 0.12], A),
      ball(L(-0.16, 0.955, 0.08), [0.075, 0.04, 0.09], A),
      ball(px(0.457, 0.435, 1.555), [0.024, 0.026, 0.024]),
    ),
    0.014,
    0.035,
  );
  const torso: Sdf = join(
    0.05,
    ball(L(-0.255, 0.86, 0), [0.128, 0.15, 0.165], A),
    ball(L(-0.235, 0.68, 0), [0.13, 0.16, 0.165], A),
    ball(L(-0.2, 0.52, 0), [0.17, 0.13, 0.2], A),
    ball(L(-0.262, 0.945, -0.15), [0.062, 0.05, 0.06]),
  );

  const shoulder = px(0.337, 0.512, 1.47);
  const elbow = px(0.402, 0.752, 1.47);
  const wrist = px(0.563, 0.737, 1.585);
  const sleeve: Sdf = join(0.02, ball(shoulder, [0.07, 0.066, 0.07]), rod(shoulder, elbow, 0.063, 0.053), rod(elbow, wrist, 0.051, 0.037));

  const nearFingers: Sdf[] = [];
  for (let i = 0; i < 4; i++) {
    const k = px(0.695 + 0.004 * i, 0.698 + 0.011 * i, 1.6 - 0.012 * i);
    const m = px(0.734 + 0.003 * i, 0.704 + 0.011 * i, 1.59 - 0.012 * i);
    const t = px(0.738, 0.722 + 0.008 * i, 1.566 - 0.008 * i);
    nearFingers.push(rod(k, m, 0.0088, 0.008), rod(m, t, 0.008, 0.007));
  }
  const nearHand: Sdf = join(
    0.008,
    rod(px(0.562, 0.737, 1.585), px(0.6, 0.735, 1.59), 0.042, 0.036),
    ball(px(0.652, 0.722, 1.585), [0.054, 0.021, 0.04], A),
    rod(px(0.64, 0.702, 1.565), px(0.7, 0.716, 1.548), 0.0105, 0.008),
    ...nearFingers,
  );
  const farFingers: Sdf[] = [];
  for (let i = 0; i < 4; i++) farFingers.push(rod(px(0.625, 0.666 + 0.006 * i, 1.685 - 0.012 * i), px(0.657, 0.677 + 0.004 * i, 1.665 - 0.012 * i), 0.0085, 0.007));
  const farHand: Sdf = join(
    0.008,
    rod(px(0.516, 0.652, 1.725), px(0.555, 0.665, 1.7), 0.027, 0.026),
    ball(px(0.595, 0.672, 1.68), [0.05, 0.019, 0.036], A),
    ...farFingers,
  );
  const lapWork: Sdf = rough(ball(L(0.13, 0.625, 0.03), [0.17, 0.08, 0.17], A), 0.016, 0.04);
  const skirt: Sdf = above(
    join(
      0.06,
      ball(L(0.06, 0.535, 0), [0.33, 0.125, 0.23], A),
      // the skirt spread over the front of the seat between the arms
      ball(L(0.2, 0.5, 0), [0.19, 0.105, 0.272], A),
      ball(L(0.37, 0.565, 0.03), [0.14, 0.125, 0.17], A),
      rod(L(0.4, 0.48, 0), L(0.46, 0.12, 0.02), 0.17, 0.24),
      ball(L(0.47, 0.07, 0.02), [0.27, 0.09, 0.27], A),
    ),
    0.012,
  );

  /* ----- traced volumes, each on its own solid ----- */
  const parts: Record<string, Built> = {};
  const P = T.PAINT;
  parts.nearHand = S.piece({ name: 'near hand and cuff', outline: T.NEAR_HAND, solid: nearHand, z: [1.45, 1.72], fill: P.hand, cell: 0.005, round: 0.006, min: 0.014, parent: g, shade: 0.72 });
  parts.sleeve = S.piece({ name: 'near sleeve', outline: T.SLEEVE, solid: sleeve, z: [1.3, 1.75], fill: P.jacket, cell: 0.008, round: 0.014, min: 0.03, parent: g });
  parts.farHand = S.piece({ name: 'far hand', outline: T.FAR_HAND, solid: farHand, z: [1.55, 1.85], fill: P.hand, cell: 0.005, round: 0.006, min: 0.014, parent: g, shade: 0.72 });
  parts.lapWork = S.piece({ name: 'lace work on the lap', outline: T.LAP_WORK, solid: lapWork, z: [1.35, 1.95], fill: P.lace, cell: 0.008, round: 0.012, min: 0.03, parent: g, shade: 0.74 });
  parts.jabot = S.piece({ name: 'jabot and bow', outline: T.JABOT, solid: jabot, z: [1.38, 1.85], fill: P.lace, cell: 0.007, round: 0.012, min: 0.025, parent: g, shade: 0.74 });
  parts.collar = S.piece({ name: 'lace collar', outline: T.COLLAR, solid: collar, z: [1.4, 1.85], fill: P.lace, cell: 0.007, round: 0.008, min: 0.02, parent: g, shade: 0.74 });
  parts.face = S.piece({ name: 'face', outline: T.FACE, solid: face, z: [1.36, 1.82], fill: P.skin, cell: 0.0045, round: 0.012, min: 0.03, parent: g, shade: 0.74 });
  parts.hair = S.piece({ name: 'fringe and curls', outline: T.HAIR, solid: hair, z: [1.36, 1.82], fill: P.hair, cell: 0.005, round: 0.008, min: 0.03, parent: g });
  parts.hat = S.piece({ name: 'bonnet', outline: T.HAT, solid: hat, z: [1.36, 1.86], fill: P.bonnet, cell: 0.006, round: 0.01, min: 0.03, parent: g });
  parts.torso = S.piece({ name: 'jacket', outline: T.TORSO, solid: torso, z: [1.3, 1.98], fill: P.jacket, cell: 0.009, round: 0.016, min: 0.04, parent: g });
  parts.skirt = S.piece({ name: 'skirt', outline: T.SKIRT, solid: skirt, z: [1.05, 2.25], fill: P.skirt, cell: 0.012, round: 0.014, min: 0.04, trim: true, parent: g });

  /* ----- modelled outright: what the canvas does not show ----- */
  const unseen = { project: false } as const;
  // back hair under the bonnet, a low chignon and loose curls on the nape
  S.mesh(
    'back hair',
    merged([
      orb(H(-0.036, 0, 0.004), [0.089, 0.106, 0.088], headYaw, 20),
      lump(H(-0.108, 0, -0.05), [0.052, 0.046, 0.042], { amp: 0.22, scale: 0.5, seed: 3 }),
      lump(H(-0.085, 0.05, -0.085), [0.026, 0.03, 0.024], { amp: 0.3, scale: 0.5, seed: 5 }),
      lump(H(-0.094, -0.028, -0.088), [0.024, 0.03, 0.024], { amp: 0.3, scale: 0.5, seed: 8 }),
      lump(H(-0.105, 0.005, -0.1), [0.022, 0.028, 0.022], { amp: 0.3, scale: 0.5, seed: 9 }),
    ]),
    P.hair,
    g,
    unseen,
  );
  // curls over the far ear and temple, and a few behind the near ear
  const sideCurls: THREE.BufferGeometry[] = [];
  for (const [az, el, r] of [
    [100, 20, 0.03], [118, 22, 0.03], [137, 18, 0.029], [103, -4, 0.029], [122, -6, 0.03], [141, -8, 0.028], [108, -28, 0.026], [127, -32, 0.027], [146, -30, 0.025],
    [-112, 14, 0.026], [-128, -8, 0.026], [-116, -30, 0.024], [-140, 10, 0.026],
  ] as Array<[number, number, number]>) {
    sideCurls.push(lump(Hs(az, el, 0.097), [r, r * 1.1, r], { amp: 0.32, scale: 0.45, seed: az + el }));
  }
  S.mesh('side curls', merged(sideCurls), P.hair, g, unseen);
  // the bonnet's crown gathered at the back, with a tied band
  S.mesh(
    'bonnet back',
    merged([orb(H(-0.058, 0, 0.082), [0.1, 0.084, 0.098], headYaw, 20), lump(H(-0.12, 0, 0.04), [0.07, 0.05, 0.05], { amp: 0.16, scale: 0.6, seed: 2, yaw: headYaw })]),
    P.bonnet,
    g,
    unseen,
  );
  // lace frill carried round the far side and the back of the bonnet
  const frill: THREE.Vector3[] = [];
  for (let az = 84; az <= 276; az += 12) {
    const up = 0.05 + 0.035 * Math.cos(((az - 180) * DEG) / 1.4);
    const c = Math.cos(az * DEG);
    const s = Math.sin(az * DEG);
    const wave = 1 + 0.035 * Math.sin(az * 0.9);
    frill.push(new THREE.Vector3(...H(0.104 * c * wave - 0.024, 0.096 * s * wave, up)));
  }
  S.mesh('bonnet frill', sweep(frill, (_t, s) => 0.017 * (1 + 0.28 * Math.sin((s / 0.02) * Math.PI * 2)), { radial: 8, step: 0.004, flat: [1, 0.7] }), P.bonnetLace, g, { ...unseen, shade: 0.72 });
  // the ribbon down the far cheek to the bow, the bow's two loops and tails
  const bowAt = parts.jabot.at(0.458, 0.436);
  const bow = new THREE.Vector3(bowAt.x, bowAt.y, bowAt.z + 0.004);
  const farTemple = new THREE.Vector3(...Hs(98, 12, 0.108));
  const farJaw = new THREE.Vector3(...Hs(84, -42, 0.106));
  const ribbon = [
    sweep([farTemple, new THREE.Vector3(...Hs(94, -14, 0.109)), farJaw, bow], 0.0105, { radial: 6, step: 0.008, flat: [1, 0.35] }),
    sweep([new THREE.Vector3(...Hs(-98, 22, 0.108)), new THREE.Vector3(...Hs(-100, 0, 0.108)), new THREE.Vector3(...Hs(-96, -22, 0.106))], 0.0105, { radial: 6, step: 0.008, flat: [1, 0.35] }),
  ];
  const loop = (sx: number): THREE.BufferGeometry => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) {
      const t = (i / 8) * Math.PI * 2;
      pts.push(new THREE.Vector3(bow.x + sx * (0.001 + 0.0095 * (1 - Math.cos(t))), bow.y + 0.007 * Math.sin(t) + 0.002, bow.z + 0.006 * Math.sin(t) * sx - 0.003 * (1 - Math.cos(t))));
    }
    return sweep(pts, 0.004, { radial: 6, step: 0.004, closed: true, flat: [1, 0.45] });
  };
  ribbon.push(loop(1), loop(-1), orb([bow.x, bow.y, bow.z], [0.006, 0.006, 0.005]));
  for (const sx of [1, -1]) {
    ribbon.push(sweep([bow.clone(), new THREE.Vector3(bow.x + sx * 0.006, bow.y - 0.016, bow.z + 0.003), new THREE.Vector3(bow.x + sx * 0.011, bow.y - 0.032, bow.z - 0.001)], 0.0045, { radial: 6, step: 0.006, flat: [1, 0.3] }));
  }
  S.mesh('bonnet ribbon and bow', merged(ribbon), P.ribbon, g, { within: [T.JABOT, T.FACE, T.HAIR], shade: 0.7 });

  // jacket buttons down the front edge
  const buttons: THREE.BufferGeometry[] = [];
  for (const [u, v] of [[0.474, 0.522], [0.484, 0.548], [0.491, 0.574], [0.496, 0.6], [0.5, 0.625], [0.505, 0.648], [0.512, 0.669]] as Array<[number, number]>) {
    const p = parts.torso.at(u - 0.006, v);
    buttons.push(orb([p.x + 0.004, p.y, p.z + 0.003], [0.0062, 0.0062, 0.0045], A, 8));
  }
  S.mesh('jacket buttons', merged(buttons), P.ribbon, g, { within: [T.TORSO] });

  // the needle, from the near fingers out over the work
  const n0 = parts.nearHand.at(0.742, 0.704);
  const n1 = parts.lapWork.at(0.832, 0.713);
  S.tube('needle', [new THREE.Vector3(n0.x - 0.012, n0.y + 0.003, n0.z + 0.006), new THREE.Vector3(n1.x, n1.y + 0.004, n1.z + 0.012)], 0.0024, P.ribbon, g, { radial: 5, step: 0.03 });

  // trailing end of the work over the far knee, and the shoes under the hem
  S.mesh('work end', lump(L(0.3, 0.63, -0.06), [0.07, 0.035, 0.08], { amp: 0.25, scale: 0.4, seed: 4 }), P.lace, g, { ...unseen, shade: 0.74 });
  S.mesh(
    'shoes',
    merged([orb(L(0.71, 0.035, 0.07), [0.075, 0.035, 0.034], A, 12), orb(L(0.66, 0.035, -0.06), [0.07, 0.035, 0.034], A + 0.25, 12)]),
    { ...P.ribbon, tint: [0.5, 0.45, 0.45] },
    g,
    unseen,
  );
  // petticoat edge showing under the hem
  const hem: THREE.Vector3[] = [];
  for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2;
    hem.push(new THREE.Vector3(...L(0.47 + 0.262 * Math.cos(t), 0.02 + 0.006 * Math.sin(t * 5), 0.02 + 0.262 * Math.sin(t))));
  }
  S.mesh('petticoat edge', sweep(hem, (_t, s) => 0.012 * (1 + 0.3 * Math.sin((s / 0.05) * Math.PI * 2)), { radial: 6, step: 0.012, closed: true }), P.lace, g, { ...unseen, shade: 0.74 });

  a.block(...((): [number, number, number] => {
    const c = L(0.5, 0, 0.02);
    return [c[0], c[2], 0.2];
  })());
  return { parts, group: g };
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { CAM, CHAIR, DEG, chairToWorld } from './plan';
import { OutlineField, firstHit, surfaceNets, withinSilhouette } from './figure';
import { ball, join, rod, rough, sweep, type Fill, type Sdf, type Studio, type UV, type V3 } from './studio';
import * as T from './traces';

/** Chair-local point (f forward, y up, r toward the painter) in world coordinates. */
const L = (f: number, y: number, r: number): V3 => chairToWorld(f, y, r);
const A = CHAIR.yaw;

/** A built part: its mesh and the world point the painter saw at (u, v) on it. */
export interface Part {
  mesh: THREE.Object3D;
  at(u: number, v: number): THREE.Vector3;
}

/** Materials of the figure, in the order of `FILLS`. */
const SKIN = 0;
const HAIR = 1;
const BONNET = 2;
const LACE = 3;
const RIBBON = 4;
const JACKET = 5;
const WORK = 6;
const SKIRT = 7;
const SHOE = 8;

/** Labelled solid: the union is the body, the nearest member names the material. */
type Member = [number, Sdf];

function labelled(k: number, members: Member[]): { solid: Sdf; label: (x: number, y: number, z: number) => number } {
  const solid = join(k, ...members.map((m) => m[1]));
  const label = (x: number, y: number, z: number): number => {
    let best = Infinity;
    let id = members[0][0];
    for (const [l, s] of members) {
      const d = s(x, y, z);
      if (d < best) {
        best = d;
        id = l;
      }
    }
    return id;
  };
  return { solid, label };
}

/**
 * The sitter as four closed, joined volumes: head with hair and bonnet; jacket
 * with both arms, collar and jabot; the two hands with the work on her lap;
 * the skirt over her legs, down to her shoes. Each is cut to the painted
 * silhouette, so from the painter's eye it is the canvas, and from anywhere
 * else it is a modelled form whose unseen sides carry the paint of their
 * neighbours (see Studio.soft) instead of seams between traced pieces.
 */
export function buildSitter(a: AtelierContext, S: Studio): { parts: Record<string, Part>; group: THREE.Group } {
  const g = a.group('sitter');
  const px = (u: number, v: number, d: number): V3 => {
    const p = a.pixel(u, v, d);
    return [p.x, p.y, p.z];
  };

  /* ----- the painted silhouette: every traced form of the figure and what stands in front of it ----- */
  const rings: UV[][] = [T.HAT, T.HAIR, T.FACE, T.COLLAR, T.JABOT, T.TORSO, T.SLEEVE, T.NEAR_HAND, T.FAR_HAND, T.LAP_WORK, T.SKIRT, T.CHAIR_BACK];
  const field = new OutlineField(rings, Math.round(a.size.width / 2), Math.round(a.size.height / 2));
  const tanH = Math.tan((CAM.fov * DEG) / 2) * a.size.aspect;
  const keep = (s: Sdf) => withinSilhouette(s, field, a, tanH, 1.2);
  const inside = (u: number, v: number) => field.at(u, v) < 1.5;
  // where each material was painted, to take its colour from (well inside its own contours)
  const fq = (r: UV[][]) => new OutlineField(r, Math.round(a.size.width / 4), Math.round(a.size.height / 4));
  const own: Record<number, OutlineField> = {
    0: fq([T.FACE, T.NEAR_HAND, T.FAR_HAND]),
    1: fq([T.HAIR]),
    2: fq([T.HAT]),
    3: fq([T.COLLAR, T.JABOT]),
    5: fq([T.TORSO, T.SLEEVE]),
    6: fq([T.LAP_WORK]),
    7: fq([T.SKIRT]),
  };
  const notOver: Record<number, OutlineField> = { 5: fq([T.JABOT, T.COLLAR, T.NEAR_HAND, T.FAR_HAND]), 7: fq([T.LAP_WORK, T.NEAR_HAND, T.SLEEVE, T.TORSO]) };
  const source = (label: number, u: number, v: number): boolean => {
    const f = own[label];
    if (!f) return true;
    if (f.at(u, v) > -2) return false;
    const x = notOver[label];
    return !x || x.at(u, v) > 2;
  };
  for (const r of rings.slice(0, -1)) a.erase(r.map(([u, v]) => [Math.min(1, Math.max(0, u)), Math.min(1, Math.max(0, v))] as UV), 3);

  /** world box round a chair-local box */
  const box = (f0: number, f1: number, y0: number, y1: number, r0: number, r1: number): [V3, V3] => {
    const lo: V3 = [Infinity, y0, Infinity];
    const hi: V3 = [-Infinity, y1, -Infinity];
    for (const f of [f0, f1]) {
      for (const r of [r0, r1]) {
        const q = L(f, 0, r);
        lo[0] = Math.min(lo[0], q[0]);
        lo[2] = Math.min(lo[2], q[2]);
        hi[0] = Math.max(hi[0], q[0]);
        hi[2] = Math.max(hi[2], q[2]);
      }
    }
    return [lo, hi];
  };

  const P = T.PAINT;
  const FILLS: Fill[] = [P.skin, { rect: [0.3, 0.322, 0.4, 0.336], w: 0.06, h: 0.03, tint: [1.12, 0.98, 0.86] }, P.bonnet, P.bonnetLace, P.ribbon, P.jacket, P.lace, P.skirt, { ...P.ribbon, tint: [0.45, 0.42, 0.45] }];

  /* ----- head frame: the face is turned 33° from the painter's side toward the front of the chair ----- */
  const phi = 33 * DEG;
  const Hl: V3 = [-0.262, 1.112, 0];
  const nL: V3 = [Math.sin(phi), 0, Math.cos(phi)];
  const lL: V3 = [Math.cos(phi), 0, -Math.sin(phi)];
  /** point at `fwd` along the face normal, `side` toward the sitter's left, `up` */
  const H = (fwd: number, side: number, up: number): V3 => L(Hl[0] + nL[0] * fwd + lL[0] * side, Hl[1] + up, Hl[2] + nL[2] * fwd + lL[2] * side);
  /** point on a shell of radius `rad` round the head at azimuth/elevation (degrees; azimuth 0 = the nose, 90 = her left) */
  const Hs = (az: number, el: number, rad: number): V3 => {
    const c = Math.cos(el * DEG) * rad;
    return H(c * Math.cos(az * DEG), c * Math.sin(az * DEG), rad * Math.sin(el * DEG) * 1.12);
  };
  const headYaw = A - phi;

  /* ----- head: skull, face and neck as one solid; hair grown over it; the bonnet on the hair ----- */
  const skin: Sdf = join(
    0.025,
    ball(H(0, 0, 0), [0.098, 0.112, 0.096], headYaw),
    // jaw and chin, cheeks, brow
    ball(H(0.042, 0, -0.072), [0.06, 0.048, 0.056], headYaw),
    ball(H(0.075, 0, -0.088), [0.024, 0.022, 0.026], headYaw),
    ball(H(0.06, 0.048, -0.026), [0.038, 0.036, 0.04]),
    ball(H(0.06, -0.048, -0.026), [0.038, 0.036, 0.04]),
    ball(H(0.072, 0, 0.034), [0.03, 0.018, 0.07], headYaw),
    // nose and lips
    rod(H(0.088, 0, 0.012), H(0.114, 0, -0.03), 0.01, 0.013),
    ball(H(0.09, 0, -0.058), [0.02, 0.011, 0.024], headYaw),
    // neck down into the collar
    rod(H(-0.012, 0, -0.06), L(-0.265, 0.93, 0.004), 0.047, 0.054),
  );
  const curls: Sdf[] = [ball(H(-0.006, 0, 0.004), [0.103, 0.117, 0.102], headYaw)];
  for (const [az, el, r] of [
    // fringe over the brow
    [-48, 36, 0.03], [-24, 40, 0.031], [0, 41, 0.032], [24, 40, 0.031], [48, 36, 0.03],
    // curls over the temples and ears, both sides, and behind
    [68, 18, 0.032], [80, -4, 0.03], [84, -26, 0.027], [72, -44, 0.022],
    [-74, 22, 0.028], [-88, 4, 0.024], [-100, -18, 0.026],
    [100, 20, 0.03], [118, 22, 0.03], [137, 18, 0.029], [103, -4, 0.029], [122, -6, 0.03], [141, -8, 0.028], [108, -28, 0.026], [127, -32, 0.027], [146, -30, 0.025],
    [-112, 14, 0.026], [-128, -8, 0.026], [-116, -30, 0.024], [-140, 10, 0.026],
    // low chignon on the nape
    [180, -20, 0.045], [160, -34, 0.032], [-160, -34, 0.032], [180, -42, 0.03],
  ] as Array<[number, number, number]>) {
    curls.push(ball(Hs(az, el, 0.098), [r, r * 1.05, r]));
  }
  const hair: Sdf = rough(join(0.014, ...curls), 0.006, 0.018);
  const bonnet: Sdf = join(
    0.022,
    ball(H(-0.03, 0, 0.1), [0.116, 0.1, 0.12], headYaw),
    ball(H(-0.062, 0, 0.082), [0.1, 0.086, 0.1], headYaw),
    ball(H(-0.122, 0, 0.04), [0.07, 0.05, 0.052], headYaw),
    ball(px(0.355, 0.197, 1.585), [0.055, 0.028, 0.06]),
    ball(px(0.42, 0.255, 1.54), [0.05, 0.045, 0.05]),
  );
  // the lace frill: on the canvas along the bonnet's front edge, modelled on round the far side and back
  const frillPts: V3[] = [px(0.238, 0.302, 1.575), px(0.31, 0.302, 1.5), px(0.39, 0.287, 1.475), px(0.45, 0.25, 1.5), px(0.462, 0.215, 1.54), px(0.487, 0.295, 1.61)];
  const frillParts: Sdf[] = [ball(px(0.478, 0.222, 1.585), [0.03, 0.03, 0.03])];
  for (let i = 0; i + 1 < frillPts.length; i++) frillParts.push(rod(frillPts[i], frillPts[i + 1], 0.022, 0.023));
  let prev: V3 | null = null;
  for (let az = 84; az <= 276; az += 16) {
    const up = 0.05 + 0.035 * Math.cos(((az - 180) * DEG) / 1.4);
    const wave = 1 + 0.035 * Math.sin(az * 0.9);
    const p = H(0.104 * Math.cos(az * DEG) * wave - 0.024, 0.096 * Math.sin(az * DEG) * wave, up);
    if (prev) frillParts.push(rod(prev, p, 0.016, 0.016));
    prev = p;
  }
  const frill: Sdf = rough(join(0.01, ...frillParts), 0.006, 0.012);
  // ribbon from the far temple down the jaw to the bow, and its near end over the ear
  const farTemple = Hs(98, 12, 0.108);
  const farJaw = Hs(84, -42, 0.106);
  const bowAt = px(0.457, 0.435, 1.555);
  const ribbon: Sdf = join(
    0.004,
    rod(farTemple, Hs(94, -14, 0.109), 0.009, 0.009),
    rod(Hs(94, -14, 0.109), farJaw, 0.009, 0.009),
    rod(farJaw, bowAt, 0.009, 0.008),
    ball(bowAt, [0.018, 0.012, 0.012], A),
    rod(Hs(-98, 22, 0.108), Hs(-96, -22, 0.106), 0.009, 0.009),
  );
  const head = labelled(0.012, [
    [SKIN, skin],
    [HAIR, hair],
    [BONNET, bonnet],
    [LACE, frill],
    [RIBBON, ribbon],
  ]);
  const headSolid = keep(head.solid);
  const hc = H(-0.02, 0, 0.0);
  const headMesh = S.soft('head, hair and bonnet', surfaceNets(headSolid, [hc[0] - 0.2, hc[1] - 0.24, hc[2] - 0.2], [hc[0] + 0.2, hc[1] + 0.26, hc[2] + 0.2], 0.0038), g, {
    label: head.label,
    fills: FILLS,
    inside,
    source,
    brush: { rect: [0.25, 0.2, 0.36, 0.3], size: 0.09, strength: 0.28 },
    shade: 0.7,
    reach: 0.22,
  });

  /* ----- jacket with both arms, collar and jabot ----- */
  const shoulder = px(0.337, 0.512, 1.47);
  const elbow = px(0.402, 0.752, 1.47);
  const wrist = px(0.563, 0.737, 1.585);
  const farShoulder = L(-0.25, 0.92, -0.15);
  const farElbow = L(-0.17, 0.66, -0.19);
  const farWrist = px(0.516, 0.652, 1.725);
  const jacket: Sdf = join(
    0.05,
    // chest and bust, waist, hips on the seat
    ball(L(-0.255, 0.86, 0), [0.128, 0.15, 0.165], A),
    ball(L(-0.2, 0.84, 0), [0.1, 0.075, 0.13], A),
    ball(L(-0.235, 0.68, 0), [0.13, 0.16, 0.16], A),
    ball(L(-0.2, 0.52, 0), [0.17, 0.13, 0.2], A),
    // shoulders, the near one under the sleeve, the far one rounded off behind
    ball(shoulder, [0.068, 0.064, 0.068]),
    ball(farShoulder, [0.062, 0.06, 0.062]),
  );
  const sleeves: Sdf = join(
    0.025,
    rod(shoulder, elbow, 0.062, 0.053),
    rod(elbow, wrist, 0.051, 0.039),
    rod(farShoulder, farElbow, 0.056, 0.05),
    rod(farElbow, farWrist, 0.048, 0.036),
  );
  const collar: Sdf = rough(ball(L(-0.25, 0.972, 0), [0.096, 0.044, 0.096], A), 0.005, 0.014);
  const jabot: Sdf = rough(
    join(
      0.03,
      ball(L(-0.105, 0.9, 0.03), [0.07, 0.085, 0.115], A),
      ball(L(-0.16, 0.955, 0.08), [0.072, 0.04, 0.088], A),
      ball(L(-0.13, 0.82, 0.02), [0.05, 0.06, 0.08], A),
      ball(px(0.457, 0.435, 1.555), [0.024, 0.026, 0.024]),
      // its lower lobes falling over the jacket front
      ball(px(0.505, 0.55, 1.52), [0.035, 0.045, 0.035]),
      ball(px(0.565, 0.505, 1.5), [0.032, 0.03, 0.032]),
      // tiers of the frill, each a little out from the one above
      ball(L(-0.12, 0.93, 0.06), [0.06, 0.02, 0.085], A),
      ball(L(-0.1, 0.88, 0.04), [0.065, 0.02, 0.09], A),
      ball(L(-0.095, 0.83, 0.02), [0.06, 0.02, 0.08], A),
    ),
    0.01,
    0.014,
  );
  // cuffs of lace round both wrists
  const cuffs: Sdf = join(0.006, rod(px(0.545, 0.735, 1.585), wrist, 0.043, 0.043), rod(L(-0.13, 0.656, -0.15), farWrist, 0.038, 0.038));
  const body = labelled(0.018, [
    [JACKET, join(0.04, jacket, sleeves)],
    [LACE, collar],
    [LACE, jabot],
    [LACE, cuffs],
  ]);
  const bodyMesh = S.soft('jacket, arms and jabot', surfaceNets(keep(body.solid), ...box(-0.42, 0.05, 0.36, 1.06, -0.26, 0.22), 0.0065), g, {
    label: body.label,
    fills: FILLS,
    inside,
    source,
    brush: { rect: [0.3, 0.53, 0.42, 0.7], size: 0.2, strength: 0.32 },
    shade: 0.6,
    reach: 0.12,
  });

  /* ----- hands joined at the wrist, and the white work on her lap ----- */
  const fingers: Sdf[] = [];
  for (let i = 0; i < 4; i++) {
    const k = px(0.695 + 0.004 * i, 0.698 + 0.011 * i, 1.6 - 0.012 * i);
    const m = px(0.734 + 0.003 * i, 0.704 + 0.011 * i, 1.59 - 0.012 * i);
    const t = px(0.738, 0.722 + 0.008 * i, 1.566 - 0.008 * i);
    fingers.push(rod(k, m, 0.0092, 0.0084), rod(m, t, 0.0084, 0.0072));
  }
  for (let i = 0; i < 4; i++) fingers.push(rod(px(0.625, 0.666 + 0.006 * i, 1.685 - 0.012 * i), px(0.657, 0.677 + 0.004 * i, 1.665 - 0.012 * i), 0.0088, 0.0072));
  const hands: Sdf = join(
    0.012,
    // near wrist from inside the cuff, back of the hand, thumb
    rod(px(0.55, 0.737, 1.585), px(0.6, 0.735, 1.59), 0.034, 0.034),
    ball(px(0.652, 0.722, 1.585), [0.054, 0.022, 0.04], A),
    rod(px(0.64, 0.702, 1.565), px(0.7, 0.716, 1.548), 0.011, 0.0085),
    // far wrist and hand
    rod(px(0.505, 0.652, 1.73), px(0.555, 0.665, 1.7), 0.027, 0.026),
    ball(px(0.595, 0.672, 1.68), [0.05, 0.02, 0.036], A),
    ...fingers,
  );
  const work: Sdf = rough(join(0.03, ball(L(0.11, 0.63, 0.0), [0.15, 0.04, 0.13], A), ball(L(0.24, 0.625, 0.04), [0.09, 0.035, 0.09], A), ball(L(0.3, 0.615, -0.07), [0.07, 0.03, 0.08], A)), 0.012, 0.03);
  const needle: Sdf = rod(px(0.735, 0.705, 1.56), px(0.835, 0.712, 1.6), 0.0026, 0.0022);
  const lap = labelled(0.006, [
    [SKIN, hands],
    [WORK, work],
    [RIBBON, needle],
  ]);
  const lapMesh = S.soft('hands and the work on her lap', surfaceNets(keep(lap.solid), ...box(-0.15, 0.4, 0.52, 0.74, -0.2, 0.22), 0.004), g, {
    label: lap.label,
    fills: FILLS,
    inside,
    source,
    brush: { rect: [0.62, 0.66, 0.84, 0.76], size: 0.08, strength: 0.35 },
    shade: 0.7,
    reach: 0.08,
  });

  /* ----- skirt over the thighs, knees and shins, falling to the ground; shoes under the hem ----- */
  const skirtBody: Sdf = join(
    0.07,
    // seat and thighs along the seat, knees together just beyond its front edge
    ball(L(0.06, 0.535, 0), [0.33, 0.125, 0.23], A),
    ball(L(0.2, 0.5, 0), [0.19, 0.105, 0.272], A),
    ball(L(0.37, 0.565, 0.03), [0.14, 0.125, 0.17], A),
    // the fall from the knees, widening to the hem on the ground
    rod(L(0.4, 0.48, 0), L(0.46, 0.12, 0.02), 0.17, 0.24),
    ball(L(0.47, 0.07, 0.02), [0.27, 0.09, 0.27], A),
    // spread over the whole seat out to its near edge, where it shows between the arches
    ball(L(-0.02, 0.44, 0.02), [0.32, 0.045, 0.3], A),
    // folds pooled behind the calves, under the seat
    ball(L(0.3, 0.12, 0.0), [0.22, 0.12, 0.25], A),
  );
  // soft pleats falling from the knees, deepening toward the hem
  const kc = L(0.42, 0, 0.01);
  const skirtSolid: Sdf = (x, y, z) => {
    const fall = Math.min(1, Math.max(0, (0.5 - y) / 0.4));
    const ang = Math.atan2(z - kc[2], x - kc[0]);
    const pleat = 0.016 * fall * Math.sin(ang * 11 + 0.6 * Math.sin(y * 9)) + 0.006 * Math.sin(ang * 23 + y * 14);
    return Math.max(skirtBody(x, y, z) - pleat, 0.006 - y);
  };
  const toes: Sdf = join(0.01, ball(L(0.71, 0.04, 0.07), [0.07, 0.04, 0.035], A), ball(L(0.68, 0.04, -0.06), [0.066, 0.04, 0.034], A + 0.25));
  const shoes: Sdf = (x, y, z) => Math.max(toes(x, y, z), -y);
  const lower = labelled(0.0, [
    [SKIRT, skirtSolid],
    [SHOE, shoes],
  ]);
  const skirtMesh = S.soft('skirt and shoes', surfaceNets(keep(lower.solid), ...box(-0.3, 0.78, -0.02, 0.72, -0.3, 0.33), 0.012), g, {
    label: lower.label,
    fills: FILLS,
    inside,
    source,
    brush: { rect: [0.67, 0.865, 0.86, 0.94], size: 0.3, strength: 0.62 },
    shade: 0.58,
    reach: 0.32,
  });
  // petticoat edge showing under the hem
  const hem: THREE.Vector3[] = [];
  for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2;
    hem.push(new THREE.Vector3(...L(0.47 + 0.262 * Math.cos(t), 0.02 + 0.006 * Math.sin(t * 5), 0.02 + 0.262 * Math.sin(t))));
  }
  S.mesh('petticoat edge', sweep(hem, (_t, s) => 0.012 * (1 + 0.3 * Math.sin((s / 0.05) * Math.PI * 2)), { radial: 6, step: 0.012, closed: true }), P.lace, g, { project: false, shade: 0.74 });

  a.block(...((): [number, number, number] => {
    const c = L(0.5, 0, 0.02);
    return [c[0], c[2], 0.2];
  })());

  const on = (mesh: THREE.Object3D, solid: Sdf): Part => ({
    mesh,
    at: (u, v) => firstHit(solid, (uu, vv, d) => a.pixel(uu, vv, d), u, v, 1.0, 2.4) ?? a.pixel(u, v, 1.6),
  });
  const parts: Record<string, Part> = {
    head: on(headMesh, headSolid),
    body: on(bodyMesh, body.solid),
    lap: on(lapMesh, lap.solid),
    skirt: on(skirtMesh, lower.solid),
  };
  return { parts, group: g };
}

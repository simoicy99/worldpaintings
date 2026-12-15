import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { KRISHNA_ROCK, PADS, STAIR, ss } from './ground';
import { FACE_PALETTE, GROUND_PALETTE, Mass, pick, rand, ROCK, UNDER_PALETTE, type Cover, type V3 } from './rock';
import { buildVault, strataColor, vaultColor } from './vault';

/**
 * Govardhan as one rigid, horseshoe-shaped mass held up by Krishna:
 *
 *  - the painted face (reliefs) is its front lobe, held at the rim by his hand;
 *  - two arms run back outside the frame's left and right edges;
 *  - the arms close over the painter in a roof whose front edge stays above the
 *    frame's top ray (37° up at the eye), so the storm sky band at the top of the
 *    folio is a real gap between roof and face.
 *
 * Everything modelled here is checked against the painter's eye: it lies outside the
 * frame or behind the painted relief that covers it, so the opening stays the original.
 */

export interface MountainParts {
  group: THREE.Group;
  /** the rock knob the raised hand presses (anchor parent for `hand`) */
  knob: THREE.Group;
  /** roof underside height over (x, z), for the plan */
  roofUnder: (x: number, z: number) => number;
}

/** elevation (radians, from the painter's eye) of the studies' painted canopy edge on the far wall */
const ROOF_EDGE = 19.2 * (Math.PI / 180);

/** the roof's plan: an ellipse over the painter */
const ROOF = { cx: 0, cz: 0.7, ax: 9.6, az: 6.5 };

export function roofE(x: number, z: number): number {
  return Math.hypot((x - ROOF.cx) / ROOF.ax, (z - ROOF.cz) / ROOF.az);
}

/** underside of the roof: a vault 6.6 m up, lowering to 4.4 m at the rim, lifted at the front */
export function roofUnder(x: number, z: number): number {
  const e = roofE(x, z);
  return 6.6 - 2.2 * e * e + 1.6 * ss(-1.5, -6.0, z) * (1 - ss(5.5, 8.5, Math.abs(x)));
}

export function buildMountain(a: AtelierContext, faceCovers: Cover[]): MountainParts {
  const group = a.group('govardhan:mountain');

  /* ----- roof over the painter: one painted scalloped underside, thick body, scalloped dome ----- */
  const under = new Mass(a, 'roof:rim-lips', 101, []);
  const body = new Mass(a, 'roof:body', 202, [], 0.25, 2);
  const dome = new Mass(a, 'roof:dome', 303, [], 0.25, 2);
  // the three studies paint the same canopy on the far wall, its edge at ~19° above the
  // painter's horizontal: the modelled roof keeps its lowest edge on that line, so from the
  // shelter its rim runs straight on into the painted canopy (one canopy, not two slabs)
  for (const m of [under, body, dome]) m.floor = ROOF_EDGE;
  const ey = a.eye.y;
  const cone = (x: number, z: number) => ey + Math.tan(ROOF_EDGE) * Math.hypot(x, z) + 0.02;
  // the vault's base: the designed roof, or just above the canopy line where that is higher
  const base = (x: number, z: number) => Math.max(roofUnder(x, z), cone(x, z) + 0.74);
  // the underside: continuous courses of scalloped lobes, painted per pixel (vault.ts)
  buildVault(a, group, base, cone);
  const r = rand(7);
  for (let gx = -10.4; gx <= 10.4; gx += 1.55) {
    for (let gz = -6.6; gz <= 8.2; gz += 1.5) {
      const x = gx + (r() - 0.5) * 0.7;
      const z = gz + (r() - 0.5) * 0.7;
      const e = roofE(x, z);
      if (e > 1.02) continue;
      const y = base(x, z);
      // (the old free-hanging lobes are now the painted vault; keep the stream as it was)
      for (let k = 0; k < 5; k++) r();
      pick(r, UNDER_PALETTE);
      body.add({ c: [x + (r() - 0.5) * 0.6, y + 1.7 + r() * 0.5, z + (r() - 0.5) * 0.6], r: [1.6 + r() * 0.5, 1.1 + r() * 0.4, 1.6 + r() * 0.5], yaw: r() * 6.28, color: pick(r, FACE_PALETTE), shelf: 0.3 });
      const top = y + 3.0 + 2.2 * Math.max(0, 1 - e * e);
      dome.add({ c: [x, top, z], r: [1.7 + r() * 0.6, 1.0 + r() * 0.5, 1.7 + r() * 0.6], yaw: r() * 6.28, tilt: (r() - 0.5) * 0.3, color: pick(r, FACE_PALETTE), shelf: 0.5 });
    }
  }
  // the rim: lips hanging below the edge all round (the scallops seen against the open rain),
  // each in the pigment of the vault's outermost course above it, so the courses run on into them
  for (let t = 0; t < Math.PI * 2; t += 0.085) {
    const x = ROOF.cx + Math.sin(t) * ROOF.ax * 0.97;
    const z = ROOF.cz + Math.cos(t) * ROOF.az * 0.97;
    const y = roofUnder(x, z);
    const s = 0.7 + r() * 0.5;
    pick(r, UNDER_PALETTE);
    under.add({ c: [x, y + 0.15, z], r: [s * 1.1, s * 0.75, s], yaw: t + (r() - 0.5) * 0.6, tilt: 0.25, color: vaultColor(x * 0.96, z * 0.96), shelf: 0.05 });
    body.add({ c: [x * 1.02, y + 1.4, z * 1.02], r: [s * 1.6, s * 1.3, s * 1.5], yaw: t, color: pick(r, FACE_PALETTE), shelf: 0.25 });
  }

  /* ----- the two arms: outside the frame's edges, from the roof to the painted face ----- */
  const arms = new Mass(a, 'arms', 404, faceCovers, 0.2);
  for (const side of [-1, 1]) {
    const path: V3[] = [
      [6.6, 5.8, -2.6],
      [5.6, 5.4, -5.2],
      [4.8, 5.3, -7.6],
      [4.4, 5.9, -10.2],
      [4.1, 7.0, -12.8],
      [3.9, 8.4, -15.6],
      [3.6, 9.8, -18.2],
    ];
    for (let i = 0; i + 1 < path.length; i++) {
      for (let k = 0; k < 4; k++) {
        const t = k / 4;
        const p = path[i].map((v, j) => v + (path[i + 1][j] - v) * t) as V3;
        const x = side * p[0];
        // the arm's own grotto underside (walked under on the first route) and its bulk above
        {
          const c: V3 = [x + side * (r() - 0.3) * 0.8, p[1] + r() * 0.4, p[2] + (r() - 0.5) * 0.6];
          const rr: V3 = [1.4 + r() * 0.6, 1.0 + r() * 0.3, 1.4 + r() * 0.5];
          const yaw = r() * 6.28;
          const tilt = (r() - 0.5) * 0.4;
          pick(r, UNDER_PALETTE);
          arms.add({ c, r: rr, yaw, tilt, color: strataColor(c[0], c[1], c[2]), shelf: 0.2 });
        }
        arms.add({ c: [x + side * (0.9 + r() * 0.8), p[1] + 1.8 + r() * 0.8, p[2] + (r() - 0.5)], r: [1.9 + r() * 0.6, 1.4 + r() * 0.4, 1.8 + r() * 0.5], yaw: r() * 6.28, color: pick(r, FACE_PALETTE), shelf: 0.4 });
        arms.add({ c: [x + side * (2.2 + r()), p[1] + 3.2 + r(), p[2] + (r() - 0.5)], r: [1.8 + r() * 0.6, 1.1 + r() * 0.4, 1.8], yaw: r() * 6.28, color: pick(r, FACE_PALETTE), shelf: 0.5 });
      }
    }
    // the arm's inner shoulder, behind the painted arm (fitted behind its relief)
    for (let i = 0; i < 26; i++) {
      const z = -6.9 - r() * 4.5;
      const y = 3.9 + r() * 3.2;
      const x = side * (1.6 + r() * 2.4);
      arms.add({ c: [x, y, z], r: [0.9 + r() * 0.6, 0.8 + r() * 0.5, 0.9 + r() * 0.6], yaw: r() * 6.28, color: pick(r, FACE_PALETTE), shelf: 0.3 });
    }
  }

  // the painted arms end at the frame's edges: round those cut sides off with lobes just
  // outside the frame (whatever reaches inside lies behind the paint)
  for (const [u, depth] of [[-0.035, 6.6], [1.035, 7.0]] as const) {
    for (let v = 0.16; v <= 0.5; v += 0.03) {
      for (const k of [0, 1]) {
        // deep enough that the part reaching inside the frame stays behind the painted arm
        const rx = 0.42 + r() * 0.2;
        const rz = 0.45 + r() * 0.15;
        const c = a.pixel(u, v, depth + 0.3 + rz * 1.3 + k * 0.9);
        arms.add({ c: [c.x, c.y, c.z], r: [rx, 0.36 + r() * 0.12, rz], yaw: 0, tilt: (r() - 0.5) * 0.3, color: pick(r, FACE_PALETTE), shelf: 0.3 });
      }
    }
  }

  /* ----- the front lobe behind the painted face: backing volume, flanks and grotto underside ----- */
  const back = new Mass(a, 'face:backing', 505, faceCovers, 0.3, 2);
  for (let z = -9.9; z >= -22; z -= 1.25) {
    for (let x = -5.5; x <= 5.8; x += 1.3) {
      for (let y = 4.2; y <= 15; y += 1.3) {
        const c: V3 = [x + (r() - 0.5) * 0.8, y + (r() - 0.5) * 0.8, z + (r() - 0.5) * 0.6];
        const uv = a.project(new THREE.Vector3(...c));
        // only where the face is painted (or outside the frame, on the flanks)
        const inFrame = uv && uv.u > 0 && uv.u < 1 && uv.v > 0 && uv.v < 1;
        if (!inFrame && Math.abs(c[0]) < 3) continue;
        if (!inFrame && c[1] > 13) continue;
        back.add({ c, r: [1.1 + r() * 0.5, 0.9 + r() * 0.4, 1.1 + r() * 0.5], yaw: r() * 6.28, tilt: (r() - 0.5) * 0.5, color: pick(r, FACE_PALETTE), shelf: 0.35 });
      }
    }
  }
  // underside of the front lobe: rises behind the rim along the painter's ray, so the
  // opening still sees the dark storm ground under it; seen from below it is a scalloped vault
  const faceUnder = new Mass(a, 'face:underside', 606, faceCovers, 0.2);
  // (staggered rows, close enough that no slot between them opens onto the far wall)
  let row = 0;
  // (the stream still draws its old pick, so the lobes keep their places)
  const band = (x: number, y: number, z: number) => (pick(r, UNDER_PALETTE), strataColor(x, y * 1.6, z));
  for (let d = 9.75; d <= 17; d += 0.7, row++) {
    const lift = 1.6 + (4.05 - 1.6) * (d / 9.4);
    for (let x = -4.6 + (row % 2) * 0.4; x <= 5.4; x += 0.8) {
      const ry = 0.5 + r() * 0.3;
      faceUnder.add({ c: [x + (r() - 0.5) * 0.3, lift + 0.15 + ry * 0.75, -d + (r() - 0.5) * 0.3], r: [0.85 + r() * 0.4, ry, 0.8 + r() * 0.3], yaw: r() * 6.28, tilt: (r() - 0.5) * 1.0, color: band(x, lift, -d), shelf: 0.1 });
    }
  }

  under.build(group);
  body.build(group);
  dome.build(group);
  arms.build(group);
  back.build(group);
  faceUnder.build(group);
  if (import.meta.env.DEV) {
    console.info(
      `[govardhan] lobes kept/dropped: roof ${under.kept + body.kept + dome.kept}/${under.dropped + body.dropped + dome.dropped}, arms ${arms.kept}/${arms.dropped}, face ${back.kept + faceUnder.kept}/${back.dropped + faceUnder.dropped}`,
    );
  }

  /* ----- the knob Krishna's fingers hold: a pendant of the rim, hidden behind the painted hand ----- */
  const knob = new THREE.Group();
  knob.name = 'hand:knob';
  group.add(knob);
  const tip = a.pixel(0.591, 0.5395, 9.3);
  const kn = new Mass(a, 'hand:pendant', 707, [...faceCovers], 0.0);
  kn.add({ c: [tip.x, tip.y + 0.36, -9.62], r: [0.32, 0.26, 0.3], color: ROCK.rose, shelf: 0 });
  kn.add({ c: [tip.x - 0.25, tip.y + 0.42, -9.75], r: [0.42, 0.3, 0.36], color: ROCK.slate, shelf: 0.1 });
  kn.build(knob);
  // the pendant's stem down to the fingertips (a sliver between the painted hand and the rim)
  a.limb('hand:stem', [tip.x + 0.01, tip.y + 0.3, -9.5], [tip.x, tip.y + 0.01, -9.36], 0.07, 0.04, ROCK.deepRose, knob);

  return { group, knob, roofUnder };
}

/* ------------------------------------------------------------------ the right crowd's bank */

/**
 * The rock the right-hand crowd stands on, filled in solid: the risers between its rows
 * (men, cattle, seated ledge), a wall behind the seated row climbing into the right arm's
 * underside, and the ledge's outer face beyond the frame. All fitted behind the paint, so
 * from the side the people stand on a contiguous bank, not in front of the far field.
 */
export function buildCrowdBank(a: AtelierContext, covers: Cover[]): THREE.Group {
  const g = a.group('govardhan:crowd-bank');
  const r = rand(4711);
  const bank = new Mass(a, 'crowd-bank', 1212, covers, 0.05, 2);
  const lobe = (x: number, y: number, z: number, rx: number, ry: number, rz: number, shelf = 0.5) =>
    bank.add({ c: [x + (r() - 0.5) * 0.12, y, z + (r() - 0.5) * 0.12], r: [rx * (0.9 + r() * 0.25), ry * (0.9 + r() * 0.25), rz * (0.9 + r() * 0.25)], yaw: r() * 6.28, color: pick(r, GROUND_PALETTE), shelf });
  // risers: under the cattle step (behind the standing men) and under the seated ledge
  for (let x = 0.85; x <= 3.7; x += 0.42) {
    lobe(x, 1.45, -8.95, 0.34, 0.5, 0.3, 0.6);
    lobe(x, 2.45, -9.35, 0.34, 0.62, 0.3, 0.6);
    lobe(x, 1.0, -9.3, 0.4, 0.6, 0.4, 0.7);
  }
  // behind the seated row: the rock rising from the ledge into the mountain's underside
  for (let x = 0.6; x <= 4.8; x += 0.5) {
    for (let y = 3.25; y <= 5.6; y += 0.45) {
      lobe(x, y, -11.15 - r() * 0.4, 0.42, 0.34, 0.4, 0.3);
    }
  }
  // the ledge's outer face and the bank beyond the frame's right edge, down to the slope
  for (let z = -8.0; z >= -11.4; z -= 0.45) {
    const x = 3.5 + Math.max(0, -z - 9) * 0.15;
    const top = a.ground(x - 0.3, z);
    for (let y = 0.35; y < top + 0.1; y += 0.5) lobe(x + (r() - 0.3) * 0.3, y, z, 0.42, 0.36, 0.4, 0.6);
  }
  // under the arm beyond the frame: the bank closes up into the arm's underside behind the people
  for (let z = -10.2; z >= -12.2; z -= 0.5) {
    for (let y = 3.0; y <= 5.4; y += 0.5) lobe(3.9 + r() * 0.8, y, z, 0.5, 0.42, 0.45, 0.3);
  }
  bank.build(g);
  return g;
}

/* ------------------------------------------------------------------ rocks on the ground */

/** Krishna's rock top: a few flat, textured stones on the plateau under his feet, so the floor reads as rock from behind */
export function buildKrishnaTop(a: AtelierContext, covers: Cover[]): THREE.Group {
  const g = a.group('krishna:top');
  const r = rand(1212);
  const top = new Mass(a, 'krishna:top', 1212, covers, 0.05);
  for (let i = 0; i < 7; i++) {
    const t = (i / 7) * Math.PI * 2 + r() * 0.4;
    const rr = KRISHNA_ROCK.r * (0.45 + r() * 0.35);
    top.add({
      c: [KRISHNA_ROCK.x + Math.sin(t) * rr, KRISHNA_ROCK.y - 0.04, KRISHNA_ROCK.z + Math.cos(t) * rr],
      r: [0.2 + r() * 0.12, 0.1 + r() * 0.04, 0.18 + r() * 0.12],
      yaw: t,
      color: pick(r, GROUND_PALETTE),
      shelf: 0.5,
    });
  }
  top.build(g);
  return g;
}

export function buildGroundRocks(a: AtelierContext, frontCovers: Cover[]): THREE.Group {
  const g = a.group('govardhan:ground-rocks');
  const r = rand(91);

  // Krishna's rock: its flanks and front under the pale lip, hidden behind the front rows
  const ped = new Mass(a, 'krishna:rock', 808, frontCovers, 0.05);
  for (let i = 0; i < 26; i++) {
    const t = (i / 26) * Math.PI * 2;
    const rr = KRISHNA_ROCK.r * (0.85 + r() * 0.2);
    ped.add({
      c: [KRISHNA_ROCK.x + Math.sin(t) * rr, 0.75 + r() * 0.35, KRISHNA_ROCK.z + Math.cos(t) * rr],
      r: [0.55 + r() * 0.25, 0.7 + r() * 0.2, 0.5 + r() * 0.2],
      yaw: t,
      color: pick(r, GROUND_PALETTE),
      shelf: 0.6,
    });
  }
  // terraces: rock risers under the herdsmen, the right ledge and the shelf of the first walk
  const ter = new Mass(a, 'terraces', 909, frontCovers, 0.05);
  const riser = (x0: number, x1: number, z: number, y: number, dir: number) => {
    for (let x = x0; x <= x1; x += 0.55) ter.add({ c: [x + (r() - 0.5) * 0.2, y * 0.55, z + dir * 0.15], r: [0.42 + r() * 0.2, y * 0.55, 0.4], yaw: r() * 6.28, color: pick(r, GROUND_PALETTE), shelf: 0.7 });
  };
  riser(PADS.herdStep.x0, PADS.herdStep.x1, PADS.herdStep.z1, PADS.herdStep.y, 1);
  riser(PADS.rightLedge.x0, PADS.rightLedge.x1, PADS.rightLedge.z1, PADS.rightLedge.y, 1);
  riser(PADS.rightCattle.x0, PADS.rightCattle.x1, PADS.rightCattle.z1, PADS.rightCattle.y, 1);
  riser(PADS.rightStep.x0, PADS.rightStep.x1, PADS.rightStep.z1, PADS.rightStep.y, 1);
  // the right ledge's outer face, seen from the slope beyond the frame
  // (stacked stones of a rounded size, not single storey-high lobes)
  for (let z = -11; z <= -7.6; z += 0.6) {
    const x = 3.45 + r() * 0.3;
    const yaw = r() * 6.28;
    const color = pick(r, GROUND_PALETTE);
    for (const [y, s] of [[0.45, 1], [1.25, 0.9], [2.0, 0.8]] as const) {
      if (y > a.ground(x - 0.4, z) + 0.2) continue;
      ter.add({ c: [x + (y - 1) * 0.12, y, z], r: [0.58 * s, 0.46 * s, 0.55 * s], yaw: yaw + y, color: y > 1 ? pick(r, GROUND_PALETTE) : color, shelf: 0.6 });
    }
  }
  // the shelf beside Krishna, its outer lip along the ramp
  for (let z = -10.8; z <= -8.8; z += 0.55) ter.add({ c: [-3.85 + r() * 0.2, 0.55, z], r: [0.45, 0.7, 0.4], yaw: r() * 6.28, color: pick(r, GROUND_PALETTE), shelf: 0.5 });

  // the lookout rock and its stair
  const L = PADS.lookout;
  const look = new Mass(a, 'lookout', 1010, null);
  const edge = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.55));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      look.add({ c: [x0 + (x1 - x0) * t, L.y * 0.5, z0 + (z1 - z0) * t], r: [0.5 + r() * 0.2, L.y * 0.53, 0.5 + r() * 0.2], yaw: r() * 6.28, color: pick(r, GROUND_PALETTE), shelf: 0.75 });
    }
  };
  edge(L.x0, L.z1, L.x1, L.z1);
  edge(L.x1, L.z0, L.x1, L.z1);
  edge(L.x0 + 0.9, L.z0, L.x1, L.z0);
  edge(L.x0, L.z0 + 0.9, L.x0, L.z1);
  for (let k = 1; k <= STAIR.n; k++) {
    const t = k / STAIR.n;
    const x = STAIR.x0 + (STAIR.x1 - STAIR.x0) * (t - 0.1);
    const z = STAIR.z0 + (STAIR.z1 - STAIR.z0) * (t - 0.1);
    const y = (L.y * Math.min(STAIR.n, k)) / (STAIR.n + 1);
    // a rounded stone tread whose top is the walked height
    look.add({ c: [x, y - 0.11, z], r: [0.62, 0.11, 0.3], yaw: -Math.atan2(STAIR.z1 - STAIR.z0, STAIR.x1 - STAIR.x0) + Math.PI / 2, color: k % 2 ? ROCK.stone : ROCK.grey, shelf: 1 });
    // its riser block below
    look.add({ c: [x + 0.08, Math.max(0.05, (y - 0.22) * 0.5), z + 0.08], r: [0.6, Math.max(0.06, (y - 0.15) * 0.55), 0.32], yaw: -Math.atan2(STAIR.z1 - STAIR.z0, STAIR.x1 - STAIR.x0) + Math.PI / 2, color: ROCK.mauve, shelf: 0.8 });
  }

  // boulders round the shelter's rim and in the grazing grounds (from the three studies)
  const strew = new Mass(a, 'boulders', 1111, frontCovers, 0.05);
  const spots: Array<[number, number, number]> = [
    [-6.2, 6.6, 0.9], [-4.6, 7.4, 0.6], [-1.2, 7.8, 0.5], [6.8, 6.4, 0.8], [7.6, 3.0, 0.7], [8.8, -1.6, 0.9], [8.2, -4.8, 0.7],
    [-8.4, -3.6, 0.8], [-9.6, 2.6, 0.7], [-7.4, 4.8, 0.6], [5.6, -5.2, 0.9], [6.8, -2.2, 0.6], [-4.8, -6.4, 0.7], [-5.6, -9.8, 0.9],
    [1.0, 8.9, 0.5], [-3.6, 12.6, 0.6], [9.6, 9.0, 0.8], [-10.6, 8.4, 0.7], [4.4, -9.6, 1.0], [-6.8, -7.4, 0.8],
  ];
  for (const [x, z, s] of spots) {
    const y = a.ground(x, z);
    strew.add({ c: [x, y + s * 0.35, z], r: [s * 1.2, s * 0.7, s], yaw: r() * 6.28, color: pick(r, GROUND_PALETTE), shelf: 0.7 });
    strew.add({ c: [x + s * 0.7, y + s * 0.2, z + s * 0.4], r: [s * 0.6, s * 0.4, s * 0.55], yaw: r() * 6.28, color: pick(r, GROUND_PALETTE), shelf: 0.7 });
    a.block(x, z, s * 1.0);
  }
  ped.build(g);
  ter.build(g);
  look.build(g);
  strew.build(g);
  return g;
}

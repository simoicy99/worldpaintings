import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Sculpt, blob, lathe, seeded, tube, vcMaterial } from './sculpt';

/**
 * The open country round the field, out of the painter's frame: the same low line of hedgerow,
 * copses and roofs that Breton puts on the horizon at about 290 m, carried round the whole skyline
 * so no direction ends in the bare edge of the ground. Beyond the frame to the left the village
 * he paints by the sun goes on (tiled roofs, a church), more corn ricks stand in the stubble, and
 * to the right a road runs away between poplars. Everything here sits outside the canvas's
 * azimuths (the frame is 13.3 degrees either side of straight ahead), so the opening is unchanged.
 */

const C = (h: string) => new THREE.Color(h);
const DEG = Math.PI / 180;
/** clear of the frame's half width (13.3 degrees) */
const FRAME = 15.5;
/** the hedgerow itself runs on to just inside the frame's edge, where the sky dome hands the canvas over */
const HEDGE_FRAME = 12.4;
const RING = 285;

/** world point at azimuth `az` degrees (0 ahead, positive to the right) and distance `r` */
const at = (az: number, r: number): [number, number] => [r * Math.sin(az * DEG), -r * Math.cos(az * DEG)];

/** smooth 1D value noise, period 360 degrees */
function noise1(seed: number): (t: number) => number {
  const rr = seeded(seed);
  const n = 96;
  const v = Array.from({ length: n }, () => rr());
  return (t: number) => {
    const f = ((((t / 360) * n) % n) + n) % n;
    const i = Math.floor(f);
    const u = f - i;
    const s = u * u * (3 - 2 * u);
    return v[i] * (1 - s) + v[(i + 1) % n] * s;
  };
}

function hedgerow(a: AtelierContext, s: Sculpt, leaves: Sculpt): void {
  const rr = seeded(901);
  const low = noise1(17);
  const mid = noise1(29);
  // Breton's tree line is a cool violet grey, darker than the glow above it; the warm key light and
  // the dawn haze (fog) bring these toward it
  const dark = C('#363a3e');
  const top = C('#41454a');
  const step = 0.5;
  const rad = (t: number) => RING + 5 * low(t * 2);
  const h = (t: number) => 1.4 + 1.8 * low(t * 3) + 0.6 * mid(t * 9);
  for (let az = -180; az < 180; az += step) {
    const az1 = az + step;
    if (Math.abs(az) < HEDGE_FRAME || Math.abs(az1) < HEDGE_FRAME) continue;
    // a gap now and then where a lane or a field gate opens
    const open = mid(az * 2.1) < 0.08;
    const [x0, z0] = at(az, rad(az));
    const [x1, z1] = at(az1, rad(az1));
    const g0 = a.ground(x0, z0) - 0.6;
    const g1 = a.ground(x1, z1) - 0.6;
    const k = 0.92 + rr() * 0.1;
    const t0h = open ? 0.7 : 0.6 + h(az);
    const t1h = open ? 0.7 : 0.6 + h(az1);
    s.quad(
      s.vert(x0, g0, z0, dark.clone().multiplyScalar(k)),
      s.vert(x1, g1, z1, dark.clone().multiplyScalar(k)),
      s.vert(x1, g1 + t1h, z1, top.clone().multiplyScalar(k)),
      s.vert(x0, g0 + t0h, z0, top.clone().multiplyScalar(k)),
    );
    // rounded bushes along the top, so its line is a hedge's and not a wall's
    if (!open && rr() < 0.7) {
      const [bx, bz] = at(az + rr() * step, rad(az) - 1);
      const br = 1.4 + rr() * 1.6;
      blob(leaves, [bx, g0 + 0.6 + h(az) - br * 0.35, bz], [br * 1.3, br * 0.8, br], rr, (n) => top.clone().multiplyScalar(n.y > 0.3 ? 1.08 : 0.9), 0.22, 1);
    }
  }
  // the fields in front of it: a dark skirt of stubble and pasture out to its foot (from 70 m, or
  // from the crop's far end where the drilled rows run), so the ground meets the hedge instead of
  // the distant haze showing in between
  const field = C('#4a4438');
  for (let az = -180; az < 180; az += 2) {
    const az1 = az + 2;
    if (Math.abs(az) < HEDGE_FRAME || Math.abs(az1) < HEDGE_FRAME) continue;
    const rows = Math.min(Math.abs(az), Math.abs(az1)) < 50 ? [190, 215, 240, 262, 280] : [70, 95, 125, 160, 190, 215, 240, 262, 280];
    rows.push(RING - 1);
    for (let k = 0; k + 1 < rows.length; k++) {
      const c = field.clone().multiplyScalar(0.9 + rr() * 0.14);
      const q = (t: number, r: number) => {
        const [x, z] = at(t, r);
        return s.vert(x, a.ground(x, z) + 0.15 + r * 0.0008, z, c);
      };
      s.quad(q(az, rows[k + 1]), q(az1, rows[k + 1]), q(az1, rows[k]), q(az, rows[k]));
    }
  }
  // copses and single field trees standing up out of the hedge line, on short trunks
  for (let i = 0; i < 80; i++) {
    let az = -180 + rr() * 360;
    if (Math.abs(az) < FRAME + 1.5) az = Math.sign(az || 1) * (FRAME + 1.5 + rr() * 6);
    const r = RING - 3 - rr() * 25;
    const [x, z] = at(az, r);
    const g = a.ground(x, z);
    const n = 1 + Math.floor(rr() * 4);
    const tone = C(['#40454c', '#454a4e', '#3c4046', '#4a4b4c'][Math.floor(rr() * 4)]);
    for (let j = 0; j < n; j++) {
      const ox = (rr() - 0.5) * 12;
      const oz = (rr() - 0.5) * 5;
      const cr = 2.0 + rr() * 1.8;
      const top = 5.5 + rr() * 4.5;
      const cy = g + top - cr * 0.85;
      tube(leaves, [new THREE.Vector3(x + ox, g - 0.3, z + oz), new THREE.Vector3(x + ox, cy, z + oz)], [0.3, 0.2], () => '#35322e', 5, 0, 1, false);
      // a crown of three overlapping masses
      for (let m = 0; m < 3; m++) {
        const mx = x + ox + (rr() - 0.5) * cr * 0.9;
        const my = cy + (rr() - 0.4) * cr * 0.5;
        const mz = z + oz + (rr() - 0.5) * cr * 0.6;
        const mr = cr * (0.65 + rr() * 0.3);
        blob(leaves, [mx, my, mz], [mr, mr * 0.82, mr], rr, (nn) => tone.clone().multiplyScalar(nn.y > 0.25 ? 1.1 : 0.88), 0.2, 2);
      }
    }
  }
}

/** Left of the frame the painted village carries on: grey walls, tiled roofs and the church. */
function village(a: AtelierContext, s: Sculpt): void {
  const rr = seeded(1884);
  const wall = C('#4a4846');
  const roof = C('#4a3834');
  const house = (az: number, r: number, w: number, d: number, h: number, ridge: number, yaw: number) => {
    const [cx, cz] = at(az, r);
    const g = a.ground(cx, cz) - 0.3;
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const P = (lx: number, y: number, lz: number) => [cx + lx * cs - lz * sn, y, cz + lx * sn + lz * cs] as const;
    const k = 0.9 + rr() * 0.18;
    const wc = wall.clone().multiplyScalar(k);
    const rc = roof.clone().multiplyScalar(0.9 + rr() * 0.2);
    const v = (p: readonly [number, number, number], c: THREE.Color) => s.vert(p[0], p[1], p[2], c);
    const hw = w / 2;
    const hd = d / 2;
    // walls
    const corners = [P(-hw, 0, -hd), P(hw, 0, -hd), P(hw, 0, hd), P(-hw, 0, hd)];
    for (let i = 0; i < 4; i++) {
      const p = corners[i];
      const q = corners[(i + 1) % 4];
      const shade = i % 2 ? 0.82 : 1;
      s.quad(
        v([p[0], g, p[2]], wc.clone().multiplyScalar(shade)),
        v([q[0], g, q[2]], wc.clone().multiplyScalar(shade)),
        v([q[0], g + h, q[2]], wc.clone().multiplyScalar(shade)),
        v([p[0], g + h, p[2]], wc.clone().multiplyScalar(shade)),
      );
    }
    // gable roof along the local x axis, with its two gable ends
    const r0 = P(-hw, g + h + ridge, 0);
    const r1 = P(hw, g + h + ridge, 0);
    const e = [P(-hw - 0.3, g + h - 0.2, -hd - 0.4), P(hw + 0.3, g + h - 0.2, -hd - 0.4), P(hw + 0.3, g + h - 0.2, hd + 0.4), P(-hw - 0.3, g + h - 0.2, hd + 0.4)];
    s.quad(v(e[0], rc), v(e[1], rc), v([r1[0], r1[1], r1[2]], rc), v([r0[0], r0[1], r0[2]], rc));
    s.quad(v(e[2], rc.clone().multiplyScalar(0.8)), v(e[3], rc.clone().multiplyScalar(0.8)), v([r0[0], r0[1], r0[2]], rc.clone().multiplyScalar(0.8)), v([r1[0], r1[1], r1[2]], rc.clone().multiplyScalar(0.8)));
    const ga = P(-hw, g + h, -hd);
    const gb = P(-hw, g + h, hd);
    s.tri(v(ga, wc), v(gb, wc), v([r0[0], r0[1], r0[2]], wc));
    const gc = P(hw, g + h, -hd);
    const gd = P(hw, g + h, hd);
    s.tri(v(gd, wc), v(gc, wc), v([r1[0], r1[1], r1[2]], wc));
  };
  for (let i = 0; i < 14; i++) {
    const az = -(FRAME + 1 + rr() * 11);
    // drawn as small as Breton's own roofs by the sun (he keeps the village low on the line)
    house(az, 262 + rr() * 26, 4.5 + rr() * 3.5, 3.5 + rr() * 2, 2.6 + rr() * 1.4, 1.8 + rr() * 1, rr() * Math.PI);
  }
  // the church: nave, west tower and slate spire
  const az = -(FRAME + 6.5);
  house(az, 270, 12, 6, 5.5, 3, 0.15);
  const [tx, tz] = at(az + 1.2, 268);
  const g = a.ground(tx, tz) - 0.3;
  lathe(s, tx, tz, [[2.1, g], [2.1, g + 12], [2.0, g + 12.4]], 4, (i) => (i === 0 ? '#57524c' : '#524e48'));
  lathe(s, tx, tz, [[2.05, g + 12.3], [0.1, g + 21], [0, g + 21.6]], 8, () => '#424446');
}

/** More corn ricks in the stubble beyond the two Breton paints. */
function ricks(a: AtelierContext, s: Sculpt): void {
  const rr = seeded(77);
  const straw = C('#544838');
  for (const [az, r, rad, h] of [
    [-19, 168, 3.2, 6.4],
    [-21.5, 182, 3.0, 6.0],
    [-27, 150, 3.4, 6.8],
    [-41, 205, 3.1, 6.1],
    [33, 190, 3.0, 6.0],
  ] as Array<[number, number, number, number]>) {
    const [x, z] = at(az, r);
    const g = a.ground(x, z);
    const prof: Array<[number, number]> = [[0.94, -0.03], [1.02, 0.18], [1.03, 0.32], [0.9, 0.55], [0.5, 0.8], [0.1, 0.97], [0, 1]];
    lathe(s, x, z, prof.map(([pr, py]) => [pr * rad, g + py * h]), 18, (_i, th, y) => straw.clone().multiplyScalar((y - g > h * 0.5 ? 1.05 : 0.86) * (0.9 + 0.1 * Math.sin(th * 9)) * (0.94 + rr() * 0.1)));
  }
}

/** A road running away to the right between rows of Lombardy poplars. */
function poplars(a: AtelierContext, wood: Sculpt, leaves: Sculpt): void {
  const rr = seeded(311);
  for (const side of [-1, 1]) {
    for (let r = 120; r < 260; r += 9 + rr() * 4) {
      const az = 46 + side * (900 / r) + (rr() - 0.5) * 0.4;
      const [x, z] = at(az, r);
      const g = a.ground(x, z);
      const h = 15 + rr() * 7;
      tube(wood, [new THREE.Vector3(x, g - 0.2, z), new THREE.Vector3(x, g + h * 0.3, z)], [0.35, 0.25], () => '#3e3a32', 5, 0, 1, false);
      blob(leaves, [x, g + h * 0.58, z], [1.5 + rr() * 0.5, h * 0.42, 1.5 + rr() * 0.5], rr, (n) => C('#434a48').multiplyScalar(n.x * -0.5 + n.z * 0.3 > 0 ? 1.08 : 0.86), 0.18, 1);
    }
  }
}

export function buildCountry(a: AtelierContext): void {
  const walls = new Sculpt();
  const leaves = new Sculpt();
  hedgerow(a, walls, leaves);
  village(a, walls);
  ricks(a, walls);
  poplars(a, walls, leaves);
  walls.mesh('country:far-hedgerow-village', vcMaterial(a, true), a.scene, false, false);
  leaves.mesh('country:copses-poplars', vcMaterial(a), a.scene, false, false);
}

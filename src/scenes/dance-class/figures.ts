import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { bell, leg, pupil, SHOE, SKIN, TULLE } from './dancers';
import { Painted, WALL, fold, insideOutline } from './paint';
import { COS, CX, CZ, MID, ROOM, SIN, TOP, toRoom, toWorld } from './plan';
import * as T from './traces';

type V3 = [number, number, number];
const arr = (p: THREE.Vector3): V3 => [p.x, p.y, p.z];

const TULLE_SHADE = '#8f8f82';
const HAIR_DARK = '#1c140d';

/** Where the painter's ray through (u, v) meets the green wall (s = 0). */
function onWall(a: AtelierContext, u: number, v: number): { p: THREE.Vector3; t: number } {
  const e = a.eye;
  const d = a.pixel(u, v, 1).sub(e);
  const s0 = (e.x - CX) * COS + (e.z - CZ) * SIN;
  const ds = d.x * COS + d.z * SIN;
  const p = e.clone().addScaledVector(d, -s0 / ds);
  return { p, t: toRoom(p.x, p.z)[1] };
}

/* ------------------------------------------------------------------ wall pieces tied to the painting */

export function buildWallPieces(a: AtelierContext, room: THREE.Group): void {
  const local = (s: number, y: number, t: number) => room.localToWorld(new THREE.Vector3(s, y, t));

  /* ----- the big mirror: dark frame, glass carrying the painted reflection ----- */
  const tl = onWall(a, 0.3635, 0.0891);
  const tr = onWall(a, 0.535, 0.137);
  const tHi = tl.t;
  const tLo = tr.t;
  const top = tl.p.y;
  const bottom = 0.95;
  const f = 0.1;
  const mirror = new THREE.Group();
  mirror.name = 'mirror';
  room.add(mirror);
  const FRAME = '#1d140b';
  const mid = (tHi + tLo) / 2;
  const rail = a.box('mirror:top-rail', [0.035, top - f / 2, mid], [0.07, f, tHi - tLo], FRAME, mirror);
  a.box('mirror:bottom-rail', [0.035, bottom + f / 2, mid], [0.07, f, tHi - tLo], FRAME, mirror);
  a.box('mirror:stile', [0.035, (top + bottom) / 2, tHi - f / 2], [0.07, top - bottom, f], FRAME, mirror);
  a.box('mirror:stile', [0.035, (top + bottom) / 2, tLo + f / 2], [0.07, top - bottom, f], FRAME, mirror);
  // gilt slip inside the frame and a small shelf below
  const SLIP = '#6a5223';
  a.box('mirror:slip', [0.05, top - f - 0.008, mid], [0.03, 0.016, tHi - tLo - 2 * f], SLIP, mirror);
  a.box('mirror:slip', [0.05, bottom + f + 0.008, mid], [0.03, 0.016, tHi - tLo - 2 * f], SLIP, mirror);
  a.box('mirror:shelf', [0.06, bottom - 0.02, mid], [0.12, 0.035, tHi - tLo + 0.1], '#2a1c0f', mirror);
  a.mark('mirror', rail, tl.p);

  const glass = new Painted();
  glass.projected(
    a,
    84,
    84,
    (fx, fy) => local(0.03, top - f - fy * (top - bottom - 2 * f), tHi - f - fx * (tHi - tLo - 2 * f)),
    (u, v) => {
      // keep the reflected window and pupils; fold away the heads that stood in front of the glass
      const uu = Math.min(0.528, Math.max(0.374, u));
      const ramp = (x0: number, x1: number) => {
        const k = Math.min(1, Math.max(0, (uu - x0) / (x1 - x0)));
        return k * k * (3 - 2 * k);
      };
      const vMax = 0.21 + 0.058 * ramp(0.397, 0.409) + 0.032 * ramp(0.49, 0.51);
      let vv = v > vMax ? vMax - (v - vMax) : v;
      vv = Math.max(0.102, vv);
      return [uu, vv];
    },
  );
  glass.mesh(a, 'mirror:glass', a.scene);

  /* ----- theatre poster in its frame ----- */
  const pl = onWall(a, 0.245, 0.21);
  const pr = onWall(a, 0.322, 0.222);
  const pTop = pl.p.y;
  const pBot = pTop - 0.8;
  const poster = new THREE.Group();
  poster.name = 'poster';
  room.add(poster);
  const pm = (pl.t + pr.t) / 2;
  const PF = '#4a3418';
  a.box('poster:frame', [0.02, pTop - 0.025, pm], [0.04, 0.05, pl.t - pr.t], PF, poster);
  a.box('poster:frame', [0.02, pBot + 0.025, pm], [0.04, 0.05, pl.t - pr.t], PF, poster);
  a.box('poster:frame', [0.02, (pTop + pBot) / 2, pl.t - 0.025], [0.04, 0.8, 0.05], PF, poster);
  a.box('poster:frame', [0.02, (pTop + pBot) / 2, pr.t + 0.025], [0.04, 0.8, 0.05], PF, poster);
  const paper = new Painted();
  paper.projected(
    a,
    10,
    12,
    (fx, fy) => local(0.022, pTop - 0.05 - fy * 0.7, pl.t - 0.05 - fx * (pl.t - pr.t - 0.1)),
    (u, v) => [fold(u, 0.254, 0.298), fold(v, 0.218, 0.302)],
  );
  paper.mesh(a, 'poster:paper', a.scene);

  /* ----- the flush jib door painted beyond the pupils ----- */
  const dl = onWall(a, 0.59, 0.24);
  const dr = onWall(a, 0.642, 0.248);
  const dTop = dl.p.y;
  const trim = new Painted();
  trim.box([0, 0, dl.t - 0.035], [0.018, dTop, dl.t], WALL, 1.2, 1.2);
  trim.box([0, 0, dr.t], [0.018, dTop, dr.t + 0.035], WALL, 1.2, 1.2);
  trim.box([0, dTop - 0.035, dr.t], [0.018, dTop, dl.t], WALL, 1.25, 1.2, 0.8);
  trim.box([0, 1.0, dr.t + 0.035], [0.012, 1.03, dl.t - 0.035], WALL, 1.2, 1.15, 0.8);
  trim.mesh(a, 'jib-door', room);
  a.ellipsoid('jib-door:knob', [0.03, 1.05, dr.t + 0.1], [0.02, 0.02, 0.02], '#8f7034', room);
}

/* ------------------------------------------------------------------ music stand */

export function buildStand(a: AtelierContext): void {
  const g = a.group('music-stand');
  const c = T.DESK_CORNERS.map(([u, v, d]) => a.pixel(u, v, d));
  const n = new THREE.Vector3().crossVectors(c[1].clone().sub(c[0]), c[3].clone().sub(c[0])).normalize();
  if (n.dot(a.eye.clone().sub(c[0])) < 0) n.negate();
  const onDesk = (u: number, v: number): THREE.Vector3 => {
    const d = a.pixel(u, v, 1).sub(a.eye);
    return a.eye.clone().addScaledVector(d, n.dot(c[0].clone().sub(a.eye)) / n.dot(d));
  };

  // the open score on its tilted desk: Degas's paint laid on the true plane
  const us = T.STAND_DESK.map((p) => p[0]);
  const vs = T.STAND_DESK.map((p) => p[1]);
  const u0 = Math.min(...us) - 0.002;
  const u1 = Math.max(...us) + 0.002;
  const v0 = Math.min(...vs) - 0.002;
  const v1 = Math.max(...vs) + 0.002;
  const score = new Painted();
  // grid points outside the traced contour are pulled onto it, so the edge follows the trace
  const snap = (u: number, v: number): [number, number] => {
    if (insideOutline(T.STAND_DESK, u, v)) return [u, v];
    let best: [number, number] = [u, v];
    let bd = Infinity;
    const o = T.STAND_DESK;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const ex = o[i][0] - o[j][0];
      const ey = o[i][1] - o[j][1];
      const k = Math.min(1, Math.max(0, ((u - o[j][0]) * ex + (v - o[j][1]) * ey) / (ex * ex + ey * ey)));
      const qx = o[j][0] + ex * k;
      const qy = o[j][1] + ey * k;
      const d = (qx - u) ** 2 + (qy - v) ** 2;
      if (d < bd) {
        bd = d;
        best = [qx, qy];
      }
    }
    return best;
  };
  score.projected(a, 60, 50, (fx, fy) => onDesk(...snap(u0 + fx * (u1 - u0), v0 + fy * (v1 - v0))));
  const page = score.mesh(a, 'music-stand:score', g, true);
  a.erase(T.STAND_DESK);
  a.mark('music', page, onDesk(0.2441, 0.5164));

  // board behind the pages
  const ex = c[1].clone().sub(c[0]);
  const w = (ex.length() + c[2].distanceTo(c[3])) / 2;
  const h = (c[0].distanceTo(c[3]) + c[1].distanceTo(c[2])) / 2;
  ex.normalize();
  const ey = new THREE.Vector3().crossVectors(n, ex).normalize();
  const centre = c[0].clone().add(c[1]).add(c[2]).add(c[3]).multiplyScalar(0.25);
  const basis = new THREE.Matrix4().makeBasis(ex, ey, n);
  const board = a.box('music-stand:board', [0, 0, 0], [w * 0.95, h * 0.93, 0.018], '#4a3a22', g);
  board.position.copy(centre).addScaledVector(n, -0.014);
  board.quaternion.setFromRotationMatrix(basis);
  const ledge = a.box('music-stand:ledge', [0, 0, 0], [w * 0.74, 0.03, 0.05], '#3e3020', g);
  ledge.position.copy(centre).addScaledVector(ey, -Math.sign(ey.y || 1) * h * 0.4).addScaledVector(n, -0.03);
  ledge.quaternion.setFromRotationMatrix(basis);

  // post and crossed feet
  const foot = a.fromGround(0.185, 0.974);
  const head = onDesk(0.185, 0.62).addScaledVector(n, -0.03);
  const POST = '#6a5b3d';
  a.limb('music-stand:post', [foot.x, foot.y, foot.z], arr(head), 0.021, 0.018, POST, g);
  a.ellipsoid('music-stand:collar', [foot.x, foot.y + 0.07, foot.z], [0.035, 0.03, 0.035], '#33291b', g);
  const base = a.fromGround(0.258, 0.967);
  const dir = Math.atan2(-(base.z - foot.z), base.x - foot.x);
  const plank = a.box('music-stand:foot', [foot.x, foot.y + 0.02, foot.z], [0.4, 0.04, 0.055], POST, g);
  plank.rotation.y = dir;
  const cross = a.box('music-stand:foot', [foot.x, foot.y + 0.045, foot.z], [0.34, 0.035, 0.055], '#5c4e34', g);
  cross.rotation.y = dir + Math.PI / 2;
  a.erase(T.STAND_POST);
  a.erase(T.STAND_FOOT);
  a.mark('desk', plank, new THREE.Vector3(base.x, base.y, base.z)); // where the foot plank meets the boards
  a.block(foot.x, foot.z, 0.1);
}

/* ------------------------------------------------------------------ painted figures */

export function buildFigures(a: AtelierContext, room: THREE.Group): void {
  const P = (u: number, v: number, d: number): V3 => arr(a.pixel(u, v, d));

  /* ----- red-bow dancer reading at the stand ----- */
  const dA = 2.28;
  const body = a.relief({ name: 'dancer', outline: T.DANCER_BODY, depth: dA, thickness: 0.3, color: '#8a7455', shape: 'rounded' });
  a.relief({ name: 'dancer:tutu', outline: T.DANCER_TUTU, depth: dA + 0.02, thickness: 0.86, color: TULLE_SHADE, shape: 'cloth', relief: 0.5 });
  a.relief({ name: 'dancer:leg-mid', outline: T.DANCER_LEG_MID, depth: 2.22, thickness: 0.1, color: '#a37f66', shape: 'rounded', relief: 0.5, base: false });
  a.relief({ name: 'dancer:leg-right', outline: T.DANCER_LEG_RIGHT, depth: 2.3, thickness: 0.1, color: '#a37f66', shape: 'rounded', relief: 0.5, base: false });
  // chignon, the red bow and the pink flower as real knots in her hair
  a.ellipsoid('dancer:chignon', P(0.35, 0.352, dA + 0.13), [0.075, 0.06, 0.07], HAIR_DARK, body);
  const bow = new THREE.Group();
  bow.name = 'dancer:red-bow';
  body.add(bow);
  a.ellipsoid('dancer:bow-loop', P(0.381, 0.363, dA + 0.02), [0.035, 0.03, 0.05], '#a02c16', bow);
  a.ellipsoid('dancer:bow-loop', P(0.396, 0.366, dA + 0.05), [0.035, 0.032, 0.05], '#b2361c', bow);
  a.ellipsoid('dancer:flower', P(0.334, 0.345, dA + 0.03), [0.025, 0.025, 0.04], '#c98a80', body);
  a.mark('red-bow', bow, a.pixel(0.3879, 0.3624, dA - 0.09));
  // under-layers of tulle and the back of her legs, hidden from the easel
  bell(a, 'dancer:petticoat', body, P(0.4, 0.57, dA + 0.08), 0.1, 0.3, 0.33, '#9d9c8e', 2);
  a.limb('dancer:sash-tail', P(0.4, 0.55, dA + 0.14), P(0.41, 0.62, dA + 0.3), 0.03, 0.045, '#bdbaa8', body);

  /* ----- blonde pupil with the braid, her resting foot, and the tall brunette ----- */
  const dF = 2.8;
  const blonde = a.relief({ name: 'blonde', outline: T.BLONDE, depth: dF, thickness: 0.28, color: '#8c7350', shape: 'rounded' });
  a.relief({ name: 'blonde:resting-leg', outline: T.RESTING_LEG, depth: 2.62, thickness: 0.1, color: '#a8826b', shape: 'rounded', relief: 0.5, base: false });
  const fw = a.pixel(0.262, 0.5, dF + 0.04);
  bell(a, 'blonde:tutu', blonde, [fw.x + 0.05, 1.02, fw.z], 0.1, 0.25, 0.42, TULLE, 5);
  leg(a, 'blonde:leg', blonde, [fw.x + 0.1, 0.66, fw.z], [fw.x + 0.16, 0, fw.z - 0.06]);
  const knee = a.pixel(0.274, 0.79, 2.62);
  a.limb('blonde:thigh', [fw.x - 0.03, 0.66, fw.z], arr(knee), 0.066, 0.05, '#c4a088', blonde);
  a.ellipsoid('blonde:chignon', P(0.245, 0.33, dF + 0.12), [0.07, 0.06, 0.065], '#6b5222', blonde);
  a.limb('blonde:braid', P(0.207, 0.36, dF + 0.1), P(0.2, 0.45, dF + 0.13), 0.022, 0.014, '#6b5222', blonde);

  const dG = 3.1;
  const brunette = a.relief({ name: 'brunette', outline: T.BRUNETTE, depth: dG, thickness: 0.28, color: '#4a3524', shape: 'rounded' });
  const gw = a.pixel(0.352, 0.35, dG + 0.05);
  a.ellipsoid('brunette:bodice', [gw.x, 1.3, gw.z + 0.01], [0.13, 0.24, 0.095], '#bdb9a6', brunette);
  bell(a, 'brunette:tutu', brunette, [gw.x, 1.12, gw.z], 0.1, 0.27, 0.46, TULLE, 9);
  leg(a, 'brunette:leg', brunette, [gw.x - 0.07, 0.7, gw.z], [gw.x - 0.1, 0, gw.z - 0.02]);
  leg(a, 'brunette:leg', brunette, [gw.x + 0.07, 0.7, gw.z], [gw.x + 0.09, 0, gw.z + 0.04]);
  a.limb('brunette:hair', P(0.33, 0.26, dG + 0.13), P(0.325, 0.345, dG + 0.15), 0.07, 0.05, '#20160e', brunette);

  /* ----- pupil seated on the piano, seen from behind ----- */
  const dE = 3.7;
  const seated = a.relief({ name: 'piano-pupil', outline: T.SEATED_PUPIL, depth: dE, thickness: 0.26, color: '#9a8468', shape: 'rounded', base: false });
  a.erase(T.PIANO_PAINT);
  const seat = a.pixel(0.055, 0.5, dE);
  const [es, et] = toRoom(seat.x, seat.z);
  // black skirt spread on the lid with her legs tucked under it, a shoe showing, the arm past the frame edge
  a.ellipsoid('piano-pupil:skirt', [es - 0.04, 0.94, et - 0.14], [0.17, 0.065, 0.17], '#1b1a18', room);
  a.limb('piano-pupil:shoe', [es - 0.12, 0.93, et - 0.3], [es - 0.2, 0.93, et - 0.36], 0.03, 0.02, SHOE, room);
  a.limb('piano-pupil:arm', P(0.01, 0.42, dE - 0.02), P(-0.03, 0.47, dE - 0.16), 0.04, 0.03, SKIN, seated);
  a.ellipsoid('piano-pupil:chignon', P(0.06, 0.335, dE + 0.1), [0.07, 0.06, 0.07], '#6a431f', seated);

  /* ----- double bass lying against the piano ----- */
  const bass = a.relief({ name: 'double-bass', outline: T.BASS_BODY, depth: 2.75, thickness: 0.26, color: '#5a2f15', shape: 'rounded', relief: 0.5 });
  a.relief({ name: 'double-bass:neck', outline: T.BASS_NECK, depth: 2.36, thickness: 0.07, color: '#2a180c', shape: 'rounded', relief: 0.5, base: false });
  // the rest of the body past the frame edge, ribs and end pin
  a.ellipsoid('double-bass:lower-bout', P(-0.035, 0.775, 2.83), [0.27, 0.29, 0.06], '#5a2f15', bass);
  a.ellipsoid('double-bass:ribs', P(-0.035, 0.775, 2.87), [0.255, 0.275, 0.08], '#3d2010', bass);
  a.limb('double-bass:end-pin', P(-0.1, 0.72, 2.8), P(-0.16, 0.69, 2.84), 0.012, 0.008, '#22160d', bass);
  const scroll = a.pixel(0.268, 0.96, 2.2);
  a.block(scroll.x - 0.25, scroll.z - 0.25, 0.12);

  /* ----- pupils under the mirror ----- */
  const dHb = 6.5;
  const dHf = 5.5;
  const back = a.relief({ name: 'mirror-pupils', outline: T.GROUP_BACK, depth: dHb, thickness: 0.5, color: TULLE_SHADE, shape: 'cloth' });
  const front = a.relief({ name: 'profile-dancer', outline: T.GROUP_FRONT, depth: dHf, thickness: 0.62, color: TULLE_SHADE, shape: 'cloth', relief: 0.45 });
  for (const [u, seed] of [
    [0.525, 3],
    [0.468, 7],
  ] as Array<[number, number]>) {
    const w = a.pixel(u, 0.42, dHb + 0.12);
    bell(a, 'mirror-pupils:tutu', back, [w.x, 1.0, w.z], 0.1, 0.3, 0.42, TULLE, seed);
    leg(a, 'mirror-pupils:leg', back, [w.x - 0.07, 0.66, w.z], [w.x - 0.09, 0, w.z + 0.02]);
    leg(a, 'mirror-pupils:leg', back, [w.x + 0.07, 0.66, w.z], [w.x + 0.1, 0, w.z - 0.05]);
  }
  a.ellipsoid('mirror-pupils:chignon', P(0.555, 0.31, dHb + 0.16), [0.07, 0.06, 0.07], HAIR_DARK, back);
  a.limb('mirror-pupils:blue-sash', P(0.535, 0.4, dHb + 0.2), P(0.53, 0.45, dHb + 0.3), 0.04, 0.06, '#8fb0aa', back);
  // the profile dancer's hidden leg, pink bow and chignon
  const fwst = a.pixel(0.63, 0.43, dHf + 0.05);
  leg(a, 'profile-dancer:leg', front, [fwst.x - 0.08, 0.62, fwst.z], [fwst.x - 0.14, 0, fwst.z - 0.1]);
  a.ellipsoid('profile-dancer:bow', P(0.69, 0.395, dHf + 0.12), [0.1, 0.05, 0.06], '#c19a86', front);
  a.ellipsoid('profile-dancer:chignon', P(0.65, 0.315, dHf + 0.1), [0.075, 0.07, 0.075], '#4a3018', front);

  /* ----- ballet master, his cane, and the pupils behind him ----- */
  const dM = 4.02;
  const master = a.relief({ name: 'master', outline: T.MASTER, depth: dM, thickness: 0.34, color: '#5f5a49', shape: 'rounded' });
  a.mark('master', master, a.pixel(0.9017, 0.3303, dM - 0.1));
  const cane = a.relief({ name: 'cane', outline: T.CANE, depth: 3.92, thickness: 0.032, color: '#2e2216', shape: 'rounded', relief: 0.5, base: false });
  const tip = a.fromGround(0.837, 0.698);
  a.ellipsoid('cane:ferrule', [tip.x, 0.015, tip.z], [0.014, 0.018, 0.014], '#6a5a3a', cane);
  a.block(tip.x, tip.z, 0.03);
  // red scarf ends down his back, coat tails and heels, hidden from the easel
  a.limb('master:scarf', P(0.905, 0.37, dM + 0.15), P(0.9, 0.45, dM + 0.19), 0.05, 0.035, '#8c2a18', master);
  a.limb('master:coat-tail', P(0.9, 0.44, dM + 0.12), P(0.9, 0.55, dM + 0.17), 0.15, 0.17, '#57523f', master);
  for (const u of [0.876, 0.93]) {
    const hf = a.fromGround(u, 0.685);
    a.limb('master:trouser', [hf.x, 0.86, hf.z - 0.12], [hf.x, 0.08, hf.z - 0.12], 0.05, 0.045, '#4f4a3a', master);
  }

  const dK = 5.4;
  const behind = a.relief({ name: 'pupils-behind-master', outline: T.BEHIND_MASTER, depth: dK, thickness: 0.5, color: TULLE_SHADE, shape: 'cloth' });
  // the second pupil is cut by the frame: she is completed as a modelled figure just past the edge
  const kw = a.pixel(1.055, 0.47, dK + 0.3);
  const [cs, ct] = toRoom(kw.x, kw.z);
  const cut = pupil(a, 'edge-pupil', room, 'stand', { hair: '#3a2414', sash: '#a8402a', seed: 11 });
  cut.position.set(cs, 0, ct);
  cut.rotation.y = -Math.PI / 2 + 0.5;
  void behind;

  /* ----- tribune: thirteen pupils and mothers on three steps ----- */
  const pair = a.relief({ name: 'seated-pair', outline: T.SEATED_PAIR, depth: 8.3, thickness: 0.5, color: TULLE_SHADE, shape: 'cloth', relief: 0.3, base: false });
  a.relief({ name: 'step-girl', outline: T.STEP_GIRL, depth: 9.5, thickness: 0.42, color: TULLE_SHADE, shape: 'cloth', base: false });
  const topFront = a.relief({ name: 'top-front', outline: T.TOP_FRONT, depth: 9.75, thickness: 0.45, color: TULLE_SHADE, shape: 'cloth', base: false });
  const hips = a.relief({ name: 'hands-on-hips', outline: T.HANDS_ON_HIPS, depth: 8.87, thickness: 0.42, color: TULLE_SHADE, shape: 'cloth', base: false });
  const topRow = a.relief({ name: 'top-row', outline: T.TOP_ROW, depth: 10.0, thickness: 0.5, color: '#3b342a', shape: 'cloth', base: false });
  // legs for the two whose feet the master hides, standing on the middle step
  const hw = a.pixel(0.86, 0.39, 8.92);
  leg(a, 'hands-on-hips:leg', hips, [hw.x - 0.07, MID.y + 0.62, hw.z], [hw.x - 0.1, MID.y + 0.02, hw.z + 0.03]);
  leg(a, 'hands-on-hips:leg', hips, [hw.x + 0.07, MID.y + 0.62, hw.z], [hw.x + 0.11, MID.y + 0.02, hw.z - 0.02]);
  // dark skirts of the mothers down to the top step, and the hat
  for (const u of [0.9, 0.94]) {
    const mw = a.pixel(u, 0.26, 10.12);
    a.limb('top-row:skirt', [mw.x, TOP.y + 0.02, mw.z], [mw.x, TOP.y + 1.0, mw.z], 0.15, 0.12, '#25211c', topRow);
  }
  a.ellipsoid('top-row:hat', P(0.94, 0.16, 10.05), [0.14, 0.035, 0.14], '#b9ad84', topRow);
  a.ellipsoid('top-row:shawl', P(0.93, 0.3, 10.14), [0.24, 0.2, 0.16], '#8a2c18', topRow);
  const tw = a.pixel(0.778, 0.28, 9.82);
  bell(a, 'top-front:tutu', topFront, [tw.x, TOP.y + 0.82, tw.z], 0.09, 0.27, 0.34, TULLE, 13);
  // seated pair: their laps and the hands behind
  const sw = a.pixel(0.765, 0.43, 8.52);
  a.ellipsoid('seated-pair:tulle', [sw.x, LOWSEAT + 0.12, sw.z], [0.5, 0.15, 0.2], TULLE, pair);

  // one more pupil on the top row, past the frame edge
  const extra = pupil(a, 'top-row-pupil', room, 'stand', { hair: '#3a2414', sash: '#a8402a', seed: 4 });
  extra.position.set(3.0, TOP.y + 0.02, 0.75);
  extra.rotation.y = 0.5;
  // and a companion for the pair behind the master, turned toward him
  const [ks, kt] = toRoom(kw.x + 0.75, kw.z - 0.25);
  const friend = pupil(a, 'waiting-pupil', room, 'stand', { hair: '#5a3a1a', sash: '#8fb0aa', seed: 8 });
  friend.position.set(ks, 0, kt);
  friend.rotation.y = -Math.PI / 2 + 0.9;
  const [fx, fz] = toWorld(ks, kt);
  a.block(fx, fz, 0.28);

  // pupil stretching at the window barre and the one tying her shoe by the door
  const stretch = pupil(a, 'barre-pupil', room, 'barre', { hair: '#7a5a22', sash: '#c19a86', seed: 15 });
  stretch.position.set(ROOM.W - 0.6, 0, 7.65);
  stretch.rotation.y = Math.PI / 2;
  const [bx, bz] = toWorld(ROOM.W - 0.62, 7.75);
  a.block(bx, bz, 0.3);
  const tying = pupil(a, 'bench-pupil', room, 'seated', { hair: '#2a1a10', sash: '#8fb0aa', seed: 21 });
  tying.position.set(5.6, -0.06, ROOM.L - 0.34);
  tying.rotation.y = Math.PI;
  const [tx, tz] = toWorld(5.6, ROOM.L - 0.75);
  a.block(tx, tz, 0.25);
}

const LOWSEAT = 0.47;

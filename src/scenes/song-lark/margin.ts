import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { HEDGE, MOUND, trackDist } from './field';
import { Sculpt, blob, lathe, lerp, seeded, smooth, tube, vcMaterial, type V3 } from './sculpt';

/**
 * Behind the painter: the hedged corner of the field the two side studies show
 * (the right study's grass path along a hedge with a dark tree, the back
 * study's path running away under a big tree on its left). An elm stands in the
 * hedge corner on a grassy mound with a wayside cross; at its foot the reaper
 * has left her basket, her jug and a rake.
 */
export const ELM: [number, number] = [6.75, 6.85];
export const CROSS: [number, number] = [5.35, 6.25];
export const BASKET: [number, number] = [4.85, 5.85];

const C = (h: string) => new THREE.Color(h);
/** key light direction (toward the dawn glow, front left of the reaper) for warm/cool leaf tones */
const KEY = new THREE.Vector3(-0.5, 0.38, 0.78).normalize();

function leafTone(n: THREE.Vector3, lit: string, mid: string, dark: string, rr: () => number): THREE.Color {
  const k = n.dot(KEY) * 0.7 + n.y * 0.3;
  const c = k > 0.35 ? C(lit) : k > -0.1 ? C(mid) : C(dark);
  return c.multiplyScalar(0.9 + rr() * 0.18);
}

/** Crown mass: a dark lumpy core with leafy tufts over it. */
function crown(s: Sculpt, c: V3, r: V3, rr: () => number, tufts: number, lit = '#6e7442', mid = '#4a5534', dark = '#2c3626'): void {
  blob(s, c, [r[0] * 0.88, r[1] * 0.88, r[2] * 0.88], rr, (n) => leafTone(n, lit, mid, dark, rr).multiplyScalar(0.8), 0.32, 2);
  for (let i = 0; i < tufts * 2; i++) {
    let dx = rr() * 2 - 1;
    let dy = rr() * 1.8 - 0.6;
    let dz = rr() * 2 - 1;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx /= l;
    dy /= l;
    dz /= l;
    const k = 0.78 + rr() * 0.32;
    const sz = (0.13 + rr() * 0.16) * (r[0] + r[1] + r[2]) / 3;
    blob(s, [c[0] + dx * r[0] * k, c[1] + dy * r[1] * k, c[2] + dz * r[2] * k], [sz * 1.3, sz * 0.7, sz * 1.2], rr, (n) => leafTone(n, lit, mid, dark, rr), 0.45, 1);
  }
}

/** A branch as a gently bent tapered tube from `a` to `b`. */
function bough(s: Sculpt, a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, sag: number, bark: (i: number, th: number) => THREE.Color): void {
  const m = a.clone().lerp(b, 0.5);
  m.y += sag;
  const q = a.clone().lerp(b, 0.25);
  q.y += sag * 0.7;
  const w = a.clone().lerp(b, 0.75);
  w.y += sag * 0.7;
  tube(s, [a, q, m, w, b], [r0, lerp(r0, r1, 0.25), lerp(r0, r1, 0.5), lerp(r0, r1, 0.75), r1], bark, 9);
}

function elm(a: AtelierContext, wood: Sculpt, leaves: Sculpt): void {
  const [x, z] = ELM;
  const y0 = a.ground(x, z);
  const rr = seeded(1201);
  const barkC = C('#4a4036');
  const bark = (i: number, th: number) => barkC.clone().multiplyScalar((0.75 + 0.25 * Math.max(0, Math.cos(th - 2.4))) * (0.9 + 0.12 * Math.sin(i * 3.1 + th * 5)));
  // trunk with ridged bark, leaning a little out over the field
  const trunk = [
    new THREE.Vector3(x, y0 - 0.2, z),
    new THREE.Vector3(x - 0.03, y0 + 0.8, z - 0.02),
    new THREE.Vector3(x - 0.1, y0 + 1.8, z - 0.08),
    new THREE.Vector3(x - 0.18, y0 + 2.9, z - 0.14),
    new THREE.Vector3(x - 0.24, y0 + 3.6, z - 0.2),
  ];
  tube(wood, trunk, [0.46, 0.38, 0.34, 0.31, 0.27], (i, th) => bark(i, th).multiplyScalar(1 - 0.12 * (0.5 + 0.5 * Math.sin(th * 14))), 18);
  // root flare into the bank
  for (let k = 0; k < 6; k++) {
    const az = (k / 6) * Math.PI * 2 + rr() * 0.4;
    const r0 = new THREE.Vector3(x + Math.cos(az) * 0.2, y0 + 0.45, z + Math.sin(az) * 0.2);
    const r1 = new THREE.Vector3(x + Math.cos(az) * 1.0, a.ground(x + Math.cos(az), z + Math.sin(az)) - 0.06, z + Math.sin(az) * 1.0);
    tube(wood, [r0, r0.clone().lerp(r1, 0.5).add(new THREE.Vector3(0, -0.12, 0)), r1], [0.17, 0.11, 0.04], bark, 8);
  }
  // main limbs: one low bough reaching out over the mound and the track, the rest climbing into the crown
  const fork = trunk[4];
  const limbs: Array<{ to: V3; r: number; crownR: V3; sub: number }> = [
    { to: [-3.2, 4.8, -2.6], r: 0.17, crownR: [2.0, 1.3, 1.9], sub: 3 },
    { to: [-1.6, 8.0, -1.2], r: 0.2, crownR: [2.4, 1.8, 2.2], sub: 3 },
    { to: [0.4, 9.6, -0.3], r: 0.19, crownR: [2.6, 2.0, 2.4], sub: 3 },
    { to: [2.4, 7.8, 0.9], r: 0.16, crownR: [2.2, 1.7, 2.0], sub: 2 },
    { to: [0.2, 7.0, 2.6], r: 0.15, crownR: [2.0, 1.6, 2.1], sub: 2 },
    { to: [-2.4, 6.4, 1.4], r: 0.14, crownR: [1.8, 1.4, 1.8], sub: 2 },
  ];
  // the lowest bough starts below the fork, on the field side
  const low = new THREE.Vector3(x - 0.14, y0 + 2.4, z - 0.1);
  limbs.forEach((l, i) => {
    const from = i === 0 ? low : fork;
    const end = new THREE.Vector3(x + l.to[0], y0 + l.to[1], z + l.to[2]);
    bough(wood, from, end, l.r, l.r * 0.3, i === 0 ? 0.5 : 0.35, bark);
    for (let k = 0; k < l.sub; k++) {
      const t = 0.45 + k * 0.2;
      const st = from.clone().lerp(end, t);
      st.y += 0.3;
      const az = rr() * Math.PI * 2;
      const tip = end.clone().add(new THREE.Vector3(Math.cos(az) * 1.5, 0.4 + rr() * 1.2, Math.sin(az) * 1.5));
      bough(wood, st, tip, l.r * 0.45, 0.025, 0.2, bark);
      crown(leaves, [tip.x, tip.y + 0.3, tip.z], [l.crownR[0] * 0.55, l.crownR[1] * 0.55, l.crownR[2] * 0.55], rr, 6);
    }
    crown(leaves, [end.x, end.y + 0.5, end.z], l.crownR, rr, 12);
  });
  // a separate dark mass high over the fork closes the crown
  crown(leaves, [x - 0.4, y0 + 11.2, z - 0.2], [2.6, 1.5, 2.5], rr, 12);
  // ivy climbing the trunk
  const ivyRnd = seeded(8);
  for (let i = 0; i < 26; i++) {
    const t = ivyRnd();
    const p = trunk[0].clone().lerp(trunk[3], t);
    const az = 2.0 + ivyRnd() * 2.6;
    const rad = lerp(0.46, 0.31, t) + 0.02;
    blob(leaves, [p.x + Math.cos(az) * rad, p.y + ivyRnd() * 0.3, p.z + Math.sin(az) * rad], [0.12, 0.1, 0.12], ivyRnd, () => C('#2e3a26').multiplyScalar(0.9 + ivyRnd() * 0.3), 0.3, 1);
  }
  a.block(x, z, 0.5);
}

/** Pollarded willow: a squat trunk with a knuckled head and a sheaf of whips. */
function pollard(a: AtelierContext, wood: Sculpt, leaves: Sculpt, x: number, z: number, h: number, seed: number): void {
  const y0 = a.ground(x, z);
  const rr = seeded(seed);
  const bark = (i: number, th: number) => C('#5a5244').multiplyScalar(0.75 + 0.2 * Math.max(0, Math.cos(th - 2.4)) + 0.05 * Math.sin(i * 7 + th * 9));
  tube(wood, [new THREE.Vector3(x, y0 - 0.1, z), new THREE.Vector3(x + 0.05, y0 + h * 0.5, z), new THREE.Vector3(x + 0.08, y0 + h, z + 0.04)], [0.34, 0.28, 0.36], bark, 14);
  blob(wood, [x + 0.08, y0 + h + 0.12, z + 0.04], [0.48, 0.3, 0.45], rr, () => C('#4e4638'), 0.35, 2);
  for (let i = 0; i < 22; i++) {
    const az = rr() * Math.PI * 2;
    const tilt = 0.2 + rr() * 0.5;
    const len = 1.6 + rr() * 1.8;
    const b = new THREE.Vector3(x + 0.08 + Math.cos(az) * 0.3, y0 + h + 0.2, z + 0.04 + Math.sin(az) * 0.3);
    const e = b.clone().add(new THREE.Vector3(Math.cos(az) * len * tilt, len, Math.sin(az) * len * tilt));
    tube(wood, [b, b.clone().lerp(e, 0.5).add(new THREE.Vector3(0, 0.05, 0)), e], [0.035, 0.022, 0.008], () => C('#6a5a3e'), 5);
  }
  crown(leaves, [x + 0.08, y0 + h + 1.9, z + 0.04], [1.7, 1.3, 1.7], rr, 14, '#8a9468', '#5e6a4c', '#3a4634');
  a.block(x, z, 0.4);
}

function hedges(a: AtelierContext, wood: Sculpt, leaves: Sculpt): void {
  const rr = seeded(404);
  const lines: Array<(t: number) => [number, number]> = [
    (t) => [HEDGE + 0.15, HEDGE + t],
    (t) => [HEDGE + t, HEDGE + 0.15],
  ];
  for (const line of lines) {
    for (let t = 0.2; t < 22; t += 0.9 + rr() * 0.5) {
      const [x, z] = line(t);
      const y = a.ground(x, z);
      const h = 1.3 + rr() * 1.4 + (rr() < 0.15 ? 1.2 : 0);
      // a few stems showing at the base
      for (let k = 0; k < 3; k++) {
        const bx = x + (rr() - 0.5) * 0.5;
        const bz = z + (rr() - 0.5) * 0.5;
        tube(wood, [new THREE.Vector3(bx, y - 0.05, bz), new THREE.Vector3(bx + (rr() - 0.5) * 0.3, y + h * 0.55, bz + (rr() - 0.5) * 0.3)], [0.04, 0.02], () => C('#4a4234'), 5);
      }
      const n = 2 + Math.floor(rr() * 2);
      for (let k = 0; k < n; k++) {
        const r = 0.55 + rr() * 0.45;
        crown(leaves, [x + (rr() - 0.5) * 0.6, y + h * (0.45 + k * 0.25), z + (rr() - 0.5) * 0.6], [r, r * 0.8, r], rr, 7, '#65703e', '#45532f', '#2a3424');
      }
    }
  }
}

/** Long grass, cow parsley and yarrow on the verges and the mound. */
function verges(a: AtelierContext, s: Sculpt): void {
  const rr = seeded(777);
  const grass = ['#6a7444', '#5a6a3a', '#7e8450', '#8a8a58', '#4e5e34'];
  const clump = (x: number, z: number, h: number, flowers = true): void => {
    const y = a.ground(x, z);
    const blades = 5 + Math.floor(rr() * 5);
    for (let i = 0; i < blades; i++) {
      const az = rr() * Math.PI * 2;
      const lean = 0.15 + rr() * 0.35;
      const hh = h * (0.6 + rr() * 0.6);
      const bx = x + Math.cos(az) * 0.04;
      const bz = z + Math.sin(az) * 0.04;
      const w = 0.012 + rr() * 0.01;
      const col = C(grass[Math.floor(rr() * grass.length)]);
      const p0 = s.vert(bx - Math.sin(az) * w, y - 0.01, bz + Math.cos(az) * w, col.clone().multiplyScalar(0.6));
      const p1 = s.vert(bx + Math.sin(az) * w, y - 0.01, bz - Math.cos(az) * w, col.clone().multiplyScalar(0.6));
      const p2 = s.vert(bx + Math.cos(az) * hh * lean, y + hh, bz + Math.sin(az) * hh * lean, col.clone().multiplyScalar(1.15));
      s.tri(p0, p1, p2);
    }
    const f = flowers ? rr() : 1;
    if (f < 0.14) {
      // cow parsley: a stalk with a flat white umbel
      const hh = h * (1.4 + rr() * 0.5);
      const top = new THREE.Vector3(x + (rr() - 0.5) * 0.1, y + hh, z + (rr() - 0.5) * 0.1);
      tube(s, [new THREE.Vector3(x, y, z), top], [0.005, 0.003], () => '#5e6a3e', 4, 0, 1, false);
      blob(s, [top.x, top.y + 0.01, top.z], [0.05, 0.008, 0.05], rr, (n) => (n.y > 0 ? C('#cfcab6') : C('#8a8a74')), 0.35, 1);
    } else if (f < 0.2) {
      const hh = h * 1.1;
      const top = new THREE.Vector3(x, y + hh, z);
      tube(s, [new THREE.Vector3(x, y, z), top], [0.004, 0.003], () => '#5a663a', 4, 0, 1, false);
      blob(s, [top.x, top.y, top.z], [0.028, 0.008, 0.028], rr, () => C('#c4bea8'), 0.3, 1);
    } else if (f < 0.23) {
      // a late poppy
      const top = new THREE.Vector3(x, y + h * 0.9, z);
      tube(s, [new THREE.Vector3(x, y, z), top], [0.003, 0.002], () => '#5a663a', 4, 0, 1, false);
      blob(s, [top.x, top.y, top.z], [0.025, 0.015, 0.025], rr, () => C('#b0402e'), 0.2, 1);
    }
  };
  // verges along both hedges
  for (let i = 0; i < 520; i++) {
    const t = rr() * 21 + 0.8;
    const off = 0.3 + rr() * 1.6;
    const side = rr() < 0.5;
    const x = side ? HEDGE - off : HEDGE + t;
    const z = side ? HEDGE + t : HEDGE - off;
    if (trackDist(x, z) < 0.3) continue;
    clump(x, z, 0.35 + rr() * 0.35);
  }
  // the mound, mown short round the cross, longer at its foot
  for (let i = 0; i < 260; i++) {
    const az = rr() * Math.PI * 2;
    const r = Math.sqrt(rr()) * (MOUND.foot + 0.2);
    const x = MOUND.x + Math.cos(az) * r;
    const z = MOUND.z + Math.sin(az) * r;
    if (x > HEDGE - 0.6 && z > HEDGE - 0.6) continue;
    if (trackDist(x, z) < 0.3) continue;
    clump(x, z, 0.1 + 0.3 * smooth(MOUND.top, MOUND.foot, r), r > MOUND.foot - 0.3);
  }
}

/** Wayside cross on its stepped stone base, turned toward the field and the path. */
function wayside(a: AtelierContext): void {
  const [x, z] = CROSS;
  const y = a.ground(x, z) - 0.04;
  const g = a.group('wayside-cross');
  g.position.set(x, y, z);
  // face the field: toward the reaper
  g.rotation.y = Math.atan2(0.1 - x, -3.6 - z) + Math.PI;
  const stone = '#9a9282';
  const stoneDk = '#7e7668';
  a.box('wayside-cross:lower-step', [0, 0.11, 0], [1.0, 0.22, 1.0], stoneDk, g);
  a.box('wayside-cross:upper-step', [0, 0.32, 0], [0.7, 0.2, 0.7], stone, g);
  a.box('wayside-cross:pedestal', [0, 0.72, 0], [0.38, 0.6, 0.38], stone, g);
  a.box('wayside-cross:cornice', [0, 1.05, 0], [0.46, 0.07, 0.46], stoneDk, g);
  a.box('wayside-cross:plaque', [0, 0.74, -0.195], [0.26, 0.2, 0.02], '#6e6658', g);
  const wood = '#4e3e30';
  a.box('wayside-cross:upright', [0, 2.15, 0], [0.12, 2.15, 0.12], wood, g);
  a.box('wayside-cross:arm', [0, 2.62, 0], [1.05, 0.11, 0.11], wood, g);
  // little gable hood over the head of the cross
  const roofL = a.box('wayside-cross:hood-left', [-0.09, 3.27, 0], [0.22, 0.02, 0.24], '#5e5a54', g);
  roofL.rotation.z = 0.6;
  const roofR = a.box('wayside-cross:hood-right', [0.09, 3.27, 0], [0.22, 0.02, 0.24], '#5e5a54', g);
  roofR.rotation.z = -0.6;
  // zinc corpus
  const zinc = '#7c8478';
  const f = -0.085;
  a.limb('wayside-cross:corpus-body', [0, 2.2, f], [0, 2.56, f], 0.045, 0.05, zinc, g);
  a.ellipsoid('wayside-cross:corpus-head', [0.02, 2.63, f], [0.04, 0.05, 0.04], zinc, g);
  a.limb('wayside-cross:corpus-arm-l', [-0.04, 2.55, f], [-0.42, 2.64, f], 0.018, 0.013, zinc, g);
  a.limb('wayside-cross:corpus-arm-r', [0.04, 2.55, f], [0.42, 2.64, f], 0.018, 0.013, zinc, g);
  a.limb('wayside-cross:corpus-leg-l', [-0.015, 2.22, f], [0.0, 1.86, f], 0.024, 0.014, zinc, g);
  a.limb('wayside-cross:corpus-leg-r', [0.02, 2.22, f], [0.01, 1.86, f], 0.024, 0.014, zinc, g);
  a.box('wayside-cross:titulus', [0, 2.84, f + 0.02], [0.16, 0.07, 0.015], '#c8c0a8', g);
  // a withered wreath hung on the arm
  const w = new Sculpt();
  const ring: THREE.Vector3[] = [];
  for (let j = 0; j <= 20; j++) {
    const th = (j / 20) * Math.PI * 2;
    ring.push(new THREE.Vector3(0.34 + Math.cos(th) * 0.11, 2.42 + Math.sin(th) * 0.13, f - 0.02));
  }
  tube(w, ring, ring.map((_, j) => 0.022 + 0.008 * Math.sin(j * 2.7)), (i, th) => C(i % 3 ? '#7a6a3e' : '#6a5a36').multiplyScalar(0.9 + 0.1 * Math.sin(th * 3)), 6, 0, 1, false);
  w.mesh('wayside-cross:wreath', vcMaterial(a), g, false);
  a.block(x, z, 0.62);
}

/** Her basket with a cloth over the bread, a stoneware jug, and the rake against the cross. */
function provisions(a: AtelierContext): void {
  const s = new Sculpt();
  const [bx, bz] = BASKET;
  const by = a.ground(bx, bz) - 0.01;
  const wick = C('#8a6a42');
  lathe(s, bx, bz, [[0.13, by], [0.16, by + 0.04], [0.18, by + 0.14], [0.19, by + 0.2]], 28, (i, th) => wick.clone().multiplyScalar(0.8 + 0.2 * ((Math.floor(th * 9) + i) % 2)), 0);
  lathe(s, bx, bz, [[0.185, by + 0.2], [0.17, by + 0.14], [0.15, by + 0.05], [0.0, by + 0.04]], 28, () => wick.clone().multiplyScalar(0.5), 0);
  const rim: THREE.Vector3[] = [];
  for (let j = 0; j <= 28; j++) {
    const th = (j / 28) * Math.PI * 2;
    rim.push(new THREE.Vector3(bx + Math.cos(th) * 0.19, by + 0.2, bz + Math.sin(th) * 0.19));
  }
  tube(s, rim, rim.map(() => 0.014), () => '#7a5a36', 6, 0, 1, false);
  const arc: THREE.Vector3[] = [];
  for (let j = 0; j <= 12; j++) {
    const t = (j / 12) * Math.PI;
    arc.push(new THREE.Vector3(bx + Math.cos(t) * 0.18, by + 0.2 + Math.sin(t) * 0.2, bz));
  }
  tube(s, arc, arc.map(() => 0.011), () => '#6e5030', 6);
  const rr = seeded(12);
  blob(s, [bx - 0.03, by + 0.2, bz + 0.02], [0.15, 0.05, 0.14], rr, (n) => C(n.y > 0.2 ? '#d6d0bc' : '#a8a290'), 0.25, 2);
  blob(s, [bx + 0.07, by + 0.23, bz - 0.04], [0.07, 0.04, 0.06], rr, () => C('#a0703e'), 0.15, 1);
  // stoneware jug
  const jx = bx + 0.38;
  const jz = bz - 0.1;
  const jy = a.ground(jx, jz) - 0.01;
  const glaze = (i: number) => (i > 4 ? C('#6a4a2e') : C('#b09a74'));
  lathe(s, jx, jz, [[0.0, jy], [0.09, jy], [0.11, jy + 0.08], [0.115, jy + 0.16], [0.09, jy + 0.24], [0.05, jy + 0.29], [0.045, jy + 0.33], [0.055, jy + 0.345], [0.03, jy + 0.35]], 22, (i, th) => glaze(i).multiplyScalar(Math.sin(th) > 0 ? 1 : 0.8), 0);
  tube(s, [new THREE.Vector3(jx + 0.05, jy + 0.31, jz), new THREE.Vector3(jx + 0.13, jy + 0.29, jz), new THREE.Vector3(jx + 0.12, jy + 0.18, jz), new THREE.Vector3(jx + 0.1, jy + 0.13, jz)], [0.012, 0.013, 0.013, 0.012], () => '#6a4a2e', 6);
  s.mesh('reaper-provisions', vcMaterial(a), a.scene, false);
  a.block(bx + 0.15, bz - 0.04, 0.32);

  // wooden hay rake leaning on the cross base
  const [cx, cz] = CROSS;
  const r = new Sculpt();
  const foot = new THREE.Vector3(cx + 0.72, a.ground(cx + 0.72, cz - 0.5), cz - 0.5);
  const top = new THREE.Vector3(cx + 0.2, a.ground(cx, cz) + 1.55, cz - 0.14);
  tube(r, [foot, top], [0.017, 0.016], () => '#9a8058', 7);
  const dir = top.clone().sub(foot).normalize();
  const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
  const head = top.clone().addScaledVector(dir, 0.03);
  tube(r, [head.clone().addScaledVector(side, -0.3), head.clone().addScaledVector(side, 0.3)], [0.02, 0.02], () => '#8a7050', 7);
  for (let k = 0; k <= 10; k++) {
    const p = head.clone().addScaledVector(side, -0.28 + k * 0.056);
    tube(r, [p, p.clone().add(new THREE.Vector3(0.06, -0.04, -0.06))], [0.006, 0.005], () => '#b09a70', 4);
  }
  r.mesh('reaper-rake', vcMaterial(a), a.scene, false);
}

export function buildMargin(a: AtelierContext): void {
  const wood = new Sculpt();
  const leaves = new Sculpt();
  elm(a, wood, leaves);
  pollard(a, wood, leaves, HEDGE + 0.9, 16.5, 2.3, 61);
  pollard(a, wood, leaves, 17.5, HEDGE + 0.9, 2.1, 62);
  hedges(a, wood, leaves);
  wood.mesh('hedge-corner:wood', vcMaterial(a), a.scene, false);
  leaves.mesh('hedge-corner:leaves', vcMaterial(a, true), a.scene, false);
  const grass = new Sculpt();
  verges(a, grass);
  grass.mesh('verges:grass', vcMaterial(a, true), a.scene, false, false);
  wayside(a);
  provisions(a);
}

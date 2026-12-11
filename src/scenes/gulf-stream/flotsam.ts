import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { Cam, PITCH, RAFT_Y, sea, seeded } from './calib';
import { beam, ellipsoidGeo, eyeOnly, mesh, smoothPath, tube } from './geo';
import { CORRIDORS, PAD, RAFT, type P3 } from './walk';

/**
 * The imagined footing, built as wreckage of the sloop's own rig: the snapped topmast, boom and gaff,
 * hatch boards, a cask and the halyards. Each piece rides the sea it floats on; seen from the painter's
 * eye (where the painting shows only sea and sharks) it carries the original, anywhere else its wood.
 */
export function buildFlotsam(a: AtelierContext, cam: Cam): THREE.Group {
  const group = a.group('flotsam');
  const tan: [number, number] = [cam.tanH, cam.tanV];
  const wood = eyeOnly(a, '#7d6146', cam.eye, PITCH, tan);
  const plankMat = eyeOnly(a, '#9b7a55', cam.eye, PITCH, tan);
  const darkWood = eyeOnly(a, '#4e3a2a', cam.eye, PITCH, tan);
  const rope = eyeOnly(a, '#5b4a36', cam.eye, PITCH, tan);
  const canvas = eyeOnly(a, '#cbbf9f', cam.eye, PITCH, tan);
  const rnd = seeded(1906);
  const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material) => mesh(name, g, m, group, false);
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  /* ---------------- the painter's raft ---------------- */
  {
    const { x0, x1, z0, z1 } = RAFT;
    const top = RAFT_Y;
    // five spars running fore and aft under the boards
    for (let k = 0; k < 5; k++) {
      const x = x0 + 0.1 + ((x1 - x0 - 0.2) * k) / 4;
      const r = 0.15 + 0.03 * rnd();
      const zA = z0 - 0.35 - rnd() * 0.5;
      const zB = z1 + 0.2 + rnd() * 0.6;
      add('raft:spar', tube([V(x, top - 0.05 - r, zA), V(x + 0.05, top - 0.05 - r, zB)], [r, r * 0.85], 12), wood);
    }
    // deck of hatch boards laid across
    for (let z = z0 + 0.06; z < z1; z += 0.27) {
      const g = beam(V(x0 - 0.12 + rnd() * 0.08, top - 0.025, z), V(x1 + 0.1 - rnd() * 0.08, top - 0.025 + (rnd() - 0.5) * 0.01, z + (rnd() - 0.5) * 0.04), 0.24, 0.05);
      add('raft:board', g, plankMat);
    }
    // lashings at the crossings
    for (let k = 0; k < 5; k++) {
      const x = x0 + 0.1 + ((x1 - x0 - 0.2) * k) / 4;
      for (const z of [z0 + 0.2, z1 - 0.25]) {
        const pts: THREE.Vector3[] = [];
        for (let q = 0; q <= 12; q++) {
          const an = (q / 12) * Math.PI * 2;
          pts.push(V(x + Math.cos(an) * 0.19, top - 0.2 + Math.sin(an) * 0.2, z + q * 0.004));
        }
        add('raft:lashing', tube(pts, 0.016, 5), rope);
      }
    }
    // water cask, coiled halyard, the broken gaff jutting to port with its jaws
    const cask = new THREE.CylinderGeometry(0.24, 0.24, 0.62, 18, 4);
    cask.deleteAttribute('uv');
    const cp = cask.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < cp.count; i++) {
      const y = cp.getY(i);
      const bulge = 1 + 0.14 * (1 - (y / 0.31) ** 2);
      cp.setX(i, cp.getX(i) * bulge);
      cp.setZ(i, cp.getZ(i) * bulge);
    }
    cask.rotateZ(Math.PI / 2);
    cask.translate(-0.95, top + 0.26, 1.0);
    cask.computeVertexNormals();
    add('raft:cask', cask, darkWood);
    for (const dx of [-0.2, 0.2]) {
      const hoop: THREE.Vector3[] = [];
      for (let q = 0; q <= 20; q++) {
        const an = (q / 20) * Math.PI * 2;
        hoop.push(V(-0.95 + dx, top + 0.26 + Math.cos(an) * 0.29, 1.0 + Math.sin(an) * 0.29));
      }
      add('raft:hoop', tube(hoop, 0.015, 5), rope);
    }
    const coil: THREE.Vector3[] = [];
    for (let q = 0; q <= 70; q++) {
      const an = (q / 70) * Math.PI * 2 * 3.5;
      const rr = 0.22 + 0.06 * (q / 70);
      coil.push(V(0.85 + Math.cos(an) * rr, top + 0.03 + q * 0.0012, 0.95 + Math.sin(an) * rr));
    }
    add('raft:halyard', tube(coil, 0.022, 6), rope);
    const g0 = V(x0 - 0.1, top - 0.08, -0.4);
    const g1 = V(x0 - 2.3, sea(x0 - 2.3, -0.9) + 0.08, -0.9);
    add('raft:gaff', tube([g0, g0.clone().lerp(g1, 0.5), g1], [0.09, 0.08, 0.07], 10), wood);
    for (const s of [-1, 1]) add('raft:gaff-jaw', tube([g0, g0.clone().add(V(0.42, 0.02, 0.22 * s))], [0.05, 0.04], 8), darkWood);
    // the sea anchor's line streaming astern into the swell
    const sa: THREE.Vector3[] = [V(0.2, top, z1 - 0.05), V(0.3, top - 0.2, z1 + 0.6), V(0.5, sea(0.5, z1 + 2.2) + 0.02, z1 + 2.2), V(0.9, sea(0.9, z1 + 5) - 0.05, z1 + 5)];
    add('raft:sea-anchor-line', tube(smoothPath(sa, 6), 0.02, 6), rope);
    // a torn scrap of the mainsail used as a windbreak on two oars
    for (const x of [-1.05, -0.2]) add('raft:oar', tube([V(x, top - 0.02, z1 - 0.12), V(x + 0.05, top + 1.15, z1 - 0.18)], [0.03, 0.028], 8), wood);
    const sail: THREE.Vector3[][] = [];
    for (let i = 0; i <= 6; i++) {
      const f = i / 6;
      const row: THREE.Vector3[] = [];
      for (let j = 0; j <= 5; j++) {
        const g = j / 5;
        row.push(V(-1.05 + 0.87 * f + 0.05 * g, top + 0.2 + 0.9 * g, z1 - 0.15 + 0.12 * Math.sin(f * Math.PI) * (1 - g * 0.3)));
      }
      sail.push(row);
    }
    add('raft:canvas', sheet(sail), canvas);
  }

  /* ---------------- spar bridge, outrigger and ladder ---------------- */
  for (const c of CORRIDORS) {
    const plank = c.name === 'over the rail';
    const ladder = c.name === 'boarding ladder' || plank;
    const logOff = plank ? c.half - 0.05 : c.half + 0.16;
    for (let i = 0; i + 1 < c.pts.length; i++) {
      const A = c.pts[i];
      const B = c.pts[i + 1];
      const ax = V(A[0], 0, A[1]);
      const bx = V(B[0], 0, B[1]);
      const dir = bx.clone().sub(ax);
      const len = dir.length();
      dir.normalize();
      const side = V(-dir.z, 0, dir.x);
      const yAt = (f: number) => A[2] + (B[2] - A[2]) * f;
      // the two logs (topmast and boom), sagging with the swell under them
      for (const s of [-1, 1]) {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 6; k++) {
          const f = -0.04 + (1.08 * k) / 6;
          const p = ax.clone().addScaledVector(dir, f * len).addScaledVector(side, s * logOff);
          const top = yAt(Math.max(0, Math.min(1, f)));
          const water = sea(p.x, p.z);
          p.y = ladder ? top - 0.12 : Math.min(top - 0.2, water + 0.1);
          pts.push(p);
        }
        add(ladder ? 'ladder:stringer' : `${c.name}:log`, tube(pts, ladder ? 0.09 : 0.17, 10, ladder ? 0.14 : 0.17), ladder ? darkWood : wood);
      }
      // boards across (treads on the ladder)
      const step = plank ? 0.16 : ladder ? 0.3 : 0.27;
      for (let d = 0.12; d < len - 0.05; d += step) {
        const f = d / len;
        const c0 = ax.clone().addScaledVector(dir, d);
        const y = yAt(f) - 0.025 + (ladder ? 0 : (rnd() - 0.5) * 0.012);
        const p0 = c0.clone().addScaledVector(side, -(logOff + 0.12)).setY(y);
        const p1 = c0.clone().addScaledVector(side, logOff + 0.12).setY(y + (rnd() - 0.5) * 0.01);
        add(ladder ? 'ladder:tread' : `${c.name}:board`, beam(p0, p1, ladder ? 0.2 : 0.23, 0.05), plankMat);
        if (ladder) add('ladder:cleat', beam(p0.clone().addScaledVector(dir, 0.1).setY(y - 0.06), p1.clone().addScaledVector(dir, 0.1).setY(y - 0.06), 0.05, 0.05), darkWood);
      }
    }
    if (plank) continue;
    // a hand line on oar stanchions along the outer side
    const posts: THREE.Vector3[] = [];
    const ptsAll = c.pts;
    let acc = 0;
    for (let i = 0; i + 1 < ptsAll.length; i++) {
      const A = ptsAll[i];
      const B = ptsAll[i + 1];
      const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const dir = V((B[0] - A[0]) / L, 0, (B[1] - A[1]) / L);
      const side = c.name === 'spar bridge' ? V(dir.z, 0, -dir.x) : V(-dir.z, 0, dir.x);
      for (let d = i === 0 ? 0.3 : (1.9 - (acc % 1.9)) % 1.9; d < L - 0.2; d += 1.9) {
        const p = V(A[0] + (B[0] - A[0]) * (d / L), 0, A[1] + (B[1] - A[1]) * (d / L)).addScaledVector(side, c.half + 0.1);
        p.y = A[2] + (B[2] - A[2]) * (d / L);
        posts.push(p);
      }
      acc += L;
    }
    const tops: THREE.Vector3[] = [];
    for (const p of posts) {
      const t = p.clone().add(V(0, 0.95, 0));
      add(`${c.name}:stanchion`, tube([p.clone().add(V(0, -0.1, 0)), t], [0.035, 0.03], 8), wood);
      tops.push(t);
    }
    for (let i = 0; i + 1 < tops.length; i++) {
      const m = tops[i].clone().lerp(tops[i + 1], 0.5).add(V(0, -0.07, 0));
      add(`${c.name}:hand-line`, tube(smoothPath([tops[i], m, tops[i + 1]], 4), 0.018, 6), rope);
    }
  }

  /* ---------------- the pad against the starboard quarter ---------------- */
  {
    const c = V(PAD.x, PAD.y, PAD.z);
    const along = V(-0.571, 0, -0.821);
    const side = V(-along.z, 0, along.x);
    for (const s of [-1, -0.33, 0.33, 1]) {
      const p0 = c.clone().addScaledVector(side, s * 0.85).addScaledVector(along, -1.15);
      const p1 = c.clone().addScaledVector(side, s * 0.85).addScaledVector(along, 1.15);
      for (const p of [p0, p1]) p.y = Math.min(PAD.y - 0.22, sea(p.x, p.z) + 0.1);
      add('pad:spar', tube([p0, p1], 0.16, 10), wood);
    }
    for (let d = -1.0; d <= 1.01; d += 0.26) {
      const m = c.clone().addScaledVector(along, d);
      const p0 = m.clone().addScaledVector(side, -1.05).setY(PAD.y - 0.025);
      const p1 = m.clone().addScaledVector(side, 1.05).setY(PAD.y - 0.025 + (rnd() - 0.5) * 0.01);
      add('pad:board', beam(p0, p1, 0.23, 0.05), plankMat);
    }
    // fenders of coiled rope against the hull and a lashing line to the sloop's quarter
    const hullSide = c.clone().addScaledVector(side, -1.05);
    for (const d of [-0.6, 0.6]) {
      const f = hullSide.clone().addScaledVector(along, d).setY(PAD.y - 0.05);
      add('pad:fender', ellipsoidGeo(f, [0.16, 0.16, 0.16]), rope);
    }
    const q0 = c.clone().addScaledVector(along, 0.9).addScaledVector(side, -0.95).setY(PAD.y + 0.05);
    const q1 = V(1.56, 1.42, -7.66);
    add('pad:quarter-line', tube(smoothPath([q0, q0.clone().lerp(q1, 0.5).add(V(0, -0.12, 0)), q1], 5), 0.02, 6), rope);
  }

  /* ---------------- loose wreckage on the swell ---------------- */
  {
    const bits: Array<[number, number, number, number]> = [
      [-2.6, 1.8, 1.6, 0.4],
      [-3.4, -1.6, 1.1, 1.9],
      [2.6, 2.4, 0.9, 2.6],
      [5.6, -4.8, 1.3, 0.9],
    ];
    for (const [x, z, len, rot] of bits) {
      const d = V(Math.cos(rot), 0, Math.sin(rot)).multiplyScalar(len / 2);
      const p0 = V(x, 0, z).sub(d);
      const p1 = V(x, 0, z).add(d);
      p0.y = sea(p0.x, p0.z) + 0.02;
      p1.y = sea(p1.x, p1.z) + 0.02;
      add('flotsam:plank', beam(p0, p1, 0.22, 0.06), plankMat);
    }
  }
  return group;
}

/** double-sided cloth from a grid of rows */
function sheet(rows: THREE.Vector3[][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const n = rows[0].length;
  for (const r of rows) for (const p of r) pos.push(p.x, p.y, p.z);
  const idx: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j + 1 < n; j++) {
      const a0 = i * n + j;
      const b0 = a0 + 1;
      const c0 = a0 + n;
      const d0 = c0 + 1;
      idx.push(a0, c0, b0, b0, c0, d0, a0, b0, c0, b0, d0, c0);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export type { P3 };

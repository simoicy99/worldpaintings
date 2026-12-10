import * as THREE from 'three';
import { C, Mesher, lerp, mulC, rng, type RGB } from './geo';
import { ARCHES, BENCH, BOAT, GATE_Z, WATER, terrainY } from './layout';

export interface Blob { x: number; y: number; z: number; s: number; c: RGB }
export interface Dab { x: number; y: number; z: number; s: number; c: RGB }

const GREEN = C(0.2, 0.4, 0.31);
const GREEN_L = C(0.3, 0.52, 0.42);
const WOOD = C(0.5, 0.4, 0.3);
/** Rose shadow, body and light for each arch: a pink climber by the water, a cream one over the gate. */
const FAMILIES: RGB[][] = [
  [C(0.66, 0.34, 0.45), C(0.92, 0.58, 0.66), C(0.99, 0.82, 0.84)],
  [C(0.8, 0.66, 0.64), C(0.97, 0.88, 0.8), C(1.0, 0.96, 0.9)],
];
const LEAF = [C(0.25, 0.42, 0.2), C(0.35, 0.52, 0.24), C(0.2, 0.36, 0.2)];

/** Bench, moored boat, two rose arches and the wicket gate; leaf masses and blooms go to the shared batches. */
export function buildGarden(): { single: THREE.BufferGeometry; double: THREE.BufferGeometry; blobs: Blob[]; dabs: Dab[] } {
  const m = new Mesher();
  const d = new Mesher();
  const blobs: Blob[] = [];
  const dabs: Dab[] = [];
  const r = rng(77);

  // bench facing the water
  {
    const { x, z } = BENCH;
    const y = terrainY(x, z);
    for (let i = 0; i < 4; i += 1) m.box(x, y + 0.45, z - 0.2 + i * 0.125, 0.8, 0.018, 0.05, i % 2 ? GREEN : GREEN_L);
    for (let i = 0; i < 3; i += 1) m.box(x, y + 0.62 + i * 0.13, z + 0.3 + i * 0.03, 0.8, 0.05, 0.016, i % 2 ? GREEN_L : GREEN);
    for (const sx of [-0.74, 0.74]) {
      m.box(x + sx, y + 0.225, z - 0.2, 0.03, 0.225, 0.03, GREEN);
      m.box(x + sx, y + 0.48, z + 0.3, 0.03, 0.48, 0.03, GREEN);
      m.box(x + sx, y + 0.64, z + 0.04, 0.03, 0.02, 0.28, GREEN_L);
      m.box(x + sx, y + 0.42, z + 0.04, 0.025, 0.02, 0.26, GREEN);
    }
  }

  // rowing boat moored in the west bay, outside the painted frame
  {
    const { x, z, yaw, len } = BOAT;
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const P = (lx: number, y: number, lz: number): [number, number, number] => [x + lx * co + lz * si, y, z - lx * si + lz * co];
    const N = 10;
    const beam = (s: number): number => 0.56 * Math.pow(1 - Math.pow(Math.abs(s), 2.4), 0.7);
    const sheer = (s: number): number => WATER + 0.3 + 0.1 * s * s;
    const keel = (s: number): number => WATER - 0.1 + 0.14 * Math.pow(Math.abs(s), 3);
    for (let i = 0; i < N; i += 1) {
      const s0 = -1 + (2 * i) / N, s1 = -1 + (2 * (i + 1)) / N;
      const k = 0.85 + 0.25 * r();
      for (const side of [-1, 1]) {
        const a = P(0, keel(s0), (s0 * len) / 2), b = P(0, keel(s1), (s1 * len) / 2);
        const c = P(side * beam(s1), sheer(s1), (s1 * len) / 2), e = P(side * beam(s0), sheer(s0), (s0 * len) / 2);
        const mid0 = P(side * beam(s0) * 0.8, lerp(keel(s0), sheer(s0), 0.35), (s0 * len) / 2);
        const mid1 = P(side * beam(s1) * 0.8, lerp(keel(s1), sheer(s1), 0.35), (s1 * len) / 2);
        d.quad(a, b, mid1, mid0, mulC(WOOD, k * 0.8));
        d.quad(mid0, mid1, c, e, mulC(GREEN, k), [0, 0, 1, 1], mulC(GREEN_L, k));
      }
    }
    for (const s of [-0.35, 0.3]) {
      const [bx, , bz] = P(0, 0, (s * len) / 2);
      m.box(bx, WATER + 0.2, bz, beam(s) * 0.95, 0.015, 0.09, WOOD, yaw);
    }
  }

  // rose arches over the path, and the wicket gate under the inland one
  for (const a of ARCHES) {
    const y0 = terrainY(a.x, a.z);
    for (const dz of [-0.22, 0.22]) {
      const pts: THREE.Vector3[] = [];
      const rad: number[] = [];
      for (let i = 0; i <= 18; i += 1) {
        const t = i / 18;
        const ang = Math.PI * t;
        const up = t < 0.5 ? 1 : 1;
        pts.push(new THREE.Vector3(a.x - 1.05 * Math.cos(ang), y0 + (Math.sin(ang) > 0.0001 ? 1.55 + 0.95 * Math.sin(ang) : 0) * up, a.z + dz));
        rad.push(0.028);
      }
      // straight uprights below the spring of the arch
      pts.unshift(new THREE.Vector3(a.x - 1.05, y0 - 0.1, a.z + dz));
      rad.unshift(0.028);
      pts.push(new THREE.Vector3(a.x + 1.05, y0 - 0.1, a.z + dz));
      rad.push(0.028);
      m.tube(pts, rad, 5, () => GREEN);
    }
    // climbing rose: small leaf masses strung along both hoops, thinning in places so the iron shows,
    // with a few loose shoots trailing from the crown and gathered touches of bloom
    const fam = FAMILIES[ARCHES.indexOf(a) % FAMILIES.length];
    const along = (t: number): [number, number] => {
      // 0..0.28 up the west leg, the arc, then 0.72..1 down the east leg
      if (t < 0.28) return [a.x - 1.1, y0 + 0.25 + (t / 0.28) * 1.3];
      if (t > 0.72) return [a.x + 1.1, y0 + 0.25 + ((1 - t) / 0.28) * 1.3];
      const ang = Math.PI * ((t - 0.28) / 0.44);
      return [a.x - 1.08 * Math.cos(ang), y0 + 1.55 + 0.98 * Math.sin(ang)];
    };
    const N = 46;
    for (let i = 0; i < N; i += 1) {
      const t = (i + r() * 0.8) / N;
      // a bare stretch low on one leg and a thin place on the shoulder
      if ((t > 0.04 && t < 0.1) || (t > 0.63 && t < 0.67 && r() < 0.7)) continue;
      const [px, py] = along(t);
      const leg = t < 0.28 || t > 0.72;
      const s = leg ? lerp(0.13, 0.22, r()) : lerp(0.16, 0.3, r());
      const bz = a.z + (r() - 0.5) * 0.5;
      blobs.push({ x: px + (r() - 0.5) * 0.12, y: py + (r() - 0.5) * 0.14 + (leg ? 0 : 0.06), z: bz, s, c: LEAF[i % 3] });
      if (r() < 0.24) {
        const n = 2 + Math.floor(r() * 3);
        const ox = leg ? Math.sign(px - a.x) * s * 0.6 : (r() - 0.5) * s, oy = leg ? (r() - 0.5) * s : s * 0.7;
        for (let k = 0; k < n; k += 1) {
          const q = r();
          dabs.push({ x: px + ox + (r() - 0.5) * 0.2, y: py + oy + (r() - 0.5) * 0.16, z: bz + (r() < 0.5 ? -1 : 1) * s * 0.8 + (r() - 0.5) * 0.12, s: lerp(0.032, 0.058, r()), c: mulC(q < 0.3 ? fam[0] : q < 0.75 ? fam[1] : fam[2], lerp(0.92, 1.06, r())) });
        }
      }
    }
    for (let i = 0; i < 5; i += 1) {
      const [px, py] = along(lerp(0.36, 0.64, r()));
      const out = (r() < 0.5 ? -1 : 1) * lerp(0.25, 0.5, r());
      for (let k = 1; k <= 3; k += 1) blobs.push({ x: px + (r() - 0.5) * 0.1, y: py + 0.12 + 0.16 * k - 0.07 * k * k, z: a.z + out * (0.5 + k * 0.3), s: lerp(0.1, 0.16, r()), c: LEAF[k % 3] });
    }
  }
  {
    const gx = 0.5;
    const y0 = terrainY(gx, GATE_Z);
    const z = GATE_Z + 0.26;
    for (let i = 0; i < 13; i += 1) {
      const px = gx - 0.96 + i * 0.16;
      m.box(px, y0 + 0.5 + 0.04 * Math.sin(i * 0.52), z, 0.045, 0.5 + 0.04 * Math.sin(i * 0.52), 0.014, i % 2 ? GREEN : GREEN_L);
    }
    m.box(gx, y0 + 0.28, z - 0.025, 1.0, 0.035, 0.014, GREEN);
    m.box(gx, y0 + 0.8, z - 0.025, 1.0, 0.035, 0.014, GREEN);
  }
  return { single: m.build(), double: d.build(), blobs, dabs };
}

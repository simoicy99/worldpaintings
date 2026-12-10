import * as THREE from 'three';
import { ATLAS_XV, ROWS, type Textures } from './assets';
import { Mesher, rng, type RGB } from './geo';
import { BRIDGE, deckY } from './layout';

const WHITE: RGB = [1, 1, 1];
const UNDER: RGB = [0.5, 0.6, 0.66]; // cool underside
const u = (x: number): number => (x + ATLAS_XV) / (2 * ATLAS_XV);

/**
 * The footbridge as real timber: two arched stringers, boards with gaps, posts and two
 * rails on each side. The painted strokes of each member are rectified from the canvas
 * (assets/bridge.webp) and laid on that member, so they stay on it from every side.
 */
export function buildBridge(tex: Textures): { mesh: THREE.Mesh; material: THREE.Material; marks: Record<string, THREE.Vector3> } {
  const m = new Mesher();
  const { half, railH, midH, zFront, zBack } = BRIDGE;
  const SEG = 44;

  const arc = (tLo: number, tHi: number, zF: number, zB: number, row: { v0: number; v1: number; t0?: number; t1?: number }, x0 = -half, x1 = half, shade = 1): void => {
    const t0 = row.t0 ?? tLo;
    const t1 = row.t1 ?? tHi;
    const v = (t: number): number => row.v0 + ((row.v1 - row.v0) * (t - t0)) / (t1 - t0);
    const col: RGB = [shade, shade, shade];
    for (let i = 0; i < SEG; i += 1) {
      const xa = x0 + ((x1 - x0) * i) / SEG;
      const xb = x0 + ((x1 - x0) * (i + 1)) / SEG;
      const ya = deckY(xa);
      const yb = deckY(xb);
      m.quad([xa, ya + tLo, zF], [xb, yb + tLo, zF], [xb, yb + tHi, zF], [xa, ya + tHi, zF], col, [u(xa), v(tLo), u(xb), v(tHi)]);
      m.quad([xb, yb + tLo, zB], [xa, ya + tLo, zB], [xa, ya + tHi, zB], [xb, yb + tHi, zB], col, [u(xb), v(tLo), u(xa), v(tHi)]);
      m.quad([xa, ya + tHi, zF], [xb, yb + tHi, zF], [xb, yb + tHi, zB], [xa, ya + tHi, zB], col, [u(xa), v(tHi) - 0.02, u(xb), v(tHi)]);
      m.quad([xa, ya + tLo, zB], [xb, yb + tLo, zB], [xb, yb + tLo, zF], [xa, ya + tLo, zF], [UNDER[0] * shade, UNDER[1] * shade, UNDER[2] * shade], [u(xa), v(tLo), u(xb), v(tLo) + 0.02]);
    }
  };

  for (const side of [0, 1]) {
    // side 0 is the rail toward the painter; its outer faces sit on z = zFront
    const zOut = side === 0 ? zFront : zBack;
    const inward = side === 0 ? -1 : 1;
    const pair = (a: number, b: number): [number, number] => (side === 0 ? [zOut + a * inward, zOut + b * inward] : [zOut + b * inward, zOut + a * inward]);
    const [bf, bb] = pair(0, 0.075);
    arc(-0.24, 0, bf, bb, ROWS.beam);
    const [tf, tb] = pair(0.005, 0.085);
    arc(railH - 0.09, railH, tf, tb, ROWS.top);
    const [mf, mb] = pair(0.015, 0.07);
    arc(midH - 0.05, midH + 0.04, mf, mb, ROWS.mid);
    BRIDGE.posts.forEach((xp, k) => {
      const row = k % 2 === 0 ? ROWS.postA : ROWS.postB;
      const y0 = deckY(xp) - 0.2;
      const y1 = deckY(xp) + railH + 0.045;
      const uy = (y: number): number => (y - (deckY(xp) - 0.04)) / (railH + 0.16);
      const hx = 0.06;
      const [pf, pb] = pair(0, 0.1);
      const face = (a: [number, number, number], b: [number, number, number]): void => {
        m.quad4([[a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]]], [[uy(y0), row.v1], [uy(y0), row.v0], [uy(y1), row.v0], [uy(y1), row.v1]], [0.84, 0.86, 0.86]);
      };
      face([xp - hx, 0, pf], [xp + hx, 0, pf]);
      face([xp + hx, 0, pb], [xp - hx, 0, pb]);
      face([xp + hx, 0, pf], [xp + hx, 0, pb]);
      face([xp - hx, 0, pb], [xp - hx, 0, pf]);
      // weathered cap
      m.box(xp, y1 + 0.012, (pf + pb) / 2, hx + 0.012, 0.012, 0.06, [0.9, 0.92, 0.94], 0, [0.2, (row.v0 + row.v1) / 2, 0.3, (row.v0 + row.v1) / 2 + 0.01]);
    });
  }
  // joists under the boards
  arc(-0.2, -0.045, -10.55, -10.63, ROWS.beam, -half, half, 0.6);
  arc(-0.2, -0.045, -11.17, -11.25, ROWS.beam, -half, half, 0.6);

  // boards, each with its own tone and a gap to its neighbour
  const r = rng(11);
  const N = 54;
  const pv0 = ROWS.plank.v0 + 0.01;
  const pv1 = ROWS.plank.v1 - 0.01;
  for (let i = 0; i < N; i += 1) {
    const xa = -half + (2 * half * i) / N + 0.008;
    const xb = -half + (2 * half * (i + 1)) / N - 0.008;
    const ya = deckY(xa);
    const yb = deckY(xb);
    const k = 0.88 + 0.24 * r();
    const c: RGB = [k * 1.02, k, k * 0.97];
    const u0 = r() * 0.8;
    const zf = zFront - 0.07;
    const zb = zBack + 0.07;
    const th = 0.045;
    m.quad4([[xa, ya, zf], [xb, yb, zf], [xb, yb, zb], [xa, ya, zb]], [[u0, pv0], [u0, pv1], [u0 + 0.22, pv1], [u0 + 0.22, pv0]], c);
    m.quad4([[xa, ya - th, zb], [xb, yb - th, zb], [xb, yb - th, zf], [xa, ya - th, zf]], [[u0, pv0], [u0, pv1], [u0 + 0.22, pv1], [u0 + 0.22, pv0]], [UNDER[0] * k, UNDER[1] * k, UNDER[2] * k]);
    m.quad4([[xb, yb - th, zf], [xb, yb - th, zb], [xb, yb, zb], [xb, yb, zf]], [[u0, pv0], [u0 + 0.2, pv0], [u0 + 0.2, pv0 + 0.01], [u0, pv0 + 0.01]], [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7]);
    m.quad4([[xa, ya - th, zb], [xa, ya - th, zf], [xa, ya, zf], [xa, ya, zb]], [[u0, pv0], [u0 + 0.2, pv0], [u0 + 0.2, pv0 + 0.01], [u0, pv0 + 0.01]], [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7]);
  }

  const material = new THREE.MeshLambertMaterial({ map: tex.bridge, vertexColors: true, color: new THREE.Color(1.22, 1.22, 1.22) });
  const mesh = new THREE.Mesh(m.build(), material);
  mesh.name = 'bridge';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return {
    mesh,
    material,
    marks: {
      'rail-crown': new THREE.Vector3(0.0647, deckY(0.0647) + railH, zFront),
      'left-post': new THREE.Vector3(BRIDGE.posts[1], deckY(BRIDGE.posts[1]), zFront),
      'right-post': new THREE.Vector3(BRIDGE.posts[4], deckY(BRIDGE.posts[4]), zFront),
    },
  };
}

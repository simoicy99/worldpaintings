import * as THREE from 'three';
import deckSheet from './assets/deck.json';
import { ATLAS_XV, ROWS, type Sampler, type Textures } from './assets';
import { Mesher, lerp, rng, type RGB } from './geo';
import { BRIDGE, IMG_H, IMG_W, deckY } from './layout';

const WHITE: RGB = [1, 1, 1];
const UNDER: RGB = [0.5, 0.6, 0.66]; // cool underside
const u = (x: number): number => (x + ATLAS_XV) / (2 * ATLAS_XV);
type P3 = [number, number, number];
type Lane = (typeof deckSheet.lanes)[number];
const LANES: Lane[] = deckSheet.lanes;
const lanesOf = (...members: string[]): Lane[] => LANES.filter((l) => members.includes(l.member));

/**
 * The footbridge as real timber: two arched stringers, boards with gaps, posts and two
 * rails on each side. The faces the painter saw carry their own strokes, rectified from the
 * canvas along the span (assets/bridge.webp). The faces met only on the walk (the boards,
 * the tops of rails and stringers, the rail sides turned from the easel) are pieced from
 * short lengths of the same members' paint (assets/deck.webp), no two cut alike, under the
 * lilac and green dapple of the canvas's own lily band.
 */
export function buildBridge(tex: Textures, plate: Sampler): { mesh: THREE.Mesh; materials: THREE.Material[]; marks: Record<string, THREE.Vector3> } {
  const m = new Mesher();
  const d = new Mesher();
  const { half, railH, midH, zFront, zBack, zMid } = BRIDGE;
  const SEG = 44;

  // ---- dapple: the canvas's lily band laid along the span, as light and shade through leaves ----
  const band = (x: number, z: number): RGB | null =>
    plate.linear((IMG_W / 2 + x * 118) / IMG_W, (770 + (z - zMid) * 80) / IMG_H);
  const mean: RGB = [0, 0, 0];
  let seen = 0;
  for (let x = -half; x <= half; x += 0.2) {
    for (let z = zBack; z <= zFront; z += 0.2) {
      const c = band(x, z);
      if (!c) continue;
      mean[0] += c[0]; mean[1] += c[1]; mean[2] += c[2];
      seen += 1;
    }
  }
  const dapple = (x: number, z: number, k = 1): RGB => {
    const c = seen > 0 ? band(x, z) : null;
    if (!c) return [k, k, k];
    const f = (i: number): number => k * Math.min(1.34, Math.max(0.66, lerp(1, (c[i] * seen) / Math.max(1e-4, mean[i]), 0.6)));
    return [f(0), f(1), f(2)];
  };

  // ---- lengths of paint cut from the swatch sheet ----
  const rs = rng(1899);
  /** One length: a stretch of one lane, `metres` long on the timber, read `fine` times denser than painted. */
  const cut = (lanes: Lane[], metres: number, fine: number): ((s: number, w: number) => [number, number]) => {
    const l = lanes[Math.floor(rs() * lanes.length) % lanes.length];
    const du = l.u1 - l.u0;
    const span = Math.min(0.97, (metres * fine) / l.metres);
    const start = 0.015 + rs() * (0.97 - span);
    const flipS = rs() < 0.5, flipW = rs() < 0.5;
    const share = lerp(0.6, 0.88, rs());
    const off = rs() * (1 - share);
    return (s, w) => [
      l.u0 + du * (start + span * (flipS ? 1 - s : s)),
      l.v0 + (l.v1 - l.v0) * (off + share * (flipW ? 1 - w : w)),
    ];
  };
  /**
   * Lays lengths end to end along the span, jointed at the posts as rails are: each bay takes
   * its own cut and tone. `at(x, w)` gives the face's point at x, w = 0 and 1 being its long edges.
   */
  const laid = (lanes: Lane[], at: (x: number, w: number) => P3, shade = 1, turned = false): void => {
    const joints = [-half, ...BRIDGE.posts.slice(1, -1), half];
    for (let b = 0; b + 1 < joints.length; b += 1) {
      const x = joints[b], xe = joints[b + 1];
      const uv = cut(lanes, xe - x, 1);
      const k = shade * lerp(0.94, 1.06, rs());
      const n = Math.max(1, Math.ceil((xe - x) / 0.2));
      for (let i = 0; i < n; i += 1) {
        const xa = lerp(x, xe, i / n), xb = lerp(x, xe, (i + 1) / n);
        const pts: [P3, number, number][] = [[at(xa, 0), i / n, 0], [at(xb, 0), (i + 1) / n, 0], [at(xb, 1), (i + 1) / n, 1], [at(xa, 1), i / n, 1]];
        if (turned) pts.reverse();
        const base = d.pos.length / 3;
        for (const [p, s, w] of pts) {
          const t = uv(s, w);
          d.vert(p, t[0], t[1], dapple(p[0], p[2], k));
        }
        d.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
  };

  /** `walk` names the lanes for the top face and the face turned from the easel; without it all four faces are the painter's strip. */
  const arc = (tLo: number, tHi: number, zF: number, zB: number, row: { v0: number; v1: number; t0?: number; t1?: number }, x0 = -half, x1 = half, shade = 1, walk?: { lanes: Lane[]; away: boolean }): void => {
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
      if (!walk?.away) m.quad([xb, yb + tLo, zB], [xa, ya + tLo, zB], [xa, ya + tHi, zB], [xb, yb + tHi, zB], col, [u(xb), v(tLo), u(xa), v(tHi)]);
      if (!walk) m.quad([xa, ya + tHi, zF], [xb, yb + tHi, zF], [xb, yb + tHi, zB], [xa, ya + tHi, zB], col, [u(xa), v(tHi) - 0.02, u(xb), v(tHi)]);
      m.quad([xa, ya + tLo, zB], [xb, yb + tLo, zB], [xb, yb + tLo, zF], [xa, ya + tLo, zF], [UNDER[0] * shade, UNDER[1] * shade, UNDER[2] * shade], [u(xa), v(tLo), u(xb), v(tLo) + 0.02]);
    }
    if (!walk) return;
    laid(walk.lanes, (x, w) => [x, deckY(x) + tHi, lerp(zF, zB, w)], shade);
    if (walk.away) laid(walk.lanes, (x, w) => [x, deckY(x) + lerp(tLo, tHi, w), zB], shade * 0.95, true);
  };

  for (const side of [0, 1]) {
    // side 0 is the rail toward the painter; its outer faces sit on z = zFront
    const zOut = side === 0 ? zFront : zBack;
    const inward = side === 0 ? -1 : 1;
    const pair = (a: number, b: number): [number, number] => (side === 0 ? [zOut + a * inward, zOut + b * inward] : [zOut + b * inward, zOut + a * inward]);
    const [bf, bb] = pair(0, 0.075);
    arc(-0.24, 0, bf, bb, ROWS.beam, -half, half, 1, { lanes: lanesOf('beam', 'beamLow'), away: false });
    const [tf, tb] = pair(0.005, 0.085);
    arc(railH - 0.09, railH, tf, tb, ROWS.top, -half, half, 1, { lanes: lanesOf('top', 'mid'), away: true });
    const [mf, mb] = pair(0.015, 0.07);
    arc(midH - 0.05, midH + 0.04, mf, mb, ROWS.mid, -half, half, 1, { lanes: lanesOf('mid', 'top'), away: true });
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

  // boards: narrow, of uneven width, butted close between the stringers; each its own length of paint
  const r = rng(11);
  const N = 92;
  const TH = 0.028;
  const edge: number[] = [];
  for (let i = 0; i <= N; i += 1) edge.push(-half + (2 * half * (i + (i > 0 && i < N ? (r() - 0.5) * 0.34 : 0))) / N);
  const all = lanesOf('top', 'mid', 'beam', 'beamLow');
  for (let i = 0; i < N; i += 1) {
    const gap = lerp(0.0025, 0.0055, r());
    const xa = edge[i] + gap;
    const xb = edge[i + 1] - gap;
    const ya = deckY(xa);
    const yb = deckY(xb);
    const k = lerp(0.93, 1.06, r());
    // sawn ends stop a few millimetres short of the stringers, never all on one line
    const zf = zFront - 0.075 - lerp(0.001, 0.009, r());
    const zb = zBack + 0.075 + lerp(0.001, 0.009, r());
    const uv = cut(all, zf - zb, 1);
    const ZS = 7;
    const base = d.pos.length / 3;
    for (let j = 0; j <= ZS; j += 1) {
      const s = j / ZS;
      const z = lerp(zf, zb, s);
      const c = dapple((xa + xb) / 2, z, k);
      const t0 = uv(s, 0), t1 = uv(s, 1);
      d.vert([xa, ya, z], t0[0], t0[1], c);
      d.vert([xb, yb, z], t1[0], t1[1], c);
    }
    for (let j = 0; j < ZS; j += 1) {
      const q = base + j * 2;
      d.idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
    }
    const mid = uv(0.5, 0.5);
    const flat: [number, number][] = [mid, mid, mid, mid];
    d.quad4([[xa, ya - TH, zb], [xb, yb - TH, zb], [xb, yb - TH, zf], [xa, ya - TH, zf]], flat, [UNDER[0] * k, UNDER[1] * k, UNDER[2] * k]);
    const dark: RGB = [0.62 * k, 0.64 * k, 0.64 * k];
    d.quad4([[xb, yb - TH, zf], [xb, yb - TH, zb], [xb, yb, zb], [xb, yb, zf]], flat, dark);
    d.quad4([[xa, ya - TH, zb], [xa, ya - TH, zf], [xa, ya, zf], [xa, ya, zb]], flat, dark);
  }

  const material = new THREE.MeshLambertMaterial({ map: tex.bridge, vertexColors: true, color: new THREE.Color(1.22, 1.22, 1.22) });
  const mesh = new THREE.Mesh(m.build(), material);
  mesh.name = 'bridge';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const deckMaterial = new THREE.MeshLambertMaterial({ map: tex.deck, vertexColors: true, color: new THREE.Color(1.2, 1.2, 1.2) });
  const deck = new THREE.Mesh(d.build(), deckMaterial);
  deck.name = 'bridge:boards-and-rail-tops';
  deck.castShadow = true;
  deck.receiveShadow = true;
  mesh.add(deck);
  return {
    mesh,
    materials: [material, deckMaterial],
    marks: {
      'rail-crown': new THREE.Vector3(0.0647, deckY(0.0647) + railH, zFront),
      'left-post': new THREE.Vector3(BRIDGE.posts[1], deckY(BRIDGE.posts[1]), zFront),
      'right-post': new THREE.Vector3(BRIDGE.posts[4], deckY(BRIDGE.posts[4]), zFront),
    },
  };
}

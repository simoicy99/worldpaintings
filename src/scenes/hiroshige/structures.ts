import * as THREE from 'three';
import { Batch, PAL, cylGeo, mix, rng } from './kit';
import {
  BANK_Y, BENCH, BENT_S, DECK_START, FAR_GROUND_Y, BRIDGE_L, DECK_HALF, HOUSES, LAND, PIER_LOCAL, RAMP, STAGE, STAGE_Y, STAIR,
  deckY, rampY, stairY, type House,
} from './layout';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

export interface Mats {
  solid: THREE.Material; // vertex colour x paper
  key: THREE.Material; // key-block lines
  deck: THREE.Material;
}

// =================================================================== bridge (local frame)
export function buildBridge(mats: Mats): { group: THREE.Group; pierFoot: THREE.Object3D; postFeet: Array<[number, number]> } {
  const group = new THREE.Group();
  group.name = 'bridge';
  const L = BRIDGE_L;
  const edge = DECK_HALF + 0.14;

  // ---- deck boards: one strip that follows the camber
  {
    const n = Math.ceil((L - DECK_START) / 0.5);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i += 1) {
      const s = DECK_START + (i / n) * (L - DECK_START);
      const y = deckY(s) + (s < 0 ? 0.02 : 0);
      pos.push(s, y, -edge, s, y, edge);
      uv.push(0.1, s / 10.24, 0.1 + (2 * edge) / 5.12, s / 10.24); // 1 px = 1 cm; no repeat across the walkway
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const deck = new THREE.Mesh(g, mats.deck);
    deck.name = 'bridge:deck-boards';
    group.add(deck);
  }

  const b = new Batch();
  // ---- soffit, edge beams and the three girders, in 2 m runs that follow the camber
  const runs = Math.ceil((L - DECK_START) / 2);
  for (let i = 0; i < runs; i += 1) {
    const s0 = DECK_START + (i / runs) * (L - DECK_START);
    const s1 = DECK_START + ((i + 1) / runs) * (L - DECK_START);
    const y0 = deckY(s0);
    const y1 = deckY(s1);
    b.quad(V(s0, y0 - 0.2, -edge), V(s1, y1 - 0.2, -edge), V(s1, y1 - 0.2, edge), V(s0, y0 - 0.2, edge), PAL.timberDark);
    for (const side of [-1, 1]) {
      b.beam(V(s0, y0 - 0.15, side * edge), V(s1, y1 - 0.15, side * edge), 0.16, 0.36, PAL.deckShade);
      b.beam(V(s0, y0 + 0.07, side * (DECK_HALF + 0.02)), V(s1, y1 + 0.07, side * (DECK_HALF + 0.02)), 0.12, 0.14, PAL.rail);
    }
    for (const w of [-1.65, 0, 1.65]) b.beam(V(s0, y0 - 0.4, w), V(s1, y1 - 0.4, w), 0.3, 0.34, PAL.timberDark);
  }

  // ---- railings: posts, top and middle rails, paired struts
  const postStep = 1.85;
  const posts = Math.round((L - DECK_START) / postStep);
  for (const side of [-1, 1]) {
    const w = side * DECK_HALF;
    for (let i = 0; i <= posts; i += 1) {
      const s = DECK_START + (i / posts) * (L - DECK_START);
      const y = deckY(s);
      const end = i === 0 || i === posts;
      if (end) {
        b.box(s, y + 0.7, w, 0.24, 1.4, 0.24, PAL.railDark);
        b.ball(V(s, y + 1.56, w), 0.15, 0.2, 0.15, 0x6a6652);
        b.box(s, y + 1.38, w, 0.3, 0.06, 0.3, 0x6a6652);
      } else {
        b.box(s, y + 0.53, w, 0.13, 1.06, 0.13, PAL.rail);
      }
      if (i < posts) {
        const s1 = DECK_START + ((i + 1) / posts) * (L - DECK_START);
        const y1 = deckY(s1);
        b.beam(V(s, y + 1.0, w), V(s1, y1 + 1.0, w), 0.1, 0.11, PAL.rail);
        b.beam(V(s, y + 0.6, w), V(s1, y1 + 0.6, w), 0.07, 0.08, PAL.rail);
        // short strut pair under the top rail at mid-bay, as drawn in the print
        const sm = (s + s1) / 2;
        const ym = (y + y1) / 2;
        b.box(sm - 0.09, ym + 0.8, w, 0.05, 0.4, 0.06, PAL.railDark, 0, false);
        b.box(sm + 0.09, ym + 0.8, w, 0.05, 0.4, 0.06, PAL.railDark, 0, false);
      }
    }
  }

  // ---- trestle bents with nuki ties and cross braces
  const wOff = PIER_LOCAL[1]; // the measured post sets the centre post line
  const postW = [-1.65, wOff, 1.65];
  const postFeet: Array<[number, number]> = [];
  const tops: number[] = [];
  BENT_S.forEach((s, k) => {
    const top = deckY(s) - 0.58;
    tops.push(top);
    for (const w of postW) {
      b.box(s, (top - 0.9) / 2, w, 0.36, top + 0.9, 0.36, PAL.timber);
      b.box(s, 1.0, w, 0.43, 0.2, 0.43, PAL.timberDark); // iron-bound collar above the tide line
      b.box(s, 0.25, w, 0.38, 0.7, 0.38, PAL.timberWet, 0, false);
      postFeet.push([s, w]);
    }
    b.box(s, top + 0.02, 0, 0.4, 0.38, 4.7, PAL.timberDark); // cap beam
    for (const f of [0.36, 0.7]) b.box(s + (f < 0.5 ? 0.25 : -0.25), top * f, 0, 0.14, 0.3, 4.5, PAL.timber);
    const lo = top * 0.36 + 0.2;
    const hi = top - 0.35;
    b.beam(V(s + 0.26, lo, -1.75), V(s + 0.26, hi, 1.75), 0.11, 0.24, PAL.timber);
    b.beam(V(s - 0.26, hi, -1.75), V(s - 0.26, lo, 1.75), 0.11, 0.24, PAL.timber);
    if (k > 0) {
      const sp = BENT_S[k - 1];
      const tp = tops[k - 1];
      for (const side of [-1, 1]) {
        const w = side * 1.9;
        b.beam(V(sp, tp * 0.7, w), V(s, top * 0.7, w), 0.12, 0.28, PAL.timber);
        b.beam(V(sp, tp * 0.36, w), V(s, top * 0.36, w), 0.12, 0.26, PAL.timber);
        const wi = side * 2.02;
        b.beam(V(sp, tp * 0.38, wi), V(s, top - 0.3, wi), 0.1, 0.24, PAL.timber);
        b.beam(V(sp, tp - 0.3, wi), V(s, top * 0.38, wi), 0.1, 0.24, PAL.timber);
      }
    }
  });
  group.add(b.group(mats.solid, mats.key, 'bridge:timber'));

  const pierFoot = new THREE.Object3D();
  pierFoot.name = 'landmark:pier';
  pierFoot.position.set(PIER_LOCAL[0], 0, PIER_LOCAL[1]);
  group.add(pierFoot);
  return { group, pierFoot, postFeet };
}

// =================================================================== lookout (world frame)
export function buildLookout(mats: Mats): THREE.Group {
  const b = new Batch();
  const { x0, x1, z0, z1 } = STAGE;
  const fy = STAGE_Y;
  // floor and its board seams
  b.box((x0 + x1) / 2, fy - 0.1, (z0 + z1) / 2, x1 - x0, 0.2, z1 - z0, PAL.deckShade);
  for (let x = x0 + 0.3; x < x1; x += 0.3) b.poly([V(x, fy + 0.004, z0), V(x, fy + 0.004, z1)]);
  // plank-clad base standing on the quay, with battens
  const bx0 = -2.6;
  const bx1 = 2.0;
  const bz0 = 0.0;
  const bz1 = 5.0;
  b.box((bx0 + bx1) / 2, (BANK_Y + fy - 0.2) / 2, (bz0 + bz1) / 2, bx1 - bx0, fy - 0.2 - BANK_Y, bz1 - bz0, PAL.timberDark);
  for (let x = bx0 + 0.45; x < bx1; x += 0.45) {
    b.poly([V(x, BANK_Y, bz0 - 0.004), V(x, fy - 0.2, bz0 - 0.004)]);
    b.poly([V(x, BANK_Y, bz1 + 0.004), V(x, fy - 0.2, bz1 + 0.004)]);
  }
  for (let z = bz0 + 0.45; z < bz1; z += 0.45) {
    b.poly([V(bx0 - 0.004, BANK_Y, z), V(bx0 - 0.004, fy - 0.2, z)]);
    b.poly([V(bx1 + 0.004, BANK_Y, z), V(bx1 + 0.004, fy - 0.2, z)]);
  }
  b.box((bx0 + bx1) / 2, BANK_Y + 0.25, (bz0 + bz1) / 2, bx1 - bx0 + 0.3, 0.5, bz1 - bz0 + 0.3, PAL.stone); // stone footing
  b.box(-0.3, BANK_Y + 1.45, bz1 + 0.02, 1.0, 1.9, 0.06, PAL.black); // door on the landward side
  // brackets carrying the balcony
  for (const x of [bx0, -0.3, bx1]) {
    b.beam(V(x, fy - 1.5, bz0), V(x, fy - 0.2, z0 + 0.1), 0.14, 0.16, PAL.timber);
    b.beam(V(x, fy - 1.3, bz1), V(x, fy - 0.2, z1 - 0.1), 0.14, 0.16, PAL.timber);
  }
  for (const z of [bz0 + 0.3, 2.5, bz1 - 0.3]) {
    b.beam(V(bx1, fy - 1.5, z), V(x1 - 0.1, fy - 0.2, z), 0.14, 0.16, PAL.timber);
    b.beam(V(bx0, fy - 1.2, z), V(x0 + 0.1, fy - 0.2, z), 0.14, 0.16, PAL.timber);
  }
  // perimeter rail (0.8 m: it stays below the painter's frame)
  const rail = (ax: number, az: number, bx: number, bz: number): void => {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(len / 1.5));
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      b.box(ax + (bx - ax) * t, fy + 0.41, az + (bz - az) * t, 0.1, 0.82, 0.1, PAL.timber);
    }
    b.beam(V(ax, fy + 0.8, az), V(bx, fy + 0.8, bz), 0.1, 0.09, PAL.timber);
    b.beam(V(ax, fy + 0.42, az), V(bx, fy + 0.42, bz), 0.06, 0.07, PAL.timber);
  };
  rail(x0, z0, x1, z0);
  rail(x1, z0, x1, z1);
  rail(x1, z1, x0, z1);
  rail(x0, z1, x0, STAIR.z1);
  // roofed shelter over the back half
  const ey = fy + 2.55;
  const ry = fy + 3.5;
  const rz0 = 1.3;
  const rz1 = 5.9;
  const rzm = 3.6;
  for (const x of [x0 + 0.15, x1 - 0.15]) for (const z of [1.9, z1 - 0.15]) b.box(x, fy + 1.3, z, 0.16, 2.6, 0.16, PAL.timber);
  for (const z of [1.9, z1 - 0.15]) b.beam(V(x0, ey + 0.02, z), V(x1, ey + 0.02, z), 0.16, 0.2, PAL.timberDark);
  b.beam(V(x0 - 0.5, ry - 0.08, rzm), V(x1 + 0.5, ry - 0.08, rzm), 0.16, 0.2, PAL.timberDark);
  const rx0 = x0 - 0.55;
  const rx1 = x1 + 0.55;
  b.quad(V(rx0, ey, rz0), V(rx1, ey, rz0), V(rx1, ry, rzm), V(rx0, ry, rzm), PAL.roof, true);
  b.quad(V(rx0, ry, rzm), V(rx1, ry, rzm), V(rx1, ey, rz1), V(rx0, ey, rz1), PAL.roofDark, true);
  for (let x = rx0 + 0.45; x < rx1; x += 0.45) b.poly([V(x, ey + 0.01, rz0), V(x, ry + 0.01, rzm), V(x, ey + 0.01, rz1)]);
  for (let x = x0; x <= x1 + 0.01; x += 1.0) {
    b.beam(V(x, ey - 0.06, rz0 + 0.05), V(x, ry - 0.06, rzm), 0.07, 0.1, PAL.timber, false);
    b.beam(V(x, ry - 0.06, rzm), V(x, ey - 0.06, rz1 - 0.05), 0.07, 0.1, PAL.timber, false);
  }
  b.box((x0 + x1) / 2, ry + 0.06, rzm, rx1 - rx0, 0.14, 0.26, PAL.roofDark);
  // fire bell under the front eave, bench along the back rail
  b.rod(V(2.2, ey - 0.05, 1.7), V(2.2, ey - 0.45, 1.7), 0.015, 0.015, PAL.key, 5);
  b.add(cylGeo(0.13, 0.19, 10), new THREE.Matrix4().compose(V(2.2, ey - 0.68, 1.7), new THREE.Quaternion(), V(1, 0.46, 1)), 0x565b4c);
  b.box((BENCH.x0 + BENCH.x1) / 2, fy + 0.42, (BENCH.z0 + BENCH.z1) / 2, BENCH.x1 - BENCH.x0, 0.07, BENCH.z1 - BENCH.z0, PAL.timber);
  for (const x of [BENCH.x0 + 0.2, 0, BENCH.x1 - 0.2]) b.box(x, fy + 0.2, (BENCH.z0 + BENCH.z1) / 2, 0.08, 0.4, 0.4, PAL.timberDark);

  // ---- stair toward the bridgehead
  const sx0 = STAIR.x0;
  const sx1 = STAIR.x1;
  const steps = 28;
  const run = (sx1 - sx0) / steps;
  for (let i = 0; i < steps; i += 1) {
    const x = sx1 - (i + 0.5) * run;
    b.box(x, stairY(x) - 0.03, (STAIR.z0 + STAIR.z1) / 2, run + 0.03, 0.06, STAIR.z1 - STAIR.z0 - 0.1, PAL.deckShade);
  }
  for (const z of [STAIR.z0 + 0.06, STAIR.z1 - 0.06]) {
    b.beam(V(sx1, STAGE_Y - 0.22, z), V(sx0, BANK_Y - 0.22, z), 0.12, 0.34, PAL.timber);
    const n = 6;
    for (let i = 0; i <= n; i += 1) {
      const x = sx1 + ((sx0 - sx1) * i) / n;
      if (i > 0 || z < 0) b.box(x, stairY(x) + 0.45, z, 0.09, 0.9, 0.09, PAL.timber);
    }
    b.beam(V(sx1, STAGE_Y + 0.88, z), V(sx0, BANK_Y + 0.88, z), 0.09, 0.09, PAL.timber);
    b.beam(V(sx1, STAGE_Y + 0.46, z), V(sx0, BANK_Y + 0.46, z), 0.06, 0.06, PAL.timber);
  }
  for (const x of [-5.2, -7.4, -9.6]) {
    const top = stairY(x) - 0.4;
    for (const z of [STAIR.z0 + 0.1, STAIR.z1 - 0.1]) b.box(x, (BANK_Y + top) / 2, z, 0.2, top - BANK_Y, 0.2, PAL.timber);
    b.box(x, top - 0.1, (STAIR.z0 + STAIR.z1) / 2, 0.16, 0.2, STAIR.z1 - STAIR.z0, PAL.timberDark);
    b.beam(V(x, BANK_Y + 0.2, STAIR.z0 + 0.1), V(x, top - 0.3, STAIR.z1 - 0.1), 0.07, 0.14, PAL.timber);
    b.beam(V(x, top - 0.3, STAIR.z0 + 0.1), V(x, BANK_Y + 0.2, STAIR.z1 - 0.1), 0.07, 0.14, PAL.timber);
  }
  return b.group(mats.solid, mats.key, 'lookout');
}

// =================================================================== boat hull helper
/** Plank boat, bow toward +x of `heading` (radians about Y), keel on y. */
export function addBoat(b: Batch, cx: number, y: number, cz: number, heading: number, len: number, beamW: number, color: number, roofed = false): void {
  const m = new THREE.Matrix4().makeRotationY(heading).setPosition(cx, y, cz);
  const P = (x: number, yy: number, z: number): THREE.Vector3 => V(x, yy, z).applyMatrix4(m);
  const st = [-0.5, -0.3, 0, 0.3, 0.5].map((t) => {
    const taper = t > 0.25 ? 1 - ((t - 0.25) / 0.25) * 0.92 : t < -0.4 ? 0.75 : 1;
    const sheer = 0.5 + Math.pow(Math.abs(t) * 2, 2) * (t > 0 ? 0.45 : 0.2);
    return { x: t * len, hw: (beamW / 2) * taper, sheer };
  });
  for (let i = 0; i + 1 < st.length; i += 1) {
    const a = st[i];
    const c = st[i + 1];
    for (const side of [-1, 1]) {
      b.quad(P(a.x, 0, side * a.hw * 0.6), P(c.x, 0, side * c.hw * 0.6), P(c.x, c.sheer, side * c.hw), P(a.x, a.sheer, side * a.hw), color, true);
    }
    b.quad(P(a.x, 0, -a.hw * 0.6), P(c.x, 0, -c.hw * 0.6), P(c.x, 0, c.hw * 0.6), P(a.x, 0, a.hw * 0.6), mix(color, PAL.key, 0.35));
    b.quad(P(a.x, 0.18, -a.hw * 0.75), P(c.x, 0.18, -c.hw * 0.75), P(c.x, 0.18, c.hw * 0.75), P(a.x, 0.18, a.hw * 0.75), mix(color, PAL.deck, 0.3));
  }
  const s0 = st[0];
  b.quad(P(s0.x, 0, -s0.hw * 0.6), P(s0.x, 0, s0.hw * 0.6), P(s0.x, s0.sheer, s0.hw), P(s0.x, s0.sheer, -s0.hw), color, true);
  if (roofed) {
    const rl = len * 0.42;
    for (const x of [-rl / 2, rl / 2]) for (const side of [-1, 1]) b.rod(P(x, 0.4, side * beamW * 0.42), P(x, 1.75, side * beamW * 0.42), 0.04, 0.04, PAL.timberDark, 5);
    b.quad(P(-rl / 2 - 0.3, 1.7, -beamW * 0.55), P(rl / 2 + 0.3, 1.7, -beamW * 0.55), P(rl / 2 + 0.3, 2.0, 0), P(-rl / 2 - 0.3, 2.0, 0), PAL.roof, true);
    b.quad(P(-rl / 2 - 0.3, 2.0, 0), P(rl / 2 + 0.3, 2.0, 0), P(rl / 2 + 0.3, 1.7, beamW * 0.55), P(-rl / 2 - 0.3, 1.7, beamW * 0.55), PAL.roofDark, true);
  }
}

// =================================================================== boat ramp (local frame)
export function buildRamp(mats: Mats): THREE.Group {
  const b = new Batch();
  const { s0, s1, wTop0, wTop1, wFoot, wEnd, landS1, landY } = RAMP;
  const sm = (s0 + s1) / 2;
  // head platform level with the quay
  b.box(sm, BANK_Y - 0.08, (wTop0 + wTop1) / 2, s1 - s0, 0.16, wTop0 - wTop1, PAL.deckShade);
  // inclined boards with cleats
  b.beam(V(sm, BANK_Y - 0.07, wTop1), V(sm, landY - 0.07, wFoot), s1 - s0, 0.14, PAL.deckShade);
  for (let w = wTop1 - 0.4; w > wFoot; w -= 0.55) b.box(sm, rampY(w) + 0.025, w, s1 - s0 - 0.2, 0.05, 0.08, PAL.timber, 0, false);
  for (let w = wTop1 - 0.01; w > wFoot; w -= 1.6) b.poly([V(s0, rampY(w) + 0.006, w), V(s1, rampY(w) + 0.006, w)]);
  // landing stage
  b.box((s0 + landS1) / 2 + 0.05, landY - 0.08, (wFoot + wEnd) / 2, landS1 - s0 - 0.1, 0.16, wFoot - wEnd, PAL.deckShade);
  for (let s = s0 + 0.4; s < landS1; s += 0.32) b.poly([V(s, landY + 0.006, wFoot), V(s, landY + 0.006, wEnd)]);
  // piles and braces
  const pile = (s: number, w: number, top: number): void => b.rod(V(s, -0.8, w), V(s, top, w), 0.11, 0.1, PAL.timber, 7);
  for (let w = wTop0 - 0.2; w > wFoot + 0.5; w -= 2.75) {
    const top = (w > wTop1 ? BANK_Y : rampY(w)) - 0.15;
    pile(s1 - 0.15, w, top + 0.15);
    pile(s0 + 0.25, w, top);
    b.beam(V(s0 + 0.25, top - 0.08, w), V(s1 - 0.15, top - 0.08, w), 0.14, 0.18, PAL.timberDark);
    if (top > 2.2) {
      b.beam(V(s0 + 0.25, 0.5, w + 0.12), V(s1 - 0.15, top - 0.4, w + 0.12), 0.07, 0.14, PAL.timber);
      b.beam(V(s0 + 0.25, top - 0.4, w - 0.12), V(s1 - 0.15, 0.5, w - 0.12), 0.07, 0.14, PAL.timber);
    }
  }
  for (const w of [wFoot - 0.2, (wFoot + wEnd) / 2, wEnd + 0.2]) {
    pile(s0 + 0.3, w, landY - 0.1);
    pile(landS1 - 0.15, w, w === wEnd + 0.2 || w === wFoot - 0.2 ? landY + 0.9 : landY - 0.1); // mooring posts at the corners
  }
  // rail on the river side of the head and ramp
  const n = 6;
  for (let i = 0; i <= n; i += 1) {
    const w = wTop0 + ((wFoot - wTop0) * i) / n;
    const y = w > wTop1 ? BANK_Y : rampY(w);
    b.box(s1 - 0.08, y + 0.45, w, 0.09, 0.9, 0.09, PAL.timber);
  }
  b.beam(V(s1 - 0.08, BANK_Y + 0.88, wTop0), V(s1 - 0.08, BANK_Y + 0.88, wTop1), 0.08, 0.08, PAL.timber);
  b.beam(V(s1 - 0.08, BANK_Y + 0.88, wTop1), V(s1 - 0.08, landY + 0.88, wFoot), 0.08, 0.08, PAL.timber);
  b.beam(V(s0 + 0.05, BANK_Y + 0.88, wTop0), V(s1 - 0.08, BANK_Y + 0.88, wTop0), 0.08, 0.08, PAL.timber);
  b.box(s0 + 0.05, BANK_Y + 0.45, wTop0, 0.09, 0.9, 0.09, PAL.timber);
  // moored boat off the upstream end, painter rope to the post
  addBoat(b, 2.3, 0.02, wEnd - 1.15, 0.06, 6.4, 1.5, 0x9c8f78);
  b.poly([V(landS1 - 0.15, landY + 0.8, wEnd + 0.2), V(3.6, 0.6, wEnd - 0.7)]);
  return b.group(mats.solid, mats.key, 'boat-ramp');
}

// =================================================================== houses (local frame)
const WALLS = [0x5c5651, 0x676059, 0x524f4d, PAL.plaster];

function addHouse(b: Batch, h: House, detail: boolean, r: () => number): void {
  const y0 = BANK_Y;
  const y1 = y0 + h.wall;
  const cs = (h.s0 + h.s1) / 2;
  const cw = (h.w0 + h.w1) / 2;
  const ds = h.s1 - h.s0;
  const dw = h.w1 - h.w0;
  const wall = WALLS[h.tone % WALLS.length];
  const hut = h.kind === 'hut';
  if (hut) {
    // three plank walls, open toward the road (+w), posts at the open corners, bench inside
    b.box(cs, (y0 + y1) / 2, h.w0 + 0.06, ds, h.wall, 0.12, wall);
    b.box(h.s0 + 0.06, (y0 + y1) / 2, cw, 0.12, h.wall, dw, wall);
    b.box(h.s1 - 0.06, (y0 + y1) / 2, cw - dw * 0.2, 0.12, h.wall, dw * 0.6, wall);
    for (const s of [h.s0 + 0.1, cs, h.s1 - 0.1]) b.box(s, (y0 + y1) / 2, h.w1 - 0.1, 0.16, h.wall, 0.16, PAL.timber);
    b.box(cs, y0 + 0.42, h.w0 + 0.55, ds - 0.6, 0.07, 0.5, PAL.timber);
    for (const s of [h.s0 + 0.6, cs, h.s1 - 0.6]) b.box(s, y0 + 0.2, h.w0 + 0.55, 0.08, 0.4, 0.4, PAL.timberDark);
    b.box(h.s0 + 1.3, y0 + 1.3, h.w0 + 0.14, 1.5, 1.0, 0.04, PAL.shoji); // paper window in the back wall
    for (let s = h.s0 + 0.7; s < h.s0 + 2.0; s += 0.25) b.poly([V(s, y0 + 0.8, h.w0 + 0.17), V(s, y0 + 1.8, h.w0 + 0.17)]);
  } else if (h.kind === 'kura') {
    b.box(cs, y0 + 0.8, cw, ds, 1.6, dw, 0x4f4d4c);
    b.box(cs, (y0 + 1.6 + y1) / 2, cw, ds - 0.1, h.wall - 1.6, dw - 0.1, PAL.plaster);
    if (detail) {
      for (let s = h.s0 + 3; s < h.s1 - 2; s += 6) {
        for (const w of [h.w0 - 0.03, h.w1 + 0.03]) b.box(s, y0 + 3.2, w, 0.8, 0.9, 0.08, PAL.black);
      }
      b.box(h.s1 + 0.03, y0 + 1.2, cw, 0.08, 2.2, 1.7, PAL.black);
    }
  } else {
    b.box(cs, (y0 + y1) / 2, cw, ds, h.wall, dw, wall);
    if (detail) {
      // shop front toward the river: lattice bays, a doorway with an indigo curtain, a pent roof
      const f = h.s1 + 0.03;
      for (let w = h.w0 + 0.6; w + 1.7 < h.w1; w += 2.5) {
        if (r() < 0.3) {
          b.box(f, y0 + 1.0, w + 0.85, 0.05, 2.0, 1.5, PAL.black, 0, false);
          b.box(f + 0.03, y0 + 1.65, w + 0.85, 0.03, 0.7, 1.5, 0x3f5168, 0, false);
        } else {
          b.box(f, y0 + 1.25, w + 0.85, 0.05, 1.3, 1.6, PAL.shoji);
          for (let k = 1; k < 6; k += 1) b.poly([V(f + 0.03, y0 + 0.6, w + 0.05 + k * 0.27), V(f + 0.03, y0 + 1.9, w + 0.05 + k * 0.27)]);
        }
      }
      b.quad(V(h.s1, y0 + 2.6, h.w0 - 0.2), V(h.s1, y0 + 2.6, h.w1 + 0.2), V(h.s1 + 1.1, y0 + 2.25, h.w1 + 0.2), V(h.s1 + 1.1, y0 + 2.25, h.w0 - 0.2), PAL.roof, true);
    }
  }
  // gabled roof
  const over = hut ? 0.5 : 0.7;
  const ridgeAlongW = h.ridge === 'w';
  const span = ridgeAlongW ? ds : dw;
  const ry = y1 + span * (hut ? 0.22 : 0.3);
  const ey = y1 - 0.12;
  const a0 = (ridgeAlongW ? h.w0 : h.s0) - over * 0.6;
  const a1 = (ridgeAlongW ? h.w1 : h.s1) + over * 0.6;
  const c0 = (ridgeAlongW ? h.s0 : h.w0) - over;
  const c1 = (ridgeAlongW ? h.s1 : h.w1) + over;
  const cm = (c0 + c1) / 2;
  const P = (a: number, y: number, c: number): THREE.Vector3 => (ridgeAlongW ? V(c, y, a) : V(a, y, c));
  b.quad(P(a0, ey, c0), P(a1, ey, c0), P(a1, ry, cm), P(a0, ry, cm), PAL.roof, true);
  b.quad(P(a0, ry, cm), P(a1, ry, cm), P(a1, ey, c1), P(a0, ey, c1), PAL.roofDark, true);
  if (detail) for (let a = a0 + 0.6; a < a1; a += 0.6) b.poly([P(a, ey + 0.01, c0), P(a, ry + 0.01, cm), P(a, ey + 0.01, c1)]);
  b.beam(P(a0, ry + 0.05, cm), P(a1, ry + 0.05, cm), 0.24, 0.16, PAL.roofDark, detail);
  // gable ends
  const g0 = ridgeAlongW ? h.w0 : h.s0;
  const g1 = ridgeAlongW ? h.w1 : h.s1;
  const e0 = ridgeAlongW ? h.s0 : h.w0;
  const e1 = ridgeAlongW ? h.s1 : h.w1;
  const gableWall = h.kind === 'kura' ? PAL.plaster : wall;
  for (const g of [g0, g1]) b.quad(P(g, y1, e0), P(g, y1, e1), P(g, ry - 0.1, cm), P(g, ry - 0.1, cm), gableWall);
}

export function buildTown(mats: Mats): THREE.Group {
  const group = new THREE.Group();
  group.name = 'edo-town';
  const r = rng(101);
  const near = new Batch();
  for (const h of HOUSES) addHouse(near, h, true, r);

  // roofed kido gate closing the approach street
  const gs = LAND.streetEnd - 0.6;
  for (const w of [-2.9, 2.9]) near.box(gs, BANK_Y + 1.7, w, 0.3, 3.4, 0.3, PAL.timberDark);
  near.box(gs, BANK_Y + 3.2, 0, 0.26, 0.3, 6.6, PAL.timberDark);
  near.quad(V(gs - 0.9, BANK_Y + 3.5, -3.6), V(gs - 0.9, BANK_Y + 3.5, 3.6), V(gs, BANK_Y + 3.95, 3.6), V(gs, BANK_Y + 3.95, -3.6), PAL.roofDark, true);
  near.quad(V(gs, BANK_Y + 3.95, -3.6), V(gs, BANK_Y + 3.95, 3.6), V(gs + 0.9, BANK_Y + 3.5, 3.6), V(gs + 0.9, BANK_Y + 3.5, -3.6), PAL.roof, true);
  for (const w of [-1.4, 1.4]) near.box(gs, BANK_Y + 1.35, w, 0.1, 2.7, 2.7, 0x55504b);
  for (let w = -2.6; w <= 2.6; w += 0.4) near.poly([V(gs + 0.06, BANK_Y + 0.1, w), V(gs + 0.06, BANK_Y + 2.7, w)]);

  // stone lantern and stacked timber on the plaza (visual only; kept off the two walks)
  near.box(-4.2, BANK_Y + 0.5, 5.6, 0.5, 1.0, 0.5, PAL.stone);
  near.box(-4.2, BANK_Y + 1.2, 5.6, 0.7, 0.45, 0.7, PAL.shoji);
  near.box(-4.2, BANK_Y + 1.52, 5.6, 0.95, 0.16, 0.95, PAL.stoneDark);
  for (let i = 0; i < 5; i += 1) near.box(-22 - (i % 2) * 0.1, BANK_Y + 0.15 + i * 0.26, 16.5, 5.5, 0.24, 1.6 - i * 0.2, mix(PAL.raft, PAL.timber, 0.35 + (i % 2) * 0.2));
  group.add(near.group(mats.solid, mats.key, 'edo-town:near'));

  // the town beyond the walkable plaza: rows of roofs fading into the rain
  const far = new Batch();
  const row = (s1: number, depth: number, w0: number, w1: number, ridge: 's' | 'w'): void => {
    let w = w0;
    while (w < w1) {
      const width = 7 + r() * 6;
      if (Math.abs(w + width / 2) > 4.2 || s1 > -30) {
        addHouse(far, { s0: s1 - depth - r() * 2, s1, w0: w, w1: w + width, wall: 3 + r() * 1.4, ridge, tone: Math.floor(r() * 3) }, false, r);
      }
      w += width + 0.4 + r() * 0.8;
    }
  };
  for (let s = -48; s > -150; s -= 12.5) row(s, 8.5, -170, 170, 'w');
  row(-27, 9, -170, -40, 'w');
  row(-27, 9, 34, 170, 'w');
  // quay-front rows upstream and downstream of the storehouses
  row(-3, 9, -170, -40, 'w');
  row(-3, 9, 32, 170, 'w');
  row(-14.5, 9, -170, -40, 'w');
  row(-14.5, 9, 32, 170, 'w');
  // a fire watchtower over the roofs, inland
  far.box(-62, BANK_Y + 6, 26, 1.6, 12, 1.6, 0x524f4d);
  far.box(-62, BANK_Y + 12.4, 26, 2.6, 0.2, 2.6, PAL.roofDark);
  far.quad(V(-63.6, BANK_Y + 14, 24.4), V(-60.4, BANK_Y + 14, 24.4), V(-62, BANK_Y + 15, 26), V(-62, BANK_Y + 15, 26), PAL.roof);
  far.quad(V(-63.6, BANK_Y + 14, 27.6), V(-60.4, BANK_Y + 14, 27.6), V(-62, BANK_Y + 15, 26), V(-62, BANK_Y + 15, 26), PAL.roofDark);
  far.quad(V(-63.6, BANK_Y + 14, 24.4), V(-63.6, BANK_Y + 14, 27.6), V(-62, BANK_Y + 15, 26), V(-62, BANK_Y + 15, 26), PAL.roofDark);
  far.quad(V(-60.4, BANK_Y + 14, 24.4), V(-60.4, BANK_Y + 14, 27.6), V(-62, BANK_Y + 15, 26), V(-62, BANK_Y + 15, 26), PAL.roof);
  for (const ds of [-0.7, 0.7]) for (const dw of [-0.7, 0.7]) far.box(-62 + ds * 1.6, BANK_Y + 13.2, 26 + dw * 1.6, 0.14, 1.6, 0.14, 0x524f4d, 0, false);
  group.add(far.group(mats.solid, mats.key, 'edo-town:far'));
  return group;
}

/** Far bank (Atake): quay, boat sheds and the far bridgehead. Local frame. */
export function buildAtake(mats: Mats): THREE.Group {
  const b = new Batch();
  const r = rng(202);
  const L = BRIDGE_L;
  // government boat sheds: long low roofs right on the water, as hinted in the print's paler band
  let w = -300;
  while (w < 260) {
    const width = 9 + r() * 12;
    if (Math.abs(w + width / 2) > 9 + width / 2) {
      const s0 = L + 0.6 + r() * 2.5;
      const depth = 8 + r() * 5;
      const wallH = 2.2 + r() * 1.4;
      const y1 = FAR_GROUND_Y + wallH;
      const tone = mix(PAL.bankLight, PAL.bankMid, r());
      b.box(s0 + depth / 2, (FAR_GROUND_Y + y1) / 2, w + width / 2, depth, wallH, width, mix(tone, PAL.bankDark, 0.5), 0, false);
      const ry = y1 + depth * 0.26;
      const sm = s0 + depth / 2;
      b.quad(V(s0 - 0.6, y1 - 0.1, w - 0.4), V(s0 - 0.6, y1 - 0.1, w + width + 0.4), V(sm, ry, w + width + 0.4), V(sm, ry, w - 0.4), tone);
      b.quad(V(sm, ry, w - 0.4), V(sm, ry, w + width + 0.4), V(s0 + depth + 0.6, y1 - 0.1, w + width + 0.4), V(s0 + depth + 0.6, y1 - 0.1, w - 0.4), mix(tone, PAL.bankDark, 0.4));
    }
    w += width + 1 + r() * 9;
  }
  // far bridgehead: fence around the small landing, a gate-like pair of posts
  for (const ww of [-4.6, 4.6]) {
    b.beam(V(L + 0.2, BANK_Y + 0.9, ww), V(L + 7, BANK_Y + 0.9, ww), 0.08, 0.08, PAL.timberDark);
    for (let s = L + 0.2; s <= L + 7.01; s += 1.7) b.box(s, BANK_Y + 0.45, ww, 0.1, 0.9, 0.1, PAL.timberDark);
  }
  for (const ww of [-2.2, 2.2]) b.box(L + 7, BANK_Y + 1.5, ww, 0.3, 3.0, 0.3, PAL.timberDark);
  b.box(L + 7, BANK_Y + 2.8, 0, 0.26, 0.3, 5.2, PAL.timberDark);
  b.box(L + 7.05, BANK_Y + 1.3, 0, 0.1, 2.6, 4.1, 0x55504b);
  for (const ww of [-3.4, 3.4]) b.box(L + 7, BANK_Y + 1.0, ww, 0.12, 2.0, 2.2, 0x55504b);
  return b.group(mats.solid, mats.key, 'atake');
}

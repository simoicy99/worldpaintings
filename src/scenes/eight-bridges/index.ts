import * as THREE from 'three';
import { makeAtelier, type AtelierContext, type AtelierSpec } from '../../atelier';
import type { WorldFactory } from '../../world';
import { bridgeErasures, buildBridge, seen } from './bridge';
import { plant, plantBed, reedClump, type Bed, type PlantOptions } from './iris';
import { Mesher, seeded, type V3 } from './mesh';
import { gildSky } from './gold-sky';
import { dissolveOffEye, inkWood, plantMaterial, waterMaterial } from './paint';
import * as P from './plan';
import * as T from './traces';

/**
 * Ogata Kōrin, Irises at Yatsuhashi (Eight Bridges), after 1709.
 * The Metropolitan Museum of Art, 53.7.1, .2 (one screen of the pair).
 *
 * The Yatsuhashi marsh of the Ise tale: a zig-zag of single plank spans on
 * lashed pile bents crossing shallow water that is all gold leaf, with beds of
 * kakitsubata standing out of it. The painter looks down from a 2 m viewing
 * knoll (plan.ts explains the camera). The lower span runs across the view
 * 6.1–6.6 m out, turns at the elbow and rises as a single board to the upper
 * landing 9.5–10.7 m out, turns again and leaves over the top edge to the far
 * bend and a far island. A raised dike leads down from the knoll to the low
 * bank where the first span starts; behind the knoll a rear landing starts
 * three more spans (eight in all) away between sparse beds.
 *
 * Outside the frame the zig-zag goes on west from the low bank to a west bank, a
 * third ramp leads down to a low wooden landing on the right, and long banks out
 * in the marsh climb to ~1.6 m so their iris runs and reeds stand at the eye
 * height of a visitor turning on the knoll (plan.ts, BANKS).
 *
 * Seven painted iris beds are hand-traced volumes at their own depths (where
 * their stems meet the water); thousands of modelled leaves and flowers stand
 * around, behind and below them wherever the painter could not have seen them.
 * The boards, piles and ties are real geometry carrying Kōrin's ink where he saw
 * them; the deck top is the walking height (plan.deckTop).
 */

/* ------------------------------------------------------------------ painted beds */

interface PaintedBed {
  name: string;
  ring: T.Ring;
  /** forward depth of the painted plane (where its lowest painted stems meet the water) */
  depth: number;
  thickness: number;
  /** modelled plants around it */
  plants: number;
  /** extra plants in front, below the frame (beds cut by the bottom edge) */
  under?: number;
}

const BEDS: PaintedBed[] = [
  { name: 'iris-bed:left-top', ring: T.LEFT_TOP, depth: 7.6, thickness: 0.42, plants: 70, under: 26 },
  { name: 'iris-bed:front-left', ring: T.FRONT_LEFT, depth: 4.26, thickness: 0.36, plants: 55, under: 40 },
  { name: 'iris-bed:center-front', ring: T.CENTER_FRONT, depth: 5.04, thickness: 0.4, plants: 60, under: 40 },
  { name: 'iris-bed:center', ring: T.CENTER, depth: 5.8, thickness: 0.44, plants: 80, under: 30 },
  { name: 'iris-bed:center-right', ring: T.CENTER_RIGHT, depth: 6.3, thickness: 0.44, plants: 80 },
  { name: 'iris-bed:right-mid', ring: T.RIGHT_MID, depth: 7.2, thickness: 0.44, plants: 75 },
  { name: 'iris-bed:right', ring: T.RIGHT, depth: 7.8, thickness: 0.44, plants: 75 },
];

const LOOSE: Array<{ name: string; ring: T.Ring; depth: number }> = [
  { name: 'iris-blades:stray', ring: T.STRAY_BLADE_A, depth: 5.3 },
  { name: 'iris-blades:panel-seam', ring: T.SEAM_BLADES, depth: 5.75 },
  { name: 'iris-blades:low-left', ring: T.LOW_BLADE, depth: 4.3 },
];

/* ------------------------------------------------------------------ off-frame beds (studies) */

const TALL: PlantOptions = { height: [0.85, 1.35], leaves: [5, 9], flower: 0.72, droop: 0.14, head: 1.25 };
const LOW: PlantOptions = { height: [0.6, 1.05], leaves: [4, 7], flower: 0.58, droop: 0.18, head: 1.15 };

const STUDY_BEDS: Bed[] = [
  // left: thick near the posts of the first span and the low bank
  { c: [-4.75, -7.4], r: [0.55, 1.0], plants: 34, o: TALL },
  { c: [-3.35, -7.65], r: [0.42, 0.38], plants: 16, o: TALL },
  { c: [-3.3, -5.25], r: [0.45, 0.55], plants: 18, o: TALL },
  { c: [-4.95, -5.3], r: [0.5, 0.7], plants: 20, o: TALL },
  { c: [-5.4, -3.3], r: [0.6, 1.1], plants: 26, o: TALL },
  { c: [-6.4, -10.0], r: [1.5, 2.2], plants: 70, o: TALL },
  { c: [-4.4, -9.3], r: [0.7, 0.6], plants: 22, o: TALL },
  { c: [-2.0, -3.4], r: [0.5, 0.6], plants: 18, o: LOW },
  // right: the marsh beside the far bend, the low angular bank
  { c: [5.2, -4.2], r: [1.3, 1.7], rot: 0.4, plants: 60, o: TALL },
  { c: [6.3, -7.6], r: [1.1, 1.9], rot: -0.3, plants: 60, o: TALL },
  { c: [4.3, -10.2], r: [0.9, 1.0], plants: 30, o: TALL },
  { c: [3.5, -1.4], r: [0.8, 0.6], plants: 24, o: TALL },
  { c: [7.6, -2.2], r: [0.8, 1.0], plants: 26, o: TALL },
  { c: [2.7, -1.9], r: [0.45, 0.4], plants: 12, o: LOW },
  { c: [3.6, -6.8], r: [0.6, 0.9], plants: 22, o: TALL },
  // beyond the top of the frame: the far bend and the far island
  { c: [6.4, -16.9], r: [0.9, 0.6], plants: 26, o: TALL },
  { c: [4.0, -17.4], r: [0.8, 0.45], plants: 20, o: TALL },
  { c: [1.2, -17.0], r: [0.7, 0.6], plants: 20, o: TALL },
  { c: [-1.8, -17.2], r: [1.2, 0.8], plants: 34, o: TALL },
  { c: [-4.6, -14.6], r: [1.0, 1.2], plants: 32, o: TALL },
  { c: [8.6, -12.8], r: [1.0, 1.3], plants: 32, o: TALL },
  { c: [7.4, -15.0], r: [0.5, 0.6], plants: 14, o: TALL },
  // behind: sparse clumps along the first plain span
  { c: [1.9, 4.4], r: [0.6, 0.5], plants: 14, o: LOW },
  { c: [-3.5, 8.6], r: [0.8, 0.6], plants: 18, o: TALL },
  { c: [0.6, 8.3], r: [0.5, 0.7], plants: 14, o: TALL },
  { c: [-2.7, 12.6], r: [0.7, 0.9], plants: 18, o: TALL },
  { c: [4.0, 9.6], r: [0.6, 0.5], plants: 12, o: LOW },
  { c: [0.2, 14.2], r: [0.6, 0.5], plants: 12, o: TALL },
  { c: [3.2, 17.0], r: [0.8, 0.5], plants: 16, o: TALL },
  { c: [-4.6, 4.2], r: [0.8, 0.9], plants: 18, o: TALL },
  { c: [-2.25, 6.7], r: [0.35, 0.45], plants: 9, o: TALL },
  { c: [-0.35, 7.0], r: [0.3, 0.4], plants: 8, o: LOW },
  { c: [4.6, 13.4], r: [0.7, 0.8], plants: 14, o: TALL },
];

/* ------------------------------------------------------------------ helpers */

function inRing(ring: [number, number][], u: number, v: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[j];
    if (y1 > v !== y2 > v && u < x1 + ((v - y1) * (x2 - x1)) / (y2 - y1)) c = !c;
  }
  return c;
}

function bbox(ring: [number, number][]): [number, number, number, number] {
  let u0 = 1;
  let v0 = 1;
  let u1 = 0;
  let v1 = 0;
  for (const [u, v] of ring) {
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  return [u0, v0, u1, v1];
}

/** which span's boards a point lies on */
function spanAt(x: number, z: number): string {
  for (const s of P.SPANS) if (P.inQuad(s.quad, x, z)) return s.id;
  return 'A';
}

/* ------------------------------------------------------------------ build */

function build(a: AtelierContext): void {
  /* the zig-zag: boards, stringers, piles, ties, sills */
  for (const e of bridgeErasures()) a.erase(e, 6);
  const bridge = buildBridge(a);

  /* painted beds as volumes */
  const reliefs: Record<string, THREE.Group> = {};
  for (const b of BEDS) {
    reliefs[b.name] = a.relief({ name: b.name, outline: b.ring, depth: b.depth, thickness: b.thickness, color: '#246f4a', shape: 'foliage', relief: 0.45, base: false });
    dissolveOffEye(reliefs[b.name]);
  }
  for (const l of LOOSE) dissolveOffEye(a.relief({ name: l.name, outline: l.ring, depth: l.depth, thickness: 0.07, color: '#23744a', shape: 'foliage', base: false }));
  for (const s of T.SPECKS) a.erase(s, 5);

  /* what the painter cannot see: outside his frame, behind painted beds, or under the painted deck */
  const band = bridgeErasures()[0];
  const covers = [...BEDS.map((b) => ({ ring: b.ring, depth: b.depth })), ...LOOSE.map((l) => ({ ring: l.ring, depth: l.depth }))];
  const ok = (p: V3): boolean => {
    const q = P.project(p[0], p[1], p[2]);
    if (!q) return true;
    const [u, v] = q;
    if (u < -0.004 || u > 1.004 || v < -0.004 || v > 1.004) return true;
    if (p[1] < -0.015) return true; // under the water: the depth mask hides it from everyone
    const depth = -p[2];
    for (const c of covers) if (depth >= c.depth + 0.03 && inRing(c.ring, u, v)) return true;
    if (inRing(band, u, v)) {
      const d = -P.onPlane(u * P.W, v * P.H, P.DECK)[1];
      if (depth > d + 0.06) return true;
    }
    return false;
  };
  const nearPile = (x: number, z: number) => bridge.piles.some(([px, pz]) => Math.hypot(px - x, pz - z) < 0.11);
  const free = (x: number, z: number) => !P.walkable(x, z) && !P.SPANS.some((s) => P.inQuad(s.quad, x, z, -0.12)) && !nearPile(x, z);
  // the opaque gold hides everything under the surface, so a fan's measured height starts at the water, not the bed
  const root = (x: number, z: number) => Math.max(P.land(x, z), -0.04);

  /* modelled irises: around the painted beds, then the studies' beds */
  const leaves = new Mesher();
  const rnd = seeded(1709);
  let nLeaves = 0;
  let nFlowers = 0;
  let nPlants = 0;
  const tally = (r: { leaves: number; flowers: number; plants: number }) => {
    nLeaves += r.leaves;
    nFlowers += r.flowers;
    nPlants += r.plants;
  };
  for (const b of BEDS) {
    const [u0, v0, u1, v1] = bbox(b.ring);
    const left = P.atDepth(u0 * P.W, ((v0 + v1) / 2) * P.H, b.depth);
    const right = P.atDepth(u1 * P.W, ((v0 + v1) / 2) * P.H, b.depth);
    const topY = P.atDepth(((u0 + u1) / 2) * P.W, v0 * P.H, b.depth)[1];
    const g = P.land((left[0] + right[0]) / 2, -b.depth);
    const tall = Math.max(0.6, topY - Math.max(0, g));
    const extend = (u0 < 0.01 ? 0.45 : 0) + (u1 > 0.99 ? 0.45 : 0);
    const cx = (left[0] + right[0]) / 2 + (u0 < 0.01 ? -0.22 : 0) + (u1 > 0.99 ? 0.22 : 0);
    const rx = Math.abs(right[0] - left[0]) / 2 + extend * 0.5 + 0.12;
    const o: PlantOptions = { height: [tall * 0.55, tall * 1.02], leaves: [4, 8], flower: 0.55, droop: 0.12, head: 1.25 };
    // behind the painted plane, filling the bed's depth
    tally(plantBed(leaves, { c: [cx, -(b.depth + 0.5)], r: [rx, 0.48], plants: b.plants, o }, root, free, rnd, ok));
    // the bed's own front rank, standing just behind the painted plane where the dissolved relief was:
    // blades as tall as the painted outline allows, crowned with the bed's blooms
    const hug: PlantOptions = { height: [tall * 0.45, tall * 1.05], leaves: [5, 8], flower: 0.75, droop: 0.12, head: 1.3 };
    tally(plantBed(leaves, { c: [cx, -(b.depth + 0.16)], r: [rx, 0.13], plants: Math.round(b.plants * 1.1), o: hug }, root, free, rnd, ok));
    if (b.under) {
      // under the frame's bottom edge or behind the deck: the stems and lower leaves of the same bed
      const low: PlantOptions = { height: [0.35, tall * 0.8], leaves: [4, 7], flower: 0.25, droop: 0.2, head: 1.2 };
      tally(plantBed(leaves, { c: [cx, -(b.depth - 0.15)], r: [rx, 0.4], plants: b.under, o: low }, root, free, rnd, ok));
    }
  }
  // the stray painted blades, modelled where they stood (they keep to their painted outlines from the eye)
  for (const l of LOOSE) {
    const [u0, v0, u1, v1] = bbox(l.ring);
    const c = P.atDepth(((u0 + u1) / 2) * P.W, ((v0 + v1) / 2) * P.H, l.depth + 0.08);
    const topY = P.atDepth(((u0 + u1) / 2) * P.W, v0 * P.H, l.depth)[1];
    const tall = Math.max(0.4, topY - Math.max(0, P.land(c[0], c[2])));
    tally(plantBed(leaves, { c: [c[0], c[2]], r: [0.12, 0.06], plants: 6, o: { height: [tall * 0.6, tall], leaves: [3, 5], flower: 0, droop: 0.1 } }, root, free, rnd, ok));
  }
  for (const bed of STUDY_BEDS) tally(plantBed(leaves, bed, root, free, rnd, ok));
  // the screens' field runs on past every edge: clumps scattered over the gold, thinning outward
  const sr = seeded(4401);
  let scattered = 0;
  for (let i = 0; i < 400 && scattered < 46; i++) {
    const ang = sr() * Math.PI * 2;
    const dist = 7.5 + Math.pow(sr(), 0.8) * 12;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const q = P.project(x, 0.6, z);
    if (q && q[0] > -0.15 && q[0] < 1.15 && q[1] > -0.3 && q[1] < 1.1) continue; // the painted field stands there
    if (STUDY_BEDS.some((b) => Math.hypot(b.c[0] - x, b.c[1] - z) < 2.6)) continue;
    if (P.walkable(x, z) || P.SPANS.some((s) => P.inQuad(s.quad, x, z, -1.2))) continue;
    const big = sr() < 0.4;
    const rx = (big ? 0.8 : 0.35) + sr() * 0.5;
    tally(plantBed(leaves, { c: [x, z], r: [rx, rx * (0.6 + sr() * 0.6)], rot: sr() * 3, plants: Math.round(rx * (big ? 28 : 22)), o: sr() < 0.7 ? TALL : LOW }, root, free, rnd, ok));
    scattered++;
  }

  /* the banks out in the marsh: beds along both shoulders, reeds on the far side, a few beds beside the boards */
  const br = seeded(1716);
  // everything planted for the turned views also keeps a clear margin outside the painter's frame
  const clear = (p: V3): boolean => {
    const q = P.project(p[0], p[1], p[2]);
    if (q && q[0] > -0.03 && q[0] < 1.03 && q[1] > -0.03 && q[1] < 1.03 && p[1] > -0.015) return false;
    return ok(p);
  };
  const reeds = new Mesher();
  let nCulms = 0;
  const bankBeds = (b: P.Bank): void => {
    let along = 0;
    const phase = b.line[0][0] * 1.7 + b.line[0][1];
    for (let i = 0; i + 1 < b.line.length; i++) {
      const [ax, az, ah] = b.line[i];
      const [bx, bz, bh] = b.line[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      const tx = (bx - ax) / L;
      const tz = (bz - az) / L;
      // the side away from the painter is the bank's back
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      const back = Math.sign(-tz * mx + tx * mz) || 1;
      for (let s = 0.4; s < L; s += 1.05 + br() * 0.7) {
        const cx = ax + tx * s;
        const cz = az + tz * s;
        const h = ah + ((bh - ah) * s) / L;
        if (h < 0.55 && b.walk > 0) continue; // where the boards come ashore the bank stays open
        // Kōrin's rhythm: runs of beds with open gold between them, not a hedge
        const run = Math.sin((along + s) * 0.62 + phase) + 0.55 * Math.sin((along + s) * 1.45 + phase * 0.3);
        if (run < -0.8) continue;
        const thin = run < -0.25;
        for (const side of [back, -back]) {
          if (thin && br() < 0.5) continue;
          if (br() < (side === back ? 0.12 : 0.3)) continue;
          const r0 = 0.45 + br() * (side === back ? 0.8 : 0.55);
          const off = (b.walk > 0 ? b.walk + 0.3 : 0.1) + r0 * 0.6 + br() * 0.5;
          const grand = br() < 0.45;
          const o: PlantOptions = grand ? { height: [1.0, 1.5], leaves: [6, 10], flower: 0.62, droop: 0.12, head: 1.35 } : br() < 0.6 ? TALL : LOW;
          const bed: Bed = { c: [cx - tz * off * side, cz + tx * off * side], r: [r0, r0 * (0.55 + br() * 0.45)], rot: Math.atan2(tz, tx), plants: Math.round(r0 * r0 * 26 + 6), o };
          tally(plantBed(leaves, bed, root, free, rnd, clear));
        }
        // reeds along the back of the crest, a little further out, in stands rather than a fringe
        if (run > 0.05 && br() < 0.6) {
          const off = b.half * (b.walk > 0 ? 1.0 : 0.6) + br() * 0.6;
          const x = cx - tz * off * back;
          const z = cz + tx * off * back;
          if (free(x, z)) nCulms += reedClump(reeds, [x, root(x, z), z], 0.35 + br() * 0.45, 9 + Math.floor(br() * 14), [1.8, 2.8], br, clear);
        }
      }
      along += L;
    }
  };
  for (const b of P.BANKS) bankBeds(b);
  // a few big beds and reed stands placed by hand where the bank crests face the knoll squarely
  const GRAND: PlantOptions = { height: [1.0, 1.5], leaves: [6, 10], flower: 0.62, droop: 0.12, head: 1.35 };
  const ANCHORS: Array<{ bed: Bed; reeds?: [number, number] }> = [
    { bed: { c: [-15.4, 0.9], r: [0.9, 1.5], rot: 0.2, plants: 34, o: GRAND } },
    { bed: { c: [-18.9, 3.6], r: [0.8, 1.7], rot: 0.2, plants: 34, o: TALL }, reeds: [-19.3, 1.6] },
    { bed: { c: [-15.2, 5.4], r: [0.7, 1.0], plants: 18, o: LOW } },
    { bed: { c: [-2.8, 18.6], r: [1.6, 0.7], rot: 0.25, plants: 30, o: GRAND } },
    { bed: { c: [0.8, 21.8], r: [1.4, 0.8], rot: -0.3, plants: 30, o: TALL }, reeds: [-1.4, 22.2] },
    { bed: { c: [-12.6, -14.2], r: [1.3, 0.8], rot: -0.4, plants: 26, o: GRAND }, reeds: [-13.6, -14.2] },
  ];
  for (const { bed, reeds: rd } of ANCHORS) {
    tally(plantBed(leaves, bed, root, free, rnd, clear));
    if (rd && free(rd[0], rd[1])) nCulms += reedClump(reeds, [rd[0], root(rd[0], rd[1]), rd[1]], 0.6, 20, [1.9, 2.8], br, clear);
  }
  // beside the boards: irises thick by the posts of the west spans and the back spans, and around the east landing
  for (const s of P.SPANS.filter((q) => ['F', 'G', 'H', 'L1', 'L2', 'L3', 'R'].includes(q.id))) {
    const [a, b] = s.axis;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tx = (b[0] - a[0]) / L;
    const tz = (b[1] - a[1]) / L;
    const w = Math.hypot(s.quad[0][0] - s.quad[3][0], s.quad[0][1] - s.quad[3][1]);
    // the west spans keep their boards in view from the knoll and the dike: low clumps on the far side only
    const west = s.id.startsWith('L');
    const mx = (a[0] + b[0]) / 2;
    const mz = (a[1] + b[1]) / 2;
    const away = Math.sign(-tz * mx + tx * mz) || 1;
    for (let t = 0.12; t < 0.95; t += 0.24 + br() * 0.16) {
      for (const side of west ? [away] : [1, -1]) {
        if (br() < (west ? 0.4 : 0.25)) continue;
        const r0 = 0.4 + br() * 0.5;
        const off = w / 2 + 0.25 + r0 * 0.7 + br() * 0.4;
        const c: [number, number] = [a[0] + tx * L * t - tz * off * side, a[1] + tz * L * t + tx * off * side];
        tally(plantBed(leaves, { c, r: [r0 * 1.3, r0 * 0.8], rot: Math.atan2(tz, tx), plants: Math.round(r0 * 40 + 6), o: west || br() > 0.7 ? LOW : TALL }, root, free, rnd, clear));
      }
    }
  }
  // reeds where the knoll and the ramps meet the water, to the sides and behind (never in the painter's frame)
  const KNOLL_REEDS: Array<[number, number, number]> = [
    [-3.1, 1.6, 0.5],
    [-2.6, 3.4, 0.45],
    [3.2, 1.9, 0.55],
    [2.2, 3.9, 0.4],
    [1.9, 5.6, 0.45],
    [-3.4, 5.2, 0.5],
    [-5.6, -1.6, 0.55],
    [5.4, -0.2, 0.5],
    [-12.6, -7.4, 0.5],
    [-9.4, -4.2, 0.45],
    [-6.8, -6.1, 0.4],
    [7.6, -3.9, 0.5],
    [3.9, 7.4, 0.45],
  ];
  for (const [x, z, r] of KNOLL_REEDS) if (free(x, z)) nCulms += reedClump(reeds, [x, root(x, z), z], r, 12 + Math.floor(br() * 10), [1.7, 2.6], br, clear);

  /* grass on the knoll's flanks and the dikes' shoulders */
  const grass = new Mesher();
  const gr = seeded(52);
  const tuft: PlantOptions = { height: [0.16, 0.38], leaves: [7, 12], flower: 0, droop: 0.3, width: 0.28 };
  let nTufts = 0;
  for (let i = 0; i < 900 && nTufts < 260; i++) {
    const x = -6 + gr() * 10;
    const z = -8 + gr() * 15;
    const h = P.land(x, z);
    if (h < 0.05) continue;
    const onWalk = P.walkable(x, z);
    if (onWalk && gr() < 0.75) continue;
    if (P.SPANS.some((s) => P.inQuad(s.quad, x, z, -0.1))) continue;
    if (Math.hypot(x, z) < 0.6) continue; // the painter's own spot stays bare
    const r = plant(grass, [x, h - 0.01, z], tuft, gr, ok);
    if (r.leaves) nTufts++;
  }
  // and on the banks' crests and shoulders, thinner on the walked sward
  for (const b of P.BANKS) {
    for (let i = 0; i + 1 < b.line.length; i++) {
      const [ax, az] = b.line[i];
      const [bx, bz] = b.line[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      for (let k = 0; k < L * 9; k++) {
        const t = gr();
        const off = (gr() * 2 - 1) * (b.half + 0.6);
        const x = ax + (bx - ax) * t - ((bz - az) / L) * off;
        const z = az + (bz - az) * t + ((bx - ax) / L) * off;
        const h = P.land(x, z);
        if (h < 0.05) continue;
        if (P.walkable(x, z) && gr() < 0.6) continue;
        if (P.SPANS.some((s) => P.inQuad(s.quad, x, z, -0.1))) continue;
        if (plant(grass, [x, h - 0.01, z], tuft, gr, clear).leaves) nTufts++;
      }
    }
  }
  // and on the right ramp's shoulders
  for (let i = 0; i < 160; i++) {
    const t = gr();
    const [ax, az] = P.RIGHT_DIKE[0];
    const [bx, bz] = P.RIGHT_DIKE[P.RIGHT_DIKE.length - 1];
    const x = ax + (bx - ax) * t + (gr() - 0.5) * 2.4;
    const z = az + (bz - az) * t + (gr() - 0.5) * 2.4;
    const h = P.land(x, z);
    if (h < 0.05 || (P.walkable(x, z) && gr() < 0.75) || Math.hypot(x, z) < 1.2) continue;
    if (plant(grass, [x, h - 0.01, z], tuft, gr, clear).leaves) nTufts++;
  }

  const flora = new THREE.Mesh(leaves.build(), plantMaterial(a));
  flora.name = `kakitsubata:${nPlants}-plants-${nLeaves}-leaves-${nFlowers}-flowers`;
  flora.castShadow = true;
  flora.receiveShadow = true;
  a.scene.add(flora);
  const grassMesh = new THREE.Mesh(grass.build(), plantMaterial(a, 0.4));
  grassMesh.name = `bank-grass:${nTufts}-tufts`;
  grassMesh.receiveShadow = true;
  a.scene.add(grassMesh);
  const reedMesh = new THREE.Mesh(reeds.build(), plantMaterial(a));
  reedMesh.name = `reeds:${nCulms}-culms`;
  reedMesh.castShadow = true;
  reedMesh.receiveShadow = true;
  a.scene.add(reedMesh);

  /* banks: walking tracks, a retaining row of stakes at the low bank and landings, stones */
  a.path('track:knoll-to-low-bank', P.FRONT_DIKE.map(([x, z]) => [x, z] as [number, number]).concat([[-3.7, -6.45]]), 0.62, '#a3864d');
  a.path('track:knoll-to-rear-landing', [[0.15, 1.0] as [number, number], ...P.REAR_DIKE.map(([x, z]) => [x, z] as [number, number]), [-1.3, 6.1]], 0.58, '#a3864d');
  a.path('track:knoll-top', [[-0.7, -0.35], [0, 0.1], [0.5, 0.9], [0.15, 1.0]], 0.7, '#ad9157');
  a.path('track:knoll-to-east-landing', [[0.6, 0.2] as [number, number], ...P.RIGHT_DIKE.map(([x, z]) => [x, z] as [number, number])], 0.58, '#a3864d');
  for (const b of P.BANKS.filter((q) => q.walk > 0)) a.path(`track:${b.id}`, b.line.map(([x, z]) => [x, z] as [number, number]), b.walk * 1.5, '#a3864d');
  banks(a);

  /*
   * Kōrin's water is opaque gold: a depth-only sheet at the surface, drawn after
   * the terrain and the painted beds but before every modelled pile, stake and
   * leaf, so their submerged parts never show (from the painter's eye or anywhere).
   */
  const R = 36;
  const mask = new THREE.Mesh(new THREE.CircleGeometry(R, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ colorWrite: false }));
  mask.name = 'water-surface:depth-mask';
  mask.renderOrder = 1;
  a.scene.add(mask);
  for (const o of [flora, grassMesh, reedMesh]) o.renderOrder = 2;
  a.scene.traverse((o) => {
    if (o.name.startsWith('yatsuhashi:') || o.name.startsWith('span-') || o.name === 'bank-stakes') o.renderOrder = 2;
  });

  /* the water over the gold */
  const film = new THREE.Mesh(new THREE.CircleGeometry(R, 96).rotateX(-Math.PI / 2), waterMaterial(a, R));
  film.name = 'water-film';
  film.position.y = 0.0;
  film.renderOrder = 3;
  a.scene.add(film);

  /* landmarks on the objects themselves */
  const elbow = P.onPlane(261, 496, P.DECK);
  a.mark('elbow', bridge.spans[spanAt(elbow[0], elbow[1])], new THREE.Vector3(elbow[0], P.DECK, elbow[1]));
  const turn = P.onPlane(574, 148, P.DECK);
  a.mark('upper-turn', bridge.spans[spanAt(turn[0], turn[1])], new THREE.Vector3(turn[0], P.DECK, turn[1]));
  a.mark('iris-left', reliefs['iris-bed:left-top'], a.pixel(0.096429, 0.261719, 7.6));
  a.mark('iris-mid', reliefs['iris-bed:center'], a.pixel(0.497619, 0.333333, 5.8));
  a.mark('iris-right', reliefs['iris-bed:right'], a.pixel(0.907738, 0.091146, 7.8));
}

/** stakes retaining the low bank and the landings where the boards come ashore; a few stones on the knoll */
function banks(a: AtelierContext): void {
  const m = new Mesher();
  const rnd = seeded(31);
  const stake = new THREE.Color('#5a4936');
  for (const isle of P.ISLES.filter((s) => s.walk)) {
    const steps = Math.round((Math.PI * 2 * Math.max(isle.r[0], isle.r[1])) / 0.2);
    for (let i = 0; i < steps; i++) {
      // the revetment comes and goes: short runs of stakes where the bank is cut, gaps where reeds hold it
      if (Math.sin(i * 0.7 + isle.c[0] * 3.1) < 0.2) continue;
      const t = (i / steps) * Math.PI * 2;
      const x = isle.c[0] + Math.cos(t) * isle.r[0] * 0.97;
      const z = isle.c[1] + Math.sin(t) * isle.r[1] * 0.97;
      if (P.SPANS.some((s) => P.inQuad(s.quad, x, z, -0.08))) continue; // the boards come ashore here
      if ([...P.DIKES, ...P.BANKS.map((b) => b.line)].some((l) => P.dike(l, x, z).d < 0.75)) continue; // the track comes down here
      const top = Math.max(P.land(x, z), 0) + 0.02 + rnd() * 0.05;
      const r = 0.03 + rnd() * 0.012;
      if (seen([x, top, z], [x, P.BED, z])) continue;
      m.tube(
        [
          [x, P.BED - 0.05, z],
          [x + (rnd() - 0.5) * 0.02, top, z],
        ],
        r,
        stake.clone().multiplyScalar(0.85 + rnd() * 0.3),
        7,
        false,
        true,
      );
    }
  }
  const mat = inkWood(a, { paint: 0, grain: 0.3 });
  const mesh = new THREE.Mesh(m.build(), mat);
  mesh.name = 'bank-stakes';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  a.scene.add(mesh);

  // stones on the knoll top and where the dike meets the low bank
  const stones: Array<[number, number, number]> = [
    [0.95, 1.3, 0.22],
    [-0.9, 1.25, 0.18],
    [1.35, -0.2, 0.2],
    [-3.15, -5.9, 0.16],
    [-4.6, -6.0, 0.2],
    [-1.75, 5.4, 0.17],
  ];
  for (const [x, z, r] of stones) {
    const y = P.land(x, z);
    if (seen([x, y + r * 0.5, z])) continue;
    a.ellipsoid('bank-stone', [x, y + r * 0.18, z], [r * 1.3, r * 0.55, r], '#857a66');
  }
}

/* ------------------------------------------------------------------ spec */

/** the atelier lays its terrain from the banks alone: the planks are drawn as boards, not ground */
const spec: AtelierSpec = {
  id: 'eight-bridges',
  eye: P.EYE,
  fov: P.FOV,
  pitch: P.PITCH,
  kind: 'outdoor',
  sky: ['#c49a58', '#d9b373', '#cfa86a'],
  floor: ['#cfa565', '#9d7a44'],
  horizon: 0,
  range: P.RANGE,
  depth: 160,
  height: P.land,
  bounded: (x, z) => P.walkable(x, z),
  cast: [-0.45, 0.85, 0.32],
  build,
};

const atelier = makeAtelier(spec);

/**
 * The terrain is the knoll, dikes, banks and the gold bed only. The world each
 * call returns answers groundY with the walking surface instead — the same
 * deckTop() the boards were cut to — so walking feet and drawn boards share one
 * surface. Nothing is shared between calls, so overlapping loads cannot change
 * each other's ground.
 */
export const createWorld: WorldFactory = async (scene) => {
  const world = await atelier(scene);
  await gildSky(scene);
  return { ...world, groundY: (x: number, z: number) => P.walkHeight(x, z) };
};

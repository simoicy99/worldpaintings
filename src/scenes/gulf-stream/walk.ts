import type * as THREE from 'three';
import { RAFT_Y, sea } from './calib';
import { deckAt, type DeckGrid } from './boat';

/**
 * Walkable footing: the broad swell crest the painter rides, a rail-less ridge of that crest bending
 * out of the frame to the right, a heaped boil against the starboard quarter, a lower crest along the
 * hidden starboard side, the surge up the hull to the far rail, the broken water spilling over it, and
 * the sloop's foredeck. The water itself is drawn in swash.ts from these same places and heights
 * (names keep the original plan's labels). No other point of the sea is walkable.
 */

export type P3 = [number, number, number];

export interface Corridor {
  name: string;
  /** x, z, top height */
  pts: P3[];
  /** half of the clear walking width */
  half: number;
  /** a plank landing on another surface (the deck): square ends, nothing past its points */
  lands?: boolean;
}

export const RAFT = { x0: -1.3, x1: 1.35, z0: -1.25, z1: 1.3 };
export const PAD = { x: 2.85, z: -8.35, r: 0.85, y: 0.5 };

/** stair top height and the deck landing are refined once the hull is built (warped rail and deck) */
export const CORRIDORS: Corridor[] = [
  { name: 'spar bridge', pts: [[0.9, -1.0, RAFT_Y], [3.3, -3.1, 0.95], [4.2, -6.2, 0.64], [PAD.x, PAD.z, PAD.y]], half: 0.6 },
  { name: 'starboard outrigger', pts: [[PAD.x, PAD.z, PAD.y], [2.22, -9.18, 0.44], [1.78, -10.04, 0.4], [1.22, -10.87, 0.36]], half: 0.55 },
  { name: 'boarding ladder', pts: [[1.22, -10.87, 0.36], [-0.93, -12.06, 1.06]], half: 0.5 },
  { name: 'over the rail', pts: [[-0.93, -12.06, 1.06], [-1.3, -11.8, 1.08], [-1.56, -11.53, 0.74]], half: 0.5, lands: true },
];

export const state: { grid: DeckGrid | null } = { grid: null };

function onCorridor(c: Corridor, x: number, z: number): { y: number; d: number } | null {
  let best: { y: number; d: number } | null = null;
  for (let i = 0; i + 1 < c.pts.length; i++) {
    const [ax, az, ay] = c.pts[i];
    const [bx, bz, by] = c.pts[i + 1];
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez || 1e-9;
    const raw = ((x - ax) * ex + (z - az) * ez) / l2;
    // a plank has square ends (no rounded caps spilling past the rail or the landing)
    if (c.lands && (raw < 0 || raw > 1)) continue;
    const t = Math.max(0, Math.min(1, raw));
    const d = Math.hypot(ax + ex * t - x, az + ez * t - z);
    if (d <= c.half && (!best || d < best.d)) best = { y: ay + (by - ay) * t, d };
  }
  return best;
}

function inRaft(x: number, z: number): boolean {
  return x >= RAFT.x0 && x <= RAFT.x1 && z >= RAFT.z0 && z <= RAFT.z1;
}

/** walk surface (null over open water) */
export function walkHeight(x: number, z: number): number | null {
  if (inRaft(x, z)) return RAFT_Y;
  if (Math.hypot(x - PAD.x, z - PAD.z) <= PAD.r) return PAD.y;
  let best: { y: number; d: number } | null = null;
  let plank: number | null = null;
  for (const c of CORRIDORS) {
    const h = onCorridor(c, x, z);
    if (h && c.lands) plank = h.y;
    if (h && (!best || h.d < best.d)) best = h;
  }
  const dk = deckAt(state.grid, x, z);
  const deck = dk && dk.walk ? dk.y - 0.025 : null;
  // the boarding plank lies on the rail and on the deck: where both are underfoot, the plank is on top
  if (deck !== null) return plank !== null ? Math.max(deck, plank) : deck;
  return best ? best.y : null;
}

export function height(x: number, z: number): number {
  const w = walkHeight(x, z);
  return w ?? sea(x, z);
}

export function bounded(x: number, z: number): boolean {
  return walkHeight(x, z) !== null;
}

/** after the hull exists: the ladder meets the real rail, the last step lands on the real deck */
export function settleBoarding(top: THREE.Vector3, rail: THREE.Vector3, landing: THREE.Vector3): void {
  const ladder = CORRIDORS[2];
  const over = CORRIDORS[3];
  ladder.pts[1] = [top.x, top.z, top.y];
  over.pts[0] = [top.x, top.z, top.y];
  over.pts[1] = [rail.x, rail.z, rail.y + 0.04];
  over.pts[2] = [landing.x, landing.z, landing.y];
}

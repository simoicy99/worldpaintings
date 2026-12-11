import { clamp01, s01 } from './tools';

export const EYE = 1.75;
export const FOV = 45;
export const PITCH = 12.3;
export const HORIZON = 0.765;
/** level of the stream surface; the bed lies 0.25 m below it */
export const WATER = -0.1;
const BED = 0.35;

/** Stream centreline (x, z, half width): across the front, round the right side, away behind. */
export const STREAM: [number, number, number][] = [
  [-3.4, -19.9, 0.6], [-1.4, -19.75, 2.3], [1, -19.7, 3.0], [5, -19.7, 3.0], [9, -19.0, 3.0], [12.5, -16.2, 2.6],
  [14.4, -11.5, 2.3], [14.6, -5, 2.2], [13.8, 1, 2.2], [13.2, 8, 2.2], [14.5, 16, 2.2], [17, 26, 2.4], [19, 36, 2.4],
];

/** Distance to the stream centreline and the local half width. */
export function streamAt(x: number, z: number): { d: number; w: number } {
  let best = Infinity;
  let w = 1;
  for (let i = 0; i + 1 < STREAM.length; i++) {
    const [ax, az, aw] = STREAM[i];
    const [bx, bz, bw] = STREAM[i + 1];
    const ex = bx - ax;
    const ez = bz - az;
    const t = clamp01(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez));
    const d = Math.hypot(ax + ex * t - x, az + ez * t - z);
    if (d < best) {
      best = d;
      w = aw + (bw - aw) * t;
    }
  }
  return { d: best, w };
}

/** Natural ground: far meadow rising to the close, wooded bank on the left, stream bed. */
export function land(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let h = r < 246 ? 1.4 * s01((r - 35) / 211) : EYE - 0.001423 * r;
  h += 1.0 * s01((-x - 3.5) / 6) * s01((-z - 12) / 14);
  const st = streamAt(x, z);
  h -= BED * (1 - s01((st.d - 0.5 * st.w) / (0.75 * st.w)));
  return h;
}

/* ----- footbridge over the side reach: deck along X at z = BRIDGE_Z ----- */
export const BRIDGE_Z = -5;
export const BRIDGE_X0 = 11.2;
export const BRIDGE_X1 = 18.0;
export const BRIDGE_HALF = 0.75;
export const DECK_Y = 0.5;
export const RAMP = 1.3;

export function deckY(x: number): number {
  return DECK_Y * Math.min(1, (x - BRIDGE_X0) / RAMP, (BRIDGE_X1 - x) / RAMP);
}

export function onBridge(x: number, z: number): boolean {
  return x >= BRIDGE_X0 && x <= BRIDGE_X1 && Math.abs(z - BRIDGE_Z) <= BRIDGE_HALF;
}

/** True while the atelier lays its terrain: the timber deck is then left out of the ground. */
export const shaping = { on: false };

export function height(x: number, z: number): number {
  const g = land(x, z);
  if (!shaping.on && onBridge(x, z)) return Math.max(g, deckY(x));
  return g;
}

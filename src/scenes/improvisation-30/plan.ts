import { inPoly, type P2 } from './forms';

/**
 * Ground plan, metres: +X right, -Z ahead, painter at the origin on y = 0.
 *
 * The terrain is a shallow turquoise basin 4-7 m ahead (the white burst's
 * ochre foot and the lowest wheel stroke rest in it), rising toward the
 * citadel hill (about 1.5 m at 22 m), and dropping to a lower lilac plane
 * behind the painter. Raised strata (decks) are walkable bodies of their own:
 * the bastion left of the canvas with two tiers and two flights of six steps,
 * two low yellow terraces on the right, the lilac stratum behind.
 */

const smooth01 = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function terrain(x: number, z: number): number {
  const bx = (x - 0.7) / 2.9;
  const bz = (z + 5.4) / 2.3;
  const r2 = bx * bx + bz * bz;
  const basin = r2 < 1 ? -0.42 * (1 - r2) * (1 - r2) : 0;
  const rise = 1.6 * smooth01((-z - 8) / 16);
  const back = -0.3 * smooth01((z - 2) / 6);
  const swell = 0.07 * Math.sin(x * 0.61 + z * 0.27) * Math.sin(z * 0.43 - x * 0.19);
  return basin + rise + back + swell;
}

export interface Deck {
  name: string;
  poly: P2[];
  top: number;
}

/** Bastion tiers. The upper tier's right edge runs nearly along the painter's ray, so its side stays edge-on from the eye. */
export const TIER1: P2[] = [
  [-12.0, -8.6],
  [-5.0, -8.6],
  [-5.0, -13.0],
  [-12.0, -13.0],
];
export const TIER1_TOP = 1.3;
export const TIER2: P2[] = [
  [-12.0, -13.0],
  [-3.3, -13.0],
  [-4.0, -20.5],
  [-12.0, -20.5],
];
export const TIER2_TOP = 2.6;

/** Two flights of six risers (0.217 m) on the bastion's left, both 1.5 m wide at x -6.9 .. -5.4. */
export const STAIR_X: [number, number] = [-6.9, -5.4];
export const STAIR_A = { z0: -5.6, run: 0.5, from: 0, to: TIER1_TOP };
export const STAIR_B = { z0: -10.6, run: 0.4, from: TIER1_TOP, to: TIER2_TOP };

/** Right: two low yellow terraces stepping up toward the sails. */
export const TERRACE1: P2[] = [
  [4.3, -0.6],
  [8.6, 0.2],
  [10.2, -2.4],
  [9.6, -6.0],
  [5.6, -6.3],
  [4.4, -3.6],
];
export const TERRACE1_TOP = 0.3;
export const TERRACE2: P2[] = [
  [6.3, -1.8],
  [9.4, -1.2],
  [10.6, -3.3],
  [9.8, -6.6],
  [6.9, -5.6],
];
export const TERRACE2_TOP = 0.6;

/** Behind: the lower lilac plane, a thin walkable stratum. */
export const LILAC: P2[] = [
  [-7.5, 3.4],
  [-2.5, 2.9],
  [3.0, 3.1],
  [7.6, 4.2],
  [8.4, 9.0],
  [6.5, 14.0],
  [0.5, 15.6],
  [-5.5, 14.6],
  [-8.6, 9.5],
];
export const LILAC_TOP = -0.1;

function stairDecks(name: string, s: { z0: number; run: number; from: number; to: number }): Deck[] {
  const out: Deck[] = [];
  const rise = (s.to - s.from) / 6;
  for (let i = 0; i < 5; i++) {
    const z0 = s.z0 - s.run * i;
    const z1 = z0 - s.run;
    out.push({
      name: `${name}${i + 1}`,
      poly: [
        [STAIR_X[0], z0],
        [STAIR_X[1], z0],
        [STAIR_X[1], z1],
        [STAIR_X[0], z1],
      ],
      top: s.from + rise * (i + 1),
    });
  }
  // the sixth riser is the tier edge itself: the last tread reaches it
  out.push({
    name: `${name}6`,
    poly: [
      [STAIR_X[0], s.z0 - s.run * 5],
      [STAIR_X[1], s.z0 - s.run * 5],
      [STAIR_X[1], s.z0 - s.run * 6 - 0.05],
      [STAIR_X[0], s.z0 - s.run * 6 - 0.05],
    ],
    top: s.to,
  });
  return out;
}

export const DECKS: Deck[] = [
  { name: 'tier1', poly: TIER1, top: TIER1_TOP },
  { name: 'tier2', poly: TIER2, top: TIER2_TOP },
  ...stairDecks('stairA', STAIR_A),
  ...stairDecks('stairB', STAIR_B),
  { name: 'terrace1', poly: TERRACE1, top: TERRACE1_TOP },
  { name: 'terrace2', poly: TERRACE2, top: TERRACE2_TOP },
  { name: 'lilac', poly: LILAC, top: LILAC_TOP },
];

/** Walking height: the terrain or the highest stratum under the point. */
export function walkHeight(x: number, z: number): number {
  let h = terrain(x, z);
  for (const d of DECKS) if (d.top > h && inPoly(d.poly, x, z)) h = d.top;
  return h;
}

const RING: P2[] = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * 0.3, Math.sin((i * Math.PI) / 4) * 0.3]);

/**
 * Cliff rule: a point is walkable only if every point 0.3 m around it is within
 * one riser (0.45 m) of it, so strata faces cannot be walked up or off; the
 * stairs (0.217 m risers) and the low terraces (0.3 m) can.
 */
export function bounded(x: number, z: number): boolean {
  const h = walkHeight(x, z);
  for (const [dx, dz] of RING) if (Math.abs(walkHeight(x + dx, z + dz) - h) > 0.45) return false;
  return true;
}

import { colX } from './cam';

/**
 * Plan of the walkable world. +X right, -Z ahead, metres; the painter stands at
 * the origin on a stone landing 3.9 m above the paving.
 */
export const PLAT = 3.9;
export const LAND = { x: 2.4, z0: -2.0, z1: 2.4 };
export const STAIR = { x: 1.1, z0: -8.4, z1: -2.0, steps: 20 };
export const GALLERY = { x0: -13, x1: -2.4, z0: 0.9, z1: 2.4 };
export const BELV = { x0: -16.5, x1: -13, z0: -1.6, z1: 2.4 };
export const CASA = { x0: -13, x1: 13, z0: 2.4, z1: 14 };

/** Left (shaded) building line: paving-level x at forward depth d. */
export const leftX = (d: number) => colX(0, 39.66) - 0.0986 * (d - 39.66);
/** Right (sunlit) building line toward the painter from the cream palazzo's corner. */
export const rightX = (d: number) => (d > 54.8 ? colX(0.9405, 54.7) - 0.156 * (d - 54.7) : colX(0.957, 54.8) - 0.156 * (d - 54.8));

const inside = (x: number, z: number, x0: number, x1: number, z0: number, z1: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1;

/** True while the atelier lays its terrain: the paving is flat, the landing and stair are real masonry. */
export const shaping = { on: false };

export function height(x: number, z: number): number {
  if (shaping.on) return 0;
  if (inside(x, z, -LAND.x, LAND.x, LAND.z0, LAND.z1)) return PLAT;
  if (inside(x, z, -STAIR.x, STAIR.x, STAIR.z0, STAIR.z1)) return (PLAT * (z - STAIR.z0)) / (STAIR.z1 - STAIR.z0);
  if (inside(x, z, GALLERY.x0, GALLERY.x1, GALLERY.z0, GALLERY.z1)) return PLAT;
  if (inside(x, z, BELV.x0, BELV.x1, BELV.z0, BELV.z1)) return PLAT;
  return 0;
}

export function bounded(x: number, z: number): boolean {
  // raised walks, inside their parapets
  if (inside(x, z, -2.1, 2.1, -1.7, 2.1)) return true;
  if (inside(x, z, -0.85, 0.85, STAIR.z0, -1.7)) return true;
  if (inside(x, z, GALLERY.x0, -2.1, 1.2, 2.1)) return true;
  if (inside(x, z, -16.2, BELV.x1, -1.3, 2.1)) return true;
  // their masonry seen from the paving
  if (inside(x, z, -2.75, 2.75, -2.35, 2.4)) return false;
  if (inside(x, z, -1.5, 1.5, STAIR.z0, -2)) return false;
  if (inside(x, z, GALLERY.x0, GALLERY.x1, 0.6, 2.4)) return false;
  if (inside(x, z, -16.8, BELV.x1, -1.9, 2.4)) return false;
  if (inside(x, z, CASA.x0 - 0.5, CASA.x1 + 0.5, CASA.z0 - 0.1, CASA.z1 + 0.5)) return false;
  // the campo between its two building lines, short of the church and shops
  const d = -z;
  if (d > 60 || z > 12.5) return false;
  if (x < leftX(d) + 0.7 || x > rightX(d) - 0.7) return false;
  return true;
}

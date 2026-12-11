import { ROOM } from './camera';

/**
 * Walkable tabletop: the boards inside the panelling, minus the measured footprints of the
 * objects standing on them. The footprints are convex hulls of the built geometry, registered
 * during the build. The atelier adds its body clearance only to its own blocks, so this module
 * keeps the same 0.25 m itself.
 */
const CLEAR = 0.27;
const WALL = 0.32;

type Hull = { pts: [number, number][]; minX: number; maxX: number; minZ: number; maxZ: number };
const hulls: Hull[] = [];

export function resetPlan(): void {
  hulls.length = 0;
}

export function addHull(pts: [number, number][]): void {
  if (pts.length < 3) return;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of pts) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  hulls.push({ pts, minX: minX - CLEAR, maxX: maxX + CLEAR, minZ: minZ - CLEAR, maxZ: maxZ + CLEAR });
}

/** distance from (x, z) to a convex counter-clockwise polygon, 0 inside */
function dist(pts: [number, number][], x: number, z: number): number {
  let inside = true;
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[j];
    const [bx, bz] = pts[i];
    const ex = bx - ax;
    const ez = bz - az;
    if (ex * (z - az) - ez * (x - ax) < 0) inside = false;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return inside ? 0 : best;
}

export function bounded(x: number, z: number): boolean {
  if (x < ROOM.x0 + WALL || x > ROOM.x1 - WALL || z < ROOM.back + WALL || z > ROOM.front - WALL) return false;
  for (const h of hulls) {
    if (x < h.minX || x > h.maxX || z < h.minZ || z > h.maxZ) continue;
    if (dist(h.pts, x, z) < CLEAR) return false;
  }
  return true;
}

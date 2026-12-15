import { FAR_Z, ROOM, SIDE_DOOR, WALL_Z, passage } from './camera';

/** clearance kept from walls (the viewer adds its own body clearance around obstacles only) */
const EDGE = 0.3;

/**
 * Walkable floor: the cell, including the rear aisle between the cast and the
 * built back wall, the prison door and the passage behind it (tapering to the
 * far arch), and the threshold of the left side door. Figures, bed, blocks,
 * lamp, seat and piers are obstacles registered in the build.
 */
export function bounded(x: number, z: number): boolean {
  if (z < WALL_Z + EDGE) {
    if (z < FAR_Z + 1.2) return false;
    const [l, r] = passage(Math.min(z, WALL_Z));
    return x > l + EDGE && x < r - EDGE;
  }
  if (z > ROOM.front - EDGE) return false;
  if (x > ROOM.x1 - EDGE) return false;
  if (x < ROOM.x0 + EDGE) {
    return z > SIDE_DOOR.z0 + EDGE && z < SIDE_DOOR.z1 - EDGE && x > ROOM.x0 - SIDE_DOOR.depth + 0.5;
  }
  return true;
}

/** Walkable area: a disc of `range` around the painter minus authored and automatic obstacles. */

/** Clearance kept between the walking eye and any obstacle (the viewer tests a single point). */
export const BODY = 0.25;

type P2 = [number, number];

export class Nav {
  private readonly circles: Array<{ x: number; z: number; r2: number }> = [];
  private readonly rects: Array<[number, number, number, number]> = [];
  private readonly hulls: Array<{ pts: P2[]; minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  room: [number, number, number, number] | null = null;

  constructor(
    readonly range: number,
    private readonly bounded?: (x: number, z: number) => boolean,
  ) {}

  block(x: number, z: number, radius: number): void {
    const r = Math.max(0, radius) + BODY;
    this.circles.push({ x, z, r2: r * r });
  }

  rectBlock(x0: number, z0: number, x1: number, z1: number): void {
    this.rects.push([Math.min(x0, x1) - BODY, Math.min(z0, z1) - BODY, Math.max(x0, x1) + BODY, Math.max(z0, z1) + BODY]);
  }

  /** Convex footprint (counter-clockwise x/z points) grown by the body clearance. */
  hullBlock(pts: P2[]): void {
    if (pts.length < 3) {
      for (const [x, z] of pts) this.block(x, z, 0.1);
      return;
    }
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
    this.hulls.push({ pts, minX: minX - BODY, maxX: maxX + BODY, minZ: minZ - BODY, maxZ: maxZ + BODY });
  }

  canStand(x: number, z: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (x * x + z * z > this.range * this.range) return false;
    const room = this.room;
    if (room && (x < room[0] + BODY || x > room[2] - BODY || z < room[1] + BODY || z > room[3] - BODY)) return false;
    for (const c of this.circles) {
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz < c.r2) return false;
    }
    for (const r of this.rects) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) return false;
    for (const h of this.hulls) {
      if (x < h.minX || x > h.maxX || z < h.minZ || z > h.maxZ) continue;
      if (hullDistance(h.pts, x, z) < BODY) return false;
    }
    if (this.bounded && !this.bounded(x, z)) return false;
    return true;
  }
}

/** Signed-ish distance: 0 inside the convex hull, else distance to its boundary. */
function hullDistance(pts: P2[], x: number, z: number): number {
  let insideAll = true;
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [ax, az] = pts[j];
    const [bx, bz] = pts[i];
    const ex = bx - ax;
    const ez = bz - az;
    if (ex * (z - az) - ez * (x - ax) < 0) insideAll = false;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return insideAll ? 0 : best;
}

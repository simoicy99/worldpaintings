/**
 * Plan of the island edge. The shoreline is the painted waterline carried onto
 * the ground plane of the calibrated camera (x, z in metres, painter at 0, 0),
 * continued straight behind the painter and along the far tip of the island.
 */
export const SHORE: [number, number][] = [
  [-3.0, 40],
  [-3.0, -4.7],
  [-3.0, -5.5],
  [-3.2, -7.1],
  [-4.3, -11],
  [-4.7, -15],
  [-5.0, -20.8],
  [-3.9, -25.2],
  [-1.6, -27.4],
  [2.6, -44],
  [8.9, -63],
  [30, -110],
  [60, -160],
];

export const WATER_Y = -0.44;
const BED_Y = -0.6;

/** Plank landing stage behind and left of the painter: x from the lawn out over the water. */
export const JETTY = { x0: -6.0, x1: -1.7, z0: 2.6, z1: 3.6, y: 0 };

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Signed distance to the shoreline: positive over water, negative on the lawn. */
export function waterDistance(x: number, z: number): number {
  let best = Infinity;
  let sign = 1;
  for (let i = 0; i + 1 < SHORE.length; i++) {
    const [ax, az] = SHORE[i];
    const [bx, bz] = SHORE[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) {
      best = d;
      sign = dx * (z - az) - dz * (x - ax) < 0 ? 1 : -1;
    }
  }
  return best * sign;
}

/** Shoreline x at a given z (valid on the straight reach beside the painter). */
export function shoreX(z: number): number {
  for (let i = 0; i + 1 < 7; i++) {
    const [ax, az] = SHORE[i];
    const [bx, bz] = SHORE[i + 1];
    if (z <= az && z >= bz) return ax + ((bx - ax) * (az - z)) / Math.max(1e-6, az - bz);
  }
  return z > 0 ? SHORE[0][0] : SHORE[6][0];
}

export const onJetty = (x: number, z: number, margin = 0): boolean =>
  x > JETTY.x0 + margin && x < JETTY.x1 + 0.4 && z > JETTY.z0 + margin && z < JETTY.z1 - margin;

export function height(x: number, z: number): number {
  if (onJetty(x, z)) return JETTY.y;
  return BED_Y * smooth(-1.4, 0.3, waterDistance(x, z));
}

export function bounded(x: number, z: number): boolean {
  if (onJetty(x, z, 0.12)) return true;
  return waterDistance(x, z) < -0.4;
}

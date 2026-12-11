/**
 * Measured plan of By the Seashore.
 *
 * World: +X right, -Z ahead of the painter, Y up, metres, painter at the origin.
 * The camera was fitted to the canvas: the sea horizon lies on row 0.205, the
 * sitter's face is 181 px tall, and both arm rails of the chair are 0.68 m high.
 */
export const CAM = { eye: 1.3, fov: 44, pitch: -13.4, horizon: 0.205 } as const;

export const DEG = Math.PI / 180;

/** The chair (and the sitter in it) faces +X turned 8° toward the painter. */
export const CHAIR = {
  yaw: 8 * DEG,
  /** seat centre on the ground */
  x: 0.114,
  z: -1.567,
  /** half distance between the two arm hoops */
  half: 0.2925,
  seat: 0.4,
} as const;

const cosA = Math.cos(CHAIR.yaw);
const sinA = Math.sin(CHAIR.yaw);

/** chair-local (f forward, y up, r toward the painter) to world */
export function chairToWorld(f: number, y: number, r: number): [number, number, number] {
  return [CHAIR.x + f * cosA - r * sinA, y, CHAIR.z + f * sinA + r * cosA];
}

/** world x/z to chair-local [f, r] */
export function worldToChair(x: number, z: number): [number, number] {
  const dx = x - CHAIR.x;
  const dz = z - CHAIR.z;
  return [dx * cosA + dz * sinA, -dx * sinA + dz * cosA];
}

/** Sea level below the terrace. */
export const SEA = -3;

/** Edge of the terrace above the beach, walked from ahead-left round to the right and back. */
export const EDGE: ReadonlyArray<readonly [number, number]> = [
  [-7, -13.3],
  [-1, -7.9],
  [0.2, -6.95],
  [1.8, -5.45],
  [2.9, -3.8],
  [3.35, -1.5],
  [3.4, 4],
  [3.1, 14],
];

/** Signed distance past the terrace edge: positive on the seaward side. */
export function pastEdge(x: number, z: number): number {
  let best = Infinity;
  let sign = 1;
  for (let i = 0; i + 1 < EDGE.length; i++) {
    const [ax, az] = EDGE[i];
    const [bx, bz] = EDGE[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const l2 = dx * dx + dz * dz;
    let t = ((x - ax) * dx + (z - az) * dz) / l2;
    // the end segments run on as straight lines
    if (i > 0) t = Math.max(0, t);
    if (i + 2 < EDGE.length) t = Math.min(1, t);
    const ex = x - (ax + dx * t);
    const ez = z - (az + dz * t);
    const d = Math.hypot(ex, ez);
    if (d < best) {
      best = d;
      sign = ex * dz - ez * dx >= 0 ? 1 : -1;
    }
  }
  return best * sign;
}

/** eased step with no kink at either end */
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * t * (t * (6 * t - 15) + 10);
};

/** Terrace at 0, a grassed bank falling 3 m to the beach and the water. */
export function height(x: number, z: number): number {
  const d = pastEdge(x, z);
  if (d <= 0) return 0;
  return SEA * smooth(0, 5.4, d);
}

/** The walk stays on the terrace, a step short of the edge. */
export function bounded(x: number, z: number): boolean {
  if (pastEdge(x, z) > -0.35) return false;
  // the landward wall
  if (x < -2.75) return false;
  return true;
}

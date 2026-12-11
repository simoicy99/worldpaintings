/**
 * The ground under Govardhan: a terraced hillside rising from the painter toward
 * Krishna's rock. The miniature keeps every row of villagers the same size, so
 * each lower row is nearer and stands lower. Behind the painter the shelter opens
 * onto a rainy grazing field.
 *
 * Every level here was read from the painting through the solved camera (eye 1.6 m,
 * 44° field, horizon v = 0.84): ground = height of the painted head at the chosen
 * depth minus the figure's standing or seated height, or where painted feet meet
 * the ground.
 */

const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
/** smoothstep from a to b (a may be greater than b) */
export const ss = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

interface Pad {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  /** soft edge width, metres */
  e: number;
}

/** flat-topped terraces (each a level read from the figures standing on it) */
export const PADS: Record<string, Pad> = {
  // mothers, elders and the two sages stand at 0.85–0.93 m
  leftBank: { x0: -2.45, x1: -0.35, z0: -8.15, z1: -6.55, y: 0.9, e: 0.35 },
  // the two herdsmen and the cow heads, one step higher behind them
  herdStep: { x0: -2.4, x1: -1.2, z0: -8.45, z1: -7.3, y: 1.75, e: 0.28 },
  // the shelf left of Krishna's rock, where the first walk ends
  krishnaShelf: { x0: -3.55, x1: -1.55, z0: -10.55, z1: -8.75, y: 1.2, e: 0.65 },
  // the bank under the light green tree
  treeBank: { x0: -2.1, x1: -0.35, z0: -11.4, z1: -9.95, y: 1.4, e: 0.45 },
  // standing men on the right, then the cattle, then the seated villagers under the rim
  rightStep: { x0: 0.95, x1: 2.6, z0: -8.7, z1: -8.05, y: 1.12, e: 0.22 },
  rightCattle: { x0: 1.55, x1: 2.85, z0: -9.15, z1: -8.7, y: 1.95, e: 0.18 },
  rightLedge: { x0: 0.95, x1: 3.3, z0: -11.2, z1: -9.15, y: 3.05, e: 0.25 },
  // the lookout rock at the back right, over the rainy field
  lookout: { x0: 3.75, x1: 5.7, z0: 3.85, z1: 5.9, y: 1.1, e: 0.18 },
};

/** Krishna's rock: a flat top at eye height (his feet are painted on the horizon) */
export const KRISHNA_ROCK = { x: 0.2, z: -9.45, r: 0.95, y: 1.6 };

/** the stone stair up to the lookout: from (x0, z0) to (x1, z1), n treads */
export const STAIR = { x0: 2.55, z0: 3.05, x1: 3.85, z1: 4.35, n: 5, width: 1.1 };

function pad(p: Pad, x: number, z: number): number {
  const fx = ss(p.x0 - p.e, p.x0, x) * (1 - ss(p.x1, p.x1 + p.e, x));
  const fz = ss(p.z0 - p.e, p.z0, z) * (1 - ss(p.z1, p.z1 + p.e, z));
  return p.y * fx * fz;
}

function stair(x: number, z: number): number {
  const dx = STAIR.x1 - STAIR.x0;
  const dz = STAIR.z1 - STAIR.z0;
  const L2 = dx * dx + dz * dz;
  const t = ((x - STAIR.x0) * dx + (z - STAIR.z0) * dz) / L2;
  const L = Math.sqrt(L2);
  const across = Math.abs((x - STAIR.x0) * -dz + (z - STAIR.z0) * dx) / L;
  if (t < -0.05 || t > 1.08 || across > STAIR.width / 2 + 0.25) return 0;
  const side = 1 - ss(STAIR.width / 2, STAIR.width / 2 + 0.25, across);
  const k = Math.min(STAIR.n, Math.max(0, Math.floor(clamp01(t) * STAIR.n + 0.5)));
  return (PADS.lookout.y * k) / (STAIR.n + 1) * side;
}

/** Ground height (metres) at world x, z. */
export function height(x: number, z: number): number {
  // painter's floor, the low rise to the front rows, the dark ground climbing behind Krishna
  let h = 0.3 * ss(-3.4, -5.8, z) + 1.25 * ss(-9.9, -12.2, z) + 0.75 * ss(-12.2, -16, z);
  // the left bank continues out of the frame as the ramp of the first walk
  h = Math.max(h, (0.3 + 0.9 * ss(-5.6, -9.0, z)) * ss(-4.4, -5.6, z) * (1 - ss(-1.2, -0.4, x)) * ss(-4.6, -3.6, x));
  for (const p of Object.values(PADS)) h = Math.max(h, pad(p, x, z));
  const kr = Math.hypot(x - KRISHNA_ROCK.x, z - KRISHNA_ROCK.z);
  h = Math.max(h, KRISHNA_ROCK.y * (1 - ss(KRISHNA_ROCK.r, KRISHNA_ROCK.r + 0.35, kr)));
  // the right rock ledge falls away out of the frame toward the seated villagers on the slope
  h = Math.max(h, 2.6 * ss(4.6, 3.2, x) * ss(-7.6, -9.6, z) * ss(1.2, 2.4, x));
  // the slope under the villagers on the right
  h = Math.max(h, 0.75 * ss(3.4, 6.6, x) * ss(-5.2, -4.0, z) * (1 - ss(-0.6, 0.6, z)));
  h = Math.max(h, stair(x, z));
  // the open grazing field behind: soft hummocks, falling gently into the rain
  const field = ss(6.0, 9.0, z);
  if (field > 0) {
    h += field * (0.12 * Math.sin(x * 0.42 + 1.3) * Math.sin(z * 0.33 + 0.4) + 0.07 * Math.sin(x * 1.1 - z * 0.7) - 0.18 * ss(8, 18, z));
  }
  // the left grazing ground under the twisted tree: a low swell
  h += 0.18 * ss(-6.5, -9, x) * (1 - ss(-9, -13, x)) * ss(-4.5, -2, z) * (1 - ss(2, 4.5, z));
  return h;
}

/** walking stays clear of the lookout's sheer sides: only its stair climbs onto it */
export function bounded(x: number, z: number): boolean {
  const L = PADS.lookout;
  const inside = x > L.x0 - 0.15 && x < L.x1 + 0.15 && z > L.z0 - 0.15 && z < L.z1 + 0.15;
  const onTop = x > L.x0 + 0.1 && x < L.x1 - 0.1 && z > L.z0 + 0.1 && z < L.z1 - 0.1;
  if (inside && !onTop) {
    // the stair arrives at the lookout's south-west corner
    const sx = x - STAIR.x1;
    const sz = z - STAIR.z1;
    if (Math.hypot(sx, sz) > 0.75) return false;
  }
  return true;
}

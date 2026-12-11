import { makeAtelier, type AtelierSpec } from '../../atelier';
import { LANDING, LOOKOUT, STAIR_FOOT, STAIR_TOP, buildHotel } from './hotel';
import { STREET, buildStreet } from './street';

/**
 * Camille Pissarro, The Boulevard Montmartre on a Winter Morning (1897).
 *
 * The painter looks down the boulevard (-Z) from a fourth-floor hotel balcony.
 * Camera solved from the painting: street vanishing point at v = 0.335, 40°
 * vertical field, pedestrians 0.08 of the frame high, which puts the eye
 * 12.5 m above the roadway. The balcony floor is y = 0 and runs along X; the
 * salon and stair are behind (+Z); the street is 10.9 m below.
 */

const DEG = Math.PI / 180;
const FOV = 40;
const HORIZON = 0.335;
const PITCH = Math.atan((2 * HORIZON - 1) * Math.tan((FOV * DEG) / 2)) / DEG;

const inLookout = (x: number, z: number, r: number) => Math.hypot(x - LOOKOUT[0], z - LOOKOUT[1]) < r;

/** Stair hall floor: level gallery, straight flight, lower landing. */
function stairHeight(z: number): number {
  if (z >= STAIR_TOP) return 0;
  if (z <= STAIR_FOOT) return LANDING;
  return (LANDING * (STAIR_TOP - z)) / (STAIR_TOP - STAIR_FOOT);
}

/**
 * Street level everywhere except the hotel block, whose floors are the
 * balcony storey (0) and the stair hall. Every step in this function lies
 * inside modelled masonry or under a modelled floor.
 */
function height(x: number, z: number): number {
  const front = x > -2.1 && x < 8.3 ? -0.55 : 0.9;
  const inside = (Math.abs(x) < 14 && z > front && z < 12) || inLookout(x, z, 1.95);
  if (!inside) return STREET;
  return x >= -2.5 ? 0 : stairHeight(z);
}

function bounded(x: number, z: number): boolean {
  // balcony and corner lookout
  if (x > -1.95 && x < 8.2 && z > -0.42 && z < 0.5) return true;
  if (inLookout(x, z, 1.75) && z < 0.5) return true;
  // French doors and salon
  if (Math.abs(x) < 0.5 && z >= 0.4 && z < 1.4) return true;
  if (x > -2.25 && x < 2.3 && z > 1.35 && z < 6.1) return true;
  // gallery opening, stair and landing
  if (x > -3.8 && x <= -2.2 && z > 5.3 && z < 6.1) return true;
  if (x > -3.8 && x < -3.2 && z > 1.35 && z <= 5.4) return true;
  return false;
}

const spec: AtelierSpec = {
  id: 'winter-boulevard',
  eye: 1.6,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#aab2bd', '#d9d3cd', '#b8b1b3'],
  floor: ['#b0a6a5', '#8e8790'],
  horizon: HORIZON,
  range: 12,
  depth: 420,
  height,
  bounded,
  // low winter sun behind the haze, ahead and to the left: shadows fall toward the lower right
  cast: [-0.5, 0.8, -0.45],
  build(a) {
    buildStreet(a);
    buildHotel(a);
  },
};

export const createWorld = makeAtelier(spec);

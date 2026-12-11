/**
 * The hillside of the outlook.
 *
 * +X right, -Z ahead of the painter, metres. The painter stands in a slight
 * saddle of the path. Ahead the path climbs one metre to the outlook where the
 * two men stand, and 9.6 m ahead the ground breaks off into the valley. A
 * mound carries the spruce on the left, with a granite ledge above it; the
 * slope falls away on the right, below the oak and its boulder; behind the
 * painter the path returns uphill into the forest.
 */

const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const bump = (x: number, z: number, cx: number, cz: number, rx: number, rz: number): number =>
  Math.exp(-(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2));

/** Centre of the flat granite ledge above the spruce mound (route 2 ends here). */
export const LEDGE: [number, number] = [-5.6, -5.4];
/** Forward distance of the rim where the outlook breaks off. */
export const RIM = 9.6;
/** The broken edge itself wanders up to 0.8 m further out, so the rim is never a ruled line. */
const edge = (x: number): number => RIM + 0.55 * (0.5 + 0.5 * Math.sin(x * 0.9 + 0.6)) + 0.25 * (0.5 + 0.5 * Math.sin(x * 2.3 + 2.0));

function raw(x: number, z: number): number {
  const f = -z;
  // climb to the outlook, then a slight sag toward the rim stones
  let y = 0.93 * ss(-0.5, 6.4, f) - 0.1 * ss(6.3, 7.6, f);
  // the return path, uphill behind the painter
  y += 0.085 * Math.max(0, z) + 0.9 * ss(3, 10, z);
  // spruce mound
  y += 1.4 * bump(x, z, -3.3, -4.3, 1.25, 2.6);
  // the hill rising to the left
  y += 0.3 * ss(2.2, 7.0, -x) * (1 + 0.5 * ss(0, 8, z)) + 1.5 * ss(5, 11, -x);
  // flat ledge above the mound
  const ld = Math.hypot(x - LEDGE[0], (z - LEDGE[1]) / 1.5);
  y += 0.9 * ss(3.0, 0.8, ld);
  // fall to the right; the oak keeps a shoulder of the outlook under its foot
  y -= 1.3 * ss(0.7, 3.4, x) * ss(-4, 1.5, f) * (1 - 0.9 * ss(5.6, 7.2, f) * (1 - ss(1.25, 2.1, x)));
  // the drop beyond the rim
  const e = edge(x);
  y -= 6.5 * ss(e, e + 2.9, f);
  // broken ground
  y += 0.04 * Math.sin(x * 1.7 + z * 0.6) * Math.cos(z * 1.3 - x * 0.4);
  return y;
}

const ORIGIN = raw(0, 0);

/** Ground height, zero under the painter. The climb is set so the men's feet meet it 6.25 m and 6.45 m ahead. */
export function height(x: number, z: number): number {
  return raw(x, z) - ORIGIN;
}

/** Walking stops short of the rim, at the foot of the right-hand fall and at the forest edges. */
export function bounded(x: number, z: number): boolean {
  if (-z > RIM - 0.45) return false;
  if (x > 5.2 || x < -8.6) return false;
  if (z > 11.5) return false;
  return true;
}

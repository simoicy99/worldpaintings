import { makeAtelier } from '../../atelier';
import * as THREE_DBG from 'three'; // DEBUG-REMOVE
import { SCREEN_SEGMENTS, WALL_LINES, buildFabric, type PierPaint } from './architecture';
import { BACK, CEILING, EYE, FOV, HALF_W, P1, PITCH, R1, RANGE, SCREEN, hitCylinder, type P2 } from './calib';
import { BOY_L, BOY_R, DOG, HATCH, MAN_A, MAN_B, SMALL_DOG, buildFigures, buildPennant } from './figures';
import { CHANDELIER_L, CHANDELIER_R, GEAR_ERASE, buildChandeliers, buildFloor, buildGear } from './furnish';
import { Paints, SUN, inside, near } from './paint';

/**
 * Emanuel de Witte, Interior of the Oude Kerk, Delft (probably 1650), The Metropolitan Museum of Art.
 *
 * The painter stands in a wide aisle. Ahead, arcade A runs 27.7° across his view: the tall
 * near pier P1 (with the hatchment and the two boys drawing on it), and the lower pier P2
 * (with the spaniel at its foot). Through the bay between them are the two men, the small dog
 * and the choir screen with its pedimented portal, 17.7 m out. The far window, the glazed
 * screen and the far piers stay painted on the back wall, 35 m out. Arcade C closes the aisle
 * 6 m behind him, with wooden screens and a carved epitaph.
 * The piers are true round shafts whose silhouettes from his eye follow the painted edges.
 */

/** painted silhouettes of the two principal piers (capital to base course) */
const P1_OUT: Array<[number, number]> = [
  [0.385, 0.0], [0.62, 0.0], [0.615, 0.03], [0.6, 0.06], [0.59, 0.09], [0.588, 0.105], [0.587, 0.3], [0.586, 0.6],
  [0.595, 0.61], [0.599, 0.625], [0.591, 0.636], [0.588, 0.69], [0.592, 0.7], [0.586, 0.712], [0.584, 0.88],
  [0.578, 0.906], [0.398, 0.906], [0.391, 0.88], [0.39, 0.712], [0.386, 0.7], [0.39, 0.69], [0.393, 0.636],
  [0.399, 0.625], [0.402, 0.61], [0.417, 0.6], [0.418, 0.105], [0.41, 0.09], [0.4, 0.06], [0.39, 0.03],
];
const P2_OUT: Array<[number, number]> = [
  [0.806, 0.155], [0.979, 0.155], [0.978, 0.165], [0.97, 0.18], [0.965, 0.205], [0.963, 0.225], [0.963, 0.62],
  [0.973, 0.635], [0.976, 0.66], [0.969, 0.67], [0.967, 0.7], [0.976, 0.71], [0.976, 0.845], [0.969, 0.868],
  [0.852, 0.868], [0.831, 0.85], [0.829, 0.71], [0.82, 0.7], [0.821, 0.67], [0.814, 0.66], [0.817, 0.635],
  [0.827, 0.62], [0.827, 0.225], [0.821, 0.205], [0.814, 0.18], [0.807, 0.165],
];

const PAINTED: Record<string, PierPaint> = {
  p1: {
    outline: P1_OUT,
    edges: [0.419, 0.586],
    plinth: [0.391, 0.585, 0.8],
    lean: 1,
    flare: 1,
    hidden: (() => {
      // the traced figures, the boys' grown a little: a coarse face straddling their contour must not carry
      // their dark painted edge onto the stone (at the opening the reliefs cover nearly all of the margin)
      const boyL = near(BOY_L, 0.01);
      const boyR = near(BOY_R, 0.01);
      return (u: number, v: number) => boyL(u, v) || boyR(u, v) || inside(HATCH, u, v);
    })(),
    // behind the hatchment the shaft is uniform: clone it from just below;
    // behind the boys, the plinth stage just above them (its block joints run on); the course below, its dark patch
    clone: (u: number, v: number) => (v < 0.45 ? [0, 0.15] : v < 0.875 ? [0, -0.125] : null),
  },
  // P2 stands far off the axis: its painter-true shaft leans 3-4° outward (see the inventory)
  p2: { outline: P2_OUT, edges: [0.828, 0.962], plinth: [0.823, 0.975, 0.76], lean: 1, flare: 1, hidden: (u: number, v: number) => inside(DOG, u, v) },
};

/** solid screens: choir screen either side of its doorway, wooden bay screens (filled at build) */
const CHOIR: Array<[P2, P2]> = [
  [[SCREEN.x0, SCREEN.z], [SCREEN.door[0] - 0.2, SCREEN.z]],
  [[SCREEN.door[1] + 0.2, SCREEN.z], [SCREEN.x1, SCREEN.z]],
];

function segDist(x: number, z: number, a: P2, b: P2): number {
  const ex = b[0] - a[0];
  const ez = b[1] - a[1];
  const l2 = ex * ex + ez * ez;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / l2)) : 0;
  return Math.hypot(a[0] + ex * t - x, a[1] + ez * t - z);
}

function bounded(x: number, z: number): boolean {
  for (const [a, b] of CHOIR) if (segDist(x, z, a, b) < 0.4) return false;
  for (const [a, b] of SCREEN_SEGMENTS) if (segDist(x, z, a, b) < 0.35) return false;
  for (const [a, b] of WALL_LINES) if (segDist(x, z, a, b) < 0.75) return false;
  // the portal's two columns
  for (const cx of [2.55, 4.35]) if (Math.hypot(x - cx, z - (SCREEN.z + 0.35)) < 0.5) return false;
  return true;
}

export const createWorld = makeAtelier({
  id: 'oude-kerk',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'interior',
  // timber vault, pale limewashed wall, the darker dado and shadowed stone below
  sky: ['#4e3e30', '#cbc2b1', '#5e574c'],
  floor: ['#4a4842', '#33322d'],
  horizon: 0.745,
  range: RANGE,
  depth: BACK,
  backWall: BACK,
  ceiling: CEILING,
  roomHalfWidth: HALF_W,
  bounded,
  // daylight from the tall windows behind and to the left, high
  cast: [SUN.x, SUN.y, SUN.z],
  build(a) {
    (window as any).__dbg = { root: a.scene, THREE: THREE_DBG }; // DEBUG-REMOVE
    const paints = new Paints(a);

    // the principal piers, chandeliers and gear are modelled: take them out of the distant paint
    a.erase(P1_OUT, 3);
    a.erase(P2_OUT, 3);
    a.erase(CHANDELIER_L, 4);
    a.erase(CHANDELIER_R, 4);
    for (const o of GEAR_ERASE) a.erase(o, 3);

    buildFloor(a, paints);
    // solid surfaces never take plate paint where the plate is inpainting (something stood in front)
    // (a wide margin: the plate's inpainting smears the piers' lit edges a little outside their contours)
    paints.setHidden([P1_OUT, P2_OUT, MAN_A, MAN_B, SMALL_DOG, DOG], 0.012);
    // what stood in front of the plate-painted architecture (its plate there is inpainting)
    const behind = (u: number, v: number) =>
      [P1_OUT, P2_OUT, MAN_A, MAN_B, SMALL_DOG, DOG].some((o) => inside(o, u, v));
    const fabric = buildFabric(a, paints, PAINTED, BACK, behind);
    const fig = buildFigures(a, paints);
    buildPennant(a, CEILING);
    buildChandeliers(a);
    buildGear(a, paints);

    // ---- the five measured anchors, each on the object it names
    a.mark('shield', fig.hatch, a.pixel(0.538592, 0.338788, fig.depths.hatch - 0.035));
    a.mark('dog', fig.dog, a.pixel(0.826972, 0.836364, fig.depths.dog - 0.06));
    a.mark('column', fabric.piers.p1.group, hitCylinder(0.480916, 0.641818, P1, R1 + 0.1));
    a.mark('boys', fig.boyL, a.pixel(0.440204, 0.804242, fig.depths.boyL - 0.1));
    a.mark('window', fabric.window.glass, a.pixel(0.663274, 0.453939, BACK - 0.06));
  },
});

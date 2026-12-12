import { makeAtelier, type AtelierContext } from '../../atelier';
import { buildField, fieldBounded, fieldHeight } from './field';
import { buildCountry } from './country';
import { buildMargin } from './margin';
import { BODY_DEPTH, buildReaper } from './reaper';
import { buildGroundVeil, buildSky } from './horizon';

/**
 * Jules Breton, The Song of the Lark (1884), The Art Institute of Chicago 1894.1033.
 *
 * The painter sits low in the field: eye 1.20 m, 34 degree vertical lens pitched
 * 5.4 degrees down, which puts the eye-level horizon at v 0.345 and makes the
 * reaper, 1.64 m tall on the plane 3.62 m ahead, rise from the plough into the
 * dawn sky up to her upturned face. From the same eye the measured canvas places
 * the plough's far edge and the green crop 23 m out, the two ricks 162-176 m and
 * the tree line with the red half sun at about 290 m.
 *
 * Modelled: the reaper whole (lofted from her traced silhouette, with separate
 * forearms, hands, kerchief knot, apron band and bow, a pleated skirt, both bare
 * legs and feet), her sickle, the ploughed ridges and weeds, the crop rows, the
 * two ricks, the sun disc, the lark and a few birds; behind the painter the
 * track forks round a hedged corner with an elm, two pollard willows, a mound
 * with a wayside cross, and her basket, jug and rake. Out of the frame the horizon's hedgerow,
 * copses and village carry on round the skyline, with more ricks and a poplar road.
 */

function build(a: AtelierContext): void {
  const reaper = buildReaper(a);
  // weeds are left off where they would stand in front of her or under her feet
  const [rx, rz] = reaper.centre;
  const inFigure = (x: number, z: number): boolean => {
    if (Math.hypot(x - rx, z - rz) < 0.75) return true;
    const q = a.project(a.pixel(0.5, 0.5, 1).set(x, a.ground(x, z) + 0.08, z));
    if (!q) return false;
    return -z < BODY_DEPTH + 0.6 && q.u > 0.22 && q.u < 0.74 && q.v > 0.12 && q.v < 0.97;
  };
  buildField(a, inFigure);
  buildMargin(a);
  buildCountry(a);
  // the canvas's own dawn and plough carried past its frame (horizon.ts)
  const frame = { fov: 34, pitch: -5.4, horizon: 0.352 };
  buildSky(a, frame);
  buildGroundVeil(a, frame, 320, 28);
}

export const createWorld = makeAtelier({
  id: 'song-lark',
  eye: 1.2,
  fov: 34,
  pitch: -5.4,
  kind: 'outdoor',
  sky: ['#a9a483', '#e3ad7c', '#c29f80'],
  floor: ['#574a39', '#3e382c'],
  // the green crop meets the tree line and the ricks' feet here
  horizon: 0.352,
  range: 28,
  depth: 320,
  height: fieldHeight,
  bounded: fieldBounded,
  // the dawn light models her from the front left, as painted: shadows run back and to the right, along the track
  cast: [-0.5, 0.38, 0.78],
  build,
});

import { makeAtelier, type AtelierSpec } from '../../atelier';
import { buildIsland } from './island';
import { buildIslet, isletBounded, isletHeight } from './islet';
import { buildSurroundings } from './sky';

/**
 * Arnold Böcklin, Island of the Dead (1880). The Metropolitan Museum of Art, 26.90.
 *
 * The painter stands on a stone quay at the water, the boat 19 to 23 m ahead, the island's
 * rocks from 24 m and its cypresses at 43 to 53 m. The camera is solved from the panel: the
 * standing figure's head lies on the sea horizon (v 0.788), so the eye is one standing figure
 * above the water: 2.0 m, the quay at 0.4 m plus 1.6 m. A 50 degree vertical field puts the
 * boat's waterline (v 0.906) 19 m out, where a 4.2 m rowing boat and a 1.85 m figure have the
 * panel's proportions; the pitch puts the horizon at its row.
 *
 * +X right, -Z toward the island, water at y = 0.
 */

const FOV = 50;
const HORIZON = 0.788;
const PITCH = (Math.atan((2 * HORIZON - 1) * Math.tan((FOV * Math.PI) / 360)) * 180) / Math.PI;

const spec: AtelierSpec = {
  id: 'island-dead',
  eye: 1.6,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  // sampled from the panel: zenith, the sky low at the edges, the dark water
  sky: ['#182026', '#151b1e', '#151619'],
  floor: ['#181616', '#100e0d'],
  horizon: HORIZON,
  range: 14,
  depth: 400,
  height: isletHeight,
  bounded: isletBounded,
  // the warm low light comes from behind the painter's left shoulder
  cast: [-0.55, 0.42, 0.72],
  build(a) {
    const { outlines } = buildIsland(a);
    buildIslet(a);
    buildSurroundings(a, outlines, { fov: FOV, pitch: PITCH });
  },
};

export const createWorld = makeAtelier(spec);

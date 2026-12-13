import { makeAtelier } from '../../atelier';
import { buildBench, buildChair } from './chair';
import { CAM, bounded, height } from './plan';
import { buildAround, buildPainted } from './shore';
import { buildSitter } from './sitter';
import { Studio, type V3 } from './studio';

/** Soft light from the landward side behind the painter's left shoulder, as on the sitter's face. */
const LIGHT: V3 = [-0.42, 0.8, 0.45];

/**
 * Auguste Renoir, By the Seashore (1883), The Metropolitan Museum of Art.
 *
 * A close portrait on a terrace above the beach: the sitter and her wicker
 * armchair are 1.5 m from the painter, the terrace ends 6 m ahead over the
 * sand, and the sea lies 3 m below with three boats and a blue cliff.
 */
export const createWorld = makeAtelier({
  id: 'seashore',
  eye: CAM.eye,
  fov: CAM.fov,
  pitch: CAM.pitch,
  kind: 'outdoor',
  canopyEdge: true,
  sky: ['#6f93c8', '#cfd0d4', '#a9b8c2'],
  floor: ['#8f8c72', '#5c6a58'],
  horizon: CAM.horizon,
  range: 13,
  depth: 900,
  height,
  bounded,
  cast: LIGHT,
  build(a) {
    const S = new Studio(a, LIGHT);
    const chair = buildChair(a, S);
    const sitter = buildSitter(a, S);
    const painted = buildPainted(a, S);
    buildAround(a, S);
    buildBench(a, S, chair.profile, -1.55, 2.7, -0.42);
    S.finish();

    // the five measured points, each on the surface it names
    a.mark('hat', sitter.parts.head.mesh, sitter.parts.head.at(0.440613, 0.2));
    a.mark('eye', sitter.parts.head.mesh, sitter.parts.head.at(0.400766, 0.350909));
    a.mark('hand', sitter.parts.lap.mesh, sitter.parts.lap.at(0.738697, 0.74));
    const bend = a.pixel(0.300383, 0.74303, 1);
    const onRail = S.onPlane(0.300383, 0.74303, chair.group.localToWorld(chair.parts.nearHoop.position.clone().setZ(0.2925 + 0.016)), chair.group.getWorldDirection(bend).clone());
    a.mark('chair-rail', chair.parts.nearHoop, onRail);
    a.mark('sail', painted.sail, painted.sailAt);
  },
});

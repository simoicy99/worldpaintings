import { makeAtelier, type AtelierSpec } from '../../atelier';
import type { WorldFactory } from '../../world';
import { buildBack, buildLeft, buildRight } from './around';
import { buildFirmament } from './firmament';
import { buildFront } from './front';
import { bounded, terrain, walkHeight } from './plan';
import { buildSkies } from './skies';
import { Studio } from './studio';

/**
 * Vasily Kandinsky, Improvisation No. 30 (Cannons), 1913. The Art Institute of Chicago, 1931.511.
 *
 * An abstraction has no perspective of its own, so the camera is set by contact. The painter stands
 * with an eye of 1.60 m, a 52° field and a 3° upward pitch (eye level at v 0.554). The white burst's
 * ochre foot (v 0.92) and the lowest wheel stroke (v 0.975) meet the floor of a shallow basin 4–5.5 m
 * ahead. The ultramarine mound lies at 13 m on a dark blue plinth at 10.5 m. The pagoda strokes stop
 * at v 0.48, which stands them on a bastion's 2.6 m upper tier 15–17 m out. The citadel towers foot
 * at v 0.56, on ground risen to 1.5 m at 22 m. The sun hangs at 28 m on the leaning mast drawn past it.
 *
 * Every painted form is a separate solid. The masses are traced reliefs. The cannon lines, the
 * wheel, the lattice and the towers are tapered strokes laid through the traced lines, each at its
 * own depth. The bastion tiers, the yellow terraces and the lilac plane are walkable strata.
 * createWorld wraps the atelier world so that walking height includes those strata.
 *
 * +X right, -Z ahead, painter at the origin.
 */

const spec: AtelierSpec = {
  id: 'improvisation-30',
  eye: 1.6,
  fov: 52,
  pitch: 3,
  kind: 'outdoor',
  // dark teal of the upper left, pale pink-cream of the right, the warm low haze
  sky: ['#2f4652', '#e6cfc2', '#dcc3b0'],
  // the pale ochre-salmon floor, the turquoise in its shade
  floor: ['#c8ad92', '#6f9c97'],
  horizon: 0.56,
  range: 17,
  depth: 70,
  height: terrain,
  bounded,
  // light from high over the painter's left shoulder, as on the mound's pale upper-left rim
  cast: [-0.5, 0.85, 0.32],
  build(a) {
    const s = new Studio(a, { fov: spec.fov, pitch: spec.pitch });
    const { marks } = buildFront(s);
    buildLeft(s);
    buildRight(s);
    buildBack(s);
    buildSkies(s);
    buildFirmament(s, { fov: spec.fov, pitch: spec.pitch });
    for (const id of ['blue', 'sun', 'red', 'wheel', 'white'] as const) a.mark(id, marks[id].parent, marks[id].at);
  },
};

const atelier = makeAtelier(spec);

/** The atelier world with walking height on the strata (bastion tiers and stairs, terraces, lilac plane). */
export const createWorld: WorldFactory = async (scene) => {
  const world = await atelier(scene);
  return { ...world, groundY: (x: number, z: number) => walkHeight(x, z) };
};

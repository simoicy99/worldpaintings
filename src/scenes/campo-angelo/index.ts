import { makeAtelier, type AtelierContext, type AtelierSpec } from '../../atelier';
import type { WorldFactory } from '../../world';
import { EYE, EYE_ROW, FOV, PITCH, DEG } from './cam';
import { buildFront } from './front';
import { Mason } from './mason';
import { buildNear } from './near';
import { buildMarketProps, buildPeople } from './people';
import { bounded, height, shaping } from './site';

/**
 * Canaletto, Campo Sant'Angelo, Venice (1730s).
 *
 * The campo runs away from the painter (-Z), 7° left of the view axis, between a
 * shaded Gothic line on the left and a sunlit line on the right; the campanile,
 * church, oratory and shops close it 65-78 m out. The painter looks from a stone
 * landing 3.9 m above the paving (eye 5.6 m): a straight stair leads down into
 * the campo, a gallery along the house leads to a corner belvedere.
 */
function build(a: AtelierContext): void {
  const m = new Mason();
  buildFront(a, m);
  buildPeople(a, m);
  const plain = a.material('#ffffff');
  plain.vertexColors = true;
  const near = a.group('near-side');
  buildMarketProps(m, 'near');
  buildNear(a, m, 'near');
  m.finish('near', plain, near, false);
}

const spec: AtelierSpec = {
  id: 'campo-angelo',
  eye: EYE,
  fov: FOV,
  pitch: PITCH / DEG,
  kind: 'outdoor',
  sky: ['#3d6f80', '#9fb7b4', '#c5c8b2'],
  floor: ['#7d6a48', '#4a4030'],
  horizon: EYE_ROW,
  range: 64,
  depth: 170,
  height,
  bounded,
  cast: [-0.55, 0.8, 0.14],
  build,
};

const atelier = makeAtelier(spec);

/**
 * The atelier lays its terrain while `shaping.on` is set, so the paving is flat
 * and the painter's eye is 5.6 m above it. Afterwards height() also answers for
 * the landing, stair, gallery and belvedere, which are real masonry.
 */
export const createWorld: WorldFactory = async (scene) => {
  shaping.on = true;
  try {
    return await atelier(scene);
  } finally {
    shaping.on = false;
  }
};

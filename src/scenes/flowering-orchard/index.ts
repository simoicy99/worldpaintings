import { makeAtelier, type AtelierSpec } from '../../atelier';
import type { WorldFactory } from '../../world';
import { BANK, buildBank, buildFence, buildMeadow, terrain, walkable } from './ground';
import { buildOrchard, buildPaintedTrees, buildWindbreak } from './grove';
import { buildHero } from './hero';
import { Source, freePaint } from './paint';
import { attachSkyVeil } from './sky';

/**
 * Vincent van Gogh, The Flowering Orchard (1888), The Metropolitan Museum of Art 56.13.
 *
 * The painter stands at the near end of a grassy lane between two orchard rows (rows 4.2 m apart
 * along -Z). The flowering tree is 8.5 m ahead and 1.9 m right, its seven traced boughs carrying
 * the painting's own bloom stipple on twigs; a long-handled hay rake lies in front of it, its
 * handle against the crotch, and a forked prop pole steadies the right bough. Small blue-green
 * trees stand 11.6–16.5 m out on the left, a dark tree behind the trunk, a pale row along a warm
 * paling fence at 28 m. Behind the painter the lane runs between arching trees to an earth bank
 * with a cane screen, a bench and bee skeps, the second viewpoint back over the orchard.
 *
 * Eye 1.55 m, vertical field 52°, pitch −1.23° (horizon at v 0.522; the grass meets the fence at
 * v 0.535). Overcast spring light from the left: pale blue-grey left flanks, maroon right.
 */
const spec: AtelierSpec = {
  id: 'flowering-orchard',
  eye: 1.55,
  fov: 52,
  pitch: -1.23,
  kind: 'outdoor',
  // the painting's own dim warm-grey sky (≈ #ada590), continued round every direction
  sky: ['#a9a591', '#b3ad96', '#aaa68e'],
  continuity: { cloud: '#bab39b', shade: '#9f9a84' },
  floor: ['#5f7431', '#3d5a2e'],
  horizon: 0.535,
  range: 23,
  depth: 70,
  height: terrain,
  bounded: walkable,
  cast: [-0.6, 0.78, 0.18],
  build(a) {
    const src = new Source(a);
    const free = freePaint(a);
    const hero = buildHero(a, src);
    const painted = buildPaintedTrees(a, src, hero, free);
    // the lane opens out before the bank, so its top sees back down the orchard to the near tree
    const bankArea = (x: number, z: number) => z > BANK.rise[0] - 2.8 && Math.abs(x) < BANK.half + 1.5;
    buildOrchard(a, free, painted.concat([{ id: 'flowering-tree', x: hero.foot.x, z: hero.foot.z, r: 0.2 }]), bankArea);
    buildWindbreak(a, free);
    buildFence(a, free);
    buildMeadow(a, src, free);
    buildBank(a, free);
  },
};

const atelier = makeAtelier(spec);

/** The atelier world, with the frame's sky handed to the world's own sky once the far field exists. */
export const createWorld: WorldFactory = async (scene) => {
  const world = await atelier(scene);
  attachSkyVeil(scene); (globalThis as any).__dbgScene = scene; //DBG
  return world;
};

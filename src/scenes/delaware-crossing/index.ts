import * as THREE from 'three';
import { makeAtelier, type AtelierContext, type AtelierSpec } from '../../atelier';
import { buildBoat } from './boat';
import { buildCrew } from './crew';
import { buildDistance } from './distance';
import { buildIce } from './ice';
import { DEPTH, EYE, FOV, HORIZON, PITCH, RANGE, heightAt, walkable } from './plan';
import { finishSkirts } from './paint';
import { cleanStudies } from './studies';
import { buildHiddenWater } from './water';

/**
 * Washington Crossing the Delaware (Emanuel Leutze, 1851; The Met 97.34).
 *
 * The painter stands on a drifting ice pan in the river, 10 m off the Durham boat's near side.
 * The boat is a lofted hull with its planking, thwarts, decks and the far running board the
 * polemen walked; the twelve men and the colours stand in it as hand-traced reliefs with modelled
 * heads, hats, arms, oars, poles and muskets. Every pan is a floating slab with its waterline;
 * from the painter's pan you can cross the broken near pan and the slabs to the pile against the
 * hull under Washington, or go round the stern by the shelf behind the pressure ridge and a plank
 * over the transom into the boat, along the running board amidships to the foredeck, and out by
 * the bow plank to the floes beyond the bow; or round the right by the long floe.
 */

/** Marks a landmark where the painter's ray through (u, v) meets the named geometry. */
function markOn(a: AtelierContext, id: string, u: number, v: number, parent: THREE.Object3D, targets: THREE.Object3D[], fallbackDepth: number): void {
  const eye = a.eye.clone();
  const dir = a.pixel(u, v, 1).sub(eye).normalize();
  const ray = new THREE.Raycaster(eye, dir, 0.1, 200);
  for (const t of targets) t.updateWorldMatrix(true, true);
  const hits = ray.intersectObjects(targets, true).filter((h) => (h.object as THREE.Mesh).visible);
  a.mark(id, parent, hits.length ? hits[0].point : a.pixel(u, v, fallbackDepth));
}

const spec: AtelierSpec = {
  id: 'delaware-crossing',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  // storm sky, its dawn band at the horizon, the low haze over the river
  sky: ['#6b6355', '#cbbd92', '#8b8873'],
  // dark river water and its shade
  floor: ['#4a4430', '#2f2a1f'],
  horizon: HORIZON,
  range: RANGE,
  depth: DEPTH,
  height: heightAt,
  bounded: walkable,
  // the figures are lit from the left and from the painter's side, as painted
  cast: [-0.6, 0.55, 0.45],
  async build(a) {
    buildBoat(a);
    const crew = buildCrew(a);
    const ice = buildIce(a);
    buildDistance(a);
    finishSkirts(a);
    buildHiddenWater(a);
    await cleanStudies(a);

    markOn(a, 'hat', 0.425595, 0.325866, crew.washington, crew.hatMesh ? [crew.hatMesh] : [crew.washington], 10.28);
    markOn(a, 'flag', 0.61369, 0.270876, crew.flag, [crew.flag], 10.95);
    markOn(a, 'rower', 0.279762, 0.553971, crew.rower, [crew.rower], 10.4);
    markOn(a, 'ice', 0.408333, 0.829939, ice.pile, ice.pileMeshes, 9.5);
  },
};

export const createWorld = makeAtelier(spec);

import * as THREE from 'three';
import { cone, ellipsoid, frame, strands, type Prim } from './field';

/**
 * The backs of the riders, seen from behind the painting.
 *
 * A rider's painted outline, inflated, is one dome over the whole man, so from behind it reads as a
 * balloon with no shoulders, neck or cloth. These forms give the far side of the head its parts: the
 * shoulder yoke and the back of the coat, the sleeves falling either side, the coat tails with a fold
 * down the spine, the nape, and on a capped rider the crown, the band and the brim. Everything is
 * sized from the head radius, so it keeps the scale of the painted man, and the figure's visual hull
 * still trims whatever would stand outside his silhouette.
 */

export interface RiderRegions {
  /** coat and sleeves */
  coat: number;
  /** cap or hair (a fixed colour) */
  hair: number;
  /** nape and neck */
  skin: number;
  /** the dark band round a cap */
  band: number;
  /** the collar: a stiff band of its own colour where the coat stands up round the neck */
  collar: number;
}

/**
 * The rider's back as field primitives.
 * @param c the centre of the head, metres
 * @param back the unit direction from the painter toward the rider's back
 * @param r the head radius, metres
 * @param hat a cap or hat sits on the crown, so its brim and band show from behind
 * @param seat where the rider sits on the horse's back (world point); the coat's torso runs down to it
 */
export function riderBack(c: THREE.Vector3, back: THREE.Vector3, r: number, R: RiderRegions, hat = false, seat?: THREE.Vector3): Prim[] {
  const [side, up, fwd] = frame(back);
  const axes: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [side, up, fwd];
  // a point in the head's frame: a across, b up, f back, all in head radii
  const at = (a: number, b: number, f: number): THREE.Vector3 => c.clone().addScaledVector(side, a * r).addScaledVector(up, b * r).addScaledVector(fwd, f * r);
  const coat = { region: R.coat };
  const out: Prim[] = [];
  // the seat's height in head radii (about -5.6 when no seat is given): the torso spans from the collar down to it
  const sb = seat ? Math.min(-4.5, Math.max(-8, seat.clone().sub(c).dot(up) / r)) : -5.6;
  const tb = (-1.2 + sb) / 2;
  const th = (-1.2 - sb) / 2;

  // the torso: the back of the coat under the head, broader across the shoulders than it is deep, its cloth seamed down the spine
  out.push(ellipsoid(at(0, tb, 0), [2.1 * r, th * r, 1.25 * r], { ...coat, k: 0.1, axes, disp: strands(up, 26, 0.03 * r, 0.4) }));
  // the shoulder yoke, rounding the top of the back
  out.push(ellipsoid(at(0, -2.0, 0.15), [2.4 * r, 0.6 * r, 1.05 * r], { ...coat, k: 0.1, axes }));

  // the neck from the nape to the collar, and the nape itself in skin under the hair
  out.push(cone(at(0, -0.6, 0.3), at(0, -1.9, 0.2), 0.5 * r, 0.7 * r, { region: R.skin, k: 0.06 }));
  out.push(ellipsoid(at(0, -0.8, 0.4), [0.5 * r, 0.45 * r, 0.4 * r], { region: R.skin, k: 0.04, axes }));
  // the collar where the coat stands up round the neck
  out.push(ellipsoid(at(0, -1.8, 0.2), [1.6 * r, 0.22 * r, 1.0 * r], { region: R.collar, k: 0.05, axes }));

  // the sleeves hang either side, the elbows out and the forearms forward
  for (const sg of [-1, 1]) {
    const shoulder = at(sg * 2.0, -2.2, 0.1);
    const elbow = at(sg * 2.4, -4.2, 0.3);
    const wrist = at(sg * 2.1, -5.6, 0.9);
    // each sleeve is seamed along its length
    out.push(cone(shoulder, elbow, 0.7 * r, 0.6 * r, { ...coat, k: 0.06, disp: strands(elbow.clone().sub(shoulder), 30, 0.025 * r, sg) }));
    out.push(cone(elbow, wrist, 0.6 * r, 0.45 * r, { ...coat, k: 0.05, disp: strands(wrist.clone().sub(elbow), 30, 0.025 * r, sg) }));
  }

  // the coat tails hang behind the hips, cloth folded along their length
  for (const sg of [-1, 1]) out.push(cone(at(sg * 0.9, -5.0, 0.6), at(sg * 1.15, -7.4, 0.9), 0.95 * r, 1.2 * r, { ...coat, k: 0.08, disp: strands(up, 40, 0.12 * r, sg) }));
  // the vent of the coat down the spine
  out.push(ellipsoid(at(0, -5.0, 0.9), [0.45 * r, 1.8 * r, 0.3 * r], { ...coat, k: 0.06, axes, disp: strands(up, 30, 0.1 * r, 0.5) }));

  if (hat) {
    // a cap: the crown over the skull, the band round its foot, the brim beneath
    out.push(ellipsoid(at(0, 0.4, 0.1), [1.1 * r, 0.7 * r, 1.1 * r], { region: R.hair, k: 0.04, axes }));
    out.push(ellipsoid(at(0, 0.2, 0.05), [1.14 * r, 0.14 * r, 1.14 * r], { region: R.band, k: 0.02, axes }));
    out.push(ellipsoid(at(0, 0.02, 0.05), [1.5 * r, 0.08 * r, 1.5 * r], { region: R.hair, k: 0.03, axes }));
  }
  return out;
}

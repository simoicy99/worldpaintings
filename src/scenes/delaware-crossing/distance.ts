import type { AtelierContext } from '../../atelier';
import { relief } from './paint';
import * as T from './traces';

/**
 * The middle distance: the horse boat coming up on the right (its hull angles toward us, so it is
 * three reliefs at the depths its waterline gives, 33 m at the horses' heads down to 23 m at the
 * frame edge) and the procession of boats under the storm, 88 m out.
 */

/** Part of a closed ring between two image columns (Sutherland-Hodgman on vertical lines). */
export function clipU(ring: T.Ring, u0: number, u1: number): T.Ring {
  const clip = (pts: T.Ring, u: number, keepAbove: boolean): T.Ring => {
    const out: T.Ring = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ina = keepAbove ? a[0] >= u : a[0] <= u;
      const inb = keepAbove ? b[0] >= u : b[0] <= u;
      if (ina) out.push(a);
      if (ina !== inb) {
        const t = (u - a[0]) / (b[0] - a[0]);
        out.push([u, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  };
  return clip(clip(ring, u0, true), u1, false);
}

export function buildDistance(a: AtelierContext): void {
  const g = a.group('middle distance');
  // overlapping by a hair so no sliver of the erased paint shows between the parts
  const parts: Array<[string, number, number, number, number]> = [
    ['horse boat: stern and riders', 0.7, 0.842, 33, 2.4],
    ['horse boat: rearing horses', 0.838, 0.932, 27.5, 2.2],
    ['horse boat: bow at the frame edge', 0.928, 1.0, 23, 2.0],
  ];
  for (const [name, u0, u1, depth, thick] of parts) {
    const ring = clipU(T.HORSE_BOAT, u0, u1);
    if (ring.length >= 3) g.add(relief(a, name, ring, depth, thick, '#3d362c', 'rounded', 0.5));
  }
  g.add(relief(a, 'procession of boats under the storm', T.PROCESSION, 88, 4, '#4a4436', 'rounded', 0.5));
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { metresPerPx } from './carve';
import { SRC } from './plan';
import type { PX } from './traces';

export interface BoundLandmark {
  id: string;
  /** the measured source pixel */
  source: PX;
  /** where the painter's ray first meets the installed surface */
  point: THREE.Vector3;
  /** the mesh it lies on */
  surface: string;
  /** image distance from the measured pixel to the ray that found the surface (0: on it) */
  errorPx: number;
  /** the same distance in metres on the surface */
  errorM: number;
}

const ray = new THREE.Raycaster();

function cast(a: AtelierContext, x: number, y: number, targets: THREE.Object3D[]): THREE.Intersection | null {
  const dir = a.pixel(x / SRC.w, y / SRC.h, 1).sub(a.eye).normalize();
  ray.set(a.eye, dir);
  ray.near = 0.05;
  ray.far = 30;
  const hits = ray.intersectObjects(targets, true).filter((h) => (h.object as THREE.Mesh).isMesh && h.object.visible);
  return hits[0] ?? null;
}

/**
 * Binds landmark `id` on the surface actually installed for it: the painter's ray through the
 * measured source pixel, intersected with `targets` (only the sitter's own meshes, never the wall
 * or the floor). A measured point on a contour may miss by a hair; then the nearest ray within
 * `maxPx` that does meet the surface is taken and its image distance reported. Nothing is marked
 * (and an error is logged) when no ray within reach meets the surface: no point in empty air.
 */
export function bindLandmark(
  a: AtelierContext,
  id: string,
  source: PX,
  targets: THREE.Object3D[],
  parent: THREE.Object3D,
  maxPx = 8,
): BoundLandmark | null {
  for (const t of targets) t.updateWorldMatrix(true, true);
  let best: { hit: THREE.Intersection; d: number } | null = null;
  const direct = cast(a, source[0], source[1], targets);
  if (direct) best = { hit: direct, d: 0 };
  for (let r = 0.5; !best && r <= maxPx; r += 0.5) {
    const n = Math.max(8, Math.round(r * 8));
    for (let k = 0; k < n; k++) {
      const th = (k / n) * Math.PI * 2;
      const h = cast(a, source[0] + r * Math.cos(th), source[1] + r * Math.sin(th), targets);
      if (h && (!best || r < best.d)) best = { hit: h, d: r };
    }
  }
  if (!best) {
    console.error(`madame-x: landmark '${id}' at [${source}] meets none of ${targets.map((t) => t.name).join(', ')} within ${maxPx} px; not marked`);
    return null;
  }
  const point = best.hit.point.clone();
  const errorM = best.d * metresPerPx(-point.z);
  a.mark(id, parent, point);
  const o = parent.getObjectByName(`landmark:${id}`);
  const bound: BoundLandmark = { id, source, point, surface: best.hit.object.name, errorPx: best.d, errorM };
  if (o) o.userData.binding = { source, surface: bound.surface, errorPx: bound.errorPx, errorM: bound.errorM };
  console.info(`madame-x: landmark '${id}' [${source}] on ${bound.surface}: ${bound.errorPx.toFixed(1)} px, ${(errorM * 1000).toFixed(1)} mm from the measured pixel`);
  return bound;
}

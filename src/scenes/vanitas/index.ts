import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { CAST, EYE, FOV, PITCH, ROOM, ray } from './camera';
import { buildStillLife } from './objects';
import { Paint } from './paint';
import { addHull, bounded, resetPlan } from './plan';
import { buildRoom } from './room';
import { footprint } from './shapes';
import { BOOK, CAP, CORD, GLASS, INKWELL, LAMP, PAPERS, PENCASE, SHAFT, SKULL, SMOKE, VANE, band, norm } from './traces';

/**
 * Pieter Claesz, Still Life with a Skull and a Writing Quill (1628), The Metropolitan Museum of Art.
 *
 * The world is the tabletop at miniature visitor scale (camera.ts). Each of the eleven painted
 * objects is modelled as a real volume. The skull has hollow orbits, a nasal aperture, free
 * zygomatic arches and separate upper teeth. The tipped roemer has an open mouth, a hollow
 * prunted stem and a trailed foot. The thick book has a gilt page block and a banded spine. The
 * pamphlet's leaves curl. The quill's barbed vane crosses the book. The terracotta lamp has a
 * saucer, a knop, a spouted bowl and a loop. The pewter inkwell lies on its side by its cap, and
 * a cord joins it to the pen case. Around them: the painted back wall, board panelling, a high
 * leaded window on the left (the painting's light), a beamed ceiling, the left study's dish and a
 * closed book behind the painter.
 */

/** first surface of `o` on the painter's ray through source pixel (x, y) */
function onObject(o: THREE.Object3D, x: number, y: number): THREE.Vector3 | null {
  o.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(new THREE.Vector3(0, EYE, 0), ray(x, y).normalize(), 0.1, 30);
  const hit = rc.intersectObject(o, true)[0];
  return hit ? hit.point.clone() : null;
}

/** the object's own vertex nearest to the painter's ray through (x, y), if the ray slips past it */
function nearestOnObject(o: THREE.Object3D, x: number, y: number): THREE.Vector3 {
  const r = new THREE.Ray(new THREE.Vector3(0, EYE, 0), ray(x, y).normalize());
  const v = new THREE.Vector3();
  let best = Infinity;
  const out = new THREE.Vector3();
  o.updateMatrixWorld(true);
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const d = r.distanceSqToPoint(v);
      if (d < best) {
        best = d;
        out.copy(v);
      }
    }
  });
  return out;
}

function mark(a: AtelierContext, id: string, o: THREE.Object3D, x: number, y: number): void {
  a.mark(id, o, onObject(o, x, y) ?? nearestOnObject(o, x, y));
}

export const createWorld = makeAtelier({
  id: 'vanitas',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'interior',
  // ceiling, wall, lower wall: the painting's dark umber
  sky: ['#1d160f', '#2e251a', '#231b12'],
  floor: ['#4d3d27', '#2b2116'],
  // where the boards meet the painted back wall
  horizon: 0.556,
  range: 9.5,
  depth: -ROOM.back,
  backWall: -ROOM.back + 0.02,
  ceiling: ROOM.ceiling + 0.25,
  roomHalfWidth: ROOM.x1 + 0.25,
  bounded,
  cast: CAST,
  build(a) {
    resetPlan();
    const paint = new Paint(a);
    const { table } = buildRoom(a, paint);
    paint.attach(table);
    const s = buildStillLife(a, paint);

    // the painted objects leave the background plate
    for (const o of [SKULL, GLASS, VANE, SHAFT, BOOK, PAPERS, LAMP, INKWELL, CAP, PENCASE]) a.erase(norm(o), 2);
    a.erase(norm(band(CORD, 7)), 3);
    a.erase(norm(band(SMOKE, 14)), 6);

    // the five measured landmarks, each on its own object's surface
    mark(a, 'socket', s.skull, 925, 553);
    mark(a, 'glass', s.glassBody, 1470, 911);
    mark(a, 'quill', s.vane, 1100, 750);
    mark(a, 'lamp', s.loop, 514, 322);
    mark(a, 'book', s.pageBlock, 1028, 978);

    // measured footprints block walking
    for (const o of s.obstacles) addHull(footprint(o));
  },
});

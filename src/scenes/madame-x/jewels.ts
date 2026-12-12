import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import type { Painting } from './paint';
import { SRC } from './plan';
import { fillIndex, type PX } from './traces';

/**
 * The jewelled straps over the front of her shoulders.
 *
 * Down her back the chains are modelled (sitter.ts); over the front Sargent painted each strap as a
 * line of bright stones on the skin, about seven source pixels wide. Here each is a fine strand of
 * stones on a thin continuous core, laid along the painted line: every point lies on the painter's
 * ray through the strap's painted centre, raised a couple of millimetres off the skin, from the
 * bodice up over the shoulder to the first stone of the back chain. The stones carry the paint the
 * painter put on that line (they own the torso's painted region where they lie and face him) and
 * pale gilt with a glint of the skylight elsewhere.
 */

/** the painted strap's centre line, source pixels, from the shoulder down to the bodice */
const FRONT_LEFT: PX[] = [
  [478, 428], [486, 435], [493, 444], [499, 458], [505, 471], [510, 484], [514, 495], [518, 506], [522, 516],
];
const FRONT_RIGHT: PX[] = [
  [310, 449], [309, 460], [307, 472], [305, 486], [304, 500], [302, 515], [302, 530], [301, 545], [300, 562], [301, 577],
];

/** height of the stones' centres above the skin, m */
const LIFT = 0.0025;
/** spacing of the stones along the strand, m */
const PITCH = 0.0056;

export interface FrontStraps {
  left: THREE.Mesh;
  right: THREE.Mesh;
}

/**
 * @param id the torso's painted id (the straps lie inside its traced contour)
 * @param body the torso as installed (after the throat's join)
 * @param backStart where each back chain begins over the shoulder: [her left, her right]
 */
export function buildFrontStraps(
  a: AtelierContext,
  paint: Painting,
  id: number,
  body: THREE.Mesh,
  backStart: [THREE.Vector3, THREE.Vector3],
  parent: THREE.Object3D,
): FrontStraps {
  body.updateWorldMatrix(true, false);
  const ray = new THREE.Raycaster();
  const material = paint.material(id, { fill: fillIndex('gilt'), tint: '#f2ecdc', shade: [0.75, 0.45, 1.25], gloss: 1 });
  const make = (path: PX[], back: THREE.Vector3, name: string): THREE.Mesh => {
    // the stones' line: on the painter's ray through each painted point, LIFT off the skin
    const front: THREE.Vector3[] = [];
    for (let i = 0; i < path.length - 1; i++) {
      const [x0, y0] = path[i];
      const [x1, y1] = path[i + 1];
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 3));
      for (let k = 0; k < n; k++) {
        const t = k / n;
        const p = onSkin(a, ray, body, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
        if (p) front.push(p);
      }
    }
    const last = path[path.length - 1];
    const end = onSkin(a, ray, body, last[0], last[1]);
    if (end) front.push(end);
    // over the top of the shoulder to the back chain's first stone: down onto the shoulder's crest
    // between the two, from above
    const pts = [...front].reverse();
    if (pts.length) {
      const top = pts[pts.length - 1];
      const mid = top.clone().add(back).multiplyScalar(0.5);
      ray.set(mid.clone().setY(mid.y + 0.3), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(body, false)[0];
      if (hit) pts.push(hit.point.clone().setY(hit.point.y + LIFT));
      pts.push(back.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const len = curve.getLength();
    const parts: THREE.BufferGeometry[] = [];
    // the core: a fine continuous thread through the stones
    parts.push(new THREE.TubeGeometry(curve, Math.max(8, Math.round(len / 0.002)), 0.0011, 5, false).toNonIndexed());
    const count = Math.max(4, Math.round(len / PITCH));
    // the last stone is the back chain's own
    for (let i = 0; i < count; i++) {
      const g = new THREE.IcosahedronGeometry(i % 2 ? 0.0026 : 0.0034, 0);
      g.rotateX(i * 0.7);
      g.rotateY(i * 1.3);
      const p = curve.getPointAt(i / count);
      g.translate(p.x, p.y, p.z);
      parts.push(g.toNonIndexed());
    }
    for (const g of parts) {
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    }
    const geo = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = name;
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  return {
    left: make(FRONT_LEFT, backStart[0], 'madame-x:strap-front-left'),
    right: make(FRONT_RIGHT, backStart[1], 'madame-x:strap-front-right'),
  };
}

/** the point on the painter's ray through source pixel (x, y) that lies LIFT off the torso's skin */
function onSkin(a: AtelierContext, ray: THREE.Raycaster, body: THREE.Mesh, x: number, y: number): THREE.Vector3 | null {
  const dir = a.pixel(x / SRC.w, y / SRC.h, 1).sub(a.eye).normalize();
  ray.set(a.eye, dir);
  const hit = ray.intersectObject(body, false)[0];
  if (!hit?.face) return null;
  const n = hit.face.normal.clone().transformDirection(body.matrixWorld);
  // along the ray toward the painter, as far as it takes to stand LIFT off the surface
  const cos = Math.max(0.35, -n.dot(dir));
  return hit.point.clone().addScaledVector(dir, -LIFT / cos);
}

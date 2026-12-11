import * as THREE from 'three';

/**
 * The painter's camera over the tabletop, solved from the painting.
 *
 * The world is the table at miniature visitor scale. The boards are the ground (y = 0) and the
 * visitor's eye is 1.6 m above them.
 *  - The ellipses of the lamp's saucer and bowl open by 0.22 of their width, so the painter looks
 *    down on them at about 13°. A 12° downward pitch with a 28° vertical field gives exactly that
 *    at the lamp's row, and it puts the eye line at v 0.074, above everything except the crown of
 *    the skull.
 *  - The book's two front corners rest on the boards at source px (440, 900) and (1160, 1042).
 *    That makes a 1.51 m front edge turned 27°, 3.6–4.3 m ahead. Its top edge at 0.11 m projects
 *    back onto the same corners, which checks the pitch.
 *  - The teeth sit on the papers 4.5 m ahead. The lamp's saucer rim is centred 6.0 m ahead with a
 *    0.76 m radius, so the wall behind it stands at 6.85 m. The painted table edge reaches the
 *    boards at 6.35–6.8 m.
 *
 * Source pixels below are in the 1680 × 1122 museum crop.
 */
export const EYE = 1.6;
export const FOV = 28;
export const PITCH = -12;
export const SRC_W = 1680;
export const SRC_H = 1122;
export const ASPECT = SRC_W / SRC_H;

const DEG = Math.PI / 180;
const TAN_V = Math.tan((FOV / 2) * DEG);
const TAN_H = TAN_V * ASPECT;
const COS_P = Math.cos(PITCH * DEG);
const SIN_P = Math.sin(PITCH * DEG);

/** the room around the table: back wall (painted), side panelling, panelling behind the painter */
export const ROOM = { x0: -4.3, x1: 4.3, back: -6.85, front: 3.8, ceiling: 5.4 };

/** light from the high window on the left, a little in front of the objects (painted shadows fall right and back) */
export const CAST: [number, number, number] = [-0.6, 0.66, 0.46];

/** source px → normalised (u, v) */
export const uv = (x: number, y: number): [number, number] => [x / SRC_W, y / SRC_H];

/** world direction of the painter's ray through source pixel (x, y) */
export function ray(x: number, y: number): THREE.Vector3 {
  const X = (2 * (x / SRC_W) - 1) * TAN_H;
  const Y = (1 - 2 * (y / SRC_H)) * TAN_V;
  return new THREE.Vector3(X, Y * COS_P + SIN_P, Y * SIN_P - COS_P);
}

/** point on the ray through source pixel (x, y) at height h above the boards */
export function onPlane(x: number, y: number, h: number): THREE.Vector3 {
  const d = ray(x, y);
  const t = (h - EYE) / d.y;
  return new THREE.Vector3(d.x * t, EYE + d.y * t, d.z * t);
}

/** point on the ray through source pixel (x, y) at forward depth D */
export function atDepth(x: number, y: number, D: number): THREE.Vector3 {
  const d = ray(x, y);
  const t = D / -d.z;
  return new THREE.Vector3(d.x * t, EYE + d.y * t, d.z * t);
}

/** source pixel of a world point (null behind the painter) */
export function toSource(p: THREE.Vector3): [number, number] | null {
  const dy = p.y - EYE;
  const cx = p.x;
  const cy = dy * COS_P + p.z * SIN_P;
  const cz = dy * SIN_P - p.z * COS_P;
  if (cz <= 1e-6) return null;
  return [(0.5 + cx / (cz * TAN_H) / 2) * SRC_W, (0.5 - cy / (cz * TAN_V) / 2) * SRC_H];
}

/** a camera identical to the painter's, for the visibility pass */
export function painterCamera(): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(FOV, ASPECT, 0.2, 30);
  c.position.set(0, EYE, 0);
  c.rotation.set(PITCH * DEG, 0, 0, 'YXZ');
  c.updateMatrixWorld(true);
  c.updateProjectionMatrix();
  return c;
}

export const PAINTER = { tanH: TAN_H, tanV: TAN_V, cosP: COS_P, sinP: SIN_P };

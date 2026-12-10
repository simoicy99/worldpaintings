import * as THREE from 'three';
import { EYE, FOCAL, IMG_H, IMG_W, PITCH_RAD } from './layout';

export const ASPECT = IMG_W / IMG_H;
const CP = Math.cos(PITCH_RAD);
const SP = Math.sin(PITCH_RAD);

/** World direction through a source pixel of the original. */
export function ray(px: number, py: number): THREE.Vector3 {
  const x = px - IMG_W / 2;
  const y = -(py - IMG_H / 2);
  const z = -FOCAL;
  return new THREE.Vector3(x, y * CP - z * SP, y * SP + z * CP);
}
export function onPlaneZ(px: number, py: number, z: number): THREE.Vector3 {
  const d = ray(px, py);
  return new THREE.Vector3(0, EYE, 0).addScaledVector(d, z / d.z);
}
export function onPlaneY(px: number, py: number, y: number): THREE.Vector3 {
  const d = ray(px, py);
  return new THREE.Vector3(0, EYE, 0).addScaledVector(d, (y - EYE) / d.y);
}
/** Source pixel of a world point as seen from the painter; depth <= 0 is behind. */
export function toPixel(x: number, y: number, z: number): { px: number; py: number; depth: number } {
  const yy = y - EYE;
  const yc = yy * CP + z * SP;
  const zc = -yy * SP + z * CP;
  const d = -zc;
  const dd = Math.max(d, 1e-3);
  return { px: IMG_W / 2 + (FOCAL * x) / dd, py: IMG_H / 2 - (FOCAL * yc) / dd, depth: d };
}
export function inFrame(x: number, y: number, z: number, margin = 0): boolean {
  const p = toPixel(x, y, z);
  return p.depth > 0.2 && p.px > -margin && p.px < IMG_W + margin && p.py > -margin && p.py < IMG_H + margin;
}

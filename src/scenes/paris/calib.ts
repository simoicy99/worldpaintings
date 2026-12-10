import * as THREE from 'three';
import baked from './assets/baked.json';

/**
 * Painter's camera.  The canvas keeps every vertical upright, so it is modelled
 * as an un-pitched pinhole at the eye with the principal point shifted up to the
 * horizon row.  All registered geometry and all projected paint use this model.
 * The viewer's start pose is the symmetric, gently pitched camera that shares
 * this centre of projection and best reproduces the five measured anchors.
 */
export const CAL = baked.camera;
export const EYE = new THREE.Vector3(0, CAL.eye, 0);
export const ROAD_Y = -CAL.curbDrop;
export const ASPECT = CAL.W / CAL.H;

/** World point on the painter's ray through canvas pixel (px, py) at forward depth d metres. */
export function ray(px: number, py: number, d: number): THREE.Vector3 {
  return new THREE.Vector3(((px - CAL.cx) / CAL.f) * d, CAL.eye - ((py - CAL.yh) / CAL.f) * d, -d);
}

/** Where the painter's ray through (px, py) meets the horizontal plane y. */
export function onGround(px: number, py: number, y = 0): THREE.Vector3 {
  const d = ((CAL.eye - y) * CAL.f) / (py - CAL.yh);
  return ray(px, py, d);
}

/** Painter's ray ∩ arbitrary plane (point c, normal n). */
export function rayPlane(px: number, py: number, c: THREE.Vector3, n: THREE.Vector3): THREE.Vector3 {
  const dir = new THREE.Vector3((px - CAL.cx) / CAL.f, -(py - CAL.yh) / CAL.f, -1);
  const t = c.clone().sub(EYE).dot(n) / dir.dot(n);
  return EYE.clone().addScaledVector(dir, t);
}

/** Canvas pixel of a world point (painter's camera). */
export function toPixel(p: THREE.Vector3): [number, number] {
  const d = -p.z;
  return [CAL.cx + (CAL.f * p.x) / d, CAL.yh - (CAL.f * (p.y - CAL.eye)) / d];
}

/** sRGB 0-255 triplet → linear THREE.Color. */
export function rgb(c: readonly number[], gain = 1): THREE.Color {
  return new THREE.Color().setRGB((c[0] / 255) * gain, (c[1] / 255) * gain, (c[2] / 255) * gain, THREE.SRGBColorSpace);
}

export const PAL = baked.palette as Record<string, number[]>;
export type Box = [number, number, number, number];
export const TILES = baked.tiles as unknown as Record<string, { file: string; box: number[] }>;
export const BAKED = baked;

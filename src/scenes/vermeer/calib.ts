import * as THREE from 'three';
import baked from './assets/baked.json';

/**
 * Painter's camera: a symmetric pinhole at the eye, pitched slightly down so the
 * measured horizon row (753 of 1650) sits above the frame centre.  It is exactly
 * the viewer's start pose, so anything placed with ray() lands on its canvas pixel.
 */
export const CAL = baked.camera;
export const ROOM = baked.room;
export const ASPECT = CAL.W / CAL.H;
export const EYE = new THREE.Vector3(0, CAL.eye, 0);
const P = (CAL.pitch * Math.PI) / 180;
const CP = Math.cos(P);
const SP = Math.sin(P);

/** World point on the painter's ray through canvas pixel (px, py) at forward depth d metres. */
export function ray(px: number, py: number, d: number): THREE.Vector3 {
  const x = (px - CAL.W / 2) / CAL.f;
  const y = -(py - CAL.H / 2) / CAL.f;
  const y2 = y * CP + SP;
  const z2 = y * SP - CP;
  const s = d / -z2;
  return new THREE.Vector3(x * s, CAL.eye + y2 * s, z2 * s);
}

/** Canvas pixel of a world point. */
export function toPixel(p: THREE.Vector3): [number, number] {
  const y = p.y - CAL.eye;
  const yc = y * CP + p.z * SP;
  const zc = -y * SP + p.z * CP;
  return [CAL.W / 2 + (CAL.f * p.x) / -zc, CAL.H / 2 - (CAL.f * yc) / -zc];
}

/** Window light: direction toward the light, ambient and key strengths baked into vertex shade. */
export const LIGHT = new THREE.Vector3(-0.8, 0.45, 0.4).normalize();
export const AMBIENT = 0.62;
export const KEY = 0.5;

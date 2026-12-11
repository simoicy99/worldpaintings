import * as THREE from 'three';

/**
 * Painter and plan of Gérôme's Prayer in the Mosque, measured from the source
 * (references/prayer-mosque/component-inventory.md).
 *
 * The horizon lies at v 0.650 (heads of the distant worshippers, convergence of the
 * column bases). With a 1.55 m eye that needs a 57° vertical field pitched up 9.25°.
 * The aisle vanishes at u 0.617, so the building's grid is turned 6.1° to the right of the
 * painter's axis. World: +X right, -Z forward, Y up; the painter at 0,0.
 */
export const EYE = 1.55;
export const FOV = 57;
export const HORIZON = 0.65;
export const ASPECT = 1409 / 1650;

const DEG = Math.PI / 180;
export const TAN_V = Math.tan((FOV / 2) * DEG);
export const TAN_H = TAN_V * ASPECT;
export const PITCH = Math.atan((2 * HORIZON - 1) * TAN_V) / DEG;
export const COS_P = Math.cos(PITCH * DEG);
export const SIN_P = Math.sin(PITCH * DEG);

/** the hall's grid is turned this much (to the right) from the painter's axis */
export const YAW = 6.1 * DEG;
const CY = Math.cos(YAW);
const SY = Math.sin(YAW);

export type P2 = [number, number];

/** grid (gx across, gd along the aisle, forward positive) to world x, z */
export function g2w(gx: number, gd: number): P2 {
  return [gx * CY + gd * SY, gx * SY - gd * CY];
}

export function w2g(x: number, z: number): P2 {
  return [x * CY + z * SY, x * SY - z * CY];
}

/** world direction of +gx (across the hall, toward the right wall) */
export const ACROSS = new THREE.Vector3(CY, 0, SY);
/** world direction of +gd (down the aisle, away from the entrance) */
export const ALONG = new THREE.Vector3(SY, 0, -CY);

/* ------------------------------------------------------------------ the hall */

/** grid lines across: [qibla wall, six column rows, right wall] */
export const XS = [-19.75, -15.5, -9.75, -4.0, 1.75, 7.5, 13.25, 17.5];
/** grid lines along: [entrance wall, seven column ranks] */
export const DS = [-8.2, -2.0, 4.2, 10.4, 16.6, 22.8, 29.0, 35.2];
/** the timber ceiling and outer walls run on past the painted back wall */
export const END_D = 46;

export const PLINTH = 0.3;
export const SHAFT_TOP = 3.9;
export const CAP_TOP = 4.33;
export const IMPOST_TOP = 4.76;
export const BEAM_Y = 4.52;
export const SPRING = 8.2;
export const CEIL = 12.0;
export const PIER = 0.86;
export const SOFFIT = 0.72;

/** entrance door and court behind the painter */
export const DOOR = { gx: -1.125, half: 1.35, height: 4.3 };
export const COURT_D = -13.2;

/* ------------------------------------------------------------------ painter */

export function ray(u: number, v: number): THREE.Vector3 {
  const X = (2 * u - 1) * TAN_H;
  const Y = (1 - 2 * v) * TAN_V;
  return new THREE.Vector3(X, Y * COS_P + SIN_P, Y * SIN_P - COS_P);
}

/** point on the ray through (u, v) at forward depth d */
export function px(u: number, v: number, d: number): THREE.Vector3 {
  const r = ray(u, v);
  return r.multiplyScalar(d / -r.z).add(new THREE.Vector3(0, EYE, 0));
}

/** where the ray through (u, v) meets level y = h */
export function levelAt(u: number, v: number, h = 0): THREE.Vector3 {
  const r = ray(u, v);
  return r.multiplyScalar((h - EYE) / r.y).add(new THREE.Vector3(0, EYE, 0));
}

export function project(p: THREE.Vector3): { u: number; v: number } | null {
  const dy = p.y - EYE;
  const cy = dy * COS_P + p.z * SIN_P;
  const cz = dy * SIN_P - p.z * COS_P;
  if (cz <= 1e-6) return null;
  return { u: 0.5 + p.x / (cz * TAN_H) / 2, v: 0.5 - cy / (cz * TAN_V) / 2 };
}

/**
 * Gérôme painted his verticals vertical (a shifted lens); the atelier's painter is pitched.
 * A truly vertical pier therefore slides against its own paint with height. Each stacked
 * element of a node (shaft, impost, pier, spring) is set at the painter-true position for its
 * height, so paint and stone stay together; the offset fades out beyond the frame.
 * Returns the world-x offset at height y relative to the shaft's mid height.
 */
export function painterOffset(x: number, z: number, y: number): number {
  const y0 = 2.0;
  const cz0 = (y0 - EYE) * SIN_P - z * COS_P;
  if (cz0 < 1.5) return 0;
  const u = 0.5 + x / (cz0 * TAN_H) / 2;
  const out = Math.max(0, -0.02 - u, u - 1.02);
  const w = 1 - smooth(0, 0.25, out);
  return (w * x * (y - y0) * SIN_P) / cz0;
}

export function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** deterministic PRNG */
export function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

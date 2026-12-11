import * as THREE from 'three';

/**
 * Painter and plan of de Witte's Oude Kerk, measured from the source (see
 * references/oude-kerk/component-inventory.md).
 *
 * The figures fix the eye line at v 0.70 with a 1.6 m eye; a 56° vertical field
 * pitched up 12° reproduces it. World: +X right, -Z forward, Y up, painter at 0,0.
 */
export const EYE = 1.6;
export const FOV = 56;
export const PITCH = 12;
export const ASPECT = 1179 / 1650;

const DEG = Math.PI / 180;
export const TAN_V = Math.tan((FOV / 2) * DEG);
export const TAN_H = TAN_V * ASPECT;
export const COS_P = Math.cos(PITCH * DEG);
export const SIN_P = Math.sin(PITCH * DEG);

/** Ray direction through source (u, v), top-left origin (same model as the atelier painter). */
export function ray(u: number, v: number): THREE.Vector3 {
  const X = (2 * u - 1) * TAN_H;
  const Y = (1 - 2 * v) * TAN_V;
  return new THREE.Vector3(X, Y * COS_P + SIN_P, Y * SIN_P - COS_P);
}

/** Point on the ray through (u, v) at forward depth d. */
export function px(u: number, v: number, d: number): THREE.Vector3 {
  const r = ray(u, v);
  return r.multiplyScalar(d / -r.z).add(new THREE.Vector3(0, EYE, 0));
}

/** Where the ray through (u, v) meets the floor (y = 0). */
export function floorAt(u: number, v: number): THREE.Vector3 {
  const r = ray(u, v);
  return r.multiplyScalar(-EYE / r.y).add(new THREE.Vector3(0, EYE, 0));
}

/** Where the ray through (u, v) meets the level y = h. */
export function levelAt(u: number, v: number, h: number): THREE.Vector3 {
  const r = ray(u, v);
  return r.multiplyScalar((h - EYE) / r.y).add(new THREE.Vector3(0, EYE, 0));
}

/** Source point of a world point (null behind the painter). */
export function project(p: THREE.Vector3): { u: number; v: number } | null {
  const dx = p.x;
  const dy = p.y - EYE;
  const dz = p.z;
  const cy = dy * COS_P + dz * SIN_P;
  const cz = dy * SIN_P - dz * COS_P;
  if (cz <= 1e-6) return null;
  return { u: 0.5 + dx / (cz * TAN_H) / 2, v: 0.5 - cy / (cz * TAN_V) / 2 };
}

/** Plan azimuth (radians, + right) of the ray through (u, v). */
export function azimuth(u: number, v: number): number {
  const r = ray(u, v);
  return Math.atan2(r.x, -r.z);
}

/** First hit of the painter's ray through (u, v) with a vertical cylinder (plan centre c, radius r). */
export function hitCylinder(u: number, v: number, c: [number, number], r: number): THREE.Vector3 {
  const d = ray(u, v);
  const a = d.x * d.x + d.z * d.z;
  const b = -2 * (d.x * c[0] + d.z * c[1]);
  const k = c[0] * c[0] + c[1] * c[1] - r * r;
  const disc = Math.max(0, b * b - 4 * a * k);
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return d.multiplyScalar(t).add(new THREE.Vector3(0, EYE, 0));
}

/* ------------------------------------------------------------------ plan */

export type P2 = [number, number];

/** P1: near central pier; P2: right pier (solved from their painted shaft edges and base course). */
export const P1: P2 = [0.017, -8.646];
export const P2_: P2 = [3.195, -10.319];
export const R1 = 0.573;
export const R2 = 0.518;

/** arcade A runs through P1 and P2; s along it (right and away), t toward the painter's side */
const L = Math.hypot(P2_[0] - P1[0], P2_[1] - P1[1]);
export const AX: P2 = [(P2_[0] - P1[0]) / L, (P2_[1] - P1[1]) / L];
export const AN: P2 = [-AX[1], AX[0]];
export const BAY = L;
export const ARCADE_ANGLE = Math.atan2(-AX[1], AX[0]);

/** world point of arcade coordinates (s along A from P1, t toward the painter) */
export function arc(s: number, t: number): P2 {
  return [P1[0] + AX[0] * s + AN[0] * t, P1[1] + AX[1] * s + AN[1] * t];
}
/** arcade coordinates of a world point */
export function toArc(x: number, z: number): P2 {
  const dx = x - P1[0];
  const dz = z - P1[1];
  return [dx * AX[0] + dz * AX[1], dx * AN[0] + dz * AN[1]];
}

export interface PierSpec {
  id: string;
  at: P2;
  r: number;
  /** abacus top (capital) height */
  cap: number;
  tall: boolean;
}

/** capital tops read from the painted rows */
export const CAP_TALL = 8.45;
export const CAP_SHORT = 7.74;
export const CAP_REAR = 6.4;

/** arcade A (the painter looks through it): s positions of its piers */
export const ARCADE_A: PierSpec[] = [
  { id: 'a-3', at: arc(-14.6, 0), r: 0.55, cap: CAP_TALL, tall: true },
  { id: 'a-2', at: arc(-9.8, 0), r: 0.55, cap: CAP_SHORT, tall: false },
  { id: 'a-1', at: arc(-5.0, 0), r: 0.57, cap: CAP_TALL, tall: true },
  { id: 'p1', at: P1, r: R1, cap: CAP_TALL, tall: true },
  { id: 'p2', at: P2_, r: R2, cap: CAP_SHORT, tall: false },
  { id: 'a+2', at: arc(2 * BAY + 1.2, 0), r: 0.57, cap: CAP_TALL, tall: true },
  { id: 'a+3', at: arc(3 * BAY + 2.6, 0), r: 0.55, cap: CAP_SHORT, tall: false },
];

/** arcade C behind the painter, parallel to A */
export const C_T = 13.4;
export const ARCADE_C: PierSpec[] = [-22.4, -17.8, -13.2, -8.6, -4.0, 0.6, 5.2].map((s, i) => ({
  id: `c${i}`,
  at: arc(s, C_T),
  r: 0.5,
  cap: CAP_REAR,
  tall: false,
}));

/** choir screen across the far side of the nave (frontal) */
export const SCREEN = { z: -17.7, x0: -1.0, x1: 8.6, portal: [1.14, 5.71] as P2, door: [2.75, 3.95] as P2 };

export const BACK = 35;
export const HALF_W = 15;
export const CEILING = 19;
export const RANGE = 19;

/** foreground grave-digging gear (measured on the floor rows) */
export const TRESTLE = { x0: -2.45, x1: -0.76, z0: -6.82, z1: -6.08, top: 0.24 };
export const PLANK = { x0: -2.25, x1: -0.75, z0: -6.3, z1: -5.42, top: 0.05 };
export const BOARD = { x0: -0.88, x1: 2.25, z0: -6.46, z1: -5.34, top: 0.07 };
/** the long pole: bundled head on the board, shaft resting on the trestle's front edge */
export const POLE = { head: [-0.49, 0.16, -5.59] as [number, number, number], end: [-1.61, 0.46, -7.2] as [number, number, number] };

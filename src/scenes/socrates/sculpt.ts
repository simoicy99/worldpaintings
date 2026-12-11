import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/**
 * The bodies inside the painted reliefs, modelled from the painting's own
 * joints: heads (in their hair: every face is turned toward the painter, where the painted
 * front covers it), bare shoulders, the linen at Socrates' back, arms and legs. Each part is
 * placed on the painter's ray through its painted position, pushed back
 * toward the relief's back surface (k metres behind the relief plane), so from
 * the painter's eye it lies inside the painted silhouette and behind the
 * painted front, while from the side and from behind the figures have round
 * heads, shoulders and limbs instead of a pillow back.
 */
type UV = [number, number];
interface Blob {
  e: UV;
  k: number;
  r: [number, number, number];
  c: string;
}
interface Limb {
  l: [UV, UV];
  k: [number, number];
  r: [number, number];
  c: string;
}
type Part = Blob | Limb;

/** limbs are modelled at 70 % of their painted width so they stay inside the painted silhouette */
const LIMB = 0.7;
const SKIN = '#a37b56';
const SKIN_DARK = '#8a6444';

export const SCULPT: Record<string, { depth: number; parts: Part[] }> = {
  socrates: {
    depth: 5.95,
    parts: [
      { e: [0.638, 0.372], k: 0.300, r: [0.088, 0.102, 0.095], c: '#9a958a' },
      { e: [0.64, 0.4], k: 0.27, r: [0.07, 0.07, 0.06], c: '#8e877a' },
      { e: [0.64, 0.48], k: 0.3, r: [0.18, 0.21, 0.16], c: SKIN },
      { e: [0.655, 0.6], k: 0.36, r: [0.24, 0.2, 0.2], c: '#c4bca4' },
      { l: [[0.678, 0.405], [0.708, 0.402]], k: [0.25, 0.25], r: [0.045, 0.04], c: SKIN },
      { l: [[0.709, 0.4], [0.703, 0.33]], k: [0.25, 0.2], r: [0.038, 0.03], c: SKIN },
      { l: [[0.6, 0.43], [0.555, 0.445]], k: [0.22, 0.15], r: [0.05, 0.042], c: SKIN },
      { l: [[0.555, 0.445], [0.512, 0.432]], k: [0.15, 0.1], r: [0.04, 0.032], c: SKIN },
      { l: [[0.6, 0.59], [0.56, 0.575]], k: [0.3, 0.25], r: [0.07, 0.06], c: '#c4bca4' },
      { l: [[0.56, 0.58], [0.49, 0.632]], k: [0.25, 0.2], r: [0.05, 0.036], c: SKIN },
    ],
  },
  boy: {
    depth: 5.65,
    parts: [
      { e: [0.389, 0.395], k: 0.190, r: [0.088, 0.102, 0.095], c: '#3a2616' },
      { e: [0.42, 0.49], k: 0.15, r: [0.19, 0.16, 0.15], c: '#b08a62' },
      { l: [[0.37, 0.45], [0.356, 0.515]], k: [0.12, 0.12], r: [0.045, 0.04], c: SKIN },
      { l: [[0.356, 0.515], [0.375, 0.4]], k: [0.15, 0.2], r: [0.04, 0.032], c: SKIN },
      { l: [[0.466, 0.44], [0.478, 0.518]], k: [0.15, 0.2], r: [0.045, 0.04], c: SKIN },
      { l: [[0.478, 0.518], [0.515, 0.485]], k: [0.2, 0.24], r: [0.038, 0.03], c: SKIN },
      { l: [[0.345, 0.78], [0.342, 0.88]], k: [0.1, 0.1], r: [0.06, 0.045], c: SKIN },
      { l: [[0.44, 0.78], [0.448, 0.88]], k: [0.1, 0.1], r: [0.06, 0.045], c: SKIN },
    ],
  },
  plato: {
    depth: 6.32,
    parts: [
      { e: [0.262, 0.49], k: 0.240, r: [0.088, 0.102, 0.095], c: '#bdb7a8' },
      { l: [[0.14, 0.72], [0.1, 0.81]], k: [0.2, 0.2], r: [0.07, 0.06], c: '#5e5a50' },
    ],
  },
  crito: {
    depth: 5.45,
    parts: [
      { e: [0.752, 0.5], k: 0.260, r: [0.088, 0.102, 0.095], c: '#2a2018' },
      { l: [[0.735, 0.59], [0.645, 0.61]], k: [0.15, 0.5], r: [0.045, 0.038], c: SKIN },
    ],
  },
  'door-man': {
    depth: 7.35,
    parts: [
      { e: [0.33, 0.4], k: 0.190, r: [0.088, 0.102, 0.095], c: '#6a4a26' },
      { l: [[0.345, 0.43], [0.352, 0.38]], k: [0.15, 0.15], r: [0.05, 0.045], c: '#33415c' },
      { l: [[0.352, 0.38], [0.346, 0.335]], k: [0.15, 0.12], r: [0.04, 0.032], c: SKIN },
      { l: [[0.31, 0.62], [0.305, 0.78]], k: [0.15, 0.15], r: [0.08, 0.06], c: '#4c3220' },
    ],
  },
  'mourners-near': {
    depth: 6.28,
    parts: [
      { e: [0.787, 0.445], k: 0.25, r: [0.1, 0.11, 0.1], c: '#5a3a1e' },
      { l: [[0.9, 0.72], [0.91, 0.85]], k: [0.2, 0.2], r: [0.07, 0.05], c: '#3a2c20' },
      { l: [[0.84, 0.7], [0.88, 0.85]], k: [0.25, 0.25], r: [0.07, 0.05], c: '#3a2c20' },
    ],
  },
  'mourners-far': {
    depth: 7.0,
    parts: [
      { e: [0.757, 0.385], k: 0.22, r: [0.095, 0.11, 0.1], c: '#6a4a26' },
      { e: [0.782, 0.375], k: 0.22, r: [0.095, 0.11, 0.1], c: '#2a2018' },
      { e: [0.855, 0.38], k: 0.22, r: [0.1, 0.11, 0.1], c: '#cfc8bc' },
      { e: [0.912, 0.375], k: 0.22, r: [0.095, 0.11, 0.1], c: '#4a3020' },
      { l: [[0.975, 0.42], [0.985, 0.3]], k: [0.2, 0.2], r: [0.045, 0.035], c: '#7a2e1c' },
      { l: [[0.93, 0.6], [0.95, 0.8]], k: [0.22, 0.22], r: [0.09, 0.06], c: '#3a2418' },
    ],
  },
};

/** Builds the modelled body of figure `name` under its relief group. */
export function sculpt(a: AtelierContext, name: string, parent: THREE.Object3D): void {
  const s = SCULPT[name];
  if (!s) return;
  const g = new THREE.Group();
  g.name = `${name}:body`;
  parent.add(g);
  s.parts.forEach((p, i) => {
    if ('e' in p) {
      const c = a.pixel(p.e[0], p.e[1], s.depth + p.k);
      a.ellipsoid(`${name}:body-${i}`, [c.x, c.y, c.z], p.r, p.c, g);
    } else {
      const c0 = a.pixel(p.l[0][0], p.l[0][1], s.depth + p.k[0]);
      const c1 = a.pixel(p.l[1][0], p.l[1][1], s.depth + p.k[1]);
      const r0 = p.r[0] * LIMB;
      const r1 = p.r[1] * LIMB;
      a.limb(`${name}:limb-${i}`, [c0.x, c0.y, c0.z], [c1.x, c1.y, c1.z], r0, r1, p.c, g);
      a.ellipsoid(`${name}:joint-${i}`, [c1.x, c1.y, c1.z], [r1, r1, r1], p.c, g);
    }
  });
}

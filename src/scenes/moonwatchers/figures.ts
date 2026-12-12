import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Outline } from './trace';

/** First and last crossing of the outline with image row v. */
function span(o: Outline, v: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
    const [u0, v0] = o[j];
    const [u1, v1] = o[i];
    if (v0 > v === v1 > v) continue;
    const u = u0 + ((u1 - u0) * (v - v0)) / (v1 - v0);
    lo = Math.min(lo, u);
    hi = Math.max(hi, u);
  }
  return hi > lo ? [lo, hi] : null;
}

export interface LoftSpec {
  outline: Outline;
  /** image rows where the solid starts and ends */
  from: number;
  to: number;
  /** forward distance of its axis, metres */
  depth: number;
  /** depth radius as a share of the half width, and its ceiling in metres */
  round: number;
  most: number;
  /** depth of the hanging folds, share of the radius */
  folds?: number;
}

/**
 * A solid turned from a painted figure: at each image row its cross section is
 * an oval as wide as the traced contour, so from the painter's place it fills
 * the painted shape and from elsewhere it is one body, not a sheet. The paint
 * is carried round it from the painter's ray; the far side lies in shade.
 */
export function loft(a: AtelierContext, s: LoftSpec): THREE.BufferGeometry {
  const ROWS = 28;
  const SEG = 36;
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  let last: [number, number] = span(s.outline, s.from + (s.to - s.from) * 0.1) ?? [0.5, 0.5];
  for (let i = 0; i <= ROWS; i++) {
    const t = i / ROWS;
    const v = s.from + (s.to - s.from) * t;
    const e = span(s.outline, Math.min(s.to - 0.0008, Math.max(s.from + 0.0008, v))) ?? last;
    last = e;
    const l = a.pixel(e[0], v, s.depth);
    const r = a.pixel(e[1], v, s.depth);
    const half = l.distanceTo(r) / 2;
    const mid = l.add(r).multiplyScalar(0.5);
    // the ends close over instead of stopping in a flat disc
    const cap = i === 0 ? 0.25 : i === 1 ? 0.8 : 1;
    for (let j = 0; j <= SEG; j++) {
      const th = (j / SEG) * Math.PI * 2;
      const fold = 1 + (s.folds ?? 0) * t * (Math.sin(th * 7 + v * 40) * 0.6 + Math.sin(th * 13 + 1.7) * 0.4);
      const x = Math.cos(th);
      const z = Math.sin(th); // positive toward the painter
      const p = new THREE.Vector3(mid.x + x * half * cap * fold, mid.y, mid.z + z * Math.min(s.most, half * s.round) * cap * fold);
      pos.push(p.x, p.y, p.z);
      // paint from just inside the contour, so no sky is wrapped round the side
      const u = (e[0] + e[1]) / 2 + (x * (e[1] - e[0]) * 0.43);
      uv.push(u, 1 - v);
      const lit = (z > 0 ? 1 : 1 + z * 0.3) * (1 - Math.abs(x) * 0.12) * (0.93 + 0.5 * (fold - 1));
      col.push(lit, lit, lit);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < ROWS; i++)
    for (let j = 0; j < SEG; j++) {
      const q = i * (SEG + 1) + j;
      // wound to face outward: rows run downward, the angle runs from +x toward the painter
      idx.push(q, q + 1, q + SEG + 1, q + 1, q + SEG + 2, q + SEG + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

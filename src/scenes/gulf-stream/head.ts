import * as THREE from 'three';
import { loftRings, tint } from './geo';

/**
 * One coherent human head, sculpted as a single continuous surface rather than a heap of separate
 * brow/nose/lip/chin solids. Built in the head's own local frame:
 *   x = side  (ear to ear, +x his left)
 *   y = up    (chin below, crown above; the head joint sits near the brow at y≈0)
 *   z = face  (nape behind at −z, face forward at +z)
 *
 * Rings are stacked up the skull; each ring is an oval whose front half follows a side silhouette
 * (forehead → brow → nose bridge and tip → mouth → chin → under-jaw) blended smoothly across the
 * width, so the profile reads as one connected face. Narrow midline bumps (a tiny nose, a small lip
 * ridge) and gentle normalised recesses (orbits) and swells (cheekbones) ride on that surface without
 * ever detaching from it.
 */

type Tab = Array<[number, number]>;
/** piecewise-linear lookup over an ascending table, clamped at the ends */
function at(tab: Tab, y: number): number {
  if (y <= tab[0][0]) return tab[0][1];
  const last = tab[tab.length - 1];
  if (y >= last[0]) return last[1];
  for (let i = 1; i < tab.length; i++) {
    if (y <= tab[i][0]) {
      const [y0, v0] = tab[i - 1];
      const [y1, v1] = tab[i];
      return v0 + (v1 - v0) * ((y - y0) / (y1 - y0));
    }
  }
  return last[1];
}
const g1 = (x: number, mu: number, s: number) => Math.exp(-(((x - mu) / s) ** 2));

// local heights of the head (metres): under-jaw at the bottom, crown at the top
const Y_BOT = -0.1;
const Y_TOP = 0.113;

// half-width ear-to-ear: narrow at the chin, broad across the cheekbones and temples, round at the crown
const W: Tab = [
  [-0.1, 0.03],
  [-0.085, 0.046],
  [-0.06, 0.06],
  [-0.03, 0.07],
  [0.0, 0.076],
  [0.03, 0.079],
  [0.06, 0.077],
  [0.085, 0.074],
  [0.1, 0.065],
  [0.108, 0.052],
  [0.113, 0.03],
];
// how far forward the SIDE of the face reaches (the flatter cheek/jaw plane, off the midline)
const SIDE: Tab = [
  [-0.1, 0.02],
  [-0.085, 0.045],
  [-0.06, 0.058],
  [-0.03, 0.062],
  [0.0, 0.06],
  [0.03, 0.06],
  [0.06, 0.056],
  [0.09, 0.042],
  [0.12, 0.0],
];
// the midline silhouette: forehead, brow, bridge, lip ridge, chin (the sharp nose tip is added narrowly)
const MID: Tab = [
  [-0.1, 0.03],
  [-0.085, 0.078],
  [-0.062, 0.082],
  [-0.052, 0.087],
  [-0.042, 0.083],
  [-0.02, 0.09],
  [-0.005, 0.086],
  [0.015, 0.084],
  [0.03, 0.09],
  [0.055, 0.089],
  [0.08, 0.082],
  [0.1, 0.067],
  [0.108, 0.05],
  [0.113, 0.024],
];
// the back of the skull (most negative z): rounded occiput, tucking in under the jaw and at the crown
const BACK: Tab = [
  [-0.1, -0.02],
  [-0.085, -0.045],
  [-0.06, -0.08],
  [-0.03, -0.097],
  [0.0, -0.106],
  [0.03, -0.107],
  [0.06, -0.097],
  [0.085, -0.084],
  [0.1, -0.066],
  [0.108, -0.05],
  [0.113, -0.024],
];

export interface HeadColors {
  skin: string;
  skinLit: string;
  hair: string;
}

/** builds the head surface geometry in local (side, up, face) coordinates, tinted skin/hair */
export function headSurface(c: HeadColors): THREE.BufferGeometry {
  const RN = 44;
  const AN = 34;
  const rings: THREE.Vector3[][] = [];
  for (let r = 0; r <= RN; r++) {
    const y = Y_BOT + (r / RN) * (Y_TOP - Y_BOT);
    const w = at(W, y);
    const sd = at(SIDE, y);
    const fm = at(MID, y);
    const zb = at(BACK, y);
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < AN; j++) {
      const an = (j / AN) * Math.PI * 2;
      const ca = Math.cos(an); // lateral, −1 (his right) .. +1 (his left)
      const sa = Math.sin(an); // −1 nape .. +1 face
      const u = ca;
      const x = w * ca;
      // front face depth: broad midline silhouette, a narrow nose bump, subtle orbit and cheekbone
      const cwBroad = g1(u, 0, 0.62);
      const cwNose = g1(u, 0, 0.24);
      const nose = 0.016 * g1(y, -0.02, 0.021);
      const orbit = 0.012 * g1(y, 0.004, 0.016) * g1(Math.abs(u), 0.42, 0.17);
      const cheek = 0.006 * g1(y, -0.012, 0.02) * g1(Math.abs(u), 0.52, 0.18);
      const zf = sd + (fm - sd) * cwBroad + nose * cwNose - orbit + cheek;
      const z = sa >= 0 ? sa * zf : -sa * zb; // front reaches zf, nape reaches zb; sides meet at z≈0
      ring.push(new THREE.Vector3(x, y, z));
    }
    rings.push(ring);
  }
  const geo = loftRings(rings);

  const skin = new THREE.Color(c.skin);
  const skinLit = new THREE.Color(c.skinLit);
  const hair = new THREE.Color(c.hair);
  tint(geo, (p) => {
    const { x, y, z } = p;
    // close-cropped hair over the crown and the back of the skull, skin on the face
    const isHair = y > 0.058 - 0.08 * Math.min(0, z) || (z < -0.03 && y > -0.045);
    if (isHair) return hair.clone().multiplyScalar(0.82 + 0.36 * Math.sin(x * 280 + y * 90) ** 2);
    // warm side planes: lit toward the face, with modest painterly variation and restrained highlights
    const lit = THREE.MathUtils.clamp(0.34 + 0.34 * THREE.MathUtils.clamp(z * 5, 0, 1) + 0.12 * Math.sin(x * 55 + y * 44), 0, 1);
    const col = skin.clone().lerp(skinLit, lit);
    // a soft brow shadow and a lidded, slightly recessed eye — tint only, embedded in the one surface
    const front = THREE.MathUtils.clamp(z * 12 - 0.4, 0, 1);
    const eye = g1(Math.abs(x), 0.031, 0.015) * g1(y, 0.002, 0.009) * front;
    const browShade = g1(y, 0.028, 0.012) * g1(Math.abs(x), 0.0, 0.05) * front;
    // a faint lip line and the shadow of the mouth closure — tint only, never a separate solid
    const lip = g1(y, -0.05, 0.0055) * g1(Math.abs(x), 0.0, 0.026) * front;
    col.lerp(new THREE.Color('#241209'), THREE.MathUtils.clamp(eye * 0.7 + browShade * 0.25 + lip * 0.5, 0, 0.78));
    return col;
  });
  return geo;
}

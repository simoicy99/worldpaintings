import * as THREE from 'three';
import { cone, ellipsoid, frame, strands, type Prim } from './field';

/**
 * An anatomical quadruped (a draught horse, or with `cow` proportions the pasture's cattle) as
 * field primitives, built on joints given in world space. Scenes place the joints on the painted
 * animal itself (image point and depth), so the anatomy lands on the paint and only the visual
 * hull trims it. Parts: barrel, chest, shoulder and quarter masses, a laterally narrow neck with
 * its crest, a head of cranium, cheek, nasal bone and muzzle with eyes, ears and nostrils, legs
 * jointed at elbow or stifle, knee or hock, fetlock and pastern down to horn hooves, mane, forelock
 * and tail.
 */

export type P = THREE.Vector3;

export interface Leg {
  /** elbow (fore) or stifle (hind) */
  top: P;
  /** knee (fore) or hock (hind) */
  knee: P;
  fetlock: P;
  /** sole of the hoof */
  hoof: P;
  fore: boolean;
}

export interface QuadJoints {
  withers: P;
  back: P;
  croup: P;
  dock: P;
  /** point of the breast (front of the chest) */
  breast: P;
  /** the neck's centre line from its base to just below the poll */
  neck: P[];
  poll: P;
  muzzle: P;
  /** world direction the forehead faces (dorsal side of the head) */
  face: THREE.Vector3;
  /** the animal's left side (lateral axis): near legs lie this way or the other */
  left: THREE.Vector3;
  legs: Leg[];
  /** tail from the dock to the tip of the hair */
  tail?: P[];
}

export interface QuadRegions {
  coat: number;
  mane: number;
  hoof: number;
  eye: number;
  /** muzzle skin, nostrils */
  muzzle: number;
}

export interface QuadOpts {
  /** 1 = a 1.65 m Percheron */
  scale?: number;
  cow?: boolean;
  /** flowing mane on the crest (horses) */
  mane?: boolean;
  /** hair over the pasterns */
  feather?: boolean;
  /** horns (cows): tip offsets in head frame [side, up, fwd] */
  horns?: boolean;
  /** horses only: tapered cheek, slim leather bridle, dark pointed ears (opt-in) */
  bridle?: boolean;
}

const V = () => new THREE.Vector3();

export function quadPrims(j: QuadJoints, R: QuadRegions, o: QuadOpts = {}): Prim[] {
  const s = o.scale ?? 1;
  const cow = !!o.cow;
  const out: Prim[] = [];
  const coat = { region: R.coat };
  const L = j.left.clone().normalize();

  /* ----- trunk: barrel ellipsoids hung below the spine ----- */
  const spine = [j.withers, j.back, j.croup];
  const spDir = j.withers.clone().sub(j.croup).normalize();
  // the body's own up: perpendicular to the spine and the lateral axis
  const bodyUp = new THREE.Vector3().crossVectors(L, spDir).normalize();
  if (bodyUp.y < 0) bodyUp.negate();
  const axes = (fwd: THREE.Vector3): [THREE.Vector3, THREE.Vector3, THREE.Vector3] => {
    const f = fwd.clone().normalize();
    const side = L.clone().addScaledVector(f, -L.dot(f)).normalize();
    const up = new THREE.Vector3().crossVectors(f, side).normalize();
    if (up.dot(bodyUp) < 0) up.negate();
    return [side, up, f];
  };
  const bAx = axes(spDir);
  const drop = (cow ? 0.36 : 0.34) * s;
  const ribs = [
    // [point along croup→withers (0..1), half length, half height, half width]
    [0.08, 0.32, 0.36, cow ? 0.36 : 0.32],
    [0.38, 0.38, cow ? 0.42 : 0.39, cow ? 0.42 : 0.36],
    [0.68, 0.36, cow ? 0.42 : 0.4, cow ? 0.38 : 0.35],
    [0.95, 0.28, 0.36, 0.3],
  ];
  const along = (t: number) => j.croup.clone().lerp(j.withers, t);
  for (const [t, a, h, w] of ribs) {
    const c = along(t).addScaledVector(bAx[1], -drop);
    out.push(ellipsoid(c, [w * s, h * s, a * s], { ...coat, k: 0.12, axes: bAx }));
  }
  // the withers stand up over the shoulder blades, the bony line the back falls from
  if (!cow) out.push(ellipsoid(j.withers.clone().addScaledVector(bAx[1], 0.02 * s), [0.14 * s, 0.14 * s, 0.22 * s], { ...coat, k: 0.1, axes: bAx }));
  // the spine's own ridge so the back line follows the joints
  for (let i = 0; i + 1 < spine.length; i++) out.push(cone(spine[i].clone().addScaledVector(bAx[1], -0.06 * s), spine[i + 1].clone().addScaledVector(bAx[1], -0.06 * s), 0.12 * s, 0.12 * s, { ...coat, k: 0.08 }));
  // breast and the shoulder masses
  out.push(ellipsoid(j.breast.clone().addScaledVector(bAx[2], -0.1 * s), [0.27 * s, 0.26 * s, 0.2 * s], { ...coat, k: 0.12, axes: bAx }));
  // quarters: the round hip and thigh either side of the croup
  for (const sg of [-1, 1]) {
    out.push(ellipsoid(j.croup.clone().addScaledVector(bAx[1], -0.3 * s).addScaledVector(bAx[0], sg * 0.13 * s).addScaledVector(bAx[2], -0.06 * s), [0.2 * s, 0.33 * s, 0.3 * s], { ...coat, k: 0.1, axes: bAx }));
    out.push(ellipsoid(j.withers.clone().addScaledVector(bAx[1], -0.36 * s).addScaledVector(bAx[0], sg * 0.15 * s).addScaledVector(bAx[2], -0.06 * s), [0.16 * s, 0.32 * s, 0.22 * s], { ...coat, k: 0.1, axes: bAx }));
  }
  if (cow) {
    // the hook bones and the pin bones of a cow's flat-topped quarters
    for (const sg of [-1, 1]) {
      out.push(ellipsoid(j.croup.clone().addScaledVector(bAx[0], sg * 0.22 * s).addScaledVector(bAx[2], 0.22 * s).addScaledVector(bAx[1], -0.06 * s), [0.07 * s, 0.07 * s, 0.08 * s], { ...coat, k: 0.08 }));
      out.push(ellipsoid(j.dock.clone().addScaledVector(bAx[0], sg * 0.09 * s).addScaledVector(bAx[1], -0.12 * s), [0.06 * s, 0.07 * s, 0.06 * s], { ...coat, k: 0.07 }));
    }
  }
  // dock and the tail
  out.push(cone(j.croup, j.dock, 0.13 * s, 0.07 * s, { ...coat, k: 0.06 }));
  if (j.tail && j.tail.length > 1) {
    for (let i = 0; i + 1 < j.tail.length; i++) {
      const t0 = i / (j.tail.length - 1);
      const t1 = (i + 1) / (j.tail.length - 1);
      // a horse's tail is slim at the dock and full toward the tip
      const r0 = cow ? 0.03 * s : (0.065 + 0.03 * t0) * s;
      const r1 = cow ? (i + 2 === j.tail.length ? 0.06 * s : 0.025 * s) : (0.065 + 0.03 * t1) * s;
      const dir = j.tail[i + 1].clone().sub(j.tail[i]);
      out.push(cone(j.tail[i], j.tail[i + 1], r0, r1, { region: cow && i + 2 < j.tail.length ? R.coat : R.mane, k: 0.03, disp: cow ? undefined : strands(dir, 160, 0.008, i) }));
      if (cow) continue;
      // two falls of hair either side of the centre line, so the tail has body from behind
      for (const sg of [-1, 1]) {
        const o0 = L.clone().multiplyScalar(sg * (0.035 + 0.02 * t0) * s);
        const o1 = L.clone().multiplyScalar(sg * (0.035 + 0.02 * t1) * s);
        out.push(cone(j.tail[i].clone().add(o0), j.tail[i + 1].clone().add(o1), r0 * 0.7, r1 * 0.7, { region: R.mane, k: 0.03, disp: strands(dir, 140, 0.008, i + 3 * sg) }));
      }
    }
  }

  /* ----- neck: laterally narrow, deep at the base ----- */
  const nk = [j.withers.clone().lerp(j.breast, 0.45), ...j.neck, j.poll];
  for (let i = 0; i + 1 < nk.length; i++) {
    const t = i / (nk.length - 1);
    const a = nk[i];
    const b = nk[i + 1];
    const dir = b.clone().sub(a);
    const len = dir.length();
    dir.normalize();
    const ax = axes(dir);
    // dorsal of the neck: toward the crest (away from the breast side)
    const depthR = ((cow ? 0.3 : 0.28) - 0.13 * t) * s;
    const sideR = ((cow ? 0.2 : 0.17) - 0.07 * t) * s;
    // bridle horses: the upper neck narrows toward the poll (to about 55% of its depth there), so the ears stand proud of it
    const taper = (u: number): number => (o.bridle && !cow ? 1 - 0.45 * u : 1);
    const N1 = nk.length - 1;
    const n = Math.max(2, Math.ceil(len / (0.12 * s)));
    for (let k = 0; k <= n; k++) {
      const p = a.clone().lerp(b, k / n);
      const f = taper(t + k / n / N1);
      out.push(ellipsoid(p, [sideR * f, depthR * f, Math.max(sideR * f, len / n)], { ...coat, k: 0.1, axes: ax }));
    }
    // crest and mane along the dorsal edge
    if (o.mane && !cow) {
      const f = taper(t + 0.5 / N1);
      const up = ax[1].clone();
      // the mane lies on the side of the neck facing away from the breast
      const toBreast = j.breast.clone().sub(p0(a, b));
      if (up.dot(toBreast) > 0) up.negate();
      const m0 = a.clone().addScaledVector(up, depthR * f * 0.85);
      const m1 = b.clone().addScaledVector(up, depthR * f * 0.75);
      out.push(cone(m0, m1, 0.07 * s * f, 0.06 * s * f, { region: R.mane, k: 0.04, disp: strands(up.clone().add(dir.clone().multiplyScalar(0.3)), 140, 0.012, i * 3.1) }));
      const hang = m0.clone().lerp(m1, 0.5).addScaledVector(L, 0.07 * s).addScaledVector(up, -0.05 * s);
      out.push(ellipsoid(hang, [0.03 * s * f, 0.11 * s * f, Math.max(0.05, len * 0.45)], { region: R.mane, k: 0.04, axes: ax, disp: strands(up, 120, 0.01, i) }));
    }
  }

  /* ----- head ----- */
  const hd = j.muzzle.clone().sub(j.poll);
  const HL = hd.length();
  hd.normalize();
  const fUp = j.face.clone().addScaledVector(hd, -j.face.dot(hd)).normalize();
  const hSide = new THREE.Vector3().crossVectors(hd, fUp).normalize();
  const hAx: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [hSide, fUp, hd];
  const at = (t: number, up = 0, side = 0) => j.poll.clone().addScaledVector(hd, t * HL).addScaledVector(fUp, up * s).addScaledVector(hSide, side * s);
  // cranium, cheeks and jaw, the long nasal bone, the muzzle
  out.push(ellipsoid(at(0.14, -0.02), [(cow ? 0.13 : 0.105) * s, 0.1 * s, 0.13 * s], { ...coat, k: 0.05, axes: hAx }));
  out.push(ellipsoid(at(0.36, -0.07), [(cow ? 0.12 : 0.1) * s, 0.12 * s, 0.15 * s], { ...coat, k: 0.06, axes: hAx }));
  out.push(cone(at(0.2, 0.02), at(0.86, -0.01), (cow ? 0.1 : 0.075) * s, (cow ? 0.085 : 0.06) * s, { ...coat, k: 0.06 }));
  // o.bridle is set only for the white rearing horse: a fuller muzzle bulb (x1.2)
  const mb = o.bridle && !cow ? 1.2 : 1;
  out.push(ellipsoid(at(0.9, -0.04), [(cow ? 0.1 : 0.075) * s * mb, (cow ? 0.08 : 0.075) * s * mb, 0.08 * s * mb], { region: R.muzzle, k: 0.04, axes: hAx }));
  if (o.bridle && !cow) {
    // a tapered cheek and jaw under the cranium, so the skull is not dwarfed by the neck
    for (const sg of [-1, 1]) out.push(ellipsoid(at(0.5, -0.13, sg * 0.07), [0.065 * s, 0.07 * s, 0.11 * s], { ...coat, k: 0.04, axes: hAx }));
    // dark accent on each nostril
    for (const sg of [-1, 1]) out.push(ellipsoid(at(0.98, 0.0, sg * 0.04), [0.012 * s, 0.02 * s, 0.014 * s], { region: R.eye, k: 0.004, axes: hAx }));
    // the bridle (browband, noseband, cheek straps) is drawn as surface straps in tack.ts, not as geometry here
    for (const sg of [-1, 1]) {
      // dark inner ear pointing up and out, contrasting with the coat
      const eb = at(0.06, 0.04, sg * 0.05);
      const etip = eb.clone().addScaledVector(fUp, 0.05 * s).addScaledVector(hd, -0.12 * s).addScaledVector(hSide, sg * 0.03 * s);
      out.push(cone(eb.clone().addScaledVector(fUp, 0.02 * s), etip, 0.02 * s, 0.004 * s, { region: R.muzzle, k: 0.008 }));
    }
  }
  for (const sg of [-1, 1]) {
    // eyes, set out under a bony brow
    out.push(ellipsoid(at(0.3, 0.02, sg * (cow ? 0.115 : 0.095)), [0.024 * s, 0.022 * s, 0.03 * s], { region: R.eye, k: 0.008, axes: hAx }));
    out.push(ellipsoid(at(0.27, 0.05, sg * (cow ? 0.105 : 0.085)), [0.03 * s, 0.02 * s, 0.045 * s], { ...coat, k: 0.02, axes: hAx }));
    // nostrils
    out.push(ellipsoid(at(0.97, 0.0, sg * 0.04), [0.016 * s, 0.024 * s, 0.02 * s], { region: R.eye, k: 0.006, axes: hAx }));
    // ears: from the poll, up and out (cows: out to the side, under the horns)
    const eb = at(0.06, 0.04, sg * (cow ? 0.1 : 0.05));
    const tip = cow
      ? eb.clone().addScaledVector(hSide, sg * 0.17 * s).addScaledVector(hd, 0.04 * s).addScaledVector(fUp, -0.02 * s)
      : eb.clone().addScaledVector(fUp, (o.bridle ? 0.075 : 0.05) * s).addScaledVector(hd, -0.12 * s).addScaledVector(hSide, sg * 0.03 * s);
    out.push(cone(eb, tip, (cow ? 0.045 : 0.035) * s, 0.01 * s, { ...coat, k: 0.015 }));
    if (cow && o.horns) {
      const hb = at(0.02, 0.07, sg * 0.08);
      const ht = hb.clone().addScaledVector(hSide, sg * 0.16 * s).addScaledVector(fUp, 0.12 * s).addScaledVector(hd, 0.03 * s);
      out.push(cone(hb, ht, 0.032 * s, 0.008 * s, { region: R.hoof, k: 0.01 }));
    }
  }
  if (o.mane && !cow) out.push(ellipsoid(at(0.1, 0.1), [0.06 * s, 0.03 * s, 0.09 * s], { region: R.mane, k: 0.03, axes: hAx, disp: strands(hd, 150, 0.008) }));
  if (cow) {
    // dewlap under the throat
    const th = at(0.35, -0.16);
    out.push(ellipsoid(th.clone().lerp(j.breast, 0.5), [0.07 * s, 0.22 * s, 0.14 * s], { ...coat, k: 0.12, axes: bAx }));
  }

  /* ----- legs ----- */
  for (const g of j.legs) {
    const top = g.top;
    const fore = g.fore;
    // the upper limb grows out of the body: forearm from the elbow, gaskin from the stifle
    const root = fore ? top.clone().addScaledVector(bAx[1], 0.28 * s) : top.clone().addScaledVector(bAx[1], 0.22 * s).addScaledVector(bAx[2], -0.08 * s);
    out.push(cone(root, top, (fore ? 0.15 : 0.17) * s, (fore ? 0.12 : 0.13) * s, { ...coat, k: 0.08 }));
    out.push(cone(top, g.knee, (fore ? 0.105 : 0.11) * s, 0.06 * s, { ...coat, k: 0.04 }));
    // knee or hock: the bony joint, the point of the hock standing out behind
    out.push(ellipsoid(g.knee, [0.065 * s, 0.07 * s, 0.065 * s], { ...coat, k: 0.025 }));
    if (!fore) {
      const back = g.knee.clone().sub(g.fetlock).cross(L).normalize();
      if (back.dot(spDir) > 0) back.negate();
      out.push(ellipsoid(g.knee.clone().addScaledVector(back, 0.05 * s).addScaledVector(g.knee.clone().sub(g.fetlock).normalize(), 0.03 * s), [0.035 * s, 0.04 * s, 0.035 * s], { ...coat, k: 0.02 }));
    }
    out.push(cone(g.knee, g.fetlock, (cow ? 0.05 : 0.048) * s, (cow ? 0.042 : 0.045) * s, { ...coat, k: 0.02 }));
    out.push(ellipsoid(g.fetlock, [0.055 * s, 0.055 * s, 0.055 * s], { ...coat, k: 0.02 }));
    // pastern and hoof: the horn wall flares to the sole
    const pd = g.hoof.clone().sub(g.fetlock);
    const coronet = g.fetlock.clone().addScaledVector(pd, 0.6);
    out.push(cone(g.fetlock, coronet, 0.045 * s, 0.05 * s, { ...coat, k: 0.015 }));
    if (cow) {
      // cloven: two claws
      for (const sg of [-1, 1]) out.push(cone(coronet.clone().addScaledVector(L, sg * 0.018 * s), g.hoof.clone().addScaledVector(L, sg * 0.022 * s), 0.03 * s, 0.032 * s, { region: R.hoof, k: 0.008 }));
    } else {
      out.push(cone(coronet, g.hoof, 0.058 * s, 0.07 * s, { region: R.hoof, k: 0.01 }));
      if (o.feather) out.push(cone(g.fetlock.clone().lerp(coronet, 0.2), coronet.clone().lerp(g.hoof, 0.4), 0.06 * s, 0.075 * s, { region: R.mane, k: 0.02, disp: strands(pd, 180, 0.01) }));
    }
  }
  return out;
}

const p0 = (a: P, b: P) => a.clone().lerp(b, 0.5);
void V;

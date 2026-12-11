import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { T, WOOD, type UV } from './traces';
import { bovine, makeCoat, tracedLeg, type CoatSpec } from './cattle';
import { Sculpt, cover, ring, type Cover, type Fit } from './sculpt';
import { foot, groundDepth, paintTube, type Shop } from './util';

/**
 * The mother and her five calves. Every animal is assembled from separately traced volumes:
 * a trunk (with the head where it lies in the same plane) and one volume per leg, each leg
 * standing at the depth where its own painted hoof meets the ground, so the four legs of a
 * calf are four real posts with air between them. The traced volumes carry the painting on
 * the painter's side only; behind that surface each animal is finished as sculpted anatomy
 * (see cattle.ts), fitted inside its own silhouette so the easel view is unchanged. The cow's
 * barrel and hindquarters, hidden from the easel by her own chest, are modelled outright.
 */

const HIDE = {
  cow: '#8f5424',
  a: '#74401e',
  b: '#9a6a30',
  c: '#94642c',
  d: '#5a2a14',
  e: '#9c733a',
  far: '#74481f',
};

const COAT: Record<string, CoatSpec> = {
  cow: { base: '#9c5a26', dark: '#6a3816', light: '#c48e4a', belly: '#a67848', sock: '#b48e5c', cool: '#7c5a40', seed: 1, paint: 0.3, swatch: { box: [0.432, 0.37, 0.472, 0.465], w: 0.25, h: 0.48 } },
  a: { base: '#7a4420', dark: '#48240f', light: '#a8703a', belly: '#8a6238', sock: '#bc9c6c', cool: '#5c4032', seed: 2, swatch: { box: [0.225, 0.53, 0.3, 0.62], w: 0.34, h: 0.33 } },
  b: { base: '#a8702e', dark: '#7a481a', light: '#d2a25a', belly: '#d8c08c', sock: '#cca96c', cool: '#806040', seed: 3, swatch: { box: [0.36, 0.5, 0.46, 0.59], w: 0.48, h: 0.35 } },
  c: { base: '#a06a2c', dark: '#72421a', light: '#c89650', belly: '#bea070', sock: '#b89460', cool: '#7c5c3c', seed: 4, swatch: { box: [0.49, 0.505, 0.525, 0.6], w: 0.21, h: 0.42 } },
  d: { base: '#5e2c14', dark: '#32160a', light: '#8c4c20', belly: '#6a3a1c', sock: '#7c4c26', cool: '#42282c', seed: 5, swatch: { box: [0.64, 0.52, 0.76, 0.62], w: 0.5, h: 0.33 } },
};

/** Depth at which a traced leg stands: the ground under the middle of its hoof. */
function hoofDepth(a: AtelierContext, outline: UV[]): number {
  const f = foot(outline);
  let u = 0;
  let n = 0;
  for (const p of outline) {
    if (p[1] > f[1] - 0.012) {
      u += p[0];
      n++;
    }
  }
  return groundDepth(a, u / n, f[1]);
}

interface Leg {
  g: THREE.Group;
  key: string;
  depth: number;
  /** where the hoof stands */
  at: THREE.Vector3;
}

/** The painted face of a leg: bulged toward the painter, closed just behind the paint. */
const COVERS: Cover[] = [];

function leg(a: AtelierContext, name: string, key: string, color: string, front = 0.05): Leg {
  const outline = T[key];
  const depth = hoofDepth(a, outline);
  const g = a.relief({ name, outline, depth, thickness: front + 0.02, color, shape: 'rounded', relief: front / (front + 0.02) });
  COVERS.push(cover(outline, depth));
  const f = foot(outline);
  return { g, key, depth, at: a.pixel(f[0], f[1], depth) };
}

interface Standing {
  body: THREE.Group;
  /** the painted plane of the trunk */
  depth: number;
  legs: Leg[];
  lo: number;
  hi: number;
}

/** Painted trunk over its legs: `front` metres of modelling toward the painter, closed behind the plane. */
function standing(a: AtelierContext, name: string, bodyKey: string, legKeys: string[], color: string, front: number, shift = 0, plane?: (lo: number, hi: number) => number): Standing {
  const legs = legKeys.map((k) => leg(a, `${name}:leg-${k}`, k, color));
  const depths = legs.map((l) => l.depth);
  const lo = Math.min(...depths);
  const hi = Math.max(...depths);
  const depth = plane ? plane(lo, hi) : (lo + hi) / 2 + shift;
  const body = a.relief({ name: `${name}:trunk`, outline: T[bodyKey], depth, thickness: front + 0.04, color, shape: 'rounded', relief: front / (front + 0.04) });
  COVERS.push(cover(T[bodyKey], depth));
  for (const l of legs) body.add(l.g);
  return { body, depth, legs, lo, hi };
}

const mid = (p: THREE.Vector3, q: THREE.Vector3): THREE.Vector3 => p.clone().add(q).multiplyScalar(0.5);

export function buildHerd(S: Shop): void {
  const a = S.a;
  COVERS.length = 0;
  /** anatomy is sculpted once every painted surface is in place */
  const later: Array<() => void> = [];
  const outlines = (...keys: string[]): UV[][] => keys.map((k) => T[k]);
  const heightAt = (u: number, v: number, depth: number, over: THREE.Vector3): number => a.pixel(u, v, depth).y - a.ground(over.x, over.z);
  const blockBody = (p: THREE.Vector3, q: THREE.Vector3, r: number): void => {
    for (let i = 0; i <= 3; i++) a.block(p.x + ((q.x - p.x) * i) / 3, p.z + ((q.z - p.z) * i) / 3, r);
  };

  /* ---------------- reclining calf (nearest) ---------------- */
  const eDepth = groundDepth(a, 0.754, 0.836) + 0.14;
  const lying = a.relief({ name: 'calf:reclining', outline: T.eBody, depth: eDepth, thickness: 0.5, color: HIDE.e, shape: 'rounded', relief: 0.36 });
  a.mark('lying', lying, a.pixel(0.835119, 0.694074, eDepth - 0.12));

  /* ---------------- dark calf, three-quarter view, head nearest ---------------- */
  const d = standing(a, 'calf:dark', 'dBody', ['dF1', 'dF2', 'dH1', 'dH2'], HIDE.d, 0.2, 0.04);
  const dHeadDepth = d.depth - 0.3;
  const dHead = a.relief({ name: 'calf:dark:head', outline: T.dHead, depth: dHeadDepth, thickness: 0.19, color: HIDE.d, shape: 'rounded', relief: 0.8 });
  d.body.add(dHead);
  COVERS.push(cover(T.dHead, dHeadDepth));
  paintTube(S, 'calf:dark:tail', WOOD.tailD);
  later.push(() => {
    const sc = new Sculpt(a, 'calf:dark:anatomy', COVERS);
    const coat = makeCoat(a, COAT.d);
    const fore = mid(d.legs[0].at, d.legs[1].at);
    const hind = mid(d.legs[2].at, d.legs[3].at);
    const fit: Fit = { allow: outlines('dBody'), minDepth: d.depth };
    const k = bovine(sc, a, {
      hind,
      fore,
      height: heightAt(0.655, 0.507, (d.legs[0].depth + d.legs[1].depth) / 2, fore),
      coat,
      fit,
      tail: false,
      head: {
        poll: a.pixel(0.598, 0.48, dHeadDepth + 0.14),
        muzzle: a.pixel(0.568, 0.536, dHeadDepth + 0.03),
        fit: { allow: outlines('dHead'), minDepth: dHeadDepth },
        muzzleColor: '#5a4038',
      },
    });
    for (const l of d.legs) tracedLeg(sc, a, T[l.key], l.depth, k.f, k.s, coat);
    sc.build(d.body);
    blockBody(hind, fore, 0.2);
  });

  /* ---------------- tawny calf in the middle, side on ---------------- */
  const b = standing(a, 'calf:tawny', 'bBody', ['bFF', 'bFN', 'bHN', 'bHF'], HIDE.b, 0.18);
  a.mark('tawny', b.body, a.pixel(0.467262, 0.568148, b.depth - 0.16));
  later.push(() => {
    const sc = new Sculpt(a, 'calf:tawny:anatomy', COVERS);
    const coat = makeCoat(a, COAT.b);
    const fore = mid(b.legs[0].at, b.legs[1].at);
    const hind = mid(b.legs[2].at, b.legs[3].at);
    const fit: Fit = { allow: outlines('bBody'), minDepth: b.depth };
    const k = bovine(sc, a, {
      hind,
      fore,
      height: heightAt(0.4, 0.5, b.depth, fore),
      coat,
      fit,
      tail: false,
      head: { poll: a.pixel(0.338, 0.49, b.depth + 0.1), muzzle: a.pixel(0.304, 0.513, b.depth + 0.04), muzzleColor: '#8a6a58' },
    });
    for (const l of b.legs) tracedLeg(sc, a, T[l.key], l.depth, k.f, k.s, coat);
    sc.build(b.body);
    blockBody(hind, fore, 0.2);
  });

  /* ---------------- calf behind, chin over the tawny calf's back ---------------- */
  const c = standing(a, 'calf:behind', 'cBody', ['cH1', 'cH2'], HIDE.c, 0.18, 0.12);
  const cHead = a.relief({ name: 'calf:behind:head', outline: T.cHead, depth: c.depth + 0.02, thickness: 0.17, color: HIDE.c, shape: 'rounded', relief: 0.76 });
  c.body.add(cHead);
  COVERS.push(cover(T.cHead, c.depth + 0.02));
  later.push(() => {
    const sc = new Sculpt(a, 'calf:behind:anatomy', COVERS);
    const coat = makeCoat(a, COAT.c);
    const hind = mid(c.legs[0].at, c.legs[1].at);
    // its forelegs stand hidden from the easel behind the tawny calf's hindquarters
    const fore = a.pixel(0.497, 0.59, c.depth + 0.05).add(new THREE.Vector3(0, 0, -0.1));
    const fit: Fit = { allow: outlines('cBody'), minDepth: c.depth };
    const k = bovine(sc, a, {
      hind,
      fore,
      height: heightAt(0.56, 0.503, c.depth, hind),
      coat,
      fit,
      tail: { swing: 0.04, fit: { minDepth: c.depth } },
      legs: [
        { hind: false, side: 1, fit: { minDepth: c.depth } },
        { hind: false, side: -1, step: -0.12, fit: { minDepth: c.depth } },
      ],
      head: {
        poll: a.pixel(0.453, 0.476, c.depth + 0.12),
        muzzle: a.pixel(0.408, 0.485, c.depth + 0.08),
        fit: { allow: outlines('cHead'), minDepth: c.depth + 0.02 },
        muzzleColor: '#8a6a58',
      },
    });
    for (const l of c.legs) tracedLeg(sc, a, T[l.key], l.depth, k.f, k.s, coat);
    sc.build(c.body);
    blockBody(hind, fore, 0.2);
  });

  /* ---------------- dark calf seen from behind, on the left ---------------- */
  const r = standing(a, 'calf:rear-view', 'aBody', ['aRL', 'aFL', 'aRR', 'aFR'], HIDE.a, 0.2, 0.1);
  later.push(() => {
    const sc = new Sculpt(a, 'calf:rear-view:anatomy', COVERS);
    const coat = makeCoat(a, COAT.a);
    const hind = mid(r.legs[0].at, r.legs[2].at);
    const fore = mid(r.legs[1].at, r.legs[3].at);
    const foreDepth = (r.legs[1].depth + r.legs[3].depth) / 2;
    const fit: Fit = { allow: outlines('aBody'), minDepth: r.depth };
    const k = bovine(sc, a, {
      hind,
      fore,
      height: heightAt(0.262, 0.53, r.lo, hind) / 0.955,
      coat,
      fit,
      tail: false,
      head: { poll: a.pixel(0.268, 0.514, foreDepth + 0.3), muzzle: a.pixel(0.258, 0.552, foreDepth + 0.5), muzzleColor: '#6a4c40' },
    });
    for (const l of r.legs) tracedLeg(sc, a, T[l.key], l.depth, k.f, k.s, coat);
    sc.build(r.body);
    blockBody(hind, fore, 0.2);
  });

  /* ---------------- the mother, behind the pole ---------------- */
  const headDepth = 6.55;
  const cow = a.group('cow:mother');
  const head = a.relief({ name: 'cow:head', outline: T.cowHead, depth: headDepth, thickness: 0.3, color: HIDE.cow, shape: 'rounded', relief: 0.73 });
  cow.add(head);
  COVERS.push(cover(T.cowHead, headDepth));
  for (const [name, key] of [
    ['cow:ear-left', 'cowEarL'],
    ['cow:ear-right', 'cowEarR'],
  ] as const) {
    head.add(a.relief({ name, outline: T[key], depth: headDepth + 0.1, thickness: 0.06, color: '#93603c', shape: 'rounded', relief: 0.5, base: false }));
  }
  paintTube(S, 'cow:horn-left', WOOD.hornL);
  paintTube(S, 'cow:horn-right', WOOD.hornR);
  a.mark('mother', head, a.pixel(0.393452, 0.312593, headDepth));

  const chestDepth = 6.98;
  const chest = a.relief({ name: 'cow:chest', outline: T.cowChest, depth: chestDepth, thickness: 0.42, color: HIDE.cow, shape: 'rounded', relief: 0.8 });
  cow.add(chest);
  COVERS.push(cover(T.cowChest, chestDepth));
  const foreleg = leg(a, 'cow:foreleg-right', 'cowLeg', '#9a7444', 0.06);
  cow.add(foreleg.g);
  later.push(() => {
    // barrel, hindquarters and the three legs the painter could not see
    const sc = new Sculpt(a, 'cow:anatomy', COVERS);
    const coat = makeCoat(a, COAT.cow);
    const cx = a.pixel(0.405, 0.42, chestDepth).x;
    const fore = new THREE.Vector3(cx, 0, -(foreleg.depth + 0.12));
    const hind = new THREE.Vector3(cx + 0.04, 0, -(chestDepth + 1.25));
    const fit: Fit = { allow: outlines('cowChest'), minDepth: chestDepth };
    const k = bovine(sc, a, {
      hind,
      fore,
      height: 1.42,
      girth: 1.3,
      cow: true,
      coat,
      fit,
      tail: { swing: 0.1, fit: { minDepth: chestDepth } },
      legs: [
        { hind: false, side: 1, fit: { minDepth: chestDepth } },
        { hind: true, side: 1, step: 0.03, fit: { minDepth: chestDepth } },
        { hind: true, side: -1, step: -0.05, fit: { minDepth: chestDepth } },
      ],
      head: {
        poll: a.pixel(0.393, 0.34, headDepth + 0.3),
        muzzle: a.pixel(0.391, 0.447, headDepth + 0.04),
        fit: { allow: outlines('cowHead'), minDepth: headDepth },
        muzzleColor: '#b08a80',
      },
    });
    // the traced foreleg, rounded behind and carried up into the shoulder
    tracedLeg(sc, a, T.cowLeg, foreleg.depth, k.f, k.s * 0.9, coat);
    const knee = a.pixel(0.343, 0.588, foreleg.depth + 0.04);
    const elbow = k.at(1.0, 0.6, -0.14);
    sc.tube([ring(knee, 0.05, 0.045), ring(knee.clone().lerp(elbow, 0.5), 0.075, 0.06), ring(elbow, 0.11, 0.08)], 10, k.f, coat.leg(a.ground(knee.x, knee.z), k.s), {
      fit: { minDepth: foreleg.depth },
    });
    sc.build(cow);
    for (let i = 0; i <= 4; i++) a.block(cx, fore.z + ((hind.z - 0.3 - fore.z) * i) / 4, 0.36);
  });

  for (const job of later) job();

  /* ---------------- the herd coming down the far hillside ---------------- */
  const far: Array<[string, string, number]> = [
    ['herd:far-1', 'farCow1', 30],
    ['herd:far-2', 'farCow2', 42],
    ['herd:far-3', 'farCow3', 58],
    ['herd:ridge', 'ridgeCow', 56],
  ];
  for (const [name, key, cap] of far) {
    const f = foot(T[key]);
    const depth = Math.min(cap, groundDepth(a, f[0], f[1]));
    const g = a.relief({ name, outline: T[key], depth, thickness: 0.55, color: HIDE.far, shape: 'rounded', relief: 0.5, base: false });
    // the fifth pre-measured point (0.7804, 0.2585) lies on this cow standing on the ridge
    if (key === 'ridgeCow') a.mark('fence', g, a.pixel(0.780357, 0.258519, depth - 0.1));
  }
}

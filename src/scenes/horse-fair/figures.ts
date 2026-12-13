import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { blockFootprint, Canvas, inflate, Outline, surfaceOnRay, type RegionPaint } from './canvas';
import { chain, ellipsoid, Field, frame, cone, type Prim } from './field';
import { quadPrims, type QuadJoints } from './quad';
import * as T from './traces';
import type { Ring } from './traces';
import { addWhiteHorseDetails } from './tack';

/**
 * Bonheur's procession as sculpted bodies wearing her paint.
 *
 * Each horse and man is a closed form carved to the painter's view of its traced outline: every
 * limb round and as thick in depth as it is painted wide, at the depth where its hooves or feet
 * meet the dust (canvas.ts, inflate). On that body go the parts the painter could not show from
 * his one place: eyes and the far ear of the principal horses, the second foreleg of the rearing
 * white horse and the black's forelegs folded under its chest, hooves of horn, the backs of the
 * men's heads in hair or cap, their eyes. All of it stays inside the visual hull of the figures
 * that hide it, so the opening is the canvas; walking round, the forms keep Bonheur's colours on
 * their own surfaces (the canvas where she saw them, carried round where she did not).
 */

/** regions */
export const COAT = 0;
export const EYE = 1;
export const HOOF = 2;
export const HAIR = 3;
export const SKIN = 4;
export const MANE = 5;
export const MUZZLE = 6;

export interface Figure {
  name: string;
  ring: Ring;
  depth: number;
  /** depth half-thickness over painted half-width */
  k: number;
  kind: 'horse' | 'man';
  color: string;
  /** image boxes [u0, v0, u1, v1, k] where the form is thinner or rounder than k (a horse's head and neck are narrow) */
  zones?: Array<[number, number, number, number, number]>;
  /** hidden body masses behind the painted plane: [u, v, extra depth, rx, ry, rz] (the barrel of a horse seen end-on) */
  mass?: [number, number, number, number, number, number];
  /** an anatomical body on joints placed on the painted animal (quad.ts); the inflated form then only fills what it misses */
  rig?: (J: (u: number, v: number, d: number) => THREE.Vector3, G: (u: number, v: number) => number) => QuadJoints;
  /** walk blocks under its lower body */
  base?: boolean;
  /** further outlines (nearer figures) the hidden parts may sit behind */
  behind?: Ring[];
  /** extra limbs given in (u, v, forward depth) joints with radii, hidden inside the figures' hull */
  limbs?: Array<{ at: Array<[number, number, number]>; r: number[]; region?: number }>;
  /** horse eye (near side), far ear: image points on the painted head */
  eye?: [number, number];
  ear?: [number, number];
  /** a man's head: centre (u, v), radius metres, hair or cap colour, face toward the painter or away */
  head?: { u: number; v: number; r: number; hair: string; away?: boolean; eyes?: boolean };
}

export const PROCESSION: Figure[] = [
  { name: 'far-left-grey-and-grooms', mass: [0.035, 0.56, 0.5, 0.3, 0.35, 0.6], ring: T.FAR_LEFT_GROUP, depth: 13.8, k: 0.85, kind: 'horse', color: '#a39d90' },
  { name: 'second-file', mass: [0.27, 0.52, 0.5, 0.5, 0.3, 0.6], ring: T.SECOND_FILE, depth: 12.6, k: 0.8, kind: 'horse', color: '#544d44' },
  { name: 'dark-bay', mass: [0.15, 0.56, 0.5, 0.42, 0.4, 0.6], ring: T.BAY, depth: 8.45, k: 0.9, kind: 'horse', color: '#2c221b', eye: [0.183, 0.418], zones: [[0.135, 0.38, 0.215, 0.47, 0.45], [0.12, 0.44, 0.2, 0.53, 0.65]] },
  {
    name: 'shirt-handler', ring: T.SHIRT_HANDLER, depth: 8.0, k: 0.7, kind: 'man', color: '#958b78',
    head: { u: 0.2125, v: 0.526, r: 0.1, hair: '#2a1f18', eyes: true },
  },
  { name: 'chestnut', mass: [0.3, 0.6, 0.3, 0.62, 0.36, 0.4], ring: T.CHESTNUT, depth: 8.6, k: 0.9, kind: 'horse', color: '#6a3820', eye: [0.363, 0.5], ear: [0.352, 0.478], zones: [[0.345, 0.47, 0.405, 0.6, 0.45], [0.31, 0.48, 0.36, 0.56, 0.65]] },
  {
    name: 'black-rearing', ring: T.BLACK, depth: 10.7, k: 0.85, kind: 'horse', color: '#1c1816',
    behind: [T.WHITE_REARING, T.BLUE_RIDER, T.CHESTNUT],
    // rearing toward us and to the right behind the white horse, its rider on its back at the left
    rig: (J, G) => ({
      withers: J(0.41, 0.4, 10.45),
      back: J(0.405, 0.48, 10.6),
      croup: J(0.405, 0.57, 10.8),
      dock: J(0.398, 0.6, 10.9),
      breast: J(0.437, 0.44, 10.3),
      neck: [J(0.425, 0.38, 10.35), J(0.42, 0.335, 10.35)],
      poll: J(0.415, 0.297, 10.35),
      muzzle: J(0.448, 0.338, 10.2),
      face: new THREE.Vector3(0.7, 0.4, 0.6),
      left: new THREE.Vector3(-0.4, 0, 0.9),
      legs: [
        // forelegs pawing, folded at the knee, behind the white horse's neck
        { fore: true, top: J(0.43, 0.47, 10.35), knee: J(0.452, 0.475, 10.25), fetlock: J(0.452, 0.53, 10.3), hoof: J(0.447, 0.56, 10.35) },
        { fore: true, top: J(0.425, 0.48, 10.65), knee: J(0.445, 0.5, 10.55), fetlock: J(0.44, 0.55, 10.6), hoof: J(0.435, 0.575, 10.65) },
        { fore: false, top: J(0.425, 0.64, 10.55), knee: J(0.437, 0.73, 10.4), fetlock: J(0.44, 0.79, 10.15), hoof: J(0.432, 0.81, G(0.432, 0.81)) },
        { fore: false, top: J(0.395, 0.64, 10.95), knee: J(0.385, 0.72, 10.95), fetlock: J(0.39, 0.775, 10.8), hoof: J(0.39, 0.797, Math.min(10.8, G(0.39, 0.797))) },
      ],
      tail: [J(0.398, 0.6, 10.9), J(0.385, 0.66, 10.95), J(0.375, 0.72, 10.95)],
    }),
  },
  {
    name: 'blue-rider', ring: T.BLUE_RIDER, depth: 10.3, k: 0.75, kind: 'man', color: '#3f6a78',
    head: { u: 0.371, v: 0.381, r: 0.1, hair: '#2a1d15', eyes: true },
  },
  {
    name: 'white-rearing', ring: T.WHITE_REARING, depth: 10.1, k: 0.85, kind: 'horse', color: '#d3cec3',
    behind: [T.FOOT_HANDLER, T.CAP_RIDER],
    // up on its hocks, forehand rising toward us and to the right, head turned down to the painter
    rig: (J, G) => ({
      withers: J(0.47, 0.49, 9.95),
      back: J(0.445, 0.54, 10.15),
      croup: J(0.418, 0.585, 10.4),
      dock: J(0.403, 0.605, 10.45),
      breast: J(0.498, 0.565, 9.85),
      // neck leaves the withers and rises to the poll; the head hangs forward from it, its muzzle nearer the painter
      neck: [J(0.478, 0.47, 9.92), J(0.472, 0.431, 9.95)],
      poll: J(0.493, 0.388, 9.82),
      muzzle: J(0.498, 0.47, 9.565),
      face: new THREE.Vector3(0.45, 0.1, 1).normalize(),
      left: new THREE.Vector3(0, 0, 1),
      legs: [
        { fore: true, top: J(0.497, 0.585, 9.75), knee: J(0.519, 0.64, 9.72), fetlock: J(0.508, 0.672, 9.72), hoof: J(0.499, 0.688, 9.72) },
        { fore: true, top: J(0.49, 0.59, 10.1), knee: J(0.51, 0.645, 10.1), fetlock: J(0.5, 0.675, 10.1), hoof: J(0.492, 0.69, 10.1) },
        { fore: false, top: J(0.425, 0.64, 10.15), knee: J(0.432, 0.728, 10.2), fetlock: J(0.446, 0.785, 10.25), hoof: J(0.452, 0.806, G(0.452, 0.806)) },
        { fore: false, top: J(0.41, 0.64, 10.55), knee: J(0.405, 0.72, 10.6), fetlock: J(0.418, 0.77, 10.65), hoof: J(0.424, 0.785, 10.65) },
      ],
      tail: [J(0.403, 0.605, 10.45), J(0.392, 0.65, 10.5), J(0.388, 0.7, 10.5)],
    }),
  },
  {
    name: 'cap-rider', ring: T.CAP_RIDER, depth: 11.0, k: 0.75, kind: 'man', color: '#466e72',
    head: { u: 0.526, v: 0.384, r: 0.1, hair: '#1c1a1a', eyes: true },
  },
  {
    name: 'bearded-handler', ring: T.FOOT_HANDLER, depth: 10.35, k: 0.7, kind: 'man', color: '#b4ab98',
    head: { u: 0.537, v: 0.514, r: 0.105, hair: '#3a281c', eyes: true },
  },
  { name: 'brown', mass: [0.58, 0.5, 0.45, 0.28, 0.35, 0.5], ring: T.BROWN, depth: 11.6, k: 0.85, kind: 'horse', color: '#5a3622', eye: [0.598, 0.425], zones: [[0.575, 0.39, 0.612, 0.45, 0.5]] },
  { name: 'white-percheron', mass: [0.62, 0.6, 0.35, 0.5, 0.38, 0.45], ring: T.WHITE_PERCHERON, depth: 9.5, k: 0.9, kind: 'horse', color: '#d2cdc2', eye: [0.713, 0.425], ear: [0.712, 0.4], zones: [[0.69, 0.395, 0.74, 0.48, 0.45], [0.655, 0.42, 0.7, 0.52, 0.65]] },
  {
    name: 'shirt-rider', ring: T.SHIRT_RIDER, depth: 9.1, k: 0.75, kind: 'man', color: '#c9c3b4',
    head: { u: 0.631, v: 0.352, r: 0.1, hair: '#2a2018', away: true },
  },
  { name: 'white-rumps', mass: [0.83, 0.6, 0.4, 0.35, 0.4, 0.5], ring: T.WHITE_RUMPS, depth: 12.8, k: 0.85, kind: 'horse', color: '#c3bdb1' },
  { name: 'dark-horse', ring: T.DARK_HORSE, depth: 8.95, k: 0.9, kind: 'horse', color: '#221c18' },
  {
    name: 'dark-rider', ring: T.DARK_RIDER, depth: 8.5, k: 0.75, kind: 'man', color: '#2f4440',
    head: { u: 0.935, v: 0.447, r: 0.1, hair: '#1f1a16', away: true },
  },
];

/** the lead Percheron: body and each leg at its own depth, one form */
const LEAD_PARTS: Array<[Ring, number]> = [
  [T.LEAD_GREY_BODY, 8.95],
  [T.LEAD_NEAR_HIND, 8.8],
  [T.LEAD_FAR_HIND, 8.9],
  [T.LEAD_FAR_FORE, 9.25],
  [T.LEAD_NEAR_FORE, 9.1],
];

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** a figure's thickness ratio over the image: its zones blended in over a few pixels */
function kAt(f: Figure): number | ((u: number, v: number) => number) {
  const zones = [...(f.zones ?? [])];
  if (f.head) zones.push([f.head.u - 0.012, f.head.v - 0.022, f.head.u + 0.012, f.head.v + 0.022, 1.0]);
  if (!zones.length) return f.k;
  const m = 0.008;
  return (u, v) => {
    let k = f.k;
    for (const [u0, v0, u1, v1, kz] of zones) {
      const w = sstep(u0 - m, u0 + m, u) * sstep(u1 + m, u1 - m, u) * sstep(v0 - m, v0 + m, v) * sstep(v1 + m, v1 - m, v);
      if (w > 0) k = k + (kz - k) * w;
    }
    return k;
  };
}

export interface Procession {
  groups: Record<string, THREE.Group>;
  canvas: Canvas;
}

export function buildProcession(a: AtelierContext, occluders: THREE.Object3D[]): Procession {
  const cv = new Canvas(a);
  const view = cv.view;
  const groups: Record<string, THREE.Group> = {};
  const pad = 4.5;

  const regions = (f: { color: string; kind: 'horse' | 'man' }, hair = '#2a1f18'): Record<number, RegionPaint> => ({
    [COAT]: { color: f.color, lean: 0.2 },
    [EYE]: { color: f.kind === 'horse' ? '#0f0b09' : '#1a120d', fixed: true },
    [HOOF]: { color: '#2c2621', lean: 0.6 },
    [HAIR]: { color: hair, fixed: true },
    [SKIN]: { color: '#b07a58', lean: 0.4 },
    [MANE]: { color: f.color, lean: 0.3 },
    [MUZZLE]: { color: f.kind === 'horse' && f.color > '#888' ? '#8c7f78' : '#2a2320', lean: 0.5 },
  });

  const build = (name: string, parts: Array<[Ring, number]>, f: Figure) => {
    for (const [ring] of parts) a.erase(ring, 4);
    const own = new Outline(view, parts.map(([r]) => r));
    const field = new Field(0.08);
    const raw = !!(globalThis as { __rigRaw?: boolean }).__rigRaw && !!f.rig;
    // white-rearing: the anatomical quad rig alone carries the forehand, so its inflated hull (which filled a second head behind the real one) is dropped
    const noHull = !!f.rig && f.name === 'white-rearing';
    if (!raw && !noHull) for (const [ring, depth] of parts) field.add(inflate(parts.length > 1 ? new Outline(view, [ring]) : own, { depth, k: f.rig ? 0.3 : kAt(f), pad, region: COAT, blend: 0.05 }));
    if (f.rig) {
      const J = (u: number, v: number, d: number) => view.at(u, v, d);
      const G = (u: number, v: number) => -a.fromGround(u, v).z;
      field.add(quadPrims(f.rig(J, G), { coat: COAT, mane: MANE, hoof: HOOF, eye: EYE, muzzle: MUZZLE }, { mane: true, feather: true, bridle: noHull }));
    }
    const hull = new Outline(view, [...parts.map(([r]) => r), ...(f.behind ?? [])]);
    // (review: ?rig-raw shows the anatomy untrimmed)
    // the rig-only white horse is not trimmed, so its upper head and ears pass through the outline hull
    field.clip = raw || noHull ? null : hull.hull(pad);
    const extra: Prim[] = [];
    if (f.mass) {
      const [u, v, dd, rx, ry, rz] = f.mass;
      const c = view.at(u, v, parts[0][1] + dd);
      const [side, up, fwd] = frame(c.clone().sub(view.eye).setY(0));
      extra.push(ellipsoid(c, [rx, ry, rz], { k: 0.18, region: COAT, axes: [side, up, fwd] }));
    }
    for (const l of f.limbs ?? []) {
      const pts = l.at.map(([u, v, d]) => view.at(u, v, d));
      extra.push(...chain(pts, l.r, { k: 0.04, region: l.region ?? COAT }));
    }
    const depth = parts[0][1];
    if (f.kind === 'horse' && !f.rig) {
      if (f.eye) {
        const s = surfaceOnRay(field, view, f.eye[0], f.eye[1], depth - 1.5, depth + 1);
        if (s) {
          // the eye sits a little proud of the painted head, a dark glossy globe under its lid
          extra.push(ellipsoid(s, [0.03, 0.026, 0.03], { k: 0.006, region: EYE }));
          // the far eye, mirrored through the head
          const far = s.clone().add(view.at(f.eye[0], f.eye[1], depth + 0.2).sub(view.at(f.eye[0], f.eye[1], depth)));
          extra.push(ellipsoid(far, [0.03, 0.026, 0.03], { k: 0.006, region: EYE }));
        }
      }
      if (f.ear) {
        const s = surfaceOnRay(field, view, f.ear[0], f.ear[1], depth - 1.5, depth + 1);
        if (s) {
          // the far ear stands behind the near one
          const back = view.at(f.ear[0], f.ear[1], depth + 0.2).sub(view.at(f.ear[0], f.ear[1], depth));
          const b = s.clone().add(back);
          extra.push(cone(b.clone().add(new THREE.Vector3(0, -0.06, 0)), b.clone().add(new THREE.Vector3(0, 0.07, 0)), 0.035, 0.008, { k: 0.02, region: COAT }));
        }
      }
    }
    if (f.head) {
      const H = f.head;
      const s = surfaceOnRay(field, view, H.u, H.v, depth - 1.5, depth + 1);
      if (s) {
        const dir = view.at(H.u, H.v, depth + 1).sub(view.at(H.u, H.v, depth)).normalize();
        const c = s.clone().addScaledVector(dir, H.r * 0.85);
        const [side, up, fwd] = frame(dir.clone().negate());
        if (H.away) {
          // seen from behind: the face is on the far side, the painted hair or hat toward us
          extra.push(ellipsoid(c.clone().addScaledVector(dir, 0.02), [H.r * 0.95, H.r * 1.1, H.r * 0.95], { k: 0.03, region: COAT }));
          extra.push(ellipsoid(c.clone().addScaledVector(dir, H.r * 0.6).addScaledVector(up, -0.01), [H.r * 0.75, H.r * 0.85, H.r * 0.55], { k: 0.02, region: SKIN, axes: [side, up, fwd] }));
          extra.push(ellipsoid(c.clone().addScaledVector(dir, H.r * 1.2).addScaledVector(up, -0.005), [0.022, 0.03, 0.02], { k: 0.01, region: SKIN }));
        } else {
          // the back of the skull in hair or cap, the nape and ears
          extra.push(ellipsoid(c.clone().addScaledVector(dir, H.r * 0.25).addScaledVector(up, H.r * 0.1), [H.r * 0.98, H.r * 1.02, H.r * 0.9], { k: 0.02, region: HAIR, axes: [side, up, fwd] }));
          for (const sg of [-1, 1]) extra.push(ellipsoid(c.clone().addScaledVector(side, sg * H.r * 0.92), [0.012, 0.028, 0.02], { k: 0.01, region: SKIN }));
          if (H.eyes) {
            for (const sg of [-1, 1]) {
              const e = s.clone().addScaledVector(side, sg * 0.032).addScaledVector(up, 0.012).addScaledVector(dir, 0.012);
              extra.push(ellipsoid(e, [0.012, 0.008, 0.008], { k: 0.004, region: EYE }));
            }
            // brow and nose: the face's own relief
            extra.push(ellipsoid(s.clone().addScaledVector(up, 0.03).addScaledVector(dir, 0.01), [0.05, 0.012, 0.015], { k: 0.012, region: SKIN, axes: [side, up, fwd] }));
            extra.push(cone(s.clone().addScaledVector(up, 0.02), s.clone().addScaledVector(up, -0.02).addScaledVector(dir, -0.018), 0.01, 0.015, { k: 0.01, region: SKIN }));
          }
        }
      }
    }
    field.add(extra);
    const g = a.group(name);
    const ground = (p: THREE.Vector3) => a.ground(p.x, p.z);
    const mesh = cv.sculpt({
      name: `${name}:sculpt`,
      field,
      h: depth > 12 ? 0.034 : f.kind === 'man' ? 0.019 : 0.024,
      regions: regions(f, f.head?.hair),
      own,
      depth,
      parent: g,
      regionOf: f.kind === 'horse' ? (p, r) => (r === COAT && p.y < ground(p) + 0.09 ? HOOF : r) : undefined,
    });
    // white-rearing: real small details (eye, nostrils, mouth, tack, forelock, mane) raycast onto the sculpted head itself
    if (name === 'white-rearing') addWhiteHorseDetails(g, mesh, view);
    if (f.base !== false && f.kind === 'horse') blockFootprint(a, mesh, 1.2, 0.18);
    if (f.kind === 'man' && !f.name.includes('rider')) blockFootprint(a, mesh, 0.8, 0.15);
    groups[name] = g;
    return g;
  };

  for (const f of PROCESSION) build(f.name, [[f.ring, f.depth]], f);
  build('lead-grey', LEAD_PARTS, { name: 'lead-grey', ring: T.LEAD_GREY, depth: 8.95, k: 0.9, kind: 'horse', color: '#bdb8ae', mass: [0.72, 0.6, 0.6, 0.5, 0.42, 0.85], zones: [[0.775, 0.4, 0.825, 0.5, 0.5]] });
  for (const o of occluders) cv.occluder(o);
  return { groups, canvas: cv };
}

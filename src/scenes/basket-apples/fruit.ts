import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { addMesh, clamp, col, DepthPass, Eye, fbm, Geo, hash, paintedMaterial, smooth, type Sampler, type UV } from './paint';
import { blockCircle, LEVEL } from './plan';
import { ANCHOR, LOOSE } from './trace';

export interface ApplePalette {
  ground: THREE.Color;
  blush: THREE.Color;
  dark: THREE.Color;
}

/**
 * An apple's own colours, read from its painted disc: the most yellow-green patch
 * is its ground, the reddest its blush (pushed a little richer), so each apple's
 * unseen back carries its own local colour rather than a generic red.
 */
export function applePalette(sample: Sampler, u: number, v: number, r: number, aspect: number): ApplePalette {
  const rv = r * aspect;
  const spots: THREE.Color[] = [];
  for (const [du, dv] of [[0, 0], [-0.45, -0.45], [0.45, -0.4], [-0.4, 0.45], [0.45, 0.45], [0, -0.55], [0, 0.55]] as const) {
    spots.push(sample(u + du * r, v + dv * rv, r * 0.28));
  }
  const warmth = (c: THREE.Color) => c.r - c.g;
  const greenness = (c: THREE.Color) => c.g - 0.6 * c.r + 0.2 * c.b;
  let blush = spots[0];
  let ground = spots[0];
  for (const s of spots) {
    if (warmth(s) > warmth(blush)) blush = s;
    if (greenness(s) > greenness(ground)) ground = s;
  }
  const hsl = { h: 0, s: 0, l: 0 };
  blush = blush.clone();
  blush.getHSL(hsl);
  blush.setHSL(hsl.h, clamp(hsl.s * 1.15, 0, 1), clamp(hsl.l * 1.05, 0, 0.7));
  ground = ground.clone();
  ground.getHSL(hsl);
  ground.setHSL(hsl.h, clamp(hsl.s * 1.05, 0, 1), clamp(hsl.l * 1.12, 0, 0.75));
  const dark = spots[0].clone().multiplyScalar(0.55);
  return { ground, blush, dark };
}

export interface AppleShape {
  c: THREE.Vector3;
  r: number;
  axis: THREE.Vector3;
  tall?: number;
  pear?: boolean;
  seed: number;
}

/**
 * Apple solid: shouldered sphere with a stalk cavity and calyx dimple, five faint
 * lobes, mottled blush in vertical streaks over its ground colour, lenticel flecks
 * and a woody stalk.
 */
export function appleInto(geo: Geo, s: AppleShape, pal: ApplePalette): void {
  const axis = s.axis.clone().normalize();
  const a1 = new THREE.Vector3(1, 0, 0);
  if (Math.abs(axis.dot(a1)) > 0.9) a1.set(0, 0, 1);
  const e1 = new THREE.Vector3().crossVectors(axis, a1).normalize();
  const e2 = new THREE.Vector3().crossVectors(axis, e1).normalize();
  const tall = s.tall ?? 1;
  const nT = 18;
  const nP = 30;
  const seed = s.seed;
  const blushSide = hash(seed, 1.7) * Math.PI * 2;
  const blushAmt = 0.35 + 0.55 * hash(seed, 2.3);
  geo.grid(
    nP,
    nT,
    (sp, tt) => {
      const th = Math.max(0.0001, Math.min(Math.PI - 0.0001, tt * Math.PI));
      const ph = sp * Math.PI * 2;
      let rad = 1 + 0.025 * Math.cos(5 * ph + seed) * Math.sin(th) + 0.04 * Math.sin(th) * Math.sin(th);
      if (s.pear) rad *= 1 - 0.2 * Math.max(0, Math.cos(th));
      const top = 0.2 * Math.exp(-((th / 0.34) ** 2));
      const bot = 0.1 * Math.exp(-(((Math.PI - th) / 0.3) ** 2));
      const ax = Math.cos(th) * 0.9 * tall - top + bot;
      const rr = Math.sin(th) * rad;
      const p = s.c
        .clone()
        .addScaledVector(e1, Math.cos(ph) * rr * s.r)
        .addScaledVector(e2, Math.sin(ph) * rr * s.r)
        .addScaledVector(axis, ax * s.r);
      // colour: streaked blush concentrated on one side, ground elsewhere
      const side = 0.5 + 0.5 * Math.cos(ph - blushSide);
      const streak = fbm(ph * 2.2 + seed, th * 0.7, seed * 0.3) + 0.25 * Math.sin(ph * 11 + seed);
      const b = smooth(0.35, 0.75, side * blushAmt + streak * 0.55 - 0.1);
      const c = pal.ground.clone().lerp(pal.blush, b);
      c.lerp(pal.dark, 0.45 * Math.exp(-((th / 0.3) ** 2)) + 0.25 * Math.exp(-(((Math.PI - th) / 0.35) ** 2)));
      if (hash(Math.floor(ph * 48), Math.floor(th * 26), seed) > 0.965) c.lerp(new THREE.Color(1, 0.95, 0.78), 0.14);
      return [p, c];
    },
    true,
    true,
  );
  // stalk out of the cavity
  const base = s.c.clone().addScaledVector(axis, s.r * (0.9 * tall - 0.2));
  const tip = base.clone().addScaledVector(axis, s.r * 0.3).addScaledVector(e1, s.r * 0.08);
  const stalk = new THREE.CylinderGeometry(s.r * 0.03, s.r * 0.045, 1, 6, 1);
  stalk.translate(0, 0.5, 0);
  const dir = tip.clone().sub(base);
  const len = dir.length();
  stalk.scale(1, len, 1);
  stalk.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  stalk.translate(base.x, base.y, base.z);
  geo.append(stalk, col('#4a3520'));
  stalk.dispose();
}

/** circle (or upright ellipse) outline round a painted apple */
export function discOutline(u: number, v: number, r: number, aspect: number, tall = 1, n = 18): UV[] {
  const out: UV[] = [];
  for (let k = 0; k < n; k++) {
    const t = (k / n) * Math.PI * 2;
    out.push([u + Math.cos(t) * r * 1.04, v + Math.sin(t) * r * aspect * tall * 1.04]);
  }
  return out;
}

/** where the painter's ray through (u, v) first meets a sphere */
export function rayHitSphere(eye: Eye, u: number, v: number, c: THREE.Vector3, r: number): THREE.Vector3 {
  const d = eye.dir(u, v).normalize();
  const o = eye.eye;
  const oc = o.clone().sub(c);
  const b = oc.dot(d);
  const disc = b * b - (oc.lengthSq() - r * r);
  const t = disc >= 0 ? -b - Math.sqrt(disc) : -b;
  return o.clone().addScaledVector(d, t);
}

export interface LooseResult {
  apples: Array<{ id: string; c: THREE.Vector3; r: number; mesh: THREE.Mesh }>;
}

/** The thirteen apples loose on the table and the cloth. */
export function buildLooseApples(
  a: AtelierContext,
  eye: Eye,
  depth: DepthPass,
  sample: Sampler,
  clothTop: (x: number, z: number) => number,
): LooseResult {
  const group = a.group('loose-apples');
  const aspect = a.size.aspect;
  const out: LooseResult['apples'] = [];
  LOOSE.forEach((ap, i) => {
    const tall = ap.tall ?? 1;
    const support = ap.onCloth ? clothTop : () => LEVEL.table;
    const vert = 0.86 * (tall > 1 ? 1.5 : 1);
    const fit = eye.sphereOn(ap.u, ap.v, ap.r, support, vert);
    // a touch inside the painted disc, so no rim of the cloth's paint rides round the apple;
    // lowered by what that takes off its underside so it still rests on its support
    const r = fit.r * 0.95;
    const c = fit.c.clone();
    c.y -= (fit.r - r) * vert;
    const mat = paintedMaterial(a, ap.id, discOutline(ap.u, ap.v, ap.r, aspect, tall > 1 ? 1.4 : 1), ap.rank, '#b0693a', { roughness: 0.62 });
    const pal = applePalette(sample, ap.u, ap.v, ap.r, aspect);
    const geo = new Geo();
    // tumbled: each lies at its own angle
    const tilt = tall > 1 ? 0.12 : 0.25 + 0.4 * hash(i, 9.1);
    const az = hash(i, 4.4) * Math.PI * 2;
    const axis = new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
    appleInto(geo, { c, r, axis, tall: tall > 1 ? 1.5 : 1, pear: tall > 1, seed: 11 + i * 7.3 }, pal);
    const mesh = depth.add(addMesh(group, ap.id, geo.build(), mat), discOutline(ap.u, ap.v, ap.r, aspect, tall > 1 ? 1.4 : 1));
    blockCircle(c.x, c.z, r * 0.95);
    out.push({ id: ap.id, c, r, mesh });
  });
  const red = out.find((o) => o.id === 'red-apple');
  if (red) {
    const [u, v] = ANCHOR.redApple;
    const p = rayHitSphere(eye, u, v, red.c, red.r);
    a.mark('red-apple', red.mesh, a.pixel(u, v, -p.z));
  }
  return { apples: out };
}

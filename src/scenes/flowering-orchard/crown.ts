import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { barkLike, facing, inPoly, segment, skyLike, type Dab, type RGB, type Source } from './paint';
import type { UV } from './traces';

/** A point on built wood (limb, twig or bloom cluster), with its image position and depth. */
export interface Wood {
  u: number;
  v: number;
  /** forward depth, metres */
  d: number;
  p: THREE.Vector3;
  r: number;
}

export interface CrownOptions {
  outline: UV[];
  /** structure the bloom hangs on */
  wood: Wood[];
  /** sampling step in u and v */
  step: [number, number];
  /** stroke half-length at 10 m, metres */
  size: number;
  /** depth scatter of the strokes about their cluster, metres */
  spread: number;
  /** cluster cell (u, v): each cluster gets a twig back to the wood */
  cell: [number, number];
  /** twig bark */
  twig: THREE.Color;
  rnd: () => number;
  /** extra exclusion (u, v) */
  skip?: (u: number, v: number) => boolean;
  /** depth bias of clusters away from (+) / toward (−) the painter */
  bias?: number;
  /** image already carried by modelled limbs: no bark strokes are laid there */
  covered?: (u: number, v: number) => boolean;
}

export interface Crown {
  /** painted strokes on the rays of their own pixels */
  dabs: Dab[];
  /** twig segments joining every bloom cluster to its bough */
  twigs: Dab[];
  clusters: Wood[];
  /** sampled bloom / leaf colours of this crown (linear) */
  palette: THREE.Color[];
}

/** Squared image distance in source pixels (u and v scaled to the frame). */
function d2(a: AtelierContext, u0: number, v0: number, u1: number, v1: number): number {
  const du = (u1 - u0) * a.size.width;
  const dv = (v1 - v0) * a.size.height;
  return du * du + dv * dv;
}

export function nearestUV(a: AtelierContext, wood: Wood[], u: number, v: number): Wood | null {
  let best: Wood | null = null;
  let bd = Infinity;
  for (const w of wood) {
    const d = d2(a, u, v, w.u, w.v);
    if (d < bd) {
      bd = d;
      best = w;
    }
  }
  return best;
}

function nearest3(wood: Wood[], p: THREE.Vector3, minR: number): Wood | null {
  let best: Wood | null = null;
  let bd = Infinity;
  for (const w of wood) {
    if (w.r < minR) continue;
    const d = w.p.distanceToSquared(p);
    if (d < bd) {
      bd = d;
      best = w;
    }
  }
  return best;
}

const gauss = (rnd: () => number) => (rnd() + rnd() + rnd() - 1.5) / 1.5;

/**
 * Bloom and leaf stipple sampled from the painting inside `outline`. Every painted stroke that is
 * neither sky nor bark becomes a dab on its own painter ray, at the depth of the bloom cluster it
 * belongs to; each cluster is tied back to the nearest bough by a forked twig, so the stipple is
 * carried on wood. Extra strokes on the same rays (behind and in front) give the cluster depth.
 */
export function crown(a: AtelierContext, src: Source, o: CrownOptions): Crown {
  const { rnd } = o;
  const eye = a.eye;
  type S = { u: number; v: number; rgb: RGB };
  const samples: S[] = [];
  let minU = 1;
  let maxU = 0;
  let minV = 1;
  let maxV = 0;
  for (const [u, v] of o.outline) {
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  for (let v = minV + o.step[1] * 0.5; v < maxV; v += o.step[1]) {
    for (let u = minU + o.step[0] * 0.5; u < maxU; u += o.step[0]) {
      const su = Math.min(0.999, Math.max(0.001, u + (rnd() - 0.5) * o.step[0] * 0.9));
      const sv = Math.min(0.999, Math.max(0.001, v + (rnd() - 0.5) * o.step[1] * 0.9));
      if (!inPoly(o.outline, su, sv)) continue;
      if (Math.min(su, 1 - su) * src.W < 5 || Math.min(sv, 1 - sv) * src.H < 5) continue;
      if (o.skip && o.skip(su, sv)) continue;
      const rgb = src.rgb(su, sv, 2);
      if (skyLike(rgb) || barkLike(rgb)) continue;
      samples.push({ u: su, v: sv, rgb });
    }
  }

  // clusters: one per occupied cell, each on a twig from the nearest bough
  const cells = new Map<string, S[]>();
  for (const s of samples) {
    const k = `${Math.floor(s.u / o.cell[0])}:${Math.floor(s.v / o.cell[1])}`;
    const list = cells.get(k);
    if (list) list.push(s);
    else cells.set(k, [s]);
  }
  const clusters: Wood[] = [];
  const twigs: Dab[] = [];
  const bias = o.bias ?? 0;
  for (const list of cells.values()) {
    if (list.length < 3) continue;
    let cu = 0;
    let cv = 0;
    for (const s of list) {
      cu += s.u;
      cv += s.v;
    }
    cu /= list.length;
    cv /= list.length;
    const w = nearestUV(a, o.wood, cu, cv);
    if (!w) continue;
    const d = Math.max(1, w.d + bias + gauss(rnd) * o.spread * 0.9);
    const p = a.pixel(cu, cv, d);
    clusters.push({ u: cu, v: cv, d, p, r: 0.004 });
    const from = nearest3(o.wood, p, 0.006) ?? w;
    const len = from.p.distanceTo(p);
    if (len < 0.12) continue;
    // a forked twig: rises a little out of the bough, then reaches the cluster
    const mid = from.p.clone().lerp(p, 0.45);
    mid.y += len * (0.06 + rnd() * 0.12);
    mid.x += (rnd() - 0.5) * len * 0.12;
    mid.z += (rnd() - 0.5) * len * 0.12;
    const r0 = Math.min(0.022, Math.max(0.007, from.r * 0.45));
    const tone = o.twig.clone().multiplyScalar(0.85 + rnd() * 0.3);
    twigs.push(segment(from.p, mid, r0, tone));
    twigs.push(segment(mid, p, r0 * 0.6, tone));
    // a spur off the twig toward a second point of the cluster
    if (list.length > 6) {
      const s2 = list[Math.floor(rnd() * list.length)];
      const q = a.pixel(s2.u, s2.v, d + (rnd() - 0.5) * 0.2);
      twigs.push(segment(mid.clone().lerp(p, 0.5), q, r0 * 0.4, tone));
    }
  }

  // strokes
  const dabs: Dab[] = [];
  const palette: THREE.Color[] = [];
  const all = clusters.length ? clusters : o.wood;
  for (const s of samples) {
    const w = nearestUV(a, all, s.u, s.v) ?? o.wood[0];
    const c = new THREE.Color().setRGB(s.rgb[0] / 255, s.rgb[1] / 255, s.rgb[2] / 255, THREE.SRGBColorSpace);
    if (rnd() < 0.08) palette.push(c.clone());
    const put = (d: number, scale: number, tone: THREE.Color) => {
      const p = a.pixel(s.u, s.v, Math.max(1, d));
      const k = (o.size * Math.max(1, d)) / 10;
      dabs.push({
        p,
        q: facing(p, eye, (rnd() - 0.5) * 1.0, (rnd() - 0.5) * 1.0, rnd() * Math.PI),
        s: new THREE.Vector3(k * scale, k * scale, k * scale),
        c: tone,
      });
    };
    const d = w.d + gauss(rnd) * o.spread * 0.45;
    put(d, 0.8 + rnd() * 0.5, c);
    if (rnd() < 0.7) put(d + 0.12 + rnd() * o.spread, 0.75 + rnd() * 0.3, c.clone().multiplyScalar(0.8 + rnd() * 0.15));
    if (rnd() < 0.3) put(d - 0.08 - rnd() * o.spread * 0.6, 0.7 + rnd() * 0.3, c.clone().multiplyScalar(0.95 + rnd() * 0.1));
  }
  barkStrokes(a, src, o, twigs);
  return { dabs, twigs, clusters, palette };
}

/**
 * The thin painted limbs and twig lines in the crown that no traced bough carries: every stroke of
 * bark paint becomes a short twig segment laid along the painted line (its longest bark run),
 * as wide as the paint, on its own painter ray at the depth of the nearest wood. From the eye
 * they are the painted lines; from anywhere else they are the crown's small wood.
 */
function barkStrokes(a: AtelierContext, src: Source, o: CrownOptions, out: Dab[]): void {
  const W = a.size.width;
  const H = a.size.height;
  const kU = a.pixel(1, 0.5, 1).x - a.pixel(0, 0.5, 1).x;
  const isBark = (u: number, v: number) => barkLike(src.rgb(u, v, 0));
  const run = (u: number, v: number, dx: number, dy: number, max: number) => {
    let n = 0;
    let gap = 0;
    for (let t = 1; t <= max; t++) {
      if (isBark(u + (dx * t) / W, v + (dy * t) / H)) {
        n = t;
        gap = 0;
      } else if (++gap > 1) break;
    }
    return n;
  };
  let minU = 1;
  let maxU = 0;
  let minV = 1;
  let maxV = 0;
  for (const [u, v] of o.outline) {
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  const stepPx = 4;
  const ANG = 10;
  for (let y = Math.ceil(minV * H) + 1; y < maxV * H; y += stepPx) {
    for (let x = Math.ceil(minU * W) + 1 + ((y / stepPx) % 2) * 2; x < maxU * W; x += stepPx) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H;
      // the dark rim of the frame rebate round the canvas is not a limb
      if (x < 7 || y < 7 || x > W - 8 || y > H - 8) continue;
      if (!isBark(u, v) || !inPoly(o.outline, u, v)) continue;
      if (o.covered && o.covered(u, v)) continue;
      if (o.skip && o.skip(u, v)) continue;
      // the painted line's direction: the angle with the longest bark run through this pixel
      let best = -1;
      let ba = 0;
      let bb = 0;
      let bdx = 1;
      let bdy = 0;
      for (let k = 0; k < ANG; k++) {
        const th = (k / ANG) * Math.PI;
        const dx = Math.cos(th);
        const dy = Math.sin(th);
        const ra = run(u, v, -dx, -dy, 9);
        const rb = run(u, v, dx, dy, 9);
        if (ra + rb > best) {
          best = ra + rb;
          ba = ra;
          bb = rb;
          bdx = dx;
          bdy = dy;
        }
      }
      // its painted width across, and the centre of that width
      const na = run(u, v, -bdy, bdx, 7);
      const nb = run(u, v, bdy, -bdx, 7);
      const wPx = Math.min(12, na + nb + 1.5);
      const off = (nb - na) / 2;
      const cu = u + (bdy * off) / W;
      const cv = v + (-bdx * off) / H;
      const near = nearestUV(a, o.wood, cu, cv);
      if (!near) continue;
      const d = Math.max(1, near.d + gauss(o.rnd) * 0.12);
      const ua = cu - (bdx * (ba + 0.8)) / W;
      const va = cv - (bdy * (ba + 0.8)) / H;
      const ub = cu + (bdx * (bb + 0.8)) / W;
      const vb = cv + (bdy * (bb + 0.8)) / H;
      const pa = a.pixel(ua, va, d);
      const pb = a.pixel(ub, vb, d + (o.rnd() - 0.5) * 0.06);
      const r = (Math.max(1.4, wPx * 0.7) / W) * kU * d;
      const c = src.color(cu, cv, new THREE.Color(), 1).multiplyScalar(0.95);
      // foot at the lower end, so the cylinder tapers outward like a twig
      out.push(va > vb ? segment(pa, pb, r, c) : segment(pb, pa, r, c));
    }
  }
}

/**
 * Loose bloom around a point (a cluster or a bough tip): strokes scattered through a ball, in the
 * crown's own sampled colours, with brighter cream-white and pink-white blossom in patches.
 */
export function puff(
  out: Dab[],
  centre: THREE.Vector3,
  radius: number,
  n: number,
  palette: THREE.Color[],
  rnd: () => number,
  size: number,
  bloom: THREE.Color[] = [],
): void {
  if (!palette.length) return;
  const blooming = bloom.length > 0 && rnd() < 0.5;
  for (let i = 0; i < n; i++) {
    const dir = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.8, rnd() - 0.5).normalize();
    const p = centre.clone().addScaledVector(dir, radius * Math.cbrt(rnd()));
    const base = blooming && rnd() < 0.55 ? bloom[Math.floor(rnd() * bloom.length)] : palette[Math.floor(rnd() * palette.length)];
    const c = base.clone().multiplyScalar(0.85 + rnd() * 0.25);
    const k = size * (0.7 + rnd() * 0.6);
    out.push({
      p,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI)),
      s: new THREE.Vector3(k, k, k),
      c,
    });
  }
}

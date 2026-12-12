import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { convexHull } from '../../atelier/relief';
import { appleInto, applePalette, rayHitSphere } from './fruit';
import { addMesh, clamp, col, DepthPass, Eye, fbm, Geo, hash, paintedMaterial, type Sampler } from './paint';
import { blockCircle, blockPoly, LEVEL } from './plan';
import { ANCHOR, BASKET, BLOCK, HEAP, HEAP_APPLES } from './trace';

/**
 * The tipped basket, fitted to the traced silhouette from the painter's eye (95% overlap):
 * rim centre, mouth direction, rim radius 0.95 m, bowl depth 0.78 m, base radius 0.58 m.
 */
const FIT = {
  c: new THREE.Vector3(-1.1949, 0.4987, -4.7888),
  az: 0.9402,
  el: 0.9554,
  rim: 0.9495,
  depth: 0.7824,
  base: 0.584,
};
const WALL = 0.055;
/** stakes round the basket and woven rows from rim to base */

const UMBER_DARK = col('#22160d');
const UMBER = col('#553823');
const WICKER = col('#87613a');
const WICKER_LIGHT = col('#a8814c');

export interface BasketResult {
  centre: THREE.Vector3;
  axis: THREE.Vector3;
  hull: [number, number][];
}

export function buildBasket(a: AtelierContext, eye: Eye, depth: DepthPass, sample: Sampler): BasketResult {
  const group = a.group('basket');
  const n = new THREE.Vector3(Math.cos(FIT.el) * Math.sin(FIT.az), Math.sin(FIT.el), Math.cos(FIT.el) * Math.cos(FIT.az)).normalize();
  const e1 = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 1, 0)).normalize();
  const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
  const C = FIT.c.clone();
  const radiusAt = (h: number) => FIT.rim + (FIT.base - FIT.rim) * Math.pow(h, 1.5);
  const ringPoint = (th: number, h: number, r: number) =>
    C.clone()
      .addScaledVector(n, -FIT.depth * h)
      .addScaledVector(e1, Math.cos(th) * r)
      .addScaledVector(e2, Math.sin(th) * r);
  const radial = (th: number) => e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));

  const mat = paintedMaterial(a, 'basket', BASKET, 4.7, '#4b3220', { roughness: 0.88 });

  /* ----- woven walls: stake-and-strand willow, the bands tapering rod by rod ----- */
  // 41 stakes (odd, so each row's over-under is offset from the one below), 19 rows of willow
  // rods from rim to base; each rod runs about a third of the way round, thick at its butt and
  // thinning to its tip, where the next rod takes over. Outside, a band rides over a stake where
  // inside it passes under, so both faces show the same weave.
  const STAKES = 41;
  const ROWS = 19;
  const AMP = 0.011;
  const WILLOW = [col('#7a5532'), col('#8c6439'), col('#9c7444'), col('#6e4a2b'), col('#a5804d'), col('#836038')];
  const weave = (th: number, h: number, side: 1 | -1) => {
    const row = h * ROWS;
    const ir = Math.floor(row);
    const fr = row - ir;
    const sp = (th / (Math.PI * 2)) * STAKES;
    const is = Math.floor(sp);
    const fs = sp - is;
    // the rod in this row: where it starts, which way it runs, how far along it we are
    const rodSpan = (Math.PI * 2) / (2.6 + hash(ir, 1.7) * 1.4);
    const rp = (th + hash(ir, 4.1) * 7) / rodSpan;
    const rod = Math.floor(rp);
    let tr = rp - rod;
    if (hash(ir, rod, 2.9) > 0.5) tr = 1 - tr;
    const fill = 0.9 - 0.34 * tr; // butt to tip
    const lean = (hash(ir, rod, 6.3) - 0.5) * 0.16; // rods never sit dead square in their row
    const d = Math.abs(fr - 0.5 - lean * (fs - 0.5)) / (fill / 2);
    const over = Math.cos(Math.PI * (sp - 0.5) + Math.PI * ir) * side; // +1 over a stake (this face), -1 under
    const tone = WILLOW[Math.floor(hash(ir, rod, 8.8) * WILLOW.length) % WILLOW.length];
    if (d < 1) {
      const cross = Math.sqrt(1 - d * d);
      const disp = AMP * over * (0.6 + 0.4 * cross) + 0.006 * cross;
      const c = tone.clone().lerp(WICKER_LIGHT, 0.32 * tr + 0.18 * cross * hash(Math.floor(th * 160), ir));
      // the bark's fine lengthwise streaks, the shade where a band ducks under, its rounded edges
      c.multiplyScalar(0.9 + 0.14 * fbm(th * 90, ir * 3.1 + fr * 4));
      c.multiplyScalar(0.78 + 0.22 * (over * 0.5 + 0.5));
      c.lerp(UMBER_DARK, 0.55 * Math.pow(1 - cross, 2.2));
      return { disp, c };
    }
    // between bands: a stake standing in the gap, else the dark of the weave behind
    const sd = Math.abs(fs - 0.5) / 0.2;
    if (sd < 1) {
      const sc = Math.sqrt(1 - sd * sd);
      return { disp: -0.004 + 0.007 * sc, c: UMBER.clone().lerp(WICKER, 0.35 + 0.25 * sc).multiplyScalar(0.8) };
    }
    return { disp: -0.01, c: UMBER_DARK.clone() };
  };

  const outer = new Geo();
  const NT = 41 * 9;
  const NH = ROWS * 8;
  outer.grid(
    NT,
    NH,
    (s, t) => {
      const th = s * Math.PI * 2;
      const h = 0.012 + t * 0.988;
      const w = weave(th, h, 1);
      const r = radiusAt(h) + w.disp;
      const c = w.c.clone();
      c.multiplyScalar(0.9 + 0.2 * fbm(th * 3.0, h * 4.0));
      return [ringPoint(th, h, r), c];
    },
    true,
    true,
  );
  // the outside keeps the canvas only where the painter saw wicker, never the wall or the cloth
  const wicker = (u: number, v: number) => {
    const k = sample(u, v, 0.002).clone().convertLinearToSRGB();
    return k.r - k.b > 0.05 && k.r > k.g - 0.02 && k.r + k.g + k.b < 2.1;
  };
  depth.add(addMesh(group, 'basket:outer', outer.build(), mat), BASKET, wicker);

  // the inside: the same rods seen from within (over and under swapped), in the bowl's shade
  const inner = new Geo();
  inner.grid(
    NT,
    NH,
    (s, t) => {
      const th = s * Math.PI * 2;
      const h = 0.012 + t * 0.9;
      const w = weave(th, h, -1);
      const r = radiusAt(h) - WALL - w.disp;
      const c = w.c.clone().multiplyScalar(0.72 + 0.2 * (1 - h));
      return [ringPoint(th, h, r), c];
    },
    true,
  );
  // inner floor (closing the bowl under the apples): rods radiating from the centre
  const floorC = C.clone().addScaledVector(n, -FIT.depth * 0.912);
  const fr = radiusAt(0.912) - WALL;
  const centreIdx = inner.vert(floorC, UMBER_DARK);
  const firstRing = inner.count;
  for (let k = 0; k < 82; k++) {
    const th = (k / 82) * Math.PI * 2;
    inner.vert(floorC.clone().addScaledVector(radial(th), fr), k % 2 ? UMBER : WICKER.clone().multiplyScalar(0.7));
  }
  for (let k = 0; k < 82; k++) inner.tri(centreIdx, firstRing + k, firstRing + ((k + 1) % 82));
  // the inside shows canvas only where the painter saw it (heap and wicker, not the wall behind)
  depth.add(addMesh(group, 'basket:inner', inner.build(), mat), BASKET, wicker);

  /* ----- the rim: a bundle of rods sitting on the wall, bound round with a flat willow strip ----- */
  const rim = new Geo();
  const RT = 900;
  const RP = 16;
  const WRAPS = 150;
  const rimR = FIT.rim - WALL * 0.5;
  rim.grid(
    RT,
    RP,
    (s, t) => {
      const th = s * Math.PI * 2;
      const ps = t * Math.PI * 2;
      // the binding winds round the bundle as it goes round the basket
      const q = s * WRAPS + t;
      const fq = q - Math.floor(q);
      const strip = fq < 0.78 ? Math.sin((Math.PI * fq) / 0.78) : 0;
      const tw = 0.05 + 0.006 * Math.pow(strip, 0.4) - (strip ? 0 : 0.004);
      const centre = ringPoint(th, 0.0, rimR).addScaledVector(n, 0.026);
      const p = centre.addScaledVector(radial(th), Math.cos(ps) * tw * 1.05).addScaledVector(n, Math.sin(ps) * tw * 0.92);
      const wrapN = Math.floor(q);
      const c = strip
        ? WICKER.clone().lerp(WICKER_LIGHT, 0.25 + 0.5 * strip * hash(wrapN, 3.1)).multiplyScalar(0.86 + 0.14 * hash(wrapN, 5.5))
        : UMBER_DARK.clone().lerp(UMBER, 0.4);
      return [p, c];
    },
    true,
    false,
  );
  depth.add(addMesh(group, 'basket:rim', rim.build(), mat), BASKET, wicker);

  /* ----- woven base and foot ring: it stands on the table ----- */
  const sinN = Math.sqrt(Math.max(0, 1 - n.y * n.y));
  const footR = FIT.base * 0.95;
  const tube = 0.045;
  // foot depth below the base so its lowest point rests on the tabletop
  const baseY = C.y - n.y * FIT.depth;
  const f = clamp((baseY - footR * sinN - tube - (LEVEL.table + 0.003)) / n.y, 0, 0.3);
  const foot = new Geo();
  const footC = C.clone().addScaledVector(n, -(FIT.depth + f));
  foot.grid(
    180,
    10,
    (s, t) => {
      const th = s * Math.PI * 2;
      const ps = t * Math.PI * 2;
      const tw = tube * (1 + 0.18 * Math.cos(2 * ps - th * 24));
      const p = footC.clone().addScaledVector(radial(th), footR + Math.cos(ps) * tw).addScaledVector(n, Math.sin(ps) * tw);
      return [p, UMBER.clone().lerp(WICKER, 0.3 + 0.3 * Math.cos(2 * ps - th * 24))];
    },
    true,
    false,
  );
  // the base itself: concentric coil weave, between the wall's foot and the foot ring
  const baseC = C.clone().addScaledVector(n, -(FIT.depth + f * 0.5));
  foot.grid(
    120,
    14,
    (s, t) => {
      const th = s * Math.PI * 2;
      const rr = (1 - t) * FIT.base;
      const coil = Math.sin(rr * 70 + th * 0.5);
      const p = baseC.clone().addScaledVector(radial(th), rr).addScaledVector(n, -0.012 * coil - 0.03 * (1 - rr / FIT.base));
      return [p, UMBER.clone().lerp(WICKER, 0.25 + 0.25 * coil).multiplyScalar(0.8)];
    },
    true,
    true,
  );
  // short wall from the woven side down to the base plate
  foot.grid(
    160,
    3,
    (s, t) => {
      const th = s * Math.PI * 2;
      const p = C.clone()
        .addScaledVector(n, -FIT.depth - f * 0.5 * t)
        .addScaledVector(radial(th), FIT.base + 0.01);
      return [p, UMBER_DARK.clone().lerp(UMBER, 0.5 * t)];
    },
    true,
    true,
  );
  depth.add(addMesh(group, 'basket:foot', foot.build(), mat));

  /* ----- the handle: a twisted rope loop rising off the rim, through which the wall shows ----- */
  const thA = (324 * Math.PI) / 180;
  const thB = (276.5 * Math.PI) / 180;
  const pA = ringPoint(thA, 0, FIT.rim + 0.01);
  const pB = ringPoint(thB, 0, FIT.rim + 0.01);
  const dA = -pA.z;
  const dB = -pB.z;
  const pathUV: Array<[number, number]> = [
    [0.048, 0.16], [0.051, 0.131], [0.056, 0.108], [0.064, 0.092], [0.076, 0.084], [0.089, 0.085], [0.1, 0.092],
    [0.11, 0.102],
  ];
  const pts = [pA];
  pathUV.forEach(([u, v], k) => {
    const t = (k + 1) / (pathUV.length + 1);
    pts.push(a.pixel(u, v, dA + (dB - dA) * t));
  });
  pts.push(pB);
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const handle = new Geo();
  const HN = 120;
  const frames = curve.computeFrenetFrames(HN, false);
  handle.grid(
    HN,
    14,
    (s, t) => {
      const i = Math.round(s * HN);
      const c0 = curve.getPointAt(s);
      const ps = t * Math.PI * 2;
      const tw = 0.058 * (1 + 0.22 * Math.cos(2 * ps + s * 70));
      const p = c0.addScaledVector(frames.normals[i], Math.cos(ps) * tw).addScaledVector(frames.binormals[i], Math.sin(ps) * tw);
      const strand = 0.5 + 0.5 * Math.cos(2 * ps + s * 70);
      return [p, UMBER_DARK.clone().lerp(WICKER, 0.2 + 0.5 * strand)];
    },
    false,
    true,
  );
  const handleMesh = depth.add(addMesh(group, 'basket:handle', handle.build(), mat));
  {
    const [u, v] = ANCHOR.basket;
    let best = Infinity;
    let bd = (dA + dB) / 2;
    for (let k = 0; k <= 200; k++) {
      const p = curve.getPointAt(k / 200);
      const [pu, pv] = eye.project(p.x, p.y, p.z);
      const d = Math.hypot(pu - u, (pv - v) / a.size.aspect);
      if (d < best) {
        best = d;
        bd = -p.z;
      }
    }
    a.mark('basket', handleMesh, a.pixel(u, v, bd - 0.03));
  }

  /* ----- the heap of apples in its mouth, with more under them ----- */
  const heapMat = paintedMaterial(a, 'basket-heap', HEAP, 4.5, '#9a6a3c', { roughness: 0.62 });
  const heapGeo = new Geo();
  const axial = (p: THREE.Vector3) => p.clone().sub(C).dot(n);
  const radialDist = (p: THREE.Vector3) => {
    const d = p.clone().sub(C);
    return d.addScaledVector(n, -d.dot(n)).length();
  };
  let green: { c: THREE.Vector3; r: number } | null = null;
  HEAP_APPLES.forEach(([u, v, ru], i) => {
    const d = eye.dir(u, v);
    const t0 = n.dot(C.clone().sub(eye.eye)) / n.dot(d);
    let t = t0;
    let c = eye.eye.clone().addScaledVector(d, t);
    let r = eye.radius(ru, eye.project(c.x, c.y, c.z)[2]);
    c.addScaledVector(n, -0.35 * r);
    // apples by the lip rest on it rather than in the wicker: slide them out along the ray
    for (let k = 0; k < 40 && radialDist(c) + r * 0.85 > FIT.rim - WALL && axial(c) < 0.5 * r; k++) {
      t -= 0.02;
      c = eye.eye.clone().addScaledVector(d, t);
      r = eye.radius(ru, eye.project(c.x, c.y, c.z)[2]);
    }
    const pal = applePalette(sample, u, v, ru, a.size.aspect);
    const tilt = 0.3 + 0.7 * hash(i, 2.2);
    const az = hash(i, 7.7) * Math.PI * 2;
    const ax = new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
    appleInto(heapGeo, { c, r, axis: ax, seed: 40 + i * 3.7 }, pal);
    if (i === 0) green = { c: c.clone(), r };
    // fillers beneath: the bowl is full, not a floating layer
    if (ru > 0.02) {
      for (let k = 0; k < 2; k++) {
        const lat = radial(hash(i, k + 5) * Math.PI * 2).multiplyScalar(0.12 * r * (k + 1));
        const fc = c.clone().addScaledVector(n, -r * (1.35 + 0.5 * k)).add(lat);
        const h = clamp(-axial(fc) / FIT.depth, 0, 0.95);
        const limit = radiusAt(h) - WALL - r * 0.9;
        const rd = radialDist(fc);
        if (rd > limit && rd > 1e-3) {
          const dd = fc.clone().sub(C);
          const ax0 = dd.dot(n);
          const rad = dd.addScaledVector(n, -ax0).multiplyScalar(Math.max(0, limit) / rd);
          fc.copy(C).addScaledVector(n, ax0).add(rad);
        }
        const fp = { ground: pal.ground.clone().offsetHSL(0.02 * k, 0, -0.04), blush: pal.blush.clone(), dark: pal.dark };
        appleInto(heapGeo, { c: fc, r: r * 0.92, axis: ax.clone().applyAxisAngle(n, 1.3 + k), seed: 90 + i * 5 + k }, fp);
      }
    }
  });
  const heapMesh = depth.add(addMesh(group, 'basket:heap', heapGeo.build(), heapMat), HEAP);
  if (green) {
    const g = green as { c: THREE.Vector3; r: number };
    const [u, v] = ANCHOR.greenApple;
    const p = rayHitSphere(eye, u, v, g.c, g.r);
    a.mark('green-apple', heapMesh, a.pixel(u, v, -p.z));
  }

  /* ----- footprint: the walk passes round it ----- */
  const outerPos = (group.getObjectByName('basket:outer') as THREE.Mesh).geometry.getAttribute('position');
  const foot2: [number, number][] = [];
  for (let i = 0; i < outerPos.count; i += 7) foot2.push([outerPos.getX(i), outerPos.getZ(i)]);
  const handlePos = handleMesh.geometry.getAttribute('position');
  for (let i = 0; i < handlePos.count; i += 5) if (handlePos.getY(i) < LEVEL.table + 1.75) foot2.push([handlePos.getX(i), handlePos.getZ(i)]);
  const hull = convexHull(foot2);
  blockPoly(hull);

  buildBlock(a, depth, outerPos);

  return { centre: C, axis: n, hull };
}

/**
 * The wooden block propping the basket: square at its left end (as painted), its
 * top then follows the wicker's underside down to the table, so the tipped basket
 * actually rests on it.
 */
function buildBlock(a: AtelierContext, depth: DepthPass, basketPos: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): void {
  const group = a.group('block');
  const mat = paintedMaterial(a, 'block', BLOCK, 4.8, '#8e7148', { roughness: 0.9 });
  const zf = -4.44;
  const zb = -4.7;
  const x0 = -2.33;
  const topY = -0.186;
  const under = (x: number): number => {
    let m = Infinity;
    for (let i = 0; i < basketPos.count; i++) {
      const bx = basketPos.getX(i);
      if (Math.abs(bx - x) > 0.035) continue;
      const bz = basketPos.getZ(i);
      if (bz > zf + 0.02 || bz < zb - 0.02) continue;
      m = Math.min(m, basketPos.getY(i));
    }
    return m;
  };
  const prof: [number, number][] = [];
  let xEnd = x0 + 0.4;
  for (let x = x0; x < -1.0; x += 0.05) {
    const y = Math.min(topY, under(x) - 0.012);
    if (y <= LEVEL.table + 0.03) {
      xEnd = x;
      prof.push([x, LEVEL.table + 0.03]);
      break;
    }
    prof.push([x, y]);
    xEnd = x;
  }
  // front polygon (x, y), counter-clockwise seen from the front
  const poly: [number, number][] = [[x0, LEVEL.table], [xEnd + 0.03, LEVEL.table], ...prof.slice().reverse()];
  const g = new Geo();
  const wood = (x: number, y: number, z: number, face: number) => {
    const grain = fbm(x * 2.0, y * 26.0 + z * 3.0, face);
    return col('#7d5f3a').lerp(col('#b08d5c'), 0.25 + 0.5 * grain).multiplyScalar(face === 1 ? 1.08 : 0.92);
  };
  // front and back faces (fan from the first corner; the outline is convex enough)
  for (const [z, flip] of [[zf, false], [zb, true]] as const) {
    const base = g.count;
    for (const [x, y] of poly) g.vert([x, y, z], wood(x, y, z, 0));
    for (let k = 1; k + 1 < poly.length; k++) {
      if (flip) g.tri(base, base + k + 1, base + k);
      else g.tri(base, base + k, base + k + 1);
    }
  }
  // sides round the outline
  for (let k = 0; k < poly.length; k++) {
    const [ax, ay] = poly[k];
    const [bx, by] = poly[(k + 1) % poly.length];
    const v0 = g.vert([ax, ay, zf], wood(ax, ay, zf, 1));
    const v1 = g.vert([bx, by, zf], wood(bx, by, zf, 1));
    const v2 = g.vert([bx, by, zb], wood(bx, by, zb, 1));
    const v3 = g.vert([ax, ay, zb], wood(ax, ay, zb, 1));
    g.quad(v0, v3, v2, v1);
  }
  depth.add(addMesh(group, 'block:wedge', g.build(), mat));
  blockPoly([[x0, zf], [xEnd + 0.03, zf], [xEnd + 0.03, zb], [x0, zb]]);
  blockCircle(x0 + 0.1, (zf + zb) / 2, 0.05);
}

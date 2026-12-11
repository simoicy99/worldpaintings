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

  /* ----- woven walls: the left study's diagonal plait, flat strips crossing over and under ----- */
  // strip coordinates: 54 strips each way round the wall (an even count closes the plait), about
  // 0.11 m wide on this basket, running at ±45° up the wall
  const AROUND = 54;
  const UP = 7;
  const weave = (th: number, h: number) => {
    const t = (th / (Math.PI * 2)) * AROUND;
    const p = t + h * UP;
    const q = t - h * UP;
    const ip = Math.floor(p);
    const iq = Math.floor(q);
    const fp = p - ip;
    const fq = q - iq;
    const pOnTop = (ip + iq) % 2 === 0;
    // across the top strip: a flat crown with dark gaps at its edges; along it: ducking under at
    // both ends of the crossing
    const across = pOnTop ? fp : fq;
    const alongF = pOnTop ? fq : fp;
    const bump = Math.pow(Math.sin(Math.PI * across), 0.25);
    const duck = 0.7 + 0.3 * Math.sin(Math.PI * alongF);
    const disp = 0.02 * bump * duck - 0.012 * (1 - bump);
    const strip = pOnTop ? ip : 1000 + iq;
    const tone = hash(strip * 0.37, 3.3);
    // splints of differing ripeness: the two directions differ a little, each splint its own tone
    let c = UMBER.clone().lerp(WICKER, 0.2 + 0.7 * tone + (pOnTop ? 0.08 : -0.05));
    c.lerp(WICKER_LIGHT, (0.25 + 0.45 * hash(strip, Math.floor(alongF * 3))) * bump * duck);
    c = c.lerp(UMBER_DARK, 0.85 * (1 - bump) + 0.3 * (1 - duck));
    return { disp, c };
  };

  const outer = new Geo();
  const NT = 320;
  const NH = 78;
  outer.grid(
    NT,
    NH,
    (s, t) => {
      const th = s * Math.PI * 2;
      const h = 0.02 + t * 0.98;
      const w = weave(th, h);
      const r = radiusAt(h) + w.disp;
      const c = w.c.clone();
      const shade = fbm(th * 3.0, h * 4.0);
      c.multiplyScalar(0.85 + 0.3 * shade);
      return [ringPoint(th, h, r), c];
    },
    true,
    true,
  );
  depth.add(addMesh(group, 'basket:outer', outer.build(), mat));

  const inner = new Geo();
  inner.grid(
    NT / 2,
    NH / 2,
    (s, t) => {
      const th = s * Math.PI * 2;
      const h = 0.02 + t * 0.9;
      const w = weave(th + 0.03, h);
      const r = radiusAt(h) - WALL - w.disp * 0.6;
      const c = w.c.clone().multiplyScalar(0.6);
      return [ringPoint(th, h, r), c];
    },
    true,
  );
  // inner floor (closing the bowl under the apples)
  const floorC = C.clone().addScaledVector(n, -FIT.depth * 0.92);
  const fr = radiusAt(0.92) - WALL;
  const centreIdx = inner.vert(floorC, UMBER_DARK);
  const firstRing = inner.count;
  for (let k = 0; k < 48; k++) {
    const th = (k / 48) * Math.PI * 2;
    inner.vert(floorC.clone().addScaledVector(radial(th), fr), UMBER);
  }
  for (let k = 0; k < 48; k++) inner.tri(centreIdx, firstRing + k, firstRing + ((k + 1) % 48));
  depth.add(addMesh(group, 'basket:inner', inner.build(), mat));

  /* ----- braided rim ----- */
  const rim = new Geo();
  const RT = 360;
  const RP = 12;
  rim.grid(
    RT,
    RP,
    (s, t) => {
      const th = s * Math.PI * 2;
      const ps = t * Math.PI * 2;
      const tw = 0.062 * (1 + 0.2 * Math.cos(2 * ps - th * 30));
      const centre = ringPoint(th, 0.0, FIT.rim - WALL * 0.45).addScaledVector(n, 0.02);
      const p = centre.addScaledVector(radial(th), Math.cos(ps) * tw).addScaledVector(n, Math.sin(ps) * tw);
      const strand = 0.5 + 0.5 * Math.cos(2 * ps - th * 30);
      const c = UMBER.clone().lerp(WICKER_LIGHT, 0.2 + 0.45 * strand).multiplyScalar(0.8 + 0.3 * hash(Math.floor(th * 30), 1));
      return [p, c];
    },
    true,
    false,
  );
  depth.add(addMesh(group, 'basket:rim', rim.build(), mat));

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

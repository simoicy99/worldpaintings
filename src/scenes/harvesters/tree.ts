import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { leftThePainter } from './sky';
import * as T from './traces';
import { addMesh, clamp, inFrame, insideRing, loft, merge, paintOf, paintToward, scanRing, seeded, vcMaterial, vnoise, type Station } from './util';

/**
 * The pear tree at the seam of the painting, in the round.
 *
 * Trunk: a loft whose girth at every image row is the traced trunk's width at
 * the trunk's depth, flaring into roots on the bench. Limbs: traced as (u, v)
 * polylines with a depth offset each, swept as tapering tubes, carrying
 * twigs out of the picture plane in every direction. Leaves: cards placed
 * on every leafy pixel of the painted crown (on the ray through it, near the
 * limb that carries it) and in clusters along every limb and twig, so the crown
 * has depth from the side and behind. Pears where the canvas paints them.
 */

export interface Pear {
  group: THREE.Group;
  base: THREE.Vector3;
  depth: number;
  /** trunk radius at the anchor row */
  radiusAt: (v: number) => number;
}

const BARK = new THREE.Color('#6a4b2e');
const BARK_DARK = new THREE.Color('#3b2a1a');
const BARK_LIGHT = new THREE.Color('#8f7556');


const barkPaint = (seed: number) => (p: THREE.Vector3, _t: number, n: THREE.Vector3) => {
  // vertical furrows of the pear bark, lighter where the light catches the ridges
  const fur = vnoise(Math.atan2(n.z, n.x) * 6 + seed, p.y * 1.3);
  const c = BARK_DARK.clone().lerp(BARK, 0.4 + 0.6 * fur).lerp(BARK_LIGHT, 0.25 * clamp(n.y + 0.2, 0, 1) + 0.15 * vnoise(p.x * 9, p.y * 9 + p.z * 9));
  return c;
};

export function buildPear(a: AtelierContext, sample: (u: number, v: number, out?: THREE.Color) => THREE.Color): Pear {
  const group = a.group('pear-tree');
  const base = a.fromGround(0.634, 0.83);
  const D = -base.z;
  const bark = paintOf(a, 'pear-tree:trunk', T.TRUNK, D - 0.3, '#ffffff');
  const r = seeded(1565);

  /* ----- trunk ----- */
  const st: Station[] = [];
  const widths: Array<[number, number]> = [];
  for (let v = 0.845; v >= 0.24; v -= 0.012) {
    const s = scanRing(T.TRUNK, v);
    if (!s) continue;
    const [ul, ur] = s;
    const uc = (ul + ur) / 2;
    const c = a.pixel(uc, v, D);
    const half = ((a.pixel(ur, v, D).x - a.pixel(ul, v, D).x) / 2) * 1.05;
    widths.push([v, half]);
    // a slight lean away from us as it climbs
    const climb = c.y - base.y;
    c.z -= 0.05 * climb;
    st.push({ c, r: half, r2: half * 0.9 });
  }
  // root flare below the visible foot
  const foot = st[0];
  st.unshift({ c: new THREE.Vector3(foot.c.x, a.ground(foot.c.x, foot.c.z) - 0.35, foot.c.z), r: foot.r * 1.5, r2: foot.r * 1.4 });
  // carry the trunk on into the fork above the traced top
  const last = st[st.length - 1];
  st.push({ c: last.c.clone().add(new THREE.Vector3(0.02, 0.45, -0.05)), r: last.r * 0.85, r2: last.r * 0.8 });
  const trunkGeo = loft(st, barkPaint(3), 20, (t, ang) => 1 + 0.06 * Math.sin(ang * 5 + t * 9) * (1 - t * 0.6) + (t < 0.12 ? 0.18 * Math.max(0, Math.sin(ang * 4 + 1)) * (1 - t / 0.12) : 0));
  paintToward(trunkGeo, a.eye, true);
  const trunkMesh = addMesh('pear-tree:trunk', trunkGeo, bark, group, true);
  a.block(base.x, base.z, foot.r * 1.1);

  /* ----- roots spreading over the bench (the right-hand study) ----- */
  const limbGeos: THREE.BufferGeometry[] = [];
  const rootAngles = [0.3, 1.25, 2.2, 3.3, 4.25, 5.3];
  for (const ang of rootAngles) {
    const len = 1.1 + 0.8 * r();
    const pts: Station[] = [];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5;
      const x = base.x + Math.cos(ang) * (foot.r * 0.7 + len * t);
      const z = base.z + Math.sin(ang) * (foot.r * 0.7 + len * t);
      const y = a.ground(x, z) + 0.12 * (1 - t) - 0.06 * t;
      pts.push({ c: new THREE.Vector3(x, y, z), r: 0.16 * (1 - t * 0.85), r2: 0.1 * (1 - t * 0.8) });
    }
    limbGeos.push(loft(pts, barkPaint(ang), 9));
  }

  // Geometry the painter could see against open sky would show the sky's paint
  // shaded by the light: keep everything unpainted out of those pixels.
  const skyCol = new THREE.Color();
  const skySrgb = new THREE.Color();
  const overSky = (p: THREE.Vector3) => {
    const pq = a.project(p);
    if (!pq || pq.u < 0 || pq.u > 1 || pq.v < 0 || pq.v > 1) return false;
    sample(pq.u, pq.v, skyCol);
    skySrgb.copy(skyCol).convertLinearToSRGB();
    const lum = 0.3 * skySrgb.r + 0.59 * skySrgb.g + 0.11 * skySrgb.b;
    return lum > 0.6 || (skySrgb.b > skySrgb.g && lum > 0.5);
  };
  const anyOverSky = (pts: THREE.Vector3[], steps = 6) => {
    for (let i = 1; i < pts.length; i++) for (let k = 0; k <= steps; k++) if (overSky(pts[i - 1].clone().lerp(pts[i], k / steps))) return true;
    return false;
  };
  /* ----- traced limbs ----- */
  const limbPts: Array<{ p: THREE.Vector3; r: number; u: number; v: number; depth: number }> = [];
  const limbLines: THREE.Vector3[][] = [];
  for (const L of T.LIMBS) {
    const line: Station[] = L.pts.map(([u, v, off, rad], i) => {
      // no thicker than the painted limb: shrink while either flank lands on open sky
      const c = a.pixel(u, v, D + off);
      const nb = L.pts[Math.min(i + 1, L.pts.length - 1)];
      const pb = L.pts[Math.max(i - 1, 0)];
      const du = (nb[0] - pb[0]) * a.size.aspect;
      const dv = nb[1] - pb[1];
      const len = Math.hypot(du, dv) || 1;
      const side = new THREE.Vector3(-dv / len, -du / len, 0);
      let r = rad;
      while (r > 0.014 && (overSky(c.clone().addScaledVector(side, r * 0.8)) || overSky(c.clone().addScaledVector(side, -r * 0.8)))) r *= 0.8;
      return { c, r, r2: r * 0.95 };
    });
    // fold the limb a little in and out of the picture plane so it is not a flat fan
    line.forEach((s, i) => (s.c.z += 0.25 * Math.sin(i * 1.3 + L.name.length)));
    limbGeos.push(loft(line, barkPaint(L.name.length), 9));
    limbLines.push(line.map((s) => s.c));
    L.pts.forEach(([u, v, off, rad], i) => limbPts.push({ p: line[i].c, r: rad, u, v, depth: D + off }));
  }
  // limbs the painter cannot see: toward us and away, giving the crown its depth
  const fork = st[st.length - 1].c;
  const hidden: Array<[number, number, number, number]> = [
    [-0.6, 2.4, 2.6, 0.11],
    [0.9, 2.8, 2.2, 0.1],
    [-0.3, 2.6, -2.8, 0.11],
    [1.4, 2.2, -2.4, 0.09],
    [-2.2, 1.8, 1.2, 0.08],
    [2.6, 1.6, -1.0, 0.08],
  ];
  for (const [dx0, dy0, dz0, rad] of hidden) {
    // shorten a hidden limb until the painter sees it only against the crown
    for (let sc = 1; sc > 0.3; sc -= 0.15) {
      const [dx, dy, dz] = [dx0 * sc, dy0 * sc, dz0 * sc];
      const p0 = fork.clone().add(new THREE.Vector3(0, -0.4, 0));
      const p1 = p0.clone().add(new THREE.Vector3(dx * 0.45, dy * 0.4, dz * 0.45));
      const p2 = p0.clone().add(new THREE.Vector3(dx, dy, dz));
      const p3 = p2.clone().add(new THREE.Vector3(dx * 0.4, dy * 0.2 + 0.4 * sc, dz * 0.4));
      const line = [p0, p1, p2, p3];
      if (anyOverSky(line)) continue;
      limbGeos.push(loft(line.map((c, i) => ({ c, r: rad * (1 - i * 0.27) })), barkPaint(dx0), 8));
      limbLines.push(line);
      break;
    }
  }

  /* ----- twigs out of every limb ----- */
  const twigEnds: Array<{ p: THREE.Vector3; d: THREE.Vector3 }> = [];
  for (const line of limbLines) {
    for (let i = 1; i < line.length; i++) {
      const a0 = line[i - 1];
      const a1 = line[i];
      const n = 1 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const s = a0.clone().lerp(a1, r());
        const dir = new THREE.Vector3(r() - 0.5, r() * 0.8 - 0.15, r() - 0.5).normalize();
        const len = 0.45 + r() * 1.1;
        const m = s.clone().addScaledVector(dir, len * 0.5).add(new THREE.Vector3(0, 0.08, 0));
        const e = s.clone().addScaledVector(dir, len);
        if (anyOverSky([s, m, e], 4)) continue;
        limbGeos.push(loft([{ c: s, r: 0.022 }, { c: m, r: 0.014 }, { c: e, r: 0.006 }], barkPaint(k), 5));
        twigEnds.push({ p: e, d: dir });
        twigEnds.push({ p: m, d: dir });
      }
    }
  }
  const limbsGeo = merge(limbGeos);
  paintToward(limbsGeo, a.eye, true);
  addMesh('pear-tree:limbs-and-twigs', limbsGeo, bark, group, true);

  /* ----- leaves ----- */
  const crownMat = paintOf(a, 'pear-tree:crown', T.CROWN, D + 0.4, '#ffffff');
  crownMat.side = THREE.DoubleSide;
  const leafGeo = leafGeometry();
  const leaves: Array<{ p: THREE.Vector3; size: number; c: THREE.Color; face: number }> = [];
  const W = a.size.width;
  const H = a.size.height;
  const step = 4.4;
  const col = new THREE.Color();
  const srgb = new THREE.Color();
  const mPerPx = (depth: number) => (2 * Math.tan((46 * Math.PI) / 360) * depth) / H;
  let minU = 1;
  let maxV = 0;
  for (const [u, v] of T.CROWN) {
    minU = Math.min(minU, u);
    maxV = Math.max(maxV, v);
  }
  const nearestLimb = (u: number, v: number) => {
    let best = limbPts[0];
    let bd = Infinity;
    for (const q of limbPts) {
      const d = Math.hypot((q.u - u) * a.size.aspect, q.v - v);
      if (d < bd) {
        bd = d;
        best = q;
      }
    }
    return best;
  };
  for (let py = 0; py < maxV * H; py += step) {
    for (let px = minU * W; px < W; px += step) {
      const u = (px + (r() - 0.5) * step) / W;
      const v = (py + (r() - 0.5) * step) / H;
      if (!insideRing(T.CROWN, u, v) || insideRing(T.TRUNK, u, v)) continue;
      sample(u, v, col);
      srgb.copy(col).convertLinearToSRGB();
      const lum = 0.3 * srgb.r + 0.59 * srgb.g + 0.11 * srgb.b;
      if (lum > 0.6 || (srgb.b > srgb.g && lum > 0.5)) continue;
      const q = nearestLimb(u, v);
      const depth = q.depth + (r() - 0.5) * 2.2 + 0.5 * (r() - 0.5);
      const p = a.pixel(u, v, Math.max(D - 2.5, depth));
      leaves.push({ p, size: step * 1.75 * mPerPx(-p.z), c: col.clone(), face: 1 });
    }
  }
  // clusters along limbs and twigs, all round the crown
  const green = [new THREE.Color('#2f3a1c'), new THREE.Color('#44502a'), new THREE.Color('#566236'), new THREE.Color('#3a4524')];
  // leaves the painter would see against open sky: only in the walker's crown
  const unseen: typeof leaves = [];
  const cluster = (c: THREE.Vector3, n: number, spread: number) => {
    for (let k = 0; k < n; k++) {
      const p = c.clone().add(new THREE.Vector3((r() - 0.5) * spread, (r() - 0.35) * spread, (r() - 0.5) * spread));
      const L = { p, size: 0.05 + 0.04 * r(), c: green[Math.floor(r() * green.length)].clone().multiplyScalar(0.8 + 0.4 * r()), face: 0 };
      (overSky(p) ? unseen : leaves).push(L);
    }
  };
  for (const t of twigEnds) cluster(t.p, 9, 0.42);
  for (const line of limbLines) {
    for (let i = 1; i < line.length; i++) {
      const len = line[i].distanceTo(line[i - 1]);
      for (let k = 0; k < Math.ceil(len * 3); k++) cluster(line[i - 1].clone().lerp(line[i], r()).add(new THREE.Vector3(0, 0.15, 0)), 6, 0.6);
    }
  }
  const eye = a.eye;
  const leafMesh = new THREE.InstancedMesh(leafGeo, crownMat, leaves.length);
  leafMesh.name = 'pear-tree:leaves';
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const look = new THREE.Matrix4();
  const up = new THREE.Vector3(0, 1, 0);
  const roll = new THREE.Quaternion();
  const zAxis = new THREE.Vector3(0, 0, 1);
  /*
   * Two crowns share every leaf. From the painter's place the painted crown: each leaf carries
   * the canvas exactly. Off his line of sight a painted leaf would fall back toward the mean
   * paint of the whole crown outline (mostly sky, so grey), so once the visitor walks away the
   * walker's crown fades in instead (dithered, no sorting): the same leaves in their own sampled
   * greens, lit, larger, and with the leaves the painter only saw against the sky.
   */
  const all = [...leaves, ...unseen];
  const walkMat = vcMaterial(a, THREE.DoubleSide);
  walkMat.alphaHash = true;
  walkMat.opacity = 0;
  const walkMesh = new THREE.InstancedMesh(leafGeo, walkMat, all.length);
  walkMesh.name = 'pear-tree:leaves-off-the-painters-line';
  all.forEach((L, i) => {
    // painted leaves face the painter (±50°), the rest any way
    const target = L.face ? eye.clone().add(new THREE.Vector3((r() - 0.5) * 6, (r() - 0.5) * 6, (r() - 0.5) * 6)) : L.p.clone().add(new THREE.Vector3(r() - 0.5, r() - 0.3, r() - 0.5));
    look.lookAt(target, L.p, up);
    q.setFromRotationMatrix(look);
    roll.setFromAxisAngle(zAxis, r() * Math.PI * 2);
    q.multiply(roll);
    if (i < leaves.length) {
      m.compose(L.p, q, s.setScalar(L.size));
      leafMesh.setMatrixAt(i, m);
      leafMesh.setColorAt(i, L.c);
    }
    m.compose(L.p, q, s.setScalar(L.size * (L.face ? 1.7 : 2.2)));
    walkMesh.setMatrixAt(i, m);
    walkMesh.setColorAt(i, L.c.clone().multiplyScalar(L.face ? 1.1 : 1));
  });
  walkMesh.instanceMatrix.needsUpdate = true;
  if (walkMesh.instanceColor) walkMesh.instanceColor.needsUpdate = true;
  walkMesh.castShadow = true;
  walkMesh.frustumCulled = false;
  walkMesh.visible = false;
  group.add(walkMesh);
  leafMesh.instanceMatrix.needsUpdate = true;
  if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
  leafMesh.castShadow = true;
  // self-shadowing darkens the painted leaves against the canvas
  leafMesh.receiveShadow = false;
  leafMesh.frustumCulled = false;
  group.add(leafMesh);
  // the trunk is always drawn: it hands the crown over between the two leaf sets
  const eyeAt = a.eye.clone();
  trunkMesh.frustumCulled = false;
  trunkMesh.onBeforeRender = (_r, _s, camera) => {
    const gone = leftThePainter(camera.position, eyeAt);
    walkMesh.visible = gone > 0.01;
    walkMat.opacity = gone;
    leafMesh.visible = gone < 0.99;
  };

  /* ----- pears where the canvas paints them, and on the hidden side ----- */
  const pears: Array<{ p: THREE.Vector3; c: THREE.Color; s: number }> = [];
  const cell = 7;
  for (let py = 0; py < maxV * H; py += cell) {
    for (let px = minU * W; px < W; px += cell) {
      let n = 0;
      let su = 0;
      let sv = 0;
      const acc = new THREE.Color(0, 0, 0);
      for (let yy = 0; yy < cell; yy += 1.5) {
        for (let xx = 0; xx < cell; xx += 1.5) {
          const u = (px + xx) / W;
          const v = (py + yy) / H;
          sample(u, v, col);
          srgb.copy(col).convertLinearToSRGB();
          if (srgb.r > 0.36 && srgb.r - srgb.g > 0.1 && srgb.r - srgb.b > 0.2 && srgb.g > srgb.b) {
            n++;
            su += u;
            sv += v;
            acc.add(col);
          }
        }
      }
      if (n < 5) continue;
      const u = su / n;
      const v = sv / n;
      if (!insideRing(T.CROWN, u, v)) continue;
      const qd = nearestLimb(u, v);
      const p = a.pixel(u, v, qd.depth - 0.4 - r() * 0.6);
      pears.push({ p, c: acc.multiplyScalar(1 / n), s: 0.032 + 0.01 * r() });
    }
  }
  // the painted pears carry the canvas; extra fruit only where the painter cannot see
  const painted = pears.length;
  for (const t of twigEnds) {
    const tp = t.p.clone().add(new THREE.Vector3(0, -0.1, 0));
    if (inFrame(a, tp, 0.02)) continue;
    if (r() < 0.12) pears.push({ p: t.p.clone().add(new THREE.Vector3(0, -0.1, 0)), c: new THREE.Color(r() < 0.5 ? '#9a5a26' : '#b5853a').convertSRGBToLinear(), s: 0.035 + 0.01 * r() });
  }
  const pearSets: Array<[string, Array<{ p: THREE.Vector3; c: THREE.Color; s: number }>, THREE.Material]> = [
    ['pear-tree:painted-pears', pears.slice(0, painted), crownMat],
    ['pear-tree:hidden-pears', pears.slice(painted), vcMaterial(a)],
  ];
  for (const [name, set, mat] of pearSets) {
    if (!set.length) continue;
    const pg = pearGeometry();
    const pm = new THREE.InstancedMesh(pg, mat, set.length);
    pm.name = name;
    set.forEach((P, i) => {
      q.setFromAxisAngle(zAxis, (r() - 0.5) * 0.5);
      m.compose(P.p, q, s.setScalar(P.s));
      pm.setMatrixAt(i, m);
      pm.setColorAt(i, P.c.clone().convertLinearToSRGB().multiplyScalar(1.15).convertSRGBToLinear());
    });
    pm.instanceMatrix.needsUpdate = true;
    if (pm.instanceColor) pm.instanceColor.needsUpdate = true;
    pm.castShadow = true;
    pm.frustumCulled = false;
    group.add(pm);
  }

  const radiusAt = (v: number) => {
    let best = widths[0][1];
    let bd = Infinity;
    for (const [vv, w] of widths) {
      if (Math.abs(vv - v) < bd) {
        bd = Math.abs(vv - v);
        best = w;
      }
    }
    return best;
  };
  console.debug(`harvesters: pear tree at depth ${D.toFixed(2)} m, ${leaves.length} leaves, ${pears.length} pears`);
  return { group, base, depth: D, radiusAt };
}

/** A pear leaf: pointed oval with a folded midrib, unit length along +Y, facing +Z. */
export function leafGeometry(): THREE.BufferGeometry {
  const outline: Array<[number, number, number]> = [
    [0, 0, 0],
    [0.2, 0.22, 0.06],
    [0.26, 0.48, 0.08],
    [0.18, 0.76, 0.05],
    [0, 1, 0],
    [-0.18, 0.76, 0.05],
    [-0.26, 0.48, 0.08],
    [-0.2, 0.22, 0.06],
  ];
  const rib: Array<[number, number, number]> = [
    [0, 0.25, -0.02],
    [0, 0.5, -0.03],
    [0, 0.75, -0.02],
  ];
  const pos: number[] = [];
  const push = (p: [number, number, number]) => pos.push(p[0], p[1] - 0.5, p[2]);
  const tri = (x: [number, number, number], y: [number, number, number], z: [number, number, number]) => {
    push(x);
    push(y);
    push(z);
  };
  const [o0, o1, o2, o3, o4, o5, o6, o7] = outline;
  const [r1, r2, r3] = rib;
  // right half
  tri(o0, o1, r1);
  tri(o1, o2, r1);
  tri(r1, o2, r2);
  tri(o2, o3, r2);
  tri(r2, o3, r3);
  tri(o3, o4, r3);
  // left half
  tri(o0, r1, o7);
  tri(o7, r1, o6);
  tri(r1, r2, o6);
  tri(o6, r2, o5);
  tri(r2, r3, o5);
  tri(o5, r3, o4);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3));
  g.computeVertexNormals();
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(1), 1));
  return g;
}

function pearGeometry(): THREE.BufferGeometry {
  // pear profile revolved: unit ~ radius 1 at the belly, narrow neck up
  const prof: THREE.Vector2[] = [];
  const pts: Array<[number, number]> = [
    [0.0, -1.0],
    [0.7, -0.85],
    [1.0, -0.4],
    [0.95, 0.1],
    [0.65, 0.55],
    [0.45, 0.95],
    [0.3, 1.3],
    [0.0, 1.4],
  ];
  for (const [x, y] of pts) prof.push(new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(prof, 10);
  const n = g.getAttribute('position').count;
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(n * 3).fill(1), 3));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Array(n).fill(1), 1));
  return g;
}

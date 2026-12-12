import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { crown, fringe, nearestUV, puff, type Wood } from './crown';
import { Mesher, barkLike, crownPaint, dabGeometry, eraseCells, inPoly, instanced, paintOf, seeded, twigGeometry, vnoise, type Dab, type Source } from './paint';
import {
  ANCHORS,
  HERO_BOUGHS,
  HERO_CROWN,
  HERO_SECONDARY,
  HERO_TRUNK,
  HERO_TRUNK_OUTLINE,
  PROP_FOOT,
  PROP_OUTLINE,
  PROP_POLE,
  PROP_STAKE,
  RAKE_BAR,
  RAKE_HANDLE,
  RAKE_OUTLINE,
  type LimbTrace,
  type Trace,
  type UV,
} from './traces';

/**
 * How far each bough travels toward (−) or away from (+) the painter between its foot and its tip,
 * metres. The long diagonal reaches forward over the grass, the right bough leans back, so the
 * crown is about three metres deep and the boughs slide past one another as you walk.
 */
const REACH: Record<string, number> = {
  'long-diagonal': -1.5,
  'left-limb': -0.85,
  'centre-left': 0.75,
  'centre-up': 1.15,
  'blossom-bough': -0.55,
  'right-bough': 0.95,
  'far-right': 0.35,
  'pale-stem': -0.35,
  'right-mid': 0.45,
  'top-shoot': 0.25,
  'blossom-left': -0.35,
  'blossom-right': 0.15,
};

export const BARK = {
  maroon: new THREE.Color('#5b2b31'),
  deep: new THREE.Color('#3b2330'),
  blue: new THREE.Color('#7f9ea2'),
  violet: new THREE.Color('#6d5767'),
  ochre: new THREE.Color('#c39a55'),
  orange: new THREE.Color('#b4562f'),
  wood: new THREE.Color('#8a5a35'),
};

export interface Hero {
  group: THREE.Group;
  wood: Wood[];
  /** trunk foot on the ground */
  foot: THREE.Vector3;
  /** forward depth of the trunk axis */
  depth: number;
  /** sampled bloom colours of the crown */
  palette: THREE.Color[];
}

/** Outline of a traced limb: its centre line grown to the painted width (source pixels). */
export function limbOutline(a: AtelierContext, pts: Trace[], grow = 1.3, minPx = 3): UV[] {
  const W = a.size.width;
  const H = a.size.height;
  const left: UV[] = [];
  const right: UV[] = [];
  pts.forEach(([u, v, w], i) => {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    let tx = (p1[0] - p0[0]) * W;
    let ty = (p1[1] - p0[1]) * H;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const half = Math.max(minPx, (w * W * grow) / 2);
    left.push([u + (-ty * half) / W, v + (tx * half) / H]);
    right.push([u - (-ty * half) / W, v - (tx * half) / H]);
  });
  return left.concat(right.reverse());
}

/**
 * Centre each traced point on its painted stroke: scan across the path in the original, take the
 * run of bark paint nearest the trace, move the point to the run's middle and use its width.
 * Points where no bark run is found (pale stems, bloom over the limb) keep the hand trace, and the
 * shifts are smoothed along the limb so the tube does not kink.
 */
function fitStroke(a: AtelierContext, src: Source, pts: Trace[]): Trace[] {
  const W = a.size.width;
  const H = a.size.height;
  const shift: number[] = [];
  const width: number[] = [];
  const normals: [number, number][] = [];
  pts.forEach(([u, v, w], i) => {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    let tx = (p1[0] - p0[0]) * W;
    let ty = (p1[1] - p0[1]) * H;
    const l = Math.hypot(tx, ty) || 1;
    tx /= l;
    ty /= l;
    const nx = -ty;
    const ny = tx;
    normals.push([nx, ny]);
    const wPx = w * W;
    const S = Math.round(Math.max(6, wPx * 1.1));
    const bark: boolean[] = [];
    for (let t = -S; t <= S; t++) bark.push(barkLike(src.rgb(u + (nx * t) / W, v + (ny * t) / H, 0)));
    // runs of bark paint, allowing one-pixel gaps in the impasto
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let s = 0; s < bark.length; s++) {
      if (!bark[s]) continue;
      let e = s;
      while (e + 1 < bark.length && (bark[e + 1] || (e + 2 < bark.length && bark[e + 2]))) e++;
      const mid = (s + e) / 2 - S;
      const d = s - S <= 0 && e - S >= 0 ? 0 : Math.abs(mid);
      if (e - s >= 1 && d < bestD) {
        bestD = d;
        best = [s - S, e - S];
      }
      s = e;
    }
    if (best && bestD <= Math.max(3, wPx * 0.6)) {
      shift.push((best[0] + best[1]) / 2);
      width.push(THREE.MathUtils.clamp(best[1] - best[0] + 1, wPx * 0.7, wPx * 1.5));
    } else {
      shift.push(0);
      width.push(wPx);
    }
  });
  const near = (i: number, r: number) => {
    const k: number[] = [];
    for (let j = Math.max(0, i - r); j <= Math.min(pts.length - 1, i + r); j++) k.push(j);
    return k;
  };
  return pts.map(([u, v], i) => {
    const s = near(i, 1).reduce((acc, j) => acc + shift[j], 0) / near(i, 1).length;
    // the width is the upper envelope of a wide window, so the tube is smooth and still covers
    const kw = near(i, 3);
    const mean = kw.reduce((acc, j) => acc + width[j], 0) / kw.length;
    const w = Math.max(mean, 0.8 * Math.max(...kw.map((j) => width[j])));
    const [nx, ny] = normals[i];
    return [u + (nx * s) / W, v + (ny * s) / H, w / W];
  });
}

/** Fraction along a traced path (source-pixel arc length) for each point. */
function arcFractions(a: AtelierContext, pts: Trace[]): number[] {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) {
    acc.push(acc[i - 1] + Math.hypot((pts[i][0] - pts[i - 1][0]) * a.size.width, (pts[i][1] - pts[i - 1][1]) * a.size.height));
  }
  const total = acc[acc.length - 1] || 1;
  return acc.map((x) => x / total);
}

export function buildHero(a: AtelierContext, src: Source): Hero {
  const g = a.group('flowering-tree');
  const rnd = seeded(1888);
  // world width of the frame per metre of forward depth
  const kU = a.pixel(1, 0.5, 1).x - a.pixel(0, 0.5, 1).x;
  const foot = a.fromGround(HERO_TRUNK[0][0], HERO_TRUNK[0][1]);
  const D0 = -foot.z;
  const wood: Wood[] = [];
  const meshes: Record<string, THREE.Mesh> = {};

  /* ----- trunk: pale blue-grey flank and maroon bark, flared foot, roots into the grass ----- */
  {
    const mat = paintOf(a, 'flowering-tree:trunk', HERO_TRUNK_OUTLINE, D0 - 0.2, 0.35, 'bark');
    const m = new Mesher();
    // centre and width at each traced row from the hand-traced trunk contour, so the tube fills it
    const span = (v: number): [number, number] | null => {
      const xs: number[] = [];
      const o = HERO_TRUNK_OUTLINE;
      for (let i = 0; i < o.length; i++) {
        const [ua, va] = o[i];
        const [ub, vb] = o[(i + 1) % o.length];
        if ((va - v) * (vb - v) <= 0 && va !== vb) xs.push(ua + ((v - va) / (vb - va)) * (ub - ua));
      }
      return xs.length >= 2 ? [Math.min(...xs), Math.max(...xs)] : null;
    };
    const trunk: Trace[] = HERO_TRUNK.map(([u, v, w]) => {
      const s = span(v);
      return s && s[1] - s[0] < w * 1.8 ? [(s[0] + s[1]) / 2, v, Math.max(w, s[1] - s[0])] : [u, v, w];
    });
    const pts = trunk.map(([u, v], i) => {
      const p = a.pixel(u, v, D0);
      if (i === 0) p.y = a.ground(p.x, p.z) - 0.1;
      return p;
    });
    const radii = trunk.map(([, , w]) => (w * kU * D0) / 2 * 1.06);
    // light falls from the left: blue-grey left flank, maroon on the right and up into the crotch
    const tone = (t: number, k: number) => {
      const side = Math.cos((k / 12) * Math.PI * 2 + 0.6);
      const c = BARK.maroon.clone().lerp(BARK.blue, Math.max(0, side) * (1 - t * 0.7) * 0.85);
      return c.lerp(BARK.deep, Math.max(0, -side) * 0.4).multiplyScalar(0.92 + vnoise(k * 3.1 + t * 9) * 0.16);
    };
    m.tube(pts, radii, tone, 12, 0.16, 3);
    // roots: five flares sinking into the grass
    for (let i = 0; i < 5; i++) {
      const az = (i / 5) * Math.PI * 2 + 0.4 + rnd() * 0.5;
      const dir = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
      const r0 = radii[0];
      const s = pts[0].clone().addScaledVector(dir, r0 * 0.6);
      s.y = a.ground(s.x, s.z) + 0.32;
      const e = pts[0].clone().addScaledVector(dir, r0 + 0.18 + rnd() * 0.16);
      e.y = a.ground(e.x, e.z) - 0.04;
      const mid = s.clone().lerp(e, 0.5);
      mid.y = a.ground(mid.x, mid.z) + 0.08;
      s.y -= 0.1;
      m.tube([s, mid, e], [r0 * 0.36, r0 * 0.22, r0 * 0.1], (t, k) => tone(0.05, k + i), 8, 0.2, 10 + i);
    }
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.name = 'flowering-tree:trunk';
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    meshes.trunk = mesh;
    trunk.forEach(([u, v], i) => wood.push({ u, v, d: D0, p: pts[i], r: radii[i] }));
    a.block(foot.x, foot.z, radii[0] + 0.12);
  }

  /* ----- boughs: traced paths on their own rays, each reaching forward or back ----- */
  const extensions: THREE.Vector3[] = [];
  const limbOutlines: UV[][] = [HERO_TRUNK_OUTLINE];
  const buildLimb = (traced: LimbTrace, seed: number, side: THREE.Color) => {
    const tr: LimbTrace = { id: traced.id, pts: fitStroke(a, src, traced.pts) };
    const [u0, v0] = tr.pts[0];
    const parent = nearestUV(a, wood, u0, v0);
    const base = parent ? parent.d : D0;
    const reach = REACH[tr.id] ?? 0;
    const t = arcFractions(a, tr.pts);
    const ph = seed * 1.7;
    const depths = t.map((f) => base + reach * Math.pow(f, 0.85) + 0.16 * Math.sin(f * 5.5 + ph) * f);
    const pts = tr.pts.map(([u, v], i) => a.pixel(u, v, depths[i]));
    // the tube fills the whole erased outline (painted width × 1.3, at least 3 px either side), so
    // from the painter's eye no inpainted plate shows beside a bough
    const radii = tr.pts.map(([, , w], i) => Math.max(0.011, Math.max(w * 0.68, 3.2 / a.size.width) * kU * depths[i]));
    const cap = parent ? parent.r * 0.92 : radii[0];
    for (let i = 0; i < radii.length; i++) radii[i] = Math.min(radii[i], i ? radii[i - 1] * 1.05 : cap);
    // boughs cut by the frame carry on beyond it, so the crown is whole from anywhere
    const [ue, ve] = tr.pts[tr.pts.length - 1];
    if (ve < 0.04 || ue > 0.975) {
      const n = pts.length;
      const dir = pts[n - 1].clone().sub(pts[n - 2]).normalize();
      dir.y = Math.max(dir.y, 0.35);
      dir.normalize();
      let r = radii[n - 1];
      for (let k = 1; k <= 3; k++) {
        const q = pts[pts.length - 1].clone().addScaledVector(dir, 0.32);
        q.x += (rnd() - 0.5) * 0.12;
        q.z += (rnd() - 0.5) * 0.12;
        pts.push(q);
        r = Math.max(0.005, r * 0.75);
        radii.push(r);
        extensions.push(q.clone());
      }
    }
    const outline = limbOutline(a, tr.pts);
    limbOutlines.push(outline);
    const mat = paintOf(a, `flowering-tree:${tr.id}`, outline, depths.reduce((s, x) => s + x, 0) / depths.length, 0.35, 'bark');
    const m = new Mesher();
    const tone = (f: number, k: number) => {
      const lit = Math.cos((k / 8) * Math.PI * 2 + 0.8);
      return side.clone().lerp(BARK.deep, Math.max(0, -lit) * 0.45).lerp(BARK.violet, Math.max(0, lit) * 0.18 * (1 - f)).multiplyScalar(0.9 + vnoise(seed + k * 2.3 + f * 7) * 0.2);
    };
    m.tube(pts, radii, tone, 8, 0.14, seed);
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.name = `flowering-tree:${tr.id}`;
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    meshes[tr.id] = mesh;
    tr.pts.forEach(([u, v], i) => wood.push({ u, v, d: depths[i], p: pts[i], r: radii[i] }));
    // midpoints too, so bloom finds its bough between traced points
    for (let i = 1; i < tr.pts.length; i++) {
      const [ua, va] = tr.pts[i - 1];
      const [ub, vb] = tr.pts[i];
      wood.push({ u: (ua + ub) / 2, v: (va + vb) / 2, d: (depths[i - 1] + depths[i]) / 2, p: pts[i - 1].clone().lerp(pts[i], 0.5), r: (radii[i - 1] + radii[i]) / 2 });
    }
    for (let i = tr.pts.length; i < pts.length; i++) {
      const q = a.project(pts[i]);
      if (q) wood.push({ u: q.u, v: q.v, d: -pts[i].z, p: pts[i], r: radii[i] });
    }
  };
  HERO_BOUGHS.forEach((tr, i) => buildLimb(tr, 20 + i, BARK.maroon));
  HERO_SECONDARY.forEach((tr, i) => buildLimb(tr, 40 + i, tr.id === 'pale-stem' ? BARK.blue.clone().lerp(BARK.violet, 0.3) : BARK.maroon));

  /* ----- crown: the painted bloom and leaf stipple, on twigs from the boughs ----- */
  const crownMat = crownPaint(a, 'flowering-tree:crown', ANCHORS.blossom, 9.9, 0.1);
  eraseCells(a, src, HERO_CROWN);
  const c = crown(a, src, {
    outline: HERO_CROWN,
    wood,
    step: [0.0047, 0.0037],
    size: 0.033,
    spread: 0.5,
    cell: [0.04, 0.03],
    twig: BARK.maroon.clone().lerp(BARK.deep, 0.3),
    rnd,
    covered: (u, v) => limbOutlines.some((o) => inPoly(o, u, v)),
  });
  // the far side of each cluster and the crown above and right of the frame
  const bloom = [new THREE.Color('#f3ecd2'), new THREE.Color('#f6f1e2'), new THREE.Color('#efd5cc'), new THREE.Color('#e9e2b4')];
  const extra: Dab[] = [];
  for (const cl of c.clusters) puff(extra, cl.p.clone().add(new THREE.Vector3(0, 0, -0.25)), 0.34, 14, c.palette, rnd, 0.03, bloom);
  for (const p of extensions) puff(extra, p, 0.45, 48, c.palette, rnd, 0.034, bloom);
  // past the frame's top and sides the crown grows on into an open, broken silhouette
  const twig = BARK.maroon.clone().lerp(BARK.deep, 0.3);
  const edge = fringe(a, c.clusters, { edges: { top: true, left: true, right: true }, palette: c.palette, bloom, twig, size: 0.034, rnd: seeded(8801), seed: 3.7 });
  const dabGeo = dabGeometry();
  instanced('flowering-tree:bloom', dabGeo, crownMat, c.dabs.concat(extra, edge.dabs), g);
  instanced('flowering-tree:twigs', twigGeometry(), crownMat, c.twigs.concat(edge.twigs), g);
  for (const cl of c.clusters) wood.push(cl);

  /* ----- the hay rake: ochre head on the grass, teeth up, long handle leaning into the crotch ----- */
  const rake = a.group('rake');
  {
    const mat = paintOf(a, 'rake', RAKE_OUTLINE, 5.0, 0.35);
    const m = new Mesher();
    const A = a.fromGround(...RAKE_BAR[0]);
    const B = a.fromGround(...RAKE_BAR[1]);
    A.y += 0.035;
    B.y += 0.035;
    const ochre = (f: number, k: number) => BARK.ochre.clone().multiplyScalar(0.85 + 0.3 * vnoise(k * 1.3 + f * 11));
    m.tube([A, A.clone().lerp(B, 0.5), B], [0.03, 0.032, 0.029], ochre, 6, 0.08, 5);
    // teeth along the head, turned up out of the grass
    const along = B.clone().sub(A);
    const toward = new THREE.Vector3(-along.z, 0, along.x).normalize();
    if (toward.z < 0) toward.negate();
    for (let i = 0; i < 13; i++) {
      const s = A.clone().lerp(B, 0.04 + (i / 12) * 0.92);
      const e = s.clone().add(new THREE.Vector3(0, 0.1 + rnd() * 0.02, 0)).addScaledVector(toward, -0.035);
      m.tube([s, e], [0.009, 0.006], (f, k) => BARK.wood.clone().multiplyScalar(0.8 + 0.3 * vnoise(i + k)), 5, 0.05, 60 + i, true);
    }
    // handle: straight ash pole from the head to the trunk's face at the crotch
    let best = 0;
    let bd = Infinity;
    for (let i = 0; i <= 40; i++) {
      const q = a.project(A.clone().lerp(B, i / 40));
      if (!q) continue;
      const dd = Math.hypot(q.u - RAKE_HANDLE[0][0], q.v - RAKE_HANDLE[0][1]);
      if (dd < bd) {
        bd = dd;
        best = i / 40;
      }
    }
    const hFoot = A.clone().lerp(B, best);
    hFoot.y += 0.02;
    const [tu, tv] = RAKE_HANDLE[RAKE_HANDLE.length - 1];
    const hTop = a.pixel(tu, tv, D0 - 0.16);
    const orange = (f: number, k: number) => BARK.orange.clone().lerp(BARK.ochre, f * 0.25).multiplyScalar(0.85 + 0.3 * vnoise(k * 1.7 + f * 13));
    m.tube([hFoot, hFoot.clone().lerp(hTop, 0.5), hTop], [0.024, 0.022, 0.02], orange, 7, 0.05, 7);
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.name = 'rake:wood';
    mesh.castShadow = mesh.receiveShadow = true;
    rake.add(mesh);
    for (let i = 0; i <= 6; i++) {
      const q = A.clone().lerp(B, i / 6);
      a.block(q.x, q.z, 0.05);
    }
    for (let i = 0; i <= 5; i++) {
      const q = hFoot.clone().lerp(hTop, i / 10);
      a.block(q.x, q.z, 0.04);
    }
    // anchor: on the head bar where the painting puts its ochre crosspiece
    let tb = 0;
    let td = Infinity;
    for (let i = 0; i <= 60; i++) {
      const q = a.project(A.clone().lerp(B, i / 60).add(new THREE.Vector3(0, 0.03, 0)));
      if (!q) continue;
      const dd = Math.hypot(q.u - ANCHORS.tool[0], q.v - ANCHORS.tool[1]);
      if (dd < td) {
        td = dd;
        tb = i / 60;
      }
    }
    a.mark('tool', mesh, A.clone().lerp(B, tb).add(new THREE.Vector3(0, 0.03, 0)));
  }

  /* ----- forked prop pole under the right bough, resting in the crotch from behind ----- */
  {
    const mat = paintOf(a, 'prop-pole', PROP_OUTLINE, D0 + 0.9, 0.35);
    const m = new Mesher();
    const top = a.pixel(PROP_POLE[0][0], PROP_POLE[0][1], D0 + 0.35);
    const [fu, fv] = PROP_POLE[PROP_POLE.length - 1];
    const bottom = a.fromGround(fu, fv);
    const dF = -bottom.z;
    const tone = (f: number, k: number) => BARK.orange.clone().lerp(BARK.ochre, 0.3 + 0.2 * f).multiplyScalar(0.8 + 0.3 * vnoise(k * 2.1 + f * 9));
    m.tube([bottom, bottom.clone().lerp(top, 0.5), top], [0.036, 0.033, 0.03], tone, 7, 0.06, 11);
    // forked foot brace
    const f0 = a.pixel(PROP_FOOT[0][0], PROP_FOOT[0][1], dF);
    const f1 = a.pixel(PROP_FOOT[1][0], PROP_FOOT[1][1], dF);
    f0.y = Math.max(a.ground(f0.x, f0.z) - 0.02, f0.y);
    f1.y = Math.max(a.ground(f1.x, f1.z) + 0.05, f1.y);
    m.tube([f0, f1], [0.026, 0.02], tone, 6, 0.06, 12);
    // short stake under the pole
    let sb = 0;
    let sd = Infinity;
    for (let i = 0; i <= 40; i++) {
      const q = a.project(bottom.clone().lerp(top, i / 40));
      if (!q) continue;
      const dd = Math.abs(q.u - PROP_STAKE[0][0]);
      if (dd < sd) {
        sd = dd;
        sb = i / 40;
      }
    }
    const sTop = bottom.clone().lerp(top, sb);
    const sFoot = sTop.clone();
    sFoot.y = a.ground(sFoot.x, sFoot.z) - 0.05;
    m.tube([sFoot, sTop], [0.022, 0.018], tone, 6, 0.06, 13);
    const mesh = new THREE.Mesh(m.geometry(), mat);
    mesh.name = 'prop-pole:wood';
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    for (let i = 0; i <= 4; i++) {
      const q = bottom.clone().lerp(top, i / 8);
      a.block(q.x, q.z, 0.05);
    }
    a.block(sFoot.x, sFoot.z, 0.05);
  }

  /* ----- anchors on their own wood and bloom ----- */
  const depthNear = (u: number, v: number) => nearestUV(a, wood, u, v)?.d ?? D0;
  a.mark('trunk', meshes.trunk, a.pixel(ANCHORS.trunk[0], ANCHORS.trunk[1], D0 - 0.15));
  {
    // the long diagonal at its second elbow: its depth where it passes under the anchor
    const ld = HERO_BOUGHS.find((b) => b.id === 'long-diagonal');
    let d = D0;
    if (ld) {
      const t = arcFractions(a, ld.pts);
      let bi = 0;
      let bd = Infinity;
      ld.pts.forEach(([u, v], i) => {
        const dd = Math.hypot(u - ANCHORS.fork[0], v - ANCHORS.fork[1]);
        if (dd < bd) {
          bd = dd;
          bi = i;
        }
      });
      const base = nearestUV(a, wood.slice(0, HERO_TRUNK.length), ld.pts[0][0], ld.pts[0][1])?.d ?? D0;
      d = base + REACH['long-diagonal'] * Math.pow(t[bi], 0.85) + 0.16 * Math.sin(t[bi] * 5.5 + 20 * 1.7) * t[bi];
    }
    a.mark('fork', meshes['long-diagonal'] ?? meshes.trunk, a.pixel(ANCHORS.fork[0], ANCHORS.fork[1], d));
  }
  a.mark('blossom', meshes['blossom-left'] ?? meshes['blossom-bough'] ?? meshes.trunk, a.pixel(ANCHORS.blossom[0], ANCHORS.blossom[1], depthNear(ANCHORS.blossom[0], ANCHORS.blossom[1])));
  return { group: g, wood, foot, depth: D0, palette: c.palette };
}

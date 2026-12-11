#!/usr/bin/env node
/**
 * Off-axis geometry regression for the picture creator (src/studio/geometry).
 *
 * A single-image world is built by draping the picture over its estimated depth and giving each solid a closed
 * volume. Where the depth jumps a lot between neighbouring cells, the front surface can emit a triangle that is
 * nearly edge-on to the painter's own rays and spans a long way in depth: fine from the start pose, but once the
 * visitor walks to the side it smears into an "elongated triangle streak" or a "falsely extended side ribbon"
 * (seen in Monet's *Woman with a Parasol*, where background cloud/field reliefs streaked beside the figure).
 *
 * buildMass() bounds this by relaxing each non-subject mass's shared depth field once (limitSlant) so no
 * continuous slope runs steeper than MAX_SLANT : 1, never reaching across a genuine depth step. Because the
 * flattening is done on the shared grid, neighbouring cells keep agreeing on every painter ray — unlike moving a
 * quad's own corners, which tears the surface into cracks (front vertices on the same ray at different depths).
 *
 * This check builds a deterministic synthetic scene whose depth has exactly such steep continuous slopes, runs
 * the real analyse() + buildMasses(), and fails if (a) a built front triangle still slopes too steeply / spans
 * too far, or (b) any two front vertices lie on the same painter ray but more than SPLIT_GAP apart (a crack).
 * Before the bound the worst front triangle reaches ~23 : 1 (~2.0 m over one grid cell); after it ~12 : 1 and
 * ~1.1 m, with zero per-ray splits (the original code and the fix both split 0 here; per-quad trimming does not).
 *
 * A second check covers the confirmed subject (the figure, a closed two-sided body): on a small explicit
 * silhouette it asserts front and back meet on the innermost contour band (no open rim for the sky to show
 * through), that an interior sample has real body thickness, and that the mesh carries the subject material, which
 * the real makeMaterials() builds double-sided.
 *
 * Needs Node 23.6 or newer (native TypeScript type stripping + module.registerHooks); run here on Node 26.
 * No browser, no network.
 *   node tools/studio_geometry_check.mjs
 */
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as THREE from 'three';

// The studio sources import their siblings without a file extension (bundler resolution); add it for Node.
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && !/\.[cm]?[jt]s$/.test(spec)) {
      const target = fileURLToPath(ctx.parentURL ? new URL(spec, ctx.parentURL) : pathToFileURL(spec)) + '.ts';
      if (existsSync(target)) return next(spec + '.ts', ctx);
    }
    return next(spec, ctx);
  },
});

const geom = new URL('../src/studio/geometry/', import.meta.url);
const { analyse, rayOf } = await import(new URL('analyse.ts', geom).href);
const { buildMasses } = await import(new URL('build.ts', geom).href);
const { makeMaterials } = await import(new URL('shaders.ts', geom).href);

const MAX_FRONT_SPAN = 1.5; // metres a single front triangle may span along the painter's axis (pre-fix ~2.0)
const MAX_FRONT_SLANT = 16; // triangle depth span over its width along the ray (pre-fix ~23; the cap is per cell,
//                             so a triangle spanning two cells reaches ~2 * MAX_SLANT)
const SPLIT_GAP = 0.1; // metres: two front vertices closer than this in direction but farther apart in depth = crack
const EYE = 1.6;


/** The real material factory over inert stand-in textures (no GL context is needed to build a ShaderMaterial). */
function realMaterials(an) {
  const tex = () => new THREE.Texture();
  const paint = {
    plate: tex(), masks: tex(), brush: tex(), midFill: tex(), objSoft: tex(), groundFill: tex(), groundLow: tex(),
    tile: tex(), pano: tex(), panoRange: [0, -1], inset: [0, 0, 0, 0],
    groundTone: new THREE.Color(), haze: new THREE.Color(),
  };
  return makeMaterials(paint, {
    view: an.view, eye: new THREE.Vector3(0, EYE, 0), plateVP: new THREE.Matrix4(),
    tilePeriod: 4, hazeFrom: 10, hazeTo: 50, light: an.light,
  });
}

/** A small explicit subject: an ellipse (centre 24,34; radii 9,22) at depth 0.8 against a flat far backdrop. */
function subjectScene() {
  const w = 48;
  const h = 64;
  const n = w * h;
  const rgba = new Uint8ClampedArray(n * 4);
  const depth = new Float32Array(n);
  const subject = new Uint8Array(n);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const inside = ((x - 24) / 9) ** 2 + ((y - 34) / 22) ** 2 <= 1;
      subject[i] = inside ? 1 : 0;
      depth[i] = inside ? 0.8 : 0.1;
      const o = i * 4;
      rgba[o] = inside ? 210 : 130;
      rgba[o + 1] = inside ? 200 : 160;
      rgba[o + 2] = inside ? 190 : 215;
      rgba[o + 3] = 255;
    }
  }
  return { rgba, depth, subject, w, h, aspect: w / h };
}

/** Front (aSide 0) and back (aSide 1) vertices of a mesh as [distance from the eye, unit direction]. */
function sides(mesh) {
  const pos = mesh.geometry.getAttribute('position');
  const side = mesh.geometry.getAttribute('aSide');
  const out = { front: [], back: [] };
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i) - EYE;
    const z = pos.getZ(i);
    const d = Math.hypot(x, y, z);
    (side.getX(i) < 0.5 ? out.front : out.back).push({ d, dir: [x / d, y / d, z / d] });
  }
  return out;
}

/** Depth range of the vertices lying on the painter ray `dir` (within ~0.006 degrees). */
function onRay(list, dir) {
  const hit = list.filter((v) => v.dir[0] * dir[0] + v.dir[1] * dir[1] + v.dir[2] * dir[2] > 1 - 1e-8);
  return hit.length ? { lo: Math.min(...hit.map((v) => v.d)), hi: Math.max(...hit.map((v) => v.d)) } : null;
}

function checkSubject() {
  const { rgba, depth, subject, w, h, aspect } = subjectScene();
  const an = analyse(rgba, w, h, depth, { aspect, eye: EYE, subject });
  const body = an.masses.find((m) => m.subject);
  const materials = realMaterials(an);
  const meshes = buildMasses(an, materials, () => {});
  const mesh = body && meshes.get(body.id);
  const fails = [];
  if (!mesh) return { fails: ['no confirmed-subject mesh was built from the explicit silhouette'], stats: {} };

  if (mesh.material !== materials.subject) fails.push('the subject mesh does not carry the subject material');
  if (materials.subject.side !== THREE.DoubleSide || !materials.subject.defines?.SUBJECT) fails.push('the subject material is not the double-sided SUBJECT shader');
  if (materials.near.side === THREE.DoubleSide || materials.mid.side === THREE.DoubleSide) fails.push('a non-subject material is double-sided');

  const { front, back } = sides(mesh);
  const rayAt = (x, y) => {
    const r = rayOf(an.view, (x + 0.5) / w, (y + 0.5) / h, [0, 0, 0]);
    const l = Math.hypot(...r);
    return r.map((c) => c / l);
  };
  // The innermost contour band: subject pixels with an 8-neighbour outside the subject.
  const isBody = (x, y) => x >= 0 && y >= 0 && x < w && y < h && an.comp[y * w + x] === body.id;
  let contour = 0;
  let open = 0;
  let worstGap = 0;
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!isBody(x, y)) continue;
      let edge = false;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (!isBody(x + dx, y + dy)) edge = true;
      if (!edge) continue;
      contour += 1;
      const f = onRay(front, rayAt(x, y));
      const b = onRay(back, rayAt(x, y));
      // No back vertex on the ray (a one-pixel tip where no back quad is emitted) is closed: nothing sits behind
      // the front there. A missing front would be a hole, and any back vertex must be the front's own point.
      const gap = !f ? Infinity : b ? Math.max(Math.abs(b.lo - f.lo), Math.abs(b.hi - f.hi)) : 0;
      if (gap > worstGap) worstGap = gap;
      if (!(gap < 1e-3)) open += 1; // front and back must be the same point there, within a millimetre
    }
  }
  if (contour === 0) fails.push('the fixture has no contour band');
  if (open > 0) fails.push(`${open} of ${contour} inner-contour samples have an open rim (front/back differ by up to ${worstGap.toFixed(3)} m)`);

  const f = onRay(front, rayAt(24, 34));
  const b = onRay(back, rayAt(24, 34));
  const thickness = f && b ? b.lo - f.hi : NaN;
  if (!(Number.isFinite(thickness) && thickness > 0.2)) fails.push(`interior sample has no body thickness (${thickness} m)`);

  for (const m of meshes.values()) if (m !== mesh && m.material === materials.subject) fails.push('a non-subject mass uses the subject material');
  materials.dispose();
  return { fails, stats: { contour, open, worstGap, thickness } };
}

/** A deterministic scene: blue sky, receding ground, and a tall mid-depth bank whose depth ramps steeply. */
function scene() {
  const w = 140;
  const h = 120;
  const n = w * h;
  const rgba = new Uint8ClampedArray(n * 4);
  const depth = new Float32Array(n);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * w + x;
      const v = (y + 0.5) / h;
      const u = (x + 0.5) / w;
      let r;
      let g;
      let b;
      let d;
      if (v < 0.42) {
        r = 120;
        g = 150;
        b = 210;
        d = 0.03 + 0.02 * v; // sky (far)
      } else {
        r = 90 + 40 * u;
        g = 110;
        b = 70;
        d = 0.12 + 0.8 * ((v - 0.42) / 0.58); // ground receding to the horizon
      }
      if (u > 0.45 && u < 0.72 && v > 0.2 && v < 0.9) {
        r = 60;
        g = 90;
        b = 60;
        d = 0.3 + 0.55 * ((u - 0.45) / 0.27); // a bank that ramps 0.30 -> 0.85 across its width (steep)
      }
      const o = i * 4;
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = 255;
      depth[i] = d;
    }
  }
  let lo = Infinity;
  let hi = -Infinity;
  for (const value of depth) {
    if (value < lo) lo = value;
    if (value > hi) hi = value;
  }
  for (let i = 0; i < n; i += 1) depth[i] = (depth[i] - lo) / (hi - lo); // match the estimator's 0..1 range
  return { rgba, depth, w, h, aspect: w / h };
}

function worstFrontSpan() {
  const { rgba, depth, w, h, aspect } = scene();
  const an = analyse(rgba, w, h, depth, { aspect, eye: EYE, subject: null });
  const forward = rayOf(an.view, 0.5, 0.5, [0, 0, 0]);
  const cellWidth = (2 * an.view.tan) / h; // one grid cell's angular width (radians), as in buildMass's T2
  const axis = (p) => p[0] * forward[0] + (p[1] - EYE) * forward[1] + p[2] * forward[2];
  const materials = realMaterials(an);
  const meshes = buildMasses(an, materials, () => {});

  let worstSpan = 0;
  let worstSlant = 0; // depth span over the triangle's own width along the ray
  let frontTris = 0;
  // Bucket front vertices by their painter-ray direction from the eye; two in one bucket are on the same ray.
  const byRay = new Map();
  for (const mesh of meshes.values()) {
    const g = mesh.geometry;
    const pos = g.getAttribute('position');
    const side = g.getAttribute('aSide');
    const index = g.index;
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t);
      const b = index.getX(t + 1);
      const c = index.getX(t + 2);
      if (side.getX(a) >= 0.5) continue; // front faces only (aSide 0)
      frontTris += 1;
      const verts = [a, b, c].map((i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]);
      const depths = verts.map(axis);
      const span = Math.max(...depths) - Math.min(...depths);
      const near = Math.max(0.1, Math.min(...depths));
      if (span > worstSpan) worstSpan = span;
      const slant = span / (near * cellWidth); // cell depth-span measured against its own width
      if (slant > worstSlant) worstSlant = slant;
      for (let v = 0; v < 3; v += 1) {
        const p = verts[v];
        const len = Math.hypot(p[0], p[1] - EYE, p[2]) || 1;
        const key = `${Math.round((p[0] / len) * 6000)},${Math.round(((p[1] - EYE) / len) * 6000)},${Math.round((p[2] / len) * 6000)}`;
        const seen = byRay.get(key);
        if (seen) {
          if (depths[v] < seen[0]) seen[0] = depths[v];
          if (depths[v] > seen[1]) seen[1] = depths[v];
        } else byRay.set(key, [depths[v], depths[v]]);
      }
    }
  }
  materials.dispose();

  let splitRays = 0;
  let worstSplit = 0;
  for (const [lo, hi] of byRay.values()) {
    if (hi - lo > SPLIT_GAP) splitRays += 1;
    if (hi - lo > worstSplit) worstSplit = hi - lo;
  }
  return { masses: an.masses.length, frontTris, worstSpan, worstSlant, splitRays, worstSplit };
}

const r = worstFrontSpan();
const ok = r.worstSpan < MAX_FRONT_SPAN && r.worstSlant < MAX_FRONT_SLANT && r.splitRays === 0;
console.log(
  `masses=${r.masses} frontTris=${r.frontTris} ` +
    `worstFrontSpan=${r.worstSpan.toFixed(2)}m (limit ${MAX_FRONT_SPAN}m) ` +
    `worstFrontSlant=${r.worstSlant.toFixed(1)}:1 (limit ${MAX_FRONT_SLANT}:1) ` +
    `perRaySplits=${r.splitRays} (worst ${r.worstSplit.toFixed(2)}m, gap ${SPLIT_GAP}m)`,
);
const problems = [];
if (r.worstSpan >= MAX_FRONT_SPAN || r.worstSlant >= MAX_FRONT_SLANT) problems.push('smeared off-axis streak triangles');
if (r.splitRays > 0) problems.push('cracks: front vertices split across a shared painter ray');

const subject = checkSubject();
console.log(
  `subject: contourSamples=${subject.stats.contour} openRim=${subject.stats.open} worstFrontBackGap=${(subject.stats.worstGap ?? NaN).toFixed(4)}m ` +
    `interiorThickness=${(subject.stats.thickness ?? NaN).toFixed(2)}m`,
);
problems.push(...subject.fails);

if (!ok || problems.length > 0) {
  for (const problem of problems) console.error(`FAIL: ${problem}`);
  process.exit(1);
}
console.log('PASS: streaks bounded, no per-ray splits, subject body closed, thick and double-sided');

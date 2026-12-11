import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Outline } from './traces';

/**
 * The crouching lion, sculpted as one connected animal: skull with brow,
 * eye sockets, muzzle, whisker pads, chin and ears; a shaggy mane of rings
 * and hanging locks; ribcage running back to the hips; folded hind legs;
 * forelegs out to the paws that hold the prey; a tapered tail ending in the
 * tuft the canvas shows in the grass.
 *
 * Rousseau paints it frontally, so the body lies straight back behind the
 * head and nothing of it shows from the easel. Every surface the painter
 * could see, inside the traced contour, carries the canvas itself (projected
 * through his eye); everywhere else the animal is a mottled tawny coat with
 * fur running along the body.
 */

type V3 = THREE.Vector3;
const V = (x: number, y: number, z: number): V3 => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const C = (hex: string): THREE.Color => new THREE.Color(hex);

/* ------------------------------------------------------------------ noise */

function lattice(i: number, j: number, k: number): number {
  let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1103515245);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const plane = (k: number) =>
    mix(mix(lattice(xi, yi, k), lattice(xi + 1, yi, k), sx), mix(lattice(xi, yi + 1, k), lattice(xi + 1, yi + 1, k), sx), sy);
  return mix(plane(zi), plane(zi + 1), sz);
}
const fbm = (x: number, y: number, z: number): number =>
  0.55 * vnoise(x, y, z) + 0.3 * vnoise(x * 2.1 + 7, y * 2.1, z * 2.1 + 3) + 0.15 * vnoise(x * 4.3, y * 4.3 + 5, z * 4.3);
const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function sequence(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/* ------------------------------------------------------------------ sculpting buffer (indexed, smooth) */

interface Station {
  c: V3;
  rx: number;
  ry: number;
}
type Tint = (p: V3, t: number, ang: number) => THREE.Color;

interface LoftOptions {
  /** rings per station interval */
  sub?: number;
  /** surface irregularity, metres */
  rough?: number;
  freq?: number;
  /** lateral axis at the first station */
  ref?: V3;
  /** round off the start / end */
  caps?: [boolean, boolean];
  /** hair direction; defaults to along the path */
  lay?: V3;
}

class Clay {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  readonly fur: number[] = [];
  /** vertices that always carry the canvas */
  readonly painted = new Set<number>();
  /** vertices that never do */
  readonly plain = new Set<number>();
  /** the way the hair lies on parts built next */
  lay: V3 = V(0, -1, 0);

  private vertex(p: V3, c: THREE.Color, lay: V3 = this.lay): number {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(c.r, c.g, c.b);
    this.fur.push(lay.x, lay.y, lay.z);
    return this.pos.length / 3 - 1;
  }

  /** Closed skin through elliptical stations, frames carried along the path so bent limbs never twist. */
  loft(stations: Station[], radial: number, tint: Tint, o: LoftOptions = {}): void {
    const sub = o.sub ?? 4;
    const caps = o.caps ?? [true, true];
    const curve = new THREE.CatmullRomCurve3(stations.map((s) => s.c), false, 'centripetal');
    const n = (stations.length - 1) * sub + 1;
    interface Ring {
      c: V3;
      rx: number;
      ry: number;
      t: number;
    }
    const rings: Ring[] = [];
    const tans: V3[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const f = t * (stations.length - 1);
      const k = Math.min(stations.length - 2, Math.floor(f));
      const w = smooth(0, 1, f - k) * 0.5 + (f - k) * 0.5;
      rings.push({
        c: curve.getPoint(t),
        rx: stations[k].rx + (stations[k + 1].rx - stations[k].rx) * w,
        ry: stations[k].ry + (stations[k + 1].ry - stations[k].ry) * w,
        t,
      });
      tans.push(curve.getTangent(t).normalize());
    }
    // rounded ends: two shrinking rings pushed out along the path
    const cap = (ring: Ring, tan: V3, sign: number): Ring[] =>
      [
        [0.82, 0.3],
        [0.45, 0.52],
      ].map(([s, push]) => ({
        c: ring.c.clone().addScaledVector(tan, sign * push * Math.min(ring.rx, ring.ry)),
        rx: ring.rx * s,
        ry: ring.ry * s,
        t: ring.t,
      }));
    const all: Ring[] = [];
    const allT: V3[] = [];
    if (caps[0]) for (const r of cap(rings[0], tans[0], -1).reverse()) (all.push(r), allT.push(tans[0]));
    rings.forEach((r, i) => (all.push(r), allT.push(tans[i])));
    if (caps[1]) for (const r of cap(rings[n - 1], tans[n - 1], 1)) (all.push(r), allT.push(tans[n - 1]));

    let X = o.ref ? o.ref.clone() : UP.clone().cross(allT[0]);
    if (X.lengthSq() < 1e-4) X = V(1, 0, 0);
    const base = this.pos.length / 3;
    const rough = o.rough ?? 0;
    const freq = o.freq ?? 9;
    const p = V(0, 0, 0);
    for (let i = 0; i < all.length; i++) {
      const tan = allT[i];
      X.addScaledVector(tan, -X.dot(tan)).normalize();
      const Y = tan.clone().cross(X);
      const r = all[i];
      for (let k = 0; k < radial; k++) {
        const a = (k / radial) * Math.PI * 2;
        p.copy(r.c).addScaledVector(X, Math.cos(a) * r.rx).addScaledVector(Y, Math.sin(a) * r.ry);
        if (rough > 0) {
          const d = (fbm(p.x * freq, p.y * freq, p.z * freq) - 0.5) * 2 * rough;
          p.addScaledVector(X, Math.cos(a) * d).addScaledVector(Y, Math.sin(a) * d);
        }
        this.vertex(p, tint(p, r.t, a), o.lay ?? tan);
      }
    }
    for (let i = 0; i + 1 < all.length; i++) {
      for (let k = 0; k < radial; k++) {
        const k1 = (k + 1) % radial;
        const a0 = base + i * radial + k;
        const a1 = base + i * radial + k1;
        const b0 = a0 + radial;
        const b1 = a1 + radial;
        this.idx.push(a0, a1, b1, a0, b1, b0);
      }
    }
    for (const [ring, tan, sign] of [
      [all[0], allT[0], -1],
      [all[all.length - 1], allT[all.length - 1], 1],
    ] as [Ring, V3, number][]) {
      const tip = ring.c.clone().addScaledVector(tan, sign * 0.25 * Math.min(ring.rx, ring.ry));
      const centre = this.vertex(tip, tint(tip, ring.t, 0), o.lay ?? tan);
      const start = sign < 0 ? base : base + (all.length - 1) * radial;
      for (let k = 0; k < radial; k++) this.idx.push(centre, start + k, start + ((k + 1) % radial));
    }
  }

  /** Ellipsoid with radii along the given axes. */
  ball(center: V3, axes: [V3, V3, V3], radii: [number, number, number], tint: Tint, seg = 10): void {
    const base = this.pos.length / 3;
    const rows = Math.max(4, Math.round(seg * 0.7));
    const p = V(0, 0, 0);
    for (let j = 0; j <= rows; j++) {
      const phi = (j / rows) * Math.PI;
      for (let k = 0; k < seg; k++) {
        const th = (k / seg) * Math.PI * 2;
        const x = Math.sin(phi) * Math.cos(th);
        const y = Math.cos(phi);
        const z = Math.sin(phi) * Math.sin(th);
        p.copy(center).addScaledVector(axes[0], x * radii[0]).addScaledVector(axes[1], y * radii[1]).addScaledVector(axes[2], z * radii[2]);
        this.vertex(p, tint(p, j / rows, th));
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let k = 0; k < seg; k++) {
        const a0 = base + j * seg + k;
        const a1 = base + j * seg + ((k + 1) % seg);
        this.idx.push(a0, a1, a1 + seg, a0, a1 + seg, a0 + seg);
      }
    }
  }

  /** A lock of fur: a narrow curved strip, pointed at the end. */
  lock(points: V3[], width: number, c0: THREE.Color, c1: THREE.Color, across: V3, plain = false): void {
    const base = this.pos.length / 3;
    if (plain) for (let i = 0; i < points.length * 2; i++) this.plain.add(base + i);
    const n = points.length;
    const flow = points[n - 1].clone().sub(points[0]).normalize();
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const w = (width / 2) * (1 - t * t) * (0.6 + 0.4 * Math.min(1, t * 4));
      const c = c0.clone().lerp(c1, t);
      this.vertex(points[i].clone().addScaledVector(across, -w), c, flow);
      this.vertex(points[i].clone().addScaledVector(across, w), c.clone().multiplyScalar(0.86), flow);
    }
    for (let i = 0; i + 1 < n; i++) {
      const a = base + i * 2;
      this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }

  /** Strip between two matching open lines of points; it always shows the canvas. */
  band(outer: V3[], inner: V3[], c: THREE.Color): void {
    const base = this.pos.length / 3;
    for (let i = 0; i < outer.length; i++) {
      this.painted.add(this.vertex(outer[i], c));
      this.painted.add(this.vertex(inner[i], c));
    }
    for (let i = 0; i + 1 < outer.length; i++) {
      const k = base + i * 2;
      this.idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aLionFur', new THREE.Float32BufferAttribute(this.fur, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/* ------------------------------------------------------------------ painter's paint on the sculpture */

function insidePoly(poly: Outline, u: number, v: number): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i];
    const [uj, vj] = poly[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) hit = !hit;
  }
  return hit;
}

/** inside the outline, or within `m` (image widths) of it */
function nearPoly(poly: Outline, u: number, v: number, m: number, aspect: number): boolean {
  if (insidePoly(poly, u, v)) return true;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0];
    const ay = poly[j][1] / aspect;
    const ex = poly[i][0] - ax;
    const ey = poly[i][1] / aspect - ay;
    const t = Math.max(0, Math.min(1, ((u - ax) * ex + (v / aspect - ay) * ey) / (ex * ex + ey * ey || 1)));
    if (Math.hypot(ax + ex * t - u, ay + ey * t - v / aspect) < m) return true;
  }
  return false;
}

/**
 * Marks every vertex the painter sees inside `outline` (a small depth buffer
 * of the sculpture itself decides what he sees) and gives it its place on the
 * canvas. Returns a lookup of the sculpture's forward depth at an image point.
 */
function paintFromEasel(a: AtelierContext, g: THREE.BufferGeometry, outline: Outline, forced: Set<number>, plain: Set<number>): (u: number, v: number) => number | null {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const index = g.getIndex()!;
  const n = pos.count;
  const us = new Float32Array(n);
  const vs = new Float32Array(n);
  const ds = new Float32Array(n);
  const p = V(0, 0, 0);
  let u0 = 1;
  let u1 = 0;
  let v0 = 1;
  let v1 = 0;
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    const q = a.project(p);
    us[i] = q ? q.u : -9;
    vs[i] = q ? q.v : -9;
    ds[i] = -p.z;
    if (q) {
      u0 = Math.min(u0, q.u);
      u1 = Math.max(u1, q.u);
      v0 = Math.min(v0, q.v);
      v1 = Math.max(v1, q.v);
    }
  }
  const step = 0.0009;
  const stepV = step * a.size.aspect;
  const W = Math.max(1, Math.ceil((u1 - u0) / step) + 1);
  const H = Math.max(1, Math.ceil((v1 - v0) / stepV) + 1);
  const zb = new Float32Array(W * H).fill(Infinity);
  for (let t = 0; t < index.count; t += 3) {
    const i0 = index.getX(t);
    const i1 = index.getX(t + 1);
    const i2 = index.getX(t + 2);
    const ax = (us[i0] - u0) / step;
    const ay = (vs[i0] - v0) / stepV;
    const bx = (us[i1] - u0) / step;
    const by = (vs[i1] - v0) / stepV;
    const cx = (us[i2] - u0) / step;
    const cy = (vs[i2] - v0) / stepV;
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const w0 = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
        const w1 = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
        const d = w0 * ds[i0] + w1 * ds[i1] + w2 * ds[i2];
        const k = y * W + x;
        if (d < zb[k]) zb[k] = d;
      }
    }
  }
  const at = (u: number, v: number): number => {
    const x = Math.round((u - u0) / step);
    const y = Math.round((v - v0) / stepV);
    if (x < 0 || y < 0 || x >= W || y >= H) return Infinity;
    return zb[y * W + x];
  };
  const uv = new Float32Array(n * 2);
  const w = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = us[i];
    uv[i * 2 + 1] = 1 - vs[i];
    // fur lies in layers: everything within a hand's depth of the front surface is the painted surface
    const seen = ds[i] <= at(us[i], vs[i]) + 0.1;
    w[i] = plain.has(i) ? 0 : forced.has(i) || (seen && nearPoly(outline, us[i], vs[i], 0.003, a.size.aspect)) ? 1 : 0;
  }
  g.setAttribute('aLionUv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aLionW', new THREE.BufferAttribute(w, 1));
  return (u, v) => {
    const d = at(u, v);
    return Number.isFinite(d) ? d : null;
  };
}

/**
 * Gives a modelled mesh its place on the canvas: `seen(p, u, v)` says which vertices the painter sees
 * (those show the canvas itself), the rest keep their own colour.
 */
export function paintSeen(a: AtelierContext, g: THREE.BufferGeometry, seen: (p: V3, u: number, v: number) => boolean | number): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const w = new Float32Array(pos.count);
  const p = V(0, 0, 0);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const q = a.project(p);
    if (!q) continue;
    uv[i * 2] = q.u;
    uv[i * 2 + 1] = 1 - q.v;
    const k = seen(p, q.u, q.v);
    w[i] = typeof k === 'number' ? k : k ? 1 : 0;
  }
  g.setAttribute('aLionUv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aLionW', new THREE.BufferAttribute(w, 1));
  if (!g.getAttribute('aLionFur')) g.setAttribute('aLionFur', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
}

/**
 * Kit material (brush grain, scene light) that shows the canvas where `aLionW` is set and, where a
 * hair direction is given, breaks the vertex colour into streaks of fur with warmer and cooler patches.
 */
export function skinMaterial(a: AtelierContext): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.roughness = 1;
  m.side = THREE.DoubleSide;
  const kit = m.onBeforeCompile;
  const canvas = { value: a.original };
  m.onBeforeCompile = (shader, renderer) => {
    kit.call(m, shader, renderer);
    shader.uniforms.uLionCanvas = canvas;
    shader.uniforms.uLionEye = { value: a.eye };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        'attribute vec2 aLionUv;\nattribute float aLionW;\nattribute vec3 aLionFur;\nvarying vec2 vLionUv;\nvarying float vLionW;\nvarying vec3 vLionFur;\n#include <common>',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLionUv = aLionUv;\nvLionW = aLionW;\nvLionFur = aLionFur;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `uniform sampler2D uLionCanvas;
uniform vec3 uLionEye;
varying vec2 vLionUv;
varying float vLionW;
varying vec3 vLionFur;
float lionHash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float lionNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(lionHash(i), lionHash(i + vec3(1, 0, 0)), f.x), mix(lionHash(i + vec3(0, 1, 0)), lionHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(lionHash(i + vec3(0, 0, 1)), lionHash(i + vec3(1, 0, 1)), f.x), mix(lionHash(i + vec3(0, 1, 1)), lionHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
#include <common>`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 lionCanvas = texture2D(uLionCanvas, vLionUv).rgb;
float lionW = smoothstep(0.35, 0.65, vLionW);
{
  // off the painter's line of sight the canvas stays only on faces turned to him
  vec3 lf_eye = normalize(uLionEye - vAtW);
  vec3 lf_n = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
  float lf_off = smoothstep(0.003, 0.04, 1.0 - dot(normalize(cameraPosition - vAtW), lf_eye));
  lionW *= mix(1.0, smoothstep(0.04, 0.3, dot(lf_n, lf_eye)), lf_off);
}
float lionLay = length(vLionFur);
if (lionLay > 0.2) {
  vec3 lf_fd = vLionFur / lionLay;
  float lf_along = dot(vAtW, lf_fd);
  vec3 lf_across = vAtW - lf_fd * lf_along;
  float lf_fine = lionNoise(lf_across * 150.0 + lf_fd * lf_along * 9.0);
  float lf_lock = lionNoise(lf_across * 46.0 + lf_fd * lf_along * 3.5 + 7.3);
  float lf_patch = lionNoise(vAtW * 4.2 + 3.1);
  float lf_small = lionNoise(vAtW * 13.0);
  vec3 lf_fur = diffuseColor.rgb * (0.38 + 0.62 * lf_fine + 0.62 * lf_lock);
  lf_fur = mix(lf_fur, lf_fur * vec3(0.66, 0.84, 0.98), 0.75 * smoothstep(0.42, 0.7, lf_patch));
  lf_fur = mix(lf_fur, lf_fur * vec3(1.3, 1.1, 0.78), 0.6 * smoothstep(0.55, 0.85, lf_small));
  lf_fur *= 0.82 + 0.36 * lionNoise(vAtW * 1.9 + 9.0);
  diffuseColor.rgb = lf_fur;
}
diffuseColor.rgb = mix(diffuseColor.rgb, lionCanvas, lionW);`,
      )
      // the canvas already holds the painter's light
      .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, lionCanvas, lionW * 0.9);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'lion-repast-skin';
  return m;
}

/* ------------------------------------------------------------------ the animal */

// Coat as it stands in the dim green light: tawny, warmer on the flanks, cooler and darker below.
const TAWNY = C('#62533a');
const GOLD = C('#786848');
const UMBER = C('#40301c');
const COOL = C('#3b3c33');
const PALE = C('#857650');
const MANE = C('#6a5030');
const MANE_OCHRE = C('#7c6238');
const MANE_DARK = C('#3a2a16');
const LEATHER = C('#1d130c');
const AMBER = C('#8a6a1e');

export interface Lion {
  group: THREE.Group;
  /** forward depth of the sculpture at an image point, or null off the animal */
  depthAt(u: number, v: number): number | null;
  /** tail tuft in the grass, world */
  tuft: THREE.Vector3;
  /** canvas-carrying material, for plants round the animal */
  skin: THREE.MeshStandardMaterial;
  /** plan distance from a point to the lying body */
  distance(x: number, z: number): number;
}

export function buildLion(a: AtelierContext, outline: Outline, parent: THREE.Object3D): Lion {
  const group = new THREE.Group();
  group.name = 'lion:sculpture';
  parent.add(group);

  // Head centre on the canvas, 6.85 m out. f: the way the lion faces (at the painter); s: its left.
  const H = a.pixel(0.485, 0.785, 6.85);
  const f = V(a.eye.x - H.x, 0, a.eye.z - H.z).normalize();
  const s = UP.clone().cross(f).normalize();
  const at = (fz: number, sx: number, uy: number): V3 => H.clone().addScaledVector(f, fz).addScaledVector(s, sx).addScaledVector(UP, uy);
  const axes: [V3, V3, V3] = [s, UP, f];
  // The body lies straight back, a few degrees toward its right.
  const yaw = (4 * Math.PI) / 180;
  const b = f.clone().multiplyScalar(-Math.cos(yaw)).addScaledVector(s, -Math.sin(yaw)).normalize();
  const bl = UP.clone().cross(b).normalize().multiplyScalar(-1); // lion's left, seen along the body
  const B0 = at(-0.35, 0, 0);
  const g0 = a.ground(H.x, H.z);
  const body = (t: number, side: number, y: number): V3 => V(B0.x, 0, B0.z).addScaledVector(b, t).addScaledVector(bl, side).setY(g0 + y);

  const tmp = new THREE.Color();
  /** fur running along `dir`: blotches at hand scale, fine streaks along the hair, cooler below */
  const coat = (dir: V3) => (p: V3): THREE.Color => {
    const along = p.dot(dir);
    const ax = p.x - dir.x * along;
    const az = p.z - dir.z * along;
    const blotch = fbm(p.x * 3.1, p.y * 3.1, p.z * 3.1);
    const streak = vnoise(along * 5, (ax + az) * 34, p.y * 30);
    const under = smooth(0.26, 0.04, p.y - g0);
    tmp.copy(TAWNY).lerp(GOLD, smooth(0.45, 0.72, blotch)).lerp(UMBER, 0.55 * smooth(0.5, 0.26, blotch));
    tmp.lerp(COOL, 0.6 * under);
    tmp.lerp(PALE, 0.25 * smooth(0.6, 0.9, vnoise(p.x * 7 + 3, p.y * 7, p.z * 7)));
    return tmp.multiplyScalar(0.9 + 0.2 * streak).clone();
  };
  const bodyCoat = coat(b);
  const faceCoat = coat(f);
  const paleCoat = (p: V3): THREE.Color => faceCoat(p).lerp(PALE, 0.6);
  const mane = (p: V3): THREE.Color => {
    const front = smooth(-0.12, 0.06, p.clone().sub(H).dot(f));
    const strand = vnoise(p.x * 26, p.y * 8, p.z * 26);
    const mass = fbm(p.x * 4, p.y * 4, p.z * 4);
    tmp.copy(MANE).lerp(MANE_OCHRE, smooth(0.4, 0.7, mass)).lerp(MANE_DARK, 0.6 * smooth(0.55, 0.3, mass));
    tmp.lerp(PALE, 0.45 * front * smooth(0.45, 0.8, strand));
    tmp.lerp(COOL, 0.3 * smooth(0.5, 0.15, p.y - g0));
    return tmp.multiplyScalar(0.85 + 0.3 * strand).clone();
  };
  const flat = (c: THREE.Color) => () => c;

  const clay = new Clay();

  /* ----- skull and muzzle ----- */
  const head: Array<[number, number, number, number]> = [
    // along f, up, half width, half height
    [-0.17, 0.02, 0.13, 0.14],
    [-0.08, 0.02, 0.165, 0.175],
    [0.02, 0.01, 0.17, 0.175],
    [0.09, -0.01, 0.15, 0.15],
    [0.15, -0.055, 0.105, 0.1],
    [0.21, -0.075, 0.085, 0.078],
    [0.25, -0.075, 0.055, 0.05],
  ];
  clay.loft(head.map(([fz, uy, rx, ry]) => ({ c: at(fz, 0, uy), rx, ry })), 18, faceCoat, { sub: 3, ref: s, rough: 0.004, freq: 14 });
  // bridge of the nose, brow ridges, sockets and eyes, nose leather, whisker pads, chin, ears
  clay.ball(at(0.17, 0, -0.005), axes, [0.046, 0.045, 0.1], faceCoat, 10);
  clay.ball(at(0.262, 0, -0.052), axes, [0.034, 0.024, 0.022], flat(LEATHER), 8);
  clay.ball(at(0.165, 0, -0.158), axes, [0.062, 0.04, 0.078], paleCoat, 10);
  for (const sg of [-1, 1]) {
    clay.ball(at(0.112, sg * 0.068, 0.07), axes, [0.06, 0.03, 0.042], faceCoat, 10);
    clay.ball(at(0.132, sg * 0.066, 0.026), axes, [0.027, 0.021, 0.022], flat(LEATHER), 8);
    clay.ball(at(0.147, sg * 0.066, 0.024), axes, [0.013, 0.012, 0.011], flat(AMBER), 6);
    clay.ball(at(0.232, sg * 0.04, -0.094), axes, [0.046, 0.038, 0.046], paleCoat, 10);
    clay.ball(at(-0.02, sg * 0.122, 0.168), axes, [0.055, 0.06, 0.03], faceCoat, 10);
    clay.ball(at(-0.002, sg * 0.122, 0.162), axes, [0.034, 0.038, 0.018], flat(MANE_DARK), 8);
  }

  /* ----- mane: ruff round the face, back over the neck onto the shoulders ----- */
  const maneRings: Array<[number, number, number, number, number]> = [
    // along f, to its left, up, half width, half height
    [0.05, -0.02, -0.03, 0.2, 0.22],
    [-0.02, -0.025, -0.03, 0.255, 0.275],
    [-0.14, -0.03, -0.045, 0.27, 0.285],
    [-0.3, -0.035, -0.08, 0.26, 0.27],
    [-0.46, -0.04, -0.14, 0.235, 0.24],
    [-0.62, -0.05, -0.2, 0.2, 0.2],
  ];
  const maneStations = maneRings.map(([fz, sx, uy, rx, ry]) => ({ c: at(fz, sx, uy), rx, ry }));
  clay.loft(maneStations, 26, mane, { sub: 4, ref: s, rough: 0.03, freq: 13, caps: [false, true], lay: f.clone().multiplyScalar(-0.6).add(V(0, -0.8, 0)).normalize() });
  {
    // hanging locks, longer under the chin and on the chest
    const r = sequence(7);
    for (let i = 0; i < 560; i++) {
      const t = r();
      const f0 = t * (maneRings.length - 1);
      const k = Math.min(maneRings.length - 2, Math.floor(f0));
      const w = f0 - k;
      const ring = maneRings[k].map((x, j) => x + (maneRings[k + 1][j] - x) * w);
      const ang = r() * Math.PI * 2;
      const out = s.clone().multiplyScalar(Math.cos(ang)).addScaledVector(UP, Math.sin(ang));
      const root = at(ring[0], ring[1], ring[2]).addScaledVector(s, Math.cos(ang) * ring[3] * 0.94).addScaledVector(UP, Math.sin(ang) * ring[4] * 0.94);
      const low = Math.sin(ang) < -0.3 ? 1 : 0;
      const len = 0.11 + 0.12 * r() + 0.1 * low;
      const flow = f.clone().multiplyScalar(-0.75).addScaledVector(UP, -0.7 - 0.5 * low).addScaledVector(out, 0.22).normalize();
      const mid = root.clone().addScaledVector(flow, len * 0.5).addScaledVector(out, 0.02);
      const tip = root.clone().addScaledVector(flow, len).addScaledVector(out, -0.004);
      const across = flow.clone().cross(out).normalize();
      const c0 = mane(root);
      const c1 = r() < 0.3 ? c0.clone().lerp(PALE, 0.5) : c0.clone().lerp(MANE_DARK, 0.4);
      clay.lock([root, mid, tip], 0.04 + 0.03 * r(), c0, c1, across, ring[0] < -0.08);
    }
  }

  {
    // the ruff where it stands out round the head: a fringe following the painted contour, swept back
    const upper = (q: [number, number]): boolean => q[1] < 0.85 && q[0] > 0.44;
    let run: Array<[number, number]> = [];
    const flush = (): void => {
      if (run.length > 1) {
        const pull = (q: [number, number], k: number): [number, number] => [q[0] + (0.486 - q[0]) * k, q[1] + (0.8 - q[1]) * k];
        clay.band(
          run.map((q) => a.pixel(...pull(q, 0.12), 7.12)),
          run.map((q) => a.pixel(...pull(q, 0.4), 6.98)),
          MANE,
        );
      }
      run = [];
    };
    const loop = [...outline, outline[0]];
    for (const q of loop) {
      if (upper(q)) run.push(q);
      else flush();
    }
    flush();
  }
  clay.lay = b;
  /* ----- trunk: shoulders, ribcage, loins, hips, rump ----- */
  const trunk: Array<[number, number, number, number]> = [
    // metres back along the body, centre height, half width, half height
    [0.0, 0.4, 0.19, 0.21],
    [0.25, 0.37, 0.24, 0.265],
    [0.55, 0.34, 0.255, 0.27],
    [0.85, 0.31, 0.225, 0.225],
    [1.1, 0.3, 0.195, 0.195],
    [1.35, 0.31, 0.255, 0.265],
    [1.55, 0.27, 0.22, 0.215],
    [1.72, 0.22, 0.12, 0.13],
  ];
  clay.loft(trunk.map(([t, y, rx, ry]) => ({ c: body(t, 0, y), rx, ry })), 22, bodyCoat, { sub: 4, rough: 0.012, freq: 6 });
  // spine and the points of the shoulder blades under the skin
  clay.loft([0.3, 0.7, 1.1, 1.5].map((t, i) => ({ c: body(t, 0, [0.6, 0.58, 0.47, 0.55][i]), rx: 0.05, ry: 0.035 })), 8, bodyCoat, { sub: 3 });

  /* ----- hind legs folded under the hips: thigh, stifle forward, hock back, foot forward ----- */
  for (const sg of [-1, 1]) {
    clay.loft(
      [
        { c: body(1.46, sg * 0.2, 0.36), rx: 0.13, ry: 0.19 },
        { c: body(1.3, sg * 0.27, 0.3), rx: 0.15, ry: 0.2 },
        { c: body(1.06, sg * 0.31, 0.2), rx: 0.11, ry: 0.13 },
        { c: body(1.0, sg * 0.34, 0.12), rx: 0.075, ry: 0.085 },
        { c: body(1.2, sg * 0.37, 0.085), rx: 0.06, ry: 0.07 },
        { c: body(1.42, sg * 0.38, 0.075), rx: 0.05, ry: 0.06 },
        { c: body(1.5, sg * 0.4, 0.06), rx: 0.045, ry: 0.05 },
      ],
      12,
      bodyCoat,
      { sub: 4, rough: 0.006 },
    );
    // the foot lies along the ground from the hock to the toes
    clay.loft(
      [
        { c: body(1.5, sg * 0.4, 0.055), rx: 0.045, ry: 0.045 },
        { c: body(1.25, sg * 0.43, 0.05), rx: 0.05, ry: 0.042 },
        { c: body(1.02, sg * 0.44, 0.05), rx: 0.065, ry: 0.045 },
      ],
      10,
      bodyCoat,
      { sub: 3 },
    );
    for (let toe = -1; toe <= 1; toe++) clay.ball(body(0.95, sg * 0.44 + toe * 0.038, 0.04), [bl, UP, b], [0.024, 0.028, 0.04], paleCoat, 6);
  }

  /* ----- forelegs: shoulder, elbow out and down, forearm along the ground, paws at the prey ----- */
  const onGround = (p: V3, y: number): V3 => p.setY(a.ground(p.x, p.z) + y);
  const fore: Array<{ sg: number; elbow: V3; wrist: V3; paw: V3 }> = [
    // its right leg (the painted mass at the left) and its left, behind the prey
    { sg: -1, elbow: onGround(a.pixel(0.43, 0.885, 6.97), 0.17), wrist: onGround(a.pixel(0.45, 0.925, 6.68), 0.075), paw: onGround(a.pixel(0.453, 0.93, 6.56), 0.055) },
    { sg: 1, elbow: onGround(a.pixel(0.5, 0.878, 6.99), 0.17), wrist: onGround(a.pixel(0.508, 0.92, 6.7), 0.075), paw: onGround(a.pixel(0.507, 0.93, 6.6), 0.055) },
  ];
  for (const leg of fore) {
    const shoulder = body(0.2, leg.sg < 0 ? -0.15 : 0.11, 0.41);
    const upper = shoulder.clone().lerp(leg.elbow, 0.55).addScaledVector(bl, leg.sg < 0 ? -0.05 : 0);
    const forearm = leg.elbow.clone().lerp(leg.wrist, 0.5).add(V(0, 0.015, 0));
    clay.loft(
      [
        { c: shoulder, rx: 0.11, ry: 0.15 },
        { c: upper, rx: 0.115, ry: 0.14 },
        { c: leg.elbow, rx: 0.085, ry: 0.095 },
        { c: forearm, rx: 0.07, ry: 0.072 },
        { c: leg.wrist, rx: 0.058, ry: 0.055 },
      ],
      12,
      bodyCoat,
      { sub: 4, rough: 0.006 },
    );
    clay.ball(leg.paw.clone().addScaledVector(f, -0.03), axes, [0.078, 0.052, 0.1], bodyCoat, 10);
    for (let toe = -1.5; toe <= 1.5; toe++) clay.ball(leg.paw.clone().addScaledVector(s, toe * 0.036).addScaledVector(f, 0.055).add(V(0, -0.012, 0)), axes, [0.022, 0.028, 0.04], paleCoat, 6);
  }
  // deep chest between the forelegs
  clay.ball(body(-0.08, 0, 0.27), [bl, UP, b], [0.21, 0.25, 0.2], mane, 12);

  /* ----- tail: over the ground to its right, tip raised into the grass ----- */
  const tuft = a.pixel(0.371, 0.845, 7.3);
  const tailPath = [
    body(1.68, 0, 0.24),
    body(1.95, -0.14, 0.1),
    body(1.95, -0.5, 0.05),
    onGround(a.pixel(0.376, 0.9, 7.95), 0.045),
    onGround(a.pixel(0.384, 0.9, 7.5), 0.07),
    tuft.clone().add(V(0, -0.1, 0)),
  ];
  const tailR = [0.048, 0.04, 0.032, 0.026, 0.021, 0.017];
  clay.loft(tailPath.map((c, i) => ({ c, rx: tailR[i], ry: tailR[i] })), 8, bodyCoat, { sub: 5 });
  clay.loft(
    [
      { c: tuft.clone().add(V(0, -0.11, 0)), rx: 0.018, ry: 0.018 },
      { c: tuft.clone().add(V(0, -0.03, 0)), rx: 0.045, ry: 0.04 },
      { c: tuft.clone().add(V(0.004, 0.05, 0)), rx: 0.03, ry: 0.028 },
      { c: tuft.clone().add(V(0.008, 0.1, 0)), rx: 0.008, ry: 0.008 },
    ],
    8,
    (p) => mane(p).lerp(MANE_DARK, 0.5),
    { sub: 3, rough: 0.008, freq: 30 },
  );

  const geo = clay.geometry();
  const depthAt = paintFromEasel(a, geo, outline, clay.painted, clay.plain);
  const skin = skinMaterial(a);
  const mesh = new THREE.Mesh(geo, skin);
  mesh.name = 'lion:body';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  const nose = at(0.2, 0, 0);
  const rump = body(1.7, 0, 0);
  const distance = (x: number, z: number): number => {
    const ex = rump.x - nose.x;
    const ez = rump.z - nose.z;
    const t = Math.max(0, Math.min(1, ((x - nose.x) * ex + (z - nose.z) * ez) / (ex * ex + ez * ez)));
    return Math.hypot(nose.x + ex * t - x, nose.z + ez * t - z);
  };
  return { group, depthAt, tuft, skin, distance };
}

import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import { rand } from './rock';

/**
 * The open ground round the shelter, after the three studies: the twisted tree
 * at the rim, flowering shrubs (white star flowers, pink sprays) among the
 * stones, and rain falling everywhere the mountain does not cover.
 */

type V3 = [number, number, number];

/** Merges many small vertex-painted primitives into one mesh. */
export class Bundle {
  private geos: THREE.BufferGeometry[] = [];
  constructor(readonly a: AtelierContext, readonly name: string) {}

  private paint(g: THREE.BufferGeometry, color: string, jitter = 0.08, r?: () => number): THREE.BufferGeometry {
    const c = new THREE.Color(color);
    const n = g.getAttribute('position').count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = 1 + (r ? (r() - 0.5) * 2 * jitter : 0);
      col[i * 3] = c.r * k;
      col[i * 3 + 1] = c.g * k;
      col[i * 3 + 2] = c.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (g.index) return g.toNonIndexed();
    return g;
  }

  blob(c: V3, r: V3, color: string, rnd?: () => number, detail = 1, rot?: V3): void {
    const g = new THREE.IcosahedronGeometry(1, Math.max(1, detail));
    // knobbly leaf-mass outline: a smooth lumpy field over the sphere (shared vertices stay joined)
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    if (rnd) {
      const f1 = 2 + rnd() * 3;
      const ph = rnd() * 6.28;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        const k = 1 + 0.12 * Math.sin(x * f1 + ph) * Math.sin(y * f1 * 1.3 + ph * 0.7) * Math.sin(z * f1 + 1.1);
        p.setXYZ(i, x * k, y * k, z * k);
      }
    }
    g.scale(r[0], r[1], r[2]);
    if (rot) g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)));
    g.translate(...c);
    g.deleteAttribute('uv');
    this.geos.push(this.paint(g, color, 0.12, rnd));
  }

  /**
   * A small rounded leaf cluster in the studies' manner: a lumpy dome with scalloped leaf
   * tips round its rim, painted light yellow-green on top and deep green beneath, with
   * flecked strokes; smooth-shaded (indexed, normals from the displaced surface).
   */
  cluster(c: V3, r: number, light: string, deep: string, rnd: () => number, flat = 0.72): void {
    const raw = new THREE.IcosahedronGeometry(1, 2);
    raw.deleteAttribute('normal');
    raw.deleteAttribute('uv');
    const g = mergeVertices(raw, 1e-5);
    raw.dispose();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = p.count;
    const col = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const cl = new THREE.Color(light);
    const cd = new THREE.Color(deep);
    const tmp = new THREE.Color();
    const ph = rnd() * 6.28;
    const lobes = 5 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const th = Math.atan2(z, x);
      // scalloped leaf tips round the lower rim, a softer lumpy top
      const rim = Math.max(0, 1 - Math.abs(y + 0.15) * 2.2);
      const k = 1 + 0.16 * rim * Math.max(0, Math.cos(th * lobes + ph)) + 0.06 * Math.sin(x * 7 + ph) * Math.sin(z * 6 - y * 4);
      const yy = y < 0 ? y * 0.55 : y;
      p.setXYZ(i, x * k * r, yy * k * r * flat, z * k * r);
      // light from above: lit top, deep underside, flecks of the light green in the shade
      const t = Math.max(0, Math.min(1, 0.5 + y * 0.6 + (rnd() - 0.5) * 0.35));
      tmp.copy(cd).lerp(cl, t * t);
      if (rnd() < 0.12) tmp.lerp(cl, 0.5);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
      // the leaf-stroke map wraps round the cluster (several leaves across its width)
      uv[i * 2] = (th / (Math.PI * 2) + 0.5) * 3 + ph;
      uv[i * 2 + 1] = (y * 0.5 + 0.5) * 1.6;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.computeVertexNormals();
    g.translate(...c);
    this.geos.push(g.toNonIndexed());
    g.dispose();
  }

  limb(p: V3, q: V3, r0: number, r1: number, color: string, radial = 7): void {
    const a = new THREE.Vector3(...p);
    const b = new THREE.Vector3(...q);
    const d = b.clone().sub(a);
    const len = d.length();
    if (len < 1e-4) return;
    const g = new THREE.CylinderGeometry(r1, r0, len, radial, 1, false);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    g.translate(a.x, a.y, a.z);
    g.deleteAttribute('uv');
    this.geos.push(this.paint(g, color));
  }

  build(parent: THREE.Object3D, side: THREE.Side = THREE.FrontSide, map: THREE.Texture | null = null): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const g = mergeGeometries(this.geos, false);
    for (const x of this.geos) x.dispose();
    this.geos = [];
    if (!g) return null;
    g.computeBoundingSphere();
    const m = this.a.material('#ffffff');
    m.vertexColors = true;
    m.side = side;
    if (map) m.map = map;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = this.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

const LEAF = ['#566f37', '#6c8645', '#43592c', '#829a55', '#5d7a3c'];
/** leaf clusters: [light top, deep underside] pairs from the studies' trees */
const CLUSTER: Array<[string, string]> = [
  ['#9fb36a', '#3c5228'],
  ['#8aa45a', '#344a24'],
  ['#b1bf72', '#4a6230'],
  ['#7f9a52', '#2f4220'],
  ['#a6b86e', '#41592b'],
];
/**
 * The studies' foliage brushwork as a greyscale map: a pale ground covered in small pointed
 * leaf strokes, darker ones under lighter ones. Multiplied into each cluster's painted greens.
 */
let LEAVES: THREE.CanvasTexture | null = null;
export function leafTexture(): THREE.CanvasTexture | null {
  if (LEAVES || typeof document === 'undefined') return LEAVES;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  if (!g) return null;
  const r = rand(808);
  g.fillStyle = 'rgb(214,214,214)';
  g.fillRect(0, 0, S, S);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 420; i++) {
      const x = r() * S;
      const y = r() * S;
      const k = pass === 0 ? 120 + r() * 60 : 205 + r() * 50;
      const len = 3 + r() * 4;
      const ang = -Math.PI / 2 + (r() - 0.5) * 1.6;
      for (const dx of [0, -S, S]) {
        for (const dy of [0, -S, S]) {
          if ((dx || dy) && x > 8 && x < S - 8 && y > 8 && y < S - 8) continue;
          g.save();
          g.translate(x + dx, y + dy);
          g.rotate(ang);
          g.fillStyle = `rgba(${k | 0},${k | 0},${(k * 0.92) | 0},0.85)`;
          g.beginPath();
          g.ellipse(0, 0, len, len * 0.38, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  LEAVES = t;
  return t;
}

const BARK = '#a77d68';
const BARK_DARK = '#7d5a4a';

/**
 * The twisted tree of the left and back studies: a pale rose trunk that leans, kinks and
 * forks into boughs and twigs, carrying crowns of many small rounded leaf clusters — lit
 * yellow-green on top, deep green beneath — layered like the studies' brushwork.
 */
export function twistedTree(a: AtelierContext, name: string, x: number, z: number, h: number, lean: number, seed: number): THREE.Group {
  const g = a.group(name);
  const y0 = a.ground(x, z);
  g.position.set(x, y0, z);
  const b = new Bundle(a, `${name}:tree`);
  const leaves = new Bundle(a, `${name}:leaves`);
  const r = rand(seed);
  // trunk: a chain of kinked, tapering segments with swollen joints
  const pts: THREE.Vector3[] = [new THREE.Vector3(0, -0.2, 0)];
  let dir = new THREE.Vector3(Math.cos(lean) * 0.25, 1, Math.sin(lean) * 0.25).normalize();
  const segs = 7;
  for (let i = 0; i < segs; i++) {
    const p = pts[pts.length - 1].clone().addScaledVector(dir, (h * 0.6) / segs);
    pts.push(p);
    dir = dir.add(new THREE.Vector3((r() - 0.5) * 0.5, 0.18, (r() - 0.5) * 0.5)).normalize();
  }
  const R0 = 0.045 * h;
  const rad = (t: number) => R0 * (1 - 0.6 * t);
  for (let i = 0; i + 1 < pts.length; i++) {
    const t0 = i / segs;
    const t1 = (i + 1) / segs;
    b.limb(pts[i].toArray() as V3, pts[i + 1].toArray() as V3, rad(t0), rad(t1), i % 2 ? BARK : BARK_DARK, 12);
    b.blob(pts[i + 1].toArray() as V3, [rad(t1) * 1.12, rad(t1) * 0.7, rad(t1) * 1.12], BARK, r, 1);
  }
  // root flare: buttresses spreading into the ground
  for (let k = 0; k < 5; k++) {
    const t = (k / 5) * Math.PI * 2 + r() * 0.6;
    b.limb([0, 0.35, 0], [Math.cos(t) * R0 * 3.2, -0.08, Math.sin(t) * R0 * 3.2], R0 * 0.75, R0 * 0.22, BARK_DARK, 7);
  }
  // boughs from the upper trunk; each forks into twigs that carry leaf clusters
  const sprays: Array<{ at: THREE.Vector3; s: number }> = [];
  for (let i = 3; i < pts.length; i++) {
    const n = i === pts.length - 1 ? 3 : 1 + (r() < 0.65 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const t = r() * Math.PI * 2;
      const len = h * (0.16 + r() * 0.14);
      const end = pts[i].clone().add(new THREE.Vector3(Math.cos(t) * len, len * (0.3 + r() * 0.45), Math.sin(t) * len));
      const mid = pts[i].clone().lerp(end, 0.5).add(new THREE.Vector3(0, -len * 0.1, 0));
      const rb = rad(i / segs) * 0.62;
      b.limb(pts[i].toArray() as V3, mid.toArray() as V3, rb, rb * 0.72, BARK, 8);
      b.limb(mid.toArray() as V3, end.toArray() as V3, rb * 0.72, rb * 0.4, BARK, 7);
      sprays.push({ at: mid, s: 0.8 });
      // twigs fanning out of the bough's end
      for (let q = 0; q < 3; q++) {
        const u = t + (r() - 0.5) * 2.2;
        const tl = len * (0.35 + r() * 0.3);
        const tip = end.clone().add(new THREE.Vector3(Math.cos(u) * tl, tl * (0.15 + r() * 0.5), Math.sin(u) * tl));
        b.limb(end.toArray() as V3, tip.toArray() as V3, rb * 0.36, rb * 0.12, BARK, 5);
        sprays.push({ at: tip, s: 1 });
      }
    }
  }
  sprays.push({ at: pts[pts.length - 1].clone().add(new THREE.Vector3(0, h * 0.1, 0)), s: 1.2 });
  // leaf clusters, small and many, heaped round each twig tip, a lit layer over a shaded one
  const cr = h * 0.038;
  for (const { at, s } of sprays) {
    const m = Math.round(7 * s + r() * 4);
    for (let k = 0; k < m; k++) {
      const th = r() * Math.PI * 2;
      const up = r();
      const d = cr * (1.1 + r() * 1.5) * s;
      const o = new THREE.Vector3(Math.cos(th) * d, (up - 0.35) * cr * 2.2 * s, Math.sin(th) * d);
      const [light, deep] = CLUSTER[Math.floor(r() * CLUSTER.length)];
      leaves.cluster(at.clone().add(o).toArray() as V3, cr * (0.75 + r() * 0.6), light, deep, r, 0.62 + r() * 0.2);
    }
  }
  b.build(g);
  leaves.build(g, THREE.FrontSide, leafTexture());
  a.block(x, z, R0 * 1.4);
  return g;
}

const FLOWERS = ['#efe8d8', '#f3efe4', '#e7a7a8', '#d98c96', '#f0d9a8'];

/** A flowering shrub: fanned stems with leaves and starry flower heads, as in the studies' foregrounds. */
export function shrub(b: Bundle, x: number, y: number, z: number, s: number, r: () => number, flower?: string): void {
  const n = 6 + Math.floor(r() * 5);
  const fc = flower ?? FLOWERS[Math.floor(r() * FLOWERS.length)];
  for (let i = 0; i < n; i++) {
    const t = r() * Math.PI * 2;
    const tilt = 0.2 + r() * 0.5;
    const len = s * (0.5 + r() * 0.6);
    const tip: V3 = [x + Math.cos(t) * Math.sin(tilt) * len, y + Math.cos(tilt) * len, z + Math.sin(t) * Math.sin(tilt) * len];
    b.limb([x, y, z], tip, 0.012 * s + 0.006, 0.004, '#4f6535', 4);
    // two leaves along the stem
    for (const f of [0.35, 0.65]) {
      const p: V3 = [x + (tip[0] - x) * f, y + (tip[1] - y) * f, z + (tip[2] - z) * f];
      b.blob(p, [0.09 * s, 0.022 * s, 0.04 * s], LEAF[Math.floor(r() * LEAF.length)], r, 0, [0, t + (r() - 0.5), tilt]);
    }
    // a small head of flowers
    for (let k = 0; k < 3; k++) {
      b.blob([tip[0] + (r() - 0.5) * 0.06 * s, tip[1] + (r() - 0.5) * 0.04 * s, tip[2] + (r() - 0.5) * 0.06 * s], [0.028 * s, 0.02 * s, 0.028 * s], fc, r, 0);
    }
  }
}

/**
 * Rain: thin slanting streaks over the open field and the rainy margins, never under
 * the mountain and never inside the painter's frame (the folio shows no rain).
 */
export function rain(a: AtelierContext, covered: (x: number, z: number) => boolean): THREE.LineSegments {
  const r = rand(4242);
  const pos: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color('#d9dde0');
  const p = new THREE.Vector3();
  let n = 0;
  for (let tries = 0; tries < 30000 && n < 5200; tries++) {
    const ang = r() * Math.PI * 2;
    const rad = 7 + Math.sqrt(r()) * 30;
    const x = Math.sin(ang) * rad;
    const z = Math.cos(ang) * rad;
    if (covered(x, z)) continue;
    const g = a.ground(x, z);
    const y = g + r() * 11;
    const len = 0.45 + r() * 0.6;
    // neither end of the streak (nor its middle) may fall inside the frame
    const ends: Array<[number, number, number]> = [[x, y, z], [x + len * 0.06, Math.max(g, y - len * 0.5), z + len * 0.025], [x + len * 0.12, Math.max(g, y - len), z + len * 0.05]];
    if (ends.some(([ex, ey, ez]) => {
      const uv = a.project(p.set(ex, ey, ez));
      return !!uv && uv.u > -0.02 && uv.u < 1.02 && uv.v > -0.02 && uv.v < 1.02;
    })) continue;
    pos.push(x, y, z, x + len * 0.12, Math.max(g, y - len), z + len * 0.05);
    const k = 0.75 + r() * 0.25;
    col.push(c.r * k, c.g * k, c.b * k, c.r * k, c.g * k, c.b * k);
    n++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.32, depthWrite: false });
  const lines = new THREE.LineSegments(geo, m);
  lines.name = 'rain';
  lines.renderOrder = 2;
  a.scene.add(lines);
  return lines;
}

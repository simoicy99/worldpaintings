import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';

/**
 * Local modelling helpers for the island: every hand-built form is merged into
 * one faceted mesh whose triangles each take a dab from a small palette, so the
 * modelled trees, people and boats read as Seurat's dots, not smooth plastic.
 */

export type V3 = [number, number, number];

export interface Part {
  geo: THREE.BufferGeometry;
  /** dab colours; earlier entries are more frequent */
  palette: string[];
  /** optional colours for faces turned away from the sun or downward */
  shade?: string[];
}

export function rng(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let s = h >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** direction toward the afternoon sun, shared with the spec */
export const SUN = new THREE.Vector3(-0.62, 0.74, 0.12).normalize();

const colorCache = new Map<string, THREE.Color>();
const col = (hex: string): THREE.Color => {
  let c = colorCache.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    colorCache.set(hex, c);
  }
  return c;
};

/** Merges parts into one mesh with a palette dab per triangle. */
export function stipple(a: AtelierContext, name: string, parts: Part[], parent: THREE.Object3D, seed = name): THREE.Mesh {
  const rand = rng(seed);
  const geos: THREE.BufferGeometry[] = [];
  const n = new THREE.Vector3();
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const pc = new THREE.Vector3();
  for (const part of parts) {
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i + 2 < pos.count; i += 3) {
      pa.fromBufferAttribute(pos, i);
      pb.fromBufferAttribute(pos, i + 1);
      pc.fromBufferAttribute(pos, i + 2);
      n.copy(pb).sub(pa).cross(pc.sub(pa)).normalize();
      const lit = n.dot(SUN) * 0.6 + n.y * 0.4;
      const pal = part.shade && lit + (rand() - 0.5) * 0.3 < -0.05 ? part.shade : part.palette;
      const r = rand();
      const c = col(pal[Math.min(pal.length - 1, Math.floor(r * r * pal.length))]);
      const j = 0.9 + rand() * 0.2;
      for (let k = 0; k < 3; k++) colors.set([c.r * j, c.g * j, c.b * j], (i + k) * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    geos.push(g);
    if (g !== part.geo) part.geo.dispose();
  }
  const merged = mergeGeometries(geos, false) ?? new THREE.BufferGeometry();
  for (const g of geos) g.dispose();
  merged.computeBoundingSphere();
  const mat = a.material('#ffffff');
  mat.vertexColors = true;
  mat.roughness = 0.95;
  const mesh = new THREE.Mesh(merged, mat);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Tapered tube along a smooth curve through the points; radii interpolate along it. */
export function tube(points: V3[], radii: number[], radial = 8, perSpan = 5): THREE.BufferGeometry {
  const pts = points.map((p) => new THREE.Vector3(...p));
  const curve = pts.length > 2 ? new THREE.CatmullRomCurve3(pts, false, 'centripetal') : new THREE.LineCurve3(pts[0], pts[1]);
  const steps = Math.max(1, (pts.length - 1) * perSpan);
  const pos: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const bin = new THREE.Vector3();
  const ref = new THREE.Vector3(0.31, 0.2, 0.93).normalize();
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    curve.getPoint(s, p);
    curve.getTangent(s, t);
    nrm.copy(ref).cross(t);
    if (nrm.lengthSq() < 1e-6) nrm.set(1, 0, 0).cross(t);
    nrm.normalize();
    bin.copy(t).cross(nrm).normalize();
    const f = s * (radii.length - 1);
    const i0 = Math.min(radii.length - 1, Math.floor(f));
    const i1 = Math.min(radii.length - 1, i0 + 1);
    const r = radii[i0] + (radii[i1] - radii[i0]) * (f - i0);
    for (let j = 0; j < radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const cx = Math.cos(ang) * r;
      const sy = Math.sin(ang) * r;
      pos.push(p.x + nrm.x * cx + bin.x * sy, p.y + nrm.y * cx + bin.y * sy, p.z + nrm.z * cx + bin.z * sy);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < radial; j++) {
      const j1 = (j + 1) % radial;
      const a0 = i * radial + j;
      const a1 = i * radial + j1;
      idx.push(a0, a0 + radial, a1, a1, a0 + radial, a1 + radial);
    }
  }
  // end caps
  const c0 = pos.length / 3;
  curve.getPoint(0, p);
  pos.push(p.x, p.y, p.z);
  curve.getPoint(1, p);
  pos.push(p.x, p.y, p.z);
  for (let j = 0; j < radial; j++) {
    const j1 = (j + 1) % radial;
    idx.push(c0, j, j1);
    idx.push(c0 + 1, steps * radial + j1, steps * radial + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/** Surface of revolution from [radius, y] pairs, optionally squashed in z and placed/rotated. */
export function lathe(profile: [number, number][], seg = 14): THREE.BufferGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y)),
    seg,
  );
}

export function ball(rx: number, ry: number, rz: number, detail = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.scale(rx, ry, rz);
  return g;
}

export function slab(w: number, h: number, d: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d);
}

/** Applies scale, Euler rotation (XYZ, radians) and translation, in that order. */
export function place(g: THREE.BufferGeometry, at: V3, rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]): THREE.BufferGeometry {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'XYZ')),
    new THREE.Vector3(...scale),
  );
  g.applyMatrix4(m);
  return g;
}

/** Lumpy foliage mass: a displaced icosphere whose facets become leaf dabs. */
export function leafMass(c: V3, r: V3, rand: () => number, detail = 2): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const s1 = rand() * 40;
  const s2 = rand() * 40;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // displacement keyed on direction so coincident vertices stay welded
    const k =
      1 +
      0.2 * Math.sin(x * 3.1 + s1) * Math.cos(z * 2.7 + s2) +
      0.13 * Math.sin(y * 5.3 + s2 + x * 2.2) +
      0.09 * Math.cos(z * 7.1 + s1 - y * 3.3) +
      (detail > 2 ? 0.07 * Math.sin(x * 13.3 + s2) * Math.sin(z * 11.9 + y * 12.7 + s1) : 0);
    const under = y < 0 ? 0.72 : 1; // flatter undersides, as trimmed park trees have
    pos.setXYZ(i, c[0] + x * r[0] * k, c[1] + y * r[1] * k * under, c[2] + z * r[2] * k);
  }
  return g;
}

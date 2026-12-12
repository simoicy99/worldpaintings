import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Modelling helpers for the Andes world: tapered limbs along curves, displaced
 * foliage and rock masses, fern fronds and broad leaves. Every part carries
 * vertex colours so one material serves a whole plant, and parts are merged
 * into one mesh per plant.
 */

export type P3 = [number, number, number];

/** Pigment ramp for a leafage cluster, and how far it is veiled toward the haze (0 near .. ~0.6 far). */
export interface Leafage {
  light: THREE.Color;
  mid: THREE.Color;
  shade: THREE.Color;
  /** golden impasto touches on the lit side */
  accent: THREE.Color;
  /** cool sky reflected in the shade */
  cool: THREE.Color;
  haze: THREE.Color;
  mist: number;
}

export const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const C = (hex: string): THREE.Color => new THREE.Color(hex);

/** deterministic generator */
export function seeded(seed: number): () => number {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/** smooth value noise, 0..1 */
export function noise3(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const u = f(x - xi);
  const v = f(y - yi);
  const w = f(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return l(
    l(l(hash3(xi, yi, zi), hash3(xi + 1, yi, zi), u), l(hash3(xi, yi + 1, zi), hash3(xi + 1, yi + 1, zi), u), v),
    l(l(hash3(xi, yi, zi + 1), hash3(xi + 1, yi, zi + 1), u), l(hash3(xi, yi + 1, zi + 1), hash3(xi + 1, yi + 1, zi + 1), u), v),
    w,
  );
}

function colored(geo: THREE.BufferGeometry, color: (p: THREE.Vector3, i: number) => THREE.Color): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const c = color(p.fromBufferAttribute(pos, i), i);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/** Collects parts and merges them into one vertex-coloured mesh. */
export class Sculpt {
  private readonly parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry): void {
    let g = geo.index ? geo : mergeVertices(geo);
    if (g !== geo) geo.dispose();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'color') g.deleteAttribute(k);
    if (!g.getAttribute('color')) g = colored(g, () => WHITE);
    this.parts.push(g);
  }

  /**
   * Tapered round limb through the given points (smoothed), radius r0 at the
   * start and r1 at the end. `tint` shades it between two colours by noise.
   */
  limb(points: P3[] | THREE.Vector3[], r0: number, r1: number, a: THREE.Color, b: THREE.Color = a, radial = 8): void {
    const pts = (points as Array<P3 | THREE.Vector3>).map((p) => (Array.isArray(p) ? V(p[0], p[1], p[2]) : p.clone()));
    if (pts.length < 2) return;
    const curve = pts.length === 2 ? new THREE.LineCurve3(pts[0], pts[1]) : new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const n = pts.length === 2 ? 3 : Math.max(4, (pts.length - 1) * 4);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const t = new THREE.Vector3();
    const nrm = new THREE.Vector3(0.31, 0.2, 0.93);
    const bin = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      curve.getPoint(s, p);
      curve.getTangent(s, t).normalize();
      nrm.addScaledVector(t, -nrm.dot(t));
      if (nrm.lengthSq() < 1e-6) {
        nrm.set(Math.abs(t.x) > 0.9 ? 0 : 1, Math.abs(t.x) > 0.9 ? 1 : 0, 0);
        nrm.addScaledVector(t, -nrm.dot(t));
      }
      nrm.normalize();
      bin.crossVectors(t, nrm);
      const r = r0 + (r1 - r0) * s;
      for (let k = 0; k < radial; k++) {
        const ang = (k / radial) * Math.PI * 2;
        const lump = 1 + 0.1 * (noise3(p.x * 3 + k, p.y * 3, p.z * 3) - 0.5);
        const x = p.x + (nrm.x * Math.cos(ang) + bin.x * Math.sin(ang)) * r * lump;
        const y = p.y + (nrm.y * Math.cos(ang) + bin.y * Math.sin(ang)) * r * lump;
        const z = p.z + (nrm.z * Math.cos(ang) + bin.z * Math.sin(ang)) * r * lump;
        pos.push(x, y, z);
        c.copy(a).lerp(b, noise3(x * 2.3, y * 1.1, z * 2.3));
        const sh = 0.86 + 0.28 * noise3(x * 7, y * 3, z * 7);
        col.push(c.r * sh, c.g * sh, c.b * sh);
      }
    }
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < radial; k++) {
        const k1 = (k + 1) % radial;
        const q = i * radial;
        idx.push(q + k, q + k1, q + radial + k, q + k1, q + radial + k1, q + radial + k);
      }
    }
    // closed ends
    for (const end of [0, n]) {
      curve.getPoint(end / n, p);
      const centre = pos.length / 3;
      pos.push(p.x, p.y, p.z);
      col.push(a.r * 0.8, a.g * 0.8, a.b * 0.8);
      for (let k = 0; k < radial; k++) {
        const k1 = (k + 1) % radial;
        if (end === 0) idx.push(centre, k1, k);
        else idx.push(centre, end * radial + k, end * radial + k1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    this.parts.push(g);
  }

  /** Displaced mass (foliage pad, moss cushion): lit colour on top, shade colour below. */
  mass(centre: P3 | THREE.Vector3, radii: P3, light: THREE.Color, shade: THREE.Color, seed = 1, rough = 0.3, detail = 2): void {
    const cc = Array.isArray(centre) ? V(centre[0], centre[1], centre[2]) : centre;
    const base = new THREE.IcosahedronGeometry(1, detail);
    base.deleteAttribute('uv');
    base.deleteAttribute('normal');
    const geo = mergeVertices(base);
    base.dispose();
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    const dirs: THREE.Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      dirs.push(p.clone());
      const n = noise3(p.x * 1.6 + seed * 7.3, p.y * 1.6 + seed, p.z * 1.6) * 0.65 + noise3(p.x * 4.2, p.y * 4.2 + seed * 3.1, p.z * 4.2) * 0.35;
      const k = 1 + (n - 0.5) * 2 * rough;
      pos.setXYZ(i, cc.x + p.x * radii[0] * k, cc.y + p.y * radii[1] * k, cc.z + p.z * radii[2] * k);
    }
    const c = new THREE.Color();
    colored(geo, (q, i) => {
      const up = dirs[i].y * 0.5 + 0.5;
      const n = noise3(q.x * 1.9 + seed, q.y * 1.9, q.z * 1.9);
      return c.copy(shade).lerp(light, Math.min(1, Math.max(0, up * 0.75 + n * 0.5 - 0.1)));
    });
    this.parts.push(geo);
  }

  /** Weathered rock: faceted, flattened below, moss on what faces the sky. */
  rock(centre: P3 | THREE.Vector3, radii: P3, stone: THREE.Color, moss: THREE.Color, seed = 1, mossy = 0.5): void {
    const cc = Array.isArray(centre) ? V(centre[0], centre[1], centre[2]) : centre;
    const base = new THREE.IcosahedronGeometry(1, 2);
    base.deleteAttribute('uv');
    base.deleteAttribute('normal');
    const geo = mergeVertices(base);
    base.dispose();
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    const ups: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const n = noise3(p.x * 1.3 + seed * 5.1, p.y * 1.3, p.z * 1.3 + seed) * 0.7 + noise3(p.x * 3.4 + seed, p.y * 3.4, p.z * 3.4) * 0.3;
      const k = 0.78 + n * 0.44;
      // crisp ledges: quantise the radius a little
      const kk = k + (Math.round(k * 6) / 6 - k) * 0.5;
      ups.push(p.y);
      pos.setXYZ(i, cc.x + p.x * radii[0] * kk, cc.y + Math.max(-0.55, p.y) * radii[1] * kk, cc.z + p.z * radii[2] * kk);
    }
    const c = new THREE.Color();
    colored(geo, (q, i) => {
      const n = noise3(q.x * 2.4 + seed, q.y * 2.4, q.z * 2.4);
      const m = Math.min(1, Math.max(0, (ups[i] - 0.35) * 2.2 + (n - 0.5) * 1.2)) * mossy;
      const sh = 0.75 + 0.5 * noise3(q.x * 5.1, q.y * 5.1 + seed, q.z * 5.1);
      return c.copy(stone).multiplyScalar(sh).lerp(moss, m);
    });
    this.parts.push(geo);
  }

  /**
   * Fern frond: an arching midrib from `root` toward `tip` with paired pinnae.
   * Flat geometry meant for a double-sided material.
   */
  frond(root: THREE.Vector3, tip: THREE.Vector3, sag: number, width: number, light: THREE.Color, shade: THREE.Color, pairs = 12): void {
    const pos: number[] = [];
    const col: number[] = [];
    const along = tip.clone().sub(root);
    const len = along.length();
    const dir = along.clone().normalize();
    const side = new THREE.Vector3().crossVectors(dir, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const rib = (s: number, out: THREE.Vector3) =>
      out.copy(root).addScaledVector(along, s).addScaledVector(UP, Math.sin(s * Math.PI * 0.6) * len * 0.22 - s * s * sag);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const q = new THREE.Vector3();
    const push = (p: THREE.Vector3, c: THREE.Color, k: number) => {
      pos.push(p.x, p.y, p.z);
      col.push(c.r * k, c.g * k, c.b * k);
    };
    for (let i = 0; i < pairs; i++) {
      const s0 = 0.08 + (0.92 * i) / pairs;
      const s1 = 0.08 + (0.92 * (i + 0.8)) / pairs;
      rib(s0, a);
      rib(s1, b);
      const w = width * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * (i + 0.5) / pairs)), 0.8);
      for (const sgn of [-1, 1]) {
        q.copy(a).lerp(b, 0.9).addScaledVector(side, sgn * w).addScaledVector(UP, -w * 0.28);
        push(a, shade, 1);
        push(b, shade, 1.05);
        push(q, light, 0.9 + 0.25 * hash3(i, sgn, len));
      }
    }
    // midrib as a thin strip so the frond reads at a distance
    for (let i = 0; i < 8; i++) {
      rib(i / 8, a);
      rib((i + 1) / 8, b);
      const w = width * 0.035;
      q.copy(a).addScaledVector(side, w);
      push(a, shade, 0.8);
      push(b, shade, 0.8);
      push(q, shade, 0.8);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.parts.push(mergeVertices(g));
    g.dispose();
  }

  /** Broad heart-shaped leaf with a raised midrib, on the plane spanned by `out` and `across`. */
  leaf(base: THREE.Vector3, out: THREE.Vector3, across: THREE.Vector3, length: number, light: THREE.Color, shade: THREE.Color): void {
    const pos: number[] = [];
    const col: number[] = [];
    const o = out.clone().normalize();
    const s = across.clone().normalize();
    const n = new THREE.Vector3().crossVectors(o, s).normalize();
    const N = 14;
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N; // 0 base .. 1 tip along one side
      const w = 0.42 * length * Math.sin(Math.PI * Math.pow(t, 0.7)) * (1 - 0.25 * t);
      const y = length * (t - 0.12 * Math.sin(Math.PI * t));
      rim.push(base.clone().addScaledVector(o, y).addScaledVector(s, w).addScaledVector(n, -0.12 * w - 0.1 * length * t * t));
    }
    const rimL = rim.map((p, i) => {
      const t = i / N;
      const w = 0.42 * length * Math.sin(Math.PI * Math.pow(t, 0.7)) * (1 - 0.25 * t);
      return p.clone().addScaledVector(s, -2 * w);
    });
    const rib = (t: number) => base.clone().addScaledVector(o, length * t).addScaledVector(n, 0.02 * length - 0.1 * length * t * t);
    const push = (p: THREE.Vector3, c: THREE.Color, k = 1) => {
      pos.push(p.x, p.y, p.z);
      col.push(c.r * k, c.g * k, c.b * k);
    };
    for (let i = 0; i < N; i++) {
      const r0 = rib(i / N);
      const r1 = rib((i + 1) / N);
      for (const edge of [rim, rimL]) {
        const k = 0.9 + 0.2 * hash3(i, edge === rim ? 1 : 2, length);
        push(r0, shade);
        push(r1, shade);
        push(edge[i + 1], light, k);
        push(r0, shade);
        push(edge[i + 1], light, k);
        push(edge[i], light, k);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.parts.push(mergeVertices(g));
    g.dispose();
  }

  /**
   * Broken leafage cluster: many small painted leaf dabs (ragged cards) laid in a few flat, tilted
   * sprays with lobed edges inside `radii` around `centre`, with sky between the layers and the
   * sprays, so the silhouette breaks up and never closes into a ball. Each dab carries one stroke of colour chosen from the pigment ramp by its
   * light (the key `sun`, the sky above), with occasional golden impasto touches on the lit side
   * and cool reflected-sky touches in the shade, then veiled toward `pal.haze` by `pal.mist`
   * (aerial perspective). Normals face out of the cluster so a crown is lit as one soft mass, not
   * card by card. Cards carry their own normals and both windings: keep them in a Sculpt of their
   * own, built with a single-sided material.
   */
  foliage(centre: THREE.Vector3, radii: P3, pal: Leafage, seed: number, sun: THREE.Vector3, density = 1): void {
    const rnd = seeded(seed);
    const mean = (radii[0] + radii[1] + radii[2]) / 3;
    const dab = Math.min(1.25, Math.max(0.22, mean * 0.28));
    const area = 4 * Math.PI * mean * mean;
    const N = Math.min(210, Math.max(24, Math.round((density * area * 1.3) / (dab * dab))));
    const pos: number[] = [];
    const col: number[] = [];
    const nor: number[] = [];
    const idx: number[] = [];
    const dir = new THREE.Vector3();
    const n = new THREE.Vector3();
    const cn = new THREE.Vector3();
    const t1 = new THREE.Vector3();
    const t2 = new THREE.Vector3();
    const vn = new THREE.Vector3();
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const c = new THREE.Color();
    const tmp = new THREE.Color();
    // the cluster is a few flat, tilted sprays (as a bough lays out its leaves to the light), each
    // with a lobed, uneven edge, stacked loosely inside the radii with sky between the layers
    const sprays: Array<{ c: THREE.Vector3; r: number; tilt: THREE.Vector3; w: number }> = [];
    const nS = 4 + Math.floor(rnd() * 3);
    let wsum = 0;
    for (let k = 0; k < nS; k++) {
      const zz = rnd() * 2 - 1;
      const ph = rnd() * Math.PI * 2;
      const rr = Math.sqrt(1 - zz * zz) * (0.25 + 0.5 * Math.sqrt(rnd()));
      const off = V(rr * Math.cos(ph) * radii[0], (zz * 0.55 + 0.1) * radii[1], rr * Math.sin(ph) * radii[2]);
      const w = 0.55 + 0.6 * rnd();
      sprays.push({ c: off, r: w, tilt: V((rnd() - 0.5) * 0.7, 1, (rnd() - 0.5) * 0.7).normalize(), w: w * w });
      wsum += w * w;
    }
    const so = seed * 0.37;
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      // choose a spray by area
      let pick = rnd() * wsum;
      let sp = sprays[0];
      for (const x of sprays) {
        pick -= x.w;
        sp = x;
        if (pick <= 0) break;
      }
      // a point on the spray's disc (denser toward its middle), its edge lobed by noise
      const ang = rnd() * Math.PI * 2;
      const rad = Math.sqrt(rnd());
      const edge = 0.7 + 0.45 * noise3(Math.cos(ang) * 1.6 + so + sp.c.x, Math.sin(ang) * 1.6 + sp.c.z, so);
      if (rad > edge) continue;
      e1.set(1, 0, 0).addScaledVector(sp.tilt, -sp.tilt.x).normalize();
      e2.crossVectors(sp.tilt, e1);
      const R = sp.r * 0.62;
      dir.copy(sp.c)
        .addScaledVector(e1, Math.cos(ang) * rad * R * radii[0])
        .addScaledVector(e2, Math.sin(ang) * rad * R * radii[2])
        .addScaledVector(sp.tilt, ((rnd() - 0.5) * 0.35 - 0.25 * rad * rad) * radii[1]);
      p.copy(centre).add(dir);
      // place in the cluster as a whole, for light and the lobes' relief
      n.set(dir.x / radii[0], dir.y / radii[1], dir.z / radii[2]);
      const lobe = Math.min(1, n.length());
      if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
      n.normalize();
      // the dab lies roughly in its spray, tipped and drooping by hand
      cn.copy(sp.tilt).add(V((rnd() - 0.5) * 0.9, 0, (rnd() - 0.5) * 0.9)).addScaledVector(n, 0.35).normalize();
      t1.set(rnd() - 0.5, (rnd() - 0.5) * 0.4 - 0.3, rnd() - 0.5).cross(cn);
      if (t1.lengthSq() < 1e-6) t1.set(1, 0, 0).cross(cn);
      t1.normalize();
      t2.crossVectors(cn, t1);
      const s = dab * (0.65 + 0.7 * rnd());
      // light: key, sky above, the lobe's own relief and a little hand variation
      let L = 0.4 + 0.3 * n.dot(sun) + 0.25 * n.y + (lobe - 0.5) * 0.45 + 0.18 * (1 - rad) * sp.tilt.y + (rnd() - 0.5) * 0.34;
      L = Math.min(1, Math.max(0, L));
      if (L < 0.5) c.copy(pal.shade).lerp(pal.mid, L * 2);
      else c.copy(pal.mid).lerp(pal.light, (L - 0.5) * 2);
      const r = rnd();
      if (L > 0.58 && r < 0.09) c.lerp(pal.accent, 0.6);
      else if (L < 0.42 && r < 0.12) c.lerp(pal.cool, 0.45);
      c.lerp(pal.haze, pal.mist);
      // out of the crown, lifted toward the sky: undersides take the sky's fill, not the ground's
      vn.copy(n).multiplyScalar(0.62).addScaledVector(cn, 0.18).add(UP_HALF).normalize();
      const base = pos.length / 3;
      pos.push(p.x, p.y, p.z);
      tmp.copy(c).multiplyScalar(0.86);
      col.push(tmp.r, tmp.g, tmp.b);
      nor.push(vn.x, vn.y, vn.z);
      const M = 6;
      const a0 = rnd() * Math.PI * 2;
      for (let j = 0; j < M; j++) {
        const ang = a0 + (j / M) * Math.PI * 2 + (rnd() - 0.5) * 0.5;
        // a loaded round brush: an uneven, slightly notched oval, drawn out along t1 and cupped
        const reach = (j % 2 ? 0.66 : 0.92) + 0.22 * rnd();
        const ca = Math.cos(ang) * reach * s * 1.3;
        const sa = Math.sin(ang) * reach * s * 0.82;
        q.copy(p).addScaledVector(t1, ca).addScaledVector(t2, sa).addScaledVector(cn, s * (0.12 + (rnd() - 0.5) * 0.2));
        pos.push(q.x, q.y, q.z);
        const kk = 0.97 + 0.12 * rnd();
        col.push(c.r * kk, c.g * kk, c.b * kk);
        nor.push(vn.x, vn.y, vn.z);
        // both windings, one outward normal: a dab is lit the same from either face (a double-sided
        // material would flip the normal on its back face and blacken half the crown)
        idx.push(base, base + 1 + j, base + 1 + ((j + 1) % M), base, base + 1 + ((j + 1) % M), base + 1 + j);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    this.parts.push(g);
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  /** Merges everything added so far into one mesh and clears the collection. */
  build(name: string, material: THREE.Material, parent: THREE.Object3D, shadow = true): THREE.Mesh | null {
    if (!this.parts.length) return null;
    const merged = mergeGeometries(this.parts, false);
    for (const p of this.parts) p.dispose();
    this.parts.length = 0;
    if (!merged) return null;
    // foliage cards bring their own normals (out of the crown); everything else is smoothed here
    if (!merged.getAttribute('normal')) merged.computeVertexNormals();
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const UP_HALF = new THREE.Vector3(0, 0.42, 0);
const WHITE = new THREE.Color(1, 1, 1);

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';
import { Masses, addMesh, noise3, paintOf, seeded, type V3 } from './util';

type P2 = [number, number];

/** One chipped patch of a traced foliage mass. */
export interface Chip {
  /** convex pieces of the patch in source (u, v) */
  pieces: P2[][];
  box: [number, number, number, number];
  cu: number;
  cv: number;
  /** forward distance of the painted face */
  depth: number;
  /** half extents in u and v */
  hu: number;
  hv: number;
  /** world centre and radii of the lump behind the face, when it has one */
  body?: { c: V3; r: V3 };
  mass: number;
}

export interface MassSpec {
  name: string;
  outline: Ring;
  /** depth the outline is registered at with the kit (ranks its paint against other traces) */
  reg: number;
  /** patch size in metres at `reg`: across, up */
  cell: [number, number];
  /** forward distance of the patch centred at (u, v); `level` is 0, 0.5 or 1 in clumps, `rand` 0..1 */
  depthOf: (u: number, v: number, level: number, rand: number) => number;
  color: string;
  /** slant of the patch rows (fraction of a cell per row) */
  skew?: number;
  /** how far each patch swells away from the painter behind its face, metres */
  thick?: number;
  /** pad, in source pixels, of the clean margin round the mass on the far paint */
  erase?: number;
}

function inRing(ring: Ring, u: number, v: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ui, vi] = ring[i];
    const [uj, vj] = ring[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) inside = !inside;
  }
  return inside;
}

function area(poly: P2[]): number {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return s / 2;
}

/** Sutherland-Hodgman: convex subject clipped by a convex polygon. */
function clip(subject: P2[], by: P2[]): P2[] {
  const sign = area(by) >= 0 ? 1 : -1;
  let out = subject;
  for (let i = 0; i < by.length && out.length; i++) {
    const a = by[i];
    const b = by[(i + 1) % by.length];
    const side = (p: P2) => sign * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const next: P2[] = [];
    for (let k = 0; k < out.length; k++) {
      const p = out[k];
      const q = out[(k + 1) % out.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) next.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    out = next;
  }
  return out;
}

function inConvex(poly: P2[], u: number, v: number): boolean {
  let pos = false;
  let neg = false;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const s = (b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0]);
    if (s > 1e-12) pos = true;
    else if (s < -1e-12) neg = true;
    if (pos && neg) return false;
  }
  return true;
}

/** lift from painted colour to lit surface colour */
const GAIN = 1.75;

function hash2(i: number, j: number, k: number): number {
  const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Foliage of a group of trees built from the painter's traced masses.
 *
 * Every traced mass is cut into small slanting patches. Each patch keeps the
 * painter's own paint on a small face square to his line of sight, and stands
 * at its own distance, in clumps; from his eye the patches close up into the
 * painted silhouette, from anywhere else they come apart, with sky between.
 * Behind each face is a faceted lump coloured facet by facet from the same
 * place in the painting (never projected), so its sides, back and underside are
 * its own. Lumps and boughs of the whole group are two merged meshes.
 */
export class Canopy {
  readonly chips: Chip[] = [];
  readonly masses = new Masses();
  readonly group: THREE.Group;
  private readonly solids: { ring: Ring; depth: number; back: number }[] = [];
  private readonly rand: () => number;
  private readonly seed: number;
  private massCount = 0;
  private readonly sampleData: Uint8ClampedArray | null = null;
  private readonly sw: number = 1;
  private readonly sh: number = 1;

  constructor(private readonly a: AtelierContext, private readonly name: string, seed: number) {
    this.group = a.group(`${name}:foliage`);
    this.rand = seeded(seed);
    this.seed = seed;
    const img = a.original.image as CanvasImageSource | undefined;
    if (img && typeof document !== 'undefined') {
      const c = document.createElement('canvas');
      c.width = 420;
      c.height = Math.max(1, Math.round(420 / a.size.aspect));
      const g = c.getContext('2d', { willReadFrequently: true });
      if (g) {
        g.drawImage(img, 0, 0, c.width, c.height);
        this.sampleData = g.getImageData(0, 0, c.width, c.height).data;
        this.sw = c.width;
        this.sh = c.height;
      }
    }
  }

  /** Colour of the painting at (u, v). */
  sample(u: number, v: number, out: THREE.Color, fallback: THREE.Color): THREE.Color {
    if (!this.sampleData) return out.copy(fallback);
    const x = Math.max(0, Math.min(this.sw - 1, Math.round(u * this.sw)));
    const y = Math.max(0, Math.min(this.sh - 1, Math.round(v * this.sh)));
    const i = (y * this.sw + x) * 4;
    return out.setRGB(this.sampleData[i] / 255, this.sampleData[i + 1] / 255, this.sampleData[i + 2] / 255, THREE.SRGBColorSpace);
  }

  /** A traced trunk or limb (a kit relief) that foliage must stay clear of, on the side its paint rank says. */
  solid(ring: Ring, depth: number, thickness: number): void {
    this.solids.push({ ring, depth, back: depth + thickness });
  }

  /** Metres per unit u and per unit v at a forward distance. */
  scale(depth: number): [number, number] {
    const p0 = this.a.pixel(0.5, 0.5, depth);
    return [Math.abs(this.a.pixel(0.6, 0.5, depth).x - p0.x) * 10, Math.abs(this.a.pixel(0.5, 0.6, depth).y - p0.y) * 10];
  }

  /** Cuts one traced mass into patches; returns the patches it made. Call nearer-registered masses first. */
  mass(spec: MassSpec): Chip[] {
    const { a } = this;
    const id = this.massCount++;
    const ring = spec.outline;
    const mat = paintOf(a, spec.name, ring, spec.reg, spec.color, THREE.FrontSide);
    a.erase(ring, spec.erase ?? 22);
    const [mu, mv] = this.scale(spec.reg);
    const du = spec.cell[0] / mu;
    const dv = spec.cell[1] / mv;
    const skew = spec.skew ?? 0.35;
    let u0 = 1;
    let v0 = 1;
    let u1 = 0;
    let v1 = 0;
    for (const [u, v] of ring) {
      u0 = Math.min(u0, u);
      v0 = Math.min(v0, v);
      u1 = Math.max(u1, u);
      v1 = Math.max(v1, v);
    }
    const tris = THREE.ShapeUtils.triangulateShape(ring.map(([u, v]) => new THREE.Vector2(u, v)), []).map((t) => t.map((i) => ring[i]) as P2[]);
    const ou = u0 - du * (0.2 + this.rand() * 0.6);
    const ov = v0 - dv * (0.2 + this.rand() * 0.6);
    const rows = Math.ceil((v1 - ov) / dv) + 1;
    const cols = Math.ceil((u1 - ou) / du) + 2 + Math.ceil(rows * Math.abs(skew));
    const k = this.seed + id * 17;
    const corner = (i: number, j: number): P2 => [
      ou + (i + j * skew + (hash2(i, j, k) - 0.5) * 0.5) * du,
      ov + (j + (hash2(i, j, k + 5) - 0.5) * 0.5) * dv,
    ];
    const made: Chip[] = [];
    const pos: number[] = [];
    const solid: number[] = [];
    const solidCol: number[] = [];
    const solidNor: number[] = [];
    const tone = new THREE.Color(spec.color);
    const cellArea = du * dv;
    for (let j = -1; j < rows; j++) {
      for (let i = -1 - Math.ceil(rows * Math.max(0, skew)); i < cols; i++) {
        const quad: P2[] = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
        const qu = (quad[0][0] + quad[1][0] + quad[2][0] + quad[3][0]) / 4;
        const qv = (quad[0][1] + quad[1][1] + quad[2][1] + quad[3][1]) / 4;
        if (qu < u0 - du || qu > u1 + du || qv < v0 - dv || qv > v1 + dv) continue;
        // a hair of overlap between neighbours, so no pinhole opens between two faces
        const grown = quad.map(([u, v]) => [qu + (u - qu) * 1.03, qv + (v - qv) * 1.03] as P2);
        const pieces: P2[][] = [];
        let sum = 0;
        let cu = 0;
        let cv = 0;
        const box: [number, number, number, number] = [1, 1, 0, 0];
        for (const tri of tris) {
          const piece = clip(tri, grown);
          const ar = Math.abs(area(piece));
          if (piece.length < 3 || ar < cellArea * 1e-4) continue;
          pieces.push(piece);
          let pu = 0;
          let pv = 0;
          for (const [u, v] of piece) {
            pu += u;
            pv += v;
            box[0] = Math.min(box[0], u);
            box[1] = Math.min(box[1], v);
            box[2] = Math.max(box[2], u);
            box[3] = Math.max(box[3], v);
          }
          cu += (pu / piece.length) * ar;
          cv += (pv / piece.length) * ar;
          sum += ar;
        }
        if (!pieces.length) continue;
        cu /= sum;
        cv /= sum;
        // clumps: neighbouring patches share one of three levels
        const lv = noise3(cu / (du * 2.6) + k, cv / (dv * 2.6), k * 0.37);
        const level = lv < 0.42 ? 0 : lv < 0.6 ? 0.5 : 1;
        let depth = spec.depthOf(cu, cv, level, hash2(i, j, k + 9));
        // behind the patches of nearer-ranked masses that it overlaps
        for (const o of this.chips) {
          if (o.mass === id || o.box[2] < box[0] || o.box[0] > box[2] || o.box[3] < box[1] || o.box[1] > box[3]) continue;
          if (depth < o.depth + 0.22) depth = o.depth + 0.22;
        }
        // and on the right side of every traced trunk it touches
        let forced = false;
        for (const s of this.solids) {
          const touches = pieces.some((p) => p.some(([u, v]) => inRing(s.ring, u, v))) || inRing(s.ring, cu, cv) || s.ring.some(([u, v]) => pieces.some((p) => inConvex(p, u, v)));
          if (!touches) continue;
          forced = true;
          if (spec.reg < s.depth) depth = Math.min(depth, s.depth - 0.5);
          else depth = Math.max(depth, s.back + 0.35);
        }
        const hu = Math.max(1e-5, (box[2] - box[0]) / 2);
        const hv = Math.max(1e-5, (box[3] - box[1]) / 2);
        const chip: Chip = { pieces, box, cu, cv, depth, hu, hv, mass: id };
        const [su, sv] = this.scale(depth);
        // one closed chunk per patch: painted face swelling toward the painter, its own back
        // swelling away, and side walls along his rays (edge-on to him, so he sees the face only)
        const hf = 0.32 * Math.min(spec.cell[0], spec.cell[1]);
        let hb = (spec.thick ?? 0.7) * (0.65 + hash2(i, j, k + 13) * 0.7);
        if (sum < cellArea * 0.22) {
          // a sliver at the rim of the mass belongs to the nearest whole patch: same distance, same thickness
          let near: Chip | null = null;
          let nd = 2.6;
          for (const o of made) {
            const d = ((o.cu - cu) / du) ** 2 + ((o.cv - cv) / dv) ** 2;
            if (d < nd && o.body) {
              nd = d;
              near = o;
            }
          }
          if (near && !forced) {
            chip.depth = depth = near.depth;
            hb = near.body!.r[2];
          }
        }
        // lens-shaped: full at the heart, thin at the rim, so from below or beside a patch is a
        // rounded pad of needles, not a slab with walls (from the painter's eye only the face shows)
        const swell = (u: number, v: number) => 0.1 + 0.9 * Math.sqrt(Math.max(0, 1 - ((u - cu) / (hu * 1.08)) ** 2 - ((v - cv) / (hv * 1.08)) ** 2));
        const face = (p: P2) => a.pixel(p[0], p[1], depth - hf * swell(p[0], p[1]));
        const rear = (p: P2) => a.pixel(p[0], p[1], depth + hb * swell(p[0], p[1]));
        const mid = (p: P2, q: P2): P2 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        const heart = a.pixel(cu, cv, depth + hb * 0.3);
        const own = (tri: P2[], pts: THREE.Vector3[], kind: 'rear' | 'wall') => {
          // orient outward, colour from the painting at this very place
          const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
          const c = new THREE.Vector3().add(pts[0]).add(pts[1]).add(pts[2]).multiplyScalar(1 / 3);
          const out = kind === 'rear' ? new THREE.Vector3().subVectors(c, a.eye) : new THREE.Vector3().subVectors(c, heart);
          if (n.dot(out) < 0) {
            pts = [pts[0], pts[2], pts[1]];
            n.negate();
          }
          n.normalize();
          const u = (tri[0][0] + tri[1][0] + tri[2][0]) / 3;
          const v = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
          this.tint(u, v, n, tone, kind === 'rear' ? 0.92 : 1, hash2(Math.round(u * 4000), Math.round(v * 4000), k));
          for (const p of pts) {
            solid.push(p.x, p.y, p.z);
            solidCol.push(this.tmp.r, this.tmp.g, this.tmp.b);
            // light rounds over the pad from its heart, like a brushed mass, not a cut facet
            const r = new THREE.Vector3().subVectors(p, heart).normalize().multiplyScalar(0.7).addScaledVector(n, 0.3).normalize();
            solidNor.push(r.x, r.y, r.z);
          }
        };
        for (const piece of pieces) {
          const c = piece.reduce((s, p) => [s[0] + p[0] / piece.length, s[1] + p[1] / piece.length] as P2, [0, 0] as P2);
          for (let q = 0; q < piece.length; q++) {
            const p1 = piece[q];
            const p2 = piece[(q + 1) % piece.length];
            const m1 = mid(c, p1);
            const m2 = mid(c, p2);
            const m12 = mid(p1, p2);
            for (const tri of [[c, m1, m2], [m1, p1, m12], [m2, m12, p2], [m1, m12, m2]] as P2[][]) {
              for (const p of tri) {
                const w = face(p);
                pos.push(w.x, w.y, w.z);
              }
              own(tri, tri.map(rear), 'rear');
            }
            // wall where this edge is the rim of the patch (not a seam between two of its pieces)
            const ex = p2[0] - p1[0];
            const ey = p2[1] - p1[1];
            const el = Math.hypot(ex / du, ey / dv) || 1;
            const side = area(piece) > 0 ? 1 : -1;
            const ox = m12[0] + ((side * ey) / dv / el) * du * 0.01;
            const oy = m12[1] - ((side * ex) / du / el) * dv * 0.01;
            if (pieces.some((o) => o !== piece && inConvex(o, ox, oy))) continue;
            // the wall is laid in three slanting bands from face to back, each its own stroke
            const lean = (hash2(i, j, k + 31) - 0.5) * 0.5;
            for (const [e0, e1] of [[p1, m12], [m12, p2]] as [P2, P2][]) {
              const f0 = face(e0);
              const f1 = face(e1);
              const r0 = rear(e0);
              const r1 = rear(e1);
              const cut = (b: number, end: 0 | 1) => (b <= 0 ? 0 : b >= 3 ? 1 : Math.max(0.05, Math.min(0.95, b / 3 + (end ? lean : -lean) * 0.5)));
              for (let b = 0; b < 3; b++) {
                const a0 = f0.clone().lerp(r0, cut(b, 0));
                const a1 = f1.clone().lerp(r1, cut(b, 1));
                const b0 = f0.clone().lerp(r0, cut(b + 1, 0));
                const b1 = f1.clone().lerp(r1, cut(b + 1, 1));
                // each band reads the painting a little farther in from the rim
                const inward = (p: P2): P2 => [p[0] + (cu - p[0]) * (0.12 + b * 0.22), p[1] + (cv - p[1]) * (0.12 + b * 0.22)];
                const g0 = inward(e0);
                const g1 = inward(e1);
                own([g0, g0, g1], [a0, a1, b1], 'wall');
                own([g1, g1, g0], [a0, b1, b0], 'wall');
              }
            }
          }
        }
        if (sum > cellArea * 0.3) {
          const c = a.pixel(cu, cv, depth + hb * 0.45);
          chip.body = { c: [c.x, c.y, c.z], r: [hu * su * 0.9, hv * sv * 0.9, hb] };
        }
        this.chips.push(chip);
        made.push(chip);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3).fill(1), 1));
    // faces look at the painter: make sure of it, triangle by triangle
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    const va = new THREE.Vector3();
    const vb = new THREE.Vector3();
    const vc = new THREE.Vector3();
    for (let t = 0; t < p.count; t += 3) {
      va.fromBufferAttribute(p, t);
      vb.fromBufferAttribute(p, t + 1).sub(va);
      vc.fromBufferAttribute(p, t + 2).sub(va);
      if (vb.cross(vc).dot(va.sub(a.eye)) > 0) {
        const bx = p.getX(t + 1);
        const by = p.getY(t + 1);
        const bz = p.getZ(t + 1);
        p.setXYZ(t + 1, p.getX(t + 2), p.getY(t + 2), p.getZ(t + 2));
        p.setXYZ(t + 2, bx, by, bz);
      }
    }
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    addMesh(`${spec.name}:paint`, geo, mat, this.group);
    this.masses.raw(solid, solidCol, solidNor);
    return made;
  }

  private readonly tmp = new THREE.Color();
  private readonly hsl = { h: 0, s: 0, l: 0 };
  private readonly cool = new THREE.Color('#3f7468');
  private readonly ochre = new THREE.Color('#b9a75e');

  /**
   * Own colour of a facet at (u, v) of the painting with outward normal n, left in `tmp`:
   * the painted colour there, lifted to stand in the world's light as the paint stands in
   * the picture, warmer above and cooler, darker beneath.
   */
  private tint(u: number, v: number, n: THREE.Vector3, tone: THREE.Color, shade: number, jitter: number): void {
    const { tmp, hsl } = this;
    this.sample(u, v, tmp, tone);
    tmp.lerp(tone, 0.15).getHSL(hsl);
    let l = hsl.l * GAIN * shade * (0.9 + jitter * 0.2);
    let h = hsl.h + (jitter - 0.5) * 0.03;
    // Cezanne's pine shade is a cool blue-green plane, not a black hollow; its lights are ochre
    if (n.y < -0.3) {
      l *= 0.94;
      h += 0.035;
    } else if (n.y > 0.35) {
      l *= 1.12;
      h -= 0.015;
    }
    l = Math.max(l, 0.2);
    tmp.setHSL(h, Math.min(1, hsl.s * 1.05), Math.min(0.8, l));
    if (n.y < -0.3) tmp.lerp(this.cool, 0.3);
    else if (n.y > 0.35 && jitter > 0.55) tmp.lerp(this.ochre, 0.16 * (jitter - 0.45));
  }

  /** Faceted lump coloured from the painting round (u, v); `shade` darkens hidden interior lumps. */
  private lump(c: V3, r: V3, u: number, v: number, ru: number, rv: number, tone: THREE.Color, shade: number, roll: number): void {
    this.masses.facet(this.rand, c, r, (x, y, n, out) => {
      this.tint(u + x * ru, v - y * rv, n, tone, Math.max(shade, 0.9), hash2(Math.round(x * 50), Math.round(y * 50), Math.round(c[0] * 10)));
      out.copy(this.tmp);
    }, 0.3, roll);
  }

  /** Forward distance of the nearest opaque thing the painter sees at (u, v), or null where he sees past the trees. */
  cover(u: number, v: number): number | null {
    let best: number | null = null;
    for (const c of this.chips) {
      if (u < c.box[0] || u > c.box[2] || v < c.box[1] || v > c.box[3]) continue;
      if ((best === null || c.depth < best) && c.pieces.some((p) => inConvex(p, u, v))) best = c.depth;
    }
    for (const s of this.solids) if ((best === null || s.depth < best) && inRing(s.ring, u, v)) best = s.back;
    return best;
  }

  /** True when a ball at a world point is hidden from the painter by the foliage in front of it. */
  hidden(p: THREE.Vector3, radius = 0): boolean {
    const { a } = this;
    const depth = a.eye.z - p.z;
    const [su, sv] = this.scale(depth);
    const q = a.project(p);
    if (!q) return false;
    const ru = (radius * 1.15) / su;
    const rv = (radius * 1.15) / sv;
    const n = radius > 0 ? 9 : 1;
    for (let i = 0; i < n; i++) {
      const u = q.u + (i ? Math.cos((i * Math.PI) / 4) * ru : 0);
      const v = q.v + (i ? Math.sin((i * Math.PI) / 4) * rv : 0);
      const c = this.cover(u, v);
      if (c === null || c > depth - radius - 0.12) return false;
    }
    return true;
  }

  /** Interior lump with no painted face, kept only where the painter cannot see it. */
  clump(u: number, v: number, depth: number, r: V3, color: string, shade = 0.8): V3 | null {
    const p = this.a.pixel(u, v, depth);
    if (!this.hidden(p, Math.max(r[0], r[1]))) return null;
    const [su, sv] = this.scale(depth);
    const c: V3 = [p.x, p.y, p.z];
    const roll = (this.rand() - 0.5) * 0.4;
    // built only once a twig reaches it: nothing hangs in the air
    this.pending.set(c, () => this.lump(c, r, u, v, r[0] / su, r[1] / sv, new THREE.Color(color), shade, roll));
    return c;
  }

  /** Bough between two world points; with `check`, only where the painter cannot see it. Returns whether it was built. */
  limb(p0: V3, p1: V3, r0: number, r1: number, bark: THREE.Color, check = true): boolean {
    if (check) {
      const a = new THREE.Vector3(...p0);
      const b = new THREE.Vector3(...p1);
      const p = new THREE.Vector3();
      for (let i = 0; i <= 6; i++) if (!this.hidden(p.lerpVectors(a, b, i / 6), Math.max(r0, r1))) return false;
    }
    this.masses.limb(p0, p1, r0, r1, bark);
    return true;
  }

  /**
   * Twigs from a skeleton of boughs (world polylines) to every lump in `targets`:
   * straight where the painter cannot see it, otherwise sideways in the plane of
   * the bough and then forward behind the lump's own face.
   */
  twigs(skeleton: V3[][], targets: V3[], bark: THREE.Color, r = 0.03): void {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const t = new THREE.Vector3();
    const near = new THREE.Vector3();
    const best = new THREE.Vector3();
    for (const c of targets) {
      t.set(...c);
      let bd = Infinity;
      for (const line of skeleton) {
        for (let i = 0; i + 1 < line.length; i++) {
          a.set(...line[i]);
          b.set(...line[i + 1]);
          new THREE.Line3(a, b).closestPointToPoint(t, true, near);
          const d = near.distanceTo(t);
          if (d < bd) {
            bd = d;
            best.copy(near);
          }
        }
      }
      if (!Number.isFinite(bd) || bd > 4.5) continue;
      const from: V3 = [best.x, best.y, best.z];
      const to: V3 = [c[0], c[1] - 0.03, c[2]];
      if (this.limb(from, to, r, r * 0.4, bark)) {
        this.settle(c);
        continue;
      }
      // dog-leg: across at the bough's distance, then toward the painter
      const q = this.a.project(t);
      if (!q) continue;
      const e = this.a.pixel(q.u, q.v, this.a.eye.z - best.z);
      const elbow: V3 = [e.x, e.y, e.z];
      if (this.limb(from, elbow, r, r * 0.6, bark)) {
        this.limb(elbow, to, r * 0.6, r * 0.35, bark, false);
        this.settle(c);
      }
    }
  }

  private readonly pending = new Map<V3, () => void>();
  private settle(c: V3): void {
    const make = this.pending.get(c);
    if (make) {
      this.pending.delete(c);
      make();
    }
  }

  /** Centres of the lumps of the given patches. */
  static bodies(chips: Chip[]): V3[] {
    return chips.filter((c) => c.body).map((c) => c.body!.c);
  }

  /** Emits the merged lumps and boughs. */
  flush(): void {
    this.pending.clear();
    this.masses.flush(this.a, this.name, this.group);
  }
}

import * as THREE from 'three';

type V3 = THREE.Vector3;
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpN = new THREE.Vector3();

/** Accumulates coloured, optionally textured quads/boxes into one BufferGeometry. */
export class Geo {
  private pos: number[] = [];
  private nrm: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private n = 0;

  get vertexCount(): number {
    return this.n;
  }

  private push(p: V3, n: V3, u: number, v: number, c: THREE.Color): void {
    this.pos.push(p.x, p.y, p.z);
    this.nrm.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.col.push(c.r, c.g, c.b);
    this.n++;
  }

  /** Quad a-b-c-d (a→b is "u", a→d is "v").  Winding is fixed so the face looks along `hint`. */
  quad(a: V3, b: V3, c: V3, d: V3, color: THREE.Color, hint?: V3, uv: [number, number, number, number] = [0, 0, 1, 1], colTop?: THREE.Color): void {
    tmpA.subVectors(b, a);
    tmpB.subVectors(d, a);
    tmpN.crossVectors(tmpA, tmpB).normalize();
    const flip = hint !== undefined && tmpN.dot(hint) < 0;
    if (flip) tmpN.negate();
    const i = this.n;
    const ct = colTop ?? color;
    this.push(a, tmpN, uv[0], uv[1], color);
    this.push(b, tmpN, uv[2], uv[1], color);
    this.push(c, tmpN, uv[2], uv[3], ct);
    this.push(d, tmpN, uv[0], uv[3], ct);
    if (flip) this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
    else this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  tri(a: V3, b: V3, c: V3, color: THREE.Color, hint?: V3): void {
    tmpA.subVectors(b, a);
    tmpB.subVectors(c, a);
    tmpN.crossVectors(tmpA, tmpB).normalize();
    const flip = hint !== undefined && tmpN.dot(hint) < 0;
    if (flip) tmpN.negate();
    const i = this.n;
    this.push(a, tmpN, 0, 0, color);
    this.push(b, tmpN, 1, 0, color);
    this.push(c, tmpN, 0.5, 1, color);
    if (flip) this.idx.push(i, i + 2, i + 1);
    else this.idx.push(i, i + 1, i + 2);
  }

  /** Box spanning o + [0,sx]ux + [0,sy]uy + [0,sz]uz (axes need not be axis aligned). */
  box(o: V3, ux: V3, uy: V3, uz: V3, sx: number, sy: number, sz: number, color: THREE.Color, skipBottom = false, colTop?: THREE.Color): void {
    const p = (i: number, j: number, k: number): V3 =>
      new THREE.Vector3().copy(o).addScaledVector(ux, i * sx).addScaledVector(uy, j * sy).addScaledVector(uz, k * sz);
    const c = (i: number, j: number, k: number): V3 => p(i, j, k);
    const nx = ux.clone();
    const ny = uy.clone();
    const nz = uz.clone();
    const top = colTop ?? color;
    this.quad(c(1, 0, 0), c(1, 0, 1), c(1, 1, 1), c(1, 1, 0), color, nx, undefined, top);
    this.quad(c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0), color, nx.clone().negate(), undefined, top);
    this.quad(c(0, 1, 0), c(1, 1, 0), c(1, 1, 1), c(0, 1, 1), top, ny);
    if (!skipBottom) this.quad(c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1), color, ny.clone().negate());
    this.quad(c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1), color, nz, undefined, top);
    this.quad(c(0, 0, 0), c(1, 0, 0), c(1, 1, 0), c(0, 1, 0), color, nz.clone().negate(), undefined, top);
  }

  /** Flat polygon (XZ outline at height y), triangulated; faces up unless down. */
  polygon(outline: [number, number][], y: number, color: THREE.Color, down = false): void {
    const contour = outline.map((p) => new THREE.Vector2(p[0], p[1]));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const i0 = this.n;
    const n = new THREE.Vector3(0, down ? -1 : 1, 0);
    for (const p of outline) this.push(new THREE.Vector3(p[0], y, p[1]), n, p[0], p[1], color);
    for (const t of tris) {
      // +Y normal needs clockwise order in (x, z)
      const a = contour[t[0]];
      const b = contour[t[1]];
      const c = contour[t[2]];
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const up = cross < 0;
      if (up !== down) this.idx.push(i0 + t[0], i0 + t[1], i0 + t[2]);
      else this.idx.push(i0 + t[0], i0 + t[2], i0 + t[1]);
    }
  }

  /** Closed tube of rings (each ring a list of points), smooth normals. */
  rings(rings: V3[][], color: THREE.Color, capStart = true, capEnd = true, colors?: THREE.Color[]): void {
    const m = rings[0].length;
    const i0 = this.n;
    const zero = new THREE.Vector3();
    rings.forEach((r, k) => r.forEach((p) => this.push(p, zero, 0, 0, colors ? colors[k] : color)));
    for (let k = 0; k < rings.length - 1; k++) {
      for (let j = 0; j < m; j++) {
        const a = i0 + k * m + j;
        const b = i0 + k * m + ((j + 1) % m);
        const c = i0 + (k + 1) * m + ((j + 1) % m);
        const d = i0 + (k + 1) * m + j;
        this.idx.push(a, b, c, a, c, d);
      }
    }
    const cap = (k: number, flip: boolean): void => {
      const ctr = new THREE.Vector3();
      rings[k].forEach((p) => ctr.add(p));
      ctr.multiplyScalar(1 / m);
      const ci = this.n;
      this.push(ctr, zero, 0, 0, colors ? colors[k] : color);
      for (let j = 0; j < m; j++) {
        const a = i0 + k * m + j;
        const b = i0 + k * m + ((j + 1) % m);
        if (flip) this.idx.push(ci, b, a);
        else this.idx.push(ci, a, b);
      }
    };
    if (capStart) cap(0, true);
    if (capEnd) cap(rings.length - 1, false);
    this.smooth = true;
  }
  private smooth = false;

  /**
   * Tube along a path with a radius per point (rings are perpendicular to the path).
   * `flat` squashes the section along the second frame axis; `up` picks that axis.
   */
  tube(path: V3[], radii: number[] | number, color: THREE.Color, segs = 8, capStart = true, capEnd = true, flat = 1, up?: V3): void {
    const n = path.length;
    const rings: V3[][] = [];
    let u = new THREE.Vector3();
    const t = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      t.subVectors(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]).normalize();
      if (i === 0) {
        const ref = up ?? (Math.abs(t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0));
        u = new THREE.Vector3().crossVectors(ref, t).normalize();
      } else {
        u.addScaledVector(t, -u.dot(t)).normalize(); // parallel transport
      }
      v.crossVectors(t, u).normalize();
      const r = typeof radii === 'number' ? radii : radii[i];
      const ring: V3[] = [];
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        ring.push(new THREE.Vector3().copy(path[i]).addScaledVector(u, Math.cos(a) * r).addScaledVector(v, Math.sin(a) * r * flat));
      }
      rings.push(ring);
    }
    this.rings(rings, color, capStart, capEnd);
  }

  /** Ellipsoid (rings stacked along +Y before `rot` is applied). */
  blobby(c: V3, rx: number, ry: number, rz: number, color: THREE.Color, segs = 10, stacks = 7, rot?: THREE.Quaternion): void {
    const rings: V3[][] = [];
    for (let k = 0; k <= stacks; k++) {
      const ph = (k / stacks) * Math.PI;
      const y = Math.cos(ph) * ry;
      const s = Math.max(Math.sin(ph), 0.04);
      const ring: V3[] = [];
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        const p = new THREE.Vector3(Math.cos(a) * rx * s, y, Math.sin(a) * rz * s);
        if (rot) p.applyQuaternion(rot);
        ring.push(p.add(c));
      }
      rings.push(ring);
    }
    this.rings(rings, color, true, true);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    if (this.smooth) fixSmoothNormals(g);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** computeVertexNormals only for vertices that were pushed with a zero normal. */
function fixSmoothNormals(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute;
  const idx = g.getIndex()!;
  const acc = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  for (let i = 0; i < idx.count; i += 3) {
    const ia = idx.getX(i);
    const ib = idx.getX(i + 1);
    const ic = idx.getX(i + 2);
    a.fromBufferAttribute(pos, ia);
    b.fromBufferAttribute(pos, ib);
    c.fromBufferAttribute(pos, ic);
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    e1.cross(e2);
    for (const k of [ia, ib, ic]) {
      acc[k * 3] += e1.x;
      acc[k * 3 + 1] += e1.y;
      acc[k * 3 + 2] += e1.z;
    }
  }
  for (let i = 0; i < pos.count; i++) {
    if (nrm.getX(i) === 0 && nrm.getY(i) === 0 && nrm.getZ(i) === 0) {
      a.set(acc[i * 3], acc[i * 3 + 1], acc[i * 3 + 2]).normalize();
      nrm.setXYZ(i, a.x, a.y, a.z);
    }
  }
}

/** Deterministic small PRNG so the block is identical on every visit. */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

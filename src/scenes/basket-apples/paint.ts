import * as THREE from 'three';
import { inside } from '../../atelier/relief';
import type { AtelierContext } from '../../atelier';
import { CAM } from './plan';

export type UV = [number, number];
export type V3 = [number, number, number];

const DEG = Math.PI / 180;

/* ------------------------------------------------------------------ painter projection */

/** The painter's pinhole (same numbers as the atelier), with camera depth. */
export class Eye {
  readonly eye: THREE.Vector3;
  readonly cosP = Math.cos(CAM.pitch * DEG);
  readonly sinP = Math.sin(CAM.pitch * DEG);
  readonly tanV = Math.tan((CAM.fov * DEG) / 2);
  readonly tanH: number;

  constructor(readonly a: AtelierContext) {
    this.eye = a.eye.clone();
    this.tanH = this.tanV * a.size.aspect;
  }

  /** u, v (top-left) and forward camera depth of a world point */
  project(x: number, y: number, z: number): [number, number, number] {
    const dx = x - this.eye.x;
    const dy = y - this.eye.y;
    const dz = z - this.eye.z;
    const cz = dy * this.sinP - dz * this.cosP;
    const cy = dy * this.cosP + dz * this.sinP;
    const w = Math.max(1e-6, cz);
    return [0.5 + dx / (w * this.tanH) / 2, 0.5 - cy / (w * this.tanV) / 2, cz];
  }

  /** unit-forward-depth ray direction through (u, v): pixel(u, v, t) = eye + dir * t */
  dir(u: number, v: number): THREE.Vector3 {
    return this.a.pixel(u, v, 1).sub(this.eye);
  }

  /** where the painter's ray through (u, v) reaches height y */
  atY(u: number, v: number, y: number): THREE.Vector3 {
    const d = this.dir(u, v);
    const t = (y - this.eye.y) / d.y;
    return this.eye.clone().addScaledVector(d, t);
  }

  /** where the ray reaches the vertical plane z = zp */
  atZ(u: number, v: number, zp: number): THREE.Vector3 {
    const d = this.dir(u, v);
    return this.eye.clone().addScaledVector(d, (zp - this.eye.z) / d.z);
  }

  /** first point where the ray drops under the surface y = s(x, z) between depths t0..t1 */
  onSurface(u: number, v: number, s: (x: number, z: number) => number, t0 = 1.5, t1 = 9): THREE.Vector3 {
    const d = this.dir(u, v);
    const e = this.eye;
    const below = (t: number) => e.y + d.y * t <= s(e.x + d.x * t, e.z + d.z * t);
    let prev = t0;
    for (let t = t0; t <= t1; t += 0.01) {
      if (below(t)) {
        let lo = prev;
        let hi = t;
        for (let i = 0; i < 24; i++) {
          const m = (lo + hi) / 2;
          if (below(m)) hi = m;
          else lo = m;
        }
        return e.clone().addScaledVector(d, hi);
      }
      prev = t;
    }
    return e.clone().addScaledVector(d, t1);
  }

  /** world radius of a sphere at camera depth cz that spans `ru` of the canvas width as radius */
  radius(ru: number, cz: number): number {
    return ru * 2 * this.tanH * cz;
  }

  /**
   * Centre of a sphere seen at (u, v) with image radius ru that rests on y = support(x, z):
   * slides along the ray until its underside meets the support.
   */
  sphereOn(u: number, v: number, ru: number, support: (x: number, z: number) => number, vertical = 1): { c: THREE.Vector3; r: number } {
    const d = this.dir(u, v);
    const e = this.eye;
    const gap = (t: number) => {
      const p = e.clone().addScaledVector(d, t);
      const cz = this.project(p.x, p.y, p.z)[2];
      const r = this.radius(ru, cz);
      return p.y - r * vertical - support(p.x, p.z);
    };
    let lo = 1;
    let hi = 9;
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2;
      if (gap(m) > 0) lo = m;
      else hi = m;
    }
    const c = e.clone().addScaledVector(d, lo);
    return { c, r: this.radius(ru, this.project(c.x, c.y, c.z)[2]) };
  }
}

/* ------------------------------------------------------------------ the original's colours */

export type Sampler = (u: number, v: number, radius?: number) => THREE.Color;

/** Averaged colour of the decoded original around (u, v), as a linear THREE.Color. */
export function makeSampler(a: AtelierContext): Sampler {
  const img = a.original.image as CanvasImageSource & { width: number; height: number };
  const W = 336;
  const H = Math.max(1, Math.round(W / a.size.aspect));
  let data: Uint8ClampedArray | null = null;
  try {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g) {
      g.drawImage(img, 0, 0, W, H);
      data = g.getImageData(0, 0, W, H).data;
    }
  } catch {
    data = null;
  }
  return (u, v, radius = 0.004) => {
    const out = new THREE.Color(0.5, 0.45, 0.35);
    if (!data) return out;
    const rx = Math.max(0, Math.round(radius * W));
    const cx = Math.round(u * W);
    const cy = Math.round(v * H);
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let y = cy - rx; y <= cy + rx; y++) {
      for (let x = cx - rx; x <= cx + rx; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const i = (y * W + x) * 4;
        r += data[i];
        g += data[i + 1];
        b += data[i + 2];
        n++;
      }
    }
    if (n) out.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
    return out;
  };
}

/* ------------------------------------------------------------------ painted materials */

/** how much the object's own mean paint replaces our vertex colours on unpainted sides (kit: 0.6) */
const SIDE_MIX = 0.22;

/**
 * Registers the traced outline (erased from the background paint, ranked by `rank`
 * among overlapping objects, own colour measured) and returns its painter-projected
 * material for our own geometry. The kit's thin slab is hidden. Geometry using it
 * needs `aPaint` and `color` attributes (see DepthPass and Geo).
 */
export function paintedMaterial(
  a: AtelierContext,
  name: string,
  outline: UV[],
  rank: number,
  color: string,
  opts: { roughness?: number; side?: THREE.Side; nearEye?: [number, number] } = {},
): THREE.MeshStandardMaterial {
  const g = a.relief({ name: `${name}:trace`, outline, depth: rank, thickness: 0.02, color, shape: 'hard', base: false });
  let found: THREE.MeshStandardMaterial | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    m.castShadow = false;
    m.receiveShadow = false;
    if (!found) found = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
  });
  const mat: THREE.MeshStandardMaterial = found ?? a.material(color);
  mat.vertexColors = true;
  mat.color.set('#ffffff');
  if (opts.roughness !== undefined) mat.roughness = opts.roughness;
  if (opts.side !== undefined) mat.side = opts.side;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('mix(diffuseColor.rgb, uOwn, 0.6)', `mix(diffuseColor.rgb, uOwn, ${SIDE_MIX.toFixed(2)})`);
    if (near) {
      // the canvas holds only close to the painter's eye; a step away the object carries its own strokes
      shader.fragmentShader = shader.fragmentShader.replace(
        'vec3 atSide = mix(',
        `atFront *= 1.0 - smoothstep(${near[0].toFixed(3)}, ${near[1].toFixed(3)}, length(cameraPosition - uEye));
        vec3 atSide = mix(`,
      );
    }
  };
  const near = opts.nearEye;
  mat.customProgramCacheKey = () => (near ? `basket-apples-painted-near-${near[0]}-${near[1]}` : 'basket-apples-painted');
  mat.needsUpdate = true;
  return mat;
}

/** Plain lit kit material carrying vertex colours (for things the painter never saw). */
export function plainMaterial(a: AtelierContext, opts: { roughness?: number; side?: THREE.Side } = {}): THREE.MeshStandardMaterial {
  const m = a.material('#ffffff');
  m.vertexColors = true;
  if (opts.roughness !== undefined) m.roughness = opts.roughness;
  if (opts.side !== undefined) m.side = opts.side;
  return m;
}

/* ------------------------------------------------------------------ geometry accumulation */

/** Indexed triangle soup with per-vertex colour, built in world coordinates. */
export class Geo {
  pos: number[] = [];
  col: number[] = [];
  idx: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  vert(p: THREE.Vector3 | V3, c: THREE.Color): number {
    if (Array.isArray(p)) this.pos.push(p[0], p[1], p[2]);
    else this.pos.push(p.x, p.y, p.z);
    this.col.push(c.r, c.g, c.b);
    return this.count - 1;
  }

  tri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c);
  }

  quad(a: number, b: number, c: number, d: number): void {
    this.idx.push(a, b, c, a, c, d);
  }

  /**
   * Grid surface: f(i/nu, j/nv) gives a point and colour. wrapU closes the u direction.
   * Faces wind (i, j) -> (i+1, j) -> (i+1, j+1) (flip to reverse).
   */
  grid(nu: number, nv: number, f: (s: number, t: number, i: number, j: number) => [THREE.Vector3, THREE.Color], wrapU = false, flip = false): void {
    const base = this.count;
    const cols = wrapU ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i < cols; i++) {
        const [p, c] = f(i / nu, j / nv, i, j);
        this.vert(p, c);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const i1 = wrapU ? (i + 1) % nu : i + 1;
        const a = base + j * cols + i;
        const b = base + j * cols + i1;
        const c = base + (j + 1) * cols + i1;
        const d = base + (j + 1) * cols + i;
        if (flip) this.quad(a, d, c, b);
        else this.quad(a, b, c, d);
      }
    }
  }

  append(g: THREE.BufferGeometry, c: THREE.Color | ((p: THREE.Vector3, n: THREE.Vector3) => THREE.Color)): void {
    const base = this.count;
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      if (nor) n.fromBufferAttribute(nor, i);
      this.vert(p, typeof c === 'function' ? c(p, n) : c);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) this.idx.push(base + index.getX(i));
    else for (let i = 0; i < pos.count; i++) this.idx.push(base + i);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export function addMesh(parent: THREE.Object3D, name: string, geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/* ------------------------------------------------------------------ painter visibility */

/**
 * A software depth buffer seen from the painter's eye. Every painted mesh is drawn
 * into it; then each vertex carries the projected original (aPaint = 1) only where
 * the painter actually saw it, so a fold hidden behind another fold of the same
 * cloth, or the inside of the basket under its apples, shows its own colour, never
 * a smeared copy of whatever was painted in front.
 */
export class DepthPass {
  private readonly W = 560;
  private readonly H: number;
  private readonly buf: Float32Array;
  private readonly meshes: THREE.Mesh[] = [];
  private readonly outlines = new Map<THREE.Mesh, UV[]>();
  private readonly keeps = new Map<THREE.Mesh, (u: number, v: number) => boolean>();

  constructor(private readonly eye: Eye) {
    this.H = Math.round(this.W / eye.a.size.aspect);
    this.buf = new Float32Array(this.W * this.H).fill(Infinity);
  }

  /**
   * outline: the object's own traced silhouette. Vertices that project outside it carry
   * their own colour, not the neighbouring paint (an apple's rim never picks up the cloth).
   */
  add(m: THREE.Mesh, outline?: UV[], keep?: (u: number, v: number) => boolean): THREE.Mesh {
    this.meshes.push(m);
    if (outline) this.outlines.set(m, outline);
    if (keep) this.keeps.set(m, keep);
    return m;
  }

  /** also occludes (drawn into the buffer) but keeps its own flags */
  occluder(m: THREE.Mesh): void {
    this.draw(m);
  }

  private draw(m: THREE.Mesh): void {
    m.updateWorldMatrix(true, false);
    const g = m.geometry;
    const pos = g.getAttribute('position');
    const n = pos.count;
    const sx = new Float32Array(n);
    const sy = new Float32Array(n);
    const iz = new Float32Array(n);
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const [u, v, cz] = this.eye.project(p.x, p.y, p.z);
      sx[i] = u * this.W;
      sy[i] = v * this.H;
      iz[i] = cz > 0.05 ? 1 / cz : -1;
    }
    const index = g.getIndex();
    const tris = index ? index.count / 3 : n / 3;
    const W = this.W;
    const H = this.H;
    for (let t = 0; t < tris; t++) {
      const a = index ? index.getX(t * 3) : t * 3;
      const b = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (iz[a] < 0 || iz[b] < 0 || iz[c] < 0) continue;
      const x0 = Math.max(0, Math.floor(Math.min(sx[a], sx[b], sx[c])));
      const x1 = Math.min(W - 1, Math.ceil(Math.max(sx[a], sx[b], sx[c])));
      const y0 = Math.max(0, Math.floor(Math.min(sy[a], sy[b], sy[c])));
      const y1 = Math.min(H - 1, Math.ceil(Math.max(sy[a], sy[b], sy[c])));
      if (x0 > x1 || y0 > y1) continue;
      const area = (sx[b] - sx[a]) * (sy[c] - sy[a]) - (sx[c] - sx[a]) * (sy[b] - sy[a]);
      if (Math.abs(area) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5;
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5;
          const w0 = ((sx[b] - px) * (sy[c] - py) - (sx[c] - px) * (sy[b] - py)) / area;
          const w1 = ((sx[c] - px) * (sy[a] - py) - (sx[a] - px) * (sy[c] - py)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
          const z = 1 / (w0 * iz[a] + w1 * iz[b] + w2 * iz[c]);
          const k = y * W + x;
          if (z < this.buf[k]) this.buf[k] = z;
        }
      }
    }
  }

  /** draws all registered meshes, then flags each vertex */
  finish(): void {
    for (const m of this.meshes) this.draw(m);
    const p = new THREE.Vector3();
    const nrm = new THREE.Vector3();
    const toEye = new THREE.Vector3();
    const nm = new THREE.Matrix3();
    for (const m of this.meshes) {
      const own = this.outlines.get(m);
      const keep = this.keeps.get(m);
      const g = m.geometry;
      const pos = g.getAttribute('position');
      const nor = g.getAttribute('normal');
      nm.getNormalMatrix(m.matrixWorld);
      const flags = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (nor) {
          nrm.fromBufferAttribute(nor, i).applyMatrix3(nm);
          toEye.copy(this.eye.eye).sub(p);
          if (nrm.dot(toEye) < 0) {
            flags[i] = 1; // faces away: never painted from here anyway, keeps silhouettes painted
            continue;
          }
        }
        const [u, v, cz] = this.eye.project(p.x, p.y, p.z);
        if (cz <= 0.05 || u < 0 || u > 1 || v < 0 || v > 1) {
          flags[i] = 1;
          continue;
        }
        const x = Math.min(this.W - 1, Math.floor(u * this.W));
        const y = Math.min(this.H - 1, Math.floor(v * this.H));
        const zb = this.buf[y * this.W + x];
        flags[i] = cz <= zb * 1.012 + 0.025 ? 1 : 0;
        if (flags[i] && own && !inside(own, u, v)) flags[i] = 0;
        if (flags[i] && keep && !keep(u, v)) flags[i] = 0;
      }
      g.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
    }
  }
}

/* ------------------------------------------------------------------ small maths */

export function hash(x: number, y = 0, z = 0): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

export function vnoise(x: number, y: number, z = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(ix + dx, iy + dy, iz + dz);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), sx), l(c(0, 1, 0), c(1, 1, 0), sx), sy),
    l(l(c(0, 0, 1), c(1, 0, 1), sx), l(c(0, 1, 1), c(1, 1, 1), sx), sy),
    sz,
  );
}

export function fbm(x: number, y: number, z = 0): number {
  return vnoise(x, y, z) * 0.55 + vnoise(x * 2.1 + 3.1, y * 2.1 + 1.7, z * 2.1) * 0.3 + vnoise(x * 4.3 + 7.7, y * 4.3 + 2.9, z * 4.3) * 0.15;
}

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function col(hex: string): THREE.Color {
  return new THREE.Color(hex);
}

/** distance from (x, z) to a polyline */
export function lineDistance(pts: ReadonlyArray<[number, number]>, x: number, z: number): { d: number; t: number } {
  let best = Infinity;
  let bt = 0;
  let acc = 0;
  let total = 0;
  for (let i = 0; i + 1 < pts.length; i++) total += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    const len = Math.sqrt(l2);
    const t = l2 > 0 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
    const d = Math.hypot(ax + ex * t - x, az + ez * t - z);
    if (d < best) {
      best = d;
      bt = (acc + t * len) / Math.max(1e-6, total);
    }
    acc += len;
  }
  return { d: best, t: bt };
}

/** linear interpolation through (key, value) pairs sorted by key */
export function along(pts: ReadonlyArray<[number, number]>, k: number): number {
  if (k <= pts[0][0]) return pts[0][1];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, av] = pts[i];
    const [b, bv] = pts[i + 1];
    if (k <= b) return av + ((k - a) / Math.max(1e-9, b - a)) * (bv - av);
  }
  return pts[pts.length - 1][1];
}

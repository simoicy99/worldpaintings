import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { dilate, fillPolygon, inpaint } from '../../atelier/raster';
import type { UV } from './traces';

export type V3 = [number, number, number];
/** maps the painter's image point of a surface point to the source point it is painted with */
export type Mapping = (u: number, v: number) => [number, number];

const tri = (q: number) => 1 - Math.abs(1 - (((q % 2) + 2) % 2));

/** Identity inside [lo, hi], mirrored back and forth outside it. */
export function fold(x: number, lo: number, hi: number): number {
  if (x >= lo && x <= hi) return x;
  return lo + (hi - lo) * tri((x - lo) / (hi - lo));
}

/**
 * The canvas exactly inside the frame; past its left and right edges the paint
 * continues mirrored from the named strips, above and below from the named rows.
 */
export function frameMap(left: [number, number], right: [number, number], rows: [number, number] = [0, 1]): Mapping {
  return (u, v) => [
    u < 0 ? fold(u, left[0], left[1]) : u > 1 ? fold(u, right[0], right[1]) : u,
    v < 0 || v > 1 ? fold(v, rows[0], rows[1]) : v,
  ];
}

/** Mirrored into one window everywhere (a material swatch of the canvas). */
export function swatch(u0: number, u1: number, v0: number, v1: number): Mapping {
  return (u, v) => [fold(u, u0, u1), fold(v, v0, v1)];
}

/**
 * Surfaces painted with Seurat's own canvas as the painter saw them: every
 * vertex takes the image point it projects to (so from the painter's eye the
 * surface is the painting), mapped through a fold for parts outside the frame.
 * Vertex colours darken sides and undersides. Unlit: the paint holds the
 * gaslight already.
 */
export class Paint {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private readonly tmp = new THREE.Vector3();

  constructor(private readonly a: AtelierContext) {}

  private vert(p: THREE.Vector3, map: Mapping, shade: number): number {
    const q = this.a.project(p) ?? { u: 0.5, v: 0.5 };
    const [u, v] = map(q.u, q.v);
    this.pos.push(p.x, p.y, p.z);
    this.uv.push(u, 1 - v);
    this.col.push(shade, shade, shade);
    return this.pos.length / 3 - 1;
  }

  /** Rectangle from corner `o` along `ex`, `ey`, subdivided so folds stay crisp. */
  quad(o: V3, ex: V3, ey: V3, map: Mapping, shade = 1, cell = 0.1): this {
    const w = Math.hypot(...ex);
    const h = Math.hypot(...ey);
    if (w < 1e-5 || h < 1e-5) return this;
    const nx = Math.max(1, Math.ceil(w / cell));
    const ny = Math.max(1, Math.ceil(h / cell));
    const base = this.pos.length / 3;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const s = i / nx;
        const t = j / ny;
        this.tmp.set(o[0] + ex[0] * s + ey[0] * t, o[1] + ex[1] * s + ey[1] * t, o[2] + ex[2] * s + ey[2] * t);
        this.vert(this.tmp, map, shade);
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = base + j * (nx + 1) + i;
        this.idx.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1);
      }
    }
    return this;
  }

  /** Axis-aligned box; the face toward +Z (the painter) is `front`. */
  box(min: V3, max: V3, map: Mapping, shade: { front?: number; side?: number; top?: number; bottom?: number; back?: number } = {}): this {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const s = { front: 1, side: 0.66, top: 0.8, bottom: 0.45, back: 0.5, ...shade };
    this.quad([x0, y0, z1], [dx, 0, 0], [0, dy, 0], map, s.front);
    this.quad([x0, y0, z0], [dx, 0, 0], [0, dy, 0], map, s.back);
    this.quad([x0, y1, z0], [dx, 0, 0], [0, 0, dz], map, s.top);
    this.quad([x0, y0, z0], [dx, 0, 0], [0, 0, dz], map, s.bottom);
    this.quad([x0, y0, z0], [0, 0, dz], [0, dy, 0], map, s.side);
    this.quad([x1, y0, z0], [0, 0, dz], [0, dy, 0], map, s.side);
    return this;
  }

  /** Any geometry (world coordinates), painted through the painter's camera. */
  geometry(g: THREE.BufferGeometry, map: Mapping, shade: number | ((n: THREE.Vector3) => number) = 1): this {
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const base = this.pos.length / 3;
    const nv = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      this.tmp.set(p.getX(i), p.getY(i), p.getZ(i));
      let s = typeof shade === 'number' ? shade : 1;
      if (typeof shade === 'function' && n) s = shade(nv.set(n.getX(i), n.getY(i), n.getZ(i)));
      this.vert(this.tmp, map, s);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
    return this;
  }

  mesh(name: string, parent: THREE.Object3D, texture: THREE.Texture): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture, vertexColors: true, side: THREE.DoubleSide, toneMapped: false }));
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = false;
    parent.add(m);
    return m;
  }
}

/** Light-dependent shade for curved painted parts (normal toward the gas jets above the stage). */
export function gasShade(n: THREE.Vector3): number {
  return 0.62 + 0.38 * Math.max(0, 0.55 * n.z + 0.6 * n.y + 0.2);
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * The booth's own paint with the figures, tree and globes taken out: filled
 * from around each hole and re-stippled with dots borrowed from nearby canvas,
 * so the wall behind a figure is still pointillist when you walk past. Pixels
 * between a traced edge and the safety margin keep the original, so nothing
 * changes around a figure from the painter's eye.
 */
export function cleanedCanvas(a: AtelierContext, holes: ReadonlyArray<ReadonlyArray<UV>>, horizon: number): THREE.Texture {
  const img = a.original.image as HTMLImageElement;
  const W = a.size.width;
  const H = a.size.height;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('circus-sideshow: 2D canvas unavailable');
  g.drawImage(img, 0, 0, W, H);
  const image = g.getImageData(0, 0, W, H);
  const data = image.data;
  const orig = data.slice();
  const inner = new Uint8Array(W * H);
  for (const o of holes) fillPolygon(inner, W, H, o, 1);
  const mask = inner.slice();
  dilate(mask, W, H, 5);
  inpaint(data, W, H, mask, Math.round(horizon * H));
  const rand = rng(1888);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      if (!mask[k]) continue;
      const i = k * 4;
      if (!inner[k]) {
        data[i] = orig[i];
        data[i + 1] = orig[i + 1];
        data[i + 2] = orig[i + 2];
        continue;
      }
      for (let t = 0; t < 10; t++) {
        const r = 8 + rand() * 46;
        const ang = rand() * Math.PI * 2;
        const sx = Math.round(x + Math.cos(ang) * r);
        const sy = Math.round(y + Math.sin(ang) * r * 0.6);
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
        const j = sy * W + sx;
        if (mask[j]) continue;
        const jj = j * 4;
        data[i] = data[i] * 0.45 + orig[jj] * 0.55;
        data[i + 1] = data[i + 1] * 0.45 + orig[jj + 1] * 0.55;
        data[i + 2] = data[i + 2] * 0.45 + orig[jj + 2] * 0.55;
        break;
      }
    }
  }
  g.putImageData(image, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  return t;
}

/** Soft additive halo for gas flames and globes seen off the canvas. */
export function haloTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,214,150,0.85)');
    r.addColorStop(0.25, 'rgba(255,170,90,0.35)');
    r.addColorStop(1, 'rgba(255,140,60,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Tapered tube through world points (closed rings, no caps). */
export function tube(points: V3[], radii: number[], radial = 8, perSegment = 4): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const n = Math.max(2, (points.length - 1) * perSegment);
  const pos: number[] = [];
  const idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3(1, 0, 0);
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const bin = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    curve.getPointAt(s, p);
    curve.getTangentAt(s, t);
    nrm.crossVectors(t, Math.abs(t.y) > 0.9 ? side : up).normalize();
    bin.crossVectors(t, nrm).normalize();
    const f = s * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(f));
    const r = radii[k] + (radii[k + 1] - radii[k]) * (f - k);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const c = Math.cos(a) * r;
      const d = Math.sin(a) * r;
      pos.push(p.x + nrm.x * c + bin.x * d, p.y + nrm.y * c + bin.y * d, p.z + nrm.z * c + bin.z * d);
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      idx.push(a, b, a + radial, b, b + radial, a + radial);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

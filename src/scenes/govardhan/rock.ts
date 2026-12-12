import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';

/**
 * Scalloped "cloud rock" in the Mughal manner: rounded tiers, each with a pale
 * rim, finely striated flanks and a darker groove where it tucks under the next,
 * in rose, sage, slate, lilac and ochre. Each lobe is a displaced ellipsoid
 * with its own vertex paint. Lobes are merged into one mesh per mass.
 */

export type V3 = [number, number, number];

/** sRGB palette read from the folio and the three studies */
export const ROCK = {
  rose: '#cf9c92',
  pink: '#dcaca2',
  deepRose: '#b27a70',
  mauve: '#ae8f9e',
  lilac: '#c2a8bc',
  sage: '#a9bb92',
  paleGreen: '#c2cfa2',
  slate: '#8fa0b2',
  grey: '#aaa39a',
  ochre: '#cfa978',
  stone: '#aca49b',
};

export const FACE_PALETTE = [ROCK.rose, ROCK.pink, ROCK.sage, ROCK.slate, ROCK.mauve, ROCK.deepRose, ROCK.paleGreen, ROCK.grey];
export const UNDER_PALETTE = [ROCK.rose, ROCK.sage, ROCK.slate, ROCK.pink, ROCK.lilac, ROCK.deepRose, ROCK.paleGreen];
export const GROUND_PALETTE = [ROCK.stone, ROCK.mauve, ROCK.grey, ROCK.rose, ROCK.slate];

export interface Lobe {
  c: V3;
  r: V3;
  /** rotation about Y (radians) */
  yaw?: number;
  /** forward tilt about the lobe's own X (radians) */
  tilt?: number;
  color: string;
  /** how much of the underside is flattened into a shelf (0 round .. 1 flat) */
  shelf?: number;
  /** icosphere subdivision (defaults by size: fine for lobes seen close) */
  detail?: number;
}

/** Deterministic PRNG. */
export function rand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tmpC = new THREE.Color();

/**
 * The tiers' brushwork as a greyscale map, one tier per texture row: a pale lip, the
 * body hatched with fine fur-like striations running down the tier, and a dark groove
 * where it tucks under the next. Drawn once, shared (it is tiny and lives with the module).
 */
let STRIATION: THREE.CanvasTexture | null = null;
export function striation(): THREE.CanvasTexture | null {
  if (STRIATION || typeof document === 'undefined') return STRIATION;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  if (!g) return null;
  const r = rand(2024);
  for (let y = 0; y < S; y++) {
    const f = 1 - y / S; // 1 at the lip (top row), 0 at the groove
    const lip = f > 0.82 ? 0.88 + 0.12 * Math.sin(((f - 0.82) / 0.18) * Math.PI) : 0;
    const groove = f < 0.16 ? 1 - f / 0.16 : 0;
    const v = Math.max(lip, 0.8) * (1 - 0.5 * groove * groove);
    const k = Math.round(255 * v);
    g.fillStyle = `rgb(${k},${k},${k})`;
    g.fillRect(0, y, S, 1);
  }
  // fine striations: slightly curving strokes from under the lip down into the groove
  g.lineWidth = 1;
  for (let i = 0; i < 520; i++) {
    const x = r() * S;
    const y0 = S * (0.08 + r() * 0.18);
    const y1 = S * (0.7 + r() * 0.28);
    const bend = (r() - 0.5) * 10;
    const k = Math.round(255 * (0.48 + r() * 0.24));
    g.strokeStyle = `rgba(${k},${k - 4},${k - 8},${0.35 + r() * 0.35})`;
    g.beginPath();
    g.moveTo(x, y0);
    g.quadraticCurveTo(x + bend, (y0 + y1) / 2, x + bend * 0.4, y1);
    g.stroke();
    // repeat across the seam so the map tiles
    if (x < 12 || x > S - 12) {
      const dx = x < 12 ? S : -S;
      g.beginPath();
      g.moveTo(x + dx, y0);
      g.quadraticCurveTo(x + dx + bend, (y0 + y1) / 2, x + dx + bend * 0.4, y1);
      g.stroke();
    }
  }
  // the lip's highlight line
  g.fillStyle = 'rgba(255,250,244,0.55)';
  g.fillRect(0, Math.round(S * 0.04), S, 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  t.needsUpdate = true;
  STRIATION = t;
  return t;
}

/** unit icospheres (indexed, no poles) shared by every lobe, by detail */
const ICO = new Map<number, THREE.BufferGeometry>();
function icosphere(detail: number): THREE.BufferGeometry {
  let g = ICO.get(detail);
  if (!g) {
    const raw = new THREE.IcosahedronGeometry(1, detail);
    raw.deleteAttribute('normal');
    raw.deleteAttribute('uv');
    g = mergeVertices(raw, 1e-5);
    raw.dispose();
    ICO.set(detail, g);
  }
  return g;
}

/** One scalloped lobe as an indexed geometry with vertex colours. */
export function lobeGeometry(l: Lobe, seed: number): THREE.BufferGeometry {
  const rnd = rand(seed);
  const size = Math.max(l.r[0], l.r[1], l.r[2]);
  const g = icosphere(l.detail ?? (size > 1.2 ? 3 : 2)).clone();
  const tiers = 2 + Math.floor(rnd() * 2) + Math.round(size * 1.1);
  const ph = rnd() * 6.28;
  const sc = 3 + Math.floor(rnd() * 4);
  const shelf = l.shelf ?? 0.45;
  const base = new THREE.Color(l.color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  base.setHSL(hsl.h + (rnd() - 0.5) * 0.03, Math.min(1, hsl.s * (0.95 + rnd() * 0.3)), hsl.l * (0.95 + rnd() * 0.12));
  const rim = base.clone().lerp(new THREE.Color('#f4e7de'), 0.45);
  const groove = base.clone().multiplyScalar(0.55);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const ua = rnd() * Math.PI;
  const ux = Math.cos(ua);
  const uz = Math.sin(ua);
  const ur = Math.max(1, Math.round((l.r[0] + l.r[2]) * 1.6));
  for (let i = 0; i < n; i++) {
    const sx = pos.getX(i);
    const sy = pos.getY(i);
    const sz = pos.getZ(i);
    const cr = Math.hypot(sx, sz);
    const th = Math.atan2(sz, sx);
    // tiers: rounded shelves stacked up the lobe, each bulging, their lines bending round it
    const raw = (sy * 0.5 + 0.5) * tiers + cr * (0.22 * Math.sin(th * 2 + ph) + 0.12 * Math.sin(th * 5 + ph * 2));
    // at both poles the tier lines would close in a tiny ring (a pale hexagon cap seen
    // off-axis): blend the tier coordinate to mid-tier there instead
    const capT = Math.max(0, Math.min(1, (Math.abs(sy) - 0.74) / 0.22));
    const cap = capT * capT * (3 - 2 * capT);
    const tier = raw * (1 - cap) + (sy > 0 ? tiers - 0.5 : 0.5) * cap;
    const f = tier - Math.floor(tier);
    const bulge = Math.sin(Math.PI * Math.pow(f, 0.65));
    // scalloped skirt: the lower edge swells out in a row of rounded lips
    const skirt = Math.max(0, -sy) * cr * 0.1 * (0.5 + 0.5 * Math.cos(th * sc + ph));
    const k = 0.86 + 0.16 * bulge + skirt + 0.03 * cr * Math.sin(th * 9 + sy * 7 + ph);
    let y = sy * k;
    if (y < 0) y *= 1 - shelf * 0.55;
    pos.setXYZ(i, sx * k * l.r[0], y * l.r[1], sz * k * l.r[2]);
    // paint: pale lip at the top of each tier, fine striation down its flank, dark groove under it
    tmpC.copy(base);
    if (f > 0.74) tmpC.lerp(rim, ((f - 0.74) / 0.26) * 0.6);
    else if (f < 0.2) tmpC.lerp(groove, (1 - f / 0.2) * 0.35);
    tmpC.multiplyScalar(1.16);
    col[i * 3] = tmpC.r;
    col[i * 3 + 1] = tmpC.g;
    col[i * 3 + 2] = tmpC.b;
    // map: across = a planar sweep (no pole), down = the tier coordinate (one map row per tier)
    uv[i * 2] = (sx * ux + sz * uz) * ur + 0.25 * sy;
    // both poles (the bottom one is seen from under the roof) settle mid-tier instead of a groove dot
    uv[i * 2 + 1] = tier;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...l.c),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(l.tilt ?? 0, l.yaw ?? 0, 0, 'YXZ')),
    new THREE.Vector3(1, 1, 1),
  );
  g.applyMatrix4(m);
  return g;
}

/* ------------------------------------------------------------------ keeping the opening exact */

export interface Cover {
  ring: Ring;
  /** forward depth of the painted plane */
  depth: number;
}

export function inRing(ring: Ring, u: number, v: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ui, vi] = ring[i];
    const [uj, vj] = ring[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) inside = !inside;
  }
  return inside;
}

/** distance (in u, v) from a point to a ring's outline */
function ringDistance(ring: Ring, u: number, v: number): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j];
    const [bx, by] = ring[i];
    const ex = bx - ax;
    const ey = by - ay;
    const l2 = ex * ex + ey * ey;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * ex + (v - ay) * ey) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - u, ay + ey * t - v));
  }
  return best;
}

const SAMPLES: THREE.Vector3[] = (() => {
  const s: THREE.Vector3[] = [];
  for (let i = 0; i < 7; i++) {
    const phi = -Math.PI / 2 + (Math.PI * i) / 6;
    const n = i === 0 || i === 6 ? 1 : 10;
    for (let j = 0; j < n; j++) {
      const th = (j / n) * Math.PI * 2 + i * 0.3;
      s.push(new THREE.Vector3(Math.cos(phi) * Math.cos(th), Math.sin(phi), Math.cos(phi) * Math.sin(th)));
    }
  }
  return s;
})();

/**
 * Whether the painter can see none of this lobe except where painted reliefs
 * stand in front of it: every sample of its (slightly grown) surface either
 * projects outside the frame or lies behind a cover that contains it.
 */
export function hidden(a: AtelierContext, l: Lobe, covers: Cover[], margin = 0.25): boolean {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(l.tilt ?? 0, l.yaw ?? 0, 0, 'YXZ'));
  const p = new THREE.Vector3();
  for (const s of SAMPLES) {
    p.set(s.x * l.r[0] * 1.14, s.y * l.r[1] * 1.14, s.z * l.r[2] * 1.14).applyQuaternion(q);
    p.x += l.c[0];
    p.y += l.c[1];
    p.z += l.c[2];
    if (seen(a, p, covers, margin)) return false;
  }
  return true;
}

/**
 * Whether the painter sees world point p: it projects inside the frame (with a hair of
 * slack) and no cover that contains it lies at least `margin` in front of it.
 */
export function seen(a: AtelierContext, p: THREE.Vector3, covers: Cover[], margin = 0.25): boolean {
  const uv = a.project(p);
  if (!uv) return false;
  if (uv.u < -0.004 || uv.u > 1.004 || uv.v < -0.004 || uv.v > 1.004) return false;
  let best = Infinity;
  for (const c of covers) {
    if (c.depth >= best) continue;
    const b = bounds(c.ring);
    if (uv.u < b[0] || uv.u > b[2] || uv.v < b[1] || uv.v > b[3]) continue;
    if (inRing(c.ring, uv.u, uv.v) && ringDistance(c.ring, uv.u, uv.v) > 0.004) best = c.depth;
  }
  return !(best < Infinity) || -p.z < best + margin;
}

const BOUNDS = new WeakMap<Ring, [number, number, number, number]>();
function bounds(r: Ring): [number, number, number, number] {
  let b = BOUNDS.get(r);
  if (!b) {
    b = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [u, v] of r) {
      b[0] = Math.min(b[0], u);
      b[1] = Math.min(b[1], v);
      b[2] = Math.max(b[2], u);
      b[3] = Math.max(b[3], v);
    }
    BOUNDS.set(r, b);
  }
  return b;
}

/** every vertex of a built geometry is hidden from the painter */
function geometryHidden(a: AtelierContext, g: THREE.BufferGeometry, covers: Cover[], margin: number): boolean {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    if (seen(a, p, covers, margin)) return false;
  }
  return true;
}

/** Every mesh vertex under `root` (world space) is hidden from the painter. */
export function groupHidden(a: AtelierContext, root: THREE.Object3D, covers: Cover[], margin = 0.1, stride = 3): boolean {
  root.updateWorldMatrix(true, true);
  const p = new THREE.Vector3();
  let ok = true;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!ok || !m.isMesh || !m.geometry) return;
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += stride) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      if (seen(a, p, covers, margin)) {
        ok = false;
        return;
      }
    }
  });
  return ok;
}

/**
 * Shrinks a lobe (about its centre, then pushed back along the painter's ray)
 * until it is hidden; null if it never fits.
 */
export function fit(a: AtelierContext, l: Lobe, covers: Cover[], margin = 0.25): Lobe | null {
  let cur: Lobe = { ...l, r: [...l.r] as V3, c: [...l.c] as V3 };
  for (let i = 0; i < 7; i++) {
    if (hidden(a, cur, covers, margin)) return cur;
    const s = i < 4 ? 0.84 : 0.9;
    cur = { ...cur, r: [cur.r[0] * s, cur.r[1] * s, cur.r[2] * s] };
    if (i >= 4) {
      // further along the painter's ray
      const d = new THREE.Vector3(...cur.c).sub(a.eye).multiplyScalar(1.06).add(a.eye);
      cur.c = [d.x, d.y, d.z];
    }
  }
  return null;
}

/** Accumulates lobes into one merged, vertex-painted mesh. */
export class Mass {
  private geos: THREE.BufferGeometry[] = [];
  private seed: number;
  dropped = 0;
  kept = 0;
  readonly lobes: Lobe[] = [];
  /** if set: every lobe is raised until none of it lies below this elevation (radians) from the painter's eye */
  floor: number | null = null;

  constructor(
    readonly a: AtelierContext,
    readonly name: string,
    seed: number,
    readonly covers: Cover[] | null = null,
    readonly margin = 0.25,
    readonly detail?: number,
  ) {
    this.seed = seed;
  }

  add(l: Lobe): Lobe | null {
    let ok = this.covers ? fit(this.a, l, this.covers, this.margin) : l;
    // (the seed advances only for kept lobes, as before, so existing masses keep their paint)
    const seed = this.seed * 7919 + 13;
    const make = (x: Lobe) => lobeGeometry(this.detail !== undefined && x.detail === undefined ? { ...x, detail: this.detail } : x, seed);
    let geo = ok ? make(ok) : null;
    // the sampled test is coarse: the built lobe (with its bulging tiers) must also be hidden, vertex by vertex
    for (let i = 0; ok && geo && this.covers && !geometryHidden(this.a, geo, this.covers, this.margin); i++) {
      geo.dispose();
      geo = null;
      if (i >= 4) {
        ok = null;
        break;
      }
      const d = new THREE.Vector3(...ok.c).sub(this.a.eye).multiplyScalar(i >= 2 ? 1.04 : 1).add(this.a.eye);
      ok = { ...ok, c: [d.x, d.y, d.z], r: [ok.r[0] * 0.86, ok.r[1] * 0.86, ok.r[2] * 0.86] };
      geo = make(ok);
    }
    if (!ok || !geo) {
      this.dropped++;
      return null;
    }
    if (this.floor !== null) {
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      const t = Math.tan(this.floor);
      const ey = this.a.eye.y;
      let dy = 0;
      for (let i = 0; i < pos.count; i++) dy = Math.max(dy, ey + t * Math.hypot(pos.getX(i), pos.getZ(i)) - pos.getY(i));
      if (dy > 0) {
        geo.translate(0, dy, 0);
        ok = { ...ok, c: [ok.c[0], ok.c[1] + dy, ok.c[2]] };
        // (raised, it must still be out of the painter's sight)
        if (this.covers && !geometryHidden(this.a, geo, this.covers, this.margin)) {
          geo.dispose();
          this.dropped++;
          return null;
        }
      }
    }
    this.seed++;
    this.kept++;
    this.lobes.push(ok);
    this.geos.push(geo);
    return ok;
  }

  build(parent: THREE.Object3D, cast = true): THREE.Mesh | null {
    if (!this.geos.length) return null;
    const g = mergeGeometries(this.geos, false);
    for (const x of this.geos) x.dispose();
    this.geos = [];
    if (!g) return null;
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = rockMaterial();
    const mesh = new THREE.Mesh(g, m);
    mesh.name = this.name;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
}

/**
 * The lobes' material: vertex pigment over the striation map, carrying a share of its own
 * colour as body light, as opaque pigment does in the folio (no lobe sinks into shadow, and
 * the masses read in the same key as the painted vault). Own program key: the atelier kit
 * program is shared by every world and must not be patched.
 */
let ROCK_MAT: THREE.MeshStandardMaterial | null = null;
export function rockMaterial(): THREE.MeshStandardMaterial {
  if (ROCK_MAT) return ROCK_MAT;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.95, metalness: 0 });
  m.map = striation();
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.2;',
    );
  };
  m.customProgramCacheKey = () => 'govardhan-rock';
  ROCK_MAT = m;
  return m;
}

/** Picks from a palette with a deterministic stream. */
export function pick<T>(r: () => number, list: T[]): T {
  return list[Math.floor(r() * list.length) % list.length];
}

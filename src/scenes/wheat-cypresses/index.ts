import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { buildFar } from './far';
import * as T from './traces';

/**
 * Vincent van Gogh, Wheat Field with Cypresses (1889).
 *
 * Wheat ahead (-Z) rising half a metre to the tree line, olive orchard to the
 * left, cart track and limestone wall to the right, stubble and a walled
 * terrace behind. Camera chosen from the painting: 50° vertical field, level
 * horizon at v = 0.69, standing eye 1.6 m. Depths are forward metres.
 */

type V3 = [number, number, number];
type P2 = [number, number];

const DEG = Math.PI / 180;
const FOV = 50;
const HORIZON = 0.69;
const PITCH = Math.atan((2 * HORIZON - 1) * Math.tan((FOV * DEG) / 2)) / DEG;

/* ------------------------------------------------------------------ terrain */

const TERRACE = 1.25;
const STEP_X = 2.3;
const STEP_Z0 = 8.3;
const STEP_Z1 = 11.3;
const WALL_Z = 9.75;
const TERRACE_END = 6.0;
const TERRACE_WEST = -16;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function height(x: number, z: number): number {
  if (z < 0) return 0.5 * smooth(4, 20, -z);
  if (z < 8) return 0;
  // terrace behind its retaining wall, with a stair ramp cut through at STEP_X
  // the rise sits a metre behind the wall face, under the stone-edged deck, so the wall hides it;
  // west of the wall's end the terrace runs out as a grassy bank
  const w = smooth(TERRACE_WEST - 2.5, TERRACE_WEST, x);
  const z0 = 8.2 + (WALL_Z + 1.0 - 8.2) * w;
  const z1 = 11.6 + (WALL_Z + 1.2 - 11.6) * w;
  const terrace = TERRACE * smooth(z0, z1, z) * (1 - smooth(TERRACE_END - 1.1, TERRACE_END - 0.9, x));
  const ramp = TERRACE * clamp01((z - STEP_Z0) / (STEP_Z1 - STEP_Z0));
  const k = 1 - smooth(0.75, 0.95, Math.abs(x - STEP_X));
  return terrace + (ramp - terrace) * k;
}

/* ------------------------------------------------------------------ helpers */

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const hash = (x: number, y: number) => {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi) + (hash(xi + 1, yi) - hash(xi, yi)) * sx;
  const b = hash(xi, yi + 1) + (hash(xi + 1, yi + 1) - hash(xi, yi + 1)) * sx;
  return a + (b - a) * sy;
}

function distToPolyline(pts: P2[], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? clamp01(((x - ax) * ex + (z - az) * ez) / l2) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return best;
}

/** z of a polyline that runs left to right, at x (clamped at the ends). */
function alongX(pts: P2[], x: number): number {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    if (x <= bx) return az + ((x - ax) / Math.max(1e-6, bx - ax)) * (bz - az);
  }
  return pts[pts.length - 1][1];
}

/** Left and right crossing of a traced ring on image row v. */
function scan(ring: T.Ring, v: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [u0, v0] = ring[j];
    const [u1, v1] = ring[i];
    if ((v0 <= v && v1 > v) || (v1 <= v && v0 > v)) {
      const u = u0 + ((v - v0) / (v1 - v0)) * (u1 - u0);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  return hi > lo ? [lo, hi] : null;
}

/**
 * Registers a traced outline with the kit (cleaned out of the distant paint and
 * ranked for occlusion) and returns its painter-projected material for
 * hand-built geometry; the kit's own thin slab is hidden.
 */
function paintOf(a: AtelierContext, name: string, outline: T.Ring, depth: number, color: string): THREE.MeshStandardMaterial {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  const found: THREE.MeshStandardMaterial[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat) found.push(mat as THREE.MeshStandardMaterial);
  });
  return found[0] ?? a.material(color);
}

/** Samples the original at (u, v) as a linear colour. */
function makeSampler(a: AtelierContext): (u: number, v: number, out: THREE.Color) => THREE.Color {
  const w = 480;
  const h = Math.max(1, Math.round(w / a.size.aspect));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  let data: Uint8ClampedArray | null = null;
  if (g) {
    g.drawImage(a.original.image as CanvasImageSource, 0, 0, w, h);
    data = g.getImageData(0, 0, w, h).data;
  }
  return (u, v, out) => {
    if (!data) return out.set('#c9a236');
    const x = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))));
    const y = Math.min(h - 1, Math.max(0, Math.round(v * (h - 1))));
    const i = (y * w + x) * 4;
    return out.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace);
  };
}

/** Tuft of crossed blades of unit height, leaning with the wind toward +X. */
function tuftGeometry(blades: number, spread: number, width: number, lean: number, seed: number): THREE.BufferGeometry {
  const R = seeded(seed);
  const hs = [0, 0.42, 0.76, 1];
  const ws = [0.5, 0.45, 0.8, 0.12];
  const shade = [0.66, 0.86, 1.04, 1.14];
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const ang = R() * Math.PI * 2;
    const rad = spread * Math.sqrt(R());
    const bx = Math.cos(ang) * rad;
    const bz = Math.sin(ang) * rad;
    const yaw = R() * Math.PI;
    const wx = Math.cos(yaw) * width;
    const wz = Math.sin(yaw) * width;
    const lx = lean * (0.5 + R());
    const lz = lean * (R() - 0.5) * 0.8;
    const top = 0.78 + 0.22 * R();
    const base = pos.length / 3;
    for (let k = 0; k < hs.length; k++) {
      const hh = hs[k] * top;
      const cx = bx + lx * hh * hh;
      const cz = bz + lz * hh * hh;
      pos.push(cx - wx * ws[k], hh, cz - wz * ws[k], cx + wx * ws[k], hh, cz + wz * ws[k]);
      const s = shade[k] * (0.9 + 0.2 * R());
      col.push(s, s, s, s, s, s);
      nor.push(0, 1, 0, 0, 1, 0);
    }
    // both windings, so each side is lit by the same upward normal
    for (let k = 0; k + 1 < hs.length; k++) {
      const p = base + k * 2;
      idx.push(p, p + 1, p + 2, p + 1, p + 3, p + 2, p, p + 2, p + 1, p + 1, p + 2, p + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

interface Tuft {
  x: number;
  y: number;
  z: number;
  h: number;
  w: number;
  yaw: number;
  color: THREE.Color;
}

function instanceTufts(a: AtelierContext, name: string, geo: THREE.BufferGeometry, tufts: Tuft[], parent: THREE.Object3D): void {
  if (!tufts.length) return;
  const mat = a.material('#ffffff');
  mat.vertexColors = true;
  const mesh = new THREE.InstancedMesh(geo, mat, tufts.length);
  mesh.name = name;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  tufts.forEach((t, i) => {
    q.setFromAxisAngle(up, t.yaw);
    m.compose(p.set(t.x, t.y, t.z), q, s.set(t.w, t.h, t.w));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, t.color);
  });
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

/** Draped ground ribbon with soft edges, owned by `parent`. */
function ribbon(a: AtelierContext, name: string, pts: P2[], width: number, color: string, parent: THREE.Object3D): void {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const len = curve.getLength();
  const steps = Math.max(2, Math.ceil(len / 0.3));
  const across = [-1, -0.6, 0, 0.6, 1];
  const alpha = [0, 1, 1, 1, 0];
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    curve.getPointAt(s, p);
    curve.getTangentAt(s, t);
    const nl = Math.hypot(t.x, t.z) || 1;
    for (let k = 0; k < across.length; k++) {
      const wob = 1 + 0.14 * Math.sin(s * len * 1.9 + k * 2.1);
      const off = (across[k] * width * 0.5 * wob) / nl;
      const x = p.x - t.z * off;
      const z = p.z + t.x * off;
      pos.push(x, a.ground(x, z) + 0.03, z);
      const v = 0.88 + 0.12 * Math.sin(x * 3.1 + z * 2.3);
      col.push(v, v, v, alpha[k]);
    }
  }
  const n = across.length;
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k + 1 < n; k++) {
      const q = i * n + k;
      idx.push(q, q + 1, q + n, q + 1, q + n + 1, q + n);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = a.material(color);
  m.vertexColors = true;
  m.transparent = true;
  m.depthWrite = false;
  m.side = THREE.DoubleSide;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  parent.add(mesh);
}

/** Chain of tapered limbs through the points, with a knuckle at every joint. */
function chain(a: AtelierContext, name: string, pts: V3[], r0: number, r1: number, color: string, parent: THREE.Object3D): void {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const ra = r0 + ((r1 - r0) * i) / n;
    const rb = r0 + ((r1 - r0) * (i + 1)) / n;
    a.limb(`${name}:${i}`, pts[i], pts[i + 1], ra, rb, color, parent);
    if (i > 0) a.ellipsoid(`${name}:knot${i}`, pts[i], [ra * 1.08, ra * 1.08, ra * 1.08], color, parent);
  }
}

/* ------------------------------------------------------------------ foliage */

/**
 * Leaf masses as one merged, vertex-coloured mesh: lumpy blobs whose colour
 * swirls in bands like loaded brush strokes, with wind-blown sprays standing
 * out of them.
 */
class Leafage {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];
  private readonly c = new THREE.Color();

  blob(centre: V3, radii: V3, palette: THREE.Color[], seed: number, sprays = 9): void {
    const R = seeded(seed * 977 + 13);
    const so = R() * 60;
    const rows = 8;
    const seg = 12;
    const base = this.pos.length / 3;
    for (let i = 0; i <= rows; i++) {
      const phi = (i / rows) * Math.PI;
      for (let j = 0; j < seg; j++) {
        const th = (j / seg) * Math.PI * 2;
        const x = Math.sin(phi) * Math.cos(th);
        const y = Math.cos(phi);
        const z = Math.sin(phi) * Math.sin(th);
        const lump = 0.66 + 0.68 * vnoise(x * 2.6 + so, y * 2.9 + z * 2.6 + so);
        this.pos.push(centre[0] + x * radii[0] * lump, centre[1] + y * radii[1] * lump, centre[2] + z * radii[2] * lump);
        const band = vnoise(x * 3.2 + y * 2.6 + so, z * 3.2 - y * 2.2 + so * 0.7);
        this.c.copy(palette[Math.min(palette.length - 1, Math.floor(band * palette.length))]);
        this.c.multiplyScalar((0.78 + 0.36 * vnoise(x * 7 + so, z * 7 + y * 5)) * (y < -0.2 ? 0.66 : 1));
        this.col.push(this.c.r, this.c.g, this.c.b);
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < seg; j++) {
        const p = base + i * seg + j;
        const q = base + i * seg + ((j + 1) % seg);
        this.idx.push(p, q, p + seg, q, q + seg, p + seg);
      }
    }
    for (let k = 0; k < sprays; k++) {
      const th = R() * Math.PI * 2;
      const up = 0.15 + R() * 0.8;
      const out = Math.sqrt(1 - up * up);
      const dir: V3 = [Math.cos(th) * out - 0.35, up, Math.sin(th) * out];
      const from: V3 = [centre[0] + Math.cos(th) * out * radii[0] * 0.7, centre[1] + up * radii[1] * 0.6, centre[2] + Math.sin(th) * out * radii[2] * 0.7];
      const len = (0.6 + R() * 0.7) * Math.max(radii[0], radii[1]);
      this.spray(from, [from[0] + dir[0] * len, from[1] + dir[1] * len, from[2] + dir[2] * len], 0.16 * Math.min(radii[0], radii[2]) * (0.7 + R() * 0.6), palette[Math.floor(R() * palette.length)], 0.8 + R() * 0.4);
    }
  }

  /** Curved leaf spray: a bent cone from `from` to `to`. */
  spray(from: V3, to: V3, radius: number, color: THREE.Color, tone = 1): void {
    const sides = 5;
    const rings = 3;
    const base = this.pos.length / 3;
    const ax = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const len = ax.length() || 1;
    const u = new THREE.Vector3(0, 1, 0).cross(ax).normalize();
    if (u.lengthSq() < 0.5) u.set(1, 0, 0);
    const w = ax.clone().cross(u).normalize();
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const r = radius * (1 - t) * (i === 0 ? 0.7 : 1);
      const bend = Math.sin(t * Math.PI) * len * 0.12;
      for (let j = 0; j < sides; j++) {
        const th = (j / sides) * Math.PI * 2;
        const cx = Math.cos(th) * r;
        const cy = Math.sin(th) * r + bend;
        this.pos.push(from[0] + ax.x * t + u.x * cx + w.x * cy, from[1] + ax.y * t + u.y * cx + w.y * cy, from[2] + ax.z * t + u.z * cx + w.z * cy);
        const sh = tone * (0.7 + 0.45 * t);
        this.col.push(color.r * sh, color.g * sh, color.b * sh);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < sides; j++) {
        const p = base + i * sides + j;
        const q = base + i * sides + ((j + 1) % sides);
        this.idx.push(p, p + sides, q, q, p + sides, q + sides);
      }
    }
  }

  mesh(a: AtelierContext, name: string, parent: THREE.Object3D, tint?: (p: THREE.Vector3, out: THREE.Color) => boolean): void {
    if (!this.idx.length) return;
    const indexed = new THREE.BufferGeometry();
    indexed.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    indexed.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    indexed.setIndex(this.idx);
    // one flat dab of colour per facet, like strokes of a loaded brush
    const g = indexed.toNonIndexed();
    indexed.dispose();
    const col = g.getAttribute('color') as THREE.BufferAttribute;
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    const mid = new THREE.Vector3();
    for (let i = 0; i < col.count; i += 3) {
      const k = i + ((i / 3) % 3);
      const j = 0.84 + 0.32 * hash(i * 0.37, i * 0.11);
      let r = col.getX(k) * j;
      let gg = col.getY(k) * j;
      let b = col.getZ(k) * j;
      if (tint) {
        mid.set(
          (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3,
          (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3,
          (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3,
        );
        if (tint(mid, this.c)) {
          r = this.c.r;
          gg = this.c.g;
          b = this.c.b;
        }
      }
      for (let v = 0; v < 3; v++) col.setXYZ(i + v, r, gg, b);
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = a.material('#ffffff');
    m.vertexColors = true;
    m.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
}

const LEAF_SILVER = ['#93a88c', '#7c9878', '#b4c2a4', '#5e8560', '#88a07a', '#cfd6bd', '#3f6b46'].map((c) => new THREE.Color(c));
const LEAF_DARK = ['#2f6a36', '#3a7440', '#1f4a2c', '#4f8a3c', '#16382a'].map((c) => new THREE.Color(c));

/* ------------------------------------------------------------------ cypress */

const CYPRESS_GREENS = ['#1f4a2c', '#2c5d31', '#16382a', '#3f7a34', '#12302d'];
const CYPRESS_STROKES = ['#0f2420', '#1f4a2c', '#17363c', '#2c5d31', '#11302a', '#3f7a34', '#1b3a4a', '#4f8a3c'].map((c) => new THREE.Color(c));

interface LoftOptions {
  /** stroke colours of the unpainted sides and back */
  strokes: THREE.Color[];
  /** cypress: foliage skirt to the knee, trunk, roots, walking block */
  tree?: boolean;
  /** cap on the front-to-back radius, rounded off toward top and bottom (leafy lobes) */
  maxRz?: number;
  /** depth of the lumps as a fraction of the radius */
  lump: number;
  /** lump frequency around / up the volume */
  freq: [number, number];
  /** sprays per metre of height, and their length scale */
  sprays: number;
  sprayLength: number;
  /** faceted shading, for leafy lobes */
  facets?: boolean;
}

type Sampler = (u: number, v: number, out: THREE.Color) => THREE.Color;

/**
 * Closed volume lofted from a traced contour: each image row of the contour
 * gives one ring, exactly as wide as painted when seen from the easel and
 * rounded in depth, with lumps, stroke-coloured sides and back, and sprays of
 * foliage standing off it. The half facing the painter carries the original.
 */
function loft(a: AtelierContext, name: string, ring: T.Ring, depth: number, seed: number, o: LoftOptions, sample: Sampler): THREE.Group {
  const group = a.group(name);
  const mat = paintOf(a, name, ring, depth, '#1f4a2c');
  mat.vertexColors = true;
  mat.color.set('#ffffff');
  mat.flatShading = !!o.facets;
  const R = seeded(seed);
  let vTop = Infinity;
  let vBot = -Infinity;
  let uTip = 0.5;
  for (const [u, v] of ring) {
    if (v < vTop) {
      vTop = v;
      uTip = u;
    }
    vBot = Math.max(vBot, v);
  }
  // the volume is turned to face the easel: `f` points from it to the painter. Every ring spans
  // the plane across that view between the two painter rays through the contour on its image row,
  // so the silhouette from the easel is the traced one however close or far to the side it stands.
  const N = o.tree ? 100 : 44;
  const vMid = (vTop + vBot) / 2;
  const midSpan = scan(ring, vMid) ?? [uTip, uTip];
  const centre = a.pixel((midSpan[0] + midSpan[1]) / 2, vMid, depth);
  const fl = Math.hypot(a.eye.x - centre.x, a.eye.z - centre.z) || 1;
  const f = { x: (a.eye.x - centre.x) / fl, z: (a.eye.z - centre.z) / fl };
  const onPlane = (u: number, v: number): THREE.Vector3 => {
    const p = a.pixel(u, v, depth);
    const dx = p.x - a.eye.x;
    const dz = p.z - a.eye.z;
    const k = ((centre.x - a.eye.x) * f.x + (centre.z - a.eye.z) * f.z) / (dx * f.x + dz * f.z);
    return p.sub(a.eye).multiplyScalar(k).add(a.eye);
  };
  interface Row {
    /** ring centre */
    m: THREE.Vector3;
    /** half span across the view, from the centre to the right-hand contour point */
    h: THREE.Vector3;
    rx: number;
    rz: number;
    /** image row and contour crossings this ring was taken from */
    v: number;
    u0: number;
    u1: number;
  }
  const rows: Row[] = [];
  for (let i = 0; i <= N; i++) {
    const v = vTop + ((vBot - vTop) * i) / N;
    const span = scan(ring, v) ?? [uTip - 0.0008, uTip + 0.0008];
    const pl = onPlane(span[0], v);
    const pr = onPlane(span[1], v);
    const h = pr.clone().sub(pl).multiplyScalar(0.5);
    if (h.length() < 0.03) h.setLength(0.03);
    rows.push({ m: pl.add(pr).multiplyScalar(0.5), h, rx: h.length(), rz: 0, v, u0: span[0], u1: span[1] });
  }
  const last = rows[N];
  const gy = a.ground(last.m.x, last.m.z);
  if (o.tree) {
    // foliage skirt below the traced foot, down to knee height
    [0.9, 0.66, 0.28].forEach((s, k) => {
      const m = last.m.clone();
      m.y += ((gy + 0.45 - last.m.y) * (k + 1)) / 3;
      rows.push({ m, h: last.h.clone().multiplyScalar(s), rx: last.rx * s, rz: 0, v: last.v, u0: last.u0, u1: last.u1 });
    });
  }
  for (let i = 0; i < rows.length; i++) {
    let s = 0;
    let c = 0;
    for (let k = -4; k <= 4; k++) {
      const row = rows[i + k];
      if (row) {
        s += row.rx;
        c++;
      }
    }
    rows[i].rz = Math.min(rows[i].rx * 1.25, (s / c) * 0.92);
    if (o.maxRz !== undefined) {
      const t = i / (rows.length - 1);
      rows[i].rz = Math.min(rows[i].rz, o.maxRz * Math.sqrt(Math.max(0.03, Math.sin(Math.PI * t))));
    }
  }
  const S = 38;
  const pos: number[] = [];
  const col: number[] = [];
  const paint: number[] = [];
  const idx: number[] = [];
  const so = R() * 40;
  const ns = o.strokes.length;
  const tint = new THREE.Color();
  const srgb = new THREE.Color();
  rows.forEach((row, i) => {
    const t = i / (rows.length - 1);
    for (let j = 0; j < S; j++) {
      const th = (j / S) * Math.PI * 2;
      const sn = Math.sin(th);
      const cs = Math.cos(th);
      const n = vnoise(cs * o.freq[0] + so, sn * o.freq[0] + t * o.freq[1] + so);
      const zd = 1 + o.lump * (n - 0.5);
      const toward = row.rz * (cs * zd - 0.1);
      pos.push(
        row.m.x + row.h.x * sn + f.x * toward,
        row.m.y + row.h.y * sn + (o.tree ? 0.24 : 0.07) * Math.sin(3 * th + t * 26 + so) * Math.abs(cs) * Math.min(1, row.rx),
        row.m.z + row.h.z * sn + f.z * toward,
      );
      // long strokes on the unpainted sides and back
      const band = vnoise(th * 4.5 + so + t * 9, t * (o.tree ? 34 : 12) + sn * 2 + so);
      const stroke = o.strokes[Math.min(ns - 1, Math.floor(band * ns))];
      // sides and back take the paint found at the same place across the contour, so the colours
      // of the painted face continue round the volume; sky seen through the contour is replaced by a stroke
      sample(row.u0 + (row.u1 - row.u0) * (0.5 + 0.47 * sn), row.v, tint);
      srgb.copy(tint).convertLinearToSRGB();
      const sky = (srgb.b > srgb.g * 0.97 && srgb.b > srgb.r) || (srgb.r > 0.72 && srgb.g > 0.72 && srgb.b > 0.6);
      if (sky) tint.copy(stroke).multiplyScalar(o.tree ? 1.6 : 1);
      else tint.lerp(stroke, o.tree ? 0.3 : 0.2);
      const c = (o.tree ? 1.0 : 1.15) + 0.5 * n;
      col.push(tint.r * c, tint.g * c, tint.b * c);
      paint.push(smooth(0.3, 0.72, cs));
    }
  });
  const dim = o.strokes[0];
  const tip = pos.length / 3;
  pos.push(rows[0].m.x, rows[0].m.y + 0.06, rows[0].m.z);
  col.push(dim.r, dim.g, dim.b);
  paint.push(1);
  const foot = tip + 1;
  const lastRow = rows[rows.length - 1];
  pos.push(lastRow.m.x, lastRow.m.y - 0.1, lastRow.m.z);
  col.push(dim.r * 0.5, dim.g * 0.5, dim.b * 0.5);
  paint.push(0);
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = 0; j < S; j++) {
      const p = i * S + j;
      const q = i * S + ((j + 1) % S);
      idx.push(p, p + S, q, q, p + S, q + S);
    }
  }
  const lb = (rows.length - 1) * S;
  for (let j = 0; j < S; j++) {
    const j1 = (j + 1) % S;
    idx.push(tip, j, j1, foot, lb + j1, lb + j);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // only surfaces that really face the easel carry the projected original; lumps turned away
  // from it keep their own sampled colour, so the paint never smears across a flank
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < paint.length; i++) {
    const facing = nor.getX(i) * f.x * 0.98 + nor.getZ(i) * f.z * 0.98 + nor.getY(i) * 0.12;
    paint[i] = Math.min(paint[i], o.tree ? smooth(0.14, 0.55, facing) : smooth(-0.05, 0.3, facing));
  }
  geo.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = `${name}:volume`;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  if (o.tree) {
    // trunk, visible under the skirt from close by
    const wide = rows[Math.round(N * 0.8)];
    const bx = last.m.x - f.x * 0.1;
    const bz = last.m.z - f.z * 0.1;
    a.limb(`${name}:trunk`, [bx, gy - 0.2, bz], [wide.m.x - f.x * 0.1, wide.m.y, wide.m.z - f.z * 0.1], 0.1 + last.rx * 0.14, 0.06, '#4a3b2e', group);
    a.limb(`${name}:root`, [bx, gy - 0.1, bz], [bx + 0.5, gy - 0.12, bz + 0.45], 0.12, 0.04, '#4a3b2e', group);
    a.limb(`${name}:root2`, [bx, gy - 0.1, bz], [bx - 0.45, gy - 0.12, bz - 0.4], 0.11, 0.04, '#4a3b2e', group);
    a.block(bx, bz, Math.max(0.35, last.rx * 0.75));
  }

  // sprays licking up the sides and the back, kept inside the painted silhouette
  const tall = rows[N].m.y - rows[0].m.y;
  const count = Math.round(Math.abs(tall) * o.sprays);
  const sprays = new Leafage();
  for (let k = 0; k < count; k++) {
    const i = 3 + Math.floor(R() * (N - 5));
    const row = rows[i];
    const side = R() < 0.5 ? -1 : 1;
    const th = side * (o.tree ? 75 + R() * 105 : 118 + R() * 62) * DEG;
    const sn = Math.sin(th);
    const cs = Math.cos(th);
    const len = (0.5 + R() * 0.9) * Math.min(1.6, 0.6 + row.rx) * o.sprayLength;
    const st = row.rz * (cs * 0.78 - 0.1);
    const start: V3 = [row.m.x + row.h.x * sn * 0.62 + f.x * st, row.m.y, row.m.z + row.h.z * sn * 0.62 + f.z * st];
    // the tip stays inside the ring it reaches, measured across the view
    const upRow = rows[Math.max(0, i - Math.round((len / Math.abs(tall)) * N))];
    const ua = Math.min(0.86, Math.max(-0.86, (sn * 0.62 * row.rx + sn * 0.3 * len) / upRow.rx));
    const et = st + cs * 0.42 * len;
    const end: V3 = [upRow.m.x + upRow.h.x * ua + f.x * et, row.m.y + len, upRow.m.z + upRow.h.z * ua + f.z * et];
    const r0 = Math.min(row.rx * 0.28, 0.1 + R() * 0.14);
    sprays.spray(start, end, r0, o.strokes[1 + (k % (ns - 1))], (o.tree ? 1.2 : 0.8) + R() * (o.tree ? 0.9 : 0.5));
  }
  sprays.mesh(a, `${name}:sprays`, group);
  return group;
}

const CYPRESS: LoftOptions = { strokes: CYPRESS_STROKES, tree: true, lump: 0.64, freq: [1.7, 11], sprays: 12, sprayLength: 1 };

/* ------------------------------------------------------------------ olives, sheaves, walls */

const BARK = '#4b4a55';
const BARK_LIGHT = '#6a6259';

/** Gnarled orchard olive, built limb by limb. */
function oliveTree(a: AtelierContext, name: string, x: number, z: number, h: number, seed: number): THREE.Group {
  const R = seeded(seed);
  const g = a.group(name);
  const leaves = new Leafage();
  const y0 = a.ground(x, z);
  const tw = () => (R() - 0.5) * 0.22 * h;
  const fork: V3 = [x + tw(), y0 + 0.4 * h, z + tw()];
  const mid1: V3 = [x + tw() * 0.8, y0 + 0.14 * h, z + tw() * 0.8];
  const mid2: V3 = [(mid1[0] + fork[0]) / 2 + tw() * 0.6, y0 + 0.28 * h, (mid1[2] + fork[2]) / 2 + tw() * 0.6];
  chain(a, `${name}:trunk`, [[x, y0 - 0.15, z], mid1, mid2, fork], 0.075 * h, 0.045 * h, BARK, g);
  a.limb(`${name}:buttress`, [x + 0.09 * h, y0 - 0.1, z + 0.04 * h], mid1, 0.05 * h, 0.03 * h, BARK_LIGHT, g);
  const boughs = 4 + Math.floor(R() * 2);
  for (let b = 0; b < boughs; b++) {
    const ang = (b / boughs) * Math.PI * 2 + R() * 0.8;
    const rad = (0.24 + R() * 0.14) * h;
    const end: V3 = [fork[0] + Math.cos(ang) * rad, y0 + (0.62 + R() * 0.2) * h, fork[2] + Math.sin(ang) * rad];
    const elbow: V3 = [
      fork[0] + Math.cos(ang) * rad * 0.5 + tw() * 0.4,
      (fork[1] + end[1]) / 2 - 0.04 * h,
      fork[2] + Math.sin(ang) * rad * 0.5 + tw() * 0.4,
    ];
    chain(a, `${name}:bough${b}`, [fork, elbow, end], 0.04 * h, 0.014 * h, b % 2 ? BARK : BARK_LIGHT, g);
    // twig fan at the bough end
    for (let c = 0; c < 3; c++) {
      const ta = ang + (c - 1) * 0.9;
      a.limb(`${name}:twig${b}-${c}`, end, [end[0] + Math.cos(ta) * 0.14 * h, end[1] + (0.08 + 0.05 * c) * h, end[2] + Math.sin(ta) * 0.14 * h], 0.014 * h, 0.006 * h, BARK, g);
    }
    for (let c = 0; c < 3; c++) {
      const o = c * 0.13 * h;
      const ca = ang + c * 1.3 + R();
      leaves.blob(
        [end[0] + Math.cos(ca) * o, end[1] + (c ? 0.07 * h * c : 0), end[2] + Math.sin(ca) * o],
        [(0.15 + R() * 0.07) * h, (0.1 + R() * 0.05) * h, (0.15 + R() * 0.07) * h],
        LEAF_SILVER,
        seed * 31 + b * 7 + c,
        11,
      );
    }
  }
  leaves.blob([fork[0], y0 + 0.86 * h, fork[2]], [0.2 * h, 0.12 * h, 0.19 * h], LEAF_SILVER, seed * 31 + 99, 10);
  leaves.mesh(a, `${name}:leaves`, g);
  a.block(x, z, 0.09 * h);
  return g;
}

/** Stook of bound wheat sheaves leaning together. */
function stook(a: AtelierContext, name: string, x: number, z: number, seed: number): void {
  const R = seeded(seed);
  const g = a.group(name);
  const y = a.ground(x, z);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + R() * 0.3;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    const top: V3 = [x + c * 0.08, y + 1.02 + R() * 0.1, z + s * 0.08];
    a.limb(`${name}:sheaf${i}`, [x + c * 0.44, y - 0.02, z + s * 0.44], top, 0.15, 0.07, i % 2 ? '#cfa93f' : '#c59b34', g);
    a.limb(`${name}:ears${i}`, top, [top[0] + c * 0.24, top[1] + 0.3, top[2] + s * 0.24], 0.08, 0.17, '#e2c463', g);
    a.ellipsoid(`${name}:band${i}`, [x + c * 0.2, y + 0.68, z + s * 0.2], [0.1, 0.028, 0.1], '#9a7a34', g);
  }
  a.block(x, z, 0.5);
}

interface Stone {
  p: V3;
  s: V3;
  yaw: number;
  tilt: number;
  color: THREE.Color;
}

const LIMESTONE = ['#d8d2c0', '#c9c2ad', '#e6e1d2', '#b5ae9c', '#a9a493', '#cfc6b0'];

/** Axis-aligned dry-stone wall laid stone by stone into `out`; returns nothing, blocks walking. */
function stoneWall(
  a: AtelierContext,
  out: Stone[],
  from: P2,
  to: P2,
  heightAt: (x: number, z: number) => number,
  thick: number,
  seed: number,
  block = true,
  baseAt: (x: number, z: number) => number = a.ground,
): void {
  const R = seeded(seed);
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const yaw = Math.atan2(-uz, ux);
  const course = 0.2;
  const hMax = Math.max(heightAt(from[0], from[1]), heightAt(to[0], to[1]), heightAt((from[0] + to[0]) / 2, (from[1] + to[1]) / 2));
  const courses = Math.ceil(hMax / course);
  const tone = new THREE.Color();
  for (let c = 0; c < courses; c++) {
    for (const w of [-1, 1]) {
      let s = -R() * 0.3;
      while (s < len) {
        const L = 0.26 + R() * 0.24;
        const m = Math.min(len, Math.max(0, s + L / 2));
        const x = from[0] + ux * m - uz * w * thick * 0.25;
        const z = from[1] + uz * m + ux * w * thick * 0.25;
        const yb = baseAt(x, z);
        const top = heightAt(x, z);
        if ((c + 0.5) * course < top + 0.06) {
          tone.set(LIMESTONE[Math.floor(R() * LIMESTONE.length)]).multiplyScalar(0.82 + R() * 0.3);
          out.push({
            p: [x - uz * (R() - 0.5) * 0.07, yb + (c + 0.5) * course, z + ux * (R() - 0.5) * 0.07],
            s: [L * 1.1, course * (1.0 + R() * 0.3), thick * (0.56 + R() * 0.12)],
            yaw: yaw + (R() - 0.5) * 0.12,
            tilt: (R() - 0.5) * 0.1,
            color: tone.clone(),
          });
        }
        s += L;
      }
    }
  }
  // coping stones set on edge
  for (let s = 0.05; s < len; s += 0.17 + R() * 0.1) {
    const x = from[0] + ux * s;
    const z = from[1] + uz * s;
    tone.set(LIMESTONE[Math.floor(R() * LIMESTONE.length)]).multiplyScalar(0.86 + R() * 0.28);
    out.push({
      p: [x, baseAt(x, z) + heightAt(x, z) + 0.06, z],
      s: [0.2 + R() * 0.08, 0.26 + R() * 0.1, thick * (0.86 + R() * 0.2)],
      yaw: yaw + (R() - 0.5) * 0.3,
      tilt: (R() - 0.5) * 0.5,
      color: tone.clone(),
    });
  }
  // dark hearting so no light shows between the stones
  const cx = (from[0] + to[0]) / 2;
  const cz = (from[1] + to[1]) / 2;
  const yb = Math.min(baseAt(from[0], from[1]), baseAt(to[0], to[1])) - 0.2;
  const hh = Math.max(baseAt(from[0], from[1]), baseAt(to[0], to[1])) - yb + hMax - 0.3;
  a.box('wall:hearting', [cx, yb + hh / 2, cz], [Math.abs(dx) + (dx ? 0 : thick * 0.5), hh, Math.abs(dz) + (dz ? 0 : thick * 0.5)], '#8e8878');
  if (block) a.rectBlock(Math.min(from[0], to[0]) - (dx ? 0 : thick / 2), Math.min(from[1], to[1]) - (dz ? 0 : thick / 2), Math.max(from[0], to[0]) + (dx ? 0 : thick / 2), Math.max(from[1], to[1]) + (dz ? 0 : thick / 2));
}

function stoneGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    n.copy(v).normalize().multiplyScalar(0.64);
    v.lerp(n, 0.46);
    const j = 0.09;
    v.x += (hash(v.y * 7.1, v.z * 5.3) - 0.5) * j;
    v.y += (hash(v.z * 6.7, v.x * 4.9) - 0.5) * j;
    v.z += (hash(v.x * 8.3, v.y * 3.7) - 0.5) * j;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ build */

const D = {
  tall: 22,
  short: 21.2,
  low: 20.5,
  bushGreen: 20.3,
  bushYellow: 20,
  mound: 21,
  scrub: 19.6,
  silver: 8.8,
  flank: 9.3,
  right: 9.9,
  crown: 9.9,
  shrubs: 27,
  roundTree: 36,
  ridge: 230,
};

function build(a: AtelierContext): void {
  const at = (u: number, v: number, d: number): V3 => {
    const p = a.pixel(u, v, d);
    return [p.x, p.y, p.z];
  };
  const onGround = (u: number, v: number, d: number, lift = 0): V3 => {
    const p = a.pixel(u, v, d);
    return [p.x, a.ground(p.x, p.z) + lift, p.z];
  };
  const sample = makeSampler(a);

  /* ---------------- ridge and middle distance ---------------- */

  const ridge = a.relief({ name: 'ridge', outline: T.RIDGE, depth: D.ridge, thickness: 50, color: '#6f8fc0', shape: 'rounded', base: false });
  a.mark('ridge', ridge, a.pixel(0.558333, 0.521706, D.ridge - 8));

  a.relief({ name: 'round-tree', outline: T.ROUND_TREE, depth: D.roundTree, thickness: 3, color: '#1f4a34', shape: 'foliage' });
  const shrubs = a.relief({ name: 'shrubs', outline: T.SHRUBS, depth: D.shrubs, thickness: 2.6, color: '#2f6a36', shape: 'foliage' });
  (
    [
      [0.6, 0.6], [0.625, 0.59], [0.645, 0.6], [0.665, 0.61], [0.685, 0.63], [0.61, 0.64], [0.7, 0.665], [0.64, 0.65],
    ] as P2[]
  ).forEach(([u, v], i) => {
    const d = D.shrubs + 0.9 + (i % 3) * 0.5;
    a.limb(`shrubs:spike${i}`, at(u + 0.004, v + 0.055, d), at(u - 0.007, v - 0.022, d + 0.3), 0.55, 0.03, CYPRESS_GREENS[(i + 1) % 4], shrubs);
  });

  /* ---------------- the cypress group ---------------- */

  const tall = loft(a, 'cypress-tall', T.CYPRESS_TALL, D.tall, 11, CYPRESS, sample);
  a.mark('cypress', tall, a.pixel(0.8625, 0.049505, D.tall));
  const shortCypress = loft(a, 'cypress-short', T.CYPRESS_SHORT, D.short, 23, CYPRESS, sample);
  a.mark('small-cypress', shortCypress, a.pixel(0.794048, 0.393755, D.short));
  loft(a, 'cypress-low', T.CYPRESS_LOW, D.low, 37, CYPRESS, sample);

  a.relief({ name: 'bush-green', outline: T.BUSH_GREEN, depth: D.bushGreen, thickness: 1.5, color: '#3f7f3c', shape: 'foliage' });
  const backs = new Leafage();
  backs.blob(at(0.85, 0.642, D.bushGreen + 0.8), [0.5, 0.42, 0.55], LEAF_DARK, 301, 0);
  a.relief({ name: 'bush-yellow', outline: T.BUSH_YELLOW, depth: D.bushYellow, thickness: 1.2, color: '#8ea23c', shape: 'foliage' });
  backs.blob(at(0.89, 0.674, D.bushYellow + 0.6), [0.36, 0.3, 0.42], ['#8ea23c', '#6f8a34', '#a9b54a', '#4f7a34'].map((c) => new THREE.Color(c)), 302, 0);
  a.relief({ name: 'mound', outline: T.MOUND_RIGHT, depth: D.mound, thickness: 1.8, color: '#3f7a3c', shape: 'foliage' });
  backs.blob(at(0.957, 0.678, D.mound + 0.9), [0.62, 0.36, 0.7], LEAF_DARK, 303, 0);
  const scrub = a.relief({ name: 'scrub', outline: T.SCRUB, depth: D.scrub, thickness: 1.3, color: '#6f8f6a', shape: 'foliage' });
  ([[0.74, 0.7], [0.775, 0.695], [0.81, 0.69], [0.845, 0.7]] as P2[]).forEach(([u, v], i) => {
    backs.blob(at(u, v + 0.004, D.scrub + 0.7), [0.36, 0.24, 0.4], LEAF_SILVER, 310 + i, 0);
  });
  backs.mesh(a, 'cypress-foot:leaf-masses', scrub);

  /* ---------------- the near olive ---------------- */

  const olive = a.group('olive');
  // The crown is not one traced sheet. It is sixteen leaf clusters at their own depths, each a
  // shell of short, thick, slanted dabs hung on its own bough. Seen from the easel the dabs tile
  // the traced contours and carry the paint they stand on; from anywhere else the clusters part,
  // sky shows between them and the boughs can be followed from the two trunks.
  const dabPaint = paintOf(a, 'olive', T.OLIVE_SILVER, D.silver, '#93a88c');
  a.erase(T.OLIVE_CROWN);
  a.erase(T.OLIVE_FLANK);
  a.erase(T.OLIVE_RIGHT);
  const RINGS = [T.OLIVE_CROWN, T.OLIVE_FLANK, T.OLIVE_SILVER, T.OLIVE_RIGHT];
  const insideRing = (ring: T.Ring, u: number, v: number): boolean => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ui, vi] = ring[i];
      const [uj, vj] = ring[j];
      if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) inside = !inside;
    }
    return inside;
  };
  // [u, v, depth of the cluster's heart, radius in u, front-to-back radius in metres, dark?]
  const CLUSTERS: [number, number, number, number, number, number][] = [
    [0.185, 0.665, 9.15, 0.04, 0.45, 0], [0.235, 0.655, 8.85, 0.045, 0.5, 0], [0.285, 0.66, 9.05, 0.04, 0.45, 0],
    [0.175, 0.745, 9.0, 0.038, 0.4, 0], [0.228, 0.74, 8.75, 0.042, 0.45, 0], [0.283, 0.745, 8.95, 0.04, 0.42, 0],
    [0.205, 0.79, 9.05, 0.03, 0.3, 0],
    [0.128, 0.675, 9.65, 0.034, 0.38, 1], [0.14, 0.74, 9.5, 0.026, 0.3, 1],
    [0.345, 0.645, 10.25, 0.04, 0.42, 0], [0.39, 0.69, 10.5, 0.035, 0.4, 0], [0.35, 0.735, 10.05, 0.04, 0.4, 0],
    [0.15, 0.6, 10.3, 0.04, 0.3, 1], [0.215, 0.57, 10.55, 0.04, 0.32, 1], [0.275, 0.575, 10.75, 0.04, 0.3, 1],
    [0.32, 0.59, 10.9, 0.028, 0.26, 1],
  ];
  const RV = 1.275; // one unit of u spans 1.275 units of v on the canvas plane
  const nearest = (u: number, v: number): { c: number; rho: number } => {
    let c = 0;
    let rho = Infinity;
    CLUSTERS.forEach(([cu, cv, , ru], i) => {
      const d = Math.hypot((u - cu) / ru, (v - cv) / (ru * RV));
      if (d < rho) {
        rho = d;
        c = i;
      }
    });
    return { c, rho };
  };
  interface Dab {
    p: THREE.Vector3;
    roll: number;
    tiltX: number;
    tiltY: number;
    s: number;
    color: THREE.Color;
  }
  const dabCol = new THREE.Color();
  const DEEP = new THREE.Color('#27433f');
  const front: Dab[] = [];
  const back: Dab[] = [];
  const RD = seeded(77);
  const skyLike = (c: THREE.Color): boolean => {
    const s = c.clone().convertLinearToSRGB();
    return (s.b > s.g * 0.97 && s.b > s.r) || (s.r > 0.74 && s.g > 0.74 && s.b > 0.62);
  };
  const DU = 0.0072;
  const DV = 0.0092;
  const dabAt = (u: number, v: number, forced: boolean): void => {
    if (!forced && !RINGS.some((r) => insideRing(r, u, v))) return;
    sample(u, v, dabCol);
    // sky painted inside the contour stays sky: a real hole between the sprays
    if (!forced && skyLike(dabCol)) return;
    const { c, rho } = nearest(u, v);
    const [, , dc, , rz, dark] = CLUSTERS[c];
    const cap = rho <= 1.15 ? Math.sqrt(Math.max(0.04, 1 - (rho / 1.15) ** 2)) : 0;
    // strokes swirl: the slant turns slowly across the crown
    const roll = (35 + 80 * (vnoise(u * 34 + 3, v * 30) - 0.5) * 2) * DEG;
    const jitter = (RD() - 0.5) * 0.12;
    front.push({
      p: a.pixel(u, v, (rho <= 1.15 ? dc - rz * cap : dc + 0.28) + jitter),
      roll,
      tiltX: (RD() - 0.5) * 1.1,
      tiltY: (RD() - 0.5) * 1.1,
      s: 0.85 + RD() * 0.5,
      color: dabCol.clone(),
    });
    // the far side of the cluster, in the same paint a little deeper in tone
    if (rho > 1.15) return;
    const palette = dark ? LEAF_DARK : LEAF_SILVER;
    for (const shell of [1, 0.45]) {
      if (RD() > (shell === 1 ? 0.85 : 0.4)) continue;
      const tone = skyLike(dabCol) ? palette[Math.floor(RD() * palette.length)].clone() : dabCol.clone();
      const accent = RD();
      if (accent < 0.16) tone.lerp(LEAF_SILVER[Math.floor(RD() * LEAF_SILVER.length)], 0.7).multiplyScalar(1.12);
      else if (accent < 0.32) tone.lerp(DEEP, 0.6);
      else tone.multiplyScalar(0.7 + 0.3 * RD()).lerp(palette[Math.floor(RD() * palette.length)], 0.3);
      back.push({
        p: a.pixel(u + (RD() - 0.5) * DU * 1.4, v + (RD() - 0.5) * DV * 1.4, dc + rz * cap * shell + jitter),
        roll: roll + (RD() - 0.5) * 1.4,
        tiltX: (RD() - 0.5) * 1.5,
        tiltY: (RD() - 0.5) * 1.5,
        s: 0.7 + RD() * 0.7,
        color: tone,
      });
    }
  };
  for (let v = 0.53; v < 0.812; v += DV) {
    for (let u = 0.09; u < 0.425; u += DU) dabAt(u + (RD() - 0.5) * DU * 0.8, v + (RD() - 0.5) * DV * 0.8, false);
  }
  dabAt(0.259524, 0.553694, true);
  {
    // one dab: a short thick lozenge, long axis along x
    const dabGeo = new THREE.IcosahedronGeometry(1, 1);
    dabGeo.scale(0.115, 0.052, 0.04);
    dabGeo.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Float32Array(dabGeo.getAttribute('position').count).fill(1), 1));
    // far-side strokes are cut flat, like a loaded brush laid once
    const backGeo = new THREE.IcosahedronGeometry(1, 0);
    backGeo.scale(0.105, 0.048, 0.03);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const sc = new THREE.Vector3();
    const lay = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, dabs: Dab[], tinted: boolean) => {
      const mesh = new THREE.InstancedMesh(geo, mat, dabs.length);
      mesh.name = name;
      dabs.forEach((d, i) => {
        q.setFromEuler(e.set(d.tiltX, d.tiltY, d.roll, 'ZYX'));
        m.compose(d.p, q, sc.setScalar(d.s));
        mesh.setMatrixAt(i, m);
        if (tinted) mesh.setColorAt(i, d.color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      olive.add(mesh);
    };
    lay('olive:leaf-dabs', dabGeo, dabPaint, front, false);
    lay('olive:leaf-dabs-far-side', backGeo, a.material('#ffffff'), back, true);
  }
  a.mark('olive', olive, front[front.length - 1].p);

  const t1 = onGround(0.283, 0.8, 9.05, -0.15);
  const g1 = t1[1] + 0.15;
  const fork1: V3 = [t1[0] - 0.16, g1 + 0.98, t1[2] + 0.02];
  chain(a, 'olive:trunk1', [t1, [t1[0] + 0.13, g1 + 0.34, t1[2] + 0.07], [t1[0] - 0.07, g1 + 0.68, t1[2] - 0.06], fork1], 0.14, 0.09, BARK, olive);
  a.limb('olive:buttress1', [t1[0] - 0.3, g1 - 0.1, t1[2] + 0.2], [t1[0] + 0.05, g1 + 0.3, t1[2] + 0.04], 0.09, 0.07, BARK_LIGHT, olive);
  a.limb('olive:buttress1b', [t1[0] + 0.34, g1 - 0.1, t1[2] - 0.22], [t1[0] + 0.08, g1 + 0.26, t1[2] + 0.02], 0.08, 0.06, BARK, olive);
  const t2 = onGround(0.368, 0.775, 10.3, -0.15);
  const g2 = t2[1] + 0.15;
  const fork2: V3 = [t2[0] + 0.06, g2 + 0.82, t2[2] - 0.03];
  chain(a, 'olive:trunk2', [t2, [t2[0] - 0.1, g2 + 0.38, t2[2] + 0.06], fork2], 0.11, 0.08, BARK, olive);
  a.limb('olive:buttress2', [t2[0] + 0.26, g2 - 0.1, t2[2] + 0.18], [t2[0] - 0.04, g2 + 0.28, t2[2] + 0.04], 0.07, 0.05, BARK_LIGHT, olive);

  // one crooked bough to the heart of every cluster, twigs fanning inside it, and withies crossing between neighbours
  const RB = seeded(88);
  const hearts: V3[] = CLUSTERS.map(([u, v, d]) => at(u, v, d));
  hearts.forEach((h, i) => {
    const fork = i >= 9 && i <= 11 ? fork2 : i === 15 ? fork2 : fork1;
    const bend = (t: number, k: number): V3 => [
      fork[0] + (h[0] - fork[0]) * t + (RB() - 0.5) * k,
      fork[1] + (h[1] - fork[1]) * (t * t * 0.6 + t * 0.4) + (RB() - 0.5) * k * 0.6,
      fork[2] + (h[2] - fork[2]) * t + (RB() - 0.5) * k,
    ];
    chain(a, `olive:bough${i}`, [fork, bend(0.3, 0.22), bend(0.62, 0.2), bend(0.86, 0.12), h], 0.085, 0.03, i % 2 ? BARK_LIGHT : BARK, olive);
    const rz = CLUSTERS[i][4];
    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2 + RB() * 1.2;
      const up = 0.2 + RB() * 0.7;
      a.limb(
        `olive:twig${i}-${k}`,
        h,
        [h[0] + Math.cos(ang) * rz * 0.85, h[1] + up * rz * 0.8, h[2] + Math.sin(ang) * rz * 0.85],
        0.02,
        0.007,
        k % 2 ? BARK : BARK_LIGHT,
        olive,
      );
    }
  });
  for (const [i, j] of [[1, 4], [0, 3], [2, 5], [9, 11], [13, 1], [14, 2], [7, 0], [4, 6], [10, 11], [12, 7], [5, 11]]) {
    const p = hearts[i];
    const q = hearts[j];
    const midpoint: V3 = [(p[0] + q[0]) / 2 + (RB() - 0.5) * 0.25, (p[1] + q[1]) / 2 - 0.12 - RB() * 0.12, (p[2] + q[2]) / 2 + (RB() - 0.5) * 0.25];
    chain(a, `olive:withy${i}-${j}`, [p, midpoint, q], 0.026, 0.016, BARK, olive);
  }
  const oc = a.pixel(0.255, 0.7, 9.7);
  const OLIVE_X = oc.x;
  const OLIVE_Z = oc.z;
  const trunks: P2[] = [[t1[0], t1[2]], [t2[0], t2[2]]];
  a.block(t1[0], t1[2], 0.3);
  a.block(t2[0], t2[2], 0.25);
  for (const [u, d, r] of [[0.15, 9.5, 0.45], [0.21, 9.4, 0.7], [0.27, 9.6, 0.7], [0.33, 10, 0.6], [0.385, 10.2, 0.5]] as V3[]) {
    const p = a.pixel(u, 0.7, d);
    a.block(p.x, p.z, r);
  }

  /* ---------------- boundary track, paths ---------------- */

  const curl: P2[] = T.TRACK_CURL.map(([u, v]) => {
    const p = a.fromGround(u, v);
    return [p.x, p.z];
  });
  const TRACK: P2[] = [[-14.2, -3.2], [-9, -3.7], [-4.6, -4.7], ...curl, [4.2, -5.7], [8, -5.3], [12, -4.6], [14.2, -2.6]];
  const track = a.group('boundary-track');
  ribbon(a, 'boundary-track:ribbon', TRACK, 1.0, '#c7d3ae', track);
  const trackPoint = a.fromGround(0.542857, 0.918507);
  a.mark('track', track, trackPoint);
  // stones along the curl, on its near side
  curl.forEach(([x, z], i) => {
    if (i % 2) a.ellipsoid(`boundary-track:stone${i}`, [x + 0.3, a.ground(x, z + 0.75) + 0.02, z + 0.75], [0.11, 0.05, 0.08], '#d8d2c0', track);
  });

  const paths = a.group('paths');
  const FIELD_PATH: P2[] = [[0.35, -5.5], [0.25, -3], [0, 0], [0.8, 2.6], [2.0, 6.0], [STEP_X, 8.2]];
  const GATE_PATH: P2[] = [[2.1, 6.4], [4.6, 8.0], [7.35, 9.5], [7.4, 12.5], [7.2, 17]];
  const SWATH: P2[] = [[0.4, -6.4], [0.5, -8.0], [0.4, -9.3]];
  const LEFT_PATH: P2[] = [[-14.2, -22], [-14.3, -10], [-14.2, -3.2], [-14.4, 4], [-14.2, 9]];
  const RUT_A: P2[] = [[13.7, -23], [13.7, -10], [13.7, 2], [13.2, 6.6], [11, 8.1], [8.8, 8.4], [7.7, 9.3]];
  const RUT_B: P2[] = [[14.7, -23], [14.7, -10], [14.7, 2.4], [14.1, 7.6], [11.2, 9.0], [9, 9.1]];
  ribbon(a, 'field-path', FIELD_PATH, 0.8, '#d9cfa8', paths);
  ribbon(a, 'gate-path', GATE_PATH, 0.9, '#dcd3b0', paths);
  ribbon(a, 'orchard-path', LEFT_PATH, 0.7, '#d4c8a0', paths);
  ribbon(a, 'cart-rut-a', RUT_A, 0.5, '#e6dfc6', paths);
  ribbon(a, 'cart-rut-b', RUT_B, 0.5, '#e6dfc6', paths);

  /* ---------------- wheat, grass, stubble ---------------- */

  const edge: P2[] = T.WHEAT_EDGE.map(([u, v]) => {
    const p = a.fromGround(u, v);
    return [p.x, p.z];
  });
  edge.push([12.8, edge[edge.length - 1][1] - 0.8]);
  const edgeZ = (x: number) => (x <= edge[0][0] ? alongX(TRACK, x) - 0.6 : alongX(edge, x));
  const farZ = (x: number) => -19.2 - 0.5 * Math.sin(x * 0.35);
  const inFrame = (p: { u: number; v: number } | null): p is { u: number; v: number } => !!p && p.u > 0.004 && p.u < 0.996 && p.v > 0.004 && p.v < 0.996;
  const tmp = new THREE.Vector3();
  const col = new THREE.Color();

  const wheat: Tuft[] = [];
  const pending: Tuft[] = [];
  const palette: THREE.Color[] = ['#d9b23c', '#c99a2a', '#e3c45a', '#b8862a', '#d4a838'].map((c) => new THREE.Color(c));
  const RW = seeded(5);
  const stepW = 0.17;
  for (let x = -13.2; x < 12.7; x += stepW) {
    for (let z = -19.8; z < -4; z += stepW) {
      const px = x + (RW() - 0.5) * stepW;
      const pz = z + (RW() - 0.5) * stepW;
      const r1 = RW();
      const r2 = RW();
      if (pz > edgeZ(px) || pz < farZ(px)) continue;
      if (distToPolyline(SWATH, px, pz) < 0.42) continue;
      if (trunks.some(([tx, tz]) => Math.hypot(px - tx, pz - tz) < 0.26)) continue;
      const y = a.ground(px, pz);
      // a little lower under the olive, whose boughs hang to within 0.6 m of the ground
      const e = Math.hypot((px - OLIVE_X) / 2.1, (pz - OLIVE_Z) / 1.45);
      const h = (0.46 + 0.2 * r1) * (0.8 + 0.2 * smooth(0.8, 1.6, e)) * (0.75 + 0.25 * smooth(0, 1.2, edgeZ(px) - pz));
      const t: Tuft = { x: px, y, z: pz, h, w: 0.9 + 0.5 * r2, yaw: (r2 - 0.5) * 1.5, color: new THREE.Color() };
      const pr = a.project(tmp.set(px, y + h * 0.6, pz));
      let ok = false;
      if (inFrame(pr)) {
        sample(pr.u, pr.v, col);
        // keep only wheat-coloured paint: tufts behind the olive or the bushes must not turn green
        const s = col.clone().convertLinearToSRGB();
        ok = s.r > 0.5 && s.r > s.b * 1.45 && s.g > s.b * 1.15 && s.r > s.g * 0.92;
      }
      if (ok) {
        t.color.copy(col).multiplyScalar(1.08 + 0.18 * r1);
        if (r2 < 0.05 && palette.length < 600) palette.push(col.clone());
        wheat.push(t);
      } else pending.push(t);
    }
  }
  for (const t of pending) {
    t.color.copy(palette[Math.floor(RW() * palette.length)]).multiplyScalar(1.02 + 0.24 * RW());
    wheat.push(t);
  }
  const field = a.group('wheat-field');
  instanceTufts(a, 'wheat-field:stalks', tuftGeometry(7, 0.1, 0.024, 0.3, 3), wheat, field);

  // grass verge: between track and wheat, the right-hand bank, and the strip before the painter
  const grass: Tuft[] = [];
  const GREENS = ['#5f9a4a', '#7fb05a', '#3f7a3c', '#9cbf6a', '#4f8f58', '#a9b96a'].map((c) => new THREE.Color(c));
  const RG = seeded(9);
  const stepG = 0.2;
  const corridors: P2[][] = [FIELD_PATH, TRACK];
  for (let x = -13.6; x < 13; x += stepG) {
    for (let z = -14.5; z < -2.2; z += stepG) {
      const px = x + (RG() - 0.5) * stepG;
      const pz = z + (RG() - 0.5) * stepG;
      const r1 = RG();
      const r2 = RG();
      if (pz < edgeZ(px) + 0.05) continue;
      if (corridors.some((c) => distToPolyline(c, px, pz) < 0.46)) continue;
      const nearSide = pz > alongX(TRACK, px);
      if (nearSide && r2 > 0.55) continue;
      const y = a.ground(px, pz);
      const h = 0.16 + 0.22 * r1;
      const t: Tuft = { x: px, y, z: pz, h, w: 0.8 + 0.6 * r2, yaw: r1 * 6.28, color: new THREE.Color() };
      const pr = a.project(tmp.set(px, y + h * 0.5, pz));
      if (inFrame(pr)) t.color.copy(sample(pr.u, pr.v, col));
      else t.color.copy(GREENS[Math.floor(RG() * GREENS.length)]).multiplyScalar(0.85 + 0.3 * RG());
      grass.push(t);
    }
  }
  // terrace top and the foot of the walls
  for (let x = -15.5; x < 5.9; x += 0.3) {
    for (let z = WALL_Z + 0.3; z < 18; z += 0.3) {
      const px = x + (RG() - 0.5) * 0.33;
      const pz = z + (RG() - 0.5) * 0.33;
      if (Math.abs(px - STEP_X) < 0.9 && pz < 11.5) continue;
      const onDeck = pz < WALL_Z + 2.4 || px > TERRACE_END - 1.3;
      grass.push({ x: px, y: onDeck ? TERRACE : a.ground(px, pz), z: pz, h: 0.12 + 0.2 * RG(), w: 0.9, yaw: RG() * 6.28, color: GREENS[Math.floor(RG() * GREENS.length)].clone().multiplyScalar(0.85 + 0.3 * RG()) });
    }
  }
  for (let x = -15; x < 15.4; x += 0.16) {
    const side = RG() < 0.5;
    const px = x + (RG() - 0.5) * 0.2;
    const pz = WALL_Z - 0.38 - RG() * 0.35;
    if (Math.abs(px - STEP_X) < 1.1 || (px > 6.3 && px < 8.7)) continue;
    grass.push({ x: px, y: a.ground(px, pz), z: pz, h: 0.2 + 0.3 * RG(), w: 1, yaw: RG() * 6.28, color: GREENS[side ? 0 : 3].clone().multiplyScalar(0.85 + 0.3 * RG()) });
  }
  for (let z = -23; z < 9.4; z += 0.16) {
    const px = 15.62 - RG() * 0.35;
    grass.push({ x: px, y: a.ground(px, z), z, h: 0.2 + 0.3 * RG(), w: 1, yaw: RG() * 6.28, color: GREENS[Math.floor(RG() * GREENS.length)].clone().multiplyScalar(0.85 + 0.3 * RG()) });
  }
  instanceTufts(a, 'verge:grass', tuftGeometry(6, 0.07, 0.022, 0.14, 4), grass, a.group('verge'));

  const stubble: Tuft[] = [];
  const STRAW = ['#d8c27c', '#c9ad62', '#e2d08e', '#b89c58'].map((c) => new THREE.Color(c));
  const RS = seeded(13);
  const stubbleCorridors: P2[][] = [FIELD_PATH, GATE_PATH, RUT_A, RUT_B, LEFT_PATH];
  for (let x = -13.6; x < 13.1; x += 0.2) {
    for (let z = -2.2; z < 9.3; z += 0.2) {
      const px = x + (RS() - 0.5) * 0.12;
      const pz = z + (RS() - 0.5) * 0.24;
      if (stubbleCorridors.some((c) => distToPolyline(c, px, pz) < 0.5)) continue;
      if (Math.abs(px - STEP_X) < 1.1 && pz > 8.1) continue;
      stubble.push({ x: px, y: a.ground(px, pz), z: pz, h: 0.06 + 0.07 * RS(), w: 0.8, yaw: RS() * 6.28, color: STRAW[Math.floor(RS() * STRAW.length)].clone().multiplyScalar(0.85 + 0.3 * RS()) });
    }
  }
  for (const [px0, pz0] of SWATH) {
    for (let k = 0; k < 26; k++) {
      const px = px0 + (RS() - 0.5) * 0.8;
      const pz = pz0 + (RS() - 0.5) * 1.6;
      stubble.push({ x: px, y: a.ground(px, pz), z: pz, h: 0.08 + 0.06 * RS(), w: 1, yaw: RS() * 6.28, color: palette[Math.floor(RS() * palette.length)].clone() });
    }
  }
  instanceTufts(a, 'stubble:stalks', tuftGeometry(6, 0.09, 0.016, 0.1, 6), stubble, a.group('stubble'));

  /* ---------------- tussocks and flowers ---------------- */

  const tussockA = a.relief({ name: 'tussock-a', outline: T.TUSSOCK_A, depth: 7.6, thickness: 0.7, color: '#4f9a52', shape: 'foliage' });
  const tussockB = a.relief({ name: 'tussock-b', outline: T.TUSSOCK_B, depth: 7.9, thickness: 0.55, color: '#5aa052', shape: 'foliage' });
  const RT = seeded(21);
  for (let i = 0; i < 12; i++) {
    const s = at(0.885 + RT() * 0.05, 0.9, 7.85 + RT() * 0.3);
    a.limb(`tussock-a:blade${i}`, s, [s[0] + (RT() - 0.5) * 0.25, s[1] + 0.3 + RT() * 0.2, s[2] - RT() * 0.25], 0.03, 0.004, i % 2 ? '#3f8a48' : '#6fae5a', tussockA);
    const q = at(0.815 + RT() * 0.04, 0.898, 8.1 + RT() * 0.25);
    a.limb(`tussock-b:blade${i}`, q, [q[0] + (RT() - 0.5) * 0.2, q[1] + 0.24 + RT() * 0.16, q[2] - RT() * 0.2], 0.026, 0.004, i % 2 ? '#4f9a52' : '#7fb05a', tussockB);
  }

  const flowers = a.group('flowers');
  const flower = (name: string, head: V3, color: string, r: number) => {
    const gy = a.ground(head[0], head[2]);
    const y = Math.max(head[1], gy + 0.16);
    a.limb(`${name}:stem`, [head[0] + 0.02, gy, head[2]], [head[0], y, head[2]], 0.006, 0.004, '#4f7f3a', flowers);
    a.ellipsoid(`${name}:head`, [head[0], y, head[2]], [r, r * 0.62, r], color, flowers);
    a.ellipsoid(`${name}:eye`, [head[0], y + r * 0.3, head[2]], [r * 0.35, r * 0.3, r * 0.35], color === '#d5362b' ? '#2a1c1a' : '#30406f', flowers);
  };
  T.POPPIES.forEach(([u, v], i) => {
    const g = a.fromGround(u, v + 0.03);
    flower(`poppy${i}`, at(u, v, -g.z), '#d5362b', 0.045);
  });
  T.CORNFLOWERS.forEach(([u, v], i) => {
    const g = a.fromGround(u, v + 0.035);
    flower(`cornflower${i}`, at(u, v, -g.z), '#5b7fc4', 0.03);
  });
  const RF = seeded(31);
  let extra = 0;
  for (let k = 0; k < 400 && extra < 70; k++) {
    const x = -13 + RF() * 27.5;
    const z = (k % 3 === 0 ? alongX(TRACK, x) : edgeZ(x)) + 0.25 + RF() * 1.1;
    if (z > -1.5 || distToPolyline(FIELD_PATH, x, z) < 0.5 || distToPolyline(TRACK, x, z) < 0.5) continue;
    if (inFrame(a.project(tmp.set(x, a.ground(x, z) + 0.3, z)))) continue;
    const poppy = RF() < 0.68;
    flower(`verge-flower${extra}`, [x, a.ground(x, z) + 0.22 + RF() * 0.18, z], poppy ? '#d5362b' : '#5b7fc4', poppy ? 0.045 : 0.03);
    extra++;
  }
  for (let k = 0; k < 14; k++) {
    const x = 14.9 + RF() * 0.6;
    const z = -20 + RF() * 28;
    flower(`wall-flower${k}`, [x, a.ground(x, z) + 0.25 + RF() * 0.15, z], k % 3 ? '#d5362b' : '#e2c23c', 0.04);
  }

  /* ---------------- behind: stooks, terrace, steps, gate ---------------- */

  ([[-3.5, 3.2], [-7.5, 6.5], [-10, 1.5], [6.2, 4.2], [10.2, 6.4], [-1.8, 7.4]] as P2[]).forEach(([x, z], i) => stook(a, `stook${i}`, x, z, 40 + i));

  const stones: Stone[] = [];
  const parapet = (x: number, z: number) => TERRACE + 0.22 + 0.06 * Math.sin(x * 1.3 + z);
  const flat = () => 0;
  stoneWall(a, stones, [TERRACE_WEST, WALL_Z], [STEP_X - 0.85, WALL_Z], parapet, 0.5, 51, true, flat);
  stoneWall(a, stones, [STEP_X + 0.85, WALL_Z], [TERRACE_END, WALL_Z], parapet, 0.5, 52, true, flat);
  stoneWall(a, stones, [TERRACE_END, WALL_Z], [TERRACE_END, 18], parapet, 0.5, 53, true, flat);
  stoneWall(a, stones, [8.7, 9.8], [16, 9.8], (x) => 0.92 + 0.05 * Math.sin(x * 1.7), 0.5, 54);
  stoneWall(a, stones, [16, -24], [16, 9.8], (_x, z) => 0.98 + 0.07 * Math.sin(z * 0.9), 0.55, 55);
  // stair cheeks rising with the steps
  const cheek = (_x: number, z: number) => TERRACE * clamp01((z - STEP_Z0) / (STEP_Z1 - STEP_Z0)) + 0.42;
  for (const sx of [-0.85, 0.85]) {
    stoneWall(a, stones, [STEP_X + sx, STEP_Z0], [STEP_X + sx, WALL_Z - 0.3], cheek, 0.3, sx < 0 ? 56 : 57, false, flat);
    a.rectBlock(STEP_X + sx - 0.12, STEP_Z0, STEP_X + sx + 0.12, STEP_Z1);
    a.box('stair:lining', [STEP_X + sx * 1.02, TERRACE / 2 + 0.1, (WALL_Z + STEP_Z1) / 2], [0.16, TERRACE + 0.2, STEP_Z1 - WALL_Z + 0.4], '#b9b29e');
  }
  // gate pillars
  for (const px of [6.45, 8.5]) {
    for (let c = 0; c < 7; c++) {
      stones.push({ p: [px, (c + 0.5) * 0.2, 9.8], s: [0.46, 0.21, 0.46], yaw: (hash(px, c) - 0.5) * 0.3, tilt: 0, color: new THREE.Color(LIMESTONE[c % LIMESTONE.length]) });
    }
    a.ellipsoid('gate:cap', [px, 1.44, 9.8], [0.27, 0.09, 0.27], '#d8d2c0');
    a.block(px, 9.8, 0.24);
  }
  {
    const mat = a.material('#ffffff');
    const mesh = new THREE.InstancedMesh(stoneGeometry(), mat, stones.length);
    mesh.name = 'walls:stones';
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    stones.forEach((st, i) => {
      q.setFromEuler(e.set(st.tilt, st.yaw, st.tilt * 0.6, 'YXZ'));
      m.compose(p.set(...st.p), q, s.set(...st.s));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, st.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    a.group('walls').add(mesh);
  }

  // stone-edged terrace deck over the rise, and the strip nobody can stand on behind the parapet
  const deck = a.group('terrace-deck');
  const DECK = '#bfa850';
  const deckBox = (x0: number, x1: number, z0: number, z1: number) =>
    a.box('terrace-deck:slab', [(x0 + x1) / 2, (TERRACE - 0.3) / 2, (z0 + z1) / 2], [x1 - x0, TERRACE + 0.3, z1 - z0], DECK, deck);
  deckBox(TERRACE_WEST, STEP_X - 0.85, WALL_Z, WALL_Z + 2.4);
  deckBox(STEP_X + 0.85, TERRACE_END, WALL_Z, WALL_Z + 2.4);
  deckBox(TERRACE_END - 1.3, TERRACE_END, WALL_Z + 2.4, 18);
  a.rectBlock(TERRACE_WEST - 3, WALL_Z - 0.2, STEP_X - 0.85, WALL_Z + 1.25);
  a.rectBlock(STEP_X + 0.85, WALL_Z - 0.2, TERRACE_END + 0.2, WALL_Z + 1.25);
  a.rectBlock(TERRACE_END - 1.4, WALL_Z, TERRACE_END + 0.2, 18.5);

  // eight stone steps, each a solid block from the ground up
  const stair = a.group('terrace-stair');
  const nSteps = 8;
  const tread = (STEP_Z1 - STEP_Z0) / nSteps;
  for (let i = 0; i < nSteps; i++) {
    const top = ((i + 1) * TERRACE) / nSteps;
    a.box(`terrace-stair:step${i}`, [STEP_X + (hash(i, 3) - 0.5) * 0.04, top / 2 - 0.05, STEP_Z0 + (i + 0.5) * tread], [1.56, top + 0.1, tread + 0.02], LIMESTONE[(i * 2 + 1) % LIMESTONE.length], stair);
    a.box(`terrace-stair:nosing${i}`, [STEP_X, top - 0.02, STEP_Z0 + i * tread + 0.05], [1.6, 0.05, 0.12], '#e6e1d2', stair);
  }

  // terrace: bench, an old olive, a resting sheaf fork
  const terrace = a.group('terrace');
  const ty = TERRACE;
  a.box('terrace:bench-slab', [-1.4, ty + 0.46, 12.9], [1.6, 0.1, 0.44], '#d8d2c0', terrace);
  a.box('terrace:bench-leg-a', [-2.0, ty + 0.21, 12.9], [0.24, 0.42, 0.4], '#b5ae9c', terrace);
  a.box('terrace:bench-leg-b', [-0.8, ty + 0.21, 12.9], [0.24, 0.42, 0.4], '#c9c2ad', terrace);
  a.rectBlock(-2.2, 12.68, -0.6, 13.12);
  a.limb('terrace:fork-shaft', [-0.3, ty, 13.15], [-0.55, ty + 1.5, 13.05], 0.022, 0.018, '#8a7556', terrace);
  for (const dx of [-0.09, 0, 0.09]) a.limb('terrace:fork-tine', [-0.55, ty + 1.5, 13.05], [-0.62 + dx, ty + 1.85, 13.0], 0.012, 0.006, '#8a7556', terrace);
  oliveTree(a, 'terrace-olive', -5.2, 13.8, 3.4, 61);

  // five-bar gate, swung open toward the lane
  const gate = a.group('gate');
  gate.position.set(8.25, 0, 9.85);
  gate.rotation.y = -95 * DEG;
  const WOOD = '#8a7556';
  const WOOD_DARK = '#75634a';
  [0.25, 0.47, 0.69, 0.91, 1.13].forEach((y, i) => a.box(`gate:bar${i}`, [0.9, y, 0], [1.8, 0.075, 0.035], i % 2 ? WOOD_DARK : WOOD, gate));
  a.box('gate:stile-hinge', [0.05, 0.7, 0], [0.09, 1.22, 0.06], WOOD_DARK, gate);
  a.box('gate:stile-latch', [1.76, 0.69, 0], [0.08, 1.1, 0.055], WOOD, gate);
  a.box('gate:stile-mid', [0.9, 0.69, 0.02], [0.07, 0.95, 0.03], WOOD, gate);
  a.limb('gate:brace', [0.09, 0.25, 0.03], [1.74, 1.13, 0.03], 0.026, 0.026, WOOD_DARK, gate);
  a.limb('gate:brace2', [0.9, 0.25, -0.03], [1.74, 1.13, -0.03], 0.022, 0.022, WOOD, gate);
  for (const s of [0.4, 1.0, 1.6]) a.block(8.25 - 0.087 * s, 9.85 + 0.996 * s, 0.06);

  /* ---------------- the country beyond the walk ---------------- */

  buildFar(a, () => new Leafage(), LEAF_DARK, LEAF_SILVER);

  /* ---------------- orchards left and right ---------------- */

  ([[-18, -12, 4.2], [-18.4, -4.5, 3.8], [-17.8, 3, 4.4], [-23, -8.5, 4], [-23.4, -0.5, 4.6], [-22.6, 7, 3.9]] as V3[]).forEach(([x, z, h], i) =>
    oliveTree(a, `orchard-olive${i}`, x, z, h, 70 + i),
  );
  ([[19.2, -9, 4.2], [20, -1, 4.6], [19, 7.5, 4]] as V3[]).forEach(([x, z, h], i) => oliveTree(a, `wall-olive${i}`, x, z, h, 80 + i));
}

export const createWorld = makeAtelier({
  id: 'wheat-cypresses',
  eye: 1.6,
  fov: FOV,
  pitch: PITCH,
  kind: 'outdoor',
  sky: ['#5f8fc6', '#c3d8d6', '#dbe4d0'],
  floor: ['#c9a236', '#8a7a2c'],
  horizon: 0.7,
  range: 28,
  depth: 300,
  height,
  cast: [0.55, 0.8, 0.3],
  build,
});

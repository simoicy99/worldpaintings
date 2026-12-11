import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { SUN, rng, stipple, tube, type Part, type V3 } from './make';

export const BARK = ['#8f7868', '#978071', '#9c8474', '#86766c', '#a38a76'];
export const BARK_SHADE = ['#746a72', '#786c70', '#6e6570', '#6a6872'];

/** Leaf dabs by light: sunlit yellow-greens with orange flecks, mid greens, cool shade with violet. */
export interface LeafPalette {
  sun: string[];
  mid: string[];
  shade: string[];
  fleck: string[];
  core: string[];
}

export const PARK_LEAF: LeafPalette = {
  sun: ['#a3ab5a', '#b0b060', '#96a456', '#bcb565', '#8c9e58', '#c4b05e'],
  mid: ['#7e9455', '#738c56', '#86975a', '#6d8658', '#7a8f62'],
  shade: ['#55725c', '#4f6a62', '#5b7660', '#4c6468', '#587066', '#5a6a78'],
  fleck: ['#d0b765', '#c99a58', '#dcc878', '#b98a5c'],
  core: ['#3f584a', '#44604c', '#3a5150', '#4a6450'],
};

/** quieter, hazier set for the distant wood and the opposite bank */
export const FAR_LEAF: LeafPalette = {
  sun: ['#8f9c6c', '#99a26e', '#859668', '#a3a672'],
  mid: ['#788a68', '#70846a', '#7f8e6c'],
  shade: ['#5e7468', '#58706c', '#647870', '#5c6c78'],
  fleck: ['#b3aa74', '#a89a70'],
  core: ['#4e6458', '#526a5a'],
};

export interface Cloud {
  c: V3;
  r: V3;
}

export interface FoliageOptions {
  /** dab length, metres */
  dab?: number;
  /** dabs per square metre of cloud surface */
  density?: number;
  /** upper bound of dabs per cloud */
  max?: number;
  palette?: LeafPalette;
  /** size of the dark heart as a share of the cloud; 0 leaves it out */
  heart?: number;
  /** false for distant foliage that need not enter the shadow pass */
  shadow?: boolean;
  /** distant trees: the heart is the visible leaf mass, stippled face by face in the light's colours */
  mass?: boolean;
  /** leaves whose base or tip fails this test are left out (used to keep the painter's frame clear) */
  keep?: (x: number, y: number, z: number) => boolean;
}

const colorCache = new Map<string, THREE.Color>();
const col = (hex: string): THREE.Color => {
  let c = colorCache.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    colorCache.set(hex, c);
  }
  return c;
};

// unit icosahedron for the shaded hearts of the clouds
const ICO = new THREE.IcosahedronGeometry(1, 1);
const ICO_POS = ICO.getAttribute('position') as THREE.BufferAttribute;

/**
 * Foliage as brushwork: every cloud is a dark, lumpy heart wrapped in two
 * ragged layers of small pointed leaf dabs. Each dab takes its colour from
 * where it sits (sun side, flank, underside) with flecks of the complementary,
 * and its normal from the cloud, so crowns shade as volumes while their edges
 * stay a fringe of separate leaves with sky between. One merged mesh per tree.
 */
export function foliage(a: AtelierContext, name: string, clouds: Cloud[], parent: THREE.Object3D, seed: string, o: FoliageOptions = {}): THREE.Mesh {
  const rand = rng(seed);
  const pal = o.palette ?? PARK_LEAF;
  const dab = o.dab ?? 0.2;
  const density = o.density ?? 46;
  const max = o.max ?? 300;
  const heart = o.heart ?? 0.38;
  const pos: number[] = [];
  const nor: number[] = [];
  const rgb: number[] = [];
  const n = new THREE.Vector3();
  const t = new THREE.Vector3();
  const b = new THREE.Vector3();
  const d = new THREE.Vector3();
  const q = new THREE.Vector3();
  const pick = (set: string[]): THREE.Color => col(set[Math.floor(rand() * set.length)]);
  const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color, j: number) => {
    pos.push(x, y, z);
    nor.push(nx, ny, nz);
    rgb.push(c.r * j, c.g * j, c.b * j);
  };
  for (const cl of clouds) {
    const [cx, cy, cz] = cl.c;
    const [rx, ry, rz] = cl.r;
    const s1 = rand() * 40;
    const s2 = rand() * 40;
    const lump = (x: number, y: number, z: number): number =>
      (1 + 0.2 * Math.sin(x * 3.1 + s1) * Math.cos(z * 2.7 + s2) + 0.14 * Math.sin(y * 5.3 + s2 + x * 2.2) + 0.1 * Math.cos(z * 7.1 + s1 - y * 3.3)) *
      (y < 0 ? 1 - 0.38 * -y : 1);
    // heart: small, smooth-shaded and dark, only there to close the middle of the cloud
    if (heart > 0) {
      let core = pick(pal.core);
      for (let i = 0; i < ICO_POS.count; i++) {
        d.fromBufferAttribute(ICO_POS, i);
        if (o.mass && i % 3 === 0) {
          n.set(d.x / rx, d.y / ry, d.z / rz).normalize();
          const lit = n.dot(SUN) * 0.62 + n.y * 0.38 + (rand() - 0.5) * 1.0 - 0.12;
          core = lit > 0.3 ? pick(pal.sun) : lit > -0.05 ? pick(pal.mid) : pick(pal.shade);
        }
        const f = heart * lump(d.x, d.y, d.z);
        n.set(d.x / rx, d.y / ry, d.z / rz).normalize();
        const j = 0.82 + 0.22 * Math.max(0, n.dot(SUN)) + 0.05 * Math.sin(d.x * 9 + d.z * 7 + s1);
        push(cx + d.x * rx * f, cy + d.y * ry * f, cz + d.z * rz * f, n.x, n.y * 0.7 + 0.3, n.z, core, j);
      }
    }
    // leaf dabs in three shells: shaded inner, body, and a loose outer fringe
    const area = 4 * Math.PI * ((rx * ry + ry * rz + rx * rz) / 3);
    const count = Math.min(max, Math.round(area * density));
    for (let i = 0; i < count; i++) {
      const u = rand() * 2 - 1;
      const ph = rand() * Math.PI * 2;
      const sr = Math.sqrt(1 - u * u);
      d.set(sr * Math.cos(ph), u, sr * Math.sin(ph));
      const layer = rand();
      const inner = layer < 0.36;
      const outer = layer > 0.74;
      // undersides are thinner: gaps for the light to come through
      if (d.y < -0.3 && rand() < (inner ? 0.2 : 0.5)) continue;
      const k = (inner ? 0.42 + rand() * 0.36 : outer ? 1.02 + rand() * 0.3 : 0.82 + rand() * 0.2) * lump(d.x, d.y, d.z);
      const px = cx + d.x * rx * k;
      const py = cy + d.y * ry * k;
      const pz = cz + d.z * rz * k;
      n.set(d.x / rx, d.y / ry, d.z / rz).normalize();
      q.set(rand() - 0.5, rand() - 0.5, rand() - 0.5);
      t.copy(n).cross(q);
      if (t.lengthSq() < 1e-6) t.set(1, 0, 0);
      // fringe leaves stand off the cloud, body leaves lie along it; all droop a little
      t.normalize().addScaledVector(n, outer ? 0.3 + rand() * 0.9 : (rand() - 0.4) * 0.5);
      t.y -= 0.35;
      t.normalize();
      b.copy(n).cross(t);
      if (b.lengthSq() < 1e-6) b.set(0, 0, 1);
      b.normalize();
      const s = dab * (outer ? 0.55 + rand() * 0.5 : inner ? 1 + rand() * 0.6 : 0.75 + rand() * 0.6);
      const w = s * (inner ? 0.42 : 0.3 + rand() * 0.16);
      // colour by position in the light
      const lit = n.dot(SUN) * 0.62 + n.y * 0.38 + (rand() - 0.5) * 0.5 - (inner ? 0.42 : 0) + (outer ? 0.08 : 0);
      const f = rand();
      let c =
        lit > 0.28
          ? f < 0.1
            ? pick(pal.fleck)
            : pick(pal.sun)
          : lit > -0.08
            ? f < 0.05
              ? pick(pal.fleck)
              : pick(pal.mid)
            : lit < -0.5 && f < 0.45
              ? pick(pal.core)
              : f < 0.06
                ? pick(pal.sun)
                : pick(pal.shade);
      const j = 0.9 + rand() * 0.2;
      // leaves under the crown are lit through: a share of them glow, the dapple seen from below
      const glow = !inner && n.y < 0.05 && rand() < 0.42;
      if (glow) c = rand() < 0.75 ? pick(pal.sun) : pick(pal.mid);
      const nx = glow ? SUN.x : n.x * 0.75;
      const ny = glow ? SUN.y : n.y * 0.75 + 0.3;
      const nz = glow ? SUN.z : n.z * 0.75;
      const bx = px - t.x * s * 0.4;
      const by = py - t.y * s * 0.4;
      const bz = pz - t.z * s * 0.4;
      const tx = px + t.x * s * 0.6;
      const ty = py + t.y * s * 0.6;
      const tz = pz + t.z * s * 0.6;
      if (o.keep && !(o.keep(bx, by, bz) && o.keep(tx, ty, tz))) continue;
      // widest a third of the way up, so each dab is a leaf, not a diamond
      const mx = px - t.x * s * 0.1;
      const my = py - t.y * s * 0.1;
      const mz = pz - t.z * s * 0.1;
      push(bx, by, bz, nx, ny, nz, c, j);
      push(mx + b.x * w, my + b.y * w, mz + b.z * w, nx, ny, nz, c, j);
      push(tx, ty, tz, nx, ny, nz, c, j * 1.07);
      if (!inner || rand() < 0.5) {
        push(bx, by, bz, nx, ny, nz, c, j);
        push(tx, ty, tz, nx, ny, nz, c, j * 1.07);
        push(mx - b.x * w, my - b.y * w, mz - b.z * w, nx, ny, nz, c, j * 0.93);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  g.computeBoundingSphere();
  const m = a.material('#ffffff');
  m.vertexColors = true;
  m.side = THREE.DoubleSide;
  m.roughness = 1;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  mesh.castShadow = o.shadow !== false;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

export interface CrownOptions {
  /** height of the crown above its origin, metres */
  h: number;
  /** horizontal reach of the boughs, metres */
  r: number;
  /** bough radius at the origin */
  r0: number;
  seed: string;
  boughs?: number;
  /** keep leaf clouds above the painter's frame so the opening stays the canvas (default true) */
  frameSafe?: boolean;
  foliage?: FoliageOptions;
}

const add = (p: V3, dx: number, dy: number, dz: number): V3 => [p[0] + dx, p[1] + dy, p[2] + dz];
const mix = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];

/**
 * A crown growing from `origin` (the top of a trunk): a leader that carries on
 * upward, boughs leaving it at staggered heights, each tapering to a point and
 * forking into two twigs, and a tier of small leaf clouds on every bough end,
 * twig and along the leader. Clouds are separate, so the crown has layers and
 * sky gaps; every cloud hangs on wood.
 */
export function crown(a: AtelierContext, name: string, parent: THREE.Object3D, origin: V3, o: CrownOptions): void {
  const rand = rng(o.seed);
  const wood: Part[] = [];
  const n = o.boughs ?? 5;
  const bark = { palette: BARK, shade: BARK_SHADE };
  const tips: Array<{ p: V3; k: number }> = [];
  const lean: V3 = [(rand() - 0.5) * o.r * 0.25, 0, (rand() - 0.5) * o.r * 0.25];
  const l1 = add(origin, lean[0] * 0.5 + (rand() - 0.5) * 0.3, o.h * 0.38, lean[2] * 0.5 + (rand() - 0.5) * 0.3);
  const l2 = add(origin, lean[0], o.h * 0.8, lean[2]);
  wood.push({ geo: tube([origin, l1, l2], [o.r0 * 0.95, o.r0 * 0.55, 0.025], 8, 6), ...bark });
  const leader = (t: number): V3 => (t < 0.5 ? mix(origin, l1, t * 2) : mix(l1, l2, t * 2 - 1));
  const off = rand() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const ang = off + (i / n) * Math.PI * 2 * 1.38 + (rand() - 0.5) * 0.5;
    const start = leader(0.03 + (i / n) * 0.42 + rand() * 0.05);
    const taper = 1 - (i / n) * 0.35;
    const reach = o.r * (0.6 + rand() * 0.4) * taper;
    const rise = o.h * (0.14 + rand() * 0.34);
    const dx = Math.sin(ang);
    const dz = Math.cos(ang);
    const p1 = add(start, dx * reach * 0.3, rise * 0.55, dz * reach * 0.3);
    const p2 = add(start, dx * reach * 0.68, rise * 0.9, dz * reach * 0.68);
    const p3 = add(start, dx * reach, rise + (rand() - 0.6) * 0.5, dz * reach);
    const rb = o.r0 * 0.6 * taper;
    wood.push({ geo: tube([start, p1, p2, p3], [rb, rb * 0.62, rb * 0.34, 0.015], 7, 5), ...bark });
    tips.push({ p: p3, k: 1 });
    if (i % 2 === 0) tips.push({ p: mix(p1, p2, 0.6), k: 0.8 });
    for (const side of [-1, 1]) {
      const from = mix(p1, p2, side < 0 ? 0.25 : 0.8);
      const len = reach * (0.3 + rand() * 0.22);
      const sw = side * (0.7 + rand() * 0.5);
      const tip = add(from, (dx * 0.5 - dz * sw) * len, len * (0.25 + rand() * 0.35), (dz * 0.5 + dx * sw) * len);
      wood.push({ geo: tube([from, mix(from, tip, 0.5), tip].map((p, j) => (j === 1 ? add(p, 0, len * 0.1, 0) : p)), [rb * 0.34, rb * 0.2, 0.012], 5, 4), ...bark });
      tips.push({ p: tip, k: 0.7 + rand() * 0.2 });
    }
  }
  tips.push({ p: l2, k: 0.95 }, { p: mix(l1, l2, 0.45), k: 0.8 });

  const safe = o.frameSafe !== false;
  const probe = new THREE.Vector3();
  const inFrame = (x: number, y: number, z: number): boolean => {
    const q = a.project(probe.set(x, y, z));
    return !!q && q.v > -0.04 && q.u > -0.08 && q.u < 1.08;
  };
  const clouds: Cloud[] = [];
  for (const e of tips) {
    const rx = o.r * 0.22 * e.k * (0.8 + rand() * 0.4);
    const ry = rx * (0.6 + rand() * 0.3);
    const c: V3 = [e.p[0], e.p[1] + ry * 0.25, e.p[2]];
    if (safe) {
      for (let i = 0; i < 80; i++) {
        const y = c[1] - ry * 1.25;
        const e2 = rx * 1.1;
        if (!(inFrame(c[0], y, c[2]) || inFrame(c[0] - e2, y, c[2]) || inFrame(c[0] + e2, y, c[2]) || inFrame(c[0], y, c[2] + e2))) break;
        c[1] += 0.12;
      }
    }
    clouds.push({ c, r: [rx, ry, rx * (0.85 + rand() * 0.3)] });
  }
  stipple(a, `${name}:boughs`, wood, parent, o.seed + 'w');
  const clear = (x: number, y: number, z: number): boolean => {
    const q = a.project(probe.set(x, y, z));
    return !q || q.v < -0.006 || q.u < -0.01 || q.u > 1.01;
  };
  foliage(a, `${name}:leaves`, clouds, parent, o.seed + 'l', safe ? { ...o.foliage, keep: clear } : o.foliage);
}

export interface TreeOptions extends CrownOptions {
  trunk: number;
  lean?: [number, number];
}

/** A whole modelled park tree: flared leaning trunk, three surface roots, staggered boughs and crown. */
export function parkTree(a: AtelierContext, name: string, x: number, z: number, o: TreeOptions): THREE.Group {
  const g = a.group(name);
  const y = a.ground(x, z);
  const lean = o.lean ?? [0, 0];
  const rand = rng(o.seed + 't');
  const top: V3 = [x + lean[0], y + o.trunk, z + lean[1]];
  const parts: Part[] = [
    {
      geo: tube(
        [
          [x, y - 0.15, z],
          [x + lean[0] * 0.15, y + o.trunk * 0.3, z + lean[1] * 0.15],
          [x + lean[0] * 0.55, y + o.trunk * 0.68, z + lean[1] * 0.55],
          top,
        ],
        [o.r0 * 1.7, o.r0 * 1.2, o.r0 * 1.02, o.r0 * 0.95, o.r0 * 0.9],
        16,
        22,
      ),
      palette: BARK,
      shade: BARK_SHADE,
    },
  ];
  for (let i = 0; i < 3; i++) {
    const ang = rand() * Math.PI * 2;
    const len = o.r0 * (2.2 + rand() * 1.2);
    const ex = x + Math.sin(ang) * len;
    const ez = z + Math.cos(ang) * len;
    parts.push({
      geo: tube(
        [
          [x, y + o.r0 * 1.1, z],
          [x + Math.sin(ang) * len * 0.5, y + o.r0 * 0.45, z + Math.cos(ang) * len * 0.5],
          [ex, a.ground(ex, ez) - 0.04, ez],
        ],
        [o.r0 * 0.6, o.r0 * 0.36, 0.02],
        7,
        5,
      ),
      palette: BARK_SHADE.concat(BARK[0]),
    });
  }
  stipple(a, `${name}:trunk`, parts, g, o.seed + 'k');
  crown(a, name, g, top, o);
  a.block(x, z, o.r0 * 1.2);
  return g;
}

import * as THREE from 'three';
import { ROOM } from './calib';
import { Builder, type Skin } from './geo';

/**
 * Room-only procedural paint and joinery for the parts of the Delft room the canvas never
 * showed: leaded lights, window-light spill, the stained entrance door and its bench.
 * Everything here is local surface texture or real geometry inside the one room.
 */

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const hash = (x: number, y: number, s: number): number => {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Value noise 0..1, periodic over (px, py) lattice cells so tiling textures have no seam. */
function vnoise(x: number, y: number, px: number, py: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const m = (a: number, p: number): number => ((a % p) + p) % p;
  const h = (i: number, j: number): number => hash(m(i, px), m(j, py), seed);
  return lerp(lerp(h(x0, y0), h(x0 + 1, y0), sx), lerp(h(x0, y0 + 1), h(x0 + 1, y0 + 1), sx), sy);
}

/** RGBA texture painted per texel; row 0 is v = 0. */
function paint(w: number, h: number, fn: (u: number, v: number, o: number[]) => void, repeat = false): THREE.DataTexture {
  const data = new Uint8Array(w * h * 4);
  const o = [0, 0, 0, 255];
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      fn((i + 0.5) / w, (j + 0.5) / h, o);
      const k = (j * w + i) * 4;
      data[k] = o[0]; data[k + 1] = o[1]; data[k + 2] = o[2]; data[k + 3] = o[3];
    }
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** A material that owns its procedural texture. */
function owning<T extends THREE.MeshBasicMaterial>(m: T): T {
  m.addEventListener('dispose', () => m.map?.dispose());
  return m;
}

// ---- leaded light --------------------------------------------------------------------------
const PANES: Array<[number, number, number]> = [[240, 233, 212], [220, 228, 206], [210, 221, 230], [238, 224, 190], [226, 230, 222]];

/**
 * One glazed light wm x hm metres: lead cames in a quarry grid with a diamond let into every
 * crossing, old uneven panes that stay translucent so the street beyond shows through.
 */
export function leadedGlass(wm: number, hm: number, seed: number): THREE.MeshBasicMaterial {
  const W = 384, H = Math.round((W * hm) / wm);
  const nx = 4, ny = Math.max(2, Math.round(hm / 0.138));
  const cw = wm / nx, ch = hm / ny, r = 0.03, hw = 0.0032, px = wm / W;
  const map = paint(W, H, (u, v, o) => {
    const x = u * wm, y = v * hm;
    const ix = Math.round(x / cw), iy = Math.round(y / ch);
    const dx = Math.abs(x - ix * cw), dy = Math.abs(y - iy * ch);
    const node = ix > 0 && ix < nx && iy > 0 && iy < ny;
    const l1 = dx + dy;
    let d: number, id: number;
    if (node && l1 < r) {
      d = (r - l1) * 0.707;
      id = 977 + ix * 31 + iy;
    } else {
      d = Math.min(dx, dy);
      if (node) d = Math.min(d, (l1 - r) * 0.707);
      id = Math.floor(x / cw) + 7 * Math.floor(y / ch);
    }
    const k = sstep(hw - px, hw + px, d); // 0 on the came, 1 on glass
    const hp = hash(id, seed, 3), ha = hash(id, seed, 5);
    const c = PANES[Math.floor(hp * PANES.length) % PANES.length];
    const ripple = 0.9 + 0.2 * vnoise(x * 46 + id, y * 17, 64, 64, seed) - 0.08 * vnoise(x * 190, y * 190, 128, 128, seed + 1);
    const grime = 1 - 0.3 * Math.exp(-d / 0.008);
    const lead = 40 + 44 * sstep(0, hw, d) + 14 * vnoise(x * 300, y * 300, 256, 256, 9);
    for (let i = 0; i < 3; i += 1) o[i] = lerp(lead * (i === 2 ? 1.08 : 1), Math.min(255, c[i] * ripple * grime), k);
    o[3] = lerp(255, 255 * Math.min(0.92, 0.5 + 0.22 * ha + 0.3 * (1 - grime)), k);
  });
  return owning(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
}

// ---- window light ----------------------------------------------------------------------------
const sbox = (x: number, a: number, b: number, s: number): number => sstep(a - s, a + s, x) * (1 - sstep(b - s, b + s, x));
const bar = (x: number, pitch: number, s: number): number => {
  const f = Math.abs(((x / pitch) % 1 + 1.5) % 1 - 0.5) * pitch;
  return Math.exp(-((f / s) ** 2));
};

/** Daylight passing the window plane at height yw, depth zw: the glazed lights minus frame and came shadow (cames = its depth). */
export function windowLight(yw: number, zw: number, soft: number, cames = 0.3): number {
  const bays = ROOM.bays as number[][];
  const [lo0, lo1] = ROOM.low as number[];
  const [up0, up1] = ROOM.upp as number[];
  let zi = 0, z0 = 0;
  for (const [a, b] of bays) {
    const s = sbox(zw, a, b, soft);
    if (s > zi) { zi = s; z0 = a; }
  }
  if (zi <= 0) return 0;
  const low = sbox(yw, lo0, lo1, soft), upp = sbox(yw, up0, up1, soft);
  const yi = Math.max(low, upp);
  if (yi <= 0) return 0;
  const lead = 1 - cames * Math.max(bar(yw - (low > upp ? lo0 : up0), 0.147, soft * 0.4), bar(zw - z0, 0.12, soft * 0.4));
  return zi * yi * lead;
}

/** Additive wash of warm light on plaster: intensity(u, v) 0..1 scaled by rgb. */
export function lightSpill(w: number, h: number, rgb: [number, number, number], fn: (u: number, v: number) => number): THREE.MeshBasicMaterial {
  const map = paint(w, h, (u, v, o) => {
    const e = sstep(0, 0.04, u) * sstep(1, 0.96, u) * sstep(0, 0.04, v) * sstep(1, 0.96, v);
    const k = Math.max(0, fn(u, v)) * e * (0.8 + 0.4 * vnoise(u * 14, v * 9, 64, 64, 21)) * (0.94 + 0.12 * vnoise(u * 90, v * 60, 128, 128, 22));
    o[0] = Math.min(255, rgb[0] * k); o[1] = Math.min(255, rgb[1] * k); o[2] = Math.min(255, rgb[2] * k); o[3] = 255;
  });
  return owning(new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
}

// ---- stained joinery ---------------------------------------------------------------------------
const STAIN: [number, number] = [1 / 1.2, 1 / 2.4]; // one mottled sheet per 1.2 m x 2.4 m, grain upright

/** Old dark-stained oak: upright grain, uneven stain and wear.  Tiles without a seam. */
export function stainedWood(): THREE.MeshBasicMaterial {
  const map = paint(512, 1024, (u, v, o) => {
    const fine = vnoise(u * 180, v * 9, 180, 9, 1) - 0.5;
    const mid = vnoise(u * 46, v * 5, 46, 5, 2) - 0.5;
    const figure = vnoise(u * 9 + 2.2 * vnoise(u * 3, v * 5, 3, 5, 7), v * 3, 9, 3, 3) - 0.5;
    const blotch = vnoise(u * 5, v * 9, 5, 9, 4) - 0.5;
    const cloud = vnoise(u * 2, v * 4, 2, 4, 5) - 0.5;
    const pore = vnoise(u * 256, v * 40, 256, 40, 6);
    let l = 1 + 0.18 * fine + 0.2 * mid + 0.26 * figure + 0.6 * blotch + 0.4 * cloud;
    l *= 1 - 0.3 * sstep(0.74, 0.96, pore);
    const warm = 0.5 + blotch + 0.6 * cloud; // thin, worn stain reads lighter and yellower
    o[0] = Math.max(0, Math.min(255, 168 * l * (1 + 0.05 * warm)));
    o[1] = Math.max(0, Math.min(255, 116 * l * (1 + 0.02 * warm)));
    o[2] = Math.max(0, Math.min(255, 58 * l * (1 - 0.14 * warm)));
    o[3] = 255;
  }, true);
  const m = owning(new THREE.MeshBasicMaterial({ map, vertexColors: true }));
  return m;
}

const tone = (k: number, c: [number, number, number] = [1, 0.96, 0.9]): Skin => ({ world: STAIN, tint: [c[0] * k, c[1] * k, c[2] * k] });

/**
 * Entrance door on the wall z = zw (facing -Z into the room): a cased opening, a framed leaf set
 * back inside it with two sunk boarded panels, strap hinges on pintles, a lock plate with a drop ring.
 * Returns the stained joinery (door and bench) as one mesh.
 */
export function buildJoinery(door: [number, number], bench: { x0: number; x1: number; z0: number; z1: number }, zw: number, material: THREE.Material): THREE.Mesh {
  const b = new Builder();
  const [x0, x1] = door;
  const top = 2.0;
  const zCase = zw - 0.085, zLeaf = zw - 0.04, zPanel = zw - 0.026;
  const casing = tone(0.6), stile = tone(0.66), panel = tone(0.54), dark = tone(0.2), shadow = tone(0.3), groove = tone(0.26);
  const iron: Skin = { world: STAIN, tint: [0.07, 0.07, 0.075], flat: true };
  const ironLit: Skin = { world: STAIN, tint: [0.16, 0.155, 0.15], flat: true };

  // casing: jambs, a wider head with a small cap, and the dark rebate the leaf sits in
  b.box(x0 - 0.1, 0, zCase, x0, top + 0.02, zw, casing, 2);
  b.box(x1, 0, zCase, x1 + 0.1, top + 0.02, zw, casing, 2);
  b.box(x0 - 0.115, top + 0.02, zCase - 0.008, x1 + 0.115, top + 0.14, zw, casing, 2);
  b.box(x0 - 0.13, top + 0.14, zCase - 0.022, x1 + 0.13, top + 0.165, zw, tone(0.5));
  b.box(x0, 0, zPanel + 0.008, x1, top + 0.02, zw, dark); // the dark rebate behind the leaf
  b.box(x0, 0, zLeaf - 0.02, x1, 0.022, zw, tone(0.42)); // worn threshold

  // leaf: stiles and rails proud of two sunk panels
  const g = 0.006; // air gap all round
  const lx0 = x0 + g, lx1 = x1 - g, ly0 = 0.026, ly1 = top + 0.02 - g;
  const sw = 0.115;
  const rails: Array<[number, number]> = [[ly0, ly0 + 0.2], [0.86, 1.03], [ly1 - 0.125, ly1]];
  b.box(lx0, ly0, zPanel, lx1, ly1, zw - 0.005, panel, 4);
  b.box(lx0, ly0, zLeaf, lx0 + sw, ly1, zPanel, stile, 3);
  b.box(lx1 - sw, ly0, zLeaf, lx1, ly1, zPanel, tone(0.6), 3);
  rails.forEach(([a, c], i) => b.box(lx0 + sw, a, zLeaf, lx1 - sw, c, zPanel, tone(i === 1 ? 0.7 : 0.63), 2));
  const px0 = lx0 + sw, px1 = lx1 - sw, e = 0.0012;
  for (const [a, c] of [[rails[0][1], rails[1][0]], [rails[1][1], rails[2][0]]]) {
    // boards of the sunk panel, then the shade the proud frame throws across it from the window side
    for (let i = 1; i < 3; i += 1) {
      const gx = px0 + ((px1 - px0) * i) / 3;
      b.box(gx - 0.0025, a, zPanel - e, gx + 0.0025, c, zPanel, groove);
    }
    b.box(px0, c - 0.02, zPanel - e, px1, c, zPanel, shadow);
    b.box(px0, c - 0.045, zPanel - e * 0.5, px1, c - 0.02, zPanel, tone(0.42));
    b.box(px0, a, zPanel - e, px0 + 0.022, c, zPanel, shadow);
    b.box(px0 + 0.022, a, zPanel - e * 0.5, px0 + 0.05, c - 0.02, zPanel, tone(0.43));
    b.box(px1 - 0.007, a, zPanel - e, px1, c - 0.02, zPanel, tone(0.74)); // lit arris facing the window
    b.box(px0 + 0.022, a, zPanel - e, px1 - 0.007, a + 0.006, zPanel, tone(0.7));
  }
  // narrow shadow band where the leaf sits back in the casing (window is toward -X)
  b.box(lx0, ly0, zLeaf - e, lx0 + 0.034, ly1, zLeaf, shadow);
  b.box(lx0 + 0.034, ly0, zLeaf - e * 0.5, lx0 + 0.06, ly1, zLeaf, tone(0.5));
  b.box(lx0, ly1 - 0.03, zLeaf - e, lx1, ly1, zLeaf, shadow);
  b.box(lx0, ly1 - 0.055, zLeaf - e * 0.5, lx1, ly1 - 0.03, zLeaf, tone(0.5));
  b.box(lx1 - 0.008, ly0, zLeaf - e, lx1, ly1 - 0.03, zLeaf, tone(0.42));

  // strap hinges on the +X stile, hung on pintles driven into the casing
  for (const hy of [0.36, 1.66]) {
    const z0 = zLeaf - 0.007;
    b.box(lx1 - 0.15, hy - 0.021, z0, lx1 + 0.004, hy + 0.021, zLeaf, iron);
    b.box(lx1 - 0.27, hy - 0.016, z0 + 0.001, lx1 - 0.15, hy + 0.016, zLeaf, iron);
    b.box(lx1 - 0.35, hy - 0.011, z0 + 0.002, lx1 - 0.27, hy + 0.011, zLeaf, iron);
    b.ellipsoid(V(lx1 - 0.372, hy, zLeaf - 0.002), 0.03, 0.024, 0.004, iron, 8); // spear-leaf end
    b.box(lx1 - 0.15, hy + 0.017, z0 - 0.0005, lx1 + 0.004, hy + 0.021, z0, ironLit);
    for (const nx of [0.04, 0.12, 0.21, 0.31]) b.ellipsoid(V(lx1 - nx, hy, z0), 0.007, 0.007, 0.004, ironLit, 6);
    b.tube(V(x1 + 0.012, hy - 0.04, zCase - 0.012), V(x1 + 0.012, hy + 0.04, zCase - 0.012), 0.012, 0.012, iron, 8, 1); // knuckle
    b.box(x1 - 0.002, hy - 0.018, zCase - 0.01, x1 + 0.06, hy + 0.018, zCase, iron);
    b.ellipsoid(V(x1 + 0.012, hy + 0.043, zCase - 0.012), 0.013, 0.008, 0.013, ironLit, 6);
  }
  // lock plate with keyhole and drop ring on the window-side stile
  const kx = lx0 + sw * 0.52, ky = 1.085, zk = zLeaf - 0.006;
  b.box(kx - 0.04, ky - 0.085, zk, kx + 0.04, ky + 0.085, zLeaf, iron);
  b.box(kx - 0.04, ky + 0.081, zk - 0.0005, kx + 0.04, ky + 0.085, zk, ironLit);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.ellipsoid(V(kx + sx * 0.03, ky + sy * 0.074, zk), 0.005, 0.005, 0.003, ironLit, 6);
  b.box(kx - 0.004, ky + 0.03, zk - 0.0006, kx + 0.004, ky + 0.056, zk, { world: STAIN, tint: [0.01, 0.01, 0.01], flat: true });
  b.ellipsoid(V(kx, ky + 0.058, zk - 0.0003), 0.008, 0.008, 0.001, { world: STAIN, tint: [0.01, 0.01, 0.01], flat: true }, 8);
  b.ellipsoid(V(kx, ky - 0.012, zk - 0.004), 0.013, 0.013, 0.008, ironLit, 8); // boss
  const rc = V(kx, ky - 0.047, zk - 0.011), rr = 0.034;
  for (let i = 0; i < 14; i += 1) {
    const a0 = (i / 14) * Math.PI * 2, a1 = ((i + 1) / 14) * Math.PI * 2;
    b.tube(V(rc.x + rr * Math.sin(a0), rc.y + rr * Math.cos(a0), rc.z), V(rc.x + rr * Math.sin(a1), rc.y + rr * Math.cos(a1), rc.z), 0.0055, 0.0055, i > 3 && i < 10 ? iron : ironLit, 6, 1);
  }

  // bench: plank top on turned legs with a low stretcher
  const top0 = 0.43, bt = tone(0.5), bl = tone(0.42);
  b.box(bench.x0, top0, bench.z0, bench.x1, top0 + 0.045, bench.z1, bt, 3);
  b.box(bench.x0 + 0.05, top0 - 0.075, bench.z0 + 0.035, bench.x1 - 0.05, top0, bench.z0 + 0.055, bl);
  b.box(bench.x0 + 0.05, top0 - 0.075, bench.z1 - 0.055, bench.x1 - 0.05, top0, bench.z1 - 0.035, bl);
  const turned: Array<[number, number]> = [[0.026, 0], [0.03, 0.03], [0.02, 0.05], [0.027, 0.07], [0.027, 0.2], [0.018, 0.215], [0.033, 0.25], [0.035, 0.29], [0.022, 0.335], [0.028, 0.35], [0.028, top0 - 0.075]];
  const feet: Array<[number, number]> = [];
  for (const lx of [bench.x0 + 0.085, bench.x1 - 0.085]) {
    for (const lz of [bench.z0 + 0.045, bench.z1 - 0.045]) {
      b.lathe(turned, () => [lx, lz], bl, { seg: 10, sub: 1 });
      b.box(lx - 0.028, 0.105, lz - 0.028, lx + 0.028, 0.175, lz + 0.028, bl);
      b.box(lx - 0.03, top0 - 0.075, lz - 0.03, lx + 0.03, top0, lz + 0.03, bl);
      feet.push([lx, lz]);
    }
    b.box(lx - 0.012, 0.12, bench.z0 + 0.045, lx + 0.012, 0.16, bench.z1 - 0.045, bl);
  }
  b.box(feet[0][0], 0.12, (bench.z0 + bench.z1) / 2 - 0.012, feet[2][0], 0.16, (bench.z0 + bench.z1) / 2 + 0.012, bl);
  return b.build(material, 'stained-joinery');
}

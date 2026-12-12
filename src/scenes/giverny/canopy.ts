import * as THREE from 'three';
import type { Textures } from './assets';
import { inFrame } from './calib';
import { C, Mesher, clamp, lerp, mixC, mulC, noise, rng, smooth, type RGB } from './geo';
import { BOUNDS, SKY_GAPS, type Tree } from './layout';

/**
 * The roof of leaves over the water garden, built as boughs rather than a sheet.
 *
 * Every tree throws a few long boughs out over the paths (willows arching and dropping at the
 * tips, the lime and poplars climbing), each forking once or twice. Leaves gather in clumps along
 * the outer half of every bough and at each fork's tip, so the roof is a set of overlapping masses
 * with the light-filled sky open between them, densest near the trunks and thinning over the paths
 * and the water. A few more trees stand outside the hedges, their boughs reaching in over the walk.
 *
 * Colour is Monet's under-leaf light rather than a uniform green: each leaf card is the atlas's
 * own brushwork with most of its chroma removed, re-tinted per card. Faces turned to the sun and
 * the sky are silvered yellow-green; undersides and the hearts of clumps break into viridian and
 * blue-violet; a few clumps are wholly cool, a few carry a warm ochre or lilac touch.
 */

/** Where a tree's trunk tops out (from plants.ts, which owns the trunk tube). */
export interface TrunkTop { tree: Tree; base: THREE.Vector3; top: THREE.Vector3 }

interface Card { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3; c: RGB }

// sun high over the painter's left shoulder (as the scene's key light)
const SUN = new THREE.Vector3(-0.38, 0.86, 0.26).normalize();

// tints, sRGB in: the card shader divides out the atlas's mean, so a tint is the card's colour
const T = {
  violet: C(0.42, 0.41, 0.58),
  blueShade: C(0.3, 0.42, 0.5),
  viridian: C(0.2, 0.4, 0.38),
  deep: C(0.24, 0.36, 0.24),
  mid: C(0.38, 0.54, 0.3),
  moss: C(0.54, 0.62, 0.36),
  silver: C(0.7, 0.77, 0.64),
  pearl: C(0.8, 0.83, 0.78),
  sunlit: C(0.72, 0.8, 0.42),
  ochre: C(0.8, 0.66, 0.34),
  lilac: C(0.66, 0.58, 0.72),
};

/** Extra trees beyond the hedges (out of bounds, never walked to): their boughs reach in over the walk. */
const OUTSIDE: Tree[] = [
  { id: 'out-west-a', x: -13.6, z: 1.8, kind: 'broadleaf', r: 0.36, crown: 6.0, top: 9.6 },
  { id: 'out-west-b', x: -13.2, z: -12.5, kind: 'willow', r: 0.38, crown: 6.2, top: 9.0 },
  { id: 'out-east-a', x: 13.4, z: 4.6, kind: 'broadleaf', r: 0.34, crown: 6.3, top: 9.8 },
  { id: 'out-east-b', x: 13.8, z: -12.0, kind: 'broadleaf', r: 0.32, crown: 6.0, top: 9.4 },
  { id: 'out-north-w', x: -12.6, z: -21.8, kind: 'willow', r: 0.4, crown: 6.4, top: 9.2 },
  { id: 'out-north-e', x: 12.4, z: -21.2, kind: 'broadleaf', r: 0.36, crown: 6.2, top: 9.6 },
  { id: 'out-south-w', x: -6.4, z: 12.6, kind: 'broadleaf', r: 0.36, crown: 5.8, top: 9.2 },
  { id: 'out-south-e', x: 7.2, z: 12.8, kind: 'willow', r: 0.38, crown: 6.0, top: 8.8 },
];

/** Card material: the atlas's brushwork kept for value, most of its chroma removed, so the instance tint is the colour. */
function leafMaterial(tex: THREE.Texture): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#ifdef USE_MAP
        vec4 sampledDiffuseColor = texture2D( map, vMapUv );
        float leafL = dot( sampledDiffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
        // 0.186: the mean linear luminance of the atlas's leaf pixels
        sampledDiffuseColor.rgb = mix( vec3( leafL ), sampledDiffuseColor.rgb, 0.3 ) / 0.186;
        diffuseColor *= sampledDiffuseColor;
      #endif`,
    );
  };
  m.customProgramCacheKey = () => 'giverny-leaf-desat';
  return m;
}

export interface Canopy {
  group: THREE.Group;
  materials: THREE.Material[];
  counts: Record<string, number>;
}

export function buildCanopy(tex: Textures, barkMat: THREE.Material, tops: TrunkTop[]): Canopy {
  const group = new THREE.Group();
  group.name = 'canopy';
  const r = rng(1899 * 7 + 3);
  const wood = new Mesher();
  const cards: Card[][] = [[], [], [], []];
  const BARK = C(0.4, 0.33, 0.32), MOSS = C(0.36, 0.42, 0.26), LILAC = C(0.52, 0.46, 0.54);
  const bark = (seed: number, lift = 0) => (s: number, a: number): RGB => {
    const n = noise(a * 5 + seed, s * 9 + seed * 3);
    const lit = 0.72 + 0.42 * Math.max(0, Math.cos((a - 0.3) * 6.283)) + lift * s;
    return mulC(n > 0.62 ? mixC(BARK, MOSS, 0.75) : n < 0.32 ? mixC(BARK, LILAC, 0.65) : BARK, lit);
  };

  const gapAt = (x: number, z: number, pad: number): number => {
    let k = 0;
    for (const g of SKY_GAPS) k = Math.max(k, 1 - smooth((Math.hypot(x - g.x, z - g.z) - g.r * 0.5) / (g.r * 0.7 + pad)));
    return k;
  };
  // nothing of the roof may come down into the canvas: the opening shows bridge, bank and hedge
  const seen = (x: number, y: number, z: number): boolean => inFrame(x, y, z, 60);

  /** One clump of leaves around (cx, cy, cz): a lumpy flattened mass, its own temperature. */
  const clump = (cx: number, cy: number, cz: number, rad: number, density: number, cool: number): void => {
    const n = Math.round(rad * rad * 5 * density + 2);
    const warm = r() < 0.12 ? T.ochre : r() < 0.25 ? T.lilac : null;
    const flat = lerp(0.5, 0.75, r());
    for (let i = 0; i < n; i += 1) {
      const a = r() * 6.283, up = lerp(-0.85, 1, r());
      const h = Math.sqrt(Math.max(0, 1 - up * up));
      const dir = new THREE.Vector3(Math.cos(a) * h, up, Math.sin(a) * h);
      // lumpy surface: leaves gather at the edge of the mass, a few inside
      const lump = 0.75 + 0.45 * noise(cx * 1.3 + dir.x * 2.2 + 11, cz * 1.3 + dir.z * 2.2 + dir.y * 1.7);
      const d = rad * lump * lerp(0.45, 1.0, Math.sqrt(r()));
      const x = cx + dir.x * d, y = cy + dir.y * d * flat, z = cz + dir.z * d;
      const size = lerp(0.85, 1.55, r()) * lerp(0.75, 1.15, rad / 1.8);
      if (gapAt(x, z, 0) > 0.75 + r() * 0.25) continue;
      if (seen(x, y - size * 0.5, z) || seen(x, y, z)) continue;
      // most leaves lie near level (the roof seen from beneath), the rest turned outward with the mass
      const nrm = (r() < 0.55 ? new THREE.Vector3(dir.x * 0.5, 1, dir.z * 0.5) : dir.clone()).add(new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.1)).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), nrm).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), r() * 6.283));
      // light: the sun side and the crown's top silvered, the underside and heart in coloured shade
      const depth = 1 - d / (rad * 1.2);
      const lit = clamp(0.6 + 0.36 * dir.dot(SUN) + 0.2 * dir.y - 0.3 * depth + (noise(x * 0.9 + 5, z * 0.9 + y * 0.7) - 0.5) * 0.65 - cool * 0.25, 0, 1);
      let c: RGB;
      if (lit < 0.14) c = mixC(T.violet, T.blueShade, lit / 0.14);
      else if (lit < 0.34) c = mixC(T.blueShade, r() < 0.5 ? T.viridian : T.deep, (lit - 0.14) / 0.2);
      else if (lit < 0.54) c = mixC(T.deep, T.mid, (lit - 0.34) / 0.2);
      else if (lit < 0.74) c = mixC(T.mid, T.moss, (lit - 0.54) / 0.2);
      else c = mixC(T.moss, r() < 0.5 ? T.silver : T.sunlit, (lit - 0.74) / 0.26);
      const f = r();
      if (f < 0.06) c = mixC(c, T.pearl, 0.7); // the silver glint of a turned leaf
      else if (f < 0.15 && lit < 0.55) c = mixC(c, r() < 0.6 ? T.violet : T.blueShade, 0.65); // broken violet in the shade
      else if (f < 0.19 && warm) c = mixC(c, warm, 0.6);
      c = mulC(c, lerp(0.88, 1.12, r()));
      cards[Math.floor(r() * 4) % 4].push({ p: new THREE.Vector3(x, y, z), q, s: new THREE.Vector3(size, size * lerp(0.8, 1.05, r()), 1), c });
    }
  };

  /** A bough from `from`: rises, reaches out at azimuth `az`, the willow's tips falling; forks once or twice. */
  const bough = (tr: Tree, from: THREE.Vector3, az: number, reach: number, rise: number, r0: number, cool: number, depthLeft: number): void => {
    const willow = tr.kind === 'willow';
    const pts: THREE.Vector3[] = [], rad: number[] = [];
    const K = 7;
    const bend = (r() - 0.5) * 0.5;
    const kink = r() * 6.283;
    for (let i = 0; i <= K; i += 1) {
      const q = i / K;
      // a bough is never ruled: it bends in plan and kinks a little at each knot
      const a = az + bend * q * q + 0.12 * Math.sin(q * 9 + kink) * q;
      const y = willow ? from.y + rise * Math.sin(q * 2.4) * (1 - 0.25 * q) : from.y + rise * (1 - (1 - q) * (1 - q));
      pts.push(new THREE.Vector3(from.x + Math.cos(a) * reach * q, y + 0.18 * Math.sin(q * 11 + kink) * q, from.z + Math.sin(a) * reach * q));
      rad.push(r0 * lerp(1, 0.18, Math.pow(q, 0.8)));
    }
    wood.tube(pts, rad, 6, bark(az * 3 + reach, 0.25));
    // leaves on the outer two thirds, clumps spaced along the bough, the largest at its end
    const step = lerp(1.1, 1.6, r());
    for (let s = reach * 0.38; s <= reach + 0.01; s += step) {
      const q = s / reach;
      const i = Math.min(K - 1, Math.floor(q * K));
      const p = pts[i].clone().lerp(pts[i + 1], q * K - i);
      // varied density: thick near the tree, thinner out over the paths; noise opens chance gaps
      const thin = noise(p.x * 0.23 + 41, p.z * 0.23 + 7);
      if (thin > 0.74 && q < 0.95) continue;
      const crad = lerp(0.9, 1.6, q) * lerp(0.8, 1.2, r()) * (depthLeft === 0 ? 0.8 : 1);
      clump(p.x + (r() - 0.5) * 0.5, p.y + crad * 0.25, p.z + (r() - 0.5) * 0.5, crad, lerp(1.0, 0.65, thin), cool);
    }
    if (depthLeft <= 0) return;
    const forks = 1 + (r() < 0.55 ? 1 : 0);
    for (let k = 0; k < forks; k += 1) {
      const q = lerp(0.45, 0.75, r());
      const i = Math.floor(q * K);
      const at = pts[i].clone();
      const side = k === 0 ? (r() < 0.5 ? -1 : 1) : -1;
      bough(tr, at, az + side * lerp(0.45, 0.9, r()), reach * lerp(0.35, 0.55, r()), willow ? lerp(0.2, 0.7, r()) : lerp(0.5, 1.3, r()), rad[i] * 0.75, cool, depthLeft - 1);
    }
  };

  const trunks: TrunkTop[] = [...tops];
  // the outside trees bring their own trunks, mostly hidden by the hedges
  for (const tr of OUTSIDE) {
    const base = new THREE.Vector3(tr.x, -0.3, tr.z);
    const top = new THREE.Vector3(tr.x + (r() - 0.5) * 0.8, tr.crown + 0.4, tr.z + (r() - 0.5) * 0.8);
    const pts: THREE.Vector3[] = [], rad: number[] = [];
    for (let i = 0; i <= 6; i += 1) {
      const q = i / 6;
      pts.push(base.clone().lerp(top, q).add(new THREE.Vector3(0.15 * Math.sin(q * 5 + tr.x), 0, 0.12 * Math.cos(q * 4 + tr.z))));
      rad.push(tr.r * lerp(1.3, 0.45, q));
    }
    wood.tube(pts, rad, 8, bark(tr.x * 1.7 + tr.z));
    trunks.push({ tree: tr, base, top });
  }

  const cx = (BOUNDS.x0 + BOUNDS.x1) / 2, cz = (BOUNDS.z0 + BOUNDS.z1) / 2;
  trunks.forEach(({ tree: tr, top }, ti) => {
    const willow = tr.kind === 'willow';
    const inward = Math.atan2(cz - tr.z, cx - tr.x);
    const outside = Math.abs(tr.x) > BOUNDS.x1 || tr.z < BOUNDS.z0 - 2 || tr.z > BOUNDS.z1 + 1;
    const n = outside ? 3 : willow ? 5 : 4;
    // per-tree temperature: some crowns stand in cooler light than others
    const cool = clamp(noise(ti * 1.7 + 3, 9.1) * 1.2 - 0.25, 0, 1);
    for (let b = 0; b < n; b += 1) {
      // half the boughs lean in over the walk, the rest go every way around the crown
      const az = b < Math.ceil(n / 2) ? inward + (r() - 0.5) * 1.5 : (b / n) * 6.283 + r() * 1.2;
      const reach = (outside ? lerp(6.5, 9.0, r()) : lerp(4.2, 7.5, r())) * (willow ? 1.0 : 0.9);
      const rise = willow ? lerp(1.4, 2.4, r()) : lerp(2.0, 3.4, r());
      const from = top.clone().add(new THREE.Vector3(0, lerp(-0.9, 0.1, r()), 0));
      bough(tr, from, az, reach, rise, tr.r * 0.55, cool, 1);
    }
    // the crown's own head of leaves over the trunk
    for (let k = 0; k < (willow ? 3 : 4); k += 1) {
      const a = r() * 6.283, d = lerp(0.4, 1.8, r());
      clump(top.x + Math.cos(a) * d, tr.top - lerp(0.2, 1.6, r()), top.z + Math.sin(a) * d, lerp(1.2, 1.8, r()), 1.0, cool);
    }
  });

  const woodMesh = new THREE.Mesh(wood.build(), barkMat);
  woodMesh.name = 'boughs';
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  group.add(woodMesh);

  const leafMat = leafMaterial(tex.leaves);
  const cell = (u0: number, v0: number, u1: number, v1: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(1, 1);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, lerp(u0, u1, uv.getX(i)), lerp(v0, v1, uv.getY(i)));
    return g;
  };
  const geos = [cell(0.5, 0.5, 0.75, 1), cell(0.75, 0.5, 1, 1), cell(0.5, 0, 0.75, 0.5), cell(0.75, 0, 1, 0.5)];
  const M = new THREE.Matrix4();
  const col = new THREE.Color();
  cards.forEach((list, i) => {
    const mesh = new THREE.InstancedMesh(geos[i], leafMat, list.length);
    mesh.name = 'canopy-leaves-' + i;
    list.forEach((c, k) => {
      M.compose(c.p, c.q, c.s);
      mesh.setMatrixAt(k, M);
      mesh.setColorAt(k, col.setRGB(c.c[0], c.c[1], c.c[2]));
    });
    mesh.castShadow = true;
    group.add(mesh);
  });
  return { group, materials: [leafMat], counts: { canopyLeaves: cards.reduce((a, l) => a + l.length, 0), boughTrees: trunks.length } };
}

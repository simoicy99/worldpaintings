import * as THREE from 'three';

/**
 * The skull as a signed distance field, meshed with surface nets.
 *
 * Local frame in metres: +x forward out of the face, +y up, +z the skull's own left side. The
 * painted skull has no lower jaw. It rests on its upper teeth on the papers, with its large
 * braincase raised behind.
 *
 * Parts: the braincase as one continuous warped vault (no lobes): the occiput rolling down to the
 * nape, the nuchal plane sloping to the foramen magnum with its condyles, temporal planes drawn in
 * below the temporal lines, mastoids and ear openings; the
 * supraorbital ridge; two orbits hollowed 0.35 m deep; the pear-shaped nasal aperture and its
 * cavity; the cheekbones, and the zygomatic arches standing free of the braincase over the
 * temporal hollow; the maxilla with its alveolar arch; and separate upper teeth, with gaps where
 * the painting shows them missing.
 */

type V = [number, number, number];

const sdEll = (px: number, py: number, pz: number, c: V, r: V): number => {
  const x = (px - c[0]) / r[0];
  const y = (py - c[1]) / r[1];
  const z = (pz - c[2]) / r[2];
  const k0 = Math.sqrt(x * x + y * y + z * z);
  const k1 = Math.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2);
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(r[0], r[1], r[2]);
};

const sdCap = (px: number, py: number, pz: number, a: V, b: V, r: number): number => {
  const pax = px - a[0];
  const pay = py - a[1];
  const paz = pz - a[2];
  const bax = b[0] - a[0];
  const bay = b[1] - a[1];
  const baz = b[2] - a[2];
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
};

const smin = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

/** upper teeth: position along the arch (-1 far side … 0 front … 1 near side), present or lost */
const TEETH: Array<{ s: number; r: V; lost?: boolean }> = [
  { s: -0.98, r: [0.062, 0.07, 0.058] },
  { s: -0.82, r: [0.06, 0.07, 0.056] },
  { s: -0.66, r: [0.052, 0.072, 0.05], lost: true },
  { s: -0.52, r: [0.046, 0.075, 0.046] },
  { s: -0.38, r: [0.044, 0.08, 0.04] },
  { s: -0.24, r: [0.04, 0.078, 0.036], lost: true },
  { s: -0.09, r: [0.034, 0.08, 0.042] },
  { s: 0.07, r: [0.034, 0.08, 0.042] },
  { s: 0.22, r: [0.04, 0.078, 0.036] },
  { s: 0.36, r: [0.044, 0.082, 0.042] },
  { s: 0.5, r: [0.048, 0.078, 0.048] },
  { s: 0.64, r: [0.054, 0.074, 0.054] },
  { s: 0.8, r: [0.062, 0.07, 0.06] },
  { s: 0.96, r: [0.062, 0.068, 0.058], lost: true },
];

const toothAt = (s: number): V => [0.8 - 0.4 * s * s, -0.735, 0.31 * s];

const sstep = (e0: number, e1: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The vault as ONE closed surface: a single superellipsoid whose domain is smoothly warped (no
 * union of globes, so no crease or seam can form between lobes). Seen from the side it is a long
 * ovoid whose back rolls down into the occiput and tucks toward the nape; seen from behind it is a
 * rounded pentagon (broadest at the parietal eminences, walls falling nearly straight over the
 * temporal planes); seen from above it widens steadily from the narrow frontal to the parietals.
 */
const VAULT = { c: [-0.22, 0.13, 0] as V, r: [0.98, 0.62, 0.705] as V, m: 2.45 };

function vaultField(x: number, y: number, z: number): number {
  const u = (x - VAULT.c[0]) / VAULT.r[0];
  // the occiput rolls down behind: the back of the ovoid is carried lower toward the nape
  const droop = 0.1 * sstep(-0.25, -1.05, u);
  const Y = (y + droop - VAULT.c[1]) / VAULT.r[1];
  // width: the parietal eminences broadest a little behind the middle and high, the frontal narrower,
  // the walls drawn in over the temporal planes below the temporal lines (more so toward the face)
  let w = 1 + 0.045 * Math.exp(-(((u + 0.3) / 0.5) ** 2)) * sstep(-0.5, 0.35, Y) - 0.085 * sstep(0.05, 0.95, u);
  w *= 1 - 0.1 * sstep(0.15, -0.75, Y) * (0.45 + 0.55 * sstep(-0.7, 0.4, u));
  const Z = z / (VAULT.r[2] * w);
  const m = VAULT.m;
  const yz = (Math.abs(Y) ** m + Math.abs(Z) ** m) ** (1 / m);
  return Math.hypot(u, yz) - 1;
}

/** the vault field scaled to metres (first-order distance), so blends keep their size */
function sdVault(x: number, y: number, z: number): number {
  const f = vaultField(x, y, z);
  if (f > 0.35) return f * 0.6;
  const e = 0.004;
  const gx = vaultField(x + e, y, z) - vaultField(x - e, y, z);
  const gy = vaultField(x, y + e, z) - vaultField(x, y - e, z);
  const gz = vaultField(x, y, z + e) - vaultField(x, y, z - e);
  const g = Math.hypot(gx, gy, gz) / (2 * e);
  return f / Math.max(g, 1e-3);
}

/** height of the cranial base under x: level behind the face, rising along the nuchal plane to the inion */
const baseY = (x: number): number => -0.38 + 0.3 * Math.max(0, (-0.36 - x) / 0.84) ** 1.35;

function skullSdf(x: number, y: number, z: number): number {
  // far outside everything: the bounding box is distance enough (keeps the grid pass quick)
  const bound = Math.max(Math.abs(x + 0.12) - 1.16, Math.abs(y + 0.03) - 0.85, Math.abs(z) - 0.8);
  if (bound > 0.08) return bound;
  const az = Math.abs(z);
  let d = sdVault(x, y, z);
  // a full, rounded frontal bone, as painted, swept smoothly into the vault
  d = smin(d, sdEll(x, y, z, [0.42, 0.2, 0], [0.4, 0.43, 0.58]), 0.24);
  // the cranial base: level behind the face, then the nuchal plane sloping up and back to the
  // inion, cut with a broad rounding so the occiput turns under continuously
  d = smax(d, baseY(x) - y, 0.13);
  // the external occipital protuberance and the superior nuchal lines: low relief on the one surface
  d = smin(d, sdEll(x, y, z, [-1.13, -0.07, 0], [0.06, 0.05, 0.09]), 0.06);
  d = smin(d, sdCap(x, y, az, [-1.12, -0.07, 0.04], [-0.86, -0.17, 0.4], 0.011), 0.06);
  // foramen magnum: an oval opening in the base, the occipital condyles flanking its front half
  const fy = baseY(-0.46);
  d = smin(d, sdEll(x, y, az, [-0.33, fy - 0.01, 0.135], [0.1, 0.045, 0.05]), 0.03);
  d = smax(d, -sdEll(x, y, z, [-0.47, fy + 0.02, 0], [0.18, 0.12, 0.13]), 0.03);
  // the mastoids: blunt cones behind the ear openings, grown out of the side wall
  d = smin(d, sdCap(x, y, az, [-0.45, -0.2, 0.42], [-0.38, -0.4, 0.4], 0.055), 0.14);
  d = smax(d, -sdEll(x, y, az, [-0.2, -0.27, 0.5], [0.045, 0.055, 0.12]), 0.02);
  // bone is never turned smooth: shallow undulations and the faint temporal lines over the vault
  const back = Math.max(0, Math.min(1, (0.15 - x) / 0.45));
  if (back > 0) {
    const n =
      Math.sin(x * 23 + 1.3) * Math.sin(y * 19 + 0.4) * Math.sin(z * 21 + 2.1) +
      0.35 * Math.sin(x * 37 + 2.7) * Math.sin(y * 31 + 1.9) * Math.sin(z * 35 + 0.6);
    const temporal = Math.max(0, 1 - Math.abs(Math.hypot((x + 0.2) / 0.78, (y + 0.08) / 0.6) - 1) / 0.035) * sstep(0.3, 0.45, az);
    d += back * (0.0009 * n - 0.003 * temporal);
  }
  // forehead into the brow ridge (glabella forward at the midline)
  d = smin(d, sdCap(x, y, az, [0.74, 0.03, 0], [0.67, 0.03, 0.3], 0.065), 0.1);
  // midface, cheekbones, maxilla
  d = smin(d, sdEll(x, y, z, [0.5, -0.34, 0], [0.36, 0.33, 0.45]), 0.13);
  d = smin(d, sdEll(x, y, az, [0.5, -0.37, 0.44], [0.17, 0.13, 0.13]), 0.07);
  d = smin(d, sdEll(x, y, z, [0.57, -0.6, 0], [0.3, 0.14, 0.355]), 0.08);
  // temporal hollow between the braincase and the arch, then the arch itself, standing free
  d = smax(d, -sdEll(x, y, az, [0.16, -0.31, 0.5], [0.24, 0.11, 0.075]), 0.04);
  // the arch is a thin upright bar of bone (taller than thick), rooted behind above the ear opening
  const arch = Math.min(
    sdCap(x, y, az, [0.46, -0.37, 0.55], [-0.13, -0.31, 0.485], 0.032),
    sdCap(x, y, az, [0.44, -0.398, 0.55], [-0.08, -0.338, 0.5], 0.032),
  );
  d = smin(d, arch, 0.05);
  // orbits: deep hollows opening forward and a little outward, rims rounded
  d = smax(d, -sdEll(x, y, az, [0.69, -0.12, 0.25], [0.28, 0.175, 0.165]), 0.035);
  // nasal aperture (pear-shaped) and cavity
  d = smax(d, -sdEll(x, y, z, [0.82, -0.41, 0], [0.18, 0.125, 0.085]), 0.03);
  d = smax(d, -sdEll(x, y, z, [0.8, -0.31, 0], [0.15, 0.06, 0.05]), 0.02);
  // underside of the maxilla: the palate is hollow behind the teeth
  d = smax(d, -sdEll(x, y, z, [0.42, -0.76, 0], [0.3, 0.08, 0.24]), 0.03);
  // teeth
  if (y > -0.58 || x < 0.25) return d;
  let t = Infinity;
  for (const tooth of TEETH) {
    if (tooth.lost) continue;
    const c = toothAt(tooth.s);
    t = Math.min(t, sdEll(x, y, z, c, tooth.r));
  }
  d = smin(d, t, 0.025);
  return d;
}

/** surface nets over the field: one vertex per surface cell, quads across sign changes */
function surfaceNets(f: (x: number, y: number, z: number) => number, lo: V, hi: V, cell: number): THREE.BufferGeometry {
  const nx = Math.ceil((hi[0] - lo[0]) / cell);
  const ny = Math.ceil((hi[1] - lo[1]) / cell);
  const nz = Math.ceil((hi[2] - lo[2]) / cell);
  const sx = nx + 1;
  const sy = ny + 1;
  const val = new Float32Array(sx * sy * (nz + 1));
  for (let k = 0; k <= nz; k++)
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) val[i + sx * (j + sy * k)] = f(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
  const at = (i: number, j: number, k: number) => val[i + sx * (j + sy * k)];
  const vid = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const corners = [
    [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
  ];
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          cv[c] = at(i + corners[c][0], j + corners[c][1], k + corners[c][2]);
          if (cv[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let ax = 0;
        let ay = 0;
        let az = 0;
        let n = 0;
        for (const [a, b] of edges) {
          const va = cv[a];
          const vb = cv[b];
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          ax += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
          ay += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
          az += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
          n++;
        }
        vid[i + nx * (j + ny * k)] = pos.length / 3;
        pos.push(lo[0] + (i + ax / n) * cell, lo[1] + (j + ay / n) * cell, lo[2] + (k + az / n) * cell);
      }
  const idx: number[] = [];
  const cid = (i: number, j: number, k: number) => vid[i + nx * (j + ny * k)];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz; k++)
    for (let j = 1; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        // x edge from (i, j, k) to (i + 1, j, k): cells around it share j-1..j, k-1..k
        const a = at(i, j, k) < 0;
        if (a === at(i + 1, j, k) < 0) continue;
        quad(cid(i, j - 1, k - 1), cid(i, j, k - 1), cid(i, j, k), cid(i, j - 1, k), !a);
      }
  for (let k = 1; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 1; i < nx; i++) {
        const a = at(i, j, k) < 0;
        if (a === at(i, j + 1, k) < 0) continue;
        quad(cid(i - 1, j, k - 1), cid(i - 1, j, k), cid(i, j, k), cid(i, j, k - 1), !a);
      }
  for (let k = 0; k < nz; k++)
    for (let j = 1; j < ny; j++)
      for (let i = 1; i < nx; i++) {
        const a = at(i, j, k) < 0;
        if (a === at(i, j, k + 1) < 0) continue;
        quad(cid(i - 1, j - 1, k), cid(i, j - 1, k), cid(i, j, k), cid(i - 1, j, k), !a);
      }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // normals from the field itself (smoother than face averaging)
  const nrm = new Float32Array(pos.length);
  const e = cell * 0.5;
  for (let v = 0; v < pos.length; v += 3) {
    const [x, y, z] = [pos[v], pos[v + 1], pos[v + 2]];
    const gx = f(x + e, y, z) - f(x - e, y, z);
    const gy = f(x, y + e, z) - f(x, y - e, z);
    const gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    nrm[v] = gx / l;
    nrm[v + 1] = gy / l;
    nrm[v + 2] = gz / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  return g;
}

/** skull geometry in its local frame */
export function skullGeometry(cell = 0.017): THREE.BufferGeometry {
  return surfaceNets(skullSdf, [-1.3, -0.9, -0.84], [1.06, 0.84, 0.84], cell);
}

/** local landmark points (used for marks and placement) */
export const SKULL_LOCAL = {
  /** centre of the orbit on the skull's right side, which faces the painter */
  nearOrbit: new THREE.Vector3(0.7, -0.12, -0.25),
  /** deepest point of that orbit */
  orbitFloor: new THREE.Vector3(0.47, -0.13, -0.25),
  nasal: new THREE.Vector3(0.84, -0.4, 0),
  teethNear: new THREE.Vector3(...toothAt(-0.82)),
  teethFront: new THREE.Vector3(...toothAt(0)),
  crown: new THREE.Vector3(-0.16, 0.73, 0),
};

/** lowest points of the teeth that touch the papers, in local coordinates */
export function teethTips(): THREE.Vector3[] {
  return TEETH.filter((t) => !t.lost).map((t) => {
    const c = toothAt(t.s);
    return new THREE.Vector3(c[0], c[1] - t.r[1], c[2]);
  });
}

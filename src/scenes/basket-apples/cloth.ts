import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { delaunay, inside } from '../../atelier/relief';
import { addMesh, along, clamp, col, DepthPass, Eye, fbm, Geo, lineDistance, paintedMaterial, smooth, type Sampler } from './paint';
import { blockCircle, clothGround, EDGE, LEVEL } from './plan';
import { CLOTH, CLOTH_HEM, CLOTH_TABLE_FROM, CLOTH_TABLE_TO } from './trace';

type P2 = [number, number];

interface Ridge {
  pts: P2[];
  /** height along the ridge: (t, h) pairs */
  h: P2[];
  w: number;
  /** walked on: part of the ground the visitor's eye follows */
  broad?: boolean;
}

/**
 * Folds of the cloth on the table, placed from the painting: the high bunched crest
 * against the bottle, the ridge running from it toward the front left, the rolled
 * left lobe, ridges either side of the red apple, the folded flap on the right with
 * its creased hem, and a broad swell where the cloth rolls over the front edge.
 */
const RIDGES: Ridge[] = [
  { pts: [[-0.68, -4.7], [-0.42, -4.72], [-0.2, -4.77], [-0.02, -4.84]], h: [[0, 0.12], [0.33, 0.4], [0.6, 0.46], [1, 0.2]], w: 0.34 },
  { pts: [[-0.36, -4.97], [-0.05, -5.02]], h: [[0, 0.22], [1, 0.16]], w: 0.2 },
  { pts: [[-0.52, -4.5], [-0.76, -4.1], [-0.98, -3.74]], h: [[0, 0.2], [1, 0.07]], w: 0.22 },
  { pts: [[-1.24, -3.98], [-1.37, -3.4], [-1.42, -2.9]], h: [[0, 0.09], [0.5, 0.13], [1, 0.1]], w: 0.16 },
  { pts: [[-1.14, -3.76], [-0.98, -3.32]], h: [[0, 0.06], [1, 0.08]], w: 0.18 },
  { pts: [[-0.56, -3.78], [-0.42, -3.26], [-0.3, -2.76]], h: [[0, 0.1], [0.5, 0.15], [1, 0.08]], w: 0.2 },
  { pts: [[-0.7, -2.68], [0.25, -2.72]], h: [[0, 0.05], [1, 0.06]], w: 0.36, broad: true },
  { pts: [[0.18, -3.62], [0.63, -3.34], [0.84, -3.22], [1.17, -3.44], [1.5, -3.78]], h: [[0, 0.06], [0.4, 0.12], [1, 0.08]], w: 0.13 },
  { pts: [[0.3, -3.96], [0.8, -3.7], [1.3, -3.96]], h: [[0, 0.05], [1, 0.06]], w: 0.26, broad: true },
  { pts: [[0.02, -4.22], [0.24, -3.76], [0.3, -3.34]], h: [[0, 0.07], [0.5, 0.12], [1, 0.06]], w: 0.2 },
];

function ridgeAt(r: Ridge, x: number, z: number): number {
  const { d, t } = lineDistance(r.pts, x, z);
  if (d >= r.w) return 0;
  const k = Math.cos((Math.PI / 2) * (d / r.w));
  return along(r.h, t) * Math.pow(k, 1.4);
}

/** full fold height above the tabletop (excluding the cloth's own lift) */
export function folds(x: number, z: number): number {
  let h = 0.012 + 0.01 * fbm(x * 3.1, z * 3.1);
  for (const r of RIDGES) h += ridgeAt(r, x, z);
  return h;
}

/** the broad, walked-on part: always below the visible surface */
function broadFolds(x: number, z: number): number {
  let h = 0;
  for (const r of RIDGES) if (r.broad) h += ridgeAt(r, x, z);
  return 0.8 * h;
}

const LIFT = 0.022;
const clothTop = (x: number, z: number) => LEVEL.table + LIFT + folds(x, z);

/** two pale madder stripes woven along the cloth, as on its fall and crest */
function stripe(x: number, z: number): number {
  const s1 = lineDistance([[-0.55, -4.55], [-0.15, -4.95]], x, z).d;
  const s2 = lineDistance([[0.82, -3.9], [0.66, -3.32], [0.6, -2.95]], x, z).d;
  const s3 = lineDistance([[0.98, -3.9], [0.82, -3.32], [0.76, -2.95]], x, z).d;
  const band = (d: number, w: number) => 1 - smooth(w * 0.6, w, d);
  return Math.max(band(s1, 0.05), band(s2, 0.045), band(s3, 0.03) * 0.7);
}

const LINEN = col('#e4e6df');
const LINEN_COOL = col('#b9c6cc');
const LINEN_SHADE = col('#8d9cab');
const MADDER = col('#c7867c');

function linen(x: number, z: number, shade: number, extra = 0): THREE.Color {
  const n = fbm(x * 4.3 + extra, z * 4.3);
  const c = LINEN.clone().lerp(LINEN_COOL, clamp(0.25 + 0.5 * n, 0, 1));
  c.lerp(LINEN_SHADE, clamp(shade, 0, 1));
  c.lerp(MADDER, stripe(x, z) * 0.75);
  return c;
}

export interface ClothResult {
  group: THREE.Group;
  /** height of the cloth's top at (x, z) on the table (for apples resting on it) */
  top: (x: number, z: number) => number;
  footprint: P2[];
}

export function buildCloth(a: AtelierContext, eye: Eye, depth: DepthPass, sample: Sampler): ClothResult {
  const group = a.group('cloth');
  const mat = paintedMaterial(a, 'cloth', CLOTH, 4.3, '#dfe2dc', { side: THREE.DoubleSide, roughness: 0.95 });
  void sample;

  /* ----- footprint on the table: the traced outline laid onto the folded surface ----- */
  const seq: number[] = [];
  for (let i = CLOTH_TABLE_FROM; i < CLOTH.length; i++) seq.push(i);
  for (let i = 0; i <= CLOTH_TABLE_TO; i++) seq.push(i);
  const crest = new Set([15, 16, 17, 18, 19, 20, 21, 22]);
  const boundary: P2[] = [];
  for (const i of seq) {
    const [u, v] = CLOTH[i];
    const p = eye.onSurface(u, v, clothTop, 2.2, 6.5);
    if (crest.has(i)) {
      // the crest is a ridge: the cloth runs on down its far side, hidden from the painter
      const back = new THREE.Vector2(p.x - eye.eye.x, p.z - eye.eye.z).normalize().multiplyScalar(0.22);
      boundary.push([p.x + back.x, Math.max(-5.02, p.z + back.y)]);
    } else boundary.push([p.x, p.z]);
  }
  const xL = boundary[0][0];
  const xR = boundary[boundary.length - 1][0];
  // the front: right edge, the jog, left edge (the cloth falls over these)
  const front: P2[] = [];
  const pushLine = (a0: P2, b0: P2, step = 0.05) => {
    const n = Math.max(1, Math.round(Math.hypot(b0[0] - a0[0], b0[1] - a0[1]) / step));
    for (let k = 0; k < n; k++) front.push([a0[0] + ((b0[0] - a0[0]) * k) / n, a0[1] + ((b0[1] - a0[1]) * k) / n]);
  };
  const E3: P2 = [xR, EDGE.rightFace];
  const E2: P2 = [EDGE.splitFace, EDGE.rightFace];
  const E1: P2 = [EDGE.splitFace, EDGE.leftFace];
  const E0: P2 = [xL, EDGE.leftFace];
  pushLine(E3, E2);
  pushLine(E2, E1);
  pushLine(E1, E0);
  front.push(E0);
  const ring: P2[] = [...resample(boundary, 0.05), ...front];

  /* ----- drape: Delaunay over the footprint, lifted onto the folds ----- */
  const xs: number[] = [];
  const zs: number[] = [];
  for (const [x, z] of ring) {
    xs.push(x);
    zs.push(z);
  }
  const nb = xs.length;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of ring) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  const s = 0.055;
  let row = 0;
  for (let z = minZ + s * 0.5; z < maxZ; z += s * 0.866, row++) {
    for (let x = minX + (row % 2 ? s * 0.5 : 0); x < maxX; x += s) {
      if (!inside(ring, x, z)) continue;
      if (edgeDist(ring, x, z) < s * 0.45) continue;
      xs.push(x);
      zs.push(z);
    }
  }
  const tris = delaunay(xs, zs).filter((t) => inside(ring, (xs[t[0]] + xs[t[1]] + xs[t[2]]) / 3, (zs[t[0]] + zs[t[1]] + zs[t[2]]) / 3));
  const drape = new Geo();
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const z = zs[i];
    const f = folds(x, z);
    // shade: hollows between ridges and the lee of the crest read darker
    const hollow = clamp(0.18 - f, 0, 0.18) * 1.6;
    drape.vert([x, LEVEL.table + LIFT + f, z], linen(x, z, hollow));
  }
  for (const [p, q, r] of tris) {
    // upward winding
    const cross = (xs[q] - xs[p]) * (zs[r] - zs[p]) - (zs[q] - zs[p]) * (xs[r] - xs[p]);
    if (cross < 0) drape.tri(p, q, r);
    else drape.tri(p, r, q);
  }
  // skirt down to the table along the edges lying on it (not along the front, where it falls)
  const nOnTable = nb - front.length;
  for (let i = 0; i < nOnTable; i++) {
    const j = (i + 1) % nb;
    if (j >= nOnTable && j !== 0) continue;
    const a0 = drape.vert([xs[i], LEVEL.table + 0.004, zs[i]], linen(xs[i], zs[i], 0.5));
    const b0 = drape.vert([xs[j], LEVEL.table + 0.004, zs[j]], linen(xs[j], zs[j], 0.5));
    drape.quad(i, j, b0, a0);
  }
  depth.add(addMesh(group, 'cloth:drape', drape.build(), mat));

  /* ----- the fall over the front edges and its pool in the trough ----- */
  const top: P2[] = [];
  for (let k = front.length - 1; k >= 0; k--) top.push(front[k]); // E0 -> E1 -> E2 -> E3
  const nTop = top.length;
  // outward normals, smoothed round the corners
  const raw: P2[] = top.map((p, k) => {
    const a0 = top[Math.max(0, k - 1)];
    const b0 = top[Math.min(nTop - 1, k + 1)];
    const tx = b0[0] - a0[0];
    const tz = b0[1] - a0[1];
    const l = Math.hypot(tx, tz) || 1;
    // E0 -> E1 runs +x (outward +z, toward the painter), the jog runs -z (outward +x)
    return [-tz / l, tx / l];
  });
  const nrm: P2[] = raw.map((_, k) => {
    let nx = 0;
    let nz = 0;
    for (let q = -3; q <= 3; q++) {
      const r = raw[clamp(k + q, 0, nTop - 1)];
      nx += r[0];
      nz += r[1];
    }
    const l = Math.hypot(nx, nz) || 1;
    return [nx / l, nz / l];
  });
  // hem height along the left edge from the traced hem (on the curtain plane)
  const hemPts: P2[] = CLOTH_HEM.map(([u, v]) => {
    const p = eye.atZ(u, v, EDGE.leftFace + 0.035);
    return [p.x, Math.min(LEVEL.table, p.y)];
  });
  const floorY = LEVEL.trough + 0.012;
  const lastHem = hemPts[hemPts.length - 1];
  const hemY = (x: number, z: number): number => {
    if (z > EDGE.leftFace - 0.05 && x < EDGE.splitFace - 0.02) {
      if (x <= lastHem[0]) return along(hemPts.map(([hx, hy]) => [hx, hy] as P2), x);
      // beyond the canvas foot the left fall keeps lengthening to the trough floor
      return Math.max(floorY, lastHem[1] + (x - lastHem[0]) * -0.9);
    }
    return floorY;
  };
  // pool length out over the trough floor
  const poolLen = (x: number, z: number): number => {
    if (z > EDGE.leftFace - 0.05 && x < EDGE.splitFace - 0.02) return x < lastHem[0] ? 0 : clamp((x - lastHem[0]) * 0.9, 0, 0.22);
    if (x < EDGE.splitFace + 0.05) return 0.3;
    return 0.56 + 0.08 * Math.sin(x * 7.3) + 0.05 * Math.sin(x * 17.1 + 1.2);
  };
  const fall = new Geo();
  const rows = 26;
  for (let k = 0; k < nTop; k++) {
    const [x0, z0] = top[k];
    const [ox, oz] = nrm[k];
    const yTop = LEVEL.table + LIFT + folds(x0, z0);
    const hy = Math.min(yTop - 0.01, hemY(x0, z0));
    const Lv = Math.max(0.01, yTop - hy);
    const Lp = hy <= floorY + 1e-3 ? poolLen(x0, z0) : 0;
    const L = Lv + Lp;
    // cumulative arc length along the top for the pleats
    for (let j = 0; j <= rows; j++) {
      const a0 = (j / rows) * L;
      let out: number;
      let y: number;
      if (a0 <= Lv) {
        const roll = Math.min(a0, 0.06) / 0.06;
        out = 0.036 * Math.sin((roll * Math.PI) / 2);
        y = yTop - a0;
        const pleat = 0.055 * smooth(0.02, 0.35, a0) * Math.sin(x0 * 19.6 + z0 * 11.3 + 1.3 * Math.sin(x0 * 5.1)) * (Lv > 0.12 ? 1 : 0.3);
        out += Math.max(-0.02, pleat);
      } else {
        const b0 = a0 - Lv;
        out = 0.036 + b0 + 0.02 * Math.sin(x0 * 13.0);
        y = floorY + 0.035 * fbm(x0 * 6.0 + b0 * 4.0, z0 * 6.0) * smooth(0.0, 0.1, b0) + 0.02 * Math.sin(b0 * 18 + x0 * 9) * smooth(0.05, 0.2, b0);
      }
      const x = x0 + ox * out;
      const z = z0 + oz * out;
      const shade = clamp(0.25 + (a0 / Math.max(0.2, L)) * 0.5, 0, 0.75);
      fall.vert([x, y, z], linen(x, z, shade, 3.0));
    }
  }
  for (let k = 0; k + 1 < nTop; k++) {
    for (let j = 0; j < rows; j++) {
      const a0 = k * (rows + 1) + j;
      const b0 = (k + 1) * (rows + 1) + j;
      fall.quad(a0, b0, b0 + 1, a0 + 1);
    }
  }
  depth.add(addMesh(group, 'cloth:fall', fall.build(), mat));

  /* ----- walking on it: the broad swells only; the bunched crest is solid ----- */
  clothGround.poly = ring.slice();
  clothGround.lift = (x, z) => 0.01 + broadFolds(x, z);
  blockCircle(-0.5, -4.71, 0.22);
  blockCircle(-0.2, -4.78, 0.26);
  blockCircle(-0.82, -4.2, 0.14);

  return { group, top: clothTop, footprint: ring };
}

function edgeDist(ring: ReadonlyArray<P2>, x: number, z: number): number {
  let best = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j];
    const [bx, bz] = ring[i];
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    const t = l2 > 0 ? clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1) : 0;
    best = Math.min(best, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return best;
}

function resample(pts: ReadonlyArray<P2>, step: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

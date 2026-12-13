import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { addMesh, col, DepthPass, Eye, fbm, Geo, hash, paintedMaterial, smooth, type Sampler } from './paint';
import { blockCircle, blockPoly, LEVEL, ROOM } from './plan';
import { edgeDistance, faceZ, layStack, outline, SLAB, type Slab } from './stack';
import { ANCHOR, BISCUITS, BOTTLE, PLATE } from './trace';

/** The painter's ray through (u, v) against a mesh: the actual visible point, else null. */
export function hitOn(eye: Eye, mesh: THREE.Object3D, u: number, v: number): THREE.Vector3 | null {
  mesh.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(eye.eye.clone(), eye.dir(u, v).normalize(), 0.05, 40);
  const hits = rc.intersectObject(mesh, true);
  return hits.length ? hits[0].point.clone() : null;
}

/* ------------------------------------------------------------------ bottle */

/** canvas rows of the bottle: v, left edge u, right edge u (from the traced contour) */
const BOTTLE_ROWS: Array<[number, number, number]> = [
  [0.016, 0.455, 0.476], [0.022, 0.446, 0.4848], [0.036, 0.4485, 0.4848], [0.05, 0.4494, 0.4836], [0.08, 0.4498, 0.4855],
  [0.1, 0.45, 0.487], [0.12, 0.4495, 0.49], [0.14, 0.449, 0.495], [0.17, 0.4446, 0.5022], [0.2, 0.439, 0.5115],
  [0.23, 0.4353, 0.5182], [0.26, 0.4327, 0.5238], [0.3, 0.4305, 0.5283], [0.35, 0.429, 0.534], [0.4, 0.428, 0.538],
  [0.45, 0.428, 0.543], [0.48, 0.43, 0.547],
];
/** forward depth of the bottle's axis: its foot (row 0.487, hidden) meets the table 0.33 m in front of it */
const BOTTLE_AXIS = 5.3;

export function buildBottle(a: AtelierContext, eye: Eye, depth: DepthPass): { c: THREE.Vector3; r: number } {
  const group = a.group('bottle');
  const mat = paintedMaterial(a, 'bottle', BOTTLE, 5.3, '#1d2a22', { roughness: 0.3 });
  const rows = BOTTLE_ROWS.map(([v, ul, ur]) => {
    const pl = a.pixel(ul, v, BOTTLE_AXIS);
    const pr = a.pixel(ur, v, BOTTLE_AXIS);
    return { y: (pl.y + pr.y) / 2, r: (pr.x - pl.x) / 2, x: (pl.x + pr.x) / 2 };
  });
  let cx = 0;
  let wsum = 0;
  for (const r of rows) {
    cx += r.x * r.r;
    wsum += r.r;
  }
  cx /= wsum;
  const cz = -BOTTLE_AXIS;
  // profile from the foot (on the table) up to the lip, then into the mouth
  const prof: THREE.Vector2[] = [];
  const body = rows.filter((r) => r.y > LEVEL.table + 0.02).sort((p, q) => p.y - q.y);
  const rFoot = body[0].r;
  prof.push(new THREE.Vector2(0, LEVEL.table + 0.035));
  prof.push(new THREE.Vector2(rFoot * 0.5, LEVEL.table + 0.06)); // the punt
  prof.push(new THREE.Vector2(rFoot * 0.92, LEVEL.table));
  prof.push(new THREE.Vector2(rFoot, LEVEL.table + 0.03));
  for (const r of body) prof.push(new THREE.Vector2(r.r, r.y));
  const lip = body[body.length - 1];
  prof.push(new THREE.Vector2(lip.r * 0.92, lip.y + 0.012));
  prof.push(new THREE.Vector2(lip.r * 0.78, lip.y + 0.008)); // the rounded lip
  prof.push(new THREE.Vector2(lip.r * 0.66, lip.y - 0.03)); // the mouth sunk below the lip
  prof.push(new THREE.Vector2(lip.r * 0.56, lip.y - 0.05));
  prof.push(new THREE.Vector2(lip.r * 0.5, lip.y - 0.32));
  prof.push(new THREE.Vector2(0.001, lip.y - 0.33));
  const lathe = new THREE.LatheGeometry(prof, 56);
  lathe.translate(cx, 0, cz);
  // a raised glass collar on the neck, just below the lip, fused onto the wall
  const collar = new THREE.TorusGeometry(lip.r * 0.6, lip.r * 0.07, 10, 56);
  collar.rotateX(Math.PI / 2);
  collar.translate(cx, lip.y - 0.07, cz);
  const geo = new Geo();
  const glass = col('#18241c');
  const olive = col('#55633f');
  const deep = col('#0c120e');
  const light = new THREE.Vector3(-0.75, 0.2, 0.62).normalize();
  geo.append(lathe, (p, n) => {
    const inside = Math.hypot(p.x - cx, p.z - cz) < lip.r * 0.7 && p.y > lip.y - 0.34;
    if (inside) return deep.clone();
    const facing = Math.max(0, n.dot(light));
    // the painted highlight: a soft vertical streak on the lit shoulder, the cloth's pale reflection low down
    const streak = smooth(0.82, 0.97, facing);
    const low = smooth(0.4, -0.2, p.y) * 0.25;
    const c = glass.clone().lerp(olive, streak * 0.85 + low).multiplyScalar(0.85 + 0.3 * fbm(p.y * 6, Math.atan2(p.z - cz, p.x - cx) * 2));
    return c;
  });
  geo.append(collar, () => glass.clone().lerp(olive, 0.35));
  collar.dispose();
  lathe.dispose();
  const mesh = depth.add(addMesh(group, 'bottle:glass', geo.build(), mat));
  blockCircle(cx, cz, rFoot + 0.02);
  const [u, v] = ANCHOR.bottle;
  const hit = hitOn(eye, mesh, u, v);
  a.mark('bottle', mesh, hit ? a.pixel(u, v, -hit.z) : a.pixel(u, v, BOTTLE_AXIS - 0.1));
  return { c: new THREE.Vector3(cx, LEVEL.table, cz), r: rFoot };
}

/* ------------------------------------------------------------------ plate and biscuits */

/** half-profile of the oval plate as fractions of the rim radius (x) and metres above the table (y) */
const PLATE_PROFILE: Array<[number, number]> = [
  [0.0, 0.04], [0.4, 0.03], [0.42, 0.0], [0.45, 0.0], [0.47, 0.035], [0.46, 0.05], [0.55, 0.06], [0.7, 0.09],
  [0.85, 0.115], [0.97, 0.13], [1.0, 0.14], [1.0, 0.152], [0.97, 0.16], [0.88, 0.154], [0.8, 0.142], [0.72, 0.112],
  [0.66, 0.096], [0.6, 0.088], [0.3, 0.085], [0.0, 0.085],
];

export interface PlateResult {
  c: THREE.Vector3;
  rx: number;
  rz: number;
}

export function buildPlate(a: AtelierContext, eye: Eye, depth: DepthPass, sample: Sampler): PlateResult {
  const group = a.group('plate');
  const mat = paintedMaterial(a, 'plate', PLATE, 5.9, '#d6dde0', { roughness: 0.72 });
  // the rim laid on its own height gives the oval
  const rimY = LEVEL.table + 0.15;
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  PLATE.forEach(([u, v], i) => {
    if (i >= 11 && i <= 14) return; // the foot's shadow under the front rim
    const p = eye.atY(u, v, rimY);
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  });
  const c = new THREE.Vector3((minX + maxX) / 2, LEVEL.table, (minZ + maxZ) / 2);
  const rx = (maxX - minX) / 2;
  // keep the back rim just off the wall
  const rz = Math.min((maxZ - minZ) / 2, c.z + ROOM.back - 0.08);
  const pts = PLATE_PROFILE.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), LEVEL.table + y));
  const lathe = new THREE.LatheGeometry(pts, 72);
  const geo = new Geo();
  const glaze = col('#e2e8ea');
  const cool = col('#a7b8c4');
  const band = col('#6f8da6');
  const pos = lathe.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, c.x + pos.getX(i) * rx);
    pos.setZ(i, c.z + pos.getZ(i) * rz);
  }
  geo.append(lathe, (p, n) => {
    const rr = Math.hypot((p.x - c.x) / rx, (p.z - c.z) / rz);
    const y = p.y - LEVEL.table;
    let k = glaze.clone();
    if (n.y < -0.2) k.lerp(cool, 0.7);
    if (rr > 0.8 && y > 0.1 && y < 0.132) k = k.lerp(band, 0.7); // the blue-grey band just below the rim
    if (rr < 0.66 && y > 0.08) k.lerp(cool, 0.18 * fbm(p.x * 5, p.z * 5));
    return k;
  });
  // the fine shadow the foot throws on the table just beyond the plate's edge
  const shade = new THREE.RingGeometry(0.44, 0.52, 72);
  shade.rotateX(-Math.PI / 2);
  shade.scale(rx, 1, rz);
  shade.translate(c.x, LEVEL.table + 0.001, c.z);
  const shadeCol = col('#4f5b62');
  geo.append(shade, () => shadeCol.clone());
  shade.dispose();
  lathe.dispose();
  depth.add(addMesh(group, 'plate:dish', geo.build(), mat));
  const ring: [number, number][] = [];
  for (let k = 0; k < 20; k++) {
    const t = (k / 20) * Math.PI * 2;
    ring.push([c.x + Math.cos(t) * rx * 1.01, c.z + Math.sin(t) * rz * 1.01]);
  }
  blockPoly(ring);

  buildBiscuits(a, eye, depth, sample, c, rx, rz, group);
  return { c, rx, rz };
}

/* biscuit colours: Cezanne's warm ochre crust, broken into short strokes along each biscuit */
const CRUST = [col('#c98a4a'), col('#d9a35c'), col('#e9bf86'), col('#c3773f'), col('#e2ad72'), col('#b97a40')];
const RIM = col('#9a5a2c');
const UNDER = col('#7e4c27');
const SUGAR = col('#f3dfb6');
const CRUMB = col('#7b4a25');
const BROKEN = col('#6e3c1c');

/** one biscuit: top face, rounded band and flat underside, coloured stroke by stroke */
function biscuitInto(geo: Geo, b: Slab): void {
  const AROUND = 168;
  const RINGS = 20;
  const e = b.T * SLAB.edge;
  const world = (lx: number, ly: number, lz: number) =>
    b.c.clone().addScaledVector(b.f, lx).addScaledVector(b.s, ly).addScaledVector(b.u, lz);
  const seed = b.seed * 7.31;
  // strokes run along the biscuit: short dabs in rows across it, each its own tone
  const paint = (lx: number, ly: number, side: number, rim: number) => {
    const row = Math.floor(ly / 0.032 + 7);
    const off = hash(row, seed) * 0.08;
    const cell = Math.floor((lx + off) / 0.075 + 20);
    const pick = hash(cell, row, seed + 1);
    const k = CRUST[Math.floor(pick * CRUST.length) % CRUST.length].clone();
    // each dab fades a little towards its ends, a second tone dragged over it
    const along = ((lx + off) / 0.075) % 1;
    k.lerp(CRUST[Math.floor(hash(cell + 3, row, seed) * CRUST.length) % CRUST.length], 0.35 * Math.abs(along - 0.5) * 2);
    k.multiplyScalar(0.92 + 0.16 * fbm(lx * 22 + seed, ly * 60));
    // toasted ends and edges, a darker underside
    const endT = Math.abs(lx) / (b.L / 2);
    k.lerp(RIM, 0.55 * smooth(0.0, 1.0, rim) + 0.3 * smooth(0.72, 1.0, endT));
    if (side < 0) k.lerp(UNDER, 0.55);
    if (side > 0 && rim < 0.3 && hash(Math.floor(lx * 90), Math.floor(ly * 90), seed) > 0.9) k.lerp(SUGAR, 0.55);
    // pressed crumb specks: small dark pinches of crumb set into the top crust
    if (side > 0 && rim < 0.5 && hash(Math.floor(lx * 140), Math.floor(ly * 140), seed + 5) > 0.97) k.lerp(CRUMB, 0.75);
    // broken edges: the crust torn back in an uneven, browned break along the rim
    if (rim > 0.45 && hash(Math.floor(lx * 60), Math.floor(ly * 60), seed + 9) > 0.7) k.lerp(BROKEN, 0.6);
    return k;
  };
  for (const side of [1, -1] as const) {
    geo.grid(
      AROUND,
      RINGS,
      (s, t) => {
        const [ox, oy] = outline(b.L, b.W, s * Math.PI * 2);
        const k = 1 - Math.pow(1 - t, 2);
        const lx = ox * k * 0.9995;
        const ly = oy * k * 0.9995;
        const d = edgeDistance(b.L, b.W, lx, ly);
        const lz = faceZ(b.L, b.W, b.T, lx, ly, side);
        return [world(lx, ly, lz), paint(lx, ly, side, 1 - Math.min(1, d / e))];
      },
      true,
      side < 0,
    );
  }
  // the straight band round the edge, between the two rounded lips
  geo.grid(
    AROUND,
    2,
    (s, t) => {
      const [ox, oy] = outline(b.L, b.W, s * Math.PI * 2);
      // meet the lips exactly where their last ring stops (no crack to see the plate through)
      const lip = faceZ(b.L, b.W, b.T, ox * 0.9995, oy * 0.9995, 1);
      const lz = lip * (1 - 2 * t);
      return [world(ox * 0.9995, oy * 0.9995, lz), paint(ox, oy, 0, 1)];
    },
    true,
  );
}

/**
 * The stack (stack.ts): courses crossing on the plate, each biscuit set down on the
 * one below, two rising from the top against the rear biscuit of the last course.
 * The canvas is kept on them only where the painter saw biscuit colour, so no wall
 * or plate paint rides onto their ends from other views.
 */
function buildBiscuits(a: AtelierContext, eye: Eye, depth: DepthPass, sample: Sampler, c: THREE.Vector3, rx: number, rz: number, group: THREE.Group): void {
  const mat = paintedMaterial(a, 'biscuits', BISCUITS, 5.8, '#c98c4e', { roughness: 0.86, nearEye: [0.12, 0.9] });
  const slabs = layStack({ plate: { c, rx, rz }, eye: eye.eye, dir: (u, v) => eye.dir(u, v) });
  const geo = new Geo();
  for (const b of slabs) biscuitInto(geo, b);
  const warm = (u: number, v: number) => {
    const k = sample(u, v, 0.002).clone().convertLinearToSRGB();
    return k.r - k.b > 0.16 && k.r > k.g;
  };
  const mesh = depth.add(addMesh(group, 'plate:biscuits', geo.build(), mat), BISCUITS, warm);
  // the footprint of the stack is inside the plate's, which already blocks the walk
  const [u, v] = ANCHOR.plate;
  const hit = hitOn(eye, mesh, u, v);
  a.mark('plate', mesh, hit ? a.pixel(u, v, -hit.z) : a.pixel(u, v, -c.z));
}

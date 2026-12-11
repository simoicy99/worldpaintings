import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { addMesh, clamp, col, DepthPass, Eye, fbm, Geo, hash, paintedMaterial, smooth, type UV } from './paint';
import { blockCircle, blockPoly, LEVEL, ROOM } from './plan';
import { ANCHOR, BISCUITS, BOTTLE, LEANING, PLATE } from './trace';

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
  prof.push(new THREE.Vector2(lip.r * 0.62, lip.y + 0.006));
  prof.push(new THREE.Vector2(lip.r * 0.56, lip.y - 0.05));
  prof.push(new THREE.Vector2(lip.r * 0.5, lip.y - 0.32));
  prof.push(new THREE.Vector2(0.001, lip.y - 0.33));
  const lathe = new THREE.LatheGeometry(prof, 56);
  lathe.translate(cx, 0, cz);
  const geo = new Geo();
  const glass = col('#18241c');
  const olive = col('#55633f');
  const deep = col('#0c120e');
  const light = new THREE.Vector3(-0.75, 0.2, 0.62).normalize();
  geo.append(lathe, (p, n) => {
    const inside = Math.hypot(p.x - cx, p.z - cz) < lip.r * 0.64 && p.y > lip.y - 0.34;
    if (inside) return deep.clone();
    const facing = Math.max(0, n.dot(light));
    // the painted highlight: a soft vertical streak on the lit shoulder, the cloth's pale reflection low down
    const streak = smooth(0.82, 0.97, facing);
    const low = smooth(0.4, -0.2, p.y) * 0.25;
    const c = glass.clone().lerp(olive, streak * 0.85 + low).multiplyScalar(0.85 + 0.3 * fbm(p.y * 6, Math.atan2(p.z - cz, p.x - cx) * 2));
    return c;
  });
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

export function buildPlate(a: AtelierContext, eye: Eye, depth: DepthPass): PlateResult {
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
    if (rr > 0.9 && rr < 0.97 && y > 0.135) k = k.lerp(band, 0.75);
    if (rr < 0.66 && y > 0.08) k.lerp(cool, 0.18 * fbm(p.x * 5, p.z * 5));
    return k;
  });
  lathe.dispose();
  depth.add(addMesh(group, 'plate:dish', geo.build(), mat));
  const ring: [number, number][] = [];
  for (let k = 0; k < 20; k++) {
    const t = (k / 20) * Math.PI * 2;
    ring.push([c.x + Math.cos(t) * rx * 1.01, c.z + Math.sin(t) * rz * 1.01]);
  }
  blockPoly(ring);

  buildBiscuits(a, eye, depth, c, rx, rz, group);
  return { c, rx, rz };
}

function biscuitInto(geo: Geo, centre: THREE.Vector3, dir: THREE.Vector3, length: number, seed: number, upTilt = 0): void {
  const radius = 0.1;
  const cap = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - 2 * radius), 6, 14, 5);
  // flatten: ladyfingers are domed on top and flat beneath
  const pos = cap.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setX(i, x * 1.05);
    pos.setZ(i, z * (z < 0 ? 0.42 : 0.6));
    // a slight waist and bumpy sugar crust
    const along = pos.getY(i) / (length / 2);
    const waist = 1 - 0.06 * Math.exp(-(along * along) / 0.2);
    pos.setX(i, pos.getX(i) * waist);
    pos.setZ(i, pos.getZ(i) * waist + 0.004 * Math.sin(pos.getY(i) * 60 + seed));
  }
  // capsule axis is Y; the flattened axis Z becomes up
  const m = new THREE.Matrix4();
  const fwd = dir.clone().normalize();
  const up0 = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(fwd, up0);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const up = new THREE.Vector3().crossVectors(side, fwd).normalize();
  if (upTilt) up.applyAxisAngle(fwd, upTilt);
  side.crossVectors(fwd, up).normalize();
  m.makeBasis(side, fwd, up);
  m.setPosition(centre);
  cap.applyMatrix4(m);
  const crust = col('#c88a4b');
  const pale = col('#e3b273');
  const burnt = col('#8e5528');
  const sugar = col('#f2dcb0');
  geo.append(cap, (p, n) => {
    const t = Math.abs(p.clone().sub(centre).dot(fwd)) / (length / 2);
    const k = crust.clone().lerp(pale, 0.5 * fbm(p.x * 9 + seed, p.z * 9, p.y * 9));
    k.lerp(burnt, smooth(0.7, 1.0, t) * 0.55 + (n.dot(up) < -0.3 ? 0.35 : 0));
    if (n.dot(up) > 0.4 && hash(Math.floor(p.x * 60), Math.floor(p.z * 60), seed) > 0.86) k.lerp(sugar, 0.6);
    return k;
  });
  cap.dispose();
}

/**
 * Ladyfingers stacked crosswise on the plate (four courses), two more leaning up
 * from the top as painted.
 */
function buildBiscuits(a: AtelierContext, eye: Eye, depth: DepthPass, c: THREE.Vector3, rx: number, rz: number, group: THREE.Group): void {
  const mat = paintedMaterial(a, 'biscuits', BISCUITS, 5.8, '#c98c4e', { roughness: 0.8 });
  const well = c.y + 0.085;
  const front = eye.atY(0.7, 0.431, well + 0.02);
  const sc = new THREE.Vector3(clamp(front.x, c.x - 0.15, c.x + 0.15), well, clamp(front.z - 0.32, c.z - 0.12, c.z + 0.12));
  const geo = new Geo();
  const X = new THREE.Vector3(1, 0, 0.04);
  const Z = new THREE.Vector3(0.05, 0, 1);
  const course = 0.105;
  const lay = (dx: number, dz: number, k: number, d: THREE.Vector3, len: number, seed: number) =>
    biscuitInto(geo, new THREE.Vector3(sc.x + dx, well + course * (k + 0.5), sc.z + dz), d, len, seed);
  lay(0, -0.13, 0, X, 0.94, 1);
  lay(0.03, 0.13, 0, X, 0.9, 2);
  lay(-0.27, 0, 1, Z, 0.78, 3);
  lay(0.27, 0.02, 1, Z, 0.8, 4);
  lay(0.02, -0.1, 2, X.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.06), 0.92, 5);
  lay(-0.02, 0.16, 2, X, 0.88, 6);
  lay(-0.2, 0.02, 3, Z, 0.68, 7);
  lay(0.22, 0.0, 3, Z, 0.7, 8);
  void rx;
  void rz;
  const top = well + course * 4;
  LEANING.forEach(([foot, tip], i) => {
    const f = eye.atY(foot[0], foot[1], top + 0.02);
    // tip: the point on its ray 0.72 m from the foot, beyond the ray's closest approach
    const d = eye.dir(tip[0], tip[1]);
    const dist = (m: number) => eye.eye.clone().addScaledVector(d, m).distanceTo(f);
    const t0 = f.clone().sub(eye.eye).dot(d) / d.lengthSq();
    let lo = t0;
    let hi = t0 + 3;
    if (dist(lo) < 0.72) {
      for (let k = 0; k < 40; k++) {
        const m = (lo + hi) / 2;
        if (dist(m) < 0.72) lo = m;
        else hi = m;
      }
    } else hi = lo;
    const t = eye.eye.clone().addScaledVector(d, (lo + hi) / 2);
    const mid = f.clone().add(t).multiplyScalar(0.5);
    biscuitInto(geo, mid, t.clone().sub(f), Math.max(0.5, f.distanceTo(t) + 0.12), 20 + i, 0.25 * (i ? -1 : 1));
  });
  const mesh = depth.add(addMesh(group, 'plate:biscuits', geo.build(), mat));
  const [u, v] = ANCHOR.plate;
  const hit = hitOn(eye, mesh, u, v);
  a.mark('plate', mesh, hit ? a.pixel(u, v, -hit.z) : a.pixel(u, v, -sc.z + 0.3));
}

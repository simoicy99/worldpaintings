import * as THREE from 'three';
import { CATHEDRAL_EAST, CATHEDRAL_WEST, GARDEN_WALL, WEST_THICKET } from './trace';
import type { Tools } from './tools';

const STONE = '#bcab8a';
const STONE_SHADE = '#9c8d72';
const STONE_DARK = '#857860';
const LEAD = '#8a9498';
const LEAD_SHADE = '#6f7b80';
const VOID = '#4d463c';

/** forward depth of the painted south face */
const FACE = 244;
const SPIRE_R = 4.7;
const BASE_V = 0.766;

/**
 * The cathedral across the meadow, at its true distance and size (spire 123 m).
 *
 * The painted south face is a traced relief. Behind it stands one continuous
 * modelled building: every block is laid out by image column/row and depth, so
 * from the painter's eye it sits inside its own painted silhouette, and from
 * anywhere else the nave, transepts, tower and spire have their real sides,
 * roofs and far walls.
 */
export function buildCathedral(t: Tools): void {
  const { a, P } = t;
  const g = a.group('cathedral');

  g.add(a.relief({ name: 'cathedral:south-face-west', outline: CATHEDRAL_WEST, depth: FACE, thickness: 2, color: STONE, shape: 'hard', base: false }));
  g.add(a.relief({ name: 'cathedral:south-face', outline: CATHEDRAL_EAST, depth: FACE, thickness: 2, color: STONE, shape: 'hard', base: false }));
  a.relief({ name: 'meadow:west-thicket', outline: WEST_THICKET, depth: 120, thickness: 5, color: '#6a5a34', shape: 'foliage', relief: 0.3 });
  // its body: russet leaf masses close behind the painted face, hidden from the easel, so that from the stream it is a bush and not a card
  const RUSSET = ['#4f4526', '#6a5a34', '#84703c', '#9a8a50'];
  t.leaves('meadow:west-thicket:body', P(0.335, 0.722, 124.5), [3.0, 4.1, 3.2], RUSSET);
  t.leaves('meadow:west-thicket:foot', P(0.33, 0.748, 123.5), [3.2, 2.2, 3.4], RUSSET);
  // a natural clump of russet foliage behind the elder elm, 4-6 m masses, that softens the stone's exposed edge against the stream
  t.leaves('meadow:west-thicket:clump-a', P(0.343, 0.727, 122), [5.0, 4.0, 4.6], RUSSET);
  t.leaves('meadow:west-thicket:clump-b', P(0.352, 0.715, 121.5), [4.2, 3.4, 4.0], RUSSET);
  t.leaves('meadow:west-thicket:clump-c', P(0.334, 0.744, 122.6), [4.8, 3.2, 4.4], RUSSET);
  // a hedgerow of uneven russet and olive thickets at depth ~150, from u .31 to .526, on the true ground (centre at ground + 0.7r);
  // it casts over the dark branch ends behind the small tree and runs the west thicket's jagged end into the meadow
  const HEDGE = ['#5f5a2c', '#6d5a30', '#4e4a26', '#7c6634'];
  for (let i = 0; i < 14; i++) {
    const u = 0.31 + 0.216 * ((i * 0.41) % 1);
    const v = 0.709 + 0.041 * ((i * 0.67) % 1);
    const d = 148 + 4 * ((i * 0.23) % 1);
    const r = 3 + 4 * ((i * 0.37) % 1);
    const c = P(u, v, d);
    c.y = a.ground(c.x, c.z) + 0.7 * r;
    t.leaves(`meadow:west-hedge:${i}`, c, [r, r * 0.8, r], HEDGE, g);
  }
  const wall = a.relief({ name: 'cathedral:garden-wall', outline: GARDEN_WALL, depth: 215, thickness: 1.2, color: '#b3a27e', shape: 'hard', base: false });
  g.add(wall);
  // coping and three piers along the garden wall, behind its painted face
  for (const u of [0.54, 0.585, 0.63]) {
    t.solid('garden-wall:pier', box(P, u - 0.0035, u + 0.0035, 0.712, BASE_V, 215.6, 217.2), STONE_SHADE, wall);
  }

  /** walls of a block: image rect [u0, u1] x [vTop, base], depth d0..d1 */
  const block = (name: string, u0: number, u1: number, vTop: number, d0: number, d1: number, color = STONE_SHADE) =>
    t.solid(name, box(P, u0, u1, vTop, BASE_V, d0, d1), color, g);

  /** pitched roof with its ridge running across the picture */
  const roofAcross = (name: string, u0: number, u1: number, vEave: number, vRidge: number, d0: number, d1: number) => {
    const dm = (d0 + d1) / 2;
    const e = [P(u0, vEave, d0), P(u1, vEave, d0), P(u1, vEave, d1), P(u0, vEave, d1)];
    const r = [P(u0, vRidge, dm), P(u1, vRidge, dm)];
    t.solid(name, [[e[0], e[1], r[1], r[0]], [e[3], e[2], r[1], r[0]], [e[0], e[3], r[0]], [e[1], e[2], r[1]], e], LEAD, g);
  };
  /** pitched roof with its ridge running toward the painter, closed by stone gables */
  const roofToward = (name: string, u0: number, u1: number, vEave: number, vRidge: number, d0: number, d1: number) => {
    const um = (u0 + u1) / 2;
    const e = [P(u0, vEave, d0), P(u1, vEave, d0), P(u1, vEave, d1), P(u0, vEave, d1)];
    const r = [P(um, vRidge, d0), P(um, vRidge, d1)];
    t.solid(name, [[e[0], e[3], r[1], r[0]], [e[1], e[2], r[1], r[0]], e], LEAD_SHADE, g);
    t.solid(`${name}:gable`, [[e[0], e[1], r[0]], [P(u0, vEave, d0 + 0.6), P(u1, vEave, d0 + 0.6), P(um, vRidge, d0 + 0.6)], [e[0], e[1], P(u1, vEave, d0 + 0.6), P(u0, vEave, d0 + 0.6)]], STONE, g);
    t.solid(`${name}:far-gable`, [[e[3], e[2], r[1]], [P(u0, vEave, d1 - 0.6), P(u1, vEave, d1 - 0.6), P(um, vRidge, d1 - 0.6)], [e[3], e[2], P(u1, vEave, d1 - 0.6), P(u0, vEave, d1 - 0.6)]], STONE_DARK, g);
  };
  /** slender stone spirelet: hexagonal shaft and cone */
  const pinnacle = (name: string, u: number, vApex: number, vBase: number, d: number, r: number) => {
    const c = P(u, vBase, d);
    const top = P(u, vApex, d);
    const foot = P(u, vBase + (vBase - vApex) * 0.9, d);
    const ring = (y: THREE.Vector3, rr: number) =>
      Array.from({ length: 6 }, (_, i) => new THREE.Vector3(y.x + rr * Math.cos((i * Math.PI) / 3), y.y, y.z + rr * Math.sin((i * Math.PI) / 3)));
    const lo = ring(foot, r * 0.8);
    const hi = ring(c, r);
    const faces: THREE.Vector3[][] = [];
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      faces.push([lo[i], lo[j], hi[j], hi[i]], [hi[i], hi[j], top]);
    }
    t.solid(name, faces, STONE, g);
  };

  /* ----- west front with its four spirelets ----- */
  block('west-front', 0.309, 0.336, 0.622, 250, 280, STONE);
  [[0.3125, 0.587], [0.3195, 0.564], [0.3265, 0.58], [0.3335, 0.587]].forEach(([u, v], i) => {
    pinnacle(`west-front:spirelet-${i}`, u, v, 0.614, 251.5 + (i % 2) * 2, 0.8);
    pinnacle(`west-front:far-spirelet-${i}`, u, v + 0.004, 0.614, 277, 0.8);
  });

  /* ----- nave: aisle, clerestory, lead roof ----- */
  block('nave:aisle', 0.336, 0.575, 0.69, 247, 252, STONE);
  block('nave:body', 0.336, 0.575, 0.637, 252, 272);
  block('nave:north-aisle', 0.336, 0.575, 0.69, 272, 277, STONE_DARK);
  roofAcross('nave:roof', 0.336, 0.575, 0.637, 0.609, 252, 272);
  // lean-to aisle roof, and in every bay two aisle lancets and three clerestory lancets
  {
    const lo = [P(0.336, 0.69, 247), P(0.575, 0.69, 247)];
    const hi = [P(0.336, 0.668, 252), P(0.575, 0.668, 252)];
    const in_ = [P(0.336, 0.69, 252), P(0.575, 0.69, 252)];
    t.solid('nave:aisle-roof', [[lo[0], lo[1], hi[1], hi[0]], [hi[0], hi[1], in_[1], in_[0]], [lo[0], lo[1], in_[1], in_[0]], [lo[0], hi[0], in_[0]], [lo[1], hi[1], in_[1]]], LEAD, g);
    t.solid('nave:string-course', box(P, 0.336, 0.575, 0.694, 0.698, 246.75, 247.1), STONE_DARK, g);
  }
  for (let i = 0; i < 8; i++) {
    const uc = 0.365 + i * 0.03;
    for (const du of [-0.0055, 0.0055]) {
      t.solid('nave:aisle-lancet', box(P, uc + du - 0.0022, uc + du + 0.0022, 0.712, 0.75, 246.8, 247.1), VOID, g);
      t.solid('nave:aisle-lancet-head', [[P(uc + du - 0.0022, 0.712, 246.8), P(uc + du + 0.0022, 0.712, 246.8), P(uc + du, 0.703, 246.8)]], VOID, g);
    }
    for (const du of [-0.008, 0, 0.008]) {
      t.solid('nave:clerestory-lancet', box(P, uc + du - 0.0018, uc + du + 0.0018, 0.644, 0.664, 251.75, 252.05), VOID, g);
    }
  }
  // eight south buttresses, each carrying a pinnacle, standing clear of the aisle wall
  for (let i = 0; i < 8; i++) {
    const u = 0.35 + i * 0.03;
    t.solid(`nave:buttress-${i}`, box(P, u - 0.002, u + 0.002, 0.672, BASE_V, 245.6, 247), STONE, g);
    pinnacle(`nave:pinnacle-${i}`, u, 0.662, 0.676, 246.3, 0.55);
  }

  /* ----- crossing tower and spire ----- */
  block('tower', 0.578, 0.63, 0.442, 256, 272, STONE);
  // lancet recesses on the two free flanks of the tower
  for (const [u0, u1] of [[0.578, 0.5787], [0.6293, 0.63]] as const) {
    for (const d of [259.5, 264, 268.5]) t.solid('tower:lancet', box(P, u0 - 0.0006, u1 + 0.0006, 0.47, 0.56, d - 1, d + 1), VOID, g);
  }
  const springV = 0.437;
  const centre = P(0.604, springV, 264);
  const apex = P(0.604167, 0.199393, 264);
  const ring = Array.from({ length: 8 }, (_, i) => {
    const th = ((i + 0.5) * Math.PI) / 4;
    return new THREE.Vector3(centre.x + SPIRE_R * Math.cos(th), centre.y, centre.z + SPIRE_R * Math.sin(th));
  });
  const spireFaces: THREE.Vector3[][] = [ring];
  for (let i = 0; i < 8; i++) spireFaces.push([ring[i], ring[(i + 1) % 8], apex]);
  const spire = t.solid('spire', spireFaces, STONE, g);
  // three carved bands round the spire
  for (const k of [0.3, 0.55, 0.78]) {
    const c = centre.clone().lerp(apex, k);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(SPIRE_R * (1 - k) * 0.97, SPIRE_R * (1 - k) * 1.02, 1.1, 8), spire.material);
    band.name = 'spire:band';
    band.position.copy(c);
    band.rotation.y = Math.PI / 8;
    g.add(band);
  }
  for (const [u, d] of [[0.5795, 257.2], [0.6285, 257.2], [0.5795, 270.8], [0.6285, 270.8]] as const) {
    pinnacle('tower:pinnacle', u, 0.427, 0.452, d, 1.0);
  }
  a.mark('spire', spire, apex);

  /* ----- transepts, choir, cloister front, Lady chapel ----- */
  block('transept', 0.601, 0.654, 0.617, 247, 278, STONE);
  roofToward('transept:roof', 0.601, 0.654, 0.617, 0.579, 247, 278);
  pinnacle('transept:pinnacle', 0.641, 0.556, 0.602, 247.8, 0.7);
  block('choir', 0.654, 0.776, 0.637, 254, 272);
  roofAcross('choir:roof', 0.654, 0.776, 0.637, 0.609, 254, 272);
  block('east-transept', 0.689, 0.73, 0.617, 248, 276, STONE);
  roofToward('east-transept:roof', 0.689, 0.73, 0.617, 0.584, 248, 276);
  pinnacle('east-transept:pinnacle-a', 0.69, 0.587, 0.606, 248.6, 0.8);
  pinnacle('east-transept:pinnacle-b', 0.7245, 0.577, 0.606, 248.6, 0.8);
  pinnacle('choir:pinnacle-a', 0.765, 0.592, 0.61, 255, 0.8);
  pinnacle('choir:pinnacle-b', 0.7735, 0.58, 0.63, 255, 0.9);
  block('cloister-front', 0.637, 0.78, 0.659, 245.6, 251, STONE);
  block('lady-chapel', 0.786, 0.856, 0.712, 252, 268, STONE);
  roofAcross('lady-chapel:roof', 0.786, 0.856, 0.712, 0.701, 252, 268);
  pinnacle('lady-chapel:pinnacle-a', 0.811, 0.674, 0.692, 252.8, 0.7);
  pinnacle('lady-chapel:pinnacle-b', 0.838, 0.682, 0.694, 252.8, 0.7);

  /* ----- portal: jambs, moulded arch and dark opening, on the painted arch ----- */
  const portal = new THREE.Group();
  portal.name = 'cathedral:portal';
  g.add(portal);
  const pc = P(0.579167, 0.711903, FACE - 0.9);
  const stone = spire.material as THREE.Material;
  const R = 1.5;
  const sill = pc.y - 5.2;
  const arch = new THREE.Mesh(new THREE.TorusGeometry(R + 0.3, 0.34, 6, 14, Math.PI), stone);
  arch.name = 'portal:arch';
  arch.position.set(pc.x, pc.y + 0.6, pc.z);
  portal.add(arch);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(R - 0.2, 0.2, 5, 14, Math.PI), stone);
  inner.name = 'portal:inner-order';
  inner.position.set(pc.x, pc.y + 0.6, pc.z - 0.3);
  portal.add(inner);
  for (const s of [-1, 1]) {
    const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.62, pc.y + 0.6 - sill, 0.7), stone);
    jamb.name = 'portal:jamb';
    jamb.position.set(pc.x + s * (R + 0.3), (pc.y + 0.6 + sill) / 2, pc.z);
    portal.add(jamb);
  }
  const dark = a.material(VOID);
  dark.fog = false;
  const opening = new THREE.Mesh(new THREE.CircleGeometry(R + 0.05, 16, 0, Math.PI), dark);
  opening.name = 'portal:opening';
  opening.position.set(pc.x, pc.y + 0.6, pc.z - 0.5);
  portal.add(opening);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(2 * R + 0.1, pc.y + 0.6 - sill), dark);
  door.name = 'portal:door';
  door.position.set(pc.x, (pc.y + 0.6 + sill) / 2, pc.z - 0.5);
  portal.add(door);
  a.mark('portal', door, P(0.579167, 0.711903, FACE - 0.4));

  /* ----- clothing: the nave, aisle, buttresses, pinnacles and lead roofs carry the museum's own paint ----- */
  // golden limestone and weathered lead, each sampled from its own patch of the original and tinted for depth
  // unlit, so the nave's shadow side keeps its own paint rather than going dark under the west side
  const stoneMat = new THREE.MeshBasicMaterial({ map: a.original, color: '#fff4df' });
  const leadMat = new THREE.MeshBasicMaterial({ map: a.original, color: '#eef2ff' });
  // remap the painted position of each vertex (a.project) linearly onto the chosen patch of the original;
  // the stone takes a taller weathered slice (v .64-.731) over the nave's painted band (v .635-.766)
  const patchUV = (pos: THREE.BufferAttribute, lead: boolean): Float32Array => {
    const [u0, u1, v0, v1] = lead ? [0.448, 0.536, 0.611, 0.64] : [0.507, 0.555, 0.64, 0.731];
    const [pv0, pv1] = lead ? [0.36, 0.77] : [0.635, 0.766];
    const uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const q = a.project(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)));
      const su = q ? Math.min(1, Math.max(0, (q.u - 0.3) / 0.35)) : 0.5;
      const sv = q ? Math.min(1, Math.max(0, (q.v - pv0) / (pv1 - pv0))) : 0.5;
      const tu = u0 + su * (u1 - u0);
      const tv = v0 + sv * (v1 - v0);
      uv[i * 2] = tu;
      uv[i * 2 + 1] = 1 - tv;
    }
    return uv;
  };
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.name.includes('lancet')) return;
    if (!(m.name.startsWith('nave:') || m.name.startsWith('west-front'))) return;
    const lead = m.name.includes('roof');
    const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
    m.geometry.setAttribute('uv', new THREE.BufferAttribute(patchUV(pos, lead), 2));
    m.material = lead ? leadMat : stoneMat;
  });
}

/** Six faces of a block whose near and far ends share the image rect [u0, u1] x [v0, v1]. */
function box(P: Tools['P'], u0: number, u1: number, v0: number, v1: number, d0: number, d1: number): THREE.Vector3[][] {
  const n = [P(u0, v0, d0), P(u1, v0, d0), P(u1, v1, d0), P(u0, v1, d0)];
  const f = [P(u0, v0, d1), P(u1, v0, d1), P(u1, v1, d1), P(u0, v1, d1)];
  return [n, f, [n[0], n[1], f[1], f[0]], [n[3], n[2], f[2], f[3]], [n[0], n[3], f[3], f[0]], [n[1], n[2], f[2], f[1]]];
}

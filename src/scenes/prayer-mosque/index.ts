import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../../atelier';
import { COURT, GRID_BLOCKS, buildFabric, buildPaving, buildShell } from './architecture';
import { COURT_D, DOOR, DS, EYE, FOV, HORIZON, IMPOST_TOP, PITCH, XS, levelAt, painterOffset, project, ray, w2g } from './calib';
import { buildFigures } from './figures';
import { RUG_UV, buildFloorings, buildLamps, buildPigeons } from './furnish';
import { Painter3 } from './paint';

/**
 * Jean-Léon Gérôme, Prayer in the Mosque (by 1874), The Metropolitan Museum of Art 87.15.130.
 *
 * The painter stands in the stone aisle of a hypostyle hall, 4 m short of the first rank of
 * columns. Every column, banded pier, two-centred arch (with its banded soffit), spandrel,
 * tie beam and boarded ceiling of a 7 x 8 bay grid is modelled; Gérôme's paint is laid on
 * whatever the painter saw and the rest wears its own stone. Ahead: the red-robed man on his
 * prayer rug under the great chandelier, two men at the right column, the centre row on the
 * yellow mat, the left bay's worshippers and the flock of pigeons. Behind him: stone benches,
 * the grilled entrance wall and a door into a sunlit court; to the left the qibla wall and its
 * mihrab; to the right a wall of grilled windows, the light's source.
 */

/** the rug, in world x/z (the red-robed man prays on it; walkers go round) */
const RUG_XZ = RUG_UV.map(([u, v]) => {
  const p = levelAt(u, v, 0);
  return [p.x, p.z] as [number, number];
});

function insideQuad(q: Array<[number, number]>, x: number, z: number, pad: number): boolean {
  let inside = true;
  let near = Infinity;
  const n = q.length;
  // orientation-independent: same sign for all edges
  let sign = 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = q[i];
    const [bx, bz] = q[(i + 1) % n];
    const cr = (bx - ax) * (z - az) - (bz - az) * (x - ax);
    const s = Math.sign(cr);
    if (s !== 0) {
      if (sign === 0) sign = s;
      else if (s !== sign) inside = false;
    }
    const ex = bx - ax;
    const ez = bz - az;
    const l2 = ex * ex + ez * ez;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
    near = Math.min(near, Math.hypot(ax + ex * t - x, az + ez * t - z));
  }
  return inside || near < pad;
}

function bounded(x: number, z: number): boolean {
  const [gx, gd] = w2g(x, z);
  const B = 0.28;
  const inHall = gx > XS[0] + 0.5 + B && gx < XS[XS.length - 1] - 0.5 - B && gd > DS[0] + 0.5 + B;
  const inDoor = Math.abs(gx - DOOR.gx) < DOOR.half - B && gd > DS[0] - 0.7 && gd < DS[0] + 0.9;
  const inCourt = gx > COURT.x0 + 0.4 + B && gx < COURT.x1 - 0.4 - B && gd > COURT_D + 0.35 + B && gd < DS[0] - 0.45;
  if (!inHall && !inDoor && !inCourt) return false;
  for (const [a0, b0, a1, b1] of GRID_BLOCKS) if (gx > a0 - B && gx < a1 + B && gd > b0 - B && gd < b1 + B) return false;
  if (insideQuad(RUG_XZ, x, z, 0.3)) return false;
  return true;
}

/** first hit of the painter's ray through (u, v) on the given meshes (both faces) */
function painterHit(u: number, v: number, meshes: THREE.Mesh[]): { point: THREE.Vector3; object: THREE.Mesh } | null {
  const rc = new THREE.Raycaster(new THREE.Vector3(0, EYE, 0), ray(u, v).normalize(), 0.1, 200);
  const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  let best: { point: THREE.Vector3; object: THREE.Mesh; d: number } | null = null;
  for (const m of meshes) {
    const probe = new THREE.Mesh(m.geometry, both);
    probe.matrixWorld.copy(m.matrixWorld);
    const hit = rc.intersectObject(probe, false)[0];
    if (hit && (!best || hit.distance < best.d)) best = { point: hit.point.clone(), object: m, d: hit.distance };
  }
  both.dispose();
  return best ? { point: best.point, object: best.object } : null;
}

/** take every modelled column out of the painted floor (and the principal ones out entirely) */
function eraseColumns(a: AtelierContext, cols: Array<{ at: [number, number]; full: boolean }>): void {
  for (const c of cols) {
    const top = c.full ? IMPOST_TOP + 0.05 : EYE + 0.2;
    const pts: Array<[number, number]> = [];
    for (const y of [0, top * 0.5, top]) {
      for (const [dx, dz] of [[-0.36, -0.36], [0.36, -0.36], [0.36, 0.36], [-0.36, 0.36]]) {
        const x = c.at[0] + dx;
        const z = c.at[1] + dz;
        const p = project(new THREE.Vector3(x + painterOffset(x, z, y), y, z));
        if (p) pts.push([p.u, p.v]);
      }
    }
    if (pts.length < 6) continue;
    if (!pts.some(([u, v]) => u > -0.05 && u < 1.05 && v > -0.05 && v < 1.05)) continue;
    a.erase(hull(pts), 3);
  }
}

function hull(pts: Array<[number, number]>): Array<[number, number]> {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Array<[number, number]> = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Array<[number, number]> = [];
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** daylight through the grilled windows of the right-hand wall, high and from slightly behind */
const CAST: [number, number, number] = [0.42, 0.9, 0.2];

export const createWorld = makeAtelier({
  id: 'prayer-mosque',
  eye: EYE,
  fov: FOV,
  pitch: PITCH,
  kind: 'interior',
  // timber ceiling, warm limewashed stone, the shaded lower wall
  sky: ['#3c1a0c', '#a28d6a', '#6c4d29'],
  floor: ['#6c4e24', '#47331a'],
  horizon: HORIZON,
  range: 15,
  depth: 46,
  backWall: 46,
  ceiling: 12.4,
  roomHalfWidth: 24,
  bounded,
  // daylight through the grilled windows of the right-hand wall, high and from slightly behind
  cast: CAST,
  build(a) {
    const pt = new Painter3(a);
    const fabric = buildFabric(a, pt);
    const shell = buildShell(a, pt);
    buildPaving(a, pt);
    const lamps = buildLamps(a, pt);
    const floors = buildFloorings(a, pt);
    const birds = buildPigeons(a, pt);
    const figs = buildFigures(a, pt);

    // modelled things leave the distant paint: chandelier, lamps, rug, birds, every column's foot
    for (const o of lamps.erase) a.erase(o, 6);
    for (const o of birds.erase) a.erase(o, 4);
    // the birds' contact shade on the stone; the cast shade falls away from the key light
    pt.contacts(birds.contacts, new THREE.Vector3(...CAST));
    a.erase(RUG_UV, 6);
    eraseColumns(
      a,
      fabric.columns.map((c) => ({ at: c.at, full: c.principal })),
    );

    a.scene.updateMatrixWorld(true);

    // ---- the five measured anchors, each on the object it names
    a.mark('cap', figs.man, a.pixel(0.697658, 0.631515, figs.manDepth - 0.12));
    a.mark('lamp', lamps.pendant, lamps.pendantPoint);
    const arch = painterHit(0.454223, 0.315758, fabric.arcades);
    if (arch) a.mark('arch', arch.object, arch.point);
    const c1 = fabric.column(-4.0, 10.4);
    const col = c1 && painterHit(0.2044, 0.611515, [c1.mesh]);
    if (c1 && col) a.mark('column', c1.mesh, col.point);
    a.mark('rug', floors.rug, levelAt(0.599716, 0.890303, 0.014));

    // free canvas textures with the world
    const textures = [...shell.textures, ...floors.textures];
    a.scene.addEventListener('removed', () => {
      for (const t of textures) t.dispose();
    });

    pt.install();
  },
});

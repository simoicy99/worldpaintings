import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BARK, BARK_SHADE, FAR_LEAF, foliage, type Cloud } from './flora';
import { place, rng, slab, stipple, tube, type Part } from './make';
import { waterDistance } from './terrain';

const DEG = Math.PI / 180;
const QUAY = ['#bdac91', '#c4b59c', '#b0a088', '#cbbfa6'];
const HOUSE = ['#c9bda6', '#bfb39c', '#d2c7b0'];
const ROOF = ['#8f7f84', '#84767c', '#9a8a88'];

/** True when a world point would show inside the painter's canvas (with a margin). */
function inCanvas(a: AtelierContext, x: number, y: number, z: number, margin = 0.06): boolean {
  const q = a.project(new THREE.Vector3(x, y, z));
  return !!q && q.u > -margin && q.u < 1 + margin && q.v > -0.4 && q.v < 1.2;
}

/**
 * The opposite bank of the Seine where the canvas no longer shows it: the pale
 * quay wall, its trees, a few houses and a works chimney, on the same far
 * circle the painted quay sits on, starting just left of the frame.
 */
export function buildFarBank(a: AtelierContext): void {
  const g = a.group('far-bank');
  const rand = rng('asnieres');
  const wall: Part[] = [];
  const trees: Cloud[] = [];
  const R = 147;
  const step = 2.4;
  for (let az = -30; az > -172; az -= step) {
    const x = R * Math.sin(az * DEG);
    const z = -R * Math.cos(az * DEG);
    if (inCanvas(a, x, 3, z, 0.02)) continue;
    const y = a.ground(x, z);
    const w = R * step * DEG * 1.04;
    wall.push({ geo: place(slab(w, 3.3, 1.2), [x, y + 1.6, z], [0, -az * DEG, 0]), palette: QUAY, shade: ['#9a9488', '#a09a90'] });
    const n = 1 + Math.floor(rand() * 2);
    for (let i = 0; i < n; i++) {
      const rr = R + 5 + rand() * 10;
      const aa = (az + (rand() - 0.5) * step) * DEG;
      const h = 4.5 + rand() * 4.5;
      trees.push({ c: [rr * Math.sin(aa), y + 3.2 + h * 0.75, -rr * Math.cos(aa)], r: [5.5 + rand() * 4, h, 5 + rand() * 3] });
    }
  }
  // houses behind the quay and the chimney of the works
  for (const [az, w, h] of [
    [-58, 9, 6.5],
    [-74, 12, 8],
    [-79, 7, 5.5],
    [-112, 10, 7],
    [-139, 8, 6],
  ] as const) {
    const rr = R + 4;
    const x = rr * Math.sin(az * DEG);
    const z = -rr * Math.cos(az * DEG);
    const y = a.ground(x, z) + 3.2;
    wall.push({ geo: place(slab(w, h, 6), [x, y + h / 2, z], [0, -az * DEG, 0]), palette: HOUSE, shade: ['#a59f98'] });
    const roof = new THREE.CylinderGeometry(0.2, w * 0.74, h * 0.45, 4, 1);
    wall.push({ geo: place(roof, [x, y + h + h * 0.22, z], [0, -az * DEG + Math.PI / 4, 0], [1, 1, 0.62]), palette: ROOF });
  }
  {
    const az = -93;
    const x = (R + 8) * Math.sin(az * DEG);
    const z = -(R + 8) * Math.cos(az * DEG);
    const y = a.ground(x, z);
    wall.push({ geo: tube([[x, y, z], [x, y + 27, z]], [1.1, 0.7], 8, 6), palette: ['#9a6a5a', '#8a5f52', '#a67864'] });
  }
  stipple(a, 'far-bank:quay', wall, g);
  foliage(a, 'far-bank:trees', trees, g, 'asnieres-leaves', { dab: 2.6, density: 0.5, max: 70, palette: FAR_LEAF, heart: 0.85, mass: true, shadow: false });
}

/**
 * The rest of the park beyond the walk: light modelled trees on the island
 * side only, never inside the painter's frame, so the right and rear views
 * close with trunks and crowns at real, different distances.
 */
export function buildParkBackdrop(a: AtelierContext): void {
  const g = a.group('park-backdrop');
  const rand = rng('ile');
  const wood: Part[] = [];
  const leavesNear: Cloud[] = [];
  const leavesFar: Cloud[] = [];
  let made = 0;
  // the first trees stand just outside the right edge of the canvas, where the painted distance stops
  const edge: [number, number][] = [];
  for (let i = 0; i < 9; i++) edge.push([(37 + (i % 3) * 3.5) * DEG, 27 + i * 7.5]);
  for (let tries = 0; tries < 400 && made < 70; tries++) {
    const fixed = edge[tries];
    const az = fixed ? fixed[0] : rand() * Math.PI * 2;
    const r = fixed ? fixed[1] : 25 + Math.pow(rand(), 0.8) * 62;
    const x = r * Math.sin(az);
    const z = -r * Math.cos(az);
    if (waterDistance(x, z) > -3) continue;
    const h = 7 + rand() * 5;
    if (inCanvas(a, x, 0, z, 0.12) || inCanvas(a, x, h, z, 0.12) || inCanvas(a, x - 4, h, z, 0.12) || inCanvas(a, x + 4, h, z, 0.12)) continue;
    const y = a.ground(x, z);
    const trunk = h * (0.34 + rand() * 0.1);
    const lx = (rand() - 0.5) * 0.8;
    const lz = (rand() - 0.5) * 0.8;
    wood.push({
      geo: tube(
        [
          [x, y - 0.2, z],
          [x + lx * 0.4, y + trunk * 0.55, z + lz * 0.4],
          [x + lx, y + trunk + 1.2, z + lz],
        ],
        [0.34, 0.24, 0.15],
        6,
        3,
      ),
      palette: BARK,
      shade: BARK_SHADE,
    });
    const cr = 2.6 + rand() * 1.8;
    const a0 = rand() * Math.PI * 2;
    for (let i = 0; i < 5; i++) {
      const aa = a0 + i * 1.7 + rand() * 0.6;
      const d = i === 0 ? 0 : cr * (0.55 + rand() * 0.45);
      const k = i === 0 ? 0.8 : 0.45 + rand() * 0.35;
      (r < 45 ? leavesNear : leavesFar).push({
        c: [x + lx + Math.sin(aa) * d, y + trunk + 1.2 + cr * (i === 0 ? 0.8 : 0.1 + rand() * 0.75), z + lz + Math.cos(aa) * d],
        r: [cr * k * (0.85 + rand() * 0.3), cr * k * (0.6 + rand() * 0.25), cr * k * (0.85 + rand() * 0.3)],
      });
    }
    made++;
  }
  stipple(a, 'park-backdrop:trunks', wood, g);
  foliage(a, 'park-backdrop:crowns-near', leavesNear, g, 'ile-near', { dab: 0.42, density: 14, max: 240, palette: FAR_LEAF, heart: 0.7, mass: true, shadow: false });
  foliage(a, 'park-backdrop:crowns-far', leavesFar, g, 'ile-far', { dab: 0.8, density: 2.2, max: 60, palette: FAR_LEAF, heart: 0.85, mass: true, shadow: false });
}

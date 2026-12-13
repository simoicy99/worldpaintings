// node --import ./src/scenes/bedroom/tools/ts-resolve.mjs src/scenes/bedroom/tools/check-cloth.mjs
// Regression: the red cover of bed:bedding must keep one winding direction in painting UV space,
// so the vermilion swatch is never mirrored into a reversed checker. Throws on failure.
import * as THREE from 'three';
import { buildBedroom } from '../build';
import { CAL } from '../layout';

const t = new THREE.Texture();
const room = buildBedroom({ painting: t, floor: t, wall: t });
const mesh = room.root.getObjectByName('bed:bedding');
if (!mesh?.isMesh) throw new Error('bed:bedding mesh not found');
const geo = mesh.geometry;
const uvA = geo.getAttribute('uv');
if (!uvA) throw new Error('bed:bedding has no uv attribute');

// every attribute and the index of the full mesh must be finite
for (const [name, a] of Object.entries(geo.attributes)) {
  for (const v of a.array) if (!Number.isFinite(v)) throw new Error(`non-finite value in bed:bedding attribute ${name}`);
}
if (geo.index) for (const v of geo.index.array) if (!Number.isFinite(v)) throw new Error('non-finite index in bed:bedding');

const triCount = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
const vert = (k) => (geo.index ? geo.index.getX(k) : k);
// painting pixels: u along W, v inverted for y
const px = (v) => [uvA.getX(v) * CAL.W, (1 - uvA.getY(v)) * CAL.H];
const inCover = ([x, y]) => x >= 905 && x <= 991 && y >= 555 && y <= 705;

let cover = 0, pos = 0, neg = 0, degen = 0;
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
for (let k = 0; k < triCount; k++) {
  const [a, b, c] = [0, 1, 2].map((j) => px(vert(3 * k + j)));
  if (![a, b, c].every(inCover)) continue;
  cover++;
  for (const [x, y] of [a, b, c]) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  if (Math.abs(det) < 1e-8) degen++;
  else if (det > 0) pos++;
  else neg++;
}

const spanX = maxX - minX, spanY = maxY - minY;
console.log(`cover triangles ${cover} positive ${pos} negative ${neg} degenerate ${degen} uv span px x ${spanX.toFixed(1)} y ${spanY.toFixed(1)}`);

const fail = [];
if (cover < 2500) fail.push(`cover triangles ${cover} < 2500`);
if (degen !== 0) fail.push(`${degen} degenerate cover triangles`);
if (pos !== 0 && neg !== 0) fail.push(`mixed winding: ${pos} positive vs ${neg} negative`);
if (!(spanX > 40)) fail.push(`uv x span ${spanX.toFixed(1)} px not > 40`);
if (!(spanY > 50)) fail.push(`uv y span ${spanY.toFixed(1)} px not > 50`);
if (fail.length) throw new Error(`check-cloth failed: ${fail.join('; ')}`);
console.log('check-cloth ok');

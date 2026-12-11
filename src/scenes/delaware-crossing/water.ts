import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { coveredAt } from './paint';
import { hullInside, PANS } from './plan';
import { polyDist } from './util';

/**
 * The open water the boat and its crew hide from the painter's eye. There the plate carries only
 * the atelier's fill (streaks pulled in from round the hull), which a walker going round the prow
 * or along the gunwale would see lying on the river. It gets the painting's own open water
 * instead: the dark green-grey water in the boat's shadow beyond the pile (u 0.565-0.655,
 * v 0.855-0.925), its few ice flecks taken out, laid in world space just over the water and faded
 * out over its last two cells. Only cells the hull and figures hide entirely are laid, so nothing
 * changes from the painter's place.
 */

const PATCH = { u0: 0.565, u1: 0.655, v0: 0.855, v1: 0.925 };
const STEP = 0.2;
const Y = 0.008;

export function buildHiddenWater(a: AtelierContext): THREE.Mesh | null {
  const img = a.original.image as CanvasImageSource & { width: number; height: number };
  const W = a.size.width;
  const H = a.size.height;
  const sx = Math.round(PATCH.u0 * W);
  const sy = Math.round(PATCH.v0 * H);
  const sw = Math.round((PATCH.u1 - PATCH.u0) * W);
  const sh = Math.round((PATCH.v1 - PATCH.v0) * H);
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
  // flecks of ice and spray (well above the median) would repeat as spots: set them to the median
  const data = g.getImageData(0, 0, sw, sh);
  const px = data.data;
  const lum: number[] = [];
  for (let i = 0; i < px.length; i += 4) lum.push(px[i] + px[i + 1] + px[i + 2]);
  const sorted = [...lum].sort((x, y) => x - y);
  const med = sorted[sorted.length >> 1];
  let mr = 0;
  let mg = 0;
  let mb = 0;
  let n = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (Math.abs(lum[i >> 2] - med) > 12) continue;
    mr += px[i];
    mg += px[i + 1];
    mb += px[i + 2];
    n++;
  }
  if (n) {
    for (let i = 0; i < px.length; i += 4) {
      const over = lum[i >> 2] - med;
      if (over <= 24) continue;
      const k = Math.min(1, (over - 24) / 24);
      px[i] += (mr / n - px[i]) * k;
      px[i + 1] += (mg / n - px[i + 1]) * k;
      px[i + 2] += (mb / n - px[i + 2]) * k;
    }
    g.putImageData(data, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping;
  tex.anisotropy = 4;

  const x0 = -7.5;
  const x1 = 9.5;
  const z0 = -19;
  const z1 = -7.5;
  const nx = Math.round((x1 - x0) / STEP);
  const nz = Math.round((z1 - z0) / STEP);
  const ok: boolean[] = [];
  const p = new THREE.Vector3();
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const x = x0 + i * STEP;
      const z = z0 + j * STEP;
      let good = hullInside(x, z) < -0.02 && PANS.every((pan) => polyDist(x, z, pan.poly) < -0.05);
      if (good) {
        const q = a.project(p.set(x, Y, z));
        good = !!q && coveredAt(a, q.u, q.v, -z - 0.3);
      }
      ok.push(good);
    }
  }
  // cells from the edge of the hidden ground, for the fade
  const at = (i: number, j: number): boolean => i >= 0 && j >= 0 && i <= nx && j <= nz && ok[j * (nx + 1) + i];
  const edge = (i: number, j: number): number => {
    for (let r = 0; r < 2; r++) {
      for (let dj = -r - 1; dj <= r + 1; dj++) for (let di = -r - 1; di <= r + 1; di++) if (!at(i + di, j + dj)) return r;
    }
    return 2;
  };
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const id = new Map<number, number>();
  const vert = (i: number, j: number): number => {
    const k = j * (nx + 1) + i;
    let n = id.get(k);
    if (n === undefined) {
      const x = x0 + i * STEP;
      const z = z0 + j * STEP;
      n = pos.length / 3;
      pos.push(x, Y, z);
      // the patch is seen foreshortened: a tile 1.6 m across by 0.7 m deep keeps its ripples level
      uv.push(x / 1.6, -z / 0.7);
      col.push(1, 1, 1, edge(i, j) / 2);
      id.set(k, n);
    }
    return n;
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      if (!(at(i, j) && at(i + 1, j) && at(i, j + 1) && at(i + 1, j + 1))) continue;
      const a0 = vert(i, j);
      const b0 = vert(i + 1, j);
      const c0 = vert(i, j + 1);
      const d0 = vert(i + 1, j + 1);
      index.push(a0, c0, b0, b0, c0, d0);
    }
  }
  if (!index.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });
  mat.addEventListener('dispose', () => tex.dispose());
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'hidden-water';
  a.scene.add(mesh);
  return mesh;
}

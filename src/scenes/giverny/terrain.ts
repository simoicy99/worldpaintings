import * as THREE from 'three';
import { Sampler, paintedAt, type Textures } from './assets';
import { inFrame, onPlaneY } from './calib';
import { C, Mesher, clamp, lerp, mixC, mulC, noise, rng, smooth, type RGB } from './geo';
import { POND, WATER, offCanvas, pathDist, pondDist, terrainY } from './layout';
import { blossomGeometry, buildLilyPads } from './lilies';

const GRASS_A = C(0.27, 0.43, 0.19);
const GRASS_B = C(0.42, 0.57, 0.24);
const PATH = C(0.72, 0.53, 0.4);
const PATH_LIGHT = C(0.93, 0.8, 0.6);
const PATH_SHADE = C(0.5, 0.38, 0.43);
const BANK = C(0.3, 0.26, 0.15);
const BANK_RUST = C(0.44, 0.3, 0.2);
const BANK_MOSS = C(0.24, 0.33, 0.16);
const BED = C(0.15, 0.2, 0.12);
const LAWN = C(0.66, 0.76, 0.34);

function groundColour(x: number, z: number, plate: Sampler): RGB {
  const d = pondDist(x, z);
  const n1 = noise(x * 0.9 + 3, z * 0.9 - 7);
  const n2 = noise(x * 2.6 - 11, z * 2.6 + 5);
  let c = mixC(GRASS_A, GRASS_B, n1 * 0.7 + n2 * 0.3);
  if (z > 10.9 && Math.abs(x - 0.5) < 9) c = mixC(c, LAWN, smooth((z - 10.9) / 1.2) * (0.75 + 0.25 * n2));
  const p = pathDist(x, z);
  const edge = 0.92 + 0.22 * (n2 - 0.5);
  if (p < edge + 0.25) {
    // ochre earth with dappled light and violet shade, as in the direction studies
    const dap = noise(x * 1.5 + 40, z * 1.5 + 9) * 0.65 + n2 * 0.35;
    let pc = PATH;
    if (dap > 0.56) pc = mixC(PATH, PATH_LIGHT, smooth((dap - 0.56) / 0.12));
    else if (dap < 0.42) pc = mixC(PATH, PATH_SHADE, smooth((0.42 - dap) / 0.14));
    c = mixC(pc, c, smooth((p - edge) / 0.25));
  }
  if (d < 1.0) {
    // The bared earth of the bank comes and goes: wide and dark in the bays, gone where turf or
    // the path's ochre runs to the water. Inside the painter's frame it keeps its even fitted width.
    const free = offCanvas(x, z);
    const reach = noise(x * 0.85 + 17, z * 0.85 - 3);
    const width = lerp(0.75, lerp(0.14, 1.0, smooth((reach - 0.3) / 0.4)), free);
    const earth = mixC(BANK, noise(x * 0.8 - 5, z * 0.8 + 21) > 0.5 ? BANK_RUST : BANK_MOSS, free * 0.55 * smooth(Math.abs(noise(x * 0.8 - 5, z * 0.8 + 21) - 0.5) / 0.3));
    if (free > 0 && reach < 0.36 && p < edge + 1.1) c = mixC(c, mixC(PATH, PATH_SHADE, 0.35), free * 0.5 * smooth((0.36 - reach) / 0.12) * (1 - smooth((d - 0.2) / 0.7)));
    if (d < width) c = mixC(earth, c, lerp(0, 0.28, free) + lerp(1, 0.72, free) * smooth((d - 0.1) / Math.max(0.05, width - 0.1)));
  }
  if (d < 0.12) c = mixC(BED, c, lerp(smooth((d + 0.3) / 0.42), 1, 0.5 * offCanvas(x, z)));
  const painted = paintedAt(plate, x, terrainY(x, z), z, 0.95);
  if (painted && d > 0 && d < 2.6) c = mixC(c, painted, 0.6);
  return c;
}

export interface Pond {
  group: THREE.Group;
  materials: THREE.Material[];
  nearPad: THREE.Vector3;
  counts: { pads: number; blossoms: number };
}

export function buildGround(tex: Textures, plate: Sampler): { mesh: THREE.Mesh; material: THREE.Material } {
  const S = 27;
  const STEP = 0.3;
  const n = Math.round((2 * S) / STEP);
  const pos = new Float32Array((n + 1) * (n + 1) * 3);
  const col = new Float32Array((n + 1) * (n + 1) * 3);
  const uv = new Float32Array((n + 1) * (n + 1) * 2);
  let k = 0;
  for (let j = 0; j <= n; j += 1) {
    for (let i = 0; i <= n; i += 1) {
      const x = -S + i * STEP;
      const z = -S + j * STEP;
      pos[k * 3] = x;
      pos[k * 3 + 1] = terrainY(x, z);
      pos[k * 3 + 2] = z;
      const c = groundColour(x, z, plate);
      col.set(c, k * 3);
      uv[k * 2] = x / 2.3 + z * 0.07;
      uv[k * 2 + 1] = z / 2.3 - x * 0.07;
      k += 1;
    }
  }
  const idx = new Uint32Array(n * n * 6);
  let q = 0;
  for (let j = 0; j < n; j += 1) {
    for (let i = 0; i < n; i += 1) {
      const a = j * (n + 1) + i;
      const b = a + n + 1;
      idx.set([a, b, a + 1, a + 1, b, b + 1], q);
      q += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, map: tex.brush, color: new THREE.Color(1.27, 1.27, 1.27) });
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'ground';
  mesh.receiveShadow = true;
  return { mesh, material };
}

/** Water sheet with the canvas laid flat on it, raised pads and modelled blossoms. */
export function buildPond(tex: Textures): Pond {
  const group = new THREE.Group();
  group.name = 'pond';
  const m = new Mesher();
  m.quad([-8, WATER, 0], [8, WATER, 0], [8, WATER, -16], [-8, WATER, -16], [1, 1, 1], [0, 1, 1, 0]);
  const waterMat = new THREE.MeshLambertMaterial({ map: tex.water, color: new THREE.Color(1.0, 1.0, 1.0) });
  const water = new THREE.Mesh(m.build(), waterMat);
  water.name = 'water';
  water.receiveShadow = true;
  group.add(water);

  const ws = new Sampler(tex.water, 512, 512);
  const at = (x: number, z: number): RGB | null => ws.srgb((x + 8) / 16, -z / 16);
  const lin = new THREE.Color();
  const toLin = (s: RGB, gain: number): RGB => {
    lin.setRGB(Math.min(1, s[0] * gain), Math.min(1, s[1] * gain), Math.min(1, s[2] * gain), THREE.SRGBColorSpace);
    return [lin.r, lin.g, lin.b];
  };
  const r = rng(5);
  const pads: { x: number; z: number; s: number; c: RGB }[] = [];
  const blooms: { x: number; z: number; s: number; c: RGB }[] = [];
  const PINK = C(0.97, 0.8, 0.83), CREAM = C(0.98, 0.94, 0.8);
  const nearPad = onPlaneY(945, 1232, WATER);
  pads.push({ x: nearPad.x, z: nearPad.z, s: 0.085, c: toLin(at(nearPad.x, nearPad.z) ?? [0.8, 0.75, 0.85], 1.05) });
  for (let i = 0; i < 9000 && pads.length < 720; i += 1) {
    const x = lerp(-5.6, 5.6, r());
    const z = lerp(-13.5, -1.75, r());
    if (pondDist(x, z) > -0.18) continue;
    const s = at(x, z);
    if (!s) continue;
    const lum = (s[0] + s[1] + s[2]) / 3;
    const mx = Math.max(s[0], s[1], s[2]);
    const mn = Math.min(s[0], s[1], s[2]);
    if (s[0] > 0.84 && lum > 0.74 && blooms.length < 54 && !blooms.some((b) => Math.hypot(b.x - x, b.z - z) < 0.62)) {
      // a scattered note, not a row of stars: the stroke's own colour leaning to pale pink or cream
      blooms.push({ x, z, s: lerp(0.06, 0.1, r()), c: mixC(toLin(s, 1.08), r() < 0.55 ? PINK : CREAM, lerp(0.3, 0.6, r())) });
    } else if (lum > 0.6 && mx - mn < 0.3 && s[2] > s[0] * 0.86) {
      // pale celadon and lilac strokes are pads catching the light
      pads.push({ x, z, s: lerp(0.03, 0.066, r()), c: toLin(s, 1.04 + 0.08 * r()) });
    }
  }

  // Leaves gathered against the bank where the painter's frame does not reach: small rafts of
  // differing size lying across the water's edge, so the bank is met by pads and not by a line.
  const painted = pads.length;
  const rb = rng(73);
  for (let i = 0; i < 900 && pads.length < painted + 230; i += 1) {
    const [ex, ez] = POND[Math.floor(rb() * POND.length) % POND.length];
    if (inFrame(ex, WATER, ez, 60)) continue;
    if (rb() < 0.35) continue; // stretches of open water between the rafts
    const n = 2 + Math.floor(rb() * 6);
    const big = lerp(0.055, 0.105, rb());
    for (let q = 0; q < n; q += 1) {
      const a = rb() * 6.283, dist = lerp(0.05, 0.6, rb());
      const x = ex + Math.cos(a) * dist, z = ez + Math.sin(a) * dist * 0.8;
      if (terrainY(x, z) > WATER - 0.015 || pondDist(x, z) < -0.75 || inFrame(x, WATER, z, 60)) continue;
      const s = at(x, z);
      if (!s) continue;
      const pale: RGB = [lerp(s[0], 0.7, 0.55), lerp(s[1], 0.82, 0.55), lerp(s[2], 0.72, 0.55)];
      pads.push({ x, z, s: big * lerp(0.5, 1, rb()), c: toLin(pale, 1) });
    }
  }

  // pads: painted cut-outs lying on the water (lilies.ts); the measured near pad stays first
  const lily = buildLilyPads(pads, { y: WATER, colour: (x, z, gain) => { const s = at(x, z); return s ? toLin(s, gain) : null; }, inside: (x, z) => pondDist(x, z) < -0.35 }, r, painted, rb);
  const padMat = lily.material;
  group.add(lily.mesh);
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();

  const bloomMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const bloomMesh = new THREE.InstancedMesh(blossomGeometry(r), bloomMat, blooms.length);
  bloomMesh.name = 'lily-blossoms';
  blooms.forEach((p, i) => {
    Q.setFromAxisAngle(UP, r() * 6.28);
    M.compose(new THREE.Vector3(p.x, WATER + 0.02, p.z), Q, new THREE.Vector3(p.s * lerp(0.9, 1.15, r()), p.s * clamp(0.7 + r() * 0.5, 0.7, 1.2), p.s * lerp(0.9, 1.15, r())));
    bloomMesh.setMatrixAt(i, M);
    bloomMesh.setColorAt(i, col.setRGB(p.c[0], p.c[1], p.c[2]));
  });
  bloomMesh.castShadow = true;
  group.add(bloomMesh);

  return { group, materials: [waterMat, padMat, bloomMat], nearPad: new THREE.Vector3(nearPad.x, WATER + 0.012, nearPad.z), counts: { pads: pads.length, blossoms: blooms.length } };
}

/**
 * Isolated toolkit unit checks, run in a browser (they need a DOM for image decode):
 * open /src/atelier/qa/checks.html under `npm run dev`. Result lands in #out and document.title.
 */
import * as THREE from 'three';
import { makeAtelier, type AtelierContext } from '../index';
import { Nav } from '../nav';
import { Painter } from '../painter';
import { dilate, fillPolygon, inpaint } from '../raster';
import { delaunay, reliefGeometry } from '../relief';

const lines: string[] = [];
let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) failures++;
  lines.push(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`);
}
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;

function painterChecks(): void {
  for (const [pitch, aspect] of [
    [0, 1.6],
    [-12, 0.78],
    [9, 1.33],
  ]) {
    const p = new Painter(1.6, 48, pitch, aspect);
    let worst = 0;
    let worstDepth = 0;
    for (let i = 0; i < 200; i++) {
      const u = Math.random();
      const v = Math.random();
      const d = 0.5 + Math.random() * 400;
      const w = p.pixel(u, v, d);
      const q = p.project(w);
      if (!q) {
        worst = Infinity;
        continue;
      }
      worst = Math.max(worst, Math.abs(q.u - u), Math.abs(q.v - v));
      worstDepth = Math.max(worstDepth, Math.abs(-w.z - d));
    }
    check(`pixel/project round trip pitch ${pitch} aspect ${aspect}`, worst < 1e-9 && worstDepth < 1e-9, `uv err ${worst.toExponential(1)}`);
    // the frame centre row's elevation equals the pitch when v = 0.5
    check(`rowElevation(0.5, 0) = pitch (${pitch})`, near(p.rowElevation(0.5, 0), (pitch * Math.PI) / 180, 1e-9));
  }
}

function rasterChecks(): void {
  const W = 200;
  const H = 100;
  const g = new Uint8Array(W * H);
  fillPolygon(g, W, H, [
    [0.25, 0.2],
    [0.75, 0.2],
    [0.75, 0.8],
    [0.25, 0.8],
  ], 1);
  const area = g.reduce((s, x) => s + x, 0);
  check('fillPolygon area', area === 100 * 60, `${area}`);
  const d = g.slice();
  dilate(d, W, H, 5);
  const grown = d.reduce((s, x) => s + x, 0);
  check('dilate grows by ~radius', grown > 110 * 70 - 200 && grown < 110 * 70 + 50, `${grown}`);

  // inpaint: unmasked pixels untouched, masked sky filled from sky only (blue above split, green below)
  const img = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const sky = y < 50;
      img.set(sky ? [60, 90, 200, 255] : [40, 160, 50, 255], i);
    }
  }
  const before = img.slice();
  const mask = new Uint8Array(W * H);
  fillPolygon(mask, W, H, [
    [0.4, 0.3],
    [0.6, 0.3],
    [0.6, 0.7],
    [0.4, 0.7],
  ], 1);
  // paint a "figure" in the masked area
  for (let i = 0; i < W * H; i++) if (mask[i]) img.set([250, 10, 10, 255], i * 4);
  inpaint(img, W, H, mask, 50);
  let untouched = true;
  let skyOk = true;
  let groundOk = true;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const i = k * 4;
      if (!mask[k]) {
        if (img[i] !== before[i] || img[i + 1] !== before[i + 1] || img[i + 2] !== before[i + 2]) untouched = false;
      } else if (y < 50) {
        if (Math.abs(img[i] - 60) > 3 || Math.abs(img[i + 2] - 200) > 3) skyOk = false;
      } else if (Math.abs(img[i + 1] - 160) > 3 || Math.abs(img[i] - 40) > 3) groundOk = false;
    }
  }
  check('inpaint leaves unmasked paint untouched', untouched);
  check('inpaint fills sky from sky only', skyOk);
  check('inpaint fills ground from ground only', groundOk);

  // a unique bright feature beside the hole (a moon) is not copied or mirrored into the fill
  const moon = before.slice();
  for (let y = 22; y < 28; y++) for (let x = 30; x < 36; x++) moon.set([255, 250, 230, 255], (y * W + x) * 4);
  for (let i = 0; i < W * H; i++) if (mask[i]) moon.set([250, 10, 10, 255], i * 4);
  inpaint(moon, W, H, mask, 50);
  let brightest = 0;
  for (let i = 0; i < W * H; i++) if (mask[i]) brightest = Math.max(brightest, moon[i * 4]);
  check('inpaint does not duplicate a unique bright feature', brightest < 60 + 45, `max red ${brightest}`);

  // with a guide (registered empty landscape) the hole takes the guide's paint, matched in colour at its boundary
  const guide = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) guide.set(y < 50 ? [80, 110, 220, 255] : [60, 180, 70, 255], (y * W + x) * 4);
  const guided = before.slice();
  for (let i = 0; i < W * H; i++) if (mask[i]) guided.set([250, 10, 10, 255], i * 4);
  inpaint(guided, W, H, mask, 50, guide);
  let gErr = 0;
  for (let i = 0; i < W * H; i++) {
    if (!mask[i]) continue;
    for (let ch = 0; ch < 3; ch++) gErr = Math.max(gErr, Math.abs(guided[i * 4 + ch] - before[i * 4 + ch]));
  }
  check('guided inpaint matches the surrounding colour', gErr <= 3, `max err ${gErr}`);
}

function reliefChecks(): void {
  const p = new Painter(1.6, 50, -5, 1.4);
  for (const shape of ['rounded', 'hard', 'cloth', 'foliage'] as const) {
    const outline: [number, number][] = [
      [0.4, 0.3],
      [0.5, 0.25],
      [0.6, 0.32],
      [0.58, 0.8],
      [0.52, 0.8],
      [0.5, 0.55],
      [0.48, 0.8],
      [0.42, 0.8],
    ];
    const g = reliefGeometry(p, { outline, depth: 6, thickness: 0.4, shape, front: 0.4 });
    if (!g) {
      check(`relief ${shape} built`, false);
      continue;
    }
    const idx = g.getIndex()!.array;
    const edges = new Map<string, number>();
    for (let t = 0; t < idx.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = idx[t + k];
        const b = idx[t + ((k + 1) % 3)];
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    let open = 0;
    let fins = 0;
    for (const c of edges.values()) {
      if (c % 2) open++;
      else if (c > 2) fins++;
    }
    check(`relief ${shape} is watertight (every edge used an even number of times)`, open === 0, `${open} open, ${fins} zero-thickness fin edges, ${idx.length / 3} tris`);
    // silhouette is exact from the painter: every vertex projects inside the outline's box
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    let inBox = true;
    let minZ = Infinity;
    let maxZ = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const q = p.project(v)!;
      if (q.u < 0.4 - 1e-6 || q.u > 0.6 + 1e-6 || q.v < 0.25 - 1e-6 || q.v > 0.8 + 1e-6) inBox = false;
      minZ = Math.min(minZ, -v.z);
      maxZ = Math.max(maxZ, -v.z);
    }
    check(`relief ${shape} projects within its outline`, inBox);
    check(`relief ${shape} thickness within spec`, maxZ - minZ <= 0.4 * 1.35 + 1e-6 && maxZ - minZ > 0.1, `${(maxZ - minZ).toFixed(3)} m`);
  }
  const tris = delaunay([0, 1, 0, 1, 0.5], [0, 0, 1, 1, 0.5]);
  check('delaunay square with centre gives 4 triangles', tris.length === 4);
}

function navChecks(): void {
  const n = new Nav(10, (x) => x > -8);
  n.block(3, -3, 0.5);
  n.rectBlock(-2, -6, -1, -5);
  n.hullBlock([
    [4, -8],
    [6, -8],
    [5, -6],
  ]);
  check('nav: origin standable', n.canStand(0, 0));
  check('nav: outside range', !n.canStand(0, -10.5));
  check('nav: circle block with clearance', !n.canStand(3.7, -3) && n.canStand(3.8, -3));
  check('nav: rect block', !n.canStand(-1.5, -5.5) && n.canStand(-0.6, -5.5));
  check('nav: hull block', !n.canStand(5, -7.5) && n.canStand(5, -5.5));
  check('nav: bounded refinement', !n.canStand(-8.5, 0));
}

async function worldChecks(): Promise<void> {
  const scene = new THREE.Scene();
  let ctx: AtelierContext | null = null;
  const spec = {
    id: 'snap-the-whip',
    eye: 1.4,
    fov: 40,
    pitch: -3,
    kind: 'outdoor' as const,
    sky: ['#7d9cc0', '#c9d3cf', '#8f9a6a'] as [string, string, string],
    floor: ['#6f7d3c', '#4a5527'] as [string, string],
    horizon: 0.47,
    range: 12,
    depth: 260,
    height: (x: number, z: number) => 0.3 * Math.sin(x * 0.2) + 0.02 * z,
    build(a: AtelierContext) {
      ctx = a;
      const g = a.relief({ name: 'r', outline: [[0.45, 0.4], [0.55, 0.4], [0.55, 0.7], [0.45, 0.7]], depth: 8, thickness: 0.4, color: '#777' });
      a.mark('r-top', g, a.pixel(0.5, 0.42, 8));
    },
  };
  const world = await makeAtelier(spec)(scene);
  const a = ctx as AtelierContext | null;
  if (!a) {
    check('build hook ran', false);
    return;
  }
  const ref = new Image();
  ref.src = '/art/snap-the-whip/original.jpg?check';
  await ref.decode();
  check('decoded size matches the original', a.size.width === ref.naturalWidth && a.size.height === ref.naturalHeight, `${a.size.width}x${a.size.height}`);
  check('start aspect = decoded aspect', near(world.start.aspect, ref.naturalWidth / ref.naturalHeight, 1e-12));
  check('start eye = eye + height(0,0)', near(world.start.position[1], 1.4 + spec.height(0, 0), 1e-12));
  let worst = 0;
  for (let i = 0; i < 60; i++) {
    const u = 0.05 + 0.9 * Math.random();
    const v = 0.6 + 0.39 * Math.random();
    const p = a.fromGround(u, v);
    const q = a.project(p)!;
    worst = Math.max(worst, Math.abs(q.u - u), Math.abs(q.v - v), Math.abs(p.y - a.ground(p.x, p.z)));
  }
  check('fromGround lies on the ray and on the terrain', worst < 2e-3, worst.toExponential(2));
  let walk = 0;
  for (let i = 0; i < 50; i++) {
    const x = (Math.random() - 0.5) * 20;
    const z = (Math.random() - 0.5) * 20;
    walk = Math.max(walk, Math.abs(a.ground(x, z) - world.groundY(x, z)));
  }
  check('rendered terrain = height(x,z) in the walk area', walk < 1e-9);
  // the terrain rim sits on the painted horizon row, where the far wall begins
  const rim = a.fromGround(0.5, 0.47);
  const q = a.project(rim)!;
  check('terrain rim projects onto the painted horizon', Math.abs(q.v - 0.47) < 2e-3, `v=${q.v.toFixed(4)}`);
  check('landmark registered under its feature', world.landmarks['r-top']?.parent?.name === 'r');
  check('painter can stand at start', world.canStand(0, 0));
  check('relief base blocks walking', !world.canStand(0, -8.05));
  world.dispose?.();
  check('dispose detaches the world', scene.children.length === 0 && scene.fog === null);
}

async function main(): Promise<void> {
  painterChecks();
  rasterChecks();
  reliefChecks();
  navChecks();
  await worldChecks();
  const out = document.getElementById('out')!;
  out.textContent = lines.join('\n');
  const div = document.createElement('div');
  div.id = 'done';
  div.textContent = `${failures} failures\n` + lines.filter((l) => l.startsWith('FAIL')).join('\n');
  document.body.appendChild(div);
  document.title = 'done';
}

main().catch((e) => {
  const pre = document.createElement('pre');
  pre.textContent = String(e?.stack ?? e);
  document.body.appendChild(pre);
  document.title = 'error';
});

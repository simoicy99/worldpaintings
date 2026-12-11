import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { CHEST, DOOR, HALL, ROOM, RUG, WINDOW } from './plan';
import { fold, Painted, type Patch, type Sculptor } from './sculpt';
import type { UV } from './traces';

/** Cassatt's own wallpaper, skirting and chest paint: clean rectangles of the canvas and the metres they cover. */
const WALLPAPER: Patch = { rect: [0.012, 0.012, 0.285, 0.205], w: 0.426, h: 0.458 };
const SKIRTING: Patch = { rect: [0.006, 0.228, 0.07, 0.305], w: 0.11, h: 0.2 };
const CHEST_PAINT: Patch = { rect: [0.72, 0.006, 0.99, 0.2], w: 0.373, h: 0.42 };

const PLASTER = '#cdc8b8';
const JOINERY = '#c2bcaa';
const RAIL = '#6f6c68';

interface Opening {
  t0: number;
  t1: number;
  y0: number;
  y1: number;
}

/**
 * True where a surface behind the figures keeps the canvas as the painter saw it. Only points
 * well inside a figure's contour take substitute paint, so the change-over is always covered
 * by the figure from the painter's eye.
 */
function clear(s: Sculptor, u: number, v: number): boolean {
  const m = 0.01;
  return !(s.hidden(u, v) && s.hidden(u - m, v) && s.hidden(u + m, v) && s.hidden(u, v - m * 0.66) && s.hidden(u, v + m * 0.66));
}

/** One wall face from `from` to `to` (x, z) with skirting and paper, cut round openings given along its length. */
function wall(
  p: Painted,
  from: [number, number],
  to: [number, number],
  openings: Opening[],
  shade: number,
  direct?: (q: THREE.Vector3) => UV | null,
  fine?: [number, number, number],
): void {
  const L = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const dx = (to[0] - from[0]) / L;
  const dz = (to[1] - from[1]) / L;
  const rect = (t0: number, t1: number, y0: number, y1: number): void => {
    if (t1 - t0 < 1e-4 || y1 - y0 < 1e-4) return;
    for (const [b0, b1, patch] of [
      [0, ROOM.skirting, SKIRTING],
      [ROOM.skirting, ROOM.ceiling, WALLPAPER],
    ] as Array<[number, number, Patch]>) {
      const a0 = Math.max(y0, b0);
      const a1 = Math.min(y1, b1);
      if (a1 - a0 < 1e-4) continue;
      const step = fine && t0 >= fine[0] - 1e-6 && t1 <= fine[1] + 1e-6 && a1 <= fine[2] + 1e-6 ? 0.025 : undefined;
      p.quad([from[0] + dx * t0, a0, from[1] + dz * t0], [dx * (t1 - t0), 0, dz * (t1 - t0)], [0, a1 - a0, 0], patch, patch === SKIRTING ? shade * 0.97 : shade, {
        origin: [t0, a0 - b0],
        direct: step ? direct : undefined,
        step,
      });
    }
  };
  const cuts = [0, L];
  if (fine) cuts.push(fine[0], fine[1]);
  for (const o of openings) cuts.push(o.t0, o.t1);
  cuts.sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i];
    const t1 = cuts[i + 1];
    const o = openings.find((k) => t0 >= k.t0 - 1e-6 && t1 <= k.t1 + 1e-6);
    if (o) {
      rect(t0, t1, 0, o.y0);
      rect(t0, t1, o.y1, ROOM.ceiling);
    } else if (fine && t0 >= fine[0] - 1e-6 && t1 <= fine[1] + 1e-6) {
      rect(t0, t1, 0, ROOM.skirting);
      rect(t0, t1, ROOM.skirting, fine[2]);
      rect(t0, t1, fine[2], ROOM.ceiling);
    } else rect(t0, t1, 0, ROOM.ceiling);
  }
}

function quiet(m: THREE.Mesh): THREE.Mesh {
  m.castShadow = false;
  return m;
}

/** Walls, ceiling, joinery of the room and the hall behind the painter. */
export function buildShell(a: AtelierContext, s: Sculptor): void {
  const g = a.group('room');
  const p = new Painted(a);

  // back wall: where the painter saw it (left of the chest, and the dark strip under it) it is the canvas itself
  const onWall = (q: THREE.Vector3): UV | null => {
    const r = a.project(q);
    if (!r || r.u < -0.04 || r.u > 1.04 || r.v < -0.04 || r.v > 0.326) return null;
    if (r.u > 0.297 && r.v < 0.29) return null;
    if (!clear(s, r.u, r.v)) return null;
    return [Math.abs(r.u) > 1 ? 2 - r.u : Math.abs(r.u), Math.abs(r.v)];
  };
  wall(p, [ROOM.x0, ROOM.back], [ROOM.x1, ROOM.back], [], 1, onWall, [1.55, 3.6, 0.9]);
  // left wall with the casement
  wall(p, [ROOM.x0, ROOM.door], [ROOM.x0, ROOM.back], [{ t0: ROOM.door - WINDOW.z1, t1: ROOM.door - WINDOW.z0, y0: WINDOW.sill, y1: WINDOW.head }], 0.9);
  wall(p, [ROOM.x1, ROOM.back], [ROOM.x1, ROOM.door], [], 1.04);
  // door wall, both faces
  const door = { y0: 0, y1: DOOR.head };
  wall(p, [ROOM.x1, ROOM.door], [ROOM.x0, ROOM.door], [{ t0: ROOM.x1 - DOOR.x1, t1: ROOM.x1 - DOOR.x0, ...door }], 0.95);
  wall(p, [HALL.x0, HALL.z0], [HALL.x1, HALL.z0], [{ t0: DOOR.x0 - HALL.x0, t1: DOOR.x1 - HALL.x0, ...door }], 0.86);
  wall(p, [HALL.x1, HALL.z1], [HALL.x0, HALL.z1], [], 0.97);
  wall(p, [HALL.x0, HALL.z1], [HALL.x0, HALL.z0], [], 0.88);
  wall(p, [HALL.x1, HALL.z0], [HALL.x1, HALL.z1], [], 0.92);
  p.mesh('room:walls', g);

  // ceiling over room and hall, cornice, chair rail, skirting cap
  const zc = (ROOM.back + HALL.z1) / 2;
  // plaster ceiling, painted (not lit from below by the floor): lighter toward the window
  const cg = new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0 + 0.5, HALL.z1 - ROOM.back + 0.3, 10, 14);
  cg.rotateX(Math.PI / 2);
  cg.translate(0, ROOM.ceiling, zc);
  const cp = cg.getAttribute('position') as THREE.BufferAttribute;
  const cc: number[] = [];
  for (let i = 0; i < cp.count; i++) {
    const k = 0.92 - 0.1 * Math.min(1, Math.hypot(cp.getX(i) + 2.5, cp.getZ(i) + 0.1) / 5) + 0.03 * Math.sin(cp.getX(i) * 3.1 + cp.getZ(i) * 1.7);
    cc.push(k, k, k * 0.985);
  }
  cg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3));
  const ceiling = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: PLASTER, vertexColors: true, toneMapped: false }));
  ceiling.name = 'room:ceiling';
  g.add(ceiling);
  const plaster = new Map<string, THREE.MeshBasicMaterial>();
  const run = (name: string, x0: number, z0: number, x1: number, z1: number, y: number, h: number, d: number, color: string, unlit = false) => {
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const m = quiet(a.box(name, [(x0 + x1) / 2, y, (z0 + z1) / 2], along ? [Math.abs(x1 - x0), h, d] : [d, h, Math.abs(z1 - z0)], color, g));
    // plaster mouldings are painted, not lit from below by the floor
    if (unlit) {
      if (!plaster.has(color)) plaster.set(color, new THREE.MeshBasicMaterial({ color, toneMapped: false }));
      m.material = plaster.get(color)!;
    }
  };
  const faces: Array<[number, number, number, number, number, number]> = [
    // x0, z0, x1, z1, inward normal x, z
    [ROOM.x0, ROOM.back, ROOM.x1, ROOM.back, 0, 1],
    [ROOM.x1, ROOM.back, ROOM.x1, ROOM.door, -1, 0],
    [ROOM.x0, ROOM.back, ROOM.x0, WINDOW.z0 - 0.12, 1, 0],
    [ROOM.x0, WINDOW.z1 + 0.12, ROOM.x0, ROOM.door, 1, 0],
    [ROOM.x0, ROOM.door, DOOR.x0 - 0.1, ROOM.door, 0, -1],
    [DOOR.x1 + 0.1, ROOM.door, ROOM.x1, ROOM.door, 0, -1],
    [HALL.x0, HALL.z0, DOOR.x0 - 0.1, HALL.z0, 0, 1],
    [DOOR.x1 + 0.1, HALL.z0, HALL.x1, HALL.z0, 0, 1],
    [HALL.x0, HALL.z1, HALL.x1, HALL.z1, 0, -1],
    [HALL.x0, HALL.z0, HALL.x0, HALL.z1, 1, 0],
    [HALL.x1, HALL.z0, HALL.x1, HALL.z1, -1, 0],
  ];
  faces.forEach(([x0, z0, x1, z1, nx, nz], i) => {
    const off = (d: number): [number, number, number, number] => [x0 + (nx * d) / 2, z0 + (nz * d) / 2, x1 + (nx * d) / 2, z1 + (nz * d) / 2];
    // the canvas shows no rail on the back wall below 0.8 m; the rail sits above the frame
    run(`room:chair-rail-${i}`, ...off(0.03), ROOM.rail, 0.055, 0.03, RAIL);
    run(`room:rail-bead-${i}`, ...off(0.045), ROOM.rail + 0.035, 0.018, 0.045, '#817d76');
    if (i > 0) run(`room:skirting-cap-${i}`, ...off(0.022), ROOM.skirting, 0.022, 0.022, '#63646a');
  });
  for (const [i, [x0, z0, x1, z1, nx, nz]] of (
    [
      [ROOM.x0, ROOM.back, ROOM.x1, ROOM.back, 0, 1],
      [ROOM.x1, ROOM.back, ROOM.x1, ROOM.door, -1, 0],
      [ROOM.x0, ROOM.back, ROOM.x0, ROOM.door, 1, 0],
      [ROOM.x0, ROOM.door, ROOM.x1, ROOM.door, 0, -1],
      [HALL.x0, HALL.z0, HALL.x1, HALL.z0, 0, 1],
      [HALL.x0, HALL.z1, HALL.x1, HALL.z1, 0, -1],
      [HALL.x0, HALL.z0, HALL.x0, HALL.z1, 1, 0],
      [HALL.x1, HALL.z0, HALL.x1, HALL.z1, -1, 0],
    ] as Array<[number, number, number, number, number, number]>
  ).entries()) {
    run(`room:cornice-a-${i}`, x0 + nx * 0.05, z0 + nz * 0.05, x1 + nx * 0.05, z1 + nz * 0.05, ROOM.ceiling - 0.05, 0.1, 0.1, '#c2bdad', true);
    run(`room:cornice-b-${i}`, x0 + nx * 0.03, z0 + nz * 0.03, x1 + nx * 0.03, z1 + nz * 0.03, ROOM.ceiling - 0.14, 0.08, 0.06, '#aeaa9a', true);
  }
}

/** Door lining, architraves on both faces and the panelled leaf standing open in the hall. */
export function buildDoor(a: AtelierContext): void {
  const g = a.group('doorway');
  const zc = ROOM.door + DOOR.thick / 2;
  const xm = (DOOR.x0 + DOOR.x1) / 2;
  const w = DOOR.x1 - DOOR.x0;
  a.box('door:lining-l', [DOOR.x0 + 0.012, DOOR.head / 2, zc], [0.024, DOOR.head, DOOR.thick + 0.03], JOINERY, g);
  a.box('door:lining-r', [DOOR.x1 - 0.012, DOOR.head / 2, zc], [0.024, DOOR.head, DOOR.thick + 0.03], JOINERY, g);
  quiet(a.box('door:lining-head', [xm, DOOR.head - 0.012, zc], [w, 0.024, DOOR.thick + 0.03], JOINERY, g));
  quiet(a.box('door:header', [xm, (DOOR.head + ROOM.ceiling) / 2, zc], [w, ROOM.ceiling - DOOR.head, DOOR.thick - 0.004], '#6b6a65', g));
  for (const [z, n] of [
    [ROOM.door, -1],
    [HALL.z0, 1],
  ]) {
    const zf = z + n * 0.016;
    for (const x of [DOOR.x0 - 0.045, DOOR.x1 + 0.045]) {
      a.box('door:architrave', [x, DOOR.head / 2 + 0.03, zf], [0.1, DOOR.head + 0.06, 0.032], JOINERY, g);
      a.box('door:architrave-bead', [x + (x < xm ? 0.03 : -0.03), DOOR.head / 2 + 0.01, zf + n * 0.012], [0.025, DOOR.head + 0.02, 0.02], '#d2ccba', g);
      a.box('door:plinth', [x, 0.15, zf + n * 0.006], [0.115, 0.3, 0.044], '#b5af9d', g);
    }
    a.box('door:architrave-head', [xm, DOOR.head + 0.05, zf], [w + 0.19, 0.1, 0.032], JOINERY, g);
    a.box('door:frieze', [xm, DOOR.head + 0.15, zf], [w + 0.15, 0.1, 0.02], '#bab4a2', g);
    a.box('door:cap', [xm, DOOR.head + 0.215, zf + n * 0.02], [w + 0.3, 0.035, 0.075], '#d2ccba', g);
    a.box('door:cap-bed', [xm, DOOR.head + 0.19, zf + n * 0.008], [w + 0.22, 0.02, 0.05], '#aaa493', g);
  }
  // leaf hinged on the right jamb, open 100 degrees into the hall
  const leaf = new THREE.Group();
  leaf.name = 'door:leaf';
  leaf.position.set(DOOR.x1 - 0.03, 0, HALL.z0);
  leaf.rotation.y = (-80 * Math.PI) / 180;
  g.add(leaf);
  const lw = w - 0.06;
  a.box('door:leaf-slab', [lw / 2, 1.0, 0], [lw, 2.0, 0.04], '#bdb7a4', leaf);
  for (const side of [-1, 1]) {
    for (const [y, h] of [
      [0.52, 0.62],
      [1.32, 0.78],
    ]) {
      for (const x of [lw * 0.27, lw * 0.73]) {
        a.box('door:panel', [x, y, side * 0.021], [lw * 0.34, h, 0.006], '#a9a391', leaf);
        a.box('door:panel-field', [x, y, side * 0.025], [lw * 0.26, h - 0.1, 0.006], '#c4beab', leaf);
      }
    }
    a.ellipsoid('door:knob', [lw - 0.07, 1.0, side * 0.055], [0.028, 0.028, 0.022], '#8f7034', leaf);
    a.limb('door:knob-stem', [lw - 0.07, 1.0, 0], [lw - 0.07, 1.0, side * 0.05], 0.009, 0.009, '#8f7034', leaf);
  }
  a.rectBlock(DOOR.x1 - 0.02, HALL.z0, DOOR.x1 + 0.18, HALL.z0 + 0.91);
}

function glassTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#e9ecea');
  grad.addColorStop(0.45, '#d5e0d6');
  grad.addColorStop(0.7, '#a9c0a0');
  grad.addColorStop(1, '#8aa585');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 128);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = ['rgba(120,150,110,0.14)', 'rgba(200,215,190,0.16)', 'rgba(215,190,200,0.12)', 'rgba(90,125,95,0.12)'][i % 4];
    g.beginPath();
    g.ellipse(rnd() * 64, 50 + rnd() * 78, 3 + rnd() * 7, 2 + rnd() * 5, rnd() * 3, 0, 7);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Casement in the left wall: reveal, frame, glazing bars, sill, two tied lace curtains and the light on the floor. */
export function buildWindow(a: AtelierContext): void {
  const g = a.group('window');
  const { z0, z1, sill, head, reveal } = WINDOW;
  const zm = (z0 + z1) / 2;
  const ym = (sill + head) / 2;
  const xo = ROOM.x0 - reveal;
  const xr = ROOM.x0 - reveal / 2;
  quiet(a.box('window:reveal-a', [xr, ym, z0 - 0.01], [reveal, head - sill, 0.02], '#d6d2c2', g));
  quiet(a.box('window:reveal-b', [xr, ym, z1 + 0.01], [reveal, head - sill, 0.02], '#b3ae9e', g));
  quiet(a.box('window:reveal-head', [xr, head + 0.01, zm], [reveal, 0.02, z1 - z0], '#aaa696', g));
  a.box('window:sill', [ROOM.x0 - reveal / 2 + 0.04, sill - 0.02, zm], [reveal + 0.1, 0.04, z1 - z0 + 0.12], JOINERY, g);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, head - sill), new THREE.MeshBasicMaterial({ map: glassTexture(), toneMapped: false }));
  glass.name = 'window:daylight';
  glass.rotation.y = Math.PI / 2;
  glass.position.set(xo - 0.005, ym, zm);
  g.add(glass);
  const bar = '#b9b3a0';
  for (const z of [z0 + 0.03, zm, z1 - 0.03]) quiet(a.box('window:stile', [xo + 0.025, ym, z], [0.05, head - sill, z === zm ? 0.07 : 0.06], bar, g));
  for (const y of [sill + 0.03, sill + (head - sill) / 3, sill + ((head - sill) * 2) / 3, head - 0.03]) quiet(a.box('window:bar', [xo + 0.025, y, zm], [0.04, 0.04, z1 - z0], bar, g));
  for (const z of [z0 - 0.06, z1 + 0.06]) quiet(a.box('window:architrave', [ROOM.x0 + 0.014, ym, z], [0.028, head - sill + 0.2, 0.1], JOINERY, g));
  quiet(a.box('window:architrave-head', [ROOM.x0 + 0.014, head + 0.06, zm], [0.028, 0.1, z1 - z0 + 0.22], JOINERY, g));
  quiet(a.box('window:apron', [ROOM.x0 + 0.012, sill - 0.09, zm], [0.024, 0.1, z1 - z0 + 0.1], '#b5af9d', g));

  // curtain rod and two lace panels, each gathered by a tie at 1.15 m
  const xc = ROOM.x0 + 0.1;
  const top = head + 0.2;
  a.limb('window:rod', [xc, top, z0 - 0.32], [xc, top, z1 + 0.32], 0.012, 0.012, '#8f7034', g);
  a.ellipsoid('window:finial', [xc, top, z0 - 0.33], [0.025, 0.025, 0.03], '#8f7034', g);
  a.ellipsoid('window:finial', [xc, top, z1 + 0.33], [0.025, 0.025, 0.03], '#8f7034', g);
  const lace = a.material('#dedbd0');
  lace.side = THREE.DoubleSide;
  for (const side of [-1, 1]) {
    const edge = side < 0 ? z0 - 0.26 : z1 + 0.26; // outer hem stays at the wall side
    const geo = new THREE.PlaneGeometry(1, 1, 30, 22);
    const pos = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i) + 0.5; // 0 at the outer hem, 1 toward the middle of the window
      const t = 0.5 - pos.getY(i); // 0 at the rod, 1 at the floor
      const tie = Math.exp(-(((t - 0.55) / 0.2) ** 2));
      const width = 0.62 - 0.44 * tie - 0.12 * Math.max(0, t - 0.55);
      const folds = Math.sin(sx * Math.PI * 7) * 0.022 * (1 - 0.6 * tie) + Math.sin(sx * 19 + t * 3) * 0.006;
      pos.setXYZ(i, xc + folds + 0.02 * tie, top - 0.01 - t * (top - 0.05), edge - side * sx * width);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, lace);
    m.name = 'window:curtain';
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    const tieY = top - 0.01 - 0.55 * (top - 0.05);
    a.limb('window:tie', [xc - 0.07, tieY + 0.05, edge], [xc + 0.03, tieY, edge - side * 0.1], 0.012, 0.012, '#a58f62', g);
    a.ellipsoid('window:tie-knot', [xc + 0.03, tieY, edge - side * 0.1], [0.03, 0.035, 0.1], '#a58f62', g);
  }

  // daylight falling through the six panes onto boards and rug (toward -cast)
  const sun = new THREE.MeshBasicMaterial({ color: '#fff0c8', transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
  const drop = (y: number, z: number): [number, number, number] => [xo + (0.7 * y) / 0.75, 0.002, z - (0.25 * y) / 0.75];
  const v: number[] = [];
  const hs = (head - sill) / 3;
  for (let j = 0; j < 3; j++) {
    for (const [za, zb] of [
      [z0 + 0.07, zm - 0.04],
      [zm + 0.04, z1 - 0.07],
    ]) {
      const ya = sill + j * hs + 0.05;
      const yb = sill + (j + 1) * hs - 0.03;
      const q = [drop(ya, za), drop(ya, zb), drop(yb, zb), drop(yb, za)];
      v.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]);
    }
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  const patch = new THREE.Mesh(sg, sun);
  patch.name = 'window:light-on-floor';
  patch.renderOrder = 3;
  (patch.material as THREE.Material).side = THREE.DoubleSide;
  g.add(patch);
}

/** Painted chest against the back wall: the canvas on its front, its own green carried round the unseen end and top. */
export function buildChest(a: AtelierContext, s: Sculptor): void {
  const g = a.group('chest');
  const { x0, x1, front, foot, top } = CHEST;
  const p = new Painted(a);
  const onFront = (q: THREE.Vector3): UV | null => {
    const r = a.project(q);
    if (!r) return null;
    const seen = r.u > 0.303 && r.u < 0.996 && r.v > 0.004 && r.v < 0.312 && clear(s, r.u, r.v);
    if (seen) return [r.u, r.v];
    // unseen parts keep the image row, so the gold lines of the drawers run straight on
    const v = Math.min(0.285, r.v < 0.004 ? 0.008 - r.v : r.v);
    return [v > 0.2 ? fold(r.u, 0.9, 0.99) : fold(r.u, 0.72, 0.99), v];
  };
  p.quad([x0, foot, front], [x1 - x0, 0, 0], [0, top - 0.03 - foot, 0], CHEST_PAINT, 1, { direct: onFront, step: 0.025 });
  p.quad([x0, foot, ROOM.back], [0, 0, front - ROOM.back], [0, top - 0.03 - foot, 0], CHEST_PAINT, 0.78);
  p.quad([x1, foot, front], [0, 0, ROOM.back - front], [0, top - 0.03 - foot, 0], CHEST_PAINT, 0.9);
  p.quad([x0, foot, ROOM.back], [x1 - x0, 0, 0], [0, 0, front - ROOM.back], CHEST_PAINT, 0.4);
  p.box([x0 - 0.025, top - 0.03, ROOM.back], [x1 + 0.025, top, front + 0.03], CHEST_PAINT, 1.12, 0.86);
  p.mesh('chest:carcass', g, true);
  for (const x of [x0 + 0.05, x1 - 0.05]) {
    a.box('chest:foot', [x, foot / 2, front - 0.05], [0.075, foot, 0.075], '#3a3a33', g);
    a.box('chest:foot', [x, foot / 2, ROOM.back + 0.05], [0.075, foot, 0.075], '#33332e', g);
  }
  // drawer pulls on the part the canvas does not show
  for (const y of [0.33, 0.59, 0.85]) a.ellipsoid('chest:pull', [x1 - 0.18, y, front + 0.012], [0.03, 0.014, 0.014], '#7d6e56', g);
  a.rectBlock(x0, ROOM.back, x1, front);
}

function rugTexture(anchorX: number, anchorZ: number): THREE.CanvasTexture {
  const ppm = 290;
  const W = Math.round((RUG.x1 - RUG.x0) * ppm);
  const H = Math.round((RUG.z1 - RUG.z0) * ppm);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  let seed = 20231;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
  const stroke = (x: number, y: number, len: number, ang: number, wd: number, color: string, alpha: number) => {
    g.globalAlpha = alpha;
    g.strokeStyle = color;
    g.lineWidth = wd;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x - (Math.cos(ang) * len) / 2, y - (Math.sin(ang) * len) / 2);
    g.lineTo(x + (Math.cos(ang) * len) / 2, y + (Math.sin(ang) * len) / 2);
    g.stroke();
  };
  g.fillStyle = '#74402f';
  g.fillRect(0, 0, W, H);
  const reds = ['#7e4238', '#6a3a33', '#8a4a36', '#5c342f', '#7a4a3a', '#6c3f35'];
  for (let i = 0; i < 9000; i++) stroke(rnd() * W, rnd() * H, 14 + rnd() * 30, pick([0.75, -0.75, 0.2]) + rnd() * 0.5, 4 + rnd() * 6, pick(reds), 0.4);

  // lozenge lattice at 45 degrees; one rose panel lies where the canvas has its own (anchor)
  const cell = 0.46 * ppm;
  const ax = (anchorX - RUG.x0) * ppm;
  const ay = (anchorZ - RUG.z0) * ppm;
  const r2 = Math.SQRT1_2;
  const n = Math.ceil((W + H) / cell) + 2;
  const blob = (x: number, y: number, rad: number, colors: string[], count: number, alpha: number) => {
    for (let k = 0; k < count; k++) {
      const an = rnd() * 6.283;
      const d = rnd() * rad;
      stroke(x + Math.cos(an) * d, y + Math.sin(an) * d, rad * (0.5 + rnd() * 0.7), rnd() * 3.14, 3 + rnd() * 5, pick(colors), alpha);
    }
  };
  const ring = (x: number, y: number, rad: number, colors: string[], wd: number) => {
    for (let k = 0; k < 4; k++) {
      const a0 = (k * Math.PI) / 2;
      const a1 = ((k + 1) * Math.PI) / 2;
      const x0 = x + Math.cos(a0) * rad;
      const y0 = y + Math.sin(a0) * rad;
      const x1 = x + Math.cos(a1) * rad;
      const y1 = y + Math.sin(a1) * rad;
      const m = 7;
      for (let j = 0; j < m; j++) {
        const t = (j + 0.5) / m;
        stroke(x0 + (x1 - x0) * t + (rnd() - 0.5) * 4, y0 + (y1 - y0) * t + (rnd() - 0.5) * 4, (Math.hypot(x1 - x0, y1 - y0) / m) * 1.3, Math.atan2(y1 - y0, x1 - x0), wd * (0.8 + rnd() * 0.4), pick(colors), 0.85);
      }
    }
  };
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      const x = ax + (i - j) * cell * r2;
      const y = ay + (i + j) * cell * r2;
      if (x < -cell || x > W + cell || y < -cell || y > H + cell) continue;
      ring(x, y, cell * 0.47, ['#59533a', '#564f3d', '#4f4c46', '#665e40'], 15);
      ring(x, y, cell * 0.36, ['#3c3e3f', '#41403d'], 4);
      if ((i + j) % 2 === 0) {
        blob(x, y, cell * 0.2, ['#775f3f', '#6d5a3d', '#806a48'], 26, 0.8);
        ring(x, y, cell * 0.27, ['#8a7f62', '#7a7258'], 3);
        blob(x, y, cell * 0.07, ['#966c67', '#a87c76', '#8a5f5d'], 12, 0.9);
        for (let k = 0; k < 4; k++) stroke(x + Math.cos(k * 1.57 + 0.8) * cell * 0.15, y + Math.sin(k * 1.57 + 0.8) * cell * 0.15, 14, k * 1.57 + 2.2, 5, '#3d4a45', 0.85);
      } else {
        blob(x, y, cell * 0.17, ['#5f5a3c', '#59533a', '#6a6242'], 20, 0.75);
        for (let k = 0; k < 5; k++) stroke(x + (rnd() - 0.5) * cell * 0.3, y + (rnd() - 0.5) * cell * 0.3, 12, rnd() * 3, 4, pick(['#33414a', '#3d4a45', '#7e4238']), 0.8);
      }
    }
  }
  // border: olive band between dark and cream lines, then the fringe ends
  const b = 0.2 * ppm;
  g.globalAlpha = 1;
  for (const [inset, wd, colors] of [
    [b * 0.5, b, ['#4f4a37', '#59533a', '#564f3d']],
    [b * 1.05, 7, ['#8a7f62', '#7a7258']],
    [b * 0.12, 9, ['#3c3e3f', '#33414a']],
  ] as Array<[number, number, string[]]>) {
    const steps = 140;
    for (let k = 0; k < steps; k++) {
      const t = (k + 0.5) / steps;
      stroke(inset + (W - 2 * inset) * t, inset, ((W - 2 * inset) / steps) * 1.4, 0, wd * (0.85 + rnd() * 0.3), pick(colors), 0.95);
      stroke(inset + (W - 2 * inset) * t, H - inset, ((W - 2 * inset) / steps) * 1.4, 0, wd * (0.85 + rnd() * 0.3), pick(colors), 0.95);
      stroke(inset, inset + (H - 2 * inset) * t, ((H - 2 * inset) / steps) * 1.4, 1.5708, wd * (0.85 + rnd() * 0.3), pick(colors), 0.95);
      stroke(W - inset, inset + (H - 2 * inset) * t, ((H - 2 * inset) / steps) * 1.4, 1.5708, wd * (0.85 + rnd() * 0.3), pick(colors), 0.95);
    }
  }
  for (let i = 0; i < 5000; i++) stroke(rnd() * W, rnd() * H, 5 + rnd() * 10, rnd() * 3.14, 1.5 + rnd() * 2, pick(['#2f2b28', '#9a8068', '#5c342f']), 0.1);
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * The rug beyond what the canvas shows: in frame the floor is the canvas
 * itself; the woven field carries on outside it and under the figures, with
 * border and fringe.
 */
export function buildRug(a: AtelierContext, s: Sculptor): void {
  const g = a.group('rug');
  const anchor = a.fromGround(0.37, 0.94);
  const mat = new THREE.MeshBasicMaterial({ map: rugTexture(anchor.x, anchor.z), toneMapped: false, polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -0.5 });
  const step = 0.05;
  const nx = Math.round((RUG.x1 - RUG.x0) / step);
  const nz = Math.round((RUG.z1 - RUG.z0) / step);
  const w = new THREE.Vector3();
  /** woven (not canvas) where the painter's view of the floor was outside the frame or under a figure */
  const woven: boolean[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      w.set(RUG.x0 + i * step, 0, RUG.z0 + j * step);
      const q = a.project(w);
      const m = 0.012;
      const out = !q || q.u < 0.002 || q.u > 0.998 || q.v > 0.998 || q.v < 0.3;
      const under = !!q && s.hidden(q.u, q.v) && s.hidden(q.u - m, q.v) && s.hidden(q.u + m, q.v) && s.hidden(q.u, q.v - m) && s.hidden(q.u, q.v + m);
      // under the chest the canvas has its cast shadow: keep the canvas there
      woven.push(out || under);
    }
  }
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      pos.push(RUG.x0 + i * step, 0, RUG.z0 + j * step);
      uv.push(i / nx, 1 - j / nz);
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * (nx + 1) + i;
      if (!(woven[k] && woven[k + 1] && woven[k + nx + 1] && woven[k + nx + 2])) continue;
      idx.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'rug:field';
  mesh.renderOrder = 1;
  g.add(mesh);
  // knotted fringe on the two short ends
  for (const z of [RUG.z0 - 0.035, RUG.z1 + 0.035]) {
    for (let x = RUG.x0 + 0.02; x < RUG.x1; x += 0.04) {
      // the far end runs under the chest and into the canvas: no modelled fringe inside the painter's frame
      if (z < 0 && x > -1.0 && x < 1.25) continue;
      quiet(a.box('rug:fringe', [x, 0.003, z], [0.02, 0.006, 0.07], x * 50 - Math.floor(x * 50) > 0.5 ? '#a89c7c' : '#978b6d', g));
    }
  }
}

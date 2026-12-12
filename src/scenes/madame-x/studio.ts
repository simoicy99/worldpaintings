import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { BENCH, DOOR, EASEL, ROOM, SCREEN, SRC, STOOL, TABORET, WINDOW } from './plan';

const WOOD = '#4d3828';
const WOOD_DARK = '#2f2219';
const WOOD_WORN = '#6a5038';
const IVORY = '#ddd2b8';
const SKIRT = '#46362a';
const SKIRT_SOFT = '#4f3f31';
/** where the back skirting starts (x from the axis, m) and how far it takes to arrive */
const SKIRT_EASE = { from: 1.5, len: 0.9 } as const;

/** inside the painter's frame (seen in the original): nothing of the studio may stand there */
function inFrame(a: AtelierContext, p: THREE.Vector3): boolean {
  const q = a.project(p);
  return !!q && q.u > -0.03 && q.u < 1.03 && q.v > -0.03 && q.v < 1.03;
}

export function buildStudio(a: AtelierContext): void {
  skirting(a);
  floorboards(a);
  skylight(a);
  window(a);
  bench(a);
  stool(a);
  easel(a);
  taboret(a);
  screen(a);
  door(a);
  // the furniture is lit but casts no shadow: its shadows would fall into the painted floor
  a.scene.traverse((o) => {
    if (/^madame-x:(skirting|skylight|window|bench|stool|easel|taboret|screen|door)/.test(o.name)) {
      o.traverse((m) => (m.castShadow = false));
    }
  });
}

/** skirting along the side walls and the wall behind the painter (the back wall is the painted one) */
function skirting(a: AtelierContext): void {
  const g = a.group('madame-x:skirting');
  const hw = ROOM.halfWidth;
  const h = 0.16;
  const t = 0.025;
  const L = ROOM.back + ROOM.front;
  const zc = (ROOM.front - ROOM.back) / 2;
  a.box('skirting-left', [-hw + t / 2, h / 2, zc], [t, h, L], SKIRT, g);
  a.box('skirting-left-cap', [-hw + t, h + 0.008, zc], [0.012, 0.016, L], WOOD_WORN, g);
  a.box('skirting-right', [hw - t / 2, h / 2, zc], [t, h, L], SKIRT, g);
  a.box('skirting-right-cap', [hw - t, h + 0.008, zc], [0.012, 0.016, L], WOOD_WORN, g);
  a.box('skirting-front', [0, h / 2, ROOM.front - t / 2], [2 * hw, h, t], SKIRT, g);
  a.box('skirting-front-cap', [0, h + 0.008, ROOM.front - t], [2 * hw, 0.016, 0.012], WOOD_WORN, g);
  // the back wall keeps its skirting only outside the painter's frame, easing in from nothing so no
  // dark bar starts abruptly beside the painted wall
  const t0 = SKIRT_EASE;
  for (const s of [-1, 1]) {
    const xa = s * t0.from;
    const xb = s * (t0.from + t0.len);
    const xc = s * hw;
    const g2 = new THREE.PlaneGeometry(1, 1, 24, 1);
    const p = g2.getAttribute('position') as THREE.BufferAttribute;
    const al = new Float32Array(p.count);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) + 0.5;
      p.setXYZ(i, xa + (xc - xa) * u, (p.getY(i) + 0.5) * h, 0);
      const e = Math.min(1, (u * Math.abs(xc - xa)) / Math.abs(xb - xa));
      al[i] = e * e * (3 - 2 * e);
    }
    g2.setAttribute('aA', new THREE.BufferAttribute(al, 1));
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(SKIRT_SOFT), transparent: true, depthWrite: false });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA;\nvarying float vA;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA;').replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, diffuseColor.a * vA);');
    };
    const fade = new THREE.Mesh(g2, m);
    fade.name = `skirting-back-fade-${s}`;
    fade.position.z = -ROOM.back + 0.006;
    fade.renderOrder = 4;
    g.add(fade);
  }
}

/** worn boards: seams and a few darker planks, only where the painter's frame does not reach the floor */
function floorboards(a: AtelierContext): void {
  const pos: number[] = [];
  const col: number[] = [];
  const hw = ROOM.halfWidth;
  // the seams arrive gradually past the canvas's edge, where his floor is carried on into the room
  // (edges.ts), instead of starting as a ruled line beside it
  const A = SRC.w / SRC.h;
  const v3 = new THREE.Vector3();
  const reach = (x: number, z: number): number => {
    const q = a.project(v3.set(x, 0, z));
    if (!q) return 1;
    const d = Math.hypot(Math.max(-q.u, q.u - 1, 0) * A, Math.max(-q.v, q.v - 1, 0));
    const t = Math.min(1, Math.max(0, (d - 0.06) / 0.34));
    return t * t * (3 - 2 * t);
  };
  const quad = (x0: number, z0: number, x1: number, z1: number, c: number, y: number) => {
    const b = pos.length / 3;
    pos.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) col.push(c, c * 0.84, c * 0.66, reach(x, z));
    return b;
  };
  const idx: number[] = [];
  const board = 0.15;
  const seg = 0.12;
  let n = 0;
  for (let x = -hw + board; x < hw - 0.02; x += board) {
    n++;
    let z = -ROOM.back;
    while (z < ROOM.front) {
      const z1 = Math.min(ROOM.front, z + seg);
      const ends = [z, (z + z1) / 2, z1].flatMap((zz) => [new THREE.Vector3(x - board, 0, zz), new THREE.Vector3(x + 0.01, 0, zz)]);
      if (!ends.some((p) => inFrame(a, p))) {
        const b = quad(x - 0.0025, z, x + 0.0025, z1, 0.05, 0.0015);
        idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
        // butt joints every few metres, staggered per board
        if (Math.abs(((z + n * 0.9) % 1.8) - 0.0) < seg * 0.5) {
          const c = quad(x - board, z - 0.004, x, z + 0.004, 0.05, 0.0016);
          idx.push(c, c + 2, c + 1, c, c + 3, c + 2);
        }
      }
      z = z1;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'madame-x:floor-seams';
  mesh.renderOrder = 1;
  a.scene.add(mesh);
}

/** the north skylight over the sitter's front-left: the source of the painted key light */
function skylight(a: AtelierContext): void {
  const g = a.group('madame-x:skylight');
  const y = ROOM.ceiling - 0.02;
  const [x0, x1, z0, z1] = [-2.6, -0.6, -3.0, 0.0];
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#d9ccb0'), side: THREE.DoubleSide });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), glow);
  pane.name = 'skylight-glass';
  pane.rotation.x = Math.PI / 2;
  pane.position.set((x0 + x1) / 2, y + 0.015, (z0 + z1) / 2);
  g.add(pane);
  // well, frame and glazing bars
  const well = 0.35;
  a.box('skylight-well-l', [x0, y + well / 2 - 0.05, (z0 + z1) / 2], [0.06, well, z1 - z0 + 0.06], '#5e4c3a', g);
  a.box('skylight-well-r', [x1, y + well / 2 - 0.05, (z0 + z1) / 2], [0.06, well, z1 - z0 + 0.06], '#5e4c3a', g);
  a.box('skylight-well-f', [(x0 + x1) / 2, y + well / 2 - 0.05, z0], [x1 - x0, well, 0.06], '#5e4c3a', g);
  a.box('skylight-well-b', [(x0 + x1) / 2, y + well / 2 - 0.05, z1], [x1 - x0, well, 0.06], '#5e4c3a', g);
  for (let i = 1; i < 4; i++) a.box(`skylight-bar-x${i}`, [x0 + ((x1 - x0) * i) / 4, y, (z0 + z1) / 2], [0.035, 0.05, z1 - z0], WOOD_DARK, g);
  for (let i = 1; i < 6; i++) a.box(`skylight-bar-z${i}`, [(x0 + x1) / 2, y - 0.005, z0 + ((z1 - z0) * i) / 6], [x1 - x0, 0.04, 0.025], WOOD_DARK, g);
  // a holland blind half drawn across it
  const blind = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 - 0.1, 1.2, 1, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color('#b9a582'), side: THREE.DoubleSide }));
  blind.name = 'skylight-blind';
  blind.rotation.x = Math.PI / 2;
  blind.position.set((x0 + x1) / 2, y - 0.03, z1 - 0.65);
  g.add(blind);
}

/** the high, cloth-diffused window of the back study, in the wall behind the painter */
function window(a: AtelierContext): void {
  const g = a.group('madame-x:window');
  const zf = ROOM.front;
  const { x0, x1, sill, head } = WINDOW;
  const w = x1 - x0;
  const h = head - sill;
  const xc = (x0 + x1) / 2;
  const yc = (sill + head) / 2;
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e9dfc6') });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), light);
  glass.name = 'window-light';
  glass.rotation.y = Math.PI;
  glass.position.set(xc, yc, zf + 0.12);
  g.add(glass);
  // reveal (the wall's thickness), sill, frame, sash bars
  a.box('window-reveal-l', [x0 - 0.03, yc, zf + 0.06], [0.06, h + 0.06, 0.14], '#6d5a45', g);
  a.box('window-reveal-r', [x1 + 0.03, yc, zf + 0.06], [0.06, h + 0.06, 0.14], '#6d5a45', g);
  a.box('window-head', [xc, head + 0.03, zf + 0.06], [w + 0.12, 0.06, 0.14], '#6d5a45', g);
  a.box('window-sill', [xc, sill - 0.025, zf - 0.02], [w + 0.2, 0.05, 0.2], WOOD_WORN, g);
  a.box('window-mullion', [xc, yc, zf + 0.1], [0.045, h, 0.05], WOOD_DARK, g);
  for (let i = 1; i < 5; i++) a.box(`window-bar-${i}`, [xc, sill + (h * i) / 5, zf + 0.1], [w, 0.03, 0.04], WOOD_DARK, g);
  // sheer curtain in soft folds, hung a little inside the room
  const cw = new THREE.PlaneGeometry(w * 0.62, h + 0.25, 24, 4);
  const p = cw.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.03 * Math.sin(p.getX(i) * 38) + 0.012 * Math.sin(p.getX(i) * 91));
  cw.computeVertexNormals();
  const sheer = new THREE.MeshBasicMaterial({ color: new THREE.Color('#efe6cf'), transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false });
  const curtain = new THREE.Mesh(cw, sheer);
  curtain.name = 'window-sheer';
  curtain.rotation.y = Math.PI;
  curtain.position.set(x0 + w * 0.33, yc - 0.06, zf - 0.04);
  g.add(curtain);
  a.limb('window-rod', [x0 - 0.12, head + 0.08, zf - 0.05], [x1 + 0.12, head + 0.08, zf - 0.05], 0.012, 0.012, '#7d6648', g);
  // the pool of daylight on the boards below it
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.9),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#d8c39c'), transparent: true, opacity: 0.16, depthWrite: false }),
  );
  pool.name = 'window-light-pool';
  pool.rotation.x = -Math.PI / 2;
  pool.rotation.z = 0.35;
  pool.position.set(xc - 0.35, 0.003, zf - 1.3);
  pool.renderOrder = 2;
  g.add(pool);
}

/** low bench under the window with folded ivory cloth (back study) */
function bench(a: AtelierContext): void {
  const g = a.group('madame-x:bench');
  const { x0, x1, z, depth, h } = BENCH;
  const xc = (x0 + x1) / 2;
  const L = x1 - x0;
  a.box('bench-top', [xc, h - 0.025, z], [L, 0.05, depth], WOOD_WORN, g);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const fx = xc + sx * (L / 2 - 0.12);
      const fz = z + sz * (depth / 2 - 0.05);
      a.limb('bench-leg', [fx + sx * 0.04, 0, fz + sz * 0.03], [fx, h - 0.05, fz], 0.025, 0.022, WOOD, g);
    }
    a.box('bench-end-rail', [xc + sx * (L / 2 - 0.12), 0.16, z], [0.04, 0.05, depth - 0.06], WOOD, g);
  }
  a.box('bench-stretcher', [xc, 0.16, z], [L - 0.24, 0.045, 0.04], WOOD, g);
  // three folded cloths, the top one with a fall over the edge
  const cloth = (cx: number, y: number, w: number, d: number, t: number, rot: number) => {
    const m = a.box('bench-cloth', [cx, y, z - 0.01], [w, t, d], IVORY, g);
    m.rotation.y = rot;
    a.ellipsoid('bench-cloth-fold', [cx - w / 2, y, z - 0.01], [0.018, t * 0.55, d * 0.5], '#d3c7ab', g);
    return m;
  };
  cloth(x0 + 0.42, h + 0.025, 0.42, 0.26, 0.05, 0.03);
  cloth(x0 + 0.44, h + 0.07, 0.4, 0.24, 0.04, -0.05);
  cloth(x0 + 0.41, h + 0.105, 0.36, 0.22, 0.032, 0.08);
  a.box('bench-cloth-fall', [x0 + 0.41, h - 0.06, z - depth / 2 - 0.012], [0.34, 0.16, 0.012], '#d8ccb1', g);
  a.rectBlock(x0, z - depth / 2, x1, z + depth / 2);
}

/** the low stool by the left wall (left study) */
function stool(a: AtelierContext): void {
  const g = a.group('madame-x:stool');
  const { x, z } = STOOL;
  const h = 0.6;
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.165, 0.04, 40), a.material(WOOD_WORN));
  seat.name = 'stool-seat';
  seat.position.set(x, h, z);
  seat.castShadow = true;
  g.add(seat);
  const feet: [number, number][] = [];
  for (let k = 0; k < 4; k++) {
    const t = Math.PI / 4 + (k * Math.PI) / 2;
    const top: [number, number, number] = [x + Math.cos(t) * 0.11, h - 0.02, z + Math.sin(t) * 0.11];
    const foot: [number, number] = [x + Math.cos(t) * 0.18, z + Math.sin(t) * 0.18];
    feet.push(foot);
    a.limb('stool-leg', [foot[0], 0, foot[1]], top, 0.02, 0.017, WOOD, g);
    // turned bead near the top
    a.ellipsoid('stool-leg-bead', [top[0] + (foot[0] - top[0]) * 0.2, h - 0.13, top[2] + (foot[1] - top[2]) * 0.2], [0.024, 0.016, 0.024], WOOD, g);
  }
  for (let k = 0; k < 4; k++) {
    const p = feet[k];
    const q = feet[(k + 1) % 4];
    const y = k % 2 ? 0.2 : 0.27;
    const s = 0.62;
    a.limb('stool-rung', [x + (p[0] - x) * s, y, z + (p[1] - z) * s], [x + (q[0] - x) * s, y, z + (q[1] - z) * s], 0.011, 0.011, WOOD, g);
  }
  // a folded ivory cloth over the seat, its near corner falling over the edge toward the painter
  const cl = a.box('stool-cloth', [x - 0.01, h + 0.055, z], [0.3, 0.06, 0.26], IVORY, g);
  cl.rotation.y = 0.14;
  a.box('stool-cloth-fold', [x + 0.03, h + 0.1, z - 0.02], [0.22, 0.045, 0.18], '#d3c7ab', g);
  a.box('stool-cloth-fall', [x + 0.15, h - 0.08, z + 0.02], [0.02, 0.2, 0.22], '#d8ccb1', g);
  a.block(x, z, 0.2);
}

/** the painter's easel with a life-size canvas, its back to the room */
function easel(a: AtelierContext): void {
  const g = a.group('madame-x:easel');
  const { x, z } = EASEL;
  // canvas 1.10 x 2.09 (the painting's own size), facing the sitter, leaning back a little
  const lean = 0.08;
  const yb = 0.62;
  const H = 2.09;
  const W = 1.1;
  const canvasG = new THREE.Group();
  canvasG.name = 'easel-canvas';
  canvasG.position.set(x, yb, z);
  canvasG.rotation.x = lean;
  canvasG.rotation.y = 0.12;
  g.add(canvasG);
  a.box('canvas-ground', [0, H / 2, 0], [W, H, 0.012], '#8b7457', canvasG);
  // stretcher bars and keys on the back
  a.box('stretcher-top', [0, H - 0.04, 0.03], [W, 0.07, 0.025], '#a08560', canvasG);
  a.box('stretcher-bottom', [0, 0.04, 0.03], [W, 0.07, 0.025], '#a08560', canvasG);
  a.box('stretcher-left', [-W / 2 + 0.04, H / 2, 0.03], [0.07, H, 0.025], '#a08560', canvasG);
  a.box('stretcher-right', [W / 2 - 0.04, H / 2, 0.03], [0.07, H, 0.025], '#a08560', canvasG);
  a.box('stretcher-cross', [0, H / 2, 0.035], [W - 0.1, 0.06, 0.02], '#9a7f5a', canvasG);
  a.box('stretcher-mid', [0, H / 2, 0.04], [0.06, H - 0.1, 0.02], '#9a7f5a', canvasG);
  a.box('canvas-linen-back', [0, H / 2, 0.008], [W - 0.02, H - 0.02, 0.004], '#b9a684', canvasG);
  // easel: two front uprights, a rear prop, the ledge and a top clamp
  const ft = (dx: number): [number, number, number] => [x + dx, 0, z - 0.02];
  for (const dx of [-0.42, 0.42]) a.limb('easel-upright', ft(dx), [x + dx * 0.45, 2.95, z + 0.24], 0.03, 0.022, WOOD, g);
  a.limb('easel-mast', [x, 0, z + 0.05], [x, 3.0, z + 0.24], 0.034, 0.026, WOOD_DARK, g);
  a.limb('easel-prop', [x, 0, z + 0.95], [x, 2.6, z + 0.22], 0.028, 0.022, WOOD, g);
  a.box('easel-ledge', [x, yb - 0.03, z - 0.03], [W + 0.2, 0.05, 0.1], WOOD_DARK, g);
  a.box('easel-clamp', [x, yb + H * Math.cos(lean) + 0.05, z + 0.17], [0.3, 0.07, 0.09], WOOD_DARK, g);
  a.box('easel-foot', [x, 0.04, z + 0.05], [0.95, 0.08, 0.09], WOOD_DARK, g);
  a.rectBlock(x - 0.6, z - 0.12, x + 0.6, z + 0.3);
  a.block(x, z + 0.95, 0.06);
}

/** taboret with palette and brushes */
function taboret(a: AtelierContext): void {
  const g = a.group('madame-x:taboret');
  const { x, z } = TABORET;
  const h = 0.78;
  a.box('taboret-top', [x, h, z], [0.5, 0.035, 0.38], WOOD_WORN, g);
  a.box('taboret-shelf', [x, 0.25, z], [0.44, 0.025, 0.32], WOOD, g);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.box('taboret-leg', [x + sx * 0.22, h / 2, z + sz * 0.16], [0.035, h, 0.035], WOOD, g);
  // oval palette with the painting's own colours laid out round the edge
  const pal = a.ellipsoid('palette', [x - 0.03, h + 0.024, z], [0.2, 0.006, 0.14], '#9a7a52', g);
  pal.rotation.y = 0.3;
  const dabs = ['#e9e0d2', '#c9a58f', '#6b4a33', '#1d1b1d', '#8a3a2a', '#b98a4d', '#3a3a3e', '#d4b9a6'];
  dabs.forEach((c, i) => {
    const t = -1.2 + i * 0.3;
    a.ellipsoid('palette-dab', [x - 0.03 + Math.cos(t + 0.3) * 0.15, h + 0.032, z + Math.sin(t + 0.3) * 0.1], [0.016, 0.008, 0.013], c, g);
  });
  a.limb('brush-jar', [x + 0.17, h + 0.02, z - 0.1], [x + 0.17, h + 0.16, z - 0.1], 0.04, 0.038, '#5d5a4c', g);
  for (let i = 0; i < 6; i++) {
    const t = i * 1.05;
    a.limb('brush', [x + 0.17 + Math.cos(t) * 0.012, h + 0.04, z - 0.1 + Math.sin(t) * 0.012], [x + 0.17 + Math.cos(t) * 0.07, h + 0.43 + (i % 3) * 0.03, z - 0.1 + Math.sin(t) * 0.07], 0.005, 0.003, i % 2 ? '#3b2a1d' : '#6d5034', g);
  }
  a.limb('mahl-stick', [x - 0.25, h + 0.02, z + 0.17], [x - 0.6, 0, z + 0.3], 0.007, 0.007, '#5a4632', g);
  a.rectBlock(x - 0.25, z - 0.19, x + 0.25, z + 0.19);
}

/** three-leaf folding screen in the far left corner (outside the painter's frame) */
function screen(a: AtelierContext): void {
  const g = a.group('madame-x:screen');
  const { x, z } = SCREEN;
  const leaf = 0.55;
  const H = 1.75;
  const angles = [0.55, -0.25, 0.45];
  let px = x - leaf * 1.4;
  let pz = z + 0.15;
  for (let i = 0; i < 3; i++) {
    const t = angles[i];
    const nx = px + Math.cos(t) * leaf;
    const nz = pz - Math.sin(t) * leaf;
    const cx = (px + nx) / 2;
    const cz = (pz + nz) / 2;
    const panel = a.box('screen-leaf', [cx, H / 2 + 0.06, cz], [leaf - 0.02, H - 0.1, 0.02], i === 1 ? '#4b3a2c' : '#55412f', g);
    panel.rotation.y = t;
    for (const s of [-1, 1]) {
      const ex = cx + s * Math.cos(t) * (leaf / 2 - 0.015);
      const ez = cz - s * Math.sin(t) * (leaf / 2 - 0.015);
      a.limb('screen-stile', [ex, 0, ez], [ex, H + 0.04, ez], 0.016, 0.016, WOOD_DARK, g);
    }
    const rail = a.box('screen-rail', [cx, H + 0.02, cz], [leaf, 0.04, 0.03], WOOD_DARK, g);
    rail.rotation.y = t;
    a.rectBlock(Math.min(px, nx), Math.min(pz, nz), Math.max(px, nx), Math.max(pz, nz));
    px = nx;
    pz = nz;
  }
  // a dark drape thrown over the middle leaf
  const drape = a.box('screen-drape', [x - leaf * 0.1, H - 0.25, z + 0.05], [0.3, 0.6, 0.06], '#2a2320', g);
  drape.rotation.y = -0.25;
}

/** a plain panelled door in the right wall: the studio goes on there, off the painter's axis */
function door(a: AtelierContext): void {
  const g = a.group('madame-x:door');
  const x = ROOM.halfWidth;
  const z = DOOR.z;
  const w = 0.96;
  const h = 2.18;
  const D = '#3c2e23';
  const face = (name: string, y: number, hh: number, dz: number, ww: number) => a.box(name, [x - 0.03, y, z + dz], [0.02, hh, ww], '#4a392b', g);
  a.box('door-leaf', [x - 0.022, h / 2, z], [0.03, h, w], '#43342a', g);
  // casing and a lintel
  a.box('door-casing-a', [x - 0.03, h / 2, z - w / 2 - 0.05], [0.04, h + 0.06, 0.1], D, g);
  a.box('door-casing-b', [x - 0.03, h / 2, z + w / 2 + 0.05], [0.04, h + 0.06, 0.1], D, g);
  a.box('door-lintel', [x - 0.03, h + 0.05, z], [0.045, 0.1, w + 0.2], D, g);
  // four quiet panels
  face('door-panel-top-a', 1.7, 0.5, -0.22, 0.3);
  face('door-panel-top-b', 1.7, 0.5, 0.22, 0.3);
  face('door-panel-low-a', 0.75, 0.9, -0.22, 0.3);
  face('door-panel-low-b', 0.75, 0.9, 0.22, 0.3);
  a.ellipsoid('door-knob', [x - 0.075, 1.0, z + w / 2 - 0.09], [0.028, 0.028, 0.028], '#8a6d45', g);
}

import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { ladderChair } from './furniture';
import { merge, type Paint, type Surface } from './paint';
import { CURTAIN, LEFT_DOOR, REAR_DOOR, ROOM, WINDOW } from './plan';
import { CURTAIN_PAINT } from './traces';

/**
 * The Provençal room around the table: plaster walls carrying Cézanne's own wall paint, a
 * terracotta floor, a beamed ceiling, the left wall's open door into a dim passage, the casement in
 * the right wall that lights the group, the rear doorway into a short hall, and the ochre curtain
 * across the back-right corner.
 */

/** clean patches of Cézanne's wall: blue-green plaster top left, the warmer wall by the rack and the shelf */
const WALL_REGIONS: Array<[number, number, number, number]> = [
  [0.015, 0.02, 0.22, 0.28],
  [0.44, 0.0, 0.57, 0.2],
  [0.0, 0.05, 0.13, 0.45],
  [0.44, 0.18, 0.6, 0.24],
];
/** metres one repeat of the wall touch spans (about the canvas's own scale on the back wall) */
const WALL_TILE = 1.75;
/** the ochre folds of the curtain, right edge of the canvas */
const CURTAIN_REGIONS: Array<[number, number, number, number]> = [
  [0.86, 0.0, 0.995, 0.3],
  [0.9, 0.3, 0.995, 0.45],
];

let wallTouch: { tex: THREE.CanvasTexture; mean: THREE.Color } | null = null;

function plaster(P: Paint, along: THREE.Vector3, tint = '#ffffff', lit = 0.55): THREE.MeshStandardMaterial {
  const t = wallTouch ?? (wallTouch = P.splat(WALL_REGIONS, { seed: 23 }));
  const s: Surface = {
    tex: t.tex,
    mean: t.mean,
    au: along.clone().normalize().multiplyScalar(1 / WALL_TILE),
    av: new THREE.Vector3(0, -1 / WALL_TILE, 0),
    tint,
    lit,
  };
  return P.surface(s);
}

function meanOf(c: HTMLCanvasElement): THREE.Color {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 64) {
    r += d[i];
    g += d[i + 1];
    b += d[i + 2];
    n++;
  }
  return new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
}

/** terracotta tiles painted in Cézanne's touch: 0.3 m tiles, each a few slanted strokes of red earth */
function tileTexture(): { tex: THREE.CanvasTexture; mean: THREE.Color } {
  const N = 1024;
  const c = document.createElement('canvas');
  c.width = N;
  c.height = N;
  const g = c.getContext('2d')!;
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const tiles = 8;
  const t = N / tiles;
  g.fillStyle = '#4a2c22';
  g.fillRect(0, 0, N, N);
  for (let j = 0; j < tiles; j++) {
    for (let i = 0; i < tiles; i++) {
      const r = 128 + rnd() * 40;
      const gg = 66 + rnd() * 22;
      const b = 46 + rnd() * 16;
      g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`;
      g.fillRect(i * t + 3, j * t + 3, t - 6, t - 6);
      for (let k = 0; k < 26; k++) {
        const x = i * t + 6 + rnd() * (t - 30);
        const y = j * t + 6 + rnd() * (t - 16);
        const l = 0.75 + rnd() * 0.5;
        g.strokeStyle = `rgba(${(r * l) | 0},${(gg * l) | 0},${(b * l * 1.05) | 0},0.55)`;
        g.lineWidth = 5 + rnd() * 6;
        g.beginPath();
        g.moveTo(x, y + 10);
        g.lineTo(x + 14 + rnd() * 10, y);
        g.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return { tex, mean: meanOf(c) };
}

/** a flat wall rectangle facing `normal` (x/z axis) */
function rect(P: Paint, name: string, parent: THREE.Object3D, mat: THREE.MeshStandardMaterial, c: [number, number, number], w: number, h: number, normal: 'x' | '-x' | 'z' | '-z' | 'y' | '-y'): THREE.Mesh {
  if (w <= 1e-4 || h <= 1e-4) return new THREE.Mesh();
  const g = new THREE.PlaneGeometry(w, h, Math.max(1, Math.ceil(w / 0.5)), Math.max(1, Math.ceil(h / 0.5)));
  if (normal === 'x') g.rotateY(Math.PI / 2);
  else if (normal === '-x') g.rotateY(-Math.PI / 2);
  else if (normal === '-z') g.rotateY(Math.PI);
  else if (normal === 'y') g.rotateX(-Math.PI / 2);
  else if (normal === '-y') g.rotateX(Math.PI / 2);
  g.translate(c[0], c[1], c[2]);
  return P.mesh(name, g, mat, parent, { object: false, shadow: false });
}

export async function buildRoom(a: AtelierContext, P: Paint): Promise<void> {
  const g = a.group('room');
  wallTouch = null;
  const { x0, x1, back, rear, ceiling: H } = ROOM;
  const W = x1 - x0;
  const D = rear - back;
  const zc = (back + rear) / 2;
  const xc = (x0 + x1) / 2;

  /* ----- floor ----- */
  const tiles = tileTexture();
  const floorMat = P.surface({ tex: tiles.tex, mean: tiles.mean, au: new THREE.Vector3(1 / 2.4, 0, 0), av: new THREE.Vector3(0, 0, 1 / 2.4), tint: '#d9d0c8', lit: 0.75 });
  rect(P, 'room:floor', g, floorMat, [xc, 0.003, zc], W, D, 'y');

  /* ----- walls ----- */
  // warm Provençal plaster off the canvas: the walls return a warm swept wash, not a cold green one
  const backMat = plaster(P, new THREE.Vector3(1, 0, 0), '#e7dcc4');
  rect(P, 'room:back-wall', g, backMat, [xc, H / 2, back], W, H, 'z');
  // left wall with the door opening
  const leftMat = plaster(P, new THREE.Vector3(0, 0, 1), '#ece2cb');
  const ld = LEFT_DOOR;
  rect(P, 'room:left-wall-a', g, leftMat, [x0, H / 2, (back + ld.z0) / 2], ld.z0 - back, H, 'x');
  rect(P, 'room:left-wall-b', g, leftMat, [x0, H / 2, (ld.z1 + rear) / 2], rear - ld.z1, H, 'x');
  rect(P, 'room:left-wall-head', g, leftMat, [x0, (ld.head + H) / 2, (ld.z0 + ld.z1) / 2], ld.z1 - ld.z0, H - ld.head, 'x');
  // right wall with the casement
  const rightMat = plaster(P, new THREE.Vector3(0, 0, 1), '#fbf6ea', 0.62);
  const wd = WINDOW;
  rect(P, 'room:right-wall-a', g, rightMat, [x1, H / 2, (back + wd.z0) / 2], wd.z0 - back, H, '-x');
  rect(P, 'room:right-wall-b', g, rightMat, [x1, H / 2, (wd.z1 + rear) / 2], rear - wd.z1, H, '-x');
  rect(P, 'room:right-wall-sill', g, rightMat, [x1, wd.sill / 2, (wd.z0 + wd.z1) / 2], wd.z1 - wd.z0, wd.sill, '-x');
  rect(P, 'room:right-wall-head', g, rightMat, [x1, (wd.head + H) / 2, (wd.z0 + wd.z1) / 2], wd.z1 - wd.z0, H - wd.head, '-x');
  // rear wall behind the painter with the doorway
  const rearMat = plaster(P, new THREE.Vector3(1, 0, 0), '#f6f1e6');
  const rd = REAR_DOOR;
  rect(P, 'room:rear-wall-a', g, rearMat, [(x0 + rd.x0) / 2, H / 2, rear], rd.x0 - x0, H, '-z');
  rect(P, 'room:rear-wall-b', g, rearMat, [(rd.x1 + x1) / 2, H / 2, rear], x1 - rd.x1, H, '-z');
  rect(P, 'room:rear-wall-head', g, rearMat, [(rd.x0 + rd.x1) / 2, (rd.head + H) / 2, rear], rd.x1 - rd.x0, H - rd.head, '-z');

  // dark green-grey skirting (studies) on every wall, broken at the openings
  const skirt = P.object('#3e4d4c', 0.7);
  const sk = ROOM.skirting;
  const run = (name: string, ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const sg = new THREE.BoxGeometry(Math.abs(bx - ax) > 1e-3 ? len : 0.018, sk, Math.abs(bz - az) > 1e-3 ? len : 0.018);
    sg.translate((ax + bx) / 2 + nx * 0.009, sk / 2, (az + bz) / 2 + nz * 0.009);
    P.mesh(name, sg, skirt, g, { object: false, shadow: false });
  };
  run('room:skirting-back', x0, back, x1, back, 0, 1);
  run('room:skirting-left-a', x0, back, x0, ld.z0, 1, 0);
  run('room:skirting-left-b', x0, ld.z1, x0, rear, 1, 0);
  run('room:skirting-right', x1, back, x1, rear, -1, 0);
  run('room:skirting-rear-a', x0, rear, rd.x0, rear, 0, -1);
  run('room:skirting-rear-b', rd.x1, rear, x1, rear, 0, -1);

  /* ----- ceiling and beams ----- */
  const ceilMat = plaster(P, new THREE.Vector3(1, 0, 0), '#fff4e2', 0.35);
  (ceilMat.userData as Record<string, unknown>).ceiling = true;
  const cg = new THREE.PlaneGeometry(W, D + 0.01, 6, 10);
  cg.rotateX(Math.PI / 2);
  cg.translate(xc, H, zc);
  P.mesh('room:ceiling', cg, ceilMat, g, { object: false, shadow: false });
  const beam = P.object('#4b3426', 0.6);
  for (let z = back + 0.45; z < rear - 0.2; z += 0.78) {
    const bg = new THREE.BoxGeometry(W, 0.17, 0.13, 10, 1, 1);
    const bp = bg.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < bp.count; i++) bp.setY(i, bp.getY(i) - 0.012 * Math.sin(((bp.getX(i) + W / 2) / W) * Math.PI)); // old beams sag
    bg.translate(xc, H - 0.085, z);
    P.mesh('room:beam', bg, beam, g, { shadow: false });
  }
  P.box('room:main-beam', [xc, H - 0.2, -1.2], [W, 0.24, 0.24], P.object('#3f2c20', 0.6), g);

  /* ----- left wall door, ajar into a dim passage ----- */
  {
    const t = 0.22;
    const jamb = P.object('#cfc8b5', 0.8);
    // reveals of the opening
    rect(P, 'room:left-door-reveal-a', g, leftMat, [x0 - t / 2, ld.head / 2, ld.z0], t, ld.head, 'z');
    rect(P, 'room:left-door-reveal-b', g, leftMat, [x0 - t / 2, ld.head / 2, ld.z1], t, ld.head, '-z');
    rect(P, 'room:left-door-soffit', g, leftMat, [x0 - t / 2, ld.head, (ld.z0 + ld.z1) / 2], ld.z1 - ld.z0, t, '-y').rotateY(0);
    // architrave on the room face
    P.box('room:left-door-casing-a', [x0 + 0.012, ld.head / 2, ld.z0 - 0.04], [0.025, ld.head + 0.04, 0.08], jamb, g);
    P.box('room:left-door-casing-b', [x0 + 0.012, ld.head / 2, ld.z1 + 0.04], [0.025, ld.head + 0.04, 0.08], jamb, g);
    P.box('room:left-door-casing-top', [x0 + 0.012, ld.head + 0.04, (ld.z0 + ld.z1) / 2], [0.025, 0.08, ld.z1 - ld.z0 + 0.16], jamb, g);
    // the passage: a closed, dim room 1.25 m deep
    const px0 = x0 - t - ld.depth;
    const pz0 = ld.z0 - 0.25;
    const pz1 = ld.z1 + 0.25;
    const dim = plaster(P, new THREE.Vector3(0, 0, 1), '#8e8f8e', 0.35);
    const pW = x0 - t - px0;
    rect(P, 'passage:floor', g, floorMat, [(px0 + x0 - t) / 2, 0.003, (pz0 + pz1) / 2], pW, pz1 - pz0, 'y');
    rect(P, 'passage:end', g, dim, [px0, 1.3, (pz0 + pz1) / 2], pz1 - pz0, 2.6, 'x');
    rect(P, 'passage:side-a', g, dim, [(px0 + x0 - t) / 2, 1.3, pz0], pW, 2.6, 'z');
    rect(P, 'passage:side-b', g, dim, [(px0 + x0 - t) / 2, 1.3, pz1], pW, 2.6, '-z');
    rect(P, 'passage:ceiling', g, dim, [(px0 + x0 - t) / 2, 2.6, (pz0 + pz1) / 2], pW, pz1 - pz0, '-y');
    // passage face of the wall around the opening
    rect(P, 'passage:wall-a', g, dim, [x0 - t, 1.3, (pz0 + ld.z0) / 2], ld.z0 - pz0, 2.6, '-x');
    rect(P, 'passage:wall-b', g, dim, [x0 - t, 1.3, (ld.z1 + pz1) / 2], pz1 - ld.z1, 2.6, '-x');
    rect(P, 'passage:wall-head', g, dim, [x0 - t, (ld.head + 2.6) / 2, (ld.z0 + ld.z1) / 2], ld.z1 - ld.z0, 2.6 - ld.head, '-x');
    // panelled leaf on its hinge by the painter's side, swung into the passage
    const leaf = new THREE.Group();
    leaf.name = 'room:left-door-leaf';
    leaf.position.set(x0 - t + 0.03, 0, ld.z1 - 0.03);
    leaf.rotation.y = 1.15;
    g.add(leaf);
    const lw = ld.z1 - ld.z0 - 0.06;
    const wood = P.object('#b9ad8c', 0.8);
    P.box('room:left-door-leaf-slab', [0, (ld.head - 0.02) / 2, -lw / 2], [0.04, ld.head - 0.03, lw], wood, leaf);
    for (const y of [0.55, 1.45]) {
      P.box('room:left-door-panel', [0.024, y, -lw / 2], [0.014, y < 1 ? 0.62 : 0.95, lw - 0.2], P.object('#a99c7b', 0.8), leaf);
      P.box('room:left-door-panel-back', [-0.024, y, -lw / 2], [0.014, y < 1 ? 0.62 : 0.95, lw - 0.2], P.object('#a99c7b', 0.8), leaf);
    }
    P.ellipsoid('room:left-door-knob', [0.04, 1.0, -lw + 0.07], [0.022, 0.022, 0.022], P.object('#3b3025'), leaf);
    // a coat on a peg in the passage
    P.ellipsoid('passage:hanging-coat', [px0 + 0.12, 1.25, pz0 + 0.45], [0.1, 0.42, 0.2], P.object('#3d3b45', 0.7), g);
    P.limb('passage:peg', [px0, 1.68, pz0 + 0.45], [px0 + 0.12, 1.7, pz0 + 0.45], 0.012, 0.01, P.object('#4b3426'), g);
  }

  /* ----- casement in the right wall ----- */
  {
    const t = WINDOW.reveal;
    const z0 = wd.z0;
    const z1 = wd.z1;
    const reveal = plaster(P, new THREE.Vector3(1, 0, 0), '#fff8ea', 0.75);
    rect(P, 'room:window-reveal-a', g, reveal, [x1 + t / 2, (wd.sill + wd.head) / 2, z0], t, wd.head - wd.sill, 'z');
    rect(P, 'room:window-reveal-b', g, reveal, [x1 + t / 2, (wd.sill + wd.head) / 2, z1], t, wd.head - wd.sill, '-z');
    rect(P, 'room:window-soffit', g, reveal, [x1 + t / 2, wd.head, (z0 + z1) / 2], z1 - z0, t, '-y');
    P.box('room:window-sill', [x1 + t / 2 - 0.03, wd.sill - 0.02, (z0 + z1) / 2], [t + 0.07, 0.04, z1 - z0 + 0.08], P.object('#d8d0bd', 0.8), g);
    // the view: the right study's garden and house beyond the glass
    let view: THREE.Material = new THREE.MeshBasicMaterial({ color: '#b9c7b2', toneMapped: false });
    try {
      const tex = await new THREE.TextureLoader().loadAsync(artUrl('card-players', 'right.webp'));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.repeat.set(0.115, 0.42);
      tex.offset.set(0.855, 1 - 0.47);
      view = new THREE.MeshBasicMaterial({ map: tex, color: '#f4f1ea', toneMapped: false });
    } catch {
      /* the plain sky colour stands in */
    }
    const vg = new THREE.PlaneGeometry(z1 - z0, wd.head - wd.sill);
    vg.rotateY(-Math.PI / 2);
    const vm = new THREE.Mesh(vg, view);
    vm.name = 'room:window-view';
    vm.position.set(x1 + t + 0.02, (wd.sill + wd.head) / 2, (z0 + z1) / 2);
    g.add(vm);
    // two casement leaves, each with three rows of two panes
    const frame = P.object('#d9d4c6', 0.8);
    const fx = x1 + t - 0.06;
    const leafW = (z1 - z0) / 2;
    for (const [k, zs] of [[0, z0], [1, z0 + leafW]] as const) {
      const zm = zs + leafW / 2;
      P.box(`room:casement-${k}-stile-a`, [fx, (wd.sill + wd.head) / 2, zs + 0.03], [0.05, wd.head - wd.sill, 0.055], frame, g);
      P.box(`room:casement-${k}-stile-b`, [fx, (wd.sill + wd.head) / 2, zs + leafW - 0.03], [0.05, wd.head - wd.sill, 0.055], frame, g);
      for (let r = 0; r <= 3; r++) {
        const y = wd.sill + 0.03 + ((wd.head - wd.sill - 0.06) * r) / 3;
        P.box(`room:casement-${k}-rail-${r}`, [fx, y, zm], [0.05, r === 0 || r === 3 ? 0.06 : 0.026, leafW - 0.04], frame, g);
      }
      P.box(`room:casement-${k}-bar`, [fx, (wd.sill + wd.head) / 2, zm], [0.04, wd.head - wd.sill - 0.08, 0.024], frame, g);
    }
  }

  /* ----- rear doorway and the short hall beyond (rear study) ----- */
  {
    const t = 0.2;
    const hz1 = rear + t + rd.hall;
    const hx0 = rd.x0 - 0.55;
    const hx1 = rd.x1 + 0.5;
    const hallMat = plaster(P, new THREE.Vector3(1, 0, 0), '#c9c7bd', 0.5);
    const hallSide = plaster(P, new THREE.Vector3(0, 0, 1), '#b8b7ae', 0.5);
    rect(P, 'room:rear-door-reveal-a', g, rearMat, [rd.x0, rd.head / 2, rear + t / 2], t, rd.head, 'x');
    rect(P, 'room:rear-door-reveal-b', g, rearMat, [rd.x1, rd.head / 2, rear + t / 2], t, rd.head, '-x');
    rect(P, 'room:rear-door-soffit', g, rearMat, [(rd.x0 + rd.x1) / 2, rd.head, rear + t / 2], rd.x1 - rd.x0, t, '-y');
    const casing = P.object('#3c3128', 0.8);
    P.box('room:rear-door-casing-a', [rd.x0 - 0.04, rd.head / 2, rear - 0.012], [0.08, rd.head + 0.04, 0.025], casing, g);
    P.box('room:rear-door-casing-b', [rd.x1 + 0.04, rd.head / 2, rear - 0.012], [0.08, rd.head + 0.04, 0.025], casing, g);
    P.box('room:rear-door-casing-top', [(rd.x0 + rd.x1) / 2, rd.head + 0.04, rear - 0.012], [rd.x1 - rd.x0 + 0.16, 0.08, 0.025], casing, g);
    const hzc = (rear + t + hz1) / 2;
    const hl = hz1 - rear - t;
    rect(P, 'hall:floor', g, floorMat, [(hx0 + hx1) / 2, 0.003, hzc], hx1 - hx0, hl, 'y');
    rect(P, 'hall:ceiling', g, hallMat, [(hx0 + hx1) / 2, 2.7, hzc], hx1 - hx0, hl, '-y');
    rect(P, 'hall:end', g, hallMat, [(hx0 + hx1) / 2, 1.35, hz1], hx1 - hx0, 2.7, '-z');
    rect(P, 'hall:side-a', g, hallSide, [hx0, 1.35, hzc], hl, 2.7, 'x');
    rect(P, 'hall:side-b', g, hallSide, [hx1, 1.35, hzc], hl, 2.7, '-x');
    rect(P, 'hall:wall-a', g, hallMat, [(hx0 + rd.x0) / 2, 1.35, rear + t], rd.x0 - hx0, 2.7, 'z');
    rect(P, 'hall:wall-b', g, hallMat, [(rd.x1 + hx1) / 2, 1.35, rear + t], hx1 - rd.x1, 2.7, 'z');
    rect(P, 'hall:wall-head', g, hallMat, [(rd.x0 + rd.x1) / 2, (rd.head + 2.7) / 2, rear + t], rd.x1 - rd.x0, 2.7 - rd.head, 'z');
    // far chair and a small stand with a pitcher, as the rear study shows through the opening
    ladderChair(P, 'hall:chair', g, (rd.x0 + rd.x1) / 2 + 0.05, hz1 - 0.32, Math.PI, { seat: 0.44, back: 0.95 });
    const st = P.object('#5e3d27', 0.8);
    P.box('hall:stand-top', [hx0 + 0.25, 0.78, hz1 - 0.3], [0.36, 0.03, 0.3], st, g);
    for (const [dx, dz] of [[-0.15, -0.12], [0.15, -0.12], [-0.15, 0.12], [0.15, 0.12]]) P.limb('hall:stand-leg', [hx0 + 0.25 + dx, 0, hz1 - 0.3 + dz], [hx0 + 0.25 + dx, 0.77, hz1 - 0.3 + dz], 0.015, 0.013, st, g, 6);
    const jug = new THREE.LatheGeometry([0.001, 0.05, 0.07, 0.065, 0.045, 0.05].map((r, i) => new THREE.Vector2(r, [0, 0.01, 0.09, 0.17, 0.21, 0.25][i])), 16);
    jug.translate(hx0 + 0.25, 0.795, hz1 - 0.3);
    P.mesh('hall:pitcher', jug, P.object('#d5d0c2', 0.85), g);
    // daylight falling in from an unseen window at the hall's end
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.7, 1.3),
      new THREE.MeshBasicMaterial({ color: '#fff2d6', transparent: true, opacity: 0.22, depthWrite: false, toneMapped: false }),
    );
    glow.name = 'hall:light';
    glow.rotation.y = -Math.PI / 2;
    glow.position.set(hx1 - 0.01, 1.3, hz1 - 0.6);
    g.add(glow);
  }

  /* ----- the ochre curtain across the back-right corner ----- */
  {
    const C = CURTAIN;
    // its painted left edge, laid on the curtain's own plane, sets how far it is drawn at each height
    const edge = CURTAIN_PAINT.filter(([u]) => u < 0.999).map(([u, v]) => P.at(u, v, -C.z)).sort((p, q) => q.y - p.y);
    const xl = (y: number): number => {
      if (y >= edge[0].y) return edge[0].x - (y - edge[0].y) * 0.03;
      for (let i = 0; i + 1 < edge.length; i++) {
        const p = edge[i];
        const q = edge[i + 1];
        if (y <= p.y && y >= q.y) return p.x + ((q.x - p.x) * (y - p.y)) / (q.y - p.y || 1e-6);
      }
      const last = edge[edge.length - 1];
      return Math.min(C.x1 - 0.5, last.x + (last.y - y) * 0.12);
    };
    const nu = 64;
    const nv = 60;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nv; j++) {
      const y = 0.02 + ((C.rod - 0.06) * j) / nv;
      const a0 = xl(y);
      for (let i = 0; i <= nu; i++) {
        const s = i / nu;
        const x = a0 + (C.x1 - a0) * s;
        // deep vertical folds, gathered tighter at the drawn edge, breaking diagonally as it sweeps aside
        const w = 1 - s;
        const fold =
          0.06 * Math.sin(s * 34 + y * (0.9 + 1.6 * w)) * (0.55 + 0.45 * w) +
          0.025 * Math.sin(s * 81 - y * 2.3) +
          0.03 * Math.sin(y * 3.1 + s * 9) * w;
        const sway = 0.07 * (1 - y / C.rod) * w;
        pos.push(x, y, C.z + fold + sway);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const k = j * (nu + 1) + i;
        idx.push(k, k + 1, k + nu + 1, k + 1, k + nu + 2, k + nu + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // the folds' own ochres, sampled from the painted curtain where the painter saw it
    const ochre = P.splat(CURTAIN_REGIONS, { size: 512, count: 380, crop: [30, 90], seed: 5, alpha: 0.7 });
    const mat = P.surface({ tex: ochre.tex, mean: ochre.mean, au: new THREE.Vector3(1 / 1.1, 0, 0), av: new THREE.Vector3(0, -1 / 1.1, 0), tint: '#ffffff', lit: 0.7 });
    mat.side = THREE.DoubleSide;
    const curtain = P.mesh('curtain:cloth', geo, mat, g, { object: false, shadow: true });
    curtain.userData.curtain = true;
    a.erase(CURTAIN_PAINT);
    P.claim(6, CURTAIN_PAINT, -C.z);
    const rodM = P.object('#3a2c22', 0.8);
    P.limb('curtain:rod', [edge[0].x - 0.12, C.rod, C.z - 0.03], [x1, C.rod, C.z - 0.03], 0.016, 0.016, rodM, g, 10);
    P.ellipsoid('curtain:finial', [edge[0].x - 0.14, C.rod, C.z - 0.03], [0.03, 0.03, 0.03], rodM, g);
    const rings: THREE.BufferGeometry[] = [];
    for (let x = edge[0].x - 0.06; x < x1 - 0.02; x += 0.09) {
      const r = new THREE.TorusGeometry(0.026, 0.005, 6, 14);
      r.translate(x, C.rod - 0.015, C.z - 0.03);
      rings.push(r);
    }
    P.mesh('curtain:rings', merge(rings), rodM, g);
  }

  /* ----- spare chairs from the studies, each built once ----- */
  ladderChair(P, 'spare-chair-left-wall', g, x0 + 0.33, -0.95, Math.PI / 2, { seat: 0.45, back: 1.0 });
  ladderChair(P, 'spare-chair-rear', g, 1.55, rear - 0.3, Math.PI, { seat: 0.45, back: 0.98, wood: '#946035' });
}

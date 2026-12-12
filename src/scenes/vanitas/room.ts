import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { ROOM } from './camera';
import { mesh, type Paint } from './paint';
import { box } from './shapes';

/**
 * The room around the table, at the same miniature scale. The painted back wall carries the
 * cleaned plate where the painter saw it and its own dark plaster beyond. The tabletop is
 * 1.6 m boards running left to right, as the painted cracks run. The side walls and the wall
 * behind the painter are brown board panelling (the three studies). A high leaded window in the
 * left wall is the painting's light. The ceiling is boarded and beamed.
 */
export const WINDOW = { z0: -2.7, z1: 0.6, y0: 1.15, y1: 4.7, depth: 0.1 };

function leadedGlass(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  if (!g) return null;
  // an overcast sky seen through old crown glass: brighter above, a little greener and duller low
  const grd = g.createLinearGradient(0, 0, 0, 512);
  grd.addColorStop(0, '#eef0e6');
  grd.addColorStop(0.55, '#dcdccb');
  grd.addColorStop(1, '#bdbca4');
  g.fillStyle = grd;
  g.fillRect(0, 0, 512, 512);
  // each diamond quarry is its own piece of glass: its own tint and thickness, a darker edge where
  // the lead grips it and a faint seed or streak in it
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const q = 64;
  for (let j = -1; j <= 512 / (q / 2) + 1; j++)
    for (let i = -1; i <= 512 / q + 1; i++) {
      const cx = i * q + (j % 2 ? q / 2 : 0);
      const cy = j * (q / 2);
      const tone = 0.82 + rnd() * 0.22;
      const tint = rnd();
      g.fillStyle = `rgba(${Math.round(120 + 40 * tint)},${Math.round(130 + 30 * tint)},${Math.round(100 + 20 * tint)},${(1 - tone) * 0.9})`;
      g.beginPath();
      g.moveTo(cx, cy - q / 2);
      g.lineTo(cx + q / 2, cy);
      g.lineTo(cx, cy + q / 2);
      g.lineTo(cx - q / 2, cy);
      g.closePath();
      g.fill();
      const rg = g.createRadialGradient(cx, cy, q * 0.1, cx, cy, q * 0.5);
      rg.addColorStop(0, 'rgba(255,255,245,0.10)');
      rg.addColorStop(1, 'rgba(70,72,55,0.16)');
      g.fillStyle = rg;
      g.fill();
      if (rnd() > 0.6) {
        g.strokeStyle = 'rgba(255,255,240,0.18)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(cx - q * 0.15, cy - q * 0.1 + rnd() * 6);
        g.quadraticCurveTo(cx, cy + rnd() * 8 - 4, cx + q * 0.18, cy + q * 0.05);
        g.stroke();
      }
    }
  // lead cames
  g.strokeStyle = '#2a2620';
  g.lineWidth = 4;
  for (let k = -512; k <= 1024; k += q) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k + 512, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(k, 512);
    g.lineTo(k + 512, 0);
    g.stroke();
  }
  // an iron saddle bar across the light
  g.strokeStyle = '#1d1a16';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(0, 256);
  g.lineTo(512, 256);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2.2, 1.4);
  t.anisotropy = 4;
  return t;
}

export function buildRoom(a: AtelierContext, paint: Paint): { table: THREE.Mesh; backWall: THREE.Mesh } {
  const g = a.group('vanitas:room');
  const { x0, x1, back, front, ceiling } = ROOM;
  const W = x1 - x0;
  const D = front - back;

  // the tabletop: the painted boards where the painter saw them, modelled boards elsewhere
  const tableGeo = new THREE.PlaneGeometry(W + 0.4, D + 0.4, 48, 56);
  tableGeo.rotateX(-Math.PI / 2);
  tableGeo.translate((x0 + x1) / 2, 0.003, (back + front) / 2);
  const table = mesh('vanitas:table', tableGeo, paint.material('#5a4630', { mode: 'plate', pattern: 'table', roughness: 0.82 }), g, false);

  // the painted back wall: dark plaster, the cleaned plate inside the frame
  const backGeo = new THREE.PlaneGeometry(W, ceiling + 0.1, 32, 24);
  const backWall = mesh('vanitas:back-wall', backGeo, paint.material('#2a2318', { mode: 'plate', pattern: 'plaster', roughness: 0.95 }), g, false);
  backWall.position.set((x0 + x1) / 2, (ceiling + 0.1) / 2 - 0.05, back + 0.015);

  // board panelling on the sides and behind the painter
  const panel = paint.material('#3d2c1b', { mode: 'none', pattern: 'panel', roughness: 0.75 });
  const batten = paint.material('#2a1e12', { mode: 'none', pattern: 'panel', roughness: 0.7 });
  const skirt = paint.material('#21170e', { mode: 'none', pattern: 'wood', roughness: 0.8 });
  const wallT = 0.12;
  const side = (sx: number, name: string, withWindow: boolean) => {
    const x = sx < 0 ? x0 - wallT / 2 : x1 + wallT / 2;
    const parts: Array<[number, number, number, number]> = withWindow
      ? [
          [back, WINDOW.z0, 0, ceiling],
          [WINDOW.z1, front, 0, ceiling],
          [WINDOW.z0, WINDOW.z1, 0, WINDOW.y0],
          [WINDOW.z0, WINDOW.z1, WINDOW.y1, ceiling],
        ]
      : [[back, front, 0, ceiling]];
    parts.forEach(([za, zb, ya, yb], i) => {
      const m = mesh(`${name}:boards-${i}`, box(wallT, yb - ya, zb - za), panel, g, false);
      m.position.set(x, (ya + yb) / 2, (za + zb) / 2);
    });
    // battens over the board joints, a skirting board and a cornice
    for (let z = back + 1.25; z < front - 0.2; z += 1.45) {
      if (withWindow && z > WINDOW.z0 - 0.1 && z < WINDOW.z1 + 0.1) {
        for (const [ya, yb] of [[0, WINDOW.y0], [WINDOW.y1, ceiling]]) {
          const b = mesh(`${name}:batten`, box(0.05, yb - ya, 0.12), batten, g, false);
          b.position.set(x - sx * (wallT / 2 + 0.025), (ya + yb) / 2, z);
        }
        continue;
      }
      const b = mesh(`${name}:batten`, box(0.05, ceiling, 0.12), batten, g, false);
      b.position.set(x - sx * (wallT / 2 + 0.025), ceiling / 2, z);
    }
    const sk = mesh(`${name}:skirting`, box(0.07, 0.22, D), skirt, g, false);
    sk.position.set(x - sx * (wallT / 2 + 0.035), 0.11, (back + front) / 2);
    const co = mesh(`${name}:cornice`, box(0.16, 0.2, D), skirt, g, false);
    co.position.set(x - sx * (wallT / 2 + 0.08), ceiling - 0.1, (back + front) / 2);
  };
  side(-1, 'vanitas:left-wall', true);
  side(1, 'vanitas:right-wall', false);

  // behind the painter: plain vertical boards catching the window's side light
  const fw = mesh('vanitas:rear-wall', box(W, ceiling, wallT), panel, g, false);
  fw.position.set((x0 + x1) / 2, ceiling / 2, front + wallT / 2);
  for (let x = x0 + 1.2; x < x1 - 0.2; x += 1.45) {
    const b = mesh('vanitas:rear-wall:batten', box(0.12, ceiling, 0.05), batten, g, false);
    b.position.set(x, ceiling / 2, front - 0.025);
  }
  const rsk = mesh('vanitas:rear-wall:skirting', box(W, 0.22, 0.07), skirt, g, false);
  rsk.position.set((x0 + x1) / 2, 0.11, front - 0.035);
  const rco = mesh('vanitas:rear-wall:cornice', box(W, 0.2, 0.16), skirt, g, false);
  rco.position.set((x0 + x1) / 2, ceiling - 0.1, front - 0.08);
  // the back wall's own skirting outside the painted frame would contradict the plain painted wall:
  // the painted wall runs straight to the boards

  // the window: deep reveal, leaded quarries glowing with an overcast sky
  const reveal = paint.material('#4a3a28', { mode: 'none', pattern: 'plaster', roughness: 0.9 });
  const rx = x0 - wallT - WINDOW.depth / 2;
  const rw = WINDOW.z1 - WINDOW.z0;
  const rh = WINDOW.y1 - WINDOW.y0;
  const sill = mesh('vanitas:window:sill', box(WINDOW.depth + wallT, 0.06, rw), reveal, g, false);
  sill.position.set(rx + wallT / 2, WINDOW.y0 - 0.03, (WINDOW.z0 + WINDOW.z1) / 2);
  const head = mesh('vanitas:window:head', box(WINDOW.depth + wallT, 0.06, rw), reveal, g, false);
  head.position.set(rx + wallT / 2, WINDOW.y1 + 0.03, (WINDOW.z0 + WINDOW.z1) / 2);
  for (const z of [WINDOW.z0 - 0.03, WINDOW.z1 + 0.03]) {
    const j = mesh('vanitas:window:jamb', box(WINDOW.depth + wallT, rh, 0.06), reveal, g, false);
    j.position.set(rx + wallT / 2, (WINDOW.y0 + WINDOW.y1) / 2, z);
  }
  const tex = leadedGlass();
  const pane = new THREE.Mesh(
    new THREE.PlaneGeometry(rw, rh),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.95, 0.9), map: tex ?? null }),
  );
  pane.name = 'vanitas:window:quarries';
  pane.position.set(x0 - wallT - WINDOW.depth + 0.02, (WINDOW.y0 + WINDOW.y1) / 2, (WINDOW.z0 + WINDOW.z1) / 2);
  pane.rotation.y = Math.PI / 2;
  g.add(pane);
  // casement frame and mullion
  const frame = paint.material('#2a2016', { mode: 'none', pattern: 'wood', roughness: 0.7 });
  const mull = mesh('vanitas:window:mullion', box(0.08, rh, 0.1), frame, g, false);
  mull.position.set(pane.position.x + 0.05, pane.position.y, pane.position.z);
  const tran = mesh('vanitas:window:transom', box(0.08, 0.09, rw), frame, g, false);
  tran.position.set(pane.position.x + 0.05, WINDOW.y0 + rh * 0.62, pane.position.z);

  // ceiling: boards on three heavy beams
  const ceil = mesh('vanitas:ceiling', box(W, 0.08, D), paint.material('#211910', { mode: 'none', pattern: 'wood', roughness: 0.85 }), g, false);
  ceil.position.set((x0 + x1) / 2, ceiling + 0.04, (back + front) / 2);
  const beam = paint.material('#1b140c', { mode: 'none', pattern: 'wood', roughness: 0.8 });
  for (const bx of [-2.6, 0.1, 2.8]) {
    const b = mesh('vanitas:ceiling:beam', box(0.42, 0.48, D), beam, g, false);
    b.position.set(bx, ceiling - 0.24, (back + front) / 2);
  }

  // weak side daylight from the window across the boards behind the painter (the back study)
  const spot = new THREE.SpotLight(new THREE.Color(1.0, 0.93, 0.8), 110, 0, 0.5, 0.85, 2);
  spot.name = 'vanitas:window-daylight';
  spot.position.set(x0 - 0.2, (WINDOW.y0 + WINDOW.y1) / 2, (WINDOW.z0 + WINDOW.z1) / 2);
  spot.target.position.set(0.6, 2.3, front);
  g.add(spot, spot.target);
  return { table, backWall };
}

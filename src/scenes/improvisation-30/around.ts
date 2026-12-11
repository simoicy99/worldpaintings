import * as THREE from 'three';
import { mesh, paintVariation, rand, silhouetteGeometry, stratify } from './forms';
import { C } from './front';
import { LILAC, LILAC_TOP, TERRACE1, TERRACE1_TOP, TERRACE2, TERRACE2_TOP, terrain, walkHeight } from './plan';
import type { Studio } from './studio';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Arch of a painted loop between two feet on the ground, apex `h` above them, bowed sideways by `lean`. */
function loopArc(x0: number, z0: number, x1: number, z1: number, h: number, lean: number, n = 9, curl = 0): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  const nx = -(z1 - z0);
  const nz = x1 - x0;
  const nl = Math.hypot(nx, nz) || 1;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = x0 + (x1 - x0) * t + (nx / nl) * lean * Math.sin(Math.PI * t);
    const z = z0 + (z1 - z0) * t + (nz / nl) * lean * Math.sin(Math.PI * t);
    const yb = walkHeight(x, z) - 0.15;
    // asymmetric brush arc: rises fast, falls long; `curl` lifts the far end into a hook
    const y = yb + h * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.85) + curl * Math.max(0, t - 0.75) * 4 * Math.sin(Math.PI * t);
    out.push(V(x, y, z));
  }
  out[0].y = walkHeight(out[0].x, out[0].z) - 0.15;
  return out;
}

/** Left of the painter (left study): looping black arcs, thin crimson loops, tilted turquoise planes. */
export function buildLeft(s: Studio): void {
  const a = s.a;
  const g = a.group('left');
  const arcs: Array<[number, number, number, number, number, number, number]> = [
    // x0, z0, x1, z1, height, lean, curl
    [-5.2, 1.8, -8.8, -1.6, 4.2, 0.9, 0],
    [-6.6, 4.4, -10.8, 1.2, 3.4, -0.7, 0.5],
    [-8.2, -2.4, -10.9, -4.6, 2.6, 0.6, 0.9],
    [-9.4, 5.6, -12.6, 2.6, 3.0, 0.8, 0],
  ];
  arcs.forEach(([x0, z0, x1, z1, h, lean, curl], i) => {
    const pts = loopArc(x0, z0, x1, z1, h, lean, 11, curl);
    s.stroke(`left:black-arc${i}`, pts, C.black, { r0: 0.2, r1: 0.11, flat: 0.75, taper: 0.08, wobble: 0.22 }, g);
  });
  // crimson loops threaded through the arcs
  const crimson = '#a8323c';
  const loops: Array<[THREE.Vector3, number, number, number]> = [
    [V(-7.0, 2.0, 0.2), 1.2, 0.5, 0.3],
    [V(-8.9, 1.7, 2.8), 1.0, -0.4, 1.1],
    [V(-9.6, 1.4, -3.4), 0.8, 0.8, -0.6],
  ];
  loops.forEach(([c, r, tilt, yaw], i) => {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k < 14; k++) {
      const t = (k / 14) * Math.PI * 2;
      const p = V(Math.cos(t) * r * 1.15, Math.sin(t) * r, 0);
      p.applyAxisAngle(V(1, 0, 0), tilt).applyAxisAngle(V(0, 1, 0), yaw);
      pts.push(p.add(c));
    }
    s.stroke(`left:crimson-loop${i}`, pts, crimson, { r0: 0.045, flat: 0.8, taper: 0, closed: true, wobble: 0.3 }, g, false);
    // a crimson tail running down to the ground anchors each loop
    const foot = V(c.x + 0.6, 0, c.z - 0.5);
    foot.y = walkHeight(foot.x, foot.z) - 0.05;
    s.stroke(`left:crimson-tail${i}`, [pts[10], pts[10].clone().lerp(foot, 0.5).add(V(0.2, 0.1, 0)), foot], crimson, { r0: 0.04, r1: 0.03, flat: 0.8, taper: 0.1 }, g);
  });
  // tilted turquoise planes on stub posts
  const planes: Array<[number, number, number, number, number, number, string]> = [
    // x, z, w, d, height, yaw, colour
    [-9.6, -0.6, 2.4, 1.3, 1.0, 0.5, C.turquoise],
    [-6.4, 3.6, 1.8, 1.1, 0.75, -0.4, '#9bd0c4'],
    [-11.2, 2.4, 2.2, 1.4, 1.4, 0.9, C.teal],
  ];
  planes.forEach(([x, z, w, d, h, yaw, col], i) => {
    const pg = new THREE.Group();
    pg.name = `left:plane${i}`;
    pg.position.set(x, walkHeight(x, z) + h, z);
    pg.rotation.set(0.35, yaw, 0.18 * (i % 2 ? -1 : 1));
    g.add(pg);
    const geo = paintVariation(new THREE.BoxGeometry(w, 0.07, d, 6, 1, 4), `plane${i}`, 0.2);
    mesh(`left:plane${i}:slab`, geo, s.pal.get(col), pg);
    for (const sx of [-0.35, 0.35]) {
      const foot = V(x + sx * w * Math.cos(yaw), 0, z - sx * w * Math.sin(yaw));
      foot.y = walkHeight(foot.x, foot.z) - 0.1;
      const top = V(foot.x, walkHeight(x, z) + h - 0.1, foot.z);
      s.stroke(`left:plane${i}:post${sx}`, [foot, top], C.ochre, { r0: 0.06, flat: 1, taper: 0 }, g);
    }
  });
}

/** Right of the painter (right study): yellow strata terraces, vermilion sails, a broken black wheel with blue strokes. */
export function buildRight(s: Studio): void {
  const a = s.a;
  const g = a.group('right');
  stratify(a, s.pal, 'right:terrace1', TERRACE1, -0.3, TERRACE1_TOP, [C.yellow, C.pink, C.ochre], g, 'terrace1', 0.22);
  stratify(a, s.pal, 'right:terrace2', TERRACE2, TERRACE1_TOP - 0.05, TERRACE2_TOP, ['#e2c65c', C.salmon], g, 'terrace2', 0.2);
  // sails: crescent silhouettes, bent and bevelled, each on a leaning black mast
  const sails: Array<[number, number, number, number, number, number]> = [
    // x, z, mast height, sail height, yaw, lean
    [7.6, -4.4, 4.6, 3.2, 0.5, 0.12],
    [9.4, -1.7, 3.8, 2.6, 1.1, -0.1],
    [5.4, -1.2, 3.2, 2.0, -0.2, 0.18],
  ];
  sails.forEach(([x, z, mh, sh, yaw, lean], i) => {
    const y0 = walkHeight(x, z);
    const top = V(x + lean * mh, y0 + mh, z - 0.2);
    s.stroke(`right:mast${i}`, [V(x, y0 - 0.1, z), V(x + lean * mh * 0.5, y0 + mh * 0.5, z - 0.1), top], C.black, { r0: 0.07, r1: 0.04, flat: 1, taper: 0.03 }, g);
    const w = sh * 0.75;
    const outline = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(w * 0.55, sh * 0.15),
      new THREE.Vector2(w, sh * 0.5),
      new THREE.Vector2(w * 0.8, sh * 0.85),
      new THREE.Vector2(0.05, sh),
      new THREE.Vector2(w * 0.35, sh * 0.55),
    ];
    const shape = new THREE.Shape();
    shape.moveTo(outline[0].x, outline[0].y);
    shape.quadraticCurveTo(outline[1].x * 1.4, outline[1].y, outline[2].x, outline[2].y);
    shape.quadraticCurveTo(outline[3].x * 1.15, outline[3].y, outline[4].x, outline[4].y);
    shape.quadraticCurveTo(outline[5].x, outline[5].y, outline[0].x, outline[0].y);
    const geo = paintVariation(silhouetteGeometry(shape.getPoints(24), 0.06, 0.05, 0.09), `sail${i}`, 0.24);
    const sm = mesh(`right:sail${i}`, geo, s.pal.get(i === 1 ? '#c85a3a' : C.sail), g);
    sm.position.set(x + lean * mh * 0.35, y0 + mh - sh - 0.15, z - 0.1);
    sm.rotation.set(0, yaw, -lean * 0.8);
  });
  // the broken black wheel: a great rim three-quarters round, half sunk, blue strokes hung from it
  const c = V(10.6, 0, -8.6);
  const R = 2.5;
  const yaw = 0.75;
  const rim: THREE.Vector3[] = [];
  for (let k = 0; k <= 16; k++) {
    const t = -0.35 + (k / 16) * Math.PI * 1.45;
    const p = V(Math.cos(t) * R, Math.sin(t) * R + R * 0.55, 0).applyAxisAngle(V(0, 1, 0), yaw).add(c);
    rim.push(p);
  }
  rim[0].y = Math.min(rim[0].y, walkHeight(rim[0].x, rim[0].z) - 0.1);
  s.stroke('right:great-wheel', rim, C.black, { r0: 0.22, r1: 0.16, flat: 0.8, taper: 0.05, wobble: 0.25 }, g);
  for (let k = 3; k < 15; k += 2) {
    const p = rim[k];
    const end = p.clone().add(V(0.15 * Math.sin(k), -0.75 - 0.15 * (k % 3), 0.1));
    s.stroke(`right:blue-stroke${k}`, [p, p.clone().lerp(end, 0.5).add(V(0.06, 0, 0)), end], C.fin, { r0: 0.06, r1: 0.02, flat: 0.7, taper: 0.3 }, g, false);
  }
  // a spoke stub inside the broken rim
  s.stroke('right:great-wheel-spoke', [rim[4], rim[4].clone().lerp(rim[12], 0.55)], C.brown, { r0: 0.08, r1: 0.06, flat: 1, taper: 0.05 }, g, false);
}

/** Behind the painter (back study): lilac stratum, white folded forms with pink rims, charcoal ribbons over. */
export function buildBack(s: Studio): void {
  const a = s.a;
  const g = a.group('back');
  stratify(a, s.pal, 'back:lilac-plane', LILAC, -0.6, LILAC_TOP, [C.lilac, '#bba9c6', C.ochre], g, 'lilac', 0.2);
  const humps: Array<[number, number, number, number, number, number]> = [
    // x, z, width, height, yaw, bend
    [-3.6, 6.6, 3.2, 2.6, 0.3, 0.06],
    [0.6, 8.6, 4.0, 3.6, -0.15, 0.05],
    [4.4, 6.9, 3.0, 2.2, -0.5, 0.08],
    [-1.8, 11.8, 3.6, 3.0, 0.1, 0.05],
    [3.4, 12.0, 2.6, 1.8, 0.6, 0.09],
  ];
  const r = rand('humps');
  humps.forEach(([x, z, w, h, yaw, bend], i) => {
    const hg = new THREE.Group();
    hg.name = `back:fold${i}`;
    const y0 = walkHeight(x, z) - 0.1;
    hg.position.set(x, y0, z);
    hg.rotation.y = yaw;
    g.add(hg);
    // two or three nested folds, each a little lower and set back, like folded sheets
    const layers = i % 2 ? 3 : 2;
    for (let k = 0; k < layers; k++) {
      const ww = w * (1 - k * 0.18);
      const hh = h * (1 - k * 0.22);
      const peak = (r() - 0.5) * 0.3 * ww;
      const shape = new THREE.Shape();
      shape.moveTo(-ww / 2, 0);
      shape.bezierCurveTo(-ww / 2, hh * 0.75, peak - ww * 0.2, hh, peak, hh);
      shape.bezierCurveTo(peak + ww * 0.25, hh, ww / 2, hh * 0.6, ww / 2, 0);
      shape.lineTo(-ww / 2, 0);
      const geo = paintVariation(silhouetteGeometry(shape.getPoints(28), 0.5, 0.22, bend), `fold${i}-${k}`, 0.16);
      const m = mesh(`back:fold${i}:sheet${k}`, geo, s.pal.get(k === 1 ? '#f4efe6' : '#ece5d8'), hg);
      m.position.set(k * 0.25, 0, k * 0.75);
      // each sheet leans back a little more than the one before it: folded, not stacked
      m.rotation.x = 0.08 + k * 0.1;
      // pink rim along the crest of each fold
      const lean = new THREE.Euler(0.08 + k * 0.1, 0, 0);
      const crest = shape
        .getPoints(28)
        .filter((p) => p.y > 0.05)
        .map((p) => V(p.x, p.y + 0.24, bend * p.x * p.x).applyEuler(lean).add(V(k * 0.25, 0, k * 0.75)));
      if (crest.length > 3) s.stroke(`back:fold${i}:rim${k}`, crest.filter((_, j) => j % 3 === 0), k ? '#c97a6c' : '#d98f80', { r0: 0.1, flat: 0.8, taper: 0.12, wobble: 0.35 }, hg, false);
    }
    // footprint: a few circles along the fold's base line
    for (let t = -0.45; t <= 0.45; t += 0.15) {
      const lx = t * w;
      a.block(x + lx * Math.cos(yaw), z - lx * Math.sin(yaw), 0.45);
      a.block(x + lx * Math.cos(yaw) + 0.6 * Math.sin(yaw), z - lx * Math.sin(yaw) + 0.6 * Math.cos(yaw), 0.45);
    }
  });
  // charcoal ribbons sweeping across, both ends in the ground, high enough to walk under in the middle
  const ribbons: THREE.Vector3[][] = [
    [V(-8.2, 0, 3.0), V(-5.0, 2.3, 4.0), V(-1.0, 3.5, 4.5), V(3.0, 3.2, 4.9), V(6.6, 1.6, 5.4), V(8.6, 0, 6.0)],
    [V(-7.6, 0, 8.4), V(-4.6, 2.8, 9.4), V(-1.0, 4.2, 10.1), V(2.5, 4.0, 10.3), V(5.6, 2.5, 9.7), V(7.6, 0, 8.9)],
    [V(-5.8, 0, 15.0), V(-3.0, 2.1, 14.1), V(0.0, 3.1, 14.0), V(2.6, 2.7, 14.6), V(5.0, 1.1, 15.2), V(6.2, 0, 15.6)],
  ];
  ribbons.forEach((pts, i) => {
    for (const p of [pts[0], pts[pts.length - 1]]) p.y = terrain(p.x, p.z) - 0.2;
    s.stroke(`back:charcoal${i}`, pts, '#2a2628', { r0: 0.17, r1: 0.12, flat: 0.55, taper: 0.06, wobble: 0.3 }, g);
  });
}

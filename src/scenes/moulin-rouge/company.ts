import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import {
  V,
  brushed,
  column,
  cylinder,
  ellipsoid,
  fitHead,
  handPrims,
  headPoint,
  limb,
  loadHead,
  noise3,
  rowsFromOutline,
  type HeadSpec,
  type Paint,
  type Prim,
  Studio,
} from './figure';
import { BENTWOOD } from './furniture';
import * as T from './traces';

/**
 * Lautrec's table and May Milton as solid, continuous people (see figure.ts). Faces the painter shows
 * (Macarona, Sescau, Guibert, May Milton) are placed by fitting the neutral head's eyes, nose, mouth and
 * chin to his; the lost profiles (the red-haired woman, Dujardin) are set by their hair and beard.
 * Bodies are lofted through the traced contours and given shoulders, arms, laps and legs on stools.
 * Where the painter did not look, the pigment is his: flesh greyed toward the hall's murky green in the
 * shadows, powder-white and acid green faces, carrot-orange hair, black silk hats, wine-red and
 * umber coats, the grey-violet dress and russet boa.
 */

const FIG = { fov: 50, pitch: -20 };

/** a seated figure's legs: thighs from the hips along `face`, shins to the floor, shoes */
function seatedLegs(hip: THREE.Vector3, face: THREE.Vector3, paint: Paint, shoe: Paint, spread = 0.1, r = 0.075): Prim[] {
  const f = face.clone().setY(0).normalize();
  const side = V(-f.z, 0, f.x);
  const out: Prim[] = [];
  for (const k of [-1, 1]) {
    const h = hip.clone().addScaledVector(side, spread * k);
    const knee = h.clone().addScaledVector(f, 0.42).setY(0.5);
    const ankle = knee.clone().addScaledVector(f, 0.05).setY(0.08);
    out.push(
      limb(h, knee, r, r * 0.78, paint, { k: 0.03, folds: { n: 5, amp: 0.006 } }),
      limb(knee, ankle, r * 0.72, r * 0.56, paint, { k: 0.025 }),
      ellipsoid(ankle.clone().addScaledVector(f, 0.06).setY(0.04), [0.05, 0.04, 0.05], shoe, 0.015, [side, V(0, 1, 0), f], 2),
    );
  }
  return out;
}

/** silk top hat standing where the painted one is: crown, band and curled brim, set back by its radius */
function topHatPrims(a: AtelierContext, h: { left: number; right: number; top: number; brim: number; brimL: number; brimR: number }, depth: number, tilt: THREE.Vector3 = V(0, 1, 0)): Prim[] {
  const u = (h.left + h.right) / 2;
  const base = a.pixel(u, h.brim, depth);
  const top = a.pixel(u, h.top, depth);
  const r = Math.abs(a.pixel(h.right, (h.top + h.brim) / 2, depth).x - a.pixel(h.left, (h.top + h.brim) / 2, depth).x) / 2;
  const rb = Math.abs(a.pixel(h.brimR, h.brim, depth).x - a.pixel(h.brimL, h.brim, depth).x) / 2;
  const back = V(base.x - a.eye.x, 0, base.z - a.eye.z).normalize().multiplyScalar(r * 0.9);
  const b = base.clone().add(back);
  const up = tilt.clone().normalize();
  const t = b.clone().addScaledVector(up, top.y - base.y);
  const SILK = (p: THREE.Vector3) => new THREE.Color('#141210').lerp(new THREE.Color('#3a3a36'), 0.5 * Math.pow(Math.max(0, Math.sin((p.x + p.z) * 60)), 6));
  return [
    cylinder(b.clone().addScaledVector(up, 0.012), t, r * 0.92, SILK, 0.008),
    cylinder(b.clone().addScaledVector(up, 0.01), b.clone().addScaledVector(up, 0.04), r * 0.935, '#0a0908', 0.004, 0, 1),
    cylinder(b, b.clone().addScaledVector(up, 0.012), rb * 0.92, '#121010', 0.006),
  ];
}

/** point behind the painted plane: pushed `d` metres further along the painter's line */
function behind(a: AtelierContext, p: THREE.Vector3, d: number): THREE.Vector3 {
  const away = V(p.x - a.eye.x, 0, p.z - a.eye.z).normalize();
  return p.clone().addScaledVector(away, d);
}

const yawDir = (yaw: number) => V(Math.sin(yaw), 0, Math.cos(yaw));

/** backless bentwood stool under a sitter, hidden from the painter by the figure and the table */
function stool(a: AtelierContext, name: string, x: number, z: number, parent: THREE.Object3D): void {
  a.ellipsoid(`${name}:seat`, [x, 0.45, z], [0.19, 0.025, 0.19], '#3a2414', parent);
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI * 2 + 0.4;
    a.limb(`${name}:leg`, [x + Math.cos(t) * 0.1, 0.44, z + Math.sin(t) * 0.1], [x + Math.cos(t) * 0.17, 0, z + Math.sin(t) * 0.17], 0.016, 0.012, BENTWOOD, parent);
  }
}

export async function buildGroup(a: AtelierContext): Promise<Studio> {
  const H = await loadHead();
  const studio = new Studio(a, FIG);
  const P = (u: number, v: number, d: number) => a.pixel(u, v, d);
  // Lautrec's flesh: warm lights, greenish shadows from the gaslit hall
  const FLESH = brushed('#c9a47c', '#8f8a62', 26, 0.45);

  /* ================================================================ Maurice Guibert, bearded, top hat, profile */
  {
    const D = 2.34;
    const fig = studio.figure('bearded-diner', { outlines: [T.BEARD_HEAD, T.BEARD_BODY], depth: D, margin: 0.003 });
    const fit = fitHead(a, { eyeL: [0.6056, 0.3325], nose: [0.5878, 0.3444], mouth: [0.5952, 0.3589], earL: [0.6502, 0.341] }, 2.3, { yaw: -1.5, bow: 0.15, height: 0.22, stiff: 3e-4 });
    const head: HeadSpec = {
      ...fit,
      paint: { skin: '#c39a72', shade: '#6d6a4a', lip: '#a65848', brow: '#1e1712', iris: '#2a241c', cheek: '#c2846a', hair: { color: '#1d1611', alt: '#3a2a1e', thick: 0.03, line: 0.32 }, beard: { color: '#1d1611', alt: '#3b2b1f', thick: 0.06, top: -0.12, moustache: true, chin: 0.8 } },
    };
    fig.head(H, head);
    const up = headPoint(head, V(0, 1, 0)).sub(headPoint(head, V(0, 0, 0))).normalize();
    fig.body(topHatPrims(a, T.BEARD_HAT, 2.3, up), 0.008);
    const COAT = brushed('#3e2c20', '#261a12', 14, 0.6, [1, 0.4, 1]);
    const face = yawDir(-1.95);
    const sh = behind(a, P(0.665, 0.46, D), 0.1);
    const hip = V(sh.x, 0.52, sh.z + 0.02);
    const rows = rowsFromOutline(a, T.BEARD_BODY, [[0.39, 0.09, 0.11], [0.43, 0.13, 0.15], [0.5, 0.15, 0.17], [0.58, 0.15, 0.17], [0.66, 0.15, 0.17], [0.72, 0.14, 0.16]], D, [0.58, 0.76], 0.95);
    const neck = headPoint(head, V(0, -0.55, -0.08));
    const body: Prim[] = [
      column(rows, COAT, { k: 0.04, round: 0.04 }),
      // a dark fur collar turned up round the neck, the white shirt collar inside
      limb(neck.clone().add(V(0.06, -0.06, 0.04)), neck.clone().add(V(-0.07, -0.07, -0.06)), 0.055, 0.055, brushed('#2a1e16', '#4a3626', 60, 0.6), { k: 0.03, rank: 1 }),
      limb(headPoint(head, V(0, -0.45, -0.02)), neck.clone().add(V(0, -0.06, 0)), 0.048, 0.055, FLESH, { k: 0.02 }),
      ...seatedLegs(hip, face, '#1e1712', '#100c0a'),
    ];
    // his near arm bent toward the table, sleeve and cuff
    const s = sh.clone().add(V(0.05, 0.24, 0.12));
    const e = V(sh.x + 0.02, 0.68, sh.z + 0.14);
    const w = V(sh.x - 0.2, 0.62, sh.z + 0.06);
    body.push(limb(s, e, 0.07, 0.062, COAT, { k: 0.03 }), limb(e, w, 0.06, 0.05, COAT, { k: 0.03 }));
    fig.body(body, 0.012);
    stool(a, 'bearded-diner:stool', hip.x, hip.z, fig.group);
    a.block(hip.x, hip.z, 0.25);
    a.mark('hat', fig.group, P(0.625, 0.292916, 2.3));
  }

  /* ================================================================ Paul Sescau, top hat, moustache */
  {
    const D = 2.8;
    const fig = studio.figure('sescau', { outlines: [T.SESCAU], depth: D, margin: 0.003 });
    const fit = fitHead(a, { eyeR: [0.5163, 0.2875], eyeL: [0.5299, 0.2875], nose: [0.5138, 0.3022], mouth: [0.521, 0.3115], chin: [0.528, 0.3225] }, D - 0.03, { yaw: -0.9, bow: 0.35, height: 0.22, stiff: 1e-5 });
    const head: HeadSpec = {
      ...fit,
      // a heavy moustache only: the beard region is kept to the upper lip (top below the chin)
      paint: { skin: '#c4a07a', shade: '#6a7254', lip: '#9a5444', brow: '#221a14', iris: '#3a4a52', cheek: '#c48a6c', hair: { color: '#1a1410', alt: '#2e241a', thick: 0.025, line: 0.3 }, beard: { color: '#1e1610', alt: '#3a2a1c', thick: 0.035, top: -0.75, moustache: true } },
    };
    fig.head(H, head);
    const up = headPoint(head, V(0, 1, 0)).sub(headPoint(head, V(0, 0, 0))).normalize();
    fig.body(topHatPrims(a, T.SESCAU_HAT, D, up), 0.008);
    const COAT = brushed('#25221c', '#3a362c', 14, 0.6, [1, 0.4, 1]);
    const face = yawDir(-0.64);
    const sh = behind(a, P(0.535, 0.41, D), 0.1);
    const rows = rowsFromOutline(a, T.SESCAU, [[0.335, 0.09, 0.1], [0.36, 0.13, 0.15], [0.4, 0.15, 0.17], [0.44, 0.15, 0.17], [0.47, 0.15, 0.17]], D, [0.48, 0.59], 0.95);
    // continue the coat down to the seat, hidden from the painter behind Guibert and the red-haired woman
    const low = rows[rows.length - 1];
    rows.push({ ...low, y: 0.52, w: low.w * 0.95 });
    const neck = headPoint(head, V(0, -0.55, -0.08));
    const body: Prim[] = [
      column(rows, COAT, { k: 0.04, round: 0.04 }),
      // high white collar, and the bluish shirt front
      limb(neck.clone().add(V(0.06, -0.04, 0.03)), neck.clone().add(V(-0.06, -0.05, -0.04)), 0.045, 0.045, brushed('#c8d2c6', '#9aa49a', 40, 0.5), { k: 0.02, rank: 1 }),
      limb(headPoint(head, V(0, -0.45, -0.02)), neck.clone().add(V(0, -0.05, 0)), 0.046, 0.05, FLESH, { k: 0.02 }),
      ...seatedLegs(V(sh.x, 0.5, sh.z), face, '#1e1712', '#100c0a'),
    ];
    for (const k of [-1, 1]) {
      const side = V(-face.z, 0, face.x).multiplyScalar(k);
      const s = V(sh.x, rows[1].y - 0.03, sh.z).addScaledVector(side, 0.19);
      const e = s.clone().addScaledVector(side, 0.04).add(V(0, -0.27, 0)).addScaledVector(face, 0.06);
      const w = e.clone().addScaledVector(face, 0.25).addScaledVector(side, -0.08).add(V(0, 0.06, 0));
      body.push(limb(s, e, 0.065, 0.058, COAT, { k: 0.03 }), limb(e, w, 0.056, 0.045, COAT, { k: 0.03 }));
    }
    fig.body(body, 0.012);
    stool(a, 'sescau:stool', sh.x, sh.z, fig.group);
    a.block(sh.x, sh.z, 0.25);
  }

  /* ================================================================ La Macarona, straw hat, plaid bodice */
  {
    const D = 3.0;
    const fig = studio.figure('la-macarona', { outlines: [T.MACARONA], depth: D, margin: 0.003 });
    const fit = fitHead(a, { eyeR: [0.3293, 0.2499], eyeL: [0.3532, 0.2471], nose: [0.3436, 0.258], mouth: [0.346, 0.273], chin: [0.34, 0.285] }, D - 0.04, { yaw: 0.25, bow: 0.1, height: 0.21, stiff: 1e-5 });
    const head: HeadSpec = {
      ...fit,
      scale: [1.04, 1, 1],
      // powdered white face, kohl-blue eyes, red mouth; dark hair under the hat
      paint: { skin: '#e2d2a8', shade: '#8f9a78', lip: '#c8442c', brow: '#2c2620', iris: '#5d8296', cheek: '#e0b08a', white: '#d8d6c4', hair: { color: '#2c2016', alt: '#4a3626', thick: 0.04, line: 0.3, nape: -0.4 } },
    };
    fig.head(H, head);
    const hp = (x: number, y: number, z: number) => headPoint(head, V(x, y, z));
    const up = hp(0, 1, 0).sub(hp(0, 0, 0)).normalize();
    // the straw hat: shallow crown, wide brim, a russet bow and two orange-red plumes standing up
    const hc = hp(0, 0.45, -0.05);
    const STRAW = brushed('#d8cfb0', '#a89a76', 50, 0.6);
    fig.body(
      [
        cylinder(hc, hc.clone().addScaledVector(up, 0.07), 0.095, '#2a2620', 0.01),
        cylinder(hc.clone().addScaledVector(up, 0.01), hc.clone().addScaledVector(up, 0.03), 0.1, STRAW, 0.006, 0, 2),
        cylinder(hc.clone().addScaledVector(up, -0.006), hc.clone().addScaledVector(up, 0.006), 0.15, STRAW, 0.005),
        ellipsoid(hc.clone().addScaledVector(up, 0.08).add(V(0.02, 0, -0.03)), [0.06, 0.05, 0.035], '#a54a26', 0.015),
        limb(hc.clone().addScaledVector(up, 0.07), hc.clone().addScaledVector(up, 0.2).add(V(0.03, 0, -0.04)), 0.03, 0.012, brushed('#c45a2e', '#8a3018', 40, 0.6), { k: 0.02 }),
        limb(hc.clone().addScaledVector(up, 0.07).add(V(0.04, 0, 0)), hc.clone().addScaledVector(up, 0.17).add(V(0.09, 0, -0.03)), 0.025, 0.01, brushed('#d07040', '#9a3a1c', 40, 0.6), { k: 0.02 }),
      ],
      0.007,
    );
    const PLAID = (p: THREE.Vector3) => {
      const base = new THREE.Color('#9c8c96').lerp(new THREE.Color('#6e6470'), noise3(p.x * 20, p.y * 20, p.z * 20) * 0.6);
      const gx = Math.abs(Math.sin((p.x + p.z) * 42));
      const gy = Math.abs(Math.sin(p.y * 42));
      if (gx < 0.12 || gy < 0.12) base.lerp(new THREE.Color('#c0683a'), 0.7);
      return base;
    };
    const rows = rowsFromOutline(a, T.MACARONA, [[0.29, 0.07, 0.08], [0.31, 0.11, 0.12], [0.35, 0.12, 0.13], [0.4, 0.11, 0.12], [0.44, 0.1, 0.11]], D, [0.29, 0.385], 0.95);
    const low = rows[rows.length - 1];
    rows.push({ ...low, y: 0.55, w: low.w * 1.05 });
    const neck = hp(0, -0.55, -0.06);
    const face = yawDir(0.15);
    const hip = behind(a, P(0.335, 0.43, D), 0.08).setY(0.52);
    fig.body(
      [
        column(rows, PLAID, { k: 0.04, round: 0.04 }),
        // pink ribbon at the throat
        limb(neck.clone().add(V(0.05, -0.03, 0.02)), neck.clone().add(V(-0.05, -0.03, 0.02)), 0.03, 0.03, '#d890a0', { k: 0.015, rank: 1 }),
        limb(hp(0, -0.45, -0.02), neck, 0.045, 0.048, '#d8c8a0', { k: 0.02 }),
        // skirt over the stool, legs under it
        limb(hip.clone().add(V(0, -0.47, 0)), hip.clone().add(V(0, 0.08, 0)), 0.3, 0.17, brushed('#5e4c3a', '#43362a', 14, 0.5), { k: 0.05, folds: { n: 9, amp: 0.015 } }),
      ],
      0.012,
    );
    void face;
    a.block(hip.x, hip.z, 0.3);
  }

  /* ================================================================ Édouard Dujardin, felt hat, wine-red cape */
  {
    const D = 2.62;
    const fig = studio.figure('dujardin', { outlines: [T.DUJARDIN], depth: D, margin: 0.003 });
    // lost profile toward La Macarona: placed by his ginger beard and hat
    const c = behind(a, P(0.268, 0.258, D), 0.07);
    const head: HeadSpec = {
      center: c,
      facing: V(0.62, 0, -0.78),
      bow: 0.12,
      height: 0.22,
      paint: { skin: '#c8987a', shade: '#6e6a4c', lip: '#a65848', brow: '#8a4a22', iris: '#3a4a52', cheek: '#cc8a6a', hair: { color: '#8a4a22', alt: '#b0662e', thick: 0.025, line: 0.32 }, beard: { color: '#b0602a', alt: '#d08a40', thick: 0.06, top: -0.1, moustache: true, chin: 0.9 } },
    };
    fig.head(H, head);
    const hp = (x: number, y: number, z: number) => headPoint(head, V(x, y, z));
    const up = hp(0, 1, 0).sub(hp(0, 0, 0)).normalize();
    // the felt hat sits on the crown of the hair (radii in metres: a 6 cm crown, an 8.5 cm brim), not through it
    const hat = hp(0, 0.34, -0.03);
    const FELT = brushed('#2a1f17', '#3d2e22', 18, 0.6);
    fig.body([cylinder(hat, hat.clone().addScaledVector(up, 0.06), 0.06, FELT, 0.01, 0.012), cylinder(hat.clone().addScaledVector(up, -0.004), hat.clone().addScaledVector(up, 0.004), 0.085, FELT, 0.003)], 0.008);
    const CAPE = brushed('#5c1f16', '#3c120c', 14, 0.6, [1, 0.4, 1]);
    const rows = rowsFromOutline(a, T.DUJARDIN, [[0.3, 0.1, 0.12], [0.33, 0.14, 0.16], [0.38, 0.17, 0.19], [0.44, 0.18, 0.2], [0.49, 0.18, 0.2]], D, [0.1, 0.33], 0.95);
    const low = rows[rows.length - 1];
    rows.push({ ...low, y: 0.5, w: low.w * 0.9 });
    const neck = hp(0, -0.55, -0.08);
    const face = yawDir(2.56);
    const sh = behind(a, P(0.21, 0.37, D), 0.15);
    const body: Prim[] = [
      column(rows, CAPE, { k: 0.05, round: 0.05, folds: { n: 7, amp: 0.012 } }),
      limb(neck.clone().add(V(0.05, -0.04, 0.03)), neck.clone().add(V(-0.06, -0.05, -0.04)), 0.05, 0.05, brushed('#8a6a44', '#5a4430', 40, 0.5), { k: 0.02, rank: 1 }),
      limb(hp(0, -0.45, -0.02), neck.clone().add(V(0, -0.05, 0)), 0.048, 0.052, FLESH, { k: 0.02 }),
      ...seatedLegs(V(sh.x, 0.5, sh.z), face, '#1e1712', '#100c0a'),
    ];
    // the red-gloved hand on the cane at the table
    const glove = behind(a, P(0.325, 0.405, D), 0.0);
    const elbow = V(sh.x + 0.16, 0.72, sh.z + 0.06);
    body.push(limb(V(sh.x + 0.12, rows[1].y - 0.04, sh.z), elbow, 0.075, 0.065, CAPE, { k: 0.04 }), limb(elbow, glove, 0.06, 0.04, CAPE, { k: 0.03 }));
    body.push(limb(glove.clone().add(V(0.01, 0.06, 0)), V(glove.x + 0.03, 0.02, glove.z + 0.05), 0.011, 0.01, '#5a3418', { k: 0.004, rank: 2 }));
    fig.body(body, 0.012);
    fig.body(handPrims({ wrist: glove, dir: V(0.6, -0.5, 0.4), back: V(0, 0.4, 1), size: 1, curl: 0.9, skin: brushed('#9a2a18', '#6a1a10', 40, 0.5) }), 0.005);
    stool(a, 'dujardin:stool', sh.x, sh.z, fig.group);
    a.block(sh.x, sh.z, 0.28);
  }

  /* ================================================================ the red-haired woman, back to us */
  {
    const D = 2.02;
    const fig = studio.figure('red-hair', { outlines: [T.RED_HEAD, T.RED_BODY], depth: D, margin: 0.003 });
    const c = behind(a, P(0.425, 0.39, 1.98), 0.09);
    const head: HeadSpec = {
      center: c.clone().add(V(0, -0.01, 0)),
      facing: V(-0.5, 0, -0.87),
      bow: 0.45,
      roll: 0.1,
      height: 0.2,
      paint: { skin: '#e0b894', shade: '#8a8a64', lip: '#c05040', brow: '#b05a20', iris: '#4a5a52', cheek: '#e09070', hair: { color: '#7a3018', alt: '#a84e26', thick: 0.05, line: 0.32, nape: -0.38 } },
    };
    fig.head(H, head);
    const hp = (x: number, y: number, z: number) => headPoint(head, V(x, y, z));
    // local offsets in metres (the head's turn and scale applied, no position)
    const dv = (x: number, y: number, z: number) => hp(x, y, z).sub(hp(0, 0, 0));
    // auburn hair: brushed streaks running down the skull, a lighter sheen on the chignon, a darker nape
    const AUBURN = brushed('#7a3018', '#b8582a', 60, 0.8, [1, 0.12, 1]);
    const AUBURN_HI = brushed('#a04a22', '#d89050', 90, 0.6, [1, 0.1, 1]);
    const NAPE = brushed('#4a2212', '#6a3420', 40, 0.5, [1, 0.3, 1]);
    const knot = hp(0, 0.2, -0.52);
    const hairPrims: Prim[] = [
      // the crown and back of the skull, a little fuller than the skin's own hair layer
      ellipsoid(hp(0, 0.12, -0.1), [0.08, 0.084, 0.084], AUBURN, 0.02),
      // the chignon: a core wound round by five lobes
      ellipsoid(knot, [0.028, 0.026, 0.03], AUBURN_HI, 0.012),
      // the nape under the knot, in shadow
      ellipsoid(hp(0, -0.2, -0.42), [0.045, 0.04, 0.03], NAPE, 0.02),
      // a gilt pin standing out of the knot, its root buried in it
      limb(knot.clone().add(dv(0.02, 0.05, 0)), knot.clone().add(dv(0.1, 0.12, -0.14)), 0.004, 0.003, '#c8a050', { k: 0.004, rank: 2 }),
    ];
    for (let k = 0; k < 5; k++) {
      const t = (k / 5) * Math.PI * 2 + 0.3;
      hairPrims.push(ellipsoid(knot.clone().add(dv(Math.cos(t) * 0.1, Math.sin(t) * 0.1, -0.02)), [0.02, 0.018, 0.02], AUBURN_HI, 0.01));
    }
    fig.body(hairPrims, 0.007);
    const DRESS = brushed('#584a60', '#3e3346', 16, 0.6, [1, 0.4, 1]);
    const FUR = (p: THREE.Vector3) => new THREE.Color('#6a3420').lerp(new THREE.Color('#9a5432'), noise3(p.x * 70, p.y * 70, p.z * 70) * 0.9);
    const rows = rowsFromOutline(a, T.RED_BODY, [[0.45, 0.1, 0.12], [0.5, 0.15, 0.17], [0.56, 0.17, 0.19], [0.63, 0.18, 0.2], [0.7, 0.18, 0.2]], D, [0.32, 0.56], 0.93);
    const low = rows[rows.length - 1];
    rows.push({ ...low, y: 0.5, w: low.w * 0.95 });
    const neck = hp(0, -0.55, -0.06);
    const boa = behind(a, P(0.45, 0.47, D), 0.04);
    const furPrims: Prim[] = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const ang = -2.2 + t * 4.4;
      const p = V(boa.x + Math.sin(ang) * 0.19, boa.y - 0.06 + 0.05 * Math.cos(ang) - 0.03 * Math.abs(Math.sin(ang * 1.7)), boa.z + Math.cos(ang) * 0.15);
      furPrims.push(ellipsoid(p, [0.06, 0.05, 0.06], FUR, 0.03, undefined, 2));
    }
    const waist = P(0.44, 0.72, D);
    const st = behind(a, waist, 0.1);
    // garnet velvet collar round the throat
    const GARNET = brushed('#4a1a14', '#6a2a1e', 30, 0.5);
    const collar: Prim[] = [];
    for (let k = 0; k < 10; k++) {
      const t = (k / 10) * Math.PI * 2;
      collar.push(ellipsoid(neck.clone().add(V(Math.cos(t) * 0.05, 0, Math.sin(t) * 0.05)), [0.016, 0.013, 0.016], GARNET, 0.01, undefined, 1));
    }
    // each sleeve: a puff at the shoulder under the boa, the arm with soft folds, a fur cuff at the end
    const sleeve = (s: THREE.Vector3, e: THREE.Vector3): Prim[] => [
      limb(s, e, 0.055, 0.045, DRESS, { k: 0.03, folds: { n: 6, amp: 0.004 } }),
      ellipsoid(s, [0.064, 0.06, 0.064], DRESS, 0.02),
      ellipsoid(e, [0.05, 0.03, 0.05], FUR, 0.012),
    ];
    fig.body(
      [
        column(rows, DRESS, { k: 0.04, round: 0.04, folds: { n: 6, amp: 0.006 } }),
        ...furPrims,
        ...collar,
        limb(hp(0, -0.45, -0.02), neck, 0.042, 0.046, '#d8b090', { k: 0.02 }),
        // the skirt spreading over the stool to the floor
        limb(V(st.x, 0.02, st.z), V(st.x, 0.55, st.z), 0.3, 0.2, brushed('#4a3d52', '#33293a', 14, 0.5), { k: 0.05, folds: { n: 10, amp: 0.015 } }),
        // arms forward to the table
        ...sleeve(V(boa.x - 0.16, boa.y - 0.09, boa.z - 0.04), V(boa.x - 0.22, 0.75, boa.z - 0.2)),
        ...sleeve(V(boa.x + 0.16, boa.y - 0.09, boa.z - 0.04), V(boa.x + 0.08, 0.76, boa.z - 0.26)),
      ],
      0.012,
    );
    a.block(st.x, st.z, 0.3);
    a.mark('red-hair', fig.group, P(0.447024, 0.378747, 1.98 - 0.12));
  }

  /* ================================================================ May Milton, the acid-green face at the right */
  {
    const fig = studio.figure('may-milton', { outlines: [T.GREEN_HEAD, T.GREEN_BODY], depth: 1.3, margin: 0.003 });
    const fit = fitHead(a, { eyeR: [0.9253, 0.4316], eyeL: [0.9787, 0.409], nose: [0.9689, 0.4566], mouth: [0.9689, 0.4862], chin: [0.961, 0.5225] }, 1.2, { yaw: 0.35, bow: 0.05, roll: -0.3, height: 0.23, stiff: 1e-6 });
    const head: HeadSpec = {
      ...fit,
      scale: [1.05, 1, 1],
      // the face under the green light: cyan-white skin, rose-white sockets, vermilion mouth, frizzed yellow hair
      paint: { skin: '#a8d0bc', shade: '#4f7a6a', lip: '#d4482e', brow: '#3a5a50', iris: '#2f6a6a', cheek: '#c8c8b0', white: '#e4dccc', hair: { color: '#c89a3a', alt: '#e0bc5a', thick: 0.06, line: 0.26, nape: -0.45 } },
    };
    fig.head(H, head);
    const hp = (x: number, y: number, z: number) => headPoint(head, V(x, y, z));
    const FRIZZ = brushed('#c89a3a', '#e6c264', 30, 0.8);
    const frizz: Prim[] = [];
    for (let k = 0; k < 14; k++) {
      const t = (k / 13) * Math.PI * 1.5 - Math.PI * 0.75;
      frizz.push(ellipsoid(hp(Math.sin(t) * 0.42, 0.18 + 0.22 * Math.cos(t), -0.1 + 0.12 * Math.cos(t)), [0.04, 0.035, 0.04], FRIZZ, 0.03));
    }
    // the dark toque with its ribbon and spiky plumes
    const tq = hp(0.05, 0.55, -0.08);
    const up = hp(0, 1, 0).sub(hp(0, 0, 0)).normalize();
    frizz.push(ellipsoid(tq, [0.09, 0.045, 0.08], '#1a1612', 0.02));
    for (const [dx, dz, l] of [[-0.06, 0, 0.14], [0.02, -0.04, 0.17], [0.07, 0.02, 0.12]]) {
      frizz.push(limb(tq, tq.clone().addScaledVector(up, l).add(V(dx, 0, dz)), 0.012, 0.003, '#15110e', { k: 0.008 }));
    }
    fig.body(frizz, 0.007);
    // her black dress with the ruff and a puffed sleeve; the body runs out of the frame at the right
    const BLACKD = brushed('#211c16', '#3a3026', 16, 0.6, [1, 0.4, 1]);
    const rows = rowsFromOutline(a, T.GREEN_BODY, [[0.52, 0.09, 0.11], [0.56, 0.12, 0.14], [0.62, 0.14, 0.17], [0.7, 0.15, 0.18], [0.8, 0.15, 0.18], [0.9, 0.15, 0.18], [0.99, 0.16, 0.18]], 1.34, [0.7, 1.12], 0.95);
    const neck = hp(0, -0.55, -0.06);
    const body: Prim[] = [
      column(rows, BLACKD, { k: 0.05, round: 0.04 }),
      limb(hp(0, -0.45, -0.02), neck, 0.045, 0.05, '#7ea08e', { k: 0.02 }),
      // ruff of black ruched silk
      ...Array.from({ length: 10 }, (_, k) => {
        const t = (k / 10) * Math.PI * 2;
        return ellipsoid(neck.clone().add(V(Math.cos(t) * 0.09, -0.04 + 0.01 * Math.sin(t * 3), Math.sin(t) * 0.08)), [0.045, 0.035, 0.045], '#16120e', 0.02);
      }),
      // the puffed sleeve on the left of her body
      ellipsoid(behind(a, P(0.78, 0.66, 1.34), 0.06), [0.14, 0.17, 0.13], BLACKD, 0.05),
    ];
    // the rest of her: waist and the long skirt to the floor, out of the painter's sight
    const tor = behind(a, P(0.9, 0.76, 1.34), 0.1);
    body.push(limb(V(tor.x, 0.02, tor.z - 0.05), V(tor.x, 0.75, tor.z - 0.03), 0.38, 0.19, brushed('#1d1812', '#2e261c', 14, 0.5), { k: 0.06, folds: { n: 11, amp: 0.02 } }));
    fig.body(body, 0.013);
    a.mark('green-face', fig.group, P(0.954762, 0.431199, 1.128));
    a.block(tor.x, tor.z - 0.04, 0.38);
  }

  return studio;
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/**
 * Krishna seen from behind: one sculpted back mantle from the nape to the hem, with the
 * head, its crown and hair, and the raised arm. Every part is placed on the painter's
 * rays through the folio's own figure, so each one joins the next and nothing floats.
 */

const INDIGO = '#2e3a6c';
const INDIGO_LIGHT = '#50629e';
const SAFFRON = '#d6a23a';
const GOLD = '#c9a23c';
const GOLD_LIGHT = '#ecc665';
const MUTED_GOLD = '#a88a3e';
const BELT_GOLD = '#8f7436';
const OCHRE = '#b98a2c';
const RED = '#a8302a';
const SASH = '#b4432c';
const CREAM = '#f0e2b0';
const HAIR = '#2e1c12';

const WAIST = 0.685;
const HEM = 0.8225;
const COLS = 64;
const STEPS = 12;
const PLEATS = 6;
const MUTE = 0.62;

/** the mantle's traced rows, [v, uLeft, uRight], from the nape to the hem */
const ROWS: Array<[number, number, number]> = [
  [0.606, 0.511, 0.576], [0.63, 0.495, 0.596], [0.65, 0.49, 0.598], [0.68, 0.479, 0.601],
  [0.70, 0.48, 0.608], [0.756, 0.489, 0.619], [0.77, 0.53, 0.62], [0.80, 0.53, 0.61],
  [0.822, 0.53, 0.596], [0.83, 0.536, 0.58],
];

/** outward depth across the mantle: edges near 9.63, bowed out to about 9.94, with pleats */
function mantleDepth(t: number): number {
  const s = Math.sin(Math.PI * t);
  return 9.63 + 0.31 * s + 0.03 * s * Math.sin(Math.PI * PLEATS * 2 * t);
}

/** the traced rows with STEPS smooth rows between each pair, for a finer sheet */
function sampleRows(): Array<[number, number, number]> {
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < ROWS.length - 1; i++) {
    const [v0, l0, r0] = ROWS[i];
    const [v1, l1, r1] = ROWS[i + 1];
    for (let k = 0; k < STEPS; k++) {
      const f = k / STEPS;
      out.push([v0 + (v1 - v0) * f, l0 + (l1 - l0) * f, r0 + (r1 - r0) * f]);
    }
  }
  out.push(ROWS[ROWS.length - 1]);
  return out;
}

/** smooth 0 to 1 blend between two edge distances */
function smoothstep(e0: number, e1: number, x: number): number {
  const k = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return k * k * (3 - 2 * k);
}

/** vertex colour: indigo tunic above the waist, saffron drapery below, lit at the centre */
function mantleColor(t: number, v: number, edge: boolean): THREE.Color {
  const s = Math.sin(Math.PI * t);
  const wave = Math.cos(Math.PI * PLEATS * 2 * t);
  const drape = v >= WAIST;
  const pleat = drape ? 0.74 + 0.23 * wave : 0.88 + 0.12 * wave;
  const c = drape
    ? new THREE.Color(SAFFRON).lerp(new THREE.Color(GOLD_LIGHT), 0.5 * s)
    : new THREE.Color(INDIGO).lerp(new THREE.Color(INDIGO_LIGHT), 0.6 * s);
  c.multiplyScalar(pleat * (0.55 + 0.45 * s));
  // a restrained cross-woven texture on the saffron drapery
  if (drape) c.multiplyScalar(1 + 0.03 * Math.cos(2 * Math.PI * 16 * t) * Math.cos(2 * Math.PI * 30 * v));
  // the sash, from the shoulder sloping down to the opposite hip, blended smoothly at its edges
  const sashV = 0.645 + (t - 0.5) * 0.18;
  c.lerp(new THREE.Color(SASH), 1 - smoothstep(0.004, 0.006, Math.abs(v - sashV)));
  // the belt at the waist, with muted gold trim and a subtly repeating ochre stitch
  if (v >= 0.68 && v <= 0.688) {
    const trim = Math.min(v - 0.68, 0.688 - v) < 0.0015;
    c.set(trim ? MUTED_GOLD : BELT_GOLD);
    if (Math.abs(v - 0.684) < 0.0012 && Math.round(t * COLS) % 2 === 0) c.set(OCHRE);
  }
  // the patterned hem, red and gold, closed by a red border
  if (v >= HEM) c.set(Math.floor(t * COLS) % 2 === 0 ? RED : GOLD_LIGHT);
  if (v >= 0.8285) c.set(RED);
  // thin cream borders down both sides of the mantle
  if (edge) c.set(CREAM);
  return c.multiplyScalar(MUTE);
}

/** the back mantle as one connected sheet of vertex-coloured quads */
function buildMantle(a: AtelierContext, parent: THREE.Object3D): void {
  const rows = sampleRows();
  const stride = COLS + 1;
  const pos: number[] = [];
  const col: number[] = [];
  for (const [v, uL, uR] of rows) {
    for (let j = 0; j <= COLS; j++) {
      const t = j / COLS;
      const p = a.pixel(uL + (uR - uL) * t, v, mantleDepth(t));
      pos.push(p.x, p.y, p.z);
      const c = mantleColor(t, v, j === 0 || j === COLS);
      col.push(c.r, c.g, c.b);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let j = 0; j < COLS; j++) {
      const p = i * stride + j;
      const q = p + stride;
      index.push(p, q, p + 1, p + 1, q, q + 1);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geom.setIndex(index);
  const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  mesh.name = 'krishna:rear:mantle';
  parent.add(mesh);
}

/** Krishna from behind, built into `parent` (the krishna:rear group) */
export function buildKrishnaRear(a: AtelierContext, parent: THREE.Object3D): void {
  const at = (u: number, v: number, d: number): [number, number, number] => {
    const p = a.pixel(u, v, d);
    return [p.x, p.y, p.z];
  };
  const pre = 'krishna:rear:';

  buildMantle(a, parent);

  // hair: one dark warm-brown mass over the head, a short bun behind it with an ochre ribbon at its base
  a.ellipsoid(`${pre}hair`, at(0.538, 0.6, 9.955), [0.14, 0.16, 0.127], HAIR, parent);
  a.ellipsoid(`${pre}bun`, at(0.54, 0.603, 10.05), [0.08, 0.09, 0.068], HAIR, parent);
  a.ellipsoid(`${pre}ribbon`, at(0.54, 0.610, 10.059), [0.072, 0.014, 0.062], OCHRE, parent);

  // the gold crown band with its muted gold cap
  a.ellipsoid(`${pre}crown-band`, at(0.538, 0.583, 9.95), [0.134, 0.045, 0.12], GOLD, parent);
  a.ellipsoid(`${pre}crown-cap`, at(0.538, 0.579, 9.95), [0.1, 0.052, 0.095], MUTED_GOLD, parent);

  // solid indigo neck, joining the head to the mantle
  a.limb(`${pre}neck`, at(0.54, 0.6, 9.9), at(0.54, 0.621, 9.9), 0.07, 0.09, INDIGO, parent);

  // the raised blue arm, tapering from the shoulder up to the wrist, with its gold cuff and hand
  a.limb(`${pre}arm-raised`, at(0.59, 0.64, 9.74), at(0.59, 0.552, 9.84), 0.05, 0.026, INDIGO, parent);
  a.ellipsoid(`${pre}cuff`, at(0.59, 0.555, 9.84), [0.04, 0.025, 0.04], GOLD, parent);
  a.ellipsoid(`${pre}hand`, at(0.59, 0.5475, 9.85), [0.03, 0.035, 0.025], INDIGO, parent);
}

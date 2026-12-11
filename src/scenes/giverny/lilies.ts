import * as THREE from 'three';
import { PAD_COLS, PAD_FILL, PAD_KINDS, PAD_ROWS, padAtlas } from './brushcards';
import { C, Mesher, lerp, mixC, mulC, type RGB } from './geo';

export interface PadSpot { x: number; z: number; s: number; c: RGB }
export interface WaterRead {
  y: number;
  /** Linear colour of the painted water at a point, or null off the sheet. */
  colour: (x: number, z: number, gain: number) => RGB | null;
  inside: (x: number, z: number) => boolean;
}

const VIRIDIAN = C(0.42, 0.62, 0.5);
const LILAC = C(0.84, 0.72, 0.82);
const OCHRE = C(0.8, 0.76, 0.5);
const SKY = C(0.66, 0.78, 0.7);

/**
 * Every pad as a painted cut-out lying on the water, in one mesh. The first pad is the measured
 * near pad: it keeps its place, size and sampled colour. A few broken dashes of reflection lie
 * between the nearest pads.
 */
export function buildLilyPads(pads: PadSpot[], water: WaterRead, r0: () => number, own = pads.length, later: () => number = r0): { mesh: THREE.Mesh; material: THREE.Material } {
  // pads after the first `own` draw from `later`, so adding them leaves every earlier pad as it was
  let r = r0;
  const m = new Mesher();
  const cellUV = (i: number): [number, number, number, number] => {
    const cx = i % PAD_COLS, cy = Math.floor(i / PAD_COLS);
    return [cx / PAD_COLS, cy / PAD_ROWS, (cx + 1) / PAD_COLS, (cy + 1) / PAD_ROWS];
  };
  const lay = (x: number, y: number, z: number, hx: number, hz: number, yaw: number, cell: number, c0: RGB, c1: RGB): void => {
    const co = Math.cos(yaw), si = Math.sin(yaw);
    const P = (lx: number, lz: number): [number, number, number] => [x + lx * co + lz * si, y, z - lx * si + lz * co];
    const [u0, v0, u1, v1] = cellUV(cell);
    const i = m.vert(P(-hx, hz), u0, v0, c0);
    m.vert(P(hx, hz), u1, v0, c0);
    m.vert(P(hx, -hz), u1, v1, c1);
    m.vert(P(-hx, -hz), u0, v1, c1);
    m.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };

  // broken reflections first, lowest on the water;
  // only over the dark, open water: pale sky caught between the willow's reflections
  let dashes = 0;
  for (let i = 0; i < 1500 && dashes < 26; i += 1) {
    const x = lerp(-4.6, 4.6, r()), z = lerp(-8.2, -2.5, r());
    if (!water.inside(x, z)) continue;
    const c = water.colour(x, z, 1);
    if (!c || c[0] + c[1] + c[2] > 0.36) continue;
    const pale = mixC(mulC(c, 1.5), SKY, lerp(0.16, 0.3, r()));
    const h = lerp(0.16, 0.34, r());
    lay(x, water.y + 0.004 + (dashes % 3) * 0.001, z, h * lerp(0.5, 0.8, r()), h, (r() - 0.5) * 0.16, PAD_KINDS + (dashes % 2), pale, mixC(pale, c, 0.4));
    dashes += 1;
  }

  pads.forEach((p, i) => {
    r = i < own ? r0 : later;
    const y = water.y + 0.012 + (i % 5) * 0.0015;
    if (i === 0) {
      lay(p.x, y, p.z, (p.s * 1.25) / PAD_FILL, (p.s * 0.85) / PAD_FILL, 0.4, 0, p.c, p.c);
      return;
    }
    const t = r();
    let c = p.c;
    if (t < 0.16) c = mixC(c, VIRIDIAN, 0.3);
    else if (t < 0.28) c = mixC(c, LILAC, 0.26);
    else if (t < 0.38) c = mixC(c, OCHRE, 0.24);
    c = mulC(c, lerp(0.9, 1.08, r()));
    const kind = r() < 0.2 ? 4 + Math.floor(r() * 2) : Math.floor(r() * 4);
    const grow = (kind >= 4 ? 1.3 : 1) / PAD_FILL;
    const hx = p.s * lerp(0.95, 1.3, r()) * grow, hz = p.s * lerp(0.72, 0.98, r()) * grow;
    const tilt = lerp(0.05, 0.12, r());
    lay(p.x, y, p.z, hx, hz, r() * 6.283, kind, mulC(c, 1 + tilt), mulC(c, 1 - tilt));
  });

  const map = padAtlas();
  const material = new THREE.MeshLambertMaterial({ map, vertexColors: true, alphaTest: 0.5, color: new THREE.Color(1.06, 1.06, 1.06) });
  material.addEventListener('dispose', () => map.dispose());
  const mesh = new THREE.Mesh(m.build(), material);
  mesh.name = 'lily-pads';
  mesh.receiveShadow = true;
  return { mesh, material };
}

/** A low, open water lily: uneven petals lying close to the pad, a small warm heart. */
export function blossomGeometry(r: () => number): THREE.BufferGeometry {
  const b = new Mesher();
  const petal = (a: number, r0: number, r1: number, h0: number, h1: number, w: number, tint: number): void => {
    const ca = Math.cos(a), sa = Math.sin(a);
    const base: RGB = [0.8 * tint, 0.7 * tint, 0.76 * tint];
    const tip: RGB = [1.02 * tint, 1.0 * tint, 0.99 * tint];
    const i0 = b.vert([ca * r0, h0, sa * r0], 0, 0, base);
    const rm = lerp(r0, r1, 0.55);
    b.vert([ca * rm - sa * w, lerp(h0, h1, 0.5), sa * rm + ca * w], 0, 0, tip);
    b.vert([ca * r1, h1, sa * r1], 0, 0, tip);
    b.vert([ca * rm + sa * w, lerp(h0, h1, 0.5), sa * rm - ca * w], 0, 0, mulC(tip, 0.93));
    b.tri(i0, i0 + 1, i0 + 2);
    b.tri(i0, i0 + 2, i0 + 3);
  };
  for (let i = 0; i < 6; i += 1) petal((i / 6) * 6.283 + (r() - 0.5) * 0.5, 0.08, lerp(0.66, 1.0, r()), 0.03, lerp(0.08, 0.2, r()), lerp(0.24, 0.36, r()), lerp(0.86, 0.96, r()));
  for (let i = 0; i < 5; i += 1) petal((i / 5) * 6.283 + 0.4 + (r() - 0.5) * 0.5, 0.04, lerp(0.4, 0.62, r()), 0.06, lerp(0.22, 0.36, r()), lerp(0.2, 0.28, r()), lerp(0.96, 1.04, r()));
  const yel = C(0.96, 0.8, 0.36);
  const hc = b.vert([0, 0.26, 0], 0, 0, yel);
  for (let i = 0; i < 5; i += 1) b.vert([Math.cos(i * 1.257) * 0.14, 0.17, Math.sin(i * 1.257) * 0.14], 0, 0, mulC(yel, 0.85));
  for (let i = 0; i < 5; i += 1) b.tri(hc, hc + 1 + ((i + 1) % 5), hc + 1 + i);
  return b.build();
}

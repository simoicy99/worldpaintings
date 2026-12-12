import * as THREE from 'three';
import { merge, roll, sheet } from './cloth';
import type { Fabric, Garment } from './dress';

/**
 * The bedding on Socrates' bed (frame in furniture.ts: x -0.8..1.3, front rail z -5.97,
 * back rail z -6.86, straps at 0.6): a mattress, the ochre linen thrown over it and hanging
 * in folds over the front rail, and the grey bolster against the raised head end. The lyre
 * and the loose chain lying on it stay in the paint the linen carries.
 */

const X0 = -0.76;
const X1 = 1.24;
const ZF = -5.99;
const ZB = -6.84;
const TOP = 0.78;

const MATTRESS: Fabric = { lit: '#6a5838', shade: '#2e2416' };
const SHEET: Fabric = { lit: '#9a8458', shade: '#463a22' };
const BOLSTER: Fabric = { lit: '#5c5a52', shade: '#26251f' };

export function buildBedding(): Garment[] {
  const out: Garment[] = [];
  // the mattress: a soft slab with rounded edges
  const m = new THREE.BoxGeometry(X1 - X0 - 0.04, TOP - 0.6, ZF - ZB - 0.04, 24, 3, 10);
  const p = m.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const z = p.getZ(i);
    const hz = (ZF - ZB - 0.04) / 2;
    // swell at mid height, settle at the edges
    const sw = 1 - Math.abs(y) / ((TOP - 0.6) / 2);
    p.setZ(i, z + Math.sign(z) * 0.02 * sw);
    if (y > 0) p.setY(i, y - 0.03 * (Math.abs(z) / hz) ** 4);
  }
  m.translate((X0 + X1) / 2, (0.6 + TOP) / 2, (ZF + ZB) / 2);
  m.deleteAttribute('uv');
  m.computeVertexNormals();
  m.setAttribute('aCav', new THREE.BufferAttribute(new Float32Array(p.count).fill(0.3), 1));
  out.push({ name: 'bedding:mattress', geo: m, fabric: MATTRESS, cloth: false });

  // the linen: from the back of the mattress over its top and down the front rail in folds
  const xs = Array.from({ length: 9 }, (_, i) => X0 - 0.02 + ((X1 - X0 + 0.04) * i) / 8);
  const row = (z: number, y: number, dz = 0) => xs.map((x, i) => new THREE.Vector3(x, y + 0.01 * Math.sin(i * 1.7), z + dz * Math.sin(i * 2.3)));
  const geo = sheet({
    rows: [row(ZB + 0.02, TOP + 0.005), row((ZB + ZF) / 2, TOP + 0.025), row(ZF + 0.04, TOP + 0.015), row(ZF - 0.04, TOP - 0.05, 0.01), row(ZF - 0.06, 0.6, 0.02), row(ZF - 0.07, 0.46, 0.03)],
    folds: 7,
    depth: 0.045,
    ease: 0.0,
    seed: 2.7,
    cols: 60,
    len: 34,
    still: 0.5,
    reach: 0.85,
  });
  const edges = geo.userData.edges as THREE.Vector3[][];
  out.push({ name: 'bedding:linen', geo: merge([geo, roll(edges[0], 0.007, false, 0.3)]), fabric: SHEET, cloth: true });

  // the bolster against the head end
  const b = new THREE.CapsuleGeometry(0.11, ZF - ZB - 0.3, 6, 16);
  b.rotateX(Math.PI / 2);
  b.scale(1, 0.85, 1);
  b.translate(X1 - 0.18, TOP + 0.08, (ZF + ZB) / 2);
  b.deleteAttribute('uv');
  b.setAttribute('aCav', new THREE.BufferAttribute(new Float32Array(b.getAttribute('position').count).fill(0.25), 1));
  out.push({ name: 'bedding:bolster', geo: b, fabric: BOLSTER, cloth: false });
  return out;
}

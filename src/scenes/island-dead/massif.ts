import * as THREE from 'three';
import { fbm, seeded, smooth, vnoise } from './util';

/**
 * A solid rock mass carved from a sampled volume (surface nets): bedded ledges, upright joints
 * and fallen corners on every side. Used for the rocks of the painter's own islet.
 */
export interface MassifSpec {
  x: [number, number];
  z: [number, number];
  top: number;
  seed: number;
  cell?: number;
  lit: string;
  shade: string;
  /** the room the mass may take */
  within: (p: THREE.Vector3) => boolean;
  /** dressed faces that are left unbroken */
  keep?: (p: THREE.Vector3) => boolean;
}

export function massifGeometry(s: MassifSpec): THREE.BufferGeometry {
  const cell = s.cell ?? 0.38;
  const y0 = -0.8;
  const nx = Math.ceil((s.x[1] - s.x[0]) / cell) + 3;
  const ny = Math.ceil((s.top - y0) / cell) + 3;
  const nz = Math.ceil((s.z[1] - s.z[0]) / cell) + 3;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const inside = new Uint8Array(nx * ny * nz);
  const P = new THREE.Vector3();
  const Q = new THREE.Vector3();
  const s0 = s.seed * 7.31;
  const free = (x: number, y: number, z: number) => s.within(Q.set(x, Math.max(0.05, y), z));
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        P.set(s.x[0] + (i - 1) * cell, y0 + (j - 1) * cell, s.z[0] + (k - 1) * cell);
        const { x, y, z } = P;
        if (x > s.x[1] || y > s.top || z > s.z[1]) continue;
        // beds: tilted, warped layers, each set back by its own amount
        const h = y + 1.3 * fbm(x * 0.16 + s0, y * 0.1, z * 0.16, 3) + 0.07 * x;
        const bed = Math.floor(h / 1.55);
        const set = vnoise(bed * 3.17 + s0, Math.floor(x * 0.22 + vnoise(z * 0.3, bed, s0) * 2) * 2.3, 0.5);
        // upright joints and clefts
        const joint = vnoise(x * 0.85 + s0, y * 0.12, z * 0.55 - s0);
        const e = 0.1 + 1.5 * set * set + 1.7 * smooth(0.64, 0.86, joint) + 0.9 * vnoise(x * 0.7, y * 0.7 + s0, z * 0.7);
        // the back steps down to the water instead of ending in one wall
        const solid = free(x, y, z) && free(x - e, y, z) && free(x + e, y, z) && free(x, y + e * 0.8, z) && free(x, y, z - e) && free(x, y, z + e);
        if (!solid && !(s.keep?.(P) && free(x, y, z))) continue;
        inside[at(i, j, k)] = 1;
      }
    }
  }

  const verts: number[] = [];
  const cellVert = new Int32Array(nx * ny * nz).fill(-1);
  for (let k = 0; k < nz - 1; k++) {
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        let n = 0;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (let axis = 0; axis < 3; axis++) {
          for (let e = 0; e < 4; e++) {
            const c = [0, 0, 0];
            c[(axis + 1) % 3] = e & 1;
            c[(axis + 2) % 3] = e >> 1;
            const a = inside[at(i + c[0], j + c[1], k + c[2])];
            c[axis] = 1;
            const b = inside[at(i + c[0], j + c[1], k + c[2])];
            if (a === b) continue;
            c[axis] = 0.5;
            sx += c[0];
            sy += c[1];
            sz += c[2];
            n++;
          }
        }
        if (!n) continue;
        cellVert[at(i, j, k)] = verts.length / 3;
        // a little unevenness, so no bed or joint runs ruler-straight
        const x = s.x[0] + (i - 1 + sx / n) * cell;
        const y = y0 + (j - 1 + sy / n) * cell;
        const z = s.z[0] + (k - 1 + sz / n) * cell;
        const w = cell * 0.55;
        verts.push(x + w * fbm(x * 1.9, y * 1.9, z * 1.9, 2), y + w * 0.6 * fbm(x * 1.9 + 5, y * 1.9, z * 1.9, 2), z + w * fbm(x * 1.9, y * 1.9 + 9, z * 1.9, 2));
      }
    }
  }

  const idx: number[] = [];
  const step = [1, nx, nx * ny];
  for (let k = 1; k < nz - 1; k++) {
    for (let j = 1; j < ny - 1; j++) {
      for (let i = 1; i < nx - 1; i++) {
        const o = at(i, j, k);
        for (let axis = 0; axis < 3; axis++) {
          const a = inside[o];
          if (a === inside[o + step[axis]]) continue;
          const u = step[(axis + 1) % 3];
          const v = step[(axis + 2) % 3];
          const q = [cellVert[o - u - v], cellVert[o - v], cellVert[o], cellVert[o - u]];
          if (q.some((q0) => q0 < 0)) continue;
          if (!a) q.reverse();
          idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        }
      }
    }
  }
  const smoothGeo = new THREE.BufferGeometry();
  smoothGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  smoothGeo.setIndex(idx);
  const g = smoothGeo.toNonIndexed();
  smoothGeo.dispose();
  g.computeVertexNormals();
  colourRock(g, s.lit, s.shade, s.seed);
  return g;
}

/** Bedded, weathered stone colour: warm faces, dark joints, wet foot, scrub on the ledges. */
export function colourRock(g: THREE.BufferGeometry, litHex: string, shadeHex: string, seed: number): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const lit = new THREE.Color(litHex);
  const shade = new THREE.Color(shadeHex);
  const moss = new THREE.Color('#15170c');
  const wet = new THREE.Color('#120c09');
  const c = new THREE.Color();
  const s0 = seed * 5.7;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    c.copy(shade).lerp(lit, smooth(-0.35, 0.45, fbm(x * 0.55 + s0, y * 0.3, z * 0.55, 4)));
    c.multiplyScalar(0.8 + 0.4 * vnoise(x * 0.3, (y + 1.3 * fbm(x * 0.16 + s0, y * 0.1, z * 0.16, 3)) * 2.4, z * 0.3));
    c.multiplyScalar(1 - 0.5 * smooth(0.62, 0.84, vnoise(x * 2.1 + s0, y * 0.22, z * 2.1)));
    if (nor.getY(i) > 0.6) c.lerp(moss, 0.7 * smooth(0.35, 0.65, vnoise(x * 0.8, z * 0.8, y + s0)));
    c.lerp(wet, 1 - smooth(0.05, 0.85, y + 0.3 * vnoise(x, s0, z)));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/** A fallen or weathered boulder: a faceted, irregular stone, never a box. */
export function boulderGeometry(centre: THREE.Vector3, rx: number, ry: number, rz: number, seed: number, lit: string, shade: string): THREE.BufferGeometry {
  const src = new THREE.IcosahedronGeometry(1, 3);
  const g = src.index ? src.toNonIndexed() : src;
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const r = seeded(seed);
  const cuts = Array.from({ length: 9 }, () => ({ n: new THREE.Vector3(r() - 0.5, r() - 0.35, r() - 0.5).normalize(), d: 0.62 + r() * 0.26 }));
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    p.multiplyScalar(1 + 0.3 * fbm(p.x * 1.7 + seed, p.y * 1.7, p.z * 1.7, 3));
    // broken faces: planes sheared off the stone
    for (const c of cuts) {
      const over = p.dot(c.n) - c.d;
      if (over > 0) p.addScaledVector(c.n, -over * 0.92);
    }
    pos.setXYZ(i, centre.x + p.x * rx, centre.y + p.y * ry, centre.z + p.z * rz);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  colourRock(g, lit, shade, seed);
  return g;
}

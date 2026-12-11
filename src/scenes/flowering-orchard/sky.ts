import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { paintOf, skyLike, type Source } from './paint';

/** Lowest image row the curtain reaches: the painted sky ends in the hedge and blossom band. */
const BOTTOM = 0.44;
/** Radius of the curtain about the painter, just inside the far wall (70 m) that carries the plate. */
const RADIUS = 69;

/**
 * The orchard's own sky, standing in front of the distant plate over the frame. The crowns take
 * most of the painted sky out of the plate, and its fill shows as a blotched rectangle from the
 * bank and the lanes. From the painter's eye this sheet is the original; once you step away it is
 * the painted sky alone: the warm grey sampled from the sky strokes around each point, smoothed,
 * and eased into the open sky at the frame's edges, so the grove stands against one soft sky.
 */
export function buildSkyCurtain(a: AtelierContext, src: Source): THREE.Mesh {
  const mat = paintOf(a, 'orchard:sky', [[0.5, 0.004], [0.506, 0.004], [0.503, 0.01]], RADIUS, 0, 'eye');
  mat.transparent = true;
  const NU = 60;
  const NV = 26;
  // painted sky estimate on the grid (sRGB 0..255)
  const field: number[][] = [];
  let gR = 0;
  let gG = 0;
  let gB = 0;
  let gN = 0;
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      const u = i / NU;
      const v = (j / NV) * BOTTOM;
      let R = 0;
      let G = 0;
      let B = 0;
      let n = 0;
      for (let reach = 1; reach <= 3 && n < 6; reach++) {
        const hu = 0.045 * reach;
        const hv = 0.035 * reach;
        for (let y = Math.max(0.006, v - hv); y <= Math.min(0.5, v + hv); y += 0.0065) {
          for (let x = Math.max(0.006, u - hu); x <= Math.min(0.994, u + hu); x += 0.0065) {
            const c = src.rgb(x, y, 1);
            if (!skyLike(c)) continue;
            R += c[0];
            G += c[1];
            B += c[2];
            n++;
          }
        }
      }
      if (n) {
        gR += R;
        gG += G;
        gB += B;
        gN += n;
      }
      field.push(n ? [R / n, G / n, B / n] : [NaN, NaN, NaN]);
    }
  }
  const mean: [number, number, number] = gN ? [gR / gN, gG / gN, gB / gN] : [185, 180, 160];
  // one smoothing pass, holes filled with the mean
  const at = (i: number, j: number) => field[Math.min(NV, Math.max(0, j)) * (NU + 1) + Math.min(NU, Math.max(0, i))];
  const sky = new THREE.Color('#b3ad96');
  const top = new THREE.Color('#a9a591');
  const pos: number[] = [];
  const col: number[] = [];
  const paint: number[] = [];
  const tmp = new THREE.Color();
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      let R = 0;
      let G = 0;
      let B = 0;
      let n = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const c = at(i + di, j + dj);
          const ok = !Number.isNaN(c[0]);
          R += ok ? c[0] : mean[0];
          G += ok ? c[1] : mean[1];
          B += ok ? c[2] : mean[2];
          n++;
        }
      }
      const u = i / NU;
      const v = (j / NV) * BOTTOM;
      // on the far wall's own cylinder, so the curtain lies over the plate from every standpoint
      const ray = a.pixel(u, v, 1).sub(a.eye);
      const p = a.pixel(u, v, RADIUS / Math.hypot(ray.x, ray.z));
      pos.push(p.x, p.y, p.z);
      tmp.setRGB(R / n / 255, G / n / 255, B / n / 255, THREE.SRGBColorSpace);
      // ease into the open sky toward the left, right and top edges
      const edge = Math.min(u, 1 - u, v * 1.4);
      const open = 1 - THREE.MathUtils.smoothstep(edge, 0, 0.12);
      tmp.lerp(sky.clone().lerp(top, 1 - v / BOTTOM), open * 0.5);
      // and hand the edges back to the kit's own hand-over from the plate to the open sky
      const alpha =
        THREE.MathUtils.smoothstep(Math.min(u, 1 - u), 0.015, 0.11) *
        THREE.MathUtils.smoothstep(v, 0.01, 0.07) *
        THREE.MathUtils.smoothstep(BOTTOM - v, 0, 0.05);
      col.push(tmp.r, tmp.g, tmp.b, alpha);
      paint.push(1);
    }
  }
  const index: number[] = [];
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const k = j * (NU + 1) + i;
      // facing the painter (+z)
      index.push(k, k + NU + 1, k + 1, k + 1, k + NU + 1, k + NU + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'orchard:sky';
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  a.group('sky').add(mesh);
  return mesh;
}

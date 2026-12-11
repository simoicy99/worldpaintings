import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { fbm, smoothstep, vnoise } from './sculpt';

/**
 * The water's edge as one continuous thing in the world.
 *
 * Inside the painter's frame the sea, surf and wet sand are Boudin's own
 * paint on the ground. Read off that paint, the tide line runs diagonally:
 * about 14 m out at the right of the frame, 17 m under the horse and 21 m at
 * the left. `shoreZ` continues that line beyond the frame, and `buildShore`
 * lays the same wet band, swash line, breakers and open water along it
 * everywhere the frame does not reach, so the tide line reads unbroken from
 * the dune landing.
 *
 * The surface is a swelling mesh that follows the terrain. Its paint is the
 * clear right-hand strip of the original (open water above wet sand, nothing
 * else in it), laid out in the world: each point takes the painted row that
 * lies at its own distance from the tide line. Swash, breaking crests, the
 * light and dark faces of the swell and broad tonal drift are added per vertex.
 */
export function shoreZ(x: number): number {
  if (x <= -4.5) return -20.95 + 1.6 * (x + 4.5); // the coast swings out toward the pier
  if (x <= 6) return -17.8 + 0.7 * x;
  return -13.6 + 3.1 * (1 - Math.exp((-(x - 6) * 0.7) / 3.1)); // and settles parallel to the strand
}

/** forward distance of the painted tide line in the strip the paint is taken from */
const TIDE_DEPTH = 13.6;
/** the strip of the original: clear sea and sand between the far mast and the panel edge */
const STRIP_U0 = 0.918;
const STRIP_U1 = 0.972;
/** metres of shore one pass of the strip covers before it mirrors back */
const STRIP_RUN = 8.5;

const tri = (t: number): number => 1 - Math.abs(1 - (((t % 2) + 2) % 2));

export function buildShore(a: AtelierContext, rim: number, horizon: number): THREE.Mesh {
  // painted row (top-left v) of level ground at a forward distance
  const probe = new THREE.Vector3();
  const g0 = a.ground(0, 0);
  const rowAt = (depth: number): number => {
    const q = a.project(probe.set(0, g0, -Math.max(6, depth)));
    return Math.min(0.94, Math.max(horizon + 0.007, q ? q.v : horizon));
  };

  // polar grid round the painter over the seaward half: fine rings near, wider far out
  const radii: number[] = [];
  for (let r = 9; r < 52; r += 0.8) radii.push(r);
  for (let r = 52; r < rim - 0.4; r *= 1.07) radii.push(r);
  radii.push(rim - 0.25);
  const AZ0 = (-112 * Math.PI) / 180;
  const AZ1 = (112 * Math.PI) / 180;
  const cols = 168;

  const pos: number[] = [];
  const uv: number[] = [];
  const rgba: number[] = [];
  const alpha: number[] = [];
  const p = new THREE.Vector3();
  for (const r of radii) {
    for (let j = 0; j <= cols; j++) {
      const az = AZ0 + ((AZ1 - AZ0) * j) / cols;
      const x = r * Math.sin(az);
      const z = -r * Math.cos(az);
      const d = (shoreZ(x) - z) * 0.9; // metres seaward of the tide line
      const g = a.ground(x, z);

      // swell: long crests parallel to the shore, growing with the depth of water
      const phase = d * 1.15 + 0.8 * Math.sin(x * 0.13) + 1.6 * fbm(x * 0.2, z * 0.2);
      const wave = Math.sin(phase);
      const amp = d > 0 ? Math.min(0.1, 0.02 * d) : 0;
      pos.push(x, g + 0.03 + amp * (0.5 + 0.5 * wave), z);

      // the painting's own strip, by distance from the tide line and run along the shore
      const run = x / STRIP_RUN + 0.35 * Math.sin(z * 0.19) + 0.5 * fbm(x * 0.05, z * 0.05, 7);
      uv.push(STRIP_U0 + (STRIP_U1 - STRIP_U0) * tri(run), 1 - rowAt(TIDE_DEPTH + d));

      let tint = 1.0 + 0.14 * fbm(x * 0.07, z * 0.07, 3);
      if (d < 0) {
        // wet sand: darker and streaked where the last wave drained back
        tint *= 1 - 0.2 * smoothstep(-4.2, -1.5, d) * (0.5 + 0.7 * vnoise(x * 0.4, z * 1.1));
      } else {
        // lit backs and shaded faces of the swell, breaking crests in the first twenty metres
        tint *= 1 + 0.09 * Math.cos(phase - 0.9) * Math.min(1, d / 4);
        const breaking = smoothstep(0.7, 0.98, wave) * smoothstep(0.3, 1.5, d) * (1 - smoothstep(9, 26, d));
        tint *= 1 + 0.34 * breaking * (0.4 + 0.9 * vnoise(x * 0.9, z * 0.9));
        tint *= 1 - 0.1 * smoothstep(25, 80, d) * vnoise(x * 0.05, z * 0.11, 9);
      }
      const edge = d + 0.45 * Math.sin(x * 0.8) + 0.25 * Math.sin(x * 2.1 + 1);
      tint *= 1 + 0.3 * (1 - smoothstep(0, 0.4, Math.abs(edge)));

      // nothing over the painter's own paint beyond a thin dithered lap at the frame edge, and a soft landward edge
      const q = a.project(p.set(x, g, z));
      const inside = q ? Math.min(q.u, 1 - q.u) : -1;
      const outOfFrame = 1 - smoothstep(0.003, 0.024, inside);
      const al = smoothstep(-4.6, -3.2, d) * outOfFrame;
      alpha.push(al);
      rgba.push(tint, tint, tint * (d > 0 ? 1.02 : 1), al);
    }
  }

  const w = cols + 1;
  const idx: number[] = [];
  for (let i = 0; i + 1 < radii.length; i++) {
    for (let j = 0; j < cols; j++) {
      const k = i * w + j;
      if (alpha[k] + alpha[k + 1] + alpha[k + w] + alpha[k + w + 1] > 0) idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); // facing up
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  // unlit, like the painted ground it continues: the colours are the painting's own
  const mat = new THREE.MeshBasicMaterial({ map: a.original, vertexColors: true, alphaHash: true, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'tide line, wet band and sea beyond the frame';
  a.scene.add(mesh);
  return mesh;
}

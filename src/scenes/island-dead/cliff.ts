import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';
import { fbm, smooth, vnoise } from './util';

/**
 * A cliff mass as one closed solid, built along the painter's own sight lines. Every vertex keeps
 * its place in the panel and only its distance is sculpted, so the opening is the painting while
 * from anywhere else the mass has bedded ledges, clefts, rounded shoulders, flanks and a back.
 */
export interface CliffLayer {
  outline: Ring;
  /** distance of this painted face from the painter */
  depth: number;
  /** built stone: left flat, without beds or clefts */
  dressed?: boolean;
}

export interface CliffSpec {
  layers: CliffLayer[];
  /** how far the mass reaches behind its faces, metres */
  reach: number;
  /** radius over which faces turn away toward the silhouette, metres */
  round: number;
  seed: number;
}

export function cliffGeometry(a: AtelierContext, spec: CliffSpec, sample: (u: number, v: number) => THREE.Color): THREE.BufferGeometry {
  const du = 0.0032;
  const dv = 0.0054;
  const all = spec.layers.flatMap((l) => l.outline);
  const u0 = Math.min(...all.map((p) => p[0])) - du * 1.5;
  const v0 = Math.min(...all.map((p) => p[1])) - dv * 1.5;
  const nu = Math.ceil((Math.max(...all.map((p) => p[0])) - u0) / du) + 3;
  const nv = Math.ceil((Math.max(...all.map((p) => p[1])) - v0) / dv) + 3;
  const vLow = Math.max(...all.map((p) => p[1]));
  const N = nu * nv;
  const U = new Float32Array(N);
  const V = new Float32Array(N);
  const inside = new Uint8Array(N);
  const D = new Float32Array(N);
  const flat = new Uint8Array(N);
  const eye = a.eye;

  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const k = j * nu + i;
      const u = (U[k] = u0 + i * du);
      const v = (V[k] = v0 + j * dv);
      let best = Infinity;
      for (const l of spec.layers) {
        if (l.depth < best && inRing(l.outline, u, v)) {
          best = l.depth;
          flat[k] = l.dressed ? 1 : 0;
        }
      }
      if (best < Infinity) {
        inside[k] = 1;
        D[k] = best;
      }
    }
  }

  // rim nodes: those just outside are drawn onto the traced contour itself
  const rim = new Uint8Array(N);
  for (let j = 1; j < nv - 1; j++) {
    for (let i = 1; i < nu - 1; i++) {
      const k = j * nu + i;
      if (inside[k]) continue;
      if (![k - 1, k + 1, k - nu, k + nu, k - nu - 1, k - nu + 1, k + nu - 1, k + nu + 1].some((n) => inside[n])) continue;
      let best = Infinity;
      let bu = U[k];
      let bv = V[k];
      let depth = 0;
      let dressed = 0;
      for (const l of spec.layers) {
        for (let e = 0, f = l.outline.length - 1; e < l.outline.length; f = e++) {
          const [ax, ay] = l.outline[f];
          const [bx, by] = l.outline[e];
          const sx = bx - ax;
          const sy = by - ay;
          const t = Math.min(1, Math.max(0, ((U[k] - ax) * sx + (V[k] - ay) * sy) / (sx * sx + sy * sy || 1)));
          const qu = ax + sx * t;
          const qv = ay + sy * t;
          const d2 = ((qu - U[k]) / du) ** 2 + ((qv - V[k]) / dv) ** 2;
          if (d2 < best) {
            best = d2;
            bu = qu;
            bv = qv;
            depth = l.depth;
            dressed = l.dressed ? 1 : 0;
          }
        }
      }
      U[k] = bu;
      V[k] = bv;
      D[k] = depth;
      flat[k] = dressed;
      rim[k] = 1;
    }
  }
  const used = (k: number) => inside[k] || rim[k];

  // the steps between one painted depth and the next become sloping rock, not loose cards
  for (let pass = 0; pass < 6; pass++) {
    const next = D.slice();
    for (let k = nu; k < N - nu; k++) {
      if (!used(k) || flat[k]) continue;
      let s = D[k] * 2;
      let n = 2;
      for (const o of [k - 1, k + 1, k - nu, k + nu]) {
        if (!used(o)) continue;
        s += D[o];
        n++;
      }
      next[k] = s / n;
    }
    D.set(next);
  }

  // distance in metres from the outer contour (the waterline does not count: the foot stays full)
  const metres = 2 * Math.tan((50 * Math.PI) / 360) * a.size.aspect;
  const far = new Float32Array(N).fill(1e3);
  for (let k = 0; k < N; k++) if (rim[k] && V[k] < vLow - 0.035) far[k] = 0;
  const su = du * metres * 27;
  const sv = (dv * metres * 27) / a.size.aspect;
  const sd = Math.hypot(su, sv);
  const relax = (k: number, o: number, w: number) => {
    if (used(k) && far[o] + w < far[k]) far[k] = far[o] + w;
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let k = nu + 1; k < N - nu - 1; k++) {
      relax(k, k - 1, su);
      relax(k, k - nu, sv);
      relax(k, k - nu - 1, sd);
      relax(k, k - nu + 1, sd);
    }
    for (let k = N - nu - 2; k > nu; k--) {
      relax(k, k + 1, su);
      relax(k, k + nu, sv);
      relax(k, k + nu + 1, sd);
      relax(k, k + nu - 1, sd);
    }
  }

  const s0 = spec.seed * 9.17;
  const front: THREE.Vector3[] = new Array(N);
  const back: THREE.Vector3[] = new Array(N);
  const col: THREE.Color[] = new Array(N);
  for (let k = 0; k < N; k++) {
    if (!used(k)) continue;
    const u = U[k];
    const v = V[k];
    const at = a.pixel(u, v, D[k]);
    const { x, y } = at;
    const t = Math.min(1, far[k] / spec.round);
    const turn = 1 - Math.sqrt(1 - (1 - t) ** 2);
    // beds, each set back by its own amount block by block, and upright clefts between them
    const h = y + 1.1 * fbm(x * 0.2 + s0, y * 0.12, D[k] * 0.1, 3) + 0.06 * x;
    const bed = Math.floor(h / 1.5);
    const block = Math.floor(x * 0.33 + 1.6 * vnoise(bed * 2.7, x * 0.21, s0));
    const set = vnoise(bed * 3.31 + s0, block * 5.77, 0.5);
    const within = h / 1.5 - bed;
    const cleft = smooth(0.62, 0.86, vnoise(x * 0.9 + s0, y * 0.14, 2.5));
    let carve = 2.0 * set * set + 0.7 * within * within + 1.5 * cleft + 0.55 * fbm(x * 1.1, y * 1.1, s0, 3);
    if (flat[k]) carve = 0;
    const rimBack = turn * spec.round * 0.95;
    // never farther than where this sight line meets the lake
    const dir = a.pixel(u, v, D[k] + 1).sub(at);
    const toWater = dir.y < -1e-4 ? D[k] + (0.06 - y) / dir.y : Infinity;
    const zf = Math.min(Math.max(D[k], D[k] + rimBack + carve * smooth(0, 0.6, t)), Math.max(D[k], toWater));
    const depthBack = D[k] + rimBack + spec.reach * Math.sqrt(1 - (1 - Math.min(1, far[k] / (spec.round * 2.2))) ** 2) * (0.75 + 0.5 * vnoise(x * 0.35 + s0, y * 0.5, 7)) + (rim[k] ? 0 : 0.9 * fbm(x * 0.8, y * 1.3, s0 + 4, 3));
    front[k] = a.pixel(u, v, zf);
    back[k] = a.pixel(u, v, Math.max(zf, depthBack));
    const c = sample(u, v);
    c.multiplyScalar(0.72 + 0.5 * vnoise(x * 0.5 + s0, h * 2.2, 1.5));
    c.multiplyScalar(1 - 0.45 * cleft - 0.3 * smooth(0.6, 0.85, vnoise(x * 2.4, y * 0.3, s0)));
    col[k] = c;
  }

  const pos: number[] = [];
  const colour: number[] = [];
  const paint: number[] = [];
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const moss = new THREE.Color('#11140b');
  const c = new THREE.Color();
  const tri = (p: THREE.Vector3[], q: number[], side: THREE.Vector3[][]) => {
    const v = q.map((k, i) => (side[i] ?? p)[k]);
    e1.subVectors(v[1], v[0]);
    e2.subVectors(v[2], v[0]);
    const n = e1.cross(e2);
    if (n.lengthSq() < 1e-10) return;
    n.normalize();
    // the panel is worn only where this facet turns toward the painter
    const facing = n.dot(e2.subVectors(eye, v[0]).normalize()) > 0.06 ? 1 : 0;
    const ledge = n.y > 0.55;
    for (let i = 0; i < 3; i++) {
      pos.push(v[i].x, v[i].y, v[i].z);
      c.copy(col[q[i]]);
      if (ledge) c.lerp(moss, 0.6 * smooth(0.35, 0.7, vnoise(v[i].x * 0.9, v[i].z * 0.9, s0)));
      if (v[i].y < 0.5) c.multiplyScalar(0.55 + v[i].y * 0.9);
      colour.push(c.r, c.g, c.b);
      paint.push(facing);
    }
  };
  const edges = new Map<string, [number, number]>();
  const edge = (p: number, q: number) => {
    const twin = `${q},${p}`;
    if (edges.has(twin)) edges.delete(twin);
    else edges.set(`${p},${q}`, [p, q]);
  };
  for (let j = 0; j < nv - 1; j++) {
    for (let i = 0; i < nu - 1; i++) {
      const k = j * nu + i;
      // image v runs down, so this order faces the painter
      const quad = [k, k + nu, k + nu + 1, k + 1];
      for (const t of [[quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]]) {
        if (!t.every(used) || !t.some((n) => inside[n])) continue;
        tri(front, t, []);
        tri(back, [t[0], t[2], t[1]], []);
        edge(t[0], t[1]);
        edge(t[1], t[2]);
        edge(t[2], t[0]);
      }
    }
  }
  // close front to back all round the contour and under the water
  for (const [p, q] of edges.values()) {
    tri(front, [p, p, q], [front, back, front]);
    tri(front, [q, p, q], [front, back, back]);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setAttribute('aPaint', new THREE.Float32BufferAttribute(paint, 1));
  g.computeVertexNormals();
  return g;
}

export function inRing(ring: Ring, u: number, v: number): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ui, vi] = ring[i];
    const [uj, vj] = ring[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c;
  }
  return c;
}

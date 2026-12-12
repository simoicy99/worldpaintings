import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { insideOutline } from './paint';
import { Field, noise3, surfaceNets, type Meshed, type Prim, type V3 } from './sculpt';

/**
 * A clean rectangle of Degas's paint (source u, v, top-left origin) and the
 * metres one copy covers on a modelled surface; `tint` scales it.
 */
export interface Pigment {
  rect: [number, number, number, number];
  w: number;
  h: number;
  tint?: V3;
  /** surface lumps [amplitude, size] in metres */
  rough?: [number, number];
  /** colours the paint drifts between in soft, brush-sized passages */
  vary?: V3[];
}

export interface FigureSpec {
  name: string;
  prims: Prim[];
  /** pigments by part id */
  pigments: Pigment[];
  /** traced contours (source u, v) where the canvas itself is this figure */
  outline?: Array<Array<[number, number]>>;
  /** nearer painted things the figure stands behind (their contours) */
  behind?: Array<Array<[number, number]>>;
  /** grid cell, metres */
  cell?: number;
  parent?: THREE.Object3D;
  /** erase the outline from the background paint (default true) */
  erase?: boolean;
  /** extra source padding of the outline in image widths */
  grow?: number;
}

interface Built {
  spec: FigureSpec;
  mesh: Meshed;
  group: THREE.Object3D;
}

const meshes = new Map<string, Meshed>();

const LIGHT = new THREE.Vector3(0.5, 0.82, 0.3).normalize();

/**
 * Sculpted figures painted as the painter saw them. Call add() for each, then
 * finish() once: a depth image from the painter's eye settles which surface
 * points he saw. Those carry the canvas exactly; the rest (sides, backs, what a
 * nearer figure hid) carry a sample of the same material's own brushwork laid
 * in world space and shaded by the window light. The two are blended over a
 * soft band where the surface turns from the painter, so there is no seam.
 */
export class Sculptor {
  private readonly built: Built[] = [];
  private material: THREE.MeshBasicMaterial | null = null;

  constructor(readonly a: AtelierContext) {}

  add(spec: FigureSpec): THREE.Group {
    const f = new Field(spec.prims);
    spec.pigments.forEach((p, i) => {
      if (p.rough) f.rough[i] = p.rough;
    });
    // the same figure in the same picture meshes the same: a revisit reuses it
    const key = `${spec.name}|${spec.cell ?? 0.014}|${spec.prims.length}|${spec.prims.map((p) => p.min.join(',')).join(';')}`;
    let mesh = meshes.get(key);
    if (!mesh) {
      mesh = surfaceNets(f, spec.cell ?? 0.014);
      meshes.set(key, mesh);
    }
    const g = new THREE.Group();
    g.name = spec.name;
    (spec.parent ?? this.a.scene).add(g);
    this.built.push({ spec, mesh, group: g });
    if (spec.erase !== false && spec.outline) for (const o of spec.outline) this.a.erase(o, 3);
    return g;
  }

  /** forward distance along the painter's axis */
  private camZ(p: THREE.Vector3, fwd: THREE.Vector3): number {
    return p.clone().sub(this.a.eye).dot(fwd);
  }

  finish(): void {
    const a = this.a;
    const eye = a.eye;
    // the painter's forward axis: through the image centre
    const fwd = a.pixel(0.5, 0.5, 1).sub(eye).normalize();
    const BW = Math.round(a.size.width * 0.5);
    const BH = Math.round(a.size.height * 0.5);
    const zbuf = new Float32Array(BW * BH).fill(Infinity);
    const v = new THREE.Vector3();

    // projected coordinates of every vertex
    const proj = this.built.map(({ mesh }) => {
      const n = mesh.pos.length / 3;
      const uv = new Float32Array(n * 2);
      const z = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        v.set(mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]);
        const q = a.project(v);
        z[i] = q ? this.camZ(v, fwd) : -1;
        uv[i * 2] = q ? q.u : -9;
        uv[i * 2 + 1] = q ? q.v : -9;
      }
      return { uv, z };
    });

    // depth image of all figures from the painter's eye
    for (const { uv, z } of proj) {
      for (let t = 0; t < z.length; t += 3) {
        const za = z[t];
        const zb = z[t + 1];
        const zc = z[t + 2];
        if (za < 0.05 || zb < 0.05 || zc < 0.05) continue;
        const ax = uv[t * 2] * BW;
        const ay = uv[t * 2 + 1] * BH;
        const bx = uv[t * 2 + 2] * BW;
        const by = uv[t * 2 + 3] * BH;
        const cx = uv[t * 2 + 4] * BW;
        const cy = uv[t * 2 + 5] * BH;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        const x1 = Math.min(BW - 1, Math.ceil(Math.max(ax, bx, cx)));
        const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
        const y1 = Math.min(BH - 1, Math.ceil(Math.max(ay, by, cy)));
        if (x0 > x1 || y0 > y1) continue;
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if (Math.abs(area) < 1e-9) continue;
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const px = x + 0.5;
            const py = y + 0.5;
            const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / area;
            const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
            const w2 = 1 - w0 - w1;
            if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) continue;
            const zz = 1 / (w0 / za + w1 / zb + w2 / zc);
            const k = y * BW + x;
            if (zz < zbuf[k]) zbuf[k] = zz;
          }
        }
      }
    }
    const visible = (u: number, vv: number, z: number): boolean => {
      if (u < 0.002 || u > 0.998 || vv < 0.002 || vv > 0.998) return false;
      let best = Infinity;
      const cx = Math.floor(u * BW);
      const cy = Math.floor(vv * BH);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = Math.min(BW - 1, Math.max(0, cx + dx));
          const y = Math.min(BH - 1, Math.max(0, cy + dy));
          best = Math.min(best, zbuf[y * BW + x]);
        }
      }
      return z <= best + 0.03 + 0.008 * z;
    };

    const mat = this.paintMaterial();
    const nrm = new THREE.Vector3();
    const toEye = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const gn = new THREE.Vector3();
    this.built.forEach(({ spec, mesh, group }, bi) => {
      const { uv, z } = proj[bi];
      const n = mesh.pos.length / 3;
      const outUv = new Float32Array(n * 2);
      const patchUv = new Float32Array(n * 2);
      const shade = new Float32Array(n * 3);
      const paint = new Float32Array(n);
      const grow = spec.grow ?? 0.0012;
      const insideOwn = (u: number, vv: number): boolean => {
        if (!spec.outline) return false;
        for (const o of spec.outline) {
          if (insideOutline(o, u, vv)) return true;
          // a little past the traced edge still counts
          for (const [du, dv] of [[grow, 0], [-grow, 0], [0, grow * a.size.aspect], [0, -grow * a.size.aspect]]) if (insideOutline(o, u + du, vv + dv)) return true;
        }
        return false;
      };
      const hidden = (u: number, vv: number): boolean => !!spec.behind?.some((o) => insideOutline(o, u, vv));
      let seed = 0;
      for (let i = 0; i < spec.name.length; i++) seed = (seed * 31 + spec.name.charCodeAt(i)) % 9973;
      const o1 = (seed % 17) / 17;
      const o2 = (seed % 29) / 29;
      for (let t = 0; t < n; t += 3) {
        // pigment plane of the face
        const p = mesh.pos;
        e1.set(p[t * 3 + 3] - p[t * 3], p[t * 3 + 4] - p[t * 3 + 1], p[t * 3 + 5] - p[t * 3 + 2]);
        e2.set(p[t * 3 + 6] - p[t * 3], p[t * 3 + 7] - p[t * 3 + 1], p[t * 3 + 8] - p[t * 3 + 2]);
        gn.crossVectors(e1, e2).normalize();
        const ax = Math.abs(gn.x);
        const ay = Math.abs(gn.y);
        const az = Math.abs(gn.z);
        const plane = ay >= ax && ay >= az ? 0 : ax >= az ? 1 : 2;
        const pig = spec.pigments[mesh.part[t]] ?? spec.pigments[0];
        const st = (k: number): [number, number] => {
          const x = p[(t + k) * 3];
          const y = p[(t + k) * 3 + 1];
          const zz = p[(t + k) * 3 + 2];
          return plane === 0 ? [x / pig.w + o1, zz / pig.h + o2] : plane === 1 ? [zz / pig.w + o1, -y / pig.h + o2] : [x / pig.w + o1, -y / pig.h + o2];
        };
        const q = [st(0), st(1), st(2)];
        const bs = Math.floor((q[0][0] + q[1][0] + q[2][0]) / 3);
        const bt = Math.floor((q[0][1] + q[1][1] + q[2][1]) / 3);
        const [r0, r1, r2, r3] = pig.rect;
        const tint = pig.tint ?? [1, 1, 1];
        for (let k = 0; k < 3; k++) {
          const i = t + k;
          let fs = Math.min(1, Math.max(0, q[k][0] - bs));
          let ft = Math.min(1, Math.max(0, q[k][1] - bt));
          if (bs & 1) fs = 1 - fs;
          if (bt & 1) ft = 1 - ft;
          patchUv[i * 2] = r0 + (r2 - r0) * fs;
          patchUv[i * 2 + 1] = 1 - (r1 + (r3 - r1) * ft);
          nrm.set(mesh.nrm[i * 3], mesh.nrm[i * 3 + 1], mesh.nrm[i * 3 + 2]);
          const d = nrm.dot(LIGHT);
          // half-Lambert from the windows, a little cooler in the turned planes
          const sh = 0.62 + 0.42 * Math.min(1, Math.max(0, 0.5 + 0.5 * d)) + 0.06 * Math.max(0, nrm.y);
          let mod: V3 = [1, 1, 1];
          if (pig.vary && pig.vary.length >= 3) {
            // warm, ochre and cool passages laid as soft strokes (elongated along the body)
            const x = p[i * 3];
            const y = p[i * 3 + 1];
            const zz = p[i * 3 + 2];
            const n1 = noise3(x / 0.05 + 3.1, y / 0.11, zz / 0.05);
            const n2 = noise3(x / 0.08, y / 0.05 + 7.7, zz / 0.08 + 1.3);
            const [c0, c1, c2] = pig.vary;
            const t2 = Math.max(0, n2 * 1.6 - 0.55);
            mod = [0, 1, 2].map((c) => (c0[c] + (c1[c] - c0[c]) * n1) * (1 - t2) + c2[c] * t2) as V3;
          }
          shade.set([sh * tint[0] * mod[0], sh * tint[1] * mod[1], Math.min(1.3, (sh + (1 - sh) * 0.15) * tint[2] * mod[2])], i * 3);
          // the canvas where the painter saw this point of this figure
          const u = uv[i * 2];
          const vv = uv[i * 2 + 1];
          outUv[i * 2] = Math.min(0.999, Math.max(0.001, u));
          outUv[i * 2 + 1] = 1 - Math.min(0.999, Math.max(0.001, vv));
          let w = 0;
          if (z[i] > 0.05 && u > 0.001 && u < 0.999 && vv > 0.001 && vv < 0.999) {
            toEye.set(eye.x - p[i * 3], eye.y - p[i * 3 + 1], eye.z - p[i * 3 + 2]).normalize();
            const facing = nrm.dot(toEye);
            if (facing > 0 && insideOwn(u, vv) && !hidden(u, vv) && visible(u, vv, z[i])) {
              const s = Math.min(1, Math.max(0, (facing - 0.05) / 0.3));
              w = s * s * (3 - 2 * s);
            }
          }
          paint[i] = w;
        }
      }
      const local = new Float32Array(mesh.pos.length);
      const inv = new THREE.Matrix4();
      group.updateWorldMatrix(true, false);
      inv.copy(group.matrixWorld).invert();
      for (let i = 0; i < n; i++) {
        v.set(mesh.pos[i * 3], mesh.pos[i * 3 + 1], mesh.pos[i * 3 + 2]).applyMatrix4(inv);
        local.set([v.x, v.y, v.z], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(local, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(mesh.nrm, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(outUv, 2));
      g.setAttribute('uvB', new THREE.BufferAttribute(patchUv, 2));
      g.setAttribute('shadeB', new THREE.BufferAttribute(shade, 3));
      g.setAttribute('paint', new THREE.BufferAttribute(paint, 1));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.name = `${spec.name}:body`;
      m.castShadow = true;
      m.receiveShadow = false;
      group.add(m);
    });
    this.built.length = 0;
  }

  /** Unlit: the canvas, blended per vertex with a shaded sample of the figure's own pigment. */
  private paintMaterial(): THREE.MeshBasicMaterial {
    if (this.material) return this.material;
    const m = new THREE.MeshBasicMaterial({ map: this.a.original, side: THREE.FrontSide, toneMapped: false });
    const eye = this.a.eye.clone();
    m.name = 'dance-class:figure-paint';
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uEye = { value: eye };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 uvB;\nattribute vec3 shadeB;\nattribute float paint;\nvarying vec2 vUvB;\nvarying vec3 vShadeB;\nvarying float vPaint;\nvarying vec3 vW;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvUvB = uvB;\nvShadeB = shadeB;\nvPaint = paint;\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uEye;\nvarying vec2 vUvB;\nvarying vec3 vShadeB;\nvarying float vPaint;\nvarying vec3 vW;')
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec4 sA = texture2D( map, vMapUv );
            vec4 sB = texture2D( map, vUvB );
            // the canvas holds only near the painter's own line of sight; walked round, the figure
            // wears its own paint rather than a picture stretched over a form seen from elsewhere
            float off = 1.0 - dot( normalize( uEye - vW ), normalize( cameraPosition - vW ) );
            // and only at about the painter's distance: brought much nearer, his few strokes for a
            // distant figure would be a flat picture of it
            float near = length( cameraPosition - vW ) / max( 1e-3, length( uEye - vW ) );
            float w = vPaint * ( 1.0 - smoothstep( 0.012, 0.075, off ) ) * smoothstep( 0.38, 0.62, near );
            diffuseColor.rgb *= mix( sB.rgb * vShadeB, sA.rgb, w );
          #endif`,
        );
    };
    m.customProgramCacheKey = () => 'dance-class-figure-paint';
    this.material = m;
    return m;
  }
}

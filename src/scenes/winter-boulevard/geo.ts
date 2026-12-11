import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';

export type V3 = [number, number, number];
export type Ring = [number, number][];

const UP = new THREE.Vector3(0, 1, 0);

/** Same sequence on every visit. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Collects many small modelled parts and merges them into one mesh per colour.
 * Colour keys may end in `@0.3` (opacity) or `!` (self-lit).
 */
export class Batch {
  private readonly parts = new Map<string, THREE.BufferGeometry[]>();

  push(color: string, geo: THREE.BufferGeometry): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const list = this.parts.get(color);
    if (list) list.push(g);
    else this.parts.set(color, [g]);
  }

  /** Box centred at c; rotY turns its local +X toward (cos, 0, -sin). */
  box(color: string, c: V3, s: V3, rotY = 0): void {
    const g = new THREE.BoxGeometry(s[0], s[1], s[2]);
    if (rotY) g.rotateY(rotY);
    g.translate(c[0], c[1], c[2]);
    this.push(color, g);
  }

  /**
   * Box whose top face is drawn in by `front` on local +Z and `back` on local -Z
   * (a mansard, a hipped dormer, a sloping awning), and by `ends` on both X ends.
   */
  wedge(color: string, c: V3, s: V3, rotY: number, front: number, back = front, ends = 0): void {
    const g = new THREE.BoxGeometry(s[0], s[1], s[2]).toNonIndexed();
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) <= 0) continue;
      p.setZ(i, p.getZ(i) > 0 ? p.getZ(i) - front : p.getZ(i) + back);
      p.setX(i, p.getX(i) > 0 ? p.getX(i) - ends : p.getX(i) + ends);
    }
    g.computeVertexNormals();
    if (rotY) g.rotateY(rotY);
    g.translate(c[0], c[1], c[2]);
    this.push(color, g);
  }

  /** Tapered round bar from a to b. */
  rod(color: string, a: V3, b: V3, r0: number, r1 = r0, radial = 6): void {
    const va = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(va);
    const len = dir.length();
    if (len < 1e-4) return;
    const g = new THREE.CylinderGeometry(Math.max(0.002, r1), Math.max(0.002, r0), len, radial, 1, false);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.divideScalar(len)));
    g.translate(va.x, va.y, va.z);
    this.push(color, g);
  }

  ball(color: string, c: V3, r: V3 | number, rotY = 0): void {
    const g = new THREE.SphereGeometry(1, 12, 8);
    if (typeof r === 'number') g.scale(r, r, r);
    else g.scale(r[0], r[1], r[2]);
    if (rotY) g.rotateY(rotY);
    g.translate(c[0], c[1], c[2]);
    this.push(color, g);
  }

  /** Turned profile of [radius, height] pairs standing at `at`. */
  lathe(color: string, profile: [number, number][], at: V3, segs = 12): void {
    const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y)), segs);
    g.translate(at[0], at[1], at[2]);
    this.push(color, g);
  }

  /** Ring of radius R and section r whose axis is `axis`. */
  torus(color: string, c: V3, R: number, r: number, axis: V3 = [0, 0, 1], arc = Math.PI * 2, turn = 0): void {
    const g = new THREE.TorusGeometry(R, r, 5, Math.max(8, Math.round(18 * (arc / (Math.PI * 2)))), arc);
    if (turn) g.rotateZ(turn);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...axis).normalize()));
    g.translate(c[0], c[1], c[2]);
    this.push(color, g);
  }

  flush(a: AtelierContext, name: string, parent: THREE.Object3D, shadows = true): THREE.Group {
    const group = new THREE.Group();
    group.name = name;
    for (const [key, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const lit = key.endsWith('!');
      const [hex, alpha] = (lit ? key.slice(0, -1) : key).split('@');
      const mat = a.material(hex);
      if (alpha) {
        mat.transparent = true;
        mat.opacity = Number(alpha);
        mat.depthWrite = false;
        mat.roughness = 0.25;
      }
      if (lit) {
        mat.emissive = new THREE.Color(hex);
        mat.emissiveIntensity = 0.9;
      }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `${name}:${key}`;
      mesh.castShadow = shadows && !alpha;
      mesh.receiveShadow = !alpha;
      group.add(mesh);
    }
    this.parts.clear();
    parent.add(group);
    return group;
  }
}

/**
 * Registers a traced outline with the kit (cleaned from the distant paint and ranked for
 * occlusion) and returns its painter-projected material for hand-built geometry.
 * The material is this object's own instance; `keepAll` only changes its own rank uniform.
 */
export function paintOf(a: AtelierContext, name: string, outline: Ring, depth: number, color: string, keepAll = false): THREE.Material {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  const found: THREE.Material[] = [];
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    if (mat) found.push(mat);
  });
  const mat = found[0];
  if (!mat) return a.material(color);
  if (keepAll) {
    // a long wall keeps all of its paint: nearer objects painted across it stay as painted
    // haze on the stone instead of leaving flat holes when seen from the side
    const patch = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      patch.call(mat, shader, renderer);
      shader.uniforms.uRank = { value: 0 };
    };
  }
  return mat;
}

/** Flat-shaded quads/triangles with a per-face "carries the original" flag. */
export class PaintMesh {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly paint: number[] = [];

  /** Triangle wound so that it faces `toward`. */
  tri(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, toward: THREE.Vector3, painted: boolean): void {
    const n = new THREE.Vector3().subVectors(p1, p0).cross(new THREE.Vector3().subVectors(p2, p0));
    if (n.lengthSq() < 1e-10) return;
    n.normalize();
    const flip = n.dot(new THREE.Vector3().subVectors(toward, p0)) < 0;
    if (flip) n.negate();
    for (const p of flip ? [p0, p2, p1] : [p0, p1, p2]) {
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.paint.push(painted ? 1 : 0);
    }
  }

  quad(p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, toward: THREE.Vector3, painted: boolean): void {
    this.tri(p0, p1, p2, toward, painted);
    this.tri(p0, p2, p3, toward, painted);
  }

  mesh(name: string, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPaint', new THREE.Float32BufferAttribute(this.paint, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
}

/** Linear interpolation through sorted [x, y] knots. */
export function lerpKnots(knots: [number, number][], x: number): number {
  const k = knots.slice().sort((p, q) => p[0] - q[0]);
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][0]) {
      const t = (x - k[i - 1][0]) / Math.max(1e-9, k[i][0] - k[i - 1][0]);
      return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * t;
    }
  }
  return k[k.length - 1][1];
}

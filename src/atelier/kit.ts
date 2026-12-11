import * as THREE from 'three';
import { kitMaterial, type ShaderShared } from './shaders';

export type Vec3 = [number, number, number];

const Y_UP = new THREE.Vector3(0, 1, 0);

/**
 * Shared primitives: one unit geometry per primitive type and one material per
 * colour, so a world of hundreds of authored parts stays at a handful of
 * programs and buffers. Everything casts and receives shadows.
 */
export class Kit {
  readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  readonly unitSphere = new THREE.SphereGeometry(1, 28, 18);
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();
  private readonly limbGeos = new Map<string, THREE.CylinderGeometry>();
  readonly owned = new Set<THREE.Material | THREE.BufferGeometry>();

  constructor(readonly shared: ShaderShared) {
    this.owned.add(this.unitBox).add(this.unitSphere);
  }

  /** A fresh material (safe to modify) sharing the kit program. */
  material(color: string, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
    const m = kitMaterial(this.shared, { color: new THREE.Color(color), ...extra });
    this.owned.add(m);
    return m;
  }

  /** Shared material for kit-made parts of one colour. */
  shared_(color: string, key = ''): THREE.MeshStandardMaterial {
    const k = color + key;
    let m = this.mats.get(k);
    if (!m) {
      m = key === 'vc'
        ? kitMaterial(this.shared, { color: 0xffffff, vertexColors: true }, 0.3)
        : key === 'needle'
          // needle sprays: matte, double-sided (undersides shade dark), fine strong grain reads as needles up close
          ? kitMaterial(this.shared, { color: 0xffffff, vertexColors: true, roughness: 1, side: THREE.DoubleSide }, 0.7, 7.5)
        : key === 'vc2'
          ? kitMaterial(this.shared, { color: 0xffffff, vertexColors: true, side: THREE.DoubleSide }, 0.3)
          : kitMaterial(this.shared, { color: new THREE.Color(color) });
      this.mats.set(k, m);
      this.owned.add(m);
    }
    return m;
  }

  private mesh(name: string, geo: THREE.BufferGeometry, color: string, parent: THREE.Object3D): THREE.Mesh {
    const m = new THREE.Mesh(geo, this.shared_(color));
    m.name = name;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  box(name: string, center: Vec3, size: Vec3, color: string, parent: THREE.Object3D): THREE.Mesh {
    const m = this.mesh(name, this.unitBox, color, parent);
    m.position.set(...center);
    m.scale.set(Math.max(1e-4, size[0]), Math.max(1e-4, size[1]), Math.max(1e-4, size[2]));
    return m;
  }

  ellipsoid(name: string, center: Vec3, radii: Vec3, color: string, parent: THREE.Object3D): THREE.Mesh {
    const m = this.mesh(name, this.unitSphere, color, parent);
    m.position.set(...center);
    m.scale.set(Math.max(1e-4, radii[0]), Math.max(1e-4, radii[1]), Math.max(1e-4, radii[2]));
    return m;
  }

  /** Tapered round limb from start to end; one cached unit-length geometry per taper ratio. */
  limb(name: string, start: Vec3, end: Vec3, rStart: number, rEnd: number, color: string, parent: THREE.Object3D): THREE.Mesh {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const dir = b.clone().sub(a);
    const len = Math.max(1e-4, dir.length());
    const r0 = Math.max(1e-4, rStart);
    const ratio = Math.round((Math.max(0, rEnd) / r0) * 20) / 20;
    const key = ratio.toFixed(2);
    let geo = this.limbGeos.get(key);
    if (!geo) {
      geo = new THREE.CylinderGeometry(ratio, 1, 1, 12, 3);
      geo.translate(0, 0.5, 0);
      this.limbGeos.set(key, geo);
      this.owned.add(geo);
    }
    const m = this.mesh(name, geo, color, parent);
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(Y_UP, dir.divideScalar(len));
    m.scale.set(r0, len, r0);
    return m;
  }

  dispose(): void {
    for (const o of this.owned) o.dispose();
    this.owned.clear();
    this.mats.clear();
    this.limbGeos.clear();
  }
}

/** Appends a tapered cylinder (start to end) into geometry buffers; used to merge whole trees. */
export function pushLimb(
  out: THREE.BufferGeometry[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  r0: number,
  r1: number,
  radial = 7,
): void {
  const dir = b.clone().sub(a);
  const len = dir.length();
  if (len < 1e-4) return;
  const g = new THREE.CylinderGeometry(Math.max(0.002, r1), Math.max(0.003, r0), len, radial, 1, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y_UP, dir.divideScalar(len)));
  g.translate(a.x, a.y, a.z);
  out.push(g);
}

/** Deterministic PRNG seeded from a string. */
export function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let s = h >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

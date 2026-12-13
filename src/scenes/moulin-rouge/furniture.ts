import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { hash, lathe } from './paint';

export const BENTWOOD = '#6e4515';
export const BENTWOOD_LIT = '#8f5d1d';
export const CANE = '#8c6a33';
export const MARBLE = '#cfc6b2';
export const IRON = '#1f1a16';
export const BRASS = '#a7843a';
const FOIL = '#b89a46';

/** Tube along a smooth 3D curve, in the parent's local frame. */
export function tube(name: string, pts: THREE.Vector3[], r: number, mat: THREE.Material, parent: THREE.Object3D, closed = false): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
  const geo = new THREE.TubeGeometry(curve, Math.max(12, pts.length * 10), r, 8, closed);
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * A Thonet-style bentwood café chair: the back is one bow that runs down into
 * the back legs with an inner loop, a round caned seat on a bent rim, splayed
 * front legs and a leg ring. Local frame: seat centre at the origin's floor
 * point, the back toward +z. `yaw` turns it (radians, about +y).
 */
export function bentwood(a: AtelierContext, name: string, x: number, z: number, yaw: number, parent?: THREE.Object3D, wood = BENTWOOD): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, a.ground(x, z), z);
  g.rotation.y = yaw;
  (parent ?? a.scene).add(g);
  const mat = a.material(wood);
  mat.roughness = 0.45;
  const V = (px: number, py: number, pz: number) => new THREE.Vector3(px, py, pz);
  const R = 0.205;
  // seat rim and caned seat
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.016, 8, 36), mat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.455;
  rim.castShadow = true;
  g.add(rim);
  a.ellipsoid(`${name}:cane`, [0, 0.462, 0], [R - 0.01, 0.012, R - 0.01], CANE, g);
  // back bow: from the floor behind, up past the seat, over the top and down again
  const bz = 0.17;
  const bow = [V(-0.17, 0.0, bz + 0.09), V(-0.165, 0.45, bz), V(-0.15, 0.72, bz + 0.05), V(-0.1, 0.88, bz + 0.08), V(0, 0.92, bz + 0.085), V(0.1, 0.88, bz + 0.08), V(0.15, 0.72, bz + 0.05), V(0.165, 0.45, bz), V(0.17, 0.0, bz + 0.09)];
  tube(`${name}:bow`, bow, 0.016, mat, g);
  const loop = [V(-0.08, 0.47, bz - 0.01), V(-0.11, 0.62, bz + 0.03), V(-0.07, 0.78, bz + 0.06), V(0, 0.81, bz + 0.065), V(0.07, 0.78, bz + 0.06), V(0.11, 0.62, bz + 0.03), V(0.08, 0.47, bz - 0.01)];
  tube(`${name}:loop`, loop, 0.012, mat, g);
  // front legs, splayed
  for (const sx of [-1, 1]) {
    a.limb(`${name}:leg`, [sx * 0.13, 0.45, -0.13], [sx * 0.17, 0, -0.18], 0.017, 0.013, wood, g);
    // brass shoe capping each splayed foot, sitting on the floor
    a.ellipsoid(`${name}:shoe`, [sx * 0.17, 0.014, -0.18], [0.02, 0.014, 0.02], BRASS, g);
  }
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.009, 6, 30), mat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.2;
  g.add(ring);
  return g;
}

/** Round marble café table on a cast-iron pedestal with three curled feet. */
export function cafeTable(a: AtelierContext, name: string, x: number, z: number, r = 0.3, parent?: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, a.ground(x, z), z);
  (parent ?? a.scene).add(g);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.03, 36), a.material(MARBLE));
  top.position.y = 0.72;
  top.castShadow = top.receiveShadow = true;
  g.add(top);
  // rolled rim: the marble turned over a half-round bead at the edge
  const roll = new THREE.Mesh(new THREE.TorusGeometry(r - 0.004, 0.017, 8, 40), a.material(MARBLE));
  roll.rotation.x = Math.PI / 2;
  roll.position.y = 0.72;
  roll.castShadow = roll.receiveShadow = true;
  g.add(roll);
  // grey veins laid just over the marble top, kept inside the disc
  const vein = a.material('#8d8775');
  const P = (u: number, w: number) => new THREE.Vector3(u * r, 0.7365, w * r);
  tube(`${name}:vein`, [P(-0.85, -0.25), P(-0.4, -0.05), P(0, 0.15), P(0.45, 0.05), P(0.8, 0.3)], 0.0028, vein, g);
  tube(`${name}:vein`, [P(-0.2, -0.85), P(0, -0.5), P(0.12, -0.2), P(0.05, 0.1)], 0.0018, vein, g);
  tube(`${name}:vein`, [P(0.45, 0.05), P(0.6, -0.2), P(0.75, -0.45)], 0.0018, vein, g);
  a.limb(`${name}:pedestal`, [0, 0.06, 0], [0, 0.7, 0], 0.035, 0.022, IRON, g);
  a.ellipsoid(`${name}:knop`, [0, 0.36, 0], [0.045, 0.06, 0.045], IRON, g);
  for (let k = 0; k < 3; k++) {
    const t = (k / 3) * Math.PI * 2 + 0.4;
    a.limb(`${name}:foot`, [0, 0.08, 0], [Math.cos(t) * 0.24, 0.015, Math.sin(t) * 0.24], 0.026, 0.014, IRON, g);
    a.ellipsoid(`${name}:toe`, [Math.cos(t) * 0.25, 0.022, Math.sin(t) * 0.25], [0.025, 0.02, 0.025], IRON, g);
  }
  a.block(x, z, r);
  return g;
}

const GLASS_MAT = new WeakMap<AtelierContext, THREE.MeshStandardMaterial>();
export function glassMaterial(a: AtelierContext): THREE.MeshStandardMaterial {
  let m = GLASS_MAT.get(a);
  if (!m) {
    m = a.material('#b9cdbd');
    m.transparent = true;
    m.opacity = 0.42;
    m.roughness = 0.08;
    m.metalness = 0.1;
    m.depthWrite = false;
    m.side = THREE.DoubleSide;
    GLASS_MAT.set(a, m);
  }
  return m;
}

/** A bottle (wine, absinthe, bitters...) standing at a local point. */
export function bottle(a: AtelierContext, name: string, at: THREE.Vector3, h: number, color: string, parent: THREE.Object3D, seed = 0): void {
  const r = h * (0.16 + 0.04 * hash(seed, 1));
  const prof: Array<[number, number]> = [
    [0.0, 0],
    [r, 0.004],
    [r, h * 0.62],
    [r * 0.7, h * 0.72],
    [r * 0.32, h * 0.8],
    [r * 0.3, h * 0.96],
    [r * 0.38, h],
    [0.0, h],
  ];
  const m = new THREE.Mesh(lathe(prof, at, 16), a.material(color));
  m.name = name;
  (m.material as THREE.MeshStandardMaterial).roughness = 0.15;
  m.castShadow = true;
  parent.add(m);
  // paper label
  const label = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.01, r * 1.01, h * 0.22, 16, 1, true), a.material(hash(seed, 5) > 0.5 ? '#d9c9a0' : '#b8473a'));
  label.position.set(at.x, at.y + h * 0.36, at.z);
  parent.add(label);
  // tin-foil capsule over the neck, turned over at the lip
  const foil: Array<[number, number]> = [[r * 0.3, h * 0.8], [r * 0.41, h * 0.83], [r * 0.42, h * 0.93], [r * 0.46, h * 0.955], [r * 0.4, h * 0.97], [0, h * 0.97]];
  const cap = new THREE.Mesh(lathe(foil, at, 16), a.material(FOIL));
  cap.name = `${name}:foil`;
  cap.castShadow = true;
  parent.add(cap);
}

/** Small stemmed glass or tumbler. */
export function smallGlass(a: AtelierContext, at: THREE.Vector3, parent: THREE.Object3D, stem = true): void {
  const prof: Array<[number, number]> = stem
    ? [[0, 0], [0.026, 0], [0.031, 0.004], [0.031, 0.009], [0.024, 0.012], [0.004, 0.02], [0.004, 0.07], [0.03, 0.1], [0.034, 0.15]]
    : [[0, 0], [0.032, 0.002], [0.036, 0.1]];
  const m = new THREE.Mesh(lathe(prof, at, 16), glassMaterial(a));
  m.name = 'glass';
  parent.add(m);
}

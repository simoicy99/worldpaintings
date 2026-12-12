import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

type V3 = [number, number, number];

export const SKIN = '#b8946a';
export const TIGHTS = '#c4a088';
export const SHOE = '#cf8d7b';
export const TULLE = '#b1b0a0';
export const BODICE = '#c2bfac';

/** Bell-shaped practice tutu: a lathe with a ruffled hem and a closed underside. */
export function bell(
  a: AtelierContext,
  name: string,
  parent: THREE.Object3D,
  waist: V3,
  rTop: number,
  rHem: number,
  drop: number,
  color = TULLE,
  seed = 0,
): THREE.Mesh {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.001, 0.012)];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    pts.push(new THREE.Vector2(rTop + (rHem - rTop) * Math.pow(f, 0.62), -drop * (0.12 * f + 0.88 * f * f)));
  }
  pts.push(new THREE.Vector2(rHem * 0.8, -drop * 0.94), new THREE.Vector2(rHem * 0.42, -drop * 0.72), new THREE.Vector2(0.001, -drop * 0.62));
  const g = new THREE.LatheGeometry(pts, 26);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r < rTop * 1.05) continue;
    const ang = Math.atan2(z, x);
    const k = (r - rTop) / Math.max(1e-3, rHem - rTop);
    const w = 1 + 0.07 * k * Math.sin(ang * 9 + seed) + 0.04 * k * Math.sin(ang * 17 + seed * 2.3);
    p.setXYZ(i, x * w, p.getY(i) + 0.03 * k * Math.sin(ang * 5 + seed * 1.7), z * w);
  }
  g.computeVertexNormals();
  const m = a.material(color);
  m.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  mesh.position.set(...waist);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** Thigh, shin and satin shoe from a hip point to a foot on the floor. */
export function leg(a: AtelierContext, name: string, parent: THREE.Object3D, hip: V3, foot: V3, knee?: V3, toe: V3 = [0, 0, 0.09]): void {
  const k: V3 = knee ?? [(hip[0] + foot[0]) / 2, (hip[1] + foot[1]) / 2 + 0.02, (hip[2] + foot[2]) / 2];
  const ankle: V3 = [foot[0], foot[1] + 0.07, foot[2]];
  a.limb(`${name}:thigh`, hip, k, 0.068, 0.05, TIGHTS, parent);
  a.ellipsoid(`${name}:knee`, k, [0.05, 0.05, 0.05], TIGHTS, parent);
  a.limb(`${name}:shin`, k, ankle, 0.048, 0.03, TIGHTS, parent);
  a.limb(`${name}:shoe`, ankle, [foot[0] + toe[0], foot[1] + 0.025 + toe[1], foot[2] + toe[2]], 0.036, 0.024, SHOE, parent);
}

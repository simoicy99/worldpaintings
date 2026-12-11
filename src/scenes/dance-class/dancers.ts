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

export interface PupilLook {
  hair: string;
  sash: string;
  seed: number;
}

interface Joints {
  hip: V3;
  waist: V3;
  chest: V3;
  head: V3;
  knees: [V3, V3];
  feet: [V3, V3];
  elbows: [V3, V3];
  hands: [V3, V3];
  skirt: [number, number, number]; // rTop, rHem, drop
}

const POSES: Record<'stand' | 'barre' | 'seated', Joints> = {
  // weight on both feet, hands on the hips
  stand: {
    hip: [0, 0.86, 0],
    waist: [0, 0.99, 0],
    chest: [0, 1.3, 0.01],
    head: [0, 1.5, 0.02],
    knees: [[-0.085, 0.45, 0.01], [0.09, 0.45, 0.02]],
    feet: [[-0.1, 0, 0], [0.12, 0, 0.05]],
    elbows: [[-0.3, 1.1, -0.06], [0.3, 1.1, -0.06]],
    hands: [[-0.15, 0.99, 0.07], [0.15, 0.99, 0.07]],
    skirt: [0.1, 0.34, 0.34],
  },
  // facing the barre: one hand on the rail, the other arm curved overhead, a leg stretched to the side
  barre: {
    hip: [0, 0.86, 0],
    waist: [0.01, 0.99, 0],
    chest: [0.03, 1.3, 0.02],
    head: [0.05, 1.5, 0.03],
    knees: [[-0.08, 0.45, 0.01], [0.27, 0.47, -0.02]],
    feet: [[-0.08, 0, 0], [0.5, 0, -0.04]],
    elbows: [[-0.2, 1.12, 0.2], [0.33, 1.5, 0.03]],
    hands: [[-0.13, 1.07, 0.4], [0.16, 1.79, 0.05]],
    skirt: [0.1, 0.34, 0.32],
  },
  // on the bench, bent forward to tie a ribbon at the ankle
  seated: {
    hip: [0, 0.53, 0],
    waist: [0, 0.63, 0.03],
    chest: [0.02, 0.87, 0.27],
    head: [0.04, 0.95, 0.44],
    knees: [[-0.11, 0.5, 0.4], [0.12, 0.5, 0.42]],
    feet: [[-0.12, 0, 0.42], [0.14, 0, 0.64]],
    elbows: [[-0.17, 0.6, 0.4], [0.2, 0.6, 0.44]],
    hands: [[0.08, 0.17, 0.58], [0.18, 0.14, 0.62]],
    skirt: [0.11, 0.33, 0.2],
  },
};

/**
 * A modelled pupil for the parts of the room Degas did not paint. Local frame:
 * feet on y = 0, facing +z. Jointed limbs, bell tutu, bodice, chignon, sash bow.
 */
export function pupil(a: AtelierContext, name: string, parent: THREE.Object3D, pose: keyof typeof POSES, look: PupilLook): THREE.Group {
  const j = POSES[pose];
  const g = new THREE.Group();
  g.name = name;
  parent.add(g);
  const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const add = (p: V3, q: V3): V3 => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];

  // legs
  for (const i of [0, 1] as const) {
    const side = i === 0 ? -1 : 1;
    const hip = add(j.hip, [side * 0.075, 0, 0]);
    const out = sub(j.feet[i], hip);
    const l = Math.hypot(out[0], out[2]) || 1;
    const toe: V3 = pose === 'seated' ? [0, 0, 0.1] : [(out[0] / l) * 0.06 + side * 0.05, 0, 0.07];
    leg(a, `${name}:leg`, g, hip, j.feet[i], j.knees[i], toe);
  }
  bell(a, `${name}:tutu`, g, j.waist, j.skirt[0], j.skirt[1], j.skirt[2], TULLE, look.seed);
  bell(a, `${name}:tutu-under`, g, add(j.waist, [0, -0.03, 0]), j.skirt[0], j.skirt[1] * 0.86, j.skirt[2] * 1.08, '#9f9f91', look.seed + 3);

  // bodice and shoulders
  a.limb(`${name}:bodice`, add(j.waist, [0, -0.03, 0]), j.chest, 0.105, 0.135, BODICE, g);
  const up = sub(j.chest, j.waist);
  const ul = Math.hypot(...up) || 1;
  const u: V3 = [up[0] / ul, up[1] / ul, up[2] / ul];
  const sh = add(j.chest, [u[0] * 0.02, u[1] * 0.02, u[2] * 0.02]);
  a.ellipsoid(`${name}:shoulders`, sh, [0.175, 0.065, 0.1], SKIN, g);
  a.ellipsoid(`${name}:ruffle`, add(j.chest, [0, -0.03, 0]), [0.185, 0.04, 0.125], '#d2cfbc', g);
  // sash with a bow at the back
  a.limb(`${name}:sash`, add(j.waist, [0, -0.02, 0]), add(j.waist, [u[0] * 0.05, u[1] * 0.05, u[2] * 0.05]), 0.112, 0.114, look.sash, g);
  a.ellipsoid(`${name}:bow`, add(j.waist, [-0.06, 0.02, -0.12]), [0.07, 0.045, 0.03], look.sash, g);
  a.ellipsoid(`${name}:bow`, add(j.waist, [0.06, 0.02, -0.12]), [0.07, 0.045, 0.03], look.sash, g);
  a.limb(`${name}:bow-tail`, add(j.waist, [0, 0, -0.12]), add(j.waist, [0.03, -0.2, -0.2]), 0.022, 0.03, look.sash, g);

  // neck, head, hair
  const neck = add(sh, [u[0] * 0.04, u[1] * 0.04, u[2] * 0.04]);
  a.limb(`${name}:neck`, neck, j.head, 0.04, 0.036, SKIN, g);
  const mid: V3 = [(neck[0] + j.head[0]) / 2, (neck[1] + j.head[1]) / 2, (neck[2] + j.head[2]) / 2];
  a.limb(`${name}:choker`, add(mid, [0, -0.012, 0]), add(mid, [0, 0.012, 0]), 0.042, 0.042, '#15110c', g);
  const hc = add(j.head, [u[0] * 0.09, u[1] * 0.09, u[2] * 0.09 + 0.01]);
  a.ellipsoid(`${name}:head`, hc, [0.082, 0.105, 0.092], SKIN, g);
  a.ellipsoid(`${name}:hair`, add(hc, [0, 0.02, -0.022]), [0.09, 0.1, 0.092], look.hair, g);
  a.ellipsoid(`${name}:chignon`, add(hc, [0, 0.07, -0.09]), [0.055, 0.05, 0.055], look.hair, g);
  a.ellipsoid(`${name}:hair-bow`, add(hc, [0.03, 0.11, -0.05]), [0.035, 0.02, 0.03], look.sash, g);

  // arms
  for (const i of [0, 1] as const) {
    const side = i === 0 ? -1 : 1;
    const s0 = add(sh, [side * 0.16, -0.01, 0]);
    a.limb(`${name}:upper-arm`, s0, j.elbows[i], 0.04, 0.033, SKIN, g);
    a.ellipsoid(`${name}:elbow`, j.elbows[i], [0.033, 0.033, 0.033], SKIN, g);
    a.limb(`${name}:forearm`, j.elbows[i], j.hands[i], 0.032, 0.024, SKIN, g);
    a.ellipsoid(`${name}:hand`, j.hands[i], [0.03, 0.04, 0.03], SKIN, g);
  }
  return g;
}

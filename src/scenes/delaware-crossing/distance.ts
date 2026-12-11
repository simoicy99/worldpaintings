import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { relief } from './paint';
import * as T from './traces';

/**
 * The middle distance: the horse boat coming up on the right (its hull angles toward us, so it is
 * three reliefs at the depths its waterline gives, 33 m at the horses' heads down to 23 m at the
 * frame edge) and the procession of boats under the storm, 88 m out.
 *
 * Both lie far off across the river in the storm haze, so their backs and sides are painted in a
 * pale haze tone (not the near-black that read as hard flat bases when you stepped off the axis),
 * their volumes are kept thin so they stay boat-like rather than lumps seen side-on, and each is
 * seated on the water by a soft, fading wake at its waterline so it reads as sitting in the river
 * rather than floating above it. From the painter's eye the silhouettes are unchanged.
 */

/** Part of a closed ring between two image columns (Sutherland-Hodgman on vertical lines). */
export function clipU(ring: T.Ring, u0: number, u1: number): T.Ring {
  const clip = (pts: T.Ring, u: number, keepAbove: boolean): T.Ring => {
    const out: T.Ring = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const ina = keepAbove ? a[0] >= u : a[0] <= u;
      const inb = keepAbove ? b[0] >= u : b[0] <= u;
      if (ina) out.push(a);
      if (ina !== inb) {
        const t = (u - a[0]) / (b[0] - a[0]);
        out.push([u, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  };
  return clip(clip(ring, u0, true), u1, false);
}

/** A soft radial foam patch, cached, used to seat a distant hull in the water. */
let foamTex: THREE.CanvasTexture | null = null;
function foam(): THREE.CanvasTexture {
  if (foamTex) return foamTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
    // disturbed, foamy water at the waterline, fading to nothing at the rim
    grad.addColorStop(0, 'rgba(190,184,156,0.85)');
    grad.addColorStop(0.45, 'rgba(150,146,122,0.45)');
    grad.addColorStop(1, 'rgba(120,118,98,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.ellipse(32, 32, 30, 20, 0, 0, Math.PI * 2);
    g.fill();
  }
  foamTex = new THREE.CanvasTexture(c);
  foamTex.colorSpace = THREE.SRGBColorSpace;
  return foamTex;
}

/** A fading wake on the water (y = 0) under a distant hull, spanning u0..u1 of its waterline. */
function wake(a: AtelierContext, parent: THREE.Object3D, name: string, u0: number, u1: number, vBottom: number, depth: number, opacity: number): void {
  const cl = a.pixel(u0, vBottom, depth);
  const cr = a.pixel(u1, vBottom, depth);
  const cx = (cl.x + cr.x) / 2;
  const cz = (cl.z + cr.z) / 2;
  const halfW = Math.hypot(cr.x - cl.x, cr.z - cl.z) / 2;
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2); // lie flat on the water, normal up
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ map: foam(), transparent: true, opacity, depthWrite: false, toneMapped: true, fog: true }),
  );
  m.name = name;
  m.renderOrder = 1;
  m.position.set(cx, 0.03, cz);
  // wider than the hull and trailing a little toward the painter
  m.scale.set(halfW * 2.6, 1, Math.max(0.8, halfW * 1.5));
  parent.add(m);
}

export function buildDistance(a: AtelierContext): void {
  const g = a.group('middle distance');
  // overlapping by a hair so no sliver of the erased paint shows between the parts; the own colour
  // is a river-haze tone so the back and sides melt into the distance instead of reading as a base
  const haze = '#8c866e';
  const parts: Array<[string, number, number, number, number]> = [
    ['horse boat: stern and riders', 0.7, 0.842, 33, 1.2],
    ['horse boat: rearing horses', 0.838, 0.932, 27.5, 1.1],
    ['horse boat: bow at the frame edge', 0.928, 1.0, 23, 1.0],
  ];
  for (const [name, u0, u1, depth, thick] of parts) {
    const ring = clipU(T.HORSE_BOAT, u0, u1);
    if (ring.length >= 3) g.add(relief(a, name, ring, depth, thick, haze, 'rounded', 0.5));
  }
  wake(a, g, 'horse boat: wake', 0.73, 0.995, 0.61, 27, 0.4);

  // the procession is far out under the storm, hazier still and thinner
  g.add(relief(a, 'procession of boats under the storm', T.PROCESSION, 88, 1.6, '#9a9179', 'rounded', 0.5));
  wake(a, g, 'procession: wake', 0.63, 0.735, 0.503, 88, 0.22);
}

import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { mesh, paintVariation, Palette, sampleCurve, strokeBand, strokeGeometry, type Camera, type StrokeOptions, type UV } from './forms';
import { walkHeight } from './plan';

/**
 * The artist's bench: the atelier context plus the stroke, blocking and
 * erasing habits every part of this world shares.
 */
export class Studio {
  readonly pal: Palette;
  constructor(
    readonly a: AtelierContext,
    cam: Camera,
  ) {
    this.pal = new Palette(a, cam);
  }

  P(u: number, v: number, d: number): THREE.Vector3 {
    return this.a.pixel(u, v, d);
  }

  /** A painted line lifted to 3D: each traced point on its painter ray at the depth given for it. */
  line(uv: UV[], depth: (s: number, i: number) => number): THREE.Vector3[] {
    const n = Math.max(1, uv.length - 1);
    return uv.map(([u, v], i) => this.a.pixel(u, v, depth(i / n, i)));
  }

  group(name: string, parent?: THREE.Object3D): THREE.Group {
    if (!parent) return this.a.group(name);
    const g = new THREE.Group();
    g.name = name;
    parent.add(g);
    return g;
  }

  /**
   * A solid painted stroke along 3D points; optionally blocks walking where it runs low. `paint` is
   * how much of the projected original its painter-facing side keeps off the painter's eye line
   * (see Palette); 0 for parts the painter cannot see.
   */
  stroke(name: string, pts: THREE.Vector3[], color: string, o: StrokeOptions, parent: THREE.Object3D = this.a.scene, block = true, paint = 0.4): THREE.Mesh {
    const geo = strokeGeometry(pts, { eye: this.a.eye, seed: name, ...o });
    const m = mesh(name, geo, this.pal.get(color, { paint }), parent);
    if (block) this.blockAlong(pts, Math.max(o.r0, o.r1 ?? o.r0), o.closed);
    return m;
  }

  /** Blocks walking under a curve wherever it passes less than `clear` metres above the walking surface. */
  blockAlong(pts: THREE.Vector3[], r: number, closed = false, clear = 2.05): void {
    if (pts.length < 2) return;
    let last: [number, number] | null = null;
    for (const p of sampleCurve(pts, 0.2, closed)) {
      if (p.y - r - walkHeight(p.x, p.z) > clear) {
        last = null;
        continue;
      }
      if (last && Math.hypot(p.x - last[0], p.z - last[1]) < 0.18) continue;
      this.a.block(p.x, p.z, r);
      last = [p.x, p.z];
    }
  }

  /** Removes a painted stroke from the background paint (half width in image units). */
  eraseStroke(uv: UV[], half: number): void {
    this.a.erase(strokeBand(uv, half), 3);
  }

  /** Ellipsoid in the stroke paint (vertex-varied, projected original on its painter side). */
  ellipsoid(name: string, c: THREE.Vector3 | [number, number, number], r: [number, number, number], color: string, parent: THREE.Object3D = this.a.scene, paint = 0.6): THREE.Mesh {
    const geo = paintVariation(new THREE.SphereGeometry(1, 20, 14), name, 0.12, 3);
    const m = mesh(name, geo, this.pal.get(color, { paint }), parent);
    if (Array.isArray(c)) m.position.set(c[0], c[1], c[2]);
    else m.position.copy(c);
    m.scale.set(r[0], r[1], r[2]);
    return m;
  }

  /** Box in the stroke paint. */
  box(name: string, c: [number, number, number], size: [number, number, number], color: string, parent: THREE.Object3D = this.a.scene, paint = 0): THREE.Mesh {
    const geo = paintVariation(new THREE.BoxGeometry(size[0], size[1], size[2], 3, 3, 3), name, 0.16, 1.5);
    const m = mesh(name, geo, this.pal.get(color, { paint }), parent);
    m.position.set(c[0], c[1], c[2]);
    return m;
  }
}

import * as THREE from 'three';

const DEG = Math.PI / 180;

/**
 * The painter's calibrated pinhole camera.
 *
 * World axes: +X right, +Y up, -Z forward; the painter stands at x = z = 0.
 * Image coordinates (u, v) are normalised over the original with the origin at
 * the TOP LEFT. `pitch` is positive looking up, `fov` is the vertical field.
 * "Depth" everywhere in the atelier is forward distance along world -Z from the
 * painter's plane (z = 0), not distance along the ray.
 */
export class Painter {
  readonly eye: THREE.Vector3;
  readonly cosP: number;
  readonly sinP: number;
  readonly tanV: number;
  readonly tanH: number;
  /** horizontal half angle of the frame through its centre row (radians) */
  readonly halfH: number;

  constructor(
    eyeY: number,
    readonly fovDeg: number,
    readonly pitchDeg: number,
    readonly aspect: number,
  ) {
    this.eye = new THREE.Vector3(0, eyeY, 0);
    this.cosP = Math.cos(pitchDeg * DEG);
    this.sinP = Math.sin(pitchDeg * DEG);
    this.tanV = Math.tan((fovDeg * DEG) / 2);
    this.tanH = this.tanV * aspect;
    this.halfH = Math.atan(this.tanH);
  }

  /** World direction (not normalised) of the ray through image point (u, v). */
  ray(u: number, v: number, out = new THREE.Vector3()): THREE.Vector3 {
    const X = (2 * u - 1) * this.tanH;
    const Y = (1 - 2 * v) * this.tanV;
    return out.set(X, Y * this.cosP + this.sinP, Y * this.sinP - this.cosP);
  }

  /** Point on the ray through (u, v) whose forward depth (-z) is `depth` metres. */
  pixel(u: number, v: number, depth: number, out = new THREE.Vector3()): THREE.Vector3 {
    const d = this.ray(u, v, out);
    const fwd = Math.max(1e-4, -d.z);
    return d.multiplyScalar(depth / fwd).add(this.eye);
  }

  /** Scales a point along its painter ray so that its forward depth becomes `depth`. */
  alongRay(p: THREE.Vector3, depth: number, out = new THREE.Vector3()): THREE.Vector3 {
    const fwd = Math.max(1e-4, -p.z);
    return out.copy(p).sub(this.eye).multiplyScalar(depth / fwd).add(this.eye);
  }

  /** Painter-camera coordinates: x right, y up, z forward distance along the optical axis. */
  toCamera(p: THREE.Vector3, out = new THREE.Vector3()): THREE.Vector3 {
    const dx = p.x - this.eye.x;
    const dy = p.y - this.eye.y;
    const dz = p.z - this.eye.z;
    return out.set(dx, dy * this.cosP + dz * this.sinP, dy * this.sinP - dz * this.cosP);
  }

  /** Image point (top-left origin) of a world point, or null when it is behind the painter. */
  project(p: THREE.Vector3): { u: number; v: number } | null {
    const c = this.toCamera(p, TMP);
    if (c.z <= 1e-6) return null;
    return { u: 0.5 + c.x / (c.z * this.tanH) / 2, v: 0.5 - c.y / (c.z * this.tanV) / 2 };
  }

  /**
   * Elevation (radians) of image row `v` at world azimuth `az` (0 = forward,
   * positive to the right). Used to lay the far rim exactly on the painted
   * horizon line; azimuths beyond ±80° reuse the ±80° value.
   */
  rowElevation(v: number, az: number): number {
    const a = Math.max(-80 * DEG, Math.min(80 * DEG, az));
    const Y = (1 - 2 * v) * this.tanV;
    const fz = Y * this.sinP - this.cosP; // world z of the row's ray, negative
    const X = Math.tan(a) * -fz;
    const y = Y * this.cosP + this.sinP;
    return Math.atan2(y, Math.hypot(X, fz));
  }
}

const TMP = new THREE.Vector3();

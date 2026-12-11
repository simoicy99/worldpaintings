import * as THREE from 'three';
import { AMBIENT, CAL, EYE, KEY, LIGHT, toPixel } from './calib';

export type Rect = [number, number, number, number];

/** How a surface is painted. */
export interface Skin {
  /** Canvas pixel rect used as the hand-painted swatch on sides the painter never saw. */
  swatch?: Rect;
  /** Multiplies the swatch (or the tiling kit texture). */
  tint?: [number, number, number];
  /** Maximum weight of the paint projected from the painter's eye (0 = swatch only). */
  proj?: number;
  /** false: projection does not fade with facing (thin two-sided sheets). */
  facing?: boolean;
  /** Extra projection mask in canvas pixels, for parts another object hides from the painter. */
  mask?: (px: number, py: number) => number;
  /** Tiling kit texture: repeats per metre along u and v from world-planar coordinates. */
  world?: [number, number];
  /** Skip the baked window shading. */
  flat?: boolean;
  /** Facing range [n·view at zero weight, at full weight] for the projection fade (default 0.06 → 0.42). */
  face?: [number, number];
  /** Hand-painted light for the swatch: replaces tint × window shade with an rgb multiplier per point. */
  shade?: (p: THREE.Vector3, n: THREE.Vector3) => [number, number, number];
}

export interface SurfaceOpts {
  center?: THREE.Vector3;
  flip?: boolean;
  normal?: THREE.Vector3;
  mirrorU?: boolean;
  st?: (u: number, v: number) => [number, number];
  /** Outward reference direction at a point, for open or concave shells where one centre is not enough. */
  orient?: (p: THREE.Vector3) => THREE.Vector3;
}

const sstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Accumulates parametric surfaces into one geometry with swatch uv, projected uv, shade and weight. */
export class Builder {
  private pos: number[] = [];
  private uv: number[] = [];
  private uv2: number[] = [];
  private col: number[] = [];
  private w: number[] = [];
  private idx: number[] = [];
  matrix = new THREE.Matrix4();

  surface(nu: number, nv: number, fn: (u: number, v: number) => THREE.Vector3, skin: Skin, o: SurfaceOpts = {}): void {
    const base = this.pos.length / 3;
    const e = 1e-3;
    const at = (u: number, v: number): THREE.Vector3 => fn(u, v).applyMatrix4(this.matrix);
    const c = o.center ? o.center.clone().applyMatrix4(this.matrix) : null;
    const fixed = o.normal ? o.normal.clone().transformDirection(this.matrix) : null;
    const tint = skin.tint ?? [1, 1, 1];
    let wind = 0;
    for (let j = 0; j <= nv; j += 1) {
      for (let i = 0; i <= nu; i += 1) {
        const u = i / nu;
        const v = j / nv;
        const p = at(u, v);
        const u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e);
        const raw = at(u1, v).sub(at(u0, v)).cross(at(u, v1).sub(at(u, v0)));
        let n: THREE.Vector3;
        if (fixed) {
          n = fixed.clone();
        } else {
          n = raw.clone();
          if (n.length() < 1e-10) {
            n = c ? p.clone().sub(c) : o.orient ? o.orient(p) : new THREE.Vector3(0, 1, 0);
          } else if (o.flip) n.negate();
          n.normalize();
          if (c && n.dot(p.clone().sub(c)) < 0) n.negate();
          if (o.orient && n.dot(o.orient(p)) < 0) n.negate();
        }
        if (raw.length() > 1e-10) wind += raw.normalize().dot(n);
        this.pos.push(p.x, p.y, p.z);
        // swatch / kit uv
        if (skin.world) {
          const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
          const a = ax > ay && ax > az ? p.z : p.x;
          const b = ay >= ax && ay >= az ? p.z : p.y;
          this.uv.push(a * skin.world[0], b * skin.world[1]);
        } else {
          const r = skin.swatch ?? [0, 0, CAL.W, CAL.H];
          let [s, t] = o.st ? o.st(u, v) : [u, v];
          if (o.mirrorU) s = 1 - Math.abs(2 * s - 1);
          this.uv.push((r[0] + s * (r[2] - r[0])) / CAL.W, 1 - (r[1] + (1 - t) * (r[3] - r[1])) / CAL.H);
        }
        // baked window shade
        const shade = skin.flat ? 1 : AMBIENT + KEY * Math.max(0, n.dot(LIGHT)) + 0.08 * n.y;
        // tints are authored as display-space multipliers; the texture is sampled linear
        const rgb = skin.shade ? skin.shade(p, n) : [tint[0] * shade, tint[1] * shade, tint[2] * shade];
        this.col.push(Math.pow(rgb[0], 2.2), Math.pow(rgb[1], 2.2), Math.pow(rgb[2], 2.2));
        // projection from the painter's eye
        const [px, py] = toPixel(p);
        this.uv2.push(px / CAL.W, 1 - py / CAL.H);
        let w = skin.proj ?? 0;
        if (w > 0) {
          const [f0, f1] = skin.face ?? [0.06, 0.42];
          if (skin.facing !== false) w *= sstep(f0, f1, n.dot(EYE.clone().sub(p).normalize()));
          w *= sstep(34, 62, px) * sstep(1432, 1404, px) * sstep(28, 56, py) * sstep(1612, 1584, py);
          if (skin.mask) w *= skin.mask(px, py);
        }
        this.w.push(w);
      }
    }
    for (let j = 0; j < nv; j += 1) {
      for (let i = 0; i < nu; i += 1) {
        const a = base + j * (nu + 1) + i;
        const b = a + 1;
        const d = a + nu + 1;
        if (wind >= 0) this.idx.push(a, b, d, b, d + 1, d);
        else this.idx.push(a, d, b, b, d, d + 1);
      }
    }
  }

  /** Axis-aligned box in the current matrix frame. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skin: Skin, n = 1): void {
    const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const L = (a: number, b: number, t: number): number => a + (b - a) * t;
    const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    this.surface(n, n, (u, v) => V(L(x0, x1, u), L(y0, y1, v), z1), skin, { center: c });
    this.surface(n, n, (u, v) => V(L(x0, x1, u), L(y0, y1, v), z0), skin, { center: c });
    this.surface(n, n, (u, v) => V(x0, L(y0, y1, v), L(z0, z1, u)), skin, { center: c });
    this.surface(n, n, (u, v) => V(x1, L(y0, y1, v), L(z0, z1, u)), skin, { center: c });
    this.surface(n, n, (u, v) => V(L(x0, x1, u), y1, L(z0, z1, v)), skin, { center: c });
    this.surface(n, n, (u, v) => V(L(x0, x1, u), y0, L(z0, z1, v)), skin, { center: c });
  }

  /**
   * Surface of revolution about a vertical axis.  The profile [radius, y] runs up the
   * outside (and may return down the inside); `axis(y)` gives the axis x/z at each height.
   */
  lathe(
    profile: Array<[number, number]>,
    axis: (y: number) => [number, number],
    skin: Skin,
    o: { squash?: number; seg?: number; sub?: number; wobble?: (u: number, v: number) => number; warp?: (p: THREE.Vector3, lx: number, lz: number) => void } = {},
  ): void {
    const seg = o.seg ?? 28;
    const sub = o.sub ?? 3;
    const m = profile.length - 1;
    this.surface(seg, m * sub, (u, v) => {
      const f = Math.min(m - 1e-6, v * m);
      const k = Math.floor(f);
      const t = f - k;
      let r = profile[k][0] + (profile[k + 1][0] - profile[k][0]) * t;
      const y = profile[k][1] + (profile[k + 1][1] - profile[k][1]) * t;
      if (o.wobble) r *= o.wobble(u, v);
      const a = u * Math.PI * 2;
      const [ax, az] = axis(y);
      const lx = r * Math.sin(a);
      const lz = r * Math.cos(a) * (o.squash ?? 1);
      const p = new THREE.Vector3(ax + lx, y, az + lz);
      if (o.warp) o.warp(p, lx, lz);
      return p;
    }, skin, { flip: false, mirrorU: true });
  }

  /** Tapered limb from a to b. */
  tube(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, skin: Skin, seg = 14, sub = 5): void {
    const d = b.clone().sub(a);
    const t1 = new THREE.Vector3(0, 1, 0).cross(d);
    if (t1.length() < 1e-6) t1.set(1, 0, 0);
    t1.normalize();
    const t2 = d.clone().cross(t1).normalize();
    const mid = a.clone().add(b).multiplyScalar(0.5);
    this.surface(seg, sub, (u, v) => {
      const r = ra + (rb - ra) * v;
      const an = u * Math.PI * 2;
      return a.clone().addScaledVector(d, v).addScaledVector(t1, r * Math.cos(an)).addScaledVector(t2, r * Math.sin(an));
    }, skin, { center: mid, mirrorU: true });
    // the centre test is only valid near the middle; limbs are slender so it holds along the length
  }

  ellipsoid(c: THREE.Vector3, rx: number, ry: number, rz: number, skin: Skin, seg = 16, bump?: (u: number, v: number) => number): void {
    this.surface(seg, Math.max(6, seg >> 1), (u, v) => {
      const a = u * Math.PI * 2;
      const b = (v - 0.5) * Math.PI;
      const k = bump ? bump(u, v) : 1;
      return new THREE.Vector3(c.x + rx * k * Math.cos(b) * Math.sin(a), c.y + ry * k * Math.sin(b), c.z + rz * k * Math.cos(b) * Math.cos(a));
    }, skin, { center: c, mirrorU: true });
  }

  /** Flat sheet a→b along u and a→c along v. */
  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, skin: Skin, nu = 1, nv = 1, bow = 0): void {
    const du = b.clone().sub(a);
    const dv = c.clone().sub(a);
    const n = du.clone().cross(dv).normalize();
    this.surface(nu, nv, (u, v) => a.clone().addScaledVector(du, u).addScaledVector(dv, v).addScaledVector(n, bow * Math.sin(Math.PI * v) * (0.6 + 0.4 * Math.cos(u * 9))), skin, bow ? {} : { normal: n });
  }

  build(material: THREE.Material, name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('uv2', new THREE.Float32BufferAttribute(this.uv2, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('weight', new THREE.Float32BufferAttribute(this.w, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = name;
    return mesh;
  }
}

/**
 * Canvas paint on dimensional surfaces.  Each fragment mixes the swatch (hand-painted
 * side, tinted by the baked window shade) with paint projected from the painter's eye
 * onto the faces the painter saw.  It is a surface texture, never a screen plane.
 */
export function paintMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec2 uv2;
      attribute vec3 color;
      attribute float weight;
      varying vec2 vA;
      varying vec2 vB;
      varying vec3 vC;
      varying float vW;
      void main() {
        vA = uv; vB = uv2; vC = color; vW = weight;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vA;
      varying vec2 vB;
      varying vec3 vC;
      varying float vW;
      void main() {
        vec3 a = texture2D(map, vA).rgb * vC;
        vec3 b = texture2D(map, clamp(vB, 0.02, 0.98)).rgb;
        gl_FragColor = vec4(mix(a, b, vW), 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

/** Tiling kit texture multiplied by baked vertex shade. */
export function kitMaterial(map: THREE.Texture, side: THREE.Side = THREE.FrontSide): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ map, vertexColors: true, side });
}

/** Textured rectangle from three corners (uv 0,0 → a; 1,0 → b; 0,1 → c). */
export function sheet(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, material: THREE.Material, name: string, uv: Rect = [0, 0, 1, 1]): THREE.Mesh {
  const d = b.clone().add(c).sub(a);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([uv[0], uv[1], uv[2], uv[1], uv[0], uv[3], uv[2], uv[3]], 2));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  return mesh;
}

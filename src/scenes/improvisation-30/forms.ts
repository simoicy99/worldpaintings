import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';

/** (u, v, forward depth) */
export type UVD = [number, number, number];
export type UV = [number, number];
export type P2 = [number, number];

/** Deterministic PRNG from a string seed. */
export function rand(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  let s = h >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The painter's camera, as the atelier was given it. */
export interface Camera {
  fov: number;
  pitch: number;
}

/**
 * Painted-stroke materials: one per colour, vertex-coloured so a stroke carries its own light and dark.
 *
 * With `paint` set, the stroke also carries the original through the painter's camera, the way the
 * atelier's reliefs do: seen from the painter's eye its front is exactly the painted stroke, and
 * from elsewhere faces turned toward the painter keep `paint` of that paint. The rest is the
 * stroke's own colour. Strokes that stand where the painting shows them get `paint` 0.4. Hidden
 * extensions and strata get 0, so they never carry another object's paint round to the side.
 */
export class Palette {
  private readonly cache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly uniforms: Record<string, THREE.IUniform>;
  constructor(
    private readonly a: AtelierContext,
    cam: Camera,
  ) {
    const tanV = Math.tan((cam.fov * Math.PI) / 360);
    this.uniforms = {
      uIpOrig: { value: a.original },
      uIpEye: { value: a.eye.clone() },
      uIpPitch: { value: new THREE.Vector2(Math.cos((cam.pitch * Math.PI) / 180), Math.sin((cam.pitch * Math.PI) / 180)) },
      uIpTan: { value: new THREE.Vector2(tanV * a.size.aspect, tanV) },
    };
  }
  get(color: string, opts: { side?: THREE.Side; paint?: number } = {}): THREE.MeshStandardMaterial {
    const key = `${color}:${opts.side === THREE.DoubleSide ? 2 : 1}:${opts.paint ?? 'none'}`;
    let m = this.cache.get(key);
    if (!m) {
      m = this.a.material(color);
      m.vertexColors = true;
      if (opts.side !== undefined) m.side = opts.side;
      if (opts.paint !== undefined) this.paintOver(m, opts.paint);
      this.cache.set(key, m);
    }
    return m;
  }

  private paintOver(m: THREE.MeshStandardMaterial, away: number): void {
    const base = m.onBeforeCompile;
    const uniforms = { ...this.uniforms, uIpAway: { value: away } };
    m.onBeforeCompile = (shader, renderer) => {
      base.call(m, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uIpOrig;
          uniform vec3 uIpEye;
          uniform vec2 uIpPitch;
          uniform vec2 uIpTan;
          uniform float uIpAway;`,
        )
        .replace(
          'diffuseColor.rgb *= atGrain();',
          `diffuseColor.rgb *= atGrain();
          vec3 ipD = vAtW - uIpEye;
          vec3 ipC = vec3(ipD.x, ipD.y * uIpPitch.x + ipD.z * uIpPitch.y, ipD.y * uIpPitch.y - ipD.z * uIpPitch.x);
          vec2 ipUv = vec2(0.5 + ipC.x / (max(ipC.z, 1e-3) * uIpTan.x) * 0.5, 0.5 - ipC.y / (max(ipC.z, 1e-3) * uIpTan.y) * 0.5);
          vec3 ipPaint = texture2D(uIpOrig, vec2(ipUv.x, 1.0 - ipUv.y)).rgb;
          vec3 ipToEye = normalize(uIpEye - vAtW);
          vec3 ipFn = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
          ipFn *= dot(ipFn, vAtN) < 0.0 ? -1.0 : 1.0;
          float ipFace = smoothstep(0.05, 0.25, dot(ipFn, ipToEye));
          float ipOff = smoothstep(0.003, 0.04, 1.0 - dot(normalize(cameraPosition - vAtW), ipToEye));
          float ipIn = step(1e-3, ipC.z) * smoothstep(0.0, 0.01, min(min(ipUv.x, 1.0 - ipUv.x), min(ipUv.y, 1.0 - ipUv.y)));
          float ipFront = ipIn * mix(1.0, ipFace * uIpAway, ipOff);
          diffuseColor.rgb = mix(diffuseColor.rgb, ipPaint, ipFront);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `float ipLit = clamp(dot(outgoingLight, vec3(0.333)) / max(1e-3, dot(ipPaint, vec3(0.333))), 0.35, 1.3);
          outgoingLight = mix(outgoingLight, ipPaint * mix(1.0, ipLit, 0.25), ipFront * 0.9);
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'improvisation-30-paint';
  }
}

export function mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Adds a per-vertex lightness jitter (paint variation) as a colour attribute. */
export function paintVariation(geo: THREE.BufferGeometry, seed: string, amount = 0.14, scale = 1.3): THREE.BufferGeometry {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const r = rand(seed);
  const ph = [r() * 6.28, r() * 6.28, r() * 6.28];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * scale;
    const y = pos.getY(i) * scale;
    const z = pos.getZ(i) * scale;
    const n = Math.sin(x * 2.1 + ph[0] + Math.sin(z * 1.7 + ph[1])) * 0.5 + Math.sin(y * 3.3 + z * 0.9 + ph[2]) * 0.35 + Math.sin(x * 7.1 - y * 5.3) * 0.15;
    const k = 1 - amount * 0.5 + amount * 0.5 * n;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = Math.min(1, k);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export interface StrokeOptions {
  /** radius at the start and the end, metres */
  r0: number;
  r1?: number;
  /** fraction of the length over which each end tapers to a brush point (0: blunt) */
  taper?: number;
  /** thickness toward the painter as a fraction of the width (1: round) */
  flat?: number;
  /** relative radius wobble, like a loaded brush */
  wobble?: number;
  closed?: boolean;
  /** eye the band faces (defaults to the painter's) */
  eye?: THREE.Vector3;
  radial?: number;
  seed?: string;
}

/**
 * A painted stroke made solid: a tapered tube along a smooth curve. Its broad
 * side faces the painter (so from the eye it is the painted band, from the side
 * a rounded bar of paint) and its radius swells and thins along the length.
 */
export function strokeGeometry(points: THREE.Vector3[], o: StrokeOptions): THREE.BufferGeometry {
  const closed = o.closed ?? false;
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const len = curve.getLength();
  const n = Math.max(8, Math.min(220, Math.ceil(len / 0.07)));
  const radial = o.radial ?? 10;
  const flat = o.flat ?? 0.7;
  const taper = o.taper ?? 0.12;
  const wob = o.wobble ?? 0.12;
  const r1 = o.r1 ?? o.r0;
  const eye = o.eye ?? new THREE.Vector3(0, 1.6, 0);
  const rnd = rand(o.seed ?? 'stroke');
  const ph = rnd() * 10;
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  const view = new THREE.Vector3();
  const wide = new THREE.Vector3();
  const deep = new THREE.Vector3();
  const prevWide = new THREE.Vector3();
  const rows = closed ? n : n + 1;
  for (let i = 0; i < rows; i++) {
    const s = i / n;
    curve.getPointAt(s, p);
    curve.getTangentAt(s, t);
    view.copy(p).sub(eye).normalize();
    wide.crossVectors(t, view);
    if (wide.lengthSq() < 1e-6) wide.set(1, 0, 0).cross(t);
    wide.normalize();
    if (i > 0 && wide.dot(prevWide) < 0) wide.negate();
    prevWide.copy(wide);
    deep.crossVectors(wide, t).normalize();
    let r = o.r0 + (r1 - o.r0) * s;
    if (!closed && taper > 0) {
      const e = Math.min(1, s / taper, (1 - s) / taper);
      r *= 0.28 + 0.72 * Math.sqrt(Math.max(0, e));
    }
    r *= 1 + wob * (Math.sin(s * len * 2.3 + ph) * 0.6 + Math.sin(s * len * 5.9 + ph * 2) * 0.4);
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const cw = Math.cos(a);
      const cd = Math.sin(a);
      pos.push(p.x + wide.x * cw * r + deep.x * cd * r * flat, p.y + wide.y * cw * r + deep.y * cd * r * flat, p.z + wide.z * cw * r + deep.z * cd * r * flat);
      const nx = wide.x * cw * flat + deep.x * cd;
      const ny = wide.y * cw * flat + deep.y * cd;
      const nz = wide.z * cw * flat + deep.z * cd;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / nl, ny / nl, nz / nl);
    }
  }
  const ring = (i: number) => (closed ? i % n : i) * radial;
  for (let i = 0; i < n; i++) {
    const a0 = ring(i);
    const b0 = ring(i + 1);
    for (let k = 0; k < radial; k++) {
      const k1 = (k + 1) % radial;
      idx.push(a0 + k, b0 + k, a0 + k1, a0 + k1, b0 + k, b0 + k1);
    }
  }
  if (!closed) {
    // caps
    for (const [i, flip] of [[0, true], [n, false]] as const) {
      curve.getPointAt(i / n, p);
      curve.getTangentAt(i / n, t);
      const c = pos.length / 3;
      pos.push(p.x, p.y, p.z);
      nor.push(flip ? -t.x : t.x, flip ? -t.y : t.y, flip ? -t.z : t.z);
      const base = ring(i);
      for (let k = 0; k < radial; k++) {
        const k1 = (k + 1) % radial;
        if (flip) idx.push(c, base + k1, base + k);
        else idx.push(c, base + k, base + k1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return paintVariation(g, o.seed ?? 'stroke');
}

/** Samples a smooth curve through points every `step` metres. */
export function sampleCurve(points: THREE.Vector3[], step: number, closed = false): THREE.Vector3[] {
  const c = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const n = Math.max(2, Math.ceil(c.getLength() / step));
  return c.getSpacedPoints(n);
}

/** Erase polygon (u, v) around a painted polyline, half width in normalised image units. */
export function strokeBand(line: UV[], half: number): UV[] {
  const left: UV[] = [];
  const right: UV[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    let dx = b[0] - a[0];
    let dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    left.push([line[i][0] - dy * half, line[i][1] + dx * half]);
    right.push([line[i][0] + dy * half, line[i][1] - dx * half]);
  }
  return [...left, ...right.reverse()];
}

/** Point-in-polygon on the ground plan. */
export function inPoly(poly: P2[], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Hand-cut outline: subdivides each edge and nudges the new points in and out. */
export function roughen(poly: P2[], amount: number, seed: string, every = 0.9): P2[] {
  const r = rand(seed);
  const out: P2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[(i + 1) % poly.length];
    const l = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.max(1, Math.round(l / every));
    const nx = -(z1 - z0) / (l || 1);
    const nz = (x1 - x0) / (l || 1);
    for (let k = 0; k < n; k++) {
      const s = k / n;
      const j = k === 0 ? 0 : (r() - 0.5) * 2 * amount;
      out.push([x0 + (x1 - x0) * s + nx * j, z0 + (z1 - z0) * s + nz * j]);
    }
  }
  return out;
}

/**
 * A slab of the ground plan between two heights, laid like a geological
 * stratum: each band a slightly different outline and colour.
 */
export function strataGeometry(poly: P2[], bottom: number, top: number, bevel = 0.04): THREE.BufferGeometry {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const h = Math.max(0.02, top - bottom - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 4 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bottom + bevel, 0);
  g.computeVertexNormals();
  return g;
}

export function stratify(
  a: AtelierContext,
  pal: Palette,
  name: string,
  poly: P2[],
  bottom: number,
  top: number,
  colors: string[],
  parent: THREE.Object3D,
  seed: string,
  band = 0.32,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  parent.add(g);
  const r = rand(seed);
  let y = top;
  let i = 0;
  // from the top down: the top band keeps the exact walking outline
  while (y > bottom + 0.01) {
    const h = Math.min(y - bottom, i === 0 ? 0.12 + band * 0.3 : band * (0.65 + r() * 0.7));
    const outline = i === 0 ? poly : roughen(poly, 0.035 + r() * 0.05, `${seed}:${i}`, 0.7).map(([x, z]) => grow(poly, x, z, (r() - 0.35) * 0.09));
    const geo = paintVariation(strataGeometry(outline, y - h, y, i === 0 ? 0.03 : 0.025), `${seed}:${i}`, 0.18, 1.1);
    mesh(`${name}:band${i}`, geo, pal.get(colors[i % colors.length], { paint: 0 }), g);
    y -= h;
    i++;
  }
  void a;
  return g;
}

function grow(poly: P2[], x: number, z: number, d: number): P2 {
  let cx = 0;
  let cz = 0;
  for (const [px, pz] of poly) {
    cx += px;
    cz += pz;
  }
  cx /= poly.length;
  cz /= poly.length;
  const l = Math.hypot(x - cx, z - cz) || 1;
  return [x + ((x - cx) / l) * d, z + ((z - cz) / l) * d];
}

/** Ray from the painter's eye through (u, v) against an object; falls back to the depth given. */
export function surfacePoint(a: AtelierContext, obj: THREE.Object3D, u: number, v: number, fallback: number): THREE.Vector3 {
  obj.updateMatrixWorld(true);
  const dir = a.pixel(u, v, 1).sub(a.eye).normalize();
  const rc = new THREE.Raycaster(a.eye.clone(), dir, 0.05, 400);
  const hit = rc.intersectObject(obj, true)[0];
  return hit ? hit.point.clone() : a.pixel(u, v, fallback);
}

/** Bent, bevelled silhouette extruded to a soft solid (folded white forms, sails). */
export function silhouetteGeometry(outline: THREE.Vector2[], depth: number, bevel: number, bend = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, steps: 1, curveSegments: 18 });
  g.translate(0, 0, -depth / 2);
  if (bend !== 0) {
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      pos.setZ(i, pos.getZ(i) + bend * x * x + bend * 0.25 * y);
    }
  }
  g.computeVertexNormals();
  return g;
}

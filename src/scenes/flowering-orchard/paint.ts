import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { UV } from './traces';

/** Deterministic PRNG (mulberry32). */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1-D value noise in [0, 1]. */
export function vnoise(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const h = (n: number) => {
    const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const t = f * f * (3 - 2 * f);
  return h(i) * (1 - t) + h(i + 1) * t;
}

export function inPoly(poly: UV[], u: number, v: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ui, vi] = poly[i];
    const [uj, vj] = poly[j];
    if (vi > v !== vj > v && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) inside = !inside;
  }
  return inside;
}

export type RGB = [number, number, number];

/** The original's pixels, read once from the decoded texture image. */
export class Source {
  readonly W: number;
  readonly H: number;
  private readonly d: Uint8ClampedArray;

  constructor(a: AtelierContext) {
    this.W = a.size.width;
    this.H = a.size.height;
    const c = document.createElement('canvas');
    c.width = this.W;
    c.height = this.H;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) throw new Error('flowering-orchard: 2D canvas unavailable');
    g.drawImage(a.original.image as CanvasImageSource, 0, 0, this.W, this.H);
    this.d = g.getImageData(0, 0, this.W, this.H).data;
  }

  /** mean sRGB (0..255) over a (2r+1)² window around (u, v) */
  rgb(u: number, v: number, r = 1): RGB {
    const cx = Math.round(u * this.W);
    const cy = Math.round(v * this.H);
    let R = 0;
    let G = 0;
    let B = 0;
    let n = 0;
    for (let y = cy - r; y <= cy + r; y++) {
      if (y < 0 || y >= this.H) continue;
      for (let x = cx - r; x <= cx + r; x++) {
        if (x < 0 || x >= this.W) continue;
        const i = (y * this.W + x) * 4;
        R += this.d[i];
        G += this.d[i + 1];
        B += this.d[i + 2];
        n++;
      }
    }
    return n ? [R / n, G / n, B / n] : [128, 128, 128];
  }

  color(u: number, v: number, out = new THREE.Color(), r = 1): THREE.Color {
    const [R, G, B] = this.rgb(u, v, r);
    return out.setRGB(R / 255, G / 255, B / 255, THREE.SRGBColorSpace);
  }
}

/** The painted pale warm-grey sky of the orchard (not foliage, not bloom). */
export function skyLike([r, g, b]: RGB): boolean {
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  return hi > 136 && hi < 206 && r >= g - 6 && g >= b - 4 && r - b > 2 && r - b < 54 && Math.abs(r - g) < 20 && hi - lo < 50;
}

/** Maroon bark, navy twig lines and the darkest strokes: modelled as wood, not as leaves. */
export function barkLike([r, g, b]: RGB): boolean {
  const hi = Math.max(r, g, b);
  return (r > g + 12 && r > b - 5 && hi < 132) || (b > r + 5 && hi < 84) || hi < 60;
}

/**
 * A hidden registered relief over `outline`, used only for its material: the original as the
 * painter saw it on every face turned toward him, vertex/instance colour on the rest. The relief
 * also takes its outline out of the distant paint and ranks it by `depth` against nearer objects.
 * `own` is how much of the outline's mean paint is mixed into the side colour (the kit uses 0.6).
 */
export type Side = 'paint' | 'bark' | 'eye' | 'crown';

export function paintOf(a: AtelierContext, name: string, outline: UV[], depth: number, own = 0.3, side: Side = 'paint'): THREE.MeshStandardMaterial {
  const g = a.relief({ name: `${name}:paint`, outline, depth, thickness: 0.02, color: '#ffffff', shape: 'hard', base: false });
  let found: THREE.MeshStandardMaterial | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    m.castShadow = false;
    if (!found) found = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
  });
  if (!found) {
    const m = a.material('#ffffff');
    m.vertexColors = true;
    m.side = THREE.DoubleSide;
    return m;
  }
  const mat: THREE.MeshStandardMaterial = found;
  mat.side = THREE.DoubleSide;
  mat.vertexColors = true;
  const prev = mat.onBeforeCompile;
  const k = own.toFixed(2);
  mat.onBeforeCompile = (shader, renderer) => {
    prev.call(mat, shader, renderer);
    // Limbs, twigs and dabs here are real geometry sorted by the depth buffer, so the pixel they win
    // from the painter's eye is the paint at that pixel even where a nearer outline ranks over it
    // (otherwise the dark side colour dots every bough), and the frame-edge fade is kept to a hair.
    shader.fragmentShader = shader.fragmentShader
      .replace('mix(diffuseColor.rgb, uOwn, 0.6)', `mix(diffuseColor.rgb, uOwn, ${k})`)
      .replace('float atHidden = (atId > 0.5 && atId < uRank - 0.5) ? 1.0 : 0.0;', 'float atHidden = 0.0;')
      .replace('smoothstep(0.0, 0.012, min(min(atUv.x', 'smoothstep(0.0, 0.0015, min(min(atUv.x');
    // wood: away from the painter's line a face keeps the original only where that paint is bark
    // (maroon, red over green), so a tube's flank never carries the grass or bloom painted beside it
    if (side === 'bark') {
      shader.fragmentShader = shader.fragmentShader.replace(
        'mix(1.0, atFace * atObj, atOff)',
        'mix(1.0, atFace * atObj * smoothstep(1.12, 1.3, atPaint.r / max(atPaint.g, 1e-3)), atOff)',
      );
    }
    // crown: a bloom dab or twig lying, from the painter's eye, on the painting's own pale sky is
    // peeled away (the same test that placed the dabs, skyLike, on the projected paint), so inside the
    // frame only the painted strokes stand in the air; the sky between them is the far field's sky,
    // which at the eye is that same painted sky. Without it the dabs on sky pixels make a sky-coloured
    // card that ends on the frame's ruled edges, seen from anywhere but the eye.
    if (side === 'crown') {
      shader.fragmentShader = shader.fragmentShader.replace(
        'diffuseColor.rgb = mix(atSide, atPaint, atFront);',
        `diffuseColor.rgb = mix(atSide, atPaint, atFront);
        #ifdef USE_INSTANCING
        if (atC.z > 1e-3 && min(min(atUv.x, 1.0 - atUv.x), min(atUv.y, 1.0 - atUv.y)) > 0.0) {
          vec3 foS = pow(max(atPaint, vec3(0.0)), vec3(1.0 / 2.2)) * 255.0;
          float foHi = max(foS.r, max(foS.g, foS.b));
          float foLo = min(foS.r, min(foS.g, foS.b));
          if (foHi > 136.0 && foHi < 206.0 && foS.r >= foS.g - 6.0 && foS.g >= foS.b - 4.0 && foS.r - foS.b > 2.0 && foS.r - foS.b < 54.0 && abs(foS.r - foS.g) < 20.0 && foHi - foLo < 50.0) discard;
        }
        #endif`,
      );
    }
    // eye: the original only within half a metre of the painter's eye, then the unlit vertex colour
    if (side === 'eye') {
      shader.fragmentShader = shader.fragmentShader
        .replace('mix(1.0, atFace * atObj, atOff)', '(1.0 - smoothstep(0.03, 0.5, length(cameraPosition - uEye)))')
        .replace('#include <opaque_fragment>', 'outgoingLight = diffuseColor.rgb;\ndiffuseColor.a = mix(diffuseColor.a, 1.0, atFront);\n#include <opaque_fragment>');
    }
  };
  mat.customProgramCacheKey = () => `atelier-relief:fo-solid-${k}-${side}`;
  return mat;
}

/**
 * Painted material for a crown: the relief is registered over a few pixels at `at` only, so its
 * outline takes nothing from the sky; the crown's paint is taken out cell by cell (eraseCells).
 */
export function crownPaint(a: AtelierContext, name: string, at: UV, depth: number, own = 0.1): THREE.MeshStandardMaterial {
  const [u, v] = at;
  return paintOf(a, name, [[u, v], [u + 0.006, v], [u + 0.003, v + 0.006]], depth, own, 'crown');
}

/**
 * Takes a crown's paint out of the distant view where it actually lies: every small cell of the
 * outline holding more than `frac` of leaf, bloom or bark paint is erased; sky-dominated cells stay,
 * so the far sky keeps the painting's own pale paint between the clusters.
 */
export function eraseCells(a: AtelierContext, src: Source, outline: UV[], cell: [number, number] = [0.016, 0.012], frac = 0.14): number {
  let minU = 1;
  let maxU = 0;
  let minV = 1;
  let maxV = 0;
  for (const [u, v] of outline) {
    minU = Math.min(minU, u);
    maxU = Math.max(maxU, u);
    minV = Math.min(minV, v);
    maxV = Math.max(maxV, v);
  }
  let n = 0;
  for (let v0 = minV; v0 < maxV; v0 += cell[1]) {
    for (let u0 = minU; u0 < maxU; u0 += cell[0]) {
      let hit = 0;
      let inside = 0;
      for (let j = 0; j < 5; j++) {
        for (let i = 0; i < 5; i++) {
          const u = u0 + ((i + 0.5) / 5) * cell[0];
          const v = v0 + ((j + 0.5) / 5) * cell[1];
          if (!inPoly(outline, u, v)) continue;
          inside++;
          if (!skyLike(src.rgb(u, v, 1))) hit++;
        }
      }
      if (!inside || hit / 25 < frac) continue;
      a.erase([[u0, v0], [u0 + cell[0], v0], [u0 + cell[0], v0 + cell[1]], [u0, v0 + cell[1]]], 3);
      n++;
    }
  }
  return n;
}

/** A painted material registered over a few pixels of the bottom-left corner: never hidden, erases nothing visible. */
export function freePaint(a: AtelierContext): THREE.MeshStandardMaterial {
  return paintOf(a, 'orchard:free', [[0.001, 0.99], [0.012, 0.99], [0.006, 0.999]], 1.0, 0);
}

/** Flags every vertex as painted-face geometry for relief materials, and gives it a white colour if it has none. */
export function painted(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = geo.getAttribute('position').count;
  geo.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
  if (!geo.getAttribute('color')) geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return geo;
}

const Y = new THREE.Vector3(0, 1, 0);

/** Accumulates tapered, gnarled tubes (limbs, roots, poles) into one geometry. */
export class Mesher {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly idx: number[] = [];

  get count(): number {
    return this.pos.length / 3;
  }

  /**
   * Tube through `pts` with per-point radii; `rough` wobbles the section (bark), `tone` gives the
   * colour at fraction t along the tube. Sections follow the path by projected transport.
   */
  tube(pts: THREE.Vector3[], radii: number[], tone: (t: number, k: number) => THREE.Color, radial = 8, rough = 0.1, seed = 0, cap = true): void {
    const n = pts.length;
    if (n < 2) return;
    const T = pts.map((_, i) => pts[Math.min(n - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]).normalize());
    let N = Math.abs(T[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : Y.clone();
    N.addScaledVector(T[0], -N.dot(T[0])).normalize();
    const base = this.count;
    const B = new THREE.Vector3();
    const dir = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      if (i > 0) {
        const m = N.clone().addScaledVector(T[i], -N.dot(T[i]));
        if (m.lengthSq() > 1e-8) N = m.normalize();
      }
      B.crossVectors(T[i], N).normalize();
      const t = i / (n - 1);
      for (let k = 0; k < radial; k++) {
        const ang = (k / radial) * Math.PI * 2;
        dir.copy(N).multiplyScalar(Math.cos(ang)).addScaledVector(B, Math.sin(ang));
        const wob = 1 + rough * (vnoise(seed * 7.3 + i * 1.9 + k * 0.83) - 0.5) * 2;
        const r = radii[i] * wob;
        const p = pts[i];
        this.pos.push(p.x + dir.x * r, p.y + dir.y * r, p.z + dir.z * r);
        this.nor.push(dir.x, dir.y, dir.z);
        const c = tone(t, k);
        this.col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i + 1 < n; i++) {
      for (let k = 0; k < radial; k++) {
        const a0 = base + i * radial + k;
        const b0 = base + i * radial + ((k + 1) % radial);
        const c0 = a0 + radial;
        const d0 = b0 + radial;
        this.idx.push(a0, b0, c0, b0, d0, c0);
      }
    }
    if (cap) {
      const last = pts[n - 1];
      const tip = last.clone().addScaledVector(T[n - 1], radii[n - 1] * 0.7);
      const ti = this.count;
      this.pos.push(tip.x, tip.y, tip.z);
      this.nor.push(T[n - 1].x, T[n - 1].y, T[n - 1].z);
      const c = tone(1, 0);
      this.col.push(c.r, c.g, c.b);
      const ring = base + (n - 1) * radial;
      for (let k = 0; k < radial; k++) this.idx.push(ring + k, ring + ((k + 1) % radial), ti);
    }
  }

  geometry(paint = true): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    if (paint) painted(g);
    g.computeBoundingSphere();
    return g;
  }
}

/** One instanced stroke of paint: a dab of bloom or leaf, a twig segment, a blade. */
export interface Dab {
  p: THREE.Vector3;
  q: THREE.Quaternion;
  s: THREE.Vector3;
  c: THREE.Color;
}

export function instanced(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, dabs: Dab[], parent: THREE.Object3D, shadow = true): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, dabs.length));
  mesh.name = name;
  const m = new THREE.Matrix4();
  dabs.forEach((d, i) => {
    mesh.setMatrixAt(i, m.compose(d.p, d.q, d.s));
    mesh.setColorAt(i, d.c);
  });
  mesh.count = dabs.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  parent.add(mesh);
  return mesh;
}

/** Unit stroke: a loaded-brush lozenge card, long axis x, facing +z, slightly cupped. */
export function dabGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const P = [-1, 0, 0, -0.35, 0.55, 0.12, 0.4, 0.6, 0.1, 1, 0.05, 0, 0.35, -0.55, 0.12, -0.4, -0.6, 0.1, 0, 0, 0.18];
  const N: number[] = [];
  for (let i = 0; i < P.length; i += 3) {
    const n = new THREE.Vector3(P[i] * 0.45, P[i + 1] * 0.45, 1).normalize();
    N.push(n.x, n.y, n.z);
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setIndex([6, 0, 5, 6, 5, 4, 6, 4, 3, 6, 3, 2, 6, 2, 1, 6, 1, 0]);
  g.computeBoundingSphere();
  return painted(g);
}

/** Unit twig segment from the origin to +Y, tapering to 0.55 of its foot. */
export function twigGeometry(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.55, 1, 1, 6, 1, false);
  g.translate(0, 0.5, 0);
  return painted(g);
}

/** Instance transform of a twig segment from a to b with foot radius r. */
export function segment(a: THREE.Vector3, b: THREE.Vector3, r: number, c: THREE.Color): Dab {
  const d = b.clone().sub(a);
  const len = Math.max(1e-4, d.length());
  return { p: a.clone(), q: new THREE.Quaternion().setFromUnitVectors(Y, d.divideScalar(len)), s: new THREE.Vector3(r, len, r), c };
}

/** Orientation of a stroke facing `eye` from p, tilted and rolled. */
export function facing(p: THREE.Vector3, eye: THREE.Vector3, tiltX: number, tiltY: number, roll: number): THREE.Quaternion {
  const to = eye.clone().sub(p).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), to);
  return q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, tiltY, roll, 'XYZ')));
}

/** Gentle 2-D value noise over the ground plane, [0, 1]. */
export function gnoise(x: number, z: number): number {
  return (vnoise(x * 0.9 + vnoise(z * 0.7) * 3) + vnoise(z * 0.9 + 17.3 + vnoise(x * 0.6) * 3)) / 2;
}

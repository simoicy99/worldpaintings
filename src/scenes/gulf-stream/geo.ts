import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import type { Ring } from './traces';
import type { V3 } from './calib';

/* ------------------------------------------------------------------ materials */

/**
 * Registers a traced outline with the atelier (the object is cleaned out of the distant paint and
 * ranked for occlusion by `depth`) and returns its painter-projected relief material for hand-built
 * geometry. The kit's own thin slab is hidden.
 */
export function paintOf(a: AtelierContext, name: string, outline: Ring, depth: number, color: string): THREE.MeshStandardMaterial {
  const g = a.relief({ name: `${name}:trace`, outline, depth, thickness: 0.02, color, shape: 'hard', base: false });
  let found: THREE.MeshStandardMaterial | null = null;
  g.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.visible = false;
    if (!found) found = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
  });
  return found ?? a.material(color);
}

/**
 * Lit material for things the painter could not see (or saw only as sea): at the painter's own eye it
 * shows the original exactly where it faces him (as every relief front does), anywhere else it is
 * its own lit, grained colour. Nothing is erased from the sea paint behind it.
 */
export function eyeOnly(a: AtelierContext, color: string, eye: THREE.Vector3, pitchDeg: number, tan: [number, number]): THREE.MeshStandardMaterial {
  const m = a.material(color);
  const prev = m.onBeforeCompile;
  const uniforms = {
    uGsOrig: { value: a.original },
    uGsEye: { value: eye.clone() },
    uGsPitch: { value: new THREE.Vector2(Math.cos((pitchDeg * Math.PI) / 180), Math.sin((pitchDeg * Math.PI) / 180)) },
    uGsTan: { value: new THREE.Vector2(tan[0], tan[1]) },
  };
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uGsOrig;
        uniform vec3 uGsEye;
        uniform vec2 uGsPitch;
        uniform vec2 uGsTan;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 gd = vAtW - uGsEye;
          vec3 gc = vec3(gd.x, gd.y * uGsPitch.x + gd.z * uGsPitch.y, gd.y * uGsPitch.y - gd.z * uGsPitch.x);
          if (gc.z > 1e-3) {
            vec2 guv = vec2(0.5 + gc.x / (gc.z * uGsTan.x) * 0.5, 0.5 - gc.y / (gc.z * uGsTan.y) * 0.5);
            float gin = smoothstep(0.0, 0.01, min(min(guv.x, 1.0 - guv.x), min(guv.y, 1.0 - guv.y)));
            vec3 gfn = normalize(cross(dFdx(vAtW), dFdy(vAtW)));
            vec3 gto = normalize(uGsEye - vAtW);
            gfn *= dot(gfn, vAtN) < 0.0 ? -1.0 : 1.0;
            float gface = smoothstep(-0.2, 0.05, dot(gfn, gto));
            float gat = 1.0 - smoothstep(0.003, 0.04, 1.0 - dot(normalize(cameraPosition - vAtW), gto));
            float gk = gin * gat * gface;
            if (gk > 0.0) outgoingLight = mix(outgoingLight, texture2D(uGsOrig, vec2(guv.x, 1.0 - guv.y)).rgb, gk);
          }
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'gulf-stream-eye-only';
  m.fog = false;
  return m;
}

/**
 * Faces turned toward the painter carry the original (relief materials read aPaint): seen from his
 * eye every modelled part shows exactly the painting, wherever its edge falls against the trace.
 */
export function paintToward(root: THREE.Object3D, eye: THREE.Vector3): void {
  root.updateWorldMatrix(true, true);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.userData.paint) return;
    const pos = m.geometry.getAttribute('position');
    const nor = m.geometry.getAttribute('normal');
    if (!pos || !nor) return;
    const flags = new Float32Array(pos.count);
    nm.getNormalMatrix(m.matrixWorld);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      n.fromBufferAttribute(nor, i).applyMatrix3(nm);
      flags[i] = n.dot(p.subVectors(eye, p)) > 0 ? 1 : 0;
    }
    m.geometry.setAttribute('aPaint', new THREE.BufferAttribute(flags, 1));
  });
}

export function mesh(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, paint = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  m.userData.paint = paint;
  parent.add(m);
  return m;
}

/** solid per-vertex colour (for materials with vertexColors on) */
export function tint(g: THREE.BufferGeometry, color: string | ((p: THREE.Vector3) => THREE.Color)): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const fixed = typeof color === 'string' ? new THREE.Color(color) : null;
  for (let i = 0; i < pos.count; i++) {
    const c = fixed ?? (color as (p: THREE.Vector3) => THREE.Color)(p.fromBufferAttribute(pos, i));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/* ------------------------------------------------------------------ geometry */

/** Lofts rings of equal length (each closed) into a tube; optional end caps. */
export function loftRings(rings: THREE.Vector3[][], capStart = true, capEnd = true): THREE.BufferGeometry {
  const n = rings[0].length;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < n; j++) {
      const a = i * n + j;
      const b = i * n + ((j + 1) % n);
      const c = a + n;
      const d = b + n;
      idx.push(a, c, b, b, c, d);
    }
  }
  const cap = (ring: THREE.Vector3[], base: number, flip: boolean) => {
    const c = new THREE.Vector3();
    for (const p of ring) c.add(p);
    c.divideScalar(ring.length);
    const ci = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    for (let j = 0; j < n; j++) {
      const a = base + j;
      const b = base + ((j + 1) % n);
      if (flip) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  };
  if (capStart) cap(rings[0], 0, false);
  if (capEnd) cap(rings[rings.length - 1], (rings.length - 1) * n, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  orientOutward(g);
  g.computeVertexNormals();
  return g;
}

/** flips the winding if the mesh's faces point inward on the whole (signed volume) */
function orientOutward(g: THREE.BufferGeometry): void {
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const idx = g.getIndex();
  if (!idx) return;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let vol = 0;
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i));
    b.fromBufferAttribute(pos, idx.getX(i + 1));
    c.fromBufferAttribute(pos, idx.getX(i + 2));
    vol += a.dot(b.clone().cross(c));
  }
  if (vol < 0) {
    for (let i = 0; i < idx.count; i += 3) {
      const t = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, t);
    }
  }
}

/** frame (tangent, normal, binormal) along a polyline, stable for near-vertical runs */
function frames(pts: THREE.Vector3[]): Array<{ t: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3 }> {
  const out: Array<{ t: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3 }> = [];
  let prevN: THREE.Vector3 | null = null;
  for (let i = 0; i < pts.length; i++) {
    const t = new THREE.Vector3()
      .subVectors(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)])
      .normalize();
    let n: THREE.Vector3;
    if (prevN) {
      n = prevN.clone().sub(t.clone().multiplyScalar(prevN.dot(t))).normalize();
    } else {
      const up = Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      n = up.clone().sub(t.clone().multiplyScalar(up.dot(t))).normalize();
    }
    const b = new THREE.Vector3().crossVectors(t, n).normalize();
    out.push({ t, n, b });
    prevN = n;
  }
  return out;
}

/**
 * Tube along points with per-point radii; `rx`/`ry` scale the section across (binormal) and up
 * (normal), so flattened bodies (sharks, thighs) are possible.
 */
export function tube(points: V3[] | THREE.Vector3[], radii: number[] | number, radial = 10, ry?: number[] | number): THREE.BufferGeometry {
  const pts = points.map((p) => (p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(...p)));
  const fr = frames(pts);
  const R = (i: number) => (typeof radii === 'number' ? radii : radii[i]);
  const RY = (i: number) => (ry === undefined ? R(i) : typeof ry === 'number' ? ry : ry[i]);
  const rings = pts.map((p, i) => {
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      ring.push(
        p
          .clone()
          .addScaledVector(fr[i].b, Math.cos(a) * Math.max(0.002, R(i)))
          .addScaledVector(fr[i].n, Math.sin(a) * Math.max(0.002, RY(i))),
      );
    }
    return ring;
  });
  return loftRings(rings);
}

/** Smooth points through a polyline (centripetal Catmull-Rom) */
export function smoothPath(points: V3[] | THREE.Vector3[], per = 6): THREE.Vector3[] {
  const v = points.map((p) => (p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(...p)));
  if (v.length < 3) return v;
  const c = new THREE.CatmullRomCurve3(v, false, 'centripetal');
  return c.getPoints((v.length - 1) * per);
}

/** oriented box: centre, size, and a basis (x along `along`, y up-ish) */
export function orientedBox(center: THREE.Vector3, size: V3, along: THREE.Vector3, up = new THREE.Vector3(0, 1, 0)): THREE.BufferGeometry {
  const x = along.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, up).normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
  g.deleteAttribute('uv');
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, z).setPosition(center));
  return g;
}

/** box between two points (a beam/plank), with width w and height h */
export function beam(a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, up = new THREE.Vector3(0, 1, 0)): THREE.BufferGeometry {
  const along = new THREE.Vector3().subVectors(b, a);
  const len = along.length();
  return orientedBox(a.clone().add(b).multiplyScalar(0.5), [len, h, w], along, up);
}

export function ellipsoidGeo(center: THREE.Vector3, r: V3, rot?: THREE.Euler, seg = 18): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.6)));
  g.deleteAttribute('uv');
  g.scale(r[0], r[1], r[2]);
  if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot));
  g.translate(center.x, center.y, center.z);
  return g;
}

/** thin closed slab from a planar polygon (fins, boards): extruded both ways along `normal` */
export function slab(poly: THREE.Vector3[], normal: THREE.Vector3, thick: number): THREE.BufferGeometry {
  const n = normal.clone().normalize().multiplyScalar(thick / 2);
  const front = poly.map((p) => p.clone().add(n));
  const back = poly.map((p) => p.clone().sub(n));
  const pos: number[] = [];
  const idx: number[] = [];
  const k = poly.length;
  for (const p of front) pos.push(p.x, p.y, p.z);
  for (const p of back) pos.push(p.x, p.y, p.z);
  for (let i = 1; i + 1 < k; i++) {
    idx.push(0, i, i + 1);
    idx.push(k, k + i + 1, k + i);
  }
  for (let i = 0; i < k; i++) {
    const j = (i + 1) % k;
    idx.push(i, k + i, j, j, k + i, k + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  orientOutward(g);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

export function toFlat(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  if (n.getAttribute('uv')) n.deleteAttribute('uv');
  n.computeVertexNormals();
  return n;
}

import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AtelierContext } from '../../atelier';
import { noise3, sequence } from './wood';

/**
 * The walked hill beyond what the canvas holds: a finely built forest floor and
 * weathered rock. The shared terrain under it is a painter's projection, which
 * from any other standpoint smears the ground and the sunset across the hill;
 * inside this patch it gives way to the modelled floor as the visitor leaves
 * the painter's place (outside the painter's view it never shows).
 */

const PATCH = { x0: -16.5, x1: 16.5, z0: -13.5, z1: 18 };

/** True (for a fragment at world point vMoonW) where the modelled floor stands. */
const COVER_GLSL = /* glsl */ `
uniform vec3 uMoonEye;
uniform vec2 uMoonTan;
uniform vec2 uMoonPitch;
varying vec3 vMoonW;
float moonHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float moonNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(moonHash(i), moonHash(i + vec2(1, 0)), f.x), mix(moonHash(i + vec2(0, 1)), moonHash(i + 1.0), f.x), f.y);
}
bool moonFloor(vec3 w) {
  float edge = min(min(w.x - (${PATCH.x0.toFixed(1)}), ${PATCH.x1.toFixed(1)} - w.x), min(w.z - (${PATCH.z0.toFixed(1)}), ${PATCH.z1.toFixed(1)} - w.z));
  if (edge < 1.4 * moonNoise(w.xz * 1.3)) return false;
  // what the canvas (and its surround) shows from the painter's place stays painted until the visitor walks
  vec3 d = w - uMoonEye;
  vec3 c = vec3(d.x, d.y * uMoonPitch.x + d.z * uMoonPitch.y, d.y * uMoonPitch.y - d.z * uMoonPitch.x);
  bool framed = c.z > 1e-3 && abs(c.x / (c.z * uMoonTan.x)) < 1.45 && c.y / (c.z * uMoonTan.y) > -1.35;
  if (!framed) return true;
  float gone = smoothstep(0.15, 1.5, distance(cameraPosition.xz, uMoonEye.xz));
  // the floor comes through in ragged patches, never as a ruled edge
  float n = 0.02 + 0.96 * (0.7 * moonNoise(w.xz * 2.1 + 7.0) + 0.3 * moonNoise(w.xz * 9.0));
  return gone > n;
}
`;

/** The painter's view: where the canvas was seen from. */
export interface CoverView {
  eye: THREE.Vector3;
  fov: number;
  pitch: number;
  aspect: number;
}

function coverUniforms(a: CoverView): Record<string, THREE.IUniform> {
  const tan = Math.tan((a.fov * Math.PI) / 360);
  const p = (a.pitch * Math.PI) / 180;
  return {
    uMoonEye: { value: a.eye.clone() },
    uMoonTan: { value: new THREE.Vector2(tan * a.aspect, tan) },
    uMoonPitch: { value: new THREE.Vector2(Math.cos(p), Math.sin(p)) },
  };
}

/** Discards a shared ground material wherever the modelled floor has taken its place. */
export function yieldGround(material: THREE.Material, a: CoverView): void {
  const uniforms = coverUniforms(a);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      'varying vec3 vMoonW;\nvoid main() {\n  vMoonW = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${COVER_GLSL}\nvoid main() {\n  if (moonFloor(vMoonW)) discard;`);
  };
  material.customProgramCacheKey = () => 'moonwatchers-yield';
  material.needsUpdate = true;
}

/** Modulates a lit material with the canvas's brush grain, laid on in world space. */
export function brushed<M extends THREE.Material>(m: M, brush: THREE.Texture, strength: number, key: string, cover?: CoverView): M {
  const before = m.onBeforeCompile.bind(m);
  const uniforms = cover ? coverUniforms(cover) : {};
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, uniforms, { uBrush: { value: brush } });
    shader.vertexShader = shader.vertexShader.replace(
      'void main() {',
      'varying vec3 vMoonW;\nvoid main() {\n  vMoonW = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `uniform sampler2D uBrush;\n${cover ? COVER_GLSL : 'varying vec3 vMoonW;'}\nvoid main() {\n  ${cover ? 'if (!moonFloor(vMoonW)) discard;' : ''}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
  {
    vec3 n = abs(normalize(cross(dFdx(vMoonW), dFdy(vMoonW))));
    n = n * n * n;
    n /= n.x + n.y + n.z;
    vec3 p = vMoonW;
    float b = texture2D(uBrush, p.xz * 0.46).r * n.y + texture2D(uBrush, p.zy * 0.46).r * n.x + texture2D(uBrush, p.xy * 0.46).r * n.z;
    float wide = texture2D(uBrush, mat2(0.8, -0.6, 0.6, 0.8) * p.xz * 0.17 + 0.31).r;
    diffuseColor.rgb *= clamp(1.0 + ${strength.toFixed(2)} * ((b - 0.5) + 0.6 * (wide - 0.5)), 0.45, 1.8);
  }`,
      );
  };
  m.customProgramCacheKey = () => `moonwatchers-brushed-${key}`;
  return m;
}

const ss = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Distance from (x, z) to a polyline. */
function near(x: number, z: number, line: Array<[number, number]>): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i];
    const dx = line[i + 1][0] - ax;
    const dz = line[i + 1][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** The forest floor: trodden paths, leaf litter, moss, dry ochre grass and bare rock where it breaks away. */
export function floorSheet(a: AtelierContext, material: THREE.Material, paths: Array<{ line: Array<[number, number]>; half: number }>): THREE.Mesh {
  const STEP = 0.18;
  const nx = Math.ceil((PATCH.x1 - PATCH.x0) / STEP);
  const nz = Math.ceil((PATCH.z1 - PATCH.z0) / STEP);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const col = new Float32Array((nx + 1) * (nz + 1) * 3);
  const C = (hex: string) => new THREE.Color(hex);
  const litter = C('#3b2b1b');
  const earth = C('#2b2015');
  const moss = C('#33311a');
  const ochre = C('#5c461f');
  const trail = C('#66533f');
  const rock = C('#4a4034');
  const c = new THREE.Color();
  let i = 0;
  for (let iz = 0; iz <= nz; iz++) {
    for (let ix = 0; ix <= nx; ix++, i++) {
      const x = PATCH.x0 + (ix / nx) * (PATCH.x1 - PATCH.x0);
      const z = PATCH.z0 + (iz / nz) * (PATCH.z1 - PATCH.z0);
      const y = a.ground(x, z);
      const slope = Math.hypot(a.ground(x + 0.12, z) - y, a.ground(x, z + 0.12) - y) / 0.12;
      // hummocks and hollows, a few centimetres
      const lump = (noise3(x * 1.9, 0.4, z * 1.9) - 0.5) * 0.09 + (noise3(x * 6, 2.2, z * 6) - 0.5) * 0.03;
      let path = 0;
      for (const p of paths) path = Math.max(path, 1 - ss(p.half * 0.45, p.half * 1.25, near(x, z, p.line) + (noise3(x * 2.4, 5, z * 2.4) - 0.5) * 0.45));
      pos.set([x, y + 0.035 + lump * (1 - 0.6 * path), z], i * 3);
      c.copy(earth).lerp(litter, noise3(x * 0.9, 1.7, z * 0.9));
      c.lerp(moss, ss(0.45, 0.72, noise3(x * 0.7 + 9, 3.3, z * 0.7)));
      c.lerp(ochre, 0.8 * ss(0.58, 0.8, noise3(x * 1.5 + 3, 8.1, z * 1.5)));
      c.lerp(trail, path * (0.65 + 0.35 * noise3(x * 3, 6, z * 3)));
      // steep ground is bare banded rock
      const band = 0.72 + 0.6 * noise3(x * 0.5, y * 4.5, z * 0.5);
      c.lerp(rock.clone().multiplyScalar(band), ss(0.7, 1.4, slope));
      c.multiplyScalar(0.8 + 0.4 * noise3(x * 5, 4.4, z * 5));
      col.set([c.r, c.g, c.b], i * 3);
    }
  }
  const idx: number[] = [];
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const q = iz * (nx + 1) + ix;
      idx.push(q, q + nx + 1, q + 1, q + 1, q + nx + 1, q + nx + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'floor:sheet';
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * A weathered block of bedded granite: ledges along its bedding, split faces,
 * rounded shoulders, a dark seam at each parting and moss on the flats. Returns
 * non-indexed geometry (position, normal, colour) like the other helpers.
 */
export function outcrop(
  centre: THREE.Vector3,
  radii: THREE.Vector3,
  seed: number,
  base: THREE.Color,
  moss: THREE.Color,
  mossy = 0.6,
  turn = 0,
): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, 12);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const g = mergeVertices(raw);
  raw.dispose();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const seam = new Float32Array(pos.count);
  const v = new THREE.Vector3();
  const cs = Math.cos(turn);
  const sn = Math.sin(turn);
  const beds = 3.1 + noise3(seed, 1, 2) * 1.6;
  // joint planes: the block has split along flat faces
  const rand = sequence(seed * 17 + 5);
  const cuts = Array.from({ length: 7 }, () => ({
    n: new THREE.Vector3(rand() - 0.5, (rand() - 0.35) * 0.9, rand() - 0.5).normalize(),
    d: 0.56 + rand() * 0.24,
  }));
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // squarish block rather than a ball
    const sq = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), 0.7);
    v.set(sq(v.x), sq(v.y), sq(v.z)).multiplyScalar(0.9);
    const broad = noise3(v.x * 1.5 + seed, v.y * 1.5 + 7, v.z * 1.5) - 0.5;
    const crack = Math.abs(noise3(v.x * 2.1 + 11, v.y * 0.9 + seed, v.z * 2.1) - 0.5);
    const bed = (v.y + 0.3 * v.x + 0.16 * noise3(v.x * 2 + seed, 0, v.z * 2)) * beds;
    const f = bed - Math.floor(bed);
    const step = noise3(Math.floor(bed) * 3.7, seed, 0.5) - 0.5;
    const parting = 1 - ss(0, 0.09, Math.min(f, 1 - f));
    v.multiplyScalar(1 + 0.45 * broad + 0.11 * step);
    for (const cut of cuts) {
      const over = v.dot(cut.n) - cut.d;
      if (over > 0) v.addScaledVector(cut.n, -over * 0.93);
    }
    const open = 1 - ss(0, 0.04, crack);
    seam[i] = Math.max(parting * 0.7, open);
    v.multiplyScalar(1 - 0.05 * parting - 0.08 * open + 0.035 * (noise3(v.x * 9, v.y * 9, v.z * 9 + seed) - 0.5));
    const x = v.x * radii.x;
    const y = Math.max(v.y, -0.55) * radii.y;
    const z = v.z * radii.z;
    pos.setXYZ(i, centre.x + x * cs - z * sn, centre.y + y, centre.z + x * sn + z * cs);
  }
  g.computeVertexNormals();
  const nor = g.getAttribute('normal') as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const rust = new THREE.Color('#4e3721');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    c.copy(base).multiplyScalar(0.75 + 0.55 * noise3(x * 4 + seed, y * 7, z * 4));
    c.lerp(rust, 0.7 * ss(0.5, 0.75, noise3(x * 1.8, y * 2.5 + seed, z * 1.8)));
    c.multiplyScalar(1 - 0.5 * seam[i]);
    const flat = ss(0.45, 0.85, nor.getY(i) + 0.5 * (noise3(x * 3.5, y * 3.5, z * 3.5 + seed) - 0.5));
    c.lerp(moss, mossy * flat);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const out = g.toNonIndexed();
  g.dispose();
  // half facet, half rounded: hard breaks without a polygonal sheen
  const smooth = (out.getAttribute('normal') as THREE.BufferAttribute).clone();
  out.computeVertexNormals();
  const flat = out.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < flat.count; i++) {
    v.set(flat.getX(i) + smooth.getX(i), flat.getY(i) + smooth.getY(i), flat.getZ(i) + smooth.getZ(i)).normalize();
    flat.setXYZ(i, v.x, v.y, v.z);
  }
  return out;
}

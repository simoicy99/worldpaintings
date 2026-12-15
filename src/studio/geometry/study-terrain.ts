/**
 * One curved surface for a curated study: the picture's own pixels on a grid whose heights come from the measured
 * depth, in place of separate solids. Each grid point sits on the ray through its pixel, so from the start every
 * pixel lands where it was painted. Bottom rows run into the physical floor; the edges feather out.
 */
import * as THREE from 'three';
import { rayOf, type Analysis, type View } from './analyse';
import type { Layout, Occupy } from './build';
import { boxBlur, clamp, smoothstep } from './raster';

const EYE = 1.6;
const FLOOR = 0.012;
/** Corridor behind a named person's feet: AISLE_CLEAR deep (2.5 m is the need), full width within AISLE_FULL, none past AISLE_EDGE sideways. */
const AISLE_CLEAR = 3.6;
const AISLE_FULL = 2;
const AISLE_EDGE = 5;
/** Inverse camera depth (1/m) at normalised depth 0 and 1 (larger = nearer). */
const FAR_INV = 1 / 30;
const NEAR_INV = 1 / 4.8;
const FEATHER = 0.035;
/** Painted floor is fully kept while the view ray agrees with the painted ray (dot at or above FADE_KEEP), and gone when reversed (at or below FADE_GONE). */
const FADE_KEEP = 0.68;
const FADE_GONE = -0.2;
/** Metres above the physical floor over which the painted ground fades out. */
const FADE_HEIGHT = 0.05;
/** Wing columns beyond each side of the picture (fraction of its width), and the feather row above its top. */
const WING = 0.18;
const WING_SEG = 3;
const TOP = 0.03;
const TOP_SEG = 2;
/** Relief between these heights blocks the walker; lower is a step, higher a wall of the picture's own sky. */
const STEP_HEIGHT = 0.25;
const HEAD_HEIGHT = 2.55;
const COLLIDE_RADIUS = 0.3;
/** Five landmark places (image uv) spread over the picture, near to far. */
const LANDMARK_UVS: readonly [number, number][] = [
  [0.5, 0.9],
  [0.22, 0.72],
  [0.78, 0.6],
  [0.4, 0.42],
  [0.62, 0.2],
];

export interface TerrainLandmark {
  uv: [number, number];
  at: THREE.Vector3;
  metres: number;
}

export interface StudyTerrain {
  mesh: THREE.Mesh;
  landmarks: TerrainLandmark[];
  /** Frees the material; the geometry is freed with the group. */
  dispose(): void;
}

/** A named person's feet: world x, and camera-axis depth in metres. */
export interface AisleLane {
  x: number;
  depth: number;
}

/** Named people for the terrain: the lanes to clear, and the plate with the ground behind them refilled (the original plate if absent). */
export interface TerrainStage {
  lanes?: readonly AisleLane[];
  repaired?: THREE.Texture | undefined;
}

function relax(a: Float32Array, i: number, j: number, step: number): void {
  const n = a[j] as number;
  a[i] = clamp(a[i] as number, n - step, n + step);
}

/** Limits the change between neighbouring cells, forward and back along rows and columns, so no slope smears. */
function bound(a: Float32Array, w: number, h: number, step: number): void {
  for (let pass = 0; pass < 2; pass += 1) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 1; x < w; x += 1) relax(a, y * w + x, y * w + x - 1, step);
      for (let x = w - 2; x >= 0; x -= 1) relax(a, y * w + x, y * w + x + 1, step);
    }
    for (let x = 0; x < w; x += 1) {
      for (let y = 1; y < h; y += 1) relax(a, y * w + x, (y - 1) * w + x, step);
      for (let y = h - 2; y >= 0; y -= 1) relax(a, y * w + x, (y + 1) * w + x, step);
    }
  }
}

/**
 * Pushes the surface back along each ray that crosses a named person's corridor, for every depth on that ray (so the
 * terrain in front of a figure moves behind it and cannot merge with it). The corridor runs from their feet to
 * AISLE_CLEAR behind them. A ray is measured sideways where it crosses the feet's depth and where it reaches the far
 * end of the corridor, so rays at an angle are kept as far as their full span: full weight within AISLE_FULL, none past
 * AISLE_EDGE. Inverse depth is capped at the far end, with a smooth weight. Along a ray this is an offset only, so the
 * picture from the start pose is unchanged; the floor clamp in point() still applies afterwards.
 */
function clearAisles(smooth: Float32Array, w: number, h: number, view: View, lanes: readonly AisleLane[]): void {
  const ray: [number, number, number] = [0, 0, 0];
  for (const lane of lanes) {
    const far = lane.depth + AISLE_CLEAR;
    const cap = 1 / far;
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const [rx, , rz] = rayOf(view, (x + 0.5) / w, (y + 0.5) / h, ray);
        // Sideways position per metre of depth along this ray: x = depth * slope.
        const slope = rx / Math.max(-rz, 1e-3);
        const xa = lane.depth * slope;
        const xb = far * slope;
        const side = Math.max(0, Math.min(xa, xb) - lane.x, lane.x - Math.max(xa, xb));
        const i = y * w + x;
        const current = smooth[i] as number;
        const weight = 1 - smoothstep(AISLE_FULL, AISLE_EDGE, side);
        if (weight > 0) smooth[i] = current + (Math.min(current, cap) - current) * weight;
      }
    }
  }
}

export function buildStudyTerrain(an: Analysis, depth: Float32Array, layout: Layout, plate: THREE.Texture, occupy: Occupy, stage: TerrainStage = {}): StudyTerrain {
  const { w, h, view } = an;

  // Inverse camera depth from the normalised depth, smoothed with a few box passes, then bounded per cell.
  const inv = new Float32Array(w * h);
  for (let i = 0; i < inv.length; i += 1) {
    const d = clamp(depth[i] as number, 0, 1);
    inv[i] = FAR_INV + (NEAR_INV - FAR_INV) * d ** 1.4;
  }
  // Bounded before the aisles are cleared: bound() relaxes each cell toward its neighbours, which would otherwise pull
  // the cleared corridor back toward the nearer surface around it and undo the clearance behind the feet.
  const smooth = boxBlur(inv, w, h, 1, 3);
  bound(smooth, w, h, 0.7 / h);
  clearAisles(smooth, w, h, view, stage.lanes ?? []);

  const ray: [number, number, number] = [0, 0, 0];
  const shellReach = layout.shellRadius * 0.9;
  /** World point on the ray through (u, v), at the depth of grid cell (cx, cy), on the floor at the bottom. */
  const point = (u: number, v: number, cx: number, cy: number): THREE.Vector3 => {
    const [rx, ry, rz] = rayOf(view, u, v, ray);
    const shell = shellReach / Math.max(Math.hypot(rx, rz), 1e-6);
    const floorT = ry < -1e-3 ? Math.min(shell, (EYE - FLOOR) / -ry) : shell;
    const invDepth = smooth[cy * w + cx] as number;
    const relief = Math.min(1 / (invDepth * Math.max(-rz, 1e-3)), shell, floorT);
    const t = relief + (floorT - relief) * smoothstep(0.85, 1, v);
    return new THREE.Vector3(t * rx, EYE + t * ry, t * rz);
  };

  // Grid spanning the picture, plus wing columns left and right (each on the depth of its nearest picture column) and
  // a short feather row above. uv.y = 0 is the top row of the plate; wing and feather uvs lie outside 0..1.
  const nx = w + 1 + 2 * WING_SEG;
  const ny = h + 1 + TOP_SEG;
  const colU = (c: number): number => {
    if (c < WING_SEG) return (-WING * (WING_SEG - c)) / WING_SEG;
    if (c > WING_SEG + w) return 1 + (WING * (c - WING_SEG - w)) / WING_SEG;
    return (c - WING_SEG) / w;
  };
  const rowV = (r: number): number => (r < TOP_SEG ? (-TOP * (TOP_SEG - r)) / TOP_SEG : (r - TOP_SEG) / h);
  const positions = new Float32Array(nx * ny * 3);
  const uvs = new Float32Array(nx * ny * 2);
  for (let j = 0; j < ny; j += 1) {
    for (let i = 0; i < nx; i += 1) {
      const u = colU(i);
      const v = rowV(j);
      const p = point(u, v, clamp(i - WING_SEG, 0, w - 1), clamp(j - TOP_SEG, 0, h - 1));
      const o = j * nx + i;
      positions[o * 3] = p.x;
      positions[o * 3 + 1] = p.y;
      positions[o * 3 + 2] = p.z;
      uvs[o * 2] = u;
      uvs[o * 2 + 1] = v;
    }
  }

  // Counter-clockwise seen from the eye: the rows run away from the viewer, so the faces point up and toward it.
  const index = new Uint32Array((nx - 1) * (ny - 1) * 6);
  let k = 0;
  for (let j = 0; j < ny - 1; j += 1) {
    for (let i = 0; i < nx - 1; i += 1) {
      const a = j * nx + i;
      const b = a + nx;
      const c = a + 1;
      index.set([a, b, c, c, b, b + 1], k);
      k += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      map: { value: plate },
      repaired: { value: stage.repaired ?? plate },
      repairOn: { value: stage.repaired ? 1 : 0 },
      feather: { value: FEATHER },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        vUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D map;
      uniform sampler2D repaired;
      uniform float repairOn;
      uniform float feather;
      varying vec2 vUv;
      varying vec3 vWorld;
      void main() {
        // Inside the picture the pixels are the plate's own. Wings and the top feather take the nearest edge's pigment,
        // averaged over a few staggered taps that spread slowly outward, and fade to the atmosphere at their outer limit.
        vec2 e = clamp(vUv, 0.0, 1.0);
        vec2 ext = vUv - e;
        float ow = smoothstep(0.0, 0.002, length(ext));
        vec2 inward = -sign(ext) * 0.012;
        vec2 tang = abs(ext.x) > abs(ext.y) ? vec2(0.0, 1.0) : vec2(1.0, 0.0);
        float sp = 0.003 + length(ext) * 0.5;
        float wob = sin(e.y * 37.0 + e.x * 23.0) * 0.5;
        vec3 edgePaint = texture2D(map, clamp(e + tang * sp * wob, 0.0, 1.0)).rgb * 0.4;
        edgePaint += texture2D(map, clamp(e + tang * sp * (0.6 - wob), 0.0, 1.0)).rgb * 0.3;
        edgePaint += texture2D(map, clamp(e + tang * sp * 1.4 + inward, 0.0, 1.0)).rgb * 0.2;
        edgePaint += texture2D(map, clamp(e - tang * sp * 1.8 + inward * 2.0, 0.0, 1.0)).rgb * 0.1;
        // The opening view shows the picture's own plate; the refilled ground takes over across the first 0.9 m of travel.
        float repair = repairOn * smoothstep(0.0, 0.9, length(cameraPosition.xz));
        vec3 base = mix(texture2D(map, e).rgb, texture2D(repaired, e).rgb, repair);
        vec3 col = mix(base, edgePaint, ow);
        float ax = smoothstep(${-WING}, feather, vUv.x) * smoothstep(${-WING}, feather, 1.0 - vUv.x);
        float ay = smoothstep(${-TOP}, feather, vUv.y) * smoothstep(0.0, feather, 1.0 - vUv.y);
        // Named studies only. Painted ground within FADE_HEIGHT of the floor fades as the view ray turns from the painted ray
        // (compared in XZ from the opening eye at the origin: 1 at home). Walls, mountains and figures sit above that band.
        float onFloor = 1.0 - smoothstep(${FLOOR}, ${FLOOR + FADE_HEIGHT}, vWorld.y);
        vec2 painted = vWorld.xz;
        vec2 seen = vWorld.xz - cameraPosition.xz;
        float agree = dot(seen, painted) / max(length(seen) * length(painted), 1e-6);
        float keep = smoothstep(${FADE_GONE}, ${FADE_KEEP}, agree);
        gl_FragColor = vec4(col, ax * ay * mix(1.0, keep, onFloor * repairOn));
        #include <colorspace_fragment>
      }`,
    transparent: true,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'study-terrain';

  // Rising relief blocks the walker: a sparse set of the picture's own vertices between step and head height.
  // Wings and the feather row are not collision shapes.
  for (let j = TOP_SEG; j < ny; j += 2) {
    for (let i = WING_SEG; i <= WING_SEG + w; i += 2) {
      const o = (j * nx + i) * 3;
      const y = positions[o + 1] as number;
      if (y > STEP_HEIGHT && y < HEAD_HEIGHT) occupy(positions[o] as number, positions[o + 2] as number, COLLIDE_RADIUS);
    }
  }

  const eye = new THREE.Vector3(0, EYE, 0);
  const landmarks = LANDMARK_UVS.map(([u, v]): TerrainLandmark => {
    const at = point(u, v, Math.min(w - 1, Math.floor(u * w)), Math.min(h - 1, Math.floor(v * h)));
    return { uv: [u, v], at, metres: Math.round(at.distanceTo(eye) * 100) / 100 };
  });

  return {
    mesh,
    landmarks,
    dispose: () => material.dispose(),
  };
}

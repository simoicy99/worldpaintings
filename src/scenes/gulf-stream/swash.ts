import * as THREE from 'three';
import type { AtelierContext } from '../../atelier';
import { deckAt } from './boat';
import { Cam, PITCH, RAFT_Y, sea } from './calib';
import { eyeOnly } from './geo';
import { seaFragment, seaUniforms, seaVertex } from './sea';
import { CORRIDORS, PAD, RAFT, state } from './walk';

/**
 * The walk's footing as the sea itself: no planks, no rails, no spare parts. The painter rides the
 * broad crest of a swell; from it a long, rail-less ridge of green water (a wave crest bending round
 * toward the sloop) runs out of the frame to the right, swells into a heaped boil against the
 * starboard quarter, follows the hidden side as a lower crest and surges up the hull to the far rail,
 * where a sheet of broken water spills over onto the foredeck.
 *
 * Every walkable place keeps exactly its height and extent (walk.ts is unchanged): the water's top
 * lies a finger's depth under the walker's feet there, rounds over a smooth shoulder and falls into
 * the open sea in a broad concave flank. It is shaded with the open sea's own water (sea.ts) plus
 * white water where the crest spills. Inside the sloop's deck footprint it is never raised, so the
 * deck, the hold and the man stay dry. Seen from the painter's own eye it shows the original
 * exactly (eyeOnly), so the opening is unchanged.
 */

const STEP = 0.09;
const AREA = { x0: -2.8, x1: 6.4, z0: -13.4, z1: 2.6 };
/** the water's top under the feet */
const SINK = 0.018;

interface Footing {
  top: number;
  d: number;
  /** flank steepness: the surge up the hull is a narrow tongue, not a broad ramp */
  steep?: number;
}

function footings(x: number, z: number): Footing[] {
  const out: Footing[] = [];
  // the painter's crest
  const rx = Math.max(RAFT.x0 - x, 0, x - RAFT.x1);
  const rz = Math.max(RAFT.z0 - z, 0, z - RAFT.z1);
  out.push({ top: RAFT_Y, d: Math.hypot(rx, rz) });
  // the boil against the quarter
  out.push({ top: PAD.y, d: Math.max(0, Math.hypot(x - PAD.x, z - PAD.z) - PAD.r) });
  for (const c of CORRIDORS) {
    if (c.lands) continue;
    for (let i = 0; i + 1 < c.pts.length; i++) {
      const [ax, az, ay] = c.pts[i];
      const [bx, bz, by] = c.pts[i + 1];
      const ex = bx - ax;
      const ez = bz - az;
      const l2 = ex * ex + ez * ez || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2));
      const d = Math.hypot(ax + ex * t - x, az + ez * t - z);
      out.push({ top: ay + (by - ay) * t, d: Math.max(0, d - c.half), steep: c.name === 'boarding ladder' ? 2.6 : 1 });
    }
  }
  return out;
}

/** the crest's flank: level under the feet, a rounded shoulder, a long concave fall into the sea */
function drop(d: number): number {
  return 1.15 * (1 - Math.exp(-((d / 0.85) ** 1.7))) + 0.04 * d;
}

/** small wind chop riding the crest (never above the walking height) */
function ripple(x: number, z: number): number {
  return 0.5 + 0.5 * (0.6 * Math.sin(3.1 * x + 1.7 * z) * Math.sin(2.3 * z - 1.1 * x + 0.8) + 0.4 * Math.sin(5.3 * x - 4.1 * z));
}

/** swash height and its white water at (x, z); null where it lies at or under the open sea */
function crest(x: number, z: number): { y: number; foam: number } | null {
  const s = sea(x, z);
  let best = -Infinity;
  let bestD = 9;
  let surge = 0;
  for (const f of footings(x, z)) {
    const st = f.steep ?? 1;
    const y = f.top - SINK - drop(f.d * st) - 0.035 * ripple(x, z) * Math.min(1, f.d * 4 + 0.5);
    if (y > best) {
      best = y;
      bestD = f.d * st;
      surge = st > 1 ? 1 : 0;
    }
  }
  // the sloop's deck footprint stays dry
  const dk = deckAt(state.grid, x, z);
  if (dk) best = Math.min(best, s - 0.2);
  // smooth union with the open sea
  const k = 0.07;
  const y = 0.5 * (s + best + Math.sqrt((s - best) ** 2 + k * k));
  const rise = y - s;
  // white water only where the crest's shoulder curls over, in a narrow broken band
  const shoulder = Math.exp(-(((bestD - 0.4) / 0.22) ** 2));
  let foam = THREE.MathUtils.clamp(rise / 0.3, 0, 1) * shoulder * 0.85;
  // the surge climbing the hull is torn white water over green
  if (surge) foam = Math.max(foam, THREE.MathUtils.clamp(rise / 0.45, 0, 1) * (0.45 + 0.3 * ripple(x * 1.7, z * 1.7)));
  return { y, foam };
}

function swashGeometry(): THREE.BufferGeometry {
  const nx = Math.round((AREA.x1 - AREA.x0) / STEP) + 1;
  const nz = Math.round((AREA.z1 - AREA.z0) / STEP) + 1;
  const pos = new Float32Array(nx * nz * 3);
  const foam = new Float32Array(nx * nz);
  const rise = new Float32Array(nx * nz);
  const up = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = AREA.x0 + i * STEP;
      const z = AREA.z0 + j * STEP;
      const c = crest(x, z)!;
      const k = j * nx + i;
      pos[k * 3] = x;
      pos[k * 3 + 1] = c.y;
      pos[k * 3 + 2] = z;
      foam[k] = c.foam;
      rise[k] = THREE.MathUtils.clamp((c.y - sea(x, z)) / 0.3, 0, 1);
      up[k] = c.y - sea(x, z) > 0.006 ? 1 : 0;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j + 1 < nz; j++) {
    for (let i = 0; i + 1 < nx; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      // only where the crest stands above the open sea (the sea disc shows everywhere else)
      if (!(up[a] || up[b] || up[c] || up[d])) continue;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aFoam', new THREE.BufferAttribute(foam, 1));
  g.setAttribute('aRise', new THREE.BufferAttribute(rise, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** the sheet of broken water spilling over the far rail onto the foredeck (the boarding plank's place) */
function spillGeometry(): THREE.BufferGeometry {
  const c = CORRIDORS.find((k) => k.lands)!;
  const pts = c.pts.map(([x, z, y]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const n = 14;
  const m = 7;
  const pos: number[] = [];
  const foam: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const p = curve.getPoint(f);
    const t = curve.getTangent(f);
    const side = new THREE.Vector3(-t.z, 0, t.x).normalize();
    for (let j = 0; j <= m; j++) {
      const g = j / m - 0.5;
      // thin, cambered, lifting a little at the frayed edges where it runs off the deck
      const w = c.half * (1.05 + 0.12 * Math.sin(i * 1.7 + j));
      const q = p.clone().addScaledVector(side, g * 2 * w);
      q.y = p.y - SINK * 0.6 - 0.03 * (2 * g) ** 2 + 0.006 * Math.sin(i * 2.3 + j * 1.9);
      pos.push(q.x, q.y, q.z);
      foam.push(0.55 + 0.35 * Math.abs(2 * g));
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * (m + 1) + j;
      const b = a + 1;
      const cc = a + m + 1;
      const d = cc + 1;
      idx.push(a, b, cc, b, d, cc);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFoam', new THREE.Float32BufferAttribute(foam, 1));
  g.setAttribute('aRise', new THREE.Float32BufferAttribute(foam.map(() => 1), 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function swashMaterial(a: AtelierContext, cam: Cam, double: boolean): THREE.MeshStandardMaterial {
  const m = eyeOnly(a, '#1b4e4f', cam.eye, PITCH, [cam.tanH, cam.tanV]);
  m.roughness = 1;
  m.metalness = 0;
  m.side = double ? THREE.DoubleSide : THREE.FrontSide;
  // wins over the open sea where both coincide at the crest's foot
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  const eyeCompile = m.onBeforeCompile;
  const uniforms = seaUniforms(a);
  m.onBeforeCompile = (shader, renderer) => {
    // the sea's water first, then the painter's-eye original over it (eyeOnly's own patch)
    shader.vertexShader = seaVertex(shader.vertexShader)
      .replace('#include <common>', '#include <common>\nattribute float aRise;\nvarying float vRise;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRise = aRise;');
    // the crest is the same water, a shade darker at its foot where it stands in its own shadow
    shader.fragmentShader = seaFragment(shader.fragmentShader)
      .replace('#include <common>', '#include <common>\nvarying float vRise;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= mix(0.85, 1.0, vRise);\n#include <opaque_fragment>');
    eyeCompile.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
  };
  m.customProgramCacheKey = () => 'gulf-stream-swash';
  return m;
}

export function buildSwash(a: AtelierContext, cam: Cam): THREE.Group {
  const group = a.group('swash');
  const crestMesh = new THREE.Mesh(swashGeometry(), swashMaterial(a, cam, false));
  crestMesh.name = 'swash:crest';
  crestMesh.receiveShadow = true;
  group.add(crestMesh);
  const spill = new THREE.Mesh(spillGeometry(), swashMaterial(a, cam, true));
  spill.name = 'swash:spill-over-the-rail';
  spill.receiveShadow = true;
  group.add(spill);
  return group;
}

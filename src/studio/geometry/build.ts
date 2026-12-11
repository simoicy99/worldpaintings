/**
 * Geometry of a studio world: the masses as closed volumes on the painter's
 * rays, the ground, the sky dome or room shell, low distant terrain beyond
 * the walk, and a sparse scatter of soft solid motifs in the picture's own
 * colours in the bearings the picture does not show.
 */
import * as THREE from 'three';
import { GROUND, MID, NEAR, rayOf, type Analysis, type Mass } from './analyse';
import { clamp, distanceTo, hash2, smoothstep, valueNoise } from './raster';
import type { Materials } from './shaders';

export interface Layout {
  walkCentre: [number, number];
  walkRadius: number;
  shellRadius: number;
  /** enclosed only: height of the wall before it turns into the ceiling */
  ceiling: number;
  /** azimuth of the frame's side edges at eye level, radians */
  edge: number;
}

export type Occupy = (x: number, z: number, radius: number) => void;

export function planLayout(an: Analysis): Layout {
  const { view } = an;
  const edge = Math.atan(view.tan * view.aspect * Math.cos(view.pitch));
  if (an.kind === 'open') {
    const walkRadius = clamp(0.8 * an.zCut, 12, 46);
    return { walkCentre: [0, -0.3 * walkRadius], walkRadius, shellRadius: clamp(2.6 * an.zCut, 100, 320), ceiling: 0, edge };
  }
  let reach = 0;
  let top = 0;
  const ray: [number, number, number] = [0, 0, 0];
  for (const mass of an.masses) {
    const [x0, y0, x1, y1] = mass.box;
    for (const [x, y] of [
      [x0, y0],
      [x1, y0],
      [x0, y1],
      [x1, y1],
    ] as const) {
      rayOf(view, (x + 0.5) / an.w, (y + 0.5) / an.h, ray);
      reach = Math.max(reach, mass.depth * 1.25 * Math.hypot(ray[0], ray[2]));
    }
    top = Math.max(top, mass.top);
  }
  const shellRadius = clamp(Math.max(5.8, reach + 1.4, an.zCut * 1.06), 5.8, 40);
  return {
    walkCentre: [0, 0],
    walkRadius: shellRadius - 0.7,
    shellRadius,
    ceiling: clamp(Math.max(3.3, top + 0.9), 3.3, 14),
    edge,
  };
}

class QuadBuffer {
  readonly position: number[] = [];
  readonly side: number[] = [];
  readonly shade: number[] = [];
  readonly index: number[] = [];

  /** Corners in the order top-left, top-right, bottom-left, bottom-right as seen from the lit side. */
  quad(a: number[], b: number[], c: number[], d: number[], side: number, shades: [number, number, number, number], flip: boolean): void {
    for (const p of [a, b, c, d]) {
      if (!Number.isFinite(p[0]) || !Number.isFinite(p[1]) || !Number.isFinite(p[2])) return;
    }
    const base = this.position.length / 3;
    this.position.push(a[0]!, a[1]!, a[2]!, b[0]!, b[1]!, b[2]!, c[0]!, c[1]!, c[2]!, d[0]!, d[1]!, d[2]!);
    this.side.push(side, side, side, side);
    this.shade.push(...shades);
    if (flip) this.index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    else this.index.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  geometry(): THREE.BufferGeometry | null {
    if (this.index.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(this.side, 1));
    geometry.setAttribute('aShade', new THREE.Float32BufferAttribute(this.shade, 1));
    geometry.setIndex(this.position.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.index, 1) : new THREE.Uint16BufferAttribute(this.index, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return geometry;
  }
}

const EDGE_RATIO = 1.18;
// The steepest continuous slope a non-subject surface keeps, as depth span between adjacent cells over one cell's
// width along the painter's ray (MAX_SLANT : 1). A plain depth ratio tolerates metre-deep steps far from the eye
// and leaves the long near-tangent triangles that smear into side ribbons when walked past; bounding the slant on
// the shared depth field (see limitSlant) trims them at every distance. Relaxing the field once, rather than
// moving quad corners one cell at a time, keeps neighbouring cells agreeing on each painter ray so no cracks open.
const MAX_SLANT = 6;
const FRAME_EPS = 0.0015;

/**
 * Lowers the far side of over-steep continuous slopes in a mass's local depth field until no run of the surface
 * slants steeper than MAX_SLANT : 1 along the painter's ray. In place, on the shared grid, so every quad and the
 * collision sampler read the same depths (no cracks between neighbours). Continuity is judged from the original
 * field: a genuine depth step (ratio > EDGE_RATIO) is never relaxed across, so separate surfaces stay separate.
 * Only the nearer side of a slope is kept (the far cell is pulled in), matching how the per-cell step collapse
 * resolves an edge to its nearer surface.
 */
function limitSlant(zl: Float32Array, ww: number, wh: number, T2: number): void {
  const orig = Float32Array.from(zl);
  let changed = false;
  const relax = (i: number, j: number): void => {
    const oa = orig[i] as number;
    const ob = orig[j] as number;
    if (Number.isNaN(oa) || Number.isNaN(ob)) return;
    // Across a genuine step in the original field the two cells are different surfaces: leave them be.
    if (Math.max(oa, ob) > Math.min(oa, ob) * EDGE_RATIO) return;
    const a = zl[i] as number;
    const b = zl[j] as number;
    const lo = Math.min(a, b);
    const limit = lo + MAX_SLANT * lo * T2;
    if (a > limit) {
      zl[i] = limit;
      changed = true;
    } else if (b > limit) {
      zl[j] = limit;
      changed = true;
    }
  };
  // Forward and backward sweeps carry each low value up its slope; repeat until the field settles (a long ramp
  // needs a sweep per diagonal, so bound the passes rather than fix them).
  for (let pass = 0; pass < 32; pass += 1) {
    changed = false;
    for (let ly = 0; ly < wh; ly += 1) {
      for (let lx = 0; lx < ww; lx += 1) {
        const l = ly * ww + lx;
        if (lx < ww - 1) relax(l, l + 1);
        if (ly < wh - 1) relax(l, l + ww);
      }
    }
    for (let ly = wh - 1; ly >= 0; ly -= 1) {
      for (let lx = ww - 1; lx >= 0; lx -= 1) {
        const l = ly * ww + lx;
        if (lx < ww - 1) relax(l, l + 1);
        if (ly < wh - 1) relax(l, l + ww);
      }
    }
    if (!changed) break;
  }
}

function buildMass(an: Analysis, mass: Mass, pixels: number[], material: THREE.Material, occupy: Occupy, attach = false): THREE.Mesh | null {
  const { w, h, view, comp, ext, z, zExt, label } = an;
  const id = mass.id;
  let x0 = w;
  let x1 = -1;
  let y0 = h;
  let y1 = -1;
  for (const p of pixels) {
    const x = p % w;
    const y = (p - x) / w;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const PAD = 3;
  const ox = x0 - PAD;
  const oy = y0 - PAD;
  const ww = x1 - x0 + 1 + PAD * 2;
  const wh = y1 - y0 + 1 + PAD * 2;
  const member = new Uint8Array(ww * wh);
  const outside = new Uint8Array(ww * wh);
  const zl = new Float32Array(ww * wh).fill(NaN);
  for (let ly = 0; ly < wh; ly += 1) {
    const y = oy + ly;
    for (let lx = 0; lx < ww; lx += 1) {
      const x = ox + lx;
      const l = ly * ww + lx;
      if (x < 0 || x >= w || y < 0) {
        outside[l] = 1;
        continue;
      }
      if (y >= h) continue; // below the frame: the object carries on, no closing edge
      const p = y * w + x;
      if (comp[p] === id) {
        member[l] = 1;
        zl[l] = z[p] as number;
      } else if (ext[p] === id) {
        member[l] = 1;
        zl[l] = zExt[p] as number;
      } else outside[l] = 1;
    }
  }
  // Ground directly under the object is where it stands, not a silhouette to round off.
  for (let lx = 0; lx < ww; lx += 1) {
    const x = ox + lx;
    if (x < 0 || x >= w) continue;
    let ly = wh - 1;
    while (ly >= 0 && !member[ly * ww + lx]) ly -= 1;
    if (ly < 0) continue;
    for (let k = ly + 1; k < wh; k += 1) {
      const y = oy + k;
      if (y >= h) break;
      if (label[y * w + x] !== GROUND) break;
      outside[k * ww + lx] = 0;
    }
  }
  // Depth steps inside the mass are silhouettes too.
  const step = new Uint8Array(ww * wh);
  let anyStep = false;
  for (let ly = 0; ly < wh; ly += 1) {
    for (let lx = 0; lx < ww; lx += 1) {
      const l = ly * ww + lx;
      if (!member[l]) continue;
      const a = zl[l] as number;
      const test = (m: number): void => {
        if (!member[m]) return;
        const b = zl[m] as number;
        if (a > b * EDGE_RATIO || b > a * EDGE_RATIO) {
          step[l] = 1;
          step[m] = 1;
          anyStep = true;
        }
      };
      if (lx < ww - 1) test(l + 1);
      if (ly < wh - 1) test(l + ww);
    }
  }
  const distOut = distanceTo(outside, ww, wh);
  const distStep = anyStep ? distanceTo(step, ww, wh) : null;
  const notOutside = new Uint8Array(ww * wh);
  for (let l = 0; l < notOutside.length; l += 1) notOutside[l] = outside[l] ? 0 : 1;
  const distIn = distanceTo(notOutside, ww, wh);

  // Depth one and two pixels beyond the mass, for the rim cells the mask cuts through.
  for (let pass = 0; pass < 2; pass += 1) {
    const add: [number, number][] = [];
    for (let ly = 0; ly < wh; ly += 1) {
      for (let lx = 0; lx < ww; lx += 1) {
        const l = ly * ww + lx;
        if (!Number.isNaN(zl[l] as number)) continue;
        let sum = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = lx + dx;
            const ny = ly + dy;
            if (nx < 0 || ny < 0 || nx >= ww || ny >= wh) continue;
            const v = zl[ny * ww + nx] as number;
            if (!Number.isNaN(v)) {
              sum += v;
              count += 1;
            }
          }
        }
        if (count > 0) add.push([l, sum / count]);
      }
    }
    for (const [l, v] of add) zl[l] = v;
  }

  // Keep continuous slopes no steeper than MAX_SLANT : 1 on the shared depth field before any quad or the
  // collision sampler reads it, so no front triangle smears into a side ribbon off-axis and neighbouring cells
  // still agree on every painter ray. The subject body is shaped symmetrically below, so this touches only the
  // other solids (reliefs, mid extensions); genuine depth steps are preserved.
  if (!mass.subject) limitSlant(zl, ww, wh, (2 * view.tan) / h);

  // The subject is a rounded body carved symmetrically about a stable centre depth (see below); other solids are
  // shallow reliefs on their front. cap is the deepest half-thickness (subject) or relief depth (others), metres.
  // A small foreground fragment that adjoins the subject (a patch of skirt or grass against the woman) keeps only
  // a shallow, bounded relief with no outward rim flap, so it cannot shear into a tall sail beside her at the
  // approach; its painted front stays faithful. Independent, larger, or detached masses are untouched.
  const cap = mass.subject ? clamp(0.4 * mass.width, 0.3, 1.8) : attach ? clamp(0.18 * mass.width, 0.1, 0.45) : clamp(0.32 * mass.width, 0.22, 2.4);
  const T2 = (2 * view.tan) / h;
  const zAt = (px: number, py: number): number => {
    const l = (py - oy) * ww + (px - ox);
    let v = zl[l] as number;
    if (Number.isNaN(v)) return NaN;
    if (!member[l] && mass.tier === MID && label[py * w + px] === NEAR) v = Math.max(v, (z[py * w + px] as number) * 1.07);
    return v;
  };
  // For the subject, thicknessAt is the HALF-thickness of a rounded body about the centre depth: the front sits
  // this far in front of the centre and the back the same distance behind, so the two surfaces converge to one
  // closed profile at the silhouette (the mask's 0.5 contour, sdf = 0). For other masses it is the one-sided
  // relief added behind the front, which may dip slightly negative at a soft rim.
  const thicknessAt = (px: number, py: number, depth: number): number => {
    const l = (py - oy) * ww + (px - ox);
    if (mass.subject) {
      // Close the body on the mask's sampled 0.5 contour, not half a pixel inside it. The front and back must
      // meet (zero half-thickness) on the innermost one-pixel band — every inside pixel 4- or diagonally adjacent
      // to the outside (chamfer distOut ≤ √2) and every internal depth-step edge — so there is no open rim for
      // the sky to show through where the shader's discard contour falls. Inside that band an elliptical section
      // rises with the inward silhouette distance to a bounded body radius.
      if (outside[l]) return 0;
      const inset = Math.min((distOut[l] as number) - 1.5, distStep ? (distStep[l] as number) - 0.5 : Infinity);
      if (inset <= 0) return 0;
      const metres = inset * depth * T2 * 1.25;
      const u = Math.min(1, metres / cap);
      return cap * Math.sqrt(Math.max(0, 2 * u - u * u));
    }
    const sdf = outside[l] ? -((distIn[l] as number) - 0.5) : Math.min((distOut[l] as number) - 0.5, distStep ? (distStep[l] as number) + 0.5 : Infinity);
    const metres = sdf * depth * T2 * 1.25;
    if (sdf <= 0) return attach ? 0 : Math.max(metres, -0.2 * depth);
    return cap * (1 - Math.exp(-metres / cap));
  };

  const quads = new QuadBuffer();
  const ray: [number, number, number] = [0, 0, 0];
  const corner = { z: new Float64Array(4), t: new Float64Array(4), u: new Float64Array(4), v: new Float64Array(4) };
  const front: number[][] = [[], [], [], []];
  const back: number[][] = [[], [], [], []];
  const shadeOf = (y: number): number => 0.7 + 0.25 * smoothstep(0, 1.6, y);
  const eye = view.eye;

  for (let cy = y0; cy <= y1 + 1; cy += 1) {
    for (let cx = x0; cx <= x1 + 1; cx += 1) {
      let any = false;
      let ok = true;
      for (let k = 0; k < 4; k += 1) {
        const gx = cx + (k & 1);
        const gy = cy + (k >> 1);
        const px = clamp(gx - 1, 0, w - 1);
        const py = clamp(gy - 1, 0, h - 1);
        if (member[(py - oy) * ww + (px - ox)]) any = true;
        const depth = zAt(px, py);
        if (Number.isNaN(depth)) {
          ok = false;
          break;
        }
        const frame = gx === 0 || gx === w + 1 || gy === 0;
        corner.z[k] = depth;
        corner.t[k] = frame ? Math.min(0, thicknessAt(px, py, depth)) : thicknessAt(px, py, depth);
        corner.u[k] = gx === 0 ? -FRAME_EPS : gx === w + 1 ? 1 + FRAME_EPS : (gx - 0.5) / w;
        corner.v[k] = gy === 0 ? -FRAME_EPS : gy === h + 1 ? 1 + FRAME_EPS : (gy - 0.5) / h;
      }
      if (!any || !ok) continue;
      // A cell across a genuine depth step belongs wholly to the nearer surface. (Over-steep continuous slopes
      // were already flattened once on the shared field by limitSlant, so this fires only at real occlusions and
      // never relocates corners within a continuous surface, where per-quad moves would crack the shared rays.)
      const zMin = Math.min(corner.z[0]!, corner.z[1]!, corner.z[2]!, corner.z[3]!);
      const zMax = Math.max(corner.z[0]!, corner.z[1]!, corner.z[2]!, corner.z[3]!);
      if (zMax > zMin * EDGE_RATIO) {
        let sum = 0;
        let count = 0;
        let thin = Infinity;
        for (let k = 0; k < 4; k += 1) {
          if (corner.z[k]! <= zMin * EDGE_RATIO) {
            sum += corner.z[k]!;
            count += 1;
            thin = Math.min(thin, corner.t[k]!);
          }
        }
        for (let k = 0; k < 4; k += 1) {
          if (corner.z[k]! > zMin * EDGE_RATIO) {
            corner.z[k] = sum / count;
            corner.t[k] = Math.min(thin, 0.02);
          }
        }
      }
      let solidBack = false;
      for (let k = 0; k < 4; k += 1) {
        rayOf(view, corner.u[k]!, corner.v[k]!, ray);
        let zf: number;
        let zb: number;
        if (mass.subject) {
          // Carve the body symmetrically about the centre depth: front toward the viewer, back away, both on
          // the same painter ray so the silhouette stays registered to the picture.
          const half = Math.max(0, corner.t[k]!);
          zf = corner.z[k]! - half;
          zb = corner.z[k]! + half;
          if (half > 1e-3) solidBack = true;
        } else {
          zf = corner.z[k]!;
          zb = zf + corner.t[k]!;
          if (corner.t[k]! > 0) solidBack = true;
        }
        front[k] = [zf * ray[0], eye + zf * ray[1], zf * ray[2]];
        back[k] = [zb * ray[0], eye + zb * ray[1], zb * ray[2]];
      }
      quads.quad(front[0]!, front[1]!, front[2]!, front[3]!, 0, [1, 1, 1, 1], false);
      if (solidBack) {
        quads.quad(back[0]!, back[1]!, back[2]!, back[3]!, 1, [shadeOf(back[0]![1]!), shadeOf(back[1]![1]!), shadeOf(back[2]![1]!), shadeOf(back[3]![1]!)], true);
      }
      // Cut by the bottom of the frame above the ground: carry the form down as a plinth.
      if (cy === h && (front[2]![1]! > 0.03 || front[3]![1]! > 0.03)) {
        const drop = (p: number[]): number[] => [p[0]!, -0.06, p[2]!];
        const s: [number, number, number, number] = [0.8, 0.8, 0.62, 0.62];
        quads.quad(front[2]!, front[3]!, drop(front[2]!), drop(front[3]!), 1, s, false);
        if (solidBack) quads.quad(back[2]!, back[3]!, drop(back[2]!), drop(back[3]!), 1, s, true);
      }
    }
  }

  // What stands between ankle and head height blocks the way.
  for (const p of pixels) {
    if (comp[p] !== id) continue;
    const x = p % w;
    const y = (p - x) / w;
    rayOf(view, (x + 0.5) / w, (y + 0.5) / h, ray);
    // Collision reads the same field the front surface was built from: the slant-limited depth for other solids,
    // the picture depth for the subject (shaped elsewhere), so the walls block exactly what is drawn.
    const local = zl[(y - oy) * ww + (x - ox)] as number;
    const depth = !mass.subject && !Number.isNaN(local) ? local : (z[p] as number);
    const height = eye + depth * ray[1];
    const plinth = y === h - 1 && height > 0.03;
    if (!plinth && (height < 0.22 || height > 2.1)) continue;
    const size = Math.max(0.08, depth * T2 * 0.75);
    const t = Math.max(0, thicknessAt(x, y, depth));
    if (mass.subject) {
      // Block the way over the body's real extent: from its front (centre - half) to its back (centre + half).
      const frontZ = depth - t;
      occupy(frontZ * ray[0], frontZ * ray[2], size);
      if (t > 0.15) {
        const backZ = depth + t;
        occupy(backZ * ray[0], backZ * ray[2], size);
        for (let s = frontZ + 0.4; s < backZ; s += 0.4) occupy(s * ray[0], s * ray[2], size);
      }
      continue;
    }
    occupy(depth * ray[0], depth * ray[2], size);
    if (t > 0.3) {
      occupy((depth + t) * ray[0], (depth + t) * ray[2], size);
      for (let s = 0.4; s < t; s += 0.4) occupy((depth + s) * ray[0], (depth + s) * ray[2], size);
    }
  }

  const geometry = quads.geometry();
  if (!geometry) return null;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `mass-${id}`;
  return mesh;
}

export function buildMasses(an: Analysis, materials: Materials, occupy: Occupy): Map<number, THREE.Mesh> {
  const lists: number[][] = an.masses.map(() => []);
  for (let p = 0; p < an.comp.length; p += 1) {
    const c = an.comp[p] as number;
    if (c >= 0) lists[c]!.push(p);
    const e = an.ext[p] as number;
    if (e >= 0) lists[e]!.push(p);
  }
  const out = new Map<number, THREE.Mesh>();
  for (const mass of an.masses) {
    const material = mass.subject ? materials.subject : mass.tier === NEAR ? materials.near : materials.mid;
    const mesh = buildMass(an, mass, lists[mass.id]!, material, occupy, mass.attachedToSubject !== null);
    if (mesh) out.set(mass.id, mesh);
  }
  return out;
}

/**
 * Height of the inferred terrain: low, irregular rises far beyond the walk and outside the picture's own
 * bearings, so the horizon has a silhouette; never a bank or curtain beside the walker. Zero everywhere
 * the walker can go and everywhere inside the frame.
 */
export function terrainHeight(an: Analysis, layout: Layout, x: number, z: number): number {
  if (an.kind !== 'open') return 0;
  const azimuth = Math.abs(Math.atan2(x, -z));
  const side = smoothstep(layout.edge + 0.25, layout.edge + 0.9, azimuth);
  if (side <= 0) return 0;
  const fromWalk = Math.hypot(x - layout.walkCentre[0], z - layout.walkCentre[1]) - layout.walkRadius;
  const out = smoothstep(14, 70, fromWalk);
  if (out <= 0) return 0;
  const n = 0.65 * valueNoise(x / 41 + 7.3, z / 41 - 2.1, 3) + 0.35 * valueNoise(x / 14, z / 14, 5);
  return side * out * Math.min(0.04 * Math.hypot(x, z), 8) * n * n * 1.6;
}

export function buildGround(an: Analysis, layout: Layout, material: THREE.Material): THREE.Mesh {
  const rings = 56;
  const segments = 144;
  const R = layout.shellRadius * 1.002;
  const position: number[] = [];
  const index: number[] = [];
  for (let k = 0; k <= rings; k += 1) {
    const r = R * Math.pow(k / rings, 2.1);
    for (let s = 0; s <= segments; s += 1) {
      const a = (s / segments) * Math.PI * 2;
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r;
      position.push(x, terrainHeight(an, layout, x, z), z);
    }
  }
  const row = segments + 1;
  for (let k = 0; k < rings; k += 1) {
    for (let s = 0; s < segments; s += 1) {
      const a = k * row + s;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      if (k > 0) index.push(a, b, c);
      index.push(b, d, c);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'ground';
  return mesh;
}

export function buildShell(an: Analysis, layout: Layout, material: THREE.Material): THREE.Mesh {
  let geometry: THREE.BufferGeometry;
  const R = layout.shellRadius;
  if (an.kind === 'open') {
    geometry = new THREE.SphereGeometry(R, 72, 28, 0, Math.PI * 2, 0, Math.PI / 2 + 0.12);
  } else {
    const H = layout.ceiling;
    const profile = [
      new THREE.Vector2(R, -0.3),
      new THREE.Vector2(R, H * 0.62),
      new THREE.Vector2(R * 0.985, H * 0.82),
      new THREE.Vector2(R * 0.93, H * 0.97),
      new THREE.Vector2(R * 0.8, H * 1.07),
      new THREE.Vector2(R * 0.5, H * 1.15),
      new THREE.Vector2(0.001, H * 1.18),
    ];
    geometry = new THREE.LatheGeometry(profile, 80);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = an.kind === 'open' ? 'sky' : 'room';
  return mesh;
}

/**
 * A sparse scatter of soft, rounded solids (stones, tufts, low growth) in the
 * picture's own ground and object colours, in the bearings the picture does
 * not show, so that turning round there is ground to stand on and something
 * to walk to. Never inside the picture's own view from the start; never in a
 * room (nothing is invented indoors).
 */
export interface Motif {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export function buildScatter(
  an: Analysis,
  layout: Layout,
  material: THREE.Material,
  palette: THREE.Color[],
  seed: number,
  free: (x: number, z: number) => boolean,
  occupy: Occupy,
  small: boolean,
): { mesh: THREE.Mesh | null; motifs: Motif[] } {
  const motifs: Motif[] = [];
  if (an.kind !== 'open' || !an.wild || palette.length === 0) return { mesh: null, motifs };
  const target = small ? 12 : 20;
  const reach = Math.min(layout.walkRadius * 1.5, 55);
  const lum = (c: THREE.Color): number => 0.3 * c.r + 0.59 * c.g + 0.11 * c.b;
  // Darker and middle tones of the picture read as solid things; its brightest tone is usually light, not matter.
  // A near-black tone is a shadow, not a material.
  const sorted = [...palette].sort((a, b) => lum(a) - lum(b));
  const lit = sorted.filter((c) => lum(c) > 0.03);
  const tones = (lit.length >= 2 ? lit : sorted).slice(0, Math.max(1, (lit.length >= 2 ? lit : sorted).length - 1));
  const placed: { x: number; z: number; r: number; tone: number }[] = [];
  for (let k = 0; k < 600 && placed.length < target; k += 1) {
    const a = (hash2(k, 1, seed) * 2 - 1) * Math.PI;
    if (Math.abs(a) < layout.edge + 0.3) continue;
    const r = 4.5 + Math.pow(hash2(k, 2, seed), 0.85) * (reach - 4.5);
    const x = Math.sin(a) * r + layout.walkCentre[0] * 0.3;
    const z = -Math.cos(a) * r;
    const size = (0.35 + 0.85 * hash2(k, 3, seed) ** 2) * (1 + r / 40);
    if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + size + 2.6)) continue;
    const inWalk = Math.hypot(x - layout.walkCentre[0], z - layout.walkCentre[1]) < layout.walkRadius;
    if (inWalk && !free(x, z)) continue;
    const tone = Math.floor(hash2(k, 4, seed) * tones.length);
    placed.push({ x, z, r: size, tone });
    // Now and then a small group, so the scatter has places rather than single dots.
    if (hash2(k, 5, seed) < 0.35) {
      for (let j = 0; j < 2; j += 1) {
        const b = hash2(k, 6 + j, seed) * Math.PI * 2;
        const cx = x + Math.cos(b) * (size + 0.6);
        const cz = z + Math.sin(b) * (size + 0.6);
        if (!inWalk || free(cx, cz)) placed.push({ x: cx, z: cz, r: size * (0.4 + 0.3 * hash2(k, 8 + j, seed)), tone: (tone + j + 1) % tones.length });
      }
    }
  }
  if (placed.length === 0) return { mesh: null, motifs };
  // A smooth unit sphere (the icosphere's shared corners welded, so it shades round, not faceted).
  const ico = new THREE.IcosahedronGeometry(1, small ? 2 : 3);
  const raw = ico.getAttribute('position');
  const weld = new Map<string, number>();
  const unitPos: number[] = [];
  const unitIndex: number[] = [];
  for (let i = 0; i < raw.count; i += 1) {
    const key = `${raw.getX(i).toFixed(4)},${raw.getY(i).toFixed(4)},${raw.getZ(i).toFixed(4)}`;
    let at = weld.get(key);
    if (at === undefined) {
      at = unitPos.length / 3;
      weld.set(key, at);
      unitPos.push(raw.getX(i), raw.getY(i), raw.getZ(i));
    }
    unitIndex.push(at);
  }
  ico.dispose();
  const up = { count: unitPos.length / 3, getX: (i: number) => unitPos[i * 3] as number, getY: (i: number) => unitPos[i * 3 + 1] as number, getZ: (i: number) => unitPos[i * 3 + 2] as number };
  const position: number[] = [];
  const colour: number[] = [];
  const index: number[] = [];
  placed.forEach((p, m) => {
    const flat = 0.42 + 0.38 * hash2(m, 11, seed);
    const stretch = 0.8 + 0.45 * hash2(m, 12, seed);
    const turn = hash2(m, 13, seed) * Math.PI * 2;
    const ct = Math.cos(turn);
    const st = Math.sin(turn);
    const height = p.r * flat;
    const base = terrainHeight(an, layout, p.x, p.z) - 0.18 * height;
    const tone = tones[p.tone] as THREE.Color;
    const offset = position.length / 3;
    for (let i = 0; i < up.count; i += 1) {
      let vx = up.getX(i);
      let vy = up.getY(i);
      let vz = up.getZ(i);
      const bump = 1 + 0.42 * (valueNoise(vx * 1.7 + m * 3.1, vz * 1.7 + vy * 1.3, seed + m) - 0.5) + 0.12 * (valueNoise(vx * 4.1, vy * 4.1 + vz * 2.3, seed + 7 * m) - 0.5);
      vx *= bump * p.r * stretch;
      vz *= bump * p.r;
      vy = Math.max(vy, -0.35) * bump * height;
      const rx = vx * ct - vz * st;
      const rz = vx * st + vz * ct;
      position.push(p.x + rx, base + height * 0.35 + vy, p.z + rz);
      const shade = (0.72 + 0.34 * clamp(up.getY(i) * 0.5 + 0.5, 0, 1)) * (0.9 + 0.2 * valueNoise(vx * 2.3, vz * 2.3, seed + 31 * m));
      colour.push(tone.r * shade, tone.g * shade, tone.b * shade);
    }
    for (const i of unitIndex) index.push(offset + i);
    motifs.push({ x: p.x, z: p.z, radius: p.r * Math.max(1, stretch), height: height * 1.35 });
    occupy(p.x, p.z, p.r * Math.max(1, stretch) * 0.9);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setIndex(position.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'motifs';
  return { mesh, motifs };
}

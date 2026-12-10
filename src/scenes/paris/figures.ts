import * as THREE from 'three';
import { BAKED, CAL, PAL, ROAD_Y, TILES, ray, rgb } from './calib';
import { Geo } from './geo';
import type { Navigation } from './layout';
import { paintMaterial } from './paint';
import { STREETFOLK, buildStreetfolk } from './streetfolk';
import type { GroundBuild } from './ground';
import type { TexName, Textures } from './assets';

/**
 * People as closed volumes.
 *
 * tools/bake.py reduces each painted body part to scanlines [row, left, right] at a
 * known depth.  Every scanline becomes an elliptical ring (width from the canvas,
 * thickness from a per-part ratio), the rings are lofted and capped, and the
 * painter's own marks are projected onto the side he saw.  The side he did not see
 * carries an authored plate (backs of the couple, face and shirt front of the
 * passer-by), so the figures can be walked around.  Feet and lower legs that the
 * frame cut off are modelled.
 */
interface Part {
  fig: string;
  name: string;
  d: number;
  zoff: number;
  ratio: number;
  minHalf: number;
  maxHalf: number;
  tile: string;
  rows: number[][];
}
const PARTS = BAKED.parts as unknown as Part[];

export function partsOf(fig: string): Part[] {
  return PARTS.filter((p) => p.fig === fig);
}

/** Loft one part.  Returns the ground point under its last ring. */
function loft(g: Geo, p: Part, segs: number, stride = 1, col = new THREE.Color(1, 1, 1)): THREE.Vector3 {
  const d = p.d - p.zoff;
  const rings: THREE.Vector3[][] = [];
  const last = p.rows.length - 1;
  let foot = new THREE.Vector3();
  for (let i = 0; i <= last; i++) {
    if (i % stride !== 0 && i !== last) continue;
    const [y, xl, xr] = p.rows[i];
    const c = ray((xl + xr) / 2, y, d);
    const a = Math.max((((xr - xl) / 2) / CAL.f) * d, 0.003);
    const b = Math.max(Math.min(a * p.ratio, p.maxHalf), Math.min(p.minHalf, a * 1.4));
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < segs; j++) {
      const t = (j / segs) * Math.PI * 2;
      ring.push(new THREE.Vector3(c.x + a * Math.cos(t), c.y, c.z + b * Math.sin(t)));
    }
    rings.push(ring);
    foot = c;
  }
  if (rings.length >= 2) g.rings(rings, col, true, true);
  return foot;
}

/** Registered meshes keep their paint when moved or cloned. */
export function registered(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.setAttribute('paintPos', geo.getAttribute('position').clone());
  geo.setAttribute('paintNrm', geo.getAttribute('normal').clone());
  return geo;
}

export interface FigureSet {
  group: THREE.Group;
  materials: THREE.Material[];
  /** registered templates that extras.ts re-poses elsewhere in the block */
  templates: Record<string, THREE.Object3D>;
  hatTop: THREE.Vector3;
  /** where the canvas shows distant walkers (road level) */
  farSpots: FarSpot[];
}
export interface FarSpot {
  name: string;
  x: number;
  z: number;
}

export function buildFigures(tex: Textures, ground: GroundBuild, { addObstacle }: Navigation): FigureSet {
  const group = new THREE.Group();
  group.name = 'figures';
  const materials: THREE.Material[] = [];
  const templates: Record<string, THREE.Object3D> = {};
  const farSpots: FarSpot[] = [];

  const tile = (name: string): { plate: THREE.Texture; box: number[] } => ({ plate: tex[name as TexName], box: TILES[name].box });
  const mesh = (g: Geo, mat: THREE.Material, name: string, parent: THREE.Object3D = group): THREE.Mesh => {
    const m = new THREE.Mesh(registered(g.build()), mat);
    m.name = name;
    m.castShadow = true;
    m.matrixAutoUpdate = false;
    parent.add(m);
    return m;
  };
  const fig = (name: string): THREE.Group => {
    const g = new THREE.Group();
    g.name = name;
    group.add(g);
    templates[name] = g;
    return g;
  };
  const plain = paintMaterial({ tex, vertexColors: true, brush: 0.22, brushScale: 3.1 });
  materials.push(plain);

  // ---- the man -----------------------------------------------------------------
  {
    const G = fig('man');
    const body = paintMaterial({ tex, ...tile('fig_man'), back: tex.fig_man_back, mode: 'both', attr: true, light: 0.42, brush: 0.05 });
    const hatMat = paintMaterial({ tex, ...tile('fig_man'), mode: 'through', attr: true, light: 0.42, backDim: 0.92, brush: 0.05 });
    const handMat = paintMaterial({ tex, ...tile('fig_hand'), mode: 'through', attr: true, light: 0.5, backDim: 0.9, brush: 0.03 });
    materials.push(body, hatMat, handMat);
    const gb = new Geo();
    const gh = new Geo();
    const gd = new Geo();
    const feet: THREE.Vector3[] = [];
    for (const p of partsOf('man')) {
      if (p.name === 'hat' || p.name === 'brim') loft(gh, p, 22);
      else if (p.name === 'hand') loft(gd, p, 10);
      else {
        const f = loft(gb, p, p.name === 'torso' ? 26 : 16);
        if (p.name.startsWith('leg')) feet.push(f);
      }
    }
    mesh(gb, body, 'man:body', G);
    mesh(gh, hatMat, 'man:hat', G);
    mesh(gd, handMat, 'man:hand', G);
    // shoes below the frame's edge: he walks toward the painter
    const gs = new Geo();
    for (const f of feet) shoe(gs, f.x, f.z, 0, 1, 0);
    mesh(gs, plain, 'man:shoes', G);
    const cx = (feet[0].x + feet[1].x) / 2;
    ground.blob(cx, -2.72, 0.5, 0.36, 0.42);
    for (const f of feet) ground.blob(f.x, f.z + 0.05, 0.17, 0.22, 0.4);
    addObstacle(cx - 0.02, -2.75, 0.45);
  }

  // ---- the woman ----------------------------------------------------------------
  {
    const G = fig('woman');
    // vertex colour is the fabric under the paint: where the source plate ends (hem, underside) the cloth stays dark, never white
    const body = paintMaterial({ tex, ...tile('fig_woman'), back: tex.fig_woman_back, mode: 'both', attr: true, light: 0.42, brush: 0.05, vertexColors: true });
    materials.push(body);
    const gb = new Geo();
    let base = new THREE.Vector3();
    const dress = rgb(PAL.dressDark, 0.8);
    for (const p of partsOf('woman')) {
      const f = loft(gb, p, p.name === 'skirt' || p.name === 'torso' ? 28 : 16, 1, p.name === 'skirt' ? dress : rgb(PAL.dress, 0.8));
      if (p.name === 'skirt') base = f;
    }
    mesh(gb, body, 'woman:body', G);
    ground.blob(base.x, base.z, 0.62, 0.52, 0.46);
    addObstacle(base.x, -2.85, 0.5);
  }

  // ---- the passer-by cropped by the frame ------------------------------------------
  {
    const G = fig('passerby');
    // dark coat fallback under the paint, so the cut hem never shows white
    const body = paintMaterial({ tex, ...tile('fig_passerby'), back: tex.fig_passerby_back, mode: 'both', attr: true, light: 0.42, brush: 0.05, vertexColors: true });
    const hatMat = paintMaterial({ tex, ...tile('fig_passerby'), mode: 'through', attr: true, light: 0.42, backDim: 0.95, brush: 0.05 });
    materials.push(body, hatMat);
    const gb = new Geo();
    const gh = new Geo();
    let hem = new THREE.Vector3();
    const coat = rgb(PAL.passerCoat, 1.2);
    for (const p of partsOf('passerby')) {
      if (p.name === 'hat' || p.name === 'brim') loft(gh, p, 22);
      else {
        const f = loft(gb, p, p.name === 'torso' ? 26 : 14, 1, coat);
        if (p.name === 'torso') hem = f;
      }
    }
    mesh(gb, body, 'passerby:body', G);
    mesh(gh, hatMat, 'passerby:hat', G);
    // the frame cuts him at the knee: trousers and shoes are authored, walking away from the painter
    const gl = new Geo();
    const trouser = rgb(PAL.trouser, 0.62);
    for (const s of [-1, 1]) {
      const x = hem.x + s * 0.095;
      const z = hem.z + s * 0.05;
      gl.tube(
        [new THREE.Vector3(x, hem.y + 0.12, z), new THREE.Vector3(x, 0.3, z - s * 0.01), new THREE.Vector3(x, 0.06, z - s * 0.02)],
        [0.088, 0.078, 0.066],
        trouser,
        10,
        false,
        true,
      );
      shoe(gl, x, z - 0.02 - s * 0.02, 0, -1, 0);
      ground.blob(x, z - 0.06, 0.17, 0.22, 0.4);
    }
    mesh(gl, plain, 'passerby:legs', G);
    ground.blob(hem.x, hem.z, 0.5, 0.36, 0.4);
    addObstacle(hem.x, hem.z, 0.4);
  }

  // ---- walkers in the road: one shared strip plate; the far crowd is modelled (streetfolk.ts) ----
  {
    const mid = paintMaterial({ tex, ...tile('fig_mid'), mode: 'through', attr: true, light: 0.45, backDim: 0.9, brush: 0.04 });
    materials.push(mid);
    const modelled: readonly string[] = STREETFOLK;
    const names = [...new Set(PARTS.map((p) => p.fig))].filter((n) => !['man', 'woman', 'passerby'].includes(n) && !modelled.includes(n));
    for (const n of names) {
      const G = fig(n);
      const g = new Geo();
      const ps = partsOf(n);
      const far = ps[0].d > 12;
      let lowest = new THREE.Vector3(0, 1e9, 0);
      for (const p of ps) {
        const f = loft(g, p, far ? 8 : 14, far ? 2 : 1);
        if (f.y < lowest.y) lowest = f;
      }
      const m = mesh(g, mid, n + ':body', G);
      m.castShadow = !far;
      ground.blob(lowest.x, lowest.z, 0.42, 0.42 * 0.7, far ? 0.3 : 0.42, ROAD_Y);
      if (ps[0].d < 20) addObstacle(lowest.x, -ps[0].d, 0.42);
    }
    // far pedestrians and the coachman as real bodies at the painter-projected spots
    const folk = buildStreetfolk(plain, ground);
    for (const [n, G] of Object.entries(folk)) {
      group.add(G);
      templates[n] = G;
    }
  }

  const hat = partsOf('man').find((p) => p.name === 'hat')!;
  const hatTop = ray(1004, hat.rows[0][0], hat.d);
  return { group, materials, templates, hatTop, farSpots };
}

/** A plain leather shoe: toe along (dx, dz). */
function shoe(g: Geo, x: number, z: number, y: number, dz: number, dx: number): void {
  const col = rgb([26, 27, 31]);
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len;
  const uz = dz / len;
  const path: THREE.Vector3[] = [];
  const radii: number[] = [];
  const prof: [number, number, number][] = [
    [-0.1, 0.05, 0.036],
    [-0.06, 0.05, 0.05],
    [0.02, 0.042, 0.05],
    [0.1, 0.034, 0.046],
    [0.16, 0.026, 0.036],
    [0.185, 0.02, 0.018],
  ];
  for (const [t, h, r] of prof) {
    path.push(new THREE.Vector3(x + ux * t, y + h, z + uz * t));
    radii.push(r);
  }
  g.tube(path, radii, col, 8, true, true, 0.8, new THREE.Vector3(0, 1, 0));
}

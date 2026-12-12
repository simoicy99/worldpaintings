import * as THREE from 'three';
import { artUrl, type AtelierContext } from '../../atelier';
import { carve, metresPerPx, type Carved } from './carve';
import type { Painting } from './paint';
import { SITTER, SRC } from './plan';
import { CRESCENT, fillIndex, HAIR, HEAD, insidePx } from './traces';

/**
 * Madame Gautreau's head, measured on the canvas (source pixels of the 861 x 1650 crop).
 *
 * The painter sees it in pure profile, nose to image right: the crown of the skull under the swept
 * hair at y 215 (the chignon rises above it to 193), the chin at 387, the ear at 403. Her face
 * points along +X, a hair away from the painter, the chin lifted a little.
 */
export const HEAD_PX = {
  /** crown of the skull at the hair's surface, excluding the chignon */
  crown: [420, 215] as [number, number],
  chin: [478, 387] as [number, number],
} as const;

/** study-sheet pixels per canvas pixel at the sitter (bake_figure_head.py) */
const SHEET_PER_CANVAS = 3.1;

/** her head's own frame in the world */
export function headFrame(a: AtelierContext): { center: THREE.Vector3; facing: THREE.Vector3; height: number; bow: number } {
  const D = SITTER.depth;
  const cx = (HEAD_PX.crown[0] + HEAD_PX.chin[0]) / 2;
  const cy = (HEAD_PX.crown[1] + HEAD_PX.chin[1]) / 2;
  const center = a.pixel(cx / SRC.w, cy / SRC.h, D);
  // perpendicular to the painter's ray through the head, turned 2 degrees away from him (her far
  // eye never shows past the bridge of the nose)
  const ray = center.clone().sub(a.eye).setY(0).normalize();
  const side = new THREE.Vector3(-ray.z, 0, ray.x);
  const facing = side.applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.035).normalize();
  const height = (HEAD_PX.chin[1] - HEAD_PX.crown[1]) * metresPerPx(D);
  return { center, facing, height, bow: -0.05 };
}

/* ----- the shared portrait renderer (src/atelier/portrait), when it is present ----- */

interface PortraitPlacement {
  name: string;
  variant: string;
  center: THREE.Vector3;
  facing: THREE.Vector3;
  height: number;
  bow?: number;
}
interface Portraits {
  add(parent: THREE.Object3D, o: PortraitPlacement): THREE.Object3D;
  dispose(): void;
  readonly quality?: string;
}
interface PortraitModule {
  loadPortraits(scene?: string): Promise<Portraits>;
  /** the variants the installed pack actually carries */
  PORTRAIT_VARIANTS?: readonly string[];
}

// a glob, not an import: the module is built separately and may not exist in this checkout yet
const PORTRAIT_MODULES = import.meta.glob<PortraitModule>(['../../atelier/portrait/index.ts', '../../atelier/portrait.ts']);

const PORTRAIT_TIMEOUT_MS = 20000;
/** her own head in the shared pack; no other variant may stand in for it */
const VARIANT = 'gautreau';

function timed<T>(p: Promise<T>, ms: number, late: (v: T) => void): Promise<T> {
  let expired = false;
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      expired = true;
      reject(new Error(`portrait: no answer in ${ms} ms`));
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        if (expired) late(v);
        else resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export interface PortraitHead {
  object: THREE.Object3D;
  /** whether the renderer brought its own crescent pin */
  hasCrescent: boolean;
  dispose(): void;
}

/**
 * Her head from the shared portrait renderer, or null. Only her own painted Gautreau head is taken:
 * while the pack does not carry it (the renderer would substitute a generic head), or when its
 * assets failed and it would only show an anonymous placeholder, the scene keeps its Sargent head.
 */
export async function loadPortraitHead(a: AtelierContext, parent: THREE.Object3D): Promise<PortraitHead | null> {
  const load = Object.values(PORTRAIT_MODULES)[0];
  if (!load) return null;
  let portraits: Portraits | null = null;
  let object: THREE.Object3D | null = null;
  try {
    const mod = await timed(load(), PORTRAIT_TIMEOUT_MS, () => undefined);
    if (typeof mod.loadPortraits !== 'function') return null;
    if (!mod.PORTRAIT_VARIANTS?.includes(VARIANT)) {
      console.info(`madame-x: the shared portrait pack has no '${VARIANT}' head yet; keeping the scene's Sargent head`);
      return null;
    }
    portraits = await timed(mod.loadPortraits('madame-x'), PORTRAIT_TIMEOUT_MS, (late) => late.dispose());
    if (portraits.quality === 'placeholder') throw new Error('portrait: only the anonymous placeholder is available');
    const f = headFrame(a);
    object = portraits.add(parent, { name: 'madame-x:head', variant: VARIANT, center: f.center, facing: f.facing, height: f.height, bow: f.bow });
    const got = (object.userData.portrait as { variant?: string } | undefined)?.variant;
    if (got !== undefined && got !== VARIANT) throw new Error(`portrait: asked for '${VARIANT}', given '${got}'`);
    let meshes = 0;
    let hasCrescent = false;
    object.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry?.getAttribute('position')?.count) meshes++;
      if (/crescent|hairpin|pin/i.test(o.name)) hasCrescent = true;
    });
    if (!meshes) throw new Error('portrait: the gautreau head came back empty');
    const p = portraits;
    return { object, hasCrescent, dispose: () => p.dispose() };
  } catch (error) {
    console.warn('madame-x: sculpted head in place of the portrait renderer', error);
    object?.removeFromParent();
    try {
      portraits?.dispose();
    } catch {
      /* already released */
    }
    return null;
  }
}

/* ----- the sculpted head: used when the shared renderer is absent ----- */

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** an ellipsoid's half width (metres) through source pixel (x, y), on the head's mid-plane */
type Lobe = [cx: number, cy: number, ax: number, ay: number, c: number];
const LOBES: Lobe[] = [
  // cranium under the swept hair
  [405, 272, 80, 80, 0.071],
  // the hair swept back over the occiput into the coils at the nape
  [350, 282, 48, 76, 0.062],
  // the chignon's twist on top
  [372, 224, 42, 32, 0.05],
  // cheekbones, cheeks and the jaw
  [446, 328, 48, 54, 0.062],
  [425, 366, 38, 26, 0.054],
  // the top of the neck under the skull
  [392, 378, 34, 40, 0.05],
];

/** half width of her head, ear to ear, through source pixel (x, y) */
export function headHalfWidth(x: number, y: number): number {
  let s = 0;
  for (const [cx, cy, ax, ay, c] of LOBES) {
    const q = 1 - ((x - cx) / ax) ** 2 - ((y - cy) / ay) ** 2;
    if (q > 0) s += (c * Math.sqrt(q)) ** 6;
  }
  // soft union of the lobes; the nose, lips and chin keep a narrow bridge of their own
  const w = s ** (1 / 6);
  const bridge = 0.011 + 0.006 * smooth(470, 440, x);
  return Math.max(w, bridge);
}

/** the study sheet's front and back of her head (bake_figure_head.py), or null */
function loadHeadAtlas(): Promise<THREE.Texture | null> {
  return new THREE.TextureLoader()
    .loadAsync(artUrl('madame-x', 'figure-head.webp'))
    .then((t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 4;
      return t;
    })
    .catch((e) => {
      console.warn('madame-x: no study sheet for the sculpted head', e);
      return null;
    });
}

export interface SculptedHead {
  carved: Carved;
  mesh: THREE.Mesh;
  dispose(): void;
}

export async function buildSculptedHead(a: AtelierContext, paint: Painting, id: number, parent: THREE.Object3D): Promise<SculptedHead> {
  const D = SITTER.depth;
  const skin = fillIndex('skin');
  const hair = fillIndex('hair');
  const head = carve(a, {
    name: 'madame-x:head',
    outline: HEAD,
    cell: 3,
    mid: () => D,
    front: (u, v) => headHalfWidth(u * SRC.w, v * SRC.h),
    back: (u, v) => headHalfWidth(u * SRC.w, v * SRC.h),
    // the profile turns quickly into the broad face; the skull and hair round over more slowly
    round: (u) => 0.014 + 0.016 * smooth(470, 400, u * SRC.w),
    fill: (u, v) => (insidePx(HAIR, u * SRC.w, v * SRC.h) ? hair : skin),
  });
  const atlas = await loadHeadAtlas();
  const f = headFrame(a);
  const material = paint.material(id, {
    mirror: true,
    facing: [0.32, 0.55],
    head: atlas ? { atlas, center: f.center, facing: f.facing, up: new THREE.Vector3(0, 1, 0), scale: metresPerPx(D) / SHEET_PER_CANVAS } : undefined,
  });
  const mesh = new THREE.Mesh(head.geometry, material);
  mesh.name = 'madame-x:head';
  mesh.castShadow = true;
  parent.add(mesh);
  return { carved: head, mesh, dispose: () => atlas?.dispose() };
}

/* ----- the crescent pin ----- */

/** A jewelled crescent, horns up, its plane square to her facing and tipped toward the painter. */
export function buildCrescent(a: AtelierContext, parent: THREE.Object3D, facing: THREE.Vector3): THREE.Mesh {
  const D = SITTER.depth;
  const at = a.pixel(CRESCENT[0] / SRC.w, CRESCENT[1] / SRC.h, D);
  const up = new THREE.Vector3(0, 1, 0);
  const n = facing.clone().applyAxisAngle(up, 0.75).normalize();
  const e1 = new THREE.Vector3().crossVectors(up, n).normalize();
  const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
  const R = 0.0082;
  const rings = 28;
  const sides = 8;
  const pos: number[] = [];
  const idx: number[] = [];
  const th0 = -Math.PI / 2 - 2.05;
  const th1 = -Math.PI / 2 + 2.05;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const th = th0 + (th1 - th0) * t;
    // a crescent: full at the bottom, tapering to the horns
    const r = 0.0005 + 0.0024 * Math.sin(Math.PI * t) ** 0.8;
    const c = at.clone().addScaledVector(e1, Math.cos(th) * R).addScaledVector(e2, Math.sin(th) * R + 0.004);
    const radial = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
    for (let j = 0; j < sides; j++) {
      const ph = (j / sides) * Math.PI * 2;
      const p = c.clone().addScaledVector(radial, Math.cos(ph) * r).addScaledVector(n, Math.sin(ph) * r * 0.7);
      pos.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a0 = i * sides + j;
      const a1 = i * sides + ((j + 1) % sides);
      const b0 = a0 + sides;
      const b1 = a1 + sides;
      idx.push(a0, b0, a1, a1, b0, b1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = a.material('#efe7d2');
  m.metalness = 0.55;
  m.roughness = 0.22;
  m.emissive = new THREE.Color('#4a4436');
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'madame-x:crescent-pin';
  parent.add(mesh);
  return mesh;
}

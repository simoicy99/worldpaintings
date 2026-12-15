import * as THREE from 'three';
import type { WalkableWorld, WorldFactory } from '../world';
import { buildOutdoorShell, buildRoom, type Room } from './environment';
import { buildTree, type TreeStyle } from './flora';
import { Kit, type Vec3 } from './kit';
import { Nav } from './nav';
import { Painter } from './painter';
import { dilate, fillPolygon, inpaint, meanColor, type Outline } from './raster';
import { convexHull, reliefGeometry, type ReliefShape } from './relief';
import { CLOTH_NODES, makeGrain, painterUniforms, reliefMaterial, studyHorizon, type ClothPaint, type ShaderShared } from './shaders';
import { loadSky, skyUniforms } from './sky';
import { registerSurround, surroundComposite, surroundGuide, surroundRect, type SurroundRect } from './surround';
import { underfoot } from './underfoot';

export type { TreeStyle } from './flora';
export type { ReliefShape } from './relief';

/**
 * A painting world described for the atelier.
 *
 * Coordinates: +X right, -Z forward, Y up, metres; the painter stands at
 * x = z = 0 on height(0, 0). Image coordinates (u, v) are normalised over the
 * original with the origin at the TOP LEFT. Depths are positive forward
 * distances from the painter's plane (z = 0).
 */
export interface AtelierSpec {
  /** folder under public/art/<id>/ holding original.jpg (+ optional left/right/back.webp) */
  id: string;
  /** painter's eye height above the ground at the origin, metres */
  eye: number;
  /** vertical field of view of the original, degrees */
  fov: number;
  /** painter's pitch, degrees, positive looking up */
  pitch: number;
  kind: 'outdoor' | 'canopy' | 'interior';
  /** zenith, horizon, low (outdoor sky; for interiors: ceiling, wall, lower wall) */
  sky: [string, string, string];
  /** floor/ground colours: average and shade */
  floor: [string, string];
  /** normalised image row (top-left origin) where the floor meets the distant/back view */
  horizon: number;
  /** walk limit: radius around the painter, metres */
  range: number;
  /** forward distance of the distant painted environment (outdoor far wall), metres */
  depth: number;
  /** interior: forward distance of the back wall, metres (defaults to depth) */
  backWall?: number;
  /** outdoor, opt-in: tall crowns break through the top edge of the views into the open sky */
  canopyEdge?: boolean;
  /** outdoor, opt-in: a storm's dark top dissolves gradually into the painted sky (no hard cut-off) */
  stormEdge?: boolean;
  /** ground height; defaults to flat 0 */
  height?: (x: number, z: number) => number;
  /** optional refinement of navigation: return false where walking is not allowed */
  bounded?: (x: number, z: number) => boolean;
  /** direction toward the key light (need not be normalised) */
  cast?: [number, number, number];
  /** author the world's own volumes; runs after the original is decoded and before the plate is cleaned */
  build: (a: AtelierContext) => void;
  /** optional scene GLSL `vec3 landscape(vec3 c, vec3 d)` for the outdoor ground and far field (see envMaterial) */
  landscape?: string;
  /** additive, interior only: ceiling height above the floor at the painter, metres */
  ceiling?: number;
  /** additive, interior only: half width of the room, metres (defaults to the frame width at the back wall) */
  roomHalfWidth?: number;
  /**
   * additive, outdoor only, off unless given: continuity of the far field outside the canvas
   * (shaders.ts, "continuity"). One sky for every direction instead of each view's own continuation,
   * a sloped hand-over from the front range to the side studies, and a side study's repeat of the
   * painting's own pale range cleared to that sky. The canvas and the walk are not touched.
   */
  continuity?: {
    /** sunlit and shaded cloud colours of the continuous sky */
    cloud: string;
    shade: string;
    /** [left, right] study: fraction of its width, from the edge beside the front view, cleared of a repeated pale range (0: none) */
    clearRange?: [number, number];
  };
}

/** Hand-traced painted object made into a closed static volume. */
export interface ReliefOptions {
  name: string;
  /** closed contour in native (u, v), top-left origin */
  outline: [number, number][];
  /** forward depth of the painted plane of the object, metres */
  depth: number;
  /** total front-to-back thickness, metres (> 0) */
  thickness: number;
  /** lit colour of the closed side/back */
  color: string;
  shape?: ReliefShape;
  /** fraction (0..1) of the thickness in front of the painted plane; defaults by shape */
  relief?: number;
  /** stands on the ground: its lower body blocks walking (default true) */
  base?: boolean;
}

export interface AtelierContext {
  /** root of the world; everything the atelier builds lives below it */
  scene: THREE.Group;
  /** a new, freely modifiable kit material (shares the kit shader program) */
  material(color: string): THREE.MeshStandardMaterial;
  /** point on the painter's ray through (u, v) at forward depth `depth` metres */
  pixel(u: number, v: number, depth: number): THREE.Vector3;
  /** where the painter's ray through (u, v) meets the terrain; clamped to the far rim (or back wall) */
  fromGround(u: number, v: number): THREE.Vector3;
  /** landmark `id` at WORLD point p, parented to `parent` (the feature it names) */
  mark(id: string, parent: THREE.Object3D, p: THREE.Vector3): void;
  /** named group attached to the scene */
  group(name: string): THREE.Group;
  /** box / ellipsoid / limb take coordinates local to `parent` (default the scene root = world). Materials are shared per colour. */
  box(name: string, center: Vec3, size: Vec3, color: string, parent?: THREE.Object3D): THREE.Mesh;
  ellipsoid(name: string, center: Vec3, radii: Vec3, color: string, parent?: THREE.Object3D): THREE.Mesh;
  limb(name: string, start: Vec3, end: Vec3, rStart: number, rEnd: number, color: string, parent?: THREE.Object3D): THREE.Mesh;
  /** circular obstacle (radius in metres, body clearance is added) */
  block(x: number, z: number, radius: number): void;
  /** axis-aligned rectangular obstacle */
  rectBlock(x0: number, z0: number, x1: number, z1: number): void;
  /** painted object as a closed volume; its outline is also erased from the background paint */
  relief(o: ReliefOptions): THREE.Group;
  /** ground ribbon through x/z points, draped on the terrain */
  path(name: string, points: [number, number][], width: number, color: string): void;
  /** modelled tree standing on the terrain at (x, z); blocks its trunk */
  tree(name: string, x: number, z: number, height: number, color: string, style?: TreeStyle): THREE.Group;

  /* ----- additive helpers ----- */
  /** erase an outline from the background paint without making a relief (pad in source pixels) */
  erase(outline: [number, number][], pad?: number): void;
  /** rendered terrain height (equals height(x, z) inside the walk area) */
  ground(x: number, z: number): number;
  /** decoded original size */
  readonly size: { width: number; height: number; aspect: number };
  /** the painter's eye in world coordinates */
  readonly eye: THREE.Vector3;
  /** image point (top-left origin) of a world point, or null behind the painter */
  project(p: THREE.Vector3): { u: number; v: number } | null;
  /** the decoded original as an sRGB texture (owned by the atelier) */
  readonly original: THREE.Texture;
}

const DEG = Math.PI / 180;

/** Resolves a public asset against the deployed base (GitHub Pages sub-path, query strings ignored). */
export function artUrl(id: string, file: string): string {
  const base = import.meta.env.BASE_URL || './';
  const rel = `${base.endsWith('/') ? base : base + '/'}art/${id}/${file}`;
  return typeof document !== 'undefined' ? new URL(rel, document.baseURI).href : rel;
}

function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  img.src = url;
  return img.decode().then(() => img);
}

function colorTexture(img: TexImageSource, anisotropy = 8): THREE.Texture {
  const t = img instanceof HTMLCanvasElement ? new THREE.CanvasTexture(img) : new THREE.Texture(img as HTMLImageElement);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

function srgb(rgb: [number, number, number]): THREE.Color {
  return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}

/** Mean colour of the lower part of a (side) image, via a tiny canvas. */
function lowerMean(img: HTMLImageElement): THREE.Color {
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 32;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return new THREE.Color(0.5, 0.5, 0.5);
  g.drawImage(img, 0, 0, 48, 32);
  const d = g.getImageData(0, 0, 48, 32).data;
  return srgb(meanColor(d, 48, 0, 21, 48, 32));
}

/**
 * Each relief's own paint: the mean of the original inside its outline over the pixels that
 * differ from the cleaned plate there (the object, not the sky or ground its rough outline took
 * in). Its sides and back are painted with it, so no projected front can show from behind.
 */
function ownPaint(img: HTMLImageElement, plate: HTMLCanvasElement, reliefs: ReliefRecord[]): void {
  const s = Math.min(1, 192 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return;
  g.drawImage(img, 0, 0, w, h);
  const o = g.getImageData(0, 0, w, h).data;
  g.drawImage(plate, 0, 0, w, h);
  const p = g.getImageData(0, 0, w, h).data;
  const m = new Uint8Array(w * h);
  for (const r of reliefs) {
    m.fill(0);
    fillPolygon(m, w, h, r.outline, 1);
    const acc = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < m.length; i++) {
      if (!m[i]) continue;
      const d = Math.abs(o[i * 4] - p[i * 4]) + Math.abs(o[i * 4 + 1] - p[i * 4 + 1]) + Math.abs(o[i * 4 + 2] - p[i * 4 + 2]);
      const k = d > 36 ? 4 : 0; // object pixels weigh in strongly, background-like ones barely
      const wt = k + 0.05;
      acc[0] += o[i * 4] * wt;
      acc[1] += o[i * 4 + 1] * wt;
      acc[2] += o[i * 4 + 2] * wt;
      acc[3] += wt;
    }
    if (acc[3] > 0) r.own.value.copy(srgb([acc[0] / acc[3], acc[1] / acc[3], acc[2] / acc[3]]));
  }
  if (reliefs.some((r) => r.cloth)) clothPaint(o, p, w, h, reliefs);
}

/**
 * Cloth reliefs only: the garment's colour along its height. The original's pixels that belong to a
 * relief (not covered by a nearer one: an owner mask rasterised far to near, at ownPaint's size) are
 * splatted linearly into CLOTH_NODES nodes over the outline's height. Background-like pixels are
 * skipped, nodes are smoothed across neighbours, chroma is lifted a little so a cap reads apart from a
 * robe, and each node is blended toward the relief's own paint by how much it was actually seen.
 */
function clothPaint(img: Uint8ClampedArray, plate: Uint8ClampedArray, w: number, h: number, reliefs: ReliefRecord[]): void {
  const N = CLOTH_NODES;
  const owner = new Uint16Array(w * h); // 1 + index of the nearest relief over each pixel, 0 for none
  const mask = new Uint8Array(w * h);
  const far = reliefs.map((_, i) => i).sort((a, b) => reliefs[b].depth - reliefs[a].depth);
  for (const k of far) {
    mask.fill(0);
    fillPolygon(mask, w, h, reliefs[k].outline, 1);
    for (let i = 0; i < mask.length; i++) if (mask[i]) owner[i] = k + 1;
  }
  const sums = reliefs.map((r) => (r.cloth ? new Float64Array(N * 3) : null));
  const weights = reliefs.map((r) => (r.cloth ? new Float64Array(N) : null));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const k = owner[i] - 1;
      const cl = k >= 0 ? reliefs[k].cloth : undefined;
      if (!cl) continue;
      const d = Math.abs(img[i * 4] - plate[i * 4]) + Math.abs(img[i * 4 + 1] - plate[i * 4 + 1]) + Math.abs(img[i * 4 + 2] - plate[i * 4 + 2]);
      if (d <= 36) continue; // background-like: too unreliable to paint a garment with
      const [v0, v1] = cl.band;
      const t = Math.min(1, Math.max(0, ((y + 0.5) / h - v0) / Math.max(1e-6, v1 - v0))) * (N - 1);
      const j = Math.min(Math.floor(t), N - 2);
      const f = t - j;
      const S = sums[k]!;
      const W = weights[k]!;
      for (let q = 0; q < 2; q++) {
        const wt = q ? f : 1 - f;
        if (wt <= 0) continue;
        const n = j + q;
        W[n] += wt;
        for (let c = 0; c < 3; c++) S[n * 3 + c] += img[i * 4 + c] * wt;
      }
    }
  }
  const mean = new THREE.Color();
  const bin = new THREE.Color();
  for (let k = 0; k < reliefs.length; k++) {
    const r = reliefs[k];
    if (!r.cloth) continue;
    const S = sums[k]!;
    const W = weights[k]!;
    const out = r.cloth.paint.bins.value;
    let seen = 0;
    for (let n = 0; n < N; n++) {
      // 1 2 1 across neighbouring nodes: smooth, and a gap takes its colour from the nodes beside it
      let sw = 0;
      const s = [0, 0, 0];
      for (let q = -1; q <= 1; q++) {
        const m = n + q;
        if (m < 0 || m >= N) continue;
        const g = q === 0 ? 2 : 1;
        sw += g * W[m];
        for (let c = 0; c < 3; c++) s[c] += g * S[m * 3 + c];
      }
      const evidence = sw / 4;
      const conf = evidence / (evidence + 1);
      if (sw > 0) {
        const lum = (0.3 * s[0] + 0.59 * s[1] + 0.11 * s[2]) / sw;
        const boost = (v: number) => Math.max(0, Math.min(255, lum + (v / sw - lum) * 1.2));
        mean.copy(srgb([boost(s[0]), boost(s[1]), boost(s[2])]));
      }
      // little evidence leaves the relief's own paint, so an unseen node never shows as a stray colour
      bin.copy(r.own.value).lerp(mean, conf);
      out[n * 3] = bin.r;
      out[n * 3 + 1] = bin.g;
      out[n * 3 + 2] = bin.b;
      seen += conf;
    }
    r.cloth.paint.on.value = seen > 0 ? 1 : 0;
  }
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface ReliefRecord {
  depth: number;
  rank: THREE.IUniform<number>;
  outline: Outline;
  /** the object's own paint (mean of its painted pixels), for its sides and back */
  own: THREE.IUniform<THREE.Color>;
  /** cloth only: its outline's rows (normalised, top-left) and the colour nodes along them */
  cloth?: { band: [number, number]; paint: ClothPaint };
}

/**
 * Creates the world factory for a painting. The returned function matches
 * src/world.ts WorldFactory and builds asynchronously into the given scene.
 */
export function makeAtelier(spec: AtelierSpec): WorldFactory {
  return (scene: THREE.Scene) => createAtelierWorld(scene, spec);
}

async function createAtelierWorld(scene: THREE.Scene, spec: AtelierSpec): Promise<WalkableWorld> {
  const interior = spec.kind === 'interior';
  const surRect = surroundRect(spec.id);
  // (let: the decoded surround is dropped once composited, so the world's closures do not keep it)
  // the world's painted sky (three small baked files, outdoor worlds only) loads alongside
  const skyAssets = loadSky(spec.id, spec.kind);
  let [img, surImg, ...sides] = await Promise.all([
    loadImage(artUrl(spec.id, 'original.jpg')),
    surRect ? loadImage(artUrl(spec.id, 'surround.webp')).catch(() => null) : Promise.resolve(null),
    ...(['left', 'right', 'back'] as const).map((s) => loadImage(artUrl(spec.id, `${s}.webp`)).catch(() => null)),
  ]);
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  const aspect = W / H;

  const rawH = (x: number, z: number): number => {
    const y = spec.height ? spec.height(x, z) : 0;
    return Number.isFinite(y) ? y : 0;
  };
  const g0 = rawH(0, 0);
  const eyeY = g0 + spec.eye;
  const painter = new Painter(eyeY, spec.fov, spec.pitch, aspect);
  const range = Math.max(0.5, spec.range);
  const horizon = Math.min(1, Math.max(0, spec.horizon));

  /* ----- terrain surface: true height in the walk area, rim laid on the painted horizon ----- */
  const R = interior ? Math.max(4, spec.backWall ?? spec.depth) : Math.min(1800, Math.max(range * 2 + 20, spec.depth));
  const rimElev = (az: number) => Math.max(-1.4, Math.min(1.4, painter.rowElevation(horizon, az)));
  let rb = R * 0.7;
  if (!interior) {
    // where the painted horizon ray would meet the raw terrain: start the rim blend before it
    let rg = R;
    for (const az of [-painter.halfH, 0, painter.halfH]) {
      const eh = rimElev(az);
      for (let r = range; r < R; r += Math.max(0.5, r * 0.02)) {
        const x = r * Math.sin(az);
        const z = -r * Math.cos(az);
        if (Math.atan2(rawH(x, z) - eyeY, r) >= eh) {
          rg = Math.min(rg, r);
          break;
        }
      }
    }
    rb = Math.min(R * 0.9, Math.max(range * 1.15 + 2, Math.min(0.75 * rg, R * 0.7)));
  }
  const surface = (x: number, z: number): number => {
    const h = rawH(x, z);
    if (interior) return h;
    const r = Math.hypot(x, z);
    if (r <= rb) return h;
    const s = smooth(rb, R, Math.min(r, R));
    const eRaw = Math.atan2(h - eyeY, r);
    const e = Math.max(-1.45, Math.min(1.45, eRaw + (rimElev(Math.atan2(x, -z)) - eRaw) * s));
    return eyeY + r * Math.tan(e);
  };

  /* ----- interior room ----- */
  let room: Room | null = null;
  if (interior) {
    const back = R;
    const hwFrame = (back * painter.tanH) / Math.max(0.2, painter.cosP);
    const halfWidth = Math.max(1.2, spec.roomHalfWidth ?? hwFrame);
    const front = Math.max(1.2, Math.min(range, back * 0.6));
    const topAtBack = painter.pixel(0.5, 0, back).y;
    const ceiling = g0 + (spec.ceiling ?? Math.min(9, Math.max(2.6, topAtBack - g0)));
    room = { halfWidth, back, front, floorY: g0, ceiling };
  }

  /* ----- shared shading state ----- */
  const original = colorTexture(img, 8);
  const grain = makeGrain();
  const shared: ShaderShared = {
    grain: { value: grain },
    painter: painterUniforms(painter),
    original: { value: original },
    idMap: { value: null },
    plate: { value: null },
  };
  const kit = new Kit(shared);
  const nav = new Nav(range, spec.bounded);
  if (room) nav.room = [-room.halfWidth, -room.back, room.halfWidth, room.front];

  const root = new THREE.Group();
  root.name = `atelier:${spec.id}`;
  scene.add(root);
  const landmarks: Record<string, THREE.Object3D> = {};
  const erasures: Array<{ outline: Outline; pad: number }> = [];
  const reliefs: ReliefRecord[] = [];
  const ownedTextures: THREE.Texture[] = [original, grain];
  const defaultPad = Math.max(4, Math.round(0.006 * Math.max(W, H)));

  const fromGround = (u: number, v: number): THREE.Vector3 => {
    const d = painter.ray(u, v).normalize();
    const e = painter.eye;
    const at = (t: number) => new THREE.Vector3(e.x + d.x * t, e.y + d.y * t, e.z + d.z * t);
    const below = (t: number) => {
      const p = at(t);
      return p.y <= surface(p.x, p.z);
    };
    const horiz = Math.hypot(d.x, d.z);
    const tMax = room
      ? Math.min(...[d.z < 0 ? room.back / -d.z : Infinity, d.z > 0 ? room.front / d.z : Infinity, d.x !== 0 ? room.halfWidth / Math.abs(d.x) : Infinity])
      : R / Math.max(1e-6, horiz);
    let t0 = 0;
    let t = 0.02;
    while (t <= tMax) {
      if (below(t)) {
        let lo = t0;
        let hi = t;
        for (let i = 0; i < 28; i++) {
          const m = (lo + hi) / 2;
          if (below(m)) hi = m;
          else lo = m;
        }
        const p = at(hi);
        p.y = surface(p.x, p.z);
        return p;
      }
      t0 = t;
      t = Math.min(tMax + 1e-9, t + Math.max(0.02, t * 0.02));
      if (t0 >= tMax) break;
    }
    const p = at(Math.min(tMax, 1e6));
    if (!room) {
      const az = Math.atan2(d.x, -d.z);
      p.set(R * Math.sin(az), 0, -R * Math.cos(az));
    }
    p.y = surface(p.x, p.z);
    return p;
  };

  const ctx: AtelierContext = {
    scene: root,
    material: (color) => kit.material(color),
    pixel: (u, v, depth) => painter.pixel(u, v, depth),
    fromGround,
    mark(id, parent, p) {
      const o = new THREE.Object3D();
      o.name = `landmark:${id}`;
      parent.updateWorldMatrix(true, false);
      o.position.copy(parent.worldToLocal(p.clone()));
      parent.add(o);
      landmarks[id] = o;
    },
    group(name) {
      const g = new THREE.Group();
      g.name = name;
      root.add(g);
      return g;
    },
    box: (name, center, size, color, parent) => kit.box(name, center, size, color, parent ?? root),
    ellipsoid: (name, center, radii, color, parent) => kit.ellipsoid(name, center, radii, color, parent ?? root),
    limb: (name, start, end, rStart, rEnd, color, parent) => kit.limb(name, start, end, rStart, rEnd, color, parent ?? root),
    block: (x, z, radius) => nav.block(x, z, radius),
    rectBlock: (x0, z0, x1, z1) => nav.rectBlock(x0, z0, x1, z1),
    relief(o) {
      const shape: ReliefShape = o.shape ?? 'rounded';
      const front = o.relief ?? { rounded: 0.4, hard: 0.08, cloth: 0.35, foliage: 0.45 }[shape];
      const g = new THREE.Group();
      g.name = o.name;
      root.add(g);
      const outline = o.outline.map(([u, v]) => [u, v] as [number, number]);
      erasures.push({ outline, pad: defaultPad });
      const geo = reliefGeometry(painter, { outline, depth: Math.max(0.05, o.depth), thickness: Math.max(0.005, o.thickness), shape, front });
      if (!geo) {
        console.warn(`atelier: relief "${o.name}" has a degenerate outline`);
        return g;
      }
      const rank = { value: 0 };
      const own = { value: new THREE.Color(o.color) };
      let cloth: ReliefRecord['cloth'];
      if (shape === 'cloth') {
        // each vertex's height along the outline, read through the painter's own projection
        const vs = outline.map(([, v]) => v);
        const band: [number, number] = [Math.min(...vs), Math.max(...vs)];
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        const at = new Float32Array(pos.count);
        const q = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) {
          const pr = painter.project(q.set(pos.getX(i), pos.getY(i), pos.getZ(i)));
          at[i] = pr ? (pr.v - band[0]) / Math.max(1e-6, band[1] - band[0]) : 0;
        }
        geo.setAttribute('aBand', new THREE.BufferAttribute(at, 1));
        cloth = { band, paint: { bins: { value: new Float32Array(CLOTH_NODES * 3) }, on: { value: 0 } } };
      }
      reliefs.push({ depth: o.depth, rank, outline, own, cloth });
      const mesh = new THREE.Mesh(geo, reliefMaterial(shared, new THREE.Color(o.color), rank, own, cloth?.paint));
      mesh.name = `${o.name}:volume`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
      if (o.base !== false) {
        const pos = geo.getAttribute('position') as THREE.BufferAttribute;
        const foot: [number, number][] = [];
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i);
          const z = pos.getZ(i);
          if (pos.getY(i) < surface(x, z) + 1.7) foot.push([x, z]);
        }
        if (foot.length) nav.hullBlock(convexHull(foot));
      }
      return g;
    },
    path(name, points, width, color) {
      buildPath(root, kit, name, points, width, color, surface);
    },
    tree(name, x, z, height, color, style = 'broadleaf') {
      const t = buildTree(kit, name, x, z, surface(x, z), height, color, style);
      root.add(t);
      nav.block(x, z, (t.userData.trunkRadius as number) ?? 0.2);
      return t;
    },
    erase(outline, pad) {
      erasures.push({ outline: outline.map(([u, v]) => [u, v] as [number, number]), pad: pad ?? defaultPad });
    },
    ground: surface,
    size: { width: W, height: H, aspect },
    eye: painter.eye.clone(),
    project: (p) => painter.project(p),
    original,
  };

  const prevBackground = scene.background;
  const prevFog = scene.fog;
  const dispose = (): void => {
    scene.remove(root);
    scene.background = prevBackground;
    scene.fog = prevFog;
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) geos.add(m.geometry);
      if (m.material) for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mats.add(mat);
      const light = o as THREE.DirectionalLight;
      if (light.isDirectionalLight) light.shadow.dispose();
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const t of ownedTextures) t.dispose();
    kit.dispose();
  };

  try {
    await spec.build(ctx);
    underfoot(ctx, spec.id);

    /* ----- clean plate: erase every declared object from the background paint ----- */
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c2d = canvas.getContext('2d', { willReadFrequently: true });
    if (!c2d) throw new Error('atelier: 2D canvas unavailable');
    c2d.drawImage(img, 0, 0);
    const image = c2d.getImageData(0, 0, W, H);
    let mask: Uint8Array | null = null;
    if (erasures.length) {
      mask = new Uint8Array(W * H);
      const byPad = new Map<number, Outline[]>();
      for (const e of erasures) byPad.set(e.pad, [...(byPad.get(e.pad) ?? []), e.outline]);
      for (const [pad, outlines] of byPad) {
        const m = new Uint8Array(W * H);
        for (const o of outlines) fillPolygon(m, W, H, o, 1);
        dilate(m, W, H, pad);
        for (let i = 0; i < m.length; i++) if (m[i]) mask[i] = 1;
      }
    }
    // the surround's rect as delivered, refined by a small translation onto the original's own edges
    const surFit: SurroundRect | null = surImg && surRect ? registerSurround(surImg, surRect, img, mask, W, H, horizon) : null;
    if (mask) {
      // a registered surround supplies the empty landscape behind the erased objects
      const guide = surImg && surFit ? surroundGuide(surImg, surFit, W, H) : null;
      inpaint(image.data, W, H, mask, horizon * H, guide);
      c2d.putImageData(image, 0, 0);
    }
    const plate = colorTexture(canvas, 8);
    ownedTextures.push(plate);
    shared.plate.value = plate;
    if (reliefs.length) ownPaint(img, canvas, reliefs);

    /* ----- registered surround: the cleaned plate inside, the generated landscape around ----- */
    let surround: THREE.Texture | null = null;
    if (surImg && surFit) {
      const comp = surroundComposite(surImg, surFit, canvas);
      if (comp) {
        surround = colorTexture(comp, 4);
        ownedTextures.push(surround);
      }
    }
    surImg = null;

    /* ----- relief occlusion ranks: nearer reliefs hide their paint from farther ones ----- */
    const sorted = reliefs.slice().sort((a, b) => a.depth - b.depth);
    sorted.forEach((r, i) => (r.rank.value = Math.min(255, i + 1)));
    const scaleId = Math.min(1, 512 / Math.max(W, H));
    const iw = Math.max(1, Math.round(W * scaleId));
    const ih = Math.max(1, Math.round(H * scaleId));
    const ids = new Uint8Array(iw * ih);
    for (let i = sorted.length - 1; i >= 0; i--) fillPolygon(ids, iw, ih, sorted[i].outline, sorted[i].rank.value, true);
    const idMap = new THREE.DataTexture(ids, iw, ih, THREE.RedFormat, THREE.UnsignedByteType);
    idMap.unpackAlignment = 1;
    idMap.magFilter = THREE.NearestFilter;
    idMap.minFilter = THREE.NearestFilter;
    idMap.colorSpace = THREE.NoColorSpace;
    idMap.needsUpdate = true;
    shared.idMap.value = idMap;
    ownedTextures.push(idMap);

    /* ----- environment ----- */
    const hy = Math.round(horizon * H);
    const groundF = srgb(meanColor(image.data, W, 0, Math.min(H - 1, hy), W, H, 3));
    const sideTex = sides.map((s) => (s ? colorTexture(s, 4) : null));
    for (const t of sideTex) if (t) ownedTextures.push(t);
    const sideGround = sides.map((s) => (s ? lowerMean(s) : groundF.clone()));
    const sky = spec.sky.map((c) => new THREE.Color(c));
    const floorA = new THREE.Color(spec.floor[0]);
    const floorS = new THREE.Color(spec.floor[1]);
    const envUniforms: Record<string, THREE.IUniform> = {
      ...shared.painter,
      uPlate: { value: plate },
      uIdMap: shared.idMap,
      uSideL: { value: sideTex[0] ?? plate },
      uSideR: { value: sideTex[1] ?? plate },
      uSideB: { value: sideTex[2] ?? plate },
      uHasSide: { value: new THREE.Vector3(sideTex[0] ? 1 : 0, sideTex[1] ? 1 : 0, sideTex[2] ? 1 : 0) },
      uHalfH: { value: painter.halfH },
      uPitchRad: { value: spec.pitch * DEG },
      uSideHz: { value: interior ? horizon : studyHorizon(sides, horizon) },
      uHorizon: { value: horizon },
      uHorizonElev: { value: rimElev(0) },
      uSkyZ: { value: sky[0] },
      uSkyH: { value: sky[1] },
      uSkyL: { value: sky[2] },
      uFloorA: { value: floorA },
      uFloorS: { value: floorS },
      uGroundF: { value: groundF },
      uGroundL: { value: sideGround[0] },
      uGroundR: { value: sideGround[1] },
      uGroundB: { value: sideGround[2] },
      uKind: { value: spec.kind === 'outdoor' ? 0 : spec.kind === 'canopy' ? 1 : 2 },
      ...swatchUniforms(image.data, mask, W, H, horizon, painter, fromGround),
      uRimR: { value: R },
      uSur: { value: surround ?? plate },
      uSurOn: { value: surround ? 1 : 0 },
      uSurRect: { value: new THREE.Vector4(...(surFit ?? [0, 0, 1, 1])) },
      uEnvOn: { value: spec.continuity && spec.kind === 'outdoor' ? 1 : 0 },
      uEnvCloud: { value: new THREE.Color(spec.continuity?.cloud ?? '#ffffff') },
      uEnvShade: { value: new THREE.Color(spec.continuity?.shade ?? '#ffffff') },
      uEnvClear: { value: new THREE.Vector2(...(spec.continuity?.clearRange ?? [0, 0])) },
      uCanopyEdge: { value: spec.canopyEdge && spec.kind === 'outdoor' ? 1 : 0 },
      uStormEdge: { value: spec.stormEdge && spec.kind === 'outdoor' ? 1 : 0 },
    };
    const painted = skyUniforms(await skyAssets, painter, W, plate);
    Object.assign(envUniforms, painted.uniforms);
    ownedTextures.push(...painted.textures);
    const shadowRadius = Math.min(70, range + 14);
    const shell = room ? buildRoom(room, surface, envUniforms) : buildOutdoorShell(painter, R, surface, envUniforms, shadowRadius, spec.landscape);
    root.add(shell.group);

    /* ----- light: hemisphere from the painted sky and floor, one shadowing key ----- */
    const hemi = new THREE.HemisphereLight(sky[1].clone().lerp(new THREE.Color(1, 1, 1), 0.35), floorA.clone(), interior ? 2.1 : 1.8);
    hemi.name = 'atelier:fill';
    root.add(hemi);
    const cast = new THREE.Vector3(...(spec.cast ?? [0.45, 0.8, 0.35]));
    if (cast.lengthSq() < 1e-9) cast.set(0.45, 0.8, 0.35);
    cast.normalize();
    const key = new THREE.DirectionalLight(new THREE.Color(1, 0.97, 0.9).lerp(sky[1], 0.15), interior ? 1.5 : 2.1);
    key.name = 'atelier:key';
    const S = room ? Math.max(room.halfWidth, room.back, room.front) + 1 : shadowRadius;
    const centre = new THREE.Vector3(0, g0, room ? (room.front - room.back) / 2 : -Math.min(range, S) * 0.25);
    key.position.copy(centre).addScaledVector(cast, S * 2.5);
    key.target.position.copy(centre);
    key.castShadow = true;
    // phones: half-size shadow map (the walk area is small, 1024 texels still give ~4-7 cm)
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    key.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
    const cam = key.shadow.camera;
    cam.left = -S;
    cam.right = S;
    cam.top = S;
    cam.bottom = -S;
    cam.near = 0.5;
    cam.far = S * 5;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    root.add(key, key.target);

    scene.background = sky[1].clone();
    scene.fog = interior ? null : new THREE.Fog(sky[1].clone(), Math.max(40, range * 2.5), Math.max(220, R * 2.2));

    root.updateMatrixWorld(true);
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    start: { position: [0, eyeY, 0], yaw: 0, pitch: spec.pitch, fov: spec.fov, aspect },
    canStand: (x, z) => nav.canStand(x, z),
    groundY: (x, z) => rawH(x, z),
    landmarks,
    dispose,
  };
}

/**
 * Ground grain source: a window of the cleaned ground band (between the horizon and
 * the bottom edge) chosen to avoid erased objects and busy structure, with a world
 * period chosen so its brush marks keep their painted size when tiled flat, and a
 * contrast gain that keeps strongly patterned windows from reading as wallpaper.
 */
function swatchUniforms(
  data: Uint8ClampedArray,
  mask: Uint8Array | null,
  W: number,
  H: number,
  horizon: number,
  painter: Painter,
  fromGround: (u: number, v: number) => THREE.Vector3,
): Record<string, THREE.IUniform> {
  const top = Math.min(0.94, horizon + 0.3 * (1 - horizon));
  const bandH = Math.max(0.04, Math.min(0.22, 0.975 - top));
  const ww = 0.3;
  let best = { u0: 0.04, v0: Math.max(top, 0.975 - bandH), score: Infinity, std: 0.1 };
  const step = Math.max(2, Math.round(Math.max(W, H) / 300));
  for (let v0 = top; v0 + bandH <= 0.976; v0 += Math.max(0.02, bandH / 3)) {
    for (let u0 = 0.03; u0 + ww <= 0.971; u0 += 0.05) {
      const x0 = Math.round(u0 * W);
      const x1 = Math.round((u0 + ww) * W);
      const y0 = Math.round(v0 * H);
      const y1 = Math.min(H, Math.round((v0 + bandH) * H));
      let n = 0;
      let masked = 0;
      let sum = 0;
      let sum2 = 0;
      let edge = 0;
      for (let y = y0; y < y1; y += step) {
        for (let x = x0; x < x1; x += step) {
          const k = y * W + x;
          n++;
          if (mask && mask[k]) masked++;
          const i = k * 4;
          const l = (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255;
          sum += l;
          sum2 += l * l;
          if (x + step < x1) {
            const j = i + step * 4;
            edge += Math.abs(l - (0.3 * data[j] + 0.59 * data[j + 1] + 0.11 * data[j + 2]) / 255);
          }
        }
      }
      if (!n) continue;
      const mean = sum / n;
      const std = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
      // prefer: nothing erased, little large-scale structure, lower in the frame (less foreshortened)
      const score = (masked / n) * 4 + std * 2 + (edge / n) * 0.5 + (0.976 - (v0 + bandH)) * 0.3;
      if (score < best.score) best = { u0, v0, score, std };
    }
  }
  const u0 = best.u0;
  const u1 = best.u0 + ww;
  const v0 = best.v0;
  const v1 = Math.min(0.976, best.v0 + bandH);
  const mid = fromGround((u0 + u1) / 2, (v0 + v1) / 2);
  const dist = Math.max(0.5, Math.hypot(mid.x - painter.eye.x, mid.z - painter.eye.z));
  const px = Math.max(1.5, Math.min(40, 2 * painter.tanH * dist * (u1 - u0)));
  const pz = Math.max(0.5, px * (((v1 - v0) * H) / ((u1 - u0) * W)));
  const mean = srgb(meanColor(data, W, Math.round(u0 * W), Math.round(v0 * H), Math.round(u1 * W), Math.round(v1 * H), 2));
  return {
    uSwatch: { value: new THREE.Vector4(u0, v0, u1, v1) },
    uSwatchPeriod: { value: new THREE.Vector2(px, pz) },
    uSwatchMean: { value: mean },
    uSwatchAmp: { value: Math.max(0.25, Math.min(1, 0.09 / Math.max(1e-3, best.std))) },
  };
}

/** Draped ribbon with soft edges, smoothed through the given points. */
function buildPath(
  root: THREE.Object3D,
  kit: Kit,
  name: string,
  points: [number, number][],
  width: number,
  color: string,
  surface: (x: number, z: number) => number,
): void {
  if (points.length < 2) return;
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  const len = curve.getLength();
  const steps = Math.max(2, Math.ceil(len / 0.3));
  const across = [-1, -0.6, 0, 0.6, 1];
  const alpha = [0, 1, 1, 1, 0];
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    curve.getPointAt(s, p);
    curve.getTangentAt(s, t);
    const nx = -t.z;
    const nz = t.x;
    const nl = Math.hypot(nx, nz) || 1;
    for (let k = 0; k < across.length; k++) {
      const wobble = 1 + 0.12 * Math.sin(s * len * 1.7 + k * 2.1);
      const off = (across[k] * width * 0.5 * wobble) / nl;
      const x = p.x + nx * off;
      const z = p.z + nz * off;
      pos.push(x, surface(x, z) + 0.025, z);
      const v = 0.9 + 0.1 * Math.sin(x * 3.1 + z * 2.3);
      col.push(v, v, v, alpha[k]);
    }
  }
  const n = across.length;
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k + 1 < n; k++) {
      const a = i * n + k;
      const b = a + n;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  const m = kit.material(color);
  m.vertexColors = true;
  m.transparent = true;
  m.depthWrite = false;
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  const mesh = new THREE.Mesh(g, m);
  mesh.name = name;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  root.add(mesh);
}

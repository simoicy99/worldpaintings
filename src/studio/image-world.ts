/**
 * Any picture into a walkable world.
 *
 * createImageWorld() reads the picture's depth (the local estimator in
 * ./depth when it is available, an image-dependent geometric reading
 * otherwise), measures a ground plane and a metric scale from it, and builds:
 *
 *  - the solid things in the picture as closed volumes on the painter's own
 *    sight lines, rounded behind, standing on the ground and blocking the way;
 *  - the ground, continued under and behind them;
 *  - a sky dome or a room carrying the picture's far layer (sky, back wall,
 *    distant street or range) round the circle, and inferred terrain beyond
 *    the walk, in the picture's own colours and brush grain.
 *
 * From the start pose every pixel is the source pixel (the picture is
 * projected from the painter's eye onto whatever lies on that ray), at the
 * picture's own proportions. Nothing is projected outside that frustum, and
 * nothing of the picture is mirrored there: the far layer continues round the
 * circle by angle, the ground in its own grain, with a few soft solids in the
 * picture's colours in the other bearings.
 *
 * When the depth estimator also returns a salient-foreground mask, the
 * picture's dominant subject is taken from it (gated for confidence and
 * confirmed by depth, ./geometry/segment) and becomes one rounded solid;
 * every background fill excludes it and its soft fringe.
 *
 * Landmarks: `depth-1` … `depth-5` are real depth features ordered near to
 * far (userData: kind, metres, uv, tier); `route-1` and `route-2` are two
 * separate places that can be walked to from the start.
 */
import * as THREE from 'three';
import type { WalkableWorld } from '../world';
import { analyse, rayOf, MID, NEAR, GROUND, type Analysis, type Mass } from './geometry/analyse';
import { buildGround, buildMasses, buildScatter, buildShell, planLayout, type Layout } from './geometry/build';
import { buildStudyTerrain, type StudyTerrain } from './geometry/study-terrain';
import type * as StudyStage from './geometry/study-stage';
import type { StudyPerson } from './geometry/study-cast';
import type { buildStudyPeople } from './geometry/study-people';
import { buildCountryside } from './geometry/countryside';
import { fallbackDepth } from './geometry/fallback-depth';
import { NavGrid } from './geometry/nav';
import { abortError, breathe, clamp, context, drawScaled, releaseCanvas, resample, throwIfAborted } from './geometry/raster';
import { findSubjects, salienceOnGrid, emptySubjects, type Subjects } from './geometry/segment';
import { makeMaterials, type Materials } from './geometry/shaders';
import { makePaint, type Paint } from './geometry/textures';
import type { DepthMap } from './depth';

export interface ImageWorldOptions {
  title?: string;
  /**
   * The curated study's group (its second keyword). When given, the surroundings
   * are a countryside chosen from the group and title, in place of the soft scatter.
   */
  studyGroup?: string;
  /** The registered study's id (e.g. 'nga-52178'), which keys its named people. Uploads leave it out. */
  studyId?: string;
  signal?: AbortSignal;
  /**
   * Depth (and optional saliency) computed ahead of time for this picture, in
   * the DepthMap shape. The local estimator is then not loaded, and an unusable
   * map is an error: nothing is inferred in its place.
   */
  precomputed?: DepthMap;
  /**
   * Curated horizon (image row, 0 top, 1 bottom) for an outdoor study. Only meaningful with studyGroup;
   * it pins the pitch and the floor is inferred rather than fitted.
   */
  horizon?: number | undefined;
}

/** What was built, for the interface and for review. */
export interface ImageWorldInfo {
  title: string;
  /** 'model': learned depth; 'geometric': the picture-dependent fallback */
  depth: 'model' | 'geometric';
  depthDetail: string;
  kind: 'open' | 'enclosed';
  groundMeasured: boolean;
  masses: number;
  triangles: number;
  walkRadius: number;
  walkableArea: number;
  /** both route landmarks can be reached on foot from the start */
  routes: number;
  buildMs: number;
  notes: string[];
}

export interface ImageWorld extends WalkableWorld {
  info: ImageWorldInfo;
  dispose(): void;
}

const EYE = 1.6;
const DEG = Math.PI / 180;

function constrained(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lowMemory = typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4;
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return lowMemory || touch;
}

async function decoded(image: HTMLImageElement): Promise<void> {
  if (!(image.complete && image.naturalWidth > 0)) await image.decode();
  if (!(image.naturalWidth > 0 && image.naturalHeight > 0)) throw new Error('The picture has no pixels.');
}

interface GridDepth {
  values: Float32Array;
  salience: Float32Array | null;
}

/** A depth map resampled to the analysis grid and stretched to [0, 1]; null when it holds no usable depth. */
function onGrid(map: DepthMap | null | undefined, w: number, h: number): GridDepth | null {
  if (!map || !(map.width > 1 && map.height > 1) || map.values.length < map.width * map.height) return null;
  // Optional field: absent on older workers, for precomputed maps without it, and whenever the secondary model was unavailable.
  const salience = salienceOnGrid(map.saliency, w, h, resample);
  const values = resample(map.values, map.width, map.height, w, h);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i] as number;
    if (!Number.isFinite(v)) return null;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!(hi - lo > 0.05)) return null;
  for (let i = 0; i < values.length; i += 1) values[i] = ((values[i] as number) - lo) / (hi - lo);
  return { values, salience };
}

/** Learned depth (and the optional salience mask) from the local estimator, on the analysis grid; null when unavailable or unusable. */
async function modelDepth(image: HTMLImageElement, w: number, h: number, signal: AbortSignal | undefined): Promise<GridDepth | null> {
  try {
    const { estimateDepth } = await import('./depth');
    throwIfAborted(signal);
    const map = await estimateDepth(image, signal);
    throwIfAborted(signal);
    return onGrid(map, w, h);
  } catch (error) {
    if (signal?.aborted) throw abortError();
    console.warn('[studio] depth estimator unavailable, using the geometric reading', error);
    return null;
  }
}

function pickFeatures(an: Analysis, layout: Layout): Mass[] {
  const scored = an.masses
    .filter((m) => m.top - m.bottom > 0.35 || m.area > an.w * an.h * 0.01)
    .map((m) => ({ m, score: (m.area / Math.sqrt(m.depth)) * (m.depth < layout.walkRadius * 1.6 ? 1.6 : 1) * (m.tier === NEAR ? 1.2 : 1) }))
    .sort((a, b) => b.score - a.score);
  const chosen: Mass[] = [];
  for (const { m } of scored) {
    if (chosen.length >= 5) break;
    // Not two landmarks on the same spot.
    if (chosen.some((c) => Math.hypot(c.centre[0] - m.centre[0], c.centre[2] - m.centre[2]) < 0.8 && Math.abs(c.uv[0] - m.uv[0]) < 0.06)) continue;
    chosen.push(m);
  }
  return chosen;
}

/** Named people of a registered study; loaded only for studies, so uploads never fetch the cast table. */
async function studyCast(id: string | undefined): Promise<readonly StudyPerson[]> {
  if (id === undefined) return [];
  const { STUDY_CAST } = await import('./geometry/study-cast');
  return STUDY_CAST[id] ?? [];
}

type StudyPeople = ReturnType<typeof buildStudyPeople>;

export async function createImageWorld(scene: THREE.Scene, image: HTMLImageElement, options: ImageWorldOptions = {}): Promise<ImageWorld> {
  const { signal } = options;
  const started = performance.now();
  throwIfAborted(signal);
  await decoded(image);
  throwIfAborted(signal);

  const small = constrained();
  const iw = image.naturalWidth;
  const ih = image.naturalHeight;
  const aspect = iw / ih;
  // Analysis grid: square pixels at the picture's proportions, long side capped.
  const long = small ? 144 : 208;
  const minShort = 20;
  let w = aspect >= 1 ? long : Math.max(minShort, Math.round(long * aspect));
  let h = aspect >= 1 ? Math.max(minShort, Math.round(long / aspect)) : long;
  w = Math.max(2, w);
  h = Math.max(2, h);
  const plateEdge = small ? 1024 : 2048;
  const plateScale = Math.min(1, plateEdge / Math.max(iw, ih));

  let plateCanvas: HTMLCanvasElement | null = null;
  let paint: Paint | null = null;
  let materials: Materials | null = null;
  let terrain: StudyTerrain | null = null;
  let people: StudyPeople | null = null;
  let repaired: THREE.Texture | null = null;
  let stage: typeof StudyStage | null = null;
  let cast: readonly StudyPerson[] = [];
  let stageNote: string | null = null;
  const group = new THREE.Group();
  group.name = `studio:${options.title ?? 'picture'}`;
  let disposed = false;
  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) (object.geometry as THREE.BufferGeometry).dispose();
    });
    group.clear();
    materials?.dispose();
    terrain?.dispose();
    people?.dispose();
    repaired?.dispose();
    paint?.dispose();
    releaseCanvas(plateCanvas);
    plateCanvas = null;
  };

  try {
    plateCanvas = drawScaled(image, iw, ih, Math.max(1, Math.round(iw * plateScale)), Math.max(1, Math.round(ih * plateScale)));
    const analysisCanvas = drawScaled(plateCanvas, plateCanvas.width, plateCanvas.height, w, h);
    let rgba: Uint8ClampedArray;
    try {
      rgba = context(analysisCanvas, true).getImageData(0, 0, w, h).data;
    } catch {
      throw new Error('This picture cannot be read by the page (it was loaded without permission to read its pixels).');
    } finally {
      releaseCanvas(analysisCanvas);
    }
    await breathe(signal);

    // ---- depth
    let source: 'model' | 'geometric' = 'model';
    const precomputed = options.precomputed !== undefined;
    let depthDetail = precomputed ? 'precomputed depth (cached with the picture)' : 'Depth Anything V2 (local)';
    let model: GridDepth | null;
    if (options.precomputed) {
      model = onGrid(options.precomputed, w, h);
      if (!model) throw new Error('The precomputed depth for this picture holds no usable relief.');
    } else {
      model = await modelDepth(image, w, h, signal);
    }
    throwIfAborted(signal);
    let depth: Float32Array;
    let subjects: Subjects;
    if (model) {
      depth = model.values;
      subjects = findSubjects(w, h, depth, model.salience);
    } else {
      const fallback = fallbackDepth(rgba, w, h);
      depth = fallback.values;
      source = 'geometric';
      depthDetail = `picture geometry (${fallback.mode})`;
      subjects = emptySubjects(w, h, 'subject: no foreground mask (geometric depth)');
    }
    await breathe(signal);

    // ---- scene description
    // Registered NGA studies are all outdoor: their kind is open; uploads keep the inferred kind.
    const study = { outdoorStudy: options.studyGroup !== undefined, horizon: options.horizon };
    let an = analyse(rgba, w, h, depth, { aspect, eye: EYE, subject: subjects.mask, ...study });
    {
      // A subject cut by the bottom of the frame over a sliver of "ground" (a portrait's parapet, a lap, a
      // table edge) stands too close to walk round: the reading is a half-length view, not a floor. Infer the
      // floor instead, with the subject standing at a walkable distance.
      let groundPixels = 0;
      for (let i = 0; i < an.label.length; i += 1) if (an.label[i] === GROUND) groundPixels += 1;
      const subject = an.masses.filter((m) => m.subject);
      const nearest = subject.length ? Math.min(...subject.map((m) => m.depth)) : Infinity;
      if (an.groundFit && subject.some((m) => m.box[3] >= an.h * 0.85) && nearest < 3.8 && groundPixels < an.label.length * 0.3) {
        const again = analyse(rgba, w, h, depth, { aspect, eye: EYE, subject: subjects.mask, noGround: true, ...study });
        again.notes.unshift(`measured ground (${Math.round((100 * groundPixels) / an.label.length)}% of the picture) would stand the subject at ${nearest.toFixed(1)} m: floor inferred instead`);
        an = again;
      }
    }
    if (source === 'model' && !precomputed && an.masses.length === 0) {
      // The estimator saw one flat plane (a poster, a graphic): let the picture's own shapes come forward instead.
      const fallback = fallbackDepth(rgba, w, h);
      const retry = analyse(rgba, w, h, fallback.values, { aspect, eye: EYE, subject: subjects.mask, ...study });
      if (retry.masses.length > 0) {
        an = retry;
        source = 'geometric';
        depthDetail = `picture geometry (${fallback.mode}); the estimator found no relief`;
      }
    }
    if (options.studyGroup !== undefined) {
      // Curated study: the horizon sets the pitch (the curated value, else the fitted one clamped); the analysis holds the same horizon.
      let horizon = options.horizon ?? clamp(an.horizon, 0.36, 0.67);
      // Named people stand on the floor: the horizon moves so their feet sit below it with a walkable gap.
      cast = await studyCast(options.studyId);
      if (cast.length) {
        stage = await import('./geometry/study-stage');
        const staged = stage.stageHorizon(cast, an.view.tan, horizon);
        horizon = staged.horizon;
        stageNote = staged.note;
      }
      an.horizon = horizon;
      an.view.pitch = Math.atan((horizon - 0.5) * 2 * an.view.tan);
    }
    const layout = planLayout(an);
    await breathe(signal);

    // ---- paint
    const view = an.view;
    const eye = new THREE.Vector3(0, EYE, 0);
    const plateCamera = new THREE.PerspectiveCamera(view.fov, view.aspect, 0.1, 1000);
    plateCamera.position.copy(eye);
    plateCamera.rotation.set(view.pitch, 0, 0, 'YXZ');
    plateCamera.updateMatrixWorld(true);
    plateCamera.updateProjectionMatrix();
    const plateVP = new THREE.Matrix4().multiplyMatrices(plateCamera.projectionMatrix, plateCamera.matrixWorldInverse);

    paint = makePaint(plateCanvas, rgba, an, { anisotropy: small ? 4 : 8, halo: subjects.halo, small });
    await breathe(signal);
    materials = makeMaterials(paint, {
      view,
      eye,
      plateVP,
      tilePeriod: paint.tileMetres ?? (an.kind === 'open' ? 7 : 3.2),
      hazeFrom: layout.shellRadius * 0.4,
      hazeTo: layout.shellRadius * 0.98,
      light: an.light,
      studyTerrain: options.studyGroup !== undefined,
    });

    // ---- geometry and collision
    const nav = new NavGrid(layout.walkCentre[0], layout.walkCentre[1], layout.walkRadius);
    const occupy = (x: number, z: number, r: number): void => nav.occupy(x, z, r);
    // Curated studies: one terrain surface replaces the separate solids, which are not built at all.
    // Named people are solids of their own, drawn from the original plate. The terrain is cleared behind them and
    // repainted from a copy of the plate, so the picture does not show each figure twice when the walker moves.
    if (cast.length && stage) {
      people = (await import('./geometry/study-people')).buildStudyPeople(an, cast, paint.plate, occupy);
      group.add(people.group);
      if (plateCanvas) repaired = stage.repairPlate(plateCanvas, cast, paint.plate);
    }
    const lanes = people ? people.targets.map((t) => ({ x: t[0], depth: -t[2] })) : [];
    terrain = options.studyGroup !== undefined ? buildStudyTerrain(an, depth, layout, paint.plate, occupy, { lanes, repaired: repaired ?? undefined }) : null;
    const massMeshes = terrain ? new Map<number, THREE.Mesh>() : buildMasses(an, materials, occupy);
    await breathe(signal);
    const ground = buildGround(an, layout, materials.ground);
    const shell = buildShell(an, layout, materials.shell);
    shell.renderOrder = -2;
    ground.renderOrder = -1;
    group.add(shell, ground);
    if (terrain) group.add(terrain.mesh);
    for (const mesh of massMeshes.values()) group.add(mesh);
    nav.clear(0, 0, 0.9);
    const free = (x: number, z: number): boolean => nav.canStand(x, z) && Math.hypot(x, z) > 2.5;
    const scatter = options.studyGroup !== undefined
      ? buildCountryside(an, layout, materials.motif, paint, options.studyGroup, options.title ?? '', free, occupy, small)
      : buildScatter(an, layout, materials.motif, paint.palette, paint.seed, free, occupy, small);
    if (scatter.mesh) group.add(scatter.mesh);
    await breathe(signal);

    nav.clear(0, 0, 0.9);
    nav.settle(0, 0);

    // ---- landmarks: five depth features, near to far
    const landmarks: Record<string, THREE.Object3D> = {};
    interface Feature {
      kind: 'mass' | 'ground' | 'far' | 'terrain';
      metres: number;
      at: THREE.Vector3;
      uv: [number, number];
      parent: THREE.Object3D;
      tier?: 'near' | 'mid';
    }
    const tile = terrain;
    const features: Feature[] = tile
      ? tile.landmarks.map((l): Feature => ({ kind: 'terrain', metres: l.metres, at: l.at, uv: l.uv, parent: tile.mesh }))
      : pickFeatures(an, layout).map((m) => ({
      kind: 'mass',
      metres: m.depth,
      at: new THREE.Vector3(...m.centre),
      uv: m.uv,
      parent: massMeshes.get(m.id) ?? group,
      tier: m.tier === MID ? 'mid' : 'near',
    }));
    const ray: [number, number, number] = [0, 0, 0];
    const groundPoint = (u: number, v: number): Feature | null => {
      rayOf(view, u, v, ray);
      if (ray[1] > -1e-3) return null;
      const depth = EYE / -ray[1];
      if (depth * Math.hypot(ray[0], ray[2]) > layout.shellRadius * 0.95) return null;
      return { kind: 'ground', metres: depth, at: new THREE.Vector3(depth * ray[0], 0, depth * ray[2]), uv: [u, v], parent: ground };
    };
    const farPoint = (u: number, v: number): Feature | null => {
      rayOf(view, u, v, ray);
      if (ray[1] < 0.02) return null;
      const length = Math.hypot(ray[0], ray[1], ray[2]);
      const t = (layout.shellRadius * 0.97) / length;
      return { kind: 'far', metres: t, at: new THREE.Vector3(t * ray[0], EYE + t * ray[1], t * ray[2]), uv: [u, v], parent: shell };
    };
    // Prefer ground that the picture really shows; then the far layer; so five are always offered where the picture allows.
    const groundSeen = (u: number, v: number): boolean => an.label[clamp(Math.floor(v * h), 0, h - 1) * w + clamp(Math.floor(u * w), 0, w - 1)] === GROUND;
    const extras: (Feature | null)[] = [];
    for (const [u, v] of [
      [0.5, 0.93],
      [0.3, 0.8],
      [0.7, 0.7],
      [0.5, 0.62],
    ] as const) {
      if (groundSeen(u, v)) extras.push(groundPoint(u, v));
    }
    extras.push(farPoint(0.5, 0.12), farPoint(0.2, 0.08), groundPoint(0.5, 0.95), groundPoint(0.5, 0.75), farPoint(0.8, 0.05));
    for (const extra of extras) {
      if (features.length >= 5) break;
      if (extra && !features.some((f) => f.at.distanceTo(extra.at) < 0.5)) features.push(extra);
    }
    features.sort((a, b) => a.metres - b.metres);
    features.forEach((feature, k) => {
      const mark = new THREE.Object3D();
      mark.name = `depth-${k + 1}`;
      mark.position.copy(feature.at);
      mark.userData = { kind: feature.kind, metres: Math.round(feature.metres * 100) / 100, uv: feature.uv, ...(feature.tier ? { tier: feature.tier } : {}) };
      feature.parent.add(mark);
      landmarks[mark.name] = mark;
    });

    // Named people: one landmark per figure's feet. The people group is the identity transform, so targets are world positions.
    const figures = people;
    if (figures) {
      figures.targets.forEach((target, k) => {
        const mark = new THREE.Object3D();
        mark.name = `person-${k + 1}`;
        mark.position.set(target[0], target[1], target[2]);
        figures.group.add(mark);
        landmarks[mark.name] = mark;
      });
    }

    // ---- two separate places to walk to: either side of the main feature, else either side of the view
    const main = features.find((f) => (f.kind === 'mass' || f.kind === 'terrain') && nav.inside(f.at.x, f.at.z));
    const targets: [number, number][] = [];
    if (main) {
      const bearing = Math.atan2(main.at.x, -main.at.z);
      const range = Math.hypot(main.at.x, main.at.z);
      const mass = an.masses.find((m) => Math.abs(m.centre[0] - main.at.x) < 1e-6 && Math.abs(m.centre[2] - main.at.z) < 1e-6);
      const side = clamp((mass?.width ?? 1) / 2 + 1.3, 1.3, range * 0.8 + 1.3);
      for (const sign of [-1, 1]) {
        const a = bearing + sign * Math.atan2(side, range);
        const r = Math.hypot(range, side) + 0.6;
        targets.push([Math.sin(a) * r, -Math.cos(a) * r]);
      }
    } else {
      const r = Math.min(7, layout.walkRadius * 0.6);
      for (const sign of [-1, 1]) targets.push([Math.sin(sign * 0.5) * r, -Math.cos(sign * 0.5) * r]);
    }
    let routes = 0;
    const placed: [number, number][] = [];
    targets.forEach((target, k) => {
      // Prefer a spot walked to in a straight line from the start; otherwise any reachable one nearby.
      let spot = nav.nearestReachable(target[0], target[1], 4, [0, 0]) ?? nav.nearestReachable(target[0], target[1], 4);
      // Never two routes to one place: fall back to opposite sides of the start.
      if (!spot || placed.some((p) => Math.hypot(p[0] - spot![0], p[1] - spot![1]) < 2)) {
        const sign = k === 0 ? -1 : 1;
        spot = nav.nearestReachable(sign * 3.5, 1.2, 3.5, [0, 0]) ?? nav.nearestReachable(sign * 3.5, 1.2, 3.5);
      }
      if (!spot) return;
      placed.push(spot);
      routes += 1;
      const mark = new THREE.Object3D();
      mark.name = `route-${k + 1}`;
      mark.position.set(spot[0], 0, spot[1]);
      mark.userData = { kind: 'route', reachable: true };
      ground.add(mark);
      landmarks[mark.name] = mark;
    });

    let triangles = 0;
    group.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const geometry = object.geometry as THREE.BufferGeometry;
      triangles += (geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3;
    });

    throwIfAborted(signal);
    scene.background = paint.zenith.clone();
    scene.fog = null;
    scene.add(group);

    const info: ImageWorldInfo = {
      title: options.title ?? '',
      depth: source,
      depthDetail,
      kind: an.kind,
      groundMeasured: an.groundFit,
      masses: terrain ? 0 : an.masses.length,
      triangles: Math.round(triangles),
      walkRadius: Math.round(layout.walkRadius * 10) / 10,
      walkableArea: Math.round(nav.reachableArea),
      routes,
      buildMs: Math.round(performance.now() - started),
      notes: [subjects.note, ...an.notes, ...(terrain ? ['one curved surface from measured depth, with the picture\'s own solids not built separately'] : []), ...(stageNote ? [stageNote] : []), ...(people ? [`${cast.length} named people placed as solids, ${people.targets.length} person landmarks, ground repainted behind them`] : []),...(scatter.motifs.length ? [`${scatter.motifs.length} soft motifs in the picture's colours round the other bearings`] : [])],
    };
    if (import.meta.env.DEV) console.info('[studio] built', JSON.stringify(info));

    return {
      start: { position: [0, EYE, 0], yaw: 0, pitch: view.pitch / DEG, fov: view.fov, aspect },
      canStand: (x, z) => nav.canStand(x, z),
      groundY: () => 0,
      landmarks,
      info,
      dispose,
    };
  } catch (error) {
    dispose();
    throw signal?.aborted ? abortError() : error;
  }
}

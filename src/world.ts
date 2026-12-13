import type * as THREE from 'three';
// Runtime imports in this module must stay free of three.js: the gallery
// imports hasScene() from here before any world is opened.
import { isStudy } from './catalog';

/**
 * Contract between the shared viewer and a painting scene.
 *
 * Coordinates are metres. Rotation convention (identical to a Three.js camera
 * with Euler order 'YXZ'): yaw 0 looks toward -Z, positive yaw turns left,
 * positive pitch looks up. `start.yaw`, `start.pitch` and `start.fov`
 * (vertical) are degrees. `start.aspect` is the width / height of the crop the
 * start pose reproduces. Eye height is `start.position[1]` minus
 * `groundY(start.position[0], start.position[2])` and stays constant while
 * walking.
 *
 * The scene builds into the THREE.Scene it is given and owns its fog,
 * background, lights and materials.
 */
export interface WalkableWorld {
  start: {
    position: [number, number, number];
    yaw: number;
    pitch: number;
    fov: number;
    aspect: number;
  };
  canStand(x: number, z: number): boolean;
  groundY(x: number, z: number): number;
  landmarks: Record<string, THREE.Object3D>;
  dispose?(): void;
}

export type WorldFactory = (scene: THREE.Scene) => WalkableWorld | Promise<WalkableWorld>;

/** A world whose module is not part of this build (still being authored). */
export class MissingSceneError extends Error {
  constructor(readonly id: string) {
    super(`src/scenes/${id}/index.ts is not part of this build.`);
    this.name = 'MissingSceneError';
  }
}

type SceneModule = Record<string, unknown>;
type SceneLoader = () => Promise<SceneModule>;

/**
 * Scene registry. Every scene is its own lazily loaded chunk.
 *
 * Paris keeps a static-path import so type check and build fail if it is
 * missing. The other worlds are discovered at build time with
 * import.meta.glob, which works while their artists are still adding files:
 * a world without src/scenes/<id>/index.ts throws MissingSceneError when
 * opened, and `hasScene(id)` reports it to the gallery up front.
 */
const discovered = import.meta.glob<SceneModule>(['./scenes/*/index.ts', '!./scenes/paris/index.ts']);

const loaders: Record<string, SceneLoader> = {
  paris: () => import('./scenes/paris/index'),
};
for (const [path, load] of Object.entries(discovered)) {
  const id = /^\.\/scenes\/([^/]+)\/index\.ts$/.exec(path)?.[1];
  if (id) loaders[id] = load;
}

/** Named export expected from each scene module. Paris predates the shared name. */
const EXPORT_NAMES: Record<string, string> = { paris: 'createParisWorld' };

export function hasScene(id: string): boolean {
  return Object.hasOwn(loaders, id) || isStudy(id);
}

export async function loadWorldFactory(id: string): Promise<WorldFactory> {
  const load = loaders[id];
  if (!load) {
    // NGA studies have no scene folder: their depth is precomputed and loaded by one shared module.
    if (isStudy(id)) return (await import('./studio/collection')).studyFactory(id);
    throw new MissingSceneError(id);
  }
  const module = await load();
  const name = EXPORT_NAMES[id] ?? 'createWorld';
  const factory = module[name] ?? module.createWorld;
  if (typeof factory !== 'function') {
    throw new Error(`src/scenes/${id}/index.ts does not export ${name}(scene).`);
  }
  return factory as WorldFactory;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Fails fast with a readable message if a scene returns a malformed world. */
export function assertWalkableWorld(value: unknown): asserts value is WalkableWorld {
  const problems: string[] = [];
  const world = value as Partial<WalkableWorld> | null;
  if (!world || typeof world !== 'object') {
    throw new Error('Scene factory did not return an object.');
  }
  const start = world.start;
  if (!start) {
    problems.push('start is missing');
  } else {
    const p = start.position;
    if (!Array.isArray(p) || p.length !== 3 || !p.every(finite)) problems.push('start.position must be [x, y, z]');
    if (!finite(start.yaw)) problems.push('start.yaw must be a number (degrees)');
    if (!finite(start.pitch)) problems.push('start.pitch must be a number (degrees)');
    if (!finite(start.fov) || start.fov <= 1 || start.fov >= 179) problems.push('start.fov must be vertical degrees in (1, 179)');
    if (!finite(start.aspect) || start.aspect <= 0) problems.push('start.aspect must be positive');
  }
  if (typeof world.canStand !== 'function') problems.push('canStand(x, z) is missing');
  if (typeof world.groundY !== 'function') problems.push('groundY(x, z) is missing');
  if (!world.landmarks || typeof world.landmarks !== 'object') problems.push('landmarks must be a record of Object3D');
  if (problems.length > 0) {
    throw new Error('Invalid WalkableWorld: ' + problems.join('; ') + '.');
  }
}

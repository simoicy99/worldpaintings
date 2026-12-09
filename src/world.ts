import type * as THREE from 'three';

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

interface ParisModule {
  createParisWorld?: WorldFactory;
}

/** Raised when the scene module has not landed in this checkout. */
export class WorldUnavailableError extends Error {
  override name = 'WorldUnavailableError';
}

/**
 * Lazy import of './scenes/paris/index'. A glob is used instead of a bare
 * import() so the site still type-checks and builds before the scene exists;
 * once the file is present it becomes an ordinary code-split chunk.
 */
const parisModules = import.meta.glob<ParisModule>('./scenes/paris/index.{ts,js}');

export async function loadParisFactory(): Promise<WorldFactory> {
  const loader = parisModules['./scenes/paris/index.ts'] ?? parisModules['./scenes/paris/index.js'];
  if (!loader) {
    throw new WorldUnavailableError('src/scenes/paris/index is not present in this build.');
  }
  const module = await loader();
  if (typeof module.createParisWorld !== 'function') {
    throw new Error('src/scenes/paris/index does not export createParisWorld(scene).');
  }
  return module.createParisWorld;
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

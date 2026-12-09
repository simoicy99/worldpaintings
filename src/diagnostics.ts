import * as THREE from 'three';

/** Rolling frame statistics in milliseconds. */
export class FrameTimer {
  private readonly intervals: number[] = [];
  private readonly renders: number[] = [];
  private frames = 0;

  constructor(private readonly capacity = 240) {}

  record(intervalMs: number | null, renderMs: number): void {
    this.frames += 1;
    if (intervalMs !== null) push(this.intervals, intervalMs, this.capacity);
    push(this.renders, renderMs, this.capacity);
  }

  reset(): void {
    this.intervals.length = 0;
    this.renders.length = 0;
    this.frames = 0;
  }

  summary(): FrameSummary {
    const interval = stats(this.intervals);
    return {
      frames: this.frames,
      sampleSize: this.intervals.length,
      fps: interval.mean > 0 ? round(1000 / interval.mean, 1) : 0,
      intervalMs: interval,
      renderCpuMs: stats(this.renders),
      longFrames: this.intervals.filter((ms) => ms > 50).length,
    };
  }
}

export interface Stats {
  mean: number;
  p50: number;
  p95: number;
  max: number;
}

export interface FrameSummary {
  /** Frames rendered since the world loaded. */
  frames: number;
  /** Number of recent frame intervals summarised (rolling window). */
  sampleSize: number;
  fps: number;
  /** requestAnimationFrame-to-requestAnimationFrame time. */
  intervalMs: Stats;
  /** CPU time spent in update + renderer.render (GPU time is not measured). */
  renderCpuMs: Stats;
  /** Intervals over 50 ms in the window. */
  longFrames: number;
}

function push(list: number[], value: number, capacity: number): void {
  list.push(value);
  if (list.length > capacity) list.shift();
}

function round(value: number, digits = 2): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function stats(values: number[]): Stats {
  if (values.length === 0) return { mean: 0, p50: 0, p95: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return { mean: round(mean), p50: round(at(0.5)), p95: round(at(0.95)), max: round(sorted[sorted.length - 1] ?? 0) };
}

export interface SceneSummary {
  objects: number;
  meshes: number;
  instancedMeshes: number;
  /** Triangles across all meshes, counting every instance. */
  triangles: number;
  materials: number;
  textures: number;
  lights: Record<string, number>;
  shadowCastingLights: number;
  shadowCastingMeshes: number;
  fog: { type: string; color: string; near?: number; far?: number; density?: number } | null;
  background: string | null;
  /** World-space bounds of all meshes, metres. */
  bounds: { min: [number, number, number]; max: [number, number, number] } | null;
}

function triangleCount(geometry: THREE.BufferGeometry): number {
  const index = geometry.index;
  const position = geometry.getAttribute('position');
  const count = index ? index.count : position ? position.count : 0;
  const range = geometry.drawRange.count;
  return Math.floor(Math.min(count, Number.isFinite(range) ? range : count) / 3);
}

function collectTextures(material: THREE.Material, into: Set<THREE.Texture>): void {
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) into.add(value);
  }
  const uniforms = (material as Partial<THREE.ShaderMaterial>).uniforms;
  if (uniforms) {
    for (const uniform of Object.values(uniforms)) {
      if (uniform?.value instanceof THREE.Texture) into.add(uniform.value);
    }
  }
}

export function summariseScene(scene: THREE.Scene): SceneSummary {
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  const lights: Record<string, number> = {};
  const bounds = new THREE.Box3();
  const box = new THREE.Box3();
  let objects = 0;
  let meshes = 0;
  let instancedMeshes = 0;
  let triangles = 0;
  let shadowCastingLights = 0;
  let shadowCastingMeshes = 0;

  scene.updateMatrixWorld(true);
  scene.traverse((object) => {
    objects += 1;
    if (object instanceof THREE.Light) {
      lights[object.type] = (lights[object.type] ?? 0) + 1;
      if (object.castShadow) shadowCastingLights += 1;
    }
    if (!(object instanceof THREE.Mesh)) return;
    meshes += 1;
    const instances = object instanceof THREE.InstancedMesh ? object.count : 1;
    if (object instanceof THREE.InstancedMesh) instancedMeshes += 1;
    triangles += triangleCount(object.geometry) * instances;
    if (object.castShadow) shadowCastingMeshes += 1;
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) {
      materials.add(material);
      collectTextures(material, textures);
    }
    box.setFromObject(object);
    if (!box.isEmpty()) bounds.union(box);
  });

  let fog: SceneSummary['fog'] = null;
  if (scene.fog instanceof THREE.Fog) {
    fog = { type: 'Fog', color: '#' + scene.fog.color.getHexString(), near: scene.fog.near, far: scene.fog.far };
  } else if (scene.fog instanceof THREE.FogExp2) {
    fog = { type: 'FogExp2', color: '#' + scene.fog.color.getHexString(), density: scene.fog.density };
  }

  let background: string | null = null;
  if (scene.background instanceof THREE.Color) background = '#' + scene.background.getHexString();
  else if (scene.background instanceof THREE.Texture) background = 'texture';

  const vec = (v: THREE.Vector3): [number, number, number] => [round(v.x, 3), round(v.y, 3), round(v.z, 3)];
  return {
    objects,
    meshes,
    instancedMeshes,
    triangles,
    materials: materials.size,
    textures: textures.size,
    lights,
    shadowCastingLights,
    shadowCastingMeshes,
    fog,
    background,
    bounds: bounds.isEmpty() ? null : { min: vec(bounds.min), max: vec(bounds.max) },
  };
}

/** Releases GPU resources held by everything in a scene graph. */
export function disposeSceneGraph(scene: THREE.Scene): void {
  const textures = new Set<THREE.Texture>();
  scene.traverse((object) => {
    const renderable = object as Partial<THREE.Mesh>;
    renderable.geometry?.dispose();
    const material = renderable.material;
    const list = Array.isArray(material) ? material : material ? [material] : [];
    for (const m of list) {
      collectTextures(m, textures);
      m.dispose();
    }
    const shadow = (object as { shadow?: THREE.LightShadow }).shadow;
    if (object instanceof THREE.Light && shadow) shadow.dispose();
  });
  if (scene.background instanceof THREE.Texture) textures.add(scene.background);
  if (scene.environment) textures.add(scene.environment);
  for (const texture of textures) texture.dispose();
  scene.clear();
}

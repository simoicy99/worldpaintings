import * as THREE from 'three';
import {
  Controls,
  JUMP_APEX_METRES,
  JUMP_GRAVITY,
  KEY_PITCH_RADIANS_PER_S,
  KEY_TURN_RADIANS_PER_S,
  TAP_WALK_METRES,
  TAP_WALK_SECONDS,
  WALK_SPEED,
} from './controls';
import { FrameTimer, disposeSceneGraph, summariseScene, type FrameSummary, type SceneSummary } from './diagnostics';
import { viewIsStandable, type NamedView } from './views';
import { assertWalkableWorld, type WalkableWorld, type WorldFactory } from './world';

export type ViewerStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface ViewerOptions {
  /** Element whose size the canvas fills; receives drag look and focus. */
  view: HTMLElement;
  joystick: HTMLElement | null;
  /** On-screen Jump button (touch), if present. */
  jumpButton?: HTMLElement | null;
  /** Maximum device pixel ratio. */
  pixelRatioCap: number;
  onStatus(status: ViewerStatus, error?: unknown): void;
  onTouchSeen?(): void;
}

const DEG = Math.PI / 180;
const PITCH_LIMIT = 89 * DEG;
/** Longest simulated step; avoids jumps after a stalled tab or debugger pause. */
const MAX_FRAME_SECONDS = 0.1;
/** Collision sub-step so thin obstacles are not skipped at high speed or low fps. */
const MAX_STEP_METRES = 0.05;
/** A tap ray whose horizontal part is shorter than this (near vertical) walks the way the view faces. */
const TAP_MIN_HORIZONTAL = 0.2;

/** Share of a tap walk's distance covered by normalised time u: quadratic ease-out. */
function easeOutDistance(u: number): number {
  return 1 - (1 - u) * (1 - u);
}
/** How quickly eye height follows kerbs and steps (per second). */
const GROUND_FOLLOW_RATE = 14;
/** Take-off speed that peaks at JUMP_APEX_METRES under JUMP_GRAVITY (v² = 2gh). */
const JUMP_SPEED = Math.sqrt(2 * JUMP_GRAVITY * JUMP_APEX_METRES);
/** Gap the eye keeps below anything overhead (beams, ceilings), well clear of the 5 cm near plane. */
const HEAD_CLEARANCE = 0.3;
/** Less headroom than this and a jump press does nothing. */
const MIN_JUMP_METRES = 0.08;
/** While airborne, overhead is checked again after this much horizontal travel. */
const HEADROOM_RECHECK_METRES = 0.1;
/** Meshes above this many triangles (terrain, merged blocks) are not probed for headroom. */
const HEADROOM_TRIANGLE_CAP = 40_000;
const UP = new THREE.Vector3(0, 1, 0);

interface OverheadCandidate {
  mesh: THREE.Mesh;
  box: THREE.Box3;
}

export interface LandmarkReading {
  name: string;
  world: [number, number, number];
  /** Top-left normalised position on the canvas. */
  uv: [number, number];
  /** Same, relative to the centred frame at `start.aspect` (the painting crop at reset). */
  frameUv: [number, number];
  inFront: boolean;
  /** In front of the camera and inside the canvas. */
  onCanvas: boolean;
}

export interface ViewerReading {
  status: ViewerStatus;
  error: string | null;
  position: [number, number, number];
  /** Degrees, same convention as WalkableWorld.start. */
  yaw: number;
  pitch: number;
  /** Vertical field of view in use, degrees (widened when the canvas is narrower than start.aspect). */
  fov: number;
  eyeHeight: number | null;
  ground: { y: number | null; canStand: boolean } | null;
  /**
   * The jump, read-only. `position` above includes `offset`; the walking eye
   * height (`eyeHeight`) never changes. `headroom` is the last overhead probe
   * (metres the eye may rise, null if nothing was probed since load).
   */
  jump: { grounded: boolean; offset: number; velocity: number; apex: number; jumps: number; headroom: number | null };
  start: WalkableWorld['start'] | null;
  canvas: { cssWidth: number; cssHeight: number; pixelWidth: number; pixelHeight: number; pixelRatio: number; aspect: number };
  landmarks: LandmarkReading[];
  renderer: { drawCalls: number; trianglesDrawn: number; geometries: number; textures: number; programs: number };
  scene: SceneSummary | null;
  frames: FrameSummary;
  loadMs: number | null;
}

function round(value: number, digits = 4): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class Viewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.05, 4000);
  readonly controls: Controls;

  private status: ViewerStatus = 'idle';
  private error: unknown = null;
  private scene: THREE.Scene | null = null;
  private world: WalkableWorld | null = null;
  private sceneSummary: SceneSummary | null = null;
  private loadToken = 0;
  private loadStarted = 0;
  private loadMs: number | null = null;

  private yaw = 0;
  private pitch = 0;
  private readonly position = new THREE.Vector3();
  private eyeHeight = 1.6;
  private warnedSceneError = false;

  /** Height of the eye above its walking height, metres (0 on the ground). */
  private jumpOffset = 0;
  /** Vertical speed of the jump, m/s (positive up). */
  private jumpVelocity = 0;
  private airborne = false;
  /** Highest offset allowed by what is overhead for this jump. */
  private jumpCeiling = Infinity;
  private jumps = 0;
  private lastHeadroom: number | null = null;
  private readonly probeAt = new THREE.Vector2();
  /** Automatic step from a tap: unit direction and time run so far; null when idle. */
  private tapWalk: { dx: number; dz: number; elapsed: number } | null = null;
  private overhead: OverheadCandidate[] = [];
  private readonly raycaster = new THREE.Raycaster();

  private frameHandle = 0;
  private lastFrame: number | null = null;
  private running = false;
  private visible = true;
  private readonly timer = new FrameTimer();
  private readonly resizeObserver: ResizeObserver;
  private readonly intersectionObserver: IntersectionObserver;
  private readonly abort = new AbortController();
  private cssWidth = 1;
  private cssHeight = 1;

  constructor(private readonly options: ViewerOptions) {
    // Throws if WebGL is unavailable; the page reports that.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    // three r187 removed PCFSoftShadowMap; PCFShadowMap is now the soft (Vogel disk) filter.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, options.pixelRatioCap));
    this.renderer.setClearColor(0xd9d2c3, 1);
    this.camera.rotation.order = 'YXZ';

    const canvas = this.renderer.domElement;
    canvas.className = 'stage-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    options.view.prepend(canvas);
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.fail(new Error('The graphics context was lost.'));
    }, { signal: this.abort.signal });

    this.controls = new Controls({
      lookSurface: options.view,
      joystick: options.joystick,
      jumpButton: options.jumpButton ?? null,
      onReset: () => this.reset(),
      onTurnAround: () => this.turnAround(),
      // Only stops the automatic step; the controls already dropped any tap.
      onWalkCancel: () => {
        this.tapWalk = null;
      },
      canTap: () => this.canTap(),
      ...(options.onTouchSeen ? { onTouchSeen: options.onTouchSeen } : {}),
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(options.view);
    this.intersectionObserver = new IntersectionObserver((entries) => {
      this.visible = entries.some((entry) => entry.isIntersecting);
      this.updateLoop();
    });
    this.intersectionObserver.observe(options.view);
    document.addEventListener('visibilitychange', () => this.updateLoop(), { signal: this.abort.signal });
    window.addEventListener('pageshow', () => this.updateLoop(), { signal: this.abort.signal });
    this.resize();
  }

  get currentStatus(): ViewerStatus {
    return this.status;
  }

  /**
   * Builds a world into a fresh scene. Safe to call again (retry/re-enter):
   * an earlier load still in flight is discarded and cleaned up when it lands.
   * `entry` is an optional named place to open at instead of the start pose. It
   * is used only if this world can stand there and the ground agrees; otherwise
   * (and for every later reset) the visitor is at the start pose. The page
   * passes it here and nowhere else: it is not part of the review API.
   */
  async load(getFactory: () => Promise<WorldFactory>, entry: NamedView | null = null): Promise<void> {
    const token = ++this.loadToken;
    this.unloadWorld();
    this.loadStarted = performance.now();
    this.setStatus('loading');
    const scene = new THREE.Scene();
    let world: WalkableWorld | null = null;
    const stale = () => token !== this.loadToken;
    try {
      const factory = await getFactory();
      if (stale()) return disposeSceneGraph(scene);
      const built: unknown = await factory(scene);
      if (stale()) {
        (built as Partial<WalkableWorld> | null)?.dispose?.();
        return disposeSceneGraph(scene);
      }
      assertWalkableWorld(built);
      world = built;

      const [x, y, z] = world.start.position;
      const ground = world.groundY(x, z);
      if (!Number.isFinite(ground)) throw new Error('groundY at the start position is not a finite number.');
      this.scene = scene;
      this.world = world;
      this.eyeHeight = y - ground;
      this.warnedSceneError = false;
      this.jumps = 0;
      this.lastHeadroom = null;
      this.reset();
      if (entry && viewIsStandable(entry, world, this.eyeHeight)) this.enter(entry);
      // Compile shaders before revealing so the first movement does not stutter.
      await this.renderer.compileAsync(scene, this.camera);
      if (stale()) return; // unloadWorld() already released this scene
      this.sceneSummary = summariseScene(scene);
      this.overhead = collectOverhead(scene);
      this.loadMs = performance.now() - this.loadStarted;
      this.timer.reset();
      // A press made while the world was opening is not saved for later.
      this.controls.consumeJump();
      this.setStatus('ready');
    } catch (error) {
      if (stale()) return;
      if (this.world === world) {
        this.world = null;
        this.scene = null;
      }
      try {
        world?.dispose?.();
      } finally {
        disposeSceneGraph(scene);
      }
      this.fail(error);
    }
  }

  /**
   * Releases the current world (and discards any load still in flight)
   * without destroying the renderer, so the next world can reuse it.
   */
  unload(): void {
    this.loadToken += 1;
    this.unloadWorld();
    this.renderer.clear();
    this.setStatus('idle');
  }

  /** Returns to the exact start crop, on the ground. */
  reset(): void {
    this.land();
    this.cancelTapWalk();
    this.controls.consumeJump();
    const world = this.world;
    if (!world) return;
    const [x, y, z] = world.start.position;
    this.position.set(x, y, z);
    this.yaw = world.start.yaw * DEG;
    this.pitch = THREE.MathUtils.clamp(world.start.pitch * DEG, -PITCH_LIMIT, PITCH_LIMIT);
    this.controls.consumeLook();
    this.applyCamera();
    this.renderNow();
  }

  /** Places the visitor at a checked named view; reset() still returns to the start pose. */
  private enter(view: NamedView): void {
    this.cancelTapWalk();
    const [x, y, z] = view.position;
    this.position.set(x, y, z);
    this.yaw = view.yaw * DEG;
    this.pitch = THREE.MathUtils.clamp(view.pitch * DEG, -PITCH_LIMIT, PITCH_LIMIT);
    this.controls.consumeLook();
    this.applyCamera();
    this.renderNow();
  }

  /** Rotates in place only (degrees). For fixed directional review captures. */
  setLook(yawDegrees: number, pitchDegrees: number): void {
    if (!Number.isFinite(yawDegrees) || !Number.isFinite(pitchDegrees)) {
      throw new TypeError('setLook expects finite degrees.');
    }
    this.yaw = yawDegrees * DEG;
    this.pitch = THREE.MathUtils.clamp(pitchDegrees * DEG, -PITCH_LIMIT, PITCH_LIMIT);
    this.applyCamera();
    this.renderNow();
  }

  /**
   * Renders the start pose and returns it cropped to `start.aspect`, so it can
   * be compared with the original at the painting's true proportions.
   */
  captureStartFrame(): HTMLCanvasElement | null {
    const world = this.world;
    if (!world || !this.scene || this.status !== 'ready') return null;
    const saved = { position: this.position.clone(), yaw: this.yaw, pitch: this.pitch, lift: this.jumpOffset };
    const [x, y, z] = world.start.position;
    this.position.set(x, y, z);
    this.jumpOffset = 0;
    this.yaw = world.start.yaw * DEG;
    this.pitch = world.start.pitch * DEG;
    this.applyCamera();
    this.renderer.render(this.scene, this.camera);

    const source = this.renderer.domElement;
    const frame = this.frameRect(source.width, source.height, world.start.aspect);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(frame.width));
    out.height = Math.max(1, Math.round(frame.height));
    // Read in the same task as render(), so preserveDrawingBuffer is not needed.
    out.getContext('2d')?.drawImage(source, frame.x, frame.y, frame.width, frame.height, 0, 0, out.width, out.height);

    this.position.copy(saved.position);
    this.yaw = saved.yaw;
    this.pitch = saved.pitch;
    this.jumpOffset = saved.lift;
    this.applyCamera();
    this.renderNow();
    return out;
  }

  read(): ViewerReading {
    const canvas = this.renderer.domElement;
    const world = this.world;
    let ground: ViewerReading['ground'] = null;
    if (world) {
      const y = this.safeGround(this.position.x, this.position.z);
      ground = { y: y === null ? null : round(y), canStand: this.safeCanStand(this.position.x, this.position.z) };
    }
    const info = this.renderer.info;
    return {
      status: this.status,
      error: this.error === null ? null : message(this.error),
      position: [round(this.position.x), round(this.position.y + this.jumpOffset), round(this.position.z)],
      yaw: round(this.yaw / DEG, 3),
      pitch: round(this.pitch / DEG, 3),
      fov: round(this.camera.fov, 3),
      eyeHeight: world ? round(this.eyeHeight) : null,
      ground,
      jump: {
        grounded: !this.airborne,
        offset: round(this.jumpOffset),
        velocity: round(this.jumpVelocity),
        apex: JUMP_APEX_METRES,
        jumps: this.jumps,
        headroom: this.lastHeadroom === null ? null : round(this.lastHeadroom),
      },
      start: world ? structuredClone(world.start) : null,
      canvas: {
        cssWidth: this.cssWidth,
        cssHeight: this.cssHeight,
        pixelWidth: canvas.width,
        pixelHeight: canvas.height,
        pixelRatio: this.renderer.getPixelRatio(),
        aspect: round(this.cssWidth / this.cssHeight),
      },
      landmarks: this.readLandmarks(),
      renderer: {
        drawCalls: info.render.calls,
        trianglesDrawn: info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs?.length ?? 0,
      },
      scene: this.sceneSummary,
      frames: this.timer.summary(),
      loadMs: this.loadMs === null ? null : Math.round(this.loadMs),
    };
  }

  dispose(): void {
    this.loadToken += 1;
    this.stopLoop();
    this.unloadWorld();
    this.controls.dispose();
    this.resizeObserver.disconnect();
    this.intersectionObserver.disconnect();
    this.abort.abort();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.status = 'idle';
  }

  private unloadWorld(): void {
    const world = this.world;
    const scene = this.scene;
    this.world = null;
    this.scene = null;
    this.sceneSummary = null;
    this.overhead = [];
    this.loadMs = null;
    this.error = null;
    this.land();
    this.controls.releaseAll();
    if (world || scene) {
      try {
        world?.dispose?.();
      } catch (error) {
        console.error('World dispose failed', error);
      }
      if (scene) disposeSceneGraph(scene);
      this.renderer.renderLists.dispose();
    }
    this.updateLoop();
  }

  private fail(error: unknown): void {
    console.error(error);
    this.error = error;
    this.setStatus('error');
  }

  private setStatus(status: ViewerStatus): void {
    this.status = status;
    this.updateLoop();
    this.options.onStatus(status, status === 'error' ? this.error : undefined);
  }

  private resize(): void {
    const rect = this.options.view.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    if (width === this.cssWidth && height === this.cssHeight) return;
    this.cssWidth = width;
    this.cssHeight = height;
    this.renderer.setSize(width, height, false);
    this.applyCamera();
    this.renderNow();
  }

  /**
   * Fits the start crop inside any canvas: the vertical fov is the scene's
   * when the canvas is at least as wide as start.aspect, and is widened to
   * keep the same horizontal field when the canvas is narrower.
   */
  private applyCamera(): void {
    const aspect = this.cssWidth / this.cssHeight;
    const start = this.world?.start;
    let fov = start?.fov ?? 50;
    if (start && aspect < start.aspect) {
      const halfHeight = Math.tan((fov * DEG) / 2) * (start.aspect / aspect);
      fov = (2 * Math.atan(halfHeight)) / DEG;
    }
    this.camera.aspect = aspect;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.camera.position.copy(this.position);
    this.camera.position.y += this.jumpOffset;
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.updateMatrixWorld(true);
  }

  private frameRect(width: number, height: number, frameAspect: number) {
    const aspect = width / height;
    if (aspect >= frameAspect) {
      const w = height * frameAspect;
      return { x: (width - w) / 2, y: 0, width: w, height };
    }
    const h = width / frameAspect;
    return { x: 0, y: (height - h) / 2, width, height: h };
  }

  private readLandmarks(): LandmarkReading[] {
    const world = this.world;
    if (!world) return [];
    const aspect = this.cssWidth / this.cssHeight;
    const frameAspect = world.start.aspect;
    const fw = aspect >= frameAspect ? frameAspect / aspect : 1;
    const fh = aspect >= frameAspect ? 1 : aspect / frameAspect;
    const out: LandmarkReading[] = [];
    const worldPos = new THREE.Vector3();
    const viewPos = new THREE.Vector3();
    for (const [name, object] of Object.entries(world.landmarks)) {
      object.updateWorldMatrix(true, false);
      object.getWorldPosition(worldPos);
      viewPos.copy(worldPos).applyMatrix4(this.camera.matrixWorldInverse);
      const ndc = worldPos.clone().project(this.camera);
      const u = (ndc.x + 1) / 2;
      const v = (1 - ndc.y) / 2;
      const inFront = viewPos.z < 0;
      out.push({
        name,
        world: [round(worldPos.x), round(worldPos.y), round(worldPos.z)],
        uv: [round(u), round(v)],
        frameUv: [round((u - (1 - fw) / 2) / fw), round((v - (1 - fh) / 2) / fh)],
        inFront,
        onCanvas: inFront && u >= 0 && u <= 1 && v >= 0 && v <= 1,
      });
    }
    return out;
  }

  private safeCanStand(x: number, z: number): boolean {
    try {
      return this.world?.canStand(x, z) === true;
    } catch (error) {
      this.warnSceneError(error);
      return false;
    }
  }

  private safeGround(x: number, z: number): number | null {
    try {
      const y = this.world?.groundY(x, z);
      return typeof y === 'number' && Number.isFinite(y) ? y : null;
    } catch (error) {
      this.warnSceneError(error);
      return null;
    }
  }

  private warnSceneError(error: unknown): void {
    if (this.warnedSceneError) return;
    this.warnedSceneError = true;
    console.error('Scene canStand/groundY threw', error);
  }

  private update(dt: number): void {
    const look = this.controls.consumeLook();
    const turn = this.controls.turnIntent();
    this.yaw += look.yaw + turn.yaw * KEY_TURN_RADIANS_PER_S * dt;
    this.pitch = THREE.MathUtils.clamp(
      this.pitch + look.pitch + turn.pitch * KEY_PITCH_RADIANS_PER_S * dt,
      -PITCH_LIMIT,
      PITCH_LIMIT,
    );
    // Keep yaw readable in (-180°, 180°].
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));

    // Idle frames (no tap, no automatic step) never look at the DOM.
    const tap = this.controls.consumeTap();
    if (tap !== null || this.tapWalk !== null) {
      // An open dialog (compare, original, collection) stops any automatic walk and takes no tap.
      if (document.querySelector('dialog[open]') !== null) this.cancelTapWalk();
      else if (tap !== null) this.startTapWalk(tap.x, tap.y);
    }
    const intent = this.controls.moveIntent();
    let dx = 0;
    let dz = 0;
    if (intent.forward !== 0 || intent.strafe !== 0) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      // Forward is (-sin, -cos); right is (cos, -sin) on the XZ plane.
      dx = (-sin * intent.forward + cos * intent.strafe) * WALK_SPEED * dt;
      dz = (-cos * intent.forward - sin * intent.strafe) * WALK_SPEED * dt;
    }
    const walk = this.tapWalk;
    if (walk !== null) {
      const metres = this.advanceTapWalk(walk, dt);
      dx += walk.dx * metres;
      dz += walk.dz * metres;
    }
    if (dx !== 0 || dz !== 0) {
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_STEP_METRES));
      for (let i = 0; i < steps; i += 1) {
        if (!this.step(dx / steps, dz / steps)) {
          // Blocked: an automatic walk ends rather than pressing against the wall.
          this.tapWalk = null;
          break;
        }
      }
    }

    // The walking eye keeps following the ground (kerbs, stairs, the bridge
    // deck) during a jump too; the jump is a separate lift above it, so steps
    // and landings never pop and the eye height itself never changes.
    const ground = this.safeGround(this.position.x, this.position.z);
    if (ground !== null) {
      const target = ground + this.eyeHeight;
      this.position.y += (target - this.position.y) * (1 - Math.exp(-GROUND_FOLLOW_RATE * dt));
    }

    if (this.controls.consumeJump() && !this.airborne) this.takeOff();
    if (this.airborne) this.fly(dt);
    this.applyCamera();
  }

  /** Starts a jump from the ground, lowered if something is overhead. */
  private takeOff(): void {
    const headroom = this.headroom();
    if (headroom < MIN_JUMP_METRES) return;
    const apex = Math.min(JUMP_APEX_METRES, headroom);
    this.airborne = true;
    this.jumpCeiling = headroom;
    // Same gravity, lower peak: the arc stays smooth instead of bumping the ceiling.
    this.jumpVelocity = apex >= JUMP_APEX_METRES ? JUMP_SPEED : Math.sqrt(2 * JUMP_GRAVITY * apex);
    this.jumpOffset = 0;
    this.jumps += 1;
  }

  /**
   * Exact ballistic step (constant gravity integrated in closed form), so the
   * peak height and air time are the same at any frame rate.
   */
  private fly(dt: number): void {
    let offset = this.jumpOffset + this.jumpVelocity * dt - 0.5 * JUMP_GRAVITY * dt * dt;
    let velocity = this.jumpVelocity - JUMP_GRAVITY * dt;
    if (Math.hypot(this.position.x - this.probeAt.x, this.position.z - this.probeAt.y) > HEADROOM_RECHECK_METRES) {
      this.jumpCeiling = this.headroom();
    }
    if (offset > this.jumpCeiling) {
      offset = Math.max(0, this.jumpCeiling);
      velocity = Math.min(velocity, 0);
    }
    if (offset <= 0 && velocity <= 0) {
      this.land();
      return;
    }
    this.jumpOffset = offset;
    this.jumpVelocity = velocity;
  }

  /** Back on the ground: no lift, no vertical speed. */
  private land(): void {
    this.airborne = false;
    this.jumpOffset = 0;
    this.jumpVelocity = 0;
    this.jumpCeiling = Infinity;
  }

  /**
   * How far the eye may rise here before it comes within HEAD_CLEARANCE of
   * something overhead (at most the full apex). One upward ray from the
   * walking eye, against only the meshes whose bounds cover this spot.
   */
  private headroom(): number {
    const { x, y, z } = this.position;
    this.probeAt.set(x, z);
    const reach = JUMP_APEX_METRES + HEAD_CLEARANCE;
    const meshes: THREE.Mesh[] = [];
    for (const { mesh, box } of this.overhead) {
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue;
      if (box.max.y <= y || box.min.y >= y + reach) continue;
      meshes.push(mesh);
    }
    let headroom = JUMP_APEX_METRES;
    if (meshes.length > 0) {
      this.raycaster.set(this.position, UP);
      this.raycaster.near = 0;
      this.raycaster.far = reach;
      try {
        const hit = this.raycaster.intersectObjects(meshes, false)[0];
        if (hit) headroom = Math.min(headroom, Math.max(0, hit.distance - HEAD_CLEARANCE));
      } catch (error) {
        this.warnSceneError(error);
      }
    }
    this.lastHeadroom = headroom;
    return headroom;
  }

  /** Moves if possible, otherwise slides along whichever axis stays walkable. */
  private step(dx: number, dz: number): boolean {
    const { x, z } = this.position;
    if (this.safeCanStand(x + dx, z + dz)) {
      this.position.x = x + dx;
      this.position.z = z + dz;
      return true;
    }
    const axes: Array<[number, number]> = Math.abs(dx) >= Math.abs(dz) ? [[dx, 0], [0, dz]] : [[0, dz], [dx, 0]];
    for (const [ax, az] of axes) {
      if ((ax !== 0 || az !== 0) && this.safeCanStand(x + ax, z + az)) {
        this.position.x = x + ax;
        this.position.z = z + az;
        return true;
      }
    }
    return false;
  }

  /** Turns 180° in place and levels the view. Never moves the visitor. */
  turnAround(): void {
    if (this.status !== 'ready') return;
    this.cancelTapWalk();
    this.controls.consumeLook();
    this.yaw = Math.atan2(Math.sin(this.yaw + Math.PI), Math.cos(this.yaw + Math.PI));
    this.pitch = 0;
    this.applyCamera();
    this.renderNow();
  }

  /** Stops an automatic walk, drops a tap not yet used and cancels a press still held. */
  private cancelTapWalk(): void {
    this.tapWalk = null;
    this.controls.cancelTap();
  }

  /** A stage tap may start a step only on a ready world with no dialog open. */
  private canTap(): boolean {
    return this.status === 'ready' && document.querySelector('dialog[open]') === null;
  }

  /**
   * Starts a short walk toward the point of the stage that was tapped: the
   * horizontal part of its view ray. A ray that points almost straight up or
   * down has no useful direction, so the view's own forward is used instead.
   */
  private startTapWalk(clientX: number, clientY: number): void {
    const rect = this.options.view.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.applyCamera();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((clientY - rect.top) / rect.height) * 2,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const direction = this.raycaster.ray.direction;
    let dx = direction.x;
    let dz = direction.z;
    let length = Math.hypot(dx, dz);
    if (length < TAP_MIN_HORIZONTAL) {
      dx = -Math.sin(this.yaw);
      dz = -Math.cos(this.yaw);
      length = 1;
    }
    // A new tap retargets: the walk restarts from rest toward the new point.
    this.tapWalk = { dx: dx / length, dz: dz / length, elapsed: 0 };
  }

  /** Metres this frame of the tap walk covers: 1.25 m over 0.5 s, easing out. */
  private advanceTapWalk(walk: { elapsed: number }, dt: number): number {
    const before = walk.elapsed / TAP_WALK_SECONDS;
    walk.elapsed = Math.min(walk.elapsed + dt, TAP_WALK_SECONDS);
    const after = walk.elapsed / TAP_WALK_SECONDS;
    if (walk.elapsed >= TAP_WALK_SECONDS) this.tapWalk = null;
    return TAP_WALK_METRES * (easeOutDistance(after) - easeOutDistance(before));
  }

  private renderNow(): void {
    if (this.scene && this.status !== 'error') this.renderer.render(this.scene, this.camera);
  }

  private updateLoop(): void {
    const shouldRun = this.status === 'ready' && this.visible && document.visibilityState === 'visible';
    if (shouldRun && !this.running) {
      this.running = true;
      this.lastFrame = null;
      this.frameHandle = requestAnimationFrame((t) => this.frame(t));
    } else if (!shouldRun) {
      this.stopLoop();
      this.cancelTapWalk();
      if (this.status !== 'ready') this.controls.releaseAll();
    }
  }

  private stopLoop(): void {
    this.running = false;
    cancelAnimationFrame(this.frameHandle);
  }

  private frame(time: number): void {
    if (!this.running || !this.scene) return;
    const interval = this.lastFrame === null ? null : time - this.lastFrame;
    this.lastFrame = time;
    const dt = Math.min((interval ?? 16.7) / 1000, MAX_FRAME_SECONDS);
    const begin = performance.now();
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.timer.record(interval, performance.now() - begin);
    this.frameHandle = requestAnimationFrame((t) => this.frame(t));
  }
}

function triangles(mesh: THREE.Mesh): number {
  const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
  if (!geometry) return 0;
  const count = geometry.index ? geometry.index.count : geometry.getAttribute('position')?.count ?? 0;
  const instances = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
  return (count / 3) * instances;
}

/**
 * Meshes a jump could bump into: visible, solid (rain, mist and glows that do
 * not write depth are ignored), and small enough to ray-test in a frame.
 * Scenes are static once built, so world bounds are taken once at load.
 */
function collectOverhead(scene: THREE.Scene): OverheadCandidate[] {
  const out: OverheadCandidate[] = [];
  scene.updateMatrixWorld(true);
  scene.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const solid = materials.some((m: THREE.Material) => m.visible && m.depthWrite && !(m.transparent && m.opacity < 0.5));
    if (!solid || triangles(object) > HEADROOM_TRIANGLE_CAP) return;
    const box = new THREE.Box3().setFromObject(object);
    if (!box.isEmpty()) out.push({ mesh: object, box });
  });
  return out;
}

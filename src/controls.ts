/**
 * Input for walking: keyboard, press-and-drag look, and a touch joystick.
 *
 * The controls only collect intent; the viewer integrates it each frame.
 * Mouse/touch drag uses the "grab the scene" convention of panorama viewers:
 * dragging right turns the view left, dragging down tilts it up.
 */

/** Walking speed in metres per second. */
export const WALK_SPEED = 2.7;
/** Mouse or pen drag: π radians (180°) per 800 CSS pixels. */
export const MOUSE_LOOK_RADIANS_PER_PX = Math.PI / 800;
/** Touch drag: π radians (180°) per 500 CSS pixels (phone stages are narrow). */
export const TOUCH_LOOK_RADIANS_PER_PX = Math.PI / 500;
/** Q / E turning: 90° per second. */
export const KEY_TURN_RADIANS_PER_S = Math.PI / 2;
/** Page Up / Page Down looking: 60° per second. */
export const KEY_PITCH_RADIANS_PER_S = Math.PI / 3;
/** Joystick travel radius as a fraction of its base radius, and dead zone. */
const JOYSTICK_TRAVEL = 0.62;
const JOYSTICK_DEAD_ZONE = 0.12;

const MOVE_KEYS: Record<string, [strafe: number, forward: number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};
const TURN_KEYS: Record<string, [yaw: number, pitch: number]> = {
  KeyQ: [1, 0],
  KeyE: [-1, 0],
  PageUp: [0, 1],
  PageDown: [0, -1],
};

export interface MoveIntent {
  /** Right is positive. */
  strafe: number;
  /** Forward is positive. Combined length is at most 1. */
  forward: number;
}

export interface ControlsOptions {
  /** Element that receives press-and-drag look (the stage canvas). */
  lookSurface: HTMLElement;
  /** Touch joystick base with a `.joystick-knob` child, if present. */
  joystick: HTMLElement | null;
  onReset(): void;
  /** Called on the first touch so the page can reveal touch affordances. */
  onTouchSeen?(): void;
}

function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'image'].includes(target.type);
  }
  return false;
}

export class Controls {
  private readonly keys = new Set<string>();
  private lookYaw = 0;
  private lookPitch = 0;
  private lookPointer: { id: number; x: number; y: number; rate: number } | null = null;
  private joystickPointer: number | null = null;
  private joystickVector = { strafe: 0, forward: 0 };
  private readonly abort = new AbortController();
  private enabled = true;

  constructor(private readonly options: ControlsOptions) {
    const signal = this.abort.signal;
    window.addEventListener('keydown', (e) => this.onKeyDown(e), { signal });
    window.addEventListener('keyup', (e) => this.onKeyUp(e), { signal });
    window.addEventListener('blur', () => this.releaseAll(), { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') this.releaseAll();
    }, { signal });

    const surface = options.lookSurface;
    surface.addEventListener('pointerdown', (e) => this.onLookDown(e), { signal });
    surface.addEventListener('pointermove', (e) => this.onLookMove(e), { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      surface.addEventListener(type, (e) => this.onLookUp(e), { signal });
    }

    const stick = options.joystick;
    if (stick) {
      stick.addEventListener('pointerdown', (e) => this.onStickDown(e), { signal });
      stick.addEventListener('pointermove', (e) => this.onStickMove(e), { signal });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        stick.addEventListener(type, (e) => this.onStickUp(e), { signal });
      }
    }
  }

  /** Normalised walking intent; diagonals never exceed unit length. */
  moveIntent(): MoveIntent {
    let strafe = this.joystickVector.strafe;
    let forward = this.joystickVector.forward;
    for (const code of this.keys) {
      const move = MOVE_KEYS[code];
      if (move) {
        strafe += move[0];
        forward += move[1];
      }
    }
    const length = Math.hypot(strafe, forward);
    if (length > 1) {
      strafe /= length;
      forward /= length;
    }
    return { strafe, forward };
  }

  /** Held turn keys as -1..1 per axis (positive yaw = left, positive pitch = up). */
  turnIntent(): { yaw: number; pitch: number } {
    let yaw = 0;
    let pitch = 0;
    for (const code of this.keys) {
      const turn = TURN_KEYS[code];
      if (turn) {
        yaw += turn[0];
        pitch += turn[1];
      }
    }
    return { yaw: Math.sign(yaw), pitch: Math.sign(pitch) };
  }

  /** Radians of drag look accumulated since the last call. */
  consumeLook(): { yaw: number; pitch: number } {
    const look = { yaw: this.lookYaw, pitch: this.lookPitch };
    this.lookYaw = 0;
    this.lookPitch = 0;
    return look;
  }

  isActive(): boolean {
    return this.keys.size > 0 || this.lookPointer !== null || this.joystickPointer !== null;
  }

  releaseAll(): void {
    this.keys.clear();
    this.lookYaw = 0;
    this.lookPitch = 0;
    if (this.lookPointer) this.releaseCapture(this.options.lookSurface, this.lookPointer.id);
    this.lookPointer = null;
    if (this.joystickPointer !== null && this.options.joystick) {
      this.releaseCapture(this.options.joystick, this.joystickPointer);
    }
    this.joystickPointer = null;
    this.setStick(0, 0);
    this.options.lookSurface.classList.remove('is-dragging');
  }

  dispose(): void {
    this.releaseAll();
    this.abort.abort();
  }

  /**
   * Input only belongs to the walk while the stage is on screen. When the
   * page shows something else (the gallery), keys scroll and type normally.
   */
  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (!enabled) this.releaseAll();
  }

  private ignoreKeyEvent(e: KeyboardEvent): boolean {
    if (!this.enabled) return true;
    if (isTextEntry(e.target)) return true;
    // Keys belong to an open modal (collection, compare, original), not the walk.
    if (e.target instanceof Element && e.target.closest('dialog[open]')) return true;
    return document.querySelector('dialog[open]') !== null;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Meta' || e.metaKey || e.ctrlKey || e.altKey) {
      // macOS drops keyup for keys held with Cmd; never let a key stick.
      if (e.key === 'Meta') this.keys.clear();
      return;
    }
    if (this.ignoreKeyEvent(e)) return;
    const code = e.code;
    if (code === 'KeyR') {
      if (!e.repeat) this.options.onReset();
      e.preventDefault();
      return;
    }
    if (code in MOVE_KEYS || code in TURN_KEYS) {
      this.keys.add(code);
      e.preventDefault();
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onLookDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') this.options.onTouchSeen?.();
    if (!this.enabled) return;
    if (this.lookPointer !== null) return; // one look pointer at a time
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rate = e.pointerType === 'touch' ? TOUCH_LOOK_RADIANS_PER_PX : MOUSE_LOOK_RADIANS_PER_PX;
    this.lookPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, rate };
    this.options.lookSurface.setPointerCapture(e.pointerId);
    this.options.lookSurface.classList.add('is-dragging');
    // Keep keyboard walking available after a click on the stage.
    if (document.activeElement !== this.options.lookSurface) {
      this.options.lookSurface.focus({ preventScroll: true });
    }
    e.preventDefault();
  }

  private onLookMove(e: PointerEvent): void {
    const p = this.lookPointer;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    this.lookYaw += dx * p.rate;
    this.lookPitch += dy * p.rate;
  }

  private onLookUp(e: PointerEvent): void {
    if (!this.lookPointer || this.lookPointer.id !== e.pointerId) return;
    this.releaseCapture(this.options.lookSurface, e.pointerId);
    this.lookPointer = null;
    this.options.lookSurface.classList.remove('is-dragging');
  }

  private onStickDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') this.options.onTouchSeen?.();
    if (!this.enabled || this.joystickPointer !== null || !this.options.joystick) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.joystickPointer = e.pointerId;
    this.options.joystick.setPointerCapture(e.pointerId);
    this.options.joystick.classList.add('is-active');
    this.updateStick(e);
    e.preventDefault();
  }

  private onStickMove(e: PointerEvent): void {
    if (this.joystickPointer === e.pointerId) this.updateStick(e);
  }

  private onStickUp(e: PointerEvent): void {
    if (this.joystickPointer !== e.pointerId || !this.options.joystick) return;
    this.releaseCapture(this.options.joystick, e.pointerId);
    this.joystickPointer = null;
    this.options.joystick.classList.remove('is-active');
    this.setStick(0, 0);
  }

  private updateStick(e: PointerEvent): void {
    const stick = this.options.joystick;
    if (!stick) return;
    const rect = stick.getBoundingClientRect();
    const radius = (rect.width / 2) * JOYSTICK_TRAVEL;
    let x = (e.clientX - (rect.left + rect.width / 2)) / radius;
    let y = (e.clientY - (rect.top + rect.height / 2)) / radius;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    this.setStick(x, y);
  }

  /** x right, y down, both in -1..1 of joystick travel. */
  private setStick(x: number, y: number): void {
    const length = Math.hypot(x, y);
    const live = length > JOYSTICK_DEAD_ZONE;
    // Rescale so output ramps from 0 at the dead zone edge to 1 at full travel.
    const scale = live ? (length - JOYSTICK_DEAD_ZONE) / (1 - JOYSTICK_DEAD_ZONE) / length : 0;
    this.joystickVector = { strafe: x * scale, forward: -y * scale };
    const knob = this.options.joystick?.querySelector<HTMLElement>('.joystick-knob');
    if (knob) {
      knob.style.setProperty('--x', String(x));
      knob.style.setProperty('--y', String(y));
    }
  }

  private releaseCapture(element: HTMLElement, pointerId: number): void {
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
  }
}

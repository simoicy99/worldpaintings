/**
 * Input for walking: keyboard, press-and-drag look, a quick click or tap on the
 * stage (a short step toward it), a touch joystick and a Jump button.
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
/** Jump: peak height of the eye above its walking height, metres. */
export const JUMP_APEX_METRES = 0.6;
/** Jump gravity, m/s² (stronger than 9.81 for a brisk hop: about 0.53 s in the air). */
export const JUMP_GRAVITY = 17;
/** Joystick travel radius as a fraction of its base radius, and dead zone. */
const JOYSTICK_TRAVEL = 0.62;
const JOYSTICK_DEAD_ZONE = 0.12;
/** A click or tap on the stage steps 1.25 m toward it over 0.5 s, easing out. */
export const TAP_WALK_METRES = 1.25;
export const TAP_WALK_SECONDS = 0.5;
/** A press counts as a tap only if it stays within this many CSS pixels and lifts within this time. */
const TAP_SLOP_PX = 8;
const TAP_MAX_MS = 350;

const MOVE_KEYS: Record<string, [strafe: number, forward: number]> = {
  KeyW: [0, 1],
  ArrowUp: [0, 1],
  KeyS: [0, -1],
  ArrowDown: [0, -1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
};
const TURN_KEYS: Record<string, [yaw: number, pitch: number]> = {
  KeyQ: [1, 0],
  KeyE: [-1, 0],
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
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
  /** On-screen Jump button, if present. */
  jumpButton?: HTMLElement | null;
  onReset(): void;
  /** T key: turn around in place. */
  onTurnAround?(): void;
  /** Manual input or a pad, look drag, blur and similar: stop any automatic walk. Must not call back into the controls. */
  onWalkCancel?(): void;
  /** Whether a quick press on the stage may step now (ready world, no dialog open). Defaults to true. */
  canTap?(): boolean;
  /** Called on the first touch so the page can reveal touch affordances. */
  onTouchSeen?(): void;
}

/**
 * Elements where Space has its own meaning (press a button, follow a link,
 * toggle a control). Space jumps only when focus is on the scene or the page.
 */
function isSpaceControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return target.closest('button, a[href], input, select, textarea, summary, [contenteditable], [role="button"], [role="link"], [role="checkbox"], [role="switch"], [role="slider"], [role="tab"], [role="menuitem"], [role="option"]') !== null;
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
  private lookPointer: {
    id: number;
    x: number;
    y: number;
    rate: number;
    startX: number;
    startY: number;
    startedAt: number;
    /** Moved past the tap slop, or a second pointer arrived: never a tap. */
    moved: boolean;
  } | null = null;
  /** A quick press-and-lift on the stage, not yet used by the viewer. */
  private pendingTap: { x: number; y: number } | null = null;
  private joystickPointer: number | null = null;
  private joystickVector = { strafe: 0, forward: 0 };
  /** One-shot jump press, consumed by the next frame whether or not it can be used. */
  private jumpPressed = false;
  /** Space is down: its auto-repeat and a held key never press again. */
  private spaceHeld = false;
  private jumpPointer: number | null = null;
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

    const jump = options.jumpButton;
    if (jump) {
      // Pointer down, not click: a finger can press it while others hold the pad
      // and drag the view, and it answers at once rather than on release.
      jump.addEventListener('pointerdown', (e) => this.onJumpDown(e), { signal });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
        jump.addEventListener(type, (e) => this.onJumpUp(e), { signal });
      }
      // Keyboard and assistive activation arrive as a click with no pointer (detail 0).
      jump.addEventListener('click', (e) => {
        if (e.detail === 0 && this.enabled) this.jumpPressed = true;
      }, { signal });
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

  /**
   * True once per press of Space or Jump, then false until the next press.
   * The viewer decides whether the press can be used (only on the ground); an
   * unusable press is dropped, never stored for later, so it cannot bunny hop.
   */
  consumeJump(): boolean {
    const pressed = this.jumpPressed;
    this.jumpPressed = false;
    return pressed;
  }

  /** The tap on the stage not yet used, as a client point, or null. */
  consumeTap(): { x: number; y: number } | null {
    const tap = this.pendingTap;
    this.pendingTap = null;
    return tap;
  }

  isActive(): boolean {
    return this.keys.size > 0 || this.lookPointer !== null || this.joystickPointer !== null || this.jumpPointer !== null;
  }

  /**
   * Drops a tap not yet used and invalidates a look press still held, so its
   * later lift cannot step. Called by the viewer on reset, turn and similar.
   */
  cancelTap(): void {
    this.pendingTap = null;
    if (this.lookPointer) this.lookPointer.moved = true;
  }

  /** Manual input or a pad starts: no tap, and any automatic walk stops. */
  private cancelWalk(): void {
    this.cancelTap();
    this.options.onWalkCancel?.();
  }

  releaseAll(): void {
    this.keys.clear();
    this.jumpPressed = false;
    this.spaceHeld = false;
    this.pendingTap = null;
    this.options.onWalkCancel?.();
    const jump = this.options.jumpButton;
    if (this.jumpPointer !== null && jump) this.releaseCapture(jump, this.jumpPointer);
    this.jumpPointer = null;
    jump?.classList.remove('is-active');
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
      if (e.key === 'Meta') {
        this.keys.clear();
        this.spaceHeld = false;
      }
      return;
    }
    if (this.ignoreKeyEvent(e)) return;
    const code = e.code;
    if (code === 'KeyR') {
      if (!e.repeat) this.options.onReset();
      e.preventDefault();
      return;
    }
    if (code === 'KeyT') {
      if (!e.repeat) {
        this.cancelWalk();
        this.options.onTurnAround?.();
      }
      e.preventDefault();
      return;
    }
    if (code === 'Space') {
      // A focused button, link or control keeps Space for itself.
      if (isSpaceControl(e.target)) return;
      e.preventDefault();
      if (e.repeat || this.spaceHeld) return;
      this.spaceHeld = true;
      this.jumpPressed = true;
      return;
    }
    if (code in MOVE_KEYS || code in TURN_KEYS) {
      this.keys.add(code);
      this.cancelWalk();
      e.preventDefault();
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'Space') this.spaceHeld = false;
  }

  private onJumpDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') this.options.onTouchSeen?.();
    const jump = this.options.jumpButton;
    if (!this.enabled || !jump || this.jumpPointer !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Only the concurrent look finger loses its tap; a running automatic step is kept.
    if (this.lookPointer) this.lookPointer.moved = true;
    // Keep focus (and the keyboard) on the scene; no text selection or callout.
    e.preventDefault();
    this.jumpPointer = e.pointerId;
    jump.setPointerCapture(e.pointerId);
    jump.classList.add('is-active');
    this.jumpPressed = true;
  }

  private onJumpUp(e: PointerEvent): void {
    const jump = this.options.jumpButton;
    if (this.jumpPointer !== e.pointerId || !jump) return;
    this.releaseCapture(jump, e.pointerId);
    this.jumpPointer = null;
    jump.classList.remove('is-active');
  }

  private onLookDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') this.options.onTouchSeen?.();
    if (!this.enabled) return;
    if (this.lookPointer !== null) {
      // A second pointer is multi-touch, never a tap; one look pointer at a time.
      this.lookPointer.moved = true;
      return;
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const rate = e.pointerType === 'touch' ? TOUCH_LOOK_RADIANS_PER_PX : MOUSE_LOOK_RADIANS_PER_PX;
    // A press made while keys or the pad are held, or that is not the primary pointer, is look only.
    const manualHeld = this.keys.size > 0 || this.joystickPointer !== null;
    this.lookPointer = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      rate,
      startX: e.clientX,
      startY: e.clientY,
      startedAt: performance.now(),
      moved: !e.isPrimary || manualHeld,
    };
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
    if (!p.moved && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) > TAP_SLOP_PX) {
      // A drag is look only: it stops any automatic walk.
      p.moved = true;
      this.cancelWalk();
    }
  }

  private onLookUp(e: PointerEvent): void {
    const p = this.lookPointer;
    if (!p || p.id !== e.pointerId) return;
    this.releaseCapture(this.options.lookSurface, e.pointerId);
    this.lookPointer = null;
    this.options.lookSurface.classList.remove('is-dragging');
    // Only a lift counts; a cancelled or lost capture never steps. The lift point
    // is checked too, since a move at the very end may not have been reported.
    if (e.type !== 'pointerup' || p.moved) return;
    const lift = Math.hypot(e.clientX - p.startX, e.clientY - p.startY);
    if (lift > TAP_SLOP_PX || performance.now() - p.startedAt > TAP_MAX_MS) return;
    if (this.keys.size > 0 || this.joystickPointer !== null) return;
    if (this.options.canTap?.() === false) return;
    this.pendingTap = { x: e.clientX, y: e.clientY };
  }

  private onStickDown(e: PointerEvent): void {
    if (e.pointerType === 'touch') this.options.onTouchSeen?.();
    if (!this.enabled || this.joystickPointer !== null || !this.options.joystick) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.joystickPointer = e.pointerId;
    this.cancelWalk();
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

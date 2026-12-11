import type { InputDeviceProfile } from '../types/platform';

export interface DriverInputState {
  throttle: number; // 0..1 (W / Up / Gamepad RT / Touch GAS)
  reverse: number; // 0..1 (S / Down / Gamepad LT / Touch REV)
  brake: number; // 0..1 (Space / Gamepad X / Touch BRK)
  clutch: number; // 0..1 (Left Ctrl / K / Gamepad Y / Touch CLT)
  steer: number; // -1 (A/Left) .. +1 (D/Right)
  handbrake: boolean; // Shift / Gamepad A/B / Touch H-BRK
  shiftUp: boolean; // Edge-triggered upshift (Period / Equal / Gamepad RB / Touch +)
  shiftDown: boolean; // Edge-triggered downshift (Comma / Minus / Gamepad LB / Touch -)
  directGear: number | null; // Edge-triggered direct gear selection (-1=R, 0=N, 1..5)
}

export interface InputDiagnosticsSnapshot {
  joystickX: number;
  joystickY: number;
  throttle: number;
  brake: number;
  reverse: number;
  steeringOutput: number;
  handbrake: boolean;
  activeDevice: InputDeviceProfile;
}

/**
 * Unified zero-React-overhead input manager for Keyboard, Gamepad, Mobile Touch,
 * rotatable on-screen steering wheel (with spring return-to-center), variable pedals,
 * and dedicated touch camera-look gesture piping.
 */
class InputManager {
  private keys = new Set<string>();
  private touchThrottle = 0;
  private touchReverse = 0;
  private touchBrake = 0;
  private touchClutch = 0;
  private touchSteer = 0;
  private touchSteerTarget = 0;
  private touchSteerHeld = false;
  private touchHandbrake = false;
  private joystickX = 0;
  private joystickY = 0;
  private lastSampled: DriverInputState = {
    throttle: 0,
    reverse: 0,
    brake: 0,
    clutch: 0,
    steer: 0,
    handbrake: false,
    shiftUp: false,
    shiftDown: false,
    directGear: null,
  };

  // Remote Smartphone Companion Joystick state (WebSocket /ws/controller)
  private remoteThrottle = 0;
  private remoteReverse = 0;
  private remoteBrake = 0;
  private remoteSteer = 0;
  private remoteHandbrake = false;
  private remoteLastUpdateMs = 0;

  // Dedicated mobile camera-look gesture deltas (never interferes with steering/pedals)
  private pendingLookDx = 0;
  private pendingLookDy = 0;
  private pendingLookRecenter = false;

  // One-shot queued gear shift requests (consumed on next simulation sample)
  private queuedShiftUp = false;
  private queuedShiftDown = false;
  private queuedDirectGear: number | null = null;

  // Edge detection for gamepad shoulder buttons (RB/LB)
  private prevGpShiftUp = false;
  private prevGpShiftDown = false;

  private activeDevice: InputDeviceProfile = 'desktop';
  private deviceListener: ((device: InputDeviceProfile) => void) | null = null;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundVisibilityChange: () => void;
  private attached = false;

  constructor() {
    this.boundKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      this.notifyDevice('desktop');
      const code = e.code;
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (code === 'Period' || code === 'Equal' || code === 'NumpadAdd' || code === 'PageUp') {
          this.queuedShiftUp = true;
        } else if (
          code === 'Comma' ||
          code === 'Minus' ||
          code === 'NumpadSubtract' ||
          code === 'PageDown'
        ) {
          this.queuedShiftDown = true;
        } else if (code === 'KeyN' || code === 'Numpad0') {
          this.queuedDirectGear = 0;
        } else if (code === 'Backquote') {
          this.queuedDirectGear = -1;
        } else if (code === 'Numpad1') {
          this.queuedDirectGear = 1;
        } else if (code === 'Numpad2') {
          this.queuedDirectGear = 2;
        } else if (code === 'Numpad3') {
          this.queuedDirectGear = 3;
        } else if (code === 'Numpad4') {
          this.queuedDirectGear = 4;
        } else if (code === 'Numpad5') {
          this.queuedDirectGear = 5;
        }
      }

      this.keys.add(code);
    };

    this.boundKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    this.boundBlur = () => {
      this.keys.clear();
      this.resetAllTouchInputs();
      this.queuedShiftUp = false;
      this.queuedShiftDown = false;
      this.queuedDirectGear = null;
    };

    this.boundVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.boundBlur();
      }
    };
  }

  public resetAllTouchInputs(): void {
    this.touchThrottle = 0;
    this.touchReverse = 0;
    this.touchBrake = 0;
    this.touchClutch = 0;
    this.touchSteer = 0;
    this.touchSteerTarget = 0;
    this.touchSteerHeld = false;
    this.touchHandbrake = false;
    this.joystickX = 0;
    this.joystickY = 0;
    this.pendingLookDx = 0;
    this.pendingLookDy = 0;
  }

  private notifyDevice(next: InputDeviceProfile): void {
    if (this.activeDevice !== next) {
      this.activeDevice = next;
      this.deviceListener?.(next);
    }
  }

  setDeviceListener(cb: ((device: InputDeviceProfile) => void) | null): void {
    this.deviceListener = cb;
  }

  getActiveDevice(): InputDeviceProfile {
    return this.activeDevice;
  }

  attach(): void {
    if (this.attached || typeof window === 'undefined') return;
    window.addEventListener('keydown', this.boundKeyDown, { passive: false });
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    window.addEventListener('pagehide', this.boundBlur);
    document.addEventListener('visibilitychange', this.boundVisibilityChange);
    this.attached = true;
  }

  detach(): void {
    if (!this.attached || typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    window.removeEventListener('pagehide', this.boundBlur);
    document.removeEventListener('visibilitychange', this.boundVisibilityChange);
    this.attached = false;
  }

  setTouchThrottle(v: number): void {
    if (v > 0.01) this.notifyDevice('touch');
    this.touchThrottle = Math.max(0, Math.min(1, v));
  }

  setTouchReverse(v: number): void {
    if (v > 0.01) this.notifyDevice('touch');
    this.touchReverse = Math.max(0, Math.min(1, v));
  }

  setTouchBrake(v: number): void {
    if (v > 0.01) this.notifyDevice('touch');
    this.touchBrake = Math.max(0, Math.min(1, v));
  }

  setTouchClutch(v: number): void {
    if (v > 0.01) this.notifyDevice('touch');
    this.touchClutch = Math.max(0, Math.min(1, v));
  }

  setTouchSteer(v: number, held = true): void {
    if (Math.abs(v) > 0.01) this.notifyDevice('touch');
    const clamped = Math.max(-1, Math.min(1, v));
    this.touchSteerTarget = clamped;
    this.touchSteerHeld = held;
    if (!held) {
      this.touchSteerTarget = 0;
    }
  }

  /**
   * Updates analog on-screen mobile joystick vector (x: -1..+1 left/right, y: -1..+1 up/down)
   * with deadzone filtering and proportional sensitivity scaling.
   */
  setTouchJoystick(x: number, y: number, held = true, sensitivity = 1.0): void {
    const cx = Math.max(-1, Math.min(1, x));
    const cy = Math.max(-1, Math.min(1, y));
    this.joystickX = cx;
    this.joystickY = cy;
    if (held && (Math.abs(cx) > 0.02 || Math.abs(cy) > 0.02)) {
      this.notifyDevice('touch');
    }
    const deadzone = 0.05;
    const absX = Math.abs(cx);
    if (!held || absX <= deadzone) {
      this.touchSteerTarget = 0;
      this.touchSteerHeld = held;
      return;
    }
    const normalized = (absX - deadzone) / (1 - deadzone);
    // Smooth progressive curve (gentle center precision + full lock at outer edge)
    const curved = Math.pow(normalized, 1.25) * Math.sign(cx);
    const scaled = Math.max(-1, Math.min(1, curved * Math.max(0.5, Math.min(2.0, sensitivity))));
    this.touchSteerTarget = scaled;
    this.touchSteerHeld = true;
  }

  releaseTouchJoystick(): void {
    this.joystickX = 0;
    this.joystickY = 0;
    this.touchSteerTarget = 0;
    this.touchSteerHeld = false;
  }

  releaseTouchSteer(): void {
    this.touchSteerTarget = 0;
    this.touchSteerHeld = false;
  }

  /**
   * Smooth steering interpolation when dragging and self-centering spring when released.
   */
  stepTouchSteering(dt: number): number {
    if (this.touchSteerHeld) {
      const followRate = 18.0;
      const alpha = 1 - Math.exp(-followRate * dt);
      this.touchSteer += (this.touchSteerTarget - this.touchSteer) * alpha;
      if (Math.abs(this.touchSteerTarget - this.touchSteer) < 0.004) {
        this.touchSteer = this.touchSteerTarget;
      }
    } else if (Math.abs(this.touchSteer) > 0.001) {
      const returnRate = 9.5;
      this.touchSteer *= Math.exp(-returnRate * dt);
      if (Math.abs(this.touchSteer) < 0.008) {
        this.touchSteer = 0;
      }
    }
    return this.touchSteer;
  }

  getTouchSteer(): number {
    return this.touchSteer;
  }

  public getDiagnosticsSnapshot(): InputDiagnosticsSnapshot {
    return {
      joystickX: this.joystickX,
      joystickY: this.joystickY,
      throttle: this.lastSampled.throttle,
      brake: this.lastSampled.brake,
      reverse: this.lastSampled.reverse,
      steeringOutput: this.lastSampled.steer,
      handbrake: this.lastSampled.handbrake,
      activeDevice: this.activeDevice,
    };
  }

  setTouchHandbrake(active: boolean): void {
    if (active) this.notifyDevice('touch');
    this.touchHandbrake = active;
  }

  /**
   * Injects real-time normalized controls from the paired Smartphone Companion Joystick.
   * Automatically auto-zeros after 1.5s without heartbeat so a dropped phone never sticks throttle.
   */
  setRemoteInput(data: {
    steer?: number;
    throttle?: number;
    brake?: number;
    reverse?: number;
    handbrake?: boolean;
  }): void {
    if (typeof data.steer === 'number' && Number.isFinite(data.steer)) {
      this.remoteSteer = Math.max(-1, Math.min(1, data.steer));
    }
    if (typeof data.throttle === 'number' && Number.isFinite(data.throttle)) {
      this.remoteThrottle = Math.max(0, Math.min(1, data.throttle));
    }
    if (typeof data.brake === 'number' && Number.isFinite(data.brake)) {
      this.remoteBrake = Math.max(0, Math.min(1, data.brake));
    }
    if (typeof data.reverse === 'number' && Number.isFinite(data.reverse)) {
      this.remoteReverse = Math.max(0, Math.min(1, data.reverse));
    }
    if (typeof data.handbrake === 'boolean') {
      this.remoteHandbrake = data.handbrake;
    }
    this.remoteLastUpdateMs = Date.now();
    this.notifyDevice('gamepad');
  }

  clearRemoteInput(): void {
    this.remoteSteer = 0;
    this.remoteThrottle = 0;
    this.remoteBrake = 0;
    this.remoteReverse = 0;
    this.remoteHandbrake = false;
    this.remoteLastUpdateMs = 0;
  }

  pushTouchLookDelta(dx: number, dy: number): void {
    this.notifyDevice('touch');
    this.pendingLookDx += dx;
    this.pendingLookDy += dy;
  }

  requestTouchLookRecenter(): void {
    this.pendingLookRecenter = true;
  }

  consumeTouchLook(): { dx: number; dy: number; recenter: boolean } {
    const out = {
      dx: this.pendingLookDx,
      dy: this.pendingLookDy,
      recenter: this.pendingLookRecenter,
    };
    this.pendingLookDx = 0;
    this.pendingLookDy = 0;
    this.pendingLookRecenter = false;
    return out;
  }

  requestShiftUp(): void {
    this.queuedShiftUp = true;
  }

  requestShiftDown(): void {
    this.queuedShiftDown = true;
  }

  requestDirectGear(gear: number): void {
    if (gear >= -1 && gear <= 5) {
      this.queuedDirectGear = Math.round(gear);
    }
  }

  sample(dt = 1 / 60): DriverInputState {
    this.stepTouchSteering(dt);

    const kbThrottle = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const kbReverse = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    if ((kbThrottle > 0 || kbReverse > 0) && this.touchHandbrake) {
      this.touchHandbrake = false;
    }
    const kbBrake = this.keys.has('Space') ? 1 : 0;
    const kbClutch = this.keys.has('ControlLeft') || this.keys.has('KeyK') ? 1 : 0;
    const kbLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const kbRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const kbHandbrake = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');

    let gpThrottle = 0;
    let gpReverse = 0;
    let gpBrake = 0;
    let gpClutch = 0;
    let gpSteer = 0;
    let gpHandbrake = false;
    let gpShiftUp = false;
    let gpShiftDown = false;

    if (typeof navigator !== 'undefined' && navigator.getGamepads) {
      const pads = navigator.getGamepads();
      const pad = pads?.[0];
      if (pad) {
        const rawSteer = pad.axes[0] ?? 0;
        gpSteer = Math.abs(rawSteer) > 0.08 ? rawSteer : 0;
        gpThrottle = pad.buttons[7]?.value ?? 0;
        gpReverse = pad.buttons[6]?.value ?? 0;
        gpBrake = pad.buttons[2]?.pressed ? 1 : 0;
        gpClutch = pad.buttons[3]?.pressed ? 1 : 0;
        gpHandbrake = Boolean(pad.buttons[0]?.pressed || pad.buttons[1]?.pressed);

        const rbPressed = Boolean(pad.buttons[5]?.pressed);
        const lbPressed = Boolean(pad.buttons[4]?.pressed);
        gpShiftUp = rbPressed && !this.prevGpShiftUp;
        gpShiftDown = lbPressed && !this.prevGpShiftDown;
        this.prevGpShiftUp = rbPressed;
        this.prevGpShiftDown = lbPressed;

        if (
          Math.abs(gpSteer) > 0.1 ||
          gpThrottle > 0.1 ||
          gpReverse > 0.1 ||
          gpBrake > 0 ||
          gpHandbrake
        ) {
          this.notifyDevice('gamepad');
        }
      } else {
        this.prevGpShiftUp = false;
        this.prevGpShiftDown = false;
      }
    }

    // Safety timeout: zero remote smartphone controls if signal goes silent > 1.5s
    const remoteAlive =
      this.remoteLastUpdateMs > 0 && Date.now() - this.remoteLastUpdateMs < 1500;
    const rThrottle = remoteAlive ? this.remoteThrottle : 0;
    const rReverse = remoteAlive ? this.remoteReverse : 0;
    const rBrake = remoteAlive ? this.remoteBrake : 0;
    const rSteer = remoteAlive ? this.remoteSteer : 0;
    const rHandbrake = remoteAlive ? this.remoteHandbrake : false;

    const kbSteer = kbRight - kbLeft;
    const steer =
      Math.abs(rSteer) > 0.015
        ? rSteer
        : Math.abs(this.touchSteer) > 0.008
          ? this.touchSteer
          : Math.abs(kbSteer) > 0.01
            ? kbSteer
            : gpSteer;

    const shiftUp = this.queuedShiftUp || gpShiftUp;
    const shiftDown = this.queuedShiftDown || gpShiftDown;
    const directGear = this.queuedDirectGear;

    // Consume one-shot shift triggers cleanly
    this.queuedShiftUp = false;
    this.queuedShiftDown = false;
    this.queuedDirectGear = null;

    const out: DriverInputState = {
      throttle: Math.max(kbThrottle, this.touchThrottle, gpThrottle, rThrottle),
      reverse: Math.max(kbReverse, this.touchReverse, gpReverse, rReverse),
      brake: Math.max(kbBrake, this.touchBrake, gpBrake, rBrake),
      clutch: Math.max(kbClutch, this.touchClutch, gpClutch),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake: kbHandbrake || this.touchHandbrake || gpHandbrake || rHandbrake,
      shiftUp,
      shiftDown,
      directGear,
    };
    this.lastSampled = out;
    return out;
  }
}

export const inputManager = new InputManager();

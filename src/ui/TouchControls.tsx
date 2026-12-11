import { useEffect, useRef, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Lock, RotateCcw } from 'lucide-react';
import { inputManager } from '../input/inputManager';
import { useGameStore } from '../store/useGameStore';

/**
 * Full-featured mobile touch driving control layer:
 * - Analog on-screen thumb joystick (default — works in Cockpit, Chase & Rear views)
 * - Optional Steering Wheel & Left/Right Arrow modes
 * - Independent multi-touch Accelerator (GAS), Brake/Reverse (BRK/REV), Handbrake (P), & optional Clutch
 * - Quick mobile Gear (- / +), Drivetrain (2WD/4H/4L), Diff Lock, & Camera toggles
 * - Dedicated non-blocking upper-center camera-look gesture strip
 * - Full pointer capture + pointercancel/lostpointercapture/pause/unmount safety (zero stuck controls)
 */
export function TouchControls() {
  const touchControlsOverride = useGameStore((s) => s.touchControlsOverride);
  const mobileSettings = useGameStore((s) => s.mobileSettings);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const activePanel = useGameStore((s) => s.activePanel);
  const isPaused = useGameStore((s) => s.isPaused);
  const telemetry = useGameStore((s) => s.telemetry);
  const drivetrain = useGameStore((s) => s.drivetrain);
  const diffLock = useGameStore((s) => s.diffLock);
  const transmissionMode = useGameStore((s) => s.transmissionMode);
  const cycleDrivetrain = useGameStore((s) => s.cycleDrivetrain);
  const toggleDiffLock = useGameStore((s) => s.toggleDiffLock);
  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);

  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Analog Joystick UI state
  const joyPadRef = useRef<HTMLDivElement>(null);
  const joyPointerId = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  // Rotatable Wheel UI state
  const wheelRef = useRef<HTMLDivElement>(null);
  const wheelPointerId = useRef<number | null>(null);
  const wheelPrevAngle = useRef(0);
  const wheelTotalDeg = useRef(0);
  const [wheelDisplayDeg, setWheelDisplayDeg] = useState(0);

  // Arrow buttons pointer tracking (multi-touch safe)
  const leftArrowPointerId = useRef<number | null>(null);
  const rightArrowPointerId = useRef<number | null>(null);
  const [arrowDir, setArrowDir] = useState<-1 | 0 | 1>(0);

  // Pedal pointer tracking (independent pointerIds for simultaneous multi-touch)
  const gasPointerId = useRef<number | null>(null);
  const brakePointerId = useRef<number | null>(null);
  const clutchPointerId = useRef<number | null>(null);
  const [gasActive, setGasActive] = useState(false);
  const [brakeActive, setBrakeActive] = useState(false);
  const [clutchActive, setClutchActive] = useState(false);
  const [handbrakeActive, setHandbrakeActive] = useState(false);

  // Camera look gesture tracking
  const lookPointerId = useRef<number | null>(null);
  const lookLastPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastLookTapMs = useRef(0);

  useEffect(() => {
    const detect = () => {
      const hasTouch =
        'ontouchstart' in window ||
        navigator.maxTouchPoints > 0 ||
        window.matchMedia('(pointer: coarse)').matches;
      setIsTouchDevice(hasTouch);
    };
    detect();
    window.addEventListener('resize', detect);
    return () => window.removeEventListener('resize', detect);
  }, []);

  const showControls =
    !isPaused &&
    activePanel === 'none' &&
    (touchControlsOverride === 'on' || (touchControlsOverride === 'auto' && isTouchDevice));

  const vibrateLight = (ms = 12) => {
    if (mobileSettings.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch {
        // ignore unsupported browser vibration errors
      }
    }
  };

  // Release all touch inputs immediately whenever controls hide, game pauses, or component unmounts
  useEffect(() => {
    if (!showControls) {
      joyPointerId.current = null;
      wheelPointerId.current = null;
      leftArrowPointerId.current = null;
      rightArrowPointerId.current = null;
      gasPointerId.current = null;
      brakePointerId.current = null;
      clutchPointerId.current = null;
      lookPointerId.current = null;
      wheelTotalDeg.current = 0;
      setJoyKnob({ x: 0, y: 0, active: false });
      setWheelDisplayDeg(0);
      setArrowDir(0);
      setGasActive(false);
      setBrakeActive(false);
      setClutchActive(false);
      setHandbrakeActive(false);
      inputManager.resetAllTouchInputs();
    }
    return () => {
      inputManager.resetAllTouchInputs();
    };
  }, [showControls]);

  // Smoothly animate steering wheel visual return-to-center when released
  useEffect(() => {
    if (!showControls || mobileSettings.steeringMode !== 'wheel') return;
    const id = window.setInterval(() => {
      if (wheelPointerId.current === null) {
        const steer = inputManager.getTouchSteer();
        const deg = steer * mobileSettings.steeringRangeDeg;
        wheelTotalDeg.current = deg;
        setWheelDisplayDeg(deg);
      }
    }, 33);
    return () => window.clearInterval(id);
  }, [showControls, mobileSettings.steeringMode, mobileSettings.steeringRangeDeg]);

  if (!showControls) return null;

  const sizeScale =
    mobileSettings.buttonSize === 'compact'
      ? 0.88
      : mobileSettings.buttonSize === 'large'
        ? 1.12
        : 1.0;

  const joyPadPx = Math.round(142 * sizeScale);
  const joyMaxRadius = Math.round(46 * sizeScale);
  const wheelSizePx = Math.round(142 * sizeScale);
  const pedalH = Math.round(108 * sizeScale);
  const pedalW = Math.round(68 * sizeScale);

  // -------- 1. ANALOG JOYSTICK HANDLERS --------

  const applyJoystickPointer = (clientX: number, clientY: number) => {
    const el = joyPadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > joyMaxRadius && dist > 0.001) {
      dx = (dx / dist) * joyMaxRadius;
      dy = (dy / dist) * joyMaxRadius;
    }
    const normX = Math.max(-1, Math.min(1, dx / joyMaxRadius));
    // Up is +1, Down is -1 for intuitive Y axis readout
    const normY = Math.max(-1, Math.min(1, -dy / joyMaxRadius));
    setJoyKnob({ x: dx, y: dy, active: true });
    inputManager.setTouchJoystick(normX, normY, true, mobileSettings.steeringSensitivity);
  };

  const handleJoystickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    joyPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // fallback if pointer capture unavailable
    }
    applyJoystickPointer(e.clientX, e.clientY);
    vibrateLight(10);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    applyJoystickPointer(e.clientX, e.clientY);
  };

  const handleJoystickEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    setJoyKnob({ x: 0, y: 0, active: false });
    inputManager.releaseTouchJoystick();
  };

  // -------- 2. ROTATABLE STEERING WHEEL HANDLERS --------

  const getPointerAngleDeg = (e: React.PointerEvent<HTMLDivElement>): number => {
    const rect = wheelRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    return (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI;
  };

  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (wheelPointerId.current !== null) return;
    wheelPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    wheelPrevAngle.current = getPointerAngleDeg(e);
    wheelTotalDeg.current = inputManager.getTouchSteer() * mobileSettings.steeringRangeDeg;
    vibrateLight(10);
  };

  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    const angle = getPointerAngleDeg(e);
    let delta = angle - wheelPrevAngle.current;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    wheelPrevAngle.current = angle;

    const range = mobileSettings.steeringRangeDeg;
    wheelTotalDeg.current = Math.max(
      -range,
      Math.min(range, wheelTotalDeg.current + delta * mobileSettings.steeringSensitivity)
    );
    setWheelDisplayDeg(wheelTotalDeg.current);
    inputManager.setTouchSteer(wheelTotalDeg.current / range, true);
  };

  const handleWheelEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    wheelPointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    inputManager.releaseTouchSteer();
  };

  // -------- 3. LEFT / RIGHT ARROW HANDLERS --------

  const syncArrowSteer = () => {
    const leftHeld = leftArrowPointerId.current !== null;
    const rightHeld = rightArrowPointerId.current !== null;
    const dir: -1 | 0 | 1 = leftHeld && !rightHeld ? -1 : rightHeld && !leftHeld ? 1 : 0;
    setArrowDir(dir);
    if (dir !== 0) {
      inputManager.setTouchSteer(dir * Math.min(1, mobileSettings.steeringSensitivity), true);
    } else {
      inputManager.releaseTouchSteer();
    }
  };

  // -------- 4. PEDAL HANDLERS (MULTI-TOUCH SAFE) --------

  const handleGasDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (gasPointerId.current !== null) return;
    gasPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setGasActive(true);
    if (handbrakeActive) {
      setHandbrakeActive(false);
      inputManager.setTouchHandbrake(false);
    }
    inputManager.setTouchThrottle(1);
    vibrateLight(10);
  };

  const handleGasEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (gasPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    gasPointerId.current = null;
    setGasActive(false);
    inputManager.setTouchThrottle(0);
  };

  const handleBrakeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (brakePointerId.current !== null) return;
    brakePointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setBrakeActive(true);
    // Intelligent Brake / Reverse pedal: brakes cleanly while moving forward, reverses when slow/stopped or in R
    if (telemetry.speedKmh > 3.5 && telemetry.gear >= 0) {
      inputManager.setTouchBrake(1);
      inputManager.setTouchReverse(0);
    } else {
      inputManager.setTouchBrake(0);
      inputManager.setTouchReverse(1);
    }
    vibrateLight(10);
  };

  const handleBrakeMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (brakePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    // Smoothly transition from Brake to Reverse once vehicle slows below 2 km/h
    if (telemetry.speedKmh <= 2.0) {
      inputManager.setTouchBrake(0);
      inputManager.setTouchReverse(1);
    }
  };

  const handleBrakeEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (brakePointerId.current !== e.pointerId) return;
    e.stopPropagation();
    brakePointerId.current = null;
    setBrakeActive(false);
    inputManager.setTouchBrake(0);
    inputManager.setTouchReverse(0);
  };

  const handleClutchDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (clutchPointerId.current !== null) return;
    clutchPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setClutchActive(true);
    inputManager.setTouchClutch(1);
  };

  const handleClutchEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (clutchPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    clutchPointerId.current = null;
    setClutchActive(false);
    inputManager.setTouchClutch(0);
  };

  // -------- 5. CAMERA LOOK GESTURE STRIP (NON-BLOCKING) --------

  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    lookPointerId.current = e.pointerId;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    const now = Date.now();
    if (now - lastLookTapMs.current < 280) {
      inputManager.requestTouchLookRecenter();
      lastLookTapMs.current = 0;
    } else {
      lastLookTapMs.current = now;
    }
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lookLastPos.current.x;
    const dy = e.clientY - lookLastPos.current.y;
    lookLastPos.current = { x: e.clientX, y: e.clientY };
    inputManager.pushTouchLookDelta(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== e.pointerId) return;
    lookPointerId.current = null;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
  };

  const gearLabel =
    telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : `${telemetry.gear}`;
  const showClutch = mobileSettings.showClutchPedal || transmissionMode === 'manual';

  return (
    <>
      {/* Isolated Upper-Center Touch Camera-Look Zone (never blocks joystick, pedals, or top bar) */}
      <div
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        onLostPointerCapture={handleLookUp}
        className="fixed top-16 bottom-56 left-36 right-36 z-10 touch-none"
        aria-label="Touch drag to look around, double-tap to recenter"
      />

      {/* Main Mobile Touch Controls Overlay */}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 pb-3 sm:px-5 sm:pb-4 select-none"
        style={{
          opacity: mobileSettings.hudOpacity,
          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        }}
      >
        {/* === LEFT THUMB ZONE: ANALOG JOYSTICK / WHEEL / ARROWS === */}
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          {/* Compact Left Utility Row: Drivetrain + Diff Lock */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                cycleDrivetrain();
                vibrateLight(10);
              }}
              className="touch-none h-8 px-2.5 bg-black/75 border border-white/20 text-[11px] font-mono font-semibold text-[#38bdf8] active:bg-[#38bdf8] active:text-zinc-950"
            >
              {drivetrain}
            </button>
            <button
              type="button"
              onClick={() => {
                toggleDiffLock();
                vibrateLight(10);
              }}
              className={`touch-none h-8 px-2.5 border text-[11px] font-mono font-semibold flex items-center gap-1 ${
                diffLock
                  ? 'bg-amber-500/90 border-amber-300 text-zinc-950'
                  : 'bg-black/75 border-white/20 text-zinc-300'
              }`}
            >
              <Lock className="w-3 h-3" />
              DIFF
            </button>
            <button
              type="button"
              onClick={() => {
                cycleCameraMode();
                vibrateLight(10);
              }}
              className="touch-none h-8 px-2.5 bg-black/75 border border-white/20 text-[11px] font-mono text-zinc-200 flex items-center gap-1 active:bg-white active:text-zinc-950"
              aria-label="Cycle Camera View"
            >
              <Camera className="w-3 h-3" />
              {cameraMode === 'cockpit' ? 'IN' : cameraMode === 'rear_cam' ? 'REAR' : '3P'}
            </button>
          </div>

          {mobileSettings.steeringMode === 'joystick' && (
            <div
              ref={joyPadRef}
              onPointerDown={handleJoystickDown}
              onPointerMove={handleJoystickMove}
              onPointerUp={handleJoystickEnd}
              onPointerCancel={handleJoystickEnd}
              onLostPointerCapture={handleJoystickEnd}
              style={{ width: joyPadPx, height: joyPadPx }}
              className={`touch-none relative rounded-full border-2 flex items-center justify-center shadow-2xl transition-colors ${
                joyKnob.active
                  ? 'bg-[#0b1320]/85 border-[#38bdf8]'
                  : 'bg-black/68 border-white/22'
              }`}
              role="slider"
              aria-label="Vehicle Steering Joystick"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round((joyKnob.x / Math.max(1, joyMaxRadius)) * 100)}
            >
              {/* Subtle Inner Guide Rings & Crosshair */}
              <div className="pointer-events-none absolute inset-4 rounded-full border border-white/10" />
              <div className="pointer-events-none absolute left-2.5 text-zinc-500">
                <ChevronLeft className="w-4 h-4" />
              </div>
              <div className="pointer-events-none absolute right-2.5 text-zinc-500">
                <ChevronRight className="w-4 h-4" />
              </div>
              <span className="pointer-events-none absolute bottom-2.5 text-[9px] font-mono uppercase tracking-[0.16em] text-zinc-400">
                STEER
              </span>

              {/* Draggable Analog Thumb Knob */}
              <div
                style={{
                  transform: `translate3d(${joyKnob.x.toFixed(1)}px, ${joyKnob.y.toFixed(1)}px, 0)`,
                }}
                className={`pointer-events-none w-14 h-14 rounded-full border-2 flex items-center justify-center shadow-xl ${
                  joyKnob.active
                    ? 'bg-[#38bdf8] border-white text-zinc-950 scale-105'
                    : 'bg-zinc-900/95 border-white/40 text-white'
                }`}
              >
                <div className="w-5 h-5 rounded-full border border-current opacity-60" />
              </div>
            </div>
          )}

          {mobileSettings.steeringMode === 'wheel' && (
            <div
              ref={wheelRef}
              onPointerDown={handleWheelDown}
              onPointerMove={handleWheelMove}
              onPointerUp={handleWheelEnd}
              onPointerCancel={handleWheelEnd}
              onLostPointerCapture={handleWheelEnd}
              style={{ width: wheelSizePx, height: wheelSizePx }}
              className="touch-none relative flex items-center justify-center rounded-full bg-black/68 border-2 border-white/22 shadow-2xl"
              aria-label="Touch Steering Wheel"
            >
              <svg
                viewBox="0 0 120 120"
                className="w-full h-full pointer-events-none"
                style={{ transform: `rotate(${wheelDisplayDeg}deg)` }}
              >
                <circle cx="60" cy="60" r="49" fill="none" stroke="#1e293b" strokeWidth="14" />
                <circle cx="60" cy="60" r="49" fill="none" stroke="#64748b" strokeWidth="1.5" />
                <rect x="56" y="6" width="8" height="11" rx="2" fill="#38bdf8" />
                <path d="M 16 62 L 45 60 M 104 62 L 75 60 M 60 74 L 60 104" stroke="#475569" strokeWidth="9" strokeLinecap="round" />
                <circle cx="60" cy="60" r="16" fill="#0f172a" stroke="#94a3b8" strokeWidth="1.6" />
                <text x="60" y="63" textAnchor="middle" fill="#e2e8f0" fontSize="8" fontFamily="monospace" fontWeight="700">
                  4X4
                </text>
              </svg>
            </div>
          )}

          {mobileSettings.steeringMode === 'arrows' && (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  leftArrowPointerId.current = e.pointerId;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  syncArrowSteer();
                  vibrateLight(10);
                }}
                onPointerUp={(e) => {
                  if (leftArrowPointerId.current !== e.pointerId) return;
                  leftArrowPointerId.current = null;
                  syncArrowSteer();
                }}
                onPointerCancel={(e) => {
                  if (leftArrowPointerId.current !== e.pointerId) return;
                  leftArrowPointerId.current = null;
                  syncArrowSteer();
                }}
                onLostPointerCapture={(e) => {
                  if (leftArrowPointerId.current !== e.pointerId) return;
                  leftArrowPointerId.current = null;
                  syncArrowSteer();
                }}
                className={`touch-none w-16 h-16 border-2 flex items-center justify-center shadow-xl ${
                  arrowDir === -1
                    ? 'bg-[#38bdf8] border-white text-zinc-950'
                    : 'bg-black/75 border-white/25 text-white'
                }`}
                aria-label="Steer Left"
              >
                <ChevronLeft className="w-8 h-8" />
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  rightArrowPointerId.current = e.pointerId;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                  syncArrowSteer();
                  vibrateLight(10);
                }}
                onPointerUp={(e) => {
                  if (rightArrowPointerId.current !== e.pointerId) return;
                  rightArrowPointerId.current = null;
                  syncArrowSteer();
                }}
                onPointerCancel={(e) => {
                  if (rightArrowPointerId.current !== e.pointerId) return;
                  rightArrowPointerId.current = null;
                  syncArrowSteer();
                }}
                onLostPointerCapture={(e) => {
                  if (rightArrowPointerId.current !== e.pointerId) return;
                  rightArrowPointerId.current = null;
                  syncArrowSteer();
                }}
                className={`touch-none w-16 h-16 border-2 flex items-center justify-center shadow-xl ${
                  arrowDir === 1
                    ? 'bg-[#38bdf8] border-white text-zinc-950'
                    : 'bg-black/75 border-white/25 text-white'
                }`}
                aria-label="Steer Right"
              >
                <ChevronRight className="w-8 h-8" />
              </button>
            </div>
          )}
        </div>

        {/* === RIGHT THUMB ZONE: GEAR / HANDBRAKE + CLUTCH / BRAKE-REV / GAS PEDALS === */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          {/* Quick Gear & Handbrake Strip */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                inputManager.requestShiftDown();
                vibrateLight(10);
              }}
              className="touch-none h-8 w-8 bg-black/78 border border-white/22 text-sm font-mono font-bold text-white active:bg-white active:text-zinc-950"
              aria-label="Shift Gear Down"
            >
              −
            </button>
            <div className="h-8 min-w-[34px] px-2 bg-black/82 border border-[#38bdf8]/50 flex items-center justify-center font-display text-sm font-semibold text-[#38bdf8]">
              {gearLabel}
            </div>
            <button
              type="button"
              onClick={() => {
                inputManager.requestShiftUp();
                vibrateLight(10);
              }}
              className="touch-none h-8 w-8 bg-black/78 border border-white/22 text-sm font-mono font-bold text-white active:bg-white active:text-zinc-950"
              aria-label="Shift Gear Up"
            >
              +
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                const next = !handbrakeActive;
                setHandbrakeActive(next);
                inputManager.setTouchHandbrake(next);
                vibrateLight(14);
              }}
              className={`touch-none h-8 px-2.5 border text-[11px] font-mono font-semibold ${
                handbrakeActive
                  ? 'bg-red-600 border-red-300 text-white'
                  : 'bg-black/78 border-white/22 text-zinc-200'
              }`}
              aria-label="Toggle Handbrake"
            >
              P-BRK
            </button>
            <button
              type="button"
              onClick={() => {
                inputManager.requestTouchLookRecenter();
              }}
              className="touch-none h-8 w-8 bg-black/75 border border-white/20 text-zinc-300 flex items-center justify-center active:bg-white active:text-zinc-950"
              title="Recenter Camera"
              aria-label="Recenter Camera"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Tactile Pedals Row */}
          <div className="flex items-end gap-2">
            {showClutch && (
              <button
                type="button"
                onPointerDown={handleClutchDown}
                onPointerUp={handleClutchEnd}
                onPointerCancel={handleClutchEnd}
                onLostPointerCapture={handleClutchEnd}
                style={{ width: Math.round(54 * sizeScale), height: Math.round(86 * sizeScale) }}
                className={`touch-none border-2 flex flex-col items-center justify-between py-2 font-mono text-[10px] font-bold shadow-xl ${
                  clutchActive
                    ? 'bg-sky-500 border-white text-zinc-950'
                    : 'bg-black/78 border-white/22 text-zinc-200'
                }`}
                aria-label="Clutch Pedal"
              >
                <span>CLT</span>
                <div className="w-6 h-1 bg-current opacity-40" />
              </button>
            )}

            {/* Brake / Reverse Pedal */}
            <button
              type="button"
              onPointerDown={handleBrakeDown}
              onPointerMove={handleBrakeMove}
              onPointerUp={handleBrakeEnd}
              onPointerCancel={handleBrakeEnd}
              onLostPointerCapture={handleBrakeEnd}
              style={{ width: pedalW, height: Math.round(pedalH * 0.86) }}
              className={`touch-none border-2 flex flex-col items-center justify-between py-2.5 font-mono text-[11px] font-bold shadow-2xl ${
                brakeActive
                  ? 'bg-red-600 border-red-200 text-white scale-[0.97]'
                  : 'bg-black/78 border-red-500/45 text-red-200'
              }`}
              aria-label="Brake and Reverse Pedal"
            >
              <span>BRK</span>
              <div className="flex flex-col gap-1 w-8 opacity-45">
                <div className="h-0.5 bg-current" />
                <div className="h-0.5 bg-current" />
                <div className="h-0.5 bg-current" />
              </div>
              <span className="text-[9px] opacity-80">REV</span>
            </button>

            {/* Accelerator (GAS) Pedal */}
            <button
              type="button"
              onPointerDown={handleGasDown}
              onPointerUp={handleGasEnd}
              onPointerCancel={handleGasEnd}
              onLostPointerCapture={handleGasEnd}
              style={{ width: pedalW, height: pedalH }}
              className={`touch-none border-2 flex flex-col items-center justify-between py-3 font-mono text-xs font-bold shadow-2xl ${
                gasActive
                  ? 'bg-emerald-500 border-white text-zinc-950 scale-[0.97]'
                  : 'bg-black/78 border-emerald-400/50 text-emerald-300'
              }`}
              aria-label="Accelerator Pedal"
            >
              <span>GAS</span>
              <div className="flex flex-col gap-1.5 w-8 opacity-45">
                <div className="h-0.5 bg-current" />
                <div className="h-0.5 bg-current" />
                <div className="h-0.5 bg-current" />
                <div className="h-0.5 bg-current" />
              </div>
              <span className="text-[9px] opacity-80">DRIVE</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

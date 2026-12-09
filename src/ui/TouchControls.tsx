import { useEffect, useRef, useState } from 'react';
import { inputManager } from '../input/inputManager';
import { soundEngine } from '../audio/soundEngine';
import { useGameStore } from '../store/useGameStore';

/**
 * Touch Gesture Layer & Optional Third-Person-Only Steering Wheel:
 * - Provides the isolated upper-center Camera-Look Gesture Area on touchscreens (drag to look around, double-tap to recenter)
 * - Strictly guarantees ONLY ONE steering wheel is ever visible on screen:
 *   In Cockpit View, steering uses the clean Left/Right circular arrows in GameHUD + the real 3D cockpit steering wheel.
 *   Only in Third-Person (chase) view, if the player explicitly chose 'wheel' in Settings, a rotatable wheel renders cleanly.
 */
export function TouchControls() {
  const override = useGameStore((s) => s.touchControlsOverride);
  const hudCollapsed = useGameStore((s) => s.hudCollapsed);
  const isPaused = useGameStore((s) => s.isPaused);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const telemetry = useGameStore((s) => s.telemetry);
  const mobileSettings = useGameStore((s) => s.mobileSettings);

  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Wheel tracking refs (Third-person optional wheel only)
  const wheelRef = useRef<HTMLDivElement>(null);
  const wheelPointerIdRef = useRef<number | null>(null);
  const wheelPrevAngleRef = useRef<number>(0);
  const wheelStartXRef = useRef<number>(0);
  const wheelAccumDegRef = useRef<number>(0);
  const wheelDraggingRef = useRef<boolean>(false);

  // Dedicated camera-look gesture zone refs
  const lookPointerIdRef = useRef<number | null>(null);
  const lookLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastLookTapRef = useRef<number>(0);

  useEffect(() => {
    const check = () => {
      const coarse =
        typeof window !== 'undefined' &&
        (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
      setIsTouchDevice(coarse);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const touchActive =
    !hudCollapsed &&
    !isPaused &&
    (override === 'on' || (override === 'auto' && isTouchDevice));

  if (!touchActive) return null;

  const sizeScale =
    mobileSettings.buttonSize === 'compact'
      ? 0.86
      : mobileSettings.buttonSize === 'large'
        ? 1.14
        : 1.0;

  // NEVER render a second circular steering wheel while inside the 3D cockpit
  const showThirdPersonWheel = cameraMode === 'chase' && mobileSettings.steeringMode === 'wheel';
  const wheelPx = Math.round(138 * sizeScale);
  const wheelRangeDeg = mobileSettings.steeringRangeDeg;
  const visualWheelDeg = -telemetry.steering * wheelRangeDeg;

  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    const el = wheelRef.current;
    if (!el) return;
    el.setPointerCapture(e.pointerId);
    wheelPointerIdRef.current = e.pointerId;
    wheelDraggingRef.current = true;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    wheelPrevAngleRef.current = Math.atan2(e.clientY - cy, e.clientX - cx);
    wheelStartXRef.current = e.clientX;
    wheelAccumDegRef.current = inputManager.getTouchSteer() * wheelRangeDeg;
  };

  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelDraggingRef.current || wheelPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const distFromCenter = Math.hypot(dx, dy);

    let nextDeg = wheelAccumDegRef.current;
    if (distFromCenter > 16) {
      const ang = Math.atan2(dy, dx);
      let deltaRad = ang - wheelPrevAngleRef.current;
      if (deltaRad > Math.PI) deltaRad -= Math.PI * 2;
      if (deltaRad < -Math.PI) deltaRad += Math.PI * 2;
      wheelPrevAngleRef.current = ang;
      nextDeg += ((deltaRad * 180) / Math.PI) * mobileSettings.steeringSensitivity;
    } else {
      const horizDelta = e.clientX - wheelStartXRef.current;
      wheelStartXRef.current = e.clientX;
      nextDeg += horizDelta * 2.2 * mobileSettings.steeringSensitivity;
    }

    const clampedDeg = Math.max(-wheelRangeDeg, Math.min(wheelRangeDeg, nextDeg));
    wheelAccumDegRef.current = clampedDeg;
    inputManager.setTouchSteer(clampedDeg / wheelRangeDeg, true);
  };

  const handleWheelUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerIdRef.current !== e.pointerId) return;
    wheelDraggingRef.current = false;
    wheelPointerIdRef.current = null;
    inputManager.releaseTouchSteer();
  };

  // Dedicated Camera-Look Gesture Area
  const handleLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== null) return;
    const now = performance.now();
    if (now - lastLookTapRef.current < 320) {
      inputManager.requestTouchLookRecenter();
      lastLookTapRef.current = 0;
      return;
    }
    lastLookTapRef.current = now;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerIdRef.current = e.pointerId;
    lookLastPosRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    const dx = e.clientX - lookLastPosRef.current.x;
    const dy = e.clientY - lookLastPosRef.current.y;
    lookLastPosRef.current = { x: e.clientX, y: e.clientY };
    inputManager.pushTouchLookDelta(dx, dy);
  };

  const handleLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerIdRef.current !== e.pointerId) return;
    lookPointerIdRef.current = null;
  };

  return (
    <>
      {/* Dedicated Upper-Center Camera-Look Gesture Zone (zero interference with buttons or pedals) */}
      <div
        aria-label="Camera Look Gesture Area"
        onPointerDown={handleLookDown}
        onPointerMove={handleLookMove}
        onPointerUp={handleLookUp}
        onPointerCancel={handleLookUp}
        className="fixed top-16 bottom-44 left-24 right-24 z-10 touch-none"
      />

      {/* Optional Third-Person-Only Rotatable Steering Wheel (never duplicates cockpit wheel) */}
      {showThirdPersonWheel && (
        <div
          style={{
            opacity: mobileSettings.hudOpacity,
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
            paddingLeft: 'max(1rem, env(safe-area-inset-left))',
          }}
          className="fixed bottom-0 left-0 z-20 pointer-events-auto"
        >
          <div
            ref={wheelRef}
            role="slider"
            aria-label="Third-Person Steering Wheel"
            aria-valuemin={-100}
            aria-valuemax={100}
            aria-valuenow={Math.round(-telemetry.steering * 100)}
            onPointerDown={handleWheelDown}
            onPointerMove={handleWheelMove}
            onPointerUp={handleWheelUp}
            onPointerCancel={handleWheelUp}
            style={{ width: wheelPx, height: wheelPx }}
            className="relative select-none touch-none rounded-full bg-black/60 border border-white/20 flex items-center justify-center shadow-2xl"
          >
            <svg
              viewBox="0 0 160 160"
              className="w-full h-full drop-shadow-lg"
              style={{
                transform: `rotate(${visualWheelDeg.toFixed(1)}deg)`,
                transition: wheelDraggingRef.current ? 'none' : 'transform 60ms linear',
              }}
            >
              <circle cx="80" cy="80" r="64" fill="none" stroke="#181c22" strokeWidth="16" />
              <circle cx="80" cy="80" r="64" fill="none" stroke="rgba(255,255,255,0.24)" strokeWidth="1.5" />
              <line x1="22" y1="80" x2="62" y2="80" stroke="#2d333f" strokeWidth="12" strokeLinecap="round" />
              <line x1="98" y1="80" x2="138" y2="80" stroke="#2d333f" strokeWidth="12" strokeLinecap="round" />
              <line x1="80" y1="98" x2="80" y2="138" stroke="#2d333f" strokeWidth="12" strokeLinecap="round" />
              <circle cx="80" cy="80" r="22" fill="#141820" stroke="#64748b" strokeWidth="2.5" />
            </svg>
          </div>
        </div>
      )}
    </>
  );
}

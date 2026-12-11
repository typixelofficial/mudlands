import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Lightbulb,
  RefreshCw,
  Smartphone,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';

interface TelemetryPacket {
  speedKmh: number;
  gear: number;
  rpm: number;
  fuelPct: number;
  vehicleName: string;
}

type ConnectionState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

function readInitialRoomFromUrl(): string {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  return (params.get('room') || '').trim().toUpperCase().slice(0, 6);
}

/**
 * Dedicated responsive Smartphone Companion Joystick page at /controller?room=XXXXXX.
 * Connects to /ws/controller over WebSocket and streams live steering, throttle, brake,
 * reverse, handbrake, gears, horn, headlights & camera commands to the active MUDLANDS session.
 */
export function SmartphoneControllerPage() {
  const [roomInput, setRoomInput] = useState<string>(readInitialRoomFromUrl);
  const [activeRoom, setActiveRoom] = useState<string>(readInitialRoomFromUrl);
  const [status, setStatus] = useState<ConnectionState>(() =>
    readInitialRoomFromUrl().length === 6 ? 'connecting' : 'idle'
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetryPacket>({
    speedKmh: 0,
    gear: 1,
    rpm: 800,
    fuelPct: 100,
    vehicleName: 'MUDLANDS Vehicle',
  });

  // Control state refs for smooth 30Hz streaming without React render lag
  const steerRef = useRef(0);
  const throttleRef = useRef(0);
  const brakeRef = useRef(0);
  const reverseRef = useRef(0);
  const handbrakeRef = useRef(false);

  // Visual mirror states
  const [wheelAngleDeg, setWheelAngleDeg] = useState(0);
  const [gasActive, setGasActive] = useState(false);
  const [brakeActive, setBrakeActive] = useState(false);
  const [revActive, setRevActive] = useState(false);
  const [handbrakeActive, setHandbrakeActive] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const wheelElRef = useRef<HTMLDivElement>(null);
  const wheelPointerIdRef = useRef<number | null>(null);
  const wheelStartAngleRef = useRef(0);
  const wheelAccumDegRef = useRef(0);

  const sendJson = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const sendAction = useCallback(
    (action: string) => {
      sendJson({ type: 'action', action });
    },
    [sendJson]
  );

  // Connect & maintain WebSocket room session
  useEffect(() => {
    if (!activeRoom || activeRoom.length !== 6) return;
    let cancelled = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (cancelled) return;
      setStatus((prev) => (prev === 'connected' ? 'connected' : 'connecting'));
      setErrorMsg(null);
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/controller`);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        const ua = navigator.userAgent || '';
        const deviceName = /iPhone/i.test(ua)
          ? 'iPhone Controller'
          : /Android/i.test(ua)
            ? 'Android Controller'
            : 'Mobile Controller';
        ws.send(JSON.stringify({ type: 'join_room', roomCode: activeRoom, deviceName }));
      });

      ws.addEventListener('message', (ev) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof msg.type === 'string' ? msg.type : '';
        if (type === 'joined' || type === 'host_connected') {
          setStatus('connected');
          setErrorMsg(null);
        } else if (type === 'host_disconnected') {
          setStatus('reconnecting');
          setErrorMsg('Waiting for game host to reconnect...');
        } else if (type === 'error') {
          setStatus('error');
          setErrorMsg(typeof msg.message === 'string' ? msg.message : 'Unable to pair room.');
        } else if (type === 'telemetry') {
          setTelemetry({
            speedKmh: typeof msg.speedKmh === 'number' ? msg.speedKmh : 0,
            gear: typeof msg.gear === 'number' ? msg.gear : 1,
            rpm: typeof msg.rpm === 'number' ? msg.rpm : 800,
            fuelPct: typeof msg.fuelPct === 'number' ? msg.fuelPct : 100,
            vehicleName: typeof msg.vehicleName === 'string' ? msg.vehicleName : 'MUDLANDS',
          });
        }
      });

      ws.addEventListener('close', () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (!cancelled) {
          setStatus('reconnecting');
          reconnectTimer = window.setTimeout(connect, 2200);
        }
      });
    };

    connect();

    // Stream continuous inputs at 30Hz (acts as heartbeat too so host never drops)
    const sendLoop = window.setInterval(() => {
      sendJson({
        type: 'control_input',
        steer: steerRef.current,
        throttle: throttleRef.current,
        brake: brakeRef.current,
        reverse: reverseRef.current,
        handbrake: handbrakeRef.current,
      });
    }, 33);

    return () => {
      cancelled = true;
      window.clearInterval(sendLoop);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        wsRef.current?.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    };
  }, [activeRoom, sendJson]);

  // Steering wheel pointer angle math
  const computePointerAngleDeg = (clientX: number, clientY: number): number => {
    const el = wheelElRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    wheelPointerIdRef.current = e.pointerId;
    wheelStartAngleRef.current = computePointerAngleDeg(e.clientX, e.clientY);
  };

  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerIdRef.current !== e.pointerId) return;
    const curAngle = computePointerAngleDeg(e.clientX, e.clientY);
    let delta = curAngle - wheelStartAngleRef.current;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    wheelStartAngleRef.current = curAngle;

    const nextDeg = Math.max(-135, Math.min(135, wheelAccumDegRef.current + delta));
    wheelAccumDegRef.current = nextDeg;
    steerRef.current = nextDeg / 135;
    setWheelAngleDeg(nextDeg);
  };

  const handleWheelUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (wheelPointerIdRef.current !== e.pointerId) return;
    wheelPointerIdRef.current = null;
    wheelAccumDegRef.current = 0;
    steerRef.current = 0;
    setWheelAngleDeg(0);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = roomInput.trim().toUpperCase();
    if (cleaned.length !== 6) {
      setErrorMsg('Enter the 6-character pairing code shown in MUDLANDS.');
      return;
    }
    setActiveRoom(cleaned);
  };

  const gearLabel = telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : `G${telemetry.gear}`;

  return (
    <div className="flex h-dvh w-full select-none flex-col overflow-hidden bg-[#0c0e12] text-zinc-100 touch-none">
      {/* TOP TELEMETRY & PAIRING BAR */}
      <header className="flex items-center justify-between border-b border-white/10 bg-[#14171d] px-3 py-2">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-orange-400" />
          <span className="font-display text-sm font-bold tracking-[0.18em] text-white">
            MUDLANDS
          </span>
          <span className="hidden text-xs text-zinc-400 sm:inline">
            · {telemetry.vehicleName}
          </span>
        </div>

        {status === 'connected' ? (
          <div className="flex items-center gap-3 font-mono text-xs">
            <span className="text-lg font-bold text-white">{telemetry.speedKmh} km/h</span>
            <span className="rounded bg-orange-500 px-2 py-0.5 font-bold text-black">
              {gearLabel}
            </span>
            <span className="hidden text-zinc-400 sm:inline">Fuel {telemetry.fuelPct}%</span>
            <span className="flex items-center gap-1 text-emerald-400">
              <Wifi className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{activeRoom}</span>
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2 text-xs text-amber-400">
            <WifiOff className="h-3.5 w-3.5" />
            <span>{status === 'connecting' || status === 'reconnecting' ? 'Pairing...' : 'Not Connected'}</span>
          </div>
        )}
      </header>

      {/* PAIRING SCREEN WHEN NOT CONNECTED */}
      {status !== 'connected' ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6">
          <form
            onSubmit={handleJoinSubmit}
            className="w-full max-w-sm rounded-2xl border border-white/12 bg-[#15181f] p-6 shadow-2xl"
          >
            <div className="font-display text-lg font-bold tracking-wider text-white">
              PAIR SMARTPHONE JOYSTICK
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Open Infotainment → Phone / BT inside MUDLANDS and enter the 6-character room code.
            </p>
            <input
              type="text"
              maxLength={6}
              value={roomInput}
              onChange={(e) => setRoomInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              placeholder="A7K9P2"
              className="mt-4 w-full rounded-xl border border-white/15 bg-[#0b0d11] px-4 py-3 text-center font-mono text-2xl font-bold tracking-[0.35em] text-white placeholder:text-zinc-600 focus:border-orange-500 focus:outline-none"
            />
            {errorMsg && <div className="mt-2.5 text-center text-xs text-red-400">{errorMsg}</div>}
            <button
              type="submit"
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 py-3 text-sm font-bold uppercase tracking-wider text-black hover:bg-orange-400"
            >
              <RefreshCw className={`h-4 w-4 ${status === 'connecting' ? 'animate-spin' : ''}`} />
              <span>{status === 'connecting' ? 'Connecting...' : 'Connect Controller'}</span>
            </button>
          </form>
        </div>
      ) : (
        /* ACTIVE LANDSCAPE / PORTRAIT DRIVING JOYSTICK SURFACE */
        <div className="flex flex-1 flex-col justify-between p-3 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
          {/* LEFT SIDE: ROTATABLE VIRTUAL STEERING WHEEL */}
          <div className="flex flex-1 flex-col items-center justify-center">
            <div
              ref={wheelElRef}
              onPointerDown={handleWheelDown}
              onPointerMove={handleWheelMove}
              onPointerUp={handleWheelUp}
              onPointerCancel={handleWheelUp}
              className="relative flex h-52 w-52 items-center justify-center rounded-full border-[14px] border-[#262b35] bg-[#14171d] shadow-[0_12px_40px_rgba(0,0,0,0.7)] sm:h-64 sm:w-64"
              style={{ transform: `rotate(${wheelAngleDeg}deg)` }}
            >
              {/* Top Orange Center Alignment Stripe */}
              <div className="absolute -top-3.5 left-1/2 h-4 w-3 -translate-x-1/2 rounded-sm bg-orange-500" />
              {/* Spokes */}
              <div className="absolute inset-x-3 top-1/2 h-4 -translate-y-1/2 rounded-full bg-[#1f242d]" />
              <div className="absolute bottom-3 left-1/2 h-24 w-4 -translate-x-1/2 rounded-full bg-[#1f242d]" />
              {/* Center Hub */}
              <div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-[#111318] font-display text-[10px] font-bold tracking-widest text-orange-400">
                STEER
              </div>
            </div>
            <div className="mt-2 font-mono text-[11px] text-zinc-400">
              Drag wheel to steer · Auto-centers on release
            </div>
          </div>

          {/* CENTER: GEARS + UTILITY SWITCHES */}
          <div className="flex flex-row flex-wrap items-center justify-center gap-2 py-2 sm:w-44 sm:flex-col">
            <div className="grid grid-cols-4 gap-1.5 sm:w-full sm:grid-cols-2">
              <button
                type="button"
                onClick={() => sendAction('shift_up')}
                className="rounded-xl border border-white/12 bg-[#181c24] py-3 font-mono text-xs font-bold text-white active:bg-orange-500 active:text-black"
              >
                GEAR +
              </button>
              <button
                type="button"
                onClick={() => sendAction('shift_down')}
                className="rounded-xl border border-white/12 bg-[#181c24] py-3 font-mono text-xs font-bold text-white active:bg-orange-500 active:text-black"
              >
                GEAR -
              </button>
              <button
                type="button"
                onClick={() => sendAction('gear_r')}
                className="rounded-xl border border-white/12 bg-[#181c24] py-3 font-mono text-xs font-bold text-orange-400 active:bg-orange-500 active:text-black"
              >
                REV (R)
              </button>
              <button
                type="button"
                onClick={() => sendAction('gear_n')}
                className="rounded-xl border border-white/12 bg-[#181c24] py-3 font-mono text-xs font-bold text-zinc-300 active:bg-white active:text-black"
              >
                NEUT (N)
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:w-full sm:grid-cols-2">
              <button
                type="button"
                onPointerDown={() => sendAction('horn_down')}
                onPointerUp={() => sendAction('horn_up')}
                onPointerCancel={() => sendAction('horn_up')}
                className="flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#181c24] px-2 py-3 text-xs font-bold text-amber-400 active:bg-amber-500 active:text-black"
              >
                <Volume2 className="h-4 w-4" />
                <span>HORN</span>
              </button>
              <button
                type="button"
                onClick={() => sendAction('camera_cycle')}
                className="flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#181c24] px-2 py-3 text-xs font-bold text-zinc-200 active:bg-white/20"
              >
                <Camera className="h-4 w-4" />
                <span>CAM</span>
              </button>
              <button
                type="button"
                onClick={() => sendAction('rear_cam')}
                className="flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#181c24] px-2 py-3 text-xs font-bold text-sky-400 active:bg-sky-500 active:text-black"
              >
                <Camera className="h-4 w-4" />
                <span>REAR</span>
              </button>
              <button
                type="button"
                onClick={() => sendAction('headlights')}
                className="flex items-center justify-center gap-1 rounded-xl border border-white/12 bg-[#181c24] px-2 py-3 text-xs font-bold text-yellow-300 active:bg-yellow-400 active:text-black"
              >
                <Lightbulb className="h-4 w-4" />
                <span>LIGHTS</span>
              </button>
            </div>
          </div>

          {/* RIGHT SIDE: PEDALS (BRAKE / REVERSE / GAS + HANDBRAKE) */}
          <div className="flex flex-1 flex-col items-center justify-center gap-2.5">
            <div className="flex w-full max-w-xs items-end justify-center gap-3">
              {/* BRAKE PEDAL */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  brakeRef.current = 1;
                  setBrakeActive(true);
                }}
                onPointerUp={() => {
                  brakeRef.current = 0;
                  setBrakeActive(false);
                }}
                onPointerCancel={() => {
                  brakeRef.current = 0;
                  setBrakeActive(false);
                }}
                className={`flex h-36 flex-1 flex-col items-center justify-center rounded-2xl border-2 font-display text-sm font-bold tracking-wider transition ${
                  brakeActive
                    ? 'border-red-400 bg-red-600 text-white'
                    : 'border-white/15 bg-[#1b1f27] text-zinc-200'
                }`}
              >
                <span>BRAKE</span>
              </button>

              {/* REVERSE PEDAL */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  reverseRef.current = 1;
                  setRevActive(true);
                }}
                onPointerUp={() => {
                  reverseRef.current = 0;
                  setRevActive(false);
                }}
                onPointerCancel={() => {
                  reverseRef.current = 0;
                  setRevActive(false);
                }}
                className={`flex h-32 w-20 flex-col items-center justify-center rounded-2xl border-2 font-display text-xs font-bold tracking-wider transition ${
                  revActive
                    ? 'border-amber-400 bg-amber-500 text-black'
                    : 'border-white/15 bg-[#1b1f27] text-amber-300'
                }`}
              >
                <span>REV</span>
              </button>

              {/* GAS PEDAL */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  throttleRef.current = 1;
                  setGasActive(true);
                }}
                onPointerUp={() => {
                  throttleRef.current = 0;
                  setGasActive(false);
                }}
                onPointerCancel={() => {
                  throttleRef.current = 0;
                  setGasActive(false);
                }}
                className={`flex h-44 flex-1 flex-col items-center justify-center rounded-2xl border-2 font-display text-base font-bold tracking-wider transition ${
                  gasActive
                    ? 'border-orange-300 bg-orange-500 text-black'
                    : 'border-orange-500/40 bg-[#1f232c] text-orange-400'
                }`}
              >
                <span>GAS</span>
              </button>
            </div>

            {/* HANDBRAKE */}
            <button
              type="button"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                handbrakeRef.current = true;
                setHandbrakeActive(true);
              }}
              onPointerUp={() => {
                handbrakeRef.current = false;
                setHandbrakeActive(false);
              }}
              onPointerCancel={() => {
                handbrakeRef.current = false;
                setHandbrakeActive(false);
              }}
              className={`w-full max-w-xs rounded-xl border py-2.5 font-display text-xs font-bold uppercase tracking-[0.2em] transition ${
                handbrakeActive
                  ? 'border-red-400 bg-red-500 text-white'
                  : 'border-white/15 bg-[#161920] text-zinc-300'
              }`}
            >
              HANDBRAKE
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Bug, ChevronDown, ChevronUp } from 'lucide-react';
import { inputManager, type InputDiagnosticsSnapshot } from '../input/inputManager';
import { useGameStore } from '../store/useGameStore';
import { useMultiplayerStore } from '../store/useMultiplayerStore';
import {
  getGraphicsPreset,
  perfMonitor,
  type LivePerformanceSnapshot,
} from '../scene/graphicsConfig';
import { getWeatherLabel, weatherRuntime } from '../world/weatherSystem';

/**
 * Development-only Input, Rendering & Network Diagnostics Panel (Phases 17.1 & 18).
 * Strictly disabled in production builds (import.meta.env.DEV === false).
 */
export function DevDiagnosticsPanel() {
  if (!import.meta.env.DEV) return null;
  return <DevDiagnosticsPanelInner />;
}

function DevDiagnosticsPanelInner() {
  const [expanded, setExpanded] = useState(false);
  const [inputSnap, setInputSnap] = useState<InputDiagnosticsSnapshot>(() =>
    inputManager.getDiagnosticsSnapshot()
  );
  const [perfSnap, setPerfSnap] = useState<LivePerformanceSnapshot>(() =>
    perfMonitor.getSnapshot()
  );

  const speedKmh = useGameStore((s) => s.telemetry.speedKmh);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const weather = useGameStore((s) => s.weather);
  const account = useMultiplayerStore((s) => s.account);
  const currentRoom = useMultiplayerStore((s) => s.currentRoom);
  const diagnostics = useMultiplayerStore((s) => s.diagnostics);

  useEffect(() => {
    if (!expanded) return;
    setInputSnap(inputManager.getDiagnosticsSnapshot());
    setPerfSnap(perfMonitor.getSnapshot());
    const id = window.setInterval(() => {
      setInputSnap(inputManager.getDiagnosticsSnapshot());
      setPerfSnap(perfMonitor.getSnapshot());
    }, 150);
    return () => window.clearInterval(id);
  }, [expanded]);

  const gfxPreset = getGraphicsPreset(graphicsQuality);

  return (
    <div className="fixed top-2 left-1/2 -translate-x-1/2 z-40 pointer-events-auto">
      {!expanded ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="flex items-center gap-1.5 px-2.5 py-1 bg-black/75 hover:bg-black/90 border border-white/15 text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-300 cursor-pointer"
          title="Open Dev Performance, Input & Network Diagnostics"
        >
          <Bug className="w-3 h-3 text-[#38bdf8]" />
          <span>DEV DIAG</span>
          <ChevronDown className="w-3 h-3 text-zinc-500" />
        </button>
      ) : (
        <div className="w-[330px] sm:w-[390px] bg-black/92 backdrop-blur-md border border-white/18 border-t-2 border-t-[#38bdf8] text-[10px] font-mono text-zinc-200 shadow-2xl">
          <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-white/10 bg-white/[0.03]">
            <span className="flex items-center gap-1.5 uppercase tracking-[0.14em] text-[#38bdf8]">
              <Bug className="w-3 h-3" />
              Dev Perf, Weather &amp; Network
            </span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="flex items-center gap-1 text-zinc-400 hover:text-white cursor-pointer"
            >
              <span>HIDE</span>
              <ChevronUp className="w-3 h-3" />
            </button>
          </div>

          <div className="p-2.5 space-y-2.5">
            {/* Rendering & Weather Performance */}
            <div>
              <div className="text-[9px] uppercase tracking-[0.16em] text-zinc-500 mb-1">
                Rendering &amp; Atmosphere ({gfxPreset.label})
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-zinc-400">FPS / Frame</span>
                  <span className={perfSnap.fps >= 45 ? 'text-emerald-400' : 'text-amber-400'}>
                    {perfSnap.fps.toFixed(0)} · {perfSnap.frameTimeMs.toFixed(1)}ms
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Draws / Tris</span>
                  <span>
                    {perfSnap.drawCalls} · {(perfSnap.triangles / 1000).toFixed(1)}k
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Geo / Tex</span>
                  <span>
                    {perfSnap.geometries} / {perfSnap.textures}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Heap / DPR</span>
                  <span>
                    {perfSnap.jsHeapUsedMb !== null ? `${perfSnap.jsHeapUsedMb}MB` : 'N/A'} ·{' '}
                    {perfSnap.dynamicDprScale.toFixed(2)}x
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Weather</span>
                  <span className="text-orange-300 truncate">{getWeatherLabel(weather)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Wet / Rain</span>
                  <span>
                    {Math.round(weatherRuntime.wetness * 100)}% /{' '}
                    {Math.round(weatherRuntime.rainIntensity * 100)}%
                  </span>
                </div>
              </div>
            </div>

            {/* Input Diagnostics */}
            <div className="pt-2 border-t border-white/10">
              <div className="text-[9px] uppercase tracking-[0.16em] text-zinc-500 mb-1">
                Vehicle Input
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span className="text-zinc-400">Joy X / Y</span>
                  <span>
                    {inputSnap.joystickX.toFixed(2)} / {inputSnap.joystickY.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Steering</span>
                  <span className="text-[#38bdf8]">{inputSnap.steeringOutput.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Throttle</span>
                  <span className="text-emerald-400">{inputSnap.throttle.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Brake / Rev</span>
                  <span className="text-rose-400">
                    {inputSnap.brake.toFixed(2)} / {inputSnap.reverse.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Speed</span>
                  <span>{Math.round(speedKmh)} km/h</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-400">Device</span>
                  <span className="uppercase text-[#f5c542]">{inputSnap.activeDevice}</span>
                </div>
              </div>
            </div>

            {/* Network Diagnostics */}
            <div className="pt-2 border-t border-white/10">
              <div className="text-[9px] uppercase tracking-[0.16em] text-zinc-500 mb-1">
                Online Multiplayer
              </div>
              <div className="space-y-1 tabular-nums">
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Auth</span>
                  <span className={account ? 'text-emerald-400 truncate' : 'text-zinc-400'}>
                    {account ? `@${account.username} (${account.playerId})` : 'Signed out'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Last API</span>
                  <span className="truncate">
                    {diagnostics.lastApiStatus !== null
                      ? `HTTP ${diagnostics.lastApiStatus} ${diagnostics.lastApiEndpoint ?? ''}`
                      : 'None'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">WS Status</span>
                  <span
                    className={
                      diagnostics.status === 'connected'
                        ? 'text-emerald-400 uppercase'
                        : diagnostics.status === 'disconnected'
                          ? 'text-rose-400 uppercase'
                          : 'text-[#f5c542] uppercase'
                    }
                  >
                    {diagnostics.status}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Ping / Players</span>
                  <span>
                    {diagnostics.pingMs} ms · Room {currentRoom ? currentRoom.playerCount : 0} / Server{' '}
                    {diagnostics.connectedPlayersInServer}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">Room ID</span>
                  <span className="truncate text-[#38bdf8]">
                    {currentRoom ? `${currentRoom.id} [${currentRoom.code}]` : 'None'}
                  </span>
                </div>
                {(diagnostics.lastError || diagnostics.lastApiError) && (
                  <div className="p-1.5 bg-rose-950/70 border-l-2 border-rose-500 text-rose-200 break-words">
                    {diagnostics.lastError || diagnostics.lastApiError}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

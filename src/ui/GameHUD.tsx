import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  Briefcase,
  Camera,
  Clock,
  CloudRain,
  Compass,
  Eye,
  EyeOff,
  Fuel,
  Globe,
  Lightbulb,
  Map as MapIcon,
  Monitor,
  Music,
  Pause,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Video,
  Wrench,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { useMultiplayerStore } from '../store/useMultiplayerStore';
import { MUD01_LANDMARKS } from '../world/regions';
import {
  ASPHALT_ROAD_PATH,
  GRAVEL_TRAIL_EAST,
  GRAVEL_TRAIL_WEST,
  TERRAIN_HALF,
  getCreekCenterZ,
} from '../world/terrain';
import {
  NH66_HIGHWAY_PATH,
  PLANTATION_MUD_ROAD_PATH,
  SH17_STATE_HIGHWAY_PATH,
  VILLAGE_MARKET_ROAD_PATH,
} from '../world/roadNetwork';
import { TOLL_PLAZAS } from '../world/tollSystem';
import { getMissionById } from '../world/missions';
import { buildRepairQuote } from '../physics/damageAndRollover';
import { calculateFuelPurchaseCost } from '../economy/economyConfig';
import { soundEngine } from '../audio/soundEngine';
import type { DrivetrainMode } from '../types/game';

const DRIVETRAIN_MODES: DrivetrainMode[] = ['2WD', '4H', '4L'];

function mapToRadar(x: number, z: number, size: number): [number, number] {
  const pad = 6;
  const usable = size - pad * 2;
  const nx = (x + TERRAIN_HALF) / (TERRAIN_HALF * 2);
  const nz = (z + TERRAIN_HALF) / (TERRAIN_HALF * 2);
  return [pad + nx * usable, pad + nz * usable];
}

function polylinePoints(pts: ReadonlyArray<readonly [number, number]>, size: number): string {
  return pts
    .map(([x, z]) => {
      const [rx, rz] = mapToRadar(x, z, size);
      return `${rx.toFixed(1)},${rz.toFixed(1)}`;
    })
    .join(' ');
}

function formatDistance(meters: number | null, odometerKm: number): string {
  if (meters !== null) {
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.max(10, Math.round(meters))} m`;
  }
  return `${odometerKm.toFixed(1)} km`;
}

function formatLocalClock(d: Date): string {
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

interface GameHUDProps {
  onOpenGarage?: () => void;
}

/**
 * Minimal AAA Dark Industrial Driving HUD for MUDLANDS.
 * Keeps the viewport unobstructed with strictly essential driving telemetry:
 * - Top-Left: Compact Minimap + Nav Distance + Digital Clock
 * - Top-Right: Clean minimal action strip (Camera, Rear Cam, Infotainment, Vehicle Drawer, Pause)
 * - Bottom-Right: Sleek Speedometer, RPM bar, Gear & Fuel gauge
 * - Reverse Camera Mode: Steering-reactive dynamic parking trajectory lines
 * - Contextual Prompts: Toll QR, Red-Light Warning, Active Mission, One-Click Emergency Service
 */
export function GameHUD({ onOpenGarage }: GameHUDProps) {
  const telemetry = useGameStore((s) => s.telemetry);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const drivetrain = useGameStore((s) => s.drivetrain);
  const diffLock = useGameStore((s) => s.diffLock);
  const headlightsOn = useGameStore((s) => s.headlightsOn);
  const highBeamOn = useGameStore((s) => s.highBeamOn);
  const wiperMode = useGameStore((s) => s.wiperMode);
  const indicators = useGameStore((s) => s.indicators);
  const leftWindowTarget = useGameStore((s) => s.leftWindowTarget);
  const rightWindowTarget = useGameStore((s) => s.rightWindowTarget);
  const transmissionMode = useGameStore((s) => s.transmissionMode);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const odometerKm = useGameStore((s) => s.odometerKm);
  const hudCollapsed = useGameStore((s) => s.hudCollapsed);
  const navigationTargetId = useGameStore((s) => s.navigationTargetId);
  const serviceZoneHint = useGameStore((s) => s.serviceZoneHint);
  const musicPlaying = useGameStore((s) => s.musicPlaying);
  const youtubeVideoId = useGameStore((s) => s.youtubeVideoId);
  const controllerConnected = useGameStore((s) => s.controllerConnected);
  const recentDiscovery = useGameStore((s) => s.recentDiscovery);
  const career = useGameStore((s) => s.career);
  const nearestSignal = useGameStore((s) => s.nearestSignal);
  const recentTrafficFine = useGameStore((s) => s.recentTrafficFine);
  const nearbyToll = useGameStore((s) => s.nearbyToll);
  const recentEarningsSummary = useGameStore((s) => s.recentEarningsSummary);
  const recentMissionNotice = useGameStore((s) => s.recentMissionNotice);
  const keralaGeoTelemetry = useGameStore((s) => s.keralaGeoTelemetry);
  const keralaWorldOrigin = useGameStore((s) => s.keralaWorldOrigin);

  const mpCurrentRoom = useMultiplayerStore((s) => s.currentRoom);
  const mpRemotePlayers = useMultiplayerStore((s) => s.remotePlayerMetas);
  const mpActiveConvoy = useMultiplayerStore((s) => s.activeConvoy);
  const mpStatus = useMultiplayerStore((s) => s.diagnostics.status);

  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const toggleRearCamera = useGameStore((s) => s.toggleRearCamera);
  const openInfotainment = useGameStore((s) => s.openInfotainment);
  const cockpitDashFocus = useGameStore((s) => s.cockpitDashFocus);
  const toggleCockpitDashFocus = useGameStore((s) => s.toggleCockpitDashFocus);
  const setCockpitDashFocus = useGameStore((s) => s.setCockpitDashFocus);
  const togglePaused = useGameStore((s) => s.togglePaused);
  const setHudCollapsed = useGameStore((s) => s.setHudCollapsed);
  const setDrivetrain = useGameStore((s) => s.setDrivetrain);
  const toggleDiffLock = useGameStore((s) => s.toggleDiffLock);
  const toggleHeadlights = useGameStore((s) => s.toggleHeadlights);
  const toggleHighBeam = useGameStore((s) => s.toggleHighBeam);
  const cycleWiperMode = useGameStore((s) => s.cycleWiperMode);
  const toggleIndicator = useGameStore((s) => s.toggleIndicator);
  const toggleLeftWindow = useGameStore((s) => s.toggleLeftWindow);
  const toggleRightWindow = useGameStore((s) => s.toggleRightWindow);
  const toggleTransmissionMode = useGameStore((s) => s.toggleTransmissionMode);
  const dispatchWinchCommand = useGameStore((s) => s.dispatchWinchCommand);
  const triggerRecovery = useGameStore((s) => s.triggerRecovery);
  const openPanel = useGameStore((s) => s.openPanel);
  const openDriverPhone = useGameStore((s) => s.openDriverPhone);
  const purchaseOneClickService = useGameStore((s) => s.purchaseOneClickService);
  const clearRecentDiscovery = useGameStore((s) => s.clearRecentDiscovery);
  const clearRecentTrafficFine = useGameStore((s) => s.clearRecentTrafficFine);
  const clearMissionNotice = useGameStore((s) => s.clearMissionNotice);
  const dismissEarningsSummary = useGameStore((s) => s.dismissEarningsSummary);

  const [controlsDrawerOpen, setControlsDrawerOpen] = useState(false);
  const [clockText, setClockText] = useState(() => formatLocalClock(new Date()));

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatLocalClock(new Date())), 5000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-dismiss transient toasts
  useEffect(() => {
    if (!recentDiscovery) return;
    const t = window.setTimeout(clearRecentDiscovery, 4500);
    return () => window.clearTimeout(t);
  }, [recentDiscovery, clearRecentDiscovery]);

  useEffect(() => {
    if (!recentTrafficFine) return;
    const t = window.setTimeout(clearRecentTrafficFine, 4200);
    return () => window.clearTimeout(t);
  }, [recentTrafficFine, clearRecentTrafficFine]);

  useEffect(() => {
    if (!recentMissionNotice) return;
    const t = window.setTimeout(clearMissionNotice, 4500);
    return () => window.clearTimeout(t);
  }, [recentMissionNotice, clearMissionNotice]);

  const radarSize = 132;
  const creekPolyline = useMemo(() => {
    const pts: Array<[number, number]> = [];
    for (let x = -TERRAIN_HALF; x <= TERRAIN_HALF; x += 28) {
      pts.push([x, getCreekCenterZ(x)]);
    }
    return polylinePoints(pts, radarSize);
  }, []);

  const activeMissionDef = useMemo(
    () => (career.activeMission ? getMissionById(career.activeMission.missionId) : null),
    [career.activeMission]
  );

  const navTarget = useMemo(() => {
    if (career.activeMission && activeMissionDef) {
      const wp = career.activeMission.cargoLoaded
        ? activeMissionDef.delivery
        : activeMissionDef.pickup;
      return { x: wp.x, z: wp.z, label: wp.name };
    }
    const lm = MUD01_LANDMARKS.find((l) => l.id === navigationTargetId);
    return lm ? { x: lm.x, z: lm.z, label: lm.name } : null;
  }, [career.activeMission, activeMissionDef, navigationTargetId]);

  const navDistanceM = useMemo(() => {
    if (!navTarget) return null;
    return Math.hypot(telemetry.position[0] - navTarget.x, telemetry.position[2] - navTarget.z);
  }, [navTarget, telemetry.position]);

  const [playerRx, playerRz] = mapToRadar(telemetry.position[0], telemetry.position[2], radarSize);
  const fuelPct =
    telemetry.fuelCapacityLiters > 0
      ? Math.max(0, Math.min(100, (telemetry.fuelLiters / telemetry.fuelCapacityLiters) * 100))
      : 100;
  const rpmRatio = Math.max(0, Math.min(1, telemetry.rpm / Math.max(1000, telemetry.maxRpm)));
  const gearLabel =
    telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : String(telemetry.gear);

  // One-click service prompt when vehicle is critically damaged or out of fuel
  const overallHealth = Math.max(0, Math.round(100 - telemetry.damagePct));
  const needsEmergencyService =
    overallHealth < 35 ||
    telemetry.fuelLiters <= 0.6 ||
    telemetry.engineStatus === 'stalled' ||
    telemetry.components.engine < 22;

  const oneClickQuote = useMemo(() => {
    if (!needsEmergencyService) return 0;
    const repair = buildRepairQuote(telemetry.components);
    const missingLiters = Math.max(0, telemetry.fuelCapacityLiters - telemetry.fuelLiters);
    const fuelCost = calculateFuelPurchaseCost(missingLiters);
    return Math.round(repair.totalCostInr + fuelCost);
  }, [needsEmergencyService, telemetry.components, telemetry.fuelCapacityLiters, telemetry.fuelLiters]);

  // Dynamic steering curve offset for Reverse Camera guidelines
  const steerBend = telemetry.steering * 115;

  if (hudCollapsed) {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 p-4">
        <button
          type="button"
          onClick={() => setHudCollapsed(false)}
          className="pointer-events-auto ml-auto flex h-9 items-center gap-1.5 rounded-lg border border-white/14 bg-[#111317]/90 px-3 text-xs font-semibold text-zinc-200 hover:border-orange-500 hover:text-white"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Show HUD</span>
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* === FUNCTIONAL REAR CAMERA REVERSE PARKING GUIDELINES OVERLAY === */}
      {cameraMode === 'rear_cam' && (
        <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
          {/* Top Rear-Cam Bar */}
          <div className="flex items-center justify-center pt-4">
            <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-orange-500/40 bg-[#0d1014]/90 px-4 py-1.5 text-xs font-mono text-white">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              <span className="font-bold tracking-widest text-orange-400">REAR VIEW CAMERA</span>
              <span className="text-zinc-400">|</span>
              <span className="text-zinc-300">CHECK SURROUNDINGS</span>
              <button
                type="button"
                onClick={toggleRearCamera}
                className="ml-2 rounded bg-white/12 px-2 py-0.5 text-[10px] font-bold uppercase text-white hover:bg-orange-500 hover:text-black"
              >
                Exit
              </button>
            </div>
          </div>

          {/* Steering-Reactive Reverse Guide Trajectories */}
          <svg
            viewBox="0 0 1000 500"
            preserveAspectRatio="none"
            className="mx-auto mb-6 h-[52vh] w-[min(92vw,860px)] opacity-85"
          >
            {/* Left dynamic guide curve */}
            <path
              d={`M 230 490 Q ${315 + steerBend * 0.5} 300 ${365 + steerBend} 120`}
              fill="none"
              stroke="#22c55e"
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Right dynamic guide curve */}
            <path
              d={`M 770 490 Q ${685 + steerBend * 0.5} 300 ${635 + steerBend} 120`}
              fill="none"
              stroke="#22c55e"
              strokeWidth="4"
              strokeLinecap="round"
            />
            {/* Center reference line */}
            <path
              d={`M 500 490 Q ${500 + steerBend * 0.45} 310 ${500 + steerBend} 135`}
              fill="none"
              stroke="#facc15"
              strokeWidth="2"
              strokeDasharray="8 8"
              opacity="0.7"
            />
            {/* Distance bars: Green (3m), Amber (1.5m), Red (0.5m bumper caution) */}
            <line
              x1={352 + steerBend * 0.85}
              y1="175"
              x2={648 + steerBend * 0.85}
              y2="175"
              stroke="#22c55e"
              strokeWidth="3"
              opacity="0.85"
            />
            <line
              x1={305 + steerBend * 0.48}
              y1="315"
              x2={695 + steerBend * 0.48}
              y2="315"
              stroke="#f59e0b"
              strokeWidth="3.5"
              opacity="0.9"
            />
            <line
              x1={255 + steerBend * 0.16}
              y1="435"
              x2={745 + steerBend * 0.16}
              y2="435"
              stroke="#ef4444"
              strokeWidth="4.5"
            />
          </svg>
        </div>
      )}

      {/* === TOP-LEFT: COMPACT MINIMAP + CLOCK + DISTRICT === */}
      <div className="pointer-events-auto absolute left-3.5 top-3.5 flex flex-col gap-2">
        <div
          onClick={() => openPanel('kerala_map')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && openPanel('kerala_map')}
          title="Click to open 14-District Kerala Map (K)"
          className="group relative overflow-hidden rounded-xl border border-white/15 bg-[#0e1217]/92 p-1.5 shadow-xl transition hover:border-orange-500/60"
        >
          <svg
            width={radarSize}
            height={radarSize}
            viewBox={`0 0 ${radarSize} ${radarSize}`}
            className="block rounded-lg bg-[#111921]"
          >
            <polyline points={creekPolyline} fill="none" stroke="#1e3a5f" strokeWidth="4" />
            <polyline points={polylinePoints(NH66_HIGHWAY_PATH, radarSize)} fill="none" stroke="#64748b" strokeWidth="2.8" />
            <polyline points={polylinePoints(SH17_STATE_HIGHWAY_PATH, radarSize)} fill="none" stroke="#475569" strokeWidth="2.2" />
            <polyline points={polylinePoints(ASPHALT_ROAD_PATH, radarSize)} fill="none" stroke="#94a3b8" strokeWidth="1.8" />
            <polyline points={polylinePoints(VILLAGE_MARKET_ROAD_PATH, radarSize)} fill="none" stroke="#78716c" strokeWidth="1.5" />
            <polyline points={polylinePoints(PLANTATION_MUD_ROAD_PATH, radarSize)} fill="none" stroke="#92400e" strokeWidth="1.5" />
            <polyline points={polylinePoints(GRAVEL_TRAIL_EAST, radarSize)} fill="none" stroke="#a16207" strokeWidth="1.3" strokeDasharray="3 2" />
            <polyline points={polylinePoints(GRAVEL_TRAIL_WEST, radarSize)} fill="none" stroke="#a16207" strokeWidth="1.3" strokeDasharray="3 2" />
            {TOLL_PLAZAS.map((tp) => {
              const [tx, tz] = mapToRadar(tp.x, tp.z, radarSize);
              return <rect key={tp.id} x={tx - 2.5} y={tz - 2.5} width="5" height="5" fill="#f59e0b" rx="1" />;
            })}
            {navTarget && (() => {
              const [nx, nz] = mapToRadar(navTarget.x, navTarget.z, radarSize);
              return (
                <g>
                  <line x1={playerRx} y1={playerRz} x2={nx} y2={nz} stroke="#f97316" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.7" />
                  <circle cx={nx} cy={nz} r="3.8" fill="#f97316" stroke="#fff" strokeWidth="1" />
                </g>
              );
            })()}
            {/* Online Room & Convoy Players on Radar */}
            {Object.values(mpRemotePlayers).map((rp) => {
              const localX = rp.worldX - keralaWorldOrigin.x;
              const localZ = rp.worldZ - keralaWorldOrigin.z;
              if (Math.abs(localX) > TERRAIN_HALF * 1.05 || Math.abs(localZ) > TERRAIN_HALF * 1.05) {
                return null;
              }
              const [rx, rz] = mapToRadar(localX, localZ, radarSize);
              const isLeader = mpActiveConvoy?.leaderId === rp.playerId;
              const isConvoy =
                Boolean(mpActiveConvoy) &&
                mpActiveConvoy?.members.some((m) => m.playerId === rp.playerId);
              return (
                <circle
                  key={rp.playerId}
                  cx={rx}
                  cy={rz}
                  r={isLeader ? 3.4 : isConvoy ? 2.9 : 2.4}
                  fill={isLeader ? '#facc15' : isConvoy ? '#22d3ee' : '#34d399'}
                  stroke="#090d12"
                  strokeWidth="0.9"
                />
              );
            })}
            {/* Active Co-op Mission Target Beacon */}
            {mpActiveConvoy?.activeMission &&
              mpActiveConvoy.activeMission.status === 'active' &&
              (() => {
                const m = mpActiveConvoy.activeMission;
                const myId = useMultiplayerStore.getState().account?.playerId;
                const me = m.participants.find((p) => p.playerId === myId);
                const tgt = me?.cargoLoaded ? m.delivery : m.pickup;
                const lx = tgt.worldX - keralaWorldOrigin.x;
                const lz = tgt.worldZ - keralaWorldOrigin.z;
                if (Math.abs(lx) > TERRAIN_HALF * 1.1 || Math.abs(lz) > TERRAIN_HALF * 1.1) {
                  return null;
                }
                const [tx, tz] = mapToRadar(lx, lz, radarSize);
                return (
                  <circle
                    cx={tx}
                    cy={tz}
                    r="4.2"
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="1.5"
                    strokeDasharray="2 1.5"
                  />
                );
              })()}
            {/* Player Heading Triangle */}
            <g transform={`translate(${playerRx.toFixed(1)}, ${playerRz.toFixed(1)}) rotate(${telemetry.headingDeg.toFixed(1)})`}>
              <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#ffffff" stroke="#f97316" strokeWidth="1.1" />
            </g>
          </svg>

          <div className="mt-1.5 flex items-center justify-between px-1 font-mono text-[10px] text-zinc-300">
            <span className="flex items-center gap-1 truncate text-orange-400">
              <Compass className="h-3 w-3 shrink-0" />
              <span>{formatDistance(navDistanceM, odometerKm)}</span>
            </span>
            <span className="flex items-center gap-1 text-zinc-400">
              <Clock className="h-3 w-3" />
              <span>{clockText}</span>
            </span>
          </div>
        </div>

        {/* Subtle District & Wallet Line */}
        <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#111419]/88 px-2.5 py-1 text-[11px]">
          <span className="truncate font-semibold text-zinc-300">
            {keralaGeoTelemetry.districtName}
          </span>
          <span className="font-mono font-bold text-orange-400">
            ₹{moneyInr.toLocaleString('en-IN')}
          </span>
        </div>

        {/* Active Mission Objective Card (only when a contract is active) */}
        {career.activeMission && activeMissionDef && (
          <div className="max-w-[230px] rounded-xl border border-orange-500/35 bg-[#12151b]/92 px-3 py-2 text-xs shadow-lg">
            <div className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
              {career.activeMission.cargoLoaded ? 'Deliver Cargo' : 'Load Cargo'}
            </div>
            <div className="truncate font-semibold text-white">{activeMissionDef.title}</div>
            <div className="mt-0.5 text-[11px] text-zinc-400">
              {career.activeMission.cargoLoaded
                ? activeMissionDef.delivery.name
                : activeMissionDef.pickup.name}
            </div>
          </div>
        )}
      </div>

      {/* === TOP-RIGHT: CLEAN MINIMAL ACTION BAR === */}
      <div className="pointer-events-auto absolute right-3.5 top-3.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            cycleCameraMode();
          }}
          title="Switch Camera (C)"
          className="flex h-9 items-center gap-1.5 rounded-lg border border-white/14 bg-[#111419]/90 px-2.5 text-xs font-semibold text-zinc-200 transition hover:border-orange-500/60 hover:text-white"
        >
          <Camera className="h-3.5 w-3.5 text-orange-400" />
          <span className="hidden sm:inline">
            {cameraMode === 'cockpit' ? 'Cockpit' : cameraMode === 'chase' ? 'Chase' : 'Rear'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            toggleRearCamera();
          }}
          title="Rear Camera (3)"
          className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
            cameraMode === 'rear_cam'
              ? 'border-orange-500 bg-orange-500 text-black'
              : 'border-white/14 bg-[#111419]/90 text-zinc-200 hover:border-orange-500/60 hover:text-white'
          }`}
        >
          <Video className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Rear</span>
        </button>

        {cameraMode === 'cockpit' && (
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              toggleCockpitDashFocus();
            }}
            title="Zoom onto In-Vehicle Dashboard Screen"
            className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
              cockpitDashFocus
                ? 'border-orange-500 bg-orange-500 text-black'
                : 'border-white/14 bg-[#111419]/90 text-zinc-200 hover:border-orange-500/60 hover:text-white'
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{cockpitDashFocus ? 'Drive View' : 'Dash View'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            setCockpitDashFocus(false);
            openInfotainment('music');
          }}
          title="Open Full Smart Vehicle Screen (/)"
          className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
            musicPlaying || youtubeVideoId
              ? 'border-orange-500/60 bg-[#1a1612]/92 text-orange-300 hover:bg-orange-500 hover:text-black'
              : 'border-white/14 bg-[#111419]/90 text-zinc-200 hover:border-orange-500/60 hover:text-white'
          }`}
        >
          {musicPlaying || youtubeVideoId ? (
            <Music className="h-3.5 w-3.5" />
          ) : (
            <Monitor className="h-3.5 w-3.5" />
          )}
          <span className="hidden sm:inline">Screen</span>
          {controllerConnected && <Bluetooth className="h-3 w-3 text-emerald-400" />}
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            openPanel('multiplayer');
          }}
          title="Online Multiplayer & Convoys (N)"
          className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition ${
            mpCurrentRoom
              ? 'border-emerald-500/55 bg-emerald-950/75 text-emerald-200 hover:bg-emerald-500 hover:text-black'
              : 'border-white/14 bg-[#111419]/90 text-zinc-200 hover:border-orange-500/60 hover:text-white'
          }`}
        >
          <Globe className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">
            {mpCurrentRoom ? `Online · ${mpCurrentRoom.playerCount}` : 'Online'}
          </span>
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              mpCurrentRoom
                ? 'bg-emerald-400'
                : mpStatus === 'connected'
                  ? 'bg-amber-400'
                  : 'bg-zinc-500'
            }`}
          />
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            setControlsDrawerOpen((v) => !v);
          }}
          title="Vehicle Systems & Shortcuts"
          className={`flex h-9 w-9 items-center justify-center rounded-lg border transition ${
            controlsDrawerOpen
              ? 'border-orange-500 bg-orange-500 text-black'
              : 'border-white/14 bg-[#111419]/90 text-zinc-200 hover:border-orange-500/60 hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => setHudCollapsed(true)}
          title="Hide HUD (F2)"
          className="hidden h-9 w-9 items-center justify-center rounded-lg border border-white/14 bg-[#111419]/90 text-zinc-300 transition hover:border-white/30 hover:text-white sm:flex"
        >
          <EyeOff className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => {
            soundEngine.playUiClick();
            togglePaused();
          }}
          title="Pause & Settings (Esc)"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/14 bg-[#111419]/90 text-zinc-200 transition hover:border-orange-500/60 hover:text-white"
        >
          <Pause className="h-4 w-4" />
        </button>
      </div>

      {/* === COLLAPSIBLE VEHICLE SYSTEMS DRAWER (CLOSED BY DEFAULT) === */}
      {controlsDrawerOpen && (
        <div className="pointer-events-auto absolute right-3.5 top-15 z-30 w-64 rounded-2xl border border-white/14 bg-[#11141a]/95 p-3.5 text-xs text-zinc-200 shadow-2xl">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="font-display text-xs font-bold uppercase tracking-widest text-orange-400">
              Vehicle Controls
            </span>
            <button
              type="button"
              onClick={() => setControlsDrawerOpen(false)}
              className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Drivetrain 2WD / 4H / 4L */}
          <div className="mb-2.5 grid grid-cols-3 gap-1">
            {DRIVETRAIN_MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDrivetrain(m)}
                className={`rounded-lg py-1.5 font-mono text-[11px] font-bold transition ${
                  drivetrain === m
                    ? 'bg-orange-500 text-black'
                    : 'bg-white/6 text-zinc-300 hover:bg-white/12'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Off-Road & Cabin Switches */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={toggleDiffLock}
              className={`rounded-lg py-2 font-semibold ${
                diffLock ? 'bg-orange-500 text-black' : 'bg-white/6 text-zinc-300 hover:bg-white/12'
              }`}
            >
              Diff Lock {diffLock ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={toggleTransmissionMode}
              className="rounded-lg bg-white/6 py-2 font-semibold text-zinc-200 hover:bg-white/12"
            >
              {transmissionMode === 'auto' ? 'Auto Gear' : 'Manual Gear'}
            </button>
            <button
              type="button"
              onClick={toggleHeadlights}
              className={`flex items-center justify-center gap-1 rounded-lg py-2 font-semibold ${
                headlightsOn ? 'bg-amber-400 text-black' : 'bg-white/6 text-zinc-300 hover:bg-white/12'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>{highBeamOn ? 'High Beam' : headlightsOn ? 'Lights ON' : 'Lights'}</span>
            </button>
            <button
              type="button"
              onClick={toggleHighBeam}
              className={`rounded-lg py-2 font-semibold ${
                highBeamOn ? 'bg-sky-400 text-black' : 'bg-white/6 text-zinc-300 hover:bg-white/12'
              }`}
            >
              High Beam
            </button>
            <button
              type="button"
              onClick={cycleWiperMode}
              className={`rounded-lg py-2 font-semibold ${
                wiperMode > 0 ? 'bg-sky-500/25 text-sky-200' : 'bg-white/6 text-zinc-300 hover:bg-white/12'
              }`}
            >
              Wipers: {wiperMode === 0 ? 'OFF' : `SPD ${wiperMode}`}
            </button>
            <button
              type="button"
              onClick={() => toggleIndicator('hazard')}
              className={`rounded-lg py-2 font-semibold ${
                indicators === 'hazard' ? 'bg-red-500 text-white' : 'bg-white/6 text-zinc-300 hover:bg-white/12'
              }`}
            >
              Hazard
            </button>
            <button
              type="button"
              onClick={toggleLeftWindow}
              className="rounded-lg bg-white/6 py-2 font-semibold text-zinc-300 hover:bg-white/12"
            >
              L Window {leftWindowTarget ? '↓' : '↑'}
            </button>
            <button
              type="button"
              onClick={toggleRightWindow}
              className="rounded-lg bg-white/6 py-2 font-semibold text-zinc-300 hover:bg-white/12"
            >
              R Window {rightWindowTarget ? '↓' : '↑'}
            </button>
            <button
              type="button"
              onClick={() => dispatchWinchCommand('toggle_attach')}
              className={`rounded-lg py-2 font-semibold ${
                telemetry.winch.attached ? 'bg-orange-500 text-black' : 'bg-white/6 text-zinc-300 hover:bg-white/12'
              }`}
            >
              {telemetry.winch.attached ? 'Detach Winch' : 'Attach Winch'}
            </button>
            <button
              type="button"
              onClick={triggerRecovery}
              className="flex items-center justify-center gap-1 rounded-lg bg-white/6 py-2 font-semibold text-zinc-300 hover:bg-white/12"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Recover (R)</span>
            </button>
          </div>

          {/* Quick Panels */}
          <div className="mt-3 grid grid-cols-2 gap-1.5 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openDriverPhone('home');
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-white/8 py-2 font-semibold hover:bg-orange-500 hover:text-black"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Driver Phone</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('missions');
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-white/8 py-2 font-semibold hover:bg-orange-500 hover:text-black"
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Missions</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('kerala_map');
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-white/8 py-2 font-semibold hover:bg-orange-500 hover:text-black"
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Kerala Map</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('multiplayer');
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/18 py-2 font-semibold text-emerald-200 hover:bg-emerald-500 hover:text-black"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Online (N)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('service');
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-white/8 py-2 font-semibold hover:bg-orange-500 hover:text-black"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Service</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('environment');
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-white/8 py-2 font-semibold hover:bg-orange-500 hover:text-black"
            >
              <CloudRain className="h-3.5 w-3.5" />
              <span>Weather</span>
            </button>
            {onOpenGarage && (
              <button
                type="button"
                onClick={() => {
                  setControlsDrawerOpen(false);
                  onOpenGarage();
                }}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-orange-500/20 py-2 font-bold text-orange-300 hover:bg-orange-500 hover:text-black"
              >
                <span>3D Garage</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* === CONTEXTUAL GAMEPLAY ALERTS (CENTER-TOP, CLEAN & NON-INTRUSIVE) === */}
      <div className="pointer-events-none absolute inset-x-0 top-4 flex flex-col items-center gap-2 px-4">
        {nearestSignal && nearestSignal.light === 'red' && nearestSignal.distanceM < 36 && (
          <div className="rounded-lg border border-red-500/60 bg-red-950/90 px-4 py-1.5 text-xs font-bold uppercase tracking-wider text-red-200 shadow-lg">
            RED SIGNAL AHEAD ({Math.round(nearestSignal.distanceM)}m) — STOP
          </div>
        )}

        {recentTrafficFine && (
          <div className="rounded-lg border border-red-500/60 bg-red-950/95 px-4 py-2 text-xs font-semibold text-red-100 shadow-xl">
            Traffic Fine · {recentTrafficFine.intersectionName} · −₹{recentTrafficFine.amountInr}
          </div>
        )}

        {nearbyToll && !nearbyToll.barrierOpen && (
          <button
            type="button"
            onClick={() => openDriverPhone('qr_scanner')}
            className="pointer-events-auto flex items-center gap-2 rounded-xl border border-orange-500/60 bg-[#14171d]/95 px-4 py-2 text-xs font-bold text-white shadow-xl hover:bg-orange-500 hover:text-black"
          >
            <Smartphone className="h-4 w-4" />
            <span>
              {nearbyToll.plazaName} · Toll ₹{nearbyToll.feeInr} — Open Phone QR Scanner (Enter)
            </span>
          </button>
        )}

        {serviceZoneHint !== 'none' && (
          <button
            type="button"
            onClick={() => openPanel('service')}
            className="pointer-events-auto flex items-center gap-2 rounded-xl border border-emerald-500/50 bg-[#121916]/95 px-4 py-2 text-xs font-bold text-emerald-200 shadow-xl hover:bg-emerald-500 hover:text-black"
          >
            <Fuel className="h-4 w-4" />
            <span>
              {serviceZoneHint === 'fuel'
                ? 'Malabar Fuel Station — Tap or Press Enter to Refuel'
                : 'Ghats 4x4 Service Bay — Tap or Press Enter to Repair'}
            </span>
          </button>
        )}

        {needsEmergencyService && (
          <button
            type="button"
            onClick={() => purchaseOneClickService(oneClickQuote, true)}
            className="pointer-events-auto flex items-center gap-2 rounded-xl border border-amber-500/70 bg-amber-950/95 px-4 py-2 text-xs font-bold text-amber-100 shadow-xl hover:bg-amber-500 hover:text-black"
          >
            <AlertTriangle className="h-4 w-4" />
            <span>
              Vehicle Damaged / Empty — 1-Click Full Service & Fuel (₹{oneClickQuote.toLocaleString('en-IN')})
            </span>
          </button>
        )}

        {recentDiscovery && (
          <div className="rounded-xl border border-orange-500/40 bg-[#12151b]/95 px-4 py-2 text-center shadow-xl">
            <div className="text-xs font-bold uppercase tracking-wider text-orange-400">
              {recentDiscovery.name}
            </div>
            <div className="text-[11px] text-zinc-300">{recentDiscovery.description}</div>
          </div>
        )}

        {recentMissionNotice && (
          <div className="rounded-xl border border-white/15 bg-[#12151b]/95 px-4 py-2 text-center shadow-xl">
            <div className="text-xs font-bold text-white">{recentMissionNotice.title}</div>
            <div className="text-[11px] text-zinc-400">{recentMissionNotice.detail}</div>
          </div>
        )}
      </div>

      {/* === MISSION COMPLETION EARNINGS MODAL === */}
      {recentEarningsSummary && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-white/14 bg-[#12151a] p-6 text-zinc-100 shadow-2xl">
            <div className="text-xs font-bold uppercase tracking-widest text-orange-400">
              Delivery Complete
            </div>
            <div className="mt-1 font-display text-xl font-bold text-white">
              {recentEarningsSummary.missionTitle}
            </div>
            <div className="mt-4 space-y-1.5 font-mono text-xs text-zinc-300">
              <div className="flex justify-between">
                <span>Base Contract</span>
                <span>₹{recentEarningsSummary.baseRewardInr.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span>Time Bonus</span>
                <span>+₹{recentEarningsSummary.timeBonusInr.toLocaleString('en-IN')}</span>
              </div>
              <div className="flex justify-between">
                <span>Cargo Condition ({recentEarningsSummary.cargoConditionPct}%)</span>
                <span>
                  {recentEarningsSummary.cargoConditionBonusInr >= 0 ? '+' : ''}₹
                  {recentEarningsSummary.cargoConditionBonusInr.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between border-t border-white/10 pt-2 text-sm font-bold text-emerald-400">
                <span>Net Earnings</span>
                <span>₹{recentEarningsSummary.finalNetEarningsInr.toLocaleString('en-IN')}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissEarningsSummary}
              className="mt-5 w-full rounded-xl bg-orange-500 py-2.5 text-xs font-bold uppercase tracking-wider text-black hover:bg-orange-400"
            >
              Continue Driving
            </button>
          </div>
        </div>
      )}

      {/* === BOTTOM-RIGHT: SLEEK MINIMAL SPEEDOMETER, RPM, GEAR & FUEL === */}
      <div className="pointer-events-none absolute bottom-4 right-4 flex items-end gap-3">
        <div className="w-56 rounded-2xl border border-white/14 bg-[#0f1217]/92 px-4 py-3 text-white shadow-2xl">
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-1.5">
              <span className="font-mono text-4xl font-bold leading-none tracking-tight text-white">
                {Math.round(telemetry.speedKmh)}
              </span>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                KM/H
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-zinc-400">
                {drivetrain}
              </span>
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-lg font-mono text-base font-bold ${
                  telemetry.gear === -1
                    ? 'bg-orange-500 text-black'
                    : 'bg-white/10 text-orange-400'
                }`}
              >
                {gearLabel}
              </span>
            </div>
          </div>

          {/* RPM Bar */}
          <div className="mt-2.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full transition-[width] duration-75 ${
                  rpmRatio > 0.85 ? 'bg-red-500' : 'bg-orange-500'
                }`}
                style={{ width: `${Math.round(rpmRatio * 100)}%` }}
              />
            </div>
          </div>

          {/* Fuel Bar */}
          <div className="mt-2.5 flex items-center gap-2">
            <Fuel
              className={`h-3.5 w-3.5 shrink-0 ${
                fuelPct < 18 ? 'text-red-400' : 'text-zinc-400'
              }`}
            />
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                className={`h-full ${fuelPct < 18 ? 'bg-red-500' : 'bg-emerald-400'}`}
                style={{ width: `${Math.round(fuelPct)}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-zinc-400">{Math.round(fuelPct)}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}

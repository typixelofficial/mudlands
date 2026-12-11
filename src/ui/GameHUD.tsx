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
  const touchControlsOverride = useGameStore((s) => s.touchControlsOverride);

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
  const [isTouchDevice, setIsTouchDevice] = useState(false);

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

  const touchActive =
    touchControlsOverride === 'on' || (touchControlsOverride === 'auto' && isTouchDevice);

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
          className="pointer-events-auto ml-auto flex h-8 items-center gap-1.5 border border-white/15 bg-black/75 backdrop-blur-md px-3 font-display text-xs font-medium tracking-[0.14em] uppercase text-zinc-200 hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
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
          <div className="flex items-center justify-center pt-4">
            <div className="pointer-events-auto flex items-center gap-3 border border-white/15 border-t-2 border-t-[#38bdf8] bg-black/82 backdrop-blur-md px-4 py-1.5 text-xs font-mono text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
              <span className="tracking-widest text-[#38bdf8]">REAR VIEW CAMERA</span>
              <span className="text-zinc-500">|</span>
              <span className="text-zinc-300">CHECK SURROUNDINGS</span>
              <button
                type="button"
                onClick={toggleRearCamera}
                className="ml-2 bg-white/12 px-2 py-0.5 text-[10px] uppercase text-white hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
              >
                Exit
              </button>
            </div>
          </div>

          <svg
            viewBox="0 0 1000 500"
            preserveAspectRatio="none"
            className="mx-auto mb-6 h-[52vh] w-[min(92vw,860px)] opacity-85"
          >
            <path
              d={`M 230 490 Q ${315 + steerBend * 0.5} 300 ${365 + steerBend} 120`}
              fill="none"
              stroke="#22c55e"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d={`M 770 490 Q ${685 + steerBend * 0.5} 300 ${635 + steerBend} 120`}
              fill="none"
              stroke="#22c55e"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <path
              d={`M 500 490 Q ${500 + steerBend * 0.45} 310 ${500 + steerBend} 135`}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2"
              strokeDasharray="8 8"
              opacity="0.7"
            />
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

      {/* === TOP-LEFT: ACTIVE MISSION OBJECTIVE ONLY (KEEPS SKYLINE CLEAR) === */}
      {career.activeMission && activeMissionDef && (
        <div
          className={`pointer-events-auto absolute max-w-[230px] bg-black/78 backdrop-blur-md border border-white/12 border-t-2 border-t-[#f5c542] px-3 py-2 shadow-xl ${
            touchActive ? 'left-3 top-[168px]' : 'left-4 top-4'
          }`}
        >
          <div className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-[#f5c542]">
            {career.activeMission.cargoLoaded ? 'Deliver Cargo' : 'Load Cargo'}
          </div>
          <div className="mt-0.5 truncate font-display text-sm font-medium tracking-wide uppercase text-white">
            {activeMissionDef.title}
          </div>
          <div className="mt-0.5 text-[11px] text-zinc-300 truncate">
            {career.activeMission.cargoLoaded
              ? activeMissionDef.delivery.name
              : activeMissionDef.pickup.name}
          </div>
        </div>
      )}

      {/* === RADAR + HEALTH / FUEL BARS (MOVES TO TOP-LEFT ON TOUCH DEVICES SO JOYSTICK IS 100% UNBLOCKED) === */}
      <div
        className={`pointer-events-auto absolute flex flex-col gap-1 ${
          touchActive ? 'top-3 left-3' : 'bottom-4 left-4'
        }`}
      >
        <div
          onClick={() => openPanel('kerala_map')}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && openPanel('kerala_map')}
          title="Click to open 14-District Kerala Map (K)"
          className="group relative overflow-hidden border border-white/20 bg-black/82 backdrop-blur-md p-1 shadow-2xl transition hover:border-[#38bdf8] cursor-pointer"
        >
          <svg
            width={168}
            height={118}
            viewBox={`0 0 ${radarSize} ${radarSize}`}
            preserveAspectRatio="xMidYMid slice"
            className="block bg-[#0b1118]"
          >
            <polyline points={creekPolyline} fill="none" stroke="#163350" strokeWidth="4" />
            <polyline points={polylinePoints(NH66_HIGHWAY_PATH, radarSize)} fill="none" stroke="#64748b" strokeWidth="2.8" />
            <polyline points={polylinePoints(SH17_STATE_HIGHWAY_PATH, radarSize)} fill="none" stroke="#475569" strokeWidth="2.2" />
            <polyline points={polylinePoints(ASPHALT_ROAD_PATH, radarSize)} fill="none" stroke="#94a3b8" strokeWidth="1.8" />
            <polyline points={polylinePoints(VILLAGE_MARKET_ROAD_PATH, radarSize)} fill="none" stroke="#78716c" strokeWidth="1.5" />
            <polyline points={polylinePoints(PLANTATION_MUD_ROAD_PATH, radarSize)} fill="none" stroke="#85583a" strokeWidth="1.5" />
            <polyline points={polylinePoints(GRAVEL_TRAIL_EAST, radarSize)} fill="none" stroke="#9a7b4f" strokeWidth="1.3" strokeDasharray="3 2" />
            <polyline points={polylinePoints(GRAVEL_TRAIL_WEST, radarSize)} fill="none" stroke="#9a7b4f" strokeWidth="1.3" strokeDasharray="3 2" />
            {TOLL_PLAZAS.map((tp) => {
              const [tx, tz] = mapToRadar(tp.x, tp.z, radarSize);
              return <rect key={tp.id} x={tx - 2.5} y={tz - 2.5} width="5" height="5" fill="#f5c542" rx="0.5" />;
            })}
            {navTarget && (() => {
              const [nx, nz] = mapToRadar(navTarget.x, navTarget.z, radarSize);
              return (
                <g>
                  <line x1={playerRx} y1={playerRz} x2={nx} y2={nz} stroke="#a855f7" strokeWidth="1.5" strokeDasharray="3 2.5" opacity="0.85" />
                  <circle cx={nx} cy={nz} r="3.6" fill="#38bdf8" stroke="#ffffff" strokeWidth="1" />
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
                  fill={isLeader ? '#f5c542' : isConvoy ? '#38bdf8' : '#4ade80'}
                  stroke="#07090d"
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
                    stroke="#f5c542"
                    strokeWidth="1.5"
                    strokeDasharray="2 1.5"
                  />
                );
              })()}
            {/* Player Heading Arrow */}
            <g transform={`translate(${playerRx.toFixed(1)}, ${playerRz.toFixed(1)}) rotate(${telemetry.headingDeg.toFixed(1)})`}>
              <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#ffffff" stroke="#07090d" strokeWidth="1.1" />
            </g>
          </svg>

          {/* Classic GTA V Dual Status Bars directly below Radar: Health (Green) & Fuel (Ice-Blue) */}
          <div className="mt-1 grid grid-cols-2 gap-1">
            <div className="h-[5px] bg-white/14 overflow-hidden" title={`Vehicle Health ${overallHealth}%`}>
              <div
                className={`h-full transition-[width] duration-150 ${
                  overallHealth < 35 ? 'bg-red-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${overallHealth}%` }}
              />
            </div>
            <div className="h-[5px] bg-white/14 overflow-hidden" title={`Fuel ${Math.round(fuelPct)}%`}>
              <div
                className={`h-full transition-[width] duration-150 ${
                  fuelPct < 18 ? 'bg-red-500' : 'bg-[#38bdf8]'
                }`}
                style={{ width: `${Math.round(fuelPct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Sleek Location, Distance & Time Strip under GTA Radar */}
        <div className="flex items-center justify-between gap-2 bg-black/72 backdrop-blur-md border border-white/10 px-2 py-1 font-mono text-[10px] text-zinc-300 tabular-nums">
          <span className="truncate text-white">{keralaGeoTelemetry.districtName}</span>
          <span className="flex items-center gap-1 text-[#38bdf8] shrink-0">
            <Compass className="h-2.5 w-2.5" />
            {formatDistance(navDistanceM, odometerKm)}
          </span>
          <span className="flex items-center gap-1 text-zinc-400 shrink-0">
            <Clock className="h-2.5 w-2.5" />
            {clockText}
          </span>
        </div>
      </div>

      {/* === TOP-RIGHT: GTA ACTION STRIP + ICONIC CASH GREEN READOUT === */}
      <div className="pointer-events-auto absolute right-3.5 top-3.5 flex flex-col items-end gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              cycleCameraMode();
            }}
            title="Switch Camera (C)"
            className="flex h-8 items-center gap-1.5 border border-white/12 bg-black/74 backdrop-blur-md px-2.5 font-display text-xs font-medium tracking-[0.12em] uppercase text-zinc-200 transition hover:bg-white hover:text-zinc-950 cursor-pointer"
          >
            <Camera className="h-3.5 w-3.5 text-[#38bdf8]" />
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
            className={`flex h-8 items-center gap-1.5 border px-2.5 font-display text-xs font-medium tracking-[0.12em] uppercase transition cursor-pointer backdrop-blur-md ${
              cameraMode === 'rear_cam'
                ? 'border-white bg-white text-zinc-950'
                : 'border-white/12 bg-black/74 text-zinc-200 hover:bg-white hover:text-zinc-950'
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
              className={`flex h-8 items-center gap-1.5 border px-2.5 font-display text-xs font-medium tracking-[0.12em] uppercase transition cursor-pointer backdrop-blur-md ${
                cockpitDashFocus
                  ? 'border-white bg-white text-zinc-950'
                  : 'border-white/12 bg-black/74 text-zinc-200 hover:bg-white hover:text-zinc-950'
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
            className={`flex h-8 items-center gap-1.5 border px-2.5 font-display text-xs font-medium tracking-[0.12em] uppercase transition cursor-pointer backdrop-blur-md ${
              musicPlaying || youtubeVideoId
                ? 'border-[#38bdf8]/60 bg-[#0b1926]/85 text-[#38bdf8] hover:bg-[#38bdf8] hover:text-zinc-950'
                : 'border-white/12 bg-black/74 text-zinc-200 hover:bg-white hover:text-zinc-950'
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
            className={`flex h-8 items-center gap-1.5 border px-2.5 font-display text-xs font-medium tracking-[0.12em] uppercase transition cursor-pointer backdrop-blur-md ${
              mpCurrentRoom
                ? 'border-[#38bdf8]/60 bg-[#0a1b29]/85 text-[#38bdf8] hover:bg-[#38bdf8] hover:text-zinc-950'
                : 'border-white/12 bg-black/74 text-zinc-200 hover:bg-white hover:text-zinc-950'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {mpStatus === 'connected'
                ? mpCurrentRoom
                  ? `Online · ${mpCurrentRoom.playerCount}`
                  : 'Online'
                : mpStatus === 'connecting' || mpStatus === 'authenticating'
                  ? 'Connecting'
                  : mpStatus === 'reconnecting'
                    ? 'Reconnecting'
                    : 'Offline'}
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                mpStatus === 'connected'
                  ? mpCurrentRoom
                    ? 'bg-emerald-400'
                    : 'bg-[#38bdf8]'
                  : mpStatus === 'connecting' ||
                      mpStatus === 'authenticating' ||
                      mpStatus === 'reconnecting'
                    ? 'bg-amber-400 animate-pulse'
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
            title="Vehicle Interaction Menu"
            className={`flex h-8 w-8 items-center justify-center border transition cursor-pointer backdrop-blur-md ${
              controlsDrawerOpen
                ? 'border-white bg-white text-zinc-950'
                : 'border-white/12 bg-black/74 text-zinc-200 hover:bg-white hover:text-zinc-950'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setHudCollapsed(true)}
            title="Hide HUD (F2)"
            className="hidden h-8 w-8 items-center justify-center border border-white/12 bg-black/74 backdrop-blur-md text-zinc-300 transition hover:bg-white hover:text-zinc-950 sm:flex cursor-pointer"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              togglePaused();
            }}
            title="Pause & Settings (Esc)"
            className="flex h-8 w-8 items-center justify-center border border-white/12 bg-black/74 backdrop-blur-md text-zinc-200 transition hover:bg-white hover:text-zinc-950 cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Classic GTA V Floating Cash Readout (Top-Right) */}
        <div className="pointer-events-none pr-0.5 text-right gta-hud-shadow">
          <div className="font-display text-2xl sm:text-3xl font-medium tracking-wider text-emerald-400 leading-none tabular-nums">
            ₹{moneyInr.toLocaleString('en-IN')}
          </div>
        </div>
      </div>

      {/* === GTA INTERACTION MENU — VEHICLE SYSTEMS DRAWER === */}
      {controlsDrawerOpen && (
        <div className="pointer-events-auto absolute right-3.5 top-14 z-30 w-64 border border-white/15 border-t-2 border-t-[#38bdf8] bg-black/88 backdrop-blur-md p-3.5 text-xs text-zinc-200 shadow-2xl">
          <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-display text-sm font-medium uppercase tracking-[0.16em] text-[#38bdf8]">
              Interaction Menu
            </span>
            <button
              type="button"
              onClick={() => setControlsDrawerOpen(false)}
              className="p-1 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Drivetrain 2WD / 4H / 4L */}
          <div className="mb-2 grid grid-cols-3 gap-1">
            {DRIVETRAIN_MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setDrivetrain(m)}
                className={`py-1.5 font-mono text-[11px] transition cursor-pointer ${
                  drivetrain === m
                    ? 'bg-white text-zinc-950 font-medium'
                    : 'bg-white/7 text-zinc-300 hover:bg-white/14'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Off-Road & Cabin Switches */}
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={toggleDiffLock}
              className={`py-2 text-xs transition cursor-pointer ${
                diffLock ? 'bg-[#38bdf8] text-zinc-950' : 'bg-white/7 text-zinc-300 hover:bg-white/14'
              }`}
            >
              Diff Lock {diffLock ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={toggleTransmissionMode}
              className="bg-white/7 py-2 text-xs text-zinc-200 hover:bg-white/14 cursor-pointer"
            >
              {transmissionMode === 'auto' ? 'Auto Gear' : 'Manual Gear'}
            </button>
            <button
              type="button"
              onClick={toggleHeadlights}
              className={`flex items-center justify-center gap-1 py-2 text-xs cursor-pointer ${
                headlightsOn ? 'bg-white text-zinc-950' : 'bg-white/7 text-zinc-300 hover:bg-white/14'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>{highBeamOn ? 'High Beam' : headlightsOn ? 'Lights ON' : 'Lights'}</span>
            </button>
            <button
              type="button"
              onClick={toggleHighBeam}
              className={`py-2 text-xs cursor-pointer ${
                highBeamOn ? 'bg-[#38bdf8] text-zinc-950' : 'bg-white/7 text-zinc-300 hover:bg-white/14'
              }`}
            >
              High Beam
            </button>
            <button
              type="button"
              onClick={cycleWiperMode}
              className={`py-2 text-xs cursor-pointer ${
                wiperMode > 0 ? 'bg-[#38bdf8]/25 text-[#38bdf8]' : 'bg-white/7 text-zinc-300 hover:bg-white/14'
              }`}
            >
              Wipers: {wiperMode === 0 ? 'OFF' : `SPD ${wiperMode}`}
            </button>
            <button
              type="button"
              onClick={() => toggleIndicator('hazard')}
              className={`py-2 text-xs cursor-pointer ${
                indicators === 'hazard' ? 'bg-red-500 text-white' : 'bg-white/7 text-zinc-300 hover:bg-white/14'
              }`}
            >
              Hazard
            </button>
            <button
              type="button"
              onClick={toggleLeftWindow}
              className="bg-white/7 py-2 text-xs text-zinc-300 hover:bg-white/14 cursor-pointer"
            >
              L Window {leftWindowTarget ? '↓' : '↑'}
            </button>
            <button
              type="button"
              onClick={toggleRightWindow}
              className="bg-white/7 py-2 text-xs text-zinc-300 hover:bg-white/14 cursor-pointer"
            >
              R Window {rightWindowTarget ? '↓' : '↑'}
            </button>
            <button
              type="button"
              onClick={() => dispatchWinchCommand('toggle_attach')}
              className={`py-2 text-xs cursor-pointer ${
                telemetry.winch.attached ? 'bg-[#38bdf8] text-zinc-950' : 'bg-white/7 text-zinc-300 hover:bg-white/14'
              }`}
            >
              {telemetry.winch.attached ? 'Detach Winch' : 'Attach Winch'}
            </button>
            <button
              type="button"
              onClick={triggerRecovery}
              className="flex items-center justify-center gap-1 bg-white/7 py-2 text-xs text-zinc-300 hover:bg-white/14 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Recover (R)</span>
            </button>
          </div>

          {/* Quick Panels */}
          <div className="mt-3 grid grid-cols-2 gap-1 border-t border-white/10 pt-3">
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openDriverPhone('home');
              }}
              className="flex items-center justify-center gap-1.5 bg-white/8 py-2 text-xs hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Phone</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('missions');
              }}
              className="flex items-center justify-center gap-1.5 bg-white/8 py-2 text-xs hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Jobs</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('kerala_map');
              }}
              className="flex items-center justify-center gap-1.5 bg-white/8 py-2 text-xs hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Map (K)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setControlsDrawerOpen(false);
                openPanel('multiplayer');
              }}
              className="flex items-center justify-center gap-1.5 bg-[#38bdf8]/18 py-2 text-xs text-[#38bdf8] hover:bg-[#38bdf8] hover:text-zinc-950 transition-colors cursor-pointer"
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
              className="flex items-center justify-center gap-1.5 bg-white/8 py-2 text-xs hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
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
              className="flex items-center justify-center gap-1.5 bg-white/8 py-2 text-xs hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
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
                className="col-span-2 flex items-center justify-center gap-1.5 bg-white/14 py-2 font-display text-xs font-medium tracking-[0.14em] uppercase text-white hover:bg-[#38bdf8] hover:text-zinc-950 transition-colors cursor-pointer"
              >
                <span>Return to 3D Garage</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* === CONTEXTUAL GTA NOTIFICATION STRIPS (CENTER-TOP) === */}
      <div className="pointer-events-none absolute inset-x-0 top-4 flex flex-col items-center gap-2 px-4">
        {nearestSignal && nearestSignal.light === 'red' && nearestSignal.distanceM < 36 && (
          <div className="border border-red-500/45 border-t-2 border-t-red-500 bg-black/84 backdrop-blur-md px-4 py-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-red-300 shadow-lg">
            Red Signal Ahead ({Math.round(nearestSignal.distanceM)}m) — Stop
          </div>
        )}

        {recentTrafficFine && (
          <div className="border border-red-500/45 border-t-2 border-t-red-500 bg-black/88 backdrop-blur-md px-4 py-2 text-xs text-red-200 shadow-xl">
            Traffic Fine · {recentTrafficFine.intersectionName} · −₹{recentTrafficFine.amountInr}
          </div>
        )}

        {nearbyToll && !nearbyToll.barrierOpen && (
          <button
            type="button"
            onClick={() => openDriverPhone('qr_scanner')}
            className="pointer-events-auto flex items-center gap-2 border border-white/15 border-t-2 border-t-[#38bdf8] bg-black/86 backdrop-blur-md px-4 py-2 text-xs text-white shadow-xl hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer"
          >
            <Smartphone className="h-4 w-4 text-[#38bdf8]" />
            <span>
              {nearbyToll.plazaName} · Toll ₹{nearbyToll.feeInr} — Open Phone QR (Enter)
            </span>
          </button>
        )}

        {serviceZoneHint !== 'none' && (
          <button
            type="button"
            onClick={() => openPanel('service')}
            className="pointer-events-auto flex items-center gap-2 border border-emerald-400/40 border-t-2 border-t-emerald-400 bg-black/86 backdrop-blur-md px-4 py-2 text-xs text-emerald-200 shadow-xl hover:bg-emerald-400 hover:text-zinc-950 transition-colors cursor-pointer"
          >
            <Fuel className="h-4 w-4" />
            <span>
              {serviceZoneHint === 'fuel'
                ? 'Malabar Fuel Station — Press Enter to Refuel'
                : 'Ghats 4x4 Service Bay — Press Enter to Repair'}
            </span>
          </button>
        )}

        {needsEmergencyService && (
          <button
            type="button"
            onClick={() => purchaseOneClickService(oneClickQuote, true)}
            className="pointer-events-auto flex items-center gap-2 border border-amber-400/50 border-t-2 border-t-amber-400 bg-black/88 backdrop-blur-md px-4 py-2 text-xs text-amber-200 shadow-xl hover:bg-amber-400 hover:text-zinc-950 transition-colors cursor-pointer"
          >
            <AlertTriangle className="h-4 w-4" />
            <span>
              Vehicle Damaged / Empty — Quick Repair & Fuel (₹{oneClickQuote.toLocaleString('en-IN')})
            </span>
          </button>
        )}

        {recentDiscovery && (
          <div className="border border-white/15 border-t-2 border-t-[#38bdf8] bg-black/86 backdrop-blur-md px-4 py-2 text-center shadow-xl">
            <div className="font-display text-sm font-medium uppercase tracking-[0.14em] text-[#38bdf8]">
              {recentDiscovery.name}
            </div>
            <div className="text-[11px] text-zinc-300">{recentDiscovery.description}</div>
          </div>
        )}

        {recentMissionNotice && (
          <div className="border border-white/15 border-t-2 border-t-[#f5c542] bg-black/86 backdrop-blur-md px-4 py-2 text-center shadow-xl">
            <div className="font-display text-sm font-medium uppercase tracking-wider text-white">
              {recentMissionNotice.title}
            </div>
            <div className="text-[11px] text-zinc-400">{recentMissionNotice.detail}</div>
          </div>
        )}
      </div>

      {/* === GTA MISSION PASSED / EARNINGS SUMMARY === */}
      {recentEarningsSummary && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md border border-white/15 border-t-2 border-t-[#f5c542] bg-[#0a0d14]/96 p-6 text-zinc-100 shadow-2xl">
            <div className="font-display text-xs font-medium uppercase tracking-[0.26em] text-[#f5c542]">
              Job Passed
            </div>
            <div className="mt-1 font-display text-3xl font-medium tracking-wide uppercase text-white">
              {recentEarningsSummary.missionTitle}
            </div>
            <div className="mt-4 space-y-2 font-mono text-xs text-zinc-300 tabular-nums">
              <div className="flex justify-between">
                <span>Base Payout</span>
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
              <div className="flex justify-between border-t border-white/10 pt-2.5 font-display text-xl font-medium text-emerald-400">
                <span className="uppercase tracking-wider">Total Earned</span>
                <span>₹{recentEarningsSummary.finalNetEarningsInr.toLocaleString('en-IN')}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissEarningsSummary}
              className="mt-5 w-full bg-white hover:bg-[#38bdf8] py-2.5 font-display text-sm font-medium uppercase tracking-[0.16em] text-zinc-950 transition-colors cursor-pointer"
            >
              Continue Driving
            </button>
          </div>
        </div>
      )}

      {/* === SLEEK GTA DIGITAL SPEEDOMETER, RPM & GEAR (SHIFTS UP ON TOUCH SO PEDALS ARE 100% UNBLOCKED) === */}
      <div
        className={`pointer-events-none absolute right-3.5 flex items-end gap-3 ${
          touchActive ? 'top-[76px]' : 'bottom-4 right-4'
        }`}
      >
        <div
          className={`border border-white/12 border-t-2 border-t-[#38bdf8] bg-black/74 backdrop-blur-md text-white shadow-2xl ${
            touchActive ? 'w-36 px-2.5 py-1.5' : 'w-48 px-3.5 py-2.5'
          }`}
        >
          <div className="flex items-baseline justify-between">
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="font-display text-5xl font-normal leading-none tracking-tight text-white">
                {Math.round(telemetry.speedKmh)}
              </span>
              <span className="font-mono text-[9.5px] uppercase tracking-[0.18em] text-zinc-400">
                KM/H
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="font-mono text-[10px] text-zinc-400">{drivetrain}</span>
              <span
                className={`flex h-7 w-7 items-center justify-center font-display text-lg font-medium ${
                  telemetry.gear === -1
                    ? 'bg-red-500 text-white'
                    : 'bg-white/12 text-[#38bdf8]'
                }`}
              >
                {gearLabel}
              </span>
            </div>
          </div>

          {/* Ultra-Slim RPM Hairline */}
          <div className="mt-2 h-[3px] w-full bg-white/12 overflow-hidden">
            <div
              className={`h-full transition-[width] duration-75 ${
                rpmRatio > 0.85 ? 'bg-red-500' : 'bg-[#38bdf8]'
              }`}
              style={{ width: `${Math.round(rpmRatio * 100)}%` }}
            />
          </div>

          {/* Compact Fuel Readout */}
          <div className="mt-2 flex items-center justify-between font-mono text-[9.5px] text-zinc-400 tabular-nums">
            <span className="flex items-center gap-1">
              <Fuel className={`h-3 w-3 ${fuelPct < 18 ? 'text-red-400' : 'text-[#38bdf8]'}`} />
              <span>FUEL {Math.round(fuelPct)}%</span>
            </span>
            <span className={overallHealth < 35 ? 'text-red-400' : 'text-emerald-400'}>
              HP {overallHealth}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

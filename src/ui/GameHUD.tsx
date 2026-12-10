import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Camera,
  CloudRain,
  Eye,
  EyeOff,
  Fuel,
  Landmark,
  MapPin,
  Music,
  Pause,
  Play,
  RotateCcw,
  Settings,
  ShoppingCart,
  Smartphone,
  Truck,
  Wrench,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { SURFACE_PROFILES } from '../physics/surfacePhysics';
import { MUD01_LANDMARKS } from '../world/regions';
import {
  ASPHALT_ROAD_PATH,
  GRAVEL_TRAIL_EAST,
  GRAVEL_TRAIL_WEST,
  TERRAIN_HALF,
  getCreekCenterZ,
} from '../world/terrain';
import {
  ATM_LOCATION,
  NH66_HIGHWAY_PATH,
  PLANTATION_MUD_ROAD_PATH,
  SH17_STATE_HIGHWAY_PATH,
  VILLAGE_MARKET_ROAD_PATH,
} from '../world/roadNetwork';
import { TOLL_PLAZAS } from '../world/tollSystem';
import { TRAFFIC_SIGNALS } from '../world/trafficSystem';
import { getMissionById } from '../world/missions';
import { soundEngine } from '../audio/soundEngine';
import { inputManager } from '../input/inputManager';
import { buildRepairQuote } from '../physics/damageAndRollover';
import { calculateFuelPurchaseCost } from '../economy/economyConfig';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import type { DrivetrainMode } from '../types/game';

const DRIVETRAIN_MODES: DrivetrainMode[] = ['2WD', '4H', '4L'];

function mapToRadar(x: number, z: number, size: number): [number, number] {
  const pad = 8;
  const usable = size - pad * 2;
  const nx = (x + TERRAIN_HALF) / (TERRAIN_HALF * 2);
  const nz = (z + TERRAIN_HALF) / (TERRAIN_HALF * 2);
  return [pad + nx * usable, pad + nz * usable];
}

function polylinePoints(
  pts: ReadonlyArray<readonly [number, number]>,
  size: number
): string {
  return pts
    .map(([x, z]) => {
      const [rx, rz] = mapToRadar(x, z, size);
      return `${rx.toFixed(1)},${rz.toFixed(1)}`;
    })
    .join(' ');
}

function formatDistanceLabel(meters: number | null, odometerKm: number): string {
  if (meters !== null) {
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.max(10, Math.round(meters))} m`;
  }
  return `${odometerKm.toFixed(1)} km`;
}

/* === CUSTOM AUTOMOTIVE VECTOR SVG ICONS (MATCHING REFERENCE HUD) === */

function HeadlightBeamIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 6c4.2 0 7 2.4 7 6s-2.8 6-7 6c-1.1 0-2-.9-2-2V8c0-1.1.9-2 2-2z" />
      <path d="M3 8.5l4 .7M3 12h4M3 15.5l4-.7" />
    </svg>
  );
}

function WindshieldWiperIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3.5 9.5a13 13 0 0 1 17 0l-3.2 8.2a6.8 6.8 0 0 0-10.6 0L3.5 9.5z" />
      <path d="M12 18l4.5-9.5" />
      <circle cx="12" cy="18" r="1.4" fill="currentColor" />
    </svg>
  );
}

function EngineBlockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M7 8h8l2 2h2.5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H18l-1.5 1.5h-8L7 17H5v-6l2-3z" />
      <path d="M9 5h5M11.5 5v3M2.5 11v5M2.5 13.5H5" />
    </svg>
  );
}

function DiffLockAxleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="3.5" y="4" width="3" height="5.5" rx="1" />
      <rect x="17.5" y="4" width="3" height="5.5" rx="1" />
      <rect x="3.5" y="14.5" width="3" height="5.5" rx="1" />
      <rect x="17.5" y="14.5" width="3" height="5.5" rx="1" />
      <path d="M6.5 6.8h11M6.5 17.2h11M12 6.8v10.4" />
      <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    </svg>
  );
}

function WinchChassisIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="4" y="4.5" width="3" height="5" rx="0.9" />
      <rect x="17" y="4.5" width="3" height="5" rx="0.9" />
      <rect x="4" y="14.5" width="3" height="5" rx="0.9" />
      <rect x="17" y="14.5" width="3" height="5" rx="0.9" />
      <path d="M7 7h10M7 17h10M12 7v10" />
      <path d="M9.5 10.5l5 3M14.5 10.5l-5 3" />
    </svg>
  );
}

function HandbrakeAxleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="12" cy="12" r="6.5" />
      <path d="M10.5 15V9h2.2a1.8 1.8 0 0 1 0 3.6h-2.2" />
      <path d="M4.2 7.5a9.5 9.5 0 0 0 0 9M19.8 7.5a9.5 9.5 0 0 1 0 9" />
    </svg>
  );
}

function HornCenterIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M4 9V6.5A2.5 2.5 0 0 1 6.5 4H9M15 4h2.5A2.5 2.5 0 0 1 20 6.5V9M20 15v2.5a2.5 2.5 0 0 1-2.5 2.5H15M9 20H6.5A2.5 2.5 0 0 1 4 17.5V15" />
      <circle cx="12" cy="12" r="4.2" />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    </svg>
  );
}

function CurrencyCrestIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M12 2.5l3.2 4.8L12 10.5 8.8 7.3 12 2.5zm-7.5 9.8l4.8 1.6L12 17l2.7-3.1 4.8-1.6-2.4 5.7-5.1 2.8-5.1-2.8-2.4-5.7z" />
    </svg>
  );
}

export function GameHUD({ onOpenGarage }: { onOpenGarage?: () => void }) {
  const telemetry = useGameStore((s) => s.telemetry);
  const purchaseOneClickService = useGameStore((s) => s.purchaseOneClickService);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const adjustChaseZoom = useGameStore((s) => s.adjustChaseZoom);
  const drivetrain = useGameStore((s) => s.drivetrain);
  const setDrivetrain = useGameStore((s) => s.setDrivetrain);
  const diffLock = useGameStore((s) => s.diffLock);
  const toggleDiffLock = useGameStore((s) => s.toggleDiffLock);
  const transmissionMode = useGameStore((s) => s.transmissionMode);
  const setTransmissionMode = useGameStore((s) => s.setTransmissionMode);
  const toggleTransmissionMode = useGameStore((s) => s.toggleTransmissionMode);
  const headlightsOn = useGameStore((s) => s.headlightsOn);
  const toggleHeadlights = useGameStore((s) => s.toggleHeadlights);
  const highBeamOn = useGameStore((s) => s.highBeamOn);
  const toggleHighBeam = useGameStore((s) => s.toggleHighBeam);
  const hornActive = useGameStore((s) => s.hornActive);
  const setHornActive = useGameStore((s) => s.setHornActive);
  const isPaused = useGameStore((s) => s.isPaused);
  const togglePaused = useGameStore((s) => s.togglePaused);
  const navigationTargetId = useGameStore((s) => s.navigationTargetId);
  const setNavigationTargetId = useGameStore((s) => s.setNavigationTargetId);
  const toggleEngineIgnition = useGameStore((s) => s.toggleEngineIgnition);
  const wiperMode = useGameStore((s) => s.wiperMode);
  const cycleWiperMode = useGameStore((s) => s.cycleWiperMode);
  const indicators = useGameStore((s) => s.indicators);
  const toggleIndicator = useGameStore((s) => s.toggleIndicator);
  const musicPlaying = useGameStore((s) => s.musicPlaying);
  const musicPanelOpen = useGameStore((s) => s.musicPanelOpen);
  const toggleMusicPanel = useGameStore((s) => s.toggleMusicPanel);
  const triggerRecovery = useGameStore((s) => s.triggerRecovery);
  const serviceZoneHint = useGameStore((s) => s.serviceZoneHint);
  const hudCollapsed = useGameStore((s) => s.hudCollapsed);
  const setHudCollapsed = useGameStore((s) => s.setHudCollapsed);
  const activePanel = useGameStore((s) => s.activePanel);
  const togglePanel = useGameStore((s) => s.togglePanel);
  const openPanel = useGameStore((s) => s.openPanel);
  const odometerKm = useGameStore((s) => s.odometerKm);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const winchReelIn = useGameStore((s) => s.winchReelIn);
  const setWinchReelIn = useGameStore((s) => s.setWinchReelIn);
  const winchPayOut = useGameStore((s) => s.winchPayOut);
  const setWinchPayOut = useGameStore((s) => s.setWinchPayOut);
  const dispatchWinchCommand = useGameStore((s) => s.dispatchWinchCommand);
  const discoveredLandmarks = useGameStore((s) => s.discoveredLandmarks);
  const recentDiscovery = useGameStore((s) => s.recentDiscovery);
  const clearRecentDiscovery = useGameStore((s) => s.clearRecentDiscovery);
  const mobileSettings = useGameStore((s) => s.mobileSettings);
  const touchControlsOverride = useGameStore((s) => s.touchControlsOverride);
  const career = useGameStore((s) => s.career);
  const nearestSignal = useGameStore((s) => s.nearestSignal);
  const recentTrafficFine = useGameStore((s) => s.recentTrafficFine);
  const clearRecentTrafficFine = useGameStore((s) => s.clearRecentTrafficFine);
  const nearbyToll = useGameStore((s) => s.nearbyToll);
  const nearAtmZone = useGameStore((s) => s.nearAtmZone);
  const withdrawAtmDriverAdvance = useGameStore((s) => s.withdrawAtmDriverAdvance);
  const recentMissionNotice = useGameStore((s) => s.recentMissionNotice);
  const clearMissionNotice = useGameStore((s) => s.clearMissionNotice);
  const abandonActiveMission = useGameStore((s) => s.abandonActiveMission);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const economyConfig = useGameStore((s) => s.economyConfig);
  const leftWindowTarget = useGameStore((s) => s.leftWindowTarget);
  const rightWindowTarget = useGameStore((s) => s.rightWindowTarget);
  const toggleLeftWindow = useGameStore((s) => s.toggleLeftWindow);
  const toggleRightWindow = useGameStore((s) => s.toggleRightWindow);
  const openDriverPhone = useGameStore((s) => s.openDriverPhone);
  const closeDriverPhone = useGameStore((s) => s.closeDriverPhone);
  const phoneState = useGameStore((s) => s.phoneState);
  const detectedQrBoard = useGameStore((s) => s.detectedQrBoard);
  const keralaGeoTelemetry = useGameStore((s) => s.keralaGeoTelemetry);
  const activeKeralaRoute = useGameStore((s) => s.activeKeralaRoute);

  // Interactive HUD pedal, steer & handbrake state
  const [activeSteerBtn, setActiveSteerBtn] = useState<'left' | 'right' | null>(null);
  const [gasPressure, setGasPressure] = useState(0);
  const [brakePressure, setBrakePressure] = useState(0);
  const [clutchActive, setClutchActive] = useState(false);
  const [parkBrakeLocked, setParkBrakeLocked] = useState(false);
  const [isTouchViewport, setIsTouchViewport] = useState(false);

  const gasPointerIdRef = useRef<number | null>(null);
  const brakePointerIdRef = useRef<number | null>(null);
  const lastHornTapRef = useRef<number>(0);

  useEffect(() => {
    const check = () => {
      const coarse =
        typeof window !== 'undefined' &&
        (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
      setIsTouchViewport(coarse);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  useEffect(() => {
    if (!recentDiscovery) return;
    const timer = window.setTimeout(() => clearRecentDiscovery(), 4500);
    return () => window.clearTimeout(timer);
  }, [recentDiscovery, clearRecentDiscovery]);

  useEffect(() => {
    if (!recentTrafficFine) return;
    const timer = window.setTimeout(() => clearRecentTrafficFine(), 4800);
    return () => window.clearTimeout(timer);
  }, [recentTrafficFine, clearRecentTrafficFine]);

  useEffect(() => {
    if (!recentMissionNotice) return;
    const timer = window.setTimeout(() => clearMissionNotice(), 4800);
    return () => window.clearTimeout(timer);
  }, [recentMissionNotice, clearMissionNotice]);

  const triggerHaptic = (ms = 10) => {
    if (mobileSettings.vibrationEnabled && typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(ms);
      } catch {
        // ignore unsupported browsers
      }
    }
  };

  const radarSize = 112;
  const radarPaths = useMemo(() => {
    const creekPts: Array<[number, number]> = [];
    for (let x = -210; x <= 210; x += 20) {
      creekPts.push([x, getCreekCenterZ(x)]);
    }
    return {
      asphalt: polylinePoints(ASPHALT_ROAD_PATH, radarSize),
      gravelW: polylinePoints(GRAVEL_TRAIL_WEST, radarSize),
      gravelE: polylinePoints(GRAVEL_TRAIL_EAST, radarSize),
      creek: polylinePoints(creekPts, radarSize),
      nh66: polylinePoints(NH66_HIGHWAY_PATH, radarSize),
      sh17: polylinePoints(SH17_STATE_HIGHWAY_PATH, radarSize),
      marketRoad: polylinePoints(VILLAGE_MARKET_ROAD_PATH, radarSize),
      mudRoad: polylinePoints(PLANTATION_MUD_ROAD_PATH, radarSize),
    };
  }, []);

  const cycleNavigationWaypoint = () => {
    if (!navigationTargetId) {
      setNavigationTargetId(MUD01_LANDMARKS[0]?.id ?? null);
      return;
    }
    const idx = MUD01_LANDMARKS.findIndex((l) => l.id === navigationTargetId);
    if (idx === -1 || idx === MUD01_LANDMARKS.length - 1) {
      setNavigationTargetId(null);
    } else {
      setNavigationTargetId(MUD01_LANDMARKS[idx + 1].id);
    }
  };

  const cycleBeamMode = () => {
    soundEngine.unlock();
    if (!headlightsOn) {
      toggleHeadlights();
    } else if (!highBeamOn) {
      toggleHighBeam();
    } else {
      toggleHeadlights(); // turns both low & high off
    }
  };

  const activeMissionRuntime = career.activeMission;
  const activeMissionDef = activeMissionRuntime
    ? getMissionById(activeMissionRuntime.missionId) ?? null
    : null;
  const activeMissionTarget = activeMissionDef
    ? activeMissionRuntime?.phase === 'to_pickup'
      ? activeMissionDef.pickup
      : activeMissionDef.delivery
    : null;
  const activeMissionDistM = activeMissionTarget
    ? Math.round(
        Math.hypot(
          activeMissionTarget.x - telemetry.position[0],
          activeMissionTarget.z - telemetry.position[2]
        )
      )
    : null;

  const navLandmark = navigationTargetId
    ? MUD01_LANDMARKS.find((l) => l.id === navigationTargetId) ?? null
    : null;
  const navDistanceM =
    activeMissionDistM !== null
      ? activeMissionDistM
      : navLandmark
        ? Math.round(
            Math.hypot(navLandmark.x - telemetry.position[0], navLandmark.z - telemetry.position[2])
          )
        : null;

  if (hudCollapsed) {
    return (
      <div className="fixed top-3 right-3 z-30 flex items-center gap-1.5">
        <button
          type="button"
          onClick={togglePaused}
          aria-label={isPaused ? 'Resume' : 'Pause'}
          className="h-9 px-3 rounded-lg bg-black/75 border border-white/20 text-xs font-medium text-zinc-100 hover:border-orange-400 flex items-center gap-1.5"
        >
          {isPaused ? <Play className="w-3.5 h-3.5 text-orange-400" /> : <Pause className="w-3.5 h-3.5" />}
          <span>{isPaused ? 'Resume' : 'Pause'}</span>
        </button>
        <button
          type="button"
          onClick={() => setHudCollapsed(false)}
          className="h-9 flex items-center gap-1.5 px-3 rounded-lg bg-black/75 border border-white/20 text-xs font-medium text-zinc-100 hover:border-orange-400 transition-colors whitespace-nowrap"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>Show HUD (F2)</span>
        </button>
      </div>
    );
  }

  // Hide left/right arrow buttons ONLY if third-person touch wheel is explicitly active
  const touchActive =
    touchControlsOverride === 'on' || (touchControlsOverride === 'auto' && isTouchViewport);
  const thirdPersonWheelShown =
    touchActive && cameraMode === 'chase' && mobileSettings.steeringMode === 'wheel';

  const surfaceProfile = SURFACE_PROFILES[telemetry.dominantSurface];
  const [vehRx, vehRz] = mapToRadar(telemetry.position[0], telemetry.position[2], radarSize);
  const [mudRx, mudRz] = mapToRadar(56, -48, radarSize);
  const navCoords = navLandmark ? mapToRadar(navLandmark.x, navLandmark.z, radarSize) : null;

  const damageRounded = Math.round(telemetry.damagePct);
  const coolantRounded = Math.round(telemetry.coolantTempC);
  const hasAnyWarning =
    telemetry.warnings.engine ||
    telemetry.warnings.overheat ||
    telemetry.warnings.brake ||
    telemetry.warnings.oil ||
    telemetry.warnings.fuelLeak ||
    telemetry.warnings.tyre ||
    telemetry.warnings.transmission;
  const puncturedCount = telemetry.components.tyres.filter((t) => t.punctured).length;
  const activeVehicleCfg = getVehicleConfigById(activeVehicleId);
  const repairQuote = buildRepairQuote(telemetry.components, activeVehicleCfg.category);
  const missingFuelLiters = Math.max(0, telemetry.fuelCapacityLiters - telemetry.fuelLiters);
  const missingFuelCost =
    missingFuelLiters >= 1
      ? calculateFuelPurchaseCost(missingFuelLiters, telemetry.fuelCapacityLiters, economyConfig)
      : 0;
  const oneClickServiceCost = Math.max(
    economyConfig.quickServiceBaseInr,
    repairQuote.totalCostInr + missingFuelCost
  );
  const isOverDamagedOrImmobilized =
    damageRounded >= 35 ||
    telemetry.engineStatus === 'stalled' ||
    telemetry.engineStatus === 'overheated' ||
    telemetry.engineStatus === 'no_fuel' ||
    telemetry.warnings.overheat ||
    telemetry.warnings.engine ||
    puncturedCount > 0 ||
    telemetry.fuelPct < 10;

  const handleOneClickService = () => {
    soundEngine.unlock();
    triggerHaptic(18);
    setParkBrakeLocked(false);
    inputManager.setTouchHandbrake(false);
    purchaseOneClickService(oneClickServiceCost, true);
  };

  // Determine PRND shifter state from real vehicle telemetry
  const isParked = (telemetry.handbrake || parkBrakeLocked) && telemetry.speedKmh < 1.5 && telemetry.gear === 0;
  const activePrnd: 'P' | 'R' | 'N' | 'D' = isParked
    ? 'P'
    : telemetry.gear === -1 || telemetry.reverse > 0.05
      ? 'R'
      : telemetry.gear === 0
        ? 'N'
        : 'D';

  const prndKnobTopPct =
    activePrnd === 'P' ? 8 : activePrnd === 'R' ? 33 : activePrnd === 'N' ? 58 : 82;

  const driveLabel =
    telemetry.gear > 0
      ? `${transmissionMode === 'manual' ? 'M' : 'D'}${telemetry.gear}`
      : 'D';

  // Handlers for Steering Arrows (works via touch & mouse, synchronized with keyboard)
  const startArrowSteer = (dir: -1 | 1, id: 'left' | 'right') => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    triggerHaptic(8);
    const mag = Math.min(1, 0.92 * mobileSettings.steeringSensitivity);
    inputManager.setTouchSteer(dir * mag, true);
    setActiveSteerBtn(id);
  };

  const endArrowSteer = () => {
    inputManager.releaseTouchSteer();
    setActiveSteerBtn(null);
  };

  // Handlers for Variable-Pressure Brushed Aluminum Pedals
  const computePedalPressure = (el: HTMLElement, clientY: number): number => {
    const rect = el.getBoundingClientRect();
    const ratioFromBottom = 1 - (clientY - rect.top) / Math.max(1, rect.height);
    return Math.max(0.28, Math.min(1, 0.28 + ratioFromBottom * 0.78));
  };

  const handleGasDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    gasPointerIdRef.current = e.pointerId;
    if (parkBrakeLocked) {
      setParkBrakeLocked(false);
      inputManager.setTouchHandbrake(false);
    }
    const p = computePedalPressure(e.currentTarget, e.clientY);
    setGasPressure(p);
    if (telemetry.gear === -1) {
      inputManager.setTouchReverse(p);
      inputManager.setTouchThrottle(0);
    } else {
      inputManager.setTouchThrottle(p);
      inputManager.setTouchReverse(0);
    }
  };

  const handleGasMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (gasPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const p = computePedalPressure(e.currentTarget, e.clientY);
    setGasPressure(p);
    if (telemetry.gear === -1) {
      inputManager.setTouchReverse(p);
      inputManager.setTouchThrottle(0);
    } else {
      inputManager.setTouchThrottle(p);
      inputManager.setTouchReverse(0);
    }
  };

  const handleGasUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (gasPointerIdRef.current !== e.pointerId) return;
    gasPointerIdRef.current = null;
    setGasPressure(0);
    inputManager.setTouchThrottle(0);
    inputManager.setTouchReverse(0);
  };

  const handleBrakeDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    soundEngine.unlock();
    e.currentTarget.setPointerCapture(e.pointerId);
    brakePointerIdRef.current = e.pointerId;
    const p = computePedalPressure(e.currentTarget, e.clientY);
    setBrakePressure(p);
    inputManager.setTouchBrake(p);
  };

  const handleBrakeMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (brakePointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    const p = computePedalPressure(e.currentTarget, e.clientY);
    setBrakePressure(p);
    inputManager.setTouchBrake(p);
  };

  const handleBrakeUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (brakePointerIdRef.current !== e.pointerId) return;
    brakePointerIdRef.current = null;
    setBrakePressure(0);
    inputManager.setTouchBrake(0);
  };

  // Interactive PRND Gate Shift Handler
  const selectPrnd = (slot: 'P' | 'R' | 'N' | 'D') => {
    soundEngine.unlock();
    triggerHaptic(14);
    if (slot === 'P') {
      setParkBrakeLocked(true);
      inputManager.setTouchHandbrake(true);
      setTransmissionMode('manual');
      inputManager.requestDirectGear(0);
    } else if (slot === 'R') {
      setParkBrakeLocked(false);
      inputManager.setTouchHandbrake(false);
      setTransmissionMode('manual');
      inputManager.requestDirectGear(-1);
    } else if (slot === 'N') {
      setParkBrakeLocked(false);
      inputManager.setTouchHandbrake(false);
      setTransmissionMode('manual');
      inputManager.requestDirectGear(0);
    } else {
      setParkBrakeLocked(false);
      inputManager.setTouchHandbrake(false);
      setTransmissionMode('auto');
      if (telemetry.gear <= 0) {
        inputManager.requestDirectGear(1);
      }
    }
  };

  const toggleParkBrake = () => {
    soundEngine.unlock();
    triggerHaptic(14);
    const next = !parkBrakeLocked;
    setParkBrakeLocked(next);
    inputManager.setTouchHandbrake(next);
  };

  // Visual pedal depression combines touch/mouse pressure AND keyboard physics telemetry
  const effectiveGas = Math.max(gasPressure, telemetry.throttle, telemetry.gear === -1 ? telemetry.reverse : 0);
  const effectiveBrake = Math.max(brakePressure, telemetry.brake);
  const leftLit = activeSteerBtn === 'left' || telemetry.steering > 0.14;
  const rightLit = activeSteerBtn === 'right' || telemetry.steering < -0.14;

  const engineRunning =
    telemetry.engineStatus === 'running' ||
    telemetry.engineStatus === 'idle' ||
    telemetry.engineStatus === 'starting';

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none select-none"
      style={{ opacity: mobileSettings.hudOpacity }}
    >
      {/* === TOP-LEFT: SLEEK ROUNDED-SQUARE SATELLITE TACTICAL MINIMAP + DISTANCE PILL === */}
      <div
        className="fixed top-3 left-3 pointer-events-auto flex flex-col items-start gap-1.5"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingLeft: 'env(safe-area-inset-left)',
        }}
      >
        <button
          type="button"
          onClick={() => togglePanel('kerala_map')}
          title="Open Full 14-District Kerala Map & GPS Router (K)"
          aria-label="Open Kerala Map"
          className="relative group rounded-2xl overflow-hidden border-[1.5px] border-white/35 bg-[#101c14] shadow-2xl transition-transform active:scale-95"
          style={{ width: radarSize, height: radarSize }}
        >
          <svg
            width={radarSize}
            height={radarSize}
            viewBox={`0 0 ${radarSize} ${radarSize}`}
            className="block"
          >
            <defs>
              <radialGradient id="satMapBg" cx="50%" cy="50%" r="70%">
                <stop offset="0%" stopColor="#263826" />
                <stop offset="65%" stopColor="#19281d" />
                <stop offset="100%" stopColor="#0f1912" />
              </radialGradient>
            </defs>
            <rect width={radarSize} height={radarSize} fill="url(#satMapBg)" />

            {/* Subtle terrain contour rings */}
            <circle cx={radarSize * 0.52} cy={radarSize * 0.48} r={24} fill="none" stroke="rgba(163,230,53,0.08)" strokeWidth={1} />
            <circle cx={radarSize * 0.52} cy={radarSize * 0.48} r={44} fill="none" stroke="rgba(163,230,53,0.07)" strokeWidth={1} />

            {/* Laterite mud pit patch */}
            <ellipse cx={mudRx} cy={mudRz} rx={9} ry={7} fill="rgba(130, 74, 34, 0.65)" />

            {/* River Creek */}
            <polyline
              points={radarPaths.creek}
              fill="none"
              stroke="#246e85"
              strokeWidth={4}
              strokeLinecap="round"
            />
            {/* Off-road gravel/mud trails */}
            <polyline
              points={radarPaths.gravelW}
              fill="none"
              stroke="#9a6343"
              strokeWidth={2}
            />
            <polyline
              points={radarPaths.gravelE}
              fill="none"
              stroke="#9a6343"
              strokeWidth={2}
            />
            {/* Plantation Mud Road */}
            <polyline
              points={radarPaths.mudRoad}
              fill="none"
              stroke="#7c4724"
              strokeWidth={2.4}
              strokeLinecap="round"
            />
            {/* Village Market Road */}
            <polyline
              points={radarPaths.marketRoad}
              fill="none"
              stroke="#9ca3af"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            {/* Main Valley Road & SH-17 */}
            <polyline
              points={radarPaths.asphalt}
              fill="none"
              stroke="#a8b4c0"
              strokeWidth={2.8}
              strokeLinecap="round"
            />
            <polyline
              points={radarPaths.sh17}
              fill="none"
              stroke="#cbd5e1"
              strokeWidth={3.0}
              strokeLinecap="round"
            />
            {/* NH-66 4-Lane National Highway */}
            <polyline
              points={radarPaths.nh66}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth={4.2}
              strokeLinecap="round"
            />
            <polyline
              points={radarPaths.nh66}
              fill="none"
              stroke="#f59e0b"
              strokeWidth={0.9}
              strokeDasharray="3 2"
            />

            {/* NH-66 Toll Plazas */}
            {TOLL_PLAZAS.map((plaza) => {
              const [tx, tz] = mapToRadar(plaza.x, plaza.z, radarSize);
              return (
                <rect
                  key={plaza.id}
                  x={tx - 2.5}
                  y={tz - 3.5}
                  width={5}
                  height={7}
                  rx={1}
                  fill="#f59e0b"
                  stroke="#090d12"
                  strokeWidth={0.8}
                />
              );
            })}

            {/* Traffic Signals */}
            {TRAFFIC_SIGNALS.map((sig) => {
              const [sx, sz] = mapToRadar(sig.x, sig.z, radarSize);
              return (
                <circle
                  key={sig.id}
                  cx={sx}
                  cy={sz}
                  r={1.9}
                  fill="#ef4444"
                  stroke="#090d12"
                  strokeWidth={0.6}
                />
              );
            })}

            {/* Kerala Grameen ATM */}
            {(() => {
              const [ax, az] = mapToRadar(ATM_LOCATION.x, ATM_LOCATION.z, radarSize);
              return (
                <rect
                  x={ax - 2}
                  y={az - 2}
                  width={4}
                  height={4}
                  rx={0.8}
                  fill="#38bdf8"
                  stroke="#090d12"
                  strokeWidth={0.7}
                />
              );
            })()}

            {/* Active Mission Route & Objective Pin */}
            {activeMissionDef && activeMissionTarget && (
              <>
                <polyline
                  points={polylinePoints(activeMissionDef.routeWaypoints, radarSize)}
                  fill="none"
                  stroke="#22c55e"
                  strokeWidth={2.2}
                  strokeDasharray="3 2"
                />
                {(() => {
                  const [mx, mz] = mapToRadar(
                    activeMissionTarget.x,
                    activeMissionTarget.z,
                    radarSize
                  );
                  return (
                    <>
                      <line
                        x1={vehRx}
                        y1={vehRz}
                        x2={mx}
                        y2={mz}
                        stroke="#fbbf24"
                        strokeWidth={1.6}
                      />
                      <circle
                        cx={mx}
                        cy={mz}
                        r={3.8}
                        fill={activeMissionRuntime?.phase === 'to_pickup' ? '#38bdf8' : '#22c55e'}
                        stroke="#ffffff"
                        strokeWidth={1}
                      />
                    </>
                  );
                })()}
              </>
            )}

            {/* Active Navigation Trail Line (Amber-Red route like reference image!) */}
            {!activeMissionTarget && navCoords && (
              <>
                <line
                  x1={vehRx}
                  y1={vehRz}
                  x2={navCoords[0]}
                  y2={navCoords[1]}
                  stroke="#ef4444"
                  strokeWidth={3.2}
                  strokeLinecap="round"
                />
                <line
                  x1={vehRx}
                  y1={vehRz}
                  x2={navCoords[0]}
                  y2={navCoords[1]}
                  stroke="#fbbf24"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
                <circle cx={navCoords[0]} cy={navCoords[1]} r={3.5} fill="#ef4444" stroke="#ffffff" strokeWidth={1} />
              </>
            )}

            {/* Landmarks */}
            {MUD01_LANDMARKS.map((lm) => {
              const [lx, lz] = mapToRadar(lm.x, lm.z, radarSize);
              const found = discoveredLandmarks.includes(lm.id);
              return (
                <circle
                  key={lm.id}
                  cx={lx}
                  cy={lz}
                  r={found ? 2 : 1.6}
                  fill={found ? '#84cc16' : '#94a3b8'}
                  opacity={0.75}
                />
              );
            })}

            {/* Directional Yellow Player Arrow */}
            <g transform={`translate(${vehRx}, ${vehRz}) rotate(${telemetry.headingDeg})`}>
              <polygon
                points="0,-7 5,5.5 0,2.5 -5,5.5"
                fill="#facc15"
                stroke="#090d12"
                strokeWidth={1}
              />
            </g>
          </svg>

          {/* Bottom-center route distance badge tucked cleanly onto minimap edge */}
          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-md bg-black/82 border border-white/20 flex items-center gap-1 whitespace-nowrap">
            <MapPin className="w-2.5 h-2.5 text-lime-400 shrink-0" />
            <span className="font-mono text-[10px] font-bold text-white tabular-nums">
              {formatDistanceLabel(navDistanceM, odometerKm)}
            </span>
          </div>
        </button>

        {/* Active Cargo Mission Objective Card */}
        {activeMissionDef && activeMissionRuntime && activeMissionTarget && (
          <div className="w-[178px] rounded-xl bg-black/82 border border-orange-400/50 px-2.5 py-2 text-[10px] shadow-xl space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono font-bold uppercase text-orange-400 truncate">
                {activeMissionRuntime.phase === 'to_pickup' ? 'PICKUP CARGO' : 'DELIVER CARGO'}
              </span>
              <span className="font-mono text-zinc-300 tabular-nums shrink-0">
                {Math.max(0, Math.round(activeMissionDef.timeLimitSec - activeMissionRuntime.elapsedSec))}s
              </span>
            </div>
            <p className="font-display text-xs font-bold text-white leading-tight truncate">
              {activeMissionDef.title}
            </p>
            <p className="text-[10px] text-zinc-300 truncate">
              → {activeMissionTarget.name} ({activeMissionDistM}m)
            </p>
            <div className="flex items-center justify-between text-[9px] font-mono text-zinc-300 pt-0.5 border-t border-white/10">
              <span>Cargo: {activeMissionRuntime.cargoConditionPct}%</span>
              <span className={activeMissionRuntime.mudTraversedMeters >= 4 ? 'text-emerald-400' : 'text-amber-300'}>
                Mud: {Math.round(activeMissionRuntime.mudTraversedMeters)}m
              </span>
            </div>
            <div className="flex items-center justify-between gap-1 pt-0.5">
              <button
                type="button"
                onClick={() => openPanel('missions')}
                className="text-[9px] font-mono text-sky-300 hover:text-sky-200 underline"
              >
                Details
              </button>
              <button
                type="button"
                onClick={abandonActiveMission}
                className="text-[9px] font-mono text-red-400 hover:text-red-300"
              >
                Abandon
              </button>
            </div>
          </div>
        )}

        {/* Phase 16: Compact Live Kerala District, Road, Altitude & GPS Route Chip */}
        <button
          type="button"
          onClick={() => togglePanel('kerala_map')}
          title="Open Full 14-District Kerala Open World Map (K)"
          className="text-left max-w-[196px] px-2.5 py-1.5 rounded-lg bg-black/82 hover:bg-black/92 border border-white/18 hover:border-orange-400/60 text-[10px] font-mono text-zinc-200 transition-colors space-y-0.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#facc15] font-bold uppercase truncate">
              {keralaGeoTelemetry.districtName}
            </span>
            <span className="text-sky-300 tabular-nums shrink-0">
              {keralaGeoTelemetry.elevationAslM}m ASL
            </span>
          </div>
          <div className="text-[9.5px] text-zinc-300 truncate">
            {keralaGeoTelemetry.roadLabel}
          </div>
          {activeKeralaRoute && activeKeralaRoute.ok && (
            <div className="text-[9px] text-emerald-300 truncate pt-0.5 border-t border-white/10">
              GPS: {activeKeralaRoute.totalDistanceKm.toFixed(1)} km ·{' '}
              {activeKeralaRoute.districtsCrossed[activeKeralaRoute.districtsCrossed.length - 1]}
            </div>
          )}
        </button>

        {/* Compact Live Fuel Economy & Range Chip */}
        <div className="px-2.5 py-1 rounded-lg bg-black/78 border border-white/15 text-[10px] font-mono text-zinc-200 tabular-nums flex items-center gap-2">
          <Fuel className={`w-3 h-3 shrink-0 ${telemetry.fuelPct < 18 ? 'text-red-400' : 'text-amber-400'}`} />
          <span>{telemetry.fuelLiters.toFixed(0)}L</span>
          <span className="text-zinc-500">·</span>
          <span className="text-emerald-300">
            {telemetry.kmPerLiter > 0.1 ? `${telemetry.kmPerLiter.toFixed(1)} km/L` : `${telemetry.fuelBurnLph.toFixed(1)} L/h`}
          </span>
          <span className="text-zinc-500">·</span>
          <span className="text-zinc-300">~{Math.round(telemetry.estimatedRangeKm)}km</span>
        </div>

        {/* Contextual Terrain / Mud / Water depth alert ONLY when relevant */}
        {(telemetry.mudSinkage > 0.22 || telemetry.waterDepthM > 0.08) && (
          <div className="px-2.5 py-1 rounded-lg bg-black/80 border border-white/15 text-[10px] font-mono text-zinc-200 tabular-nums flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: surfaceProfile.colorHex }}
            />
            {telemetry.mudSinkage > 0.22 ? (
              <span className="text-orange-400 font-semibold">
                MUD {Math.round(telemetry.mudSinkage * 100)}%{drivetrain !== '4L' ? ' · USE 4L' : ''}
              </span>
            ) : (
              <span className="text-sky-300 font-semibold">
                WATER {telemetry.waterDepthM.toFixed(2)}m
              </span>
            )}
          </div>
        )}
      </div>

      {/* === TOP-CENTER: UNIFIED DARK GLASS AUTOMOTIVE ICON TOOLBAR (MATCHING REFERENCE) === */}
      <div
        className="fixed top-3 left-1/2 -translate-x-1/2 pointer-events-auto flex items-center gap-1 bg-black/78 border border-white/18 rounded-xl px-1.5 py-1 shadow-2xl max-w-[calc(100vw-16.5rem)] overflow-x-auto"
        style={{ marginTop: 'env(safe-area-inset-top)' }}
      >
        {/* 1. Pause / Resume */}
        <button
          type="button"
          onClick={togglePaused}
          title={isPaused ? 'Resume (Esc)' : 'Pause (Esc)'}
          aria-label={isPaused ? 'Resume' : 'Pause'}
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            isPaused
              ? 'bg-orange-500 text-zinc-950'
              : 'text-white hover:bg-white/12'
          }`}
        >
          {isPaused ? <Play className="w-4.5 h-4.5 fill-current" /> : <Pause className="w-4.5 h-4.5 fill-current" />}
        </button>

        {/* 2. Navigation Pin (Green when active) */}
        <button
          type="button"
          onClick={cycleNavigationWaypoint}
          title={navLandmark ? `Navigating: ${navLandmark.name} (Click to cycle)` : 'Set Navigation Waypoint'}
          aria-label="Navigation Waypoint"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            navLandmark
              ? 'text-lime-400 bg-lime-500/15 hover:bg-lime-500/25'
              : 'text-zinc-300 hover:bg-white/12'
          }`}
        >
          <MapPin className="w-4.5 h-4.5" />
        </button>

        {/* 3. Camera Switch (Cockpit / 3rd-Person) */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            cycleCameraMode();
          }}
          title="Switch Camera: Cockpit / Third-Person (C)"
          aria-label="Switch Camera"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            cameraMode === 'chase'
              ? 'text-sky-300 bg-sky-500/18'
              : 'text-white hover:bg-white/12'
          }`}
        >
          <Camera className="w-4.5 h-4.5" />
        </button>

        {/* Optional Third-Person Zoom buttons */}
        {cameraMode === 'chase' && (
          <>
            <button
              type="button"
              onClick={() => adjustChaseZoom(-1.1)}
              title="Zoom In"
              aria-label="Zoom In"
              className="hidden sm:flex w-8 h-9 rounded-lg items-center justify-center text-zinc-300 hover:text-white hover:bg-white/12 shrink-0"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => adjustChaseZoom(1.1)}
              title="Zoom Out"
              aria-label="Zoom Out"
              className="hidden sm:flex w-8 h-9 rounded-lg items-center justify-center text-zinc-300 hover:text-white hover:bg-white/12 shrink-0"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
          </>
        )}

        {/* 4. Headlights / High Beam (Off -> Low -> High) */}
        <button
          type="button"
          onClick={cycleBeamMode}
          title={highBeamOn ? 'High Beam ON (Click to turn off)' : headlightsOn ? 'Low Beam ON (Click for High Beam)' : 'Headlights OFF (L)'}
          aria-label="Headlights"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            highBeamOn
              ? 'text-sky-300 bg-sky-500/22'
              : headlightsOn
                ? 'text-white bg-white/15'
                : 'text-zinc-300 hover:bg-white/12'
          }`}
        >
          <HeadlightBeamIcon className="w-5 h-5" />
        </button>

        {/* 5. Hazard Lights (Red Triangle) */}
        <button
          type="button"
          onClick={() => toggleIndicator('hazard')}
          title="Hazard Lights (B)"
          aria-label="Hazard Lights"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            indicators === 'hazard'
              ? 'text-red-400 bg-red-500/22'
              : 'text-red-500/90 hover:bg-white/12'
          }`}
        >
          <AlertTriangle className="w-4.5 h-4.5" />
        </button>

        {/* 6. Windshield Wipers (Amber when active) */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            cycleWiperMode();
          }}
          title={`Windshield Wipers (V) · Mode ${wiperMode}`}
          aria-label="Windshield Wipers"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            wiperMode > 0
              ? 'text-amber-400 bg-amber-500/20'
              : 'text-amber-300/80 hover:bg-white/12'
          }`}
        >
          <WindshieldWiperIcon className="w-5 h-5" />
        </button>

        {/* 7. Engine Start / Stop */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            toggleEngineIgnition();
          }}
          title={`Engine Ignition (I) · ${telemetry.engineStatus.toUpperCase()}`}
          aria-label="Engine Start Stop"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            telemetry.warnings.overheat || telemetry.engineStatus === 'stalled'
              ? 'text-red-400 bg-red-500/22'
              : engineRunning
                ? 'text-white hover:bg-white/12'
                : 'text-zinc-500 hover:bg-white/12'
          }`}
        >
          <EngineBlockIcon className="w-5 h-5" />
        </button>

        {/* 8. Weather & Time */}
        <button
          type="button"
          onClick={() => togglePanel('environment')}
          title="Weather & Time of Day"
          aria-label="Weather and Time"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            activePanel === 'environment'
              ? 'bg-orange-500 text-zinc-950'
              : 'text-zinc-200 hover:bg-white/12'
          }`}
        >
          <CloudRain className="w-4.5 h-4.5" />
        </button>

        {/* 9. Cabin Radio */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            toggleMusicPanel();
          }}
          title="Cabin Radio & Music (M)"
          aria-label="Cabin Radio"
          className={`hidden md:flex w-9 h-9 rounded-lg items-center justify-center transition-colors shrink-0 ${
            musicPanelOpen
              ? 'bg-orange-500 text-zinc-950'
              : musicPlaying
                ? 'text-orange-400 bg-orange-500/18'
                : 'text-zinc-200 hover:bg-white/12'
          }`}
        >
          <Music className="w-4 h-4" />
        </button>

        {/* 10. Damage & Vehicle Systems */}
        <button
          type="button"
          onClick={() => togglePanel('diagnostics')}
          title="Vehicle Systems, Damage & Tyre Pressure (P)"
          aria-label="Vehicle Systems and Damage"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            activePanel === 'diagnostics'
              ? 'bg-orange-500 text-zinc-950'
              : hasAnyWarning
                ? 'text-red-400 bg-red-500/20'
                : 'text-zinc-200 hover:bg-white/12'
          }`}
        >
          <Wrench className="w-4.5 h-4.5" />
        </button>

        {/* 11. Cargo Contracts & Missions */}
        <button
          type="button"
          onClick={() => togglePanel('missions')}
          title="Cargo Contracts & Missions"
          aria-label="Cargo Contracts"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            activePanel === 'missions'
              ? 'bg-orange-500 text-zinc-950'
              : activeMissionRuntime
                ? 'text-emerald-300 bg-emerald-500/20'
                : 'text-zinc-200 hover:bg-white/12'
          }`}
        >
          <Briefcase className="w-4.5 h-4.5" />
        </button>

        {/* 12. Out-of-Game Garage & Dealership */}
        <button
          type="button"
          onClick={() => {
            if (onOpenGarage) {
              window.dispatchEvent(new Event('mudlands:flush-save'));
              onOpenGarage();
            } else {
              togglePanel('garage');
            }
          }}
          title="Exit to Out-of-Game Garage, Fleet & Shop (7 Vehicles)"
          aria-label="Out-of-Game Garage"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            activePanel === 'garage'
              ? 'bg-orange-500 text-zinc-950'
              : 'text-zinc-200 hover:bg-white/12'
          }`}
        >
          <Truck className="w-4.5 h-4.5" />
        </button>

        {/* 13a. Left Door Window Roll Up/Down */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            toggleLeftWindow();
          }}
          title={leftWindowTarget > 0.5 ? 'Close Left Window ([)' : 'Open Left Window ([)'}
          aria-label="Toggle Left Door Window"
          className={`w-9 h-9 rounded-lg flex flex-col items-center justify-center text-[9px] font-mono font-bold transition-colors shrink-0 ${
            leftWindowTarget > 0.5
              ? 'bg-sky-500/28 text-sky-300 border border-sky-400/50'
              : 'text-zinc-300 hover:bg-white/12'
          }`}
        >
          <span>W·L</span>
          <span className="text-[7px] leading-none opacity-80">{leftWindowTarget > 0.5 ? 'OPEN' : 'SHUT'}</span>
        </button>

        {/* 13b. Right Driver Window Roll Up/Down (Required for Toll QR Scan) */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            toggleRightWindow();
          }}
          title={rightWindowTarget > 0.5 ? 'Close Right Driver Window (])' : 'Open Right Driver Window (])'}
          aria-label="Toggle Right Driver Window"
          className={`w-9 h-9 rounded-lg flex flex-col items-center justify-center text-[9px] font-mono font-bold transition-colors shrink-0 ${
            rightWindowTarget > 0.5
              ? 'bg-sky-500/28 text-sky-300 border border-sky-400/50'
              : nearbyToll && !nearbyToll.barrierOpen
                ? 'bg-amber-500/22 text-amber-300 border border-amber-400/50'
                : 'text-zinc-300 hover:bg-white/12'
          }`}
        >
          <span>W·R</span>
          <span className="text-[7px] leading-none opacity-80">{rightWindowTarget > 0.5 ? 'OPEN' : 'SHUT'}</span>
        </button>

        {/* 13c. Physical 3D Driver Smartphone (MudPay QR Scanner & Wallet) */}
        <button
          type="button"
          onClick={() => {
            soundEngine.unlock();
            if (activePanel === 'phone' || phoneState === 'active') {
              closeDriverPhone();
            } else {
              openDriverPhone(nearbyToll && !nearbyToll.barrierOpen ? 'qr_scanner' : 'home');
            }
          }}
          title="Driver 3D Smartphone · Toll QR Scanner & Wallet (;)"
          aria-label="Driver Smartphone"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            activePanel === 'phone' || phoneState === 'active'
              ? 'bg-emerald-500 text-zinc-950'
              : (nearbyToll && !nearbyToll.barrierOpen) || nearAtmZone
                ? 'bg-amber-500 text-zinc-950'
                : 'text-emerald-300 hover:bg-white/12'
          }`}
        >
          <Smartphone className="w-4.5 h-4.5" />
        </button>

        {/* 14. Settings */}
        <button
          type="button"
          onClick={() => togglePanel('settings')}
          title="Game, Display & Control Settings"
          aria-label="Settings"
          className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
            activePanel === 'settings'
              ? 'bg-orange-500 text-zinc-950'
              : 'text-white hover:bg-white/12'
          }`}
        >
          <Settings className="w-4.5 h-4.5" />
        </button>
      </div>

      {/* === TOP-RIGHT: CURRENCY BALANCE + OUT-OF-GAME GARAGE SHOP CART + HIDE HUD === */}
      <div
        className="fixed top-3 right-3 pointer-events-auto flex items-center gap-1.5"
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
      >
        <div className="h-11 px-3 rounded-xl bg-black/78 border border-white/18 shadow-2xl flex items-center gap-2.5">
          <CurrencyCrestIcon className="w-4.5 h-4.5 text-zinc-100 shrink-0" />
          <span className="font-display text-sm sm:text-base font-bold tracking-wide text-white tabular-nums whitespace-nowrap">
            {Math.round(moneyInr).toLocaleString('en-IN')}
          </span>
          <button
            type="button"
            onClick={() => {
              if (onOpenGarage) {
                window.dispatchEvent(new Event('mudlands:flush-save'));
                onOpenGarage();
              } else {
                togglePanel('shop');
              }
            }}
            title="Out-of-Game Garage & Shop (Buy Vehicles & Remaining Items)"
            aria-label="Open Out-of-Game Shop"
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
              activePanel === 'shop'
                ? 'bg-orange-500 text-zinc-950'
                : 'text-white hover:bg-white/15'
            }`}
          >
            <ShoppingCart className="w-4.5 h-4.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setHudCollapsed(true)}
          title="Hide HUD (F2)"
          aria-label="Hide HUD"
          className="hidden sm:flex h-11 w-9 rounded-xl bg-black/75 border border-white/15 text-zinc-300 hover:text-white hover:border-white/30 items-center justify-center transition-colors"
        >
          <EyeOff className="w-4 h-4" />
        </button>
      </div>

      {/* === CONTEXTUAL TOP-CENTER ALERTS (ROLLOVER / OVER-DAMAGE 1-CLICK SERVICE / FINE / TOLL / ATM / SERVICE / SIGNAL / NOTICE / DISCOVERY) === */}
      {telemetry.isFlipped ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-auto">
          <div className="bg-[#181210]/95 border border-orange-500 rounded-xl px-4 py-2 flex items-center gap-3 shadow-xl">
            <AlertTriangle className="w-4 h-4 text-orange-400 shrink-0" />
            <div className="text-xs">
              <p className="font-display font-bold tracking-wider text-orange-400">VEHICLE ROLLOVER</p>
              <p className="text-[11px] text-zinc-300">Press R or tap Recover</p>
            </div>
            <button
              type="button"
              onClick={triggerRecovery}
              className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider whitespace-nowrap flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Recover</span>
            </button>
          </div>
        </div>
      ) : isOverDamagedOrImmobilized ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-auto">
          <div className="bg-[#1c0f12]/96 border border-red-500/85 rounded-xl px-4 py-2 flex items-center gap-3 shadow-2xl">
            <AlertTriangle className="w-4.5 h-4.5 text-red-400 shrink-0" />
            <div className="text-xs">
              <p className="font-display font-bold tracking-wider text-red-300 uppercase">
                {telemetry.engineStatus === 'no_fuel' || telemetry.fuelPct < 10
                  ? `OUT OF DIESEL (${telemetry.fuelLiters.toFixed(0)}L)`
                  : telemetry.engineStatus === 'overheated' || telemetry.warnings.overheat
                    ? `ENGINE OVERHEATED (${coolantRounded}°C)`
                    : telemetry.engineStatus === 'stalled'
                      ? `ENGINE DISABLED · ${damageRounded}% WEAR`
                      : puncturedCount > 0
                        ? `${puncturedCount} PUNCTURED TYRE · ${damageRounded}% WEAR`
                        : `HEAVY VEHICLE DAMAGE (${damageRounded}%)`}
              </p>
              <p className="text-[11px] text-zinc-300">
                One-click instant repair, tyres & diesel top-up using wallet money
              </p>
            </div>
            <button
              type="button"
              onClick={handleOneClickService}
              className="px-3.5 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider whitespace-nowrap flex items-center gap-1.5 shadow-lg transition-colors"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                {moneyInr >= oneClickServiceCost
                  ? `1-Click Service · ₹${oneClickServiceCost.toLocaleString('en-IN')}`
                  : `1-Click Service · ₹${Math.round(moneyInr).toLocaleString('en-IN')}`}
              </span>
            </button>
          </div>
        </div>
      ) : recentTrafficFine ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="bg-[#230e11]/95 border border-red-500 rounded-xl px-4 py-2 flex items-center gap-3 shadow-xl">
            <AlertTriangle className="w-4.5 h-4.5 text-red-400 shrink-0" />
            <div>
              <p className="font-display text-xs font-bold tracking-wider text-red-300">
                RED LIGHT VIOLATION · FINE -₹{recentTrafficFine.amountInr}
              </p>
              <p className="text-[11px] text-zinc-200">{recentTrafficFine.intersectionName}</p>
            </div>
          </div>
        </div>
      ) : nearbyToll ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-auto">
          <div
            className={`rounded-xl px-4 py-2 flex items-center gap-3 shadow-xl border ${
              nearbyToll.barrierOpen
                ? 'bg-[#0e1f18]/92 border-emerald-400/70'
                : 'bg-[#17130d]/95 border-amber-400/80'
            }`}
          >
            <Smartphone
              className={`w-4.5 h-4.5 shrink-0 ${
                nearbyToll.barrierOpen ? 'text-emerald-400' : 'text-amber-400'
              }`}
            />
            <div>
              <p className="font-display text-xs font-bold tracking-wider text-white">
                {nearbyToll.plazaName}
              </p>
              <p className="text-[11px] text-zinc-300">
                {nearbyToll.barrierOpen
                  ? 'Toll Paid · Barrier Open — Proceed'
                  : detectedQrBoard
                    ? `Toll ₹${nearbyToll.feeInr} · ${rightWindowTarget > 0.5 ? 'Window Open' : 'Press ] to Open Window'} · Scan Booth QR`
                    : `Toll Fee ₹${nearbyToll.feeInr} · ${Math.round(nearbyToll.distanceM)}m ahead · Stop at Booth QR`}
              </p>
            </div>
            {!nearbyToll.barrierOpen && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  openDriverPhone('qr_scanner');
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display text-xs font-bold whitespace-nowrap"
              >
                Scan Toll QR
              </button>
            )}
          </div>
        </div>
      ) : nearAtmZone ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-auto">
          <div className="bg-[#0e1a26]/94 border border-sky-400/75 rounded-xl px-4 py-2 flex items-center gap-3 shadow-xl">
            <Landmark className="w-4.5 h-4.5 text-sky-400 shrink-0" />
            <div>
              <p className="font-display text-xs font-bold tracking-wider text-white">
                KERALA GRAMEEN ATM
              </p>
              <p className="text-[11px] text-zinc-300">
                Driver Advance +₹1,500 available
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                withdrawAtmDriverAdvance();
              }}
              className="px-3 py-1.5 rounded-lg bg-sky-400 hover:bg-sky-300 text-zinc-950 font-display text-xs font-bold whitespace-nowrap"
            >
              Withdraw ₹1,500
            </button>
          </div>
        </div>
      ) : serviceZoneHint !== 'none' ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-auto">
          <div className="bg-black/88 border border-orange-500/70 rounded-xl px-4 py-2 flex items-center gap-3 shadow-xl">
            {serviceZoneHint === 'fuel' ? (
              <Fuel className="w-4 h-4 text-orange-400 shrink-0" />
            ) : (
              <Wrench className="w-4 h-4 text-orange-400 shrink-0" />
            )}
            <div>
              <p className="font-display text-xs font-bold tracking-wider text-white">
                {serviceZoneHint === 'fuel' ? 'MALABAR FUELS' : 'GHATS 4x4 GARAGE'}
              </p>
              <p className="text-[11px] text-zinc-300">
                {serviceZoneHint === 'fuel'
                  ? `Fuel ${telemetry.fuelLiters.toFixed(0)}/${telemetry.fuelCapacityLiters}L`
                  : `Wear ${damageRounded}%`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                openPanel('service');
              }}
              className="px-3 py-1.5 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold whitespace-nowrap"
            >
              {serviceZoneHint === 'fuel' ? 'Refuel' : 'Repair'}
            </button>
          </div>
        </div>
      ) : nearestSignal && nearestSignal.distanceM <= 45 ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="bg-black/88 border border-white/20 rounded-xl px-3.5 py-1.5 flex items-center gap-2.5 shadow-xl">
            <span
              className={`w-3 h-3 rounded-full shrink-0 ${
                nearestSignal.light === 'red'
                  ? 'bg-red-500 shadow-[0_0_8px_#ef4444]'
                  : nearestSignal.light === 'yellow'
                    ? 'bg-amber-400 shadow-[0_0_8px_#f59e0b]'
                    : 'bg-emerald-400 shadow-[0_0_8px_#22c55e]'
              }`}
            />
            <span className="font-display text-xs font-bold text-white uppercase">
              {nearestSignal.light === 'red'
                ? 'STOP · RED SIGNAL'
                : nearestSignal.light === 'yellow'
                  ? 'CAUTION · YELLOW'
                  : 'GREEN SIGNAL'}
            </span>
            <span className="font-mono text-[11px] text-zinc-300 tabular-nums">
              {Math.ceil(nearestSignal.remainingSec)}s · {nearestSignal.intersectionName}
            </span>
          </div>
        </div>
      ) : telemetry.warnings.overheat || puncturedCount > 0 || telemetry.warnings.fuelLeak ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-auto">
          <div className="bg-[#1a1012]/92 border border-red-500/75 rounded-xl px-3.5 py-1.5 flex items-center gap-2 shadow-xl text-xs">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span className="font-display font-bold text-red-300">
              {telemetry.warnings.overheat
                ? `OVERHEAT ${coolantRounded}°C`
                : puncturedCount > 0
                  ? `${puncturedCount} TYRE PUNCTURED`
                  : 'FUEL LEAK'}
            </span>
          </div>
        </div>
      ) : recentMissionNotice ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-none">
          <div
            className={`rounded-xl px-4 py-2 text-center shadow-xl border ${
              recentMissionNotice.tone === 'success'
                ? 'bg-[#0e1f18]/92 border-emerald-400/70'
                : recentMissionNotice.tone === 'warn'
                  ? 'bg-[#22140e]/92 border-amber-400/70'
                  : 'bg-black/88 border-orange-400/60'
            }`}
          >
            <p className="font-display text-xs font-bold tracking-wider text-white">
              {recentMissionNotice.title}
            </p>
            <p className="text-[11px] text-zinc-300">{recentMissionNotice.detail}</p>
          </div>
        </div>
      ) : recentDiscovery ? (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-none">
          <div className="bg-black/85 border border-orange-500/60 rounded-xl px-4 py-2 text-center shadow-xl">
            <p className="text-[10px] font-display font-semibold tracking-[0.18em] text-orange-400">
              DISCOVERED · +₹1,500
            </p>
            <p className="font-display text-sm font-bold text-white">{recentDiscovery.name}</p>
          </div>
        </div>
      ) : null}

      {/* === RIGHT UPPER-MID: CIRCULAR 2WD / 4H / 4L / DIFF LOCK / WINCH / HANDBRAKE === */}
      <div
        className="fixed right-3 top-[22%] pointer-events-auto flex flex-col items-end gap-2"
        style={{ paddingRight: 'env(safe-area-inset-right)' }}
      >
        {/* Row 1: 2WD · 4H · 4L · Diff Lock */}
        <div className="flex items-center gap-1.5">
          {DRIVETRAIN_MODES.map((mode) => {
            const active = drivetrain === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  triggerHaptic(10);
                  setDrivetrain(mode);
                }}
                className={`w-11 h-11 rounded-full border font-display text-xs font-bold tracking-wide transition-colors flex items-center justify-center ${
                  active
                    ? 'bg-orange-500/85 border-orange-300 text-zinc-950 shadow-lg'
                    : 'bg-black/62 border-white/25 text-white hover:bg-black/80 hover:border-white/45'
                }`}
              >
                {mode}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              triggerHaptic(12);
              toggleDiffLock();
            }}
            title="Differential Lock (E)"
            aria-label="Differential Lock"
            className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
              diffLock
                ? 'bg-orange-500/85 border-orange-300 text-zinc-950 shadow-lg'
                : 'bg-black/62 border-white/25 text-white hover:bg-black/80 hover:border-white/45'
            }`}
          >
            <DiffLockAxleIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Row 2 (far right): Winch Attach/Reel */}
        <div className="flex items-center gap-1.5">
          {telemetry.winch.attached && (
            <div className="flex items-center gap-1 bg-black/78 border border-sky-400/50 rounded-full px-2 py-1">
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  setWinchReelIn(true);
                }}
                onPointerUp={() => setWinchReelIn(false)}
                onPointerLeave={() => setWinchReelIn(false)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-display font-bold ${
                  winchReelIn ? 'bg-orange-500 text-zinc-950' : 'text-sky-200 hover:bg-white/10'
                }`}
              >
                REEL
              </button>
              <button
                type="button"
                onPointerDown={() => {
                  soundEngine.unlock();
                  setWinchPayOut(true);
                }}
                onPointerUp={() => setWinchPayOut(false)}
                onPointerLeave={() => setWinchPayOut(false)}
                className={`px-2 py-0.5 rounded-full text-[10px] font-display font-bold ${
                  winchPayOut ? 'bg-sky-400 text-zinc-950' : 'text-zinc-300 hover:bg-white/10'
                }`}
              >
                SLACK
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              triggerHaptic(12);
              dispatchWinchCommand('toggle_attach');
            }}
            title={
              telemetry.winch.attached
                ? `Detach Winch (${telemetry.winch.currentDistM.toFixed(1)}m) (Y)`
                : telemetry.winch.nearestAnchorLabel
                  ? `Attach Winch to ${telemetry.winch.nearestAnchorLabel} (Y)`
                  : 'Winch (Drive within 28m of tree/rock/pole) (Y)'
            }
            aria-label="Winch Control"
            className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
              telemetry.winch.attached
                ? 'bg-sky-500/85 border-sky-200 text-zinc-950 shadow-lg'
                : telemetry.winch.nearestAnchorLabel
                  ? 'bg-black/68 border-orange-400/75 text-orange-300 hover:bg-black/85'
                  : 'bg-black/62 border-white/25 text-white hover:bg-black/80 hover:border-white/45'
            }`}
          >
            <WinchChassisIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Row 3 (far right): Handbrake Lock / Quick Recover */}
        <button
          type="button"
          onClick={telemetry.isFlipped ? triggerRecovery : toggleParkBrake}
          title={telemetry.isFlipped ? 'Recover Upright (R)' : 'Handbrake Toggle (Space)'}
          aria-label="Handbrake"
          className={`w-11 h-11 rounded-full border flex items-center justify-center transition-colors ${
            parkBrakeLocked || telemetry.handbrake
              ? 'bg-red-500/85 border-red-300 text-white shadow-lg'
              : 'bg-black/62 border-white/25 text-white hover:bg-black/80 hover:border-white/45'
          }`}
        >
          <HandbrakeAxleIcon className="w-5 h-5" />
        </button>

        {/* === VERTICAL INTERACTIVE P / R / N / D SHIFTER GATE (RIGHT ABOVE PEDALS) === */}
        <div className="mt-1 flex items-center gap-1.5">
          {/* Compact Manual Gear +/- when in Manual Mode */}
          {transmissionMode === 'manual' && (
            <div className="flex flex-col gap-1 bg-black/75 border border-white/20 rounded-xl p-1">
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  triggerHaptic(10);
                  inputManager.requestShiftUp();
                }}
                aria-label="Shift Gear Up"
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-orange-500 hover:text-zinc-950 text-white font-display text-sm font-bold flex items-center justify-center"
              >
                +
              </button>
              <span className="text-center font-mono text-[10px] font-bold text-orange-400">
                {telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : telemetry.gear}
              </span>
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  triggerHaptic(10);
                  inputManager.requestShiftDown();
                }}
                aria-label="Shift Gear Down"
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-orange-500 hover:text-zinc-950 text-white font-display text-sm font-bold flex items-center justify-center"
              >
                −
              </button>
            </div>
          )}

          {/* Sleek Metallic PRND Shifter Console matching Reference Image */}
          <div className="relative flex items-stretch gap-1 rounded-xl bg-gradient-to-b from-[#232a34]/92 via-[#151a22]/94 to-[#0d1117]/95 border border-white/25 p-1.5 shadow-2xl">
            {/* Animated Vertical Shifter Track & Metallic Knob */}
            <div className="relative w-7 rounded-lg bg-black/70 border border-white/10 overflow-hidden">
              <div className="absolute left-1/2 -translate-x-1/2 top-2 bottom-2 w-1.5 rounded-full bg-zinc-800" />
              <div
                className="absolute left-1/2 -translate-x-1/2 w-5 h-6 rounded-md bg-gradient-to-b from-zinc-300 via-zinc-500 to-zinc-800 border border-white/40 shadow-md transition-all duration-150"
                style={{ top: `${prndKnobTopPct}%`, transform: 'translate(-50%, -50%)' }}
              />
            </div>

            {/* Clickable Illuminated P · R · N · D Slots */}
            <div className="flex flex-col justify-between gap-0.5">
              {(['P', 'R', 'N', 'D'] as const).map((slot) => {
                const isSelected = activePrnd === slot;
                const activeColor =
                  slot === 'P'
                    ? 'text-red-400 bg-red-500/20 border-red-400/60'
                    : slot === 'R'
                      ? 'text-amber-300 bg-amber-500/20 border-amber-400/60'
                      : slot === 'N'
                        ? 'text-white bg-white/15 border-white/40'
                        : 'text-emerald-400 bg-emerald-500/20 border-emerald-400/60';
                return (
                  <button
                    key={slot}
                    type="button"
                    onClick={() => selectPrnd(slot)}
                    onDoubleClick={() => {
                      if (slot === 'D') toggleTransmissionMode();
                    }}
                    title={slot === 'D' ? 'Drive (Double-click for Manual/Auto)' : `Shift to ${slot}`}
                    className={`w-7 h-6 rounded border font-display text-[11px] font-bold flex items-center justify-center transition-colors ${
                      isSelected
                        ? activeColor
                        : 'border-transparent text-zinc-400 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {slot === 'D' && isSelected ? driveLabel : slot}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* === BOTTOM-LEFT: CLEAN CIRCULAR LEFT / RIGHT STEERING ARROWS (ZERO DUPLICATE STEERING WHEEL!) === */}
      {!thirdPersonWheelShown && (
        <div
          className="fixed bottom-4 left-5 pointer-events-auto flex items-center gap-3"
          style={{
            paddingBottom: 'env(safe-area-inset-bottom)',
            paddingLeft: 'env(safe-area-inset-left)',
          }}
        >
          <button
            type="button"
            aria-label="Steer Left"
            onPointerDown={startArrowSteer(-1, 'left')}
            onPointerUp={endArrowSteer}
            onPointerCancel={endArrowSteer}
            onPointerLeave={endArrowSteer}
            className={`w-14 h-14 rounded-full border-[1.5px] flex items-center justify-center transition-all shadow-2xl touch-none ${
              leftLit
                ? 'bg-orange-500/85 border-orange-200 text-zinc-950 scale-95'
                : 'bg-black/62 border-white/32 text-white hover:bg-black/78 hover:border-white/55'
            }`}
          >
            <ArrowLeft className="w-6 h-6 stroke-[2.5]" />
          </button>

          <button
            type="button"
            aria-label="Steer Right"
            onPointerDown={startArrowSteer(1, 'right')}
            onPointerUp={endArrowSteer}
            onPointerCancel={endArrowSteer}
            onPointerLeave={endArrowSteer}
            className={`w-14 h-14 rounded-full border-[1.5px] flex items-center justify-center transition-all shadow-2xl touch-none ${
              rightLit
                ? 'bg-orange-500/85 border-orange-200 text-zinc-950 scale-95'
                : 'bg-black/62 border-white/32 text-white hover:bg-black/78 hover:border-white/55'
            }`}
          >
            <ArrowRight className="w-6 h-6 stroke-[2.5]" />
          </button>
        </div>
      )}

      {/* === BOTTOM-CENTER: MINIMAL DIGITAL SPEEDO ONLY IN THIRD-PERSON VIEW (COCKPIT USES REAL 3D CLUSTER) === */}
      {cameraMode === 'chase' && (
        <div
          className="fixed bottom-4 left-1/2 -translate-x-1/2 pointer-events-none"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="bg-black/78 border border-white/18 rounded-xl px-5 py-2 flex items-baseline gap-3 shadow-2xl tabular-nums">
            <span className="font-display text-3xl font-bold text-white leading-none">
              {Math.round(telemetry.speedKmh)}
            </span>
            <span className="text-xs font-medium text-zinc-400">km/h</span>
            <span className="text-zinc-600">·</span>
            <span className="font-display text-lg font-bold text-emerald-400">
              {activePrnd === 'D' ? driveLabel : activePrnd}
            </span>
            <span className="text-zinc-600">·</span>
            <span className="font-mono text-xs text-zinc-300">{telemetry.rpm} RPM</span>
          </div>
        </div>
      )}

      {/* === BOTTOM-RIGHT: HORN/CENTER CIRCLE + REALISTIC BRUSHED ALUMINUM BRAKE & GAS PEDALS === */}
      <div
        className="fixed bottom-3 right-4 pointer-events-auto flex items-end gap-2.5"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
      >
        {/* Horn / Camera-Center Circular Icon Button (matches reference icon left of brake pedal) */}
        <button
          type="button"
          aria-label="Horn and Recenter Camera"
          title="Hold for Horn (H) · Double-tap to Recenter Look"
          onPointerDown={(e) => {
            e.preventDefault();
            soundEngine.unlock();
            triggerHaptic(10);
            const now = performance.now();
            if (now - lastHornTapRef.current < 320) {
              inputManager.requestTouchLookRecenter();
              lastHornTapRef.current = 0;
            } else {
              lastHornTapRef.current = now;
            }
            setHornActive(true);
          }}
          onPointerUp={() => setHornActive(false)}
          onPointerCancel={() => setHornActive(false)}
          onPointerLeave={() => setHornActive(false)}
          className={`w-12 h-12 mb-1 rounded-full border-[1.5px] flex items-center justify-center transition-all shadow-2xl touch-none ${
            hornActive
              ? 'bg-orange-500/90 border-orange-200 text-zinc-950 scale-95'
              : 'bg-black/62 border-white/32 text-white hover:bg-black/80 hover:border-white/55'
          }`}
        >
          <HornCenterIcon className="w-6 h-6" />
        </button>

        {/* Optional Clutch Pedal (when enabled in Settings) */}
        {mobileSettings.showClutchPedal && (
          <button
            type="button"
            aria-label="Clutch Pedal"
            onPointerDown={(e) => {
              e.preventDefault();
              soundEngine.unlock();
              setClutchActive(true);
              inputManager.setTouchClutch(1);
            }}
            onPointerUp={() => {
              setClutchActive(false);
              inputManager.setTouchClutch(0);
            }}
            onPointerCancel={() => {
              setClutchActive(false);
              inputManager.setTouchClutch(0);
            }}
            onPointerLeave={() => {
              setClutchActive(false);
              inputManager.setTouchClutch(0);
            }}
            className={`w-14 h-16 rounded-xl border border-sky-300/60 flex flex-col items-center justify-center gap-1 shadow-2xl touch-none transition-transform ${
              clutchActive
                ? 'bg-gradient-to-b from-sky-300 to-sky-500 text-zinc-950 scale-95 translate-y-1'
                : 'bg-gradient-to-b from-zinc-300 via-zinc-400 to-zinc-600 text-zinc-950'
            }`}
          >
            <span className="font-display text-[10px] font-bold tracking-wider">CLUTCH</span>
          </button>
        )}

        {/* Realistic Brushed Metallic Ribbed Brake Pedal */}
        <button
          type="button"
          aria-label="Brake Pedal"
          title="Brake (S / Space)"
          onPointerDown={handleBrakeDown}
          onPointerMove={handleBrakeMove}
          onPointerUp={handleBrakeUp}
          onPointerCancel={handleBrakeUp}
          style={{
            transform: `translateY(${(effectiveBrake * 4).toFixed(1)}px) scale(${(1 - effectiveBrake * 0.04).toFixed(3)})`,
          }}
          className={`relative w-[76px] h-[64px] rounded-xl border-[1.5px] overflow-hidden touch-none shadow-2xl flex flex-col items-center justify-center gap-1.5 px-2.5 transition-transform duration-75 ${
            effectiveBrake > 0.08
              ? 'border-red-400 bg-gradient-to-b from-zinc-200 via-zinc-300 to-zinc-500'
              : 'border-white/60 bg-gradient-to-b from-[#e4e8ee] via-[#b8c0ca] to-[#7c8591]'
          }`}
        >
          {/* Recessed dark rubber anti-slip pedal ribs */}
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="w-full h-1.5 rounded-full bg-gradient-to-b from-[#171b21] to-[#303742] shadow-inner"
            />
          ))}
          {effectiveBrake > 0.08 && (
            <div className="pointer-events-none absolute inset-0 bg-red-500/20" />
          )}
        </button>

        {/* Realistic Tall Brushed Metallic Ribbed Accelerator Pedal */}
        <button
          type="button"
          aria-label="Accelerator Pedal"
          title="Accelerator (W)"
          onPointerDown={handleGasDown}
          onPointerMove={handleGasMove}
          onPointerUp={handleGasUp}
          onPointerCancel={handleGasUp}
          style={{
            transform: `translateY(${(effectiveGas * 5).toFixed(1)}px) scale(${(1 - effectiveGas * 0.04).toFixed(3)})`,
          }}
          className={`relative w-[62px] h-[116px] rounded-xl border-[1.5px] overflow-hidden touch-none shadow-2xl flex flex-col items-center justify-center gap-2 px-2.5 transition-transform duration-75 ${
            effectiveGas > 0.08
              ? 'border-orange-300 bg-gradient-to-b from-zinc-200 via-zinc-300 to-zinc-500'
              : 'border-white/65 bg-gradient-to-b from-[#e6eaef] via-[#bcc4ce] to-[#7b8490]'
          }`}
        >
          {[0, 1, 2, 3, 4, 5, 6].map((slot) => (
            <div
              key={slot}
              className="w-full h-1.5 rounded-full bg-gradient-to-b from-[#171b21] to-[#303742] shadow-inner"
            />
          ))}
          {effectiveGas > 0.08 && (
            <div className="pointer-events-none absolute inset-0 bg-orange-500/18" />
          )}
        </button>
      </div>
    </div>
  );
}

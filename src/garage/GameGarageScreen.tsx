import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Check,
  ChevronRight,
  Compass,
  Info,
  Lock,
  Play,
  RotateCw,
  Sliders,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { GarageShowroom3D, type GarageCameraPreset } from './GarageShowroom3D';
import { deriveVehicleSpecs, getVehicleCategoryLabel } from './vehicleSpecs';
import { VehicleSilhouetteSvg } from './VehicleSilhouetteSvg';
import {
  STARTER_UNLOCKED_VEHICLE_IDS,
  VEHICLE_CATALOG,
  VEHICLE_COLLECTION_GROUPS,
  getVehicleConfigById,
  type VehicleCollectionGroup,
} from '../physics/vehicleConfig';
import {
  ACCESSORY_OPTIONS,
  BUMPER_OPTIONS,
  DECAL_OPTIONS,
  EXHAUST_OPTIONS,
  HEADLIGHT_OPTIONS,
  HORN_OPTIONS,
  INTERIOR_THEME_OPTIONS,
  MIRROR_OPTIONS,
  PAINT_OPTIONS,
  RIM_OPTIONS,
  SUSPENSION_LIFT_OPTIONS,
  TYRE_OPTIONS,
  resolveEffectiveVehicleBuild,
} from '../shop/cosmeticCatalog';
import { useGameStore } from '../store/useGameStore';
import { loadPlayerState, savePlayerState } from '../storage/indexedDb';
import { PHASE14_MISSIONS } from '../world/missions';
import { MUD01_LANDMARKS } from '../world/regions';
import {
  ALL_GRAPHICS_QUALITIES,
  GRAPHICS_PRESETS,
  detectRecommendedGraphicsQuality,
} from '../scene/graphicsConfig';
import { KeralaFullMapModal } from '../ui/KeralaFullMapModal';
import { MultiplayerHubModal } from '../ui/MultiplayerHubModal';
import { soundEngine } from '../audio/soundEngine';
import {
  vehicleAssetLoader,
  type VehicleAssetDiagnostic,
} from '../assets/vehicleAssetLoader';
import { getVehicleAssetEntry } from '../assets/vehicleAssetManifest';
import type { GraphicsQuality } from '../types/game';
import type { VehiclePartBuild } from '../types/platform';

export type GarageTopTab = 'garage' | 'customize' | 'map' | 'online' | 'career' | 'settings';

export type PlayLaunchIntent =
  | { mode: 'free_drive' }
  | { mode: 'continue' }
  | { mode: 'new_game' }
  | { mode: 'career' }
  | { mode: 'missions'; missionId?: string }
  | { mode: 'map'; landmarkId?: string }
  | { mode: 'kerala_deploy'; lat: number; lon: number; label: string };

interface GameGarageScreenProps {
  initialTab?: GarageTopTab;
  onBackToTitle: () => void;
  onStartGame: () => void;
  onLaunchPlay: (intent: PlayLaunchIntent) => void;
}

type WorkshopSection =
  | 'paint'
  | 'wheels'
  | 'suspension'
  | 'exterior'
  | 'lighting'
  | 'interior'
  | 'decals';

const WORKSHOP_TABS: Array<{ id: WorkshopSection; label: string }> = [
  { id: 'paint', label: 'Paint' },
  { id: 'wheels', label: 'Wheels' },
  { id: 'suspension', label: 'Lift' },
  { id: 'exterior', label: 'Body & Parts' },
  { id: 'lighting', label: 'Lights & Exhaust' },
  { id: 'interior', label: 'Interior' },
  { id: 'decals', label: 'Decals' },
];

export function GameGarageScreen({
  initialTab = 'garage',
  onBackToTitle,
  onLaunchPlay,
}: GameGarageScreenProps) {
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const career = useGameStore((s) => s.career);
  const customization = useGameStore((s) => s.customization);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const audioVolume = useGameStore((s) => s.audioVolume);
  const touchControlsOverride = useGameStore((s) => s.touchControlsOverride);
  const discoveredLandmarks = useGameStore((s) => s.discoveredLandmarks);
  const odometerKm = useGameStore((s) => s.odometerKm);
  const hydrateFromStorage = useGameStore((s) => s.hydrateFromStorage);

  const [activeTab, setActiveTab] = useState<GarageTopTab>(initialTab);
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(activeVehicleId);
  const [selectedGroup, setSelectedGroup] = useState<VehicleCollectionGroup>(
    () => getVehicleConfigById(activeVehicleId).collectionGroup
  );
  const [cameraPreset, setCameraPreset] = useState<GarageCameraPreset>('hero');
  const [presetVersion, setPresetVersion] = useState(0);
  const [autoSpin, setAutoSpin] = useState(true);
  const [showFullSpecs, setShowFullSpecs] = useState(false);
  const [workshopSection, setWorkshopSection] = useState<WorkshopSection>('paint');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Hydrate saved state cleanly on mount
  useEffect(() => {
    let active = true;
    loadPlayerState()
      .then((saved) => {
        if (!active) return;
        hydrateFromStorage({
          vehicleId: saved.vehicleId,
          odometerKm: saved.odometerKm,
          moneyInr: saved.moneyInr,
          discoveredLandmarks: saved.discoveredLandmarks,
          discoveredDistricts: saved.discoveredDistricts,
          keralaGeoPosition: saved.keralaGeoPosition ?? null,
          timeOfDay: saved.settings.timeOfDay,
          weather: saved.settings.weather,
          cameraMode: saved.settings.cameraMode,
          audioMuted: saved.settings.audioMuted,
          audioVolume: saved.settings.audioVolume,
          autoTimeCycle: saved.settings.autoTimeCycle,
          touchControlsOverride: saved.settings.touchControlsOverride,
          graphicsQuality: saved.settings.graphicsQuality,
          lastPosition: saved.lastPosition,
          lastYaw: saved.lastYaw,
          vehicleCondition: saved.vehicleCondition,
          career: saved.career,
          customization: saved.customization,
          mobileSettings: saved.mobileSettings,
          displaySettings: saved.displaySettings,
          analyticsConsent: saved.analyticsConsent,
        });
        const nextId = saved.vehicleId || 'malabar-4x4-mk1';
        setSelectedVehicleId(nextId);
        setSelectedGroup(getVehicleConfigById(nextId).collectionGroup);
      })
      .catch(() => {
        // Ignore storage read failure
      });
    return () => {
      active = false;
    };
  }, [hydrateFromStorage]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 2400);
  };

  const persistCurrentState = () => {
    const s = useGameStore.getState();
    void savePlayerState({
      id: 'default_driver',
      schemaVersion: 4,
      regionId: s.activeRegionId,
      vehicleId: s.activeVehicleId,
      odometerKm: s.odometerKm,
      moneyInr: s.moneyInr,
      discoveredLandmarks: s.discoveredLandmarks,
      discoveredDistricts: s.discoveredDistricts,
      keralaGeoPosition: {
        worldX: s.keralaGeoTelemetry.worldX,
        worldZ: s.keralaGeoTelemetry.worldZ,
        lat: s.keralaGeoTelemetry.lat,
        lon: s.keralaGeoTelemetry.lon,
        districtId: s.keralaGeoTelemetry.districtId,
      },
      lastPosition: s.telemetry.position,
      lastYaw: (-s.telemetry.headingDeg * Math.PI) / 180,
      vehicleCondition: {
        fuelLiters: s.telemetry.fuelLiters,
        tyrePressureTargetPsi: s.tyrePressureTargetPsi,
        components: {
          ...s.telemetry.components,
          headlights: { ...s.telemetry.components.headlights },
          suspension: [...s.telemetry.components.suspension] as [number, number, number, number],
          tyres: s.telemetry.components.tyres.map((t) => ({ ...t })) as typeof s.telemetry.components.tyres,
        },
      },
      career: {
        ...s.career,
        unlockedVehicles: [...s.career.unlockedVehicles],
        completedMissionIds: [...s.career.completedMissionIds],
        activeMission: s.career.activeMission ? { ...s.career.activeMission } : null,
        deliveryRecords: [...s.career.deliveryRecords],
        tollTransactions: [...s.career.tollTransactions],
        trafficFines: [...s.career.trafficFines],
        walletLedger: [...s.career.walletLedger],
      },
      customization: {
        ...s.customization,
        ownedCosmetics: [...s.customization.ownedCosmetics],
        perVehicleBuilds: { ...(s.customization.perVehicleBuilds ?? {}) },
      },
      mobileSettings: { ...s.mobileSettings },
      displaySettings: { ...s.displaySettings },
      analyticsConsent: s.analyticsConsent,
      settings: {
        timeOfDay: s.timeOfDay,
        weather: s.weather,
        cameraMode: s.cameraMode,
        audioMuted: s.audioMuted,
        audioVolume: s.audioVolume,
        autoTimeCycle: s.autoTimeCycle,
        touchControlsOverride: s.touchControlsOverride,
        graphicsQuality: s.graphicsQuality,
      },
      updatedAt: Date.now(),
    });
  };

  const selectedVehicle = useMemo(
    () => getVehicleConfigById(selectedVehicleId),
    [selectedVehicleId]
  );
  const assetManifestEntry = useMemo(
    () => getVehicleAssetEntry(selectedVehicle.id),
    [selectedVehicle.id]
  );
  const [assetDiag, setAssetDiag] = useState<VehicleAssetDiagnostic>(() =>
    vehicleAssetLoader.getDiagnostic(selectedVehicle.id)
  );

  useEffect(() => {
    setAssetDiag(vehicleAssetLoader.getDiagnostic(selectedVehicle.id));
    return vehicleAssetLoader.subscribe(() => {
      setAssetDiag(vehicleAssetLoader.getDiagnostic(selectedVehicle.id));
    });
  }, [selectedVehicle.id]);

  const specs = useMemo(() => deriveVehicleSpecs(selectedVehicle), [selectedVehicle]);
  const effectiveBuild = useMemo(
    () =>
      resolveEffectiveVehicleBuild(
        customization,
        selectedVehicle.id,
        selectedVehicle.defaultPaintHex
      ),
    [customization, selectedVehicle.id, selectedVehicle.defaultPaintHex]
  );

  const isOwned =
    selectedVehicle.priceInr === 0 ||
    STARTER_UNLOCKED_VEHICLE_IDS.includes(selectedVehicle.id) ||
    career.unlockedVehicles.includes(selectedVehicle.id);

  const groupVehicles = useMemo(
    () => VEHICLE_CATALOG.filter((v) => v.collectionGroup === selectedGroup),
    [selectedGroup]
  );

  const handleSelectVehicle = (vid: string) => {
    soundEngine.playUiClick();
    setSelectedVehicleId(vid);
    const vCfg = getVehicleConfigById(vid);
    const owned =
      vCfg.priceInr === 0 ||
      STARTER_UNLOCKED_VEHICLE_IDS.includes(vid) ||
      useGameStore.getState().career.unlockedVehicles.includes(vid);
    if (owned) {
      useGameStore.getState().selectVehicle(vid);
      persistCurrentState();
    }
  };

  const handleBuyOrSelect = () => {
    soundEngine.playUiClick();
    if (isOwned) {
      useGameStore.getState().selectVehicle(selectedVehicle.id);
      persistCurrentState();
      soundEngine.playEngineStart();
      onLaunchPlay({ mode: 'free_drive' });
      return;
    }
    const res = useGameStore.getState().purchaseVehicle(selectedVehicle.id);
    if (res.ok) {
      persistCurrentState();
      showToast(`${selectedVehicle.name} unlocked and ready.`);
    } else {
      showToast(res.reason || 'Not enough funds or level too low.');
    }
  };

  /** Applies any workshop part directly to the selected vehicle and persists cleanly */
  const applyBuildPatch = (patch: Partial<VehiclePartBuild>, label?: string) => {
    soundEngine.playUiClick();
    const prev = useGameStore.getState().customization;
    const prevPerVehicle = prev.perVehicleBuilds ?? {};
    const existingForVehicle = prevPerVehicle[selectedVehicle.id] ?? {};
    const updatedBuild: Partial<VehiclePartBuild> = {
      ...existingForVehicle,
      ...patch,
    };

    useGameStore.setState({
      customization: {
        ...prev,
        // Keep top-level defaults synchronized when modifying active rig
        ...(selectedVehicle.id === activeVehicleId ? patch : {}),
        perVehicleBuilds: {
          ...prevPerVehicle,
          [selectedVehicle.id]: updatedBuild,
        },
      },
    });
    persistCurrentState();
    if (label) showToast(`Applied ${label}`);
  };

  const switchCameraPreset = (preset: GarageCameraPreset) => {
    soundEngine.playUiClick();
    setCameraPreset(preset);
    setPresetVersion((v) => v + 1);
    if (preset === 'interior') {
      setAutoSpin(false);
    }
  };

  const isWorkshopOpen = activeTab === 'customize';
  const showOverlayModal =
    activeTab === 'map' || activeTab === 'online' || activeTab === 'career' || activeTab === 'settings';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#07090d] text-zinc-100 select-none">
      {/* FULL-SCREEN 3D INTERACTIVE SHOWROOM CANVAS */}
      <GarageShowroom3D
        vehicleCfg={selectedVehicle}
        customization={customization}
        isVehicleOwned={isOwned}
        cameraPreset={cameraPreset}
        presetVersion={presetVersion}
        autoSpin={autoSpin && !showOverlayModal && cameraPreset !== 'interior'}
        doorOpen={false}
        interactive={!showOverlayModal}
        framingOffsetX={isWorkshopOpen ? 0.62 : 0}
      />

      {/* Subtle Top & Bottom Framing Scrims — Zero Center Obstruction */}
      <div
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(7,9,13,0.78) 0%, rgba(7,9,13,0.0) 18%, rgba(7,9,13,0.0) 68%, rgba(7,9,13,0.92) 100%)',
        }}
      />

      {/* TOP GTA ONLINE PAUSE-STYLE NAVIGATION BAR */}
      <header className="fixed top-0 inset-x-0 z-30 flex items-center justify-between px-5 sm:px-8 h-14 bg-black/72 backdrop-blur-md border-b border-white/10">
        <div className="flex items-center gap-6 sm:gap-9">
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              onBackToTitle();
            }}
            className="font-display text-2xl font-medium tracking-[0.12em] uppercase text-white cursor-pointer"
          >
            MUD<span className="text-[#38bdf8]">LANDS</span>
          </button>

          <nav className="flex items-center gap-1 sm:gap-2" aria-label="Garage navigation">
            {(
              [
                ['garage', 'Garage'],
                ['customize', 'LS Customs'],
                ['map', 'Map'],
                ['online', 'Online'],
                ['career', 'Career'],
                ['settings', 'Settings'],
              ] as Array<[GarageTopTab, string]>
            ).map(([tabId, label]) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setActiveTab(tabId);
                  }}
                  onMouseEnter={() => soundEngine.playUiHover()}
                  className={`relative px-3.5 h-14 font-display text-sm font-medium tracking-[0.14em] uppercase transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-300 hover:text-white hover:bg-white/6'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 right-0 top-0 h-[3px] bg-[#38bdf8]" />
                  )}
                  {label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Classic GTA Rank & Cash Green Readout */}
        <div className="hidden md:flex items-center gap-3.5 tabular-nums">
          <span className="font-mono text-[11px] tracking-[0.16em] text-zinc-400 uppercase">
            RP {career.level}
          </span>
          <span className="text-white/20">|</span>
          <span className="font-display text-xl font-medium tracking-wider text-emerald-400">
            ₹{moneyInr.toLocaleString('en-IN')}
          </span>
        </div>
      </header>

      {/* CLEAN TOP-LEFT VEHICLE IDENTITY & EXPANDABLE LS CUSTOMS SPECS */}
      {!showOverlayModal && (
        <aside className="fixed top-20 left-5 sm:left-8 z-20 max-w-xs pointer-events-auto">
          <div className="font-mono text-[10px] tracking-[0.24em] uppercase text-[#38bdf8]">
            {getVehicleCategoryLabel(selectedVehicle.category)}
          </div>
          <h2 className="mt-0.5 font-display text-3xl sm:text-4xl font-medium tracking-[0.06em] uppercase text-white leading-none gta-hud-shadow">
            {selectedVehicle.name}
          </h2>

          {/* Minimal 3-Figure Key Readout */}
          <div className="mt-2 flex items-center gap-2.5 font-mono text-[11px] text-zinc-300 tabular-nums gta-hud-shadow">
            <span>{specs.enginePowerHp} HP</span>
            <span className="text-white/30">/</span>
            <span>{specs.peakTorqueNm} Nm</span>
            <span className="text-white/30">/</span>
            <span>{specs.maxSpeedKmh} km/h</span>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setShowFullSpecs((prev) => !prev);
            }}
            className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-[#38bdf8]" />
            {showFullSpecs ? 'Hide Stats' : 'Vehicle Stats'}
          </button>

          {/* Expandable GTA-Style Segmented Stat Bars */}
          {showFullSpecs && (
            <div className="mt-3 p-4 bg-black/82 backdrop-blur-md border border-white/12 border-t-2 border-t-[#38bdf8] space-y-2.5">
              <p className="text-[11px] text-zinc-300 leading-relaxed">
                {selectedVehicle.description}
              </p>
              <div className="space-y-1.5 pt-1">
                {(
                  [
                    ['Power', specs.bars.enginePower, `${specs.enginePowerHp} HP`],
                    ['Top Speed', specs.bars.maxSpeed, `${specs.maxSpeedKmh} km/h`],
                    ['Acceleration', specs.bars.acceleration, `${specs.accelerationMetric} m/s²`],
                    ['Handling', specs.bars.handling, `${specs.handlingDeg}°`],
                    ['Suspension', specs.bars.suspension, `${specs.suspensionTravelCm} cm`],
                    ['Durability', specs.bars.durability, `${specs.massKg} kg`],
                  ] as Array<[string, number, string]>
                ).map(([label, pct, val]) => (
                  <div key={label} className="space-y-1">
                    <div className="flex justify-between font-mono text-[10px] text-zinc-400 tabular-nums">
                      <span className="uppercase">{label}</span>
                      <span className="text-zinc-100">{val}</span>
                    </div>
                    <div className="h-[3px] w-full bg-white/15">
                      <div
                        className="h-full bg-[#38bdf8] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-white/10 flex justify-between font-mono text-[10px] text-zinc-400 tabular-nums">
                <span>Payload {specs.cargoCapacityKg} kg</span>
                <span>Fuel {specs.fuelCapacityLiters} L</span>
              </div>
              <div className="pt-2 border-t border-white/10 space-y-1 font-mono text-[9.5px] text-zinc-500">
                <div className="flex justify-between">
                  <span>MODEL</span>
                  <span className="text-zinc-300">{assetManifestEntry.glbUrl.split('/').pop()}</span>
                </div>
                <div className="flex justify-between tabular-nums">
                  <span>MESH</span>
                  <span className="text-zinc-300">
                    {(assetDiag.triangleCount || assetManifestEntry.targetTriangles).toLocaleString()} tris ·{' '}
                    {assetDiag.meshCount || '—'} draws
                  </span>
                </div>
              </div>
            </div>
          )}

          {assetDiag.status === 'error' && (
            <div className="mt-3 p-2.5 bg-red-950/90 border border-red-500/60 font-mono text-[10px] text-red-200">
              GLB ASSET ERROR ({assetManifestEntry.glbUrl}): {assetDiag.errorMessage}
            </div>
          )}
        </aside>
      )}

      {/* TOP-RIGHT COMPACT CAMERA PRESET BAR */}
      {!showOverlayModal && (
        <div
          className={`fixed top-20 z-20 flex items-center gap-0.5 bg-black/72 backdrop-blur-md border border-white/12 p-1 transition-all ${
            isWorkshopOpen ? 'right-[372px] hidden lg:flex' : 'right-5 sm:right-8'
          }`}
        >
          {(
            [
              ['hero', '3/4'],
              ['front', 'Front'],
              ['side', 'Side'],
              ['rear', 'Rear'],
              ['interior', 'Interior'],
            ] as Array<[GarageCameraPreset, string]>
          ).map(([preset, label]) => (
            <button
              key={preset}
              type="button"
              onClick={() => switchCameraPreset(preset)}
              className={`px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider transition-colors cursor-pointer ${
                cameraPreset === preset
                  ? 'bg-white text-zinc-950 font-medium'
                  : 'text-zinc-300 hover:text-white hover:bg-white/8'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              soundEngine.playUiClick();
              setAutoSpin((v) => !v);
            }}
            title="Toggle turntable rotation"
            className={`p-1.5 transition-colors cursor-pointer ${
              autoSpin ? 'text-[#38bdf8]' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* RIGHT SLIDE-OVER LS CUSTOMS WORKSHOP */}
      {isWorkshopOpen && (
        <aside className="fixed top-14 bottom-0 right-0 z-30 w-full sm:w-[356px] bg-black/84 backdrop-blur-md border-l border-white/12 flex flex-col">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#0b1220]/70">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-[#38bdf8]" />
              <span className="font-display text-base font-medium tracking-[0.14em] uppercase text-white">
                LS Customs Workshop
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                setActiveTab('garage');
              }}
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              aria-label="Close workshop"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Workshop Section Tabs */}
          <div className="flex overflow-x-auto border-b border-white/10 px-3 gap-1 shrink-0">
            {WORKSHOP_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setWorkshopSection(t.id);
                  if (t.id === 'interior') {
                    switchCameraPreset('interior');
                  } else if (cameraPreset === 'interior') {
                    switchCameraPreset('hero');
                  }
                }}
                className={`px-2.5 py-2.5 font-mono text-[10px] uppercase tracking-wider whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  workshopSection === t.id
                    ? 'border-[#38bdf8] text-white font-medium'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {/* Workshop Controls Content */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {workshopSection === 'paint' && (
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-3">
                  Respray Finish
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {PAINT_OPTIONS.map((p) => {
                    const selected = effectiveBuild.paintId === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyBuildPatch({ paintId: p.id }, p.name)}
                        className={`flex items-center gap-2.5 p-2.5 text-left border transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#38bdf8] bg-white/12'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        }`}
                      >
                        <span
                          className="w-5 h-5 shrink-0 border border-white/25"
                          style={{ backgroundColor: p.hex }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs text-zinc-100 truncate">{p.name}</div>
                          <div className="font-mono text-[9px] uppercase text-zinc-500">
                            {p.roughness > 0.5 ? 'Matte' : p.metalness > 0.5 ? 'Metallic' : 'Gloss'}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {workshopSection === 'wheels' && (
              <>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-3">
                    Wheels & Rims
                  </div>
                  <div className="space-y-1.5">
                    {RIM_OPTIONS.map((r) => {
                      const selected = effectiveBuild.rimId === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => applyBuildPatch({ rimId: r.id }, r.name)}
                          className={`w-full flex items-center justify-between px-3 py-2.5 border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-5 h-5 rounded-full border-2"
                              style={{
                                backgroundColor: r.spokeHex,
                                borderColor: r.beadlockHex,
                              }}
                            />
                            <span className="text-xs text-zinc-100">{r.name}</span>
                          </div>
                          {selected && <Check className="w-3.5 h-3.5 text-[#38bdf8]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-3">
                    Tyre Tread & Profile
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TYRE_OPTIONS.map((t) => {
                      const selected = effectiveBuild.tyreId === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => applyBuildPatch({ tyreId: t.id }, t.name)}
                          className={`p-2.5 text-left border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <div className="text-xs text-zinc-100">{t.name}</div>
                          <div className="font-mono text-[10px] text-zinc-500 mt-0.5">
                            {Math.round(t.radiusScale * 100)}% OD
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {workshopSection === 'suspension' && (
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-3">
                  Suspension Lift Height
                </div>
                <div className="space-y-1.5">
                  {SUSPENSION_LIFT_OPTIONS.map((l) => {
                    const selected = effectiveBuild.suspensionLiftIn === l.inches;
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() => applyBuildPatch({ suspensionLiftIn: l.inches }, l.name)}
                        className={`w-full flex items-center justify-between px-3.5 py-3 border transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#38bdf8] bg-white/12'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        }`}
                      >
                        <div>
                          <div className="text-xs text-zinc-100">{l.name}</div>
                          <div className="font-mono text-[10px] text-zinc-500">
                            +{Math.round(l.liftMeters * 100)} cm ground clearance
                          </div>
                        </div>
                        {selected && <Check className="w-4 h-4 text-[#38bdf8]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {workshopSection === 'exterior' && (
              <>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2.5">
                    Front Bumper & Guards
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {BUMPER_OPTIONS.map((b) => {
                      const selected = effectiveBuild.bumperId === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => applyBuildPatch({ bumperId: b.id }, b.name)}
                          className={`p-2.5 text-left border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <div className="text-xs text-zinc-100">{b.name}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2.5">
                    Wing Mirrors
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {MIRROR_OPTIONS.map((m) => {
                      const selected = effectiveBuild.mirrorStyleId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => applyBuildPatch({ mirrorStyleId: m.id }, m.name)}
                          className={`p-2.5 text-left border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <div className="text-xs text-zinc-100">{m.name}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2.5">
                    Off-Road Hardware & Accessories
                  </div>
                  <div className="space-y-1.5">
                    {ACCESSORY_OPTIONS.map((acc) => {
                      const active = Boolean(effectiveBuild[acc.key]);
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() =>
                            applyBuildPatch(
                              { [acc.key]: !active } as Partial<VehiclePartBuild>,
                              `${acc.name} ${!active ? 'Installed' : 'Removed'}`
                            )
                          }
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 border transition-colors cursor-pointer ${
                            active
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <div className="text-left">
                            <div className="text-xs text-zinc-100">{acc.name}</div>
                            <div className="text-[10px] text-zinc-500">{acc.description}</div>
                          </div>
                          <span
                            className={`font-mono text-[10px] uppercase ${
                              active ? 'text-[#38bdf8]' : 'text-zinc-500'
                            }`}
                          >
                            {active ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {workshopSection === 'lighting' && (
              <>
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2.5">
                    Headlights & Auxiliary Bars
                  </div>
                  <div className="space-y-1.5">
                    {HEADLIGHT_OPTIONS.map((h) => {
                      const selected = effectiveBuild.headlightStyleId === h.id;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => applyBuildPatch({ headlightStyleId: h.id }, h.name)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <span className="text-xs text-zinc-100">{h.name}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-[#38bdf8]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2.5">
                    Exhaust & Snorkel Systems
                  </div>
                  <div className="space-y-1.5">
                    {EXHAUST_OPTIONS.map((ex) => {
                      const selected = effectiveBuild.exhaustId === ex.id;
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => applyBuildPatch({ exhaustId: ex.id }, ex.name)}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <span className="text-xs text-zinc-100">{ex.name}</span>
                          {selected && <Check className="w-3.5 h-3.5 text-[#38bdf8]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-2.5">
                    Horn Tone
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {HORN_OPTIONS.map((h) => {
                      const selected = effectiveBuild.hornId === h.hornStyle;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => applyBuildPatch({ hornId: h.hornStyle }, h.name)}
                          className={`p-2.5 text-left border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#38bdf8] bg-white/12'
                              : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                          }`}
                        >
                          <div className="text-xs text-zinc-100">{h.name}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {workshopSection === 'interior' && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400">
                    Cabin Upholstery & Dash Theme
                  </span>
                  <button
                    type="button"
                    onClick={() => switchCameraPreset('interior')}
                    className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[#38bdf8] hover:underline cursor-pointer"
                  >
                    <Camera className="w-3 h-3" />
                    Cabin View
                  </button>
                </div>
                <div className="space-y-1.5">
                  {INTERIOR_THEME_OPTIONS.map((it) => {
                    const selected = effectiveBuild.interiorThemeId === it.id;
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => applyBuildPatch({ interiorThemeId: it.id }, it.name)}
                        className={`w-full flex items-center justify-between px-3.5 py-3 border transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#38bdf8] bg-white/12'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className="w-6 h-6 border border-white/20"
                            style={{
                              background: `linear-gradient(135deg, ${it.dashHex} 50%, ${it.trimHex} 50%)`,
                            }}
                          />
                          <span className="text-xs text-zinc-100">{it.name}</span>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 text-[#38bdf8]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {workshopSection === 'decals' && (
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-zinc-400 mb-3">
                  Livery & Stripes
                </div>
                <div className="space-y-1.5">
                  {DECAL_OPTIONS.map((d) => {
                    const selected = effectiveBuild.decalId === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => applyBuildPatch({ decalId: d.id }, d.name)}
                        className={`w-full flex items-center justify-between px-3.5 py-2.5 border transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#38bdf8] bg-white/12'
                            : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-5 h-5 border border-white/20"
                            style={{ backgroundColor: d.hex || '#18181b' }}
                          />
                          <span className="text-xs text-zinc-100">{d.name}</span>
                        </div>
                        {selected && <Check className="w-3.5 h-3.5 text-[#38bdf8]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="p-4 border-t border-white/10 bg-black/90">
            <button
              type="button"
              onClick={handleBuyOrSelect}
              className="w-full py-3.5 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-base font-medium tracking-[0.16em] uppercase transition-colors cursor-pointer"
            >
              {isOwned
                ? 'Start Driving'
                : `Unlock Vehicle · ₹${selectedVehicle.priceInr.toLocaleString('en-IN')}`}
            </button>
          </div>
        </aside>
      )}

      {/* BOTTOM UNIFIED VEHICLE SHOWROOM DOCK (Only on Garage tab) */}
      {activeTab === 'garage' && (
        <section className="fixed bottom-0 inset-x-0 z-20 px-5 sm:px-8 pb-5 pt-2">
          {/* 6 Category Filter Tabs */}
          <div className="flex items-center justify-between gap-4 mb-2">
            <div className="flex items-center gap-1 overflow-x-auto">
              {VEHICLE_COLLECTION_GROUPS.map((grp) => {
                const active = selectedGroup === grp.id;
                const count = VEHICLE_CATALOG.filter((v) => v.collectionGroup === grp.id).length;
                return (
                  <button
                    key={grp.id}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      setSelectedGroup(grp.id);
                      const first = VEHICLE_CATALOG.find((v) => v.collectionGroup === grp.id);
                      if (first) handleSelectVehicle(first.id);
                    }}
                    className={`px-3 py-1.5 font-display text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-zinc-950'
                        : 'bg-black/72 backdrop-blur-md text-zinc-300 hover:text-white border border-white/10'
                    }`}
                  >
                    {grp.label} <span className="opacity-60 font-mono text-[10px]">{count}</span>
                  </button>
                );
              })}
            </div>

            <div className="hidden lg:block font-mono text-[10px] tracking-[0.18em] uppercase text-zinc-400">
              Drag to Rotate · Scroll to Zoom
            </div>
          </div>

          {/* Horizontal Vehicle Strip + Primary CTA */}
          <div className="flex flex-col md:flex-row items-stretch md:items-end gap-2.5">
            <div className="flex-1 flex gap-1.5 overflow-x-auto pb-0.5">
              {groupVehicles.map((v) => {
                const isSelected = v.id === selectedVehicle.id;
                const owned =
                  v.priceInr === 0 ||
                  STARTER_UNLOCKED_VEHICLE_IDS.includes(v.id) ||
                  career.unlockedVehicles.includes(v.id);
                const vBuild = resolveEffectiveVehicleBuild(
                  customization,
                  v.id,
                  v.defaultPaintHex
                );

                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelectVehicle(v.id)}
                    onMouseEnter={() => soundEngine.playUiHover()}
                    className={`group shrink-0 w-[166px] sm:w-[184px] p-2.5 text-left border transition-colors cursor-pointer backdrop-blur-md ${
                      isSelected
                        ? 'bg-white/14 border-[#38bdf8] border-t-2'
                        : 'bg-black/74 border-white/10 hover:border-white/30'
                    }`}
                  >
                    <VehicleSilhouetteSvg
                      category={v.category}
                      paintHex={vBuild.paintHex}
                      className="w-full h-12"
                    />
                    <div className="mt-1.5 flex items-center justify-between gap-1.5">
                      <span className="font-display text-sm font-medium uppercase tracking-wide text-zinc-100 truncate">
                        {v.name}
                      </span>
                      {!owned && <Lock className="w-3 h-3 text-zinc-400 shrink-0" />}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] tabular-nums">
                      {owned ? (
                        <span className="text-[#38bdf8]">In Garage</span>
                      ) : (
                        <span className="text-emerald-400">
                          ₹{v.priceInr.toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Action Cluster: LS Customs + START DRIVING */}
            <div className="flex items-stretch gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  soundEngine.playUiClick();
                  setActiveTab('customize');
                }}
                className="px-4 py-3.5 bg-black/76 hover:bg-white/12 backdrop-blur-md border border-white/15 text-zinc-200 hover:text-white font-display text-sm font-medium tracking-[0.14em] uppercase flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Wrench className="w-4 h-4 text-[#38bdf8]" />
                <span className="hidden sm:inline">Customize</span>
              </button>

              <button
                type="button"
                onClick={handleBuyOrSelect}
                className="px-7 py-3.5 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-base font-medium tracking-[0.16em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer min-w-[205px]"
              >
                <Play className="w-4 h-4 fill-current" />
                {isOwned
                  ? 'Start Driving'
                  : `Unlock ₹${selectedVehicle.priceInr.toLocaleString('en-IN')}`}
              </button>
            </div>
          </div>
        </section>
      )}

      {/* MAP VIEW (Complete 14-District Real-Geography Kerala Map + Local Deploy) */}
      {activeTab === 'map' && (
        <div className="fixed inset-0 top-14 z-25 bg-[#07090d]/96 overflow-y-auto p-5 sm:p-8">
          <div className="max-w-6xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#38bdf8]">
                  Project Kerala · 14 Districts Connected
                </div>
                <h2 className="mt-1 font-display text-3xl font-medium uppercase tracking-wider text-white">
                  Statewide Route & Deployment Map
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onLaunchPlay({ mode: 'free_drive' })}
                className="px-5 py-2.5 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-sm font-medium tracking-[0.14em] uppercase transition-colors cursor-pointer"
              >
                Drive Current Sector
              </button>
            </div>

            <KeralaFullMapModal
              mode="embedded"
              onDeployAndLaunch={(lat, lon, label) => {
                onLaunchPlay({ mode: 'kerala_deploy', lat, lon, label });
              }}
            />

            <div>
              <h3 className="font-display text-sm font-medium uppercase tracking-[0.18em] text-zinc-400 mb-3">
                Quick GPS Waypoints · MUD-01 Malabar Sector
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MUD01_LANDMARKS.slice(0, 8).map((lm) => {
                  const found = discoveredLandmarks.includes(lm.id);
                  return (
                    <button
                      key={lm.id}
                      type="button"
                      onClick={() => onLaunchPlay({ mode: 'map', landmarkId: lm.id })}
                      className="p-3 text-left bg-black/70 hover:bg-white/10 border border-white/10 hover:border-[#38bdf8] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-sm font-medium uppercase text-zinc-100 truncate">
                          {lm.name}
                        </span>
                        <Compass className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                      </div>
                      <div className="mt-1 font-mono text-[10px] text-zinc-500">
                        {found ? 'Discovered' : 'Unexplored'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ONLINE MULTIPLAYER VIEW (GTA Online Session & Convoy Hub) */}
      {activeTab === 'online' && (
        <div className="fixed inset-0 top-14 z-25 bg-[#07090d]/96 overflow-hidden p-3 sm:p-5">
          <div className="h-full max-w-6xl mx-auto">
            <MultiplayerHubModal
              mode="embedded"
              onEnterOnlineWorld={() => {
                persistCurrentState();
                onLaunchPlay({ mode: 'free_drive' });
              }}
            />
          </div>
        </div>
      )}

      {/* CAREER VIEW (Missions & Contracts) */}
      {activeTab === 'career' && (
        <div className="fixed inset-0 top-14 z-25 bg-[#07090d]/96 overflow-y-auto p-5 sm:p-8">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.24em] text-[#38bdf8]">
                  Driver Career & Cargo Logistics
                </div>
                <h2 className="mt-1 font-display text-3xl font-medium uppercase tracking-wider text-white">
                  Rank {career.level} · {career.xp} RP · {odometerKm.toFixed(1)} km Driven
                </h2>
              </div>
              <div className="font-mono text-xs text-zinc-300 tabular-nums">
                {career.completedMissionIds.length} / {PHASE14_MISSIONS.length} Jobs Complete
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {PHASE14_MISSIONS.map((m) => {
                const done = career.completedMissionIds.includes(m.id);
                return (
                  <div
                    key={m.id}
                    className="p-4 bg-black/72 border border-white/10 hover:border-white/25 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-base font-medium uppercase tracking-wide text-white">
                          {m.title}
                        </span>
                        <span className="font-display text-base font-medium text-emerald-400 tabular-nums">
                          ₹{m.baseRewardInr.toLocaleString('en-IN')}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{m.description}</p>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-white/10">
                      <span className="font-mono text-[10px] uppercase text-zinc-400">
                        {m.difficulty} · {m.cargoWeightKg} kg {done ? '· Completed' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => onLaunchPlay({ mode: 'missions', missionId: m.id })}
                        className="inline-flex items-center gap-1 px-3.5 py-1.5 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Start Job
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS VIEW */}
      {activeTab === 'settings' && (
        <div className="fixed inset-0 top-14 z-25 bg-[#07090d]/96 overflow-y-auto p-5 sm:p-8">
          <div className="max-w-2xl mx-auto space-y-6">
            <div className="border-b border-white/10 pb-4 flex items-center gap-2.5">
              <Sliders className="w-5 h-5 text-[#38bdf8]" />
              <h2 className="font-display text-3xl font-medium uppercase tracking-wider text-white">
                Simulator Settings
              </h2>
            </div>

            {/* Graphics Quality (5 Tiers) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
                  Graphics Preset (5 Tiers)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    useGameStore
                      .getState()
                      .setGraphicsQuality(detectRecommendedGraphicsQuality().quality);
                    persistCurrentState();
                  }}
                  className="font-mono text-[11px] text-[#38bdf8] hover:text-sky-300 cursor-pointer"
                >
                  Auto-Detect Platform
                </button>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {ALL_GRAPHICS_QUALITIES.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      useGameStore.getState().setGraphicsQuality(q);
                      persistCurrentState();
                    }}
                    className={`py-2.5 font-display text-xs sm:text-sm font-medium uppercase tracking-wider border cursor-pointer transition-colors ${
                      graphicsQuality === q
                        ? 'bg-white text-zinc-950 border-white'
                        : 'bg-black/70 text-zinc-300 border-white/12 hover:border-white/30'
                    }`}
                  >
                    {GRAPHICS_PRESETS[q].shortLabel}
                  </button>
                ))}
              </div>
              <p className="text-xs text-zinc-500">
                {(GRAPHICS_PRESETS[graphicsQuality] ?? GRAPHICS_PRESETS.high).label}:{' '}
                {(GRAPHICS_PRESETS[graphicsQuality] ?? GRAPHICS_PRESETS.high).targetNote}
              </p>
            </div>

            {/* Master Audio */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
                  Master Volume ({Math.round(audioVolume * 100)}%)
                </label>
                <button
                  type="button"
                  onClick={() => {
                    useGameStore.getState().setAudioMuted(!audioMuted);
                    persistCurrentState();
                  }}
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-300 hover:text-white cursor-pointer"
                >
                  {audioMuted ? (
                    <VolumeX className="w-4 h-4 text-red-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-[#38bdf8]" />
                  )}
                  {audioMuted ? 'Muted' : 'Active'}
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(audioVolume * 100)}
                onChange={(e) => {
                  const v = Number(e.target.value) / 100;
                  useGameStore.getState().setAudioVolume(v);
                  soundEngine.setMuteAndVolume(audioMuted, v);
                  persistCurrentState();
                }}
                className="w-full mud-slider"
              />
            </div>

            {/* Touch Controls */}
            <div className="space-y-2">
              <label className="font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-400">
                On-Screen Touch Controls
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['auto', 'on', 'off'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      useGameStore.getState().setTouchControlsOverride(mode);
                      persistCurrentState();
                    }}
                    className={`py-2.5 font-display text-sm font-medium uppercase tracking-wider border cursor-pointer transition-colors ${
                      touchControlsOverride === mode
                        ? 'bg-white text-zinc-950 border-white'
                        : 'bg-black/70 text-zinc-300 border-white/12 hover:border-white/30'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Subtle GTA Notification Strip */}
      {toastMsg && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-black/88 backdrop-blur-md border border-white/15 border-t-2 border-t-[#38bdf8] font-mono text-xs text-zinc-100">
          {toastMsg}
        </div>
      )}
    </div>
  );
}

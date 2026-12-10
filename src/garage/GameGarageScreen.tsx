import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  Lock,
  Maximize2,
  Megaphone,
  Minimize2,
  Palette,
  Play,
  RotateCw,
  Upload,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import {
  VEHICLE_CATALOG,
  getVehicleConfigById,
  type VehicleConfig,
} from '../physics/vehicleConfig';
import {
  ACCESSORY_OPTIONS,
  DECAL_OPTIONS,
  HORN_OPTIONS,
  INTERIOR_THEME_OPTIONS,
  PAINT_OPTIONS,
  RIM_OPTIONS,
} from '../shop/cosmeticCatalog';
import {
  buildBalancedRepairQuote,
  calculateFuelPurchaseCost,
  DEFAULT_ECONOMY_CONFIG,
  sanitizeEconomyConfig,
} from '../economy/economyConfig';
import {
  DEFAULT_PERSISTED_STATE,
  loadPlayerState,
  savePlayerState,
} from '../storage/indexedDb';
import {
  exportSaveBackupEnvelope,
  importSaveBackupEnvelope,
} from '../storage/cloudSaveMigration';
import {
  createDefaultCareerState,
  createPristineComponents,
  type GraphicsQuality,
  type PersistedPlayerState,
} from '../types/game';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_MOBILE_SETTINGS,
  DEFAULT_VEHICLE_CUSTOMIZATION,
  type EconomyConfig,
} from '../types/platform';
import {
  getNextLevelXpThreshold,
  PHASE14_MISSIONS,
  type MissionDefinition,
} from '../world/missions';
import { MUD01_LANDMARKS, REGION_LIST } from '../world/regions';
import { useGameStore } from '../store/useGameStore';
import { soundEngine } from '../audio/soundEngine';
import {
  computeOverallHealthPercent,
  deriveVehicleSpecs,
} from './vehicleSpecs';
import {
  GarageShowroom3D,
  type GarageCameraPreset,
} from './GarageShowroom3D';
import { VehicleSilhouetteSvg } from './VehicleSilhouetteSvg';
import { KeralaFullMapModal } from '../ui/KeralaFullMapModal';

export type GarageTopTab = 'garage' | 'career' | 'map' | 'vehicles' | 'settings';

export type PlayLaunchIntent =
  | { mode: 'continue' }
  | { mode: 'free_drive' }
  | { mode: 'new_game' }
  | { mode: 'career' }
  | { mode: 'missions'; missionId?: string }
  | { mode: 'map'; landmarkId?: string }
  | { mode: 'kerala_deploy'; lat: number; lon: number; label: string };

type HydratedPlayerState = PersistedPlayerState & {
  moneyInr: number;
  career: NonNullable<PersistedPlayerState['career']>;
  customization: NonNullable<PersistedPlayerState['customization']>;
  vehicleCondition: NonNullable<PersistedPlayerState['vehicleCondition']>;
  mobileSettings: NonNullable<PersistedPlayerState['mobileSettings']>;
  displaySettings: NonNullable<PersistedPlayerState['displaySettings']>;
};

interface GameGarageScreenProps {
  onStartGame: () => void;
  onLaunchPlay: (intent: PlayLaunchIntent) => void;
  initialTab?: GarageTopTab;
}

function formatInr(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString('en-IN')}`;
}

export function GameGarageScreen({
  onStartGame,
  onLaunchPlay,
  initialTab = 'garage',
}: GameGarageScreenProps) {
  const [savedState, setSavedState] = useState<HydratedPlayerState | null>(null);
  const [economyCfg, setEconomyCfg] = useState<EconomyConfig>(DEFAULT_ECONOMY_CONFIG);
  const [activeTab, setActiveTab] = useState<GarageTopTab>(initialTab);
  const [previewVehicleId, setPreviewVehicleId] = useState<string>('malabar-4x4-mk1');
  const [cameraPreset, setCameraPreset] = useState<GarageCameraPreset>('hero');
  const [presetVersion, setPresetVersion] = useState(0);
  const [autoSpin, setAutoSpin] = useState(true);
  const [quickCustomizeOpen, setQuickCustomizeOpen] = useState(false);
  const [fleetSubTab, setFleetSubTab] = useState<'vehicles' | 'cosmetics' | 'service'>('vehicles');
  const [fleetFilter, setFleetFilter] = useState<'all' | 'remaining' | 'owned'>('all');
  const [mapViewMode, setMapViewMode] = useState<'kerala' | 'mud01'>('kerala');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string>(MUD01_LANDMARKS[0].id);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(
    typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );
  const carouselRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // Hydrate persisted player state from IndexedDB & economy config from backend
  useEffect(() => {
    let mounted = true;
    fetch('/api/economy')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (mounted && data?.economy) {
          const clean = sanitizeEconomyConfig(data.economy);
          setEconomyCfg(clean);
          useGameStore.getState().setEconomyConfig(clean);
        }
      })
      .catch(() => {});

    loadPlayerState().then((loaded) => {
      if (!mounted) return;
      const normalized: HydratedPlayerState = {
        ...loaded,
        moneyInr: loaded.moneyInr ?? DEFAULT_PERSISTED_STATE.moneyInr ?? 15000,
        career: loaded.career ?? createDefaultCareerState(),
        customization: loaded.customization ?? {
          ...DEFAULT_VEHICLE_CUSTOMIZATION,
          ownedCosmetics: [...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics],
        },
        vehicleCondition: loaded.vehicleCondition ?? {
          fuelLiters: 68,
          tyrePressureTargetPsi: 30,
          components: createPristineComponents(30),
        },
        mobileSettings: { ...DEFAULT_MOBILE_SETTINGS, ...(loaded.mobileSettings ?? {}) },
        displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, ...(loaded.displaySettings ?? {}) },
      };
      setSavedState(normalized);
      setPreviewVehicleId(normalized.vehicleId || 'malabar-4x4-mk1');
      useGameStore.getState().hydrateFromStorage({
        vehicleId: normalized.vehicleId,
        odometerKm: normalized.odometerKm,
        moneyInr: normalized.moneyInr,
        discoveredLandmarks: normalized.discoveredLandmarks,
        timeOfDay: normalized.settings.timeOfDay,
        weather: normalized.settings.weather,
        cameraMode: normalized.settings.cameraMode,
        audioMuted: normalized.settings.audioMuted,
        audioVolume: normalized.settings.audioVolume,
        autoTimeCycle: normalized.settings.autoTimeCycle,
        touchControlsOverride: normalized.settings.touchControlsOverride,
        graphicsQuality: normalized.settings.graphicsQuality,
        lastPosition: normalized.lastPosition,
        lastYaw: normalized.lastYaw,
        vehicleCondition: normalized.vehicleCondition,
        career: normalized.career,
        customization: normalized.customization,
        mobileSettings: normalized.mobileSettings,
        displaySettings: normalized.displaySettings,
        analyticsConsent: normalized.analyticsConsent,
      });
    });

    return () => {
      mounted = false;
    };
  }, []);

  // Auto-dismiss transient garage notices
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(t);
  }, [notice]);

  const persistNext = (next: HydratedPlayerState) => {
    const stamped: HydratedPlayerState = { ...next, updatedAt: Date.now() };
    setSavedState(stamped);
    void savePlayerState(stamped);
    useGameStore.getState().hydrateFromStorage({
      vehicleId: stamped.vehicleId,
      odometerKm: stamped.odometerKm,
      moneyInr: stamped.moneyInr,
      discoveredLandmarks: stamped.discoveredLandmarks,
      timeOfDay: stamped.settings.timeOfDay,
      weather: stamped.settings.weather,
      cameraMode: stamped.settings.cameraMode,
      audioMuted: stamped.settings.audioMuted,
      audioVolume: stamped.settings.audioVolume,
      autoTimeCycle: stamped.settings.autoTimeCycle,
      touchControlsOverride: stamped.settings.touchControlsOverride,
      graphicsQuality: stamped.settings.graphicsQuality,
      lastPosition: stamped.lastPosition,
      lastYaw: stamped.lastYaw,
      vehicleCondition: stamped.vehicleCondition,
      career: stamped.career,
      customization: stamped.customization,
      mobileSettings: stamped.mobileSettings,
      displaySettings: stamped.displaySettings,
      analyticsConsent: stamped.analyticsConsent,
    });
  };

  const allCosmeticItems = useMemo(
    () => [
      ...PAINT_OPTIONS.map((p) => ({
        id: p.id,
        slot: 'paint' as const,
        group: 'Body Paints',
        name: p.name,
        description: p.description,
        priceInr: p.priceInr,
        swatch: p.hex,
      })),
      ...DECAL_OPTIONS.map((d) => ({
        id: d.id,
        slot: 'decal' as const,
        group: 'Liveries & Trim',
        name: d.name,
        description: d.description,
        priceInr: d.priceInr,
        swatch: d.hex,
      })),
      ...RIM_OPTIONS.map((r) => ({
        id: r.id,
        slot: 'rim' as const,
        group: 'Beadlock Rims',
        name: r.name,
        description: r.description,
        priceInr: r.priceInr,
        swatch: r.spokeHex,
      })),
      ...INTERIOR_THEME_OPTIONS.map((it) => ({
        id: it.id,
        slot: 'interior' as const,
        group: 'Cabin Themes',
        name: it.name,
        description: it.description,
        priceInr: it.priceInr,
        swatch: it.accentHex,
      })),
      ...HORN_OPTIONS.map((h) => ({
        id: h.id,
        slot: 'horn' as const,
        group: 'Air Horns',
        name: h.name,
        description: h.description,
        priceInr: h.priceInr,
        hornStyle: h.hornStyle,
      })),
      ...ACCESSORY_OPTIONS.map((a) => ({
        id: a.id,
        slot: a.key,
        group: 'Overland Accessories',
        name: a.name,
        description: a.description,
        priceInr: a.priceInr,
      })),
    ],
    []
  );

  const previewCfg = useMemo(
    () => getVehicleConfigById(previewVehicleId),
    [previewVehicleId]
  );
  const previewSpecs = useMemo(() => deriveVehicleSpecs(previewCfg), [previewCfg]);

  if (!savedState) {
    return (
      <div className="fixed inset-0 bg-[#0a0c10] text-zinc-200 flex flex-col items-center justify-center gap-3">
        <span className="font-display italic font-bold text-3xl tracking-wider">
          <span className="text-white">MUD</span>
          <span className="text-[#f97316]">LANDS</span>
        </span>
        <p className="font-mono text-xs tracking-[0.2em] uppercase text-zinc-400">
          Preparing 3D Garage Bay...
        </p>
      </div>
    );
  }

  const ownedVehicles = new Set(savedState.career.unlockedVehicles);
  const ownedCosmetics = new Set(savedState.customization.ownedCosmetics);
  const isPreviewOwned = ownedVehicles.has(previewCfg.id);
  const isPreviewActive = savedState.vehicleId === previewCfg.id;
  const activeCfg = getVehicleConfigById(savedState.vehicleId);
  const overallHealthPct = computeOverallHealthPercent(savedState.vehicleCondition.components);

  const repairQuote = buildBalancedRepairQuote(
    savedState.vehicleCondition.components,
    activeCfg.category,
    economyCfg
  );
  const missingFuelL = Math.max(
    0,
    activeCfg.fuelCapacityLiters - savedState.vehicleCondition.fuelLiters
  );
  const fuelTopUpCost =
    missingFuelL >= 1
      ? calculateFuelPurchaseCost(missingFuelL, activeCfg.fuelCapacityLiters, economyCfg)
      : 0;
  const fullServiceCost = repairQuote.totalCostInr + fuelTopUpCost;

  const remainingVehiclesCount = VEHICLE_CATALOG.filter((v) => !ownedVehicles.has(v.id)).length;
  const remainingCosmeticsCount = allCosmeticItems.filter((it) => !ownedCosmetics.has(it.id)).length;

  const handleSelectCarouselVehicle = (v: VehicleConfig) => {
    setPreviewVehicleId(v.id);
    // If already owned, immediately equip it as the active driving vehicle for seamless Wreckfest-style selection
    if (ownedVehicles.has(v.id) && savedState.vehicleId !== v.id) {
      persistNext({
        ...savedState,
        vehicleId: v.id,
        vehicleCondition: {
          ...savedState.vehicleCondition,
          fuelLiters: Math.min(
            v.fuelCapacityLiters,
            Math.max(savedState.vehicleCondition.fuelLiters, v.fuelCapacityLiters * 0.5)
          ),
        },
      });
    }
  };

  const handleBuyOrEquipVehicle = (v: VehicleConfig) => {
    const owned = ownedVehicles.has(v.id);
    if (owned) {
      setPreviewVehicleId(v.id);
      persistNext({
        ...savedState,
        vehicleId: v.id,
        vehicleCondition: {
          ...savedState.vehicleCondition,
          fuelLiters: Math.min(
            v.fuelCapacityLiters,
            Math.max(savedState.vehicleCondition.fuelLiters, v.fuelCapacityLiters * 0.5)
          ),
        },
      });
      setNotice({ text: `${v.name} equipped for driving.`, tone: 'ok' });
      return;
    }

    if (savedState.moneyInr < v.priceInr) {
      setNotice({
        text: `Need ${formatInr(v.priceInr)} to purchase ${v.name}. Complete Kerala contracts to earn more.`,
        tone: 'warn',
      });
      return;
    }

    const nextBalance = savedState.moneyInr - v.priceInr;
    setPreviewVehicleId(v.id);
    persistNext({
      ...savedState,
      moneyInr: nextBalance,
      vehicleId: v.id,
      vehicleCondition: {
        fuelLiters: v.fuelCapacityLiters,
        tyrePressureTargetPsi: 30,
        components: createPristineComponents(30),
      },
      career: {
        ...savedState.career,
        unlockedVehicles: [...savedState.career.unlockedVehicles, v.id],
        walletLedger: [
          {
            id: `led-${Date.now()}`,
            kind: 'vehicle_purchase' as const,
            label: `Purchased ${v.name}`,
            amountInr: -v.priceInr,
            balanceAfterInr: nextBalance,
            timestamp: Date.now(),
          },
          ...savedState.career.walletLedger,
        ].slice(0, 100),
      },
    });
    setNotice({
      text: `Purchased & equipped ${v.name} for ${formatInr(v.priceInr)}.`,
      tone: 'ok',
    });
  };

  const handleBuyOrEquipCosmetic = (item: (typeof allCosmeticItems)[number]) => {
    const owned = ownedCosmetics.has(item.id);
    if (!owned && savedState.moneyInr < item.priceInr) {
      setNotice({
        text: `Need ${formatInr(item.priceInr)} to unlock ${item.name}.`,
        tone: 'warn',
      });
      return;
    }
    const cost = owned ? 0 : item.priceInr;
    const nextBalance = savedState.moneyInr - cost;
    const nextCustom = {
      ...savedState.customization,
      ownedCosmetics: owned
        ? savedState.customization.ownedCosmetics
        : [...savedState.customization.ownedCosmetics, item.id],
    };

    if (item.slot === 'paint') nextCustom.paintId = item.id;
    else if (item.slot === 'decal') nextCustom.decalId = item.id;
    else if (item.slot === 'rim') nextCustom.rimId = item.id;
    else if (item.slot === 'interior') nextCustom.interiorThemeId = item.id;
    else if (item.slot === 'horn' && 'hornStyle' in item && item.hornStyle) {
      nextCustom.hornId = item.hornStyle;
    } else if (item.slot === 'roofRack') {
      nextCustom.roofRack = owned ? !savedState.customization.roofRack : true;
    } else if (item.slot === 'bullbarTrim') {
      nextCustom.bullbarTrim = owned ? !savedState.customization.bullbarTrim : true;
    }

    persistNext({
      ...savedState,
      moneyInr: nextBalance,
      customization: nextCustom,
    });
    setNotice({
      text: owned
        ? `Applied ${item.name} to ${activeCfg.name}.`
        : `Purchased & applied ${item.name} (${formatInr(cost)}).`,
      tone: 'ok',
    });
  };

  const handleOneClickService = () => {
    const paid = Math.min(savedState.moneyInr, fullServiceCost);
    const nextBalance = Math.max(0, savedState.moneyInr - paid);
    persistNext({
      ...savedState,
      moneyInr: nextBalance,
      vehicleCondition: {
        fuelLiters: activeCfg.fuelCapacityLiters,
        tyrePressureTargetPsi: 30,
        components: createPristineComponents(30),
      },
      career: {
        ...savedState.career,
        walletLedger:
          paid > 0
            ? [
                {
                  id: `led-${Date.now()}`,
                  kind: 'service' as const,
                  label: `Garage Full Service (${activeCfg.name})`,
                  amountInr: -paid,
                  balanceAfterInr: nextBalance,
                  timestamp: Date.now(),
                },
                ...savedState.career.walletLedger,
              ].slice(0, 100)
            : savedState.career.walletLedger,
      },
    });
    setNotice({
      text: `${activeCfg.name} fully repaired & fueled (${activeCfg.fuelCapacityLiters}L).`,
      tone: 'ok',
    });
  };

  const handleStartMissionFromGarage = (mission: MissionDefinition) => {
    onLaunchPlay({ mode: 'missions', missionId: mission.id });
  };

  const handleExportSave = async () => {
    try {
      const envelope = await exportSaveBackupEnvelope();
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mudlands-save-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setNotice({ text: 'Save backup JSON downloaded.', tone: 'ok' });
    } catch {
      setNotice({ text: 'Could not export save backup.', tone: 'warn' });
    }
  };

  const handleImportSave = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await importSaveBackupEnvelope(await file.text());
      if (!res.ok || !res.state) {
        setNotice({ text: res.error || 'Import failed.', tone: 'warn' });
      } else {
        const loaded = await loadPlayerState();
        const normalized: HydratedPlayerState = {
          ...loaded,
          moneyInr: loaded.moneyInr ?? 15000,
          career: loaded.career ?? createDefaultCareerState(),
          customization: loaded.customization ?? {
            ...DEFAULT_VEHICLE_CUSTOMIZATION,
            ownedCosmetics: [...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics],
          },
          vehicleCondition: loaded.vehicleCondition ?? {
            fuelLiters: 68,
            tyrePressureTargetPsi: 30,
            components: createPristineComponents(30),
          },
          mobileSettings: { ...DEFAULT_MOBILE_SETTINGS, ...(loaded.mobileSettings ?? {}) },
          displaySettings: { ...DEFAULT_DISPLAY_SETTINGS, ...(loaded.displaySettings ?? {}) },
        };
        persistNext(normalized);
        setPreviewVehicleId(normalized.vehicleId);
        setNotice({ text: 'Save backup restored cleanly.', tone: 'ok' });
      }
    } catch {
      setNotice({ text: 'Failed to read save backup file.', tone: 'warn' });
    }
    e.target.value = '';
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      setNotice({ text: 'Fullscreen is restricted in this browser frame.', tone: 'warn' });
    }
  };

  const isCosmeticEquipped = (item: (typeof allCosmeticItems)[number]) => {
    const c = savedState.customization;
    if (item.slot === 'paint') return c.paintId === item.id;
    if (item.slot === 'decal') return c.decalId === item.id;
    if (item.slot === 'rim') return c.rimId === item.id;
    if (item.slot === 'interior') return c.interiorThemeId === item.id;
    if (item.slot === 'horn' && 'hornStyle' in item) return c.hornId === item.hornStyle;
    if (item.slot === 'roofRack') return c.roofRack;
    if (item.slot === 'bullbarTrim') return c.bullbarTrim;
    return false;
  };

  const scrollCarousel = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const selectedLandmark =
    MUD01_LANDMARKS.find((l) => l.id === selectedLandmarkId) ?? MUD01_LANDMARKS[0];
  const nextXp = getNextLevelXpThreshold(savedState.career.level);
  const xpProgressPct = Math.min(100, Math.round((savedState.career.xp / Math.max(1, nextXp)) * 100));

  const specRows: Array<{ label: string; value: string; pct: number }> = [
    {
      label: 'Engine Power',
      value: `${previewSpecs.enginePowerHp} HP · ${previewSpecs.peakTorqueNm} Nm`,
      pct: previewSpecs.bars.enginePower,
    },
    {
      label: 'Maximum Speed',
      value: `${previewSpecs.maxSpeedKmh} km/h`,
      pct: previewSpecs.bars.maxSpeed,
    },
    {
      label: 'Acceleration',
      value: `${previewSpecs.accelerationMetric} m/s²`,
      pct: previewSpecs.bars.acceleration,
    },
    {
      label: 'Handling',
      value: `${previewSpecs.handlingDeg}° Lock · ${previewSpecs.wheelbaseM}m WB`,
      pct: previewSpecs.bars.handling,
    },
    {
      label: 'Suspension',
      value: `${previewSpecs.suspensionTravelCm} cm Travel`,
      pct: previewSpecs.bars.suspension,
    },
    {
      label: 'Durability',
      value: `${(previewSpecs.massKg / 1000).toFixed(2)}t · ${previewSpecs.cargoCapacityKg} kg Load`,
      pct: previewSpecs.bars.durability,
    },
  ];

  const topNavItems: Array<{ id: GarageTopTab; label: string }> = [
    { id: 'garage', label: 'GARAGE' },
    { id: 'career', label: 'CAREER' },
    { id: 'map', label: 'MAP' },
    { id: 'vehicles', label: 'VEHICLES' },
    { id: 'settings', label: 'SETTINGS' },
  ];

  const filteredFleetVehicles = VEHICLE_CATALOG.filter((v) => {
    const owned = ownedVehicles.has(v.id);
    if (fleetFilter === 'remaining') return !owned;
    if (fleetFilter === 'owned') return owned;
    return true;
  });

  const filteredCosmetics = allCosmeticItems.filter((it) => {
    const owned = ownedCosmetics.has(it.id);
    if (fleetFilter === 'remaining') return !owned;
    if (fleetFilter === 'owned') return owned;
    return true;
  });

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden bg-[#0a0c10] text-zinc-100 font-sans select-none">
      {/* FULL-SCREEN INTERACTIVE 3D GARAGE SHOWROOM */}
      <GarageShowroom3D
        vehicleCfg={previewCfg}
        customization={savedState.customization}
        isVehicleOwned={isPreviewOwned}
        cameraPreset={cameraPreset}
        presetVersion={presetVersion}
        autoSpin={autoSpin && activeTab === 'garage'}
      />

      {/* Subtle top & bottom edge vignette scrims so HUD text stays crisp without obscuring the 3D truck */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-24 z-10 bg-gradient-to-b from-black/80 via-black/35 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none fixed inset-x-0 bottom-0 h-44 z-10 bg-gradient-to-t from-black/90 via-black/45 to-transparent"
        aria-hidden="true"
      />

      {/* TOP NAVIGATION BAR (3-ZONE SHARP GAME HEADER) */}
      <header className="fixed top-0 inset-x-0 z-30 h-14 px-4 sm:px-7 bg-[#0b0e13]/92 border-b border-white/10 flex items-center justify-between gap-4">
        {/* Top-Left: MUDLANDS Logo */}
        <button
          type="button"
          onClick={() => setActiveTab('garage')}
          className="font-display italic font-bold text-xl sm:text-2xl tracking-[0.06em] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#f97316]"
        >
          <span className="text-white">MUD</span>
          <span className="text-[#f97316]">LANDS</span>
        </button>

        {/* Top-Center: GARAGE · CAREER · MAP · VEHICLES · SETTINGS */}
        <nav
          aria-label="Primary Game Navigation"
          className="flex items-center gap-1 sm:gap-2 overflow-x-auto no-scrollbar"
        >
          {topNavItems.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative px-2.5 sm:px-4 h-14 font-display text-xs sm:text-[13px] font-bold tracking-[0.14em] transition-colors whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'text-[#facc15] bg-white/[0.04]'
                    : 'text-zinc-300 hover:text-white hover:bg-white/[0.03]'
                }`}
              >
                {tab.label}
                {isActive && (
                  <span
                    className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#f97316] to-[#facc15]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Top-Right: Existing Driver Profile & Real Saved Currency */}
        <div className="flex items-center gap-4 shrink-0 tabular-nums">
          <div className="hidden md:flex items-center gap-2 text-xs text-zinc-300 font-mono whitespace-nowrap">
            <span className="text-zinc-400">DRIVER</span>
            <span className="text-white font-semibold">LVL {savedState.career.level}</span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span className="text-zinc-300">REP {savedState.career.reputation}</span>
          </div>
          <div className="px-3 py-1.5 bg-[#12161f] border border-white/15 font-mono text-xs sm:text-sm font-bold text-[#facc15] whitespace-nowrap">
            {formatInr(savedState.moneyInr)}
          </div>
        </div>
      </header>

      {/* TRANSIENT ACTION FEEDBACK TOAST */}
      {notice && (
        <div
          className={`fixed top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-2 border text-xs font-medium tracking-wide flex items-center gap-3 shadow-xl ${
            notice.tone === 'ok'
              ? 'bg-[#101815]/95 border-emerald-500/50 text-emerald-200'
              : 'bg-[#1c150e]/95 border-amber-500/60 text-amber-200'
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="text-zinc-400 hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 1: GARAGE SHOWCASE (DEFAULT FULL-SCREEN 3D OPENING INTERFACE)     */}
      {/* ===================================================================== */}
      {activeTab === 'garage' && (
        <>
          {/* LEFT VEHICLE INFORMATION PANEL */}
          <aside className="fixed top-20 left-4 sm:left-7 z-20 w-[290px] sm:w-[324px] max-h-[calc(100vh-14.5rem)] overflow-y-auto bg-[#0d1016]/90 border border-white/12 shadow-2xl">
            {/* Top Orange-Yellow Accent Hairline */}
            <div className="h-[3px] w-full bg-gradient-to-r from-[#f97316] via-[#facc15] to-transparent" />

            <div className="p-4 sm:p-5 space-y-4">
              {/* Vehicle Title & Real Status */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                  <span className="text-[#f97316] font-semibold tracking-wider uppercase">
                    {previewSpecs.categoryLabel}
                  </span>
                  <span className="tabular-nums">
                    {isPreviewActive
                      ? 'ACTIVE'
                      : isPreviewOwned
                        ? 'OWNED'
                        : formatInr(previewCfg.priceInr)}
                  </span>
                </div>
                <h1 className="font-display text-2xl font-bold tracking-wide text-white leading-tight">
                  {previewCfg.name}
                </h1>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {previewCfg.description}
                </p>
              </div>

              {/* 6 Real Physics-Derived Performance Bars */}
              <div className="space-y-2.5 pt-2 border-t border-white/10">
                {specRows.map((row) => (
                  <div key={row.label} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-[11px]">
                      <span className="font-display font-semibold tracking-[0.08em] uppercase text-zinc-300">
                        {row.label}
                      </span>
                      <span className="font-mono text-zinc-100 tabular-nums text-[11px]">
                        {row.value}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-white/10 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[#f97316] to-[#facc15] transition-transform duration-300 origin-left"
                        style={{ transform: `scaleX(${row.pct / 100})` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              {/* Live Saved Condition & Quick Actions */}
              <div className="pt-3 border-t border-white/10 space-y-2.5">
                {isPreviewActive && (
                  <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300 tabular-nums">
                    <span>
                      CONDITION{' '}
                      <strong className={overallHealthPct < 70 ? 'text-amber-400' : 'text-emerald-400'}>
                        {overallHealthPct}%
                      </strong>
                    </span>
                    <span>
                      FUEL{' '}
                      <strong className="text-white">
                        {savedState.vehicleCondition.fuelLiters.toFixed(0)}/{activeCfg.fuelCapacityLiters}L
                      </strong>
                    </span>
                  </div>
                )}

                {!isPreviewOwned ? (
                  <button
                    type="button"
                    onClick={() => handleBuyOrEquipVehicle(previewCfg)}
                    className={`w-full py-2.5 px-4 font-display text-xs font-bold tracking-[0.14em] uppercase flex items-center justify-center gap-2 transition-colors ${
                      savedState.moneyInr >= previewCfg.priceInr
                        ? 'bg-[#f97316] hover:bg-[#fb923c] text-zinc-950'
                        : 'bg-[#171b23] border border-white/15 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    {savedState.moneyInr < previewCfg.priceInr && <Lock className="w-3.5 h-3.5" />}
                    <span>BUY VEHICLE · {formatInr(previewCfg.priceInr)}</span>
                  </button>
                ) : !isPreviewActive ? (
                  <button
                    type="button"
                    onClick={() => handleBuyOrEquipVehicle(previewCfg)}
                    className="w-full py-2.5 px-4 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-[0.14em] uppercase transition-colors"
                  >
                    SELECT VEHICLE
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setQuickCustomizeOpen((v) => !v)}
                      className={`py-2 px-3 font-display text-[11px] font-bold tracking-[0.12em] uppercase border flex items-center justify-center gap-1.5 transition-colors ${
                        quickCustomizeOpen
                          ? 'bg-[#f97316] text-zinc-950 border-[#f97316]'
                          : 'bg-[#151922] hover:bg-[#1c222e] text-zinc-100 border-white/15'
                      }`}
                    >
                      <Palette className="w-3.5 h-3.5" />
                      <span>PAINT / TRIM</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (fullServiceCost > 0) {
                          handleOneClickService();
                        } else {
                          setActiveTab('vehicles');
                          setFleetSubTab('service');
                        }
                      }}
                      className={`py-2 px-3 font-display text-[11px] font-bold tracking-[0.12em] uppercase border flex items-center justify-center gap-1.5 transition-colors ${
                        fullServiceCost > 0
                          ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border-amber-400/50'
                          : 'bg-[#151922] hover:bg-[#1c222e] text-zinc-200 border-white/15'
                      }`}
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>
                        {fullServiceCost > 0
                          ? `SERVICE ${formatInr(Math.min(savedState.moneyInr, fullServiceCost))}`
                          : 'SERVICE BAY'}
                      </span>
                    </button>
                  </div>
                )}

                {/* Inline Live 3D Paint & Rim Quick Selector */}
                {quickCustomizeOpen && isPreviewActive && (
                  <div className="pt-3 border-t border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-display text-[11px] font-bold tracking-[0.12em] uppercase text-zinc-300">
                        Live Body Paint
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('vehicles');
                          setFleetSubTab('cosmetics');
                        }}
                        className="text-[11px] font-mono text-[#f97316] hover:text-[#facc15]"
                      >
                        All Parts →
                      </button>
                    </div>
                    <div className="grid grid-cols-6 gap-1.5">
                      {PAINT_OPTIONS.map((p) => {
                        const owned = ownedCosmetics.has(p.id);
                        const equipped = savedState.customization.paintId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            title={`${p.name} (${owned ? 'Owned' : formatInr(p.priceInr)})`}
                            onClick={() =>
                              handleBuyOrEquipCosmetic({
                                id: p.id,
                                slot: 'paint',
                                group: 'Body Paints',
                                name: p.name,
                                description: p.description,
                                priceInr: p.priceInr,
                                swatch: p.hex,
                              })
                            }
                            className={`relative h-7 border transition-transform hover:scale-105 ${
                              equipped
                                ? 'border-[#facc15] ring-1 ring-[#facc15]'
                                : 'border-white/25'
                            }`}
                            style={{ backgroundColor: p.hex }}
                          >
                            {!owned && (
                              <Lock className="w-2.5 h-2.5 text-white/90 absolute bottom-0.5 right-0.5 drop-shadow" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </aside>

          {/* RIGHT-TOP COMPACT 3D CAMERA INSPECTION CONTROLS */}
          <div className="fixed top-20 right-4 sm:right-7 z-20 hidden sm:flex flex-col items-end gap-2">
            <div className="flex items-center bg-[#0d1016]/88 border border-white/12">
              {(
                [
                  { id: 'hero', label: '3/4' },
                  { id: 'front', label: 'FRONT' },
                  { id: 'side', label: 'SIDE' },
                  { id: 'rear', label: 'REAR' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setCameraPreset(preset.id);
                    setPresetVersion((v) => v + 1);
                  }}
                  className={`px-3 py-1.5 font-display text-[11px] font-bold tracking-[0.12em] transition-colors ${
                    cameraPreset === preset.id
                      ? 'bg-[#f97316] text-zinc-950'
                      : 'text-zinc-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setAutoSpin((s) => !s)}
                title={autoSpin ? 'Pause Turntable Spin' : 'Resume Turntable Spin'}
                className={`px-2.5 py-1.5 border-l border-white/10 transition-colors ${
                  autoSpin ? 'text-[#facc15]' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] font-mono text-zinc-400 tracking-wide">
              Drag 360° to inspect · Scroll to zoom
            </p>
          </div>

          {/* BOTTOM DOCK: HORIZONTAL 7-VEHICLE CAROUSEL + START GAME BUTTON */}
          <footer className="fixed bottom-0 inset-x-0 z-20 px-4 sm:px-7 pb-4 pt-2 flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3">
            {/* Horizontal Vehicle Selection Strip */}
            <div className="flex-1 min-w-0 flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollCarousel(-1)}
                aria-label="Scroll vehicles left"
                className="hidden sm:flex w-8 h-[108px] bg-[#0e1218]/90 hover:bg-[#181e28] border border-white/12 items-center justify-center text-zinc-300 hover:text-white shrink-0 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div
                ref={carouselRef}
                className="flex-1 flex items-stretch gap-2.5 overflow-x-auto pb-0.5 scroll-smooth"
              >
                {VEHICLE_CATALOG.map((v) => {
                  const selected = previewCfg.id === v.id;
                  const active = savedState.vehicleId === v.id;
                  const owned = ownedVehicles.has(v.id);
                  const paintHex =
                    active && savedState.customization.paintId !== 'paint_olive_expedition'
                      ? (PAINT_OPTIONS.find((p) => p.id === savedState.customization.paintId)?.hex ??
                        v.defaultPaintHex)
                      : v.defaultPaintHex;

                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleSelectCarouselVehicle(v)}
                      className={`group relative w-[164px] sm:w-[178px] shrink-0 text-left transition-colors border ${
                        selected
                          ? 'bg-[#171c25]/95 border-[#facc15]'
                          : 'bg-[#0e1117]/90 border-white/12 hover:border-white/30'
                      }`}
                    >
                      {selected && (
                        <span
                          className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-[#f97316] to-[#facc15]"
                          aria-hidden="true"
                        />
                      )}
                      <div className="px-2.5 pt-2 pb-2 flex flex-col justify-between h-[108px]">
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                          <span className="text-zinc-400 truncate">{v.code}</span>
                          <span
                            className={`font-semibold whitespace-nowrap ${
                              active
                                ? 'text-[#facc15]'
                                : owned
                                  ? 'text-emerald-400'
                                  : 'text-zinc-400'
                            }`}
                          >
                            {active ? 'ACTIVE' : owned ? 'OWNED' : formatInr(v.priceInr)}
                          </span>
                        </div>

                        <VehicleSilhouetteSvg
                          category={v.category}
                          paintHex={paintHex}
                          className="w-full h-12 my-0.5"
                        />

                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={`font-display text-xs font-bold tracking-wide truncate ${
                              selected ? 'text-white' : 'text-zinc-200 group-hover:text-white'
                            }`}
                          >
                            {v.name}
                          </span>
                          {!owned && <Lock className="w-3 h-3 text-zinc-500 shrink-0" />}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => scrollCarousel(1)}
                aria-label="Scroll vehicles right"
                className="hidden sm:flex w-8 h-[108px] bg-[#0e1218]/90 hover:bg-[#181e28] border border-white/12 items-center justify-center text-zinc-300 hover:text-white shrink-0 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Bottom-Right: Bold Sharp Rectangular START GAME Button */}
            <div className="shrink-0 flex items-stretch gap-2">
              <button
                type="button"
                onClick={onStartGame}
                className="w-full lg:w-[236px] h-[56px] lg:h-[108px] px-6 bg-gradient-to-br from-[#f97316] to-[#ea580c] hover:from-[#fb923c] hover:to-[#f97316] text-zinc-950 font-display font-bold tracking-[0.16em] uppercase flex flex-col items-center justify-center gap-1 border border-[#facc15]/70 shadow-2xl transition-colors"
              >
                <span className="flex items-center gap-2 text-lg sm:text-xl">
                  <Play className="w-5 h-5 fill-current" />
                  <span>START GAME</span>
                </span>
                <span className="font-mono text-[10px] font-semibold tracking-wider text-zinc-950/80 uppercase">
                  {activeCfg.code} READY
                </span>
              </button>
            </div>
          </footer>
        </>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: CAREER & KERALA CARGO CONTRACTS                                */}
      {/* ===================================================================== */}
      {activeTab === 'career' && (
        <section className="fixed inset-x-4 sm:inset-x-8 top-20 bottom-6 z-20 max-w-6xl mx-auto bg-[#0c0f15]/94 border border-white/14 flex flex-col overflow-hidden shadow-2xl">
          <div className="h-[3px] w-full bg-gradient-to-r from-[#f97316] to-[#facc15]" />
          <div className="px-6 py-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold tracking-[0.1em] uppercase text-white">
                Driver Career &amp; Kerala Contracts
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Level {savedState.career.level} · {savedState.career.xp} / {nextXp} XP · Reputation{' '}
                {savedState.career.reputation} · {savedState.odometerKm.toFixed(1)} km driven
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="w-40">
                <div className="flex justify-between text-[10px] font-mono text-zinc-400 mb-1">
                  <span>RANK PROGRESS</span>
                  <span>{xpProgressPct}%</span>
                </div>
                <div className="h-1.5 bg-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-[#f97316] to-[#facc15]"
                    style={{ width: `${xpProgressPct}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => onLaunchPlay({ mode: 'career' })}
                className="px-4 py-2 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-[0.14em] uppercase whitespace-nowrap"
              >
                ENTER CAREER DRIVE
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {PHASE14_MISSIONS.map((m) => {
              const completed = savedState.career.completedMissionIds.includes(m.id);
              const unlocked = savedState.career.level >= m.requiredLevel;
              return (
                <article
                  key={m.id}
                  className="bg-[#12161e] border border-white/10 p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                      <span className="text-[#f97316]">
                        CONTRACT #{String(m.number).padStart(2, '0')} · {m.difficulty.toUpperCase()}
                      </span>
                      <span className="text-[#facc15] font-bold tabular-nums">
                        {formatInr(m.baseRewardInr)} · +{m.xpReward} XP
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-white">
                      {m.title}
                      {completed && (
                        <span className="ml-2 text-xs font-mono text-emerald-400">COMPLETED</span>
                      )}
                    </h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">{m.description}</p>
                    <p className="text-[11px] font-mono text-zinc-300 pt-1">
                      {m.pickup.name} → {m.delivery.name} · Mud Zone: {m.muddySectionName}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/8">
                    <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                      {m.cargoWeightKg.toLocaleString()} kg · {Math.round(m.timeLimitSec / 60)}m limit
                      {m.usesTollHighway ? ' · NH-66 Toll' : ''}
                    </span>
                    <button
                      type="button"
                      disabled={!unlocked}
                      onClick={() => handleStartMissionFromGarage(m)}
                      className={`px-3.5 py-1.5 font-display text-[11px] font-bold tracking-[0.12em] uppercase transition-colors ${
                        unlocked
                          ? 'bg-[#f97316] hover:bg-[#fb923c] text-zinc-950'
                          : 'bg-white/5 text-zinc-500 cursor-not-allowed'
                      }`}
                    >
                      {unlocked ? 'LAUNCH CONTRACT' : `REQUIRES LVL ${m.requiredLevel}`}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: FULL 14-DISTRICT KERALA MAP + MUD-01 VILLAGE VALLEY MAP        */}
      {/* ===================================================================== */}
      {activeTab === 'map' && (
        <section className="fixed inset-x-4 sm:inset-x-8 top-20 bottom-6 z-20 max-w-6xl mx-auto bg-[#0c0f15]/94 border border-white/14 flex flex-col overflow-hidden shadow-2xl">
          <div className="px-4 py-2.5 border-b border-white/10 bg-[#10151f] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-1 bg-[#0a0e14] border border-white/12 p-1">
              <button
                type="button"
                onClick={() => setMapViewMode('kerala')}
                className={`px-3 py-1.5 font-display text-xs font-bold tracking-[0.1em] uppercase transition-colors ${
                  mapViewMode === 'kerala'
                    ? 'bg-[#f97316] text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                ALL 14 KERALA DISTRICTS (REAL OSM/DEM)
              </button>
              <button
                type="button"
                onClick={() => setMapViewMode('mud01')}
                className={`px-3 py-1.5 font-display text-xs font-bold tracking-[0.1em] uppercase transition-colors ${
                  mapViewMode === 'mud01'
                    ? 'bg-[#f97316] text-zinc-950'
                    : 'text-zinc-300 hover:text-white'
                }`}
              >
                MUD-01 VILLAGE VALLEY HUB
              </button>
            </div>

            {mapViewMode === 'mud01' && (
              <button
                type="button"
                onClick={() => onLaunchPlay({ mode: 'map', landmarkId: selectedLandmark.id })}
                className="px-4 py-1.5 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-[0.12em] uppercase flex items-center gap-2"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>SET GPS &amp; DRIVE</span>
              </button>
            )}
          </div>

          {mapViewMode === 'kerala' ? (
            <div className="flex-1 min-h-0 overflow-hidden">
              <KeralaFullMapModal
                mode="embedded"
                onDeployAndLaunch={(lat, lon, label) =>
                  onLaunchPlay({ mode: 'kerala_deploy', lat, lon, label })
                }
                onLaunchMud01={() => onLaunchPlay({ mode: 'free_drive' })}
              />
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Interactive SVG Valley Map */}
            <div className="lg:col-span-7 bg-[#090c10] border border-white/10 p-3 flex flex-col">
              <svg viewBox="-200 -180 400 320" className="w-full flex-1 min-h-[280px]">
                {/* Terrain contours */}
                <rect x="-200" y="-180" width="400" height="320" fill="#0d1310" />
                {/* Monsoon Creek river */}
                <path
                  d="M-190 -96 Q-80 -106 0 -102 T190 -88"
                  fill="none"
                  stroke="#1d4ed8"
                  strokeWidth="12"
                  opacity="0.55"
                />
                {/* Paddy Mud Bog */}
                <ellipse cx="56" cy="-48" rx="34" ry="22" fill="#452713" opacity="0.82" />
                {/* NH-66 National Highway */}
                <line x1="-190" y1="68" x2="190" y2="68" stroke="#334155" strokeWidth="9" />
                <line
                  x1="-190"
                  y1="68"
                  x2="190"
                  y2="68"
                  stroke="#facc15"
                  strokeWidth="1"
                  strokeDasharray="6 6"
                />
                {/* SH-17 North-South village highway */}
                <line x1="0" y1="95" x2="0" y2="-102" stroke="#475569" strokeWidth="6" />
                {/* Off-road mud loop */}
                <path
                  d="M0 -18 L56 -48 L92 -74 L132 -8 L148 36 L126 68"
                  fill="none"
                  stroke="#7c4a21"
                  strokeWidth="4"
                />
                {/* Quarry & Granite mountain climb */}
                <path
                  d="M0 -84 L-74 -82 L-74 -36 M-74 -82 L-78 -138"
                  fill="none"
                  stroke="#9a3412"
                  strokeWidth="3.5"
                />

                {/* Real Landmarks */}
                {MUD01_LANDMARKS.map((lm) => {
                  const isSelected = lm.id === selectedLandmark.id;
                  const discovered = savedState.discoveredLandmarks.includes(lm.id);
                  return (
                    <g
                      key={lm.id}
                      onClick={() => setSelectedLandmarkId(lm.id)}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <circle
                          cx={lm.x}
                          cy={lm.z}
                          r={14}
                          fill="none"
                          stroke="#facc15"
                          strokeWidth="2"
                        />
                      )}
                      <circle
                        cx={lm.x}
                        cy={lm.z}
                        r={isSelected ? 7 : 5}
                        fill={isSelected ? '#f97316' : discovered ? '#10b981' : '#94a3b8'}
                        stroke="#090c10"
                        strokeWidth="1.5"
                      />
                      <text
                        x={lm.x}
                        y={lm.z - 10}
                        textAnchor="middle"
                        fill={isSelected ? '#facc15' : '#cbd5e1'}
                        fontSize="7.5"
                        fontFamily="monospace"
                      >
                        {lm.name.split(' ').slice(0, 2).join(' ')}
                      </text>
                    </g>
                  );
                })}
              </svg>
              <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-zinc-400">
                <span>NH-66 Highway · SH-17 · Monsoon Creek · Paddy Mud Bog</span>
                <span>480m × 480m Kerala Valley</span>
              </div>
            </div>

            {/* Selected Landmark Details + Region Directory */}
            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="bg-[#12161e] border border-white/12 p-4 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="text-[#f97316] uppercase">
                    SURFACE · {selectedLandmark.surfaceHint.replace('_', ' ')}
                  </span>
                  <span className="text-zinc-400">
                    {savedState.discoveredLandmarks.includes(selectedLandmark.id)
                      ? 'DISCOVERED'
                      : 'UNEXPLORED'}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-white">
                  {selectedLandmark.name}
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  {selectedLandmark.description}
                </p>
              </div>

              <div className="bg-[#12161e] border border-white/10 p-4 flex-1 overflow-y-auto space-y-2">
                <h4 className="font-display text-xs font-bold tracking-[0.14em] uppercase text-zinc-300">
                  Kerala Valley Landmarks
                </h4>
                <div className="space-y-1">
                  {MUD01_LANDMARKS.map((lm) => {
                    const active = lm.id === selectedLandmark.id;
                    const discovered = savedState.discoveredLandmarks.includes(lm.id);
                    return (
                      <button
                        key={lm.id}
                        type="button"
                        onClick={() => setSelectedLandmarkId(lm.id)}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between border transition-colors ${
                          active
                            ? 'bg-[#1a202c] border-[#f97316] text-white'
                            : 'bg-[#0d1016] border-white/8 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <span className="font-medium truncate">{lm.name}</span>
                        <span className="font-mono text-[10px] text-zinc-400 shrink-0 ml-2">
                          {discovered ? 'VISITED' : 'LOCKED GPS'}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-3 border-t border-white/10 space-y-1.5">
                  <h4 className="font-display text-xs font-bold tracking-[0.14em] uppercase text-zinc-400">
                    Expansion Regions
                  </h4>
                  {REGION_LIST.filter((r) => r.status !== 'playable').map((reg) => (
                    <div
                      key={reg.id}
                      className="flex items-center justify-between text-[11px] font-mono text-zinc-400"
                    >
                      <span>
                        {reg.id} · {reg.name}
                      </span>
                      <span className="text-zinc-500">PLANNED</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            </div>
          )}
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: VEHICLES DEALERSHIP, CUSTOMIZATION PARTS & 1-CLICK SERVICE     */}
      {/* ===================================================================== */}
      {activeTab === 'vehicles' && (
        <section className="fixed inset-x-4 sm:inset-x-8 top-20 bottom-6 z-20 max-w-6xl mx-auto bg-[#0c0f15]/94 border border-white/14 flex flex-col overflow-hidden shadow-2xl">
          <div className="h-[3px] w-full bg-gradient-to-r from-[#f97316] to-[#facc15]" />
          <div className="px-6 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 bg-[#12161e] border border-white/10 p-1">
              {(
                [
                  { id: 'vehicles', label: `FLEET (${remainingVehiclesCount} TO BUY)` },
                  { id: 'cosmetics', label: `PARTS & PAINT (${remainingCosmeticsCount} LEFT)` },
                  { id: 'service', label: '1-CLICK SERVICE BAY' },
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setFleetSubTab(sub.id)}
                  className={`px-3.5 py-1.5 font-display text-xs font-bold tracking-[0.1em] uppercase transition-colors ${
                    fleetSubTab === sub.id
                      ? 'bg-[#f97316] text-zinc-950'
                      : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {fleetSubTab !== 'service' && (
              <div className="flex items-center gap-1 bg-[#12161e] border border-white/10 p-1 text-xs">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'remaining', label: 'Remaining' },
                    { id: 'owned', label: 'Owned' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFleetFilter(f.id)}
                    className={`px-3 py-1 font-mono text-[11px] uppercase transition-colors ${
                      fleetFilter === f.id
                        ? 'bg-white/15 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-5">
            {fleetSubTab === 'vehicles' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredFleetVehicles.map((v) => {
                  const owned = ownedVehicles.has(v.id);
                  const active = savedState.vehicleId === v.id;
                  const specs = deriveVehicleSpecs(v);
                  const canAfford = savedState.moneyInr >= v.priceInr;
                  return (
                    <article
                      key={v.id}
                      className={`bg-[#11151d] border p-4 flex flex-col justify-between gap-3 ${
                        active ? 'border-[#facc15]' : 'border-white/10'
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="bg-[#0a0d12] border border-white/8 p-3">
                          <VehicleSilhouetteSvg category={v.category} paintHex={v.defaultPaintHex} />
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                          <span>{specs.categoryLabel}</span>
                          <span className="text-[#facc15] font-semibold">
                            {active ? 'ACTIVE' : owned ? 'OWNED' : formatInr(v.priceInr)}
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-bold text-white">{v.name}</h3>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono text-zinc-300 tabular-nums pt-1 border-t border-white/8">
                          <span>{specs.enginePowerHp} HP · {specs.peakTorqueNm} Nm</span>
                          <span>Top {specs.maxSpeedKmh} km/h</span>
                          <span>Mass {v.massKg.toLocaleString()} kg</span>
                          <span>Cargo {v.cargoCapacityKg.toLocaleString()} kg</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewVehicleId(v.id);
                            setActiveTab('garage');
                          }}
                          className="px-3 py-2 bg-[#191f2a] hover:bg-[#232b3a] border border-white/12 text-xs font-display font-bold tracking-wider uppercase text-zinc-200"
                        >
                          3D VIEW
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBuyOrEquipVehicle(v)}
                          className={`flex-1 py-2 px-3 font-display text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-1.5 ${
                            active
                              ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-300'
                              : owned
                                ? 'bg-white/10 hover:bg-[#f97316] hover:text-zinc-950 text-white'
                                : canAfford
                                  ? 'bg-[#f97316] hover:bg-[#fb923c] text-zinc-950'
                                  : 'bg-[#171b23] border border-white/10 text-zinc-400'
                          }`}
                        >
                          {active ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>EQUIPPED</span>
                            </>
                          ) : owned ? (
                            <span>EQUIP</span>
                          ) : (
                            <>
                              {!canAfford && <Lock className="w-3.5 h-3.5" />}
                              <span>BUY · {formatInr(v.priceInr)}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {fleetSubTab === 'cosmetics' && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredCosmetics.map((item) => {
                  const owned = ownedCosmetics.has(item.id);
                  const equipped = isCosmeticEquipped(item);
                  const canAfford = savedState.moneyInr >= item.priceInr;
                  return (
                    <div
                      key={item.id}
                      className={`bg-[#11151d] border p-4 flex flex-col justify-between gap-3 ${
                        equipped ? 'border-[#facc15]' : 'border-white/10'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                          <span>{item.group}</span>
                          <span>
                            {owned ? (equipped ? 'EQUIPPED' : 'OWNED') : formatInr(item.priceInr)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          {'swatch' in item && item.swatch ? (
                            <span
                              className="w-5 h-5 border border-white/30 shrink-0"
                              style={{ backgroundColor: item.swatch }}
                            />
                          ) : item.slot === 'horn' ? (
                            <Megaphone className="w-4 h-4 text-[#f97316] shrink-0" />
                          ) : (
                            <Palette className="w-4 h-4 text-[#f97316] shrink-0" />
                          )}
                          <h3 className="font-display text-sm font-bold text-white">{item.name}</h3>
                        </div>
                        <p className="text-xs text-zinc-400">{item.description}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {item.slot === 'horn' && 'hornStyle' in item && item.hornStyle && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.unlock();
                              soundEngine.setHorn(true, item.hornStyle);
                              window.setTimeout(() => soundEngine.setHorn(false, item.hornStyle), 420);
                            }}
                            className="px-2.5 py-1.5 bg-white/8 hover:bg-white/15 text-[11px] font-mono uppercase text-zinc-200"
                          >
                            Test
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleBuyOrEquipCosmetic(item)}
                          className={`flex-1 py-1.5 px-3 font-display text-xs font-bold tracking-wider uppercase ${
                            equipped
                              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                              : owned
                                ? 'bg-white/10 hover:bg-[#f97316] hover:text-zinc-950 text-white'
                                : canAfford
                                  ? 'bg-[#f97316] hover:bg-[#fb923c] text-zinc-950'
                                  : 'bg-[#171b23] border border-white/10 text-zinc-400'
                          }`}
                        >
                          {equipped ? 'EQUIPPED' : owned ? 'EQUIP' : `BUY · ${formatInr(item.priceInr)}`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {fleetSubTab === 'service' && (
              <div className="bg-[#11151d] border border-white/12 p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-white uppercase tracking-wide">
                      1-Click Pre-Drive Service &amp; Fuel Bay · {activeCfg.name}
                    </h3>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Restore engine, radiator, gearbox, brakes, punctured tyres &amp; fill diesel tank.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOneClickService}
                    className="px-5 py-2.5 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-[0.14em] uppercase flex items-center gap-2"
                  >
                    <Wrench className="w-4 h-4" />
                    <span>
                      {fullServiceCost > 0
                        ? `1-CLICK SERVICE · ${formatInr(Math.min(savedState.moneyInr, fullServiceCost))}`
                        : 'ALL SYSTEMS 100% READY'}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 bg-[#0a0d12] border border-white/10">
                    <p className="text-zinc-400">OVERALL HEALTH</p>
                    <p className="text-base font-bold text-white mt-0.5">{overallHealthPct}%</p>
                  </div>
                  <div className="p-3 bg-[#0a0d12] border border-white/10">
                    <p className="text-zinc-400">REPAIR QUOTE</p>
                    <p className="text-base font-bold text-white mt-0.5">
                      {formatInr(repairQuote.totalCostInr)}
                    </p>
                  </div>
                  <div className="p-3 bg-[#0a0d12] border border-white/10">
                    <p className="text-zinc-400">DIESEL TANK</p>
                    <p className="text-base font-bold text-white mt-0.5">
                      {savedState.vehicleCondition.fuelLiters.toFixed(0)} / {activeCfg.fuelCapacityLiters} L
                    </p>
                  </div>
                  <div className="p-3 bg-[#0a0d12] border border-[#f97316]/40">
                    <p className="text-[#f97316]">TOTAL SERVICE</p>
                    <p className="text-base font-bold text-[#facc15] mt-0.5">
                      {formatInr(fullServiceCost)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: REAL GAME SETTINGS (PERSISTED TO INDEXEDDB)                    */}
      {/* ===================================================================== */}
      {activeTab === 'settings' && (
        <section className="fixed inset-x-4 sm:inset-x-8 top-20 bottom-6 z-20 max-w-4xl mx-auto bg-[#0c0f15]/95 border border-white/14 flex flex-col overflow-hidden shadow-2xl">
          <div className="h-[3px] w-full bg-gradient-to-r from-[#f97316] to-[#facc15]" />
          <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold tracking-[0.12em] uppercase text-white">
              Game &amp; Simulator Settings
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('garage')}
              className="px-3 py-1.5 bg-white/8 hover:bg-white/15 font-display text-xs font-bold tracking-wider uppercase text-zinc-200"
            >
              Back to Garage
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm">
            {/* Graphics & Display */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#12161e] border border-white/10 p-4 space-y-2.5">
                <p className="font-display text-xs font-bold tracking-[0.12em] uppercase text-zinc-200">
                  Graphics Quality
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() =>
                        persistNext({
                          ...savedState,
                          settings: { ...savedState.settings, graphicsQuality: q },
                        })
                      }
                      className={`py-2 font-display text-xs font-bold uppercase border ${
                        savedState.settings.graphicsQuality === q
                          ? 'bg-[#f97316] text-zinc-950 border-[#facc15]'
                          : 'bg-[#0b0e13] text-zinc-300 border-white/10 hover:border-white/25'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#12161e] border border-white/10 p-4 space-y-2.5">
                <p className="font-display text-xs font-bold tracking-[0.12em] uppercase text-zinc-200">
                  FPS Limit Cap
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {([0, 30, 45, 60] as const).map((cap) => (
                    <button
                      key={cap}
                      type="button"
                      onClick={() =>
                        persistNext({
                          ...savedState,
                          mobileSettings: { ...savedState.mobileSettings, fpsLimit: cap },
                        })
                      }
                      className={`py-2 font-mono text-xs font-bold border ${
                        savedState.mobileSettings.fpsLimit === cap
                          ? 'bg-[#f97316] text-zinc-950 border-[#facc15]'
                          : 'bg-[#0b0e13] text-zinc-300 border-white/10'
                      }`}
                    >
                      {cap === 0 ? 'MAX' : cap}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Audio */}
            <div className="bg-[#12161e] border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-bold tracking-[0.12em] uppercase text-zinc-200">
                  Master Engine &amp; World Audio
                </span>
                <button
                  type="button"
                  onClick={() =>
                    persistNext({
                      ...savedState,
                      settings: {
                        ...savedState.settings,
                        audioMuted: !savedState.settings.audioMuted,
                      },
                    })
                  }
                  className="px-3 py-1 bg-[#0b0e13] border border-white/12 text-xs font-mono flex items-center gap-1.5"
                >
                  {savedState.settings.audioMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-red-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#f97316]" />
                  )}
                  <span>
                    {savedState.settings.audioMuted
                      ? 'MUTED'
                      : `${Math.round(savedState.settings.audioVolume * 100)}%`}
                  </span>
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={savedState.settings.audioVolume}
                onChange={(e) =>
                  persistNext({
                    ...savedState,
                    settings: { ...savedState.settings, audioVolume: Number(e.target.value) },
                  })
                }
                className="w-full accent-[#f97316]"
              />
            </div>

            {/* Controls & Display */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#12161e] border border-white/10 p-4 space-y-2.5">
                <p className="font-display text-xs font-bold tracking-[0.12em] uppercase text-zinc-200">
                  Touch Controls Mode
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['auto', 'on', 'off'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        persistNext({
                          ...savedState,
                          settings: { ...savedState.settings, touchControlsOverride: m },
                        })
                      }
                      className={`py-2 font-mono text-xs uppercase font-bold border ${
                        savedState.settings.touchControlsOverride === m
                          ? 'bg-[#f97316] text-zinc-950 border-[#facc15]'
                          : 'bg-[#0b0e13] text-zinc-300 border-white/10'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-[#12161e] border border-white/10 p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="font-display text-xs font-bold tracking-[0.12em] uppercase text-zinc-200">
                    Fullscreen Display
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Immersive edge-to-edge PC mode
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void toggleFullscreen()}
                  className="px-3.5 py-2 bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-display font-bold uppercase flex items-center gap-1.5 whitespace-nowrap"
                >
                  {isFullscreen ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5" />
                      <span>Windowed</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Fullscreen</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Save Backup Transfer */}
            <div className="bg-[#12161e] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-display text-xs font-bold tracking-[0.12em] uppercase text-zinc-200">
                  Local Save Data Backup (IndexedDB)
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Export or restore your vehicles, wallet, landmarks, and career progress.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportSave()}
                  className="px-3.5 py-2 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-wider uppercase flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 bg-[#0b0e13] hover:bg-white/10 border border-white/15 text-zinc-200 font-display text-xs font-bold tracking-wider uppercase flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Import Save</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={(e) => void handleImportSave(e)}
                  className="hidden"
                />
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

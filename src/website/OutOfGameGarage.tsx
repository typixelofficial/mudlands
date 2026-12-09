import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Fuel,
  IndianRupee,
  Lock,
  Megaphone,
  Palette,
  Play,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Wrench,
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
import type { EconomyConfig } from '../types/platform';
import {
  DEFAULT_PERSISTED_STATE,
  loadPlayerState,
  savePlayerState,
} from '../storage/indexedDb';
import {
  createDefaultCareerState,
  createPristineComponents,
  type PersistedPlayerState,
  type VehicleCategory,
} from '../types/game';
import { DEFAULT_VEHICLE_CUSTOMIZATION } from '../types/platform';
import { useGameStore } from '../store/useGameStore';
import { soundEngine } from '../audio/soundEngine';

type HydratedGarageState = PersistedPlayerState & {
  moneyInr: number;
  career: NonNullable<PersistedPlayerState['career']>;
  customization: NonNullable<PersistedPlayerState['customization']>;
  vehicleCondition: NonNullable<PersistedPlayerState['vehicleCondition']>;
};

interface OutOfGameGarageProps {
  onNavigate: (path: string) => void;
}

type GarageTab = 'vehicles' | 'items' | 'service';
type ItemFilter = 'all' | 'remaining' | 'owned';

function formatInr(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString('en-IN')}`;
}

/** Realistic side-profile technical vector preview for each of the 7 vehicle classes */
function VehicleProfileSilhouette({
  category,
  paintHex,
}: {
  category: VehicleCategory;
  paintHex: string;
}) {
  return (
    <svg viewBox="0 0 260 110" className="w-full h-24" aria-hidden="true">
      {/* Ground contact shadow */}
      <ellipse cx="130" cy="96" rx="108" ry="6" fill="rgba(0,0,0,0.48)" />

      {category === 'jeep_4x4' && (
        <g>
          <path d="M44 68 L48 44 L86 42 L106 24 L178 24 L188 46 L210 50 L214 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <path d="M110 29 L142 29 L142 45 L97 45 Z" fill="#1e293b" />
          <path d="M148 29 L174 29 L181 45 L148 45 Z" fill="#1e293b" />
          <rect x="34" y="60" width="14" height="12" rx="2" fill="#334155" />
          <rect x="208" y="62" width="12" height="10" rx="2" fill="#334155" />
          <rect x="108" y="18" width="68" height="4" rx="1" fill="#475569" />
          <circle cx="80" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="80" cy="76" r="9" fill="#64748b" />
          <circle cx="182" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="182" cy="76" r="9" fill="#64748b" />
        </g>
      )}

      {category === 'pickup_truck' && (
        <g>
          <path d="M36 68 L40 44 L86 41 L108 23 L148 23 L152 46 L222 46 L224 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <path d="M111 28 L143 28 L146 44 L96 44 Z" fill="#1e293b" />
          <path d="M154 27 L166 27 L176 46 L154 46" fill="none" stroke="#cbd5e1" strokeWidth="3.5" />
          <rect x="28" y="61" width="14" height="10" rx="2" fill="#334155" />
          <circle cx="76" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="76" cy="76" r="9" fill="#94a3b8" />
          <circle cx="188" cy="76" r="19" fill="#111317" stroke="#334155" strokeWidth="3" />
          <circle cx="188" cy="76" r="9" fill="#94a3b8" />
        </g>
      )}

      {category === 'tractor' && (
        <g>
          {/* Tapered tractor engine hood */}
          <path d="M52 60 L56 36 L132 34 L138 62 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          {/* Tall exhaust stack */}
          <rect x="86" y="12" width="6" height="25" rx="2" fill="#334155" />
          {/* ROPS canopy frame */}
          <path d="M138 56 L142 18 L196 18 L194 56" fill="none" stroke="#1e293b" strokeWidth="4" />
          <rect x="136" y="14" width="66" height="6" rx="2" fill={paintHex} />
          {/* Front iron weights & rear mudguard */}
          <rect x="38" y="48" width="16" height="16" rx="2" fill="#334155" />
          <path d="M148 56 Q178 36 206 58" fill="none" stroke={paintHex} strokeWidth="7" />
          {/* Smaller front tyre + oversized agricultural rear tyre */}
          <circle cx="74" cy="78" r="16" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="74" cy="78" r="7" fill="#e2e8f0" />
          <circle cx="176" cy="71" r="24" fill="#111317" stroke="#475569" strokeWidth="4" />
          <circle cx="176" cy="71" r="11" fill="#eab308" />
        </g>
      )}

      {category === 'flatbed_truck' && (
        <g>
          {/* Cab-over commercial truck cab */}
          <path d="M36 68 L38 24 L94 24 L98 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <rect x="43" y="30" width="38" height="18" rx="2" fill="#1e293b" />
          {/* Heavy steel flatbed deck & headboard */}
          <rect x="98" y="54" width="132" height="14" fill="#475569" stroke="#0f172a" strokeWidth="2" />
          <rect x="98" y="28" width="7" height="30" fill="#64748b" />
          <rect x="106" y="68" width="52" height="9" rx="2" fill="#1e293b" />
          <circle cx="68" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="68" cy="76" r="9" fill="#cbd5e1" />
          <circle cx="192" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="192" cy="76" r="9" fill="#cbd5e1" />
        </g>
      )}

      {category === 'recovery_truck' && (
        <g>
          <path d="M38 68 L40 24 L96 24 L100 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <rect x="45" y="30" width="38" height="18" rx="2" fill="#1e293b" />
          {/* Amber strobe bar */}
          <rect x="54" y="17" width="30" height="6" rx="2" fill="#f59e0b" />
          {/* Utility tool lockers */}
          <rect x="100" y="46" width="118" height="22" fill={paintHex} stroke="#0f172a" strokeWidth="2" />
          {/* Hydraulic wrecker boom & cable */}
          <path d="M126 48 L216 18 L220 26 L138 56 Z" fill="#334155" stroke="#0f172a" strokeWidth="2" />
          <line x1="216" y1="24" x2="216" y2="54" stroke="#e2e8f0" strokeWidth="2" />
          <circle cx="70" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="70" cy="76" r="9" fill="#eab308" />
          <circle cx="186" cy="76" r="19" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="186" cy="76" r="9" fill="#eab308" />
        </g>
      )}

      {category === 'log_truck' && (
        <g>
          <path d="M34 68 L38 24 L94 24 L98 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <rect x="42" y="30" width="38" height="18" rx="2" fill="#1e293b" />
          {/* Twin vertical exhausts */}
          <rect x="96" y="14" width="5" height="44" fill="#94a3b8" />
          {/* Steel logging frame & red stanchions */}
          <rect x="98" y="56" width="134" height="12" fill="#334155" />
          <rect x="122" y="20" width="6" height="40" fill="#dc2626" />
          <rect x="206" y="20" width="6" height="40" fill="#dc2626" />
          {/* Teak logs */}
          <rect x="108" y="42" width="120" height="12" rx="4" fill="#6b4226" />
          <rect x="112" y="30" width="114" height="11" rx="4" fill="#7c4d2b" />
          <circle cx="68" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="68" cy="75" r="9" fill="#94a3b8" />
          <circle cx="192" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="192" cy="75" r="9" fill="#94a3b8" />
        </g>
      )}

      {(category === 'cargo_truck' || category === 'monster_truck') && (
        <g>
          {/* Heavy freight cab + aerodynamic fairing */}
          <path d="M34 68 L36 22 L92 22 L96 68 Z" fill={paintHex} stroke="#0f172a" strokeWidth="2.5" />
          <path d="M46 22 L92 12 L92 22 Z" fill={paintHex} />
          <rect x="40" y="29" width="38" height="18" rx="2" fill="#1e293b" />
          {/* Ribbed heavy freight container box */}
          <rect x="98" y="14" width="132" height="54" rx="2" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2.5" />
          <rect x="98" y="56" width="132" height="6" fill="#dc2626" />
          {[116, 136, 156, 176, 196, 214].map((x) => (
            <line key={x} x1={x} y1="16" x2={x} y2="54" stroke="#cbd5e1" strokeWidth="2" />
          ))}
          <circle cx="66" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="66" cy="75" r="9" fill="#f59e0b" />
          <circle cx="194" cy="75" r="20" fill="#111317" stroke="#475569" strokeWidth="3" />
          <circle cx="194" cy="75" r="9" fill="#f59e0b" />
        </g>
      )}
    </svg>
  );
}

export function OutOfGameGarage({ onNavigate }: OutOfGameGarageProps) {
  const [savedState, setSavedState] = useState<HydratedGarageState | null>(null);
  const [economyCfg, setEconomyCfg] = useState<EconomyConfig>(DEFAULT_ECONOMY_CONFIG);
  const [tab, setTab] = useState<GarageTab>('vehicles');
  const [itemFilter, setItemFilter] = useState<ItemFilter>('all');
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);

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
      const normalized: HydratedGarageState = {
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
      };
      setSavedState(normalized);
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

  const persistNext = (next: HydratedGarageState) => {
    const stamped: HydratedGarageState = { ...next, updatedAt: Date.now() };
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
        swatch2: r.beadlockHex,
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

  if (!savedState) {
    return (
      <div className="fixed inset-0 bg-[#0b0d10] text-zinc-200 flex items-center justify-center">
        <p className="font-display text-sm tracking-widest uppercase text-zinc-400">
          Loading Kerala Garage &amp; Fleet...
        </p>
      </div>
    );
  }

  const activeCfg = getVehicleConfigById(savedState.vehicleId);
  const ownedVehicles = new Set(savedState.career.unlockedVehicles);
  const ownedCosmetics = new Set(savedState.customization.ownedCosmetics);

  const remainingVehiclesCount = VEHICLE_CATALOG.filter((v) => !ownedVehicles.has(v.id)).length;
  const remainingCosmeticsCount = allCosmeticItems.filter((it) => !ownedCosmetics.has(it.id)).length;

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

  const handleSelectOrBuyVehicle = (v: VehicleConfig) => {
    const owned = ownedVehicles.has(v.id);
    if (owned) {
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
      setNotice({ text: `Selected ${v.name} for your next drive.`, tone: 'ok' });
      return;
    }

    if (savedState.moneyInr < v.priceInr) {
      setNotice({
        text: `Need ${formatInr(v.priceInr)} to buy ${v.name}. Complete muddy contracts in-game to earn more.`,
        tone: 'warn',
      });
      return;
    }

    const nextBalance = savedState.moneyInr - v.priceInr;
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
            label: `Purchased ${v.name} (Garage)`,
            amountInr: -v.priceInr,
            balanceAfterInr: nextBalance,
            timestamp: Date.now(),
          },
          ...savedState.career.walletLedger,
        ].slice(0, 100),
      },
    });
    setNotice({
      text: `Purchased & selected ${v.name} for ${formatInr(v.priceInr)}!`,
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
        ? `Updated ${item.name} on your active vehicle.`
        : `Purchased & equipped ${item.name} for ${formatInr(cost)}!`,
      tone: 'ok',
    });
  };

  const handlePreDriveOneClickService = () => {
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
                  label: `Out-of-Game Full Service (${activeCfg.name})`,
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
      text: `Complete service & full ${activeCfg.fuelCapacityLiters}L tank restored! Ready to drive.`,
      tone: 'ok',
    });
  };

  const filteredVehicles = VEHICLE_CATALOG.filter((v) => {
    const owned = ownedVehicles.has(v.id);
    if (itemFilter === 'remaining') return !owned;
    if (itemFilter === 'owned') return owned;
    return true;
  });

  const filteredCosmetics = allCosmeticItems.filter((it) => {
    const owned = ownedCosmetics.has(it.id);
    if (itemFilter === 'remaining') return !owned;
    if (itemFilter === 'owned') return owned;
    return true;
  });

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

  return (
    <div className="fixed inset-0 overflow-y-auto bg-[#0b0d10] text-zinc-100 font-sans">
      {/* Top 3-Zone Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090b0e]/95">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Home</span>
            </button>
            <span className="text-zinc-700">|</span>
            <span className="font-display italic font-bold text-xl tracking-wide whitespace-nowrap shrink-0">
              <span className="text-white">MUD</span>
              <span className="text-[#f97316]">LANDS</span>
              <span className="ml-2.5 not-italic text-sm font-semibold text-zinc-300">
                Garage &amp; Shop
              </span>
            </span>
          </div>

          <div className="flex items-center gap-5 shrink-0">
            <div className="hidden sm:flex items-center gap-3 text-xs text-zinc-400 tabular-nums">
              <span>Level {savedState.career.level}</span>
              <span aria-hidden="true">·</span>
              <span>{savedState.odometerKm.toFixed(1)} km</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-sm font-bold text-emerald-400 flex items-center gap-0.5">
                <IndianRupee className="w-3.5 h-3.5" />
                {Math.round(savedState.moneyInr).toLocaleString('en-IN')}
              </span>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('/play')}
              className="px-5 py-2.5 rounded-lg bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-wider uppercase flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 shadow-lg"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Drive {activeCfg.code}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        {/* Active Vehicle Showroom Strip */}
        <section className="rounded-xl bg-[#11151b] border border-white/10 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-5 bg-[#0c0f14] border border-white/8 rounded-lg p-5 flex flex-col items-center justify-center">
            <VehicleProfileSilhouette
              category={activeCfg.category}
              paintHex={
                PAINT_OPTIONS.find((p) => p.id === savedState.customization.paintId)?.hex ??
                activeCfg.defaultPaintHex
              }
            />
            <p className="mt-2 text-xs text-zinc-400 font-mono">
              Active Rig · {activeCfg.code} · {activeCfg.massKg.toLocaleString()} kg ·{' '}
              {activeCfg.peakTorqueNm} Nm
            </p>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-orange-400">Selected Vehicle Ready to Drive</p>
                <h1 className="font-display text-3xl font-bold text-white mt-0.5">
                  {activeCfg.name}
                </h1>
              </div>
              <div className="sm:hidden font-mono text-base font-bold text-emerald-400 tabular-nums">
                {formatInr(savedState.moneyInr)}
              </div>
            </div>

            <p className="text-sm text-zinc-300 leading-relaxed max-w-2xl">
              {activeCfg.description}
            </p>

            {/* Clean unboxed summary stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-white/10 text-xs tabular-nums">
              <div>
                <p className="text-zinc-400">Vehicles Remaining</p>
                <p className="font-mono text-base font-bold text-white mt-0.5">
                  {remainingVehiclesCount} of {VEHICLE_CATALOG.length}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Items Remaining</p>
                <p className="font-mono text-base font-bold text-white mt-0.5">
                  {remainingCosmeticsCount} of {allCosmeticItems.length}
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Saved Tank</p>
                <p className="font-mono text-base font-bold text-white mt-0.5">
                  {savedState.vehicleCondition.fuelLiters.toFixed(0)} / {activeCfg.fuelCapacityLiters} L
                </p>
              </div>
              <div>
                <p className="text-zinc-400">Repair Needed</p>
                <p
                  className={`font-mono text-base font-bold mt-0.5 ${
                    fullServiceCost > 0 ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  {fullServiceCost > 0 ? formatInr(fullServiceCost) : 'Optimal'}
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Feedback banner */}
        {notice && (
          <div
            className={`rounded-lg px-4 py-3 text-xs font-medium border flex items-center justify-between gap-3 ${
              notice.tone === 'ok'
                ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-200'
                : 'bg-amber-500/12 border-amber-500/45 text-amber-200'
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-zinc-400 hover:text-white text-xs"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Section Tabs + Remaining/Owned Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-3">
          <div className="flex items-center gap-1 p-1 bg-[#11151b] border border-white/10 rounded-lg">
            {(
              [
                {
                  id: 'vehicles',
                  label: `Fleet Dealership (${remainingVehiclesCount} Left)`,
                  Icon: Truck,
                },
                {
                  id: 'items',
                  label: `Customization & Items (${remainingCosmeticsCount} Left)`,
                  Icon: ShoppingBag,
                },
                {
                  id: 'service',
                  label: '1-Click Pre-Drive Service',
                  Icon: Wrench,
                },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-[#f97316] text-zinc-950'
                    : 'text-zinc-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {tab !== 'service' && (
            <div className="flex items-center gap-1 p-1 bg-[#11151b] border border-white/10 rounded-lg text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'remaining', label: 'Remaining to Buy' },
                  { id: 'owned', label: 'Owned' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setItemFilter(f.id)}
                  className={`px-3 py-1.5 rounded font-medium transition-colors whitespace-nowrap ${
                    itemFilter === f.id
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

        {/* TAB 1: FLEET DEALERSHIP (7 REALISTIC VEHICLES) */}
        {tab === 'vehicles' && (
          <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredVehicles.length === 0 ? (
              <div className="col-span-full py-12 text-center bg-[#11151b] border border-white/10 rounded-xl">
                <p className="text-sm font-semibold text-white">
                  All 7 Kerala off-road &amp; commercial vehicles are unlocked!
                </p>
              </div>
            ) : (
              filteredVehicles.map((v) => {
                const owned = ownedVehicles.has(v.id);
                const selected = savedState.vehicleId === v.id;
                const canAfford = savedState.moneyInr >= v.priceInr;
                return (
                  <article
                    key={v.id}
                    className={`rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                      selected
                        ? 'bg-[#161c24] border-[#f97316]/75'
                        : 'bg-[#11151b] border-white/10 hover:border-white/20'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="rounded-lg bg-[#0b0e13] border border-white/8 p-3">
                        <VehicleProfileSilhouette
                          category={v.category}
                          paintHex={v.defaultPaintHex}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                          <span>{v.code}</span>
                          <span>
                            {selected ? 'Active Rig' : owned ? 'Owned' : formatInr(v.priceInr)}
                          </span>
                        </div>
                        <h2 className="font-display text-lg font-bold text-white mt-0.5">
                          {v.name}
                        </h2>
                        <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                          {v.description}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/8 text-[11px] font-mono text-zinc-300 tabular-nums">
                        <span>Mass: {v.massKg.toLocaleString()} kg</span>
                        <span>Torque: {v.peakTorqueNm} Nm</span>
                        <span>Cargo: {v.cargoCapacityKg.toLocaleString()} kg</span>
                        <span>Tank: {v.fuelCapacityLiters} L</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectOrBuyVehicle(v)}
                      className={`w-full py-2.5 px-4 rounded-lg font-display text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 transition-colors ${
                        selected
                          ? 'bg-emerald-500/20 border border-emerald-400/60 text-emerald-300'
                          : owned
                            ? 'bg-white/10 hover:bg-[#f97316] hover:text-zinc-950 text-white'
                            : canAfford
                              ? 'bg-[#f97316] hover:bg-[#fb923c] text-zinc-950'
                              : 'bg-[#181d25] border border-white/10 text-zinc-400 hover:border-white/25'
                      }`}
                    >
                      {selected ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Selected for Driving</span>
                        </>
                      ) : owned ? (
                        <span>Select Vehicle</span>
                      ) : (
                        <>
                          {!canAfford && <Lock className="w-3.5 h-3.5" />}
                          <span>Buy · {formatInr(v.priceInr)}</span>
                        </>
                      )}
                    </button>
                  </article>
                );
              })
            )}
          </section>
        )}

        {/* TAB 2: CUSTOMIZATION & REMAINING SHOP ITEMS */}
        {tab === 'items' && (
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                All paints, liveries, beadlock rims, cabin themes, horns &amp; overland accessories apply directly to your vehicle in-game.
              </span>
            </div>

            {filteredCosmetics.length === 0 ? (
              <div className="py-12 text-center bg-[#11151b] border border-white/10 rounded-xl">
                <p className="text-sm font-semibold text-white">
                  You already own all {allCosmeticItems.length} customization items!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredCosmetics.map((item) => {
                  const owned = ownedCosmetics.has(item.id);
                  const equipped = isCosmeticEquipped(item);
                  const canAfford = savedState.moneyInr >= item.priceInr;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                        equipped
                          ? 'bg-[#161c24] border-[#f97316]/70'
                          : 'bg-[#11151b] border-white/10'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
                          <span>{item.group}</span>
                          <span className="font-mono tabular-nums">
                            {owned ? (equipped ? 'Equipped' : 'Owned') : formatInr(item.priceInr)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          {'swatch' in item && item.swatch ? (
                            <span
                              className="w-6 h-6 rounded-md border border-white/25 shrink-0"
                              style={{ backgroundColor: item.swatch }}
                            />
                          ) : item.slot === 'horn' ? (
                            <Megaphone className="w-5 h-5 text-orange-400 shrink-0" />
                          ) : (
                            <Palette className="w-5 h-5 text-orange-400 shrink-0" />
                          )}
                          <h3 className="font-display text-sm font-bold text-white">
                            {item.name}
                          </h3>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">{item.description}</p>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        {item.slot === 'horn' && 'hornStyle' in item && item.hornStyle && (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.unlock();
                              soundEngine.setHorn(true, item.hornStyle);
                              window.setTimeout(() => soundEngine.setHorn(false, item.hornStyle), 420);
                            }}
                            className="px-3 py-2 rounded-lg bg-white/8 hover:bg-white/15 text-xs font-medium text-zinc-200 whitespace-nowrap"
                          >
                            Test Horn
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleBuyOrEquipCosmetic(item)}
                          className={`flex-1 py-2 px-3 rounded-lg font-display text-xs font-bold tracking-wider uppercase transition-colors ${
                            equipped
                              ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-300'
                              : owned
                                ? 'bg-white/10 hover:bg-[#f97316] hover:text-zinc-950 text-white'
                                : canAfford
                                  ? 'bg-[#f97316] hover:bg-[#fb923c] text-zinc-950'
                                  : 'bg-[#181d25] border border-white/10 text-zinc-400'
                          }`}
                        >
                          {equipped
                            ? item.slot === 'roofRack' || item.slot === 'bullbarTrim'
                              ? 'Equipped (Toggle Off)'
                              : 'Equipped'
                            : owned
                              ? 'Equip Item'
                              : `Buy · ${formatInr(item.priceInr)}`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: PRE-DRIVE 1-CLICK SERVICE & REFUEL BAY */}
        {tab === 'service' && (
          <section className="rounded-xl bg-[#11151b] border border-white/10 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Pre-Drive 1-Click Service &amp; Fuel Bay
                </h2>
                <p className="text-xs text-zinc-400 mt-1">
                  Repair all saved damage, replace punctured tyres, cool the engine, and fill diesel before launching.
                </p>
              </div>

              <button
                type="button"
                onClick={handlePreDriveOneClickService}
                className="px-5 py-3 rounded-lg bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-wider uppercase flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Wrench className="w-4 h-4" />
                <span>
                  {fullServiceCost > 0
                    ? `1-Click Full Service · ${formatInr(Math.min(savedState.moneyInr, fullServiceCost))}`
                    : 'All Systems 100% Optimal'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
              <div className="p-3 rounded-lg bg-[#0c0f14] border border-white/8">
                <p className="text-[10px] text-zinc-400 uppercase">Repair Cost</p>
                <p className="text-sm font-bold text-white mt-0.5">{formatInr(repairQuote.totalCostInr)}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#0c0f14] border border-white/8">
                <p className="text-[10px] text-zinc-400 uppercase">Fuel Cost</p>
                <p className="text-sm font-bold text-white mt-0.5">{formatInr(fuelTopUpCost)}</p>
              </div>
              <div className="p-3 rounded-lg bg-orange-500/10 border border-orange-400/35">
                <p className="text-[10px] text-orange-300 uppercase">Total Cost</p>
                <p className="text-sm font-bold text-orange-300 mt-0.5">{formatInr(fullServiceCost)}</p>
              </div>
              <div className="p-3 rounded-lg bg-[#0c0f14] border border-white/8">
                <p className="text-[10px] text-zinc-400 uppercase">Current Bal</p>
                <p className="text-sm font-bold text-zinc-200 mt-0.5">{formatInr(savedState.moneyInr)}</p>
              </div>
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-400/35 col-span-2 sm:col-span-1">
                <p className="text-[10px] text-emerald-300 uppercase">Final Bal</p>
                <p className="text-sm font-bold text-emerald-400 mt-0.5">
                  {formatInr(Math.max(0, savedState.moneyInr - fullServiceCost))}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-[#0c0f14] border border-white/8 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400 flex items-center gap-1.5">
                    <Fuel className="w-3.5 h-3.5 text-orange-400" />
                    Diesel Fuel Tank
                  </span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {savedState.vehicleCondition.fuelLiters.toFixed(1)} / {activeCfg.fuelCapacityLiters} L
                  </span>
                </div>
                <div className="h-2.5 w-full rounded bg-zinc-900 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500"
                    style={{
                      width: `${Math.min(
                        100,
                        (savedState.vehicleCondition.fuelLiters / activeCfg.fuelCapacityLiters) * 100
                      )}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] font-mono text-zinc-400">
                  Top-up needed: {missingFuelL.toFixed(1)} L ({formatInr(fuelTopUpCost)})
                </p>
              </div>

              <div className="p-4 rounded-lg bg-[#0c0f14] border border-white/8 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Saved Mechanical Inspection · {repairQuote.severityLabel}</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {formatInr(repairQuote.totalCostInr)}
                  </span>
                </div>
                <p className="text-xs text-zinc-300">
                  Engine {Math.round(savedState.vehicleCondition.components.engine)}% · Radiator{' '}
                  {Math.round(savedState.vehicleCondition.components.radiator)}% · Gearbox{' '}
                  {Math.round(savedState.vehicleCondition.components.transmission)}% · Brakes{' '}
                  {Math.round(savedState.vehicleCondition.components.brakes)}%
                </p>
                <p className="text-[11px] text-zinc-400">
                  Punctured tyres:{' '}
                  {savedState.vehicleCondition.components.tyres.filter((t) => t.punctured).length}
                </p>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Compass,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Trophy,
  Truck,
  Warehouse,
} from 'lucide-react';
import keralaBackdropUrl from '../assets/images/kerala_menu_backdrop_1796822198418.jpg';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import {
  DEFAULT_PERSISTED_STATE,
  loadPlayerState,
  savePlayerState,
} from '../storage/indexedDb';
import {
  createDefaultCareerState,
  createPristineComponents,
  type PersistedPlayerState,
} from '../types/game';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_MOBILE_SETTINGS,
  DEFAULT_VEHICLE_CUSTOMIZATION,
} from '../types/platform';
import { useGameStore } from '../store/useGameStore';
import type { PlayLaunchIntent } from './GameGarageScreen';

interface MainGameMenuProps {
  onBackToGarage: () => void;
  onOpenGarageSettings: () => void;
  onLaunchPlay: (intent: PlayLaunchIntent) => void;
}

function formatInr(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString('en-IN')}`;
}

export function MainGameMenu({
  onBackToGarage,
  onOpenGarageSettings,
  onLaunchPlay,
}: MainGameMenuProps) {
  const [savedState, setSavedState] = useState<PersistedPlayerState | null>(null);
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [confirmNewGame, setConfirmNewGame] = useState(false);

  useEffect(() => {
    let mounted = true;
    loadPlayerState().then((loaded) => {
      if (mounted) setSavedState(loaded);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const activeVehicle = getVehicleConfigById(savedState?.vehicleId || 'malabar-4x4-mk1');
  const career = savedState?.career ?? createDefaultCareerState();
  const moneyInr = savedState?.moneyInr ?? DEFAULT_PERSISTED_STATE.moneyInr ?? 15000;
  const odometerKm = savedState?.odometerKm ?? 0;
  const hasProgress =
    odometerKm > 0.1 ||
    career.completedMissionIds.length > 0 ||
    career.unlockedVehicles.length > 1 ||
    savedState?.lastPosition !== null;

  const handleConfirmNewGame = async () => {
    const freshState: PersistedPlayerState = {
      ...DEFAULT_PERSISTED_STATE,
      id: 'default_driver',
      vehicleId: 'malabar-4x4-mk1',
      odometerKm: 0,
      moneyInr: DEFAULT_PERSISTED_STATE.moneyInr,
      discoveredLandmarks: ['village-square'],
      lastPosition: null,
      lastYaw: 0,
      vehicleCondition: {
        fuelLiters: 68,
        tyrePressureTargetPsi: 30,
        components: createPristineComponents(30),
      },
      career: createDefaultCareerState(),
      customization: {
        ...DEFAULT_VEHICLE_CUSTOMIZATION,
        ownedCosmetics: [...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics],
      },
      // Preserve player's preferred graphics, audio & mobile settings on New Game
      mobileSettings: savedState?.mobileSettings ?? { ...DEFAULT_MOBILE_SETTINGS },
      displaySettings: savedState?.displaySettings ?? { ...DEFAULT_DISPLAY_SETTINGS },
      settings: savedState?.settings ?? { ...DEFAULT_PERSISTED_STATE.settings },
      analyticsConsent: savedState?.analyticsConsent ?? 'unset',
      updatedAt: Date.now(),
    };

    await savePlayerState(freshState);
    useGameStore.getState().hydrateFromStorage({
      vehicleId: freshState.vehicleId,
      odometerKm: freshState.odometerKm,
      moneyInr: freshState.moneyInr,
      discoveredLandmarks: freshState.discoveredLandmarks,
      timeOfDay: freshState.settings.timeOfDay,
      weather: freshState.settings.weather,
      cameraMode: freshState.settings.cameraMode,
      audioMuted: freshState.settings.audioMuted,
      audioVolume: freshState.settings.audioVolume,
      autoTimeCycle: freshState.settings.autoTimeCycle,
      touchControlsOverride: freshState.settings.touchControlsOverride,
      graphicsQuality: freshState.settings.graphicsQuality,
      lastPosition: null,
      lastYaw: 0,
      vehicleCondition: freshState.vehicleCondition,
      career: freshState.career,
      customization: freshState.customization,
      mobileSettings: freshState.mobileSettings,
      displaySettings: freshState.displaySettings,
      analyticsConsent: freshState.analyticsConsent,
    });
    setConfirmNewGame(false);
    onLaunchPlay({ mode: 'new_game' });
  };

  const menuItems: Array<{
    id: string;
    label: string;
    sublabel: string;
    primary?: boolean;
    Icon: typeof Play;
    onClick: () => void;
  }> = [
    {
      id: 'continue',
      label: 'CONTINUE',
      sublabel: hasProgress
        ? `Resume ${activeVehicle.name} · ${odometerKm.toFixed(1)} km`
        : `Start driving ${activeVehicle.name} in Village Valley`,
      primary: true,
      Icon: Play,
      onClick: () => onLaunchPlay({ mode: 'continue' }),
    },
    {
      id: 'new_game',
      label: 'NEW GAME',
      sublabel: 'Reset career progress & begin fresh at Kavu Village Square',
      Icon: RotateCcw,
      onClick: () => setConfirmNewGame(true),
    },
    {
      id: 'career',
      label: 'CAREER',
      sublabel: `Level ${career.level} · Reputation ${career.reputation} · ${career.completedMissionIds.length}/10 Contracts`,
      Icon: Trophy,
      onClick: () => onLaunchPlay({ mode: 'career' }),
    },
    {
      id: 'free_drive',
      label: 'FREE DRIVE',
      sublabel: 'Open-world Kerala mud trails, NH-66 highway, tolls & fuel stations',
      Icon: Truck,
      onClick: () => onLaunchPlay({ mode: 'free_drive' }),
    },
    {
      id: 'missions',
      label: 'MISSIONS',
      sublabel: 'Accept cargo hauls across muddy plantations & mountain ghats',
      Icon: ChevronRight,
      onClick: () => onLaunchPlay({ mode: 'missions' }),
    },
    {
      id: 'explore_map',
      label: 'EXPLORE MAP',
      sublabel: 'Open MUD-01 Village Valley landmarks & GPS waypoints',
      Icon: Compass,
      onClick: () => onLaunchPlay({ mode: 'map' }),
    },
    {
      id: 'garage',
      label: 'GARAGE',
      sublabel: 'Inspect 3D fleet, customize paint/rims & service vehicles',
      Icon: Warehouse,
      onClick: onBackToGarage,
    },
    {
      id: 'settings',
      label: 'SETTINGS',
      sublabel: 'Graphics, audio, mobile steering controls & save backup',
      Icon: SlidersHorizontal,
      onClick: onOpenGarageSettings,
    },
  ];

  return (
    <div className="fixed inset-0 w-full h-full overflow-hidden bg-[#090c10] text-zinc-100 font-sans select-none">
      {/* FULL-SCREEN CINEMATIC KERALA OFF-ROAD LANDSCAPE BACKDROP */}
      {!backdropFailed ? (
        <img
          src={keralaBackdropUrl}
          alt="Kerala Western Ghats muddy mountain off-road trail at golden hour"
          referrerPolicy="no-referrer"
          onError={() => setBackdropFailed(true)}
          className="fixed inset-0 w-full h-full object-cover object-center scale-[1.01]"
        />
      ) : (
        <div
          className="fixed inset-0 bg-gradient-to-br from-[#0e1913] via-[#13181e] to-[#23150d]"
          aria-hidden="true"
        />
      )}

      {/* Measured dark contrast scrim on left & bottom for crisp 4.5:1 legibility */}
      <div
        className="fixed inset-0 bg-gradient-to-r from-[#07090d]/95 via-[#090c11]/72 to-[#090c11]/20"
        aria-hidden="true"
      />
      <div
        className="fixed inset-0 bg-gradient-to-t from-[#07090d]/90 via-transparent to-[#07090d]/55"
        aria-hidden="true"
      />

      {/* TOP STATUS BAR */}
      <header className="relative z-20 h-14 px-6 sm:px-10 bg-black/72 backdrop-blur-md flex items-center justify-between gap-4 border-b border-white/10">
        <button
          type="button"
          onClick={onBackToGarage}
          className="flex items-center gap-2 font-display text-sm font-medium tracking-[0.14em] uppercase text-zinc-300 hover:text-[#38bdf8] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to 3D Garage</span>
        </button>

        <div className="flex items-center gap-4 tabular-nums">
          <span className="hidden sm:inline font-mono text-xs text-zinc-300">
            ACTIVE RIG: <span className="text-white">{activeVehicle.name}</span>
          </span>
          <span className="hidden md:inline text-white/20">|</span>
          <span className="hidden md:inline font-mono text-xs text-zinc-400">RP {career.level}</span>
          <span className="font-display text-xl font-medium tracking-wider text-emerald-400">
            {formatInr(moneyInr)}
          </span>
        </div>
      </header>

      {/* MAIN GAME MENU COLUMN */}
      <main className="relative z-20 h-[calc(100vh-3.5rem)] px-6 sm:px-12 lg:px-16 py-6 sm:py-10 flex flex-col justify-between max-w-2xl">
        {/* Title Lockup */}
        <div>
          <p className="font-mono text-[10px] tracking-[0.26em] uppercase text-[#38bdf8]">
            Kerala Open-World Driving Simulator
          </p>
          <h1 className="font-display text-5xl sm:text-6xl font-medium tracking-[0.1em] uppercase leading-none mt-1.5 gta-hud-shadow">
            <span className="text-white">MUD</span>
            <span className="text-[#38bdf8]">LANDS</span>
          </h1>
        </div>

        {/* 8 Real Game Mode & System Actions */}
        <nav
          aria-label="Main Game Menu"
          className="my-auto py-4 flex flex-col gap-1.5 max-w-[430px] overflow-y-auto"
        >
          {menuItems.map(({ id, label, sublabel, primary, Icon, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              className={`group relative w-full px-4 py-2.5 text-left border transition-all duration-150 flex items-center justify-between gap-3 cursor-pointer backdrop-blur-md ${
                primary
                  ? 'bg-white hover:bg-[#38bdf8] border-white text-zinc-950'
                  : 'bg-black/74 hover:bg-white border-white/10 hover:border-white text-white hover:text-zinc-950'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      primary
                        ? 'text-zinc-950 fill-current'
                        : 'text-[#38bdf8] group-hover:text-zinc-950'
                    }`}
                  />
                  <span className="font-display text-base font-medium tracking-[0.14em] uppercase">
                    {label}
                  </span>
                </div>
                <p
                  className={`text-[11px] mt-0.5 truncate pl-[26px] ${
                    primary
                      ? 'text-zinc-900/75'
                      : 'text-zinc-400 group-hover:text-zinc-800'
                  }`}
                >
                  {sublabel}
                </p>
              </div>
              <ChevronRight
                className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                  primary ? 'text-zinc-950' : 'text-zinc-400 group-hover:text-zinc-950'
                }`}
              />
            </button>
          ))}
        </nav>

        {/* Quiet Bottom World Summary */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-mono text-zinc-400">
          <span>MUD-01 VILLAGE VALLEY</span>
          <span aria-hidden="true">·</span>
          <span>RIGHT-HAND-DRIVE COCKPIT</span>
          <span aria-hidden="true">·</span>
          <span>RAPIER3D 4×4 PHYSICS</span>
        </div>
      </main>

      {/* NEW GAME CONFIRMATION DIALOG */}
      {confirmNewGame && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0a0d14] border border-white/15 border-t-2 border-t-[#38bdf8] shadow-2xl">
            <div className="p-6 space-y-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h2 className="font-display text-xl font-medium tracking-wider uppercase text-white">
                    Start New Game?
                  </h2>
                  <p className="text-xs text-zinc-300 mt-1.5 leading-relaxed">
                    This resets your saved wallet to ₹15,000, clears unlocked fleet vehicles and
                    completed missions, and places a fresh Malabar 4x4 at Kavu Village Square. Your
                    graphics and audio settings will be preserved.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmNewGame(false)}
                  className="px-4 py-2 bg-white/8 hover:bg-white/15 border border-white/12 font-display text-sm font-medium tracking-wider uppercase text-zinc-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmNewGame()}
                  className="px-4 py-2 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-sm font-medium tracking-wider uppercase cursor-pointer"
                >
                  Confirm New Game
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

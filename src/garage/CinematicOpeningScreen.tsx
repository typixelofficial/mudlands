import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Globe, Play, Settings } from 'lucide-react';
import { GarageShowroom3D } from './GarageShowroom3D';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { loadPlayerState } from '../storage/indexedDb';
import { useGameStore } from '../store/useGameStore';
import { soundEngine } from '../audio/soundEngine';

interface CinematicOpeningScreenProps {
  onEnterGarage: () => void;
  onOpenOnline?: () => void;
  onContinueGame: () => void;
  onOpenSettings: () => void;
}

/**
 * Full-Screen GTA-Style Cinematic Opening Scene for MUDLANDS.
 * Displays the player's 3D vehicle inside the dark showroom with subtle orbital drift,
 * slender condensed typography, and translucent rectangular menu strips.
 */
export function CinematicOpeningScreen({
  onEnterGarage,
  onOpenOnline,
  onContinueGame,
  onOpenSettings,
}: CinematicOpeningScreenProps) {
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const customization = useGameStore((s) => s.customization);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const hydrateFromStorage = useGameStore((s) => s.hydrateFromStorage);

  const [hasSavedProgress, setHasSavedProgress] = useState(false);
  const [enteringGarage, setEnteringGarage] = useState(false);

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
        const progressed =
          saved.odometerKm > 0.05 ||
          (saved.career?.completedMissionIds?.length ?? 0) > 0 ||
          saved.discoveredLandmarks.length > 1;
        setHasSavedProgress(progressed);
      })
      .catch(() => {
        // Ignore storage read failure on first boot
      });
    return () => {
      active = false;
    };
  }, [hydrateFromStorage]);

  const vehicleCfg = useMemo(() => getVehicleConfigById(activeVehicleId), [activeVehicleId]);

  const handleStartGame = () => {
    if (enteringGarage) return;
    soundEngine.playGarageDoorOpen();
    setEnteringGarage(true);
    window.setTimeout(() => {
      onEnterGarage();
    }, 620);
  };

  const handleOpenOnline = () => {
    soundEngine.playUiClick();
    if (onOpenOnline) {
      onOpenOnline();
    } else {
      onEnterGarage();
    }
  };

  const handleContinue = () => {
    soundEngine.playEngineStart();
    onContinueGame();
  };

  const handleSettings = () => {
    soundEngine.playUiClick();
    onOpenSettings();
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#07090d] text-zinc-100 select-none">
      {/* Unobstructed Full-Screen 3D Vehicle in Executive Showroom */}
      <GarageShowroom3D
        vehicleCfg={vehicleCfg}
        customization={customization}
        isVehicleOwned
        cameraPreset="cinematic"
        presetVersion={0}
        autoSpin={false}
        doorOpen={enteringGarage}
        interactive={false}
        framingOffsetX={0.22}
      />

      {/* Cinematic Edge Vignette — Keeps Center 3D Vehicle Completely Clear */}
      <div
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(7,9,13,0.86) 0%, rgba(7,9,13,0.38) 32%, rgba(7,9,13,0.0) 60%), linear-gradient(180deg, rgba(7,9,13,0.52) 0%, rgba(7,9,13,0.0) 24%, rgba(7,9,13,0.0) 70%, rgba(7,9,13,0.84) 100%)',
        }}
      />

      {/* Foreground Title & GTA-Style Rectangular Menu Strip */}
      <div
        className={`relative z-20 flex flex-col justify-between w-full h-full px-7 py-8 sm:px-14 sm:py-12 transition-opacity duration-500 ${
          enteringGarage ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Top Row: Sleek Wordmark Left, Classic GTA Cash Green Right */}
        <div className="flex items-start justify-between gap-4">
          <header className="max-w-md">
            <div className="flex items-center gap-3">
              <span className="inline-block w-7 h-[2px] bg-[#38bdf8]" />
              <span className="font-mono text-[10px] tracking-[0.28em] uppercase text-zinc-400">
                Kerala Open-World Driving
              </span>
            </div>
            <h1 className="mt-2.5 font-display text-6xl sm:text-7xl font-medium tracking-[0.12em] uppercase text-white leading-none gta-hud-shadow">
              MUD<span className="text-[#38bdf8]">LANDS</span>
            </h1>
            <p className="mt-2.5 text-xs text-zinc-400 tracking-wide">
              14 Real Kerala Districts · Online Convoys · 25 Custom Vehicles
            </p>
          </header>

          <div className="hidden sm:block text-right gta-hud-shadow">
            <div className="font-mono text-[10px] tracking-[0.22em] uppercase text-zinc-400">
              Bank Account
            </div>
            <div className="mt-0.5 font-display text-2xl font-medium tracking-wider text-emerald-400 tabular-nums">
              ₹{Math.max(0, Math.round(moneyInr)).toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Bottom-Left Sleek GTA V Translucent Menu List */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <nav className="flex flex-col gap-1.5 w-full max-w-[290px]" aria-label="Opening menu">
            <button
              type="button"
              onClick={handleStartGame}
              onMouseEnter={() => soundEngine.playUiHover()}
              className="group flex items-center justify-between px-5 py-3.5 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-lg font-medium tracking-[0.14em] uppercase transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Play className="w-4 h-4 fill-current" />
                Enter Garage
              </span>
              <ChevronRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
            </button>

            <button
              type="button"
              onClick={handleOpenOnline}
              onMouseEnter={() => soundEngine.playUiHover()}
              className="group flex items-center justify-between px-5 py-3 bg-black/72 hover:bg-white backdrop-blur-md border border-white/12 hover:border-white text-zinc-100 hover:text-zinc-950 font-display text-base font-medium tracking-[0.14em] uppercase transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Globe className="w-4 h-4 text-[#38bdf8] group-hover:text-zinc-950" />
                Online Convoys
              </span>
              <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-950 transition-transform group-hover:translate-x-1" />
            </button>

            {hasSavedProgress && (
              <button
                type="button"
                onClick={handleContinue}
                onMouseEnter={() => soundEngine.playUiHover()}
                className="group flex items-center justify-between px-5 py-3 bg-black/72 hover:bg-white backdrop-blur-md border border-white/12 hover:border-white text-zinc-200 hover:text-zinc-950 font-display text-base font-medium tracking-[0.14em] uppercase transition-colors cursor-pointer"
              >
                <span>Continue Drive</span>
                <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-950 transition-transform group-hover:translate-x-1" />
              </button>
            )}

            <button
              type="button"
              onClick={handleSettings}
              onMouseEnter={() => soundEngine.playUiHover()}
              className="group flex items-center gap-2.5 px-5 py-2.5 bg-black/62 hover:bg-white/12 backdrop-blur-md border border-white/10 text-zinc-300 hover:text-white font-display text-sm font-medium tracking-[0.16em] uppercase transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-zinc-400 group-hover:text-[#38bdf8]" />
              Settings
            </button>
          </nav>

          {/* Subtle Bottom-Right Active Vehicle Caption */}
          <div className="hidden sm:block text-right gta-hud-shadow">
            <div className="font-mono text-[10px] tracking-[0.24em] uppercase text-zinc-400">
              Showroom Bay 01
            </div>
            <div className="mt-0.5 font-display text-xl font-medium tracking-[0.08em] uppercase text-white">
              {vehicleCfg.name}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

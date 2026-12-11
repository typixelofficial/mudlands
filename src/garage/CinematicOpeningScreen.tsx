import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Play, Settings } from 'lucide-react';
import { GarageShowroom3D } from './GarageShowroom3D';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { loadPlayerState } from '../storage/indexedDb';
import { useGameStore } from '../store/useGameStore';
import { soundEngine } from '../audio/soundEngine';

interface CinematicOpeningScreenProps {
  onEnterGarage: () => void;
  onContinueGame: () => void;
  onOpenSettings: () => void;
}

/**
 * AAA Full-Screen Cinematic Opening Scene for MUDLANDS.
 * Displays the player's 3D vehicle in the dark industrial garage with subtle orbital
 * camera drift and minimal edge-anchored title controls (START GAME, CONTINUE, SETTINGS).
 * Transitions into the 3D garage with an animated industrial shutter door lift & audio cue.
 */
export function CinematicOpeningScreen({
  onEnterGarage,
  onContinueGame,
  onOpenSettings,
}: CinematicOpeningScreenProps) {
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const customization = useGameStore((s) => s.customization);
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

  const handleContinue = () => {
    soundEngine.playEngineStart();
    onContinueGame();
  };

  const handleSettings = () => {
    soundEngine.playUiClick();
    onOpenSettings();
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#090b0f] text-zinc-100 select-none">
      {/* Unobstructed Full-Screen 3D Vehicle in Atmospheric Industrial Garage */}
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

      {/* Subtle Edge Scrims — Keeps Center 3D Vehicle 100% Clear & Crisp */}
      <div
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          background:
            'linear-gradient(90deg, rgba(9,11,15,0.84) 0%, rgba(9,11,15,0.34) 30%, rgba(9,11,15,0.0) 58%), linear-gradient(180deg, rgba(9,11,15,0.55) 0%, rgba(9,11,15,0.0) 24%, rgba(9,11,15,0.0) 72%, rgba(9,11,15,0.82) 100%)',
        }}
      />

      {/* Foreground Title & Minimal Opening Controls */}
      <div
        className={`relative z-20 flex flex-col justify-between w-full h-full px-7 py-8 sm:px-14 sm:py-12 transition-opacity duration-500 ${
          enteringGarage ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Top-Left Brand Signature */}
        <header className="max-w-md">
          <div className="flex items-center gap-3">
            <span className="inline-block w-8 h-[3px] bg-[#f97316]" />
            <span className="font-mono text-[11px] tracking-[0.32em] uppercase text-zinc-400">
              Kerala Open-World Driving Simulator
            </span>
          </div>
          <h1 className="mt-3 font-display text-5xl sm:text-7xl font-black tracking-[0.06em] uppercase text-white leading-none">
            MUD<span className="text-[#f97316]">LANDS</span>
          </h1>
          <p className="mt-3 text-xs sm:text-sm text-zinc-400 tracking-wide">
            14 Real Kerala Districts · Off-Road Physics · 25 Custom Vehicles
          </p>
        </header>

        {/* Bottom-Left Clean AAA Game Start Menu */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
          <nav className="flex flex-col gap-3 w-full max-w-[280px]" aria-label="Opening menu">
            <button
              type="button"
              onClick={handleStartGame}
              onMouseEnter={() => soundEngine.playUiHover()}
              className="group flex items-center justify-between px-6 py-4 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-base font-extrabold tracking-[0.16em] uppercase transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Play className="w-4 h-4 fill-current" />
                Start Game
              </span>
              <ChevronRight className="w-5 h-5 transition-transform group-hover:translate-x-1" />
            </button>

            {hasSavedProgress && (
              <button
                type="button"
                onClick={handleContinue}
                onMouseEnter={() => soundEngine.playUiHover()}
                className="group flex items-center justify-between px-6 py-3.5 bg-[#12161d] hover:bg-[#1a202b] border border-zinc-700/80 hover:border-zinc-500 text-zinc-100 font-display text-sm font-bold tracking-[0.14em] uppercase transition-colors cursor-pointer"
              >
                <span>Continue Drive</span>
                <ChevronRight className="w-4 h-4 text-zinc-400 transition-transform group-hover:translate-x-1 group-hover:text-white" />
              </button>
            )}

            <button
              type="button"
              onClick={handleSettings}
              onMouseEnter={() => soundEngine.playUiHover()}
              className="flex items-center gap-2.5 px-6 py-3 bg-[#0e1117]/90 hover:bg-[#181d27] border border-zinc-800/90 text-zinc-300 hover:text-white font-display text-xs font-bold tracking-[0.16em] uppercase transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4 text-zinc-400" />
              Settings
            </button>
          </nav>

          {/* Subtle Bottom-Right Active Rig Caption */}
          <div className="hidden sm:block text-right">
            <div className="font-mono text-[10px] tracking-[0.24em] uppercase text-zinc-500">
              Garage Bay 01
            </div>
            <div className="mt-1 font-display text-lg font-bold tracking-wider uppercase text-zinc-200">
              {vehicleCfg.name}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

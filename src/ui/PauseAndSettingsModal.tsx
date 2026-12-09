import { useRef, useState } from 'react';
import {
  Activity,
  Download,
  Globe,
  Maximize2,
  Minimize2,
  Palette,
  Play,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import {
  exportSaveBackupEnvelope,
  importSaveBackupEnvelope,
} from '../storage/cloudSaveMigration';
import { soundEngine } from '../audio/soundEngine';
import type { GraphicsQuality } from '../types/game';

interface PauseAndSettingsModalProps {
  onNavigateHome?: () => void;
  onNavigateGarage?: () => void;
}

export function PauseAndSettingsModal({
  onNavigateHome,
  onNavigateGarage,
}: PauseAndSettingsModalProps) {
  const isPaused = useGameStore((s) => s.isPaused);
  const setPaused = useGameStore((s) => s.setPaused);
  const activePanel = useGameStore((s) => s.activePanel);
  const openPanel = useGameStore((s) => s.openPanel);
  const closePanels = useGameStore((s) => s.closePanels);

  const mobileSettings = useGameStore((s) => s.mobileSettings);
  const updateMobileSettings = useGameStore((s) => s.updateMobileSettings);
  const displaySettings = useGameStore((s) => s.displaySettings);
  const updateDisplaySettings = useGameStore((s) => s.updateDisplaySettings);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const touchControlsOverride = useGameStore((s) => s.touchControlsOverride);
  const setTouchControlsOverride = useGameStore((s) => s.setTouchControlsOverride);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const setAudioMuted = useGameStore((s) => s.setAudioMuted);
  const audioVolume = useGameStore((s) => s.audioVolume);
  const setAudioVolume = useGameStore((s) => s.setAudioVolume);
  const analyticsConsent = useGameStore((s) => s.analyticsConsent);
  const setAnalyticsConsent = useGameStore((s) => s.setAnalyticsConsent);
  const triggerRecovery = useGameStore((s) => s.triggerRecovery);
  const triggerHardResetToVillage = useGameStore((s) => s.triggerHardResetToVillage);

  const [settingsTab, setSettingsTab] = useState<'controls' | 'graphics' | 'audio' | 'save'>('controls');
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(
    typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showSettings = activePanel === 'settings';
  if (!isPaused && !showSettings) return null;

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
        updateDisplaySettings({ fullscreenPreferred: true });
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
        updateDisplaySettings({ fullscreenPreferred: false });
      }
    } catch {
      setBackupNotice('Fullscreen toggle is restricted in this browser frame.');
    }
  };

  const handleExportSave = async () => {
    try {
      const envelope = await exportSaveBackupEnvelope();
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `mudlands-save-v${envelope.gameVersion}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupNotice('Save backup JSON downloaded cleanly.');
    } catch {
      setBackupNotice('Could not export save backup.');
    }
  };

  const handleImportSave = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await importSaveBackupEnvelope(text);
      if (!res.ok || !res.state) {
        setBackupNotice(res.error || 'Import failed.');
      } else {
        const s = res.state;
        useGameStore.getState().hydrateFromStorage({
          odometerKm: s.odometerKm,
          moneyInr: s.moneyInr,
          discoveredLandmarks: s.discoveredLandmarks,
          timeOfDay: s.settings.timeOfDay,
          weather: s.settings.weather,
          cameraMode: s.settings.cameraMode,
          audioMuted: s.settings.audioMuted,
          audioVolume: s.settings.audioVolume,
          autoTimeCycle: s.settings.autoTimeCycle,
          touchControlsOverride: s.settings.touchControlsOverride,
          graphicsQuality: s.settings.graphicsQuality,
          lastPosition: s.lastPosition,
          lastYaw: s.lastYaw,
          vehicleCondition: s.vehicleCondition,
          customization: s.customization,
          mobileSettings: s.mobileSettings,
          displaySettings: s.displaySettings,
          analyticsConsent: s.analyticsConsent,
        });
        setBackupNotice('Save backup restored into local IndexedDB.');
      }
    } catch {
      setBackupNotice('Failed to read backup file.');
    }
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      {showSettings ? (
        <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#111419] border border-white/15 rounded-md shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#0d1014]">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="w-4 h-4 text-orange-400" />
              <h2 className="font-display text-base font-bold tracking-[0.12em] text-white">
                SIMULATOR & MOBILE SETTINGS
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                closePanels();
              }}
              aria-label="Close Settings"
              className="w-8 h-8 rounded bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex border-b border-white/10 bg-[#0e1116] px-4 gap-1 overflow-x-auto">
            {(
              [
                { id: 'controls', label: 'Touch & Steering' },
                { id: 'graphics', label: 'Display & FPS' },
                { id: 'audio', label: 'Audio & Haptics' },
                { id: 'save', label: 'Save & Privacy' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSettingsTab(t.id)}
                className={`px-3.5 py-2.5 text-xs font-display font-semibold tracking-wider border-b-2 transition-colors whitespace-nowrap ${
                  settingsTab === t.id
                    ? 'border-orange-500 text-orange-400'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
            {settingsTab === 'controls' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-[#161a21] border border-white/10 rounded p-3.5 space-y-2">
                    <p className="text-xs font-display font-bold tracking-wider text-zinc-200 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-orange-400" />
                      TOUCH CONTROLS VISIBILITY
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['auto', 'on', 'off'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setTouchControlsOverride(m)}
                          className={`py-1.5 rounded text-xs font-mono uppercase font-semibold border ${
                            touchControlsOverride === m
                              ? 'bg-orange-500 text-zinc-950 border-orange-400'
                              : 'bg-[#0e1116] text-zinc-300 border-white/10 hover:border-white/25'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Auto displays touch controls on phones/tablets and hides them on desktop.
                    </p>
                  </div>

                  <div className="bg-[#161a21] border border-white/10 rounded p-3.5 space-y-2">
                    <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                      MOBILE STEERING MODE
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { id: 'wheel', label: 'Steering Wheel' },
                          { id: 'arrows', label: 'Left / Right Arrows' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateMobileSettings({ steeringMode: opt.id })}
                          className={`py-1.5 px-2 rounded text-xs font-semibold border ${
                            mobileSettings.steeringMode === opt.id
                              ? 'bg-orange-500 text-zinc-950 border-orange-400'
                              : 'bg-[#0e1116] text-zinc-300 border-white/10 hover:border-white/25'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Rotatable wheel links directly to Rapier3D steering & cockpit hands.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block bg-[#161a21] border border-white/10 rounded p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-zinc-300">STEERING SENSITIVITY</span>
                      <span className="text-orange-400 tabular-nums">
                        {mobileSettings.steeringSensitivity.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={mobileSettings.steeringSensitivity}
                      onChange={(e) =>
                        updateMobileSettings({ steeringSensitivity: Number(e.target.value) })
                      }
                      className="w-full accent-orange-500"
                    />
                  </label>

                  <label className="block bg-[#161a21] border border-white/10 rounded p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-zinc-300">WHEEL LOCK RANGE</span>
                      <span className="text-orange-400 tabular-nums">
                        ±{mobileSettings.steeringRangeDeg}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={270}
                      max={540}
                      step={30}
                      value={mobileSettings.steeringRangeDeg}
                      onChange={(e) =>
                        updateMobileSettings({ steeringRangeDeg: Number(e.target.value) })
                      }
                      className="w-full accent-orange-500"
                    />
                  </label>

                  <label className="block bg-[#161a21] border border-white/10 rounded p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-zinc-300">CAMERA LOOK SENSITIVITY</span>
                      <span className="text-orange-400 tabular-nums">
                        {mobileSettings.cameraSensitivity.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.0}
                      step={0.05}
                      value={mobileSettings.cameraSensitivity}
                      onChange={(e) =>
                        updateMobileSettings({ cameraSensitivity: Number(e.target.value) })
                      }
                      className="w-full accent-orange-500"
                    />
                  </label>

                  <label className="block bg-[#161a21] border border-white/10 rounded p-3.5 space-y-2">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="text-zinc-300">TOUCH HUD OPACITY</span>
                      <span className="text-orange-400 tabular-nums">
                        {Math.round(mobileSettings.hudOpacity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.45}
                      max={1.0}
                      step={0.05}
                      value={mobileSettings.hudOpacity}
                      onChange={(e) =>
                        updateMobileSettings({ hudOpacity: Number(e.target.value) })
                      }
                      className="w-full accent-orange-500"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-[#161a21] border border-white/10 rounded p-3.5 space-y-2">
                    <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                      MOBILE BUTTON SIZE
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['compact', 'normal', 'large'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => updateMobileSettings({ buttonSize: sz })}
                          className={`py-1.5 rounded text-xs font-mono uppercase border ${
                            mobileSettings.buttonSize === sz
                              ? 'bg-orange-500 text-zinc-950 border-orange-400 font-bold'
                              : 'bg-[#0e1116] text-zinc-300 border-white/10'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#161a21] border border-white/10 rounded p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                        OPTIONAL CLUTCH PEDAL
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Display manual clutch pedal on mobile controls.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateMobileSettings({ showClutchPedal: !mobileSettings.showClutchPedal })
                      }
                      className={`px-3 py-1.5 rounded text-xs font-mono font-bold border ${
                        mobileSettings.showClutchPedal
                          ? 'bg-orange-500 text-zinc-950 border-orange-400'
                          : 'bg-[#0e1116] text-zinc-400 border-white/10'
                      }`}
                    >
                      {mobileSettings.showClutchPedal ? 'ON' : 'OFF'}
                    </button>
                  </div>
                </div>
              </>
            )}

            {settingsTab === 'graphics' && (
              <div className="space-y-4">
                <div className="bg-[#161a21] border border-white/10 rounded p-4 space-y-2.5">
                  <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                    GRAPHICS QUALITY PRESET
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setGraphicsQuality(q)}
                        className={`py-2 rounded text-xs font-display uppercase font-bold tracking-wider border ${
                          graphicsQuality === q
                            ? 'bg-orange-500 text-zinc-950 border-orange-400'
                            : 'bg-[#0e1116] text-zinc-300 border-white/10 hover:border-white/25'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-[#161a21] border border-white/10 rounded p-4 space-y-2">
                    <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                      FPS LIMIT CAP
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([0, 30, 45, 60] as const).map((cap) => (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => updateMobileSettings({ fpsLimit: cap })}
                          className={`py-1.5 rounded text-xs font-mono border ${
                            mobileSettings.fpsLimit === cap
                              ? 'bg-orange-500 text-zinc-950 border-orange-400 font-bold'
                              : 'bg-[#0e1116] text-zinc-300 border-white/10'
                          }`}
                        >
                          {cap === 0 ? 'MAX' : `${cap}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-[#161a21] border border-white/10 rounded p-4 space-y-2">
                    <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                      RENDER RESOLUTION SCALE
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([0.75, 0.85, 1.0, 1.25] as const).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => updateDisplaySettings({ resolutionScale: sc })}
                          className={`py-1.5 rounded text-xs font-mono border ${
                            displaySettings.resolutionScale === sc
                              ? 'bg-orange-500 text-zinc-950 border-orange-400 font-bold'
                              : 'bg-[#0e1116] text-zinc-300 border-white/10'
                          }`}
                        >
                          {Math.round(sc * 100)}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-[#161a21] border border-white/10 rounded p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                      DISPLAY MODE (FULLSCREEN / WINDOWED)
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Switch between immersive fullscreen and windowed viewport on Desktop & Windows.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="px-3.5 py-2 rounded bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center gap-1.5 whitespace-nowrap"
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
            )}

            {settingsTab === 'audio' && (
              <div className="space-y-4">
                <div className="bg-[#161a21] border border-white/10 rounded p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-display font-bold tracking-wider text-zinc-200">
                      MASTER ENGINE & ENVIRONMENT VOLUME
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.unlock();
                        setAudioMuted(!audioMuted);
                      }}
                      className="px-2.5 py-1 rounded bg-[#0e1116] border border-white/10 text-xs text-zinc-200 flex items-center gap-1.5"
                    >
                      {audioMuted ? <VolumeX className="w-3.5 h-3.5 text-red-400" /> : <Volume2 className="w-3.5 h-3.5 text-orange-400" />}
                      <span>{audioMuted ? 'Muted' : `${Math.round(audioVolume * 100)}%`}</span>
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={audioVolume}
                    onChange={(e) => {
                      soundEngine.unlock();
                      setAudioVolume(Number(e.target.value));
                    }}
                    className="w-full accent-orange-500"
                  />
                </div>

                <div className="bg-[#161a21] border border-white/10 rounded p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                      MOBILE HAPTIC VIBRATION
                    </p>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Subtle tactile pulse on gear shifts, diff-lock, and switches on supported Android phones.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateMobileSettings({ vibrationEnabled: !mobileSettings.vibrationEnabled })
                    }
                    className={`px-3.5 py-1.5 rounded text-xs font-mono font-bold border ${
                      mobileSettings.vibrationEnabled
                        ? 'bg-orange-500 text-zinc-950 border-orange-400'
                        : 'bg-[#0e1116] text-zinc-400 border-white/10'
                    }`}
                  >
                    {mobileSettings.vibrationEnabled ? 'ENABLED' : 'OFF'}
                  </button>
                </div>
              </div>
            )}

            {settingsTab === 'save' && (
              <div className="space-y-4">
                <div className="bg-[#161a21] border border-white/10 rounded p-4 space-y-3">
                  <p className="text-xs font-display font-bold tracking-wider text-zinc-200">
                    LOCAL SAVE BACKUP & CROSS-PLATFORM TRANSFER (SCHEMA V2)
                  </p>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Your vehicle condition, odometer, wallet, landmarks, and owned cosmetics are saved locally in IndexedDB. Export a verified JSON backup to transfer saves between Web, Android, and Windows. Account-based cloud sync is prepared and awaits connecting a hosted backend account service.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleExportSave()}
                      className="px-3.5 py-2 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Save JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded bg-[#0e1116] hover:bg-white/10 border border-white/15 text-zinc-200 font-display text-xs font-bold tracking-wider flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Import Save JSON</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/json"
                      onChange={(e) => void handleImportSave(e)}
                      className="hidden"
                    />
                  </div>
                  {backupNotice && (
                    <p className="text-xs font-mono text-orange-300 bg-orange-500/10 border border-orange-500/30 rounded px-3 py-2">
                      {backupNotice}
                    </p>
                  )}
                </div>

                <div className="bg-[#161a21] border border-white/10 rounded p-4 space-y-2.5">
                  <p className="text-xs font-display font-bold tracking-wider text-zinc-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    PRIVACY-CONSCIOUS ANONYMOUS ANALYTICS
                  </p>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Optional aggregate gameplay metrics only (sessions, vehicle/cosmetic popularity, landmarks). Never collects names, emails, IP profiles, or personal identifiers.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAnalyticsConsent('granted')}
                      className={`px-3 py-1.5 rounded text-xs font-semibold border ${
                        analyticsConsent === 'granted'
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-[#0e1116] border-white/10 text-zinc-400'
                      }`}
                    >
                      Allow Anonymous Metrics
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalyticsConsent('declined')}
                      className={`px-3 py-1.5 rounded text-xs font-semibold border ${
                        analyticsConsent === 'declined'
                          ? 'bg-zinc-700/40 border-zinc-400 text-zinc-200'
                          : 'bg-[#0e1116] border-white/10 text-zinc-400'
                      }`}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-white/10 bg-[#0d1014] flex justify-end gap-2">
            {isPaused && (
              <button
                type="button"
                onClick={() => {
                  closePanels();
                }}
                className="px-4 py-2 rounded bg-white/10 hover:bg-white/15 text-xs font-display font-bold tracking-wider text-white"
              >
                Back to Pause Menu
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                closePanels();
                setPaused(false);
              }}
              className="px-4 py-2 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 text-xs font-display font-bold tracking-wider"
            >
              Resume Driving
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-md bg-[#111419] border border-white/15 rounded-md shadow-2xl overflow-hidden">
          <div className="px-6 py-5 border-b border-white/10 bg-[#0c0e12]">
            <p className="text-[11px] font-mono tracking-[0.2em] text-orange-400 uppercase">
              Simulation Paused
            </p>
            <h2 className="font-display text-2xl font-bold tracking-[0.12em] text-white mt-1">
              MUDLANDS
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              MUD-01 Village Valley · Physics & audio safely frozen
            </p>
          </div>

          <div className="p-5 space-y-2.5">
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="w-full py-3 px-4 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-sm font-bold tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>RESUME DRIVING</span>
            </button>

            <button
              type="button"
              onClick={() => openPanel('settings')}
              className="w-full py-2.5 px-4 rounded bg-[#181c24] hover:bg-[#1e242e] border border-white/10 text-zinc-100 font-display text-xs font-bold tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4 text-orange-400" />
              <span>SETTINGS (MOBILE, GRAPHICS, SAVE)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPaused(false);
                closePanels();
                if (onNavigateGarage) {
                  onNavigateGarage();
                } else {
                  openPanel('shop');
                }
              }}
              className="w-full py-2.5 px-4 rounded bg-[#181c24] hover:bg-[#1e242e] border border-white/10 text-zinc-100 font-display text-xs font-bold tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <Palette className="w-4 h-4 text-orange-400" />
              <span>EXIT TO GARAGE &amp; SHOP (BUY VEHICLES &amp; ITEMS)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPaused(false);
                openPanel('diagnostics');
              }}
              className="w-full py-2.5 px-4 rounded bg-[#181c24] hover:bg-[#1e242e] border border-white/10 text-zinc-100 font-display text-xs font-bold tracking-wider flex items-center justify-center gap-2 transition-colors"
            >
              <Activity className="w-4 h-4 text-orange-400" />
              <span>VEHICLE SYSTEMS & DAMAGE</span>
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  triggerRecovery();
                  setPaused(false);
                }}
                className="py-2.5 px-3 rounded bg-[#161920] hover:bg-[#1e232c] border border-white/10 text-zinc-200 font-display text-[11px] font-bold tracking-wider flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-orange-400" />
                <span>RECOVER</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHardResetToVillage();
                  setPaused(false);
                }}
                className="py-2.5 px-3 rounded bg-[#161920] hover:bg-[#1e232c] border border-white/10 text-zinc-200 font-display text-[11px] font-bold tracking-wider flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                <span>RESET VILLAGE</span>
              </button>
            </div>

            {onNavigateHome && (
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  closePanels();
                  onNavigateHome();
                }}
                className="w-full py-2.5 px-4 rounded bg-transparent hover:bg-white/5 border border-white/10 text-zinc-400 hover:text-white font-display text-xs font-semibold tracking-wider flex items-center justify-center gap-2 transition-colors mt-2"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>OFFICIAL MUDLANDS WEBSITE</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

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
import {
  ALL_GRAPHICS_QUALITIES,
  GRAPHICS_PRESETS,
  detectRecommendedGraphicsQuality,
} from '../scene/graphicsConfig';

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-sm p-4">
      {showSettings ? (
        <div className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[#090c12]/96 border border-white/14 border-t-2 border-t-[#38bdf8] shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-black/70">
            <div className="flex items-center gap-2.5">
              <SlidersHorizontal className="w-4 h-4 text-[#38bdf8]" />
              <h2 className="font-display text-xl font-medium tracking-[0.14em] uppercase text-white">
                Simulator & Mobile Settings
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                closePanels();
              }}
              aria-label="Close Settings"
              className="w-8 h-8 bg-white/6 hover:bg-white/15 flex items-center justify-center text-zinc-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex border-b border-white/10 bg-black/50 px-4 gap-1 overflow-x-auto">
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
                className={`px-3.5 py-2.5 text-sm font-display font-medium tracking-[0.12em] uppercase border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  settingsTab === t.id
                    ? 'border-[#38bdf8] text-white'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
            {settingsTab === 'controls' && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200 flex items-center gap-1.5">
                      <Smartphone className="w-3.5 h-3.5 text-[#38bdf8]" />
                      Touch Controls Visibility
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['auto', 'on', 'off'] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setTouchControlsOverride(m)}
                          className={`py-1.5 text-xs font-mono uppercase border transition-colors cursor-pointer ${
                            touchControlsOverride === m
                              ? 'bg-white text-zinc-950 border-white font-medium'
                              : 'bg-black/60 text-zinc-300 border-white/10 hover:border-white/30'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      Auto displays touch controls on phones/tablets and hides them on desktop.
                    </p>
                  </div>

                  <div className="bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      Mobile Steering Mode
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'joystick', label: 'Joystick' },
                          { id: 'wheel', label: 'Wheel' },
                          { id: 'arrows', label: 'Arrows' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateMobileSettings({ steeringMode: opt.id })}
                          className={`py-1.5 px-2 text-xs font-medium border transition-colors cursor-pointer ${
                            mobileSettings.steeringMode === opt.id
                              ? 'bg-white text-zinc-950 border-white'
                              : 'bg-black/60 text-zinc-300 border-white/10 hover:border-white/30'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[11px] text-zinc-500">
                      Analog joystick, rotatable wheel, or directional arrows — all feed directly into Rapier3D physics.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <div className="flex justify-between text-[11px] font-mono uppercase tracking-[0.12em]">
                      <span className="text-zinc-300">Steering Sensitivity</span>
                      <span className="text-[#38bdf8] tabular-nums">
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
                      className="w-full mud-slider"
                    />
                  </label>

                  <label className="block bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <div className="flex justify-between text-[11px] font-mono uppercase tracking-[0.12em]">
                      <span className="text-zinc-300">Wheel Lock Range</span>
                      <span className="text-[#38bdf8] tabular-nums">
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
                      className="w-full mud-slider"
                    />
                  </label>

                  <label className="block bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <div className="flex justify-between text-[11px] font-mono uppercase tracking-[0.12em]">
                      <span className="text-zinc-300">Camera Look Sensitivity</span>
                      <span className="text-[#38bdf8] tabular-nums">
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
                      className="w-full mud-slider"
                    />
                  </label>

                  <label className="block bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <div className="flex justify-between text-[11px] font-mono uppercase tracking-[0.12em]">
                      <span className="text-zinc-300">Touch HUD Opacity</span>
                      <span className="text-[#38bdf8] tabular-nums">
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
                      className="w-full mud-slider"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      Mobile Button Size
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['compact', 'normal', 'large'] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() => updateMobileSettings({ buttonSize: sz })}
                          className={`py-1.5 text-xs font-mono uppercase border transition-colors cursor-pointer ${
                            mobileSettings.buttonSize === sz
                              ? 'bg-white text-zinc-950 border-white font-medium'
                              : 'bg-black/60 text-zinc-300 border-white/10 hover:border-white/30'
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white/[0.03] border border-white/10 p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                        Optional Clutch Pedal
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Display manual clutch pedal on mobile controls.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateMobileSettings({ showClutchPedal: !mobileSettings.showClutchPedal })
                      }
                      className={`px-3 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                        mobileSettings.showClutchPedal
                          ? 'bg-[#38bdf8] text-zinc-950 border-[#38bdf8] font-medium'
                          : 'bg-black/60 text-zinc-400 border-white/10 hover:border-white/30'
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
                <div className="bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      Graphics Quality Preset (5 Tiers)
                    </p>
                    <button
                      type="button"
                      onClick={() => setGraphicsQuality(detectRecommendedGraphicsQuality().quality)}
                      className="text-[11px] font-mono text-[#38bdf8] hover:text-sky-300 cursor-pointer"
                    >
                      Auto-Detect
                    </button>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {ALL_GRAPHICS_QUALITIES.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setGraphicsQuality(q)}
                        className={`py-2 text-[11px] font-display uppercase font-medium tracking-[0.12em] border transition-colors cursor-pointer ${
                          graphicsQuality === q
                            ? 'bg-white text-zinc-950 border-white'
                            : 'bg-black/60 text-zinc-300 border-white/10 hover:border-white/30'
                        }`}
                      >
                        {GRAPHICS_PRESETS[q].shortLabel}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {(GRAPHICS_PRESETS[graphicsQuality] ?? GRAPHICS_PRESETS.high).label}:{' '}
                    {(GRAPHICS_PRESETS[graphicsQuality] ?? GRAPHICS_PRESETS.high).targetNote}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      FPS Limit Cap
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([0, 30, 45, 60] as const).map((cap) => (
                        <button
                          key={cap}
                          type="button"
                          onClick={() => updateMobileSettings({ fpsLimit: cap })}
                          className={`py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                            mobileSettings.fpsLimit === cap
                              ? 'bg-white text-zinc-950 border-white font-medium'
                              : 'bg-black/60 text-zinc-300 border-white/10 hover:border-white/30'
                          }`}
                        >
                          {cap === 0 ? 'MAX' : `${cap}`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      Render Resolution Scale
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {([0.75, 0.85, 1.0, 1.25] as const).map((sc) => (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => updateDisplaySettings({ resolutionScale: sc })}
                          className={`py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                            displaySettings.resolutionScale === sc
                              ? 'bg-white text-zinc-950 border-white font-medium'
                              : 'bg-black/60 text-zinc-300 border-white/10 hover:border-white/30'
                          }`}
                        >
                          {Math.round(sc * 100)}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="bg-white/[0.03] border border-white/10 p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      Display Mode (Fullscreen / Windowed)
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Switch between immersive fullscreen and windowed viewport on Desktop & Windows.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleFullscreen()}
                    className="px-3.5 py-2 bg-white/10 hover:bg-white/18 border border-white/15 text-xs font-display font-medium tracking-[0.14em] uppercase text-white flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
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
                <div className="bg-white/[0.03] border border-white/10 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      Master Engine & Environment Volume
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.unlock();
                        setAudioMuted(!audioMuted);
                      }}
                      className="px-2.5 py-1 bg-black/60 border border-white/10 hover:border-white/25 text-xs text-zinc-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      {audioMuted ? (
                        <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#38bdf8]" />
                      )}
                      <span className="font-mono tabular-nums">
                        {audioMuted ? 'MUTED' : `${Math.round(audioVolume * 100)}%`}
                      </span>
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
                    className="w-full mud-slider"
                  />
                </div>

                <div className="bg-white/[0.03] border border-white/10 p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                      Mobile Haptic Vibration
                    </p>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Subtle tactile pulse on gear shifts, diff-lock, and switches on supported Android phones.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateMobileSettings({ vibrationEnabled: !mobileSettings.vibrationEnabled })
                    }
                    className={`px-3.5 py-1.5 text-xs font-mono border transition-colors cursor-pointer ${
                      mobileSettings.vibrationEnabled
                        ? 'bg-[#38bdf8] text-zinc-950 border-[#38bdf8] font-medium'
                        : 'bg-black/60 text-zinc-400 border-white/10 hover:border-white/30'
                    }`}
                  >
                    {mobileSettings.vibrationEnabled ? 'ENABLED' : 'OFF'}
                  </button>
                </div>
              </div>
            )}

            {settingsTab === 'save' && (
              <div className="space-y-4">
                <div className="bg-white/[0.03] border border-white/10 p-4 space-y-3">
                  <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200">
                    Local Save Backup & Transfer
                  </p>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Your vehicle condition, odometer, wallet, landmarks, and owned cosmetics are saved locally in IndexedDB. Export a verified JSON backup to transfer saves between Web, Android, and Windows.
                  </p>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => void handleExportSave()}
                      className="px-4 py-2 bg-white hover:bg-zinc-200 text-zinc-950 font-display text-xs font-medium uppercase tracking-[0.16em] flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Save JSON</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-zinc-200 font-display text-xs font-medium uppercase tracking-[0.16em] flex items-center gap-1.5 transition-colors cursor-pointer"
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
                    <p className="text-xs font-mono text-[#38bdf8] bg-[#38bdf8]/10 border border-[#38bdf8]/30 px-3 py-2">
                      {backupNotice}
                    </p>
                  )}
                </div>

                <div className="bg-white/[0.03] border border-white/10 p-4 space-y-2.5">
                  <p className="text-xs font-display font-medium tracking-[0.16em] uppercase text-zinc-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Privacy-Conscious Anonymous Analytics
                  </p>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Optional aggregate gameplay metrics only (sessions, vehicle/cosmetic popularity, landmarks). Never collects names, emails, IP profiles, or personal identifiers.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAnalyticsConsent('granted')}
                      className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                        analyticsConsent === 'granted'
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                          : 'bg-black/60 border-white/10 text-zinc-400 hover:border-white/25'
                      }`}
                    >
                      Allow Anonymous Metrics
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalyticsConsent('declined')}
                      className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                        analyticsConsent === 'declined'
                          ? 'bg-white/15 border-white/40 text-white'
                          : 'bg-black/60 border-white/10 text-zinc-400 hover:border-white/25'
                      }`}
                    >
                      Decline
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="px-5 py-3 border-t border-white/10 bg-black/70 flex justify-end gap-2">
            {isPaused && (
              <button
                type="button"
                onClick={() => {
                  closePanels();
                }}
                className="px-4 py-2 bg-white/10 hover:bg-white/18 text-xs font-display font-medium tracking-[0.14em] uppercase text-white cursor-pointer"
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
              className="px-4 py-2 bg-white hover:bg-[#38bdf8] text-zinc-950 text-xs font-display font-medium tracking-[0.14em] uppercase transition-colors cursor-pointer"
            >
              Resume Driving
            </button>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-md bg-[#090c12]/96 border border-white/15 border-t-2 border-t-[#38bdf8] shadow-2xl overflow-hidden">
          <div className="px-6 py-5 border-b border-white/10 bg-black/75">
            <p className="text-[10px] font-mono tracking-[0.24em] text-[#38bdf8] uppercase">
              Paused
            </p>
            <h2 className="font-display text-3xl font-medium tracking-[0.14em] uppercase text-white mt-0.5">
              MUDLANDS
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              MUD-01 Village Valley · Simulation safely frozen
            </p>
          </div>

          <div className="p-5 space-y-1.5">
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="w-full py-3 px-4 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-base font-medium tracking-[0.16em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume Driving</span>
            </button>

            <button
              type="button"
              onClick={() => openPanel('settings')}
              className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white hover:text-zinc-950 border border-white/10 text-zinc-100 font-display text-sm font-medium tracking-[0.14em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#38bdf8]" />
              <span>Settings (Controls, Graphics, Save)</span>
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
              className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white hover:text-zinc-950 border border-white/10 text-zinc-100 font-display text-sm font-medium tracking-[0.14em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Palette className="w-4 h-4 text-[#38bdf8]" />
              <span>Return to 3D Garage</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setPaused(false);
                openPanel('diagnostics');
              }}
              className="w-full py-2.5 px-4 bg-white/[0.04] hover:bg-white hover:text-zinc-950 border border-white/10 text-zinc-100 font-display text-sm font-medium tracking-[0.14em] uppercase flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Activity className="w-4 h-4 text-[#38bdf8]" />
              <span>Vehicle Systems & Damage</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  triggerRecovery();
                  setPaused(false);
                }}
                className="py-2.5 px-3 bg-white/[0.04] hover:bg-white hover:text-zinc-950 border border-white/10 text-zinc-200 font-display text-xs font-medium tracking-[0.14em] uppercase flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#38bdf8]" />
                <span>Recover</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHardResetToVillage();
                  setPaused(false);
                }}
                className="py-2.5 px-3 bg-white/[0.04] hover:bg-white hover:text-zinc-950 border border-white/10 text-zinc-200 font-display text-xs font-medium tracking-[0.14em] uppercase flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#f5c542]" />
                <span>Reset Village</span>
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
                className="w-full py-2.5 px-4 bg-transparent hover:bg-white/8 border border-white/10 text-zinc-400 hover:text-white font-display text-xs font-medium tracking-[0.14em] uppercase flex items-center justify-center gap-2 transition-colors mt-2 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Main Game Menu</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import { X, Sun, CloudFog, CloudRain, Volume2, VolumeX, MapPin, Lock, Check } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { MUD01_LANDMARKS, REGION_LIST } from '../world/regions';
import type { CameraMode, GraphicsQuality, WeatherType } from '../types/game';

function formatHour(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function EnvironmentDrawer() {
  const activePanel = useGameStore((s) => s.activePanel);
  const openPanel = useGameStore((s) => s.openPanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const discoveredDistricts = useGameStore((s) => s.discoveredDistricts);

  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const setTimeOfDay = useGameStore((s) => s.setTimeOfDay);
  const autoTimeCycle = useGameStore((s) => s.autoTimeCycle);
  const setAutoTimeCycle = useGameStore((s) => s.setAutoTimeCycle);
  const weather = useGameStore((s) => s.weather);
  const setWeather = useGameStore((s) => s.setWeather);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const setGraphicsQuality = useGameStore((s) => s.setGraphicsQuality);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const setAudioMuted = useGameStore((s) => s.setAudioMuted);
  const audioVolume = useGameStore((s) => s.audioVolume);
  const setAudioVolume = useGameStore((s) => s.setAudioVolume);
  const touchControlsOverride = useGameStore((s) => s.touchControlsOverride);
  const setTouchControlsOverride = useGameStore((s) => s.setTouchControlsOverride);
  const transmissionMode = useGameStore((s) => s.transmissionMode);
  const setTransmissionMode = useGameStore((s) => s.setTransmissionMode);
  const discoveredLandmarks = useGameStore((s) => s.discoveredLandmarks);

  if (
    activePanel !== 'environment' &&
    activePanel !== 'regions' &&
    activePanel !== 'controls'
  ) {
    return null;
  }

  const weatherOptions: Array<{ id: WeatherType; label: string; icon: typeof Sun }> = [
    { id: 'clear', label: 'Clear', icon: Sun },
    { id: 'mist', label: 'Valley Mist', icon: CloudFog },
    { id: 'rain', label: 'Monsoon Rain', icon: CloudRain },
  ];

  const timePresets = [
    { label: 'Dawn', hour: 6.4 },
    { label: 'Midday', hour: 11.5 },
    { label: 'Dusk', hour: 17.8 },
    { label: 'Night', hour: 21.5 },
  ];

  const cameraOptions: Array<{ id: CameraMode; label: string }> = [
    { id: 'cockpit', label: '1 · Driver Cockpit' },
    { id: 'chase', label: '2 · Third-Person View' },
  ];

  const qualityOptions: Array<{ id: GraphicsQuality; label: string }> = [
    { id: 'low', label: 'Low' },
    { id: 'medium', label: 'Medium' },
    { id: 'high', label: 'High' },
  ];

  return (
    <div className="fixed top-16 right-4 z-30 w-[min(390px,calc(100vw-2rem))] max-h-[calc(100vh-11rem)] overflow-y-auto bg-[#13161b]/95 border border-white/12 rounded-md text-zinc-100 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <h2 className="font-display text-sm font-semibold tracking-wider text-white">
          {activePanel === 'environment' && 'Atmosphere, Camera & Graphics'}
          {activePanel === 'regions' && 'World Regions & Landmarks'}
          {activePanel === 'controls' && 'Driving Controls & Off-Road Guide'}
        </h2>
        <button
          type="button"
          onClick={closePanels}
          aria-label="Close panel"
          className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Atmosphere & Settings Tab */}
      {activePanel === 'environment' && (
        <div className="p-4 space-y-5">
          {/* Weather Selection */}
          <div>
            <div className="flex items-center justify-between text-xs text-zinc-400 mb-2">
              <span>Weather Conditions</span>
              <span className="text-zinc-300">Alters soil, mud & glass</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {weatherOptions.map((opt) => {
                const Icon = opt.icon;
                const active = weather === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setWeather(opt.id)}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-orange-500 text-zinc-950 border-orange-400 font-semibold'
                        : 'bg-[#1b1f26] text-zinc-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time of Day */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-zinc-400">Time of Day</span>
              <span className="font-mono tabular-nums text-white font-semibold">
                {formatHour(timeOfDay)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={23.95}
              step={0.05}
              value={timeOfDay}
              onChange={(e) => setTimeOfDay(parseFloat(e.target.value))}
              className="mud-slider w-full"
            />
            <div className="grid grid-cols-4 gap-1.5 mt-2.5">
              {timePresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setTimeOfDay(p.hour)}
                  className="py-1.5 px-2 rounded text-xs bg-[#1b1f26] hover:bg-[#252b34] border border-white/10 text-zinc-200 transition-colors whitespace-nowrap"
                >
                  {p.label}
                </button>
              ))}
            </div>
            <label className="mt-3 flex items-center justify-between text-xs text-zinc-300 cursor-pointer">
              <span>Live Day/Night Progression</span>
              <input
                type="checkbox"
                checked={autoTimeCycle}
                onChange={(e) => setAutoTimeCycle(e.target.checked)}
                className="accent-orange-500 w-4 h-4"
              />
            </label>
          </div>

          {/* Strictly Two Primary Camera Modes */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-zinc-400">Camera View (2 Modes)</span>
              <span className="text-zinc-500 font-mono">Keys 1–2 / C</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {cameraOptions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCameraMode(c.id)}
                  className={`py-2 px-2 rounded text-xs font-medium border transition-colors whitespace-nowrap ${
                    cameraMode === c.id
                      ? 'bg-orange-500 text-zinc-950 border-orange-400 font-semibold'
                      : 'bg-[#1b1f26] text-zinc-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          {/* Graphics Quality Profile */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-zinc-400">Graphics & Performance</span>
              <span className="text-zinc-500">Shadows, DPR & Mirror</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {qualityOptions.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setGraphicsQuality(q.id)}
                  className={`py-1.5 px-2 rounded text-xs font-medium border transition-colors ${
                    graphicsQuality === q.id
                      ? 'bg-orange-500 text-zinc-950 border-orange-400 font-semibold'
                      : 'bg-[#1b1f26] text-zinc-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {/* Audio Controls */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-zinc-400">Engine, Cabin & Surface Audio</span>
              <button
                type="button"
                onClick={() => setAudioMuted(!audioMuted)}
                className="flex items-center gap-1.5 text-zinc-200 hover:text-orange-400"
              >
                {audioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                <span>{audioMuted ? 'Muted' : `${Math.round(audioVolume * 100)}%`}</span>
              </button>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={audioVolume}
              onChange={(e) => {
                setAudioVolume(parseFloat(e.target.value));
                if (audioMuted) setAudioMuted(false);
              }}
              className="mud-slider w-full"
            />
          </div>

          {/* Transmission Mode Toggle */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-zinc-400">Gearbox Transmission</span>
              <span className="text-zinc-500 font-mono">Key T</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(['auto', 'manual'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTransmissionMode(mode)}
                  className={`py-1.5 px-2 rounded text-xs font-medium capitalize border transition-colors ${
                    transmissionMode === mode
                      ? 'bg-orange-500 text-zinc-950 border-orange-400 font-semibold'
                      : 'bg-[#1b1f26] text-zinc-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {mode === 'auto' ? 'Automatic (5-Spd)' : 'Manual H-Pattern'}
                </button>
              ))}
            </div>
          </div>

          {/* Touch Controls Toggle */}
          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-zinc-400">On-Screen Touch Pedals & Shifter</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['auto', 'on', 'off'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTouchControlsOverride(mode)}
                  className={`py-1.5 px-2 rounded text-xs font-medium capitalize border transition-colors ${
                    touchControlsOverride === mode
                      ? 'bg-orange-500 text-zinc-950 border-orange-400 font-semibold'
                      : 'bg-[#1b1f26] text-zinc-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* World Regions & Landmarks Tab */}
      {activePanel === 'regions' && (
        <div className="p-4 space-y-5">
          <div className="p-3 rounded border border-orange-500/45 bg-[#1b2028] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-white">
                Project Kerala · All 14 Districts
              </span>
              <span className="font-mono text-[10px] text-emerald-400">
                {discoveredDistricts.length}/14 Visited
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Connected real-geography Kerala open world from Kasaragod to Thiruvananthapuram with
              OSM highways, Copernicus DEM elevation, and A* GPS routing.
            </p>
            <button
              type="button"
              onClick={() => openPanel('kerala_map')}
              className="w-full py-2 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase rounded"
            >
              Open Full 14-District Kerala Map (K)
            </button>
            <p className="text-[10px] font-mono text-zinc-500">
              Data: © OpenStreetMap contributors (ODbL) · Copernicus DEM GLO-30
            </p>
          </div>

          <div>
            <p className="text-xs text-zinc-400 mb-2.5">Connected Kerala-Inspired Regions</p>
            <div className="space-y-2">
              {REGION_LIST.map((r) => (
                <div
                  key={r.id}
                  className={`p-3 rounded border ${
                    r.status === 'playable'
                      ? 'bg-[#1b2028] border-orange-500/50'
                      : 'bg-[#171a20] border-white/8 opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-orange-400 font-semibold shrink-0">
                        {r.id}
                      </span>
                      <span className="font-display text-sm font-semibold text-white truncate">
                        {r.name}
                      </span>
                    </div>
                    <span className="text-xs text-zinc-400 shrink-0 flex items-center gap-1">
                      {r.status === 'playable' ? (
                        <span className="text-orange-400 font-medium">Active</span>
                      ) : (
                        <>
                          <Lock className="w-3 h-3" />
                          <span>Planned</span>
                        </>
                      )}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400 leading-relaxed">{r.subtitle}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between text-xs text-zinc-400 mb-2.5">
              <span>MUD-01 Landmarks</span>
              <span className="font-mono tabular-nums text-white">
                {discoveredLandmarks.length} / {MUD01_LANDMARKS.length}
              </span>
            </div>
            <div className="space-y-1.5">
              {MUD01_LANDMARKS.map((lm) => {
                const found = discoveredLandmarks.includes(lm.id);
                return (
                  <div
                    key={lm.id}
                    className="flex items-start justify-between gap-3 py-1.5 border-b border-white/6 last:border-b-0"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {found ? (
                        <Check className="w-3.5 h-3.5 text-orange-400 shrink-0 mt-0.5" />
                      ) : (
                        <MapPin className="w-3.5 h-3.5 text-zinc-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className={`text-xs font-medium ${found ? 'text-white' : 'text-zinc-400'}`}>
                          {lm.name}
                        </p>
                        <p className="text-[11px] text-zinc-500">{lm.description}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Driving Controls Tab */}
      {activePanel === 'controls' && (
        <div className="p-4 space-y-4 text-xs">
          <div className="space-y-1.5">
            {[
              ['W / S or Up / Down', 'Accelerate / Brake & Reverse'],
              ['A / D or Left / Right', 'Steer Left / Right (Synced 3D Wheel & Hands)'],
              ['Space / Shift / Ctrl (K)', '4-Wheel Brake / Handbrake / Clutch Pedal'],
              ['T', 'Toggle Auto / Manual 5-Speed+R Gearbox'],
              ['. / , or = / - or PgUp/Dn', 'Shift Up / Shift Down (Animated H-Gate)'],
              ['N / ` / Num 0–5', 'Direct Neutral / Reverse / Gears 1–5'],
              ['Gamepad (RB/LB, Y, RT/LT)', 'Shift Up/Down, Clutch, Gas/Reverse & Steer'],
              ['C or 1 / 2', 'Switch Camera (1: Driver Cockpit / 2: Third-Person)'],
              ['Mouse Drag', 'Look Around Cabin / Orbit Third-Person (Dbl-Click Center)'],
              ['M / U', 'Cabin Stereo Play/Pause / Buckle or Unbuckle Seat Belt'],
              ['V', 'Cycle Windshield Wipers (Off / Int / Lo / Hi)'],
              ['Z / X / B', 'Left / Right Indicators & Hazards'],
              ['L / G / F', 'Headlights / Cabin Dome Light / Windshield Defog'],
              ['Q / E', 'Cycle 4x4 Transfer Case (2WD/4H/4L) / Diff Lock'],
              ['Y / J / O / Tab', 'Winch Attach · Hold Reel In · Pay Out · Next Anchor'],
              ['P / Enter', 'Vehicle Diagnostics & Tyre PSI / Open Service Bay'],
              ['I / R / Shift+R', 'Engine Ignition / Upright Recover / Village Reset'],
              ['Mouse Wheel or [ / ]', 'Adjust Third-Person Camera Zoom'],
              ['H', 'Hide / Show HUD'],
            ].map(([key, action]) => (
              <div
                key={key}
                className="flex items-center justify-between py-1.5 border-b border-white/6 last:border-b-0 gap-3"
              >
                <span className="font-mono text-orange-400 font-semibold whitespace-nowrap">
                  {key}
                </span>
                <span className="text-zinc-300 text-right">{action}</span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-white/10 space-y-1.5 text-zinc-400 leading-relaxed">
            <p className="text-zinc-200 font-medium">Off-Road & Monsoon Driving Guide</p>
            <p>
              Monsoon rain softens dry soil into slippery wet clay, deepens mud bogs, and coats
              the windshield. Engage <strong className="text-white">4L</strong> low range and{' '}
              <strong className="text-white">LOCK</strong> before entering deep mud or river fords,
              and activate wipers (<strong className="text-white">V</strong>) to clear rain and mud
              splashes.
            </p>
            <p>
              Drive into <strong className="text-white">Malabar Fuels</strong> or{' '}
              <strong className="text-white">Ghats 4x4 Garage</strong> near Village Square to
              refuel diesel, repair chassis wear, and wash off mud.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

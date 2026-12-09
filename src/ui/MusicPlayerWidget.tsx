import { useRef } from 'react';
import {
  Disc3,
  Pause,
  Play,
  Radio,
  SkipBack,
  SkipForward,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { BUILTIN_RADIO_TRACKS } from '../audio/musicPlayer';
import { soundEngine } from '../audio/soundEngine';
import { useGameStore } from '../store/useGameStore';

export function MusicPlayerWidget() {
  const open = useGameStore((s) => s.musicPanelOpen);
  const setMusicPanelOpen = useGameStore((s) => s.setMusicPanelOpen);
  const musicPlaying = useGameStore((s) => s.musicPlaying);
  const toggleMusicPlay = useGameStore((s) => s.toggleMusicPlay);
  const musicTrackIndex = useGameStore((s) => s.musicTrackIndex);
  const nextMusicTrack = useGameStore((s) => s.nextMusicTrack);
  const prevMusicTrack = useGameStore((s) => s.prevMusicTrack);
  const selectMusicTrack = useGameStore((s) => s.selectMusicTrack);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const customTracks = useGameStore((s) => s.customTracks);
  const addCustomMusicTracks = useGameStore((s) => s.addCustomMusicTracks);
  const hudCollapsed = useGameStore((s) => s.hudCollapsed);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open || hudCollapsed) return null;

  const allTracks = [
    ...BUILTIN_RADIO_TRACKS.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      badge: t.station,
      isCustom: false,
    })),
    ...customTracks.map((c) => ({
      id: c.id,
      title: c.title,
      artist: c.artist,
      badge: 'USB/MP3',
      isCustom: true,
    })),
  ];

  const safeIdx = allTracks.length > 0 ? musicTrackIndex % allTracks.length : 0;
  const activeTrack = allTracks[safeIdx] ?? allTracks[0];

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    soundEngine.unlock();
    const loaded = Array.from(files).map((file, idx) => ({
      id: `custom-${Date.now()}-${idx}`,
      title: file.name.replace(/\.[^/.]+$/, ''),
      artist: 'Local Audio File',
      url: URL.createObjectURL(file),
    }));
    addCustomMusicTracks(loaded);
    e.target.value = '';
  };

  return (
    <div className="fixed top-16 right-4 z-30 w-[min(340px,calc(100vw-2rem))] bg-[#13161b]/96 border border-white/12 rounded-md text-zinc-100 shadow-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10 bg-[#0f1217]">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4 text-orange-400" />
          <span className="font-display text-xs font-bold tracking-[0.14em] text-white">
            MALABAR CABIN STEREO
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMusicPanelOpen(false)}
          aria-label="Close Cabin Stereo"
          className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Now Playing Head-Unit LCD */}
      <div className="p-3.5 space-y-3">
        <div className="bg-[#090c11] border border-orange-500/30 rounded p-3">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="px-1.5 py-0.5 rounded-xs bg-orange-500/20 border border-orange-500/50 font-mono text-[10px] font-bold text-orange-300">
              {activeTrack.badge}
            </span>
            <span className="font-mono text-[10px] text-zinc-400">
              {musicPlaying ? 'PLAYING IN CABIN' : 'STANDBY'}
            </span>
          </div>
          <p className="font-display text-sm font-bold text-white truncate mt-1">
            {activeTrack.title}
          </p>
          <p className="text-[11px] text-zinc-400 truncate">{activeTrack.artist}</p>

          {/* Transport Controls */}
          <div className="mt-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous Track"
                onClick={() => {
                  soundEngine.unlock();
                  prevMusicTrack(allTracks.length);
                }}
                className="w-8 h-8 rounded bg-[#161a21] border border-white/10 hover:border-white/25 text-zinc-200 flex items-center justify-center transition-colors"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={musicPlaying ? 'Pause Music' : 'Play Music'}
                onClick={() => {
                  soundEngine.unlock();
                  toggleMusicPlay();
                }}
                className={`w-10 h-8 rounded border flex items-center justify-center transition-colors ${
                  musicPlaying
                    ? 'bg-orange-500 border-orange-400 text-zinc-950'
                    : 'bg-[#1c222b] border-orange-500/50 text-orange-300 hover:bg-orange-500 hover:text-zinc-950'
                }`}
              >
                {musicPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
              </button>
              <button
                type="button"
                aria-label="Next Track"
                onClick={() => {
                  soundEngine.unlock();
                  nextMusicTrack(allTracks.length);
                }}
                className="w-8 h-8 rounded bg-[#161a21] border border-white/10 hover:border-white/25 text-zinc-200 flex items-center justify-center transition-colors"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Cabin Stereo Volume */}
            <div className="flex items-center gap-1.5 flex-1 max-w-[130px]">
              <Volume2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={musicVolume}
                onChange={(e) => setMusicVolume(parseFloat(e.target.value))}
                aria-label="Music Volume"
                className="mud-slider w-full"
              />
            </div>
          </div>
        </div>

        {/* Station & Playlist Selector */}
        <div className="space-y-1 max-h-44 overflow-y-auto pr-0.5">
          {allTracks.map((t, idx) => {
            const active = idx === safeIdx;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  selectMusicTrack(idx);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-left border transition-colors ${
                  active
                    ? 'bg-orange-500/15 border-orange-500/50 text-white'
                    : 'bg-[#171b22] border-white/6 text-zinc-300 hover:border-white/20 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Disc3
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active && musicPlaying ? 'text-orange-400 animate-spin' : 'text-zinc-500'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">{t.title}</p>
                    <p className="text-[10px] text-zinc-500 truncate">{t.artist}</p>
                  </div>
                </div>
                <span className="font-mono text-[10px] text-zinc-400 shrink-0">{t.badge}</span>
              </button>
            );
          })}
        </div>

        {/* Load Local MP3 / WAV / OGG Audio Files */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400">Play your own MP3 / WAV</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            onChange={handleFilePick}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded bg-[#1b2028] hover:bg-orange-500 hover:text-zinc-950 border border-white/12 text-xs font-medium text-zinc-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Load Audio</span>
          </button>
        </div>
      </div>
    </div>
  );
}

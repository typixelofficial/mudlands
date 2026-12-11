import { useEffect, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  describeYoutubeError,
  loadYouTubeIframeAPI,
  youtubeBridge,
  type YTPlayerInstance,
} from '../audio/youtubeBridge';
import { useGameStore } from '../store/useGameStore';

interface YoutubeDashboardPlayerProps {
  videoId: string;
  title: string;
  variant: 'dashboard3d' | 'modal' | 'audioBar';
  onExpand?: () => void;
  onFocusToggle?: () => void;
  dashFocused?: boolean;
}

/**
 * Single-instance YouTube IFrame API player rendered either directly on the
 * physical 3D cockpit dashboard display (`dashboard3d`), inside the expanded
 * Vehicle Infotainment modal (`modal`), or as a non-overlapping audio bar when
 * driving in third-person (`audioBar`).
 */
export function YoutubeDashboardPlayer({
  videoId,
  title,
  variant,
  onExpand,
  onFocusToggle,
  dashFocused,
}: YoutubeDashboardPlayerProps) {
  const ownerId = useId();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayerInstance | null>(null);
  const readyRef = useRef(false);

  const isPaused = useGameStore((s) => s.isPaused);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const youtubePlaying = useGameStore((s) => s.youtubePlaying);
  const youtubeMuted = useGameStore((s) => s.youtubeMuted);
  const setYoutubePlaying = useGameStore((s) => s.setYoutubePlaying);
  const setYoutubeMuted = useGameStore((s) => s.setYoutubeMuted);
  const setYoutubeVideo = useGameStore((s) => s.setYoutubeVideo);

  const [status, setStatus] = useState<'loading' | 'ready' | 'playing' | 'paused' | 'error'>('loading');
  const [errorText, setErrorText] = useState<string | null>(null);

  const effectiveMuted = audioMuted || youtubeMuted;
  const effectiveVolume = Math.round(Math.max(0, Math.min(1, musicVolume)) * 100);

  // Mount & destroy official YT.Player cleanly for the current videoId
  useEffect(() => {
    let cancelled = false;
    readyRef.current = false;
    setStatus('loading');
    setErrorText(null);

    const mountHost = hostRef.current;
    if (!mountHost) return;

    // Fresh inner div so YT.Player can replace it cleanly without breaking React DOM
    mountHost.innerHTML = '';
    const slot = document.createElement('div');
    slot.style.width = '100%';
    slot.style.height = '100%';
    mountHost.appendChild(slot);

    const startSeconds = youtubeBridge.getResumeTime(videoId);

    loadYouTubeIframeAPI()
      .then((YT) => {
        if (cancelled) return;
        const player = new YT.Player(slot, {
          videoId,
          width: '100%',
          height: '100%',
          host: 'https://www.youtube-nocookie.com',
          playerVars: {
            autoplay: useGameStore.getState().youtubePlaying && !useGameStore.getState().isPaused ? 1 : 0,
            controls: variant === 'audioBar' ? 0 : 1,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            enablejsapi: 1,
            origin: window.location.origin,
            start: startSeconds > 1 ? startSeconds : 0,
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              const p = ev.target;
              readyRef.current = true;
              playerRef.current = p;
              youtubeBridge.registerOwner(ownerId, p);

              const st = useGameStore.getState();
              try {
                p.setVolume(Math.round(Math.max(0, Math.min(1, st.musicVolume)) * 100));
                if (st.audioMuted || st.youtubeMuted) {
                  p.mute();
                } else {
                  p.unMute();
                }
                if (st.youtubePlaying && !st.isPaused) {
                  p.playVideo();
                } else {
                  p.pauseVideo();
                }
              } catch {
                // ignore initial browser autoplay policy exceptions
              }
              setStatus(st.youtubePlaying && !st.isPaused ? 'playing' : 'ready');
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              // YT.PlayerState: -1 unstarted, 0 ended, 1 playing, 2 paused, 3 buffering, 5 cued
              if (ev.data === 1) {
                setStatus('playing');
                setErrorText(null);
                if (!useGameStore.getState().youtubePlaying) {
                  useGameStore.getState().setYoutubePlaying(true);
                }
              } else if (ev.data === 2) {
                setStatus('paused');
                try {
                  youtubeBridge.saveResumeTime(videoId, ev.target.getCurrentTime());
                } catch {
                  // ignore
                }
              } else if (ev.data === 3) {
                setStatus('loading');
              } else if (ev.data === 0) {
                setStatus('paused');
                youtubeBridge.clearResumeTime(videoId);
                useGameStore.getState().setYoutubePlaying(false);
              }
            },
            onError: (ev) => {
              if (cancelled) return;
              setStatus('error');
              setErrorText(describeYoutubeError(ev.data));
              useGameStore.getState().setYoutubePlaying(false);
            },
          },
        });
        playerRef.current = player;
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setErrorText(err instanceof Error ? err.message : 'Unable to initialize YouTube player.');
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      youtubeBridge.unregisterOwner(ownerId, videoId);
      const p = playerRef.current;
      playerRef.current = null;
      if (p) {
        try {
          p.stopVideo();
          p.destroy();
        } catch {
          // ignore destroy errors
        }
      }
      if (mountHost) {
        mountHost.innerHTML = '';
      }
    };
  }, [videoId, ownerId, variant]);

  // Sync Play / Pause & Game Pause state cleanly
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    try {
      if (isPaused || !youtubePlaying) {
        p.pauseVideo();
      } else {
        p.playVideo();
      }
    } catch {
      // ignore
    }
  }, [isPaused, youtubePlaying]);

  // Sync Volume & Mute state cleanly
  useEffect(() => {
    const p = playerRef.current;
    if (!p || !readyRef.current) return;
    try {
      p.setVolume(effectiveVolume);
      if (effectiveMuted) {
        p.mute();
      } else {
        p.unMute();
      }
    } catch {
      // ignore
    }
  }, [effectiveVolume, effectiveMuted]);

  const handleTogglePlay = () => {
    const next = !youtubePlaying;
    setYoutubePlaying(next);
    const p = playerRef.current;
    if (p && readyRef.current) {
      try {
        if (next) p.playVideo();
        else p.pauseVideo();
      } catch {
        // ignore
      }
    }
  };

  const handleToggleMute = () => {
    setYoutubeMuted(!youtubeMuted);
  };

  const handleStop = () => {
    youtubeBridge.clearResumeTime(videoId);
    setYoutubeVideo(null, '');
  };

  // Compact third-person / background audio strip (never overlaps bottom-left radar or touch controls)
  if (variant === 'audioBar') {
    return (
      <div className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 bg-[#090d14]/92 border border-white/15 border-l-2 border-l-red-500 shadow-lg max-w-[92vw]">
        {/* Hidden 1px compliant player host so audio continues seamlessly with zero duplicate iframe */}
        <div ref={hostRef} className="w-[1px] h-[1px] overflow-hidden opacity-0 pointer-events-none shrink-0" />
        <div className="min-w-0 max-w-[160px] sm:max-w-[220px]">
          <p className="text-[9px] font-mono uppercase tracking-[0.14em] text-red-400 leading-none">
            {status === 'error'
              ? 'YT EMBED ERROR'
              : status === 'loading'
                ? 'YT LOADING…'
                : isPaused
                  ? 'YT PAUSED (GAME)'
                  : youtubePlaying
                    ? 'YT CABIN AUDIO'
                    : 'YT PAUSED'}
          </p>
          <p className="text-xs text-white truncate mt-0.5">{errorText || title || videoId}</p>
        </div>
        <button
          type="button"
          onClick={handleTogglePlay}
          className="w-7 h-7 bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
          title={youtubePlaying ? 'Pause' : 'Play'}
        >
          {youtubePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleToggleMute}
          className={`w-7 h-7 flex items-center justify-center cursor-pointer ${
            effectiveMuted ? 'bg-red-600/80 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
          title={effectiveMuted ? 'Unmute' : 'Mute'}
        >
          {effectiveMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
        {onExpand && (
          <button
            type="button"
            onClick={onExpand}
            className="w-7 h-7 bg-white/10 hover:bg-white/20 text-zinc-200 flex items-center justify-center cursor-pointer"
            title="Open Vehicle Screen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={handleStop}
          className="w-7 h-7 bg-white/10 hover:bg-red-600 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
          title="Stop YouTube"
        >
          <Square className="w-3 h-3" />
        </button>
      </div>
    );
  }

  // Exact 480x270 16:9 physical 3D cockpit dashboard bezel surface
  if (variant === 'dashboard3d') {
    return (
      <div
        className="w-[480px] h-[270px] bg-[#070a10] text-white flex flex-col overflow-hidden select-none border border-zinc-800"
        onPointerDown={(e) => e.stopPropagation()}
        onMouseEnter={() => {
          document.body.dataset.dashHover = '1';
        }}
        onMouseLeave={() => {
          document.body.dataset.dashHover = '0';
        }}
      >
        {/* Top Bezel Bar (28px) */}
        <div className="h-[28px] px-2 bg-[#0c111a] border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="px-1.5 py-0.5 bg-red-600 text-[9px] font-mono uppercase tracking-wider text-white">
              YT
            </span>
            <span className="text-[11px] font-medium text-zinc-100 truncate">
              {title || `YouTube · ${videoId}`}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onFocusToggle && (
              <button
                type="button"
                onClick={onFocusToggle}
                className={`px-1.5 py-0.5 text-[10px] font-mono uppercase border cursor-pointer ${
                  dashFocused
                    ? 'bg-orange-500 border-orange-400 text-white'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:border-zinc-500'
                }`}
              >
                {dashFocused ? 'Drive' : 'Focus'}
              </button>
            )}
            {onExpand && (
              <button
                type="button"
                onClick={onExpand}
                className="px-1.5 py-0.5 text-[10px] font-mono uppercase bg-zinc-900 border border-zinc-700 text-zinc-200 hover:border-zinc-500 cursor-pointer"
              >
                Search
              </button>
            )}
            <button
              type="button"
              onClick={handleStop}
              className="px-1.5 py-0.5 text-[10px] font-mono uppercase bg-red-950 border border-red-700/70 text-red-200 hover:bg-red-800 cursor-pointer"
            >
              Stop
            </button>
          </div>
        </div>

        {/* Center 16:9 Video Viewport */}
        <div className="relative flex-1 bg-black overflow-hidden">
          <div ref={hostRef} className="w-full h-full" />

          {status === 'loading' && (
            <div className="pointer-events-none absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-1.5">
              <Loader2 className="w-6 h-6 text-red-500 animate-spin" />
              <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-300">
                Loading YouTube Stream…
              </p>
            </div>
          )}

          {status === 'error' && (
            <div className="absolute inset-0 bg-[#0b0f17]/96 p-4 flex flex-col items-center justify-center text-center gap-2">
              <AlertTriangle className="w-6 h-6 text-amber-400" />
              <p className="text-xs font-semibold text-white">Playback Unavailable</p>
              <p className="text-[11px] text-zinc-300 leading-snug max-w-[380px]">
                {errorText || 'This video cannot be embedded on the in-vehicle display.'}
              </p>
              <div className="flex items-center gap-2 mt-1">
                <a
                  href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-[10px] font-mono uppercase text-white flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" /> Open on YouTube
                </a>
                <button
                  type="button"
                  onClick={handleStop}
                  className="px-2.5 py-1 bg-red-600 hover:bg-red-500 text-[10px] font-mono uppercase text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Bezel Controls (32px) */}
        <div className="h-[32px] px-2.5 bg-[#0c111a] border-t border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="px-2 py-0.5 bg-red-600 hover:bg-red-500 text-white text-[10px] font-mono uppercase flex items-center gap-1 cursor-pointer"
            >
              {youtubePlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              {youtubePlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              onClick={handleToggleMute}
              className={`px-2 py-0.5 text-[10px] font-mono uppercase flex items-center gap-1 border cursor-pointer ${
                effectiveMuted
                  ? 'bg-red-950 border-red-500 text-red-200'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-200'
              }`}
            >
              {effectiveMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              {effectiveMuted ? 'Muted' : `${effectiveVolume}%`}
            </button>
          </div>
          <div className="flex items-center gap-1.5 flex-1 max-w-[170px]">
            <span className="text-[9px] font-mono text-zinc-400">VOL</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={musicVolume}
              onChange={(e) => setMusicVolume(Number(e.target.value))}
              className="w-full accent-red-500 cursor-pointer"
            />
          </div>
        </div>
      </div>
    );
  }

  // Expanded Modal 16:9 Player
  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-black border border-zinc-800">
        <div ref={hostRef} className="w-full h-full" />

        {status === 'loading' && (
          <div className="pointer-events-none absolute inset-0 bg-black/70 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-7 h-7 text-red-500 animate-spin" />
            <p className="text-xs font-mono uppercase tracking-wider text-zinc-300">
              Loading YouTube IFrame Player…
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 bg-[#0b0f17]/95 p-6 flex flex-col items-center justify-center text-center gap-2.5">
            <AlertTriangle className="w-8 h-8 text-amber-400" />
            <p className="text-sm font-semibold text-white">YouTube Embed Unavailable</p>
            <p className="text-xs text-zinc-300 max-w-md leading-relaxed">
              {errorText || 'This video cannot be embedded here due to owner restrictions.'}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <a
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs text-white flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Watch on YouTube
              </a>
              <button
                type="button"
                onClick={handleStop}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white cursor-pointer"
              >
                Clear Video
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Player Transport & Volume Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/90 border border-zinc-800 rounded-xl px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-white truncate">{title || `Video ${videoId}`}</p>
          <p className="text-[11px] font-mono text-zinc-400">
            {status === 'playing'
              ? 'Playing on Dashboard Audio · Closes modal cleanly into 3D Cockpit Screen'
              : status === 'loading'
                ? 'Buffering…'
                : status === 'error'
                  ? 'Embed error — try another video'
                  : 'Paused'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {youtubePlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            {youtubePlaying ? 'Pause' : 'Play'}
          </button>

          <button
            type="button"
            onClick={handleToggleMute}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border flex items-center gap-1.5 cursor-pointer ${
              effectiveMuted
                ? 'bg-red-950/80 border-red-500/60 text-red-200'
                : 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700'
            }`}
          >
            {effectiveMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            {effectiveMuted ? 'Muted' : `${effectiveVolume}%`}
          </button>

          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={musicVolume}
            onChange={(e) => setMusicVolume(Number(e.target.value))}
            aria-label="YouTube Volume"
            className="w-24 accent-red-500 cursor-pointer"
          />

          <button
            type="button"
            onClick={handleStop}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-red-600 text-zinc-300 hover:text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Square className="w-3 h-3" /> Stop
          </button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  Activity,
  Bluetooth,
  Camera,
  Check,
  Clock,
  Compass,
  Copy,
  Disc3,
  FolderOpen,
  Gamepad2,
  Home,
  Map as MapIcon,
  Minimize2,
  Maximize2,
  Music,
  Navigation,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  ShieldAlert,
  Shuffle,
  SkipBack,
  SkipForward,
  Smartphone,
  Volume2,
  VolumeX,
  X,
  Youtube,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useGameStore, type InfotainmentTab } from '../store/useGameStore';
import { BUILTIN_RADIO_TRACKS, cabinMusicPlayer } from '../audio/musicPlayer';
import { companionControllerClient } from '../network/companionControllerClient';
import { MUD01_LANDMARKS } from '../world/regions';
import {
  ASPHALT_ROAD_PATH,
  GRAVEL_TRAIL_EAST,
  GRAVEL_TRAIL_WEST,
  TERRAIN_HALF,
} from '../world/terrain';
import { NH66_HIGHWAY_PATH, SH17_STATE_HIGHWAY_PATH } from '../world/roadNetwork';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { soundEngine } from '../audio/soundEngine';

interface YoutubeSearchItem {
  videoId: string;
  title: string;
  channelTitle: string;
  thumbnail: string;
}

function formatClockTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function formatGameTime(hours: number): string {
  const h = Math.floor(((hours % 24) + 24) % 24);
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(Math.abs(m) % 60).padStart(2, '0')}`;
}

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Strictly extracts a valid 11-character YouTube Video ID from a direct ID or official YouTube URL.
 */
function parseYoutubeVideoId(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') {
      const id = parsed.pathname.replace(/^\//, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts') && parts[1] && /^[A-Za-z0-9_-]{11}$/.test(parts[1])) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

function mapPt(x: number, z: number, size: number, zoom: number, cx: number, cz: number): [number, number] {
  const span = (TERRAIN_HALF * 2) / zoom;
  const nx = (x - cx) / span + 0.5;
  const nz = (z - cz) / span + 0.5;
  return [nx * size, nz * size];
}

function roadLine(
  pts: ReadonlyArray<readonly [number, number]>,
  size: number,
  zoom: number,
  cx: number,
  cz: number
): string {
  return pts
    .map(([x, z]) => {
      const [rx, rz] = mapPt(x, z, size, zoom, cx, cz);
      return `${rx.toFixed(1)},${rz.toFixed(1)}`;
    })
    .join(' ');
}

export function VehicleInfotainmentModal() {
  const activePanel = useGameStore((s) => s.activePanel);
  const tab = useGameStore((s) => s.infotainmentTab);
  const setTab = useGameStore((s) => s.setInfotainmentTab);
  const closePanels = useGameStore((s) => s.closePanels);
  const openPanel = useGameStore((s) => s.openPanel);
  const openInfotainment = useGameStore((s) => s.openInfotainment);

  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const telemetry = useGameStore((s) => s.telemetry);
  const drivetrain = useGameStore((s) => s.drivetrain);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const rearCamAutoReverse = useGameStore((s) => s.rearCamAutoReverse);
  const setRearCamAutoReverse = useGameStore((s) => s.setRearCamAutoReverse);
  const toggleRearCamera = useGameStore((s) => s.toggleRearCamera);

  const musicPlaying = useGameStore((s) => s.musicPlaying);
  const musicTrackIndex = useGameStore((s) => s.musicTrackIndex);
  const musicVolume = useGameStore((s) => s.musicVolume);
  const musicShuffle = useGameStore((s) => s.musicShuffle);
  const musicRepeat = useGameStore((s) => s.musicRepeat);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const customTracks = useGameStore((s) => s.customTracks);
  const toggleMusicPlay = useGameStore((s) => s.toggleMusicPlay);
  const nextMusicTrack = useGameStore((s) => s.nextMusicTrack);
  const prevMusicTrack = useGameStore((s) => s.prevMusicTrack);
  const selectMusicTrack = useGameStore((s) => s.selectMusicTrack);
  const setMusicVolume = useGameStore((s) => s.setMusicVolume);
  const toggleMusicShuffle = useGameStore((s) => s.toggleMusicShuffle);
  const cycleMusicRepeat = useGameStore((s) => s.cycleMusicRepeat);
  const setAudioMuted = useGameStore((s) => s.setAudioMuted);
  const addCustomMusicTracks = useGameStore((s) => s.addCustomMusicTracks);

  const youtubeVideoId = useGameStore((s) => s.youtubeVideoId);
  const youtubeVideoTitle = useGameStore((s) => s.youtubeVideoTitle);
  const youtubeMinimized = useGameStore((s) => s.youtubeMinimized);
  const setYoutubeVideo = useGameStore((s) => s.setYoutubeVideo);
  const setYoutubeMinimized = useGameStore((s) => s.setYoutubeMinimized);

  const navigationTargetId = useGameStore((s) => s.navigationTargetId);
  const setNavigationTargetId = useGameStore((s) => s.setNavigationTargetId);

  const controllerRoomCode = useGameStore((s) => s.controllerRoomCode);
  const controllerConnected = useGameStore((s) => s.controllerConnected);
  const controllerDeviceName = useGameStore((s) => s.controllerDeviceName);
  const bluetoothGamepadName = useGameStore((s) => s.bluetoothGamepadName);

  const isOpen = activePanel === 'infotainment';
  const vehicleCfg = useMemo(() => getVehicleConfigById(activeVehicleId), [activeVehicleId]);
  const totalTracks = BUILTIN_RADIO_TRACKS.length + customTracks.length;
  const activeMeta = cabinMusicPlayer.getActiveTrackMeta();

  // Live local clock + music progress/spectrum tick
  const [clockText, setClockText] = useState(() => formatClockTime(new Date()));
  const [elapsedSec, setElapsedSec] = useState(0);
  const [durationSec, setDurationSec] = useState(180);
  const [spectrum, setSpectrum] = useState<number[]>(() => new Array(10).fill(0));
  const [navZoom, setNavZoom] = useState(1.2);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // YouTube Search & Official Embed State
  const [ytApiConfigured, setYtApiConfigured] = useState<boolean | null>(null);
  const [ytQuery, setYtQuery] = useState('');
  const [ytDirectUrl, setYtDirectUrl] = useState('');
  const [ytDirectError, setYtDirectError] = useState<string | null>(null);
  const [ytSearching, setYtSearching] = useState(false);
  const [ytSearchError, setYtSearchError] = useState<string | null>(null);
  const [ytResults, setYtResults] = useState<YoutubeSearchItem[]>([]);
  const [ytQueueIndex, setYtQueueIndex] = useState<number>(-1);
  const [ytPlayingState, setYtPlayingState] = useState(true);
  const [ytVolume, setYtVolume] = useState(75);
  const ytIframeRef = useRef<HTMLIFrameElement>(null);

  // Smartphone Companion QR Code state
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const isVehicleMoving = telemetry.speedKmh > 5;

  // Update digital clock every 10s, and music progress/spectrum at 10Hz while open
  useEffect(() => {
    const clockId = window.setInterval(() => {
      setClockText(formatClockTime(new Date()));
    }, 5000);
    return () => window.clearInterval(clockId);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const tick = window.setInterval(() => {
      setElapsedSec(cabinMusicPlayer.getElapsedSeconds());
      setDurationSec(cabinMusicPlayer.getDurationSeconds());
      setSpectrum(Array.from(cabinMusicPlayer.sampleSpectrum()));
    }, 100);
    return () => window.clearInterval(tick);
  }, [isOpen]);

  // Check server YouTube API availability when YouTube tab opens
  useEffect(() => {
    if (!isOpen || tab !== 'youtube' || ytApiConfigured !== null) return;
    fetch('/api/youtube/status')
      .then((r) => (r.ok ? r.json() : { configured: false }))
      .then((d: { configured?: boolean }) => setYtApiConfigured(Boolean(d.configured)))
      .catch(() => setYtApiConfigured(false));
  }, [isOpen, tab, ytApiConfigured]);

  // Start WebSocket companion controller session & generate QR code when Bluetooth tab opens
  useEffect(() => {
    if (isOpen && tab === 'bluetooth') {
      companionControllerClient.startHostSession();
    }
  }, [isOpen, tab]);

  useEffect(() => {
    if (!controllerRoomCode) {
      setQrDataUrl(null);
      return;
    }
    const url = companionControllerClient.getPairingUrl(controllerRoomCode);
    QRCode.toDataURL(url, {
      width: 220,
      margin: 1,
      color: { dark: '#0b0d10', light: '#f4f6f8' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [controllerRoomCode]);

  const sendYtCommand = (func: string, args: unknown[] = []) => {
    const win = ytIframeRef.current?.contentWindow;
    if (!win) return;
    win.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      'https://www.youtube-nocookie.com'
    );
  };

  const handleYoutubeSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = ytQuery.trim();
    if (!q) return;
    setYtSearching(true);
    setYtSearchError(null);
    try {
      const res = await fetch(`/api/youtube/search?q=${encodeURIComponent(q)}`);
      const data = (await res.json()) as {
        configured?: boolean;
        items?: YoutubeSearchItem[];
        error?: string;
        message?: string;
      };
      setYtApiConfigured(Boolean(data.configured));
      if (!data.configured) {
        setYtSearchError(
          data.message ||
            'YouTube Data API key is not configured on the server. Use Direct YouTube URL / Video ID below.'
        );
        setYtResults([]);
      } else if (data.error) {
        setYtSearchError(data.error);
      } else {
        setYtResults(data.items ?? []);
        if ((data.items ?? []).length === 0) {
          setYtSearchError('No embeddable videos found for that query.');
        }
      }
    } catch {
      setYtSearchError('Could not reach YouTube search service.');
    } finally {
      setYtSearching(false);
    }
  };

  const handlePlayDirectYoutube = (e: React.FormEvent) => {
    e.preventDefault();
    const id = parseYoutubeVideoId(ytDirectUrl);
    if (!id) {
      setYtDirectError('Enter a valid YouTube link or 11-character Video ID.');
      return;
    }
    setYtDirectError(null);
    setYoutubeVideo(id, `YouTube · ${id}`);
    setYtPlayingState(true);
    setYtDirectUrl('');
  };

  const handleSelectYtItem = (item: YoutubeSearchItem, idx: number) => {
    soundEngine.playUiClick();
    setYtQueueIndex(idx);
    setYoutubeVideo(item.videoId, item.title);
    setYtPlayingState(true);
  };

  const handleYtStep = (delta: number) => {
    if (ytResults.length === 0) return;
    const nextIdx = (ytQueueIndex + delta + ytResults.length) % ytResults.length;
    handleSelectYtItem(ytResults[nextIdx], nextIdx);
  };

  const handleUploadLocalFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const added = Array.from(files).map((f) => ({
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: f.name.replace(/\.[^/.]+$/, ''),
      artist: 'Local Audio File',
      url: URL.createObjectURL(f),
    }));
    addCustomMusicTracks(added);
    e.target.value = '';
  };

  const handleCopyPairingUrl = () => {
    if (!controllerRoomCode) return;
    const url = companionControllerClient.getPairingUrl(controllerRoomCode);
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const selectedLandmark = useMemo(
    () => MUD01_LANDMARKS.find((l) => l.id === navigationTargetId) ?? null,
    [navigationTargetId]
  );

  const navDistanceM = useMemo(() => {
    if (!selectedLandmark) return null;
    return Math.hypot(
      telemetry.position[0] - selectedLandmark.x,
      telemetry.position[2] - selectedLandmark.z
    );
  }, [selectedLandmark, telemetry.position]);

  const ytEmbedSrc = youtubeVideoId
    ? `https://www.youtube-nocookie.com/embed/${youtubeVideoId}?autoplay=1&enablejsapi=1&rel=0&modestbranding=1`
    : null;

  // Compact persistent YouTube minimized audio bar when Infotainment modal is closed
  if (!isOpen) {
    if (!youtubeVideoId) return null;
    return (
      <div className="fixed bottom-4 left-4 z-30 flex items-center gap-3 rounded-xl border border-white/12 bg-[#111317]/95 px-3 py-2 text-zinc-100 shadow-2xl">
        <div className="relative h-9 w-14 overflow-hidden rounded-md border border-white/10 bg-black">
          {ytEmbedSrc && (
            <iframe
              ref={ytIframeRef}
              title="YouTube Cabin Audio"
              src={ytEmbedSrc}
              allow="autoplay; encrypted-media"
              className={`h-full w-full ${isVehicleMoving ? 'opacity-15 pointer-events-none' : ''}`}
            />
          )}
          {isVehicleMoving && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/75 text-[9px] font-bold uppercase tracking-wider text-orange-400">
              AUDIO
            </div>
          )}
        </div>
        <div className="max-w-[160px]">
          <div className="truncate text-xs font-semibold text-white">
            {youtubeVideoTitle || 'YouTube Audio'}
          </div>
          <div className="text-[10px] text-zinc-400">
            {isVehicleMoving ? 'Driving audio mode' : 'Parked · Tap to expand'}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            if (ytPlayingState) {
              sendYtCommand('pauseVideo');
              setYtPlayingState(false);
            } else {
              sendYtCommand('playVideo');
              setYtPlayingState(true);
            }
          }}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-orange-500"
          title={ytPlayingState ? 'Pause' : 'Play'}
        >
          {ytPlayingState ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => openInfotainment('youtube')}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-zinc-300 hover:bg-white/15 hover:text-white"
          title="Open Infotainment"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setYoutubeVideo(null)}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-zinc-400 hover:bg-red-500/20 hover:text-red-300"
          title="Stop YouTube"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  const NAV_ITEMS: Array<{ id: InfotainmentTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'music', label: 'Music', icon: Music },
    { id: 'youtube', label: 'YouTube', icon: Youtube },
    { id: 'nav', label: 'Nav', icon: Navigation },
    { id: 'gauges', label: 'Gauges', icon: Activity },
    { id: 'bluetooth', label: 'Phone / BT', icon: Bluetooth },
  ];

  const fuelPct =
    telemetry.fuelCapacityLiters > 0
      ? Math.round((telemetry.fuelLiters / telemetry.fuelCapacityLiters) * 100)
      : 100;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 sm:p-6">
      <div className="relative flex h-[min(90vh,640px)] w-full max-w-[960px] flex-col overflow-hidden rounded-2xl border border-white/14 bg-[#0f1115] text-zinc-100 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        {/* TOP HEAD-UNIT STATUS BAR */}
        <div className="flex items-center justify-between border-b border-white/10 bg-[#15181e] px-4 py-2.5">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-bold tracking-[0.2em] text-orange-400">
              MUDLANDS OS
            </span>
            <span className="hidden text-xs text-zinc-400 sm:inline">
              {vehicleCfg.name}
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono text-zinc-300">
            <div className="flex items-center gap-1.5" title="Local Time">
              <Clock className="h-3.5 w-3.5 text-orange-400" />
              <span>{clockText}</span>
            </div>
            <div className="hidden items-center gap-1 text-zinc-400 sm:flex" title="In-Game Time">
              <span>SIM {formatGameTime(timeOfDay)}</span>
            </div>
            <div
              className={`flex items-center gap-1 ${
                controllerConnected || bluetoothGamepadName ? 'text-emerald-400' : 'text-zinc-500'
              }`}
              title={
                controllerConnected
                  ? `Connected: ${controllerDeviceName}`
                  : bluetoothGamepadName
                    ? `Gamepad: ${bluetoothGamepadName}`
                    : 'No controller linked'
              }
            >
              <Bluetooth className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {controllerConnected
                  ? 'PHONE'
                  : bluetoothGamepadName
                    ? 'PAD'
                    : 'BT'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAudioMuted(!audioMuted)}
              className="rounded-md p-1 text-zinc-300 hover:bg-white/10 hover:text-white"
              title={audioMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {audioMuted ? <VolumeX className="h-4 w-4 text-red-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                soundEngine.playUiClick();
                closePanels();
                toggleRearCamera();
              }}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                cameraMode === 'rear_cam'
                  ? 'bg-orange-500 text-black'
                  : 'bg-white/8 text-zinc-200 hover:bg-white/15'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>REAR CAM</span>
            </button>
            <button
              type="button"
              onClick={closePanels}
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/8 text-zinc-300 hover:bg-white/15 hover:text-white"
              aria-label="Close Infotainment"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* BODY: LEFT TOUCH DOCK + ACTIVE SCREEN */}
        <div className="flex min-h-0 flex-1 flex-col sm:flex-row">
          {/* Left Vertical Dock */}
          <aside className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-white/10 bg-[#12151a] p-2 sm:w-24 sm:flex-col sm:border-b-0 sm:border-r">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playUiClick();
                    setTab(item.id);
                  }}
                  className={`flex flex-1 flex-col items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-[10px] font-semibold uppercase tracking-wider transition sm:flex-none ${
                    active
                      ? 'bg-orange-500 text-black shadow-lg'
                      : 'text-zinc-400 hover:bg-white/6 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Main Head-Unit Screen */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5">
            {/* === HOME TAB === */}
            {tab === 'home' && (
              <div className="flex h-full flex-col justify-between gap-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {/* Clock & Vehicle Status Card */}
                  <div className="rounded-2xl border border-white/10 bg-[#161a21] p-5">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                      Local Time
                    </div>
                    <div className="mt-1 font-mono text-4xl font-bold tracking-tight text-white">
                      {clockText}
                    </div>
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-400">
                      <span>Sim Clock {formatGameTime(timeOfDay)}</span>
                      <span>·</span>
                      <span>{drivetrain}</span>
                      <span>·</span>
                      <span>Fuel {fuelPct}%</span>
                    </div>
                  </div>

                  {/* Now Playing Quick Card */}
                  <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#161a21] p-5">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div
                          className="flex h-11 w-11 items-center justify-center rounded-xl text-black"
                          style={{ backgroundColor: activeMeta.artworkHex }}
                        >
                          <Radio className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-white">
                            {youtubeVideoId ? youtubeVideoTitle || 'YouTube Playing' : activeMeta.title}
                          </div>
                          <div className="truncate text-xs text-zinc-400">
                            {youtubeVideoId ? 'YouTube Official Player' : `${activeMeta.artist} · ${activeMeta.badge}`}
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => prevMusicTrack(totalTracks)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/8 text-zinc-200 hover:bg-white/15"
                      >
                        <SkipBack className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMusicPlay()}
                        className="flex h-9 flex-1 items-center justify-center gap-2 rounded-lg bg-orange-500 text-xs font-bold uppercase tracking-wider text-black hover:bg-orange-400"
                      >
                        {musicPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                        <span>{musicPlaying ? 'Pause FM' : 'Play FM'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => nextMusicTrack(totalTracks)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/8 text-zinc-200 hover:bg-white/15"
                      >
                        <SkipForward className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* App Launcher Grid */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    { id: 'music' as const, title: 'Music Player', sub: 'FM Radio & Local MP3', icon: Music, accent: 'text-orange-400' },
                    { id: 'youtube' as const, title: 'YouTube', sub: 'Official Search & Embed', icon: Youtube, accent: 'text-red-400' },
                    { id: 'nav' as const, title: 'Navigation', sub: 'Kerala GPS & Waypoints', icon: Navigation, accent: 'text-sky-400' },
                    { id: 'bluetooth' as const, title: 'Phone Joystick', sub: controllerConnected ? 'Connected' : 'QR Pair & Gamepad', icon: Smartphone, accent: 'text-emerald-400' },
                    { id: 'gauges' as const, title: 'Telemetry', sub: 'Speed, RPM, Fuel, Temp', icon: Activity, accent: 'text-amber-400' },
                  ].map((app) => {
                    const Icon = app.icon;
                    return (
                      <button
                        key={app.id}
                        type="button"
                        onClick={() => {
                          soundEngine.playUiClick();
                          setTab(app.id);
                        }}
                        className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#161a21] p-4 text-left transition hover:border-orange-500/50 hover:bg-[#1c212a]"
                      >
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/6 ${app.accent}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white">{app.title}</div>
                          <div className="truncate text-[11px] text-zinc-400">{app.sub}</div>
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      closePanels();
                      toggleRearCamera();
                    }}
                    className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#161a21] p-4 text-left transition hover:border-orange-500/50 hover:bg-[#1c212a]"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/6 text-orange-400">
                      <Camera className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white">Rear Camera</div>
                      <div className="truncate text-[11px] text-zinc-400">
                        Auto on Reverse: {rearCamAutoReverse ? 'ON' : 'OFF'}
                      </div>
                    </div>
                  </button>
                </div>

                {/* Rear Camera Auto-Switch Setting */}
                <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#14171d] px-4 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-zinc-200">Auto Rear Camera in Reverse Gear</div>
                    <div className="text-zinc-400">Automatically opens rear parking view when shifting into R.</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setRearCamAutoReverse(!rearCamAutoReverse)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                      rearCamAutoReverse
                        ? 'bg-orange-500 text-black'
                        : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {rearCamAutoReverse ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>
            )}

            {/* === MUSIC PLAYER TAB === */}
            {tab === 'music' && (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                {/* Now Playing Deck */}
                <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#161a21] p-5 md:col-span-7">
                  <div className="flex items-center gap-4">
                    <div
                      className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-black shadow-lg"
                      style={{ backgroundColor: activeMeta.artworkHex }}
                    >
                      <Disc3 className={`h-10 w-10 ${musicPlaying ? 'animate-spin' : ''}`} style={{ animationDuration: '6s' }} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-mono uppercase tracking-widest text-orange-400">
                        {activeMeta.badge}
                      </div>
                      <div className="truncate font-display text-xl font-bold text-white">
                        {activeMeta.title}
                      </div>
                      <div className="truncate text-xs text-zinc-400">{activeMeta.artist}</div>
                    </div>
                  </div>

                  {/* Live 10-Band Spectrum */}
                  <div className="my-4 flex h-12 items-end gap-1.5 rounded-xl bg-black/35 px-3 py-2">
                    {spectrum.map((val, idx) => (
                      <div
                        key={idx}
                        className="flex-1 rounded-t bg-orange-500 transition-[height] duration-75"
                        style={{ height: `${Math.max(10, Math.min(100, Math.round(val * 100)))}%` }}
                      />
                    ))}
                  </div>

                  {/* Interactive Progress & Seek Bar */}
                  <div className="space-y-1.5">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(1, Math.floor(durationSec))}
                      value={Math.floor(elapsedSec)}
                      onChange={(e) => cabinMusicPlayer.seekTo(Number(e.target.value))}
                      className="w-full accent-orange-500"
                    />
                    <div className="flex justify-between font-mono text-[11px] text-zinc-400">
                      <span>{formatMmSs(elapsedSec)}</span>
                      <span>{formatMmSs(durationSec)}</span>
                    </div>
                  </div>

                  {/* Transport Controls */}
                  <div className="mt-4 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={toggleMusicShuffle}
                      className={`rounded-lg p-2 transition ${
                        musicShuffle ? 'bg-orange-500/20 text-orange-400' : 'text-zinc-400 hover:text-white'
                      }`}
                      title="Shuffle"
                    >
                      <Shuffle className="h-4 w-4" />
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => prevMusicTrack(totalTracks)}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-white hover:bg-white/15"
                      >
                        <SkipBack className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={toggleMusicPlay}
                        className="flex h-12 w-12 items-center justify-center rounded-xl bg-orange-500 text-black shadow-lg hover:bg-orange-400"
                      >
                        {musicPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => nextMusicTrack(totalTracks)}
                        className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-white hover:bg-white/15"
                      >
                        <SkipForward className="h-4 w-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={cycleMusicRepeat}
                      className={`rounded-lg p-2 transition ${
                        musicRepeat !== 'off'
                          ? 'bg-orange-500/20 text-orange-400'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                      title={`Repeat: ${musicRepeat.toUpperCase()}`}
                    >
                      {musicRepeat === 'one' ? (
                        <Repeat1 className="h-4 w-4" />
                      ) : (
                        <Repeat className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  {/* Volume Control */}
                  <div className="mt-4 flex items-center gap-3 border-t border-white/10 pt-3">
                    <Volume2 className="h-4 w-4 text-zinc-400" />
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(musicVolume * 100)}
                      onChange={(e) => setMusicVolume(Number(e.target.value) / 100)}
                      className="flex-1 accent-orange-500"
                    />
                    <span className="w-9 text-right font-mono text-xs text-zinc-300">
                      {Math.round(musicVolume * 100)}%
                    </span>
                  </div>
                </div>

                {/* Playlist & Local Audio Loader */}
                <div className="flex flex-col rounded-2xl border border-white/10 bg-[#161a21] p-4 md:col-span-5">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                      Playlist ({totalTracks})
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-orange-500 hover:text-black"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      <span>Load MP3</span>
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="audio/*"
                      multiple
                      onChange={handleUploadLocalFiles}
                      className="hidden"
                    />
                  </div>

                  <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
                    {BUILTIN_RADIO_TRACKS.map((track, idx) => {
                      const active = musicTrackIndex === idx;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => selectMusicTrack(idx)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            active
                              ? 'bg-orange-500/20 text-white ring-1 ring-orange-500/50'
                              : 'bg-white/4 text-zinc-300 hover:bg-white/8'
                          }`}
                        >
                          <div
                            className="h-8 w-8 shrink-0 rounded-lg"
                            style={{ backgroundColor: track.artworkHex }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold">{track.title}</div>
                            <div className="truncate text-[10px] text-zinc-400">
                              {track.artist} · {track.station}
                            </div>
                          </div>
                        </button>
                      );
                    })}

                    {customTracks.map((track, offset) => {
                      const idx = BUILTIN_RADIO_TRACKS.length + offset;
                      const active = musicTrackIndex === idx;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => selectMusicTrack(idx)}
                          className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                            active
                              ? 'bg-orange-500/20 text-white ring-1 ring-orange-500/50'
                              : 'bg-white/4 text-zinc-300 hover:bg-white/8'
                          }`}
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-black">
                            <Music className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold">{track.title}</div>
                            <div className="truncate text-[10px] text-zinc-400">USB / Local Audio</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* === OFFICIAL YOUTUBE PLAYER TAB === */}
            {tab === 'youtube' && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                {/* Player Stage */}
                <div className="flex flex-col gap-3 lg:col-span-7">
                  <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/12 bg-black">
                    {ytEmbedSrc ? (
                      <>
                        <iframe
                          ref={ytIframeRef}
                          title="YouTube Official Cabin Player"
                          src={ytEmbedSrc}
                          allow="autoplay; encrypted-media; picture-in-picture"
                          allowFullScreen
                          className={`h-full w-full ${
                            isVehicleMoving || youtubeMinimized ? 'opacity-10 pointer-events-none' : ''
                          }`}
                        />
                        {(isVehicleMoving || youtubeMinimized) && (
                          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0d1015]/92 p-5 text-center">
                            <ShieldAlert className="mb-2 h-8 w-8 text-orange-400" />
                            <div className="font-display text-base font-bold text-white">
                              {isVehicleMoving
                                ? 'Driving Safety Mode — Audio Only'
                                : 'Minimized Music Mode'}
                            </div>
                            <div className="mt-1 max-w-xs text-xs text-zinc-400">
                              {isVehicleMoving
                                ? 'Full video unlocks automatically when the vehicle is parked (< 5 km/h). Audio continues playing.'
                                : 'Video hidden for distraction-free cabin audio. Switch back anytime while parked.'}
                            </div>
                            {!isVehicleMoving && (
                              <button
                                type="button"
                                onClick={() => setYoutubeMinimized(false)}
                                className="mt-3 rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-orange-400"
                              >
                                Show Full Video
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-zinc-400">
                        <Youtube className="mb-2 h-10 w-10 text-red-500" />
                        <div className="text-sm font-semibold text-zinc-200">
                          Official YouTube Cabin Player
                        </div>
                        <div className="mt-1 max-w-sm text-xs text-zinc-400">
                          Search using YouTube Data API v3 or paste any YouTube URL / Video ID to play via official privacy-enhanced embed.
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Playback Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#161a21] px-3 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleYtStep(-1)}
                        disabled={ytResults.length === 0}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-zinc-200 hover:bg-white/15 disabled:opacity-40"
                      >
                        <SkipBack className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={!youtubeVideoId}
                        onClick={() => {
                          if (ytPlayingState) {
                            sendYtCommand('pauseVideo');
                            setYtPlayingState(false);
                          } else {
                            sendYtCommand('playVideo');
                            setYtPlayingState(true);
                          }
                        }}
                        className="flex h-8 items-center gap-1.5 rounded-lg bg-orange-500 px-3 text-xs font-bold text-black hover:bg-orange-400 disabled:opacity-40"
                      >
                        {ytPlayingState ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                        <span>{ytPlayingState ? 'Pause' : 'Play'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleYtStep(1)}
                        disabled={ytResults.length === 0}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/8 text-zinc-200 hover:bg-white/15 disabled:opacity-40"
                      >
                        <SkipForward className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <Volume2 className="h-3.5 w-3.5 text-zinc-400" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={ytVolume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setYtVolume(v);
                          sendYtCommand('setVolume', [v]);
                        }}
                        className="w-20 accent-orange-500"
                      />
                      <button
                        type="button"
                        onClick={() => setYoutubeMinimized(!youtubeMinimized)}
                        disabled={!youtubeVideoId}
                        className="flex items-center gap-1 rounded-lg bg-white/8 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-white/15 disabled:opacity-40"
                      >
                        {youtubeMinimized ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
                        <span>{youtubeMinimized ? 'Video' : 'Music Mode'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Search + Direct URL Controls */}
                <div className="flex flex-col gap-3 lg:col-span-5">
                  {/* Direct Official Embed URL / Video ID */}
                  <form
                    onSubmit={handlePlayDirectYoutube}
                    className="rounded-xl border border-white/10 bg-[#161a21] p-3"
                  >
                    <label className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                      Play YouTube URL or Video ID
                    </label>
                    <div className="mt-2 flex gap-2">
                      <input
                        type="text"
                        value={ytDirectUrl}
                        onChange={(e) => setYtDirectUrl(e.target.value)}
                        placeholder="https://youtu.be/... or 11-char ID"
                        className="min-w-0 flex-1 rounded-lg border border-white/12 bg-[#0d1014] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-orange-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-bold text-black hover:bg-orange-400"
                      >
                        Load
                      </button>
                    </div>
                    {ytDirectError && (
                      <div className="mt-1.5 text-[11px] text-red-400">{ytDirectError}</div>
                    )}
                  </form>

                  {/* Official YouTube Data API Search */}
                  <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-white/10 bg-[#161a21] p-3">
                    <form onSubmit={handleYoutubeSearch} className="flex gap-2">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-500" />
                        <input
                          type="text"
                          value={ytQuery}
                          onChange={(e) => setYtQuery(e.target.value)}
                          placeholder="Search YouTube music or videos..."
                          className="w-full rounded-lg border border-white/12 bg-[#0d1014] py-1.5 pl-8 pr-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-orange-500 focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={ytSearching}
                        className="rounded-lg bg-white/12 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-50"
                      >
                        {ytSearching ? '...' : 'Search'}
                      </button>
                    </form>

                    {ytApiConfigured === false && (
                      <div className="mt-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200">
                        Live YouTube search requires <code className="font-mono">YOUTUBE_API_KEY</code> in the server environment. Direct YouTube URLs and Video IDs work immediately above.
                      </div>
                    )}

                    {ytSearchError && ytApiConfigured !== false && (
                      <div className="mt-2 text-[11px] text-red-400">{ytSearchError}</div>
                    )}

                    <div className="mt-2.5 max-h-[220px] space-y-1.5 overflow-y-auto pr-1">
                      {ytResults.map((item, idx) => (
                        <button
                          key={item.videoId}
                          type="button"
                          onClick={() => handleSelectYtItem(item, idx)}
                          className={`flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition ${
                            youtubeVideoId === item.videoId
                              ? 'bg-orange-500/20 ring-1 ring-orange-500/50'
                              : 'bg-white/4 hover:bg-white/10'
                          }`}
                        >
                          {item.thumbnail && (
                            <img
                              src={item.thumbnail}
                              alt=""
                              className="h-10 w-16 shrink-0 rounded object-cover"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-white">
                              {item.title}
                            </div>
                            <div className="truncate text-[10px] text-zinc-400">
                              {item.channelTitle}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* === NAVIGATION TAB === */}
            {tab === 'nav' && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                <div className="relative overflow-hidden rounded-2xl border border-white/12 bg-[#0c1117] p-3 md:col-span-7">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-mono text-zinc-300">
                      <Compass className="h-4 w-4 text-orange-400" />
                      <span>HDG {Math.round(((telemetry.headingDeg % 360) + 360) % 360)}°</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setNavZoom((z) => Math.max(0.8, z - 0.35))}
                        className="rounded-md bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20"
                      >
                        <ZoomOut className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setNavZoom((z) => Math.min(3.0, z + 0.35))}
                        className="rounded-md bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20"
                      >
                        <ZoomIn className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <svg viewBox="0 0 320 260" className="h-[260px] w-full rounded-xl bg-[#0e151d]">
                    <polyline
                      points={roadLine(NH66_HIGHWAY_PATH, 320, navZoom, telemetry.position[0], telemetry.position[2])}
                      fill="none"
                      stroke="#64748b"
                      strokeWidth="4"
                    />
                    <polyline
                      points={roadLine(SH17_STATE_HIGHWAY_PATH, 320, navZoom, telemetry.position[0], telemetry.position[2])}
                      fill="none"
                      stroke="#475569"
                      strokeWidth="3"
                    />
                    <polyline
                      points={roadLine(ASPHALT_ROAD_PATH, 320, navZoom, telemetry.position[0], telemetry.position[2])}
                      fill="none"
                      stroke="#94a3b8"
                      strokeWidth="2.5"
                    />
                    <polyline
                      points={roadLine(GRAVEL_TRAIL_EAST, 320, navZoom, telemetry.position[0], telemetry.position[2])}
                      fill="none"
                      stroke="#a16207"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                    />
                    <polyline
                      points={roadLine(GRAVEL_TRAIL_WEST, 320, navZoom, telemetry.position[0], telemetry.position[2])}
                      fill="none"
                      stroke="#a16207"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                    />
                    {MUD01_LANDMARKS.map((lm) => {
                      const [lx, lz] = mapPt(lm.x, lm.z, 320, navZoom, telemetry.position[0], telemetry.position[2]);
                      const isTarget = lm.id === navigationTargetId;
                      return (
                        <g key={lm.id}>
                          <circle
                            cx={lx}
                            cy={lz}
                            r={isTarget ? 6 : 3.5}
                            fill={isTarget ? '#f97316' : '#38bdf8'}
                          />
                        </g>
                      );
                    })}
                    {/* Player centered arrow */}
                    <g transform={`translate(160, 130) rotate(${telemetry.headingDeg})`}>
                      <polygon points="0,-9 6,7 0,3 -6,7" fill="#f97316" stroke="#fff" strokeWidth="1" />
                    </g>
                  </svg>

                  <div className="mt-2.5 flex items-center justify-between text-xs text-zinc-300">
                    <span>
                      Target: <strong className="text-white">{selectedLandmark?.name ?? 'None'}</strong>
                    </span>
                    <span className="font-mono text-orange-400">
                      {navDistanceM !== null
                        ? navDistanceM >= 1000
                          ? `${(navDistanceM / 1000).toFixed(2)} km`
                          : `${Math.round(navDistanceM)} m`
                        : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 md:col-span-5">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.playUiClick();
                      openPanel('kerala_map');
                    }}
                    className="flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-xs font-bold uppercase tracking-wider text-black hover:bg-orange-400"
                  >
                    <MapIcon className="h-4 w-4" />
                    <span>Open 14-District Kerala Map</span>
                  </button>

                  <div className="flex-1 space-y-1.5 overflow-y-auto rounded-2xl border border-white/10 bg-[#161a21] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      MUD-01 Destinations
                    </div>
                    {MUD01_LANDMARKS.map((lm) => {
                      const active = lm.id === navigationTargetId;
                      const dist = Math.hypot(telemetry.position[0] - lm.x, telemetry.position[2] - lm.z);
                      return (
                        <button
                          key={lm.id}
                          type="button"
                          onClick={() => setNavigationTargetId(active ? null : lm.id)}
                          className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'bg-orange-500/20 text-white ring-1 ring-orange-500/50'
                              : 'bg-white/4 text-zinc-300 hover:bg-white/8'
                          }`}
                        >
                          <span className="truncate font-semibold">{lm.name}</span>
                          <span className="ml-2 shrink-0 font-mono text-[11px] text-zinc-400">
                            {Math.round(dist)}m
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* === LIVE GAUGES TAB === */}
            {tab === 'gauges' && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  { label: 'Speed', value: `${Math.round(telemetry.speedKmh)}`, unit: 'KM/H' },
                  { label: 'Engine RPM', value: `${Math.round(telemetry.rpm)}`, unit: `/ ${telemetry.maxRpm}` },
                  {
                    label: 'Gear',
                    value: telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : `${telemetry.gear}`,
                    unit: drivetrain,
                  },
                  { label: 'Fuel Level', value: `${fuelPct}%`, unit: `${telemetry.fuelLiters.toFixed(1)} L` },
                  { label: 'Engine Temp', value: `${Math.round(telemetry.engineTempC)}°`, unit: 'CELSIUS' },
                  { label: 'Vehicle Health', value: `${Math.max(0, Math.round(100 - telemetry.damagePct))}%`, unit: telemetry.dominantSurface.toUpperCase() },
                ].map((g) => (
                  <div
                    key={g.label}
                    className="rounded-2xl border border-white/10 bg-[#161a21] p-4"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      {g.label}
                    </div>
                    <div className="mt-2 font-mono text-3xl font-bold text-white">{g.value}</div>
                    <div className="mt-1 font-mono text-[11px] text-orange-400">{g.unit}</div>
                  </div>
                ))}
              </div>
            )}

            {/* === BLUETOOTH / SMARTPHONE COMPANION JOYSTICK TAB === */}
            {tab === 'bluetooth' && (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
                {/* QR Pairing Card */}
                <div className="flex flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#161a21] p-5 text-center md:col-span-5">
                  <div className="text-xs font-bold uppercase tracking-widest text-orange-400">
                    Scan With Smartphone
                  </div>
                  <div className="mt-3 flex h-48 w-48 items-center justify-center overflow-hidden rounded-xl bg-[#f4f6f8] p-2">
                    {qrDataUrl ? (
                      <img src={qrDataUrl} alt="Controller Pairing QR Code" className="h-full w-full" />
                    ) : (
                      <span className="text-xs text-zinc-600">Generating pairing code...</span>
                    )}
                  </div>
                  <div className="mt-3 font-mono text-2xl font-bold tracking-[0.28em] text-white">
                    {controllerRoomCode ?? '------'}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={handleCopyPairingUrl}
                      disabled={!controllerRoomCode}
                      className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-40"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedLink ? 'Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => companionControllerClient.regenerateRoom()}
                      className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:bg-white/20"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>New Code</span>
                    </button>
                  </div>
                </div>

                {/* Live Pairing & Bluetooth Gamepad Status */}
                <div className="flex flex-col justify-between gap-4 md:col-span-7">
                  <div className="rounded-2xl border border-white/10 bg-[#161a21] p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Smartphone className="h-5 w-5 text-orange-400" />
                        <div>
                          <div className="text-sm font-bold text-white">Smartphone Companion Joystick</div>
                          <div className="text-xs text-zinc-400">
                            Real-time low-latency steering wheel, pedals, gears, horn & camera
                          </div>
                        </div>
                      </div>
                      <span
                        className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase ${
                          controllerConnected
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {controllerConnected ? 'Connected' : 'Waiting'}
                      </span>
                    </div>

                    <div className="mt-3 rounded-xl bg-black/35 p-3 text-xs text-zinc-300">
                      {controllerConnected ? (
                        <div>
                          Paired device: <strong className="text-emerald-300">{controllerDeviceName}</strong>. Steering and pedals are active immediately.
                        </div>
                      ) : (
                        <ol className="list-inside list-decimal space-y-1 text-zinc-400">
                          <li>Scan the QR code with your phone camera, or open <code className="text-zinc-200">/controller</code> on your phone.</li>
                          <li>Enter the 6-character code <strong className="font-mono text-white">{controllerRoomCode ?? '...'}</strong>.</li>
                          <li>Turn the on-screen steering wheel and press gas/brake to drive live!</li>
                        </ol>
                      )}
                    </div>
                  </div>

                  {/* Bluetooth / USB HID Gamepad Status */}
                  <div className="rounded-2xl border border-white/10 bg-[#161a21] p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Gamepad2 className="h-5 w-5 text-sky-400" />
                        <div>
                          <div className="text-sm font-bold text-white">Bluetooth / USB Gamepad</div>
                          <div className="text-xs text-zinc-400">
                            Standard Gamepad API (Xbox, PlayStation, Bluetooth HID controllers)
                          </div>
                        </div>
                      </div>
                      <span
                        className={`rounded-md px-2.5 py-1 text-[11px] font-bold uppercase ${
                          bluetoothGamepadName
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-400'
                        }`}
                      >
                        {bluetoothGamepadName ? 'Active' : 'Not Detected'}
                      </span>
                    </div>
                    <div className="mt-2.5 text-xs text-zinc-400">
                      {bluetoothGamepadName
                        ? `Detected: ${bluetoothGamepadName}`
                        : 'Pair any Bluetooth controller with your device and press any button to activate.'}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

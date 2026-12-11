import * as THREE from 'three';
import { BUILTIN_RADIO_TRACKS, type ActiveTrackMeta } from '../../audio/musicPlayer';
import {
  ASPHALT_ROAD_PATH,
  GRAVEL_TRAIL_EAST,
  GRAVEL_TRAIL_WEST,
  TERRAIN_HALF,
  getCreekCenterZ,
} from '../../world/terrain';
import {
  ATM_LOCATION,
  NH66_HIGHWAY_PATH,
  PLANTATION_MUD_ROAD_PATH,
  SH17_STATE_HIGHWAY_PATH,
  VILLAGE_MARKET_ROAD_PATH,
} from '../../world/roadNetwork';
import { TOLL_PLAZAS } from '../../world/tollSystem';
import { TRAFFIC_SIGNALS } from '../../world/trafficSystem';
import { MUD01_LANDMARKS } from '../../world/regions';
import { useGameStore, type InfotainmentTab, type MusicRepeatMode } from '../../store/useGameStore';
import { getMissionById } from '../../world/missions';
import { soundEngine } from '../../audio/soundEngine';

export interface DashboardScreenParams {
  playing: boolean;
  track: ActiveTrackMeta;
  trackIndex: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: MusicRepeatMode;
  elapsedSec: number;
  durationSec: number;
  spectrum: Float32Array;
  powerOn: boolean;
  activeTab: InfotainmentTab;
  dashFocused: boolean;
  vehiclePos?: [number, number, number];
  headingDeg?: number;
  speedKmh?: number;
  rpm?: number;
  maxRpm?: number;
  gear?: number;
  fuelPct?: number;
  coolantTempC?: number;
  healthPct?: number;
  drivetrain?: string;
  navigationTargetId?: string | null;
  youtubeVideoId?: string | null;
  youtubeVideoTitle?: string;
  controllerRoomCode?: string | null;
  controllerConnected?: boolean;
  controllerDeviceName?: string | null;
  customTracks?: Array<{ id: string; title: string; artist: string }>;
}

interface HitRegion {
  x: number;
  y: number;
  w: number;
  h: number;
  action: () => void;
}

const CANVAS_W = 1024;
const CANVAS_H = 576;

function formatMmSs(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function formatLocalClock(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function truncateText(text: string, maxLen: number): string {
  return text.length > maxLen ? `${text.slice(0, maxLen - 1)}…` : text;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Interactive 3D In-Vehicle Smart Infotainment OS Display (1024x576 CanvasTexture).
 * Renders crisp dark-industrial MUDLANDS OS directly onto the center dashboard screen
 * with full Music Player, YouTube, GPS Navigation, Bluetooth / Smartphone Joystick,
 * Vehicle Gauges, and Rear Camera controls — all directly clickable via UV raycasting.
 */
export class CabinStereoCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private hitRegions: HitRegion[] = [];
  private lastFlashAt = 0;
  private lastClickPx: [number, number] | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_W;
    this.canvas.height = CANVAS_H;
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.texture.generateMipmaps = true;
  }

  /**
   * Maps a Three.js mesh UV click (u: 0..1 left-to-right, v: 0..1 bottom-to-top)
   * directly to the rendered on-screen buttons and triggers the live vehicle action.
   */
  public handleUvClick(u: number, v: number): boolean {
    const px = THREE.MathUtils.clamp(u, 0, 1) * CANVAS_W;
    const py = (1 - THREE.MathUtils.clamp(v, 0, 1)) * CANVAS_H;
    this.lastClickPx = [px, py];
    this.lastFlashAt = performance.now();

    for (let i = this.hitRegions.length - 1; i >= 0; i--) {
      const r = this.hitRegions[i];
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        soundEngine.playUiClick();
        r.action();
        return true;
      }
    }
    return false;
  }

  private addHit(x: number, y: number, w: number, h: number, action: () => void): void {
    this.hitRegions.push({ x, y, w, h, action });
  }

  private drawButton(
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    opts: {
      bg: string;
      border?: string;
      textColor?: string;
      font?: string;
      radius?: number;
      action: () => void;
    }
  ): void {
    const ctx = this.ctx;
    drawRoundedRect(ctx, x, y, w, h, opts.radius ?? 10);
    ctx.fillStyle = opts.bg;
    ctx.fill();
    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = opts.textColor ?? '#f8fafc';
    ctx.font = opts.font ?? '700 18px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w * 0.5, y + h * 0.5);
    this.addHit(x, y, w, h, opts.action);
  }

  private worldToMap(
    x: number,
    z: number,
    mapX: number,
    mapY: number,
    mapW: number,
    mapH: number
  ): [number, number] {
    const pad = 18;
    const nx = (x + TERRAIN_HALF) / (TERRAIN_HALF * 2);
    const nz = (z + TERRAIN_HALF) / (TERRAIN_HALF * 2);
    return [mapX + pad + nx * (mapW - pad * 2), mapY + pad + nz * (mapH - pad * 2)];
  }

  private strokeWorldPath(
    pts: ReadonlyArray<readonly [number, number]>,
    mapX: number,
    mapY: number,
    mapW: number,
    mapH: number,
    color: string,
    lineWidth: number,
    dashed = false
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    if (dashed) ctx.setLineDash([10, 6]);
    pts.forEach(([x, z], i) => {
      const [mx, my] = this.worldToMap(x, z, mapX, mapY, mapW, mapH);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  update(params: DashboardScreenParams): void {
    const ctx = this.ctx;
    const store = useGameStore.getState();
    this.hitRegions = [];

    // Base dark industrial metallic screen surface
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (!params.powerOn) {
      ctx.fillStyle = '#111827';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = '#f97316';
      ctx.font = '800 42px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MUDLANDS OS', CANVAS_W / 2, CANVAS_H / 2 - 22);
      ctx.fillStyle = '#64748b';
      ctx.font = '600 20px "JetBrains Mono", monospace';
      ctx.fillText('IGNITION OFF · TAP TO OPEN SYSTEM', CANVAS_W / 2, CANVAS_H / 2 + 28);
      this.addHit(0, 0, CANVAS_W, CANVAS_H, () => useGameStore.getState().openInfotainment('music'));
      this.texture.needsUpdate = true;
      return;
    }

    // === 1. TOP STATUS BAR (y: 0..66) ===
    ctx.fillStyle = '#0e141f';
    ctx.fillRect(0, 0, CANVAS_W, 66);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 65, CANVAS_W, 2);

    // Brand badge + live clock
    ctx.fillStyle = '#f97316';
    ctx.fillRect(16, 16, 6, 34);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 22px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('MUDLANDS', 32, 33);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.fillText(formatLocalClock(), 178, 34);

    // Live Speed + Drivetrain chip
    drawRoundedRect(ctx, 266, 14, 152, 38, 8);
    ctx.fillStyle = '#161e2b';
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `${Math.round(params.speedKmh ?? 0)} KM/H · ${params.drivetrain ?? '4H'}`,
      266 + 76,
      34
    );

    // Phone Joystick / BT status indicator
    drawRoundedRect(ctx, 430, 14, 154, 38, 8);
    ctx.fillStyle = params.controllerConnected ? 'rgba(16, 185, 129, 0.2)' : '#161e2b';
    ctx.fill();
    ctx.strokeStyle = params.controllerConnected ? '#10b981' : '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = params.controllerConnected ? '#34d399' : '#94a3b8';
    ctx.font = '700 16px "Chakra Petch", sans-serif';
    ctx.fillText(params.controllerConnected ? 'BT · PAD LIVE' : 'BT · READY', 430 + 77, 34);
    this.addHit(430, 14, 154, 38, () => useGameStore.getState().setInfotainmentTab('bluetooth'));

    // Top-Right Action Controls: MUTE, ZOOM DASH, EXPAND FULLSCREEN
    this.drawButton(600, 13, 108, 40, params.muted ? 'MUTED' : `VOL ${Math.round(params.volume * 100)}%`, {
      bg: params.muted ? '#7f1d1d' : '#182130',
      border: params.muted ? '#ef4444' : '#334155',
      textColor: params.muted ? '#fecaca' : '#e2e8f0',
      font: '700 15px "JetBrains Mono", monospace',
      radius: 8,
      action: () => {
        const s = useGameStore.getState();
        s.setAudioMuted(!s.audioMuted);
      },
    });

    this.drawButton(720, 13, 136, 40, params.dashFocused ? '↩ DRIVE VIEW' : '🔍 FOCUS', {
      bg: params.dashFocused ? '#f97316' : '#182130',
      border: params.dashFocused ? '#fb923c' : '#334155',
      textColor: '#ffffff',
      font: '700 16px "Chakra Petch", sans-serif',
      radius: 8,
      action: () => useGameStore.getState().toggleCockpitDashFocus(),
    });

    this.drawButton(868, 13, 140, 40, '⛶ FULLSCREEN', {
      bg: '#ea580c',
      border: '#fb923c',
      textColor: '#ffffff',
      font: '700 16px "Chakra Petch", sans-serif',
      radius: 8,
      action: () => useGameStore.getState().openInfotainment(params.activeTab),
    });

    // === 2. MAIN CONTENT VIEWPORT (y: 74..486) ===
    const contentY = 76;
    const contentH = 408;

    switch (params.activeTab) {
      case 'music':
        this.renderMusicView(params, contentY, contentH);
        break;
      case 'youtube':
        this.renderYoutubeView(params, contentY, contentH);
        break;
      case 'nav':
        this.renderNavView(params, contentY, contentH);
        break;
      case 'bluetooth':
        this.renderBluetoothView(params, contentY, contentH);
        break;
      case 'gauges':
        this.renderGaugesView(params, contentY, contentH);
        break;
      case 'home':
      default:
        this.renderHomeView(params, contentY, contentH);
        break;
    }

    // Reverse Gear Alert Banner inside cabin screen when in Reverse
    if ((params.gear ?? 0) === -1) {
      drawRoundedRect(ctx, 290, 78, 444, 42, 8);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#fca5a5';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 18px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('REVERSE ENGAGED · TAP FOR REAR CAMERA', 290 + 222, 99);
      this.addHit(290, 78, 444, 42, () => useGameStore.getState().toggleRearCamera());
    }

    // === 3. BOTTOM FACILITY DOCK (y: 492..576) ===
    ctx.fillStyle = '#0c111a';
    ctx.fillRect(0, 492, CANVAS_W, 84);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(0, 492, CANVAS_W, 2);

    const dockItems: Array<{
      id: InfotainmentTab | 'rear';
      label: string;
      icon: string;
      onTap: () => void;
    }> = [
      { id: 'home', label: 'HOME', icon: '⌂', onTap: () => store.setInfotainmentTab('home') },
      { id: 'music', label: 'MUSIC', icon: '♫', onTap: () => store.setInfotainmentTab('music') },
      { id: 'youtube', label: 'YOUTUBE', icon: '▶', onTap: () => store.setInfotainmentTab('youtube') },
      { id: 'nav', label: 'GPS MAP', icon: '◎', onTap: () => store.setInfotainmentTab('nav') },
      { id: 'bluetooth', label: 'BT / PAD', icon: '⚯', onTap: () => store.setInfotainmentTab('bluetooth') },
      { id: 'gauges', label: 'GAUGES', icon: '⚡', onTap: () => store.setInfotainmentTab('gauges') },
      { id: 'rear', label: 'REAR CAM', icon: '◉', onTap: () => store.toggleRearCamera() },
    ];

    const dockGap = 10;
    const dockPadX = 14;
    const dockBtnW = (CANVAS_W - dockPadX * 2 - dockGap * (dockItems.length - 1)) / dockItems.length;

    dockItems.forEach((item, idx) => {
      const bx = dockPadX + idx * (dockBtnW + dockGap);
      const by = 502;
      const bh = 64;
      const isActive = item.id === params.activeTab;

      drawRoundedRect(ctx, bx, by, dockBtnW, bh, 10);
      ctx.fillStyle = isActive
        ? '#f97316'
        : item.id === 'rear'
          ? '#1a2433'
          : '#131a26';
      ctx.fill();
      ctx.strokeStyle = isActive ? '#fdba74' : '#263244';
      ctx.lineWidth = isActive ? 2.5 : 1.5;
      ctx.stroke();

      ctx.fillStyle = isActive ? '#ffffff' : '#e2e8f0';
      ctx.font = '700 20px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.icon, bx + dockBtnW * 0.5, by + 22);

      ctx.fillStyle = isActive ? '#ffffff' : '#94a3b8';
      ctx.font = '800 14px "Chakra Petch", sans-serif';
      ctx.fillText(item.label, bx + dockBtnW * 0.5, by + 47);

      this.addHit(bx, by, dockBtnW, bh, item.onTap);
    });

    // Subtle touch ripple feedback for 220ms after a click on the 3D screen
    const flashElapsed = performance.now() - this.lastFlashAt;
    if (this.lastClickPx && flashElapsed < 220) {
      const alpha = (1 - flashElapsed / 220) * 0.65;
      const rad = 14 + (flashElapsed / 220) * 30;
      ctx.beginPath();
      ctx.arc(this.lastClickPx[0], this.lastClickPx[1], rad, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(249, 115, 22, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    this.texture.needsUpdate = true;
  }

  // === MUSIC PLAYER VIEW (DEFAULT IN-DASH DISPLAY) ===
  private renderMusicView(params: DashboardScreenParams, y0: number, h: number): void {
    const ctx = this.ctx;

    // LEFT CARD: Album Art + Track Meta + Transport Controls (x: 16..642)
    drawRoundedRect(ctx, 16, y0, 626, h, 14);
    ctx.fillStyle = '#111722';
    ctx.fill();
    ctx.strokeStyle = '#243042';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Album Artwork Tile with Vinyl Ring
    const artX = 34;
    const artY = y0 + 20;
    const artSize = 152;
    drawRoundedRect(ctx, artX, artY, artSize, artSize, 14);
    const artGrad = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
    artGrad.addColorStop(0, params.track.artworkHex || '#f97316');
    artGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = artGrad;
    ctx.fill();

    // Disc ring inside artwork
    ctx.beginPath();
    ctx.arc(artX + artSize / 2, artY + artSize / 2, 48, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(9, 13, 20, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(artX + artSize / 2, artY + artSize / 2, 14, 0, Math.PI * 2);
    ctx.fillStyle = params.playing ? '#f97316' : '#64748b';
    ctx.fill();

    // Source / FM Badge
    drawRoundedRect(ctx, 206, y0 + 22, 134, 30, 6);
    ctx.fillStyle = params.playing ? 'rgba(249, 115, 22, 0.22)' : '#1e293b';
    ctx.fill();
    ctx.strokeStyle = params.playing ? '#f97316' : '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = params.playing ? '#fb923c' : '#94a3b8';
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(params.playing ? `● ${params.track.badge}` : params.track.badge, 206 + 67, y0 + 37);

    // + LOAD MP3 button
    this.drawButton(470, y0 + 20, 152, 34, '+ LOAD MP3', {
      bg: '#1c2536',
      border: '#3b4a62',
      textColor: '#e2e8f0',
      font: '700 15px "Chakra Petch", sans-serif',
      radius: 8,
      action: () => useGameStore.getState().openInfotainment('music'),
    });

    // Track Title & Artist
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 30px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(truncateText(params.track.title, 22), 206, y0 + 64);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 19px "Chakra Petch", sans-serif';
    ctx.fillText(truncateText(params.track.artist, 30), 206, y0 + 104);

    // Live 14-Band Animated Spectrum Visualizer
    const eqX = 206;
    const eqBottom = y0 + 174;
    const bars = 14;
    const barW = 22;
    const barGap = 7;
    for (let i = 0; i < bars; i++) {
      const sampleIdx = Math.min(params.spectrum.length - 1, Math.floor((i / bars) * params.spectrum.length));
      const raw = params.spectrum[sampleIdx] ?? 0;
      const val = params.playing ? Math.max(0.14, Math.min(1, raw * 1.45)) : 0.08;
      const bh = Math.round(val * 38);
      ctx.fillStyle = val > 0.72 ? '#f97316' : val > 0.4 ? '#fb923c' : '#38bdf8';
      ctx.fillRect(eqX + i * (barW + barGap), eqBottom - bh, barW, bh);
    }

    // Playback Progress Bar + Elapsed/Total Time
    const progX = 34;
    const progY = y0 + 202;
    const progW = 588;
    const progress =
      params.durationSec > 1
        ? Math.min(1, params.elapsedSec / params.durationSec)
        : (params.elapsedSec % 180) / 180;
    drawRoundedRect(ctx, progX, progY, progW, 10, 5);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    drawRoundedRect(ctx, progX, progY, Math.max(12, progW * progress), 10, 5);
    ctx.fillStyle = '#f97316';
    ctx.fill();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(formatMmSs(params.elapsedSec), progX, progY + 16);
    ctx.textAlign = 'right';
    ctx.fillText(params.durationSec > 1 ? formatMmSs(params.durationSec) : 'LIVE FM', progX + progW, progY + 16);

    // Big Tactile Transport Controls Row (y0 + 252)
    const rowY = y0 + 252;
    this.drawButton(34, rowY, 82, 62, 'SHUF', {
      bg: params.shuffle ? '#ea580c' : '#182130',
      border: params.shuffle ? '#fdba74' : '#334155',
      textColor: '#ffffff',
      font: '700 16px "Chakra Petch", sans-serif',
      action: () => useGameStore.getState().toggleMusicShuffle(),
    });

    this.drawButton(128, rowY, 102, 62, '⏮ PREV', {
      bg: '#1c2638',
      border: '#3b4a62',
      font: '800 18px "Chakra Petch", sans-serif',
      action: () => {
        const s = useGameStore.getState();
        s.prevMusicTrack(BUILTIN_RADIO_TRACKS.length + s.customTracks.length);
      },
    });

    this.drawButton(242, rowY, 172, 62, params.playing ? '⏸ PAUSE' : '▶ PLAY', {
      bg: '#f97316',
      border: '#fdba74',
      textColor: '#ffffff',
      font: '800 22px "Chakra Petch", sans-serif',
      action: () => useGameStore.getState().toggleMusicPlay(),
    });

    this.drawButton(426, rowY, 102, 62, 'NEXT ⏭', {
      bg: '#1c2638',
      border: '#3b4a62',
      font: '800 18px "Chakra Petch", sans-serif',
      action: () => {
        const s = useGameStore.getState();
        s.nextMusicTrack(BUILTIN_RADIO_TRACKS.length + s.customTracks.length);
      },
    });

    const repLabel = params.repeat === 'one' ? 'REP 1' : params.repeat === 'all' ? 'REP ALL' : 'REP OFF';
    this.drawButton(540, rowY, 82, 62, repLabel, {
      bg: params.repeat !== 'off' ? '#0f3d56' : '#182130',
      border: params.repeat !== 'off' ? '#38bdf8' : '#334155',
      textColor: '#ffffff',
      font: '700 15px "Chakra Petch", sans-serif',
      action: () => useGameStore.getState().cycleMusicRepeat(),
    });

    // Volume Control Bar Row (y0 + 334)
    const volY = y0 + 332;
    this.drawButton(34, volY, 96, 52, 'VOL −', {
      bg: '#182130',
      border: '#334155',
      font: '800 18px "Chakra Petch", sans-serif',
      action: () => {
        const s = useGameStore.getState();
        s.setMusicVolume(Math.max(0, +(s.musicVolume - 0.1).toFixed(2)));
      },
    });

    // Interactive Volume Slider Track (clickable to set exact volume!)
    const slX = 144;
    const slW = 368;
    drawRoundedRect(ctx, slX, volY + 14, slW, 24, 12);
    ctx.fillStyle = '#182130';
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const activeVol = params.muted ? 0 : params.volume;
    drawRoundedRect(ctx, slX + 2, volY + 16, Math.max(12, (slW - 4) * activeVol), 20, 10);
    ctx.fillStyle = '#f97316';
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(params.muted ? 'MUTED' : `CABIN VOLUME ${Math.round(params.volume * 100)}%`, slX + slW / 2, volY + 26);

    // 4 clickable volume steps across the slider
    for (let s = 0; s < 4; s++) {
      const segW = slW / 4;
      const targetVol = (s + 1) * 0.25;
      this.addHit(slX + s * segW, volY, segW, 52, () => useGameStore.getState().setMusicVolume(targetVol));
    }

    this.drawButton(526, volY, 96, 52, 'VOL +', {
      bg: '#182130',
      border: '#334155',
      font: '800 18px "Chakra Petch", sans-serif',
      action: () => {
        const s = useGameStore.getState();
        s.setMusicVolume(Math.min(1, +(s.musicVolume + 0.1).toFixed(2)));
      },
    });

    // RIGHT CARD: Direct Clickable Kerala FM & MP3 Playlist (x: 656..1008)
    drawRoundedRect(ctx, 656, y0, 352, h, 14);
    ctx.fillStyle = '#111722';
    ctx.fill();
    ctx.strokeStyle = '#243042';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#f97316';
    ctx.font = '800 17px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CABIN PLAYLIST · TAP TO PLAY', 674, y0 + 26);

    const allTracks = [
      ...BUILTIN_RADIO_TRACKS.map((t, idx) => ({
        index: idx,
        title: t.title,
        sub: `${t.station} · ${t.artist}`,
        color: t.artworkHex,
      })),
      ...(params.customTracks ?? []).map((ct, idx) => ({
        index: BUILTIN_RADIO_TRACKS.length + idx,
        title: ct.title,
        sub: `MP3 · ${ct.artist}`,
        color: '#f97316',
      })),
    ];

    const visibleTracks = allTracks.slice(0, 5);
    visibleTracks.forEach((tr, idx) => {
      const ry = y0 + 48 + idx * 69;
      const isCurrent = tr.index === params.trackIndex;
      drawRoundedRect(ctx, 670, ry, 324, 60, 10);
      ctx.fillStyle = isCurrent ? 'rgba(249, 115, 22, 0.22)' : '#172030';
      ctx.fill();
      ctx.strokeStyle = isCurrent ? '#f97316' : '#263244';
      ctx.lineWidth = isCurrent ? 2 : 1.5;
      ctx.stroke();

      // Color bar
      ctx.fillStyle = tr.color;
      ctx.fillRect(678, ry + 12, 6, 36);

      ctx.fillStyle = isCurrent ? '#ffffff' : '#e2e8f0';
      ctx.font = '700 18px "Chakra Petch", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(truncateText(tr.title, 21), 694, ry + 9);

      ctx.fillStyle = isCurrent ? '#fdba74' : '#94a3b8';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText(truncateText(tr.sub, 27), 694, ry + 34);

      if (isCurrent) {
        ctx.fillStyle = '#f97316';
        ctx.font = '800 18px "Chakra Petch", sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(params.playing ? '♫' : '❚❚', 982, ry + 30);
      }

      const targetIndex = tr.index;
      this.addHit(670, ry, 324, 60, () => useGameStore.getState().selectMusicTrack(targetIndex));
    });
  }

  // === HOME LAUNCHER VIEW (ALL VEHICLE FACILITIES AT A GLANCE) ===
  private renderHomeView(params: DashboardScreenParams, y0: number, h: number): void {
    const ctx = this.ctx;
    const cards: Array<{
      title: string;
      sub: string;
      accent: string;
      icon: string;
      action: () => void;
    }> = [
      {
        title: 'MUSIC PLAYER',
        sub: params.playing ? `Playing: ${truncateText(params.track.title, 18)}` : 'Kerala FM & Local MP3',
        accent: '#f97316',
        icon: '♫',
        action: () => useGameStore.getState().setInfotainmentTab('music'),
      },
      {
        title: 'YOUTUBE PLAYER',
        sub: params.youtubeVideoId ? 'Video / Audio Active' : 'Search & Stream Official YT',
        accent: '#ef4444',
        icon: '▶',
        action: () => useGameStore.getState().openInfotainment('youtube'),
      },
      {
        title: 'GPS NAVIGATION',
        sub: 'Live Kerala Roads & Missions',
        accent: '#38bdf8',
        icon: '◎',
        action: () => useGameStore.getState().setInfotainmentTab('nav'),
      },
      {
        title: 'PHONE JOYSTICK',
        sub: params.controllerConnected ? 'Smartphone Connected' : 'Scan QR to Drive with Phone',
        accent: '#10b981',
        icon: '⚯',
        action: () => useGameStore.getState().openInfotainment('bluetooth'),
      },
      {
        title: 'VEHICLE GAUGES',
        sub: `${Math.round(params.fuelPct ?? 100)}% Fuel · ${Math.round(params.healthPct ?? 100)}% Health`,
        accent: '#eab308',
        icon: '⚡',
        action: () => useGameStore.getState().setInfotainmentTab('gauges'),
      },
      {
        title: 'REAR CAMERA',
        sub: 'Wide-Angle Backup Trajectory',
        accent: '#a855f7',
        icon: '◉',
        action: () => useGameStore.getState().toggleRearCamera(),
      },
    ];

    const cols = 3;
    const gap = 16;
    const pad = 20;
    const cardW = (CANVAS_W - pad * 2 - gap * (cols - 1)) / cols;
    const cardH = 148;

    cards.forEach((c, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cx = pad + col * (cardW + gap);
      const cy = y0 + 6 + row * (cardH + gap);

      drawRoundedRect(ctx, cx, cy, cardW, cardH, 14);
      ctx.fillStyle = '#121925';
      ctx.fill();
      ctx.strokeStyle = '#263348';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Accent top bar
      ctx.fillStyle = c.accent;
      ctx.fillRect(cx + 16, cy + 16, 48, 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 28px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.icon, cx + 40, cy + 40);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 22px "Chakra Petch", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(c.title, cx + 80, cy + 20);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 15px "JetBrains Mono", monospace';
      ctx.fillText(truncateText(c.sub, 25), cx + 16, cy + 92);

      this.addHit(cx, cy, cardW, cardH, c.action);
    });

    // Bottom Mini Now-Playing Strip inside Home View
    const barY = y0 + h - 76;
    drawRoundedRect(ctx, 20, barY, CANVAS_W - 40, 68, 12);
    ctx.fillStyle = '#141d2b';
    ctx.fill();
    ctx.strokeStyle = '#2d3b52';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#f97316';
    ctx.font = '800 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(params.playing ? 'NOW PLAYING' : 'CABIN AUDIO STANDBY', 38, barY + 12);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 22px "Chakra Petch", sans-serif';
    ctx.fillText(`${truncateText(params.track.title, 28)} · ${params.track.badge}`, 38, barY + 34);

    this.drawButton(700, barY + 11, 86, 46, '⏮', {
      bg: '#1e293b',
      border: '#334155',
      font: '800 20px sans-serif',
      action: () => {
        const s = useGameStore.getState();
        s.prevMusicTrack(BUILTIN_RADIO_TRACKS.length + s.customTracks.length);
      },
    });
    this.drawButton(798, barY + 11, 102, 46, params.playing ? '⏸' : '▶', {
      bg: '#f97316',
      border: '#fdba74',
      font: '800 22px sans-serif',
      action: () => useGameStore.getState().toggleMusicPlay(),
    });
    this.drawButton(912, barY + 11, 80, 46, '⏭', {
      bg: '#1e293b',
      border: '#334155',
      font: '800 20px sans-serif',
      action: () => {
        const s = useGameStore.getState();
        s.nextMusicTrack(BUILTIN_RADIO_TRACKS.length + s.customTracks.length);
      },
    });
  }

  // === YOUTUBE PLAYER VIEW ===
  private renderYoutubeView(params: DashboardScreenParams, y0: number, h: number): void {
    const ctx = this.ctx;
    drawRoundedRect(ctx, 20, y0, CANVAS_W - 40, h, 14);
    ctx.fillStyle = '#111621';
    ctx.fill();
    ctx.strokeStyle = '#293448';
    ctx.lineWidth = 2;
    ctx.stroke();

    const drivingFast = (params.speedKmh ?? 0) > 6;

    // Red YouTube badge
    drawRoundedRect(ctx, 48, y0 + 28, 96, 68, 16);
    ctx.fillStyle = '#dc2626';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 36px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('▶', 48 + 48, y0 + 62);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('IN-VEHICLE YOUTUBE STREAMING', 164, y0 + 30);

    ctx.fillStyle = drivingFast ? '#fbbf24' : '#34d399';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(
      drivingFast
        ? 'SAFETY MODE: AUDIO-ONLY WHILE DRIVING (PARK FOR VIDEO)'
        : 'PARKED: FULL VIDEO & SEARCH UNLOCKED',
      164,
      y0 + 72
    );

    // Current Video Status Card
    drawRoundedRect(ctx, 48, y0 + 124, CANVAS_W - 96, 134, 12);
    ctx.fillStyle = '#182130';
    ctx.fill();
    ctx.strokeStyle = params.youtubeVideoId ? '#ef4444' : '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText(params.youtubeVideoId ? 'ACTIVE STREAM' : 'NO VIDEO LOADED', 72, y0 + 146);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px "Chakra Petch", sans-serif';
    ctx.fillText(
      params.youtubeVideoId
        ? truncateText(params.youtubeVideoTitle || `Video ID: ${params.youtubeVideoId}`, 44)
        : 'Search official YouTube music, Malayalam hits, or paste a URL',
      72,
      y0 + 184
    );

    // Big Touch Action Buttons
    this.drawButton(48, y0 + 286, 560, 86, '▶ OPEN YOUTUBE VIDEO & SEARCH', {
      bg: '#dc2626',
      border: '#f87171',
      textColor: '#ffffff',
      font: '800 24px "Chakra Petch", sans-serif',
      radius: 12,
      action: () => useGameStore.getState().openInfotainment('youtube'),
    });

    this.drawButton(628, y0 + 286, 348, 86, params.youtubeVideoId ? '■ STOP STREAM' : '♫ BACK TO MUSIC', {
      bg: '#1c2638',
      border: '#3b4a62',
      textColor: '#f8fafc',
      font: '800 22px "Chakra Petch", sans-serif',
      radius: 12,
      action: () => {
        const s = useGameStore.getState();
        if (s.youtubeVideoId) s.setYoutubeVideo(null, '');
        else s.setInfotainmentTab('music');
      },
    });
  }

  // === LIVE GPS NAVIGATION VIEW ===
  private renderNavView(params: DashboardScreenParams, y0: number, h: number): void {
    const ctx = this.ctx;
    const mapX = 18;
    const mapY = y0;
    const mapW = 640;
    const mapH = h;

    // Terrain background
    const terrainGrad = ctx.createRadialGradient(
      mapX + mapW * 0.5,
      mapY + mapH * 0.5,
      30,
      mapX + mapW * 0.5,
      mapY + mapH * 0.5,
      mapW * 0.72
    );
    terrainGrad.addColorStop(0, '#1c2d20');
    terrainGrad.addColorStop(0.65, '#122017');
    terrainGrad.addColorStop(1, '#0b130e');
    drawRoundedRect(ctx, mapX, mapY, mapW, mapH, 12);
    ctx.fillStyle = terrainGrad;
    ctx.fill();

    ctx.save();
    drawRoundedRect(ctx, mapX, mapY, mapW, mapH, 12);
    ctx.clip();

    // Creek + Kerala Roads
    const creekPts: Array<[number, number]> = [];
    for (let x = -210; x <= 210; x += 20) creekPts.push([x, getCreekCenterZ(x)]);
    this.strokeWorldPath(creekPts, mapX, mapY, mapW, mapH, '#1f6f8b', 11);
    this.strokeWorldPath(GRAVEL_TRAIL_WEST, mapX, mapY, mapW, mapH, '#925335', 5, true);
    this.strokeWorldPath(GRAVEL_TRAIL_EAST, mapX, mapY, mapW, mapH, '#925335', 5, true);
    this.strokeWorldPath(PLANTATION_MUD_ROAD_PATH, mapX, mapY, mapW, mapH, '#78350f', 6, true);
    this.strokeWorldPath(ASPHALT_ROAD_PATH, mapX, mapY, mapW, mapH, '#94a3b8', 6);
    this.strokeWorldPath(VILLAGE_MARKET_ROAD_PATH, mapX, mapY, mapW, mapH, '#94a3b8', 5);
    this.strokeWorldPath(SH17_STATE_HIGHWAY_PATH, mapX, mapY, mapW, mapH, '#cbd5e1', 7);
    this.strokeWorldPath(NH66_HIGHWAY_PATH, mapX, mapY, mapW, mapH, '#e2e8f0', 10);

    for (const plaza of TOLL_PLAZAS) {
      const [px, py] = this.worldToMap(plaza.x, plaza.z, mapX, mapY, mapW, mapH);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px - 6, py - 6, 12, 12);
    }
    for (const sig of TRAFFIC_SIGNALS) {
      const [sx, sy] = this.worldToMap(sig.x, sig.z, mapX, mapY, mapW, mapH);
      ctx.beginPath();
      ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();
    }
    const [atmX, atmY] = this.worldToMap(ATM_LOCATION.x, ATM_LOCATION.z, mapX, mapY, mapW, mapH);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(atmX - 5, atmY - 5, 10, 10);

    const vx = params.vehiclePos?.[0] ?? 0;
    const vz = params.vehiclePos?.[2] ?? 18;
    const [vehMx, vehMy] = this.worldToMap(vx, vz, mapX, mapY, mapW, mapH);

    const activeMission = useGameStore.getState().career.activeMission;
    const missionDef = activeMission ? getMissionById(activeMission.missionId) : null;
    const targetLm = params.navigationTargetId
      ? MUD01_LANDMARKS.find((l) => l.id === params.navigationTargetId) ?? null
      : MUD01_LANDMARKS[2] ?? null;

    let goalName = 'MUD-01 Village Valley';
    let distM = 0;

    if (missionDef && activeMission) {
      this.strokeWorldPath(missionDef.routeWaypoints, mapX, mapY, mapW, mapH, '#f59e0b', 5);
      const goal = activeMission.cargoLoaded ? missionDef.delivery : missionDef.pickup;
      goalName = goal.name;
      distM = Math.hypot(goal.x - vx, goal.z - vz);
      const [gx, gy] = this.worldToMap(goal.x, goal.z, mapX, mapY, mapW, mapH);
      ctx.beginPath();
      ctx.arc(gx, gy, 10, 0, Math.PI * 2);
      ctx.fillStyle = activeMission.cargoLoaded ? '#22c55e' : '#f59e0b';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    } else if (targetLm) {
      goalName = targetLm.name;
      distM = Math.hypot(targetLm.x - vx, targetLm.z - vz);
      const [tx, ty] = this.worldToMap(targetLm.x, targetLm.z, mapX, mapY, mapW, mapH);
      ctx.beginPath();
      ctx.moveTo(vehMx, vehMy);
      ctx.lineTo(tx, ty);
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tx, ty, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // Player heading arrow
    ctx.save();
    ctx.translate(vehMx, vehMy);
    ctx.rotate(((params.headingDeg ?? 0) * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, -16);
    ctx.lineTo(11, 13);
    ctx.lineTo(0, 7);
    ctx.lineTo(-11, 13);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#090b0f';
    ctx.stroke();
    ctx.restore();
    ctx.restore();

    drawRoundedRect(ctx, mapX, mapY, mapW, mapH, 12);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Right Navigation Info Card
    const sideX = 674;
    const sideW = 332;
    drawRoundedRect(ctx, sideX, y0, sideW, h, 12);
    ctx.fillStyle = '#111722';
    ctx.fill();
    ctx.strokeStyle = '#243042';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('ACTIVE DESTINATION', sideX + 18, y0 + 22);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px "Chakra Petch", sans-serif';
    ctx.fillText(truncateText(goalName, 19), sideX + 18, y0 + 50);

    ctx.fillStyle = '#f97316';
    ctx.font = '800 36px "JetBrains Mono", monospace';
    ctx.fillText(distM >= 1000 ? `${(distM / 1000).toFixed(1)} KM` : `${Math.round(distM)} M`, sideX + 18, y0 + 96);

    const keralaGeo = useGameStore.getState().keralaGeoTelemetry;
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 17px "Chakra Petch", sans-serif';
    ctx.fillText(`District: ${keralaGeo.districtName}`, sideX + 18, y0 + 154);
    ctx.fillText(`Road: ${truncateText(keralaGeo.roadLabel, 24)}`, sideX + 18, y0 + 184);
    ctx.fillText(`Heading: ${Math.round(((params.headingDeg ?? 0) % 360 + 360) % 360)}°`, sideX + 18, y0 + 214);

    this.drawButton(sideX + 18, y0 + 258, sideW - 36, 62, '🗺 KERALA 14-DISTRICT MAP', {
      bg: '#f97316',
      border: '#fdba74',
      font: '800 18px "Chakra Petch", sans-serif',
      action: () => useGameStore.getState().openPanel('kerala_map'),
    });

    this.drawButton(sideX + 18, y0 + 332, sideW - 36, 56, '⛶ FULL GPS NAVIGATION', {
      bg: '#1c2638',
      border: '#3b4a62',
      font: '700 17px "Chakra Petch", sans-serif',
      action: () => useGameStore.getState().openInfotainment('nav'),
    });
  }

  // === BLUETOOTH & SMARTPHONE JOYSTICK VIEW ===
  private renderBluetoothView(params: DashboardScreenParams, y0: number, h: number): void {
    const ctx = this.ctx;
    drawRoundedRect(ctx, 20, y0, CANVAS_W - 40, h, 14);
    ctx.fillStyle = '#111722';
    ctx.fill();
    ctx.strokeStyle = '#243042';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('SMARTPHONE WIRELESS CONTROLLER & BLUETOOTH', 48, y0 + 26);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 32px "Chakra Petch", sans-serif';
    ctx.fillText(
      params.controllerConnected
        ? `CONNECTED: ${truncateText(params.controllerDeviceName || 'Smartphone Pad', 24)}`
        : 'DRIVE WITH YOUR SMARTPHONE JOYSTICK',
      48,
      y0 + 58
    );

    // Pairing Code Box
    drawRoundedRect(ctx, 48, y0 + 124, 440, 146, 12);
    ctx.fillStyle = '#172030';
    ctx.fill();
    ctx.strokeStyle = params.controllerConnected ? '#10b981' : '#f97316';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText('LIVE PAIRING ROOM CODE', 72, y0 + 144);

    ctx.fillStyle = params.controllerConnected ? '#34d399' : '#fb923c';
    ctx.font = '800 54px "JetBrains Mono", monospace';
    ctx.fillText(params.controllerRoomCode || 'READY', 72, y0 + 178);

    // Status Info Card
    drawRoundedRect(ctx, 512, y0 + 124, 464, 146, 12);
    ctx.fillStyle = '#172030';
    ctx.fill();
    ctx.strokeStyle = '#2d3b52';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 20px "Chakra Petch", sans-serif';
    ctx.fillText('• Steering Wheel & Tilt Mode', 538, y0 + 148);
    ctx.fillText('• Accelerator, Brake & Reverse Pedals', 538, y0 + 184);
    ctx.fillText('• Horn, Headlights, Gear & Camera', 538, y0 + 220);

    this.drawButton(48, y0 + 296, 560, 82, '📱 SHOW QR CODE TO PAIR SMARTPHONE', {
      bg: '#f97316',
      border: '#fdba74',
      font: '800 23px "Chakra Petch", sans-serif',
      radius: 12,
      action: () => useGameStore.getState().openInfotainment('bluetooth'),
    });

    this.drawButton(628, y0 + 296, 348, 82, '♫ CABIN MUSIC PLAYER', {
      bg: '#1c2638',
      border: '#3b4a62',
      font: '800 21px "Chakra Petch", sans-serif',
      radius: 12,
      action: () => useGameStore.getState().setInfotainmentTab('music'),
    });
  }

  // === LIVE VEHICLE GAUGES & DRIVETRAIN SWITCH VIEW ===
  private renderGaugesView(params: DashboardScreenParams, y0: number, h: number): void {
    const ctx = this.ctx;
    const speed = Math.round(params.speedKmh ?? 0);
    const rpm = Math.round(params.rpm ?? 820);
    const maxRpm = Math.max(3000, params.maxRpm ?? 5000);
    const gear = params.gear ?? 1;
    const gearStr = gear === -1 ? 'R' : gear === 0 ? 'N' : String(gear);
    const fuelPct = Math.round(params.fuelPct ?? 100);
    const healthPct = Math.round(params.healthPct ?? 100);
    const tempC = Math.round(params.coolantTempC ?? 84);

    // Top 3 Metric Tiles
    const metrics = [
      { label: 'SPEED', val: `${speed}`, unit: 'KM/H', color: '#f8fafc' },
      { label: 'ENGINE RPM', val: `${rpm}`, unit: `/ ${maxRpm}`, color: rpm > maxRpm * 0.85 ? '#ef4444' : '#f97316' },
      { label: 'ACTIVE GEAR', val: gearStr, unit: params.drivetrain ?? '4H', color: '#38bdf8' },
    ];
    metrics.forEach((m, i) => {
      const mx = 20 + i * 334;
      drawRoundedRect(ctx, mx, y0, 316, 152, 12);
      ctx.fillStyle = '#111722';
      ctx.fill();
      ctx.strokeStyle = '#263348';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(m.label, mx + 22, y0 + 18);

      ctx.fillStyle = m.color;
      ctx.font = '800 56px "JetBrains Mono", monospace';
      ctx.fillText(m.val, mx + 22, y0 + 50);

      ctx.fillStyle = '#64748b';
      ctx.font = '700 18px "Chakra Petch", sans-serif';
      ctx.fillText(m.unit, mx + 22, y0 + 118);
    });

    // Bottom Left: Health, Fuel, Temp bars
    drawRoundedRect(ctx, 20, y0 + 170, 560, h - 170, 12);
    ctx.fillStyle = '#111722';
    ctx.fill();
    ctx.strokeStyle = '#263348';
    ctx.lineWidth = 2;
    ctx.stroke();

    const bars = [
      { label: `FUEL LEVEL`, pct: fuelPct, txt: `${fuelPct}%`, color: fuelPct < 20 ? '#ef4444' : '#10b981' },
      { label: `VEHICLE HEALTH`, pct: healthPct, txt: `${healthPct}%`, color: healthPct < 35 ? '#ef4444' : '#38bdf8' },
      { label: `COOLANT TEMP`, pct: Math.min(100, (tempC / 130) * 100), txt: `${tempC}°C`, color: tempC > 108 ? '#ef4444' : '#f97316' },
    ];
    bars.forEach((b, idx) => {
      const by = y0 + 194 + idx * 68;
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 17px "Chakra Petch", sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(b.label, 42, by);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.fillText(b.txt, 558, by);

      drawRoundedRect(ctx, 42, by + 28, 516, 16, 8);
      ctx.fillStyle = '#1e293b';
      ctx.fill();
      drawRoundedRect(ctx, 42, by + 28, Math.max(12, 516 * (b.pct / 100)), 16, 8);
      ctx.fillStyle = b.color;
      ctx.fill();
    });

    // Bottom Right: Interactive 4WD Selector & Quick Rear Cam
    drawRoundedRect(ctx, 598, y0 + 170, 406, h - 170, 12);
    ctx.fillStyle = '#111722';
    ctx.fill();
    ctx.strokeStyle = '#263348';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('DRIVETRAIN SELECTOR', 620, y0 + 190);

    (['2WD', '4H', '4L'] as const).forEach((mode, idx) => {
      const active = params.drivetrain === mode;
      this.drawButton(620 + idx * 124, y0 + 228, 114, 62, mode, {
        bg: active ? '#f97316' : '#182130',
        border: active ? '#fdba74' : '#334155',
        font: '800 22px "Chakra Petch", sans-serif',
        action: () => useGameStore.getState().setDrivetrain(mode),
      });
    });

    this.drawButton(620, y0 + 312, 362, 68, '◉ ENGAGE REAR BACKUP CAMERA', {
      bg: '#1c2638',
      border: '#3b4a62',
      font: '800 20px "Chakra Petch", sans-serif',
      action: () => useGameStore.getState().toggleRearCamera(),
    });
  }

  dispose(): void {
    this.texture.dispose();
  }
}

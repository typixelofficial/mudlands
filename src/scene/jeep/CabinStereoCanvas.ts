import * as THREE from 'three';
import type { ActiveTrackMeta } from '../../audio/musicPlayer';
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
import { useGameStore } from '../../store/useGameStore';
import { getMissionById } from '../../world/missions';

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Live 3D Center-Dashboard Infotainment GPS Navigation & Cabin Stereo Screen (512x288).
 * Left 68%: Live top-down terrain GPS map with winding roads, creek, active route & vehicle heading.
 * Right 32%: Live Radio/Audio head unit, spectrum bars, 4WD status & speed readout.
 */
export class CabinStereoCanvas {
  public readonly canvas: HTMLCanvasElement;
  public readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512;
    this.canvas.height = 288;
    this.ctx = this.canvas.getContext('2d')!;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 6;
  }

  private worldToMap(
    x: number,
    z: number,
    mapX: number,
    mapY: number,
    mapW: number,
    mapH: number
  ): [number, number] {
    const pad = 12;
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
    if (dashed) ctx.setLineDash([6, 4]);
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

  update(params: {
    playing: boolean;
    track: ActiveTrackMeta;
    volume: number;
    muted: boolean;
    elapsedSec: number;
    spectrum: Float32Array;
    powerOn: boolean;
    vehiclePos?: [number, number, number];
    headingDeg?: number;
    speedKmh?: number;
    drivetrain?: string;
    navigationTargetId?: string | null;
  }): void {
    const ctx = this.ctx;
    const w = this.canvas.width;
    const h = this.canvas.height;

    ctx.fillStyle = '#070c12';
    ctx.fillRect(0, 0, w, h);

    if (!params.powerOn) {
      ctx.fillStyle = '#1e293b';
      ctx.font = '700 24px "Chakra Petch", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('MUDLANDS NAV · STANDBY', w / 2, h / 2);
      this.texture.needsUpdate = true;
      return;
    }

    // === LEFT 68%: LIVE SATELLITE GPS NAVIGATION MAP ===
    const mapX = 8;
    const mapY = 8;
    const mapW = 334;
    const mapH = h - 16;

    // Lush dark Kerala forest terrain background
    const terrainGrad = ctx.createRadialGradient(
      mapX + mapW * 0.5,
      mapY + mapH * 0.5,
      20,
      mapX + mapW * 0.5,
      mapY + mapH * 0.5,
      mapW * 0.72
    );
    terrainGrad.addColorStop(0, '#1c2b1e');
    terrainGrad.addColorStop(0.65, '#132017');
    terrainGrad.addColorStop(1, '#0b130e');
    ctx.fillStyle = terrainGrad;
    ctx.fillRect(mapX, mapY, mapW, mapH);

    // Subtle topographic contour rings
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.08)';
    ctx.lineWidth = 1;
    for (let r = 34; r < 180; r += 34) {
      ctx.beginPath();
      ctx.ellipse(mapX + mapW * 0.52, mapY + mapH * 0.48, r * 1.15, r * 0.85, 0.25, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Creek river line
    const creekPts: Array<[number, number]> = [];
    for (let x = -210; x <= 210; x += 20) {
      creekPts.push([x, getCreekCenterZ(x)]);
    }
    this.strokeWorldPath(creekPts, mapX, mapY, mapW, mapH, '#1f6f8b', 7);
    this.strokeWorldPath(GRAVEL_TRAIL_WEST, mapX, mapY, mapW, mapH, '#925335', 3.5, true);
    this.strokeWorldPath(GRAVEL_TRAIL_EAST, mapX, mapY, mapW, mapH, '#925335', 3.5, true);
    this.strokeWorldPath(PLANTATION_MUD_ROAD_PATH, mapX, mapY, mapW, mapH, '#78350f', 4.5, true);
    this.strokeWorldPath(ASPHALT_ROAD_PATH, mapX, mapY, mapW, mapH, '#94a3b8', 4.5);
    this.strokeWorldPath(VILLAGE_MARKET_ROAD_PATH, mapX, mapY, mapW, mapH, '#94a3b8', 4);
    this.strokeWorldPath(SH17_STATE_HIGHWAY_PATH, mapX, mapY, mapW, mapH, '#cbd5e1', 5.5);
    this.strokeWorldPath(NH66_HIGHWAY_PATH, mapX, mapY, mapW, mapH, '#e2e8f0', 7.5);

    // Draw Toll Plazas (Amber Squares) & Traffic Signals (Small Red/Green Dots) & ATM (Blue Dot)
    for (const plaza of TOLL_PLAZAS) {
      const [px, py] = this.worldToMap(plaza.x, plaza.z, mapX, mapY, mapW, mapH);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(px - 4, py - 4, 8, 8);
    }
    for (const sig of TRAFFIC_SIGNALS) {
      const [sx, sy] = this.worldToMap(sig.x, sig.z, mapX, mapY, mapW, mapH);
      ctx.beginPath();
      ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();
    }
    const [atmX, atmY] = this.worldToMap(ATM_LOCATION.x, ATM_LOCATION.z, mapX, mapY, mapW, mapH);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(atmX - 3.5, atmY - 3.5, 7, 7);

    const vx = params.vehiclePos?.[0] ?? 0;
    const vz = params.vehiclePos?.[2] ?? 18;
    const [vehMx, vehMy] = this.worldToMap(vx, vz, mapX, mapY, mapW, mapH);

    // Active Mission route or Landmark navigation target
    const activeMission = useGameStore.getState().career.activeMission;
    const missionDef = activeMission ? getMissionById(activeMission.missionId) : null;
    const targetLm = params.navigationTargetId
      ? MUD01_LANDMARKS.find((l) => l.id === params.navigationTargetId) ?? null
      : MUD01_LANDMARKS[2] ?? null;

    if (missionDef && activeMission) {
      this.strokeWorldPath(missionDef.routeWaypoints, mapX, mapY, mapW, mapH, '#f59e0b', 3.2);
      const goal = activeMission.cargoLoaded ? missionDef.delivery : missionDef.pickup;
      const [gx, gy] = this.worldToMap(goal.x, goal.z, mapX, mapY, mapW, mapH);
      ctx.beginPath();
      ctx.arc(gx, gy, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = activeMission.cargoLoaded ? '#22c55e' : '#f59e0b';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    } else if (targetLm) {
      const [tx, ty] = this.worldToMap(targetLm.x, targetLm.z, mapX, mapY, mapW, mapH);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(vehMx, vehMy);
      ctx.lineTo(tx, ty);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tx, ty, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ef4444';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    // Vehicle heading arrow
    ctx.save();
    ctx.translate(vehMx, vehMy);
    ctx.rotate(((params.headingDeg ?? 0) * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#090b0f';
    ctx.stroke();
    ctx.restore();

    // Map top overlay bar
    ctx.fillStyle = 'rgba(7, 11, 16, 0.78)';
    ctx.fillRect(mapX + 6, mapY + 6, mapW - 12, 26);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 13px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(targetLm ? `GPS · ${targetLm.name.toUpperCase()}` : 'GPS · MUD-01 VALLEY', mapX + 14, mapY + 19);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(mapX, mapY, mapW, mapH);

    // === RIGHT 32%: LIVE MEDIA / RADIO + SPEED / 4WD PANEL ===
    const sideX = 350;
    const sideW = w - sideX - 8;

    ctx.fillStyle = '#0c1118';
    ctx.fillRect(sideX, 8, sideW, h - 16);
    ctx.strokeStyle = '#2a3444';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sideX, 8, sideW, h - 16);

    // Top status pill: Red/Amber speed limit or station badge
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(sideX + 10, 18, sideW - 20, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(params.speedKmh ?? 0)} KM/H`, sideX + sideW * 0.5, 34);

    // Drivetrain & Clock
    ctx.fillStyle = '#f97316';
    ctx.font = '700 15px "Chakra Petch", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(params.drivetrain ?? '4H', sideX + 12, 72);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(formatClock(params.elapsedSec), sideX + sideW - 12, 72);

    // Divider
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(sideX + 10, 90, sideW - 20, 1.5);

    // Radio source badge + track title
    ctx.fillStyle = params.playing ? '#38bdf8' : '#64748b';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(params.playing ? `▶ ${params.track.badge}` : '❚❚ RADIO', sideX + 12, 110);

    ctx.fillStyle = '#f1f5f9';
    ctx.font = '700 14px "Chakra Petch", sans-serif';
    const shortTitle =
      params.track.title.length > 14 ? `${params.track.title.slice(0, 13)}…` : params.track.title;
    ctx.fillText(shortTitle, sideX + 12, 134);

    // Compact live audio spectrum equalizer
    const eqX = sideX + 12;
    const eqY = 232;
    const bars = Math.min(8, params.spectrum.length);
    const barW = 12;
    const gap = 4;
    for (let i = 0; i < bars; i++) {
      const val = params.playing ? Math.max(0.1, Math.min(1, params.spectrum[i] * 1.4)) : 0.08;
      const bh = val * 62;
      ctx.fillStyle = val > 0.7 ? '#f97316' : '#38bdf8';
      ctx.fillRect(eqX + i * (barW + gap), eqY - bh, barW, bh);
    }

    // Volume footer
    const volPct = params.muted ? 0 : Math.round(params.volume * 100);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(params.muted ? 'AUDIO MUTE' : `VOL ${volPct}%`, sideX + sideW * 0.5, 258);

    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}

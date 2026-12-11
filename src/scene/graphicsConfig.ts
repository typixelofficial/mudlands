import type { GraphicsQuality } from '../types/game';

export interface GraphicsPresetConfig {
  id: GraphicsQuality;
  label: string;
  shortLabel: string;
  targetNote: string;
  dprRange: [number, number];
  antialias: boolean;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  shadowRadius: number;
  shadowBounds: number;
  rainParticleCount: number;
  splashParticleCount: number;
  tireTrackMaxStamps: number;
  mistLayersEnabled: boolean;
  mistLayerCount: number;
  mirrorEnabled: boolean;
  mirrorUpdateEveryNFrames: number;
  anisotropy: number;
  envMapIntensityScale: number;
  npcAnimateMaxDistM: number;
  streamerRadius: number;
  streamerPropBudget: number;
  contactShadowEnabled: boolean;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPresetConfig> = {
  very_low: {
    id: 'very_low',
    label: 'Very Low',
    shortLabel: 'V.Low',
    targetNote: 'Entry Android & low-power GPUs',
    dprRange: [0.7, 0.85],
    antialias: false,
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowRadius: 1,
    shadowBounds: 48,
    rainParticleCount: 180,
    splashParticleCount: 40,
    tireTrackMaxStamps: 140,
    mistLayersEnabled: true,
    mistLayerCount: 2,
    mirrorEnabled: false,
    mirrorUpdateEveryNFrames: 6,
    anisotropy: 1,
    envMapIntensityScale: 0.65,
    npcAnimateMaxDistM: 48,
    streamerRadius: 1,
    streamerPropBudget: 12,
    contactShadowEnabled: true,
  },
  low: {
    id: 'low',
    label: 'Low',
    shortLabel: 'Low',
    targetNote: 'Mobile / Integrated GPU smooth',
    dprRange: [0.85, 1.0],
    antialias: false,
    shadowsEnabled: true,
    shadowMapSize: 512,
    shadowRadius: 1.5,
    shadowBounds: 62,
    rainParticleCount: 360,
    splashParticleCount: 72,
    tireTrackMaxStamps: 240,
    mistLayersEnabled: true,
    mistLayerCount: 3,
    mirrorEnabled: false,
    mirrorUpdateEveryNFrames: 4,
    anisotropy: 2,
    envMapIntensityScale: 0.8,
    npcAnimateMaxDistM: 72,
    streamerRadius: 1,
    streamerPropBudget: 18,
    contactShadowEnabled: true,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    shortLabel: 'Med',
    targetNote: 'Balanced Browser & Modern Android',
    dprRange: [1.0, 1.35],
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowRadius: 2.2,
    shadowBounds: 84,
    rainParticleCount: 720,
    splashParticleCount: 128,
    tireTrackMaxStamps: 380,
    mistLayersEnabled: true,
    mistLayerCount: 5,
    mirrorEnabled: true,
    mirrorUpdateEveryNFrames: 3,
    anisotropy: 4,
    envMapIntensityScale: 0.95,
    npcAnimateMaxDistM: 115,
    streamerRadius: 2,
    streamerPropBudget: 32,
    contactShadowEnabled: true,
  },
  high: {
    id: 'high',
    label: 'High',
    shortLabel: 'High',
    targetNote: 'Desktop Browser & Mid-Range PC',
    dprRange: [1.0, 1.75],
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowRadius: 3.0,
    shadowBounds: 105,
    rainParticleCount: 1150,
    splashParticleCount: 184,
    tireTrackMaxStamps: 520,
    mistLayersEnabled: true,
    mistLayerCount: 7,
    mirrorEnabled: true,
    mirrorUpdateEveryNFrames: 2,
    anisotropy: 8,
    envMapIntensityScale: 1.08,
    npcAnimateMaxDistM: 165,
    streamerRadius: 2,
    streamerPropBudget: 46,
    contactShadowEnabled: true,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra',
    shortLabel: 'Ultra',
    targetNote: 'Windows Dedicated GPU Showcase',
    dprRange: [1.25, 2.0],
    antialias: true,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowRadius: 3.6,
    shadowBounds: 126,
    rainParticleCount: 1550,
    splashParticleCount: 240,
    tireTrackMaxStamps: 680,
    mistLayersEnabled: true,
    mistLayerCount: 9,
    mirrorEnabled: true,
    mirrorUpdateEveryNFrames: 2,
    anisotropy: 16,
    envMapIntensityScale: 1.2,
    npcAnimateMaxDistM: 220,
    streamerRadius: 2,
    streamerPropBudget: 62,
    contactShadowEnabled: true,
  },
};

export const ALL_GRAPHICS_QUALITIES: GraphicsQuality[] = [
  'very_low',
  'low',
  'medium',
  'high',
  'ultra',
];

export function getGraphicsPreset(quality: GraphicsQuality): GraphicsPresetConfig {
  return GRAPHICS_PRESETS[quality] ?? GRAPHICS_PRESETS.high;
}

/**
 * Hardware-aware platform preset recommendation for Android, Browser, and Windows.
 */
export function detectRecommendedGraphicsQuality(): {
  quality: GraphicsQuality;
  platformLabel: string;
} {
  if (typeof navigator === 'undefined') {
    return { quality: 'high', platformLabel: 'Desktop' };
  }
  const ua = navigator.userAgent || '';
  const isAndroid = /Android/i.test(ua);
  const isMobile = isAndroid || /iPhone|iPad|iPod|Mobile/i.test(ua);
  const isWindows = /Windows/i.test(ua);
  const cores = navigator.hardwareConcurrency || 4;
  const memGb = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;

  if (isAndroid) {
    if (memGb <= 3 || cores <= 4) {
      return { quality: 'very_low', platformLabel: 'Android (Entry)' };
    }
    if (memGb <= 6) {
      return { quality: 'low', platformLabel: 'Android' };
    }
    return { quality: 'medium', platformLabel: 'Android (High-Spec)' };
  }

  if (isMobile) {
    return { quality: 'low', platformLabel: 'Mobile Web' };
  }

  if (isWindows && cores >= 8 && memGb >= 8) {
    return { quality: 'ultra', platformLabel: 'Windows Desktop' };
  }

  return {
    quality: cores >= 6 ? 'high' : 'medium',
    platformLabel: isWindows ? 'Windows Browser' : 'Desktop Browser',
  };
}

export interface LivePerformanceSnapshot {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  jsHeapUsedMb: number | null;
  dynamicDprScale: number;
}

class LivePerformanceMonitor {
  private accumTime = 0;
  private accumFrames = 0;
  private snapshot: LivePerformanceSnapshot = {
    fps: 0,
    frameTimeMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    jsHeapUsedMb: null,
    dynamicDprScale: 1,
  };

  public recordFrame(
    dt: number,
    info?: {
      render: { calls: number; triangles: number };
      memory: { geometries: number; textures: number };
    }
  ): void {
    this.accumTime += dt;
    this.accumFrames += 1;

    if (this.accumTime >= 0.5) {
      const fps = this.accumFrames / this.accumTime;
      const frameTimeMs = (this.accumTime / this.accumFrames) * 1000;
      const perfMem = (
        typeof performance !== 'undefined'
          ? (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
          : undefined
      );

      this.snapshot = {
        fps: Math.round(fps * 10) / 10,
        frameTimeMs: Math.round(frameTimeMs * 10) / 10,
        drawCalls: info?.render.calls ?? this.snapshot.drawCalls,
        triangles: info?.render.triangles ?? this.snapshot.triangles,
        geometries: info?.memory.geometries ?? this.snapshot.geometries,
        textures: info?.memory.textures ?? this.snapshot.textures,
        jsHeapUsedMb: perfMem ? Math.round((perfMem.usedJSHeapSize / (1024 * 1024)) * 10) / 10 : null,
        dynamicDprScale: this.snapshot.dynamicDprScale,
      };
      this.accumTime = 0;
      this.accumFrames = 0;
    }
  }

  public setDynamicDprScale(scale: number): void {
    this.snapshot.dynamicDprScale = scale;
  }

  public getSnapshot(): LivePerformanceSnapshot {
    return this.snapshot;
  }
}

export const perfMonitor = new LivePerformanceMonitor();

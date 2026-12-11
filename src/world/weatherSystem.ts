import * as THREE from 'three';
import type { GraphicsQuality, WeatherType } from '../types/game';

export interface WeatherProfile {
  id: WeatherType;
  label: string;
  shortLabel: string;
  description: string;
  rainIntensity: number; // 0..1
  targetWetness: number; // 0..1
  fogDensity: number; // FogExp2 density
  cloudCover: number; // 0..1
  sunAttenuation: number; // 0.18..1.0
  ambientMultiplier: number; // 0.4..1.1
  windStrength: number; // 0..1
  lightningChancePerSec: number; // flashes/sec average
  mistLayerOpacity: number; // 0..1 Western Ghats mist sheets
  puddleFill: number; // 0..1 road puddle depth & reflectivity
  skyZenithTint: string;
  skyHorizonTint: string;
  fogTint: string;
}

export const WEATHER_PROFILES: Record<WeatherType, WeatherProfile> = {
  clear: {
    id: 'clear',
    label: 'Clear Sunny',
    shortLabel: 'Clear',
    description: 'Bright golden Kerala sunlight with crisp visibility and dry roads.',
    rainIntensity: 0,
    targetWetness: 0,
    fogDensity: 0.0022,
    cloudCover: 0.16,
    sunAttenuation: 1.0,
    ambientMultiplier: 1.0,
    windStrength: 0.14,
    lightningChancePerSec: 0,
    mistLayerOpacity: 0.08,
    puddleFill: 0.06,
    skyZenithTint: '#2563a8',
    skyHorizonTint: '#c8dfee',
    fogTint: '#c6d9e5',
  },
  cloudy: {
    id: 'cloudy',
    label: 'Overcast Cloudy',
    shortLabel: 'Cloudy',
    description: 'Thick coastal monsoon clouds with diffused light and mild breeze.',
    rainIntensity: 0,
    targetWetness: 0.14,
    fogDensity: 0.0042,
    cloudCover: 0.72,
    sunAttenuation: 0.62,
    ambientMultiplier: 0.92,
    windStrength: 0.34,
    lightningChancePerSec: 0,
    mistLayerOpacity: 0.24,
    puddleFill: 0.18,
    skyZenithTint: '#485b6e',
    skyHorizonTint: '#9aaab8',
    fogTint: '#9ba9b4',
  },
  light_rain: {
    id: 'light_rain',
    label: 'Light Rain',
    shortLabel: 'Light Rain',
    description: 'Steady Kerala drizzle dampening asphalt and loosening red laterite soil.',
    rainIntensity: 0.42,
    targetWetness: 0.64,
    fogDensity: 0.0068,
    cloudCover: 0.84,
    sunAttenuation: 0.48,
    ambientMultiplier: 0.84,
    windStrength: 0.48,
    lightningChancePerSec: 0,
    mistLayerOpacity: 0.48,
    puddleFill: 0.58,
    skyZenithTint: '#364a5b',
    skyHorizonTint: '#7a8e9e',
    fogTint: '#7b8e9c',
  },
  heavy_rain: {
    id: 'heavy_rain',
    label: 'Heavy Monsoon',
    shortLabel: 'Monsoon',
    description: 'Intense Western Ghats downpour with slick mud ruts, puddles, and mist.',
    rainIntensity: 0.86,
    targetWetness: 0.96,
    fogDensity: 0.0108,
    cloudCover: 0.95,
    sunAttenuation: 0.32,
    ambientMultiplier: 0.74,
    windStrength: 0.76,
    lightningChancePerSec: 0.015,
    mistLayerOpacity: 0.78,
    puddleFill: 0.92,
    skyZenithTint: '#253545',
    skyHorizonTint: '#596e80',
    fogTint: '#5e7384',
  },
  thunderstorm: {
    id: 'thunderstorm',
    label: 'Thunderstorm',
    shortLabel: 'Storm',
    description: 'Severe monsoon squall with lightning flashes, rolling thunder, and deep slick mud.',
    rainIntensity: 1.0,
    targetWetness: 1.0,
    fogDensity: 0.0135,
    cloudCover: 1.0,
    sunAttenuation: 0.2,
    ambientMultiplier: 0.62,
    windStrength: 1.0,
    lightningChancePerSec: 0.14,
    mistLayerOpacity: 0.86,
    puddleFill: 1.0,
    skyZenithTint: '#16212e',
    skyHorizonTint: '#3d4f62',
    fogTint: '#435568',
  },
  morning_fog: {
    id: 'morning_fog',
    label: 'Morning Fog',
    shortLabel: 'Fog',
    description: 'Warm low-lying Kerala valley fog diffusing golden dawn sunlight.',
    rainIntensity: 0,
    targetWetness: 0.28,
    fogDensity: 0.0155,
    cloudCover: 0.38,
    sunAttenuation: 0.72,
    ambientMultiplier: 0.96,
    windStrength: 0.12,
    lightningChancePerSec: 0,
    mistLayerOpacity: 0.66,
    puddleFill: 0.22,
    skyZenithTint: '#6b859a',
    skyHorizonTint: '#d8d5c8',
    fogTint: '#d0d2ca',
  },
  mountain_mist: {
    id: 'mountain_mist',
    label: 'Mountain Mist',
    shortLabel: 'Mist',
    description: 'Dense cool slate-blue Western Ghats hill mist rolling through the canopy.',
    rainIntensity: 0.12,
    targetWetness: 0.45,
    fogDensity: 0.0195,
    cloudCover: 0.78,
    sunAttenuation: 0.44,
    ambientMultiplier: 0.86,
    windStrength: 0.38,
    lightningChancePerSec: 0,
    mistLayerOpacity: 0.96,
    puddleFill: 0.44,
    skyZenithTint: '#3a5166',
    skyHorizonTint: '#8da6b8',
    fogTint: '#89a2b4',
  },
};

export const ALL_WEATHER_TYPES: WeatherType[] = [
  'clear',
  'cloudy',
  'light_rain',
  'heavy_rain',
  'thunderstorm',
  'morning_fog',
  'mountain_mist',
];

/**
 * Backward-compatible normalizer so legacy Phase 1–17 saves & multiplayer rooms
 * using 'rain' or 'mist' continue working seamlessly without migration loss.
 */
export function normalizeWeatherType(raw: unknown): WeatherType {
  if (raw === 'rain') return 'heavy_rain';
  if (raw === 'mist') return 'mountain_mist';
  if (typeof raw === 'string' && raw in WEATHER_PROFILES) {
    return raw as WeatherType;
  }
  return 'clear';
}

export function normalizeGraphicsQuality(raw: unknown): GraphicsQuality {
  if (
    raw === 'very_low' ||
    raw === 'low' ||
    raw === 'medium' ||
    raw === 'high' ||
    raw === 'ultra'
  ) {
    return raw;
  }
  return 'high';
}

export function isRainyWeather(weather: WeatherType): boolean {
  return weather === 'light_rain' || weather === 'heavy_rain' || weather === 'thunderstorm';
}

export function isFoggyWeather(weather: WeatherType): boolean {
  return weather === 'morning_fog' || weather === 'mountain_mist';
}

export function getWeatherLabel(weather: WeatherType): string {
  return WEATHER_PROFILES[normalizeWeatherType(weather)].label;
}

const AUTO_WEATHER_SEQUENCE: WeatherType[] = [
  'morning_fog',
  'clear',
  'cloudy',
  'light_rain',
  'heavy_rain',
  'thunderstorm',
  'light_rain',
  'mountain_mist',
  'clear',
];

export interface WeatherRuntimeSnapshot {
  targetWeather: WeatherType;
  rainIntensity: number;
  wetness: number;
  fogDensity: number;
  cloudCover: number;
  sunAttenuation: number;
  ambientMultiplier: number;
  windStrength: number;
  mistLayerOpacity: number;
  puddleFill: number;
  lightningFlash: number; // 0..1 instantaneous sky flash
  lightningAzimuthRad: number;
  cloudDriftX: number;
  cloudDriftZ: number;
}

interface PendingThunder {
  remainingSec: number;
  distanceM: number;
}

/**
 * Zero-allocation dynamic weather runtime simulator.
 * Smoothly transitions environmental parameters, surface wetness/drying curves,
 * organic lightning flashes + speed-of-sound delayed thunder, and optional auto-cycling.
 */
class WeatherRuntimeEngine {
  public targetWeather: WeatherType = 'clear';
  public rainIntensity = 0;
  public wetness = 0;
  public fogDensity = WEATHER_PROFILES.clear.fogDensity;
  public cloudCover = WEATHER_PROFILES.clear.cloudCover;
  public sunAttenuation = WEATHER_PROFILES.clear.sunAttenuation;
  public ambientMultiplier = WEATHER_PROFILES.clear.ambientMultiplier;
  public windStrength = WEATHER_PROFILES.clear.windStrength;
  public mistLayerOpacity = WEATHER_PROFILES.clear.mistLayerOpacity;
  public puddleFill = WEATHER_PROFILES.clear.puddleFill;

  public lightningFlash = 0;
  public lightningAzimuthRad = 0.8;
  public cloudDriftX = 0;
  public cloudDriftZ = 0;

  private flashEnvelopeTimer = 0;
  private flashDoublePulse = false;
  private thunderQueue: PendingThunder[] = [];
  private autoCycleTimerSec = 0;
  private autoCycleIndex = 1;
  private initialized = false;

  /** Snap immediately on initial load or explicit test harness setup */
  public snapTo(weather: WeatherType): void {
    const normalized = normalizeWeatherType(weather);
    const p = WEATHER_PROFILES[normalized];
    this.targetWeather = normalized;
    this.rainIntensity = p.rainIntensity;
    this.wetness = p.targetWetness;
    this.fogDensity = p.fogDensity;
    this.cloudCover = p.cloudCover;
    this.sunAttenuation = p.sunAttenuation;
    this.ambientMultiplier = p.ambientMultiplier;
    this.windStrength = p.windStrength;
    this.mistLayerOpacity = p.mistLayerOpacity;
    this.puddleFill = p.puddleFill;
    this.lightningFlash = 0;
    this.flashEnvelopeTimer = 0;
    this.initialized = true;
  }

  public step(params: {
    dt: number;
    targetWeather: WeatherType;
    autoWeatherCycle: boolean;
    timeOfDay: number;
    onAutoWeatherChange?: (next: WeatherType) => void;
    onThunderTrigger?: (distanceM: number) => void;
  }): WeatherRuntimeSnapshot {
    const dt = Math.min(Math.max(params.dt, 0), 0.1);
    const normalized = normalizeWeatherType(params.targetWeather);

    if (!this.initialized) {
      this.snapTo(normalized);
    }

    // Optional organic Kerala monsoon auto-weather progression
    if (params.autoWeatherCycle) {
      this.autoCycleTimerSec += dt;
      // Transition every ~95 seconds of real gameplay
      if (this.autoCycleTimerSec >= 95) {
        this.autoCycleTimerSec = 0;
        const curIdx = AUTO_WEATHER_SEQUENCE.indexOf(normalized);
        this.autoCycleIndex =
          curIdx >= 0 ? (curIdx + 1) % AUTO_WEATHER_SEQUENCE.length : (this.autoCycleIndex + 1) % AUTO_WEATHER_SEQUENCE.length;
        let nextWeather = AUTO_WEATHER_SEQUENCE[this.autoCycleIndex];
        // Morning fog makes sense mainly around dawn/morning; otherwise advance to cloudy/clear
        if (nextWeather === 'morning_fog' && (params.timeOfDay < 5.0 || params.timeOfDay > 9.8)) {
          nextWeather = 'clear';
        }
        if (nextWeather !== normalized) {
          params.onAutoWeatherChange?.(nextWeather);
        }
      }
    } else {
      this.autoCycleTimerSec = 0;
    }

    this.targetWeather = normalized;
    const target = WEATHER_PROFILES[normalized];

    // Smooth cinematic blend (~3.5-5s to transition sky/rain/fog smoothly)
    const fastLerp = 1 - Math.exp(-dt * 0.85);
    const medLerp = 1 - Math.exp(-dt * 0.55);

    this.rainIntensity = THREE.MathUtils.lerp(this.rainIntensity, target.rainIntensity, fastLerp);
    this.fogDensity = THREE.MathUtils.lerp(this.fogDensity, target.fogDensity, medLerp);
    this.cloudCover = THREE.MathUtils.lerp(this.cloudCover, target.cloudCover, medLerp);
    this.sunAttenuation = THREE.MathUtils.lerp(this.sunAttenuation, target.sunAttenuation, fastLerp);
    this.ambientMultiplier = THREE.MathUtils.lerp(this.ambientMultiplier, target.ambientMultiplier, fastLerp);
    this.windStrength = THREE.MathUtils.lerp(this.windStrength, target.windStrength, medLerp);
    this.mistLayerOpacity = THREE.MathUtils.lerp(this.mistLayerOpacity, target.mistLayerOpacity, medLerp);

    // Physical asymmetric road/terrain wetness curve:
    // Soaks quickly during heavy rain, dries gradually once skies clear
    if (target.targetWetness > this.wetness) {
      const soakRate = 0.08 + this.rainIntensity * 0.24;
      this.wetness = Math.min(target.targetWetness, this.wetness + dt * soakRate);
    } else {
      const sunHeatBonus = params.timeOfDay >= 9 && params.timeOfDay <= 16 ? 0.035 : 0.015;
      const dryRate = 0.025 + sunHeatBonus * (1 - this.cloudCover);
      this.wetness = Math.max(target.targetWetness, this.wetness - dt * dryRate);
    }

    // Puddles track wetness + target fill smoothly
    const desiredPuddle = Math.max(target.puddleFill, this.wetness * 0.92);
    const puddleRate = desiredPuddle > this.puddleFill ? 0.14 : 0.035;
    this.puddleFill = THREE.MathUtils.lerp(
      this.puddleFill,
      desiredPuddle,
      1 - Math.exp(-dt * puddleRate * 3.0)
    );

    // Cloud & mist wind drift
    const driftSpeed = 0.6 + this.windStrength * 2.8;
    this.cloudDriftX += dt * driftSpeed * 0.82;
    this.cloudDriftZ += dt * driftSpeed * 0.45;

    // Lightning & speed-of-sound delayed thunder in thunderstorms / intense monsoon
    if (this.flashEnvelopeTimer > 0) {
      this.flashEnvelopeTimer = Math.max(0, this.flashEnvelopeTimer - dt);
      const t = this.flashEnvelopeTimer;
      // Sharp primary bolt + secondary flicker pulse
      const primary = Math.exp(-Math.pow((0.36 - t) * 14, 2));
      const secondary = this.flashDoublePulse ? Math.exp(-Math.pow((0.18 - t) * 18, 2)) * 0.72 : 0;
      this.lightningFlash = THREE.MathUtils.clamp(primary + secondary, 0, 1);
    } else {
      this.lightningFlash = 0;
      if (target.lightningChancePerSec > 0 && Math.random() < target.lightningChancePerSec * dt) {
        this.flashEnvelopeTimer = 0.42;
        this.flashDoublePulse = Math.random() > 0.35;
        this.lightningAzimuthRad = Math.random() * Math.PI * 2;
        this.lightningFlash = 1.0;

        // Queue realistic rolling thunder delayed by sound travel time (~343 m/s, capped to 0.35..3.4s)
        const distanceM = 160 + Math.random() * 1050;
        const delaySec = THREE.MathUtils.clamp(distanceM / 343, 0.35, 3.4);
        if (this.thunderQueue.length < 4) {
          this.thunderQueue.push({ remainingSec: delaySec, distanceM });
        }
      }
    }

    // Process delayed thunder triggers
    for (let i = this.thunderQueue.length - 1; i >= 0; i--) {
      this.thunderQueue[i].remainingSec -= dt;
      if (this.thunderQueue[i].remainingSec <= 0) {
        const item = this.thunderQueue.splice(i, 1)[0];
        params.onThunderTrigger?.(item.distanceM);
      }
    }

    return this.getSnapshot();
  }

  public getSnapshot(): WeatherRuntimeSnapshot {
    return {
      targetWeather: this.targetWeather,
      rainIntensity: this.rainIntensity,
      wetness: this.wetness,
      fogDensity: this.fogDensity,
      cloudCover: this.cloudCover,
      sunAttenuation: this.sunAttenuation,
      ambientMultiplier: this.ambientMultiplier,
      windStrength: this.windStrength,
      mistLayerOpacity: this.mistLayerOpacity,
      puddleFill: this.puddleFill,
      lightningFlash: this.lightningFlash,
      lightningAzimuthRad: this.lightningAzimuthRad,
      cloudDriftX: this.cloudDriftX,
      cloudDriftZ: this.cloudDriftZ,
    };
  }
}

export const weatherRuntime = new WeatherRuntimeEngine();

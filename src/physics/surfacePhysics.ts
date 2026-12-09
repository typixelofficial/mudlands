import type { SurfaceType } from '../types/game';

/**
 * Multi-Surface Off-Road Physics Profiles (12 distinct Kerala surfaces):
 *   ASPHALT / WET ASPHALT
 *   DRY SOIL / WET SOIL
 *   GRAVEL / SAND / GRASS / ROCK
 *   MUD / DEEP MUD
 *   SHALLOW WATER / DEEP WATER
 */

export interface SurfaceProfile {
  label: string;
  baseLongitudinalGrip: number;
  baseLateralGrip: number;
  rollingResistance: number;
  peakSlipRatio: number;
  slipFalloff: number;
  mudViscosity: number;
  sinkRate: number;
  recoveryRate: number;
  unevenContactJitter: number;
  waterDragMultiplier: number;
  colorHex: string;
  leavesTrack: boolean;
  trackColorHex: string;
}

export const SURFACE_PROFILES: Record<SurfaceType, SurfaceProfile> = {
  asphalt: {
    label: 'Asphalt',
    baseLongitudinalGrip: 1.14,
    baseLateralGrip: 1.2,
    rollingResistance: 0.016,
    peakSlipRatio: 0.14,
    slipFalloff: 0.42,
    mudViscosity: 0,
    sinkRate: 0,
    recoveryRate: 2.6,
    unevenContactJitter: 0,
    waterDragMultiplier: 0,
    colorHex: '#94a3b8',
    leavesTrack: false,
    trackColorHex: '#1e2228',
  },
  wet_asphalt: {
    label: 'Wet Asphalt',
    baseLongitudinalGrip: 0.72,
    baseLateralGrip: 0.62,
    rollingResistance: 0.034,
    peakSlipRatio: 0.16,
    slipFalloff: 0.5,
    mudViscosity: 0.14,
    sinkRate: 0.02,
    recoveryRate: 1.8,
    unevenContactJitter: 0.01,
    waterDragMultiplier: 0.15,
    colorHex: '#38bdf8',
    leavesTrack: false,
    trackColorHex: '#182028',
  },
  dry_soil: {
    label: 'Dry Laterite Soil',
    baseLongitudinalGrip: 0.88,
    baseLateralGrip: 0.78,
    rollingResistance: 0.044,
    peakSlipRatio: 0.24,
    slipFalloff: 0.28,
    mudViscosity: 0.04,
    sinkRate: 0.02,
    recoveryRate: 1.4,
    unevenContactJitter: 0.035,
    waterDragMultiplier: 0,
    colorHex: '#b8683c',
    leavesTrack: true,
    trackColorHex: '#63341d',
  },
  wet_soil: {
    label: 'Wet Monsoon Soil',
    baseLongitudinalGrip: 0.66,
    baseLateralGrip: 0.54,
    rollingResistance: 0.088,
    peakSlipRatio: 0.32,
    slipFalloff: 0.4,
    mudViscosity: 0.36,
    sinkRate: 0.11,
    recoveryRate: 0.55,
    unevenContactJitter: 0.03,
    waterDragMultiplier: 0.1,
    colorHex: '#7d4425',
    leavesTrack: true,
    trackColorHex: '#3d2212',
  },
  gravel: {
    label: 'Laterite Gravel',
    baseLongitudinalGrip: 0.82,
    baseLateralGrip: 0.66,
    rollingResistance: 0.052,
    peakSlipRatio: 0.28,
    slipFalloff: 0.26,
    mudViscosity: 0.08,
    sinkRate: 0.025,
    recoveryRate: 1.2,
    unevenContactJitter: 0.045,
    waterDragMultiplier: 0,
    colorHex: '#d97745',
    leavesTrack: true,
    trackColorHex: '#703a21',
  },
  sand: {
    label: 'Riverbed Sand',
    baseLongitudinalGrip: 0.64,
    baseLateralGrip: 0.55,
    rollingResistance: 0.11,
    peakSlipRatio: 0.34,
    slipFalloff: 0.32,
    mudViscosity: 0.24,
    sinkRate: 0.09,
    recoveryRate: 0.85,
    unevenContactJitter: 0.02,
    waterDragMultiplier: 0,
    colorHex: '#d4b483',
    leavesTrack: true,
    trackColorHex: '#8d744d',
  },
  mud: {
    label: 'Mud',
    baseLongitudinalGrip: 0.56,
    baseLateralGrip: 0.46,
    rollingResistance: 0.115,
    peakSlipRatio: 0.36,
    slipFalloff: 0.46,
    mudViscosity: 0.58,
    sinkRate: 0.18,
    recoveryRate: 0.32,
    unevenContactJitter: 0.03,
    waterDragMultiplier: 0.15,
    colorHex: '#9a5b2e',
    leavesTrack: true,
    trackColorHex: '#2f1c0f',
  },
  deep_mud: {
    label: 'Deep Mud',
    baseLongitudinalGrip: 0.38,
    baseLateralGrip: 0.31,
    rollingResistance: 0.18,
    peakSlipRatio: 0.44,
    slipFalloff: 0.58,
    mudViscosity: 1.05,
    sinkRate: 0.28,
    recoveryRate: 0.16,
    unevenContactJitter: 0.04,
    waterDragMultiplier: 0.2,
    colorHex: '#713f1d',
    leavesTrack: true,
    trackColorHex: '#1f1209',
  },
  rock: {
    label: 'Granite Rock',
    baseLongitudinalGrip: 0.96,
    baseLateralGrip: 0.92,
    rollingResistance: 0.038,
    peakSlipRatio: 0.18,
    slipFalloff: 0.44,
    mudViscosity: 0,
    sinkRate: 0,
    recoveryRate: 2.6,
    unevenContactJitter: 0.14,
    waterDragMultiplier: 0,
    colorHex: '#a1a1aa',
    leavesTrack: false,
    trackColorHex: '#3f3f46',
  },
  grass: {
    label: 'Tropical Verge',
    baseLongitudinalGrip: 0.74,
    baseLateralGrip: 0.65,
    rollingResistance: 0.058,
    peakSlipRatio: 0.24,
    slipFalloff: 0.3,
    mudViscosity: 0.12,
    sinkRate: 0.03,
    recoveryRate: 1.1,
    unevenContactJitter: 0.03,
    waterDragMultiplier: 0,
    colorHex: '#4ade80',
    leavesTrack: true,
    trackColorHex: '#383d23',
  },
  shallow_water: {
    label: 'Shallow Water',
    baseLongitudinalGrip: 0.62,
    baseLateralGrip: 0.56,
    rollingResistance: 0.095,
    peakSlipRatio: 0.25,
    slipFalloff: 0.42,
    mudViscosity: 0.22,
    sinkRate: 0.05,
    recoveryRate: 1.0,
    unevenContactJitter: 0.04,
    waterDragMultiplier: 1.0,
    colorHex: '#22d3ee',
    leavesTrack: false,
    trackColorHex: '#1c3b40',
  },
  deep_water: {
    label: 'Deep Water Crossing',
    baseLongitudinalGrip: 0.48,
    baseLateralGrip: 0.44,
    rollingResistance: 0.145,
    peakSlipRatio: 0.3,
    slipFalloff: 0.5,
    mudViscosity: 0.42,
    sinkRate: 0.09,
    recoveryRate: 0.65,
    unevenContactJitter: 0.05,
    waterDragMultiplier: 2.35,
    colorHex: '#0284c7',
    leavesTrack: false,
    trackColorHex: '#122c34',
  },
};

export interface WheelSurfaceForces {
  effectiveLongitudinalGrip: number;
  effectiveLateralGrip: number;
  mudSinkDepth: number;
  viscousDragNewtons: number;
  rollingResistanceNewtons: number;
  contactRoughnessOffset: number;
}

/**
 * Evaluates surface-specific tyre friction, uneven rock contact modulation,
 * progressive mud/sand/soil sinkage, rain grip degradation, tyre pressure contact-patch effects,
 * tread wear, puncture degradation, and hydrodynamic water drag.
 */
export function evaluateWheelSurfaceInteraction(params: {
  surface: SurfaceType;
  worldX: number;
  worldZ: number;
  maxMudDepth: number;
  currentSinkDepth: number;
  normalLoadN: number;
  groundSpeedMs: number;
  slipRatio: number;
  rainWetness: number;
  isWaterSubmerged: boolean;
  waterDepthM: number;
  diffLockActive: boolean;
  lowRangeActive: boolean;
  tyrePressurePsi?: number;
  tyreWear?: number;
  tyreHealth?: number;
  tyrePunctured?: boolean;
  dt: number;
}): WheelSurfaceForces {
  const {
    surface,
    worldX,
    worldZ,
    maxMudDepth,
    currentSinkDepth,
    normalLoadN,
    groundSpeedMs,
    slipRatio,
    rainWetness,
    isWaterSubmerged,
    waterDepthM,
    diffLockActive,
    lowRangeActive,
    tyrePressurePsi = 30,
    tyreWear = 0,
    tyreHealth = 100,
    tyrePunctured = false,
    dt,
  } = params;

  const profile = SURFACE_PROFILES[surface];
  const absSpeed = Math.abs(groundSpeedMs);
  const absSlip = Math.abs(slipRatio);

  const isSoftTerrain =
    surface === 'mud' ||
    surface === 'deep_mud' ||
    surface === 'wet_soil' ||
    surface === 'sand' ||
    surface === 'deep_water';

  // Tyre pressure contact-patch physics (12..38 PSI; nominal road = 30 PSI)
  // Aired down (14-20 PSI) widens footprint -> floatation reduces sinkage & boosts mud/sand/rock grip!
  const airDownRatio = Math.max(0, Math.min(1, (30 - tyrePressurePsi) / 16)); // 0 at 30+ PSI, 1 at 14 PSI
  const pressureSinkRelief = !tyrePunctured && isSoftTerrain ? 1 - airDownRatio * 0.24 : 1.0;

  // 1. Progressive mud / wet soil / sand wheel sinkage
  let nextSink = currentSinkDepth;
  if (maxMudDepth > 0.005) {
    const loadNorm = Math.min(1.85, normalLoadN / 4400);
    const rainBoost = 1 + rainWetness * 0.35;
    const baseDepthRatio =
      surface === 'deep_mud'
        ? 0.52
        : surface === 'mud'
          ? 0.36
          : surface === 'wet_soil' || surface === 'sand'
            ? 0.28
            : 0.2;
    const baseEquilibrium =
      maxMudDepth * Math.min(0.78, baseDepthRatio * loadNorm * rainBoost * pressureSinkRelief);
    const spinDigExtra = Math.max(0, absSlip - 0.22) * maxMudDepth * 0.55;
    const targetSink = Math.min(maxMudDepth, baseEquilibrium + spinDigExtra);

    const rate =
      targetSink > currentSinkDepth ? profile.sinkRate * (1 + absSlip) : profile.recoveryRate;
    const delta = (targetSink - currentSinkDepth) * Math.min(1, rate * 3.4 * dt);
    nextSink = Math.max(0, Math.min(maxMudDepth, currentSinkDepth + delta));
  } else {
    nextSink = Math.max(0, currentSinkDepth - profile.recoveryRate * dt);
  }

  // 2. Uneven rock / gravel / riverbed micro-contact variation + flat tyre rim wobble
  let contactRoughnessOffset = 0;
  let rockGripVariance = 1.0;
  if (profile.unevenContactJitter > 0) {
    const wave =
      Math.sin(worldX * 2.9 + worldZ * 1.7) * Math.cos(worldZ * 3.1 - worldX * 1.3);
    contactRoughnessOffset = wave * profile.unevenContactJitter * 0.35;
    if (surface === 'rock') {
      rockGripVariance = 0.84 + (wave * 0.5 + 0.5) * 0.32;
    }
  }
  if (tyrePunctured) {
    contactRoughnessOffset += Math.sin((worldX + worldZ) * 6.5) * 0.025;
  }

  // 3. Weather / moisture traction modifier + wet asphalt hydroplaning
  let moistureFactor = 1.0;
  if (surface === 'wet_asphalt') {
    const hydroplaneLoss = Math.min(0.24, (absSpeed * absSpeed) / 1350);
    moistureFactor = 1 - hydroplaneLoss;
  } else if (surface === 'rock') {
    moistureFactor = 1 - rainWetness * 0.3;
  } else if (surface === 'gravel' || surface === 'dry_soil') {
    moistureFactor = 1 - rainWetness * 0.2;
  } else if (surface === 'asphalt') {
    moistureFactor = 1 - rainWetness * 0.24;
  } else if (surface === 'grass') {
    moistureFactor = 1 - rainWetness * 0.22;
  } else {
    moistureFactor = 1 - rainWetness * 0.1;
  }

  // 4. Pacejka-style shear-strength slip curve + Tyre Pressure + Tread Wear + Puncture
  const slipDelta = absSlip - profile.peakSlipRatio;
  const slipModifier =
    slipDelta > 0 ? Math.max(0.36, 1 - slipDelta * profile.slipFalloff) : 1.0;

  const sinkFraction = maxMudDepth > 0.01 ? nextSink / Math.max(0.28, maxMudDepth) : 0;
  const sinkTractionLoss = 1 - sinkFraction * (lowRangeActive ? 0.14 : 0.42);
  const diffLockBonus = isSoftTerrain && diffLockActive ? (lowRangeActive ? 1.48 : 1.28) : 1.0;

  // Tyre pressure traction & cornering effects
  let pressureLongGrip = 1.0;
  let pressureLatGrip = 1.0;
  let pressureRollPenalty = 1.0;
  if (!tyrePunctured) {
    if (isSoftTerrain || surface === 'rock' || surface === 'gravel') {
      // Lower PSI expands the contact patch: stronger off-road bite & less rut-plowing resistance
      pressureLongGrip = 1 + airDownRatio * (isSoftTerrain ? 0.28 : 0.14);
      pressureLatGrip = 1 + airDownRatio * 0.06;
      if (isSoftTerrain) {
        pressureRollPenalty = 1 - airDownRatio * 0.22;
      }
    } else if (surface === 'asphalt' || surface === 'wet_asphalt') {
      // Under-inflated tyres feel squishy & increase rolling drag on tarmac
      pressureLongGrip = 1 - airDownRatio * 0.05;
      pressureLatGrip = 1 - airDownRatio * 0.14;
      pressureRollPenalty = 1 + airDownRatio * 0.35;
    }
  }

  // Tread wear (bald tyres lose major grip in mud/wet surfaces) & structural tyre health
  const wearPenaltyBase = isSoftTerrain || surface === 'wet_asphalt' ? 0.42 : 0.18;
  const wearGripFactor = 1 - (Math.max(0, Math.min(100, tyreWear)) / 100) * wearPenaltyBase;
  const healthGripFactor = 0.65 + 0.35 * (Math.max(0, Math.min(100, tyreHealth)) / 100);
  const punctureGripFactor = tyrePunctured ? 0.44 : 1.0;
  const punctureLatFactor = tyrePunctured ? 0.38 : 1.0;

  const effectiveLongitudinalGrip = Math.max(
    0.1,
    profile.baseLongitudinalGrip *
      rockGripVariance *
      moistureFactor *
      slipModifier *
      sinkTractionLoss *
      diffLockBonus *
      pressureLongGrip *
      wearGripFactor *
      healthGripFactor *
      punctureGripFactor
  );

  const effectiveLateralGrip = Math.max(
    0.09,
    profile.baseLateralGrip *
      rockGripVariance *
      moistureFactor *
      (1 - Math.min(0.46, absSlip * 0.35)) *
      (1 - sinkFraction * 0.36) *
      pressureLatGrip *
      wearGripFactor *
      healthGripFactor *
      punctureLatFactor
  );

  // 5. Rolling resistance & viscous mud / hydrodynamic water drag (flat tyre adds massive drag!)
  const crawlDragRelief = lowRangeActive && diffLockActive ? 0.72 : lowRangeActive ? 0.84 : 1.0;
  const punctureRollMult = tyrePunctured ? 3.4 : 1.0;
  const rollingResistanceNewtons =
    normalLoadN *
    profile.rollingResistance *
    (1 + sinkFraction * 1.15) *
    crawlDragRelief *
    pressureRollPenalty *
    punctureRollMult;

  let viscousDragNewtons = 0;
  if (nextSink > 0.008) {
    const floatationRelief = !tyrePunctured && isSoftTerrain ? 1 - airDownRatio * 0.2 : 1.0;
    const depthFactor = nextSink * nextSink * 18 + nextSink * 3.8;
    viscousDragNewtons +=
      profile.mudViscosity * depthFactor * (220 + absSpeed * 740) * crawlDragRelief * floatationRelief;
  }
  if (isWaterSubmerged || waterDepthM > 0.03) {
    const effectiveDepth = Math.max(0.08, waterDepthM);
    const wMult = Math.max(1.0, profile.waterDragMultiplier);
    viscousDragNewtons +=
      wMult * effectiveDepth * (180 * absSpeed + 125 * absSpeed * absSpeed);
  }

  return {
    effectiveLongitudinalGrip,
    effectiveLateralGrip,
    mudSinkDepth: nextSink,
    viscousDragNewtons,
    rollingResistanceNewtons,
    contactRoughnessOffset,
  };
}

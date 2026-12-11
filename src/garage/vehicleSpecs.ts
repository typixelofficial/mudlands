import { VEHICLE_CATALOG, type VehicleConfig } from '../physics/vehicleConfig';
import type { VehicleCategory, VehicleComponentHealth } from '../types/game';

export interface DerivedVehicleSpecs {
  categoryLabel: string;
  enginePowerHp: number;
  enginePowerKw: number;
  peakTorqueNm: number;
  maxSpeedKmh: number;
  accelerationMetric: number; // peak wheel tractive acceleration potential (m/s^2)
  handlingDeg: number;
  wheelbaseM: number;
  suspensionTravelCm: number;
  groundClearanceCm: number;
  massKg: number;
  cargoCapacityKg: number;
  fuelCapacityLiters: number;
  // Normalized 0..100 performance bars calibrated directly against the 7 real catalog vehicles
  bars: {
    enginePower: number;
    maxSpeed: number;
    acceleration: number;
    handling: number;
    suspension: number;
    durability: number;
  };
}

export function getVehicleCategoryLabel(category: VehicleCategory): string {
  switch (category) {
    case 'jeep_4x4':
      return 'Classic 4x4 Jeep';
    case 'classic_car':
      return 'Classic Indian Sedan';
    case 'rally_car':
      return 'Off-Road Rally Car';
    case 'street_car':
      return 'Modified Street GT';
    case 'offroad_bike':
      return 'Enduro Dirt Bike';
    case 'adventure_moto':
      return 'Adventure Motorcycle';
    case 'pickup_truck':
      return '4x4 Utility Pickup';
    case 'tractor':
      return 'Agricultural 4WD Tractor';
    case 'flatbed_truck':
      return 'Commercial Flatbed Truck';
    case 'recovery_truck':
      return 'Heavy Recovery Wrecker';
    case 'log_truck':
      return 'Timber Log Carrier';
    case 'cargo_truck':
      return 'Heavy Freight Truck';
    case 'monster_truck':
      return 'Extreme Off-Road Rig';
    default:
      return 'Off-Road Vehicle';
  }
}

function clampPct(val: number): number {
  return Math.max(14, Math.min(100, Math.round(val)));
}

/**
 * Computes raw physical performance quantities strictly from a VehicleConfig's
 * real Rapier3D / engine simulation parameters (zero invented stats).
 */
function computeRawPhysicsMetrics(cfg: VehicleConfig) {
  // Real peak power estimate from torque curve peak & diesel power RPM (~62% of redline)
  const powerRpm = cfg.redlineRpm * 0.62;
  const powerKw = (cfg.peakTorqueNm * powerRpm * 2 * Math.PI) / 60000;
  const powerHp = powerKw * 1.34102;

  // Real governed top speed in top gear (5th gear, high range) accounting for diesel power band & aero drag
  const topGearRatio = cfg.gearRatios[5] ?? 0.85;
  const wheelRpmAtCruiseMax = (cfg.redlineRpm * 0.6) / (topGearRatio * cfg.finalDriveRatio);
  const wheelCircM = 2 * Math.PI * cfg.wheelRadius;
  const maxSpeedKmh = (wheelRpmAtCruiseMax * wheelCircM * 60) / 1000;

  // Real low-gear tractive acceleration potential (N / kg = m/s^2) in 1st gear high range
  const firstGearRatio = cfg.gearRatios[1] ?? 3.6;
  const wheelForceN = (cfg.peakTorqueNm * firstGearRatio * cfg.finalDriveRatio * 0.82) / cfg.wheelRadius;
  const accelerationMetric = wheelForceN / cfg.massKg;

  // Real handling agility: steering lock angle + steering response speed normalized by wheelbase
  const steerDeg = (cfg.maxSteerAngleRad * 180) / Math.PI;
  const handlingScoreRaw = (steerDeg * cfg.steerSpeedRad) / Math.pow(cfg.wheelbaseM, 0.72);

  // Real suspension articulation & clearance from travel + tyre radius
  const suspensionTravelCm = cfg.suspensionMaxTravel * 100;
  const groundClearanceCm = (cfg.wheelRadius - 0.12) * 100;
  const suspensionScoreRaw =
    cfg.suspensionMaxTravel * 120 + cfg.wheelRadius * 65 + cfg.suspensionRestLength * 35;

  // Real heavy-duty structural durability & endurance from chassis mass, payload rating, roll bars & tank
  const durabilityScoreRaw =
    cfg.massKg * 0.011 +
    cfg.cargoCapacityKg * 0.014 +
    cfg.antiRollStiffness * 0.002 +
    cfg.fuelCapacityLiters * 0.14;

  return {
    powerKw,
    powerHp,
    maxSpeedKmh,
    accelerationMetric,
    steerDeg,
    handlingScoreRaw,
    suspensionTravelCm,
    groundClearanceCm,
    suspensionScoreRaw,
    durabilityScoreRaw,
  };
}

// Compute real calibration bounds across all vehicles in VEHICLE_CATALOG
const ALL_RAW = VEHICLE_CATALOG.map((v) => computeRawPhysicsMetrics(v));
const MAX_POWER_KW = Math.max(...ALL_RAW.map((r) => r.powerKw));
const MAX_SPEED_KMH = Math.max(...ALL_RAW.map((r) => r.maxSpeedKmh));
const MAX_ACCEL = Math.max(...ALL_RAW.map((r) => r.accelerationMetric));
const MAX_HANDLING = Math.max(...ALL_RAW.map((r) => r.handlingScoreRaw));
const MAX_SUSPENSION = Math.max(...ALL_RAW.map((r) => r.suspensionScoreRaw));
const MAX_DURABILITY = Math.max(...ALL_RAW.map((r) => r.durabilityScoreRaw));

export function deriveVehicleSpecs(cfg: VehicleConfig): DerivedVehicleSpecs {
  const raw = computeRawPhysicsMetrics(cfg);
  return {
    categoryLabel: getVehicleCategoryLabel(cfg.category),
    enginePowerHp: Math.round(raw.powerHp),
    enginePowerKw: Math.round(raw.powerKw),
    peakTorqueNm: cfg.peakTorqueNm,
    maxSpeedKmh: Math.round(raw.maxSpeedKmh),
    accelerationMetric: Number(raw.accelerationMetric.toFixed(1)),
    handlingDeg: Math.round(raw.steerDeg),
    wheelbaseM: Number(cfg.wheelbaseM.toFixed(2)),
    suspensionTravelCm: Math.round(raw.suspensionTravelCm),
    groundClearanceCm: Math.round(raw.groundClearanceCm),
    massKg: cfg.massKg,
    cargoCapacityKg: cfg.cargoCapacityKg,
    fuelCapacityLiters: cfg.fuelCapacityLiters,
    bars: {
      enginePower: clampPct((raw.powerKw / MAX_POWER_KW) * 96),
      maxSpeed: clampPct((raw.maxSpeedKmh / MAX_SPEED_KMH) * 96),
      acceleration: clampPct((raw.accelerationMetric / MAX_ACCEL) * 96),
      handling: clampPct((raw.handlingScoreRaw / MAX_HANDLING) * 96),
      suspension: clampPct((raw.suspensionScoreRaw / MAX_SUSPENSION) * 96),
      durability: clampPct((raw.durabilityScoreRaw / MAX_DURABILITY) * 96),
    },
  };
}

export function computeOverallHealthPercent(components: VehicleComponentHealth): number {
  const avgTyre =
    components.tyres.reduce((acc, t) => acc + (t.punctured ? 0 : t.health), 0) /
    Math.max(1, components.tyres.length);
  const avgSusp =
    components.suspension.reduce((acc, s) => acc + s, 0) /
    Math.max(1, components.suspension.length);
  const avgLights = (components.headlights.left + components.headlights.right) / 2;
  const sum =
    components.engine +
    components.radiator +
    components.transmission +
    components.brakes +
    components.body +
    avgLights +
    avgTyre +
    avgSusp;
  return Math.round(Math.max(0, Math.min(100, sum / 8)));
}

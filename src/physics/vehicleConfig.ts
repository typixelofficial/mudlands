import type { VehicleCategory } from '../types/game';

export interface WheelSpec {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  /** Attachment point in chassis local coordinates (meters) */
  anchor: [number, number, number];
  isFront: boolean;
  isSteerable: boolean;
}

export interface VehicleConfig {
  id: string;
  name: string;
  code: string;
  category: VehicleCategory;
  description: string;
  priceInr: number;
  requiredLevel: number;
  cargoCapacityKg: number;
  supportsTrailer: boolean;
  tollFeeInr: number;
  // Physical dimensions & mass
  lengthM: number;
  widthM: number;
  heightM: number;
  wheelbaseM: number;
  massKg: number;
  chassisHalfExtents: [number, number, number];
  centerOfMassOffset: [number, number, number];
  wheelRadius: number;
  wheelWidth: number;
  suspensionRestLength: number;
  suspensionMaxTravel: number;
  springStiffness: number; // N/m per corner
  damperBump: number; // N/(m/s) compression
  damperRebound: number; // N/(m/s) extension
  antiRollStiffness: number; // N/m left-right roll coupling
  maxSteerAngleRad: number;
  steerSpeedRad: number;
  idleRpm: number;
  redlineRpm: number;
  peakTorqueNm: number;
  lowRangeMultiplier: number;
  finalDriveRatio: number;
  gearRatios: number[]; // indices 1..5
  reverseRatio: number;
  maxBrakeForceN: number;
  handbrakeForceN: number;
  fuelCapacityLiters: number;
  defaultPaintHex: string;
  wheels: [WheelSpec, WheelSpec, WheelSpec, WheelSpec];
}

/**
 * 1. MALABAR 4x4 MK-I — Starter Passenger & Off-Road Jeep (Exact Phase 2 Calibrated Spec)
 */
export const MALABAR_4X4_CONFIG: VehicleConfig = {
  id: 'malabar-4x4-mk1',
  name: 'Malabar 4x4 Jeep',
  code: 'KL-4X4',
  category: 'jeep_4x4',
  description: 'Agile right-hand-drive Kerala 4x4 off-road passenger jeep with locking diffs and winch.',
  priceInr: 0,
  requiredLevel: 1,
  cargoCapacityKg: 850,
  supportsTrailer: true,
  tollFeeInr: 65,
  lengthM: 4.0,
  widthM: 1.8,
  heightM: 1.9,
  wheelbaseM: 2.5,
  massKg: 1800,
  chassisHalfExtents: [0.88, 0.42, 1.98],
  centerOfMassOffset: [0, -0.18, 0.06],
  wheelRadius: 0.425,
  wheelWidth: 0.3,
  suspensionRestLength: 0.56,
  suspensionMaxTravel: 0.32,
  springStiffness: 30500,
  damperBump: 3500,
  damperRebound: 4250,
  antiRollStiffness: 7400,
  maxSteerAngleRad: 0.56,
  steerSpeedRad: 2.9,
  idleRpm: 820,
  redlineRpm: 4800,
  peakTorqueNm: 410,
  lowRangeMultiplier: 2.3,
  finalDriveRatio: 4.15,
  gearRatios: [0, 3.68, 2.2, 1.46, 1.05, 0.82],
  reverseRatio: 3.55,
  maxBrakeForceN: 18500,
  handbrakeForceN: 13500,
  fuelCapacityLiters: 68,
  defaultPaintHex: '#2e3d30',
  wheels: [
    { id: 'FL', anchor: [-0.8, -0.06, -1.25], isFront: true, isSteerable: true },
    { id: 'FR', anchor: [0.8, -0.06, -1.25], isFront: true, isSteerable: true },
    { id: 'RL', anchor: [-0.8, -0.06, 1.25], isFront: false, isSteerable: false },
    { id: 'RR', anchor: [0.8, -0.06, 1.25], isFront: false, isSteerable: false },
  ],
};

/**
 * 2. WAYANAD 4x4 PICKUP — Modified Commercial Plantation Pickup
 */
export const WAYANAD_PICKUP_CONFIG: VehicleConfig = {
  id: 'wayanad-pickup-4x4',
  name: 'Wayanad 4x4 Pickup',
  code: 'KL-PKP',
  category: 'pickup_truck',
  description: 'Reinforced leaf-sprung Kerala estate pickup with extended cargo bed for plantation runs.',
  priceInr: 18000,
  requiredLevel: 1,
  cargoCapacityKg: 1450,
  supportsTrailer: true,
  tollFeeInr: 85,
  lengthM: 4.6,
  widthM: 1.88,
  heightM: 1.96,
  wheelbaseM: 2.8,
  massKg: 2300,
  chassisHalfExtents: [0.92, 0.44, 2.24],
  centerOfMassOffset: [0, -0.2, 0.14],
  wheelRadius: 0.44,
  wheelWidth: 0.31,
  suspensionRestLength: 0.58,
  suspensionMaxTravel: 0.34,
  springStiffness: 38500,
  damperBump: 4200,
  damperRebound: 5100,
  antiRollStiffness: 8600,
  maxSteerAngleRad: 0.53,
  steerSpeedRad: 2.6,
  idleRpm: 780,
  redlineRpm: 4500,
  peakTorqueNm: 515,
  lowRangeMultiplier: 2.45,
  finalDriveRatio: 4.25,
  gearRatios: [0, 3.82, 2.28, 1.5, 1.06, 0.82],
  reverseRatio: 3.65,
  maxBrakeForceN: 23500,
  handbrakeForceN: 16500,
  fuelCapacityLiters: 82,
  defaultPaintHex: '#8f3422',
  wheels: [
    { id: 'FL', anchor: [-0.84, -0.06, -1.38], isFront: true, isSteerable: true },
    { id: 'FR', anchor: [0.84, -0.06, -1.38], isFront: true, isSteerable: true },
    { id: 'RL', anchor: [-0.84, -0.06, 1.42], isFront: false, isSteerable: false },
    { id: 'RR', anchor: [0.84, -0.06, 1.42], isFront: false, isSteerable: false },
  ],
};

/**
 * 3. KUTTANAD TRACTOR — High-Torque Mud Tractor with Agricultural Trailer
 */
export const KUTTANAD_TRACTOR_CONFIG: VehicleConfig = {
  id: 'kuttanad-tractor',
  name: 'Kuttanad Farm Tractor',
  code: 'KL-TRC',
  category: 'tractor',
  description: 'Deep-lugged paddy-field tractor built to pull heavy agricultural trailers through deep clay.',
  priceInr: 26000,
  requiredLevel: 2,
  cargoCapacityKg: 2200,
  supportsTrailer: true,
  tollFeeInr: 95,
  lengthM: 3.9,
  widthM: 1.95,
  heightM: 2.15,
  wheelbaseM: 2.35,
  massKg: 2950,
  chassisHalfExtents: [0.92, 0.48, 1.85],
  centerOfMassOffset: [0, -0.22, 0.18],
  wheelRadius: 0.48,
  wheelWidth: 0.36,
  suspensionRestLength: 0.62,
  suspensionMaxTravel: 0.28,
  springStiffness: 49500,
  damperBump: 5400,
  damperRebound: 6200,
  antiRollStiffness: 10500,
  maxSteerAngleRad: 0.58,
  steerSpeedRad: 2.3,
  idleRpm: 680,
  redlineRpm: 3200,
  peakTorqueNm: 690,
  lowRangeMultiplier: 2.8,
  finalDriveRatio: 5.1,
  gearRatios: [0, 4.2, 2.65, 1.78, 1.24, 0.92],
  reverseRatio: 4.0,
  maxBrakeForceN: 28000,
  handbrakeForceN: 22000,
  fuelCapacityLiters: 90,
  defaultPaintHex: '#c2410c',
  wheels: [
    { id: 'FL', anchor: [-0.86, -0.04, -1.18], isFront: true, isSteerable: true },
    { id: 'FR', anchor: [0.86, -0.04, -1.18], isFront: true, isSteerable: true },
    { id: 'RL', anchor: [-0.88, -0.04, 1.18], isFront: false, isSteerable: false },
    { id: 'RR', anchor: [0.88, -0.04, 1.18], isFront: false, isSteerable: false },
  ],
};

/**
 * 4. KOCHI FLATBED TRUCK — Commercial 4x4 Flatbed Cargo Carrier
 */
export const KOCHI_FLATBED_CONFIG: VehicleConfig = {
  id: 'kochi-flatbed',
  name: 'Kochi 4x4 Flatbed',
  code: 'KL-FLT',
  category: 'flatbed_truck',
  description: 'Heavy-frame steel flatbed truck engineered for cement bags, machinery, and construction supplies.',
  priceInr: 38000,
  requiredLevel: 2,
  cargoCapacityKg: 3200,
  supportsTrailer: true,
  tollFeeInr: 135,
  lengthM: 5.2,
  widthM: 2.02,
  heightM: 2.25,
  wheelbaseM: 3.1,
  massKg: 3850,
  chassisHalfExtents: [0.98, 0.48, 2.52],
  centerOfMassOffset: [0, -0.22, 0.22],
  wheelRadius: 0.47,
  wheelWidth: 0.34,
  suspensionRestLength: 0.62,
  suspensionMaxTravel: 0.34,
  springStiffness: 62000,
  damperBump: 6400,
  damperRebound: 7400,
  antiRollStiffness: 12200,
  maxSteerAngleRad: 0.5,
  steerSpeedRad: 2.3,
  idleRpm: 720,
  redlineRpm: 3800,
  peakTorqueNm: 790,
  lowRangeMultiplier: 2.55,
  finalDriveRatio: 4.55,
  gearRatios: [0, 4.05, 2.45, 1.62, 1.12, 0.84],
  reverseRatio: 3.85,
  maxBrakeForceN: 36500,
  handbrakeForceN: 26000,
  fuelCapacityLiters: 130,
  defaultPaintHex: '#1d4ed8',
  wheels: [
    { id: 'FL', anchor: [-0.88, -0.06, -1.52], isFront: true, isSteerable: true },
    { id: 'FR', anchor: [0.88, -0.06, -1.52], isFront: true, isSteerable: true },
    { id: 'RL', anchor: [-0.88, -0.06, 1.58], isFront: false, isSteerable: false },
    { id: 'RR', anchor: [0.88, -0.06, 1.58], isFront: false, isSteerable: false },
  ],
};

/**
 * 5. GHATS HEAVY RECOVERY TRUCK — Dedicated Winch & Wrecker Platform
 */
export const GHATS_RECOVERY_CONFIG: VehicleConfig = {
  id: 'ghats-recovery',
  name: 'Ghats Recovery Truck',
  code: 'KL-REC',
  category: 'recovery_truck',
  description: 'High-traction recovery wrecker with reinforced gantry boom, heavy winch, and off-road tyres.',
  priceInr: 48000,
  requiredLevel: 3,
  cargoCapacityKg: 2600,
  supportsTrailer: true,
  tollFeeInr: 135,
  lengthM: 5.1,
  widthM: 2.04,
  heightM: 2.3,
  wheelbaseM: 3.05,
  massKg: 4200,
  chassisHalfExtents: [0.98, 0.5, 2.48],
  centerOfMassOffset: [0, -0.24, 0.16],
  wheelRadius: 0.48,
  wheelWidth: 0.35,
  suspensionRestLength: 0.64,
  suspensionMaxTravel: 0.36,
  springStiffness: 68000,
  damperBump: 7100,
  damperRebound: 8200,
  antiRollStiffness: 13500,
  maxSteerAngleRad: 0.52,
  steerSpeedRad: 2.35,
  idleRpm: 720,
  redlineRpm: 3900,
  peakTorqueNm: 870,
  lowRangeMultiplier: 2.75,
  finalDriveRatio: 4.65,
  gearRatios: [0, 4.12, 2.48, 1.64, 1.14, 0.85],
  reverseRatio: 3.9,
  maxBrakeForceN: 41000,
  handbrakeForceN: 31000,
  fuelCapacityLiters: 145,
  defaultPaintHex: '#ca8a04',
  wheels: [
    { id: 'FL', anchor: [-0.9, -0.06, -1.5], isFront: true, isSteerable: true },
    { id: 'FR', anchor: [0.9, -0.06, -1.5], isFront: true, isSteerable: true },
    { id: 'RL', anchor: [-0.9, -0.06, 1.55], isFront: false, isSteerable: false },
    { id: 'RR', anchor: [0.9, -0.06, 1.55], isFront: false, isSteerable: false },
  ],
};

/**
 * 6. SAHYA LOG TRANSPORT TRUCK — Heavy Timber Stanchion Hauler
 */
export const SAHYA_LOG_TRUCK_CONFIG: VehicleConfig = {
  id: 'sahya-log-carrier',
  name: 'Sahya Log Transport',
  code: 'KL-LOG',
  category: 'log_truck',
  description: 'Reinforced Western Ghats timber hauler with steel log bunks and extreme low-range torque.',
  priceInr: 62000,
  requiredLevel: 4,
  cargoCapacityKg: 4800,
  supportsTrailer: true,
  tollFeeInr: 180,
  lengthM: 5.5,
  widthM: 2.1,
  heightM: 2.4,
  wheelbaseM: 3.25,
  massKg: 4850,
  chassisHalfExtents: [1.02, 0.52, 2.68],
  centerOfMassOffset: [0, -0.25, 0.2],
  wheelRadius: 0.5,
  wheelWidth: 0.36,
  suspensionRestLength: 0.66,
  suspensionMaxTravel: 0.36,
  springStiffness: 78000,
  damperBump: 8100,
  damperRebound: 9400,
  antiRollStiffness: 15500,
  maxSteerAngleRad: 0.48,
  steerSpeedRad: 2.15,
  idleRpm: 680,
  redlineRpm: 3500,
  peakTorqueNm: 1020,
  lowRangeMultiplier: 2.8,
  finalDriveRatio: 4.85,
  gearRatios: [0, 4.25, 2.58, 1.7, 1.18, 0.86],
  reverseRatio: 4.05,
  maxBrakeForceN: 48000,
  handbrakeForceN: 36000,
  fuelCapacityLiters: 180,
  defaultPaintHex: '#3f6212',
  wheels: [
    { id: 'FL', anchor: [-0.92, -0.06, -1.6], isFront: true, isSteerable: true },
    { id: 'FR', anchor: [0.92, -0.06, -1.6], isFront: true, isSteerable: true },
    { id: 'RL', anchor: [-0.92, -0.06, 1.65], isFront: false, isSteerable: false },
    { id: 'RR', anchor: [0.92, -0.06, 1.65], isFront: false, isSteerable: false },
  ],
};

/**
 * 7. MALABAR HEAVY CARGO TRUCK — Flagship Commercial Freight Truck
 */
export const MALABAR_HEAVY_CARGO_CONFIG: VehicleConfig = {
  id: 'malabar-heavy-cargo',
  name: 'Malabar Heavy Cargo',
  code: 'KL-HVY',
  category: 'cargo_truck',
  description: 'Flagship Kerala highway & ghat freight carrier built for maximum-tonnage monsoon contracts.',
  priceInr: 78000,
  requiredLevel: 5,
  cargoCapacityKg: 6000,
  supportsTrailer: true,
  tollFeeInr: 180,
  lengthM: 5.6,
  widthM: 2.12,
  heightM: 2.48,
  wheelbaseM: 3.3,
  massKg: 5400,
  chassisHalfExtents: [1.04, 0.54, 2.74],
  centerOfMassOffset: [0, -0.26, 0.24],
  wheelRadius: 0.5,
  wheelWidth: 0.36,
  suspensionRestLength: 0.66,
  suspensionMaxTravel: 0.36,
  springStiffness: 86000,
  damperBump: 8800,
  damperRebound: 10200,
  antiRollStiffness: 17000,
  maxSteerAngleRad: 0.47,
  steerSpeedRad: 2.1,
  idleRpm: 660,
  redlineRpm: 3400,
  peakTorqueNm: 1150,
  lowRangeMultiplier: 2.85,
  finalDriveRatio: 4.9,
  gearRatios: [0, 4.3, 2.6, 1.72, 1.18, 0.86],
  reverseRatio: 4.1,
  maxBrakeForceN: 54000,
  handbrakeForceN: 40000,
  fuelCapacityLiters: 210,
  defaultPaintHex: '#991b1b',
  wheels: [
    { id: 'FL', anchor: [-0.94, -0.06, -1.62], isFront: true, isSteerable: true },
    { id: 'FR', anchor: [0.94, -0.06, -1.62], isFront: true, isSteerable: true },
    { id: 'RL', anchor: [-0.94, -0.06, 1.68], isFront: false, isSteerable: false },
    { id: 'RR', anchor: [0.94, -0.06, 1.68], isFront: false, isSteerable: false },
  ],
};

export const VEHICLE_CATALOG: VehicleConfig[] = [
  MALABAR_4X4_CONFIG,
  WAYANAD_PICKUP_CONFIG,
  KUTTANAD_TRACTOR_CONFIG,
  KOCHI_FLATBED_CONFIG,
  GHATS_RECOVERY_CONFIG,
  SAHYA_LOG_TRUCK_CONFIG,
  MALABAR_HEAVY_CARGO_CONFIG,
];

export function getVehicleConfigById(vehicleId: string): VehicleConfig {
  return VEHICLE_CATALOG.find((v) => v.id === vehicleId) ?? MALABAR_4X4_CONFIG;
}

export function getTollFeeForCategory(category: VehicleCategory): number {
  switch (category) {
    case 'jeep_4x4':
      return 65;
    case 'pickup_truck':
      return 85;
    case 'tractor':
      return 95;
    case 'flatbed_truck':
    case 'recovery_truck':
      return 135;
    case 'log_truck':
    case 'cargo_truck':
    case 'monster_truck':
      return 180;
    default:
      return 65;
  }
}

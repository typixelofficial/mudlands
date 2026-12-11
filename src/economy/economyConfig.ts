import type { EconomyConfig } from '../types/platform';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}
import type {
  RepairComponentKey,
  VehicleCategory,
  VehicleComponentHealth,
} from '../types/game';
import type { VehicleConfig } from '../physics/vehicleConfig';
import type { MissionDefinition } from '../world/missions';

/**
 * Central MUDLANDS Phase 15 Economy Configuration.
 * Single source of truth for repair prices, fuel rates, recovery fees, toll tariffs,
 * traffic fines, vehicle fuel consumption rates, and mission profitability calculations.
 */
export const DEFAULT_ECONOMY_CONFIG: EconomyConfig = {
  fuelPricePerLiterInr: 7.5, // Jeep 68L full tank = ₹510; Small 20L = ₹150; Half 34L = ₹255
  quickServiceBaseInr: 180,
  repairCostMultiplier: 1.0,
  recoveryBaseFeeInr: 350,
  trafficFineInr: 350,
  missionRewardMultiplier: 1.0,
  maintenanceCostMultiplier: 1.0,
  tollTariffs: {
    jeep_4x4: 65,
    pickup_truck: 85,
    tractor: 95,
    medium_truck: 135,
    heavy_truck: 180,
  },
};

// Runtime active economy config (hydrated from backend /api/economy so Admin changes apply live)
let activeEconomyConfig: EconomyConfig = cloneEconomyConfig(DEFAULT_ECONOMY_CONFIG);

export function cloneEconomyConfig(cfg: EconomyConfig): EconomyConfig {
  return {
    ...cfg,
    tollTariffs: { ...cfg.tollTariffs },
  };
}

export function sanitizeEconomyConfig(raw: unknown): EconomyConfig {
  const base = cloneEconomyConfig(DEFAULT_ECONOMY_CONFIG);
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  base.fuelPricePerLiterInr = Number(
    clampNum(r.fuelPricePerLiterInr, 2, 35, base.fuelPricePerLiterInr).toFixed(2)
  );
  base.quickServiceBaseInr = Math.round(
    clampNum(r.quickServiceBaseInr, 50, 1000, base.quickServiceBaseInr)
  );
  base.repairCostMultiplier = Number(
    clampNum(r.repairCostMultiplier, 0.3, 3.0, base.repairCostMultiplier).toFixed(2)
  );
  base.recoveryBaseFeeInr = Math.round(
    clampNum(r.recoveryBaseFeeInr, 100, 1500, base.recoveryBaseFeeInr)
  );
  base.trafficFineInr = Math.round(clampNum(r.trafficFineInr, 50, 2000, base.trafficFineInr));
  base.missionRewardMultiplier = Number(
    clampNum(r.missionRewardMultiplier, 0.5, 3.0, base.missionRewardMultiplier).toFixed(2)
  );
  base.maintenanceCostMultiplier = Number(
    clampNum(r.maintenanceCostMultiplier, 0.3, 2.5, base.maintenanceCostMultiplier).toFixed(2)
  );

  if (r.tollTariffs && typeof r.tollTariffs === 'object') {
    const t = r.tollTariffs as Record<string, unknown>;
    base.tollTariffs.jeep_4x4 = Math.round(clampNum(t.jeep_4x4, 15, 500, base.tollTariffs.jeep_4x4));
    base.tollTariffs.pickup_truck = Math.round(
      clampNum(t.pickup_truck, 20, 600, base.tollTariffs.pickup_truck)
    );
    base.tollTariffs.tractor = Math.round(clampNum(t.tractor, 20, 600, base.tollTariffs.tractor));
    base.tollTariffs.medium_truck = Math.round(
      clampNum(t.medium_truck, 30, 800, base.tollTariffs.medium_truck)
    );
    base.tollTariffs.heavy_truck = Math.round(
      clampNum(t.heavy_truck, 40, 1000, base.tollTariffs.heavy_truck)
    );
  }
  return base;
}

export function getActiveEconomyConfig(): EconomyConfig {
  return activeEconomyConfig;
}

export function setActiveEconomyConfig(next: Partial<EconomyConfig>): EconomyConfig {
  activeEconomyConfig = sanitizeEconomyConfig({
    ...activeEconomyConfig,
    ...next,
    tollTariffs: {
      ...activeEconomyConfig.tollTariffs,
      ...(next.tollTariffs ?? {}),
    },
  });
  return activeEconomyConfig;
}

/**
 * Class multiplier for repair labour/parts and recovery.
 * Keeps starter Jeep very affordable while scaling heavy commercial trucks fairly.
 */
export function getVehicleClassCostMultiplier(category: VehicleCategory): number {
  switch (category) {
    case 'offroad_bike':
    case 'adventure_moto':
      return 0.65;
    case 'classic_car':
    case 'rally_car':
    case 'street_car':
      return 0.92;
    case 'jeep_4x4':
      return 1.0;
    case 'pickup_truck':
      return 1.1;
    case 'tractor':
      return 1.15;
    case 'flatbed_truck':
      return 1.24;
    case 'recovery_truck':
      return 1.28;
    case 'log_truck':
      return 1.36;
    case 'cargo_truck':
    case 'monster_truck':
      return 1.42;
    default:
      return 1.0;
  }
}

/**
 * Realistic fuel consumption rate per vehicle class (relative to starter 2.8L Jeep).
 * Heavy commercial trucks burn more diesel per km, offset by their higher mission payloads.
 */
export function getVehicleFuelConsumptionMultiplier(category: VehicleCategory): number {
  switch (category) {
    case 'offroad_bike':
    case 'adventure_moto':
      return 0.36; // ~26-32 km/L motorcycle efficiency
    case 'classic_car':
      return 0.78;
    case 'rally_car':
    case 'street_car':
      return 0.92;
    case 'jeep_4x4':
      return 1.0; // ~9.5 km/L mixed Kerala driving
    case 'pickup_truck':
      return 1.15; // ~8.2 km/L
    case 'tractor':
      return 1.32; // ~7.0 km/L high-torque low-gear work
    case 'flatbed_truck':
      return 1.45; // ~6.4 km/L
    case 'recovery_truck':
      return 1.52; // ~6.0 km/L
    case 'log_truck':
      return 1.65; // ~5.5 km/L
    case 'cargo_truck':
    case 'monster_truck':
      return 1.78; // ~5.1 km/L
    default:
      return 1.0;
  }
}

/**
 * Effective fuel price per litre for a given tank capacity so full tanks stay in the
 * balanced ₹450-₹650 band even on 180L-210L commercial trucks (while respecting Admin fuel price).
 */
export function getEffectiveFuelPricePerLiter(
  fuelCapacityLiters = 68,
  cfg: EconomyConfig = activeEconomyConfig
): number {
  const baseRate = cfg.fuelPricePerLiterInr;
  if (fuelCapacityLiters <= 85) return baseRate;
  // Commercial bulk fleet diesel discount keeps a 210L full tank near ₹620-₹645 instead of ₹1,575
  const targetFullMultiplier = 1 + Math.min(0.26, ((fuelCapacityLiters - 68) / 142) * 0.25);
  const effectiveRate = (baseRate * 68 * targetFullMultiplier) / fuelCapacityLiters;
  return Number(Math.max(1.5, effectiveRate).toFixed(2));
}

export function calculateFuelPurchaseCost(
  liters: number,
  fuelCapacityLiters = 68,
  cfg: EconomyConfig = activeEconomyConfig
): number {
  const safeLiters = Math.max(0, liters);
  if (safeLiters < 0.1) return 0;
  const rate = getEffectiveFuelPricePerLiter(fuelCapacityLiters, cfg);
  return Math.max(10, Math.round(safeLiters * rate));
}

export function getTollTariffForCategory(
  category: VehicleCategory,
  cfg: EconomyConfig = activeEconomyConfig
): number {
  switch (category) {
    case 'offroad_bike':
    case 'adventure_moto':
      return Math.max(15, Math.round(cfg.tollTariffs.jeep_4x4 * 0.4));
    case 'classic_car':
    case 'rally_car':
    case 'street_car':
      return Math.max(25, Math.round(cfg.tollTariffs.jeep_4x4 * 0.85));
    case 'jeep_4x4':
      return cfg.tollTariffs.jeep_4x4;
    case 'pickup_truck':
      return cfg.tollTariffs.pickup_truck;
    case 'tractor':
      return cfg.tollTariffs.tractor;
    case 'flatbed_truck':
    case 'recovery_truck':
      return cfg.tollTariffs.medium_truck;
    case 'log_truck':
    case 'cargo_truck':
    case 'monster_truck':
      return cfg.tollTariffs.heavy_truck;
    default:
      return cfg.tollTariffs.jeep_4x4;
  }
}

export function getRecoveryFeeForCategory(
  category: VehicleCategory,
  cfg: EconomyConfig = activeEconomyConfig
): number {
  const mult = getVehicleClassCostMultiplier(category);
  return Math.round(cfg.recoveryBaseFeeInr * (0.85 + (mult - 1) * 1.45));
}

export interface BalancedRepairLineItem {
  key: RepairComponentKey;
  label: string;
  category: 'powertrain' | 'chassis' | 'suspension' | 'tyres';
  healthPct: number;
  statusText: string;
  partsCostInr: number;
  labourCostInr: number;
  costInr: number;
  needsRepair: boolean;
}

export interface BalancedRepairQuote {
  items: BalancedRepairLineItem[];
  partsSubtotalInr: number;
  labourSubtotalInr: number;
  totalCostInr: number;
  severityTier: 'pristine' | 'quick' | 'basic' | 'moderate' | 'heavy' | 'restoration';
  severityLabel: string;
  overallDamagePct: number;
}

/**
 * Balanced, component-level repair quote calculator (Phase 15 Part 5):
 * - Minor scratches/wear -> ₹150-₹350
 * - Basic repair -> ₹200-₹500
 * - Moderate repair -> ₹500-₹1,000
 * - Heavy repair -> ₹1,000-₹2,000
 * - Full total-wreck restoration -> ₹2,000-₹3,450 (depending on vehicle class)
 * Never charges full restoration price for minor damage!
 */
export function buildBalancedRepairQuote(
  components: VehicleComponentHealth,
  vehicleCategory: VehicleCategory = 'jeep_4x4',
  cfg: EconomyConfig = activeEconomyConfig
): BalancedRepairQuote {
  const wheelLabels = ['Front-Left (FL)', 'Front-Right (FR)', 'Rear-Left (RL)', 'Rear-Right (RR)'];
  const classMult = getVehicleClassCostMultiplier(vehicleCategory);
  const globalMult = cfg.repairCostMultiplier * cfg.maintenanceCostMultiplier;
  const combinedMult = classMult * globalMult;
  const items: BalancedRepairLineItem[] = [];

  // Calibrated component max costs (total of all 16 components at 0% health on Jeep ≈ ₹2,350, Heavy Cargo ≈ ₹3,320)
  const pushSystem = (
    key: RepairComponentKey,
    label: string,
    category: BalancedRepairLineItem['category'],
    health: number,
    jeepFullCostInr: number,
    warnText?: string
  ) => {
    const h = Math.round(clamp(health, 0, 100));
    const missing = 100 - h;
    const needsRepair = missing >= 3;
    const rawTotal = needsRepair
      ? Math.max(10, Math.round((missing / 100) * jeepFullCostInr * combinedMult))
      : 0;
    const partsCostInr = Math.round(rawTotal * 0.72);
    const labourCostInr = rawTotal - partsCostInr;
    items.push({
      key,
      label,
      category,
      healthPct: h,
      statusText:
        h >= 97
          ? 'Optimal'
          : warnText ?? (h < 35 ? 'Critical' : h < 70 ? 'Worn' : 'Minor Wear'),
      partsCostInr,
      labourCostInr,
      costInr: rawTotal,
      needsRepair,
    });
  };

  pushSystem(
    'engine',
    'Diesel Engine Block & Turbo',
    'powertrain',
    components.engine,
    470,
    components.engine < 15 ? 'Engine Failure' : components.engine < 55 ? 'Power Loss' : undefined
  );
  pushSystem(
    'radiator',
    'Radiator & Cooling Core',
    'powertrain',
    components.radiator,
    200,
    components.radiator < 55 ? 'Overheat Risk' : undefined
  );
  pushSystem(
    'transmission',
    'Gearbox & Transfer Case',
    'powertrain',
    components.transmission,
    310,
    components.transmission < 50 ? 'Rough Shifts' : undefined
  );
  pushSystem(
    'fuelTank',
    'Fuel Tank & Supply Lines',
    'powertrain',
    components.fuelTank,
    150,
    components.fuelTank < 75 ? 'Active Fuel Leak' : undefined
  );
  pushSystem(
    'brakes',
    'Disc Brakes & Hydraulics',
    'chassis',
    components.brakes,
    160,
    components.brakes < 55 ? 'Long Stopping' : undefined
  );
  pushSystem('body', 'Bodywork, Paint & Bullbar', 'chassis', components.body, 185);
  pushSystem(
    'headlight_left',
    'Left Headlight Assembly',
    'chassis',
    components.headlights.left,
    60,
    components.headlights.left < 30 ? 'Lamp Failed' : undefined
  );
  pushSystem(
    'headlight_right',
    'Right Headlight Assembly',
    'chassis',
    components.headlights.right,
    60,
    components.headlights.right < 30 ? 'Lamp Failed' : undefined
  );

  for (let i = 0; i < 4; i++) {
    const key = `suspension_${i}` as RepairComponentKey;
    pushSystem(
      key,
      `Suspension · ${wheelLabels[i]}`,
      'suspension',
      components.suspension[i],
      95,
      components.suspension[i] < 50 ? 'Bent / Soft Strut' : undefined
    );
  }

  for (let i = 0; i < 4; i++) {
    const t = components.tyres[i];
    const key = `tyre_${i}` as RepairComponentKey;
    const effectiveHealth = t.punctured
      ? Math.min(20, t.health)
      : Math.min(t.health, 100 - t.wear);
    const missing = 100 - effectiveHealth;
    const needsRepair = t.punctured || missing >= 5;
    // Basic puncture patch + reinflation: ₹150-₹280 per tyre depending on vehicle class & wear
    const rawTotal = !needsRepair
      ? 0
      : t.punctured
        ? Math.round((135 + (missing / 100) * 50) * combinedMult)
        : Math.max(18, Math.round((missing / 100) * 105 * combinedMult));
    const partsCostInr = Math.round(rawTotal * 0.7);
    const labourCostInr = rawTotal - partsCostInr;
    items.push({
      key,
      label: `Off-Road Tyre · ${wheelLabels[i]}`,
      category: 'tyres',
      healthPct: Math.round(effectiveHealth),
      statusText: t.punctured
        ? `PUNCTURED (${Math.round(t.pressurePsi)} PSI)`
        : t.wear > 65
          ? `Worn Tread (${Math.round(100 - t.wear)}%)`
          : `OK · ${Math.round(t.pressurePsi)} PSI`,
      partsCostInr,
      labourCostInr,
      costInr: rawTotal,
      needsRepair,
    });
  }

  const partsSubtotalInr = items.reduce((s, it) => s + it.partsCostInr, 0);
  const labourSubtotalInr = items.reduce((s, it) => s + it.labourCostInr, 0);
  const rawSum = partsSubtotalInr + labourSubtotalInr;

  const avgSusp =
    (components.suspension[0] +
      components.suspension[1] +
      components.suspension[2] +
      components.suspension[3]) /
    4;
  const avgTyre =
    components.tyres.reduce((acc, t) => acc + (t.punctured ? 18 : Math.min(t.health, 100 - t.wear)), 0) /
    4;
  const overallHealth =
    components.engine * 0.24 +
    components.transmission * 0.14 +
    components.radiator * 0.12 +
    components.brakes * 0.11 +
    components.body * 0.11 +
    components.fuelTank * 0.08 +
    avgSusp * 0.1 +
    avgTyre * 0.1;
  const overallDamagePct = Math.round(clamp(100 - overallHealth, 0, 100));

  // Add modest quick-service inspection labour only when damage is present
  const hasAnyDamage = rawSum > 0;
  const quickFee = hasAnyDamage ? Math.round(Math.min(cfg.quickServiceBaseInr * 0.45, 95)) : 0;
  const totalCostInr = hasAnyDamage ? Math.max(cfg.quickServiceBaseInr, rawSum + quickFee) : 0;

  let severityTier: BalancedRepairQuote['severityTier'] = 'pristine';
  let severityLabel = 'Optimal Condition';
  if (totalCostInr === 0) {
    severityTier = 'pristine';
    severityLabel = 'Optimal Condition';
  } else if (totalCostInr <= 350) {
    severityTier = 'quick';
    severityLabel = 'Quick Service';
  } else if (totalCostInr <= 550) {
    severityTier = 'basic';
    severityLabel = 'Basic Repair';
  } else if (totalCostInr <= 1050) {
    severityTier = 'moderate';
    severityLabel = 'Moderate Repair';
  } else if (totalCostInr <= 2000) {
    severityTier = 'heavy';
    severityLabel = 'Heavy Repair';
  } else {
    severityTier = 'restoration';
    severityLabel = 'Full Restoration';
  }

  return {
    items,
    partsSubtotalInr,
    labourSubtotalInr: labourSubtotalInr + quickFee,
    totalCostInr,
    severityTier,
    severityLabel,
    overallDamagePct,
  };
}

export interface MissionProfitProjection {
  missionId: string;
  routeLengthKm: number;
  grossBaseRewardInr: number;
  expectedCarefulBonusInr: number;
  expectedTimeBonusInr: number;
  grossPotentialInr: number;
  tollExpensesInr: number;
  estimatedFuelLiters: number;
  estimatedFuelCostInr: number;
  estimatedWearRepairInr: number;
  expectedNetProfitInr: number;
  profitMarginPct: number;
}

/**
 * Evaluates full Mission Profitability (Part 7):
 * Gross Reward - Tolls - Estimated Fuel - Estimated Mud/Off-Road Wear = Net Player Profit.
 */
export function calculateMissionProfitProjection(
  mission: MissionDefinition,
  vehicle: VehicleConfig,
  cfg: EconomyConfig = activeEconomyConfig
): MissionProfitProjection {
  let routeMeters = 0;
  for (let i = 0; i < mission.routeWaypoints.length - 1; i++) {
    const [ax, az] = mission.routeWaypoints[i];
    const [bx, bz] = mission.routeWaypoints[i + 1];
    routeMeters += Math.hypot(bx - ax, bz - az);
  }
  const routeLengthKm = Math.max(0.25, routeMeters / 1000);

  const grossBaseRewardInr = Math.round(mission.baseRewardInr * cfg.missionRewardMultiplier);
  const expectedCarefulBonusInr = Math.round(grossBaseRewardInr * 0.14);
  const expectedTimeBonusInr = Math.round(grossBaseRewardInr * 0.1);
  const grossPotentialInr = grossBaseRewardInr + expectedCarefulBonusInr + expectedTimeBonusInr;

  const tollFeePerPlaza = getTollTariffForCategory(vehicle.category, cfg);
  const tollExpensesInr = mission.tollPlazaIds.length * tollFeePerPlaza;

  // Estimate diesel burned along route (accounting for mud drag & cargo weight)
  const consMult = getVehicleFuelConsumptionMultiplier(vehicle.category);
  const loadFactor = 1 + (mission.cargoWeightKg / Math.max(1000, vehicle.cargoCapacityKg)) * 0.25;
  const mudFactor = mission.difficulty === 'Extreme' ? 1.45 : mission.difficulty === 'Hard' ? 1.3 : 1.18;
  // Base consumption in-game ~5.5 L/km scaled for 480m map gameplay feel
  const estimatedFuelLiters = Number((routeLengthKm * 6.5 * consMult * loadFactor * mudFactor).toFixed(1));
  const estimatedFuelCostInr = calculateFuelPurchaseCost(
    estimatedFuelLiters,
    vehicle.fuelCapacityLiters,
    cfg
  );

  // Modest expected mud/suspension wear for a careful run (~6%-14% wear)
  const diffWearBase =
    mission.difficulty === 'Extreme'
      ? 320
      : mission.difficulty === 'Hard'
        ? 250
        : mission.difficulty === 'Medium'
          ? 185
          : 120;
  const estimatedWearRepairInr = Math.round(
    diffWearBase *
      getVehicleClassCostMultiplier(vehicle.category) *
      cfg.repairCostMultiplier *
      cfg.maintenanceCostMultiplier
  );

  const expectedNetProfitInr =
    grossBaseRewardInr - tollExpensesInr - estimatedFuelCostInr - estimatedWearRepairInr;
  const profitMarginPct =
    grossBaseRewardInr > 0
      ? Math.round((expectedNetProfitInr / grossBaseRewardInr) * 100)
      : 0;

  return {
    missionId: mission.id,
    routeLengthKm: Number(routeLengthKm.toFixed(2)),
    grossBaseRewardInr,
    expectedCarefulBonusInr,
    expectedTimeBonusInr,
    grossPotentialInr,
    tollExpensesInr,
    estimatedFuelLiters,
    estimatedFuelCostInr,
    estimatedWearRepairInr,
    expectedNetProfitInr,
    profitMarginPct,
  };
}

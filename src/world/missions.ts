import type { CargoTypeId } from '../types/game';
import { sampleTerrainSurface } from './terrain';
import { TOLL_PLAZAS } from './tollSystem';

export type MissionDifficulty = 'Easy' | 'Medium' | 'Hard' | 'Extreme';

export interface CargoTypeMetadata {
  id: CargoTypeId;
  name: string;
  unitLabel: string;
  fragility: number; // 0.5 = rugged, 1.5 = fragile
  centerOfMassBoostM: number;
  colorHex: string;
}

export const CARGO_TYPE_CATALOG: Record<CargoTypeId, CargoTypeMetadata> = {
  wooden_logs: {
    id: 'wooden_logs',
    name: 'Malabar Teak Wooden Logs',
    unitLabel: 'Timber Bundle',
    fragility: 0.7,
    centerOfMassBoostM: 0.34,
    colorHex: '#6b4423',
  },
  cement_bags: {
    id: 'cement_bags',
    name: 'Portland Cement Bags',
    unitLabel: '24-Bag Pallet',
    fragility: 0.9,
    centerOfMassBoostM: 0.24,
    colorHex: '#94a3b8',
  },
  construction_materials: {
    id: 'construction_materials',
    name: 'Laterite Blocks & Steel Rods',
    unitLabel: 'Site Load',
    fragility: 0.75,
    centerOfMassBoostM: 0.26,
    colorHex: '#b45309',
  },
  agricultural_products: {
    id: 'agricultural_products',
    name: 'Rubber Sheets & Paddy Sacks',
    unitLabel: 'Farm Harvest',
    fragility: 1.0,
    centerOfMassBoostM: 0.28,
    colorHex: '#d97706',
  },
  fuel_barrels: {
    id: 'fuel_barrels',
    name: 'Diesel Fuel Barrels',
    unitLabel: '6× 200L Drums',
    fragility: 1.35,
    centerOfMassBoostM: 0.32,
    colorHex: '#dc2626',
  },
  machinery: {
    id: 'machinery',
    name: 'Quarry Generator & Pump Unit',
    unitLabel: 'Heavy Machinery',
    fragility: 1.15,
    centerOfMassBoostM: 0.38,
    colorHex: '#eab308',
  },
  food_supplies: {
    id: 'food_supplies',
    name: 'Village Market Ration Crates',
    unitLabel: 'Emergency Crates',
    fragility: 1.25,
    centerOfMassBoostM: 0.22,
    colorHex: '#15803d',
  },
};

export interface MissionDefinition {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  description: string;
  difficulty: MissionDifficulty;
  cargoType: CargoTypeId;
  cargoWeightKg: number;
  requiresTrailer: boolean;
  recommendedVehicleIds: string[];
  requiredLevel: number;
  pickup: { name: string; x: number; z: number; radius: number };
  delivery: { name: string; x: number; z: number; radius: number };
  /** Ordered GPS route from pickup through mandatory muddy sections (and highway tolls where applicable) to delivery */
  routeWaypoints: ReadonlyArray<readonly [number, number]>;
  muddySectionName: string;
  usesTollHighway: boolean;
  tollPlazaIds: string[];
  timeLimitSec: number;
  baseRewardInr: number;
  xpReward: number;
  reputationReward: number;
}

export const PHASE14_MISSIONS: MissionDefinition[] = [
  {
    id: 'm01-village-supplies',
    number: 1,
    title: 'Village Supplies Run',
    subtitle: 'Market rations via muddy village backroad',
    description:
      'Collect urgent food supply crates from Kavu Angadi Market and navigate the rain-rutted paddy mud track to Kavu Village Square.',
    difficulty: 'Easy',
    cargoType: 'food_supplies',
    cargoWeightKg: 520,
    requiresTrailer: false,
    recommendedVehicleIds: ['malabar-4x4-mk1', 'wayanad-pickup-4x4'],
    requiredLevel: 1,
    pickup: { name: 'Kavu Angadi Market Depot', x: -56, z: 36, radius: 11 },
    delivery: { name: 'Kavu Village Square Tea Depot', x: 0, z: 12, radius: 11 },
    routeWaypoints: [
      [-56, 36],
      [-45, 22],
      [0, 12],
      [0, -18],
      [24, -26],
      [44, -40],
      [24, -26],
      [0, -18],
      [0, 12],
    ],
    muddySectionName: 'Paddy & Plantation Mud Road',
    usesTollHighway: false,
    tollPlazaIds: [],
    timeLimitSec: 210,
    baseRewardInr: 4200,
    xpReward: 140,
    reputationReward: 6,
  },
  {
    id: 'm02-rubber-plantation',
    number: 2,
    title: 'Rubber Plantation Delivery',
    subtitle: 'NH-66 East Toll + Forest Mud Trail',
    description:
      'Haul processed rubber sheets from Eastern Rubber Plantation down the muddy forest off-road trail, then cross Ghats NH-66 East Toll Plaza to Kavu Square.',
    difficulty: 'Easy',
    cargoType: 'agricultural_products',
    cargoWeightKg: 780,
    requiresTrailer: false,
    recommendedVehicleIds: ['malabar-4x4-mk1', 'wayanad-pickup-4x4'],
    requiredLevel: 1,
    pickup: { name: 'Eastern Rubber Estate Shed', x: 148, z: 36, radius: 12 },
    delivery: { name: 'SH-17 Collection Centre', x: 0, z: 44, radius: 12 },
    routeWaypoints: [
      [148, 36],
      [132, -8],
      [118, -36],
      [132, -8],
      [148, 36],
      [126, 68],
      [84, 68],
      [0, 68],
      [0, 44],
    ],
    muddySectionName: 'Forest Monsoon Off-Road Mud Hole',
    usesTollHighway: true,
    tollPlazaIds: ['toll-nh-east'],
    timeLimitSec: 260,
    baseRewardInr: 5600,
    xpReward: 190,
    reputationReward: 8,
  },
  {
    id: 'm03-timber-transport',
    number: 3,
    title: 'Timber Transportation',
    subtitle: 'Deep Paddy Mud Bog + NH-66 Highway',
    description:
      'Load felled teak logs near Monsoon Creek Timber Yard, winch or crawl through the Paddy Mud Bog, and deliver to the Western Highway Lumber Depot past West Toll Plaza.',
    difficulty: 'Medium',
    cargoType: 'wooden_logs',
    cargoWeightKg: 1450,
    requiresTrailer: true,
    recommendedVehicleIds: ['sahya-log-carrier', 'kochi-flatbed', 'wayanad-pickup-4x4'],
    requiredLevel: 1,
    pickup: { name: 'Creekside Timber Yard', x: 92, z: -74, radius: 12 },
    delivery: { name: 'NH-66 West Lumber Yard', x: -148, z: 68, radius: 13 },
    routeWaypoints: [
      [92, -74],
      [76, -58],
      [56, -48],
      [44, -40],
      [24, -26],
      [0, -18],
      [0, 12],
      [0, 68],
      [-64, 68],
      [-112, 68],
      [-148, 68],
    ],
    muddySectionName: 'Paddy Mud Bog Main Corridor',
    usesTollHighway: true,
    tollPlazaIds: ['toll-nh-west'],
    timeLimitSec: 320,
    baseRewardInr: 7800,
    xpReward: 260,
    reputationReward: 10,
  },
  {
    id: 'm04-hill-construction',
    number: 4,
    title: 'Hill Construction Haul',
    subtitle: 'Cement & laterite blocks up Mud + Quarry climb',
    description:
      'Pick up heavy cement bags from NH-66 West Depot, pass Malabar West Toll Plaza, ford the muddy river-side dip, and climb to the Red Laterite Quarry construction site.',
    difficulty: 'Medium',
    cargoType: 'cement_bags',
    cargoWeightKg: 1650,
    requiresTrailer: false,
    recommendedVehicleIds: ['kochi-flatbed', 'wayanad-pickup-4x4', 'malabar-heavy-cargo'],
    requiredLevel: 1,
    pickup: { name: 'NH-66 West Cement Godown', x: -158, z: 68, radius: 13 },
    delivery: { name: 'Laterite Quarry Construction Zone', x: -74, z: -36, radius: 13 },
    routeWaypoints: [
      [-158, 68],
      [-112, 68],
      [-64, 68],
      [0, 68],
      [0, 12],
      [0, -18],
      [10, -52],
      [8, -84],
      [-14, -84],
      [-36, -82],
      [-74, -82],
      [-74, -36],
    ],
    muddySectionName: 'Monsoon Creek River-Side Mud Dip',
    usesTollHighway: true,
    tollPlazaIds: ['toll-nh-west'],
    timeLimitSec: 330,
    baseRewardInr: 8400,
    xpReward: 280,
    reputationReward: 11,
  },
  {
    id: 'm05-fuel-delivery',
    number: 5,
    title: 'Fuel Barrel Delivery',
    subtitle: 'Fragile diesel drums via mud road to Plantation',
    description:
      'Transport pressurized diesel fuel barrels from Kavu Fuel Station across the flooded Plantation Mud Road without tipping or damaging the barrels.',
    difficulty: 'Medium',
    cargoType: 'fuel_barrels',
    cargoWeightKg: 1150,
    requiresTrailer: false,
    recommendedVehicleIds: ['wayanad-pickup-4x4', 'kochi-flatbed', 'malabar-4x4-mk1'],
    requiredLevel: 1,
    pickup: { name: 'Kavu Fuel Station', x: -26, z: 10, radius: 12 },
    delivery: { name: 'East Plantation Generator Shed', x: 148, z: 36, radius: 12 },
    routeWaypoints: [
      [-26, 10],
      [0, 12],
      [0, -18],
      [24, -26],
      [56, -48],
      [92, -74],
      [118, -36],
      [132, -8],
      [148, 36],
    ],
    muddySectionName: 'Paddy Mud Bog & Forest Mud Trail',
    usesTollHighway: false,
    tollPlazaIds: [],
    timeLimitSec: 300,
    baseRewardInr: 8900,
    xpReward: 310,
    reputationReward: 12,
  },
  {
    id: 'm06-tractor-farming',
    number: 6,
    title: 'Tractor Farming Supply',
    subtitle: 'Agricultural trailer run through Paddy Bog',
    description:
      'Hitch a loaded agricultural trailer of paddy sacks and fertilizer, pull through deep waterlogged clay in 4L, and deliver to Kavu Angadi Market.',
    difficulty: 'Medium',
    cargoType: 'agricultural_products',
    cargoWeightKg: 1550,
    requiresTrailer: true,
    recommendedVehicleIds: ['kuttanad-tractor', 'wayanad-pickup-4x4', 'malabar-4x4-mk1'],
    requiredLevel: 2,
    pickup: { name: 'Kuttanad Paddy Collection Point', x: 58, z: 24, radius: 13 },
    delivery: { name: 'Kavu Angadi Market Depot', x: -56, z: 36, radius: 12 },
    routeWaypoints: [
      [58, 24],
      [44, -18],
      [56, -48],
      [24, -26],
      [0, -18],
      [0, 12],
      [-45, 22],
      [-56, 36],
    ],
    muddySectionName: 'Kuttanad Paddy Mud Bog',
    usesTollHighway: false,
    tollPlazaIds: [],
    timeLimitSec: 290,
    baseRewardInr: 9200,
    xpReward: 330,
    reputationReward: 12,
  },
  {
    id: 'm07-river-crossing',
    number: 7,
    title: 'Monsoon River Crossing',
    subtitle: 'Creek mud banks + water ford to Granite Lookout',
    description:
      'Deliver heavy quarry machinery from Village Repair Garage across the muddy river-side trail and Monsoon Creek ford up to Granite Crest Lookout.',
    difficulty: 'Hard',
    cargoType: 'machinery',
    cargoWeightKg: 1850,
    requiresTrailer: false,
    recommendedVehicleIds: ['ghats-recovery', 'kochi-flatbed', 'malabar-heavy-cargo'],
    requiredLevel: 2,
    pickup: { name: 'Kavu 4x4 Repair Garage', x: 20, z: 6, radius: 12 },
    delivery: { name: 'Granite Crest Lookout Pad', x: -78, z: -138, radius: 14 },
    routeWaypoints: [
      [20, 6],
      [0, -18],
      [8, -36],
      [8, -84],
      [-14, -84],
      [-36, -82],
      [-82, -82],
      [-92, -92],
      [-86, -118],
      [-78, -138],
    ],
    muddySectionName: 'North Village Mud Patch & Creek Bank Mud',
    usesTollHighway: false,
    tollPlazaIds: [],
    timeLimitSec: 340,
    baseRewardInr: 11200,
    xpReward: 400,
    reputationReward: 15,
  },
  {
    id: 'm08-heavy-recovery',
    number: 8,
    title: 'Heavy Vehicle Recovery',
    subtitle: 'Tow breakdown machinery out of Deep Forest Mud',
    description:
      'Drive from NH-66 East via Ghats Toll Plaza into the Deep Forest Mud Hole to recover a stalled pump unit on trailer and haul it back to Kavu Repair Garage.',
    difficulty: 'Hard',
    cargoType: 'machinery',
    cargoWeightKg: 2100,
    requiresTrailer: true,
    recommendedVehicleIds: ['ghats-recovery', 'kuttanad-tractor', 'sahya-log-carrier'],
    requiredLevel: 3,
    pickup: { name: 'Forest Mud Recovery Site', x: 118, z: -36, radius: 14 },
    delivery: { name: 'Kavu 4x4 Repair Garage', x: 20, z: 6, radius: 12 },
    routeWaypoints: [
      [118, -36],
      [132, -8],
      [148, 36],
      [126, 68],
      [84, 68],
      [0, 68],
      [0, 12],
      [20, 6],
    ],
    muddySectionName: 'Deep Forest Mud Bog',
    usesTollHighway: true,
    tollPlazaIds: ['toll-nh-east'],
    timeLimitSec: 350,
    baseRewardInr: 12800,
    xpReward: 460,
    reputationReward: 18,
  },
  {
    id: 'm09-mountain-convoy',
    number: 9,
    title: 'Mountain Highway Convoy',
    subtitle: 'Full NH-66 Dual Toll + Mud Bog + Ghat Ascent',
    description:
      'Cross both NH-66 Toll Plazas from East to West, drop into the Paddy Mud Bog bypass, and ascend the Granite Mountain Ghat with structural steel & blocks.',
    difficulty: 'Extreme',
    cargoType: 'construction_materials',
    cargoWeightKg: 2650,
    requiresTrailer: true,
    recommendedVehicleIds: ['malabar-heavy-cargo', 'sahya-log-carrier', 'kochi-flatbed'],
    requiredLevel: 4,
    pickup: { name: 'NH-66 East Freight Terminal', x: 158, z: 68, radius: 13 },
    delivery: { name: 'Granite Crest Mountain Base', x: -78, z: -138, radius: 14 },
    routeWaypoints: [
      [158, 68],
      [126, 68],
      [84, 68],
      [0, 68],
      [-64, 68],
      [-112, 68],
      [-64, 68],
      [-56, 36],
      [0, 12],
      [0, -18],
      [56, -48],
      [92, -74],
      [8, -84],
      [-36, -82],
      [-88, -92],
      [-78, -138],
    ],
    muddySectionName: 'Paddy Mud Bog & River-Side Mud',
    usesTollHighway: true,
    tollPlazaIds: ['toll-nh-east', 'toll-nh-west'],
    timeLimitSec: 460,
    baseRewardInr: 16500,
    xpReward: 620,
    reputationReward: 24,
  },
  {
    id: 'm10-emergency-delivery',
    number: 10,
    title: 'Monsoon Emergency Delivery',
    subtitle: 'Timed NH-66 Express + Deep Mud Relief Run',
    description:
      'Race emergency food & medical supplies from NH-66 West through Malabar Toll Plaza, obey highway signals, and power through the Paddy Mud Bog to Creekside Village.',
    difficulty: 'Extreme',
    cargoType: 'food_supplies',
    cargoWeightKg: 1200,
    requiresTrailer: false,
    recommendedVehicleIds: ['wayanad-pickup-4x4', 'malabar-4x4-mk1', 'ghats-recovery'],
    requiredLevel: 3,
    pickup: { name: 'NH-66 West Relief Staging', x: -162, z: 68, radius: 13 },
    delivery: { name: 'Creekside Relief Camp', x: 92, z: -74, radius: 13 },
    routeWaypoints: [
      [-162, 68],
      [-112, 68],
      [-64, 68],
      [0, 68],
      [0, 12],
      [0, -18],
      [24, -26],
      [56, -48],
      [76, -58],
      [92, -74],
    ],
    muddySectionName: 'Paddy Mud Bog Express Crossing',
    usesTollHighway: true,
    tollPlazaIds: ['toll-nh-west'],
    timeLimitSec: 250,
    baseRewardInr: 14800,
    xpReward: 550,
    reputationReward: 22,
  },
];

export interface MissionRouteValidationResult {
  missionId: string;
  valid: boolean;
  totalLengthM: number;
  mudLengthM: number;
  deepMudLengthM: number;
  wetSoilLengthM: number;
  crossedTollPlazas: string[];
  errors: string[];
}

/**
 * Programmatic Mission Route Validator (Part 4 requirement):
 * Samples real terrain surface physics every 3 meters along the mission route to verify
 * every playable mission genuinely traverses real mud/deep_mud terrain.
 */
export function validateMissionRoute(mission: MissionDefinition): MissionRouteValidationResult {
  const pts = mission.routeWaypoints;
  const stepM = 3.0;
  let totalLengthM = 0;
  let mudLengthM = 0;
  let deepMudLengthM = 0;
  let wetSoilLengthM = 0;
  const crossedTollSet = new Set<string>();
  const errors: string[] = [];

  if (pts.length < 2) {
    errors.push('Mission route requires at least 2 waypoints.');
  }

  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    totalLengthM += segLen;
    const steps = Math.max(1, Math.ceil(segLen / stepM));
    const ds = segLen / steps;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const x = ax + (bx - ax) * t;
      const z = az + (bz - az) * t;
      const sample = sampleTerrainSurface(x, z, 0.15);

      if (sample.surface === 'deep_mud') {
        deepMudLengthM += ds;
        mudLengthM += ds;
      } else if (sample.surface === 'mud') {
        mudLengthM += ds;
      } else if (sample.surface === 'wet_soil') {
        wetSoilLengthM += ds;
      }

      for (const plaza of TOLL_PLAZAS) {
        if (Math.abs(x - plaza.x) < 10 && Math.abs(z - plaza.z) < 8) {
          crossedTollSet.add(plaza.id);
        }
      }
    }
  }

  if (mudLengthM < 12) {
    errors.push(
      `Route mud segment is only ${mudLengthM.toFixed(1)}m (minimum 12m real mud/deep_mud required).`
    );
  }

  if (mission.usesTollHighway) {
    for (const expectedToll of mission.tollPlazaIds) {
      if (!crossedTollSet.has(expectedToll)) {
        errors.push(`Route marked usesTollHighway but does not pass toll plaza "${expectedToll}".`);
      }
    }
  }

  return {
    missionId: mission.id,
    valid: errors.length === 0,
    totalLengthM: Math.round(totalLengthM),
    mudLengthM: Math.round(mudLengthM),
    deepMudLengthM: Math.round(deepMudLengthM),
    wetSoilLengthM: Math.round(wetSoilLengthM),
    crossedTollPlazas: Array.from(crossedTollSet),
    errors,
  };
}

export const MISSION_VALIDATION_REPORTS: MissionRouteValidationResult[] =
  PHASE14_MISSIONS.map(validateMissionRoute);

export const VALIDATED_MISSIONS: MissionDefinition[] = PHASE14_MISSIONS.filter((_, idx) =>
  MISSION_VALIDATION_REPORTS[idx].valid
);

export function getMissionById(id: string): MissionDefinition | undefined {
  return PHASE14_MISSIONS.find((m) => m.id === id);
}

export function getLevelFromXp(xp: number): number {
  if (xp >= 2800) return 5;
  if (xp >= 1700) return 4;
  if (xp >= 950) return 3;
  if (xp >= 400) return 2;
  return 1;
}

export function getNextLevelXpThreshold(level: number): number {
  switch (level) {
    case 1:
      return 400;
    case 2:
      return 950;
    case 3:
      return 1700;
    case 4:
      return 2800;
    default:
      return 4500;
  }
}

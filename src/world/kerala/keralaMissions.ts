/**
 * MUDLANDS – PHASE 16: PROJECT KERALA
 * Kerala-Scale Inter-District Cargo Mission Preparation
 *
 * Preserves all 10 existing MUD-01 Village Valley missions untouched in src/world/missions.ts,
 * while preparing 7 real-geography Kerala inter-district cargo corridors linking all 14 districts.
 * Explicitly distinguishes real imported OSM highway corridors from custom game-created
 * off-road mud delivery spurs.
 */

import type { CargoTypeId, VehicleCategory } from '../../types/game';

export interface KeralaCorridorMissionTemplate {
  id: string;
  code: string;
  title: string;
  originDistrictId: string;
  destinationDistrictId: string;
  originTown: string;
  originLatLon: [number, number];
  destinationTown: string;
  destinationLatLon: [number, number];
  cargoType: CargoTypeId;
  cargoWeightKg: number;
  recommendedCategories: VehicleCategory[];
  realHighwayCorridor: string;
  mudOffroadSpurNote: string; // Clearly labeled game-created off-road trail requirement
  estimatedDistanceKm: number;
  baseRewardInr: number;
  xpReward: number;
  difficulty: 'easy' | 'medium' | 'hard' | 'expert';
  dataOrigin: 'real_osm_corridor_plus_game_mud_spur';
}

export const KERALA_INTERDISTRICT_MISSIONS: KeralaCorridorMissionTemplate[] = [
  {
    id: 'kl-corridor-01',
    code: 'KL-NORTH-01',
    title: 'North Malabar Laterite & Timber Run',
    originDistrictId: 'kasaragod',
    destinationDistrictId: 'kannur',
    originTown: 'Kasaragod',
    originLatLon: [12.4996, 74.9869],
    destinationTown: 'Kannur',
    destinationLatLon: [11.8745, 75.3704],
    cargoType: 'wooden_logs',
    cargoWeightKg: 1450,
    recommendedCategories: ['log_truck', 'pickup_truck', 'jeep_4x4'],
    realHighwayCorridor: 'NH 66 (Kasaragod – Kanhangad – Payyanur – Kannur)',
    mudOffroadSpurNote: 'Game-created wet laterite quarry approach at destination yard.',
    estimatedDistanceKm: 92,
    baseRewardInr: 14800,
    xpReward: 420,
    difficulty: 'medium',
    dataOrigin: 'real_osm_corridor_plus_game_mud_spur',
  },
  {
    id: 'kl-corridor-02',
    code: 'KL-GHAT-02',
    title: 'Thamarassery Churam Spice & Coffee Ascent',
    originDistrictId: 'kozhikode',
    destinationDistrictId: 'wayanad',
    originTown: 'Kozhikode',
    originLatLon: [11.2588, 75.7804],
    destinationTown: 'Kalpetta',
    destinationLatLon: [11.6085, 76.0844],
    cargoType: 'agricultural_products',
    cargoWeightKg: 1200,
    recommendedCategories: ['jeep_4x4', 'pickup_truck', 'cargo_truck'],
    realHighwayCorridor: 'NH 766 (Kozhikode – Thamarassery – Lakkidi Hairpins – Kalpetta)',
    mudOffroadSpurNote: 'Game-created monsoon coffee estate mud trail above Kalpetta.',
    estimatedDistanceKm: 74,
    baseRewardInr: 16500,
    xpReward: 490,
    difficulty: 'hard',
    dataOrigin: 'real_osm_corridor_plus_game_mud_spur',
  },
  {
    id: 'kl-corridor-03',
    code: 'KL-MALABAR-03',
    title: 'Nilambur Teak & Malabar Fuel Haul',
    originDistrictId: 'malappuram',
    destinationDistrictId: 'palakkad',
    originTown: 'Malappuram',
    originLatLon: [11.051, 76.0711],
    destinationTown: 'Palakkad',
    destinationLatLon: [10.7867, 76.6548],
    cargoType: 'fuel_barrels',
    cargoWeightKg: 1600,
    recommendedCategories: ['flatbed_truck', 'cargo_truck', 'pickup_truck'],
    realHighwayCorridor: 'NH 966 (Malappuram – Perinthalmanna – Mannarkkad – Palakkad)',
    mudOffroadSpurNote: 'Game-created irrigated paddy bund off-road depot near Palakkad Gap.',
    estimatedDistanceKm: 98,
    baseRewardInr: 15900,
    xpReward: 460,
    difficulty: 'medium',
    dataOrigin: 'real_osm_corridor_plus_game_mud_spur',
  },
  {
    id: 'kl-corridor-04',
    code: 'KL-CENTRAL-04',
    title: 'Thrissur–Kochi Port Machinery Convoy',
    originDistrictId: 'thrissur',
    destinationDistrictId: 'ernakulam',
    originTown: 'Thrissur',
    originLatLon: [10.5276, 76.2144],
    destinationTown: 'Kochi',
    destinationLatLon: [9.9312, 76.2673],
    cargoType: 'machinery',
    cargoWeightKg: 2100,
    recommendedCategories: ['flatbed_truck', 'recovery_truck', 'cargo_truck'],
    realHighwayCorridor: 'NH 544 (Thrissur – Chalakudy – Angamaly – Aluva – Kochi)',
    mudOffroadSpurNote: 'Game-created Periyar riverside shipyard mud staging lane.',
    estimatedDistanceKm: 78,
    baseRewardInr: 17200,
    xpReward: 510,
    difficulty: 'medium',
    dataOrigin: 'real_osm_corridor_plus_game_mud_spur',
  },
  {
    id: 'kl-corridor-05',
    code: 'KL-HIGHRANGE-05',
    title: 'Idukki High-Range Tea Estate Emergency Supply',
    originDistrictId: 'ernakulam',
    destinationDistrictId: 'idukki',
    originTown: 'Kochi',
    originLatLon: [9.9312, 76.2673],
    destinationTown: 'Painavu',
    destinationLatLon: [9.852, 76.9445],
    cargoType: 'construction_materials',
    cargoWeightKg: 1850,
    recommendedCategories: ['jeep_4x4', 'recovery_truck', 'pickup_truck'],
    realHighwayCorridor: 'NH 85 / SH 33 (Kochi – Muvattupuzha – Thodupuzha – Painavu High Ranges)',
    mudOffroadSpurNote: 'Game-created misty Western Ghats steep clay ridge switchback.',
    estimatedDistanceKm: 112,
    baseRewardInr: 22400,
    xpReward: 680,
    difficulty: 'expert',
    dataOrigin: 'real_osm_corridor_plus_game_mud_spur',
  },
  {
    id: 'kl-corridor-06',
    code: 'KL-BACKWATER-06',
    title: 'Kottayam Rubber to Kuttanad Canal Bund',
    originDistrictId: 'kottayam',
    destinationDistrictId: 'alappuzha',
    originTown: 'Kottayam',
    originLatLon: [9.5916, 76.5222],
    destinationTown: 'Alappuzha',
    destinationLatLon: [9.4981, 76.3388],
    cargoType: 'agricultural_products',
    cargoWeightKg: 1100,
    recommendedCategories: ['pickup_truck', 'jeep_4x4', 'tractor'],
    realHighwayCorridor: 'SH 11 / AC Road (Kottayam – Changanassery – Kuttanad – Alappuzha)',
    mudOffroadSpurNote: 'Game-created waterlogged Kuttanad canal embankment mud crossing.',
    estimatedDistanceKm: 48,
    baseRewardInr: 12400,
    xpReward: 360,
    difficulty: 'easy',
    dataOrigin: 'real_osm_corridor_plus_game_mud_spur',
  },
  {
    id: 'kl-corridor-07',
    code: 'KL-SOUTH-07',
    title: 'Pamba Forest to Capital NH-66 Express',
    originDistrictId: 'pathanamthitta',
    destinationDistrictId: 'thiruvananthapuram',
    originTown: 'Pathanamthitta',
    originLatLon: [9.2648, 76.787],
    destinationTown: 'Thiruvananthapuram',
    destinationLatLon: [8.5241, 76.9366],
    cargoType: 'food_supplies',
    cargoWeightKg: 1500,
    recommendedCategories: ['cargo_truck', 'pickup_truck', 'jeep_4x4'],
    realHighwayCorridor: 'SH 1 MC Road / NH 66 via Kollam to Thiruvananthapuram',
    mudOffroadSpurNote: 'Game-created forested rubber-plantation mud trail outside Pathanamthitta.',
    estimatedDistanceKm: 118,
    baseRewardInr: 19600,
    xpReward: 590,
    difficulty: 'hard',
    dataOrigin: 'real_osm_corridor_plus_game_mud_spur',
  },
];

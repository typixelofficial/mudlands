/**
 * MUDLANDS – PHASE 17: COOPERATIVE MULTIPLAYER MISSIONS
 *
 * All 8 cooperative mission types anchored strictly to REAL implemented playable
 * regions & coordinates (MUD-01 Village Valley core + Kerala continuous world corridors).
 * Rewards and completion proximity are validated exclusively on the server.
 */

import type { CoopMissionDefinition, CoopMissionRole } from '../network/multiplayerTypes';
import { latLonToKeralaWorldXZ, keralaWorldXZToLatLon } from './kerala/projection';

function mud01Pt(name: string, x: number, z: number, radiusM = 16) {
  const { lat, lon } = keralaWorldXZToLatLon(x, z);
  return { name, worldX: x, worldZ: z, lat, lon, radiusM };
}

function keralaGeoPt(name: string, lat: number, lon: number, radiusM = 35) {
  const { x, z } = latLonToKeralaWorldXZ(lat, lon);
  return { name, worldX: Math.round(x), worldZ: Math.round(z), lat, lon, radiusM };
}

export const COOP_ROLE_META: Record<
  CoopMissionRole,
  { label: string; shortLabel: string; bonusPct: number; desc: string }
> = {
  lead_hauler: {
    label: 'Lead Hauler',
    shortLabel: 'Lead',
    bonusPct: 15,
    desc: 'Sets convoy pace, loads primary cargo, and leads road/mud navigation.',
  },
  heavy_support: {
    label: 'Heavy Cargo Support',
    shortLabel: 'Cargo',
    bonusPct: 12,
    desc: 'Carries secondary tonnage and stabilizes group delivery throughput.',
  },
  escort_scout: {
    label: 'Route Scout & Escort',
    shortLabel: 'Scout',
    bonusPct: 10,
    desc: 'Checks mud depth, steep grades, traffic signals, and hazards ahead.',
  },
  recovery_rig: {
    label: 'Winch & Recovery Rig',
    shortLabel: 'Recovery',
    bonusPct: 15,
    desc: 'Provides roadside winch recovery and field damage repair to convoy rigs.',
  },
};

export const COOP_MISSIONS_CATALOG: CoopMissionDefinition[] = [
  {
    id: 'coop-01-group-cargo',
    type: 'group_cargo',
    title: 'Kavu Angadi Group Cargo Convoy',
    subtitle: 'Synchronized multi-vehicle village market freight run',
    description:
      'Form a 2–6 driver freight convoy from Kavu Angadi Market Depot through the muddy river-side trail to the NH-66 Logistics Yard.',
    playableArea: 'mud01_valley',
    playableAreaLabel: 'MUD-01 Village Valley (Full Handcrafted Hub)',
    minPlayers: 1,
    maxPlayers: 6,
    cargoType: 'food_supplies',
    cargoWeightKg: 680,
    pickup: mud01Pt('Kavu Angadi Market Depot', -56, 36, 18),
    delivery: mud01Pt('NH-66 East Logistics Yard', 128, -94, 20),
    timeLimitSec: 420,
    baseRewardPerPlayerInr: 4200,
    convoyBonusPerExtraMemberInr: 750,
    xpReward: 240,
    recommendedRoles: ['lead_hauler', 'heavy_support', 'escort_scout'],
    difficulty: 'Medium',
  },
  {
    id: 'coop-02-heavy-recovery',
    type: 'heavy_recovery',
    title: 'Monsoon Creek Heavy Vehicle Recovery',
    subtitle: 'Coordinated mud-pit extraction & service depot tow',
    description:
      'Stage at the East Mud Creek Crossing, assist convoy rigs across the deep clay ford, and return safely to the Village Service Garage.',
    playableArea: 'mud01_valley',
    playableAreaLabel: 'MUD-01 Village Valley (Full Handcrafted Hub)',
    minPlayers: 1,
    maxPlayers: 4,
    cargoType: 'machinery',
    cargoWeightKg: 1150,
    pickup: mud01Pt('Deep Mud Creek Crossing', 44, -40, 20),
    delivery: mud01Pt('Kavu Service & Recovery Garage', 16, 28, 18),
    timeLimitSec: 390,
    baseRewardPerPlayerInr: 4900,
    convoyBonusPerExtraMemberInr: 900,
    xpReward: 290,
    recommendedRoles: ['recovery_rig', 'lead_hauler', 'escort_scout'],
    difficulty: 'Hard',
  },
  {
    id: 'coop-03-mountain-convoy',
    type: 'mountain_convoy',
    title: 'Thamarassery Ridge Mountain Convoy',
    subtitle: 'High-elevation climb from MUD-01 to Wayanad Ghat staging',
    description:
      'Drive together from the Kozhikode Foothills staging depot into the steep rubber-hill mountain ridge trail using 4L & diff-lock coordination.',
    playableArea: 'mud01_valley',
    playableAreaLabel: 'MUD-01 Village Valley Ridge Trail',
    minPlayers: 1,
    maxPlayers: 6,
    cargoType: 'agricultural_products',
    cargoWeightKg: 890,
    pickup: mud01Pt('Kavu Village Square Staging', 0, 14, 18),
    delivery: mud01Pt('North Hill Plantation Overlook', -88, -118, 22),
    timeLimitSec: 450,
    baseRewardPerPlayerInr: 5400,
    convoyBonusPerExtraMemberInr: 950,
    xpReward: 320,
    recommendedRoles: ['lead_hauler', 'escort_scout', 'recovery_rig'],
    difficulty: 'Hard',
  },
  {
    id: 'coop-04-plantation-supply',
    type: 'plantation_supply',
    title: 'Malabar Spice & Rubber Plantation Delivery',
    subtitle: 'Narrow estate mud tracks & wet laterite switchbacks',
    description:
      'Collect fertilizer and rubber-processing drums from the Fuel Hub and deliver across narrow plantation tracks without rolling or stalling.',
    playableArea: 'mud01_valley',
    playableAreaLabel: 'MUD-01 Plantation Roads',
    minPlayers: 1,
    maxPlayers: 5,
    cargoType: 'agricultural_products',
    cargoWeightKg: 760,
    pickup: mud01Pt('Malabar Fuel & Supply Station', -26, 28, 18),
    delivery: mud01Pt('East Rubber Plantation Shed', 96, 56, 20),
    timeLimitSec: 400,
    baseRewardPerPlayerInr: 4600,
    convoyBonusPerExtraMemberInr: 800,
    xpReward: 260,
    recommendedRoles: ['lead_hauler', 'heavy_support'],
    difficulty: 'Medium',
  },
  {
    id: 'coop-05-construction-transport',
    type: 'construction_transport',
    title: 'Laterite Quarry Construction Material Haul',
    subtitle: 'Heavy steel, cement & laterite block transport',
    description:
      'Load heavy laterite blocks and Portland cement pallets at the West Quarry Depot and convoy across the SH-17 bridge to the South Bridge Construction Site.',
    playableArea: 'mud01_valley',
    playableAreaLabel: 'MUD-01 Quarry & SH-17 Bridge',
    minPlayers: 1,
    maxPlayers: 6,
    cargoType: 'construction_materials',
    cargoWeightKg: 1450,
    pickup: mud01Pt('West Laterite Quarry Yard', -126, -34, 22),
    delivery: mud01Pt('South Bridge Engineering Camp', 82, 114, 22),
    timeLimitSec: 480,
    baseRewardPerPlayerInr: 5800,
    convoyBonusPerExtraMemberInr: 1050,
    xpReward: 350,
    recommendedRoles: ['heavy_support', 'lead_hauler', 'recovery_rig'],
    difficulty: 'Hard',
  },
  {
    id: 'coop-06-emergency-delivery',
    type: 'emergency_delivery',
    title: 'Monsoon Relief Emergency Fuel & Rations',
    subtitle: 'Timed urgent relief convoy with priority hazard lights',
    description:
      'Rush emergency diesel drums and relief crates from NH-66 West Toll Plaza to the flood-cut riverside village before the timer expires.',
    playableArea: 'mud01_valley',
    playableAreaLabel: 'MUD-01 NH-66 to River Village',
    minPlayers: 1,
    maxPlayers: 6,
    cargoType: 'fuel_barrels',
    cargoWeightKg: 980,
    pickup: mud01Pt('NH-66 West Toll Staging', -112, -92, 22),
    delivery: mud01Pt('Riverside Flood Relief Camp', 68, -6, 20),
    timeLimitSec: 330,
    baseRewardPerPlayerInr: 6200,
    convoyBonusPerExtraMemberInr: 1100,
    xpReward: 380,
    recommendedRoles: ['escort_scout', 'lead_hauler', 'recovery_rig'],
    difficulty: 'Expert',
  },
  {
    id: 'coop-07-highway-convoy',
    type: 'highway_convoy',
    title: 'Kozhikode – Kalpetta NH-766 Inter-District Convoy',
    subtitle: 'Long-distance real-geography Kerala highway convoy',
    description:
      'Depart the Kozhikode foothills staging point along the imported OSM NH-766 corridor toward Kalpetta, Wayanad with shared convoy GPS routing.',
    playableArea: 'kerala_continuous',
    playableAreaLabel: 'Kerala Continuous World (Kozhikode → Wayanad)',
    minPlayers: 1,
    maxPlayers: 8,
    cargoType: 'wooden_logs',
    cargoWeightKg: 1320,
    pickup: keralaGeoPt('Kozhikode Foothills Hub (NH-766)', 11.465, 75.945, 40),
    delivery: keralaGeoPt('Kalpetta Wayanad Depot', 11.6085, 76.0844, 55),
    timeLimitSec: 1800,
    baseRewardPerPlayerInr: 9500,
    convoyBonusPerExtraMemberInr: 1600,
    xpReward: 560,
    recommendedRoles: ['lead_hauler', 'heavy_support', 'escort_scout', 'recovery_rig'],
    difficulty: 'Hard',
  },
  {
    id: 'coop-08-offroad-challenge',
    type: 'offroad_challenge',
    title: 'Malabar Deep-Mud Multi-Vehicle Trial',
    subtitle: 'Team off-road endurance circuit across all MUD-01 hazards',
    description:
      'Navigate the toughest clay trenches, creek crossings, and boulder climbs in formation. Every team rig that reaches the Summit Finish earns the shared completion bonus.',
    playableArea: 'mud01_valley',
    playableAreaLabel: 'MUD-01 Extreme Off-Road Trail',
    minPlayers: 1,
    maxPlayers: 8,
    cargoType: 'cement_bags',
    cargoWeightKg: 620,
    pickup: mud01Pt('Off-Road Trailhead Gate', -34, -52, 20),
    delivery: mud01Pt('East Monsoon Summit Checkpoint', 116, -124, 24),
    timeLimitSec: 510,
    baseRewardPerPlayerInr: 6800,
    convoyBonusPerExtraMemberInr: 1200,
    xpReward: 420,
    recommendedRoles: ['recovery_rig', 'escort_scout', 'lead_hauler'],
    difficulty: 'Expert',
  },
];

export function getCoopMissionById(id: string): CoopMissionDefinition | undefined {
  return COOP_MISSIONS_CATALOG.find((m) => m.id === id);
}

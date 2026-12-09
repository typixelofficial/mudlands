import type { BillboardLocationId } from '../types/platform';

export type RoadCategory =
  | 'national_highway'
  | 'state_highway'
  | 'village_road'
  | 'market_road'
  | 'plantation_road'
  | 'mud_road'
  | 'mountain_road'
  | 'riverside_road'
  | 'offroad_trail';

export interface RoadPolylineSpec {
  id: string;
  name: string;
  category: RoadCategory;
  halfWidthM: number;
  shoulderWidthM: number;
  points: ReadonlyArray<readonly [number, number]>;
}

/**
 * Connected Kerala Road Network inside MUD-01 (480m x 480m).
 * Complements existing ASPHALT_ROAD_PATH, GRAVEL_TRAIL_WEST, GRAVEL_TRAIL_EAST, and SOIL_OFFROAD_TRACK.
 */
export const NH66_HIGHWAY_PATH: ReadonlyArray<readonly [number, number]> = [
  [-190, 68],
  [-112, 68],
  [-64, 68],
  [0, 68],
  [84, 68],
  [126, 68],
  [190, 68],
];

export const SH17_STATE_HIGHWAY_PATH: ReadonlyArray<readonly [number, number]> = [
  [0, 68],
  [0, 44],
  [0, 12],
];

export const VILLAGE_MARKET_ROAD_PATH: ReadonlyArray<readonly [number, number]> = [
  [-64, 68],
  [-60, 50],
  [-56, 36],
  [-45, 22],
];

export const EAST_HIGHWAY_CONNECTOR_PATH: ReadonlyArray<readonly [number, number]> = [
  [126, 68],
  [136, 52],
  [148, 36],
];

export const PLANTATION_MUD_ROAD_PATH: ReadonlyArray<readonly [number, number]> = [
  [0, -18],
  [24, -26],
  [44, -40],
  [56, -48],
  [76, -58],
  [92, -74],
];

export const FOREST_MUD_TRAIL_PATH: ReadonlyArray<readonly [number, number]> = [
  [92, -74],
  [108, -54],
  [118, -36],
  [132, -8],
  [148, 36],
];

export const MOUNTAIN_GHAT_ROAD_PATH: ReadonlyArray<readonly [number, number]> = [
  [-74, -36],
  [-88, -62],
  [-92, -92],
  [-86, -118],
  [-78, -138],
];

export const RIVERSIDE_ROAD_PATH: ReadonlyArray<readonly [number, number]> = [
  [-82, -82],
  [-42, -82],
  [-14, -84],
  [8, -84],
  [48, -80],
  [92, -74],
];

export const KERALA_ROAD_NETWORK: RoadPolylineSpec[] = [
  {
    id: 'nh-66',
    name: 'NH-66 Malabar National Highway (4-Lane)',
    category: 'national_highway',
    halfWidthM: 6.8,
    shoulderWidthM: 1.8,
    points: NH66_HIGHWAY_PATH,
  },
  {
    id: 'sh-17',
    name: 'SH-17 Kavu State Highway',
    category: 'state_highway',
    halfWidthM: 4.5,
    shoulderWidthM: 1.2,
    points: SH17_STATE_HIGHWAY_PATH,
  },
  {
    id: 'market-road',
    name: 'Kavu Angadi Village Market Road',
    category: 'market_road',
    halfWidthM: 3.9,
    shoulderWidthM: 1.0,
    points: VILLAGE_MARKET_ROAD_PATH,
  },
  {
    id: 'east-plantation-link',
    name: 'East Rubber Estate Highway Link',
    category: 'plantation_road',
    halfWidthM: 3.6,
    shoulderWidthM: 0.9,
    points: EAST_HIGHWAY_CONNECTOR_PATH,
  },
  {
    id: 'plantation-mud-road',
    name: 'Paddy & Plantation Mud Road',
    category: 'mud_road',
    halfWidthM: 3.5,
    shoulderWidthM: 1.2,
    points: PLANTATION_MUD_ROAD_PATH,
  },
  {
    id: 'forest-mud-trail',
    name: 'Deep Forest Monsoon Off-Road Trail',
    category: 'offroad_trail',
    halfWidthM: 3.4,
    shoulderWidthM: 1.2,
    points: FOREST_MUD_TRAIL_PATH,
  },
  {
    id: 'mountain-ghat-road',
    name: 'Granite Crest Mountain Ghat Road',
    category: 'mountain_road',
    halfWidthM: 3.6,
    shoulderWidthM: 0.9,
    points: MOUNTAIN_GHAT_ROAD_PATH,
  },
  {
    id: 'riverside-road',
    name: 'Monsoon Creek River-Side Road',
    category: 'riverside_road',
    halfWidthM: 3.5,
    shoulderWidthM: 1.0,
    points: RIVERSIDE_ROAD_PATH,
  },
];

export interface AtmLocationSpec {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  yaw: number;
  radius: number;
}

export const ATM_LOCATION: AtmLocationSpec = {
  id: 'kerala-grameen-atm',
  name: 'Kerala Grameen ATM & Driver Bank',
  subtitle: 'Withdraw in-game ₹1,500 driver advance when low on toll/fuel balance',
  x: 13,
  z: 44,
  yaw: -Math.PI / 2,
  radius: 10,
};

export interface BillboardSlotSpec {
  id: BillboardLocationId;
  name: string;
  roadLabel: string;
  x: number;
  z: number;
  yaw: number;
  widthM: number;
  heightM: number;
  poleHeightM: number;
}

export const BILLBOARD_SLOTS: BillboardSlotSpec[] = [
  {
    id: 'bb-nh-west',
    name: 'NH-66 West Highway Gantry',
    roadLabel: 'National Highway NH-66 West',
    x: -148,
    z: 57,
    yaw: 0.14,
    widthM: 9.6,
    heightM: 4.8,
    poleHeightM: 4.2,
  },
  {
    id: 'bb-toll-west',
    name: 'Malabar West Toll Plaza Approach',
    roadLabel: 'NH-66 West Toll Plaza',
    x: -92,
    z: 57.5,
    yaw: -0.18,
    widthM: 9.6,
    heightM: 4.8,
    poleHeightM: 4.2,
  },
  {
    id: 'bb-toll-east',
    name: 'Ghats East Toll Plaza Approach',
    roadLabel: 'NH-66 East Toll Plaza',
    x: 62,
    z: 57.5,
    yaw: 0.18,
    widthM: 9.6,
    heightM: 4.8,
    poleHeightM: 4.2,
  },
  {
    id: 'bb-village-market',
    name: 'Kavu Angadi Village Market',
    roadLabel: 'Village Market Road',
    x: -44,
    z: 52,
    yaw: -0.95,
    widthM: 8.2,
    heightM: 4.2,
    poleHeightM: 3.8,
  },
  {
    id: 'bb-fuel-station',
    name: 'Kavu Fuel Station & Square',
    roadLabel: 'Village Fuel Station',
    x: -18,
    z: 18,
    yaw: 0.55,
    widthM: 7.8,
    heightM: 4.0,
    poleHeightM: 3.6,
  },
  {
    id: 'bb-sh-bridge',
    name: 'SH-17 Highway & ATM Corridor',
    roadLabel: 'State Highway SH-17',
    x: 11.5,
    z: 55,
    yaw: -0.78,
    widthM: 8.6,
    heightM: 4.4,
    poleHeightM: 3.9,
  },
];

export function distanceToPolyline2D(
  x: number,
  z: number,
  pts: ReadonlyArray<readonly [number, number]>
): number {
  let minD2 = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const wx = x - ax;
    const wz = z - az;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 0 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / lenSq)) : 0;
    const px = ax + t * vx;
    const pz = az + t * vz;
    const dx = x - px;
    const dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

export interface RoadNetworkSample {
  road: RoadPolylineSpec | null;
  distanceM: number;
  inCarriageway: boolean;
  inShoulder: boolean;
  nhDistanceM: number;
  shDistanceM: number;
  marketDistanceM: number;
  mudRoadDistanceM: number;
}

export function sampleKeralaRoadNetwork(x: number, z: number): RoadNetworkSample {
  const nhDistanceM = distanceToPolyline2D(x, z, NH66_HIGHWAY_PATH);
  const shDistanceM = distanceToPolyline2D(x, z, SH17_STATE_HIGHWAY_PATH);
  const marketDistanceM = distanceToPolyline2D(x, z, VILLAGE_MARKET_ROAD_PATH);
  const mudRoadDistanceM = Math.min(
    distanceToPolyline2D(x, z, PLANTATION_MUD_ROAD_PATH),
    distanceToPolyline2D(x, z, FOREST_MUD_TRAIL_PATH)
  );

  let bestRoad: RoadPolylineSpec | null = null;
  let bestDist = Infinity;
  let bestPriority = -1;

  for (const road of KERALA_ROAD_NETWORK) {
    const d = distanceToPolyline2D(x, z, road.points);
    const totalHalf = road.halfWidthM + road.shoulderWidthM;
    if (d <= totalHalf) {
      const priority =
        road.category === 'national_highway'
          ? 5
          : road.category === 'state_highway'
            ? 4
            : road.category === 'market_road'
              ? 3
              : road.category === 'mud_road' || road.category === 'offroad_trail'
                ? 2
                : 1;
      if (priority > bestPriority || (priority === bestPriority && d < bestDist)) {
        bestPriority = priority;
        bestDist = d;
        bestRoad = road;
      }
    }
  }

  return {
    road: bestRoad,
    distanceM: bestDist,
    inCarriageway: bestRoad ? bestDist <= bestRoad.halfWidthM : false,
    inShoulder: bestRoad ? bestDist > bestRoad.halfWidthM && bestDist <= bestRoad.halfWidthM + bestRoad.shoulderWidthM : false,
    nhDistanceM,
    shDistanceM,
    marketDistanceM,
    mudRoadDistanceM,
  };
}

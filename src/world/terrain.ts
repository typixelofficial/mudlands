import * as THREE from 'three';
import type { SurfaceType } from '../types/game';
import {
  ATM_LOCATION,
  BILLBOARD_SLOTS,
  EAST_HIGHWAY_CONNECTOR_PATH,
  FOREST_MUD_TRAIL_PATH,
  MOUNTAIN_GHAT_ROAD_PATH,
  NH66_HIGHWAY_PATH,
  PLANTATION_MUD_ROAD_PATH,
  RIVERSIDE_ROAD_PATH,
  SH17_STATE_HIGHWAY_PATH,
  VILLAGE_MARKET_ROAD_PATH,
  sampleKeralaRoadNetwork,
} from './roadNetwork';

export const TERRAIN_SIZE = 480;
export const TERRAIN_HALF = TERRAIN_SIZE / 2;
export const TERRAIN_SEGMENTS = 160; // 161 x 161 vertices (3m grid spacing)
export const WATER_LEVEL = -1.25;

// Deterministic hash & 2D value noise for repeatable terrain & props
function hash2(x: number, z: number): number {
  const h = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (smoothNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function distToPolyline(x: number, z: number, pts: ReadonlyArray<readonly [number, number]>): number {
  let minD2 = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const vx = bx - ax;
    const vz = bz - az;
    const wx = x - ax;
    const wz = z - az;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 0 ? clamp01((wx * vx + wz * vz) / lenSq) : 0;
    const px = ax + t * vx;
    const pz = az + t * vz;
    const dx = x - px;
    const dz = z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

// Primary rural Kerala narrow village asphalt road through Village Valley
export const ASPHALT_ROAD_PATH: ReadonlyArray<readonly [number, number]> = [
  [-155, 42],
  [-95, 34],
  [-45, 22],
  [0, 12],
  [0, -18],
  [10, -52],
  [8, -84],
  [6, -108],
  [-8, -148],
  [-22, -188],
];

// Secondary red laterite gravel trails connecting quarry, granite crest, and rubber hills
export const GRAVEL_TRAIL_WEST: ReadonlyArray<readonly [number, number]> = [
  [0, 6],
  [-36, -8],
  [-68, -28],
  [-88, -56],
  [-94, -96],
  [-78, -138],
  [-34, -152],
  [-8, -148],
];

export const GRAVEL_TRAIL_EAST: ReadonlyArray<readonly [number, number]> = [
  [0, -12],
  [36, -12],
  [68, -4],
  [108, 16],
  [148, 36],
  [172, 2],
  [142, -52],
  [92, -74],
  [48, -88],
  [8, -84],
];

// Muddy off-road village farm track connecting south-east soil track & creek water crossing
export const SOIL_OFFROAD_TRACK: ReadonlyArray<readonly [number, number]> = [
  [0, -18],
  [-16, -42],
  [-18, -76],
  [-14, -102], // parallel river ford crossing beside concrete bridge
  [-12, -130],
  [-8, -148],
];

// Creek centerline z(x)
export function getCreekCenterZ(x: number): number {
  return -102 + Math.sin(x * 0.022) * 18 + Math.cos(x * 0.05) * 5;
}

// Mud bog intensity (0..1) — primary deep bog + secondary mud hole + drainage gullies
export function getMudIntensity(x: number, z: number): number {
  const dx1 = (x - 56) / 30;
  const dz1 = (z + 48) / 26;
  const d1 = Math.sqrt(dx1 * dx1 + dz1 * dz1);
  const bog1 = 1 - smoothstep(0.45, 1.05, d1);

  const dx2 = (x - 118) / 22;
  const dz2 = (z + 36) / 18;
  const d2 = Math.sqrt(dx2 * dx2 + dz2 * dz2);
  const bog2 = 1 - smoothstep(0.4, 1.0, d2);

  // Muddy village trail section just north of village square (immediate mud testing!)
  const dx3 = (x - 8) / 10;
  const dz3 = (z + 36) / 14;
  const d3 = Math.sqrt(dx3 * dx3 + dz3 * dz3);
  const roadMud = (1 - smoothstep(0.35, 1.0, d3)) * 0.52;

  const creekDist = Math.abs(z - getCreekCenterZ(x));
  const creekBankMud =
    (1 - smoothstep(8, 16, creekDist)) *
    smoothstep(3, 7, creekDist) *
    (0.45 + 0.55 * smoothNoise(x * 0.06, z * 0.06));

  // Dedicated muddy corridors on Plantation Mud Road & Forest Off-Road Trail
  const plantMudDist = distToPolyline(x, z, PLANTATION_MUD_ROAD_PATH);
  const forestMudDist = distToPolyline(x, z, FOREST_MUD_TRAIL_PATH);
  const mudCorridor =
    Math.max(
      1 - smoothstep(2.6, 5.2, plantMudDist),
      1 - smoothstep(2.6, 5.0, forestMudDist)
    ) * 0.64;

  // River-side muddy dip along west approach near quarry/creek
  const dx4 = (x + 36) / 16;
  const dz4 = (z + 82) / 11;
  const d4 = Math.sqrt(dx4 * dx4 + dz4 * dz4);
  const riverRoadMud = (1 - smoothstep(0.35, 1.0, d4)) * 0.62;

  return clamp01(Math.max(bog1, bog2 * 0.9, roadMud, creekBankMud * 0.72, mudCorridor, riverRoadMud));
}

// Rock ridge intensity (0..1) — granite hill climb in NW + boulders
export function getRockIntensity(x: number, z: number): number {
  const dx = (x + 78) / 38;
  const dz = (z + 138) / 34;
  const d = Math.sqrt(dx * dx + dz * dz);
  const crest = 1 - smoothstep(0.35, 1.15, d);

  const dx2 = (x + 128) / 36;
  const dz2 = (z + 72) / 34;
  const d2 = Math.sqrt(dx2 * dx2 + dz2 * dz2);
  const outcrop = 1 - smoothstep(0.3, 1.0, d2);

  return clamp01(Math.max(crest, outcrop * 0.85));
}

export interface TerrainSample {
  height: number;
  surface: SurfaceType;
  mudDepthMax: number;
  roughness: number;
  isWater: boolean;
  waterDepthM: number;
}

/**
 * Deterministic terrain height for MUD-01: Village Valley.
 * Used identically by Three.js terrain mesh, Rapier heightfield collider, and prop grounding.
 */
export function getTerrainHeight(x: number, z: number): number {
  const broadHills = fbm(x * 0.0085 + 3.1, z * 0.0085 - 1.7, 4) * 7.5;
  const microUndulation = fbm(x * 0.038 - 5.2, z * 0.038 + 2.4, 3) * 0.95;

  let h = 1.8 + broadHills + microUndulation;

  // Flatten Village Square & service area gently for clean sightlines
  const spawnDist = Math.hypot(x, z - 12);
  const spawnFlat = 1 - smoothstep(18, 48, spawnDist);
  h = THREE.MathUtils.lerp(h, 1.4, spawnFlat * 0.86);

  // Carve Monsoon Creek channel running east-west near z ≈ -102
  const creekZ = getCreekCenterZ(x);
  const creekDist = Math.abs(z - creekZ);
  const creekCarve = 1 - smoothstep(4.5, 19.5, creekDist);
  // Deeper channel center (up to 0.72m deep) except shallower at the natural ford (-14)
  const fordShallow = 1 - smoothstep(5, 16, Math.abs(x + 14));
  const bedDepth = THREE.MathUtils.lerp(0.68, 0.32, fordShallow);
  h = THREE.MathUtils.lerp(h, WATER_LEVEL - bedDepth + Math.sin(x * 0.25) * 0.07, creekCarve);

  // Carve roadside drainage channel along east side of main village road (z in [-72, 2])
  const roadDist = distToPolyline(x, z, ASPHALT_ROAD_PATH);
  if (roadDist > 4.2 && roadDist < 6.8 && z > -74 && z < 8 && x > 2) {
    const ditchT = 1 - Math.abs((roadDist - 5.5) / 1.3);
    h -= Math.max(0, ditchT) * 0.42;
  }

  // Carve Paddy Mud Bog shallow depressed basin with organic wheel ruts
  const mudFactor = getMudIntensity(x, z);
  if (mudFactor > 0.08) {
    const ruts = Math.sin(x * 0.75 + Math.cos(z * 0.4) * 1.4) * 0.16;
    const bogFloor = 0.08 + ruts;
    h = THREE.MathUtils.lerp(h, bogFloor, mudFactor * 0.85);
  }

  // Flatten terraced paddy field basin (east of village square: x in [38..78], z in [8..40])
  const paddyDist = Math.hypot((x - 58) / 24, (z - 24) / 18);
  if (paddyDist < 1.25) {
    const paddyFlat = 1 - smoothstep(0.65, 1.2, paddyDist);
    h = THREE.MathUtils.lerp(h, 0.95, paddyFlat * 0.88);
  }

  // Sculpt Red Laterite Quarry hill & terrace in the west (-74, -36)
  const quarryDist = Math.hypot((x + 74) / 36, (z + 36) / 32);
  if (quarryDist < 1.4) {
    const quarryRise = (1 - smoothstep(0.25, 1.35, quarryDist)) * 8.5;
    const terraced = Math.floor(quarryRise * 0.7) * 0.55 + quarryRise * 0.62;
    h += terraced;
  }

  // Sculpt Granite Crest Lookout rock-climb mountain (-78, -138)
  const ridgeDist = Math.hypot((x + 78) / 48, (z + 138) / 42);
  if (ridgeDist < 1.4) {
    const ridgeLift = (1 - smoothstep(0.1, 1.35, ridgeDist)) * 18.5;
    const rockBumps = fbm(x * 0.09, z * 0.09, 2) * 1.35 * (1 - smoothstep(0.1, 1.1, ridgeDist));
    h += ridgeLift + rockBumps;
  }

  // Eastern rolling hills (Rubber Plantation slopes)
  const eastHill = smoothstep(85, 190, x) * 14.0;
  h += eastHill;

  // Grade Asphalt road smoothly
  if (roadDist < 8.5) {
    const roadBlend = 1 - smoothstep(3.2, 8.2, roadDist);
    const smoothBase = h - microUndulation * 0.78;
    h = THREE.MathUtils.lerp(h, smoothBase, roadBlend);
  }

  // Grade Gravel trails gently
  const gravelDist = Math.min(
    distToPolyline(x, z, GRAVEL_TRAIL_WEST),
    distToPolyline(x, z, GRAVEL_TRAIL_EAST)
  );
  if (gravelDist < 6.5) {
    const trailBlend = 1 - smoothstep(2.6, 6.2, gravelDist);
    const washboard = Math.sin(x * 0.9 + z * 0.9) * 0.09;
    h = THREE.MathUtils.lerp(h, h - microUndulation * 0.45 + washboard, trailBlend);
  }

  // Grade NH-66 National Highway (flat, engineered 4-lane corridor at z ≈ 68)
  const nhDist = distToPolyline(x, z, NH66_HIGHWAY_PATH);
  if (nhDist < 14.5) {
    const nhFlat = 1 - smoothstep(7.2, 14.2, nhDist);
    // Gentle crown + smooth highway grade
    const nhTargetY = 2.05 + smoothstep(105, 190, x) * 3.2;
    h = THREE.MathUtils.lerp(h, nhTargetY, nhFlat * 0.96);
    // Roadside stormwater drainage channels outside NH shoulders
    if (nhDist > 8.6 && nhDist < 11.4) {
      const ditchT = 1 - Math.abs((nhDist - 10.0) / 1.4);
      h -= Math.max(0, ditchT) * 0.45;
    }
  }

  // Grade SH-17 State Highway & Kavu Village Market Connector smoothly
  const shDist = distToPolyline(x, z, SH17_STATE_HIGHWAY_PATH);
  if (shDist < 9.5) {
    const shBlend = 1 - smoothstep(4.4, 9.2, shDist);
    const shTargetY = THREE.MathUtils.lerp(1.42, 2.05, clamp01((z - 12) / 56));
    h = THREE.MathUtils.lerp(h, shTargetY, shBlend * 0.92);
  }

  const marketDist = distToPolyline(x, z, VILLAGE_MARKET_ROAD_PATH);
  if (marketDist < 8.5) {
    const mBlend = 1 - smoothstep(3.8, 8.2, marketDist);
    h = THREE.MathUtils.lerp(h, h - microUndulation * 0.85, mBlend * 0.9);
  }

  const eastConnDist = distToPolyline(x, z, EAST_HIGHWAY_CONNECTOR_PATH);
  if (eastConnDist < 7.5) {
    const eBlend = 1 - smoothstep(3.4, 7.2, eastConnDist);
    h = THREE.MathUtils.lerp(h, h - microUndulation * 0.72, eBlend * 0.85);
  }

  // Flatten Kerala Grameen ATM / Driver Bank forecourt at (13, 44)
  const atmDist = Math.hypot(x - ATM_LOCATION.x, z - ATM_LOCATION.z);
  if (atmDist < 13) {
    const atmFlat = 1 - smoothstep(6.5, 12.8, atmDist);
    h = THREE.MathUtils.lerp(h, 1.78, atmFlat * 0.92);
  }

  // Natural Western Ghats valley rim beyond playable zone
  const edgeR = Math.max(Math.abs(x), Math.abs(z));
  if (edgeR > 180) {
    const rimT = smoothstep(180, 238, edgeR);
    const rimNoise = 0.72 + 0.28 * smoothNoise(x * 0.03, z * 0.03);
    h += rimT * rimT * 36 * rimNoise;
  }

  return h;
}

/**
 * Determine terrain surface material & physical attributes across all 12 surface types.
 * Rain actively alters physical surfaces (asphalt -> wet_asphalt, dry_soil -> wet_soil,
 * deeper mud/water margins).
 */
export function sampleTerrainSurface(x: number, z: number, rainWetness = 0): TerrainSample {
  const height = getTerrainHeight(x, z);
  const creekZ = getCreekCenterZ(x);
  const creekDist = Math.abs(z - creekZ);
  const waterDepthM = Math.max(0, WATER_LEVEL - height);

  // 1. Deep Water & Shallow Water crossings (Monsoon Creek)
  if (waterDepthM > 0.36) {
    return {
      height,
      surface: 'deep_water',
      mudDepthMax: 0.12,
      roughness: 0.14,
      isWater: true,
      waterDepthM,
    };
  }
  if (waterDepthM > 0.02) {
    return {
      height,
      surface: 'shallow_water',
      mudDepthMax: 0.06,
      roughness: 0.18,
      isWater: true,
      waterDepthM,
    };
  }

  // 2. Riverbed Sand bars along Monsoon Creek shore
  if (creekDist < 10.5 && Math.abs(x - 6) > 5.5) {
    return {
      height,
      surface: 'sand',
      mudDepthMax: 0.09 + rainWetness * 0.04,
      roughness: 0.78,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 2b. Connected Kerala Road Network (NH-66 4-lane, SH-17, Village Market, East Link, Mud/Mountain/Riverside)
  const netSample = sampleKeralaRoadNetwork(x, z);
  if (netSample.road) {
    const cat = netSample.road.category;
    if (cat === 'national_highway' || cat === 'state_highway' || cat === 'market_road') {
      if (netSample.inCarriageway) {
        const isWet = rainWetness > 0.35;
        return {
          height,
          surface: isWet ? 'wet_asphalt' : 'asphalt',
          mudDepthMax: 0,
          roughness: isWet ? 0.2 : 0.74,
          isWater: false,
          waterDepthM: 0,
        };
      }
      if (netSample.inShoulder) {
        return {
          height,
          surface: rainWetness > 0.45 ? 'wet_soil' : 'gravel',
          mudDepthMax: rainWetness > 0.45 ? 0.05 : 0.01,
          roughness: 0.82,
          isWater: false,
          waterDepthM: 0,
        };
      }
    } else if (cat === 'mud_road' || cat === 'offroad_trail') {
      const mudLevel = getMudIntensity(x, z) + rainWetness * 0.14;
      const isDeep = mudLevel > 0.58;
      return {
        height,
        surface: isDeep ? 'deep_mud' : 'mud',
        mudDepthMax: isDeep ? 0.24 : 0.13,
        roughness: isDeep ? 0.28 : 0.42,
        isWater: false,
        waterDepthM: 0,
      };
    } else if (cat === 'plantation_road' || cat === 'mountain_road') {
      return {
        height,
        surface: rainWetness > 0.55 ? 'wet_soil' : 'gravel',
        mudDepthMax: rainWetness > 0.55 ? 0.06 : 0.015,
        roughness: 0.84,
        isWater: false,
        waterDepthM: 0,
      };
    } else if (cat === 'riverside_road') {
      const riverMud = getMudIntensity(x, z) + rainWetness * 0.12;
      if (riverMud > 0.32) {
        return {
          height,
          surface: riverMud > 0.58 ? 'deep_mud' : 'mud',
          mudDepthMax: riverMud > 0.58 ? 0.22 : 0.12,
          roughness: 0.4,
          isWater: false,
          waterDepthM: 0,
        };
      }
      return {
        height,
        surface: rainWetness > 0.4 ? 'wet_soil' : 'gravel',
        mudDepthMax: 0.03,
        roughness: 0.8,
        isWater: false,
        waterDepthM: 0,
      };
    }
  }

  // 3. Narrow Kerala Village Asphalt Road (turns wet_asphalt in rain or creek runoff)
  const roadDist = distToPolyline(x, z, ASPHALT_ROAD_PATH);
  if (roadDist < 4.0) {
    const isWetRunoffPatch = z < -54 && z > -96;
    const isMuddyShoulder = roadDist > 3.1 && rainWetness > 0.45;
    if (isMuddyShoulder) {
      return {
        height,
        surface: 'wet_soil',
        mudDepthMax: 0.07,
        roughness: 0.45,
        isWater: false,
        waterDepthM: 0,
      };
    }
    const isWet = rainWetness > 0.35 || isWetRunoffPatch;
    return {
      height,
      surface: isWet ? 'wet_asphalt' : 'asphalt',
      mudDepthMax: 0,
      roughness: isWet ? 0.22 : 0.72,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 4. Deep Mud & Shallow Mud bogs (rain expands mud intensity)
  const mud = getMudIntensity(x, z) + rainWetness * 0.12;
  if (mud > 0.56) {
    return {
      height,
      surface: 'deep_mud',
      mudDepthMax: 0.22 + (mud - 0.56) * 0.34,
      roughness: 0.28,
      isWater: false,
      waterDepthM: 0,
    };
  }
  if (mud > 0.25) {
    return {
      height,
      surface: 'mud',
      mudDepthMax: 0.08 + (mud - 0.25) * 0.25,
      roughness: 0.44,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 5. Off-road Soil Track (Dry Soil in sun -> Wet Monsoon Soil in rain!)
  const soilTrackDist = distToPolyline(x, z, SOIL_OFFROAD_TRACK);
  if (soilTrackDist < 3.6) {
    const isWetSoil = rainWetness > 0.35 || z < -70;
    return {
      height,
      surface: isWetSoil ? 'wet_soil' : 'dry_soil',
      mudDepthMax: isWetSoil ? 0.1 : 0.02,
      roughness: isWetSoil ? 0.42 : 0.86,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 6. Red Laterite Gravel Trails & Quarry
  const gravelDist = Math.min(
    distToPolyline(x, z, GRAVEL_TRAIL_WEST),
    distToPolyline(x, z, GRAVEL_TRAIL_EAST)
  );
  if (gravelDist < 3.6) {
    return {
      height,
      surface: 'gravel',
      mudDepthMax: rainWetness > 0.5 ? 0.04 : 0.01,
      roughness: 0.85,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 7. Exposed Granite Rock Ridges & Steep Mountain Paths
  const rock = getRockIntensity(x, z);
  const slopeX = Math.abs(getTerrainHeight(x + 1.5, z) - height) / 1.5;
  const slopeZ = Math.abs(getTerrainHeight(x, z + 1.5) - height) / 1.5;
  const slope = Math.hypot(slopeX, slopeZ);
  if (rock > 0.36 || slope > 0.62) {
    return {
      height,
      surface: 'rock',
      mudDepthMax: 0,
      roughness: 0.9,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 8. Quarry / Construction Area (Dry/Wet laterite soil & gravel)
  const quarryDist = Math.hypot((x + 74) / 30, (z + 36) / 26);
  if (quarryDist < 1.0) {
    return {
      height,
      surface: rainWetness > 0.5 ? 'wet_soil' : 'dry_soil',
      mudDepthMax: rainWetness > 0.5 ? 0.08 : 0.02,
      roughness: 0.86,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 9. Paddy Field Basin (wet soil / mud)
  const paddyDist = Math.hypot((x - 58) / 22, (z - 24) / 16);
  if (paddyDist < 1.0) {
    return {
      height,
      surface: 'wet_soil',
      mudDepthMax: 0.11,
      roughness: 0.38,
      isWater: false,
      waterDepthM: 0,
    };
  }

  // 10. Default tropical Kerala valley grass / lush foliage soil
  return {
    height,
    surface: 'grass',
    mudDepthMax: rainWetness > 0.5 ? 0.055 : 0.015,
    roughness: 0.88,
    isWater: false,
    waterDepthM: 0,
  };
}

/**
 * Rich natural Kerala monsoon terrain vertex shading across all 12 surface types.
 */
export function getTerrainVertexColor(x: number, z: number): [number, number, number] {
  const sample = sampleTerrainSurface(x, z, 0);
  const n = smoothNoise(x * 0.11, z * 0.11);
  const fine = smoothNoise(x * 0.32 + 11, z * 0.32 - 7);
  const tone = 0.88 + n * 0.22 + (fine - 0.5) * 0.08;

  switch (sample.surface) {
    case 'asphalt': {
      const nhDist = distToPolyline(x, z, NH66_HIGHWAY_PATH);
      if (nhDist < 7.0) {
        return [0.16 * tone, 0.17 * tone, 0.19 * tone];
      }
      const roadDist = distToPolyline(x, z, ASPHALT_ROAD_PATH);
      const shoulder = smoothstep(3.0, 4.0, roadDist);
      const r = THREE.MathUtils.lerp(0.19, 0.38, shoulder) * tone;
      const g = THREE.MathUtils.lerp(0.2, 0.27, shoulder) * tone;
      const b = THREE.MathUtils.lerp(0.22, 0.21, shoulder) * tone;
      return [r, g, b];
    }
    case 'wet_asphalt':
      return [0.13 * tone, 0.15 * tone, 0.17 * tone];
    case 'dry_soil':
      return [0.46 * tone, 0.28 * tone, 0.17 * tone];
    case 'wet_soil':
      return [0.27 * tone, 0.17 * tone, 0.11 * tone];
    case 'gravel':
      return [0.51 * tone, 0.26 * tone, 0.15 * tone];
    case 'sand':
      return [0.6 * tone, 0.52 * tone, 0.38 * tone];
    case 'mud':
      return [0.28 * tone, 0.19 * tone, 0.12 * tone];
    case 'deep_mud': {
      const mud = getMudIntensity(x, z);
      const dark = THREE.MathUtils.lerp(0.84, 0.52, mud);
      return [0.18 * dark * tone, 0.12 * dark * tone, 0.07 * dark * tone];
    }
    case 'shallow_water':
    case 'deep_water':
      return [0.16 * tone, 0.2 * tone, 0.18 * tone];
    case 'rock':
      return [0.32 * tone, 0.33 * tone, 0.35 * tone];
    case 'grass':
    default: {
      const elevationTint = clamp01((sample.height - 2) / 24);
      const r = THREE.MathUtils.lerp(0.16, 0.12, elevationTint) * tone;
      const g = THREE.MathUtils.lerp(0.35, 0.27, elevationTint) * tone;
      const b = THREE.MathUtils.lerp(0.12, 0.11, elevationTint) * tone;
      return [r, g, b];
    }
  }
}

export interface StaticPropPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

export interface HousePlacement extends StaticPropPlacement {
  wallColor: string;
  roofColor: string;
  width: number;
  depth: number;
}

export interface BoulderPlacement extends StaticPropPlacement {
  radiusX: number;
  radiusY: number;
  radiusZ: number;
}

export interface BridgePlacement {
  id: string;
  kind: 'concrete' | 'wooden';
  x: number;
  y: number;
  z: number;
  yaw: number;
  length: number;
  width: number;
}

export interface PuddlePlacement {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
  yaw: number;
}

export interface ServiceStationPlacement {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface WorldPropLayout {
  houses: HousePlacement[];
  boulders: BoulderPlacement[];
  palms: StaticPropPlacement[];
  rubberTrees: StaticPropPlacement[];
  canopyTrees: StaticPropPlacement[];
  undergrowth: StaticPropPlacement[];
  bridges: BridgePlacement[];
  puddles: PuddlePlacement[];
  teaShop: ServiceStationPlacement;
  fuelStation: ServiceStationPlacement;
  repairGarage: ServiceStationPlacement;
  constructionSite: ServiceStationPlacement;
  signposts: Array<{ x: number; y: number; z: number; yaw: number; label: string }>;
}

/**
 * Generates deterministic Kerala village buildings, tea shop, fuel station, repair garage,
 * bridges, construction zone, rubber & coconut plantations, undergrowth, puddles, and boulders.
 */
export function generateMud01Props(): WorldPropLayout {
  const houses: HousePlacement[] = [
    { x: -16, y: 0, z: 24, yaw: 0.22, scale: 1.0, wallColor: '#e9dfd1', roofColor: '#9d4329', width: 7.4, depth: 5.6 },
    { x: 18, y: 0, z: 26, yaw: -0.35, scale: 1.05, wallColor: '#e4c9a2', roofColor: '#8d3a23', width: 8.2, depth: 6.0 },
    { x: -24, y: 0, z: -26, yaw: 0.25, scale: 0.95, wallColor: '#dfd6c8', roofColor: '#a3482d', width: 6.8, depth: 5.2 },
    { x: 24, y: 0, z: -28, yaw: -0.4, scale: 1.0, wallColor: '#e8d7bc', roofColor: '#923d24', width: 7.6, depth: 5.5 },
    { x: -46, y: 0, z: 38, yaw: 0.48, scale: 1.0, wallColor: '#ebe4d8', roofColor: '#9a4128', width: 7.0, depth: 5.4 },
    { x: 102, y: 0, z: 36, yaw: -0.62, scale: 0.92, wallColor: '#e1c59d', roofColor: '#893620', width: 6.5, depth: 5.0 },
  ].map((h) => ({ ...h, y: getTerrainHeight(h.x, h.z) - 0.15 }));

  // Kerala Village Tea Shop (Chayakada), Fuel Station, Repair Garage & Construction Zone
  const teaShop: ServiceStationPlacement = {
    x: -10.5,
    y: getTerrainHeight(-10.5, 4) - 0.12,
    z: 4,
    yaw: 0.12,
  };

  const fuelStation: ServiceStationPlacement = {
    x: -26,
    y: getTerrainHeight(-26, 10) - 0.1,
    z: 10,
    yaw: 0.18,
  };

  const repairGarage: ServiceStationPlacement = {
    x: 20,
    y: getTerrainHeight(20, 6) - 0.1,
    z: 6,
    yaw: -0.22,
  };

  const constructionSite: ServiceStationPlacement = {
    x: -48,
    y: getTerrainHeight(-48, -16) - 0.08,
    z: -16,
    yaw: 0.45,
  };

  // Drivable Bridges: Concrete Bridge on Main Road over Monsoon Creek + Wooden Bridge on East Trail
  const creekZAtRoad = getCreekCenterZ(6.5);
  const concreteBridgeDeckY = WATER_LEVEL + 1.18;
  const eastBridgeZ = getCreekCenterZ(76);
  const woodenBridgeDeckY = WATER_LEVEL + 1.02;

  const bridges: BridgePlacement[] = [
    {
      id: 'main-concrete-bridge',
      kind: 'concrete',
      x: 6.5,
      y: concreteBridgeDeckY,
      z: creekZAtRoad,
      yaw: 0.08,
      length: 22,
      width: 6.2,
    },
    {
      id: 'east-wooden-bridge',
      kind: 'wooden',
      x: 76,
      y: woodenBridgeDeckY,
      z: eastBridgeZ,
      yaw: 0.34,
      length: 19,
      width: 5.0,
    },
  ];

  // Reflective Monsoon Puddles along roads & muddy tracks
  const puddleCoords: Array<[number, number, number, number, number]> = [
    [0.8, 4, 2.2, 1.5, 0.2],
    [-1.2, -10, 2.5, 1.8, -0.3],
    [6.5, -34, 3.2, 2.4, 0.4],
    [10.2, -62, 2.8, 2.1, -0.1],
    [8.4, -76, 3.1, 2.0, 0.15],
    [42, -42, 4.4, 3.2, 0.5],
    [54, -52, 5.0, 3.8, -0.2],
    [-15, -52, 2.6, 2.0, 0.3],
    [-34, -8, 2.4, 1.6, 0.6],
    [32, -12, 2.7, 1.9, -0.4],
  ];
  const puddles: PuddlePlacement[] = puddleCoords.map(([x, z, rx, rz, yaw]) => ({
    x,
    y: getTerrainHeight(x, z) + 0.04,
    z,
    rx,
    rz,
    yaw,
  }));

  const boulders: BoulderPlacement[] = [];
  const boulderSeeds: Array<[number, number, number]> = [
    [-66, -124, 2.2],
    [-86, -130, 2.8],
    [-72, -148, 2.5],
    [-92, -144, 3.1],
    [-58, -138, 1.9],
    [-26, -98, 1.7],
    [28, -96, 1.8],
    [-46, -104, 2.1],
    [44, -106, 2.0],
    [-84, -46, 2.3],
    [-62, -26, 1.6],
    [-92, -24, 2.4],
    [76, -64, 1.9],
    [38, -28, 1.5],
    [-115, -72, 3.4],
    [-124, -84, 3.0],
    [136, -12, 2.5],
    [154, -34, 2.8],
  ];

  for (let i = 0; i < boulderSeeds.length; i++) {
    const [bx, bz, r] = boulderSeeds[i];
    const h = getTerrainHeight(bx, bz);
    boulders.push({
      x: bx,
      y: h - r * 0.25,
      z: bz,
      yaw: hash2(bx, bz) * Math.PI * 2,
      scale: 1,
      radiusX: r * (0.9 + hash2(bx + 1, bz) * 0.35),
      radiusY: r * (0.55 + hash2(bx, bz + 2) * 0.35),
      radiusZ: r * (0.85 + hash2(bx + 3, bz + 1) * 0.35),
    });
  }

  const palms: StaticPropPlacement[] = [];
  const rubberTrees: StaticPropPlacement[] = [];
  const canopyTrees: StaticPropPlacement[] = [];
  const undergrowth: StaticPropPlacement[] = [];

  const isClearOfStructures = (rx: number, rz: number, minPad = 8.5): boolean => {
    if (Math.hypot(rx, rz - 12) < 14) return false;
    if (distToPolyline(rx, rz, NH66_HIGHWAY_PATH) < 14.0) return false;
    if (distToPolyline(rx, rz, SH17_STATE_HIGHWAY_PATH) < 8.6) return false;
    if (distToPolyline(rx, rz, VILLAGE_MARKET_ROAD_PATH) < 7.6) return false;
    if (distToPolyline(rx, rz, EAST_HIGHWAY_CONNECTOR_PATH) < 7.2) return false;
    if (distToPolyline(rx, rz, PLANTATION_MUD_ROAD_PATH) < 6.4) return false;
    if (distToPolyline(rx, rz, FOREST_MUD_TRAIL_PATH) < 6.2) return false;
    if (distToPolyline(rx, rz, MOUNTAIN_GHAT_ROAD_PATH) < 6.4) return false;
    if (distToPolyline(rx, rz, RIVERSIDE_ROAD_PATH) < 6.2) return false;
    if (distToPolyline(rx, rz, ASPHALT_ROAD_PATH) < 7.4) return false;
    if (distToPolyline(rx, rz, GRAVEL_TRAIL_WEST) < 6.0) return false;
    if (distToPolyline(rx, rz, GRAVEL_TRAIL_EAST) < 6.0) return false;
    if (distToPolyline(rx, rz, SOIL_OFFROAD_TRACK) < 5.6) return false;
    if (Math.abs(rz - getCreekCenterZ(rx)) < 9.8) return false;
    if (getMudIntensity(rx, rz) > 0.42) return false;
    if (Math.hypot((rx - 58) / 24, (rz - 24) / 18) < 1.05) return false; // Paddy field clear
    if (Math.hypot(rx - ATM_LOCATION.x, rz - ATM_LOCATION.z) < 12) return false;

    for (const bb of BILLBOARD_SLOTS) {
      if (Math.hypot(rx - bb.x, rz - bb.z) < 10.5) return false;
    }

    const buildings = [
      ...houses.map((h) => [h.x, h.z]),
      [teaShop.x, teaShop.z],
      [fuelStation.x, fuelStation.z],
      [repairGarage.x, repairGarage.z],
      [constructionSite.x, constructionSite.z],
    ];
    for (const [bx, bz] of buildings) {
      if (Math.hypot(rx - bx, rz - bz) < minPad) return false;
    }
    return true;
  };

  // 1. Organized Kerala Rubber Plantation Rows on eastern hills (x in [104..168], z in [-14..58])
  for (let gx = 106; gx <= 166; gx += 10) {
    for (let gz = -14; gz <= 56; gz += 10) {
      const rx = gx + (hash2(gx, gz) - 0.5) * 2.2;
      const rz = gz + (hash2(gz, gx) - 0.5) * 2.2;
      if (!isClearOfStructures(rx, rz, 9.0)) continue;
      const y = getTerrainHeight(rx, rz);
      if (y < WATER_LEVEL + 0.5) continue;
      rubberTrees.push({
        x: rx,
        y: y - 0.12,
        z: rz,
        yaw: hash2(rx, rz) * Math.PI * 2,
        scale: 0.92 + hash2(rz, rx) * 0.24,
      });
    }
  }

  // 2. Coconut Palms & Dense Tropical Forest Canopy across the valley
  for (let i = 0; i < 520; i++) {
    const rx = (hash2(i * 1.37, 17.3) * 2 - 1) * 212;
    const rz = (hash2(31.7, i * 2.19) * 2 - 1) * 212;
    if (!isClearOfStructures(rx, rz, 9.2)) continue;
    // Don't overcrowd inside structured rubber grid
    if (rx > 102 && rx < 170 && rz > -18 && rz < 60 && i % 3 !== 0) continue;

    const y = getTerrainHeight(rx, rz);
    if (y < WATER_LEVEL + 0.35) continue;

    const yaw = hash2(rx * 0.3, rz * 0.7) * Math.PI * 2;
    const scale = 0.85 + hash2(rz * 0.5, rx * 0.9) * 0.38;

    const isPalm = y < 11.5 && hash2(i, rx) > 0.32;
    if (isPalm) {
      palms.push({ x: rx, y: y - 0.1, z: rz, yaw, scale });
    } else {
      canopyTrees.push({ x: rx, y: y - 0.12, z: rz, yaw, scale: scale * 1.18 });
    }
  }

  // 3. Dense Tropical Undergrowth (Banana plants & Kerala roadside ferns)
  for (let i = 0; i < 340; i++) {
    const rx = (hash2(i * 3.11 + 5, 41.2) * 2 - 1) * 186;
    const rz = (hash2(19.4, i * 4.27 + 3) * 2 - 1) * 186;
    if (Math.hypot(rx, rz - 12) < 12) continue;
    if (distToPolyline(rx, rz, NH66_HIGHWAY_PATH) < 11.5) continue;
    if (distToPolyline(rx, rz, SH17_STATE_HIGHWAY_PATH) < 6.8) continue;
    if (distToPolyline(rx, rz, VILLAGE_MARKET_ROAD_PATH) < 5.8) continue;
    if (distToPolyline(rx, rz, PLANTATION_MUD_ROAD_PATH) < 5.0) continue;
    if (distToPolyline(rx, rz, FOREST_MUD_TRAIL_PATH) < 5.0) continue;
    if (distToPolyline(rx, rz, ASPHALT_ROAD_PATH) < 5.0) continue;
    if (distToPolyline(rx, rz, GRAVEL_TRAIL_WEST) < 4.5) continue;
    if (distToPolyline(rx, rz, GRAVEL_TRAIL_EAST) < 4.5) continue;
    if (distToPolyline(rx, rz, SOIL_OFFROAD_TRACK) < 4.4) continue;
    if (Math.abs(rz - getCreekCenterZ(rx)) < 7.2) continue;
    if (getMudIntensity(rx, rz) > 0.52) continue;
    if (Math.hypot((rx - 58) / 22, (rz - 24) / 16) < 0.95) continue;
    if (Math.hypot(rx - ATM_LOCATION.x, rz - ATM_LOCATION.z) < 9.5) continue;

    const y = getTerrainHeight(rx, rz);
    if (y < WATER_LEVEL + 0.2 || y > 16) continue;

    undergrowth.push({
      x: rx,
      y: y - 0.05,
      z: rz,
      yaw: hash2(rx, rz) * Math.PI * 2,
      scale: 0.75 + hash2(i, rz) * 0.65,
    });
  }

  const signposts = [
    { x: 5.6, y: getTerrainHeight(5.6, 1.5), z: 1.5, yaw: -0.25, label: 'MUD-01 VILLAGE VALLEY' },
    { x: 24, y: getTerrainHeight(24, -22), z: -22, yaw: -0.6, label: 'PADDY MUD BOG 4L' },
    { x: -24, y: getTerrainHeight(-24, -6), z: -6, yaw: 0.7, label: 'LATERITE QUARRY' },
    { x: 14, y: getTerrainHeight(14, -84), z: -84, yaw: -0.15, label: 'BRIDGE / RIVER FORD' },
    { x: 96, y: getTerrainHeight(96, 8), z: 8, yaw: -0.9, label: 'RUBBER PLANTATION' },
  ];

  return {
    houses,
    boulders,
    palms,
    rubberTrees,
    canopyTrees,
    undergrowth,
    bridges,
    puddles,
    teaShop,
    fuelStation,
    repairGarage,
    constructionSite,
    signposts,
  };
}

/**
 * Generates heightfield matrix matching Rapier3D's column-major (nrows along Z, ncols along X) convention.
 */
export function buildHeightfieldData() {
  const nrows = TERRAIN_SEGMENTS;
  const ncols = TERRAIN_SEGMENTS;
  const heights = new Float32Array((nrows + 1) * (ncols + 1));

  for (let col = 0; col <= ncols; col++) {
    const x = -TERRAIN_HALF + (col / ncols) * TERRAIN_SIZE;
    for (let row = 0; row <= nrows; row++) {
      const z = -TERRAIN_HALF + (row / nrows) * TERRAIN_SIZE;
      heights[col * (nrows + 1) + row] = getTerrainHeight(x, z);
    }
  }

  return { nrows, ncols, heights };
}

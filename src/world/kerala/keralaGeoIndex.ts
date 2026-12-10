/**
 * MUDLANDS – PHASE 16: PROJECT KERALA
 * Unified Geographic Index: 14 Districts, Copernicus DEM Terrain, POIs, Rivers & Spatial Road Graph
 *
 * Preserves MUD-01 Village Valley seamlessly at continuous world origin (0, 0)
 * while streaming real Kerala terrain, roads, rivers, and biome profiles across
 * all 14 districts (Kasaragod to Thiruvananthapuram).
 */

import districtsJson from './data/kerala-districts.json';
import demJson from './data/kerala-dem.json';
import poisJson from './data/kerala-pois.json';
import {
  getTerrainHeight as getMud01Height,
  sampleTerrainSurface as getMud01TerrainSample,
} from '../terrain';
import type { SurfaceType } from '../../types/game';
import type {
  KeralaBiomeProfile,
  KeralaDistrictRecord,
  KeralaHighwayClass,
  KeralaPoiRecord,
  KeralaRiverRecord,
  KeralaRoadEdge,
  KeralaRoadNode,
} from './dataManifest';
import {
  getKeralaWorldBlendFactor,
  isInsideMud01Core,
  keralaWorldXZToLatLon,
  latLonToKeralaWorldXZ,
  pointInGeoRing,
} from './projection';

export const KERALA_STATE_OUTLINE: [number, number][] = (
  districtsJson as unknown as { stateOutline: [number, number][] }
).stateOutline;

export const KERALA_DISTRICTS: KeralaDistrictRecord[] = (
  districtsJson as unknown as { districts: KeralaDistrictRecord[] }
).districts;

export const KERALA_POIS: KeralaPoiRecord[] = (
  poisJson as unknown as { pois: KeralaPoiRecord[] }
).pois;

export const KERALA_RIVERS: KeralaRiverRecord[] = (
  poisJson as unknown as { rivers: KeralaRiverRecord[] }
).rivers;

interface RawDemPayload {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  stepDeg: number;
  rows: number;
  cols: number;
  elevationsM: number[];
}

const DEM_DATA = demJson as unknown as RawDemPayload;

// Fast district lookup maps
const DISTRICT_BY_ID = new Map<string, KeralaDistrictRecord>();
for (const d of KERALA_DISTRICTS) {
  DISTRICT_BY_ID.set(d.id, d);
}

export function getKeralaDistrictById(id: string): KeralaDistrictRecord | undefined {
  return DISTRICT_BY_ID.get(id);
}

/**
 * Exact point-in-district lookup using imported real OSM admin_level=5 polygons.
 * Falls back to nearest district centroid only for coastal/border edges slightly outside simplified rings.
 */
export function findKeralaDistrictAtLatLon(lat: number, lon: number): KeralaDistrictRecord {
  for (const d of KERALA_DISTRICTS) {
    if (
      lat >= d.bbox.minLat &&
      lat <= d.bbox.maxLat &&
      lon >= d.bbox.minLon &&
      lon <= d.bbox.maxLon
    ) {
      if (pointInGeoRing(lat, lon, d.polygon)) return d;
    }
  }
  let best = KERALA_DISTRICTS[0];
  let bestDistSq = Infinity;
  for (const d of KERALA_DISTRICTS) {
    const dSq = (lat - d.centroid[0]) ** 2 + (lon - d.centroid[1]) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = d;
    }
  }
  return best;
}

export function findKeralaDistrictAtWorldXZ(worldX: number, worldZ: number): KeralaDistrictRecord {
  const { lat, lon } = keralaWorldXZToLatLon(worldX, worldZ);
  return findKeralaDistrictAtLatLon(lat, lon);
}

/**
 * Samples real Copernicus DEM GLO-30 macro elevation (meters ASL) via bilinear interpolation.
 */
export function sampleCopernicusDemMeters(lat: number, lon: number): number {
  const rFloat = (lat - DEM_DATA.minLat) / DEM_DATA.stepDeg;
  const cFloat = (lon - DEM_DATA.minLon) / DEM_DATA.stepDeg;
  const r0 = Math.max(0, Math.min(DEM_DATA.rows - 2, Math.floor(rFloat)));
  const c0 = Math.max(0, Math.min(DEM_DATA.cols - 2, Math.floor(cFloat)));
  const fr = Math.max(0, Math.min(1, rFloat - r0));
  const fc = Math.max(0, Math.min(1, cFloat - c0));

  const idx00 = r0 * DEM_DATA.cols + c0;
  const idx01 = idx00 + 1;
  const idx10 = (r0 + 1) * DEM_DATA.cols + c0;
  const idx11 = idx10 + 1;

  const v00 = DEM_DATA.elevationsM[idx00] ?? 0;
  const v01 = DEM_DATA.elevationsM[idx01] ?? 0;
  const v10 = DEM_DATA.elevationsM[idx10] ?? 0;
  const v11 = DEM_DATA.elevationsM[idx11] ?? 0;

  const top = v00 * (1 - fc) + v01 * fc;
  const bot = v10 * (1 - fc) + v11 * fc;
  return top * (1 - fr) + bot * fr;
}

// Deterministic lightweight 2D value noise for local micro-relief around Copernicus macro DEM
function hash2(ix: number, iz: number): number {
  const s = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise2D(x: number, z: number): number {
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
  return (a * (1 - ux) + b * ux) * (1 - uz) + (c * (1 - ux) + d * ux) * uz;
}

// Reference DEM height at MUD-01 origin so local playable vertical relief stays smoothly anchored
const ORIGIN_DEM_BASE_M = sampleCopernicusDemMeters(11.465, 75.945);

export interface BiomeVisualConfig {
  label: string;
  groundBaseHex: string;
  hillHex: string;
  soilHex: string;
  treeDensity: number; // 0..1
  palmRatio: number;
  rubberRatio: number;
  teaRatio: number;
  paddyRatio: number;
  waterCanalFactor: number;
  microReliefScaleM: number;
}

export const BIOME_VISUAL_CONFIGS: Record<KeralaBiomeProfile, BiomeVisualConfig> = {
  northern_laterite_coastal: {
    label: 'Northern Laterite & Coastal',
    groundBaseHex: '#5a6e39',
    hillHex: '#7d4d31',
    soilHex: '#944a2a',
    treeDensity: 0.72,
    palmRatio: 0.55,
    rubberRatio: 0.25,
    teaRatio: 0.0,
    paddyRatio: 0.2,
    waterCanalFactor: 0.18,
    microReliefScaleM: 3.4,
  },
  malabar_hills_plantations: {
    label: 'Malabar Hills & Plantations',
    groundBaseHex: '#486631',
    hillHex: '#3f572a',
    soilHex: '#7f4427',
    treeDensity: 0.85,
    palmRatio: 0.35,
    rubberRatio: 0.48,
    teaRatio: 0.05,
    paddyRatio: 0.12,
    waterCanalFactor: 0.15,
    microReliefScaleM: 4.8,
  },
  wayanad_mountain_forest: {
    label: 'Wayanad Mountain Forest',
    groundBaseHex: '#37592c',
    hillHex: '#2f4b25',
    soilHex: '#634029',
    treeDensity: 0.92,
    palmRatio: 0.08,
    rubberRatio: 0.25,
    teaRatio: 0.35,
    paddyRatio: 0.08,
    waterCanalFactor: 0.12,
    microReliefScaleM: 7.2,
  },
  palakkad_gap_plains: {
    label: 'Palakkad Gap & Paddy Plains',
    groundBaseHex: '#6f7e3c',
    hillHex: '#7c7848',
    soilHex: '#8d653d',
    treeDensity: 0.45,
    palmRatio: 0.42,
    rubberRatio: 0.08,
    teaRatio: 0.0,
    paddyRatio: 0.5,
    waterCanalFactor: 0.12,
    microReliefScaleM: 2.2,
  },
  central_towns_rivers: {
    label: 'Central Towns & River Basins',
    groundBaseHex: '#4d6a34',
    hillHex: '#4b5e36',
    soilHex: '#7c4e31',
    treeDensity: 0.68,
    palmRatio: 0.48,
    rubberRatio: 0.32,
    teaRatio: 0.0,
    paddyRatio: 0.2,
    waterCanalFactor: 0.3,
    microReliefScaleM: 2.8,
  },
  idukki_high_range: {
    label: 'Idukki High-Range Ghats',
    groundBaseHex: '#3a6630',
    hillHex: '#2b4f26',
    soilHex: '#5f3f29',
    treeDensity: 0.88,
    palmRatio: 0.05,
    rubberRatio: 0.18,
    teaRatio: 0.62,
    paddyRatio: 0.02,
    waterCanalFactor: 0.14,
    microReliefScaleM: 9.5,
  },
  alappuzha_backwaters: {
    label: 'Alappuzha Backwaters & Kuttanad',
    groundBaseHex: '#507234',
    hillHex: '#466830',
    soilHex: '#5d533c',
    treeDensity: 0.62,
    palmRatio: 0.78,
    rubberRatio: 0.04,
    teaRatio: 0.0,
    paddyRatio: 0.48,
    waterCanalFactor: 0.65,
    microReliefScaleM: 0.85,
  },
  southern_coastal_hills: {
    label: 'Southern Coastal & Rubber Hills',
    groundBaseHex: '#526e37',
    hillHex: '#5a5f34',
    soilHex: '#8c5332',
    treeDensity: 0.75,
    palmRatio: 0.58,
    rubberRatio: 0.28,
    teaRatio: 0.04,
    paddyRatio: 0.12,
    waterCanalFactor: 0.22,
    microReliefScaleM: 3.6,
  },
};

// ---------------------------------------------------------------------------
// SPATIAL ROAD GRAPH INDEX (LOADED ASYNC ON BROWSER / SYNC IN NODE SCRIPTS)
// ---------------------------------------------------------------------------

export interface KeralaRoadGraph {
  nodes: KeralaRoadNode[];
  edges: KeralaRoadEdge[];
  // Adjacency list: nodeId -> list of incident edge IDs
  adj: number[][];
  // 2km x 2km spatial grid index: "gx,gz" -> list of edge IDs intersecting cell
  spatialGrid: Map<string, number[]>;
  gridCellSizeM: number;
  districtEdgeCounts: Record<string, number>;
  // 1 if node belongs to Kerala's main statewide connected road network, 0 for isolated stubs
  mainComponentMask: Uint8Array;
}

export interface RawRoadJson {
  highwayTypes: KeralaHighwayClass[];
  districtIds: string[];
  nodes: Array<[number, number, number, number]>;
  edges: Array<
    [
      number, // osmWayId
      number, // u
      number, // v
      number, // hwCode
      string, // ref
      string, // name
      string, // surface
      number, // maxspeed
      -1 | 0 | 1, // oneway
      number, // flags (1=bridge, 2=tunnel)
      number, // widthM
      number, // lengthM
      number, // districtIdx
      [number, number][], // shape
    ]
  >;
}

const SPATIAL_CELL_M = 2000;

let cachedRoadGraph: KeralaRoadGraph | null = null;
let roadGraphPromise: Promise<KeralaRoadGraph> | null = null;

export function buildRoadGraphFromRaw(raw: RawRoadJson): KeralaRoadGraph {
  const nodes: KeralaRoadNode[] = new Array(raw.nodes.length);
  for (let i = 0; i < raw.nodes.length; i++) {
    const [osmId, lat, lon, distIdx] = raw.nodes[i];
    const { x, z } = latLonToKeralaWorldXZ(lat, lon);
    nodes[i] = {
      id: i,
      osmId,
      lat,
      lon,
      districtId: raw.districtIds[distIdx] ?? 'kozhikode',
      worldX: x,
      worldZ: z,
    };
  }

  const adj: number[][] = Array.from({ length: nodes.length }, () => []);
  const spatialGrid = new Map<string, number[]>();
  const districtEdgeCounts: Record<string, number> = {};
  const edges: KeralaRoadEdge[] = new Array(raw.edges.length);

  for (let i = 0; i < raw.edges.length; i++) {
    const row = raw.edges[i];
    const u = row[1];
    const v = row[2];
    const nu = nodes[u];
    const nv = nodes[v];
    const shape = row[13] || [];

    let minX = Math.min(nu.worldX, nv.worldX);
    let maxX = Math.max(nu.worldX, nv.worldX);
    let minZ = Math.min(nu.worldZ, nv.worldZ);
    let maxZ = Math.max(nu.worldZ, nv.worldZ);

    for (let k = 0; k < shape.length; k++) {
      const pt = latLonToKeralaWorldXZ(shape[k][0], shape[k][1]);
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }

    const districtId = raw.districtIds[row[12]] ?? nu.districtId;
    districtEdgeCounts[districtId] = (districtEdgeCounts[districtId] ?? 0) + 1;

    const edge: KeralaRoadEdge = {
      id: i,
      osmWayId: row[0],
      u,
      v,
      highway: raw.highwayTypes[row[3]] ?? 'secondary',
      ref: row[4],
      name: row[5],
      surface: row[6],
      maxspeed: row[7],
      oneway: row[8],
      bridge: (row[9] & 1) !== 0,
      tunnel: (row[9] & 2) !== 0,
      widthM: row[10],
      lengthM: row[11],
      districtId,
      shape,
      bbox: { minX, maxX, minZ, maxZ },
      dataOrigin: 'imported_osm',
    };

    edges[i] = edge;
    adj[u].push(i);
    adj[v].push(i);

    // Register in 2km x 2km spatial grid
    const gx0 = Math.floor(minX / SPATIAL_CELL_M);
    const gx1 = Math.floor(maxX / SPATIAL_CELL_M);
    const gz0 = Math.floor(minZ / SPATIAL_CELL_M);
    const gz1 = Math.floor(maxZ / SPATIAL_CELL_M);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const key = `${gx},${gz}`;
        let bucket = spatialGrid.get(key);
        if (!bucket) {
          bucket = [];
          spatialGrid.set(key, bucket);
        }
        bucket.push(i);
      }
    }
  }

  // Identify Kerala's main connected road network component so GPS snapping
  // never lands on tiny 2-node isolated secondary/track stubs
  const compId = new Int32Array(nodes.length).fill(-1);
  let bestComp = -1;
  let bestCompSize = 0;
  let nextComp = 0;
  const bfsQueue = new Int32Array(nodes.length);

  for (let start = 0; start < nodes.length; start++) {
    if (compId[start] !== -1 || adj[start].length === 0) continue;
    const cid = nextComp++;
    let head = 0;
    let tail = 0;
    compId[start] = cid;
    bfsQueue[tail++] = start;
    while (head < tail) {
      const cur = bfsQueue[head++];
      const inc = adj[cur];
      for (let k = 0; k < inc.length; k++) {
        const edge = edges[inc[k]];
        const nxt = edge.u === cur ? edge.v : edge.u;
        if (compId[nxt] === -1) {
          compId[nxt] = cid;
          bfsQueue[tail++] = nxt;
        }
      }
    }
    if (tail > bestCompSize) {
      bestCompSize = tail;
      bestComp = cid;
    }
  }

  const mainComponentMask = new Uint8Array(nodes.length);
  if (bestComp !== -1) {
    for (let i = 0; i < nodes.length; i++) {
      if (compId[i] === bestComp) mainComponentMask[i] = 1;
    }
  }

  return {
    nodes,
    edges,
    adj,
    spatialGrid,
    gridCellSizeM: SPATIAL_CELL_M,
    districtEdgeCounts,
    mainComponentMask,
  };
}

export function getLoadedKeralaRoadGraph(): KeralaRoadGraph | null {
  return cachedRoadGraph;
}

export function setKeralaRoadGraph(graph: KeralaRoadGraph): void {
  cachedRoadGraph = graph;
}

/**
 * Loads the real imported OSM Kerala road graph from /data/kerala/kerala-roads.json (cached).
 */
export async function loadKeralaRoadGraph(): Promise<KeralaRoadGraph> {
  if (cachedRoadGraph) return cachedRoadGraph;
  if (roadGraphPromise) return roadGraphPromise;

  roadGraphPromise = fetch('/data/kerala/kerala-roads.json')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status} loading Kerala road network`);
      return res.json() as Promise<RawRoadJson>;
    })
    .then((raw) => {
      const built = buildRoadGraphFromRaw(raw);
      cachedRoadGraph = built;
      return built;
    })
    .catch((err) => {
      roadGraphPromise = null;
      throw err;
    });

  return roadGraphPromise;
}

/**
 * Queries real imported OSM road edges intersecting a world-meter bounding box.
 */
export function queryRoadsInBounds(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  graph: KeralaRoadGraph | null = cachedRoadGraph
): KeralaRoadEdge[] {
  if (!graph) return [];
  const gx0 = Math.floor(minX / graph.gridCellSizeM);
  const gx1 = Math.floor(maxX / graph.gridCellSizeM);
  const gz0 = Math.floor(minZ / graph.gridCellSizeM);
  const gz1 = Math.floor(maxZ / graph.gridCellSizeM);
  const seen = new Set<number>();
  const out: KeralaRoadEdge[] = [];

  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const bucket = graph.spatialGrid.get(`${gx},${gz}`);
      if (!bucket) continue;
      for (let i = 0; i < bucket.length; i++) {
        const eid = bucket[i];
        if (seen.has(eid)) continue;
        seen.add(eid);
        const e = graph.edges[eid];
        if (
          e.bbox.maxX >= minX &&
          e.bbox.minX <= maxX &&
          e.bbox.maxZ >= minZ &&
          e.bbox.minZ <= maxZ
        ) {
          out.push(e);
        }
      }
    }
  }
  return out;
}

/**
 * Returns full world-space [x, z] vertices for a road edge (u -> shape... -> v).
 */
export function getEdgeWorldPolyline(
  edge: KeralaRoadEdge,
  graph: KeralaRoadGraph
): Array<[number, number]> {
  const nu = graph.nodes[edge.u];
  const nv = graph.nodes[edge.v];
  const pts: Array<[number, number]> = [[nu.worldX, nu.worldZ]];
  for (let i = 0; i < edge.shape.length; i++) {
    const p = latLonToKeralaWorldXZ(edge.shape[i][0], edge.shape[i][1]);
    pts.push([p.x, p.z]);
  }
  pts.push([nv.worldX, nv.worldZ]);
  return pts;
}

/**
 * Finds the nearest imported OSM road edge within maxDistM of a continuous world position.
 */
export function findNearestRoadAtWorldXZ(
  worldX: number,
  worldZ: number,
  maxDistM = 45,
  graph: KeralaRoadGraph | null = cachedRoadGraph
): { edge: KeralaRoadEdge; distanceM: number } | null {
  if (!graph) return null;
  const candidates = queryRoadsInBounds(
    worldX - maxDistM,
    worldX + maxDistM,
    worldZ - maxDistM,
    worldZ + maxDistM,
    graph
  );
  if (candidates.length === 0) return null;

  let bestEdge: KeralaRoadEdge | null = null;
  let bestDistSq = maxDistM * maxDistM;

  for (let i = 0; i < candidates.length; i++) {
    const e = candidates[i];
    const poly = getEdgeWorldPolyline(e, graph);
    for (let k = 1; k < poly.length; k++) {
      const ax = poly[k - 1][0];
      const az = poly[k - 1][1];
      const bx = poly[k][0];
      const bz = poly[k][1];
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      const t =
        lenSq > 1e-4
          ? Math.max(0, Math.min(1, ((worldX - ax) * dx + (worldZ - az) * dz) / lenSq))
          : 0;
      const px = ax + t * dx;
      const pz = az + t * dz;
      const dSq = (worldX - px) ** 2 + (worldZ - pz) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestEdge = e;
      }
    }
  }

  if (!bestEdge) return null;
  return { edge: bestEdge, distanceM: Math.sqrt(bestDistSq) };
}

// ---------------------------------------------------------------------------
// CONTINUOUS KERALA TERRAIN HEIGHT & SURFACE SAMPLING (MUD-01 + ALL 14 DISTRICTS)
// ---------------------------------------------------------------------------

/**
 * Computes continuous terrain height (meters) for any (worldX, worldZ) in Kerala.
 * - Inside MUD-01 Village Valley core [-240..240]: exact legacy MUD-01 heightfield (100% compatible!)
 * - Outside MUD-01: smoothly blends into real Copernicus DEM GLO-30 macro elevation (scaled
 *   so road grades stay authentically drivable) + regional biome micro-relief.
 */
export function getKeralaContinuousTerrainHeight(
  worldX: number,
  worldZ: number,
  elevationBaseOffsetM = 0
): number {
  const blend = getKeralaWorldBlendFactor(worldX, worldZ);
  if (blend <= 0) {
    return getMud01Height(worldX, worldZ);
  }

  const { lat, lon } = keralaWorldXZToLatLon(worldX, worldZ);
  const demM = sampleCopernicusDemMeters(lat, lon);
  const dist = findKeralaDistrictAtLatLon(lat, lon);
  const biome = BIOME_VISUAL_CONFIGS[dist.biomeProfile];

  // Compress extreme vertical elevation delta gently for playable local Y coordinates while
  // reporting true real-world Copernicus DEM ASL elevation on the HUD altimeter!
  const macroY = (demM - ORIGIN_DEM_BASE_M) * 0.22 - elevationBaseOffsetM;

  // Regional undulating micro-relief (hills in Idukki/Wayanad, flat canals in Alappuzha)
  const n1 = smoothNoise2D(worldX * 0.0042, worldZ * 0.0042) - 0.5;
  const n2 = smoothNoise2D(worldX * 0.015, worldZ * 0.015) - 0.5;
  const micro = (n1 * 0.72 + n2 * 0.28) * biome.microReliefScaleM * 2.0;

  // Gentle backwater canal depressions in Alappuzha
  let canalDip = 0;
  if (dist.biomeProfile === 'alappuzha_backwaters') {
    const canalNoise = smoothNoise2D(worldX * 0.006, worldZ * 0.006);
    if (canalNoise < 0.28) {
      canalDip = -(0.28 - canalNoise) * 6.5;
    }
  }

  const keralaH = macroY + micro + canalDip;
  if (blend >= 1) return keralaH;

  const mud01H = getMud01Height(worldX, worldZ);
  return mud01H * (1 - blend) + keralaH * blend;
}

/**
 * Returns real Copernicus DEM altitude above sea level (meters ASL) for HUD/GPS altimeter.
 */
export function getKeralaRealElevationASL(worldX: number, worldZ: number): number {
  const { lat, lon } = keralaWorldXZToLatLon(worldX, worldZ);
  const demM = sampleCopernicusDemMeters(lat, lon);
  if (isInsideMud01Core(worldX, worldZ)) {
    return Math.round(demM + getMud01Height(worldX, worldZ));
  }
  return Math.round(demM);
}

/**
 * Classifies driving surface anywhere in Kerala:
 * - Inside MUD-01 core: exact 12-surface MUD-01 classifier.
 * - Outside MUD-01: driven by real imported OSM road `surface` / `highway` tags,
 *   weather wetness, and regional Kerala soil/backwater biome!
 */
export function classifyKeralaSurfaceAt(
  worldX: number,
  worldZ: number,
  rainWetness = 0
): SurfaceType {
  if (isInsideMud01Core(worldX, worldZ)) {
    return getMud01TerrainSample(worldX, worldZ, rainWetness).surface;
  }

  const nearRoad = findNearestRoadAtWorldXZ(worldX, worldZ, 16);
  if (nearRoad && nearRoad.distanceM <= nearRoad.edge.widthM * 0.65 + 1.2) {
    const s = nearRoad.edge.surface;
    const hw = nearRoad.edge.highway;
    if (hw === 'track' || s === 'mud' || s === 'dirt' || s === 'earth' || s === 'ground') {
      return rainWetness > 0.35 ? 'deep_mud' : 'mud';
    }
    if (s === 'unpaved' || s === 'laterite' || s === 'gravel' || s === 'compacted') {
      return rainWetness > 0.4 ? 'wet_soil' : 'gravel';
    }
    if (s === 'sand') return 'sand';
    return rainWetness > 0.3 ? 'wet_asphalt' : 'asphalt';
  }

  // Off-road terrain classification based on real district biome & moisture
  const { lat, lon } = keralaWorldXZToLatLon(worldX, worldZ);
  const dist = findKeralaDistrictAtLatLon(lat, lon);
  const n = smoothNoise2D(worldX * 0.012, worldZ * 0.012);

  if (dist.biomeProfile === 'alappuzha_backwaters' && n < 0.25) {
    return 'shallow_water';
  }
  if (dist.biomeProfile === 'idukki_high_range' || dist.biomeProfile === 'wayanad_mountain_forest') {
    if (n > 0.78) return 'rock';
    if (rainWetness > 0.35 && n < 0.42) return 'mud';
    return rainWetness > 0.25 ? 'wet_soil' : 'grass';
  }
  if (dist.biomeProfile === 'northern_laterite_coastal' || dist.biomeProfile === 'southern_coastal_hills') {
    if (n < 0.22) return 'sand';
    if (rainWetness > 0.35 && n > 0.65) return 'mud';
    return rainWetness > 0.25 ? 'wet_soil' : 'dry_soil';
  }
  if (rainWetness > 0.35 && n < 0.38) return 'mud';
  return n > 0.55 ? 'grass' : 'dry_soil';
}

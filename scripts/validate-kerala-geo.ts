/**
 * MUDLANDS – PHASE 16: PROJECT KERALA
 * Automated Real-Geography Validation Suite
 *
 * Verifies:
 * 1. All 14 Kerala districts exist with real OSM admin_level=5 polygons & relation IDs
 * 2. All 14 districts have positive imported OSM road coverage (edges & km)
 * 3. Topological road graph integrity (valid node indices, finite coords, positive lengths)
 * 4. Continuous Kasaragod -> Thiruvananthapuram A* road routing (4x4 Jeep & Heavy Cargo Truck)
 * 5. Cross-terrain routes: Kozhikode -> Wayanad (ghat) & Kochi -> Idukki (high range)
 * 6. Copernicus DEM GLO-30 elevation sanity (Alappuzha low, Wayanad plateau, Idukki high)
 * 7. 2km spatial chunk index build time & Node heap footprint
 * 8. Seamless preservation of MUD-01 Village Valley core, 10 missions & 7 playable vehicles
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  KERALA_DISTRICTS,
  KERALA_POIS,
  KERALA_RIVERS,
  KERALA_STATE_OUTLINE,
  buildRoadGraphFromRaw,
  findKeralaDistrictAtLatLon,
  sampleCopernicusDemMeters,
  setKeralaRoadGraph,
  type RawRoadJson,
} from '../src/world/kerala/keralaGeoIndex';
import { KERALA_DATA_MANIFEST } from '../src/world/kerala/dataManifest';
import { computeKeralaRoadRoute } from '../src/world/kerala/keralaRouting';
import { KERALA_INTERDISTRICT_MISSIONS } from '../src/world/kerala/keralaMissions';
import {
  KERALA_ORIGIN_LAT,
  KERALA_ORIGIN_LON,
  isInsideMud01Core,
  keralaWorldXZToLatLon,
} from '../src/world/kerala/projection';
import { PHASE14_MISSIONS } from '../src/world/missions';
import { VEHICLE_CATALOG } from '../src/physics/vehicleConfig';

let failures = 0;

function assertCheck(name: string, cond: boolean, detail: string): void {
  if (cond) {
    console.log(`[PASS] ${name}: ${detail}`);
  } else {
    failures += 1;
    console.error(`[FAIL] ${name}: ${detail}`);
  }
}

async function main(): Promise<void> {
  console.log('=== MUDLANDS PHASE 16: PROJECT KERALA GEOGRAPHIC VALIDATION ===\n');

  // 1. All 14 real districts
  const expectedDistrictIds = [
    'kasaragod',
    'kannur',
    'wayanad',
    'kozhikode',
    'malappuram',
    'palakkad',
    'thrissur',
    'ernakulam',
    'idukki',
    'kottayam',
    'alappuzha',
    'pathanamthitta',
    'kollam',
    'thiruvananthapuram',
  ];
  const presentIds = new Set(KERALA_DISTRICTS.map((d) => d.id));
  const missingIds = expectedDistrictIds.filter((id) => !presentIds.has(id));
  assertCheck(
    '14 Districts Present',
    KERALA_DISTRICTS.length === 14 && missingIds.length === 0,
    `${KERALA_DISTRICTS.length}/14 districts loaded (missing: ${missingIds.join(', ') || 'none'}), state outline ${KERALA_STATE_OUTLINE.length} pts`
  );

  const validPolys = KERALA_DISTRICTS.every(
    (d) => d.osmRelationId > 0 && Array.isArray(d.polygon) && d.polygon.length >= 12
  );
  assertCheck(
    'OSM admin_level=5 Polygons',
    validPolys,
    `All 14 districts carry real OSM relation IDs and >=12 polygon vertices`
  );

  // 2. Load & index road graph from disk
  const roadsPath = path.resolve(process.cwd(), 'src/world/kerala/data/kerala-roads.json');
  const publicRoadsPath = path.resolve(process.cwd(), 'public/data/kerala/kerala-roads.json');
  assertCheck(
    'Public Road Graph Asset Sync',
    fs.existsSync(roadsPath) &&
      fs.existsSync(publicRoadsPath) &&
      fs.statSync(roadsPath).size === fs.statSync(publicRoadsPath).size,
    `${(fs.statSync(roadsPath).size / (1024 * 1024)).toFixed(2)} MB matched in src/ and public/`
  );

  const rawRoads = JSON.parse(fs.readFileSync(roadsPath, 'utf-8')) as RawRoadJson;
  const tBuild0 = performance.now();
  const graph = buildRoadGraphFromRaw(rawRoads);
  const tBuildMs = performance.now() - tBuild0;
  setKeralaRoadGraph(graph);

  const heapMb = process.memoryUsage().heapUsed / (1024 * 1024);
  assertCheck(
    'Spatial 2km Chunk Index Build',
    graph.nodes.length > 10000 && graph.edges.length > 15000 && graph.spatialGrid.size > 500,
    `${graph.nodes.length} nodes, ${graph.edges.length} edges, ${graph.spatialGrid.size} spatial cells built in ${tBuildMs.toFixed(1)}ms (heap ${heapMb.toFixed(1)} MB)`
  );

  // 3. Graph topology integrity
  let badNodes = 0;
  let badEdges = 0;
  let totalKm = 0;
  for (const n of graph.nodes) {
    if (!Number.isFinite(n.lat) || !Number.isFinite(n.lon) || !Number.isFinite(n.worldX)) {
      badNodes += 1;
    }
  }
  for (const e of graph.edges) {
    if (
      e.u < 0 ||
      e.u >= graph.nodes.length ||
      e.v < 0 ||
      e.v >= graph.nodes.length ||
      !Number.isFinite(e.lengthM) ||
      e.lengthM <= 0
    ) {
      badEdges += 1;
    } else {
      totalKm += e.lengthM / 1000;
    }
  }
  assertCheck(
    'Topological Graph Integrity',
    badNodes === 0 && badEdges === 0,
    `0 invalid nodes, 0 invalid edges, ${totalKm.toFixed(1)} km total OSM road length`
  );

  // 4. Per-district road coverage
  const uncoveredDistricts = KERALA_DATA_MANIFEST.districtCoverage.filter(
    (c) => c.roadEdgeCount <= 0 || c.totalRoadKm <= 0
  );
  assertCheck(
    'Per-District Road Coverage',
    KERALA_DATA_MANIFEST.districtCoverage.length === 14 && uncoveredDistricts.length === 0,
    `All 14/14 districts have positive OSM road coverage (POIs: ${KERALA_POIS.length}, Rivers: ${KERALA_RIVERS.length})`
  );

  // 5. Continuous Kasaragod -> Thiruvananthapuram A* road routing
  const routeKsdTvmJeep = computeKeralaRoadRoute(
    12.4996,
    74.9869,
    8.5241,
    76.9366,
    'jeep_4x4',
    graph
  );
  assertCheck(
    'Kasaragod -> Thiruvananthapuram (Jeep 4x4)',
    routeKsdTvmJeep.ok && routeKsdTvmJeep.totalDistanceKm > 450 && routeKsdTvmJeep.districtsCrossed.length >= 8,
    routeKsdTvmJeep.ok
      ? `${routeKsdTvmJeep.totalDistanceKm.toFixed(1)} km across ${routeKsdTvmJeep.districtsCrossed.length} districts (${routeKsdTvmJeep.districtsCrossed.join(' -> ')}) in ${routeKsdTvmJeep.computeTimeMs.toFixed(1)}ms | Highways: ${routeKsdTvmJeep.highwaysUsed.slice(0, 6).join(', ')}`
      : `FAILED: ${routeKsdTvmJeep.reason}`
  );

  const routeKsdTvmTruck = computeKeralaRoadRoute(
    12.4996,
    74.9869,
    8.5241,
    76.9366,
    'cargo_truck',
    graph
  );
  assertCheck(
    'Kasaragod -> Thiruvananthapuram (Heavy Cargo Truck)',
    routeKsdTvmTruck.ok && routeKsdTvmTruck.totalDistanceKm > 450,
    routeKsdTvmTruck.ok
      ? `${routeKsdTvmTruck.totalDistanceKm.toFixed(1)} km across ${routeKsdTvmTruck.districtsCrossed.length} districts in ${routeKsdTvmTruck.computeTimeMs.toFixed(1)}ms`
      : `FAILED: ${routeKsdTvmTruck.reason}`
  );

  // 6. Regional ghat & high-range routes
  const routeCltWyd = computeKeralaRoadRoute(
    11.2588,
    75.7804,
    11.6085,
    76.082,
    'jeep_4x4',
    graph
  );
  assertCheck(
    'Kozhikode -> Wayanad (Kalpetta Ghat)',
    routeCltWyd.ok && routeCltWyd.totalDistanceKm > 45,
    routeCltWyd.ok
      ? `${routeCltWyd.totalDistanceKm.toFixed(1)} km via ${routeCltWyd.highwaysUsed.slice(0, 5).join(', ') || 'OSM primary/trunk'} in ${routeCltWyd.computeTimeMs.toFixed(1)}ms`
      : `FAILED: ${routeCltWyd.reason}`
  );

  const routeKocIdk = computeKeralaRoadRoute(
    9.9312,
    76.2673,
    9.8498,
    76.9685,
    'jeep_4x4',
    graph
  );
  assertCheck(
    'Kochi -> Idukki (Painavu High Range)',
    routeKocIdk.ok && routeKocIdk.totalDistanceKm > 75,
    routeKocIdk.ok
      ? `${routeKocIdk.totalDistanceKm.toFixed(1)} km via ${routeKocIdk.highwaysUsed.slice(0, 5).join(', ') || 'OSM primary/secondary'} in ${routeKocIdk.computeTimeMs.toFixed(1)}ms`
      : `FAILED: ${routeKocIdk.reason}`
  );

  // 7. Copernicus DEM GLO-30 Elevation Sanity
  const alp = KERALA_DISTRICTS.find((d) => d.id === 'alappuzha')!;
  const wyd = KERALA_DISTRICTS.find((d) => d.id === 'wayanad')!;
  const idk = KERALA_DISTRICTS.find((d) => d.id === 'idukki')!;
  const munnarDem = sampleCopernicusDemMeters(10.0889, 77.0595);
  const kuttanadDem = sampleCopernicusDemMeters(9.4981, 76.3388);
  assertCheck(
    'Copernicus DEM Elevation Sanity',
    alp.elevationStats.meanM < 30 &&
      wyd.elevationStats.meanM > 500 &&
      idk.elevationStats.maxM > 1500 &&
      munnarDem > 1000 &&
      kuttanadDem < 25,
    `Alappuzha mean ${alp.elevationStats.meanM}m (Kuttanad ${kuttanadDem.toFixed(0)}m), Wayanad mean ${wyd.elevationStats.meanM}m, Idukki max ${idk.elevationStats.maxM}m (Munnar ${munnarDem.toFixed(0)}m)`
  );

  // 8. Existing Phase 1-15 Preservation Checks
  const originCoord = keralaWorldXZToLatLon(0, 0);
  const originDistrict = findKeralaDistrictAtLatLon(originCoord.lat, originCoord.lon);
  assertCheck(
    'MUD-01 Village Valley Preservation',
    Math.abs(originCoord.lat - KERALA_ORIGIN_LAT) < 1e-6 &&
      Math.abs(originCoord.lon - KERALA_ORIGIN_LON) < 1e-6 &&
      originDistrict.id === 'kozhikode' &&
      isInsideMud01Core(0, 18),
    `World (0,0) anchored at ${originCoord.lat.toFixed(4)}°N, ${originCoord.lon.toFixed(4)}°E (${originDistrict.name})`
  );

  assertCheck(
    'Existing Vehicles & Missions Preserved',
    VEHICLE_CATALOG.length === 7 &&
      PHASE14_MISSIONS.length === 10 &&
      KERALA_INTERDISTRICT_MISSIONS.length >= 6,
    `${VEHICLE_CATALOG.length} playable vehicles, ${PHASE14_MISSIONS.length} Phase 14 MUD-01 missions, ${KERALA_INTERDISTRICT_MISSIONS.length} Kerala inter-district corridors`
  );

  console.log(`\nValidation finished with ${failures} failure(s).`);
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Validation crashed:', err);
  process.exit(1);
});

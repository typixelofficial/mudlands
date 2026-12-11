/**
 * MUDLANDS – PHASE 16: PROJECT KERALA
 * Real Topological A* Road-Graph Routing Engine
 *
 * Routes strictly over imported OpenStreetMap road edges connected at shared
 * OSM node IDs (never creates fake proximity jumps!). Supports vehicle-class
 * suitability rules (heavy trucks avoid tracks/narrow roads; 4x4s can use tracks)
 * and respects OSM oneway tags.
 */

import type { VehicleCategory } from '../../types/game';
import {
  getKeralaDistrictById,
  getLoadedKeralaRoadGraph,
  type KeralaRoadGraph as GraphType,
} from './keralaGeoIndex';
import { computeBearingDeg, haversineMeters } from './projection';

export interface RouteTurnInstruction {
  nodeId: number;
  lat: number;
  lon: number;
  roadLabel: string;
  highway: string;
  districtName: string;
  distanceFromStartKm: number;
  bearingDeg: number;
}

export interface KeralaComputedRoute {
  ok: boolean;
  reason?: string;
  originLatLon: [number, number];
  destLatLon: [number, number];
  startNodeId: number;
  endNodeId: number;
  totalDistanceKm: number;
  estimatedMinutes: number;
  edgeIds: number[];
  polylineLatLon: [number, number][];
  districtsCrossed: string[];
  highwaysUsed: string[];
  turns: RouteTurnInstruction[];
  computeTimeMs: number;
  vehicleClassMode: 'heavy_truck' | 'light_4x4' | 'standard';
}

// Binary min-heap for fast A* over 27k+ nodes (< 15ms across all of Kerala)
class MinHeap {
  private ids: number[] = [];
  private scores: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, score: number): void {
    this.ids.push(id);
    this.scores.push(score);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.scores[p] <= this.scores[i]) break;
      this.swap(p, i);
      i = p;
    }
  }

  pop(): number {
    const top = this.ids[0];
    const lastId = this.ids.pop()!;
    const lastScore = this.scores.pop()!;
    if (this.ids.length > 0) {
      this.ids[0] = lastId;
      this.scores[0] = lastScore;
      let i = 0;
      const n = this.ids.length;
      while (true) {
        const l = i * 2 + 1;
        const r = l + 1;
        let smallest = i;
        if (l < n && this.scores[l] < this.scores[smallest]) smallest = l;
        if (r < n && this.scores[r] < this.scores[smallest]) smallest = r;
        if (smallest === i) break;
        this.swap(i, smallest);
        i = smallest;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    const ti = this.ids[a];
    this.ids[a] = this.ids[b];
    this.ids[b] = ti;
    const ts = this.scores[a];
    this.scores[a] = this.scores[b];
    this.scores[b] = ts;
  }
}

export function getRoutingVehicleClass(
  category?: VehicleCategory
): 'heavy_truck' | 'light_4x4' | 'standard' {
  if (
    category === 'log_truck' ||
    category === 'cargo_truck' ||
    category === 'flatbed_truck' ||
    category === 'recovery_truck'
  ) {
    return 'heavy_truck';
  }
  if (
    category === 'jeep_4x4' ||
    category === 'pickup_truck' ||
    category === 'tractor' ||
    category === 'offroad_bike' ||
    category === 'adventure_moto' ||
    category === 'rally_car'
  ) {
    return 'light_4x4';
  }
  return 'standard';
}

/**
 * Snaps a WGS84 coordinate to the nearest topological node in the imported OSM road graph.
 * Prefers connected highway/secondary nodes for reliable inter-district routing.
 */
export function findNearestGraphNode(
  lat: number,
  lon: number,
  graph: GraphType,
  preferMainRoad = false
): number {
  let bestId = 0;
  let bestScore = Infinity;

  for (let i = 0; i < graph.nodes.length; i++) {
    const n = graph.nodes[i];
    const inc = graph.adj[i];
    if (inc.length === 0) continue;
    const dLat = (n.lat - lat) * 110574;
    const dLon = (n.lon - lon) * 109100;
    let dist = Math.hypot(dLat, dLon);

    // Strongly prefer nodes inside Kerala's continuous statewide connected component
    if (graph.mainComponentMask && graph.mainComponentMask[i] === 0) {
      dist += 150_000;
    }

    if (preferMainRoad) {
      let hasMain = false;
      let hasBidirectionalOrMulti = inc.length >= 2;
      for (let k = 0; k < inc.length; k++) {
        const edge = graph.edges[inc[k]];
        const hw = edge.highway;
        if (hw === 'motorway' || hw === 'trunk' || hw === 'primary' || hw === 'secondary') {
          hasMain = true;
        }
        if (edge.oneway === 0) hasBidirectionalOrMulti = true;
      }
      if (!hasMain) dist += 6000;
      if (!hasBidirectionalOrMulti) dist += 4000;
    }
    if (dist < bestScore) {
      bestScore = dist;
      bestId = i;
    }
  }
  return bestId;
}

/**
 * Computes the fastest vehicle-appropriate route across Kerala's real imported OSM road graph.
 */
export function computeKeralaRoadRoute(
  originLat: number,
  originLon: number,
  destLat: number,
  destLon: number,
  vehicleCategory?: VehicleCategory,
  graphInput?: GraphType | null
): KeralaComputedRoute {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const graph = graphInput ?? getLoadedKeralaRoadGraph();
  const vehicleClassMode = getRoutingVehicleClass(vehicleCategory);

  if (!graph || graph.nodes.length === 0) {
    return {
      ok: false,
      reason: 'Kerala road graph is still loading.',
      originLatLon: [originLat, originLon],
      destLatLon: [destLat, destLon],
      startNodeId: -1,
      endNodeId: -1,
      totalDistanceKm: 0,
      estimatedMinutes: 0,
      edgeIds: [],
      polylineLatLon: [],
      districtsCrossed: [],
      highwaysUsed: [],
      turns: [],
      computeTimeMs: 0,
      vehicleClassMode,
    };
  }

  const startId = findNearestGraphNode(originLat, originLon, graph, true);
  const goalId = findNearestGraphNode(destLat, destLon, graph, true);

  if (startId === goalId) {
    const n = graph.nodes[startId];
    return {
      ok: true,
      originLatLon: [originLat, originLon],
      destLatLon: [destLat, destLon],
      startNodeId: startId,
      endNodeId: goalId,
      totalDistanceKm: 0,
      estimatedMinutes: 0,
      edgeIds: [],
      polylineLatLon: [[n.lat, n.lon]],
      districtsCrossed: [getKeralaDistrictById(n.districtId)?.name ?? n.districtId],
      highwaysUsed: [],
      turns: [],
      computeTimeMs: 0,
      vehicleClassMode,
    };
  }

  const N = graph.nodes.length;
  const gCost = new Float64Array(N).fill(Infinity);
  const parentNode = new Int32Array(N).fill(-1);
  const parentEdge = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);

  const goalNode = graph.nodes[goalId];
  const maxHeuristicSpeedMs = 95 / 3.6; // optimistic upper bound (95 km/h) so A* stays admissible

  const heuristicSec = (nid: number): number => {
    const n = graph.nodes[nid];
    const distM = haversineMeters(n.lat, n.lon, goalNode.lat, goalNode.lon);
    return distM / maxHeuristicSpeedMs;
  };

  const open = new MinHeap();
  gCost[startId] = 0;
  open.push(startId, heuristicSec(startId));

  let found = false;
  while (open.size > 0) {
    const cur = open.pop();
    if (cur === goalId) {
      found = true;
      break;
    }
    if (closed[cur]) continue;
    closed[cur] = 1;

    const incEdges = graph.adj[cur];
    const curG = gCost[cur];

    for (let i = 0; i < incEdges.length; i++) {
      const eid = incEdges[i];
      const e = graph.edges[eid];

      // Strict oneway enforcement
      let next: number;
      if (e.u === cur) {
        if (e.oneway === -1) continue;
        next = e.v;
      } else {
        if (e.oneway === 1) continue;
        next = e.u;
      }
      if (closed[next]) continue;

      // Vehicle-appropriate road filtering & cost weighting
      if (vehicleClassMode === 'heavy_truck') {
        if (e.highway === 'track' || e.widthM < 4.0) continue;
      }

      let effectiveKmh = e.maxspeed;
      let penalty = 1.0;

      if (e.highway === 'motorway' || e.highway === 'trunk') {
        effectiveKmh = Math.min(80, Math.max(55, e.maxspeed));
        penalty = 0.92; // Prefer National Highways for inter-district travel
      } else if (e.highway === 'primary') {
        effectiveKmh = Math.min(62, Math.max(45, e.maxspeed));
        penalty = 1.0;
      } else if (e.highway === 'secondary') {
        effectiveKmh = Math.min(48, Math.max(35, e.maxspeed));
        penalty = 1.15;
      } else if (e.highway === 'unclassified') {
        effectiveKmh = 30;
        penalty = vehicleClassMode === 'heavy_truck' ? 2.4 : 1.45;
      } else if (e.highway === 'track') {
        effectiveKmh = vehicleClassMode === 'light_4x4' ? 22 : 14;
        penalty = vehicleClassMode === 'light_4x4' ? 1.65 : 3.2;
      }

      const travelSec = (e.lengthM / (effectiveKmh / 3.6)) * penalty;
      const candG = curG + travelSec;
      if (candG < gCost[next]) {
        gCost[next] = candG;
        parentNode[next] = cur;
        parentEdge[next] = eid;
        open.push(next, candG + heuristicSec(next));
      }
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  if (!found) {
    return {
      ok: false,
      reason: 'No connected road path found between selected OSM nodes (disconnected component or vehicle restriction).',
      originLatLon: [originLat, originLon],
      destLatLon: [destLat, destLon],
      startNodeId: startId,
      endNodeId: goalId,
      totalDistanceKm: 0,
      estimatedMinutes: 0,
      edgeIds: [],
      polylineLatLon: [],
      districtsCrossed: [],
      highwaysUsed: [],
      turns: [],
      computeTimeMs: Math.round((t1 - t0) * 10) / 10,
      vehicleClassMode,
    };
  }

  // Reconstruct ordered edge sequence
  const revEdges: number[] = [];
  const revNodes: number[] = [goalId];
  let curr = goalId;
  while (curr !== startId && parentEdge[curr] !== -1) {
    revEdges.push(parentEdge[curr]);
    curr = parentNode[curr];
    revNodes.push(curr);
  }
  revEdges.reverse();
  revNodes.reverse();

  const polylineLatLon: [number, number][] = [];
  const districtsSet = new Set<string>();
  const highwaysSet = new Set<string>();
  const turns: RouteTurnInstruction[] = [];

  let totalMeters = 0;
  let estSecTotal = 0;
  let lastRoadLabel = '';

  for (let i = 0; i < revEdges.length; i++) {
    const eid = revEdges[i];
    const e = graph.edges[eid];
    const fromN = revNodes[i];
    const toN = revNodes[i + 1];
    const nFrom = graph.nodes[fromN];
    const nTo = graph.nodes[toN];

    const segPts: [number, number][] =
      e.u === fromN
        ? [[nFrom.lat, nFrom.lon], ...e.shape, [nTo.lat, nTo.lon]]
        : [[nFrom.lat, nFrom.lon], ...[...e.shape].reverse(), [nTo.lat, nTo.lon]];

    if (polylineLatLon.length === 0) {
      polylineLatLon.push(...segPts);
    } else {
      polylineLatLon.push(...segPts.slice(1));
    }

    const dName = getKeralaDistrictById(e.districtId)?.name ?? e.districtId;
    districtsSet.add(dName);

    const roadLabel = e.ref
      ? e.name
        ? `${e.ref} (${e.name})`
        : e.ref
      : e.name || `${e.highway.toUpperCase()} Road`;
    if (e.ref) highwaysSet.add(e.ref);

    if (roadLabel !== lastRoadLabel && turns.length < 40) {
      turns.push({
        nodeId: fromN,
        lat: nFrom.lat,
        lon: nFrom.lon,
        roadLabel,
        highway: e.highway,
        districtName: dName,
        distanceFromStartKm: Math.round(totalMeters / 100) / 10,
        bearingDeg: Math.round(computeBearingDeg(nFrom.lat, nFrom.lon, nTo.lat, nTo.lon)),
      });
      lastRoadLabel = roadLabel;
    }

    totalMeters += e.lengthM;
    estSecTotal += e.lengthM / (Math.max(20, e.maxspeed * 0.78) / 3.6);
  }

  return {
    ok: true,
    originLatLon: [originLat, originLon],
    destLatLon: [destLat, destLon],
    startNodeId: startId,
    endNodeId: goalId,
    totalDistanceKm: Math.round(totalMeters / 100) / 10,
    estimatedMinutes: Math.max(1, Math.round(estSecTotal / 60)),
    edgeIds: revEdges,
    polylineLatLon,
    districtsCrossed: Array.from(districtsSet),
    highwaysUsed: Array.from(highwaysSet).slice(0, 18),
    turns,
    computeTimeMs: Math.round((t1 - t0) * 10) / 10,
    vehicleClassMode,
  };
}

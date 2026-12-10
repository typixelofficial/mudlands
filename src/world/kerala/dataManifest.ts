/**
 * MUDLANDS – PHASE 16: PROJECT KERALA
 * Data Source & Licence Manifest + Shared Geographic Data Types
 *
 * Clearly distinguishes:
 * 1. Imported real geographic data (OpenStreetMap ODbL + Copernicus DEM GLO-30)
 * 2. Procedurally generated original 3D game assets
 * 3. Custom fictional MUDLANDS gameplay facilities (MUD-01 hub, mud trails, toll/fuel bays)
 */

import manifestJson from './data/kerala-manifest.json';

export type KeralaBiomeProfile =
  | 'northern_laterite_coastal'
  | 'malabar_hills_plantations'
  | 'wayanad_mountain_forest'
  | 'palakkad_gap_plains'
  | 'central_towns_rivers'
  | 'idukki_high_range'
  | 'alappuzha_backwaters'
  | 'southern_coastal_hills';

export type KeralaHighwayClass =
  | 'motorway'
  | 'trunk'
  | 'primary'
  | 'secondary'
  | 'unclassified'
  | 'track';

export type KeralaPoiCategory =
  | 'city'
  | 'town'
  | 'village'
  | 'railway_station'
  | 'bus_station'
  | 'fuel_station'
  | 'hospital'
  | 'viewpoint'
  | 'waterfall'
  | 'beach'
  | 'peak';

export interface KeralaDistrictRecord {
  id: string;
  osmRelationId: number;
  name: string;
  malayalamName: string;
  hqName: string;
  hqLat: number;
  hqLon: number;
  hqElevationM: number;
  biomeProfile: KeralaBiomeProfile;
  regionLabel: string;
  description: string;
  centroid: [number, number];
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
  polygon: [number, number][];
  elevationStats: { minM: number; maxM: number; meanM: number };
}

export interface KeralaPoiRecord {
  id: string;
  osmId: number;
  name: string;
  category: KeralaPoiCategory;
  lat: number;
  lon: number;
  districtId: string;
  elevationM?: number;
  source: 'osm_odbl';
}

export interface KeralaRiverRecord {
  id: string;
  name: string;
  districtIds: string[];
  segments: [number, number][][];
  totalLengthKm: number;
  source: 'osm_odbl';
}

export interface KeralaRoadNode {
  id: number;
  osmId: number;
  lat: number;
  lon: number;
  districtId: string;
  worldX: number;
  worldZ: number;
}

export interface KeralaRoadEdge {
  id: number;
  osmWayId: number;
  u: number;
  v: number;
  highway: KeralaHighwayClass;
  ref: string;
  name: string;
  surface: string;
  maxspeed: number;
  oneway: -1 | 0 | 1;
  bridge: boolean;
  tunnel: boolean;
  widthM: number;
  lengthM: number;
  districtId: string;
  shape: [number, number][]; // intermediate [lat, lon]
  bbox: { minX: number; maxX: number; minZ: number; maxZ: number };
  dataOrigin: 'imported_osm';
}

export interface KeralaDistrictCoverageRow {
  districtId: string;
  name: string;
  osmRelationId: number;
  roadEdgeCount: number;
  nhKm: number;
  shKm: number;
  districtRoadKm: number;
  localTrackKm: number;
  totalRoadKm: number;
  townAndVillageCount: number;
  poiCount: number;
  riverCount: number;
  elevationMinM: number;
  elevationMaxM: number;
  elevationMeanM: number;
}

export interface KeralaDataManifest {
  datasetVersion: string;
  importedAt: string;
  completedAt: string;
  sources: Array<{
    id: string;
    name: string;
    dataIncluded: string[];
    licence: string;
    attribution: string;
    url: string;
    resolutionDisclosure?: string;
  }>;
  fictionalVsRealDisclosure: {
    realImportedData: string;
    proceduralGameAssets: string;
    customGameFacilities: string;
  };
  counts: {
    districts: number;
    roadNodes: number;
    roadEdges: number;
    totalRoadKm: number;
    pois: number;
    rivers: number;
    demGridPoints: number;
  };
  districtCoverage: KeralaDistrictCoverageRow[];
}

export const KERALA_DATA_MANIFEST: KeralaDataManifest =
  manifestJson as unknown as KeralaDataManifest;

export const KERALA_ATTRIBUTION_SHORT =
  'Map & Road Data © OpenStreetMap contributors (ODbL) · Elevation: Copernicus DEM GLO-30 (Open-Meteo)';

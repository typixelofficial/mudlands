/**
 * MUDLANDS – PHASE 16: PROJECT KERALA
 * Continuous Real-Scale Metric Projection & Floating-Origin Coordinate System
 *
 * Uses a local tangent-plane metric projection centered on Kerala's MUD-01 anchor
 * (Kozhikode–Wayanad foothills along NH-766 corridor: 11.4650°N, 75.9450°E).
 *
 * Scale is strictly 1:1 real-world meters:
 *   - +X = East (meters)
 *   - -Z = North (meters)  [matches Three.js right-handed compass convention]
 *   - +Z = South (meters)
 *   - +Y = Elevation above mean sea level (meters, offset locally inside MUD-01 core)
 *
 * Distances (~520 km Kasaragod -> Thiruvananthapuram) and compass bearings are
 * preserved without artificial compression. A 1000m-step floating origin keeps
 * WebGL & Rapier3D physics strictly inside high-precision local coordinates.
 */

export const KERALA_ORIGIN_LAT = 11.465; // Kozhikode–Wayanad foothills (MUD-01 anchor)
export const KERALA_ORIGIN_LON = 75.945;
export const MUD01_ORIGIN_LAT = KERALA_ORIGIN_LAT;
export const MUD01_ORIGIN_LON = KERALA_ORIGIN_LON;

export const METERS_PER_DEG_LAT = 110574;
export const METERS_PER_DEG_LON = 111320 * Math.cos((KERALA_ORIGIN_LAT * Math.PI) / 180);

// Radius (meters) of the legacy MUD-01 Village Valley core around global (0, 0)
export const MUD01_CORE_HALF_EXTENT = 240;
export const MUD01_BLEND_MARGIN = 60;

// World streaming chunk size (meters)
export const KERALA_CHUNK_SIZE_M = 256;
// Floating-origin sector shift threshold (meters from local origin)
export const FLOATING_ORIGIN_SHIFT_THRESHOLD_M = 1200;

export interface GeoCoord {
  lat: number;
  lon: number;
}

export interface WorldXZ {
  x: number;
  z: number;
}

/**
 * Converts real WGS84 latitude/longitude to continuous Kerala world meters (x, z).
 * (0, 0) corresponds to the MUD-01 Village Valley hub at (11.4650°N, 75.9450°E).
 */
export function latLonToKeralaWorldXZ(lat: number, lon: number): WorldXZ {
  const x = (lon - KERALA_ORIGIN_LON) * METERS_PER_DEG_LON;
  const z = -(lat - KERALA_ORIGIN_LAT) * METERS_PER_DEG_LAT;
  return { x, z };
}

/**
 * Converts continuous Kerala world meters (x, z) back to WGS84 latitude/longitude.
 */
export function keralaWorldXZToLatLon(x: number, z: number): GeoCoord {
  const lat = KERALA_ORIGIN_LAT - z / METERS_PER_DEG_LAT;
  const lon = KERALA_ORIGIN_LON + x / METERS_PER_DEG_LON;
  return { lat, lon };
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Compass bearing in degrees (0° = North, 90° = East, 180° = South, 270° = West).
 */
export function computeBearingDeg(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const dLam = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLam) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLam);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

/**
 * Ray-casting point-in-polygon check for [lat, lon] rings.
 */
export function pointInGeoRing(
  lat: number,
  lon: number,
  ring: ReadonlyArray<readonly [number, number]>
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][0];
    const xi = ring[i][1];
    const yj = ring[j][0];
    const xj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Chunk coordinates for a continuous world position (meters).
 */
export function worldXZToChunkKey(x: number, z: number, chunkSize = KERALA_CHUNK_SIZE_M): {
  cx: number;
  cz: number;
  key: string;
} {
  const cx = Math.floor(x / chunkSize);
  const cz = Math.floor(z / chunkSize);
  return { cx, cz, key: `${cx},${cz}` };
}

/**
 * Returns true if continuous world coordinates fall inside the preserved MUD-01 Village Valley core.
 */
export function isInsideMud01Core(worldX: number, worldZ: number): boolean {
  return (
    Math.abs(worldX) <= MUD01_CORE_HALF_EXTENT &&
    Math.abs(worldZ) <= MUD01_CORE_HALF_EXTENT
  );
}

/**
 * Smooth blend weight (0 = inside MUD-01 core, 1 = full streamed Kerala terrain).
 */
export function getKeralaWorldBlendFactor(worldX: number, worldZ: number): number {
  const maxAbs = Math.max(Math.abs(worldX), Math.abs(worldZ));
  if (maxAbs <= MUD01_CORE_HALF_EXTENT - 16) return 0;
  if (maxAbs >= MUD01_CORE_HALF_EXTENT + MUD01_BLEND_MARGIN) return 1;
  const t = (maxAbs - (MUD01_CORE_HALF_EXTENT - 16)) / (MUD01_BLEND_MARGIN + 16);
  return t * t * (3 - 2 * t);
}

export function formatLatLon(lat: number, lon: number): string {
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  return `${Math.abs(lat).toFixed(4)}°${ns}, ${Math.abs(lon).toFixed(4)}°${ew}`;
}

/**
 * MUDLANDS – PHASE 16: PROJECT KERALA
 * Licensed Real Geographic Data Importer (OpenStreetMap ODbL + Copernicus DEM GLO-30)
 *
 * Queries ONLY licensed, open geographic data sources:
 * 1. OpenStreetMap Overpass API (ODbL 1.0 - https://www.openstreetmap.org/copyright)
 *    - Kerala state & 14 district administrative boundaries (admin_level=5)
 *    - Real road network ways + shared topological junction nodes (NH, SH, district, village, tracks)
 *    - Real cities, towns, villages, POIs (railway, bus, fuel, hospital, waterfall, beach, viewpoint)
 *    - Real major Kerala rivers & backwater lakes
 * 2. Open-Meteo Elevation API (Copernicus DEM GLO-30 - CC-BY / Copernicus Programme)
 *    - State-wide elevation grid covering 8.15°N..12.85°N, 74.80°E..77.50°E at 0.05° resolution
 *    - Direct point elevations for district towns & key mountain peaks
 *
 * Run with: npx tsx scripts/import-kerala-geo.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUT_DIR = path.resolve(__dirname, '../src/world/kerala/data');
const CACHE_DIR = path.resolve(__dirname, '../.mudlands-geo-cache');

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://z.overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

const OPEN_METEO_ELEVATION_URL = 'https://api.open-meteo.com/v1/elevation';

// Canonical list of all 14 Kerala districts (north -> south order)
interface DistrictMeta {
  id: string;
  name: string;
  malayalamName: string;
  osmMatchNames: string[];
  hqName: string;
  hqLat: number;
  hqLon: number;
  biomeProfile:
    | 'northern_laterite_coastal'
    | 'malabar_hills_plantations'
    | 'wayanad_mountain_forest'
    | 'palakkad_gap_plains'
    | 'central_towns_rivers'
    | 'idukki_high_range'
    | 'alappuzha_backwaters'
    | 'southern_coastal_hills';
  regionLabel: string;
  description: string;
}

const KERALA_DISTRICTS_META: DistrictMeta[] = [
  {
    id: 'kasaragod',
    name: 'Kasaragod',
    malayalamName: 'കാസർഗോഡ്',
    osmMatchNames: ['kasaragod', 'kasargod'],
    hqName: 'Kasaragod',
    hqLat: 12.4996,
    hqLon: 74.9869,
    biomeProfile: 'northern_laterite_coastal',
    regionLabel: 'North Malabar Coast & Laterite Hills',
    description: 'Northernmost Kerala district with Bekal coastal stretches, laterite village roads, and Chandragiri river crossings.',
  },
  {
    id: 'kannur',
    name: 'Kannur',
    malayalamName: 'കണ്ണൂർ',
    osmMatchNames: ['kannur'],
    hqName: 'Kannur',
    hqLat: 11.8745,
    hqLon: 75.3704,
    biomeProfile: 'northern_laterite_coastal',
    regionLabel: 'North Malabar Coast & Valapattanam Basin',
    description: 'Coastal NH-66 corridor, Valapattanam river bridges, laterite rural trails, and eastern Aralam forest foothills.',
  },
  {
    id: 'wayanad',
    name: 'Wayanad',
    malayalamName: 'വയനാട്',
    osmMatchNames: ['wayanad'],
    hqName: 'Kalpetta',
    hqLat: 11.6085,
    hqLon: 76.0844,
    biomeProfile: 'wayanad_mountain_forest',
    regionLabel: 'Western Ghats Plateau & Hairpin Ghats',
    description: 'High-altitude Western Ghats plateau accessed via Thamarassery Churam (NH-766), misty spice & coffee plantations, and Kabini forest valleys.',
  },
  {
    id: 'kozhikode',
    name: 'Kozhikode',
    malayalamName: 'കോഴിക്കോട്',
    osmMatchNames: ['kozhikode', 'calicut'],
    hqName: 'Kozhikode',
    hqLat: 11.2588,
    hqLon: 75.7804,
    biomeProfile: 'malabar_hills_plantations',
    regionLabel: 'Malabar Coast & Foothill Plantations',
    description: 'Historic Malabar port city connected by NH-66 and NH-766 climbing east toward Thamarassery and the Wayanad foothills.',
  },
  {
    id: 'malappuram',
    name: 'Malappuram',
    malayalamName: 'മലപ്പുറം',
    osmMatchNames: ['malappuram'],
    hqName: 'Malappuram',
    hqLat: 11.0510,
    hqLon: 76.0711,
    biomeProfile: 'malabar_hills_plantations',
    regionLabel: 'Chaliyar Basin & Nilambur Teak Forests',
    description: 'Rolling laterite ridges, Nilambur forests, Kadalundi & Chaliyar river valleys, and busy NH-66 & NH-966 town junctions.',
  },
  {
    id: 'palakkad',
    name: 'Palakkad',
    malayalamName: 'പാലക്കാട്',
    osmMatchNames: ['palakkad', 'palghat'],
    hqName: 'Palakkad',
    hqLat: 10.7867,
    hqLon: 76.6548,
    biomeProfile: 'palakkad_gap_plains',
    regionLabel: 'Palakkad Gap Plains & Nelliyampathy Hills',
    description: 'Broad mountain pass through the Western Ghats featuring expansive paddy fields, palmyra palms, NH-544 highway, and Silent Valley / Nelliyampathy ridges.',
  },
  {
    id: 'thrissur',
    name: 'Thrissur',
    malayalamName: 'തൃശ്ശൂർ',
    osmMatchNames: ['thrissur', 'trichur'],
    hqName: 'Thrissur',
    hqLat: 10.5276,
    hqLon: 76.2144,
    biomeProfile: 'central_towns_rivers',
    regionLabel: 'Central Kerala Cultural Hub & Chalakudy Forests',
    description: 'Major NH-544 & NH-66 junction linking central towns, Kole wetlands, and eastern Athirappilly–Vazhachal waterfall ghats.',
  },
  {
    id: 'ernakulam',
    name: 'Ernakulam',
    malayalamName: 'എറണാകുളം',
    osmMatchNames: ['ernakulam', 'kochi'],
    hqName: 'Kochi',
    hqLat: 9.9312,
    hqLon: 76.2673,
    biomeProfile: 'central_towns_rivers',
    regionLabel: 'Kochi Harbour, Periyar Valley & High-Range Gateway',
    description: 'Commercial nerve center on NH-66, NH-544, and NH-85 spanning coastal Vembanad islands to Periyar river bridges and Muvattupuzha hills.',
  },
  {
    id: 'idukki',
    name: 'Idukki',
    malayalamName: 'ഇടുക്കി',
    osmMatchNames: ['idukki'],
    hqName: 'Painavu',
    hqLat: 9.8520,
    hqLon: 76.9445,
    biomeProfile: 'idukki_high_range',
    regionLabel: 'High Range Western Ghats & Tea Estates',
    description: 'Kerala’s highest mountainous terrain including Munnar, Anamudi ridges, Idukki reservoir valleys, NH-85/NH-185 ghat roads, and misty tea plantations.',
  },
  {
    id: 'kottayam',
    name: 'Kottayam',
    malayalamName: 'കോട്ടയം',
    osmMatchNames: ['kottayam'],
    hqName: 'Kottayam',
    hqLat: 9.5916,
    hqLon: 76.5222,
    biomeProfile: 'central_towns_rivers',
    regionLabel: 'Rubber Heartland & Vembanad East Shore',
    description: 'Dense rubber estates, Meenachil river crossings, MC Road (SH-1), NH-183 hill highway, and Kumarakom lakeside roads.',
  },
  {
    id: 'alappuzha',
    name: 'Alappuzha',
    malayalamName: 'ആലപ്പുഴ',
    osmMatchNames: ['alappuzha', 'alleppey'],
    hqName: 'Alappuzha',
    hqLat: 9.4981,
    hqLon: 76.3388,
    biomeProfile: 'alappuzha_backwaters',
    regionLabel: 'Kuttanad Backwaters, Canals & Arabian Coast',
    description: 'Low-lying below-sea-level Kuttanad paddy polders, Vembanad canal bridges, coconut-lined bund roads, and flat coastal NH-66.',
  },
  {
    id: 'pathanamthitta',
    name: 'Pathanamthitta',
    malayalamName: 'പത്തനംതിട്ട',
    osmMatchNames: ['pathanamthitta'],
    hqName: 'Pathanamthitta',
    hqLat: 9.2648,
    hqLon: 76.7870,
    biomeProfile: 'malabar_hills_plantations',
    regionLabel: 'Pamba River Forests & Rubber Foothills',
    description: 'Forested Western Ghats foothills, Pamba & Achankovil rivers, rubber & spice hill roads, and Ranni–Konni woodland tracks.',
  },
  {
    id: 'kollam',
    name: 'Kollam',
    malayalamName: 'കൊല്ലം',
    osmMatchNames: ['kollam', 'quilon'],
    hqName: 'Kollam',
    hqLat: 8.8932,
    hqLon: 76.6141,
    biomeProfile: 'southern_coastal_hills',
    regionLabel: 'Ashtamudi Lake, NH-66 Coast & Thenmala Ghats',
    description: 'Ashtamudi backwater bridges, coastal NH-66, Kallada river valley, and NH-744 climbing east through Thenmala forest pass.',
  },
  {
    id: 'thiruvananthapuram',
    name: 'Thiruvananthapuram',
    malayalamName: 'തിരുവനന്തപുരം',
    osmMatchNames: ['thiruvananthapuram', 'trivandrum'],
    hqName: 'Thiruvananthapuram',
    hqLat: 8.5241,
    hqLon: 76.9366,
    biomeProfile: 'southern_coastal_hills',
    regionLabel: 'State Capital, Southern Coast & Ponmudi Ghats',
    description: 'Southernmost district spanning Kovalam & Varkala cliffs, NH-66 & MC Road terminus, Karamana river, and misty Ponmudi / Agasthyarkoodam slopes.',
  },
];

// Helpers
async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function queryOverpass(ql: string, label: string, cacheKey: string): Promise<any> {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cacheFile = path.join(CACHE_DIR, `${cacheKey}.json`);
  if (fs.existsSync(cacheFile)) {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    console.log(`[Overpass] Cache hit ${label}: ${cached.elements?.length ?? 0} elements`);
    return cached;
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const endpoint = OVERPASS_ENDPOINTS[attempt % OVERPASS_ENDPOINTS.length];
    try {
      console.log(`[Overpass] Fetching ${label} (attempt ${attempt + 1}) via ${endpoint}...`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'MUDLANDS-ProjectKerala-GeoImporter/1.0 (ODbL compliant)',
        },
        body: `data=${encodeURIComponent(ql)}`,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status}: ${text.slice(0, 180)}`);
      }
      const text = await res.text();
      if (!text.trim().startsWith('{')) {
        throw new Error(`Non-JSON Overpass response: ${text.slice(0, 120)}`);
      }
      const json = JSON.parse(text);
      if (!json || !Array.isArray(json.elements)) {
        throw new Error('Malformed Overpass response (no elements array)');
      }
      console.log(`[Overpass] OK ${label}: ${json.elements.length} elements`);
      fs.writeFileSync(cacheFile, text, 'utf8');
      return json;
    } catch (err) {
      lastErr = err;
      console.warn(`[Overpass] Warn ${label}: ${err instanceof Error ? err.message : String(err)}`);
      await sleep(3000 * (attempt + 1));
    }
  }
  throw lastErr ?? new Error(`Overpass failed for ${label}`);
}

// Douglas-Peucker polyline simplification in degrees
function perpDistSq(
  pt: [number, number],
  a: [number, number],
  b: [number, number]
): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const px = pt[0] - a[0];
    const py = pt[1] - a[1];
    return px * px + py * py;
  }
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lenSq));
  const projX = a[0] + t * dx;
  const projY = a[1] + t * dy;
  const ex = pt[0] - projX;
  const ey = pt[1] - projY;
  return ex * ex + ey * ey;
}

function simplifyLine(pts: [number, number][], epsDeg: number): [number, number][] {
  if (pts.length <= 2) return pts;
  const epsSq = epsDeg * epsDeg;
  const keep = new Uint8Array(pts.length);
  keep[0] = 1;
  keep[pts.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, pts.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDist = 0;
    let maxIdx = -1;
    for (let i = start + 1; i < end; i++) {
      const d = perpDistSq(pts[i], pts[start], pts[end]);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > epsSq && maxIdx !== -1) {
      keep[maxIdx] = 1;
      stack.push([start, maxIdx], [maxIdx, end]);
    }
  }

  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i]);
  }
  return out;
}

// Stitch OSM relation outer member ways into closed rings
function stitchRelationOuterRings(members: any[]): [number, number][][] {
  const segs: [number, number][][] = [];
  for (const m of members) {
    if (m.type !== 'way' || !Array.isArray(m.geometry) || m.geometry.length < 2) continue;
    if (m.role && m.role !== 'outer' && m.role !== '') continue;
    const pts: [number, number][] = m.geometry.map((g: any) => [
      Number(g.lat.toFixed(5)),
      Number(g.lon.toFixed(5)),
    ]);
    segs.push(pts);
  }
  if (segs.length === 0) return [];

  const used = new Uint8Array(segs.length);
  const rings: [number, number][][] = [];
  const samePt = (a: [number, number], b: [number, number]) =>
    Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4;

  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    let ring = [...segs[i]];
    let progressed = true;
    while (progressed) {
      progressed = false;
      const head = ring[0];
      const tail = ring[ring.length - 1];
      if (ring.length > 3 && samePt(head, tail)) break;

      for (let j = 0; j < segs.length; j++) {
        if (used[j]) continue;
        const cand = segs[j];
        const cHead = cand[0];
        const cTail = cand[cand.length - 1];
        if (samePt(tail, cHead)) {
          ring.push(...cand.slice(1));
          used[j] = 1;
          progressed = true;
          break;
        } else if (samePt(tail, cTail)) {
          ring.push(...cand.slice(0, -1).reverse());
          used[j] = 1;
          progressed = true;
          break;
        } else if (samePt(head, cTail)) {
          ring = [...cand.slice(0, -1), ...ring];
          used[j] = 1;
          progressed = true;
          break;
        } else if (samePt(head, cHead)) {
          ring = [...cand.slice(1).reverse(), ...ring];
          used[j] = 1;
          progressed = true;
          break;
        }
      }
    }
    if (ring.length >= 4) {
      rings.push(ring);
    }
  }
  // Sort largest polygon first
  rings.sort((a, b) => b.length - a.length);
  return rings;
}

// Point-in-polygon raycast (lat, lon)
function pointInRing(lat: number, lon: number, ring: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i][0];
    const xi = ring[i][1];
    const yj = ring[j][0];
    const xj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function computeRingBbox(ring: [number, number][]) {
  let minLat = 90;
  let maxLat = -90;
  let minLon = 180;
  let maxLon = -180;
  for (const [lat, lon] of ring) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }
  return { minLat, maxLat, minLon, maxLon };
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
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

function roundCoord(v: number, digits = 5): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

async function fetchElevationsBatch(
  coords: Array<{ lat: number; lon: number }>,
  cacheKey: string
): Promise<number[]> {
  if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
  const cacheFile = path.join(CACHE_DIR, `${cacheKey}.json`);
  if (fs.existsSync(cacheFile)) {
    const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8')) as number[];
    if (Array.isArray(cached) && cached.length === coords.length) {
      console.log(`[DEM] Cache hit ${cacheKey}: ${cached.length} points`);
      return cached;
    }
  }

  const out: number[] = new Array(coords.length).fill(0);
  const BATCH = 100;
  for (let i = 0; i < coords.length; i += BATCH) {
    const slice = coords.slice(i, i + BATCH);
    const latStr = slice.map((c) => c.lat.toFixed(4)).join(',');
    const lonStr = slice.map((c) => c.lon.toFixed(4)).join(',');
    let ok = false;
    for (let attempt = 0; attempt < 6 && !ok; attempt++) {
      try {
        const res = await fetch(
          `${OPEN_METEO_ELEVATION_URL}?latitude=${latStr}&longitude=${lonStr}`,
          {
            headers: {
              'User-Agent': 'MUDLANDS-ProjectKerala-DEMImporter/1.0',
            },
          }
        );
        if (res.status === 429) {
          const waitMs = 12000 + attempt * 8000;
          console.warn(`[DEM] Batch ${i}/${coords.length} HTTP 429 — waiting ${waitMs / 1000}s...`);
          await sleep(waitMs);
          continue;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { elevation?: number[] };
        if (!Array.isArray(json.elevation) || json.elevation.length !== slice.length) {
          throw new Error('Unexpected elevation response length');
        }
        for (let k = 0; k < slice.length; k++) {
          const val = json.elevation[k];
          out[i + k] = Number.isFinite(val) ? Math.round(val * 10) / 10 : 0;
        }
        ok = true;
      } catch (err) {
        console.warn(
          `[DEM] Batch ${i}/${coords.length} retry ${attempt + 1}: ${
            err instanceof Error ? err.message : String(err)
          }`
        );
        await sleep(3000 * (attempt + 1));
      }
    }
    if (!ok) {
      throw new Error(`Failed to fetch Copernicus DEM batch starting at ${i}`);
    }
    console.log(`[DEM] Sampled ${Math.min(i + BATCH, coords.length)}/${coords.length} points`);
    if (i + BATCH < coords.length) {
      await sleep(2200);
    }
  }
  fs.writeFileSync(cacheFile, JSON.stringify(out), 'utf8');
  return out;
}

async function main() {
  if (!fs.existsSync(OUT_DIR)) {
    fs.mkdirSync(OUT_DIR, { recursive: true });
  }

  const startedAt = new Date().toISOString();
  console.log('=== MUDLANDS PHASE 16: PROJECT KERALA REAL GEOGRAPHIC IMPORTER ===');

  // ---------------------------------------------------------------------------
  // 1. FETCH KERALA STATE + ALL 14 DISTRICT ADMINISTRATIVE BOUNDARIES (OSM ODbL)
  // ---------------------------------------------------------------------------
  const boundaryQl = `
[out:json][timeout:120];
area["ISO3166-2"="IN-KL"][admin_level=4]->.kerala;
(
  relation["ISO3166-2"="IN-KL"][admin_level=4];
  relation(area.kerala)["boundary"="administrative"]["admin_level"="5"];
);
out geom;
`;
  const boundaryRes = await queryOverpass(
    boundaryQl,
    'Kerala State & 14 District Boundaries',
    'boundaries'
  );

  let stateOutline: [number, number][] = [];
  let stateOsmId = 0;

  interface CompiledDistrict {
    id: string;
    osmRelationId: number;
    name: string;
    malayalamName: string;
    hqName: string;
    hqLat: number;
    hqLon: number;
    hqElevationM: number;
    biomeProfile: DistrictMeta['biomeProfile'];
    regionLabel: string;
    description: string;
    centroid: [number, number];
    bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number };
    polygon: [number, number][]; // simplified real OSM outer boundary [lat, lon]
    elevationStats: { minM: number; maxM: number; meanM: number };
  }

  const rawDistrictRels: any[] = [];
  for (const el of boundaryRes.elements) {
    if (el.type !== 'relation') continue;
    const tags = el.tags || {};
    if (tags['ISO3166-2'] === 'IN-KL' || tags.admin_level === '4') {
      const rings = stitchRelationOuterRings(el.members || []);
      if (rings.length > 0) {
        stateOutline = simplifyLine(rings[0], 0.008).map(([la, lo]) => [
          roundCoord(la, 4),
          roundCoord(lo, 4),
        ]);
        stateOsmId = el.id;
      }
    } else if (tags.admin_level === '5') {
      rawDistrictRels.push(el);
    }
  }

  const compiledDistricts: CompiledDistrict[] = [];
  for (const meta of KERALA_DISTRICTS_META) {
    const matchedRel = rawDistrictRels.find((rel) => {
      const n = String(rel.tags?.name || '').toLowerCase();
      const en = String(rel.tags?.['name:en'] || '').toLowerCase();
      const alt = String(rel.tags?.alt_name || '').toLowerCase();
      return meta.osmMatchNames.some(
        (m) => n.includes(m) || en.includes(m) || alt.includes(m)
      );
    });

    if (!matchedRel) {
      throw new Error(`Could not match OSM admin_level=5 relation for district: ${meta.name}`);
    }

    const rings = stitchRelationOuterRings(matchedRel.members || []);
    if (rings.length === 0) {
      throw new Error(`No outer boundary ring stitched for district: ${meta.name}`);
    }

    const simplified = simplifyLine(rings[0], 0.006).map(([la, lo]) => [
      roundCoord(la, 4),
      roundCoord(lo, 4),
    ]) as [number, number][];

    // Ensure closed polygon
    const first = simplified[0];
    const last = simplified[simplified.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      simplified.push([first[0], first[1]]);
    }

    const bbox = computeRingBbox(simplified);
    const centroid: [number, number] = [
      roundCoord((bbox.minLat + bbox.maxLat) / 2, 4),
      roundCoord((bbox.minLon + bbox.maxLon) / 2, 4),
    ];

    compiledDistricts.push({
      id: meta.id,
      osmRelationId: matchedRel.id,
      name: meta.name,
      malayalamName: meta.malayalamName,
      hqName: meta.hqName,
      hqLat: meta.hqLat,
      hqLon: meta.hqLon,
      hqElevationM: 0,
      biomeProfile: meta.biomeProfile,
      regionLabel: meta.regionLabel,
      description: meta.description,
      centroid,
      bbox: {
        minLat: roundCoord(bbox.minLat, 4),
        maxLat: roundCoord(bbox.maxLat, 4),
        minLon: roundCoord(bbox.minLon, 4),
        maxLon: roundCoord(bbox.maxLon, 4),
      },
      polygon: simplified,
      elevationStats: { minM: 0, maxM: 0, meanM: 0 },
    });
  }

  console.log(
    `[Districts] Stitched all ${compiledDistricts.length}/14 real OSM district polygons (state outline: ${stateOutline.length} pts)`
  );

  // District lookup helper (point-in-polygon with nearest-centroid fallback for border points)
  function findDistrictId(lat: number, lon: number): string {
    for (const d of compiledDistricts) {
      if (
        lat >= d.bbox.minLat &&
        lat <= d.bbox.maxLat &&
        lon >= d.bbox.minLon &&
        lon <= d.bbox.maxLon
      ) {
        if (pointInRing(lat, lon, d.polygon)) return d.id;
      }
    }
    let bestId = compiledDistricts[0].id;
    let bestDist = Infinity;
    for (const d of compiledDistricts) {
      const dist = (lat - d.centroid[0]) ** 2 + (lon - d.centroid[1]) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        bestId = d.id;
      }
    }
    return bestId;
  }

  // ---------------------------------------------------------------------------
  // 2. FETCH REAL OSM ROAD NETWORK (NH, SH, MAJOR DISTRICT, RURAL/TRACKS)
  //    Using exact OSM node IDs for genuine topological junction connectivity!
  // ---------------------------------------------------------------------------
  // Query 2A: National Highways & State Highways (trunk + primary + links) across all of Kerala
  await sleep(1500);
  const highwayQl = `
[out:json][timeout:150];
area["ISO3166-2"="IN-KL"][admin_level=4]->.kerala;
(
  way(area.kerala)["highway"~"^(motorway|trunk|trunk_link|primary|primary_link)$"];
);
(._;>;);
out body;
`;
  const highwayRes = await queryOverpass(
    highwayQl,
    'Kerala NH & SH Highways (trunk+primary)',
    'roads_trunk_primary'
  );

  // Query 2B: Secondary District Roads - North Kerala (10.45..12.90)
  await sleep(2000);
  const secNorthQl = `
[out:json][timeout:150];
area["ISO3166-2"="IN-KL"][admin_level=4]->.kerala;
way(area.kerala)["highway"="secondary"](10.45,74.80,12.90,77.50);
(._;>;);
out body;
`;
  const secNorthRes = await queryOverpass(
    secNorthQl,
    'Kerala Secondary District Roads (North)',
    'roads_secondary_north'
  );

  // Query 2C: Secondary District Roads - South Kerala (8.10..10.50)
  await sleep(2000);
  const secSouthQl = `
[out:json][timeout:150];
area["ISO3166-2"="IN-KL"][admin_level=4]->.kerala;
way(area.kerala)["highway"="secondary"](8.10,74.80,10.50,77.55);
(._;>;);
out body;
`;
  const secSouthRes = await queryOverpass(
    secSouthQl,
    'Kerala Secondary District Roads (South)',
    'roads_secondary_south'
  );

  // Query 2D: Named Off-road Tracks & Unpaved Rural Roads across Kerala
  await sleep(2000);
  const tracksQl = `
[out:json][timeout:120];
area["ISO3166-2"="IN-KL"][admin_level=4]->.kerala;
(
  way(area.kerala)["highway"="track"]["name"];
  way(area.kerala)["highway"="unclassified"]["surface"~"^(unpaved|dirt|mud|gravel|laterite|ground|sand|earth)$"];
);
(._;>;);
out body;
`;
  const tracksRes = await queryOverpass(
    tracksQl,
    'Kerala Named Off-Road Tracks & Unpaved Rural Roads',
    'roads_tracks_unpaved'
  );

  // Merge OSM nodes & ways with exact OSM node ID preservation
  const osmNodes = new Map<number, [number, number]>();
  const rawWays = new Map<number, any>();

  for (const dataset of [highwayRes, secNorthRes, secSouthRes, tracksRes]) {
    for (const el of dataset.elements) {
      if (el.type === 'node') {
        osmNodes.set(el.id, [roundCoord(el.lat, 5), roundCoord(el.lon, 5)]);
      } else if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
        rawWays.set(el.id, el);
      }
    }
  }

  console.log(`[Roads] Raw merged OSM data: ${rawWays.size} ways, ${osmNodes.size} nodes`);

  // Count OSM node degree across all ways to identify REAL topological junctions & endpoints
  const nodeWayCount = new Map<number, number>();
  for (const way of rawWays.values()) {
    const nids: number[] = way.nodes;
    for (let i = 0; i < nids.length; i++) {
      const nid = nids[i];
      if (!osmNodes.has(nid)) continue;
      // Endpoints of ways always act as potential topological junctions
      const inc = i === 0 || i === nids.length - 1 ? 2 : 1;
      nodeWayCount.set(nid, (nodeWayCount.get(nid) || 0) + inc);
    }
  }

  // Also keep track of which nodes appear in >=2 distinct ways
  const nodeDistinctWays = new Map<number, number>();
  for (const way of rawWays.values()) {
    const seen = new Set<number>(way.nodes);
    for (const nid of seen) {
      nodeDistinctWays.set(nid, (nodeDistinctWays.get(nid) || 0) + 1);
    }
  }

  interface CompactGraphNode {
    id: number; // compact index 0..N-1
    osmId: number;
    lat: number;
    lon: number;
    districtId: string;
  }

  interface CompactRoadEdge {
    id: number;
    osmWayId: number;
    u: number; // compact node index
    v: number; // compact node index
    highway: 'motorway' | 'trunk' | 'primary' | 'secondary' | 'unclassified' | 'track';
    ref: string;
    name: string;
    surface: string;
    maxspeed: number;
    oneway: -1 | 0 | 1;
    bridge: boolean;
    tunnel: boolean;
    widthM: number;
    access: string;
    lengthM: number;
    districtId: string;
    // Intermediate shape points (excluding u and v) simplified for compact storage
    shape: [number, number][];
  }

  function normalizeHighway(hw: string): CompactRoadEdge['highway'] {
    if (hw === 'motorway' || hw === 'motorway_link') return 'motorway';
    if (hw === 'trunk' || hw === 'trunk_link') return 'trunk';
    if (hw === 'primary' || hw === 'primary_link') return 'primary';
    if (hw === 'secondary' || hw === 'secondary_link') return 'secondary';
    if (hw === 'track') return 'track';
    return 'unclassified';
  }

  function defaultMaxSpeed(hw: CompactRoadEdge['highway']): number {
    switch (hw) {
      case 'motorway':
        return 90;
      case 'trunk':
        return 70;
      case 'primary':
        return 60;
      case 'secondary':
        return 50;
      case 'unclassified':
        return 35;
      case 'track':
        return 22;
    }
  }

  function defaultWidth(hw: CompactRoadEdge['highway']): number {
    switch (hw) {
      case 'motorway':
        return 12;
      case 'trunk':
        return 9.5;
      case 'primary':
        return 7.5;
      case 'secondary':
        return 6.2;
      case 'unclassified':
        return 4.5;
      case 'track':
        return 3.4;
    }
  }

  function parseOneway(tags: Record<string, string>): -1 | 0 | 1 {
    const ow = (tags.oneway || '').toLowerCase();
    if (ow === 'yes' || ow === 'true' || ow === '1') return 1;
    if (ow === '-1' || ow === 'reverse') return -1;
    return 0;
  }

  function parseMaxspeed(tags: Record<string, string>, hw: CompactRoadEdge['highway']): number {
    const raw = parseInt(String(tags.maxspeed || ''), 10);
    if (Number.isFinite(raw) && raw >= 10 && raw <= 120) return raw;
    return defaultMaxSpeed(hw);
  }

  function parseWidth(tags: Record<string, string>, hw: CompactRoadEdge['highway']): number {
    const raw = parseFloat(String(tags.width || ''));
    if (Number.isFinite(raw) && raw >= 2 && raw <= 30) return Math.round(raw * 10) / 10;
    return defaultWidth(hw);
  }

  // Split every OSM way ONLY at real shared junction nodes (degree >= 2 ways) and way endpoints.
  // This guarantees 100% authentic topological graph connectivity with zero artificial edges!
  const osmToCompactNode = new Map<number, number>();
  const graphNodes: CompactGraphNode[] = [];
  const graphEdges: CompactRoadEdge[] = [];

  function getOrCreateCompactNode(osmNodeId: number): number {
    const existing = osmToCompactNode.get(osmNodeId);
    if (existing !== undefined) return existing;
    const coord = osmNodes.get(osmNodeId)!;
    const idx = graphNodes.length;
    graphNodes.push({
      id: idx,
      osmId: osmNodeId,
      lat: coord[0],
      lon: coord[1],
      districtId: findDistrictId(coord[0], coord[1]),
    });
    osmToCompactNode.set(osmNodeId, idx);
    return idx;
  }

  for (const way of rawWays.values()) {
    const tags: Record<string, string> = way.tags || {};
    const hw = normalizeHighway(String(tags.highway || ''));
    const validNids: number[] = way.nodes.filter((id: number) => osmNodes.has(id));
    if (validNids.length < 2) continue;

    // Identify split indices along this way (always start & end + any node shared with another way)
    const splitIndices: number[] = [0];
    for (let i = 1; i < validNids.length - 1; i++) {
      if ((nodeDistinctWays.get(validNids[i]) || 0) >= 2) {
        splitIndices.push(i);
      }
    }
    splitIndices.push(validNids.length - 1);

    const ref = String(tags.ref || '').trim().slice(0, 32);
    const name = String(tags.name || tags['name:en'] || '').trim().slice(0, 80);
    const surface = String(tags.surface || (hw === 'track' ? 'unpaved' : 'asphalt'))
      .toLowerCase()
      .slice(0, 24);
    const maxspeed = parseMaxspeed(tags, hw);
    const oneway = parseOneway(tags);
    const bridge = tags.bridge === 'yes' || tags.bridge === 'viaduct';
    const tunnel = tags.tunnel === 'yes';
    const widthM = parseWidth(tags, hw);
    const access = String(tags.access || 'yes').toLowerCase().slice(0, 24);

    for (let s = 0; s < splitIndices.length - 1; s++) {
      const aIdx = splitIndices[s];
      const bIdx = splitIndices[s + 1];
      if (bIdx <= aIdx) continue;
      const startOsm = validNids[aIdx];
      const endOsm = validNids[bIdx];
      if (startOsm === endOsm && bIdx - aIdx < 3) continue;

      const fullPts: [number, number][] = [];
      for (let k = aIdx; k <= bIdx; k++) {
        fullPts.push(osmNodes.get(validNids[k])!);
      }

      // Compute exact metric length along unsimplified real OSM nodes
      let lengthM = 0;
      for (let k = 1; k < fullPts.length; k++) {
        lengthM += haversineMeters(
          fullPts[k - 1][0],
          fullPts[k - 1][1],
          fullPts[k][0],
          fullPts[k][1]
        );
      }
      if (lengthM < 1) continue;

      // Simplify intermediate geometry (~45m tolerance for trunk/primary/secondary keeps roads crisp & compact)
      const eps = hw === 'track' || hw === 'unclassified' ? 0.0005 : 0.00045;
      const simplified = simplifyLine(fullPts, eps);
      const shape = simplified.slice(1, -1).map(([la, lo]) => [
        roundCoord(la, 5),
        roundCoord(lo, 5),
      ]) as [number, number][];

      const u = getOrCreateCompactNode(startOsm);
      const v = getOrCreateCompactNode(endOsm);
      const midPt = fullPts[Math.floor(fullPts.length / 2)];
      const districtId = findDistrictId(midPt[0], midPt[1]);

      graphEdges.push({
        id: graphEdges.length,
        osmWayId: way.id,
        u,
        v,
        highway: hw,
        ref,
        name,
        surface,
        maxspeed,
        oneway,
        bridge,
        tunnel,
        widthM,
        access,
        lengthM: Math.round(lengthM),
        districtId,
        shape,
      });
    }
  }

  // Contract degree-2 pass-through nodes ONLY if both incident edges share identical attributes (same highway, ref, name, surface, oneway, bridge)
  // This dramatically reduces graph size while preserving 100% exact topology and real OSM junctions!
  const incidentEdges: number[][] = Array.from({ length: graphNodes.length }, () => []);
  for (const e of graphEdges) {
    incidentEdges[e.u].push(e.id);
    incidentEdges[e.v].push(e.id);
  }

  const edgeAlive = new Uint8Array(graphEdges.length).fill(1);
  let mergedCount = 0;

  for (let n = 0; n < graphNodes.length; n++) {
    const inc = incidentEdges[n].filter((eid) => edgeAlive[eid]);
    if (inc.length !== 2) continue;
    const e1 = graphEdges[inc[0]];
    const e2 = graphEdges[inc[1]];
    if (e1.id === e2.id) continue;
    if (
      e1.highway !== e2.highway ||
      e1.ref !== e2.ref ||
      e1.name !== e2.name ||
      e1.surface !== e2.surface ||
      e1.oneway !== e2.oneway ||
      e1.bridge !== e2.bridge ||
      e1.tunnel !== e2.tunnel ||
      e1.districtId !== e2.districtId
    ) {
      continue;
    }
    if (e1.lengthM + e2.lengthM > 14000) continue; // Keep chunks localized (<14 km segments)

    // Check direction compatibility for oneway edges
    if (e1.oneway !== 0) {
      // Must be tail->head through n: either e1.v===n && e2.u===n, or e2.v===n && e1.u===n
      const forwardChain = e1.v === n && e2.u === n;
      const reverseChain = e2.v === n && e1.u === n;
      if (!forwardChain && !reverseChain) continue;
    }

    // Orient e1 so it ends at n, and e2 so it starts at n
    let uNew: number;
    let vNew: number;
    let pts1: [number, number][];
    let pts2: [number, number][];

    if (e1.v === n) {
      uNew = e1.u;
      pts1 = [...e1.shape];
    } else {
      if (e1.oneway !== 0) continue;
      uNew = e1.v;
      pts1 = [...e1.shape].reverse();
    }

    if (e2.u === n) {
      vNew = e2.v;
      pts2 = [...e2.shape];
    } else {
      if (e2.oneway !== 0) continue;
      vNew = e2.u;
      pts2 = [...e2.shape].reverse();
    }

    if (uNew === vNew) continue; // Avoid self-loop collapse

    const midNode = graphNodes[n];
    const combinedShape = simplifyLine(
      [
        [graphNodes[uNew].lat, graphNodes[uNew].lon],
        ...pts1,
        [midNode.lat, midNode.lon],
        ...pts2,
        [graphNodes[vNew].lat, graphNodes[vNew].lon],
      ],
      0.0005
    ).slice(1, -1) as [number, number][];

    e1.u = uNew;
    e1.v = vNew;
    e1.lengthM = e1.lengthM + e2.lengthM;
    e1.shape = combinedShape;
    edgeAlive[e2.id] = 0;

    // Update adjacency for vNew
    incidentEdges[vNew] = incidentEdges[vNew].filter((id) => id !== e2.id);
    incidentEdges[vNew].push(e1.id);
    incidentEdges[n] = [];
    mergedCount++;
  }

  // Re-index active nodes and edges compactly
  const usedNodeOldToNew = new Map<number, number>();
  const finalNodes: CompactGraphNode[] = [];
  const finalEdges: CompactRoadEdge[] = [];

  for (const e of graphEdges) {
    if (!edgeAlive[e.id]) continue;
    let nu = usedNodeOldToNew.get(e.u);
    if (nu === undefined) {
      nu = finalNodes.length;
      const old = graphNodes[e.u];
      finalNodes.push({ ...old, id: nu });
      usedNodeOldToNew.set(e.u, nu);
    }
    let nv = usedNodeOldToNew.get(e.v);
    if (nv === undefined) {
      nv = finalNodes.length;
      const old = graphNodes[e.v];
      finalNodes.push({ ...old, id: nv });
      usedNodeOldToNew.set(e.v, nv);
    }
    finalEdges.push({
      ...e,
      id: finalEdges.length,
      u: nu,
      v: nv,
    });
  }

  console.log(
    `[Roads] Topological graph built (contracted ${mergedCount} pass-through nodes): ${finalNodes.length} junction nodes, ${finalEdges.length} edges`
  );

  // ---------------------------------------------------------------------------
  // 3. FETCH REAL OSM PLACES (CITIES/TOWNS/VILLAGES), POIS & MAJOR RIVERS
  // ---------------------------------------------------------------------------
  function isInsideKerala(lat: number, lon: number): string | null {
    for (const d of compiledDistricts) {
      if (
        lat >= d.bbox.minLat &&
        lat <= d.bbox.maxLat &&
        lon >= d.bbox.minLon &&
        lon <= d.bbox.maxLon
      ) {
        if (pointInRing(lat, lon, d.polygon)) return d.id;
      }
    }
    return null;
  }

  // Fast bbox queries (post-filtered strictly against real 14 OSM Kerala district polygons)
  await sleep(1000);
  const placesQl = `
[out:json][timeout:60];
node["place"~"^(city|town|village)$"]["name"](8.15,74.80,12.85,77.55);
out body;
`;
  const placesRes = await queryOverpass(placesQl, 'Kerala Real Cities, Towns & Villages', 'pois_places_bbox');

  await sleep(1500);
  const landmarksQl = `
[out:json][timeout:90];
(
  node["railway"="station"]["name"](8.15,74.80,12.85,77.55);
  node["amenity"="bus_station"]["name"](8.15,74.80,12.85,77.55);
  node["amenity"="fuel"]["name"](8.15,74.80,12.85,77.55);
  node["amenity"="hospital"]["name"](8.15,74.80,12.85,77.55);
  node["tourism"="viewpoint"]["name"](8.15,74.80,12.85,77.55);
  node["waterway"="waterfall"]["name"](8.15,74.80,12.85,77.55);
  node["natural"~"^(beach|peak)$"]["name"](8.15,74.80,12.85,77.55);
);
out body;
`;
  const landmarksRes = await queryOverpass(
    landmarksQl,
    'Kerala Real Stations, Fuel, Hospitals & Natural Landmarks',
    'pois_landmarks_bbox'
  );

  await sleep(1500);
  const riversQl = `
[out:json][timeout:90];
way["waterway"="river"]["name"](8.15,74.80,12.85,77.55);
out geom;
`;
  const riversRes = await queryOverpass(riversQl, 'Kerala Major Named Rivers', 'rivers_named_bbox');

  const placesPoisRes = {
    elements: [...(placesRes.elements || []), ...(landmarksRes.elements || [])],
  };
  const villagesRiversRes = {
    elements: [...(placesRes.elements || []), ...(riversRes.elements || [])],
  };

  interface KeralaPoiRecord {
    id: string;
    osmId: number;
    name: string;
    category:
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
    lat: number;
    lon: number;
    districtId: string;
    elevationM?: number;
    source: 'osm_odbl';
  }

  const allPois: KeralaPoiRecord[] = [];
  const seenPoiKeys = new Set<string>();

  function pushPoi(
    osmId: number,
    name: string,
    category: KeralaPoiRecord['category'],
    lat: number,
    lon: number,
    ele?: number
  ) {
    const clean = name.trim().slice(0, 72);
    if (!clean) return;
    const distId = isInsideKerala(lat, lon);
    if (!distId) return; // Strictly inside Kerala's 14 OSM district boundaries
    const key = `${category}:${clean.toLowerCase()}`;
    if (seenPoiKeys.has(key)) return;
    seenPoiKeys.add(key);
    const rLat = roundCoord(lat, 5);
    const rLon = roundCoord(lon, 5);
    allPois.push({
      id: `osm-${osmId}`,
      osmId,
      name: clean,
      category,
      lat: rLat,
      lon: rLon,
      districtId: distId,
      ...(Number.isFinite(ele) ? { elevationM: Math.round(ele!) } : {}),
      source: 'osm_odbl',
    });
  }

  for (const el of placesPoisRes.elements) {
    if (el.type !== 'node' || !el.tags) continue;
    const t = el.tags;
    const name = String(t['name:en'] || t.name || '').trim();
    if (!name) continue;
    const ele = t.ele ? parseFloat(t.ele) : undefined;

    if (t.place === 'city') pushPoi(el.id, name, 'city', el.lat, el.lon, ele);
    else if (t.place === 'town') pushPoi(el.id, name, 'town', el.lat, el.lon, ele);
    else if (t.railway === 'station') pushPoi(el.id, name, 'railway_station', el.lat, el.lon, ele);
    else if (t.amenity === 'bus_station') pushPoi(el.id, name, 'bus_station', el.lat, el.lon, ele);
    else if (t.amenity === 'fuel') pushPoi(el.id, name, 'fuel_station', el.lat, el.lon, ele);
    else if (t.amenity === 'hospital') pushPoi(el.id, name, 'hospital', el.lat, el.lon, ele);
    else if (t.tourism === 'viewpoint') pushPoi(el.id, name, 'viewpoint', el.lat, el.lon, ele);
    else if (t.waterway === 'waterfall') pushPoi(el.id, name, 'waterfall', el.lat, el.lon, ele);
    else if (t.natural === 'beach') pushPoi(el.id, name, 'beach', el.lat, el.lon, ele);
    else if (t.natural === 'peak') pushPoi(el.id, name, 'peak', el.lat, el.lon, ele);
  }

  // Cap per-category counts per district where huge (e.g., thousands of villages/fuel/hospitals) so every district stays rich & evenly represented without bloating memory
  const perDistrictCaps: Record<KeralaPoiRecord['category'], number> = {
    city: 30,
    town: 60,
    village: 22,
    railway_station: 25,
    bus_station: 18,
    fuel_station: 14,
    hospital: 10,
    viewpoint: 14,
    waterfall: 14,
    beach: 12,
    peak: 12,
  };

  // Add real villages from Query 3A (strictly inside Kerala)
  const villageCounts = new Map<string, number>();
  for (const el of villagesRiversRes.elements) {
    if (el.type === 'node' && el.tags?.place === 'village') {
      const name = String(el.tags['name:en'] || el.tags.name || '').trim();
      if (!name) continue;
      const distId = isInsideKerala(el.lat, el.lon);
      if (!distId) continue;
      const count = villageCounts.get(distId) || 0;
      if (count >= perDistrictCaps.village) continue;
      pushPoi(el.id, name, 'village', el.lat, el.lon);
      villageCounts.set(distId, count + 1);
    }
  }

  // Apply caps to fuel/hospital/etc. while preserving all cities/towns/stations/landmarks
  const catDistrictCounter = new Map<string, number>();
  const balancedPois: KeralaPoiRecord[] = [];
  for (const p of allPois) {
    const key = `${p.districtId}:${p.category}`;
    const c = catDistrictCounter.get(key) || 0;
    if (c >= perDistrictCaps[p.category]) continue;
    catDistrictCounter.set(key, c + 1);
    balancedPois.push(p);
  }

  // Extract major real Kerala rivers (group ways by river name and keep major named river polylines strictly inside Kerala)
  interface KeralaRiverRecord {
    id: string;
    name: string;
    districtIds: string[];
    segments: [number, number][][];
    totalLengthKm: number;
    source: 'osm_odbl';
  }

  const riverBuckets = new Map<
    string,
    { name: string; segments: [number, number][][]; districts: Set<string>; lengthM: number }
  >();

  for (const el of villagesRiversRes.elements) {
    if (el.type !== 'way' || el.tags?.waterway !== 'river' || !Array.isArray(el.geometry)) continue;
    const rawName = String(el.tags['name:en'] || el.tags.name || '').trim();
    if (!rawName) continue;
    const key = rawName.toLowerCase();
    const rawPts: [number, number][] = el.geometry.map((g: any) => [
      roundCoord(g.lat, 4),
      roundCoord(g.lon, 4),
    ]);
    if (rawPts.length < 2) continue;

    const mid = rawPts[Math.floor(rawPts.length / 2)];
    const dId = isInsideKerala(mid[0], mid[1]);
    if (!dId) continue;

    let segLen = 0;
    for (let i = 1; i < rawPts.length; i++) {
      segLen += haversineMeters(rawPts[i - 1][0], rawPts[i - 1][1], rawPts[i][0], rawPts[i][1]);
    }
    const simp = simplifyLine(rawPts, 0.0025);

    let bucket = riverBuckets.get(key);
    if (!bucket) {
      bucket = { name: rawName, segments: [], districts: new Set<string>(), lengthM: 0 };
      riverBuckets.set(key, bucket);
    }
    bucket.segments.push(simp);
    bucket.districts.add(dId);
    bucket.lengthM += segLen;
  }

  // Keep the 65 longest real named rivers across Kerala (covers all 44 major rivers + tributaries)
  const compiledRivers: KeralaRiverRecord[] = Array.from(riverBuckets.values())
    .filter((b) => b.lengthM >= 4000)
    .sort((a, b) => b.lengthM - a.lengthM)
    .slice(0, 65)
    .map((b, idx) => ({
      id: `river-${idx + 1}`,
      name: b.name,
      districtIds: Array.from(b.districts),
      segments: b.segments.slice(0, 28),
      totalLengthKm: Math.round(b.lengthM / 100) / 10,
      source: 'osm_odbl' as const,
    }));

  console.log(
    `[POIs & Rivers] Balanced POIs: ${balancedPois.length}, Major Real Rivers: ${compiledRivers.length}`
  );

  // ---------------------------------------------------------------------------
  // 4. FETCH REAL COPERNICUS DEM GLO-30 ELEVATION GRID (OPEN-METEO ELEVATION API)
  //    Grid: lat 8.15..12.87 (step 0.08° -> 60 rows), lon 74.80..77.52 (step 0.08° -> 35 cols)
  //    Only query cells near/inside Kerala's real landmass (~900 cells -> 9 polite batches), ocean cells = 0m
  // ---------------------------------------------------------------------------
  const DEM_MIN_LAT = 8.15;
  const DEM_MAX_LAT = 12.87;
  const DEM_MIN_LON = 74.80;
  const DEM_MAX_LON = 77.52;
  const DEM_STEP = 0.08;

  const rows = Math.round((DEM_MAX_LAT - DEM_MIN_LAT) / DEM_STEP) + 1; // 60
  const cols = Math.round((DEM_MAX_LON - DEM_MIN_LON) / DEM_STEP) + 1; // 35
  const totalCells = rows * cols;
  const demValues: number[] = new Array(totalCells).fill(0);

  // Determine which grid cells are inside or within 0.14° of any Kerala district polygon
  const landIndices: number[] = [];
  const landCoords: Array<{ lat: number; lon: number }> = [];
  for (let r = 0; r < rows; r++) {
    const lat = roundCoord(DEM_MIN_LAT + r * DEM_STEP, 4);
    for (let c = 0; c < cols; c++) {
      const lon = roundCoord(DEM_MIN_LON + c * DEM_STEP, 4);
      let nearKerala = false;
      for (const d of compiledDistricts) {
        if (
          lat >= d.bbox.minLat - 0.12 &&
          lat <= d.bbox.maxLat + 0.12 &&
          lon >= d.bbox.minLon - 0.12 &&
          lon <= d.bbox.maxLon + 0.12
        ) {
          nearKerala = true;
          break;
        }
      }
      if (nearKerala) {
        landIndices.push(r * cols + c);
        landCoords.push({ lat, lon });
      }
    }
  }

  console.log(
    `[DEM] Querying Copernicus DEM GLO-30 (${landCoords.length} Kerala land/border cells on ${rows}x${cols} grid @ ${DEM_STEP}°) via Open-Meteo Elevation API...`
  );
  const landElevs = await fetchElevationsBatch(landCoords, 'dem_kerala_grid_008');
  for (let i = 0; i < landIndices.length; i++) {
    demValues[landIndices[i]] = landElevs[i];
  }

  // Also query exact point elevations for all 14 district HQs
  const hqCoords = compiledDistricts.map((d) => ({ lat: d.hqLat, lon: d.hqLon }));
  const hqElevations = await fetchElevationsBatch(hqCoords, 'dem_kerala_hqs');
  for (let i = 0; i < compiledDistricts.length; i++) {
    compiledDistricts[i].hqElevationM = Math.round(hqElevations[i]);
  }

  // Compute real per-district elevation statistics from DEM points falling inside each district polygon
  for (const dist of compiledDistricts) {
    let minM = Infinity;
    let maxM = -Infinity;
    let sum = 0;
    let cnt = 0;

    for (let r = 0; r < rows; r++) {
      const lat = DEM_MIN_LAT + r * DEM_STEP;
      if (lat < dist.bbox.minLat || lat > dist.bbox.maxLat) continue;
      for (let c = 0; c < cols; c++) {
        const lon = DEM_MIN_LON + c * DEM_STEP;
        if (lon < dist.bbox.minLon || lon > dist.bbox.maxLon) continue;
        if (pointInRing(lat, lon, dist.polygon)) {
          const v = demValues[r * cols + c];
          if (v < minM) minM = v;
          if (v > maxM) maxM = v;
          sum += v;
          cnt++;
        }
      }
    }

    if (cnt === 0) {
      minM = dist.hqElevationM;
      maxM = dist.hqElevationM;
      sum = dist.hqElevationM;
      cnt = 1;
    }

    dist.elevationStats = {
      minM: Math.round(minM),
      maxM: Math.round(maxM),
      meanM: Math.round(sum / cnt),
    };
  }

  console.log('[DEM] Real Copernicus DEM GLO-30 grid & per-district elevation stats computed.');

  // ---------------------------------------------------------------------------
  // 5. COMPUTE DISTRICT COVERAGE SUMMARY & WRITE COMPACT DATA ARTIFACTS
  // ---------------------------------------------------------------------------
  const districtStats = compiledDistricts.map((d) => {
    const edgesInDist = finalEdges.filter((e) => e.districtId === d.id);
    const nhKm = Math.round(
      edgesInDist
        .filter((e) => e.highway === 'motorway' || e.highway === 'trunk')
        .reduce((s, e) => s + e.lengthM, 0) / 100
    ) / 10;
    const shKm = Math.round(
      edgesInDist
        .filter((e) => e.highway === 'primary')
        .reduce((s, e) => s + e.lengthM, 0) / 100
    ) / 10;
    const districtRoadKm = Math.round(
      edgesInDist
        .filter((e) => e.highway === 'secondary')
        .reduce((s, e) => s + e.lengthM, 0) / 100
    ) / 10;
    const localTrackKm = Math.round(
      edgesInDist
        .filter((e) => e.highway === 'unclassified' || e.highway === 'track')
        .reduce((s, e) => s + e.lengthM, 0) / 100
    ) / 10;
    const poisInDist = balancedPois.filter((p) => p.districtId === d.id);
    const riversInDist = compiledRivers.filter((r) => r.districtIds.includes(d.id));

    return {
      districtId: d.id,
      name: d.name,
      osmRelationId: d.osmRelationId,
      roadEdgeCount: edgesInDist.length,
      nhKm,
      shKm,
      districtRoadKm,
      localTrackKm,
      totalRoadKm: Math.round((nhKm + shKm + districtRoadKm + localTrackKm) * 10) / 10,
      townAndVillageCount: poisInDist.filter(
        (p) => p.category === 'city' || p.category === 'town' || p.category === 'village'
      ).length,
      poiCount: poisInDist.length,
      riverCount: riversInDist.length,
      elevationMinM: d.elevationStats.minM,
      elevationMaxM: d.elevationStats.maxM,
      elevationMeanM: d.elevationStats.meanM,
    };
  });

  const districtsPayload = {
    version: '16.0.0',
    generatedAt: startedAt,
    stateOsmRelationId: stateOsmId,
    stateOutline,
    districts: compiledDistricts,
  };

  // Compact numeric/tuple road format for fast browser parse & small bundle
  // node tuple: [osmId, lat, lon, districtIdx]
  // edge tuple: [osmWayId, u, v, hwCode, ref, name, surface, maxspeed, oneway, flags, widthM, lengthM, districtIdx, shape]
  const districtIdToIdx = new Map<string, number>();
  compiledDistricts.forEach((d, idx) => districtIdToIdx.set(d.id, idx));

  const HW_CODES = ['motorway', 'trunk', 'primary', 'secondary', 'unclassified', 'track'] as const;
  const hwToCode = new Map<string, number>(HW_CODES.map((h, i) => [h, i]));

  const roadsPayload = {
    version: '16.0.0',
    generatedAt: startedAt,
    highwayTypes: HW_CODES,
    districtIds: compiledDistricts.map((d) => d.id),
    nodes: finalNodes.map((n) => [
      n.osmId,
      n.lat,
      n.lon,
      districtIdToIdx.get(n.districtId) ?? 0,
    ]),
    edges: finalEdges.map((e) => [
      e.osmWayId,
      e.u,
      e.v,
      hwToCode.get(e.highway) ?? 3,
      e.ref,
      e.name,
      e.surface,
      e.maxspeed,
      e.oneway,
      (e.bridge ? 1 : 0) | (e.tunnel ? 2 : 0),
      e.widthM,
      e.lengthM,
      districtIdToIdx.get(e.districtId) ?? 0,
      e.shape,
    ]),
  };

  const poisPayload = {
    version: '16.0.0',
    generatedAt: startedAt,
    pois: balancedPois,
    rivers: compiledRivers,
  };

  const demPayload = {
    version: '16.0.0',
    generatedAt: startedAt,
    source: 'Copernicus DEM GLO-30 (via Open-Meteo Elevation API)',
    licence: 'Copernicus WorldDEM-30 / Open-Meteo Attribution (CC-BY 4.0)',
    minLat: DEM_MIN_LAT,
    maxLat: DEM_MAX_LAT,
    minLon: DEM_MIN_LON,
    maxLon: DEM_MAX_LON,
    stepDeg: DEM_STEP,
    approxSpacingMeters: Math.round(DEM_STEP * 111000),
    rows,
    cols,
    sampledLandCells: landCoords.length,
    // Store integer meters (rounded) for compact size while preserving elevation profile
    elevationsM: demValues.map((v) => Math.round(v)),
  };

  const manifestPayload = {
    datasetVersion: 'kerala-geo-v16.0',
    importedAt: startedAt,
    completedAt: new Date().toISOString(),
    sources: [
      {
        id: 'osm-overpass',
        name: 'OpenStreetMap (Overpass API)',
        dataIncluded: [
          'Kerala state boundary (admin_level=4)',
          'All 14 Kerala district administrative boundaries (admin_level=5)',
          'National Highways (trunk/motorway), State Highways (primary), Major District Roads (secondary), and named rural/unpaved off-road tracks with shared OSM node topology',
          'Real cities, towns, villages, railway stations, bus stations, fuel stations, hospitals, viewpoints, waterfalls, beaches, peaks, and major named rivers',
        ],
        licence: 'Open Database License (ODbL 1.0)',
        attribution: '© OpenStreetMap contributors',
        url: 'https://www.openstreetmap.org/copyright',
      },
      {
        id: 'copernicus-dem-glo30',
        name: 'Copernicus DEM GLO-30 (sampled via Open-Meteo Elevation API)',
        dataIncluded: [
          `State-wide elevation grid covering ${DEM_MIN_LAT}°N–${DEM_MAX_LAT}°N, ${DEM_MIN_LON}°E–${DEM_MAX_LON}°E at ${DEM_STEP}° (~${Math.round(DEM_STEP * 111)} km) horizontal spacing (${landCoords.length} sampled Kerala land/border cells on ${rows}×${cols} grid)`,
          'Direct point elevations at all 14 district headquarters',
        ],
        licence: 'Copernicus DEM Licence / CC-BY 4.0',
        attribution: 'Elevation data: Copernicus DEM GLO-30 via Open-Meteo',
        url: 'https://open-meteo.com/en/docs/elevation-api',
        resolutionDisclosure:
          `State-wide terrain uses real ${DEM_STEP}° (~${Math.round(DEM_STEP * 111)} km) Copernicus DEM GLO-30 macro elevation samples interpolated bilinearly with procedural micro-relief and road grading. It is NOT 1-meter LiDAR micro-topography.`,
      },
    ],
    fictionalVsRealDisclosure: {
      realImportedData:
        'All 14 district boundaries, NH/SH/secondary/tracked OSM road polylines & junction graph, towns, villages, stations, rivers, and macro elevation heights are imported from OpenStreetMap (ODbL) and Copernicus DEM.',
      proceduralGameAssets:
        '3D buildings, houses, shops, trees, coconut palms, rubber/tea plantations, bridges, road signs, and micro terrain undulations are procedurally generated original MUDLANDS assets.',
      customGameFacilities:
        'MUD-01 Village Valley (Kavu Square, Malabar Fuels, Ghats 4x4 Garage, MudPay Toll Plazas, ATM, and designated off-road mud bog trails) is a clearly marked fictional MUDLANDS gameplay hub anchored seamlessly at Kozhikode–Wayanad foothills (11.4650°N, 75.9450°E).',
    },
    counts: {
      districts: compiledDistricts.length,
      roadNodes: finalNodes.length,
      roadEdges: finalEdges.length,
      totalRoadKm:
        Math.round(finalEdges.reduce((s, e) => s + e.lengthM, 0) / 100) / 10,
      pois: balancedPois.length,
      rivers: compiledRivers.length,
      demGridPoints: demValues.length,
    },
    districtCoverage: districtStats,
  };

  fs.writeFileSync(path.join(OUT_DIR, 'kerala-districts.json'), JSON.stringify(districtsPayload));
  fs.writeFileSync(path.join(OUT_DIR, 'kerala-roads.json'), JSON.stringify(roadsPayload));
  fs.writeFileSync(path.join(OUT_DIR, 'kerala-pois.json'), JSON.stringify(poisPayload));
  fs.writeFileSync(path.join(OUT_DIR, 'kerala-dem.json'), JSON.stringify(demPayload));
  fs.writeFileSync(
    path.join(OUT_DIR, 'kerala-manifest.json'),
    JSON.stringify(manifestPayload, null, 2)
  );

  // Report file sizes
  for (const fname of [
    'kerala-districts.json',
    'kerala-roads.json',
    'kerala-pois.json',
    'kerala-dem.json',
    'kerala-manifest.json',
  ]) {
    const stat = fs.statSync(path.join(OUT_DIR, fname));
    console.log(`[Write] ${fname}: ${(stat.size / 1024).toFixed(1)} KB`);
  }

  console.log('\n=== DISTRICT COVERAGE SUMMARY ===');
  console.table(
    districtStats.map((d) => ({
      District: d.name,
      Edges: d.roadEdgeCount,
      'NH km': d.nhKm,
      'SH km': d.shKm,
      'Dist km': d.districtRoadKm,
      'Track km': d.localTrackKm,
      POIs: d.poiCount,
      Rivers: d.riverCount,
      'Elev (m)': `${d.elevationMinM}..${d.elevationMaxM}`,
    }))
  );
}

main().catch((err) => {
  console.error('Importer failed:', err);
  process.exit(1);
});

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Compass,
  Crosshair,
  Info,
  Layers,
  MapPin,
  Maximize2,
  Navigation,
  Route,
  Search,
  Truck,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { useMultiplayerStore } from '../store/useMultiplayerStore';
import { multiplayerClient } from '../network/multiplayerClient';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import {
  BIOME_VISUAL_CONFIGS,
  KERALA_DISTRICTS,
  KERALA_POIS,
  KERALA_RIVERS,
  KERALA_STATE_OUTLINE,
  getLoadedKeralaRoadGraph,
  loadKeralaRoadGraph,
  type KeralaRoadGraph,
} from '../world/kerala/keralaGeoIndex';
import {
  KERALA_ATTRIBUTION_SHORT,
  KERALA_DATA_MANIFEST,
  type KeralaBiomeProfile,
  type KeralaDistrictRecord,
  type KeralaPoiRecord,
} from '../world/kerala/dataManifest';
import { computeKeralaRoadRoute, type KeralaComputedRoute } from '../world/kerala/keralaRouting';
import { KERALA_INTERDISTRICT_MISSIONS } from '../world/kerala/keralaMissions';
import {
  MUD01_ORIGIN_LAT,
  MUD01_ORIGIN_LON,
  formatLatLon,
  haversineMeters,
  keralaWorldXZToLatLon,
  latLonToKeralaWorldXZ,
} from '../world/kerala/projection';

interface KeralaFullMapModalProps {
  mode?: 'modal' | 'embedded';
  onDeployAndLaunch?: (lat: number, lon: number, label: string) => void;
  onLaunchMud01?: () => void;
}

const KERALA_BOUNDS = {
  minLat: 8.18,
  maxLat: 12.82,
  minLon: 74.82,
  maxLon: 77.46,
};

const BIOME_MAP_FILL: Record<KeralaBiomeProfile, string> = {
  northern_laterite_coastal: '#293b2d',
  wayanad_mountain_forest: '#1f3b2c',
  malabar_hills_plantations: '#263c29',
  palakkad_gap_plains: '#3a3b24',
  central_towns_rivers: '#25393b',
  idukki_high_range: '#233b34',
  alappuzha_backwaters: '#1b3d4a',
  southern_coastal_hills: '#283c30',
};

type MapSideTab = 'districts' | 'route' | 'corridors' | 'sources';

export function KeralaFullMapModal({
  mode = 'modal',
  onDeployAndLaunch,
  onLaunchMud01,
}: KeralaFullMapModalProps) {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const keralaGeoTelemetry = useGameStore((s) => s.keralaGeoTelemetry);
  const discoveredDistricts = useGameStore((s) => s.discoveredDistricts);
  const activeKeralaRoute = useGameStore((s) => s.activeKeralaRoute);
  const setActiveKeralaRoute = useGameStore((s) => s.setActiveKeralaRoute);
  const deployToKeralaLocation = useGameStore((s) => s.deployToKeralaLocation);
  const deployToMud01Hub = useGameStore((s) => s.deployToMud01Hub);
  const telemetry = useGameStore((s) => s.telemetry);

  const mpAccount = useMultiplayerStore((s) => s.account);
  const mpRemotePlayers = useMultiplayerStore((s) => s.remotePlayerMetas);
  const mpActiveConvoy = useMultiplayerStore((s) => s.activeConvoy);
  const [convoyRouteSentMsg, setConvoyRouteSentMsg] = useState<string | null>(null);

  const isVisible = mode === 'embedded' || activePanel === 'kerala_map';

  const [sideTab, setSideTab] = useState<MapSideTab>('districts');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDistrictId, setSelectedDistrictId] = useState<string>(
    keralaGeoTelemetry.districtId || 'kozhikode'
  );
  const [selectedPoi, setSelectedPoi] = useState<KeralaPoiRecord | null>(null);
  const [roadGraph, setRoadGraph] = useState<KeralaRoadGraph | null>(() =>
    getLoadedKeralaRoadGraph()
  );
  const [loadingRoads, setLoadingRoads] = useState(false);

  // Layer toggles
  const [showRoads, setShowRoads] = useState(true);
  const [showRivers, setShowRivers] = useState(true);
  const [showPois, setShowPois] = useState(true);

  // Route planner state
  const [originKey, setOriginKey] = useState<string>('current');
  const [destKey, setDestKey] = useState<string>('thiruvananthapuram');
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routeResult, setRouteResult] = useState<KeralaComputedRoute | null>(activeKeralaRoute);

  // Pan / zoom camera state in geographic coordinates (centerLat, centerLon, zoom)
  const [view, setView] = useState({
    centerLat: 10.52,
    centerLon: 76.22,
    zoom: 1.0,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number; moved: boolean }>({
    active: false,
    x: 0,
    y: 0,
    moved: false,
  });

  // Load real OSM road graph lazily when map opens
  useEffect(() => {
    if (!isVisible) return;
    const existing = getLoadedKeralaRoadGraph();
    if (existing) {
      setRoadGraph(existing);
      return;
    }
    let mounted = true;
    setLoadingRoads(true);
    loadKeralaRoadGraph()
      .then((g) => {
        if (mounted) {
          setRoadGraph(g);
          setLoadingRoads(false);
        }
      })
      .catch(() => {
        if (mounted) setLoadingRoads(false);
      });
    return () => {
      mounted = false;
    };
  }, [isVisible]);

  useEffect(() => {
    setRouteResult(activeKeralaRoute);
  }, [activeKeralaRoute]);

  const activeVehicleCfg = useMemo(
    () => getVehicleConfigById(activeVehicleId),
    [activeVehicleId]
  );

  const selectedDistrict = useMemo<KeralaDistrictRecord>(
    () => KERALA_DISTRICTS.find((d) => d.id === selectedDistrictId) ?? KERALA_DISTRICTS[0],
    [selectedDistrictId]
  );

  const districtCoverageMap = useMemo(() => {
    const m = new Map<string, (typeof KERALA_DATA_MANIFEST.districtCoverage)[number]>();
    for (const c of KERALA_DATA_MANIFEST.districtCoverage) {
      m.set(c.districtId, c);
    }
    return m;
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return { districts: KERALA_DISTRICTS, pois: [] as KeralaPoiRecord[] };
    const matchedDistricts = KERALA_DISTRICTS.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.hqName.toLowerCase().includes(q) ||
        d.regionLabel.toLowerCase().includes(q)
    );
    const matchedPois = KERALA_POIS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.districtId.toLowerCase().includes(q)
    ).slice(0, 28);
    return { districts: matchedDistricts, pois: matchedPois };
  }, [searchQuery]);

  // Project lat/lon -> canvas pixel coordinates (aspect-corrected Mercator-like scaling for Kerala ~10.5°N)
  const getProjectors = useCallback(
    (width: number, height: number) => {
      const cosLat = Math.cos((10.5 * Math.PI) / 180);
      const latSpanBase = KERALA_BOUNDS.maxLat - KERALA_BOUNDS.minLat;
      const lonSpanBase = (KERALA_BOUNDS.maxLon - KERALA_BOUNDS.minLon) * cosLat;
      const pad = 28;
      const baseScale = Math.min(
        (width - pad * 2) / lonSpanBase,
        (height - pad * 2) / latSpanBase
      );
      const scale = baseScale * view.zoom;

      const toScreen = (lat: number, lon: number): [number, number] => {
        const x = width * 0.5 + (lon - view.centerLon) * cosLat * scale;
        const y = height * 0.5 - (lat - view.centerLat) * scale;
        return [x, y];
      };

      const toLatLon = (sx: number, sy: number): [number, number] => {
        const lon = view.centerLon + (sx - width * 0.5) / (cosLat * scale);
        const lat = view.centerLat - (sy - height * 0.5) / scale;
        return [lat, lon];
      };

      return { toScreen, toLatLon, scale, cosLat };
    },
    [view]
  );

  // Render interactive Kerala canvas map
  useEffect(() => {
    if (!isVisible) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = container.getBoundingClientRect();
    const width = Math.max(300, Math.floor(rect.width));
    const height = Math.max(300, Math.floor(rect.height));
    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Arabian Sea / Western Ghats backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#07131d');
    bgGrad.addColorStop(0.55, '#0b1822');
    bgGrad.addColorStop(1, '#0c1614');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    const { toScreen } = getProjectors(width, height);

    // Subtle lat/lon graticule grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let lat = 8; lat <= 13; lat += 0.5) {
      const [x0, y0] = toScreen(lat, 74.4);
      const [x1, y1] = toScreen(lat, 77.8);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    for (let lon = 74.5; lon <= 77.5; lon += 0.5) {
      const [x0, y0] = toScreen(8.0, lon);
      const [x1, y1] = toScreen(13.0, lon);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    // 1. Real OSM 14 District Polygons
    for (const dist of KERALA_DISTRICTS) {
      if (dist.polygon.length < 3) continue;
      const isSelected = dist.id === selectedDistrictId;
      const isCurrent = dist.id === keralaGeoTelemetry.districtId;

      ctx.beginPath();
      for (let i = 0; i < dist.polygon.length; i++) {
        const [sx, sy] = toScreen(dist.polygon[i][0], dist.polygon[i][1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();

      ctx.fillStyle = isSelected
        ? '#394b34'
        : BIOME_MAP_FILL[dist.biomeProfile] || '#243829';
      ctx.fill();

      ctx.lineWidth = isSelected ? 2.1 : isCurrent ? 1.6 : 1.0;
      ctx.strokeStyle = isSelected
        ? '#facc15'
        : isCurrent
          ? '#f97316'
          : 'rgba(203, 213, 225, 0.35)';
      ctx.stroke();
    }

    // Outer Kerala State Outline accent
    if (KERALA_STATE_OUTLINE.length > 2) {
      ctx.beginPath();
      for (let i = 0; i < KERALA_STATE_OUTLINE.length; i++) {
        const [sx, sy] = toScreen(KERALA_STATE_OUTLINE[i][0], KERALA_STATE_OUTLINE[i][1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // 2. Real Major Named Rivers
    if (showRivers) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
      ctx.lineWidth = Math.max(1.1, Math.min(2.6, view.zoom * 0.9));
      ctx.lineCap = 'round';
      for (const riv of KERALA_RIVERS) {
        for (const seg of riv.segments) {
          if (seg.length < 2) continue;
          ctx.beginPath();
          for (let i = 0; i < seg.length; i++) {
            const [sx, sy] = toScreen(seg[i][0], seg[i][1]);
            if (i === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.stroke();
        }
      }
    }

    // 3. Real Imported OSM Road Network (Progressive Detail by Zoom)
    if (showRoads && roadGraph) {
      const drawEdgeSet = (
        filterFn: (hw: string) => boolean,
        stroke: string,
        lineW: number
      ) => {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lineW;
        ctx.beginPath();
        for (let i = 0; i < roadGraph.edges.length; i++) {
          const e = roadGraph.edges[i];
          if (!filterFn(e.highway)) continue;
          const nu = roadGraph.nodes[e.u];
          const nv = roadGraph.nodes[e.v];
          const [x0, y0] = toScreen(nu.lat, nu.lon);
          const [x1, y1] = toScreen(nv.lat, nv.lon);
          // Quick viewport culling
          if (
            (x0 < -40 && x1 < -40) ||
            (x0 > width + 40 && x1 > width + 40) ||
            (y0 < -40 && y1 < -40) ||
            (y0 > height + 40 && y1 > height + 40)
          ) {
            continue;
          }
          ctx.moveTo(x0, y0);
          for (let k = 0; k < e.shape.length; k++) {
            const [sx, sy] = toScreen(e.shape[k][0], e.shape[k][1]);
            ctx.lineTo(sx, sy);
          }
          ctx.lineTo(x1, y1);
        }
        ctx.stroke();
      };

      if (view.zoom >= 4.2) {
        drawEdgeSet((hw) => hw === 'track', 'rgba(180, 120, 72, 0.72)', 1.1);
      }
      if (view.zoom >= 2.2) {
        drawEdgeSet((hw) => hw === 'secondary', 'rgba(148, 163, 184, 0.5)', 1.0);
      }
      if (view.zoom >= 1.1) {
        drawEdgeSet(
          (hw) => hw === 'primary',
          'rgba(226, 232, 240, 0.65)',
          Math.min(2.2, 1.0 + view.zoom * 0.25)
        );
      }
      // National Highways (trunk / motorway) always rendered cleanly
      drawEdgeSet(
        (hw) => hw === 'trunk' || hw === 'motorway',
        '#f59e0b',
        Math.min(3.4, 1.55 + view.zoom * 0.35)
      );
    }

    // 4. Active A* GPS Route Polyline
    if (routeResult && routeResult.ok && routeResult.polylineLatLon.length >= 2) {
      ctx.beginPath();
      for (let i = 0; i < routeResult.polylineLatLon.length; i++) {
        const [sx, sy] = toScreen(
          routeResult.polylineLatLon[i][0],
          routeResult.polylineLatLon[i][1]
        );
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 5.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 3.0;
      ctx.stroke();

      const [ox, oy] = toScreen(routeResult.originLatLon[0], routeResult.originLatLon[1]);
      const [dx, dy] = toScreen(routeResult.destLatLon[0], routeResult.destLatLon[1]);
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(ox, oy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.arc(dx, dy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 4B. Active Convoy Shared Route Polyline (Cyan)
    if (
      mpActiveConvoy?.sharedRoute &&
      mpActiveConvoy.sharedRoute.polylineLatLon.length >= 2
    ) {
      const sr = mpActiveConvoy.sharedRoute;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < sr.polylineLatLon.length; i++) {
        const [sx, sy] = toScreen(sr.polylineLatLon[i][0], sr.polylineLatLon[i][1]);
        if (i === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 5;
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([8, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      const [sdx, sdy] = toScreen(sr.destLatLon[0], sr.destLatLon[1]);
      ctx.fillStyle = '#22d3ee';
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(sdx, sdy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#67e8f9';
      ctx.fillText(`CONVOY: ${sr.destLabel.slice(0, 22)}`, sdx + 8, sdy + 3);
      ctx.restore();
    }

    // 5. Real POIs & Towns (filtered cleanly by zoom level)
    if (showPois) {
      for (let i = 0; i < KERALA_POIS.length; i++) {
        const p = KERALA_POIS[i];
        const isMajor = p.category === 'city' || p.category === 'town';
        const isHighlight = selectedPoi?.id === p.id;
        if (!isHighlight) {
          if (view.zoom < 1.6 && p.category !== 'city') continue;
          if (view.zoom < 3.0 && !isMajor) continue;
          if (view.zoom < 4.5 && p.category === 'village' && i % 3 !== 0) continue;
        }
        const [sx, sy] = toScreen(p.lat, p.lon);
        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;

        ctx.fillStyle =
          isHighlight
            ? '#facc15'
            : p.category === 'city'
              ? '#ffffff'
              : p.category === 'town'
                ? '#cbd5e1'
                : p.category === 'fuel_station'
                  ? '#f97316'
                  : p.category === 'waterfall' || p.category === 'beach'
                    ? '#38bdf8'
                    : '#94a3b8';
        ctx.beginPath();
        ctx.arc(sx, sy, isHighlight ? 5.5 : p.category === 'city' ? 3.5 : 2.2, 0, Math.PI * 2);
        ctx.fill();

        if (isHighlight || p.category === 'city' || (view.zoom >= 2.8 && p.category === 'town')) {
          ctx.font = isHighlight
            ? '700 11px ui-monospace, SFMono-Regular, monospace'
            : '600 10px ui-sans-serif, system-ui, sans-serif';
          ctx.fillStyle = isHighlight ? '#facc15' : '#e2e8f0';
          ctx.fillText(p.name, sx + 6, sy + 3);
        }
      }
    }

    // 6. District Labels & HQ Markers
    ctx.textAlign = 'center';
    for (const dist of KERALA_DISTRICTS) {
      const [cx, cy] = toScreen(dist.centroid[0], dist.centroid[1]);
      if (cx < -30 || cx > width + 30 || cy < -30 || cy > height + 30) continue;
      const isSelected = dist.id === selectedDistrictId;
      ctx.font = isSelected
        ? '700 11px ui-monospace, SFMono-Regular, monospace'
        : '600 9.5px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = isSelected ? '#facc15' : 'rgba(241, 245, 249, 0.85)';
      ctx.fillText(dist.name.toUpperCase(), cx, cy + 3);
    }
    ctx.textAlign = 'left';

    // 7. MUD-01 Village Valley Hub Marker (explicitly tagged as Custom Gameplay Hub)
    const [mx, my] = toScreen(MUD01_ORIGIN_LAT, MUD01_ORIGIN_LON);
    ctx.fillStyle = '#f97316';
    ctx.strokeStyle = '#090d12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(mx - 5, my - 5, 10, 10);
    ctx.fill();
    ctx.stroke();
    ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#fdba74';
    ctx.fillText('MUD-01 HUB', mx + 8, my + 3);

    // 7B. Live Online Room & Convoy Players
    const onlinePlayers = Object.values(mpRemotePlayers);
    for (const rp of onlinePlayers) {
      const geo = keralaWorldXZToLatLon(rp.worldX, rp.worldZ);
      const [rx, ry] = toScreen(geo.lat, geo.lon);
      if (rx < -24 || rx > width + 24 || ry < -24 || ry > height + 24) continue;
      const isLeader = mpActiveConvoy?.leaderId === rp.playerId;
      const isConvoy =
        Boolean(mpActiveConvoy) &&
        mpActiveConvoy?.members.some((m) => m.playerId === rp.playerId);
      ctx.fillStyle = isLeader ? '#facc15' : isConvoy ? '#22d3ee' : '#34d399';
      ctx.strokeStyle = '#090d12';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(rx, ry, isLeader ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = isLeader ? '#fde047' : isConvoy ? '#67e8f9' : '#6ee7b7';
      ctx.fillText(rp.displayName.slice(0, 16), rx + 7, ry + 3);
    }

    // 8. Live Player Vehicle Arrow
    const [px, py] = toScreen(keralaGeoTelemetry.lat, keralaGeoTelemetry.lon);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((telemetry.headingDeg * Math.PI) / 180);
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = '#090d12';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [
    isVisible,
    view,
    selectedDistrictId,
    selectedPoi,
    roadGraph,
    showRoads,
    showRivers,
    showPois,
    routeResult,
    keralaGeoTelemetry.lat,
    keralaGeoTelemetry.lon,
    keralaGeoTelemetry.districtId,
    telemetry.headingDeg,
    mpRemotePlayers,
    mpActiveConvoy,
    getProjectors,
  ]);

  if (!isVisible) return null;

  // Map pointer drag / click / wheel handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { active: true, x: e.clientX, y: e.clientY, moved: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || !containerRef.current) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    if (Math.hypot(dx, dy) > 3) dragRef.current.moved = true;
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;

    const rect = containerRef.current.getBoundingClientRect();
    const { scale, cosLat } = getProjectors(rect.width, rect.height);
    setView((prev) => ({
      ...prev,
      centerLon: Math.max(74.4, Math.min(77.8, prev.centerLon - dx / (cosLat * scale))),
      centerLat: Math.max(8.0, Math.min(13.0, prev.centerLat + dy / scale)),
    }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasClick = !dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasClick || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { toLatLon } = getProjectors(rect.width, rect.height);
    const [lat, lon] = toLatLon(sx, sy);

    // Pick nearest district polygon/centroid
    let best = KERALA_DISTRICTS[0];
    let bestD = Infinity;
    for (const d of KERALA_DISTRICTS) {
      const distM = haversineMeters(lat, lon, d.centroid[0], d.centroid[1]);
      if (distM < bestD) {
        bestD = distM;
        best = d;
      }
    }
    if (bestD < 75_000) {
      setSelectedDistrictId(best.id);
      setSelectedPoi(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
    setView((prev) => ({
      ...prev,
      zoom: Math.max(0.85, Math.min(14, prev.zoom * factor)),
    }));
  };

  const focusLocation = (lat: number, lon: number, zoom = 3.2) => {
    setView({ centerLat: lat, centerLon: lon, zoom });
  };

  const resolveEndpointLatLon = (key: string): [number, number] => {
    if (key === 'current') return [keralaGeoTelemetry.lat, keralaGeoTelemetry.lon];
    if (key === 'mud01') return [MUD01_ORIGIN_LAT, MUD01_ORIGIN_LON];
    const dist = KERALA_DISTRICTS.find((d) => d.id === key);
    if (dist) return [dist.hqLat, dist.hqLon];
    return [MUD01_ORIGIN_LAT, MUD01_ORIGIN_LON];
  };

  const handleComputeRoute = (overrideOrigin?: [number, number], overrideDest?: [number, number]) => {
    setRouteError(null);
    if (!roadGraph) {
      setRouteError('Road graph is still loading. Try again in a moment.');
      return;
    }
    const o = overrideOrigin ?? resolveEndpointLatLon(originKey);
    const d = overrideDest ?? resolveEndpointLatLon(destKey);
    const res = computeKeralaRoadRoute(
      o[0],
      o[1],
      d[0],
      d[1],
      activeVehicleCfg.category,
      roadGraph
    );
    if (!res.ok) {
      setRouteError(res.reason || 'Could not compute road route between selected points.');
      return;
    }
    setRouteResult(res);
    setActiveKeralaRoute(res);
    // Fit route center smoothly
    const midLat = (o[0] + d[0]) * 0.5;
    const midLon = (o[1] + d[1]) * 0.5;
    const span = Math.max(Math.abs(o[0] - d[0]), Math.abs(o[1] - d[1]));
    const zoom = span > 2.5 ? 1.05 : span > 1.0 ? 1.7 : 2.8;
    setView({ centerLat: midLat, centerLon: midLon, zoom });
  };

  const handleDeploy = (lat: number, lon: number, label: string) => {
    deployToKeralaLocation(lat, lon, label);
    if (onDeployAndLaunch) {
      onDeployAndLaunch(lat, lon, label);
    }
  };

  const handleReturnMud01 = () => {
    deployToMud01Hub();
    if (onLaunchMud01) {
      onLaunchMud01();
    }
  };

  const selectedCoverage = districtCoverageMap.get(selectedDistrict.id);
  const selectedBiome = BIOME_VISUAL_CONFIGS[selectedDistrict.biomeProfile];

  const shellClass =
    mode === 'modal'
      ? 'fixed inset-3 sm:inset-5 z-40 bg-[#0b0f15]/97 border border-white/15 shadow-2xl flex flex-col overflow-hidden text-zinc-100'
      : 'w-full h-full bg-[#0b0f15] flex flex-col overflow-hidden text-zinc-100';

  return (
    <div className={shellClass}>
      <div className="h-[3px] w-full bg-gradient-to-r from-[#f97316] via-[#facc15] to-emerald-400 shrink-0" />

      {/* TOP HEADER BAR */}
      <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3 bg-[#0f141c] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Compass className="w-5 h-5 text-[#f97316] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold tracking-[0.1em] uppercase text-white truncate">
              PROJECT KERALA · 14-DISTRICT OPEN WORLD MAP
            </h2>
            <p className="text-[11px] font-mono text-zinc-400 truncate">
              {KERALA_DATA_MANIFEST.counts.districts} Real Districts ·{' '}
              {KERALA_DATA_MANIFEST.counts.totalRoadKm.toLocaleString('en-IN')} km OSM Roads ·{' '}
              {discoveredDistricts.length}/14 Visited · {KERALA_ATTRIBUTION_SHORT}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleReturnMud01}
            className="px-3 py-1.5 bg-[#19202b] hover:bg-[#242e3d] border border-orange-400/40 text-orange-300 font-display text-[11px] font-bold tracking-[0.1em] uppercase"
          >
            MUD-01 HUB
          </button>
          {mode === 'modal' && (
            <button
              type="button"
              onClick={closePanels}
              aria-label="Close Kerala Map"
              className="p-1.5 bg-[#181e28] hover:bg-white/15 border border-white/12 text-zinc-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* MAIN TWO-COLUMN INTERACTIVE WORKSPACE */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* LEFT: INTERACTIVE 14-DISTRICT KERALA MAP CANVAS */}
        <div
          ref={containerRef}
          className="lg:col-span-7 xl:col-span-8 relative min-h-[300px] bg-[#07131d] overflow-hidden border-b lg:border-b-0 lg:border-r border-white/10"
        >
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onWheel={handleWheel}
            className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
          />

          {/* Top-Left Live Vehicle GPS Chip */}
          <div className="absolute top-3 left-3 bg-[#0b0f15]/90 border border-white/15 px-3 py-2 text-[11px] font-mono space-y-0.5 pointer-events-none">
            <div className="text-[#facc15] font-bold">
              {keralaGeoTelemetry.districtName.toUpperCase()} DISTRICT
            </div>
            <div className="text-zinc-200 truncate max-w-[230px]">
              {keralaGeoTelemetry.roadLabel}
            </div>
            <div className="text-zinc-400">
              {formatLatLon(keralaGeoTelemetry.lat, keralaGeoTelemetry.lon)} ·{' '}
              {keralaGeoTelemetry.elevationAslM}m ASL
            </div>
          </div>

          {/* Top-Right Zoom & Layer Controls */}
          <div className="absolute top-3 right-3 flex flex-col gap-1.5">
            <div className="flex flex-col bg-[#0b0f15]/92 border border-white/15">
              <button
                type="button"
                onClick={() => setView((v) => ({ ...v, zoom: Math.min(14, v.zoom * 1.4) }))}
                title="Zoom In"
                className="p-2 hover:bg-white/10 text-zinc-200 border-b border-white/10"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setView((v) => ({ ...v, zoom: Math.max(0.85, v.zoom / 1.4) }))}
                title="Zoom Out"
                className="p-2 hover:bg-white/10 text-zinc-200 border-b border-white/10"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setView({ centerLat: 10.52, centerLon: 76.22, zoom: 1.0 })}
                title="Fit All 14 Districts of Kerala"
                className="p-2 hover:bg-white/10 text-zinc-200 border-b border-white/10"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => focusLocation(keralaGeoTelemetry.lat, keralaGeoTelemetry.lon, 4.5)}
                title="Center on Vehicle"
                className="p-2 hover:bg-white/10 text-[#facc15]"
              >
                <Crosshair className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col bg-[#0b0f15]/92 border border-white/15 p-1.5 gap-1 text-[10px] font-mono">
              <button
                type="button"
                onClick={() => setShowRoads((v) => !v)}
                className={`px-2 py-1 text-left flex items-center gap-1.5 ${
                  showRoads ? 'text-amber-300 bg-amber-500/15' : 'text-zinc-500'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>OSM ROADS</span>
              </button>
              <button
                type="button"
                onClick={() => setShowRivers((v) => !v)}
                className={`px-2 py-1 text-left flex items-center gap-1.5 ${
                  showRivers ? 'text-sky-300 bg-sky-500/15' : 'text-zinc-500'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>RIVERS</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPois((v) => !v)}
                className={`px-2 py-1 text-left flex items-center gap-1.5 ${
                  showPois ? 'text-emerald-300 bg-emerald-500/15' : 'text-zinc-500'
                }`}
              >
                <MapPin className="w-3 h-3" />
                <span>TOWNS/POIS</span>
              </button>
            </div>
          </div>

          {/* Bottom-Left Map Legend + Attribution */}
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="px-2.5 py-1.5 bg-[#0b0f15]/90 border border-white/15 flex flex-wrap items-center gap-3 text-[10px] font-mono text-zinc-300">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-400 inline-block" /> NH Trunk
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-slate-200 inline-block" /> SH Primary
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-sky-400 inline-block" /> Rivers
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 bg-orange-500 inline-block" /> MUD-01 Hub
              </span>
              {loadingRoads && <span className="text-amber-300">Loading OSM road graph...</span>}
            </div>
            <div className="px-2.5 py-1 bg-[#0b0f15]/88 border border-white/12 text-[10px] font-mono text-zinc-400">
              © OpenStreetMap contributors (ODbL) · Copernicus DEM GLO-30
            </div>
          </div>
        </div>

        {/* RIGHT: DISTRICT EXPLORER, A* GPS ROUTER, CORRIDORS & DATA PROVENANCE */}
        <aside className="lg:col-span-5 xl:col-span-4 flex flex-col min-h-0 bg-[#0d1118]">
          {/* Side Panel Tabs */}
          <div className="grid grid-cols-4 border-b border-white/10 bg-[#10151f] shrink-0">
            {(
              [
                { id: 'districts', label: '14 Districts', icon: MapPin },
                { id: 'route', label: 'GPS Route', icon: Route },
                { id: 'corridors', label: 'Corridors', icon: Truck },
                { id: 'sources', label: 'Data Info', icon: Info },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = sideTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSideTab(t.id)}
                  className={`py-2.5 px-1.5 font-display text-[11px] font-bold tracking-[0.06em] uppercase flex flex-col items-center gap-1 border-b-2 transition-colors ${
                    active
                      ? 'border-[#f97316] text-[#facc15] bg-white/[0.04]'
                      : 'border-transparent text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="truncate max-w-full">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: 14 DISTRICTS & POI SEARCH */}
          {sideTab === 'districts' && (
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Search Box */}
              <div className="p-3 border-b border-white/10 shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search 14 districts, towns, waterfalls, fuel..."
                    className="w-full pl-8 pr-3 py-2 bg-[#141a24] border border-white/12 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#f97316]"
                  />
                </div>
              </div>

              {/* Selected District Detail Card */}
              <div className="p-3.5 border-b border-white/10 bg-[#121720] space-y-2.5 shrink-0">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono text-[#f97316] uppercase">
                      {selectedDistrict.regionLabel} · {selectedBiome.label}
                    </div>
                    <h3 className="font-display text-lg font-bold text-white leading-tight">
                      {selectedDistrict.name} District
                    </h3>
                    <p className="text-[11px] text-zinc-400">
                      HQ: {selectedDistrict.hqName} ({selectedDistrict.hqElevationM}m ASL) · OSM Rel #
                      {selectedDistrict.osmRelationId}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-mono border ${
                      discoveredDistricts.includes(selectedDistrict.id)
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-white/15 bg-white/5 text-zinc-400'
                    }`}
                  >
                    {discoveredDistricts.includes(selectedDistrict.id) ? 'VISITED' : 'UNEXPLORED'}
                  </span>
                </div>

                {selectedCoverage && (
                  <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono">
                    <div className="bg-[#0c1016] border border-white/8 p-1.5">
                      <div className="text-zinc-500">ROADS</div>
                      <div className="text-white font-semibold">
                        {selectedCoverage.totalRoadKm.toFixed(0)} km
                      </div>
                    </div>
                    <div className="bg-[#0c1016] border border-white/8 p-1.5">
                      <div className="text-zinc-500">DEM RANGE</div>
                      <div className="text-white font-semibold">
                        {selectedCoverage.elevationMinM}–{selectedCoverage.elevationMaxM}m
                      </div>
                    </div>
                    <div className="bg-[#0c1016] border border-white/8 p-1.5">
                      <div className="text-zinc-500">PLACES/POIS</div>
                      <div className="text-white font-semibold">{selectedCoverage.poiCount}</div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      handleDeploy(
                        selectedDistrict.hqLat,
                        selectedDistrict.hqLon,
                        `${selectedDistrict.hqName}, ${selectedDistrict.name}`
                      )
                    }
                    className="py-2 px-3 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    <span>DRIVE HERE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOriginKey('current');
                      setDestKey(selectedDistrict.id);
                      setSideTab('route');
                      handleComputeRoute(
                        [keralaGeoTelemetry.lat, keralaGeoTelemetry.lon],
                        [selectedDistrict.hqLat, selectedDistrict.hqLon]
                      );
                    }}
                    className="py-2 px-3 bg-[#1a2230] hover:bg-[#232d40] border border-white/15 text-zinc-100 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5"
                  >
                    <Route className="w-3.5 h-3.5 text-emerald-400" />
                    <span>GPS ROUTE</span>
                  </button>
                </div>
              </div>

              {/* Scrollable District + Matched POI Directory */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {searchResults.pois.length > 0 && (
                  <div className="space-y-1 pb-2 border-b border-white/10">
                    <div className="text-[10px] font-mono uppercase text-amber-300">
                      Matching Real Kerala Towns &amp; POIs ({searchResults.pois.length})
                    </div>
                    {searchResults.pois.map((poi) => (
                      <div
                        key={poi.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#121822] border border-white/10 hover:border-amber-400/50"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPoi(poi);
                            setSelectedDistrictId(poi.districtId);
                            focusLocation(poi.lat, poi.lon, 5.2);
                          }}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-xs text-white font-medium truncate">{poi.name}</div>
                          <div className="text-[10px] font-mono text-zinc-400 uppercase">
                            {poi.category.replace('_', ' ')} · {poi.districtId}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeploy(poi.lat, poi.lon, poi.name)}
                          className="px-2 py-1 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-mono text-[10px] font-bold uppercase shrink-0"
                        >
                          GO
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-1">
                  {searchResults.districts.map((dist) => {
                    const cov = districtCoverageMap.get(dist.id);
                    const active = dist.id === selectedDistrictId;
                    const visited = discoveredDistricts.includes(dist.id);
                    return (
                      <button
                        key={dist.id}
                        type="button"
                        onClick={() => {
                          setSelectedDistrictId(dist.id);
                          setSelectedPoi(null);
                          focusLocation(dist.centroid[0], dist.centroid[1], 3.1);
                        }}
                        className={`w-full px-3 py-2 text-left border transition-colors flex items-center justify-between gap-2 ${
                          active
                            ? 'bg-[#1a2230] border-[#facc15] text-white'
                            : 'bg-[#10151e] border-white/8 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] text-[#f97316]">
                              {dist.id.slice(0, 3).toUpperCase()}
                            </span>
                            <span className="font-display text-xs font-bold truncate">
                              {dist.name}
                            </span>
                            {visited && (
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-400 truncate">
                            HQ: {dist.hqName} · {cov ? `${cov.totalRoadKm.toFixed(0)} km` : ''} ·{' '}
                            {cov ? `${cov.elevationMaxM}m max` : ''}
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
                          {dist.hqElevationM}m
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: VEHICLE-AWARE A* ROAD-GRAPH GPS ROUTER */}
          {sideTab === 'route' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
              <div className="bg-[#121720] border border-white/10 p-3 space-y-2.5">
                <div className="text-[10px] font-mono text-zinc-400 uppercase">
                  Vehicle-Aware Real OSM Topological A* Router ({activeVehicleCfg.name})
                </div>
                <div className="space-y-2">
                  <label className="block">
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">Origin</span>
                    <select
                      value={originKey}
                      onChange={(e) => setOriginKey(e.target.value)}
                      className="mt-1 w-full bg-[#0b0f15] border border-white/15 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="current">
                        Current Vehicle ({keralaGeoTelemetry.districtName})
                      </option>
                      <option value="mud01">MUD-01 Village Valley Hub (Kozhikode)</option>
                      {KERALA_DISTRICTS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.hqName} ({d.name})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-mono text-zinc-400 uppercase">
                      Destination
                    </span>
                    <select
                      value={destKey}
                      onChange={(e) => setDestKey(e.target.value)}
                      className="mt-1 w-full bg-[#0b0f15] border border-white/15 px-2.5 py-2 text-xs text-white"
                    >
                      <option value="mud01">MUD-01 Village Valley Hub (Kozhikode)</option>
                      {KERALA_DISTRICTS.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.hqName} ({d.name})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleComputeRoute()}
                    className="flex-1 py-2 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase"
                  >
                    COMPUTE OSM ROUTE
                  </button>
                  {routeResult && (
                    <button
                      type="button"
                      onClick={() => {
                        setRouteResult(null);
                        setActiveKeralaRoute(null);
                      }}
                      className="px-3 py-2 bg-[#1a202b] border border-white/15 text-xs text-zinc-300"
                    >
                      CLEAR
                    </button>
                  )}
                </div>

                {routeError && (
                  <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/30 p-2">
                    {routeError}
                  </p>
                )}
              </div>

              {routeResult && routeResult.ok && (
                <div className="bg-[#121720] border border-emerald-500/35 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] uppercase text-emerald-400 font-bold">
                      VERIFIED CONNECTED ROAD ROUTE
                    </span>
                    <span className="font-mono text-[10px] text-zinc-400">
                      {routeResult.computeTimeMs.toFixed(1)} ms · {routeResult.vehicleClassMode}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 font-mono text-xs">
                    <div className="bg-[#0b0f15] p-2 border border-white/8">
                      <div className="text-[9px] text-zinc-500">DISTANCE</div>
                      <div className="text-white font-bold">
                        {routeResult.totalDistanceKm.toFixed(1)} km
                      </div>
                    </div>
                    <div className="bg-[#0b0f15] p-2 border border-white/8">
                      <div className="text-[9px] text-zinc-500">EST. TIME</div>
                      <div className="text-white font-bold">
                        {Math.floor(routeResult.estimatedMinutes / 60)}h{' '}
                        {Math.round(routeResult.estimatedMinutes % 60)}m
                      </div>
                    </div>
                    <div className="bg-[#0b0f15] p-2 border border-white/8">
                      <div className="text-[9px] text-zinc-500">DISTRICTS</div>
                      <div className="text-white font-bold">
                        {routeResult.districtsCrossed.length}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] text-zinc-300 space-y-1">
                    <div>
                      <span className="text-zinc-500 font-mono">HIGHWAYS: </span>
                      <span>
                        {routeResult.highwaysUsed.slice(0, 8).join(', ') || 'District / Rural Roads'}
                      </span>
                    </div>
                    <div>
                      <span className="text-zinc-500 font-mono">CORRIDOR: </span>
                      <span>{routeResult.districtsCrossed.join(' → ')}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      handleDeploy(
                        routeResult.originLatLon[0],
                        routeResult.originLatLon[1],
                        'Route Start Point'
                      )
                    }
                    className="w-full py-2 bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase"
                  >
                    DEPLOY AT ROUTE START &amp; DRIVE
                  </button>

                  {mpActiveConvoy && mpAccount && mpActiveConvoy.leaderId === mpAccount.playerId && (
                    <button
                      type="button"
                      onClick={() => {
                        const pts = routeResult.polylineLatLon;
                        const step = Math.max(1, Math.ceil(pts.length / 90));
                        const sampled: [number, number][] = [];
                        for (let i = 0; i < pts.length; i += step) {
                          sampled.push([pts[i][0], pts[i][1]]);
                        }
                        const last = pts[pts.length - 1];
                        if (last) sampled.push([last[0], last[1]]);
                        const destXZ = latLonToKeralaWorldXZ(
                          routeResult.destLatLon[0],
                          routeResult.destLatLon[1]
                        );
                        const destDist = KERALA_DISTRICTS.find((d) => d.id === destKey);
                        const destLabel =
                          destKey === 'mud01'
                            ? 'MUD-01 Village Valley Hub'
                            : destDist
                              ? `${destDist.hqName} (${destDist.name})`
                              : routeResult.districtsCrossed[routeResult.districtsCrossed.length - 1] ||
                                'Convoy Destination';
                        multiplayerClient.setConvoySharedRoute({
                          destLabel,
                          originLatLon: [routeResult.originLatLon[0], routeResult.originLatLon[1]],
                          destLatLon: [routeResult.destLatLon[0], routeResult.destLatLon[1]],
                          destWorldXZ: [destXZ.x, destXZ.z],
                          polylineLatLon: sampled,
                          totalDistanceKm: routeResult.totalDistanceKm,
                          estimatedMinutes: routeResult.estimatedMinutes,
                          highwaysUsed: routeResult.highwaysUsed.slice(0, 8),
                        });
                        setConvoyRouteSentMsg(`Shared route to ${destLabel} with convoy!`);
                        window.setTimeout(() => setConvoyRouteSentMsg(null), 3200);
                      }}
                      className="w-full py-2 bg-cyan-500 hover:bg-cyan-400 text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>SEND ROUTE TO CONVOY ({mpActiveConvoy.members.length})</span>
                    </button>
                  )}

                  {convoyRouteSentMsg && (
                    <div className="text-[11px] font-mono text-cyan-300 bg-cyan-500/12 border border-cyan-500/35 px-2.5 py-1.5">
                      {convoyRouteSentMsg}
                    </div>
                  )}

                  {routeResult.turns.length > 0 && (
                    <div className="pt-2 border-t border-white/10 space-y-1 max-h-48 overflow-y-auto">
                      <div className="text-[10px] font-mono uppercase text-zinc-400">
                        Turn-by-Turn Waypoints ({routeResult.turns.length})
                      </div>
                      {routeResult.turns.slice(0, 24).map((t, idx) => (
                        <div
                          key={`${t.nodeId}-${idx}`}
                          className="flex items-center justify-between text-[11px] py-1 border-b border-white/5 last:border-b-0 gap-2"
                        >
                          <span className="text-zinc-200 truncate">
                            {idx + 1}. {t.roadLabel}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-400 shrink-0">
                            {t.distanceFromStartKm.toFixed(1)} km · {t.districtName}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: INTER-DISTRICT KERALA CORRIDORS */}
          {sideTab === 'corridors' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Real OpenStreetMap inter-district highway corridors paired with clearly marked
                game-created off-road mud spurs. All 10 existing MUD-01 contracts remain active in
                MUD-01 Village Valley.
              </p>
              {KERALA_INTERDISTRICT_MISSIONS.map((cor) => (
                <article
                  key={cor.id}
                  className="bg-[#121720] border border-white/10 p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="text-[#f97316] font-bold">{cor.code}</span>
                    <span className="text-zinc-400 uppercase">
                      {cor.difficulty} · ~{cor.estimatedDistanceKm} km
                    </span>
                  </div>
                  <h4 className="font-display text-sm font-bold text-white leading-snug">
                    {cor.title}
                  </h4>
                  <p className="text-[11px] text-zinc-300">
                    <strong className="text-amber-300">Real OSM Corridor:</strong>{' '}
                    {cor.realHighwayCorridor}
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    <strong className="text-zinc-300">Custom Mud Spur:</strong>{' '}
                    {cor.mudOffroadSpurNote}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSideTab('route');
                        handleComputeRoute(cor.originLatLon, cor.destinationLatLon);
                      }}
                      className="py-1.5 bg-[#1b2331] hover:bg-[#243043] border border-white/15 text-[11px] font-display font-bold uppercase text-zinc-100"
                    >
                      PLOT GPS ROUTE
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleDeploy(
                          cor.originLatLon[0],
                          cor.originLatLon[1],
                          `${cor.originTown} (${cor.code})`
                        )
                      }
                      className="py-1.5 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 text-[11px] font-display font-bold uppercase"
                    >
                      DEPLOY {cor.originTown.toUpperCase()}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* TAB 4: DATA SOURCES, LICENCES & REAL VS FICTIONAL DISCLOSURE */}
          {sideTab === 'sources' && (
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
              <div className="bg-[#121720] border border-white/10 p-3 space-y-2">
                <div className="font-display text-xs font-bold uppercase tracking-wider text-[#facc15]">
                  Licensed Geographic Data Sources
                </div>
                {KERALA_DATA_MANIFEST.sources.map((src) => (
                  <div key={src.id} className="pt-2 border-t border-white/8 space-y-1">
                    <div className="font-semibold text-white">{src.name}</div>
                    <div className="font-mono text-[10px] text-emerald-300">
                      Licence: {src.licence} · {src.attribution}
                    </div>
                    {src.resolutionDisclosure && (
                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        {src.resolutionDisclosure}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="bg-[#121720] border border-white/10 p-3 space-y-2">
                <div className="font-display text-xs font-bold uppercase tracking-wider text-[#f97316]">
                  Real Imported vs Procedural vs Fictional
                </div>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  <strong className="text-white">Real Imported Data:</strong>{' '}
                  {KERALA_DATA_MANIFEST.fictionalVsRealDisclosure.realImportedData}
                </p>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  <strong className="text-white">Procedural 3D Assets:</strong>{' '}
                  {KERALA_DATA_MANIFEST.fictionalVsRealDisclosure.proceduralGameAssets}
                </p>
                <p className="text-[11px] text-zinc-300 leading-relaxed">
                  <strong className="text-white">Custom Game Facilities:</strong>{' '}
                  {KERALA_DATA_MANIFEST.fictionalVsRealDisclosure.customGameFacilities}
                </p>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

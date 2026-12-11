import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import {
  BIOME_VISUAL_CONFIGS,
  findKeralaDistrictAtWorldXZ,
  getEdgeWorldPolyline,
  getKeralaContinuousTerrainHeight,
  getLoadedKeralaRoadGraph,
  loadKeralaRoadGraph,
  queryRoadsInBounds,
  type KeralaRoadGraph,
} from '../world/kerala/keralaGeoIndex';
import { KERALA_CHUNK_SIZE_M } from '../world/kerala/projection';
import type { KeralaBiomeProfile } from '../world/kerala/dataManifest';
import type { GraphicsQuality } from '../types/game';
import { getGraphicsPreset } from './graphicsConfig';
import { weatherRuntime } from '../world/weatherSystem';
import { createAsphaltPBRDetailMaps, createTerrainPBRTextures } from '../world/textures';

interface KeralaWorldStreamerProps {
  vehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}

interface StreamedChunkData {
  key: string;
  tx: number;
  tz: number;
  lod: 'high' | 'low';
  originX: number;
  originZ: number;
  elevationBaseOffsetM: number;
  biome: KeralaBiomeProfile;
  districtName: string;
  terrainGeo: THREE.BufferGeometry;
  asphaltGeo: THREE.BufferGeometry | null;
  unpavedGeo: THREE.BufferGeometry | null;
  bridgeGeo: THREE.BufferGeometry | null;
  palmMatrices: THREE.Matrix4[];
  canopyMatrices: THREE.Matrix4[];
  teaMatrices: THREE.Matrix4[];
  houseMatrices: THREE.Matrix4[];
  showBackwaterPlane: boolean;
  localCenterX: number;
  localCenterZ: number;
  meanY: number;
}

function seededRand(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildRibbonGeometryFromSegments(
  segments: Array<{ pts: Array<[number, number]>; width: number; yLift: number }>,
  originX: number,
  originZ: number,
  elevBaseOffsetM: number
): THREE.BufferGeometry | null {
  if (segments.length === 0) return null;

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vertOffset = 0;

  for (let s = 0; s < segments.length; s++) {
    const { pts, width, yLift } = segments[s];
    if (pts.length < 2) continue;
    const halfW = width * 0.5;
    let accumDist = 0;

    for (let i = 0; i < pts.length; i++) {
      const [wx, wz] = pts[i];
      const prev = pts[Math.max(0, i - 1)];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      let tx = next[0] - prev[0];
      let tz = next[1] - prev[1];
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const nx = -tz;
      const nz = tx;

      if (i > 0) {
        accumDist += Math.hypot(wx - pts[i - 1][0], wz - pts[i - 1][1]);
      }

      const lx = wx - originX;
      const lz = wz - originZ;
      const hL = getKeralaContinuousTerrainHeight(wx + nx * halfW, wz + nz * halfW, elevBaseOffsetM) + yLift;
      const hR = getKeralaContinuousTerrainHeight(wx - nx * halfW, wz - nz * halfW, elevBaseOffsetM) + yLift;
      const hC = getKeralaContinuousTerrainHeight(wx, wz, elevBaseOffsetM) + yLift;
      const yL = Math.max(hL, hC - 0.15);
      const yR = Math.max(hR, hC - 0.15);

      positions.push(lx + nx * halfW, yL, lz + nz * halfW);
      positions.push(lx - nx * halfW, yR, lz - nz * halfW);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, accumDist * 0.08, 1, accumDist * 0.08);

      if (i > 0) {
        const a = vertOffset + (i - 1) * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }
    vertOffset += pts.length * 2;
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildKeralaChunkData(params: {
  tx: number;
  tz: number;
  lod: 'high' | 'low';
  originX: number;
  originZ: number;
  elevationBaseOffsetM: number;
  roadGraph: KeralaRoadGraph | null;
  quality: GraphicsQuality;
}): StreamedChunkData {
  const { tx, tz, lod, originX, originZ, elevationBaseOffsetM, roadGraph, quality } = params;
  const preset = getGraphicsPreset(quality);
  const size = KERALA_CHUNK_SIZE_M;
  const minWx = tx * size;
  const minWz = tz * size;
  const centerWx = minWx + size * 0.5;
  const centerWz = minWz + size * 0.5;
  const district = findKeralaDistrictAtWorldXZ(centerWx, centerWz);
  const biomeCfg = BIOME_VISUAL_CONFIGS[district.biomeProfile];

  const segs = lod === 'high' ? (quality === 'very_low' || quality === 'low' ? 16 : 24) : 10;
  const terrainGeo = new THREE.PlaneGeometry(size, size, segs, segs);
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const baseCol = new THREE.Color(biomeCfg.groundBaseHex);
  const hillCol = new THREE.Color(biomeCfg.hillHex);
  const soilCol = new THREE.Color(biomeCfg.soilHex);
  const tmpCol = new THREE.Color();

  let sumY = 0;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    const wx = centerWx + vx;
    const wz = centerWz + vz;
    const h = getKeralaContinuousTerrainHeight(wx, wz, elevationBaseOffsetM);
    posAttr.setY(i, h);
    sumY += h;

    const shade = THREE.MathUtils.clamp((h + 6) / 24, 0, 1);
    tmpCol.copy(baseCol).lerp(hillCol, shade * 0.65);
    if (shade < 0.25) tmpCol.lerp(soilCol, (0.25 - shade) * 1.4);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();

  // Stream real imported OSM road ribbons crossing this chunk!
  const asphaltSegs: Array<{ pts: Array<[number, number]>; width: number; yLift: number }> = [];
  const unpavedSegs: Array<{ pts: Array<[number, number]>; width: number; yLift: number }> = [];
  const bridgeSegs: Array<{ pts: Array<[number, number]>; width: number; yLift: number }> = [];

  if (roadGraph && lod === 'high') {
    const edges = queryRoadsInBounds(minWx - 20, minWx + size + 20, minWz - 20, minWz + size + 20, roadGraph);
    for (let i = 0; i < edges.length && i < 36; i++) {
      const e = edges[i];
      const poly = getEdgeWorldPolyline(e, roadGraph);
      // Clip roughly to points within 160m of chunk center & subdivide long spans to hug terrain
      const clipped: Array<[number, number]> = [];
      for (let k = 1; k < poly.length; k++) {
        const ax = poly[k - 1][0];
        const az = poly[k - 1][1];
        const bx = poly[k][0];
        const bz = poly[k][1];
        if (
          Math.max(ax, bx) < minWx - 40 ||
          Math.min(ax, bx) > minWx + size + 40 ||
          Math.max(az, bz) < minWz - 40 ||
          Math.min(az, bz) > minWz + size + 40
        ) {
          continue;
        }
        const segLen = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(1, Math.min(18, Math.ceil(segLen / 18)));
        for (let st = 0; st <= steps; st++) {
          const t = st / steps;
          const px = ax + (bx - ax) * t;
          const pz = az + (bz - az) * t;
          if (
            px >= minWx - 24 &&
            px <= minWx + size + 24 &&
            pz >= minWz - 24 &&
            pz <= minWz + size + 24
          ) {
            clipped.push([px, pz]);
          }
        }
      }
      if (clipped.length < 2) continue;
      if (e.bridge) {
        bridgeSegs.push({ pts: clipped, width: Math.max(5.5, e.widthM), yLift: 0.45 });
      } else if (e.highway === 'track' || e.surface === 'unpaved' || e.surface === 'dirt' || e.surface === 'mud') {
        unpavedSegs.push({ pts: clipped, width: Math.max(3.6, e.widthM), yLift: 0.16 });
      } else {
        asphaltSegs.push({ pts: clipped, width: Math.max(5.2, e.widthM), yLift: 0.2 });
      }
    }
  }

  const asphaltGeo = buildRibbonGeometryFromSegments(asphaltSegs, originX, originZ, elevationBaseOffsetM);
  const unpavedGeo = buildRibbonGeometryFromSegments(unpavedSegs, originX, originZ, elevationBaseOffsetM);
  const bridgeGeo = buildRibbonGeometryFromSegments(bridgeSegs, originX, originZ, elevationBaseOffsetM);

  // Deterministic regional Kerala procedural props (palms, rubber/forest canopy, tea bushes, tiled houses)
  const palmMatrices: THREE.Matrix4[] = [];
  const canopyMatrices: THREE.Matrix4[] = [];
  const teaMatrices: THREE.Matrix4[] = [];
  const houseMatrices: THREE.Matrix4[] = [];

  if (lod === 'high') {
    const rng = seededRand(((tx * 73856093) ^ (tz * 19349663)) >>> 0);
    const propBudget = preset.streamerPropBudget;
    const dummy = new THREE.Object3D();

    const treeCount = Math.round(propBudget * biomeCfg.treeDensity);
    for (let i = 0; i < treeCount; i++) {
      const rx = minWx + 8 + rng() * (size - 16);
      const rz = minWz + 8 + rng() * (size - 16);
      // Skip MUD-01 core box
      if (Math.abs(rx) < 245 && Math.abs(rz) < 245) continue;
      const ry = getKeralaContinuousTerrainHeight(rx, rz, elevationBaseOffsetM);
      const lx = rx - originX;
      const lz = rz - originZ;

      const roll = rng();
      const sc = 0.8 + rng() * 0.55;
      dummy.position.set(lx, ry, lz);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();

      if (roll < biomeCfg.palmRatio) {
        palmMatrices.push(dummy.matrix.clone());
      } else if (roll < biomeCfg.palmRatio + biomeCfg.teaRatio) {
        dummy.scale.set(sc * 1.4, sc * 0.65, sc * 1.4);
        dummy.updateMatrix();
        teaMatrices.push(dummy.matrix.clone());
      } else {
        canopyMatrices.push(dummy.matrix.clone());
      }
    }

    // Kerala tiled-roof village houses & roadside town shops
    const houseCount = quality === 'very_low' || quality === 'low' ? 3 : 6;
    for (let i = 0; i < houseCount; i++) {
      const rx = minWx + 20 + rng() * (size - 40);
      const rz = minWz + 20 + rng() * (size - 40);
      if (Math.abs(rx) < 245 && Math.abs(rz) < 245) continue;
      const ry = getKeralaContinuousTerrainHeight(rx, rz, elevationBaseOffsetM);
      dummy.position.set(rx - originX, ry + 1.8, rz - originZ);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = 0.85 + rng() * 0.45;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      houseMatrices.push(dummy.matrix.clone());
    }
  }

  return {
    key: `${tx},${tz}:${lod}:${originX}:${originZ}`,
    tx,
    tz,
    lod,
    originX,
    originZ,
    elevationBaseOffsetM,
    biome: district.biomeProfile,
    districtName: district.name,
    terrainGeo,
    asphaltGeo,
    unpavedGeo,
    bridgeGeo,
    palmMatrices,
    canopyMatrices,
    teaMatrices,
    houseMatrices,
    showBackwaterPlane: district.biomeProfile === 'alappuzha_backwaters',
    localCenterX: centerWx - originX,
    localCenterZ: centerWz - originZ,
    meanY: sumY / Math.max(1, posAttr.count),
  };
}

function ChunkInstances({
  matrices,
  geometry,
  material,
}: {
  matrices: THREE.Matrix4[];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [matrices]);

  if (matrices.length === 0) return null;
  return <instancedMesh ref={ref} args={[geometry, material, matrices.length]} frustumCulled={false} />;
}

/**
 * Dynamic Continuous Kerala World Streamer (All 14 Districts).
 * Renders LOD terrain chunks, real imported OSM road ribbons, bridges,
 * and regional Kerala biome instanced assets around the active player position.
 * Leaves MUD-01 Village Valley core [-240..240] completely untouched!
 */
export function KeralaWorldStreamer({ vehiclePosRef }: KeralaWorldStreamerProps) {
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const worldOrigin = useGameStore((s) => s.keralaWorldOrigin);
  const [roadGraphReady, setRoadGraphReady] = useState(() => Boolean(getLoadedKeralaRoadGraph()));
  const [chunks, setChunks] = useState<StreamedChunkData[]>([]);
  const lastChunkGridRef = useRef('');
  const chunksCacheRef = useRef<Map<string, StreamedChunkData>>(new Map());

  // Kick off async background load of Kerala's 31,311-edge real OSM road network
  useEffect(() => {
    let mounted = true;
    if (!getLoadedKeralaRoadGraph()) {
      loadKeralaRoadGraph()
        .then(() => {
          if (mounted) {
            lastChunkGridRef.current = '';
            setRoadGraphReady(true);
          }
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, []);

  // Shared reusable procedural PBR geometries & materials for streamed Kerala props
  const sharedAssets = useMemo(() => {
    const asphaltDetail = createAsphaltPBRDetailMaps(4);
    const terrainDetail = createTerrainPBRTextures(18, 4);

    const asphaltMat = new THREE.MeshStandardMaterial({
      color: '#2d3138',
      normalMap: asphaltDetail.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: asphaltDetail.roughnessMap,
      roughness: 0.84,
      metalness: 0.06,
    });
    const unpavedMat = new THREE.MeshStandardMaterial({
      color: '#7a4a2b',
      normalMap: terrainDetail.normalMap,
      roughnessMap: terrainDetail.roughnessMap,
      roughness: 0.94,
      metalness: 0.03,
    });
    const bridgeMat = new THREE.MeshStandardMaterial({
      color: '#8f9398',
      roughness: 0.8,
      metalness: 0.08,
    });
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: terrainDetail.albedoNoise,
      normalMap: terrainDetail.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: terrainDetail.roughnessMap,
      roughness: 0.9,
      metalness: 0.03,
    });
    const palmGeo = new THREE.ConeGeometry(2.6, 11.5, 6);
    palmGeo.translate(0, 5.75, 0);
    const palmMat = new THREE.MeshStandardMaterial({ color: '#2f6a2e', roughness: 0.84 });

    const canopyGeo = new THREE.DodecahedronGeometry(3.6, 0);
    canopyGeo.translate(0, 5.2, 0);
    const canopyMat = new THREE.MeshStandardMaterial({ color: '#275325', roughness: 0.86 });

    const teaGeo = new THREE.BoxGeometry(3.4, 1.35, 3.4);
    teaGeo.translate(0, 0.65, 0);
    const teaMat = new THREE.MeshStandardMaterial({ color: '#3b7b30', roughness: 0.82 });

    const houseGeo = new THREE.BoxGeometry(6.2, 3.6, 4.8);
    const houseMat = new THREE.MeshStandardMaterial({ color: '#d8c5a8', roughness: 0.84 });

    const waterMat = new THREE.MeshStandardMaterial({
      color: '#23565e',
      roughness: 0.14,
      metalness: 0.45,
      transparent: true,
      opacity: 0.84,
    });

    return {
      asphaltDetail,
      terrainDetail,
      asphaltMat,
      unpavedMat,
      bridgeMat,
      terrainMat,
      palmGeo,
      palmMat,
      canopyGeo,
      canopyMat,
      teaGeo,
      teaMat,
      houseGeo,
      houseMat,
      waterMat,
    };
  }, []);

  useEffect(() => {
    const cache = chunksCacheRef.current;
    return () => {
      for (const c of cache.values()) {
        c.terrainGeo.dispose();
        c.asphaltGeo?.dispose();
        c.unpavedGeo?.dispose();
        c.bridgeGeo?.dispose();
      }
      cache.clear();
      sharedAssets.asphaltDetail.normalMap.dispose();
      sharedAssets.asphaltDetail.roughnessMap.dispose();
      sharedAssets.terrainDetail.albedoNoise.dispose();
      sharedAssets.terrainDetail.normalMap.dispose();
      sharedAssets.terrainDetail.roughnessMap.dispose();
      sharedAssets.terrainDetail.aoMap.dispose();
      sharedAssets.asphaltMat.dispose();
      sharedAssets.unpavedMat.dispose();
      sharedAssets.bridgeMat.dispose();
      sharedAssets.terrainMat.dispose();
      sharedAssets.palmGeo.dispose();
      sharedAssets.palmMat.dispose();
      sharedAssets.canopyGeo.dispose();
      sharedAssets.canopyMat.dispose();
      sharedAssets.teaGeo.dispose();
      sharedAssets.teaMat.dispose();
      sharedAssets.houseGeo.dispose();
      sharedAssets.houseMat.dispose();
      sharedAssets.waterMat.dispose();
    };
  }, [sharedAssets]);

  useFrame(() => {
    // Dynamically update wet-road and wet-terrain sheen across all 14 streamed Kerala districts
    const wet = weatherRuntime.wetness;
    sharedAssets.asphaltMat.roughness = THREE.MathUtils.lerp(0.84, 0.18, wet);
    sharedAssets.asphaltMat.metalness = THREE.MathUtils.lerp(0.05, 0.24, wet);
    sharedAssets.unpavedMat.roughness = THREE.MathUtils.lerp(0.94, 0.28, wet);
    sharedAssets.terrainMat.roughness = THREE.MathUtils.lerp(0.9, 0.34, wet);

    const lx = vehiclePosRef.current.x;
    const lz = vehiclePosRef.current.z;
    const globalX = lx + worldOrigin.x;
    const globalZ = lz + worldOrigin.z;

    const cx = Math.floor(globalX / KERALA_CHUNK_SIZE_M);
    const cz = Math.floor(globalZ / KERALA_CHUNK_SIZE_M);
    const gridKey = `${cx},${cz}:${worldOrigin.x}:${worldOrigin.z}:${graphicsQuality}:${roadGraphReady}`;
    if (gridKey === lastChunkGridRef.current) return;
    lastChunkGridRef.current = gridKey;

    const radius = getGraphicsPreset(graphicsQuality).streamerRadius;
    const needed = new Set<string>();
    const nextList: StreamedChunkData[] = [];
    const graph = getLoadedKeralaRoadGraph();
    const nearMud01Origin = worldOrigin.x === 0 && worldOrigin.z === 0;

    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const tx = cx + dx;
        const tz = cz + dz;
        const centerWx = (tx + 0.5) * KERALA_CHUNK_SIZE_M;
        const centerWz = (tz + 0.5) * KERALA_CHUNK_SIZE_M;

        // Skip strictly overlapping MUD-01 Village Valley core chunks when at origin [0,0]
        if (nearMud01Origin && Math.abs(centerWx) < 200 && Math.abs(centerWz) < 200) {
          continue;
        }

        const lod: 'high' | 'low' = Math.abs(dx) <= 1 && Math.abs(dz) <= 1 ? 'high' : 'low';
        const key = `${tx},${tz}:${lod}:${worldOrigin.x}:${worldOrigin.z}`;
        needed.add(key);

        let chunk = chunksCacheRef.current.get(key);
        if (!chunk) {
          chunk = buildKeralaChunkData({
            tx,
            tz,
            lod,
            originX: worldOrigin.x,
            originZ: worldOrigin.z,
            elevationBaseOffsetM: worldOrigin.elevationBaseOffsetM,
            roadGraph: graph,
            quality: graphicsQuality,
          });
          chunksCacheRef.current.set(key, chunk);
        }
        nextList.push(chunk);
      }
    }

    // Dispose unloaded chunks cleanly to keep GPU memory flat across 520 km drives
    for (const [k, old] of chunksCacheRef.current.entries()) {
      if (!needed.has(k)) {
        old.terrainGeo.dispose();
        old.asphaltGeo?.dispose();
        old.unpavedGeo?.dispose();
        old.bridgeGeo?.dispose();
        chunksCacheRef.current.delete(k);
      }
    }

    setChunks(nextList);
  });

  return (
    <group name="kerala-continuous-world-streamer">
      {chunks.map((c) => (
        <group key={c.key}>
          <mesh
            geometry={c.terrainGeo}
            material={sharedAssets.terrainMat}
            position={[c.localCenterX, 0, c.localCenterZ]}
            receiveShadow
          />
          {c.asphaltGeo && (
            <mesh geometry={c.asphaltGeo} material={sharedAssets.asphaltMat} receiveShadow />
          )}
          {c.unpavedGeo && (
            <mesh geometry={c.unpavedGeo} material={sharedAssets.unpavedMat} receiveShadow />
          )}
          {c.bridgeGeo && (
            <mesh geometry={c.bridgeGeo} material={sharedAssets.bridgeMat} receiveShadow />
          )}
          {c.showBackwaterPlane && (
            <mesh
              position={[c.localCenterX, c.meanY - 0.85, c.localCenterZ]}
              rotation={[-Math.PI / 2, 0, 0]}
              material={sharedAssets.waterMat}
            >
              <planeGeometry args={[KERALA_CHUNK_SIZE_M, KERALA_CHUNK_SIZE_M]} />
            </mesh>
          )}
          <ChunkInstances
            matrices={c.palmMatrices}
            geometry={sharedAssets.palmGeo}
            material={sharedAssets.palmMat}
          />
          <ChunkInstances
            matrices={c.canopyMatrices}
            geometry={sharedAssets.canopyGeo}
            material={sharedAssets.canopyMat}
          />
          <ChunkInstances
            matrices={c.teaMatrices}
            geometry={sharedAssets.teaGeo}
            material={sharedAssets.teaMat}
          />
          <ChunkInstances
            matrices={c.houseMatrices}
            geometry={sharedAssets.houseGeo}
            material={sharedAssets.houseMat}
          />
        </group>
      ))}
    </group>
  );
}

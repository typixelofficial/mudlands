import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  ATM_LOCATION,
  NH66_HIGHWAY_PATH,
  SH17_STATE_HIGHWAY_PATH,
  VILLAGE_MARKET_ROAD_PATH,
} from '../world/roadNetwork';
import { getTerrainHeight } from '../world/terrain';
import { createAsphaltPBRDetailMaps } from '../world/textures';
import { weatherRuntime } from '../world/weatherSystem';
import { useGameStore } from '../store/useGameStore';
import { getMissionById } from '../world/missions';

const _dryRoadTint = new THREE.Color('#ffffff');
const _wetRoadTint = new THREE.Color('#7c828a');
const _tmpRoadTint = new THREE.Color();

function createSignCanvasTexture(
  bg: string,
  border: string,
  title: string,
  subtitle: string,
  textColor = '#ffffff'
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = textColor;
  ctx.font = '700 42px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, c.width / 2, 62);
  ctx.fillStyle = '#fde68a';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, c.width / 2, 114);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds a terrain-conforming asphalt road ribbon along any polyline.
 */
function buildRoadRibbonGeometry(
  points: ReadonlyArray<readonly [number, number]>,
  halfWidth: number,
  yOffset = 0.06,
  stepM = 4.0
): THREE.BufferGeometry {
  const sampled: Array<[number, number]> = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [ax, az] = points[i];
    const [bx, bz] = points[i + 1];
    const dist = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(dist / stepM));
    for (let s = 0; s < n; s++) {
      const t = s / n;
      sampled.push([ax + (bx - ax) * t, az + (bz - az) * t]);
    }
  }
  sampled.push([points[points.length - 1][0], points[points.length - 1][1]]);

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let accumLen = 0;

  for (let i = 0; i < sampled.length; i++) {
    const [x, z] = sampled[i];
    const prev = sampled[Math.max(0, i - 1)];
    const next = sampled[Math.min(sampled.length - 1, i + 1)];
    if (i > 0) accumLen += Math.hypot(x - prev[0], z - prev[1]);

    const tx = next[0] - prev[0];
    const tz = next[1] - prev[1];
    const len = Math.max(0.001, Math.hypot(tx, tz));
    const nx = -tz / len;
    const nz = tx / len;

    const lx = x + nx * halfWidth;
    const lz = z + nz * halfWidth;
    const rx = x - nx * halfWidth;
    const rz = z - nz * halfWidth;

    const ly = getTerrainHeight(lx, lz) + yOffset;
    const ry = getTerrainHeight(rx, rz) + yOffset;

    positions.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, accumLen * 0.12, 1, accumLen * 0.12);

    if (i < sampled.length - 1) {
      const base = i * 2;
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createHighwaySurfaceTexture(fourLane: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Rich weathered Kerala asphalt tarmac
  ctx.fillStyle = fourLane ? '#24272c' : '#2a2d33';
  ctx.fillRect(0, 0, 512, 512);

  // Fine aggregate grain
  for (let i = 0; i < 4200; i++) {
    const gx = (Math.sin(i * 19.3) * 0.5 + 0.5) * 512;
    const gy = (Math.cos(i * 47.1) * 0.5 + 0.5) * 512;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  // White outer shoulder lines
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(22, 0, 10, 512);
  ctx.fillRect(480, 0, 10, 512);

  if (fourLane) {
    // Double yellow central divider
    ctx.fillStyle = '#facc15';
    ctx.fillRect(246, 0, 7, 512);
    ctx.fillRect(259, 0, 7, 512);
    // Dashed white lane dividers for 4 lanes
    ctx.fillStyle = '#f1f5f9';
    for (let y = 18; y < 512; y += 96) {
      ctx.fillRect(136, y, 7, 52);
      ctx.fillRect(369, y, 7, 52);
    }
  } else {
    // Dashed yellow center line on 2-lane state highway / market road
    ctx.fillStyle = '#facc15';
    for (let y = 20; y < 512; y += 92) {
      ctx.fillRect(252, y, 8, 48);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

export function KeralaRoadInfrastructure() {
  const activeMission = useGameStore((s) => s.career.activeMission);
  const missionDef = activeMission ? getMissionById(activeMission.missionId) : null;
  const nhMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const shMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const marketMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const {
    nhGeo,
    shGeo,
    marketGeo,
    fourLaneTex,
    twoLaneTex,
    asphaltDetail,
    nhGantryTex,
    atmSignTex,
    marketSignTex,
  } = useMemo(() => {
    return {
      nhGeo: buildRoadRibbonGeometry(NH66_HIGHWAY_PATH, 6.8, 0.08, 4),
      shGeo: buildRoadRibbonGeometry(SH17_STATE_HIGHWAY_PATH, 4.4, 0.075, 4),
      marketGeo: buildRoadRibbonGeometry(VILLAGE_MARKET_ROAD_PATH, 3.8, 0.075, 4),
      fourLaneTex: createHighwaySurfaceTexture(true),
      twoLaneTex: createHighwaySurfaceTexture(false),
      asphaltDetail: createAsphaltPBRDetailMaps(8),
      nhGantryTex: createSignCanvasTexture(
        '#065f46',
        '#ecfdf5',
        'NH-66 MALABAR HIGHWAY',
        'WEST TOLL ←  ·  SH-17 KAVU  ·  → EAST TOLL'
      ),
      atmSignTex: createSignCanvasTexture(
        '#1e3a8a',
        '#93c5fd',
        'KERALA GRAMEEN ATM',
        '24×7 DRIVER CASH ADVANCE · ₹1,500'
      ),
      marketSignTex: createSignCanvasTexture(
        '#7c2d12',
        '#fdba74',
        'KAVU ANGADI MARKET',
        'CARGO & VILLAGE SUPPLIES DEPOT'
      ),
    };
  }, []);

  useEffect(() => {
    return () => {
      nhGeo.dispose();
      shGeo.dispose();
      marketGeo.dispose();
      fourLaneTex.dispose();
      twoLaneTex.dispose();
      asphaltDetail.normalMap.dispose();
      asphaltDetail.roughnessMap.dispose();
      nhGantryTex.dispose();
      atmSignTex.dispose();
      marketSignTex.dispose();
    };
  }, [
    nhGeo,
    shGeo,
    marketGeo,
    fourLaneTex,
    twoLaneTex,
    asphaltDetail,
    nhGantryTex,
    atmSignTex,
    marketSignTex,
  ]);

  useFrame(() => {
    const wet = weatherRuntime.wetness;
    _tmpRoadTint.copy(_dryRoadTint).lerp(_wetRoadTint, wet * 0.72);
    const roadRough = THREE.MathUtils.lerp(0.84, 0.16, wet);
    const roadMetal = THREE.MathUtils.lerp(0.04, 0.24, wet);
    const envScale = 0.75 + wet * 1.45;
    for (const mat of [nhMatRef.current, shMatRef.current, marketMatRef.current]) {
      if (!mat) continue;
      mat.roughness = roadRough;
      mat.metalness = roadMetal;
      mat.envMapIntensity = envScale;
      mat.color.copy(_tmpRoadTint);
    }
  });

  // Median barrier segments along NH-66 avoiding intersections (-64, 0, 126) & toll plazas (-112, 84)
  const medianSegments = useMemo(() => {
    const spans: Array<[number, number]> = [
      [-182, -130],
      [-94, -76],
      [-50, -14],
      [14, 64],
      [102, 114],
      [140, 182],
    ];
    return spans.map(([x0, x1]) => {
      const cx = (x0 + x1) * 0.5;
      const len = x1 - x0;
      const y = getTerrainHeight(cx, 68);
      return { cx, y, len };
    });
  }, []);

  const atmY = useMemo(() => getTerrainHeight(ATM_LOCATION.x, ATM_LOCATION.z), []);
  const marketY = useMemo(() => getTerrainHeight(-56, 36), []);

  // Mission loading/delivery zone beacon coordinates
  const beaconZone = useMemo(() => {
    if (!activeMission || !missionDef) return null;
    const isPickup = !activeMission.cargoLoaded;
    const zone = isPickup ? missionDef.pickup : missionDef.delivery;
    const y = getTerrainHeight(zone.x, zone.z);
    return {
      x: zone.x,
      y,
      z: zone.z,
      radius: zone.radius * 0.45,
      color: isPickup ? '#f59e0b' : '#22c55e',
      label: isPickup ? 'PICKUP' : 'DELIVERY',
    };
  }, [activeMission, missionDef]);

  return (
    <group name="Kerala-Road-Infrastructure">
      {/* NH-66 4-Lane National Highway Ribbon (Wet-Reactive PBR Asphalt) */}
      <mesh geometry={nhGeo} receiveShadow>
        <meshStandardMaterial
          ref={nhMatRef}
          map={fourLaneTex}
          normalMap={asphaltDetail.normalMap}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={asphaltDetail.roughnessMap}
          roughness={0.82}
          metalness={0.05}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* SH-17 State Highway Connector */}
      <mesh geometry={shGeo} receiveShadow>
        <meshStandardMaterial
          ref={shMatRef}
          map={twoLaneTex}
          normalMap={asphaltDetail.normalMap}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={asphaltDetail.roughnessMap}
          roughness={0.85}
          metalness={0.04}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Kavu Angadi Market Road */}
      <mesh geometry={marketGeo} receiveShadow>
        <meshStandardMaterial
          ref={marketMatRef}
          map={twoLaneTex}
          normalMap={asphaltDetail.normalMap}
          normalScale={new THREE.Vector2(0.85, 0.85)}
          roughnessMap={asphaltDetail.roughnessMap}
          roughness={0.86}
          metalness={0.04}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* NH-66 Concrete Central Median Barriers with Reflective Studs */}
      {medianSegments.map((seg, i) => (
        <group key={`med-${i}`} position={[seg.cx, seg.y + 0.36, 68]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[seg.len, 0.62, 0.46]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.34, 0]}>
            <boxGeometry args={[seg.len, 0.08, 0.5]} />
            <meshStandardMaterial color="#facc15" roughness={0.5} />
          </mesh>
        </group>
      ))}

      {/* Overhead NH-66 Green Highway Gantry Sign at Central Approach */}
      <group position={[-26, getTerrainHeight(-26, 68), 68]}>
        <mesh position={[0, 3.2, -7.8]} castShadow>
          <cylinderGeometry args={[0.18, 0.22, 6.4, 10]} />
          <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.35} />
        </mesh>
        <mesh position={[0, 3.2, 7.8]} castShadow>
          <cylinderGeometry args={[0.18, 0.22, 6.4, 10]} />
          <meshStandardMaterial color="#64748b" metalness={0.75} roughness={0.35} />
        </mesh>
        <mesh position={[0, 6.2, 0]} castShadow>
          <boxGeometry args={[0.32, 0.36, 16.0]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.35} />
        </mesh>
        <mesh position={[0.2, 5.7, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[10.5, 2.2]} />
          <meshStandardMaterial map={nhGantryTex} roughness={0.32} />
        </mesh>
        <mesh position={[-0.2, 5.7, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[10.5, 2.2]} />
          <meshStandardMaterial map={nhGantryTex} roughness={0.32} />
        </mesh>
      </group>

      {/* Kerala Grameen ATM & Driver Bank Kiosk at (13, 44) */}
      <group position={[ATM_LOCATION.x, atmY, ATM_LOCATION.z]} rotation={[0, ATM_LOCATION.yaw, 0]}>
        {/* Paved concrete forecourt */}
        <mesh position={[0, 0.06, 0]} receiveShadow>
          <boxGeometry args={[7.2, 0.12, 6.4]} />
          <meshStandardMaterial color="#94a3b8" roughness={0.88} />
        </mesh>
        {/* Main ATM kiosk building */}
        <mesh position={[0, 1.55, 0]} castShadow receiveShadow>
          <boxGeometry args={[4.2, 3.0, 3.0]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.7} />
        </mesh>
        {/* Blue roof fascia */}
        <mesh position={[0, 3.2, 0.2]} castShadow>
          <boxGeometry args={[4.6, 0.65, 3.6]} />
          <meshStandardMaterial color="#1d4ed8" roughness={0.38} />
        </mesh>
        {/* Illuminated ATM Signboard */}
        <mesh position={[0, 3.22, 2.02]}>
          <planeGeometry args={[4.1, 0.56]} />
          <meshStandardMaterial map={atmSignTex} emissive="#3b82f6" emissiveIntensity={0.45} />
        </mesh>
        {/* Glass entrance & glowing ATM terminal screen */}
        <mesh position={[0, 1.3, 1.52]}>
          <planeGeometry args={[2.2, 2.1]} />
          <meshStandardMaterial color="#0f172a" roughness={0.15} metalness={0.5} />
        </mesh>
        <mesh position={[0, 1.45, 1.54]}>
          <planeGeometry args={[0.9, 0.65]} />
          <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.6} />
        </mesh>
        {/* Ground guide ring for ATM pull-in */}
        <mesh position={[0, 0.14, 4.6]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.2, 2.6, 28]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>
      </group>

      {/* Kavu Angadi Market Stalls & Depot Sign */}
      <group position={[-65, marketY, 36]} rotation={[0, 0.35, 0]}>
        <mesh position={[0, 1.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.4, 2.8, 3.6]} />
          <meshStandardMaterial color="#d6c5ae" roughness={0.85} />
        </mesh>
        <mesh position={[0, 3.15, 0.4]} castShadow>
          <boxGeometry args={[7.2, 0.4, 4.8]} />
          <meshStandardMaterial color="#9a3412" roughness={0.7} />
        </mesh>
        <mesh position={[0, 3.15, 2.82]}>
          <planeGeometry args={[5.4, 1.1]} />
          <meshStandardMaterial map={marketSignTex} roughness={0.35} />
        </mesh>
      </group>

      {/* Active Mission Glowing Pickup / Delivery Loading Zone Beacon */}
      {beaconZone && (
        <group position={[beaconZone.x, beaconZone.y + 0.14, beaconZone.z]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[beaconZone.radius - 0.55, beaconZone.radius, 36]} />
            <meshBasicMaterial color={beaconZone.color} transparent opacity={0.85} side={THREE.DoubleSide} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[beaconZone.radius - 0.55, 36]} />
            <meshBasicMaterial color={beaconZone.color} transparent opacity={0.18} side={THREE.DoubleSide} />
          </mesh>
          {/* Tall translucent guidance pillar visible across the valley */}
          <mesh position={[0, 12, 0]}>
            <cylinderGeometry args={[0.35, 1.35, 24, 16, 1, true]} />
            <meshBasicMaterial
              color={beaconZone.color}
              transparent
              opacity={0.2}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      )}
    </group>
  );
}

/**
 * MUDLANDS – PHASE 17: 3D REMOTE PLAYERS & CO-OP MISSION BEACON LAYER
 *
 * Renders every connected remote player in the current multiplayer room using their
 * REAL selected 3D binary `.glb` vehicle model (all 25 playable vehicles) +
 * VehicleWheelAssembly with live interpolated 60fps position, orientation, steering,
 * wheel spin, headlights, brake lights, blinking indicators, damage overlay, and
 * convoy callsign tags.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { useMultiplayerStore } from '../store/useMultiplayerStore';
import { useGameStore } from '../store/useGameStore';
import { remoteVehicleInterpolator } from '../network/remoteInterpolator';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import {
  DECAL_OPTIONS,
  PAINT_OPTIONS,
  RIM_OPTIONS,
  SUSPENSION_LIFT_OPTIONS,
  TYRE_OPTIONS,
} from '../shop/cosmeticCatalog';
import { ProductionVehicleModel } from './vehicles/ProductionVehicleModel';
import { VehicleWheelAssembly } from './vehicles/VehicleWheelAssembly';
import { getKeralaContinuousTerrainHeight } from '../world/kerala/keralaGeoIndex';
import type { NetworkVehicleState } from '../network/multiplayerTypes';

const _interpQuat = new THREE.Quaternion();

interface RemoteVehicleEntityProps {
  meta: NetworkVehicleState;
  isConvoyMember: boolean;
  isConvoyLeader: boolean;
  localVehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}

function RemoteVehicleEntity({
  meta,
  isConvoyMember,
  isConvoyLeader,
  localVehiclePosRef,
}: RemoteVehicleEntityProps) {
  const vehicleCfg = useMemo(() => getVehicleConfigById(meta.vehicleId), [meta.vehicleId]);
  const isBike = Boolean(vehicleCfg.isBike);

  const rootGroupRef = useRef<THREE.Group>(null);
  const wheelSteerRefs = useRef<Array<THREE.Group | null>>([null, null, null, null]);
  const wheelSpinRefs = useRef<Array<THREE.Group | null>>([null, null, null, null]);
  const bodyDamageOverlayRef = useRef<THREE.Group>(null);
  const bikeMotionRef = useRef<{ steerAngle: number; spinAngle: number }>({
    steerAngle: 0,
    spinAngle: 0,
  });

  const [lodMode, setLodMode] = useState<'high' | 'low'>('high');
  const [labelInfo, setLabelInfo] = useState<{ visible: boolean; distM: number; damaged: boolean }>({
    visible: true,
    distM: 0,
    damaged: false,
  });
  const labelTimerRef = useRef(0);

  // Resolve visual customization options from the remote player's compact customization payload
  const visualStyle = useMemo(() => {
    const paintOpt = PAINT_OPTIONS.find((p) => p.hex.toLowerCase() === meta.customization.paintHex.toLowerCase());
    const rimOpt = RIM_OPTIONS.find((r) => r.id === meta.customization.rimId) ?? RIM_OPTIONS[0];
    const tyreOpt = TYRE_OPTIONS.find((t) => t.id === meta.customization.tyreId) ?? TYRE_OPTIONS[0];
    const liftOpt =
      SUSPENSION_LIFT_OPTIONS.find((l) => l.id === meta.customization.liftId) ??
      SUSPENSION_LIFT_OPTIONS[0];
    const decalOpt = DECAL_OPTIONS.find((d) => d.id === meta.customization.decalId) ?? DECAL_OPTIONS[0];
    return {
      paintHex: meta.customization.paintHex || vehicleCfg.defaultPaintHex,
      paintRoughness: paintOpt?.roughness ?? 0.3,
      paintMetalness: paintOpt?.metalness ?? 0.42,
      decalHex: decalOpt.hex,
      rimSpokeHex: rimOpt.spokeHex,
      rimBeadlockHex: rimOpt.beadlockHex,
      tyreRadiusScale: tyreOpt.radiusScale,
      tyreWidthScale: tyreOpt.widthScale,
      liftMeters: liftOpt.liftMeters,
    };
  }, [meta.customization, vehicleCfg.defaultPaintHex]);

  // Isolated emissive lighting materials per remote vehicle
  const lightMats = useMemo(() => {
    return {
      leftHeadlight: new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fff4d2',
        emissiveIntensity: 0.2,
        roughness: 0.15,
        metalness: 0.2,
      }),
      rightHeadlight: new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fff4d2',
        emissiveIntensity: 0.2,
        roughness: 0.15,
        metalness: 0.2,
      }),
      roofBar: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        emissive: '#e0f2fe',
        emissiveIntensity: 0.05,
        roughness: 0.2,
      }),
      brake: new THREE.MeshStandardMaterial({
        color: '#991b1b',
        emissive: '#ef4444',
        emissiveIntensity: 0.18,
        roughness: 0.25,
      }),
      reverse: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        emissive: '#f8fafc',
        emissiveIntensity: 0.05,
        roughness: 0.25,
      }),
      leftInd: new THREE.MeshStandardMaterial({
        color: '#b45309',
        emissive: '#f59e0b',
        emissiveIntensity: 0.05,
        roughness: 0.25,
      }),
      rightInd: new THREE.MeshStandardMaterial({
        color: '#b45309',
        emissive: '#f59e0b',
        emissiveIntensity: 0.05,
        roughness: 0.25,
      }),
    };
  }, []);

  useEffect(() => {
    return () => {
      Object.values(lightMats).forEach((m) => m.dispose());
    };
  }, [lightMats]);

  useFrame(({ clock }, delta) => {
    const grp = rootGroupRef.current;
    if (!grp) return;
    const dt = Math.min(delta, 0.05);
    const sampled = remoteVehicleInterpolator.sample(meta.playerId, dt, _interpQuat);
    if (!sampled) return;

    const origin = useGameStore.getState().keralaWorldOrigin;
    const localX = sampled.worldX - origin.x;
    const localZ = sampled.worldZ - origin.z;
    const distM = Math.hypot(
      localX - localVehiclePosRef.current.x,
      localZ - localVehiclePosRef.current.z
    );

    // Distance visibility culling (keep GPU smooth on mobile & desktop; distant players stay on GPS!)
    const visible = distM < 780;
    grp.visible = visible;
    if (!visible) return;

    grp.position.set(localX, sampled.y + visualStyle.liftMeters * 0.35, localZ);
    grp.quaternion.copy(sampled.quaternion);

    // Wheel steering & rolling spin
    const maxSteerRad = vehicleCfg.maxSteerAngleRad;
    const steerAngle = sampled.steering * maxSteerRad;
    if (isBike) {
      bikeMotionRef.current.steerAngle = steerAngle;
      bikeMotionRef.current.spinAngle = sampled.wheelSpinAngle;
    } else {
      for (let i = 0; i < 4; i++) {
        const steerGrp = wheelSteerRefs.current[i];
        const spinGrp = wheelSpinRefs.current[i];
        if (steerGrp) {
          const isFront = i < 2;
          steerGrp.rotation.y = isFront ? steerAngle : 0;
        }
        if (spinGrp) {
          spinGrp.rotation.x = sampled.wheelSpinAngle;
        }
      }
    }

    // Headlights, high beams, brake lights, reverse & blinking indicators
    const headIntensity = sampled.headlightsOn ? (sampled.highBeamOn ? 5.2 : 3.0) : 0.12;
    lightMats.leftHeadlight.emissiveIntensity = headIntensity;
    lightMats.rightHeadlight.emissiveIntensity = headIntensity;
    lightMats.roofBar.emissiveIntensity = sampled.highBeamOn ? 4.4 : 0.05;
    lightMats.brake.emissiveIntensity = sampled.brake > 0.1 ? 3.8 : sampled.headlightsOn ? 0.85 : 0.16;
    lightMats.reverse.emissiveIntensity = sampled.gear < 0 ? 3.4 : 0.05;

    const blinkOn = Math.sin(clock.getElapsedTime() * 8.2) > 0;
    const leftOn =
      (sampled.indicators === 'left' || sampled.indicators === 'hazard') && blinkOn;
    const rightOn =
      (sampled.indicators === 'right' || sampled.indicators === 'hazard') && blinkOn;
    lightMats.leftInd.emissiveIntensity = leftOn ? 4.2 : 0.04;
    lightMats.rightInd.emissiveIntensity = rightOn ? 4.2 : 0.04;

    if (bodyDamageOverlayRef.current) {
      bodyDamageOverlayRef.current.visible = sampled.damagePct >= 30;
    }

    // Throttled label & LOD updates (~3 Hz)
    labelTimerRef.current += dt;
    if (labelTimerRef.current >= 0.35) {
      labelTimerRef.current = 0;
      const nextLod = distM > 165 ? 'low' : 'high';
      setLodMode((prev) => (prev === nextLod ? prev : nextLod));
      const nextVisible = distM < 320;
      const roundedDist = Math.round(distM);
      const damaged = sampled.damagePct >= 45;
      setLabelInfo((prev) =>
        prev.visible === nextVisible &&
        Math.abs(prev.distM - roundedDist) < 3 &&
        prev.damaged === damaged
          ? prev
          : { visible: nextVisible, distM: roundedDist, damaged }
      );
    }
  });

  return (
    <group ref={rootGroupRef}>
      <ProductionVehicleModel
        vehicleCfg={vehicleCfg}
        paintHex={visualStyle.paintHex}
        paintRoughness={visualStyle.paintRoughness}
        paintMetalness={visualStyle.paintMetalness}
        decalHex={visualStyle.decalHex}
        rimSpokeHex={visualStyle.rimSpokeHex}
        rimBeadlockHex={visualStyle.rimBeadlockHex}
        leftHeadlightMat={lightMats.leftHeadlight}
        rightHeadlightMat={lightMats.rightHeadlight}
        roofBarMat={lightMats.roofBar}
        brakeLightMat={lightMats.brake}
        reverseLightMat={lightMats.reverse}
        leftIndicatorMat={lightMats.leftInd}
        rightIndicatorMat={lightMats.rightInd}
        bodyDamageOverlayRef={bodyDamageOverlayRef}
        bikeMotionRef={bikeMotionRef}
        enableGameplaySystems={false}
        lodMode={lodMode}
      />

      {!isBike && (
        <VehicleWheelAssembly
          vehicleCfg={vehicleCfg}
          rimSpokeHex={visualStyle.rimSpokeHex}
          rimBeadlockHex={visualStyle.rimBeadlockHex}
          tyreRadiusScale={visualStyle.tyreRadiusScale}
          tyreWidthScale={visualStyle.tyreWidthScale}
          mode="gameplay"
          wheelSteerRefs={wheelSteerRefs}
          wheelSpinRefs={wheelSpinRefs}
        />
      )}

      {labelInfo.visible && (
        <Html position={[0, vehicleCfg.heightM + 0.9, 0]} center distanceFactor={28}>
          <div className="pointer-events-none select-none flex flex-col items-center gap-0.5 whitespace-nowrap">
            <div
              className={`px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide border backdrop-blur-sm shadow-lg flex items-center gap-1.5 ${
                isConvoyLeader
                  ? 'bg-amber-950/85 border-amber-400/70 text-amber-200'
                  : isConvoyMember
                    ? 'bg-cyan-950/85 border-cyan-400/70 text-cyan-100'
                    : 'bg-zinc-950/80 border-zinc-600/60 text-zinc-100'
              }`}
            >
              {isConvoyLeader && <span className="text-amber-400">★</span>}
              <span>{meta.displayName}</span>
              <span className="text-[10px] text-zinc-400 font-mono">{labelInfo.distM}m</span>
            </div>
            {labelInfo.damaged && (
              <span className="px-1.5 py-0.5 rounded bg-red-950/90 border border-red-500/60 text-[9px] font-mono text-red-200">
                NEEDS RECOVERY
              </span>
            )}
          </div>
        </Html>
      )}
    </group>
  );
}

/**
 * 3D Glowing Objective Ring for Active Cooperative Mission Pickup / Delivery Zones
 */
function CoopMissionZoneBeacon() {
  const activeConvoy = useMultiplayerStore((s) => s.activeConvoy);
  const myPlayerId = useMultiplayerStore((s) => s.account?.playerId);
  const origin = useGameStore((s) => s.keralaWorldOrigin);
  const ringRef = useRef<THREE.Mesh>(null);

  const mission = activeConvoy?.activeMission;
  const active = mission && mission.status === 'active';
  const myPart = active ? mission.participants.find((p) => p.playerId === myPlayerId) : null;
  const target = active
    ? myPart?.cargoLoaded
      ? mission.delivery
      : mission.pickup
    : null;
  const isDelivery = Boolean(myPart?.cargoLoaded);

  useFrame(({ clock }) => {
    if (!ringRef.current || !target) return;
    const pulse = 1 + Math.sin(clock.getElapsedTime() * 3.5) * 0.06;
    ringRef.current.scale.set(pulse, pulse, 1);
  });

  if (!target || myPart?.delivered) return null;

  const lx = target.worldX - origin.x;
  const lz = target.worldZ - origin.z;
  if (Math.hypot(lx, lz) > 1400) return null;

  const groundY = getKeralaContinuousTerrainHeight(
    target.worldX,
    target.worldZ,
    origin.elevationBaseOffsetM
  );
  const color = isDelivery ? '#22c55e' : '#f97316';

  return (
    <group position={[lx, groundY + 0.35, lz]}>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[Math.max(4, target.radiusM * 0.65), Math.max(5.2, target.radiusM * 0.78), 36]} />
        <meshBasicMaterial color={color} transparent opacity={0.7} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 14, 0]}>
        <cylinderGeometry args={[0.35, 0.35, 28, 12]} />
        <meshBasicMaterial color={color} transparent opacity={0.22} />
      </mesh>
      <Html position={[0, 5.2, 0]} center distanceFactor={36}>
        <div
          className={`pointer-events-none select-none px-2.5 py-1 rounded text-[11px] font-bold tracking-wider border shadow-lg whitespace-nowrap ${
            isDelivery
              ? 'bg-emerald-950/90 border-emerald-400/70 text-emerald-200'
              : 'bg-orange-950/90 border-orange-400/70 text-orange-200'
          }`}
        >
          CO-OP {isDelivery ? 'DELIVERY' : 'PICKUP'}: {target.name}
        </div>
      </Html>
    </group>
  );
}

export function RemotePlayersLayer({
  vehiclePosRef,
}: {
  vehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const remotePlayerMetas = useMultiplayerStore((s) => s.remotePlayerMetas);
  const activeConvoy = useMultiplayerStore((s) => s.activeConvoy);

  const playerList = useMemo(() => Object.values(remotePlayerMetas), [remotePlayerMetas]);

  return (
    <group name="MUDLANDS_RemotePlayers">
      {playerList.map((meta) => {
        const isConvoyMember = Boolean(
          activeConvoy && activeConvoy.members.some((m) => m.playerId === meta.playerId)
        );
        const isConvoyLeader = Boolean(activeConvoy && activeConvoy.leaderId === meta.playerId);
        return (
          <RemoteVehicleEntity
            key={meta.playerId}
            meta={meta}
            isConvoyMember={isConvoyMember}
            isConvoyLeader={isConvoyLeader}
            localVehiclePosRef={vehiclePosRef}
          />
        );
      })}
      <CoopMissionZoneBeacon />
    </group>
  );
}

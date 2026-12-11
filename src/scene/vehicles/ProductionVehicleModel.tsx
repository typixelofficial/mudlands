import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { VehicleConfig } from '../../physics/vehicleConfig';
import {
  vehicleAssetLoader,
  type PreparedVehicleRig,
} from '../../assets/vehicleAssetLoader';
import {
  WindshieldSystem,
  type WindshieldHandle,
} from '../jeep/WindshieldSystem';
import { useGameStore } from '../../store/useGameStore';

export interface ProductionVehicleModelProps {
  vehicleCfg: VehicleConfig;
  paintHex: string;
  paintRoughness: number;
  paintMetalness: number;
  decalHex: string;
  rimSpokeHex: string;
  rimBeadlockHex: string;
  leftHeadlightMat: THREE.MeshStandardMaterial;
  rightHeadlightMat: THREE.MeshStandardMaterial;
  roofBarMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  leftIndicatorMat: THREE.MeshStandardMaterial;
  rightIndicatorMat: THREE.MeshStandardMaterial;
  leftBeamMat?: THREE.MeshBasicMaterial;
  rightBeamMat?: THREE.MeshBasicMaterial;
  /** Gameplay-only live refs */
  windshieldRef?: React.RefObject<WindshieldHandle | null>;
  leftHeadlightRef?: React.RefObject<THREE.SpotLight | null>;
  rightHeadlightRef?: React.RefObject<THREE.SpotLight | null>;
  leftTargetRef?: React.RefObject<THREE.Object3D | null>;
  rightTargetRef?: React.RefObject<THREE.Object3D | null>;
  frontBumperRef?: React.RefObject<THREE.Group | null>;
  bodyDamageOverlayRef?: React.RefObject<THREE.Group | null>;
  showRoofCargo?: boolean;
  showBullbarTrim?: boolean;
  /** Motorcycle visual steer/spin overrides (Garage showroom or imperative gameplay ref) */
  frontWheelSteer?: number;
  wheelSpinAngle?: number;
  bikeMotionRef?: React.RefObject<{ steerAngle: number; spinAngle: number }>;
  /** Mount gameplay SpotLights + WindshieldSystem (false in Garage showroom) */
  enableGameplaySystems?: boolean;
  /** Optional LOD hint for future distant traffic or low-end GPU toggle */
  lodMode?: 'high' | 'low';
  /** Imperative live weather/mud state synced every frame from JeepModel (zero React re-renders) */
  weatherVisualRef?: React.RefObject<{ wetness: number; bodyMud: number }>;
}

const _mudPaintTint = new THREE.Color('#4f321d');
const _basePaintColor = new THREE.Color();
const _blendedPaintColor = new THREE.Color();

/**
 * Production GLB Vehicle Runtime Renderer:
 * - Lazy-loads `/models/vehicles/<vehicleId>.glb` via GLTFLoader + DRACO + Meshopt
 * - Applies calibrated 1024x1024 clearcoat PBR paint, normal/roughness maps & Kerala IND plates
 * - Live-syncs workshop customization, door windows, headlights, damage overlays & bike forks
 * - Explicitly logs & tracks asset failures (never silently hiding missing GLB models!)
 */
export function ProductionVehicleModel({
  vehicleCfg,
  paintHex,
  paintRoughness,
  paintMetalness,
  decalHex,
  rimSpokeHex,
  rimBeadlockHex,
  leftHeadlightMat,
  rightHeadlightMat,
  roofBarMat,
  brakeLightMat,
  reverseLightMat,
  leftIndicatorMat,
  rightIndicatorMat,
  leftBeamMat,
  rightBeamMat,
  windshieldRef,
  leftHeadlightRef,
  rightHeadlightRef,
  leftTargetRef,
  rightTargetRef,
  frontBumperRef,
  bodyDamageOverlayRef,
  showRoofCargo = true,
  showBullbarTrim = false,
  frontWheelSteer = 0,
  wheelSpinAngle = 0,
  bikeMotionRef,
  enableGameplaySystems = false,
  lodMode = 'high',
  weatherVisualRef,
}: ProductionVehicleModelProps) {
  const [rig, setRig] = useState<PreparedVehicleRig | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const rigRef = useRef<PreparedVehicleRig | null>(null);
  const paintBaseRef = useRef({ hex: paintHex, roughness: paintRoughness, metalness: paintMetalness });
  paintBaseRef.current = { hex: paintHex, roughness: paintRoughness, metalness: paintMetalness };
  const leftWindowOpen = useGameStore((s) => s.leftWindowOpen);
  const rightWindowOpen = useGameStore((s) => s.rightWindowOpen);

  // Lazy-load the vehicle's binary GLB asset on demand
  useEffect(() => {
    let cancelled = false;
    let localRig: PreparedVehicleRig | null = null;
    setLoadError(null);

    vehicleAssetLoader
      .loadVehicleTemplate(vehicleCfg.id)
      .then((template) => {
        if (cancelled) return;
        localRig = vehicleAssetLoader.prepareInstance(vehicleCfg.id, template, {
          paintHex,
          paintRoughness,
          paintMetalness,
          decalHex,
          rimSpokeHex,
          rimBeadlockHex,
          leftHeadlightMat,
          rightHeadlightMat,
          roofBarMat,
          brakeLightMat,
          reverseLightMat,
          leftIndicatorMat,
          rightIndicatorMat,
          leftBeamMat,
          rightBeamMat,
        });
        rigRef.current = localRig;
        setRig(localRig);
      })
      .catch((err) => {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        setLoadError(msg);
      });

    return () => {
      cancelled = true;
      if (localRig) {
        localRig.dispose();
        localRig = null;
      }
      rigRef.current = null;
    };
    // Re-instantiate only when vehicle ID or live light material instances change
  }, [
    vehicleCfg.id,
    leftHeadlightMat,
    rightHeadlightMat,
    roofBarMat,
    brakeLightMat,
    reverseLightMat,
    leftIndicatorMat,
    rightIndicatorMat,
    leftBeamMat,
    rightBeamMat,
  ]);

  // Live-update paint, finish, decal, rim colors, and LOD clearcoat without reloading the GLB
  useEffect(() => {
    const active = rigRef.current;
    if (!active) return;

    const pColor = new THREE.Color(paintHex);
    const dColor = new THREE.Color(decalHex || '#f97316');
    const rSpoke = new THREE.Color(rimSpokeHex);
    const rBead = new THREE.Color(rimBeadlockHex);

    for (const mat of active.paintMaterials) {
      mat.color.copy(pColor);
      mat.roughness = paintRoughness;
      mat.metalness = paintMetalness;
      mat.clearcoat = lodMode === 'low' ? 0.25 : 0.94;
      mat.needsUpdate = true;
    }
    for (const mat of active.accentMaterials) {
      mat.color.copy(dColor);
    }
    for (const mat of active.rimSpokeMaterials) {
      mat.color.copy(rSpoke);
    }
    for (const mat of active.rimBeadlockMaterials) {
      mat.color.copy(rBead);
    }
  }, [rig, paintHex, paintRoughness, paintMetalness, decalHex, rimSpokeHex, rimBeadlockHex, lodMode]);

  // Toggle optional GLB sub-assemblies cleanly
  useEffect(() => {
    const active = rigRef.current;
    if (!active) return;
    if (active.roofCargoNode) {
      active.roofCargoNode.visible = showRoofCargo;
    }
    if (active.auxBullbarNode) {
      active.auxBullbarNode.visible = showBullbarTrim;
    }
  }, [rig, showRoofCargo, showBullbarTrim]);

  // Animate door windows, damage overlay sync, bumper impact bend, and motorcycle fork/wheel motion
  useFrame(() => {
    const active = rigRef.current;
    if (!active) return;

    // 1. Power door window drop animation
    if (active.leftWindowNode) {
      const targetY = leftWindowOpen ? -0.34 : 0;
      active.leftWindowNode.position.y += (targetY - active.leftWindowNode.position.y) * 0.14;
    }
    if (active.rightWindowNode) {
      const targetY = rightWindowOpen ? -0.34 : 0;
      active.rightWindowNode.position.y += (targetY - active.rightWindowNode.position.y) * 0.14;
    }

    // 2. Sync damage overlay & bumper impact bend from JeepModel live refs
    if (active.damageOverlayNode && bodyDamageOverlayRef?.current) {
      active.damageOverlayNode.visible = bodyDamageOverlayRef.current.visible;
    }
    if (active.frontBumperNode && frontBumperRef?.current) {
      active.frontBumperNode.rotation.z = frontBumperRef.current.rotation.z;
    }

    // 3. Motorcycle articulated front steering fork & spinning spoked wheels
    if (vehicleCfg.isBike) {
      const steer = bikeMotionRef?.current ? bikeMotionRef.current.steerAngle : frontWheelSteer;
      const spin = bikeMotionRef?.current ? bikeMotionRef.current.spinAngle : wheelSpinAngle;
      if (active.bikeForkNode) {
        active.bikeForkNode.rotation.y = steer;
      }
      if (active.bikeFrontWheelNode) {
        active.bikeFrontWheelNode.rotation.x = -spin;
      }
      if (active.bikeRearWheelNode) {
        active.bikeRearWheelNode.rotation.x = -spin;
      }
    }

    // 4. Dynamic wet bodywork clearcoat sheen & progressive Kerala mud coating (all 25 vehicles)
    if (weatherVisualRef?.current && active.paintMaterials.length > 0) {
      const { wetness, bodyMud } = weatherVisualRef.current;
      const base = paintBaseRef.current;
      _basePaintColor.set(base.hex);
      _blendedPaintColor.copy(_basePaintColor).lerp(_mudPaintTint, bodyMud * 0.44);
      // Wet paint looks slightly deeper & richer
      if (wetness > 0.05) {
        _blendedPaintColor.multiplyScalar(1 - wetness * 0.14);
      }

      const targetRoughness = THREE.MathUtils.clamp(
        base.roughness + bodyMud * 0.42 - wetness * 0.22,
        0.08,
        0.92
      );
      const targetClearcoat =
        lodMode === 'low'
          ? 0.25 + wetness * 0.45
          : THREE.MathUtils.clamp(0.92 + wetness * 0.08 - bodyMud * 0.48, 0.35, 1.0);
      const targetClearcoatRough = THREE.MathUtils.clamp(
        0.12 - wetness * 0.085 + bodyMud * 0.34,
        0.03,
        0.55
      );
      const targetEnv = 1.0 + wetness * 0.55 - bodyMud * 0.25;

      for (let i = 0; i < active.paintMaterials.length; i++) {
        const mat = active.paintMaterials[i];
        mat.color.copy(_blendedPaintColor);
        mat.roughness = targetRoughness;
        mat.clearcoat = targetClearcoat;
        mat.clearcoatRoughness = targetClearcoatRough;
        mat.envMapIntensity = targetEnv;
      }
    }
  });

  // Compute nose lamp positions from real vehicle dimensions for gameplay SpotLights
  const lampLayout = useMemo(() => {
    const noseZ = -vehicleCfg.lengthM * 0.5 + 0.1;
    const lampX = vehicleCfg.isBike ? 0 : Math.min(0.8, vehicleCfg.widthM * 0.34);
    const lampY =
      vehicleCfg.collectionGroup === 'heavy_trucks'
        ? 0.56
        : vehicleCfg.collectionGroup === 'modified_cars'
          ? 0.5
          : 0.62;
    return { noseZ, lampX, lampY };
  }, [vehicleCfg]);

  return (
    <group name={`ProductionVehicle-${vehicleCfg.id}`}>
      {/* Invisible sync proxy nodes for JeepModel damage/bumper imperative refs */}
      {frontBumperRef && <group ref={frontBumperRef} name="BumperSyncProxy" />}
      {bodyDamageOverlayRef && (
        <group ref={bodyDamageOverlayRef} visible={false} name="DamageSyncProxy" />
      )}

      {/* Loaded Binary GLB Scene */}
      {rig && <primitive object={rig.root} />}

      {/* Explicit error marker in dev/runtime if GLB failed (never silently pretending a box is the vehicle!) */}
      {loadError && (
        <mesh position={[0, 0.8, 0]}>
          <octahedronGeometry args={[0.35, 0]} />
          <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.2} wireframe />
        </mesh>
      )}

      {/* Gameplay Windshield Rain/Wiper System (for 4-wheel vehicles in active driving scene) */}
      {enableGameplaySystems && !vehicleCfg.isBike && windshieldRef && (
        <WindshieldSystem ref={windshieldRef} />
      )}

      {/* Gameplay Working Dual Headlight SpotLights + Volumetric Rain Cones */}
      {enableGameplaySystems &&
        leftHeadlightRef &&
        rightHeadlightRef &&
        leftTargetRef &&
        rightTargetRef && (
          <group name="Gameplay-Headlight-Rigs">
            <spotLight
              ref={leftHeadlightRef}
              position={[-lampLayout.lampX, lampLayout.lampY, lampLayout.noseZ]}
              angle={0.56}
              penumbra={0.58}
              intensity={0}
              distance={68}
              decay={1.45}
              color="#fff2d6"
            />
            <object3D
              ref={leftTargetRef}
              position={[-lampLayout.lampX * 0.7, -0.35, lampLayout.noseZ - 26]}
            />

            <spotLight
              ref={rightHeadlightRef}
              position={[lampLayout.lampX, lampLayout.lampY, lampLayout.noseZ]}
              angle={0.56}
              penumbra={0.58}
              intensity={0}
              distance={68}
              decay={1.45}
              color="#fff2d6"
            />
            <object3D
              ref={rightTargetRef}
              position={[lampLayout.lampX * 0.7, -0.35, lampLayout.noseZ - 26]}
            />

            {leftBeamMat && rightBeamMat && (
              <>
                <mesh
                  position={[-lampLayout.lampX, lampLayout.lampY - 0.14, lampLayout.noseZ - 4.5]}
                  rotation={[Math.PI * 0.5 + 0.06, 0, 0]}
                  material={leftBeamMat}
                >
                  <coneGeometry args={[1.25, 9.0, 14, 1, true]} />
                </mesh>
                {!vehicleCfg.isBike && (
                  <mesh
                    position={[lampLayout.lampX, lampLayout.lampY - 0.14, lampLayout.noseZ - 4.5]}
                    rotation={[Math.PI * 0.5 + 0.06, 0, 0]}
                    material={rightBeamMat}
                  >
                    <coneGeometry args={[1.25, 9.0, 14, 1, true]} />
                  </mesh>
                )}
              </>
            )}
          </group>
        )}
    </group>
  );
}

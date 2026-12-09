import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { WindshieldSystem, type WindshieldHandle } from './WindshieldSystem';
import type { VehicleConfig } from '../../physics/vehicleConfig';
import { useGameStore } from '../../store/useGameStore';

interface VehicleExteriorAssemblyProps {
  vehicleCfg: VehicleConfig;
  leftHeadlightMat: THREE.MeshStandardMaterial;
  rightHeadlightMat: THREE.MeshStandardMaterial;
  roofBarMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  leftIndicatorMat: THREE.MeshStandardMaterial;
  rightIndicatorMat: THREE.MeshStandardMaterial;
  leftBeamMat: THREE.MeshBasicMaterial;
  rightBeamMat: THREE.MeshBasicMaterial;
  bodyDamageOverlayRef: React.RefObject<THREE.Group | null>;
  frontBumperRef: React.RefObject<THREE.Group | null>;
  windshieldRef: React.RefObject<WindshieldHandle | null>;
  leftHeadlightRef: React.RefObject<THREE.SpotLight | null>;
  rightHeadlightRef: React.RefObject<THREE.SpotLight | null>;
  leftTargetRef: React.RefObject<THREE.Object3D | null>;
  rightTargetRef: React.RefObject<THREE.Object3D | null>;
  paintHex: string;
  paintRoughness: number;
  paintMetalness: number;
  decalHex: string;
  showBullbarTrim: boolean;
}

/**
 * Photorealistic multi-part 3D exteriors for all 6 commercial / utility vehicles:
 * - Wayanad 4x4 Pickup (pickup_truck)
 * - Kuttanad Farm Tractor (tractor)
 * - Kochi 4x4 Flatbed (flatbed_truck)
 * - Ghats Recovery Truck (recovery_truck)
 * - Sahya Log Transport (log_truck)
 * - Malabar Heavy Cargo (cargo_truck)
 *
 * Every exterior wraps cleanly around the hollow RHD cabin envelope (x: ±0.76, z: -0.48..+0.58)
 * and mounts the live WindshieldSystem + spotlights + indicators so Cockpit View and all
 * driving systems remain 100% unobstructed and functional.
 */
export function VehicleExteriorAssembly({
  vehicleCfg,
  leftHeadlightMat,
  rightHeadlightMat,
  roofBarMat,
  brakeLightMat,
  reverseLightMat,
  leftIndicatorMat,
  rightIndicatorMat,
  leftBeamMat,
  rightBeamMat,
  bodyDamageOverlayRef,
  frontBumperRef,
  windshieldRef,
  leftHeadlightRef,
  rightHeadlightRef,
  leftTargetRef,
  rightTargetRef,
  paintHex,
  paintRoughness,
  paintMetalness,
  decalHex,
  showBullbarTrim,
}: VehicleExteriorAssemblyProps) {
  const cat = vehicleCfg.category;
  const beaconLeftMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const beaconRightMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const leftWindowRef = useRef<THREE.Group>(null);
  const rightWindowRef = useRef<THREE.Group>(null);

  const isHeavyTruck =
    cat === 'flatbed_truck' ||
    cat === 'recovery_truck' ||
    cat === 'log_truck' ||
    cat === 'cargo_truck';
  const isTractor = cat === 'tractor';
  const isPickup = cat === 'pickup_truck';

  // Shared calibrated automotive PBR materials
  const mats = useMemo(() => {
    return {
      bodyPaint: new THREE.MeshPhysicalMaterial({
        color: paintHex,
        roughness: paintRoughness,
        metalness: paintMetalness,
        clearcoat: 0.84,
        clearcoatRoughness: 0.16,
      }),
      accentPaint: new THREE.MeshPhysicalMaterial({
        color: decalHex,
        roughness: 0.32,
        metalness: 0.25,
        clearcoat: 0.65,
      }),
      goldTrim: new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        roughness: 0.28,
        metalness: 0.65,
      }),
      safetyYellow: new THREE.MeshStandardMaterial({
        color: '#eab308',
        roughness: 0.38,
        metalness: 0.24,
      }),
      safetyRed: new THREE.MeshStandardMaterial({
        color: '#dc2626',
        roughness: 0.38,
        metalness: 0.35,
      }),
      chassisSteel: new THREE.MeshStandardMaterial({
        color: '#181c23',
        roughness: 0.56,
        metalness: 0.78,
      }),
      castIron: new THREE.MeshStandardMaterial({
        color: '#1c2026',
        roughness: 0.78,
        metalness: 0.62,
      }),
      mattePlastic: new THREE.MeshStandardMaterial({
        color: '#14171c',
        roughness: 0.88,
        metalness: 0.1,
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: '#0f1115',
        roughness: 0.95,
        metalness: 0.04,
      }),
      brushedAluminum: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        roughness: 0.28,
        metalness: 0.88,
      }),
      containerWall: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.42,
        metalness: 0.48,
      }),
      chrome: new THREE.MeshStandardMaterial({
        color: '#f1f5f9',
        roughness: 0.08,
        metalness: 0.98,
      }),
      timberDeck: new THREE.MeshStandardMaterial({
        color: '#6b4423',
        roughness: 0.86,
        metalness: 0.06,
      }),
      sideGlass: new THREE.MeshPhysicalMaterial({
        color: '#6b8fa3',
        roughness: 0.06,
        metalness: 0.14,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
      mirrorGlass: new THREE.MeshStandardMaterial({
        color: '#dbe7f0',
        roughness: 0.04,
        metalness: 0.98,
      }),
      amberMarker: new THREE.MeshStandardMaterial({
        color: '#f59e0b',
        emissive: '#f59e0b',
        emissiveIntensity: 1.5,
        roughness: 0.25,
      }),
      whiteStripe: new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        roughness: 0.35,
      }),
    };
  }, []);

  useEffect(() => {
    mats.bodyPaint.color.set(paintHex);
    mats.bodyPaint.roughness = paintRoughness;
    mats.bodyPaint.metalness = paintMetalness;
    mats.accentPaint.color.set(decalHex);
  }, [mats, paintHex, paintRoughness, paintMetalness, decalHex]);

  // Sculpted extruded geometries for tractor curved mudguards & pickup tapered hood
  const { tractorFenderGeo, pickupBonnetGeo } = useMemo(() => {
    const fenderShape = new THREE.Shape();
    fenderShape.absarc(0, 0, 0.7, 0.12, Math.PI - 0.12, false);
    fenderShape.absarc(0, 0, 0.62, Math.PI - 0.12, 0.12, true);
    fenderShape.closePath();
    const tFender = new THREE.ExtrudeGeometry(fenderShape, {
      depth: 0.48,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    tFender.rotateY(Math.PI / 2);

    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(-0.78, 0);
    hoodShape.lineTo(0.78, 0);
    hoodShape.lineTo(0.7, 1.48);
    hoodShape.lineTo(-0.7, 1.48);
    hoodShape.closePath();
    const pBonnet = new THREE.ExtrudeGeometry(hoodShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 3,
    });
    pBonnet.rotateX(-Math.PI / 2);
    pBonnet.translate(0, 0.64, -0.5);

    return { tractorFenderGeo: tFender, pickupBonnetGeo: pBonnet };
  }, []);

  useEffect(() => {
    return () => {
      tractorFenderGeo.dispose();
      pickupBonnetGeo.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [tractorFenderGeo, pickupBonnetGeo, mats]);

  // Animate emergency strobe beacons on Ghats Recovery Truck + animated cab side windows
  useFrame(({ clock }) => {
    const { leftWindowOpen, rightWindowOpen } = useGameStore.getState();
    const baseY = isHeavyTruck ? 1.0 : 0.99;
    const travel = isHeavyTruck ? 0.46 : 0.44;
    if (leftWindowRef.current) {
      leftWindowRef.current.position.y = baseY - leftWindowOpen * travel;
    }
    if (rightWindowRef.current) {
      rightWindowRef.current.position.y = baseY - rightWindowOpen * travel;
    }

    if (cat !== 'recovery_truck') return;
    const t = clock.getElapsedTime() * 12;
    if (beaconLeftMatRef.current) {
      beaconLeftMatRef.current.emissiveIntensity = Math.sin(t) > 0 ? 4.4 : 0.25;
    }
    if (beaconRightMatRef.current) {
      beaconRightMatRef.current.emissiveIntensity = Math.sin(t + Math.PI) > 0 ? 4.4 : 0.25;
    }
  });

  // Dynamic headlight & chassis dimensions per vehicle class
  const frontZ = isTractor ? -1.68 : isPickup ? -2.02 : -1.94;
  const rearZ =
    cat === 'cargo_truck'
      ? 2.74
      : cat === 'log_truck'
        ? 2.68
        : cat === 'flatbed_truck'
          ? 2.58
          : cat === 'recovery_truck'
            ? 2.5
            : isPickup
              ? 2.26
              : 1.72;
  const chassisHalfLen = (rearZ - frontZ) * 0.5;
  const chassisCenterZ = (rearZ + frontZ) * 0.5;
  const headlightX = isTractor ? 0.54 : isHeavyTruck ? 0.72 : 0.64;
  const headlightY = isTractor ? 0.66 : isHeavyTruck ? 0.34 : 0.47;
  const headlightZ = isTractor ? -1.56 : frontZ - 0.03;

  return (
    <group name={`Vehicle-Exterior-${cat}`}>
      {/* === 1. HEAVY LADDER FRAME, AXLES & DRIVETRAIN UNDERBODY === */}
      <group name="Heavy-Underbody">
        {[-0.46, 0.46].map((rx, idx) => (
          <mesh
            key={`frame-rail-${idx}`}
            position={[rx, -0.02, chassisCenterZ]}
            material={mats.chassisSteel}
            castShadow
          >
            <boxGeometry args={[isHeavyTruck ? 0.13 : 0.1, isHeavyTruck ? 0.19 : 0.15, chassisHalfLen * 1.92]} />
          </mesh>
        ))}
        {/* Frame crossmembers */}
        {[-1.4, -0.45, 0.55, 1.45, rearZ - 0.22].map((cz, i) => (
          <mesh key={`xmem-${i}`} position={[0, -0.02, cz]} material={mats.chassisSteel}>
            <boxGeometry args={[1.04, 0.1, 0.11]} />
          </mesh>
        ))}
        {/* Front & Rear Heavy Solid Axles + Differentials */}
        {[vehicleCfg.wheels[0].anchor[2], vehicleCfg.wheels[2].anchor[2]].map((az, i) => (
          <group key={`axle-${i}`} position={[0, -0.22, az]}>
            <mesh rotation={[0, 0, Math.PI / 2]} material={mats.castIron}>
              <cylinderGeometry args={[0.055, 0.055, Math.abs(vehicleCfg.wheels[i * 2].anchor[0]) * 1.85, 10]} />
            </mesh>
            <mesh position={[i === 0 ? 0.12 : -0.08, 0, 0]} material={mats.castIron}>
              <sphereGeometry args={[0.145, 12, 10]} />
            </mesh>
          </group>
        ))}
        {/* Central Driveshafts */}
        <mesh position={[0.04, -0.12, -0.78]} rotation={[Math.PI / 2 - 0.1, 0, 0]} material={mats.brushedAluminum}>
          <cylinderGeometry args={[0.032, 0.032, 1.25, 8]} />
        </mesh>
        <mesh position={[-0.04, -0.12, 0.78]} rotation={[Math.PI / 2 + 0.1, 0, 0]} material={mats.brushedAluminum}>
          <cylinderGeometry args={[0.032, 0.032, 1.45, 8]} />
        </mesh>
      </group>

      {/* === 2. INTEGRATED WINDSHIELD WITH RAIN, MUD, FOG & WORKING WIPERS === */}
      <WindshieldSystem ref={windshieldRef} />

      {/* ========================================================================
          VEHICLE 2: WAYANAD 4x4 PICKUP (Extended Double-Cab Estate Pickup)
         ======================================================================== */}
      {isPickup && (
        <group name="Wayanad-Pickup-Body">
          {/* Engine Bay & Sculpted Tapered Pickup Bonnet */}
          <mesh position={[0, 0.37, -1.25]} material={mats.bodyPaint} castShadow receiveShadow>
            <boxGeometry args={[1.64, 0.55, 1.52]} />
          </mesh>
          <mesh geometry={pickupBonnetGeo} material={mats.bodyPaint} castShadow receiveShadow />
          {/* Raised Power Hood Scoop */}
          <mesh position={[0, 0.76, -1.16]} material={mats.bodyPaint} castShadow>
            <boxGeometry args={[0.64, 0.07, 0.88]} />
          </mesh>
          <mesh position={[0, 0.76, -1.61]} material={mats.mattePlastic}>
            <boxGeometry args={[0.52, 0.05, 0.04]} />
          </mesh>
          {/* Pickup Chrome Twin-Bar Grille */}
          <mesh position={[0, 0.46, -2.015]} material={mats.rubber}>
            <boxGeometry args={[1.04, 0.38, 0.03]} />
          </mesh>
          {[-0.1, 0.02, 0.14].map((gy, i) => (
            <mesh key={`p-bar-${i}`} position={[0, 0.44 + gy, -2.035]} material={mats.chrome}>
              <boxGeometry args={[0.98, 0.038, 0.025]} />
            </mesh>
          ))}
          <mesh position={[0, 0.46, -2.048]} material={mats.accentPaint}>
            <boxGeometry args={[0.24, 0.07, 0.02]} />
          </mesh>

          {/* Hollow Cabin Sides, Doors, Cab Back Wall & Roof */}
          {[-1, 1].map((side) => (
            <group key={`pk-side-${side}`}>
              {/* Rocker sill & side running board */}
              <mesh position={[side * 0.82, 0.17, 0.14]} material={mats.bodyPaint} castShadow>
                <boxGeometry args={[0.1, 0.18, 1.48]} />
              </mesh>
              <mesh position={[side * 0.92, 0.06, 0.06]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[0.16, 0.045, 1.54]} />
              </mesh>
              {/* Front door outer skin & recessed handle */}
              <mesh position={[side * 0.83, 0.47, 0.08]} material={mats.bodyPaint} castShadow receiveShadow>
                <boxGeometry args={[0.09, 0.45, 1.06]} />
              </mesh>
              <mesh position={[side * 0.88, 0.59, 0.42]} material={mats.chrome}>
                <boxGeometry args={[0.026, 0.036, 0.14]} />
              </mesh>
              {/* Beltline plantation decal stripe */}
              <mesh position={[side * 0.88, 0.33, 0.42]} material={mats.accentPaint}>
                <boxGeometry args={[0.012, 0.055, 3.55]} />
              </mesh>
              {/* B-pillar */}
              <mesh position={[side * 0.78, 1.0, 0.62]} material={mats.bodyPaint} castShadow>
                <boxGeometry args={[0.11, 0.68, 0.14]} />
              </mesh>
              {/* Animated Side Window Glass */}
              <group
                ref={side < 0 ? leftWindowRef : rightWindowRef}
                position={[side * 0.79, 0.99, 0.06]}
              >
                <mesh material={mats.sideGlass} renderOrder={3}>
                  <boxGeometry args={[0.018, 0.48, 0.92]} />
                </mesh>
                <mesh position={[0, 0.242, 0]} material={mats.chrome}>
                  <boxGeometry args={[0.022, 0.01, 0.92]} />
                </mesh>
              </group>
              {/* Heavy Flared Wheel Arches (Front & Rear) */}
              {[-1.38, 1.42].map((wz, wi) => (
                <group key={`pk-arch-${wi}`}>
                  <mesh position={[side * 0.88, 0.54, wz]} material={mats.mattePlastic} castShadow>
                    <boxGeometry args={[0.14, 0.1, 0.96]} />
                  </mesh>
                  <mesh position={[side * 0.85, 0.09, wz + 0.52]} rotation={[0.08, 0, 0]} material={mats.rubber}>
                    <boxGeometry args={[0.3, 0.34, 0.024]} />
                  </mesh>
                </group>
              ))}
              {/* Wing Mirror */}
              <group position={[side * 0.86, 0.89, -0.3]} rotation={[0, side * -0.2, 0]}>
                <mesh position={[side * 0.11, 0, 0]} material={mats.mattePlastic} castShadow>
                  <boxGeometry args={[0.16, 0.22, 0.065]} />
                </mesh>
                <mesh position={[side * 0.11, 0, 0.036]} material={mats.mirrorGlass}>
                  <planeGeometry args={[0.135, 0.19]} />
                </mesh>
              </group>
            </group>
          ))}

          {/* Pickup Cab Back Wall (with rear glass) & Roof */}
          <mesh position={[0, 0.44, 0.68]} material={mats.bodyPaint} castShadow>
            <boxGeometry args={[1.64, 0.58, 0.1]} />
          </mesh>
          <mesh position={[0, 1.02, 0.68]} material={mats.sideGlass} renderOrder={3}>
            <boxGeometry args={[1.32, 0.46, 0.025]} />
          </mesh>
          <mesh position={[0, 1.33, 0.14]} material={mats.bodyPaint} castShadow receiveShadow>
            <boxGeometry args={[1.66, 0.08, 1.24]} />
          </mesh>

          {/* Open Corrugated Steel Pickup Cargo Bed (z = 0.72..2.24) */}
          <group name="Pickup-Cargo-Bed">
            {/* Corrugated dark bedliner floor */}
            <mesh position={[0, 0.34, 1.48]} material={mats.mattePlastic} receiveShadow castShadow>
              <boxGeometry args={[1.64, 0.12, 1.54]} />
            </mesh>
            {/* Left & Right Sculpted Pickup Bed Quarter Panels */}
            {[-0.82, 0.82].map((bx, i) => (
              <group key={`bedside-${i}`}>
                <mesh position={[bx, 0.55, 1.48]} material={mats.bodyPaint} castShadow receiveShadow>
                  <boxGeometry args={[0.12, 0.54, 1.54]} />
                </mesh>
                {/* Black top bed-rail cap */}
                <mesh position={[bx, 0.83, 1.48]} material={mats.mattePlastic}>
                  <boxGeometry args={[0.13, 0.035, 1.55]} />
                </mesh>
                {/* Inner wheelhouse arch cover */}
                <mesh position={[bx * 0.82, 0.48, 1.42]} material={mats.mattePlastic}>
                  <boxGeometry args={[0.24, 0.2, 0.76]} />
                </mesh>
              </group>
            ))}
            {/* Front Bed Bulkhead */}
            <mesh position={[0, 0.58, 0.74]} material={mats.mattePlastic}>
              <boxGeometry args={[1.56, 0.48, 0.06]} />
            </mesh>
            {/* Rear Drop Tailgate + Chrome Handle + License Plate */}
            <mesh position={[0, 0.55, 2.22]} material={mats.bodyPaint} castShadow receiveShadow>
              <boxGeometry args={[1.58, 0.54, 0.09]} />
            </mesh>
            <mesh position={[0, 0.72, 2.275]} material={mats.chrome}>
              <boxGeometry args={[0.22, 0.045, 0.03]} />
            </mesh>
            <mesh position={[0, 0.19, 2.34]} material={mats.whiteStripe}>
              <boxGeometry args={[0.34, 0.09, 0.015]} />
            </mesh>
            {/* Chrome Sports Roll Bar Behind Cab + Dual Rally Spotlights */}
            {[-0.74, 0.74].map((rx, i) => (
              <group key={`rollbar-${i}`}>
                <mesh position={[rx, 1.14, 0.86]} material={mats.chrome} castShadow>
                  <cylinderGeometry args={[0.036, 0.036, 0.66, 12]} />
                </mesh>
                <mesh position={[rx, 1.12, 1.16]} rotation={[0.55, 0, 0]} material={mats.chrome} castShadow>
                  <cylinderGeometry args={[0.032, 0.032, 0.72, 10]} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 1.46, 0.86]} rotation={[0, 0, Math.PI / 2]} material={mats.chrome} castShadow>
              <cylinderGeometry args={[0.036, 0.036, 1.5, 12]} />
            </mesh>
            {[-0.36, 0.36].map((lx, i) => (
              <group key={`rally-${i}`} position={[lx, 1.56, 0.84]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chassisSteel}>
                  <cylinderGeometry args={[0.085, 0.07, 0.09, 14]} />
                </mesh>
                <mesh position={[0, 0, -0.048]} rotation={[Math.PI / 2, 0, 0]} material={roofBarMat}>
                  <cylinderGeometry args={[0.072, 0.072, 0.018, 14]} />
                </mesh>
              </group>
            ))}
          </group>

          {/* Heavy Front Bullbar Bumper */}
          <group ref={frontBumperRef} name="Pickup-Front-Bumper">
            <mesh position={[0, 0.18, -2.08]} material={mats.chassisSteel} castShadow>
              <boxGeometry args={[1.82, 0.22, 0.2]} />
            </mesh>
            <mesh position={[0, 0.48, -2.12]} rotation={[0, 0, Math.PI / 2]} material={mats.chrome} castShadow>
              <cylinderGeometry args={[0.035, 0.035, 1.24, 12]} />
            </mesh>
            {[-0.58, 0.58].map((bx, i) => (
              <mesh key={`pb-${i}`} position={[bx, 0.34, -2.12]} material={mats.chrome} castShadow>
                <cylinderGeometry args={[0.034, 0.034, 0.3, 10]} />
              </mesh>
            ))}
            <mesh position={[0, 0.02, -1.92]} rotation={[0.42, 0, 0]} material={mats.brushedAluminum}>
              <boxGeometry args={[0.96, 0.045, 0.48]} />
            </mesh>
            {[-0.44, 0.44].map((sx, i) => (
              <mesh key={`psh-${i}`} position={[sx, 0.12, -2.2]} material={mats.accentPaint}>
                <torusGeometry args={[0.055, 0.02, 8, 14]} />
              </mesh>
            ))}
          </group>

          {/* Rear Steel Step Bumper */}
          <mesh position={[0, 0.18, 2.3]} material={mats.chassisSteel} castShadow>
            <boxGeometry args={[1.82, 0.19, 0.18]} />
          </mesh>
        </group>
      )}

      {/* ========================================================================
          VEHICLE 3: KUTTANAD FARM TRACTOR (Authentic Kerala 4WD Mud Tractor)
         ======================================================================== */}
      {isTractor && (
        <group name="Kuttanad-Tractor-Body">
          {/* Narrow Tapered Engine Hood & Exposed Dark Cast-Iron Engine Block */}
          <mesh position={[0, 0.56, -1.08]} material={mats.bodyPaint} castShadow receiveShadow>
            <boxGeometry args={[0.76, 0.52, 1.22]} />
          </mesh>
          {/* Rounded Upper Hood Spine */}
          <mesh position={[0, 0.83, -1.08]} rotation={[Math.PI / 2, 0, 0]} material={mats.bodyPaint} castShadow>
            <cylinderGeometry args={[0.36, 0.38, 1.22, 16, 1, false, -Math.PI / 2, Math.PI]} />
          </mesh>
          {/* Exposed Cast-Iron Engine Sump, Alternator & Hydraulic Steering Cylinder */}
          <mesh position={[0, 0.18, -0.96]} material={mats.castIron} castShadow>
            <boxGeometry args={[0.62, 0.36, 1.18]} />
          </mesh>
          {/* Side Perforated Black Radiator Cooling Mesh Panels */}
          {[-0.388, 0.388].map((rx, i) => (
            <group key={`t-rad-${i}`}>
              <mesh position={[rx, 0.56, -1.25]} material={mats.mattePlastic}>
                <boxGeometry args={[0.02, 0.34, 0.68]} />
              </mesh>
              <mesh position={[rx, 0.72, -1.08]} material={mats.whiteStripe}>
                <boxGeometry args={[0.015, 0.055, 0.98]} />
              </mesh>
            </group>
          ))}
          {/* Front Tractor Grille Screen & Cast-Iron Counterweight Ballast Stack */}
          <mesh position={[0, 0.54, -1.695]} material={mats.mattePlastic}>
            <boxGeometry args={[0.68, 0.48, 0.04]} />
          </mesh>
          <mesh position={[0, 0.74, -1.71]} material={mats.chrome}>
            <boxGeometry args={[0.36, 0.06, 0.02]} />
          </mesh>
          {/* Heavy Front Cast-Iron Suitcase Counterweights (Bumper Ref) */}
          <group ref={frontBumperRef} name="Tractor-Front-Weights">
            <mesh position={[0, 0.22, -1.78]} material={mats.castIron} castShadow>
              <boxGeometry args={[0.88, 0.34, 0.24]} />
            </mesh>
            {[-0.3, -0.15, 0, 0.15, 0.3].map((wx, i) => (
              <mesh key={`wt-${i}`} position={[wx, 0.24, -1.91]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[0.11, 0.36, 0.14]} />
              </mesh>
            ))}
            <mesh position={[0, 0.18, -2.0]} material={mats.safetyYellow}>
              <boxGeometry args={[0.14, 0.08, 0.08]} />
            </mesh>
          </group>

          {/* Tall Vertical Tractor Exhaust Muffler Stack (Left) + Air Pre-Cleaner Intake (Right) */}
          <group position={[-0.48, 0.96, -1.16]}>
            <mesh material={mats.castIron} castShadow>
              <cylinderGeometry args={[0.068, 0.068, 0.52, 12]} />
            </mesh>
            <mesh position={[0, 0.42, 0]} material={mats.chrome} castShadow>
              <cylinderGeometry args={[0.04, 0.045, 0.58, 12]} />
            </mesh>
            {/* Hinged Rain Flapper Cap */}
            <mesh position={[0, 0.73, -0.02]} rotation={[0.25, 0, 0]} material={mats.chrome}>
              <cylinderGeometry args={[0.055, 0.055, 0.018, 10]} />
            </mesh>
          </group>
          <group position={[0.45, 1.04, -1.06]}>
            <mesh material={mats.mattePlastic} castShadow>
              <cylinderGeometry args={[0.036, 0.038, 0.62, 10]} />
            </mesh>
            <mesh position={[0, 0.34, 0]} material={mats.mattePlastic} castShadow>
              <cylinderGeometry args={[0.11, 0.09, 0.14, 12]} />
            </mesh>
          </group>

          {/* Side Stalk Brackets for Twin Round Tractor Headlamps */}
          {[-1, 1].map((side) => (
            <mesh
              key={`hl-stalk-${side}`}
              position={[side * 0.44, 0.66, -1.56]}
              rotation={[0, 0, Math.PI / 2]}
              material={mats.chassisSteel}
            >
              <cylinderGeometry args={[0.02, 0.02, 0.22, 8]} />
            </mesh>
          ))}

          {/* High Sweeping Curved Steel Rear Tractor Mudguards + Grab Handles */}
          {[-1, 1].map((side) => (
            <group key={`t-fender-${side}`}>
              <mesh
                geometry={tractorFenderGeo}
                position={[side < 0 ? -1.14 : 0.66, 0.08, 1.18]}
                material={mats.bodyPaint}
                castShadow
                receiveShadow
              />
              {/* Mudguard top grab rail */}
              <mesh
                position={[side * 0.88, 0.82, 1.18]}
                rotation={[Math.PI / 2, 0, 0]}
                material={mats.chassisSteel}
              >
                <cylinderGeometry args={[0.018, 0.018, 0.74, 8]} />
              </mesh>
              {/* Side Boarding Step Stirrups */}
              <mesh position={[side * 0.72, 0.04, 0.12]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[0.24, 0.04, 0.48]} />
              </mesh>
              {/* Tractor Rear Fender Amber Marker / Mudflap */}
              <mesh position={[side * 0.88, 0.12, 1.72]} rotation={[0.12, 0, 0]} material={mats.rubber}>
                <boxGeometry args={[0.42, 0.36, 0.025]} />
              </mesh>
              {/* Side Mirrors on Front ROPS Uprights */}
              <group position={[side * 0.82, 1.02, -0.32]} rotation={[0, side * -0.22, 0]}>
                <mesh position={[side * 0.1, 0, 0]} material={mats.mattePlastic} castShadow>
                  <boxGeometry args={[0.14, 0.22, 0.05]} />
                </mesh>
                <mesh position={[side * 0.1, 0, 0.028]} material={mats.mirrorGlass}>
                  <planeGeometry args={[0.12, 0.19]} />
                </mesh>
              </group>
            </group>
          ))}

          {/* Open 4-Post Agricultural ROPS Safety Roll-Cage + Sun Canopy Roof */}
          {[
            [-0.75, 0.86, 0.72],
            [0.75, 0.86, 0.72],
          ].map(([px, py, pz], i) => (
            <mesh key={`rops-${i}`} position={[px, py, pz]} material={mats.chassisSteel} castShadow>
              <boxGeometry args={[0.085, 1.12, 0.085]} />
            </mesh>
          ))}
          {[-0.75, 0.75].map((rx, i) => (
            <mesh key={`rops-rail-${i}`} position={[rx, 1.38, 0.14]} material={mats.chassisSteel} castShadow>
              <boxGeometry args={[0.07, 0.065, 1.32]} />
            </mesh>
          ))}
          {/* Corrugated Tractor Sun Canopy Roof */}
          <mesh position={[0, 1.44, 0.16]} material={mats.bodyPaint} castShadow receiveShadow>
            <boxGeometry args={[1.66, 0.07, 1.46]} />
          </mesh>
          {/* Rear Work Lights under Canopy */}
          {[-0.45, 0.45].map((wx, i) => (
            <mesh key={`t-work-${i}`} position={[wx, 1.37, 0.86]} material={roofBarMat}>
              <boxGeometry args={[0.14, 0.08, 0.06]} />
            </mesh>
          ))}

          {/* Rear Cast-Iron 3-Point Hydraulic Hitch & Drawbar Assembly */}
          <group position={[0, 0.22, 1.62]}>
            <mesh material={mats.castIron} castShadow>
              <boxGeometry args={[0.92, 0.42, 0.34]} />
            </mesh>
            {[-0.36, 0.36].map((hx, i) => (
              <mesh key={`hitch-arm-${i}`} position={[hx, -0.1, 0.28]} rotation={[0.12, 0, 0]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[0.08, 0.09, 0.62]} />
              </mesh>
            ))}
            <mesh position={[0, 0.18, 0.22]} rotation={[0.35, 0, 0]} material={mats.brushedAluminum}>
              <cylinderGeometry args={[0.032, 0.032, 0.48, 8]} />
            </mesh>
            {/* Slow-Moving Vehicle Reflective Warning Triangle */}
            <mesh position={[0, 0.56, 0.05]} material={mats.safetyRed}>
              <coneGeometry args={[0.2, 0.26, 3]} />
            </mesh>
          </group>
        </group>
      )}

      {/* ========================================================================
          VEHICLES 4, 5, 6, 7: HEAVY COMMERCIAL CAB-OVER-ENGINE (COE) TRUCK CAB
          Shared authentic Indian commercial truck cabin + unique rear superstructures
         ======================================================================== */}
      {isHeavyTruck && (
        <group name="Heavy-Commercial-COE-Cab">
          {/* Lower Front Cab Nose & Heavy Radiator Grille (below windshield line y <= 0.66!) */}
          <mesh position={[0, 0.36, -1.24]} material={mats.bodyPaint} castShadow receiveShadow>
            <boxGeometry args={[1.82, 0.58, 1.42]} />
          </mesh>
          {/* Flat Forward Cab Nose Panel */}
          <mesh position={[0, 0.38, -1.94]} material={mats.bodyPaint} castShadow>
            <boxGeometry args={[1.84, 0.58, 0.08]} />
          </mesh>
          {/* Wide Commercial Slatted Radiator Grille */}
          <mesh position={[0, 0.41, -1.985]} material={mats.mattePlastic}>
            <boxGeometry args={[1.28, 0.38, 0.03]} />
          </mesh>
          {[-0.12, -0.04, 0.04, 0.12].map((gy, i) => (
            <mesh
              key={`c-slat-${i}`}
              position={[0, 0.41 + gy, -2.005]}
              material={cat === 'cargo_truck' ? mats.goldTrim : mats.chrome}
            >
              <boxGeometry args={[1.22, 0.026, 0.02]} />
            </mesh>
          ))}
          {/* Center Commercial Truck Badge */}
          <mesh position={[0, 0.64, -1.99]} material={mats.chrome}>
            <boxGeometry args={[0.38, 0.055, 0.02]} />
          </mesh>
          {/* Flat Bonnet Deck Ahead of Windshield (clear sightline!) */}
          <mesh position={[0, 0.67, -1.22]} material={mats.bodyPaint} castShadow receiveShadow>
            <boxGeometry args={[1.8, 0.06, 1.44]} />
          </mesh>

          {/* Left & Right Commercial Cab Doors, Boarding Steps, Tall Mirrors & Rear Cab Pillars */}
          {[-1, 1].map((side) => (
            <group key={`coe-side-${side}`}>
              {/* Cab Lower Door Skin */}
              <mesh position={[side * 0.88, 0.44, 0.06]} material={mats.bodyPaint} castShadow receiveShadow>
                <boxGeometry args={[0.1, 0.54, 1.12]} />
              </mesh>
              {/* Recessed Boarding Steps */}
              <mesh position={[side * 0.94, 0.06, -0.04]} material={mats.brushedAluminum} castShadow>
                <boxGeometry args={[0.14, 0.04, 0.58]} />
              </mesh>
              <mesh position={[side * 0.92, -0.09, -0.04]} material={mats.chassisSteel}>
                <boxGeometry args={[0.14, 0.035, 0.52]} />
              </mesh>
              {/* Door Handle & Kerala Highway Side Stripe */}
              <mesh position={[side * 0.935, 0.54, 0.42]} material={mats.chrome}>
                <boxGeometry args={[0.025, 0.04, 0.14]} />
              </mesh>
              <mesh
                position={[side * 0.935, 0.34, -0.45]}
                material={cat === 'cargo_truck' ? mats.goldTrim : mats.accentPaint}
              >
                <boxGeometry args={[0.014, 0.065, 2.24]} />
              </mesh>
              {/* Heavy Rear Cab B-Pillar */}
              <mesh position={[side * 0.84, 1.04, 0.6]} material={mats.bodyPaint} castShadow>
                <boxGeometry args={[0.14, 0.72, 0.18]} />
              </mesh>
              {/* Animated Commercial Side Door Glass */}
              <group
                ref={side < 0 ? leftWindowRef : rightWindowRef}
                position={[side * 0.85, 1.0, 0.06]}
              >
                <mesh material={mats.sideGlass} renderOrder={3}>
                  <boxGeometry args={[0.02, 0.52, 0.96]} />
                </mesh>
                <mesh position={[0, 0.262, 0]} material={mats.chrome}>
                  <boxGeometry args={[0.024, 0.01, 0.96]} />
                </mesh>
              </group>
              {/* Wide Front Fender Arch Flare */}
              <mesh position={[side * 0.95, 0.5, vehicleCfg.wheels[0].anchor[2]]} material={mats.mattePlastic} castShadow>
                <boxGeometry args={[0.16, 0.1, 1.06]} />
              </mesh>
              {/* Tall Commercial Truck Side Mirror on Tubular Bracket */}
              <group position={[side * 0.92, 0.95, -0.34]} rotation={[0, side * -0.18, 0]}>
                <mesh position={[side * 0.12, 0.14, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.chrome}>
                  <cylinderGeometry args={[0.015, 0.015, 0.24, 8]} />
                </mesh>
                <mesh position={[side * 0.12, -0.14, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.chrome}>
                  <cylinderGeometry args={[0.015, 0.015, 0.24, 8]} />
                </mesh>
                <mesh position={[side * 0.23, 0, 0.01]} material={mats.mattePlastic} castShadow>
                  <boxGeometry args={[0.16, 0.36, 0.06]} />
                </mesh>
                <mesh position={[side * 0.23, 0, 0.044]} material={mats.mirrorGlass}>
                  <planeGeometry args={[0.135, 0.32]} />
                </mesh>
              </group>
            </group>
          ))}

          {/* Heavy Cab Rear Bulkhead Wall, Rear Cab Window & High Cab Roof */}
          <mesh position={[0, 0.46, 0.66]} material={mats.bodyPaint} castShadow>
            <boxGeometry args={[1.82, 0.62, 0.12]} />
          </mesh>
          <mesh position={[0, 1.04, 0.66]} material={mats.sideGlass} renderOrder={3}>
            <boxGeometry args={[1.38, 0.44, 0.025]} />
          </mesh>
          <mesh position={[0, 1.38, 0.12]} material={mats.bodyPaint} castShadow receiveShadow>
            <boxGeometry args={[1.84, 0.1, 1.28]} />
          </mesh>
          {/* Overhead Sun Visor + 3 Amber Cab Roof Marker Lights */}
          <mesh position={[0, 1.36, -0.58]} rotation={[0.25, 0, 0]} material={mats.mattePlastic} castShadow>
            <boxGeometry args={[1.74, 0.05, 0.28]} />
          </mesh>
          {[-0.56, 0, 0.56].map((mx, i) => (
            <mesh key={`cab-mk-${i}`} position={[mx, 1.45, -0.44]} material={mats.amberMarker}>
              <boxGeometry args={[0.11, 0.045, 0.06]} />
            </mesh>
          ))}

          {/* Underbody Cylindrical Aluminum Diesel Fuel Tank (Left) & Air-Brake Tanks (Right) */}
          <mesh position={[-0.82, 0.08, 0.88]} rotation={[Math.PI / 2, 0, 0]} material={mats.brushedAluminum} castShadow>
            <cylinderGeometry args={[0.22, 0.22, 0.84, 16]} />
          </mesh>
          <mesh position={[0.78, 0.12, 0.86]} rotation={[Math.PI / 2, 0, 0]} material={mats.chassisSteel} castShadow>
            <cylinderGeometry args={[0.12, 0.12, 0.68, 12]} />
          </mesh>
          <mesh position={[0.78, -0.05, 0.86]} rotation={[Math.PI / 2, 0, 0]} material={mats.chassisSteel}>
            <cylinderGeometry args={[0.12, 0.12, 0.68, 12]} />
          </mesh>

          {/* Heavy Commercial Steel Front Bumper (with Class-Specific Accents) */}
          <group ref={frontBumperRef} name="Heavy-Truck-Front-Bumper">
            <mesh
              position={[0, 0.14, -2.06]}
              material={cat === 'cargo_truck' ? mats.chrome : mats.chassisSteel}
              castShadow
            >
              <boxGeometry args={[1.98, 0.26, 0.24]} />
            </mesh>
            {/* Kerala Highway Yellow/Red Caution Stripe across Front Bumper */}
            <mesh
              position={[0, 0.14, -2.185]}
              material={cat === 'recovery_truck' ? mats.safetyYellow : mats.accentPaint}
            >
              <boxGeometry args={[1.84, 0.055, 0.015]} />
            </mesh>
            {/* Recessed Bumper Fog Lamps */}
            {[-0.72, 0.72].map((fx, i) => (
              <mesh
                key={`hfog-${i}`}
                position={[fx, 0.14, -2.188]}
                material={i === 0 ? leftHeadlightMat : rightHeadlightMat}
              >
                <boxGeometry args={[0.16, 0.08, 0.02]} />
              </mesh>
            ))}
            {/* Log Truck / Recovery Truck Reinforced Brush-Guard & Front Winch */}
            {(cat === 'log_truck' || cat === 'recovery_truck' || showBullbarTrim) && (
              <group>
                <mesh position={[0, 0.56, -2.14]} rotation={[0, 0, Math.PI / 2]} material={mats.chassisSteel} castShadow>
                  <cylinderGeometry args={[0.038, 0.038, 1.56, 12]} />
                </mesh>
                {[-0.74, -0.34, 0.34, 0.74].map((gx, i) => (
                  <mesh key={`guard-${i}`} position={[gx, 0.38, -2.14]} material={mats.chassisSteel} castShadow>
                    <cylinderGeometry args={[0.032, 0.032, 0.38, 10]} />
                  </mesh>
                ))}
                <mesh position={[0, 0.28, -2.12]} rotation={[0, 0, Math.PI / 2]} material={mats.brushedAluminum}>
                  <cylinderGeometry args={[0.095, 0.095, 0.38, 14]} />
                </mesh>
              </group>
            )}
          </group>

          {/* --- SUPERSTRUCTURE A: KOCHI 4x4 FLATBED --- */}
          {cat === 'flatbed_truck' && (
            <group name="Kochi-Flatbed-Deck">
              {/* Steel Perimeter Frame & Timber Planked Flatbed Deck */}
              <mesh position={[0, 0.54, 1.66]} material={mats.chassisSteel} castShadow receiveShadow>
                <boxGeometry args={[2.02, 0.16, 1.88]} />
              </mesh>
              {[-0.76, -0.45, -0.15, 0.15, 0.45, 0.76].map((px, i) => (
                <mesh key={`plank-${i}`} position={[px, 0.635, 1.66]} material={mats.timberDeck} receiveShadow>
                  <boxGeometry args={[0.26, 0.035, 1.82]} />
                </mesh>
              ))}
              {/* Side Tie-Down Stake Pockets */}
              {[-1.02, 1.02].map((sx, xi) =>
                [0.88, 1.38, 1.88, 2.38].map((sz, zi) => (
                  <mesh key={`pkt-${xi}-${zi}`} position={[sx, 0.55, sz]} material={mats.safetyYellow}>
                    <boxGeometry args={[0.05, 0.12, 0.09]} />
                  </mesh>
                ))
              )}
              {/* Heavy Steel Tubular Headache Rack Behind Cab */}
              <group position={[0, 1.12, 0.74]}>
                {[-0.94, 0.94].map((hx, i) => (
                  <mesh key={`hr-post-${i}`} position={[hx, 0, 0]} material={mats.chassisSteel} castShadow>
                    <boxGeometry args={[0.09, 1.08, 0.09]} />
                  </mesh>
                ))}
                {[0.5, 0.22, -0.06, -0.34].map((hy, i) => (
                  <mesh key={`hr-bar-${i}`} position={[0, hy, 0]} material={mats.chassisSteel} castShadow>
                    <boxGeometry args={[1.94, 0.065, 0.065]} />
                  </mesh>
                ))}
              </group>
              {/* Rear Wheel Mudguards & Underrun Bumper */}
              {[-0.92, 0.92].map((mx, i) => (
                <mesh key={`flt-mf-${i}`} position={[mx, 0.14, 2.18]} material={mats.rubber}>
                  <boxGeometry args={[0.38, 0.42, 0.03]} />
                </mesh>
              ))}
              <mesh position={[0, 0.26, 2.58]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[1.98, 0.18, 0.14]} />
              </mesh>
            </group>
          )}

          {/* --- SUPERSTRUCTURE B: GHATS RECOVERY TRUCK (Heavy Wrecker) --- */}
          {cat === 'recovery_truck' && (
            <group name="Ghats-Wrecker-Superstructure">
              {/* Roof Dual-Strobe Amber Emergency Lightbar */}
              <group position={[0, 1.54, 0.04]}>
                <mesh material={mats.chassisSteel} castShadow>
                  <boxGeometry args={[1.38, 0.1, 0.26]} />
                </mesh>
                <mesh position={[-0.44, 0.03, 0]}>
                  <boxGeometry args={[0.38, 0.14, 0.22]} />
                  <meshStandardMaterial
                    ref={beaconLeftMatRef}
                    color="#f59e0b"
                    emissive="#f59e0b"
                    emissiveIntensity={3.0}
                    roughness={0.2}
                  />
                </mesh>
                <mesh position={[0.44, 0.03, 0]}>
                  <boxGeometry args={[0.38, 0.14, 0.22]} />
                  <meshStandardMaterial
                    ref={beaconRightMatRef}
                    color="#f59e0b"
                    emissive="#f59e0b"
                    emissiveIntensity={0.6}
                    roughness={0.2}
                  />
                </mesh>
                <mesh position={[0, 0.03, 0]} material={mats.whiteStripe}>
                  <boxGeometry args={[0.36, 0.12, 0.2]} />
                </mesh>
              </group>

              {/* Rear Utility Tool-Locker Body with Brushed Aluminum Roll-Up Shutter Doors */}
              <mesh position={[0, 0.56, 1.58]} material={mats.bodyPaint} castShadow receiveShadow>
                <boxGeometry args={[2.0, 0.22, 1.76]} />
              </mesh>
              {[-0.78, 0.78].map((lx, xi) => (
                <group key={`locker-${xi}`} position={[lx, 0.88, 1.58]}>
                  <mesh material={mats.bodyPaint} castShadow receiveShadow>
                    <boxGeometry args={[0.42, 0.56, 1.72]} />
                  </mesh>
                  {/* 2 Recessed Brushed-Aluminum Equipment Shutters per side */}
                  {[-0.42, 0.42].map((sz, zi) => (
                    <mesh
                      key={`shutter-${zi}`}
                      position={[Math.sign(lx) * 0.215, 0, sz]}
                      material={mats.brushedAluminum}
                    >
                      <boxGeometry args={[0.025, 0.42, 0.64]} />
                    </mesh>
                  ))}
                </group>
              ))}

              {/* Heavy Steel A-Frame Wrecker Gantry & Hydraulic Recovery Boom */}
              <group position={[0, 0.72, 1.52]}>
                {/* Left & Right A-Frame Uprights */}
                {[-0.42, 0.42].map((ax, i) => (
                  <mesh
                    key={`gantry-${i}`}
                    position={[ax, 0.54, -0.52]}
                    rotation={[0, 0, i === 0 ? -0.18 : 0.18]}
                    material={mats.chassisSteel}
                    castShadow
                  >
                    <boxGeometry args={[0.12, 1.18, 0.14]} />
                  </mesh>
                ))}
                <mesh position={[0, 1.12, -0.52]} material={mats.safetyYellow} castShadow>
                  <boxGeometry args={[0.72, 0.16, 0.18]} />
                </mesh>
                {/* Angled Heavy Main Hydraulic Boom */}
                <mesh position={[0, 0.64, 0.24]} rotation={[0.46, 0, 0]} material={mats.chassisSteel} castShadow>
                  <boxGeometry args={[0.3, 0.24, 1.92]} />
                </mesh>
                {/* Twin Chrome Hydraulic Lift Pistons */}
                {[-0.22, 0.22].map((px, i) => (
                  <mesh
                    key={`piston-${i}`}
                    position={[px, 0.34, 0.12]}
                    rotation={[-0.55, 0, 0]}
                    material={mats.chrome}
                    castShadow
                  >
                    <cylinderGeometry args={[0.042, 0.052, 0.96, 10]} />
                  </mesh>
                ))}
                {/* Pulley Sheave Head, Steel Winch Cable & Forged Yellow Tow Hook */}
                <mesh position={[0, 1.06, 1.06]} rotation={[0, 0, Math.PI / 2]} material={mats.safetyYellow}>
                  <cylinderGeometry args={[0.12, 0.12, 0.16, 14]} />
                </mesh>
                <mesh position={[0, 0.64, 1.12]} material={mats.brushedAluminum}>
                  <cylinderGeometry args={[0.016, 0.016, 0.76, 8]} />
                </mesh>
                <mesh position={[0, 0.24, 1.12]} material={mats.safetyYellow}>
                  <torusGeometry args={[0.085, 0.028, 8, 16, Math.PI * 1.4]} />
                </mesh>
              </group>

              {/* Rear Wheel-Lift Stinger Bar & Hazard Chevron Bumper */}
              <mesh position={[0, 0.26, 2.52]} material={mats.safetyYellow} castShadow>
                <boxGeometry args={[1.98, 0.2, 0.16]} />
              </mesh>
              <mesh position={[0, 0.12, 2.74]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[1.42, 0.12, 0.28]} />
              </mesh>
            </group>
          )}

          {/* --- SUPERSTRUCTURE C: SAHYA LOG TRANSPORT (Western Ghats Timber Hauler) --- */}
          {cat === 'log_truck' && (
            <group name="Sahya-Log-Superstructure">
              {/* Twin Vertical Chrome Exhaust Stacks Behind Cab */}
              {[-0.88, 0.88].map((ex, i) => (
                <group key={`log-ex-${i}`} position={[ex, 1.24, 0.74]}>
                  <mesh material={mats.chrome} castShadow>
                    <cylinderGeometry args={[0.055, 0.055, 1.56, 12]} />
                  </mesh>
                  <mesh position={[0, -0.18, 0]} material={mats.chassisSteel}>
                    <cylinderGeometry args={[0.082, 0.082, 0.78, 12]} />
                  </mesh>
                </group>
              ))}
              {/* Roof Auxiliary Off-Road Spotlights */}
              {[-0.54, -0.18, 0.18, 0.54].map((sx, i) => (
                <group key={`log-spot-${i}`} position={[sx, 1.52, -0.34]}>
                  <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chassisSteel}>
                    <cylinderGeometry args={[0.075, 0.065, 0.08, 12]} />
                  </mesh>
                  <mesh position={[0, 0, -0.044]} rotation={[Math.PI / 2, 0, 0]} material={roofBarMat}>
                    <cylinderGeometry args={[0.062, 0.062, 0.015, 12]} />
                  </mesh>
                </group>
              ))}
              {/* Heavy Reinforced Mesh Cab Protector Headache Rack */}
              <mesh position={[0, 1.18, 0.76]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[1.94, 1.28, 0.12]} />
              </mesh>
              {/* Long Timber Chassis Subframe Platform */}
              <mesh position={[0, 0.52, 1.76]} material={mats.chassisSteel} castShadow receiveShadow>
                <boxGeometry args={[1.64, 0.16, 1.96]} />
              </mesh>
              {/* Twin Heavy Red Steel Log Bolster Cradles + 4 Tall Timber Stanchion Stakes */}
              {[1.12, 2.34].map((bz, bi) => (
                <group key={`bolster-${bi}`} position={[0, 0.62, bz]}>
                  <mesh material={mats.safetyRed} castShadow>
                    <boxGeometry args={[2.08, 0.18, 0.22]} />
                  </mesh>
                  {[-0.98, 0.98].map((sx, si) => (
                    <group key={`stake-${si}`} position={[sx, 0.78, 0]}>
                      <mesh material={mats.safetyRed} castShadow>
                        <boxGeometry args={[0.11, 1.48, 0.12]} />
                      </mesh>
                      {/* Reflective White Top Cap */}
                      <mesh position={[0, 0.66, 0]} material={mats.whiteStripe}>
                        <boxGeometry args={[0.118, 0.16, 0.128]} />
                      </mesh>
                    </group>
                  ))}
                </group>
              ))}
              {/* Rear Bumper & Heavy Mudflaps */}
              <mesh position={[0, 0.26, 2.7]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[2.04, 0.18, 0.14]} />
              </mesh>
              {[-0.92, 0.92].map((mx, i) => (
                <mesh key={`log-mf-${i}`} position={[mx, 0.14, 2.28]} material={mats.rubber}>
                  <boxGeometry args={[0.42, 0.44, 0.032]} />
                </mesh>
              ))}
            </group>
          )}

          {/* --- SUPERSTRUCTURE D: MALABAR HEAVY CARGO (Flagship Freight Box Truck) --- */}
          {cat === 'cargo_truck' && (
            <group name="Malabar-Heavy-Freight-Container">
              {/* Aerodynamic Roof Wind Deflector Fairing */}
              <mesh position={[0, 1.72, 0.24]} rotation={[0.44, 0, 0]} material={mats.bodyPaint} castShadow>
                <boxGeometry args={[1.76, 0.1, 1.15]} />
              </mesh>
              <mesh position={[0, 1.66, 0.68]} material={mats.bodyPaint} castShadow>
                <boxGeometry args={[1.78, 0.62, 0.1]} />
              </mesh>
              {/* Main Insulated Corrugated Aluminum Freight Container Box */}
              <group position={[0, 1.42, 1.76]}>
                <mesh material={mats.containerWall} castShadow receiveShadow>
                  <boxGeometry args={[2.08, 1.74, 2.02]} />
                </mesh>
                {/* Painted Signature Accent Stripe Band around Box */}
                <mesh position={[0, -0.35, 0]} material={mats.bodyPaint}>
                  <boxGeometry args={[2.1, 0.34, 2.03]} />
                </mesh>
                <mesh position={[0, -0.14, 0]} material={mats.goldTrim}>
                  <boxGeometry args={[2.11, 0.065, 2.04]} />
                </mesh>
                {/* Extruded Vertical Structural Side Ribs */}
                {[-0.72, -0.36, 0, 0.36, 0.72].map((rz, i) => (
                  <group key={`rib-${i}`}>
                    <mesh position={[-1.05, 0.08, rz]} material={mats.brushedAluminum}>
                      <boxGeometry args={[0.025, 1.56, 0.055]} />
                    </mesh>
                    <mesh position={[1.05, 0.08, rz]} material={mats.brushedAluminum}>
                      <boxGeometry args={[0.025, 1.56, 0.055]} />
                    </mesh>
                  </group>
                ))}
                {/* Aluminum Roof Perimeter Frame & Upper Corner Marker Lights */}
                <mesh position={[0, 0.89, 0]} material={mats.brushedAluminum}>
                  <boxGeometry args={[2.12, 0.08, 2.06]} />
                </mesh>
                {[-0.96, 0.96].map((mx, i) => (
                  <mesh key={`box-mk-${i}`} position={[mx, 0.86, 1.03]} material={brakeLightMat}>
                    <boxGeometry args={[0.12, 0.06, 0.03]} />
                  </mesh>
                ))}
                {/* Rear Twin Swing Cargo Doors + Stainless Vertical Cam-Lock Bars */}
                <mesh position={[0, 0, 1.015]} material={mats.chassisSteel}>
                  <boxGeometry args={[0.03, 1.66, 0.02]} />
                </mesh>
                {[-0.22, 0.22].map((lx, i) => (
                  <mesh key={`camlock-${i}`} position={[lx, 0, 1.03]} material={mats.chrome}>
                    <cylinderGeometry args={[0.016, 0.016, 1.56, 8]} />
                  </mesh>
                ))}
              </group>
              {/* Side Cyclist Underrun Protection Rails & Rear Heavy Dock Bumper */}
              {[-1.02, 1.02].map((rx, i) => (
                <mesh key={`c-rail-${i}`} position={[rx, 0.28, 1.1]} material={mats.brushedAluminum}>
                  <boxGeometry args={[0.05, 0.14, 0.88]} />
                </mesh>
              ))}
              <mesh position={[0, 0.28, 2.78]} material={mats.chassisSteel} castShadow>
                <boxGeometry args={[2.08, 0.2, 0.16]} />
              </mesh>
              <mesh position={[0, 0.28, 2.865]} material={mats.safetyRed}>
                <boxGeometry args={[1.92, 0.055, 0.015]} />
              </mesh>
            </group>
          )}
        </group>
      )}

      {/* === 3. WORKING HEADLIGHTS, VOLUMETRIC BEAMS, SPOTLIGHTS & INDICATORS === */}
      <group name="Shared-Vehicle-Lighting">
        {[-headlightX, headlightX].map((hx, idx) => {
          const isLeft = idx === 0;
          return (
            <group key={`vhl-${idx}`} position={[hx, headlightY, headlightZ]}>
              {isTractor ? (
                <>
                  {/* Classic Round Tractor Headlamp Pod */}
                  <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chassisSteel} castShadow>
                    <cylinderGeometry args={[0.125, 0.105, 0.14, 18]} />
                  </mesh>
                  <mesh
                    position={[0, 0, -0.072]}
                    rotation={[Math.PI / 2, 0, 0]}
                    material={isLeft ? leftHeadlightMat : rightHeadlightMat}
                  >
                    <cylinderGeometry args={[0.105, 0.105, 0.02, 18]} />
                  </mesh>
                </>
              ) : (
                <>
                  {/* Modern Rectangular Multi-Reflector Truck / Pickup Headlamp Housing */}
                  <mesh material={mats.chrome}>
                    <boxGeometry args={[0.28, 0.16, 0.05]} />
                  </mesh>
                  <mesh
                    position={[0, 0, -0.025]}
                    material={isLeft ? leftHeadlightMat : rightHeadlightMat}
                  >
                    <boxGeometry args={[0.24, 0.125, 0.02]} />
                  </mesh>
                </>
              )}
              {/* Blinking Amber Turn Indicator */}
              <mesh
                position={[isLeft ? -0.15 : 0.15, isTractor ? 0.12 : 0, 0.01]}
                material={isLeft ? leftIndicatorMat : rightIndicatorMat}
              >
                <boxGeometry args={[0.075, 0.095, 0.04]} />
              </mesh>
              {/* Soft Volumetric Headlight Beam Cone */}
              <mesh
                position={[0, -0.3, -3.5]}
                rotation={[Math.PI / 2 - 0.09, 0, 0]}
                material={isLeft ? leftBeamMat : rightBeamMat}
                renderOrder={5}
              >
                <coneGeometry args={[1.45, 7.0, 16, 1, true]} />
              </mesh>
            </group>
          );
        })}

        {/* Working Dynamic SpotLights */}
        <spotLight
          ref={leftHeadlightRef}
          position={[-headlightX, headlightY + 0.05, headlightZ - 0.12]}
          angle={0.62}
          penumbra={0.58}
          distance={72}
          decay={1.5}
          color="#fff1d6"
          intensity={0}
        />
        <object3D ref={leftTargetRef} position={[-1.5, -1.1, -28]} />

        <spotLight
          ref={rightHeadlightRef}
          position={[headlightX, headlightY + 0.05, headlightZ - 0.12]}
          angle={0.62}
          penumbra={0.58}
          distance={72}
          decay={1.5}
          color="#fff1d6"
          intensity={0}
        />
        <object3D ref={rightTargetRef} position={[1.5, -1.1, -28]} />

        {/* Rear Multi-Chamber Tail / Brake / Reverse / Turn Signal Clusters */}
        {[-(isTractor ? 0.86 : isHeavyTruck ? 0.82 : 0.74), isTractor ? 0.86 : isHeavyTruck ? 0.82 : 0.74].map(
          (tx, idx) => {
            const isLeft = idx === 0;
            const tailY = isTractor ? 0.56 : isHeavyTruck ? 0.34 : 0.52;
            const tailZ = isTractor ? 1.68 : rearZ + 0.02;
            return (
              <group key={`vtail-${idx}`} position={[tx, tailY, tailZ]}>
                <mesh material={mats.mattePlastic}>
                  <boxGeometry args={[0.24, 0.18, 0.06]} />
                </mesh>
                <mesh position={[-0.04, 0, 0.028]} material={brakeLightMat}>
                  <boxGeometry args={[0.11, 0.13, 0.02]} />
                </mesh>
                <mesh position={[0.075, -0.035, 0.028]} material={reverseLightMat}>
                  <boxGeometry args={[0.06, 0.055, 0.02]} />
                </mesh>
                <mesh
                  position={[0.075, 0.04, 0.028]}
                  material={isLeft ? leftIndicatorMat : rightIndicatorMat}
                >
                  <boxGeometry args={[0.06, 0.055, 0.02]} />
                </mesh>
              </group>
            );
          }
        )}
      </group>

      {/* === 4. BODY DAMAGE SCUFFS OVERLAY (visible when body health drops) === */}
      <group ref={bodyDamageOverlayRef} name="Vehicle-Damage-Overlay" visible={false}>
        <mesh position={[-0.28, 0.72, -1.22]} rotation={[0, 0.24, 0]} material={mats.brushedAluminum}>
          <boxGeometry args={[0.42, 0.012, 0.11]} />
        </mesh>
        <mesh position={[0.32, 0.69, -1.06]} rotation={[0, -0.28, 0]} material={mats.chassisSteel}>
          <boxGeometry args={[0.34, 0.012, 0.08]} />
        </mesh>
        <mesh position={[-0.94, 0.44, 0.12]} rotation={[0.06, 0, 0]} material={mats.brushedAluminum}>
          <boxGeometry args={[0.014, 0.065, 0.85]} />
        </mesh>
        <mesh position={[0.94, 0.42, 0.14]} rotation={[-0.08, 0, 0]} material={mats.brushedAluminum}>
          <boxGeometry args={[0.014, 0.065, 0.85]} />
        </mesh>
      </group>
    </group>
  );
}

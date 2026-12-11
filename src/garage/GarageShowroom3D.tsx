import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { VehicleConfig } from '../physics/vehicleConfig';
import type { VehicleCustomization } from '../types/platform';
import { resolveEffectiveVehicleBuild } from '../shop/cosmeticCatalog';
import { createContactShadowTexture } from '../world/textures';
import { ProductionVehicleModel } from '../scene/vehicles/ProductionVehicleModel';
import { VehicleWheelAssembly } from '../scene/vehicles/VehicleWheelAssembly';
import { CustomizationAttachments } from '../scene/vehicles/CustomizationAttachments';
import { JeepInteriorModule } from '../scene/jeep/JeepInteriorModule';
import { detectSoftwareGl } from '../scene/detectSoftwareGl';

export type GarageCameraPreset = 'hero' | 'front' | 'side' | 'rear' | 'interior' | 'cinematic';

interface GarageShowroom3DProps {
  vehicleCfg: VehicleConfig;
  customization: VehicleCustomization;
  isVehicleOwned: boolean;
  cameraPreset: GarageCameraPreset;
  presetVersion: number;
  autoSpin: boolean;
  doorOpen?: boolean;
  interactive?: boolean;
  framingOffsetX?: number;
}

/** Procedurally painted dark industrial concrete garage floor texture */
function createConcreteFloorTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = '#13161c';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * size;
    const py = Math.abs(y) * size;
    const r = 8 + (i % 26);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.024)' : 'rgba(0,0,0,0.08)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 9);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#858585';
  rctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const px = Math.abs((Math.sin(i * 31.17) * 9123.31) % 1) * size;
    const py = Math.abs((Math.sin(i * 63.91) * 4512.71) % 1) * size;
    const rad = 14 + (i % 38);
    rctx.fillStyle = i % 3 === 0 ? 'rgba(55,55,55,0.42)' : 'rgba(170,170,170,0.22)';
    rctx.beginPath();
    rctx.arc(px, py, rad, 0, Math.PI * 2);
    rctx.fill();
  }
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 9);

  return { map, roughnessMap };
}

/** Studio RoomEnvironment IBL so metallic paint, chrome, rims & glass reflect crisply */
function GarageEnvironmentIBL() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    const prevEnv = scene.environment;
    scene.environment = envRT.texture;
    scene.environmentIntensity = 1.08;
    room.dispose();
    pmrem.dispose();

    return () => {
      scene.environment = prevEnv;
      envRT.dispose();
    };
  }, [gl, scene]);

  return null;
}

/** Moody dark industrial off-road garage bay with animated roll-up shutter door & studio softboxes */
function IndustrialGarageBay({
  turntableRadius,
  doorOpen = false,
  enableFloorReflections = true,
}: {
  turntableRadius: number;
  doorOpen?: boolean;
  enableFloorReflections?: boolean;
}) {
  const floorTextures = useMemo(() => createConcreteFloorTexture(), []);
  const shutterRef = useRef<THREE.Group>(null);
  const doorProgressRef = useRef(doorOpen ? 1 : 0);

  useEffect(() => {
    return () => {
      floorTextures.map.dispose();
      floorTextures.roughnessMap.dispose();
    };
  }, [floorTextures]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const target = doorOpen ? 1 : 0;
    doorProgressRef.current += (target - doorProgressRef.current) * (1 - Math.exp(-3.6 * dt));
    if (shutterRef.current) {
      shutterRef.current.position.y = 2.75 + doorProgressRef.current * 4.5;
    }
  });

  const bayPillars: Array<[number, number]> = [
    [-8.5, -7.5],
    [8.5, -7.5],
    [-8.5, 0],
    [8.5, 0],
    [-8.5, 7.5],
    [8.5, 7.5],
  ];

  return (
    <group name="Industrial-Garage-Bay">
      {/* Main Polished Concrete Garage Floor with real planar reflections on hardware WebGL */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[48, 48]} />
        {enableFloorReflections ? (
          <MeshReflectorMaterial
            mirror={0.42}
            blur={[280, 90]}
            resolution={512}
            mixBlur={2.2}
            mixStrength={1.25}
            depthScale={0.6}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.4}
            color="#151920"
            map={floorTextures.map}
            roughnessMap={floorTextures.roughnessMap}
            roughness={0.58}
            metalness={0.46}
          />
        ) : (
          <meshPhysicalMaterial
            map={floorTextures.map}
            roughnessMap={floorTextures.roughnessMap}
            roughness={0.44}
            metalness={0.32}
            clearcoat={0.55}
            clearcoatRoughness={0.28}
          />
        )}
      </mesh>

      {/* Elevated Industrial Showroom Turntable Platform */}
      <group position={[0, 0.015, 0]}>
        <mesh receiveShadow>
          <cylinderGeometry args={[turntableRadius, turntableRadius + 0.14, 0.03, 64]} />
          <meshPhysicalMaterial
            color="#161b23"
            roughness={0.3}
            metalness={0.58}
            clearcoat={0.45}
            clearcoatRoughness={0.22}
          />
        </mesh>
        {/* Sleek GTA Online ice-blue perimeter turntable ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
          <ringGeometry args={[turntableRadius - 0.04, turntableRadius + 0.008, 64]} />
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#38bdf8"
            emissiveIntensity={0.68}
            roughness={0.28}
            metalness={0.65}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.017, 0]}>
          <ringGeometry args={[turntableRadius * 0.62, turntableRadius * 0.635, 48]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.65} />
        </mesh>
      </group>

      {/* Dark Corrugated Industrial Back & Side Garage Walls */}
      <mesh position={[-8.8, 4.2, -10.5]} receiveShadow>
        <boxGeometry args={[10.8, 9, 0.4]} />
        <meshStandardMaterial color="#0d1015" roughness={0.86} metalness={0.22} />
      </mesh>
      <mesh position={[8.8, 4.2, -10.5]} receiveShadow>
        <boxGeometry args={[10.8, 9, 0.4]} />
        <meshStandardMaterial color="#0d1015" roughness={0.86} metalness={0.22} />
      </mesh>
      <mesh position={[0, 7.1, -10.5]} receiveShadow>
        <boxGeometry args={[7.2, 3.2, 0.4]} />
        <meshStandardMaterial color="#0d1015" roughness={0.86} metalness={0.22} />
      </mesh>
      <mesh position={[-11.5, 4.2, 0]} receiveShadow>
        <boxGeometry args={[0.4, 9, 26]} />
        <meshStandardMaterial color="#0c0f14" roughness={0.88} metalness={0.2} />
      </mesh>
      <mesh position={[11.5, 4.2, 0]} receiveShadow>
        <boxGeometry args={[0.4, 9, 26]} />
        <meshStandardMaterial color="#0c0f14" roughness={0.88} metalness={0.2} />
      </mesh>

      {/* Midnight Atmosphere Backdrop Behind Roll-Up Shutter Door */}
      <mesh position={[0, 2.75, -11.4]}>
        <planeGeometry args={[7.6, 5.8]} />
        <meshBasicMaterial color="#0c131d" />
      </mesh>

      {/* Animated Industrial Roll-Up Garage Shutter Bay on Back Wall */}
      <group ref={shutterRef} position={[0, 2.75, -10.22]}>
        <mesh>
          <boxGeometry args={[6.8, 5.5, 0.16]} />
          <meshStandardMaterial color="#121720" roughness={0.68} metalness={0.48} />
        </mesh>
        {[-2.1, -1.4, -0.7, 0, 0.7, 1.4, 2.1].map((y) => (
          <mesh key={y} position={[0, y, 0.09]}>
            <boxGeometry args={[6.6, 0.04, 0.04]} />
            <meshStandardMaterial color="#090c11" roughness={0.55} metalness={0.55} />
          </mesh>
        ))}
      </group>

      {/* Header bar above garage bay */}
      <mesh position={[0, 5.7, -10.14]}>
        <boxGeometry args={[7.1, 0.14, 0.14]} />
        <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.62} />
      </mesh>

      {/* Structural Steel H-Beam Columns & Overhead Roof Trusses */}
      {bayPillars.map(([px, pz], idx) => (
        <group key={idx} position={[px, 4.2, pz]}>
          <mesh castShadow>
            <boxGeometry args={[0.36, 8.4, 0.36]} />
            <meshStandardMaterial color="#151b24" roughness={0.48} metalness={0.78} />
          </mesh>
          <mesh position={[0, -3.75, 0]}>
            <boxGeometry args={[0.42, 0.9, 0.42]} />
            <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.52} />
          </mesh>
        </group>
      ))}

      {[-7.5, 0, 7.5].map((rz) => (
        <mesh key={rz} position={[0, 7.4, rz]}>
          <boxGeometry args={[17.6, 0.28, 0.28]} />
          <meshStandardMaterial color="#141a22" roughness={0.48} metalness={0.78} />
        </mesh>
      ))}

      {/* Suspended Overhead Studio LED Softboxes */}
      {[-2.2, 2.2].map((lx) => (
        <group key={lx} position={[lx, 6.2, -0.2]}>
          <mesh>
            <boxGeometry args={[0.42, 0.12, 6.4]} />
            <meshStandardMaterial color="#0f131a" roughness={0.5} metalness={0.7} />
          </mesh>
          <mesh position={[0, -0.065, 0]}>
            <boxGeometry args={[0.34, 0.03, 6.2]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive="#e0f2fe"
              emissiveIntensity={2.8}
              roughness={0.18}
            />
          </mesh>
        </group>
      ))}

      {/* GTA Executive Garage Back-Wall Accent Light Tube */}
      <mesh position={[0, 5.95, -9.95]}>
        <boxGeometry args={[6.4, 0.06, 0.06]} />
        <meshStandardMaterial
          color="#e0f2fe"
          emissive="#38bdf8"
          emissiveIntensity={1.9}
          roughness={0.25}
        />
      </mesh>

      {/* Perimeter Workshop Props (cleanly out of sightline of center vehicle) */}
      <group position={[6.3, 0, -7.8]} rotation={[0, -0.35, 0]}>
        <mesh position={[0, 0.65, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 1.3, 0.72]} />
          <meshStandardMaterial color="#991b1b" roughness={0.42} metalness={0.58} />
        </mesh>
        <mesh position={[0, 1.32, 0]}>
          <boxGeometry args={[1.7, 0.05, 0.76]} />
          <meshStandardMaterial color="#1f2937" roughness={0.45} metalness={0.7} />
        </mesh>
        {[0.25, 0.55, 0.85, 1.12].map((dy) => (
          <mesh key={dy} position={[0, dy, 0.37]}>
            <boxGeometry args={[1.45, 0.035, 0.03]} />
            <meshStandardMaterial color="#cbd5e1" roughness={0.28} metalness={0.85} />
          </mesh>
        ))}
      </group>

      <group position={[-6.4, 0, -7.4]}>
        {[0.2, 0.58, 0.96].map((ty, i) => (
          <mesh
            key={i}
            position={[i * 0.04, ty, -i * 0.03]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
            receiveShadow
          >
            <torusGeometry args={[0.38, 0.19, 12, 24]} />
            <meshStandardMaterial color="#15171b" roughness={0.92} metalness={0.05} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Renders the EXACT production binary GLB vehicle model + shared high-detail wheels & suspension
 * + real RHD JeepInteriorModule when inspecting Interior view + live customization workshop parts.
 */
function GarageVehicleShowcase({
  vehicleCfg,
  customization,
  cameraPreset,
  turntableGroupRef,
}: {
  vehicleCfg: VehicleConfig;
  customization: VehicleCustomization;
  cameraPreset: GarageCameraPreset;
  turntableGroupRef: React.RefObject<THREE.Group | null>;
}) {
  const build = useMemo(
    () => resolveEffectiveVehicleBuild(customization, vehicleCfg.id, vehicleCfg.defaultPaintHex),
    [customization, vehicleCfg.id, vehicleCfg.defaultPaintHex]
  );

  const isBike = Boolean(vehicleCfg.isBike);
  const isTractor = vehicleCfg.category === 'tractor';
  const wheelRadius = vehicleCfg.wheelRadius * build.tyreRadiusScale;

  // Suspension lift raises chassis cleanly while keeping wheels flush on turntable y = 0.032
  const liftOffsetM = isBike ? build.liftMeters * 0.35 : build.liftMeters;
  const restDroop = vehicleCfg.suspensionRestLength * 0.56 + liftOffsetM;

  const minWheelBottomLocalY = useMemo(() => {
    if (isBike) {
      return -vehicleCfg.suspensionRestLength * 0.56 - 0.05 - vehicleCfg.wheelRadius;
    }
    let minBottom = Infinity;
    for (const w of vehicleCfg.wheels) {
      const rScale = isTractor ? (w.isFront ? 0.84 : 1.22) : 1.0;
      const groundAlignY = (rScale - 1.0) * wheelRadius;
      const hubY = w.anchor[1] - restDroop + groundAlignY;
      const bottomY = hubY - wheelRadius * rScale;
      if (bottomY < minBottom) minBottom = bottomY;
    }
    return minBottom;
  }, [vehicleCfg, isBike, isTractor, wheelRadius, restDroop]);

  const chassisLiftY = 0.032 - minWheelBottomLocalY;

  const assets = useMemo(() => {
    const headlightColor =
      build.headlightStyleId === 'hl_amber_rally'
        ? '#fde047'
        : build.headlightStyleId === 'hl_led_halo' || build.headlightStyleId === 'hl_quad_bar'
          ? '#e0f2fe'
          : '#ffebd0';

    return {
      shadowTex: createContactShadowTexture(),
      leftHeadlightMat: new THREE.MeshStandardMaterial({
        color: '#fff9eb',
        emissive: headlightColor,
        emissiveIntensity: 2.2,
        roughness: 0.1,
      }),
      rightHeadlightMat: new THREE.MeshStandardMaterial({
        color: '#fff9eb',
        emissive: headlightColor,
        emissiveIntensity: 2.2,
        roughness: 0.1,
      }),
      roofBarMat: new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fff6e0',
        emissiveIntensity: 0.45,
        roughness: 0.15,
      }),
      brakeLightMat: new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        emissive: '#ef4444',
        emissiveIntensity: 1.05,
        roughness: 0.2,
      }),
      reverseLightMat: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        emissive: '#ffffff',
        emissiveIntensity: 0.1,
        roughness: 0.2,
      }),
      leftIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#d97706',
        emissive: '#f59e0b',
        emissiveIntensity: 0.6,
        roughness: 0.24,
      }),
      rightIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#d97706',
        emissive: '#f59e0b',
        emissiveIntensity: 0.6,
        roughness: 0.24,
      }),
    };
  }, [build.headlightStyleId]);

  useEffect(() => {
    return () => {
      assets.shadowTex.dispose();
      assets.leftHeadlightMat.dispose();
      assets.rightHeadlightMat.dispose();
      assets.roofBarMat.dispose();
      assets.brakeLightMat.dispose();
      assets.reverseLightMat.dispose();
      assets.leftIndicatorMat.dispose();
      assets.rightIndicatorMat.dispose();
    };
  }, [assets]);

  return (
    <group ref={turntableGroupRef} name={`GarageVehicle-${vehicleCfg.id}`}>
      {/* Grounded contact shadow directly beneath tyres */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.036, 0]} renderOrder={1}>
        <planeGeometry args={[vehicleCfg.widthM * 1.55, vehicleCfg.lengthM * 1.18]} />
        <meshBasicMaterial
          map={assets.shadowTex}
          transparent
          opacity={0.78}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      <group position={[0, chassisLiftY, 0]}>
        {/* Production Binary GLB Exterior Assembly */}
        <ProductionVehicleModel
          vehicleCfg={vehicleCfg}
          paintHex={build.paintHex}
          paintRoughness={build.paintRoughness}
          paintMetalness={build.paintMetalness}
          decalHex={build.decalHex}
          rimSpokeHex={build.rimSpokeHex}
          rimBeadlockHex={build.rimBeadlockHex}
          leftHeadlightMat={assets.leftHeadlightMat}
          rightHeadlightMat={assets.rightHeadlightMat}
          roofBarMat={assets.roofBarMat}
          brakeLightMat={assets.brakeLightMat}
          reverseLightMat={assets.reverseLightMat}
          leftIndicatorMat={assets.leftIndicatorMat}
          rightIndicatorMat={assets.rightIndicatorMat}
          showRoofCargo={build.roofRack}
          showBullbarTrim={build.bullbarTrim}
          frontWheelSteer={isBike ? 0.18 : 0.22}
          enableGameplaySystems={false}
        />

        {/* Live Workshop Customization Attachments */}
        <CustomizationAttachments vehicleCfg={vehicleCfg} build={build} />

        {/* Real Full-Detail RHD Cockpit Interior when Inspecting Interior View (or visible through glass) */}
        {!isBike && cameraPreset === 'interior' && <JeepInteriorModule />}

        {/* Shared High-Detail 4-Wheel Tyres, Concave Rims, Disc Brakes & Coilover Suspension */}
        <VehicleWheelAssembly
          vehicleCfg={vehicleCfg}
          rimSpokeHex={build.rimSpokeHex}
          rimBeadlockHex={build.rimBeadlockHex}
          tyreRadiusScale={build.tyreRadiusScale}
          tyreWidthScale={build.tyreWidthScale}
          mode="garage"
          restDroop={restDroop}
          showroomFrontSteer={0.22}
        />
      </group>
    </group>
  );
}

const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();

/** Smooth damped 360-degree orbit, zoom & interior camera rig */
function GarageOrbitCameraRig({
  vehicleCfg,
  cameraPreset,
  presetVersion,
  autoSpin,
  framingOffsetX,
  orbitStateRef,
}: {
  vehicleCfg: VehicleConfig;
  cameraPreset: GarageCameraPreset;
  presetVersion: number;
  autoSpin: boolean;
  framingOffsetX: number;
  orbitStateRef: React.MutableRefObject<{
    targetYaw: number;
    targetPitch: number;
    targetDist: number;
    currentYaw: number;
    currentPitch: number;
    currentDist: number;
    isDragging: boolean;
    lastInteractionMs: number;
  }>;
}) {
  const { camera } = useThree();
  const baseDist = vehicleCfg.isBike
    ? 3.75
    : Math.max(5.4, vehicleCfg.lengthM * 1.32);

  useEffect(() => {
    const st = orbitStateRef.current;
    if (cameraPreset === 'cinematic') {
      st.targetYaw = 2.48;
      st.targetPitch = 0.17;
      st.targetDist = baseDist * 0.96;
    } else if (cameraPreset === 'hero') {
      st.targetYaw = 2.42;
      st.targetPitch = 0.21;
      st.targetDist = baseDist;
    } else if (cameraPreset === 'side') {
      st.targetYaw = Math.PI / 2;
      st.targetPitch = 0.14;
      st.targetDist = baseDist * 1.04;
    } else if (cameraPreset === 'rear') {
      st.targetYaw = 0.56;
      st.targetPitch = 0.22;
      st.targetDist = baseDist * 0.98;
    } else if (cameraPreset === 'front') {
      st.targetYaw = Math.PI - 0.1;
      st.targetPitch = 0.16;
      st.targetDist = baseDist * 0.94;
    } else if (cameraPreset === 'interior') {
      st.targetYaw = Math.PI;
      st.targetPitch = 0.08;
      st.targetDist = 1.1;
    }
  }, [cameraPreset, presetVersion, baseDist, orbitStateRef]);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = orbitStateRef.current;
    const damp = 1 - Math.exp(-7.2 * dt);

    if (cameraPreset === 'interior') {
      const [ex, ey, ez] = vehicleCfg.cockpitEyeOffset;
      const baseLift = vehicleCfg.isBike ? 0.65 : 0.78;
      const goalPos = new THREE.Vector3(ex * 0.85, baseLift + ey * 0.88, ez + 0.34);
      const goalLook = new THREE.Vector3(ex * 0.35, baseLift + ey * 0.72, ez - 0.95);
      camera.position.lerp(goalPos, damp);
      _camTarget.lerp(goalLook, damp);
      camera.lookAt(_camTarget);
      return;
    }

    const now = performance.now();
    if (cameraPreset === 'cinematic') {
      st.targetYaw = 2.44 + Math.sin(state.clock.elapsedTime * 0.26) * 0.28;
      st.targetPitch = 0.16 + Math.sin(state.clock.elapsedTime * 0.19) * 0.035;
    } else if (autoSpin && !st.isDragging && now - st.lastInteractionMs > 3000) {
      st.targetYaw += dt * 0.14;
    }

    st.currentYaw += (st.targetYaw - st.currentYaw) * damp;
    st.currentPitch += (st.targetPitch - st.currentPitch) * damp;
    st.currentDist += (st.targetDist - st.currentDist) * damp;

    const targetY = Math.max(0.68, vehicleCfg.heightM * 0.44);
    const sinY = Math.sin(st.currentYaw);
    const cosY = Math.cos(st.currentYaw);
    const cosP = Math.cos(st.currentPitch);
    const sinP = Math.sin(st.currentPitch);

    const rightX = cosY;
    const rightZ = -sinY;

    _camTarget.set(rightX * framingOffsetX, targetY, rightZ * framingOffsetX);
    _camPos.set(
      _camTarget.x + sinY * cosP * st.currentDist,
      _camTarget.y + sinP * st.currentDist,
      _camTarget.z + cosY * cosP * st.currentDist
    );

    camera.position.lerp(_camPos, Math.min(1, damp * 1.4));
    camera.lookAt(_camTarget);
  });

  return null;
}

export function GarageShowroom3D({
  vehicleCfg,
  customization,
  cameraPreset,
  presetVersion,
  autoSpin,
  doorOpen = false,
  interactive = true,
  framingOffsetX = 0,
}: GarageShowroom3DProps) {
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const [contextLost, setContextLost] = useState(false);
  const turntableGroupRef = useRef<THREE.Group | null>(null);

  const baseDist = vehicleCfg.isBike
    ? 3.75
    : Math.max(5.4, vehicleCfg.lengthM * 1.32);

  const orbitStateRef = useRef({
    targetYaw: 2.42,
    targetPitch: 0.2,
    targetDist: baseDist,
    currentYaw: 2.42,
    currentPitch: 0.2,
    currentDist: baseDist,
    isDragging: false,
    lastInteractionMs: 0,
  });

  const dragOriginRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || cameraPreset === 'interior') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    orbitStateRef.current.isDragging = true;
    orbitStateRef.current.lastInteractionMs = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    origin.x = e.clientX;
    origin.y = e.clientY;

    const st = orbitStateRef.current;
    st.targetYaw -= dx * 0.0072;
    st.targetPitch = THREE.MathUtils.clamp(st.targetPitch + dy * 0.0046, 0.07, 0.72);
    st.lastInteractionMs = performance.now();
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragOriginRef.current && dragOriginRef.current.pointerId === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if already released
      }
      dragOriginRef.current = null;
      orbitStateRef.current.isDragging = false;
      orbitStateRef.current.lastInteractionMs = performance.now();
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!interactive || cameraPreset === 'interior') return;
    const st = orbitStateRef.current;
    const minD = vehicleCfg.isBike ? 2.4 : Math.max(3.6, vehicleCfg.lengthM * 0.88);
    const maxD = vehicleCfg.isBike ? 6.2 : Math.max(9.2, vehicleCfg.lengthM * 2.05);
    st.targetDist = THREE.MathUtils.clamp(st.targetDist + e.deltaY * 0.0045, minD, maxD);
    st.lastInteractionMs = performance.now();
  };

  if (contextLost) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#07090d] text-zinc-200 p-6">
        <p className="font-display text-lg font-medium tracking-wider uppercase text-white">
          3D Garage Viewport Interrupted
        </p>
        <button
          type="button"
          onClick={() => setContextLost(false)}
          className="mt-4 px-5 py-2.5 bg-white hover:bg-[#38bdf8] text-zinc-950 font-display text-xs font-medium tracking-[0.14em] uppercase transition-colors"
        >
          Restore Showroom
        </button>
      </div>
    );
  }

  const turntableRadius = vehicleCfg.isBike ? 2.35 : Math.max(3.35, vehicleCfg.lengthM * 0.62);

  return (
    <div
      className={`fixed inset-0 w-full h-full bg-[#0a0c10] select-none touch-none ${
        interactive && cameraPreset !== 'interior'
          ? 'cursor-grab active:cursor-grabbing'
          : 'cursor-default'
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 1.75]}
        camera={{ fov: 40, near: 0.1, far: 80, position: [4.2, 2.1, -5.0] }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.14,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          canvas.addEventListener(
            'webglcontextlost',
            (e) => {
              e.preventDefault();
              setContextLost(true);
            },
            false
          );
          canvas.addEventListener(
            'webglcontextrestored',
            () => {
              setContextLost(false);
            },
            false
          );
        }}
      >
        <color attach="background" args={['#090b0f']} />
        <fog attach="fog" args={['#090b0f', 12, 28]} />

        <GarageEnvironmentIBL />

        {/* 3-Point Dark Industrial Motorsport Lighting Rig */}
        <hemisphereLight args={['#94a3b8', '#14171d', 0.55]} />

        <directionalLight
          position={[4.5, 9.5, -4.5]}
          intensity={2.75}
          color="#fff6e8"
          castShadow={!isSoftwareGl}
          shadow-mapSize-width={isSoftwareGl ? 1024 : 2048}
          shadow-mapSize-height={isSoftwareGl ? 1024 : 2048}
          shadow-camera-near={1}
          shadow-camera-far={24}
          shadow-camera-left={-6.5}
          shadow-camera-right={6.5}
          shadow-camera-top={6.5}
          shadow-camera-bottom={-6.5}
          shadow-bias={-0.0004}
          shadow-normalBias={0.025}
        />

        <directionalLight position={[-6.5, 4.2, 3.5]} intensity={1.15} color="#cbd5e1" />

        {/* Crisp GTA Online cool ice-blue rim backlight for metallic silhouette separation */}
        <pointLight
          position={[0.5, 3.6, 6.2]}
          intensity={22}
          distance={16}
          decay={2}
          color="#38bdf8"
        />

        <pointLight
          position={[0, 5.4, 0]}
          intensity={14}
          distance={14}
          decay={2}
          color="#f8fafc"
        />

        <IndustrialGarageBay
          turntableRadius={turntableRadius}
          doorOpen={doorOpen}
          enableFloorReflections={!isSoftwareGl}
        />

        <GarageVehicleShowcase
          vehicleCfg={vehicleCfg}
          customization={customization}
          cameraPreset={cameraPreset}
          turntableGroupRef={turntableGroupRef}
        />

        <GarageOrbitCameraRig
          vehicleCfg={vehicleCfg}
          cameraPreset={cameraPreset}
          presetVersion={presetVersion}
          autoSpin={autoSpin}
          framingOffsetX={framingOffsetX}
          orbitStateRef={orbitStateRef}
        />
      </Canvas>
    </div>
  );
}

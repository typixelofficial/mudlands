import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { VehicleConfig } from '../physics/vehicleConfig';
import type { VehicleCustomization } from '../types/platform';
import {
  resolveDecalOption,
  resolvePaintOption,
  resolveRimOption,
} from '../shop/cosmeticCatalog';
import {
  createContactShadowTexture,
  createMudTerrainTireTexture,
} from '../world/textures';
import { JeepBodyModules } from '../scene/jeep/JeepBodyModules';
import { VehicleExteriorAssembly } from '../scene/jeep/VehicleExteriorAssembly';
import type { WindshieldHandle } from '../scene/jeep/WindshieldSystem';
import { detectSoftwareGl } from '../scene/detectSoftwareGl';

export type GarageCameraPreset = 'hero' | 'side' | 'rear' | 'front';

interface GarageShowroom3DProps {
  vehicleCfg: VehicleConfig;
  customization: VehicleCustomization;
  isVehicleOwned: boolean;
  cameraPreset: GarageCameraPreset;
  presetVersion: number;
  autoSpin: boolean;
}

/** Procedurally painted dark industrial concrete garage floor texture */
function createConcreteFloorTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  ctx.fillStyle = '#14171d';
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete troweling blotches & expansion joint seams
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

  // Subtle concrete slab joint lines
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

  // Roughness map with subtle damp oil/water sheen patches
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#8a8a8a';
  rctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 240; i++) {
    const px = Math.abs((Math.sin(i * 31.17) * 9123.31) % 1) * size;
    const py = Math.abs((Math.sin(i * 63.91) * 4512.71) % 1) * size;
    const rad = 14 + (i % 38);
    rctx.fillStyle = i % 3 === 0 ? 'rgba(65,65,65,0.38)' : 'rgba(170,170,170,0.22)';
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
    scene.environmentIntensity = 0.72;
    room.dispose();
    pmrem.dispose();

    return () => {
      scene.environment = prevEnv;
      envRT.dispose();
    };
  }, [gl, scene]);

  return null;
}

/** Moody dark charcoal industrial off-road garage bay with overhead studio light rigs */
function IndustrialGarageBay({ turntableRadius }: { turntableRadius: number }) {
  const floorTextures = useMemo(() => createConcreteFloorTexture(), []);

  useEffect(() => {
    return () => {
      floorTextures.map.dispose();
      floorTextures.roughnessMap.dispose();
    };
  }, [floorTextures]);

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
      {/* Main Concrete Garage Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[48, 48]} />
        <meshStandardMaterial
          map={floorTextures.map}
          roughnessMap={floorTextures.roughnessMap}
          roughness={0.58}
          metalness={0.18}
        />
      </mesh>

      {/* Elevated Industrial Showroom Turntable Platform */}
      <group position={[0, 0.015, 0]}>
        <mesh receiveShadow>
          <cylinderGeometry args={[turntableRadius, turntableRadius + 0.14, 0.03, 56]} />
          <meshStandardMaterial color="#181c23" roughness={0.42} metalness={0.48} />
        </mesh>
        {/* Brushed Steel Outer Bevel Ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
          <ringGeometry args={[turntableRadius - 0.06, turntableRadius + 0.02, 56]} />
          <meshStandardMaterial
            color="#f97316"
            emissive="#f97316"
            emissiveIntensity={0.45}
            roughness={0.35}
            metalness={0.6}
          />
        </mesh>
        {/* Subtle inner center alignment ring */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.017, 0]}>
          <ringGeometry args={[turntableRadius * 0.62, turntableRadius * 0.635, 48]} />
          <meshStandardMaterial color="#2a313d" roughness={0.5} metalness={0.6} />
        </mesh>
      </group>

      {/* Dark Corrugated Industrial Back & Side Garage Walls */}
      <mesh position={[0, 4.2, -10.5]} receiveShadow>
        <boxGeometry args={[28, 9, 0.4]} />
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

      {/* Industrial Roll-Up Garage Shutter Bay on Back Wall */}
      <group position={[0, 2.75, -10.22]}>
        <mesh>
          <boxGeometry args={[6.8, 5.5, 0.16]} />
          <meshStandardMaterial color="#141820" roughness={0.72} metalness={0.42} />
        </mesh>
        {/* Horizontal shutter ribs */}
        {[-2.1, -1.4, -0.7, 0, 0.7, 1.4, 2.1].map((y) => (
          <mesh key={y} position={[0, y, 0.09]}>
            <boxGeometry args={[6.6, 0.04, 0.04]} />
            <meshStandardMaterial color="#0a0c10" roughness={0.6} metalness={0.5} />
          </mesh>
        ))}
        {/* Amber hazard safety chevron stripe above garage door */}
        <mesh position={[0, 2.95, 0.08]}>
          <boxGeometry args={[7.1, 0.18, 0.14]} />
          <meshStandardMaterial color="#ca8a04" roughness={0.48} metalness={0.32} />
        </mesh>
      </group>

      {/* Structural Steel H-Beam Columns & Overhead Roof Trusses */}
      {bayPillars.map(([px, pz], idx) => (
        <group key={idx} position={[px, 4.2, pz]}>
          <mesh castShadow>
            <boxGeometry args={[0.36, 8.4, 0.36]} />
            <meshStandardMaterial color="#1b2029" roughness={0.52} metalness={0.76} />
          </mesh>
          {/* Yellow/black safety base collar */}
          <mesh position={[0, -3.75, 0]}>
            <boxGeometry args={[0.42, 0.9, 0.42]} />
            <meshStandardMaterial color="#b45309" roughness={0.55} metalness={0.25} />
          </mesh>
        </group>
      ))}

      {[-7.5, 0, 7.5].map((rz) => (
        <mesh key={rz} position={[0, 7.4, rz]}>
          <boxGeometry args={[17.6, 0.28, 0.28]} />
          <meshStandardMaterial color="#161b23" roughness={0.5} metalness={0.78} />
        </mesh>
      ))}

      {/* Suspended Overhead Studio LED Light Bars (Wreckfest / motorsport garage aesthetic) */}
      {[-2.2, 2.2].map((lx) => (
        <group key={lx} position={[lx, 6.2, -0.2]}>
          {/* Matte black fixture housing */}
          <mesh>
            <boxGeometry args={[0.42, 0.12, 6.4]} />
            <meshStandardMaterial color="#111419" roughness={0.5} metalness={0.7} />
          </mesh>
          {/* Emissive softbox light strip */}
          <mesh position={[0, -0.065, 0]}>
            <boxGeometry args={[0.34, 0.03, 6.2]} />
            <meshStandardMaterial
              color="#fffaf0"
              emissive="#fff4df"
              emissiveIntensity={2.8}
              roughness={0.2}
            />
          </mesh>
        </group>
      ))}

      {/* Subtle Warm Back-Wall Accent Light Tube */}
      <mesh position={[0, 5.95, -9.95]}>
        <boxGeometry args={[6.4, 0.08, 0.08]} />
        <meshStandardMaterial
          color="#fed7aa"
          emissive="#f97316"
          emissiveIntensity={1.6}
          roughness={0.3}
        />
      </mesh>

      {/* Authentic Garage Props Around Perimeter (never obstructing center vehicle) */}
      {/* Heavy red mechanic tool cabinet — rear right */}
      <group position={[6.1, 0, -7.8]} rotation={[0, -0.35, 0]}>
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

      {/* Stacked Spare Mud-Terrain Tyres — rear left */}
      <group position={[-6.2, 0, -7.4]}>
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

      {/* Industrial Oil Drums — rear right corner */}
      <group position={[7.4, 0, -5.2]}>
        {[
          [0, 0, '#1e3a5f'],
          [0.72, 0.42, '#b45309'],
        ].map(([dx, dz, col], idx) => (
          <mesh
            key={idx}
            position={[dx as number, 0.48, dz as number]}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.3, 0.3, 0.96, 18]} />
            <meshStandardMaterial color={col as string} roughness={0.46} metalness={0.52} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/**
 * Renders the EXACT real 3D vehicle model (JeepBodyModules for jeep_4x4, VehicleExteriorAssembly
 * for the other 6 vehicles) + all 4 sculpted off-road wheels, rims, calipers, struts & contact shadow,
 * physically grounded flush to y = 0.03 on the garage turntable.
 */
function GarageVehicleShowcase({
  vehicleCfg,
  customization,
  isVehicleOwned,
  turntableGroupRef,
}: {
  vehicleCfg: VehicleConfig;
  customization: VehicleCustomization;
  isVehicleOwned: boolean;
  turntableGroupRef: React.RefObject<THREE.Group | null>;
}) {
  const paintOpt = useMemo(() => resolvePaintOption(customization.paintId), [customization.paintId]);
  const decalOpt = useMemo(() => resolveDecalOption(customization.decalId), [customization.decalId]);
  const rimOpt = useMemo(() => resolveRimOption(customization.rimId), [customization.rimId]);

  // Show authentic default factory paint on unowned showcase vehicles or non-starter vehicles using starter olive
  const effectivePaintHex = !isVehicleOwned
    ? vehicleCfg.defaultPaintHex
    : customization.paintId === 'paint_olive_expedition' && vehicleCfg.id !== 'malabar-4x4-mk1'
      ? vehicleCfg.defaultPaintHex
      : paintOpt.hex;

  const isTractor = vehicleCfg.category === 'tractor';
  const isHeavyCommercial =
    vehicleCfg.category === 'flatbed_truck' ||
    vehicleCfg.category === 'recovery_truck' ||
    vehicleCfg.category === 'log_truck' ||
    vehicleCfg.category === 'cargo_truck';

  const wheelRadius = vehicleCfg.wheelRadius;
  const wheelWidth = vehicleCfg.wheelWidth;

  // Compute exact wheel resting local Y & chassis lift so tyre bottoms touch the turntable flush (y = 0.032)
  const restDroop = vehicleCfg.suspensionRestLength * 0.56;
  const minWheelBottomLocalY = useMemo(() => {
    let minBottom = Infinity;
    for (const w of vehicleCfg.wheels) {
      const rScale = isTractor ? (w.isFront ? 0.84 : 1.22) : 1.0;
      const groundAlignY = (rScale - 1.0) * wheelRadius;
      const hubY = w.anchor[1] - restDroop + groundAlignY;
      const bottomY = hubY - wheelRadius * rScale;
      if (bottomY < minBottom) minBottom = bottomY;
    }
    return minBottom;
  }, [vehicleCfg, isTractor, wheelRadius, restDroop]);

  const chassisLiftY = 0.032 - minWheelBottomLocalY;

  const bodyDamageOverlayRef = useRef<THREE.Group>(null);
  const frontBumperRef = useRef<THREE.Group>(null);
  const windshieldRef = useRef<WindshieldHandle>(null);
  const leftHeadlightRef = useRef<THREE.SpotLight>(null);
  const rightHeadlightRef = useRef<THREE.SpotLight>(null);
  const leftTargetRef = useRef<THREE.Object3D>(null);
  const rightTargetRef = useRef<THREE.Object3D>(null);

  const assets = useMemo(() => {
    const hw = wheelWidth * 0.5;
    const rRim = wheelRadius * 0.54;
    const rOuter = wheelRadius;
    const pts = [
      new THREE.Vector2(rRim, -hw * 0.88),
      new THREE.Vector2(rRim + (rOuter - rRim) * 0.42, -hw * 1.03),
      new THREE.Vector2(rOuter * 0.96, -hw * 0.95),
      new THREE.Vector2(rOuter, -hw * 0.82),
      new THREE.Vector2(rOuter, hw * 0.82),
      new THREE.Vector2(rOuter * 0.96, hw * 0.95),
      new THREE.Vector2(rRim + (rOuter - rRim) * 0.42, hw * 1.03),
      new THREE.Vector2(rRim, hw * 0.88),
    ];
    const tireProfileGeo = new THREE.LatheGeometry(pts, 28);
    tireProfileGeo.rotateZ(Math.PI / 2);

    const helixPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 36; i++) {
      const t = i / 36;
      const a = t * 6 * Math.PI * 2;
      helixPts.push(new THREE.Vector3(Math.cos(a) * 0.072, t - 0.5, Math.sin(a) * 0.072));
    }
    const coilSpringGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(helixPts),
      38,
      0.011,
      6,
      false
    );

    return {
      tireProfileGeo,
      coilSpringGeo,
      tireTex: createMudTerrainTireTexture(),
      shadowTex: createContactShadowTexture(),
      leftHeadlightMat: new THREE.MeshStandardMaterial({
        color: '#fff9eb',
        emissive: '#ffebd0',
        emissiveIntensity: 1.85,
        roughness: 0.1,
      }),
      rightHeadlightMat: new THREE.MeshStandardMaterial({
        color: '#fff9eb',
        emissive: '#ffebd0',
        emissiveIntensity: 1.85,
        roughness: 0.1,
      }),
      roofBarMat: new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fff6e0',
        emissiveIntensity: 0.35,
        roughness: 0.15,
      }),
      brakeLightMat: new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        emissive: '#ef4444',
        emissiveIntensity: 0.85,
        roughness: 0.2,
      }),
      reverseLightMat: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        emissive: '#ffffff',
        emissiveIntensity: 0.08,
        roughness: 0.2,
      }),
      leftIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#d97706',
        emissive: '#f59e0b',
        emissiveIntensity: 0.55,
        roughness: 0.24,
      }),
      rightIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#d97706',
        emissive: '#f59e0b',
        emissiveIntensity: 0.55,
        roughness: 0.24,
      }),
      leftBeamMat: new THREE.MeshBasicMaterial({
        color: '#ffefd0',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
      rightBeamMat: new THREE.MeshBasicMaterial({
        color: '#ffefd0',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    };
  }, [wheelRadius, wheelWidth]);

  useEffect(() => {
    // Keep vehicle headlights purely emissive glow in showroom (spotlights stay 0 to avoid blowing out garage walls)
    if (leftHeadlightRef.current) leftHeadlightRef.current.intensity = 0;
    if (rightHeadlightRef.current) rightHeadlightRef.current.intensity = 0;
    if (bodyDamageOverlayRef.current) bodyDamageOverlayRef.current.visible = false;
  }, [vehicleCfg.id]);

  useEffect(() => {
    return () => {
      assets.tireProfileGeo.dispose();
      assets.coilSpringGeo.dispose();
      assets.tireTex.map.dispose();
      assets.tireTex.bumpMap.dispose();
      assets.shadowTex.dispose();
      assets.leftHeadlightMat.dispose();
      assets.rightHeadlightMat.dispose();
      assets.roofBarMat.dispose();
      assets.brakeLightMat.dispose();
      assets.reverseLightMat.dispose();
      assets.leftIndicatorMat.dispose();
      assets.rightIndicatorMat.dispose();
      assets.leftBeamMat.dispose();
      assets.rightBeamMat.dispose();
    };
  }, [assets]);

  const spokes = [0, 1, 2, 3, 4, 5];

  return (
    <group ref={turntableGroupRef} name={`GarageVehicle-${vehicleCfg.id}`}>
      {/* Grounded contact shadow directly beneath the tires on the turntable */}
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

      {/* Main Vehicle Chassis Assembly positioned flush on turntable */}
      <group position={[0, chassisLiftY, 0]}>
        {vehicleCfg.category === 'jeep_4x4' ? (
          <JeepBodyModules
            leftHeadlightMat={assets.leftHeadlightMat}
            rightHeadlightMat={assets.rightHeadlightMat}
            roofBarMat={assets.roofBarMat}
            brakeLightMat={assets.brakeLightMat}
            reverseLightMat={assets.reverseLightMat}
            leftIndicatorMat={assets.leftIndicatorMat}
            rightIndicatorMat={assets.rightIndicatorMat}
            leftBeamMat={assets.leftBeamMat}
            rightBeamMat={assets.rightBeamMat}
            bodyDamageOverlayRef={bodyDamageOverlayRef}
            frontBumperRef={frontBumperRef}
            tireMap={assets.tireTex.map}
            tireBumpMap={assets.tireTex.bumpMap}
            windshieldRef={windshieldRef}
            leftHeadlightRef={leftHeadlightRef}
            rightHeadlightRef={rightHeadlightRef}
            leftTargetRef={leftTargetRef}
            rightTargetRef={rightTargetRef}
            paintHex={effectivePaintHex}
            paintRoughness={isVehicleOwned ? paintOpt.roughness : 0.42}
            paintMetalness={isVehicleOwned ? paintOpt.metalness : 0.34}
            decalHex={isVehicleOwned ? decalOpt.hex : ''}
            showRoofCargo={isVehicleOwned ? customization.roofRack : true}
            showBullbarTrim={isVehicleOwned ? customization.bullbarTrim : true}
          />
        ) : (
          <VehicleExteriorAssembly
            vehicleCfg={vehicleCfg}
            leftHeadlightMat={assets.leftHeadlightMat}
            rightHeadlightMat={assets.rightHeadlightMat}
            roofBarMat={assets.roofBarMat}
            brakeLightMat={assets.brakeLightMat}
            reverseLightMat={assets.reverseLightMat}
            leftIndicatorMat={assets.leftIndicatorMat}
            rightIndicatorMat={assets.rightIndicatorMat}
            leftBeamMat={assets.leftBeamMat}
            rightBeamMat={assets.rightBeamMat}
            bodyDamageOverlayRef={bodyDamageOverlayRef}
            frontBumperRef={frontBumperRef}
            windshieldRef={windshieldRef}
            leftHeadlightRef={leftHeadlightRef}
            rightHeadlightRef={rightHeadlightRef}
            leftTargetRef={leftTargetRef}
            rightTargetRef={rightTargetRef}
            paintHex={effectivePaintHex}
            paintRoughness={isVehicleOwned ? paintOpt.roughness : 0.4}
            paintMetalness={isVehicleOwned ? paintOpt.metalness : 0.36}
            decalHex={isVehicleOwned ? decalOpt.hex : ''}
            showBullbarTrim={isVehicleOwned ? customization.bullbarTrim : true}
          />
        )}

        {/* Suspension Struts & Lower Control Arms */}
        <group name="Garage-Suspension">
          {vehicleCfg.wheels.map((w) => {
            const hubY = w.anchor[1] - restDroop;
            const topY = w.anchor[1] + 0.34;
            const strutLen = Math.max(0.22, topY - hubY);
            const innerX = Math.sign(w.anchor[0]) * 0.34;
            const innerY = -0.06;
            const dx = w.anchor[0] - innerX;
            const dy = hubY - innerY;
            const armLen = Math.hypot(dx, dy);
            return (
              <group key={`g-susp-${vehicleCfg.id}-${w.id}`}>
                <group
                  position={[w.anchor[0] * 0.8, (topY + hubY) * 0.5, w.anchor[2]]}
                  scale={[1, strutLen, 1]}
                >
                  <mesh>
                    <cylinderGeometry args={[0.036, 0.036, 1.0, 10]} />
                    <meshStandardMaterial color="#f97316" roughness={0.32} metalness={0.65} />
                  </mesh>
                  <mesh geometry={assets.coilSpringGeo}>
                    <meshStandardMaterial color="#1f242c" roughness={0.42} metalness={0.78} />
                  </mesh>
                </group>
                <mesh
                  position={[(innerX + w.anchor[0]) * 0.5, (innerY + hubY) * 0.5, w.anchor[2]]}
                  rotation={[0, 0, Math.atan2(dy, dx)]}
                  scale={[armLen, 1, 1]}
                >
                  <boxGeometry args={[1.0, 0.06, 0.075]} />
                  <meshStandardMaterial color="#272c35" roughness={0.52} metalness={0.78} />
                </mesh>
              </group>
            );
          })}
        </group>

        {/* Four Authentic Off-Road / Commercial / Agricultural Wheels */}
        <group name="Garage-Wheels">
          {vehicleCfg.wheels.map((w) => {
            const isLeft = w.anchor[0] < 0;
            const outDir = isLeft ? -1 : 1;
            const rScale = isTractor ? (w.isFront ? 0.84 : 1.22) : 1.0;
            const wScale = isTractor ? (w.isFront ? 0.72 : 1.24) : 1.0;
            const groundAlignY = (rScale - 1.0) * wheelRadius;
            const hubY = w.anchor[1] - restDroop + groundAlignY;
            // Subtle turned front wheels (14 deg) for iconic showroom stance
            const showroomSteer = w.isFront ? 0.22 : 0;

            const rimColor = isTractor
              ? '#eab308'
              : isHeavyCommercial
                ? '#94a3b8'
                : isVehicleOwned
                  ? rimOpt.spokeHex
                  : '#94a3b8';
            const ringColor = isTractor
              ? '#ea580c'
              : isHeavyCommercial
                ? '#475569'
                : isVehicleOwned
                  ? rimOpt.beadlockHex
                  : '#f97316';

            return (
              <group
                key={`g-wheel-${vehicleCfg.id}-${w.id}`}
                position={[w.anchor[0], hubY, w.anchor[2]]}
                rotation={[0, showroomSteer, 0]}
              >
                {/* Red Brake Caliper */}
                <mesh position={[isLeft ? 0.09 : -0.09, 0.05, 0.14]}>
                  <boxGeometry args={[0.08, 0.14, 0.11]} />
                  <meshStandardMaterial color="#dc2626" roughness={0.35} metalness={0.58} />
                </mesh>

                <group scale={[wScale, rScale, rScale]}>
                  {/* Sculpted Mud-Terrain Tyre */}
                  <mesh geometry={assets.tireProfileGeo} castShadow receiveShadow>
                    <meshStandardMaterial
                      map={assets.tireTex.map}
                      bumpMap={assets.tireTex.bumpMap}
                      bumpScale={isTractor ? 0.11 : 0.075}
                      roughness={0.88}
                      metalness={0.05}
                    />
                  </mesh>

                  {/* Deep-Dish Wheel Barrel */}
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry
                      args={[wheelRadius * 0.55, wheelRadius * 0.55, wheelWidth * 0.88, 22]}
                    />
                    <meshStandardMaterial
                      color={isTractor ? '#ca8a04' : '#20242c'}
                      roughness={0.32}
                      metalness={isTractor ? 0.52 : 0.86}
                    />
                  </mesh>

                  {/* Commercial / Tractor Disc Face */}
                  {(isHeavyCommercial || isTractor) && (
                    <mesh
                      position={[outDir * (wheelWidth * 0.38), 0, 0]}
                      rotation={[0, 0, Math.PI / 2]}
                    >
                      <cylinderGeometry args={[wheelRadius * 0.5, wheelRadius * 0.5, 0.045, 22]} />
                      <meshStandardMaterial
                        color={rimColor}
                        roughness={isTractor ? 0.38 : 0.3}
                        metalness={isTractor ? 0.45 : 0.84}
                      />
                    </mesh>
                  )}

                  {/* 6 Spokes + Chrome Lug Nuts */}
                  {spokes.map((s) => {
                    const ang = (s / 6) * Math.PI * 2;
                    return (
                      <group key={`sp-${s}`} rotation={[ang, 0, 0]}>
                        {!isHeavyCommercial && !isTractor && (
                          <mesh position={[outDir * (wheelWidth * 0.42), wheelRadius * 0.28, 0]}>
                            <boxGeometry args={[0.028, wheelRadius * 0.46, 0.056]} />
                            <meshStandardMaterial color={rimColor} roughness={0.26} metalness={0.88} />
                          </mesh>
                        )}
                        <mesh
                          position={[outDir * (wheelWidth * 0.46), wheelRadius * 0.24, 0]}
                          rotation={[0, 0, Math.PI / 2]}
                        >
                          <cylinderGeometry args={[0.013, 0.013, 0.028, 6]} />
                          <meshStandardMaterial color="#e2e8f0" roughness={0.18} metalness={0.95} />
                        </mesh>
                      </group>
                    );
                  })}

                  {/* Vented Brake Rotor */}
                  <mesh
                    position={[isLeft ? wheelWidth * 0.32 : -wheelWidth * 0.32, 0, 0]}
                    rotation={[0, 0, Math.PI / 2]}
                  >
                    <cylinderGeometry args={[wheelRadius * 0.44, wheelRadius * 0.44, 0.028, 18]} />
                    <meshStandardMaterial color="#94a3b8" roughness={0.26} metalness={0.92} />
                  </mesh>

                  {/* Outer Beadlock Ring */}
                  <mesh
                    position={[outDir * (wheelWidth * 0.47), 0, 0]}
                    rotation={[0, Math.PI / 2, 0]}
                  >
                    <torusGeometry args={[wheelRadius * 0.52, 0.022, 8, 24]} />
                    <meshStandardMaterial color={ringColor} roughness={0.34} metalness={0.62} />
                  </mesh>

                  {/* Center Hub Cap */}
                  <mesh
                    position={[outDir * (wheelWidth * 0.49), 0, 0]}
                    rotation={[0, 0, Math.PI / 2]}
                  >
                    <cylinderGeometry
                      args={[
                        isHeavyCommercial ? 0.095 : 0.072,
                        isHeavyCommercial ? 0.11 : 0.088,
                        0.08,
                        12,
                      ]}
                    />
                    <meshStandardMaterial
                      color={isTractor ? '#1f2937' : '#94a3b8'}
                      roughness={0.28}
                      metalness={0.88}
                    />
                  </mesh>
                </group>
              </group>
            );
          })}
        </group>
      </group>
    </group>
  );
}

const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();

/** Smooth damped 360-degree interactive orbit & zoom camera rig for vehicle inspection */
function GarageOrbitCameraRig({
  vehicleLengthM,
  vehicleHeightM,
  cameraPreset,
  presetVersion,
  autoSpin,
  orbitStateRef,
}: {
  vehicleLengthM: number;
  vehicleHeightM: number;
  cameraPreset: GarageCameraPreset;
  presetVersion: number;
  autoSpin: boolean;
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
  const baseDist = Math.max(5.6, vehicleLengthM * 1.38);

  useEffect(() => {
    const st = orbitStateRef.current;
    // Slight front-right 3/4 hero angle (matching Wreckfest 2 showroom framing — offset slightly right of left info panel)
    if (cameraPreset === 'hero') {
      st.targetYaw = 2.42;
      st.targetPitch = 0.22;
      st.targetDist = baseDist;
    } else if (cameraPreset === 'side') {
      st.targetYaw = Math.PI / 2;
      st.targetPitch = 0.16;
      st.targetDist = baseDist * 1.06;
    } else if (cameraPreset === 'rear') {
      st.targetYaw = 0.62;
      st.targetPitch = 0.24;
      st.targetDist = baseDist * 1.02;
    } else if (cameraPreset === 'front') {
      st.targetYaw = Math.PI - 0.12;
      st.targetPitch = 0.18;
      st.targetDist = baseDist * 0.96;
    }
  }, [cameraPreset, presetVersion, baseDist, orbitStateRef]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = orbitStateRef.current;

    // Gentle idle turntable drift after 3.2s of inactivity
    const now = performance.now();
    if (autoSpin && !st.isDragging && now - st.lastInteractionMs > 3200) {
      st.targetYaw += dt * 0.14;
    }

    const damp = 1 - Math.exp(-7.5 * dt);
    st.currentYaw += (st.targetYaw - st.currentYaw) * damp;
    st.currentPitch += (st.targetPitch - st.currentPitch) * damp;
    st.currentDist += (st.targetDist - st.currentDist) * damp;

    const targetY = Math.max(0.85, vehicleHeightM * 0.45);
    // Offset camera target slightly left (-0.38 on X in camera-right space) so the 3D truck sits cleanly right-of-center beside the left spec panel
    const sinY = Math.sin(st.currentYaw);
    const cosY = Math.cos(st.currentYaw);
    const cosP = Math.cos(st.currentPitch);
    const sinP = Math.sin(st.currentPitch);

    const rightX = cosY;
    const rightZ = -sinY;
    const framingOffset = -0.32;

    _camTarget.set(rightX * framingOffset, targetY, rightZ * framingOffset);
    _camPos.set(
      _camTarget.x + sinY * cosP * st.currentDist,
      _camTarget.y + sinP * st.currentDist,
      _camTarget.z + cosY * cosP * st.currentDist
    );

    camera.position.copy(_camPos);
    camera.lookAt(_camTarget);
  });

  return null;
}

export function GarageShowroom3D({
  vehicleCfg,
  customization,
  isVehicleOwned,
  cameraPreset,
  presetVersion,
  autoSpin,
}: GarageShowroom3DProps) {
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const [contextLost, setContextLost] = useState(false);
  const turntableGroupRef = useRef<THREE.Group | null>(null);

  const baseDist = Math.max(5.6, vehicleCfg.lengthM * 1.38);
  const orbitStateRef = useRef({
    targetYaw: 2.42,
    targetPitch: 0.22,
    targetDist: baseDist,
    currentYaw: 2.42,
    currentPitch: 0.22,
    currentDist: baseDist,
    isDragging: false,
    lastInteractionMs: 0,
  });

  const dragOriginRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOriginRef.current = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    orbitStateRef.current.isDragging = true;
    orbitStateRef.current.lastInteractionMs = performance.now();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = dragOriginRef.current;
    if (!origin || origin.pointerId !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    origin.x = e.clientX;
    origin.y = e.clientY;

    const st = orbitStateRef.current;
    st.targetYaw -= dx * 0.0072;
    st.targetPitch = THREE.MathUtils.clamp(st.targetPitch + dy * 0.0046, 0.08, 0.72);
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
    const st = orbitStateRef.current;
    const minD = Math.max(3.8, vehicleCfg.lengthM * 0.92);
    const maxD = Math.max(9.5, vehicleCfg.lengthM * 2.1);
    st.targetDist = THREE.MathUtils.clamp(st.targetDist + e.deltaY * 0.0045, minD, maxD);
    st.lastInteractionMs = performance.now();
  };

  if (contextLost) {
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center bg-[#0b0d10] text-zinc-200 p-6">
        <p className="font-display text-lg font-bold tracking-wider text-white">
          3D GARAGE VIEWPORT INTERRUPTED
        </p>
        <button
          type="button"
          onClick={() => setContextLost(false)}
          className="mt-4 px-5 py-2.5 bg-[#f97316] hover:bg-[#fb923c] text-zinc-950 font-display text-xs font-bold tracking-wider uppercase"
        >
          Restore Showroom
        </button>
      </div>
    );
  }

  const turntableRadius = Math.max(3.35, vehicleCfg.lengthM * 0.62);

  return (
    <div
      className="fixed inset-0 w-full h-full bg-[#0a0c10] cursor-grab active:cursor-grabbing select-none touch-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
    >
      <Canvas
        shadows={!isSoftwareGl}
        dpr={isSoftwareGl ? 1 : [1, 1.75]}
        camera={{ fov: 40, near: 0.1, far: 80, position: [4.2, 2.2, -5.2] }}
        gl={{
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.12,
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
        <color attach="background" args={['#0a0c10']} />
        <fog attach="fog" args={['#0a0c10', 11, 27]} />

        <GarageEnvironmentIBL />

        {/* 3-Point Dark Motorsport Garage Lighting Rig */}
        <hemisphereLight args={['#94a3b8', '#14171d', 0.55]} />

        {/* Overhead Studio Key Light with tight shadow bounds */}
        <directionalLight
          position={[4.5, 9.5, -4.5]}
          intensity={2.45}
          color="#fff5e4"
          castShadow={!isSoftwareGl}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={1}
          shadow-camera-far={24}
          shadow-camera-left={-6.5}
          shadow-camera-right={6.5}
          shadow-camera-top={6.5}
          shadow-camera-bottom={-6.5}
          shadow-bias={-0.0004}
          shadow-normalBias={0.025}
        />

        {/* Cool Fill Light from opposite side */}
        <directionalLight position={[-6.5, 4.2, 3.5]} intensity={0.95} color="#cbd5e1" />

        {/* Warm Orange-Amber Rim Backlight (Wreckfest 2 metallic edge separation) */}
        <pointLight
          position={[0.5, 3.6, 6.2]}
          intensity={18}
          distance={16}
          decay={2}
          color="#fb923c"
        />

        {/* Subtle overhead softbox fill directly above turntable */}
        <pointLight
          position={[0, 5.4, 0]}
          intensity={12}
          distance={14}
          decay={2}
          color="#f8fafc"
        />

        <IndustrialGarageBay turntableRadius={turntableRadius} />

        <GarageVehicleShowcase
          vehicleCfg={vehicleCfg}
          customization={customization}
          isVehicleOwned={isVehicleOwned}
          turntableGroupRef={turntableGroupRef}
        />

        <GarageOrbitCameraRig
          vehicleLengthM={vehicleCfg.lengthM}
          vehicleHeightM={vehicleCfg.heightM}
          cameraPreset={cameraPreset}
          presetVersion={presetVersion}
          autoSpin={autoSpin}
          orbitStateRef={orbitStateRef}
        />
      </Canvas>
    </div>
  );
}

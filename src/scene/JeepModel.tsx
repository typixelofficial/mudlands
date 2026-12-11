import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { VehicleFrameState } from '../physics/rapierVehicle';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { createContactShadowTexture } from '../world/textures';
import { JeepInteriorModule, type JeepInteriorHandle } from './jeep/JeepInteriorModule';
import type { WindshieldHandle } from './jeep/WindshieldSystem';
import { CargoAndTrailerVisuals } from './CargoAndTrailerVisuals';
import type { WeatherType } from '../types/game';
import { useGameStore } from '../store/useGameStore';
import { resolveEffectiveVehicleBuild } from '../shop/cosmeticCatalog';
import { ProductionVehicleModel } from './vehicles/ProductionVehicleModel';
import { VehicleWheelAssembly } from './vehicles/VehicleWheelAssembly';
import { CustomizationAttachments } from './vehicles/CustomizationAttachments';

export interface JeepModelHandle {
  syncFromPhysics: (params: {
    frame: VehicleFrameState;
    dt: number;
    time: number;
    weather: WeatherType;
    odometerKm: number;
    interiorLightOn: boolean;
    defogOn: boolean;
    seatBeltOn: boolean;
    musicPlaying: boolean;
    musicVolume: number;
    audioMuted: boolean;
    highBeamOn?: boolean;
  }) => { wiperSpeed: number };
  setRearMirrorTexture: (tex: THREE.Texture | null) => void;
  getChassisObject: () => THREE.Group | null;
}

const PARTICLE_COUNT = 120;
const _dummy = new THREE.Object3D();
const _pColor = new THREE.Color();

interface SprayParticle {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
}

/**
 * Overhauled Modular MALABAR 4x4 MK-I Jeep Assembly (4.0m L x 1.8m W x 1.9m H):
 * - Detailed sculpted JeepBodyModules + integrated WindshieldSystem
 * - Complete first-person JeepInteriorModule with live instrument cluster & moving controls
 * - Profiled LatheGeometry mud-terrain tyres + 6-spoke deep-dish off-road alloy rims + lug nuts
 * - Visible helical coil springs, twin-tube shock struts, control arms, vented rotors & red calipers
 * - Surface-reactive mud clods, water splash plumes & laterite dust particles
 */
export const JeepModel = forwardRef<JeepModelHandle>(function JeepModel(_, ref) {
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const customization = useGameStore((s) => s.customization);
  const vehicleCfg = useMemo(() => getVehicleConfigById(activeVehicleId), [activeVehicleId]);
  const build = useMemo(
    () => resolveEffectiveVehicleBuild(customization, vehicleCfg.id, vehicleCfg.defaultPaintHex),
    [customization, vehicleCfg.id, vehicleCfg.defaultPaintHex]
  );
  const effectivePaintHex = build.paintHex;
  const isBike = Boolean(vehicleCfg.isBike);

  const chassisGroupRef = useRef<THREE.Group>(null);
  const interiorRef = useRef<JeepInteriorHandle>(null);
  const windshieldRef = useRef<WindshieldHandle>(null);

  const wheelSteerRefs = useRef<Array<THREE.Group | null>>([null, null, null, null]);
  const wheelSpinRefs = useRef<Array<THREE.Group | null>>([null, null, null, null]);
  const tireMeshRefs = useRef<Array<THREE.Mesh | null>>([null, null, null, null]);
  const strutRefs = useRef<Array<THREE.Group | null>>([null, null, null, null]);
  const controlArmRefs = useRef<Array<THREE.Mesh | null>>([null, null, null, null]);
  const contactShadowRef = useRef<THREE.Mesh>(null);
  const bodyDamageOverlayRef = useRef<THREE.Group>(null);
  const frontBumperRef = useRef<THREE.Group>(null);
  const bikeMotionRef = useRef<{ steerAngle: number; spinAngle: number }>({
    steerAngle: 0,
    spinAngle: 0,
  });

  const leftHeadlightRef = useRef<THREE.SpotLight>(null);
  const rightHeadlightRef = useRef<THREE.SpotLight>(null);
  const leftTargetRef = useRef<THREE.Object3D>(null);
  const rightTargetRef = useRef<THREE.Object3D>(null);

  const sprayMeshRef = useRef<THREE.InstancedMesh>(null);

  const particlesRef = useRef<SprayParticle[]>(
    Array.from({ length: PARTICLE_COUNT }, () => ({
      active: false,
      life: 0,
      maxLife: 0.6,
      pos: new THREE.Vector3(0, -100, 0),
      vel: new THREE.Vector3(),
      scale: 0.1,
      color: new THREE.Color('#5a3921'),
    }))
  );
  const particleCursorRef = useRef(0);

  const vehicleCfgRef = useRef(vehicleCfg);
  vehicleCfgRef.current = vehicleCfg;

  // Dynamic gameplay light materials & ground contact shadow texture
  const {
    shadowTex,
    leftHeadlightMat,
    rightHeadlightMat,
    roofBarMat,
    brakeLightMat,
    reverseLightMat,
    leftIndicatorMat,
    rightIndicatorMat,
    leftBeamMat,
    rightBeamMat,
  } = useMemo(() => {
    return {
      shadowTex: createContactShadowTexture(),
      leftHeadlightMat: new THREE.MeshStandardMaterial({
        color: '#fff8e7',
        emissive: '#ffefd1',
        emissiveIntensity: 0.05,
        roughness: 0.1,
      }),
      rightHeadlightMat: new THREE.MeshStandardMaterial({
        color: '#fff8e7',
        emissive: '#ffefd1',
        emissiveIntensity: 0.05,
        roughness: 0.1,
      }),
      roofBarMat: new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: '#fff6e0',
        emissiveIntensity: 0.05,
        roughness: 0.12,
      }),
      brakeLightMat: new THREE.MeshStandardMaterial({
        color: '#b91c1c',
        emissive: '#ef4444',
        emissiveIntensity: 0.15,
        roughness: 0.2,
      }),
      reverseLightMat: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        emissive: '#ffffff',
        emissiveIntensity: 0.05,
        roughness: 0.2,
      }),
      leftIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#b45309',
        emissive: '#f59e0b',
        emissiveIntensity: 0.1,
        roughness: 0.24,
      }),
      rightIndicatorMat: new THREE.MeshStandardMaterial({
        color: '#b45309',
        emissive: '#f59e0b',
        emissiveIntensity: 0.1,
        roughness: 0.24,
      }),
      leftBeamMat: new THREE.MeshBasicMaterial({
        color: '#ffefd0',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      rightBeamMat: new THREE.MeshBasicMaterial({
        color: '#ffefd0',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    };
  }, []);

  useEffect(() => {
    if (leftHeadlightRef.current && leftTargetRef.current) {
      leftHeadlightRef.current.target = leftTargetRef.current;
    }
    if (rightHeadlightRef.current && rightTargetRef.current) {
      rightHeadlightRef.current.target = rightTargetRef.current;
    }
  }, [vehicleCfg.id]);

  useEffect(() => {
    return () => {
      shadowTex.dispose();
      leftHeadlightMat.dispose();
      rightHeadlightMat.dispose();
      roofBarMat.dispose();
      brakeLightMat.dispose();
      reverseLightMat.dispose();
      leftIndicatorMat.dispose();
      rightIndicatorMat.dispose();
      leftBeamMat.dispose();
      rightBeamMat.dispose();
    };
  }, [
    shadowTex,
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

  useImperativeHandle(ref, () => ({
    getChassisObject: () => chassisGroupRef.current,
    setRearMirrorTexture: (tex: THREE.Texture | null) => {
      interiorRef.current?.setRearMirrorTexture(tex);
    },
    syncFromPhysics({
      frame,
      dt,
      time,
      weather,
      odometerKm,
      interiorLightOn,
      defogOn,
      seatBeltOn,
      musicPlaying,
      musicVolume,
      audioMuted,
      highBeamOn,
    }) {
      const chassis = chassisGroupRef.current;
      if (!chassis) return { wiperSpeed: 0 };

      chassis.position.copy(frame.position);
      chassis.quaternion.copy(frame.quaternion);

      // 1. Update each articulating wheel hub, steering, spin, coil-over strut & control arm
      const currentCfg = vehicleCfgRef.current;
      const tractorMode = currentCfg.category === 'tractor';
      for (let i = 0; i < 4; i++) {
        const w = frame.wheels[i];
        const steerGroup = wheelSteerRefs.current[i];
        const spinGroup = wheelSpinRefs.current[i];
        const strutGroup = strutRefs.current[i];
        const arm = controlArmRefs.current[i];
        const wheelSpec = currentCfg.wheels[i];
        const anchor = wheelSpec.anchor;

        // Tractor rear tyres are visually larger (1.22x) and front tyres slimmer (0.84x);
        // shift hub Y so tyre bottom stays flush on the terrain contact point!
        const rScale = tractorMode ? (wheelSpec.isFront ? 0.84 : 1.22) : 1.0;
        const groundAlignY = (rScale - 1.0) * currentCfg.wheelRadius;

        if (steerGroup) {
          steerGroup.position.set(w.localPosition.x, w.localPosition.y + groundAlignY, w.localPosition.z);
          steerGroup.rotation.y = w.steerAngle;
        }
        if (spinGroup) {
          spinGroup.rotation.x = -w.spinAngle;
        }
        // Visually flatten/bulge punctured or severely under-inflated tyres
        const tireMesh = tireMeshRefs.current[i];
        if (tireMesh) {
          if (w.punctured) {
            tireMesh.scale.set(1.08, 0.84, 0.84);
          } else {
            const bulge = THREE.MathUtils.clamp((26 - w.tyrePressurePsi) * 0.004, 0, 0.06);
            tireMesh.scale.set(1 + bulge, 1 - bulge * 0.45, 1 - bulge * 0.45);
          }
        }
        if (strutGroup) {
          const topY = anchor[1] + 0.34;
          const strutLen = Math.max(0.18, topY - w.localPosition.y);
          strutGroup.position.set(anchor[0] * 0.8, (topY + w.localPosition.y) * 0.5, anchor[2]);
          strutGroup.scale.set(1, strutLen, 1);
        }
        if (arm) {
          const innerX = Math.sign(anchor[0]) * 0.34;
          const innerY = -0.06;
          const dx = w.localPosition.x - innerX;
          const dy = w.localPosition.y - innerY;
          const len = Math.hypot(dx, dy);
          arm.position.set((innerX + w.localPosition.x) * 0.5, (innerY + w.localPosition.y) * 0.5, anchor[2]);
          arm.rotation.z = Math.atan2(dy, dx);
          arm.scale.set(len, 1, 1);
        }
      }

      // 1A. Sync motorcycle steering fork & spoked wheel rotation imperatively
      if (currentCfg.isBike) {
        bikeMotionRef.current.steerAngle = frame.wheels[0].steerAngle;
        bikeMotionRef.current.spinAngle = frame.wheels[0].spinAngle;
      }

      // 1B. Body damage scuffs & slight bumper impact twist when body health drops
      const bodyHealth = frame.telemetry.components.body;
      if (bodyDamageOverlayRef.current) {
        bodyDamageOverlayRef.current.visible = bodyHealth < 82;
      }
      if (frontBumperRef.current) {
        const dentFactor = THREE.MathUtils.clamp((75 - bodyHealth) / 75, 0, 1);
        frontBumperRef.current.rotation.z = dentFactor * 0.045;
        frontBumperRef.current.position.z = dentFactor * 0.05;
      }

      // 2. Sync complete first-person cockpit controls, pedals, driver rig, seat belt & stereo
      interiorRef.current?.syncTelemetry({
        telemetry: frame.telemetry,
        odometerKm,
        interiorLightOn,
        seatBeltOn,
        musicPlaying,
        musicVolume,
        audioMuted,
        dt,
      });

      // 3. Sync 3D windshield rain droplets, streaks, mud splashes, fog & working wipers
      const rainIntensity = weather === 'rain' ? 1.0 : weather === 'mist' ? 0.14 : 0;
      const fogIntensity = weather === 'mist' ? 0.65 : weather === 'rain' ? 0.42 : 0;
      const wiperOut = windshieldRef.current?.update({
        dt,
        time,
        rainIntensity,
        fogIntensity,
        mudSplash: frame.telemetry.mudSplashLevel,
        speedMs: frame.speedMs,
        wiperMode: frame.telemetry.wiperMode,
        defogOn,
      }) ?? { wiperSpeed: 0, sweepPulse: false };

      // 4. Ground contact shadow directly beneath chassis
      if (contactShadowRef.current) {
        let avgGroundY = frame.position.y - 0.9;
        let groundedCount = 0;
        let sumY = 0;
        for (let i = 0; i < 4; i++) {
          if (frame.wheels[i].isGrounded) {
            sumY += frame.wheels[i].worldContact.y;
            groundedCount++;
          }
        }
        if (groundedCount > 0) avgGroundY = sumY / groundedCount;
        contactShadowRef.current.position.set(frame.position.x, avgGroundY + 0.04, frame.position.z);
        contactShadowRef.current.rotation.set(
          -Math.PI / 2,
          0,
          -THREE.MathUtils.degToRad(frame.telemetry.headingDeg)
        );
      }

      // 5. Working Independent Left/Right Headlights, High Beam Boost, Volumetric Rain Cones, Brake, Reverse & Turn Indicators
      const lightsOn = frame.telemetry.headlightsOn;
      const highBeamBoost = highBeamOn && lightsOn ? 1.85 : 1.0;
      const leftLampOn = lightsOn && frame.telemetry.leftHeadlightWorking;
      const rightLampOn = lightsOn && frame.telemetry.rightHeadlightWorking;
      const leftIntensity = leftLampOn
        ? 52 * highBeamBoost * Math.max(0.45, frame.telemetry.components.headlights.left / 100)
        : 0;
      const rightIntensity = rightLampOn
        ? 52 * highBeamBoost * Math.max(0.45, frame.telemetry.components.headlights.right / 100)
        : 0;

      if (leftHeadlightRef.current) {
        leftHeadlightRef.current.intensity = leftIntensity;
        leftHeadlightRef.current.distance = highBeamOn ? 115 : 68;
      }
      if (rightHeadlightRef.current) {
        rightHeadlightRef.current.intensity = rightIntensity;
        rightHeadlightRef.current.distance = highBeamOn ? 115 : 68;
      }
      leftHeadlightMat.emissiveIntensity = leftLampOn ? (highBeamOn ? 5.2 : 3.4) : 0.05;
      rightHeadlightMat.emissiveIntensity = rightLampOn ? (highBeamOn ? 5.2 : 3.4) : 0.05;
      roofBarMat.emissiveIntensity =
        lightsOn && (leftLampOn || rightLampOn) ? (highBeamOn ? 4.8 : 2.1) : 0.05;

      // Subtle volumetric headlight glow in rain/mist/night (per side)
      const baseBeamOpacity =
        (weather === 'rain' || weather === 'mist' ? 0.085 : 0.032) * (highBeamOn ? 1.45 : 1.0);
      leftBeamMat.opacity = leftLampOn ? baseBeamOpacity : 0;
      rightBeamMat.opacity = rightLampOn ? baseBeamOpacity : 0;

      const braking = frame.telemetry.brake > 0.08 || frame.telemetry.handbrake;
      brakeLightMat.emissiveIntensity = braking ? 3.6 : lightsOn ? 0.9 : 0.15;
      reverseLightMat.emissiveIntensity = frame.telemetry.gear === -1 ? 2.9 : 0.05;

      const blink = frame.telemetry.indicatorBlinkOn;
      const ind = frame.telemetry.indicators;
      leftIndicatorMat.emissiveIntensity =
        blink && (ind === 'left' || ind === 'hazard') ? 3.4 : 0.08;
      rightIndicatorMat.emissiveIntensity =
        blink && (ind === 'right' || ind === 'hazard') ? 3.4 : 0.08;

      // 6. Surface-reactive Mud Clods, Water Splashes & Laterite Dust Particles
      const sprayMesh = sprayMeshRef.current;
      if (sprayMesh) {
        const particles = particlesRef.current;

        for (let i = 0; i < 4; i++) {
          const w = frame.wheels[i];
          if (!w.isGrounded) continue;
          const isWater = w.surface === 'shallow_water' || w.surface === 'deep_water';
          const isMud = w.surface === 'deep_mud' || w.surface === 'mud' || w.surface === 'wet_soil';
          const isWet = isWater || w.surface === 'wet_asphalt';

          const intensity =
            (isWater ? 1.35 : isMud ? 1.15 : isWet ? 0.85 : 0.5) *
            (frame.speedMs * 0.13 + w.slipRatio * 1.0);

          if (intensity > 0.18 && Math.random() < Math.min(0.92, intensity * 0.78)) {
            const p = particles[particleCursorRef.current];
            particleCursorRef.current = (particleCursorRef.current + 1) % PARTICLE_COUNT;
            p.active = true;
            p.life = 0;
            p.maxLife = isWater ? 0.45 + Math.random() * 0.35 : 0.35 + Math.random() * 0.35;
            p.pos.copy(w.worldContact).add(
              new THREE.Vector3((Math.random() - 0.5) * 0.32, 0.14, (Math.random() - 0.5) * 0.32)
            );
            p.vel.set(
              -frame.linearVelocity.x * 0.3 + (Math.random() - 0.5) * (isWater ? 3.4 : 2.2),
              (isWater ? 2.4 : 1.6) + Math.random() * 2.5 + w.slipRatio * 1.8,
              -frame.linearVelocity.z * 0.3 + (Math.random() - 0.5) * (isWater ? 3.4 : 2.2)
            );
            p.scale = isWater
              ? 0.16 + Math.random() * 0.14
              : w.surface === 'deep_mud'
                ? 0.15 + Math.random() * 0.12
                : 0.12 + Math.random() * 0.1;

            if (isWater) p.color.set('#cde6ee');
            else if (w.surface === 'deep_mud') p.color.set('#351e10');
            else if (w.surface === 'mud' || w.surface === 'wet_soil') p.color.set('#56341c');
            else if (w.surface === 'wet_asphalt') p.color.set('#b4d0da');
            else if (w.surface === 'sand') p.color.set('#c4a472');
            else if (w.surface === 'gravel' || w.surface === 'dry_soil') p.color.set('#9e5232');
            else p.color.set('#7a756b');
          }
        }

        // 6B. Engine overheat steam plumes rising from the bonnet vents
        if (frame.telemetry.isOverheating || frame.telemetry.coolantTempC > 106) {
          const steamChance = frame.telemetry.isOverheating ? 0.65 : 0.3;
          if (Math.random() < steamChance) {
            const p = particles[particleCursorRef.current];
            particleCursorRef.current = (particleCursorRef.current + 1) % PARTICLE_COUNT;
            p.active = true;
            p.life = 0;
            p.maxLife = 0.75 + Math.random() * 0.45;
            const ventLocal = new THREE.Vector3(
              (Math.random() - 0.5) * 0.65,
              0.82,
              -1.18 + (Math.random() - 0.5) * 0.35
            );
            ventLocal.applyQuaternion(frame.quaternion).add(frame.position);
            p.pos.copy(ventLocal);
            p.vel.set(
              frame.linearVelocity.x * 0.35 + (Math.random() - 0.5) * 0.7,
              2.2 + Math.random() * 1.4,
              frame.linearVelocity.z * 0.35 + (Math.random() - 0.5) * 0.7
            );
            p.scale = 0.2 + Math.random() * 0.14;
            p.color.set(frame.telemetry.coolantTempC > 114 ? '#e2e8f0' : '#cbd5e1');
          }
        }

        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const p = particles[i];
          if (p.active) {
            p.life += dt;
            if (p.life >= p.maxLife) {
              p.active = false;
              _dummy.position.set(0, -100, 0);
              _dummy.scale.setScalar(0.001);
            } else {
              p.vel.y -= 9.5 * dt;
              p.pos.addScaledVector(p.vel, dt);
              const t = p.life / p.maxLife;
              const s = p.scale * (1 - t * 0.62);
              _dummy.position.copy(p.pos);
              _dummy.rotation.set(p.life * 4, p.life * 3, 0);
              _dummy.scale.setScalar(s);
              _pColor.copy(p.color);
              sprayMesh.setColorAt(i, _pColor);
            }
          } else {
            _dummy.position.set(0, -100, 0);
            _dummy.scale.setScalar(0.001);
          }
          _dummy.updateMatrix();
          sprayMesh.setMatrixAt(i, _dummy.matrix);
        }

        sprayMesh.instanceMatrix.needsUpdate = true;
        if (sprayMesh.instanceColor) sprayMesh.instanceColor.needsUpdate = true;
      }

      return { wiperSpeed: wiperOut.wiperSpeed };
    },
  }));

  return (
    <>
      <group ref={chassisGroupRef} name={`Vehicle-${vehicleCfg.id}`}>
        {/* Production Binary GLB Exterior Assembly (All 25 Vehicles across 6 Categories) */}
        <ProductionVehicleModel
          vehicleCfg={vehicleCfg}
          paintHex={effectivePaintHex}
          paintRoughness={build.paintRoughness}
          paintMetalness={build.paintMetalness}
          decalHex={build.decalHex}
          rimSpokeHex={build.rimSpokeHex}
          rimBeadlockHex={build.rimBeadlockHex}
          leftHeadlightMat={leftHeadlightMat}
          rightHeadlightMat={rightHeadlightMat}
          roofBarMat={roofBarMat}
          brakeLightMat={brakeLightMat}
          reverseLightMat={reverseLightMat}
          leftIndicatorMat={leftIndicatorMat}
          rightIndicatorMat={rightIndicatorMat}
          leftBeamMat={leftBeamMat}
          rightBeamMat={rightBeamMat}
          windshieldRef={windshieldRef}
          leftHeadlightRef={leftHeadlightRef}
          rightHeadlightRef={rightHeadlightRef}
          leftTargetRef={leftTargetRef}
          rightTargetRef={rightTargetRef}
          frontBumperRef={frontBumperRef}
          bodyDamageOverlayRef={bodyDamageOverlayRef}
          showRoofCargo={build.roofRack}
          showBullbarTrim={build.bullbarTrim}
          bikeMotionRef={bikeMotionRef}
          enableGameplaySystems
        />

        {/* Live Workshop Customization Attachments (bumpers, winches, LED bars, racks, cages, exhausts, mirrors, mudguards) */}
        <CustomizationAttachments vehicleCfg={vehicleCfg} build={build} />

        {/* Complete First-Person Driving Cockpit & Live Instrument Cluster (hidden for open-handlebar motorcycles) */}
        {!isBike && <JeepInteriorModule ref={interiorRef} />}

        {/* Dynamic Loaded Cargo & Articulated Rear Trailer */}
        <CargoAndTrailerVisuals />

        {/* Shared High-Detail 4-Wheel Tyres, Concave Rims, Disc Brakes & Coilover Suspension */}
        <VehicleWheelAssembly
          vehicleCfg={vehicleCfg}
          rimSpokeHex={build.rimSpokeHex}
          rimBeadlockHex={build.rimBeadlockHex}
          tyreRadiusScale={build.tyreRadiusScale}
          tyreWidthScale={build.tyreWidthScale}
          mode="gameplay"
          wheelSteerRefs={wheelSteerRefs}
          wheelSpinRefs={wheelSpinRefs}
          tireMeshRefs={tireMeshRefs}
          strutRefs={strutRefs}
          controlArmRefs={controlArmRefs}
        />
      </group>

      {/* Contact Shadow Grounding Plane (dynamically sized to vehicle footprint) */}
      <mesh ref={contactShadowRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1}>
        <planeGeometry args={[vehicleCfg.widthM * 1.48, vehicleCfg.lengthM * 1.12]} />
        <meshBasicMaterial
          map={shadowTex}
          transparent
          opacity={0.56}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Surface-Reactive Mud Clods, Water Splashes & Gravel Dust */}
      <instancedMesh
        ref={sprayMeshRef}
        args={[undefined, undefined, PARTICLE_COUNT]}
        frustumCulled={false}
      >
        <dodecahedronGeometry args={[1, 0]} />
        <meshStandardMaterial roughness={0.86} metalness={0.06} />
      </instancedMesh>
    </>
  );
});

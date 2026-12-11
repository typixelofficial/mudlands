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
import { weatherRuntime } from '../world/weatherSystem';
import { getGraphicsPreset } from './graphicsConfig';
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
    inPuddle?: boolean;
  }) => { wiperSpeed: number; bodyMud: number; wetness: number };
  washVehicle: () => void;
  setRearMirrorTexture: (tex: THREE.Texture | null) => void;
  getChassisObject: () => THREE.Group | null;
}

const PARTICLE_COUNT = 240;
const _dummy = new THREE.Object3D();
const _pColor = new THREE.Color();
const _tyreCleanColor = new THREE.Color('#ffffff');
const _tyreMudColor = new THREE.Color('#6b4528');
const _tyreWetColor = new THREE.Color('#c8ced6');
const _tyreBlended = new THREE.Color();
const _ventLocal = new THREE.Vector3();

interface SprayParticle {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
  gravity: number;
  drag: number;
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
  const weatherVisualRef = useRef<{ wetness: number; bodyMud: number }>({
    wetness: 0,
    bodyMud: 0,
  });
  const tyreMudRef = useRef(0);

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
      gravity: 9.8,
      drag: 0.6,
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
    washVehicle: () => {
      weatherVisualRef.current.bodyMud = 0;
      tyreMudRef.current = 0;
    },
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
      inPuddle = false,
    }) {
      const chassis = chassisGroupRef.current;
      if (!chassis) return { wiperSpeed: 0, bodyMud: 0, wetness: 0 };

      chassis.position.copy(frame.position);
      chassis.quaternion.copy(frame.quaternion);

      const wSnap = weatherRuntime;
      // 0. Update progressive body & tyre mud accumulation + natural rain/water wash-off
      const domSurf = frame.telemetry.dominantSurface;
      const inMud = domSurf === 'mud' || domSurf === 'deep_mud' || domSurf === 'wet_soil';
      const inWater =
        domSurf === 'shallow_water' || domSurf === 'deep_water' || frame.telemetry.waterDepthM > 0.08;
      const speedNorm = Math.min(1, frame.speedMs / 10);

      if (inMud && frame.speedMs > 0.6) {
        const gainRate = (domSurf === 'deep_mud' ? 0.14 : 0.08) * (0.4 + speedNorm * 0.9);
        weatherVisualRef.current.bodyMud = Math.min(1, weatherVisualRef.current.bodyMud + dt * gainRate);
        tyreMudRef.current = Math.min(1, tyreMudRef.current + dt * gainRate * 2.2);
      } else if (inPuddle && frame.speedMs > 2.2) {
        weatherVisualRef.current.bodyMud = Math.min(1, weatherVisualRef.current.bodyMud + dt * 0.05);
      }

      // Heavy rain or water crossings gradually rinse mud off bodywork & tyres
      if (inWater && frame.speedMs > 0.5) {
        weatherVisualRef.current.bodyMud = Math.max(0, weatherVisualRef.current.bodyMud - dt * 0.18);
        tyreMudRef.current = Math.max(0, tyreMudRef.current - dt * 0.34);
      } else if (wSnap.rainIntensity > 0.45) {
        weatherVisualRef.current.bodyMud = Math.max(
          0,
          weatherVisualRef.current.bodyMud - dt * 0.025 * wSnap.rainIntensity
        );
      } else if (domSurf === 'asphalt' && frame.speedMs > 5) {
        tyreMudRef.current = Math.max(0, tyreMudRef.current - dt * 0.06);
      }

      weatherVisualRef.current.wetness = Math.max(wSnap.wetness, inWater ? 0.95 : inPuddle ? 0.8 : 0);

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
        // Visually flatten/bulge punctured tyres + dynamically apply wet sheen & caked Kerala mud
        const tireMesh = tireMeshRefs.current[i];
        if (tireMesh) {
          if (w.punctured) {
            tireMesh.scale.set(1.08, 0.84, 0.84);
          } else {
            const bulge = THREE.MathUtils.clamp((26 - w.tyrePressurePsi) * 0.004, 0, 0.06);
            tireMesh.scale.set(1 + bulge, 1 - bulge * 0.45, 1 - bulge * 0.45);
          }
          if (tireMesh.material instanceof THREE.MeshStandardMaterial) {
            const tMud = tyreMudRef.current;
            const tWet = weatherVisualRef.current.wetness;
            _tyreBlended
              .copy(_tyreCleanColor)
              .lerp(_tyreWetColor, tWet * 0.45)
              .lerp(_tyreMudColor, tMud * 0.72);
            tireMesh.material.color.copy(_tyreBlended);
            tireMesh.material.roughness = THREE.MathUtils.clamp(
              0.84 - tWet * 0.44 + tMud * 0.25,
              0.32,
              0.98
            );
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

      // 3. Sync 3D windshield rain droplets, streaks, mud splashes, fog & working wipers (7 weather modes)
      const rainIntensity = THREE.MathUtils.clamp(
        wSnap.rainIntensity + (inPuddle && frame.speedMs > 4 ? 0.35 : 0),
        0,
        1
      );
      const fogIntensity =
        weather === 'mountain_mist'
          ? 0.74
          : weather === 'morning_fog'
            ? 0.58
            : THREE.MathUtils.clamp(wSnap.rainIntensity * 0.52 + wSnap.mistLayerOpacity * 0.25, 0, 0.65);
      const wiperOut = windshieldRef.current?.update({
        dt,
        time,
        rainIntensity,
        fogIntensity,
        mudSplash: Math.max(frame.telemetry.mudSplashLevel, weatherVisualRef.current.bodyMud * 0.35),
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

      // Volumetric headlight glow in rain, thunderstorm, morning fog & mountain mist
      const atmosHaze = Math.max(wSnap.rainIntensity * 0.85, wSnap.mistLayerOpacity * 0.95);
      const baseBeamOpacity =
        (0.028 + atmosHaze * 0.082) * (highBeamOn ? 1.5 : 1.0);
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

      // 6. Dramatic Surface-Reactive Mud Clods, Puddle Water Splash Plumes & Laterite Dust
      const sprayMesh = sprayMeshRef.current;
      if (sprayMesh) {
        const particles = particlesRef.current;
        const activeCap = Math.min(
          PARTICLE_COUNT,
          getGraphicsPreset(useGameStore.getState().graphicsQuality).splashParticleCount
        );

        for (let i = 0; i < 4; i++) {
          const w = frame.wheels[i];
          if (!w.isGrounded) continue;
          const isWater =
            w.surface === 'shallow_water' || w.surface === 'deep_water' || inPuddle;
          const isMud = w.surface === 'deep_mud' || w.surface === 'mud' || w.surface === 'wet_soil';
          const isWet = isWater || w.surface === 'wet_asphalt' || wSnap.wetness > 0.45;

          const baseIntensity =
            (isWater ? 1.85 : isMud ? 1.45 : isWet ? 0.95 : 0.52) *
            (frame.speedMs * 0.15 + w.slipRatio * 1.15);

          // Dramatic multi-burst plumes when hitting puddles, deep mud, or splashing creeks at speed
          const spawnCount =
            isWater && frame.speedMs > 3.2
              ? 3
              : isMud && (frame.speedMs > 2.8 || w.slipRatio > 0.35)
                ? 2
                : 1;

          for (let b = 0; b < spawnCount; b++) {
            if (baseIntensity > 0.16 && Math.random() < Math.min(0.95, baseIntensity * 0.8)) {
              const p = particles[particleCursorRef.current];
              particleCursorRef.current = (particleCursorRef.current + 1) % activeCap;
              p.active = true;
              p.life = 0;
              const isFineSpray = isWater || (isMud && b === 1);
              p.maxLife = isFineSpray ? 0.48 + Math.random() * 0.42 : 0.38 + Math.random() * 0.34;
              p.pos.set(
                w.worldContact.x + (Math.random() - 0.5) * 0.36,
                w.worldContact.y + 0.12 + Math.random() * 0.1,
                w.worldContact.z + (Math.random() - 0.5) * 0.36
              );

              // Outward side-arc splash geometry (matching dramatic off-road mud/water splash plumes!)
              const sideSign = i % 2 === 0 ? -1 : 1;
              const outwardBoost = isWater ? 2.8 + frame.speedMs * 0.24 : 1.6 + w.slipRatio * 2.2;
              p.vel.set(
                -frame.linearVelocity.x * 0.28 +
                  sideSign * outwardBoost * (0.45 + Math.random() * 0.8) +
                  (Math.random() - 0.5) * 2.4,
                (isWater ? 2.6 : 1.8) +
                  Math.random() * (isWater ? 3.2 : 2.6) +
                  frame.speedMs * 0.14 +
                  w.slipRatio * 2.0,
                -frame.linearVelocity.z * 0.28 + (Math.random() - 0.5) * (isWater ? 3.8 : 2.5)
              );
              p.gravity = isFineSpray ? 6.8 : 11.4;
              p.drag = isFineSpray ? 1.45 : 0.45;
              p.scale = isWater
                ? 0.22 + Math.random() * 0.2
                : w.surface === 'deep_mud'
                  ? 0.18 + Math.random() * 0.15
                  : 0.13 + Math.random() * 0.11;

              if (isWater) {
                p.color.set(inPuddle && b === 0 ? '#6e5842' : '#d2e8f0');
              } else if (w.surface === 'deep_mud') {
                p.color.set(b === 0 ? '#2e1a0d' : '#573a22');
              } else if (w.surface === 'mud' || w.surface === 'wet_soil') {
                p.color.set(b === 0 ? '#4d2c16' : '#734a2b');
              } else if (w.surface === 'wet_asphalt') {
                p.color.set('#bed6df');
              } else if (w.surface === 'sand') {
                p.color.set('#c4a472');
              } else if (w.surface === 'gravel' || w.surface === 'dry_soil') {
                p.color.set('#9e5232');
              } else {
                p.color.set('#7a756b');
              }
            }
          }
        }

        // 6B. Engine overheat steam plumes rising from the bonnet vents
        if (frame.telemetry.isOverheating || frame.telemetry.coolantTempC > 106) {
          const steamChance = frame.telemetry.isOverheating ? 0.65 : 0.3;
          if (Math.random() < steamChance) {
            const p = particles[particleCursorRef.current];
            particleCursorRef.current = (particleCursorRef.current + 1) % activeCap;
            p.active = true;
            p.life = 0;
            p.maxLife = 0.75 + Math.random() * 0.45;
            _ventLocal
              .set((Math.random() - 0.5) * 0.65, 0.82, -1.18 + (Math.random() - 0.5) * 0.35)
              .applyQuaternion(frame.quaternion)
              .add(frame.position);
            p.pos.copy(_ventLocal);
            p.vel.set(
              frame.linearVelocity.x * 0.35 + (Math.random() - 0.5) * 0.7,
              2.2 + Math.random() * 1.4,
              frame.linearVelocity.z * 0.35 + (Math.random() - 0.5) * 0.7
            );
            p.gravity = -1.2;
            p.drag = 0.8;
            p.scale = 0.2 + Math.random() * 0.14;
            p.color.set(frame.telemetry.coolantTempC > 114 ? '#e2e8f0' : '#cbd5e1');
          }
        }

        for (let i = 0; i < PARTICLE_COUNT; i++) {
          const p = particles[i];
          if (i < activeCap && p.active) {
            p.life += dt;
            if (p.life >= p.maxLife) {
              p.active = false;
              _dummy.position.set(0, -100, 0);
              _dummy.scale.setScalar(0.001);
            } else {
              const damp = Math.max(0.2, 1 - p.drag * dt);
              p.vel.x *= damp;
              p.vel.z *= damp;
              p.vel.y -= p.gravity * dt;
              p.pos.addScaledVector(p.vel, dt);
              const t = p.life / p.maxLife;
              const s = p.scale * (1 + t * 0.35) * (1 - t * 0.68);
              _dummy.position.copy(p.pos);
              _dummy.rotation.set(p.life * 4.2, p.life * 3.1, p.life * 2.0);
              _dummy.scale.setScalar(Math.max(0.01, s));
              _pColor.copy(p.color);
              sprayMesh.setColorAt(i, _pColor);
            }
          } else {
            p.active = false;
            _dummy.position.set(0, -100, 0);
            _dummy.scale.setScalar(0.001);
          }
          _dummy.updateMatrix();
          sprayMesh.setMatrixAt(i, _dummy.matrix);
        }

        sprayMesh.instanceMatrix.needsUpdate = true;
        if (sprayMesh.instanceColor) sprayMesh.instanceColor.needsUpdate = true;
      }

      return {
        wiperSpeed: wiperOut.wiperSpeed,
        bodyMud: weatherVisualRef.current.bodyMud,
        wetness: weatherVisualRef.current.wetness,
      };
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
          weatherVisualRef={weatherVisualRef}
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

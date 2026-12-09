import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { VehicleFrameState } from '../physics/rapierVehicle';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import {
  createContactShadowTexture,
  createMudTerrainTireTexture,
} from '../world/textures';
import { JeepBodyModules } from './jeep/JeepBodyModules';
import { VehicleExteriorAssembly } from './jeep/VehicleExteriorAssembly';
import { JeepInteriorModule, type JeepInteriorHandle } from './jeep/JeepInteriorModule';
import type { WindshieldHandle } from './jeep/WindshieldSystem';
import { CargoAndTrailerVisuals } from './CargoAndTrailerVisuals';
import type { WeatherType } from '../types/game';
import { useGameStore } from '../store/useGameStore';
import {
  resolveDecalOption,
  resolvePaintOption,
  resolveRimOption,
} from '../shop/cosmeticCatalog';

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
  const paintOpt = useMemo(() => resolvePaintOption(customization.paintId), [customization.paintId]);
  const effectivePaintHex =
    customization.paintId === 'paint_olive_expedition' && activeVehicleId !== 'malabar-4x4-mk1'
      ? vehicleCfg.defaultPaintHex
      : paintOpt.hex;
  const decalOpt = useMemo(() => resolveDecalOption(customization.decalId), [customization.decalId]);
  const rimOpt = useMemo(() => resolveRimOption(customization.rimId), [customization.rimId]);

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

  const wheelRadius = vehicleCfg.wheelRadius;
  const wheelWidth = vehicleCfg.wheelWidth;
  const isTractor = vehicleCfg.category === 'tractor';
  const isHeavyCommercial =
    vehicleCfg.category === 'flatbed_truck' ||
    vehicleCfg.category === 'recovery_truck' ||
    vehicleCfg.category === 'log_truck' ||
    vehicleCfg.category === 'cargo_truck';
  const vehicleCfgRef = useRef(vehicleCfg);
  vehicleCfgRef.current = vehicleCfg;

  // Sculpted LatheGeometry mud-terrain tyre profile + Helical coil-spring geometry
  const {
    tireProfileGeo,
    coilSpringGeo,
    tireTex,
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
    // 1. Sculpted tire carcass with rounded off-road shoulders & sidewall bulge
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
    const tireGeo = new THREE.LatheGeometry(pts, 28);
    tireGeo.rotateZ(Math.PI / 2);

    // 2. Helical suspension coil spring (TubeGeometry)
    const helixPts: THREE.Vector3[] = [];
    const turns = 6;
    const samples = 42;
    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const a = t * turns * Math.PI * 2;
      helixPts.push(new THREE.Vector3(Math.cos(a) * 0.072, t - 0.5, Math.sin(a) * 0.072));
    }
    const coilGeo = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(helixPts),
      44,
      0.011,
      6,
      false
    );

    return {
      tireProfileGeo: tireGeo,
      coilSpringGeo: coilGeo,
      tireTex: createMudTerrainTireTexture(),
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
  }, [wheelRadius, wheelWidth]);

  useEffect(() => {
    if (leftHeadlightRef.current && leftTargetRef.current) {
      leftHeadlightRef.current.target = leftTargetRef.current;
    }
    if (rightHeadlightRef.current && rightTargetRef.current) {
      rightHeadlightRef.current.target = rightTargetRef.current;
    }
  }, [vehicleCfg.category]);

  useEffect(() => {
    return () => {
      tireProfileGeo.dispose();
      coilSpringGeo.dispose();
      tireTex.map.dispose();
      tireTex.bumpMap.dispose();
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
    tireProfileGeo,
    coilSpringGeo,
    tireTex,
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

  const spokes = [0, 1, 2, 3, 4, 5];

  return (
    <>
      <group ref={chassisGroupRef} name={`Vehicle-${vehicleCfg.id}`}>
        {/* Detailed Exterior Body Assembly — Authentic 3D model per vehicle class */}
        {vehicleCfg.category === 'jeep_4x4' ? (
          <JeepBodyModules
            leftHeadlightMat={leftHeadlightMat}
            rightHeadlightMat={rightHeadlightMat}
            roofBarMat={roofBarMat}
            brakeLightMat={brakeLightMat}
            reverseLightMat={reverseLightMat}
            leftIndicatorMat={leftIndicatorMat}
            rightIndicatorMat={rightIndicatorMat}
            leftBeamMat={leftBeamMat}
            rightBeamMat={rightBeamMat}
            bodyDamageOverlayRef={bodyDamageOverlayRef}
            frontBumperRef={frontBumperRef}
            tireMap={tireTex.map}
            tireBumpMap={tireTex.bumpMap}
            windshieldRef={windshieldRef}
            leftHeadlightRef={leftHeadlightRef}
            rightHeadlightRef={rightHeadlightRef}
            leftTargetRef={leftTargetRef}
            rightTargetRef={rightTargetRef}
            paintHex={effectivePaintHex}
            paintRoughness={paintOpt.roughness}
            paintMetalness={paintOpt.metalness}
            decalHex={decalOpt.hex}
            showRoofCargo={customization.roofRack}
            showBullbarTrim={customization.bullbarTrim}
          />
        ) : (
          <VehicleExteriorAssembly
            vehicleCfg={vehicleCfg}
            leftHeadlightMat={leftHeadlightMat}
            rightHeadlightMat={rightHeadlightMat}
            roofBarMat={roofBarMat}
            brakeLightMat={brakeLightMat}
            reverseLightMat={reverseLightMat}
            leftIndicatorMat={leftIndicatorMat}
            rightIndicatorMat={rightIndicatorMat}
            leftBeamMat={leftBeamMat}
            rightBeamMat={rightBeamMat}
            bodyDamageOverlayRef={bodyDamageOverlayRef}
            frontBumperRef={frontBumperRef}
            windshieldRef={windshieldRef}
            leftHeadlightRef={leftHeadlightRef}
            rightHeadlightRef={rightHeadlightRef}
            leftTargetRef={leftTargetRef}
            rightTargetRef={rightTargetRef}
            paintHex={effectivePaintHex}
            paintRoughness={paintOpt.roughness}
            paintMetalness={paintOpt.metalness}
            decalHex={decalOpt.hex}
            showBullbarTrim={customization.bullbarTrim}
          />
        )}

        {/* Complete First-Person Driving Cockpit & Live Instrument Cluster */}
        <JeepInteriorModule ref={interiorRef} />

        {/* Dynamic Loaded Cargo & Articulated Rear Trailer */}
        <CargoAndTrailerVisuals />

        {/* Articulating Helical Coil-Over Suspension Struts & Lower Control Arms */}
        <group name="Suspension-Hardware">
          {vehicleCfg.wheels.map((w, idx) => (
            <group key={`susp-${vehicleCfg.id}-${w.id}`}>
              <group
                ref={(el) => {
                  strutRefs.current[idx] = el;
                }}
                position={[w.anchor[0] * 0.8, w.anchor[1], w.anchor[2]]}
              >
                {/* Inner twin-tube hydraulic damper */}
                <mesh>
                  <cylinderGeometry args={[0.036, 0.036, 1.0, 10]} />
                  <meshStandardMaterial color="#f97316" roughness={0.32} metalness={0.65} />
                </mesh>
                {/* Outer helical steel coil spring */}
                <mesh geometry={coilSpringGeo}>
                  <meshStandardMaterial color="#1f242c" roughness={0.42} metalness={0.78} />
                </mesh>
              </group>
              {/* Lower tubular control arm */}
              <mesh
                ref={(el) => {
                  controlArmRefs.current[idx] = el;
                }}
                position={[w.anchor[0] * 0.5, -0.2, w.anchor[2]]}
              >
                <boxGeometry args={[1.0, 0.06, 0.075]} />
                <meshStandardMaterial color="#272c35" roughness={0.52} metalness={0.78} />
              </mesh>
            </group>
          ))}
        </group>

        {/* Four Independent Articulating Wheels: Class-Authentic Tyres, Rims & Disc Brakes */}
        <group name="Wheels-And-Tyres">
          {vehicleCfg.wheels.map((w, idx) => {
            const isLeft = w.anchor[0] < 0;
            const outDir = isLeft ? -1 : 1;
            const rScale = isTractor ? (w.isFront ? 0.84 : 1.22) : 1.0;
            const wScale = isTractor ? (w.isFront ? 0.72 : 1.24) : 1.0;
            const rimColor = isTractor
              ? '#eab308'
              : isHeavyCommercial
                ? '#94a3b8'
                : rimOpt.spokeHex;
            const ringColor = isTractor
              ? '#ea580c'
              : isHeavyCommercial
                ? '#475569'
                : rimOpt.beadlockHex;

            return (
              <group
                key={`${vehicleCfg.id}-${w.id}`}
                ref={(el) => {
                  wheelSteerRefs.current[idx] = el;
                }}
                position={[w.anchor[0], w.anchor[1] - 0.35, w.anchor[2]]}
              >
                {/* Brake Caliper (stationary with knuckle) */}
                <mesh position={[isLeft ? 0.09 : -0.09, 0.05, 0.14]}>
                  <boxGeometry args={[0.08, 0.14, 0.11]} />
                  <meshStandardMaterial color="#dc2626" roughness={0.35} metalness={0.58} />
                </mesh>

                <group
                  ref={(el) => {
                    wheelSpinRefs.current[idx] = el;
                  }}
                  scale={[wScale, rScale, rScale]}
                >
                  {/* Profiled LatheGeometry Mud-Terrain / Agricultural Tyre */}
                  <mesh
                    ref={(el) => {
                      tireMeshRefs.current[idx] = el;
                    }}
                    geometry={tireProfileGeo}
                    castShadow
                    receiveShadow
                  >
                    <meshStandardMaterial
                      map={tireTex.map}
                      bumpMap={tireTex.bumpMap}
                      bumpScale={isTractor ? 0.11 : 0.075}
                      roughness={0.92}
                      metalness={0.04}
                    />
                  </mesh>

                  {/* Deep-Dish Wheel Barrel */}
                  <mesh rotation={[0, 0, Math.PI / 2]}>
                    <cylinderGeometry
                      args={[wheelRadius * 0.55, wheelRadius * 0.55, wheelWidth * 0.88, 20]}
                    />
                    <meshStandardMaterial
                      color={isTractor ? '#ca8a04' : '#20242c'}
                      roughness={0.34}
                      metalness={isTractor ? 0.52 : 0.86}
                    />
                  </mesh>

                  {/* Commercial Heavy Steel Disc Face / Tractor Solid Dish Face */}
                  {(isHeavyCommercial || isTractor) && (
                    <mesh
                      position={[outDir * (wheelWidth * 0.38), 0, 0]}
                      rotation={[0, 0, Math.PI / 2]}
                    >
                      <cylinderGeometry args={[wheelRadius * 0.5, wheelRadius * 0.5, 0.045, 20]} />
                      <meshStandardMaterial
                        color={rimColor}
                        roughness={isTractor ? 0.4 : 0.32}
                        metalness={isTractor ? 0.45 : 0.82}
                      />
                    </mesh>
                  )}

                  {/* Sculpted Spokes + Chrome Lug Nuts */}
                  {spokes.map((s) => {
                    const ang = (s / 6) * Math.PI * 2;
                    return (
                      <group key={`sp-${s}`} rotation={[ang, 0, 0]}>
                        {!isHeavyCommercial && !isTractor && (
                          <mesh position={[outDir * (wheelWidth * 0.42), wheelRadius * 0.28, 0]}>
                            <boxGeometry args={[0.028, wheelRadius * 0.46, 0.056]} />
                            <meshStandardMaterial color={rimColor} roughness={0.28} metalness={0.88} />
                          </mesh>
                        )}
                        {/* Chrome lug nut */}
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

                  {/* Vented Steel Brake Rotor */}
                  <mesh
                    position={[isLeft ? wheelWidth * 0.32 : -wheelWidth * 0.32, 0, 0]}
                    rotation={[0, 0, Math.PI / 2]}
                  >
                    <cylinderGeometry args={[wheelRadius * 0.44, wheelRadius * 0.44, 0.028, 18]} />
                    <meshStandardMaterial color="#94a3b8" roughness={0.26} metalness={0.92} />
                  </mesh>

                  {/* Outer Beadlock / Steel Rim Lip Ring */}
                  <mesh
                    position={[outDir * (wheelWidth * 0.47), 0, 0]}
                    rotation={[0, Math.PI / 2, 0]}
                  >
                    <torusGeometry args={[wheelRadius * 0.52, 0.022, 8, 22]} />
                    <meshStandardMaterial color={ringColor} roughness={0.36} metalness={0.58} />
                  </mesh>

                  {/* Center Locking Hub / Heavy Commercial Hub Reduction Cap */}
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

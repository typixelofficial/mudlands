import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { SurfaceType, TyreConditionState } from '../types/game';
import { sampleTerrainSurface, type TerrainSample } from '../world/terrain';
import {
  classifyKeralaSurfaceAt,
  getKeralaContinuousTerrainHeight,
} from '../world/kerala/keralaGeoIndex';
import { isInsideMud01Core } from '../world/kerala/projection';
import type { VehicleConfig } from './vehicleConfig';

export interface SuspensionWheelState {
  prevCompression: number;
  compression: number;
  compressionVelocity: number;
  mudDepth: number;
  spinAngle: number;
  spinVelocity: number;
  steerAngle: number;
  isGrounded: boolean;
  surface: SurfaceType;
  slipRatio: number;
  gripFactor: number;
  normalLoadN: number;
  contactRoughnessOffset: number;
  effectiveRadius: number;
  worldContact: THREE.Vector3;
  localHubPos: THREE.Vector3;
}

const _anchorWorld = new THREE.Vector3();
const _forceVec = new THREE.Vector3();

/**
 * Modular 4-Wheel Independent Suspension Controller (Phase 12).
 * Integrates individual corner suspension health (stiffness/damping degradation & corner sag)
 * and tyre pressure / puncture radius collapse directly into Rapier3D spring-damper physics.
 */
export class SuspensionController {
  private config: VehicleConfig;
  public readonly wheels: [
    SuspensionWheelState,
    SuspensionWheelState,
    SuspensionWheelState,
    SuspensionWheelState,
  ];
  public readonly lastSamples: [
    TerrainSample | null,
    TerrainSample | null,
    TerrainSample | null,
    TerrainSample | null,
  ] = [null, null, null, null];

  constructor(config: VehicleConfig) {
    this.config = config;
    this.wheels = config.wheels.map((w) => ({
      prevCompression: 0.14,
      compression: 0.14,
      compressionVelocity: 0,
      mudDepth: 0,
      spinAngle: 0,
      spinVelocity: 0,
      steerAngle: 0,
      isGrounded: false,
      surface: 'asphalt' as SurfaceType,
      slipRatio: 0,
      gripFactor: 1,
      normalLoadN: 0,
      contactRoughnessOffset: 0,
      effectiveRadius: config.wheelRadius,
      worldContact: new THREE.Vector3(),
      localHubPos: new THREE.Vector3(
        w.anchor[0],
        w.anchor[1] - config.suspensionRestLength * 0.65,
        w.anchor[2]
      ),
    })) as [
      SuspensionWheelState,
      SuspensionWheelState,
      SuspensionWheelState,
      SuspensionWheelState,
    ];
  }

  reset(): void {
    for (const ws of this.wheels) {
      ws.mudDepth = 0;
      ws.spinVelocity = 0;
      ws.prevCompression = 0.12;
      ws.compression = 0.12;
      ws.compressionVelocity = 0;
      ws.contactRoughnessOffset = 0;
      ws.effectiveRadius = this.config.wheelRadius;
    }
  }

  updateContactsAndApplySpringForces(params: {
    world: RAPIER.World;
    chassisBody: RAPIER.RigidBody;
    chassisPos: THREE.Vector3;
    chassisQuat: THREE.Quaternion;
    chassisUp: THREE.Vector3;
    chassisDown: THREE.Vector3;
    rainWetness: number;
    suspensionHealth: [number, number, number, number];
    tyres: [TyreConditionState, TyreConditionState, TyreConditionState, TyreConditionState];
    dt: number;
    worldOriginX?: number;
    worldOriginZ?: number;
    elevationBaseOffsetM?: number;
  }): void {
    const {
      world,
      chassisBody,
      chassisPos,
      chassisQuat,
      chassisUp,
      chassisDown,
      rainWetness,
      suspensionHealth,
      tyres,
      dt,
      worldOriginX = 0,
      worldOriginZ = 0,
      elevationBaseOffsetM = 0,
    } = params;

    // Pass 1: 4 independent raycasts against Rapier world
    for (let i = 0; i < 4; i++) {
      const spec = this.config.wheels[i];
      const ws = this.wheels[i];
      const tyre = tyres[i];

      // Punctured tyre collapses sidewall height by ~8.5cm; aired-down mud tyre squats slightly (~1.8cm)
      const psiDeflection = tyre.punctured
        ? 0.085
        : THREE.MathUtils.clamp((30 - tyre.pressurePsi) * 0.0011, -0.006, 0.02);
      ws.effectiveRadius = Math.max(0.32, this.config.wheelRadius - psiDeflection);
      const maxRayDist = this.config.suspensionRestLength + ws.effectiveRadius;

      _anchorWorld
        .set(spec.anchor[0], spec.anchor[1], spec.anchor[2])
        .applyQuaternion(chassisQuat)
        .add(chassisPos);

      const ray = new RAPIER.Ray(
        { x: _anchorWorld.x, y: _anchorWorld.y, z: _anchorWorld.z },
        { x: chassisDown.x, y: chassisDown.y, z: chassisDown.z }
      );

      const hit = world.castRayAndGetNormal(
        ray,
        maxRayDist + 0.18,
        true,
        undefined,
        undefined,
        undefined,
        chassisBody
      );

      ws.prevCompression = ws.compression;

      if (hit && hit.timeOfImpact <= maxRayDist + ws.mudDepth * 0.7) {
        ws.isGrounded = true;
        const contactDist = hit.timeOfImpact;
        ws.worldContact.copy(_anchorWorld).addScaledVector(chassisDown, contactDist);

        const globalX = ws.worldContact.x + worldOriginX;
        const globalZ = ws.worldContact.z + worldOriginZ;
        let sample: TerrainSample;

        if (isInsideMud01Core(globalX, globalZ) && worldOriginX === 0 && worldOriginZ === 0) {
          sample = sampleTerrainSurface(ws.worldContact.x, ws.worldContact.z, rainWetness);
        } else {
          const kSurf = classifyKeralaSurfaceAt(globalX, globalZ, rainWetness);
          const kH = getKeralaContinuousTerrainHeight(globalX, globalZ, elevationBaseOffsetM);
          const isWater = kSurf === 'shallow_water' || kSurf === 'deep_water';
          sample = {
            height: kH,
            surface: kSurf,
            mudDepthMax: kSurf === 'deep_mud' ? 0.34 : kSurf === 'mud' ? 0.2 : kSurf === 'wet_soil' ? 0.08 : 0,
            roughness: kSurf === 'asphalt' ? 0.72 : kSurf === 'wet_asphalt' ? 0.28 : 0.85,
            isWater,
            waterDepthM: isWater ? 0.28 : 0,
          };
        }

        // Elevated bridge deck override
        if (ws.worldContact.y > sample.height + 0.42) {
          const wetDeck = rainWetness > 0.35;
          sample = {
            height: ws.worldContact.y,
            surface: wetDeck ? 'wet_asphalt' : 'asphalt',
            mudDepthMax: 0,
            roughness: wetDeck ? 0.26 : 0.72,
            isWater: false,
            waterDepthM: 0,
          };
        }
        this.lastSamples[i] = sample;
        ws.surface = sample.surface;

        const rawSuspensionLen =
          contactDist -
          ws.effectiveRadius +
          ws.mudDepth * 0.72 +
          ws.contactRoughnessOffset;

        const clampedLen = THREE.MathUtils.clamp(
          rawSuspensionLen,
          this.config.suspensionRestLength - this.config.suspensionMaxTravel,
          this.config.suspensionRestLength
        );

        ws.compression = this.config.suspensionRestLength - clampedLen;
        ws.compressionVelocity = (ws.compression - ws.prevCompression) / dt;
        ws.localHubPos.set(spec.anchor[0], spec.anchor[1] - clampedLen, spec.anchor[2]);
      } else {
        ws.isGrounded = false;
        this.lastSamples[i] = null;
        ws.compression = THREE.MathUtils.lerp(ws.compression, 0, Math.min(1, dt * 10));
        ws.compressionVelocity = (ws.compression - ws.prevCompression) / dt;
        ws.normalLoadN = 0;
        ws.mudDepth = Math.max(0, ws.mudDepth - dt * 1.4);
        ws.contactRoughnessOffset = 0;
        ws.localHubPos.set(
          spec.anchor[0],
          spec.anchor[1] - (this.config.suspensionRestLength - ws.compression),
          spec.anchor[2]
        );
      }
    }

    // Pass 2: Individual corner spring + bump/rebound damping + damage degradation + anti-roll bars
    const frontRollHealth = (suspensionHealth[0] + suspensionHealth[1]) / 200;
    const rearRollHealth = (suspensionHealth[2] + suspensionHealth[3]) / 200;
    const antiRollFront =
      (this.wheels[0].compression - this.wheels[1].compression) *
      this.config.antiRollStiffness *
      (0.35 + 0.65 * frontRollHealth);
    const antiRollRear =
      (this.wheels[2].compression - this.wheels[3].compression) *
      this.config.antiRollStiffness *
      (0.35 + 0.65 * rearRollHealth);

    for (let i = 0; i < 4; i++) {
      const spec = this.config.wheels[i];
      const ws = this.wheels[i];
      if (!ws.isGrounded) continue;

      const cornerHealthFrac = THREE.MathUtils.clamp(suspensionHealth[i] / 100, 0, 1);
      // Damaged suspension sags (weaker spring) & loses hydraulic damping (bouncy, poor wheel control!)
      const stiffnessMult = 0.54 + 0.46 * cornerHealthFrac;
      const damperMult = 0.28 + 0.72 * cornerHealthFrac;

      const compVel = ws.compressionVelocity;
      const baseDamper = compVel >= 0 ? this.config.damperBump : this.config.damperRebound;
      let springForce =
        this.config.springStiffness * stiffnessMult * ws.compression +
        baseDamper * damperMult * compVel;

      if (i === 0) springForce += antiRollFront;
      else if (i === 1) springForce -= antiRollFront;
      else if (i === 2) springForce += antiRollRear;
      else springForce -= antiRollRear;

      if (ws.compression > this.config.suspensionMaxTravel * 0.85) {
        const stopExcess = ws.compression - this.config.suspensionMaxTravel * 0.85;
        springForce += stopExcess * this.config.springStiffness * 2.5;
      }

      const maxCornerForce = Math.max(28000, this.config.springStiffness * 1.45);
      const normalForce = Math.max(0, Math.min(maxCornerForce, springForce));
      ws.normalLoadN = normalForce;

      _anchorWorld
        .set(spec.anchor[0], spec.anchor[1], spec.anchor[2])
        .applyQuaternion(chassisQuat)
        .add(chassisPos);

      _forceVec.copy(chassisUp).multiplyScalar(normalForce);
      chassisBody.addForceAtPoint(
        { x: _forceVec.x, y: _forceVec.y, z: _forceVec.z },
        { x: _anchorWorld.x, y: _anchorWorld.y, z: _anchorWorld.z },
        true
      );
    }
  }
}

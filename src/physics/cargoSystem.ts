import * as THREE from 'three';
import type { CargoTelemetry, CargoTypeId } from '../types/game';
import { CARGO_TYPE_CATALOG } from '../world/missions';

export interface CargoStepInput {
  dt: number;
  longitudinalAccelMs2: number;
  lateralAccelMs2: number;
  verticalAccelMs2: number;
  pitchDeg: number;
  rollDeg: number;
  steerAngleRad: number;
  forwardSpeedMs: number;
  isFlipped: boolean;
}

/**
 * Simulates real cargo weight shifting, shock damage, spillage, and articulated trailer swing.
 */
export class CargoPhysicsController {
  public loaded = false;
  public cargoType: CargoTypeId | null = null;
  public cargoWeightKg = 0;
  public trailerAttached = false;
  public conditionPct = 100;
  public shiftLateralM = 0;
  public shiftLongitudinalM = 0;
  public spilledCount = 0;
  public trailerYawRad = 0;

  private shiftVelLat = 0;
  private shiftVelLong = 0;

  public configureLoad(
    loaded: boolean,
    cargoType: CargoTypeId | null,
    cargoWeightKg: number,
    trailerAttached: boolean,
    initialConditionPct = 100
  ): void {
    this.loaded = loaded;
    this.cargoType = cargoType;
    this.cargoWeightKg = loaded ? Math.max(0, cargoWeightKg) : 0;
    this.trailerAttached = trailerAttached;
    this.conditionPct = loaded ? THREE.MathUtils.clamp(initialConditionPct, 0, 100) : 100;
    this.shiftLateralM = 0;
    this.shiftLongitudinalM = 0;
    this.shiftVelLat = 0;
    this.shiftVelLong = 0;
    this.spilledCount = 0;
    if (!trailerAttached) {
      this.trailerYawRad = 0;
    }
  }

  public clearLoad(): void {
    this.configureLoad(false, null, 0, false, 100);
  }

  public getMassPropertiesBonus(): { extraMassKg: number; comOffsetY: number; comOffsetZ: number } {
    const trailerMass = this.trailerAttached ? 520 : 0;
    if (!this.loaded || !this.cargoType) {
      return {
        extraMassKg: trailerMass,
        comOffsetY: 0,
        comOffsetZ: this.trailerAttached ? 0.25 : 0,
      };
    }
    const meta = CARGO_TYPE_CATALOG[this.cargoType];
    const effectiveCargoKg = this.cargoWeightKg * Math.max(0.4, 1 - this.spilledCount * 0.12);
    return {
      extraMassKg: effectiveCargoKg + trailerMass,
      comOffsetY: meta.centerOfMassBoostM * THREE.MathUtils.clamp(effectiveCargoKg / 1800, 0.3, 1.35),
      comOffsetZ: this.trailerAttached ? 0.42 : 0.28 + this.shiftLongitudinalM * 0.35,
    };
  }

  public step(input: CargoStepInput): void {
    const {
      dt,
      longitudinalAccelMs2,
      lateralAccelMs2,
      verticalAccelMs2,
      pitchDeg,
      rollDeg,
      steerAngleRad,
      forwardSpeedMs,
      isFlipped,
    } = input;

    // 1. Articulated trailer hitch angle kinematics (realistic swing when turning or reversing)
    if (this.trailerAttached) {
      const targetTrailerYaw = THREE.MathUtils.clamp(
        -steerAngleRad * (forwardSpeedMs >= -0.2 ? 0.62 : -0.95) * Math.min(1, Math.abs(forwardSpeedMs) / 2.2),
        -0.78,
        0.78
      );
      const followRate = Math.abs(forwardSpeedMs) > 0.3 ? 2.6 : 0.4;
      this.trailerYawRad = THREE.MathUtils.lerp(
        this.trailerYawRad,
        targetTrailerYaw,
        Math.min(1, dt * followRate)
      );
    } else {
      this.trailerYawRad = 0;
    }

    if (!this.loaded || !this.cargoType) return;

    const meta = CARGO_TYPE_CATALOG[this.cargoType];
    const rollRad = THREE.MathUtils.degToRad(rollDeg);
    const pitchRad = THREE.MathUtils.degToRad(pitchDeg);

    // 2. Spring-damped cargo shift driven by lateral/longitudinal G-forces & tilt
    const latDrive = -lateralAccelMs2 * 0.045 - Math.sin(rollRad) * 0.65;
    const longDrive = -longitudinalAccelMs2 * 0.04 + Math.sin(pitchRad) * 0.55;

    const springK = 16.0;
    const damp = 5.4;
    this.shiftVelLat += (latDrive - this.shiftLateralM * springK - this.shiftVelLat * damp) * dt;
    this.shiftVelLong += (longDrive - this.shiftLongitudinalM * springK - this.shiftVelLong * damp) * dt;

    this.shiftLateralM = THREE.MathUtils.clamp(this.shiftLateralM + this.shiftVelLat * dt, -0.42, 0.42);
    this.shiftLongitudinalM = THREE.MathUtils.clamp(
      this.shiftLongitudinalM + this.shiftVelLong * dt,
      -0.42,
      0.42
    );

    // 3. Shock, tilt, and rollover cargo damage
    const shockG =
      Math.max(0, Math.abs(verticalAccelMs2) - 7.5) * 0.9 +
      Math.max(0, Math.abs(longitudinalAccelMs2) - 8.2) * 0.7 +
      Math.max(0, Math.abs(lateralAccelMs2) - 7.0) * 0.85;

    const severeTilt = Math.max(0, Math.abs(rollDeg) - 28) * 0.14;
    let dmg = (shockG + severeTilt) * meta.fragility * dt;

    if (isFlipped) {
      dmg += 14 * dt;
    }

    if (dmg > 0.001) {
      this.conditionPct = THREE.MathUtils.clamp(this.conditionPct - dmg, 0, 100);
    }

    // Spillage threshold on extreme shift or rollover
    const expectedSpills =
      isFlipped || Math.abs(this.shiftLateralM) > 0.39
        ? Math.min(4, Math.floor((100 - this.conditionPct) / 22))
        : this.spilledCount;
    if (expectedSpills > this.spilledCount) {
      this.spilledCount = expectedSpills;
    }
  }

  public getTelemetry(): CargoTelemetry {
    return {
      loaded: this.loaded,
      cargoType: this.cargoType,
      cargoWeightKg: Math.round(this.cargoWeightKg),
      trailerAttached: this.trailerAttached,
      conditionPct: Math.round(this.conditionPct),
      shiftLateralM: Math.round(this.shiftLateralM * 100) / 100,
      shiftLongitudinalM: Math.round(this.shiftLongitudinalM * 100) / 100,
      spilledCount: this.spilledCount,
      trailerYawRad: this.trailerYawRad,
    };
  }
}

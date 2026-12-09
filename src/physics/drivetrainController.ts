import * as THREE from 'three';
import type { DrivetrainMode, EngineStatus, TransmissionMode } from '../types/game';
import type { DriverInputState } from '../input/inputManager';
import type { VehicleConfig } from './vehicleConfig';
import { getVehicleFuelConsumptionMultiplier } from '../economy/economyConfig';

export interface DrivetrainOutput {
  rpm: number;
  engineTorqueNm: number;
  enginePowerKw: number;
  gear: number; // -1=R, 0=N, 1..5=Forward (actual engaged gear)
  transmissionMode: TransmissionMode;
  isShifting: boolean;
  shiftFromGear: number;
  shiftTargetGear: number;
  shiftProgress: number; // 0..1 (1 = settled in gate)
  clutch: number; // 0..1 real clutch engagement (manual pedal + shift cycle)
  engineStatus: EngineStatus;
  fuelPct: number;
  fuelLiters: number;
  fuelLeakRateLps: number;
  fuelBurnLph: number;
  kmPerLiter: number;
  lPer100Km: number;
  estimatedRangeKm: number;
  engineTempC: number;
  coolantTempC: number;
  oilTempC: number;
  oilPressureBar: number;
  isOverheating: boolean;
  overheatEngineDamagePerSec: number;
  totalWheelTorqueNm: number;
  engineBrakingTorqueNm: number;
  driveThrottle: number;
  activeBrake: number;
}

/**
 * Phase 12 Connected Engine, Thermal, Fuel & 5-Speed + R Manual/Auto Transmission Controller.
 *
 * Physics-coupled behaviors:
 * - Real turbodiesel torque & power curves coupled to gear ratios, low-range 4L, and vehicle mass
 * - Authentic crank/start cycle, shutdown, manual-gearbox lug stalling, rollover/water/overheat stalling
 * - Full thermal loop: Engine block temp, Coolant temp (radiator health + airflow), Oil temp & Oil pressure
 * - Engine, Radiator, Transmission, and Fuel Tank component damage directly affect performance & leakage
 */
export class DrivetrainController {
  private config: VehicleConfig;
  public rpm: number;
  public gear = 1; // actual engaged transmission gear (-1=R, 0=N, 1..5)
  public transmissionMode: TransmissionMode = 'auto';
  public fuelLiters: number;
  public engineTempC = 76;
  public coolantTempC = 72;
  public oilTempC = 74;
  public oilPressureBar = 2.1;
  public clutch = 0;
  public engineStatus: EngineStatus = 'idle';
  public fuelBurnLph = 0;
  public kmPerLiter = 11.2;
  public lPer100Km = 8.9;
  public estimatedRangeKm = 520;

  // Engine startup crank & stall state
  private prevIgnitionOn = true;
  private crankTimer = 0;
  private manualStallLatched = false;
  private overheatStallLatched = false;
  private lugTimer = 0;
  private transSlipCooldown = 0;

  // Physical shift-in-progress state machine
  public isShifting = false;
  public shiftFromGear = 1;
  public shiftTargetGear = 1;
  public shiftProgress = 1;
  private shiftElapsed = 0;
  private shiftDuration = 0.32;
  private shiftCooldown = 0;

  constructor(config: VehicleConfig) {
    this.config = config;
    this.rpm = config.idleRpm;
    this.fuelLiters = config.fuelCapacityLiters;
  }

  reset(refuel = false): void {
    this.gear = 1;
    this.rpm = this.config.idleRpm;
    this.isShifting = false;
    this.shiftFromGear = 1;
    this.shiftTargetGear = 1;
    this.shiftProgress = 1;
    this.shiftElapsed = 0;
    this.shiftCooldown = 0;
    this.clutch = 0;
    this.crankTimer = 0;
    this.manualStallLatched = false;
    this.overheatStallLatched = false;
    this.lugTimer = 0;
    if (refuel) {
      this.fuelLiters = this.config.fuelCapacityLiters;
    }
    this.engineStatus = this.fuelLiters > 0.05 ? 'idle' : 'no_fuel';
  }

  setFuelLiters(liters: number): void {
    this.fuelLiters = THREE.MathUtils.clamp(liters, 0, this.config.fuelCapacityLiters);
    if (this.fuelLiters > 0.05 && this.engineStatus === 'no_fuel') {
      this.engineStatus = 'idle';
      this.rpm = this.config.idleRpm;
    }
  }

  addFuelLiters(liters: number): number {
    const before = this.fuelLiters;
    this.setFuelLiters(before + Math.max(0, liters));
    return this.fuelLiters - before;
  }

  refuelFull(): void {
    this.setFuelLiters(this.config.fuelCapacityLiters);
  }

  coolDownEngine(): void {
    this.engineTempC = Math.min(this.engineTempC, 78);
    this.coolantTempC = Math.min(this.coolantTempC, 74);
    this.oilTempC = Math.min(this.oilTempC, 76);
    this.overheatStallLatched = false;
    this.manualStallLatched = false;
    if (this.gear === 0) {
      this.gear = 1;
      this.shiftFromGear = 1;
      this.shiftTargetGear = 1;
      this.isShifting = false;
      this.shiftProgress = 1;
    }
    if (this.fuelLiters > 0.05) {
      this.engineStatus = 'idle';
      this.rpm = Math.max(this.rpm, this.config.idleRpm);
    }
  }

  getFuelPct(): number {
    return THREE.MathUtils.clamp((this.fuelLiters / this.config.fuelCapacityLiters) * 100, 0, 100);
  }

  /**
   * Attempts to begin a real physical shift to targetGear (-1..5).
   * Transmission damage lengthens shift delay and adds gear engagement resistance.
   */
  private beginShift(targetGear: number, forwardSpeedMs: number, transmissionHealth: number): boolean {
    const clamped = Math.max(-1, Math.min(5, Math.round(targetGear)));
    const currentEffective = this.isShifting ? this.shiftTargetGear : this.gear;
    if (clamped === currentEffective) return false;

    // Mechanical safety lockouts (prevent crunching into Reverse at forward speed or 1st while reversing fast)
    if (clamped === -1 && forwardSpeedMs > 2.2) return false;
    if (clamped >= 1 && forwardSpeedMs < -2.2) return false;

    this.shiftFromGear = this.gear;
    this.shiftTargetGear = clamped;
    this.isShifting = true;
    this.shiftElapsed = 0;
    this.shiftProgress = 0;

    // Damaged synchros increase physical shift duration significantly
    const transWearFrac = THREE.MathUtils.clamp(1 - transmissionHealth / 100, 0, 1);
    const damageDelayExtra = transWearFrac * 0.36;
    const crossingReverse = this.shiftFromGear === -1 || clamped === -1;
    const baseDuration = crossingReverse ? 0.38 : clamped > this.shiftFromGear ? 0.28 : 0.32;
    this.shiftDuration = baseDuration + damageDelayExtra;
    this.shiftCooldown = this.shiftDuration + 0.14 + transWearFrac * 0.15;
    return true;
  }

  /**
   * Realistic 2.8L Turbodiesel 4x4 Torque Curve (Nm) as a function of RPM:
   * Strong low-end grunt (78% at idle), flat peak torque band 1850-2800 RPM, smooth taper to 4800 RPM.
   */
  public getEngineTorqueCurveNm(rpm: number): number {
    if (rpm < 320) return 0;
    const norm = THREE.MathUtils.clamp(
      (rpm - this.config.idleRpm) / (this.config.redlineRpm - this.config.idleRpm),
      0,
      1
    );
    let curve: number;
    if (norm < 0.26) {
      // Turbo spool buildup from idle to peak torque (~1850 RPM)
      curve = 0.72 + (norm / 0.26) * 0.28;
    } else if (norm < 0.56) {
      // Broad turbodiesel peak torque plateau (1850..3050 RPM)
      curve = 1.0 - ((norm - 0.26) / 0.3) * 0.05;
    } else if (norm < 0.85) {
      // Steady high-RPM pull (3050..4200 RPM)
      curve = 0.95 - ((norm - 0.56) / 0.29) * 0.2;
    } else {
      // Governor roll-off approaching redline (4200..4800 RPM)
      curve = 0.75 - ((norm - 0.85) / 0.15) * 0.35;
    }
    return this.config.peakTorqueNm * curve;
  }

  step(params: {
    dt: number;
    input: DriverInputState;
    forwardSpeedMs: number;
    drivetrain: DrivetrainMode;
    transmissionMode: TransmissionMode;
    ignitionOn: boolean;
    isFlipped: boolean;
    engineHealth: number; // 0..100
    transmissionHealth: number; // 0..100
    radiatorHealth: number; // 0..100
    fuelTankHealth: number; // 0..100
    waterDepthM: number;
    mudLoadFactor: number; // 0..1 extra engine strain in mud/hills
  }): DrivetrainOutput {
    const {
      dt,
      input,
      forwardSpeedMs,
      drivetrain,
      transmissionMode,
      ignitionOn,
      isFlipped,
      engineHealth,
      transmissionHealth,
      radiatorHealth,
      fuelTankHealth,
      waterDepthM,
      mudLoadFactor,
    } = params;

    this.transmissionMode = transmissionMode;
    const absSpeed = Math.abs(forwardSpeedMs);
    this.shiftCooldown = Math.max(0, this.shiftCooldown - dt);
    this.transSlipCooldown = Math.max(0, this.transSlipCooldown - dt);

    // 1. Fuel tank leak simulation (real continuous drain when fuelTank < 75%)
    const leakSeverity = fuelTankHealth < 75 ? (75 - fuelTankHealth) / 75 : 0;
    const fuelLeakRateLps = leakSeverity > 0 ? 0.015 + leakSeverity * 0.14 : 0;
    if (fuelLeakRateLps > 0 && this.fuelLiters > 0) {
      this.fuelLiters = Math.max(0, this.fuelLiters - fuelLeakRateLps * dt);
    }

    // 2. Ignition transition -> realistic 0.55s starter cranking sequence
    if (ignitionOn && !this.prevIgnitionOn) {
      this.manualStallLatched = false;
      if (this.coolantTempC < 116) {
        this.overheatStallLatched = false;
      }
      if (this.fuelLiters > 0.05 && engineHealth >= 5 && !isFlipped && waterDepthM < 0.75) {
        this.crankTimer = 0.55;
      }
    }
    this.prevIgnitionOn = ignitionOn;

    // Clear overheat latch once cooled below 106°C
    if (this.overheatStallLatched && this.coolantTempC < 106) {
      this.overheatStallLatched = false;
    }

    // 3. Resolve engine operational status
    if (!ignitionOn) {
      this.crankTimer = 0;
      this.manualStallLatched = false;
      this.engineStatus = 'off';
    } else if (this.fuelLiters <= 0.01) {
      this.crankTimer = 0;
      this.engineStatus = 'no_fuel';
    } else if (isFlipped || engineHealth < 5 || waterDepthM > 0.78) {
      this.crankTimer = 0;
      this.engineStatus = 'stalled';
    } else if (this.overheatStallLatched || this.coolantTempC >= 122) {
      this.overheatStallLatched = true;
      this.crankTimer = 0;
      this.engineStatus = 'overheated';
    } else if (this.crankTimer > 0) {
      this.crankTimer = Math.max(0, this.crankTimer - dt);
      this.engineStatus = 'starting';
    } else if (this.manualStallLatched) {
      // Allow restarting via clutch + throttle OR toggling ignition
      if (input.clutch > 0.7 && input.throttle > 0.2) {
        this.manualStallLatched = false;
        this.crankTimer = 0.45;
        this.engineStatus = 'starting';
      } else {
        this.engineStatus = 'stalled';
      }
    } else {
      const demand = Math.max(input.throttle, input.reverse);
      this.engineStatus = demand > 0.05 || absSpeed > 0.6 ? 'running' : 'idle';
    }

    const engineCanDeliver = this.engineStatus === 'running' || this.engineStatus === 'idle';

    // 4. Explicit Gear Commands (Keyboard / Gamepad / Touch work in BOTH Auto and Manual)
    let manualCommandIssued = false;
    if (typeof input.directGear === 'number') {
      manualCommandIssued = this.beginShift(input.directGear, forwardSpeedMs, transmissionHealth);
    } else if (input.shiftUp) {
      const base = this.isShifting ? this.shiftTargetGear : this.gear;
      manualCommandIssued = this.beginShift(base + 1, forwardSpeedMs, transmissionHealth);
    } else if (input.shiftDown) {
      const base = this.isShifting ? this.shiftTargetGear : this.gear;
      manualCommandIssued = this.beginShift(base - 1, forwardSpeedMs, transmissionHealth);
    }

    // 5. Resolve Throttle, Reverse, Service Brake & Auto/Manual Gearbox Behavior
    let driveThrottle = 0;
    let activeBrake = input.brake;

    if (transmissionMode === 'manual') {
      if (this.gear === -1) {
        driveThrottle = Math.max(input.throttle, input.reverse);
      } else {
        driveThrottle = input.throttle;
        if (input.reverse > 0.05) {
          activeBrake = Math.max(activeBrake, input.reverse * 0.9);
        }
      }
    } else {
      if (input.reverse > 0.05 && input.throttle < 0.05) {
        if (forwardSpeedMs > 1.8) {
          activeBrake = Math.max(activeBrake, input.reverse * 0.85);
          driveThrottle = 0;
        } else {
          if (
            !manualCommandIssued &&
            this.gear !== -1 &&
            (!this.isShifting || this.shiftTargetGear !== -1)
          ) {
            this.beginShift(-1, forwardSpeedMs, transmissionHealth);
          }
          driveThrottle = this.gear === -1 ? input.reverse : 0;
        }
      } else if (input.throttle > 0.05) {
        if (forwardSpeedMs < -1.8) {
          activeBrake = Math.max(activeBrake, input.throttle * 0.85);
          driveThrottle = 0;
        } else {
          if (
            !manualCommandIssued &&
            this.gear <= 0 &&
            (!this.isShifting || this.shiftTargetGear <= 0)
          ) {
            this.beginShift(1, forwardSpeedMs, transmissionHealth);
          }
          driveThrottle = this.gear >= 1 ? input.throttle : 0;
        }
      } else if (absSpeed < 0.15 && activeBrake < 0.05 && this.gear === -1 && !this.isShifting) {
        this.beginShift(1, forwardSpeedMs, transmissionHealth);
      }

      // Automatic upshift / downshift scaled to each vehicle's engine RPM band
      if (this.gear >= 1 && !this.isShifting && this.shiftCooldown <= 0 && engineCanDeliver) {
        const rpmSpan = Math.max(1200, this.config.redlineRpm - this.config.idleRpm);
        const upshiftRpm = this.config.idleRpm + rpmSpan * (drivetrain === '4L' ? 0.72 : 0.78);
        const downshiftRpm = this.config.idleRpm + rpmSpan * (drivetrain === '4L' ? 0.18 : 0.22);
        if (this.rpm > upshiftRpm && this.gear < 5 && driveThrottle > 0.22) {
          this.beginShift(this.gear + 1, forwardSpeedMs, transmissionHealth);
        } else if (this.rpm < downshiftRpm && this.gear > 1) {
          this.beginShift(this.gear - 1, forwardSpeedMs, transmissionHealth);
        }
      }
    }

    // 6. Advance Physical Shift State Machine & Real Clutch Engagement
    let autoClutchForShift = 0;
    if (this.isShifting) {
      this.shiftElapsed += dt;
      this.shiftProgress = THREE.MathUtils.clamp(this.shiftElapsed / this.shiftDuration, 0, 1);
      autoClutchForShift = Math.sin(this.shiftProgress * Math.PI);

      if (this.shiftProgress >= 0.5 && this.gear !== this.shiftTargetGear) {
        this.gear = this.shiftTargetGear;
      }

      if (this.shiftProgress >= 1) {
        this.gear = this.shiftTargetGear;
        this.shiftFromGear = this.gear;
        this.isShifting = false;
        this.shiftProgress = 1;
      }
    }

    // In Manual mode with a high gear (2..5) at near-standstill and clutch released, realistic lugging can stall!
    const manualLugging =
      transmissionMode === 'manual' &&
      engineCanDeliver &&
      this.gear >= 2 &&
      !this.isShifting &&
      input.clutch < 0.25 &&
      absSpeed < 1.1 &&
      driveThrottle < 0.18;

    if (manualLugging) {
      this.lugTimer += dt;
      if (this.lugTimer > 0.9) {
        this.manualStallLatched = true;
        this.lugTimer = 0;
        this.engineStatus = 'stalled';
      }
    } else {
      this.lugTimer = Math.max(0, this.lugTimer - dt * 2.2);
    }

    // Anti-stall idle clutch feathering in Auto mode or 1st/Reverse gear at standstill
    const antiStallClutch =
      transmissionMode === 'auto' || this.gear <= 1
        ? absSpeed < 0.45 && (activeBrake > 0.35 || driveThrottle < 0.05)
          ? 0.82
          : 0
        : 0;
    this.clutch = THREE.MathUtils.clamp(
      Math.max(input.clutch, autoClutchForShift, antiStallClutch),
      0,
      1
    );

    const lowRange = drivetrain === '4L';
    const rangeMult = lowRange ? this.config.lowRangeMultiplier : 1.0;

    const gearRatio =
      this.gear === -1
        ? this.config.reverseRatio
        : this.gear === 0
          ? 0
          : this.config.gearRatios[this.gear];
    const totalRatio = gearRatio * this.config.finalDriveRatio * rangeMult;

    const ambientTemp = 31;
    const coolingBaseRate = (0.28 + 0.72 * (radiatorHealth / 100)) * (1 + Math.min(1.5, absSpeed * 0.09));

    // 7. Non-running states (off / stalled / overheated / no_fuel / cranking)
    if (!engineCanDeliver || this.manualStallLatched) {
      const targetRpm = this.engineStatus === 'starting' ? 360 : 0;
      this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, Math.min(1, dt * 8));
      this.coolantTempC = THREE.MathUtils.lerp(
        this.coolantTempC,
        ambientTemp,
        Math.min(1, dt * 0.045 * coolingBaseRate)
      );
      this.engineTempC = THREE.MathUtils.lerp(
        this.engineTempC,
        ambientTemp,
        Math.min(1, dt * 0.032 * coolingBaseRate)
      );
      this.oilTempC = THREE.MathUtils.lerp(
        this.oilTempC,
        ambientTemp,
        Math.min(1, dt * 0.025)
      );
      const crankOil = this.engineStatus === 'starting' ? 0.85 : 0;
      this.oilPressureBar = THREE.MathUtils.lerp(this.oilPressureBar, crankOil, Math.min(1, dt * 5));

      return {
        rpm: Math.round(this.rpm),
        engineTorqueNm: 0,
        enginePowerKw: 0,
        gear: this.gear,
        transmissionMode: this.transmissionMode,
        isShifting: this.isShifting,
        shiftFromGear: this.shiftFromGear,
        shiftTargetGear: this.shiftTargetGear,
        shiftProgress: this.shiftProgress,
        clutch: this.clutch,
        engineStatus: this.engineStatus,
        fuelPct: this.getFuelPct(),
        fuelLiters: this.fuelLiters,
        fuelLeakRateLps,
        fuelBurnLph: 0,
        kmPerLiter: this.kmPerLiter,
        lPer100Km: this.lPer100Km,
        estimatedRangeKm: Math.round(this.fuelLiters * this.kmPerLiter),
        engineTempC: this.engineTempC,
        coolantTempC: this.coolantTempC,
        oilTempC: this.oilTempC,
        oilPressureBar: this.oilPressureBar,
        isOverheating: this.coolantTempC > 106,
        overheatEngineDamagePerSec: 0,
        totalWheelTorqueNm: 0,
        engineBrakingTorqueNm: 0,
        driveThrottle: 0,
        activeBrake,
      };
    }

    // 8. Connected Engine RPM, Torque & Power Curves
    const clutchCoupling =
      this.gear === 0 || this.isShifting || input.clutch >= 0.92
        ? 0
        : THREE.MathUtils.clamp(1 - input.clutch / 0.92, 0, 1);

    const wheelOmega = absSpeed / this.config.wheelRadius;
    const coupledRpm = (wheelOmega * totalRatio * 60) / (2 * Math.PI);
    const freeRevTarget =
      this.config.idleRpm + Math.max(input.throttle, this.gear === -1 ? input.reverse : 0) * 3400;

    let targetRpm: number;
    if (this.gear === 0 || input.clutch > 0.65) {
      targetRpm = freeRevTarget;
    } else if (this.isShifting) {
      targetRpm = THREE.MathUtils.lerp(
        this.rpm,
        Math.max(this.config.idleRpm + 240, coupledRpm * 0.9),
        0.35
      );
    } else if (manualLugging) {
      targetRpm = Math.max(420, coupledRpm * 0.85);
    } else {
      targetRpm = Math.max(
        this.config.idleRpm,
        coupledRpm * 0.84 + freeRevTarget * 0.18 + driveThrottle * 420
      );
    }

    // Rough misfire RPM jitter when engine is heavily damaged (< 45%)
    const engineWearFrac = THREE.MathUtils.clamp(1 - engineHealth / 100, 0, 1);
    const misfireDrop =
      engineHealth < 45 ? Math.sin(this.coolantTempC * 7.3 + this.rpm * 0.02) * engineWearFrac * 140 : 0;

    targetRpm = THREE.MathUtils.clamp(
      targetRpm + misfireDrop,
      manualLugging ? 400 : this.config.idleRpm,
      this.config.redlineRpm
    );
    this.rpm = THREE.MathUtils.lerp(this.rpm, targetRpm, Math.min(1, dt * 9.0));

    const rpmFactor = THREE.MathUtils.clamp(
      (this.rpm - this.config.idleRpm) / (this.config.redlineRpm - this.config.idleRpm),
      0,
      1
    );

    // 9. Complete Thermal Simulation: Engine Block Temp, Coolant Temp, Oil Temp & Oil Pressure
    const radiatorEfficiency = 0.22 + 0.78 * (radiatorHealth / 100);
    const airflowCoolingKw = (0.35 + Math.min(1.45, absSpeed * 0.085)) * radiatorEfficiency;
    const heatGeneration =
      0.55 +
      driveThrottle * (lowRange ? 1.55 : 1.1) +
      rpmFactor * 1.15 +
      mudLoadFactor * 0.75 +
      engineWearFrac * 0.45;

    // Coolant target reacts authentically to radiator health & sustained high-load climbs/mud pulling
    const radiatorLossTemp = (1 - radiatorEfficiency) * 38;
    const targetCoolant = THREE.MathUtils.clamp(
      82 + heatGeneration * 13.5 + radiatorLossTemp - airflowCoolingKw * 14.5,
      45,
      126
    );
    const coolantRate = targetCoolant > this.coolantTempC ? 0.16 : 0.11 * radiatorEfficiency;
    this.coolantTempC = THREE.MathUtils.lerp(
      this.coolantTempC,
      targetCoolant,
      Math.min(1, dt * coolantRate)
    );

    // Engine metal block runs ~6-14°C hotter than coolant under heavy throttle
    const targetEngineTemp = THREE.MathUtils.clamp(
      this.coolantTempC + 5 + driveThrottle * 10 + rpmFactor * 6,
      45,
      142
    );
    this.engineTempC = THREE.MathUtils.lerp(
      this.engineTempC,
      targetEngineTemp,
      Math.min(1, dt * 0.22)
    );

    // Sump Oil Temp lags block temp & climbs under sustained high RPM / mud slogging
    const targetOilTemp = THREE.MathUtils.clamp(
      this.coolantTempC + 4 + rpmFactor * 18 + mudLoadFactor * 8,
      42,
      148
    );
    this.oilTempC = THREE.MathUtils.lerp(this.oilTempC, targetOilTemp, Math.min(1, dt * 0.08));

    // Oil Pressure depends on RPM, engine bearing health, and oil viscosity thinning at high oil temp
    const oilViscosityFactor = THREE.MathUtils.clamp(1.08 - Math.max(0, this.oilTempC - 95) * 0.0085, 0.55, 1.1);
    const bearingHealthFactor = 0.45 + 0.55 * (engineHealth / 100);
    const targetOilBar = (1.65 + rpmFactor * 3.15) * oilViscosityFactor * bearingHealthFactor;
    this.oilPressureBar = THREE.MathUtils.lerp(this.oilPressureBar, targetOilBar, Math.min(1, dt * 4.5));

    const isOverheating = this.coolantTempC > 106;
    // Sustained overheating above 108°C progressively damages engine head gasket & bearings
    const overheatEngineDamagePerSec =
      this.coolantTempC > 108 ? ((this.coolantTempC - 108) / 14) * 2.4 : 0;

    // 10. Real Vehicle-Specific Fuel Consumption (coupled to class, load, RPM, 4L, and worn engine inefficiency)
    const classFuelMult = getVehicleFuelConsumptionMultiplier(this.config.category);
    const burnLitersPerSec =
      (0.0021 +
        Math.max(driveThrottle, input.throttle * 0.45) *
          (0.0155 + rpmFactor * 0.0225) *
          (lowRange ? 1.24 : 1.0)) *
      classFuelMult *
      (1 + engineWearFrac * 0.28);
    this.fuelLiters = Math.max(0, this.fuelLiters - burnLitersPerSec * dt);

    // Real-time smoothed fuel economy telemetry (km/L, L/100km, remaining range)
    const speedKmh = absSpeed * 3.6;
    const instantLph = burnLitersPerSec * 3600;
    this.fuelBurnLph = THREE.MathUtils.lerp(this.fuelBurnLph, instantLph, Math.min(1, dt * 3.0));
    const nominalCruiseKmpl = 11.4 / classFuelMult;
    const instantKmpl =
      speedKmh > 4 && instantLph > 0.25
        ? THREE.MathUtils.clamp((speedKmh / instantLph) * 2.1, 2.2, 18.5)
        : nominalCruiseKmpl * (lowRange ? 0.72 : 0.94);
    this.kmPerLiter = THREE.MathUtils.lerp(this.kmPerLiter, instantKmpl, Math.min(1, dt * 1.4));
    this.lPer100Km = Math.round((100 / Math.max(1.5, this.kmPerLiter)) * 10) / 10;
    this.estimatedRangeKm = Math.max(0, Math.round(this.fuelLiters * this.kmPerLiter));

    // 11. Severely damaged transmission (< 32% health) can pop out of gear under heavy load
    if (
      transmissionHealth < 32 &&
      this.gear >= 1 &&
      !this.isShifting &&
      this.transSlipCooldown <= 0 &&
      driveThrottle > 0.78 &&
      rpmFactor > 0.65 &&
      Math.random() < (32 - transmissionHealth) * 0.0025 * dt * 60
    ) {
      this.beginShift(0, forwardSpeedMs, transmissionHealth);
      this.transSlipCooldown = 5.5;
    }

    // 12. Torque & Power delivery (affected by engine health, overheating derate & transmission efficiency)
    const engineHealthFactor =
      engineHealth >= 80
        ? 1.0
        : THREE.MathUtils.clamp(0.28 + (engineHealth / 80) * 0.72, 0.25, 1.0);
    const overheatDerate =
      this.coolantTempC > 106
        ? THREE.MathUtils.clamp(1 - ((this.coolantTempC - 106) / 18) * 0.45, 0.5, 1.0)
        : 1.0;
    const transmissionEfficiency = 0.56 + 0.29 * (transmissionHealth / 100); // 0.85 pristine -> 0.56 damaged

    const maxSpeedForRange = lowRange ? 12.2 : this.gear === -1 ? 10.5 : 35.5;
    const speedLimiter =
      absSpeed > maxSpeedForRange * 0.85
        ? THREE.MathUtils.clamp(
            1 - (absSpeed - maxSpeedForRange * 0.85) / (maxSpeedForRange * 0.25),
            0,
            1
          )
        : 1;

    const availableEngineTorqueNm =
      this.getEngineTorqueCurveNm(this.rpm) * engineHealthFactor * overheatDerate;
    const deliveredEngineTorqueNm = availableEngineTorqueNm * driveThrottle * speedLimiter;
    const enginePowerKw = (deliveredEngineTorqueNm * this.rpm * (2 * Math.PI / 60)) / 1000;

    const directionSign = this.gear === -1 ? -1 : 1;
    const totalWheelTorqueNm =
      deliveredEngineTorqueNm *
      totalRatio *
      transmissionEfficiency *
      clutchCoupling *
      directionSign;

    // 13. Real Compression Engine Braking (strongest in 4L / low gears off-throttle!)
    const offThrottle = driveThrottle < 0.05 && this.gear !== 0 && !this.isShifting && clutchCoupling > 0.1;
    const engineBrakingTorqueNm = offThrottle
      ? (22 + rpmFactor * 74) * totalRatio * transmissionEfficiency * clutchCoupling * 0.42
      : 0;

    return {
      rpm: Math.round(this.rpm),
      engineTorqueNm: Math.round(deliveredEngineTorqueNm),
      enginePowerKw: Math.round(enginePowerKw * 10) / 10,
      gear: this.gear,
      transmissionMode: this.transmissionMode,
      isShifting: this.isShifting,
      shiftFromGear: this.shiftFromGear,
      shiftTargetGear: this.shiftTargetGear,
      shiftProgress: this.shiftProgress,
      clutch: this.clutch,
      engineStatus: this.engineStatus,
      fuelPct: this.getFuelPct(),
      fuelLiters: this.fuelLiters,
      fuelLeakRateLps,
      fuelBurnLph: Math.round(this.fuelBurnLph * 10) / 10,
      kmPerLiter: Math.round(this.kmPerLiter * 10) / 10,
      lPer100Km: this.lPer100Km,
      estimatedRangeKm: this.estimatedRangeKm,
      engineTempC: this.engineTempC,
      coolantTempC: this.coolantTempC,
      oilTempC: this.oilTempC,
      oilPressureBar: this.oilPressureBar,
      isOverheating,
      overheatEngineDamagePerSec,
      totalWheelTorqueNm,
      engineBrakingTorqueNm,
      driveThrottle,
      activeBrake,
    };
  }
}

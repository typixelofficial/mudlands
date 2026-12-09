import * as THREE from 'three';
import {
  createPristineComponents,
  type RepairComponentKey,
  type SurfaceType,
  type VehicleComponentHealth,
  type VehicleWarnings,
} from '../types/game';

export const FUEL_PRICE_PER_LITER_INR = 98;

export interface RepairLineItem {
  key: RepairComponentKey;
  label: string;
  category: 'powertrain' | 'chassis' | 'suspension' | 'tyres';
  healthPct: number;
  statusText: string;
  costInr: number;
  needsRepair: boolean;
}

const _invQuat = new THREE.Quaternion();
const _localDv = new THREE.Vector3();

/**
 * Computes transparent itemized repair quotes (in INR) for Ghats 4x4 Repair Garage
 * directly from real component damage states.
 */
export function buildRepairQuote(components: VehicleComponentHealth): {
  items: RepairLineItem[];
  totalCostInr: number;
} {
  const wheelLabels = ['Front-Left (FL)', 'Front-Right (FR)', 'Rear-Left (RL)', 'Rear-Right (RR)'];
  const items: RepairLineItem[] = [];

  const pushSystem = (
    key: RepairComponentKey,
    label: string,
    category: RepairLineItem['category'],
    health: number,
    maxCostInr: number,
    warnText?: string
  ) => {
    const h = Math.round(THREE.MathUtils.clamp(health, 0, 100));
    const missing = 100 - h;
    const costInr = missing >= 2 ? Math.max(80, Math.round((missing / 100) * maxCostInr)) : 0;
    items.push({
      key,
      label,
      category,
      healthPct: h,
      statusText:
        h >= 98
          ? 'Optimal'
          : warnText ?? (h < 35 ? 'Critical' : h < 70 ? 'Worn' : 'Minor Wear'),
      costInr,
      needsRepair: missing >= 2,
    });
  };

  pushSystem(
    'engine',
    '2.8L Turbodiesel Engine',
    'powertrain',
    components.engine,
    4800,
    components.engine < 15 ? 'Engine Failure' : components.engine < 55 ? 'Power Loss' : undefined
  );
  pushSystem(
    'radiator',
    'Radiator & Cooling Core',
    'powertrain',
    components.radiator,
    2400,
    components.radiator < 55 ? 'Overheat Risk' : undefined
  );
  pushSystem(
    'transmission',
    '5-Spd Gearbox & Transfer Case',
    'powertrain',
    components.transmission,
    3600,
    components.transmission < 50 ? 'Rough Shifts' : undefined
  );
  pushSystem(
    'fuelTank',
    'Fuel Tank & Supply Lines',
    'powertrain',
    components.fuelTank,
    1800,
    components.fuelTank < 75 ? 'Active Fuel Leak' : undefined
  );
  pushSystem(
    'brakes',
    'Disc Brakes & Hydraulics',
    'chassis',
    components.brakes,
    1950,
    components.brakes < 55 ? 'Long Stopping' : undefined
  );
  pushSystem('body', 'Bodywork, Paint & Bullbar', 'chassis', components.body, 2200);
  pushSystem(
    'headlight_left',
    'Left Headlight Assembly',
    'chassis',
    components.headlights.left,
    650,
    components.headlights.left < 30 ? 'Lamp Failed' : undefined
  );
  pushSystem(
    'headlight_right',
    'Right Headlight Assembly',
    'chassis',
    components.headlights.right,
    650,
    components.headlights.right < 30 ? 'Lamp Failed' : undefined
  );

  for (let i = 0; i < 4; i++) {
    const key = `suspension_${i}` as RepairComponentKey;
    pushSystem(
      key,
      `Suspension · ${wheelLabels[i]}`,
      'suspension',
      components.suspension[i],
      1400,
      components.suspension[i] < 50 ? 'Bent / Soft Strut' : undefined
    );
  }

  for (let i = 0; i < 4; i++) {
    const t = components.tyres[i];
    const key = `tyre_${i}` as RepairComponentKey;
    const effectiveHealth = t.punctured
      ? Math.min(20, t.health)
      : Math.min(t.health, 100 - t.wear);
    const missing = 100 - effectiveHealth;
    const needsRepair = t.punctured || missing >= 4;
    const costInr = !needsRepair
      ? 0
      : t.punctured
        ? Math.max(450, Math.round(450 + (missing / 100) * 900))
        : Math.max(120, Math.round((missing / 100) * 1100));
    items.push({
      key,
      label: `Mud-Terrain Tyre · ${wheelLabels[i]}`,
      category: 'tyres',
      healthPct: Math.round(effectiveHealth),
      statusText: t.punctured
        ? `PUNCTURED (${Math.round(t.pressurePsi)} PSI)`
        : t.wear > 65
          ? `Worn Tread (${Math.round(100 - t.wear)}%)`
          : `OK · ${Math.round(t.pressurePsi)} PSI`,
      costInr,
      needsRepair,
    });
  }

  const totalCostInr = items.reduce((sum, item) => sum + item.costInr, 0);
  return { items, totalCostInr };
}

/**
 * Phase 12 Individual Component Damage, Tyre Wear/Puncture & Physical Rollover Controller.
 * Every damage increment is caused strictly by directional Rapier rigidbody collision impulses,
 * suspension bottom-outs, harsh rock/gravel tyre impacts, thermal overheating, or brake fade.
 */
export class DamageAndRolloverController {
  public components: VehicleComponentHealth = createPristineComponents(30);
  public damagePct = 0;
  public isFlipped = false;

  private prevLinVel = new THREE.Vector3();
  private hasPrevVel = false;
  private flipTimer = 0;
  private impactCooldown = 0;
  private wheelImpactCooldowns = [0, 0, 0, 0];

  cloneComponents(): VehicleComponentHealth {
    return {
      engine: this.components.engine,
      transmission: this.components.transmission,
      radiator: this.components.radiator,
      brakes: this.components.brakes,
      body: this.components.body,
      fuelTank: this.components.fuelTank,
      headlights: {
        left: this.components.headlights.left,
        right: this.components.headlights.right,
      },
      suspension: [...this.components.suspension] as [number, number, number, number],
      tyres: this.components.tyres.map((t) => ({ ...t })) as VehicleComponentHealth['tyres'],
    };
  }

  hydrateComponents(saved: VehicleComponentHealth): void {
    this.components = {
      engine: THREE.MathUtils.clamp(saved.engine, 0, 100),
      transmission: THREE.MathUtils.clamp(saved.transmission, 0, 100),
      radiator: THREE.MathUtils.clamp(saved.radiator, 0, 100),
      brakes: THREE.MathUtils.clamp(saved.brakes, 0, 100),
      body: THREE.MathUtils.clamp(saved.body, 0, 100),
      fuelTank: THREE.MathUtils.clamp(saved.fuelTank, 0, 100),
      headlights: {
        left: THREE.MathUtils.clamp(saved.headlights.left, 0, 100),
        right: THREE.MathUtils.clamp(saved.headlights.right, 0, 100),
      },
      suspension: saved.suspension.map((v) => THREE.MathUtils.clamp(v, 0, 100)) as [
        number,
        number,
        number,
        number,
      ],
      tyres: saved.tyres.map((t) => ({
        health: THREE.MathUtils.clamp(t.health, 0, 100),
        wear: THREE.MathUtils.clamp(t.wear, 0, 100),
        pressurePsi: THREE.MathUtils.clamp(t.pressurePsi, 4, 38),
        punctured: Boolean(t.punctured),
      })) as VehicleComponentHealth['tyres'],
    };
    this.recomputeOverallDamagePct();
  }

  reset(repairDamage = false, targetPressurePsi = 30): void {
    this.isFlipped = false;
    this.flipTimer = 0;
    this.hasPrevVel = false;
    if (repairDamage) {
      this.repairFull(targetPressurePsi);
    }
  }

  repairFull(targetPressurePsi = 30): void {
    this.components = createPristineComponents(targetPressurePsi);
    this.damagePct = 0;
  }

  repairComponent(key: RepairComponentKey, targetPressurePsi = 30): void {
    const c = this.components;
    if (key === 'all') {
      this.repairFull(targetPressurePsi);
      return;
    }
    switch (key) {
      case 'engine':
        c.engine = 100;
        break;
      case 'transmission':
        c.transmission = 100;
        break;
      case 'radiator':
        c.radiator = 100;
        break;
      case 'brakes':
        c.brakes = 100;
        break;
      case 'body':
        c.body = 100;
        break;
      case 'fuelTank':
        c.fuelTank = 100;
        break;
      case 'headlight_left':
        c.headlights.left = 100;
        break;
      case 'headlight_right':
        c.headlights.right = 100;
        break;
      case 'suspension_0':
      case 'suspension_1':
      case 'suspension_2':
      case 'suspension_3': {
        const idx = Number(key.split('_')[1]);
        c.suspension[idx] = 100;
        break;
      }
      case 'tyre_0':
      case 'tyre_1':
      case 'tyre_2':
      case 'tyre_3': {
        const idx = Number(key.split('_')[1]);
        c.tyres[idx] = {
          health: 100,
          wear: 0,
          pressurePsi: targetPressurePsi,
          punctured: false,
        };
        break;
      }
    }
    this.recomputeOverallDamagePct();
  }

  /**
   * Direct physical damage hook for verifiable gameplay stress/impact conditions
   * (e.g. severe corner rock pinch or radiator puncture).
   */
  public applyComponentDamage(
    component: 'engine' | 'transmission' | 'radiator' | 'brakes' | 'body' | 'fuelTank',
    amount: number
  ): void {
    this.components[component] = THREE.MathUtils.clamp(
      this.components[component] - Math.max(0, amount),
      0,
      100
    );
    this.recomputeOverallDamagePct();
  }

  public damageWheelCorner(
    wheelIndex: number,
    suspensionLoss: number,
    tyreHealthLoss: number,
    forcePuncture = false
  ): void {
    if (wheelIndex < 0 || wheelIndex > 3) return;
    const c = this.components;
    c.suspension[wheelIndex] = THREE.MathUtils.clamp(
      c.suspension[wheelIndex] - Math.max(0, suspensionLoss),
      0,
      100
    );
    const tyre = c.tyres[wheelIndex];
    tyre.health = THREE.MathUtils.clamp(tyre.health - Math.max(0, tyreHealthLoss), 0, 100);
    if (forcePuncture || tyre.health < 24) {
      tyre.punctured = true;
    }
    this.recomputeOverallDamagePct();
  }

  public getWarnings(coolantTempC: number, oilPressureBar: number, engineStatus: string): VehicleWarnings {
    const c = this.components;
    const anyTyreBad = c.tyres.some((t) => t.punctured || t.health < 55 || t.wear > 78 || t.pressurePsi < 11);
    return {
      engine: c.engine < 65 || engineStatus === 'stalled' || engineStatus === 'overheated',
      overheat: coolantTempC > 106 || c.radiator < 50,
      brake: c.brakes < 65,
      oil: engineStatus !== 'off' && oilPressureBar < 1.15,
      fuelLeak: c.fuelTank < 75,
      tyre: anyTyreBad,
      transmission: c.transmission < 65,
    };
  }

  private recomputeOverallDamagePct(): void {
    const c = this.components;
    const avgSusp =
      (c.suspension[0] + c.suspension[1] + c.suspension[2] + c.suspension[3]) * 0.25;
    const avgTyre =
      c.tyres.reduce(
        (sum, t) => sum + (t.punctured ? Math.min(18, t.health) : Math.min(t.health, 100 - t.wear * 0.6)),
        0
      ) * 0.25;
    const avgLights = (c.headlights.left + c.headlights.right) * 0.5;

    const weightedHealth =
      c.engine * 0.22 +
      c.transmission * 0.14 +
      c.radiator * 0.12 +
      c.brakes * 0.12 +
      avgSusp * 0.14 +
      avgTyre * 0.14 +
      c.fuelTank * 0.05 +
      c.body * 0.05 +
      avgLights * 0.02;

    this.damagePct = THREE.MathUtils.clamp(100 - weightedHealth, 0, 100);
  }

  step(params: {
    dt: number;
    linVel: THREE.Vector3;
    angVel: THREE.Vector3;
    chassisQuat: THREE.Quaternion;
    chassisUp: THREE.Vector3;
    groundedWheelCount: number;
    wheelCompressions: [number, number, number, number];
    wheelCompVels: [number, number, number, number];
    wheelNormalLoads: [number, number, number, number];
    wheelSurfaces: [SurfaceType, SurfaceType, SurfaceType, SurfaceType];
    wheelSlips: [number, number, number, number];
    wheelSpeedsMs: [number, number, number, number];
    activeBrake: number;
    speedMs: number;
    overheatEngineDamagePerSec: number;
    targetPressurePsi: number;
  }): { damagePct: number; isFlipped: boolean; impactIntensity: number } {
    const {
      dt,
      linVel,
      angVel,
      chassisQuat,
      chassisUp,
      groundedWheelCount,
      wheelCompressions,
      wheelCompVels,
      wheelNormalLoads,
      wheelSurfaces,
      wheelSlips,
      wheelSpeedsMs,
      activeBrake,
      speedMs,
      overheatEngineDamagePerSec,
      targetPressurePsi,
    } = params;

    const c = this.components;
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    for (let i = 0; i < 4; i++) {
      this.wheelImpactCooldowns[i] = Math.max(0, this.wheelImpactCooldowns[i] - dt);
    }

    let impactIntensity = 0;

    // 1. Directional Rigidbody Collision Impact Detection -> Specific Components!
    if (this.hasPrevVel && dt > 0.0001) {
      const dvx = linVel.x - this.prevLinVel.x;
      const dvy = linVel.y - this.prevLinVel.y;
      const dvz = linVel.z - this.prevLinVel.z;
      const horizDv = Math.hypot(dvx, dvz);
      const vertDv = Math.abs(dvy);

      // Transform delta-V into chassis local frame (vehicle forward = -Z, right = +X, up = +Y)
      // A frontal crash produces a strong +Z impulse (pushed backward).
      _invQuat.copy(chassisQuat).invert();
      _localDv.set(dvx, dvy, dvz).applyQuaternion(_invQuat);

      const crashDelta = Math.max(horizDv - 2.1, vertDv - 4.2);
      if (crashDelta > 0 && this.impactCooldown <= 0) {
        impactIntensity = Math.min(1, crashDelta / 8.5);
        this.impactCooldown = 0.25;

        // Body panels absorb part of every impact
        c.body = Math.max(0, c.body - crashDelta * 4.2);

        const absLocalX = Math.abs(_localDv.x);
        const absLocalZ = Math.abs(_localDv.z);

        // Frontal collision (+Z local impulse): Radiator, Headlights, Engine & Front Suspension
        if (_localDv.z > 1.4 && absLocalZ >= absLocalX * 0.6) {
          c.radiator = Math.max(0, c.radiator - crashDelta * 5.8);
          c.engine = Math.max(0, c.engine - crashDelta * 3.4);
          c.suspension[0] = Math.max(0, c.suspension[0] - crashDelta * 2.1);
          c.suspension[1] = Math.max(0, c.suspension[1] - crashDelta * 2.1);

          // Bias headlight failure to the struck corner based on lateral impulse or yaw spin
          const hitSideBias = _localDv.x + angVel.y * 0.6;
          if (hitSideBias > 0.35) {
            // Left front struck (pushed right -> +X)
            c.headlights.left = Math.max(0, c.headlights.left - crashDelta * 13.5);
            c.headlights.right = Math.max(0, c.headlights.right - crashDelta * 2.5);
            c.tyres[0].health = Math.max(0, c.tyres[0].health - crashDelta * 4.5);
          } else if (hitSideBias < -0.35) {
            // Right front struck (pushed left -> -X)
            c.headlights.right = Math.max(0, c.headlights.right - crashDelta * 13.5);
            c.headlights.left = Math.max(0, c.headlights.left - crashDelta * 2.5);
            c.tyres[1].health = Math.max(0, c.tyres[1].health - crashDelta * 4.5);
          } else {
            // Center head-on impact
            c.headlights.left = Math.max(0, c.headlights.left - crashDelta * 7.5);
            c.headlights.right = Math.max(0, c.headlights.right - crashDelta * 7.5);
          }
        }

        // Rear collision (-Z local impulse): Fuel Tank & Rear Suspension
        if (_localDv.z < -1.4 && absLocalZ >= absLocalX * 0.6) {
          c.fuelTank = Math.max(0, c.fuelTank - crashDelta * 6.4);
          c.suspension[2] = Math.max(0, c.suspension[2] - crashDelta * 2.0);
          c.suspension[3] = Math.max(0, c.suspension[3] - crashDelta * 2.0);
        }

        // Side collision (±X local impulse): Struck-side Suspension & Tyres
        if (absLocalX > 1.5) {
          const hitLeft = _localDv.x > 0;
          const idxF = hitLeft ? 0 : 1;
          const idxR = hitLeft ? 2 : 3;
          c.suspension[idxF] = Math.max(0, c.suspension[idxF] - crashDelta * 5.2);
          c.suspension[idxR] = Math.max(0, c.suspension[idxR] - crashDelta * 3.8);
          c.tyres[idxF].health = Math.max(0, c.tyres[idxF].health - crashDelta * 6.5);
          if (crashDelta > 4.2 || c.tyres[idxF].health < 24) {
            c.tyres[idxF].punctured = true;
          }
        }

        // Hard vertical slam (rough landing / drop onto rocks): Suspension, Gearbox & Fuel Tank
        if (vertDv > 4.2) {
          const slam = vertDv - 4.2;
          for (let i = 0; i < 4; i++) {
            const weight = 0.5 + wheelCompressions[i];
            c.suspension[i] = Math.max(0, c.suspension[i] - slam * 4.8 * weight);
            if (wheelSurfaces[i] === 'rock' && slam > 2.0) {
              c.tyres[i].health = Math.max(0, c.tyres[i].health - slam * 6.5);
              if (c.tyres[i].health < 25) c.tyres[i].punctured = true;
            }
          }
          c.transmission = Math.max(0, c.transmission - slam * 3.6);
          c.fuelTank = Math.max(0, c.fuelTank - slam * 2.4);
        }

        // Severe crashes also strain brake lines & transmission mounts
        if (crashDelta > 3.5) {
          c.brakes = Math.max(0, c.brakes - (crashDelta - 3.0) * 3.4);
          c.transmission = Math.max(0, c.transmission - (crashDelta - 3.0) * 2.8);
        }
      }
    }

    this.prevLinVel.copy(linVel);
    this.hasPrevVel = true;

    // 2. Per-Wheel Suspension Bottom-Out Impacts, Tyre Wear, Pressure & Punctures
    for (let i = 0; i < 4; i++) {
      const tyre = c.tyres[i];
      const surf = wheelSurfaces[i];
      const slip = wheelSlips[i];
      const wheelSpeed = Math.abs(wheelSpeedsMs[i]);
      const loadN = wheelNormalLoads[i];

      // Hard suspension bottom-out shock on a single corner
      if (
        wheelCompressions[i] > 0.88 &&
        wheelCompVels[i] > 2.3 &&
        this.wheelImpactCooldowns[i] <= 0
      ) {
        const shock = (wheelCompVels[i] - 2.3) * 4.6;
        c.suspension[i] = Math.max(0, c.suspension[i] - shock);
        if (surf === 'rock' || surf === 'gravel') {
          tyre.health = Math.max(0, tyre.health - shock * 1.45);
          if (shock > 11 || tyre.health < 22) {
            tyre.punctured = true;
          }
        }
        this.wheelImpactCooldowns[i] = 0.35;
      }

      // Real tyre tread wear (abrasion on rock/gravel, wheelspin heat, under-inflation on fast tarmac)
      if (wheelSpeed > 0.25 || slip > 0.2) {
        const surfaceAbrasion =
          surf === 'rock'
            ? 2.6
            : surf === 'gravel'
              ? 1.7
              : surf === 'asphalt'
                ? 0.9
                : surf === 'dry_soil'
                  ? 1.0
                  : 0.45;
        const lowPsiTarmacPenalty =
          surf === 'asphalt' && tyre.pressurePsi < 20 && wheelSpeed > 8 ? 2.4 : 1.0;
        const flatPenalty = tyre.punctured ? 5.5 : 1.0;
        const wearDelta =
          (wheelSpeed * 0.0022 + slip * 0.055) *
          surfaceAbrasion *
          lowPsiTarmacPenalty *
          flatPenalty *
          dt;
        tyre.wear = Math.min(100, tyre.wear + wearDelta);

        // Driving fast on sharp granite with bald tread (> 92% wear) can puncture the tyre
        if (
          !tyre.punctured &&
          tyre.wear > 92 &&
          (surf === 'rock' || surf === 'gravel') &&
          loadN > 4000 &&
          wheelSpeed > 4.5 &&
          Math.random() < 0.18 * dt
        ) {
          tyre.punctured = true;
          tyre.health = Math.min(tyre.health, 20);
        }
      }

      // Real tyre air pressure adjustment / puncture deflation
      if (tyre.punctured) {
        tyre.pressurePsi = Math.max(4, tyre.pressurePsi - 4.2 * dt);
      } else {
        const diff = targetPressurePsi - tyre.pressurePsi;
        if (Math.abs(diff) > 0.05) {
          tyre.pressurePsi += THREE.MathUtils.clamp(diff, -4.5 * dt, 4.5 * dt);
        }
      }
    }

    // 3. Brake pad thermal wear under heavy braking at speed
    if (activeBrake > 0.35 && speedMs > 4.0) {
      c.brakes = Math.max(0, c.brakes - activeBrake * speedMs * 0.009 * dt);
    }

    // 4. Sustained engine overheating progressively damages engine block/gasket
    if (overheatEngineDamagePerSec > 0) {
      c.engine = Math.max(0, c.engine - overheatEngineDamagePerSec * dt);
    }

    // 5. Physical Rollover Detection
    const uprightDot = chassisUp.y;
    const isTiltedOver = uprightDot < 0.22 && groundedWheelCount <= 1;

    if (isTiltedOver) {
      this.flipTimer += dt;
      if (this.flipTimer > 1.1) {
        this.isFlipped = true;
      }
      const speed = linVel.length();
      if (speed > 1.2) {
        c.body = Math.max(0, c.body - speed * dt * 2.2);
      }
    } else {
      this.flipTimer = Math.max(0, this.flipTimer - dt * 2.5);
      if (uprightDot > 0.55) {
        this.isFlipped = false;
      }
    }

    this.recomputeOverallDamagePct();

    return {
      damagePct: this.damagePct,
      isFlipped: this.isFlipped,
      impactIntensity,
    };
  }
}

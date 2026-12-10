import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type {
  CargoTypeId,
  DrivetrainMode,
  IndicatorMode,
  PersistedVehicleCondition,
  RepairComponentKey,
  SurfaceType,
  TransmissionMode,
  VehicleTelemetry,
  WheelTelemetry,
  WinchMountPoint,
  WiperMode,
} from '../types/game';
import type { DriverInputState } from '../input/inputManager';
import {
  TERRAIN_SIZE,
  WATER_LEVEL,
  buildHeightfieldData,
  getTerrainHeight,
  type WorldPropLayout,
} from '../world/terrain';
import { ATM_LOCATION } from '../world/roadNetwork';
import { TOLL_PLAZAS } from '../world/tollSystem';
import { evaluateWheelSurfaceInteraction } from './surfacePhysics';
import { MALABAR_4X4_CONFIG, type VehicleConfig } from './vehicleConfig';
import { DrivetrainController } from './drivetrainController';
import { SuspensionController } from './suspensionController';
import { DamageAndRolloverController } from './damageAndRollover';
import { MUD01_RECOVERY_POSTS, WinchController } from './winchController';
import { CargoPhysicsController } from './cargoSystem';
import {
  getKeralaContinuousTerrainHeight,
  sampleCopernicusDemMeters,
} from '../world/kerala/keralaGeoIndex';
import {
  FLOATING_ORIGIN_SHIFT_THRESHOLD_M,
  KERALA_CHUNK_SIZE_M,
  KERALA_ORIGIN_LAT,
  KERALA_ORIGIN_LON,
  isInsideMud01Core,
  keralaWorldXZToLatLon,
} from '../world/kerala/projection';

export interface WheelVisualState {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  localPosition: THREE.Vector3;
  steerAngle: number;
  spinAngle: number;
  compression: number;
  mudDepth: number;
  surface: SurfaceType;
  slipRatio: number;
  isGrounded: boolean;
  punctured: boolean;
  tyrePressurePsi: number;
  suspensionHealth: number;
  worldContact: THREE.Vector3;
}

export interface VehicleFrameState {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  linearVelocity: THREE.Vector3;
  speedMs: number;
  forwardSpeedMs: number;
  longitudinalAccelMs2: number;
  verticalAccelMs2: number;
  towVehiclePosition: THREE.Vector3;
  towVehicleQuaternion: THREE.Quaternion;
  wheels: [WheelVisualState, WheelVisualState, WheelVisualState, WheelVisualState];
  telemetry: VehicleTelemetry;
}

export interface StepPhysicsExtras {
  tyrePressureTargetPsi?: number;
  winchReelIn?: boolean;
  winchPayOut?: boolean;
}

let rapierInitPromise: Promise<void> | null = null;

function ensureRapierInitialized(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  return rapierInitPromise;
}

// Reusable scratch math objects (zero GC in simulation loop)
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _up = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _down = new THREE.Vector3();
const _wheelFwd = new THREE.Vector3();
const _wheelRight = new THREE.Vector3();
const _velAtWheel = new THREE.Vector3();
const _rVec = new THREE.Vector3();
const _angVel = new THREE.Vector3();
const _linVel = new THREE.Vector3();
const _forceVec = new THREE.Vector3();
const _applyPoint = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Modular Rapier3D Vehicle Simulation Orchestrator (Phase 12).
 * Composes SuspensionController, DrivetrainController, SurfacePhysics,
 * DamageAndRolloverController (9 individual components), and WinchController
 * (recovery anchors + towable 4x4 pickup) around a real Rapier rigidbody chassis.
 */
export class RapierVehicleSimulation {
  private world!: RAPIER.World;
  private chassisBody!: RAPIER.RigidBody;
  private config: VehicleConfig;

  public readonly drivetrain: DrivetrainController;
  public readonly suspension: SuspensionController;
  public readonly damageAndRollover: DamageAndRolloverController;
  public readonly winch: WinchController;
  public readonly cargo: CargoPhysicsController;

  private tollBarrierColliders = new Map<
    string,
    { collider: RAPIER.Collider; x: number; z: number; closedY: number; openY: number; isOpen: boolean }
  >();

  private currentSteer = 0;
  private prevForwardSpeed = 0;
  private prevLateralSpeed = 0;
  private prevVerticalSpeed = 0;
  private smoothedAccel = 0;
  private smoothedLatAccel = 0;
  private smoothedVertAccel = 0;
  private mudSplashLevel = 0;
  private blinkTimer = 0;
  private accumulator = 0;
  private disposed = false;
  private tyrePressureTargetPsi = 30;
  private lastEngineTorqueNm = 0;
  private lastEnginePowerKw = 0;
  private lastFuelLeakRateLps = 0;

  // Phase 16: Floating-origin Kerala continuous world state + dynamic Rapier3D chunk heightfield colliders
  private worldOriginX = 0;
  private worldOriginZ = 0;
  private elevationBaseOffsetM = 0;
  private mud01Colliders: RAPIER.Collider[] = [];
  private mud01CollidersEnabled = true;
  private streamedChunkColliders = new Map<string, RAPIER.Collider>();
  private lastStreamedChunkKey = '';

  public readonly frameState: VehicleFrameState;

  constructor(config: VehicleConfig = MALABAR_4X4_CONFIG) {
    this.config = config;
    this.drivetrain = new DrivetrainController(config);
    this.suspension = new SuspensionController(config);
    this.damageAndRollover = new DamageAndRolloverController();
    this.winch = new WinchController();
    this.cargo = new CargoPhysicsController();

    this.frameState = {
      position: new THREE.Vector3(0, 3, 18),
      quaternion: new THREE.Quaternion(),
      linearVelocity: new THREE.Vector3(),
      speedMs: 0,
      forwardSpeedMs: 0,
      longitudinalAccelMs2: 0,
      verticalAccelMs2: 0,
      towVehiclePosition: this.winch.towPosition.clone(),
      towVehicleQuaternion: this.winch.towQuaternion.clone(),
      wheels: this.suspension.wheels.map((ws, idx) => ({
        id: config.wheels[idx].id,
        localPosition: ws.localHubPos.clone(),
        steerAngle: 0,
        spinAngle: 0,
        compression: 0,
        mudDepth: 0,
        surface: 'asphalt' as SurfaceType,
        slipRatio: 0,
        isGrounded: false,
        punctured: false,
        tyrePressurePsi: 30,
        suspensionHealth: 100,
        worldContact: new THREE.Vector3(),
      })) as [WheelVisualState, WheelVisualState, WheelVisualState, WheelVisualState],
      telemetry: {
        speedKmh: 0,
        rpm: config.idleRpm,
        maxRpm: config.redlineRpm,
        engineTorqueNm: 0,
        enginePowerKw: 0,
        gear: 1,
        transmissionMode: 'auto',
        isShifting: false,
        shiftFromGear: 1,
        shiftTargetGear: 1,
        shiftProgress: 1,
        throttle: 0,
        reverse: 0,
        brake: 0,
        clutch: 0,
        steering: 0,
        steeringWheelRad: 0,
        handbrake: false,
        drivetrain: '4H',
        diffLock: false,
        headlightsOn: false,
        leftHeadlightWorking: true,
        rightHeadlightWorking: true,
        indicators: 'off',
        indicatorBlinkOn: false,
        wiperMode: 0,
        engineStatus: 'idle',
        fuelPct: 100,
        fuelLiters: config.fuelCapacityLiters,
        fuelCapacityLiters: config.fuelCapacityLiters,
        fuelLeakRateLps: 0,
        fuelBurnLph: 0,
        kmPerLiter: 11.2,
        lPer100Km: 8.9,
        estimatedRangeKm: Math.round(config.fuelCapacityLiters * 11.2),
        engineTempC: 76,
        coolantTempC: 72,
        oilTempC: 74,
        oilPressureBar: 2.1,
        isOverheating: false,
        damagePct: 0,
        components: this.damageAndRollover.cloneComponents(),
        warnings: {
          engine: false,
          overheat: false,
          brake: false,
          oil: false,
          fuelLeak: false,
          tyre: false,
          transmission: false,
        },
        winch: this.winch.getTelemetry(),
        cargo: this.cargo.getTelemetry(),
        tyrePressureTargetPsi: 30,
        isFlipped: false,
        dominantSurface: 'asphalt',
        mudSinkage: 0,
        waterDepthM: 0,
        mudSplashLevel: 0,
        pitchDeg: 0,
        rollDeg: 0,
        headingDeg: 0,
        position: [0, 3, 18],
        wheels: config.wheels.map((w) => ({
          id: w.id,
          isGrounded: false,
          compression: 0,
          surface: 'asphalt' as SurfaceType,
          mudDepth: 0,
          slipRatio: 0,
          gripFactor: 1,
          spinVelocity: 0,
          tyreHealth: 100,
          tyreWear: 0,
          tyrePressurePsi: 30,
          punctured: false,
          suspensionHealth: 100,
        })) as [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry],
      },
    };
  }

  async init(
    props: WorldPropLayout,
    initialSpawn?: { position: [number, number, number]; yaw: number } | null,
    savedCondition?: PersistedVehicleCondition | null
  ): Promise<void> {
    await ensureRapierInitialized();
    if (this.disposed) return;

    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // Hydrate persisted vehicle fuel, tyre pressure, and individual component condition if present
    if (savedCondition) {
      this.tyrePressureTargetPsi = THREE.MathUtils.clamp(
        savedCondition.tyrePressureTargetPsi,
        12,
        38
      );
      this.drivetrain.setFuelLiters(savedCondition.fuelLiters);
      this.damageAndRollover.hydrateComponents(savedCondition.components);
    }

    // 1. Heightfield terrain collider (exact 1:1 match with Three.js MUD-01 terrain)
    this.mud01Colliders = [];
    const { nrows, ncols, heights } = buildHeightfieldData();
    const terrainDesc = RAPIER.ColliderDesc.heightfield(nrows, ncols, heights, {
      x: TERRAIN_SIZE,
      y: 1.0,
      z: TERRAIN_SIZE,
    })
      .setFriction(0.75)
      .setRestitution(0.05);
    this.mud01Colliders.push(this.world.createCollider(terrainDesc));

    // 2. Drivable Concrete & Wooden Bridge Decks + Approach Ramps + Parapet Guard Rails
    for (const bridge of props.bridges) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bridge.yaw);
      const deckCol = RAPIER.ColliderDesc.cuboid(bridge.width * 0.5, 0.22, bridge.length * 0.5)
        .setTranslation(bridge.x, bridge.y - 0.22, bridge.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.85)
        .setRestitution(0.03);
      this.world.createCollider(deckCol);

      for (const dir of [-1, 1]) {
        const rampOffset = new THREE.Vector3(0, -0.44, dir * (bridge.length * 0.5 + 3.1)).applyQuaternion(q);
        const rampTilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(dir * 0.14, bridge.yaw, 0, 'YXZ'));
        const rampCol = RAPIER.ColliderDesc.cuboid(bridge.width * 0.48, 0.18, 3.4)
          .setTranslation(bridge.x + rampOffset.x, bridge.y + rampOffset.y, bridge.z + rampOffset.z)
          .setRotation({ x: rampTilt.x, y: rampTilt.y, z: rampTilt.z, w: rampTilt.w })
          .setFriction(0.85);
        this.world.createCollider(rampCol);
      }

      for (const side of [-1, 1]) {
        const railOffset = new THREE.Vector3(side * (bridge.width * 0.5 - 0.18), 0.48, 0).applyQuaternion(q);
        const railCol = RAPIER.ColliderDesc.cuboid(0.18, 0.48, bridge.length * 0.5)
          .setTranslation(bridge.x + railOffset.x, bridge.y + railOffset.y, bridge.z + railOffset.z)
          .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
          .setFriction(0.5);
        this.world.createCollider(railCol);
      }
    }

    // 3. Static Kerala village house colliders
    for (const house of props.houses) {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), house.yaw);
      const col = RAPIER.ColliderDesc.cuboid(house.width * 0.5, 2.6, house.depth * 0.5)
        .setTranslation(house.x, house.y + 2.4, house.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.6)
        .setRestitution(0.12);
      this.world.createCollider(col);
    }

    // 4. Tea Shop, Fuel Station Pump Island, Repair Garage Back Wall
    const addBoxCollider = (
      x: number,
      y: number,
      z: number,
      hx: number,
      hy: number,
      hz: number,
      yaw: number
    ) => {
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      const col = RAPIER.ColliderDesc.cuboid(hx, hy, hz)
        .setTranslation(x, y, z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setFriction(0.6)
        .setRestitution(0.1);
      this.world.createCollider(col);
    };

    addBoxCollider(props.teaShop.x, props.teaShop.y + 1.6, props.teaShop.z, 2.6, 1.6, 2.0, props.teaShop.yaw);
    addBoxCollider(
      props.fuelStation.x,
      props.fuelStation.y + 1.2,
      props.fuelStation.z,
      0.85,
      1.2,
      2.65,
      props.fuelStation.yaw
    );
    // Attendant office booth behind Bay 2 (leaves both drive-through fuel lanes wide open)
    const fq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), props.fuelStation.yaw);
    const officeOffset = new THREE.Vector3(-5.8, 1.5, -1.6).applyQuaternion(fq);
    addBoxCollider(
      props.fuelStation.x + officeOffset.x,
      props.fuelStation.y + officeOffset.y,
      props.fuelStation.z + officeOffset.z,
      1.7,
      1.5,
      2.1,
      props.fuelStation.yaw
    );
    const gq = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), props.repairGarage.yaw);
    const garageBackOffset = new THREE.Vector3(0, 2.0, -3.2).applyQuaternion(gq);
    addBoxCollider(
      props.repairGarage.x + garageBackOffset.x,
      props.repairGarage.y + garageBackOffset.y,
      props.repairGarage.z + garageBackOffset.z,
      4.2,
      2.0,
      0.4,
      props.repairGarage.yaw
    );

    // 5. Static granite boulder colliders
    for (const b of props.boulders) {
      const avgR = (b.radiusX + b.radiusY + b.radiusZ) / 3;
      const col = RAPIER.ColliderDesc.ball(avgR * 0.88)
        .setTranslation(b.x, b.y + b.radiusY * 0.35, b.z)
        .setFriction(0.85)
        .setRestitution(0.08);
      this.world.createCollider(col);
    }

    // 6. Static tree trunk & steel recovery post colliders
    for (const palm of props.palms) {
      if (Math.abs(palm.x) > 190 || Math.abs(palm.z) > 190) continue;
      const col = RAPIER.ColliderDesc.cylinder(3.2, 0.28 * palm.scale)
        .setTranslation(palm.x, palm.y + 3.2, palm.z)
        .setFriction(0.5);
      this.world.createCollider(col);
    }
    for (const tree of props.canopyTrees) {
      if (Math.abs(tree.x) > 190 || Math.abs(tree.z) > 190) continue;
      const col = RAPIER.ColliderDesc.cylinder(2.8, 0.36 * tree.scale)
        .setTranslation(tree.x, tree.y + 2.8, tree.z)
        .setFriction(0.5);
      this.world.createCollider(col);
    }
    for (const rt of props.rubberTrees) {
      const col = RAPIER.ColliderDesc.cylinder(3.0, 0.22 * rt.scale)
        .setTranslation(rt.x, rt.y + 3.0, rt.z)
        .setFriction(0.5);
      this.world.createCollider(col);
    }
    for (const post of MUD01_RECOVERY_POSTS) {
      const col = RAPIER.ColliderDesc.cylinder(0.7, 0.14)
        .setTranslation(post.x, post.y + 0.7, post.z)
        .setFriction(0.6);
      this.world.createCollider(col);
    }

    // 7. Winch Anchor Network + Dynamic Towable 4x4 Utility Pickup
    this.winch.initWorldAnchors(this.world, props);

    // 7b. Kerala Grameen ATM kiosk & NH-66 Toll Plaza booth islands + physical barrier colliders
    const atmY = getTerrainHeight(ATM_LOCATION.x, ATM_LOCATION.z);
    addBoxCollider(ATM_LOCATION.x, atmY + 1.5, ATM_LOCATION.z, 2.2, 1.5, 1.6, ATM_LOCATION.yaw);

    this.tollBarrierColliders.clear();
    for (const plaza of TOLL_PLAZAS) {
      const groundAtPlaza = getTerrainHeight(plaza.x, plaza.z);
      // Concrete booth divider islands between lanes so vehicles channel cleanly through lanes
      const islandOffsetsZ = [-6.2, -2.8, 0, 2.8, 6.2];
      for (const dz of islandOffsetsZ) {
        addBoxCollider(plaza.x, groundAtPlaza + 1.4, plaza.z + dz, 2.2, 1.4, 0.45, 0);
      }
      // Physical barrier arm collider spanning across the 4-lane highway (blocks closed toll plaza!)
      const closedY = groundAtPlaza + 1.05;
      const openY = groundAtPlaza + 5.6;
      const barrierColDesc = RAPIER.ColliderDesc.cuboid(0.22, 0.72, plaza.widthAlongZ * 0.48)
        .setTranslation(plaza.x, closedY, plaza.z)
        .setFriction(0.65)
        .setRestitution(0.08);
      const collider = this.world.createCollider(barrierColDesc);
      this.tollBarrierColliders.set(plaza.id, {
        collider,
        x: plaza.x,
        z: plaza.z,
        closedY,
        openY,
        isOpen: false,
      });
    }

    // Snapshot all MUD-01 static colliders created so far so they can be toggled cleanly when travelling far from MUD-01
    this.mud01Colliders = [];
    this.world.forEachCollider((col) => {
      this.mud01Colliders.push(col);
    });
    this.mud01CollidersEnabled = true;

    // 8. Dynamic 4x4 Jeep Chassis Rigidbody (4.0m x 1.8m x 1.9m, 1800kg)
    const spawnX = initialSpawn ? initialSpawn.position[0] : 0;
    const spawnZ = initialSpawn ? initialSpawn.position[2] : 18;
    const groundY = isInsideMud01Core(spawnX, spawnZ)
      ? getTerrainHeight(spawnX, spawnZ)
      : getKeralaContinuousTerrainHeight(spawnX, spawnZ, this.elevationBaseOffsetM);
    const spawnY = initialSpawn
      ? Math.max(groundY + 1.32, initialSpawn.position[1])
      : groundY + 1.32;
    const spawnYaw = initialSpawn ? initialSpawn.yaw : 0;

    const spawnQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spawnYaw);
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(spawnX, spawnY, spawnZ)
      .setRotation({ x: spawnQuat.x, y: spawnQuat.y, z: spawnQuat.z, w: spawnQuat.w })
      .setLinearDamping(0.07)
      .setAngularDamping(0.38)
      .setCanSleep(false);

    this.chassisBody = this.world.createRigidBody(rbDesc);

    const [hx, hy, hz] = this.config.chassisHalfExtents;
    const chassisCol = RAPIER.ColliderDesc.roundCuboid(hx * 0.92, hy * 0.85, hz * 0.94, 0.14)
      .setTranslation(0, 0.34, 0)
      .setDensity(0.01)
      .setFriction(0.38)
      .setRestitution(0.06);
    this.world.createCollider(chassisCol, this.chassisBody);

    const roofCol = RAPIER.ColliderDesc.roundCuboid(hx * 0.72, 0.28, hz * 0.5, 0.08)
      .setTranslation(0, 1.0, 0.1)
      .setDensity(0.005)
      .setFriction(0.48)
      .setRestitution(0.05);
    this.world.createCollider(roofCol, this.chassisBody);

    this.applyChassisMassProperties();
    this.updateDynamicKeralaChunkColliders(spawnX, spawnZ);

    this.syncFrameState(
      {
        throttle: 0,
        reverse: 0,
        brake: 0,
        clutch: 0,
        steer: 0,
        handbrake: false,
        shiftUp: false,
        shiftDown: false,
        directGear: null,
      },
      '4H',
      false,
      false,
      'off',
      0
    );
  }

  public getWorldOrigin(): { x: number; z: number; elevationBaseOffsetM: number } {
    return {
      x: this.worldOriginX,
      z: this.worldOriginZ,
      elevationBaseOffsetM: this.elevationBaseOffsetM,
    };
  }

  public getContinuousWorldXZ(): { x: number; z: number } {
    const t = this.chassisBody?.translation();
    return {
      x: (t ? t.x : 0) + this.worldOriginX,
      z: (t ? t.z : 18) + this.worldOriginZ,
    };
  }

  public getLoadedChunkColliderCount(): number {
    return this.streamedChunkColliders.size;
  }

  private setMud01CollidersEnabled(enabled: boolean): void {
    if (this.mud01CollidersEnabled === enabled) return;
    this.mud01CollidersEnabled = enabled;
    for (let i = 0; i < this.mud01Colliders.length; i++) {
      try {
        this.mud01Colliders[i].setEnabled(enabled);
      } catch {
        // Ignore already-freed colliders on teardown
      }
    }
  }

  /**
   * Streams 3x3 Rapier3D heightfield colliders (256m chunks, 24x24 cells) around the active vehicle
   * for any chunk extending outside the preserved MUD-01 Village Valley core.
   * Never unloads the active chunk the vehicle occupies.
   */
  private updateDynamicKeralaChunkColliders(localX: number, localZ: number): void {
    if (!this.world) return;
    const globalX = localX + this.worldOriginX;
    const globalZ = localZ + this.worldOriginZ;

    // Enable legacy MUD-01 static colliders whenever we are at origin [0,0] and within 560m of MUD-01
    const nearMud01 =
      this.worldOriginX === 0 &&
      this.worldOriginZ === 0 &&
      Math.abs(globalX) < 560 &&
      Math.abs(globalZ) < 560;
    this.setMud01CollidersEnabled(nearMud01);

    const cx = Math.floor(globalX / KERALA_CHUNK_SIZE_M);
    const cz = Math.floor(globalZ / KERALA_CHUNK_SIZE_M);
    const centerKey = `${cx},${cz}:${this.worldOriginX}:${this.worldOriginZ}`;
    if (centerKey === this.lastStreamedChunkKey) return;
    this.lastStreamedChunkKey = centerKey;

    const needed = new Set<string>();
    const SEG = 20; // 20x20 cells per 256m chunk -> ~12.8m collision spacing (fast <0.6ms build!)

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = cx + dx;
        const tz = cz + dz;
        const chunkCenterWorldX = (tx + 0.5) * KERALA_CHUNK_SIZE_M;
        const chunkCenterWorldZ = (tz + 0.5) * KERALA_CHUNK_SIZE_M;

        // Skip chunks strictly inside the MUD-01 heightfield when MUD-01 colliders are active
        if (
          nearMud01 &&
          Math.abs(chunkCenterWorldX) < 200 &&
          Math.abs(chunkCenterWorldZ) < 200
        ) {
          continue;
        }

        const key = `${tx},${tz}`;
        needed.add(key);

        if (!this.streamedChunkColliders.has(key)) {
          // Rapier heightfield expects column-major heights[(col * (nrows + 1)) + row]
          const heights = new Float32Array((SEG + 1) * (SEG + 1));
          const minWx = tx * KERALA_CHUNK_SIZE_M;
          const minWz = tz * KERALA_CHUNK_SIZE_M;

          for (let col = 0; col <= SEG; col++) {
            const wx = minWx + (col / SEG) * KERALA_CHUNK_SIZE_M;
            for (let row = 0; row <= SEG; row++) {
              const wz = minWz + (row / SEG) * KERALA_CHUNK_SIZE_M;
              heights[col * (SEG + 1) + row] = getKeralaContinuousTerrainHeight(
                wx,
                wz,
                this.elevationBaseOffsetM
              );
            }
          }

          const localCenterX = chunkCenterWorldX - this.worldOriginX;
          const localCenterZ = chunkCenterWorldZ - this.worldOriginZ;

          const colDesc = RAPIER.ColliderDesc.heightfield(SEG, SEG, heights, {
            x: KERALA_CHUNK_SIZE_M,
            y: 1.0,
            z: KERALA_CHUNK_SIZE_M,
          })
            .setTranslation(localCenterX, 0, localCenterZ)
            .setFriction(0.78)
            .setRestitution(0.04);

          const collider = this.world.createCollider(colDesc);
          this.streamedChunkColliders.set(key, collider);
        }
      }
    }

    // Safely unload chunks farther than 1 ring away
    for (const [key, collider] of this.streamedChunkColliders.entries()) {
      if (!needed.has(key)) {
        try {
          this.world.removeCollider(collider, false);
        } catch {
          // Ignore already removed
        }
        this.streamedChunkColliders.delete(key);
      }
    }
  }

  private clearAllStreamedChunkColliders(): void {
    if (!this.world) return;
    for (const collider of this.streamedChunkColliders.values()) {
      try {
        this.world.removeCollider(collider, false);
      } catch {
        // Ignore
      }
    }
    this.streamedChunkColliders.clear();
    this.lastStreamedChunkKey = '';
  }

  /**
   * Seamlessly relocates the vehicle to ANY continuous Kerala world coordinate (all 14 districts)
   * using chunk-aligned floating origin so Rapier3D stays at full float precision everywhere.
   */
  public deployToKeralaWorldXZ(worldX: number, worldZ: number, yaw = 0): void {
    if (!this.chassisBody || !this.world) return;
    this.winch.detach();

    const returnToMud01 = isInsideMud01Core(worldX, worldZ);
    this.clearAllStreamedChunkColliders();

    if (returnToMud01) {
      this.worldOriginX = 0;
      this.worldOriginZ = 0;
      this.elevationBaseOffsetM = 0;
      this.setMud01CollidersEnabled(true);
    } else {
      // Snap floating origin to nearest chunk center for clean streaming precision
      this.worldOriginX = Math.round(worldX / KERALA_CHUNK_SIZE_M) * KERALA_CHUNK_SIZE_M;
      this.worldOriginZ = Math.round(worldZ / KERALA_CHUNK_SIZE_M) * KERALA_CHUNK_SIZE_M;
      // Keep local Y near 0..25m by computing local macro elevation offset at this district
      const { lat, lon } = keralaWorldXZToLatLon(worldX, worldZ);
      const originDem = sampleCopernicusDemMeters(KERALA_ORIGIN_LAT, KERALA_ORIGIN_LON);
      const targetDem = sampleCopernicusDemMeters(lat, lon);
      this.elevationBaseOffsetM = (targetDem - originDem) * 0.22;
      this.setMud01CollidersEnabled(false);
    }

    const localX = worldX - this.worldOriginX;
    const localZ = worldZ - this.worldOriginZ;

    // Build chunk colliders BEFORE placing vehicle so tires land immediately on solid Rapier ground!
    this.updateDynamicKeralaChunkColliders(localX, localZ);

    const groundY = returnToMud01
      ? Math.max(getTerrainHeight(localX, localZ), WATER_LEVEL + 0.1)
      : getKeralaContinuousTerrainHeight(worldX, worldZ, this.elevationBaseOffsetM);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

    this.chassisBody.setTranslation({ x: localX, y: groundY + 1.45, z: localZ }, true);
    this.chassisBody.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.suspension.reset();
    this.damageAndRollover.reset(false);
    this.prevForwardSpeed = 0;
    this.prevVerticalSpeed = 0;
  }

  /**
   * Performs seamless floating-origin recentering during long continuous cross-district drives
   * whenever local coordinates exceed FLOATING_ORIGIN_SHIFT_THRESHOLD_M (1200m).
   */
  private maybeShiftFloatingOrigin(): void {
    if (!this.chassisBody || !this.world) return;
    const t = this.chassisBody.translation();
    if (
      Math.abs(t.x) < FLOATING_ORIGIN_SHIFT_THRESHOLD_M &&
      Math.abs(t.z) < FLOATING_ORIGIN_SHIFT_THRESHOLD_M
    ) {
      return;
    }

    const globalX = t.x + this.worldOriginX;
    const globalZ = t.z + this.worldOriginZ;
    const backNearMud01 = Math.abs(globalX) < 600 && Math.abs(globalZ) < 600;

    const nextOriginX = backNearMud01
      ? 0
      : Math.round(globalX / KERALA_CHUNK_SIZE_M) * KERALA_CHUNK_SIZE_M;
    const nextOriginZ = backNearMud01
      ? 0
      : Math.round(globalZ / KERALA_CHUNK_SIZE_M) * KERALA_CHUNK_SIZE_M;

    const deltaX = nextOriginX - this.worldOriginX;
    const deltaZ = nextOriginZ - this.worldOriginZ;
    if (deltaX === 0 && deltaZ === 0) return;

    this.worldOriginX = nextOriginX;
    this.worldOriginZ = nextOriginZ;

    // Shift existing streamed chunk colliders cleanly in place
    for (const col of this.streamedChunkColliders.values()) {
      const ct = col.translation();
      col.setTranslation({ x: ct.x - deltaX, y: ct.y, z: ct.z - deltaZ });
    }
    this.lastStreamedChunkKey = '';

    // Shift chassis locally preserving velocity & orientation identically
    this.chassisBody.setTranslation({ x: t.x - deltaX, y: t.y, z: t.z - deltaZ }, true);
    this.updateDynamicKeralaChunkColliders(t.x - deltaX, t.z - deltaZ);
  }

  /**
   * Utility for placing vehicle cleanly at a given world spot (used by tests & safe recovery).
   */
  public teleportTo(x: number, z: number, yaw = 0, extraHeight = 1.28): void {
    if (!this.chassisBody) return;
    if (!isInsideMud01Core(x, z) || this.worldOriginX !== 0 || this.worldOriginZ !== 0) {
      this.deployToKeralaWorldXZ(x, z, yaw);
      return;
    }
    this.winch.detach();
    const clampedX = THREE.MathUtils.clamp(x, -182, 182);
    const clampedZ = THREE.MathUtils.clamp(z, -182, 182);
    const y = Math.max(getTerrainHeight(clampedX, clampedZ), WATER_LEVEL + 0.1) + extraHeight;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.chassisBody.setTranslation({ x: clampedX, y, z: clampedZ }, true);
    this.chassisBody.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.suspension.reset();
    this.damageAndRollover.reset(false);
    this.prevForwardSpeed = 0;
    this.prevVerticalSpeed = 0;
  }

  private applyChassisMassProperties(): void {
    if (!this.chassisBody) return;
    const bonus = this.cargo.getMassPropertiesBonus();
    // Cap extra effective rigidbody mass to avoid bottoming out starter suspension springs while still feeling heavy!
    const effectiveExtraMass = Math.min(bonus.extraMassKg * 0.58, this.config.massKg * 0.72);
    const m = this.config.massKg + effectiveExtraMass;
    const ix = (m / 12) * (Math.pow(this.config.heightM, 2) + Math.pow(this.config.lengthM, 2)) * 0.84;
    const iy = (m / 12) * (Math.pow(this.config.widthM, 2) + Math.pow(this.config.lengthM, 2)) * 0.9;
    const iz = (m / 12) * (Math.pow(this.config.widthM, 2) + Math.pow(this.config.heightM, 2)) * 0.94;

    this.chassisBody.setAdditionalMassProperties(
      m,
      {
        x: this.config.centerOfMassOffset[0],
        y: this.config.centerOfMassOffset[1] + bonus.comOffsetY * 0.45,
        z: this.config.centerOfMassOffset[2] + bonus.comOffsetZ * 0.3,
      },
      { x: ix, y: iy, z: iz },
      { x: 0, y: 0, z: 0, w: 1 },
      true
    );
  }

  public setCargoLoad(
    loaded: boolean,
    cargoType: CargoTypeId | null,
    cargoWeightKg: number,
    trailerAttached: boolean,
    initialConditionPct = 100
  ): void {
    this.cargo.configureLoad(loaded, cargoType, cargoWeightKg, trailerAttached, initialConditionPct);
    this.applyChassisMassProperties();
  }

  public setTollBarrierOpen(plazaId: string, isOpen: boolean): void {
    const entry = this.tollBarrierColliders.get(plazaId);
    if (!entry || entry.isOpen === isOpen) return;
    entry.isOpen = isOpen;
    entry.collider.setTranslation({
      x: entry.x,
      y: isOpen ? entry.openY : entry.closedY,
      z: entry.z,
    });
  }

  public setLinearVelocity(vx: number, vy: number, vz: number): void {
    if (!this.chassisBody) return;
    this.chassisBody.setLinvel({ x: vx, y: vy, z: vz }, true);
  }

  castCameraRay(origin: THREE.Vector3, dir: THREE.Vector3, maxDistance: number): number | null {
    if (!this.world || !this.chassisBody) return null;
    const ray = new RAPIER.Ray(
      { x: origin.x, y: origin.y, z: origin.z },
      { x: dir.x, y: dir.y, z: dir.z }
    );
    const hit = this.world.castRay(
      ray,
      maxDistance,
      true,
      undefined,
      undefined,
      undefined,
      this.chassisBody
    );
    return hit ? hit.timeOfImpact : null;
  }

  recover(resetToVillageSquare = false): void {
    if (!this.chassisBody) return;
    if (resetToVillageSquare) {
      this.deployToKeralaWorldXZ(0, 18, 0);
      return;
    }
    this.winch.detach();
    const cur = this.chassisBody.translation();
    const rot = this.chassisBody.rotation();
    _quat.set(rot.x, rot.y, rot.z, rot.w);
    _euler.setFromQuaternion(_quat, 'YXZ');

    const globalX = cur.x + this.worldOriginX;
    const globalZ = cur.z + this.worldOriginZ;

    if (!isInsideMud01Core(globalX, globalZ) || this.worldOriginX !== 0 || this.worldOriginZ !== 0) {
      const groundH = getKeralaContinuousTerrainHeight(
        globalX,
        globalZ,
        this.elevationBaseOffsetM
      );
      const upright = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), _euler.y);
      this.chassisBody.setTranslation({ x: cur.x, y: groundH + 1.5, z: cur.z }, true);
      this.chassisBody.setRotation({ x: upright.x, y: upright.y, z: upright.z, w: upright.w }, true);
      this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      this.suspension.reset();
      this.drivetrain.reset(false);
      this.damageAndRollover.reset(false, this.tyrePressureTargetPsi);
      this.prevForwardSpeed = 0;
      this.prevVerticalSpeed = 0;
      return;
    }

    let targetX = THREE.MathUtils.clamp(cur.x, -182, 182);
    let targetZ = THREE.MathUtils.clamp(cur.z, -182, 182);
    const yaw = _euler.y;

    const groundAtCur = getTerrainHeight(targetX, targetZ);
    const deepSubmerged = groundAtCur < WATER_LEVEL - 0.35;
    if (deepSubmerged) {
      let bestPost = MUD01_RECOVERY_POSTS[0];
      let bestD = Infinity;
      for (const p of MUD01_RECOVERY_POSTS) {
        const d = Math.hypot(p.x - cur.x, p.z - cur.z);
        if (d < bestD && p.y > WATER_LEVEL + 0.5) {
          bestD = d;
          bestPost = p;
        }
      }
      targetX = bestPost.x + 2.5;
      targetZ = bestPost.z + 2.5;
    }

    const targetY = Math.max(getTerrainHeight(targetX, targetZ), WATER_LEVEL + 1.25) + 1.45;
    const upright = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.chassisBody.setTranslation({ x: targetX, y: targetY, z: targetZ }, true);
    this.chassisBody.setRotation({ x: upright.x, y: upright.y, z: upright.z, w: upright.w }, true);
    this.chassisBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.chassisBody.setAngvel({ x: 0, y: 0, z: 0 }, true);

    this.suspension.reset();
    this.drivetrain.reset(false);
    this.damageAndRollover.reset(false, this.tyrePressureTargetPsi);
    this.prevForwardSpeed = 0;
    this.prevVerticalSpeed = 0;
    this.smoothedAccel = 0;
    this.smoothedVertAccel = 0;
  }

  public executeWinchCommand(type: 'toggle_attach' | 'detach' | 'cycle_anchor' | 'toggle_mount', mount?: WinchMountPoint): boolean {
    if (!this.chassisBody) return false;
    const t = this.chassisBody.translation();
    const r = this.chassisBody.rotation();
    _pos.set(t.x, t.y, t.z);
    _quat.set(r.x, r.y, r.z, r.w);

    if (mount) {
      this.winch.setMount(mount);
    }
    switch (type) {
      case 'toggle_attach':
        return this.winch.toggleAttach(_pos, _quat);
      case 'detach':
        this.winch.detach();
        return false;
      case 'cycle_anchor':
        return this.winch.cycleAnchor(_pos, _quat);
      case 'toggle_mount':
        this.winch.setMount(this.winch.mount === 'front' ? 'rear' : 'front');
        return false;
    }
  }

  public refuelLiters(liters: number): number {
    return this.drivetrain.addFuelLiters(liters);
  }

  public repairComponent(key: RepairComponentKey): void {
    this.damageAndRollover.repairComponent(key, this.tyrePressureTargetPsi);
    if (key === 'engine' || key === 'radiator' || key === 'all') {
      this.drivetrain.coolDownEngine();
    }
    if (key === 'body' || key === 'all') {
      this.mudSplashLevel = 0;
    }
  }

  public washVehicle(): void {
    this.mudSplashLevel = 0;
  }

  public fullServiceWithFuel(refuelToFull = true): void {
    this.damageAndRollover.repairFull(this.tyrePressureTargetPsi);
    this.drivetrain.coolDownEngine();
    if (refuelToFull) {
      this.drivetrain.refuelFull();
    } else if (this.drivetrain.fuelLiters < this.config.fuelCapacityLiters * 0.35) {
      this.drivetrain.setFuelLiters(this.config.fuelCapacityLiters * 0.4);
    }
    this.mudSplashLevel = 0;
    if (this.damageAndRollover.isFlipped) {
      this.recover(false);
    } else if (this.chassisBody) {
      this.chassisBody.wakeUp();
    }
  }

  refuelAndRepair(): void {
    this.fullServiceWithFuel(true);
  }

  refuelOnly(): void {
    this.drivetrain.refuelFull();
    this.chassisBody?.wakeUp();
  }

  repairOnly(): void {
    this.damageAndRollover.repairFull(this.tyrePressureTargetPsi);
    this.drivetrain.coolDownEngine();
    this.mudSplashLevel = 0;
    this.chassisBody?.wakeUp();
  }

  step(
    deltaSec: number,
    input: DriverInputState,
    drivetrainMode: DrivetrainMode,
    diffLock: boolean,
    headlightsOn: boolean,
    rainWetness: number,
    ignitionOn = true,
    indicators: IndicatorMode = 'off',
    wiperMode: WiperMode = 0,
    transmissionMode: TransmissionMode = 'auto',
    extras: StepPhysicsExtras = {}
  ): VehicleFrameState {
    if (!this.world || !this.chassisBody) return this.frameState;

    if (typeof extras.tyrePressureTargetPsi === 'number') {
      this.tyrePressureTargetPsi = THREE.MathUtils.clamp(extras.tyrePressureTargetPsi, 12, 38);
    }

    const clampedDt = Math.min(deltaSec, 0.08);
    this.blinkTimer += clampedDt;
    this.accumulator += clampedDt;
    const fixedDt = 1 / 60;

    let stepInput = input;
    let substeps = 0;
    while (this.accumulator >= fixedDt && substeps < 4) {
      this.stepFixed(
        fixedDt,
        stepInput,
        drivetrainMode,
        diffLock,
        rainWetness,
        ignitionOn,
        wiperMode,
        transmissionMode,
        Boolean(extras.winchReelIn),
        Boolean(extras.winchPayOut)
      );
      if (substeps === 0 && (stepInput.shiftUp || stepInput.shiftDown || stepInput.directGear !== null)) {
        stepInput = { ...stepInput, shiftUp: false, shiftDown: false, directGear: null };
      }
      this.accumulator -= fixedDt;
      substeps++;
    }

    this.syncFrameState(input, drivetrainMode, diffLock, headlightsOn, indicators, wiperMode);
    return this.frameState;
  }

  private stepFixed(
    dt: number,
    input: DriverInputState,
    drivetrainMode: DrivetrainMode,
    diffLock: boolean,
    rainWetness: number,
    ignitionOn: boolean,
    wiperMode: WiperMode,
    transmissionMode: TransmissionMode,
    winchReelIn: boolean,
    winchPayOut: boolean
  ): void {
    const body = this.chassisBody;
    body.resetForces(true);
    body.resetTorques(true);

    const t = body.translation();
    const r = body.rotation();
    const lv = body.linvel();
    const av = body.angvel();

    _pos.set(t.x, t.y, t.z);
    _quat.set(r.x, r.y, r.z, r.w);
    _linVel.set(lv.x, lv.y, lv.z);
    _angVel.set(av.x, av.y, av.z);

    _up.set(0, 1, 0).applyQuaternion(_quat);
    _down.copy(_up).negate();
    _forward.set(0, 0, -1).applyQuaternion(_quat);
    _right.set(1, 0, 0).applyQuaternion(_quat);

    const forwardSpeed = _linVel.dot(_forward);
    const lateralSpeed = _linVel.dot(_right);
    const absSpeed = Math.abs(forwardSpeed);

    const rawAccel = (forwardSpeed - this.prevForwardSpeed) / dt;
    this.smoothedAccel = THREE.MathUtils.lerp(
      this.smoothedAccel,
      THREE.MathUtils.clamp(rawAccel, -14, 14),
      Math.min(1, dt * 8)
    );
    this.prevForwardSpeed = forwardSpeed;

    const rawLatAccel = (lateralSpeed - this.prevLateralSpeed) / dt;
    this.smoothedLatAccel = THREE.MathUtils.lerp(
      this.smoothedLatAccel,
      THREE.MathUtils.clamp(rawLatAccel, -14, 14),
      Math.min(1, dt * 8)
    );
    this.prevLateralSpeed = lateralSpeed;

    const rawVertAccel = (_linVel.y - this.prevVerticalSpeed) / dt;
    this.smoothedVertAccel = THREE.MathUtils.lerp(
      this.smoothedVertAccel,
      THREE.MathUtils.clamp(rawVertAccel, -12, 12),
      Math.min(1, dt * 10)
    );
    this.prevVerticalSpeed = _linVel.y;

    const comps = this.damageAndRollover.components;

    // 1. Speed-sensitive steering with caster self-centering + real pull from blown front tyre or bent suspension!
    const speedSteerScale = THREE.MathUtils.clamp(1 - absSpeed / 36, 0.34, 1.0);
    const frontSuspImbalance = (comps.suspension[1] - comps.suspension[0]) * 0.00075;
    const flatFrontPull =
      (comps.tyres[0].punctured ? 0.14 : 0) - (comps.tyres[1].punctured ? 0.14 : 0);
    const pullBias = Math.min(1, absSpeed / 3.5) * (frontSuspImbalance + flatFrontPull);

    const targetSteer = THREE.MathUtils.clamp(
      -input.steer * this.config.maxSteerAngleRad * speedSteerScale + pullBias,
      -this.config.maxSteerAngleRad,
      this.config.maxSteerAngleRad
    );
    const isReleasing = Math.abs(input.steer) < 0.04;
    const casterRate = isReleasing
      ? this.config.steerSpeedRad * (0.62 + Math.min(0.85, absSpeed * 0.1))
      : this.config.steerSpeedRad;
    const maxStep = casterRate * dt;
    this.currentSteer += THREE.MathUtils.clamp(targetSteer - this.currentSteer, -maxStep, maxStep);
    this.currentSteer = THREE.MathUtils.clamp(
      this.currentSteer,
      -this.config.maxSteerAngleRad,
      this.config.maxSteerAngleRad
    );

    // 2. Suspension raycasts, spring forces, damping, damage degradation & anti-roll bars
    this.suspension.updateContactsAndApplySpringForces({
      world: this.world,
      chassisBody: body,
      chassisPos: _pos,
      chassisQuat: _quat,
      chassisUp: _up,
      chassisDown: _down,
      rainWetness,
      suspensionHealth: comps.suspension,
      tyres: comps.tyres,
      dt,
      worldOriginX: this.worldOriginX,
      worldOriginZ: this.worldOriginZ,
      elevationBaseOffsetM: this.elevationBaseOffsetM,
    });

    let groundedCount = 0;
    let maxWaterDepth = 0;
    let avgMudLoad = 0;
    for (let i = 0; i < 4; i++) {
      const ws = this.suspension.wheels[i];
      if (ws.isGrounded) {
        groundedCount++;
        const wDepth = Math.max(0, WATER_LEVEL - ws.worldContact.y);
        if (wDepth > maxWaterDepth) maxWaterDepth = wDepth;
      }
      avgMudLoad += Math.min(1, ws.mudDepth / 0.24) * 0.25;
    }

    // 3. Connected Engine, Thermal, Fuel & Gearbox Controller
    const dtOut = this.drivetrain.step({
      dt,
      input,
      forwardSpeedMs: forwardSpeed,
      drivetrain: drivetrainMode,
      transmissionMode,
      ignitionOn,
      isFlipped: this.damageAndRollover.isFlipped,
      engineHealth: comps.engine,
      transmissionHealth: comps.transmission,
      radiatorHealth: comps.radiator,
      fuelTankHealth: comps.fuelTank,
      waterDepthM: maxWaterDepth,
      mudLoadFactor: avgMudLoad,
    });
    this.lastEngineTorqueNm = dtOut.engineTorqueNm;
    this.lastEnginePowerKw = dtOut.enginePowerKw;
    this.lastFuelLeakRateLps = dtOut.fuelLeakRateLps;

    // 4. Component Damage, Directional Impacts, Tyre Wear/Punctures & Rollover
    const wheelCompressions: [number, number, number, number] = [
      this.suspension.wheels[0].compression / this.config.suspensionMaxTravel,
      this.suspension.wheels[1].compression / this.config.suspensionMaxTravel,
      this.suspension.wheels[2].compression / this.config.suspensionMaxTravel,
      this.suspension.wheels[3].compression / this.config.suspensionMaxTravel,
    ];
    const wheelCompVels: [number, number, number, number] = [
      this.suspension.wheels[0].compressionVelocity,
      this.suspension.wheels[1].compressionVelocity,
      this.suspension.wheels[2].compressionVelocity,
      this.suspension.wheels[3].compressionVelocity,
    ];
    const wheelNormalLoads: [number, number, number, number] = [
      this.suspension.wheels[0].normalLoadN,
      this.suspension.wheels[1].normalLoadN,
      this.suspension.wheels[2].normalLoadN,
      this.suspension.wheels[3].normalLoadN,
    ];
    const wheelSurfaces: [SurfaceType, SurfaceType, SurfaceType, SurfaceType] = [
      this.suspension.wheels[0].surface,
      this.suspension.wheels[1].surface,
      this.suspension.wheels[2].surface,
      this.suspension.wheels[3].surface,
    ];
    const wheelSlips: [number, number, number, number] = [
      this.suspension.wheels[0].slipRatio,
      this.suspension.wheels[1].slipRatio,
      this.suspension.wheels[2].slipRatio,
      this.suspension.wheels[3].slipRatio,
    ];
    const wheelSpeedsMs: [number, number, number, number] = [
      this.suspension.wheels[0].spinVelocity * this.suspension.wheels[0].effectiveRadius,
      this.suspension.wheels[1].spinVelocity * this.suspension.wheels[1].effectiveRadius,
      this.suspension.wheels[2].spinVelocity * this.suspension.wheels[2].effectiveRadius,
      this.suspension.wheels[3].spinVelocity * this.suspension.wheels[3].effectiveRadius,
    ];

    this.damageAndRollover.step({
      dt,
      linVel: _linVel,
      angVel: _angVel,
      chassisQuat: _quat,
      chassisUp: _up,
      groundedWheelCount: groundedCount,
      wheelCompressions,
      wheelCompVels,
      wheelNormalLoads,
      wheelSurfaces,
      wheelSlips,
      wheelSpeedsMs,
      activeBrake: dtOut.activeBrake,
      speedMs: absSpeed,
      overheatEngineDamagePerSec: dtOut.overheatEngineDamagePerSec,
      targetPressurePsi: this.tyrePressureTargetPsi,
    });

    // 5. Per-wheel tyre friction, braking (with brake health degradation), engine braking, diff lock, mud & water
    const is4WD = drivetrainMode === '4H' || drivetrainMode === '4L';
    const lowRange = drivetrainMode === '4L';
    const brakeHealthMult = 0.28 + 0.72 * (comps.brakes / 100);
    let mudSplatterInput = 0;

    for (let i = 0; i < 4; i++) {
      const spec = this.config.wheels[i];
      const ws = this.suspension.wheels[i];
      const tyre = comps.tyres[i];
      const effR = ws.effectiveRadius;

      if (spec.isSteerable) {
        const innerBoost =
          (spec.anchor[0] < 0 && this.currentSteer > 0) ||
          (spec.anchor[0] > 0 && this.currentSteer < 0)
            ? 1.12
            : 0.92;
        ws.steerAngle = this.currentSteer * innerBoost;
      } else {
        ws.steerAngle = 0;
      }

      if (!ws.isGrounded) {
        ws.spinVelocity = THREE.MathUtils.lerp(ws.spinVelocity, forwardSpeed / effR, dt * 2);
        ws.spinAngle += ws.spinVelocity * dt;
        ws.slipRatio = 0;
        continue;
      }

      _rVec.copy(ws.worldContact).sub(_pos);
      _velAtWheel.crossVectors(_angVel, _rVec).add(_linVel);

      _wheelFwd.copy(_forward).applyAxisAngle(_up, ws.steerAngle).normalize();
      _wheelRight.copy(_right).applyAxisAngle(_up, ws.steerAngle).normalize();

      const vLong = _velAtWheel.dot(_wheelFwd);
      const vLat = _velAtWheel.dot(_wheelRight);

      // Authentic 2WD vs 4WD torque split + Open Differential vs Locked Differential torque transfer
      const torqueShare = is4WD ? (spec.isFront ? 0.23 : 0.27) : spec.isFront ? 0 : 0.5;
      const pairIdx = i % 2 === 0 ? i + 1 : i - 1;
      const pairWs = this.suspension.wheels[pairIdx];

      let diffFactor = 1.0;
      if (!diffLock) {
        // Open differential: if opposite wheel is airborne or spinning in low-grip mud, torque bleeds away!
        if (!pairWs.isGrounded) {
          diffFactor = 0.22;
        } else if (
          pairWs.surface === 'deep_mud' ||
          pairWs.surface === 'mud' ||
          pairWs.surface === 'deep_water'
        ) {
          diffFactor = is4WD ? 0.68 : 0.48;
        } else if (pairWs.mudDepth > ws.mudDepth + 0.06) {
          diffFactor = 0.65;
        }
      } else {
        // Locked differential: forces full axle traction onto whichever wheel has grip (1.18x lock authority)
        diffFactor = !pairWs.isGrounded ? 1.45 : 1.08;
      }

      const wheelDriveForceRaw = (dtOut.totalWheelTorqueNm * torqueShare * diffFactor) / effR;

      const isRearLockedByHandbrake = input.handbrake && !spec.isFront;
      const isMuddy =
        ws.surface === 'mud' || ws.surface === 'deep_mud' || ws.surface === 'wet_soil';
      const targetWheelOmega =
        Math.abs(wheelDriveForceRaw) > 180
          ? vLong / effR + (wheelDriveForceRaw / 3800) * (isMuddy ? 2.5 : 0.85)
          : vLong / effR;

      ws.spinVelocity = isRearLockedByHandbrake
        ? 0
        : THREE.MathUtils.lerp(ws.spinVelocity, targetWheelOmega, Math.min(1, dt * 14));
      ws.spinAngle += ws.spinVelocity * dt;

      const wheelSurfaceSpeed = ws.spinVelocity * effR;
      const denom = Math.max(1.2, Math.abs(vLong), Math.abs(wheelSurfaceSpeed));
      const slipRatio = THREE.MathUtils.clamp((wheelSurfaceSpeed - vLong) / denom, -1.6, 1.6);
      ws.slipRatio = Math.abs(slipRatio);

      if (spec.isFront && isMuddy && (absSpeed > 1.8 || ws.slipRatio > 0.35)) {
        mudSplatterInput +=
          (absSpeed * 0.015 + ws.slipRatio * 0.04) * (ws.surface === 'deep_mud' ? 1.5 : 0.8);
      }

      const sample = this.suspension.lastSamples[i]!;
      const localWaterDepth = Math.max(
        sample.waterDepthM,
        Math.max(0, WATER_LEVEL - ws.worldContact.y)
      );
      const surfForces = evaluateWheelSurfaceInteraction({
        surface: sample.surface,
        worldX: ws.worldContact.x,
        worldZ: ws.worldContact.z,
        maxMudDepth: sample.mudDepthMax,
        currentSinkDepth: ws.mudDepth,
        normalLoadN: ws.normalLoadN,
        groundSpeedMs: vLong,
        slipRatio,
        rainWetness,
        isWaterSubmerged: sample.isWater || localWaterDepth > 0.04,
        waterDepthM: localWaterDepth,
        diffLockActive: diffLock,
        lowRangeActive: lowRange,
        tyrePressurePsi: tyre.pressurePsi,
        tyreWear: tyre.wear,
        tyreHealth: tyre.health,
        tyrePunctured: tyre.punctured,
        dt,
      });

      ws.mudDepth = surfForces.mudSinkDepth;
      ws.gripFactor = surfForces.effectiveLongitudinalGrip;
      ws.contactRoughnessOffset = surfForces.contactRoughnessOffset;

      let fLong = wheelDriveForceRaw;

      // Service brake force (directly scaled by Brakes component health!)
      if (dtOut.activeBrake > 0.02) {
        if (Math.abs(vLong) > 0.08) {
          const brakeShare = spec.isFront ? 0.31 : 0.19;
          fLong +=
            -Math.sign(vLong) *
            this.config.maxBrakeForceN *
            brakeHealthMult *
            brakeShare *
            dtOut.activeBrake;
        } else {
          fLong += -vLong * 9500 * brakeHealthMult * dtOut.activeBrake;
        }
      }

      // Mechanical handbrake (rear drums)
      if (isRearLockedByHandbrake) {
        if (Math.abs(vLong) > 0.06) {
          fLong += -Math.sign(vLong) * this.config.handbrakeForceN * 0.5;
        } else {
          fLong += -vLong * 10000;
        }
      }

      // Real Compression Engine Braking distributed across driven wheels
      if (dtOut.engineBrakingTorqueNm > 0 && torqueShare > 0 && Math.abs(vLong) > 0.15 && !isRearLockedByHandbrake) {
        const engineBrakeForce = (dtOut.engineBrakingTorqueNm * torqueShare) / effR;
        fLong += -Math.sign(vLong) * engineBrakeForce;
      }

      const totalDrag = surfForces.rollingResistanceNewtons + surfForces.viscousDragNewtons;
      if (Math.abs(vLong) > 0.04) {
        fLong += -Math.sign(vLong) * totalDrag;
      }

      const maxLongForce = ws.normalLoadN * surfForces.effectiveLongitudinalGrip;
      fLong = THREE.MathUtils.clamp(fLong, -maxLongForce, maxLongForce);

      // Damaged corner suspension slightly reduces lateral tyre control
      const suspControlFactor = 0.68 + 0.32 * (comps.suspension[i] / 100);
      const latGrip = (isRearLockedByHandbrake
        ? surfForces.effectiveLateralGrip * 0.25
        : surfForces.effectiveLateralGrip) * suspControlFactor;
      const corneringStiffness = ws.normalLoadN * latGrip * 2.65;
      const maxLatForce = ws.normalLoadN * latGrip;
      let fLat = THREE.MathUtils.clamp(-vLat * corneringStiffness * 0.32, -maxLatForce, maxLatForce);

      // Locked differential causes authentic turning scrub resistance on high-grip asphalt
      if (diffLock && sample.surface === 'asphalt' && Math.abs(this.currentSteer) > 0.15) {
        fLat *= 0.8;
        fLong -= Math.sign(vLong) * Math.abs(this.currentSteer) * 280;
      }

      _forceVec
        .copy(_wheelFwd)
        .multiplyScalar(fLong)
        .addScaledVector(_wheelRight, fLat);

      _applyPoint.copy(ws.worldContact).addScaledVector(_up, 0.22);
      body.addForceAtPoint(
        { x: _forceVec.x, y: _forceVec.y, z: _forceVec.z },
        { x: _applyPoint.x, y: _applyPoint.y, z: _applyPoint.z },
        true
      );
    }

    // 6. Real Winch & Tow Cable Physics (applies forces to Jeep AND Towable Pickup!)
    this.winch.step({
      dt,
      chassisBody: body,
      chassisPos: _pos,
      chassisQuat: _quat,
      chassisVel: _linVel,
      reelIn: winchReelIn,
      payOut: winchPayOut,
    });

    // 6b. Dynamic Cargo Shifting, Damage & Articulated Trailer Kinematics
    _euler.setFromQuaternion(_quat, 'YXZ');
    this.cargo.step({
      dt,
      longitudinalAccelMs2: this.smoothedAccel,
      lateralAccelMs2: this.smoothedLatAccel,
      verticalAccelMs2: this.smoothedVertAccel,
      pitchDeg: THREE.MathUtils.radToDeg(_euler.x),
      rollDeg: THREE.MathUtils.radToDeg(_euler.z),
      steerAngleRad: this.currentSteer,
      forwardSpeedMs: forwardSpeed,
      isFlipped: this.damageAndRollover.isFlipped,
    });

    // Update windshield mud splatter
    const wiperCleanRate = wiperMode === 3 ? 0.52 : wiperMode === 2 ? 0.34 : wiperMode === 1 ? 0.16 : 0;
    const rainWashRate = rainWetness * 0.04;
    this.mudSplashLevel = THREE.MathUtils.clamp(
      this.mudSplashLevel + mudSplatterInput * dt - (wiperCleanRate + rainWashRate) * dt,
      0,
      1
    );

    // 7. Aerodynamic drag & Kerala state outer boundary assist (no artificial 196m valley wall!)
    const speedSq = _linVel.lengthSq();
    if (speedSq > 0.2) {
      const aeroMag = 0.58 * speedSq;
      _forceVec.copy(_linVel).normalize().multiplyScalar(-aeroMag);
      body.addForce({ x: _forceVec.x, y: _forceVec.y, z: _forceVec.z }, true);
    }

    // Stream dynamic Rapier3D chunk colliders & keep floating origin centered for high precision across Kerala
    this.updateDynamicKeralaChunkColliders(_pos.x, _pos.z);
    this.maybeShiftFloatingOrigin();

    // Soft boundary only at extreme outer Kerala state edges (8.10°N..12.90°N, 74.75°E..77.60°E)
    const globalX = _pos.x + this.worldOriginX;
    const globalZ = _pos.z + this.worldOriginZ;
    const geo = keralaWorldXZToLatLon(globalX, globalZ);
    if (geo.lat < 8.15 || geo.lat > 12.85 || geo.lon < 74.82 || geo.lon > 77.52) {
      const pushX = geo.lon < 74.82 ? 3200 : geo.lon > 77.52 ? -3200 : 0;
      const pushZ = geo.lat > 12.85 ? 3200 : geo.lat < 8.15 ? -3200 : 0;
      body.addForce({ x: pushX, y: 0, z: pushZ }, true);
    }

    this.world.timestep = dt;
    this.world.step();
  }

  private syncFrameState(
    input: DriverInputState,
    drivetrainMode: DrivetrainMode,
    diffLock: boolean,
    headlightsOn: boolean,
    indicators: IndicatorMode,
    wiperMode: WiperMode
  ): void {
    const t = this.chassisBody.translation();
    const r = this.chassisBody.rotation();
    const lv = this.chassisBody.linvel();

    this.frameState.position.set(t.x, t.y, t.z);
    this.frameState.quaternion.set(r.x, r.y, r.z, r.w);
    this.frameState.linearVelocity.set(lv.x, lv.y, lv.z);
    this.frameState.speedMs = Math.hypot(lv.x, lv.z);
    this.frameState.towVehiclePosition.copy(this.winch.towPosition);
    this.frameState.towVehicleQuaternion.copy(this.winch.towQuaternion);

    _forward.set(0, 0, -1).applyQuaternion(this.frameState.quaternion);
    this.frameState.forwardSpeedMs = this.frameState.linearVelocity.dot(_forward);
    this.frameState.longitudinalAccelMs2 = this.smoothedAccel;
    this.frameState.verticalAccelMs2 = this.smoothedVertAccel;

    _euler.setFromQuaternion(this.frameState.quaternion, 'YXZ');
    const pitchDeg = THREE.MathUtils.radToDeg(_euler.x);
    const rollDeg = THREE.MathUtils.radToDeg(_euler.z);
    const headingDeg = (((-THREE.MathUtils.radToDeg(_euler.y)) % 360) + 360) % 360;

    const surfaceVotes: Record<SurfaceType, number> = {
      asphalt: 0,
      wet_asphalt: 0,
      dry_soil: 0,
      wet_soil: 0,
      gravel: 0,
      sand: 0,
      mud: 0,
      deep_mud: 0,
      rock: 0,
      grass: 0,
      shallow_water: 0,
      deep_water: 0,
    };
    let worstMud = 0;
    let maxWaterDepth = 0;

    const comps = this.damageAndRollover.components;

    for (let i = 0; i < 4; i++) {
      const ws = this.suspension.wheels[i];
      const vis = this.frameState.wheels[i];
      const tel = this.frameState.telemetry.wheels[i];
      const tyre = comps.tyres[i];

      vis.localPosition.copy(ws.localHubPos);
      vis.steerAngle = ws.steerAngle;
      vis.spinAngle = ws.spinAngle;
      vis.compression = ws.compression / this.config.suspensionMaxTravel;
      vis.mudDepth = ws.mudDepth;
      vis.surface = ws.surface;
      vis.slipRatio = ws.slipRatio;
      vis.isGrounded = ws.isGrounded;
      vis.punctured = tyre.punctured;
      vis.tyrePressurePsi = tyre.pressurePsi;
      vis.suspensionHealth = comps.suspension[i];
      vis.worldContact.copy(ws.worldContact);

      tel.isGrounded = ws.isGrounded;
      tel.compression = vis.compression;
      tel.surface = ws.surface;
      tel.mudDepth = ws.mudDepth;
      tel.slipRatio = ws.slipRatio;
      tel.gripFactor = ws.gripFactor;
      tel.spinVelocity = ws.spinVelocity;
      tel.tyreHealth = Math.round(tyre.health);
      tel.tyreWear = Math.round(tyre.wear);
      tel.tyrePressurePsi = Math.round(tyre.pressurePsi * 10) / 10;
      tel.punctured = tyre.punctured;
      tel.suspensionHealth = Math.round(comps.suspension[i]);

      if (ws.isGrounded) {
        const priority =
          ws.surface === 'deep_mud' || ws.surface === 'deep_water'
            ? 2.2
            : ws.surface === 'mud' || ws.surface === 'shallow_water' || ws.surface === 'wet_asphalt'
              ? 1.5
              : 1.0;
        surfaceVotes[ws.surface] += priority;
        const wDepth = Math.max(0, WATER_LEVEL - ws.worldContact.y);
        if (wDepth > maxWaterDepth) maxWaterDepth = wDepth;
      }
      if (ws.mudDepth > worstMud) worstMud = ws.mudDepth;
    }

    let dominantSurface: SurfaceType = 'asphalt';
    let bestVote = -1;
    (Object.keys(surfaceVotes) as SurfaceType[]).forEach((k) => {
      if (surfaceVotes[k] > bestVote) {
        bestVote = surfaceVotes[k];
        dominantSurface = k;
      }
    });

    const blinkOn = indicators !== 'off' && Math.floor(this.blinkTimer * 2.2) % 2 === 0;
    const flickerPulse = Math.sin(this.blinkTimer * 29) > -0.25;
    const leftHeadlightWorking =
      comps.headlights.left >= 30 || (comps.headlights.left >= 12 && flickerPulse);
    const rightHeadlightWorking =
      comps.headlights.right >= 30 || (comps.headlights.right >= 12 && flickerPulse);

    const tel = this.frameState.telemetry;
    const normSteer = this.currentSteer / this.config.maxSteerAngleRad;
    tel.speedKmh = this.frameState.speedMs * 3.6;
    tel.rpm = Math.round(this.drivetrain.rpm);
    tel.maxRpm = this.config.redlineRpm;
    tel.engineTorqueNm = this.lastEngineTorqueNm;
    tel.enginePowerKw = this.lastEnginePowerKw;
    tel.gear = this.drivetrain.gear;
    tel.transmissionMode = this.drivetrain.transmissionMode;
    tel.isShifting = this.drivetrain.isShifting;
    tel.shiftFromGear = this.drivetrain.shiftFromGear;
    tel.shiftTargetGear = this.drivetrain.shiftTargetGear;
    tel.shiftProgress = this.drivetrain.shiftProgress;
    tel.throttle = input.throttle;
    tel.reverse = input.reverse;
    tel.brake = input.brake;
    tel.clutch = this.drivetrain.clutch;
    tel.steering = normSteer;
    tel.steeringWheelRad = normSteer * 4.887;
    tel.handbrake = input.handbrake;
    tel.drivetrain = drivetrainMode;
    tel.diffLock = diffLock;
    tel.headlightsOn = headlightsOn;
    tel.leftHeadlightWorking = leftHeadlightWorking;
    tel.rightHeadlightWorking = rightHeadlightWorking;
    tel.indicators = indicators;
    tel.indicatorBlinkOn = blinkOn;
    tel.wiperMode = wiperMode;
    tel.engineStatus = this.drivetrain.engineStatus;
    tel.fuelPct = this.drivetrain.getFuelPct();
    tel.fuelLiters = Math.round(this.drivetrain.fuelLiters * 10) / 10;
    tel.fuelCapacityLiters = this.config.fuelCapacityLiters;
    tel.fuelLeakRateLps = this.lastFuelLeakRateLps;
    tel.fuelBurnLph = Math.round(this.drivetrain.fuelBurnLph * 10) / 10;
    tel.kmPerLiter = Math.round(this.drivetrain.kmPerLiter * 10) / 10;
    tel.lPer100Km = this.drivetrain.lPer100Km;
    tel.estimatedRangeKm = this.drivetrain.estimatedRangeKm;
    tel.engineTempC = this.drivetrain.engineTempC;
    tel.coolantTempC = this.drivetrain.coolantTempC;
    tel.oilTempC = this.drivetrain.oilTempC;
    tel.oilPressureBar = this.drivetrain.oilPressureBar;
    tel.isOverheating = this.drivetrain.coolantTempC > 106;
    tel.damagePct = this.damageAndRollover.damagePct;
    tel.components = this.damageAndRollover.cloneComponents();
    tel.warnings = this.damageAndRollover.getWarnings(
      this.drivetrain.coolantTempC,
      this.drivetrain.oilPressureBar,
      this.drivetrain.engineStatus
    );
    tel.winch = this.winch.getTelemetry();
    tel.cargo = this.cargo.getTelemetry();
    tel.tyrePressureTargetPsi = this.tyrePressureTargetPsi;
    tel.isFlipped = this.damageAndRollover.isFlipped;
    tel.dominantSurface = dominantSurface;
    tel.mudSinkage = THREE.MathUtils.clamp(worstMud / 0.3, 0, 1);
    tel.waterDepthM = maxWaterDepth;
    tel.mudSplashLevel = this.mudSplashLevel;
    tel.pitchDeg = pitchDeg;
    tel.rollDeg = rollDeg;
    tel.headingDeg = headingDeg;
    tel.position = [t.x, t.y, t.z];
  }

  dispose(): void {
    this.disposed = true;
    if (this.world) {
      this.world.free();
    }
  }
}

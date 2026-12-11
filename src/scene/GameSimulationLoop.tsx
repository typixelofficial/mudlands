import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RapierVehicleSimulation } from '../physics/rapierVehicle';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { inputManager } from '../input/inputManager';
import { soundEngine } from '../audio/soundEngine';
import { cabinMusicPlayer } from '../audio/musicPlayer';
import { useGameStore } from '../store/useGameStore';
import { type WorldPropLayout } from '../world/terrain';
import { MUD01_LANDMARKS } from '../world/regions';
import { ATM_LOCATION } from '../world/roadNetwork';
import {
  BIOME_VISUAL_CONFIGS,
  findKeralaDistrictAtWorldXZ,
  findNearestRoadAtWorldXZ,
  getKeralaContinuousTerrainHeight,
  getKeralaRealElevationASL,
  loadKeralaRoadGraph,
} from '../world/kerala/keralaGeoIndex';
import { isInsideMud01Core, keralaWorldXZToLatLon } from '../world/kerala/projection';
import {
  NpcTrafficController,
  checkPlayerTrafficSignal,
  evaluateAllTrafficSignals,
} from '../world/trafficSystem';
import { evaluateTollPlazaProximity, evaluateTollQrDetection } from '../world/tollSystem';
import { getMissionById } from '../world/missions';
import { JeepModel, type JeepModelHandle } from './JeepModel';
import { TireTrackSystem, type TireTrackHandle } from './TireTrackSystem';
import { WinchAndRecoveryVisuals, type WinchVisualsHandle } from './WinchAndRecoveryVisuals';
import { TrafficAndNpcSystem, type TrafficAndNpcHandle } from './TrafficAndNpcSystem';
import { detectSoftwareGl } from './detectSoftwareGl';
import { getGraphicsPreset } from './graphicsConfig';
import { WATERFALL_ANCHOR } from './VillageValleyWorld';
import { weatherRuntime } from '../world/weatherSystem';
import { multiplayerClient } from '../network/multiplayerClient';
import { useMultiplayerStore } from '../store/useMultiplayerStore';

interface GameSimulationLoopProps {
  propsLayout: WorldPropLayout;
  vehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}

// Reusable scratch vectors & math objects (zero per-frame GC)
const _camPivot = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _smoothLookAt = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _prevPos = new THREE.Vector3();
const _localEye = new THREE.Vector3();
const _localLook = new THREE.Vector3();
const _headQuat = new THREE.Quaternion();
const _headEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _mirrorPos = new THREE.Vector3();
const _mirrorTarget = new THREE.Vector3();
const _defaultUp = new THREE.Vector3(0, 1, 0);

export function GameSimulationLoop({ propsLayout, vehiclePosRef }: GameSimulationLoopProps) {
  const { camera, gl, scene } = useThree();
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);

  const jeepRef = useRef<JeepModelHandle>(null);
  const tireTracksRef = useRef<TireTrackHandle>(null);
  const winchVisualsRef = useRef<WinchVisualsHandle>(null);
  const trafficVisualsRef = useRef<TrafficAndNpcHandle>(null);
  const npcControllerRef = useRef<NpcTrafficController>(new NpcTrafficController());
  const redLightCooldownRef = useRef<Map<string, number>>(new Map());
  const prevTrafficPosRef = useRef<{ x: number; z: number } | null>(null);
  const simRef = useRef<RapierVehicleSimulation | null>(null);
  const readyRef = useRef(false);
  const hudTimerRef = useRef(0);
  const mirrorFrameCountRef = useRef(0);
  const mirrorBoundRef = useRef(false);
  const lastRecoveryRef = useRef(0);
  const lastHardResetRef = useRef(0);
  const lastRefuelRef = useRef(0);
  const lastRepairRef = useRef(0);
  const lastWinchCmdIdRef = useRef(0);
  const lastServiceCmdIdRef = useRef(0);
  const lastKeralaDeployIdRef = useRef(0);
  const geoTickRef = useRef(0);
  const hasPrevPosRef = useRef(false);
  const mudAccumRef = useRef(0);
  const lastSuspensionThumpRef = useRef(-10);

  // Live Rear-View Mirror RenderTarget (GPU-only, 256x96, horizontally mirrored)
  const { mirrorRT, mirrorCam } = useMemo(() => {
    const rt = new THREE.WebGLRenderTarget(256, 96, {
      depthBuffer: true,
      stencilBuffer: false,
    });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    rt.texture.wrapS = THREE.RepeatWrapping;
    rt.texture.repeat.x = -1;
    rt.texture.offset.x = 1;
    const cam = new THREE.PerspectiveCamera(44, 256 / 96, 0.25, 220);
    return { mirrorRT: rt, mirrorCam: cam };
  }, []);

  useEffect(() => {
    return () => {
      mirrorRT.dispose();
    };
  }, [mirrorRT]);

  // Smooth third-person & cockpit head inertia state
  const camDynamicRef = useRef({
    steerLead: 0,
    accelOffset: 0,
    collisionDist: 7.4,
    cockpitHeave: 0,
    cockpitLongInertia: 0,
    cockpitLatInertia: 0,
    dashFocusBlend: 0,
  });

  // Third-Person Vehicle View optional mouse-drag orbit glance (auto-recenters when driving!)
  const chaseOrbitRef = useRef({
    yawOffset: 0,
    pitchOffset: 0,
    dragging: false,
    lastX: 0,
    lastY: 0,
    idleSec: 0,
  });

  // First-person Driver Cockpit mouse-drag head look (mirrors, pedals, cabin, double-click recenter)
  const cockpitLookRef = useRef({
    yaw: 0,
    pitch: 0,
    dragging: false,
    movedEnough: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    idleSec: 0,
  });

  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const activeMission = useGameStore((s) => s.career.activeMission);
  const tollBarriersOpen = useGameStore((s) => s.tollBarriersOpen);
  const recoverySignal = useGameStore((s) => s.recoverySignal);
  const hardResetSignal = useGameStore((s) => s.hardResetSignal);
  const refuelSignal = useGameStore((s) => s.refuelSignal);
  const repairSignal = useGameStore((s) => s.repairSignal);
  const winchCommand = useGameStore((s) => s.winchCommand);
  const serviceCommand = useGameStore((s) => s.serviceCommand);
  const keralaDeployCommand = useGameStore((s) => s.keralaDeployCommand);
  const audioMuted = useGameStore((s) => s.audioMuted);
  const audioVolume = useGameStore((s) => s.audioVolume);
  const isPaused = useGameStore((s) => s.isPaused);
  const hornActive = useGameStore((s) => s.hornActive);
  const hornId = useGameStore((s) => s.customization.hornId);
  const fpsAccumRef = useRef(0);
  const winAnimRef = useRef({ left: 0, right: 0, prevLeftTarget: 0, prevRightTarget: 0 });
  const qrScanRef = useRef({ progress: 0, chirpedBoardKey: '' });

  // Sync physical Rapier3D toll barrier colliders whenever a toll is paid or auto-closed
  useEffect(() => {
    if (!simRef.current) return;
    for (const [plazaId, isOpen] of Object.entries(tollBarriersOpen)) {
      simRef.current.setTollBarrierOpen(plazaId, Boolean(isOpen));
    }
  }, [tollBarriersOpen]);

  // Sync active mission cargo mass & articulated trailer to Rapier physics
  useEffect(() => {
    if (!simRef.current) return;
    if (!activeMission) {
      simRef.current.setCargoLoad(false, null, 0, false, 100);
      return;
    }
    const def = getMissionById(activeMission.missionId);
    if (!def) return;
    simRef.current.setCargoLoad(
      activeMission.cargoLoaded,
      def.cargoType,
      def.cargoWeightKg,
      def.requiresTrailer,
      activeMission.cargoConditionPct
    );
  }, [activeMission?.missionId, activeMission?.cargoLoaded]);

  useEffect(() => {
    soundEngine.setMuteAndVolume(audioMuted, audioVolume);
  }, [audioMuted, audioVolume]);

  useEffect(() => {
    soundEngine.setPaused(isPaused);
    if (isPaused) {
      const s = useGameStore.getState();
      cabinMusicPlayer.syncState({
        playing: false,
        trackIndex: s.musicTrackIndex,
        volume: s.musicVolume,
        muted: true,
        inCockpit: s.cameraMode === 'cockpit',
        customTracks: s.customTracks,
      });
    }
  }, [isPaused]);

  // Clean up cabin music and pause YouTube when exiting vehicle/world
  useEffect(() => {
    return () => {
      const s = useGameStore.getState();
      cabinMusicPlayer.syncState({
        playing: false,
        trackIndex: s.musicTrackIndex,
        volume: s.musicVolume,
        muted: true,
        inCockpit: true,
        customTracks: s.customTracks,
      });
      if (s.youtubePlaying) {
        s.setYoutubePlaying(false);
      }
    };
  }, []);

  useEffect(() => {
    soundEngine.setHorn(hornActive && !isPaused, hornId);
    multiplayerClient.sendHorn(hornActive && !isPaused);
  }, [hornActive, hornId, isPaused]);

  // Sync per-vehicle acoustic sound profile & multiplayer vehicle identity whenever active vehicle changes
  useEffect(() => {
    const cfg = getVehicleConfigById(activeVehicleId);
    soundEngine.setVehicleSoundProfile(cfg.soundProfile);
    void multiplayerClient.syncProfileWithLocalVehicle();
  }, [activeVehicleId]);

  // Phase 17: Handle multiplayer room spawn, server anti-cheat reconciliation, teammate recovery & remote horn audio
  const pendingSpawn = useMultiplayerStore((s) => s.pendingSpawn);
  const pendingReconcile = useMultiplayerStore((s) => s.pendingReconcile);
  const pendingRecovery = useMultiplayerStore((s) => s.pendingRecovery);
  const lastRemoteHorn = useMultiplayerStore((s) => s.lastRemoteHorn);

  useEffect(() => {
    if (!pendingSpawn || !simRef.current || !readyRef.current) return;
    simRef.current.deployToKeralaWorldXZ(pendingSpawn.worldX, pendingSpawn.worldZ, 0);
    const origin = simRef.current.getWorldOrigin();
    useGameStore.getState().setKeralaWorldOrigin(origin);
    vehiclePosRef.current.copy(simRef.current.frameState.position);
    multiplayerClient.sendWorldDeploy(
      pendingSpawn.worldX,
      simRef.current.frameState.position.y,
      pendingSpawn.worldZ,
      useGameStore.getState().keralaGeoTelemetry.districtId
    );
    useMultiplayerStore.getState().setPendingSpawn(null);
  }, [pendingSpawn, vehiclePosRef]);

  useEffect(() => {
    if (!pendingReconcile || !simRef.current || !readyRef.current) return;
    simRef.current.deployToKeralaWorldXZ(pendingReconcile.worldX, pendingReconcile.worldZ, 0);
    const origin = simRef.current.getWorldOrigin();
    useGameStore.getState().setKeralaWorldOrigin(origin);
    vehiclePosRef.current.copy(simRef.current.frameState.position);
    useMultiplayerStore.getState().setPendingReconcile(null);
  }, [pendingReconcile, vehiclePosRef]);

  useEffect(() => {
    if (!pendingRecovery || !simRef.current || !readyRef.current) return;
    simRef.current.recover(false);
    simRef.current.repairOnly();
    const globalPos = simRef.current.getContinuousWorldXZ();
    multiplayerClient.sendWorldDeploy(
      globalPos.x,
      simRef.current.frameState.position.y,
      globalPos.z,
      useGameStore.getState().keralaGeoTelemetry.districtId
    );
    useMultiplayerStore.getState().setPendingRecovery(null);
  }, [pendingRecovery]);

  useEffect(() => {
    if (!lastRemoteHorn || !simRef.current) return;
    const globalPos = simRef.current.getContinuousWorldXZ();
    const dist = Math.hypot(lastRemoteHorn.worldX - globalPos.x, lastRemoteHorn.worldZ - globalPos.z);
    if (dist <= 180) {
      soundEngine.setHorn(true, 'factory');
      const timer = window.setTimeout(() => {
        if (!useGameStore.getState().hornActive) {
          soundEngine.setHorn(false, useGameStore.getState().customization.hornId);
        }
      }, 360);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [lastRemoteHorn]);

  const prevGearRef = useRef<number>(1);

  useEffect(() => {
    inputManager.setDeviceListener((dev) => {
      useGameStore.getState().setActiveInputDevice(dev);
    });
    return () => inputManager.setDeviceListener(null);
  }, []);

  useEffect(() => {
    if (recoverySignal > lastRecoveryRef.current) {
      lastRecoveryRef.current = recoverySignal;
      simRef.current?.recover(false);
      if (simRef.current) {
        const gp = simRef.current.getContinuousWorldXZ();
        multiplayerClient.sendWorldDeploy(
          gp.x,
          simRef.current.frameState.position.y,
          gp.z,
          useGameStore.getState().keralaGeoTelemetry.districtId
        );
      }
    }
  }, [recoverySignal]);

  useEffect(() => {
    if (hardResetSignal > lastHardResetRef.current) {
      lastHardResetRef.current = hardResetSignal;
      simRef.current?.recover(true);
      if (simRef.current) {
        const gp = simRef.current.getContinuousWorldXZ();
        multiplayerClient.sendWorldDeploy(
          gp.x,
          simRef.current.frameState.position.y,
          gp.z,
          useGameStore.getState().keralaGeoTelemetry.districtId
        );
      }
    }
  }, [hardResetSignal]);

  useEffect(() => {
    if (winchCommand && winchCommand.id > lastWinchCmdIdRef.current) {
      lastWinchCmdIdRef.current = winchCommand.id;
      const mount = useGameStore.getState().winchMount;
      simRef.current?.executeWinchCommand(winchCommand.type, mount);
    }
  }, [winchCommand]);

  useEffect(() => {
    if (serviceCommand && serviceCommand.id > lastServiceCmdIdRef.current) {
      lastServiceCmdIdRef.current = serviceCommand.id;
      if (serviceCommand.type === 'refuel_liters' && serviceCommand.liters) {
        simRef.current?.refuelLiters(serviceCommand.liters);
      } else if (serviceCommand.type === 'repair_component' && serviceCommand.component) {
        simRef.current?.repairComponent(serviceCommand.component);
      } else if (serviceCommand.type === 'wash_only') {
        simRef.current?.washVehicle();
        jeepRef.current?.washVehicle();
      } else if (serviceCommand.type === 'full_service') {
        inputManager.setTouchHandbrake(false);
        inputManager.requestDirectGear(1);
        simRef.current?.fullServiceWithFuel(serviceCommand.refuelToFull ?? true);
        jeepRef.current?.washVehicle();
        window.dispatchEvent(new Event('mudlands:flush-save'));
      }
    }
  }, [serviceCommand]);

  useEffect(() => {
    const doRefuel = refuelSignal > lastRefuelRef.current;
    const doRepair = repairSignal > lastRepairRef.current;
    if (doRefuel && doRepair) {
      lastRefuelRef.current = refuelSignal;
      lastRepairRef.current = repairSignal;
      simRef.current?.refuelAndRepair();
    } else if (doRefuel) {
      lastRefuelRef.current = refuelSignal;
      simRef.current?.refuelOnly();
    } else if (doRepair) {
      lastRepairRef.current = repairSignal;
      simRef.current?.repairOnly();
    }
  }, [refuelSignal, repairSignal]);

  // Preload Kerala OSM road graph in background for seamless road classification & GPS
  useEffect(() => {
    void loadKeralaRoadGraph();
  }, []);

  // Phase 16: Deploy vehicle to any real Kerala district / town or return to MUD-01
  useEffect(() => {
    if (
      keralaDeployCommand &&
      keralaDeployCommand.id > lastKeralaDeployIdRef.current &&
      simRef.current &&
      readyRef.current
    ) {
      lastKeralaDeployIdRef.current = keralaDeployCommand.id;
      simRef.current.deployToKeralaWorldXZ(
        keralaDeployCommand.worldX,
        keralaDeployCommand.worldZ,
        keralaDeployCommand.yaw
      );
      const origin = simRef.current.getWorldOrigin();
      useGameStore.getState().setKeralaWorldOrigin(origin);
      hasPrevPosRef.current = false;
      prevTrafficPosRef.current = null;
      vehiclePosRef.current.copy(simRef.current.frameState.position);
      multiplayerClient.sendWorldDeploy(
        keralaDeployCommand.worldX,
        simRef.current.frameState.position.y,
        keralaDeployCommand.worldZ,
        useGameStore.getState().keralaGeoTelemetry.districtId
      );
      window.dispatchEvent(new Event('mudlands:flush-save'));
    }
  }, [keralaDeployCommand, vehiclePosRef]);

  // Pointer drag (Cockpit Head Look + Third-Person Glance) & Scroll Wheel Zoom (Third-Person)
  useEffect(() => {
    const dom = gl.domElement;

    const onDown = (e: PointerEvent) => {
      // Do not hijack pointer clicks aimed at the interactive 3D dashboard touchscreen
      if (document.body.dataset.dashHover === '1') return;
      const mode = useGameStore.getState().cameraMode;
      if (mode === 'chase') {
        chaseOrbitRef.current.dragging = true;
        chaseOrbitRef.current.lastX = e.clientX;
        chaseOrbitRef.current.lastY = e.clientY;
        chaseOrbitRef.current.idleSec = 0;
      } else {
        cockpitLookRef.current.dragging = true;
        cockpitLookRef.current.movedEnough = false;
        cockpitLookRef.current.startX = e.clientX;
        cockpitLookRef.current.startY = e.clientY;
        cockpitLookRef.current.lastX = e.clientX;
        cockpitLookRef.current.lastY = e.clientY;
        cockpitLookRef.current.idleSec = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      const sens = useGameStore.getState().mobileSettings.cameraSensitivity;
      if (chaseOrbitRef.current.dragging) {
        const dx = e.clientX - chaseOrbitRef.current.lastX;
        const dy = e.clientY - chaseOrbitRef.current.lastY;
        chaseOrbitRef.current.lastX = e.clientX;
        chaseOrbitRef.current.lastY = e.clientY;
        chaseOrbitRef.current.idleSec = 0;
        chaseOrbitRef.current.yawOffset -= dx * 0.0055 * sens;
        chaseOrbitRef.current.pitchOffset = THREE.MathUtils.clamp(
          chaseOrbitRef.current.pitchOffset + dy * 0.004 * sens,
          -0.25,
          0.68
        );
      } else if (cockpitLookRef.current.dragging) {
        if (!cockpitLookRef.current.movedEnough) {
          const totalDist = Math.hypot(
            e.clientX - cockpitLookRef.current.startX,
            e.clientY - cockpitLookRef.current.startY
          );
          if (totalDist < 6) return;
          cockpitLookRef.current.movedEnough = true;
        }
        const dx = e.clientX - cockpitLookRef.current.lastX;
        const dy = e.clientY - cockpitLookRef.current.lastY;
        cockpitLookRef.current.lastX = e.clientX;
        cockpitLookRef.current.lastY = e.clientY;
        cockpitLookRef.current.idleSec = 0;
        // Allow looking ±75° left/right (side mirrors/door) and -54°..+24° pitch (pedals/boots/roof)
        cockpitLookRef.current.yaw = THREE.MathUtils.clamp(
          cockpitLookRef.current.yaw - dx * 0.0045 * sens,
          -1.31,
          1.31
        );
        cockpitLookRef.current.pitch = THREE.MathUtils.clamp(
          cockpitLookRef.current.pitch - dy * 0.004 * sens,
          -0.95,
          0.42
        );
      }
    };

    const onUp = () => {
      chaseOrbitRef.current.dragging = false;
      cockpitLookRef.current.dragging = false;
      cockpitLookRef.current.movedEnough = false;
    };

    const onDblClick = () => {
      cockpitLookRef.current.yaw = 0;
      cockpitLookRef.current.pitch = 0;
      chaseOrbitRef.current.yawOffset = 0;
      chaseOrbitRef.current.pitchOffset = 0;
    };

    const onWheel = (e: WheelEvent) => {
      const mode = useGameStore.getState().cameraMode;
      if (mode === 'chase') {
        useGameStore.getState().adjustChaseZoom(e.deltaY * 0.0045);
      }
    };

    dom.addEventListener('pointerdown', onDown);
    dom.addEventListener('dblclick', onDblClick);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    dom.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      dom.removeEventListener('pointerdown', onDown);
      dom.removeEventListener('dblclick', onDblClick);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      dom.removeEventListener('wheel', onWheel);
    };
  }, [gl]);

  // Initialize Rapier3D vehicle physics world (re-initializes cleanly when switching vehicles)
  useEffect(() => {
    let cancelled = false;
    const vehicleConfig = getVehicleConfigById(activeVehicleId);
    const sim = new RapierVehicleSimulation(vehicleConfig);
    simRef.current = sim;
    inputManager.attach();

    const storeInit = useGameStore.getState();
    const spawnOverride = storeInit.spawnOverride;
    const hydratedCondition = storeInit.hydratedVehicleCondition;

    sim
      .init(propsLayout, spawnOverride, hydratedCondition)
      .then(() => {
        if (cancelled) return;
        readyRef.current = true;
        const stInit = useGameStore.getState();
        stInit.setPhysicsReady(true);
        if (stInit.hydratedVehicleCondition) {
          stInit.clearHydratedVehicleCondition();
        }

        // Apply active mission cargo load & toll barrier states immediately after init
        const st = useGameStore.getState();
        for (const [plazaId, isOpen] of Object.entries(st.tollBarriersOpen)) {
          sim.setTollBarrierOpen(plazaId, Boolean(isOpen));
        }
        if (st.career.activeMission) {
          const mDef = getMissionById(st.career.activeMission.missionId);
          if (mDef) {
            sim.setCargoLoad(
              st.career.activeMission.cargoLoaded,
              mDef.cargoType,
              mDef.cargoWeightKg,
              mDef.requiresTrailer,
              st.career.activeMission.cargoConditionPct
            );
          }
        }

        // If a Kerala Map deploy command was queued before Rapier initialized (e.g. from Garage MAP tab), execute it now
        if (st.keralaDeployCommand && st.keralaDeployCommand.id > lastKeralaDeployIdRef.current) {
          lastKeralaDeployIdRef.current = st.keralaDeployCommand.id;
          sim.deployToKeralaWorldXZ(
            st.keralaDeployCommand.worldX,
            st.keralaDeployCommand.worldZ,
            st.keralaDeployCommand.yaw
          );
          st.setKeralaWorldOrigin(sim.getWorldOrigin());
        } else {
          st.setKeralaWorldOrigin(sim.getWorldOrigin());
        }

        const frame = sim.frameState;
        const state = useGameStore.getState();
        vehiclePosRef.current.copy(frame.position);

        if (state.cameraMode === 'cockpit') {
          // Calibrated Wide Driver Cockpit Eye [0.24, 1.03, 0.45] framing rearview mirror, GPS screen, single wheel & OLED cluster
          _localEye.set(0.24, 1.03, 0.45).applyQuaternion(frame.quaternion).add(frame.position);
          _localLook.set(0.22, 0.86, -0.75).applyQuaternion(frame.quaternion).add(frame.position);
          camera.position.copy(_localEye);
          camera.lookAt(_localLook);
        } else {
          _forward.set(0, 0, -1).applyQuaternion(frame.quaternion);
          camera.position
            .copy(frame.position)
            .addScaledVector(_forward, -state.chaseZoom)
            .add(new THREE.Vector3(0, 2.9, 0));
          _smoothLookAt.copy(frame.position).add(new THREE.Vector3(0, 0.95, 0));
          camera.lookAt(_smoothLookAt);
        }

        jeepRef.current?.syncFromPhysics({
          frame,
          dt: 1 / 60,
          time: 0,
          weather: state.weather,
          odometerKm: state.odometerKm,
          interiorLightOn: state.interiorLightOn,
          defogOn: state.defogOn,
          seatBeltOn: state.seatBeltOn,
          musicPlaying: state.musicPlaying,
          musicVolume: state.musicVolume,
          audioMuted: state.audioMuted,
        });
      })
      .catch((err) => {
        console.error('Failed to initialize Rapier physics:', err);
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      sim.dispose();
      simRef.current = null;
      inputManager.detach();
    };
  }, [propsLayout, camera, vehiclePosRef, activeVehicleId]);

  useFrame(({ clock }, delta) => {
    if (!readyRef.current || !simRef.current) return;
    const state = useGameStore.getState();

    // Freeze physics & audio cleanly while Pause menu is open
    if (state.isPaused) {
      return;
    }

    // Optional FPS cap pacing for mobile thermal/battery savings
    const fpsLimit = state.mobileSettings.fpsLimit;
    if (fpsLimit > 0) {
      fpsAccumRef.current += delta;
      const minStep = 1 / fpsLimit;
      if (fpsAccumRef.current < minStep * 0.92) {
        return;
      }
      fpsAccumRef.current = 0;
    }

    const dt = Math.min(delta, 0.05);
    const elapsed = clock.getElapsedTime();

    // Apply dedicated mobile camera-look gesture deltas (isolated from steering/pedals)
    const touchLook = inputManager.consumeTouchLook();
    if (touchLook.recenter) {
      cockpitLookRef.current.yaw = 0;
      cockpitLookRef.current.pitch = 0;
      chaseOrbitRef.current.yawOffset = 0;
      chaseOrbitRef.current.pitchOffset = 0;
    } else if (Math.abs(touchLook.dx) > 0.01 || Math.abs(touchLook.dy) > 0.01) {
      const sens = state.mobileSettings.cameraSensitivity;
      if (state.cameraMode === 'chase') {
        chaseOrbitRef.current.idleSec = 0;
        chaseOrbitRef.current.yawOffset -= touchLook.dx * 0.0055 * sens;
        chaseOrbitRef.current.pitchOffset = THREE.MathUtils.clamp(
          chaseOrbitRef.current.pitchOffset + touchLook.dy * 0.004 * sens,
          -0.25,
          0.68
        );
      } else {
        cockpitLookRef.current.idleSec = 0;
        cockpitLookRef.current.yaw = THREE.MathUtils.clamp(
          cockpitLookRef.current.yaw - touchLook.dx * 0.0048 * sens,
          -1.31,
          1.31
        );
        cockpitLookRef.current.pitch = THREE.MathUtils.clamp(
          cockpitLookRef.current.pitch - touchLook.dy * 0.0042 * sens,
          -0.95,
          0.42
        );
      }
    }

    const input = inputManager.sample(dt);
    const rainWetness = weatherRuntime.wetness;

    // 1. Step modular Rapier physics (including Phase 12 tyre pressure & physical winch)
    const frame = simRef.current.step(
      dt,
      input,
      state.drivetrain,
      state.diffLock,
      state.headlightsOn,
      rainWetness,
      state.engineIgnitionOn,
      state.indicators,
      state.wiperMode,
      state.transmissionMode,
      {
        tyrePressureTargetPsi: state.tyrePressureTargetPsi,
        winchReelIn: state.winchReelIn,
        winchPayOut: state.winchPayOut,
      }
    );

    // Detect driving through filled rainwater puddles for dramatic water-spray plumes
    const curOrigin = simRef.current.getWorldOrigin();
    const nearMud01 = Math.abs(curOrigin.x) < 1 && Math.abs(curOrigin.z) < 1;
    let inPuddle = false;
    if (nearMud01 && weatherRuntime.puddleFill > 0.14) {
      const vx = frame.position.x;
      const vz = frame.position.z;
      const puddles = propsLayout.puddles;
      for (let i = 0; i < puddles.length; i++) {
        const p = puddles[i];
        const dx = vx - p.x;
        const dz = vz - p.z;
        const maxR = Math.max(p.rx, p.rz) + 1.3;
        if (dx * dx + dz * dz <= maxR * maxR) {
          inPuddle = true;
          break;
        }
      }
    }

    // Tactile suspension impact thump on heavy bumps, potholes & landings
    if (
      Math.abs(frame.verticalAccelMs2) > 9.5 &&
      elapsed - lastSuspensionThumpRef.current > 0.24 &&
      frame.wheels.some((w) => w.isGrounded)
    ) {
      lastSuspensionThumpRef.current = elapsed;
      const impactIntensity = Math.min(1, (Math.abs(frame.verticalAccelMs2) - 8) / 14);
      soundEngine.playSuspensionThump(impactIntensity);
    }

    // 2. Sync detailed 3D Jeep exterior, cockpit gauges/controls/stereo, windshield rain/wipers & particles
    const jeepOut = jeepRef.current?.syncFromPhysics({
      frame,
      dt,
      time: elapsed,
      weather: state.weather,
      odometerKm: state.odometerKm,
      interiorLightOn: state.interiorLightOn,
      defogOn: state.defogOn,
      seatBeltOn: state.seatBeltOn,
      musicPlaying: state.musicPlaying,
      musicVolume: state.musicVolume,
      audioMuted: state.audioMuted,
      highBeamOn: state.highBeamOn,
      inPuddle,
    }) ?? { wiperSpeed: 0 };

    // 2B. Sync 3D steel winch cable, anchor indicator & dynamic towable 4x4 pickup
    winchVisualsRef.current?.syncFromPhysics(frame, elapsed);

    // 3. Stamp dynamic off-road tyre tracks on mud/soil/sand/gravel/grass
    tireTracksRef.current?.recordFromPhysics(frame);

    vehiclePosRef.current.copy(frame.position);

    // 4. Odometer distance & muddy-terrain traversal tracking
    if (hasPrevPosRef.current) {
      const distMeters = frame.position.distanceTo(_prevPos);
      if (distMeters > 0.01 && distMeters < 10) {
        state.addOdometerKm(distMeters / 1000);
        const surf = frame.telemetry.dominantSurface;
        if (surf === 'mud' || surf === 'deep_mud' || surf === 'wet_soil') {
          mudAccumRef.current += distMeters;
        }
      }
    }
    _prevPos.copy(frame.position);
    hasPrevPosRef.current = true;

    // 4B. Floating-origin sync & MUD-01 Traffic Signals + Obeying NPC Traffic
    const worldOrigin = simRef.current.getWorldOrigin();
    if (
      Math.abs(state.keralaWorldOrigin.x - worldOrigin.x) > 0.01 ||
      Math.abs(state.keralaWorldOrigin.z - worldOrigin.z) > 0.01
    ) {
      state.setKeralaWorldOrigin(worldOrigin);
      hasPrevPosRef.current = false;
      prevTrafficPosRef.current = null;
    }

    const inMud01Origin = Math.abs(worldOrigin.x) < 1 && Math.abs(worldOrigin.z) < 1;
    const evaluatedSignals = evaluateAllTrafficSignals(elapsed);
    if (inMud01Origin) {
      npcControllerRef.current.step(dt, evaluatedSignals, frame.position.x, frame.position.z);
      trafficVisualsRef.current?.syncSignalsAndTraffic(
        evaluatedSignals,
        npcControllerRef.current.vehicles
      );
    }

    // 5. STRICTLY TWO CAMERA MODES: Camera 1 = Driver Cockpit View (Default), Camera 2 = Third-Person Vehicle View
    _forward.set(0, 0, -1).applyQuaternion(frame.quaternion);
    _right.set(1, 0, 0).applyQuaternion(frame.quaternion);
    _up.set(0, 1, 0).applyQuaternion(frame.quaternion);
    const camDyn = camDynamicRef.current;

    if (state.cameraMode === 'cockpit') {
      // CAMERA 1: DRIVER COCKPIT VIEW (RHD x = +0.36, y = 1.06, z = 0.44, FOV 68°, pitch -8°)
      // Simultaneously frames: complete 360° steering wheel rim, steering column, live instrument cluster,
      // complete H-pattern gear lever & selector, live cabin stereo, driver arms/hands, seat belt,
      // rear-view mirror, right side mirror, wipers & wide panoramic view of the road ahead!
      const heaveTarget = THREE.MathUtils.clamp(-frame.verticalAccelMs2 * 0.008, -0.048, 0.048);
      const longTarget = THREE.MathUtils.clamp(frame.longitudinalAccelMs2 * 0.0065, -0.038, 0.045);
      const latTarget = THREE.MathUtils.clamp(
        -frame.telemetry.steering * Math.min(1, frame.speedMs / 10) * 0.028,
        -0.035,
        0.035
      );

      camDyn.cockpitHeave = THREE.MathUtils.lerp(camDyn.cockpitHeave, heaveTarget, 1 - Math.exp(-11 * dt));
      camDyn.cockpitLongInertia = THREE.MathUtils.lerp(
        camDyn.cockpitLongInertia,
        longTarget,
        1 - Math.exp(-9 * dt)
      );
      camDyn.cockpitLatInertia = THREE.MathUtils.lerp(
        camDyn.cockpitLatInertia,
        latTarget,
        1 - Math.exp(-8 * dt)
      );

      const engineRunning =
        frame.telemetry.engineStatus === 'running' ||
        frame.telemetry.engineStatus === 'idle' ||
        frame.telemetry.engineStatus === 'starting';
      const vibAmp = engineRunning ? 0.0011 + (frame.telemetry.rpm / frame.telemetry.maxRpm) * 0.0009 : 0;
      const vibY = Math.sin(elapsed * 46) * vibAmp;
      const vibX = Math.cos(elapsed * 31) * vibAmp * 0.6;

      // Gentle auto-recenter of head look after 2.8s when actively driving forward
      const head = cockpitLookRef.current;
      if (!head.dragging) {
        head.idleSec += dt;
        if (head.idleSec > 2.8 && frame.speedMs > 1.8) {
          const recenter = 1 - Math.exp(-2.8 * dt);
          head.yaw = THREE.MathUtils.lerp(head.yaw, 0, recenter);
          head.pitch = THREE.MathUtils.lerp(head.pitch, 0, recenter);
        }
      }

      const activeVehicleCfg = getVehicleConfigById(state.activeVehicleId);
      const isDashFocused = !activeVehicleCfg.isBike && state.cockpitDashFocus;
      camDyn.dashFocusBlend = THREE.MathUtils.lerp(
        camDyn.dashFocusBlend,
        isDashFocused ? 1 : 0,
        1 - Math.exp(-9 * dt)
      );
      const focusT = camDyn.dashFocusBlend;

      // Calibrated RHD full-cabin eye [0.27, 1.05, 0.49] shows complete 360° steering wheel,
      // backlit cluster, gear lever, windshield AND 100% of the floating center infotainment screen!
      const [baseEyeX, baseEyeY, baseEyeZ] = activeVehicleCfg.isBike
        ? activeVehicleCfg.cockpitEyeOffset
        : ([0.27, 1.05, 0.49] as const);

      const inertiaScale = 1 - focusT * 0.85;
      const driveX = baseEyeX + (camDyn.cockpitLatInertia + vibX) * inertiaScale;
      const driveY = baseEyeY + (camDyn.cockpitHeave + vibY) * inertiaScale;
      const driveZ = baseEyeZ + camDyn.cockpitLongInertia * inertiaScale;

      // Close-up inside-cabin dashboard focus eye perpendicular to the angled 16:9 touchscreen
      const focusEyeX = 0.044;
      const focusEyeY = 0.861;
      const focusEyeZ = 0.182;

      _localEye.set(
        THREE.MathUtils.lerp(driveX, focusEyeX, focusT),
        THREE.MathUtils.lerp(driveY, focusEyeY, focusT),
        THREE.MathUtils.lerp(driveZ, focusEyeZ, focusT)
      );
      _camDesired.copy(_localEye).applyQuaternion(frame.quaternion).add(frame.position);
      camera.position.copy(_camDesired);

      // Wide panoramic RHD cockpit framing (-0.165 rad pitch, 74° FOV) blending smoothly to dash focus
      const steerGlance = frame.telemetry.steering * Math.min(0.06, frame.speedMs * 0.0045) * (1 - focusT);
      const drivePitch = (activeVehicleCfg.isBike ? -0.09 : -0.165) + head.pitch * (1 - focusT);
      const driveYaw = head.yaw * (1 - focusT) + steerGlance;
      const targetPitch = THREE.MathUtils.lerp(drivePitch, -0.04, focusT);
      const targetYaw = THREE.MathUtils.lerp(driveYaw, 0.28, focusT);
      _headEuler.set(targetPitch, targetYaw, 0, 'YXZ');
      _headQuat.setFromEuler(_headEuler);
      camera.up.copy(_up);
      camera.quaternion.copy(frame.quaternion).multiply(_headQuat);

      if (camera instanceof THREE.PerspectiveCamera) {
        const driveFov = (activeVehicleCfg.isBike ? 70 : 74) + Math.min(3.5, frame.speedMs * 0.11);
        const targetFov = THREE.MathUtils.lerp(driveFov, 46, focusT);
        if (Math.abs(camera.fov - targetFov) > 0.08) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-8 * dt));
          camera.updateProjectionMatrix();
        }
      }

      // Live Rear-View Mirror RenderTarget scaled cleanly by 5-tier Graphics Preset
      const gfxPreset = getGraphicsPreset(state.graphicsQuality);
      const useMirror = !isSoftwareGl && gfxPreset.mirrorEnabled && !activeVehicleCfg.isBike;
      if (useMirror) {
        if (!mirrorBoundRef.current) {
          jeepRef.current?.setRearMirrorTexture(mirrorRT.texture);
          mirrorBoundRef.current = true;
        }
        const mirrorEveryN = Math.max(1, gfxPreset.mirrorUpdateEveryNFrames);
        mirrorFrameCountRef.current = (mirrorFrameCountRef.current + 1) % mirrorEveryN;
        if (mirrorFrameCountRef.current === 0) {
          _mirrorPos.set(0, 1.26, 2.02).applyQuaternion(frame.quaternion).add(frame.position);
          _mirrorTarget.set(0, 1.04, 24).applyQuaternion(frame.quaternion).add(frame.position);
          mirrorCam.position.copy(_mirrorPos);
          mirrorCam.up.copy(_up);
          mirrorCam.lookAt(_mirrorTarget);

          const prevRT = gl.getRenderTarget();
          gl.setRenderTarget(mirrorRT);
          gl.render(scene, mirrorCam);
          gl.setRenderTarget(prevRT);
        }
      } else if (mirrorBoundRef.current) {
        jeepRef.current?.setRearMirrorTexture(null);
        mirrorBoundRef.current = false;
      }
    } else if (state.cameraMode === 'rear_cam') {
      // CAMERA 3: FUNCTIONAL REAR BACKUP CAMERA (tailgate mounted wide-angle reverse lens)
      const activeVehicleCfg = getVehicleConfigById(state.activeVehicleId);
      const [rx, ry, rz] = activeVehicleCfg.rearCamOffset;
      _localEye.set(rx, ry, rz);
      _camDesired.copy(_localEye).applyQuaternion(frame.quaternion).add(frame.position);
      camera.position.copy(_camDesired);

      // Look backward (+Z in vehicle local space) with slight downward tilt toward bumper/ground
      _localLook.set(rx, Math.max(0.15, ry - 0.88), rz + 6.5);
      _camLookAt.copy(_localLook).applyQuaternion(frame.quaternion).add(frame.position);
      camera.up.copy(_up);
      camera.lookAt(_camLookAt);

      if (camera instanceof THREE.PerspectiveCamera) {
        const targetFov = 88;
        if (Math.abs(camera.fov - targetFov) > 0.1) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-10 * dt));
          camera.updateProjectionMatrix();
        }
      }
    } else {
      // CAMERA 2: THIRD-PERSON VEHICLE VIEW (complete exterior view, smooth follow, zoom & orbit glance)
      camera.up.copy(_defaultUp);
      const orb = chaseOrbitRef.current;
      if (!orb.dragging) {
        orb.idleSec += dt;
        if (orb.idleSec > 2.4 && frame.speedMs > 1.5) {
          const recenter = 1 - Math.exp(-3.0 * dt);
          orb.yawOffset = THREE.MathUtils.lerp(orb.yawOffset, 0, recenter);
          orb.pitchOffset = THREE.MathUtils.lerp(orb.pitchOffset, 0, recenter);
        }
      }

      const flatLen = Math.hypot(_forward.x, _forward.z) || 1;
      const baseYaw = Math.atan2(_forward.x / flatLen, _forward.z / flatLen);
      const orbitYaw = baseYaw + Math.PI + orb.yawOffset;

      const steerTarget = -frame.telemetry.steering * Math.min(1, frame.speedMs / 6 + 0.35);
      camDyn.steerLead = THREE.MathUtils.lerp(camDyn.steerLead, steerTarget, 1 - Math.exp(-4.5 * dt));

      const accelTarget = THREE.MathUtils.clamp(frame.longitudinalAccelMs2 * 0.1, -0.75, 1.05);
      camDyn.accelOffset = THREE.MathUtils.lerp(
        camDyn.accelOffset,
        accelTarget,
        1 - Math.exp(-5.0 * dt)
      );

      const speedPull = Math.min(1.35, frame.speedMs * 0.055);
      const baseDist = state.chaseZoom + speedPull + camDyn.accelOffset;
      const pitchAngle = THREE.MathUtils.clamp(0.28 + orb.pitchOffset, 0.08, 1.02);
      const horizR = Math.cos(pitchAngle) * baseDist;
      const vertY = Math.sin(pitchAngle) * baseDist + 1.05;

      const rightX = -_forward.z / flatLen;
      const rightZ = _forward.x / flatLen;
      const lateralSwing = Math.abs(orb.yawOffset) < 0.05 ? camDyn.steerLead * 1.05 : 0;

      _camPivot.set(frame.position.x, frame.position.y + 1.28, frame.position.z);
      _camDesired.set(
        frame.position.x + Math.sin(orbitYaw) * horizR - rightX * lateralSwing,
        frame.position.y + vertY,
        frame.position.z + Math.cos(orbitYaw) * horizR - rightZ * lateralSwing
      );

      _rayDir.copy(_camDesired).sub(_camPivot);
      const desiredRayLen = _rayDir.length();
      let safeDist = desiredRayLen;

      if (desiredRayLen > 0.5) {
        _rayDir.divideScalar(desiredRayLen);
        const hitToi = simRef.current.castCameraRay(_camPivot, _rayDir, desiredRayLen);
        if (hitToi !== null && hitToi < desiredRayLen) {
          safeDist = Math.max(2.4, hitToi - 0.55);
        }
      }

      const colLambda = safeDist < camDyn.collisionDist ? 18 : 5.5;
      camDyn.collisionDist = THREE.MathUtils.lerp(
        camDyn.collisionDist,
        safeDist,
        1 - Math.exp(-colLambda * dt)
      );

      _camDesired.copy(_camPivot).addScaledVector(_rayDir, Math.min(desiredRayLen, camDyn.collisionDist));
      const minCamY =
        getKeralaContinuousTerrainHeight(
          worldOrigin.x + _camDesired.x,
          worldOrigin.z + _camDesired.z,
          worldOrigin.elevationBaseOffsetM
        ) + 1.15;
      if (_camDesired.y < minCamY) _camDesired.y = minCamY;

      camera.position.lerp(_camDesired, 1 - Math.exp(-8.5 * dt));

      const lookLeadScale = Math.abs(orb.yawOffset) < 0.05 ? 1 : 0;
      const lookLeadX = rightX * camDyn.steerLead * 1.25 * lookLeadScale;
      const lookLeadZ = rightZ * camDyn.steerLead * 1.25 * lookLeadScale;
      _camLookAt.set(
        frame.position.x + (_forward.x / flatLen) * 2.2 * lookLeadScale + lookLeadX,
        frame.position.y + 1.02,
        frame.position.z + (_forward.z / flatLen) * 2.2 * lookLeadScale + lookLeadZ
      );
      _smoothLookAt.lerp(_camLookAt, 1 - Math.exp(-11 * dt));
      camera.lookAt(_smoothLookAt);

      if (camera instanceof THREE.PerspectiveCamera) {
        const targetFov =
          56 + Math.min(8.5, frame.speedMs * 0.3) + Math.max(0, camDyn.accelOffset) * 2.4;
        if (Math.abs(camera.fov - targetFov) > 0.05) {
          camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-4.5 * dt));
          camera.updateProjectionMatrix();
        }
      }
    }

    // 6. Update procedural Web Audio engine + In-Cabin Stereo Music Player
    const avgSlip =
      (frame.wheels[0].slipRatio +
        frame.wheels[1].slipRatio +
        frame.wheels[2].slipRatio +
        frame.wheels[3].slipRatio) *
      0.25;

    const engineActive =
      frame.telemetry.engineStatus === 'running' ||
      frame.telemetry.engineStatus === 'idle' ||
      frame.telemetry.engineStatus === 'starting';
    const inCockpit = state.cameraMode === 'cockpit';

    // 5B. Step realistic electric power-window glass animation (~1.05s travel) + motor SFX
    const wa = winAnimRef.current;
    if (state.leftWindowTarget !== wa.prevLeftTarget) {
      wa.prevLeftTarget = state.leftWindowTarget;
      soundEngine.playWindowMotor(state.leftWindowTarget > 0.5);
    }
    if (state.rightWindowTarget !== wa.prevRightTarget) {
      wa.prevRightTarget = state.rightWindowTarget;
      soundEngine.playWindowMotor(state.rightWindowTarget > 0.5);
    }
    const winStep = dt * 0.95;
    if (wa.left < state.leftWindowTarget) wa.left = Math.min(state.leftWindowTarget, wa.left + winStep);
    else if (wa.left > state.leftWindowTarget) wa.left = Math.max(state.leftWindowTarget, wa.left - winStep);
    if (wa.right < state.rightWindowTarget) wa.right = Math.min(state.rightWindowTarget, wa.right + winStep);
    else if (wa.right > state.rightWindowTarget) wa.right = Math.max(state.rightWindowTarget, wa.right - winStep);
    state.setWindowPositions(wa.left, wa.right);

    // Compute acoustic proximity to Western Ghats waterfall, monsoon creek & village square
    let riverWaterfallProximity = 0;
    let villageProximity = 0.25;
    if (inMud01Origin) {
      const wfDist = Math.hypot(
        frame.position.x - WATERFALL_ANCHOR[0],
        frame.position.z - WATERFALL_ANCHOR[2]
      );
      const wfProx = Math.max(0, 1 - wfDist / 72);
      const creekDist = Math.abs(frame.position.z - -102);
      const creekProx = Math.max(0, 1 - creekDist / 42) * 0.65;
      riverWaterfallProximity = Math.max(wfProx, creekProx);
      const vilDist = Math.hypot(frame.position.x, frame.position.z + 8);
      villageProximity = Math.max(0, 1 - vilDist / 95);
    }

    soundEngine.update({
      rpm: frame.telemetry.rpm,
      maxRpm: frame.telemetry.maxRpm,
      throttle: Math.max(frame.telemetry.throttle, frame.telemetry.reverse),
      speedKmh: frame.telemetry.speedKmh,
      surface: frame.telemetry.dominantSurface,
      slipRatio: avgSlip,
      mudSinkage: frame.telemetry.mudSinkage,
      weather: state.weather,
      rainIntensity: weatherRuntime.rainIntensity,
      windStrength: weatherRuntime.windStrength,
      timeOfDay: state.timeOfDay,
      riverWaterfallProximity,
      villageProximity,
      engineActive,
      inCockpit,
      wiperSpeed: jeepOut.wiperSpeed,
      waterDepthM: frame.telemetry.waterDepthM,
      windowOpenFactor: Math.max(wa.left, wa.right),
    });

    // 5C. Auto-activate Rear Camera on Reverse Gear (-1) and smoothly restore when shifting out
    const curGear = frame.telemetry.gear;
    if (curGear === -1 && prevGearRef.current !== -1) {
      state.engageAutoReverseCamera();
    } else if (curGear !== -1 && prevGearRef.current === -1) {
      state.restoreCameraAfterReverse();
    }
    prevGearRef.current = curGear;

    // Keep music playing seamlessly across cockpit, chase & rear camera views
    cabinMusicPlayer.syncState({
      playing: state.musicPlaying,
      trackIndex: state.musicTrackIndex,
      volume: state.musicVolume,
      muted: state.audioMuted,
      inCockpit,
      customTracks: state.customTracks,
    });

    // 7. Throttled HUD telemetry sync (~20Hz), Landmark discovery & Fuel/Garage Service Zones
    hudTimerRef.current += dt;
    if (hudTimerRef.current >= 0.05) {
      hudTimerRef.current = 0;

      state.updateTelemetry({
        ...frame.telemetry,
        position: [...frame.telemetry.position] as [number, number, number],
        wheels: frame.telemetry.wheels.map((w) => ({ ...w })) as typeof frame.telemetry.wheels,
        components: {
          ...frame.telemetry.components,
          headlights: { ...frame.telemetry.components.headlights },
          suspension: [...frame.telemetry.components.suspension] as [number, number, number, number],
          tyres: frame.telemetry.components.tyres.map((t) => ({ ...t })) as typeof frame.telemetry.components.tyres,
        },
        warnings: { ...frame.telemetry.warnings },
        cargo: { ...frame.telemetry.cargo },
        winch: {
          ...frame.telemetry.winch,
          anchorPos: frame.telemetry.winch.anchorPos
            ? ([...frame.telemetry.winch.anchorPos] as [number, number, number])
            : null,
          vehicleAttachPos: [...frame.telemetry.winch.vehicleAttachPos] as [number, number, number],
          nearestAnchorPos: frame.telemetry.winch.nearestAnchorPos
            ? ([...frame.telemetry.winch.nearestAnchorPos] as [number, number, number])
            : null,
        },
      });

      const px = frame.position.x;
      const pz = frame.position.z;

      // Phase 16: Live Continuous Kerala District, Road, Elevation & Coordinate Telemetry (~4Hz)
      geoTickRef.current = (geoTickRef.current + 1) % 5;
      if (geoTickRef.current === 0 && simRef.current) {
        const globalPos = simRef.current.getContinuousWorldXZ();
        const { lat, lon } = keralaWorldXZToLatLon(globalPos.x, globalPos.z);
        const insideMud = isInsideMud01Core(globalPos.x, globalPos.z);
        const dist = findKeralaDistrictAtWorldXZ(globalPos.x, globalPos.z);
        const biomeCfg = BIOME_VISUAL_CONFIGS[dist.biomeProfile];
        const nearRoad = insideMud
          ? null
          : findNearestRoadAtWorldXZ(globalPos.x, globalPos.z, 55);
        const roadLabel = insideMud
          ? 'MUD-01 Village Valley'
          : nearRoad
            ? nearRoad.edge.ref && nearRoad.edge.name
              ? `${nearRoad.edge.ref} · ${nearRoad.edge.name}`
              : nearRoad.edge.ref || nearRoad.edge.name || `Kerala ${nearRoad.edge.highway.toUpperCase()} Road`
            : `${dist.name} Off-Road Terrain`;

        state.updateKeralaGeoTelemetry({
          lat,
          lon,
          worldX: globalPos.x,
          worldZ: globalPos.z,
          districtId: dist.id,
          districtName: dist.name,
          biomeLabel: biomeCfg.label,
          roadLabel,
          elevationAslM: getKeralaRealElevationASL(globalPos.x, globalPos.z),
          insideMud01: insideMud,
          loadedPhysicsChunks: simRef.current.getLoadedChunkColliderCount(),
        });
      }

      if (inMud01Origin) {
        // Traffic signal approach & real red-light violation enforcement
        const prevPt = prevTrafficPosRef.current ?? { x: px, z: pz };
        const sigCheck = checkPlayerTrafficSignal(
          prevPt.x,
          prevPt.z,
          px,
          pz,
          _forward.x,
          _forward.z,
          frame.telemetry.speedKmh,
          evaluatedSignals,
          redLightCooldownRef.current,
          elapsed
        );
        prevTrafficPosRef.current = { x: px, z: pz };
        state.setNearestSignal(sigCheck.approach);
        if (sigCheck.violation.violated && sigCheck.violation.signal) {
          const violatedSig = sigCheck.violation.signal;
          state.issueTrafficFine(violatedSig.id, violatedSig.name, violatedSig.fineInr);
        }

        // Toll Plaza approach, payment prompt & auto-lowering physical barrier after passing
        const vehicleCfg = getVehicleConfigById(state.activeVehicleId);
        const tollEval = evaluateTollPlazaProximity(
          px,
          pz,
          vehicleCfg.category,
          state.tollBarriersOpen
        );
        state.setNearbyToll(tollEval.proximity);
        for (const closePlazaId of tollEval.plazasToAutoClose) {
          state.setTollBarrierOpen(closePlazaId, false);
          simRef.current?.setTollBarrierOpen(closePlazaId, false);
        }

        // Phase 15: Physical 3D Toll QR Board Detection & Safe Driving Mode Scanner Progress
        const detectedQr = evaluateTollQrDetection({
          playerPos: [px, frame.position.y, pz],
          playerForward: [_forward.x, _forward.y, _forward.z],
          playerRight: [_right.x, _right.y, _right.z],
          speedKmh: frame.telemetry.speedKmh,
          rightWindowOpen: wa.right,
          vehicleCategory: vehicleCfg.category,
          barrierOpenMap: state.tollBarriersOpen,
          paidReceipts: state.paidTollPassReceipts,
        });

        const qrSt = qrScanRef.current;
        const phoneScannerActive =
          state.phoneState === 'active' && state.phoneMode === 'qr_scanner';
        const safeBlocked = phoneScannerActive && frame.telemetry.speedKmh > 8.5;

        if (
          phoneScannerActive &&
          !safeBlocked &&
          detectedQr &&
          detectedQr.windowOpenEnough &&
          detectedQr.vehicleStopped &&
          !detectedQr.alreadyPaid
        ) {
          // Real proximity + alignment scan rate (~1.1s clean lock-on)
          const scanRate = 75 + detectedQr.alignmentScore * 40;
          qrSt.progress = Math.min(100, qrSt.progress + scanRate * 0.05);
          const key = `${detectedQr.plazaId}:${detectedQr.qrCode}`;
          if (qrSt.progress >= 100 && qrSt.chirpedBoardKey !== key) {
            qrSt.chirpedBoardKey = key;
            soundEngine.playQrScanChirp();
          }
        } else if (!detectedQr || !phoneScannerActive || safeBlocked) {
          qrSt.progress = Math.max(0, qrSt.progress - 120 * 0.05);
          if (!detectedQr) qrSt.chirpedBoardKey = '';
        }
        state.setQrScanState(detectedQr, Math.round(qrSt.progress), safeBlocked);

        // Kerala Grameen ATM proximity detection
        const nearAtm = Math.hypot(px - ATM_LOCATION.x, pz - ATM_LOCATION.z) <= ATM_LOCATION.radius;
        if (state.nearAtmZone !== nearAtm) {
          state.setNearAtmZone(nearAtm);
        }

        // Active Cargo Mission pickup loading, mud tracking & delivery completion
        const missionRt = state.career.activeMission;
        if (missionRt) {
          const mDef = getMissionById(missionRt.missionId);
          if (mDef) {
            const mudDelta = mudAccumRef.current;
            mudAccumRef.current = 0;
            state.updateActiveMissionProgress(0.05, mudDelta, frame.telemetry.cargo.conditionPct);

            if (!missionRt.cargoLoaded) {
              const distPickup = Math.hypot(px - mDef.pickup.x, pz - mDef.pickup.z);
              if (distPickup <= mDef.pickup.radius && frame.telemetry.speedKmh < 18) {
                state.markActiveMissionLoaded();
              }
            } else {
              const distDelivery = Math.hypot(px - mDef.delivery.x, pz - mDef.delivery.z);
              if (distDelivery <= mDef.delivery.radius && frame.telemetry.speedKmh < 18) {
                state.completeActiveMission();
                simRef.current?.setCargoLoad(false, null, 0, false, 100);
              }
            }
          }
        } else {
          mudAccumRef.current = 0;
        }

        // Service station proximity detection
        const distFuel = Math.hypot(px - propsLayout.fuelStation.x, pz - propsLayout.fuelStation.z);
        const distGarage = Math.hypot(px - propsLayout.repairGarage.x, pz - propsLayout.repairGarage.z);
        const nextZone: 'none' | 'fuel' | 'garage' =
          distFuel < 10.5 ? 'fuel' : distGarage < 10.5 ? 'garage' : 'none';
        if (state.serviceZoneHint !== nextZone) {
          state.setServiceZoneHint(nextZone);
        }

        for (const lm of MUD01_LANDMARKS) {
          if (state.discoveredLandmarks.includes(lm.id)) continue;
          if (Math.hypot(px - lm.x, pz - lm.z) <= lm.radius) {
            state.markLandmarkDiscovered({
              id: lm.id,
              name: lm.name,
              description: lm.description,
            });
          }
        }
      } else {
        // Outside MUD-01 hub: clear MUD-01-only proximity indicators cleanly
        if (state.nearestSignal) state.setNearestSignal(null);
        if (state.nearbyToll) state.setNearbyToll(null);
        if (state.nearAtmZone) state.setNearAtmZone(false);
        if (state.serviceZoneHint !== 'none') state.setServiceZoneHint('none');
      }

      // Phase 17: Publish validated local vehicle pose, lights, indicators, horn & damage to multiplayer server
      if (simRef.current && useMultiplayerStore.getState().currentRoom) {
        const globalPos = simRef.current.getContinuousWorldXZ();
        const comps = frame.telemetry.components;
        const avgHealth =
          (comps.engine + comps.radiator + comps.transmission + comps.body + comps.brakes) / 5;
        const damagePct = Math.max(0, Math.min(100, Math.round(100 - avgHealth)));
        multiplayerClient.sendVehicleState({
          worldX: globalPos.x,
          y: frame.position.y,
          worldZ: globalPos.z,
          qx: frame.quaternion.x,
          qy: frame.quaternion.y,
          qz: frame.quaternion.z,
          qw: frame.quaternion.w,
          vx: frame.linearVelocity.x,
          vy: frame.linearVelocity.y,
          vz: frame.linearVelocity.z,
          speedKmh: frame.telemetry.speedKmh,
          steering: frame.telemetry.steering,
          throttle: frame.telemetry.throttle,
          brake: frame.telemetry.brake,
          gear: frame.telemetry.gear,
          headlightsOn: state.headlightsOn,
          highBeamOn: state.highBeamOn,
          indicators: state.indicators,
          hornActive: state.hornActive,
          damagePct,
          districtId: state.keralaGeoTelemetry.districtId,
        });
      }
    }
  });

  return (
    <>
      <JeepModel ref={jeepRef} />
      <TireTrackSystem ref={tireTracksRef} />
      <WinchAndRecoveryVisuals ref={winchVisualsRef} />
      <TrafficAndNpcSystem ref={trafficVisualsRef} />
    </>
  );
}

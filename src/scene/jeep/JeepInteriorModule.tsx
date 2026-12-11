import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import type { VehicleTelemetry } from '../../types/game';
import {
  createInteriorLeatherTexture,
  createRubberMatTexture,
} from '../../world/textures';
import { BUILTIN_RADIO_TRACKS, cabinMusicPlayer } from '../../audio/musicPlayer';
import { InstrumentClusterCanvas } from './InstrumentClusterCanvas';
import { CabinStereoCanvas } from './CabinStereoCanvas';
import { DriverRigModule, type DriverRigHandle } from './DriverRigModule';
import { useGameStore } from '../../store/useGameStore';
import { YoutubeDashboardPlayer } from '../../ui/YoutubeDashboardPlayer';

// Exact cockpit-space gear lever pivot (positioned cleanly below the floating center infotainment screen)
const GEAR_BASE_POS = new THREE.Vector3(0.01, 0.49, -0.09);
const _gearEuler = new THREE.Euler(0, 0, 0, 'XYZ');
const _gearKnobWorld = new THREE.Vector3();

export interface JeepInteriorHandle {
  syncTelemetry: (params: {
    telemetry: VehicleTelemetry;
    odometerKm: number;
    interiorLightOn: boolean;
    seatBeltOn: boolean;
    musicPlaying: boolean;
    musicVolume: number;
    audioMuted: boolean;
    dt: number;
  }) => void;
  setRearMirrorTexture: (tex: THREE.Texture | null) => void;
}

/**
 * H-pattern manual gear lever angular offsets (pitch X, lateral roll Z).
 */
function getGearGateAngles(gear: number): [number, number] {
  switch (gear) {
    case -1:
      return [0.22, -0.21]; // Reverse (right-back)
    case 0:
      return [0, 0]; // Neutral
    case 1:
      return [-0.22, 0.19]; // 1st (left-forward)
    case 2:
      return [0.22, 0.19]; // 2nd (left-back)
    case 3:
      return [-0.22, 0]; // 3rd (center-forward)
    case 4:
      return [0.22, 0]; // 4th (center-back)
    case 5:
    default:
      return [-0.22, -0.19]; // 5th (right-forward)
  }
}

/**
 * Physical 3-phase H-pattern lever trajectory during a real transmission shift:
 *   Phase 1 (0.00..0.40): pull out of old gate into Neutral center bar
 *   Phase 2 (0.40..0.60): slide laterally across Neutral cross-gate
 *   Phase 3 (0.60..1.00): push firmly into target gear gate
 */
function getHPatternLeverAngles(telemetry: VehicleTelemetry): [number, number] {
  if (!telemetry.isShifting) {
    return getGearGateAngles(telemetry.gear);
  }
  const [fromPitch, fromRoll] = getGearGateAngles(telemetry.shiftFromGear);
  const [toPitch, toRoll] = getGearGateAngles(telemetry.shiftTargetGear);
  const p = THREE.MathUtils.clamp(telemetry.shiftProgress, 0, 1);

  if (p < 0.4) {
    const t = THREE.MathUtils.smoothstep(p / 0.4, 0, 1);
    return [THREE.MathUtils.lerp(fromPitch, 0, t), fromRoll];
  }
  if (p < 0.6) {
    const t = THREE.MathUtils.smoothstep((p - 0.4) / 0.2, 0, 1);
    return [0, THREE.MathUtils.lerp(fromRoll, toRoll, t)];
  }
  const t = THREE.MathUtils.smoothstep((p - 0.6) / 0.4, 0, 1);
  return [THREE.MathUtils.lerp(0, toPitch, t), toRoll];
}

/**
 * Redesigned Realistic Off-Road Truck & 4x4 Driver Cabin (Right-Hand Drive, Driver at x = +0.36):
 * Geometrically calibrated to Driver Cockpit Camera [0.36, 1.06, 0.44] (FOV 68°, pitch -8°) so the
 * player simultaneously sees:
 *  - Complete circular 3-spoke steering wheel (12 o'clock to 6 o'clock!) & steering column
 *  - Live backlit 1024x384 Instrument Cluster (Speed, RPM, Gear, Fuel, Coolant, Oil, Seat Belt)
 *  - Complete H-pattern 5-Speed+R Gear Lever (gate bezel, boot, chrome shaft & knob) + 4x4 Transfer Lever
 *  - Live 512x192 In-Dash Stereo / Music Player Head Unit with real animated EQ visualizer
 *  - Articulated 3D Driver Arms, Gloved Hands, Torso, Interactive 3-Point Seat Belt & Foot Pedals/Boots
 *  - Live Rear-View Mirror + swaying cabin charm + wide panoramic windshield view of the road ahead!
 */
export const JeepInteriorModule = forwardRef<JeepInteriorHandle>(function JeepInteriorModule(_, ref) {
  const steeringWheelRef = useRef<THREE.Group>(null);
  const indicatorStalkRef = useRef<THREE.Group>(null);
  const wiperStalkRef = useRef<THREE.Group>(null);
  const lightKnobRef = useRef<THREE.Mesh>(null);
  const gearLeverRef = useRef<THREE.Group>(null);
  const transferLeverRef = useRef<THREE.Group>(null);
  const handbrakeRef = useRef<THREE.Group>(null);
  const clutchPedalRef = useRef<THREE.Group>(null);
  const brakePedalRef = useRef<THREE.Group>(null);
  const accelPedalRef = useRef<THREE.Group>(null);
  const domeLightRef = useRef<THREE.PointLight>(null);
  const domeBulbMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const clusterMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const stereoMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const rearMirrorMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const mirrorCharmRef = useRef<THREE.Group>(null);
  const driverRigRef = useRef<DriverRigHandle>(null);

  // Live 3D dashboard YouTube screen visibility (strictly single-instance with VehicleInfotainmentModal)
  const cameraMode = useGameStore((s) => s.cameraMode);
  const youtubeVideoId = useGameStore((s) => s.youtubeVideoId);
  const youtubeVideoTitle = useGameStore((s) => s.youtubeVideoTitle);
  const infotainmentTab = useGameStore((s) => s.infotainmentTab);
  const activePanel = useGameStore((s) => s.activePanel);
  const isPaused = useGameStore((s) => s.isPaused);
  const cockpitDashFocus = useGameStore((s) => s.cockpitDashFocus);
  const show3dYoutubeScreen = Boolean(
    youtubeVideoId &&
      cameraMode === 'cockpit' &&
      infotainmentTab === 'youtube' &&
      activePanel !== 'infotainment' &&
      !isPaused
  );

  useEffect(() => {
    return () => {
      delete document.body.dataset.dashHover;
    };
  }, []);

  const animRef = useRef({
    gearPitch: -0.22,
    gearRoll: 0.19,
    transferPitch: 0,
    handbrakeAngle: 0,
    charmSwayZ: 0,
    charmSwayX: 0,
    clusterTimer: 0,
    stereoTimer: 0,
    forceStereoRefresh: false,
  });

  const { clusterCanvas, stereoCanvas, leatherTex, matTex, materials } = useMemo(() => {
    const cluster = new InstrumentClusterCanvas();
    const stereo = new CabinStereoCanvas();
    const leather = createInteriorLeatherTexture();
    const rubberMat = createRubberMatTexture();

    return {
      clusterCanvas: cluster,
      stereoCanvas: stereo,
      leatherTex: leather,
      matTex: rubberMat,
      materials: {
        dashSoft: new THREE.MeshStandardMaterial({
          color: '#1b1f25',
          roughness: 0.84,
          metalness: 0.08,
        }),
        dashTrim: new THREE.MeshStandardMaterial({
          color: '#343b46',
          roughness: 0.42,
          metalness: 0.65,
        }),
        seatLeather: new THREE.MeshStandardMaterial({
          map: leather.map,
          bumpMap: leather.bumpMap,
          bumpScale: 0.015,
          roughness: 0.82,
          metalness: 0.06,
        }),
        seatBolster: new THREE.MeshStandardMaterial({
          color: '#181b20',
          roughness: 0.86,
          metalness: 0.06,
        }),
        beltWebbing: new THREE.MeshStandardMaterial({
          color: '#15181d',
          roughness: 0.9,
        }),
        headliner: new THREE.MeshStandardMaterial({
          color: '#2c3037',
          roughness: 0.95,
          metalness: 0.02,
        }),
        floorMat: new THREE.MeshStandardMaterial({
          map: rubberMat,
          roughness: 0.94,
        }),
        chrome: new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          roughness: 0.22,
          metalness: 0.94,
        }),
        orangeAccent: new THREE.MeshStandardMaterial({
          color: '#f97316',
          roughness: 0.4,
          metalness: 0.2,
        }),
        redButton: new THREE.MeshStandardMaterial({
          color: '#dc2626',
          roughness: 0.35,
          metalness: 0.15,
        }),
        darkRubber: new THREE.MeshStandardMaterial({
          color: '#101216',
          roughness: 0.9,
        }),
        steeringLeather: new THREE.MeshStandardMaterial({
          color: '#14171c',
          roughness: 0.72,
          metalness: 0.1,
        }),
      },
    };
  }, []);

  useEffect(() => {
    return () => {
      delete document.body.dataset.dashHover;
      document.body.style.cursor = '';
      clusterCanvas.dispose();
      stereoCanvas.dispose();
      leatherTex.map.dispose();
      leatherTex.bumpMap.dispose();
      matTex.dispose();
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [clusterCanvas, stereoCanvas, leatherTex, matTex, materials]);

  useImperativeHandle(ref, () => ({
    setRearMirrorTexture(tex: THREE.Texture | null) {
      if (rearMirrorMatRef.current) {
        rearMirrorMatRef.current.map = tex;
        rearMirrorMatRef.current.color.set(tex ? '#ffffff' : '#8ea4b5');
        rearMirrorMatRef.current.needsUpdate = true;
      }
    },
    syncTelemetry({
      telemetry,
      odometerKm,
      interiorLightOn,
      seatBeltOn,
      musicPlaying,
      musicVolume,
      audioMuted,
      dt,
    }) {
      const a = animRef.current;

      // 1. Steering wheel rotation directly driven by physics steering rack
      const wheelRad = telemetry.steeringWheelRad;
      if (steeringWheelRef.current) {
        steeringWheelRef.current.rotation.z = wheelRad;
      }

      // 2. Column stalks: Indicator, Wiper & Headlight rotary control
      if (indicatorStalkRef.current) {
        const indAngle =
          telemetry.indicators === 'left'
            ? -0.22
            : telemetry.indicators === 'right'
              ? 0.22
              : 0;
        indicatorStalkRef.current.rotation.z = THREE.MathUtils.lerp(
          indicatorStalkRef.current.rotation.z,
          indAngle,
          Math.min(1, dt * 14)
        );
      }
      if (wiperStalkRef.current) {
        const wipAngle = -telemetry.wiperMode * 0.14;
        wiperStalkRef.current.rotation.z = THREE.MathUtils.lerp(
          wiperStalkRef.current.rotation.z,
          wipAngle,
          Math.min(1, dt * 14)
        );
      }
      if (lightKnobRef.current) {
        lightKnobRef.current.rotation.x = telemetry.headlightsOn ? 0.6 : 0;
      }

      // 3. Complete 5-Speed + R Manual Gear Lever 3-Phase H-Pattern Animation
      const [targetPitch, targetRoll] = getHPatternLeverAngles(telemetry);
      const gearSmooth = telemetry.isShifting ? Math.min(1, dt * 32) : Math.min(1, dt * 18);
      a.gearPitch = THREE.MathUtils.lerp(a.gearPitch, targetPitch, gearSmooth);
      a.gearRoll = THREE.MathUtils.lerp(a.gearRoll, targetRoll, gearSmooth);
      if (gearLeverRef.current) {
        gearLeverRef.current.rotation.set(a.gearPitch, 0, a.gearRoll);
      }

      // Exact cockpit-space gear knob position for driver's left shifting hand
      _gearEuler.set(a.gearPitch, 0, a.gearRoll, 'XYZ');
      _gearKnobWorld.set(0, 0.205, 0).applyEuler(_gearEuler).add(GEAR_BASE_POS);

      // 4. 4x4 Transfer-Case Selector Lever
      const targetTransfer =
        telemetry.drivetrain === '2WD' ? -0.22 : telemetry.drivetrain === '4H' ? 0.0 : 0.24;
      a.transferPitch = THREE.MathUtils.lerp(a.transferPitch, targetTransfer, Math.min(1, dt * 12));
      if (transferLeverRef.current) {
        transferLeverRef.current.rotation.x = a.transferPitch;
      }

      // 5. Mechanical Handbrake Lever
      const targetHB = telemetry.handbrake ? 0.42 : 0.04;
      a.handbrakeAngle = THREE.MathUtils.lerp(a.handbrakeAngle, targetHB, Math.min(1, dt * 14));
      if (handbrakeRef.current) {
        handbrakeRef.current.rotation.x = a.handbrakeAngle;
      }

      // 6. Foot Pedals (Clutch, Brake, Accelerator)
      const accelInput = Math.max(telemetry.throttle, telemetry.reverse);
      if (clutchPedalRef.current) {
        clutchPedalRef.current.rotation.x = -0.28 + telemetry.clutch * 0.34;
      }
      if (brakePedalRef.current) {
        brakePedalRef.current.rotation.x = -0.28 + telemetry.brake * 0.32;
      }
      if (accelPedalRef.current) {
        accelPedalRef.current.rotation.x = -0.28 + accelInput * 0.36;
      }

      // 6b. Subtle swaying mirror charm driven by real steering & roll
      if (mirrorCharmRef.current) {
        const targetSwayZ = THREE.MathUtils.clamp(
          -telemetry.steering * Math.min(0.4, telemetry.speedKmh * 0.008) -
            THREE.MathUtils.degToRad(telemetry.rollDeg) * 0.7,
          -0.48,
          0.48
        );
        const targetSwayX = THREE.MathUtils.clamp(
          THREE.MathUtils.degToRad(telemetry.pitchDeg) * 0.5 + (telemetry.brake - telemetry.throttle) * 0.22,
          -0.38,
          0.38
        );
        a.charmSwayZ = THREE.MathUtils.lerp(a.charmSwayZ, targetSwayZ, Math.min(1, dt * 6));
        a.charmSwayX = THREE.MathUtils.lerp(a.charmSwayX, targetSwayX, Math.min(1, dt * 6));
        mirrorCharmRef.current.rotation.set(a.charmSwayX, 0, a.charmSwayZ);
      }

      // 7. Synchronize articulated 3D Driver Arms, Hands, Physical 3D Smartphone, Seat Belt & Pedal Boots
      const liveStore = useGameStore.getState();
      driverRigRef.current?.sync({
        steeringWheelRad: wheelRad,
        gearKnobPos: _gearKnobWorld,
        isShifting: telemetry.isShifting,
        shiftProgress: telemetry.shiftProgress,
        clutch: telemetry.clutch,
        brake: telemetry.brake,
        accel: accelInput,
        handbrake: telemetry.handbrake,
        seatBeltOn,
        speedKmh: telemetry.speedKmh,
        phoneState: liveStore.phoneState,
        phoneMode: liveStore.phoneMode,
        hasNearbyQr: Boolean(liveStore.detectedQrBoard || liveStore.nearbyToll),
        driverHandAction: liveStore.driverHandAction,
        onPhoneTransitionComplete: (nextState) => liveStore.setPhoneState(nextState),
        dt,
      });

      // 8. Cabin Dome Light, Instrument Cluster & Stereo Backlight
      if (domeLightRef.current) {
        domeLightRef.current.intensity = interiorLightOn ? 2.4 : 0.0;
      }
      if (domeBulbMatRef.current) {
        domeBulbMatRef.current.emissiveIntensity = interiorLightOn ? 2.8 : 0.05;
      }
      const engineLit = telemetry.engineStatus !== 'off';
      if (clusterMatRef.current) {
        clusterMatRef.current.emissiveIntensity = engineLit
          ? telemetry.headlightsOn
            ? 1.38
            : 1.05
          : 0.1;
      }
      if (stereoMatRef.current) {
        stereoMatRef.current.emissiveIntensity = engineLit ? 1.05 : 0.08;
      }

      // 9. Refresh Live 1024x384 Instrument Cluster Canvas at ~30Hz
      a.clusterTimer += dt;
      if (a.clusterTimer >= 0.033) {
        a.clusterTimer = 0;
        clusterCanvas.update(telemetry, odometerKm, seatBeltOn);
      }

      // 10. Refresh Live 1024x576 Center-Stack Interactive Smart Infotainment Display at ~20Hz (or instantly on click)
      a.stereoTimer += dt;
      if (a.stereoTimer >= 0.05 || a.forceStereoRefresh) {
        a.stereoTimer = 0;
        a.forceStereoRefresh = false;
        stereoCanvas.update({
          playing: musicPlaying,
          track: cabinMusicPlayer.getActiveTrackMeta(),
          trackIndex: liveStore.musicTrackIndex,
          volume: musicVolume,
          muted: audioMuted,
          shuffle: liveStore.musicShuffle,
          repeat: liveStore.musicRepeat,
          elapsedSec: cabinMusicPlayer.getElapsedSeconds(),
          durationSec: cabinMusicPlayer.getDurationSeconds(),
          spectrum: cabinMusicPlayer.sampleSpectrum(),
          powerOn: engineLit,
          activeTab: liveStore.infotainmentTab,
          dashFocused: liveStore.cockpitDashFocus,
          vehiclePos: telemetry.position,
          headingDeg: telemetry.headingDeg,
          speedKmh: telemetry.speedKmh,
          rpm: telemetry.rpm,
          maxRpm: telemetry.maxRpm,
          gear: telemetry.gear,
          fuelPct: telemetry.fuelPct,
          coolantTempC: telemetry.coolantTempC,
          healthPct: Math.max(0, 100 - telemetry.damagePct),
          drivetrain: telemetry.drivetrain,
          navigationTargetId: liveStore.navigationTargetId,
          youtubeVideoId: liveStore.youtubeVideoId,
          youtubeVideoTitle: liveStore.youtubeVideoTitle,
          controllerRoomCode: liveStore.controllerRoomCode,
          controllerConnected: liveStore.controllerConnected,
          controllerDeviceName: liveStore.controllerDeviceName,
          customTracks: liveStore.customTracks,
        });
      }
    },
  }));

  return (
    <group name="Jeep-Interior-Cockpit">
      {/* === 1. FLOOR PAN, RUBBER FLOOR MATS & RAISED CENTER CONSOLE / TUNNEL === */}
      <mesh position={[0, 0.13, 0.56]} material={materials.dashSoft} receiveShadow>
        <boxGeometry args={[1.48, 0.05, 2.18]} />
      </mesh>
      {[-0.38, 0.38].map((mx, i) => (
        <mesh
          key={`mat-${i}`}
          position={[mx, 0.162, -0.08]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={materials.floorMat}
        >
          <planeGeometry args={[0.48, 0.64]} />
        </mesh>
      ))}
      {/* Sculpted Commercial-Truck Center Console & Raised Transmission Tunnel */}
      <mesh position={[0, 0.34, 0.2]} material={materials.dashSoft}>
        <boxGeometry args={[0.31, 0.4, 1.44]} />
      </mesh>
      {/* Brushed Metallic Console Top Trim Plate */}
      <mesh position={[0, 0.545, -0.02]} material={materials.seatBolster}>
        <boxGeometry args={[0.28, 0.02, 0.56]} />
      </mesh>
      {/* Center Console Armrest Cubby Box between seats */}
      <mesh position={[0, 0.5, 0.54]} material={materials.seatBolster}>
        <boxGeometry args={[0.25, 0.22, 0.44]} />
      </mesh>
      <mesh position={[0, 0.62, 0.54]} material={materials.seatLeather}>
        <boxGeometry args={[0.24, 0.04, 0.42]} />
      </mesh>

      {/* === 2. SLIM COMMERCIAL DASHBOARD, LIVE INSTRUMENT CLUSTER & LIVE CABIN STEREO === */}
      <group name="Dashboard" position={[0, 0.63, -0.37]}>
        {/* Lower Firewall Knee Bolster */}
        <mesh position={[0, -0.17, -0.06]} material={materials.darkRubber}>
          <boxGeometry args={[1.46, 0.32, 0.12]} />
        </mesh>
        {/* Main Upper Padded Dashboard Shelf (compact profile so road & windshield stay wide open!) */}
        <mesh position={[0, 0.085, 0.02]} material={materials.dashSoft}>
          <boxGeometry args={[1.46, 0.13, 0.3]} />
        </mesh>
        {/* Brushed Metallic Trim Accent Strip */}
        <mesh position={[0, 0.03, 0.174]} material={materials.dashTrim}>
          <boxGeometry args={[1.42, 0.036, 0.014]} />
        </mesh>
        {/* Lower Dash Fascia & Passenger Glovebox */}
        <mesh position={[0, -0.05, 0.03]} material={materials.dashSoft}>
          <boxGeometry args={[1.44, 0.15, 0.26]} />
        </mesh>
        <mesh position={[-0.41, -0.05, 0.165]} material={materials.seatBolster}>
          <boxGeometry args={[0.46, 0.11, 0.015]} />
        </mesh>

        {/* Heavy-Duty Passenger Off-Road Grab Handle */}
        <group position={[-0.41, 0.09, 0.19]}>
          <mesh rotation={[0, 0, Math.PI / 2]} material={materials.dashTrim}>
            <cylinderGeometry args={[0.016, 0.016, 0.4, 10]} />
          </mesh>
          {[-0.18, 0.18].map((gx, i) => (
            <mesh
              key={`gh-${i}`}
              position={[gx, 0, -0.025]}
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.darkRubber}
            >
              <cylinderGeometry args={[0.018, 0.02, 0.05, 8]} />
            </mesh>
          ))}
        </group>

        {/* Circular Air Conditioning Vents */}
        {[-0.6, -0.19, 0.13, 0.62].map((vx, i) => (
          <group key={`vent-${i}`} position={[vx, 0.075, 0.175]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.dashTrim}>
              <torusGeometry args={[0.034, 0.006, 8, 16]} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.darkRubber}>
              <cylinderGeometry args={[0.03, 0.03, 0.012, 12]} />
            </mesh>
          </group>
        ))}

        {/* DRIVER INSTRUMENT BINNACLE HOOD (RHD x = +0.36, framed cleanly through top of steering wheel!) */}
        <group position={[0.36, 0.21, 0.04]}>
          {/* Anti-glare binnacle cowl hood */}
          <mesh position={[0, 0.098, 0.02]} material={materials.seatBolster}>
            <boxGeometry args={[0.46, 0.026, 0.24]} />
          </mesh>
          {[-0.22, 0.22].map((sx, i) => (
            <mesh key={`bside-${i}`} position={[sx, 0.015, 0.02]} material={materials.seatBolster}>
              <boxGeometry args={[0.024, 0.175, 0.23]} />
            </mesh>
          ))}
          {/* Live Backlit 1024x384 High-Contrast OLED Instrument Cluster Display */}
          <mesh position={[0, 0.018, 0.058]} rotation={[-0.14, 0, 0]}>
            <planeGeometry args={[0.42, 0.158]} />
            <meshStandardMaterial
              ref={clusterMatRef}
              map={clusterCanvas.texture}
              emissiveMap={clusterCanvas.texture}
              emissive="#ffffff"
              emissiveIntensity={1.08}
              roughness={0.18}
              metalness={0.05}
            />
          </mesh>
        </group>

        {/* FLOATING WIDE 16:9 INTERACTIVE SMART INFOTAINMENT TOUCHSCREEN (angled cleanly toward RHD driver, 100% clear of gear lever & binnacle!) */}
        <group position={[-0.07, 0.215, 0.155]} rotation={[-0.04, 0.28, 0]}>
          {/* Mounting pedestal stalk into top dash */}
          <mesh position={[0, -0.125, -0.025]} material={materials.darkRubber}>
            <boxGeometry args={[0.14, 0.06, 0.05]} />
          </mesh>
          {/* Sleek Matte-Black Tablet Surround Bezel */}
          <mesh material={materials.seatBolster}>
            <boxGeometry args={[0.382, 0.228, 0.022]} />
          </mesh>
          {/* Thin Brushed Metallic Outer Edge Trim */}
          <mesh position={[0, 0, -0.002]} material={materials.dashTrim}>
            <boxGeometry args={[0.388, 0.234, 0.014]} />
          </mesh>
          {/* Live Interactive 1024x576 MUDLANDS OS Touchscreen (Direct UV Raycast Clicks!) */}
          <mesh
            position={[0, 0, 0.013]}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.dataset.dashHover = '1';
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              delete document.body.dataset.dashHover;
              document.body.style.cursor = '';
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              if (e.uv) {
                stereoCanvas.handleUvClick(e.uv.x, e.uv.y);
                animRef.current.forceStereoRefresh = true;
              }
            }}
          >
            <planeGeometry args={[0.36, 0.203]} />
            <meshStandardMaterial
              ref={stereoMatRef}
              map={stereoCanvas.texture}
              emissiveMap={stereoCanvas.texture}
              emissive="#ffffff"
              emissiveIntensity={1.08}
              roughness={0.14}
              metalness={0.04}
            />
          </mesh>

          {/* Physical 3D Dashboard Embedded YouTube 16:9 Display (480x270 @ distanceFactor 0.30 = 0.36 x 0.2025 m) */}
          {show3dYoutubeScreen && youtubeVideoId && (
            <Html
              transform
              distanceFactor={0.3}
              position={[0, 0, 0.0155]}
              zIndexRange={[15, 1]}
              style={{ pointerEvents: 'auto' }}
            >
              <YoutubeDashboardPlayer
                videoId={youtubeVideoId}
                title={youtubeVideoTitle}
                variant="dashboard3d"
                dashFocused={cockpitDashFocus}
                onFocusToggle={() => useGameStore.getState().toggleCockpitDashFocus()}
                onExpand={() => useGameStore.getState().openInfotainment('youtube')}
              />
            </Html>
          )}
        </group>

        {/* LOWER CENTER STACK: PHYSICAL STEREO ROTARY KNOBS, HVAC CLIMATE DIALS & ROCKER SWITCHES */}
        <group position={[-0.05, 0.02, 0.168]} rotation={[0, 0.14, 0]}>
          <mesh material={materials.seatBolster}>
            <boxGeometry args={[0.32, 0.14, 0.028]} />
          </mesh>
          {/* Left Rotary Knob (Mute/Volume) & Right Rotary Knob (Next Track) */}
          <mesh
            position={[-0.12, 0.02, 0.02]}
            rotation={[Math.PI / 2, 0, 0]}
            material={materials.chrome}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              const s = useGameStore.getState();
              s.setAudioMuted(!s.audioMuted);
              animRef.current.forceStereoRefresh = true;
            }}
          >
            <cylinderGeometry args={[0.014, 0.016, 0.018, 12]} />
          </mesh>
          <mesh
            position={[0.12, 0.02, 0.02]}
            rotation={[Math.PI / 2, 0, 0]}
            material={materials.chrome}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              const s = useGameStore.getState();
              s.nextMusicTrack(BUILTIN_RADIO_TRACKS.length + s.customTracks.length);
              animRef.current.forceStereoRefresh = true;
            }}
          >
            <cylinderGeometry args={[0.014, 0.016, 0.018, 12]} />
          </mesh>
          {/* 3 Tactile HVAC Climate Dials */}
          {[-0.062, 0, 0.062].map((kx, i) => (
            <mesh
              key={`hvac-${i}`}
              position={[kx, 0.018, 0.02]}
              rotation={[Math.PI / 2, 0, 0]}
              material={materials.dashTrim}
            >
              <cylinderGeometry args={[0.016, 0.018, 0.018, 12]} />
            </mesh>
          ))}
          {/* 4 Illuminated Off-Road Auxiliary Rocker Switches */}
          {[-0.06, -0.02, 0.02, 0.06].map((sx, i) => (
            <mesh key={`sw-${i}`} position={[sx, -0.036, 0.018]}>
              <boxGeometry args={[0.024, 0.015, 0.014]} />
              <meshStandardMaterial
                color="#1c2026"
                emissive={i === 0 ? '#f97316' : '#38bdf8'}
                emissiveIntensity={0.65}
              />
            </mesh>
          ))}
        </group>
      </group>

      {/* === 3. STEERING COLUMN, STALKS & COMPLETE CIRCULAR 3-SPOKE STEERING WHEEL (x = +0.36) === */}
      {/* Wheel center = [0.36, 0.75+0.06, -0.24+0.17] = [0.36, 0.81, -0.07], radius 0.168m */}
      <group name="Steering-Assembly" position={[0.36, 0.75, -0.24]}>
        {/* Sculpted Steering Column Shroud extending cleanly into dashboard */}
        <mesh position={[0, 0.015, 0.035]} rotation={[1.18, 0, 0]} material={materials.seatBolster}>
          <cylinderGeometry args={[0.046, 0.056, 0.28, 14]} />
        </mesh>

        {/* Left Column Stalk: Wiper Control Stalk */}
        <group ref={wiperStalkRef} position={[-0.042, 0.04, 0.085]}>
          <mesh position={[-0.062, 0.01, 0]} rotation={[0, 0, Math.PI / 2 - 0.14]} material={materials.darkRubber}>
            <cylinderGeometry args={[0.006, 0.008, 0.125, 8]} />
          </mesh>
          <mesh position={[-0.115, 0.018, 0]} rotation={[0, 0, Math.PI / 2 - 0.14]} material={materials.dashTrim}>
            <cylinderGeometry args={[0.01, 0.009, 0.032, 8]} />
          </mesh>
        </group>

        {/* Right Column Stalk: Turn Indicator & Headlight Control Stalk */}
        <group ref={indicatorStalkRef} position={[0.042, 0.04, 0.085]}>
          <mesh position={[0.062, 0.01, 0]} rotation={[0, 0, Math.PI / 2 + 0.14]} material={materials.darkRubber}>
            <cylinderGeometry args={[0.006, 0.008, 0.125, 8]} />
          </mesh>
          <mesh
            ref={lightKnobRef}
            position={[0.118, 0.018, 0]}
            rotation={[0, 0, Math.PI / 2 + 0.14]}
            material={materials.dashTrim}
          >
            <cylinderGeometry args={[0.011, 0.01, 0.034, 8]} />
          </mesh>
        </group>

        {/* Complete Heavy-Duty Circular 3-Spoke Steering Wheel (THE ONLY STEERING WHEEL — 100% visible!) */}
        <group position={[0, 0.06, 0.17]} rotation={[0.4, 0, 0]}>
          <group ref={steeringWheelRef}>
            {/* Thick Contoured Leather-Wrapped Circular Outer Rim */}
            <mesh material={materials.steeringLeather} castShadow>
              <torusGeometry args={[0.172, 0.022, 16, 40]} />
            </mesh>
            {/* Inner satin dark-metallic ring */}
            <mesh position={[0, 0, 0.002]} material={materials.dashTrim}>
              <torusGeometry args={[0.148, 0.0038, 8, 36]} />
            </mesh>
            {/* Ergonomic 10 & 2 o'clock Contoured Thumb Grip Bolsters */}
            {[-0.166, 0.166].map((tx, i) => (
              <mesh key={`thumb-${i}`} position={[tx, 0.036, 0.006]} material={materials.seatBolster}>
                <sphereGeometry args={[0.024, 10, 10]} />
              </mesh>
            ))}
            {/* Sculpted Center Airbag / Horn Boss + Polished Silver Trim Ring */}
            <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.seatBolster}>
              <cylinderGeometry args={[0.066, 0.07, 0.042, 22]} />
            </mesh>
            <mesh position={[0, 0, 0.022]} material={materials.chrome}>
              <torusGeometry args={[0.052, 0.0038, 10, 26]} />
            </mesh>
            {/* Subtle Metallic Center Badge Plate */}
            <mesh position={[0, 0, 0.023]} rotation={[Math.PI / 2, 0, 0]} material={materials.dashTrim}>
              <cylinderGeometry args={[0.028, 0.028, 0.004, 16]} />
            </mesh>
            {/* 3 Sculpted Dark-Metallic Spokes with Multifunction Steering Control Clusters */}
            <mesh position={[-0.1, -0.016, -0.003]} rotation={[0, 0, 0.15]} material={materials.seatBolster}>
              <boxGeometry args={[0.125, 0.036, 0.018]} />
            </mesh>
            <mesh position={[0.1, -0.016, -0.003]} rotation={[0, 0, -0.15]} material={materials.seatBolster}>
              <boxGeometry args={[0.125, 0.036, 0.018]} />
            </mesh>
            {/* Subtle backlit steering wheel audio/cruise button pods on left & right spokes */}
            {[-0.095, 0.095].map((bx, i) => (
              <mesh key={`wbtn-${i}`} position={[bx, -0.014, 0.009]}>
                <boxGeometry args={[0.038, 0.022, 0.006]} />
                <meshStandardMaterial
                  color="#1e242d"
                  emissive="#94a3b8"
                  emissiveIntensity={0.28}
                  roughness={0.4}
                />
              </mesh>
            ))}
            <mesh position={[0, -0.106, -0.004]} material={materials.dashTrim}>
              <boxGeometry args={[0.042, 0.126, 0.016]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* === 4. COMPLETE VISIBLE H-PATTERN MANUAL GEAR LEVER, 4x4 TRANSFER & HANDBRAKE === */}
      <group name="Shifters-And-Handbrake">
        {/* 5-Speed + R Manual Gear Shifter mounted cleanly on console turret [0.01, 0.49, -0.09] below infotainment screen */}
        <group position={[0.01, 0.49, -0.09]}>
          {/* Brushed Chrome H-Gate Trim Bezel Plate */}
          <mesh position={[0, 0.006, 0]} material={materials.chrome}>
            <boxGeometry args={[0.135, 0.012, 0.145]} />
          </mesh>
          {/* Pleated Rubber Gear Shift Boot */}
          <mesh position={[0, 0.038, 0]} material={materials.darkRubber}>
            <cylinderGeometry args={[0.026, 0.056, 0.068, 12]} />
          </mesh>
          <mesh position={[0, 0.06, 0]} material={materials.seatBolster}>
            <torusGeometry args={[0.034, 0.009, 8, 16]} />
          </mesh>
          <group ref={gearLeverRef}>
            {/* Heavy-Duty Chrome Truck Gear Shaft */}
            <mesh position={[0, 0.105, 0]} material={materials.chrome} castShadow>
              <cylinderGeometry args={[0.0095, 0.0115, 0.185, 12]} />
            </mesh>
            {/* Ergonomic Leather-Wrapped Off-Road Shift Knob + Orange H-Pattern Cap */}
            <mesh position={[0, 0.205, 0]} material={materials.steeringLeather} castShadow>
              <sphereGeometry args={[0.03, 16, 14]} />
            </mesh>
            <mesh position={[0, 0.23, 0]} material={materials.orangeAccent}>
              <cylinderGeometry args={[0.017, 0.019, 0.008, 14]} />
            </mesh>
          </group>
        </group>

        {/* 4x4 Transfer-Case Selector Lever (2WD / 4H / 4L) */}
        <group position={[-0.1, 0.53, -0.03]}>
          <mesh position={[0, 0.03, 0]} material={materials.darkRubber}>
            <cylinderGeometry args={[0.022, 0.045, 0.06, 8]} />
          </mesh>
          <group ref={transferLeverRef}>
            <mesh position={[0, 0.095, 0]} material={materials.dashTrim}>
              <cylinderGeometry args={[0.008, 0.01, 0.17, 8]} />
            </mesh>
            <mesh position={[0, 0.188, 0]} material={materials.orangeAccent}>
              <boxGeometry args={[0.032, 0.036, 0.044]} />
            </mesh>
          </group>
        </group>

        {/* Mechanical Handbrake Lever */}
        <group position={[0.07, 0.55, 0.09]}>
          <group ref={handbrakeRef} rotation={[0.04, 0, 0]}>
            <mesh position={[0, 0.02, -0.09]} rotation={[Math.PI / 2, 0, 0]} material={materials.darkRubber}>
              <cylinderGeometry args={[0.016, 0.018, 0.22, 10]} />
            </mesh>
            <mesh position={[0, 0.02, -0.205]} rotation={[Math.PI / 2, 0, 0]} material={materials.chrome}>
              <cylinderGeometry args={[0.009, 0.009, 0.02, 8]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* === 5. THREE ANIMATED OFF-ROAD FOOT PEDALS (CLUTCH, BRAKE, ACCELERATOR) === */}
      <group name="Foot-Pedals">
        <pointLight
          position={[0.35, 0.46, -0.24]}
          color="#ffd8a8"
          intensity={0.55}
          distance={1.3}
          decay={2}
        />
        {[
          { x: 0.22, refObj: clutchPedalRef, w: 0.056, h: 0.078, key: 'clutch' },
          { x: 0.35, refObj: brakePedalRef, w: 0.072, h: 0.074, key: 'brake' },
          { x: 0.48, refObj: accelPedalRef, w: 0.05, h: 0.115, key: 'accel' },
        ].map((p) => (
          <group key={p.key} ref={p.refObj} position={[p.x, 0.42, -0.4]} rotation={[-0.28, 0, 0]}>
            <mesh position={[0, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={materials.dashTrim}>
              <cylinderGeometry args={[0.014, 0.014, 0.03, 8]} />
            </mesh>
            <mesh position={[0, -0.09, 0]} material={materials.dashTrim}>
              <boxGeometry args={[0.015, 0.18, 0.014]} />
            </mesh>
            <mesh position={[0, -0.18, 0.01]} material={materials.chrome}>
              <boxGeometry args={[p.w, p.h, 0.01]} />
            </mesh>
            {[-0.02, 0, 0.02].map((ry, idx) => (
              <mesh
                key={`grip-${idx}`}
                position={[0, -0.18 + ry, 0.017]}
                material={materials.darkRubber}
              >
                <boxGeometry args={[p.w * 0.84, 0.01, 0.008]} />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* === 6. INTERIOR DOOR PANELS, HANDLES & WINDOW CONTROLS === */}
      <group name="Door-Interiors">
        {[-1, 1].map((side) => (
          <group key={`door-int-${side}`} position={[side * 0.725, 0.46, 0.04]}>
            <mesh material={materials.seatBolster}>
              <boxGeometry args={[0.03, 0.42, 0.92]} />
            </mesh>
            <mesh position={[-side * 0.04, 0.02, 0.04]} material={materials.seatLeather}>
              <boxGeometry args={[0.065, 0.055, 0.48]} />
            </mesh>
            <mesh position={[-side * 0.025, 0.12, -0.16]} material={materials.chrome}>
              <boxGeometry args={[0.018, 0.026, 0.095]} />
            </mesh>
            <mesh position={[-side * 0.04, 0.055, -0.1]} material={materials.dashTrim}>
              <boxGeometry args={[0.032, 0.014, 0.08]} />
            </mesh>
            <mesh position={[-side * 0.03, -0.12, 0]} material={materials.darkRubber}>
              <boxGeometry args={[0.04, 0.11, 0.56]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* === 7. ROOF HEADLINER, SUN VISORS, CABIN DOME LIGHT, REAR-VIEW MIRROR & SWAYING CHARM === */}
      <group name="Roof-Interior">
        <mesh position={[0, 1.295, 0.58]} material={materials.headliner}>
          <boxGeometry args={[1.44, 0.022, 1.96]} />
        </mesh>
        {/* Overhead Commercial Cabin Storage Shelf Trim */}
        <mesh position={[0, 1.268, -0.25]} material={materials.seatBolster}>
          <boxGeometry args={[1.38, 0.028, 0.12]} />
        </mesh>
        {/* Left & Right Folded Sun Visors */}
        {[-0.36, 0.36].map((vx, i) => (
          <mesh
            key={`visor-${i}`}
            position={[vx, 1.252, -0.24]}
            rotation={[0.18, 0, 0]}
            material={materials.seatBolster}
          >
            <boxGeometry args={[0.42, 0.024, 0.13]} />
          </mesh>
        ))}
        {/* Interior Cabin Dome Light + Real PointLight */}
        <group position={[0, 1.28, 0.24]}>
          <mesh material={materials.seatBolster}>
            <boxGeometry args={[0.16, 0.02, 0.1]} />
          </mesh>
          <mesh position={[0, -0.012, 0]}>
            <boxGeometry args={[0.12, 0.01, 0.065]} />
            <meshStandardMaterial
              ref={domeBulbMatRef}
              color="#fff4db"
              emissive="#ffdfa8"
              emissiveIntensity={0.05}
              roughness={0.2}
            />
          </mesh>
          <pointLight
            ref={domeLightRef}
            position={[0, -0.08, 0]}
            color="#ffdfb0"
            intensity={0}
            distance={3.2}
            decay={2}
          />
        </group>

        {/* Wide Panoramic Overhead Rear-View Mirror (clean automotive bezel & live reflection!) */}
        <group position={[-0.02, 1.215, -0.25]} rotation={[0, -0.12, 0]}>
          <mesh position={[0, 0.055, -0.02]} rotation={[0.25, 0, 0]} material={materials.darkRubber}>
            <cylinderGeometry args={[0.01, 0.011, 0.11, 8]} />
          </mesh>
          <mesh material={materials.darkRubber}>
            <boxGeometry args={[0.35, 0.088, 0.026]} />
          </mesh>
          <mesh position={[0, 0, 0.015]}>
            <planeGeometry args={[0.326, 0.072]} />
            <meshBasicMaterial ref={rearMirrorMatRef} color="#8ea4b5" />
          </mesh>
          <group ref={mirrorCharmRef} visible={false} />
        </group>
      </group>

      {/* === 8. BOLSTERED DRIVER & PASSENGER SEATS + SEAT BELT BUCKLE RECEIVERS === */}
      {[
        { x: 0.36, side: 1, label: 'Driver-Seat' },
        { x: -0.36, side: -1, label: 'Passenger-Seat' },
      ].map((seat) => (
        <group key={seat.label} name={seat.label} position={[seat.x, 0.35, 0.52]}>
          <mesh position={[0, -0.11, 0]} material={materials.darkRubber}>
            <boxGeometry args={[0.38, 0.14, 0.42]} />
          </mesh>
          <mesh position={[0, 0.02, 0]} material={materials.seatLeather}>
            <boxGeometry args={[0.42, 0.1, 0.46]} />
          </mesh>
          {[-0.22, 0.22].map((bx, i) => (
            <mesh key={`cbol-${i}`} position={[bx, 0.05, 0]} material={materials.seatBolster}>
              <boxGeometry args={[0.06, 0.12, 0.46]} />
            </mesh>
          ))}
          <group position={[0, 0.34, 0.2]} rotation={[-0.15, 0, 0]}>
            <mesh material={materials.seatLeather}>
              <boxGeometry args={[0.4, 0.58, 0.1]} />
            </mesh>
            {[-0.21, 0.21].map((bx, i) => (
              <mesh key={`bbol-${i}`} position={[bx, -0.02, -0.02]} material={materials.seatBolster}>
                <boxGeometry args={[0.065, 0.56, 0.13]} />
              </mesh>
            ))}
            <mesh position={[0, 0.17, -0.052]} material={materials.orangeAccent}>
              <boxGeometry args={[0.28, 0.036, 0.012]} />
            </mesh>
            {[-0.065, 0.065].map((px, i) => (
              <mesh key={`hrp-${i}`} position={[px, 0.33, 0]} material={materials.chrome}>
                <cylinderGeometry args={[0.008, 0.008, 0.1, 8]} />
              </mesh>
            ))}
            <mesh position={[0, 0.42, -0.01]} material={materials.seatBolster}>
              <boxGeometry args={[0.23, 0.16, 0.095]} />
            </mesh>
          </group>

          {/* Passenger static 3-point belt (Driver's interactive animated belt lives in DriverRigModule!) */}
          {seat.side === -1 && (
            <mesh
              position={[-0.22, 0.34, 0.16]}
              rotation={[0.05, 0, -0.42]}
              material={materials.beltWebbing}
            >
              <boxGeometry args={[0.042, 0.68, 0.008]} />
            </mesh>
          )}

          {/* Console-Side Seat Belt Buckle Receiver with Red Release Button */}
          <group position={[-seat.side * 0.215, 0.14, -0.26]}>
            <mesh material={materials.darkRubber}>
              <boxGeometry args={[0.038, 0.075, 0.045]} />
            </mesh>
            <mesh position={[0, 0.038, 0]} material={materials.redButton}>
              <boxGeometry args={[0.028, 0.014, 0.03]} />
            </mesh>
          </group>
        </group>
      ))}

      {/* === 9. ARTICULATED DRIVER TORSO, INTERACTIVE SEAT BELT, ARMS, HANDS & BOOTS === */}
      <DriverRigModule ref={driverRigRef} />
    </group>
  );
});

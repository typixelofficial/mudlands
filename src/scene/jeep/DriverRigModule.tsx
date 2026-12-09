import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type {
  DriverHandActionType,
  DriverPhoneMode,
  DriverPhoneState,
} from '../../types/game';
import { DriverSmartphone3D } from './DriverSmartphone3D';

export interface DriverRigSyncParams {
  steeringWheelRad: number;
  gearKnobPos: THREE.Vector3;
  isShifting: boolean;
  shiftProgress: number;
  clutch: number;
  brake: number;
  accel: number;
  handbrake: boolean;
  seatBeltOn: boolean;
  speedKmh: number;
  phoneState: DriverPhoneState;
  phoneMode: DriverPhoneMode;
  hasNearbyQr: boolean;
  driverHandAction: { type: DriverHandActionType; ts: number };
  onPhoneTransitionComplete?: (nextState: DriverPhoneState) => void;
  dt: number;
}

export interface DriverRigHandle {
  sync: (params: DriverRigSyncParams) => void;
}

// Steering wheel geometry constants matching JeepInteriorModule EXACTLY:
const WHEEL_CENTER = new THREE.Vector3(0.36, 0.81, -0.07);
const WHEEL_TILT_EULER = new THREE.Euler(0.4, 0, 0, 'XYZ');
const WHEEL_RIM_RADIUS = 0.168;

// Shoulder anchors behind cockpit eye [0.36, 1.07, 0.50]
const LEFT_SHOULDER = new THREE.Vector3(0.17, 0.83, 0.53);
const RIGHT_SHOULDER = new THREE.Vector3(0.55, 0.83, 0.53);
const UPPER_ARM_LEN = 0.36;
const FOREARM_LEN = 0.34;

// Hip anchors on driver seat cushion
const LEFT_HIP = new THREE.Vector3(0.255, 0.43, 0.38);
const RIGHT_HIP = new THREE.Vector3(0.465, 0.43, 0.38);
const THIGH_LEN = 0.43;
const SHIN_LEN = 0.43;

// Pole vectors keep elbows naturally outside ribs and knees forward/up
const LEFT_ARM_POLE = new THREE.Vector3(-0.42, -0.78, 0.18).normalize();
const RIGHT_ARM_POLE = new THREE.Vector3(0.42, -0.78, 0.18).normalize();
const LEG_POLE = new THREE.Vector3(0, 0.94, -0.34).normalize();

// Pedal pivots matching JeepInteriorModule
const CLUTCH_PIVOT = new THREE.Vector3(0.22, 0.42, -0.4);
const BRAKE_PIVOT = new THREE.Vector3(0.35, 0.42, -0.4);
const ACCEL_PIVOT = new THREE.Vector3(0.48, 0.42, -0.4);

// Interactive Cabin Control Anchor Points (RHD)
const HANDBRAKE_GRIP_POS = new THREE.Vector3(0.08, 0.61, 0.04);
const INDICATOR_STALK_POS = new THREE.Vector3(0.495, 0.805, -0.14);
const WINDOW_SWITCH_POS = new THREE.Vector3(0.67, 0.545, -0.05);
const SEATBELT_LATCH_HAND_POS = new THREE.Vector3(0.16, 0.56, 0.25);

// Physical 3D Smartphone Motion Waypoints
const PHONE_POCKET_POS = new THREE.Vector3(0.56, 0.50, 0.36);
const PHONE_VIEW_POS = new THREE.Vector3(0.48, 0.88, 0.15);
const PHONE_QR_AIM_POS = new THREE.Vector3(0.61, 0.93, 0.05);

// Seat belt B-pillar anchor & console latch anchor
const BELT_TOP_ANCHOR = new THREE.Vector3(0.68, 1.01, 0.49);
const BELT_BUCKLE_LATCH = new THREE.Vector3(0.145, 0.51, 0.25);
const BELT_RETRACTED_END = new THREE.Vector3(0.69, 0.62, 0.51);

// Zero-GC scratch math objects
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPerp = new THREE.Vector3();
const _upY = new THREE.Vector3(0, 1, 0);
const _leftWrist = new THREE.Vector3();
const _rightWrist = new THREE.Vector3();
const _leftElbow = new THREE.Vector3();
const _rightElbow = new THREE.Vector3();
const _leftAnkle = new THREE.Vector3();
const _rightAnkle = new THREE.Vector3();
const _leftKnee = new THREE.Vector3();
const _rightKnee = new THREE.Vector3();
const _wheelLeftTarget = new THREE.Vector3();
const _wheelRightTarget = new THREE.Vector3();
const _shifterHandTarget = new THREE.Vector3();
const _phoneHandTarget = new THREE.Vector3();
const _leftPadPos = new THREE.Vector3();
const _rightPadPos = new THREE.Vector3();
const _brakePadPos = new THREE.Vector3();
const _accelPadPos = new THREE.Vector3();
const _beltEndPos = new THREE.Vector3();
const _beltMidChest = new THREE.Vector3();
const _handForward = new THREE.Vector3();
const _handUp = new THREE.Vector3();
const _handRight = new THREE.Vector3();
const _handMat = new THREE.Matrix4();
const _wheelHandQuat = new THREE.Quaternion();
const _shiftHandQuat = new THREE.Quaternion();
const _phoneHandQuat = new THREE.Quaternion();
const _phoneEuler = new THREE.Euler();

function solveTwoBoneIK(
  root: THREE.Vector3,
  target: THREE.Vector3,
  len1: number,
  len2: number,
  poleDir: THREE.Vector3,
  outMid: THREE.Vector3
): void {
  _vDir.subVectors(target, root);
  const rawDist = _vDir.length();
  const minDist = Math.abs(len1 - len2) + 0.015;
  const maxDist = len1 + len2 - 0.008;
  const dist = THREE.MathUtils.clamp(rawDist, minDist, maxDist);

  if (rawDist > 1e-5) {
    _vDir.divideScalar(rawDist);
  } else {
    _vDir.set(0, 0, -1);
  }

  const dot = poleDir.dot(_vDir);
  _vPerp.copy(poleDir).addScaledVector(_vDir, -dot);
  const perpLen = _vPerp.length();
  if (perpLen > 1e-5) {
    _vPerp.divideScalar(perpLen);
  } else {
    _vPerp.set(0, -1, 0);
  }

  const cosAngle = THREE.MathUtils.clamp(
    (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist),
    -1,
    1
  );
  const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

  outMid
    .copy(root)
    .addScaledVector(_vDir, len1 * cosAngle)
    .addScaledVector(_vPerp, len1 * sinAngle);
}

function alignSegment(group: THREE.Object3D | null, start: THREE.Vector3, end: THREE.Vector3): void {
  if (!group) return;
  _vA.subVectors(end, start);
  const len = _vA.length();
  if (len < 1e-5) return;
  group.position.addVectors(start, end).multiplyScalar(0.5);
  _vB.copy(_vA).divideScalar(len);
  group.quaternion.setFromUnitVectors(_upY, _vB);
  group.scale.set(1, len, 1);
}

function getRimPoint(angle: number, out: THREE.Vector3): void {
  const rx = Math.cos(angle) * WHEEL_RIM_RADIUS;
  const ry = Math.sin(angle) * WHEEL_RIM_RADIUS;
  out.set(rx, ry, 0.018).applyEuler(WHEEL_TILT_EULER).add(WHEEL_CENTER);
}

function ergonomicGripDelta(wheelRad: number, minDelta: number, maxDelta: number): number {
  const linearLimit = 1.18;
  if (Math.abs(wheelRad) <= linearLimit) {
    return wheelRad;
  }
  if (wheelRad > linearLimit) {
    const excess = wheelRad - linearLimit;
    const headroom = Math.max(0.05, maxDelta - linearLimit);
    return linearLimit + headroom * Math.tanh(excess / (headroom * 2.1));
  }
  const excess = -wheelRad - linearLimit;
  const headroom = Math.max(0.05, -minDelta - linearLimit);
  return -linearLimit - headroom * Math.tanh(excess / (headroom * 2.1));
}

function getPedalPadPoint(pivot: THREE.Vector3, rotX: number, out: THREE.Vector3): void {
  const cos = Math.cos(rotX);
  const sin = Math.sin(rotX);
  const ly = -0.18;
  const lz = 0.012;
  out.set(pivot.x, pivot.y + ly * cos - lz * sin, pivot.z + ly * sin + lz * cos);
}

function orientHand(
  fromElbow: THREE.Vector3,
  wrist: THREE.Vector3,
  upHint: THREE.Vector3,
  outQuat: THREE.Quaternion
): void {
  _handForward.subVectors(wrist, fromElbow);
  if (_handForward.lengthSq() < 1e-6) {
    _handForward.set(0, 0, -1);
  } else {
    _handForward.normalize();
  }
  _handRight.crossVectors(upHint, _handForward);
  if (_handRight.lengthSq() < 1e-6) {
    _handRight.set(1, 0, 0);
  } else {
    _handRight.normalize();
  }
  _handUp.crossVectors(_handForward, _handRight).normalize();
  _handMat.makeBasis(_handRight, _handUp, _handForward);
  outQuat.setFromRotationMatrix(_handMat);
}

interface GloveHandProps {
  side: -1 | 1;
  materials: {
    gloveLeather: THREE.MeshStandardMaterial;
    gloveKnuckle: THREE.MeshStandardMaterial;
    gloveCuff: THREE.MeshStandardMaterial;
  };
}

function GloveHandMesh({ side, materials }: GloveHandProps) {
  return (
    <group>
      <mesh position={[0, 0, 0.008]} rotation={[Math.PI / 2, 0, 0]} material={materials.gloveCuff}>
        <cylinderGeometry args={[0.026, 0.029, 0.036, 10]} />
      </mesh>
      <mesh position={[0, 0.002, 0.056]} material={materials.gloveLeather} castShadow>
        <boxGeometry args={[0.068, 0.026, 0.074]} />
      </mesh>
      <mesh position={[0, 0.015, 0.084]} material={materials.gloveKnuckle}>
        <boxGeometry args={[0.064, 0.012, 0.022]} />
      </mesh>
      {[-0.023, -0.008, 0.008, 0.023].map((fx, idx) => (
        <group key={`f-${idx}`} position={[fx, -0.002, 0.092]}>
          <mesh position={[0, -0.012, 0.018]} rotation={[0.68, 0, 0]} material={materials.gloveLeather}>
            <capsuleGeometry args={[0.0072, 0.026, 4, 8]} />
          </mesh>
          <mesh position={[0, -0.031, 0.016]} rotation={[1.85, 0, 0]} material={materials.gloveLeather}>
            <capsuleGeometry args={[0.0066, 0.022, 4, 8]} />
          </mesh>
        </group>
      ))}
      <group
        position={[-side * 0.036, -0.004, 0.058]}
        rotation={[0.32, side * 0.42, -side * 0.35]}
      >
        <mesh position={[0, -0.004, 0.022]} rotation={[Math.PI / 2, 0, 0]} material={materials.gloveLeather}>
          <capsuleGeometry args={[0.0082, 0.03, 4, 8]} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * Complete Articulated 3D Off-Road Driver Rig (Phase 15 Upgraded):
 * - 2-bone IK Left & Right Arms + Gloved Hands synced to:
 *   1. Steering wheel rim (8:30 & 3:30 ergonomic grip)
 *   2. H-pattern Gear Lever shifting (left hand)
 *   3. Mechanical Handbrake pull/release (left hand brief reach)
 *   4. Seatbelt buckle/unbuckle (left hand brief reach + 3-point strap retraction)
 *   5. Indicator stalk flick & Door Window switch tap (right hand brief reach)
 *   6. Physical 3D Driver Smartphone: Right hand reaches to right pocket -> draws phone ->
 *      raises phone into natural viewing angle -> angles toward open right window for QR toll scan ->
 *      stows phone back in pocket -> returns hand smoothly to steering wheel!
 * - 2-bone IK Legs & Leather Boots synced to Clutch, Brake & Accelerator Pedals
 */
export const DriverRigModule = forwardRef<DriverRigHandle>(function DriverRigModule(_, ref) {
  const leftUpperArmRef = useRef<THREE.Group>(null);
  const leftForearmRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);

  const rightUpperArmRef = useRef<THREE.Group>(null);
  const rightForearmRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const phoneMountRef = useRef<THREE.Group>(null);

  const leftThighRef = useRef<THREE.Group>(null);
  const leftShinRef = useRef<THREE.Group>(null);
  const leftBootRef = useRef<THREE.Group>(null);

  const rightThighRef = useRef<THREE.Group>(null);
  const rightShinRef = useRef<THREE.Group>(null);
  const rightBootRef = useRef<THREE.Group>(null);

  const beltUpperSegRef = useRef<THREE.Group>(null);
  const beltLowerSegRef = useRef<THREE.Group>(null);
  const beltLapSegRef = useRef<THREE.Mesh>(null);
  const beltTongueRef = useRef<THREE.Mesh>(null);

  const animRef = useRef({
    shiftBlend: 0,
    rightFootBrakeBlend: 0,
    leftFootPress: 0,
    rightFootPress: 0,
    beltBlend: 1,
    // Phase 15 smartphone animation progress: 0 = on wheel, 0.45 = at pocket, 1.0 = raised in front of driver
    phoneProgress: 0,
    phoneQrAimBlend: 0,
    // Brief left/right interaction pulse animations
    prevHandbrake: false,
    handbrakePulse: 0,
    seatbeltPulse: 0,
    indicatorPulse: 0,
    windowPulse: 0,
    lastActionTs: 0,
  });

  const materials = useMemo(
    () => ({
      shirtOlive: new THREE.MeshStandardMaterial({
        color: '#3a4636',
        roughness: 0.9,
        metalness: 0.04,
      }),
      jacketCollar: new THREE.MeshStandardMaterial({
        color: '#252b23',
        roughness: 0.88,
        metalness: 0.06,
      }),
      skinTone: new THREE.MeshStandardMaterial({
        color: '#a87552',
        roughness: 0.72,
        metalness: 0.02,
      }),
      gloveLeather: new THREE.MeshStandardMaterial({
        color: '#202328',
        roughness: 0.78,
        metalness: 0.08,
      }),
      gloveKnuckle: new THREE.MeshStandardMaterial({
        color: '#343942',
        roughness: 0.42,
        metalness: 0.45,
      }),
      gloveCuff: new THREE.MeshStandardMaterial({
        color: '#c2541a',
        roughness: 0.65,
        metalness: 0.1,
      }),
      pantsDenim: new THREE.MeshStandardMaterial({
        color: '#28313d',
        roughness: 0.92,
        metalness: 0.03,
      }),
      bootLeather: new THREE.MeshStandardMaterial({
        color: '#3b2517',
        roughness: 0.82,
        metalness: 0.06,
      }),
      bootSole: new THREE.MeshStandardMaterial({
        color: '#111317',
        roughness: 0.95,
        metalness: 0.02,
      }),
      beltWebbing: new THREE.MeshStandardMaterial({
        color: '#181b21',
        roughness: 0.88,
        metalness: 0.05,
      }),
      beltStitch: new THREE.MeshStandardMaterial({
        color: '#ea580c',
        roughness: 0.6,
        metalness: 0.1,
      }),
      chrome: new THREE.MeshStandardMaterial({
        color: '#cbd5e1',
        roughness: 0.2,
        metalness: 0.94,
      }),
    }),
    []
  );

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  useImperativeHandle(ref, () => ({
    sync({
      steeringWheelRad,
      gearKnobPos,
      isShifting,
      shiftProgress,
      clutch,
      brake,
      accel,
      handbrake,
      seatBeltOn,
      speedKmh,
      phoneState,
      phoneMode,
      hasNearbyQr,
      driverHandAction,
      onPhoneTransitionComplete,
      dt,
    }) {
      const a = animRef.current;
      const safeDt = Math.min(Math.max(dt, 0.001), 0.05);

      // Detect discrete control actions to fire realistic hand-reach pulses
      if (handbrake !== a.prevHandbrake) {
        a.prevHandbrake = handbrake;
        a.handbrakePulse = 0.45;
      }
      if (driverHandAction.ts > a.lastActionTs) {
        a.lastActionTs = driverHandAction.ts;
        if (driverHandAction.type === 'handbrake') a.handbrakePulse = 0.45;
        else if (driverHandAction.type === 'seatbelt') a.seatbeltPulse = 0.52;
        else if (driverHandAction.type === 'indicator') a.indicatorPulse = 0.36;
        else if (driverHandAction.type === 'window') a.windowPulse = 0.42;
      }

      a.handbrakePulse = Math.max(0, a.handbrakePulse - safeDt);
      a.seatbeltPulse = Math.max(0, a.seatbeltPulse - safeDt);
      a.indicatorPulse = Math.max(0, a.indicatorPulse - safeDt);
      a.windowPulse = Math.max(0, a.windowPulse - safeDt);

      // === 1. STEERING WHEEL RIM GRIP TARGETS ===
      const leftDelta = ergonomicGripDelta(steeringWheelRad, -1.38, 1.12);
      const rightDelta = ergonomicGripDelta(steeringWheelRad, -1.12, 1.38);

      const leftRimAngle = Math.PI + 0.24 + leftDelta;
      const rightRimAngle = -0.24 + rightDelta;

      getRimPoint(leftRimAngle, _wheelLeftTarget);
      getRimPoint(rightRimAngle, _wheelRightTarget);

      _wheelLeftTarget.z += 0.055;
      _wheelLeftTarget.x -= 0.012;
      _wheelRightTarget.z += 0.055;
      _wheelRightTarget.x += 0.012;

      // === 2. LEFT HAND: STEERING + GEAR SHIFTING + HANDBRAKE + SEATBELT ===
      let targetShiftBlend = 0;
      if (isShifting) {
        targetShiftBlend = shiftProgress < 0.88 ? 1.0 : 0.35;
      }
      const shiftRate = targetShiftBlend > a.shiftBlend ? 19 : 9.5;
      a.shiftBlend = THREE.MathUtils.lerp(
        a.shiftBlend,
        targetShiftBlend,
        1 - Math.exp(-shiftRate * safeDt)
      );
      if (a.shiftBlend < 0.002) a.shiftBlend = 0;

      _shifterHandTarget.set(gearKnobPos.x + 0.02, gearKnobPos.y + 0.04, gearKnobPos.z + 0.068);
      _leftWrist.lerpVectors(_wheelLeftTarget, _shifterHandTarget, a.shiftBlend);
      const arcLift = Math.sin(a.shiftBlend * Math.PI);
      _leftWrist.y += arcLift * 0.065;
      _leftWrist.z += arcLift * 0.055;

      // Blend left hand briefly to handbrake lever or seatbelt latch when toggled
      if (a.handbrakePulse > 0 && a.shiftBlend < 0.25) {
        const w = Math.sin((a.handbrakePulse / 0.45) * Math.PI);
        _leftWrist.lerp(HANDBRAKE_GRIP_POS, w * 0.92);
      } else if (a.seatbeltPulse > 0 && a.shiftBlend < 0.25) {
        const w = Math.sin((a.seatbeltPulse / 0.52) * Math.PI);
        _leftWrist.lerp(SEATBELT_LATCH_HAND_POS, w * 0.88);
      }

      // === 3. RIGHT HAND: STEERING + PHYSICAL 3D SMARTPHONE + INDICATOR STALK + WINDOW SWITCH ===
      const wantPhoneOut = phoneState === 'drawing' || phoneState === 'active';
      const targetPhoneProg = wantPhoneOut ? 1 : 0;
      const phoneSpeed = wantPhoneOut ? 1.55 : 1.75; // ~0.64s realistic pocket-to-view motion
      if (a.phoneProgress < targetPhoneProg) {
        a.phoneProgress = Math.min(1, a.phoneProgress + safeDt * phoneSpeed);
        if (a.phoneProgress >= 0.99 && phoneState === 'drawing') {
          onPhoneTransitionComplete?.('active');
        }
      } else if (a.phoneProgress > targetPhoneProg) {
        a.phoneProgress = Math.max(0, a.phoneProgress - safeDt * phoneSpeed);
        if (a.phoneProgress <= 0.01 && phoneState === 'stowing') {
          onPhoneTransitionComplete?.('stowed');
        }
      }

      // Safe Driving Mode: only angle smartphone out toward toll QR board when slow/stopped
      const safeToAimQr =
        phoneState === 'active' &&
        phoneMode === 'qr_scanner' &&
        hasNearbyQr &&
        speedKmh <= 8.5;
      a.phoneQrAimBlend = THREE.MathUtils.lerp(
        a.phoneQrAimBlend,
        safeToAimQr ? 1 : 0,
        1 - Math.exp(-8 * safeDt)
      );

      // 2-stage natural path:
      // 0.00 -> 0.42: Right hand leaves steering wheel and reaches down to right hip pocket
      // 0.42 -> 1.00: Right hand lifts physical 3D smartphone smoothly into driver view / QR aim pose
      const p = a.phoneProgress;
      if (p <= 0.001) {
        _rightWrist.copy(_wheelRightTarget);
      } else if (p < 0.42) {
        const sub = THREE.MathUtils.smoothstep(p, 0, 0.42);
        _rightWrist.lerpVectors(_wheelRightTarget, PHONE_POCKET_POS, sub);
        _rightWrist.x += Math.sin(sub * Math.PI) * 0.06;
      } else {
        const sub = THREE.MathUtils.smoothstep(p, 0.42, 1.0);
        _phoneHandTarget.lerpVectors(PHONE_VIEW_POS, PHONE_QR_AIM_POS, a.phoneQrAimBlend);
        _rightWrist.lerpVectors(PHONE_POCKET_POS, _phoneHandTarget, sub);
        _rightWrist.x += Math.sin(sub * Math.PI) * 0.04;
      }

      // Right hand indicator stalk flick or window switch tap (when not holding phone)
      if (p < 0.08) {
        if (a.windowPulse > 0) {
          const w = Math.sin((a.windowPulse / 0.42) * Math.PI);
          _rightWrist.lerp(WINDOW_SWITCH_POS, w * 0.92);
        } else if (a.indicatorPulse > 0) {
          const w = Math.sin((a.indicatorPulse / 0.36) * Math.PI);
          _rightWrist.lerp(INDICATOR_STALK_POS, w * 0.85);
        }
      }

      // === 4. 2-BONE ARM IK & GLOVED HANDS ===
      solveTwoBoneIK(LEFT_SHOULDER, _leftWrist, UPPER_ARM_LEN, FOREARM_LEN, LEFT_ARM_POLE, _leftElbow);
      solveTwoBoneIK(RIGHT_SHOULDER, _rightWrist, UPPER_ARM_LEN, FOREARM_LEN, RIGHT_ARM_POLE, _rightElbow);

      alignSegment(leftUpperArmRef.current, LEFT_SHOULDER, _leftElbow);
      alignSegment(leftForearmRef.current, _leftElbow, _leftWrist);
      alignSegment(rightUpperArmRef.current, RIGHT_SHOULDER, _rightElbow);
      alignSegment(rightForearmRef.current, _rightElbow, _rightWrist);

      if (leftHandRef.current) {
        leftHandRef.current.position.copy(_leftWrist);
        _vC.set(-Math.cos(leftRimAngle) * 0.45 - 0.35, 0.72, 0.25).normalize();
        orientHand(_leftElbow, _leftWrist, _vC, _wheelHandQuat);
        _vC.set(0.15, 0.96, 0.18).normalize();
        orientHand(_leftElbow, _leftWrist, _vC, _shiftHandQuat);
        leftHandRef.current.quaternion.copy(_wheelHandQuat).slerp(_shiftHandQuat, a.shiftBlend);
      }

      if (rightHandRef.current) {
        rightHandRef.current.position.copy(_rightWrist);
        _vC.set(-Math.cos(rightRimAngle) * 0.45 + 0.35, 0.72, 0.25).normalize();
        orientHand(_rightElbow, _rightWrist, _vC, _wheelHandQuat);

        // Phone grip orientation: palm faces driver/window so OLED screen is directly legible
        const phoneHoldBlend = THREE.MathUtils.smoothstep(p, 0.44, 0.95);
        if (phoneHoldBlend > 0.005) {
          _phoneEuler.set(
            -0.38 - a.phoneQrAimBlend * 0.12,
            0.22 - a.phoneQrAimBlend * 0.78,
            0.18,
            'YXZ'
          );
          _phoneHandQuat.setFromEuler(_phoneEuler);
          rightHandRef.current.quaternion.copy(_wheelHandQuat).slerp(_phoneHandQuat, phoneHoldBlend);
        } else {
          rightHandRef.current.quaternion.copy(_wheelHandQuat);
        }
      }

      // Show physical 3D smartphone once hand reaches pocket (p > 0.38)
      if (phoneMountRef.current) {
        phoneMountRef.current.visible = p > 0.38;
        const popScale = THREE.MathUtils.smoothstep(p, 0.38, 0.56);
        phoneMountRef.current.scale.setScalar(Math.max(0.001, popScale));
      }

      // === 5. ANIMATED 3-POINT DRIVER SEAT BELT ===
      const targetBelt = seatBeltOn ? 1 : 0;
      a.beltBlend = THREE.MathUtils.lerp(a.beltBlend, targetBelt, 1 - Math.exp(-10 * safeDt));

      _beltEndPos.lerpVectors(BELT_RETRACTED_END, BELT_BUCKLE_LATCH, a.beltBlend);
      _beltMidChest.set(
        THREE.MathUtils.lerp(0.685, 0.42, a.beltBlend),
        THREE.MathUtils.lerp(0.81, 0.75, a.beltBlend),
        THREE.MathUtils.lerp(0.50, 0.355, a.beltBlend)
      );

      alignSegment(beltUpperSegRef.current, BELT_TOP_ANCHOR, _beltMidChest);
      alignSegment(beltLowerSegRef.current, _beltMidChest, _beltEndPos);

      if (beltTongueRef.current) {
        beltTongueRef.current.position.copy(_beltEndPos);
        beltTongueRef.current.rotation.set(0.3, 0, a.beltBlend * 0.65);
      }
      if (beltLapSegRef.current) {
        beltLapSegRef.current.visible = a.beltBlend > 0.25;
        beltLapSegRef.current.scale.set(a.beltBlend, 1, 1);
      }

      // === 6. ANIMATED PEDALS & DRIVER LEGS / BOOTS ===
      const clutchRotX = -0.28 + clutch * 0.34;
      const brakeRotX = -0.28 + brake * 0.32;
      const accelRotX = -0.28 + accel * 0.36;

      getPedalPadPoint(CLUTCH_PIVOT, clutchRotX, _leftPadPos);
      getPedalPadPoint(BRAKE_PIVOT, brakeRotX, _brakePadPos);
      getPedalPadPoint(ACCEL_PIVOT, accelRotX, _accelPadPos);

      const targetBrakeBlend = brake > 0.04 ? 1 : 0;
      a.rightFootBrakeBlend = THREE.MathUtils.lerp(
        a.rightFootBrakeBlend,
        targetBrakeBlend,
        1 - Math.exp(-18 * safeDt)
      );
      _rightPadPos.lerpVectors(_accelPadPos, _brakePadPos, a.rightFootBrakeBlend);

      a.leftFootPress = THREE.MathUtils.lerp(a.leftFootPress, clutch, 1 - Math.exp(-18 * safeDt));
      const activeRightPress = a.rightFootBrakeBlend > 0.5 ? brake : accel;
      a.rightFootPress = THREE.MathUtils.lerp(
        a.rightFootPress,
        activeRightPress,
        1 - Math.exp(-18 * safeDt)
      );

      _leftAnkle.set(_leftPadPos.x, _leftPadPos.y - 0.04, _leftPadPos.z + 0.115);
      _rightAnkle.set(_rightPadPos.x, _rightPadPos.y - 0.04, _rightPadPos.z + 0.115);

      solveTwoBoneIK(LEFT_HIP, _leftAnkle, THIGH_LEN, SHIN_LEN, LEG_POLE, _leftKnee);
      solveTwoBoneIK(RIGHT_HIP, _rightAnkle, THIGH_LEN, SHIN_LEN, LEG_POLE, _rightKnee);

      alignSegment(leftThighRef.current, LEFT_HIP, _leftKnee);
      alignSegment(leftShinRef.current, _leftKnee, _leftAnkle);
      alignSegment(rightThighRef.current, RIGHT_HIP, _rightKnee);
      alignSegment(rightShinRef.current, _rightKnee, _rightAnkle);

      if (leftBootRef.current) {
        leftBootRef.current.position.copy(_leftAnkle);
        leftBootRef.current.rotation.set(0.32 - a.leftFootPress * 0.34, 0.04, 0);
      }
      if (rightBootRef.current) {
        rightBootRef.current.position.copy(_rightAnkle);
        const footYaw = a.rightFootBrakeBlend * 0.14 - 0.04;
        rightBootRef.current.rotation.set(0.32 - a.rightFootPress * 0.34, footYaw, 0);
      }
    },
  }));

  return (
    <group name="Driver-Articulated-Rig">
      {/* === DRIVER TORSO JACKET === */}
      <group position={[0.36, 0.65, 0.54]} rotation={[-0.14, 0, 0]}>
        <mesh material={materials.shirtOlive} castShadow>
          <boxGeometry args={[0.34, 0.4, 0.18]} />
        </mesh>
        <mesh position={[0, 0.19, 0.01]} material={materials.jacketCollar}>
          <boxGeometry args={[0.38, 0.07, 0.17]} />
        </mesh>
      </group>

      {/* === INTERACTIVE 3-POINT DRIVER SEAT BELT === */}
      <group name="Driver-Seat-Belt">
        <group ref={beltUpperSegRef}>
          <mesh material={materials.beltWebbing}>
            <boxGeometry args={[0.044, 1.0, 0.008]} />
          </mesh>
          <mesh position={[0.02, 0, 0.003]} material={materials.beltStitch}>
            <boxGeometry args={[0.005, 1.0, 0.004]} />
          </mesh>
        </group>
        <group ref={beltLowerSegRef}>
          <mesh material={materials.beltWebbing}>
            <boxGeometry args={[0.044, 1.0, 0.008]} />
          </mesh>
          <mesh position={[0.02, 0, 0.003]} material={materials.beltStitch}>
            <boxGeometry args={[0.005, 1.0, 0.004]} />
          </mesh>
        </group>
        <mesh
          ref={beltLapSegRef}
          position={[0.36, 0.51, 0.32]}
          rotation={[0, 0.12, 0]}
          material={materials.beltWebbing}
        >
          <boxGeometry args={[0.42, 0.044, 0.01]} />
        </mesh>
        <mesh ref={beltTongueRef} position={[0.145, 0.51, 0.25]} material={materials.chrome}>
          <boxGeometry args={[0.046, 0.056, 0.014]} />
        </mesh>
      </group>

      {/* === LEFT ARM (STEERING + GEAR SHIFT + HANDBRAKE + SEATBELT) === */}
      <group ref={leftUpperArmRef}>
        <mesh material={materials.shirtOlive} castShadow>
          <cylinderGeometry args={[0.041, 0.046, 0.96, 10]} />
        </mesh>
      </group>
      <group ref={leftForearmRef}>
        <mesh position={[0, -0.34, 0]} material={materials.shirtOlive}>
          <cylinderGeometry args={[0.041, 0.043, 0.24, 10]} />
        </mesh>
        <mesh position={[0, 0.06, 0]} material={materials.skinTone} castShadow>
          <cylinderGeometry args={[0.028, 0.038, 0.78, 10]} />
        </mesh>
      </group>
      <group ref={leftHandRef}>
        <GloveHandMesh side={-1} materials={materials} />
      </group>

      {/* === RIGHT ARM (STEERING + PHYSICAL 3D SMARTPHONE + STALK + WINDOW SWITCH) === */}
      <group ref={rightUpperArmRef}>
        <mesh material={materials.shirtOlive} castShadow>
          <cylinderGeometry args={[0.041, 0.046, 0.96, 10]} />
        </mesh>
      </group>
      <group ref={rightForearmRef}>
        <mesh position={[0, -0.34, 0]} material={materials.shirtOlive}>
          <cylinderGeometry args={[0.041, 0.043, 0.24, 10]} />
        </mesh>
        <mesh position={[0, 0.06, 0]} material={materials.skinTone} castShadow>
          <cylinderGeometry args={[0.028, 0.038, 0.78, 10]} />
        </mesh>
      </group>
      <group ref={rightHandRef}>
        <GloveHandMesh side={1} materials={materials} />
        {/* Physical 3D Smartphone cradled naturally in driver's right hand */}
        <group
          ref={phoneMountRef}
          position={[-0.018, 0.052, 0.064]}
          rotation={[-0.22, Math.PI, 0.06]}
          visible={false}
        >
          <DriverSmartphone3D />
        </group>
      </group>

      {/* === LEFT LEG & OFF-ROAD BOOT (CLUTCH PEDAL) === */}
      <group ref={leftThighRef}>
        <mesh material={materials.pantsDenim}>
          <cylinderGeometry args={[0.062, 0.072, 0.95, 10]} />
        </mesh>
      </group>
      <group ref={leftShinRef}>
        <mesh material={materials.pantsDenim}>
          <cylinderGeometry args={[0.044, 0.056, 0.95, 10]} />
        </mesh>
      </group>
      <group ref={leftBootRef}>
        <mesh position={[0, 0.035, 0]} material={materials.bootLeather}>
          <cylinderGeometry args={[0.04, 0.044, 0.09, 10]} />
        </mesh>
        <mesh position={[0, 0.01, -0.065]} material={materials.bootLeather}>
          <boxGeometry args={[0.078, 0.062, 0.165]} />
        </mesh>
        <mesh position={[0, -0.024, -0.065]} material={materials.bootSole}>
          <boxGeometry args={[0.082, 0.018, 0.172]} />
        </mesh>
      </group>

      {/* === RIGHT LEG & OFF-ROAD BOOT (ACCELERATOR / BRAKE PEDALS) === */}
      <group ref={rightThighRef}>
        <mesh material={materials.pantsDenim}>
          <cylinderGeometry args={[0.062, 0.072, 0.95, 10]} />
        </mesh>
      </group>
      <group ref={rightShinRef}>
        <mesh material={materials.pantsDenim}>
          <cylinderGeometry args={[0.044, 0.056, 0.95, 10]} />
        </mesh>
      </group>
      <group ref={rightBootRef}>
        <mesh position={[0, 0.035, 0]} material={materials.bootLeather}>
          <cylinderGeometry args={[0.04, 0.044, 0.09, 10]} />
        </mesh>
        <mesh position={[0, 0.01, -0.065]} material={materials.bootLeather}>
          <boxGeometry args={[0.078, 0.062, 0.165]} />
        </mesh>
        <mesh position={[0, -0.024, -0.065]} material={materials.bootSole}>
          <boxGeometry args={[0.082, 0.018, 0.172]} />
        </mesh>
      </group>
    </group>
  );
});

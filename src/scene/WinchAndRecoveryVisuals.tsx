import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { VehicleFrameState } from '../physics/rapierVehicle';
import { MUD01_RECOVERY_POSTS } from '../physics/winchController';

export interface WinchVisualsHandle {
  syncFromPhysics: (frame: VehicleFrameState, time: number) => void;
}

const CABLE_SEGMENTS = 18;
const _start = new THREE.Vector3();
const _end = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _segDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _segQuat = new THREE.Quaternion();
const _segPos = new THREE.Vector3();
const _dummy = new THREE.Object3D();

/**
 * Phase 12 3D Recovery World Visuals:
 * 1. Dedicated steel recovery bollards around Mud Bog, Creek Ford, Quarry & Granite Crest
 * 2. Dynamic physical Stranded 4x4 Utility Pickup (synced every frame to Rapier towBody)
 * 3. Live 3D Steel Winch Cable with realistic catenary sag when slack and straight tension under load
 * 4. Subtle anchor highlight beacon on attached / nearest in-range anchor
 */
export const WinchAndRecoveryVisuals = forwardRef<WinchVisualsHandle>(
  function WinchAndRecoveryVisuals(_, ref) {
    const towGroupRef = useRef<THREE.Group>(null);
    const cableInstancedRef = useRef<THREE.InstancedMesh>(null);
    const hookMeshRef = useRef<THREE.Mesh>(null);
    const anchorRingRef = useRef<THREE.Mesh>(null);

    const mats = useMemo(
      () => ({
        postSteel: new THREE.MeshStandardMaterial({
          color: '#252b34',
          roughness: 0.55,
          metalness: 0.78,
        }),
        postOrange: new THREE.MeshStandardMaterial({
          color: '#f97316',
          roughness: 0.38,
          metalness: 0.25,
        }),
        concrete: new THREE.MeshStandardMaterial({
          color: '#6b7280',
          roughness: 0.92,
          metalness: 0.05,
        }),
        pickupPaint: new THREE.MeshStandardMaterial({
          color: '#2d4c63',
          roughness: 0.58,
          metalness: 0.34,
        }),
        pickupBed: new THREE.MeshStandardMaterial({
          color: '#1b2028',
          roughness: 0.85,
          metalness: 0.2,
        }),
        pickupGlass: new THREE.MeshStandardMaterial({
          color: '#4c6574',
          roughness: 0.14,
          metalness: 0.6,
        }),
        pickupRubber: new THREE.MeshStandardMaterial({
          color: '#121418',
          roughness: 0.94,
          metalness: 0.04,
        }),
        pickupRim: new THREE.MeshStandardMaterial({
          color: '#94a3b8',
          roughness: 0.35,
          metalness: 0.85,
        }),
        cableSteel: new THREE.MeshStandardMaterial({
          color: '#cbd5e1',
          roughness: 0.32,
          metalness: 0.92,
        }),
        hookRed: new THREE.MeshStandardMaterial({
          color: '#ef4444',
          roughness: 0.35,
          metalness: 0.65,
        }),
        ringMat: new THREE.MeshBasicMaterial({
          color: '#f97316',
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      }),
      []
    );

    useEffect(() => {
      return () => {
        Object.values(mats).forEach((m) => m.dispose());
      };
    }, [mats]);

    useImperativeHandle(ref, () => ({
      syncFromPhysics(frame, time) {
        // 1. Sync dynamic towable Stranded 4x4 Pickup to Rapier rigidbody
        if (towGroupRef.current) {
          towGroupRef.current.position.copy(frame.towVehiclePosition);
          towGroupRef.current.quaternion.copy(frame.towVehicleQuaternion);
        }

        const winch = frame.telemetry.winch;
        const cableMesh = cableInstancedRef.current;

        // 2. Render segmented 3D steel winch cable with realistic slack sag vs taut tension
        if (cableMesh) {
          if (winch.attached && winch.anchorPos) {
            cableMesh.visible = true;
            _start.set(
              winch.vehicleAttachPos[0],
              winch.vehicleAttachPos[1],
              winch.vehicleAttachPos[2]
            );
            _end.set(winch.anchorPos[0], winch.anchorPos[1], winch.anchorPos[2]);

            const slackM = Math.max(0, winch.cableLengthM - winch.currentDistM);
            const tensionRatio = Math.min(1, winch.tensionN / 6000);
            const sagAmount = Math.min(1.35, slackM * 0.45 + (1 - tensionRatio) * 0.22);

            let prevX = _start.x;
            let prevY = _start.y;
            let prevZ = _start.z;

            for (let i = 1; i <= CABLE_SEGMENTS; i++) {
              const t = i / CABLE_SEGMENTS;
              const parab = 4 * t * (1 - t);
              const nx = THREE.MathUtils.lerp(_start.x, _end.x, t);
              const ny = THREE.MathUtils.lerp(_start.y, _end.y, t) - parab * sagAmount;
              const nz = THREE.MathUtils.lerp(_start.z, _end.z, t);

              _segPos.set((prevX + nx) * 0.5, (prevY + ny) * 0.5, (prevZ + nz) * 0.5);
              _segDir.set(nx - prevX, ny - prevY, nz - prevZ);
              const segLen = Math.max(0.01, _segDir.length());
              _segDir.divideScalar(segLen);
              _segQuat.setFromUnitVectors(_upAxis, _segDir);

              _dummy.position.copy(_segPos);
              _dummy.quaternion.copy(_segQuat);
              _dummy.scale.set(1, segLen + 0.015, 1);
              _dummy.updateMatrix();
              cableMesh.setMatrixAt(i - 1, _dummy.matrix);

              prevX = nx;
              prevY = ny;
              prevZ = nz;
            }
            cableMesh.instanceMatrix.needsUpdate = true;

            if (hookMeshRef.current) {
              hookMeshRef.current.visible = true;
              hookMeshRef.current.position.copy(_end);
            }
          } else {
            cableMesh.visible = false;
            if (hookMeshRef.current) hookMeshRef.current.visible = false;
          }
        }

        // 3. Subtle anchor marker ring on attached anchor (or nearest in-range anchor when detached)
        if (anchorRingRef.current) {
          const targetPos = winch.attached ? winch.anchorPos : winch.nearestAnchorPos;
          if (targetPos) {
            anchorRingRef.current.visible = true;
            _mid.set(targetPos[0], targetPos[1] + 0.06, targetPos[2]);
            anchorRingRef.current.position.copy(_mid);
            anchorRingRef.current.rotation.z = time * 1.1;
            const ringScale = winch.attached ? 1.15 : 0.92;
            anchorRingRef.current.scale.setScalar(ringScale);
            mats.ringMat.color.set(winch.attached ? '#38bdf8' : '#f97316');
            mats.ringMat.opacity = winch.attached ? 0.9 : 0.55;
          } else {
            anchorRingRef.current.visible = false;
          }
        }
      },
    }));

    return (
      <group name="Winch-And-Recovery-System">
        {/* 1. Dedicated Off-Road Steel Recovery Posts Grounded Across MUD-01 */}
        {MUD01_RECOVERY_POSTS.map((post) => (
          <group key={post.id} position={[post.x, post.y, post.z]}>
            {/* Concrete footing collar */}
            <mesh position={[0, 0.08, 0]} material={mats.concrete} receiveShadow>
              <cylinderGeometry args={[0.3, 0.36, 0.22, 10]} />
            </mesh>
            {/* Heavy-duty vertical steel bollard */}
            <mesh position={[0, 0.68, 0]} material={mats.postSteel} castShadow>
              <cylinderGeometry args={[0.11, 0.13, 1.32, 12]} />
            </mesh>
            {/* High-visibility orange top band */}
            <mesh position={[0, 1.24, 0]} material={mats.postOrange} castShadow>
              <cylinderGeometry args={[0.12, 0.12, 0.24, 12]} />
            </mesh>
            {/* Steel winch recovery D-ring eye */}
            <mesh position={[0, 0.96, 0.13]} material={mats.postOrange}>
              <torusGeometry args={[0.085, 0.022, 8, 16]} />
            </mesh>
          </group>
        ))}

        {/* 2. Dynamic Physical Stranded 4x4 Utility Pickup (Towable via Rapier Winch!) */}
        <group ref={towGroupRef} name="Towable-4x4-Pickup">
          {/* Ladder chassis */}
          <mesh position={[0, -0.05, 0]} material={mats.pickupBed} castShadow>
            <boxGeometry args={[1.42, 0.22, 3.65]} />
          </mesh>
          {/* Engine hood */}
          <mesh position={[0, 0.36, -1.12]} material={mats.pickupPaint} castShadow receiveShadow>
            <boxGeometry args={[1.64, 0.58, 1.24]} />
          </mesh>
          {/* Single cab */}
          <mesh position={[0, 0.68, -0.1]} material={mats.pickupPaint} castShadow receiveShadow>
            <boxGeometry args={[1.64, 0.98, 1.02]} />
          </mesh>
          {/* Cab windshield & side windows */}
          <mesh position={[0, 0.86, -0.62]} rotation={[0.16, 0, 0]} material={mats.pickupGlass}>
            <boxGeometry args={[1.44, 0.48, 0.05]} />
          </mesh>
          <mesh position={[0, 0.86, -0.1]} material={mats.pickupGlass}>
            <boxGeometry args={[1.67, 0.44, 0.72]} />
          </mesh>
          {/* Open rear cargo bed walls */}
          <mesh position={[0, 0.22, 1.08]} material={mats.pickupBed} castShadow>
            <boxGeometry args={[1.56, 0.18, 1.48]} />
          </mesh>
          {[-0.76, 0.76].map((sx, idx) => (
            <mesh key={`bed-side-${idx}`} position={[sx, 0.46, 1.08]} material={mats.pickupPaint} castShadow>
              <boxGeometry args={[0.1, 0.46, 1.5]} />
            </mesh>
          ))}
          <mesh position={[0, 0.46, 1.8]} material={mats.pickupPaint} castShadow>
            <boxGeometry args={[1.62, 0.46, 0.1]} />
          </mesh>
          {/* Rollbar hoop behind cab */}
          <mesh position={[0, 1.18, 0.48]} rotation={[0, 0, Math.PI / 2]} material={mats.postSteel}>
            <cylinderGeometry args={[0.04, 0.04, 1.46, 10]} />
          </mesh>
          {[-0.7, 0.7].map((rx, idx) => (
            <mesh key={`roll-${idx}`} position={[rx, 0.88, 0.48]} material={mats.postSteel}>
              <cylinderGeometry args={[0.04, 0.04, 0.62, 10]} />
            </mesh>
          ))}
          {/* Front & rear steel bumpers + bright orange front tow hook */}
          <mesh position={[0, 0.14, -1.84]} material={mats.postSteel} castShadow>
            <boxGeometry args={[1.72, 0.2, 0.18]} />
          </mesh>
          <mesh position={[0, 0.24, -1.96]} material={mats.postOrange}>
            <torusGeometry args={[0.08, 0.025, 8, 14]} />
          </mesh>
          <mesh position={[0, 0.14, 1.88]} material={mats.postSteel} castShadow>
            <boxGeometry args={[1.72, 0.18, 0.16]} />
          </mesh>
          {/* 4 off-road wheels */}
          {[
            [-0.82, -0.28, -1.16],
            [0.82, -0.28, -1.16],
            [-0.82, -0.28, 1.18],
            [0.82, -0.28, 1.18],
          ].map(([wx, wy, wz], idx) => (
            <group key={`tow-w-${idx}`} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
              <mesh material={mats.pickupRubber} castShadow>
                <cylinderGeometry args={[0.41, 0.41, 0.28, 16]} />
              </mesh>
              <mesh material={mats.pickupRim}>
                <cylinderGeometry args={[0.21, 0.21, 0.3, 12]} />
              </mesh>
            </group>
          ))}
        </group>

        {/* 3. Live 3D Steel Winch Cable (18-segment dynamic catenary mesh) */}
        <instancedMesh
          ref={cableInstancedRef}
          args={[undefined, undefined, CABLE_SEGMENTS]}
          frustumCulled={false}
          visible={false}
        >
          <cylinderGeometry args={[0.017, 0.017, 1, 6]} />
          <primitive object={mats.cableSteel} attach="material" />
        </instancedMesh>

        {/* Steel Winch Hook at Anchor End */}
        <mesh ref={hookMeshRef} material={mats.hookRed} visible={false}>
          <octahedronGeometry args={[0.1, 0]} />
        </mesh>

        {/* Subtle Anchor Highlight Ring */}
        <mesh ref={anchorRingRef} rotation={[-Math.PI / 2, 0, 0]} material={mats.ringMat} visible={false}>
          <ringGeometry args={[0.36, 0.48, 20]} />
        </mesh>
      </group>
    );
  }
);

import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  TRAFFIC_SIGNALS,
  type EvaluatedSignalState,
  type NpcVehicleState,
} from '../world/trafficSystem';
import { getTerrainHeight } from '../world/terrain';

export interface TrafficAndNpcHandle {
  syncSignalsAndTraffic: (
    evaluatedSignals: EvaluatedSignalState[],
    npcVehicles: NpcVehicleState[]
  ) => void;
}

const RED_ON = new THREE.Color('#ef4444');
const YELLOW_ON = new THREE.Color('#facc15');
const GREEN_ON = new THREE.Color('#22c55e');
const OFF_LENS = new THREE.Color('#18181b');

export const TrafficAndNpcSystem = forwardRef<TrafficAndNpcHandle>(function TrafficAndNpcSystem(
  _,
  ref
) {
  // Per-intersection material refs for EW & NS red/yellow/green lenses
  const ewLensRefs = useRef<
    Array<{
      red: THREE.MeshStandardMaterial | null;
      yellow: THREE.MeshStandardMaterial | null;
      green: THREE.MeshStandardMaterial | null;
    }>
  >(TRAFFIC_SIGNALS.map(() => ({ red: null, yellow: null, green: null })));

  const nsLensRefs = useRef<
    Array<{
      red: THREE.MeshStandardMaterial | null;
      yellow: THREE.MeshStandardMaterial | null;
      green: THREE.MeshStandardMaterial | null;
    }>
  >(TRAFFIC_SIGNALS.map(() => ({ red: null, yellow: null, green: null })));

  const npcGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const npcBrakeMatsRef = useRef<Array<THREE.MeshStandardMaterial | null>>([]);

  const signalAnchors = useMemo(
    () =>
      TRAFFIC_SIGNALS.map((sig) => ({
        ...sig,
        groundY: getTerrainHeight(sig.x, sig.z),
      })),
    []
  );

  // Initial static NPC descriptors (count matches NpcTrafficController: 6 vehicles)
  const npcPlaceholders = useMemo(
    () => [
      { id: 'npc-ksrtc-1', style: 'kerala_bus', colorHex: '#b91c1c', accentHex: '#facc15' },
      { id: 'npc-lorry-2', style: 'cargo_lorry', colorHex: '#0f766e', accentHex: '#f59e0b' },
      { id: 'npc-sedan-3', style: 'sedan', colorHex: '#e2e8f0', accentHex: '#334155' },
      { id: 'npc-auto-4', style: 'auto_rickshaw', colorHex: '#eab308', accentHex: '#111827' },
      { id: 'npc-pickup-5', style: 'pickup_van', colorHex: '#1d4ed8', accentHex: '#f8fafc' },
      { id: 'npc-auto-6', style: 'auto_rickshaw', colorHex: '#16a34a', accentHex: '#fde047' },
    ],
    []
  );

  useImperativeHandle(ref, () => ({
    syncSignalsAndTraffic(evaluatedSignals, npcVehicles) {
      for (let i = 0; i < evaluatedSignals.length; i++) {
        const st = evaluatedSignals[i];
        const ew = ewLensRefs.current[i];
        const ns = nsLensRefs.current[i];
        if (ew) {
          if (ew.red) {
            ew.red.emissive.copy(st.ewLight === 'red' ? RED_ON : OFF_LENS);
            ew.red.emissiveIntensity = st.ewLight === 'red' ? 4.2 : 0.05;
          }
          if (ew.yellow) {
            ew.yellow.emissive.copy(st.ewLight === 'yellow' ? YELLOW_ON : OFF_LENS);
            ew.yellow.emissiveIntensity = st.ewLight === 'yellow' ? 4.2 : 0.05;
          }
          if (ew.green) {
            ew.green.emissive.copy(st.ewLight === 'green' ? GREEN_ON : OFF_LENS);
            ew.green.emissiveIntensity = st.ewLight === 'green' ? 4.2 : 0.05;
          }
        }
        if (ns) {
          if (ns.red) {
            ns.red.emissive.copy(st.nsLight === 'red' ? RED_ON : OFF_LENS);
            ns.red.emissiveIntensity = st.nsLight === 'red' ? 4.2 : 0.05;
          }
          if (ns.yellow) {
            ns.yellow.emissive.copy(st.nsLight === 'yellow' ? YELLOW_ON : OFF_LENS);
            ns.yellow.emissiveIntensity = st.nsLight === 'yellow' ? 4.2 : 0.05;
          }
          if (ns.green) {
            ns.green.emissive.copy(st.nsLight === 'green' ? GREEN_ON : OFF_LENS);
            ns.green.emissiveIntensity = st.nsLight === 'green' ? 4.2 : 0.05;
          }
        }
      }

      for (let i = 0; i < npcVehicles.length; i++) {
        const v = npcVehicles[i];
        const grp = npcGroupRefs.current[i];
        if (!grp) continue;
        const groundY = getTerrainHeight(v.x, v.z);
        grp.position.set(v.x, groundY + 0.08, v.z);
        grp.rotation.set(0, v.yaw, 0);

        const brakeMat = npcBrakeMatsRef.current[i];
        if (brakeMat) {
          brakeMat.emissiveIntensity = v.braking || v.stoppedAtSignal ? 3.5 : 0.4;
        }
      }
    },
  }));

  return (
    <group name="Traffic-Signals-And-NPCs">
      {/* 5 Kerala Traffic Signal Intersections with Stop Lines & Zebra Crossings */}
      {signalAnchors.map((sig, idx) => {
        const ewMat = ewLensRefs.current[idx];
        const nsMat = nsLensRefs.current[idx];
        const s = sig.stopLineOffsetM;
        return (
          <group key={sig.id} position={[sig.x, sig.groundY, sig.z]}>
            {/* White Stop Lines on all 4 approaches */}
            <mesh position={[s, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.55, 11.5]} />
              <meshBasicMaterial color="#f8fafc" />
            </mesh>
            <mesh position={[-s, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[0.55, 11.5]} />
              <meshBasicMaterial color="#f8fafc" />
            </mesh>
            <mesh position={[0, 0.11, s]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[8.5, 0.55]} />
              <meshBasicMaterial color="#f8fafc" />
            </mesh>
            <mesh position={[0, 0.11, -s]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[8.5, 0.55]} />
              <meshBasicMaterial color="#f8fafc" />
            </mesh>

            {/* Zebra Crossing Stripes (East & West) */}
            {[-3.6, -1.8, 0, 1.8, 3.6].map((zOff, zi) => (
              <mesh key={`zb-${zi}`} position={[s - 1.5, 0.11, zOff]} rotation={[-Math.PI / 2, 0, 0]}>
                <planeGeometry args={[1.9, 0.75]} />
                <meshBasicMaterial color="#e2e8f0" transparent opacity={0.85} />
              </mesh>
            ))}

            {/* 2 Diagonal Overhead Signal Poles controlling EW & NS traffic */}
            {[
              { px: s - 0.8, pz: -7.6, rotY: 0 },
              { px: -(s - 0.8), pz: 7.6, rotY: Math.PI },
            ].map((pole, pIdx) => (
              <group key={`pole-${pIdx}`} position={[pole.px, 0, pole.pz]} rotation={[0, pole.rotY, 0]}>
                {/* Vertical Mast */}
                <mesh position={[0, 2.9, 0]} castShadow>
                  <cylinderGeometry args={[0.13, 0.16, 5.8, 10]} />
                  <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.35} />
                </mesh>
                {/* Cantilever Arm */}
                <mesh position={[0, 5.55, 2.3]} castShadow>
                  <boxGeometry args={[0.16, 0.18, 4.6]} />
                  <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.35} />
                </mesh>

                {/* EW-Facing Traffic Light Housing */}
                <group position={[0, 4.85, 3.8]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.42, 1.48, 0.52]} />
                    <meshStandardMaterial color="#111827" roughness={0.5} />
                  </mesh>
                  {/* Red / Yellow / Green Lenses on both +X and -X faces */}
                  {[-0.22, 0.22].map((faceX, fIdx) => (
                    <group key={`ewf-${fIdx}`} position={[faceX, 0, 0]} rotation={[0, faceX > 0 ? Math.PI / 2 : -Math.PI / 2, 0]}>
                      <mesh position={[0, 0.44, 0]}>
                        <circleGeometry args={[0.16, 16]} />
                        <meshStandardMaterial
                          ref={(m) => {
                            if (pIdx === 0 && fIdx === 0) ewMat.red = m;
                          }}
                          color="#450a0a"
                          emissive="#ef4444"
                          emissiveIntensity={1}
                        />
                      </mesh>
                      <mesh position={[0, 0, 0]}>
                        <circleGeometry args={[0.16, 16]} />
                        <meshStandardMaterial
                          ref={(m) => {
                            if (pIdx === 0 && fIdx === 0) ewMat.yellow = m;
                          }}
                          color="#422006"
                          emissive="#facc15"
                          emissiveIntensity={0.05}
                        />
                      </mesh>
                      <mesh position={[0, -0.44, 0]}>
                        <circleGeometry args={[0.16, 16]} />
                        <meshStandardMaterial
                          ref={(m) => {
                            if (pIdx === 0 && fIdx === 0) ewMat.green = m;
                          }}
                          color="#052e16"
                          emissive="#22c55e"
                          emissiveIntensity={0.05}
                        />
                      </mesh>
                    </group>
                  ))}
                </group>

                {/* NS-Facing Traffic Light Housing */}
                <group position={[0, 4.2, 0.65]}>
                  <mesh castShadow>
                    <boxGeometry args={[0.5, 1.38, 0.4]} />
                    <meshStandardMaterial color="#111827" roughness={0.5} />
                  </mesh>
                  {[-0.21, 0.21].map((faceZ, fIdx) => (
                    <group key={`nsf-${fIdx}`} position={[0, 0, faceZ]} rotation={[0, faceZ > 0 ? 0 : Math.PI, 0]}>
                      <mesh position={[0, 0.4, 0]}>
                        <circleGeometry args={[0.15, 16]} />
                        <meshStandardMaterial
                          ref={(m) => {
                            if (pIdx === 0 && fIdx === 0) nsMat.red = m;
                          }}
                          color="#450a0a"
                          emissive="#ef4444"
                          emissiveIntensity={1}
                        />
                      </mesh>
                      <mesh position={[0, 0, 0]}>
                        <circleGeometry args={[0.15, 16]} />
                        <meshStandardMaterial
                          ref={(m) => {
                            if (pIdx === 0 && fIdx === 0) nsMat.yellow = m;
                          }}
                          color="#422006"
                          emissive="#facc15"
                          emissiveIntensity={0.05}
                        />
                      </mesh>
                      <mesh position={[0, -0.4, 0]}>
                        <circleGeometry args={[0.15, 16]} />
                        <meshStandardMaterial
                          ref={(m) => {
                            if (pIdx === 0 && fIdx === 0) nsMat.green = m;
                          }}
                          color="#052e16"
                          emissive="#22c55e"
                          emissiveIntensity={0.05}
                        />
                      </mesh>
                    </group>
                  ))}
                </group>
              </group>
            ))}
          </group>
        );
      })}

      {/* 6 Multi-Part 3D Kerala NPC Vehicles (KSRTC Bus, Goods Lorry, Sedan, Pickup, Auto Rickshaws) */}
      {npcPlaceholders.map((npc, idx) => {
        const isBus = npc.style === 'kerala_bus';
        const isLorry = npc.style === 'cargo_lorry';
        const isAuto = npc.style === 'auto_rickshaw';
        const w = isBus ? 2.25 : isLorry ? 2.15 : isAuto ? 1.32 : 1.78;
        const h = isBus ? 2.45 : isLorry ? 2.15 : isAuto ? 1.55 : 1.38;
        const l = isBus ? 7.6 : isLorry ? 5.8 : isAuto ? 2.55 : 4.25;
        return (
          <group
            key={npc.id}
            ref={(el) => {
              npcGroupRefs.current[idx] = el;
            }}
          >
            {/* Main body */}
            <mesh position={[0, h * 0.5 + 0.35, 0]} castShadow receiveShadow>
              <boxGeometry args={[w, h, l]} />
              <meshStandardMaterial color={npc.colorHex} roughness={0.45} metalness={0.22} />
            </mesh>
            {/* Accent livery stripe */}
            <mesh position={[0, h * 0.42 + 0.35, 0]}>
              <boxGeometry args={[w + 0.04, 0.28, l + 0.02]} />
              <meshStandardMaterial color={npc.accentHex} roughness={0.4} />
            </mesh>
            {/* Windshield & side window band */}
            <mesh position={[0, h * 0.72 + 0.35, l * 0.16]}>
              <boxGeometry args={[w + 0.03, h * 0.36, l * 0.65]} />
              <meshStandardMaterial color="#0f172a" roughness={0.14} metalness={0.6} />
            </mesh>
            {/* Wheels */}
            {[
              [-w * 0.46, 0.36, l * 0.3],
              [w * 0.46, 0.36, l * 0.3],
              [-w * 0.46, 0.36, -l * 0.3],
              [w * 0.46, 0.36, -l * 0.3],
            ].map(([wx, wy, wz], wi) => (
              <mesh key={`nw-${wi}`} position={[wx, wy, wz]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.36, 0.36, 0.26, 12]} />
                <meshStandardMaterial color="#18181b" roughness={0.9} />
              </mesh>
            ))}
            {/* Headlights (+Z is forward along npc yaw atan2(dx, dz)) */}
            <mesh position={[-w * 0.32, 0.75, l * 0.51]}>
              <boxGeometry args={[0.28, 0.2, 0.05]} />
              <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.8} />
            </mesh>
            <mesh position={[w * 0.32, 0.75, l * 0.51]}>
              <boxGeometry args={[0.28, 0.2, 0.05]} />
              <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.8} />
            </mesh>
            {/* Rear Brake Lights */}
            <mesh position={[0, 0.78, -l * 0.51]}>
              <boxGeometry args={[w * 0.76, 0.18, 0.05]} />
              <meshStandardMaterial
                ref={(m) => {
                  npcBrakeMatsRef.current[idx] = m;
                }}
                color="#7f1d1d"
                emissive="#ef4444"
                emissiveIntensity={0.4}
              />
            </mesh>
          </group>
        );
      })}
    </group>
  );
});

import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { getTerrainHeight, type WorldPropLayout } from '../world/terrain';

interface NpcActorSpec {
  id: string;
  role: 'mechanic' | 'fuel_attendant' | 'tea_master' | 'villager' | 'foreman';
  x: number;
  y: number;
  z: number;
  baseYaw: number;
  shirtColor: string;
  bottomColor: string;
  skinColor: string;
  hatColor?: string;
  highVis?: boolean;
  phase: number;
  gesture: 'wave' | 'wrench' | 'pour_tea' | 'chat' | 'direct';
}

interface KeralaLivingWorldNpcsProps {
  propsLayout: WorldPropLayout;
  vehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}

/**
 * Lightweight, mobile-optimized articulated 3D Kerala NPCs that bring the village,
 * fuel station, garage bay, tea shop, market, and construction site to life.
 * (Toll plaza attendants are rendered inside TollPlazaWorld.tsx.)
 */
export function KeralaLivingWorldNpcs({
  propsLayout,
  vehiclePosRef,
}: KeralaLivingWorldNpcsProps) {
  const actorRefs = useRef<Array<THREE.Group | null>>([]);
  const rightArmRefs = useRef<Array<THREE.Group | null>>([]);
  const leftArmRefs = useRef<Array<THREE.Group | null>>([]);
  const headRefs = useRef<Array<THREE.Group | null>>([]);

  const actors = useMemo<NpcActorSpec[]>(() => {
    const placeLocal = (
      anchor: { x: number; z: number; yaw: number },
      localX: number,
      localZ: number,
      yawOffset: number
    ) => {
      const c = Math.cos(anchor.yaw);
      const s = Math.sin(anchor.yaw);
      const wx = anchor.x + localX * c + localZ * s;
      const wz = anchor.z - localX * s + localZ * c;
      return {
        x: wx,
        y: getTerrainHeight(wx, wz),
        z: wz,
        baseYaw: anchor.yaw + yawOffset,
      };
    };

    const g1 = placeLocal(propsLayout.repairGarage, -3.4, 3.6, 0.25);
    const g2 = placeLocal(propsLayout.repairGarage, 3.6, 2.8, -0.55);
    const f1 = placeLocal(propsLayout.fuelStation, -2.5, 2.1, 0.15);
    const f2 = placeLocal(propsLayout.fuelStation, 2.5, 2.2, -0.22);
    const tMaster = placeLocal(propsLayout.teaShop, 0.2, 1.5, 0.0);
    const tGuest1 = placeLocal(propsLayout.teaShop, -2.1, 3.1, 0.65);
    const tGuest2 = placeLocal(propsLayout.teaShop, 2.2, 3.3, -0.75);
    const foreman = placeLocal(propsLayout.constructionSite, -3.2, 3.4, 0.4);

    return [
      // Ghats 4x4 Garage Mechanics
      {
        id: 'npc-mech-1',
        role: 'mechanic',
        ...g1,
        shirtColor: '#1d4ed8',
        bottomColor: '#1e3a8a',
        skinColor: '#8d5b3e',
        hatColor: '#1e293b',
        phase: 0.2,
        gesture: 'wrench',
      },
      {
        id: 'npc-mech-2',
        role: 'mechanic',
        ...g2,
        shirtColor: '#2563eb',
        bottomColor: '#1e293b',
        skinColor: '#9b6748',
        phase: 1.7,
        gesture: 'wave',
      },
      // Malabar Fuels Pump Attendants
      {
        id: 'npc-fuel-1',
        role: 'fuel_attendant',
        ...f1,
        shirtColor: '#ea580c',
        bottomColor: '#1f2937',
        skinColor: '#8a583b',
        hatColor: '#ea580c',
        highVis: true,
        phase: 0.9,
        gesture: 'direct',
      },
      {
        id: 'npc-fuel-2',
        role: 'fuel_attendant',
        ...f2,
        shirtColor: '#f97316',
        bottomColor: '#111827',
        skinColor: '#976243',
        hatColor: '#1e293b',
        highVis: true,
        phase: 2.3,
        gesture: 'wave',
      },
      // Malabar Chayakada (Tea Shop)
      {
        id: 'npc-tea-master',
        role: 'tea_master',
        ...tMaster,
        shirtColor: '#f8fafc',
        bottomColor: '#e2e8f0', // classic Kerala mundu
        skinColor: '#8e5b3f',
        phase: 0.4,
        gesture: 'pour_tea',
      },
      {
        id: 'npc-tea-guest-1',
        role: 'villager',
        ...tGuest1,
        shirtColor: '#15803d',
        bottomColor: '#f1f5f9',
        skinColor: '#996446',
        phase: 1.4,
        gesture: 'chat',
      },
      {
        id: 'npc-tea-guest-2',
        role: 'villager',
        ...tGuest2,
        shirtColor: '#b45309',
        bottomColor: '#334155',
        skinColor: '#865438',
        phase: 2.9,
        gesture: 'chat',
      },
      // Kavu Angadi Village Market Shopkeepers & Pedestrians
      {
        id: 'npc-market-1',
        role: 'villager',
        x: -41.5,
        y: getTerrainHeight(-41.5, 22.0),
        z: 22.0,
        baseYaw: 0.85,
        shirtColor: '#0284c7',
        bottomColor: '#f1f5f9',
        skinColor: '#8c5a3d',
        phase: 0.7,
        gesture: 'wave',
      },
      {
        id: 'npc-market-2',
        role: 'villager',
        x: -35.8,
        y: getTerrainHeight(-35.8, 25.5),
        z: 25.5,
        baseYaw: -1.1,
        shirtColor: '#be123c',
        bottomColor: '#1e293b',
        skinColor: '#9a6547',
        phase: 2.1,
        gesture: 'chat',
      },
      {
        id: 'npc-market-3',
        role: 'villager',
        x: -48.5,
        y: getTerrainHeight(-48.5, 24.5),
        z: 24.5,
        baseYaw: 0.35,
        shirtColor: '#ca8a04',
        bottomColor: '#e2e8f0',
        skinColor: '#875539',
        phase: 3.3,
        gesture: 'chat',
      },
      // Quarry / Construction Site Foreman
      {
        id: 'npc-foreman',
        role: 'foreman',
        ...foreman,
        shirtColor: '#334155',
        bottomColor: '#1e293b',
        skinColor: '#925e40',
        hatColor: '#eab308',
        highVis: true,
        phase: 1.2,
        gesture: 'direct',
      },
    ];
  }, [propsLayout]);

  const sharedGeo = useMemo(
    () => ({
      torso: new THREE.BoxGeometry(0.42, 0.56, 0.24),
      vest: new THREE.BoxGeometry(0.44, 0.44, 0.26),
      leg: new THREE.CylinderGeometry(0.085, 0.075, 0.76, 8),
      mundu: new THREE.CylinderGeometry(0.18, 0.21, 0.74, 10),
      arm: new THREE.CylinderGeometry(0.055, 0.048, 0.52, 8),
      head: new THREE.SphereGeometry(0.13, 10, 10),
      hair: new THREE.SphereGeometry(0.135, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.56),
      hat: new THREE.CylinderGeometry(0.135, 0.145, 0.09, 10),
      brim: new THREE.BoxGeometry(0.18, 0.02, 0.14),
      shoe: new THREE.BoxGeometry(0.11, 0.08, 0.22),
      wrench: new THREE.BoxGeometry(0.035, 0.28, 0.02),
      cup: new THREE.CylinderGeometry(0.038, 0.03, 0.08, 8),
    }),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const vx = vehiclePosRef.current.x;
    const vz = vehiclePosRef.current.z;

    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      const root = actorRefs.current[i];
      const rArm = rightArmRefs.current[i];
      const lArm = leftArmRefs.current[i];
      const head = headRefs.current[i];
      if (!root) continue;

      const dx = vx - a.x;
      const dz = vz - a.z;
      const dist = Math.hypot(dx, dz);

      // Gentle breathing bob
      root.position.y = a.y + Math.sin(t * 2.1 + a.phase) * 0.012;

      // Subtle head turn toward approaching vehicle within 28m
      if (head) {
        if (dist < 28) {
          const angleToVeh = Math.atan2(dx, dz) - a.baseYaw;
          const wrapped = Math.atan2(Math.sin(angleToVeh), Math.cos(angleToVeh));
          head.rotation.y = THREE.MathUtils.clamp(wrapped, -0.75, 0.75);
        } else {
          head.rotation.y = Math.sin(t * 0.7 + a.phase) * 0.28;
        }
      }

      if (rArm && lArm) {
        if (dist < 20 && (a.gesture === 'wave' || a.gesture === 'direct')) {
          // Friendly wave or bay-guiding gesture as the player approaches
          rArm.rotation.x = -2.35 + Math.sin(t * 5.2 + a.phase) * 0.26;
          rArm.rotation.z = -0.35 + Math.sin(t * 5.2 + a.phase) * 0.22;
          lArm.rotation.x = Math.sin(t * 1.4 + a.phase) * 0.1;
        } else if (a.gesture === 'pour_tea') {
          // Iconic Kerala meter-chai pouring motion
          rArm.rotation.x = -1.15 + Math.sin(t * 2.4 + a.phase) * 0.35;
          lArm.rotation.x = -0.75 - Math.sin(t * 2.4 + a.phase) * 0.25;
        } else if (a.gesture === 'wrench') {
          rArm.rotation.x = -0.85 + Math.sin(t * 3.1 + a.phase) * 0.22;
          lArm.rotation.x = -0.45 + Math.cos(t * 2.0 + a.phase) * 0.12;
        } else {
          rArm.rotation.x = -0.2 + Math.sin(t * 1.6 + a.phase) * 0.18;
          rArm.rotation.z = 0;
          lArm.rotation.x = -0.15 + Math.cos(t * 1.3 + a.phase) * 0.14;
        }
      }
    }
  });

  return (
    <group name="kerala-living-world-npcs">
      {actors.map((a, idx) => {
        const wearsMundu = a.role === 'tea_master' || (a.role === 'villager' && a.bottomColor === '#f1f5f9' || a.bottomColor === '#e2e8f0');
        return (
          <group
            key={a.id}
            ref={(el) => {
              actorRefs.current[idx] = el;
            }}
            position={[a.x, a.y, a.z]}
            rotation={[0, a.baseYaw, 0]}
          >
            {/* Lower Body: Kerala Mundu or Work Trousers */}
            {wearsMundu ? (
              <mesh geometry={sharedGeo.mundu} position={[0, 0.44, 0]} castShadow>
                <meshStandardMaterial color={a.bottomColor} roughness={0.86} />
              </mesh>
            ) : (
              <>
                <mesh geometry={sharedGeo.leg} position={[-0.1, 0.42, 0]} castShadow>
                  <meshStandardMaterial color={a.bottomColor} roughness={0.82} />
                </mesh>
                <mesh geometry={sharedGeo.leg} position={[0.1, 0.42, 0]} castShadow>
                  <meshStandardMaterial color={a.bottomColor} roughness={0.82} />
                </mesh>
              </>
            )}

            {/* Footwear */}
            <mesh geometry={sharedGeo.shoe} position={[-0.1, 0.04, 0.03]}>
              <meshStandardMaterial color="#1e1b18" roughness={0.9} />
            </mesh>
            <mesh geometry={sharedGeo.shoe} position={[0.1, 0.04, 0.03]}>
              <meshStandardMaterial color="#1e1b18" roughness={0.9} />
            </mesh>

            {/* Torso */}
            <mesh geometry={sharedGeo.torso} position={[0, 1.06, 0]} castShadow>
              <meshStandardMaterial color={a.shirtColor} roughness={0.78} />
            </mesh>

            {/* Reflective High-Vis Safety Vest (Fuel Attendants & Foreman) */}
            {a.highVis && (
              <mesh geometry={sharedGeo.vest} position={[0, 1.07, 0]}>
                <meshStandardMaterial
                  color="#a3e635"
                  emissive="#65a30d"
                  emissiveIntensity={0.22}
                  roughness={0.55}
                />
              </mesh>
            )}

            {/* Left Arm */}
            <group
              ref={(el) => {
                leftArmRefs.current[idx] = el;
              }}
              position={[-0.27, 1.28, 0]}
            >
              <mesh geometry={sharedGeo.arm} position={[0, -0.24, 0]} castShadow>
                <meshStandardMaterial color={a.shirtColor} roughness={0.78} />
              </mesh>
              {a.gesture === 'pour_tea' && (
                <mesh geometry={sharedGeo.cup} position={[0, -0.5, 0.05]}>
                  <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.25} />
                </mesh>
              )}
            </group>

            {/* Right Arm */}
            <group
              ref={(el) => {
                rightArmRefs.current[idx] = el;
              }}
              position={[0.27, 1.28, 0]}
            >
              <mesh geometry={sharedGeo.arm} position={[0, -0.24, 0]} castShadow>
                <meshStandardMaterial color={a.shirtColor} roughness={0.78} />
              </mesh>
              {a.gesture === 'wrench' && (
                <mesh geometry={sharedGeo.wrench} position={[0, -0.52, 0.08]} rotation={[0.4, 0, 0]}>
                  <meshStandardMaterial color="#94a3b8" metalness={0.82} roughness={0.25} />
                </mesh>
              )}
              {a.gesture === 'pour_tea' && (
                <mesh geometry={sharedGeo.cup} position={[0, -0.5, 0.06]}>
                  <meshStandardMaterial color="#cbd5e1" metalness={0.75} roughness={0.25} />
                </mesh>
              )}
            </group>

            {/* Articulated Head */}
            <group
              ref={(el) => {
                headRefs.current[idx] = el;
              }}
              position={[0, 1.48, 0]}
            >
              <mesh geometry={sharedGeo.head} castShadow>
                <meshStandardMaterial color={a.skinColor} roughness={0.7} />
              </mesh>
              <mesh geometry={sharedGeo.hair} position={[0, 0.02, -0.01]}>
                <meshStandardMaterial color="#18181b" roughness={0.92} />
              </mesh>
              {a.hatColor && (
                <group position={[0, 0.09, 0]}>
                  <mesh geometry={sharedGeo.hat}>
                    <meshStandardMaterial color={a.hatColor} roughness={0.45} />
                  </mesh>
                  <mesh geometry={sharedGeo.brim} position={[0, -0.03, 0.11]}>
                    <meshStandardMaterial color={a.hatColor} roughness={0.45} />
                  </mesh>
                </group>
              )}
            </group>
          </group>
        );
      })}
    </group>
  );
}

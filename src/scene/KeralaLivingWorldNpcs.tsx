import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { getTerrainHeight, type WorldPropLayout } from '../world/terrain';
import { useGameStore } from '../store/useGameStore';
import { getGraphicsPreset } from './graphicsConfig';
import { VILLAGE_BUS_STOP_POS } from './VillageValleyWorld';

interface NpcActorSpec {
  id: string;
  role:
    | 'mechanic'
    | 'fuel_attendant'
    | 'tea_master'
    | 'villager'
    | 'foreman'
    | 'farmer'
    | 'plantation_worker'
    | 'bus_passenger'
    | 'pedestrian';
  x: number;
  y: number;
  z: number;
  baseYaw: number;
  shirtColor: string;
  bottomColor: string;
  skinColor: string;
  hatColor?: string;
  palmHat?: boolean;
  highVis?: boolean;
  phase: number;
  gesture: 'wave' | 'wrench' | 'pour_tea' | 'chat' | 'direct' | 'harvest' | 'walk' | 'wait';
  /** Optional roadside walking patrol segment (keeps safely off asphalt lanes) */
  walkPath?: {
    x0: number;
    z0: number;
    x1: number;
    z1: number;
    speedMs: number;
    vergeSideSign: number; // +1 or -1 lateral step-aside direction when vehicle passes
  };
}

interface KeralaLivingWorldNpcsProps {
  propsLayout: WorldPropLayout;
  vehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}

/**
 * Living Kerala World NPCs (Distance-LOD Optimized):
 * - Village mechanics, fuel attendants, tea master, market shopkeepers & quarry foreman
 * - Walking roadside pedestrians with polite vehicle-avoidance step-aside
 * - Kerala village cyclist riding along the sunlit village road verge
 * - Paddy field farmers with traditional conical palm hats
 * - Rubber & Tea plantation workers
 * - Passengers waiting at the Kavu Bus Stop shelter
 */
export function KeralaLivingWorldNpcs({
  propsLayout,
  vehiclePosRef,
}: KeralaLivingWorldNpcsProps) {
  const actorRefs = useRef<Array<THREE.Group | null>>([]);
  const rightArmRefs = useRef<Array<THREE.Group | null>>([]);
  const leftArmRefs = useRef<Array<THREE.Group | null>>([]);
  const leftLegRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rightLegRefs = useRef<Array<THREE.Mesh | null>>([]);
  const headRefs = useRef<Array<THREE.Group | null>>([]);

  // Cyclist refs
  const cyclistGroupRef = useRef<THREE.Group>(null);
  const cyclistFrontWheelRef = useRef<THREE.Mesh>(null);
  const cyclistRearWheelRef = useRef<THREE.Mesh>(null);
  const cyclistProgressRef = useRef(0.2);

  // Live walk progress per pedestrian
  const walkProgressRef = useRef<Record<string, { t: number; dir: number; avoidOffset: number }>>({});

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

    const bsX = VILLAGE_BUS_STOP_POS[0];
    const bsZ = VILLAGE_BUS_STOP_POS[1];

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
        bottomColor: '#e2e8f0',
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
      // Kavu Angadi Village Market Shopkeepers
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
      // Walking Village Pedestrians along safe road verges
      {
        id: 'npc-walker-1',
        role: 'pedestrian',
        x: -8.6,
        y: getTerrainHeight(-8.6, 26),
        z: 26,
        baseYaw: Math.PI,
        shirtColor: '#e11d48',
        bottomColor: '#f8fafc',
        skinColor: '#966144',
        phase: 0.5,
        gesture: 'walk',
        walkPath: { x0: -8.6, z0: 36, x1: -8.8, z1: -12, speedMs: 1.25, vergeSideSign: -1 },
      },
      {
        id: 'npc-walker-2',
        role: 'pedestrian',
        x: 9.2,
        y: getTerrainHeight(9.2, 8),
        z: 8,
        baseYaw: 0,
        shirtColor: '#f8fafc',
        bottomColor: '#e2e8f0',
        skinColor: '#8c5a3c',
        phase: 2.0,
        gesture: 'walk',
        walkPath: { x0: 9.2, z0: -18, x1: 9.0, z1: 34, speedMs: 1.15, vergeSideSign: 1 },
      },
      {
        id: 'npc-walker-3',
        role: 'pedestrian',
        x: -24,
        y: getTerrainHeight(-24, 38),
        z: 38,
        baseYaw: 1.5,
        shirtColor: '#0d9488',
        bottomColor: '#1e293b',
        skinColor: '#8d5d41',
        phase: 3.4,
        gesture: 'walk',
        walkPath: { x0: -52, z0: 41, x1: -16, z1: 35, speedMs: 1.1, vergeSideSign: 1 },
      },
      // Kavu Bus Stop Waiting Passengers
      {
        id: 'npc-bus-1',
        role: 'bus_passenger',
        x: bsX + 0.6,
        y: getTerrainHeight(bsX + 0.6, bsZ - 1.2),
        z: bsZ - 1.2,
        baseYaw: Math.PI * 0.5,
        shirtColor: '#7c3aed',
        bottomColor: '#f1f5f9',
        skinColor: '#905e42',
        phase: 1.1,
        gesture: 'wait',
      },
      {
        id: 'npc-bus-2',
        role: 'bus_passenger',
        x: bsX + 0.7,
        y: getTerrainHeight(bsX + 0.7, bsZ + 1.1),
        z: bsZ + 1.1,
        baseYaw: Math.PI * 0.45,
        shirtColor: '#0369a1',
        bottomColor: '#1e293b',
        skinColor: '#89583c',
        phase: 2.6,
        gesture: 'wait',
      },
      // Paddy Field Farmers (East of Village Square, wearing conical palm-leaf hats)
      {
        id: 'npc-farmer-1',
        role: 'farmer',
        x: 47.5,
        y: getTerrainHeight(47.5, 19),
        z: 19,
        baseYaw: 0.7,
        shirtColor: '#d97706',
        bottomColor: '#f1f5f9',
        skinColor: '#845236',
        palmHat: true,
        phase: 0.8,
        gesture: 'harvest',
      },
      {
        id: 'npc-farmer-2',
        role: 'farmer',
        x: 63.5,
        y: getTerrainHeight(63.5, 29),
        z: 29,
        baseYaw: -1.4,
        shirtColor: '#f8fafc',
        bottomColor: '#cbd5e1',
        skinColor: '#8d5b3e',
        palmHat: true,
        phase: 2.4,
        gesture: 'harvest',
      },
      // Rubber & Tea Plantation Workers
      {
        id: 'npc-plant-1',
        role: 'plantation_worker',
        x: 112,
        y: getTerrainHeight(112, -96),
        z: -96,
        baseYaw: -0.6,
        shirtColor: '#16a34a',
        bottomColor: '#1e293b',
        skinColor: '#8e5b3f',
        palmHat: true,
        phase: 1.6,
        gesture: 'harvest',
      },
      {
        id: 'npc-plant-2',
        role: 'plantation_worker',
        x: -72,
        y: getTerrainHeight(-72, -52),
        z: -52,
        baseYaw: 1.1,
        shirtColor: '#2563eb',
        bottomColor: '#e2e8f0',
        skinColor: '#915e40',
        hatColor: '#f8fafc',
        phase: 3.1,
        gesture: 'harvest',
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
      palmHat: new THREE.ConeGeometry(0.28, 0.18, 10),
      brim: new THREE.BoxGeometry(0.18, 0.02, 0.14),
      shoe: new THREE.BoxGeometry(0.11, 0.08, 0.22),
      wrench: new THREE.BoxGeometry(0.035, 0.28, 0.02),
      cup: new THREE.CylinderGeometry(0.038, 0.03, 0.08, 8),
      bikeWheel: new THREE.TorusGeometry(0.34, 0.032, 6, 16),
    }),
    []
  );

  useEffect(() => {
    return () => {
      Object.values(sharedGeo).forEach((g) => g.dispose());
    };
  }, [sharedGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const vx = vehiclePosRef.current.x;
    const vz = vehiclePosRef.current.z;
    const maxAnimDist = getGraphicsPreset(useGameStore.getState().graphicsQuality).npcAnimateMaxDistM;

    for (let i = 0; i < actors.length; i++) {
      const a = actors[i];
      const root = actorRefs.current[i];
      const rArm = rightArmRefs.current[i];
      const lArm = leftArmRefs.current[i];
      const lLeg = leftLegRefs.current[i];
      const rLeg = rightLegRefs.current[i];
      const head = headRefs.current[i];
      if (!root) continue;

      let curX = a.x;
      let curZ = a.z;
      let curYaw = a.baseYaw;

      // Walking roadside pedestrians with vehicle-avoidance step-aside
      if (a.walkPath) {
        let wp = walkProgressRef.current[a.id];
        if (!wp) {
          wp = { t: (a.phase * 0.23) % 1, dir: 1, avoidOffset: 0 };
          walkProgressRef.current[a.id] = wp;
        }
        const segLen = Math.max(1, Math.hypot(a.walkPath.x1 - a.walkPath.x0, a.walkPath.z1 - a.walkPath.z0));
        const px = THREE.MathUtils.lerp(a.walkPath.x0, a.walkPath.x1, wp.t);
        const pz = THREE.MathUtils.lerp(a.walkPath.z0, a.walkPath.z1, wp.t);
        const vehDist = Math.hypot(vx - px, vz - pz);

        // Pause & step politely outward onto the verge if player vehicle is very close
        const targetAvoid = vehDist < 8.5 ? a.walkPath.vergeSideSign * 1.4 : 0;
        wp.avoidOffset = THREE.MathUtils.lerp(wp.avoidOffset, targetAvoid, Math.min(1, dt * 4));
        const speedMult = vehDist < 6.0 ? 0.15 : 1.0;

        wp.t += ((wp.dir * a.walkPath.speedMs * speedMult) / segLen) * dt;
        if (wp.t >= 1) {
          wp.t = 1;
          wp.dir = -1;
        } else if (wp.t <= 0) {
          wp.t = 0;
          wp.dir = 1;
        }

        curX = THREE.MathUtils.lerp(a.walkPath.x0, a.walkPath.x1, wp.t) + wp.avoidOffset;
        curZ = THREE.MathUtils.lerp(a.walkPath.z0, a.walkPath.z1, wp.t);
        const dirX = (a.walkPath.x1 - a.walkPath.x0) * wp.dir;
        const dirZ = (a.walkPath.z1 - a.walkPath.z0) * wp.dir;
        curYaw = Math.atan2(dirX, dirZ);

        const groundY = getTerrainHeight(curX, curZ);
        const stride = Math.sin(t * 5.8 + a.phase);
        root.position.set(curX, groundY + Math.abs(stride) * 0.03, curZ);
        root.rotation.y = curYaw;

        if (vehDist < maxAnimDist) {
          if (rArm && lArm) {
            rArm.rotation.x = stride * 0.42 * speedMult;
            rArm.rotation.z = 0;
            lArm.rotation.x = -stride * 0.42 * speedMult;
          }
          if (lLeg && rLeg) {
            lLeg.rotation.x = stride * 0.45 * speedMult;
            rLeg.rotation.x = -stride * 0.45 * speedMult;
          }
        }
        continue;
      }

      const dx = vx - curX;
      const dz = vz - curZ;
      const dist = Math.hypot(dx, dz);

      // Distance-based LOD culling for static NPC skeletal animations
      if (dist > maxAnimDist) continue;

      root.position.y = a.y + Math.sin(t * 2.1 + a.phase) * 0.012;

      if (head) {
        if (dist < 28) {
          const angleToVeh = Math.atan2(dx, dz) - curYaw;
          const wrapped = Math.atan2(Math.sin(angleToVeh), Math.cos(angleToVeh));
          head.rotation.y = THREE.MathUtils.clamp(wrapped, -0.75, 0.75);
        } else {
          head.rotation.y = Math.sin(t * 0.7 + a.phase) * 0.28;
        }
      }

      if (rArm && lArm) {
        if (dist < 20 && (a.gesture === 'wave' || a.gesture === 'direct')) {
          rArm.rotation.x = -2.35 + Math.sin(t * 5.2 + a.phase) * 0.26;
          rArm.rotation.z = -0.35 + Math.sin(t * 5.2 + a.phase) * 0.22;
          lArm.rotation.x = Math.sin(t * 1.4 + a.phase) * 0.1;
        } else if (a.gesture === 'pour_tea') {
          rArm.rotation.x = -1.15 + Math.sin(t * 2.4 + a.phase) * 0.35;
          lArm.rotation.x = -0.75 - Math.sin(t * 2.4 + a.phase) * 0.25;
        } else if (a.gesture === 'wrench') {
          rArm.rotation.x = -0.85 + Math.sin(t * 3.1 + a.phase) * 0.22;
          lArm.rotation.x = -0.45 + Math.cos(t * 2.0 + a.phase) * 0.12;
        } else if (a.gesture === 'harvest') {
          const bend = Math.sin(t * 1.5 + a.phase) * 0.32;
          rArm.rotation.x = -0.75 + bend;
          lArm.rotation.x = -0.68 - bend * 0.6;
        } else if (a.gesture === 'wait') {
          rArm.rotation.x = -0.12 + Math.sin(t * 0.9 + a.phase) * 0.08;
          lArm.rotation.x = -0.1 + Math.cos(t * 0.8 + a.phase) * 0.06;
        } else {
          rArm.rotation.x = -0.2 + Math.sin(t * 1.6 + a.phase) * 0.18;
          rArm.rotation.z = 0;
          lArm.rotation.x = -0.15 + Math.cos(t * 1.3 + a.phase) * 0.14;
        }
      }
    }

    // Kerala Village Cyclist riding along the eastern roadside verge (x ≈ +7.6, z: 54 -> -48)
    const cyc = cyclistGroupRef.current;
    if (cyc) {
      const z0 = 54;
      const z1 = -48;
      const cz = THREE.MathUtils.lerp(z0, z1, cyclistProgressRef.current);
      const cx = 7.75;
      const distToVeh = Math.hypot(vx - cx, vz - cz);
      // Politely slow/yield if player vehicle pulls closely onto the shoulder
      const cycSpeed = distToVeh < 8.5 ? 0.6 : 4.2;
      cyclistProgressRef.current += (cycSpeed / Math.abs(z1 - z0)) * dt;
      if (cyclistProgressRef.current >= 1) cyclistProgressRef.current = 0;

      const nextZ = THREE.MathUtils.lerp(z0, z1, cyclistProgressRef.current);
      const cy = getTerrainHeight(cx, nextZ);
      cyc.position.set(cx, cy, nextZ);
      cyc.rotation.y = Math.PI; // riding north (-Z)
      const wheelRot = -t * cycSpeed * 2.8;
      if (cyclistFrontWheelRef.current) cyclistFrontWheelRef.current.rotation.z = wheelRot;
      if (cyclistRearWheelRef.current) cyclistRearWheelRef.current.rotation.z = wheelRot;
    }
  });

  return (
    <group name="kerala-living-world-npcs">
      {actors.map((a, idx) => {
        const wearsMundu =
          a.role === 'tea_master' ||
          a.role === 'farmer' ||
          (a.role === 'villager' && (a.bottomColor === '#f1f5f9' || a.bottomColor === '#e2e8f0'));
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
                <mesh
                  ref={(el) => {
                    leftLegRefs.current[idx] = el;
                  }}
                  geometry={sharedGeo.leg}
                  position={[-0.1, 0.42, 0]}
                  castShadow
                >
                  <meshStandardMaterial color={a.bottomColor} roughness={0.82} />
                </mesh>
                <mesh
                  ref={(el) => {
                    rightLegRefs.current[idx] = el;
                  }}
                  geometry={sharedGeo.leg}
                  position={[0.1, 0.42, 0]}
                  castShadow
                >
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

            {/* Reflective High-Vis Safety Vest */}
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
              {a.palmHat && (
                <mesh geometry={sharedGeo.palmHat} position={[0, 0.14, 0]} castShadow>
                  <meshStandardMaterial color="#b48a4e" roughness={0.9} />
                </mesh>
              )}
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

      {/* Traditional Kerala Village Cyclist on Roadside Verge */}
      <group ref={cyclistGroupRef} name="Kerala-Village-Cyclist" position={[7.75, 1.0, 32]}>
        {/* Rear & Front Bicycle Wheels */}
        <mesh
          ref={cyclistRearWheelRef}
          geometry={sharedGeo.bikeWheel}
          position={[0, 0.36, -0.56]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
        >
          <meshStandardMaterial color="#18181b" roughness={0.85} />
        </mesh>
        <mesh
          ref={cyclistFrontWheelRef}
          geometry={sharedGeo.bikeWheel}
          position={[0, 0.36, 0.56]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
        >
          <meshStandardMaterial color="#18181b" roughness={0.85} />
        </mesh>
        {/* Classic Black Steel Frame & Handlebar */}
        <mesh position={[0, 0.68, 0]} castShadow>
          <boxGeometry args={[0.06, 0.07, 1.08]} />
          <meshStandardMaterial color="#111827" roughness={0.45} metalness={0.7} />
        </mesh>
        <mesh position={[0, 0.96, 0.46]} castShadow>
          <boxGeometry args={[0.56, 0.05, 0.06]} />
          <meshStandardMaterial color="#cbd5e1" roughness={0.3} metalness={0.85} />
        </mesh>
        {/* Seated Rider (White shirt & mundu) */}
        <mesh geometry={sharedGeo.mundu} position={[0, 0.78, -0.14]} scale={[0.9, 0.75, 0.9]} castShadow>
          <meshStandardMaterial color="#e2e8f0" roughness={0.86} />
        </mesh>
        <mesh geometry={sharedGeo.torso} position={[0, 1.24, -0.05]} rotation={[0.22, 0, 0]} castShadow>
          <meshStandardMaterial color="#f8fafc" roughness={0.78} />
        </mesh>
        <mesh geometry={sharedGeo.head} position={[0, 1.66, 0.05]} castShadow>
          <meshStandardMaterial color="#8d5b3e" roughness={0.7} />
        </mesh>
        <mesh geometry={sharedGeo.hair} position={[0, 1.68, 0.04]}>
          <meshStandardMaterial color="#18181b" roughness={0.92} />
        </mesh>
      </group>
    </group>
  );
}

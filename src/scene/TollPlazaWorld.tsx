import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { TOLL_PLAZAS } from '../world/tollSystem';
import { getTerrainHeight } from '../world/terrain';
import { useGameStore } from '../store/useGameStore';

function createTollCanopySign(title: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#15803d';
  ctx.fillRect(10, 10, c.width - 20, c.height - 20);
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 6;
  ctx.strokeRect(14, 14, c.width - 28, c.height - 28);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 44px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, c.width / 2, 70);

  ctx.fillStyle = '#fde047';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, c.width / 2, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  return tex;
}

export function TollPlazaWorld() {
  const tollBarriersOpen = useGameStore((s) => s.tollBarriersOpen);
  const armPivotRefs = useRef<Record<string, Array<THREE.Group | null>>>({});

  const plazaMeshes = useMemo(
    () =>
      TOLL_PLAZAS.map((p) => ({
        ...p,
        groundY: getTerrainHeight(p.x, p.z),
        signTex: createTollCanopySign(
          p.name.toUpperCase(),
          'MUDPAY EXPRESS TOLL · JEEP ₹65 · PICKUP ₹85 · TRUCK ₹135-₹180'
        ),
      })),
    []
  );

  // Smoothly animate physical barrier arms up (1.35 rad) when paid/open and down (0 rad) when closed
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const barriers = useGameStore.getState().tollBarriersOpen;
    for (const plaza of TOLL_PLAZAS) {
      const targetAngle = barriers[plaza.id] ? 1.35 : 0;
      const arms = armPivotRefs.current[plaza.id];
      if (!arms) continue;
      for (const arm of arms) {
        if (!arm) continue;
        arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, targetAngle, 1 - Math.exp(-6.5 * dt));
      }
    }
  });

  return (
    <group name="NH66-Toll-Plazas">
      {plazaMeshes.map((plaza) => {
        const isOpen = Boolean(tollBarriersOpen[plaza.id]);
        if (!armPivotRefs.current[plaza.id]) {
          armPivotRefs.current[plaza.id] = [];
        }
        const islandOffsetsZ = [-6.2, -2.8, 0, 2.8, 6.2];
        const laneOffsetsZ = [-4.5, -1.4, 1.4, 4.5];

        return (
          <group key={plaza.id} position={[plaza.x, plaza.groundY, plaza.z]}>
            {/* Overhead Steel Truss Canopy */}
            <mesh position={[0, 5.1, 0]} castShadow receiveShadow>
              <boxGeometry args={[6.8, 0.75, 16.4]} />
              <meshStandardMaterial color="#1e293b" metalness={0.62} roughness={0.38} />
            </mesh>
            {/* Amber highway trim band around canopy */}
            <mesh position={[0, 4.7, 0]}>
              <boxGeometry args={[7.0, 0.16, 16.6]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.4} />
            </mesh>

            {/* Front & Back Illuminated Toll Plaza Canopy Signs */}
            <mesh position={[3.44, 5.12, 0]} rotation={[0, Math.PI / 2, 0]}>
              <planeGeometry args={[14.8, 1.55]} />
              <meshStandardMaterial map={plaza.signTex} roughness={0.32} />
            </mesh>
            <mesh position={[-3.44, 5.12, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[14.8, 1.55]} />
              <meshStandardMaterial map={plaza.signTex} roughness={0.32} />
            </mesh>

            {/* 5 Concrete Divider Islands, Steel Columns & Glass Booths with Staff */}
            {islandOffsetsZ.map((dz, iIdx) => (
              <group key={`isl-${iIdx}`} position={[0, 0, dz]}>
                {/* Concrete bumper island */}
                <mesh position={[0, 0.45, 0]} castShadow receiveShadow>
                  <boxGeometry args={[4.8, 0.9, 0.86]} />
                  <meshStandardMaterial color="#94a3b8" roughness={0.85} />
                </mesh>
                {/* Yellow/Black hazard nose */}
                <mesh position={[2.45, 0.42, 0]}>
                  <boxGeometry args={[0.22, 0.8, 0.88]} />
                  <meshStandardMaterial color="#facc15" roughness={0.5} />
                </mesh>
                <mesh position={[-2.45, 0.42, 0]}>
                  <boxGeometry args={[0.22, 0.8, 0.88]} />
                  <meshStandardMaterial color="#facc15" roughness={0.5} />
                </mesh>
                {/* Support column to canopy */}
                <mesh position={[0, 2.7, 0]} castShadow>
                  <boxGeometry args={[0.38, 4.5, 0.38]} />
                  <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.35} />
                </mesh>

                {/* Glass Toll Collector Cabin + Staff Figure on interior islands */}
                {iIdx > 0 && iIdx < 4 && (
                  <group position={[0, 0.9, 0]}>
                    <mesh position={[0, 1.15, 0]} castShadow>
                      <boxGeometry args={[2.1, 2.2, 0.78]} />
                      <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.35} />
                    </mesh>
                    {/* Glass window */}
                    <mesh position={[0, 1.4, 0]}>
                      <boxGeometry args={[1.7, 1.0, 0.82]} />
                      <meshStandardMaterial color="#38bdf8" transparent opacity={0.35} roughness={0.1} />
                    </mesh>
                    {/* Toll operator silhouette inside booth */}
                    <mesh position={[0, 1.18, 0]}>
                      <cylinderGeometry args={[0.18, 0.22, 0.6, 8]} />
                      <meshStandardMaterial color="#1d4ed8" roughness={0.7} />
                    </mesh>
                    <mesh position={[0, 1.62, 0]}>
                      <sphereGeometry args={[0.14, 10, 10]} />
                      <meshStandardMaterial color="#8d5524" roughness={0.75} />
                    </mesh>
                  </group>
                )}
              </group>
            ))}

            {/* 4 Lanes: Overhead Status LEDs + Pivoting Physical Barrier Arms */}
            {laneOffsetsZ.map((lz, lIdx) => (
              <group key={`lane-${lIdx}`} position={[0, 0, lz]}>
                {/* Overhead Lane Status Signal Box */}
                <mesh position={[3.48, 4.15, 0]}>
                  <boxGeometry args={[0.22, 0.52, 0.72]} />
                  <meshStandardMaterial
                    color={isOpen ? '#14532d' : '#7f1d1d'}
                    emissive={isOpen ? '#22c55e' : '#ef4444'}
                    emissiveIntensity={3.2}
                  />
                </mesh>
                <mesh position={[-3.48, 4.15, 0]}>
                  <boxGeometry args={[0.22, 0.52, 0.72]} />
                  <meshStandardMaterial
                    color={isOpen ? '#14532d' : '#7f1d1d'}
                    emissive={isOpen ? '#22c55e' : '#ef4444'}
                    emissiveIntensity={3.2}
                  />
                </mesh>

                {/* Barrier Motor Housing */}
                <mesh position={[0.45, 0.58, -1.22]} castShadow>
                  <boxGeometry args={[0.36, 1.08, 0.34]} />
                  <meshStandardMaterial color="#f59e0b" roughness={0.4} metalness={0.35} />
                </mesh>

                {/* Pivoting Striped Barrier Boom Arm */}
                <group
                  ref={(el) => {
                    armPivotRefs.current[plaza.id][lIdx] = el;
                  }}
                  position={[0.45, 1.02, -1.18]}
                >
                  <mesh position={[0, 0, 1.15]} castShadow>
                    <boxGeometry args={[0.09, 0.11, 2.38]} />
                    <meshStandardMaterial color="#dc2626" roughness={0.38} />
                  </mesh>
                  {/* Reflective white stripes */}
                  {[0.45, 1.05, 1.65, 2.15].map((sz, sIdx) => (
                    <mesh key={`st-${sIdx}`} position={[0, 0, sz]}>
                      <boxGeometry args={[0.105, 0.12, 0.26]} />
                      <meshStandardMaterial
                        color="#f8fafc"
                        emissive="#f8fafc"
                        emissiveIntensity={0.45}
                      />
                    </mesh>
                  ))}
                </group>

                {/* Yellow painted STOP box before booth */}
                <mesh position={[5.2, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[1.4, 2.2]} />
                  <meshBasicMaterial color="#facc15" transparent opacity={0.72} />
                </mesh>
                <mesh position={[-5.2, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                  <planeGeometry args={[1.4, 2.2]} />
                  <meshBasicMaterial color="#facc15" transparent opacity={0.72} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}

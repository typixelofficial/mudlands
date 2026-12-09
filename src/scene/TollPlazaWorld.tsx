import { useEffect, useMemo, useRef } from 'react';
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
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillText(subtitle, c.width / 2, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  return tex;
}

/**
 * Generates a crisp, high-contrast scannable MudPay Toll QR Payment Board texture
 * unique to each NH-66 plaza (visually unmistakable through the open driver window).
 */
function createPhysicalQrBoardTexture(plazaName: string, qrCode: string, seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // High-visibility dark navy housing with emerald MudPay header
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = '#059669';
  ctx.fillRect(10, 10, c.width - 20, 74);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SCAN TO PAY TOLL', c.width / 2, 42);
  ctx.fillStyle = '#fef08a';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('MUDPAY QR · SIMULATED', c.width / 2, 70);

  // Crisp white QR backing square
  const qrSize = 264;
  const qrX = (c.width - qrSize) / 2;
  const qrY = 104;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX, qrY, qrSize, qrSize);

  // Deterministic procedural QR matrix (21x21 Version-1 layout with 3 finder squares)
  const cells = 21;
  const pad = 16;
  const cellPx = (qrSize - pad * 2) / cells;
  ctx.fillStyle = '#090d14';

  const drawFinder = (gx: number, gy: number) => {
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 7; col++) {
        const outer = r === 0 || r === 6 || col === 0 || col === 6;
        const inner = r >= 2 && r <= 4 && col >= 2 && col <= 4;
        if (outer || inner) {
          ctx.fillRect(qrX + pad + (gx + col) * cellPx, qrY + pad + (gy + r) * cellPx, cellPx + 0.5, cellPx + 0.5);
        }
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(14, 0);
  drawFinder(0, 14);

  // Deterministic payload bits unique to each plaza seed
  for (let r = 0; r < cells; r++) {
    for (let col = 0; col < cells; col++) {
      const inTL = r < 8 && col < 8;
      const inTR = r < 8 && col >= 13;
      const inBL = r >= 13 && col < 8;
      if (inTL || inTR || inBL) continue;
      const hash = ((r * 37 + col * 17 + seed * 97 + r * col * 13) % 101);
      if (hash % 2 === 0 || (r === 6 && col % 2 === 0) || (col === 6 && r % 2 === 0)) {
        ctx.fillRect(qrX + pad + col * cellPx, qrY + pad + r * cellPx, cellPx + 0.4, cellPx + 0.4);
      }
    }
  }

  // Center MudPay badge
  ctx.fillStyle = '#059669';
  ctx.fillRect(c.width / 2 - 22, qrY + qrSize / 2 - 22, 44, 44);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('₹', c.width / 2, qrY + qrSize / 2 + 7);

  // Plaza ID & Instructions footer
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(plazaName.toUpperCase().slice(0, 26), c.width / 2, 404);

  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(qrCode.slice(-18), c.width / 2, 434);

  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('STOP · OPEN WINDOW · SCAN', c.width / 2, 474);

  // Border outline
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, c.width - 8, c.height - 8);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  return tex;
}

export function TollPlazaWorld() {
  const tollBarriersOpen = useGameStore((s) => s.tollBarriersOpen);
  const armPivotRefs = useRef<Record<string, Array<THREE.Group | null>>>({});
  const attendantRefs = useRef<Array<THREE.Group | null>>([]);

  const plazaMeshes = useMemo(
    () =>
      TOLL_PLAZAS.map((p, idx) => ({
        ...p,
        groundY: getTerrainHeight(p.x, p.z),
        signTex: createTollCanopySign(
          p.name.toUpperCase(),
          'MUDPAY QR TOLL · STOP · OPEN WINDOW · SCAN QR BOARD'
        ),
        qrTex: createPhysicalQrBoardTexture(p.name, p.qrCode, idx + 11),
      })),
    []
  );

  useEffect(() => {
    return () => {
      plazaMeshes.forEach((p) => {
        p.signTex.dispose();
        p.qrTex.dispose();
      });
    };
  }, [plazaMeshes]);

  // Smoothly animate physical barrier arms up (1.35 rad) when paid/open and down (0 rad) when closed
  // + subtle toll booth attendant hand/head idle motion
  useFrame(({ clock }, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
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

    attendantRefs.current.forEach((att, idx) => {
      if (!att) return;
      att.rotation.y = Math.sin(t * 0.9 + idx * 1.4) * 0.28;
    });
  });

  let attendantCursor = 0;

  return (
    <group name="NH66-Toll-Plazas">
      {plazaMeshes.map((plaza) => {
        const isOpen = Boolean(tollBarriersOpen[plaza.id]);
        if (!armPivotRefs.current[plaza.id]) {
          armPivotRefs.current[plaza.id] = [];
        }
        const islandOffsetsZ = plaza.islandOffsetsZ;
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

            {/* 5 Concrete Divider Islands, Steel Columns, Glass Booths, Uniformed Staff & Physical 3D QR Payment Boards */}
            {islandOffsetsZ.map((dz, iIdx) => {
              const isInteriorIsland = iIdx > 0 && iIdx < 4;
              const attIdx = isInteriorIsland ? attendantCursor++ : -1;
              return (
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

                  {/* Glass Toll Collector Cabin + Uniformed Kerala Toll Attendant + Physical 3D QR Boards */}
                  {isInteriorIsland && (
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
                      {/* Animated Uniformed Toll Attendant inside booth */}
                      <group
                        ref={(el) => {
                          if (attIdx >= 0) attendantRefs.current[attIdx] = el;
                        }}
                        position={[0, 1.12, 0]}
                      >
                        <mesh>
                          <cylinderGeometry args={[0.17, 0.21, 0.56, 8]} />
                          <meshStandardMaterial color="#1d4ed8" roughness={0.72} />
                        </mesh>
                        {/* High-vis reflective vest stripe */}
                        <mesh position={[0, 0.04, 0]}>
                          <cylinderGeometry args={[0.185, 0.2, 0.14, 8]} />
                          <meshStandardMaterial color="#facc15" roughness={0.4} />
                        </mesh>
                        <mesh position={[0, 0.42, 0]}>
                          <sphereGeometry args={[0.13, 10, 10]} />
                          <meshStandardMaterial color="#8d5524" roughness={0.75} />
                        </mesh>
                        {/* Visor cap */}
                        <mesh position={[0, 0.52, 0]}>
                          <cylinderGeometry args={[0.135, 0.14, 0.06, 10]} />
                          <meshStandardMaterial color="#0f172a" roughness={0.6} />
                        </mesh>
                      </group>

                      {/* PHYSICAL 3D MUDPAY QR PAYMENT BOARDS ON BOTH APPROACH SIDES & BOTH LANE FACES */}
                      {[-1.55, 1.55].map((bx, bIdx) => (
                        <group key={`qr-stand-${bIdx}`} position={[bx, 0.62, 0]}>
                          {/* Steel pedestal post */}
                          <mesh position={[0, -0.32, 0]} castShadow>
                            <cylinderGeometry args={[0.045, 0.055, 0.72, 8]} />
                            <meshStandardMaterial color="#1e293b" metalness={0.7} roughness={0.35} />
                          </mesh>
                          {/* Illuminated double-sided + angled QR housing facing driver windows */}
                          <mesh castShadow>
                            <boxGeometry args={[0.78, 0.96, 0.88]} />
                            <meshStandardMaterial color="#0f172a" roughness={0.4} metalness={0.5} />
                          </mesh>
                          {/* Status LED halo bar on top of QR kiosk */}
                          <mesh position={[0, 0.51, 0]}>
                            <boxGeometry args={[0.74, 0.06, 0.84]} />
                            <meshStandardMaterial
                              color={isOpen ? '#15803d' : '#d97706'}
                              emissive={isOpen ? '#22c55e' : '#f59e0b'}
                              emissiveIntensity={2.4}
                            />
                          </mesh>
                          {/* Scannable QR face pointing +Z (for eastbound lane right window) */}
                          <mesh position={[0, 0, 0.448]}>
                            <planeGeometry args={[0.68, 0.88]} />
                            <meshStandardMaterial
                              map={plaza.qrTex}
                              emissiveMap={plaza.qrTex}
                              emissive="#ffffff"
                              emissiveIntensity={0.78}
                              roughness={0.22}
                            />
                          </mesh>
                          {/* Scannable QR face pointing -Z (for westbound lane right window) */}
                          <mesh position={[0, 0, -0.448]} rotation={[0, Math.PI, 0]}>
                            <planeGeometry args={[0.68, 0.88]} />
                            <meshStandardMaterial
                              map={plaza.qrTex}
                              emissiveMap={plaza.qrTex}
                              emissive="#ffffff"
                              emissiveIntensity={0.78}
                              roughness={0.22}
                            />
                          </mesh>
                          {/* Scannable QR face pointing toward approaching traffic (-X / +X) */}
                          <mesh
                            position={[bx < 0 ? -0.398 : 0.398, 0, 0]}
                            rotation={[0, bx < 0 ? -Math.PI / 2 : Math.PI / 2, 0]}
                          >
                            <planeGeometry args={[0.68, 0.88]} />
                            <meshStandardMaterial
                              map={plaza.qrTex}
                              emissiveMap={plaza.qrTex}
                              emissive="#ffffff"
                              emissiveIntensity={0.78}
                              roughness={0.22}
                            />
                          </mesh>
                        </group>
                      ))}
                    </group>
                  )}
                </group>
              );
            })}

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

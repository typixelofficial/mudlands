import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

interface RealisticFuelStationProps {
  position: [number, number, number];
  yaw: number;
  isNightOrDusk: boolean;
}

function createPriceTotemTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Deep navy-charcoal monolith backing
  ctx.fillStyle = '#0d1726';
  ctx.fillRect(0, 0, 512, 1024);

  // Top orange-red Kerala petrol bunk header band
  const headerGrad = ctx.createLinearGradient(0, 0, 512, 230);
  headerGrad.addColorStop(0, '#ea580c');
  headerGrad.addColorStop(1, '#c2410c');
  ctx.fillStyle = headerGrad;
  ctx.fillRect(0, 0, 512, 225);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MALABAR', 256, 100);
  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('FUELS · 24x7', 256, 160);
  ctx.font = '600 22px sans-serif';
  ctx.fillStyle = '#fff7ed';
  ctx.fillText('BS-VI HIGH CETANE DIESEL & PETROL', 256, 202);

  // Price rows with glowing digital LED frames
  const rows = [
    { label: 'DIESEL', price: '₹ 98.00', color: '#22c55e', badge: '#14532d' },
    { label: 'PETROL', price: '₹ 107.40', color: '#facc15', badge: '#713f12' },
    { label: 'XP DIESEL', price: '₹ 102.50', color: '#38bdf8', badge: '#0c4a6e' },
  ];

  rows.forEach((row, i) => {
    const y = 265 + i * 195;
    ctx.fillStyle = '#05080d';
    ctx.fillRect(32, y, 448, 165);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    ctx.strokeRect(32, y, 448, 165);

    ctx.fillStyle = row.badge;
    ctx.fillRect(44, y + 14, 175, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(row.label, 58, y + 45);

    ctx.fillStyle = row.color;
    ctx.font = 'bold 74px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(row.price, 460, y + 135);
  });

  // Footer amenities strip
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(28, 865, 456, 128);
  ctx.fillStyle = '#fb923c';
  ctx.font = 'bold 28px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('FREE AIR · WATER · CLEAN BAY', 256, 918);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 24px sans-serif';
  ctx.fillText('MUDPAY & CASH ACCEPTED', 256, 962);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createCanopyFasciaTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1024, 192);

  // Orange & deep blue Indian petroleum stripes
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(0, 0, 1024, 118);
  ctx.fillStyle = '#0f294a';
  ctx.fillRect(0, 132, 1024, 60);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MALABAR FUELS', 512, 82);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('BAY 1 · HIGH-FLOW DIESEL    |    BAY 2 · PETROL & 4x4 DIESEL', 512, 172);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createDispenserFaceTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 256, 384);

  // Header orange stripe
  ctx.fillStyle = '#ea580c';
  ctx.fillRect(0, 0, 256, 62);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MALABAR DIESEL', 128, 40);

  // Digital LCD meter display
  ctx.fillStyle = '#06111c';
  ctx.fillRect(18, 78, 220, 148);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 78, 220, 148);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('SALE ₹', 30, 104);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('0980.00', 226, 132);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('LITRES', 30, 162);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 32px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('10.00 L', 226, 192);

  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('RATE ₹ 98.00 / L', 128, 217);

  // Numeric keypad + brand plate
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(34, 246, 188, 92);
  ctx.fillStyle = '#64748b';
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      ctx.fillRect(46 + c * 42, 258 + r * 26, 32, 18);
    }
  }
  ctx.fillStyle = '#0f294a';
  ctx.fillRect(0, 350, 256, 34);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('ZERO SET · VERIFIED', 128, 373);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function RealisticFuelStation({
  position,
  yaw,
  isNightOrDusk,
}: RealisticFuelStationProps) {
  const { totemTex, fasciaTex, dispenserTex, hoseGeoLeft, hoseGeoRight } = useMemo(() => {
    const leftCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.42, 1.48, 0.22),
      new THREE.Vector3(0.62, 1.02, 0.25),
      new THREE.Vector3(0.56, 0.56, 0.08),
      new THREE.Vector3(0.45, 0.98, -0.14),
    ]);
    const rightCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.42, 1.48, -0.22),
      new THREE.Vector3(-0.62, 1.02, -0.25),
      new THREE.Vector3(-0.56, 0.56, -0.08),
      new THREE.Vector3(-0.45, 0.98, 0.14),
    ]);
    return {
      totemTex: createPriceTotemTexture(),
      fasciaTex: createCanopyFasciaTexture(),
      dispenserTex: createDispenserFaceTexture(),
      hoseGeoLeft: new THREE.TubeGeometry(leftCurve, 18, 0.028, 8, false),
      hoseGeoRight: new THREE.TubeGeometry(rightCurve, 18, 0.028, 8, false),
    };
  }, []);

  useEffect(() => {
    return () => {
      totemTex.dispose();
      fasciaTex.dispose();
      dispenserTex.dispose();
      hoseGeoLeft.dispose();
      hoseGeoRight.dispose();
    };
  }, [totemTex, fasciaTex, dispenserTex, hoseGeoLeft, hoseGeoRight]);

  const ledBoost = isNightOrDusk ? 1.85 : 0.45;

  return (
    <group name="Malabar-Fuels-Station" position={position} rotation={[0, yaw, 0]}>
      {/* Reinforced Concrete Forecourt Apron with Subtle Curb */}
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <boxGeometry args={[14.8, 0.16, 11.4]} />
        <meshStandardMaterial color="#595f68" roughness={0.86} />
      </mesh>
      {/* Yellow Painted Drive-Through Bay Lane Guides & Stop Stripes */}
      {[-3.15, 3.15].map((laneX, idx) => (
        <group key={`lane-${idx}`} position={[laneX, 0.17, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[0.16, 8.8]} />
            <meshStandardMaterial color="#facc15" roughness={0.62} />
          </mesh>
          <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[2.1, 0.22]} />
            <meshStandardMaterial color="#facc15" roughness={0.62} />
          </mesh>
        </group>
      ))}

      {/* Central Elevated Concrete Pump Island with Yellow/Black Hazard Curbing */}
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.68, 0.34, 5.4]} />
        <meshStandardMaterial color="#7b818a" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.18, 2.72]}>
        <boxGeometry args={[1.74, 0.16, 0.08]} />
        <meshStandardMaterial color="#eab308" roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.18, -2.72]}>
        <boxGeometry args={[1.74, 0.16, 0.08]} />
        <meshStandardMaterial color="#eab308" roughness={0.55} />
      </mesh>

      {/* Stainless Steel Island Crash Bollards (4 corners of pump island) */}
      {[
        [-0.7, -2.45],
        [0.7, -2.45],
        [-0.7, 2.45],
        [0.7, 2.45],
      ].map(([bx, bz], i) => (
        <group key={`bollard-${i}`} position={[bx, 0.42, bz]}>
          <mesh position={[0, 0.34, 0]} castShadow>
            <cylinderGeometry args={[0.075, 0.085, 0.68, 10]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.4} metalness={0.35} />
          </mesh>
          <mesh position={[0, 0.56, 0]}>
            <cylinderGeometry args={[0.078, 0.078, 0.14, 10]} />
            <meshStandardMaterial color="#111827" roughness={0.6} />
          </mesh>
        </group>
      ))}

      {/* Twin Multi-Part Digital Fuel Dispensers (with Curved Rubber Hoses & Nozzles) */}
      {[-1.35, 1.35].map((pz, idx) => (
        <group key={`dispenser-${idx}`} position={[0, 0.42, pz]}>
          {/* Stainless steel plinth */}
          <mesh position={[0, 0.08, 0]} castShadow>
            <boxGeometry args={[0.92, 0.16, 0.72]} />
            <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.65} />
          </mesh>
          {/* Main dispenser cabinet */}
          <mesh position={[0, 0.88, 0]} castShadow>
            <boxGeometry args={[0.84, 1.48, 0.64]} />
            <meshStandardMaterial color="#f1f5f9" roughness={0.34} metalness={0.28} />
          </mesh>
          {/* Side chrome frame pillars */}
          {[-0.31, 0.31].map((sz, si) => (
            <mesh key={si} position={[0, 0.88, sz]}>
              <boxGeometry args={[0.88, 1.5, 0.05]} />
              <meshStandardMaterial color="#94a3b8" roughness={0.25} metalness={0.82} />
            </mesh>
          ))}
          {/* Branded Orange Top Cap */}
          <mesh position={[0, 1.66, 0]} castShadow>
            <boxGeometry args={[0.9, 0.24, 0.7]} />
            <meshStandardMaterial color="#ea580c" roughness={0.38} metalness={0.25} />
          </mesh>
          {/* Illuminated Dual-Sided Digital Dispenser Meter Faces */}
          <mesh position={[0.43, 0.98, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[0.56, 0.92]} />
            <meshStandardMaterial
              map={dispenserTex}
              emissive="#1e293b"
              emissiveIntensity={isNightOrDusk ? 0.55 : 0.12}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[-0.43, 0.98, 0]} rotation={[0, -Math.PI / 2, 0]}>
            <planeGeometry args={[0.56, 0.92]} />
            <meshStandardMaterial
              map={dispenserTex}
              emissive="#1e293b"
              emissiveIntensity={isNightOrDusk ? 0.55 : 0.12}
              roughness={0.3}
            />
          </mesh>
          {/* Curved Rubber Fuel Hoses + Fuel Nozzles (Green Diesel / Red Petrol) */}
          <mesh geometry={hoseGeoLeft} castShadow>
            <meshStandardMaterial color="#18181b" roughness={0.88} />
          </mesh>
          <mesh geometry={hoseGeoRight} castShadow>
            <meshStandardMaterial color="#18181b" roughness={0.88} />
          </mesh>
          <mesh position={[0.45, 1.02, -0.15]} rotation={[0.3, 0, -0.15]}>
            <boxGeometry args={[0.07, 0.22, 0.08]} />
            <meshStandardMaterial color="#16a34a" roughness={0.38} metalness={0.35} />
          </mesh>
          <mesh position={[-0.45, 1.02, 0.15]} rotation={[-0.3, 0, 0.15]}>
            <boxGeometry args={[0.07, 0.22, 0.08]} />
            <meshStandardMaterial color="#dc2626" roughness={0.38} metalness={0.35} />
          </mesh>
        </group>
      ))}

      {/* Structural Steel Canopy Columns (mounted cleanly inside central island) */}
      {[-2.25, 2.25].map((pz, i) => (
        <group key={`canopy-col-${i}`} position={[0, 0.42, pz]}>
          <mesh position={[0, 2.25, 0]} castShadow>
            <boxGeometry args={[0.46, 4.5, 0.46]} />
            <meshStandardMaterial color="#0f294a" roughness={0.42} metalness={0.55} />
          </mesh>
          <mesh position={[0, 0.45, 0]}>
            <boxGeometry args={[0.52, 0.9, 0.52]} />
            <meshStandardMaterial color="#ea580c" roughness={0.45} />
          </mesh>
        </group>
      ))}

      {/* Large Illuminated Overhead Kerala Petrol Bunk Canopy */}
      <group position={[0, 5.15, 0]}>
        {/* Structural roof deck */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[12.2, 0.72, 8.8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.45} />
        </mesh>
        {/* Clean white under-canopy soffit ceiling */}
        <mesh position={[0, -0.37, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <planeGeometry args={[11.8, 8.4]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.65} />
        </mesh>
        {/* 6 Recessed Warm-White Under-Canopy LED Light Panels */}
        {[
          [-3.4, -2.1],
          [0, -2.1],
          [3.4, -2.1],
          [-3.4, 2.1],
          [0, 2.1],
          [3.4, 2.1],
        ].map(([lx, lz], i) => (
          <mesh key={`led-${i}`} position={[lx, -0.38, lz]} rotation={[Math.PI / 2, 0, 0]}>
            <planeGeometry args={[1.35, 0.72]} />
            <meshStandardMaterial
              color="#fffbeb"
              emissive="#fef3c7"
              emissiveIntensity={ledBoost}
            />
          </mesh>
        ))}

        {/* Branded Fascia Boards on All 4 Sides of Canopy */}
        <mesh position={[0, 0, 4.44]}>
          <planeGeometry args={[12.1, 0.78]} />
          <meshStandardMaterial
            map={fasciaTex}
            emissive="#7c2d12"
            emissiveIntensity={isNightOrDusk ? 0.5 : 0.08}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[0, 0, -4.44]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[12.1, 0.78]} />
          <meshStandardMaterial
            map={fasciaTex}
            emissive="#7c2d12"
            emissiveIntensity={isNightOrDusk ? 0.5 : 0.08}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[6.14, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[8.7, 0.78]} />
          <meshStandardMaterial
            map={fasciaTex}
            emissive="#7c2d12"
            emissiveIntensity={isNightOrDusk ? 0.5 : 0.08}
            roughness={0.35}
          />
        </mesh>
        <mesh position={[-6.14, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[8.7, 0.78]} />
          <meshStandardMaterial
            map={fasciaTex}
            emissive="#7c2d12"
            emissiveIntensity={isNightOrDusk ? 0.5 : 0.08}
            roughness={0.35}
          />
        </mesh>
      </group>

      {/* Tall Roadside Illuminated Rate Totem Monolith */}
      <group position={[6.8, 0.16, 4.7]}>
        <mesh position={[0, 0.15, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.85, 0.3, 0.85]} />
          <meshStandardMaterial color="#334155" roughness={0.8} />
        </mesh>
        <mesh position={[0, 2.75, 0]} castShadow>
          <boxGeometry args={[1.55, 4.95, 0.42]} />
          <meshStandardMaterial color="#0f172a" roughness={0.38} metalness={0.5} />
        </mesh>
        {/* Front & Back Price Display Panels */}
        <mesh position={[0, 2.75, 0.22]}>
          <planeGeometry args={[1.46, 4.82]} />
          <meshStandardMaterial
            map={totemTex}
            emissive="#1e293b"
            emissiveIntensity={isNightOrDusk ? 0.85 : 0.18}
            roughness={0.3}
          />
        </mesh>
        <mesh position={[0, 2.75, -0.22]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.46, 4.82]} />
          <meshStandardMaterial
            map={totemTex}
            emissive="#1e293b"
            emissiveIntensity={isNightOrDusk ? 0.85 : 0.18}
            roughness={0.3}
          />
        </mesh>
      </group>

      {/* Attendant Sales Office Cabin (positioned clear of both drive-through fuel lanes) */}
      <group position={[-5.8, 0.16, -1.6]}>
        <mesh position={[0, 1.45, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.2, 2.9, 4.0]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.78} />
        </mesh>
        {/* Orange & blue corporate trim band */}
        <mesh position={[0, 2.85, 0]} castShadow>
          <boxGeometry args={[3.45, 0.42, 4.25]} />
          <meshStandardMaterial color="#ea580c" roughness={0.42} />
        </mesh>
        {/* Tinted attendant glass window facing pump bays */}
        <mesh position={[1.62, 1.55, 0]}>
          <boxGeometry args={[0.06, 1.25, 2.7]} />
          <meshStandardMaterial
            color={isNightOrDusk ? '#fde68a' : '#1e3a5f'}
            emissive={isNightOrDusk ? '#fbbf24' : '#000000'}
            emissiveIntensity={isNightOrDusk ? 0.9 : 0}
            roughness={0.18}
            metalness={0.4}
          />
        </mesh>
        {/* Office door */}
        <mesh position={[0, 1.1, 2.02]}>
          <boxGeometry args={[0.96, 2.15, 0.06]} />
          <meshStandardMaterial color="#0f294a" roughness={0.5} />
        </mesh>
      </group>

      {/* Free Air & Water Tyre Inflation Pillar */}
      <group position={[5.2, 0.16, -3.9]}>
        <mesh position={[0, 0.85, 0]} castShadow>
          <boxGeometry args={[0.58, 1.7, 0.44]} />
          <meshStandardMaterial color="#0284c7" roughness={0.38} metalness={0.35} />
        </mesh>
        <mesh position={[0, 1.35, 0.23]}>
          <planeGeometry args={[0.38, 0.34]} />
          <meshStandardMaterial
            color="#0f172a"
            emissive="#38bdf8"
            emissiveIntensity={ledBoost}
          />
        </mesh>
      </group>

      {/* Forecourt Canopy Night Lighting */}
      {isNightOrDusk && (
        <>
          <pointLight position={[0, 4.55, 0]} color="#fff5dc" intensity={24} distance={26} decay={2} />
          <pointLight position={[6.8, 3.6, 5.4]} color="#fdba74" intensity={9} distance={14} decay={2} />
        </>
      )}
    </group>
  );
}

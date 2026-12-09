import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../../store/useGameStore';

/**
 * Physical 3D Driver Smartphone held in the driver's right hand inside the cockpit.
 * Features:
 * - Brushed titanium housing, side volume/power buttons & rear triple-camera island
 * - Reflective glossy OLED screen (clearcoat MeshPhysicalMaterial) driven by live CanvasTexture
 * - Real-time UI reflecting MudPay wallet balance, active QR camera scanner + scanning laser,
 *   detected NH-66 Toll QR board status, Safe Driving warning, or verified payment receipt
 */
export function DriverSmartphone3D() {
  const screenMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const redrawTimerRef = useRef(0);

  const { canvas, ctx, screenTex, mats } = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const context = c.getContext('2d')!;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    return {
      canvas: c,
      ctx: context,
      screenTex: tex,
      mats: {
        chassis: new THREE.MeshStandardMaterial({
          color: '#1e242d',
          roughness: 0.26,
          metalness: 0.86,
        }),
        bezel: new THREE.MeshStandardMaterial({
          color: '#090b0f',
          roughness: 0.2,
          metalness: 0.35,
        }),
        cameraGlass: new THREE.MeshPhysicalMaterial({
          color: '#0f172a',
          roughness: 0.08,
          metalness: 0.5,
          clearcoat: 1.0,
        }),
        lensRing: new THREE.MeshStandardMaterial({
          color: '#94a3b8',
          roughness: 0.18,
          metalness: 0.95,
        }),
      },
    };
  }, []);

  useEffect(() => {
    return () => {
      screenTex.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [screenTex, mats]);

  useFrame(({ clock }, dt) => {
    const state = useGameStore.getState();
    const isVisible = state.phoneState !== 'stowed';
    if (!isVisible) return;

    redrawTimerRef.current += dt;
    if (redrawTimerRef.current < 0.085) return;
    redrawTimerRef.current = 0;

    const W = canvas.width;
    const H = canvas.height;
    const t = clock.getElapsedTime();

    // Background
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0c121b');
    bg.addColorStop(1, '#090d14');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Status bar
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('MUD-OS 5G', 16, 26);
    ctx.fillStyle = '#22c55e';
    ctx.fillText('94%', W - 46, 26);

    // Header pill
    ctx.fillStyle = '#141e2e';
    ctx.fillRect(14, 42, W - 28, 42);
    ctx.fillStyle = '#f97316';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('MudPay', 24, 69);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`₹${state.moneyInr.toLocaleString('en-IN')}`, W - 24, 68);
    ctx.textAlign = 'left';

    if (state.safeDrivePhoneBlocked) {
      ctx.fillStyle = '#7f1d1d';
      ctx.fillRect(16, 118, W - 32, 185);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.strokeRect(16, 118, W - 32, 185);
      ctx.fillStyle = '#fecaca';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SAFE DRIVE', W / 2, 174);
      ctx.fillText('LOCK ACTIVE', W / 2, 202);
      ctx.font = '14px sans-serif';
      ctx.fillStyle = '#fca5a5';
      ctx.fillText('Stop vehicle to scan', W / 2, 245);
      ctx.fillText('Toll QR Board', W / 2, 266);
      ctx.textAlign = 'left';
    } else if (state.phoneMode === 'receipt' && state.lastTollReceipt) {
      ctx.fillStyle = '#052e16';
      ctx.fillRect(16, 108, W - 32, 250);
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 3;
      ctx.strokeRect(16, 108, W - 32, 250);

      ctx.fillStyle = '#4ade80';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAID ✓', W / 2, 158);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px monospace';
      ctx.fillText(`₹${state.lastTollReceipt.amountInr}`, W / 2, 208);
      ctx.fillStyle = '#bbf7d0';
      ctx.font = '13px monospace';
      ctx.fillText(state.lastTollReceipt.receiptNo, W / 2, 246);
      ctx.fillText('BARRIER RAISED', W / 2, 286);
      ctx.fillStyle = '#86efac';
      ctx.font = '12px sans-serif';
      ctx.fillText(state.lastTollReceipt.plazaName.slice(0, 22), W / 2, 320);
      ctx.textAlign = 'left';
    } else if (state.phoneMode === 'qr_scanner') {
      // Live QR camera viewfinder
      ctx.fillStyle = '#05080d';
      ctx.fillRect(18, 102, W - 36, 228);

      // Subtle simulated QR board target inside viewfinder when near plaza
      if (state.detectedQrBoard) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(W / 2 - 42, 152, 84, 84);
        ctx.fillStyle = '#0f172a';
        for (let r = 0; r < 6; r++) {
          for (let col = 0; col < 6; col++) {
            if ((r + col * 2 + (r % 2)) % 3 !== 0) {
              ctx.fillRect(W / 2 - 36 + col * 12, 158 + r * 12, 9, 9);
            }
          }
        }
      }

      // Corner brackets
      ctx.strokeStyle = state.detectedQrBoard ? '#22c55e' : '#f59e0b';
      ctx.lineWidth = 4;
      const bx = 34;
      const by = 118;
      const bw = W - 68;
      const bh = 192;
      ctx.beginPath();
      ctx.moveTo(bx, by + 26); ctx.lineTo(bx, by); ctx.lineTo(bx + 26, by);
      ctx.moveTo(bx + bw - 26, by); ctx.lineTo(bx + bw, by); ctx.lineTo(bx + bw, by + 26);
      ctx.moveTo(bx, by + bh - 26); ctx.lineTo(bx, by + bh); ctx.lineTo(bx + 26, by + bh);
      ctx.moveTo(bx + bw - 26, by + bh); ctx.lineTo(bx + bw, by + bh); ctx.lineTo(bx + bw, by + bh - 26);
      ctx.stroke();

      // Animated scanning laser line
      const laserY = by + 10 + ((Math.sin(t * 4.5) + 1) * 0.5) * (bh - 20);
      ctx.strokeStyle = state.detectedQrBoard ? '#4ade80' : '#fb923c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(bx + 8, laserY);
      ctx.lineTo(bx + bw - 8, laserY);
      ctx.stroke();

      // Status readout
      ctx.fillStyle = '#111827';
      ctx.fillRect(18, 344, W - 36, 134);
      ctx.fillStyle = state.detectedQrBoard ? '#4ade80' : '#fbbf24';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText(
        state.detectedQrBoard ? 'TOLL QR RECOGNIZED' : 'AIM AT TOLL QR BOARD',
        28,
        372
      );
      if (state.detectedQrBoard) {
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 26px monospace';
        ctx.fillText(`₹${state.detectedQrBoard.feeInr}`, 28, 410);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '13px sans-serif';
        ctx.fillText(state.detectedQrBoard.plazaName.slice(0, 22), 28, 434);
        // Progress bar
        ctx.fillStyle = '#1f2937';
        ctx.fillRect(28, 450, W - 56, 12);
        ctx.fillStyle = '#22c55e';
        ctx.fillRect(28, 450, ((W - 56) * Math.min(100, state.phoneScanProgress)) / 100, 12);
      } else {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '13px sans-serif';
        ctx.fillText('Stop at toll booth &', 28, 404);
        ctx.fillText('open right window', 28, 424);
      }
    } else {
      // MudPay Home Screen
      ctx.fillStyle = '#162032';
      ctx.fillRect(16, 106, W - 32, 118);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px sans-serif';
      ctx.fillText('DRIVER WALLET', 28, 134);
      ctx.fillStyle = '#34d399';
      ctx.font = 'bold 30px monospace';
      ctx.fillText(`₹${state.moneyInr.toLocaleString('en-IN')}`, 28, 178);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '12px sans-serif';
      ctx.fillText('Simulated In-Game Currency', 28, 206);

      // Quick app tiles
      const tiles = [
        { label: 'SCAN QR', color: '#ea580c', y: 244 },
        { label: 'RECEIPTS', color: '#0284c7', y: 314 },
        { label: 'GPS NAV', color: '#16a34a', y: 384 },
      ];
      for (const tile of tiles) {
        ctx.fillStyle = tile.color;
        ctx.fillRect(16, tile.y, W - 32, 54);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tile.label, W / 2, tile.y + 33);
        ctx.textAlign = 'left';
      }
    }

    // Home bar
    ctx.fillStyle = '#475569';
    ctx.fillRect(W / 2 - 42, H - 16, 84, 5);

    screenTex.needsUpdate = true;

    if (screenMatRef.current) {
      screenMatRef.current.emissiveIntensity = state.phoneState === 'active' ? 1.35 : 0.8;
    }
  });

  return (
    <group name="Physical-Driver-Smartphone">
      {/* Main chamfered titanium smartphone body (7.6cm W x 15.6cm H x 0.9cm D) */}
      <mesh material={mats.chassis} castShadow>
        <boxGeometry args={[0.078, 0.158, 0.01]} />
      </mesh>
      {/* Front glass bezel */}
      <mesh position={[0, 0, 0.0052]} material={mats.bezel}>
        <boxGeometry args={[0.074, 0.152, 0.0014]} />
      </mesh>
      {/* Live Illuminated Glossy OLED Screen facing driver (+Z local) */}
      <mesh position={[0, 0, 0.0063]}>
        <planeGeometry args={[0.068, 0.142]} />
        <meshPhysicalMaterial
          ref={screenMatRef}
          map={screenTex}
          emissiveMap={screenTex}
          emissive="#ffffff"
          emissiveIntensity={1.25}
          roughness={0.08}
          metalness={0.05}
          clearcoat={1.0}
          clearcoatRoughness={0.06}
        />
      </mesh>
      {/* Rear Triple-Camera Island (-Z local) */}
      <group position={[-0.016, 0.048, -0.0062]}>
        <mesh material={mats.cameraGlass}>
          <boxGeometry args={[0.032, 0.036, 0.003]} />
        </mesh>
        {[
          [-0.007, 0.008],
          [-0.007, -0.008],
          [0.007, 0],
        ].map(([lx, ly], i) => (
          <mesh key={`lens-${i}`} position={[lx, ly, -0.002]} rotation={[Math.PI / 2, 0, 0]} material={mats.lensRing}>
            <cylinderGeometry args={[0.0052, 0.0052, 0.002, 10]} />
          </mesh>
        ))}
      </group>
      {/* Side power & volume keys */}
      <mesh position={[0.04, 0.02, 0]} material={mats.lensRing}>
        <boxGeometry args={[0.002, 0.022, 0.004]} />
      </mesh>
      <mesh position={[-0.04, 0.032, 0]} material={mats.lensRing}>
        <boxGeometry args={[0.002, 0.03, 0.004]} />
      </mesh>
    </group>
  );
}

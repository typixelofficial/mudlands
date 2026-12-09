import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { BILLBOARD_SLOTS } from '../world/roadNetwork';
import { getTerrainHeight } from '../world/terrain';
import type { BillboardAdRecord, BillboardLocationId } from '../types/platform';

interface BillboardAdSystemProps {
  vehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}

function createPlaceholderBillboardTexture(roadLabel: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 384;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, c.width, c.height);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(1, '#1e293b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 10;
  ctx.strokeRect(14, 14, c.width - 28, c.height - 28);

  ctx.fillStyle = '#f59e0b';
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MUDLANDS ROAD MEDIA', c.width / 2, 118);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 48px "Chakra Petch", sans-serif';
  ctx.fillText('AD SPACE AVAILABLE', c.width / 2, 192);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 24px "JetBrains Mono", monospace';
  ctx.fillText(roadLabel.toUpperCase(), c.width / 2, 266);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 6;
  return tex;
}

export function BillboardAdSystem({ vehiclePosRef }: BillboardAdSystemProps) {
  const [activeAdsBySlot, setActiveAdsBySlot] = useState<
    Partial<Record<BillboardLocationId, BillboardAdRecord>>
  >({});
  const [loadedTextures, setLoadedTextures] = useState<Record<string, THREE.Texture>>({});
  const loadedUrlsRef = useRef<Map<string, THREE.Texture>>(new Map());
  const impressionCooldownRef = useRef<Map<string, number>>(new Map());
  const checkTimerRef = useRef(0);

  const slotData = useMemo(
    () =>
      BILLBOARD_SLOTS.map((slot) => ({
        ...slot,
        groundY: getTerrainHeight(slot.x, slot.z),
        fallbackTex: createPlaceholderBillboardTexture(slot.roadLabel),
      })),
    []
  );

  useEffect(() => {
    let mounted = true;
    const loader = new THREE.TextureLoader();

    const fetchActiveAds = async () => {
      try {
        const res = await fetch('/api/ads/active', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { ads?: BillboardAdRecord[] };
        if (!mounted || !Array.isArray(data.ads)) return;

        const map: Partial<Record<BillboardLocationId, BillboardAdRecord>> = {};
        for (const ad of data.ads) {
          if (!map[ad.locationId]) {
            map[ad.locationId] = ad;
          }
        }
        setActiveAdsBySlot(map);

        // Load real textures for any new uploaded image URLs
        for (const ad of Object.values(map)) {
          if (!ad || !ad.imageUrl || loadedUrlsRef.current.has(ad.imageUrl)) continue;
          loader.load(
            ad.imageUrl,
            (tex) => {
              if (!mounted) {
                tex.dispose();
                return;
              }
              tex.colorSpace = THREE.SRGBColorSpace;
              tex.anisotropy = 8;
              tex.needsUpdate = true;
              loadedUrlsRef.current.set(ad.imageUrl, tex);
              setLoadedTextures((prev) => ({ ...prev, [ad.imageUrl]: tex }));
            },
            undefined,
            () => {
              // Keep clean fallback if image fails to load
            }
          );
        }
      } catch {
        // Offline or server busy; keep current billboard state
      }
    };

    void fetchActiveAds();
    const interval = window.setInterval(fetchActiveAds, 18000);
    const onAdsUpdated = () => {
      void fetchActiveAds();
    };
    window.addEventListener('mudlands-ads-updated', onAdsUpdated);

    return () => {
      mounted = false;
      window.clearInterval(interval);
      window.removeEventListener('mudlands-ads-updated', onAdsUpdated);
      loadedUrlsRef.current.forEach((tex) => tex.dispose());
      loadedUrlsRef.current.clear();
    };
  }, []);

  // Measure real in-game impressions when player drives within 55m of an active billboard
  useFrame((_, delta) => {
    checkTimerRef.current += delta;
    if (checkTimerRef.current < 1.2) return;
    checkTimerRef.current = 0;

    const px = vehiclePosRef.current.x;
    const pz = vehiclePosRef.current.z;
    const now = Date.now();

    for (const slot of BILLBOARD_SLOTS) {
      const ad = activeAdsBySlot[slot.id];
      if (!ad) continue;
      const dist = Math.hypot(px - slot.x, pz - slot.z);
      if (dist <= 56) {
        const lastSent = impressionCooldownRef.current.get(ad.id) ?? 0;
        if (now - lastSent > 45_000) {
          impressionCooldownRef.current.set(ad.id, now);
          void fetch('/api/ads/impression', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ adId: ad.id }),
          }).catch(() => {});
        }
      }
    }
  });

  return (
    <group name="Kerala-Roadside-Billboards">
      {slotData.map((slot) => {
        const ad = activeAdsBySlot[slot.id];
        const displayTex = (ad && loadedTextures[ad.imageUrl]) || slot.fallbackTex;
        const boardCenterY = slot.poleHeightM + slot.heightM * 0.5;

        return (
          <group
            key={slot.id}
            position={[slot.x, slot.groundY, slot.z]}
            rotation={[0, slot.yaw, 0]}
          >
            {/* Concrete foundation plinth */}
            <mesh position={[0, 0.25, 0]} receiveShadow>
              <boxGeometry args={[2.2, 0.5, 1.6]} />
              <meshStandardMaterial color="#64748b" roughness={0.9} />
            </mesh>

            {/* Twin galvanized steel support pylons */}
            <mesh position={[-slot.widthM * 0.28, slot.poleHeightM * 0.5 + 0.2, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.22, slot.poleHeightM + 0.6, 10]} />
              <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.35} />
            </mesh>
            <mesh position={[slot.widthM * 0.28, slot.poleHeightM * 0.5 + 0.2, 0]} castShadow>
              <cylinderGeometry args={[0.18, 0.22, slot.poleHeightM + 0.6, 10]} />
              <meshStandardMaterial color="#475569" metalness={0.78} roughness={0.35} />
            </mesh>

            {/* Heavy billboard steel backing cabinet & trim frame */}
            <mesh position={[0, boardCenterY, 0]} castShadow>
              <boxGeometry args={[slot.widthM + 0.36, slot.heightM + 0.36, 0.38]} />
              <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.42} />
            </mesh>

            {/* Front & Back Display Faces (admin-uploaded artwork renders natively) */}
            <mesh position={[0, boardCenterY, 0.21]}>
              <planeGeometry args={[slot.widthM, slot.heightM]} />
              <meshStandardMaterial
                map={displayTex}
                roughness={0.32}
                metalness={0.04}
                emissive={ad ? '#ffffff' : '#1e293b'}
                emissiveMap={ad ? displayTex : undefined}
                emissiveIntensity={ad ? 0.22 : 0.1}
              />
            </mesh>
            <mesh position={[0, boardCenterY, -0.21]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[slot.widthM, slot.heightM]} />
              <meshStandardMaterial
                map={displayTex}
                roughness={0.32}
                metalness={0.04}
                emissive={ad ? '#ffffff' : '#1e293b'}
                emissiveMap={ad ? displayTex : undefined}
                emissiveIntensity={ad ? 0.22 : 0.1}
              />
            </mesh>

            {/* Top Floodlight Hoods */}
            {[-slot.widthM * 0.3, 0, slot.widthM * 0.3].map((lx, lIdx) => (
              <group key={`fl-${lIdx}`} position={[lx, boardCenterY + slot.heightM * 0.5 + 0.25, 0.72]}>
                <mesh>
                  <boxGeometry args={[0.42, 0.12, 0.28]} />
                  <meshStandardMaterial color="#0f172a" roughness={0.5} />
                </mesh>
                <mesh position={[0, -0.07, 0]}>
                  <boxGeometry args={[0.32, 0.04, 0.18]} />
                  <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.6} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}

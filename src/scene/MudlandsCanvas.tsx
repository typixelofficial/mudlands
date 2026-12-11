import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { generateMud01Props } from '../world/terrain';
import { useGameStore } from '../store/useGameStore';
import { detectSoftwareGl } from './detectSoftwareGl';
import { getGraphicsPreset, perfMonitor } from './graphicsConfig';
import { EnvironmentRig } from './EnvironmentRig';
import { VillageValleyWorld } from './VillageValleyWorld';
import { KeralaRoadInfrastructure } from './KeralaRoadInfrastructure';
import { TollPlazaWorld } from './TollPlazaWorld';
import { BillboardAdSystem } from './BillboardAdSystem';
import { KeralaLivingWorldNpcs } from './KeralaLivingWorldNpcs';
import { KeralaWorldStreamer } from './KeralaWorldStreamer';
import { GameSimulationLoop } from './GameSimulationLoop';
import { RemotePlayersLayer } from './RemotePlayersLayer';

/**
 * Isolated full-viewport React Three Fiber 3D WebGL Canvas for MUDLANDS.
 * Configures tight 0.06m near plane for first-person cockpit clarity, ACES filmic tone mapping,
 * PCFSoftShadowMap, 5-tier scalable graphics presets (Very Low -> Ultra), and context-loss recovery.
 */
export function MudlandsCanvas() {
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const resolutionScale = useGameStore((s) => s.displaySettings.resolutionScale);
  const keralaWorldOrigin = useGameStore((s) => s.keralaWorldOrigin);
  const propsLayout = useMemo(() => generateMud01Props(), []);
  const vehiclePosRef = useRef(new THREE.Vector3(0, 2.5, 18));
  const [contextLost, setContextLost] = useState(false);

  const showMud01 =
    Math.abs(keralaWorldOrigin.x) < 1 && Math.abs(keralaWorldOrigin.z) < 1;

  if (contextLost) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#0e1013] text-center p-6">
        <p className="font-display text-2xl font-bold tracking-wider text-white">MUDLANDS</p>
        <p className="mt-2 text-sm text-zinc-400 max-w-md">
          WebGL graphics context was interrupted. Click below to restore the 3D driving viewport.
        </p>
        <button
          type="button"
          onClick={() => setContextLost(false)}
          className="mt-5 px-5 py-2.5 bg-orange-500 hover:bg-orange-400 text-zinc-950 font-semibold text-sm rounded transition-colors"
        >
          Restore 3D Viewport
        </button>
      </div>
    );
  }

  const preset = getGraphicsPreset(graphicsQuality);
  const minDpr = Math.max(0.6, Math.min(2.0, preset.dprRange[0] * resolutionScale));
  const maxDpr = Math.max(minDpr, Math.min(2.2, preset.dprRange[1] * resolutionScale));
  const dpr: number | [number, number] = isSoftwareGl ? 1 : [minDpr, maxDpr];
  perfMonitor.setDynamicDprScale(maxDpr);

  const enableShadows = !isSoftwareGl && preset.shadowsEnabled;

  return (
    <div className="fixed inset-0 w-full h-full bg-[#0e1013]">
      <Canvas
        shadows={enableShadows ? 'percentage' : false}
        dpr={dpr}
        camera={{ fov: 64, near: 0.06, far: 1050, position: [0, 5.5, 26] }}
        gl={{
          antialias: !isSoftwareGl && preset.antialias,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
          const canvas = gl.domElement;
          canvas.addEventListener(
            'webglcontextlost',
            (e) => {
              e.preventDefault();
              setContextLost(true);
            },
            false
          );
          canvas.addEventListener(
            'webglcontextrestored',
            () => {
              setContextLost(false);
            },
            false
          );
        }}
      >
        <EnvironmentRig vehiclePosRef={vehiclePosRef} />
        {showMud01 && (
          <>
            <VillageValleyWorld propsLayout={propsLayout} />
            <KeralaRoadInfrastructure />
            <TollPlazaWorld />
            <BillboardAdSystem vehiclePosRef={vehiclePosRef} />
            <KeralaLivingWorldNpcs propsLayout={propsLayout} vehiclePosRef={vehiclePosRef} />
          </>
        )}
        <KeralaWorldStreamer vehiclePosRef={vehiclePosRef} />
        <RemotePlayersLayer vehiclePosRef={vehiclePosRef} />
        <GameSimulationLoop propsLayout={propsLayout} vehiclePosRef={vehiclePosRef} />
      </Canvas>
    </div>
  );
}

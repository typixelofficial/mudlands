import { useGameStore } from '../store/useGameStore';

export function LoadingOverlay() {
  const isPhysicsReady = useGameStore((s) => s.isPhysicsReady);

  if (isPhysicsReady) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06080d] text-white px-6">
      <div className="w-full max-w-md border border-white/12 border-t-2 border-t-[#38bdf8] bg-[#0b0e14]/95 p-8 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        <div className="h-[2px] w-12 bg-[#38bdf8] mb-5" />
        <h1 className="font-display text-5xl font-medium tracking-[0.2em] text-white uppercase leading-none">
          MUDLANDS
        </h1>
        <p className="mt-2 font-mono text-[10px] tracking-[0.26em] text-[#38bdf8] uppercase">
          KERALA OPEN WORLD · LOADING SESSION
        </p>

        <div className="mt-8 space-y-2 text-xs text-zinc-400">
          <div className="flex items-center justify-between">
            <span>Streaming Kerala Terrain &amp; Vehicles</span>
            <span className="font-mono text-[11px] text-zinc-300">Rapier3D</span>
          </div>
          <div className="h-1 w-full bg-white/10 overflow-hidden">
            <div className="h-full w-2/3 bg-[#38bdf8] transition-transform duration-300" />
          </div>
        </div>
      </div>
    </div>
  );
}

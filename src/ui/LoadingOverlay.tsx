import { useGameStore } from '../store/useGameStore';

export function LoadingOverlay() {
  const isPhysicsReady = useGameStore((s) => s.isPhysicsReady);

  if (isPhysicsReady) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0e1013] text-white px-6">
      <div className="w-full max-w-md border border-white/10 bg-[#14171c] p-8">
        <div className="h-1 w-14 bg-orange-500 mb-5" />
        <h1 className="font-display text-4xl font-bold tracking-[0.14em] text-white">
          MUDLANDS
        </h1>
        <p className="mt-1.5 text-xs font-medium tracking-[0.22em] text-orange-400">
          OFFROAD. EXPLORE. CONQUER.
        </p>

        <div className="mt-8 space-y-2 text-xs text-zinc-400">
          <div className="flex items-center justify-between">
            <span>Loading MUD-01 · Village Valley</span>
            <span className="font-mono text-zinc-300">Rapier3D</span>
          </div>
          <div className="h-1.5 w-full bg-zinc-800 overflow-hidden">
            <div className="h-full w-2/3 bg-orange-500 transition-transform duration-300" />
          </div>
        </div>
      </div>
    </div>
  );
}

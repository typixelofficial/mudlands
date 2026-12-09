import { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Fuel,
  IndianRupee,
  Wrench,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import {
  buildRepairQuote,
  FUEL_PRICE_PER_LITER_INR,
  type RepairLineItem,
} from '../physics/damageAndRollover';
import { soundEngine } from '../audio/soundEngine';

function formatInr(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString('en-IN')}`;
}

export function ServiceStationModal() {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const serviceZoneHint = useGameStore((s) => s.serviceZoneHint);
  const telemetry = useGameStore((s) => s.telemetry);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const purchaseFuel = useGameStore((s) => s.purchaseFuel);
  const purchaseRepair = useGameStore((s) => s.purchaseRepair);
  const requestFreeWash = useGameStore((s) => s.requestFreeWash);

  const quote = useMemo(() => buildRepairQuote(telemetry.components), [telemetry.components]);

  if (activePanel !== 'service') return null;

  const missingLiters = Math.max(0, telemetry.fuelCapacityLiters - telemetry.fuelLiters);
  const fullRefuelCost = Math.ceil(missingLiters * FUEL_PRICE_PER_LITER_INR);
  const maxAffordableLiters = Math.min(
    missingLiters,
    Math.floor(moneyInr / FUEL_PRICE_PER_LITER_INR)
  );

  const handleBuyFuel = (liters: number) => {
    const clampedLiters = Math.min(missingLiters, liters);
    if (clampedLiters < 0.25) return;
    const cost = Math.ceil(clampedLiters * FUEL_PRICE_PER_LITER_INR);
    if (moneyInr < cost) return;
    soundEngine.unlock();
    purchaseFuel(clampedLiters, cost);
  };

  const handleRepairItem = (item: RepairLineItem) => {
    if (!item.needsRepair || moneyInr < item.costInr) return;
    soundEngine.unlock();
    purchaseRepair(item.key, item.costInr);
  };

  const handleRepairAll = () => {
    if (quote.totalCostInr <= 0 || moneyInr < quote.totalCostInr) return;
    soundEngine.unlock();
    purchaseRepair('all', quote.totalCostInr);
  };

  const categories: Array<{ id: RepairLineItem['category']; title: string }> = [
    { id: 'powertrain', title: 'Engine, Cooling, Gearbox & Fuel' },
    { id: 'chassis', title: 'Brakes, Bodywork & Lighting' },
    { id: 'suspension', title: '4-Corner Suspension Struts' },
    { id: 'tyres', title: 'Off-Road Tyres & Puncture Repair' },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/55 pointer-events-auto">
      <div className="w-[min(560px,calc(100vw-2rem))] max-h-[calc(100vh-3rem)] flex flex-col bg-[#12151a] border border-white/15 rounded-md text-zinc-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#171b22]">
          <div className="flex items-center gap-2.5 min-w-0">
            {serviceZoneHint === 'fuel' ? (
              <Fuel className="w-4 h-4 text-orange-400 shrink-0" />
            ) : (
              <Wrench className="w-4 h-4 text-orange-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold tracking-wider text-white truncate">
                {serviceZoneHint === 'fuel'
                  ? 'MALABAR FUELS — DIESEL PUMP'
                  : serviceZoneHint === 'garage'
                    ? 'GHATS 4x4 REPAIR GARAGE'
                    : 'SERVICE STATION'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {serviceZoneHint === 'fuel'
                  ? `High-Cetane Off-Road Diesel · ${formatInr(FUEL_PRICE_PER_LITER_INR)} / Liter`
                  : 'Itemized Mechanical Inspection & Genuine Parts'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">Wallet</p>
              <p className="font-mono text-sm font-bold text-emerald-400 tabular-nums flex items-center justify-end gap-0.5">
                <IndianRupee className="w-3.5 h-3.5" />
                <span>{Math.round(moneyInr).toLocaleString('en-IN')}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={closePanels}
              aria-label="Close service modal"
              className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {serviceZoneHint === 'none' ? (
            <div className="py-8 text-center space-y-2">
              <AlertTriangle className="w-6 h-6 text-orange-400 mx-auto" />
              <p className="text-sm font-medium text-white">Vehicle is outside the service bay</p>
              <p className="text-xs text-zinc-400">
                Park inside Malabar Fuels or Ghats 4x4 Repair Garage near Village Square to refuel
                or repair components.
              </p>
            </div>
          ) : serviceZoneHint === 'fuel' ? (
            <div className="space-y-4">
              {/* Tank status */}
              <div className="p-3.5 rounded bg-[#0c0e11] border border-white/10 space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs text-zinc-400">Diesel Tank Level</span>
                  <span className="font-mono text-sm font-bold text-white tabular-nums">
                    {telemetry.fuelLiters.toFixed(1)} / {telemetry.fuelCapacityLiters} L (
                    {Math.round(telemetry.fuelPct)}%)
                  </span>
                </div>
                <div className="h-2.5 w-full bg-[#181c22] border border-white/10 overflow-hidden">
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${Math.min(100, Math.max(0, telemetry.fuelPct))}%`,
                      backgroundColor:
                        telemetry.fuelPct < 15
                          ? '#ef4444'
                          : telemetry.fuelPct < 35
                            ? '#f97316'
                            : '#22c55e',
                    }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono">
                  <span>Empty Space: {missingLiters.toFixed(1)} L</span>
                  <span>Full Tank Cost: {formatInr(fullRefuelCost)}</span>
                </div>
              </div>

              {telemetry.warnings.fuelLeak && (
                <div className="p-3 rounded bg-red-500/12 border border-red-500/40 flex items-start gap-2.5 text-xs text-red-200">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <p>
                    Fuel tank is punctured and actively leaking diesel. Drive across to Ghats 4x4
                    Repair Garage to seal the tank after refuelling.
                  </p>
                </div>
              )}

              {missingLiters < 0.3 ? (
                <div className="p-4 rounded bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Your 68L diesel tank is completely full. Ready for the trails.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { label: '+10 Liters', liters: Math.min(10, missingLiters) },
                    { label: '+25 Liters', liters: Math.min(25, missingLiters) },
                    { label: 'Fill Full Tank', liters: missingLiters },
                  ].map((opt) => {
                    const cost = Math.ceil(opt.liters * FUEL_PRICE_PER_LITER_INR);
                    const disabled = opt.liters < 0.25 || moneyInr < cost;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        disabled={disabled}
                        onClick={() => handleBuyFuel(opt.liters)}
                        className={`p-3 rounded border text-left transition-colors ${
                          disabled
                            ? 'bg-[#15181e] border-white/6 text-zinc-500 cursor-not-allowed'
                            : 'bg-[#1a1f27] border-orange-500/45 hover:bg-orange-500 hover:text-zinc-950 text-white'
                        }`}
                      >
                        <p className="font-display text-xs font-bold tracking-wider">{opt.label}</p>
                        <p className="mt-1 font-mono text-xs tabular-nums opacity-85">
                          +{opt.liters.toFixed(1)} L · {formatInr(cost)}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {missingLiters >= 1 && moneyInr < fullRefuelCost && maxAffordableLiters >= 1 && (
                <button
                  type="button"
                  onClick={() => handleBuyFuel(maxAffordableLiters)}
                  className="w-full py-2.5 px-3 rounded bg-orange-500/20 border border-orange-500/60 hover:bg-orange-500 hover:text-zinc-950 text-xs font-display font-bold tracking-wider text-orange-300 transition-colors"
                >
                  Buy Max Affordable ({maxAffordableLiters} L ·{' '}
                  {formatInr(maxAffordableLiters * FUEL_PRICE_PER_LITER_INR)})
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Summary banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded bg-[#0c0e11] border border-white/10">
                <div>
                  <p className="text-xs text-zinc-400">Overall Mechanical Wear</p>
                  <p className="font-display text-base font-bold text-white tabular-nums">
                    {Math.round(telemetry.damagePct)}% Wear
                    {telemetry.isOverheating && (
                      <span className="ml-2 text-xs text-red-400">· Cooling Flush Needed</span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundEngine.unlock();
                      requestFreeWash();
                    }}
                    className="px-3 py-1.5 rounded bg-[#1a2029] hover:bg-[#232b36] border border-white/12 text-xs text-sky-300 flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Droplets className="w-3.5 h-3.5" />
                    <span>Wash Mud (Free)</span>
                  </button>
                  <button
                    type="button"
                    disabled={quote.totalCostInr <= 0 || moneyInr < quote.totalCostInr}
                    onClick={handleRepairAll}
                    className={`px-3 py-1.5 rounded font-display text-xs font-bold tracking-wider transition-colors whitespace-nowrap ${
                      quote.totalCostInr <= 0 || moneyInr < quote.totalCostInr
                        ? 'bg-[#1a1e24] text-zinc-500 border border-white/8 cursor-not-allowed'
                        : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                    }`}
                  >
                    {quote.totalCostInr > 0
                      ? `Repair All (${formatInr(quote.totalCostInr)})`
                      : 'All Systems Optimal'}
                  </button>
                </div>
              </div>

              {/* Itemized component list */}
              <div className="space-y-3">
                {categories.map((cat) => {
                  const catItems = quote.items.filter((it) => it.category === cat.id);
                  return (
                    <div key={cat.id} className="space-y-1.5">
                      <h3 className="text-[11px] font-display font-semibold tracking-wider uppercase text-zinc-400">
                        {cat.title}
                      </h3>
                      <div className="divide-y divide-white/8 border border-white/10 rounded bg-[#0c0e11]">
                        {catItems.map((item) => {
                          const canAfford = moneyInr >= item.costInr;
                          const healthColor =
                            item.healthPct < 35
                              ? 'text-red-400'
                              : item.healthPct < 70
                                ? 'text-amber-400'
                                : 'text-emerald-400';
                          return (
                            <div
                              key={item.key}
                              className="px-3 py-2 flex items-center justify-between gap-3"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-medium text-zinc-100 truncate">
                                    {item.label}
                                  </span>
                                  <span className={`font-mono text-[11px] font-semibold ${healthColor}`}>
                                    {item.healthPct}%
                                  </span>
                                </div>
                                <p className="text-[11px] text-zinc-500">{item.statusText}</p>
                              </div>

                              {item.needsRepair ? (
                                <button
                                  type="button"
                                  disabled={!canAfford}
                                  onClick={() => handleRepairItem(item)}
                                  className={`px-2.5 py-1 rounded text-xs font-mono font-semibold whitespace-nowrap transition-colors ${
                                    canAfford
                                      ? 'bg-orange-500/20 border border-orange-500/60 text-orange-300 hover:bg-orange-500 hover:text-zinc-950'
                                      : 'bg-[#171a20] border border-white/8 text-zinc-500 cursor-not-allowed'
                                  }`}
                                >
                                  Repair · {formatInr(item.costInr)}
                                </button>
                              ) : (
                                <span className="text-[11px] font-mono text-zinc-500 whitespace-nowrap">
                                  OK
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

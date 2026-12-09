import { useEffect, useMemo, useRef, useState } from 'react';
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
  const purchaseOneClickService = useGameStore((s) => s.purchaseOneClickService);
  const requestFreeWash = useGameStore((s) => s.requestFreeWash);

  const [isPumping, setIsPumping] = useState(false);
  const [sessionLiters, setSessionLiters] = useState(0);
  const [sessionRupees, setSessionRupees] = useState(0);
  const pumpTimerRef = useRef<number | null>(null);

  const quote = useMemo(() => buildRepairQuote(telemetry.components), [telemetry.components]);

  const missingLiters = Math.max(0, telemetry.fuelCapacityLiters - telemetry.fuelLiters);
  const fullRefuelCost = Math.ceil(missingLiters * FUEL_PRICE_PER_LITER_INR);
  const oneClickTotalCost = Math.max(
    quote.totalCostInr + (missingLiters >= 1 ? fullRefuelCost : 0),
    telemetry.damagePct > 4 || telemetry.isOverheating || missingLiters >= 1 ? 150 : 0
  );

  // Stop live fuel pumping if modal closes, tank fills, or wallet runs out
  useEffect(() => {
    if (activePanel !== 'service') {
      setIsPumping(false);
      setSessionLiters(0);
      setSessionRupees(0);
      if (pumpTimerRef.current) {
        window.clearInterval(pumpTimerRef.current);
        pumpTimerRef.current = null;
      }
    }
  }, [activePanel]);

  useEffect(() => {
    if (!isPumping || activePanel !== 'service') {
      if (pumpTimerRef.current) {
        window.clearInterval(pumpTimerRef.current);
        pumpTimerRef.current = null;
      }
      return;
    }

    const tickPump = () => {
      const st = useGameStore.getState();
      const missing = Math.max(0, st.telemetry.fuelCapacityLiters - st.telemetry.fuelLiters);
      if (missing < 0.2) {
        setIsPumping(false);
        return;
      }
      const stepLiters = Math.min(1.5, missing);
      const stepCost = Math.ceil(stepLiters * FUEL_PRICE_PER_LITER_INR);
      if (st.moneyInr < stepCost) {
        setIsPumping(false);
        return;
      }
      const ok = st.purchaseFuel(stepLiters, stepCost);
      if (ok) {
        setSessionLiters((prev) => prev + stepLiters);
        setSessionRupees((prev) => prev + stepCost);
      } else {
        setIsPumping(false);
      }
    };

    tickPump();
    pumpTimerRef.current = window.setInterval(tickPump, 180);
    return () => {
      if (pumpTimerRef.current) {
        window.clearInterval(pumpTimerRef.current);
        pumpTimerRef.current = null;
      }
    };
  }, [isPumping, activePanel]);

  if (activePanel !== 'service') return null;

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
    if (purchaseFuel(clampedLiters, cost)) {
      setSessionLiters((prev) => prev + clampedLiters);
      setSessionRupees((prev) => prev + cost);
    }
  };

  const handleRepairItem = (item: RepairLineItem) => {
    if (!item.needsRepair || moneyInr < item.costInr) return;
    soundEngine.unlock();
    purchaseRepair(item.key, item.costInr);
  };

  const handleOneClickFullService = () => {
    soundEngine.unlock();
    purchaseOneClickService(oneClickTotalCost, true);
    closePanels();
  };

  const categories: Array<{ id: RepairLineItem['category']; title: string }> = [
    { id: 'powertrain', title: 'Engine, Cooling, Gearbox & Fuel' },
    { id: 'chassis', title: 'Brakes, Bodywork & Lighting' },
    { id: 'suspension', title: '4-Corner Suspension Struts' },
    { id: 'tyres', title: 'Off-Road Tyres & Puncture Repair' },
  ];

  const isFuelBay = serviceZoneHint === 'fuel';
  const isRoadside = serviceZoneHint === 'none';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/60 pointer-events-auto">
      <div className="w-[min(580px,calc(100vw-2rem))] max-h-[calc(100vh-3rem)] flex flex-col bg-[#12151a] border border-white/15 rounded-lg text-zinc-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#171b22]">
          <div className="flex items-center gap-2.5 min-w-0">
            {isFuelBay ? (
              <Fuel className="w-4.5 h-4.5 text-orange-400 shrink-0" />
            ) : (
              <Wrench className="w-4.5 h-4.5 text-orange-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold tracking-wider text-white truncate">
                {isFuelBay
                  ? 'MALABAR FUELS · DIGITAL DIESEL PUMP'
                  : isRoadside
                    ? 'KERALA ROADSIDE 1-CLICK SERVICE'
                    : 'GHATS 4x4 REPAIR GARAGE'}
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isFuelBay
                  ? `BS-VI High-Cetane Diesel · ${formatInr(FUEL_PRICE_PER_LITER_INR)} / Litre · Bay 1 & 2`
                  : isRoadside
                    ? 'Mobile Mechanic & Emergency Over-Damage Service Anywhere'
                    : 'Itemized Mechanical Inspection, Tyres & 1-Click Full Service'}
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
          {/* Universal 1-Click Full Service Banner whenever damaged, stalled, overheated, or on roadside */}
          {(isRoadside || telemetry.damagePct >= 10 || telemetry.isOverheating || telemetry.fuelPct < 15) && (
            <div className="p-3.5 rounded-lg bg-[#191512] border border-orange-500/55 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="font-display text-xs font-bold tracking-wider text-orange-300 uppercase">
                  One-Click Complete Service & Restart
                </p>
                <p className="text-xs text-zinc-300">
                  Wear {Math.round(telemetry.damagePct)}% · Fuel {telemetry.fuelLiters.toFixed(0)}/{telemetry.fuelCapacityLiters}L · Repairs all damage, tyres, engine & fills tank.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOneClickFullService}
                className="px-4 py-2 rounded-lg bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider whitespace-nowrap transition-colors"
              >
                {oneClickTotalCost > 0
                  ? moneyInr >= oneClickTotalCost
                    ? `1-Click Service · ${formatInr(oneClickTotalCost)}`
                    : `Emergency Service · ${formatInr(moneyInr)}`
                  : '1-Click Full Service (Free)'}
              </button>
            </div>
          )}

          {isFuelBay ? (
            <div className="space-y-4">
              {/* Realistic Digital Fuel Dispenser Meter Display */}
              <div className="p-4 rounded-lg bg-[#090c10] border border-white/15 space-y-3 shadow-inner">
                <div className="flex items-center justify-between border-b border-white/10 pb-2">
                  <span className="font-display text-[11px] font-bold tracking-widest text-orange-400 uppercase">
                    Malabar Fuels · Dispenser #01
                  </span>
                  <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                    RATE ₹{FUEL_PRICE_PER_LITER_INR}.00 / L
                  </span>
                </div>

                {/* Classic 7-Segment-Style Digital Readout */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 rounded bg-[#05080b] border border-emerald-500/35">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                      Sale Amount (INR)
                    </p>
                    <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums tracking-wider">
                      ₹{sessionRupees.toFixed(2).padStart(7, '0')}
                    </p>
                  </div>
                  <div className="p-3 rounded bg-[#05080b] border border-sky-500/35">
                    <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                      Volume Dispensed (L)
                    </p>
                    <p className="mt-1 font-mono text-2xl font-bold text-sky-400 tabular-nums tracking-wider">
                      {sessionLiters.toFixed(2).padStart(6, '0')} L
                    </p>
                  </div>
                </div>

                {/* Vehicle Tank Gauge */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="text-zinc-400">Vehicle Diesel Tank</span>
                    <span className="font-mono font-bold text-white tabular-nums">
                      {telemetry.fuelLiters.toFixed(1)} / {telemetry.fuelCapacityLiters} L (
                      {Math.round(telemetry.fuelPct)}%)
                    </span>
                  </div>
                  <div className="h-3 w-full rounded bg-[#181c22] border border-white/10 overflow-hidden">
                    <div
                      className="h-full transition-all duration-150"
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
                    <span>Space Remaining: {missingLiters.toFixed(1)} L</span>
                    <span>Full Tank Cost: {formatInr(fullRefuelCost)}</span>
                  </div>
                </div>
              </div>

              {telemetry.warnings.fuelLeak && (
                <div className="p-3 rounded bg-red-500/12 border border-red-500/40 flex items-start gap-2.5 text-xs text-red-200">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <p>
                    Fuel tank is punctured and actively leaking diesel. Tap{' '}
                    <strong>1-Click Service</strong> above or visit Ghats 4x4 Garage to seal the leak.
                  </p>
                </div>
              )}

              {missingLiters < 0.3 ? (
                <div className="p-4 rounded bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2.5 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Your {telemetry.fuelCapacityLiters}L diesel tank is completely full. Ready for the road!
                  </span>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Interactive Hold-to-Pump Nozzle Button */}
                  <button
                    type="button"
                    disabled={moneyInr < FUEL_PRICE_PER_LITER_INR}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      soundEngine.unlock();
                      setIsPumping(true);
                    }}
                    onPointerUp={() => setIsPumping(false)}
                    onPointerLeave={() => setIsPumping(false)}
                    onPointerCancel={() => setIsPumping(false)}
                    className={`w-full py-3.5 px-4 rounded-lg border font-display text-sm font-bold tracking-wider flex items-center justify-center gap-2.5 transition-all select-none touch-none ${
                      isPumping
                        ? 'bg-emerald-500 border-emerald-300 text-zinc-950 scale-[0.99]'
                        : moneyInr < FUEL_PRICE_PER_LITER_INR
                          ? 'bg-[#171a20] border-white/10 text-zinc-500 cursor-not-allowed'
                          : 'bg-orange-500 hover:bg-orange-400 border-orange-300 text-zinc-950'
                    }`}
                  >
                    <Fuel className="w-4.5 h-4.5" />
                    <span>
                      {isPumping ? 'PUMPING DIESEL... (RELEASE TO STOP)' : 'HOLD NOZZLE TO PUMP DIESEL'}
                    </span>
                  </button>

                  {/* Preset Quick Fill Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      { label: '+10 Litres', liters: Math.min(10, missingLiters) },
                      { label: '+25 Litres', liters: Math.min(25, missingLiters) },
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
                          className={`p-3 rounded-lg border text-left transition-colors ${
                            disabled
                              ? 'bg-[#15181e] border-white/6 text-zinc-500 cursor-not-allowed'
                              : 'bg-[#1a1f27] border-white/15 hover:border-orange-400 hover:bg-[#222936] text-white'
                          }`}
                        >
                          <p className="font-display text-xs font-bold tracking-wider">{opt.label}</p>
                          <p className="mt-1 font-mono text-xs tabular-nums text-zinc-300">
                            +{opt.liters.toFixed(1)} L · {formatInr(cost)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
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
                    onClick={handleOneClickFullService}
                    className="px-3 py-1.5 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider transition-colors whitespace-nowrap"
                  >
                    {oneClickTotalCost > 0
                      ? `1-Click Full Service (${formatInr(
                          moneyInr >= oneClickTotalCost ? oneClickTotalCost : moneyInr
                        )})`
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

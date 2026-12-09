import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Droplets,
  Fuel,
  Gauge,
  IndianRupee,
  Wrench,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import {
  buildBalancedRepairQuote,
  calculateFuelPurchaseCost,
  getEffectiveFuelPricePerLiter,
  getVehicleFuelConsumptionMultiplier,
  type BalancedRepairLineItem,
} from '../economy/economyConfig';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { soundEngine } from '../audio/soundEngine';

function formatInr(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString('en-IN')}`;
}

type ServiceModeTab = 'both' | 'repair' | 'refuel';

export function ServiceStationModal() {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const serviceZoneHint = useGameStore((s) => s.serviceZoneHint);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const economyConfig = useGameStore((s) => s.economyConfig);
  const telemetry = useGameStore((s) => s.telemetry);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const purchaseFuel = useGameStore((s) => s.purchaseFuel);
  const purchaseRepair = useGameStore((s) => s.purchaseRepair);
  const purchaseOneClickService = useGameStore((s) => s.purchaseOneClickService);
  const requestFreeWash = useGameStore((s) => s.requestFreeWash);

  const [modeTab, setModeTab] = useState<ServiceModeTab>('both');
  const [isPumping, setIsPumping] = useState(false);
  const [sessionLiters, setSessionLiters] = useState(0);
  const [sessionRupees, setSessionRupees] = useState(0);
  const pumpTimerRef = useRef<number | null>(null);

  const vehicleCfg = useMemo(() => getVehicleConfigById(activeVehicleId), [activeVehicleId]);
  const quote = useMemo(
    () => buildBalancedRepairQuote(telemetry.components, vehicleCfg.category, economyConfig),
    [telemetry.components, vehicleCfg.category, economyConfig]
  );

  const effectiveRatePerL = useMemo(
    () => getEffectiveFuelPricePerLiter(telemetry.fuelCapacityLiters, economyConfig),
    [telemetry.fuelCapacityLiters, economyConfig]
  );

  const missingLiters = Math.max(0, telemetry.fuelCapacityLiters - telemetry.fuelLiters);
  const fullRefuelCost =
    missingLiters >= 0.3
      ? calculateFuelPurchaseCost(missingLiters, telemetry.fuelCapacityLiters, economyConfig)
      : 0;
  const repairCostInr = quote.totalCostInr;
  const combinedTotalCost = repairCostInr + fullRefuelCost;

  // Set helpful default tab whenever modal opens
  useEffect(() => {
    if (activePanel === 'service') {
      if (serviceZoneHint === 'fuel') {
        setModeTab('refuel');
      } else if (serviceZoneHint === 'garage') {
        setModeTab(missingLiters >= 4 ? 'both' : 'repair');
      } else {
        setModeTab('both');
      }
    } else {
      setIsPumping(false);
      setSessionLiters(0);
      setSessionRupees(0);
      if (pumpTimerRef.current) {
        window.clearInterval(pumpTimerRef.current);
        pumpTimerRef.current = null;
      }
    }
  }, [activePanel, serviceZoneHint, missingLiters]);

  // Live nozzle pumping loop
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
      if (missing < 0.25) {
        setIsPumping(false);
        return;
      }
      const stepLiters = Math.min(2.0, missing);
      const stepCost = calculateFuelPurchaseCost(
        stepLiters,
        st.telemetry.fuelCapacityLiters,
        st.economyConfig
      );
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

  const isFuelBay = serviceZoneHint === 'fuel';
  const isRoadside = serviceZoneHint === 'none';

  const selectedRepairCost = modeTab === 'refuel' ? 0 : repairCostInr;
  const selectedFuelCost = modeTab === 'repair' ? 0 : fullRefuelCost;
  const selectedTotalCost = selectedRepairCost + selectedFuelCost;
  const finalBalanceAfter = Math.max(0, Math.round(moneyInr - selectedTotalCost));
  const canAffordSelected = moneyInr >= selectedTotalCost;

  // Balanced fuel preset buttons scaled to tank capacity (Small ~25%, Half ~50%, Full ~100%)
  const smallTargetL = Math.min(missingLiters, Math.max(8, Math.round(telemetry.fuelCapacityLiters * 0.25)));
  const halfTargetL = Math.min(missingLiters, Math.max(15, Math.round(telemetry.fuelCapacityLiters * 0.5)));
  const fuelPresets = [
    { label: 'Small Fuel Top-Up', liters: smallTargetL },
    { label: 'Half Tank Refuel', liters: halfTargetL },
    { label: 'Full Tank Refuel', liters: missingLiters },
  ];

  const handleBuyFuel = (liters: number) => {
    const clampedLiters = Math.min(missingLiters, liters);
    if (clampedLiters < 0.25) return;
    const cost = calculateFuelPurchaseCost(
      clampedLiters,
      telemetry.fuelCapacityLiters,
      economyConfig
    );
    if (moneyInr < cost) return;
    soundEngine.unlock();
    if (purchaseFuel(clampedLiters, cost)) {
      setSessionLiters((prev) => prev + clampedLiters);
      setSessionRupees((prev) => prev + cost);
    }
  };

  const handleRepairItem = (item: BalancedRepairLineItem) => {
    if (!item.needsRepair || moneyInr < item.costInr) return;
    soundEngine.unlock();
    purchaseRepair(item.key, item.costInr);
  };

  const handleExecutePrimaryAction = () => {
    soundEngine.unlock();
    if (modeTab === 'repair') {
      if (repairCostInr > 0 && moneyInr >= repairCostInr) {
        purchaseRepair('all', repairCostInr);
      } else if (telemetry.damagePct > 4 || telemetry.isOverheating) {
        purchaseOneClickService(Math.min(moneyInr, Math.max(economyConfig.quickServiceBaseInr, repairCostInr)), false);
      }
      return;
    }
    if (modeTab === 'refuel') {
      if (missingLiters >= 0.3 && moneyInr >= fullRefuelCost) {
        handleBuyFuel(missingLiters);
      }
      return;
    }
    // Repair & Refuel combined
    const finalFee =
      combinedTotalCost > 0
        ? combinedTotalCost
        : telemetry.damagePct > 4 || telemetry.isOverheating || missingLiters >= 1
          ? economyConfig.quickServiceBaseInr
          : 0;
    purchaseOneClickService(finalFee, true);
    closePanels();
  };

  const categories: Array<{ id: BalancedRepairLineItem['category']; title: string }> = [
    { id: 'powertrain', title: 'Engine, Cooling, Gearbox & Fuel System' },
    { id: 'chassis', title: 'Brakes, Bodywork & Lighting' },
    { id: 'suspension', title: '4-Corner Suspension Struts' },
    { id: 'tyres', title: 'Off-Road Tyres & Puncture Repair' },
  ];

  const burnClassMult = getVehicleFuelConsumptionMultiplier(vehicleCfg.category);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65 pointer-events-auto">
      <div className="w-[min(640px,calc(100vw-2rem))] max-h-[calc(100vh-2.5rem)] flex flex-col bg-[#11151b] border border-white/15 rounded-xl text-zinc-100 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-[#171c24]">
          <div className="flex items-center gap-2.5 min-w-0">
            {modeTab === 'refuel' ? (
              <Fuel className="w-4.5 h-4.5 text-orange-400 shrink-0" />
            ) : (
              <Wrench className="w-4.5 h-4.5 text-orange-400 shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold tracking-wider text-white truncate">
                {isFuelBay
                  ? 'MALABAR FUELS · DIESEL & QUICK SERVICE'
                  : isRoadside
                    ? 'KERALA ROADSIDE SERVICE & REFUEL'
                    : 'GHATS 4x4 GARAGE & SERVICE BAY'}
              </h2>
              <p className="text-[11px] text-zinc-400 truncate">
                {vehicleCfg.name} · Diesel ₹{effectiveRatePerL.toFixed(2)}/L · Transparent Itemized Billing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">Balance</p>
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

        {/* Service Mode Switcher: Repair Only / Refuel Only / Repair & Refuel */}
        <div className="px-4 py-2.5 bg-[#0d1016] border-b border-white/10 grid grid-cols-3 gap-2">
          {(
            [
              { id: 'repair', label: 'Repair Only', sub: formatInr(repairCostInr) },
              { id: 'refuel', label: 'Refuel Only', sub: formatInr(fullRefuelCost) },
              { id: 'both', label: 'Repair & Refuel', sub: formatInr(combinedTotalCost) },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setModeTab(t.id)}
              className={`px-3 py-2 rounded-lg border text-left transition-colors ${
                modeTab === t.id
                  ? 'bg-orange-500/18 border-orange-400 text-white'
                  : 'bg-[#141922] border-white/10 text-zinc-400 hover:text-zinc-200 hover:border-white/25'
              }`}
            >
              <p className="font-display text-xs font-bold tracking-wider uppercase">{t.label}</p>
              <p className="font-mono text-[11px] tabular-nums text-emerald-300 mt-0.5">
                {t.sub}
              </p>
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {/* Transparent Billing & Balance Summary Card */}
          <div className="p-3.5 rounded-xl bg-[#0c1016] border border-white/12 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-orange-400">
                Service Invoice Preview · {quote.severityLabel}
              </span>
              <span className="text-[11px] font-mono text-zinc-400">
                Wear {quote.overallDamagePct}% · Tank {Math.round(telemetry.fuelPct)}%
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono tabular-nums">
              <div className="p-2 rounded bg-white/4 border border-white/8">
                <p className="text-[10px] text-zinc-400 uppercase">Repair Cost</p>
                <p className="text-sm font-bold text-white mt-0.5">{formatInr(selectedRepairCost)}</p>
              </div>
              <div className="p-2 rounded bg-white/4 border border-white/8">
                <p className="text-[10px] text-zinc-400 uppercase">Fuel Cost</p>
                <p className="text-sm font-bold text-white mt-0.5">{formatInr(selectedFuelCost)}</p>
              </div>
              <div className="p-2 rounded bg-orange-500/12 border border-orange-400/35">
                <p className="text-[10px] text-orange-300 uppercase">Total Cost</p>
                <p className="text-sm font-bold text-orange-300 mt-0.5">
                  {formatInr(selectedTotalCost)}
                </p>
              </div>
              <div className="p-2 rounded bg-white/4 border border-white/8">
                <p className="text-[10px] text-zinc-400 uppercase">Current Bal</p>
                <p className="text-sm font-bold text-zinc-200 mt-0.5">{formatInr(moneyInr)}</p>
              </div>
              <div className="p-2 rounded bg-emerald-500/10 border border-emerald-400/35 col-span-2 sm:col-span-1">
                <p className="text-[10px] text-emerald-300 uppercase">Final Bal</p>
                <p
                  className={`text-sm font-bold mt-0.5 ${
                    canAffordSelected ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {formatInr(finalBalanceAfter)}
                </p>
              </div>
            </div>

            {modeTab !== 'refuel' && repairCostInr > 0 && (
              <p className="text-[11px] font-mono text-zinc-400">
                Breakdown: Parts {formatInr(quote.partsSubtotalInr)} + Inspection &amp; Labour{' '}
                {formatInr(quote.labourSubtotalInr)} = {formatInr(quote.totalCostInr)}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  soundEngine.unlock();
                  requestFreeWash();
                }}
                className="px-3 py-2 rounded-lg bg-[#18202c] hover:bg-[#222d3d] border border-white/12 text-xs text-sky-300 flex items-center gap-1.5 transition-colors"
              >
                <Droplets className="w-3.5 h-3.5" />
                <span>Wash Mud (Free)</span>
              </button>

              <button
                type="button"
                disabled={selectedTotalCost === 0 && !telemetry.isOverheating}
                onClick={handleExecutePrimaryAction}
                className={`px-4 py-2 rounded-lg font-display text-xs font-bold uppercase tracking-wider transition-colors ${
                  selectedTotalCost === 0 && !telemetry.isOverheating
                    ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                    : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                }`}
              >
                {modeTab === 'repair'
                  ? repairCostInr > 0
                    ? `Confirm Repair Only · ${formatInr(Math.min(moneyInr, repairCostInr))}`
                    : 'Vehicle Already Repaired'
                  : modeTab === 'refuel'
                    ? missingLiters >= 0.3
                      ? `Confirm Full Refuel · ${formatInr(fullRefuelCost)}`
                      : 'Tank Already Full'
                    : combinedTotalCost > 0
                      ? canAffordSelected
                        ? `Confirm Repair & Refuel · ${formatInr(combinedTotalCost)}`
                        : `Emergency Service · ${formatInr(moneyInr)}`
                      : 'All Systems Optimal'}
              </button>
            </div>
          </div>

          {/* Live Vehicle Fuel Economy Card */}
          <div className="p-3 rounded-xl bg-[#0e131a] border border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
            <div>
              <p className="text-[10px] text-zinc-400 uppercase flex items-center gap-1">
                <Fuel className="w-3 h-3 text-amber-400" />
                <span>Fuel Level</span>
              </p>
              <p className="text-sm font-bold text-white mt-0.5 tabular-nums">
                {telemetry.fuelLiters.toFixed(1)} / {telemetry.fuelCapacityLiters} L
              </p>
            </div>
            <div>
              <p className="text-[10px] text-zinc-400 uppercase flex items-center gap-1">
                <Gauge className="w-3 h-3 text-emerald-400" />
                <span>Economy</span>
              </p>
              <p className="text-sm font-bold text-emerald-300 mt-0.5 tabular-nums">
                {telemetry.kmPerLiter > 0.1
                  ? `${telemetry.kmPerLiter.toFixed(1)} km/L`
                  : `${(9.5 / burnClassMult).toFixed(1)} km/L avg`}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-zinc-400 uppercase">Burn Rate</p>
              <p className="text-sm font-bold text-sky-300 mt-0.5 tabular-nums">
                {telemetry.lPer100Km > 0.1
                  ? `${telemetry.lPer100Km.toFixed(1)} L/100km`
                  : `${telemetry.fuelBurnLph.toFixed(1)} L/hr`}
              </p>
            </div>
            <div>
              <p className="text-[10px] text-zinc-400 uppercase">Est. Range</p>
              <p className="text-sm font-bold text-amber-300 mt-0.5 tabular-nums">
                ~{Math.round(telemetry.estimatedRangeKm)} km
              </p>
            </div>
          </div>

          {/* REFUEL SECTION (shown in 'refuel' or 'both' mode) */}
          {(modeTab === 'refuel' || modeTab === 'both') && (
            <div className="space-y-3 p-3.5 rounded-xl bg-[#0a0e14] border border-white/12">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-display text-xs font-bold tracking-widest text-orange-400 uppercase">
                  Malabar Fuels · Digital Diesel Dispenser
                </span>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  ₹{effectiveRatePerL.toFixed(2)} / L
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-2.5 rounded bg-[#05080b] border border-emerald-500/35">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                    Dispensed Cost
                  </p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-emerald-400 tabular-nums">
                    ₹{sessionRupees.toFixed(0).padStart(4, '0')}
                  </p>
                </div>
                <div className="p-2.5 rounded bg-[#05080b] border border-sky-500/35">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                    Dispensed Volume
                  </p>
                  <p className="mt-0.5 font-mono text-xl font-bold text-sky-400 tabular-nums">
                    {sessionLiters.toFixed(1)} L
                  </p>
                </div>
              </div>

              {/* Tank Bar */}
              <div className="h-2.5 w-full rounded bg-[#181c22] border border-white/10 overflow-hidden">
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

              {telemetry.warnings.fuelLeak && (
                <div className="p-2.5 rounded bg-red-500/12 border border-red-500/40 flex items-start gap-2 text-xs text-red-200">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <p>Fuel tank leak detected. Repair Fuel Tank below to stop diesel loss.</p>
                </div>
              )}

              {missingLiters < 0.3 ? (
                <div className="p-3 rounded bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Diesel tank is 100% full ({telemetry.fuelCapacityLiters}L).</span>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={moneyInr < 10}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      soundEngine.unlock();
                      setIsPumping(true);
                    }}
                    onPointerUp={() => setIsPumping(false)}
                    onPointerLeave={() => setIsPumping(false)}
                    onPointerCancel={() => setIsPumping(false)}
                    className={`w-full py-3 px-4 rounded-lg border font-display text-xs font-bold tracking-wider flex items-center justify-center gap-2 transition-all select-none touch-none ${
                      isPumping
                        ? 'bg-emerald-500 border-emerald-300 text-zinc-950'
                        : moneyInr < 10
                          ? 'bg-[#171a20] border-white/10 text-zinc-500 cursor-not-allowed'
                          : 'bg-orange-500 hover:bg-orange-400 border-orange-300 text-zinc-950'
                    }`}
                  >
                    <Fuel className="w-4 h-4" />
                    <span>
                      {isPumping ? 'PUMPING DIESEL... (RELEASE TO STOP)' : 'HOLD NOZZLE TO PUMP DIESEL'}
                    </span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {fuelPresets.map((opt) => {
                      const cost = calculateFuelPurchaseCost(
                        opt.liters,
                        telemetry.fuelCapacityLiters,
                        economyConfig
                      );
                      const disabled = opt.liters < 0.25 || moneyInr < cost;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={disabled}
                          onClick={() => handleBuyFuel(opt.liters)}
                          className={`p-2.5 rounded-lg border text-left transition-colors ${
                            disabled
                              ? 'bg-[#15181e] border-white/6 text-zinc-500 cursor-not-allowed'
                              : 'bg-[#1a1f27] border-white/15 hover:border-orange-400 text-white'
                          }`}
                        >
                          <p className="font-display text-xs font-bold">{opt.label}</p>
                          <p className="mt-0.5 font-mono text-[11px] tabular-nums text-emerald-300">
                            +{opt.liters.toFixed(1)} L · {formatInr(cost)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ITEMIZED MECHANICAL REPAIRS (shown in 'repair' or 'both' mode) */}
          {(modeTab === 'repair' || modeTab === 'both') && (
            <div className="space-y-3">
              {categories.map((cat) => {
                const catItems = quote.items.filter((it) => it.category === cat.id);
                return (
                  <div key={cat.id} className="space-y-1.5">
                    <h3 className="text-[11px] font-display font-semibold tracking-wider uppercase text-zinc-400">
                      {cat.title}
                    </h3>
                    <div className="divide-y divide-white/8 border border-white/10 rounded-lg bg-[#0c0e11]">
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
                              <p className="text-[11px] text-zinc-500">
                                {item.statusText}
                                {item.needsRepair
                                  ? ` · Parts ${formatInr(item.partsCostInr)} + Labour ${formatInr(item.labourCostInr)}`
                                  : ''}
                              </p>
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
          )}
        </div>
      </div>
    </div>
  );
}

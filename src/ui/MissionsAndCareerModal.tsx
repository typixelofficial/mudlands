import { useEffect, useState } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Package,
  ShieldAlert,
  Star,
  Truck,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import {
  CARGO_TYPE_CATALOG,
  MISSION_VALIDATION_REPORTS,
  PHASE14_MISSIONS,
  getNextLevelXpThreshold,
} from '../world/missions';
import { VEHICLE_CATALOG, getVehicleConfigById } from '../physics/vehicleConfig';
import {
  calculateMissionProfitProjection,
  getTollTariffForCategory,
} from '../economy/economyConfig';

type ModalTab = 'missions' | 'garage' | 'career';

export function MissionsAndCareerModal() {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const economyConfig = useGameStore((s) => s.economyConfig);
  const career = useGameStore((s) => s.career);
  const recentEarningsSummary = useGameStore((s) => s.recentEarningsSummary);
  const dismissEarningsSummary = useGameStore((s) => s.dismissEarningsSummary);
  const startMission = useGameStore((s) => s.startMission);
  const abandonActiveMission = useGameStore((s) => s.abandonActiveMission);
  const selectVehicle = useGameStore((s) => s.selectVehicle);
  const purchaseVehicle = useGameStore((s) => s.purchaseVehicle);
  const activeVehicleCfg = getVehicleConfigById(activeVehicleId);

  const [tab, setTab] = useState<ModalTab>('missions');
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (activePanel === 'missions') setTab('missions');
    else if (activePanel === 'garage') setTab('garage');
  }, [activePanel]);

  const showMainModal = activePanel === 'missions' || activePanel === 'garage';

  const handleStartMission = (missionId: string) => {
    setNotice(null);
    const res = startMission(missionId);
    if (!res.ok) {
      setNotice(res.reason || 'Unable to start mission.');
    }
  };

  const handleVehicleAction = (vehicleId: string, owned: boolean) => {
    setNotice(null);
    if (owned) {
      selectVehicle(vehicleId);
      closePanels();
      return;
    }
    const res = purchaseVehicle(vehicleId);
    if (!res.ok) {
      setNotice(res.reason || 'Unable to purchase vehicle.');
    } else {
      closePanels();
    }
  };

  const nextLevelXp = getNextLevelXpThreshold(career.level);
  const xpPct = Math.min(100, Math.round((career.xp / Math.max(1, nextLevelXp)) * 100));

  return (
    <>
      {/* === MAIN CONTRACTS / FLEET / CAREER MODAL === */}
      {showMainModal && (
        <div
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          onClick={closePanels}
        >
          <div
            className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-[#10141c] border border-white/15 shadow-2xl overflow-hidden text-zinc-100"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 bg-[#0b0e14] border-b border-white/10 flex items-center justify-between gap-4">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-orange-400">
                  MUDLANDS KERALA FREIGHT & FLEET
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                  {tab === 'missions'
                    ? 'Cargo Contracts & Off-Road Missions'
                    : tab === 'garage'
                      ? 'Kerala Off-Road Fleet & Garage (7 Vehicles)'
                      : 'Driver Career & Delivery Ledger'}
                </h2>
              </div>

              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-3 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs font-mono">
                  <span className="text-amber-300 font-bold">
                    ₹{Math.round(moneyInr).toLocaleString('en-IN')}
                  </span>
                  <span className="text-zinc-500">|</span>
                  <span className="text-emerald-300">LVL {career.level}</span>
                  <span className="text-zinc-500">|</span>
                  <span className="text-sky-300">REP {career.reputation}/100</span>
                </div>
                <button
                  type="button"
                  onClick={closePanels}
                  aria-label="Close Contracts and Garage"
                  className="w-9 h-9 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-zinc-200"
                >
                  <X className="w-4.5 h-4.5" />
                </button>
              </div>
            </div>

            {/* Tabs */}
            <div className="px-5 py-2.5 bg-[#0d1118] border-b border-white/10 flex items-center gap-2 overflow-x-auto">
              {(
                [
                  { id: 'missions', label: `Contracts (${PHASE14_MISSIONS.length})`, icon: Briefcase },
                  { id: 'garage', label: `Vehicles & Garage (${VEHICLE_CATALOG.length})`, icon: Truck },
                  { id: 'career', label: 'Career & Records', icon: Award },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setNotice(null);
                      setTab(item.id);
                    }}
                    className={`px-3.5 py-2 rounded-lg text-xs font-display font-bold tracking-wider uppercase flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                      tab === item.id
                        ? 'bg-orange-500 text-zinc-950'
                        : 'bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            {notice && (
              <div className="mx-5 mt-3 p-3 rounded-lg bg-amber-500/15 border border-amber-400/40 text-xs text-amber-200">
                {notice}
              </div>
            )}

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-5">
              {/* === TAB 1: 10 CARGO CONTRACTS === */}
              {tab === 'missions' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {PHASE14_MISSIONS.map((m) => {
                    const report = MISSION_VALIDATION_REPORTS.find((r) => r.missionId === m.id);
                    const cargoMeta = CARGO_TYPE_CATALOG[m.cargoType];
                    const isActive = career.activeMission?.missionId === m.id;
                    const isCompleted = career.completedMissionIds.includes(m.id);
                    const locked = career.level < m.requiredLevel;
                    const mins = Math.round(m.timeLimitSec / 60);
                    const profit = calculateMissionProfitProjection(m, activeVehicleCfg, economyConfig);

                    return (
                      <div
                        key={m.id}
                        className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                          isActive
                            ? 'bg-orange-500/10 border-orange-400/70'
                            : 'bg-[#151b26] border-white/10'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-[10px] font-mono font-bold text-orange-400">
                                  MISSION #{String(m.number).padStart(2, '0')}
                                </span>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold ${
                                    m.difficulty === 'Easy'
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : m.difficulty === 'Medium'
                                        ? 'bg-sky-500/20 text-sky-300'
                                        : m.difficulty === 'Hard'
                                          ? 'bg-amber-500/20 text-amber-300'
                                          : 'bg-red-500/20 text-red-300'
                                  }`}
                                >
                                  {m.difficulty}
                                </span>
                                {m.requiresTrailer && (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px] font-mono">
                                    TRAILER
                                  </span>
                                )}
                                {m.usesTollHighway && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-mono">
                                    NH-66 TOLL
                                  </span>
                                )}
                                {isCompleted && (
                                  <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-0.5">
                                    <CheckCircle2 className="w-3 h-3" /> Done
                                  </span>
                                )}
                              </div>
                              <h3 className="font-display text-base font-bold text-white mt-0.5">
                                {m.title}
                              </h3>
                            </div>
                            <div className="text-right shrink-0">
                              <p className="font-display text-base font-bold text-emerald-400 tabular-nums">
                                ₹{profit.grossBaseRewardInr.toLocaleString('en-IN')}
                              </p>
                              <p className="text-[10px] font-mono text-zinc-400">
                                +{m.xpReward} XP
                              </p>
                            </div>
                          </div>

                          <p className="text-xs text-zinc-300 leading-relaxed">{m.description}</p>

                          <div className="grid grid-cols-2 gap-2 text-[11px] bg-black/30 rounded-lg p-2.5 border border-white/8">
                            <div className="flex items-center gap-1.5 text-zinc-300">
                              <Package className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                              <span className="truncate">
                                {cargoMeta.name} ({m.cargoWeightKg} kg)
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-zinc-300">
                              <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                              <span>Limit: {mins} min</span>
                            </div>
                            <div className="col-span-2 flex items-center gap-1.5 text-zinc-300">
                              <MapPin className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                              <span className="truncate">
                                {m.pickup.name} → {m.delivery.name}
                              </span>
                            </div>
                            <div className="col-span-2 flex items-center justify-between text-[10px] font-mono text-amber-300/90 pt-1 border-t border-white/8">
                              <span>Mud Corridor: {m.muddySectionName}</span>
                              <span>
                                {report ? `${report.mudLengthM}m verified mud` : 'Mud Verified'}
                              </span>
                            </div>
                            <div className="col-span-2 flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono pt-1 border-t border-white/8 text-zinc-300">
                              <span>
                                Est. Costs: Toll ₹{profit.tollExpensesInr} · Fuel ₹{profit.estimatedFuelCostInr} · Wear ₹{profit.estimatedWearRepairInr}
                              </span>
                              <span className="text-emerald-400 font-bold">
                                Est. Net +₹{profit.expectedNetProfitInr.toLocaleString('en-IN')} ({profit.profitMarginPct}%)
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-mono text-zinc-400">
                            {locked ? `Requires Level ${m.requiredLevel}` : `Level ${m.requiredLevel}+`}
                          </span>
                          {isActive ? (
                            <button
                              type="button"
                              onClick={abandonActiveMission}
                              className="px-3.5 py-2 rounded-lg bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 text-red-200 font-display text-xs font-bold uppercase"
                            >
                              Abandon Active
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => handleStartMission(m.id)}
                              className={`px-4 py-2 rounded-lg font-display text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                                locked
                                  ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                                  : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                              }`}
                            >
                              {locked && <Lock className="w-3.5 h-3.5" />}
                              <span>{locked ? `LVL ${m.requiredLevel}` : 'Accept Contract'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* === TAB 2: 7 VEHICLES FLEET & GARAGE === */}
              {tab === 'garage' && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {VEHICLE_CATALOG.map((v) => {
                    const owned = career.unlockedVehicles.includes(v.id);
                    const isCurrent = activeVehicleId === v.id;
                    const levelLocked = !owned && career.level < v.requiredLevel;
                    const canAfford = moneyInr >= v.priceInr;

                    return (
                      <div
                        key={v.id}
                        className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                          isCurrent
                            ? 'bg-orange-500/12 border-orange-400/80'
                            : 'bg-[#151b26] border-white/10'
                        }`}
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-mono text-orange-400 uppercase">
                                {v.code} · {v.category.replace('_', ' ')}
                              </span>
                              <h3 className="font-display text-base font-bold text-white">
                                {v.name}
                              </h3>
                            </div>
                            <span
                              className="w-5 h-5 rounded-full border border-white/30 shrink-0 mt-0.5"
                              style={{ backgroundColor: v.defaultPaintHex }}
                              title="Factory Paint"
                            />
                          </div>

                          <p className="text-xs text-zinc-300 leading-relaxed">{v.description}</p>

                          <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono bg-black/30 rounded-lg p-2.5 border border-white/8 text-zinc-300">
                            <div>Mass: {v.massKg} kg</div>
                            <div>Torque: {v.peakTorqueNm} Nm</div>
                            <div>Cargo: {v.cargoCapacityKg} kg</div>
                            <div>NH Toll: ₹{getTollTariffForCategory(v.category, economyConfig)}</div>
                            <div>Tank: {v.fuelCapacityLiters} L</div>
                            <div>Trailer: {v.supportsTrailer ? 'Yes' : 'No'}</div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div>
                            {owned ? (
                              <span className="text-xs font-mono text-emerald-400 font-semibold">
                                {isCurrent ? 'CURRENTLY DRIVING' : 'OWNED'}
                              </span>
                            ) : (
                              <p className="font-display text-sm font-bold text-amber-300 tabular-nums">
                                ₹{v.priceInr.toLocaleString('en-IN')}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={isCurrent || levelLocked || (!owned && !canAfford)}
                            onClick={() => handleVehicleAction(v.id, owned)}
                            className={`px-3.5 py-2 rounded-lg font-display text-xs font-bold uppercase tracking-wider flex items-center gap-1 ${
                              isCurrent
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 cursor-default'
                                : owned
                                  ? 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                                  : levelLocked || !canAfford
                                    ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                                    : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                            }`}
                          >
                            {levelLocked ? (
                              <>
                                <Lock className="w-3 h-3" /> LVL {v.requiredLevel}
                              </>
                            ) : isCurrent ? (
                              'Active'
                            ) : owned ? (
                              'Drive Now'
                            ) : (
                              'Buy & Drive'
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* === TAB 3: CAREER, REPUTATION & DELIVERY RECORDS === */}
              {tab === 'career' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="p-4 rounded-xl bg-[#151b26] border border-white/10">
                      <p className="text-[10px] font-mono uppercase text-zinc-400">Driver Level</p>
                      <p className="font-display text-2xl font-bold text-white mt-1">
                        LVL {career.level}
                      </p>
                      <div className="mt-2 h-1.5 rounded-full bg-black/50 overflow-hidden">
                        <div
                          className="h-full bg-orange-500"
                          style={{ width: `${xpPct}%` }}
                        />
                      </div>
                      <p className="text-[10px] font-mono text-zinc-400 mt-1">
                        {career.xp} / {nextLevelXp} XP
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#151b26] border border-white/10">
                      <p className="text-[10px] font-mono uppercase text-zinc-400">Reputation</p>
                      <p className="font-display text-2xl font-bold text-sky-400 mt-1 flex items-center gap-1.5">
                        <Star className="w-5 h-5 fill-current" />
                        <span>{career.reputation}</span>
                      </p>
                      <p className="text-[10px] font-mono text-zinc-400 mt-1">
                        Red-light fines lower rep
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#151b26] border border-white/10">
                      <p className="text-[10px] font-mono uppercase text-zinc-400">
                        Contracts Completed
                      </p>
                      <p className="font-display text-2xl font-bold text-emerald-400 mt-1">
                        {career.completedMissionIds.length} / {PHASE14_MISSIONS.length}
                      </p>
                      <p className="text-[10px] font-mono text-zinc-400 mt-1">
                        {career.deliveryRecords.length} total runs
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#151b26] border border-white/10">
                      <p className="text-[10px] font-mono uppercase text-zinc-400">
                        Tolls & Traffic Fines
                      </p>
                      <p className="font-display text-2xl font-bold text-amber-300 mt-1">
                        {career.tollTransactions.length} / {career.trafficFines.length}
                      </p>
                      <p className="text-[10px] font-mono text-zinc-400 mt-1">
                        Tolls paid · Fines logged
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#151b26] border border-white/10 p-4 space-y-2.5">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                      Completed Delivery Records
                    </h3>
                    {career.deliveryRecords.length === 0 ? (
                      <p className="text-xs text-zinc-400 py-4">
                        Complete any cargo mission to log your earnings breakdown here.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {career.deliveryRecords.map((rec, i) => (
                          <div
                            key={`${rec.missionId}-${rec.completedAt}-${i}`}
                            className="p-3 rounded-lg bg-black/35 border border-white/8 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-white">{rec.missionTitle}</p>
                              <p className="text-[10px] font-mono text-zinc-400">
                                Condition {rec.cargoConditionPct}% · {rec.elapsedSec}s · Tolls ₹
                                {rec.tollExpensesInr} · Fines ₹{rec.trafficFinesInr}
                              </p>
                            </div>
                            <div className="text-right font-mono">
                              <p className="font-bold text-emerald-400">
                                Net ₹{rec.finalNetEarningsInr.toLocaleString('en-IN')}
                              </p>
                              <p className="text-[10px] text-zinc-400">
                                +{rec.xpEarned} XP · +{rec.reputationEarned} Rep
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === STANDALONE MISSION COMPLETE EARNINGS BREAKDOWN OVERLAY === */}
      {recentEarningsSummary && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#101720] border border-emerald-400/50 shadow-2xl overflow-hidden text-zinc-100">
            <div className="px-5 py-4 bg-gradient-to-r from-emerald-950/90 to-[#111b26] border-b border-emerald-500/30 flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-emerald-400">
                  DELIVERY VERIFIED
                </p>
                <h3 className="font-display text-lg font-bold text-white">
                  {recentEarningsSummary.missionTitle}
                </h3>
              </div>
            </div>

            <div className="p-5 space-y-2.5 text-xs font-mono">
              <div className="flex justify-between text-zinc-200">
                <span>Base Contract Reward</span>
                <span className="text-emerald-300">
                  +₹{recentEarningsSummary.baseRewardInr.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-zinc-200">
                <span>Time Efficiency Bonus</span>
                <span className="text-emerald-300">
                  +₹{recentEarningsSummary.timeBonusInr.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between text-zinc-200">
                <span>Cargo Condition ({recentEarningsSummary.cargoConditionPct}%)</span>
                <span
                  className={
                    recentEarningsSummary.cargoConditionBonusInr >= 0
                      ? 'text-emerald-300'
                      : 'text-red-400'
                  }
                >
                  {recentEarningsSummary.cargoConditionBonusInr >= 0 ? '+' : '-'}₹
                  {Math.abs(recentEarningsSummary.cargoConditionBonusInr).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="border-t border-white/10 my-2 pt-2 space-y-1.5">
                <div className="flex justify-between text-zinc-400">
                  <span className="flex items-center gap-1">
                    <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                    Traffic Fines Incurred
                  </span>
                  <span className="text-red-400">
                    -₹{recentEarningsSummary.trafficFinesInr.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Highway Toll Expenses</span>
                  <span className="text-amber-300">
                    -₹{recentEarningsSummary.tollExpensesInr.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Diesel Fuel Expenses</span>
                  <span className="text-amber-300">
                    -₹{(recentEarningsSummary.fuelExpensesInr ?? 0).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-400">
                  <span>Workshop Repair Expenses</span>
                  <span className="text-amber-300">
                    -₹{recentEarningsSummary.repairExpensesInr.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="border-t border-white/15 pt-3 flex items-center justify-between">
                <span className="font-display text-sm font-bold text-white uppercase">
                  Final Net Earnings
                </span>
                <span className="font-display text-xl font-bold text-emerald-400 tabular-nums">
                  ₹{recentEarningsSummary.finalNetEarningsInr.toLocaleString('en-IN')}
                </span>
              </div>

              <div className="rounded-lg bg-white/5 border border-white/10 p-2.5 flex items-center justify-between text-[11px] text-zinc-300">
                <span>XP Gained: +{recentEarningsSummary.xpEarned}</span>
                <span>Reputation: +{recentEarningsSummary.reputationEarned}</span>
                <span>Time: {recentEarningsSummary.elapsedSec}s</span>
              </div>

              <button
                type="button"
                onClick={dismissEarningsSummary}
                className="w-full mt-2 py-3 rounded-xl bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-sm font-bold uppercase tracking-wider"
              >
                Continue Driving
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

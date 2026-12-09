import { useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Clock,
  Landmark,
  Navigation,
  Receipt,
  ShieldCheck,
  Signal,
  Smartphone,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { soundEngine } from '../audio/soundEngine';
import type { TollTransactionRecord } from '../types/game';

const TOLL_RATE_TABLE = [
  { label: '4x4 Off-Road Jeep', feeInr: 65 },
  { label: '4x4 Estate Pickup', feeInr: 85 },
  { label: 'Heavy Farm Tractor', feeInr: 95 },
  { label: 'Flatbed / Recovery Truck', feeInr: 135 },
  { label: 'Log Carrier / Heavy Cargo', feeInr: 180 },
];

export function InGamePhoneModal() {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const nearbyToll = useGameStore((s) => s.nearbyToll);
  const tollBarriersOpen = useGameStore((s) => s.tollBarriersOpen);
  const lastTollReceipt = useGameStore((s) => s.lastTollReceipt);
  const nearAtmZone = useGameStore((s) => s.nearAtmZone);
  const career = useGameStore((s) => s.career);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const payActiveTollWithMudPay = useGameStore((s) => s.payActiveTollWithMudPay);
  const withdrawAtmDriverAdvance = useGameStore((s) => s.withdrawAtmDriverAdvance);
  const setNavigationTargetId = useGameStore((s) => s.setNavigationTargetId);

  const [phoneTab, setPhoneTab] = useState<'pay' | 'history'>('pay');
  const [recentReceipt, setRecentReceipt] = useState<TollTransactionRecord | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  if (activePanel !== 'phone') return null;

  const vehicle = getVehicleConfigById(activeVehicleId);
  const barrierAlreadyOpen = nearbyToll ? Boolean(tollBarriersOpen[nearbyToll.plazaId]) : false;
  const insufficientForToll = nearbyToll ? moneyInr < nearbyToll.feeInr : false;

  const hrs = Math.floor(timeOfDay) % 24;
  const mins = Math.floor((timeOfDay - Math.floor(timeOfDay)) * 60);
  const clockLabel = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

  const handlePayToll = () => {
    soundEngine.unlock();
    setFeedback(null);
    const res = payActiveTollWithMudPay();
    if (res.ok && res.receipt) {
      setRecentReceipt(res.receipt);
      setFeedback({
        tone: 'success',
        text: `Toll paid (₹${res.receipt.amountInr}). Barrier gate is now raised — proceed safely.`,
      });
    } else if (res.reason === 'insufficient_balance') {
      setFeedback({
        tone: 'error',
        text: `Insufficient MudPay balance (need ₹${res.requiredInr}). Drive to Kerala Grameen ATM or complete a village job.`,
      });
    } else if (res.reason === 'already_open') {
      setFeedback({
        tone: 'success',
        text: 'Barrier is already open for this plaza. Drive through!',
      });
    } else {
      setFeedback({
        tone: 'error',
        text: 'Pull closer to a toll plaza booth on NH-66 to trigger gate payment.',
      });
    }
  };

  const handleAtmWithdraw = () => {
    soundEngine.unlock();
    setFeedback(null);
    const res = withdrawAtmDriverAdvance();
    if (res.ok) {
      setFeedback({
        tone: 'success',
        text: `Withdrew ₹${res.amountInr?.toLocaleString('en-IN')} in-game driver advance to MudPay wallet.`,
      });
    } else {
      setFeedback({
        tone: 'error',
        text: res.reason || 'ATM advance unavailable right now.',
      });
    }
  };

  const handleNavigateTo = (landmarkId: string) => {
    setNavigationTargetId(landmarkId);
    closePanels();
  };

  return (
    <div
      className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={closePanels}
    >
      {/* Realistic Handheld Smartphone Frame */}
      <div
        className="w-full max-w-[380px] max-h-[90vh] flex flex-col rounded-[32px] bg-[#0c1118] border-[3px] border-zinc-700/90 shadow-2xl overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Phone Status Bar & Notch */}
        <div className="px-5 pt-3 pb-2 bg-[#090d13] border-b border-white/10 flex items-center justify-between text-[11px] font-mono text-zinc-300">
          <span className="font-bold text-white">{clockLabel}</span>
          <div className="w-16 h-3.5 rounded-full bg-black border border-white/10" />
          <div className="flex items-center gap-1.5 text-emerald-400">
            <Signal className="w-3 h-3" />
            <Wifi className="w-3 h-3" />
            <span className="text-[10px]">4G</span>
          </div>
        </div>

        {/* App Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-[#0e201b] via-[#102620] to-[#0f1c24] border-b border-emerald-500/25 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-base font-bold tracking-wider text-white">
                  MudPay
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-mono uppercase text-emerald-300">
                  SIMULATED
                </span>
              </div>
              <p className="text-[10px] text-zinc-300">
                In-Game Virtual Wallet · No Real UPI / No Real Money
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closePanels}
            aria-label="Close MudPay Phone"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-zinc-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Wallet Balance Banner */}
        <div className="px-4 py-3 bg-[#101722] border-b border-white/10 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-mono uppercase text-zinc-400 flex items-center gap-1">
              <Wallet className="w-3 h-3 text-emerald-400" />
              <span>Driver Virtual Balance</span>
            </p>
            <p className="font-display text-2xl font-bold text-white tabular-nums">
              ₹{Math.round(moneyInr).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-mono text-zinc-400">{vehicle.name}</p>
            <p className="text-xs font-mono font-semibold text-amber-300">
              Highway Toll: ₹{vehicle.tollFeeInr}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-2 bg-[#0b1017] border-b border-white/10 p-1 gap-1">
          <button
            type="button"
            onClick={() => setPhoneTab('pay')}
            className={`py-2 rounded-lg text-xs font-display font-bold tracking-wider uppercase transition-colors ${
              phoneTab === 'pay'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            Toll & ATM Pay
          </button>
          <button
            type="button"
            onClick={() => setPhoneTab('history')}
            className={`py-2 rounded-lg text-xs font-display font-bold tracking-wider uppercase transition-colors ${
              phoneTab === 'history'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            History ({career.walletLedger.length})
          </button>
        </div>

        {/* Phone Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                feedback.tone === 'success'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                  : 'bg-red-500/15 border-red-400/50 text-red-200'
              }`}
            >
              {feedback.tone === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {phoneTab === 'pay' && (
            <>
              {/* Active Toll Plaza Card */}
              {nearbyToll ? (
                <div className="rounded-2xl bg-[#131d2b] border border-amber-400/40 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-mono uppercase text-amber-400">
                        {nearbyToll.highwayLabel}
                      </p>
                      <h3 className="font-display text-base font-bold text-white">
                        {nearbyToll.plazaName}
                      </h3>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                        barrierAlreadyOpen
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-red-500/20 text-red-300 border border-red-400/40'
                      }`}
                    >
                      {barrierAlreadyOpen ? 'GATE OPEN' : 'BARRIER CLOSED'}
                    </span>
                  </div>

                  <div className="rounded-xl bg-black/40 border border-white/10 p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between text-zinc-300">
                      <span>Vehicle Class</span>
                      <span className="font-mono text-white">{vehicle.name}</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Toll Tariff</span>
                      <span className="font-mono font-bold text-amber-300">
                        ₹{nearbyToll.feeInr}
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>Distance to Gate</span>
                      <span className="font-mono text-zinc-200">
                        {Math.round(nearbyToll.distanceM)} m
                      </span>
                    </div>
                  </div>

                  {barrierAlreadyOpen ? (
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-xs text-emerald-200 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>Payment verified. Barrier raised — drive through lane.</span>
                    </div>
                  ) : insufficientForToll ? (
                    <div className="space-y-2.5">
                      <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-400/40 text-xs text-red-200 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                        <span>
                          Not enough in-game currency (need ₹{nearbyToll.feeInr}). Visit Kerala Grameen ATM on SH-17 to withdraw ₹1,500.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleNavigateTo('kerala-grameen-atm')}
                        className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2"
                      >
                        <Navigation className="w-4 h-4" />
                        <span>Navigate to Kerala Grameen ATM</span>
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handlePayToll}
                      className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-zinc-950 font-display text-sm font-bold tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg transition"
                    >
                      <ShieldCheck className="w-4.5 h-4.5" />
                      <span>Pay ₹{nearbyToll.feeInr} & Raise Barrier</span>
                    </button>
                  )}
                </div>
              ) : null}

              {/* Verified Payment Receipt Card */}
              {(recentReceipt || lastTollReceipt) && (
                <div className="rounded-2xl bg-[#0e1f19] border border-emerald-500/35 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-emerald-400 flex items-center gap-1">
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Latest Toll Receipt</span>
                    </span>
                    <span className="font-mono text-[10px] text-emerald-200">
                      {(recentReceipt ?? lastTollReceipt)!.receiptNo}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-white">
                    {(recentReceipt ?? lastTollReceipt)!.plazaName}
                  </p>
                  <div className="flex justify-between text-[11px] font-mono text-zinc-300">
                    <span>Paid: ₹{(recentReceipt ?? lastTollReceipt)!.amountInr}</span>
                    <span>
                      Bal: ₹
                      {(recentReceipt ?? lastTollReceipt)!.balanceAfterInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              )}

              {/* Kerala Grameen ATM Card */}
              {nearAtmZone && (
                <div className="rounded-2xl bg-[#112030] border border-sky-400/45 p-4 space-y-3">
                  <div className="flex items-center gap-2.5">
                    <Landmark className="w-5 h-5 text-sky-400 shrink-0" />
                    <div>
                      <p className="text-[10px] font-mono uppercase text-sky-300">
                        SH-17 BANKING KIOSK
                      </p>
                      <h3 className="font-display text-sm font-bold text-white">
                        Kerala Grameen ATM
                      </h3>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-300">
                    Withdraw an in-game ₹1,500 driver cash advance to cover highway tolls, diesel, or workshop repairs.
                  </p>
                  <button
                    type="button"
                    onClick={handleAtmWithdraw}
                    className="w-full py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Withdraw ₹1,500 Driver Advance</span>
                  </button>
                </div>
              )}

              {/* Quick Highway & ATM Navigation when not directly at a gate */}
              {!nearbyToll && (
                <div className="rounded-2xl bg-[#121923] border border-white/10 p-3.5 space-y-2.5">
                  <p className="text-[11px] font-mono uppercase text-zinc-400">
                    NH-66 Toll & ATM GPS Quick-Pin
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleNavigateTo('nh66-west-toll')}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-between text-xs text-zinc-200"
                    >
                      <span>Malabar NH-66 West Toll Plaza</span>
                      <Navigation className="w-3.5 h-3.5 text-amber-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigateTo('nh66-east-toll')}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-between text-xs text-zinc-200"
                    >
                      <span>Ghats NH-66 East Toll Plaza</span>
                      <Navigation className="w-3.5 h-3.5 text-amber-400" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleNavigateTo('kerala-grameen-atm')}
                      className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-between text-xs text-zinc-200"
                    >
                      <span>Kerala Grameen ATM (SH-17)</span>
                      <Landmark className="w-3.5 h-3.5 text-sky-400" />
                    </button>
                  </div>
                </div>
              )}

              {/* Vehicle Class Toll Tariff Table */}
              <div className="rounded-2xl bg-[#11161f] border border-white/10 p-3.5 space-y-2">
                <p className="text-[11px] font-mono uppercase text-zinc-400">
                  NH-66 Vehicle Class Toll Tariffs
                </p>
                <div className="space-y-1 text-xs">
                  {TOLL_RATE_TABLE.map((row) => (
                    <div key={row.label} className="flex justify-between text-zinc-300">
                      <span>{row.label}</span>
                      <span className="font-mono text-zinc-100">₹{row.feeInr}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {phoneTab === 'history' && (
            <div className="space-y-2">
              {career.walletLedger.length === 0 ? (
                <div className="text-center py-8 text-xs text-zinc-400 space-y-1">
                  <Clock className="w-6 h-6 mx-auto text-zinc-500" />
                  <p>No MudPay transactions recorded yet.</p>
                  <p className="text-[11px] text-zinc-500">
                    Tolls, red-light fines, ATM withdrawals, and cargo payouts appear here.
                  </p>
                </div>
              ) : (
                career.walletLedger.map((entry) => {
                  const isCredit = entry.amountInr >= 0;
                  return (
                    <div
                      key={entry.id}
                      className="p-3 rounded-xl bg-[#121822] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">{entry.label}</p>
                        <p className="text-[10px] font-mono text-zinc-400">
                          {entry.receiptNo ? `${entry.receiptNo} · ` : ''}
                          Bal ₹{entry.balanceAfterInr.toLocaleString('en-IN')}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-xs font-bold shrink-0 tabular-nums ${
                          isCredit ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {isCredit ? '+' : '-'}₹{Math.abs(entry.amountInr).toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Bottom Home Indicator Pill */}
        <div className="py-2 bg-[#090d13] border-t border-white/10 flex justify-center">
          <div className="w-24 h-1 rounded-full bg-zinc-600" />
        </div>
      </div>
    </div>
  );
}

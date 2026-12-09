import { useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Camera,
  CheckCircle2,
  Clock,
  Landmark,
  Navigation,
  QrCode,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Signal,
  Smartphone,
  Wallet,
  Wifi,
  Wind,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import { getTollTariffForCategory } from '../economy/economyConfig';
import { soundEngine } from '../audio/soundEngine';

export function InGamePhoneModal() {
  const activePanel = useGameStore((s) => s.activePanel);
  const closeDriverPhone = useGameStore((s) => s.closeDriverPhone);
  const phoneState = useGameStore((s) => s.phoneState);
  const phoneMode = useGameStore((s) => s.phoneMode);
  const setPhoneMode = useGameStore((s) => s.setPhoneMode);
  const phoneScanProgress = useGameStore((s) => s.phoneScanProgress);
  const detectedQrBoard = useGameStore((s) => s.detectedQrBoard);
  const safeDrivePhoneBlocked = useGameStore((s) => s.safeDrivePhoneBlocked);
  const rightWindowOpen = useGameStore((s) => s.rightWindowOpen);
  const setRightWindowTarget = useGameStore((s) => s.setRightWindowTarget);

  const moneyInr = useGameStore((s) => s.moneyInr);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const nearbyToll = useGameStore((s) => s.nearbyToll);
  const tollBarriersOpen = useGameStore((s) => s.tollBarriersOpen);
  const lastTollReceipt = useGameStore((s) => s.lastTollReceipt);
  const nearAtmZone = useGameStore((s) => s.nearAtmZone);
  const career = useGameStore((s) => s.career);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const economyConfig = useGameStore((s) => s.economyConfig);
  const confirmQrTollPayment = useGameStore((s) => s.confirmQrTollPayment);
  const withdrawAtmDriverAdvance = useGameStore((s) => s.withdrawAtmDriverAdvance);
  const setNavigationTargetId = useGameStore((s) => s.setNavigationTargetId);

  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);

  if (activePanel !== 'phone') return null;

  const vehicle = getVehicleConfigById(activeVehicleId);
  const vehicleTollFee = getTollTariffForCategory(vehicle.category, economyConfig);
  const isOpenCab = vehicle.category === 'tractor';
  const windowReady = isOpenCab || rightWindowOpen >= 0.55;

  const hrs = Math.floor(timeOfDay) % 24;
  const mins = Math.floor((timeOfDay - Math.floor(timeOfDay)) * 60);
  const clockLabel = `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;

  const qrLocked = Boolean(detectedQrBoard && phoneScanProgress >= 100);
  const barrierAlreadyOpen = detectedQrBoard
    ? Boolean(tollBarriersOpen[detectedQrBoard.plazaId])
    : nearbyToll
      ? Boolean(tollBarriersOpen[nearbyToll.plazaId])
      : false;

  const tollRateRows = [
    { label: '4x4 Off-Road Jeep', feeInr: economyConfig.tollTariffs.jeep_4x4 },
    { label: '4x4 Estate Pickup', feeInr: economyConfig.tollTariffs.pickup_truck },
    { label: 'Heavy Farm Tractor', feeInr: economyConfig.tollTariffs.tractor },
    { label: 'Flatbed / Recovery Truck', feeInr: economyConfig.tollTariffs.medium_truck },
    { label: 'Log Carrier / Heavy Cargo', feeInr: economyConfig.tollTariffs.heavy_truck },
  ];

  const handleConfirmQrPay = () => {
    soundEngine.unlock();
    setFeedback(null);
    if (!detectedQrBoard) {
      setFeedback({
        tone: 'error',
        text: 'Stop directly beside a Toll Booth QR Payment Board on NH-66 and aim the scanner.',
      });
      return;
    }
    const res = confirmQrTollPayment(detectedQrBoard.qrCode, detectedQrBoard.plazaId);
    if (res.ok && res.receipt) {
      soundEngine.playPaymentSuccessChime();
      setFeedback({
        tone: 'success',
        text: `QR Toll verified (${res.receipt.receiptNo}). ₹${res.receipt.amountInr} deducted — barrier raised!`,
      });
    } else if (res.reason === 'window_closed') {
      setRightWindowTarget(1);
      setFeedback({
        tone: 'error',
        text: 'Opening driver right window so the smartphone camera can scan the booth QR board…',
      });
    } else if (res.reason === 'not_stopped') {
      setFeedback({
        tone: 'error',
        text: 'Safe Driving Mode: bring your vehicle to a complete stop (< 8 km/h) before confirming QR payment.',
      });
    } else if (res.reason === 'already_paid') {
      setFeedback({
        tone: 'success',
        text: 'Duplicate payment blocked: toll already paid for this pass. Barrier is open!',
      });
    } else if (res.reason === 'insufficient_balance') {
      setFeedback({
        tone: 'error',
        text: `Insufficient MudPay balance (need ₹${res.requiredInr}). Visit Kerala Grameen ATM on SH-17.`,
      });
    } else {
      setFeedback({
        tone: 'error',
        text: 'QR code could not be verified. Align beside the toll booth QR board.',
      });
    }
  };

  const handleAtmWithdraw = () => {
    soundEngine.unlock();
    setFeedback(null);
    const res = withdrawAtmDriverAdvance();
    if (res.ok) {
      soundEngine.playPaymentSuccessChime();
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
    closeDriverPhone();
  };

  const isDrawing = phoneState === 'drawing';

  return (
    /* Docked cleanly to the right side so the player sees the 3D hand holding the physical 3D phone, the sliding 3D window, and the physical 3D toll QR board simultaneously! */
    <div className="fixed inset-y-0 right-0 z-40 pointer-events-none flex items-center justify-end p-2.5 sm:p-4">
      <div className="pointer-events-auto w-[315px] sm:w-[348px] max-h-[88vh] flex flex-col rounded-[28px] bg-[#0b1018]/95 backdrop-blur-md border-[2.5px] border-zinc-700/90 shadow-2xl overflow-hidden text-zinc-100">
        {/* Top Phone Status Bar & Dynamic Island */}
        <div className="px-4 pt-2.5 pb-2 bg-[#080c12] border-b border-white/10 flex items-center justify-between text-[10px] font-mono text-zinc-300">
          <span className="font-bold text-white">{clockLabel}</span>
          <div className="w-14 h-3 rounded-full bg-black border border-white/15" />
          <div className="flex items-center gap-1 text-emerald-400">
            <Signal className="w-3 h-3" />
            <Wifi className="w-3 h-3" />
            <span>5G</span>
          </div>
        </div>

        {/* App Header */}
        <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#0e201b] via-[#102620] to-[#0f1c24] border-b border-emerald-500/25 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300">
              <Smartphone className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h2 className="font-display text-sm font-bold tracking-wider text-white">
                  MudPay
                </h2>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[8px] font-mono uppercase text-emerald-300">
                  IN-GAME ONLY
                </span>
              </div>
              <p className="text-[9px] text-zinc-300">
                {isDrawing ? 'Taking phone from pocket…' : 'Physical Driver Smartphone · Virtual ₹'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeDriverPhone}
            aria-label="Put Phone Back in Pocket"
            title="Put phone back in pocket"
            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 flex items-center gap-1 text-[10px] font-mono text-zinc-200"
          >
            <span>Stow</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Wallet Balance Strip */}
        <div className="px-3.5 py-2.5 bg-[#101722] border-b border-white/10 flex items-center justify-between">
          <div>
            <p className="text-[9px] font-mono uppercase text-zinc-400 flex items-center gap-1">
              <Wallet className="w-3 h-3 text-emerald-400" />
              <span>Virtual Wallet</span>
            </p>
            <p className="font-display text-xl font-bold text-white tabular-nums">
              ₹{Math.round(moneyInr).toLocaleString('en-IN')}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] font-mono text-zinc-400 truncate max-w-[140px]">
              {vehicle.name}
            </p>
            <p className="text-[11px] font-mono font-semibold text-amber-300">
              Toll Tariff: ₹{vehicleTollFee}
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 bg-[#0a0f16] border-b border-white/10 p-1 gap-1">
          <button
            type="button"
            onClick={() => setPhoneMode('qr_scanner')}
            className={`py-1.5 rounded-lg text-[10px] font-display font-bold tracking-wider uppercase flex items-center justify-center gap-1 transition-colors ${
              phoneMode === 'qr_scanner'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>QR Scan</span>
          </button>
          <button
            type="button"
            onClick={() => setPhoneMode('home')}
            className={`py-1.5 rounded-lg text-[10px] font-display font-bold tracking-wider uppercase transition-colors ${
              phoneMode === 'home' || phoneMode === 'receipt'
                ? 'bg-emerald-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            Wallet
          </button>
          <button
            type="button"
            onClick={() => setPhoneMode('history')}
            className={`py-1.5 rounded-lg text-[10px] font-display font-bold tracking-wider uppercase transition-colors ${
              phoneMode === 'history'
                ? 'bg-sky-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            Ledger ({career.walletLedger.length})
          </button>
        </div>

        {/* Phone Body */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
          {feedback && (
            <div
              className={`p-2.5 rounded-xl border text-[11px] flex items-start gap-2 ${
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

          {/* === TAB 1: PHYSICAL 3D TOLL QR CAMERA SCANNER === */}
          {phoneMode === 'qr_scanner' && (
            <div className="space-y-3">
              {/* Live Simulated Camera Viewfinder */}
              <div className="relative rounded-2xl bg-[#06090f] border border-white/15 p-3 overflow-hidden">
                <div className="flex items-center justify-between text-[10px] font-mono text-zinc-400 mb-2">
                  <span className="flex items-center gap-1 text-emerald-400">
                    <Camera className="w-3.5 h-3.5" />
                    <span>TOLL QR CAMERA</span>
                  </span>
                  <span>
                    {detectedQrBoard ? `${detectedQrBoard.distanceM.toFixed(1)}m · LOCKED` : 'SEARCHING'}
                  </span>
                </div>

                {/* Safe Driving Mode Block */}
                {safeDrivePhoneBlocked ? (
                  <div className="py-6 px-3 rounded-xl bg-red-950/60 border border-red-500/50 text-center space-y-1.5">
                    <ShieldAlert className="w-7 h-7 text-red-400 mx-auto" />
                    <p className="font-display text-xs font-bold uppercase text-red-200">
                      Safe Driving Mode Active
                    </p>
                    <p className="text-[11px] text-red-300/90">
                      Stop at the yellow toll line (&lt; 8 km/h) before scanning the Toll QR Board.
                    </p>
                  </div>
                ) : !windowReady ? (
                  <div className="py-5 px-3 rounded-xl bg-amber-950/50 border border-amber-500/50 text-center space-y-2.5">
                    <Wind className="w-6 h-6 text-amber-400 mx-auto" />
                    <p className="font-display text-xs font-bold uppercase text-amber-200">
                      Right Door Window Closed
                    </p>
                    <p className="text-[11px] text-amber-200/80">
                      Roll down the driver-side window to aim your phone camera at the booth QR board.
                    </p>
                    <button
                      type="button"
                      onClick={() => setRightWindowTarget(1)}
                      className="w-full py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-xs font-bold uppercase"
                    >
                      Open Right Window Now ( ] )
                    </button>
                  </div>
                ) : (
                  <div className="relative h-36 rounded-xl bg-gradient-to-b from-[#0b131e] to-[#080d15] border border-white/10 flex flex-col items-center justify-center overflow-hidden">
                    {/* Scanning corner reticle */}
                    <div
                      className={`w-24 h-24 rounded-lg border-2 flex items-center justify-center relative transition-colors ${
                        qrLocked
                          ? 'border-emerald-400 bg-emerald-500/10'
                          : detectedQrBoard
                            ? 'border-amber-400 bg-amber-500/10'
                            : 'border-zinc-500/70'
                      }`}
                    >
                      <QrCode
                        className={`w-12 h-12 ${
                          qrLocked
                            ? 'text-emerald-300'
                            : detectedQrBoard
                              ? 'text-amber-300 animate-pulse'
                              : 'text-zinc-600'
                        }`}
                      />
                      {!qrLocked && (
                        <div className="absolute inset-x-1 top-1/2 h-0.5 bg-amber-400/90 shadow-[0_0_8px_#f59e0b] animate-pulse" />
                      )}
                    </div>

                    <p className="mt-2 text-[10px] font-mono text-zinc-300">
                      {qrLocked
                        ? 'QR BOARD RECOGNIZED · READY TO PAY'
                        : detectedQrBoard
                          ? `Scanning physical QR board… ${phoneScanProgress}%`
                          : 'Stop beside an NH-66 Toll Booth QR Board'}
                    </p>
                  </div>
                )}

                {/* Scan Progress Bar */}
                {detectedQrBoard && !barrierAlreadyOpen && (
                  <div className="mt-2.5 h-1.5 rounded-full bg-zinc-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-100"
                      style={{ width: `${Math.min(100, phoneScanProgress)}%` }}
                    />
                  </div>
                )}
              </div>

              {/* Recognized Toll Board Details & Explicit Confirm Payment */}
              {detectedQrBoard ? (
                <div className="rounded-2xl bg-[#121c29] border border-emerald-500/35 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[9px] font-mono uppercase text-emerald-400">
                        {detectedQrBoard.highwayLabel}
                      </p>
                      <h3 className="font-display text-sm font-bold text-white">
                        {detectedQrBoard.plazaName}
                      </h3>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                        barrierAlreadyOpen
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                          : 'bg-red-500/20 text-red-300 border border-red-400/40'
                      }`}
                    >
                      {barrierAlreadyOpen ? 'BARRIER UP' : 'CLOSED'}
                    </span>
                  </div>

                  <div className="rounded-xl bg-black/40 border border-white/10 p-2.5 space-y-1 text-[11px]">
                    <div className="flex justify-between text-zinc-400">
                      <span>Board QR ID</span>
                      <span className="font-mono text-zinc-200">{detectedQrBoard.qrCode.slice(-14)}</span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Vehicle Class</span>
                      <span className="text-white font-medium">{detectedQrBoard.vehicleCategoryLabel}</span>
                    </div>
                    <div className="flex justify-between text-zinc-400">
                      <span>Toll Amount</span>
                      <span className="font-mono font-bold text-amber-300">₹{detectedQrBoard.feeInr}</span>
                    </div>
                    <div className="flex justify-between text-zinc-400 border-t border-white/10 pt-1">
                      <span>Balance After Pay</span>
                      <span
                        className={`font-mono font-bold ${
                          moneyInr >= detectedQrBoard.feeInr ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        ₹{Math.max(0, Math.round(moneyInr - detectedQrBoard.feeInr)).toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  {barrierAlreadyOpen ? (
                    <div className="space-y-2">
                      <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-[11px] text-emerald-200 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>Toll verified & paid. Barrier is raised — proceed through lane!</span>
                      </div>
                      <button
                        type="button"
                        onClick={closeDriverPhone}
                        className="w-full py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-display text-xs font-bold uppercase"
                      >
                        Put Phone in Pocket & Drive
                      </button>
                    </div>
                  ) : moneyInr < detectedQrBoard.feeInr ? (
                    <button
                      type="button"
                      onClick={() => handleNavigateTo('kerala-grameen-atm')}
                      className="w-full py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-zinc-950 font-display text-xs font-bold uppercase flex items-center justify-center gap-1.5"
                    >
                      <Navigation className="w-4 h-4" />
                      <span>Insufficient ₹ · Pin Kerala Grameen ATM</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!qrLocked || safeDrivePhoneBlocked || !windowReady}
                      onClick={handleConfirmQrPay}
                      className={`w-full py-2.5 rounded-xl font-display text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 transition ${
                        qrLocked && !safeDrivePhoneBlocked && windowReady
                          ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-lg'
                          : 'bg-zinc-800 text-zinc-400 cursor-not-allowed'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>
                        {qrLocked
                          ? `Confirm QR Pay ₹${detectedQrBoard.feeInr} & Raise Barrier`
                          : `Scanning QR Board (${phoneScanProgress}%)…`}
                      </span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-[#111824] border border-white/10 p-3 text-[11px] text-zinc-300 space-y-2">
                  <p className="font-semibold text-white">How to Pay at NH-66 Toll Plazas:</p>
                  <ol className="list-decimal list-inside space-y-1 text-zinc-400">
                    <li>Stop at the yellow toll stop line beside a booth QR board.</li>
                    <li>Open the driver right window (<span className="font-mono text-zinc-200">]</span>).</li>
                    <li>Hold up your 3D smartphone to scan & confirm QR payment.</li>
                    <li>Wait for the physical barrier arm to rise, then stow phone & drive!</li>
                  </ol>
                  <button
                    type="button"
                    onClick={() => handleNavigateTo('nh66-west-toll')}
                    className="w-full py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-display text-[11px] font-bold uppercase"
                  >
                    Pin Nearest NH-66 Toll Plaza on GPS
                  </button>
                </div>
              )}
            </div>
          )}

          {/* === TAB 2: RECEIPT VIEW (AFTER SUCCESSFUL QR PAYMENT) === */}
          {phoneMode === 'receipt' && lastTollReceipt && (
            <div className="rounded-2xl bg-[#0c2119] border border-emerald-400/50 p-4 space-y-3">
              <div className="text-center space-y-1">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <p className="font-display text-base font-bold text-white uppercase">
                  Toll Payment Verified
                </p>
                <p className="font-mono text-xs text-emerald-300">{lastTollReceipt.receiptNo}</p>
              </div>
              <div className="rounded-xl bg-black/40 border border-emerald-500/25 p-3 space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-300">
                  <span>Plaza</span>
                  <span className="text-white font-medium text-right">{lastTollReceipt.plazaName}</span>
                </div>
                <div className="flex justify-between text-zinc-300">
                  <span>Amount Paid</span>
                  <span className="font-mono font-bold text-emerald-300">₹{lastTollReceipt.amountInr}</span>
                </div>
                <div className="flex justify-between text-zinc-300">
                  <span>Wallet Balance</span>
                  <span className="font-mono text-white">
                    ₹{lastTollReceipt.balanceAfterInr.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between text-zinc-300">
                  <span>Barrier Gate</span>
                  <span className="font-mono font-bold text-emerald-400">OPEN · PROCEED</span>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDriverPhone}
                className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-display text-xs font-bold uppercase"
              >
                Put Phone Back in Pocket & Drive
              </button>
            </div>
          )}

          {/* === TAB 3: WALLET HOME, ATM & GPS QUICK-PIN === */}
          {phoneMode === 'home' && (
            <>
              <button
                type="button"
                onClick={() => setPhoneMode('qr_scanner')}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 shadow-lg"
              >
                <QrCode className="w-4 h-4" />
                <span>Open Toll QR Camera Scanner</span>
              </button>

              {lastTollReceipt && (
                <div className="rounded-2xl bg-[#0e1f19] border border-emerald-500/35 p-3 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-emerald-400 flex items-center gap-1">
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Latest Receipt</span>
                    </span>
                    <span className="font-mono text-[10px] text-emerald-200">
                      {lastTollReceipt.receiptNo}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-white">{lastTollReceipt.plazaName}</p>
                  <div className="flex justify-between text-[11px] font-mono text-zinc-300">
                    <span>Paid: ₹{lastTollReceipt.amountInr}</span>
                    <span>Bal: ₹{lastTollReceipt.balanceAfterInr.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              )}

              {nearAtmZone && (
                <div className="rounded-2xl bg-[#112030] border border-sky-400/45 p-3.5 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <Landmark className="w-5 h-5 text-sky-400 shrink-0" />
                    <div>
                      <p className="text-[9px] font-mono uppercase text-sky-300">SH-17 ATM KIOSK</p>
                      <h3 className="font-display text-sm font-bold text-white">Kerala Grameen ATM</h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAtmWithdraw}
                    className="w-full py-2 rounded-xl bg-sky-400 hover:bg-sky-300 text-zinc-950 font-display text-xs font-bold uppercase flex items-center justify-center gap-1.5"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Withdraw ₹1,500 Driver Advance</span>
                  </button>
                </div>
              )}

              <div className="rounded-2xl bg-[#121923] border border-white/10 p-3 space-y-2">
                <p className="text-[10px] font-mono uppercase text-zinc-400">
                  GPS Quick-Pin · NH-66 Plazas & ATM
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

              <div className="rounded-2xl bg-[#11161f] border border-white/10 p-3 space-y-1.5">
                <p className="text-[10px] font-mono uppercase text-zinc-400">
                  Live NH-66 Toll Tariff Table
                </p>
                <div className="space-y-1 text-[11px]">
                  {tollRateRows.map((row) => (
                    <div key={row.label} className="flex justify-between text-zinc-300">
                      <span>{row.label}</span>
                      <span className="font-mono text-zinc-100">₹{row.feeInr}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* === TAB 4: PERSISTENT TRANSACTION HISTORY === */}
          {phoneMode === 'history' && (
            <div className="space-y-2">
              {career.walletLedger.length === 0 ? (
                <div className="text-center py-8 text-xs text-zinc-400 space-y-1">
                  <Clock className="w-6 h-6 mx-auto text-zinc-500" />
                  <p>No MudPay transactions recorded yet.</p>
                </div>
              ) : (
                career.walletLedger.map((entry) => {
                  const isCredit = entry.amountInr >= 0;
                  return (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-xl bg-[#121822] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-white truncate">{entry.label}</p>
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

        {/* Bottom Home Bar */}
        <div className="py-2 bg-[#080c12] border-t border-white/10 flex justify-center">
          <div className="w-20 h-1 rounded-full bg-zinc-600" />
        </div>
      </div>
    </div>
  );
}

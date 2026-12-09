import {
  AlertTriangle,
  Gauge,
  RotateCcw,
  Thermometer,
  Wrench,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { soundEngine } from '../audio/soundEngine';
import {
  buildBalancedRepairQuote,
  calculateFuelPurchaseCost,
} from '../economy/economyConfig';
import { getVehicleConfigById } from '../physics/vehicleConfig';

function HealthBar({
  label,
  value,
  subtext,
}: {
  label: string;
  value: number;
  subtext?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const color = pct < 35 ? '#ef4444' : pct < 70 ? '#f59e0b' : '#22c55e';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-300">{label}</span>
        <span className="font-mono tabular-nums text-zinc-200">
          {subtext ? `${subtext} · ` : ''}
          <strong style={{ color }}>{pct}%</strong>
        </span>
      </div>
      <div className="h-1.5 w-full bg-[#0b0d10] border border-white/8 overflow-hidden">
        <div
          className="h-full transition-all duration-150"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

export function VehicleDiagnosticsDrawer() {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const telemetry = useGameStore((s) => s.telemetry);
  const tyrePressureTargetPsi = useGameStore((s) => s.tyrePressureTargetPsi);
  const setTyrePressureTargetPsi = useGameStore((s) => s.setTyrePressureTargetPsi);
  const triggerHardResetToVillage = useGameStore((s) => s.triggerHardResetToVillage);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const economyConfig = useGameStore((s) => s.economyConfig);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const purchaseOneClickService = useGameStore((s) => s.purchaseOneClickService);

  if (activePanel !== 'diagnostics') return null;

  const { components, warnings } = telemetry;
  const vehicleCfg = getVehicleConfigById(activeVehicleId);
  const repairQuote = buildBalancedRepairQuote(components, vehicleCfg.category, economyConfig);
  const missingFuelL = Math.max(0, telemetry.fuelCapacityLiters - telemetry.fuelLiters);
  const missingFuelCost =
    missingFuelL >= 1
      ? calculateFuelPurchaseCost(missingFuelL, telemetry.fuelCapacityLiters, economyConfig)
      : 0;
  const serviceTotalCost = repairQuote.totalCostInr + missingFuelCost;
  const needsService =
    serviceTotalCost > 0 || telemetry.damagePct >= 5 || telemetry.isOverheating || telemetry.engineStatus === 'stalled' || telemetry.engineStatus === 'no_fuel';

  const psiPresets = [
    { label: 'Mud (14 PSI)', psi: 14 },
    { label: 'Trail (22 PSI)', psi: 22 },
    { label: 'Road (32 PSI)', psi: 32 },
  ];

  return (
    <div className="fixed top-16 right-4 z-30 w-[min(410px,calc(100vw-2rem))] max-h-[calc(100vh-11rem)] overflow-y-auto bg-[#13161b]/96 border border-white/12 rounded-md text-zinc-100 shadow-2xl">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <div className="flex items-center gap-2">
          <Wrench className="w-4 h-4 text-orange-400" />
          <h2 className="font-display text-sm font-semibold tracking-wider text-white">
            Vehicle Diagnostics & Tyre Pressure
          </h2>
        </div>
        <button
          type="button"
          onClick={closePanels}
          aria-label="Close diagnostics"
          className="p-1.5 rounded hover:bg-white/10 text-zinc-400 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* 1-Click Complete Service & Repair */}
        {needsService && (
          <div className="p-3 rounded bg-[#1a130f] border border-orange-500/60 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <p className="font-display text-xs font-bold tracking-wider text-orange-300 uppercase">
                Instant 1-Click Service
              </p>
              <p className="text-[11px] text-zinc-300">
                {repairQuote.severityLabel} ({Math.round(telemetry.damagePct)}%) · Repair ₹{repairQuote.totalCostInr} + Fuel ₹{missingFuelCost}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                purchaseOneClickService(Math.max(economyConfig.quickServiceBaseInr, serviceTotalCost), true);
                closePanels();
              }}
              className="px-3 py-2 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider whitespace-nowrap transition-colors"
            >
              Service · ₹{Math.min(moneyInr, Math.max(economyConfig.quickServiceBaseInr, serviceTotalCost)).toLocaleString('en-IN')}
            </button>
          </div>
        )}

        {/* Live Powertrain & Thermal Readouts */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="p-2.5 rounded bg-[#0c0e11] border border-white/8">
            <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 uppercase tracking-wider">
              <Gauge className="w-3 h-3 text-orange-400" />
              <span>Engine Output</span>
            </div>
            <p className="mt-1 font-mono text-sm font-bold text-white tabular-nums">
              {Math.round(telemetry.engineTorqueNm)} Nm · {Math.round(telemetry.enginePowerKw)} kW
            </p>
            <p className="text-[10px] font-mono text-zinc-400">
              {telemetry.rpm} / {telemetry.maxRpm} RPM ({telemetry.engineStatus})
            </p>
          </div>

          <div className="p-2.5 rounded bg-[#0c0e11] border border-white/8">
            <div className="flex items-center gap-1.5 text-[10px] text-zinc-400 uppercase tracking-wider">
              <Thermometer
                className={`w-3 h-3 ${warnings.overheat ? 'text-red-400' : 'text-orange-400'}`}
              />
              <span>Thermal & Oil</span>
            </div>
            <p
              className={`mt-1 font-mono text-sm font-bold tabular-nums ${
                warnings.overheat ? 'text-red-400' : 'text-white'
              }`}
            >
              {Math.round(telemetry.coolantTempC)}°C Cool · {Math.round(telemetry.engineTempC)}°C Eng
            </p>
            <p className="text-[10px] font-mono text-zinc-400">
              Oil {Math.round(telemetry.oilTempC)}°C · {telemetry.oilPressureBar.toFixed(1)} bar
            </p>
          </div>
        </div>

        {/* Live Fuel Economy & Range Card */}
        <div className="p-2.5 rounded bg-[#0c0e11] border border-white/8 grid grid-cols-3 gap-2 text-[11px] font-mono tabular-nums">
          <div>
            <p className="text-[9px] text-zinc-400 uppercase">Fuel Economy</p>
            <p className="font-bold text-emerald-300 mt-0.5">
              {telemetry.kmPerLiter > 0.1 ? `${telemetry.kmPerLiter.toFixed(1)} km/L` : `${telemetry.fuelBurnLph.toFixed(1)} L/h`}
            </p>
          </div>
          <div>
            <p className="text-[9px] text-zinc-400 uppercase">Consumption</p>
            <p className="font-bold text-sky-300 mt-0.5">
              {telemetry.lPer100Km > 0.1 ? `${telemetry.lPer100Km.toFixed(1)} L/100` : `${telemetry.fuelLiters.toFixed(0)}/${telemetry.fuelCapacityLiters}L`}
            </p>
          </div>
          <div>
            <p className="text-[9px] text-zinc-400 uppercase">Est. Range</p>
            <p className="font-bold text-amber-300 mt-0.5">
              ~{Math.round(telemetry.estimatedRangeKm)} km
            </p>
          </div>
        </div>

        {/* Adjustable Tyre Pressure (On-Board Compressor / Deflator) */}
        <div className="p-3 rounded bg-[#0c0e11] border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-200">On-Board Tyre Pressure Control</span>
            <span className="font-mono font-bold text-orange-400 tabular-nums">
              Target {tyrePressureTargetPsi} PSI
            </span>
          </div>
          <input
            type="range"
            min={12}
            max={38}
            step={1}
            value={tyrePressureTargetPsi}
            onChange={(e) => setTyrePressureTargetPsi(parseInt(e.target.value, 10))}
            className="mud-slider w-full"
          />
          <div className="grid grid-cols-3 gap-1.5">
            {psiPresets.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => setTyrePressureTargetPsi(p.psi)}
                className={`py-1.5 px-2 rounded text-[11px] font-mono border transition-colors ${
                  Math.abs(tyrePressureTargetPsi - p.psi) <= 1
                    ? 'bg-orange-500 text-zinc-950 border-orange-400 font-bold'
                    : 'bg-[#181c23] text-zinc-300 border-white/10 hover:border-white/25'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Airing down to <strong className="text-zinc-200">12–16 PSI</strong> expands the tyre
            footprint for mud, sand & rock floatation, while{' '}
            <strong className="text-zinc-200">30–34 PSI</strong> lowers rolling drag on asphalt.
            Punctured tyres cannot hold air until repaired at Ghats 4x4 Garage.
          </p>
        </div>

        {/* 4-Wheel Tyre & Suspension Matrix */}
        <div className="space-y-2">
          <p className="text-[11px] font-display font-semibold tracking-wider uppercase text-zinc-400">
            Tyres & Suspension Corners
          </p>
          <div className="grid grid-cols-2 gap-2">
            {components.tyres.map((tyre, idx) => {
              const wheelLabel = (['FL', 'FR', 'RL', 'RR'] as const)[idx];
              const suspH = Math.round(components.suspension[idx]);
              const tyreH = Math.round(tyre.health);
              const treadPct = Math.round((1 - tyre.wear) * 100);
              return (
                <div
                  key={wheelLabel}
                  className={`p-2.5 rounded border text-[11px] space-y-1 ${
                    tyre.punctured
                      ? 'bg-red-500/12 border-red-500/60'
                      : 'bg-[#0c0e11] border-white/8'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono">
                    <span className="font-bold text-white">{wheelLabel}</span>
                    <span
                      className={
                        tyre.punctured
                          ? 'text-red-400 font-bold'
                          : tyre.pressurePsi < 18
                            ? 'text-amber-400'
                            : 'text-zinc-300'
                      }
                    >
                      {tyre.punctured ? 'PUNCTURED (4 PSI)' : `${tyre.pressurePsi.toFixed(0)} PSI`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
                    <span>Tyre {tyreH}%</span>
                    <span>Tread {treadPct}%</span>
                    <span>Susp {suspH}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Individual Mechanical Component Health */}
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          <p className="text-[11px] font-display font-semibold tracking-wider uppercase text-zinc-400">
            Mechanical & Electrical Systems
          </p>
          <HealthBar label="Engine Block & Turbo" value={components.engine} />
          <HealthBar label="Radiator & Cooling Core" value={components.radiator} />
          <HealthBar label="5-Speed Gearbox & Transfer Case" value={components.transmission} />
          <HealthBar
            label="Fuel Tank & Lines"
            value={components.fuelTank}
            subtext={warnings.fuelLeak ? 'LEAKING' : undefined}
          />
          <HealthBar label="Disc Brakes & Hydraulics" value={components.brakes} />
          <HealthBar label="Body Panels & Frame" value={components.body} />
          <div className="grid grid-cols-2 gap-2.5">
            <HealthBar
              label="Left Headlight"
              value={components.headlights.left}
              subtext={telemetry.leftHeadlightWorking ? undefined : 'OUT'}
            />
            <HealthBar
              label="Right Headlight"
              value={components.headlights.right}
              subtext={telemetry.rightHeadlightWorking ? undefined : 'OUT'}
            />
          </div>
        </div>

        {/* Touch & Desktop Winch Controls */}
        <div className="p-3 rounded bg-[#0c0e11] border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-zinc-200">Electric Winch & Towing</span>
            <div className="flex items-center gap-1">
              {(['front', 'rear'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => useGameStore.getState().setWinchMount(m)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase border ${
                    telemetry.winch.mount === m
                      ? 'bg-orange-500 text-zinc-950 border-orange-400 font-bold'
                      : 'bg-[#171b22] text-zinc-400 border-white/10'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] font-mono text-zinc-400">
            {telemetry.winch.attached
              ? `Attached: ${telemetry.winch.anchorLabel} (${telemetry.winch.currentDistM.toFixed(1)}m · ${(telemetry.winch.tensionN / 1000).toFixed(1)} kN)`
              : telemetry.winch.nearestAnchorLabel
                ? `Nearest Anchor: ${telemetry.winch.nearestAnchorLabel} (${telemetry.winch.nearestAnchorDistM?.toFixed(1)}m)`
                : 'No anchor within 28m range'}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                useGameStore.getState().dispatchWinchCommand('toggle_attach');
              }}
              className={`flex-1 py-1.5 px-2.5 rounded border text-xs font-display font-bold tracking-wider ${
                telemetry.winch.attached
                  ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                  : 'bg-orange-500/20 border-orange-500/60 text-orange-300'
              }`}
            >
              {telemetry.winch.attached ? 'Detach Winch (Y)' : 'Attach Winch (Y)'}
            </button>
            {telemetry.winch.attached && (
              <>
                <button
                  type="button"
                  onPointerDown={() => useGameStore.getState().setWinchReelIn(true)}
                  onPointerUp={() => useGameStore.getState().setWinchReelIn(false)}
                  onPointerLeave={() => useGameStore.getState().setWinchReelIn(false)}
                  className="py-1.5 px-2.5 rounded bg-orange-500 text-zinc-950 font-display text-xs font-bold tracking-wider"
                >
                  Hold Reel (J)
                </button>
                <button
                  type="button"
                  onPointerDown={() => useGameStore.getState().setWinchPayOut(true)}
                  onPointerUp={() => useGameStore.getState().setWinchPayOut(false)}
                  onPointerLeave={() => useGameStore.getState().setWinchPayOut(false)}
                  className="py-1.5 px-2.5 rounded bg-[#1c212b] border border-white/15 text-zinc-200 font-display text-xs font-bold tracking-wider"
                >
                  Slack (O)
                </button>
              </>
            )}
          </div>
        </div>

        {/* Emergency Tow-Back Option when winching is impossible */}
        <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-3">
          <div className="text-[11px] text-zinc-400">
            <p className="text-zinc-200 font-medium flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5 text-orange-400" />
              <span>Emergency Recovery</span>
            </p>
            <p>Safe reset back to Village Square if stuck out of winch range.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              triggerHardResetToVillage();
              closePanels();
            }}
            className="px-3 py-1.5 rounded bg-[#1c212b] hover:bg-orange-500 hover:text-zinc-950 border border-orange-500/45 text-xs font-display font-bold tracking-wider text-orange-300 flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Village Reset</span>
          </button>
        </div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import {
  Check,
  Info,
  Lock,
  Megaphone,
  Palette,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import {
  ACCESSORY_OPTIONS,
  DECAL_OPTIONS,
  HORN_OPTIONS,
  INTERIOR_THEME_OPTIONS,
  PAINT_OPTIONS,
  PREMIUM_PACK_BLUEPRINTS,
  RIM_OPTIONS,
} from '../shop/cosmeticCatalog';
import { soundEngine } from '../audio/soundEngine';
import { trackAnonymousEvent } from '../storage/cloudSaveMigration';

type ShopTab = 'paint' | 'decal' | 'rims' | 'interior' | 'horns' | 'accessories' | 'premium';

export function CosmeticShopModal() {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const moneyInr = useGameStore((s) => s.moneyInr);
  const customization = useGameStore((s) => s.customization);
  const purchaseAndEquipCosmetic = useGameStore((s) => s.purchaseAndEquipCosmetic);
  const toggleAccessory = useGameStore((s) => s.toggleAccessory);
  const analyticsConsent = useGameStore((s) => s.analyticsConsent);

  const [tab, setTab] = useState<ShopTab>('paint');
  const [feedback, setFeedback] = useState<string | null>(null);

  if (activePanel !== 'shop') return null;

  const isOwned = (id: string) => customization.ownedCosmetics.includes(id);

  const handleEquipOrBuy = (
    id: string,
    slot:
      | 'paint'
      | 'decal'
      | 'rim'
      | 'interior'
      | 'horn'
      | 'roofRack'
      | 'bullbarTrim'
      | 'rollCage'
      | 'winchMount'
      | 'mudguards',
    priceInr: number,
    label: string,
    hornValue?: 'factory' | 'kerala_bus' | 'rally_twin' | 'expedition_low'
  ) => {
    const owned = isOwned(id);
    const ok = purchaseAndEquipCosmetic(id, slot, priceInr, hornValue);
    if (!ok) {
      setFeedback(`Insufficient funds for ${label}. Drive & discover landmarks to earn more INR.`);
      return;
    }
    trackAnonymousEvent(analyticsConsent, 'cosmetic_equipped', id);
    setFeedback(
      owned
        ? `Equipped ${label} on your Malabar 4x4.`
        : `Unlocked & equipped ${label} for ₹${priceInr.toLocaleString('en-IN')}.`
    );
  };

  const handleTestHorn = (style: 'factory' | 'kerala_bus' | 'rally_twin' | 'expedition_low') => {
    soundEngine.unlock();
    soundEngine.setHorn(true, style);
    window.setTimeout(() => soundEngine.setHorn(false, style), 450);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-end bg-black/45 p-3 sm:p-5 pointer-events-auto">
      <div className="w-full max-w-xl max-h-[88vh] flex flex-col bg-[#111419]/96 border border-white/15 rounded-md shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 bg-[#0c0f14]">
          <div>
            <div className="flex items-center gap-2">
              <Palette className="w-4 h-4 text-orange-400" />
              <h2 className="font-display text-base font-bold tracking-[0.12em] text-white">
                COSMETIC CUSTOMIZATION SHOP
              </h2>
            </div>
            <p className="text-[11px] text-zinc-400 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>100% visual customization · Zero pay-to-win physics advantage</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <p className="text-[10px] font-mono text-zinc-400 uppercase">Wallet</p>
              <p className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
                ₹{Math.round(moneyInr).toLocaleString('en-IN')}
              </p>
            </div>
            <button
              type="button"
              onClick={closePanels}
              aria-label="Close Cosmetic Shop"
              className="w-8 h-8 rounded bg-white/5 hover:bg-white/10 flex items-center justify-center text-zinc-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex items-center gap-1 px-4 border-b border-white/10 bg-[#0e1116] overflow-x-auto">
          {(
            [
              { id: 'paint', label: 'Paint' },
              { id: 'decal', label: 'Liveries' },
              { id: 'rims', label: 'Rims' },
              { id: 'interior', label: 'Interior' },
              { id: 'horns', label: 'Horns' },
              { id: 'accessories', label: 'Accessories' },
              { id: 'premium', label: 'Expansions' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-2.5 text-xs font-display font-semibold tracking-wider border-b-2 transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'border-orange-500 text-orange-400'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div className="px-5 py-2 bg-orange-500/12 border-b border-orange-500/30 text-xs text-orange-200 flex items-center justify-between gap-2">
            <span>{feedback}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-orange-300 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tab === 'paint' &&
            PAINT_OPTIONS.map((p) => {
              const owned = isOwned(p.id);
              const equipped = customization.paintId === p.id;
              return (
                <div
                  key={p.id}
                  className={`p-3.5 rounded border flex items-center justify-between gap-3 ${
                    equipped
                      ? 'bg-orange-500/10 border-orange-500/60'
                      : 'bg-[#161a21] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-9 rounded border border-white/25 shrink-0"
                      style={{ backgroundColor: p.hex }}
                    />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-white truncate">{p.name}</p>
                      <p className="text-xs text-zinc-400">{p.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEquipOrBuy(p.id, 'paint', p.priceInr, p.name)}
                    disabled={equipped}
                    className={`px-3 py-1.5 rounded text-xs font-display font-bold tracking-wider whitespace-nowrap ${
                      equipped
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : owned
                          ? 'bg-white/10 hover:bg-white/15 text-white'
                          : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                    }`}
                  >
                    {equipped ? (
                      <span className="flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Equipped
                      </span>
                    ) : owned ? (
                      'Equip'
                    ) : (
                      `₹${p.priceInr.toLocaleString('en-IN')}`
                    )}
                  </button>
                </div>
              );
            })}

          {tab === 'decal' &&
            DECAL_OPTIONS.map((d) => {
              const owned = isOwned(d.id);
              const equipped = customization.decalId === d.id;
              return (
                <div
                  key={d.id}
                  className={`p-3.5 rounded border flex items-center justify-between gap-3 ${
                    equipped
                      ? 'bg-orange-500/10 border-orange-500/60'
                      : 'bg-[#161a21] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-4 rounded-xs border border-white/25 shrink-0"
                      style={{ backgroundColor: d.hex }}
                    />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-white truncate">{d.name}</p>
                      <p className="text-xs text-zinc-400">{d.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEquipOrBuy(d.id, 'decal', d.priceInr, d.name)}
                    disabled={equipped}
                    className={`px-3 py-1.5 rounded text-xs font-display font-bold tracking-wider whitespace-nowrap ${
                      equipped
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : owned
                          ? 'bg-white/10 hover:bg-white/15 text-white'
                          : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                    }`}
                  >
                    {equipped ? 'Equipped' : owned ? 'Equip' : `₹${d.priceInr.toLocaleString('en-IN')}`}
                  </button>
                </div>
              );
            })}

          {tab === 'rims' &&
            RIM_OPTIONS.map((r) => {
              const owned = isOwned(r.id);
              const equipped = customization.rimId === r.id;
              return (
                <div
                  key={r.id}
                  className={`p-3.5 rounded border flex items-center justify-between gap-3 ${
                    equipped
                      ? 'bg-orange-500/10 border-orange-500/60'
                      : 'bg-[#161a21] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-9 h-9 rounded-full border-4 shrink-0"
                      style={{ backgroundColor: r.spokeHex, borderColor: r.beadlockHex }}
                    />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-white truncate">{r.name}</p>
                      <p className="text-xs text-zinc-400">{r.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEquipOrBuy(r.id, 'rim', r.priceInr, r.name)}
                    disabled={equipped}
                    className={`px-3 py-1.5 rounded text-xs font-display font-bold tracking-wider whitespace-nowrap ${
                      equipped
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : owned
                          ? 'bg-white/10 hover:bg-white/15 text-white'
                          : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                    }`}
                  >
                    {equipped ? 'Equipped' : owned ? 'Equip' : `₹${r.priceInr.toLocaleString('en-IN')}`}
                  </button>
                </div>
              );
            })}

          {tab === 'interior' &&
            INTERIOR_THEME_OPTIONS.map((it) => {
              const owned = isOwned(it.id);
              const equipped = customization.interiorThemeId === it.id;
              return (
                <div
                  key={it.id}
                  className={`p-3.5 rounded border flex items-center justify-between gap-3 ${
                    equipped
                      ? 'bg-orange-500/10 border-orange-500/60'
                      : 'bg-[#161a21] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-8 h-8 rounded border border-white/20 shrink-0"
                      style={{ backgroundColor: it.accentHex }}
                    />
                    <div className="min-w-0">
                      <p className="font-display text-sm font-bold text-white truncate">{it.name}</p>
                      <p className="text-xs text-zinc-400">{it.description}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEquipOrBuy(it.id, 'interior', it.priceInr, it.name)}
                    disabled={equipped}
                    className={`px-3 py-1.5 rounded text-xs font-display font-bold tracking-wider whitespace-nowrap ${
                      equipped
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : owned
                          ? 'bg-white/10 hover:bg-white/15 text-white'
                          : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                    }`}
                  >
                    {equipped ? 'Equipped' : owned ? 'Equip' : `₹${it.priceInr.toLocaleString('en-IN')}`}
                  </button>
                </div>
              );
            })}

          {tab === 'horns' &&
            HORN_OPTIONS.map((h) => {
              const owned = isOwned(h.id);
              const equipped = customization.hornId === h.hornStyle;
              return (
                <div
                  key={h.id}
                  className={`p-3.5 rounded border flex items-center justify-between gap-3 ${
                    equipped
                      ? 'bg-orange-500/10 border-orange-500/60'
                      : 'bg-[#161a21] border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-white truncate">{h.name}</p>
                    <p className="text-xs text-zinc-400">{h.description}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTestHorn(h.hornStyle)}
                      title="Preview Horn Sound"
                      className="px-2.5 py-1.5 rounded bg-[#0e1116] border border-white/15 hover:border-orange-400 text-xs text-zinc-200 flex items-center gap-1"
                    >
                      <Megaphone className="w-3.5 h-3.5 text-orange-400" />
                      <span>Test</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleEquipOrBuy(h.id, 'horn', h.priceInr, h.name, h.hornStyle)
                      }
                      disabled={equipped}
                      className={`px-3 py-1.5 rounded text-xs font-display font-bold tracking-wider whitespace-nowrap ${
                        equipped
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : owned
                            ? 'bg-white/10 hover:bg-white/15 text-white'
                            : 'bg-orange-500 hover:bg-orange-400 text-zinc-950'
                      }`}
                    >
                      {equipped ? 'Active' : owned ? 'Equip' : `₹${h.priceInr.toLocaleString('en-IN')}`}
                    </button>
                  </div>
                </div>
              );
            })}

          {tab === 'accessories' &&
            ACCESSORY_OPTIONS.map((a) => {
              const owned = isOwned(a.id);
              const enabled = customization[a.key];
              return (
                <div
                  key={a.id}
                  className={`p-3.5 rounded border flex items-center justify-between gap-3 ${
                    enabled
                      ? 'bg-orange-500/10 border-orange-500/60'
                      : 'bg-[#161a21] border-white/10'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-white truncate">{a.name}</p>
                    <p className="text-xs text-zinc-400">{a.description}</p>
                  </div>
                  {owned ? (
                    <button
                      type="button"
                      onClick={() => toggleAccessory(a.key)}
                      className={`px-3 py-1.5 rounded text-xs font-display font-bold tracking-wider whitespace-nowrap ${
                        enabled
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                          : 'bg-white/10 hover:bg-white/15 text-white'
                      }`}
                    >
                      {enabled ? 'Mounted (Hide)' : 'Mount'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleEquipOrBuy(a.id, a.key, a.priceInr, a.name)}
                      className="px-3 py-1.5 rounded text-xs font-display font-bold tracking-wider bg-orange-500 hover:bg-orange-400 text-zinc-950 whitespace-nowrap"
                    >
                      ₹{a.priceInr.toLocaleString('en-IN')}
                    </button>
                  )}
                </div>
              );
            })}

          {tab === 'premium' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded bg-[#161b23] border border-sky-500/35 text-xs text-zinc-300 flex items-start gap-2.5">
                <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-white">Real-Money Expansions & Rewarded Bonus Status</p>
                  <p className="text-zinc-400 mt-0.5 leading-relaxed">
                    Optional paid expansion packs require live Stripe / Google Play Billing merchant credentials on the server before real checkout can open. Optional rewarded bonuses (e.g., garage repair discount) never interrupt driving and remain inactive until an official AdMob / Unity Ads SDK unit ID is configured.
                  </p>
                </div>
              </div>

              {PREMIUM_PACK_BLUEPRINTS.map((pack) => (
                <div
                  key={pack.id}
                  className="p-4 rounded bg-[#161a21] border border-white/10 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-display text-sm font-bold text-white flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-orange-400" />
                        <span>{pack.title}</span>
                      </p>
                      <p className="text-xs text-zinc-400">{pack.subtitle}</p>
                    </div>
                    <span className="font-mono text-xs text-zinc-300 whitespace-nowrap">
                      {pack.plannedPriceDisplay}
                    </span>
                  </div>
                  <ul className="text-xs text-zinc-300 space-y-1 pl-4 list-disc">
                    {pack.contents.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <div className="pt-1 flex items-center justify-between">
                    <span className="text-[11px] font-mono text-zinc-400">{pack.statusLabel}</span>
                    <button
                      type="button"
                      disabled
                      className="px-3 py-1.5 rounded bg-white/5 border border-white/10 text-zinc-500 text-xs font-display font-bold tracking-wider flex items-center gap-1.5 cursor-not-allowed"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Checkout Inactive</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { ArrowLeft, ShieldCheck } from 'lucide-react';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  onNavigate: (path: string) => void;
}

export function LegalPages({ page, onNavigate }: LegalPageProps) {
  return (
    <div className="fixed inset-0 overflow-y-auto touch-pan-y select-text bg-[#0b0d10] text-zinc-100 font-sans">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0b0d10]/95 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2 text-xs font-display font-bold tracking-wider uppercase text-zinc-300 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4 text-orange-400" />
            <span>Back to MUDLANDS</span>
          </button>
          <span className="font-display text-sm font-bold tracking-[0.16em] text-white">
            MUDLANDS
          </span>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-5 sm:px-8 py-14 space-y-8">
        {page === 'privacy' ? (
          <>
            <div className="space-y-2 border-b border-white/10 pb-6">
              <p className="font-mono text-xs tracking-[0.22em] text-orange-400 uppercase flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Privacy Policy</span>
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
                MUDLANDS Privacy Policy
              </h1>
              <p className="text-xs font-mono text-zinc-500">Effective Date: May 2026 · Creator: Rifad</p>
            </div>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">1. Local Save Data Storage</h2>
              <p>
                MUDLANDS stores your driving progress, odometer distance, in-game wallet balance, discovered landmarks, vehicle mechanical condition, owned cosmetics, and control preferences locally on your device using browser IndexedDB (<code>mudlands_game_db</code>). You can export or import your save as a JSON backup file at any time from the in-game Settings menu.
              </p>
            </section>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">2. Optional Anonymous Analytics</h2>
              <p>
                MUDLANDS includes an opt-in anonymous analytics system. No analytics events are transmitted unless you explicitly select &ldquo;Allow Anonymous Metrics&rdquo;. When enabled, only non-identifying aggregate counters (such as total sessions, approximate session length, cosmetic item popularity, landmark counts, and download button clicks) are recorded. MUDLANDS does not collect your name, email address, location, device contacts, or advertising trackers.
              </p>
            </section>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">3. Payments & Third-Party Store Billing</h2>
              <p>
                MUDLANDS never collects or stores credit card numbers, CVV codes, UPI credentials, or raw banking details on its servers. When optional paid expansions are activated in future releases, transactions will be processed exclusively by official third-party payment providers (Google Play Billing on Android, Stripe on Web/Windows) subject to their respective privacy policies.
              </p>
            </section>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">4. Optional Rewarded Advertisements</h2>
              <p>
                If optional rewarded bonuses are enabled in future mobile builds via an official SDK (such as Google AdMob or Unity Ads), viewing an ad will remain strictly opt-in and will never interrupt active driving. Consent choices will be presented prior to ad personalization.
              </p>
            </section>
          </>
        ) : (
          <>
            <div className="space-y-2 border-b border-white/10 pb-6">
              <p className="font-mono text-xs tracking-[0.22em] text-orange-400 uppercase">
                Legal Terms
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">
                MUDLANDS Terms of Use
              </h1>
              <p className="text-xs font-mono text-zinc-500">Effective Date: May 2026 · Creator: Rifad</p>
            </div>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">1. License & Fair Use</h2>
              <p>
                MUDLANDS is an independent off-road driving simulation created by Rifad. You are granted a personal, non-exclusive, non-transferable license to play MUDLANDS on supported web browsers, Android devices, and Windows PCs for personal entertainment.
              </p>
            </section>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">2. Zero Pay-to-Win Cosmetic Policy</h2>
              <p>
                In-game currency (INR) earned through driving and landmark exploration can be used for fuel, mechanical repairs, and visual cosmetics. Cosmetic paint finishes, liveries, rims, horns, and accessories do not grant gameplay or physics advantages.
              </p>
            </section>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">3. Verified Official Downloads</h2>
              <p>
                Download Android APK/AAB and Windows installers exclusively from official MUDLANDS release channels published and verified by the developer. MUDLANDS is provided &ldquo;as is&rdquo; during active iterative development.
              </p>
            </section>

            <section className="space-y-3 text-sm text-zinc-300 leading-relaxed">
              <h2 className="font-display text-lg font-bold text-white">4. Save Backups</h2>
              <p>
                Local progress is stored on your device. Clearing browser storage or uninstalling the application without exporting a JSON backup may remove local save data.
              </p>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

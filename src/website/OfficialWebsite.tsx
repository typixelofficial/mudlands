import { useEffect, useState } from 'react';
import {
  CloudRain,
  ExternalLink,
  Film,
  Globe,
  Mountain,
  Play,
  ShieldCheck,
} from 'lucide-react';
import type { GameReleaseRecord, SiteConfig } from '../types/platform';
import { useGameStore } from '../store/useGameStore';
import { trackAnonymousEvent } from '../storage/cloudSaveMigration';

interface OfficialWebsiteProps {
  onNavigate: (path: string) => void;
}

/* === CUSTOM ORANGE OFF-ROAD FEATURE VECTOR ICONS (MATCHING UPLOADED DESIGN) === */

function CoilSpringIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M11 5l14 4M25 9l-14 5M11 14l14 5M25 19l-14 5M11 24l14 4" />
      <path d="M18 3v30" strokeWidth="1.8" opacity="0.65" />
      <circle cx="18" cy="4" r="2" fill="currentColor" />
      <circle cx="18" cy="32" r="2" fill="currentColor" />
    </svg>
  );
}

function SuspensionAxleIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="4" y="6" width="5" height="9" rx="1.5" />
      <rect x="27" y="6" width="5" height="9" rx="1.5" />
      <rect x="4" y="21" width="5" height="9" rx="1.5" />
      <rect x="27" y="21" width="5" height="9" rx="1.5" />
      <path d="M9 10.5h18M9 25.5h18M18 10.5v15" />
      <circle cx="18" cy="18" r="3" fill="currentColor" />
    </svg>
  );
}

function MudSplashIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="currentColor" className={className}>
      <circle cx="18" cy="19" r="7" />
      <circle cx="10" cy="11" r="2.2" />
      <circle cx="24" cy="9" r="2.6" />
      <circle cx="29" cy="17" r="2" />
      <circle cx="8" cy="22" r="2.4" />
      <circle cx="26" cy="27" r="2.3" />
      <circle cx="14" cy="29" r="1.8" />
    </svg>
  );
}

function SteeringWheelIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="18" cy="18" r="12" />
      <circle cx="18" cy="18" r="3.2" />
      <path d="M6.5 17.5h8.3M21.2 17.5h8.3M18 21.2V30" />
    </svg>
  );
}

function VehicleFrontIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M7 16l2.5-7h17L29 16" />
      <rect x="5" y="16" width="26" height="9" rx="2.5" />
      <path d="M8 25v4M28 25v4" strokeWidth="3.5" />
      <circle cx="10.5" cy="20.5" r="1.8" fill="currentColor" />
      <circle cx="25.5" cy="20.5" r="1.8" fill="currentColor" />
      <path d="M15 19v3M18 19v3M21 19v3" />
    </svg>
  );
}

function WinchHookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 36" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <rect x="11" y="5" width="14" height="7" rx="1.5" />
      <path d="M18 12v6.5" />
      <path d="M18 18.5a4.8 4.8 0 1 1-4.8 4.8c0-1.2.4-2.2 1.2-3" />
      <path d="M15 26.5c1.5 1.8 4.5 2 6.5.5" />
    </svg>
  );
}

function AndroidLogoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M17.6 9.48l1.84-3.18a.48.48 0 0 0-.17-.65.48.48 0 0 0-.65.17l-1.86 3.22a11.4 11.4 0 0 0-9.52 0L5.38 5.82a.48.48 0 0 0-.65-.17.48.48 0 0 0-.17.65l1.84 3.18C3.85 11.02 2.2 13.56 2 16.5h20c-.2-2.94-1.85-5.48-4.4-7.02zM8.5 13.75a1 1 0 1 1 0-2 1 1 0 0 1 0 2zm7 0a1 1 0 1 1 0-2 1 1 0 0 1 0 2z" />
    </svg>
  );
}

function WindowsLogoIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d="M3 5.45L10.94 4.35V11.5H3V5.45ZM11.95 4.21L21 3V11.5H11.95V4.21ZM3 12.5H10.94V19.65L3 18.55V12.5ZM11.95 12.5H21V21L11.95 19.79V12.5Z" />
    </svg>
  );
}

const FEATURE_STRIP_ITEMS = [
  { label: 'Realistic\nOff-Road Physics', Icon: CoilSpringIcon },
  { label: 'Advanced\nSuspension System', Icon: SuspensionAxleIcon },
  { label: 'Dynamic\nMud and Terrain', Icon: MudSplashIcon },
  { label: 'Right-Hand-\nDrive Cabin', Icon: SteeringWheelIcon },
  { label: 'Realistic\nVehicle Damage', Icon: VehicleFrontIcon },
  { label: 'Winch and\nRecovery System', Icon: WinchHookIcon },
  { label: 'Monsoon\nEnvironment', Icon: CloudRain },
  { label: 'Immersive\nDriving Experience', Icon: Mountain },
];

const GALLERY_ITEMS = [
  {
    src: '/src/assets/images/mudlands_hero_monsoon_1796810794201.jpg',
    caption: 'Malabar 4x4 cutting through deep red Kerala laterite mud trails.',
    tag: 'MUD-01 Monsoon Trail',
  },
  {
    src: '/src/assets/images/mudlands_cockpit_view_1796810795144.jpg',
    caption: 'Right-hand-drive cabin with live OLED gauges, GPS screen, and working wipers.',
    tag: 'Driver Cockpit View',
  },
  {
    src: '/src/assets/images/mudlands_valley_world_1796810795196.jpg',
    caption: 'Open-world Kerala village valley with misty mountain ridges and creeks.',
    tag: 'Village Valley World',
  },
  {
    src: '/src/assets/images/mudlands_winch_recovery_1796810798389.jpg',
    caption: 'Physical steel winch cable recovery pulling through heavy monsoon bogs.',
    tag: 'Winch & Recovery',
  },
];

function SectionHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="text-center">
      <div className="flex items-center justify-center gap-4">
        <span className="h-[2.5px] w-10 sm:w-14 bg-[#f97316]" aria-hidden="true" />
        <h2 className="font-display italic font-bold text-2xl sm:text-3xl tracking-[0.06em] text-white uppercase">
          {title}
        </h2>
        <span className="h-[2.5px] w-10 sm:w-14 bg-[#f97316]" aria-hidden="true" />
      </div>
      <p className="mt-2 text-xs sm:text-sm text-zinc-400">{subtitle}</p>
    </div>
  );
}

export function OfficialWebsite({ onNavigate }: OfficialWebsiteProps) {
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [releases, setReleases] = useState<GameReleaseRecord[]>([]);
  const analyticsConsent = useGameStore((s) => s.analyticsConsent);
  const setAnalyticsConsent = useGameStore((s) => s.setAnalyticsConsent);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/site-config').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/releases').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([cfg, rel]) => {
        if (!active) return;
        if (cfg) setSiteConfig(cfg as SiteConfig);
        if (rel?.releases) setReleases(rel.releases as GameReleaseRecord[]);
      })
      .catch(() => {
        // Keep clean fallback state if API is temporarily unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const androidRelease = releases.find(
    (r) => r.platform === 'android_apk' || r.platform === 'android_aab'
  );
  const windowsRelease = releases.find(
    (r) =>
      r.platform === 'windows_exe' ||
      r.platform === 'windows_msi' ||
      r.platform === 'windows_portable'
  );

  const creator = siteConfig?.creator ?? {
    name: 'Rifad',
    role: 'Creator & Lead Developer',
    intro:
      'MUDLANDS is an independent project built around a passion for realistic off-road driving, Kerala landscapes, and immersive vehicle simulation.',
    vision: '',
    journey: '',
    photoUrl: '',
    contactEmail: '',
    socialLinks: [],
  };

  const currentVersion = siteConfig?.currentVersion ?? '0.13.0';
  const announcements =
    siteConfig?.announcements && siteConfig.announcements.length > 0
      ? siteConfig.announcements
      : [
          {
            id: 'initial-release',
            version: `v${currentVersion}`,
            date: '2026',
            title: 'Playable 3D Off-Road Release',
            summary:
              'Playable MUD-01 Village Valley with Rapier3D 4x4 suspension physics, right-hand-drive cockpit, monsoon rain, winch recovery, and mobile controls.',
            category: 'release' as const,
          },
        ];

  const handlePlayBrowser = () => {
    trackAnonymousEvent(analyticsConsent, 'download_click', 'web_play');
    onNavigate('/play');
  };

  return (
    <div className="fixed inset-0 overflow-y-auto touch-pan-y select-text bg-[#0b0d10] text-zinc-100 font-sans">
      {/* === 3-ZONE TOP NAVIGATION BAR === */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#090b0e]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Two-Tone Italic Brand Wordmark */}
          <a
            href="#overview"
            className="font-display italic font-bold text-2xl tracking-[0.04em] whitespace-nowrap shrink-0"
          >
            <span className="text-white">MUD</span>
            <span className="text-[#f97316]">LANDS</span>
          </a>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-7 text-xs font-semibold tracking-[0.1em] uppercase text-zinc-300">
            <a
              href="#overview"
              className="py-5 border-b-2 border-[#f97316] text-white whitespace-nowrap shrink-0"
            >
              Overview
            </a>
            <button
              type="button"
              onClick={() => onNavigate('/garage')}
              className="py-5 border-b-2 border-transparent hover:text-[#f97316] transition-colors whitespace-nowrap shrink-0 uppercase"
            >
              Garage &amp; Shop
            </button>
            <a
              href="#gameplay"
              className="py-5 border-b-2 border-transparent hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Gameplay
            </a>
            <a
              href="#gallery"
              className="py-5 border-b-2 border-transparent hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </a>
            <a
              href="#downloads"
              className="py-5 border-b-2 border-transparent hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Downloads
            </a>
          </nav>

          {/* Zone 3: Skewed Orange Primary Action CTA */}
          <button
            type="button"
            onClick={handlePlayBrowser}
            className="-skew-x-12 px-5 py-2.5 bg-gradient-to-r from-[#ff7b00] to-[#ea580c] hover:from-[#ff8e24] hover:to-[#f97316] text-zinc-950 font-display text-xs font-bold tracking-[0.12em] uppercase transition-colors whitespace-nowrap shrink-0 shadow-lg"
          >
            <span className="skew-x-12 flex items-center gap-1.5">
              <span>Play Game</span>
              <Play className="w-3 h-3 fill-current" />
            </span>
          </button>
        </div>
      </header>

      {/* === SECTION 1: CINEMATIC SUNSET 4x4 HERO === */}
      <section id="overview" className="relative min-h-[76vh] sm:min-h-[82vh] flex items-center border-b border-white/10 overflow-hidden">
        <img
          src="/src/assets/images/mudlands_hero_monsoon_1796810794201.jpg"
          alt="MUDLANDS 4x4 Jeep splashing through golden-hour Kerala mud trails"
          className="absolute inset-0 w-full h-full object-cover object-center scale-[1.01]"
        />
        {/* Warm cinematic sunset tint + strong dark left contrast scrim */}
        <div className="absolute inset-0 bg-gradient-to-r from-[#07090c]/92 via-[#090b0f]/62 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d10] via-transparent to-[#0b0d10]/35" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_72%_28%,rgba(249,115,22,0.18),transparent_55%)]" />

        <div className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 py-20 sm:py-24">
          <div className="max-w-xl">
            <h1 className="font-display italic font-bold text-6xl sm:text-7xl lg:text-[5.5rem] leading-[0.92] tracking-[0.02em] drop-shadow-xl">
              <span className="text-white">MUD</span>
              <span className="text-[#f97316]">LANDS</span>
            </h1>

            <p className="mt-3 font-display italic font-bold text-xl sm:text-3xl tracking-[0.06em] text-white uppercase">
              Off-Road Driving Simulator
            </p>

            <p className="mt-1.5 font-display italic font-bold text-lg sm:text-2xl tracking-[0.08em] text-[#f97316] uppercase">
              Drive. Explore. Conquer.
            </p>

            <p className="mt-4 text-sm sm:text-base text-zinc-200 max-w-md leading-relaxed">
              Experience realistic off-road driving through Kerala-inspired landscapes, challenging muddy trails, mountain roads and breathtaking valleys.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-4 pl-1.5">
              <button
                type="button"
                onClick={handlePlayBrowser}
                className="-skew-x-12 px-6 py-3 bg-gradient-to-r from-[#ff7b00] to-[#ea580c] hover:from-[#ff9129] hover:to-[#f97316] text-zinc-950 font-display text-xs sm:text-sm font-bold tracking-[0.12em] uppercase transition-colors shadow-xl"
              >
                <span className="skew-x-12 flex items-center gap-2 whitespace-nowrap">
                  <span>Play in Browser</span>
                  <Play className="w-3.5 h-3.5 fill-current" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('/garage')}
                className="-skew-x-12 px-6 py-3 bg-black/65 hover:bg-black/85 border border-white/65 text-white font-display text-xs sm:text-sm font-bold tracking-[0.12em] uppercase transition-colors"
              >
                <span className="skew-x-12 flex items-center gap-2 whitespace-nowrap">
                  <span>Garage &amp; Shop</span>
                  <Play className="w-3.5 h-3.5 fill-current" />
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* === SECTION 2: DIAGONAL SPLIT — WELCOME TO MUDLANDS === */}
      <section id="about" className="relative bg-[#0d1014] border-b border-white/10 overflow-hidden">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
          {/* Left Copy Column */}
          <div className="lg:col-span-5 px-5 sm:px-8 py-14 sm:py-16 flex flex-col justify-center relative z-10">
            <p className="font-display italic font-bold text-xs tracking-[0.18em] text-[#f97316] uppercase">
              Welcome to MUDLANDS
            </p>
            <h2 className="mt-2 font-display italic font-bold text-3xl sm:text-4xl text-white leading-[1.08]">
              Built for Grounded Off-Road Driving
            </h2>
            <p className="mt-4 text-sm sm:text-[15px] text-zinc-300 leading-relaxed">
              MUDLANDS is a realistic 3D off-road driving simulator built around Kerala-inspired village valleys, monsoon mud trails, challenging terrain, right-hand-drive vehicles and realistic four-wheel suspension physics.
            </p>
          </div>

          {/* Right Diagonal-Cropped Kerala Valley Photo */}
          <div className="lg:col-span-7 relative min-h-[260px] sm:min-h-[320px] lg:min-h-[340px]">
            <div
              className="absolute inset-0 lg:[clip-path:polygon(11%_0,100%_0,100%_100%,0%_100%)]"
            >
              <img
                src="/src/assets/images/mudlands_valley_world_1796810795196.jpg"
                alt="Misty Kerala village valley surrounded by coconut palms and mountain hills"
                className="w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0d1014]/50 via-transparent to-transparent" />
            </div>
          </div>
        </div>
      </section>

      {/* === SECTION 3: GAMEPLAY FEATURES (8-ICON HORIZONTAL STRIP) === */}
      <section id="gameplay" className="bg-[#101318] border-b border-white/10 py-14 sm:py-16">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <SectionHeading
            title="Gameplay Features"
            subtitle="Experience the ultimate off-road adventure"
          />

          <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-y-8 lg:gap-y-0 lg:divide-x lg:divide-white/10">
            {FEATURE_STRIP_ITEMS.map(({ label, Icon }) => (
              <div
                key={label}
                className="px-3 flex flex-col items-center text-center gap-3"
              >
                <Icon className="w-9 h-9 text-[#f97316] shrink-0" />
                <span className="text-xs font-semibold text-zinc-200 leading-snug whitespace-pre-line">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* === SECTION 4: DOWNLOAD MUDLANDS (3 VISUAL PLATFORM CARDS) === */}
      <section id="downloads" className="bg-[#0c0f13] border-b border-white/10 py-16 sm:py-20">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <SectionHeading
            title="Download MUDLANDS"
            subtitle="Experience MUDLANDS on your preferred platform."
          />

          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Card 1: Web Browser (Always Live) */}
            <article className="bg-[#14181f] border border-white/12 rounded-md overflow-hidden flex flex-col justify-between shadow-xl">
              <div>
                <div className="aspect-[16/9] overflow-hidden bg-black">
                  <img
                    src="/src/assets/images/mudlands_hero_monsoon_1796810794201.jpg"
                    alt="MUDLANDS Web Browser 3D Simulator"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="p-5">
                  <h3 className="font-display text-lg font-bold text-white">
                    MUDLANDS – Web Browser
                  </h3>
                  <div className="mt-2 h-[2px] w-7 bg-[#f97316]" />
                  <p className="mt-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    Play the full 3D off-road simulator directly in your browser. No installation required.
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 space-y-3">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="flex items-center gap-1.5 text-zinc-300 font-semibold">
                    <Globe className="w-4 h-4 text-zinc-400" />
                    <span>WEBGL2</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-xs bg-emerald-600 text-white font-bold uppercase tracking-wider">
                    Available Now
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handlePlayBrowser}
                  className="w-full py-2.5 rounded-sm bg-gradient-to-r from-[#ff7b00] to-[#ea580c] hover:from-[#ff9129] hover:to-[#f97316] text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span>Play in Browser</span>
                  <Play className="w-3 h-3 fill-current" />
                </button>
              </div>
            </article>

            {/* Card 2: Android APK (Verified-Only Gating) */}
            <article className="bg-[#14181f] border border-white/12 rounded-md overflow-hidden flex flex-col justify-between shadow-xl">
              <div>
                <div className="aspect-[16/9] overflow-hidden bg-black">
                  <img
                    src="/src/assets/images/mudlands_winch_recovery_1796810798389.jpg"
                    alt="MUDLANDS Android Off-Road Release"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="p-5">
                  <h3 className="font-display text-lg font-bold text-white">
                    MUDLANDS – Android
                  </h3>
                  <div className="mt-2 h-[2px] w-7 bg-[#f97316]" />
                  <p className="mt-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    Experience off-road driving on your Android device with touch controls and mobile-optimized gameplay.
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 space-y-3">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="flex items-center gap-1.5 text-zinc-300 font-semibold">
                    <AndroidLogoIcon className="w-4 h-4 text-[#f97316]" />
                    <span>ANDROID APK</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-xs font-bold uppercase tracking-wider ${
                      androidRelease?.downloadable
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-700/80 text-zinc-300'
                    }`}
                  >
                    {androidRelease?.downloadable ? 'Verified' : 'Build Pending'}
                  </span>
                </div>

                {androidRelease?.downloadable && androidRelease.downloadUrl ? (
                  <a
                    href={androidRelease.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackAnonymousEvent(analyticsConsent, 'download_click', 'android_apk')}
                    className="w-full py-2.5 rounded-sm bg-gradient-to-r from-[#ff7b00] to-[#ea580c] hover:from-[#ff9129] hover:to-[#f97316] text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Download APK</span>
                    <Play className="w-3 h-3 fill-current" />
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 rounded-sm bg-zinc-700/55 border border-white/10 text-zinc-400 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 cursor-not-allowed"
                  >
                    <span>Download APK</span>
                    <Play className="w-3 h-3 fill-current opacity-60" />
                  </button>
                )}
              </div>
            </article>

            {/* Card 3: Windows PC (Verified-Only Gating) */}
            <article className="bg-[#14181f] border border-white/12 rounded-md overflow-hidden flex flex-col justify-between shadow-xl">
              <div>
                <div className="aspect-[16/9] overflow-hidden bg-black">
                  <img
                    src="/src/assets/images/mudlands_cockpit_view_1796810795144.jpg"
                    alt="MUDLANDS Windows PC Simulator"
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="p-5">
                  <h3 className="font-display text-lg font-bold text-white">
                    MUDLANDS – Windows PC
                  </h3>
                  <div className="mt-2 h-[2px] w-7 bg-[#f97316]" />
                  <p className="mt-3 text-xs sm:text-sm text-zinc-300 leading-relaxed">
                    Experience the full off-road simulator with keyboard and controller support.
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 space-y-3">
                <div className="flex items-center justify-between text-[11px] font-mono">
                  <span className="flex items-center gap-1.5 text-zinc-300 font-semibold">
                    <WindowsLogoIcon className="w-3.5 h-3.5 text-zinc-200" />
                    <span>WINDOWS 10 / 11</span>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-xs font-bold uppercase tracking-wider ${
                      windowsRelease?.downloadable
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-700/80 text-zinc-300'
                    }`}
                  >
                    {windowsRelease?.downloadable ? 'Verified' : 'Build Pending'}
                  </span>
                </div>

                {windowsRelease?.downloadable && windowsRelease.downloadUrl ? (
                  <a
                    href={windowsRelease.downloadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => trackAnonymousEvent(analyticsConsent, 'download_click', 'windows_exe')}
                    className="w-full py-2.5 rounded-sm bg-gradient-to-r from-[#ff7b00] to-[#ea580c] hover:from-[#ff9129] hover:to-[#f97316] text-zinc-950 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Download for Windows</span>
                    <Play className="w-3 h-3 fill-current" />
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full py-2.5 rounded-sm bg-zinc-700/55 border border-white/10 text-zinc-400 font-display text-xs font-bold tracking-[0.1em] uppercase flex items-center justify-center gap-1.5 cursor-not-allowed"
                  >
                    <span>Download for Windows</span>
                    <Play className="w-3 h-3 fill-current opacity-60" />
                  </button>
                )}
              </div>
            </article>
          </div>
        </div>
      </section>

      {/* === SECTION 5: GALLERY SHOWCASE (ANCHORED FROM TOP NAV) === */}
      <section id="gallery" className="bg-[#101318] border-b border-white/10 py-16">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <SectionHeading
            title="Inside MUDLANDS"
            subtitle="Explore Kerala mud trails, right-hand-drive cabin views, and off-road recovery."
          />

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {GALLERY_ITEMS.map((item) => (
              <figure
                key={item.tag}
                className="rounded-md overflow-hidden bg-[#14181f] border border-white/10"
              >
                <div className="aspect-video overflow-hidden bg-black">
                  <img
                    src={item.src}
                    alt={item.caption}
                    className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                    loading="lazy"
                  />
                </div>
                <figcaption className="p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#f97316]">
                    {item.tag}
                  </p>
                  <p className="mt-1 text-xs text-zinc-300 leading-relaxed">{item.caption}</p>
                </figcaption>
              </figure>
            ))}
          </div>

          {siteConfig?.trailerStatus === 'ready' && siteConfig.trailerEmbedUrl ? (
            <div className="mt-6 p-4 rounded-md bg-[#14181f] border border-white/10 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Film className="w-5 h-5 text-[#f97316]" />
                <span className="font-display text-sm font-bold text-white">
                  Official Gameplay Trailer Available
                </span>
              </div>
              <a
                href={siteConfig.trailerEmbedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-sm bg-[#f97316] hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold uppercase flex items-center gap-1.5"
              >
                <span>Watch Trailer</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : null}
        </div>
      </section>

      {/* === SECTION 6: UPDATES & ROADMAP === */}
      <section id="updates" className="relative py-16 sm:py-20 border-b border-white/10 overflow-hidden">
        <img
          src="/src/assets/images/mudlands_valley_world_1796810795196.jpg"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-22"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0b0d10]/92 via-[#0b0d10]/78 to-[#0b0d10]/95" />

        <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8">
          <SectionHeading
            title="Updates & Roadmap"
            subtitle="Stay tuned for new features, improvements and more."
          />

          <div className="mt-10 space-y-3.5">
            {announcements.map((item) => {
              const isReleased = item.category === 'release';
              return (
                <article
                  key={item.id}
                  className="bg-[#12161d]/92 border border-white/12 rounded-md px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-lg"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
                    {/* Skewed Orange Version Badge + Date */}
                    <div className="shrink-0 min-w-[108px]">
                      <span className="inline-block -skew-x-12 px-3 py-1 bg-[#f97316] text-zinc-950 font-display italic font-bold text-sm tracking-wide">
                        <span className="inline-block skew-x-12">{item.version}</span>
                      </span>
                      <p className="mt-1.5 text-[11px] font-mono text-zinc-400">{item.date}</p>
                    </div>

                    {/* Title & Summary */}
                    <div>
                      <h3 className="font-display text-base sm:text-lg font-bold text-white">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-3xl">
                        {item.summary}
                      </p>
                    </div>
                  </div>

                  {/* Status Label */}
                  <div className="shrink-0 self-start md:self-center">
                    <span
                      className={`inline-block px-3 py-1 rounded-xs text-[11px] font-semibold tracking-wide ${
                        isReleased
                          ? 'bg-emerald-600/90 text-white'
                          : item.category === 'development'
                            ? 'bg-amber-500/20 border border-amber-500/40 text-amber-300'
                            : 'bg-zinc-700/70 text-zinc-200'
                      }`}
                    >
                      {isReleased ? 'Released' : item.category === 'development' ? 'In Progress' : 'Planned'}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* === SECTION 7: MEET THE CREATOR — RIFAD (FULL-WIDTH GOLDEN-HOUR BANNER) === */}
      <section id="creator" className="relative min-h-[300px] sm:min-h-[340px] flex items-center border-b border-white/10 overflow-hidden">
        <img
          src={creator.photoUrl || '/src/assets/images/mudlands_hero_monsoon_1796810794201.jpg'}
          alt={`${creator.name} — Creator of MUDLANDS`}
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#080a0e]/95 via-[#0b0e13]/75 to-[#0b0d10]/30" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#080a0d] via-transparent to-[#0b0d10]/45" />

        <div className="relative z-10 max-w-7xl mx-auto w-full px-5 sm:px-8 py-14 sm:py-16">
          <div className="max-w-lg">
            <p className="font-display italic font-bold text-xs tracking-[0.2em] text-[#f97316] uppercase">
              Meet the Creator
            </p>
            <h2 className="mt-1.5 font-display italic font-bold text-4xl sm:text-5xl text-white leading-none">
              {creator.name}
            </h2>
            <p className="mt-2 font-display text-base sm:text-lg font-bold text-zinc-200">
              {creator.role}
            </p>
            <p className="mt-3 text-sm text-zinc-300 leading-relaxed">
              {creator.intro}
            </p>

            {(creator.contactEmail || creator.socialLinks.length > 0) && (
              <div className="mt-5 flex flex-wrap items-center gap-3 text-xs">
                {creator.contactEmail && (
                  <a
                    href={`mailto:${creator.contactEmail}`}
                    className="text-[#f97316] hover:underline font-mono"
                  >
                    {creator.contactEmail}
                  </a>
                )}
                {creator.socialLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded bg-white/10 hover:bg-white/15 text-zinc-200 flex items-center gap-1"
                  >
                    <span>{link.label}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* === SECTION 8: COMPACT HORIZONTAL FOOTER === */}
      <footer className="bg-[#080a0d] py-7">
        <div className="max-w-7xl mx-auto px-5 sm:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-5">
            {/* Left Wordmark */}
            <a
              href="#overview"
              className="font-display italic font-bold text-xl tracking-[0.04em] whitespace-nowrap shrink-0"
            >
              <span className="text-white">MUD</span>
              <span className="text-[#f97316]">LANDS</span>
            </a>

            {/* Center Navigation Mirror */}
            <nav aria-label="Footer Navigation" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-300">
              <a href="#overview" className="hover:text-white transition-colors">
                Overview
              </a>
              <a href="#gameplay" className="hover:text-white transition-colors">
                Gameplay
              </a>
              <a href="#gallery" className="hover:text-white transition-colors">
                Gallery
              </a>
              <a href="#downloads" className="hover:text-white transition-colors">
                Downloads
              </a>
              <a href="#updates" className="hover:text-white transition-colors">
                Updates
              </a>
              <button
                type="button"
                onClick={() => onNavigate('/privacy')}
                className="hover:text-white transition-colors"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/terms')}
                className="hover:text-white transition-colors"
              >
                Terms of Use
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className="text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                Admin
              </button>
            </nav>

            {/* Right Copyright */}
            <p className="text-[11px] text-zinc-500 whitespace-nowrap">
              © {new Date().getFullYear()} MUDLANDS. Created by {creator.name}.
            </p>
          </div>

          {/* Non-blocking Opt-In Anonymous Analytics Consent Bar */}
          {analyticsConsent === 'unset' && (
            <div className="mt-6 p-3.5 rounded bg-[#12161d] border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <p className="text-zinc-300 leading-relaxed">
                  MUDLANDS uses strictly optional, anonymous aggregate gameplay counters (no personal data, no ad tracking).
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setAnalyticsConsent('granted')}
                  className="px-3 py-1.5 rounded bg-[#f97316] hover:bg-orange-400 text-zinc-950 font-semibold"
                >
                  Allow Anonymous
                </button>
                <button
                  type="button"
                  onClick={() => setAnalyticsConsent('declined')}
                  className="px-3 py-1.5 rounded bg-white/10 hover:bg-white/15 text-zinc-200"
                >
                  Decline
                </button>
              </div>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}

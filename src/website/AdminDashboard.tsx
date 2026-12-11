import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Edit3,
  Globe,
  Image as ImageIcon,
  IndianRupee,
  Lock,
  LogOut,
  Map as MapIcon,
  Megaphone,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { AdminMultiplayerPanel } from './AdminMultiplayerPanel';
import type {
  AnalyticsSummary,
  BillboardAdRecord,
  BillboardLocationId,
  EconomyConfig,
  GameReleaseRecord,
  ReleasePlatform,
  SiteConfig,
} from '../types/platform';
import { BILLBOARD_SLOTS } from '../world/roadNetwork';
import {
  buildBalancedRepairQuote,
  calculateFuelPurchaseCost,
  calculateMissionProfitProjection,
  cloneEconomyConfig,
  DEFAULT_ECONOMY_CONFIG,
  getRecoveryFeeForCategory,
  sanitizeEconomyConfig,
} from '../economy/economyConfig';
import { PHASE14_MISSIONS } from '../world/missions';
import { KERALA_INTERDISTRICT_MISSIONS } from '../world/kerala/keralaMissions';
import type { KeralaDataManifest } from '../world/kerala/dataManifest';
import { VEHICLE_CATALOG } from '../physics/vehicleConfig';
import { createPristineComponents } from '../types/game';
import { useGameStore } from '../store/useGameStore';

interface AdminDashboardProps {
  onNavigate: (path: string) => void;
}

type AdminTab =
  | 'releases'
  | 'ads'
  | 'economy'
  | 'kerala_map'
  | 'multiplayer'
  | 'website'
  | 'monetization'
  | 'analytics';

interface KeralaAdminOverviewResponse {
  manifest: KeralaDataManifest | null;
  files: Array<{ name: string; exists: boolean; sizeBytes: number }>;
  config: {
    showCustomMud01Hub: boolean;
    reviewNote: string;
    corridorDistrictOverrides: Record<string, string>;
    lastChunkCheckAt: number | null;
    lastChunkCheckStats: {
      spatialCells: number;
      roadNodes: number;
      roadEdges: number;
      districtsVerified: number;
      buildMs: number;
    } | null;
  };
}

export function AdminDashboard({ onNavigate }: AdminDashboardProps) {
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    bootstrapRequired: boolean;
    authMode: string;
  }>({ loading: true, bootstrapRequired: false, authMode: 'loading' });

  // Signed Bearer token kept strictly in React memory (never persisted to localStorage)
  const [token, setToken] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [tab, setTab] = useState<AdminTab>('releases');
  const [releases, setReleases] = useState<GameReleaseRecord[]>([]);
  const [billboardAds, setBillboardAds] = useState<BillboardAdRecord[]>([]);
  const [siteConfig, setSiteConfig] = useState<SiteConfig | null>(null);
  const [economyForm, setEconomyForm] = useState<EconomyConfig>(
    cloneEconomyConfig(DEFAULT_ECONOMY_CONFIG)
  );
  const [savingEconomy, setSavingEconomy] = useState(false);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [keralaOverview, setKeralaOverview] = useState<KeralaAdminOverviewResponse | null>(null);
  const [rebuildingChunks, setRebuildingChunks] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const nextMonthIso = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  // Road Advertising form state
  const [editingAdId, setEditingAdId] = useState<string | null>(null);
  const [uploadingAdImage, setUploadingAdImage] = useState(false);
  const [adForm, setAdForm] = useState<{
    title: string;
    advertiserName: string;
    locationId: BillboardLocationId;
    imageFilename: string;
    imageUrl: string;
    imageWidth: number;
    imageHeight: number;
    imageMime: 'image/jpeg' | 'image/png' | 'image/webp';
    fileSizeBytes: number;
    startDate: string;
    endDate: string;
    active: boolean;
  }>({
    title: '',
    advertiserName: '',
    locationId: 'bb-toll-west',
    imageFilename: '',
    imageUrl: '',
    imageWidth: 0,
    imageHeight: 0,
    imageMime: 'image/png',
    fileSizeBytes: 0,
    startDate: todayIso,
    endDate: nextMonthIso,
    active: true,
  });

  // New release form state
  const [newRel, setNewRel] = useState<{
    version: string;
    platform: ReleasePlatform;
    fileType: string;
    downloadUrl: string;
    fileSize: string;
    minRequirements: string;
    changelog: string;
    verified: boolean;
  }>({
    version: '0.14.0',
    platform: 'android_apk',
    fileType: 'APK',
    downloadUrl: '',
    fileSize: '',
    minRequirements: 'Android 7.0 (API 24)+',
    changelog: '',
    verified: false,
  });

  useEffect(() => {
    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((data: { bootstrapRequired?: boolean; authMode?: string }) => {
        setAuthStatus({
          loading: false,
          bootstrapRequired: Boolean(data.bootstrapRequired),
          authMode: data.authMode || 'claimed_passcode',
        });
      })
      .catch(() => {
        setAuthStatus({ loading: false, bootstrapRequired: false, authMode: 'error' });
      });
  }, []);

  const fetchAdminData = async (bearer: string) => {
    const headers = { Authorization: `Bearer ${bearer}` };
    const [relRes, cfgRes, anaRes, adsRes, keralaRes] = await Promise.all([
      fetch('/api/admin/releases', { headers }),
      fetch('/api/site-config'),
      fetch('/api/admin/analytics', { headers }),
      fetch('/api/admin/ads', { headers }),
      fetch('/api/admin/kerala-map/overview', { headers }),
    ]);
    if (
      relRes.status === 401 ||
      anaRes.status === 401 ||
      adsRes.status === 401 ||
      keralaRes.status === 401
    ) {
      setToken(null);
      setAuthError('Session expired. Please sign in again.');
      return;
    }
    const relJson = (await relRes.json()) as { releases?: GameReleaseRecord[] };
    const cfgJson = (await cfgRes.json()) as SiteConfig;
    const anaJson = (await anaRes.json()) as { analytics?: AnalyticsSummary };
    const adsJson = (await adsRes.json()) as { ads?: BillboardAdRecord[] };
    const keralaJson = (await keralaRes.json()) as KeralaAdminOverviewResponse;
    setReleases(relJson.releases ?? []);
    setSiteConfig(cfgJson);
    if (cfgJson.economy) {
      setEconomyForm(sanitizeEconomyConfig(cfgJson.economy));
    }
    setAnalytics(anaJson.analytics ?? null);
    setBillboardAds(adsJson.ads ?? []);
    setKeralaOverview(keralaJson);
  };

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcodeInput.length < 10) {
      setAuthError('Owner passcode must be at least 10 characters.');
      return;
    }
    if (passcodeInput !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Initialization failed.');
      } else {
        setToken(data.token);
        setPasscodeInput('');
        setConfirmPasscode('');
        setAuthStatus({ loading: false, bootstrapRequired: false, authMode: 'claimed_passcode' });
        await fetchAdminData(data.token);
      }
    } catch {
      setAuthError('Network error during admin initialization.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Invalid owner passcode.');
      } else {
        setToken(data.token);
        setPasscodeInput('');
        await fetchAdminData(data.token);
      }
    } catch {
      setAuthError('Network error during sign-in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
    setToken(null);
  };

  const handleCreateRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setStatusMessage(null);
    const res = await fetch('/api/admin/releases', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(newRel),
    });
    const data = (await res.json()) as { release?: GameReleaseRecord; error?: string };
    if (!res.ok) {
      setStatusMessage(data.error || 'Could not create release.');
      return;
    }
    setStatusMessage('Release record created.');
    setNewRel({ ...newRel, downloadUrl: '', changelog: '', verified: false });
    await fetchAdminData(token);
  };

  const handleToggleVerified = async (rel: GameReleaseRecord) => {
    if (!token) return;
    const res = await fetch(`/api/admin/releases/${rel.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ verified: !rel.verified }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setStatusMessage(data.error || 'Update failed.');
      return;
    }
    setStatusMessage(
      !rel.verified && !rel.downloadUrl
        ? 'Cannot mark verified without a valid public https:// download URL.'
        : 'Release verification status updated.'
    );
    await fetchAdminData(token);
  };

  const handleDeleteRelease = async (id: string) => {
    if (!token) return;
    await fetch(`/api/admin/releases/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    setStatusMessage('Release deleted.');
    await fetchAdminData(token);
  };

  const handleSaveSiteConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !siteConfig) return;
    const res = await fetch('/api/admin/site-config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(siteConfig),
    });
    if (res.ok) {
      setStatusMessage('Official website configuration saved.');
      await fetchAdminData(token);
    } else {
      setStatusMessage('Failed to save website configuration.');
    }
  };

  const handleSaveEconomy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setSavingEconomy(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/economy', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(economyForm),
      });
      const data = (await res.json()) as { economy?: EconomyConfig; error?: string };
      if (!res.ok || !data.economy) {
        setStatusMessage(data.error || 'Failed to save economy settings.');
      } else {
        const clean = sanitizeEconomyConfig(data.economy);
        setEconomyForm(clean);
        useGameStore.getState().setEconomyConfig(clean);
        setStatusMessage('Economy settings saved and synced live across the game.');
      }
    } catch {
      setStatusMessage('Network error saving economy settings.');
    } finally {
      setSavingEconomy(false);
    }
  };

  const handleResetEconomy = async () => {
    if (!token) return;
    setSavingEconomy(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/economy/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as { economy?: EconomyConfig; error?: string };
      if (!res.ok || !data.economy) {
        setStatusMessage(data.error || 'Failed to reset economy settings.');
      } else {
        const clean = sanitizeEconomyConfig(data.economy);
        setEconomyForm(clean);
        useGameStore.getState().setEconomyConfig(clean);
        setStatusMessage('Economy settings reset to calibrated Phase 15 balanced defaults.');
      }
    } catch {
      setStatusMessage('Network error resetting economy settings.');
    } finally {
      setSavingEconomy(false);
    }
  };

  const resetAdForm = () => {
    setEditingAdId(null);
    setAdForm({
      title: '',
      advertiserName: '',
      locationId: 'bb-toll-west',
      imageFilename: '',
      imageUrl: '',
      imageWidth: 0,
      imageHeight: 0,
      imageMime: 'image/png',
      fileSizeBytes: 0,
      startDate: todayIso,
      endDate: nextMonthIso,
      active: true,
    });
  };

  const handleAdImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setStatusMessage(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setStatusMessage('Unsupported file type. Upload a JPG, PNG, or WebP billboard image.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setStatusMessage('Image exceeds maximum 3 MB file size limit.');
      return;
    }
    setUploadingAdImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });

      const res = await fetch('/api/admin/ads/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dataUrl }),
      });
      const json = (await res.json()) as {
        filename?: string;
        imageUrl?: string;
        width?: number;
        height?: number;
        mime?: 'image/jpeg' | 'image/png' | 'image/webp';
        fileSizeBytes?: number;
        error?: string;
      };
      if (!res.ok || !json.filename || !json.imageUrl) {
        setStatusMessage(json.error || 'Image upload validation failed.');
      } else {
        setAdForm((prev) => ({
          ...prev,
          imageFilename: json.filename!,
          imageUrl: json.imageUrl!,
          imageWidth: json.width ?? 0,
          imageHeight: json.height ?? 0,
          imageMime: json.mime ?? 'image/png',
          fileSizeBytes: json.fileSizeBytes ?? file.size,
        }));
        setStatusMessage(
          `Uploaded & verified ${json.width}×${json.height} ${json.mime} (${Math.round((json.fileSizeBytes ?? file.size) / 1024)} KB).`
        );
      }
    } catch {
      setStatusMessage('Network error while uploading billboard image.');
    } finally {
      setUploadingAdImage(false);
    }
  };

  const handleSaveBillboardAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setStatusMessage(null);
    if (!adForm.imageFilename || !adForm.imageUrl) {
      setStatusMessage('Please upload a validated JPG, PNG, or WebP billboard image first.');
      return;
    }
    const url = editingAdId ? `/api/admin/ads/${editingAdId}` : '/api/admin/ads';
    const method = editingAdId ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(adForm),
    });
    const data = (await res.json()) as { ad?: BillboardAdRecord; error?: string };
    if (!res.ok) {
      setStatusMessage(data.error || 'Failed to save billboard campaign.');
      return;
    }
    setStatusMessage(editingAdId ? 'Billboard campaign updated.' : 'Billboard campaign published.');
    resetAdForm();
    await fetchAdminData(token);
    window.dispatchEvent(new Event('mudlands-ads-updated'));
  };

  const handleToggleAdActive = async (ad: BillboardAdRecord) => {
    if (!token) return;
    const res = await fetch(`/api/admin/ads/${ad.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ active: !ad.active }),
    });
    if (res.ok) {
      setStatusMessage(`Campaign "${ad.title}" ${!ad.active ? 'activated' : 'paused'}.`);
      await fetchAdminData(token);
      window.dispatchEvent(new Event('mudlands-ads-updated'));
    }
  };

  const handleEditAd = (ad: BillboardAdRecord) => {
    setEditingAdId(ad.id);
    setAdForm({
      title: ad.title,
      advertiserName: ad.advertiserName,
      locationId: ad.locationId,
      imageFilename: ad.imageFilename,
      imageUrl: ad.imageUrl,
      imageWidth: ad.imageWidth,
      imageHeight: ad.imageHeight,
      imageMime: ad.imageMime,
      fileSizeBytes: ad.fileSizeBytes,
      startDate: ad.startDate,
      endDate: ad.endDate,
      active: ad.active,
    });
    setStatusMessage(`Editing campaign "${ad.title}".`);
  };

  const handleDeleteAd = async (id: string) => {
    if (!token) return;
    const res = await fetch(`/api/admin/ads/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      if (editingAdId === id) resetAdForm();
      setStatusMessage('Billboard campaign and image removed.');
      await fetchAdminData(token);
      window.dispatchEvent(new Event('mudlands-ads-updated'));
    }
  };

  const handleSaveKeralaMapConfig = async (
    patch: Partial<KeralaAdminOverviewResponse['config']>
  ) => {
    if (!token) return;
    setStatusMessage(null);
    const res = await fetch('/api/admin/kerala-map/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { config: KeralaAdminOverviewResponse['config'] };
      setKeralaOverview((prev) => (prev ? { ...prev, config: data.config } : prev));
      setStatusMessage('Kerala map configuration updated.');
    }
  };

  const handleRebuildKeralaChunks = async () => {
    if (!token) return;
    setRebuildingChunks(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/kerala-map/rebuild-chunks', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        stats?: KeralaAdminOverviewResponse['config']['lastChunkCheckStats'];
        config?: KeralaAdminOverviewResponse['config'];
        error?: string;
      };
      if (res.ok && data.config && data.stats) {
        setKeralaOverview((prev) => (prev ? { ...prev, config: data.config! } : prev));
        setStatusMessage(
          `Verified ${data.stats.districtsVerified}/14 districts & rebuilt ${data.stats.spatialCells} spatial chunk cells (${data.stats.roadEdges.toLocaleString('en-IN')} OSM edges) in ${data.stats.buildMs} ms.`
        );
      } else {
        setStatusMessage(data.error || 'Chunk index verification failed.');
      }
    } finally {
      setRebuildingChunks(false);
    }
  };

  if (authStatus.loading) {
    return (
      <div className="fixed inset-0 bg-[#0b0d10] text-zinc-300 flex items-center justify-center font-mono text-xs">
        Checking owner admin authentication status...
      </div>
    );
  }

  // Unauthenticated gate (Bootstrap first-run claim OR Passcode Login)
  if (!token) {
    return (
      <div className="fixed inset-0 overflow-y-auto touch-pan-y select-text bg-[#0b0d10] text-zinc-100 flex items-center justify-center p-5">
        <div className="w-full max-w-md bg-[#12151b] border border-white/15 rounded-md p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-xs font-mono text-zinc-400 hover:text-white flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-orange-400" />
              <span>Website</span>
            </button>
            <span className="font-mono text-[11px] uppercase text-orange-400 flex items-center gap-1">
              <Lock className="w-3 h-3" />
              <span>Owner Only</span>
            </span>
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold tracking-wider text-white">
              MUDLANDS ADMIN
            </h1>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              {authStatus.bootstrapRequired
                ? 'First-run setup: Set your owner passcode (minimum 10 characters). It is stored as a salted scrypt hash on the server.'
                : 'Sign in with your server-verified owner passcode to manage releases, creator profile, monetization, and analytics.'}
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded bg-red-500/15 border border-red-500/45 text-xs text-red-200">
              {authError}
            </div>
          )}

          {authStatus.bootstrapRequired ? (
            <form onSubmit={(e) => void handleBootstrap(e)} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-zinc-300">New Owner Passcode</span>
                <input
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  minLength={10}
                  required
                  placeholder="At least 10 characters"
                  className="w-full px-3.5 py-2.5 rounded bg-[#0c0f14] border border-white/15 text-sm text-white focus:border-orange-500 outline-none"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-zinc-300">Confirm Passcode</span>
                <input
                  type="password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  minLength={10}
                  required
                  placeholder="Re-enter passcode"
                  className="w-full px-3.5 py-2.5 rounded bg-[#0c0f14] border border-white/15 text-sm text-white focus:border-orange-500 outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase"
              >
                {authBusy ? 'Initializing...' : 'Initialize Owner Admin'}
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-mono text-zinc-300">Owner Passcode</span>
                <input
                  type="password"
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  required
                  placeholder="Enter server passcode"
                  className="w-full px-3.5 py-2.5 rounded bg-[#0c0f14] border border-white/15 text-sm text-white focus:border-orange-500 outline-none"
                />
              </label>
              <button
                type="submit"
                disabled={authBusy}
                className="w-full py-2.5 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase"
              >
                {authBusy ? 'Verifying...' : 'Sign In'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 overflow-y-auto touch-pan-y select-text bg-[#0b0d10] text-zinc-100 font-sans">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0d1015]/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="text-xs font-mono text-zinc-400 hover:text-white flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-orange-400" />
              <span>Website</span>
            </button>
            <h1 className="font-display text-base font-bold tracking-[0.14em] text-white">
              MUDLANDS OWNER DASHBOARD
            </h1>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="px-3 py-1.5 rounded bg-white/8 hover:bg-white/15 text-xs font-mono text-zinc-200 flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5 text-orange-400" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        {/* Tabs */}
        <div className="flex items-center gap-2 border-b border-white/10 pb-3 overflow-x-auto">
          {(
            [
              { id: 'releases', label: 'Releases & Downloads', icon: Package },
              { id: 'ads', label: `Road Advertising (${billboardAds.length})`, icon: Megaphone },
              { id: 'economy', label: 'Economy Balancing', icon: IndianRupee },
              { id: 'kerala_map', label: 'Kerala Map (14 Districts)', icon: MapIcon },
              { id: 'multiplayer', label: 'Multiplayer & Convoys', icon: Users },
              { id: 'website', label: 'Website & Creator', icon: Globe },
              { id: 'monetization', label: 'Monetization & Billing', icon: CreditCard },
              { id: 'analytics', label: 'Anonymous Analytics', icon: BarChart3 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-4 py-2 rounded text-xs font-display font-bold tracking-wider flex items-center gap-2 whitespace-nowrap ${
                  tab === t.id
                    ? 'bg-orange-500 text-zinc-950'
                    : 'bg-[#12151b] text-zinc-300 border border-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {statusMessage && (
          <div className="p-3.5 rounded bg-orange-500/12 border border-orange-500/35 text-xs text-orange-200">
            {statusMessage}
          </div>
        )}

        {/* TAB 1: RELEASES */}
        {tab === 'releases' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={(e) => void handleCreateRelease(e)}
              className="lg:col-span-5 bg-[#12151b] border border-white/10 rounded p-5 space-y-3.5 h-fit"
            >
              <h2 className="font-display text-sm font-bold tracking-wider uppercase text-white flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-orange-400" />
                <span>Add Release Package</span>
              </h2>
              <p className="text-xs text-zinc-400">
                Public download buttons only activate when a valid public <code>https://</code> URL is provided and <strong>Verified</strong> is checked.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">Version</span>
                  <input
                    value={newRel.version}
                    onChange={(e) => setNewRel({ ...newRel, version: e.target.value })}
                    required
                    className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">Platform</span>
                  <select
                    value={newRel.platform}
                    onChange={(e) =>
                      setNewRel({ ...newRel, platform: e.target.value as ReleasePlatform })
                    }
                    className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                  >
                    <option value="android_apk">Android APK</option>
                    <option value="android_aab">Android Play Store AAB</option>
                    <option value="windows_exe">Windows NSIS (.exe)</option>
                    <option value="windows_msi">Windows MSI (.msi)</option>
                    <option value="windows_portable">Windows Portable (.zip)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">File Type</span>
                  <input
                    value={newRel.fileType}
                    onChange={(e) => setNewRel({ ...newRel, fileType: e.target.value })}
                    className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">File Size</span>
                  <input
                    value={newRel.fileSize}
                    onChange={(e) => setNewRel({ ...newRel, fileSize: e.target.value })}
                    placeholder="e.g. 64 MB"
                    className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-mono text-zinc-400">Signed HTTPS Download URL</span>
                <input
                  value={newRel.downloadUrl}
                  onChange={(e) => setNewRel({ ...newRel, downloadUrl: e.target.value })}
                  placeholder="https://releases.yourdomain.com/mudlands-0.13.0.apk"
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-mono text-zinc-400">Minimum Requirements</span>
                <input
                  value={newRel.minRequirements}
                  onChange={(e) => setNewRel({ ...newRel, minRequirements: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-mono text-zinc-400">Changelog Notes</span>
                <textarea
                  rows={3}
                  value={newRel.changelog}
                  onChange={(e) => setNewRel({ ...newRel, changelog: e.target.value })}
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                />
              </label>

              <label className="flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  checked={newRel.verified}
                  onChange={(e) => setNewRel({ ...newRel, verified: e.target.checked })}
                  className="accent-orange-500"
                />
                <span>Mark package as verified & activate public download</span>
              </label>

              <button
                type="submit"
                className="w-full py-2.5 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase"
              >
                Save Release Record
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {releases.map((rel) => (
                <div
                  key={rel.id}
                  className="p-4 rounded bg-[#12151b] border border-white/10 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-display text-base font-bold text-white">
                        v{rel.version} · {rel.platform.toUpperCase()} ({rel.fileType})
                      </p>
                      <p className="text-xs font-mono text-zinc-400">
                        {rel.releaseDate} · {rel.fileSize}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleVerified(rel)}
                        className={`px-2.5 py-1 rounded text-[11px] font-mono border flex items-center gap-1 ${
                          rel.downloadable
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                            : 'bg-zinc-800 border-white/15 text-zinc-300'
                        }`}
                      >
                        {rel.downloadable ? (
                          <>
                            <CheckCircle2 className="w-3 h-3" /> Verified Public
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="w-3 h-3 text-amber-400" /> Unverified
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteRelease(rel.id)}
                        aria-label="Delete Release"
                        className="p-1.5 rounded bg-red-500/15 hover:bg-red-500/25 text-red-300"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-zinc-300">{rel.changelog}</p>
                  <p className="text-[11px] font-mono text-zinc-500 break-all">
                    URL: {rel.downloadUrl || '(No verified URL uploaded)'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: ADMIN-CONTROLLED ROAD ADVERTISING */}
        {tab === 'ads' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Upload & Campaign Form */}
              <form
                onSubmit={(e) => void handleSaveBillboardAd(e)}
                className="lg:col-span-5 bg-[#12151b] border border-white/10 rounded p-5 space-y-3.5 h-fit"
              >
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-sm font-bold tracking-wider uppercase text-white flex items-center gap-1.5">
                    <Megaphone className="w-4 h-4 text-orange-400" />
                    <span>
                      {editingAdId ? 'Edit Billboard Campaign' : 'New Roadside Billboard Ad'}
                    </span>
                  </h2>
                  {editingAdId && (
                    <button
                      type="button"
                      onClick={resetAdForm}
                      className="text-[11px] font-mono text-zinc-400 hover:text-white underline"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <p className="text-xs text-zinc-400">
                  Upload real JPG, PNG, or WebP artwork (max 3 MB, 100×60 to 4096×4096 px). Images are stored on the server disk and streamed live to 3D billboards in MUD-01.
                </p>

                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">
                    Billboard Artwork File (JPG / PNG / WebP)
                  </span>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 cursor-pointer px-3 py-2.5 rounded bg-[#0c0f14] border border-dashed border-orange-500/50 hover:border-orange-400 text-xs text-zinc-200 flex items-center justify-center gap-2">
                      <Upload className="w-4 h-4 text-orange-400" />
                      <span>
                        {uploadingAdImage
                          ? 'Validating & Uploading...'
                          : adForm.imageFilename
                            ? `Replace Image (${adForm.imageWidth}×${adForm.imageHeight})`
                            : 'Choose Billboard Image'}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => void handleAdImageFileSelect(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">Ad Title</span>
                  <input
                    value={adForm.title}
                    onChange={(e) => setAdForm({ ...adForm, title: e.target.value })}
                    required
                    placeholder="e.g. Malabar Spices Highway Campaign"
                    className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">
                    Advertiser / Business Name
                  </span>
                  <input
                    value={adForm.advertiserName}
                    onChange={(e) => setAdForm({ ...adForm, advertiserName: e.target.value })}
                    required
                    placeholder="e.g. Wayanad Estate Co."
                    className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-mono text-zinc-400">
                    3D Billboard Location
                  </span>
                  <select
                    value={adForm.locationId}
                    onChange={(e) =>
                      setAdForm({
                        ...adForm,
                        locationId: e.target.value as BillboardLocationId,
                      })
                    }
                    className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                  >
                    {BILLBOARD_SLOTS.map((slot) => (
                      <option key={slot.id} value={slot.id}>
                        {slot.name} ({slot.roadLabel})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">Start Date</span>
                    <input
                      type="date"
                      value={adForm.startDate}
                      onChange={(e) => setAdForm({ ...adForm, startDate: e.target.value })}
                      required
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">End Date</span>
                    <input
                      type="date"
                      value={adForm.endDate}
                      onChange={(e) => setAdForm({ ...adForm, endDate: e.target.value })}
                      required
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs text-white"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={adForm.active}
                    onChange={(e) => setAdForm({ ...adForm, active: e.target.checked })}
                    className="accent-orange-500"
                  />
                  <span>Active (display live on 3D billboard during scheduled dates)</span>
                </label>

                <button
                  type="submit"
                  disabled={uploadingAdImage}
                  className="w-full py-2.5 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider uppercase"
                >
                  {editingAdId ? 'Update Billboard Campaign' : 'Publish Billboard Ad'}
                </button>
              </form>

              {/* Live 16:9 Roadside Billboard Preview + Campaign Cards */}
              <div className="lg:col-span-7 space-y-4">
                <div className="rounded bg-[#12151b] border border-white/10 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono uppercase text-orange-400 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>Roadside Billboard Preview (2:1 Gantry)</span>
                    </span>
                    <span className="font-mono text-[11px] text-zinc-400">
                      {BILLBOARD_SLOTS.find((s) => s.id === adForm.locationId)?.name}
                    </span>
                  </div>
                  <div className="relative aspect-[2/1] w-full rounded bg-[#0a0d12] border-4 border-zinc-700 overflow-hidden flex items-center justify-center">
                    {adForm.imageUrl ? (
                      <img
                        src={adForm.imageUrl}
                        alt={adForm.title || 'Billboard preview'}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="text-center space-y-1 px-4">
                        <p className="font-display text-lg font-bold tracking-widest text-zinc-400">
                          AD SPACE AVAILABLE
                        </p>
                        <p className="text-[11px] font-mono text-zinc-500">
                          Upload a JPG, PNG, or WebP image to preview on this Kerala highway board.
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Managed Campaigns List */}
                <div className="space-y-3">
                  {billboardAds.length === 0 ? (
                    <div className="p-6 rounded bg-[#12151b] border border-white/10 text-center text-xs text-zinc-400">
                      No road billboard campaigns configured yet. All 6 roadside boards currently display neutral &ldquo;AD SPACE AVAILABLE&rdquo; signage.
                    </div>
                  ) : (
                    billboardAds.map((ad) => {
                      const slot = BILLBOARD_SLOTS.find((s) => s.id === ad.locationId);
                      const liveNow =
                        ad.active && ad.startDate <= todayIso && ad.endDate >= todayIso;
                      const expired = ad.endDate < todayIso;
                      return (
                        <div
                          key={ad.id}
                          className="p-3.5 rounded bg-[#12151b] border border-white/10 flex flex-col sm:flex-row items-start gap-3.5"
                        >
                          <img
                            src={ad.imageUrl}
                            alt={ad.title}
                            className="w-full sm:w-36 h-20 object-cover rounded border border-white/15 bg-black shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="font-display text-sm font-bold text-white">
                                  {ad.title}
                                </p>
                                <p className="text-xs text-zinc-400">
                                  {ad.advertiserName} · {slot?.name ?? ad.locationId}
                                </p>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase shrink-0 ${
                                  liveNow
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : expired
                                      ? 'bg-red-500/15 text-red-300 border border-red-500/35'
                                      : 'bg-zinc-800 text-zinc-300 border border-white/15'
                                }`}
                              >
                                {liveNow ? 'LIVE IN-GAME' : expired ? 'EXPIRED' : ad.active ? 'SCHEDULED' : 'PAUSED'}
                              </span>
                            </div>
                            <p className="text-[11px] font-mono text-zinc-400">
                              {ad.startDate} → {ad.endDate} · {ad.imageWidth}×{ad.imageHeight} ·{' '}
                              <span className="text-amber-300 font-semibold">
                                {ad.impressions} real views
                              </span>
                            </p>
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleToggleAdActive(ad)}
                                className="px-2.5 py-1 rounded bg-white/8 hover:bg-white/15 text-[11px] font-mono text-zinc-200"
                              >
                                {ad.active ? 'Disable' : 'Enable'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleEditAd(ad)}
                                className="px-2.5 py-1 rounded bg-sky-500/15 hover:bg-sky-500/25 text-[11px] font-mono text-sky-300 flex items-center gap-1"
                              >
                                <Edit3 className="w-3 h-3" /> Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAd(ad.id)}
                                className="px-2.5 py-1 rounded bg-red-500/15 hover:bg-red-500/25 text-[11px] font-mono text-red-300 flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" /> Delete
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Real Measured Advertising Analytics Table */}
            <div className="rounded bg-[#12151b] border border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                  Road Advertising Analytics (Strictly Real Measured Impressions)
                </h3>
                <span className="text-[11px] font-mono text-zinc-400">
                  Total Measured Views:{' '}
                  <strong className="text-emerald-400">
                    {billboardAds.reduce((sum, a) => sum + a.impressions, 0)}
                  </strong>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead>
                    <tr className="border-b border-white/10 text-zinc-400">
                      <th className="py-2 pr-3">Ad Name</th>
                      <th className="py-2 pr-3">Advertiser</th>
                      <th className="py-2 pr-3">Billboard Location</th>
                      <th className="py-2 pr-3">Display Period</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Impressions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billboardAds.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-4 text-center text-zinc-500">
                          No campaigns yet. Impressions increment only when a player drives past a live 3D billboard.
                        </td>
                      </tr>
                    ) : (
                      billboardAds.map((ad) => {
                        const slot = BILLBOARD_SLOTS.find((s) => s.id === ad.locationId);
                        const liveNow =
                          ad.active && ad.startDate <= todayIso && ad.endDate >= todayIso;
                        const expired = ad.endDate < todayIso;
                        return (
                          <tr key={ad.id} className="border-b border-white/5 text-zinc-200">
                            <td className="py-2 pr-3 font-sans font-semibold text-white">
                              {ad.title}
                            </td>
                            <td className="py-2 pr-3">{ad.advertiserName}</td>
                            <td className="py-2 pr-3">{slot?.name ?? ad.locationId}</td>
                            <td className="py-2 pr-3">
                              {ad.startDate} → {ad.endDate}
                            </td>
                            <td className="py-2 pr-3">
                              {liveNow ? 'LIVE' : expired ? 'EXPIRED' : ad.active ? 'SCHEDULED' : 'PAUSED'}
                            </td>
                            <td className="py-2 text-right font-bold text-amber-300">
                              {ad.impressions}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ECONOMY BALANCING (ADMIN ONLY) */}
        {tab === 'economy' && (() => {
          const makeWear = (pct: number) => {
            const c = createPristineComponents(30);
            const h = Math.max(0, 100 - pct);
            c.engine = h;
            c.radiator = h;
            c.transmission = h;
            c.brakes = h;
            c.body = h;
            c.fuelTank = Math.max(20, h);
            c.suspension = [h, h, h, h];
            c.tyres.forEach((t) => {
              t.health = h;
              t.wear = pct * 0.7;
            });
            return c;
          };
          const jeep = VEHICLE_CATALOG[0];
          const cargo = VEHICLE_CATALOG[VEHICLE_CATALOG.length - 1];
          const previewTiers = [
            { label: 'Basic Repair (20% wear)', wear: 20 },
            { label: 'Moderate Repair (42% wear)', wear: 42 },
            { label: 'Heavy Repair (68% wear)', wear: 68 },
            { label: 'Full Restoration (98% wear)', wear: 98 },
          ];
          const m1 = PHASE14_MISSIONS[0];
          const m10 = PHASE14_MISSIONS[PHASE14_MISSIONS.length - 1];
          const m1Proj = calculateMissionProfitProjection(m1, jeep, economyForm);
          const m10Proj = calculateMissionProfitProjection(m10, cargo, economyForm);

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={(e) => void handleSaveEconomy(e)}
                className="lg:col-span-7 bg-[#12151b] border border-white/10 rounded p-5 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-white uppercase tracking-wider">
                      In-Game Economy Balancing (Owner Only)
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Changes are validated server-side and immediately sync to all player sessions.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingEconomy}
                      onClick={() => void handleResetEconomy()}
                      className="px-3 py-2 rounded bg-white/8 hover:bg-white/15 text-xs font-mono text-zinc-200 flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                      <span>Reset Defaults</span>
                    </button>
                    <button
                      type="submit"
                      disabled={savingEconomy}
                      className="px-4 py-2 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingEconomy ? 'Saving...' : 'Save Economy'}</span>
                    </button>
                  </div>
                </div>

                {/* Core Rates */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Diesel Base Price (₹ / Litre · range ₹2–₹35)
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min={2}
                      max={35}
                      value={economyForm.fuelPricePerLiterInr}
                      onChange={(e) =>
                        setEconomyForm({
                          ...economyForm,
                          fuelPricePerLiterInr: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Quick Service Base Fee (₹ · range ₹50–₹1000)
                    </span>
                    <input
                      type="number"
                      step="10"
                      min={50}
                      max={1000}
                      value={economyForm.quickServiceBaseInr}
                      onChange={(e) =>
                        setEconomyForm({
                          ...economyForm,
                          quickServiceBaseInr: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Repair Cost Multiplier (0.30x – 3.00x)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min={0.3}
                      max={3.0}
                      value={economyForm.repairCostMultiplier}
                      onChange={(e) =>
                        setEconomyForm({
                          ...economyForm,
                          repairCostMultiplier: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Maintenance Wear Multiplier (0.30x – 2.50x)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min={0.3}
                      max={2.5}
                      value={economyForm.maintenanceCostMultiplier}
                      onChange={(e) =>
                        setEconomyForm({
                          ...economyForm,
                          maintenanceCostMultiplier: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Recovery Fee Base (₹ · range ₹100–₹1500)
                    </span>
                    <input
                      type="number"
                      step="25"
                      min={100}
                      max={1500}
                      value={economyForm.recoveryBaseFeeInr}
                      onChange={(e) =>
                        setEconomyForm({
                          ...economyForm,
                          recoveryBaseFeeInr: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Red-Light Traffic Fine (₹ · range ₹50–₹2000)
                    </span>
                    <input
                      type="number"
                      step="25"
                      min={50}
                      max={2000}
                      value={economyForm.trafficFineInr}
                      onChange={(e) =>
                        setEconomyForm({
                          ...economyForm,
                          trafficFineInr: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                  <label className="block space-y-1 sm:col-span-2">
                    <span className="text-[11px] font-mono text-zinc-400">
                      Mission Reward Multiplier (0.50x – 3.00x)
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      min={0.5}
                      max={3.0}
                      value={economyForm.missionRewardMultiplier}
                      onChange={(e) =>
                        setEconomyForm({
                          ...economyForm,
                          missionRewardMultiplier: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                    />
                  </label>
                </div>

                {/* NH-66 Toll Tariffs by Vehicle Class */}
                <div className="pt-3 border-t border-white/10 space-y-2.5">
                  <p className="font-display text-xs font-bold uppercase tracking-wider text-orange-400">
                    NH-66 Toll Plaza Tariffs (₹ per Crossing)
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                    {(
                      [
                        { key: 'jeep_4x4', label: 'Jeep 4x4' },
                        { key: 'pickup_truck', label: 'Pickup' },
                        { key: 'tractor', label: 'Tractor' },
                        { key: 'medium_truck', label: 'Med Truck' },
                        { key: 'heavy_truck', label: 'Heavy Truck' },
                      ] as const
                    ).map((item) => (
                      <label key={item.key} className="block space-y-1">
                        <span className="text-[10px] font-mono text-zinc-400">{item.label}</span>
                        <input
                          type="number"
                          step="5"
                          min={15}
                          max={1000}
                          value={economyForm.tollTariffs[item.key]}
                          onChange={(e) =>
                            setEconomyForm({
                              ...economyForm,
                              tollTariffs: {
                                ...economyForm.tollTariffs,
                                [item.key]: Number(e.target.value),
                              },
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded bg-[#0c0f14] border border-white/12 text-xs font-mono text-white"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </form>

              {/* Live Balanced Preview Panel */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-[#12151b] border border-white/10 rounded p-4 space-y-3">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                    Live Service &amp; Fuel Cost Preview
                  </h3>
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-white/10 text-zinc-400 text-left">
                        <th className="py-1.5">Tier</th>
                        <th className="py-1.5 text-right">Jeep 4x4</th>
                        <th className="py-1.5 text-right">Heavy Cargo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {previewTiers.map((t) => {
                        const jQ = buildBalancedRepairQuote(makeWear(t.wear), 'jeep_4x4', economyForm);
                        const cQ = buildBalancedRepairQuote(makeWear(t.wear), 'cargo_truck', economyForm);
                        return (
                          <tr key={t.label}>
                            <td className="py-1.5 text-zinc-300">{t.label}</td>
                            <td className="py-1.5 text-right text-emerald-300">₹{jQ.totalCostInr}</td>
                            <td className="py-1.5 text-right text-amber-300">₹{cQ.totalCostInr}</td>
                          </tr>
                        );
                      })}
                      <tr>
                        <td className="py-1.5 text-zinc-300">Full Tank Fuel</td>
                        <td className="py-1.5 text-right text-emerald-300">
                          ₹{calculateFuelPurchaseCost(jeep.fuelCapacityLiters, jeep.fuelCapacityLiters, economyForm)}
                        </td>
                        <td className="py-1.5 text-right text-amber-300">
                          ₹{calculateFuelPurchaseCost(cargo.fuelCapacityLiters, cargo.fuelCapacityLiters, economyForm)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-1.5 text-zinc-300">Vehicle Recovery</td>
                        <td className="py-1.5 text-right text-emerald-300">
                          ₹{getRecoveryFeeForCategory('jeep_4x4', economyForm)}
                        </td>
                        <td className="py-1.5 text-right text-amber-300">
                          ₹{getRecoveryFeeForCategory('cargo_truck', economyForm)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="bg-[#12151b] border border-white/10 rounded p-4 space-y-2.5 text-xs font-mono">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                    Mission Profitability Check
                  </h3>
                  <div className="p-2.5 rounded bg-black/35 border border-white/8 space-y-1">
                    <p className="font-sans font-semibold text-white">
                      #01 {m1.title} (Jeep)
                    </p>
                    <p className="text-zinc-400">
                      Gross ₹{m1Proj.grossBaseRewardInr} − Toll ₹{m1Proj.tollExpensesInr} − Fuel ₹{m1Proj.estimatedFuelCostInr} − Wear ₹{m1Proj.estimatedWearRepairInr}
                    </p>
                    <p className="text-emerald-400 font-bold">
                      Net Profit: +₹{m1Proj.expectedNetProfitInr.toLocaleString('en-IN')} ({m1Proj.profitMarginPct}%)
                    </p>
                  </div>
                  <div className="p-2.5 rounded bg-black/35 border border-white/8 space-y-1">
                    <p className="font-sans font-semibold text-white">
                      #10 {m10.title} (Heavy Cargo)
                    </p>
                    <p className="text-zinc-400">
                      Gross ₹{m10Proj.grossBaseRewardInr} − Toll ₹{m10Proj.tollExpensesInr} − Fuel ₹{m10Proj.estimatedFuelCostInr} − Wear ₹{m10Proj.estimatedWearRepairInr}
                    </p>
                    <p className="text-emerald-400 font-bold">
                      Net Profit: +₹{m10Proj.expectedNetProfitInr.toLocaleString('en-IN')} ({m10Proj.profitMarginPct}%)
                    </p>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* TAB 4: WEBSITE & CREATOR PROFILE */}
        {tab === 'website' && siteConfig && (
          <form
            onSubmit={(e) => void handleSaveSiteConfig(e)}
            className="bg-[#12151b] border border-white/10 rounded p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-white uppercase tracking-wider">
                Creator Profile (Rifad) & Public Site Content
              </h2>
              <button
                type="submit"
                className="px-4 py-2 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold tracking-wider flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-mono text-zinc-400">Creator Name</span>
                <input
                  value={siteConfig.creator.name}
                  onChange={(e) =>
                    setSiteConfig({
                      ...siteConfig,
                      creator: { ...siteConfig.creator, name: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-mono text-zinc-400">Current Public Version</span>
                <input
                  value={siteConfig.currentVersion}
                  onChange={(e) =>
                    setSiteConfig({ ...siteConfig, currentVersion: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-mono text-zinc-400">Creator Introduction</span>
              <textarea
                rows={3}
                value={siteConfig.creator.intro}
                onChange={(e) =>
                  setSiteConfig({
                    ...siteConfig,
                    creator: { ...siteConfig.creator, intro: e.target.value },
                  })
                }
                className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
              />
            </label>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-mono text-zinc-400">Vision for MUDLANDS</span>
                <textarea
                  rows={3}
                  value={siteConfig.creator.vision}
                  onChange={(e) =>
                    setSiteConfig({
                      ...siteConfig,
                      creator: { ...siteConfig.creator, vision: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-mono text-zinc-400">Development Journey</span>
                <textarea
                  rows={3}
                  value={siteConfig.creator.journey}
                  onChange={(e) =>
                    setSiteConfig({
                      ...siteConfig,
                      creator: { ...siteConfig.creator, journey: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-mono text-zinc-400">Optional Contact Email</span>
                <input
                  value={siteConfig.creator.contactEmail}
                  onChange={(e) =>
                    setSiteConfig({
                      ...siteConfig,
                      creator: { ...siteConfig.creator, contactEmail: e.target.value },
                    })
                  }
                  placeholder="Leave blank to hide"
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-mono text-zinc-400">Optional Creator Photo HTTPS URL</span>
                <input
                  value={siteConfig.creator.photoUrl}
                  onChange={(e) =>
                    setSiteConfig({
                      ...siteConfig,
                      creator: { ...siteConfig.creator, photoUrl: e.target.value },
                    })
                  }
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-mono text-zinc-400">Optional Trailer HTTPS URL</span>
                <input
                  value={siteConfig.trailerEmbedUrl}
                  onChange={(e) =>
                    setSiteConfig({ ...siteConfig, trailerEmbedUrl: e.target.value })
                  }
                  placeholder="Leave blank for Coming Soon"
                  className="w-full px-3 py-2 rounded bg-[#0c0f14] border border-white/12 text-sm text-white"
                />
              </label>
            </div>
          </form>
        )}

        {/* TAB 3: MONETIZATION STATUS */}
        {tab === 'monetization' && siteConfig && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-5 rounded bg-[#12151b] border border-white/10 space-y-2">
              <p className="font-mono text-xs text-zinc-400 uppercase">Stripe (Web / Windows)</p>
              <p className="font-display text-xl font-bold text-white">
                {siteConfig.monetization.stripeConfigured ? 'Key Detected' : 'Not Configured'}
              </p>
              <p className="text-xs text-zinc-400">
                Set <code>STRIPE_SECRET_KEY</code> and <code>STRIPE_WEBHOOK_SECRET</code> on the server to enable verified checkout.
              </p>
            </div>
            <div className="p-5 rounded bg-[#12151b] border border-white/10 space-y-2">
              <p className="font-mono text-xs text-zinc-400 uppercase">Google Play Billing (Android)</p>
              <p className="font-display text-xl font-bold text-white">
                {siteConfig.monetization.googlePlayConfigured ? 'Key Detected' : 'Not Configured'}
              </p>
              <p className="text-xs text-zinc-400">
                Set <code>GOOGLE_PLAY_SERVICE_ACCOUNT_JSON</code> on the server for receipt validation.
              </p>
            </div>
            <div className="p-5 rounded bg-[#12151b] border border-white/10 space-y-2">
              <p className="font-mono text-xs text-zinc-400 uppercase">Rewarded Ads SDK</p>
              <p className="font-display text-xl font-bold text-white">
                {siteConfig.monetization.adMobUnitIdConfigured ? 'Unit ID Set' : 'Inactive'}
              </p>
              <p className="text-xs text-zinc-400">
                Set <code>ADMOB_ANDROID_APP_ID</code> and attach the official AdMob / Unity Ads SDK in Android Studio.
              </p>
            </div>
          </div>
        )}

        {/* TAB 4: ANONYMOUS ANALYTICS */}
        {tab === 'analytics' && analytics && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">OPT-IN SESSIONS</p>
                <p className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
                  {analytics.totalSessions}
                </p>
              </div>
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">TOTAL MINUTES</p>
                <p className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
                  {analytics.totalSessionMinutes.toFixed(1)}
                </p>
              </div>
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">DOWNLOAD CLICKS</p>
                <p className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
                  {Object.values(analytics.downloadClicks).reduce((a, b) => a + b, 0)}
                </p>
              </div>
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">VERIFIED REVENUE</p>
                <p className="font-display text-3xl font-bold text-emerald-400 mt-1 tabular-nums">
                  ₹{analytics.verifiedRevenueInr}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded bg-[#12151b] border border-white/10 space-y-2">
                <p className="text-xs font-mono text-orange-400 uppercase">Cosmetic Popularity</p>
                {Object.keys(analytics.cosmeticEquips).length === 0 ? (
                  <p className="text-xs text-zinc-500">No opt-in cosmetic events recorded yet.</p>
                ) : (
                  <ul className="space-y-1 text-xs font-mono">
                    {Object.entries(analytics.cosmeticEquips).map(([k, v]) => (
                      <li key={k} className="flex justify-between text-zinc-300">
                        <span>{k}</span>
                        <span className="text-orange-400">{v}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-4 rounded bg-[#12151b] border border-white/10 space-y-2">
                <p className="text-xs font-mono text-orange-400 uppercase">Download Channel Interest</p>
                {Object.keys(analytics.downloadClicks).length === 0 ? (
                  <p className="text-xs text-zinc-500">No opt-in download clicks recorded yet.</p>
                ) : (
                  <ul className="space-y-1 text-xs font-mono">
                    {Object.entries(analytics.downloadClicks).map(([k, v]) => (
                      <li key={k} className="flex justify-between text-zinc-300">
                        <span>{k}</span>
                        <span className="text-orange-400">{v}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: PROJECT KERALA 14-DISTRICT MAP & DATASET MANAGEMENT */}
        {tab === 'kerala_map' && keralaOverview && (
          <div className="space-y-6">
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">DISTRICTS IMPORTED</p>
                <p className="font-display text-3xl font-bold text-emerald-400 mt-1 tabular-nums">
                  {keralaOverview.manifest?.counts.districts ?? 0} / 14
                </p>
              </div>
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">OSM ROAD NETWORK</p>
                <p className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
                  {(keralaOverview.manifest?.counts.totalRoadKm ?? 0).toLocaleString('en-IN')} km
                </p>
                <p className="text-[11px] font-mono text-zinc-500">
                  {(keralaOverview.manifest?.counts.roadEdges ?? 0).toLocaleString('en-IN')} edges
                </p>
              </div>
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">POIS &amp; RIVERS</p>
                <p className="font-display text-3xl font-bold text-white mt-1 tabular-nums">
                  {keralaOverview.manifest?.counts.pois ?? 0} / {keralaOverview.manifest?.counts.rivers ?? 0}
                </p>
                <p className="text-[11px] font-mono text-zinc-500">Real OSM places &amp; rivers</p>
              </div>
              <div className="p-4 rounded bg-[#12151b] border border-white/10">
                <p className="text-xs font-mono text-zinc-400">SPATIAL CHUNK INDEX</p>
                <p className="font-display text-3xl font-bold text-orange-400 mt-1 tabular-nums">
                  {keralaOverview.config.lastChunkCheckStats?.spatialCells ?? 'Ready'}
                </p>
                <p className="text-[11px] font-mono text-zinc-500">
                  {keralaOverview.config.lastChunkCheckStats
                    ? `${keralaOverview.config.lastChunkCheckStats.buildMs} ms check`
                    : 'Run verification below'}
                </p>
              </div>
            </div>

            {/* Dataset Actions & Custom vs Real Layer Control */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-6 p-5 rounded bg-[#12151b] border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                    Chunk Index &amp; Dataset Integrity
                  </h3>
                  <button
                    type="button"
                    disabled={rebuildingChunks}
                    onClick={() => void handleRebuildKeralaChunks()}
                    className="px-3.5 py-2 rounded bg-orange-500 hover:bg-orange-400 text-zinc-950 font-display text-xs font-bold uppercase flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${rebuildingChunks ? 'animate-spin' : ''}`} />
                    <span>{rebuildingChunks ? 'Verifying...' : 'Rebuild Chunk Index'}</span>
                  </button>
                </div>

                <div className="space-y-1.5 text-xs font-mono">
                  {keralaOverview.files.map((f) => (
                    <div
                      key={f.name}
                      className="flex items-center justify-between py-1.5 border-b border-white/8 last:border-b-0"
                    >
                      <span className="text-zinc-200">{f.name}</span>
                      <span className={f.exists ? 'text-emerald-400' : 'text-red-400'}>
                        {f.exists ? `${(f.sizeBytes / 1024).toFixed(1)} KB` : 'MISSING'}
                      </span>
                    </div>
                  ))}
                </div>

                <label className="flex items-center justify-between pt-2 border-t border-white/10 text-xs text-zinc-300 cursor-pointer">
                  <span>Show Custom MUD-01 Village Valley Hub on Kerala Map</span>
                  <input
                    type="checkbox"
                    checked={keralaOverview.config.showCustomMud01Hub}
                    onChange={(e) =>
                      void handleSaveKeralaMapConfig({ showCustomMud01Hub: e.target.checked })
                    }
                    className="accent-orange-500 w-4 h-4"
                  />
                </label>
              </div>

              <div className="lg:col-span-6 p-5 rounded bg-[#12151b] border border-white/10 space-y-3">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                  Licensed Sources &amp; Real vs Fictional Disclosure
                </h3>
                {keralaOverview.manifest?.sources.map((src) => (
                  <div key={src.id} className="p-3 rounded bg-[#0c0f14] border border-white/8 space-y-1">
                    <div className="text-xs font-semibold text-white">{src.name}</div>
                    <div className="text-[11px] font-mono text-emerald-400">
                      {src.licence} · {src.attribution}
                    </div>
                  </div>
                ))}
                {keralaOverview.manifest && (
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    {keralaOverview.manifest.fictionalVsRealDisclosure.customGameFacilities}
                  </p>
                )}
              </div>
            </div>

            {/* 14-District Geographic Coverage Table */}
            {keralaOverview.manifest && (
              <div className="p-5 rounded bg-[#12151b] border border-white/10 space-y-3 overflow-x-auto">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                  All 14 Kerala Districts — Real OSM &amp; Copernicus DEM Coverage
                </h3>
                <table className="w-full text-left text-xs font-mono border-collapse">
                  <thead>
                    <tr className="border-b border-white/12 text-zinc-400">
                      <th className="py-2 pr-3">District</th>
                      <th className="py-2 px-2">OSM Rel</th>
                      <th className="py-2 px-2 text-right">NH km</th>
                      <th className="py-2 px-2 text-right">SH km</th>
                      <th className="py-2 px-2 text-right">Dist km</th>
                      <th className="py-2 px-2 text-right">Track km</th>
                      <th className="py-2 px-2 text-right">POIs</th>
                      <th className="py-2 px-2 text-right">Rivers</th>
                      <th className="py-2 pl-2 text-right">DEM Min–Max (m)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keralaOverview.manifest.districtCoverage.map((d) => (
                      <tr key={d.districtId} className="border-b border-white/6 text-zinc-200">
                        <td className="py-2 pr-3 font-semibold text-white">{d.name}</td>
                        <td className="py-2 px-2 text-zinc-400">{d.osmRelationId}</td>
                        <td className="py-2 px-2 text-right text-amber-300">{d.nhKm.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right">{d.shKm.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right">{d.districtRoadKm.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right text-orange-300">{d.localTrackKm.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right">{d.poiCount}</td>
                        <td className="py-2 px-2 text-right text-sky-300">{d.riverCount}</td>
                        <td className="py-2 pl-2 text-right">
                          {d.elevationMinM}–{d.elevationMaxM}m
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Mission-to-District Corridor Assignment */}
            <div className="p-5 rounded bg-[#12151b] border border-white/10 space-y-3">
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-white">
                Inter-District Cargo Corridor Assignments
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {KERALA_INTERDISTRICT_MISSIONS.map((cor) => {
                  const assignedDistrict =
                    keralaOverview.config.corridorDistrictOverrides[cor.id] ?? cor.originDistrictId;
                  return (
                    <div
                      key={cor.id}
                      className="p-3 rounded bg-[#0c0f14] border border-white/8 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono text-orange-400">{cor.code}</div>
                        <div className="text-xs font-semibold text-white truncate">{cor.title}</div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {cor.originTown} → {cor.destinationTown} (~{cor.estimatedDistanceKm} km)
                        </div>
                      </div>
                      <select
                        value={assignedDistrict}
                        onChange={(e) =>
                          void handleSaveKeralaMapConfig({
                            corridorDistrictOverrides: { [cor.id]: e.target.value },
                          })
                        }
                        className="bg-[#141922] border border-white/15 px-2 py-1.5 text-xs font-mono text-white rounded shrink-0"
                      >
                        {(keralaOverview.manifest?.districtCoverage ?? []).map((d) => (
                          <option key={d.districtId} value={d.districtId}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 8: ONLINE MULTIPLAYER & CONVOY OPERATIONS */}
        {tab === 'multiplayer' && token && (
          <AdminMultiplayerPanel token={token} onStatusMessage={setStatusMessage} />
        )}
      </div>
    </div>
  );
}

import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import type {
  AnalyticsSummary,
  BillboardAdRecord,
  BillboardLocationId,
  GameReleaseRecord,
  PaymentTransactionRecord,
  ReleasePlatform,
  SiteConfig,
} from './src/types/platform';
import {
  cloneEconomyConfig,
  DEFAULT_ECONOMY_CONFIG,
  sanitizeEconomyConfig,
} from './src/economy/economyConfig';
import { MudlandsMultiplayerEngine } from './server/multiplayerEngine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Path-confined local store directory
const DATA_DIR = path.resolve(__dirname, '.mudlands-data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const AD_UPLOADS_DIR = path.resolve(DATA_DIR, 'ad-uploads');
const SESSION_KEY_PATH = path.resolve(DATA_DIR, 'session-secret.key');
const KERALA_GEO_DIR = path.resolve(__dirname, 'src', 'world', 'kerala', 'data');
if (
  !STORE_PATH.startsWith(DATA_DIR + path.sep) ||
  !AD_UPLOADS_DIR.startsWith(DATA_DIR + path.sep) ||
  !SESSION_KEY_PATH.startsWith(DATA_DIR + path.sep)
) {
  throw new Error('Invalid store path configuration.');
}

// Persistent local fallback secret when SESSION_SECRET env var is unset (never hardcoded)
function resolveSessionSecret(): string {
  const fromEnv = process.env.SESSION_SECRET?.trim();
  if (fromEnv && fromEnv.length >= 16) return fromEnv;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(SESSION_KEY_PATH)) {
      const existing = fs.readFileSync(SESSION_KEY_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_KEY_PATH, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = resolveSessionSecret();
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

interface KeralaMapAdminConfig {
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
}

interface AdminCredentialRecord {
  saltHex: string;
  hashHex: string;
  createdAt: number;
}

interface PersistedServerStore {
  adminCredential: AdminCredentialRecord | null;
  siteConfig: SiteConfig;
  releases: GameReleaseRecord[];
  analytics: AnalyticsSummary;
  transactions: PaymentTransactionRecord[];
  entitlements: Record<string, string[]>;
  billboardAds: BillboardAdRecord[];
  keralaMapConfig: KeralaMapAdminConfig;
}

const VALID_PLATFORMS: ReleasePlatform[] = [
  'android_apk',
  'android_aab',
  'windows_exe',
  'windows_msi',
  'windows_portable',
];

const VALID_BILLBOARD_LOCATIONS: BillboardLocationId[] = [
  'bb-nh-west',
  'bb-toll-west',
  'bb-toll-east',
  'bb-village-market',
  'bb-fuel-station',
  'bb-sh-bridge',
];

const MAX_AD_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SAFE_AD_FILENAME_RE = /^[a-f0-9]{24}\.(jpg|png|webp)$/;

function createDefaultSiteConfig(): SiteConfig {
  return {
    gameName: 'MUDLANDS',
    tagline: 'OFFROAD. EXPLORE. CONQUER.',
    currentVersion: '0.14.0',
    trailerStatus: 'coming_soon',
    trailerEmbedUrl: '',
    creator: {
      name: 'Rifad',
      role: 'Creator & Lead Developer',
      intro:
        'Hi, I am Rifad, the creator of MUDLANDS. I am building MUDLANDS as an authentic, physics-driven 3D off-road driving simulator inspired by the hills, monsoon trails, and village landscapes of Kerala.',
      vision:
        'My goal is to deliver a grounded off-road experience where terrain, suspension, traction, mud sinkage, and cabin ergonomics genuinely matter—playable smoothly across mobile, desktop, and web.',
      journey:
        'Developed iteratively from a core Rapier3D four-wheel physics prototype into a full right-hand-drive 4x4 cockpit simulation with 12 surface types, monsoon weather, winch recovery, Kerala highways, toll plazas, cargo missions, and cross-platform release pipelines.',
      photoUrl: '',
      contactEmail: '',
      socialLinks: [],
    },
    announcements: [
      {
        id: 'ann-v014',
        version: 'v0.14.0',
        date: '2026-05-15',
        title: 'Phase 14 — Kerala Highways, Traffic Signals, Toll Plazas, Cargo & Road Ads',
        summary:
          'Added connected NH-66 & SH-17 Kerala road network, 5 functional traffic signal intersections with obeying NPC traffic, 2 multi-lane NH-66 toll plazas with physical Rapier3D barrier gates and MudPay in-game wallet, 7 playable vehicles, 10 mud-validated cargo missions, and live admin-managed roadside billboards.',
        category: 'release',
      },
      {
        id: 'ann-v013',
        version: 'v0.13.0',
        date: '2026-05-01',
        title: 'Phase 13 — Mobile Controls, Official Website & Release Pipelines',
        summary:
          'Added rotatable mobile steering wheel and pressure-sensitive pedals, complete vector simulator HUD, live 3D cosmetic customization shop, Capacitor Android project, Tauri Windows project, and official release hub.',
        category: 'release',
      },
      {
        id: 'ann-v012',
        version: 'v0.12.0',
        date: '2026-04-18',
        title: 'Phase 12 — Connected Engine Simulation, Damage & Winch Recovery',
        summary:
          'Introduced realistic torque curves, thermal cooling loops, per-component mechanical wear, tyre pressure and punctures, Kerala fuel & garage economy, and interactive winch anchoring.',
        category: 'development',
      },
      {
        id: 'ann-roadmap',
        version: 'Upcoming',
        date: '2026-06-01',
        title: 'Next Milestones — Trucking Cargo, Additional Regions & Signed Native Builds',
        summary:
          'Planned expansion to MUD-02 High-Range Ghats, heavy off-road cargo trucks, multiplayer convoys, and signed Android Play Store & Windows desktop releases.',
        category: 'roadmap',
      },
    ],
    monetization: {
      cosmeticShopEnabled: true,
      premiumPacksVisible: true,
      rewardedAdsEnabled: false,
      adMobUnitIdConfigured: Boolean(process.env.ADMOB_ANDROID_APP_ID),
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      googlePlayConfigured: Boolean(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON),
    },
    economy: cloneEconomyConfig(DEFAULT_ECONOMY_CONFIG),
    updatedAt: Date.now(),
  };
}

function createDefaultReleases(): GameReleaseRecord[] {
  return [
    {
      id: 'rel-android-apk-013',
      version: '0.13.0',
      releaseDate: '2026-05-01',
      platform: 'android_apk',
      fileType: 'APK',
      downloadUrl: '',
      fileSize: 'Pending signed build',
      changelog: 'Android Capacitor project configured with landscape fullscreen, rotatable touch steering wheel, and adaptive HUD. Upload a verified signed APK URL in Admin to activate download.',
      minRequirements: 'Android 7.0 (API 24) or higher, OpenGL ES 3.0 / WebGL2',
      verified: false,
      updatedAt: Date.now(),
    },
    {
      id: 'rel-windows-exe-013',
      version: '0.13.0',
      releaseDate: '2026-05-01',
      platform: 'windows_exe',
      fileType: 'EXE Installer (NSIS)',
      downloadUrl: '',
      fileSize: 'Pending signed build',
      changelog: 'Windows Tauri v2 desktop project configured for Windows 10/11 (x64) with fullscreen/windowed controls and save-on-close. Upload a verified installer URL in Admin to activate download.',
      minRequirements: 'Windows 10 / 11 64-bit, WebView2 Runtime, DirectX 11+ GPU',
      verified: false,
      updatedAt: Date.now(),
    },
  ];
}

function createDefaultStore(): PersistedServerStore {
  return {
    adminCredential: null,
    siteConfig: createDefaultSiteConfig(),
    releases: createDefaultReleases(),
    analytics: {
      totalSessions: 0,
      totalSessionMinutes: 0,
      downloadClicks: {},
      vehicleUsage: {},
      cosmeticEquips: {},
      landmarksDiscovered: {},
      purchaseAttempts: {},
      verifiedRevenueInr: 0,
      lastEventAt: null,
    },
    transactions: [],
    entitlements: {},
    billboardAds: [],
    keralaMapConfig: {
      showCustomMud01Hub: true,
      reviewNote: 'All 14 Kerala districts imported from OpenStreetMap (ODbL) & Copernicus DEM GLO-30.',
      corridorDistrictOverrides: {},
      lastChunkCheckAt: null,
      lastChunkCheckStats: null,
    },
  };
}

function loadStore(): PersistedServerStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedServerStore>;
      const fallback = createDefaultStore();
      return {
        adminCredential: parsed.adminCredential ?? null,
        siteConfig: {
          ...fallback.siteConfig,
          ...(parsed.siteConfig ?? {}),
          creator: {
            ...fallback.siteConfig.creator,
            ...(parsed.siteConfig?.creator ?? {}),
          },
          monetization: {
            ...fallback.siteConfig.monetization,
            ...(parsed.siteConfig?.monetization ?? {}),
            adMobUnitIdConfigured: Boolean(process.env.ADMOB_ANDROID_APP_ID),
            stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
            googlePlayConfigured: Boolean(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON),
          },
          economy: sanitizeEconomyConfig(parsed.siteConfig?.economy),
        },
        releases: Array.isArray(parsed.releases) ? parsed.releases : fallback.releases,
        analytics: {
          ...fallback.analytics,
          ...(parsed.analytics ?? {}),
        },
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        entitlements: parsed.entitlements ?? {},
        billboardAds: Array.isArray(parsed.billboardAds) ? parsed.billboardAds : [],
        keralaMapConfig: {
          ...fallback.keralaMapConfig,
          ...(parsed.keralaMapConfig ?? {}),
          corridorDistrictOverrides:
            parsed.keralaMapConfig &&
            typeof parsed.keralaMapConfig.corridorDistrictOverrides === 'object' &&
            parsed.keralaMapConfig.corridorDistrictOverrides !== null
              ? parsed.keralaMapConfig.corridorDistrictOverrides
              : {},
        },
      };
    }
  } catch {
    // Fall through to clean defaults
  }
  return createDefaultStore();
}

let store: PersistedServerStore = loadStore();

function persistStore(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpPath, STORE_PATH);
  } catch {
    // Ignore disk write failure on read-only containers; keep memory state intact
  }
}

// Validate external HTTPS URLs strictly (blocks javascript:, data:, file:, private/loopback SSRF hosts)
function isSafePublicHttpsUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizeText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function hashPasscode(passcode: string, saltHex?: string): { saltHex: string; hashHex: string } {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(passcode, salt, 64);
  return {
    saltHex: salt.toString('hex'),
    hashHex: derived.toString('hex'),
  };
}

function timingSafeStringEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyAdminPasscode(inputPasscode: string): boolean {
  const envPass = process.env.MUDLANDS_ADMIN_PASSCODE?.trim();
  if (envPass && envPass.length > 0) {
    return timingSafeStringEquals(inputPasscode, envPass);
  }
  if (!store.adminCredential) return false;
  const { hashHex } = hashPasscode(inputPasscode, store.adminCredential.saltHex);
  return timingSafeStringEquals(hashHex, store.adminCredential.hashHex);
}

const revokedTokens = new Set<string>();

function createSignedAdminToken(): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({
      sub: 'mudlands_owner',
      exp: expiresAt,
      jti: crypto.randomBytes(12).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifySignedAdminToken(token: string): boolean {
  if (!token || revokedTokens.has(token)) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!timingSafeStringEquals(sig, expectedSig)) return false;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    return decoded.sub === 'mudlands_owner' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!verifySignedAdminToken(token)) {
    res.status(401).json({ error: 'Invalid or expired admin session.' });
    return;
  }
  next();
}

function formatPublicRelease(r: GameReleaseRecord): GameReleaseRecord {
  const isDownloadable = r.verified === true && isSafePublicHttpsUrl(r.downloadUrl);
  return {
    ...r,
    // Never expose an unverified URL as an active public download
    downloadUrl: isDownloadable ? r.downloadUrl : '',
    downloadable: isDownloadable,
  };
}

// Simple in-memory rate limit map for login/bootstrap
const authAttempts = new Map<string, { count: number; resetAt: number }>();
function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = authAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    authAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 15) return false;
  entry.count += 1;
  return true;
}

// Impression deduplication rate-limiter (per IP + adId, 1 counted view per 25s)
const impressionThrottle = new Map<string, number>();
function canRecordImpression(ip: string, adId: string): boolean {
  const key = `${ip}:${adId}`;
  const now = Date.now();
  const prev = impressionThrottle.get(key) ?? 0;
  if (now - prev < 25_000) return false;
  impressionThrottle.set(key, now);
  if (impressionThrottle.size > 4000) {
    impressionThrottle.clear();
  }
  return true;
}

interface ParsedImageMeta {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
  width: number;
  height: number;
}

/**
 * Validates real image magic bytes and extracts dimensions from PNG, JPEG, or WebP headers.
 * Rejects SVG, HTML, scripts, polyglots, or spoofed MIME extensions.
 */
function parseUploadedImageBuffer(buf: Buffer): ParsedImageMeta | null {
  if (!buf || buf.length < 24 || buf.length > MAX_AD_IMAGE_BYTES) return null;

  // 1. PNG: 89 50 4E 47 0D 0A 1A 0A + IHDR
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a &&
    buf.toString('ascii', 12, 16) === 'IHDR'
  ) {
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    return { mime: 'image/png', ext: 'png', width, height };
  }

  // 2. JPEG: FF D8 FF ... scan SOF markers for dimensions
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    let offset = 2;
    while (offset + 9 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      offset += 2;
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      if (
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf)
      ) {
        const height = buf.readUInt16BE(offset + 3);
        const width = buf.readUInt16BE(offset + 5);
        return { mime: 'image/jpeg', ext: 'jpg', width, height };
      }
      offset += segLen;
    }
    return null;
  }

  // 3. WebP: RIFF .... WEBP
  if (
    buf.length >= 30 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buf.length >= 30) {
      const width = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
      const height = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
      return { mime: 'image/webp', ext: 'webp', width, height };
    }
    if (chunk === 'VP8 ' && buf.length >= 30) {
      const width = buf.readUInt16LE(26) & 0x3fff;
      const height = buf.readUInt16LE(28) & 0x3fff;
      return { mime: 'image/webp', ext: 'webp', width, height };
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const bits = buf.readUInt32LE(21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { mime: 'image/webp', ext: 'webp', width, height };
    }
  }

  return null;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function computeAdLiveStatus(ad: BillboardAdRecord): 'active' | 'scheduled' | 'expired' | 'inactive' {
  if (!ad.active) return 'inactive';
  const today = getTodayIsoDate();
  if (today < ad.startDate) return 'scheduled';
  if (today > ad.endDate) return 'expired';
  return 'active';
}

function isAdCurrentlyServing(ad: BillboardAdRecord): boolean {
  return computeAdLiveStatus(ad) === 'active';
}

function resolveSafeAdUploadPath(filename: string): string | null {
  if (!SAFE_AD_FILENAME_RE.test(filename)) return null;
  const full = path.resolve(AD_UPLOADS_DIR, filename);
  if (!full.startsWith(AD_UPLOADS_DIR + path.sep)) return null;
  return full;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Basic security headers & CORS support for API responses
  const configuredCorsOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use('/api', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

    const rawOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (rawOrigin) {
      const normalizedOrigin = rawOrigin.replace(/\/+$/, '');
      const isValidHttpOrigin = /^https?:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(normalizedOrigin);
      const isAllowed =
        configuredCorsOrigins.length > 0
          ? configuredCorsOrigins.includes(normalizedOrigin)
          : isValidHttpOrigin && req.path.startsWith('/mp/');

      if (isAllowed) {
        res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
        res.setHeader('Access-Control-Max-Age', '600');
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  });

  // -------- PUBLIC WEBSITE & RELEASE APIs --------

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, version: store.siteConfig.currentVersion });
  });

  app.get('/api/site-config', (_req, res) => {
    res.json({
      ...store.siteConfig,
      economy: sanitizeEconomyConfig(store.siteConfig.economy),
      monetization: {
        ...store.siteConfig.monetization,
        adMobUnitIdConfigured: Boolean(process.env.ADMOB_ANDROID_APP_ID),
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
        googlePlayConfigured: Boolean(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON),
      },
    });
  });

  app.get('/api/economy', (_req, res) => {
    res.json({
      economy: sanitizeEconomyConfig(store.siteConfig.economy),
      updatedAt: store.siteConfig.updatedAt,
    });
  });

  app.get('/api/releases', (_req, res) => {
    res.json({
      releases: store.releases.map(formatPublicRelease),
    });
  });

  app.get('/api/updates/windows/latest', (_req, res) => {
    const verifiedWin = store.releases.find(
      (r) =>
        (r.platform === 'windows_exe' || r.platform === 'windows_msi') &&
        r.verified === true &&
        isSafePublicHttpsUrl(r.downloadUrl)
    );
    if (!verifiedWin) {
      res.json({
        updateAvailable: false,
        latestVersion: store.siteConfig.currentVersion,
        verifiedReleaseExists: false,
        message: 'No signed Windows release binary is currently published.',
      });
      return;
    }
    res.json({
      updateAvailable: true,
      latestVersion: verifiedWin.version,
      releaseDate: verifiedWin.releaseDate,
      downloadUrl: verifiedWin.downloadUrl,
      fileSize: verifiedWin.fileSize,
      changelog: verifiedWin.changelog,
      verifiedReleaseExists: true,
    });
  });

  app.get('/api/cloud-save/status', (_req, res) => {
    res.json({
      schemaVersion: 4,
      localStorageEngine: 'IndexedDB (mudlands_game_db)',
      cloudSyncActive: false,
      reason: 'Account-based cloud synchronization is prepared via schema v4 (with automatic v3 backup migration) and export/import backup, and requires connecting a hosted database & authentication provider before activating.',
    });
  });

  // -------- PUBLIC PROJECT KERALA DATA MANIFEST & LICENCES --------

  const ALLOWED_KERALA_JSON_FILES = new Set([
    'kerala-manifest.json',
    'kerala-districts.json',
    'kerala-roads.json',
    'kerala-pois.json',
    'kerala-dem.json',
  ]);

  function readKeralaGeoJson<T>(filename: string): T | null {
    if (!ALLOWED_KERALA_JSON_FILES.has(filename)) return null;
    const resolved = path.resolve(KERALA_GEO_DIR, filename);
    if (!resolved.startsWith(KERALA_GEO_DIR + path.sep) || !fs.existsSync(resolved)) {
      return null;
    }
    try {
      return JSON.parse(fs.readFileSync(resolved, 'utf8')) as T;
    } catch {
      return null;
    }
  }

  app.get('/api/kerala-map/manifest', (_req, res) => {
    const manifest = readKeralaGeoJson<Record<string, unknown>>('kerala-manifest.json');
    if (!manifest) {
      res.status(503).json({ error: 'Kerala geographic manifest is not available.' });
      return;
    }
    res.json({
      ...manifest,
      customMud01HubVisible: store.keralaMapConfig.showCustomMud01Hub,
    });
  });

  // -------- PUBLIC ROAD ADVERTISING DELIVERY & MEASURED IMPRESSIONS --------

  app.get('/api/ads/active', (_req, res) => {
    const activeAds = store.billboardAds.filter(isAdCurrentlyServing).map((ad) => ({
      ...ad,
      status: 'active' as const,
    }));
    res.json({
      date: getTodayIsoDate(),
      ads: activeAds,
    });
  });

  app.get('/api/ads/media/:filename', (req, res) => {
    const filename = sanitizeText(req.params.filename, 64);
    const fullPath = resolveSafeAdUploadPath(filename);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Advertisement image not found.' });
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(fullPath);
  });

  app.post('/api/ads/impression', (req, res) => {
    const adId = sanitizeText((req.body as { adId?: string })?.adId, 64);
    if (!adId) {
      res.status(400).json({ error: 'adId is required.' });
      return;
    }
    const ad = store.billboardAds.find((a) => a.id === adId);
    if (!ad || !isAdCurrentlyServing(ad)) {
      res.status(404).json({ recorded: false, reason: 'No active advertisement matches adId.' });
      return;
    }
    const ip = req.ip || 'unknown';
    if (!canRecordImpression(ip, adId)) {
      res.json({ recorded: false, throttled: true, impressions: ad.impressions });
      return;
    }
    ad.impressions += 1;
    persistStore();
    res.json({ recorded: true, impressions: ad.impressions });
  });

  // -------- PRIVACY-CONSCIOUS ANONYMOUS ANALYTICS --------

  const ALLOWED_EVENTS = new Set([
    'session_start',
    'session_end',
    'download_click',
    'vehicle_used',
    'cosmetic_equipped',
    'landmark_discovered',
    'purchase_attempt',
  ]);

  app.post('/api/analytics/event', (req, res) => {
    const body = req.body as {
      consentGranted?: boolean;
      event?: string;
      key?: string;
      durationMinutes?: number;
    };
    if (body?.consentGranted !== true) {
      res.status(202).json({ recorded: false, reason: 'Consent not granted.' });
      return;
    }
    const event = sanitizeText(body.event, 40);
    if (!ALLOWED_EVENTS.has(event)) {
      res.status(400).json({ error: 'Unsupported analytics event type.' });
      return;
    }
    const safeKey = sanitizeText(body.key, 64).replace(/[^a-zA-Z0-9_\-.]/g, '_');

    switch (event) {
      case 'session_start':
        store.analytics.totalSessions += 1;
        break;
      case 'session_end': {
        const mins = Number(body.durationMinutes);
        if (Number.isFinite(mins) && mins > 0 && mins <= 720) {
          store.analytics.totalSessionMinutes = Math.round(
            (store.analytics.totalSessionMinutes + mins) * 10
          ) / 10;
        }
        break;
      }
      case 'download_click':
        if (safeKey) {
          store.analytics.downloadClicks[safeKey] = (store.analytics.downloadClicks[safeKey] ?? 0) + 1;
        }
        break;
      case 'vehicle_used':
        if (safeKey) {
          store.analytics.vehicleUsage[safeKey] = (store.analytics.vehicleUsage[safeKey] ?? 0) + 1;
        }
        break;
      case 'cosmetic_equipped':
        if (safeKey) {
          store.analytics.cosmeticEquips[safeKey] = (store.analytics.cosmeticEquips[safeKey] ?? 0) + 1;
        }
        break;
      case 'landmark_discovered':
        if (safeKey) {
          store.analytics.landmarksDiscovered[safeKey] =
            (store.analytics.landmarksDiscovered[safeKey] ?? 0) + 1;
        }
        break;
      case 'purchase_attempt':
        if (safeKey) {
          store.analytics.purchaseAttempts[safeKey] =
            (store.analytics.purchaseAttempts[safeKey] ?? 0) + 1;
        }
        break;
    }

    store.analytics.lastEventAt = Date.now();
    persistStore();
    res.json({ recorded: true });
  });

  // -------- SECURE PAYMENT ARCHITECTURE (ZERO CARD STORAGE) --------

  app.get('/api/payments/status', (_req, res) => {
    const stripeReady = Boolean(process.env.STRIPE_SECRET_KEY);
    const googlePlayReady = Boolean(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);
    res.json({
      livePaymentsEnabled: stripeReady || googlePlayReady,
      providers: {
        stripe: {
          configured: stripeReady,
          channels: ['web', 'windows'],
        },
        googlePlayBilling: {
          configured: googlePlayReady,
          channels: ['android'],
        },
      },
      rewardedAds: {
        configured: Boolean(process.env.ADMOB_ANDROID_APP_ID),
        provider: 'Google AdMob / Unity Ads (SDK credentials required)',
      },
      cardStoragePolicy: 'Zero card numbers, CVV, or raw payment credentials are ever stored on MUDLANDS servers.',
    });
  });

  app.post('/api/payments/create-intent', (req, res) => {
    const body = req.body as {
      provider?: 'stripe' | 'google_play';
      skuId?: string;
      playerId?: string;
      idempotencyKey?: string;
    };
    const provider = body.provider === 'google_play' ? 'google_play' : 'stripe';
    const isConfigured =
      provider === 'stripe'
        ? Boolean(process.env.STRIPE_SECRET_KEY)
        : Boolean(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);

    if (!isConfigured) {
      res.status(503).json({
        error: 'Payment provider not configured',
        code: 'PAYMENT_PROVIDER_UNCONFIGURED',
        provider,
        message:
          provider === 'stripe'
            ? 'Set STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET on the server to activate web/Windows checkout.'
            : 'Set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON on the server to verify Android Google Play Billing purchases.',
      });
      return;
    }

    const idempotencyKey = sanitizeText(body.idempotencyKey, 80);
    const skuId = sanitizeText(body.skuId, 64);
    const playerId = sanitizeText(body.playerId, 64);
    if (!idempotencyKey || !skuId || !playerId) {
      res.status(400).json({ error: 'Missing required fields: idempotencyKey, skuId, playerId.' });
      return;
    }

    const existing = store.transactions.find((t) => t.idempotencyKey === idempotencyKey);
    if (existing) {
      res.json({ transaction: existing, duplicatePrevented: true });
      return;
    }

    res.status(501).json({
      error: 'Connect live Stripe SDK / Google Play API client with your verified merchant account before accepting live charges.',
    });
  });

  app.post('/api/payments/verify', (req, res) => {
    const provider = (req.body as { provider?: string })?.provider === 'google_play' ? 'google_play' : 'stripe';
    const isConfigured =
      provider === 'stripe'
        ? Boolean(process.env.STRIPE_SECRET_KEY)
        : Boolean(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON);

    if (!isConfigured) {
      res.status(503).json({
        error: 'Server-side receipt verification is inactive until provider credentials are configured.',
        code: 'PAYMENT_PROVIDER_UNCONFIGURED',
      });
      return;
    }

    res.status(501).json({
      error: 'Server verification hook awaits live provider webhook/receipt signature verification.',
    });
  });

  app.post('/api/payments/refund', requireAdmin, (req, res) => {
    const txId = sanitizeText((req.body as { transactionId?: string })?.transactionId, 80);
    const tx = store.transactions.find((t) => t.id === txId);
    if (!tx) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    tx.status = 'refunded';
    tx.updatedAt = Date.now();
    if (store.entitlements[tx.playerId]) {
      store.entitlements[tx.playerId] = store.entitlements[tx.playerId].filter((s) => s !== tx.skuId);
    }
    persistStore();
    res.json({ transaction: tx, entitlementRevoked: true });
  });

  app.get('/api/payments/entitlements/:playerId', (req, res) => {
    const playerId = sanitizeText(req.params.playerId, 64);
    res.json({
      playerId,
      entitlements: store.entitlements[playerId] ?? [],
    });
  });

  // -------- OWNER-ONLY ADMIN AUTH & DASHBOARD APIs --------

  app.get('/api/admin/status', (_req, res) => {
    const envConfigured = Boolean(process.env.MUDLANDS_ADMIN_PASSCODE?.trim());
    const claimed = Boolean(store.adminCredential);
    res.json({
      authMode: envConfigured ? 'env_passcode' : claimed ? 'claimed_passcode' : 'bootstrap_required',
      bootstrapRequired: !envConfigured && !claimed,
    });
  });

  app.post('/api/admin/bootstrap', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many attempts. Wait 1 minute and try again.' });
      return;
    }
    if (process.env.MUDLANDS_ADMIN_PASSCODE?.trim()) {
      res.status(403).json({ error: 'Admin passcode is managed via server environment variable.' });
      return;
    }
    if (store.adminCredential) {
      res.status(403).json({ error: 'Owner admin account has already been initialized.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 10 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 10 and 128 characters.' });
      return;
    }
    const { saltHex, hashHex } = hashPasscode(passcode);
    store.adminCredential = {
      saltHex,
      hashHex,
      createdAt: Date.now(),
    };
    persistStore();
    const session = createSignedAdminToken();
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      message: 'Owner admin passcode initialized securely.',
    });
  });

  app.post('/api/admin/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Wait 1 minute and try again.' });
      return;
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || !verifyAdminPasscode(passcode)) {
      res.status(401).json({ error: 'Invalid owner passcode.' });
      return;
    }
    const session = createSignedAdminToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  app.post('/api/admin/logout', requireAdmin, (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) revokedTokens.add(token);
    res.json({ ok: true });
  });

  app.get('/api/admin/releases', requireAdmin, (_req, res) => {
    res.json({
      releases: store.releases.map((r) => ({
        ...r,
        downloadable: r.verified === true && isSafePublicHttpsUrl(r.downloadUrl),
      })),
    });
  });

  app.post('/api/admin/releases', requireAdmin, (req, res) => {
    const body = req.body as Partial<GameReleaseRecord>;
    const platform = body.platform as ReleasePlatform;
    if (!VALID_PLATFORMS.includes(platform)) {
      res.status(400).json({ error: 'Invalid release platform.' });
      return;
    }
    const version = sanitizeText(body.version, 32);
    if (!version) {
      res.status(400).json({ error: 'Version is required.' });
      return;
    }
    const downloadUrl = sanitizeText(body.downloadUrl, 2048);
    if (downloadUrl && !isSafePublicHttpsUrl(downloadUrl)) {
      res.status(400).json({ error: 'Download URL must be a valid public https:// URL.' });
      return;
    }
    const verified = body.verified === true && isSafePublicHttpsUrl(downloadUrl);
    const created: GameReleaseRecord = {
      id: `rel-${crypto.randomBytes(6).toString('hex')}`,
      version,
      releaseDate: sanitizeText(body.releaseDate, 32) || new Date().toISOString().slice(0, 10),
      platform,
      fileType: sanitizeText(body.fileType, 48) || platform.toUpperCase(),
      downloadUrl,
      fileSize: sanitizeText(body.fileSize, 48) || 'Unknown',
      changelog: sanitizeText(body.changelog, 2000),
      minRequirements: sanitizeText(body.minRequirements, 400),
      verified,
      updatedAt: Date.now(),
    };
    store.releases.unshift(created);
    persistStore();
    res.status(201).json({
      release: { ...created, downloadable: verified },
    });
  });

  app.put('/api/admin/releases/:id', requireAdmin, (req, res) => {
    const idx = store.releases.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Release record not found.' });
      return;
    }
    const body = req.body as Partial<GameReleaseRecord>;
    const current = store.releases[idx];
    const nextUrl =
      body.downloadUrl !== undefined ? sanitizeText(body.downloadUrl, 2048) : current.downloadUrl;
    if (nextUrl && !isSafePublicHttpsUrl(nextUrl)) {
      res.status(400).json({ error: 'Download URL must be a valid public https:// URL.' });
      return;
    }
    const nextVerified =
      body.verified !== undefined
        ? body.verified === true && isSafePublicHttpsUrl(nextUrl)
        : current.verified && isSafePublicHttpsUrl(nextUrl);

    const updated: GameReleaseRecord = {
      ...current,
      version: body.version !== undefined ? sanitizeText(body.version, 32) || current.version : current.version,
      releaseDate:
        body.releaseDate !== undefined ? sanitizeText(body.releaseDate, 32) : current.releaseDate,
      platform:
        body.platform && VALID_PLATFORMS.includes(body.platform) ? body.platform : current.platform,
      fileType: body.fileType !== undefined ? sanitizeText(body.fileType, 48) : current.fileType,
      downloadUrl: nextUrl,
      fileSize: body.fileSize !== undefined ? sanitizeText(body.fileSize, 48) : current.fileSize,
      changelog: body.changelog !== undefined ? sanitizeText(body.changelog, 2000) : current.changelog,
      minRequirements:
        body.minRequirements !== undefined
          ? sanitizeText(body.minRequirements, 400)
          : current.minRequirements,
      verified: nextVerified,
      updatedAt: Date.now(),
    };
    store.releases[idx] = updated;
    persistStore();
    res.json({ release: { ...updated, downloadable: nextVerified } });
  });

  app.delete('/api/admin/releases/:id', requireAdmin, (req, res) => {
    const before = store.releases.length;
    store.releases = store.releases.filter((r) => r.id !== req.params.id);
    if (store.releases.length === before) {
      res.status(404).json({ error: 'Release not found.' });
      return;
    }
    persistStore();
    res.json({ deleted: true });
  });

  app.put('/api/admin/site-config', requireAdmin, (req, res) => {
    const body = req.body as Partial<SiteConfig>;
    const current = store.siteConfig;

    const nextCreator = body.creator
      ? {
          name: sanitizeText(body.creator.name, 80) || current.creator.name,
          role: sanitizeText(body.creator.role, 120) || current.creator.role,
          intro: sanitizeText(body.creator.intro, 1200) || current.creator.intro,
          vision: sanitizeText(body.creator.vision, 1200),
          journey: sanitizeText(body.creator.journey, 1200),
          photoUrl:
            body.creator.photoUrl && isSafePublicHttpsUrl(body.creator.photoUrl)
              ? body.creator.photoUrl.trim()
              : '',
          contactEmail: sanitizeText(body.creator.contactEmail, 160),
          socialLinks: Array.isArray(body.creator.socialLinks)
            ? body.creator.socialLinks
                .filter((s) => s && typeof s.label === 'string' && isSafePublicHttpsUrl(s.url))
                .slice(0, 6)
                .map((s) => ({
                  label: sanitizeText(s.label, 40),
                  url: s.url.trim(),
                }))
            : current.creator.socialLinks,
        }
      : current.creator;

    const nextAnnouncements = Array.isArray(body.announcements)
      ? body.announcements.slice(0, 20).map((a, idx) => ({
          id: sanitizeText(a.id, 40) || `ann-${Date.now()}-${idx}`,
          version: sanitizeText(a.version, 32) || 'Update',
          date: sanitizeText(a.date, 32) || new Date().toISOString().slice(0, 10),
          title: sanitizeText(a.title, 160),
          summary: sanitizeText(a.summary, 1000),
          category:
            a.category === 'release' || a.category === 'roadmap' ? a.category : ('development' as const),
        }))
      : current.announcements;

    const nextTrailerUrl =
      body.trailerEmbedUrl !== undefined && isSafePublicHttpsUrl(body.trailerEmbedUrl)
        ? body.trailerEmbedUrl.trim()
        : body.trailerEmbedUrl === ''
          ? ''
          : current.trailerEmbedUrl;

    store.siteConfig = {
      ...current,
      currentVersion:
        body.currentVersion !== undefined
          ? sanitizeText(body.currentVersion, 32) || current.currentVersion
          : current.currentVersion,
      trailerStatus: nextTrailerUrl ? 'ready' : 'coming_soon',
      trailerEmbedUrl: nextTrailerUrl,
      creator: nextCreator,
      announcements: nextAnnouncements,
      monetization: body.monetization
        ? {
            ...current.monetization,
            cosmeticShopEnabled: Boolean(body.monetization.cosmeticShopEnabled),
            premiumPacksVisible: Boolean(body.monetization.premiumPacksVisible),
            rewardedAdsEnabled:
              Boolean(body.monetization.rewardedAdsEnabled) &&
              Boolean(process.env.ADMOB_ANDROID_APP_ID),
            adMobUnitIdConfigured: Boolean(process.env.ADMOB_ANDROID_APP_ID),
            stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
            googlePlayConfigured: Boolean(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON),
          }
        : current.monetization,
      updatedAt: Date.now(),
    };
    persistStore();
    res.json({ siteConfig: store.siteConfig });
  });

  app.get('/api/admin/analytics', requireAdmin, (_req, res) => {
    res.json({
      analytics: store.analytics,
      transactionCount: store.transactions.length,
    });
  });

  // -------- ADMIN ECONOMY BALANCING CONFIGURATION --------

  app.put('/api/admin/economy', requireAdmin, (req, res) => {
    const sanitized = sanitizeEconomyConfig(req.body);
    store.siteConfig = {
      ...store.siteConfig,
      economy: sanitized,
      updatedAt: Date.now(),
    };
    persistStore();
    res.json({
      economy: sanitized,
      updatedAt: store.siteConfig.updatedAt,
    });
  });

  app.post('/api/admin/economy/reset', requireAdmin, (_req, res) => {
    const resetCfg = cloneEconomyConfig(DEFAULT_ECONOMY_CONFIG);
    store.siteConfig = {
      ...store.siteConfig,
      economy: resetCfg,
      updatedAt: Date.now(),
    };
    persistStore();
    res.json({
      economy: resetCfg,
      updatedAt: store.siteConfig.updatedAt,
    });
  });

  // -------- ADMIN ROAD ADVERTISING MANAGEMENT & IMAGE UPLOAD --------

  app.get('/api/admin/ads', requireAdmin, (_req, res) => {
    res.json({
      today: getTodayIsoDate(),
      ads: store.billboardAds.map((ad) => ({
        ...ad,
        status: computeAdLiveStatus(ad),
      })),
    });
  });

  app.post(
    '/api/admin/ads/upload',
    requireAdmin,
    express.json({ limit: '5mb' }),
    (req, res) => {
      const body = req.body as { dataUrl?: string };
      if (!body || typeof body.dataUrl !== 'string') {
        res.status(400).json({ error: 'Image dataUrl is required.' });
        return;
      }

      const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(
        body.dataUrl.trim()
      );
      if (!match) {
        res.status(400).json({ error: 'Only JPG, PNG, and WebP base64 image uploads are accepted.' });
        return;
      }

      let rawBuffer: Buffer;
      try {
        rawBuffer = Buffer.from(match[2], 'base64');
      } catch {
        res.status(400).json({ error: 'Malformed base64 image payload.' });
        return;
      }

      if (rawBuffer.length > MAX_AD_IMAGE_BYTES) {
        res.status(413).json({ error: 'Image exceeds 3 MB maximum size limit.' });
        return;
      }

      const parsed = parseUploadedImageBuffer(rawBuffer);
      if (!parsed) {
        res.status(400).json({
          error: 'Invalid or unsupported image file. Valid JPG, PNG, or WebP binary headers are required.',
        });
        return;
      }

      if (
        parsed.width < 100 ||
        parsed.height < 60 ||
        parsed.width > 4096 ||
        parsed.height > 4096
      ) {
        res.status(400).json({
          error: `Image dimensions (${parsed.width}×${parsed.height}) must be between 100×60 and 4096×4096 pixels.`,
        });
        return;
      }

      if (!fs.existsSync(AD_UPLOADS_DIR)) {
        fs.mkdirSync(AD_UPLOADS_DIR, { recursive: true });
      }

      const imageFilename = `${crypto.randomBytes(12).toString('hex')}.${parsed.ext}`;
      const destPath = resolveSafeAdUploadPath(imageFilename);
      if (!destPath) {
        res.status(500).json({ error: 'Failed to resolve upload destination.' });
        return;
      }

      fs.writeFileSync(destPath, rawBuffer);
      res.status(201).json({
        imageFilename,
        imageUrl: `/api/ads/media/${imageFilename}`,
        imageWidth: parsed.width,
        imageHeight: parsed.height,
        imageMime: parsed.mime,
        fileSizeBytes: rawBuffer.length,
      });
    }
  );

  app.post('/api/admin/ads', requireAdmin, (req, res) => {
    const body = req.body as Partial<BillboardAdRecord>;
    const title = sanitizeText(body.title, 100);
    const advertiserName = sanitizeText(body.advertiserName, 100);
    const locationId = body.locationId as BillboardLocationId;
    const imageFilename = sanitizeText(body.imageFilename, 64);
    const startDate = sanitizeText(body.startDate, 16);
    const endDate = sanitizeText(body.endDate, 16);

    if (!title || !advertiserName) {
      res.status(400).json({ error: 'Title and advertiser name are required.' });
      return;
    }
    if (!VALID_BILLBOARD_LOCATIONS.includes(locationId)) {
      res.status(400).json({ error: 'Invalid billboard location selected.' });
      return;
    }
    const safePath = resolveSafeAdUploadPath(imageFilename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(400).json({ error: 'Upload a valid billboard image before creating the advertisement.' });
      return;
    }
    if (!ISO_DATE_RE.test(startDate) || !ISO_DATE_RE.test(endDate) || endDate < startDate) {
      res.status(400).json({ error: 'Start and end dates must be valid YYYY-MM-DD dates with end >= start.' });
      return;
    }

    const fileBuf = fs.readFileSync(safePath);
    const meta = parseUploadedImageBuffer(fileBuf);
    if (!meta) {
      res.status(400).json({ error: 'Uploaded image failed validation.' });
      return;
    }

    const now = Date.now();
    const created: BillboardAdRecord = {
      id: `ad-${crypto.randomBytes(6).toString('hex')}`,
      title,
      advertiserName,
      locationId,
      imageFilename,
      imageUrl: `/api/ads/media/${imageFilename}`,
      imageWidth: meta.width,
      imageHeight: meta.height,
      imageMime: meta.mime,
      fileSizeBytes: fileBuf.length,
      startDate,
      endDate,
      active: body.active !== false,
      impressions: 0,
      createdAt: now,
      updatedAt: now,
    };

    store.billboardAds.unshift(created);
    persistStore();
    res.status(201).json({
      ad: { ...created, status: computeAdLiveStatus(created) },
    });
  });

  app.put('/api/admin/ads/:id', requireAdmin, (req, res) => {
    const idx = store.billboardAds.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }
    const current = store.billboardAds[idx];
    const body = req.body as Partial<BillboardAdRecord>;

    const nextTitle = body.title !== undefined ? sanitizeText(body.title, 100) || current.title : current.title;
    const nextAdvertiser =
      body.advertiserName !== undefined
        ? sanitizeText(body.advertiserName, 100) || current.advertiserName
        : current.advertiserName;
    const nextLocation =
      body.locationId && VALID_BILLBOARD_LOCATIONS.includes(body.locationId)
        ? body.locationId
        : current.locationId;
    const nextStart =
      body.startDate !== undefined && ISO_DATE_RE.test(body.startDate)
        ? body.startDate
        : current.startDate;
    const nextEnd =
      body.endDate !== undefined && ISO_DATE_RE.test(body.endDate) ? body.endDate : current.endDate;
    if (nextEnd < nextStart) {
      res.status(400).json({ error: 'End date must be on or after start date.' });
      return;
    }

    let nextImageFilename = current.imageFilename;
    let nextImageUrl = current.imageUrl;
    let nextWidth = current.imageWidth;
    let nextHeight = current.imageHeight;
    let nextMime = current.imageMime;
    let nextSize = current.fileSizeBytes;

    if (body.imageFilename && body.imageFilename !== current.imageFilename) {
      const safePath = resolveSafeAdUploadPath(sanitizeText(body.imageFilename, 64));
      if (!safePath || !fs.existsSync(safePath)) {
        res.status(400).json({ error: 'Replacement image file not found.' });
        return;
      }
      const fileBuf = fs.readFileSync(safePath);
      const meta = parseUploadedImageBuffer(fileBuf);
      if (!meta) {
        res.status(400).json({ error: 'Replacement image failed validation.' });
        return;
      }
      nextImageFilename = sanitizeText(body.imageFilename, 64);
      nextImageUrl = `/api/ads/media/${nextImageFilename}`;
      nextWidth = meta.width;
      nextHeight = meta.height;
      nextMime = meta.mime;
      nextSize = fileBuf.length;
    }

    const updated: BillboardAdRecord = {
      ...current,
      title: nextTitle,
      advertiserName: nextAdvertiser,
      locationId: nextLocation,
      imageFilename: nextImageFilename,
      imageUrl: nextImageUrl,
      imageWidth: nextWidth,
      imageHeight: nextHeight,
      imageMime: nextMime,
      fileSizeBytes: nextSize,
      startDate: nextStart,
      endDate: nextEnd,
      active: body.active !== undefined ? Boolean(body.active) : current.active,
      updatedAt: Date.now(),
    };

    store.billboardAds[idx] = updated;
    persistStore();
    res.json({
      ad: { ...updated, status: computeAdLiveStatus(updated) },
    });
  });

  app.delete('/api/admin/ads/:id', requireAdmin, (req, res) => {
    const idx = store.billboardAds.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Advertisement not found.' });
      return;
    }
    const [removed] = store.billboardAds.splice(idx, 1);
    persistStore();

    // Safely remove image file if no other ad references it
    const stillUsed = store.billboardAds.some((a) => a.imageFilename === removed.imageFilename);
    if (!stillUsed) {
      const safePath = resolveSafeAdUploadPath(removed.imageFilename);
      if (safePath && fs.existsSync(safePath)) {
        try {
          fs.unlinkSync(safePath);
        } catch {
          // Non-fatal cleanup
        }
      }
    }

    res.json({ deleted: true });
  });

  // -------- OWNER-ONLY ADMIN PROJECT KERALA MAP MANAGEMENT --------

  const VALID_DISTRICT_IDS = new Set([
    'kasaragod',
    'kannur',
    'wayanad',
    'kozhikode',
    'malappuram',
    'palakkad',
    'thrissur',
    'ernakulam',
    'idukki',
    'kottayam',
    'alappuzha',
    'pathanamthitta',
    'kollam',
    'thiruvananthapuram',
  ]);

  const VALID_CORRIDOR_IDS = new Set([
    'kl-corridor-01',
    'kl-corridor-02',
    'kl-corridor-03',
    'kl-corridor-04',
    'kl-corridor-05',
    'kl-corridor-06',
    'kl-corridor-07',
  ]);

  app.get('/api/admin/kerala-map/overview', requireAdmin, (_req, res) => {
    const manifest = readKeralaGeoJson<Record<string, unknown>>('kerala-manifest.json');
    const files = Array.from(ALLOWED_KERALA_JSON_FILES).map((name) => {
      const p = path.resolve(KERALA_GEO_DIR, name);
      const exists = p.startsWith(KERALA_GEO_DIR + path.sep) && fs.existsSync(p);
      const sizeBytes = exists ? fs.statSync(p).size : 0;
      return { name, exists, sizeBytes };
    });
    res.json({
      manifest,
      files,
      config: store.keralaMapConfig,
    });
  });

  app.put('/api/admin/kerala-map/config', requireAdmin, (req, res) => {
    const body = req.body as Partial<KeralaMapAdminConfig>;
    const nextOverrides: Record<string, string> = {
      ...store.keralaMapConfig.corridorDistrictOverrides,
    };
    if (body.corridorDistrictOverrides && typeof body.corridorDistrictOverrides === 'object') {
      for (const [missionId, distId] of Object.entries(body.corridorDistrictOverrides)) {
        if (
          VALID_CORRIDOR_IDS.has(missionId) &&
          typeof distId === 'string' &&
          VALID_DISTRICT_IDS.has(distId)
        ) {
          nextOverrides[missionId] = distId;
        }
      }
    }

    store.keralaMapConfig = {
      ...store.keralaMapConfig,
      showCustomMud01Hub:
        body.showCustomMud01Hub !== undefined
          ? Boolean(body.showCustomMud01Hub)
          : store.keralaMapConfig.showCustomMud01Hub,
      reviewNote:
        body.reviewNote !== undefined
          ? sanitizeText(body.reviewNote, 400)
          : store.keralaMapConfig.reviewNote,
      corridorDistrictOverrides: nextOverrides,
    };
    persistStore();
    res.json({ config: store.keralaMapConfig });
  });

  app.post('/api/admin/kerala-map/rebuild-chunks', requireAdmin, (_req, res) => {
    const t0 = Date.now();
    const districtsData = readKeralaGeoJson<{ districts?: unknown[] }>('kerala-districts.json');
    const roadsData = readKeralaGeoJson<{
      nodes?: Array<[number, number, number]>;
      edges?: Array<[number, number, string, string, string, string, number, number, number, number, string, number[][]]>;
    }>('kerala-roads.json');

    if (!districtsData || !roadsData || !Array.isArray(roadsData.nodes) || !Array.isArray(roadsData.edges)) {
      res.status(503).json({ error: 'Kerala geographic datasets are incomplete on disk.' });
      return;
    }

    // Recompute 2km spatial chunk index bucket distribution across all imported OSM edges
    const cellSet = new Set<string>();
    const cellDeg = 0.018; // ~2 km
    for (let i = 0; i < roadsData.edges.length; i++) {
      const e = roadsData.edges[i];
      const nu = roadsData.nodes[e[0]];
      const nv = roadsData.nodes[e[1]];
      if (!nu || !nv) continue;
      const gx0 = Math.floor(Math.min(nu[1], nv[1]) / cellDeg);
      const gx1 = Math.floor(Math.max(nu[1], nv[1]) / cellDeg);
      const gy0 = Math.floor(Math.min(nu[2], nv[2]) / cellDeg);
      const gy1 = Math.floor(Math.max(nu[2], nv[2]) / cellDeg);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gy = gy0; gy <= gy1; gy++) {
          cellSet.add(`${gx},${gy}`);
        }
      }
    }

    const stats = {
      spatialCells: cellSet.size,
      roadNodes: roadsData.nodes.length,
      roadEdges: roadsData.edges.length,
      districtsVerified: Array.isArray(districtsData.districts) ? districtsData.districts.length : 0,
      buildMs: Math.max(1, Date.now() - t0),
    };

    store.keralaMapConfig = {
      ...store.keralaMapConfig,
      lastChunkCheckAt: Date.now(),
      lastChunkCheckStats: stats,
    };
    persistStore();
    res.json({ ok: true, stats, config: store.keralaMapConfig });
  });

  // -------- OFFICIAL YOUTUBE DATA API v3 SERVER PROXY (NO SCRAPING / NO KEY EXPOSURE) --------

  app.get('/api/youtube/status', (_req, res) => {
    res.json({
      configured: Boolean(process.env.YOUTUBE_API_KEY && process.env.YOUTUBE_API_KEY.trim().length > 10),
    });
  });

  app.get('/api/youtube/search', async (req, res) => {
    const apiKey = (process.env.YOUTUBE_API_KEY || '').trim();
    if (!apiKey) {
      res.json({
        configured: false,
        items: [],
        message: 'YOUTUBE_API_KEY is not configured on the server. Paste any YouTube video URL or 11-character video ID directly to play via official embed.',
      });
      return;
    }

    const rawQ = typeof req.query.q === 'string' ? req.query.q : '';
    const q = sanitizeText(rawQ, 120);
    if (!q) {
      res.status(400).json({ configured: true, items: [], error: 'Search query is required.' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const url = new URL('https://www.googleapis.com/youtube/v3/search');
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('videoEmbeddable', 'true');
      url.searchParams.set('maxResults', '8');
      url.searchParams.set('q', q);
      url.searchParams.set('key', apiKey);

      const ytRes = await fetch(url.toString(), { signal: controller.signal });
      if (!ytRes.ok) {
        res.status(502).json({
          configured: true,
          items: [],
          error: `YouTube API returned HTTP ${ytRes.status}.`,
        });
        return;
      }
      const data = (await ytRes.json()) as {
        items?: Array<{
          id?: { videoId?: string };
          snippet?: {
            title?: string;
            channelTitle?: string;
            thumbnails?: { medium?: { url?: string }; default?: { url?: string } };
          };
        }>;
      };
      const items = (data.items ?? [])
        .filter((it) => typeof it.id?.videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(it.id.videoId))
        .map((it) => ({
          videoId: it.id!.videoId!,
          title: sanitizeText(it.snippet?.title ?? 'YouTube Video', 120),
          channelTitle: sanitizeText(it.snippet?.channelTitle ?? 'YouTube', 60),
          thumbnail:
            it.snippet?.thumbnails?.medium?.url || it.snippet?.thumbnails?.default?.url || '',
        }));
      res.json({ configured: true, items });
    } catch {
      res.status(504).json({
        configured: true,
        items: [],
        error: 'YouTube search timed out or failed.',
      });
    } finally {
      clearTimeout(timeout);
    }
  });

  // -------- PHASE 17: REAL ONLINE MULTIPLAYER & CONVOY ENGINE (/api/mp/* + /ws/multiplayer) --------
  const mpEngine = new MudlandsMultiplayerEngine({
    dataDir: DATA_DIR,
    sessionSecret: SESSION_SECRET,
    requireAdmin,
  });
  mpEngine.mountRoutes(app, requireAdmin);

  // -------- 3D VEHICLE GLB/GLTF MODELS (EXPLICIT BINARY SERVING + 404 GUARD) --------
  const publicModelsDir = path.resolve(__dirname, 'public', 'models');
  const distModelsDir = path.resolve(__dirname, 'dist', 'models');
  const activeModelsDir = IS_PROD && fs.existsSync(distModelsDir) ? distModelsDir : publicModelsDir;
  app.use(
    '/models',
    express.static(activeModelsDir, {
      fallthrough: true,
      maxAge: IS_PROD ? '7d' : 0,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.glb')) {
          res.setHeader('Content-Type', 'model/gltf-binary');
        } else if (filePath.endsWith('.gltf')) {
          res.setHeader('Content-Type', 'model/gltf+json');
        }
        res.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
    (_req, res) => {
      res.status(404).json({ error: '3D model asset not found.' });
    }
  );

  // -------- API JSON 404 & ERROR FALLBACK (NEVER RETURN HTML FOR /api/*) --------
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use(
    '/api',
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      const status =
        typeof (err as { status?: unknown })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      const isSyntaxErr = err instanceof SyntaxError && status === 400;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: isSyntaxErr
          ? 'Invalid JSON request payload.'
          : 'Server encountered an error processing the request. Please try again.',
      });
    }
  );

  // -------- HTTP + VITE DEV MIDDLEWARE / PRODUCTION STATIC --------

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws/')) {
        res.status(404).json({ error: 'Endpoint not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // -------- SMARTPHONE COMPANION JOYSTICK WEBSOCKET RELAY (/ws/controller) --------

  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });

  interface ControllerRoom {
    code: string;
    host: WebSocket | null;
    controller: WebSocket | null;
    deviceName: string | null;
    lastActivityMs: number;
  }

  const controllerRooms = new Map<string, ControllerRoom>();
  const ALLOWED_CONTROLLER_ACTIONS = new Set([
    'shift_up',
    'shift_down',
    'gear_r',
    'gear_n',
    'horn_down',
    'horn_up',
    'camera_cycle',
    'rear_cam',
    'headlights',
  ]);
  const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function generateRoomCode(): string {
    const bytes = crypto.randomBytes(6);
    let out = '';
    for (let i = 0; i < 6; i++) {
      out += ROOM_ALPHABET[bytes[i] % ROOM_ALPHABET.length];
    }
    return controllerRooms.has(out) ? generateRoomCode() : out;
  }

  function safeSend(ws: WebSocket | null | undefined, payload: Record<string, unknown>): void {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  // Periodic cleanup for idle rooms (30-minute TTL)
  const roomGcTimer = setInterval(() => {
    const cutoff = Date.now() - 30 * 60 * 1000;
    for (const [code, room] of controllerRooms.entries()) {
      if (room.lastActivityMs < cutoff || (!room.host && !room.controller)) {
        controllerRooms.delete(code);
      }
    }
  }, 60_000);
  roomGcTimer.unref?.();

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (parsed.pathname === '/ws/multiplayer') {
        mpEngine.handleUpgrade(req, socket, head);
        return;
      }
      if (parsed.pathname !== '/ws/controller') {
        return; // Let non-controller upgrades pass through untouched
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws) => {
    let attachedRoomCode: string | null = null;
    let role: 'host' | 'controller' | null = null;

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';
      if (type === 'create_room') {
        // Detach any old room if host reconnects
        if (attachedRoomCode && role === 'host') {
          const old = controllerRooms.get(attachedRoomCode);
          if (old && old.host === ws) old.host = null;
        }
        const requested =
          typeof msg.roomCode === 'string' && /^[A-Z0-9]{6}$/.test(msg.roomCode.toUpperCase())
            ? msg.roomCode.toUpperCase()
            : null;
        const code = requested && !controllerRooms.get(requested)?.host ? requested : generateRoomCode();
        const existing = controllerRooms.get(code);
        const room: ControllerRoom = existing
          ? { ...existing, host: ws, lastActivityMs: Date.now() }
          : { code, host: ws, controller: null, deviceName: null, lastActivityMs: Date.now() };
        controllerRooms.set(code, room);
        attachedRoomCode = code;
        role = 'host';
        safeSend(ws, {
          type: 'room_created',
          roomCode: code,
          controllerConnected: Boolean(room.controller),
          deviceName: room.deviceName,
        });
        if (room.controller) {
          safeSend(room.controller, { type: 'host_connected', roomCode: code });
        }
        return;
      }

      if (type === 'join_room') {
        const rawCode = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
        if (!/^[A-Z0-9]{6}$/.test(rawCode)) {
          safeSend(ws, { type: 'error', message: 'Invalid 6-character room code.' });
          return;
        }
        const room = controllerRooms.get(rawCode);
        if (!room || !room.host) {
          safeSend(ws, { type: 'error', message: 'Game session not found. Check room code on screen.' });
          return;
        }
        if (room.controller && room.controller !== ws) {
          safeSend(room.controller, { type: 'replaced' });
          try {
            room.controller.close();
          } catch {
            // ignore
          }
        }
        const deviceName = sanitizeText(msg.deviceName, 40) || 'Smartphone Controller';
        room.controller = ws;
        room.deviceName = deviceName;
        room.lastActivityMs = Date.now();
        attachedRoomCode = rawCode;
        role = 'controller';

        safeSend(ws, { type: 'joined', roomCode: rawCode });
        safeSend(room.host, {
          type: 'controller_connected',
          roomCode: rawCode,
          deviceName,
        });
        return;
      }

      if (!attachedRoomCode) return;
      const room = controllerRooms.get(attachedRoomCode);
      if (!room) return;
      room.lastActivityMs = Date.now();

      if (type === 'control_input' && role === 'controller' && room.host) {
        const steer =
          typeof msg.steer === 'number' && Number.isFinite(msg.steer)
            ? Math.max(-1, Math.min(1, msg.steer))
            : 0;
        const throttle =
          typeof msg.throttle === 'number' && Number.isFinite(msg.throttle)
            ? Math.max(0, Math.min(1, msg.throttle))
            : 0;
        const brake =
          typeof msg.brake === 'number' && Number.isFinite(msg.brake)
            ? Math.max(0, Math.min(1, msg.brake))
            : 0;
        const reverse =
          typeof msg.reverse === 'number' && Number.isFinite(msg.reverse)
            ? Math.max(0, Math.min(1, msg.reverse))
            : 0;
        const handbrake = Boolean(msg.handbrake);
        safeSend(room.host, {
          type: 'control_input',
          steer,
          throttle,
          brake,
          reverse,
          handbrake,
        });
        return;
      }

      if (type === 'action' && role === 'controller' && room.host) {
        const action = typeof msg.action === 'string' ? msg.action : '';
        if (!ALLOWED_CONTROLLER_ACTIONS.has(action)) return;
        safeSend(room.host, { type: 'action', action });
        return;
      }

      if (type === 'telemetry' && role === 'host' && room.controller) {
        safeSend(room.controller, {
          type: 'telemetry',
          speedKmh: typeof msg.speedKmh === 'number' ? Math.round(msg.speedKmh) : 0,
          gear: typeof msg.gear === 'number' ? msg.gear : 1,
          rpm: typeof msg.rpm === 'number' ? Math.round(msg.rpm) : 0,
          fuelPct: typeof msg.fuelPct === 'number' ? Math.round(msg.fuelPct) : 100,
          vehicleName: sanitizeText(msg.vehicleName, 40),
        });
      }
    });

    ws.on('close', () => {
      if (!attachedRoomCode) return;
      const room = controllerRooms.get(attachedRoomCode);
      if (!room) return;
      if (role === 'controller' && room.controller === ws) {
        room.controller = null;
        room.deviceName = null;
        safeSend(room.host, { type: 'controller_disconnected', roomCode: attachedRoomCode });
      } else if (role === 'host' && room.host === ws) {
        room.host = null;
        safeSend(room.controller, { type: 'host_disconnected', roomCode: attachedRoomCode });
      }
      if (!room.host && !room.controller) {
        controllerRooms.delete(attachedRoomCode);
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[MUDLANDS] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[MUDLANDS] Failed to start server:', err);
  process.exit(1);
});

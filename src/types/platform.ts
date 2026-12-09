export type HornStyleId = 'factory' | 'kerala_bus' | 'rally_twin' | 'expedition_low';

export interface VehicleCustomization {
  paintId: string;
  decalId: string;
  rimId: string;
  interiorThemeId: string;
  hornId: HornStyleId;
  roofRack: boolean;
  bullbarTrim: boolean;
  ownedCosmetics: string[];
}

export interface MobileControlSettings {
  steeringMode: 'wheel' | 'arrows';
  steeringSensitivity: number; // 0.5 .. 2.0
  steeringRangeDeg: number; // 270 .. 540
  buttonSize: 'compact' | 'normal' | 'large';
  hudOpacity: number; // 0.45 .. 1.0
  cameraSensitivity: number; // 0.4 .. 2.0
  fpsLimit: 0 | 30 | 45 | 60; // 0 = uncapped
  vibrationEnabled: boolean;
  showClutchPedal: boolean;
}

export interface DisplaySettings {
  resolutionScale: 0.75 | 0.85 | 1.0 | 1.25;
  fullscreenPreferred: boolean;
}

export type AnalyticsConsentStatus = 'unset' | 'granted' | 'declined';

export type InputDeviceProfile = 'desktop' | 'touch' | 'gamepad';

export type ReleasePlatform =
  | 'android_apk'
  | 'android_aab'
  | 'windows_exe'
  | 'windows_msi'
  | 'windows_portable';

export interface GameReleaseRecord {
  id: string;
  version: string;
  releaseDate: string;
  platform: ReleasePlatform;
  fileType: string;
  downloadUrl: string;
  fileSize: string;
  changelog: string;
  minRequirements: string;
  verified: boolean;
  downloadable?: boolean;
  updatedAt: number;
}

export interface AnnouncementItem {
  id: string;
  version: string;
  date: string;
  title: string;
  summary: string;
  category: 'release' | 'development' | 'roadmap';
}

export interface CreatorProfileConfig {
  name: string;
  role: string;
  intro: string;
  vision: string;
  journey: string;
  photoUrl: string;
  contactEmail: string;
  socialLinks: Array<{ label: string; url: string }>;
}

export interface MonetizationConfig {
  cosmeticShopEnabled: boolean;
  premiumPacksVisible: boolean;
  rewardedAdsEnabled: boolean;
  adMobUnitIdConfigured: boolean;
  stripeConfigured: boolean;
  googlePlayConfigured: boolean;
}

export interface SiteConfig {
  gameName: string;
  tagline: string;
  currentVersion: string;
  trailerStatus: 'coming_soon' | 'ready';
  trailerEmbedUrl: string;
  creator: CreatorProfileConfig;
  announcements: AnnouncementItem[];
  monetization: MonetizationConfig;
  updatedAt: number;
}

export interface AnalyticsSummary {
  totalSessions: number;
  totalSessionMinutes: number;
  downloadClicks: Record<string, number>;
  vehicleUsage: Record<string, number>;
  cosmeticEquips: Record<string, number>;
  landmarksDiscovered: Record<string, number>;
  purchaseAttempts: Record<string, number>;
  verifiedRevenueInr: number;
  lastEventAt: number | null;
}

export interface PaymentTransactionRecord {
  id: string;
  idempotencyKey: string;
  playerId: string;
  skuId: string;
  provider: 'stripe' | 'google_play';
  amountInr: number;
  currency: string;
  status: 'pending' | 'verified' | 'refunded' | 'failed';
  createdAt: number;
  updatedAt: number;
}

export interface CloudSaveEnvelope {
  schemaVersion: number;
  gameVersion: string;
  exportedAt: string;
  sourcePlatform: 'web' | 'android' | 'windows';
  checksum: string;
  payload: unknown;
}

// === PHASE 14: ADMIN-CONTROLLED ROAD ADVERTISING ===

export type BillboardLocationId =
  | 'bb-nh-west'
  | 'bb-toll-west'
  | 'bb-toll-east'
  | 'bb-village-market'
  | 'bb-fuel-station'
  | 'bb-sh-bridge';

export interface BillboardAdRecord {
  id: string;
  title: string;
  advertiserName: string;
  locationId: BillboardLocationId;
  imageFilename: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  imageMime: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSizeBytes: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  active: boolean;
  impressions: number; // Strictly measured in-game views (never invented)
  createdAt: number;
  updatedAt: number;
}

export const DEFAULT_VEHICLE_CUSTOMIZATION: VehicleCustomization = {
  paintId: 'paint_olive_expedition',
  decalId: 'decal_none',
  rimId: 'rim_steel_gunmetal',
  interiorThemeId: 'interior_charcoal_utilitarian',
  hornId: 'factory',
  roofRack: false,
  bullbarTrim: false,
  ownedCosmetics: [
    'paint_olive_expedition',
    'decal_none',
    'rim_steel_gunmetal',
    'interior_charcoal_utilitarian',
    'horn_factory',
  ],
};

export const DEFAULT_MOBILE_SETTINGS: MobileControlSettings = {
  steeringMode: 'arrows',
  steeringSensitivity: 1.0,
  steeringRangeDeg: 450,
  buttonSize: 'normal',
  hudOpacity: 0.94,
  cameraSensitivity: 1.0,
  fpsLimit: 0,
  vibrationEnabled: true,
  showClutchPedal: false,
};

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  resolutionScale: 1.0,
  fullscreenPreferred: false,
};

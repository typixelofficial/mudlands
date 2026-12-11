import { create } from 'zustand';
import {
  createDefaultCareerState,
  createPristineComponents,
  type CameraMode,
  type DetectedTollQrBoard,
  type DriverHandActionType,
  type DriverPhoneMode,
  type DriverPhoneState,
  type DrivetrainMode,
  type GraphicsQuality,
  type IndicatorMode,
  type MissionEarningsBreakdown,
  type PersistedCareerState,
  type PersistedVehicleCondition,
  type RegionId,
  type RepairComponentKey,
  type TollTransactionRecord,
  type TrafficFineRecord,
  type TransmissionMode,
  type VehicleTelemetry,
  type WalletLedgerEntry,
  type WeatherType,
  type WinchMountPoint,
  type WiperMode,
} from '../types/game';
import {
  isRainyWeather,
  normalizeGraphicsQuality,
  normalizeWeatherType,
} from '../world/weatherSystem';
import { STARTING_MONEY_INR } from '../storage/indexedDb';
import { getVehicleConfigById, STARTER_UNLOCKED_VEHICLE_IDS } from '../physics/vehicleConfig';
import { getLevelFromXp, getMissionById } from '../world/missions';
import type { SignalApproachStatus } from '../world/trafficSystem';
import type { ActiveTollProximity } from '../world/tollSystem';
import {
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_MOBILE_SETTINGS,
  DEFAULT_VEHICLE_CUSTOMIZATION,
  type AnalyticsConsentStatus,
  type DisplaySettings,
  type EconomyConfig,
  type HornStyleId,
  type InputDeviceProfile,
  type MobileControlSettings,
  type VehicleCustomization,
} from '../types/platform';
import {
  DEFAULT_ECONOMY_CONFIG,
  getActiveEconomyConfig,
  getTollTariffForCategory,
  setActiveEconomyConfig,
} from '../economy/economyConfig';
import type { KeralaComputedRoute } from '../world/kerala/keralaRouting';
import {
  MUD01_ORIGIN_LAT,
  MUD01_ORIGIN_LON,
  latLonToKeralaWorldXZ,
} from '../world/kerala/projection';

export interface KeralaWorldOriginState {
  x: number;
  z: number;
  elevationBaseOffsetM: number;
}

export interface KeralaGeoTelemetryState {
  lat: number;
  lon: number;
  worldX: number;
  worldZ: number;
  districtId: string;
  districtName: string;
  biomeLabel: string;
  roadLabel: string;
  elevationAslM: number;
  insideMud01: boolean;
  loadedPhysicsChunks: number;
}

export interface KeralaDeployCommand {
  id: number;
  worldX: number;
  worldZ: number;
  yaw: number;
  label: string;
}

interface DiscoveryToast {
  id: string;
  name: string;
  description: string;
}

const VALID_CAMERAS: CameraMode[] = ['cockpit', 'chase', 'rear_cam'];

function normalizeSavedCamera(raw: string): CameraMode {
  if (raw === 'chase') return 'chase';
  if (raw === 'rear_cam') return 'rear_cam';
  return 'cockpit';
}

export interface CustomMusicTrack {
  id: string;
  title: string;
  artist: string;
  url: string;
}

export type InfotainmentTab = 'home' | 'music' | 'youtube' | 'nav' | 'bluetooth' | 'gauges';
export type MusicRepeatMode = 'off' | 'all' | 'one';

export type ActivePanelType =
  | 'none'
  | 'environment'
  | 'controls'
  | 'regions'
  | 'diagnostics'
  | 'service'
  | 'shop'
  | 'settings'
  | 'phone'
  | 'missions'
  | 'garage'
  | 'kerala_map'
  | 'infotainment'
  | 'multiplayer';

export interface WinchActionCommand {
  id: number;
  type: 'toggle_attach' | 'detach' | 'cycle_anchor' | 'toggle_mount';
}

export interface ServiceActionCommand {
  id: number;
  type: 'refuel_liters' | 'repair_component' | 'wash_only' | 'full_service';
  liters?: number;
  component?: RepairComponentKey;
  refuelToFull?: boolean;
}

interface GameState {
  isPhysicsReady: boolean;
  activeRegionId: RegionId;
  activeVehicleId: string;

  // Environment, graphics & camera controls
  timeOfDay: number; // 0..24 hours
  autoTimeCycle: boolean;
  timeScale: number; // 0.5x .. 10x configurable day/night speed
  weather: WeatherType;
  autoWeatherCycle: boolean;
  cameraMode: CameraMode;
  chaseZoom: number; // 4.8m .. 12.5m adjustable third-person zoom
  graphicsQuality: GraphicsQuality;

  // Vehicle driver controls & interior accessories
  drivetrain: DrivetrainMode;
  transmissionMode: TransmissionMode;
  diffLock: boolean;
  headlightsOn: boolean;
  highBeamOn: boolean;
  hornActive: boolean;
  manualHeadlightOverride: boolean;
  engineIgnitionOn: boolean;
  wiperMode: WiperMode;
  indicators: IndicatorMode;
  interiorLightOn: boolean;
  defogOn: boolean;
  seatBeltOn: boolean;
  tyrePressureTargetPsi: number; // 12..38 PSI

  // Winch & Recovery controls
  winchMount: WinchMountPoint;
  winchReelIn: boolean;
  winchPayOut: boolean;
  winchCommand: WinchActionCommand | null;

  // Audio, cabin stereo music player & UI state
  isPaused: boolean;
  activeInputDevice: InputDeviceProfile;
  navigationTargetId: string | null;
  mobileSettings: MobileControlSettings;
  displaySettings: DisplaySettings;
  customization: VehicleCustomization;
  analyticsConsent: AnalyticsConsentStatus;
  audioMuted: boolean;
  audioVolume: number;
  musicPlaying: boolean;
  musicTrackIndex: number;
  musicVolume: number;
  musicShuffle: boolean;
  musicRepeat: MusicRepeatMode;
  musicPanelOpen: boolean;
  customTracks: CustomMusicTrack[];
  // Smart Vehicle Infotainment, Rear Camera & Smartphone Joystick
  infotainmentTab: InfotainmentTab;
  cockpitDashFocus: boolean;
  youtubeVideoId: string | null;
  youtubeVideoTitle: string;
  youtubePlaying: boolean;
  youtubeMuted: boolean;
  youtubeMinimized: boolean;
  rearCamAutoReverse: boolean;
  prevCameraBeforeReverse: CameraMode | null;
  controllerRoomCode: string | null;
  controllerConnected: boolean;
  controllerDeviceName: string | null;
  bluetoothGamepadName: string | null;
  hudCollapsed: boolean;
  activePanel: ActivePanelType;
  touchControlsOverride: 'auto' | 'on' | 'off';

  // Progress, economy & service (persisted to IndexedDB)
  odometerKm: number;
  moneyInr: number;
  discoveredLandmarks: string[];
  recentDiscovery: DiscoveryToast | null;
  recoverySignal: number;
  hardResetSignal: number;
  refuelSignal: number;
  repairSignal: number;
  serviceCommand: ServiceActionCommand | null;
  serviceZoneHint: 'none' | 'fuel' | 'garage';
  spawnOverride: { position: [number, number, number]; yaw: number } | null;
  hydratedVehicleCondition: PersistedVehicleCondition | null;

  // Phase 14: Career, Missions, Traffic Signals, Toll Plazas, MudPay & ATM
  career: PersistedCareerState;
  nearestSignal: SignalApproachStatus | null;
  recentTrafficFine: { intersectionName: string; amountInr: number; ts: number } | null;
  nearbyToll: ActiveTollProximity | null;
  tollBarriersOpen: Record<string, boolean>;
  lastTollReceipt: TollTransactionRecord | null;
  nearAtmZone: boolean;
  recentEarningsSummary: MissionEarningsBreakdown | null;
  recentMissionNotice: { title: string; detail: string; tone: 'info' | 'success' | 'warn'; ts: number } | null;

  // Phase 15: Central Economy, Physical 3D Phone, Animated Windows, QR Toll Scan & Driver IK Actions
  economyConfig: EconomyConfig;
  leftWindowTarget: 0 | 1;
  rightWindowTarget: 0 | 1;
  leftWindowOpen: number; // 0 (closed) .. 1 (fully open)
  rightWindowOpen: number; // 0 (closed) .. 1 (fully open)
  phoneState: DriverPhoneState;
  phoneMode: DriverPhoneMode;
  phoneScanProgress: number; // 0..100
  detectedQrBoard: DetectedTollQrBoard | null;
  paidTollPassReceipts: Record<string, string>; // plazaId -> receiptNo while pass active
  driverHandAction: { type: DriverHandActionType; ts: number };
  safeDrivePhoneBlocked: boolean;

  // Phase 16: Project Kerala Continuous 14-District Open World
  keralaWorldOrigin: KeralaWorldOriginState;
  keralaGeoTelemetry: KeralaGeoTelemetryState;
  discoveredDistricts: string[];
  activeKeralaRoute: KeralaComputedRoute | null;
  keralaDeployCommand: KeralaDeployCommand | null;

  // Live telemetry updated at ~20Hz from simulation loop
  telemetry: VehicleTelemetry;

  // Actions
  setPhysicsReady: (ready: boolean) => void;
  setTimeOfDay: (hour: number) => void;
  setAutoTimeCycle: (enabled: boolean) => void;
  setTimeScale: (scale: number) => void;
  setWeather: (weather: WeatherType) => void;
  setAutoWeatherCycle: (enabled: boolean) => void;
  setCameraMode: (mode: CameraMode) => void;
  cycleCameraMode: () => void;
  adjustChaseZoom: (delta: number) => void;
  setChaseZoom: (dist: number) => void;
  setGraphicsQuality: (quality: GraphicsQuality) => void;
  setDrivetrain: (mode: DrivetrainMode) => void;
  cycleDrivetrain: () => void;
  setTransmissionMode: (mode: TransmissionMode) => void;
  toggleTransmissionMode: () => void;
  toggleDiffLock: () => void;
  toggleHeadlights: () => void;
  toggleHighBeam: () => void;
  setHornActive: (active: boolean) => void;
  setPaused: (paused: boolean) => void;
  togglePaused: () => void;
  setActiveInputDevice: (device: InputDeviceProfile) => void;
  setNavigationTargetId: (landmarkId: string | null) => void;
  updateMobileSettings: (patch: Partial<MobileControlSettings>) => void;
  updateDisplaySettings: (patch: Partial<DisplaySettings>) => void;
  setAnalyticsConsent: (consent: AnalyticsConsentStatus) => void;
  purchaseAndEquipCosmetic: (
    itemId: string,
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
    costInr: number,
    hornValue?: HornStyleId
  ) => boolean;
  toggleAccessory: (
    accessory: 'roofRack' | 'bullbarTrim' | 'rollCage' | 'winchMount' | 'mudguards'
  ) => void;
  toggleEngineIgnition: () => void;
  setEngineIgnition: (on: boolean) => void;
  setWiperMode: (mode: WiperMode) => void;
  cycleWiperMode: () => void;
  toggleIndicator: (side: 'left' | 'right' | 'hazard') => void;
  setIndicators: (mode: IndicatorMode) => void;
  toggleInteriorLight: () => void;
  toggleDefog: () => void;
  toggleSeatBelt: () => void;
  setTyrePressureTargetPsi: (psi: number) => void;
  setWinchMount: (mount: WinchMountPoint) => void;
  setWinchReelIn: (active: boolean) => void;
  setWinchPayOut: (active: boolean) => void;
  dispatchWinchCommand: (type: WinchActionCommand['type']) => void;
  setAudioMuted: (muted: boolean) => void;
  setAudioVolume: (volume: number) => void;
  toggleMusicPlay: () => void;
  setMusicPlaying: (playing: boolean) => void;
  nextMusicTrack: (totalTracks: number) => void;
  prevMusicTrack: (totalTracks: number) => void;
  selectMusicTrack: (index: number) => void;
  setMusicVolume: (volume: number) => void;
  toggleMusicShuffle: () => void;
  cycleMusicRepeat: () => void;
  toggleMusicPanel: () => void;
  setMusicPanelOpen: (open: boolean) => void;
  addCustomMusicTracks: (tracks: CustomMusicTrack[]) => void;
  openInfotainment: (tab?: InfotainmentTab) => void;
  setInfotainmentTab: (tab: InfotainmentTab) => void;
  setCockpitDashFocus: (focused: boolean) => void;
  toggleCockpitDashFocus: () => void;
  setYoutubeVideo: (videoId: string | null, title?: string) => void;
  setYoutubePlaying: (playing: boolean) => void;
  setYoutubeMuted: (muted: boolean) => void;
  setYoutubeMinimized: (minimized: boolean) => void;
  toggleRearCamera: () => void;
  setRearCamAutoReverse: (enabled: boolean) => void;
  engageAutoReverseCamera: () => void;
  restoreCameraAfterReverse: () => void;
  setControllerStatus: (status: {
    roomCode?: string | null;
    connected?: boolean;
    deviceName?: string | null;
  }) => void;
  setBluetoothGamepadName: (name: string | null) => void;
  creditVerifiedOnlineReward: (amountInr: number, reason: string) => void;
  setHudCollapsed: (collapsed: boolean) => void;
  togglePanel: (panel: Exclude<ActivePanelType, 'none'>) => void;
  openPanel: (panel: ActivePanelType) => void;
  closePanels: () => void;
  setTouchControlsOverride: (mode: 'auto' | 'on' | 'off') => void;
  setServiceZoneHint: (hint: 'none' | 'fuel' | 'garage') => void;
  triggerRecovery: () => void;
  triggerHardResetToVillage: () => void;
  triggerRefuelAndRepair: () => void;
  triggerRefuelOnly: () => void;
  triggerRepairOnly: () => void;
  purchaseFuel: (liters: number, totalCostInr: number) => boolean;
  purchaseRepair: (component: RepairComponentKey, totalCostInr: number) => boolean;
  purchaseOneClickService: (
    totalCostInr: number,
    refuelToFull?: boolean
  ) => { ok: boolean; paidInr: number; emergencyAssisted: boolean };
  clearHydratedVehicleCondition: () => void;
  requestFreeWash: () => void;
  spendMoney: (amountInr: number) => boolean;
  addMoney: (amountInr: number) => void;
  addOdometerKm: (deltaKm: number) => void;
  markLandmarkDiscovered: (landmark: DiscoveryToast) => void;
  clearRecentDiscovery: () => void;
  updateTelemetry: (telemetry: VehicleTelemetry) => void;
  // Phase 14 Actions
  selectVehicle: (vehicleId: string) => boolean;
  purchaseVehicle: (vehicleId: string) => { ok: boolean; reason?: string };
  startMission: (missionId: string) => { ok: boolean; reason?: string };
  markActiveMissionLoaded: () => void;
  updateActiveMissionProgress: (deltaSec: number, deltaMudM: number, cargoConditionPct: number) => void;
  completeActiveMission: () => MissionEarningsBreakdown | null;
  abandonActiveMission: () => void;
  dismissEarningsSummary: () => void;
  clearMissionNotice: () => void;
  setNearestSignal: (sig: SignalApproachStatus | null) => void;
  issueTrafficFine: (signalId: string, intersectionName: string, amountInr: number) => void;
  clearRecentTrafficFine: () => void;
  setNearbyToll: (toll: ActiveTollProximity | null) => void;
  setTollBarrierOpen: (plazaId: string, open: boolean) => void;
  payActiveTollWithMudPay: () => {
    ok: boolean;
    reason?: 'no_toll' | 'already_open' | 'insufficient_balance';
    receipt?: TollTransactionRecord;
    requiredInr?: number;
  };
  setNearAtmZone: (near: boolean) => void;
  withdrawAtmDriverAdvance: () => { ok: boolean; amountInr?: number; reason?: string };
  // Phase 15 Actions
  setEconomyConfig: (config: Partial<EconomyConfig>) => void;
  toggleLeftWindow: () => void;
  toggleRightWindow: () => void;
  setRightWindowTarget: (target: 0 | 1) => void;
  setWindowPositions: (leftOpen: number, rightOpen: number) => void;
  openDriverPhone: (mode?: DriverPhoneMode) => void;
  closeDriverPhone: () => void;
  setPhoneState: (state: DriverPhoneState) => void;
  setPhoneMode: (mode: DriverPhoneMode) => void;
  setQrScanState: (detected: DetectedTollQrBoard | null, progress: number, safeBlocked?: boolean) => void;
  triggerDriverHandAction: (type: DriverHandActionType) => void;
  confirmQrTollPayment: (
    qrCode: string,
    plazaId: string
  ) => {
    ok: boolean;
    reason?:
      | 'no_qr_detected'
      | 'qr_mismatch'
      | 'not_stopped'
      | 'window_closed'
      | 'already_paid'
      | 'insufficient_balance';
    receipt?: TollTransactionRecord;
    requiredInr?: number;
  };
  // Phase 16 Actions
  setKeralaWorldOrigin: (origin: KeralaWorldOriginState) => void;
  updateKeralaGeoTelemetry: (geo: KeralaGeoTelemetryState) => void;
  setActiveKeralaRoute: (route: KeralaComputedRoute | null) => void;
  deployToKeralaLocation: (lat: number, lon: number, label: string, yaw?: number) => void;
  deployToMud01Hub: () => void;
  hydrateFromStorage: (data: {
    vehicleId?: string;
    odometerKm: number;
    moneyInr?: number;
    discoveredLandmarks: string[];
    discoveredDistricts?: string[];
    keralaGeoPosition?: {
      worldX: number;
      worldZ: number;
      lat: number;
      lon: number;
      districtId: string;
    } | null;
    timeOfDay: number;
    weather: WeatherType;
    cameraMode: string;
    audioMuted: boolean;
    audioVolume: number;
    autoTimeCycle: boolean;
    timeScale?: number;
    autoWeatherCycle?: boolean;
    touchControlsOverride: 'auto' | 'on' | 'off';
    graphicsQuality?: GraphicsQuality;
    lastPosition: [number, number, number] | null;
    lastYaw: number;
    vehicleCondition?: PersistedVehicleCondition;
    career?: PersistedCareerState;
    customization?: VehicleCustomization;
    mobileSettings?: MobileControlSettings;
    displaySettings?: DisplaySettings;
    analyticsConsent?: AnalyticsConsentStatus;
  }) => void;
}

let cmdSeq = 1;

const INITIAL_COMPONENTS = createPristineComponents(30);

const INITIAL_TELEMETRY: VehicleTelemetry = {
  speedKmh: 0,
  rpm: 820,
  maxRpm: 4800,
  engineTorqueNm: 0,
  enginePowerKw: 0,
  gear: 1,
  transmissionMode: 'auto',
  isShifting: false,
  shiftFromGear: 1,
  shiftTargetGear: 1,
  shiftProgress: 1,
  throttle: 0,
  reverse: 0,
  brake: 0,
  clutch: 0,
  steering: 0,
  steeringWheelRad: 0,
  handbrake: false,
  drivetrain: '4H',
  diffLock: false,
  headlightsOn: false,
  leftHeadlightWorking: true,
  rightHeadlightWorking: true,
  indicators: 'off',
  indicatorBlinkOn: false,
  wiperMode: 0,
  engineStatus: 'idle',
  fuelPct: 100,
  fuelLiters: 68,
  fuelCapacityLiters: 68,
  fuelLeakRateLps: 0,
  fuelBurnLph: 0,
  kmPerLiter: 11.4,
  lPer100Km: 8.8,
  estimatedRangeKm: 775,
  engineTempC: 76,
  coolantTempC: 72,
  oilTempC: 74,
  oilPressureBar: 2.1,
  isOverheating: false,
  damagePct: 0,
  components: INITIAL_COMPONENTS,
  warnings: {
    engine: false,
    overheat: false,
    brake: false,
    oil: false,
    fuelLeak: false,
    tyre: false,
    transmission: false,
  },
  winch: {
    attached: false,
    mount: 'front',
    anchorId: null,
    anchorLabel: null,
    anchorKind: null,
    anchorPos: null,
    vehicleAttachPos: [0, 2.5, 16],
    cableLengthM: 0,
    currentDistM: 0,
    maxLengthM: 28,
    tensionN: 0,
    reeling: false,
    payingOut: false,
    nearbyAnchorCount: 0,
    nearestAnchorLabel: null,
    nearestAnchorDistM: null,
    nearestAnchorPos: null,
  },
  cargo: {
    loaded: false,
    cargoType: null,
    cargoWeightKg: 0,
    trailerAttached: false,
    conditionPct: 100,
    shiftLateralM: 0,
    shiftLongitudinalM: 0,
    spilledCount: 0,
    trailerYawRad: 0,
  },
  tyrePressureTargetPsi: 30,
  isFlipped: false,
  dominantSurface: 'asphalt',
  mudSinkage: 0,
  waterDepthM: 0,
  mudSplashLevel: 0,
  pitchDeg: 0,
  rollDeg: 0,
  headingDeg: 0,
  position: [0, 2.5, 18],
  wheels: [
    {
      id: 'FL',
      isGrounded: true,
      compression: 0.4,
      surface: 'asphalt',
      mudDepth: 0,
      slipRatio: 0,
      gripFactor: 1,
      spinVelocity: 0,
      tyreHealth: 100,
      tyreWear: 0,
      tyrePressurePsi: 30,
      punctured: false,
      suspensionHealth: 100,
    },
    {
      id: 'FR',
      isGrounded: true,
      compression: 0.4,
      surface: 'asphalt',
      mudDepth: 0,
      slipRatio: 0,
      gripFactor: 1,
      spinVelocity: 0,
      tyreHealth: 100,
      tyreWear: 0,
      tyrePressurePsi: 30,
      punctured: false,
      suspensionHealth: 100,
    },
    {
      id: 'RL',
      isGrounded: true,
      compression: 0.4,
      surface: 'asphalt',
      mudDepth: 0,
      slipRatio: 0,
      gripFactor: 1,
      spinVelocity: 0,
      tyreHealth: 100,
      tyreWear: 0,
      tyrePressurePsi: 30,
      punctured: false,
      suspensionHealth: 100,
    },
    {
      id: 'RR',
      isGrounded: true,
      compression: 0.4,
      surface: 'asphalt',
      mudDepth: 0,
      slipRatio: 0,
      gripFactor: 1,
      spinVelocity: 0,
      tyreHealth: 100,
      tyreWear: 0,
      tyrePressurePsi: 30,
      punctured: false,
      suspensionHealth: 100,
    },
  ],
};

export const useGameStore = create<GameState>((set, get) => ({
  isPhysicsReady: false,
  activeRegionId: 'MUD-01',
  activeVehicleId: 'malabar-4x4-mk1',

  timeOfDay: 10.4,
  autoTimeCycle: true,
  timeScale: 1,
  weather: 'clear',
  autoWeatherCycle: false,
  cameraMode: 'cockpit',
  chaseZoom: 7.4,
  graphicsQuality: 'high',

  drivetrain: '4H',
  transmissionMode: 'auto',
  diffLock: false,
  headlightsOn: false,
  highBeamOn: false,
  hornActive: false,
  manualHeadlightOverride: false,
  engineIgnitionOn: true,
  wiperMode: 0,
  indicators: 'off',
  interiorLightOn: false,
  defogOn: false,
  seatBeltOn: true,
  tyrePressureTargetPsi: 30,

  winchMount: 'front',
  winchReelIn: false,
  winchPayOut: false,
  winchCommand: null,

  isPaused: false,
  activeInputDevice: 'desktop',
  navigationTargetId: 'laterite-mud-pit',
  mobileSettings: { ...DEFAULT_MOBILE_SETTINGS },
  displaySettings: { ...DEFAULT_DISPLAY_SETTINGS },
  customization: {
    ...DEFAULT_VEHICLE_CUSTOMIZATION,
    ownedCosmetics: [...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics],
  },
  analyticsConsent: 'unset',
  audioMuted: false,
  audioVolume: 0.65,
  musicPlaying: false,
  musicTrackIndex: 0,
  musicVolume: 0.55,
  musicShuffle: false,
  musicRepeat: 'all',
  musicPanelOpen: false,
  customTracks: [],
  infotainmentTab: 'music',
  cockpitDashFocus: false,
  youtubeVideoId: null,
  youtubeVideoTitle: '',
  youtubePlaying: false,
  youtubeMuted: false,
  youtubeMinimized: false,
  rearCamAutoReverse: true,
  prevCameraBeforeReverse: null,
  controllerRoomCode: null,
  controllerConnected: false,
  controllerDeviceName: null,
  bluetoothGamepadName: null,
  hudCollapsed: false,
  activePanel: 'none',
  touchControlsOverride: 'auto',

  odometerKm: 0,
  moneyInr: STARTING_MONEY_INR,
  discoveredLandmarks: ['village-square'],
  recentDiscovery: null,
  recoverySignal: 0,
  hardResetSignal: 0,
  refuelSignal: 0,
  repairSignal: 0,
  serviceCommand: null,
  serviceZoneHint: 'none',
  spawnOverride: null,
  hydratedVehicleCondition: null,

  career: createDefaultCareerState(),
  nearestSignal: null,
  recentTrafficFine: null,
  nearbyToll: null,
  tollBarriersOpen: { 'toll-nh-west': false, 'toll-nh-east': false },
  lastTollReceipt: null,
  nearAtmZone: false,
  recentEarningsSummary: null,
  recentMissionNotice: null,

  economyConfig: { ...DEFAULT_ECONOMY_CONFIG },
  leftWindowTarget: 0,
  rightWindowTarget: 0,
  leftWindowOpen: 0,
  rightWindowOpen: 0,
  phoneState: 'stowed',
  phoneMode: 'home',
  phoneScanProgress: 0,
  detectedQrBoard: null,
  paidTollPassReceipts: {},
  driverHandAction: { type: 'none', ts: 0 },
  safeDrivePhoneBlocked: false,

  keralaWorldOrigin: { x: 0, z: 0, elevationBaseOffsetM: 0 },
  keralaGeoTelemetry: {
    lat: MUD01_ORIGIN_LAT,
    lon: MUD01_ORIGIN_LON,
    worldX: 0,
    worldZ: 18,
    districtId: 'kozhikode',
    districtName: 'Kozhikode',
    biomeLabel: 'Malabar Foothills & Laterite Midlands',
    roadLabel: 'MUD-01 Village Valley',
    elevationAslM: 86,
    insideMud01: true,
    loadedPhysicsChunks: 0,
  },
  discoveredDistricts: ['kozhikode'],
  activeKeralaRoute: null,
  keralaDeployCommand: null,

  telemetry: INITIAL_TELEMETRY,

  setPhysicsReady: (ready) => set({ isPhysicsReady: ready }),
  setTimeOfDay: (hour) =>
    set((s) => {
      const normalized = ((hour % 24) + 24) % 24;
      const autoLights = !s.manualHeadlightOverride
        ? normalized < 6.3 || normalized > 18.2
        : s.headlightsOn;
      return { timeOfDay: normalized, headlightsOn: autoLights };
    }),
  setAutoTimeCycle: (enabled) => set({ autoTimeCycle: enabled }),
  setTimeScale: (scale) =>
    set({ timeScale: Math.max(0.25, Math.min(10, Number.isFinite(scale) ? scale : 1)) }),
  setWeather: (rawWeather) =>
    set((s) => {
      const weather = normalizeWeatherType(rawWeather);
      const rainy = isRainyWeather(weather);
      const autoWiper: WiperMode =
        weather === 'thunderstorm'
          ? 3
          : weather === 'heavy_rain'
            ? 2
            : weather === 'light_rain'
              ? 1
              : s.wiperMode;
      const autoLights =
        !s.manualHeadlightOverride &&
        (weather === 'thunderstorm' || weather === 'heavy_rain' || weather === 'mountain_mist')
          ? true
          : !s.manualHeadlightOverride
            ? s.timeOfDay < 6.3 || s.timeOfDay > 18.2
            : s.headlightsOn;
      return {
        weather,
        wiperMode: rainy && s.wiperMode === 0 ? autoWiper : s.wiperMode,
        headlightsOn: autoLights,
      };
    }),
  setAutoWeatherCycle: (enabled) => set({ autoWeatherCycle: enabled }),
  setCameraMode: (cameraMode) =>
    set({
      cameraMode: normalizeSavedCamera(cameraMode),
      prevCameraBeforeReverse: null,
      cockpitDashFocus: false,
    }),
  cycleCameraMode: () =>
    set((s) => {
      // Standard C toggle cycles cleanly between cockpit & chase (rear_cam has dedicated button + auto-reverse)
      const next: CameraMode = s.cameraMode === 'cockpit' ? 'chase' : 'cockpit';
      return { cameraMode: next, prevCameraBeforeReverse: null, cockpitDashFocus: false };
    }),
  adjustChaseZoom: (delta) =>
    set((s) => ({
      chaseZoom: Math.max(4.8, Math.min(12.5, s.chaseZoom + delta)),
    })),
  setChaseZoom: (dist) => set({ chaseZoom: Math.max(4.8, Math.min(12.5, dist)) }),
  setGraphicsQuality: (graphicsQuality) => set({ graphicsQuality }),
  setDrivetrain: (drivetrain) => set({ drivetrain }),
  cycleDrivetrain: () =>
    set((s) => ({
      drivetrain: s.drivetrain === '2WD' ? '4H' : s.drivetrain === '4H' ? '4L' : '2WD',
    })),
  setTransmissionMode: (transmissionMode) => set({ transmissionMode }),
  toggleTransmissionMode: () =>
    set((s) => ({
      transmissionMode: s.transmissionMode === 'auto' ? 'manual' : 'auto',
    })),
  toggleDiffLock: () => set((s) => ({ diffLock: !s.diffLock })),
  toggleHeadlights: () =>
    set((s) => {
      const nextLights = !s.headlightsOn;
      return {
        headlightsOn: nextLights,
        highBeamOn: nextLights ? s.highBeamOn : false,
        manualHeadlightOverride: true,
      };
    }),
  toggleHighBeam: () =>
    set((s) => {
      const nextHigh = !s.highBeamOn;
      return {
        highBeamOn: nextHigh,
        headlightsOn: nextHigh ? true : s.headlightsOn,
        manualHeadlightOverride: true,
      };
    }),
  setHornActive: (hornActive) => set({ hornActive }),
  setPaused: (isPaused) => set({ isPaused }),
  togglePaused: () => set((s) => ({ isPaused: !s.isPaused })),
  setActiveInputDevice: (activeInputDevice) => set({ activeInputDevice }),
  setNavigationTargetId: (navigationTargetId) => set({ navigationTargetId }),
  updateMobileSettings: (patch) =>
    set((s) => ({
      mobileSettings: { ...s.mobileSettings, ...patch },
    })),
  updateDisplaySettings: (patch) =>
    set((s) => ({
      displaySettings: { ...s.displaySettings, ...patch },
    })),
  setAnalyticsConsent: (analyticsConsent) => set({ analyticsConsent }),
  purchaseAndEquipCosmetic: (itemId, slot, costInr, hornValue) => {
    const state = get();
    const alreadyOwned = state.customization.ownedCosmetics.includes(itemId);
    const cost = alreadyOwned ? 0 : Math.max(0, Math.round(costInr));
    if (!alreadyOwned && state.moneyInr < cost) return false;

    set((s) => {
      const nextOwned = alreadyOwned
        ? s.customization.ownedCosmetics
        : [...s.customization.ownedCosmetics, itemId];
      const nextCustom: VehicleCustomization = {
        ...s.customization,
        ownedCosmetics: nextOwned,
      };
      if (slot === 'paint') nextCustom.paintId = itemId;
      else if (slot === 'decal') nextCustom.decalId = itemId;
      else if (slot === 'rim') nextCustom.rimId = itemId;
      else if (slot === 'interior') nextCustom.interiorThemeId = itemId;
      else if (slot === 'horn' && hornValue) nextCustom.hornId = hornValue;
      else if (slot === 'roofRack') nextCustom.roofRack = true;
      else if (slot === 'bullbarTrim') nextCustom.bullbarTrim = true;
      else if (slot === 'rollCage') nextCustom.rollCage = true;
      else if (slot === 'winchMount') nextCustom.winchMount = true;
      else if (slot === 'mudguards') nextCustom.mudguards = true;

      return {
        moneyInr: s.moneyInr - cost,
        customization: nextCustom,
      };
    });
    return true;
  },
  toggleAccessory: (accessory) =>
    set((s) => ({
      customization: {
        ...s.customization,
        [accessory]: !s.customization[accessory],
      },
    })),
  toggleEngineIgnition: () =>
    set((s) => ({
      engineIgnitionOn: !s.engineIgnitionOn,
    })),
  setEngineIgnition: (on) => set({ engineIgnitionOn: on }),
  setWiperMode: (wiperMode) => set({ wiperMode }),
  cycleWiperMode: () =>
    set((s) => ({
      wiperMode: (((s.wiperMode + 1) % 4) as WiperMode),
    })),
  toggleIndicator: (side) =>
    set((s) => ({
      indicators: s.indicators === side ? 'off' : side,
      driverHandAction: { type: 'indicator', ts: Date.now() },
    })),
  setIndicators: (indicators) =>
    set({
      indicators,
      driverHandAction: { type: 'indicator', ts: Date.now() },
    }),
  toggleInteriorLight: () => set((s) => ({ interiorLightOn: !s.interiorLightOn })),
  toggleDefog: () => set((s) => ({ defogOn: !s.defogOn })),
  toggleSeatBelt: () =>
    set((s) => ({
      seatBeltOn: !s.seatBeltOn,
      driverHandAction: { type: 'seatbelt', ts: Date.now() },
    })),
  setTyrePressureTargetPsi: (psi) =>
    set({ tyrePressureTargetPsi: Math.max(12, Math.min(38, Math.round(psi))) }),
  setWinchMount: (winchMount) => set({ winchMount }),
  setWinchReelIn: (winchReelIn) => set({ winchReelIn }),
  setWinchPayOut: (winchPayOut) => set({ winchPayOut }),
  dispatchWinchCommand: (type) =>
    set((s) => ({
      winchMount:
        type === 'toggle_mount' ? (s.winchMount === 'front' ? 'rear' : 'front') : s.winchMount,
      winchCommand: { id: ++cmdSeq, type },
    })),
  setAudioMuted: (muted) => set({ audioMuted: muted }),
  setAudioVolume: (volume) => set({ audioVolume: Math.max(0, Math.min(1, volume)) }),
  toggleMusicPlay: () =>
    set((s) => {
      const next = !s.musicPlaying;
      return {
        musicPlaying: next,
        youtubePlaying: next ? false : s.youtubePlaying,
      };
    }),
  setMusicPlaying: (musicPlaying) =>
    set((s) => ({
      musicPlaying,
      youtubePlaying: musicPlaying ? false : s.youtubePlaying,
    })),
  nextMusicTrack: (totalTracks) =>
    set((s) => {
      if (totalTracks <= 0) return { musicTrackIndex: 0 };
      if (s.musicRepeat === 'one') return { musicTrackIndex: s.musicTrackIndex };
      if (s.musicShuffle && totalTracks > 1) {
        let next = Math.floor(Math.random() * totalTracks);
        if (next === s.musicTrackIndex) next = (next + 1) % totalTracks;
        return { musicTrackIndex: next };
      }
      return { musicTrackIndex: (s.musicTrackIndex + 1) % totalTracks };
    }),
  prevMusicTrack: (totalTracks) =>
    set((s) => ({
      musicTrackIndex: totalTracks > 0 ? (s.musicTrackIndex - 1 + totalTracks) % totalTracks : 0,
    })),
  selectMusicTrack: (index) =>
    set({ musicTrackIndex: Math.max(0, index), musicPlaying: true, youtubePlaying: false }),
  setMusicVolume: (musicVolume) => set({ musicVolume: Math.max(0, Math.min(1, musicVolume)) }),
  toggleMusicShuffle: () => set((s) => ({ musicShuffle: !s.musicShuffle })),
  cycleMusicRepeat: () =>
    set((s) => ({
      musicRepeat: s.musicRepeat === 'all' ? 'one' : s.musicRepeat === 'one' ? 'off' : 'all',
    })),
  toggleMusicPanel: () => set((s) => ({ musicPanelOpen: !s.musicPanelOpen })),
  setMusicPanelOpen: (musicPanelOpen) => set({ musicPanelOpen }),
  addCustomMusicTracks: (tracks) =>
    set((s) => ({
      customTracks: [...s.customTracks, ...tracks],
      musicTrackIndex: 4 + s.customTracks.length,
      musicPlaying: true,
      youtubePlaying: false,
    })),
  openInfotainment: (tab) =>
    set((s) => ({
      activePanel: 'infotainment',
      infotainmentTab: tab ?? s.infotainmentTab,
      musicPanelOpen: false,
      phoneState: s.activePanel === 'phone' ? 'stowing' : s.phoneState,
    })),
  setInfotainmentTab: (infotainmentTab) => set({ infotainmentTab }),
  setCockpitDashFocus: (cockpitDashFocus) => set({ cockpitDashFocus }),
  toggleCockpitDashFocus: () => set((s) => ({ cockpitDashFocus: !s.cockpitDashFocus })),
  setYoutubeVideo: (videoId, title) =>
    set((s) => ({
      youtubeVideoId: videoId,
      youtubeVideoTitle: title ?? (videoId ? s.youtubeVideoTitle : ''),
      youtubePlaying: Boolean(videoId),
      infotainmentTab: videoId ? 'youtube' : s.infotainmentTab,
      // Pause built-in FM stereo when starting YouTube playback so audio never clashes
      musicPlaying: videoId ? false : s.musicPlaying,
    })),
  setYoutubePlaying: (youtubePlaying) =>
    set((s) => ({
      youtubePlaying: Boolean(youtubePlaying && s.youtubeVideoId),
      musicPlaying: youtubePlaying && s.youtubeVideoId ? false : s.musicPlaying,
    })),
  setYoutubeMuted: (youtubeMuted) => set({ youtubeMuted }),
  setYoutubeMinimized: (youtubeMinimized) => set({ youtubeMinimized }),
  toggleRearCamera: () =>
    set((s) => {
      if (s.cameraMode === 'rear_cam') {
        const restore = s.prevCameraBeforeReverse && s.prevCameraBeforeReverse !== 'rear_cam'
          ? s.prevCameraBeforeReverse
          : 'cockpit';
        return { cameraMode: restore, prevCameraBeforeReverse: null };
      }
      return {
        cameraMode: 'rear_cam',
        prevCameraBeforeReverse: s.cameraMode,
      };
    }),
  setRearCamAutoReverse: (rearCamAutoReverse) => set({ rearCamAutoReverse }),
  engageAutoReverseCamera: () =>
    set((s) => {
      if (!s.rearCamAutoReverse || s.cameraMode === 'rear_cam') return s;
      return {
        cameraMode: 'rear_cam',
        prevCameraBeforeReverse: s.cameraMode,
      };
    }),
  restoreCameraAfterReverse: () =>
    set((s) => {
      if (s.cameraMode !== 'rear_cam' || !s.prevCameraBeforeReverse) return s;
      return {
        cameraMode: s.prevCameraBeforeReverse,
        prevCameraBeforeReverse: null,
      };
    }),
  setControllerStatus: (status) =>
    set((s) => ({
      controllerRoomCode:
        status.roomCode !== undefined ? status.roomCode : s.controllerRoomCode,
      controllerConnected:
        status.connected !== undefined ? status.connected : s.controllerConnected,
      controllerDeviceName:
        status.deviceName !== undefined ? status.deviceName : s.controllerDeviceName,
    })),
  setBluetoothGamepadName: (bluetoothGamepadName) => set({ bluetoothGamepadName }),
  setHudCollapsed: (collapsed) => set({ hudCollapsed: collapsed }),
  togglePanel: (panel) =>
    set((s) => {
      const opening = s.activePanel !== panel;
      if (panel === 'phone') {
        if (opening) {
          return {
            activePanel: 'phone',
            phoneState: s.phoneState === 'active' ? 'active' : 'drawing',
            phoneMode: s.nearbyToll && !s.tollBarriersOpen[s.nearbyToll.plazaId] ? 'qr_scanner' : 'home',
          };
        }
        return {
          activePanel: 'none',
          phoneState: s.phoneState === 'stowed' ? 'stowed' : 'stowing',
          phoneScanProgress: 0,
        };
      }
      return {
        activePanel: opening ? panel : 'none',
        phoneState: s.activePanel === 'phone' ? 'stowing' : s.phoneState,
      };
    }),
  openPanel: (activePanel) =>
    set((s) => ({
      activePanel,
      phoneState:
        activePanel === 'phone'
          ? s.phoneState === 'active'
            ? 'active'
            : 'drawing'
          : s.activePanel === 'phone'
            ? 'stowing'
            : s.phoneState,
    })),
  closePanels: () =>
    set((s) => ({
      activePanel: 'none',
      musicPanelOpen: false,
      phoneState: s.phoneState === 'stowed' ? 'stowed' : 'stowing',
      phoneScanProgress: 0,
    })),
  setTouchControlsOverride: (mode) => set({ touchControlsOverride: mode }),
  setServiceZoneHint: (serviceZoneHint) => set({ serviceZoneHint }),
  triggerRecovery: () => set((s) => ({ recoverySignal: s.recoverySignal + 1, engineIgnitionOn: true })),
  triggerHardResetToVillage: () =>
    set((s) => ({ hardResetSignal: s.hardResetSignal + 1, engineIgnitionOn: true })),
  triggerRefuelAndRepair: () =>
    set((s) => ({
      refuelSignal: s.refuelSignal + 1,
      repairSignal: s.repairSignal + 1,
      engineIgnitionOn: true,
    })),
  triggerRefuelOnly: () =>
    set((s) => ({ refuelSignal: s.refuelSignal + 1, engineIgnitionOn: true })),
  triggerRepairOnly: () =>
    set((s) => ({ repairSignal: s.repairSignal + 1, engineIgnitionOn: true })),
  purchaseFuel: (liters, totalCostInr) => {
    const cost = Math.max(0, Math.round(totalCostInr));
    if (liters <= 0.05 || get().moneyInr < cost) return false;
    set((s) => {
      const nextBalance = Math.max(0, s.moneyInr - cost);
      const now = Date.now();
      const ledgerEntry: WalletLedgerEntry = {
        id: `led-${now}-${++cmdSeq}`,
        kind: 'service',
        label: `Diesel Refuel (${liters.toFixed(1)} L)`,
        amountInr: -cost,
        balanceAfterInr: nextBalance,
        timestamp: now,
      };
      return {
        moneyInr: nextBalance,
        serviceCommand: { id: ++cmdSeq, type: 'refuel_liters', liters },
        engineIgnitionOn: true,
        career: {
          ...s.career,
          activeMission: s.career.activeMission
            ? {
                ...s.career.activeMission,
                fuelSpentInr: (s.career.activeMission.fuelSpentInr ?? 0) + cost,
              }
            : null,
          walletLedger: cost > 0 ? [ledgerEntry, ...s.career.walletLedger].slice(0, 100) : s.career.walletLedger,
        },
      };
    });
    return true;
  },
  purchaseRepair: (component, totalCostInr) => {
    const cost = Math.max(0, Math.round(totalCostInr));
    if (get().moneyInr < cost) return false;
    set((s) => {
      const nextBalance = Math.max(0, s.moneyInr - cost);
      const ledgerEntry: WalletLedgerEntry = {
        id: `led-${Date.now()}-${++cmdSeq}`,
        kind: 'service',
        label: `Repair: ${component}`,
        amountInr: -cost,
        balanceAfterInr: nextBalance,
        timestamp: Date.now(),
      };
      return {
        moneyInr: nextBalance,
        serviceCommand: { id: ++cmdSeq, type: 'repair_component', component },
        engineIgnitionOn: true,
        career: {
          ...s.career,
          activeMission: s.career.activeMission
            ? {
                ...s.career.activeMission,
                repairsSpentInr: s.career.activeMission.repairsSpentInr + cost,
              }
            : null,
          walletLedger: [ledgerEntry, ...s.career.walletLedger].slice(0, 100),
        },
      };
    });
    return true;
  },
  purchaseOneClickService: (totalCostInr, refuelToFull = true) => {
    const s = get();
    const quoted = Math.max(0, Math.round(totalCostInr));
    const canAffordFull = s.moneyInr >= quoted;
    const paidInr = canAffordFull ? quoted : Math.max(0, Math.floor(s.moneyInr));
    const emergencyAssisted = !canAffordFull && quoted > 0;
    const nextBalance = Math.max(0, s.moneyInr - paidInr);
    const now = Date.now();
    const ledgerEntry: WalletLedgerEntry = {
      id: `led-${now}-${++cmdSeq}`,
      kind: 'service',
      label: emergencyAssisted
        ? '1-Click Roadside Service (Emergency Assist)'
        : refuelToFull
          ? '1-Click Complete Vehicle Service & Fuel'
          : '1-Click Complete Vehicle Repair',
      amountInr: -paidInr,
      balanceAfterInr: nextBalance,
      timestamp: now,
    };
    set((prev) => ({
      moneyInr: nextBalance,
      engineIgnitionOn: true,
      transmissionMode: 'auto',
      hydratedVehicleCondition: null,
      serviceCommand: { id: ++cmdSeq, type: 'full_service', refuelToFull },
      career: {
        ...prev.career,
        activeMission: prev.career.activeMission
          ? {
              ...prev.career.activeMission,
              repairsSpentInr: prev.career.activeMission.repairsSpentInr + paidInr,
            }
          : null,
        walletLedger:
          paidInr > 0
            ? [ledgerEntry, ...prev.career.walletLedger].slice(0, 100)
            : prev.career.walletLedger,
      },
      recentMissionNotice: {
        title: emergencyAssisted
          ? 'Roadside Service Complete'
          : `Vehicle Serviced (−₹${paidInr.toLocaleString('en-IN')})`,
        detail: refuelToFull
          ? '100% engine, tyres, brakes & full tank restored. Ready to drive!'
          : '100% mechanical repair & engine restart complete. Ready to drive!',
        tone: 'success',
        ts: now,
      },
    }));
    return { ok: true, paidInr, emergencyAssisted };
  },
  clearHydratedVehicleCondition: () => set({ hydratedVehicleCondition: null }),
  requestFreeWash: () =>
    set({
      serviceCommand: { id: ++cmdSeq, type: 'wash_only' },
    }),
  spendMoney: (amountInr) => {
    const cost = Math.max(0, Math.round(amountInr));
    if (get().moneyInr < cost) return false;
    set((s) => ({ moneyInr: s.moneyInr - cost }));
    return true;
  },
  addMoney: (amountInr) =>
    set((s) => ({ moneyInr: Math.max(0, Math.round(s.moneyInr + amountInr)) })),
  addOdometerKm: (deltaKm) =>
    set((s) => {
      const nextOdo = s.odometerKm + deltaKm;
      // Modest honest driving stipend: ₹120 per completed km explored off-road
      const prevKmInt = Math.floor(s.odometerKm);
      const nextKmInt = Math.floor(nextOdo);
      const bonus = nextKmInt > prevKmInt ? (nextKmInt - prevKmInt) * 120 : 0;
      return {
        odometerKm: nextOdo,
        moneyInr: s.moneyInr + bonus,
      };
    }),
  markLandmarkDiscovered: (landmark) =>
    set((s) => {
      if (s.discoveredLandmarks.includes(landmark.id)) return s;
      return {
        discoveredLandmarks: [...s.discoveredLandmarks, landmark.id],
        recentDiscovery: landmark,
        // Discovery bonus ₹1,500 per new MUD-01 landmark
        moneyInr: s.moneyInr + 1500,
      };
    }),
  clearRecentDiscovery: () => set({ recentDiscovery: null }),
  updateTelemetry: (telemetry) => set({ telemetry }),

  selectVehicle: (vehicleId) => {
    const state = get();
    const cfg = getVehicleConfigById(vehicleId);
    const owned =
      cfg.priceInr === 0 ||
      STARTER_UNLOCKED_VEHICLE_IDS.includes(cfg.id) ||
      state.career.unlockedVehicles.includes(cfg.id);
    if (!owned) return false;
    set((s) => ({
      activeVehicleId: cfg.id,
      career: s.career.unlockedVehicles.includes(cfg.id)
        ? s.career
        : {
            ...s.career,
            unlockedVehicles: [...s.career.unlockedVehicles, cfg.id],
          },
      spawnOverride: {
        position: [s.telemetry.position[0], s.telemetry.position[1] + 0.6, s.telemetry.position[2]],
        yaw: (-s.telemetry.headingDeg * Math.PI) / 180,
      },
      recentMissionNotice: {
        title: `Vehicle Selected: ${cfg.name}`,
        detail: `${cfg.massKg} kg · ${cfg.peakTorqueNm} Nm · Toll ₹${cfg.tollFeeInr}`,
        tone: 'info',
        ts: Date.now(),
      },
    }));
    return true;
  },

  purchaseVehicle: (vehicleId) => {
    const state = get();
    const cfg = getVehicleConfigById(vehicleId);
    if (state.career.unlockedVehicles.includes(cfg.id)) {
      state.selectVehicle(cfg.id);
      return { ok: true };
    }
    if (state.career.level < cfg.requiredLevel) {
      return { ok: false, reason: `Requires Driver Level ${cfg.requiredLevel}.` };
    }
    if (state.moneyInr < cfg.priceInr) {
      return { ok: false, reason: `Need ₹${cfg.priceInr.toLocaleString('en-IN')} to purchase.` };
    }
    const nextBalance = state.moneyInr - cfg.priceInr;
    const ledgerEntry: WalletLedgerEntry = {
      id: `led-${Date.now()}-${++cmdSeq}`,
      kind: 'vehicle_purchase',
      label: `Purchased ${cfg.name}`,
      amountInr: -cfg.priceInr,
      balanceAfterInr: nextBalance,
      timestamp: Date.now(),
    };
    set((s) => ({
      moneyInr: nextBalance,
      activeVehicleId: cfg.id,
      spawnOverride: {
        position: [s.telemetry.position[0], s.telemetry.position[1] + 0.6, s.telemetry.position[2]],
        yaw: (-s.telemetry.headingDeg * Math.PI) / 180,
      },
      career: {
        ...s.career,
        unlockedVehicles: [...s.career.unlockedVehicles, cfg.id],
        walletLedger: [ledgerEntry, ...s.career.walletLedger].slice(0, 100),
      },
      recentMissionNotice: {
        title: `Unlocked ${cfg.name}`,
        detail: `Now driving ${cfg.name} (${cfg.cargoCapacityKg} kg capacity).`,
        tone: 'success',
        ts: Date.now(),
      },
    }));
    return { ok: true };
  },

  startMission: (missionId) => {
    const mission = getMissionById(missionId);
    if (!mission) return { ok: false, reason: 'Mission not found.' };
    const state = get();
    if (state.career.level < mission.requiredLevel) {
      return { ok: false, reason: `Requires Driver Level ${mission.requiredLevel}.` };
    }
    set((s) => ({
      activePanel: 'none',
      navigationTargetId: null,
      career: {
        ...s.career,
        activeMission: {
          missionId: mission.id,
          phase: 'to_pickup',
          startedAtMs: Date.now(),
          elapsedSec: 0,
          cargoLoaded: false,
          cargoConditionPct: 100,
          mudTraversedMeters: 0,
          tollsPaidCount: 0,
          tollsPaidInr: 0,
          finesIncurredInr: 0,
          repairsSpentInr: 0,
        },
      },
      recentMissionNotice: {
        title: `Contract Accepted: ${mission.title}`,
        detail: `Drive to ${mission.pickup.name} to load ${mission.cargoWeightKg} kg cargo.`,
        tone: 'info',
        ts: Date.now(),
      },
    }));
    return { ok: true };
  },

  markActiveMissionLoaded: () =>
    set((s) => {
      const active = s.career.activeMission;
      if (!active || active.cargoLoaded) return s;
      const mission = getMissionById(active.missionId);
      return {
        career: {
          ...s.career,
          activeMission: {
            ...active,
            phase: 'to_delivery',
            cargoLoaded: true,
          },
        },
        recentMissionNotice: mission
          ? {
              title: `Cargo Loaded (${mission.cargoWeightKg} kg)`,
              detail: `Deliver to ${mission.delivery.name} via ${mission.muddySectionName}.`,
              tone: 'success',
              ts: Date.now(),
            }
          : s.recentMissionNotice,
      };
    }),

  updateActiveMissionProgress: (deltaSec, deltaMudM, cargoConditionPct) =>
    set((s) => {
      const active = s.career.activeMission;
      if (!active) return s;
      return {
        career: {
          ...s.career,
          activeMission: {
            ...active,
            elapsedSec: active.elapsedSec + deltaSec,
            mudTraversedMeters: active.mudTraversedMeters + deltaMudM,
            cargoConditionPct: Math.round(cargoConditionPct),
          },
        },
      };
    }),

  completeActiveMission: () => {
    const s = get();
    const active = s.career.activeMission;
    if (!active || !active.cargoLoaded) return null;
    const mission = getMissionById(active.missionId);
    if (!mission) return null;

    const eco = getActiveEconomyConfig();
    const scaledBaseReward = Math.round(mission.baseRewardInr * eco.missionRewardMultiplier);
    const remainingRatio = Math.max(0, (mission.timeLimitSec - active.elapsedSec) / mission.timeLimitSec);
    const timeBonusInr = Math.round(scaledBaseReward * 0.25 * remainingRatio);
    const condFactor = Math.max(0, active.cargoConditionPct) / 100;
    const cargoConditionBonusInr = Math.round(scaledBaseReward * 0.2 * condFactor);
    const cargoPenalty = active.cargoConditionPct < 60 ? Math.round((60 - active.cargoConditionPct) * 28) : 0;

    // Payout added to wallet now (fines, tolls, fuel & repairs were already paid live; shown transparently in breakdown)
    const grossPayoutInr = Math.max(500, scaledBaseReward + timeBonusInr + cargoConditionBonusInr - cargoPenalty);
    const fuelSpentInr = active.fuelSpentInr ?? 0;
    const finalNetEarningsInr =
      grossPayoutInr - active.finesIncurredInr - active.tollsPaidInr - fuelSpentInr - active.repairsSpentInr;

    const xpEarned = Math.round(mission.xpReward * (0.65 + 0.35 * condFactor));
    const repEarned = Math.max(1, Math.round(mission.reputationReward * condFactor) - (active.finesIncurredInr > 0 ? 3 : 0));

    const breakdown: MissionEarningsBreakdown = {
      missionId: mission.id,
      missionTitle: mission.title,
      baseRewardInr: scaledBaseReward,
      timeBonusInr,
      cargoConditionBonusInr: cargoConditionBonusInr - cargoPenalty,
      trafficFinesInr: active.finesIncurredInr,
      tollExpensesInr: active.tollsPaidInr,
      fuelExpensesInr: fuelSpentInr,
      repairExpensesInr: active.repairsSpentInr,
      finalNetEarningsInr,
      xpEarned,
      reputationEarned: repEarned,
      cargoConditionPct: active.cargoConditionPct,
      elapsedSec: Math.round(active.elapsedSec),
      mudTraversed: active.mudTraversedMeters >= 4,
      completedAt: Date.now(),
    };

    const nextBalance = s.moneyInr + grossPayoutInr;
    const nextXp = s.career.xp + xpEarned;
    const nextLevel = getLevelFromXp(nextXp);
    const ledgerEntry: WalletLedgerEntry = {
      id: `led-${Date.now()}-${++cmdSeq}`,
      kind: 'mission_reward',
      label: `Delivery: ${mission.title}`,
      amountInr: grossPayoutInr,
      balanceAfterInr: nextBalance,
      timestamp: Date.now(),
    };

    set({
      moneyInr: nextBalance,
      recentEarningsSummary: breakdown,
      career: {
        ...s.career,
        xp: nextXp,
        level: nextLevel,
        reputation: Math.max(0, Math.min(100, s.career.reputation + repEarned)),
        completedMissionIds: Array.from(new Set([...s.career.completedMissionIds, mission.id])),
        activeMission: null,
        deliveryRecords: [breakdown, ...s.career.deliveryRecords].slice(0, 60),
        walletLedger: [ledgerEntry, ...s.career.walletLedger].slice(0, 100),
      },
    });
    return breakdown;
  },

  abandonActiveMission: () =>
    set((s) => ({
      career: {
        ...s.career,
        activeMission: null,
      },
      recentMissionNotice: {
        title: 'Contract Abandoned',
        detail: 'Cargo unloaded. You can select another contract anytime.',
        tone: 'warn',
        ts: Date.now(),
      },
    })),

  dismissEarningsSummary: () => set({ recentEarningsSummary: null }),
  clearMissionNotice: () => set({ recentMissionNotice: null }),

  setNearestSignal: (nearestSignal) => set({ nearestSignal }),

  issueTrafficFine: (signalId, intersectionName, amountInr) =>
    set((s) => {
      const fine = Math.max(0, Math.round(amountInr));
      const nextBalance = Math.max(0, s.moneyInr - fine);
      const now = Date.now();
      const fineRec: TrafficFineRecord = {
        id: `fine-${now}-${++cmdSeq}`,
        signalId,
        intersectionName,
        reason: 'Red Light Violation',
        amountInr: fine,
        balanceAfterInr: nextBalance,
        timestamp: now,
      };
      const ledgerEntry: WalletLedgerEntry = {
        id: `led-${now}-${++cmdSeq}`,
        kind: 'fine',
        label: `Red Light Fine · ${intersectionName}`,
        amountInr: -fine,
        balanceAfterInr: nextBalance,
        timestamp: now,
      };
      return {
        moneyInr: nextBalance,
        recentTrafficFine: { intersectionName, amountInr: fine, ts: now },
        career: {
          ...s.career,
          reputation: Math.max(0, s.career.reputation - 4),
          activeMission: s.career.activeMission
            ? {
                ...s.career.activeMission,
                finesIncurredInr: s.career.activeMission.finesIncurredInr + fine,
              }
            : null,
          trafficFines: [fineRec, ...s.career.trafficFines].slice(0, 60),
          walletLedger: [ledgerEntry, ...s.career.walletLedger].slice(0, 100),
        },
      };
    }),

  clearRecentTrafficFine: () => set({ recentTrafficFine: null }),

  setNearbyToll: (nearbyToll) => set({ nearbyToll }),

  setTollBarrierOpen: (plazaId, open) =>
    set((s) => {
      if (Boolean(s.tollBarriersOpen[plazaId]) === open) return s;
      const nextPaid = { ...s.paidTollPassReceipts };
      if (!open) {
        delete nextPaid[plazaId];
      }
      return {
        tollBarriersOpen: {
          ...s.tollBarriersOpen,
          [plazaId]: open,
        },
        paidTollPassReceipts: nextPaid,
      };
    }),

  payActiveTollWithMudPay: () => {
    const s = get();
    const toll = s.nearbyToll;
    if (!toll) return { ok: false, reason: 'no_toll' };
    if (s.tollBarriersOpen[toll.plazaId]) return { ok: false, reason: 'already_open' };
    if (s.moneyInr < toll.feeInr) {
      return { ok: false, reason: 'insufficient_balance', requiredInr: toll.feeInr };
    }

    const cfg = getVehicleConfigById(s.activeVehicleId);
    const now = Date.now();
    const nextBalance = s.moneyInr - toll.feeInr;
    const receiptNo = `MP-${String(now).slice(-6)}-${Math.floor(100 + Math.random() * 899)}`;
    const receipt: TollTransactionRecord = {
      id: `toll-${now}-${++cmdSeq}`,
      receiptNo,
      plazaId: toll.plazaId,
      plazaName: toll.plazaName,
      vehicleId: cfg.id,
      vehicleCategory: cfg.category,
      amountInr: toll.feeInr,
      balanceAfterInr: nextBalance,
      timestamp: now,
    };
    const ledgerEntry: WalletLedgerEntry = {
      id: `led-${now}-${++cmdSeq}`,
      kind: 'toll',
      label: `Toll · ${toll.plazaName}`,
      amountInr: -toll.feeInr,
      balanceAfterInr: nextBalance,
      receiptNo,
      timestamp: now,
    };

    set({
      moneyInr: nextBalance,
      lastTollReceipt: receipt,
      tollBarriersOpen: {
        ...s.tollBarriersOpen,
        [toll.plazaId]: true,
      },
      nearbyToll: { ...toll, barrierOpen: true },
      career: {
        ...s.career,
        activeMission: s.career.activeMission
          ? {
              ...s.career.activeMission,
              tollsPaidCount: s.career.activeMission.tollsPaidCount + 1,
              tollsPaidInr: s.career.activeMission.tollsPaidInr + toll.feeInr,
            }
          : null,
        tollTransactions: [receipt, ...s.career.tollTransactions].slice(0, 60),
        walletLedger: [ledgerEntry, ...s.career.walletLedger].slice(0, 100),
      },
    });
    return { ok: true, receipt };
  },

  setNearAtmZone: (nearAtmZone) => set({ nearAtmZone }),

  withdrawAtmDriverAdvance: () => {
    const s = get();
    const now = Date.now();
    const cooldownMs = 90_000;
    if (s.moneyInr >= 2500 && now - s.career.atmLastGrantAt < cooldownMs) {
      return {
        ok: false,
        reason: 'Wallet already has sufficient funds. Wait 90s between ATM advances.',
      };
    }
    const amountInr = 1500;
    const nextBalance = s.moneyInr + amountInr;
    const ledgerEntry: WalletLedgerEntry = {
      id: `led-${now}-${++cmdSeq}`,
      kind: 'atm_withdrawal',
      label: 'Kerala Grameen ATM Driver Advance',
      amountInr,
      balanceAfterInr: nextBalance,
      timestamp: now,
    };
    set({
      moneyInr: nextBalance,
      career: {
        ...s.career,
        atmLastGrantAt: now,
        walletLedger: [ledgerEntry, ...s.career.walletLedger].slice(0, 100),
      },
      recentMissionNotice: {
        title: 'ATM Cash Withdrawn (+₹1,500)',
        detail: `New MudPay wallet balance: ₹${nextBalance.toLocaleString('en-IN')}.`,
        tone: 'success',
        ts: now,
      },
    });
    return { ok: true, amountInr };
  },

  // === PHASE 15 ACTIONS ===

  setEconomyConfig: (patch) => {
    const updated = setActiveEconomyConfig(patch);
    set({ economyConfig: updated });
  },

  toggleLeftWindow: () =>
    set((s) => ({
      leftWindowTarget: s.leftWindowTarget > 0.5 ? 0 : 1,
      driverHandAction: { type: 'window', ts: Date.now() },
    })),

  toggleRightWindow: () =>
    set((s) => ({
      rightWindowTarget: s.rightWindowTarget > 0.5 ? 0 : 1,
      driverHandAction: { type: 'window', ts: Date.now() },
    })),

  setRightWindowTarget: (target) =>
    set((s) =>
      s.rightWindowTarget === target
        ? s
        : {
            rightWindowTarget: target,
            driverHandAction: { type: 'window', ts: Date.now() },
          }
    ),

  setWindowPositions: (leftOpen, rightOpen) =>
    set((s) => {
      if (
        Math.abs(s.leftWindowOpen - leftOpen) < 0.002 &&
        Math.abs(s.rightWindowOpen - rightOpen) < 0.002
      ) {
        return s;
      }
      return { leftWindowOpen: leftOpen, rightWindowOpen: rightOpen };
    }),

  openDriverPhone: (mode) =>
    set((s) => {
      const nextMode: DriverPhoneMode =
        mode ?? (s.nearbyToll && !s.tollBarriersOpen[s.nearbyToll.plazaId] ? 'qr_scanner' : 'home');
      // Auto-open driver right window when launching QR scanner at a toll plaza
      const autoOpenWindow =
        nextMode === 'qr_scanner' && Boolean(s.nearbyToll || s.detectedQrBoard) ? 1 : s.rightWindowTarget;
      return {
        activePanel: 'phone',
        phoneState: s.phoneState === 'active' ? 'active' : 'drawing',
        phoneMode: nextMode,
        rightWindowTarget: autoOpenWindow as 0 | 1,
      };
    }),

  closeDriverPhone: () =>
    set((s) => ({
      activePanel: s.activePanel === 'phone' ? 'none' : s.activePanel,
      phoneState: s.phoneState === 'stowed' ? 'stowed' : 'stowing',
      phoneScanProgress: 0,
    })),

  setPhoneState: (phoneState) =>
    set((s) => (s.phoneState === phoneState ? s : { phoneState })),

  setPhoneMode: (phoneMode) =>
    set((s) => ({
      phoneMode,
      phoneScanProgress: phoneMode === 'qr_scanner' ? s.phoneScanProgress : 0,
      rightWindowTarget:
        phoneMode === 'qr_scanner' && (s.nearbyToll || s.detectedQrBoard)
          ? 1
          : s.rightWindowTarget,
    })),

  setQrScanState: (detectedQrBoard, phoneScanProgress, safeDrivePhoneBlocked = false) =>
    set({
      detectedQrBoard,
      phoneScanProgress,
      safeDrivePhoneBlocked,
    }),

  triggerDriverHandAction: (type) =>
    set({
      driverHandAction: { type, ts: Date.now() },
    }),

  confirmQrTollPayment: (qrCode, plazaId) => {
    const s = get();
    const detected = s.detectedQrBoard;
    if (!detected) {
      return { ok: false, reason: 'no_qr_detected' };
    }
    if (detected.plazaId !== plazaId || detected.qrCode !== qrCode) {
      return { ok: false, reason: 'qr_mismatch' };
    }
    if (!detected.vehicleStopped || s.telemetry.speedKmh > 8.5) {
      return { ok: false, reason: 'not_stopped' };
    }
    const cfg = getVehicleConfigById(s.activeVehicleId);
    const isOpenCab = cfg.category === 'tractor';
    if (!isOpenCab && s.rightWindowOpen < 0.55) {
      return { ok: false, reason: 'window_closed' };
    }
    // Duplicate deduction prevention: block if barrier already open or pass already settled
    if (s.tollBarriersOpen[plazaId] || s.paidTollPassReceipts[plazaId]) {
      return { ok: false, reason: 'already_paid' };
    }

    const feeInr = getTollTariffForCategory(cfg.category);
    if (s.moneyInr < feeInr) {
      return { ok: false, reason: 'insufficient_balance', requiredInr: feeInr };
    }

    const now = Date.now();
    const nextBalance = s.moneyInr - feeInr;
    const receiptNo = `MUD-QR-${String(now).slice(-6)}-${Math.floor(100 + Math.random() * 899)}`;
    const receipt: TollTransactionRecord = {
      id: `toll-${now}-${++cmdSeq}`,
      receiptNo,
      plazaId: detected.plazaId,
      plazaName: detected.plazaName,
      vehicleId: cfg.id,
      vehicleCategory: cfg.category,
      amountInr: feeInr,
      balanceAfterInr: nextBalance,
      timestamp: now,
    };
    const ledgerEntry: WalletLedgerEntry = {
      id: `led-${now}-${++cmdSeq}`,
      kind: 'toll',
      label: `QR Toll · ${detected.plazaName} (${receiptNo})`,
      amountInr: -feeInr,
      balanceAfterInr: nextBalance,
      receiptNo,
      timestamp: now,
    };

    set({
      moneyInr: nextBalance,
      lastTollReceipt: receipt,
      phoneMode: 'receipt',
      phoneScanProgress: 100,
      tollBarriersOpen: {
        ...s.tollBarriersOpen,
        [plazaId]: true,
      },
      paidTollPassReceipts: {
        ...s.paidTollPassReceipts,
        [plazaId]: receiptNo,
      },
      nearbyToll: s.nearbyToll
        ? { ...s.nearbyToll, barrierOpen: true }
        : null,
      detectedQrBoard: {
        ...detected,
        alreadyPaid: true,
        barrierOpen: true,
      },
      career: {
        ...s.career,
        activeMission: s.career.activeMission
          ? {
              ...s.career.activeMission,
              tollsPaidCount: s.career.activeMission.tollsPaidCount + 1,
              tollsPaidInr: s.career.activeMission.tollsPaidInr + feeInr,
            }
          : null,
        tollTransactions: [receipt, ...s.career.tollTransactions].slice(0, 60),
        walletLedger: [ledgerEntry, ...s.career.walletLedger].slice(0, 100),
      },
      recentMissionNotice: {
        title: `QR Toll Paid · ₹${feeInr} (${receiptNo})`,
        detail: `${detected.plazaName} barrier raised. Safe onward drive!`,
        tone: 'success',
        ts: now,
      },
    });
    return { ok: true, receipt };
  },

  // === PHASE 16: PROJECT KERALA ACTIONS ===

  setKeralaWorldOrigin: (origin) =>
    set((s) => {
      if (
        Math.abs(s.keralaWorldOrigin.x - origin.x) < 0.01 &&
        Math.abs(s.keralaWorldOrigin.z - origin.z) < 0.01 &&
        Math.abs(s.keralaWorldOrigin.elevationBaseOffsetM - origin.elevationBaseOffsetM) < 0.01
      ) {
        return s;
      }
      return { keralaWorldOrigin: origin };
    }),

  updateKeralaGeoTelemetry: (geo) =>
    set((s) => {
      const newlyDiscovered =
        geo.districtId && !s.discoveredDistricts.includes(geo.districtId);
      if (!newlyDiscovered) {
        return { keralaGeoTelemetry: geo };
      }
      return {
        keralaGeoTelemetry: geo,
        discoveredDistricts: [...s.discoveredDistricts, geo.districtId],
        recentDiscovery: {
          id: `district-${geo.districtId}`,
          name: `Entered ${geo.districtName} District`,
          description: `${geo.biomeLabel} · Real Kerala Geo-Zone (${geo.elevationAslM}m ASL)`,
        },
        moneyInr: s.moneyInr + 2000,
      };
    }),

  setActiveKeralaRoute: (activeKeralaRoute) => set({ activeKeralaRoute }),

  deployToKeralaLocation: (lat, lon, label, yaw = 0) => {
    const pt = latLonToKeralaWorldXZ(lat, lon);
    set({
      activePanel: 'none',
      isPaused: false,
      keralaDeployCommand: {
        id: ++cmdSeq,
        worldX: pt.x,
        worldZ: pt.z,
        yaw,
        label,
      },
      recentMissionNotice: {
        title: `Deployed: ${label}`,
        detail: `Streaming live Kerala terrain & OSM roads (${lat.toFixed(4)}°N, ${lon.toFixed(4)}°E).`,
        tone: 'info',
        ts: Date.now(),
      },
    });
  },

  deployToMud01Hub: () =>
    set({
      activePanel: 'none',
      isPaused: false,
      keralaDeployCommand: {
        id: ++cmdSeq,
        worldX: 0,
        worldZ: 18,
        yaw: 0,
        label: 'MUD-01 Village Valley (Kozhikode Foothills)',
      },
      recentMissionNotice: {
        title: 'Returned to MUD-01 Village Valley',
        detail: 'Malabar Fuels, Ghats 4x4 Garage, Toll Plazas & all 10 contracts active.',
        tone: 'success',
        ts: Date.now(),
      },
    }),

  hydrateFromStorage: (data) =>
    set((s) => ({
      activeVehicleId: data.vehicleId ? getVehicleConfigById(data.vehicleId).id : 'malabar-4x4-mk1',
      odometerKm: data.odometerKm,
      moneyInr: typeof data.moneyInr === 'number' ? data.moneyInr : STARTING_MONEY_INR,
      discoveredLandmarks: data.discoveredLandmarks,
      discoveredDistricts:
        Array.isArray(data.discoveredDistricts) && data.discoveredDistricts.length > 0
          ? Array.from(new Set(['kozhikode', ...data.discoveredDistricts]))
          : s.discoveredDistricts,
      timeOfDay: data.timeOfDay,
      weather: normalizeWeatherType(data.weather),
      cameraMode: normalizeSavedCamera(data.cameraMode),
      audioMuted: data.audioMuted,
      audioVolume: data.audioVolume,
      autoTimeCycle: data.autoTimeCycle,
      timeScale:
        typeof data.timeScale === 'number' && Number.isFinite(data.timeScale)
          ? Math.max(0.25, Math.min(10, data.timeScale))
          : 1,
      autoWeatherCycle: Boolean(data.autoWeatherCycle),
      touchControlsOverride: data.touchControlsOverride,
      graphicsQuality: normalizeGraphicsQuality(data.graphicsQuality),
      headlightsOn: data.timeOfDay < 6.3 || data.timeOfDay > 18.2,
      tyrePressureTargetPsi: data.vehicleCondition?.tyrePressureTargetPsi ?? 30,
      hydratedVehicleCondition: data.vehicleCondition ?? null,
      career: data.career
        ? {
            ...createDefaultCareerState(),
            ...data.career,
            unlockedVehicles: Array.from(
              new Set([
                ...STARTER_UNLOCKED_VEHICLE_IDS,
                ...(data.career.unlockedVehicles ?? []),
              ])
            ),
          }
        : {
            ...createDefaultCareerState(),
            unlockedVehicles: Array.from(
              new Set([
                ...STARTER_UNLOCKED_VEHICLE_IDS,
                ...createDefaultCareerState().unlockedVehicles,
              ])
            ),
          },
      customization: data.customization
        ? {
            ...DEFAULT_VEHICLE_CUSTOMIZATION,
            ...data.customization,
            ownedCosmetics: Array.from(
              new Set([
                ...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics,
                ...(data.customization.ownedCosmetics ?? []),
              ])
            ),
            perVehicleBuilds: { ...(data.customization.perVehicleBuilds ?? {}) },
          }
        : {
            ...DEFAULT_VEHICLE_CUSTOMIZATION,
            ownedCosmetics: [...DEFAULT_VEHICLE_CUSTOMIZATION.ownedCosmetics],
            perVehicleBuilds: {},
          },
      mobileSettings: data.mobileSettings
        ? { ...DEFAULT_MOBILE_SETTINGS, ...data.mobileSettings }
        : { ...DEFAULT_MOBILE_SETTINGS },
      displaySettings: data.displaySettings
        ? { ...DEFAULT_DISPLAY_SETTINGS, ...data.displaySettings }
        : { ...DEFAULT_DISPLAY_SETTINGS },
      analyticsConsent: data.analyticsConsent ?? 'unset',
      spawnOverride: data.lastPosition
        ? { position: data.lastPosition, yaw: data.lastYaw }
        : null,
    })),

  creditVerifiedOnlineReward: (amountInr, reason) =>
    set((s) => {
      if (!Number.isFinite(amountInr) || amountInr <= 0) return s;
      const cleanAmt = Math.round(amountInr);
      const entry: WalletLedgerEntry = {
        id: `mp-rew-${Date.now()}`,
        kind: 'mission_reward',
        label: reason,
        amountInr: cleanAmt,
        balanceAfterInr: s.moneyInr + cleanAmt,
        timestamp: Date.now(),
      };
      return {
        moneyInr: s.moneyInr + cleanAmt,
        career: {
          ...s.career,
          walletLedger: [entry, ...s.career.walletLedger].slice(0, 60),
        },
      };
    }),
}));


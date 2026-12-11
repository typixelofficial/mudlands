export type SurfaceType =
  | 'asphalt'
  | 'wet_asphalt'
  | 'dry_soil'
  | 'wet_soil'
  | 'gravel'
  | 'sand'
  | 'mud'
  | 'deep_mud'
  | 'rock'
  | 'grass'
  | 'shallow_water'
  | 'deep_water';

export type EngineStatus =
  | 'running'
  | 'idle'
  | 'starting'
  | 'off'
  | 'stalled'
  | 'overheated'
  | 'no_fuel';

export type DrivetrainMode = '2WD' | '4H' | '4L';

export type TransmissionMode = 'auto' | 'manual';

export type CameraMode = 'cockpit' | 'chase' | 'rear_cam';

export type WiperMode = 0 | 1 | 2 | 3; // 0=Off, 1=Int, 2=Slow, 3=Fast

export type IndicatorMode = 'off' | 'left' | 'right' | 'hazard';

export type GraphicsQuality = 'very_low' | 'low' | 'medium' | 'high' | 'ultra';

export type WeatherType =
  | 'clear'
  | 'cloudy'
  | 'light_rain'
  | 'heavy_rain'
  | 'thunderstorm'
  | 'morning_fog'
  | 'mountain_mist';

export type RegionId = 'MUD-01' | 'MUD-02' | 'MUD-03' | 'MUD-04' | 'MUD-05';

export type WheelId = 'FL' | 'FR' | 'RL' | 'RR';

export type WinchMountPoint = 'front' | 'rear';

export type WinchAnchorKind = 'recovery_post' | 'tree' | 'boulder' | 'bridge' | 'vehicle';

export type RepairComponentKey =
  | 'engine'
  | 'transmission'
  | 'radiator'
  | 'brakes'
  | 'body'
  | 'fuelTank'
  | 'headlight_left'
  | 'headlight_right'
  | 'suspension_0'
  | 'suspension_1'
  | 'suspension_2'
  | 'suspension_3'
  | 'tyre_0'
  | 'tyre_1'
  | 'tyre_2'
  | 'tyre_3'
  | 'all';

export type VehicleCategory =
  | 'jeep_4x4'
  | 'classic_car'
  | 'rally_car'
  | 'street_car'
  | 'pickup_truck'
  | 'tractor'
  | 'flatbed_truck'
  | 'recovery_truck'
  | 'log_truck'
  | 'cargo_truck'
  | 'monster_truck'
  | 'offroad_bike'
  | 'adventure_moto';

export type CargoTypeId =
  | 'wooden_logs'
  | 'cement_bags'
  | 'construction_materials'
  | 'agricultural_products'
  | 'fuel_barrels'
  | 'machinery'
  | 'food_supplies';

export type SignalLightColor = 'red' | 'yellow' | 'green';

export type DriverPhoneState = 'stowed' | 'drawing' | 'active' | 'stowing';

export type DriverPhoneMode = 'home' | 'qr_scanner' | 'receipt' | 'history';

export type DriverHandActionType = 'none' | 'handbrake' | 'indicator' | 'window' | 'seatbelt';

export interface DetectedTollQrBoard {
  plazaId: string;
  plazaName: string;
  highwayLabel: string;
  qrCode: string;
  boardSide: 'west_approach' | 'east_approach';
  laneIndex: number;
  distanceM: number;
  alignmentScore: number; // 0..1
  feeInr: number;
  vehicleCategory: VehicleCategory;
  vehicleCategoryLabel: string;
  windowOpenEnough: boolean;
  vehicleStopped: boolean;
  alreadyPaid: boolean;
  barrierOpen: boolean;
  boardWorldPos: [number, number, number];
}

export interface RegionDescriptor {
  id: RegionId;
  name: string;
  subtitle: string;
  description: string;
  status: 'playable' | 'planned';
  worldSize: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawnPoint: [number, number, number];
  spawnYaw: number;
  primarySurfaces: SurfaceType[];
}

export interface Landmark {
  id: string;
  regionId: RegionId;
  name: string;
  description: string;
  x: number;
  z: number;
  radius: number;
  surfaceHint: SurfaceType;
}

export interface TyreConditionState {
  health: number; // 0..100 structural carcass health
  wear: number; // 0..100 tread wear (0 = fresh, 100 = bald)
  pressurePsi: number; // current actual pressure (4..38 PSI)
  punctured: boolean; // true = flat / punctured tyre
}

export interface VehicleComponentHealth {
  engine: number; // 0..100
  transmission: number; // 0..100
  radiator: number; // 0..100
  brakes: number; // 0..100
  body: number; // 0..100
  fuelTank: number; // 0..100
  headlights: {
    left: number; // 0..100
    right: number; // 0..100
  };
  suspension: [number, number, number, number]; // FL, FR, RL, RR (0..100)
  tyres: [TyreConditionState, TyreConditionState, TyreConditionState, TyreConditionState];
}

export interface WinchTelemetry {
  attached: boolean;
  mount: WinchMountPoint;
  anchorId: string | null;
  anchorLabel: string | null;
  anchorKind: WinchAnchorKind | null;
  anchorPos: [number, number, number] | null;
  vehicleAttachPos: [number, number, number];
  cableLengthM: number;
  currentDistM: number;
  maxLengthM: number;
  tensionN: number;
  reeling: boolean;
  payingOut: boolean;
  nearbyAnchorCount: number;
  nearestAnchorLabel: string | null;
  nearestAnchorDistM: number | null;
  nearestAnchorPos: [number, number, number] | null;
}

export interface VehicleWarnings {
  engine: boolean;
  overheat: boolean;
  brake: boolean;
  oil: boolean;
  fuelLeak: boolean;
  tyre: boolean;
  transmission: boolean;
}

export interface WheelTelemetry {
  id: WheelId;
  isGrounded: boolean;
  compression: number; // 0..1 normalized suspension travel
  surface: SurfaceType;
  mudDepth: number; // meters sunk in mud (0..0.38)
  slipRatio: number; // 0..1+ longitudinal slip
  gripFactor: number; // effective traction 0..1
  spinVelocity: number; // rad/s
  tyreHealth: number; // 0..100
  tyreWear: number; // 0..100
  tyrePressurePsi: number; // 4..38 PSI
  punctured: boolean;
  suspensionHealth: number; // 0..100
}

export interface CargoTelemetry {
  loaded: boolean;
  cargoType: CargoTypeId | null;
  cargoWeightKg: number;
  trailerAttached: boolean;
  conditionPct: number; // 0..100
  shiftLateralM: number; // -0.45..+0.45
  shiftLongitudinalM: number; // -0.45..+0.45
  spilledCount: number;
  trailerYawRad: number;
}

export interface VehicleTelemetry {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  engineTorqueNm: number;
  enginePowerKw: number;
  gear: number; // -1 = R, 0 = N, 1..5 = forward (actual engaged transmission gear)
  transmissionMode: TransmissionMode;
  isShifting: boolean;
  shiftFromGear: number;
  shiftTargetGear: number;
  shiftProgress: number; // 0..1 real shift animation/delay phase (1 = settled)
  throttle: number;
  reverse: number;
  brake: number;
  clutch: number; // 0..1 real clutch engagement (driver input + shift cycle)
  steering: number; // -1 (right) .. +1 (left) normalized actual rack angle
  steeringWheelRad: number; // physical steering wheel rotation in radians (synced to rack)
  handbrake: boolean;
  drivetrain: DrivetrainMode;
  diffLock: boolean;
  headlightsOn: boolean;
  leftHeadlightWorking: boolean;
  rightHeadlightWorking: boolean;
  indicators: IndicatorMode;
  indicatorBlinkOn: boolean;
  wiperMode: WiperMode;
  engineStatus: EngineStatus;
  fuelPct: number; // 0..100
  fuelLiters: number;
  fuelCapacityLiters: number;
  fuelLeakRateLps: number;
  fuelBurnLph: number; // live litres per hour
  kmPerLiter: number; // estimated real-time distance per litre (km/L)
  lPer100Km: number; // estimated consumption (L/100km)
  estimatedRangeKm: number; // remaining drivable range on current tank (km)
  engineTempC: number; // engine block temp (°C)
  coolantTempC: number; // radiator coolant loop temp (°C)
  oilTempC: number; // engine oil sump temp (°C)
  oilPressureBar: number; // real simulated oil pressure (bar)
  isOverheating: boolean;
  damagePct: number; // 0..100 overall weighted wear/damage
  components: VehicleComponentHealth;
  warnings: VehicleWarnings;
  winch: WinchTelemetry;
  cargo: CargoTelemetry;
  tyrePressureTargetPsi: number;
  isFlipped: boolean;
  dominantSurface: SurfaceType;
  mudSinkage: number; // 0..1 normalized worst mud sinkage
  waterDepthM: number; // meters of water submerging chassis/tires
  mudSplashLevel: number; // 0..1 mud accumulated on windshield
  pitchDeg: number;
  rollDeg: number;
  headingDeg: number;
  position: [number, number, number];
  wheels: [WheelTelemetry, WheelTelemetry, WheelTelemetry, WheelTelemetry];
}

export interface TollTransactionRecord {
  id: string;
  receiptNo: string;
  plazaId: string;
  plazaName: string;
  vehicleId: string;
  vehicleCategory: VehicleCategory;
  amountInr: number;
  balanceAfterInr: number;
  timestamp: number;
}

export interface TrafficFineRecord {
  id: string;
  signalId: string;
  intersectionName: string;
  reason: string;
  amountInr: number;
  balanceAfterInr: number;
  timestamp: number;
}

export interface WalletLedgerEntry {
  id: string;
  kind: 'toll' | 'fine' | 'mission_reward' | 'atm_withdrawal' | 'vehicle_purchase' | 'service';
  label: string;
  amountInr: number; // positive credit, negative debit
  balanceAfterInr: number;
  receiptNo?: string;
  timestamp: number;
}

export interface MissionEarningsBreakdown {
  missionId: string;
  missionTitle: string;
  baseRewardInr: number;
  timeBonusInr: number;
  cargoConditionBonusInr: number;
  trafficFinesInr: number;
  tollExpensesInr: number;
  fuelExpensesInr?: number;
  repairExpensesInr: number;
  finalNetEarningsInr: number;
  xpEarned: number;
  reputationEarned: number;
  cargoConditionPct: number;
  elapsedSec: number;
  mudTraversed: boolean;
  completedAt: number;
}

export interface ActiveMissionRuntime {
  missionId: string;
  phase: 'to_pickup' | 'to_delivery';
  startedAtMs: number;
  elapsedSec: number;
  cargoLoaded: boolean;
  cargoConditionPct: number;
  mudTraversedMeters: number;
  tollsPaidCount: number;
  tollsPaidInr: number;
  finesIncurredInr: number;
  fuelSpentInr?: number;
  repairsSpentInr: number;
}

export interface PersistedCareerState {
  xp: number;
  level: number;
  reputation: number;
  unlockedVehicles: string[];
  completedMissionIds: string[];
  activeMission: ActiveMissionRuntime | null;
  tollTransactions: TollTransactionRecord[];
  trafficFines: TrafficFineRecord[];
  deliveryRecords: MissionEarningsBreakdown[];
  walletLedger: WalletLedgerEntry[];
  atmLastGrantAt: number;
}

export interface PersistedVehicleCondition {
  fuelLiters: number;
  tyrePressureTargetPsi: number;
  components: VehicleComponentHealth;
}

export interface PersistedPlayerState {
  id: string;
  schemaVersion?: number;
  regionId: RegionId;
  vehicleId: string;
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
  lastPosition: [number, number, number] | null;
  lastYaw: number;
  vehicleCondition?: PersistedVehicleCondition;
  career?: PersistedCareerState;
  customization?: import('./platform').VehicleCustomization;
  mobileSettings?: import('./platform').MobileControlSettings;
  displaySettings?: import('./platform').DisplaySettings;
  analyticsConsent?: import('./platform').AnalyticsConsentStatus;
  settings: {
    timeOfDay: number;
    weather: WeatherType;
    cameraMode: CameraMode;
    audioMuted: boolean;
    audioVolume: number;
    autoTimeCycle: boolean;
    timeScale?: number;
    autoWeatherCycle?: boolean;
    touchControlsOverride: 'auto' | 'on' | 'off';
    graphicsQuality?: GraphicsQuality;
  };
  updatedAt: number;
}

export function createPristineComponents(pressurePsi = 30): VehicleComponentHealth {
  return {
    engine: 100,
    transmission: 100,
    radiator: 100,
    brakes: 100,
    body: 100,
    fuelTank: 100,
    headlights: { left: 100, right: 100 },
    suspension: [100, 100, 100, 100],
    tyres: [
      { health: 100, wear: 0, pressurePsi, punctured: false },
      { health: 100, wear: 0, pressurePsi, punctured: false },
      { health: 100, wear: 0, pressurePsi, punctured: false },
      { health: 100, wear: 0, pressurePsi, punctured: false },
    ],
  };
}

export function createDefaultCareerState(): PersistedCareerState {
  return {
    xp: 0,
    level: 1,
    reputation: 50,
    unlockedVehicles: ['malabar-4x4-mk1'],
    completedMissionIds: [],
    activeMission: null,
    tollTransactions: [],
    trafficFines: [],
    deliveryRecords: [],
    walletLedger: [],
    atmLastGrantAt: 0,
  };
}

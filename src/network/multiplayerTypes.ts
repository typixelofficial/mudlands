/**
 * MUDLANDS – PHASE 17: REAL ONLINE MULTIPLAYER & KERALA CONVOY SYSTEM
 * Shared Client/Server Wire Protocol & Domain Types
 *
 * Strictly zero simulated/fake players. All types map 1:1 to server-validated
 * REST APIs (/api/mp/*, /api/admin/mp/*) and persistent WebSocket frames (/ws/multiplayer).
 */

import type { CargoTypeId, IndicatorMode, RegionId, WeatherType } from '../types/game';

export type RoomVisibility = 'public' | 'private' | 'friends';

export type MultiplayerRegionKey =
  | 'mud01_valley'
  | 'kerala_nh66_coastal'
  | 'kerala_wayanad_ghats'
  | 'kerala_idukki_highrange'
  | 'kerala_all_14_districts';

export interface MultiplayerRegionOption {
  id: MultiplayerRegionKey;
  label: string;
  regionId: RegionId;
  spawnWorldX: number;
  spawnWorldZ: number;
  spawnLat: number;
  spawnLon: number;
  coverageNote: string;
}

export const MULTIPLAYER_REGIONS: MultiplayerRegionOption[] = [
  {
    id: 'mud01_valley',
    label: 'MUD-01 Village Valley (Kozhikode Foothills)',
    regionId: 'MUD-01',
    spawnWorldX: 0,
    spawnWorldZ: 18,
    spawnLat: 11.465,
    spawnLon: 75.945,
    coverageNote: 'Full handcrafted hub: NH-66, SH-17, toll plazas, fuel station, mud trails & 10 cargo depots.',
  },
  {
    id: 'kerala_wayanad_ghats',
    label: 'Wayanad – Thamarassery Ghats (NH-766)',
    regionId: 'MUD-01',
    spawnWorldX: 15210,
    spawnWorldZ: -15870,
    spawnLat: 11.6085,
    spawnLon: 76.0844,
    coverageNote: 'Streamed Copernicus DEM terrain + imported OSM NH-766 road graph around Kalpetta & Lakkidi.',
  },
  {
    id: 'kerala_nh66_coastal',
    label: 'Kochi – Thrissur Corridor (NH-544 / NH-66)',
    regionId: 'MUD-01',
    spawnWorldX: 35160,
    spawnWorldZ: 169600,
    spawnLat: 9.9312,
    spawnLon: 76.2673,
    coverageNote: 'Streamed coastal terrain + imported OSM highway network across Ernakulam & Thrissur.',
  },
  {
    id: 'kerala_idukki_highrange',
    label: 'Idukki High Ranges (Painavu / Munnar)',
    regionId: 'MUD-01',
    spawnWorldX: 109040,
    spawnWorldZ: 178356,
    spawnLat: 9.852,
    spawnLon: 76.9445,
    coverageNote: 'Streamed Western Ghats elevation chunks + imported OSM mountain roads.',
  },
  {
    id: 'kerala_all_14_districts',
    label: 'Open Kerala Free Roam (All 14 Districts)',
    regionId: 'MUD-01',
    spawnWorldX: 0,
    spawnWorldZ: 18,
    spawnLat: 11.465,
    spawnLon: 75.945,
    coverageNote: 'Starts at MUD-01 hub with continuous floating-origin travel & deploy across all 14 districts.',
  },
];

export type AvatarBadgeId =
  | 'malabar_jeep'
  | 'ghat_climber'
  | 'monsoon_hauler'
  | 'convoy_captain'
  | 'kerala_rally'
  | 'heavy_recovery';

export interface MultiplayerStats {
  sessionsJoined: number;
  coopMissionsCompleted: number;
  convoysLed: number;
  recoveriesAssisted: number;
  totalOnlineKm: number;
  totalEarnedInr: number;
}

export interface CompactVehicleCustomization {
  paintHex: string;
  rimId: string;
  tyreId: string;
  liftId: string;
  decalId: string;
  bumperId: string;
  exhaustId: string;
}

export interface MultiplayerAccountPublic {
  playerId: string;
  username: string;
  displayName: string;
  avatarBadge: AvatarBadgeId;
  online: boolean;
  currentRoomId: string | null;
  currentRoomName: string | null;
  currentDistrict: string;
  vehicleId: string;
  customization: CompactVehicleCustomization;
  convoyId: string | null;
  serverWalletInr: number;
  ownedVehicles: string[];
  stats: MultiplayerStats;
  lastSeenAt: number;
  bannedUntil: number | null;
}

export interface FriendRecord {
  playerId: string;
  username: string;
  displayName: string;
  avatarBadge: AvatarBadgeId;
  online: boolean;
  currentRoomId: string | null;
  currentRoomName: string | null;
  currentDistrict: string;
  vehicleId: string;
  convoyId: string | null;
  canJoinRoom: boolean;
  lastSeenAt: number;
}

export interface FriendRequestRecord {
  id: string;
  fromPlayerId: string;
  fromDisplayName: string;
  fromAvatarBadge: AvatarBadgeId;
  toPlayerId: string;
  toDisplayName: string;
  createdAt: number;
}

export interface RoomInvitationRecord {
  id: string;
  kind: 'room' | 'convoy' | 'coop_mission';
  fromPlayerId: string;
  fromDisplayName: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  convoyId?: string;
  convoyName?: string;
  missionTitle?: string;
  createdAt: number;
  expiresAt: number;
}

export interface RoomPlayerSummary {
  playerId: string;
  displayName: string;
  avatarBadge: AvatarBadgeId;
  vehicleId: string;
  convoyId: string | null;
  districtId: string;
  pingMs: number;
  joinedAt: number;
}

export interface MultiplayerRoomSummary {
  id: string;
  code: string;
  name: string;
  visibility: RoomVisibility;
  hasPassword: boolean;
  ownerId: string;
  ownerName: string;
  regionKey: MultiplayerRegionKey;
  regionLabel: string;
  maxPlayers: number;
  playerCount: number;
  weather: WeatherType;
  timeOfDay: number;
  isSystemRoom: boolean;
  activeConvoyCount: number;
  players: RoomPlayerSummary[];
}

/**
 * Authoritative vehicle snapshot broadcast by the server at adaptive tick rates.
 * Positions are in continuous Kerala global world meters (worldX, y, worldZ) so
 * clients convert cleanly into their local floating-origin frame!
 */
export interface NetworkVehicleState {
  playerId: string;
  displayName: string;
  avatarBadge: AvatarBadgeId;
  vehicleId: string;
  customization: CompactVehicleCustomization;
  worldX: number;
  y: number;
  worldZ: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  vx: number;
  vy: number;
  vz: number;
  speedKmh: number;
  steering: number;
  throttle: number;
  brake: number;
  gear: number;
  headlightsOn: boolean;
  highBeamOn: boolean;
  indicators: IndicatorMode;
  hornActive: boolean;
  damagePct: number; // 0 = pristine, 100 = wrecked
  districtId: string;
  convoyId: string | null;
  serverTick: number;
  ts: number;
}

export interface ConvoySharedRoute {
  id: string;
  destLabel: string;
  originLatLon: [number, number];
  destLatLon: [number, number];
  destWorldXZ: [number, number];
  polylineLatLon: [number, number][];
  totalDistanceKm: number;
  estimatedMinutes: number;
  highwaysUsed: string[];
  setByPlayerId: string;
  setByName: string;
  updatedAt: number;
}

export interface ConvoyMemberState {
  playerId: string;
  displayName: string;
  avatarBadge: AvatarBadgeId;
  vehicleId: string;
  isLeader: boolean;
  connected: boolean;
  role: CoopMissionRole | null;
  districtId: string;
  distanceToLeaderM: number;
}

export type CoopMissionType =
  | 'group_cargo'
  | 'heavy_recovery'
  | 'mountain_convoy'
  | 'plantation_supply'
  | 'construction_transport'
  | 'emergency_delivery'
  | 'highway_convoy'
  | 'offroad_challenge';

export type CoopMissionRole =
  | 'lead_hauler'
  | 'heavy_support'
  | 'escort_scout'
  | 'recovery_rig';

export interface CoopMissionDefinition {
  id: string;
  type: CoopMissionType;
  title: string;
  subtitle: string;
  description: string;
  playableArea: 'mud01_valley' | 'kerala_continuous';
  playableAreaLabel: string;
  minPlayers: number;
  maxPlayers: number;
  cargoType: CargoTypeId;
  cargoWeightKg: number;
  pickup: { name: string; worldX: number; worldZ: number; lat: number; lon: number; radiusM: number };
  delivery: { name: string; worldX: number; worldZ: number; lat: number; lon: number; radiusM: number };
  timeLimitSec: number;
  baseRewardPerPlayerInr: number;
  convoyBonusPerExtraMemberInr: number;
  xpReward: number;
  recommendedRoles: CoopMissionRole[];
  difficulty: 'Medium' | 'Hard' | 'Expert';
}

export interface CoopMissionParticipant {
  playerId: string;
  displayName: string;
  vehicleId: string;
  role: CoopMissionRole;
  cargoLoaded: boolean;
  delivered: boolean;
  deliveredAt: number | null;
  distanceToTargetM: number;
  rewardInr: number;
}

export interface CoopMissionSession {
  runId: string;
  missionId: string;
  title: string;
  type: CoopMissionType;
  status: 'lobby' | 'active' | 'completed' | 'failed';
  convoyId: string | null;
  roomId: string;
  hostPlayerId: string;
  startedAt: number | null;
  completedAt: number | null;
  deadlineAt: number | null;
  pickup: CoopMissionDefinition['pickup'];
  delivery: CoopMissionDefinition['delivery'];
  participants: CoopMissionParticipant[];
  totalPayoutInr: number;
  verifiedByServer: boolean;
}

export interface ConvoyState {
  id: string;
  name: string;
  roomId: string;
  leaderId: string;
  leaderName: string;
  members: ConvoyMemberState[];
  sharedRoute: ConvoySharedRoute | null;
  activeMission: CoopMissionSession | null;
  createdAt: number;
}

export type ChatChannel = 'room' | 'convoy' | 'direct';

export interface ChatMessageRecord {
  id: string;
  channel: ChatChannel;
  roomId: string | null;
  convoyId: string | null;
  fromPlayerId: string;
  fromDisplayName: string;
  toPlayerId?: string;
  toDisplayName?: string;
  text: string;
  ts: number;
}

export interface NetworkDiagnosticsSnapshot {
  status: 'disconnected' | 'connecting' | 'authenticating' | 'connected' | 'reconnecting';
  endpointUrl: string;
  pingMs: number;
  jitterMs: number;
  packetLossPct: number;
  serverTickRateHz: number;
  connectedPlayersInServer: number;
  connectedPlayersInRoom: number;
  txBytesPerSec: number;
  rxBytesPerSec: number;
  reconnectAttempts: number;
  lastServerTick: number;
  reconciliationsCount: number;
  lowBandwidthMode: boolean;
  lastError: string | null;
  lastApiStatus: number | null;
  lastApiEndpoint: string | null;
  lastApiError: string | null;
}

export interface AdminMultiplayerEventLog {
  id: string;
  ts: number;
  level: 'info' | 'warn' | 'error' | 'security';
  category: string;
  message: string;
  playerId?: string;
  roomId?: string;
}

export interface AdminMultiplayerOverview {
  serverStartedAt: number;
  uptimeSec: number;
  tickRateHz: number;
  activePlayerCount: number;
  registeredAccountCount: number;
  activeRoomCount: number;
  activeConvoyCount: number;
  activeCoopMissionCount: number;
  avgLatencyMs: number;
  totalTxBytes: number;
  totalRxBytes: number;
  antiCheatFlagsCount: number;
  players: Array<{
    playerId: string;
    username: string;
    displayName: string;
    vehicleId: string;
    roomId: string | null;
    roomName: string | null;
    convoyId: string | null;
    districtId: string;
    pingMs: number;
    speedKmh: number;
    anomalyCount: number;
    connectedAt: number;
    bannedUntil: number | null;
  }>;
  rooms: MultiplayerRoomSummary[];
  convoys: ConvoyState[];
  bans: Array<{
    playerId: string;
    displayName: string;
    reason: string;
    bannedUntil: number;
    issuedAt: number;
  }>;
  recentEvents: AdminMultiplayerEventLog[];
  connectionErrors: AdminMultiplayerEventLog[];
}

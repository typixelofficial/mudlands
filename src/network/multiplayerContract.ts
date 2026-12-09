import type { RegionId, DrivetrainMode, SurfaceType } from '../types/game';

/**
 * Backend-ready contracts for future MUDLANDS authoritative multiplayer & account services.
 * Intentionally contains zero fake local bots or simulated players.
 */

export interface PlayerAccountProfile {
  accountId: string;
  callsign: string;
  avatarBadge: string;
  unlockedVehicles: string[];
  completedMissions: string[];
  totalDistanceKm: number;
  createdAtIso: string;
}

export interface ConvoySession {
  sessionId: string;
  regionId: RegionId;
  hostAccountId: string;
  maxDrivers: number;
  activeDrivers: number;
  weatherSync: 'clear' | 'mist' | 'rain';
  timeOfDaySync: number;
  isPrivate: boolean;
}

export interface AuthoritativeVehicleSnapshot {
  accountId: string;
  vehicleId: string;
  serverTick: number;
  position: [number, number, number];
  quaternion: [number, number, number, number];
  linearVelocity: [number, number, number];
  steeringAngle: number;
  wheelCompressions: [number, number, number, number];
  wheelSpins: [number, number, number, number];
  drivetrain: DrivetrainMode;
  headlightsOn: boolean;
  surface: SurfaceType;
}

export interface MissionContract {
  missionId: string;
  regionId: RegionId;
  category: 'recovery' | 'hill_climb' | 'transport' | 'competition';
  title: string;
  parTimeSeconds: number;
  rewardCredits: number;
}

export interface LeaderboardRecord {
  rank: number;
  accountId: string;
  callsign: string;
  vehicleId: string;
  completionTimeMs: number;
  verifiedByServer: boolean;
}

export interface MudlandsBackendService {
  readonly mode: 'offline-local' | 'connected';
  connectSession(endpointUrl: string, authToken: string): Promise<void>;
  disconnectSession(): Promise<void>;
  listPublicConvoys(regionId: RegionId): Promise<ConvoySession[]>;
  sendDriverInput(
    tick: number,
    input: { throttle: number; brake: number; steer: number; handbrake: boolean }
  ): void;
  onRemoteSnapshots(cb: (snapshots: AuthoritativeVehicleSnapshot[]) => void): () => void;
  fetchRegionLeaderboard(missionId: string): Promise<LeaderboardRecord[]>;
}

/**
 * Default local-only transport stub used during Phase 1 offline single-player mode.
 * Ready to be swapped for an authoritative WebSocket / WebRTC transport in the multiplayer phase.
 */
export class OfflineTransportAdapter implements MudlandsBackendService {
  readonly mode = 'offline-local' as const;

  async connectSession(): Promise<void> {
    throw new Error(
      'Multiplayer requires an authoritative MUDLANDS backend server (scheduled for the Multiplayer Phase).'
    );
  }

  async disconnectSession(): Promise<void> {
    return;
  }

  async listPublicConvoys(): Promise<ConvoySession[]> {
    return [];
  }

  sendDriverInput(): void {
    // No-op in single-player offline mode
  }

  onRemoteSnapshots(): () => void {
    return () => undefined;
  }

  async fetchRegionLeaderboard(): Promise<LeaderboardRecord[]> {
    return [];
  }
}

export const multiplayerTransport: MudlandsBackendService = new OfflineTransportAdapter();

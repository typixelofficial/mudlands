/**
 * MUDLANDS – PHASE 17: AUTHORITATIVE ONLINE MULTIPLAYER ENGINE
 *
 * Real server-managed multiplayer backend supporting:
 * - Persistent player accounts with scrypt password hashing & HMAC-SHA256 Bearer sessions
 * - Persistent WebSocket connections (/ws/multiplayer) with duplicate-session prevention
 * - Server-managed public, private (password-protected) & friends-only rooms
 * - Server-validated vehicle movement at configurable tick rate (default 15Hz) with
 *   anti-cheat speed/teleport detection, reconciliation & distance-based interest management
 * - Friends search, requests, online presence & room/convoy invitations
 * - Full Kerala Convoy system with automatic leadership transfer & shared GPS routes
 * - Cooperative Missions with server-validated pickup/delivery & anti-duplicate payouts
 * - Room / Convoy / Direct chat with rate-limiting, sanitization, mute & block enforcement
 * - Owner-only Admin management (telemetry, kick, temp ban, room close, event/error logs)
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  MULTIPLAYER_REGIONS,
  type AdminMultiplayerEventLog,
  type AdminMultiplayerOverview,
  type AvatarBadgeId,
  type ChatChannel,
  type ChatMessageRecord,
  type CompactVehicleCustomization,
  type ConvoySharedRoute,
  type ConvoyState,
  type CoopMissionRole,
  type CoopMissionSession,
  type FriendRecord,
  type FriendRequestRecord,
  type MultiplayerAccountPublic,
  type MultiplayerRegionKey,
  type MultiplayerRoomSummary,
  type MultiplayerStats,
  type NetworkVehicleState,
  type RoomInvitationRecord,
  type RoomVisibility,
} from '../src/network/multiplayerTypes';
import {
  COOP_MISSIONS_CATALOG,
  COOP_ROLE_META,
  getCoopMissionById,
} from '../src/world/coopMissions';
import {
  STARTER_UNLOCKED_VEHICLE_IDS,
  VEHICLE_CATALOG,
  getVehicleConfigById,
} from '../src/physics/vehicleConfig';
import type { IndicatorMode, WeatherType } from '../src/types/game';

const VALID_VEHICLE_IDS = new Set(VEHICLE_CATALOG.map((v) => v.id));
const VALID_AVATARS = new Set<AvatarBadgeId>([
  'malabar_jeep',
  'ghat_climber',
  'monsoon_hauler',
  'convoy_captain',
  'kerala_rally',
  'heavy_recovery',
]);
const VALID_ROLES = new Set<CoopMissionRole>([
  'lead_hauler',
  'heavy_support',
  'escort_scout',
  'recovery_rig',
]);
const VALID_INDICATORS = new Set<IndicatorMode>(['off', 'left', 'right', 'hazard']);
const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const DEFAULT_CUSTOMIZATION: CompactVehicleCustomization = {
  paintHex: '#2f5d3a',
  rimId: 'rim-steel-black',
  tyreId: 'tyre-mud-terrain',
  liftId: 'lift-stock',
  decalId: 'decal-none',
  bumperId: 'bumper-stock',
  exhaustId: 'exhaust-stock',
};

interface StoredPlayerAccount {
  playerId: string;
  username: string;
  email?: string | null;
  displayName: string;
  avatarBadge: AvatarBadgeId;
  saltHex: string;
  hashHex: string;
  selectedVehicleId: string;
  customization: CompactVehicleCustomization;
  ownedVehicles: string[];
  serverWalletInr: number;
  currentDistrict: string;
  friends: string[];
  blockedIds: string[];
  stats: MultiplayerStats;
  bannedUntil: number | null;
  banReason: string | null;
  banIssuedAt: number | null;
  createdAt: number;
  lastSeenAt: number;
}

interface PersistedMultiplayerStore {
  accounts: Record<string, StoredPlayerAccount>;
  usernameToId: Record<string, string>;
  friendRequests: FriendRequestRecord[];
  completedCoopRunIds: string[];
  processedTollEventIds: string[];
}

interface LivePlayerSession {
  playerId: string;
  ws: WebSocket;
  connectedAt: number;
  lastPongAt: number;
  pingMs: number;
  roomId: string | null;
  convoyId: string | null;
  vehicleState: NetworkVehicleState;
  lastValidatedStateAt: number;
  lastDeployAllowanceAt: number;
  anomalyCount: number;
  lastStateSeq: number;
  chatTimestamps: number[];
  recoveryCooldowns: Map<string, number>;
}

interface LiveRoom {
  id: string;
  code: string;
  name: string;
  visibility: RoomVisibility;
  passwordSaltHex: string | null;
  passwordHashHex: string | null;
  ownerId: string;
  ownerName: string;
  regionKey: MultiplayerRegionKey;
  maxPlayers: number;
  weather: WeatherType;
  timeOfDay: number;
  isSystemRoom: boolean;
  playerIds: Set<string>;
  convoyIds: Set<string>;
  createdAt: number;
  lastActiveAt: number;
}

interface LiveConvoy {
  id: string;
  name: string;
  roomId: string;
  leaderId: string;
  memberIds: string[];
  sharedRoute: ConvoySharedRoute | null;
  activeMission: CoopMissionSession | null;
  createdAt: number;
}

interface DisconnectedGraceSlot {
  playerId: string;
  roomId: string;
  convoyId: string | null;
  expiresAt: number;
}

export interface MultiplayerEngineOptions {
  dataDir: string;
  sessionSecret: string;
  requireAdmin: express.RequestHandler;
  tickRateHz?: number;
}

function sanitizeCleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  // Strip ASCII control characters and angle brackets as defense-in-depth
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function normalizeUsername(raw: unknown): string {
  const clean = sanitizeCleanText(raw, 40)
    .toLowerCase()
    .replace(/[\s.-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean.slice(0, 24);
}

function hashSecret(secret: string, saltHex?: string): { saltHex: string; hashHex: string } {
  const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
  const derived = crypto.scryptSync(secret, salt, 64);
  return { saltHex: salt.toString('hex'), hashHex: derived.toString('hex') };
}

function timingSafeEquals(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeCustomization(raw: unknown): CompactVehicleCustomization {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CUSTOMIZATION };
  const c = raw as Partial<CompactVehicleCustomization>;
  const hex = typeof c.paintHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.paintHex)
    ? c.paintHex
    : DEFAULT_CUSTOMIZATION.paintHex;
  return {
    paintHex: hex,
    rimId: sanitizeCleanText(c.rimId, 40) || DEFAULT_CUSTOMIZATION.rimId,
    tyreId: sanitizeCleanText(c.tyreId, 40) || DEFAULT_CUSTOMIZATION.tyreId,
    liftId: sanitizeCleanText(c.liftId, 40) || DEFAULT_CUSTOMIZATION.liftId,
    decalId: sanitizeCleanText(c.decalId, 40) || DEFAULT_CUSTOMIZATION.decalId,
    bumperId: sanitizeCleanText(c.bumperId, 40) || DEFAULT_CUSTOMIZATION.bumperId,
    exhaustId: sanitizeCleanText(c.exhaustId, 40) || DEFAULT_CUSTOMIZATION.exhaustId,
  };
}

function sanitizeOwnedVehicles(raw: unknown): string[] {
  const set = new Set<string>(STARTER_UNLOCKED_VEHICLE_IDS);
  if (Array.isArray(raw)) {
    for (const id of raw) {
      if (typeof id === 'string' && VALID_VEHICLE_IDS.has(id)) {
        set.add(id);
      }
    }
  }
  return Array.from(set);
}

export class MudlandsMultiplayerEngine {
  private readonly storePath: string;
  private readonly dataDir: string;
  private readonly sessionSecret: string;
  private readonly tickRateHz: number;
  private readonly serverStartedAt = Date.now();

  private store: PersistedMultiplayerStore;
  private readonly wss: WebSocketServer;
  private readonly sessions = new Map<string, LivePlayerSession>();
  private readonly rooms = new Map<string, LiveRoom>();
  private readonly convoys = new Map<string, LiveConvoy>();
  private readonly invitations = new Map<string, RoomInvitationRecord[]>(); // toPlayerId -> invites
  private readonly graceSlots = new Map<string, DisconnectedGraceSlot>();
  private readonly authRateLimit = new Map<string, { count: number; resetAt: number }>();

  private readonly eventLogs: AdminMultiplayerEventLog[] = [];
  private readonly errorLogs: AdminMultiplayerEventLog[] = [];

  private tickCounter = 0;
  private totalTxBytes = 0;
  private totalRxBytes = 0;
  private totalAntiCheatFlags = 0;
  private storageHealthy = true;
  private lastStorageError: string | null = null;
  private tickInterval: ReturnType<typeof setInterval> | null = null;
  private gcInterval: ReturnType<typeof setInterval> | null = null;

  constructor(options: MultiplayerEngineOptions) {
    this.dataDir = path.resolve(options.dataDir);
    this.storePath = path.resolve(this.dataDir, 'multiplayer-store.json');
    if (!this.storePath.startsWith(this.dataDir + path.sep)) {
      throw new Error('Invalid multiplayer store path.');
    }
    this.sessionSecret = options.sessionSecret;
    const rawTick = options.tickRateHz ?? Number(process.env.MULTIPLAYER_TICK_HZ || 15);
    this.tickRateHz = Math.max(5, Math.min(30, Number.isFinite(rawTick) ? rawTick : 15));

    this.store = this.loadStore();
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

    this.seedSystemRooms();
    this.setupWebSocketHandlers();
    this.startLoops();
  }

  private createEmptyStore(): PersistedMultiplayerStore {
    return {
      accounts: {},
      usernameToId: {},
      friendRequests: [],
      completedCoopRunIds: [],
      processedTollEventIds: [],
    };
  }

  private loadStore(): PersistedMultiplayerStore {
    try {
      if (fs.existsSync(this.storePath)) {
        const parsed = JSON.parse(
          fs.readFileSync(this.storePath, 'utf8')
        ) as Partial<PersistedMultiplayerStore>;
        const accounts =
          parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {};
        const rawMap =
          parsed.usernameToId && typeof parsed.usernameToId === 'object'
            ? parsed.usernameToId
            : {};
        // Prune orphaned usernameToId entries and ensure every stored account is indexed
        const usernameToId: Record<string, string> = {};
        for (const [uname, pid] of Object.entries(rawMap)) {
          if (typeof pid === 'string' && accounts[pid]) {
            usernameToId[uname] = pid;
          }
        }
        for (const acc of Object.values(accounts)) {
          if (acc && typeof acc.username === 'string' && typeof acc.playerId === 'string') {
            usernameToId[acc.username.toLowerCase()] = acc.playerId;
          }
        }
        return {
          accounts,
          usernameToId,
          friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : [],
          completedCoopRunIds: Array.isArray(parsed.completedCoopRunIds)
            ? parsed.completedCoopRunIds
            : [],
          processedTollEventIds: Array.isArray(parsed.processedTollEventIds)
            ? parsed.processedTollEventIds
            : [],
        };
      }
    } catch {
      // Fall back cleanly if file corrupted
    }
    return this.createEmptyStore();
  }

  private persistStore(): void {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
      }
      const tmp = `${this.storePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.store, null, 2), 'utf8');
      fs.renameSync(tmp, this.storePath);
      this.storageHealthy = true;
      this.lastStorageError = null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to write multiplayer store to disk.';
      this.storageHealthy = false;
      this.lastStorageError = msg;
      this.logEvent('error', 'storage', `Multiplayer store persist failed: ${msg}`);
    }
  }

  private logEvent(
    level: AdminMultiplayerEventLog['level'],
    category: string,
    message: string,
    playerId?: string,
    roomId?: string
  ): void {
    const entry: AdminMultiplayerEventLog = {
      id: `evt-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      ts: Date.now(),
      level,
      category,
      message,
      playerId,
      roomId,
    };
    this.eventLogs.unshift(entry);
    if (this.eventLogs.length > 150) this.eventLogs.length = 150;
    if (level === 'error' || level === 'security') {
      this.errorLogs.unshift(entry);
      if (this.errorLogs.length > 100) this.errorLogs.length = 100;
    }
  }

  private seedSystemRooms(): void {
    const defaults: Array<{
      id: string;
      code: string;
      name: string;
      regionKey: MultiplayerRegionKey;
      maxPlayers: number;
      weather: WeatherType;
      timeOfDay: number;
    }> = [
      {
        id: 'room-kerala-mud01',
        code: 'MUD01K',
        name: 'Kerala MUD-01 Village Valley (Public)',
        regionKey: 'mud01_valley',
        maxPlayers: 16,
        weather: 'clear',
        timeOfDay: 10.5,
      },
      {
        id: 'room-wayanad-ghats',
        code: 'GHAT76',
        name: 'Wayanad – Thamarassery Ghat Convoy',
        regionKey: 'kerala_wayanad_ghats',
        maxPlayers: 12,
        weather: 'mountain_mist',
        timeOfDay: 8.2,
      },
      {
        id: 'room-kerala-open',
        code: 'KL14OP',
        name: 'Open Kerala Free Roam (All 14 Districts)',
        regionKey: 'kerala_all_14_districts',
        maxPlayers: 16,
        weather: 'clear',
        timeOfDay: 14.0,
      },
    ];

    const now = Date.now();
    for (const def of defaults) {
      if (this.rooms.has(def.id)) continue;
      this.rooms.set(def.id, {
        id: def.id,
        code: def.code,
        name: def.name,
        visibility: 'public',
        passwordSaltHex: null,
        passwordHashHex: null,
        ownerId: 'system',
        ownerName: 'MUDLANDS Kerala Server',
        regionKey: def.regionKey,
        maxPlayers: def.maxPlayers,
        weather: def.weather,
        timeOfDay: def.timeOfDay,
        isSystemRoom: true,
        playerIds: new Set(),
        convoyIds: new Set(),
        createdAt: now,
        lastActiveAt: now,
      });
    }
  }

  private generateRoomCode(): string {
    for (let attempt = 0; attempt < 25; attempt++) {
      const bytes = crypto.randomBytes(6);
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
      }
      let exists = false;
      for (const r of this.rooms.values()) {
        if (r.code === code) {
          exists = true;
          break;
        }
      }
      if (!exists) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private checkAuthRate(ip: string): boolean {
    const now = Date.now();
    const rec = this.authRateLimit.get(ip);
    if (!rec || rec.resetAt < now) {
      this.authRateLimit.set(ip, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    if (rec.count >= 25) return false;
    rec.count += 1;
    return true;
  }

  private createPlayerToken(playerId: string): { token: string; expiresAt: number } {
    const expiresAt = Date.now() + 1000 * 60 * 60 * 24 * 7; // 7 days
    const payload = Buffer.from(
      JSON.stringify({
        sub: playerId,
        typ: 'mp_player',
        exp: expiresAt,
        jti: crypto.randomBytes(10).toString('hex'),
      })
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(payload)
      .digest('base64url');
    return { token: `${payload}.${sig}`, expiresAt };
  }

  private verifyPlayerToken(token: string): string | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expected = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(payload)
      .digest('base64url');
    if (!timingSafeEquals(sig, expected)) return null;
    try {
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        sub?: string;
        typ?: string;
        exp?: number;
      };
      if (
        decoded.typ !== 'mp_player' ||
        typeof decoded.sub !== 'string' ||
        typeof decoded.exp !== 'number' ||
        decoded.exp <= Date.now()
      ) {
        return null;
      }
      if (!this.store.accounts[decoded.sub]) return null;
      return decoded.sub;
    } catch {
      return null;
    }
  }

  private isAccountBanned(acc: StoredPlayerAccount): boolean {
    if (!acc.bannedUntil) return false;
    if (acc.bannedUntil <= Date.now()) {
      acc.bannedUntil = null;
      acc.banReason = null;
      acc.banIssuedAt = null;
      this.persistStore();
      return false;
    }
    return true;
  }

  private toPublicAccount(acc: StoredPlayerAccount): MultiplayerAccountPublic {
    const sess = this.sessions.get(acc.playerId);
    const room = sess?.roomId ? this.rooms.get(sess.roomId) : null;
    return {
      playerId: acc.playerId,
      username: acc.username,
      displayName: acc.displayName,
      avatarBadge: acc.avatarBadge,
      online: Boolean(sess),
      currentRoomId: sess?.roomId ?? null,
      currentRoomName: room?.name ?? null,
      currentDistrict: sess?.vehicleState.districtId ?? acc.currentDistrict,
      vehicleId: sess?.vehicleState.vehicleId ?? acc.selectedVehicleId,
      customization: sess?.vehicleState.customization ?? acc.customization,
      convoyId: sess?.convoyId ?? null,
      serverWalletInr: acc.serverWalletInr,
      ownedVehicles: [...acc.ownedVehicles],
      stats: { ...acc.stats },
      lastSeenAt: sess ? Date.now() : acc.lastSeenAt,
      bannedUntil: this.isAccountBanned(acc) ? acc.bannedUntil : null,
    };
  }

  private buildFriendsList(playerId: string): FriendRecord[] {
    const acc = this.store.accounts[playerId];
    if (!acc) return [];
    const list: FriendRecord[] = [];
    for (const fid of acc.friends) {
      const fAcc = this.store.accounts[fid];
      if (!fAcc) continue;
      const fSess = this.sessions.get(fid);
      const room = fSess?.roomId ? this.rooms.get(fSess.roomId) : null;
      const canJoinRoom = Boolean(
        room &&
          room.playerIds.size < room.maxPlayers &&
          (room.visibility === 'public' ||
            (room.visibility === 'friends' &&
              (room.ownerId === playerId ||
                this.store.accounts[room.ownerId]?.friends.includes(playerId))))
      );
      list.push({
        playerId: fAcc.playerId,
        username: fAcc.username,
        displayName: fAcc.displayName,
        avatarBadge: fAcc.avatarBadge,
        online: Boolean(fSess),
        currentRoomId: room?.id ?? null,
        currentRoomName: room?.name ?? null,
        currentDistrict: fSess?.vehicleState.districtId ?? fAcc.currentDistrict,
        vehicleId: fSess?.vehicleState.vehicleId ?? fAcc.selectedVehicleId,
        convoyId: fSess?.convoyId ?? null,
        canJoinRoom,
        lastSeenAt: fSess ? Date.now() : fAcc.lastSeenAt,
      });
    }
    list.sort((a, b) => Number(b.online) - Number(a.online) || a.displayName.localeCompare(b.displayName));
    return list;
  }

  private buildRoomSummary(room: LiveRoom): MultiplayerRoomSummary {
    const reg = MULTIPLAYER_REGIONS.find((r) => r.id === room.regionKey) ?? MULTIPLAYER_REGIONS[0];
    const players = Array.from(room.playerIds)
      .map((pid) => {
        const s = this.sessions.get(pid);
        const a = this.store.accounts[pid];
        if (!s || !a) return null;
        return {
          playerId: pid,
          displayName: a.displayName,
          avatarBadge: a.avatarBadge,
          vehicleId: s.vehicleState.vehicleId,
          convoyId: s.convoyId,
          districtId: s.vehicleState.districtId,
          pingMs: s.pingMs,
          joinedAt: s.connectedAt,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return {
      id: room.id,
      code: room.code,
      name: room.name,
      visibility: room.visibility,
      hasPassword: Boolean(room.passwordHashHex),
      ownerId: room.ownerId,
      ownerName: room.ownerName,
      regionKey: room.regionKey,
      regionLabel: reg.label,
      maxPlayers: room.maxPlayers,
      playerCount: players.length,
      weather: room.weather,
      timeOfDay: room.timeOfDay,
      isSystemRoom: room.isSystemRoom,
      activeConvoyCount: room.convoyIds.size,
      players,
    };
  }

  private buildConvoyState(convoy: LiveConvoy): ConvoyState {
    const leaderAcc = this.store.accounts[convoy.leaderId];
    const leaderSess = this.sessions.get(convoy.leaderId);
    const lx = leaderSess?.vehicleState.worldX ?? 0;
    const lz = leaderSess?.vehicleState.worldZ ?? 0;

    const members = convoy.memberIds
      .map((pid) => {
        const acc = this.store.accounts[pid];
        if (!acc) return null;
        const sess = this.sessions.get(pid);
        const dist =
          pid === convoy.leaderId || !sess || !leaderSess
            ? 0
            : Math.round(Math.hypot(sess.vehicleState.worldX - lx, sess.vehicleState.worldZ - lz));
        const participant = convoy.activeMission?.participants.find((p) => p.playerId === pid);
        return {
          playerId: pid,
          displayName: acc.displayName,
          avatarBadge: acc.avatarBadge,
          vehicleId: sess?.vehicleState.vehicleId ?? acc.selectedVehicleId,
          isLeader: pid === convoy.leaderId,
          connected: Boolean(sess),
          role: participant?.role ?? null,
          districtId: sess?.vehicleState.districtId ?? acc.currentDistrict,
          distanceToLeaderM: dist,
        };
      })
      .filter((m): m is NonNullable<typeof m> => Boolean(m));

    return {
      id: convoy.id,
      name: convoy.name,
      roomId: convoy.roomId,
      leaderId: convoy.leaderId,
      leaderName: leaderAcc?.displayName ?? 'Leader',
      members,
      sharedRoute: convoy.sharedRoute ? { ...convoy.sharedRoute } : null,
      activeMission: convoy.activeMission
        ? {
            ...convoy.activeMission,
            participants: convoy.activeMission.participants.map((p) => ({ ...p })),
          }
        : null,
      createdAt: convoy.createdAt,
    };
  }

  private sendWs(ws: WebSocket | null | undefined, payload: Record<string, unknown>): void {
    if (!ws || ws.readyState !== 1) return;
    const raw = JSON.stringify(payload);
    this.totalTxBytes += Buffer.byteLength(raw, 'utf8');
    ws.send(raw);
  }

  private sendToPlayer(playerId: string, payload: Record<string, unknown>): void {
    const sess = this.sessions.get(playerId);
    if (sess) this.sendWs(sess.ws, payload);
  }

  private broadcastToRoom(
    roomId: string,
    payload: Record<string, unknown>,
    excludePlayerId?: string
  ): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const raw = JSON.stringify(payload);
    const bytes = Buffer.byteLength(raw, 'utf8');
    for (const pid of room.playerIds) {
      if (excludePlayerId && pid === excludePlayerId) continue;
      const sess = this.sessions.get(pid);
      if (sess && sess.ws.readyState === 1) {
        this.totalTxBytes += bytes;
        sess.ws.send(raw);
      }
    }
  }

  private broadcastConvoyState(convoy: LiveConvoy): void {
    const dto = this.buildConvoyState(convoy);
    for (const pid of convoy.memberIds) {
      this.sendToPlayer(pid, { type: 'convoy_state', convoy: dto });
    }
  }

  private notifyFriendsPresence(playerId: string): void {
    const acc = this.store.accounts[playerId];
    if (!acc) return;
    for (const fid of acc.friends) {
      if (this.sessions.has(fid)) {
        this.sendToPlayer(fid, {
          type: 'friends_sync',
          friends: this.buildFriendsList(fid),
        });
      }
    }
  }

  private pushPendingInvites(playerId: string): void {
    const now = Date.now();
    const list = (this.invitations.get(playerId) ?? []).filter((inv) => inv.expiresAt > now);
    this.invitations.set(playerId, list);
    this.sendToPlayer(playerId, { type: 'invitations_sync', invitations: list });
  }

  // -------- EXPRESS REST ROUTES (/api/mp/* & /api/admin/mp/*) --------

  public mountRoutes(app: express.Express, requireAdmin: express.RequestHandler): void {
    const requirePlayer: express.RequestHandler = (req, res, next) => {
      const auth = req.headers.authorization;
      if (!auth || !auth.startsWith('Bearer ')) {
        res.status(401).json({ error: 'Player authentication required.' });
        return;
      }
      const playerId = this.verifyPlayerToken(auth.slice('Bearer '.length).trim());
      if (!playerId) {
        res.status(401).json({ error: 'Invalid or expired player session.' });
        return;
      }
      const acc = this.store.accounts[playerId];
      if (!acc) {
        res.status(401).json({ error: 'Player account not found.' });
        return;
      }
      if (this.isAccountBanned(acc)) {
        res.status(403).json({
          error: `Account temporarily suspended until ${new Date(acc.bannedUntil!).toISOString()}. Reason: ${acc.banReason || 'Moderation action'}`,
        });
        return;
      }
      (req as express.Request & { playerId: string }).playerId = playerId;
      next();
    };

    // Public multiplayer status & co-op mission catalog
    app.get('/api/mp/status', (_req, res) => {
      res.json({
        online: true,
        storageHealthy: this.storageHealthy,
        storageError: this.lastStorageError,
        tickRateHz: this.tickRateHz,
        activePlayers: this.sessions.size,
        activeRooms: this.rooms.size,
        activeConvoys: this.convoys.size,
        regions: MULTIPLAYER_REGIONS,
        coopMissions: COOP_MISSIONS_CATALOG,
        serverTimeMs: Date.now(),
      });
    });

    // Register a new online MUDLANDS driver account (links existing local unlocked vehicles cleanly)
    app.post('/api/mp/auth/register', (req, res) => {
      try {
        const ip = req.ip || 'unknown';
        if (!this.checkAuthRate(ip)) {
          res.status(429).json({ error: 'Too many authentication attempts. Try again in 1 minute.' });
          return;
        }
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          username?: string;
          email?: string;
          displayName?: string;
          password?: string;
          avatarBadge?: AvatarBadgeId;
          vehicleId?: string;
          ownedVehicles?: string[];
          customization?: CompactVehicleCustomization;
        };
        const username = normalizeUsername(body.username);
        const rawEmail = sanitizeCleanText(body.email, 120).toLowerCase();
        const email = rawEmail.length > 0 ? rawEmail : null;
        const displayName = sanitizeCleanText(body.displayName, 28) || username;
        const password = typeof body.password === 'string' ? body.password : '';

        if (!USERNAME_RE.test(username)) {
          res.status(400).json({
            error: 'Username must be 3–24 characters using letters, numbers, or underscores.',
          });
          return;
        }
        if (email && !EMAIL_RE.test(email)) {
          res.status(400).json({ error: 'Please enter a valid email address or leave email blank.' });
          return;
        }
        if (displayName.length < 2 || displayName.length > 28) {
          res.status(400).json({ error: 'Display name must be between 2 and 28 characters.' });
          return;
        }
        if (password.length < 6 || password.length > 128) {
          res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
          return;
        }
        const existingPid = this.store.usernameToId[username];
        if (existingPid && this.store.accounts[existingPid]) {
          res.status(409).json({ error: 'This username is already registered. Please sign in instead.' });
          return;
        }
        if (email) {
          const dupEmail = Object.values(this.store.accounts).find(
            (acc) => acc.email && acc.email.toLowerCase() === email
          );
          if (dupEmail) {
            res.status(409).json({ error: 'This email address is already registered. Please sign in instead.' });
            return;
          }
        }

        const ownedVehicles = sanitizeOwnedVehicles(body.ownedVehicles);
        const selectedVehicleId =
          typeof body.vehicleId === 'string' && ownedVehicles.includes(body.vehicleId)
            ? body.vehicleId
            : 'malabar-4x4-mk1';
        const avatarBadge: AvatarBadgeId =
          body.avatarBadge && VALID_AVATARS.has(body.avatarBadge)
            ? body.avatarBadge
            : 'malabar_jeep';

        const playerId = `MP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const { saltHex, hashHex } = hashSecret(password);
        const now = Date.now();

        const account: StoredPlayerAccount = {
          playerId,
          username,
          email,
          displayName,
          avatarBadge,
          saltHex,
          hashHex,
          selectedVehicleId,
          customization: sanitizeCustomization(body.customization),
          ownedVehicles,
          serverWalletInr: 15000, // Authoritative server starting balance (never client-supplied)
          currentDistrict: 'kozhikode',
          friends: [],
          blockedIds: [],
          stats: {
            sessionsJoined: 0,
            coopMissionsCompleted: 0,
            convoysLed: 0,
            recoveriesAssisted: 0,
            totalOnlineKm: 0,
            totalEarnedInr: 0,
          },
          bannedUntil: null,
          banReason: null,
          banIssuedAt: null,
          createdAt: now,
          lastSeenAt: now,
        };

        this.store.accounts[playerId] = account;
        this.store.usernameToId[username] = playerId;
        this.persistStore();

        const session = this.createPlayerToken(playerId);
        this.logEvent('info', 'auth', `New driver account registered: ${displayName} (${playerId})`, playerId);
        res.status(201).json({
          token: session.token,
          expiresAt: session.expiresAt,
          account: this.toPublicAccount(account),
        });
      } catch (err) {
        this.logEvent('error', 'auth', `Registration error: ${err instanceof Error ? err.message : 'unknown'}`);
        res.status(500).json({ error: 'Unable to create driver account right now. Please try again.' });
      }
    });

    // Sign in to an existing online driver account
    app.post('/api/mp/auth/login', (req, res) => {
      try {
        const ip = req.ip || 'unknown';
        if (!this.checkAuthRate(ip)) {
          res.status(429).json({ error: 'Too many sign-in attempts. Try again in 1 minute.' });
          return;
        }
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          username?: string;
          password?: string;
          ownedVehicles?: string[];
        };
        const username = normalizeUsername(body.username);
        const password = typeof body.password === 'string' ? body.password : '';

        const playerId = this.store.usernameToId[username];
        const account = playerId ? this.store.accounts[playerId] : null;
        if (!account) {
          res.status(401).json({ error: 'Invalid username or password.' });
          return;
        }
        const { hashHex } = hashSecret(password, account.saltHex);
        if (!timingSafeEquals(hashHex, account.hashHex)) {
          res.status(401).json({ error: 'Invalid username or password.' });
          return;
        }
        if (this.isAccountBanned(account)) {
          res.status(403).json({
            error: `Account temporarily suspended until ${new Date(account.bannedUntil!).toLocaleString()}. Reason: ${account.banReason || 'Moderation action'}`,
          });
          return;
        }

        // Sync any newly unlocked local career vehicles (validated strictly against real 25 catalog)
        if (Array.isArray(body.ownedVehicles)) {
          const merged = new Set([...account.ownedVehicles, ...sanitizeOwnedVehicles(body.ownedVehicles)]);
          account.ownedVehicles = Array.from(merged);
        }
        account.lastSeenAt = Date.now();
        this.persistStore();

        const session = this.createPlayerToken(account.playerId);
        this.logEvent('info', 'auth', `Driver signed in: ${account.displayName} (${account.playerId})`, account.playerId);
        res.json({
          token: session.token,
          expiresAt: session.expiresAt,
          account: this.toPublicAccount(account),
        });
      } catch (err) {
        this.logEvent('error', 'auth', `Login error: ${err instanceof Error ? err.message : 'unknown'}`);
        res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
      }
    });

    // Current player profile, friends, requests & invites
    app.get('/api/mp/me', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const acc = this.store.accounts[playerId];
      const incomingRequests = this.store.friendRequests.filter((r) => r.toPlayerId === playerId);
      const outgoingRequests = this.store.friendRequests.filter((r) => r.fromPlayerId === playerId);
      const now = Date.now();
      const invites = (this.invitations.get(playerId) ?? []).filter((i) => i.expiresAt > now);
      res.json({
        account: this.toPublicAccount(acc),
        friends: this.buildFriendsList(playerId),
        incomingRequests,
        outgoingRequests,
        blockedIds: [...acc.blockedIds],
        invitations: invites,
      });
    });

    // Update profile / selected vehicle / customization (server-validated vehicle ownership)
    app.put('/api/mp/profile', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const acc = this.store.accounts[playerId];
      const body = req.body as {
        displayName?: string;
        avatarBadge?: AvatarBadgeId;
        vehicleId?: string;
        ownedVehicles?: string[];
        customization?: CompactVehicleCustomization;
      };

      if (body.displayName !== undefined) {
        const clean = sanitizeCleanText(body.displayName, 28);
        if (clean.length < 2) {
          res.status(400).json({ error: 'Display name must be at least 2 characters.' });
          return;
        }
        acc.displayName = clean;
      }
      if (body.avatarBadge && VALID_AVATARS.has(body.avatarBadge)) {
        acc.avatarBadge = body.avatarBadge;
      }
      if (Array.isArray(body.ownedVehicles)) {
        const merged = new Set([...acc.ownedVehicles, ...sanitizeOwnedVehicles(body.ownedVehicles)]);
        acc.ownedVehicles = Array.from(merged);
      }
      if (body.vehicleId !== undefined) {
        if (!VALID_VEHICLE_IDS.has(body.vehicleId)) {
          this.totalAntiCheatFlags += 1;
          this.logEvent('security', 'anti_cheat', `Rejected invalid vehicleId "${body.vehicleId}"`, playerId);
          res.status(400).json({ error: 'Invalid vehicle ID.' });
          return;
        }
        if (!acc.ownedVehicles.includes(body.vehicleId)) {
          this.totalAntiCheatFlags += 1;
          this.logEvent('security', 'anti_cheat', `Rejected unowned vehicle spawn "${body.vehicleId}"`, playerId);
          res.status(403).json({ error: 'Selected vehicle is not owned by this account.' });
          return;
        }
        acc.selectedVehicleId = body.vehicleId;
      }
      if (body.customization !== undefined) {
        acc.customization = sanitizeCustomization(body.customization);
      }
      this.persistStore();

      const sess = this.sessions.get(playerId);
      if (sess) {
        sess.vehicleState.displayName = acc.displayName;
        sess.vehicleState.avatarBadge = acc.avatarBadge;
        sess.vehicleState.vehicleId = acc.selectedVehicleId;
        sess.vehicleState.customization = acc.customization;
        if (sess.roomId) {
          this.broadcastRoomRoster(sess.roomId);
        }
      }

      res.json({ account: this.toPublicAccount(acc) });
    });

    // Search real registered players by display name, username, or playerId
    app.get('/api/mp/players/search', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const q = sanitizeCleanText(req.query.q, 40).toLowerCase();
      if (q.length < 2) {
        res.json({ players: [] });
        return;
      }
      const results: MultiplayerAccountPublic[] = [];
      for (const acc of Object.values(this.store.accounts)) {
        if (acc.playerId === playerId) continue;
        if (
          acc.displayName.toLowerCase().includes(q) ||
          acc.username.toLowerCase().includes(q) ||
          acc.playerId.toLowerCase().includes(q)
        ) {
          results.push(this.toPublicAccount(acc));
          if (results.length >= 20) break;
        }
      }
      res.json({ players: results });
    });

    // Friends: Send request
    app.post('/api/mp/friends/request', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const targetId = sanitizeCleanText((req.body as { targetPlayerId?: string })?.targetPlayerId, 32);
      if (!targetId || targetId === playerId) {
        res.status(400).json({ error: 'Valid targetPlayerId is required.' });
        return;
      }
      const me = this.store.accounts[playerId];
      const target = this.store.accounts[targetId];
      if (!target) {
        res.status(404).json({ error: 'Player not found.' });
        return;
      }
      if (target.blockedIds.includes(playerId)) {
        res.status(403).json({ error: 'Unable to send friend request to this player.' });
        return;
      }
      if (me.friends.includes(targetId)) {
        res.json({ status: 'already_friends' });
        return;
      }
      const dup = this.store.friendRequests.find(
        (r) =>
          (r.fromPlayerId === playerId && r.toPlayerId === targetId) ||
          (r.fromPlayerId === targetId && r.toPlayerId === playerId)
      );
      if (dup) {
        res.json({ status: 'pending', request: dup });
        return;
      }
      const reqRec: FriendRequestRecord = {
        id: `fr-${crypto.randomBytes(5).toString('hex')}`,
        fromPlayerId: playerId,
        fromDisplayName: me.displayName,
        fromAvatarBadge: me.avatarBadge,
        toPlayerId: targetId,
        toDisplayName: target.displayName,
        createdAt: Date.now(),
      };
      this.store.friendRequests.push(reqRec);
      this.persistStore();

      this.sendToPlayer(targetId, {
        type: 'friend_request_received',
        request: reqRec,
      });
      res.status(201).json({ status: 'sent', request: reqRec });
    });

    // Friends: Accept or Reject request
    app.post('/api/mp/friends/respond', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const body = req.body as { requestId?: string; accept?: boolean };
      const idx = this.store.friendRequests.findIndex(
        (r) => r.id === body.requestId && r.toPlayerId === playerId
      );
      if (idx === -1) {
        res.status(404).json({ error: 'Friend request not found.' });
        return;
      }
      const fr = this.store.friendRequests[idx];
      this.store.friendRequests.splice(idx, 1);

      if (body.accept) {
        const me = this.store.accounts[playerId];
        const sender = this.store.accounts[fr.fromPlayerId];
        if (me && sender) {
          if (!me.friends.includes(sender.playerId)) me.friends.push(sender.playerId);
          if (!sender.friends.includes(me.playerId)) sender.friends.push(me.playerId);
        }
      }
      this.persistStore();

      this.sendToPlayer(fr.fromPlayerId, {
        type: 'friends_sync',
        friends: this.buildFriendsList(fr.fromPlayerId),
      });
      res.json({
        accepted: Boolean(body.accept),
        friends: this.buildFriendsList(playerId),
      });
    });

    // Friends: Remove friend
    app.delete('/api/mp/friends/:targetId', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const targetId = sanitizeCleanText(req.params.targetId, 32);
      const me = this.store.accounts[playerId];
      const other = this.store.accounts[targetId];
      me.friends = me.friends.filter((id) => id !== targetId);
      if (other) {
        other.friends = other.friends.filter((id) => id !== playerId);
      }
      this.persistStore();
      if (other) {
        this.sendToPlayer(targetId, {
          type: 'friends_sync',
          friends: this.buildFriendsList(targetId),
        });
      }
      res.json({ friends: this.buildFriendsList(playerId) });
    });

    // Block / Unblock player (chat & requests)
    app.post('/api/mp/block/:targetId', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const targetId = sanitizeCleanText(req.params.targetId, 32);
      const me = this.store.accounts[playerId];
      if (targetId && targetId !== playerId && !me.blockedIds.includes(targetId)) {
        me.blockedIds.push(targetId);
        this.persistStore();
      }
      res.json({ blockedIds: [...me.blockedIds] });
    });

    app.delete('/api/mp/block/:targetId', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const targetId = sanitizeCleanText(req.params.targetId, 32);
      const me = this.store.accounts[playerId];
      me.blockedIds = me.blockedIds.filter((id) => id !== targetId);
      this.persistStore();
      res.json({ blockedIds: [...me.blockedIds] });
    });

    // Rooms: Discover accessible rooms with live server occupancy
    app.get('/api/mp/rooms', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const me = this.store.accounts[playerId];
      const list: MultiplayerRoomSummary[] = [];
      for (const room of this.rooms.values()) {
        if (room.visibility === 'public') {
          list.push(this.buildRoomSummary(room));
        } else if (room.visibility === 'friends') {
          if (room.ownerId === playerId || me.friends.includes(room.ownerId)) {
            list.push(this.buildRoomSummary(room));
          }
        } else if (room.ownerId === playerId || room.playerIds.has(playerId)) {
          list.push(this.buildRoomSummary(room));
        }
      }
      list.sort((a, b) => Number(b.isSystemRoom) - Number(a.isSystemRoom) || b.playerCount - a.playerCount);
      res.json({ rooms: list });
    });

    // Rooms: Create new room
    app.post('/api/mp/rooms', requirePlayer, (req, res) => {
      try {
        const playerId = (req as express.Request & { playerId: string }).playerId;
        const acc = this.store.accounts[playerId];
        if (!acc) {
          res.status(401).json({ error: 'Driver session expired. Please sign in again.' });
          return;
        }
        const body = (req.body && typeof req.body === 'object' ? req.body : {}) as {
          name?: string;
          visibility?: RoomVisibility;
          password?: string;
          regionKey?: MultiplayerRegionKey;
          maxPlayers?: number;
          weather?: WeatherType;
          timeOfDay?: number;
        };
        const name = sanitizeCleanText(body.name, 48) || `${acc.displayName}'s Convoy Room`;
        const visibility: RoomVisibility =
          body.visibility === 'private' || body.visibility === 'friends' ? body.visibility : 'public';
        const maxPlayers = Math.max(2, Math.min(16, Math.round(Number(body.maxPlayers) || 8)));
        const regionValid = MULTIPLAYER_REGIONS.some((r) => r.id === body.regionKey);
        const regionKey: MultiplayerRegionKey = regionValid
          ? (body.regionKey as MultiplayerRegionKey)
          : 'mud01_valley';
        const rawWeather = String(body.weather || 'clear');
        const weather: WeatherType =
          rawWeather === 'rain'
            ? 'heavy_rain'
            : rawWeather === 'mist'
              ? 'mountain_mist'
              : rawWeather === 'clear' ||
                  rawWeather === 'cloudy' ||
                  rawWeather === 'light_rain' ||
                  rawWeather === 'heavy_rain' ||
                  rawWeather === 'thunderstorm' ||
                  rawWeather === 'morning_fog' ||
                  rawWeather === 'mountain_mist'
                ? (rawWeather as WeatherType)
                : 'clear';
        const timeOfDay = isFiniteNum(body.timeOfDay)
          ? Math.max(0, Math.min(23.9, body.timeOfDay))
          : 10.5;

        let passwordSaltHex: string | null = null;
        let passwordHashHex: string | null = null;
        if (visibility === 'private' && typeof body.password === 'string' && body.password.trim().length > 0) {
          const hashed = hashSecret(body.password.trim());
          passwordSaltHex = hashed.saltHex;
          passwordHashHex = hashed.hashHex;
        }

        const id = `room-${crypto.randomBytes(5).toString('hex')}`;
        const code = this.generateRoomCode();
        const now = Date.now();

        const room: LiveRoom = {
          id,
          code,
          name,
          visibility,
          passwordSaltHex,
          passwordHashHex,
          ownerId: playerId,
          ownerName: acc.displayName,
          regionKey,
          maxPlayers,
          weather,
          timeOfDay,
          isSystemRoom: false,
          playerIds: new Set(),
          convoyIds: new Set(),
          createdAt: now,
          lastActiveAt: now,
        };
        this.rooms.set(id, room);
        this.logEvent('info', 'room', `Room created: "${name}" [${code}] (${visibility})`, playerId, id);
        res.status(201).json({ room: this.buildRoomSummary(room) });
      } catch (err) {
        this.logEvent('error', 'room', `Room creation error: ${err instanceof Error ? err.message : 'unknown'}`);
        res.status(500).json({ error: 'Unable to create session room right now. Please try again.' });
      }
    });

    // Server-validated toll payment with anti-replay idempotency key
    app.post('/api/mp/wallet/toll', requirePlayer, (req, res) => {
      const playerId = (req as express.Request & { playerId: string }).playerId;
      const acc = this.store.accounts[playerId];
      const body = req.body as { eventId?: string; plazaId?: string; amountInr?: number };
      const eventId = sanitizeCleanText(body.eventId, 64);
      const plazaId = sanitizeCleanText(body.plazaId, 40);
      const rawAmount = Number(body.amountInr);
      if (!eventId || !plazaId || !Number.isFinite(rawAmount) || rawAmount < 10 || rawAmount > 500) {
        res.status(400).json({ error: 'Invalid toll payment payload.' });
        return;
      }
      if (this.store.processedTollEventIds.includes(eventId)) {
        this.totalAntiCheatFlags += 1;
        this.logEvent('security', 'anti_cheat', `Blocked replayed toll event ${eventId}`, playerId);
        res.status(409).json({ error: 'Duplicate toll event blocked.', duplicate: true });
        return;
      }
      const fee = Math.round(rawAmount);
      if (acc.serverWalletInr < fee) {
        res.status(402).json({ error: 'Insufficient server wallet balance.' });
        return;
      }
      acc.serverWalletInr -= fee;
      this.store.processedTollEventIds.push(eventId);
      if (this.store.processedTollEventIds.length > 2000) {
        this.store.processedTollEventIds.splice(0, 500);
      }
      this.persistStore();
      res.json({ ok: true, serverWalletInr: acc.serverWalletInr, chargedInr: fee });
    });

    // -------- OWNER-ONLY ADMIN MULTIPLAYER MANAGEMENT (/api/admin/mp/*) --------

    app.get('/api/admin/mp/overview', requireAdmin, (_req, res) => {
      res.json(this.buildAdminOverview());
    });

    app.post('/api/admin/mp/kick', requireAdmin, (req, res) => {
      const body = req.body as { playerId?: string; reason?: string };
      const playerId = sanitizeCleanText(body.playerId, 32);
      const reason = sanitizeCleanText(body.reason, 160) || 'Disconnected by server administrator.';
      const sess = this.sessions.get(playerId);
      if (!sess) {
        res.status(404).json({ error: 'Player is not currently connected.' });
        return;
      }
      this.sendWs(sess.ws, { type: 'kicked', reason });
      try {
        sess.ws.close(4003, reason);
      } catch {
        // ignore
      }
      this.handleDisconnect(playerId, sess.ws, true);
      this.logEvent('warn', 'admin', `Admin kicked ${playerId}: ${reason}`, playerId);
      res.json({ ok: true, kicked: playerId });
    });

    app.post('/api/admin/mp/ban', requireAdmin, (req, res) => {
      const body = req.body as { playerId?: string; durationMinutes?: number; reason?: string };
      const playerId = sanitizeCleanText(body.playerId, 32);
      const durationMin = Math.max(1, Math.min(60 * 24 * 30, Math.round(Number(body.durationMinutes) || 30)));
      const reason = sanitizeCleanText(body.reason, 180) || 'Violation of multiplayer rules.';
      const acc = this.store.accounts[playerId];
      if (!acc) {
        res.status(404).json({ error: 'Player account not found.' });
        return;
      }
      acc.bannedUntil = Date.now() + durationMin * 60_000;
      acc.banReason = reason;
      acc.banIssuedAt = Date.now();
      this.persistStore();

      const sess = this.sessions.get(playerId);
      if (sess) {
        this.sendWs(sess.ws, {
          type: 'banned',
          reason,
          bannedUntil: acc.bannedUntil,
        });
        try {
          sess.ws.close(4004, 'Temporarily banned');
        } catch {
          // ignore
        }
        this.handleDisconnect(playerId, sess.ws, true);
      }
      this.logEvent('security', 'admin', `Temp ban ${durationMin}m issued to ${acc.displayName} (${playerId}): ${reason}`, playerId);
      res.json({ ok: true, playerId, bannedUntil: acc.bannedUntil });
    });

    app.post('/api/admin/mp/unban', requireAdmin, (req, res) => {
      const playerId = sanitizeCleanText((req.body as { playerId?: string })?.playerId, 32);
      const acc = this.store.accounts[playerId];
      if (!acc) {
        res.status(404).json({ error: 'Player account not found.' });
        return;
      }
      acc.bannedUntil = null;
      acc.banReason = null;
      acc.banIssuedAt = null;
      this.persistStore();
      this.logEvent('info', 'admin', `Unbanned player ${acc.displayName} (${playerId})`, playerId);
      res.json({ ok: true, playerId });
    });

    app.post('/api/admin/mp/rooms/:roomId/close', requireAdmin, (req, res) => {
      const roomId = sanitizeCleanText(req.params.roomId, 64);
      const room = this.rooms.get(roomId);
      if (!room) {
        res.status(404).json({ error: 'Room not found.' });
        return;
      }
      if (room.isSystemRoom) {
        res.status(400).json({ error: 'Cannot delete permanent system hub rooms.' });
        return;
      }
      for (const pid of Array.from(room.playerIds)) {
        this.leaveRoom(pid, 'Room was closed by server administrator.');
      }
      this.rooms.delete(roomId);
      this.logEvent('warn', 'admin', `Admin closed room "${room.name}" (${roomId})`, undefined, roomId);
      res.json({ ok: true, closedRoomId: roomId });
    });
  }

  public handleUpgrade(req: http.IncomingMessage, socket: import('node:stream').Duplex, head: Buffer): boolean {
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (parsed.pathname !== '/ws/multiplayer') return false;
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.wss.emit('connection', ws, req);
      });
      return true;
    } catch {
      socket.destroy();
      return true;
    }
  }

  // -------- WEBSOCKET SESSION & REAL-TIME EVENT ENGINE --------

  private setupWebSocketHandlers(): void {
    this.wss.on('connection', (ws) => {
      let authedPlayerId: string | null = null;

      // Require auth handshake within 10 seconds
      const authTimeout = setTimeout(() => {
        if (!authedPlayerId) {
          this.sendWs(ws, { type: 'error', code: 'AUTH_TIMEOUT', message: 'Authentication timed out.' });
          try {
            ws.close(4001, 'Auth timeout');
          } catch {
            // ignore
          }
        }
      }, 10_000);

      ws.on('message', (raw) => {
        const text = raw.toString('utf8');
        this.totalRxBytes += Buffer.byteLength(text, 'utf8');
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(text) as Record<string, unknown>;
        } catch {
          return;
        }
        const type = typeof msg.type === 'string' ? msg.type : '';

        if (type === 'auth') {
          const token = typeof msg.token === 'string' ? msg.token : '';
          const playerId = this.verifyPlayerToken(token);
          if (!playerId) {
            this.sendWs(ws, {
              type: 'auth_error',
              message: 'Invalid or expired session token. Please sign in again.',
            });
            try {
              ws.close(4002, 'Invalid token');
            } catch {
              // ignore
            }
            return;
          }
          const acc = this.store.accounts[playerId];
          if (!acc || this.isAccountBanned(acc)) {
            this.sendWs(ws, {
              type: 'auth_error',
              message: acc?.banReason
                ? `Account suspended: ${acc.banReason}`
                : 'Account is suspended.',
            });
            try {
              ws.close(4004, 'Banned');
            } catch {
              // ignore
            }
            return;
          }

          clearTimeout(authTimeout);

          // Duplicate session prevention: cleanly replace any older socket for this playerId
          const existing = this.sessions.get(playerId);
          let restoredRoomId: string | null = null;
          let restoredConvoyId: string | null = null;
          if (existing) {
            restoredRoomId = existing.roomId;
            restoredConvoyId = existing.convoyId;
            if (existing.roomId) {
              const prevRoom = this.rooms.get(existing.roomId);
              prevRoom?.playerIds.delete(playerId);
            }
            this.sendWs(existing.ws, {
              type: 'session_replaced',
              message: 'Signed in from another session or device.',
            });
            try {
              existing.ws.close(4009, 'Session replaced');
            } catch {
              // ignore
            }
            this.sessions.delete(playerId);
          } else {
            const grace = this.graceSlots.get(playerId);
            if (grace && grace.expiresAt > Date.now()) {
              restoredRoomId = this.rooms.has(grace.roomId) ? grace.roomId : null;
              restoredConvoyId =
                grace.convoyId && this.convoys.has(grace.convoyId) ? grace.convoyId : null;
              this.graceSlots.delete(playerId);
            }
          }

          authedPlayerId = playerId;
          const now = Date.now();
          acc.stats.sessionsJoined += 1;
          acc.lastSeenAt = now;

          const initialState: NetworkVehicleState = {
            playerId,
            displayName: acc.displayName,
            avatarBadge: acc.avatarBadge,
            vehicleId: acc.selectedVehicleId,
            customization: acc.customization,
            worldX: 0,
            y: 1.5,
            worldZ: 18,
            qx: 0,
            qy: 0,
            qz: 0,
            qw: 1,
            vx: 0,
            vy: 0,
            vz: 0,
            speedKmh: 0,
            steering: 0,
            throttle: 0,
            brake: 0,
            gear: 1,
            headlightsOn: false,
            highBeamOn: false,
            indicators: 'off',
            hornActive: false,
            damagePct: 0,
            districtId: acc.currentDistrict || 'kozhikode',
            convoyId: restoredConvoyId,
            serverTick: this.tickCounter,
            ts: now,
          };

          const sess: LivePlayerSession = {
            playerId,
            ws,
            connectedAt: now,
            lastPongAt: now,
            pingMs: 0,
            roomId: null,
            convoyId: null,
            vehicleState: initialState,
            lastValidatedStateAt: now,
            lastDeployAllowanceAt: now,
            anomalyCount: 0,
            lastStateSeq: 0,
            chatTimestamps: [],
            recoveryCooldowns: new Map(),
          };
          this.sessions.set(playerId, sess);

          this.sendWs(ws, {
            type: 'auth_ok',
            account: this.toPublicAccount(acc),
            tickRateHz: this.tickRateHz,
            serverTimeMs: now,
            serverPlayersCount: this.sessions.size,
            friends: this.buildFriendsList(playerId),
            incomingRequests: this.store.friendRequests.filter((r) => r.toPlayerId === playerId),
          });
          this.pushPendingInvites(playerId);
          this.notifyFriendsPresence(playerId);
          this.logEvent('info', 'ws', `WebSocket connected: ${acc.displayName} (${playerId})`, playerId);

          // Automatically restore previous room & convoy on quick reconnect!
          if (restoredRoomId && this.rooms.has(restoredRoomId)) {
            this.joinRoom(playerId, restoredRoomId, undefined, true);
            if (restoredConvoyId && this.convoys.has(restoredConvoyId)) {
              const convoy = this.convoys.get(restoredConvoyId)!;
              if (convoy.roomId === restoredRoomId && convoy.memberIds.includes(playerId)) {
                sess.convoyId = convoy.id;
                sess.vehicleState.convoyId = convoy.id;
                this.broadcastConvoyState(convoy);
              }
            }
          }
          return;
        }

        if (!authedPlayerId) {
          this.sendWs(ws, { type: 'error', code: 'UNAUTHENTICATED', message: 'Authenticate first.' });
          return;
        }
        const sess = this.sessions.get(authedPlayerId);
        if (!sess || sess.ws !== ws) return;

        this.handleAuthenticatedMessage(sess, type, msg);
      });

      ws.on('pong', () => {
        if (!authedPlayerId) return;
        const sess = this.sessions.get(authedPlayerId);
        if (sess && sess.ws === ws) {
          sess.lastPongAt = Date.now();
        }
      });

      ws.on('close', () => {
        clearTimeout(authTimeout);
        if (authedPlayerId) {
          this.handleDisconnect(authedPlayerId, ws, false);
        }
      });

      ws.on('error', (err) => {
        this.logEvent('error', 'ws', `Socket error: ${err.message}`, authedPlayerId ?? undefined);
      });
    });
  }

  private handleAuthenticatedMessage(
    sess: LivePlayerSession,
    type: string,
    msg: Record<string, unknown>
  ): void {
    const now = Date.now();
    sess.lastPongAt = now;

    switch (type) {
      case 'ping': {
        const clientTs = isFiniteNum(msg.clientTs) ? msg.clientTs : now;
        if (isFiniteNum(msg.lastPingMs)) {
          sess.pingMs = Math.max(0, Math.min(5000, Math.round(msg.lastPingMs)));
        }
        this.sendWs(sess.ws, {
          type: 'pong',
          clientTs,
          serverTs: now,
          serverPlayersCount: this.sessions.size,
        });
        return;
      }

      case 'join_room': {
        const roomId = sanitizeCleanText(msg.roomId, 64);
        const roomCode = sanitizeCleanText(msg.roomCode, 12).toUpperCase();
        const password = typeof msg.password === 'string' ? msg.password.trim() : undefined;
        let targetRoomId = roomId;
        if (!targetRoomId && roomCode) {
          for (const r of this.rooms.values()) {
            if (r.code === roomCode) {
              targetRoomId = r.id;
              break;
            }
          }
        }
        if (!targetRoomId) {
          this.sendWs(sess.ws, { type: 'room_error', message: 'Room not found.' });
          return;
        }
        this.joinRoom(sess.playerId, targetRoomId, password, false);
        return;
      }

      case 'leave_room': {
        this.leaveRoom(sess.playerId);
        return;
      }

      case 'state': {
        this.handleVehicleStateUpdate(sess, msg);
        return;
      }

      case 'world_deploy': {
        // Validated intentional teleport to Kerala district / MUD-01 hub or recovery
        if (isFiniteNum(msg.worldX) && isFiniteNum(msg.worldZ)) {
          sess.lastDeployAllowanceAt = now;
          sess.vehicleState.worldX = round2(Math.max(-350_000, Math.min(350_000, msg.worldX)));
          sess.vehicleState.worldZ = round2(Math.max(-350_000, Math.min(350_000, msg.worldZ)));
          if (isFiniteNum(msg.y)) sess.vehicleState.y = round2(Math.max(-50, Math.min(3500, msg.y)));
          if (typeof msg.districtId === 'string') {
            sess.vehicleState.districtId = sanitizeCleanText(msg.districtId, 32) || 'kozhikode';
          }
          sess.lastValidatedStateAt = now;
        }
        return;
      }

      case 'vehicle_switch': {
        const vehicleId = sanitizeCleanText(msg.vehicleId, 48);
        const acc = this.store.accounts[sess.playerId];
        if (!acc || !VALID_VEHICLE_IDS.has(vehicleId)) {
          this.totalAntiCheatFlags += 1;
          this.sendWs(sess.ws, { type: 'error', message: 'Invalid vehicle ID rejected.' });
          return;
        }
        if (!acc.ownedVehicles.includes(vehicleId)) {
          this.totalAntiCheatFlags += 1;
          this.logEvent('security', 'anti_cheat', `Blocked unowned WS vehicle switch to ${vehicleId}`, sess.playerId);
          this.sendWs(sess.ws, { type: 'error', message: 'Vehicle not owned by your account.' });
          return;
        }
        acc.selectedVehicleId = vehicleId;
        if (msg.customization) {
          acc.customization = sanitizeCustomization(msg.customization);
        }
        sess.vehicleState.vehicleId = vehicleId;
        sess.vehicleState.customization = acc.customization;
        this.persistStore();
        if (sess.roomId) {
          this.broadcastRoomRoster(sess.roomId);
        }
        return;
      }

      case 'horn': {
        const active = Boolean(msg.active);
        sess.vehicleState.hornActive = active;
        if (sess.roomId && active) {
          this.broadcastToRoom(
            sess.roomId,
            {
              type: 'player_horn',
              playerId: sess.playerId,
              displayName: sess.vehicleState.displayName,
              worldX: sess.vehicleState.worldX,
              worldZ: sess.vehicleState.worldZ,
              ts: now,
            },
            sess.playerId
          );
        }
        return;
      }

      case 'recovery_assist': {
        this.handleRecoveryAssist(sess, sanitizeCleanText(msg.targetPlayerId, 32));
        return;
      }

      case 'invite_send': {
        this.handleInviteSend(sess, msg);
        return;
      }

      case 'invite_respond': {
        this.handleInviteRespond(sess, sanitizeCleanText(msg.inviteId, 48), Boolean(msg.accept));
        return;
      }

      case 'convoy_create': {
        this.handleConvoyCreate(sess, sanitizeCleanText(msg.name, 42));
        return;
      }

      case 'convoy_join': {
        this.handleConvoyJoin(sess, sanitizeCleanText(msg.convoyId, 48));
        return;
      }

      case 'convoy_leave': {
        this.leaveConvoy(sess.playerId);
        return;
      }

      case 'convoy_promote': {
        this.handleConvoyPromote(sess, sanitizeCleanText(msg.targetPlayerId, 32));
        return;
      }

      case 'convoy_route_set': {
        this.handleConvoyRouteSet(sess, msg.route as Partial<ConvoySharedRoute>);
        return;
      }

      case 'convoy_route_clear': {
        this.handleConvoyRouteClear(sess);
        return;
      }

      case 'coop_create': {
        this.handleCoopCreate(sess, sanitizeCleanText(msg.missionId, 48));
        return;
      }

      case 'coop_join': {
        this.handleCoopJoin(sess, sanitizeCleanText(msg.role, 24) as CoopMissionRole);
        return;
      }

      case 'coop_role': {
        this.handleCoopRole(sess, sanitizeCleanText(msg.role, 24) as CoopMissionRole);
        return;
      }

      case 'coop_start': {
        this.handleCoopStart(sess);
        return;
      }

      case 'coop_cancel': {
        this.handleCoopCancel(sess);
        return;
      }

      case 'chat_send': {
        this.handleChatSend(sess, msg);
        return;
      }

      default:
        break;
    }
  }

  private joinRoom(
    playerId: string,
    roomId: string,
    password: string | undefined,
    isReconnect: boolean
  ): void {
    const sess = this.sessions.get(playerId);
    const acc = this.store.accounts[playerId];
    const room = this.rooms.get(roomId);
    if (!sess || !acc || !room) {
      if (sess) this.sendWs(sess.ws, { type: 'room_error', message: 'Room no longer exists.' });
      return;
    }

    if (sess.roomId === roomId && room.playerIds.has(playerId)) {
      const existingVehicles: NetworkVehicleState[] = [];
      for (const pid of room.playerIds) {
        if (pid === playerId) continue;
        const other = this.sessions.get(pid);
        if (other) existingVehicles.push(other.vehicleState);
      }
      const existingConvoys = Array.from(room.convoyIds)
        .map((cid) => this.convoys.get(cid))
        .filter((c): c is LiveConvoy => Boolean(c))
        .map((c) => this.buildConvoyState(c));
      this.sendWs(sess.ws, {
        type: 'room_joined',
        room: this.buildRoomSummary(room),
        players: existingVehicles,
        convoys: existingConvoys,
      });
      return;
    }

    if (!isReconnect) {
      if (room.playerIds.size >= room.maxPlayers) {
        this.sendWs(sess.ws, { type: 'room_error', message: 'This room is full.' });
        return;
      }
      if (room.visibility === 'friends' && room.ownerId !== playerId) {
        const ownerAcc = this.store.accounts[room.ownerId];
        if (!ownerAcc || !ownerAcc.friends.includes(playerId)) {
          this.sendWs(sess.ws, {
            type: 'room_error',
            message: 'This is a Friends-Only room. Only friends of the host can join.',
          });
          return;
        }
      }
      if (room.visibility === 'private' && room.ownerId !== playerId && room.passwordHashHex && room.passwordSaltHex) {
        if (!password) {
          this.sendWs(sess.ws, { type: 'room_error', message: 'Password required to join this private room.' });
          return;
        }
        const { hashHex } = hashSecret(password, room.passwordSaltHex);
        if (!timingSafeEquals(hashHex, room.passwordHashHex)) {
          this.sendWs(sess.ws, { type: 'room_error', message: 'Incorrect room password.' });
          return;
        }
      }
    }

    // Leave any prior room cleanly first
    if (sess.roomId && sess.roomId !== roomId) {
      this.leaveRoom(playerId);
    }

    room.playerIds.add(playerId);
    room.lastActiveAt = Date.now();
    sess.roomId = roomId;

    const reg = MULTIPLAYER_REGIONS.find((r) => r.id === room.regionKey) ?? MULTIPLAYER_REGIONS[0];
    // Give clean spawn offset so joining vehicles don't overlap each other
    const slotIdx = Math.max(0, room.playerIds.size - 1);
    const offsetX = ((slotIdx % 4) - 1.5) * 4.2;
    const offsetZ = Math.floor(slotIdx / 4) * 6.5;
    sess.vehicleState.worldX = round2(reg.spawnWorldX + offsetX);
    sess.vehicleState.worldZ = round2(reg.spawnWorldZ + offsetZ);
    sess.vehicleState.y = 1.6;
    sess.lastDeployAllowanceAt = Date.now();

    const roomSummary = this.buildRoomSummary(room);
    const initialVehicles: NetworkVehicleState[] = [];
    for (const pid of room.playerIds) {
      if (pid === playerId) continue;
      const other = this.sessions.get(pid);
      if (other) initialVehicles.push(other.vehicleState);
    }

    const roomConvoys = Array.from(room.convoyIds)
      .map((cid) => this.convoys.get(cid))
      .filter((c): c is LiveConvoy => Boolean(c))
      .map((c) => this.buildConvoyState(c));

    this.sendWs(sess.ws, {
      type: 'room_joined',
      room: roomSummary,
      spawn: {
        worldX: sess.vehicleState.worldX,
        worldZ: sess.vehicleState.worldZ,
        lat: reg.spawnLat,
        lon: reg.spawnLon,
        regionLabel: reg.label,
      },
      players: initialVehicles,
      convoys: roomConvoys,
    });

    this.broadcastToRoom(
      roomId,
      {
        type: 'player_joined',
        player: sess.vehicleState,
        room: roomSummary,
      },
      playerId
    );
    this.notifyFriendsPresence(playerId);
    this.logEvent('info', 'room', `${acc.displayName} joined "${room.name}"`, playerId, roomId);
  }

  private leaveRoom(playerId: string, reason?: string): void {
    const sess = this.sessions.get(playerId);
    if (!sess || !sess.roomId) return;
    const roomId = sess.roomId;
    const room = this.rooms.get(roomId);

    this.leaveConvoy(playerId);

    sess.roomId = null;
    if (room) {
      room.playerIds.delete(playerId);
      room.lastActiveAt = Date.now();
      this.broadcastToRoom(roomId, {
        type: 'player_left',
        playerId,
        room: this.buildRoomSummary(room),
      });

      // Clean up empty non-system rooms automatically
      if (!room.isSystemRoom && room.playerIds.size === 0) {
        this.rooms.delete(roomId);
      }
    }

    this.sendWs(sess.ws, { type: 'room_left', roomId, reason });
    this.notifyFriendsPresence(playerId);
  }

  private broadcastRoomRoster(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    this.broadcastToRoom(roomId, {
      type: 'room_updated',
      room: this.buildRoomSummary(room),
    });
  }

  private handleDisconnect(playerId: string, ws: WebSocket, permanent: boolean): void {
    const sess = this.sessions.get(playerId);
    if (!sess || sess.ws !== ws) return;

    const acc = this.store.accounts[playerId];
    if (acc) {
      acc.lastSeenAt = Date.now();
      acc.currentDistrict = sess.vehicleState.districtId;
      this.persistStore();
    }

    const oldRoomId = sess.roomId;
    const oldConvoyId = sess.convoyId;

    // Remove live vehicle immediately so NO frozen vehicle ever remains in the world!
    this.sessions.delete(playerId);

    if (oldRoomId) {
      const room = this.rooms.get(oldRoomId);
      if (room) {
        room.playerIds.delete(playerId);
        room.lastActiveAt = Date.now();
        this.broadcastToRoom(oldRoomId, {
          type: 'player_left',
          playerId,
          room: this.buildRoomSummary(room),
        });
      }
    }

    // Handle convoy leadership transfer cleanly if leader disconnects
    if (oldConvoyId) {
      const convoy = this.convoys.get(oldConvoyId);
      if (convoy) {
        if (permanent) {
          this.removeMemberFromConvoy(convoy, playerId);
        } else {
          // Keep slot briefly for reconnection, but transfer leadership immediately if another member is online
          if (convoy.leaderId === playerId) {
            const nextOnline = convoy.memberIds.find(
              (id) => id !== playerId && this.sessions.has(id)
            );
            if (nextOnline) {
              convoy.leaderId = nextOnline;
              const nextAcc = this.store.accounts[nextOnline];
              this.logEvent(
                'info',
                'convoy',
                `Convoy leadership auto-transferred to ${nextAcc?.displayName ?? nextOnline}`,
                nextOnline,
                convoy.roomId
              );
            }
          }
          this.broadcastConvoyState(convoy);
        }
      }
    }

    if (!permanent && oldRoomId) {
      this.graceSlots.set(playerId, {
        playerId,
        roomId: oldRoomId,
        convoyId: oldConvoyId,
        expiresAt: Date.now() + 45_000,
      });
    }

    this.notifyFriendsPresence(playerId);
    this.logEvent('info', 'ws', `Driver disconnected: ${acc?.displayName ?? playerId}`, playerId, oldRoomId ?? undefined);
  }

  // -------- SERVER-VALIDATED MOVEMENT & ANTI-CHEAT --------

  private handleVehicleStateUpdate(sess: LivePlayerSession, msg: Record<string, unknown>): void {
    const now = Date.now();
    if (
      !isFiniteNum(msg.worldX) ||
      !isFiniteNum(msg.y) ||
      !isFiniteNum(msg.worldZ) ||
      !isFiniteNum(msg.qx) ||
      !isFiniteNum(msg.qy) ||
      !isFiniteNum(msg.qz) ||
      !isFiniteNum(msg.qw)
    ) {
      return;
    }

    const prev = sess.vehicleState;
    const dtSec = Math.max(0.02, Math.min(3.0, (now - sess.lastValidatedStateAt) / 1000));
    const dx = msg.worldX - prev.worldX;
    const dz = msg.worldZ - prev.worldZ;
    const distM = Math.hypot(dx, dz);

    const cfg = getVehicleConfigById(prev.vehicleId);
    const topGear = cfg.gearRatios[cfg.gearRatios.length - 1] ?? 0.85;
    const theoreticalTopSpeedKmh = Math.max(
      85,
      Math.min(
        235,
        ((cfg.redlineRpm / Math.max(0.5, topGear * cfg.finalDriveRatio)) *
          (2 * Math.PI * cfg.wheelRadius)) /
          60 *
          3.6
      )
    );
    const maxAllowedSpeedKmh = theoreticalTopSpeedKmh * 1.48 + 38;
    const reportedSpeedKmh = isFiniteNum(msg.speedKmh) ? Math.abs(msg.speedKmh) : 0;
    const impliedSpeedKmh = (distM / dtSec) * 3.6;
    const withinDeployWindow = now - sess.lastDeployAllowanceAt < 3500;

    // Teleport & Speed anomaly detection
    if (!withinDeployWindow && (distM > 55 && impliedSpeedKmh > maxAllowedSpeedKmh * 1.35)) {
      sess.anomalyCount += 1;
      this.totalAntiCheatFlags += 1;
      this.logEvent(
        'security',
        'anti_cheat',
        `Teleport/speed anomaly from ${prev.displayName}: ${Math.round(distM)}m in ${dtSec.toFixed(2)}s (${Math.round(impliedSpeedKmh)} km/h > max ${Math.round(maxAllowedSpeedKmh)} km/h)`,
        sess.playerId,
        sess.roomId ?? undefined
      );
      this.sendWs(sess.ws, {
        type: 'reconcile',
        worldX: prev.worldX,
        y: prev.y,
        worldZ: prev.worldZ,
        reason: 'speed_or_teleport_anomaly',
        serverTick: this.tickCounter,
      });
      sess.lastValidatedStateAt = now;
      return;
    }

    if (reportedSpeedKmh > maxAllowedSpeedKmh) {
      sess.anomalyCount += 1;
      this.totalAntiCheatFlags += 1;
    }

    // Track real online distance driven for stats
    if (!withinDeployWindow && distM > 0.05 && distM < 40) {
      const acc = this.store.accounts[sess.playerId];
      if (acc) {
        acc.stats.totalOnlineKm = Math.round((acc.stats.totalOnlineKm + distM / 1000) * 100) / 100;
      }
    }

    // Normalize quaternion defensively
    const qLen = Math.hypot(msg.qx, msg.qy, msg.qz, msg.qw) || 1;
    const indicator: IndicatorMode =
      typeof msg.indicators === 'string' && VALID_INDICATORS.has(msg.indicators as IndicatorMode)
        ? (msg.indicators as IndicatorMode)
        : 'off';

    sess.vehicleState = {
      ...prev,
      worldX: round2(msg.worldX),
      y: round2(Math.max(-50, Math.min(3500, msg.y))),
      worldZ: round2(msg.worldZ),
      qx: round3(msg.qx / qLen),
      qy: round3(msg.qy / qLen),
      qz: round3(msg.qz / qLen),
      qw: round3(msg.qw / qLen),
      vx: isFiniteNum(msg.vx) ? round2(Math.max(-90, Math.min(90, msg.vx))) : 0,
      vy: isFiniteNum(msg.vy) ? round2(Math.max(-50, Math.min(50, msg.vy))) : 0,
      vz: isFiniteNum(msg.vz) ? round2(Math.max(-90, Math.min(90, msg.vz))) : 0,
      speedKmh: round2(Math.min(maxAllowedSpeedKmh, reportedSpeedKmh)),
      steering: isFiniteNum(msg.steering) ? round3(Math.max(-1, Math.min(1, msg.steering))) : 0,
      throttle: isFiniteNum(msg.throttle) ? round2(Math.max(0, Math.min(1, msg.throttle))) : 0,
      brake: isFiniteNum(msg.brake) ? round2(Math.max(0, Math.min(1, msg.brake))) : 0,
      gear: isFiniteNum(msg.gear) ? Math.max(-1, Math.min(8, Math.round(msg.gear))) : 1,
      headlightsOn: Boolean(msg.headlightsOn),
      highBeamOn: Boolean(msg.highBeamOn),
      indicators: indicator,
      hornActive: Boolean(msg.hornActive),
      damagePct: isFiniteNum(msg.damagePct) ? Math.max(0, Math.min(100, Math.round(msg.damagePct))) : 0,
      districtId: sanitizeCleanText(msg.districtId, 32) || prev.districtId,
      convoyId: sess.convoyId,
      serverTick: this.tickCounter,
      ts: now,
    };
    if (isFiniteNum(msg.seq)) {
      sess.lastStateSeq = Math.round(msg.seq);
    }
    sess.lastValidatedStateAt = now;
  }

  // -------- COOPERATIVE RECOVERY ASSIST --------

  private handleRecoveryAssist(sess: LivePlayerSession, targetPlayerId: string): void {
    if (!targetPlayerId || targetPlayerId === sess.playerId || !sess.roomId) return;
    const target = this.sessions.get(targetPlayerId);
    if (!target || target.roomId !== sess.roomId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Target player is not in your room.' });
      return;
    }
    const dist = Math.hypot(
      sess.vehicleState.worldX - target.vehicleState.worldX,
      sess.vehicleState.worldZ - target.vehicleState.worldZ
    );
    if (dist > 35) {
      this.sendWs(sess.ws, {
        type: 'error',
        message: `Drive closer (${Math.round(dist)}m away — must be within 35m) to recover this vehicle.`,
      });
      return;
    }
    const now = Date.now();
    const lastAssist = sess.recoveryCooldowns.get(targetPlayerId) ?? 0;
    if (now - lastAssist < 45_000) {
      this.sendWs(sess.ws, {
        type: 'error',
        message: 'Recovery assist cooldown active for this driver (45s).',
      });
      return;
    }
    sess.recoveryCooldowns.set(targetPlayerId, now);

    const helperAcc = this.store.accounts[sess.playerId];
    const rewardInr = 450;
    if (helperAcc) {
      helperAcc.serverWalletInr += rewardInr;
      helperAcc.stats.recoveriesAssisted += 1;
      helperAcc.stats.totalEarnedInr += rewardInr;
      this.persistStore();
    }

    this.sendWs(target.ws, {
      type: 'recovery_received',
      fromPlayerId: sess.playerId,
      fromDisplayName: sess.vehicleState.displayName,
    });
    this.sendWs(sess.ws, {
      type: 'wallet_sync',
      serverWalletInr: helperAcc?.serverWalletInr ?? 0,
      deltaInr: rewardInr,
      reason: `Recovered ${target.vehicleState.displayName}`,
    });
    this.broadcastToRoom(sess.roomId, {
      type: 'system_notice',
      text: `${sess.vehicleState.displayName} recovered ${target.vehicleState.displayName}'s vehicle! (+₹${rewardInr})`,
      ts: now,
    });
  }

  // -------- INVITATIONS --------

  private handleInviteSend(sess: LivePlayerSession, msg: Record<string, unknown>): void {
    const targetId = sanitizeCleanText(msg.targetPlayerId, 32);
    const kind =
      msg.kind === 'convoy' || msg.kind === 'coop_mission' ? msg.kind : ('room' as const);
    if (!targetId || targetId === sess.playerId || !sess.roomId) return;
    const targetAcc = this.store.accounts[targetId];
    const room = this.rooms.get(sess.roomId);
    if (!targetAcc || !room) return;
    if (targetAcc.blockedIds.includes(sess.playerId)) return;

    const convoy = sess.convoyId ? this.convoys.get(sess.convoyId) : null;
    const now = Date.now();
    const inv: RoomInvitationRecord = {
      id: `inv-${crypto.randomBytes(5).toString('hex')}`,
      kind,
      fromPlayerId: sess.playerId,
      fromDisplayName: sess.vehicleState.displayName,
      roomId: room.id,
      roomCode: room.code,
      roomName: room.name,
      convoyId: convoy?.id,
      convoyName: convoy?.name,
      missionTitle: convoy?.activeMission?.title,
      createdAt: now,
      expiresAt: now + 5 * 60_000,
    };

    const existing = (this.invitations.get(targetId) ?? []).filter((i) => i.expiresAt > now);
    existing.unshift(inv);
    this.invitations.set(targetId, existing.slice(0, 12));
    this.pushPendingInvites(targetId);
    this.sendWs(sess.ws, {
      type: 'system_notice',
      text: `Invitation sent to ${targetAcc.displayName}.`,
      ts: now,
    });
  }

  private handleInviteRespond(sess: LivePlayerSession, inviteId: string, accept: boolean): void {
    const list = this.invitations.get(sess.playerId) ?? [];
    const idx = list.findIndex((i) => i.id === inviteId);
    if (idx === -1) return;
    const inv = list[idx];
    list.splice(idx, 1);
    this.invitations.set(sess.playerId, list);
    this.pushPendingInvites(sess.playerId);

    if (!accept || inv.expiresAt < Date.now()) return;
    if (!this.rooms.has(inv.roomId)) {
      this.sendWs(sess.ws, { type: 'room_error', message: 'Invited room is no longer active.' });
      return;
    }

    // Bypass private password when explicitly invited by a room member
    this.joinRoom(sess.playerId, inv.roomId, undefined, true);
    if ((inv.kind === 'convoy' || inv.kind === 'coop_mission') && inv.convoyId) {
      this.handleConvoyJoin(sess, inv.convoyId);
    }
  }

  // -------- CONVOY SYSTEM --------

  private handleConvoyCreate(sess: LivePlayerSession, rawName: string): void {
    if (!sess.roomId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Join a multiplayer room before creating a convoy.' });
      return;
    }
    if (sess.convoyId) {
      this.leaveConvoy(sess.playerId);
    }
    const room = this.rooms.get(sess.roomId);
    if (!room) return;
    const name = rawName || `${sess.vehicleState.displayName}'s Convoy`;
    const id = `cnv-${crypto.randomBytes(4).toString('hex')}`;
    const convoy: LiveConvoy = {
      id,
      name,
      roomId: room.id,
      leaderId: sess.playerId,
      memberIds: [sess.playerId],
      sharedRoute: null,
      activeMission: null,
      createdAt: Date.now(),
    };
    this.convoys.set(id, convoy);
    room.convoyIds.add(id);
    sess.convoyId = id;
    sess.vehicleState.convoyId = id;

    const acc = this.store.accounts[sess.playerId];
    if (acc) {
      acc.stats.convoysLed += 1;
      this.persistStore();
    }

    this.broadcastConvoyState(convoy);
    this.broadcastRoomConvoys(room.id);
    this.logEvent('info', 'convoy', `Convoy "${name}" created by ${sess.vehicleState.displayName}`, sess.playerId, room.id);
  }

  private handleConvoyJoin(sess: LivePlayerSession, convoyId: string): void {
    const convoy = this.convoys.get(convoyId);
    if (!convoy || !sess.roomId || convoy.roomId !== sess.roomId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Convoy not found in your current room.' });
      return;
    }
    if (convoy.memberIds.length >= 8) {
      this.sendWs(sess.ws, { type: 'error', message: 'Convoy is full (max 8 drivers).' });
      return;
    }
    if (sess.convoyId && sess.convoyId !== convoyId) {
      this.leaveConvoy(sess.playerId);
    }
    if (!convoy.memberIds.includes(sess.playerId)) {
      convoy.memberIds.push(sess.playerId);
    }
    sess.convoyId = convoy.id;
    sess.vehicleState.convoyId = convoy.id;

    this.broadcastConvoyState(convoy);
    this.broadcastRoomConvoys(convoy.roomId);
    this.broadcastConvoyNotice(convoy, `${sess.vehicleState.displayName} joined the convoy.`);
  }

  private leaveConvoy(playerId: string): void {
    const sess = this.sessions.get(playerId);
    const convoyId = sess?.convoyId;
    if (!convoyId) return;
    const convoy = this.convoys.get(convoyId);
    if (sess) {
      sess.convoyId = null;
      sess.vehicleState.convoyId = null;
      this.sendWs(sess.ws, { type: 'convoy_state', convoy: null });
    }
    if (convoy) {
      this.removeMemberFromConvoy(convoy, playerId);
    }
  }

  private removeMemberFromConvoy(convoy: LiveConvoy, playerId: string): void {
    convoy.memberIds = convoy.memberIds.filter((id) => id !== playerId);
    if (convoy.activeMission && convoy.activeMission.status === 'lobby') {
      convoy.activeMission.participants = convoy.activeMission.participants.filter(
        (p) => p.playerId !== playerId
      );
    }
    if (convoy.memberIds.length === 0) {
      this.convoys.delete(convoy.id);
      const room = this.rooms.get(convoy.roomId);
      if (room) {
        room.convoyIds.delete(convoy.id);
        this.broadcastRoomConvoys(room.id);
      }
      return;
    }
    if (convoy.leaderId === playerId) {
      const nextOnline =
        convoy.memberIds.find((id) => this.sessions.has(id)) ?? convoy.memberIds[0];
      convoy.leaderId = nextOnline;
      const acc = this.store.accounts[nextOnline];
      this.broadcastConvoyNotice(
        convoy,
        `${acc?.displayName ?? 'A member'} is now the Convoy Leader.`
      );
    }
    this.broadcastConvoyState(convoy);
    this.broadcastRoomConvoys(convoy.roomId);
  }

  private handleConvoyPromote(sess: LivePlayerSession, targetPlayerId: string): void {
    if (!sess.convoyId) return;
    const convoy = this.convoys.get(sess.convoyId);
    if (!convoy || convoy.leaderId !== sess.playerId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Only the Convoy Leader can promote another leader.' });
      return;
    }
    if (!convoy.memberIds.includes(targetPlayerId)) return;
    convoy.leaderId = targetPlayerId;
    const acc = this.store.accounts[targetPlayerId];
    this.broadcastConvoyState(convoy);
    this.broadcastConvoyNotice(convoy, `${acc?.displayName ?? targetPlayerId} was promoted to Convoy Leader.`);
  }

  private handleConvoyRouteSet(sess: LivePlayerSession, rawRoute: Partial<ConvoySharedRoute>): void {
    if (!sess.convoyId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Create or join a convoy to share GPS routes.' });
      return;
    }
    const convoy = this.convoys.get(sess.convoyId);
    if (!convoy || convoy.leaderId !== sess.playerId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Only the Convoy Leader can set the shared convoy route.' });
      return;
    }
    if (
      !rawRoute ||
      !Array.isArray(rawRoute.originLatLon) ||
      !Array.isArray(rawRoute.destLatLon) ||
      !Array.isArray(rawRoute.destWorldXZ) ||
      !Array.isArray(rawRoute.polylineLatLon) ||
      rawRoute.polylineLatLon.length < 2
    ) {
      this.sendWs(sess.ws, { type: 'error', message: 'Invalid road-graph route payload.' });
      return;
    }

    // Cap polyline size for clean mobile bandwidth (downsample if > 180 points)
    const rawPts = rawRoute.polylineLatLon.filter(
      (pt): pt is [number, number] => Array.isArray(pt) && isFiniteNum(pt[0]) && isFiniteNum(pt[1])
    );
    if (rawPts.length < 2) return;
    const step = Math.max(1, Math.ceil(rawPts.length / 180));
    const sampled: [number, number][] = [];
    for (let i = 0; i < rawPts.length; i += step) {
      sampled.push([Number(rawPts[i][0].toFixed(5)), Number(rawPts[i][1].toFixed(5))]);
    }
    const last = rawPts[rawPts.length - 1];
    if (sampled[sampled.length - 1][0] !== Number(last[0].toFixed(5))) {
      sampled.push([Number(last[0].toFixed(5)), Number(last[1].toFixed(5))]);
    }

    convoy.sharedRoute = {
      id: `rt-${crypto.randomBytes(4).toString('hex')}`,
      destLabel: sanitizeCleanText(rawRoute.destLabel, 80) || 'Kerala Destination',
      originLatLon: [Number(rawRoute.originLatLon[0]), Number(rawRoute.originLatLon[1])],
      destLatLon: [Number(rawRoute.destLatLon[0]), Number(rawRoute.destLatLon[1])],
      destWorldXZ: [round2(Number(rawRoute.destWorldXZ[0])), round2(Number(rawRoute.destWorldXZ[1]))],
      polylineLatLon: sampled,
      totalDistanceKm: round2(Math.max(0.1, Number(rawRoute.totalDistanceKm) || 1)),
      estimatedMinutes: Math.max(1, Math.round(Number(rawRoute.estimatedMinutes) || 2)),
      highwaysUsed: Array.isArray(rawRoute.highwaysUsed)
        ? rawRoute.highwaysUsed.slice(0, 8).map((h) => sanitizeCleanText(h, 32)).filter(Boolean)
        : [],
      setByPlayerId: sess.playerId,
      setByName: sess.vehicleState.displayName,
      updatedAt: Date.now(),
    };

    this.broadcastConvoyState(convoy);
    this.broadcastConvoyNotice(
      convoy,
      `Shared GPS route updated: ${convoy.sharedRoute.destLabel} (${convoy.sharedRoute.totalDistanceKm} km).`
    );
  }

  private handleConvoyRouteClear(sess: LivePlayerSession): void {
    if (!sess.convoyId) return;
    const convoy = this.convoys.get(sess.convoyId);
    if (!convoy || convoy.leaderId !== sess.playerId) return;
    convoy.sharedRoute = null;
    this.broadcastConvoyState(convoy);
    this.broadcastConvoyNotice(convoy, 'Shared convoy GPS route cleared.');
  }

  private broadcastConvoyNotice(convoy: LiveConvoy, text: string): void {
    const ts = Date.now();
    for (const pid of convoy.memberIds) {
      this.sendToPlayer(pid, { type: 'system_notice', text, ts });
    }
  }

  private broadcastRoomConvoys(roomId: string): void {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const convoys = Array.from(room.convoyIds)
      .map((cid) => this.convoys.get(cid))
      .filter((c): c is LiveConvoy => Boolean(c))
      .map((c) => this.buildConvoyState(c));
    this.broadcastToRoom(roomId, { type: 'room_convoys', convoys });
  }

  // -------- COOPERATIVE MISSIONS ENGINE (SERVER-VALIDATED) --------

  private handleCoopCreate(sess: LivePlayerSession, missionId: string): void {
    if (!sess.roomId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Join a multiplayer room first.' });
      return;
    }
    const def = getCoopMissionById(missionId);
    if (!def) {
      this.sendWs(sess.ws, { type: 'error', message: 'Unknown cooperative mission.' });
      return;
    }
    // Auto-create a convoy if the player isn't in one yet
    if (!sess.convoyId) {
      this.handleConvoyCreate(sess, `${sess.vehicleState.displayName}'s Mission Convoy`);
    }
    const convoy = sess.convoyId ? this.convoys.get(sess.convoyId) : null;
    if (!convoy) return;
    if (convoy.leaderId !== sess.playerId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Only the Convoy Leader can create a cooperative mission.' });
      return;
    }
    if (convoy.activeMission && convoy.activeMission.status === 'active') {
      this.sendWs(sess.ws, { type: 'error', message: 'Finish or cancel the active co-op mission first.' });
      return;
    }

    const runId = `run-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const participants = convoy.memberIds
      .slice(0, def.maxPlayers)
      .map((pid, idx) => {
        const s = this.sessions.get(pid);
        const a = this.store.accounts[pid];
        const role = def.recommendedRoles[idx % def.recommendedRoles.length] ?? 'lead_hauler';
        return {
          playerId: pid,
          displayName: a?.displayName ?? pid,
          vehicleId: s?.vehicleState.vehicleId ?? a?.selectedVehicleId ?? 'malabar-4x4-mk1',
          role,
          cargoLoaded: false,
          delivered: false,
          deliveredAt: null,
          distanceToTargetM: 0,
          rewardInr: 0,
        };
      });

    convoy.activeMission = {
      runId,
      missionId: def.id,
      title: def.title,
      type: def.type,
      status: 'lobby',
      convoyId: convoy.id,
      roomId: convoy.roomId,
      hostPlayerId: sess.playerId,
      startedAt: null,
      completedAt: null,
      deadlineAt: null,
      pickup: { ...def.pickup },
      delivery: { ...def.delivery },
      participants,
      totalPayoutInr: 0,
      verifiedByServer: true,
    };

    this.broadcastConvoyState(convoy);
    this.broadcastConvoyNotice(
      convoy,
      `Co-op Mission staged: ${def.title}. Pick your role and wait for leader to start!`
    );
  }

  private handleCoopJoin(sess: LivePlayerSession, role: CoopMissionRole): void {
    if (!sess.convoyId) return;
    const convoy = this.convoys.get(sess.convoyId);
    const mission = convoy?.activeMission;
    if (!convoy || !mission || mission.status !== 'lobby') return;
    const def = getCoopMissionById(mission.missionId);
    if (!def) return;

    const cleanRole: CoopMissionRole = VALID_ROLES.has(role) ? role : 'heavy_support';
    const existing = mission.participants.find((p) => p.playerId === sess.playerId);
    if (existing) {
      existing.role = cleanRole;
      existing.vehicleId = sess.vehicleState.vehicleId;
    } else if (mission.participants.length < def.maxPlayers) {
      mission.participants.push({
        playerId: sess.playerId,
        displayName: sess.vehicleState.displayName,
        vehicleId: sess.vehicleState.vehicleId,
        role: cleanRole,
        cargoLoaded: false,
        delivered: false,
        deliveredAt: null,
        distanceToTargetM: 0,
        rewardInr: 0,
      });
    }
    this.broadcastConvoyState(convoy);
  }

  private handleCoopRole(sess: LivePlayerSession, role: CoopMissionRole): void {
    if (!VALID_ROLES.has(role) || !sess.convoyId) return;
    const convoy = this.convoys.get(sess.convoyId);
    const mission = convoy?.activeMission;
    if (!convoy || !mission || mission.status !== 'lobby') return;
    const part = mission.participants.find((p) => p.playerId === sess.playerId);
    if (!part) return;
    part.role = role;
    this.broadcastConvoyState(convoy);
  }

  private handleCoopStart(sess: LivePlayerSession): void {
    if (!sess.convoyId) return;
    const convoy = this.convoys.get(sess.convoyId);
    const mission = convoy?.activeMission;
    if (!convoy || !mission || mission.status !== 'lobby') return;
    if (convoy.leaderId !== sess.playerId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Only the Convoy Leader can start the mission.' });
      return;
    }
    const def = getCoopMissionById(mission.missionId);
    if (!def) return;
    if (mission.participants.length < def.minPlayers) {
      this.sendWs(sess.ws, {
        type: 'error',
        message: `At least ${def.minPlayers} driver(s) required to start this mission.`,
      });
      return;
    }
    const now = Date.now();
    mission.status = 'active';
    mission.startedAt = now;
    mission.deadlineAt = now + def.timeLimitSec * 1000;
    this.broadcastConvoyState(convoy);
    this.broadcastConvoyNotice(
      convoy,
      `Co-op Mission STARTED: ${def.title}! Proceed to ${def.pickup.name} to load cargo.`
    );
    this.logEvent('info', 'coop', `Started co-op mission ${def.id} (${mission.runId})`, sess.playerId, convoy.roomId);
  }

  private handleCoopCancel(sess: LivePlayerSession): void {
    if (!sess.convoyId) return;
    const convoy = this.convoys.get(sess.convoyId);
    if (!convoy || convoy.leaderId !== sess.playerId) return;
    convoy.activeMission = null;
    this.broadcastConvoyState(convoy);
    this.broadcastConvoyNotice(convoy, 'Cooperative mission cancelled by convoy leader.');
  }

  private evaluateActiveCoopMissions(): void {
    const now = Date.now();
    for (const convoy of this.convoys.values()) {
      const m = convoy.activeMission;
      if (!m || m.status !== 'active') continue;
      const def = getCoopMissionById(m.missionId);
      if (!def) continue;

      if (m.deadlineAt && now > m.deadlineAt) {
        m.status = 'failed';
        this.broadcastConvoyState(convoy);
        this.broadcastConvoyNotice(convoy, `Co-op mission "${m.title}" timed out.`);
        continue;
      }

      let changed = false;
      let onlineParticipants = 0;
      let deliveredCount = 0;

      for (const part of m.participants) {
        const ps = this.sessions.get(part.playerId);
        if (!ps) continue;
        onlineParticipants += 1;

        if (!part.cargoLoaded) {
          const distPickup = Math.hypot(
            ps.vehicleState.worldX - m.pickup.worldX,
            ps.vehicleState.worldZ - m.pickup.worldZ
          );
          const rounded = Math.round(distPickup);
          if (Math.abs(part.distanceToTargetM - rounded) >= 4) {
            part.distanceToTargetM = rounded;
            changed = true;
          }
          // Server-validated pickup proximity & safe loading speed
          if (distPickup <= m.pickup.radiusM + 10 && ps.vehicleState.speedKmh < 24) {
            part.cargoLoaded = true;
            changed = true;
            this.broadcastConvoyNotice(
              convoy,
              `${part.displayName} loaded cargo at ${m.pickup.name}!`
            );
          }
        } else if (!part.delivered) {
          const distDel = Math.hypot(
            ps.vehicleState.worldX - m.delivery.worldX,
            ps.vehicleState.worldZ - m.delivery.worldZ
          );
          const rounded = Math.round(distDel);
          if (Math.abs(part.distanceToTargetM - rounded) >= 4) {
            part.distanceToTargetM = rounded;
            changed = true;
          }
          // Server-validated delivery proximity & safe stop speed
          if (distDel <= m.delivery.radiusM + 12 && ps.vehicleState.speedKmh < 24) {
            part.delivered = true;
            part.deliveredAt = now;
            part.distanceToTargetM = 0;
            changed = true;
            this.broadcastConvoyNotice(
              convoy,
              `${part.displayName} delivered cargo to ${m.delivery.name}!`
            );
          }
        }

        if (part.delivered) deliveredCount += 1;
      }

      // Server-authoritative completion & anti-duplicate reward payout!
      if (onlineParticipants > 0 && deliveredCount >= onlineParticipants) {
        if (this.store.completedCoopRunIds.includes(m.runId)) {
          m.status = 'completed';
          continue;
        }
        this.store.completedCoopRunIds.push(m.runId);
        if (this.store.completedCoopRunIds.length > 3000) {
          this.store.completedCoopRunIds.splice(0, 500);
        }

        m.status = 'completed';
        m.completedAt = now;
        const extraMembers = Math.max(0, deliveredCount - 1);
        let totalPayout = 0;

        for (const part of m.participants) {
          if (!part.delivered) continue;
          const roleBonusMult = 1 + (COOP_ROLE_META[part.role]?.bonusPct ?? 10) / 100;
          const rawPay =
            (def.baseRewardPerPlayerInr + extraMembers * def.convoyBonusPerExtraMemberInr) *
            roleBonusMult;
          const payoutInr = Math.round(rawPay / 50) * 50;
          part.rewardInr = payoutInr;
          totalPayout += payoutInr;

          const acc = this.store.accounts[part.playerId];
          if (acc) {
            acc.serverWalletInr += payoutInr;
            acc.stats.coopMissionsCompleted += 1;
            acc.stats.totalEarnedInr += payoutInr;
            this.sendToPlayer(part.playerId, {
              type: 'wallet_sync',
              serverWalletInr: acc.serverWalletInr,
              deltaInr: payoutInr,
              reason: `Co-op Mission Complete: ${m.title}`,
              runId: m.runId,
            });
          }
        }
        m.totalPayoutInr = totalPayout;
        this.persistStore();

        this.broadcastConvoyState(convoy);
        this.broadcastConvoyNotice(
          convoy,
          `CO-OP MISSION COMPLETE! "${m.title}" verified by server — Total Convoy Payout ₹${totalPayout.toLocaleString('en-IN')}.`
        );
        this.logEvent(
          'info',
          'coop',
          `Verified co-op completion ${m.runId} (${deliveredCount} drivers, ₹${totalPayout})`,
          convoy.leaderId,
          convoy.roomId
        );
      } else if (changed) {
        this.broadcastConvoyState(convoy);
      }
    }
  }

  // -------- MULTIPLAYER CHAT (RATE-LIMITED & SANITIZED) --------

  private handleChatSend(sess: LivePlayerSession, msg: Record<string, unknown>): void {
    const now = Date.now();
    sess.chatTimestamps = sess.chatTimestamps.filter((t) => now - t < 10_000);
    if (sess.chatTimestamps.length >= 5) {
      this.sendWs(sess.ws, {
        type: 'error',
        message: 'Chat rate limit reached. Wait a few seconds before sending again.',
      });
      return;
    }

    const text = sanitizeCleanText(msg.text, 220);
    if (!text) return;
    sess.chatTimestamps.push(now);

    const channel: ChatChannel =
      msg.channel === 'convoy' || msg.channel === 'direct' ? msg.channel : 'room';
    const senderAcc = this.store.accounts[sess.playerId];
    if (!senderAcc) return;

    const record: ChatMessageRecord = {
      id: `msg-${now}-${crypto.randomBytes(3).toString('hex')}`,
      channel,
      roomId: sess.roomId,
      convoyId: sess.convoyId,
      fromPlayerId: sess.playerId,
      fromDisplayName: senderAcc.displayName,
      text,
      ts: now,
    };

    if (channel === 'direct') {
      const targetId = sanitizeCleanText(msg.toPlayerId, 32);
      const targetAcc = this.store.accounts[targetId];
      if (!targetAcc) {
        this.sendWs(sess.ws, { type: 'error', message: 'Direct message recipient not found.' });
        return;
      }
      if (targetAcc.blockedIds.includes(sess.playerId)) {
        this.sendWs(sess.ws, { type: 'error', message: 'Cannot send message to this player.' });
        return;
      }
      record.toPlayerId = targetId;
      record.toDisplayName = targetAcc.displayName;
      this.sendToPlayer(targetId, { type: 'chat_message', message: record });
      this.sendWs(sess.ws, { type: 'chat_message', message: record });
      return;
    }

    if (channel === 'convoy') {
      if (!sess.convoyId) {
        this.sendWs(sess.ws, { type: 'error', message: 'Join a convoy to use convoy chat.' });
        return;
      }
      const convoy = this.convoys.get(sess.convoyId);
      if (!convoy) return;
      for (const pid of convoy.memberIds) {
        const rAcc = this.store.accounts[pid];
        if (rAcc && rAcc.blockedIds.includes(sess.playerId)) continue;
        this.sendToPlayer(pid, { type: 'chat_message', message: record });
      }
      return;
    }

    // Room chat
    if (!sess.roomId) {
      this.sendWs(sess.ws, { type: 'error', message: 'Join a room to chat.' });
      return;
    }
    const room = this.rooms.get(sess.roomId);
    if (!room) return;
    for (const pid of room.playerIds) {
      const rAcc = this.store.accounts[pid];
      if (rAcc && rAcc.blockedIds.includes(sess.playerId)) continue;
      this.sendToPlayer(pid, { type: 'chat_message', message: record });
    }
  }

  // -------- AUTHORITATIVE TICK LOOP (INTEREST MANAGEMENT + CO-OP EVAL) --------

  private startLoops(): void {
    const intervalMs = Math.round(1000 / this.tickRateHz);
    this.tickInterval = setInterval(() => {
      this.tickCounter += 1;
      this.broadcastRoomSnapshots();
      if (this.tickCounter % 5 === 0) {
        this.evaluateActiveCoopMissions();
      }
    }, intervalMs);
    this.tickInterval.unref?.();

    // Heartbeat timeout, grace slot expiry & room GC (every 10 seconds)
    this.gcInterval = setInterval(() => {
      const now = Date.now();

      // Send protocol-level WS ping & drop unresponsive zombie connections (> 35s silence)
      for (const [pid, sess] of Array.from(this.sessions.entries())) {
        if (now - sess.lastPongAt > 35_000) {
          this.logEvent('warn', 'timeout', `Timed out stale session for ${pid}`, pid, sess.roomId ?? undefined);
          try {
            sess.ws.terminate();
          } catch {
            // ignore
          }
          this.handleDisconnect(pid, sess.ws, false);
        } else if (sess.ws.readyState === 1) {
          try {
            sess.ws.ping();
          } catch {
            // ignore
          }
        }
      }

      // Expire reconnect grace slots & clean up abandoned convoy memberships
      for (const [pid, slot] of Array.from(this.graceSlots.entries())) {
        if (slot.expiresAt <= now) {
          this.graceSlots.delete(pid);
          if (slot.convoyId) {
            const convoy = this.convoys.get(slot.convoyId);
            if (convoy && !this.sessions.has(pid)) {
              this.removeMemberFromConvoy(convoy, pid);
            }
          }
        }
      }

      // Clean up empty non-system rooms older than 2 minutes
      for (const [rid, room] of Array.from(this.rooms.entries())) {
        if (!room.isSystemRoom && room.playerIds.size === 0 && now - room.lastActiveAt > 120_000) {
          this.rooms.delete(rid);
        }
      }
    }, 10_000);
    this.gcInterval.unref?.();
  }

  /**
   * Adaptive distance-based interest management:
   * - Nearby players (< 250m): full tick rate (15 Hz)
   * - Mid-range players (250m – 1200m): half tick rate (7.5 Hz)
   * - Distant Kerala players (> 1200m): 3 Hz for map & convoy GPS tracking
   */
  private broadcastRoomSnapshots(): void {
    const tick = this.tickCounter;
    const isHalfTick = tick % 2 === 0;
    const isSlowTick = tick % 5 === 0;

    for (const room of this.rooms.values()) {
      if (room.playerIds.size < 2) continue;

      const activeSessions: LivePlayerSession[] = [];
      for (const pid of room.playerIds) {
        const s = this.sessions.get(pid);
        if (s && s.ws.readyState === 1) activeSessions.push(s);
      }
      if (activeSessions.length < 2) continue;

      for (const recipient of activeSessions) {
        const rx = recipient.vehicleState.worldX;
        const rz = recipient.vehicleState.worldZ;
        const batch: NetworkVehicleState[] = [];

        for (const other of activeSessions) {
          if (other.playerId === recipient.playerId) continue;
          const dist = Math.hypot(
            other.vehicleState.worldX - rx,
            other.vehicleState.worldZ - rz
          );
          if (dist <= 250) {
            batch.push(other.vehicleState);
          } else if (dist <= 1200) {
            if (isHalfTick) batch.push(other.vehicleState);
          } else if (isSlowTick) {
            batch.push(other.vehicleState);
          }
        }

        if (batch.length > 0) {
          this.sendWs(recipient.ws, {
            type: 'snapshot',
            tick,
            ts: Date.now(),
            players: batch,
          });
        }
      }
    }
  }

  private buildAdminOverview(): AdminMultiplayerOverview {
    const now = Date.now();
    const players = Array.from(this.sessions.values()).map((s) => {
      const acc = this.store.accounts[s.playerId];
      const room = s.roomId ? this.rooms.get(s.roomId) : null;
      return {
        playerId: s.playerId,
        username: acc?.username ?? s.playerId,
        displayName: acc?.displayName ?? s.vehicleState.displayName,
        vehicleId: s.vehicleState.vehicleId,
        roomId: s.roomId,
        roomName: room?.name ?? null,
        convoyId: s.convoyId,
        districtId: s.vehicleState.districtId,
        pingMs: s.pingMs,
        speedKmh: Math.round(s.vehicleState.speedKmh),
        anomalyCount: s.anomalyCount,
        connectedAt: s.connectedAt,
        bannedUntil: acc && this.isAccountBanned(acc) ? acc.bannedUntil : null,
      };
    });

    const avgLatencyMs =
      players.length > 0
        ? Math.round(players.reduce((sum, p) => sum + p.pingMs, 0) / players.length)
        : 0;

    const bans = Object.values(this.store.accounts)
      .filter((a) => this.isAccountBanned(a))
      .map((a) => ({
        playerId: a.playerId,
        displayName: a.displayName,
        reason: a.banReason || 'Moderation ban',
        bannedUntil: a.bannedUntil!,
        issuedAt: a.banIssuedAt ?? a.lastSeenAt,
      }));

    let activeCoopMissionCount = 0;
    const convoys: ConvoyState[] = [];
    for (const c of this.convoys.values()) {
      convoys.push(this.buildConvoyState(c));
      if (c.activeMission && c.activeMission.status === 'active') {
        activeCoopMissionCount += 1;
      }
    }

    return {
      serverStartedAt: this.serverStartedAt,
      uptimeSec: Math.round((now - this.serverStartedAt) / 1000),
      tickRateHz: this.tickRateHz,
      activePlayerCount: players.length,
      registeredAccountCount: Object.keys(this.store.accounts).length,
      activeRoomCount: this.rooms.size,
      activeConvoyCount: convoys.length,
      activeCoopMissionCount,
      avgLatencyMs,
      totalTxBytes: this.totalTxBytes,
      totalRxBytes: this.totalRxBytes,
      antiCheatFlagsCount: this.totalAntiCheatFlags,
      players,
      rooms: Array.from(this.rooms.values()).map((r) => this.buildRoomSummary(r)),
      convoys,
      bans,
      recentEvents: this.eventLogs.slice(0, 60),
      connectionErrors: this.errorLogs.slice(0, 40),
    };
  }

  public dispose(): void {
    if (this.tickInterval) clearInterval(this.tickInterval);
    if (this.gcInterval) clearInterval(this.gcInterval);
    this.wss.close();
  }
}

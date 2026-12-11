/**
 * MUDLANDS – PHASE 17: REAL ONLINE MULTIPLAYER CLIENT SERVICE
 *
 * Connects to the authoritative MUDLANDS multiplayer backend over persistent WebSockets
 * (/ws/multiplayer) and authenticated REST endpoints (/api/mp/*).
 * Supports both integrated same-origin server (dev/Cloud Run) and dedicated standalone
 * server deployment via VITE_MULTIPLAYER_API_URL / VITE_MULTIPLAYER_WS_URL.
 */

import { useMultiplayerStore } from '../store/useMultiplayerStore';
import { useGameStore } from '../store/useGameStore';
import { remoteVehicleInterpolator } from './remoteInterpolator';
import { resolveEffectiveVehicleBuild, SUSPENSION_LIFT_OPTIONS } from '../shop/cosmeticCatalog';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import type {
  AvatarBadgeId,
  ChatChannel,
  ChatMessageRecord,
  CompactVehicleCustomization,
  ConvoySharedRoute,
  ConvoyState,
  CoopMissionRole,
  FriendRecord,
  FriendRequestRecord,
  MultiplayerAccountPublic,
  MultiplayerRegionKey,
  MultiplayerRoomSummary,
  NetworkVehicleState,
  RoomInvitationRecord,
  RoomVisibility,
} from './multiplayerTypes';
import type { IndicatorMode, WeatherType } from '../types/game';

function resolveApiBase(): string {
  const configured = (import.meta.env.VITE_MULTIPLAYER_API_URL as string | undefined)?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  return '';
}

function resolveWsEndpoint(): string {
  const configured = (import.meta.env.VITE_MULTIPLAYER_WS_URL as string | undefined)?.trim();
  if (configured) return configured;
  if (typeof window === 'undefined') return 'ws://localhost:3000/ws/multiplayer';
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/multiplayer`;
}

export function buildLocalCompactCustomization(): CompactVehicleCustomization {
  const st = useGameStore.getState();
  const cfg = getVehicleConfigById(st.activeVehicleId);
  const resolved = resolveEffectiveVehicleBuild(st.customization, cfg.id, cfg.defaultPaintHex);
  const liftOpt =
    SUSPENSION_LIFT_OPTIONS.find((l) => l.inches === resolved.suspensionLiftIn) ??
    SUSPENSION_LIFT_OPTIONS[0];
  return {
    paintHex: resolved.paintHex,
    rimId: resolved.rimId,
    tyreId: resolved.tyreId,
    liftId: liftOpt.id,
    decalId: resolved.decalId,
    bumperId: resolved.bumperId,
    exhaustId: resolved.exhaustId,
  };
}

class MudlandsMultiplayerClient {
  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private bwTimer: number | null = null;
  private reconnectAttempts = 0;
  private manualDisconnect = false;

  private txBytesWindow = 0;
  private rxBytesWindow = 0;
  private lastPingMs = 0;
  private lastTickSeen = 0;
  private expectedTickSamples = 0;
  private missedTickSamples = 0;
  private stateSeq = 0;
  private reconcileSeq = 1;
  private recoverySeq = 1;
  private hornSeq = 1;
  private lastStateSentAt = 0;
  private wsAuthenticated = false;
  private pendingJoinRoom: { roomId?: string; roomCode?: string; password?: string } | null = null;

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        const st = useMultiplayerStore.getState();
        if (document.visibilityState === 'visible' && st.authToken && !this.ws && !this.manualDisconnect) {
          this.connectSocket();
        }
      });
    }
  }

  public getEndpoints(): { apiBase: string; wsUrl: string } {
    return {
      apiBase: resolveApiBase() || (typeof window !== 'undefined' ? window.location.origin : ''),
      wsUrl: resolveWsEndpoint(),
    };
  }

  private async apiFetch<T>(
    path: string,
    options: RequestInit = {},
    authenticated = true
  ): Promise<T> {
    const mpStore = useMultiplayerStore.getState();
    const token = mpStore.authToken;
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...((options.headers as Record<string, string>) || {}),
    };
    if (authenticated && token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const apiBase = resolveApiBase();
    const url = `${apiBase}${path}`;
    let lastErr: Error | null = null;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          credentials: apiBase ? 'omit' : 'same-origin',
          ...options,
          headers,
        });

        // Retry once on transient proxy/gateway errors
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 500));
          continue;
        }

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const rawText = await res.text();
        const looksLikeHtml =
          contentType.includes('text/html') ||
          /^\s*<!doctype\s+html|^\s*<html/i.test(rawText);

        let data: (T & { error?: string }) | null = null;
        if (rawText && !looksLikeHtml) {
          try {
            data = JSON.parse(rawText) as T & { error?: string };
          } catch {
            data = null;
          }
        }

        if (looksLikeHtml || (res.ok && rawText.trim().length > 0 && data === null)) {
          const msg = apiBase
            ? `Multiplayer API at ${apiBase} returned an invalid non-JSON response (HTTP ${res.status}). Check that the MUDLANDS Node server is running.`
            : 'Online multiplayer backend is not available on this static host. Configure VITE_MULTIPLAYER_API_URL and VITE_MULTIPLAYER_WS_URL to point to a running MUDLANDS Node server.';
          useMultiplayerStore.getState().updateDiagnostics({
            lastApiStatus: res.status,
            lastApiEndpoint: path,
            lastApiError: msg,
            lastError: msg,
          });
          throw new Error(msg);
        }

        if (!res.ok) {
          let errMsg = data?.error || `Could not complete action (HTTP ${res.status}).`;
          if (res.status === 401 && authenticated) {
            errMsg = data?.error || 'Your online session expired. Please sign in again.';
            // Clear stale session cleanly so UI returns to sign-in instead of failing silently
            this.logout();
            useMultiplayerStore.getState().setAuthError(errMsg);
          } else if (res.status === 404 && !data?.error) {
            errMsg =
              'Online multiplayer endpoint not found (HTTP 404). Make sure the MUDLANDS backend server is running.';
          } else if (res.status === 429) {
            errMsg = data?.error || 'Too many requests. Please wait a moment and try again.';
          } else if (res.status >= 500) {
            errMsg =
              data?.error || 'Online server is restarting or temporarily busy. Please try again.';
          }
          useMultiplayerStore.getState().updateDiagnostics({
            lastApiStatus: res.status,
            lastApiEndpoint: path,
            lastApiError: errMsg,
          });
          throw new Error(errMsg);
        }

        useMultiplayerStore.getState().updateDiagnostics({
          lastApiStatus: res.status,
          lastApiEndpoint: path,
          lastApiError: null,
        });
        return (data ?? ({} as T)) as T;
      } catch (err) {
        const isNetworkFail = err instanceof TypeError;
        if (isNetworkFail && attempt === 0) {
          await new Promise((r) => window.setTimeout(r, 500));
          continue;
        }
        const message = isNetworkFail
          ? apiBase
            ? `Cannot reach multiplayer server at ${apiBase}. Check server status and CORS settings.`
            : 'Cannot reach multiplayer server. Verify your internet connection and backend server.'
          : err instanceof Error
            ? err.message
            : 'Network error communicating with online server.';
        lastErr = new Error(message);
        if (isNetworkFail) {
          useMultiplayerStore.getState().updateDiagnostics({
            lastApiStatus: 0,
            lastApiEndpoint: path,
            lastApiError: message,
            lastError: message,
          });
        }
        throw lastErr;
      }
    }

    throw lastErr ?? new Error('Unable to reach online server. Please try again.');
  }

  // -------- AUTHENTICATION & PROFILE --------

  public async registerAccount(params: {
    username: string;
    email?: string;
    displayName: string;
    password: string;
    avatarBadge: AvatarBadgeId;
  }): Promise<MultiplayerAccountPublic> {
    const gs = useGameStore.getState();
    const normalizedUsername = params.username
      .trim()
      .toLowerCase()
      .replace(/[\s.-]+/g, '_')
      .replace(/[^a-z0-9_]/g, '')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24);
    if (normalizedUsername.length < 3) {
      throw new Error('Username must be at least 3 characters (letters, numbers, or underscores).');
    }
    if (params.password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    const cleanEmail = params.email?.trim().toLowerCase() || '';
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address or leave email blank.');
    }

    const res = await this.apiFetch<{
      token: string;
      account: MultiplayerAccountPublic;
    }>(
      '/api/mp/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({
          username: normalizedUsername,
          email: cleanEmail || undefined,
          displayName: params.displayName.trim() || normalizedUsername,
          password: params.password,
          avatarBadge: params.avatarBadge,
          vehicleId: gs.activeVehicleId,
          ownedVehicles: gs.career.unlockedVehicles,
          customization: buildLocalCompactCustomization(),
        }),
      },
      false
    );
    if (!res?.token || !res?.account?.playerId) {
      throw new Error('Server returned an incomplete registration response. Please try again.');
    }
    useMultiplayerStore.getState().setAuthSession(res.token, res.account);
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    this.connectSocket();
    void this.refreshRooms();
    return res.account;
  }

  public async loginAccount(params: {
    username: string;
    password: string;
  }): Promise<MultiplayerAccountPublic> {
    const gs = useGameStore.getState();
    const normalizedUsername = params.username
      .trim()
      .toLowerCase()
      .replace(/[\s.-]+/g, '_')
      .replace(/[^a-z0-9_]/g, '')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24);
    if (normalizedUsername.length < 3) {
      throw new Error('Please enter your username (at least 3 characters).');
    }
    if (!params.password) {
      throw new Error('Please enter your password.');
    }
    const res = await this.apiFetch<{
      token: string;
      account: MultiplayerAccountPublic;
    }>(
      '/api/mp/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({
          username: normalizedUsername,
          password: params.password,
          ownedVehicles: gs.career.unlockedVehicles,
        }),
      },
      false
    );
    if (!res?.token || !res?.account?.playerId) {
      throw new Error('Server returned an incomplete sign-in response. Please try again.');
    }
    useMultiplayerStore.getState().setAuthSession(res.token, res.account);
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    this.connectSocket();
    void this.refreshMe();
    void this.refreshRooms();
    return res.account;
  }

  public logout(): void {
    this.manualDisconnect = true;
    this.clearTimers();
    if (this.ws) {
      try {
        this.ws.close(1000, 'Signed out');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    remoteVehicleInterpolator.clearAll();
    useMultiplayerStore.getState().resetOnLogout();
  }

  public async refreshMe(): Promise<void> {
    if (!useMultiplayerStore.getState().authToken) return;
    const data = await this.apiFetch<{
      account: MultiplayerAccountPublic;
      friends: FriendRecord[];
      incomingRequests: FriendRequestRecord[];
      outgoingRequests: FriendRequestRecord[];
      blockedIds: string[];
      invitations: RoomInvitationRecord[];
    }>('/api/mp/me');
    const mp = useMultiplayerStore.getState();
    mp.setAccount(data.account);
    mp.setFriends(data.friends);
    mp.setFriendRequests(data.incomingRequests, data.outgoingRequests);
    mp.setBlockedIds(data.blockedIds);
    mp.setInvitations(data.invitations);
  }

  public async syncProfileWithLocalVehicle(): Promise<void> {
    const mp = useMultiplayerStore.getState();
    if (!mp.authToken) return;
    const gs = useGameStore.getState();
    const customization = buildLocalCompactCustomization();
    try {
      const res = await this.apiFetch<{ account: MultiplayerAccountPublic }>('/api/mp/profile', {
        method: 'PUT',
        body: JSON.stringify({
          vehicleId: gs.activeVehicleId,
          ownedVehicles: gs.career.unlockedVehicles,
          customization,
        }),
      });
      mp.setAccount(res.account);
      this.sendWs({
        type: 'vehicle_switch',
        vehicleId: gs.activeVehicleId,
        customization,
      });
    } catch {
      // Non-fatal if temporarily disconnected
    }
  }

  public async updateProfile(patch: {
    displayName?: string;
    avatarBadge?: AvatarBadgeId;
  }): Promise<MultiplayerAccountPublic> {
    const res = await this.apiFetch<{ account: MultiplayerAccountPublic }>('/api/mp/profile', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    useMultiplayerStore.getState().setAccount(res.account);
    return res.account;
  }

  // -------- ROOMS --------

  public async refreshRooms(): Promise<MultiplayerRoomSummary[]> {
    if (!useMultiplayerStore.getState().authToken) return [];
    const data = await this.apiFetch<{ rooms: MultiplayerRoomSummary[] }>('/api/mp/rooms');
    useMultiplayerStore.getState().setAvailableRooms(data.rooms);
    return data.rooms;
  }

  public async createRoom(params: {
    name: string;
    visibility: RoomVisibility;
    password?: string;
    regionKey: MultiplayerRegionKey;
    maxPlayers: number;
    weather?: WeatherType;
    timeOfDay?: number;
  }): Promise<MultiplayerRoomSummary> {
    const res = await this.apiFetch<{ room: MultiplayerRoomSummary }>('/api/mp/rooms', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    await this.refreshRooms();
    this.joinRoom(res.room.id, params.password);
    return res.room;
  }

  public joinRoom(roomId: string, password?: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthenticated) {
      this.pendingJoinRoom = null;
      this.sendWs({ type: 'join_room', roomId, password });
    } else {
      this.pendingJoinRoom = { roomId, password };
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
        this.connectSocket();
      }
    }
  }

  public joinRoomByCode(roomCode: string, password?: string): void {
    const cleanCode = roomCode.trim().toUpperCase();
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.wsAuthenticated) {
      this.pendingJoinRoom = null;
      this.sendWs({ type: 'join_room', roomCode: cleanCode, password });
    } else {
      this.pendingJoinRoom = { roomCode: cleanCode, password };
      if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
        this.connectSocket();
      }
    }
  }

  public leaveRoom(): void {
    this.pendingJoinRoom = null;
    this.sendWs({ type: 'leave_room' });
    remoteVehicleInterpolator.clearAll();
    const mp = useMultiplayerStore.getState();
    mp.clearRemotePlayers();
    mp.setCurrentRoom(null);
    mp.setActiveConvoy(null);
    mp.setRoomConvoys([]);
  }

  // -------- FRIENDS & SOCIAL --------

  public async searchPlayers(q: string): Promise<MultiplayerAccountPublic[]> {
    if (!q.trim()) return [];
    const res = await this.apiFetch<{ players: MultiplayerAccountPublic[] }>(
      `/api/mp/players/search?q=${encodeURIComponent(q.trim())}`
    );
    return res.players;
  }

  public async sendFriendRequest(targetPlayerId: string): Promise<void> {
    await this.apiFetch('/api/mp/friends/request', {
      method: 'POST',
      body: JSON.stringify({ targetPlayerId }),
    });
    await this.refreshMe();
    useMultiplayerStore.getState().pushSystemNotice('Friend request sent.');
  }

  public async respondFriendRequest(requestId: string, accept: boolean): Promise<void> {
    const res = await this.apiFetch<{ friends: FriendRecord[] }>('/api/mp/friends/respond', {
      method: 'POST',
      body: JSON.stringify({ requestId, accept }),
    });
    useMultiplayerStore.getState().setFriends(res.friends);
    await this.refreshMe();
  }

  public async removeFriend(targetPlayerId: string): Promise<void> {
    const res = await this.apiFetch<{ friends: FriendRecord[] }>(
      `/api/mp/friends/${encodeURIComponent(targetPlayerId)}`,
      { method: 'DELETE' }
    );
    useMultiplayerStore.getState().setFriends(res.friends);
  }

  public async blockPlayer(targetPlayerId: string): Promise<void> {
    const res = await this.apiFetch<{ blockedIds: string[] }>(
      `/api/mp/block/${encodeURIComponent(targetPlayerId)}`,
      { method: 'POST' }
    );
    useMultiplayerStore.getState().setBlockedIds(res.blockedIds);
  }

  public async unblockPlayer(targetPlayerId: string): Promise<void> {
    const res = await this.apiFetch<{ blockedIds: string[] }>(
      `/api/mp/block/${encodeURIComponent(targetPlayerId)}`,
      { method: 'DELETE' }
    );
    useMultiplayerStore.getState().setBlockedIds(res.blockedIds);
  }

  public sendInvite(targetPlayerId: string, kind: 'room' | 'convoy' | 'coop_mission'): void {
    this.sendWs({ type: 'invite_send', targetPlayerId, kind });
  }

  public respondInvite(inviteId: string, accept: boolean): void {
    this.sendWs({ type: 'invite_respond', inviteId, accept });
  }

  // -------- CONVOY & CO-OP MISSIONS --------

  public createConvoy(name: string): void {
    this.sendWs({ type: 'convoy_create', name });
  }

  public joinConvoy(convoyId: string): void {
    this.sendWs({ type: 'convoy_join', convoyId });
  }

  public leaveConvoy(): void {
    this.sendWs({ type: 'convoy_leave' });
  }

  public promoteConvoyLeader(targetPlayerId: string): void {
    this.sendWs({ type: 'convoy_promote', targetPlayerId });
  }

  public setConvoySharedRoute(route: Omit<ConvoySharedRoute, 'id' | 'setByPlayerId' | 'setByName' | 'updatedAt'>): void {
    this.sendWs({ type: 'convoy_route_set', route });
  }

  public clearConvoySharedRoute(): void {
    this.sendWs({ type: 'convoy_route_clear' });
  }

  public createCoopMission(missionId: string): void {
    this.sendWs({ type: 'coop_create', missionId });
  }

  public joinCoopMission(role: CoopMissionRole): void {
    this.sendWs({ type: 'coop_join', role });
  }

  public setCoopRole(role: CoopMissionRole): void {
    this.sendWs({ type: 'coop_role', role });
  }

  public startCoopMission(): void {
    this.sendWs({ type: 'coop_start' });
  }

  public cancelCoopMission(): void {
    this.sendWs({ type: 'coop_cancel' });
  }

  // -------- VEHICLE SYNC, INTERACTIONS & CHAT --------

  public sendVehicleState(payload: {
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
    damagePct: number;
    districtId: string;
  }): void {
    const mp = useMultiplayerStore.getState();
    if (!mp.currentRoom || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const now = performance.now();
    const minIntervalMs = mp.diagnostics.lowBandwidthMode
      ? 125
      : Math.max(50, Math.round(1000 / Math.max(5, mp.diagnostics.serverTickRateHz)));
    if (now - this.lastStateSentAt < minIntervalMs) return;
    this.lastStateSentAt = now;

    this.stateSeq += 1;
    this.sendWs({
      type: 'state',
      seq: this.stateSeq,
      ...payload,
    });
  }

  public sendWorldDeploy(worldX: number, y: number, worldZ: number, districtId: string): void {
    this.sendWs({ type: 'world_deploy', worldX, y, worldZ, districtId });
  }

  public sendHorn(active: boolean): void {
    if (!useMultiplayerStore.getState().currentRoom) return;
    this.sendWs({ type: 'horn', active });
  }

  public sendRecoveryAssist(targetPlayerId: string): void {
    this.sendWs({ type: 'recovery_assist', targetPlayerId });
  }

  public sendChat(channel: ChatChannel, text: string, toPlayerId?: string): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    this.sendWs({ type: 'chat_send', channel, text: trimmed, toPlayerId });
  }

  public toggleLowBandwidthMode(): void {
    const cur = useMultiplayerStore.getState().diagnostics.lowBandwidthMode;
    useMultiplayerStore.getState().updateDiagnostics({ lowBandwidthMode: !cur });
  }

  // -------- WEBSOCKET LIFECYCLE & RECONNECTION --------

  public retryConnection(): void {
    const token = useMultiplayerStore.getState().authToken;
    if (!token) return;
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    this.clearTimers();
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      this.wsAuthenticated = false;
      try {
        old.close(1000, 'Manual retry');
      } catch {
        // ignore
      }
    }
    this.connectSocket();
    void this.refreshRooms().catch(() => {});
  }

  public connectSocket(): void {
    const mp = useMultiplayerStore.getState();
    const token = mp.authToken;
    if (!token) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const wsUrl = resolveWsEndpoint();
    mp.updateDiagnostics({
      status: this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting',
      endpointUrl: wsUrl,
      lastError: null,
    });

    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        useMultiplayerStore.getState().updateDiagnostics({ status: 'authenticating' });
        this.sendWs({ type: 'auth', token });
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== 'string') return;
        this.rxBytesWindow += event.data.length;
        try {
          const msg = JSON.parse(event.data) as Record<string, unknown>;
          this.handleServerMessage(msg);
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onerror = () => {
        useMultiplayerStore.getState().updateDiagnostics({
          lastError: `WebSocket connection failed (${wsUrl}). Ensure the multiplayer server is running.`,
        });
      };

      ws.onclose = (ev) => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.wsAuthenticated = false;
        this.clearTimers();

        // Permanent rejection codes (banned, invalid token, session replaced)
        if (ev.code === 4002 || ev.code === 4004 || ev.code === 4009 || this.manualDisconnect) {
          useMultiplayerStore.getState().updateDiagnostics({
            status: 'disconnected',
            lastError: ev.reason || null,
          });
          if (ev.code === 4002) {
            useMultiplayerStore.getState().setAuthError(ev.reason || 'Session expired. Please sign in again.');
          } else if (ev.code === 4009) {
            useMultiplayerStore
              .getState()
              .pushSystemNotice('Disconnected: Account signed in on another session/device.');
          }
          return;
        }

        // Exponential backoff reconnection (1s -> 2s -> 4s -> 8s)
        this.reconnectAttempts += 1;
        const delayMs = Math.min(8000, 1000 * Math.pow(2, Math.min(3, this.reconnectAttempts - 1)));
        useMultiplayerStore.getState().updateDiagnostics({
          status: 'reconnecting',
          reconnectAttempts: this.reconnectAttempts,
          lastError:
            ev.reason ||
            useMultiplayerStore.getState().diagnostics.lastError ||
            `Connection dropped (code ${ev.code}). Reconnecting...`,
        });
        this.reconnectTimer = window.setTimeout(() => {
          this.connectSocket();
        }, delayMs);
      };
    } catch (err) {
      useMultiplayerStore.getState().updateDiagnostics({
        status: 'disconnected',
        lastError: err instanceof Error ? err.message : 'Failed to open WebSocket.',
      });
    }
  }

  private startHealthTimers(): void {
    this.clearTimers();
    this.pingTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.sendWs({
          type: 'ping',
          clientTs: performance.now(),
          lastPingMs: this.lastPingMs,
        });
      }
    }, 2500);

    this.bwTimer = window.setInterval(() => {
      const mp = useMultiplayerStore.getState();
      const lossPct =
        this.expectedTickSamples > 0
          ? Math.min(100, Math.round((this.missedTickSamples / this.expectedTickSamples) * 1000) / 10)
          : 0;
      mp.updateDiagnostics({
        txBytesPerSec: this.txBytesWindow,
        rxBytesPerSec: this.rxBytesWindow,
        packetLossPct: lossPct,
      });
      this.txBytesWindow = 0;
      this.rxBytesWindow = 0;
      if (this.expectedTickSamples > 300) {
        this.expectedTickSamples = 0;
        this.missedTickSamples = 0;
      }
    }, 1000);
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.bwTimer !== null) {
      window.clearInterval(this.bwTimer);
      this.bwTimer = null;
    }
  }

  private sendWs(payload: Record<string, unknown>): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const raw = JSON.stringify(payload);
    this.txBytesWindow += raw.length;
    this.ws.send(raw);
  }

  private handleServerMessage(msg: Record<string, unknown>): void {
    const mp = useMultiplayerStore.getState();
    const type = typeof msg.type === 'string' ? msg.type : '';

    switch (type) {
      case 'auth_ok': {
        this.reconnectAttempts = 0;
        this.wsAuthenticated = true;
        this.startHealthTimers();
        const account = msg.account as MultiplayerAccountPublic;
        mp.setAccount(account);
        if (Array.isArray(msg.friends)) mp.setFriends(msg.friends as FriendRecord[]);
        if (Array.isArray(msg.incomingRequests)) {
          mp.setFriendRequests(msg.incomingRequests as FriendRequestRecord[]);
        }
        mp.updateDiagnostics({
          status: 'connected',
          reconnectAttempts: 0,
          serverTickRateHz: Number(msg.tickRateHz) || 15,
          connectedPlayersInServer: Number(msg.serverPlayersCount) || 1,
          lastError: null,
        });
        void this.syncProfileWithLocalVehicle();
        if (this.pendingJoinRoom) {
          const queued = this.pendingJoinRoom;
          this.pendingJoinRoom = null;
          this.sendWs({ type: 'join_room', ...queued });
        }
        return;
      }

      case 'auth_error': {
        mp.setAuthError(String(msg.message || 'Authentication failed.'));
        mp.updateDiagnostics({
          status: 'disconnected',
          lastError: String(msg.message || 'Authentication failed.'),
        });
        return;
      }

      case 'pong': {
        const sent = Number(msg.clientTs);
        if (Number.isFinite(sent)) {
          const rtt = Math.max(1, Math.round(performance.now() - sent));
          const jitter = Math.round(Math.abs(rtt - this.lastPingMs));
          this.lastPingMs = rtt;
          remoteVehicleInterpolator.setAdaptiveDelay(rtt, jitter);
          mp.updateDiagnostics({
            pingMs: rtt,
            jitterMs: jitter,
            connectedPlayersInServer: Number(msg.serverPlayersCount) || mp.diagnostics.connectedPlayersInServer,
          });
        }
        return;
      }

      case 'room_joined': {
        const room = msg.room as MultiplayerRoomSummary;
        remoteVehicleInterpolator.clearAll();
        mp.clearRemotePlayers();
        mp.setCurrentRoom(room);
        if (Array.isArray(msg.players)) {
          for (const p of msg.players as NetworkVehicleState[]) {
            remoteVehicleInterpolator.pushSnapshot(p);
            mp.upsertRemotePlayerMeta(p);
          }
        }
        if (Array.isArray(msg.convoys)) {
          mp.setRoomConvoys(msg.convoys as ConvoyState[]);
        }
        const spawn = msg.spawn as
          | { worldX: number; worldZ: number; lat: number; lon: number; regionLabel: string }
          | undefined;
        if (spawn) {
          mp.setPendingSpawn({
            worldX: spawn.worldX,
            worldZ: spawn.worldZ,
            lat: spawn.lat,
            lon: spawn.lon,
            label: spawn.regionLabel,
          });
        }
        mp.pushSystemNotice(`Joined room: ${room.name} (${room.playerCount}/${room.maxPlayers})`);
        void this.refreshRooms();
        return;
      }

      case 'room_left': {
        remoteVehicleInterpolator.clearAll();
        mp.clearRemotePlayers();
        mp.setCurrentRoom(null);
        mp.setActiveConvoy(null);
        mp.setRoomConvoys([]);
        if (typeof msg.reason === 'string' && msg.reason) {
          mp.pushSystemNotice(msg.reason);
        }
        void this.refreshRooms();
        return;
      }

      case 'room_updated': {
        if (msg.room) mp.setCurrentRoom(msg.room as MultiplayerRoomSummary);
        return;
      }

      case 'room_error':
      case 'error': {
        const text = String(msg.message || 'Multiplayer server error.');
        mp.pushSystemNotice(text);
        mp.updateDiagnostics({ lastError: text });
        return;
      }

      case 'player_joined': {
        const player = msg.player as NetworkVehicleState;
        if (player) {
          remoteVehicleInterpolator.pushSnapshot(player);
          mp.upsertRemotePlayerMeta(player);
          mp.pushSystemNotice(`${player.displayName} entered the room.`);
        }
        if (msg.room) mp.setCurrentRoom(msg.room as MultiplayerRoomSummary);
        return;
      }

      case 'player_left': {
        const pid = String(msg.playerId || '');
        if (pid) {
          remoteVehicleInterpolator.removePlayer(pid);
          mp.removeRemotePlayerMeta(pid);
        }
        if (msg.room) mp.setCurrentRoom(msg.room as MultiplayerRoomSummary);
        return;
      }

      case 'snapshot': {
        const tick = Number(msg.tick) || 0;
        if (this.lastTickSeen > 0 && tick > this.lastTickSeen) {
          const delta = tick - this.lastTickSeen;
          this.expectedTickSamples += delta;
          if (delta > 2) this.missedTickSamples += delta - 2;
        }
        this.lastTickSeen = tick;
        mp.updateDiagnostics({ lastServerTick: tick });

        const players = Array.isArray(msg.players) ? (msg.players as NetworkVehicleState[]) : [];
        for (const p of players) {
          remoteVehicleInterpolator.pushSnapshot(p);
          mp.upsertRemotePlayerMeta(p);
        }
        return;
      }

      case 'reconcile': {
        const worldX = Number(msg.worldX);
        const y = Number(msg.y);
        const worldZ = Number(msg.worldZ);
        if (Number.isFinite(worldX) && Number.isFinite(worldZ)) {
          mp.setPendingReconcile({
            id: this.reconcileSeq++,
            worldX,
            y: Number.isFinite(y) ? y : 2,
            worldZ,
            reason: String(msg.reason || 'server_reconcile'),
          });
          mp.updateDiagnostics({
            reconciliationsCount: mp.diagnostics.reconciliationsCount + 1,
          });
          mp.pushSystemNotice('Server corrected vehicle position (anti-cheat reconciliation).');
        }
        return;
      }

      case 'player_horn': {
        mp.setLastRemoteHorn({
          id: this.hornSeq++,
          playerId: String(msg.playerId || ''),
          displayName: String(msg.displayName || 'Driver'),
          worldX: Number(msg.worldX) || 0,
          worldZ: Number(msg.worldZ) || 0,
          ts: Number(msg.ts) || Date.now(),
        });
        return;
      }

      case 'recovery_received': {
        mp.setPendingRecovery({
          id: this.recoverySeq++,
          fromPlayerId: String(msg.fromPlayerId || ''),
          fromDisplayName: String(msg.fromDisplayName || 'Convoy Driver'),
        });
        mp.pushSystemNotice(
          `${String(msg.fromDisplayName || 'A teammate')} recovered & repaired your vehicle!`
        );
        return;
      }

      case 'convoy_state': {
        const convoy = (msg.convoy as ConvoyState | null) ?? null;
        mp.setActiveConvoy(convoy);
        return;
      }

      case 'room_convoys': {
        if (Array.isArray(msg.convoys)) {
          mp.setRoomConvoys(msg.convoys as ConvoyState[]);
        }
        return;
      }

      case 'wallet_sync': {
        const serverWalletInr = Number(msg.serverWalletInr);
        const deltaInr = Number(msg.deltaInr) || 0;
        const reason = String(msg.reason || 'Online Reward');
        if (mp.account && Number.isFinite(serverWalletInr)) {
          mp.setAccount({ ...mp.account, serverWalletInr });
        }
        if (deltaInr > 0) {
          useGameStore.getState().creditVerifiedOnlineReward(deltaInr, reason);
        }
        mp.pushSystemNotice(`${reason} (+₹${deltaInr.toLocaleString('en-IN')})`);
        return;
      }

      case 'friends_sync': {
        if (Array.isArray(msg.friends)) {
          mp.setFriends(msg.friends as FriendRecord[]);
        }
        return;
      }

      case 'friend_request_received': {
        if (msg.request) {
          const req = msg.request as FriendRequestRecord;
          mp.addIncomingFriendRequest(req);
          mp.pushSystemNotice(`New friend request from ${req.fromDisplayName}.`);
        }
        return;
      }

      case 'invitations_sync': {
        if (Array.isArray(msg.invitations)) {
          mp.setInvitations(msg.invitations as RoomInvitationRecord[]);
        }
        return;
      }

      case 'chat_message': {
        if (msg.message) {
          mp.pushChatMessage(msg.message as ChatMessageRecord);
        }
        return;
      }

      case 'system_notice': {
        if (typeof msg.text === 'string' && msg.text) {
          mp.pushSystemNotice(msg.text);
        }
        return;
      }

      case 'kicked':
      case 'banned': {
        mp.pushSystemNotice(String(msg.reason || 'Disconnected by server administrator.'));
        return;
      }

      default:
        break;
    }
  }
}

export const multiplayerClient = new MudlandsMultiplayerClient();

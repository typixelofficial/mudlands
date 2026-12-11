/**
 * MUDLANDS – PHASE 17: ONLINE MULTIPLAYER ZUSTAND STORE
 *
 * Holds authenticated player session token strictly in React/JS memory (never localStorage),
 * active room & roster, convoy state, friends/invitations, co-op mission state, chat feed,
 * and live network diagnostics.
 */

import { create } from 'zustand';
import type {
  ChatMessageRecord,
  ConvoyState,
  FriendRecord,
  FriendRequestRecord,
  MultiplayerAccountPublic,
  MultiplayerRoomSummary,
  NetworkDiagnosticsSnapshot,
  NetworkVehicleState,
  RoomInvitationRecord,
} from '../network/multiplayerTypes';

export interface MultiplayerSystemNotice {
  id: string;
  text: string;
  ts: number;
}

export interface PendingReconcileCommand {
  id: number;
  worldX: number;
  y: number;
  worldZ: number;
  reason: string;
}

export interface PendingRecoveryEvent {
  id: number;
  fromPlayerId: string;
  fromDisplayName: string;
}

export interface RemoteHornSignal {
  id: number;
  playerId: string;
  displayName: string;
  worldX: number;
  worldZ: number;
  ts: number;
}

interface MultiplayerStoreState {
  // Auth token kept strictly in JS memory
  authToken: string | null;
  account: MultiplayerAccountPublic | null;
  authError: string | null;

  // Rooms & World Players
  availableRooms: MultiplayerRoomSummary[];
  currentRoom: MultiplayerRoomSummary | null;
  remotePlayerMetas: Record<string, NetworkVehicleState>;
  roomConvoys: ConvoyState[];
  activeConvoy: ConvoyState | null;

  // Social
  friends: FriendRecord[];
  incomingRequests: FriendRequestRecord[];
  outgoingRequests: FriendRequestRecord[];
  blockedIds: string[];
  mutedPlayerIds: string[];
  invitations: RoomInvitationRecord[];

  // Chat & Notices
  chatMessages: ChatMessageRecord[];
  chatOpen: boolean;
  systemNotices: MultiplayerSystemNotice[];

  // Physics & Audio Sync Triggers
  pendingReconcile: PendingReconcileCommand | null;
  pendingRecovery: PendingRecoveryEvent | null;
  lastRemoteHorn: RemoteHornSignal | null;
  pendingSpawn: { worldX: number; worldZ: number; lat: number; lon: number; label: string; id: number } | null;

  // Network Diagnostics
  diagnostics: NetworkDiagnosticsSnapshot;

  // Actions
  setAuthSession: (token: string | null, account: MultiplayerAccountPublic | null) => void;
  setAccount: (account: MultiplayerAccountPublic | null) => void;
  setAuthError: (err: string | null) => void;
  setAvailableRooms: (rooms: MultiplayerRoomSummary[]) => void;
  setCurrentRoom: (room: MultiplayerRoomSummary | null) => void;
  upsertRemotePlayerMeta: (player: NetworkVehicleState) => void;
  removeRemotePlayerMeta: (playerId: string) => void;
  clearRemotePlayers: () => void;
  setRoomConvoys: (convoys: ConvoyState[]) => void;
  setActiveConvoy: (convoy: ConvoyState | null) => void;
  setFriends: (friends: FriendRecord[]) => void;
  setFriendRequests: (incoming: FriendRequestRecord[], outgoing?: FriendRequestRecord[]) => void;
  addIncomingFriendRequest: (req: FriendRequestRecord) => void;
  setBlockedIds: (ids: string[]) => void;
  toggleMutePlayer: (playerId: string) => void;
  setInvitations: (invites: RoomInvitationRecord[]) => void;
  pushChatMessage: (msg: ChatMessageRecord) => void;
  setChatOpen: (open: boolean) => void;
  pushSystemNotice: (text: string) => void;
  dismissSystemNotice: (id: string) => void;
  setPendingReconcile: (cmd: PendingReconcileCommand | null) => void;
  setPendingRecovery: (evt: PendingRecoveryEvent | null) => void;
  setLastRemoteHorn: (sig: RemoteHornSignal) => void;
  setPendingSpawn: (
    spawn: { worldX: number; worldZ: number; lat: number; lon: number; label: string } | null
  ) => void;
  updateDiagnostics: (patch: Partial<NetworkDiagnosticsSnapshot>) => void;
  resetOnLogout: () => void;
}

const INITIAL_DIAGNOSTICS: NetworkDiagnosticsSnapshot = {
  status: 'disconnected',
  endpointUrl: '',
  pingMs: 0,
  jitterMs: 0,
  packetLossPct: 0,
  serverTickRateHz: 15,
  connectedPlayersInServer: 0,
  connectedPlayersInRoom: 0,
  txBytesPerSec: 0,
  rxBytesPerSec: 0,
  reconnectAttempts: 0,
  lastServerTick: 0,
  reconciliationsCount: 0,
  lowBandwidthMode: false,
  lastError: null,
  lastApiStatus: null,
  lastApiEndpoint: null,
  lastApiError: null,
};

let spawnSeq = 1;

export const useMultiplayerStore = create<MultiplayerStoreState>((set) => ({
  authToken: null,
  account: null,
  authError: null,
  availableRooms: [],
  currentRoom: null,
  remotePlayerMetas: {},
  roomConvoys: [],
  activeConvoy: null,
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  blockedIds: [],
  mutedPlayerIds: [],
  invitations: [],
  chatMessages: [],
  chatOpen: false,
  systemNotices: [],
  pendingReconcile: null,
  pendingRecovery: null,
  lastRemoteHorn: null,
  pendingSpawn: null,
  diagnostics: { ...INITIAL_DIAGNOSTICS },

  setAuthSession: (token, account) => set({ authToken: token, account, authError: null }),
  setAccount: (account) => set({ account }),
  setAuthError: (authError) => set({ authError }),
  setAvailableRooms: (availableRooms) => set({ availableRooms }),
  setCurrentRoom: (currentRoom) =>
    set((s) => ({
      currentRoom,
      diagnostics: {
        ...s.diagnostics,
        connectedPlayersInRoom: currentRoom ? currentRoom.playerCount : 0,
      },
    })),

  upsertRemotePlayerMeta: (player) =>
    set((s) => {
      const existing = s.remotePlayerMetas[player.playerId];
      // Only trigger React state update when identity/vehicle/convoy/district/damage changes noticeably
      if (
        existing &&
        existing.vehicleId === player.vehicleId &&
        existing.displayName === player.displayName &&
        existing.convoyId === player.convoyId &&
        existing.districtId === player.districtId &&
        existing.customization.paintHex === player.customization.paintHex &&
        Math.abs(existing.worldX - player.worldX) < 12 &&
        Math.abs(existing.worldZ - player.worldZ) < 12 &&
        Math.abs(existing.damagePct - player.damagePct) < 5
      ) {
        return s;
      }
      return {
        remotePlayerMetas: {
          ...s.remotePlayerMetas,
          [player.playerId]: player,
        },
      };
    }),

  removeRemotePlayerMeta: (playerId) =>
    set((s) => {
      if (!s.remotePlayerMetas[playerId]) return s;
      const next = { ...s.remotePlayerMetas };
      delete next[playerId];
      return { remotePlayerMetas: next };
    }),

  clearRemotePlayers: () => set({ remotePlayerMetas: {} }),
  setRoomConvoys: (roomConvoys) => set({ roomConvoys }),
  setActiveConvoy: (activeConvoy) => set({ activeConvoy }),
  setFriends: (friends) => set({ friends }),
  setFriendRequests: (incomingRequests, outgoingRequests) =>
    set((s) => ({
      incomingRequests,
      outgoingRequests: outgoingRequests ?? s.outgoingRequests,
    })),
  addIncomingFriendRequest: (req) =>
    set((s) => {
      if (s.incomingRequests.some((r) => r.id === req.id)) return s;
      return { incomingRequests: [req, ...s.incomingRequests] };
    }),
  setBlockedIds: (blockedIds) => set({ blockedIds }),
  toggleMutePlayer: (playerId) =>
    set((s) => {
      const exists = s.mutedPlayerIds.includes(playerId);
      return {
        mutedPlayerIds: exists
          ? s.mutedPlayerIds.filter((id) => id !== playerId)
          : [...s.mutedPlayerIds, playerId],
      };
    }),
  setInvitations: (invitations) => set({ invitations }),
  pushChatMessage: (msg) =>
    set((s) => {
      if (s.chatMessages.some((m) => m.id === msg.id)) return s;
      if (s.mutedPlayerIds.includes(msg.fromPlayerId)) return s;
      const next = [...s.chatMessages, msg];
      if (next.length > 120) next.splice(0, next.length - 120);
      return { chatMessages: next };
    }),
  setChatOpen: (chatOpen) => set({ chatOpen }),
  pushSystemNotice: (text) =>
    set((s) => {
      const id = `nt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const next = [{ id, text, ts: Date.now() }, ...s.systemNotices].slice(0, 6);
      return { systemNotices: next };
    }),
  dismissSystemNotice: (id) =>
    set((s) => ({
      systemNotices: s.systemNotices.filter((n) => n.id !== id),
    })),
  setPendingReconcile: (pendingReconcile) => set({ pendingReconcile }),
  setPendingRecovery: (pendingRecovery) => set({ pendingRecovery }),
  setLastRemoteHorn: (lastRemoteHorn) => set({ lastRemoteHorn }),
  setPendingSpawn: (spawn) =>
    set({
      pendingSpawn: spawn ? { ...spawn, id: spawnSeq++ } : null,
    }),
  updateDiagnostics: (patch) =>
    set((s) => ({
      diagnostics: { ...s.diagnostics, ...patch },
    })),
  resetOnLogout: () =>
    set({
      authToken: null,
      account: null,
      authError: null,
      availableRooms: [],
      currentRoom: null,
      remotePlayerMetas: {},
      roomConvoys: [],
      activeConvoy: null,
      friends: [],
      incomingRequests: [],
      outgoingRequests: [],
      blockedIds: [],
      invitations: [],
      chatMessages: [],
      diagnostics: { ...INITIAL_DIAGNOSTICS },
    }),
}));

/**
 * MUDLANDS – PHASE 17: ONLINE MULTIPLAYER HUB MODAL
 *
 * Dark industrial AAA multiplayer hub for:
 * - Secure Driver Account Sign-In / Registration (links existing profile & unlocked vehicles)
 * - Public / Private (Password) / Friends-Only Room Discovery, Creation & Room Code Join
 * - Kerala Convoy Management (Create, Join, Promote Leader, Shared Route, Invites)
 * - 8 Server-Validated Cooperative Missions with Role Selection & Payout Tracking
 * - Friends Search, Requests, Online Presence & Direct Invitations
 * - Live Network Diagnostics (Ping, Jitter, Packet Loss, Tick Rate, Bandwidth, Anti-Cheat Sync)
 */

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Check,
  Compass,
  Crown,
  Globe,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Send,
  Shield,
  Truck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { useMultiplayerStore } from '../store/useMultiplayerStore';
import { multiplayerClient } from '../network/multiplayerClient';
import {
  MULTIPLAYER_REGIONS,
  type AvatarBadgeId,
  type CoopMissionRole,
  type MultiplayerAccountPublic,
  type MultiplayerRegionKey,
  type RoomVisibility,
} from '../network/multiplayerTypes';
import { COOP_MISSIONS_CATALOG, COOP_ROLE_META } from '../world/coopMissions';
import { getVehicleConfigById } from '../physics/vehicleConfig';

type HubTab = 'rooms' | 'convoy' | 'coop' | 'friends' | 'profile' | 'diagnostics';

const AVATAR_BADGES: Array<{ id: AvatarBadgeId; label: string; tag: string }> = [
  { id: 'malabar_jeep', label: 'Malabar 4x4', tag: '4X4' },
  { id: 'ghat_climber', label: 'Ghat Climber', tag: 'GHT' },
  { id: 'monsoon_hauler', label: 'Monsoon Hauler', tag: 'MNS' },
  { id: 'convoy_captain', label: 'Convoy Captain', tag: 'CPT' },
  { id: 'kerala_rally', label: 'Kerala Rally', tag: 'RLY' },
  { id: 'heavy_recovery', label: 'Recovery Rig', tag: 'RCV' },
];

interface MultiplayerHubModalProps {
  mode?: 'modal' | 'embedded';
  onEnterOnlineWorld?: () => void;
}

export function MultiplayerHubModal({
  mode = 'modal',
  onEnterOnlineWorld,
}: MultiplayerHubModalProps) {
  const activePanel = useGameStore((s) => s.activePanel);
  const closePanels = useGameStore((s) => s.closePanels);
  const openPanel = useGameStore((s) => s.openPanel);
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);

  const account = useMultiplayerStore((s) => s.account);
  const storeAuthError = useMultiplayerStore((s) => s.authError);
  const availableRooms = useMultiplayerStore((s) => s.availableRooms);
  const currentRoom = useMultiplayerStore((s) => s.currentRoom);
  const roomConvoys = useMultiplayerStore((s) => s.roomConvoys);
  const activeConvoy = useMultiplayerStore((s) => s.activeConvoy);
  const friends = useMultiplayerStore((s) => s.friends);
  const incomingRequests = useMultiplayerStore((s) => s.incomingRequests);
  const outgoingRequests = useMultiplayerStore((s) => s.outgoingRequests);
  const invitations = useMultiplayerStore((s) => s.invitations);
  const diagnostics = useMultiplayerStore((s) => s.diagnostics);
  const remotePlayerMetas = useMultiplayerStore((s) => s.remotePlayerMetas);

  const isVisible = mode === 'embedded' || activePanel === 'multiplayer';

  const [tab, setTab] = useState<HubTab>('rooms');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('register');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [avatarBadge, setAvatarBadge] = useState<AvatarBadgeId>('malabar_jeep');
  const [authBusy, setAuthBusy] = useState(false);
  const [roomBusy, setRoomBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Room creation & join-by-code
  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomVis, setNewRoomVis] = useState<RoomVisibility>('public');
  const [newRoomPass, setNewRoomPass] = useState('');
  const [newRoomRegion, setNewRoomRegion] = useState<MultiplayerRegionKey>('mud01_valley');
  const [newRoomCap, setNewRoomCap] = useState(8);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joinPassInput, setJoinPassInput] = useState('');
  const [privateRoomPromptId, setPrivateRoomPromptId] = useState<string | null>(null);
  const [privateRoomPass, setPrivateRoomPass] = useState('');

  // Convoy creation
  const [convoyNameInput, setConvoyNameInput] = useState('');

  // Friends search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<MultiplayerAccountPublic[]>([]);
  const [searching, setSearching] = useState(false);

  // Profile edit
  const [editName, setEditName] = useState(account?.displayName ?? '');
  const [editBadge, setEditBadge] = useState<AvatarBadgeId>(account?.avatarBadge ?? 'malabar_jeep');
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    if (account) {
      setEditName(account.displayName);
      setEditBadge(account.avatarBadge);
    }
  }, [account]);

  useEffect(() => {
    if (!isVisible || !account) return;
    void multiplayerClient.refreshRooms();
    void multiplayerClient.refreshMe();
  }, [isVisible, account]);

  const myVehicleCfg = useMemo(() => getVehicleConfigById(activeVehicleId), [activeVehicleId]);

  if (!isVisible) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    useMultiplayerStore.getState().setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'register') {
        await multiplayerClient.registerAccount({
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase() || undefined,
          displayName: displayName.trim() || username.trim(),
          password,
          avatarBadge,
        });
      } else {
        await multiplayerClient.loginAccount({
          username: username.trim().toLowerCase(),
          password,
        });
      }
      setPassword('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (roomBusy) return;
    setFormError(null);
    setRoomBusy(true);
    try {
      await multiplayerClient.createRoom({
        name: newRoomName.trim() || `${account?.displayName || 'Kerala'}'s Convoy`,
        visibility: newRoomVis,
        password: newRoomVis === 'private' ? newRoomPass : undefined,
        regionKey: newRoomRegion,
        maxPlayers: newRoomCap,
      });
      setShowCreateRoom(false);
      setNewRoomName('');
      setNewRoomPass('');
      if (mode === 'embedded' && onEnterOnlineWorld) {
        onEnterOnlineWorld();
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create room.');
    } finally {
      setRoomBusy(false);
    }
  };

  const handleJoinRoomClick = (roomId: string, hasPassword: boolean, isOwner: boolean) => {
    setFormError(null);
    if (hasPassword && !isOwner) {
      setPrivateRoomPromptId(roomId);
      setPrivateRoomPass('');
      return;
    }
    multiplayerClient.joinRoom(roomId);
    if (mode === 'embedded' && onEnterOnlineWorld) {
      onEnterOnlineWorld();
    }
  };

  const handleSearchPlayers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim().length < 2) return;
    setSearching(true);
    try {
      const list = await multiplayerClient.searchPlayers(searchQuery);
      setSearchResults(list);
    } catch {
      setSearchResults([]);
    } finally {
      setSearching(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await multiplayerClient.updateProfile({
        displayName: editName.trim(),
        avatarBadge: editBadge,
      });
      setProfileSaved(true);
      window.setTimeout(() => setProfileSaved(false), 2000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to update profile.');
    }
  };

  const statusColor =
    diagnostics.status === 'connected'
      ? 'text-emerald-400'
      : diagnostics.status === 'reconnecting' ||
          diagnostics.status === 'connecting' ||
          diagnostics.status === 'authenticating'
        ? 'text-[#f5c542]'
        : 'text-rose-400';

  const wrapperClass =
    mode === 'embedded'
      ? 'w-full h-full flex flex-col bg-[#090c12]/94 backdrop-blur-md border border-white/12 border-t-2 border-t-[#38bdf8] overflow-hidden'
      : 'fixed inset-0 z-50 flex items-center justify-center bg-black/78 backdrop-blur-md p-3 sm:p-5';

  const cardClass =
    mode === 'embedded'
      ? 'w-full h-full flex flex-col overflow-hidden'
      : 'w-full max-w-5xl max-h-[90vh] bg-[#090c12]/96 border border-white/12 border-t-2 border-t-[#38bdf8] shadow-[0_24px_80px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden';

  return (
    <div className={wrapperClass}>
      <div className={cardClass}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-black/70 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-[#38bdf8]/12 border border-[#38bdf8]/40 flex items-center justify-center text-[#38bdf8]">
              <Globe className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-medium tracking-[0.16em] text-white uppercase leading-none">
                MUDLANDS ONLINE · KERALA SESSIONS
              </h2>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400 mt-1">
                <span className={`flex items-center gap-1 font-mono ${statusColor}`}>
                  {diagnostics.status === 'connected' ? (
                    <Wifi className="w-3 h-3" />
                  ) : (
                    <WifiOff className="w-3 h-3" />
                  )}
                  {diagnostics.status.toUpperCase()}
                </span>
                {diagnostics.status === 'connected' && (
                  <>
                    <span className="font-mono text-zinc-300 tabular-nums">{diagnostics.pingMs} ms</span>
                    <span className="font-mono text-zinc-400 tabular-nums">
                      {diagnostics.connectedPlayersInServer} online
                    </span>
                  </>
                )}
                {currentRoom && (
                  <span className="text-[#38bdf8] font-mono">
                    {currentRoom.name} [{currentRoom.code}]
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {account && diagnostics.status !== 'connected' && (
              <button
                type="button"
                onClick={() => multiplayerClient.retryConnection()}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f5c542]/15 hover:bg-[#f5c542]/25 border border-[#f5c542]/45 text-[#f5c542] font-display font-medium text-xs uppercase tracking-[0.14em] transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Retry
              </button>
            )}
            {currentRoom && mode === 'embedded' && onEnterOnlineWorld && (
              <button
                type="button"
                onClick={onEnterOnlineWorld}
                className="px-4 py-1.5 bg-white hover:bg-zinc-200 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
              >
                Drive Online
              </button>
            )}
            {mode === 'modal' && (
              <button
                type="button"
                onClick={closePanels}
                className="p-2 text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                aria-label="Close multiplayer hub"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Unauthenticated Sign-In / Registration Gate */}
        {!account ? (
          <div className="flex-1 overflow-y-auto p-6 flex items-center justify-center">
            <div className="w-full max-w-md bg-black/75 border border-white/12 border-t-2 border-t-[#38bdf8] p-6 space-y-5">
              <div>
                <h3 className="font-display text-xl font-medium text-white uppercase tracking-[0.14em]">
                  {authMode === 'register' ? 'Create Driver Account' : 'Sign In to MUDLANDS Online'}
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  Your local saves, garage, and unlocked vehicles ({myVehicleCfg.name}) stay
                  preserved. Online sessions sync across live Kerala rooms.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 bg-white/[0.04] border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('register');
                    setFormError(null);
                  }}
                  className={`py-1.5 font-display text-xs uppercase tracking-[0.16em] font-medium transition-colors cursor-pointer ${
                    authMode === 'register'
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Register
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('login');
                    setFormError(null);
                  }}
                  className={`py-1.5 font-display text-xs uppercase tracking-[0.16em] font-medium transition-colors cursor-pointer ${
                    authMode === 'login'
                      ? 'bg-white text-zinc-950'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400 mb-1">
                    Username (letters, numbers, _)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. malabar_driver"
                    className="w-full px-3 py-2 bg-black/70 border border-white/15 text-sm text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                  />
                </div>

                {authMode === 'register' && (
                  <>
                    <div>
                      <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400 mb-1">
                        Display Callsign
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={28}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="e.g. Rifad KL-11"
                        className="w-full px-3 py-2 bg-black/70 border border-white/15 text-sm text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400 mb-1">
                        Email (Optional)
                      </label>
                      <input
                        type="email"
                        maxLength={120}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="driver@example.com"
                        className="w-full px-3 py-2 bg-black/70 border border-white/15 text-sm text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400 mb-1.5">
                        Driver Badge
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {AVATAR_BADGES.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setAvatarBadge(b.id)}
                            className={`px-2 py-1.5 border text-left transition-colors cursor-pointer ${
                              avatarBadge === b.id
                                ? 'bg-[#38bdf8]/15 border-[#38bdf8] text-[#38bdf8]'
                                : 'bg-black/50 border-white/10 text-zinc-400 hover:border-white/25'
                            }`}
                          >
                            <div className="text-[10px] font-mono">{b.tag}</div>
                            <div className="text-[11px] truncate text-zinc-200">{b.label}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400 mb-1">
                    Password (min 6 characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 bg-black/70 border border-white/15 text-sm text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                  />
                </div>

                {(formError || storeAuthError) && (
                  <div className="px-3 py-2 bg-rose-950/75 border-l-2 border-rose-500 text-xs text-rose-200">
                    {formError || storeAuthError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-2.5 bg-white hover:bg-zinc-200 disabled:opacity-50 text-zinc-950 font-display font-medium text-sm uppercase tracking-[0.18em] transition-colors cursor-pointer"
                >
                  {authBusy
                    ? 'Connecting...'
                    : authMode === 'register'
                      ? 'Create Account & Connect'
                      : 'Sign In & Connect'}
                </button>
              </form>
            </div>
          </div>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="flex items-center gap-0.5 px-4 bg-black/60 border-b border-white/10 overflow-x-auto">
              {(
                [
                  { id: 'rooms', label: 'Rooms', icon: Globe, badge: availableRooms.length },
                  {
                    id: 'convoy',
                    label: 'Convoy',
                    icon: Crown,
                    badge: activeConvoy ? activeConvoy.members.length : 0,
                  },
                  { id: 'coop', label: 'Co-op Missions', icon: Truck, badge: 8 },
                  {
                    id: 'friends',
                    label: 'Friends',
                    icon: Users,
                    badge: incomingRequests.length + invitations.length,
                  },
                  { id: 'profile', label: 'Profile', icon: Shield, badge: 0 },
                  { id: 'diagnostics', label: 'Network', icon: Activity, badge: 0 },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setTab(item.id);
                      setFormError(null);
                    }}
                    className={`flex items-center gap-2 px-4 py-2.5 font-display text-xs font-medium uppercase tracking-[0.16em] border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-[#38bdf8] text-white bg-white/[0.05]'
                        : 'border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.02]'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#38bdf8]' : ''}`} />
                    <span>{item.label}</span>
                    {item.badge > 0 && (
                      <span
                        className={`px-1.5 py-0.5 text-[10px] font-mono tabular-nums ${
                          active ? 'bg-[#38bdf8]/20 text-[#38bdf8]' : 'bg-white/[0.06] text-zinc-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {diagnostics.status !== 'connected' && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 bg-[#f5c542]/10 border border-[#f5c542]/35 border-l-2 border-l-[#f5c542] text-xs text-zinc-200">
                  <div className="min-w-0">
                    <span className="font-mono uppercase text-[#f5c542] mr-2">
                      [{diagnostics.status}]
                    </span>
                    <span>
                      {diagnostics.lastError ||
                        (diagnostics.status === 'connecting' || diagnostics.status === 'authenticating'
                          ? 'Establishing real-time multiplayer WebSocket connection...'
                          : 'Disconnected from real-time server. Room sync is paused until reconnected.')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => multiplayerClient.retryConnection()}
                    className="shrink-0 flex items-center gap-1.5 px-3 py-1 bg-[#f5c542] hover:bg-[#f5c542]/90 text-zinc-950 font-display font-medium text-[11px] uppercase tracking-[0.14em] cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Retry Connection
                  </button>
                </div>
              )}

              {formError && (
                <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-rose-950/75 border-l-2 border-rose-500 text-xs text-rose-200">
                  <span>{formError}</span>
                  <button
                    type="button"
                    onClick={() => setFormError(null)}
                    className="text-rose-300 hover:text-white p-0.5 cursor-pointer"
                    aria-label="Dismiss error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* -------- TAB 1: ROOMS -------- */}
              {tab === 'rooms' && (
                <div className="space-y-4">
                  {/* Active Room Banner */}
                  {currentRoom && (
                    <div className="p-4 bg-emerald-950/35 border border-emerald-500/35 border-l-2 border-l-emerald-400 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-emerald-400">
                          Connected Session
                        </div>
                        <div className="font-display text-lg font-medium tracking-[0.08em] text-white uppercase">
                          {currentRoom.name}{' '}
                          <span className="font-mono text-xs text-emerald-300 ml-1">
                            [{currentRoom.code}]
                          </span>
                        </div>
                        <div className="text-xs text-zinc-400 mt-0.5">
                          {currentRoom.regionLabel} · {currentRoom.playerCount}/{currentRoom.maxPlayers} drivers ·
                          Host: {currentRoom.ownerName}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {mode === 'modal' && (
                          <button
                            type="button"
                            onClick={closePanels}
                            className="px-4 py-1.5 bg-white hover:bg-zinc-200 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
                          >
                            Return to Road
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => multiplayerClient.leaveRoom()}
                          className="px-3.5 py-1.5 bg-white/[0.06] hover:bg-rose-950/70 text-zinc-200 hover:text-rose-200 text-xs font-display font-medium uppercase tracking-[0.14em] border border-white/12 transition-colors cursor-pointer"
                        >
                          Leave Room
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Toolbar: Create Room + Join by Code + Refresh */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFormError(null);
                          setShowCreateRoom((v) => !v);
                        }}
                        className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-zinc-200 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Create Room
                      </button>
                      <button
                        type="button"
                        onClick={() => void multiplayerClient.refreshRooms()}
                        className="flex items-center gap-1.5 px-3 py-2 bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 font-display font-medium text-xs uppercase tracking-[0.14em] border border-white/12 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Refresh
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        maxLength={6}
                        value={joinCodeInput}
                        onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                        placeholder="ROOM CODE"
                        className="w-28 px-2.5 py-1.5 bg-black/70 border border-white/15 text-xs font-mono text-white uppercase placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                      />
                      <input
                        type="password"
                        value={joinPassInput}
                        onChange={(e) => setJoinPassInput(e.target.value)}
                        placeholder="Pass (optional)"
                        className="w-28 px-2.5 py-1.5 bg-black/70 border border-white/15 text-xs text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!joinCodeInput.trim()) return;
                          setFormError(null);
                          multiplayerClient.joinRoomByCode(joinCodeInput, joinPassInput || undefined);
                          if (mode === 'embedded' && onEnterOnlineWorld) onEnterOnlineWorld();
                        }}
                        className="px-3.5 py-1.5 bg-white/[0.08] hover:bg-white/[0.16] font-display text-xs font-medium uppercase tracking-[0.14em] text-white border border-white/15 transition-colors cursor-pointer"
                      >
                        Join Code
                      </button>
                    </div>
                  </div>

                  {/* Create Room Form */}
                  {showCreateRoom && (
                    <form
                      onSubmit={handleCreateRoom}
                      className="p-4 bg-white/[0.03] border border-white/12 border-t-2 border-t-[#38bdf8] grid grid-cols-1 md:grid-cols-2 gap-3"
                    >
                      <div>
                        <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-400 mb-1">
                          Room Name
                        </label>
                        <input
                          type="text"
                          maxLength={48}
                          value={newRoomName}
                          onChange={(e) => setNewRoomName(e.target.value)}
                          placeholder="e.g. Wayanad Monsoon Convoy"
                          className="w-full px-3 py-1.5 bg-black/70 border border-white/15 text-sm text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-400 mb-1">
                          Playable Region
                        </label>
                        <select
                          value={newRoomRegion}
                          onChange={(e) => setNewRoomRegion(e.target.value as MultiplayerRegionKey)}
                          className="w-full px-3 py-1.5 bg-black/80 border border-white/15 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                        >
                          {MULTIPLAYER_REGIONS.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-400 mb-1">
                          Visibility
                        </label>
                        <select
                          value={newRoomVis}
                          onChange={(e) => setNewRoomVis(e.target.value as RoomVisibility)}
                          className="w-full px-3 py-1.5 bg-black/80 border border-white/15 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                        >
                          <option value="public">Public (Visible to all drivers)</option>
                          <option value="friends">Friends Only</option>
                          <option value="private">Private (Code / Password)</option>
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-400 mb-1">
                            Max Players (2–16)
                          </label>
                          <input
                            type="number"
                            min={2}
                            max={16}
                            value={newRoomCap}
                            onChange={(e) => setNewRoomCap(Number(e.target.value) || 8)}
                            className="w-full px-3 py-1.5 bg-black/70 border border-white/15 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                          />
                        </div>
                        {newRoomVis === 'private' && (
                          <div>
                            <label className="block text-[10px] font-mono uppercase tracking-[0.14em] text-zinc-400 mb-1">
                              Password (optional)
                            </label>
                            <input
                              type="password"
                              value={newRoomPass}
                              onChange={(e) => setNewRoomPass(e.target.value)}
                              className="w-full px-3 py-1.5 bg-black/70 border border-white/15 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                      <div className="md:col-span-2 flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowCreateRoom(false)}
                          className="px-3.5 py-1.5 font-display text-xs font-medium uppercase tracking-[0.14em] text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={roomBusy}
                          className="px-4 py-1.5 bg-white hover:bg-zinc-200 disabled:opacity-50 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
                        >
                          {roomBusy ? 'Creating...' : 'Create & Join'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Password prompt for private room */}
                  {privateRoomPromptId && (
                    <div className="p-3.5 bg-black/75 border border-[#f5c542]/45 flex flex-wrap items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#f5c542]" />
                      <span className="text-xs text-zinc-200">Enter private room password:</span>
                      <input
                        type="password"
                        value={privateRoomPass}
                        onChange={(e) => setPrivateRoomPass(e.target.value)}
                        className="px-2.5 py-1 bg-black/80 border border-white/15 text-xs text-white focus:border-[#38bdf8] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          multiplayerClient.joinRoom(privateRoomPromptId, privateRoomPass);
                          setPrivateRoomPromptId(null);
                          if (mode === 'embedded' && onEnterOnlineWorld) onEnterOnlineWorld();
                        }}
                        className="px-3.5 py-1 bg-white hover:bg-zinc-200 text-zinc-950 font-display text-xs font-medium uppercase tracking-[0.14em] cursor-pointer"
                      >
                        Unlock & Join
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrivateRoomPromptId(null)}
                        className="text-xs text-zinc-400 hover:text-white px-2 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {/* Server Room List */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {availableRooms.map((room) => {
                      const isCurrent = currentRoom?.id === room.id;
                      const isFull = room.playerCount >= room.maxPlayers && !isCurrent;
                      const regInfo = MULTIPLAYER_REGIONS.find((r) => r.id === room.regionKey);
                      return (
                        <div
                          key={room.id}
                          className={`p-4 border transition-colors ${
                            isCurrent
                              ? 'bg-[#38bdf8]/[0.08] border-[#38bdf8]/50'
                              : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-display text-base font-medium tracking-[0.06em] uppercase text-white">
                                  {room.name}
                                </span>
                                {room.hasPassword && <Lock className="w-3.5 h-3.5 text-[#f5c542]" />}
                              </div>
                              <div className="text-[11px] text-zinc-400 mt-0.5">
                                {room.regionLabel}
                              </div>
                            </div>
                            <span className="px-2 py-0.5 bg-black/60 border border-white/12 font-mono text-[11px] text-zinc-200 tabular-nums">
                              {room.playerCount}/{room.maxPlayers}
                            </span>
                          </div>
                          {regInfo && (
                            <p className="text-[11px] text-zinc-500 mt-2 leading-relaxed">
                              {regInfo.coverageNote}
                            </p>
                          )}
                          <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between">
                            <div className="text-[11px] font-mono text-zinc-400">
                              CODE: <span className="text-zinc-200">{room.code}</span> ·{' '}
                              <span className="uppercase">{room.visibility}</span>
                            </div>
                            <button
                              type="button"
                              disabled={isFull || isCurrent}
                              onClick={() =>
                                handleJoinRoomClick(
                                  room.id,
                                  room.hasPassword,
                                  room.ownerId === account.playerId
                                )
                              }
                              className={`px-3.5 py-1.5 font-display text-xs font-medium uppercase tracking-[0.14em] transition-colors ${
                                isCurrent
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : isFull
                                    ? 'bg-white/5 text-zinc-500 cursor-not-allowed'
                                    : 'bg-white hover:bg-zinc-200 text-zinc-950 cursor-pointer'
                              }`}
                            >
                              {isCurrent ? 'Joined' : isFull ? 'Full' : 'Join Room'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* -------- TAB 2: CONVOY -------- */}
              {tab === 'convoy' && (
                <div className="space-y-4">
                  {!currentRoom ? (
                    <div className="p-6 bg-white/[0.03] border border-white/10 text-center text-sm text-zinc-400">
                      Join a multiplayer room first to form or join a Kerala Convoy.
                    </div>
                  ) : activeConvoy ? (
                    <div className="space-y-4">
                      <div className="p-4 bg-white/[0.03] border border-[#f5c542]/40 border-l-2 border-l-[#f5c542] flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-[#f5c542] text-[10px] font-mono uppercase tracking-[0.16em]">
                            <Crown className="w-3.5 h-3.5" /> Active Convoy
                          </div>
                          <h3 className="font-display text-xl font-medium tracking-[0.08em] uppercase text-white mt-0.5">
                            {activeConvoy.name}
                          </h3>
                          <p className="text-xs text-zinc-400">
                            Leader: {activeConvoy.leaderName} · {activeConvoy.members.length}/8 drivers
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          {activeConvoy.leaderId === account.playerId && (
                            <button
                              type="button"
                              onClick={() => {
                                if (mode === 'modal') openPanel('kerala_map');
                              }}
                              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#38bdf8]/15 border border-[#38bdf8]/50 text-[#38bdf8] hover:bg-[#38bdf8]/25 font-display text-xs font-medium uppercase tracking-[0.14em] transition-colors cursor-pointer"
                            >
                              <Compass className="w-3.5 h-3.5" /> Set Shared Route on Map
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => multiplayerClient.leaveConvoy()}
                            className="px-3.5 py-1.5 bg-white/[0.06] hover:bg-rose-950/70 font-display text-xs font-medium uppercase tracking-[0.14em] text-zinc-200 hover:text-rose-200 border border-white/12 transition-colors cursor-pointer"
                          >
                            Leave Convoy
                          </button>
                        </div>
                      </div>

                      {/* Shared Route Status */}
                      <div className="p-4 bg-white/[0.03] border border-white/10">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 font-display text-xs font-medium uppercase tracking-[0.16em] text-[#38bdf8]">
                            <MapPin className="w-3.5 h-3.5" /> Shared Convoy GPS Route
                          </div>
                          {activeConvoy.sharedRoute && activeConvoy.leaderId === account.playerId && (
                            <button
                              type="button"
                              onClick={() => multiplayerClient.clearConvoySharedRoute()}
                              className="text-xs text-zinc-400 hover:text-rose-300 cursor-pointer"
                            >
                              Clear Route
                            </button>
                          )}
                        </div>
                        {activeConvoy.sharedRoute ? (
                          <div className="mt-2 text-sm text-white">
                            Destination:{' '}
                            <span className="font-medium text-[#38bdf8]">
                              {activeConvoy.sharedRoute.destLabel}
                            </span>{' '}
                            <span className="text-xs font-mono text-zinc-400 tabular-nums">
                              ({activeConvoy.sharedRoute.totalDistanceKm} km · ~
                              {activeConvoy.sharedRoute.estimatedMinutes} min)
                            </span>
                            {activeConvoy.sharedRoute.highwaysUsed.length > 0 && (
                              <div className="text-xs text-zinc-400 mt-1">
                                Roads: {activeConvoy.sharedRoute.highwaysUsed.join(' → ')}
                              </div>
                            )}
                          </div>
                        ) : (
                          <p className="mt-1.5 text-xs text-zinc-500">
                            No shared route active. Convoy Leader can plan a real road-graph route in the
                            Kerala Map and click &ldquo;Send Route to Convoy&rdquo;.
                          </p>
                        )}
                      </div>

                      {/* Convoy Member List */}
                      <div className="space-y-2">
                        <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-zinc-400">
                          Convoy Members
                        </h4>
                        {activeConvoy.members.map((m) => {
                          const vCfg = getVehicleConfigById(m.vehicleId);
                          const isMe = m.playerId === account.playerId;
                          const canPromote = activeConvoy.leaderId === account.playerId && !isMe;
                          return (
                            <div
                              key={m.playerId}
                              className="p-3 bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-2 h-2 rounded-full ${
                                    m.connected ? 'bg-emerald-400' : 'bg-zinc-600'
                                  }`}
                                />
                                <div>
                                  <div className="text-sm font-medium text-white flex items-center gap-1.5">
                                    {m.isLeader && <Crown className="w-3.5 h-3.5 text-[#f5c542]" />}
                                    <span>{m.displayName}</span>
                                    {isMe && <span className="text-[10px] text-zinc-400">(You)</span>}
                                  </div>
                                  <div className="text-xs text-zinc-400">
                                    {vCfg.name} · {m.districtId}
                                    {!m.isLeader && ` · ${m.distanceToLeaderM}m from leader`}
                                  </div>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                {m.role && (
                                  <span className="px-2 py-0.5 bg-[#38bdf8]/12 border border-[#38bdf8]/40 text-[11px] font-mono text-[#38bdf8]">
                                    {COOP_ROLE_META[m.role].shortLabel}
                                  </span>
                                )}
                                {canPromote && (
                                  <button
                                    type="button"
                                    onClick={() => multiplayerClient.promoteConvoyLeader(m.playerId)}
                                    className="px-2.5 py-1 bg-white/[0.06] hover:bg-[#f5c542]/20 text-[11px] text-[#f5c542] border border-white/12 transition-colors cursor-pointer"
                                  >
                                    Make Leader
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Invite Room Drivers into Convoy */}
                      {Object.values(remotePlayerMetas).filter(
                        (p) => !activeConvoy.members.some((m) => m.playerId === p.playerId)
                      ).length > 0 && (
                        <div className="space-y-2">
                          <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-zinc-400">
                            Invite Drivers in This Room
                          </h4>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {Object.values(remotePlayerMetas)
                              .filter((p) => !activeConvoy.members.some((m) => m.playerId === p.playerId))
                              .map((p) => (
                                <div
                                  key={p.playerId}
                                  className="p-2.5 bg-white/[0.03] border border-white/10 flex items-center justify-between"
                                >
                                  <span className="text-xs text-white font-medium">{p.displayName}</span>
                                  <button
                                    type="button"
                                    onClick={() => multiplayerClient.sendInvite(p.playerId, 'convoy')}
                                    className="px-2.5 py-1 bg-[#38bdf8]/15 hover:bg-[#38bdf8]/25 border border-[#38bdf8]/40 text-[11px] text-[#38bdf8] font-medium cursor-pointer"
                                  >
                                    Invite
                                  </button>
                                </div>
                              ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="p-4 bg-white/[0.03] border border-white/10 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          maxLength={42}
                          value={convoyNameInput}
                          onChange={(e) => setConvoyNameInput(e.target.value)}
                          placeholder="Convoy Name (e.g. Malabar Timber Express)"
                          className="flex-1 min-w-[200px] px-3 py-2 bg-black/70 border border-white/15 text-sm text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            multiplayerClient.createConvoy(convoyNameInput);
                            setConvoyNameInput('');
                          }}
                          className="px-4 py-2 bg-white hover:bg-zinc-200 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
                        >
                          Create Convoy
                        </button>
                      </div>

                      <div className="space-y-2">
                        <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-zinc-400">
                          Active Convoys in {currentRoom.name}
                        </h4>
                        {roomConvoys.length === 0 ? (
                          <div className="p-4 bg-white/[0.02] border border-white/10 text-xs text-zinc-500">
                            No convoys formed in this room yet. Create one above to lead a group!
                          </div>
                        ) : (
                          roomConvoys.map((c) => (
                            <div
                              key={c.id}
                              className="p-3.5 bg-white/[0.03] border border-white/10 flex items-center justify-between"
                            >
                              <div>
                                <div className="font-display text-base font-medium uppercase tracking-[0.06em] text-white">
                                  {c.name}
                                </div>
                                <div className="text-xs text-zinc-400">
                                  Leader: {c.leaderName} · {c.members.length}/8 members
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => multiplayerClient.joinConvoy(c.id)}
                                className="px-3.5 py-1.5 bg-white hover:bg-zinc-200 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.14em] transition-colors cursor-pointer"
                              >
                                Join Convoy
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* -------- TAB 3: COOPERATIVE MISSIONS -------- */}
              {tab === 'coop' && (
                <div className="space-y-4">
                  {/* Active or Staged Co-op Mission Panel */}
                  {activeConvoy?.activeMission && (
                    <div className="p-4 bg-[#f5c542]/[0.07] border border-[#f5c542]/40 border-l-2 border-l-[#f5c542] space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 bg-[#f5c542] text-zinc-950 font-medium">
                            {activeConvoy.activeMission.status}
                          </span>
                          <h3 className="font-display text-lg font-medium tracking-[0.08em] uppercase text-white mt-1">
                            {activeConvoy.activeMission.title}
                          </h3>
                          <p className="text-xs text-zinc-300">
                            Pickup: {activeConvoy.activeMission.pickup.name} → Delivery:{' '}
                            {activeConvoy.activeMission.delivery.name}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {activeConvoy.activeMission.status === 'lobby' &&
                            activeConvoy.leaderId === account.playerId && (
                              <button
                                type="button"
                                onClick={() => multiplayerClient.startCoopMission()}
                                className="px-4 py-1.5 bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
                              >
                                Start Co-op Mission
                              </button>
                            )}
                          {activeConvoy.leaderId === account.playerId && (
                            <button
                              type="button"
                              onClick={() => multiplayerClient.cancelCoopMission()}
                              className="px-3.5 py-1.5 bg-white/[0.06] hover:bg-rose-950/70 font-display text-xs font-medium uppercase tracking-[0.14em] text-zinc-200 hover:text-rose-200 border border-white/12 cursor-pointer"
                            >
                              {activeConvoy.activeMission.status === 'completed' ? 'Clear' : 'Cancel'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Role Selector (Lobby phase) */}
                      {activeConvoy.activeMission.status === 'lobby' && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs text-zinc-400 mr-1">Your Role:</span>
                          {(Object.keys(COOP_ROLE_META) as CoopMissionRole[]).map((roleKey) => {
                            const mePart = activeConvoy.activeMission?.participants.find(
                              (p) => p.playerId === account.playerId
                            );
                            const selected = mePart?.role === roleKey;
                            return (
                              <button
                                key={roleKey}
                                type="button"
                                onClick={() =>
                                  mePart
                                    ? multiplayerClient.setCoopRole(roleKey)
                                    : multiplayerClient.joinCoopMission(roleKey)
                                }
                                className={`px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                                  selected
                                    ? 'bg-white text-zinc-950 border-white'
                                    : 'bg-black/60 text-zinc-300 border-white/15 hover:border-white/35'
                                }`}
                              >
                                {COOP_ROLE_META[roleKey].label} (+{COOP_ROLE_META[roleKey].bonusPct}%)
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Participants Progress */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {activeConvoy.activeMission.participants.map((p) => (
                          <div
                            key={p.playerId}
                            className="p-2.5 bg-black/70 border border-white/10 flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-medium text-white">{p.displayName}</div>
                              <div className="text-zinc-400">
                                {COOP_ROLE_META[p.role].label} · {getVehicleConfigById(p.vehicleId).name}
                              </div>
                            </div>
                            <div className="text-right font-mono tabular-nums">
                              {p.delivered ? (
                                <span className="text-emerald-400 font-medium">
                                  DELIVERED {p.rewardInr > 0 ? `+₹${p.rewardInr}` : ''}
                                </span>
                              ) : p.cargoLoaded ? (
                                <span className="text-[#38bdf8]">LOADED · {p.distanceToTargetM}m</span>
                              ) : (
                                <span className="text-[#f5c542]">TO PICKUP · {p.distanceToTargetM}m</span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Catalog of all 8 Co-op Mission Types */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {COOP_MISSIONS_CATALOG.map((m) => (
                      <div
                        key={m.id}
                        className="p-4 bg-white/[0.03] border border-white/10 hover:border-white/25 transition-colors flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#38bdf8]">
                              {m.playableAreaLabel}
                            </span>
                            <span className="text-xs font-mono text-emerald-400 font-medium tabular-nums">
                              ₹{m.baseRewardPerPlayerInr.toLocaleString('en-IN')}+ / driver
                            </span>
                          </div>
                          <h4 className="font-display text-base font-medium tracking-[0.06em] uppercase text-white mt-1">
                            {m.title}
                          </h4>
                          <p className="text-xs text-zinc-400 mt-1">{m.description}</p>
                          <div className="mt-2 text-[11px] text-zinc-500 font-mono">
                            {m.pickup.name} → {m.delivery.name} · {m.cargoWeightKg} kg · {m.difficulty}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!currentRoom}
                          onClick={() => multiplayerClient.createCoopMission(m.id)}
                          className="w-full py-2 bg-white/[0.08] hover:bg-white hover:text-zinc-950 disabled:opacity-35 font-display text-xs font-medium uppercase tracking-[0.16em] text-white border border-white/12 transition-colors cursor-pointer disabled:cursor-not-allowed"
                        >
                          {currentRoom ? 'Stage Co-op Mission' : 'Join a Room First'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* -------- TAB 4: FRIENDS & INVITATIONS -------- */}
              {tab === 'friends' && (
                <div className="space-y-5">
                  {/* Live Room & Convoy Invitations */}
                  {invitations.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-[#f5c542]">
                        Active Invitations ({invitations.length})
                      </h4>
                      {invitations.map((inv) => (
                        <div
                          key={inv.id}
                          className="p-3 bg-[#f5c542]/[0.08] border border-[#f5c542]/40 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="text-xs text-white">
                            <span className="font-medium">{inv.fromDisplayName}</span> invited you to{' '}
                            <span className="text-[#f5c542] font-medium">
                              {inv.convoyName ? `Convoy "${inv.convoyName}" in ` : ''}
                              {inv.roomName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                multiplayerClient.respondInvite(inv.id, true);
                                if (mode === 'embedded' && onEnterOnlineWorld) onEnterOnlineWorld();
                              }}
                              className="px-3 py-1 bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-display text-xs font-medium uppercase tracking-[0.14em] cursor-pointer"
                            >
                              Accept & Join
                            </button>
                            <button
                              type="button"
                              onClick={() => multiplayerClient.respondInvite(inv.id, false)}
                              className="px-2.5 py-1 bg-white/[0.06] hover:bg-white/12 text-zinc-300 text-xs cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Incoming Friend Requests */}
                  {incomingRequests.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-[#38bdf8]">
                        Incoming Friend Requests ({incomingRequests.length})
                      </h4>
                      {incomingRequests.map((req) => (
                        <div
                          key={req.id}
                          className="p-3 bg-white/[0.03] border border-[#38bdf8]/40 flex items-center justify-between"
                        >
                          <div className="text-sm text-white">
                            {req.fromDisplayName}{' '}
                            <span className="text-xs font-mono text-zinc-400">({req.fromPlayerId})</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void multiplayerClient.respondFriendRequest(req.id, true)}
                              className="px-3 py-1 bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-display text-xs font-medium uppercase tracking-[0.14em] cursor-pointer"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => void multiplayerClient.respondFriendRequest(req.id, false)}
                              className="px-2.5 py-1 bg-white/[0.06] hover:bg-white/12 text-zinc-300 text-xs cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Search Real Players */}
                  <form onSubmit={handleSearchPlayers} className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search drivers by display name, username, or MP-... ID"
                        className="w-full pl-9 pr-3 py-2 bg-black/70 border border-white/15 text-sm text-white placeholder:text-zinc-600 focus:border-[#38bdf8] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={searching}
                      className="px-4 py-2 bg-white hover:bg-zinc-200 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
                    >
                      {searching ? '...' : 'Search'}
                    </button>
                  </form>

                  {searchResults.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-display text-[11px] uppercase tracking-[0.16em] text-zinc-400 font-medium">
                        Search Results
                      </div>
                      {searchResults.map((p) => {
                        const alreadyFriend = friends.some((f) => f.playerId === p.playerId);
                        const pendingOut = outgoingRequests.some((r) => r.toPlayerId === p.playerId);
                        return (
                          <div
                            key={p.playerId}
                            className="p-2.5 bg-white/[0.03] border border-white/10 flex items-center justify-between"
                          >
                            <div>
                              <div className="text-sm font-medium text-white">
                                {p.displayName}{' '}
                                <span className="text-[11px] font-mono text-zinc-500">
                                  @{p.username} · {p.playerId}
                                </span>
                              </div>
                              <div className="text-[11px] text-zinc-400">
                                {p.online ? 'Online' : 'Offline'} · {getVehicleConfigById(p.vehicleId).name}
                              </div>
                            </div>
                            {alreadyFriend ? (
                              <span className="text-xs text-emerald-400 flex items-center gap-1">
                                <UserCheck className="w-3.5 h-3.5" /> Friend
                              </span>
                            ) : pendingOut ? (
                              <span className="text-xs text-zinc-400">Requested</span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void multiplayerClient.sendFriendRequest(p.playerId)}
                                className="flex items-center gap-1 px-3 py-1 bg-[#38bdf8]/15 hover:bg-[#38bdf8]/25 border border-[#38bdf8]/40 text-xs text-[#38bdf8] font-medium cursor-pointer"
                              >
                                <UserPlus className="w-3.5 h-3.5" /> Add
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Friends Roster */}
                  <div className="space-y-2">
                    <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-zinc-400">
                      Your Friends ({friends.length})
                    </h4>
                    {friends.length === 0 ? (
                      <div className="p-4 bg-white/[0.02] border border-white/10 text-xs text-zinc-500">
                        No friends added yet. Search for another registered driver above to connect!
                      </div>
                    ) : (
                      friends.map((f) => (
                        <div
                          key={f.playerId}
                          className="p-3 bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className={`w-2 h-2 rounded-full ${
                                f.online ? 'bg-emerald-400' : 'bg-zinc-600'
                              }`}
                            />
                            <div>
                              <div className="text-sm font-medium text-white">
                                {f.displayName}{' '}
                                <span className="text-[11px] font-mono text-zinc-500">
                                  {f.playerId}
                                </span>
                              </div>
                              <div className="text-xs text-zinc-400">
                                {f.online
                                  ? f.currentRoomName
                                    ? `In ${f.currentRoomName} · ${f.currentDistrict}`
                                    : 'Online in Lobby'
                                  : 'Offline'}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {f.online && f.canJoinRoom && f.currentRoomId && (
                              <button
                                type="button"
                                onClick={() => {
                                  multiplayerClient.joinRoom(f.currentRoomId!);
                                  if (mode === 'embedded' && onEnterOnlineWorld) onEnterOnlineWorld();
                                }}
                                className="px-2.5 py-1 bg-emerald-500/20 border border-emerald-500/40 text-xs text-emerald-300 font-medium cursor-pointer"
                              >
                                Join Session
                              </button>
                            )}
                            {f.online && currentRoom && (
                              <button
                                type="button"
                                onClick={() =>
                                  multiplayerClient.sendInvite(
                                    f.playerId,
                                    activeConvoy ? 'convoy' : 'room'
                                  )
                                }
                                className="flex items-center gap-1 px-2.5 py-1 bg-[#38bdf8]/15 border border-[#38bdf8]/40 text-xs text-[#38bdf8] font-medium cursor-pointer"
                              >
                                <Send className="w-3 h-3" /> Invite
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void multiplayerClient.removeFriend(f.playerId)}
                              className="p-1.5 bg-white/[0.04] hover:bg-rose-950/70 text-zinc-400 hover:text-rose-300 border border-white/10 cursor-pointer"
                              title="Remove friend"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* -------- TAB 5: PROFILE -------- */}
              {tab === 'profile' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <form
                    onSubmit={handleSaveProfile}
                    className="p-4 bg-white/[0.03] border border-white/10 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-zinc-300">
                        Driver Identity
                      </h4>
                      <span className="font-mono text-xs text-[#38bdf8]">{account.playerId}</span>
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-zinc-400 uppercase tracking-[0.14em] mb-1">
                        Display Name
                      </label>
                      <input
                        type="text"
                        minLength={2}
                        maxLength={28}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full px-3 py-2 bg-black/70 border border-white/15 text-sm text-white focus:border-[#38bdf8] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-zinc-400 uppercase tracking-[0.14em] mb-1">
                        Badge
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {AVATAR_BADGES.map((b) => (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() => setEditBadge(b.id)}
                            className={`px-2 py-1.5 border text-left text-xs transition-colors cursor-pointer ${
                              editBadge === b.id
                                ? 'bg-[#38bdf8]/15 border-[#38bdf8] text-[#38bdf8]'
                                : 'bg-black/50 border-white/10 text-zinc-400 hover:border-white/25'
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="submit"
                        className="flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-zinc-200 text-zinc-950 font-display font-medium text-xs uppercase tracking-[0.16em] transition-colors cursor-pointer"
                      >
                        {profileSaved ? <Check className="w-3.5 h-3.5" /> : null}
                        {profileSaved ? 'Saved' : 'Save Profile'}
                      </button>
                      <button
                        type="button"
                        onClick={() => multiplayerClient.logout()}
                        className="flex items-center gap-1.5 px-3 py-2 bg-white/[0.05] hover:bg-rose-950/70 font-display text-xs font-medium uppercase tracking-[0.14em] text-zinc-300 hover:text-rose-200 border border-white/12 transition-colors cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" /> Sign Out
                      </button>
                    </div>
                  </form>

                  <div className="p-4 bg-white/[0.03] border border-white/10 space-y-3">
                    <h4 className="font-display text-xs font-medium uppercase tracking-[0.18em] text-zinc-300">
                      Server-Verified Multiplayer Stats
                    </h4>
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="p-3 bg-black/55 border border-white/10">
                        <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">
                          Bank Account
                        </div>
                        <div className="text-base font-mono font-medium text-emerald-400 mt-0.5 tabular-nums">
                          ₹{account.serverWalletInr.toLocaleString('en-IN')}
                        </div>
                      </div>
                      <div className="p-3 bg-black/55 border border-white/10">
                        <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">
                          Co-op Completed
                        </div>
                        <div className="text-base font-mono font-medium text-white mt-0.5 tabular-nums">
                          {account.stats.coopMissionsCompleted}
                        </div>
                      </div>
                      <div className="p-3 bg-black/55 border border-white/10">
                        <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">
                          Online Distance
                        </div>
                        <div className="text-base font-mono font-medium text-white mt-0.5 tabular-nums">
                          {account.stats.totalOnlineKm.toFixed(1)} km
                        </div>
                      </div>
                      <div className="p-3 bg-black/55 border border-white/10">
                        <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">
                          Recoveries Assisted
                        </div>
                        <div className="text-base font-mono font-medium text-[#38bdf8] mt-0.5 tabular-nums">
                          {account.stats.recoveriesAssisted}
                        </div>
                      </div>
                      <div className="p-3 bg-black/55 border border-white/10">
                        <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">
                          Active Vehicle
                        </div>
                        <div className="text-xs font-medium text-white mt-1 truncate">
                          {myVehicleCfg.name}
                        </div>
                      </div>
                      <div className="p-3 bg-black/55 border border-white/10">
                        <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-zinc-500">
                          Verified Vehicles
                        </div>
                        <div className="text-base font-mono font-medium text-white mt-0.5 tabular-nums">
                          {account.ownedVehicles.length} / 25
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* -------- TAB 6: NETWORK DIAGNOSTICS -------- */}
              {tab === 'diagnostics' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 bg-white/[0.03] border border-white/10">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-[0.14em]">
                        Ping / Jitter
                      </div>
                      <div className="text-xl font-mono font-medium text-emerald-400 mt-1 tabular-nums">
                        {diagnostics.pingMs} ms
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 tabular-nums">
                        ±{diagnostics.jitterMs} ms jitter
                      </div>
                    </div>
                    <div className="p-3.5 bg-white/[0.03] border border-white/10">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-[0.14em]">
                        Packet Loss
                      </div>
                      <div className="text-xl font-mono font-medium text-white mt-1 tabular-nums">
                        {diagnostics.packetLossPct.toFixed(1)}%
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 tabular-nums">
                        Tick #{diagnostics.lastServerTick}
                      </div>
                    </div>
                    <div className="p-3.5 bg-white/[0.03] border border-white/10">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-[0.14em]">
                        Server Tick Rate
                      </div>
                      <div className="text-xl font-mono font-medium text-[#38bdf8] mt-1 tabular-nums">
                        {diagnostics.serverTickRateHz} Hz
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 tabular-nums">
                        {diagnostics.connectedPlayersInServer} players online
                      </div>
                    </div>
                    <div className="p-3.5 bg-white/[0.03] border border-white/10">
                      <div className="text-[10px] font-mono text-zinc-400 uppercase tracking-[0.14em]">
                        Bandwidth
                      </div>
                      <div className="text-base font-mono font-medium text-[#38bdf8] mt-1 tabular-nums">
                        ↑{(diagnostics.txBytesPerSec / 1024).toFixed(1)} KB/s
                      </div>
                      <div className="text-xs font-mono text-zinc-400 tabular-nums">
                        ↓{(diagnostics.rxBytesPerSec / 1024).toFixed(1)} KB/s
                      </div>
                    </div>
                  </div>

                  <div className="p-4 bg-white/[0.03] border border-white/10 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">WebSocket Endpoint</span>
                      <span className="font-mono text-zinc-200 truncate max-w-[65%]">
                        {diagnostics.endpointUrl || multiplayerClient.getEndpoints().wsUrl}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Connection State</span>
                      <span className={`font-mono font-medium uppercase ${statusColor}`}>
                        {diagnostics.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Server Reconciliations</span>
                      <span className="font-mono text-zinc-200 tabular-nums">
                        {diagnostics.reconciliationsCount}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Reconnect Attempts</span>
                      <span className="font-mono text-zinc-200 tabular-nums">
                        {diagnostics.reconnectAttempts}
                      </span>
                    </div>
                    {diagnostics.lastError && (
                      <div className="p-2.5 bg-rose-950/60 border-l-2 border-rose-500 text-rose-200 font-mono">
                        {diagnostics.lastError}
                      </div>
                    )}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => multiplayerClient.toggleLowBandwidthMode()}
                        className={`px-3 py-1.5 text-xs font-medium border transition-colors cursor-pointer ${
                          diagnostics.lowBandwidthMode
                            ? 'bg-[#f5c542]/15 border-[#f5c542]/50 text-[#f5c542]'
                            : 'bg-black/60 border-white/15 text-zinc-300 hover:border-white/30'
                        }`}
                      >
                        <Radio className="w-3.5 h-3.5 inline mr-1.5" />
                        Mobile Low-Bandwidth Mode: {diagnostics.lowBandwidthMode ? 'ON (8 Hz)' : 'OFF (15 Hz)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => multiplayerClient.retryConnection()}
                        className="px-3.5 py-1.5 bg-white/[0.08] hover:bg-white/[0.16] font-display text-xs font-medium uppercase tracking-[0.14em] text-white border border-white/15 transition-colors cursor-pointer"
                      >
                        Retry Connection
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
